import { analyze, frequency, normalizeRows } from '../../../public/js/keywords/analysis.js';
import { makeBrief, planContent, SITE_TYPES } from '../../../public/js/content/strategy.js';
import { ApiError } from '../http.js';
import { domainName } from '../policy.js';
import { handleProvider } from '../provider.js';
import { gscRoute } from '../gsc/routes.js';
import { array, enumeration, integer, object, paidConfirmation, string, validate } from './schema.js';

const local = 'seo:local';
const provider = 'seo:provider';
const gsc = 'seo:gsc';
const countries = { US:2840, GB:2826, DE:2276, FR:2250, AU:2036, CA:2124, JP:2392,
  IN:2356, BR:2076, NL:2528, IT:2380, ES:2724 };
const word = string(255);
const language = string(3, { pattern: '^[a-z]{2,3}$' });
const country = string(2, { pattern: '^[A-Z]{2}$' });
const keywords = array(word, 300, 1);
const limit = integer(1, 100);
const paid = { country: enumeration(Object.keys(countries)), language, confirm_cost: paidConfirmation };
const domain = string(253, { pattern: '^[a-zA-Z0-9.-]+$' });
const date = string(10, { pattern: '^\\d{4}-\\d{2}-\\d{2}$' });
const pageRow = object({
  url: string(2048), title: string(240), text: string(6000), keywords: string(2400), language, country,
  links: string(8192), updated_at: date, page_type: enumeration(['category','product','guide','comparison','tool','landing','support']),
  translation_key: string(100)
}, ['url']);
const content = {
  own_pages: array(pageRow, 100), competitor_pages: array(pageRow, 100),
  keywords: array(word, 300), language, country, site_type: enumeration(SITE_TYPES)
};
const gscInput = object({
  property: string(2048), start: date, end: date, country: string(3, { pattern: '^[a-zA-Z]{3}$' }),
  device: enumeration(['desktop','mobile','tablet'])
}, ['property','start','end']);

function localKeywords(input) {
  return analyze(normalizeRows(input.keywords.map(keyword => ({ keyword, language: input.language }))).rows);
}

function plan(input) {
  return planContent({
    ownRows: input.own_pages ?? [], competitorRows: input.competitor_pages ?? [],
    keywords: (input.keywords ?? []).map(keyword => ({ keyword })),
    language: input.language ?? 'en', country: input.country ?? '', type: input.site_type ?? 'editorial'
  });
}

function cleanDomain(value) {
  const parsed = domainName(value);
  if (!parsed) throw new ApiError(400, 'INVALID_DOMAIN', 'A valid domain is required');
  return parsed;
}
const marketTask = input => ({ location_code: countries[input.country], language_code: input.language });
const flattened = data => data.tasks.flatMap(task => task.result ?? []);
const topItems = data => flattened(data).flatMap(result => result.items ?? []);
const select = (row, fields) => Object.fromEntries(fields.filter(field => Object.hasOwn(row ?? {}, field))
  .map(field => [field, row[field]]));
const plain = (value, size = 300) => typeof value === 'string' ? value.slice(0, size) : null;

async function providerCall(execution, endpoint, task, project, input) {
  if (execution.env.MCP_PAID_ENABLED !== 'true' || execution.env.DATAFORSEO_ENABLED !== 'true') {
    throw new ApiError(503, 'MCP_PAID_DISABLED', 'Paid integrations are disabled by the operator');
  }
  const request = new Request('https://integration.internal/api/dataforseo/' + endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify([task])
  });
  const response = await (execution.providerHandler ?? handleProvider)({
    request, params: { path: endpoint.split('/') }, env: execution.env
  }, async () => execution.identity.owner, execution.send);
  const data = await response.json();
  if (!response.ok) throw new ApiError(response.status, data.code ?? 'PROVIDER_ERROR', data.error ?? 'Provider request failed');
  return {
    source: 'DataForSEO', data_kind: endpoint.startsWith('serp/') ? 'third_party_serp_sample' : 'third_party_estimate', endpoint, country: input.country ?? null,
    queried_at: data.seo_pro?.queried_at ?? null, cached: data.seo_pro?.cached ?? false,
    reported_cost_usd: data.seo_pro?.cached ? 0 : data.cost,
    result: project(data)
  };
}

