// Structure file parsers: XYZ, MDL molfile/SDF (V2000 and V3000) and PDB (ATOM/HETATM + CONECT).
// Files are parsed locally; nothing is uploaded. Errors name the 1-based line they refer to.
//
// parseStructure(text, filename) -> { name, elements, positions, bonds, warnings }
//   positions: flat xyz in Å as found in the file (not centred; see structure.js)
//   bonds: [i, j, order] with i < j; order 1|2|3, 4 = aromatic

import { normalizeSymbol } from '../engine/v1/elements.js';
import { inferBonds } from './bonds.js';

export class ParseError extends Error {
  constructor(line, message) {
    super(line ? `Line ${line}: ${message}` : message);
    this.name = 'ParseError';
    this.line = line;
  }
}

const num = (text, line, what) => {
  const v = Number(String(text).trim());
  if (String(text).trim() === '' || !Number.isFinite(v)) throw new ParseError(line, `expected a number for ${what}, got "${String(text).trim()}"`);
  return v;
};

export function detectFormat(text, filename = '') {
  const ext = /\.([a-z0-9]+)$/i.exec(filename)?.[1]?.toLowerCase();
  if (ext === 'xyz') return 'xyz';
  if (['sdf', 'sd', 'mol'].includes(ext)) return 'mol';
  if (['pdb', 'ent'].includes(ext)) return 'pdb';
  const lines = text.split(/\r?\n/);
  if (/V[23]000/.test(lines[3] ?? '')) return 'mol';
  if (lines.some((l) => /^(ATOM  |HETATM)/.test(l))) return 'pdb';
  if (/^\s*\d+\s*$/.test(lines[0] ?? '') && /^\s*[A-Za-z]{1,2}\s+[-+.\d]/.test(lines[2] ?? '')) return 'xyz';
  return null;
}

export function parseStructure(text, filename = '') {
  const format = detectFormat(text, filename);
  if (!format) throw new ParseError(0, 'Unrecognised file format: expected XYZ, SDF/MOL or PDB');
  const parsed = { xyz: parseXYZ, mol: parseMolfile, pdb: parsePDB }[format](text);
  const warnings = [...parsed.warnings];
  let bonds = parsed.bonds;
  if (!bonds) {
    bonds = inferBonds(parsed.elements, parsed.positions);
    warnings.push('The file has no bonds; they were inferred from distances (all drawn as single bonds).');
  }
  if (parsed.elements.length === 0) throw new ParseError(0, 'The file contains no atoms');
  return { name: parsed.name, elements: parsed.elements, positions: parsed.positions, bonds, warnings, format };
}

export function parseXYZ(text) {
  const lines = text.split(/\r?\n/);
  const n = num(lines[0], 1, 'the atom count');
  const elements = [];
  const positions = [];
  for (let k = 0; k < n; k++) {
    const lineNo = k + 3;
    const parts = (lines[k + 2] ?? '').trim().split(/\s+/);
    if (parts.length < 4) throw new ParseError(lineNo, `expected "element x y z", got "${lines[k + 2] ?? ''}"`);
    elements.push(normalizeSymbol(parts[0]));
    positions.push(num(parts[1], lineNo, 'x'), num(parts[2], lineNo, 'y'), num(parts[3], lineNo, 'z'));
  }
  return { name: (lines[1] ?? '').trim(), elements, positions, bonds: null, warnings: [] };
}

const addBond = (bonds, seen, i, j, order) => {
  if (i === j) return;
  const [a, b] = i < j ? [i, j] : [j, i];
  const key = `${a}-${b}`;
  if (seen.has(key)) return;
  seen.add(key);
  bonds.push([a, b, order]);
};

const MOL_ORDER = { 1: 1, 2: 2, 3: 3, 4: 4 };

export function parseMolfile(text) {
  const lines = text.split(/\r?\n/);
  const counts = lines[3] ?? '';
  if (counts.includes('V3000')) return parseV3000(lines);
  if (!counts.includes('V2000')) throw new ParseError(4, 'expected a V2000 or V3000 counts line');
  const nAtoms = num(counts.slice(0, 3), 4, 'the atom count');
  const nBonds = num(counts.slice(3, 6), 4, 'the bond count');
  const elements = [];
  const positions = [];
  for (let k = 0; k < nAtoms; k++) {
    const lineNo = 5 + k;
    const l = lines[lineNo - 1];
    if (l === undefined || l.startsWith('M  ')) throw new ParseError(lineNo, `expected atom ${k + 1} of ${nAtoms}`);
    positions.push(num(l.slice(0, 10), lineNo, 'x'), num(l.slice(10, 20), lineNo, 'y'), num(l.slice(20, 30), lineNo, 'z'));
    elements.push(normalizeSymbol(l.slice(31, 34)));
  }
  const bonds = [];
  const seen = new Set();
  for (let k = 0; k < nBonds; k++) {
    const lineNo = 5 + nAtoms + k;
    const l = lines[lineNo - 1];
    if (l === undefined) throw new ParseError(lineNo, `expected bond ${k + 1} of ${nBonds}`);
    const i = num(l.slice(0, 3), lineNo, 'the first atom') - 1;
    const j = num(l.slice(3, 6), lineNo, 'the second atom') - 1;
    if (i < 0 || j < 0 || i >= nAtoms || j >= nAtoms) throw new ParseError(lineNo, 'bond refers to an atom that does not exist');
    addBond(bonds, seen, i, j, MOL_ORDER[num(l.slice(6, 9), lineNo, 'the bond order')] ?? 1);
  }
  return { name: (lines[0] ?? '').trim(), elements, positions, bonds, warnings: [] };
}

