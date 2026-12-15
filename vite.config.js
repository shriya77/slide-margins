import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * After a build, write dist/sw.js from scripts/sw-template.js with the list
 * of files to cache for offline use. pdf.js's CJK character maps are skipped
 * (1.7 MB, only needed for some Asian-language PDFs); they're cached the first
 * time they're actually used.
 */
function serviceWorker() {
  let outDir;
  return {
    name: 'slide-margins-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = join(config.root, config.build.outDir);
    },
    closeBundle() {
      const walk = (dir) => readdirSync(dir).flatMap((name) => {
        const p = join(dir, name);
        return statSync(p).isDirectory() ? walk(p) : [p];
      });
      const files = walk(outDir)
        .map((p) => relative(outDir, p).split(sep).join('/'))
        .filter((f) => f !== 'sw.js' && f !== '_headers' && f !== 'og.png' && !f.endsWith('.map') && !f.startsWith('pdfjs/cmaps/'))
        .sort();

      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const version = hash.digest('hex').slice(0, 12);

      const precache = ['/', ...files.filter((f) => f !== 'index.html').map((f) => `/${f}`)];
      const sw = readFileSync(new URL('./scripts/sw-template.js', import.meta.url), 'utf8')
        .replace("'__VERSION__'", JSON.stringify(version))
        .replace('__PRECACHE__', JSON.stringify(precache, null, 2));
      writeFileSync(join(outDir, 'sw.js'), sw);
      this.info?.(`sw.js: ${precache.length} files cached for offline use (version ${version})`);
    },
  };
}

export default defineConfig({
  plugins: [serviceWorker()],
  build: {
    // pdf.js is ~1 MB on its own; it's lazy-loaded, so the warning isn't useful.
    chunkSizeWarningLimit: 1500,
  },
});
