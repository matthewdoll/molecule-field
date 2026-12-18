// localStorage that never throws: it can be unavailable in sandboxed or third-party iframes.

export const storage = {
  get(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(key, value); return true; } catch { return false; }
  },
  remove(key) {
    try { localStorage.removeItem(key); } catch { /* unavailable */ }
  },
};

export async function loadPresets() {
  const { presets } = await (await fetch('scenes/presets.json')).json();
  return presets;
}

export async function loadPresetScene(preset) {
  return (await fetch(`scenes/${preset.file}`)).json();
}
