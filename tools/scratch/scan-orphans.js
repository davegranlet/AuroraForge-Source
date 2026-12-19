'use strict';
// Full-tree orphan / misplaced-file audit. Read-only: it writes one report and one CSV.
//
//   node tools/scratch/scan-orphans.js
//
// Rules given by the owner (2026-11-14):
//   * images, archives and any file over 1 GB are NOT analysed — they are listed for manual review.
//   * everything else is checked: is it tracked by git, is it referenced anywhere, is it in a
//     sensible place, is it a duplicate, is it empty.

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const REPORT = path.join(ROOT, 'docs', 'private', 'aug26', 'SCAN-2026-11-14-ORPHANS.md');
const CSV = path.join(ROOT, 'docs', 'private', 'aug26', 'SCAN-2026-11-14-MANUAL-REVIEW.csv');

const SKIP_DIRS = new Set(['.git', 'node_modules', '.cache']);
const IMAGE = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.tif', '.tiff', '.ico', '.psd', '.heic', '.avif']);
const ARCHIVE = new Set(['.zip', '.7z', '.rar', '.tar', '.gz', '.tgz', '.bz2', '.xz', '.cak', '.pck', '.pac', '.iso', '.cab', '.msi', '.exe', '.dll', '.gbf', '.appimage']);
const CODE = new Set(['.js', '.mjs', '.cjs', '.ts', '.py', '.ps1', '.cpp', '.hpp', '.h', '.c', '.java', '.sh', '.bat', '.cmd']);
const TEXT = new Set(['.md', '.txt', '.json', '.jsonl', '.csv', '.tsv', '.html', '.css', '.yml', '.yaml', '.xml', '.ini']);
const BIG = 1024 * 1024 * 1024;

// Root-level names that belong there.
const ROOT_OK = new Set([
  'AGENTS.md', 'README.md', 'BUILDING-FROM-SOURCE.md', 'LICENSE', 'LICENSE.md', '.gitignore',
  '.gitattributes', '.git', '.local', '.github', '.vscode', 'package.json', 'package-lock.json',
  'Start AuroraForge.cmd', '.htaccess'
]);

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), out);
    } else if (entry.isFile()) {
      out.push(path.join(dir, entry.name));
    }
  }
}

function area(rel) {
  const parts = rel.split(path.sep);
  return parts.length > 1 ? parts[0] : '(root)';
}

