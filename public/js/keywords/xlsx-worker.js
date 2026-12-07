import { readSheet } from '../vendor/keyword-xlsx.js';

self.onmessage = async ({ data }) => {
  try {
    const matrix = await readSheet(data.bytes, 1);
    if (matrix.length > data.maxRows) self.postMessage({ error: 'ROW_LIMIT' });
    else self.postMessage({ matrix });
  } catch { self.postMessage({ error: 'INVALID_XLSX' }); }
};
