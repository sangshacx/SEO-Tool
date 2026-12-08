import { ApiError } from '../http.js';
import { buildGscCannibalizationCandidates } from './cannibalization.js';

const DAY = 86400000;
const SOURCE = 'Google Search Console';
const dimension = (name, expression) => ({ dimension: name, expression, operator: 'equals' });
const iso = time => new Date(time).toISOString().slice(0, 10);

function date(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && iso(time) === value ? time : NaN;
}

export function reportOptions(query, now = Date.now()) {
  const startDate = query.get('start');
  const endDate = query.get('end');
  const start = date(startDate);
  const end = date(endDate);
  const length = end - start + DAY;
  if (!Number.isFinite(length) || length < DAY || length > 90 * DAY || end > now) {
    throw new ApiError(400, 'GSC_DATE_RANGE', '请选择截至今天且不超过 90 天的有效日期范围');
  }
  const country = query.get('country')?.toLowerCase();
  const device = query.get('device')?.toUpperCase();
  if (country && !/^[a-z]{3}$/.test(country)) throw new ApiError(400, 'GSC_COUNTRY', '国家需使用三位代码');
  if (device && !['DESKTOP', 'MOBILE', 'TABLET'].includes(device)) {
    throw new ApiError(400, 'GSC_DEVICE', '设备类型无效');
  }
  const filters = [];
  if (country) filters.push(dimension('country', country));
  if (device) filters.push(dimension('device', device));
  const focus = query.get('focus')?.trim() ?? '';
  const kind = query.get('kind');
  if (focus && (!['page','query'].includes(kind) || focus.length > 2048)) {
    throw new ApiError(400, 'GSC_FOCUS', '趋势筛选条件无效');
  }
  return {
    startDate, endDate, country: country || null, device: device || null, filters,
    previous: { startDate: iso(start - length), endDate: iso(start - DAY) },
    focus: focus ? dimension(kind, focus) : null
  };
}

function parseRows(response) {
  return (response.rows ?? []).filter(row => Array.isArray(row.keys) && row.keys.length > 0 && row.keys.every(key => typeof key === "string") &&
    ['clicks','impressions','position'].every(field => Number.isFinite(row[field]) && row[field] >= 0))
    .map(({ keys, clicks, impressions, position }) => ({
      key: keys[0], ...(keys.length > 1 ? { page: keys[1] } : {}),
      clicks, impressions, position, ctr: impressions ? clicks / impressions : null
    }));
}

export function aggregate(rows) {
  const total = rows.reduce((sum, row) => ({
    clicks: sum.clicks + row.clicks,
    impressions: sum.impressions + row.impressions,
    weighted: sum.weighted + row.position * row.impressions
  }), { clicks: 0, impressions: 0, weighted: 0 });
  return {
    clicks: total.clicks, impressions: total.impressions,
    ctr: total.impressions ? total.clicks / total.impressions : null,
    position: total.impressions ? total.weighted / total.impressions : null
  };
}

export function deriveInsights(queries, pages, previousPages, pairs) {
  const previous = new Map(previousPages.map(row => [row.key, row.clicks]));
  const declines = pages.filter(row => previous.get(row.key) >= 10 && row.clicks <= previous.get(row.key) * 0.8)
    .map(row => ({ ...row, previousClicks: previous.get(row.key), lostClicks: previous.get(row.key) - row.clicks }))
    .sort((a, b) => b.lostClicks - a.lostClicks).slice(0, 50);
  const positionOpportunities = queries.filter(row => row.position >= 5 && row.position <= 20)
    .sort((a, b) => b.impressions - a.impressions).slice(0, 50);
  const lowCtr = queries.filter(row => row.impressions >= 100 && row.ctr < 0.02)
    .sort((a, b) => b.impressions - a.impressions).slice(0, 50);
  const overlaps = buildGscCannibalizationCandidates(pairs.map(row => ({
    query_text: row.key, page_url: row.page, impressions: row.impressions, clicks: row.clicks, position: row.position
  })));
  return { declines, positionOpportunities, lowCtr, overlaps };
}

export async function getReport(client, property, options) {
  const { startDate, endDate, filters, previous, focus } = options;
  const range = { startDate, endDate };
  const query = (dimensions, rowLimit, dates = range, extra = []) => {
    const all = [...filters, ...extra];
    return client.analytics(property, {
      ...dates, dimensions, rowLimit, type: 'web', dataState: 'final',
      ...(all.length ? { dimensionFilterGroups: [{ groupType: 'and', filters: all }] } : {})
    }).then(parseRows);
  };
  if (focus) {
    const trend = await query(['date'], 90, range, [focus]);
    trend.sort((a, b) => a.key.localeCompare(b.key));
    return { source: SOURCE, trend, totals: aggregate(trend), focused: true };
  }
  const [trend, queries, pages, previousPages, pairs] = await Promise.all([
    query(['date'], 90), query(['query'], 1000), query(['page'], 1000),
    query(['page'], 1000, previous), query(['query', 'page'], 5000)
  ]);
  trend.sort((a, b) => a.key.localeCompare(b.key));
  return { source: SOURCE, trend, totals: aggregate(trend), queries, pages, previous,
    coverage: { queryRows: queries.length, pageRows: pages.length, previousPageRows: previousPages.length, pairRows: pairs.length },
    ...deriveInsights(queries, pages, previousPages, pairs) };
}

export function inspectionInProperty(property, value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.hash) return false;
    if (property.startsWith('sc-domain:')) {
      const host = property.slice('sc-domain:'.length).toLowerCase();
      return url.hostname === host || url.hostname.endsWith('.' + host);
    }
    const prefix = new URL(property);
    return prefix.origin === url.origin && url.href.startsWith(prefix.href);
  } catch { return false; }
}
