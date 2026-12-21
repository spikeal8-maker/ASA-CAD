import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

await import('../process/file-budgets.mjs');

const distUrl = new URL('../../dist/asa/', import.meta.url);
const dist = fileURLToPath(distUrl);
const index = await readFile(join(dist, 'index.html'), 'utf8');
assert.match(index, /<title>ASA-CAD<\/title>/i, 'ASA shell HTML title is missing');
// Relative to <base>, which becomes /cad/ inside ASA Lab, even on direct project links.
assert.match(index, /<link\b(?=[^>]*rel="icon")(?=[^>]*href="asa-lab-mark\.svg")[^>]*>/i);
assert.match(await readFile(join(dist, 'asa-lab-mark.svg'), 'utf8'), /<svg\b[^>]*viewBox="0 0 48 48"/);
assert.match(index, /\.js/i, 'ASA shell index has no JS bundle');
assert.equal(/\.wasm(?:["'?<]|$)/i.test(index), false, 'index.html must not directly reference CAD WASM');

async function files(dir) {
  const result = [];
  for (const entry of await readdir(dir)) {
    const path = join(dir, entry);
    const info = await stat(path);
    if (info.isDirectory()) result.push(...await files(path));
    else result.push(path);
  }
  return result;
}

const outputFiles = await files(dist);
assert.ok(outputFiles.some((file) => file.endsWith('.js')), 'ASA shell emitted no JavaScript');
assert.ok(outputFiles.some((file) => file.endsWith('.css')), 'ASA shell emitted no CSS');
assert.equal(
  outputFiles.some((file) => /(^|[\\/])0\.[a-f0-9]+\.css$/i.test(file)),
  false,
  'CSS chunk id 0 is treated as preloaded by the Rspack runtime and never linked',
);
assert.ok(
  outputFiles.some((file) => file.endsWith('.wasm')),
  'M2 release must package the lazy OpenCascade WASM asset for first solid operation',
);

const bundleText = (
  await Promise.all(
    outputFiles
      .filter((file) => file.endsWith('.js'))
      .map((file) => readFile(file, 'utf8')),
  )
).join('\n');
assert.equal(/Initializing geometry registry/i.test(bundleText), false, 'ASA shell accidentally bundled vendor application boot text');
assert.equal(/toubkalcad-app-logo/i.test(bundleText), false, 'ASA shell accidentally bundled vendor product artwork');

console.log('ASA-CAD M2 independent shell build PASS');
console.log(`Emitted ${outputFiles.length} files; OpenCascade WASM is packaged lazily and not referenced by index.html.`);
