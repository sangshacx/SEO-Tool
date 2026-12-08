import { apiFetch } from './api.js';

export async function checkIntegration() {
  const endpoint = document.getElementById('integration-endpoint');
  const status = document.getElementById('integration-status');
  const button = document.getElementById('integration-refresh');
  if (button.disabled) return;
  endpoint.textContent = new URL('/api/mcp', location.origin).href;
  button.disabled = true;
  status.textContent = '正在检查连接配置…';
  try {
    const result = await apiFetch('GET', '/.well-known/oauth-protected-resource/api/mcp');
    status.textContent = result.resource === endpoint.textContent
      ? 'OAuth 发现已启用。客户端仍需获得对应工具权限。' : '返回的 OAuth 资源地址与此页面不匹配。';
  } catch (error) {
    status.textContent = error.code === 'INTEGRATION_DISABLED' ? '管理员尚未启用 ChatGPT / MCP 集成。'
      : '暂时无法检查 OAuth 发现配置。';
  } finally { button.disabled = false; }
}

document.getElementById('integration-refresh').addEventListener('click', checkIntegration);
