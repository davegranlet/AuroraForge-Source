#!/usr/bin/env node
'use strict';

// Test double for `animation/tools/build-wem.js`, used only by
// audio-studio-service.test.js's build() tests.
//
// The real encoder shells out to FFmpeg to decode the source audio, and the
// unit tests run offline without FFmpeg (by design). The service's WEM step is
// only "run the encoder and record the bytes", so the double writes a small,
// deterministic file and the test asserts the service's orchestration
// (id -> filename, byte counts, PCK/CAK/manifest wiring). WEM muxing itself is
// covered by animation/tools/aurora-formats/audio.test.js.
//
// Invoked as: node build-wem.js --in <source> --out <path.wem> [--bitrate ...]

const fs = require('node:fs');
const path = require('node:path');

function main() {
  const argv = process.argv.slice(2);
  let out = null;
  let input = null;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--out') out = argv[++index];
    else if (argv[index] === '--in') input = argv[++index];
  }
  if (!out) throw new Error('build-wem test double needs --out');
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  const label = `AURORA-STUB-WEM:${path.basename(out)}:${input ? path.basename(input) : ''}`;
  fs.writeFileSync(path.resolve(out), Buffer.from(label, 'utf8'));
  console.log(`stub built ${out}`);
  return 0;
}

try {
  process.exitCode = main();
} catch (error) {
  console.error(String(error && error.message ? error.message : error));
  process.exitCode = 2;
}
