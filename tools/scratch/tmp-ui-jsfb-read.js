'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { inspect } = require('C:/nt100-codebasemain/animation/tools/inspect-jsfb-graph.js');

const ROOT = 'D:/games/2k26-extracts-2/aurora-full-extract-v116-20260903-221507/Root/UI';
const OUT = 'C:/nt100-codebasemain/CODE-REVIEW-2026-11-04/ui-jsfb-full-read.md';

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(full));
    else if (e.isFile() && e.name.toLowerCase().endsWith('.jsfb')) out.push(full);
  }
  return out;
}

function stringAt(buf, off) {
  const u32 = o => (o >= 0 && o + 4 <= buf.length) ? buf.readUInt32LE(o) : null;
  const n = u32(off);
  if (n === null || n > 1000000 || off + 4 + n >= buf.length || buf[off + 4 + n] !== 0) return null;
  const bytes = buf.subarray(off + 4, off + 4 + n);
  if ([...bytes].some(x => x < 0x20 || x > 0x7e)) return null;
  return bytes.toString('ascii');
}

function collectStrings(report, buf) {
  const set = new Set();
  for (const t of report.tables) {
    for (const f of t.fields) {
      if (!f || typeof f.at !== 'number') continue;
      if (f.ref && f.ref.kind === 'string' && f.ref.value) set.add(f.ref.value);
      if (f.ref && f.ref.kind === 'vector') {
        const v = f.ref;
        const count = Math.min(v.count || 0, v.scanned || v.count || 0);
        const n = Math.min(v.count || 0, 4096);
        for (let i = 0; i < n; i++) {
          const slot = v.target + 4 + i * 4;
          if (slot + 4 > buf.length) break;
          const rel = buf.readUInt32LE(slot);
          if (rel === 0) continue;
          const target = slot + rel;
          const s = stringAt(buf, target);
          if (s !== null) set.add(s);
        }
      }
    }
  }
  return [...set].sort();
}

const KEYWORDS = ['particle','pyro','fog','laser','smoke','fire','spark','beam','glow','light','explosion','fx','effect','dust','mist','haze','ember','flare','flash','burst','trail','aura','magic','energy','plasma','lightning','thunder','shockwave','ripple','halo','foggy','pyrotech'];

function observations(strs) {
  const hits = [];
  const low = strs.map(s => s.toLowerCase());
  for (const kw of KEYWORDS) {
    const matches = strs.filter(s => s.toLowerCase().includes(kw));
    if (matches.length) hits.push(`${kw}: ${matches.join(', ')}`);
  }
  // also note asset-ish strings
  const assetRefs = strs.filter(s => /\.(jsfb|png|dds|wav|ogg|mp3|fbx|anim|bin|txt|json|xml)$/i.test(s));
  if (assetRefs.length) hits.push(`assetRefs: ${assetRefs.join(', ')}`);
  if (!hits.length) hits.push('none noted');
  return hits.join(' | ');
}

const files = walk(ROOT).sort();
console.error('file count', files.length);

// group by relative dir
const groups = new Map();
for (const f of files) {
  const rel = path.relative(ROOT, f);
  const dir = path.dirname(rel);
  if (!groups.has(dir)) groups.set(dir, []);
  groups.get(dir).push({ full: f, rel });
}

let md = '';
md += '# UI JSFB Full Read — 2K26 extract v116\n\n';
md += `Source root: \`${ROOT}\`\n`;
md += `Tool: \`animation/tools/inspect-jsfb-graph.js\`\n`;
md += `Total .jsfb files: ${files.length}\n`;
md += `Generated: ${new Date().toISOString()}\n\n`;
md += 'Each entry: relative path | size bytes | identifier | table count | strings (all extracted) | u64 candidates (8-byte fields) | observations.\n\n';

for (const [dir, items] of [...groups.entries()].sort()) {
  md += `## ${dir === '.' ? '(root)' : dir}\n\n`;
  md += `Files: ${items.length}\n\n`;
  for (const it of items) {
    let size = 0, id = '?', tables = '?', strings = [], u64 = [], obs = '', err = null;
    try {
      const buf = fs.readFileSync(it.full);
      size = buf.length;
      const report = inspect(it.full);
      id = report.identifier;
      tables = report.tableCount;
      strings = collectStrings(report, buf);
      // u64 candidates: fields with storageWidth >= 8
      for (const t of report.tables) {
        for (const f of t.fields) {
          if (!f || typeof f.at !== 'number') continue;
          if (f.storageWidth >= 8) {
            const hex = f.storageBytes;
            let dec = '';
            if (f.storageWidth === 8) {
              try {
                const b = Buffer.from(hex, 'hex');
                dec = ' = ' + b.readBigUInt64LE(0).toString();
              } catch {}
            }
            u64.push(`t${t.offset} f${f.id} w${f.storageWidth} ${hex}${dec}`);
          }
        }
      }
      obs = observations(strings);
    } catch (e) {
      err = e.message;
    }
    md += `### \`${it.rel}\`\n`;
    md += `- size: ${size} bytes\n`;
    md += `- identifier: ${id}\n`;
    md += `- table count: ${tables}\n`;
    md += `- strings: ${strings.length ? strings.map(s => '`' + s.replace(/`/g,'') + '`').join(', ') : '(none)'}\n`;
    md += `- u64 candidates: ${u64.length ? u64.join('; ') : '(none)'}\n`;
    md += `- observations: ${err ? 'ERROR: ' + err : obs}\n\n`;
  }
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, md);
console.error('written', OUT, 'bytes', Buffer.byteLength(md));
console.error('files processed', files.length);
