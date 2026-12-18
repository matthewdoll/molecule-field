// 3D structure generation with OpenChemLib: explicit hydrogens, ConformerGenerator, then
// MMFF94s+ minimisation. Takes the OCL module as a parameter so it runs unchanged in Node
// (bake script), in a Web Worker (generate.worker.js) or on a page.
// OCL's static resources must already be registered (registerFromNodejs / registerFromUrl).

// One minimise() call. Observed 2026-12-11: splitting it into chunks (to report progress)
// stalls, because later calls make no further progress (ibuprofen: 25.30 chunked vs 24.74 whole).
const MAX_ITERATIONS = 2000;

/** Rough wall time, fitted to two observations in Node: 14 heavy atoms 0.3 s, 62 heavy atoms 8.3 s. */
export const estimateSeconds = (heavyAtoms) => Math.max(1, Math.round(0.0003 * heavyAtoms ** 2.5));

export function heavyAtomCount(OCL, smiles) {
  return OCL.Molecule.fromSmiles(smiles).getAllAtoms();
}

/**
 * @param {any} OCL the openchemlib module
 * @param {string} smiles
 * @param {{ onProgress?: (p: {stage: string, message: string, fraction: number}) => void, seed?: number }} [options]
 * @returns {{ elements: string[], positions: number[], bonds: number[][] }}
 */
export function generate3D(OCL, smiles, { onProgress = () => {}, seed = 42 } = {}) {
  const mol = OCL.Molecule.fromSmiles(smiles);
  mol.addImplicitHydrogens();
  onProgress({ stage: 'conformer', message: 'Building a conformer…', fraction: 0 });
  const conf = new OCL.ConformerGenerator(seed).getOneConformerAsMolecule(mol);
  if (!conf) throw new Error('OpenChemLib could not build a 3D conformer for this structure');
  const ff = new OCL.ForceFieldMMFF94(conf, OCL.ForceFieldMMFF94.MMFF94SPLUS, {});
  onProgress({ stage: 'minimise', message: 'Relaxing the geometry (MMFF94s)…', fraction: 0.2 });
  ff.minimise({ maxIts: MAX_ITERATIONS }); // returns 0 when converged, 1 when it hit maxIts
  onProgress({ stage: 'done', message: 'Done', fraction: 1 });
  return fromOCLMolecule(conf);
}

/** Atoms, flat coordinates and Kekulé bond orders (1|2|3) of an OCL molecule with 3D coordinates. */
export function fromOCLMolecule(mol) {
  const elements = [];
  const positions = [];
  for (let i = 0; i < mol.getAllAtoms(); i++) {
    elements.push(mol.getAtomLabel(i));
    positions.push(mol.getAtomX(i), mol.getAtomY(i), mol.getAtomZ(i));
  }
  const bonds = [];
  for (let b = 0; b < mol.getAllBonds(); b++) {
    const i = mol.getBondAtom(0, b);
    const j = mol.getBondAtom(1, b);
    const order = Math.min(3, Math.max(1, mol.getBondOrder(b)));
    bonds.push(i < j ? [i, j, order] : [j, i, order]);
  }
  return { elements, positions, bonds };
}
