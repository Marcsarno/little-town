// Entry of the artifact build of the viewer (tools/build-viewer-artifact.mjs): one classic script, no module loading, no
// history.replaceState and no fetch of the game's index.html. The save is kept away by the build itself (it makes
// params.nosave true), the models are answered from models/<name>.json (base64 inside: the host serves no .glb), and storage is guarded first.
import './storage-guard';
import './artifact-fetch';
import './app';

window.addEventListener('error', (e) => {
  const msg = document.getElementById('msg');
  if (msg && !msg.classList.contains('error')) {
    msg.textContent = 'The viewer could not start: ' + (e.message || 'unknown error');
    msg.classList.add('error');
    msg.hidden = false;
  }
});
