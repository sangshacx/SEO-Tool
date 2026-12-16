import { buildGscCannibalizationCandidates } from "../gsc/cannibalization.js";

const INSERT_CHUNK_SIZE = 250;
const partitionTable = set => set === "query_page_country_device" ? "gsc_query_page_market_daily" : "gsc_search_analytics_daily";

function analyticsRow(row = {}) {
  return {
    query_text: String(row.query ?? ""),
    page_url: String(row.page ?? ""),
    country: String(row.country ?? ""),
    device: String(row.device ?? ""),
    clicks: Number.isFinite(Number(row.clicks)) ? Number(row.clicks) : 0,
    impressions: Number.isFinite(Number(row.impressions)) ? Number(row.impressions) : 0,
    ctr: Number.isFinite(Number(row.ctr)) ? Number(row.ctr) : 0,
    position: Number.isFinite(Number(row.position)) ? Number(row.position) : 0,
  };
}

function insertStatement(db, { siteProfileId, property, date, dimensionSet, rows, syncedAt }) {
  const sql =
    "INSERT INTO " + partitionTable(dimensionSet) + " (" +
    "site_profile_id, property, date, dimension_set, query_text, page_url, country, device, clicks, impressions, ctr, position, synced_at" +
    ") SELECT ?, ?, ?, ?, " +
    "COALESCE(json_extract(value, '$.query_text'), ''), " +
    "COALESCE(json_extract(value, '$.page_url'), ''), " +
    "COALESCE(json_extract(value, '$.country'), ''), " +
    "COALESCE(json_extract(value, '$.device'), ''), " +
    "COALESCE(json_extract(value, '$.clicks'), 0), " +
    "COALESCE(json_extract(value, '$.impressions'), 0), " +
    "COALESCE(json_extract(value, '$.ctr'), 0), " +
    "COALESCE(json_extract(value, '$.position'), 0), ? " +
    "FROM json_each(?)";

  return db.prepare(sql).bind(
    siteProfileId,
    property,
    date,
    dimensionSet,
    syncedAt,
    JSON.stringify(rows.map(analyticsRow)),
  );
}

export async function replaceGscAnalyticsPartition(
  db,
  { siteProfileId, property, date, dimensionSet, rows, syncedAt = new Date().toISOString() },
) {
  const clean = Array.isArray(rows) ? rows : [];
  const statements = [
    db.prepare(
      "DELETE FROM " + partitionTable(dimensionSet) + " WHERE site_profile_id = ? AND date = ? AND dimension_set = ?",
    ).bind(siteProfileId, date, dimensionSet),
  ];

  for (let index = 0; index < clean.length; index += INSERT_CHUNK_SIZE) {
    statements.push(insertStatement(db, {
      siteProfileId,
      property,
      date,
      dimensionSet,
      rows: clean.slice(index, index + INSERT_CHUNK_SIZE),
      syncedAt,
    }));
  }

  if (dimensionSet !== "query_page_country_device") {
    // Commit the revision together with the rows, including an empty replacement.
    statements.push(db.prepare(
      "INSERT INTO gsc_report_revisions (site_profile_id, revision) VALUES (?, ?) " +
      "ON CONFLICT(site_profile_id) DO UPDATE SET revision = excluded.revision",
    ).bind(siteProfileId, crypto.randomUUID()));
  }

  const results = await db.batch(statements);
  if (!Array.isArray(results) || results.some((result) => result?.success === false)) {
    throw new Error("GSC analytics partition could not be persisted.");
  }
  return { rows_written: clean.length, statements: statements.length };
}

export async function getGscSiteMapping(db, siteDomain) {
  return db.prepare(
    "SELECT gm.site_profile_id, gm.property, gm.property_type, gm.permission_level " +
    "FROM gsc_site_mappings gm JOIN site_profiles sp ON sp.id = gm.site_profile_id " +
    "WHERE sp.domain = ? LIMIT 1",
  ).bind(siteDomain).first();
}

export async function recordGscSyncRun(db, input) {
  const result = await db.prepare(
    "INSERT INTO gsc_sync_runs (" +
    "site_profile_id, property, target_date, dimension_sets_json, row_limit_per_set, provider_requests, " +
    "rows_received, rows_written, truncated_sets_json, status, error_code, started_at, completed_at" +
    ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
  ).bind(
    input.site_profile_id,
    input.property,
    input.target_date,
    JSON.stringify(input.dimension_sets || []),
    input.row_limit_per_set,
    input.provider_requests ?? 0,
    input.rows_received ?? 0,
    input.rows_written ?? 0,
    JSON.stringify(input.truncated_sets || []),
    input.status,
    input.error_code ?? null,
    input.started_at,
    input.completed_at,
  ).first();
  return { id: result?.id ?? null };
}

