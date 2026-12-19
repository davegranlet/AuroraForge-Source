'use strict';

// Reader for the RAT/BXML event-project tree used by AnimationEditor's
// event/command schema library (event_project.bin).  The layout was measured
// against the real 465,797-byte file: u16 magic "BX", u16 version 1, then a
// recursive node tree.  Every node starts with an opaque u16 prefix (not read
// by the decoder) and a u8 type; only types 1, 4 and 5 exist.  A writer is not
// provided because the container prefix is not derived by the decoder and the
// encoder was not resolved; reading is the owned capability.
const MAGIC = 0x5842; // "BX"
const VERSION = 1;
const MAX_NODES = 1000000;

function readName(buffer, p, nameLen, context) {
  if (nameLen > buffer.length - p - 1) throw Error(`Truncated BXML name at ${p} (${context})`);
  const name = buffer.toString('utf8', p, p + nameLen);
  if (buffer[p + nameLen] !== 0) throw Error(`BXML name is not NUL-terminated at ${p + nameLen} (${context})`);
  return { name, next: p + nameLen + 1 };
}

function parseBxml(buffer) {
  if (!Buffer.isBuffer(buffer)) throw Error('BXML input must be a Buffer');
  if (buffer.length < 4) throw Error('BXML header is truncated');
  const magic = buffer.readUInt16LE(0);
  if (magic !== MAGIC) throw Error(`Unexpected BXML magic 0x${magic.toString(16).toUpperCase()} at 0`);
  const version = buffer.readUInt16LE(2);
  if (version !== VERSION) throw Error(`Unsupported BXML version ${version} at 2`);
  const typeCounts = { 1: 0, 4: 0, 5: 0 };
  let nodeCount = 0;
  let p = 4;

  function readNode(depth) {
    if (depth > 4096) throw Error('BXML tree is nested too deeply');
    if (nodeCount >= MAX_NODES) throw Error('BXML node count exceeds the safety limit');
    if (p + 3 > buffer.length) throw Error(`Truncated BXML node header at ${p}`);
    const prefix = buffer.readUInt16LE(p);
    const type = buffer[p + 2];
    p += 3;
    if (!Object.hasOwn(typeCounts, type)) throw Error(`Invalid BXML node type ${type} at ${p - 1}`);
    typeCounts[type] += 1;
    nodeCount += 1;
    if (type === 1) {
      if (p + 4 > buffer.length) throw Error(`Truncated BXML type-1 header at ${p}`);
      const nameLen = buffer[p];
      const childCount1 = buffer.readUInt16LE(p + 1);
      const childCount2 = buffer[p + 3];
      p += 4;
      const named = readName(buffer, p, nameLen, `node ${nodeCount}`);
      p = named.next;
      const children1 = [];
      for (let i = 0; i < childCount1; i++) children1.push(readNode(depth + 1));
      const children2 = [];
      for (let i = 0; i < childCount2; i++) children2.push(readNode(depth + 1));
      return { type, prefix, name: named.name, children1, children2 };
    }
    if (type === 4) {
      if (p + 3 > buffer.length) throw Error(`Truncated BXML type-4 header at ${p}`);
      const childCount = buffer[p];
      const nameLen = buffer.readUInt16LE(p + 1);
      p += 3;
      const named = readName(buffer, p, nameLen, `node ${nodeCount}`);
      p = named.next;
      const children = [];
      for (let i = 0; i < childCount; i++) children.push(readNode(depth + 1));
      return { type, prefix, name: named.name, children };
    }
    // type 5: name then exactly one child
    if (p + 1 > buffer.length) throw Error(`Truncated BXML type-5 header at ${p}`);
    const nameLen = buffer[p];
    p += 1;
    const named = readName(buffer, p, nameLen, `node ${nodeCount}`);
    p = named.next;
    const child = readNode(depth + 1);
    return { type, prefix, name: named.name, child };
  }

  const root = readNode(0);
  if (p !== buffer.length) throw Error(`BXML trailing bytes at ${p} of ${buffer.length}`);
  return {
    schema: 'aurora-rat-bxml/v1',
    magic: 'BX',
    version,
    root,
    nodeCount,
    typeCounts: { ...typeCounts },
    bytes: p,
  };
}

// Depth-first walk with a visit(node, parent) callback.  Returns the number
// of visited nodes.  Used by tests and by callers building a catalog index.
function walkBxml(root, visit) {
  let count = 0;
  function visitNode(node, parent) {
    count += 1;
    visit(node, parent);
    if (node.type === 1) {
      for (const child of node.children1) visitNode(child, node);
      for (const child of node.children2) visitNode(child, node);
    } else if (node.type === 4) {
      for (const child of node.children) visitNode(child, node);
    } else if (node.type === 5) {
      visitNode(node.child, node);
    }
  }
  visitNode(root, null);
  return count;
}

// Collect the type-1 records of a schema tree into a flat name -> record map.
// AnimationEditor's event_project.bin stores Command/WindowedEvent records as
// type-1 nodes whose children1 are Argument records and whose children2 are
// field descriptors.  This helper exposes that shape without copying it.
function collectRecords(root) {
  const records = [];
  walkBxml(root, node => {
    if (node.type !== 1) return;
    records.push({
      name: node.name,
      prefix: node.prefix,
      arguments: node.children1 || [],
      descriptors: node.children2 || [],
    });
  });
  return records;
}

module.exports = { MAGIC, VERSION, parseBxml, walkBxml, collectRecords };
