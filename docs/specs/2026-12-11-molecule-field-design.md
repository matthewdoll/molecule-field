# molecule-field: design spec

Date: 2026-12-11. Status: approved in conversation (sections 1 and 2), written up here.

## Purpose

A generator for animated backgrounds of floating 3D ball-and-stick molecules, aimed at websites and desktop wallpapers. People pick molecules, tune how they look and move, and export the result. It is a public tool at `matthewdoll.co.uk/molecule-field`, and it also drives the background of the owner's site.

## Scope

**v1:**
- Molecules: small molecules and natural products, resolved by common name, IUPAC name or SMILES, or imported from a file.
- DNA pillars built from a typed sequence.
- Pieces: the engine, the editor (full and compact), and the scene file.
- Exports: the website snippet, a standalone HTML file and PNG stills.

**Next, in order:**
1. Site integration, which waits on the owner's Ir/Pt structure files.
2. Proteins, via an RCSB/AlphaFold search and Mol* glTF export baked to meshes.
3. Video export with seamless loops.

**Not planned:** a native desktop app. The standalone HTML file covers desktop wallpaper through Wallpaper Engine, Lively and Plash.

## Findings that shaped the design (observed 2026-12-11)

**Which sources can supply what:**

| Finding | Consequence |
|---|---|
| PubChem serves 3D conformers only for organics up to about 50 heavy atoms. Caffeine, cholesterol and strychnine work. Paclitaxel (62), C60 (60), vancomycin (101), B12 (93), ferrocene and cisplatin return 404. | PubChem is the first source, never the only one |
| PubChem name lookup misses systematic names that are not in its synonym list. `4-(2-chloroethyl)-3-methylheptan-2-one` returns 404, while OPSIN (`https://www.ebi.ac.uk/opsin/ws/<name>.smi`) returns its SMILES | Names that miss go to OPSIN, then on as SMILES |
| PDB Chemical Component Dictionary ideal SDFs exist for C60 (`60C`) and heme (`HEM`) | Second source, for cofactors and odd molecules |
| PubChem, OPSIN, RCSB (files and data APIs) and AlphaFold all send CORS headers allowing `https://matthewdoll.co.uk`. COD did not respond in two tries | The editor is a static page with no server. COD is not used |

**How 3D generation behaves:**

| Finding | Consequence |
|---|---|
| RDKit.js MinimalLib's type definitions expose only 2D coordinate generation | It is not used for 3D |
| OpenChemLib 9.26.0 (BSD-3) `ConformerGenerator` plus `ForceFieldMMFF94` in Node takes 0.3 s for caffeine and about 8.3 s for paclitaxel (113 atoms, C–C 1.37–1.62 Å). It produced a ferrocene with Fe left unbonded. You must call `OCL.Resources.registerFromNodejs()` in Node, or `registerFromUrl()` in a browser, first | Generation runs in a Web Worker with progress and a timeout. Large curated molecules are pre-baked. Generated metal complexes get a warning that points to file import |

## Architecture

There is one repo with plain ES modules and no build step or framework. This matches the owner's site, which loads `three@0.169.0` from unpkg through an import map.