export async function latestGscSyncRun(db, siteDomain) {
  return db.prepare(
    "SELECT sr.id, sr.property, sr.target_date, sr.dimension_sets_json, sr.row_limit_per_set, sr.provider_requests, " +
    "sr.rows_received, sr.rows_written, sr.truncated_sets_json, sr.status, sr.error_code, sr.started_at, sr.completed_at " +
    "FROM gsc_sync_runs sr JOIN site_profiles sp ON sp.id = sr.site_profile_id " +
    "WHERE sp.domain = ? ORDER BY sr.id DESC LIMIT 1",
  ).bind(siteDomain).first();
}

function gscWindow(latestDate, days) {
  const end = new Date(latestDate + "T00:00:00Z");
  const currentStart = new Date(end);
  currentStart.setUTCDate(currentStart.getUTCDate() - days + 1);
  const previousEnd = new Date(currentStart);
  previousEnd.setUTCDate(previousEnd.getUTCDate() - 1);
  const previousStart = new Date(previousEnd);
  previousStart.setUTCDate(previousStart.getUTCDate() - days + 1);
  return {
    current_start: currentStart.toISOString().slice(0, 10),
    current_end: latestDate,
    previous_start: previousStart.toISOString().slice(0, 10),
    previous_end: previousEnd.toISOString().slice(0, 10),
  };
}

// Prefer the current mapping. Legacy unmapped data is readable only if it belongs to a single property.
export async function resolveStoredGscProperty(db,siteId,siteDomain){
  const mapping=await getGscSiteMapping(db,siteDomain);
  if(mapping?.property)return mapping.property;
  const r=await db.prepare("SELECT DISTINCT property FROM gsc_search_analytics_daily WHERE site_profile_id=? LIMIT 2").bind(siteId).all();
  return r.results?.length===1?r.results[0].property:null;
}
const GSC_VIEW_CONFIG = Object.freeze({
  queries: { dimension_set: "query", primary: "query_text", secondary: null },
  pages: { dimension_set: "page", primary: "page_url", secondary: null },
  query_page: { dimension_set: "query_page", primary: "query_text", secondary: "page_url" },
});

async function readGscWindowCoverage(db, { siteId, property, dimensionSet, window, pageUrl, coverageCache, coverageRequests }) {
  const scope = [siteId, property, dimensionSet, window.previous_start, window.current_start, window.current_end];
  const read = async () => {
    const current = [window.current_start, window.current_end];
    const previous = [window.previous_start, window.previous_end];
    const sql =
      "SELECT COUNT(DISTINCT CASE WHEN date BETWEEN ? AND ? THEN date END) AS current_days, " +
      "COUNT(DISTINCT CASE WHEN date BETWEEN ? AND ? THEN date END) AS previous_days, " +
      "SUM(CASE WHEN date BETWEEN ? AND ? THEN clicks ELSE 0 END) AS clicks, " +
      "SUM(CASE WHEN date BETWEEN ? AND ? THEN impressions ELSE 0 END) AS impressions, " +
      "CASE WHEN SUM(CASE WHEN date BETWEEN ? AND ? THEN impressions ELSE 0 END) > 0 " +
      "THEN SUM(CASE WHEN date BETWEEN ? AND ? THEN position * impressions ELSE 0 END) / " +
      "SUM(CASE WHEN date BETWEEN ? AND ? THEN impressions ELSE 0 END) ELSE NULL END AS position " +
      "FROM gsc_search_analytics_daily WHERE site_profile_id = ? AND dimension_set = ? AND property = ? " +
      "AND date BETWEEN ? AND ?" + (pageUrl ? " AND page_url = ?" : "");
    return db.prepare(sql).bind(
      ...current, ...previous, ...current, ...current, ...current, ...current, ...current,
      siteId, dimensionSet, property, window.previous_start, window.current_end,
      ...(pageUrl ? [pageUrl] : []),
    ).first();
  };
  if (pageUrl || (!coverageCache && !coverageRequests)) return read();

  const load = async () => {
    let key;
    if (coverageCache) {
      try {
        const revision = await db.prepare(
          "SELECT revision FROM gsc_report_revisions WHERE site_profile_id = ?",
        ).bind(siteId).first();
        const digest = await crypto.subtle.digest(
          "SHA-256", new TextEncoder().encode(JSON.stringify([...scope, revision?.revision ?? null])),
        );
        key = "gsc:window-coverage:v1:" + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
        const cached = await coverageCache.get(key, "json");
        if (cached && Number.isInteger(cached.current_days) && Number.isInteger(cached.previous_days)) return cached;
      } catch {
        // A missing revision table or unavailable KV must not prevent a fresh read.
      }
    }
    const coverage = await read();
    if (key && coverage) {
      try { await coverageCache.put(key, JSON.stringify(coverage), { expirationTtl: 3600 }); }
      catch { /* Fresh D1 data is still usable. */ }
    }
    return coverage;
  };
  if (!coverageRequests) return load();
  const scopeKey = JSON.stringify(scope);
  if (!coverageRequests.has(scopeKey)) coverageRequests.set(scopeKey, load());
  return coverageRequests.get(scopeKey);
}