async function gscCall(execution, input) {
  if (!execution.identity.accessOwner) throw new ApiError(403, 'GSC_SUBJECT_UNLINKED', 'Integration identity has not been linked to an Access user');
  if (!execution.env.GSC_ORIGIN) throw new ApiError(503, 'GSC_UNCONFIGURED', 'Search Console is not configured');
  const url = new URL('/api/gsc/report', execution.env.GSC_ORIGIN);
  url.search = new URLSearchParams(input);
  const response = await (execution.gscHandler ?? gscRoute)({
    request: new Request(url), params: { action: 'report' }, env: execution.env
  }, { authenticate: async () => execution.identity.accessOwner, send: execution.send });
  const data = await response.json();
  if (!response.ok) throw new ApiError(response.status, data.code ?? 'GSC_ERROR', data.error ?? 'Search Console request failed');
  return data;
}

const listTool = (name, description, scope, inputSchema, run) => ({ name, description, scope, inputSchema, run });

export const tools = [
  listTool('analyze_word_frequency', 'Count word occurrences and keyword coverage locally.', local,
    object({ keywords, language, limit }, ['keywords']),
    input => ({ source: 'local_input', results: frequency(localKeywords(input), 1).slice(0, input.limit ?? 50) })),
  listTool('analyze_ngrams', 'Extract repeated or unique phrases of two through five tokens locally.', local,
    object({ keywords, language, size: integer(2, 5), limit }, ['keywords','size']),
    input => ({ source: 'local_input', results: frequency(localKeywords(input), input.size).slice(0, input.limit ?? 50) })),
  listTool('cluster_keywords', 'Group keyword topics using token overlap. Returns heuristic intent and long-tail flags.', local,
    object({ keywords, language }, ['keywords']),
    input => ({ source: 'local_input', rows: localKeywords(input).map(({ keyword, topic, intent, longTail }) =>
      ({ keyword, topic, intent, long_tail: longTail })) })),
  listTool('analyze_content_gap', 'Compare supplied page samples and trace uncovered terms to competitor pages. No crawling.', local,
    object({ ...content, limit }),
    input => ({ source: 'submitted_samples', topics: plan(input).topics.filter(topic => topic.keywordGaps.length)
      .slice(0, input.limit ?? 20).map(({ id, keyword, keywordGaps, target, action }) => ({
        id, keyword, keywordGaps: keywordGaps.slice(0, 15).map(row => ({ ...row, evidence: row.evidence.slice(0, 5) })), target, action
      })) })),
  listTool('generate_topical_map', 'Create an editorial topic map using supplied pages. It does not create pages.', local,
    object({ ...content, limit }),
    input => ({ source: 'submitted_samples', topics: plan(input).topics.slice(0, input.limit ?? 30)
      .map(({ id, keyword, language, country, intent, action, priority, target, pageType, keywords }) =>
        ({ id, keyword, language, country, intent, action, priority, target, pageType, keywords: keywords.slice(0, 20) })) })),
  listTool('generate_content_brief', 'Generate a deterministic H1/H2/H3 draft for editorial review. No publishing.', local,
    object({ ...content, topic_id: string(10, { pattern: '^T[1-9]\\d*$' }), angle: string(240) }),
    input => {
      const { topics, type } = plan(input);
      const topic = input.topic_id ? topics.find(row => row.id === input.topic_id) : topics[0];
      if (!topic) throw new ApiError(404, 'TOPIC_NOT_FOUND', 'No matching topic');
      return { source: 'submitted_samples', topic_id: topic.id,
        markdown: makeBrief({ ...topic, competitorPages: topic.competitorPages.slice(0, 15), keywords: topic.keywords.slice(0, 25),
          keywordGaps: topic.keywordGaps.slice(0, 15).map(row => ({ ...row, evidence: row.evidence.slice(0, 4) })) },
        type, { angle: input.angle }) };
    }),
  listTool('analyze_domain', 'Potentially billable: obtain DataForSEO organic estimates for one domain and market.', provider,
    object({ domain, ...paid }, ['domain','country','language','confirm_cost']),
    (input, context) => providerCall(context, 'dataforseo_labs/google/domain_rank_overview/live',
      { target: cleanDomain(input.domain), ...marketTask(input) }, data => topItems(data).slice(0, 5).map(row => ({
        target: plain(row.target), organic: select(row.metrics?.organic, ['count','etv','pos_1','pos_2_3','pos_4_10'])
      })), input)),
  listTool('research_keywords', 'Potentially billable: request Google keyword suggestions and metrics from DataForSEO.', provider,
    object({ keyword: word, ...paid, limit: integer(1, 25) }, ['keyword','country','language','confirm_cost']),
    (input, context) => providerCall(context, 'dataforseo_labs/google/keyword_suggestions/live',
      { keyword: input.keyword, ...marketTask(input), include_seed_keyword: true, limit: input.limit ?? 20 },
      data => topItems(data).slice(0, 25).map(item => {
        const row = item.keyword_data ?? item;
        return { keyword: plain(row.keyword), ...select(row.keyword_info, ['search_volume','cpc']),
          ...select(row.keyword_properties, ['keyword_difficulty']) };
      }), input)),
  listTool('analyze_serp', 'Potentially billable: retrieve an observed DataForSEO Google SERP sample for a keyword, market and device.', provider,
    object({ keyword: word, ...paid, device: enumeration(['desktop','mobile']) }, ['keyword','country','language','confirm_cost']),
    (input, context) => providerCall(context, 'serp/google/organic/live/advanced',
      { keyword: input.keyword, ...marketTask(input), device: input.device ?? 'desktop', depth: 10 },
      data => topItems(data).slice(0, 20).map(row => ({ type: plain(row.type, 70), rank_absolute: row.rank_absolute ?? null,
        title: plain(row.title), url: plain(row.url, 2048), domain: plain(row.domain, 253) })), input)),
  listTool('analyze_backlinks', 'Potentially billable: request DataForSEO backlink summary for one domain. Global scope.', provider,
    object({ domain, confirm_cost: paidConfirmation }, ['domain','confirm_cost']),
    (input, context) => providerCall(context, 'backlinks/summary/live', { target: cleanDomain(input.domain), include_subdomains: true },
      data => flattened(data).slice(0, 5).map(row => select(row, ['target','rank','backlinks','referring_domains'])), input)),
  listTool('get_gsc_performance', 'Read Google Search Console first-party performance for an authorized property.', gsc, gscInput,
    async (input, context) => {
      const result = await gscCall(context, input);
      return { source: result.source, totals: result.totals, trend: result.trend, coverage: result.coverage,
        queries: result.queries.slice(0, 50), pages: result.pages.slice(0, 50) };
    }),
  listTool('find_keyword_opportunities', 'Read position and low-CTR candidates for an authorized Google property.', gsc, gscInput,
    async (input, context) => {
      const result = await gscCall(context, input);
      return { source: result.source, positions_5_to_20: result.positionOpportunities, low_ctr: result.lowCtr, coverage: result.coverage };
    }),
  listTool('detect_keyword_cannibalization', 'Find query/page overlap candidates, rather than confirmed cannibalization.', gsc, gscInput,
    async (input, context) => {
      const result = await gscCall(context, input);
      return { source: result.source, candidates: result.overlaps, coverage: result.coverage };
    })
];

export function availableTools(scopes, env) {
  return tools.filter(tool => scopes.has(tool.scope) && (tool.scope !== provider ||
    (env.MCP_PAID_ENABLED === 'true' && env.DATAFORSEO_ENABLED === 'true')));
}

export function describeTool({ name, description, scope, inputSchema }) {
  return { name, description, inputSchema,
    annotations: { readOnlyHint: scope !== provider, destructiveHint: false, openWorldHint: scope !== local },
    _meta: { 'seo-pro.io/scope': scope } };
}

export async function callTool(name, input, execution) {
  const tool = tools.find(entry => entry.name === name);
  if (!tool) throw new ApiError(404, 'UNKNOWN_TOOL', 'Tool does not exist');
  if (!execution.identity.scopes.has(tool.scope)) throw new ApiError(403, 'INSUFFICIENT_SCOPE', 'Tool requires scope ' + tool.scope);
  validate(tool.inputSchema, input);
  if (tool.scope === local && (name.includes('content') || name === 'generate_topical_map') &&
      ![input.own_pages,input.competitor_pages,input.keywords].some(items => items?.length)) {
    throw new ApiError(400, 'MISSING_CONTENT_INPUT', 'Provide pages or keywords for content analysis');
  }
  return tool.run(input, execution);
}
