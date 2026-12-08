import { ApiError, readText } from './http.js';

const MAX_HTML = 1024 * 1024;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const invalidPage = () => new ApiError(400, 'PAGE_URL', '请输入公开的 HTTPS 页面网址');

export function publicPageUrl(input) {
  if (typeof input !== 'string' || input.length > 2048) throw invalidPage();
  let url;
  try { url = new URL(input); } catch { throw invalidPage(); }
  const host = url.hostname;
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/u.test(host) ||
      /\.(?:localhost|local|internal|lan|test|invalid|example|onion)$/u.test(host)) throw invalidPage();
  url.hash = '';
  return url;
}

function publicAddress(address, type) {
  if (type === 28) {
    return /^[23][\da-f]{3}:/iu.test(address) && !/^(?:2001:(?:0?db8|0*|0?2|0?10|0?20|0?30):|2002:|3fff:)/iu.test(address);
  }
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || !parts.every(n => Number.isInteger(n) && n >= 0 && n < 256)) return false;
  const [a, b, c] = parts;
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && [0, 168].includes(b)) ||
    (a === 198 && ([18, 19].includes(b) || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113));
}

const dnsResolvers = ['https://cloudflare-dns.com/dns-query', 'https://dns.google/resolve'];

async function dnsAnswers(host, resolver, signal, fetcher) {
  const answers = await Promise.all([1, 28].map(async type => {
    const query = new URL(resolver);
    query.search = new URLSearchParams({ name: host, type: String(type) }).toString();
    const response = await fetcher(query, { headers: { accept: 'application/dns-json' }, redirect: 'manual', signal });
    if (!response.ok) throw new Error('DNS resolver unavailable');
    const result = await response.json();
    if (result.Status === 3) return [];
    if (result.Status !== 0 || result.TC) throw new Error('DNS resolver returned an incomplete answer');
    return (result.Answer ?? []).filter(record => record.type === type);
  }));
  return answers.flat();
}

async function checkDns(host, signal, fetcher) {
  let addresses;
  for (const resolver of dnsResolvers) {
    try {
      addresses = await dnsAnswers(host, resolver, AbortSignal.any([signal, AbortSignal.timeout(3000)]), fetcher);
      break;
    } catch {
      if (signal.aborted) break;
    }
  }
  if (!addresses) throw new ApiError(502, 'PAGE_DNS', '暂时无法解析目标站点域名，请稍后重试');
  if (!addresses.length || addresses.some(record => !publicAddress(record.data, record.type))) {
    throw new ApiError(400, 'PAGE_ADDRESS', '目标网址没有可读取的公开地址');
  }
}

export async function fetchPageHtml(input, fetcher = fetch) {
  let url = publicPageUrl(input);
  const signal = AbortSignal.timeout(22_000);
  try {
    for (let hop = 0; hop <= 3; hop++) {
      await checkDns(url.hostname, signal, fetcher);
      const response = await fetcher(url, { redirect: 'manual', signal, headers: { accept: 'text/html' } });
      if (REDIRECTS.has(response.status)) {
        await response.body?.cancel();
        const location = response.headers.get('location');
        if (!location || hop === 3) throw new ApiError(422, 'PAGE_REDIRECT', '页面重定向异常或跳转次数过多');
        url = publicPageUrl(new URL(location, url).href);
        continue;
      }
      if (response.headers.get('cf-mitigated') === 'challenge') {
        await response.body?.cancel();
        throw new ApiError(422, 'PAGE_CHALLENGE', '目标站点要求浏览器验证，暂无法自动读取页面');
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new ApiError(422, 'PAGE_HTTP', `目标站点返回 HTTP ${response.status}，无法检查页面`);
      }
      if (!/^text\/html(?:\s*;|$)/iu.test(response.headers.get('content-type') ?? '')) {
        await response.body?.cancel();
        throw new ApiError(422, 'PAGE_TYPE', '目标网址未返回 HTML 页面');
      }
      return { url: url.href, html: await readText(response, MAX_HTML) };
    }
  } catch (error) {
    if (signal.aborted) throw new ApiError(504, 'PAGE_TIMEOUT', '目标页面响应超时，请稍后重试');
    if (error instanceof ApiError) throw error;
    if (error instanceof TypeError && /encod|utf.?8/iu.test(error.message)) {
      throw new ApiError(422, 'PAGE_ENCODING', '页面编码无法按 UTF-8 读取');
    }
  }
  throw new ApiError(502, 'PAGE_FETCH', '预览服务无法连接目标站点，请稍后重试');
}

const commonEntities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeText(text) {
  return text.replace(/&(#(?:x[\da-f]+|\d+)|amp|lt|gt|quot|apos|nbsp);/giu, (whole, name) => {
    if (name[0] !== '#') return commonEntities[name.toLowerCase()];
    const point = /^#x/iu.test(name) ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
    return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
      ? String.fromCodePoint(point) : whole;
  }).trim();
}

export async function extractPageContent(html) {
  const fields = { title: '', description: '', headings: '', body: '' };
  const cleaned = new HTMLRewriter().on(
    'script, style, template, noscript, nav, footer, [hidden], [aria-hidden="true"]',
    { element(element) { element.remove(); } }
  ).transform(new Response(html));
  const append = (key, value, cap) => { fields[key] += value.slice(0, Math.max(0, cap - fields[key].length)); };
  await new HTMLRewriter()
    .on('title', { text(chunk) { append('title', chunk.text, 1000); } })
    .on('meta[name="description" i]', { element(element) {
      if (!fields.description) append('description', element.getAttribute('content') ?? '', 2000);
    } })
    .on('h1, h2, h3', { element() { append('headings', '\n', 10000); },
      text(chunk) { append('headings', chunk.text, 10000); } })
    .on('body', { text(chunk) { append('body', chunk.text, 50000); } })
    .on('p, div, li, section, article, h1, h2, h3, br', { element() { append('body', '\n', 50000); } })
    .transform(cleaned).arrayBuffer();
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decodeText(value)]));
}
