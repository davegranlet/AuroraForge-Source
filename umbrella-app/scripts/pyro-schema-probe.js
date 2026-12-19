'use strict';
// Schema discovery probe for Particle/Superstar/<id>.jsfb.
// Read-only: follows the flatbuffer uoffsets and prints the real table/vector layout
// so the pyro service can be written against observed structure, not assumed structure.
//   node scripts/pyro-schema-probe.js <file.jsfb>

const fs = require('fs');

function table(b, T) {
  if (T < 4 || T + 4 > b.length) return null;
  const s = b.readInt32LE(T);
  const vt = T - s;
  if (vt < 0 || vt + 4 > b.length) return null;
  const vs = b.readUInt16LE(vt);
  const os = b.readUInt16LE(vt + 2);
  if (!vs || vs < 4 || vs % 2 || vs > 512 || !os || os < 4 || os > 8192) return null;
  if (vt + vs > b.length || T + os > b.length) return null;
  const fields = [];
  for (let p = vt + 4, id = 0; p < vt + vs; p += 2, id += 1) {
    const rel = b.readUInt16LE(p);
    if (rel && rel <= os) fields.push({ id, rel, at: T + rel });
  }
  return fields.length ? { T, s, vt, vs, os, fields } : null;
}

function walk(b, T, depth, seen) {
  const pad = '  '.repeat(depth);
  if (seen.has(T)) return;
  seen.add(T);
  const t = table(b, T);
  if (!t) {
    console.log(`${pad}(not a table @${T})`);
    return;
  }
  console.log(`${pad}table @${T} vs=${t.vs} os=${t.os} fields=${t.fields.length}`);
  for (const f of t.fields) {
    const u32 = b.readUInt32LE(f.at);
    const u64 = b.readBigUInt64LE(f.at);
    const label = `f${f.id} rel=${f.rel} @${f.at}`;
    const target = f.at + u32;
    const isTable = u32 > 0 && u32 < b.length && table(b, target);
    const isVector = u32 > 0 && u32 < 4096 && target + 4 <= b.length &&
      u32 % 4 === 0 && target + 4 + 4 * 0 <= b.length;
    if (isTable) {
      console.log(`${pad}  ${label} uoffset=${u32} -> table @${target} u64=0x${u64.toString(16)}`);
      walk(b, target, depth + 2, seen);
      continue;
    }
    // vector: count at target, then count uoffsets, each pointing to a table
    if (depth < 2 && u32 > 0 && u32 + 4 <= b.length) {
      const count = b.readUInt32LE(target);
      if (count > 0 && count < 2048 && target + 4 + count * 4 <= b.length) {
        const elems = [];
        let ok = 0;
        for (let i = 0; i < count; i += 1) {
          const rel = b.readUInt32LE(target + 4 + i * 4);
          const el = target + 4 + i * 4 + rel;
          if (table(b, el)) ok += 1;
          elems.push(el);
        }
        if (ok >= Math.max(1, Math.floor(count / 2))) {
          console.log(`${pad}  ${label} uoffset=${u32} -> vector count=${count} tables=${ok} @${target}`);
          for (let i = 0; i < Math.min(count, 3); i += 1) {
            console.log(`${pad}    [entry ${i}] @${elems[i]}`);
            walk(b, elems[i], depth + 3, seen);
          }
          continue;
        }
      }
    }
    console.log(`${pad}  ${label} u32=${u32} u64=0x${u64.toString(16)} f32=${b.readFloatLE(f.at)}`);
  }
}

const file = process.argv[2];
if (!file) {
  console.error('usage: node scripts/pyro-schema-probe.js <file.jsfb>');
  process.exit(2);
}
const b = fs.readFileSync(file);
console.log(`file ${file}  ${b.length} B`);
const root = b.readUInt32LE(0);
console.log(`root uoffset ${root} -> @${root}`);
walk(b, root, 0, new Set());