export async function readGscIntelligence(db, {
  siteDomain,
  view = "queries",
  days = 28,
  limit = 100,
  pageUrl = null,
  coverageCache,
  coverageRequests,
}) {
  const config = GSC_VIEW_CONFIG[view];
  if (!config) throw new TypeError("Unsupported GSC intelligence view.");
  const requestedDays = Number(days);
  if (![7, 28, 90].includes(requestedDays)) throw new TypeError("Choose a 7, 28, or 90 day GSC window.");
  const rowLimit = Math.max(1, Math.min(200, Number(limit) || 100));

  const site = await db.prepare("SELECT id FROM site_profiles WHERE domain = ? LIMIT 1").bind(siteDomain).first();
  if (!site?.id) {
    const error = new Error("SITE_PROFILE_NOT_FOUND");
    error.code = "SITE_PROFILE_NOT_FOUND";
    error.httpStatus = 404;
    throw error;
  }

  const property=await resolveStoredGscProperty(db,site.id,siteDomain);
  const latest = await db.prepare(
    "SELECT MAX(date) AS latest_date FROM gsc_search_analytics_daily WHERE site_profile_id = ? AND dimension_set = ? AND property = ?",
  ).bind(site.id, config.dimension_set,property).first();
  if (!latest?.latest_date) {
    return {
      site_profile_id: site.id,
      latest_date: null,
      window: null,
      coverage: { current_days: 0, previous_days: 0, requested_days: requestedDays },
      metrics: { clicks: 0, impressions: 0, ctr: 0, position: null },
      rows: [],
    };
  }

  const window = gscWindow(latest.latest_date, requestedDays);
  const filterSql = view === "query_page" && pageUrl ? " AND page_url = ?" : "";
  const filterValues = view === "query_page" && pageUrl ? [pageUrl] : [];

  const primary = config.primary;
  const secondarySelect = config.secondary ? ", " + config.secondary + " AS secondary_key" : ", '' AS secondary_key";
  const secondaryGroup = config.secondary ? ", " + config.secondary : "";

  const rowsSql =
    "SELECT " + primary + " AS primary_key" + secondarySelect + ", " +
    "SUM(CASE WHEN date BETWEEN ? AND ? THEN clicks ELSE 0 END) AS clicks, " +
    "SUM(CASE WHEN date BETWEEN ? AND ? THEN impressions ELSE 0 END) AS impressions, " +
    "CASE WHEN SUM(CASE WHEN date BETWEEN ? AND ? THEN impressions ELSE 0 END) > 0 " +
    "THEN SUM(CASE WHEN date BETWEEN ? AND ? THEN position * impressions ELSE 0 END) / " +
    "SUM(CASE WHEN date BETWEEN ? AND ? THEN impressions ELSE 0 END) ELSE NULL END AS position, " +
    "SUM(CASE WHEN date BETWEEN ? AND ? THEN clicks ELSE 0 END) AS previous_clicks, " +
    "SUM(CASE WHEN date BETWEEN ? AND ? THEN impressions ELSE 0 END) AS previous_impressions, " +
    "CASE WHEN SUM(CASE WHEN date BETWEEN ? AND ? THEN impressions ELSE 0 END) > 0 " +
    "THEN SUM(CASE WHEN date BETWEEN ? AND ? THEN position * impressions ELSE 0 END) / " +
    "SUM(CASE WHEN date BETWEEN ? AND ? THEN impressions ELSE 0 END) ELSE NULL END AS previous_position " +
    "FROM gsc_search_analytics_daily WHERE site_profile_id = ? AND dimension_set = ? AND property = ? " +
    "AND date BETWEEN ? AND ?" + filterSql +
    " GROUP BY " + primary + secondaryGroup +
    " HAVING SUM(CASE WHEN date BETWEEN ? AND ? THEN impressions ELSE 0 END) > 0 " +
    "ORDER BY impressions DESC, clicks DESC LIMIT ?";

  const current = [window.current_start, window.current_end];
  const previous = [window.previous_start, window.previous_end];
  const range = [window.previous_start, window.current_end];
  const rowValues = [
    ...current, ...current,
    ...current, ...current, ...current,
    ...previous, ...previous,
    ...previous, ...previous, ...previous,
    site.id, config.dimension_set, property, ...range,
    ...filterValues,
    ...current,
    rowLimit,
  ];
  const rowsResult = await db.prepare(rowsSql).bind(...rowValues).all();

  const coverage = await readGscWindowCoverage(db, {
    siteId: site.id, property, dimensionSet: config.dimension_set, window,
    pageUrl: view === "query_page" ? pageUrl : null, coverageCache, coverageRequests,
  });

  return {
    site_profile_id: site.id,
    property,
    latest_date: latest.latest_date,
    window,
    coverage: {
      current_days: Number(coverage?.current_days ?? 0),
      previous_days: Number(coverage?.previous_days ?? 0),
      requested_days: requestedDays,
    },
    metrics: {
      clicks: Number(coverage?.clicks ?? 0),
      impressions: Number(coverage?.impressions ?? 0),
      position: coverage?.position == null ? null : Number(coverage.position),
    },
    rows: rowsResult.results ?? [],
  };
}


