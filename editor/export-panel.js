// Export section: website snippet, standalone HTML, PNG still, scene JSON (download and import),
// and Reset.

import { h, section, selectRow, button, status, download } from './controls.js';
import { exportScene } from './state.js';
import { snippetHtml } from './snippet.js';
import { bundleModules, packBundle, standaloneHtml } from './inline.js';
import { THREE_MIN_URL, PNG_SIZES } from './config.js';

const fetchText = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
};

let threeSource = null; // fetched once per session
const cachedFetch = (url) => (url === THREE_MIN_URL ? (threeSource ??= fetchText(url).catch((e) => { threeSource = null; throw e; })) : fetchText(url));

/** The standalone HTML file for a scene: the engine from this page's own engine/v1/, three from unpkg. */
export async function buildStandalone(scene, title) {
  const bundle = await bundleModules(new URL('engine/v1/molecule-field.js', document.baseURI).href, { fetchText: cachedFetch, bare: { three: THREE_MIN_URL } });
  return standaloneHtml({ packed: await packBundle(bundle), scene, title });
}

/**
 * @param {{ scene: () => object, field: () => any, importScene: (scene: object) => void, reset: () => void, ui: object, saveUi: () => void }} app
 */
export function buildExportSection(app) {
  const ui = app.ui;
  ui.snippetMode ??= 'inline';
  ui.pngSize ??= 0;
  const published = () => exportScene(app.scene());

  // ---- snippet -----------------------------------------------------------------------
  const code = h('textarea.code', { id: 'snippet-code', readOnly: true, rows: 9, spellcheck: false });
  const copyStatus = status();
  const sceneBtn = button('Download scene.json', () => download(new Blob([JSON.stringify(published())], { type: 'application/json' }), 'scene.json'));
  const render = () => {
    code.value = snippetHtml(published(), { mode: ui.snippetMode });
    sceneBtn.hidden = ui.snippetMode !== 'file';
  };
  const mode = selectRow({
    label: 'Scene', options: [['inline', 'Inline in the snippet'], ['file', 'Separate scene.json']], value: ui.snippetMode,
    onChange: (v) => { ui.snippetMode = v; app.saveUi(); render(); },
  });
  const copy = button('Copy snippet', async () => {
    render();
    try { await navigator.clipboard.writeText(code.value); copyStatus.textContent = 'Copied.'; }
    catch {
      // Clipboard API refused (permissions policy, insecure context): fall back to a selection copy.
      code.select();
      copyStatus.textContent = document.execCommand('copy') ? 'Copied.' : 'Copy blocked by the browser: the snippet is selected, press Ctrl/⌘ C.';
    }
  }, { kind: 'primary' });

  // ---- standalone --------------------------------------------------------------------
  const standaloneStatus = status();
  const standalone = button('Download HTML file', async () => {
    standalone.disabled = true;
    standaloneStatus.className = 'status busy';
    standaloneStatus.textContent = 'Bundling the engine and three.js…';
    try {
      const html = await buildStandalone(published(), 'molecule-field');
      download(new Blob([html], { type: 'text/html' }), 'molecule-field.html');
      standaloneStatus.className = 'status ok';
      standaloneStatus.textContent = `Saved molecule-field.html (${(html.length / 1e6).toFixed(1)} MB). It runs offline, from file://.`;
    } catch (err) {
      standaloneStatus.className = 'status error';
      standaloneStatus.textContent = `Export failed: ${err.message}`;
    } finally { standalone.disabled = false; }
  });

  // ---- PNG ---------------------------------------------------------------------------
  const pngStatus = status();
  const size = selectRow({ label: 'Size', options: PNG_SIZES.map((s, i) => [i, s.label]), value: ui.pngSize, onChange: (v) => { ui.pngSize = Number(v); app.saveUi(); } });
  const png = button('Save PNG', async () => {
    const field = app.field();
    if (!field?.webgl) { pngStatus.className = 'status error'; pngStatus.textContent = 'WebGL is unavailable, so there is nothing to render.'; return; }
    const { width, height } = PNG_SIZES[ui.pngSize];
    png.disabled = true;
    pngStatus.className = 'status busy';
    pngStatus.textContent = `Rendering ${width} × ${height}…`;
    try {
      const blob = await field.toPNG({ width, height });
      download(blob, `molecule-field-${width}x${height}.png`);
      pngStatus.className = 'status ok';
      pngStatus.textContent = `Saved (${(blob.size / 1e6).toFixed(1)} MB).`;
    } catch (err) {
      pngStatus.className = 'status error';
      pngStatus.textContent = `PNG failed: ${err.message}`;
    } finally { png.disabled = false; }
  });

  // ---- scene JSON --------------------------------------------------------------------
  const jsonStatus = status();
  const jsonInput = h('input', { id: 'scene-input', type: 'file', accept: '.json,application/json', class: 'visually-hidden' });
  jsonInput.addEventListener('change', async () => {
    const file = jsonInput.files[0];
    jsonInput.value = '';
    if (!file) return;
    try {
      app.importScene(JSON.parse(await file.text()));
      jsonStatus.className = 'status ok';
      jsonStatus.textContent = `Loaded ${file.name}.`;
    } catch (err) {
      jsonStatus.className = 'status error';
      jsonStatus.textContent = `${file.name}: ${err.message.replace(/^molecule-field: /, '')}`;
    }
  });

  const reset = button('Reset everything', () => {
    if (confirm('Reset the editor? This replaces the current scene and settings with the default preset.')) app.reset();
  }, { kind: 'danger' });

  render();
  const el = section('Export', { id: 'export-section' },
    h('h4.sub', {}, 'Website snippet'),
    h('p.hint', {}, 'Paste into any page. The engine loads from matthewdoll.co.uk; three.js from unpkg.'),
    mode, h('label.visually-hidden', { htmlFor: 'snippet-code' }, 'Snippet HTML'), code,
    h('div.actions', {}, copy, sceneBtn), copyStatus,
    h('h4.sub', {}, 'Standalone HTML'),
    h('p.hint', {}, 'One offline file for wallpaper apps (Wallpaper Engine, Lively, Plash) or a kiosk.'),
    h('div.actions', {}, standalone), standaloneStatus,
    h('h4.sub', {}, 'PNG still'),
    size, h('div.actions', {}, png), pngStatus,
    h('h4.sub', {}, 'Scene file'),
    h('div.actions', {},
      button('Download scene JSON', () => download(new Blob([JSON.stringify(published(), null, 1)], { type: 'application/json' }), 'molecule-field-scene.json')),
      h('label.button', { htmlFor: 'scene-input' }, 'Import scene JSON'), jsonInput),
    jsonStatus,
    h('h4.sub', {}, 'Start again'),
    h('div.actions', {}, reset),
  );
  return { section: el, refresh: render };
}

