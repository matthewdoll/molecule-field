// Public engine API (spec "Engine"): createMoleculeField(container, scene, { settings }).
import * as THREE from 'three';
import { validateScene, resolveSettings } from './settings.js';
import { stepHeading, wrap, meanInertia } from './motion.js';
import { createPopulation, resampleMotion, moleculeCount } from './population.js';
import { LAYERS, layerZ, frustumHalf } from './depth.js';
import { buildMoleculeGeometry } from './geometry.js';
import { atomColorFn } from './colors.js';
import { createHelices } from './helices.js';
import { createLayerStack, hasWebGL } from './layers.js';
import { getElement } from './elements.js';
import { mulberry32 } from './random.js';

/** At scale 1, CSS px per Å on the z = 0 plane (a ~25-heavy-atom molecule is ~140 px across). */
export const PX_PER_ANGSTROM = 13;

const GEOMETRY_KEYS = ['colorMode', 'tint', 'customColors', 'bondColor', 'atomRadius', 'bondRadius', 'hydrogens'];
const POPULATION_KEYS = ['density', 'seed'];
const MOTION_KEYS = ['mode', 'temperature', 'speed', 'speedSpread', 'spin', 'spinSpread', 'direction', 'angle', 'angleSpread'];
const HELIX_KEYS = [...GEOMETRY_KEYS, 'seed', 'helixScale', 'scale', 'trueScale'];

function inertStub() {
  const noop = () => {};
  return {
    setSettings: noop, setScene: noop, shuffle: noop, pause: noop, resume: noop, destroy: noop,
    toPNG: async () => { throw new Error('molecule-field: WebGL is unavailable'); },
    get settings() { return null; }, webgl: false,
  };
}

