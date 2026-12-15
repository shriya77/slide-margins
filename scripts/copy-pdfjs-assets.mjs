// Copies the font, cmap, wasm and colour-profile files pdf.js needs into
// public/pdfjs/ so they're served from our own site (nothing loads from a CDN).
// Runs automatically before `npm run dev` and `npm run build`.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pdfjsDir = dirname(require.resolve('pdfjs-dist/package.json'));
const dest = join(root, 'public', 'pdfjs');

mkdirSync(dest, { recursive: true });
for (const dir of ['standard_fonts', 'cmaps', 'wasm', 'iccs']) {
  const src = join(pdfjsDir, dir);
  if (existsSync(src)) cpSync(src, join(dest, dir), { recursive: true });
}
console.log('pdf.js assets copied to public/pdfjs/');
