const fs = require('fs');
const crypto = require('crypto');

const KEY = Buffer.from('G7MGM-k_BB-iw4Y%ftP%2Rg2;-Rrp[RK', 'ascii');
const SIGMA = Buffer.from('a_42W0*X{W1+@N%x', 'ascii');
const NONCE = Buffer.concat([Buffer.alloc(4), Buffer.from('hrA*WPe$', 'ascii')]);

function u32(v) { return v >>> 0; }
function rol(v, n) { return u32((v << n) | (v >>> (32 - n))); }

function chachaBlock(key, sigma, nonce, counter) {
  const st = new Uint32Array(16);
  for (let i = 0; i < 4; i += 1) st[i] = sigma.readUInt32LE(i * 4);
  for (let i = 0; i < 8; i += 1) st[4 + i] = key.readUInt32LE(i * 4);
  st[12] = counter >>> 0;
  for (let i = 0; i < 3; i += 1) st[13 + i] = nonce.readUInt32LE(i * 4);
  const w = Uint32Array.from(st);
  const q = (a, b, c, d) => {
    w[a] = w[a] + w[b] | 0; w[d] = rol(w[d] ^ w[a], 16);
    w[c] = w[c] + w[d] | 0; w[b] = rol(w[b] ^ w[c], 12);
    w[a] = w[a] + w[b] | 0; w[d] = rol(w[d] ^ w[a], 8);
    w[c] = w[c] + w[d] | 0; w[b] = rol(w[b] ^ w[c], 7);
  };
  for (let r = 0; r < 10; r += 1) {
    q(0, 4, 8, 12); q(1, 5, 9, 13); q(2, 6, 10, 14); q(3, 7, 11, 15);
    q(0, 5, 10, 15); q(1, 6, 11, 12); q(2, 7, 8, 13); q(3, 4, 9, 14);
  }
  const out = Buffer.alloc(64);
  for (let i = 0; i < 16; i += 1) out.writeUInt32LE(u32(w[i] + st[i]), i * 4);
  return out;
}

function chachaXor(buf, key, sigma, nonce) {
  const out = Buffer.from(buf);
  for (let off = 0; off < out.length; off += 64) {
    const block = chachaBlock(key, sigma, nonce, off / 64);
    const end = Math.min(64, out.length - off);
    for (let i = 0; i < end; i += 1) out[off + i] ^= block[i];
  }
  return out;
}

// "rotate the first 0x100 bytes": try a few plausible rotations.
function rot(bytes, n) {
  const out = Buffer.alloc(bytes.length);
  const head = bytes.subarray(0, 0x100);
  const r = n % 0x100;
  out.set(Buffer.concat([head.subarray(0x100 - r), head.subarray(0, 0x100 - r)]), 0);
  bytes.copy(out, 0x100, 0x100);
  return out;
}

const file = 'D:/forge-files/tmp-full-v116-extract-fast/Hide/HideCtrlData.hidelink.jsfb';
const raw = fs.readFileSync(file);
const target = 'T\0\0\0Data';

function report(label, buf) {
  const head = buf.subarray(0, 12);
  const text = head.toString('latin1').replace(/[^\x20-\x7e]/g, '.');
  console.log(label, head.subarray(0, 8).toString('hex'), JSON.stringify(text), buf.length);
  if (buf.subarray(4, 8).toString('latin1') === 'Data') {
    console.log('  *** HIT *** sha', crypto.createHash('sha256').update(buf).digest('hex').toUpperCase());
    fs.writeFileSync('D:/WWE2k26-resources/demo/test/Hide/rebuild/decoded-stock.jsfb', buf);
  }
}

report('raw            ', raw);
report('chacha only    ', chachaXor(raw, KEY, SIGMA, NONCE));
for (const n of [1, 7, 8, 12, 16, 32, 64, 0x80]) {
  report('rot' + String(n).padStart(3) + ' + chacha', chachaXor(rot(raw, n), KEY, SIGMA, NONCE));
  report('chacha + rot' + String(n), rot(chachaXor(raw, KEY, SIGMA, NONCE), n));
}
