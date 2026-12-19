#!/usr/bin/env node
// Lead-only cleanroom check for the addon programme.
//
//   node addons/_tools/verify-cleanroom.mjs [slug ...]
//
// Fails (exit 1) when an addon tree contains a redistributable binary/asset
// extension from the input set, a suspiciously large blob, a copied private
// path, or a reference to the read-only input root or the evidence folder.
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const ROOT = 'C:/nt100-codebasemain';
const ADDONS = join(ROOT, 'addons');

// Extensions from handoff section 2 rule 4. Never allowed in the repo.
const BANNED_EXT = new Set([
  '.dll', '.dlp', '.asi', '.exe', '.zip', '.rar', '.cak', '.jsfb', '.sdb',
  '.mcd', '.dds', '.pyd', '.7z', '.lib', '.obj', '.o', '.pte', '.bin',
]);
// Large opaque blobs are suspicious even with an innocuous extension.
const MAX_BYTES = 512 * 1024;
// Text markers that mean someone pasted the read-only input into shipped code.
const BANNED_TEXT = [
  'Addons-Torip',
  'decompile\\',
];

const targets = process.argv.slice(2);
const dirs = readdirSync(ADDONS, { withFileTypes: true })
  .filter((e) => e.isDirectory() && !e.name.startsWith('_') && !e.name.startsWith('.'))
  .map((e) => e.name)
  .filter((n) => targets.length === 0 || targets.includes(n));

let problems = 0;
const fail = (msg) => {
  problems++;
  console.log(`FAIL ${msg}`);
};

for (const slug of dirs) {
  const base = join(ADDONS, slug);
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(p);
        continue;
      }
      const rel = relative(ROOT, p).replaceAll('\\', '/');
      const ext = extname(entry.name).toLowerCase();
      const size = statSync(p).size;
      if (BANNED_EXT.has(ext)) fail(`${rel}: banned binary/asset extension ${ext}`);
      if (size > MAX_BYTES) fail(`${rel}: ${size} bytes exceeds ${MAX_BYTES}`);
      const isDoc = /\.md$/i.test(entry.name);
      if (!isDoc) {
        let text = '';
        try {
          text = readFileSync(p, 'utf8');
        } catch {
          continue;
        }
        // Shipped code/tests must never point at the read-only input or the
        // evidence dump: that would mean copied material or a machine-local path.
        for (const marker of BANNED_TEXT) {
          if (text.includes(marker)) fail(`${rel}: code contains "${marker}"`);
        }
      }
    }
  };
  walk(base);
  const docs = ['SPEC.md', 'REPORT.md', 'PROVENANCE.md', 'RECON.md'].filter((f) => {
    try {
      statSync(join(base, f));
      return true;
    } catch {
      return false;
    }
  });
  console.log(`${slug}: ${docs.length}/4 required docs (${docs.join(', ') || 'none'})`);
}

console.log(problems === 0 ? 'clean: no banned artefact found' : `${problems} problem(s)`);
process.exit(problems === 0 ? 0 : 1);