function parseV3000(lines) {
  // Join "-" continuation lines, keeping the line number where each logical line starts.
  const logical = [];
  for (let k = 0; k < lines.length; k++) {
    if (!lines[k].startsWith('M  V30 ')) continue;
    let body = lines[k].slice(7);
    const start = k + 1;
    while (body.endsWith('-') && k + 1 < lines.length) body = body.slice(0, -1) + lines[++k].slice(7);
    logical.push({ body: body.trim(), line: start });
  }
  const elements = [];
  const positions = [];
  const indexOf = new Map();
  const bonds = [];
  const seen = new Set();
  let block = null;
  for (const { body, line } of logical) {
    if (/^BEGIN (ATOM|BOND)/.test(body)) { block = body.slice(6); continue; }
    if (body.startsWith('END ')) { block = null; continue; }
    const t = body.split(/\s+/);
    if (block === 'ATOM') {
      if (t.length < 5) throw new ParseError(line, 'expected "index type x y z" in the atom block');
      indexOf.set(t[0], elements.length);
      elements.push(normalizeSymbol(t[1]));
      positions.push(num(t[2], line, 'x'), num(t[3], line, 'y'), num(t[4], line, 'z'));
    } else if (block === 'BOND') {
      const i = indexOf.get(t[2]);
      const j = indexOf.get(t[3]);
      if (i === undefined || j === undefined) throw new ParseError(line, 'bond refers to an atom that does not exist');
      addBond(bonds, seen, i, j, MOL_ORDER[num(t[1], line, 'the bond order')] ?? 1);
    }
  }
  return { name: (lines[0] ?? '').trim(), elements, positions, bonds, warnings: [] };
}

const WATER = new Set(['HOH', 'WAT', 'DOD']);

export function parsePDB(text) {
  const lines = text.split(/\r?\n/);
  const elements = [];
  const positions = [];
  const indexOfSerial = new Map();
  const conect = [];
  let name = '';
  let waters = 0;
  for (let k = 0; k < lines.length; k++) {
    const l = lines[k];
    const lineNo = k + 1;
    const rec = l.slice(0, 6);
    if (rec === 'ENDMDL') break; // first model only
    if (rec === 'HEADER' && !name) name = l.slice(10, 50).trim();
    if (rec === 'COMPND' && !name) name = l.slice(10).trim();
    if (rec === 'ATOM  ' || rec === 'HETATM') {
      const altLoc = l[16];
      if (altLoc && altLoc !== ' ' && altLoc !== 'A') continue;
      if (WATER.has(l.slice(17, 20).trim())) { waters++; continue; }
      const symbol = normalizeSymbol(l.slice(76, 78)) || normalizeSymbol(l.slice(12, 14).replace(/[^A-Za-z]/g, ''));
      if (!symbol) throw new ParseError(lineNo, 'cannot tell the element of this atom');
      indexOfSerial.set(l.slice(6, 11).trim(), elements.length);
      elements.push(symbol);
      positions.push(num(l.slice(30, 38), lineNo, 'x'), num(l.slice(38, 46), lineNo, 'y'), num(l.slice(46, 54), lineNo, 'z'));
    } else if (rec === 'CONECT') {
      const fields = [11, 16, 21, 26, 31].map((c) => l.slice(c - 5, c).trim()).filter(Boolean);
      conect.push({ fields, lineNo });
    }
  }
  const warnings = waters ? [`Skipped ${waters} water atoms.`] : [];
  if (!conect.length) return { name, elements, positions, bonds: null, warnings };
  const bonds = [];
  const seen = new Set();
  for (const { fields: [from, ...to], lineNo } of conect) {
    const i = indexOfSerial.get(from);
    if (i === undefined) continue; // CONECT to a skipped water or altloc atom
    for (const s of to) {
      const j = indexOfSerial.get(s);
      if (j === undefined) continue;
      if (!Number.isInteger(Number(s))) throw new ParseError(lineNo, `bad atom serial "${s}"`);
      addBond(bonds, seen, i, j, 1);
    }
  }
  return { name, elements, positions, bonds, warnings };
}
