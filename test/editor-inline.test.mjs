import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { findImports, bundleModules, linkModules, packBundle, unpackBundle, standaloneHtml } from '../editor/inline.js';

const root = new URL('../', import.meta.url);
const THREE_FILE = new URL('node_modules/three/build/three.module.js', root).href;
const readUrl = (url) => readFile(new URL(url), 'utf8');
const dataUrl = (code) => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;

// When an import form slips past the scanner, the standalone file keeps a relative or bare
// specifier that cannot resolve from a blob: URL, and the export loads nothing.
test('findImports sees every static import and re-export form, and nothing else', () => {
  const src = [
    "import * as THREE from 'three';",
    'import { a,',
    '  b } from "./b.js";',
    "import './side-effect.js';",
    "export { c } from './c.js';",
    "export * from './d.js';",
    "const s = 'not an import from \"./e.js\"';",
  ].join('\n');
  assert.deepEqual(findImports(src).map((i) => i.specifier), ['three', './b.js', './side-effect.js', './c.js', './d.js']);
  assert.throws(() => findImports("const m = await import('./x.js');"), /dynamic import/);
});

// When the bundle misorders or mis-links modules, the exported page throws on load. This links the
// real engine graph (plus three from node_modules) the way the exported page does, and runs it.
test('bundleModules + linkModules turn the real engine into one self-linking graph', async () => {
  const entry = new URL('engine/v1/molecule-field.js', root).href;
  const bundle = await bundleModules(entry, { fetchText: readUrl, bare: { three: THREE_FILE } });
  for (const m of bundle.modules) {
    for (const { specifier } of findImports(m.code)) assert.match(specifier, /^@mf:\d+@$/);
    for (const d of m.deps) assert.ok(d < m.id, `module ${m.id} depends on later module ${d}`);
  }
  const urls = linkModules(bundle.modules, dataUrl);
  const engine = await import(urls[bundle.entry]);
  assert.equal(typeof engine.createMoleculeField, 'function');
});

// When packing loses or corrupts a byte, the exported page links a broken engine. Packing (gzip +
// base64) keeps the standalone file small enough for wallpaper apps; the unpacker runs in the page.
test('packBundle/unpackBundle round-trip a bundle exactly, including non-ASCII source', async () => {
  const bundle = { entry: 1, modules: [{ id: 0, deps: [], code: 'export const s = "Å → ω, </script>";' }, { id: 1, deps: [0], code: "import { s } from '@mf:0@';" }] };
  const packed = await packBundle(bundle);
  assert.match(packed, /^[A-Za-z0-9+/=]+$/);
  assert.deepEqual(await unpackBundle(packed), bundle);
});

// When the scene contains "</script>", inlining it would end the script element early.
test('standaloneHtml escapes script terminators in the inlined scene', () => {
  const scene = { format: 'molecule-field/scene', version: 1, molecules: [{ name: '</script><!--' }], helices: [], settings: {} };
  const html = standaloneHtml({ packed: 'AAAA', scene, title: 'x' });
  assert.equal(html.match(/<\/script>/gi).length, 3); // the three script elements' own end tags
  const json = /id="molecule-field-scene">([^<]*)</.exec(html)[1];
  assert.deepEqual(JSON.parse(json), scene);
});
