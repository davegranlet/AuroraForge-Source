'use strict';

// YCL adapter.
//
// Two independent samples establish the container layout (a 0x20-byte header
// plus a contiguous chunk table) and nothing more, so chunk-level reading is
// supported. The layout *inside* a chunk is not established, so writing stays
// fail-closed and no field meanings are claimed.

const inspector = require('../ycl-inspect');

function inspect(buffer, filename = '') {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer || []);
  if (buffer.length === 0) throw new Error('YCL input is empty');
  const chunks = inspector.inspect(buffer, { filename });
  return {
    format: 'ycl',
    filename,
    bytes: buffer.length,
    status: chunks.valid ? 'chunk-layout-read-only' : 'unsupported-no-oracle',
    callable: true,
    writable: false,
    container: chunks.valid
      ? {
          schema: chunks.schema,
          header: chunks.header,
          chunkCount: chunks.chunks.length,
          chunkTypes: chunks.chunkTypes,
          chunks: chunks.chunks.map((chunk) => ({
            index: chunk.index,
            offset: chunk.offset,
            type: chunk.type,
            flags: chunk.flags,
            size: chunk.size,
            count: chunk.count,
            payloadOffset: chunk.payloadOffset,
            payloadBytes: chunk.payloadBytes,
            strings: chunk.strings,
            floatRuns: chunk.floatRuns
          })),
          strings: chunks.strings
        }
      : null,
    errors: chunks.errors,
    reason: chunks.valid
      ? 'Container and chunk table are established by two independent samples. The layout inside a chunk is not established, so no field meanings are claimed and no writer exists.'
      : 'The container layout could not be confirmed for this file, so no structure is claimed.'
  };
}

module.exports = { inspect };
