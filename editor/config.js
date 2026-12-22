// Fixed URLs shared by the editor and its exports.

/**
 * Where published snippets load the engine from. Pasted snippets depend on this address, so only
 * compatible changes go into engine/v1/; a breaking change starts engine/v2/ and leaves v1 in place.
 * GitHub Pages sends access-control-allow-origin: * (observed 2026-12-11).
 */
export const ENGINE_BASE_URL = 'https://matthewdoll.co.uk/molecule-field/engine/v1/';

export const THREE_VERSION = '0.169.0';
export const THREE_URL = `https://unpkg.com/three@${THREE_VERSION}/build/three.module.js`;
/** Embedded in the standalone export: same build, minified (0.69 MB instead of 1.3 MB). */
export const THREE_MIN_URL = `https://unpkg.com/three@${THREE_VERSION}/build/three.module.min.js`;

export const PNG_SIZES = [
  { label: '1920 × 1080 (HD)', width: 1920, height: 1080 },
  { label: '3840 × 2160 (4K)', width: 3840, height: 2160 },
  { label: '5120 × 2880 (5K)', width: 5120, height: 2880 },
];
