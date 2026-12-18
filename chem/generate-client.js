// Main-thread side of generate.worker.js: progress, cancel and the 90 s timeout.

export const GENERATION_TIMEOUT_MS = 90_000;

const abortError = () => new DOMException('Generation cancelled', 'AbortError');

/**
 * @param {string} smiles
 * @param {{ onProgress?: Function, signal?: AbortSignal, timeoutMs?: number, oclUrl?: string, resourcesUrl?: string }} [options]
 *   oclUrl defaults to the page import map's entry for 'openchemlib'.
 */
export function generateInWorker(smiles, { onProgress = () => {}, signal, timeoutMs = GENERATION_TIMEOUT_MS, oclUrl, resourcesUrl } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const worker = new Worker(new URL('./generate.worker.js', import.meta.url), { type: 'module' });
    let timer;
    const finish = (fn, value) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      worker.terminate();
      fn(value);
    };
    const onAbort = () => finish(reject, abortError());
    signal?.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(() => finish(reject, new Error(`3D generation took longer than ${Math.round(timeoutMs / 1000)} s and was stopped`)), timeoutMs);
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') onProgress(data);
      else if (data.type === 'result') finish(resolve, data.structure);
      else finish(reject, new Error(data.message));
    };
    worker.onerror = (e) => finish(reject, new Error(`Generation worker failed: ${e.message || 'could not start'}`));
    worker.postMessage({ smiles, oclUrl: oclUrl ?? import.meta.resolve('openchemlib'), resourcesUrl });
  });
}
