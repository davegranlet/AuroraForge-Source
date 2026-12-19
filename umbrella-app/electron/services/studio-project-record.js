'use strict';
// Records an editor save on the active prompt-created project.
//
// The project record is the handoff between the prompt workflow and the editors:
// `workflow.editor_results` accumulates what each editor actually produced,
// while `package_verification` and `game_verification` stay separate gates.
//
// A save never claims package or game acceptance. Recording a bake means "a file
// was produced", not "the archive was verified, the loader accepted it, or the
// game ran it".

const fs = require('fs');
const crypto = require('crypto');

const SHARED_SDB = 'ModsGoHere/Sdb/ENG.sdb';

function recordStudioSave({ projectFile, operation, wrestlerId = null, result = {}, now = () => new Date().toISOString() }) {
  if (!projectFile) return result;
  let temporary = null;
  try {
    const project = JSON.parse(fs.readFileSync(projectFile, 'utf8'));
    if (!project.workflow || typeof project.workflow !== 'object') throw new Error('Project workflow record is missing.');
    if (!Array.isArray(project.workflow.editor_results)) project.workflow.editor_results = [];
    if (!project.workflow.editor_route) {
      project.workflow.editor_route = { status: 'legacy-project', shared_sdb: SHARED_SDB, steps: ['editor-save', 'package-verify', 'owner-runtime-test'] };
    } else if (!project.workflow.editor_route.shared_sdb) {
      project.workflow.editor_route.shared_sdb = SHARED_SDB;
    }
    if (!project.workflow.package_verification) {
      project.workflow.package_verification = { status: project.workflow.package_verified ? 'legacy-verified' : 'not-run', evidence: [] };
    }
    if (!project.workflow.game_verification) {
      project.workflow.game_verification = { status: project.workflow.game_verified ? 'legacy-verified' : 'not-run', owner_observation_required: true, evidence: [] };
    }
    project.workflow.editor_results.push({
      operation,
      wrestlerId: wrestlerId === undefined ? null : wrestlerId,
      saved_at: now(),
      root: result.root,
      sha256: result.sha256 || null,
      hashes: result.hashes || null,
      receipt: result.receipt || null,
    });
    // A new editor change invalidates any earlier package/game acceptance.
    project.workflow.package_verified = false;
    project.workflow.game_verified = false;
    temporary = projectFile + '.' + crypto.randomUUID() + '.tmp';
    fs.writeFileSync(temporary, JSON.stringify(project, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
    fs.renameSync(temporary, projectFile);
    temporary = null;
    return { ...result, studioProjectRecorded: true };
  } catch (error) {
    return { ...result, studioProjectRecorded: false, studioProjectWarning: 'Editor files were saved, but the project record could not be updated: ' + error.message };
  } finally {
    if (temporary && fs.existsSync(temporary)) {
      try { fs.unlinkSync(temporary); } catch (_error) { /* best effort */ }
    }
  }
}

module.exports = { recordStudioSave, SHARED_SDB };
