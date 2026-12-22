import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, resolveSettings, validateScene } from '../engine/v1/settings.js';
import { buildBDNA } from '../chem/dna.js';
import { settingsDiff, serializeState, restoreState, helixEntry, uniqueId, exportScene } from '../editor/state.js';
import { snippetHtml, jsonForHtml } from '../editor/snippet.js';

const water = {
  id: 'water', name: 'Water', source: { kind: 'file', ref: 'w.xyz' },
  elements: ['O', 'H', 'H'], positions: [0, 0, 0, 0.96, 0, 0, -0.24, 0.93, 0],
  bonds: [[0, 1, 1], [0, 2, 1]], abundance: 2, size: 1.5,
};
const quiet = { warn: () => {} };

// When the diff drops a changed key (or keeps a default), exported scenes reload with a different look.
test('settingsDiff keeps only non-default keys and resolves back to the same settings', () => {
  const s = resolveSettings({ density: 30, background: { mode: 'transparent', color: '#0f1218' }, customColors: { C: '#ffffff' } }, quiet);
  const diff = settingsDiff(s);
  assert.deepEqual(Object.keys(diff).sort(), ['background', 'customColors', 'density']);
  assert.deepEqual(resolveSettings(diff, quiet), s);
  assert.deepEqual(settingsDiff(DEFAULT_SETTINGS), {});
});

// When the stored state does not round-trip, a reload loses the user's molecules, helices or settings.
test('serializeState/restoreState round-trip a scene with molecules, a helix and settings', () => {
  const helix = helixEntry(buildBDNA('GATTACAGAT'), { id: 'dna-1', style: 'cartoon', motion: 'rise', count: 2 });
  const settings = resolveSettings({ blur: 12, mode: 'manual', seed: 7 }, quiet);
  const state = { scene: { format: 'molecule-field/scene', version: 1, molecules: [water], helices: [helix], settings }, ui: { panelOpen: false } };
  const back = restoreState(serializeState(state));
  assert.deepEqual(back, state);
  assert.doesNotThrow(() => validateScene(back.scene));
});

// When corrupt or stale storage is trusted, the editor crashes on load instead of starting fresh.
test('restoreState rejects garbage and invalid scenes', () => {
  assert.equal(restoreState(null), null);
  assert.equal(restoreState('{not json'), null);
  assert.equal(restoreState(JSON.stringify({ scene: { format: 'molecule-field/scene', version: 1, molecules: [{ id: '' }] } })), null);
});

// When a helix entry carries buildBDNA's label array, or the wrong field set, the scene file bloats or fails validation.
test('helixEntry keeps exactly the scene-format helix fields', () => {
  const h = helixEntry(buildBDNA('GCGCAATTGC'), { id: 'dna-1', style: 'atomic', motion: 'spin', count: 1 });
  assert.deepEqual(Object.keys(h).sort(), ['atomic', 'cartoon', 'count', 'id', 'motion', 'rise', 'sequence', 'style', 'twist']);
  const scene = { format: 'molecule-field/scene', version: 1, molecules: [], helices: [h] };
  assert.doesNotThrow(() => validateScene(scene));
});

test('uniqueId suffixes clashes', () => {
  assert.equal(uniqueId('caffeine', ['aspirin']), 'caffeine');
  assert.equal(uniqueId('caffeine', ['caffeine', 'caffeine-2']), 'caffeine-3');
});

// When the inline scene JSON is not HTML-safe, a molecule named "</script>" breaks the pasted snippet.
test('snippetHtml inline mode embeds a parseable scene and uses the public engine URL', () => {
  const scene = exportScene({ format: 'molecule-field/scene', version: 1, molecules: [{ ...water, name: '</script><!--' }], helices: [], settings: resolveSettings({ blur: 3 }, quiet) });
  assert.deepEqual(scene.settings, { blur: 3 });
  const html = snippetHtml(scene, { mode: 'inline' });
  assert.match(html, /"three": "https:\/\/unpkg\.com\/three@0\.169\.0\/build\/three\.module\.js"/);
  assert.match(html, /from 'https:\/\/matthewdoll\.co\.uk\/molecule-field\/engine\/v1\/molecule-field\.js'/);
  const json = /<script type="application\/json" id="molecule-field-scene">([\s\S]*?)<\/script>/.exec(html)[1];
  assert.deepEqual(JSON.parse(json), scene);
  assert.ok(!jsonForHtml({ a: '<!--</script>' }).includes('<'));
  const file = snippetHtml(scene, { mode: 'file', sceneUrl: 'scene.json' });
  assert.ok(!file.includes('application/json'));
  assert.match(file, /fetch\('scene\.json'\)/);
});
