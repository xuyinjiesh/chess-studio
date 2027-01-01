import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Include the complete Vite output (lazy imports, workers and audio), but only
// published gallery revisions. Archived snapshots stay on disk, outside the app.
export function buildWorker(outputs, read) {
  const {entries} = JSON.parse(read('gallery/index.json'));
  const {icons} = JSON.parse(read('manifest.webmanifest'));
  const files = new Set([
    ...outputs, 'index.html', 'manifest.webmanifest', 'favicon.svg', ...icons.map(icon => icon.src),
    'gallery/index.json',
  ]);
  for (const {id,revision} of entries) {
    files.add(`gallery/${id}/v${revision}/project.json`);
    files.add(`gallery/${id}/v${revision}/cover.svg`);
  }
  const resources = [...files].sort().map(file => [
    file, 'sha256-' + createHash('sha256').update(read(file)).digest('base64'),
  ]);
  const source = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8');
  const list = JSON.stringify(resources);
  const version = createHash('sha256').update(source).update(list).digest('hex').slice(0, 24);
  return `const version = "${version}";\nconst resources = ${list};\n${source}`;
}

/** @returns {import('vite').Plugin} */
export function offlineGallery() {
  return {
    name: 'offline-gallery',
    apply: 'build',
    enforce: 'post',
    writeBundle({dir}, bundle) {
      const worker = buildWorker(Object.keys(bundle), file => readFileSync(join(dir, file)));
      writeFileSync(join(dir, 'sw.js'), worker);
    },
  };
}
