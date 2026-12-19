'use strict';

// Screen regression: the pyro screen must expose the sequence-timing panel and the placement
// panel, and both must be wired to the bridge the service already implements. Static checks,
// because the pages are plain HTML + a browser script that cannot run under node:test.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const appRoot = path.join(__dirname, '..', '..', 'app');
const html = fs.readFileSync(path.join(appRoot, 'pyro-effects.html'), 'utf8');
const page = fs.readFileSync(path.join(appRoot, 'assets', 'js', 'pyro-effects.js'), 'utf8');
const preload = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');

test('the pyro screen exposes the sequence timing panel and its controls', () => {
  for (const id of ['sequenceTimingPanel', 'chooseSequenceFile', 'readSequenceSteps', 'sequenceSteps', 'sequenceSaveTime', 'sequenceNewTime']) {
    assert.ok(html.includes(`id="${id}"`), `missing control: ${id}`);
  }
});

test('the pyro screen exposes the placement panel and its controls', () => {
  for (const id of ['placementPanel', 'choosePlacementFile', 'listPlacements', 'placementRows', 'placementX', 'placementY', 'placementZ', 'placementSavePosition']) {
    assert.ok(html.includes(`id="${id}"`), `missing control: ${id}`);
  }
});

test('the page calls the bridge methods for both panels', () => {
  for (const call of ['choosePlacementFile()', 'listPlacements({', 'writePlacement({', 'inspectSequence({', 'writeSequenceTiming({']) {
    assert.ok(page.includes(call), `missing bridge call: ${call}`);
  }
  for (const bind of ["bind('chooseSequenceFile', chooseSequenceFile)", "bind('readSequenceSteps', readSequenceSteps)", "bind('sequenceSaveTime', saveSequenceTime)", "bind('listPlacements', listPlacements)", "bind('placementSavePosition', savePlacementPosition)"]) {
    assert.ok(page.includes(bind), `missing binding: ${bind}`);
  }
});

test('the bridge and the main process expose both panels end to end', () => {
  for (const method of ['listPlacements:', 'writePlacement:', 'inspectSequence:', 'writeSequenceTiming:', 'choosePlacementFile:']) {
    assert.ok(preload.includes(method), `preload missing ${method}`);
  }
  for (const channel of ['desktop:pyro-list-placements', 'desktop:pyro-write-placement', 'desktop:pyro-inspect-sequence', 'desktop:pyro-write-sequence-timing', 'desktop:pyro-choose-placement-file']) {
    assert.ok(main.includes(channel), `main missing handler ${channel}`);
  }
});
