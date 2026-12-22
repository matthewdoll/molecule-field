// Merged per-type geometry: spheres + split-colour bond cylinders, vertex colours, Å units.
import * as THREE from 'three';
import { getElement } from './elements.js';
import { COMPLEMENT } from './colors.js';

const UP = new THREE.Vector3(0, 1, 0);

class MergedBuilder {
  constructor() { this.pos = []; this.nrm = []; this.col = []; this.idx = []; }

  /** Append an indexed template geometry transformed by `matrix`, painted `color` (THREE.Color). */
  add(template, matrix, color) {
    const p = template.attributes.position, n = template.attributes.normal;
    const nm = new THREE.Matrix3().getNormalMatrix(matrix);
    const v = new THREE.Vector3(), base = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix); this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); this.nrm.push(v.x, v.y, v.z);
      this.col.push(color.r, color.g, color.b);
    }
    const index = template.index;
    if (index) for (let i = 0; i < index.count; i++) this.idx.push(base + index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const big = this.pos.length / 3 > 65535;
    g.setIndex(big ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}

const unitCylinder = new Map();
function cylinder(radial) {
  if (!unitCylinder.has(radial)) unitCylinder.set(radial, new THREE.CylinderGeometry(1, 1, 1, radial, 1, true));
  return unitCylinder.get(radial);
}

/** Cylinder from a to b (Vector3), radius r. */
function addRod(builder, template, a, b, r, color) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  if (len < 1e-6) return;
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().divideScalar(len));
  const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(r, len, r));
  builder.add(template, m, color);
}

function sphereDetail(atomCount) {
  if (atomCount > 150) return [8, 6];
  if (atomCount > 60) return [10, 7];
  return [14, 10];
}

/** Perpendicular offset direction for multiple bonds, in the plane of a neighbouring atom when possible. */
function bondPlaneOffset(pa, pb, i, j, neighbours, pts) {
  const d = new THREE.Vector3().subVectors(pb, pa).normalize();
  const k = (neighbours[i].find((x) => x !== j) ?? neighbours[j].find((x) => x !== i));
  let ref = k !== undefined ? new THREE.Vector3().subVectors(pts[k], pa) : new THREE.Vector3(0, 0, 1);
  let n = new THREE.Vector3().crossVectors(d, ref);
  if (n.lengthSq() < 1e-6) n = new THREE.Vector3().crossVectors(d, Math.abs(d.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0));
  return new THREE.Vector3().crossVectors(n.normalize(), d).normalize();
}

/**
 * Build one merged geometry for a structure { elements, positions, bonds }.
 * opts: { colorOf(symbol) -> hex, bondColor: 'split'|hex, atomRadius (× vdW), bondRadius (Å), hydrogens, joins? }.
 * Returns { geometry, radius } with radius the bounding radius in Å about the origin.
 */
export function buildMoleculeGeometry(structure, opts) {
  const { elements, positions, bonds } = structure;
  const keep = elements.map((e) => opts.hydrogens || getElement(e).symbol !== 'H');
  const pts = elements.map((_, i) => new THREE.Vector3(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]));
  const colors = elements.map((e) => new THREE.Color(opts.colorOf(getElement(e).symbol)));
  const bondCol = opts.bondColor === 'split' ? null : new THREE.Color(opts.bondColor);
  const kept = keep.filter(Boolean).length;
  const [ws, hs] = sphereDetail(kept);
  const sphere = new THREE.SphereGeometry(1, ws, hs);
  const rod = cylinder(kept > 60 ? 6 : 8);
  const b = new MergedBuilder();
  let radius = 0;

  elements.forEach((e, i) => {
    if (!keep[i]) return;
    const r = getElement(e).vdwRadius * opts.atomRadius;
    b.add(sphere, new THREE.Matrix4().compose(pts[i], new THREE.Quaternion(), new THREE.Vector3(r, r, r)), colors[i]);
    radius = Math.max(radius, pts[i].length() + r);
  });

  const neighbours = elements.map(() => []);
  for (const [i, j] of bonds) { neighbours[i].push(j); neighbours[j].push(i); }
  const br = opts.bondRadius;
  for (const [i, j, order] of bonds) {
    if (!keep[i] || !keep[j]) continue;
    const n = order === 2 || order === 3 ? order : 1;
    const rr = n === 1 ? br : br * (n === 2 ? 0.7 : 0.6);
    const off = n === 1 ? null : bondPlaneOffset(pts[i], pts[j], i, j, neighbours, pts);
    for (let s = 0; s < n; s++) {
      const shift = off ? off.clone().multiplyScalar((s - (n - 1) / 2) * br * 2.2) : new THREE.Vector3();
      const a = pts[i].clone().add(shift), c = pts[j].clone().add(shift), mid = a.clone().add(c).multiplyScalar(0.5);
      addRod(b, rod, a, mid, rr, bondCol ?? colors[i]);
      addRod(b, rod, mid, c, rr, bondCol ?? colors[j]);
    }
  }
  // Bonds to atoms outside this structure (rise-mode helix joins): { i, to: [x, y, z], symbol }.
  for (const { i, to, symbol } of opts.joins ?? []) {
    const c = new THREE.Vector3(...to), mid = pts[i].clone().add(c).multiplyScalar(0.5);
    addRod(b, rod, pts[i], mid, br, bondCol ?? colors[i]);
    addRod(b, rod, mid, c, br, bondCol ?? new THREE.Color(opts.colorOf(getElement(symbol).symbol)));
  }
  sphere.dispose();
  return { geometry: b.build(), radius };
}

const flat = (arr, i) => new THREE.Vector3(arr[3 * i], arr[3 * i + 1], arr[3 * i + 2]);

/** Rotate v about +y by `deg` (right-handed), then lift by `dy`. */
const turn = (v, deg, dy) => v.clone().applyAxisAngle(UP, (deg * Math.PI) / 180).add(new THREE.Vector3(0, dy, 0));

/**
 * Cartoon geometry for a helix: a smooth tube through each strand's P atoms plus base rungs
 * coloured by base on each half. With `extend`, each strand's tube runs one step past the end
 * (the next copy's first P) so rise-mode copies join without a gap.
 */
export function buildHelixCartoon(helix, { backboneColor, colorOfBase, extend }) {
  const { strands, rungs } = helix.cartoon;
  const n = helix.sequence.length, rise = helix.rise ?? 3.38, twist = helix.twist ?? 36;
  const b = new MergedBuilder();
  const tubeColor = new THREE.Color(backboneColor);
  let radius = 0;
  for (const s of strands) {
    const pts = Array.from({ length: s.length / 3 }, (_, i) => flat(s, i));
    if (extend) pts.push(turn(pts[0], n * twist, n * rise));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const tube = new THREE.TubeGeometry(curve, Math.max(8, pts.length * 6), 1.1, 8, false);
    b.add(tube, new THREE.Matrix4(), tubeColor);
    tube.dispose();
    for (const p of pts) radius = Math.max(radius, Math.hypot(p.x, p.z) + 1.1);
  }
  const rod = cylinder(8);
  for (const r of rungs) {
    const a = new THREE.Vector3(r[0], r[1], r[2]), c = new THREE.Vector3(r[3], r[4], r[5]);
    const mid = a.clone().add(c).multiplyScalar(0.5);
    addRod(b, rod, a, mid, 0.7, new THREE.Color(colorOfBase(r[6])));
    addRod(b, rod, mid, c, 0.7, new THREE.Color(colorOfBase(COMPLEMENT[r[6]] ?? r[6])));
  }
  return { geometry: b.build(), radius };
}