export async function completedGscSyncDates(db, {
  siteProfileId,
  property = null,
  dates,
  dimensionSets,
  minimumRowLimit,
}) {
  const requestedDates = [...new Set((Array.isArray(dates) ? dates : []).filter(Boolean))];
  if (!requestedDates.length) return new Set();
  const placeholders = requestedDates.map(() => "?").join(",");
  const result = await db.prepare(
    "SELECT target_date, dimension_sets_json, row_limit_per_set, status " +
    "FROM gsc_sync_runs WHERE site_profile_id = ? " + (property ? "AND property = ? " : "") + "AND target_date IN (" + placeholders + ") " +
    "ORDER BY id DESC",
  ).bind(siteProfileId, ...(property?[property]:[]), ...requestedDates).all();

  const completed = new Set();
  const required = new Set(dimensionSets ?? []);
  const latest=new Map();
  for (const row of result.results ?? []) {
    let sets=[];try{sets=JSON.parse(row.dimension_sets_json);}catch{}
    if(!Array.isArray(sets))continue;
    for(const set of sets){const key=row.target_date+"|"+set;if(!latest.has(key))latest.set(key,row);}
  }
  for(const date of requestedDates){if([...required].every(set=>{const r=latest.get(date+"|"+set);return r?.status==="success"&&Number(r.row_limit_per_set??0)>=Number(minimumRowLimit??0);}))completed.add(date);}
  return completed;
}


