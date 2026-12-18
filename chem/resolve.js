// resolveQuery: a common name, IUPAC name or SMILES -> a centred 3D structure.
//
// Order (spec, "Structure pipeline"):
//   1. Text with no spaces that OpenChemLib parses as SMILES takes the SMILES path; anything else is a name.
//   2. Name: PubChem name -> CID. On a miss, OPSIN name -> SMILES, then the SMILES path.
//   3. SMILES: PubChem SMILES -> CID.
//   4. 3D: PubChem 3D SDF for a CID; else RCSB chemical search (exact graph match) -> CCD ideal SDF;
//      else OpenChemLib generation (a Web Worker in the browser, in-process in Node).
// Request shapes below were observed against the live services on 2026-12-11.

import * as oclModule from 'openchemlib';
import { parseStructure } from './parse.js';
import { finalizeStructure, hasTransitionMetal } from './structure.js';
import { estimateSeconds } from './generate.js';

const OCL = oclModule.default ?? oclModule;

const PUBCHEM = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug';
const OPSIN = 'https://www.ebi.ac.uk/opsin/ws';
const RCSB_SEARCH = 'https://search.rcsb.org/rcsbsearch/v2/query';
const CCD_FILES = 'https://files.rcsb.org/ligands/download';

export const METAL_WARNING = 'This structure contains a transition metal and was generated, so metal–ligand bonds may be missing or wrong. Import a file (SDF, PDB or XYZ) for an accurate geometry.';

export class ResolveError extends Error {
  constructor(message, tried) {
    super(message);
    this.name = 'ResolveError';
    this.tried = tried;
  }
}

export function looksLikeSmiles(text) {
  if (!text || /\s/.test(text)) return false;
  try {
    return OCL.Molecule.fromSmiles(text).getAllAtoms() > 0;
  } catch {
    return false;
  }
}

/**
 * @param {string} query
 * @param {{ onProgress?: (p: {stage: string, message: string}) => void, signal?: AbortSignal,
 *           fetch?: typeof fetch, generate?: (smiles: string, opts: object) => Promise<{elements: string[], positions: number[], bonds: number[][]}> }} [options]
 */
export async function resolveQuery(query, { onProgress = () => {}, signal, fetch = globalThis.fetch.bind(globalThis), generate = defaultGenerate } = {}) {
  const text = String(query).trim();
  if (!text) throw new ResolveError('Enter a name or SMILES', []);
  const tried = [];
  const warnings = [];
  const step = (stage, message) => { signal?.throwIfAborted(); onProgress({ stage, message }); };

  // A source that errors (network, 5xx) is recorded and skipped; a cancel always propagates.
  const attempt = async (label, fn) => {
    try {
      const value = await fn();
      tried.push(`${label}: ${value ? 'found' : 'not found'}`);
      return value;
    } catch (e) {
      if (e?.name === 'AbortError' || signal?.aborted) throw signal?.reason ?? e;
      tried.push(`${label}: unavailable (${e.message})`);
      warnings.push(`${label} could not be reached (${e.message}).`);
      return null;
    }
  };
  const get = async (url, init = {}) => {
    const res = await fetch(url, { ...init, signal });
    if (res.status === 404 || res.status === 204) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  };
  const pubchemLookup = async (kind, value) => {
    const res = await get(`${PUBCHEM}/compound/${kind}/property/Title,SMILES/JSON`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ [kind]: value }).toString(),
    });
    const hit = res && (await res.json()).PropertyTable?.Properties?.[0];
    return hit?.CID ? { cid: String(hit.CID), title: hit.Title, smiles: hit.SMILES } : null;
  };

  let name = text;
  let smiles = null;
  let cid = null;

  if (looksLikeSmiles(text)) {
    smiles = text;
  } else {
    step('pubchem', 'PubChem…');
    const hit = await attempt('PubChem (name)', () => pubchemLookup('name', text));
    if (hit) ({ cid, smiles } = hit), (name = hit.title ?? text);
    if (!hit) {
      step('opsin', 'OPSIN…');
      smiles = await attempt('OPSIN', async () => {
        const res = await get(`${OPSIN}/${encodeURIComponent(text)}.smi`);
        return res ? (await res.text()).trim() || null : null;
      });
      if (!smiles) throw new ResolveError(`No structure found for "${text}". Tried ${tried.join('; ')}.`, tried);
    }
  }

  if (smiles && !cid) {
    step('pubchem', 'PubChem…');
    const hit = await attempt('PubChem (SMILES)', () => pubchemLookup('smiles', smiles));
    if (hit) {
      cid = hit.cid;
      if (name === smiles && hit.title) name = hit.title;
    }
  }

  const done = (source, structure) => finalizeStructure({ ...structure, name, source, warnings: [...(structure.warnings ?? []), ...warnings] });

  if (cid) {
    step('pubchem', 'PubChem 3D…');
    const sdf = await attempt('PubChem 3D', async () => (await get(`${PUBCHEM}/compound/cid/${cid}/SDF?record_type=3d`))?.text());
    if (sdf) return done({ kind: 'pubchem', ref: cid }, parseStructure(sdf, 'pubchem.sdf'));
  }

  if (smiles) {
    step('rcsb', 'PDB chemical components…');
    const ccdId = await attempt('PDB CCD', () => findChemicalComponent(get, smiles));
    if (ccdId) {
      const sdf = await attempt(`PDB CCD ${ccdId}`, async () => (await get(`${CCD_FILES}/${ccdId}_ideal.sdf`))?.text());
      if (sdf) return done({ kind: 'pdb-ccd', ref: ccdId }, parseStructure(sdf, `${ccdId}.sdf`));
    }

    let heavy = 0;
    try { heavy = OCL.Molecule.fromSmiles(smiles).getAllAtoms(); } catch { /* generation reports the parse error */ }
    step('generate', `Generating 3D, ~${estimateSeconds(heavy)} s…`);
    const structure = await generate(smiles, {
      signal,
      onProgress: (p) => onProgress({ stage: 'generate', message: p.message, fraction: p.fraction }),
    });
    signal?.throwIfAborted();
    if (hasTransitionMetal(structure.elements)) warnings.push(METAL_WARNING);
    return done({ kind: 'generated', ref: smiles }, structure);
  }

  throw new ResolveError(`No 3D structure found for "${text}". Tried ${tried.join('; ')}.`, tried);
}

/** RCSB search v2, chemical service: SMILES -> CCD id. Exact graph matches only; BIRD (PRD_) entries have no ideal SDF. */
export async function findChemicalComponent(get, smiles) {
  const res = await get(RCSB_SEARCH, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      query: { type: 'terminal', service: 'chemical', parameters: { value: smiles, type: 'descriptor', descriptor_type: 'SMILES', match_type: 'graph-exact' } },
      return_type: 'mol_definition',
    }),
  });
  if (!res) return null;
  const hit = (await res.json()).result_set?.find((r) => r.score >= 1 && !r.identifier.startsWith('PRD_'));
  return hit?.identifier ?? null;
}

async function defaultGenerate(smiles, options) {
  if (typeof Worker === 'function' && typeof document !== 'undefined') {
    const { generateInWorker } = await import('./generate-client.js');
    return generateInWorker(smiles, options);
  }
  // Node (bake script, tests): in-process, after registering OCL's resources from node_modules.
  const { generate3D } = await import('./generate.js');
  OCL.Resources.registerFromNodejs();
  return generate3D(OCL, smiles, options);
}
