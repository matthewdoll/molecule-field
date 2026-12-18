// Element data shared by the engine and the structure pipeline, H (1) to Bi (83).
//
// Sources (fetched 2026-12-11, merged by script, not typed by hand):
// - mass, vdwRadius: PubChem periodic table,
//   https://pubchem.ncbi.nlm.nih.gov/rest/pug/periodictable/JSON
//   (AtomicWeight in u; AtomicRadius in pm, which PubChem labels "Van der Waals
//   Atomic Radius", converted to Å).
// - covalentRadius: Cordero et al., "Covalent radii revisited", Dalton Trans. 2008,
//   2832-2838, as tabulated in ASE (ase/data/__init__.py). Where Cordero gives
//   several values, ASE's choice is kept: C sp3, low-spin Mn/Fe/Co.
// - color: Jmol default CPK colours, Jmol-SwingJS src/org/jmol/c/PAL.java argbsCpk.
//   (PubChem's CPKHexColor is the same table but drops Er and mangles Pd.)

// [Z, symbol, name, mass (u), covalentRadius (Å), vdwRadius (Å), Jmol colour]
const ROWS = [
  [1, 'H', 'Hydrogen', 1.008, 0.31, 1.20, '#ffffff'],
  [2, 'He', 'Helium', 4.0026, 0.28, 1.40, '#d9ffff'],
  [3, 'Li', 'Lithium', 7, 1.28, 1.82, '#cc80ff'],
  [4, 'Be', 'Beryllium', 9.012183, 0.96, 1.53, '#c2ff00'],
  [5, 'B', 'Boron', 10.81, 0.84, 1.92, '#ffb5b5'],
  [6, 'C', 'Carbon', 12.011, 0.76, 1.70, '#909090'],
  [7, 'N', 'Nitrogen', 14.007, 0.71, 1.55, '#3050f8'],
  [8, 'O', 'Oxygen', 15.999, 0.66, 1.52, '#ff0d0d'],
  [9, 'F', 'Fluorine', 18.99840316, 0.57, 1.35, '#90e050'],
  [10, 'Ne', 'Neon', 20.18, 0.58, 1.54, '#b3e3f5'],
  [11, 'Na', 'Sodium', 22.9897693, 1.66, 2.27, '#ab5cf2'],
  [12, 'Mg', 'Magnesium', 24.305, 1.41, 1.73, '#8aff00'],
  [13, 'Al', 'Aluminum', 26.981538, 1.21, 1.84, '#bfa6a6'],
  [14, 'Si', 'Silicon', 28.085, 1.11, 2.10, '#f0c8a0'],
  [15, 'P', 'Phosphorus', 30.973762, 1.07, 1.80, '#ff8000'],
  [16, 'S', 'Sulfur', 32.07, 1.05, 1.80, '#ffff30'],
  [17, 'Cl', 'Chlorine', 35.45, 1.02, 1.75, '#1ff01f'],
  [18, 'Ar', 'Argon', 39.9, 1.06, 1.88, '#80d1e3'],
  [19, 'K', 'Potassium', 39.0983, 2.03, 2.75, '#8f40d4'],
  [20, 'Ca', 'Calcium', 40.08, 1.76, 2.31, '#3dff00'],
  [21, 'Sc', 'Scandium', 44.95591, 1.70, 2.11, '#e6e6e6'],
  [22, 'Ti', 'Titanium', 47.867, 1.60, 1.87, '#bfc2c7'],
  [23, 'V', 'Vanadium', 50.9415, 1.53, 1.79, '#a6a6ab'],
  [24, 'Cr', 'Chromium', 51.996, 1.39, 1.89, '#8a99c7'],
  [25, 'Mn', 'Manganese', 54.93804, 1.39, 1.97, '#9c7ac7'],
  [26, 'Fe', 'Iron', 55.84, 1.32, 1.94, '#e06633'],
  [27, 'Co', 'Cobalt', 58.93319, 1.26, 1.92, '#f090a0'],
  [28, 'Ni', 'Nickel', 58.693, 1.24, 1.63, '#50d050'],
  [29, 'Cu', 'Copper', 63.55, 1.32, 1.40, '#c88033'],
  [30, 'Zn', 'Zinc', 65.4, 1.22, 1.39, '#7d80b0'],
  [31, 'Ga', 'Gallium', 69.723, 1.22, 1.87, '#c28f8f'],
  [32, 'Ge', 'Germanium', 72.63, 1.20, 2.11, '#668f8f'],
  [33, 'As', 'Arsenic', 74.92159, 1.19, 1.85, '#bd80e3'],
  [34, 'Se', 'Selenium', 78.97, 1.20, 1.90, '#ffa100'],
  [35, 'Br', 'Bromine', 79.9, 1.20, 1.83, '#a62929'],
  [36, 'Kr', 'Krypton', 83.8, 1.16, 2.02, '#5cb8d1'],
  [37, 'Rb', 'Rubidium', 85.468, 2.20, 3.03, '#702eb0'],
  [38, 'Sr', 'Strontium', 87.62, 1.95, 2.49, '#00ff00'],
  [39, 'Y', 'Yttrium', 88.90584, 1.90, 2.19, '#94ffff'],
  [40, 'Zr', 'Zirconium', 91.22, 1.75, 1.86, '#94e0e0'],
  [41, 'Nb', 'Niobium', 92.90637, 1.64, 2.07, '#73c2c9'],
  [42, 'Mo', 'Molybdenum', 95.95, 1.54, 2.09, '#54b5b5'],
  [43, 'Tc', 'Technetium', 96.90636, 1.47, 2.09, '#3b9e9e'],
  [44, 'Ru', 'Ruthenium', 101.1, 1.46, 2.07, '#248f8f'],
  [45, 'Rh', 'Rhodium', 102.9055, 1.42, 1.95, '#0a7d8c'],
  [46, 'Pd', 'Palladium', 106.42, 1.39, 2.02, '#006985'],
  [47, 'Ag', 'Silver', 107.868, 1.45, 1.72, '#c0c0c0'],
  [48, 'Cd', 'Cadmium', 112.41, 1.44, 1.58, '#ffd98f'],
  [49, 'In', 'Indium', 114.818, 1.42, 1.93, '#a67573'],
  [50, 'Sn', 'Tin', 118.71, 1.39, 2.17, '#668080'],
  [51, 'Sb', 'Antimony', 121.76, 1.39, 2.06, '#9e63b5'],
  [52, 'Te', 'Tellurium', 127.6, 1.38, 2.06, '#d47a00'],
  [53, 'I', 'Iodine', 126.9045, 1.39, 1.98, '#940094'],
  [54, 'Xe', 'Xenon', 131.29, 1.40, 2.16, '#429eb0'],
  [55, 'Cs', 'Cesium', 132.905452, 2.44, 3.43, '#57178f'],
  [56, 'Ba', 'Barium', 137.33, 2.15, 2.68, '#00c900'],
  [57, 'La', 'Lanthanum', 138.9055, 2.07, 2.40, '#70d4ff'],
  [58, 'Ce', 'Cerium', 140.116, 2.04, 2.35, '#ffffc7'],
  [59, 'Pr', 'Praseodymium', 140.90766, 2.03, 2.39, '#d9ffc7'],
  [60, 'Nd', 'Neodymium', 144.24, 2.01, 2.29, '#c7ffc7'],
  [61, 'Pm', 'Promethium', 144.91276, 1.99, 2.36, '#a3ffc7'],
  [62, 'Sm', 'Samarium', 150.4, 1.98, 2.29, '#8fffc7'],
  [63, 'Eu', 'Europium', 151.964, 1.98, 2.33, '#61ffc7'],
  [64, 'Gd', 'Gadolinium', 157.25, 1.96, 2.37, '#45ffc7'],
  [65, 'Tb', 'Terbium', 158.92535, 1.94, 2.21, '#30ffc7'],
  [66, 'Dy', 'Dysprosium', 162.5, 1.92, 2.29, '#1fffc7'],
  [67, 'Ho', 'Holmium', 164.93033, 1.92, 2.16, '#00ff9c'],
  [68, 'Er', 'Erbium', 167.26, 1.89, 2.35, '#00e675'],
  [69, 'Tm', 'Thulium', 168.93422, 1.90, 2.27, '#00d452'],
  [70, 'Yb', 'Ytterbium', 173.05, 1.87, 2.42, '#00bf38'],
  [71, 'Lu', 'Lutetium', 174.9667, 1.87, 2.21, '#00ab24'],
  [72, 'Hf', 'Hafnium', 178.49, 1.75, 2.12, '#4dc2ff'],
  [73, 'Ta', 'Tantalum', 180.9479, 1.70, 2.17, '#4da6ff'],
  [74, 'W', 'Tungsten', 183.84, 1.62, 2.10, '#2194d6'],
  [75, 'Re', 'Rhenium', 186.207, 1.51, 2.17, '#267dab'],
  [76, 'Os', 'Osmium', 190.2, 1.44, 2.16, '#266696'],
  [77, 'Ir', 'Iridium', 192.22, 1.41, 2.02, '#175487'],
  [78, 'Pt', 'Platinum', 195.08, 1.36, 2.09, '#d0d0e0'],
  [79, 'Au', 'Gold', 196.96657, 1.36, 1.66, '#ffd123'],
  [80, 'Hg', 'Mercury', 200.59, 1.32, 2.09, '#b8b8d0'],
  [81, 'Tl', 'Thallium', 204.383, 1.45, 1.96, '#a6544d'],
  [82, 'Pb', 'Lead', 207, 1.46, 2.02, '#575961'],
  [83, 'Bi', 'Bismuth', 208.9804, 1.48, 2.07, '#9e4fb5'],];