| Part | Folder | Job | May import |
|---|---|---|---|
| Engine | `engine/v1/` | Draws and moves a scene. Does no network or chemistry | `three` (bare specifier, resolved by the host page's import map) |
| Structure pipeline | `chem/` | Turns a query or file into 3D atoms and bonds, builds DNA, holds the curated library | `openchemlib`, `engine/v1/elements.js` |
| Editor | `index.html`, `editor/` | The user interface, live preview and exports | engine, chem |
| Scene file | JSON | The contract between the editor and the engine | — |

The engine folder is versioned because pasted snippets load it from `matthewdoll.co.uk/molecule-field/engine/v1/`. Only compatible changes go into `v1/`. A breaking change to the engine or scene format starts `v2/` and leaves `v1/` in place.

Other folders:

| Folder | Holds |
|---|---|
| `library/` | Pre-baked curated molecules (`index.json` plus one JSON file per molecule) |
| `scenes/` | Example scenes |
| `scripts/bake-library.mjs` | Builds `library/` |
| `test/` | `node --test` suites |

Element data shared by the engine and chem lives in `engine/v1/elements.js`: symbol, mass, covalent radius (Cordero 2008), van der Waals radius and Jmol colour.

## Scene file (format version 1)

```jsonc
{
  "format": "molecule-field/scene",
  "version": 1,
  "molecules": [{
    "id": "caffeine",
    "name": "Caffeine",
    "source": { "kind": "pubchem", "ref": "2519" },  // pubchem | pdb-ccd | generated | file
    "elements": ["C", "N", "..."],
    "positions": [0.12, -1.3, 0.4, "..."],           // Å, flat xyz, centred on centroid, 3 dp
    "bonds": [[0, 1, 1], [1, 2, 2]],                 // [i, j, order]; order 1|2|3, 4 = aromatic
    "abundance": 1,                                  // relative share of the population
    "size": 1                                        // per-molecule scale multiplier
  }],
  "helices": [{
    "id": "dna-1",
    "sequence": "GATTACAGATTACA",                     // strand 1, 5'→3'; strand 2 is its complement
    "rise": 3.38, "twist": 36,                        // Å and degrees per base pair
    "atomic":  { "elements": [], "positions": [], "bonds": [] },  // one copy of the sequence, axis +y from y=0
    "cartoon": { "strands": [[], []],                 // flat xyz of the P atoms, per strand
                 "rungs": [[0, 0, 0, 0, 0, 0, "A"]] },// C1'(strand 1) xyz, C1'(strand 2) xyz, base on strand 1
    "style": "cartoon",                               // cartoon | atomic
    "motion": "spin",                                 // spin | rise
    "count": 1
  }],
  "settings": {}                                      // see the settings reference; missing keys take defaults
}
```

If the sequence length is a multiple of 10, the helix is geometrically periodic. "Rise" mode tiles copy *k* offset by *k·N·rise* along the axis and turned by *k·N·twist*, which gives an endless column.

## Settings reference (defaults)

| Group | Key | Default | Range or values |
|---|---|---|---|
| molecules | `density` | 12 | 1–60 molecules per 1000×1000 CSS px (count follows viewport area) |
| | `scale` | 1 | 0.2–4. At 1, a molecule with about 25 heavy atoms is about 140 CSS px across at focus depth |
| | `trueScale` | false | When true, per-molecule `size` is ignored and all molecules share one Å→px scale |
| | `hydrogens` | true | Show or hide hydrogen atoms |
| look | `colorMode` | `"element"` | `element` (Jmol) \| `tint` (one hue, lightness from element) \| `custom` |
| | `tint` | `"#6aa8ff"` | Hue used for `tint` mode |
| | `customColors` | `{}` | Element → hex, used in `custom` mode; missing elements fall back to Jmol |
| | `bondColor` | `"split"` | `split` (each half takes its atom's colour) or a hex value |
| | `atomRadius` | 0.25 | Multiplier on the van der Waals radius |
| | `bondRadius` | 0.12 | Å |
| | `background` | `{ "mode": "solid", "color": "#0f1218" }` | Mode `solid` or `transparent` |
| depth | `layers` | 3 | Fixed at 3 in v1 |
| | `depthRange` | 0.6 | 0–1, how far apart the layers sit |
| | `focus` | 0.3 | 0 (near) to 1 (far) |
| | `blur` | 6 | 0–20 px, maximum blur at the farthest layer from focus |
| | `fade` | 0.5 | 0–1, opacity loss for the farthest layer |
| motion | `mode` | `"thermal"` | `thermal` \| `manual` |
| | `temperature` | 300 | 50–1500 (K) |
| | `speed`, `speedSpread` | 20, 0.5 | Manual mode: CSS px/s, and spread as a fraction |
| | `spin`, `spinSpread` | 12, 0.5 | Manual mode: degrees/s, and spread as a fraction |
| | `direction` | `"random"` | `random` \| `shared` |
| | `angle`, `angleSpread` | 90, 30 | Degrees, for `shared` (90 = rising) |
| | `wander` | 0.2 | 0 (straight lines) to 1 |
| seed | `seed`, `reshuffleOnLoad` | 1, false | |
| performance | `fps`, `dprCap` | 60, 1.5 | fps 30 \| 60 |
| helix | `helixSpin`, `helixRiseSpeed`, `helixScale` | 15, 20, 1 | deg/s, CSS px/s, multiplier. At 1, a 20 bp pillar is 55% of viewport height; `trueScale` uses the molecules' Å→px scale instead |

**Thermal mode:**
- In-plane speed follows the 2D Maxwell–Boltzmann (Rayleigh) distribution with σ = c_v·√(T/M), where M is the molecular mass.
- Spin uses a random fixed axis with |ω| drawn from Maxwell, σ = c_ω·√(T/Ī), where Ī is the mean principal moment of inertia.
- c_v and c_ω are chosen so the defaults look calm: a caffeine-sized molecule moves about 20 px/s at 300 K. The shape of the distribution and the mass dependence are real; the absolute speed is scaled to the screen.

**Wander:** the heading performs a random walk with a strength set by `wander`. Speed is preserved.

## Engine

**API**, in `engine/v1/molecule-field.js`:

```js
const field = createMoleculeField(container, scene, { settings }); // creates its own canvases in container
field.setSettings(partial); field.setScene(scene); field.shuffle(seed);
await field.toPNG({ width, height });   // Blob; must match on-screen look, blur included
field.pause(); field.resume(); field.destroy();
```

**Rendering:**
- Each molecule type gets one merged geometry: spheres plus split-colour bond cylinders, with vertex colours.
- Draw each type as an `InstancedMesh` per depth layer. Per frame, update one matrix per molecule.
- Lower the sphere segment count for large molecules.

**Depth:**
- Each of the 3 layers is its own canvas, blurred with CSS `filter: blur()` as the site does today. A single-context render-target blur is acceptable if it looks the same and costs less.
- Each molecule keeps its depth and moves only in its own plane.
- It wraps around a box equal to the visible frustum at its depth, plus its bounding radius.

**Behaviour:**
- The PRNG is seeded (mulberry32), so a seed reproduces a layout.
- Pauses on `visibilitychange`, and when `IntersectionObserver` reports the field is offscreen.
- With `prefers-reduced-motion`, renders a single still frame.
- If WebGL is unavailable, it leaves the container empty and does not throw.

**Target:** 60 fps with 150 molecules of about 30 atoms on a recent laptop.

## Structure pipeline

**`chem/resolve.js`, `resolveQuery(text, { onProgress, signal })`:**
1. If the text parses as SMILES in OpenChemLib and contains no spaces, take the SMILES path. Otherwise treat it as a name.
2. Name: try PubChem name→CID. On a miss, try OPSIN name→SMILES, then continue on the SMILES path.
3. SMILES: try PubChem SMILES→CID.
4. 3D structure:
   - with a CID, use PubChem's 3D SDF
   - otherwise try the RCSB chemical search (SMILES → chemical component ID) and that component's `_ideal.sdf`
   - otherwise generate it with OpenChemLib in `chem/generate.worker.js`: add explicit hydrogens, ConformerGenerator, then MMFF94s minimise, with progress events and a 90 s timeout
5. Return `{ name, source, elements, positions, bonds, warnings }`, centred on the centroid.

If a transition metal is present and the structure was generated, add a warning recommending file import.

**Files** (`chem/parse.js`):
- Formats: XYZ, SDF/MOL V2000 (V3000 if cheap) and PDB (ATOM/HETATM, plus CONECT).
- Explicit bonds are used as given.
- Otherwise `chem/bonds.js` infers bonds: d < (r_cov,a + r_cov,b) × 1.15, or × 1.25 when one partner is a transition metal.
- Parse errors name the line.
- Files are read locally and never uploaded.

**DNA** (`chem/dna.js`), `buildBDNA(sequence)` returns `{ atomic, cartoon }`:
- B-DNA with rise 3.38 Å and twist 36°, right-handed, built from per-base-pair template nucleotides; the complementary strand is generated automatically.
- Accepts only A/C/G/T, 1–200 bp. Hydrogens are not needed.
- Acceptance: right-handed; 10 bp per turn; backbone O3′(i)–P(i+1) distances 1.4–1.9 Å; Watson–Crick partners facing each other across the axis.

**Library:** `library/` holds about 30 curated molecules, pre-baked by `scripts/bake-library.mjs` with the source recorded.

| Group | Molecules |
|---|---|
| Small | caffeine, theobromine, aspirin, paracetamol, ibuprofen, nicotine, menthol, vanillin, capsaicin, dopamine, serotonin, adrenaline, glucose, ascorbic acid |
| Medium | cholesterol, testosterone, estradiol, morphine, quinine, strychnine, penicillin G, artemisinin, β-carotene |
| Large | paclitaxel, erythromycin, vancomycin (all generated), heme (`HEM`), chlorophyll a (`CLA`), cyanocobalamin, C60 (`60C`), ATP |

The large ones come from PDB CCD where possible. Any molecule that fails to bake is listed in the bake log and left out, never faked.

As built: paclitaxel (CCD `TA1`) and erythromycin (CCD `ERY`) come from the CCD and only vancomycin is generated. Cyanocobalamin is left out: CCD `CNC_ideal.sdf` has an O–H pair 0.47 Å apart and PubChem has no 3D record (see `library/bake-log.json`).

## Editor

`index.html` is the full editor: a control panel next to a live engine preview.

**Panels:**
- **Molecules:** the library grid; one search box that auto-detects name, IUPAC or SMILES; file drop or import; the chosen list with abundance and size sliders.
- **DNA:** sequence, style, motion and count.
- **Look, Depth and focus, Motion, Performance:** the settings from the reference above.
- **Seed** and a Shuffle button.

**Behaviour:**
- Search shows each step ("PubChem…", "OPSIN…", "Generating 3D, ~10 s…") and can be cancelled.
- Editor state persists in `localStorage`.

**Compact mode** (`?compact=1`, for iframing into the owner's Projects panel):
- the preview
- a molecule preset picker
- density, speed and blur sliders
- an "Open full editor" link

## Exports (v1)

| Export | Content |
|---|---|
| Snippet | Copy-to-clipboard HTML (import map, container, module script) plus a download of `scene.json` |
| Standalone HTML | One file containing three, the engine and the scene inlined. It must work from `file://` with no network (for example a blob-URL module bootstrap that rewrites the `three` specifier) |
| PNG | Current view, 1920×1080, 3840×2160 or 5120×2880, with blur included |
| Scene JSON | Download and re-import |

## Error handling

- **Network and not-found:** an inline message naming which sources were tried.
- **Generation timeout or failure:** an inline message, and the rest of the editor keeps working.
- **Files:** parse errors name the line.
- **Engine:**
  - It validates the scene and throws one clear error listing the bad keys.
  - Unknown settings keys are ignored with a console warning.
  - No WebGL means an empty container, not an exception.

## Testing

**`npm test`** (`node --test`, no dependencies beyond the repo's own) covers:
- Parsers: XYZ, SDF and PDB fixtures.
- Bond perception: caffeine coordinates with their bonds stripped reproduce the SDF bonds.
- DNA builder: the acceptance list above.
- Thermal sampling: mean speed scales as 1/√M within tolerance.
- Seeded PRNG determinism.
- Scene validation.

**Browser checks** (preview pane, `python3 -m http.server 8000`):
- the demo scene renders
- fps holds at the target
- blur layers, wrap and pause-on-hidden work
- the editor flows (search by name, IUPAC, SMILES and file; DNA)
- every export opens and matches the preview, with the standalone file opened from `file://`

**Not verifiable here:** behaviour inside Wallpaper Engine, Lively and Plash, and Safari's canvas `filter` support for PNG blur. These are reported as unverified.

## Site integration (later phase)

1. Replace `initBackground` (`matthewdoll.github.io/app.js:286`, canvas `#bg-canvas`) with the engine.
2. Load the published scene of the owner's Ir/Pt complexes from their own files, which the owner confirms by hand.
3. Use a custom palette matching the site: Pt `#cfcfcf`, Ir `#9fa6b3`, N `#3b5bdb`, O `#e03131`, bonds `#d9d7cf`.
4. Show the editor's compact mode in the Projects panel through an iframe.
5. Nothing is pushed to the site without the owner's go-ahead.
