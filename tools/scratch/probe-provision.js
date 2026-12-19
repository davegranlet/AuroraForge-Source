'use strict';
// Probe: does workspace provisioning seed a fresh workspace from the bundled skeleton with no
// game folder configured? Runs against a temp directory so nothing real is touched.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..', '..');
const { createWorkspaceProvisionService } = require(path.join(REPO, 'umbrella-app/electron/services/workspace-provision-service'));
const cakReader = require(path.join(REPO, 'umbrella-app/electron/cak-reader'));

const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'aurora-provision-'));
const service = createWorkspaceProvisionService({
  openArchive: cakReader.openArchive,
  fnv1a64: cakReader.fnv1a64,
  catalogPath: path.join(REPO, 'umbrella-app/app/data/not-tribute-2k26.json'),
  indexCachePath: path.join(parent, 'cache.json'),
  skeletonRoot: path.join(REPO, 'umbrella-app/app/skeletons/14000-base/BakeMe'),
  toolDir: path.join(REPO, 'umbrella-app/app/tools/entry-studio/tools')
});

let report;
try {
  report = service.provision({ workspaceRoot: parent, gameFolder: '' });
} catch (error) {
  console.log('provision threw:', error.message);
  process.exit(1);
}

console.log('counts:', JSON.stringify(report.counts || {}));
const failures = (report.files || []).filter((file) => !['seeded', 'kept'].includes(file.status));
console.log('failures:', failures.length);
for (const failure of failures.slice(0, 10)) console.log('  ', failure.relative, failure.status, failure.reason || '');

const modsRoot = path.join(parent, 'ModsGoHere');
const present = fs.existsSync(path.join(modsRoot, 'Audio', 'MusicList.jsfb'));
console.log('ModsGoHere/Audio/MusicList.jsfb present:', present);
console.log('files under ModsGoHere:', fs.readdirSync(modsRoot, { recursive: true }).length);
fs.rmSync(parent, { recursive: true, force: true });
