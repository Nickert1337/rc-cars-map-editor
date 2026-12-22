// Show startup failures even when the 3D module cannot run at all.
const statusBox=document.getElementById('toast');
let stopped=false;
function bootFailure(error){
  if(stopped)return;
  stopped=true;
  const reason=String(error?.message||error);
  const gl=/webgl|gl context/i.test(reason);
  statusBox.hidden=false;
  statusBox.textContent=gl
    ? 'WebGL 2 is unavailable. Try opening the editor in Chrome or Edge.'
    : 'Could not start the 3D editor. '+reason.slice(0,200);
  fetch(gl?'webgl-error':'module-error').catch(()=>{});
  console.error(error);
}
window.addEventListener('error',e=>bootFailure(e.error||e.message));
window.addEventListener('unhandledrejection',e=>bootFailure(e.reason));
import('./world.js').catch(bootFailure);
