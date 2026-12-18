// Standalone export: turn the engine's module graph (relative imports plus bare 'three') into a
// list of self-contained sources that link to each other through blob: URLs at load time, so the
// exported page works from file:// with no network.
//
// At export time every import specifier is replaced by a token '@mf:<id>@'. In the exported
// page, linkModules() walks the modules in dependency order, swaps each token for the URL of the
// module it names, and makes a URL for the result.

import { jsonForHtml } from './snippet.js';

// Static `import ... from 'x'`, `import 'x'`, and `export ... from 'x'`. The clause before `from`
// may span lines but never contains quotes or semicolons.
const STATIC_IMPORT = /(?:^|[;\n}])\s*(?:import\s*(?:[^'";]*?\s*from\s*)?|export\s*[^'";]*?\s*from\s*)(['"])([^'"\n]+)\1/g;

/** @returns {{ start: number, end: number, specifier: string }[]} start/end span the quoted literal. */
export function findImports(source) {
  if (/\bimport\s*\(|\bimport\.meta\b/.test(source)) {
    throw new Error('inline: dynamic import or import.meta is not supported in inlined modules');
  }
  const out = [];
  for (const m of source.matchAll(STATIC_IMPORT)) {
    const end = m.index + m[0].length;
    out.push({ start: end - m[2].length - 2, end, specifier: m[2] });
  }
  return out;
}

/**
 * Crawl from `entryUrl`, fetching each module once.
 * @param {string} entryUrl absolute URL of the entry module
 * @param {{ fetchText: (url: string) => Promise<string>, bare?: Record<string, string> }} options
 *   bare maps bare specifiers (e.g. 'three') to absolute URLs.
 * @returns {Promise<{ entry: number, modules: { id: number, deps: number[], code: string }[] }>}
 *   modules are in dependency order: every dep id is lower than its dependent's id.
 */
export async function bundleModules(entryUrl, { fetchText, bare = {} }) {
  const sources = new Map(); // url -> { code, imports: [{ start, end, url }] }
  const resolve = (spec, from) => {
    if (spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('/')) return new URL(spec, from).href;
    if (bare[spec]) return bare[spec];
    if (/^[a-z]+:/i.test(spec)) return spec;
    throw new Error(`inline: cannot resolve bare specifier "${spec}"`);
  };
  async function load(url) {
    if (sources.has(url)) return;
    sources.set(url, null); // reserve against cycles
    const code = await fetchText(url);
    const imports = findImports(code).map((i) => ({ ...i, url: resolve(i.specifier, url) }));
    sources.set(url, { code, imports });
    for (const i of imports) await load(i.url);
  }
  await load(entryUrl);

  // Depth-first post-order gives dependencies first.
  const ids = new Map();
  const order = [];
  const visit = (url, stack = new Set()) => {
    if (ids.has(url)) return;
    if (stack.has(url)) throw new Error(`inline: import cycle through ${url}`);
    stack.add(url);
    for (const i of sources.get(url).imports) visit(i.url, stack);
    stack.delete(url);
    ids.set(url, order.length);
    order.push(url);
  };
  visit(entryUrl);

  const modules = order.map((url, id) => {
    const { code, imports } = sources.get(url);
    let out = '';
    let at = 0;
    for (const i of imports) {
      out += `${code.slice(at, i.start)}'@mf:${ids.get(i.url)}@'`;
      at = i.end;
    }
    out += code.slice(at);
    return { id, deps: [...new Set(imports.map((i) => ids.get(i.url)))], code: out };
  });
  return { entry: ids.get(entryUrl), modules };
}

/**
 * Runs inside the exported page (embedded via toString), so it must not reference anything
 * outside its own body. Returns the URL of each module, indexed by id.
 */
export function linkModules(modules, toUrl) {
  const urls = [];
  for (const m of modules) {
    let code = m.code;
    for (const d of m.deps) code = code.split(`'@mf:${d}@'`).join(JSON.stringify(urls[d]));
    urls[m.id] = toUrl(code);
  }
  return urls;
}

/** gzip + base64 of the bundle's JSON: about a quarter of the raw size, and HTML-safe as is. */
export async function packBundle(bundle) {
  const stream = new Blob([JSON.stringify(bundle)]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Inverse of packBundle. Runs inside the exported page (embedded via toString): self-contained. */
export async function unpackBundle(packed) {
  const bytes = Uint8Array.from(atob(packed), (c) => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text());
}

const escapeText = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** One HTML file: the scene, the packed engine and three (see packBundle), and a tiny bootstrap. */
export function standaloneHtml({ packed, scene, title = 'molecule-field' }) {
  const bg = scene.settings?.background;
  const pageBg = bg?.mode === 'transparent' ? 'transparent' : (bg?.color ?? '#0f1218');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeText(title)}</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:${pageBg}}#molecule-field{position:fixed;inset:0}</style>
</head>
<body>
<div id="molecule-field"></div>
<script type="application/json" id="molecule-field-scene">${jsonForHtml(scene)}</script>
<script type="text/plain" id="molecule-field-modules">${packed}</script>
<script type="module">
${linkModules.toString()}
${unpackBundle.toString()}
const text = (id) => document.getElementById(id).textContent;
const bundle = await unpackBundle(text('molecule-field-modules').trim());
const urls = linkModules(bundle.modules, (code) => URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
const { createMoleculeField } = await import(urls[bundle.entry]);
window.moleculeField = createMoleculeField(document.getElementById('molecule-field'), JSON.parse(text('molecule-field-scene')));
</script>
</body>
</html>
`;
}