export async function readGscCannibalizationCandidates(db, {
  siteDomain,
  days = 28,
  limit = 50,
  coverageCache,
  coverageRequests,
} = {}) {
  const requestedDays = Number(days);
  if (![7, 28, 90].includes(requestedDays)) throw new TypeError("Choose a 7, 28, or 90 day GSC window.");
  const rowLimit = Math.max(1, Math.min(100, Number(limit) || 50));

  const site = await db.prepare(
    "SELECT id FROM site_profiles WHERE domain = ? LIMIT 1",
  ).bind(siteDomain).first();
  if (!site?.id) {
    const error = new Error("SITE_PROFILE_NOT_FOUND");
    error.code = "SITE_PROFILE_NOT_FOUND";
    error.httpStatus = 404;
    throw error;
  }

  const property=await resolveStoredGscProperty(db,site.id,siteDomain);
  const latest = await db.prepare(
    "SELECT MAX(date) AS latest_date FROM gsc_search_analytics_daily " +
    "WHERE site_profile_id = ? AND dimension_set = 'query_page' AND property = ?",
  ).bind(site.id,property).first();

  if (!latest?.latest_date) {
    return {
      site_profile_id: site.id,
      latest_date: null,
      window: null,
      coverage: { current_days: 0, previous_days: 0, requested_days: requestedDays },
      metrics: { clicks: 0, impressions: 0, ctr: 0, position: null },
      rows: [],
    };
  }

  const window = gscWindow(latest.latest_date, requestedDays);
  const candidatePoolLimit = Math.min(500, Math.max(100, rowLimit * 5));

  const rowsResult = await db.prepare(
    "WITH query_totals AS (" +
    " SELECT query_text, SUM(impressions) AS total_impressions" +
    " FROM gsc_search_analytics_daily" +
    " WHERE site_profile_id = ? AND dimension_set = 'query_page' AND property = ?" +
    " AND date BETWEEN ? AND ? AND query_text <> '' AND page_url <> ''" +
    " GROUP BY query_text" +
    " HAVING SUM(impressions) >= 100" +
    " ORDER BY total_impressions DESC" +
    " LIMIT ?" +
    "), page_rows AS (" +
    " SELECT d.query_text, d.page_url," +
    " SUM(d.clicks) AS clicks, SUM(d.impressions) AS impressions," +
    " CASE WHEN SUM(d.impressions) > 0" +
    " THEN SUM(d.position * d.impressions) / SUM(d.impressions) ELSE NULL END AS position" +
    " FROM gsc_search_analytics_daily d" +
    " JOIN query_totals q ON q.query_text = d.query_text" +
    " WHERE d.site_profile_id = ? AND d.dimension_set = 'query_page' AND d.property = ?" +
    " AND d.date BETWEEN ? AND ? AND d.page_url <> ''" +
    " GROUP BY d.query_text, d.page_url" +
    ")" +
    " SELECT query_text, page_url, clicks, impressions, position" +
    " FROM page_rows" +
    " ORDER BY query_text ASC, impressions DESC, position ASC",
  ).bind(
    site.id,property,
    window.current_start,
    window.current_end,
    candidatePoolLimit,
    site.id,property,
    window.current_start,
    window.current_end,
  ).all();

  const coverage = await readGscWindowCoverage(db, {
    siteId: site.id, property, dimensionSet: "query_page", window, coverageCache, coverageRequests,
  });

  const rows = buildGscCannibalizationCandidates(rowsResult?.results ?? [], { limit: rowLimit });
  const clicks = Number(coverage?.clicks ?? 0);
  const impressions = Number(coverage?.impressions ?? 0);

  return {
    site_profile_id: site.id,
    property,
    latest_date: latest.latest_date,
    window,
    coverage: {
      current_days: Number(coverage?.current_days ?? 0),
      previous_days: Number(coverage?.previous_days ?? 0),
      requested_days: requestedDays,
    },
    metrics: {
      clicks,
      impressions,
      ctr: impressions > 0 ? clicks / impressions : 0,
      position: coverage?.position == null ? null : Number(coverage.position),
    },
    rows,
  };
}


