import { readBoundedJson } from "../src/v2/providers/bounded-json.js";

export function previewKvReadSettings(project, environment) {
  const namespaceId = name => {
    const value = project?.deployment_configs?.[name]?.kv_namespaces?.CACHE;
    return typeof value === "string" ? value : value?.namespace_id || value?.id;
  };
  const namespace = namespaceId("preview");
  const production = namespaceId("production");
  const dedicated = environment.CLOUDFLARE_PREVIEW_KV_READ_TOKEN?.trim();
  const token = dedicated || environment.CLOUDFLARE_API_TOKEN?.trim();
  const account = environment.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (project?.name !== "seo-tool" || project.production_branch !== "main" ||
      !namespace || !production || namespace === production || !token || !account) {
    throw new Error("Preview KV audit requires verified isolated bindings and Cloudflare credentials.");
  }
  return { account, namespace, token, credentialSource: dedicated ? "preview_kv_secret" : "existing_cloudflare_secret" };
}

export async function previewKvFailure(response) {
  const body = await readBoundedJson(response, { maxBytes: 16384 }).catch(() => null);
  const errors = Array.isArray(body?.errors) ? body.errors : [];
  const codes = errors.map(error => error?.code).filter(code => Number.isSafeInteger(code) && code > 0);
  return { http_status: response.status, cloudflare_error_codes: [...new Set(codes)].slice(0, 5) };
}

const branches = ["codex/v3-audit-handover", "audit/opportunities-v05", "seo-pro-v3"];
const deploymentPageSize = 25;
const maxDeploymentPages = 10;

export const dashboardSampleSql = `
  WITH snapshots AS (
    SELECT location_code, language_code, captured_at, modules_json,
      COUNT(*) OVER market AS snapshots,
      ROW_NUMBER() OVER (market ORDER BY captured_at DESC) AS recency
    FROM site_dashboard_snapshots
    WHERE site_domain = ?
      AND ((location_code = ? AND language_code = ?) OR (location_code = ? AND language_code = ?))
      AND json_extract(modules_json, '$.organic.availability') = 'available'
    WINDOW market AS (PARTITION BY location_code, language_code)
  )
  SELECT location_code, language_code, snapshots, captured_at AS latest_capture,
    json_type(modules_json, '$.organic.data.organic_keywords') IN ('integer', 'real') AS ranked_keywords_known,
    CASE WHEN json_extract(modules_json, '$.top_keywords.availability') = 'available'
      AND json_type(modules_json, '$.top_keywords.data.rows') = 'array'
      THEN json_array_length(modules_json, '$.top_keywords.data.rows') END AS top_keyword_sample_rows
  FROM snapshots
  WHERE recency = 1`;

export const dashboardCurrentModuleSql = `
  WITH scoped AS (
    SELECT location_code, language_code, module_id, updated_at,
      CASE WHEN json_valid(module_json) THEN module_json END AS document
    FROM site_dashboard_modules
    WHERE site_domain = ?
      AND ((location_code = ? AND language_code = ?) OR (location_code = ? AND language_code = ?))
      AND module_id IN ('organic','top_keywords')
  ), evidence AS (
    SELECT *, CASE WHEN module_id = 'top_keywords' AND json_extract(document, '$.availability') = 'available'
      AND json_type(document, '$.data.rows') = 'array' THEN json_extract(document, '$.data.rows') END AS sample
    FROM scoped
  )
  SELECT location_code, language_code, module_id, updated_at,
    CASE WHEN json_extract(document, '$.availability') = 'available' THEN 1 ELSE 0 END AS available,
    CASE WHEN module_id = 'organic' THEN
      json_type(document, '$.data.organic_keywords') IN ('integer','real') END AS ranked_keywords_known,
    json_array_length(sample) AS sample_rows,
    CASE WHEN sample IS NOT NULL THEN (SELECT COUNT(*) FROM json_each(sample) AS r
      WHERE json_type(CASE WHEN r.type = 'object' THEN r.value END, '$.position') IN ('integer','real')) END AS rows_with_position,
    CASE WHEN sample IS NOT NULL THEN (SELECT COUNT(*) FROM json_each(sample) AS r
      WHERE json_type(CASE WHEN r.type = 'object' THEN r.value END, '$.search_volume') IN ('integer','real')) END AS rows_with_volume
  FROM evidence ORDER BY location_code, language_code, module_id`;

function publicPreviewHost(value, projectHost) {
  if (!/^[a-z0-9-]+\.pages\.dev$/.test(projectHost ?? "")) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.port || url.username || url.password ||
        !url.hostname.endsWith("." + projectHost)) return null;
    const prefix = url.hostname.slice(0, -projectHost.length - 1);
    return /^[a-z0-9-]+$/.test(prefix) ? url.hostname : null;
  } catch {
    return null;
  }
}

export async function readPreviewDeploymentEvidence({ accountBase, token, projectHost, expectedCommit, fetchImpl = fetch }) {
  const latest = new Map();
  let listComplete = false;
  let httpStatus = null;
  for (let page = 1; page <= maxDeploymentPages; page++) {
    const url = new URL(accountBase + "/pages/projects/seo-tool/deployments");
    url.search = new URLSearchParams({ env: "preview", page, per_page: deploymentPageSize }).toString();
    const response = await fetchImpl(url, {
      method: "GET", headers: { Authorization: "Bearer " + token }, redirect: "error", signal: AbortSignal.timeout(8000),
    });
    httpStatus = response.status;
    if (!response.ok) break;
    const payload = await response.json();
    if (!payload.success || !Array.isArray(payload.result)) break;
    for (const entry of payload.result) {
      const metadata = entry.deployment_trigger?.metadata;
      const branch = metadata?.branch;
      const at = Date.parse(entry.created_on);
      if (entry.environment !== "preview" || entry.latest_stage?.status !== "success" ||
          !branches.includes(branch) || !Number.isFinite(at) || (latest.get(branch)?.at ?? -Infinity) >= at) continue;
      const commit = /^[0-9a-f]{40}$/i.test(metadata?.commit_hash ?? "") ? metadata.commit_hash : null;
      const host = publicPreviewHost(entry.url, projectHost);
      latest.set(branch, { at, commit, host });
    }
    const totalPages = payload.result_info?.total_pages;
    if (Number.isInteger(totalPages) ? page >= totalPages : payload.result.length < deploymentPageSize) {
      listComplete = true;
      break;
    }
  }
  return {
    listComplete,
    httpStatus,
    branches: branches.map(branch => {
      const deployment = latest.get(branch);
      return {
        branch, commit: deployment?.commit ?? null, host: deployment?.host ?? null,
        createdAt: deployment ? new Date(deployment.at).toISOString() : null,
        matchesCheckedCommit: deployment?.commit && expectedCommit ? deployment.commit === expectedCommit : null,
      };
    }),
  };
}
