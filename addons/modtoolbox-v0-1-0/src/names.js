'use strict';

// Roster-name normalisation. The rules are the reference tool's published
// semantics (SPEC section 7 item 10): lower-case, apostrophes removed,
// non-alphanumerics collapsed to single spaces, a leading "the " and a
// trailing "jr|sr|ii|iii" dropped. Base() additionally strips a trailing
// parenthesised suffix and a trailing 2-4 digit suffix before Norm().
//
// The two functions are total: null/undefined become "".

function norm(value) {
  let text = String(value ?? '').toLowerCase();
  text = text.replace(/’/g, "'").replace(/'/g, '');
  text = text.replace(/[^a-z0-9]+/g, ' ').trim();
  text = text.replace(/^the /, '');
  text = text.replace(/ (jr|sr|ii|iii)$/, '');
  return text.replace(/\s+/g, ' ');
}

function base(value) {
  let text = String(value ?? '');
  text = text.replace(/\s*\(.*?\)\s*$/, '');
  text = text.replace(/\s+'?\d{2,4}$/, '');
  return norm(text);
}

module.exports = { norm, base };
