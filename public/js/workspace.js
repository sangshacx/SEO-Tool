import { apiFetch, getStatus } from './api.js';
import { download } from './ui.js';

const projectPath = '/api/workspace/projects';
export const listProjects = async () => (await apiFetch('GET', projectPath)).projects;
export const addProjects = async domains => (await apiFetch('POST', projectPath, { domains })).projects;
export const deleteProject = async domain => (await apiFetch('DELETE', projectPath, { domain })).projects;

function legacySites() {
  try {
    const data = JSON.parse(localStorage.getItem('seo_sites') ?? '[]');
    return Array.isArray(data) ? data.filter(item => typeof item?.domain === 'string') : [];
  } catch {
    return [];
  }
}

export async function importLegacyProjects() {
  const sites = legacySites();
  let projects = await listProjects();
  for (let i = 0; i < sites.length; i += 100) {
    projects = await addProjects(sites.slice(i, i + 100).map(site => site.domain));
  }
  return projects;
}

export function exportLegacyData() {
  const cache = {};
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('seo_cache_')) cache[key] = localStorage.getItem(key);
    }
  } catch { /* Browser storage can be unavailable. */ }
  download(JSON.stringify({ projects: legacySites(), cache }, null, 2), 'seo-pro-legacy-data.json', 'application/json');
}

export function clearLegacyCredentials() {
  try {
    localStorage.removeItem('seo_login');
    localStorage.removeItem('seo_pass');
  } catch { /* Browser storage can be unavailable. */ }
}

const dollars = value => (value / 1e6).toLocaleString('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 6
});

export async function updateStatus() {
  const status = document.getElementById('api-test-result');
  status.textContent = '正在检查会话…';
  try {
    const data = await getStatus();
    document.getElementById('api-dot').classList.toggle('on', data.provider_enabled || data.provider_test_enabled);
    document.getElementById('api-status-text').textContent = data.provider_test_enabled ? '付费预览测试' : data.provider_enabled ? 'API 已启用' : 'API 尚未启用';
    const providerStatus = data.provider_test_enabled ? '仅允许美国 Google 的 agricultural gearbox 批量指标测试。'
      : data.provider_enabled ? 'DataForSEO 已启用。' : 'DataForSEO 尚未启用。';
    status.textContent = '已登录，' + providerStatus +
      ' 今日（UTC）已报告费用 ' + dollars(data.usage.reported_micros) +
      '，待核对预留 ' + dollars(data.usage.reserved_micros) + '。';
    return true;
  } catch (error) {
    status.textContent = error.message;
    document.getElementById('api-status-text').textContent = '查看连接状态';
    return false;
  }
}

function textElement(tagName, value) {
  const element = document.createElement(tagName);
  element.textContent = value;
  return element;
}

export async function showHistory() {
  const list = document.getElementById('history-list');
  list.replaceChildren(textElement('p', '正在加载…'));
  try {
    const { runs } = await apiFetch('GET', '/api/workspace/history');
    list.replaceChildren();
    if (!runs.length) list.append(textElement('p', '暂无分析记录。完成一次 DataForSEO 查询后，记录会显示在这里。'));
    const labels = { success: '成功', rejected: '供应商拒绝', pending: '处理中', uncertain: '待核对' };
    for (const run of runs) {
      const row = textElement('li', '');
      const when = new Date(run.requested_at).toLocaleString();
      const cost = run.reported_micros == null ? '预留 ' + dollars(run.reserved_micros) : dollars(run.reported_micros);
      row.append(textElement('strong', run.endpoint), textElement('span', [when, labels[run.state], cost].join(' · ')));
      if (run.has_result) {
        const button = textElement('button', '查看结果');
        button.className = 'btn btn-ghost btn-sm';
        button.addEventListener('click', () => showResult(run.id));
        row.append(button);
      }
      list.append(row);
    }
  } catch (error) {
    list.replaceChildren(textElement('li', error.message));
  }
}

async function showResult(id) {
  const output = document.getElementById('history-result');
  output.hidden = false;
  output.textContent = '正在加载…';
  try {
    const result = await apiFetch('GET', '/api/workspace/history?id=' + encodeURIComponent(id));
    output.textContent = JSON.stringify(result, null, 2);
    output.focus();
  } catch (error) {
    output.textContent = error.message;
  }
}
