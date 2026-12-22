// Helix instances: cartoon or atomic geometry, spinning in place or rising endlessly.
import * as THREE from 'three';
import { mulberry32 } from './random.js';
import { riseTiles, joinBonds, nextCopyPosition } from './helix-tiles.js';
import { LAYERS, layerZ, frustumHalf } from './depth.js';
import { buildMoleculeGeometry, buildHelixCartoon } from './geometry.js';
import { atomColorFn, baseColorFn } from './colors.js';

const Y = new THREE.Vector3(0, 1, 0);
const DEG = Math.PI / 180;

// helixScale 1 makes a 20 bp pillar (at the standard 3.38 Å rise) span this share of the
// viewport height at the middle layer. With trueScale, helices share the molecules' Å→px scale.
const PILLAR_SHARE = 0.55;
const REF_PILLAR = 20 * 3.38;

/** CSS px per Å for helices on the z = 0 plane. */
export function helixPxPerAngstrom(settings, viewHeight, moleculePxPerAngstrom) {
  const base = settings.trueScale ? moleculePxPerAngstrom * settings.scale : (PILLAR_SHARE * viewHeight) / REF_PILLAR;
  return base * settings.helixScale;
}

/**
 * Build meshes for every helix copy and add them to the layer scenes.
 * Returns { update(dt, ctx), dispose() }. ctx: { settings, view, pxPerAngstrom }.
 */
export function createHelices(helices, settings, layers, material, view, pxPerAngstrom) {
  const rng = mulberry32(settings.seed ^ 0x85ebca6b);
  const colorOf = atomColorFn(settings), colorOfBase = baseColorFn(settings);
  const items = [];
  for (const h of helices) {
    const n = h.sequence.length, rise = h.rise ?? 3.38, twist = h.twist ?? 36;
    const length = n * rise; // Å per copy of the sequence
    const joins = h.style === 'atomic' && h.motion === 'rise'
      ? joinBonds(h.atomic, rise, twist, n).map(({ i, j }) => ({ i, to: nextCopyPosition(h.atomic.positions, j, rise, twist, n), symbol: h.atomic.elements[j] }))
      : [];
    const built = h.style === 'atomic'
      ? buildMoleculeGeometry(h.atomic, { colorOf, bondColor: settings.bondColor, atomRadius: settings.atomRadius, bondRadius: settings.bondRadius, hydrogens: settings.hydrogens, joins })
      : buildHelixCartoon(h, { backboneColor: colorOf('P'), colorOfBase, extend: h.motion === 'rise' });
    for (let c = 0; c < (h.count ?? 1); c++) {
      const layer = Math.min(LAYERS - 1, Math.floor(rng() * LAYERS));
      const item = {
        h, layer, length, tileTwist: n * twist, geometry: built.geometry, radius: built.radius,
        u: 2 * rng() - 1, v: 2 * rng() - 1, angle: 360 * rng(), offset: 0, mesh: null,
      };
      item.mesh = new THREE.InstancedMesh(built.geometry, material, h.motion === 'rise' ? tileCount(item, settings, view, pxPerAngstrom) : 1);
      item.mesh.frustumCulled = false;
      layers[layer].scene.add(item.mesh);
      items.push(item);
    }
  }

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), centre = new THREE.Matrix4();

  function update(dt, s0) {
    const k = helixPxPerAngstrom(s0, view.height, pxPerAngstrom);
    for (const it of items) {
      const z = layerZ(it.layer, s0.depthRange, view.camDist);
      const half = frustumHalf(z, view.camDist, view.width / view.height);
      const x = it.u * half.x * 0.85;
      s.set(k, k, k);
      if (it.h.motion === 'spin') {
        it.angle += s0.helixSpin * dt;
        q.setFromAxisAngle(Y, it.angle * DEG);
        p.set(x, it.v * Math.max(0, half.y - (it.length * k) / 2), z);
        centre.makeTranslation(0, -it.length / 2, 0);
        m.compose(p, q, s).multiply(centre);
        it.mesh.setMatrixAt(0, m);
      } else {
        it.offset += s0.helixRiseSpeed * dt;
        const tiles = riseTiles(it.offset, it.length * k, it.tileTwist, it.mesh.count);
        tiles.forEach((t, j) => {
          q.setFromAxisAngle(Y, (t.angle + it.angle) * DEG);
          p.set(x, t.y, z);
          it.mesh.setMatrixAt(j, m.compose(p, q, s));
        });
      }
      it.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  function dispose() {
    const geoms = new Set();
    for (const it of items) { it.mesh.removeFromParent(); it.mesh.dispose(); geoms.add(it.geometry); }
    for (const g of geoms) g.dispose();
  }

  return { update, dispose };
}

/** Copies needed to cover the visible height at the helix's layer, plus the overhang. */
function tileCount(item, settings, view, pxPerAngstrom) {
  const z = layerZ(item.layer, 1, view.camDist); // worst case depthRange = 1
  const half = frustumHalf(Math.min(z, layerZ(LAYERS - 1, 1, view.camDist)), view.camDist, view.width / view.height);
  const tile = item.length * helixPxPerAngstrom(settings, view.height, pxPerAngstrom);
  return Math.ceil((2 * half.y) / tile) + 3;
}
