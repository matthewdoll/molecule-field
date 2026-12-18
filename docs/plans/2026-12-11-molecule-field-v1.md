# molecule-field v1: build plan

Spec: `docs/specs/2026-12-11-molecule-field-design.md`. Written before any feature code.

Phases A and B run in parallel; they touch separate folders. C starts when both are done. Nobody commits: the owner decides when.

## Phase A: structure pipeline, DNA builder, library

**Owns:**
- `chem/`
- `engine/elements.js` (shared element table; B reads it but never edits it)
- `library/`
- `scripts/bake-library.mjs`
- `test/chem-*.test.mjs` and `test/fixtures/`

**Steps:**
1. Write `engine/elements.js` first: symbol, mass, covalent radius, van der Waals radius and Jmol colour for H through Bi, plus the transition metals.
2. Build the parsers and bond perception, with tests.
3. Build `resolveQuery` and the generation worker. Check the browser loading path for OpenChemLib (CDN URL, plus `Resources.registerFromUrl`) and the RCSB chemical-search query shape by running them, not by reading docs.
4. Build `buildBDNA`, with tests against the spec's acceptance list.
5. Run `bake-library.mjs`, record the source per molecule, and list any failures.

**Done when:** `npm test` is green, `library/index.json` lists the baked molecules, and a browser smoke page (`chem/dev.html`) resolves caffeine, a systematic IUPAC name, a SMILES and paclitaxel.

## Phase B: engine

**Owns:** `engine/` (except `elements.js`), `scenes/`, `demo.html` and `test/engine-*.test.mjs`.

**Steps:**
1. Write the scene validation and default settings.
2. Write the seeded PRNG, thermal and manual motion sampling, wander and wrap. Keep them as pure modules with tests.
3. Build the renderer: merged per-type geometry, `InstancedMesh` per layer, 3 blurred layers, colour modes.
4. Draw helices: cartoon (backbone tubes through the P positions, plus base rungs) and atomic. Support spin and the endless rise.
5. Add pause, reduced motion, the no-WebGL fallback, `toPNG` and `destroy`.
6. Make `demo.html` show a fixture scene (`scenes/demo.json`) built from PubChem 3D SDFs for a few molecules, plus one synthetic helix until A's builder lands.

**Done when:** tests are green, the demo is at 60 fps with 150 molecules in the preview pane, and each settings group visibly works.

## Phase C: editor and exports

**Owns:** `index.html`, `editor/` and `scenes/` presets.

**Done when:** every flow in the spec's Editor and Exports sections works in the preview pane, the standalone export works from `file://`, compact mode works in an iframe, and state survives a reload.

## Phase D: verification

Run an independent check of the spec against the built thing, then fix what it finds.

## Later

1. Site integration, which waits on the owner's Ir/Pt files.
2. Proteins.
3. Video.
