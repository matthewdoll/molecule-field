// Module worker that runs generate3D off the main thread.
// Workers do not see the page's import map, so the page sends the resolved openchemlib URL.
//
// in:  { smiles, oclUrl, resourcesUrl? }
// out: { type: 'progress', stage, message, fraction } ... then { type: 'result', structure } or { type: 'error', message }

import { generate3D } from './generate.js';

self.onmessage = async ({ data: { smiles, oclUrl, resourcesUrl } }) => {
  try {
    const mod = await import(oclUrl);
    const OCL = mod.default ?? mod;
    self.postMessage({ type: 'progress', stage: 'resources', message: 'Loading force-field tables…', fraction: 0 });
    await OCL.Resources.registerFromUrl(resourcesUrl);
    const structure = generate3D(OCL, smiles, { onProgress: (p) => self.postMessage({ type: 'progress', ...p }) });
    self.postMessage({ type: 'result', structure });
  } catch (e) {
    self.postMessage({ type: 'error', message: e?.message ?? String(e) });
  }
};
