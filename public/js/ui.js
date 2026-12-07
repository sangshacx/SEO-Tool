const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ENTITIES[character]);
}

export function safeMarkup(markup) {
  return window.DOMPurify.sanitize(markup, {
    USE_PROFILES: { html: true, svg: true },
    FORBID_TAGS: ['form', 'style', 'base', 'foreignObject', 'img', 'input', 'textarea'],
    SANITIZE_DOM: true,
    ADD_ATTR: ['target', 'rel']
  });
}

export function csvCell(value) {
  let text = String(value ?? '');
  if (typeof value !== 'number' && /^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function download(data, filename, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function dlCsv(csv, filename) {
  download('\uFEFF' + csv, filename, 'text/csv;charset=utf-8');
}
