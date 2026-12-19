(function () {
  'use strict';
  var STORAGE_KEY = 'wwe2k26_pipeline_studio_first_run_complete_r130';
  function addDesktopClass() {
    if (window.WWE2K26Desktop && document.body) document.body.classList.add('desktop-mode');
  }
  async function attachActiveStudioProject() {
    var bridge = window.WWE2K26Desktop;
    if (!bridge || typeof bridge.openStudioProject !== 'function') return;
    var raw = null;
    try { raw = sessionStorage.getItem('auroraActiveStudioProject'); } catch (_) { return; }
    if (!raw) return;
    var handoff;
    try { handoff = JSON.parse(raw); } catch (_) { return; }
    var filePath = handoff && (handoff.path || (handoff.record && handoff.record.path));
    if (!filePath) return;
    try {
      var result = await bridge.openStudioProject(filePath);
      if (result && result.ok) {
        window.AuroraStudioProject = handoff.record || result.project || null;
        document.body.setAttribute('data-aurora-studio-project', 'attached');
        document.dispatchEvent(new CustomEvent('aurora-studio-project-attached', { detail: result }));
      }
    } catch (_) {
      // A normal editor page must remain usable when opened outside a prompt workflow.
    }
  }
  document.addEventListener('DOMContentLoaded', function () {
    addDesktopClass();
    attachActiveStudioProject();
  });
})();
