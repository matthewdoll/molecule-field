// The website snippet: import map for three, a container, and a module script that loads the
// engine from the public URL. The scene is inline JSON by default, or fetched from scene.json.

import { ENGINE_BASE_URL, THREE_URL } from './config.js';

/** JSON that is safe inside an HTML <script> element: no '<', '>', '&' or line separators survive raw. */
export function jsonForHtml(value, space) {
  return JSON.stringify(value, null, space).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

/**
 * @param {object} scene an exported scene (see state.exportScene)
 * @param {{ mode?: 'inline' | 'file', sceneUrl?: string, engineBase?: string, containerId?: string }} [options]
 */
export function snippetHtml(scene, { mode = 'inline', sceneUrl = 'scene.json', engineBase = ENGINE_BASE_URL, containerId = 'molecule-field' } = {}) {
  const importMap = JSON.stringify({ imports: { three: THREE_URL } }, null, 2);
  const load = mode === 'inline'
    ? `const scene = JSON.parse(document.getElementById('${containerId}-scene').textContent);`
    : `const scene = await (await fetch('${sceneUrl}')).json();`;
  const sceneTag = mode === 'inline'
    ? `<script type="application/json" id="${containerId}-scene">${jsonForHtml(scene)}</script>\n`
    : '';
  return `<!-- molecule-field: put the import map in <head>, before any module script -->
<script type="importmap">
${importMap}
</script>

<!-- A fixed full-page background; change the style to place it elsewhere -->
<div id="${containerId}" style="position:fixed;inset:0;z-index:-1;pointer-events:none"></div>
${sceneTag}<script type="module">
import { createMoleculeField } from '${engineBase}molecule-field.js';
${load}
createMoleculeField(document.getElementById('${containerId}'), scene);
</script>
`;
}
