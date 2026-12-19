const fs = require('fs');
const path = require('path');
const { decode } = require('C:/nt100-codebasemain/animation/tools/adefs-file.js');
const { parsePayload } = require('C:/nt100-codebasemain/animation/tools/adefs-payload.js');

const dir = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/Animation/CaeAdvanced';
const oodle = 'C:/SteamLibrary/steamapps/common/WWE 2K26/oo2core_9_win64.dll';
const helper = 'C:/nt100-codebasemain/umbrella-app/app/tools/cak-helper/AuroraCakHelper.exe';

const files = ['1000100.adefs','1000101.adefs','1000102.adefs'];
for (const f of files) {
  const buf = fs.readFileSync(path.join(dir, f));
  try {
    const dec = decode(buf, { workRoot: 'C:/nt100-codebasemain/.local/tmp-decode', oodlePath: oodle, helperPath: helper });
    const out = parsePayload(dec.payload);
    console.log('=== ' + f + ' defs=' + out.definitions.length);
    let ei = 0;
    for (const d of out.definitions) {
      for (const s of d.states) {
        for (const e of (s.events || [])) {
          if (ei < 40) {
            console.log('  evt', ei, 'guid=0x' + BigInt(e.guid).toString(16), 'v1=' + e.value1, 'v2=' + e.value2, 'v3=' + e.value3, 'trig=' + e.triggers.length);
          }
          ei++;
        }
      }
    }
    console.log('  total events:', ei);
  } catch (err) {
    console.log(f, 'ERROR', err.message);
  }
}