export function createMoleculeField(container, scene, { settings: overrides } = {}) {
  validateScene(scene);
  if (typeof document === 'undefined' || !hasWebGL()) return inertStub();
  let stack;
  try { stack = createLayerStack(container); } catch { return inertStub(); }

  let current = scene;
  let settings = resolveSettings({ ...(scene.settings ?? {}), ...(overrides ?? {}) });
  if (settings.reshuffleOnLoad) settings.seed = (Math.random() * 2 ** 32) >>> 0;

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05 });
  let types = [], meshes = [], population = [], helices = null;
  let wanderRng = mulberry32(settings.seed ^ 0x27d4eb2f);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  // ---- structure ------------------------------------------------------------------
  function buildTypes() {
    for (const t of types) t.geometry.dispose();
    const colorOf = atomColorFn(settings);
    types = current.molecules.map((mol) => {
      const masses = mol.elements.map((e) => getElement(e).mass);
      const { geometry, radius } = buildMoleculeGeometry(mol, {
        colorOf, bondColor: settings.bondColor, atomRadius: settings.atomRadius,
        bondRadius: settings.bondRadius, hydrogens: settings.hydrogens,
      });
      return {
        geometry, radius, abundance: mol.abundance ?? 1, size: mol.size ?? 1,
        mass: masses.reduce((a, b) => a + b, 0), inertia: meanInertia(masses, mol.positions),
      };
    });
  }

  function placeInstances(keepPositions) {
    for (const mesh of meshes) { mesh.removeFromParent(); mesh.dispose(); }
    meshes = [];
    if (!keepPositions) {
      population = createPopulation(types, settings, stack.view.width, stack.view.height);
      wanderRng = mulberry32(settings.seed ^ 0x27d4eb2f);
      for (const m of population) {
        const half = boxAt(m);
        m.x = m.u * half.x; m.y = m.v * half.y;
        m.q = new THREE.Quaternion(...m.quat);
        m.heading = m.motion.heading;
      }
    }
    const counts = types.map(() => new Array(LAYERS).fill(0));
    for (const m of population) counts[m.type][m.layer]++;
    const index = types.map((t, ti) => counts[ti].map((n, l) => {
      if (!n) return null;
      const mesh = new THREE.InstancedMesh(t.geometry, material, n);
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      stack.layers[l].scene.add(mesh);
      meshes.push(mesh);
      return { mesh, next: 0 };
    }));
    for (const m of population) { const slot = index[m.type][m.layer]; m.mesh = slot.mesh; m.slot = slot.next++; }
  }

  function buildHelices() {
    helices?.dispose();
    helices = createHelices(current.helices ?? [], settings, stack.layers, material, stack.view, PX_PER_ANGSTROM);
  }

  const scaleOf = (m) => PX_PER_ANGSTROM * settings.scale * (settings.trueScale ? 1 : types[m.type].size);
  const zOf = (m) => layerZ(m.layer, settings.depthRange, stack.view.camDist) + m.jitter * stack.view.camDist * 0.04;
  function boxAt(m) {
    const half = frustumHalf(zOf(m), stack.view.camDist, stack.view.width / stack.view.height);
    const r = types[m.type].radius * scaleOf(m);
    return { x: half.x + r, y: half.y + r };
  }

  // ---- per frame ------------------------------------------------------------------
  const tmpQ = new THREE.Quaternion(), tmpAxis = new THREE.Vector3(), tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3(), tmpM = new THREE.Matrix4();
  function step(dt) {
    const shared = settings.direction === 'shared';
    for (const m of population) {
      const { motion } = m;
      if (dt > 0) {
        m.heading = stepHeading(wanderRng, m.heading, dt, settings.wander, shared ? motion.baseHeading : null);
        m.x += Math.cos(m.heading) * motion.speed * dt;
        m.y += Math.sin(m.heading) * motion.speed * dt;
        tmpQ.setFromAxisAngle(tmpAxis.fromArray(motion.axis), motion.omega * dt);
        m.q.premultiply(tmpQ);
      }
      const half = boxAt(m);
      m.x = wrap(m.x, half.x); m.y = wrap(m.y, half.y);
      const k = scaleOf(m);
      tmpM.compose(tmpP.set(m.x, m.y, zOf(m)), m.q, tmpS.set(k, k, k));
      m.mesh.setMatrixAt(m.slot, tmpM);
    }
    for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
    helices.update(dt, settings);
    stack.render();
  }

  // ---- loop and lifecycle -----------------------------------------------------------
  const state = { userPaused: false, hidden: document.hidden, offscreen: false, raf: 0, last: 0, destroyed: false };
  const running = () => !state.userPaused && !state.hidden && !state.offscreen && !reduceMotion.matches && !state.destroyed;

  function frame(now) {
    state.raf = 0;
    if (!running()) return;
    state.raf = requestAnimationFrame(frame);
    const minGap = settings.fps === 30 ? 1000 / 30 - 2 : 0;
    if (state.last && now - state.last < minGap) return;
    const dt = state.last ? Math.min((now - state.last) / 1000, 0.1) : 0;
    state.last = now;
    step(dt);
  }

  function sync() {
    if (state.destroyed) return;
    if (running()) { if (!state.raf) { state.last = 0; state.raf = requestAnimationFrame(frame); } }
    else { if (state.raf) cancelAnimationFrame(state.raf); state.raf = 0; step(0); }
  }

  function resize() {
    const w = stack.wrapper.clientWidth, h = stack.wrapper.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, settings.dprCap);
    const before = moleculeCount(settings.density, stack.view.width, stack.view.height);
    const first = !population.length && !meshes.length;
    stack.resize(w, h, dpr);
    if (first || moleculeCount(settings.density, w, h) !== before) placeInstances(false);
    if (first || current.helices?.some((x) => x.motion === 'rise')) buildHelices();
    if (!running()) step(0);
  }

  const onVisibility = () => { state.hidden = document.hidden; sync(); };
  const onMotionPref = () => sync();
  const resizeObs = new ResizeObserver(resize);
  const io = new IntersectionObserver((entries) => {
    state.offscreen = !entries[entries.length - 1].isIntersecting; sync();
  });

  buildTypes();
  stack.setLook(settings);
  helices = createHelices([], settings, stack.layers, material, stack.view, PX_PER_ANGSTROM);
  resize();
  resizeObs.observe(stack.wrapper);
  io.observe(stack.wrapper);
  document.addEventListener('visibilitychange', onVisibility);
  reduceMotion.addEventListener('change', onMotionPref);
  sync();

  // ---- public API -------------------------------------------------------------------
  function applySettings(next, changed) {
    settings = next;
    const has = (keys) => keys.some((k) => changed.has(k));
    if (has(GEOMETRY_KEYS)) buildTypes();
    if (has(GEOMETRY_KEYS) || has(POPULATION_KEYS)) placeInstances(!has(POPULATION_KEYS));
    else if (has(MOTION_KEYS)) {
      resampleMotion(population, types, settings);
      for (const m of population) m.heading = m.motion.heading;
    }
    if (has(HELIX_KEYS)) buildHelices();
    if (changed.has('dprCap')) resize();
    stack.setLook(settings);
    sync();
  }

  return {
    webgl: true,
    get settings() { return structuredClone(settings); },
    setSettings(partial) {
      const next = resolveSettings(partial, { base: settings });
      const changed = new Set(Object.keys(next).filter((k) => JSON.stringify(next[k]) !== JSON.stringify(settings[k])));
      if (changed.size) applySettings(next, changed);
    },
    setScene(nextScene) {
      validateScene(nextScene);
      current = nextScene;
      settings = resolveSettings(nextScene.settings ?? {});
      buildTypes();
      placeInstances(false);
      buildHelices();
      stack.setLook(settings);
      sync();
    },
    shuffle(seed = (Math.random() * 2 ** 32) >>> 0) {
      applySettings({ ...settings, seed: seed >>> 0 }, new Set(['seed']));
    },
    async toPNG({ width = 1920, height = 1080 } = {}) {
      return stack.composite(width, height, settings);
    },
    pause() { state.userPaused = true; sync(); },
    resume() { state.userPaused = false; sync(); },
    destroy() {
      if (state.destroyed) return;
      state.destroyed = true;
      if (state.raf) cancelAnimationFrame(state.raf);
      resizeObs.disconnect(); io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      reduceMotion.removeEventListener('change', onMotionPref);
      for (const mesh of meshes) mesh.dispose();
      helices?.dispose();
      for (const t of types) t.geometry.dispose();
      material.dispose();
      stack.dispose();
    },
  };
}
