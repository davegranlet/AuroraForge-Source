'use strict';

// Pyro colour engine: real BC3 recolouring with no size or alpha changes, plus
// texture discovery from a PopcornFX effect package. Self-contained so it always runs.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appRoot = path.join(__dirname, '..', '..');
const repoRoot = path.join(appRoot, '..');
const toolPath = path.join(appRoot, 'app', 'tools', 'entry-studio', 'tools', 'pyro-colour.js');
if (!fs.existsSync(toolPath)) throw new Error('The app pyro-colour tool copy is missing. Run `node scripts/sync-current-tools.js` in umbrella-app first.');
const tool = require(toolPath);

function ddsDxt5(width, height, mips, blocks) {
  const header = Buffer.alloc(128);
  header.write('DDS ', 0, 'latin1');
  header.writeUInt32LE(124, 4);
  header.writeUInt32LE(0x00081007, 8);
  header.writeUInt32LE(height, 12);
  header.writeUInt32LE(width, 16);
  header.writeUInt32LE(width * 4, 20);
  header.writeUInt32LE(0, 24);
  header.writeUInt32LE(mips, 28);
  header.writeUInt32LE(32, 76);
  header.writeUInt32LE(4, 80);
  header.write('DXT5', 84, 'latin1');
  header.writeUInt32LE(0x00401008, 108);
  const data = Buffer.alloc(blocks * 16);
  for (let i = 0; i < blocks; i += 1) {
    const at = i * 16;
    data.writeUInt16LE(0xf800, at);      // red
    data.writeUInt16LE(0xfc00, at + 2);  // yellow
    data.writeUInt32LE(0xe4e4e4e4, at + 4);
    data.writeUInt8(200, at + 8);        // alpha endpoints
    data.writeUInt8(60, at + 9);
    data.writeUInt32LE(0x12345678, at + 10);
    data.writeUInt16LE(0x9abc, at + 14);
  }
  return Buffer.concat([header, data]);
}

function channels565(value) {
  const r = ((value >> 11) & 0x1f) * 255 / 31;
  const g = ((value >> 5) & 0x3f) * 255 / 63;
  const b = (value & 0x1f) * 255 / 31;
  return { r, g, b };
}

test('the shipped pyro-colour tool is identical to the canonical tool', () => {
  const canonical = fs.readFileSync(path.join(repoRoot, 'animation', 'tools', 'pyro-colour.js'));
  assert.ok(canonical.equals(fs.readFileSync(toolPath)));
});

test('recolourDds changes only the RGB endpoints, never size, header, mips or alpha', () => {
  const source = ddsDxt5(8, 8, 3, 6);
  const before = tool.readDdsInfo(source);
  assert.equal(before.format, 'DXT5');
  assert.equal(before.mipCount, 3);

  const blue = tool.recolourDds(source, { hue: 220, saturation: 1, strength: 1 });
  assert.equal(blue.buffer.length, source.length, 'size must not change');
  assert.ok(blue.buffer.subarray(0, 128).equals(source.subarray(0, 128)), 'DDS header must not change');
  assert.equal(blue.blocks, 6, 'every colour block is visited');

  // Alpha halves of each BC3 block are byte-identical.
  for (let block = 0; block < 6; block += 1) {
    const at = 128 + block * 16;
    assert.ok(blue.buffer.subarray(at + 8, at + 16).equals(source.subarray(at + 8, at + 16)), 'alpha block ' + block);
  }

  const first = channels565(blue.buffer.readUInt16LE(128));
  assert.ok(first.b > first.r && first.b > first.g, 'red endpoints must become blue: ' + JSON.stringify(first));
  const second = channels565(blue.buffer.readUInt16LE(130));
  assert.ok(second.b > second.r, 'second endpoint must become blue: ' + JSON.stringify(second));

  const none = tool.recolourDds(source, { hue: 220, saturation: 1, strength: 0 });
  assert.ok(none.buffer.equals(source), 'strength 0 must be a byte-identical copy');
});

test('a greyscale texture takes the chosen colour instead of staying grey', () => {
  const source = ddsDxt5(4, 4, 1, 1);
  source.writeUInt16LE(0xffff, 128);
  source.writeUInt16LE(0xffff, 130);
  const blue = tool.recolourDds(source, { hue: 220, saturation: 1, strength: 1 });
  const first = channels565(blue.buffer.readUInt16LE(128));
  assert.ok(first.b > first.r && first.b > first.g, 'white endpoints must become blue: ' + JSON.stringify(first));
});

test('recolourDds refuses a texture format it cannot do safely', () => {
  const normal = ddsDxt5(4, 4, 1, 1);
  normal.write('ATI2', 84, 'latin1');
  assert.throws(() => tool.recolourDds(normal, { hue: 220 }), /not a BC1\/BC2\/BC3 colour texture/);
  const short = Buffer.alloc(64);
  assert.throws(() => tool.recolourDds(short, { hue: 220 }), /too short to be a DDS texture/);
});

test('previews decode to a PNG at thumbnail size', () => {
  const source = ddsDxt5(256, 128, 1, 2048);
  const preview = tool.previewDataUrl(source, 160);
  assert.equal(preview.width, 160);
  assert.equal(preview.height, 80);
  assert.equal(preview.png.subarray(1, 4).toString('latin1'), 'PNG');
  assert.match(preview.dataUrl, /^data:image\/png;base64,/);
});

test('colourCandidates names colour textures and keeps helper maps separate', () => {
  const pkfx = Buffer.concat([
    Buffer.from('CParticleEffect', 'latin1'),
    Buffer.from('Diffuse.DiffuseMap;Textures/FX/pyro/fire/flame_long.png', 'latin1'),
    Buffer.from('LitVCLA.NormalMap;Meshes/6009/vfx_pyro_normal.png', 'latin1'),
    Buffer.from('Textures/NMap_Flat.dds', 'latin1'),
    Buffer.from('__sampler_0*Textures/FX/pyro/spark/trail.png', 'latin1')
  ]);
  const found = tool.colourCandidates(pkfx);
  const names = found.colour.map((entry) => entry.name).sort();
  assert.deepEqual(names, ['flame_long.dds', 'trail.dds']);
  assert.ok(found.colour.every((entry) => entry.assetPath.startsWith('Particle/Popcorn/Game/Textures/FX/')));
  assert.deepEqual(found.helper.map((entry) => entry.name).sort(), ['vfx_pyro_normal.dds']);
  assert.match(found.colour[0].assetPath, /^Particle\/Popcorn\/Game\/(Textures|Meshes)\//);
});