// PubChem GroupBlock "Transition metal" (groups 3-12, without La and the lanthanides).
const TRANSITION_METALS = new Set([
  'Sc', 'Ti', 'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn',
  'Y', 'Zr', 'Nb', 'Mo', 'Tc', 'Ru', 'Rh', 'Pd', 'Ag', 'Cd',
  'Hf', 'Ta', 'W', 'Re', 'Os', 'Ir', 'Pt', 'Au', 'Hg',
]);

/** @type {Record<string, {Z:number, symbol:string, name:string, mass:number, covalentRadius:number, vdwRadius:number, color:string, transitionMetal:boolean}>} */
export const ELEMENTS = Object.freeze(Object.fromEntries(ROWS.map(([Z, symbol, name, mass, covalentRadius, vdwRadius, color]) =>
  [symbol, Object.freeze({ Z, symbol, name, mass, covalentRadius, vdwRadius, color, transitionMetal: TRANSITION_METALS.has(symbol) })])));

/** Elements in atomic-number order (index 0 is H). */
export const ELEMENT_LIST = Object.freeze(ROWS.map(([, symbol]) => ELEMENTS[symbol]));

/** Used for symbols outside H-Bi (dummy atoms, heavier elements): Jmol's pink for unknowns. */
export const UNKNOWN_ELEMENT = Object.freeze({
  Z: 0, symbol: 'X', name: 'Unknown', mass: 0, covalentRadius: 1.5, vdwRadius: 2.0, color: '#ff1493', transitionMetal: false,
});

/** 'FE', 'fe' and 'Fe' all become 'Fe'. Returns '' for an empty input. */
export function normalizeSymbol(raw) {
  const s = String(raw ?? '').trim();
  return s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : '';
}

/** Element record for a symbol in any case, or UNKNOWN_ELEMENT. */
export function getElement(symbol) {
  return ELEMENTS[normalizeSymbol(symbol)] ?? UNKNOWN_ELEMENT;
}

export function isTransitionMetal(symbol) {
  return TRANSITION_METALS.has(normalizeSymbol(symbol));
}
