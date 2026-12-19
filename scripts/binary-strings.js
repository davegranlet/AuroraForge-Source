'use strict';

// Extracts printable strings from any binary and writes them as JSON with counts.
// Useful when a JSFB graph dump is too large to search: names, ids and paths that are
// stored as strings show up here in one small file.

const fs = require('fs');

const MIN_LENGTH = 4;

function extractStrings(buffer, minLength = MIN_LENGTH) {
  const counts = new Map();
  let start = -1;
  for (let i = 0; i <= buffer.length; i++) {
    const byte = i < buffer.length ? buffer[i] : 0;
    const printable = byte >= 0x20 && byte <= 0x7e;
    if (printable) {
      if (start < 0) start = i;
      continue;
    }
    if (start >= 0) {
      const length = i - start;
      if (length >= minLength) {
        const text = buffer.toString('latin1', start, i);
        counts.set(text, (counts.get(text) || 0) + 1);
      }
      start = -1;
    }
  }
  return [...counts.entries()]
    .map(([text, count]) => ({ text, count }))
    .sort((a, b) => (b.count - a.count) || a.text.localeCompare(b.text));
}

if (require.main === module) {
  const [input, output] = process.argv.slice(2);
  if (!input) {
    console.error('Usage: node scripts/binary-strings.js <file> [out.json] [minLength]');
    process.exit(2);
  }
  const minLength = Number(process.argv[4]) || MIN_LENGTH;
  const buffer = fs.readFileSync(input);
  const strings = extractStrings(buffer, minLength);
  const payload = {
    schema: 'aurora-forge/binary-strings/v1',
    source: input,
    bytes: buffer.length,
    minLength,
    unique: strings.length,
    totalOccurrences: strings.reduce((sum, entry) => sum + entry.count, 0),
    strings
  };
  const text = JSON.stringify(payload, null, 2) + '\n';
  if (output) {
    fs.writeFileSync(output, text, 'utf8');
    console.error(`strings=${payload.unique} unique in ${payload.totalOccurrences} occurrences -> ${output}`);
  } else {
    process.stdout.write(text);
  }
}

module.exports = { extractStrings };
