const fs = require('fs');
const path = require('path');
const reader = require('C:/nt100-codebasemain/umbrella-app/electron/cak-reader');

const dir = 'C:/SteamLibrary/steamapps/common/WWE 2K26';
const wanted = ['roster/charprofiletable.jsfb', 'roster/refereeselect.jsfb', 'characters/charactermapping.jsfb'];
for (const name of fs.readdirSync(dir).filter((n) => /^bakedfile.*\.cak$/i.test(n)).sort()) {
  let session;
  try { session = reader.openArchive(path.join(dir, name), {}); } catch (e) { console.log(name, 'unreadable'); continue; }
  const hits = (session.files || []).filter((f) => wanted.includes(String(f.name || '').toLowerCase()));
  if (hits.length) console.log(name, JSON.stringify(hits.map((h) => ({ name: h.name, stored: h.storedSize, expanded: h.expandedSize, protected: h.protected, compressed: h.compressed }))));
}
