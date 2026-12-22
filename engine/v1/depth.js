// Depth layers: placement, blur and fade. Pure. Layer 0 is nearest, layer 2 farthest.

export const LAYERS = 3;
export const FOV = 30; // degrees, vertical

/** z of a layer's plane, in world units (CSS px at z = 0), for a camera at z = camDist. */
export function layerZ(layer, depthRange, camDist) {
  return camDist * 0.45 * depthRange * (1 - layer);
}

/** Per-layer CSS look: blur (px) and opacity, from the focus, blur and fade settings. */
export function layerLook({ focus, blur, fade }) {
  const f = focus * (LAYERS - 1);
  const maxDist = Math.max(f, LAYERS - 1 - f) || 1;
  return Array.from({ length: LAYERS }, (_, l) => {
    const t = Math.abs(l - f) / maxDist;
    return { blur: blur * t, opacity: 1 - fade * t };
  });
}

/** Camera distance that makes the z = 0 plane exactly `height` world units tall. */
export const cameraDistance = (height) => height / 2 / Math.tan((FOV * Math.PI) / 360);

/** Half extents of the visible frustum at depth z. */
export function frustumHalf(z, camDist, aspect) {
  const h = (camDist - z) * Math.tan((FOV * Math.PI) / 360);
  return { x: h * aspect, y: h };
}