export async function replaceGscSearchAppearanceCapabilities(db, {
  siteProfileId,
  property,
  startDate,
  endDate,
  appearances,
  discoveredAt = new Date().toISOString(),
} = {}) {
  const siteId = Number(siteProfileId);
  if (!Number.isInteger(siteId) || siteId <= 0) throw new TypeError("A valid GSC site profile id is required.");
  if (!property) throw new TypeError("A Search Console property is required.");
  const rows = Array.isArray(appearances) ? appearances : [];

  const selected = await db.prepare(
    "SELECT appearance_value FROM gsc_search_appearance_capabilities " +
    "WHERE site_profile_id = ? AND selected_for_generative_ai = 1 LIMIT 1"
  ).bind(siteId).first();
  const selectedValue = selected?.appearance_value ?? null;

  const statements = [
    db.prepare("DELETE FROM gsc_search_appearance_capabilities WHERE site_profile_id = ?").bind(siteId),
  ];

  for (const row of rows) {
    const appearance = String(row?.appearance ?? "").trim();
    if (!appearance) continue;
    statements.push(db.prepare(
      "INSERT INTO gsc_search_appearance_capabilities (" +
      "site_profile_id, property, appearance_value, clicks, impressions, ctr, position, " +
      "generative_ai_candidate, selected_for_generative_ai, start_date, end_date, discovered_at" +
      ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(
      siteId,
      String(property),
      appearance,
      Number(row?.clicks ?? 0),
      Number(row?.impressions ?? 0),
      Number(row?.ctr ?? 0),
      row?.position == null ? null : Number(row.position),
      row?.generative_ai_candidate === true ? 1 : 0,
      selectedValue === appearance ? 1 : 0,
      String(startDate),
      String(endDate),
      discoveredAt,
    ));
  }

  const results = await db.batch(statements);
  if (!Array.isArray(results) || results.some((result) => result?.success === false)) {
    throw new Error("GSC search appearance capabilities could not be persisted.");
  }
  return {
    rows_written: rows.filter((row) => String(row?.appearance ?? "").trim()).length,
    selected_preserved: Boolean(selectedValue && rows.some((row) => String(row?.appearance ?? "").trim() === selectedValue)),
  };
}

export async function readGscSearchAppearanceCapabilities(db, siteDomain) {
  const site = await db.prepare(
    "SELECT id FROM site_profiles WHERE domain = ? LIMIT 1"
  ).bind(siteDomain).first();
  if (!site?.id) {
    const error = new Error("SITE_PROFILE_NOT_FOUND");
    error.code = "SITE_PROFILE_NOT_FOUND";
    error.httpStatus = 404;
    throw error;
  }

  const rows = await db.prepare(
    "SELECT property, appearance_value, clicks, impressions, ctr, position, " +
    "generative_ai_candidate, selected_for_generative_ai, start_date, end_date, discovered_at " +
    "FROM gsc_search_appearance_capabilities WHERE site_profile_id = ? " +
    "ORDER BY selected_for_generative_ai DESC, generative_ai_candidate DESC, impressions DESC, appearance_value ASC"
  ).bind(site.id).all();

  const items = (rows?.results ?? []).map((row) => ({
    property: row.property,
    appearance: row.appearance_value,
    clicks: Number(row.clicks ?? 0),
    impressions: Number(row.impressions ?? 0),
    ctr: Number(row.ctr ?? 0),
    position: row.position == null ? null : Number(row.position),
    generative_ai_candidate: Number(row.generative_ai_candidate) === 1,
    selected_for_generative_ai: Number(row.selected_for_generative_ai) === 1,
    start_date: row.start_date,
    end_date: row.end_date,
    discovered_at: row.discovered_at,
  }));

  const selected = items.find((row) => row.selected_for_generative_ai) ?? null;
  return {
    site_profile_id: Number(site.id),
    items,
    selected_appearance: selected?.appearance ?? null,
    selected,
    discovered: items.length > 0,
  };
}

export async function selectGscGenerativeAiAppearance(db, {
  siteDomain,
  appearance,
} = {}) {
  const site = await db.prepare(
    "SELECT id FROM site_profiles WHERE domain = ? LIMIT 1"
  ).bind(siteDomain).first();
  if (!site?.id) {
    const error = new Error("SITE_PROFILE_NOT_FOUND");
    error.code = "SITE_PROFILE_NOT_FOUND";
    error.httpStatus = 404;
    throw error;
  }

  const value = appearance == null ? "" : String(appearance).trim();
  if (!value) {
    await db.prepare(
      "UPDATE gsc_search_appearance_capabilities " +
      "SET selected_for_generative_ai = 0, updated_at = CURRENT_TIMESTAMP WHERE site_profile_id = ?"
    ).bind(site.id).run();
    return { selected_appearance: null, selected: null };
  }

  const exists = await db.prepare(
    "SELECT appearance_value, generative_ai_candidate FROM gsc_search_appearance_capabilities " +
    "WHERE site_profile_id = ? AND appearance_value = ? LIMIT 1"
  ).bind(site.id, value).first();
  if (!exists?.appearance_value) {
    const error = new Error("Choose a search appearance value discovered from this mapped property.");
    error.code = "GSC_SEARCH_APPEARANCE_NOT_DISCOVERED";
    error.httpStatus = 400;
    throw error;
  }

  const results = await db.batch([
    db.prepare(
      "UPDATE gsc_search_appearance_capabilities " +
      "SET selected_for_generative_ai = 0, updated_at = CURRENT_TIMESTAMP WHERE site_profile_id = ?"
    ).bind(site.id),
    db.prepare(
      "UPDATE gsc_search_appearance_capabilities " +
      "SET selected_for_generative_ai = 1, updated_at = CURRENT_TIMESTAMP " +
      "WHERE site_profile_id = ? AND appearance_value = ?"
    ).bind(site.id, value),
  ]);
  if (!Array.isArray(results) || results.some((result) => result?.success === false)) {
    throw new Error("GSC Generative AI appearance selection could not be saved.");
  }

  return {
    selected_appearance: value,
    selected: {
      appearance: value,
      generative_ai_candidate: Number(exists.generative_ai_candidate) === 1,
    },
  };
}
