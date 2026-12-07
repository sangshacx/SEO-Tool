import { ApiError } from './http.js';

export const endpoints = Object.freeze({
  'backlinks/summary/live': ['target', 'include_subdomains'],
  'backlinks/referring_domains/live': ['target', 'limit offset order_by include_subdomains'],
  'backlinks/backlinks/live': ['target', 'limit offset order_by include_subdomains mode'],
  'dataforseo_labs/google/domain_rank_overview/live': ['target', 'location_code language_code'],
  'dataforseo_labs/google/historical_rank_overview/live': ['target', 'location_code language_code date_from'],
  'dataforseo_labs/google/ranked_keywords/live': ['target', 'location_code language_code limit offset order_by'],
  'dataforseo_labs/google/related_keywords/live': ['keyword', 'location_code language_code limit'],
  'dataforseo_labs/google/keyword_suggestions/live': ['keyword', 'location_code language_code limit include_seed_keyword'],
  'dataforseo_labs/bing/related_keywords/live': ['keyword', 'location_code language_code limit include_seed_keyword'],
  'dataforseo_labs/google/keyword_ideas/live': ['keywords', 'location_code language_code limit filters'],
  'keywords_data/google_ads/search_volume/live': ['keywords', 'location_code language_code'],
  'dataforseo_labs/google/bulk_keyword_difficulty/live': ['keywords', 'location_code language_code'],
  'serp/google/organic/live/advanced': ['keyword', 'location_code language_code depth device']
});

export function domainName(input) {
  if (typeof input !== 'string' || !input || input.length > 1024) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input);
    const domain = url.hostname.replace(/\.$/, '').toLowerCase();
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port ||
        !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(domain) ||
        domain.length > 253) return null;
    return domain;
  } catch {
    return null;
  }
}

const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const keyword = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 255;
const questionWords = new Set(['how', 'what', 'why', 'which', 'when', 'where', 'who', 'can', 'does', 'is ']);
function validField(field, value) {
  switch (field) {
    case 'target': return domainName(value) !== null;
    case 'keyword': return keyword(value);
    case 'keywords': return Array.isArray(value) && integer(value.length, 1, 100) && value.every(keyword);
    case 'limit': return integer(value, 1, 100);
    case 'offset': return integer(value, 0, 100000);
    case 'location_code': return integer(value, 1, 10000000);
    case 'language_code': return typeof value === 'string' && /^[a-z]{2,3}$/.test(value);
    case 'depth': return value === 10;
    case 'device': return value === 'desktop' || value === 'mobile';
    case 'include_subdomains':
    case 'include_seed_keyword': return typeof value === 'boolean';
    case 'mode': return value === 'as_is';
    case 'date_from': return typeof value === 'string' && /^20\d\d-\d\d-\d\d$/.test(value);
    case 'order_by': return Array.isArray(value) && value.length === 1 &&
      ['rank,desc', 'keyword_data.keyword_info.search_volume,desc'].includes(value[0]);
    case 'filters': return Array.isArray(value) && value.length <= 39 && value.length % 4 === 3 &&
      value.every((item, index) => {
        if (index % 4 !== 2) return item === ['keyword', 'like', '', 'or'][index % 4];
        return typeof item === 'string' && /^%.*%$/.test(item) && questionWords.has(item.slice(1, -1));
      });
    default: return false;
  }
}

export function normalizeTasks(endpoint, input) {
  if (!Object.hasOwn(endpoints, endpoint)) throw new ApiError(404, 'ENDPOINT_FORBIDDEN', '该分析接口未开放');
  const [required, fields] = endpoints[endpoint];
  const allowed = new Set([required, ...fields.split(' ')]);
  if (!Array.isArray(input) || input.length !== 1) {
    throw new ApiError(400, 'TASK_COUNT', '分析任务数量超出范围');
  }
  return input.map(task => {
    if (!task || typeof task !== 'object' || Array.isArray(task) || !Object.hasOwn(task, required)) {
      throw new ApiError(400, 'INVALID_TASK', '缺少分析目标');
    }
    for (const [field, value] of Object.entries(task)) {
      if (!allowed.has(field) || !validField(field, value)) {
        throw new ApiError(400, 'INVALID_TASK_FIELD', '分析参数无效或超出范围');
      }
    }
    // Bound provider defaults for endpoints where response size contributes to cost.
    if (allowed.has('limit') && !endpoint.startsWith('keywords_data/')) task.limit ??= 100;
    if (allowed.has('depth')) task.depth ??= 10;
    return Object.fromEntries(Object.entries(task).sort(([a], [b]) => a.localeCompare(b)));
  });
}

export function costPolicy(env, endpoint, tasks) {
  let prices;
  try { prices = JSON.parse(env.DATAFORSEO_MAX_TASK_MICROS ?? '{}'); } catch { prices = {}; }
  const ceiling = prices && Object.hasOwn(prices, endpoint) ? prices[endpoint] : null;
  const budget = Number(env.DATAFORSEO_DAILY_BUDGET_MICROS);
  if (env.DATAFORSEO_ENABLED !== 'true' || !env.DATAFORSEO_LOGIN || !env.DATAFORSEO_PASSWORD ||
      !integer(ceiling, 1, 100_000_000) || !integer(budget, 1, 1_000_000_000)) {
    throw new ApiError(503, 'PROVIDER_DISABLED', '该数据接口尚未启用或未配置费用上限');
  }
  return { reservation: ceiling * tasks.length, budget };
}
