'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseBxml, walkBxml, collectRecords } = require('./rat-bxml');

function u16(v) { const b = Buffer.alloc(2); b.writeUInt16LE(v); return b; }
function u32(v) { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; }
function u8(v) { return Buffer.from([v]); }

// Node encoders mirroring the measured layout.  The prefix is opaque to the
// decoder, so tests use a arbitrary value and assert it is echoed back.
function node1(name, children1, children2, prefix = 0x1234) {
  const bytes = Buffer.from(name, 'utf8');
  return Buffer.concat([
    u16(prefix), u8(1), u8(bytes.length), u16(children1.length), u8(children2.length),
    bytes, Buffer.from([0]), ...children1, ...children2,
  ]);
}
function node4(name, children, prefix = 0x2345) {
  const bytes = Buffer.from(name, 'utf8');
  return Buffer.concat([
    u16(prefix), u8(4), u8(children.length), u16(bytes.length), bytes, Buffer.from([0]), ...children,
  ]);
}
function node5(name, child, prefix = 0x3456) {
  const bytes = Buffer.from(name, 'utf8');
  return Buffer.concat([u16(prefix), u8(5), u8(bytes.length), bytes, Buffer.from([0]), child]);
}
function tree(root) {
  return Buffer.concat([u16(0x5842), u16(1), root]);
}

test('parses a synthetic BXML tree and preserves names, children and prefixes', () => {
  const arg = node4('Argument', [node5('Name', node4('value', []))]);
  const root = node1('Root', [arg], [node1('Command', [node4('field', [])], [])]);
  const buffer = tree(root);
  const parsed = parseBxml(buffer);
  assert.equal(parsed.schema, 'aurora-rat-bxml/v1');
  assert.equal(parsed.magic, 'BX');
  assert.equal(parsed.version, 1);
  assert.equal(parsed.root.name, 'Root');
  assert.equal(parsed.root.prefix, 0x1234);
  assert.equal(parsed.root.children1.length, 1);
  assert.equal(parsed.root.children2.length, 1);
  assert.equal(parsed.root.children1[0].name, 'Argument');
  assert.equal(parsed.root.children1[0].children[0].name, 'Name');
  assert.equal(parsed.root.children1[0].children[0].child.name, 'value');
  assert.equal(parsed.root.children2[0].name, 'Command');
  assert.equal(parsed.root.children2[0].children2.length, 0);
  assert.equal(parsed.nodeCount, 6);
  assert.deepEqual(parsed.typeCounts, { 1: 2, 4: 3, 5: 1 });
  assert.equal(parsed.bytes, buffer.length);
  assert.equal(walkBxml(parsed.root, () => {}), 6);
});

test('collectRecords exposes the schema shape used by the event editor', () => {
  const root = node1('NotifyKeysCommands', [
    node1('Command', [node4('Argument', []), node4('Argument', [])], [node4('Name', []), node4('Id', [])]),
  ], []);
  const records = collectRecords(parseBxml(tree(root)).root);
  assert.equal(records.length, 2);
  assert.equal(records[1].name, 'Command');
  assert.equal(records[1].arguments.length, 2);
  assert.equal(records[1].descriptors.length, 2);
  assert.equal(records[1].descriptors[0].name, 'Name');
});

test('rejects bad magic, bad version, invalid node type and truncation', () => {
  const good = tree(node1('Root', [], []));
  const magic = Buffer.from(good); magic.writeUInt16LE(0x1111, 0);
  assert.throws(() => parseBxml(magic), /magic/);
  const version = Buffer.from(good); version.writeUInt16LE(2, 2);
  assert.throws(() => parseBxml(version), /version/);
  const badType = Buffer.from(good); badType[4 + 2] = 9; // type byte of the first node
  assert.throws(() => parseBxml(badType), /node type/);
  assert.throws(() => parseBxml(good.subarray(0, 6)), /Truncated/);
  assert.throws(() => parseBxml(Buffer.concat([good, Buffer.from([0])])), /trailing/);
  assert.throws(() => parseBxml('nope'), /Buffer/);
});

test('parses the real event_project.bin when AURORA_ADDONS_INPUT is set', (t) => {
  const root = process.env.AURORA_ADDONS_INPUT;
  if (!root) return t.skip('AURORA_ADDONS_INPUT is not set');
  const file = path.join(root, 'AnimationEditor_26_V2.2', 'AnimationEditor', 'event_project.bin');
  if (!fs.existsSync(file)) return t.skip(`event_project.bin is not present at ${file}`);
  const parsed = parseBxml(fs.readFileSync(file));
  assert.equal(parsed.nodeCount, 29830);
  assert.deepEqual(parsed.typeCounts, { 1: 2768, 4: 13534, 5: 13528 });
  assert.equal(parsed.root.name, 'NotifyKeysCommands');
  assert.equal(parsed.root.type, 1);
  assert.equal(parsed.root.children1.length, 770);
  assert.equal(parsed.bytes, fs.statSync(file).size);
  const records = collectRecords(parsed.root);
  assert.equal(records.length, 2768);
  const commands = records.filter(record => record.name === 'Command');
  assert.ok(commands.length > 0, 'expected Command records in the schema library');
  assert.ok(commands.every(record => record.descriptors.some(descriptor => descriptor.name === 'Name')));
});
