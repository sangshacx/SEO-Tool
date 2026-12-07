import { build } from 'esbuild';
import { copyFile, readFile } from 'node:fs/promises';

const { version } = JSON.parse(await readFile('node_modules/jose/package.json', 'utf8'));
await build({
  stdin: {
    contents: "export { createRemoteJWKSet, jwtVerify } from 'jose';",
    resolveDir: process.cwd()
  },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  outfile: 'src/server/vendor/jose.js',
  legalComments: 'eof',
  banner: { js: '// Generated from jose ' + version + ' by npm run vendor:jose. See JOSE-LICENSE.md.' }
});
await copyFile('node_modules/jose/LICENSE.md', 'src/server/vendor/JOSE-LICENSE.md');
