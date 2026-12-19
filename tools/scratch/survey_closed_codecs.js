'use strict';
// Read-only PE survey of the closed binaries the authoring tools rely on.
// Determines .NET vs native, exports, and whether a managed decompile is viable.
const fs = require('fs');

const targets = [
  ['ArenaFX', 'D:/WWE2k26-resources/6th/ArenaFX_Blender_Addon/Engine/FXEngine.dll'],
  ['Havok', 'D:/WWE2k26-resources/6th/Havok_Blender_Addon/hkLib.dll'],
  ['BlenderMDL', 'D:/WWE2k26-resources/6th/Blender Addon_v2.10.3/VCModel.dll'],
];

function peInfo(p) {
  const b = fs.readFileSync(p);
  if (b.toString('ascii', 0, 2) !== 'MZ') return { error: 'not MZ' };
  const pe = b.readUInt32LE(0x3c);
  if (b.toString('ascii', pe, pe + 4) !== 'PE\0\0') return { error: 'no PE sig' };
  const machine = b.readUInt16LE(pe + 4);
  const sections = b.readUInt16LE(pe + 6);
  const optSize = b.readUInt16LE(pe + 20);
  const opt = pe + 24;
  const magic = b.readUInt16LE(opt);
  const pe32plus = magic === 0x20b;
  const ddOff = opt + (pe32plus ? 112 : 96);
  const clrRva = ddOff + 14 * 8 < opt + optSize ? b.readUInt32LE(ddOff + 14 * 8) : 0;
  const exportRva = b.readUInt32LE(ddOff + 0);
  const importRva = b.readUInt32LE(ddOff + 8);
  return {
    bytes: b.length,
    machine: machine === 0x8664 ? 'x64' : machine === 0x14c ? 'x86' : '0x' + machine.toString(16),
    pe32plus,
    sections,
    dotnet: clrRva !== 0,
    exportDir: exportRva !== 0,
    importDir: importRva !== 0,
  };
}

function asciiStrings(buf, min, max) {
  const out = [];
  let cur = '';
  for (let i = 0; i < buf.length; i++) {
    const c = buf[i];
    if (c >= 0x20 && c <= 0x7e) cur += String.fromCharCode(c);
    else { if (cur.length >= min) out.push(cur); cur = ''; }
    if (cur.length > max) { out.push(cur); cur = ''; }
  }
  if (cur.length >= min) out.push(cur);
  return out;
}

for (const [name, p] of targets) {
  if (!fs.existsSync(p)) { console.log(name + ': MISSING ' + p); continue; }
  const b = fs.readFileSync(p);
  const info = peInfo(p);
  console.log('\n=== ' + name + '  ' + p.split('/').pop());
  console.log('  ' + JSON.stringify(info));
  const s = asciiStrings(b, 6, 80);
  const uniq = [...new Set(s)];
  console.log('  ascii strings: ' + s.length + ' (' + uniq.length + ' unique)');
  const interesting = uniq.filter(x => /Tbl_|Serialize|Deserialize|jsfb|flatbuf|BakeMe|\.mcd|\.mtls|\.hkt|\.clips|propsprofile|arenaprofile|json|schema|Light|Particle|ShowAsset|Crowd|Havok/i.test(x));
  console.log('  schema-ish strings (' + interesting.length + '):');
  for (const x of interesting.slice(0, 35)) console.log('     ' + JSON.stringify(x.slice(0, 90)));
}
