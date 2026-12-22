# molecule-field

Animated backgrounds of floating 3D ball-and-stick molecules, for websites and desktop wallpapers.

**Use it here: [matthewdoll.co.uk/molecule-field](https://matthewdoll.co.uk/molecule-field/)**

Pick molecules, set how they look and move, and export the result. It runs entirely in the browser, with nothing to install.

## What it does

- **Molecules:** choose from a library of 30, search by common name, IUPAC name or SMILES, or import an `.xyz`, `.sdf`, `.mol` or `.pdb` file. Imported files are read in the browser and never uploaded.
- **DNA:** type a sequence to get a B-DNA helix, drawn as a cartoon or atom by atom, that spins in place or rises endlessly.
- **Motion:** speeds and spins follow a Maxwell–Boltzmann distribution set by a temperature slider, so heavier molecules drift more slowly. The shape and mass dependence are physical; the absolute speed is scaled to the screen. There is also a manual mode.
- **Look:** element colours, a single tint or your own palette, with adjustable density, size, focus and blur.

## Exports

| Export | Use |
|---|---|
| Website snippet | Paste into a page for a live background |
| Standalone HTML | One file that runs offline |
| PNG | Stills at 1080p, 4K or 5K |
| Scene JSON | Save a scene and load it again later |

If your page already has an import map, add the snippet's `three` entry to it instead of pasting a second one.

Snippets load the engine from `engine/v1/`. Only compatible changes go into that folder. A breaking change gets a new `v2/` folder, so pasted snippets keep working.

## Where the structures come from

A search tries each source in turn and shows which one it used:

1. [PubChem](https://pubchem.ncbi.nlm.nih.gov/) 3D conformers. IUPAC names PubChem doesn't know are parsed by [OPSIN](https://www.ebi.ac.uk/opsin/).
2. The [PDB Chemical Component Dictionary](https://www.wwpdb.org/data/ccd), for larger molecules and cofactors.
3. A structure generated in the browser by [OpenChemLib](https://github.com/cheminfo/openchemlib-js) and relaxed with the MMFF94s force field.

Generated structures are one plausible conformer, not an experimental geometry. They are unreliable for metal complexes, so import a file for those.

## Run it locally

There is no build step. Serve the folder and open <http://localhost:8000>:

```bash
python3 -m http.server 8000
```

To run the tests (Node 24):

```bash
npm install && npm test
```

## Layout

| Folder | Contents |
|---|---|
| `engine/v1/` | Draws and animates a scene. Depends only on [three.js](https://threejs.org/) |
| `chem/` | Structure search, file parsers, bond perception, 3D generation and the DNA builder |
| `editor/` | The interface and exports |
| `library/`, `scenes/` | Prepared molecules and example scenes |
| `docs/` | Design spec and build plan |

## Licence

[MIT](LICENSE)
