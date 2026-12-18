// Entry point for index.html: the full editor, or compact mode with ?compact=1.
import { startEditor } from './app.js';
import { startCompact } from './compact.js';

const stage = document.getElementById('stage');
const panel = document.getElementById('panel');
const toggle = document.getElementById('panel-toggle');
const compact = new URLSearchParams(location.search).get('compact') === '1';

document.body.classList.toggle('compact', compact);
try {
  if (compact) { toggle.remove(); await startCompact({ stage, panel }); }
  else await startEditor({ stage, panel, toggle });
} catch (err) {
  console.error(err);
  panel.append(Object.assign(document.createElement('p'), { className: 'status error', textContent: `The editor could not start: ${err.message}` }));
}
document.body.classList.add('ready');