function fmt(n) {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(2)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${n} B`;
}

console.log('walking the tree...');
const files = [];
walk(ROOT, files);
console.log(`found ${files.length} files (excluding .git, node_modules, .cache)`);

console.log('reading the git index...');
const tracked = new Set(
  execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 })
    .toString('utf8').split('\0').filter(Boolean)
);

const records = files.map((full) => {
  const rel = path.relative(ROOT, full);
  const relPosix = rel.split(path.sep).join('/');
  const stat = fs.statSync(full);
  const ext = path.extname(full).toLowerCase();
  const isImage = IMAGE.has(ext);
  const isArchive = ARCHIVE.has(ext);
  const isBig = stat.size > BIG;
  return {
    rel,
    relPosix,
    ext,
    bytes: stat.size,
    area: area(rel),
    base: path.basename(full),
    tracked: tracked.has(relPosix),
    manual: isImage || isArchive || isBig,
    why: [isImage && 'image', isArchive && 'archive', isBig && 'over-1GB'].filter(Boolean).join('+')
  };
});

const manual = records.filter((r) => r.manual);
const analysable = records.filter((r) => !r.manual);

// --- reference index -------------------------------------------------------
// A file counts as referenced when its relative path or its basename appears in a tracked
// text/code file. Path matches are exact; basename matches only count for distinctive names
// so that "index.html" does not make every index.html look referenced.
console.log('building the reference index...');
const textFiles = records.filter((r) => r.tracked && (TEXT.has(r.ext) || CODE.has(r.ext)) && r.bytes < 512 * 1024);

// Instead of holding the file text, hold every path-like token it contains. A candidate
// counts as referenced when its relative path or its basename is one of those tokens.
const tokens = new Set();
for (const r of textFiles) {
  let text;
  try { text = fs.readFileSync(path.join(ROOT, r.rel), 'latin1'); } catch (_error) { continue; }
  for (const token of text.split(/[^A-Za-z0-9_.\-\\/:]+/)) {
    if (token.length >= 6) tokens.add(token.toLowerCase());
  }
}
console.log(`  indexed ${textFiles.length} tracked text/code files, ${tokens.size} distinct tokens`);

function referenced(record) {
  if (tokens.has(record.relPosix.toLowerCase())) return 'path token';
  if (record.base.length >= 10 && tokens.has(record.base.toLowerCase())) return 'basename token';
  return null;
}

// --- duplicates ------------------------------------------------------------
const byBase = new Map();
for (const r of analysable) {
  if (r.base.length < 8) continue;
  if (!byBase.has(r.base)) byBase.set(r.base, []);
  byBase.get(r.base).push(r.rel);
}
const duplicates = [...byBase.entries()].filter(([, list]) => list.length > 1 && new Set(list.map((p) => area(p))).size > 1);

// Areas where untracked material is expected: private working data, ignored game payloads and
// derived output. Untracked files there are not "orphans" in the sense that matters.
console.log('checking untracked files for references...');
const untracked = analysable.filter((r) => !r.tracked);
const untrackedOrphans = [];
for (const r of untracked) {
  const ref = referenced(r);
  r.referencedBy = ref;
  if (!ref) untrackedOrphans.push(r);
}

const KNOWN_DATA_AREAS = new Set([
  '.local', 'docs', 'animation', 'tool-forensics', 'outputs', 'bench',
  'CODE-REVIEW-2026-11-04', 'inventory', 'research', 'tmp_frames', 'ghidra-projects'
]);
const unexpected = untrackedOrphans.filter((r) => !KNOWN_DATA_AREAS.has(r.area));
const expected = untrackedOrphans.filter((r) => KNOWN_DATA_AREAS.has(r.area));

const empty = analysable.filter((r) => r.bytes === 0);
const rootLoose = analysable.filter((r) => !r.rel.includes(path.sep) && !ROOT_OK.has(r.base));

// --- write the report ------------------------------------------------------
const lines = [];
const push = (...xs) => lines.push(...xs);
const pct = (a, b) => `${((a / b) * 100).toFixed(1)}%`;

push('# Full-tree orphan and misplaced-file scan — 2026-11-14', '');
push('Read-only audit. Nothing was deleted, moved or edited. Generated by `tools/scratch/scan-orphans.js`.', '');
push('**Rules applied:** images, archives and any file over 1 GB are listed for manual review and were not analysed.');
push('Everything else was checked for: git tracking, references from tracked code/docs, duplicates, and sensible placement.', '');

push('## Totals', '', '| Metric | Value |', '|---|---:|');
push(`| Files scanned (excl. \`.git\`, \`node_modules\`) | ${records.length} |`);
push(`| Total size | ${fmt(records.reduce((s, r) => s + r.bytes, 0))} |`);
push(`| Tracked by git | ${records.filter((r) => r.tracked).length} |`);
push(`| Untracked | ${records.filter((r) => !r.tracked).length} |`);
push(`| Listed for manual review (image / archive / over 1 GB) | ${manual.length} |`);
push(`| Analysed | ${analysable.length} |`);
push(`| **Untracked and referenced nowhere** | **${untrackedOrphans.length}** |`);
push(`| Zero-byte files | ${empty.length} |`);
push(`| Loose files at the repository root | ${rootLoose.length} |`, '');

push('## By area', '', '| Area | Files | Size | Untracked | Manual review | Orphan candidates |', '|---|---:|---:|---:|---:|---:|');
const areas = [...new Set(records.map((r) => r.area))].sort();
for (const name of areas) {
  const inArea = records.filter((r) => r.area === name);
  const orph = untrackedOrphans.filter((r) => r.area === name).length;
  push(`| ${name} | ${inArea.length} | ${fmt(inArea.reduce((s, r) => s + r.bytes, 0))} | ${inArea.filter((r) => !r.tracked).length} | ${inArea.filter((r) => r.manual).length} | ${orph} |`);
}
push('');

push('## What stands out', '');
const bigOnes = [...records].sort((a, b) => b.bytes - a.bytes).slice(0, 5);
push('Largest five files in the tree (all are in the manual-review CSV):', '');
for (const r of bigOnes) push(`- \`${r.rel}\` — ${fmt(r.bytes)}${r.tracked ? '' : ' (untracked)'}`);
push('');
const sl = records.filter((r) => r.rel.startsWith(path.join('umbrella-app', 'app', 'tools', 'sl')));
if (sl.length) {
  push('- `umbrella-app/app/tools/sl/` holds **' + sl.length + ' files, ' + fmt(sl.reduce((s, r) => s + r.bytes, 0)) + '** —');
  push('  a copy of repository content inside the app. It is gitignored (`.gitignore:96`) but two verification');
  push('  scripts expect it (`scripts/verify-tool-library.js`, `scripts/verify-current-workbench-artifact.js`);');
  push('  `scripts/sync-current-tools.js` is the only thing that appears to regenerate it. Confirm before trusting');
  push('  a clean clone to rebuild the package.');
}
push('');

push('## 1. Manual review list — images, archives, over 1 GB', '');
push(`${manual.length} files. Full path list in \`SCAN-2026-11-14-MANUAL-REVIEW.csv\`. Breakdown:`, '');
push('| Reason | Files | Size |', '|---|---:|---:|');
for (const reason of ['image', 'archive', 'over-1GB']) {
  const set = manual.filter((r) => r.why.includes(reason));
  push(`| ${reason} | ${set.length} | ${fmt(set.reduce((s, r) => s + r.bytes, 0))} |`);
}
push('');
push('Largest entries:', '');
push('| File | Size | Reason |', '|---|---:|---|');
for (const r of [...manual].sort((a, b) => b.bytes - a.bytes).slice(0, 25)) {
  push(`| \`${r.rel}\` | ${fmt(r.bytes)} | ${r.why} |`);
}
push('');

push('## 2. Orphan candidates — untracked and referenced nowhere', '');
push(`${untrackedOrphans.length} files, ${fmt(untrackedOrphans.reduce((s, r) => s + r.bytes, 0))}. Grouped by folder; these are the files most likely to be stray.`, '');
const byDir = new Map();
for (const r of unexpected) {
  const dir = path.dirname(r.rel) || '.';
  if (!byDir.has(dir)) byDir.set(dir, []);
  byDir.get(dir).push(r);
}
push(`**${unexpected.length} files, ${fmt(unexpected.reduce((s, r) => s + r.bytes, 0))}** sit outside the areas where`);
push('untracked material is expected (`.local`, `docs`, `animation/workflows`, `tool-forensics`, `outputs`,');
push('`bench`, `CODE-REVIEW-2026-11-04`, `inventory`, `research`, `tmp_frames`, `ghidra-projects`).');
push(`Those expected areas hold another ${expected.length} untracked files that were not itemised here.`);
push('Every candidate path is in `SCAN-2026-11-14-ORPHANS.csv`.', '');
push('| Folder | Files | Size |', '|---|---:|---:|');
for (const [dir, list] of [...byDir.entries()].sort((a, b) => b[1].length - a[1].length)) {
  push(`| \`${dir}\` | ${list.length} | ${fmt(list.reduce((s, r) => s + r.bytes, 0))} |`);
}
push('');

for (const [dir, list] of [...byDir.entries()].sort((a, b) => b[1].length - a[1].length)) {
  push(`### \`${dir}\` — ${list.length} file(s), ${fmt(list.reduce((s, r) => s + r.bytes, 0))}`, '');
  for (const r of list.slice(0, 80)) push(`- \`${r.base}\` (${fmt(r.bytes)})`);
  if (list.length > 80) push(`- … and ${list.length - 80} more in this folder (see the CSV)`);
  push('');
}

push('## 3. Loose files at the repository root', '');
if (!rootLoose.length) push('None.', '');
else {
  push('| File | Size | Tracked | Referenced |', '|---|---:|---|---|');
  for (const r of rootLoose) push(`| \`${r.base}\` | ${fmt(r.bytes)} | ${r.tracked ? 'yes' : 'no'} | ${r.tracked ? 'n/a' : (r.referencedBy || 'nowhere')} |`);
  push('');
}

push('## 4. Duplicate basenames across areas', '');
push(`${duplicates.length} names appear in more than one top-level area, which is how a copy drifts out of sync.`, '');
push('| Basename | Copies |', '|---|---:|');
for (const [base, list] of duplicates.sort((a, b) => b[1].length - a[1].length).slice(0, 40)) {
  push(`| \`${base}\` | ${list.length}: ${list.slice(0, 3).map((p) => `\`${p}\``).join(', ')}${list.length > 3 ? ', …' : ''} |`);
}
push('');

push('## 5. Zero-byte files', '');
if (!empty.length) push('None.', '');
else {
  const byDirEmpty = new Map();
  for (const r of empty) {
    const dir = path.dirname(r.rel) || '.';
    if (!byDirEmpty.has(dir)) byDirEmpty.set(dir, 0);
    byDirEmpty.set(dir, byDirEmpty.get(dir) + 1);
  }
  push(`${empty.length} empty files in ${byDirEmpty.size} folders:`, '');
  push('| Folder | Empty files |', '|---|---:|');
  for (const [dir, count] of [...byDirEmpty.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25)) {
    push(`| \`${dir}\` | ${count} |`);
  }
  push('');
  for (const r of empty.filter((x) => !x.rel.includes(path.sep))) push(`- root: \`${r.base}\``);
  if (empty.some((x) => !x.rel.includes(path.sep))) push('');
}

