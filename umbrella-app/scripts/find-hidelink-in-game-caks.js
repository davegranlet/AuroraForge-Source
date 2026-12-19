const fs = require('fs');
const path = require('path');
const reader = require('C:/nt100-codebasemain/umbrella-app/electron/cak-reader');

const dir = 'C:/SteamLibrary/steamapps/common/WWE 2K26';
const files = fs.readdirSync(dir).filter((name) => /^bakedfile.*\.cak$/i.test(name)).sort();

for (const name of files) {
  const full = path.join(dir, name);
  let session;
  try {
    session = reader.openArchive(full, {});
  } catch (error) {
    console.log(name, 'NOT READABLE:', String(error.message).slice(0, 90));
    continue;
  }
  const hits = (session.files || []).filter((file) => /hidelink/i.test(String(file.name || '')));
  console.log(name, 'files', (session.files || []).length, 'hideHits', hits.length,
    hits.map((h) => h.name + ' ' + h.expandedSize).join(' | '));
  if (hits.length) {
    for (const hit of hits) {
      console.log('   entry', JSON.stringify({
        id: hit.id, name: hit.name, offset: String(hit.offset),
        storedSize: hit.storedSize, expandedSize: hit.expandedSize,
        compressed: hit.compressed, protected: hit.protected,
        chunks: Array.isArray(hit.chunks) ? hit.chunks.length : 0
      }));
    }
  }
}
