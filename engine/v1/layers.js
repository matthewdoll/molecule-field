// Three blurred layer canvases, one WebGL renderer + scene each, sharing one camera.
import * as THREE from 'three';
import { LAYERS, FOV, cameraDistance, layerLook } from './depth.js';

export function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

function addLights(scene) {
  // Hemisphere keeps shadowed sides readable on light backgrounds; the key light gives the 3D read.
  scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3f4a, 1.9));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(0.6, 1, 1.2);
  scene.add(key);
}

/** Creates the DOM and GL stack inside `container`. Throws if a WebGL context cannot be made. */
export function createLayerStack(container) {
  const wrapper = document.createElement('div');
  wrapper.className = 'molecule-field';
  wrapper.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;';
  const restorePosition = getComputedStyle(container).position === 'static' ? container.style.position : null;
  if (restorePosition !== null) container.style.position = 'relative';

  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 10000);
  const view = { width: 1, height: 1, camDist: cameraDistance(1), dpr: 1 };
  const layers = [];

  // Blurred layers need neither full resolution nor antialiasing: their pixel ratio drops with
  // blur (0.5× at 3 px, floor 0.35×) and only unblurred layers get an antialiased context.
  // Antialiasing is fixed at context creation, so a flip swaps the layer's renderer (debounced).
  function makeRenderer(aa) {
    const renderer = new THREE.WebGLRenderer({ antialias: aa, alpha: true, premultipliedAlpha: true });
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
    return renderer;
  }
  try {
    for (let l = LAYERS - 1; l >= 0; l--) {
      const renderer = makeRenderer(true);
      renderer.domElement.dataset.layer = String(l);
      const scene = new THREE.Scene();
      addLights(scene);
      layers[l] = { renderer, canvas: renderer.domElement, scene, aa: true, res: 1 };
    }
  } catch (err) {
    for (const layer of layers) layer?.renderer.dispose();
    if (restorePosition !== null) container.style.position = restorePosition;
    throw err;
  }
  // Far layer first so it sits underneath in DOM order.
  for (let l = LAYERS - 1; l >= 0; l--) wrapper.appendChild(layers[l].canvas);
  container.appendChild(wrapper);

  const sizeLayer = (layer) => { layer.renderer.setPixelRatio(view.dpr * layer.res); layer.renderer.setSize(view.width, view.height, false); };

  function resize(width, height, dpr) {
    view.width = Math.max(1, width); view.height = Math.max(1, height); view.dpr = dpr;
    view.camDist = cameraDistance(view.height);
    camera.aspect = view.width / view.height;
    camera.position.set(0, 0, view.camDist);
    camera.near = view.camDist * 0.05; camera.far = view.camDist * 4;
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    for (const layer of layers) sizeLayer(layer);
  }

  let swapTimer = 0;
  function swapRenderer(l, aa) {
    const layer = layers[l];
    let renderer;
    try { renderer = makeRenderer(aa); } catch { return; }
    renderer.domElement.dataset.layer = String(l);
    renderer.domElement.style.filter = layer.canvas.style.filter;
    renderer.domElement.style.opacity = layer.canvas.style.opacity;
    layer.canvas.replaceWith(renderer.domElement);
    layer.renderer.dispose(); layer.renderer.forceContextLoss();
    Object.assign(layer, { renderer, canvas: renderer.domElement, aa });
    sizeLayer(layer);
    renderer.render(layer.scene, camera);
  }

  function setLook(settings) {
    const look = layerLook(settings);
    layers.forEach((layer, l) => {
      const { blur, opacity } = look[l];
      layer.canvas.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : '';
      layer.canvas.style.opacity = String(opacity);
      const res = blur < 0.5 ? 1 : Math.min(1, Math.max(0.35, 1.5 / blur));
      if (res !== layer.res) { layer.res = res; sizeLayer(layer); layer.renderer.render(layer.scene, camera); }
    });
    clearTimeout(swapTimer);
    swapTimer = setTimeout(() => look.forEach(({ blur }, l) => {
      if ((blur < 0.5) !== layers[l].aa) swapRenderer(l, blur < 0.5);
    }), 200);
    wrapper.style.background = settings.background.mode === 'solid' ? settings.background.color : 'transparent';
  }

  const render = () => { for (const { renderer, scene } of layers) renderer.render(scene, camera); };

  /** Render at width×height (cover-cropping the on-screen view) and flatten with blur and fade. */
  async function composite(width, height, settings) {
    const screenAspect = view.width / view.height, aspect = width / height;
    const zoom = Math.max(1, aspect / screenAspect);
    const pxScale = (height * zoom) / view.height; // export px per on-screen CSS px
    const out = document.createElement('canvas');
    out.width = width; out.height = height;
    const ctx = out.getContext('2d');
    if (settings.background.mode === 'solid') { ctx.fillStyle = settings.background.color; ctx.fillRect(0, 0, width, height); }
    const look = layerLook(settings);
    camera.aspect = aspect; camera.zoom = zoom; camera.updateProjectionMatrix();
    try {
      for (let l = LAYERS - 1; l >= 0; l--) {
        const { renderer, scene } = layers[l];
        renderer.setPixelRatio(1); renderer.setSize(width, height, false);
        renderer.render(scene, camera);
        ctx.globalAlpha = look[l].opacity;
        drawBlurred(ctx, renderer.domElement, look[l].blur * pxScale, width, height);
      }
    } finally {
      ctx.globalAlpha = 1;
      resize(view.width, view.height, view.dpr);
      render();
    }
    return new Promise((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(new Error('molecule-field: PNG encoding failed'))), 'image/png'));
  }

  function dispose() {
    clearTimeout(swapTimer);
    for (const { renderer, scene } of layers) {
      scene.traverse((o) => { if (o.isLight) o.dispose?.(); });
      renderer.dispose();
      renderer.forceContextLoss();
    }
    wrapper.remove();
    if (restorePosition !== null) container.style.position = restorePosition;
  }

  return { wrapper, layers, camera, view, resize, setLook, render, composite, dispose };
}

const supportsCtxFilter = (() => {
  let ok;
  return (ctx) => {
    if (ok === undefined) { ctx.filter = 'blur(1px)'; ok = ctx.filter === 'blur(1px)'; ctx.filter = 'none'; }
    return ok;
  };
})();

/** Draw `src` blurred by `radius` px. Uses ctx.filter; falls back to a downsample blur where unsupported. */
function drawBlurred(ctx, src, radius, width, height) {
  if (radius < 0.1) { ctx.drawImage(src, 0, 0, width, height); return; }
  if (supportsCtxFilter(ctx)) {
    ctx.filter = `blur(${radius}px)`;
    ctx.drawImage(src, 0, 0, width, height);
    ctx.filter = 'none';
    return;
  }
  const f = Math.max(1, radius / 2);
  const small = document.createElement('canvas');
  small.width = Math.max(1, Math.round(width / f)); small.height = Math.max(1, Math.round(height / f));
  const s = small.getContext('2d');
  s.imageSmoothingQuality = 'high';
  s.drawImage(src, 0, 0, small.width, small.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, width, height);
}
