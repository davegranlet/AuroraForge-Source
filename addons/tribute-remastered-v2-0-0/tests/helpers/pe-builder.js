'use strict';

// Builds a minimal in-memory PE32+ image with a CLR header and a #Strings
// metadata heap. This is test-only scaffolding: it is not a real assembly and
// contains no code. It exists so the metadata probe can be tested without
// shipping a binary in the repository.

function buildPe({ strings = [], managed = true } = {}) {
  const dos = Buffer.alloc(0x80);
  dos.write('MZ', 0, 'latin1');
  dos.writeUInt32LE(0x80, 0x3C);

  const coff = 0x84;
  const optional = coff + 20;
  const optionalSize = 0xF0;
  const sectionTable = optional + optionalSize;
  const rawData = 0x400;
  const rva = 0x1000;

  const cliHeaderSize = 72;
  const version = Buffer.from('v4.0.30319\0', 'utf8');
  const versionPadded = (version.length + 3) & ~3;
  const streamName = '#Strings';
  const streamHeaderSize = 8 + ((streamName.length + 1 + 3) & ~3);
  const metaRootSize = 16 + versionPadded + 2 + 2 + streamHeaderSize;
  const stringsHeap = Buffer.concat([
    Buffer.from([0]),
    ...strings.map((s) => Buffer.concat([Buffer.from(s, 'utf8'), Buffer.from([0])])),
  ]);
  const sectionSize = cliHeaderSize + metaRootSize + stringsHeap.length;
  const total = rawData + sectionSize;
  const buf = Buffer.alloc(total);

  dos.copy(buf, 0);
  buf.write('PE\0\0', 0x80, 'latin1');
  buf.writeUInt16LE(0x8664, coff + 0); // Machine: AMD64
  buf.writeUInt16LE(1, coff + 2); // NumberOfSections
  buf.writeUInt32LE(0, coff + 4); // TimeDateStamp
  buf.writeUInt32LE(0, coff + 8); // PointerToSymbolTable
  buf.writeUInt32LE(0, coff + 12); // NumberOfSymbols
  buf.writeUInt16LE(optionalSize, coff + 16);
  buf.writeUInt16LE(0x0022, coff + 18); // EXECUTABLE_IMAGE | LARGE_ADDRESS_AWARE

  buf.writeUInt16LE(0x20B, optional); // PE32+
  const dataDirectoryBase = optional + 112;
  if (managed) {
    buf.writeUInt32LE(rva, dataDirectoryBase + 14 * 8); // CLR header RVA
    buf.writeUInt32LE(cliHeaderSize, dataDirectoryBase + 14 * 8 + 4);
  }

  const s = sectionTable;
  buf.write('.text', s, 'latin1');
  buf.writeUInt32LE(sectionSize, s + 8); // VirtualSize
  buf.writeUInt32LE(rva, s + 12); // VirtualAddress
  buf.writeUInt32LE(sectionSize, s + 16); // SizeOfRawData
  buf.writeUInt32LE(rawData, s + 20); // PointerToRawData

  if (managed) {
    const c = rawData;
    buf.writeUInt32LE(cliHeaderSize, c); // cb
    buf.writeUInt16LE(2, c + 4); // MajorRuntimeVersion
    buf.writeUInt16LE(5, c + 6); // MinorRuntimeVersion
    buf.writeUInt32LE(rva + cliHeaderSize, c + 8); // MetaData RVA
    buf.writeUInt32LE(metaRootSize, c + 12); // MetaData size
    buf.writeUInt32LE(1, c + 16); // Flags = ILONLY

    const m = rawData + cliHeaderSize;
    buf.write('BSJB', m, 'latin1');
    buf.writeUInt16LE(1, m + 4);
    buf.writeUInt16LE(1, m + 6);
    buf.writeUInt32LE(0, m + 8);
    buf.writeUInt32LE(versionPadded, m + 12);
    version.copy(buf, m + 16);
    let p = m + 16 + versionPadded;
    buf.writeUInt16LE(0, p); // Flags
    p += 2;
    buf.writeUInt16LE(1, p); // Streams
    p += 2;
    buf.writeUInt32LE(metaRootSize, p); // #Strings offset from metadata root
    buf.writeUInt32LE(stringsHeap.length, p + 4);
    p += 8;
    buf.write(`${streamName}\0`, p, 'latin1');
    stringsHeap.copy(buf, rawData + cliHeaderSize + metaRootSize);
  }

  return buf;
}

module.exports = { buildPe };
