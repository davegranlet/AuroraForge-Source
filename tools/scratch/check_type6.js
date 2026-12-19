'use strict';
// Does the stock 2K26 adefs parse with the existing type6Width4 mode?
const fs = require('fs');
const { decode, inspect } = require('./animation/tools/adefs-file.js');
const { parsePayload } = require('./animation/tools/adefs-payload.js');

const OODLE = 'C:/SteamLibrary/steamapps/common/WWE 2K26/oo2core_9_win64.dll';
const files = [
  ['stock', 'D:/forge-files/tmp-full-v116-extract-fast/Animation/CaeAdvanced/1100193.adefs'],
  ['mod  ', 'D:/WWE2k26-resources/6th/Restored Entrance Props Mod 2K26 V2/BakeMe/Animation/CaeAdvanced/1100193.adefs'],
];

for (const [tag, p] of files) {
  for (const mode of [false, true]) {
    try {
      const decoded = decode(fs.readFileSync(p), {
        oodlePath: OODLE,
        workRoot: 'C:/Users/dgran/AppData/Local/Temp/opencode/adefs-check',
      });
      const payload = decoded.payload || decoded.data || decoded.expanded;
      const parsed = parsePayload(payload, { type6Width4: mode });
      const argTypes = {};
      for (const a of parsed.arguments || []) argTypes[a.type] = (argTypes[a.type] || 0) + 1;
      console.log(tag + ' type6Width4=' + mode + '  OK  args=' + (parsed.arguments || []).length +
        '  defs=' + (parsed.definitions || []).length + '  types=' + JSON.stringify(argTypes));
    } catch (e) {
      console.log(tag + ' type6Width4=' + mode + '  ERR  ' + e.message);
    }
  }
}
