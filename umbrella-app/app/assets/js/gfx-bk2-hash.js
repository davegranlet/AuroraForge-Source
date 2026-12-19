'use strict';

(function exposeGfxBk2Hash(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AuroraGfxHash = api;
}(typeof window === 'object' ? window : globalThis, function createGfxBk2Hash() {
  function parseBk2Hash(value) {
    const text = String(value == null ? '' : value).trim();
    if (!text) throw new Error('Enter a BK2 hash.');

    let parsed;
    if (/^0x[0-9a-f]{1,16}$/i.test(text)) {
      parsed = BigInt(text);
    } else if (/^\d{1,20}$/.test(text)) {
      // Tribute's Add GFX handler passes base 10 to std::stoull for each hash.
      parsed = BigInt(text);
    } else {
      throw new Error('Enter the BK2 hash as a decimal number or 0x-prefixed hexadecimal.');
    }

    if (parsed < 0n || parsed > 0xFFFFFFFFFFFFFFFFn) {
      throw new Error('BK2 hash must fit an unsigned 64-bit value.');
    }
    return parsed.toString(16).padStart(16, '0');
  }

  return { parseBk2Hash };
}));
