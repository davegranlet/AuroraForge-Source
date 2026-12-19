const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = 'C:/nt100-codebasemain/umbrella-app';
const installer = path.join(root, 'dist/installer/AuroraForge-NT100-Setup-3.0.57-x64.exe');
const sha = crypto.createHash('sha256').update(fs.readFileSync(installer)).digest('hex').toUpperCase();
const line = sha + '  AuroraForge-NT100-Setup-3.0.57-x64.exe';

const sumsPath = path.join(root, 'website/downloads/SHA256SUMS.txt');
const lines = fs.readFileSync(sumsPath, 'utf8').split(/\r?\n/).filter((l) => l && !l.includes('3.0.57'));
lines.unshift(line);
fs.writeFileSync(sumsPath, lines.join('\n') + '\n');
console.log('SHA256SUMS first line:', fs.readFileSync(sumsPath, 'utf8').split('\n')[0]);

const history = fs.readFileSync(path.join(root, 'VERSION-HISTORY.md'), 'utf8');
const start = history.indexOf('## 3.0.57');
const next = history.indexOf('\n## ', start + 4);
const section = next < 0 ? history.slice(start) : history.slice(start, next);
const notes = section.replace(/^## 3\.0\.57 - \d{4}-\d{2}-\d{2}\s*/, '').trim() + '\n\nInstaller SHA-256: ' + sha + '\n';
const notesPath = 'C:/nt100-codebasemain/.local/release-notes-3.0.57.md';
fs.mkdirSync(path.dirname(notesPath), { recursive: true });
fs.writeFileSync(notesPath, notes, 'utf8');
console.log('notes bytes', notes.length, notesPath);