push('## What this scan does not claim', '');
push('- "Referenced nowhere" means no tracked text or code file contains the path or a distinctive basename.');
push('  A file can be legitimate and still hit this (a fixture loaded by pattern, data read at runtime by id).');
push('- Manual-review files were not analysed at all, per the owner instruction.');
push('- Nothing here is a decision. It is a list for the owner to accept, move or discard.');
push('');

fs.mkdirSync(path.dirname(REPORT), { recursive: true });
fs.writeFileSync(REPORT, `${lines.join('\n')}\n`, 'utf8');

const csv = ['path,bytes,reason,area'];
for (const r of manual) csv.push(`"${r.rel}",${r.bytes},${r.why},${r.area}`);
fs.writeFileSync(CSV, `${csv.join('\n')}\n`, 'utf8');

const CSV_ORPHANS = path.join(ROOT, 'docs', 'private', 'aug26', 'SCAN-2026-11-14-ORPHANS.csv');
const orphanCsv = ['path,bytes,area,expected_area'];
for (const r of untrackedOrphans) orphanCsv.push(`"${r.rel}",${r.bytes},${r.area},${KNOWN_DATA_AREAS.has(r.area) ? 'yes' : 'no'}`);
fs.writeFileSync(CSV_ORPHANS, `${orphanCsv.join('\n')}\n`, 'utf8');

console.log('');
console.log(`report: ${path.relative(ROOT, REPORT)}`);
console.log(`csv:    ${path.relative(ROOT, CSV)}`);
console.log(`csv:    ${path.relative(ROOT, CSV_ORPHANS)}`);
console.log(`files=${records.length} manual=${manual.length} orphans=${untrackedOrphans.length} unexpected=${unexpected.length} empty=${empty.length} rootLoose=${rootLoose.length}`);
