'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const mtls = require('./aurora-formats/mtls');
const dds = require('./aurora-formats/dds-meta');
const {convertDds}=require('./texture-2k26');

function inspectPreparedAttire(root, plan) {
  const base = path.resolve(root);
  const required = ['basemodelMdlHash', 'basemodelMtlsHash', 'attireMdlHash', 'attireMtlsHash'].map(key => ({ relative: plan.assetPaths[key], kind: key.endsWith('MtlsHash') ? 'mtls' : 'mcd' }));
  if (plan.render.mode === 'custom') required.push({ relative: plan.render.ddsPath, kind: 'dds' });
  return required.map(({ relative, kind }) => {
    if (typeof relative !== 'string' || path.isAbsolute(relative) || relative.includes('\\') || relative.split('/').some(p => p === '..' || p === '.' || !p)) throw new Error('Invalid prepared asset path');
    const file = path.resolve(base, relative);
    if (!file.startsWith(base + path.sep)) throw new Error('Prepared asset escapes the project');
    for (let current = file;; current = path.dirname(current)) {
      if (!fs.existsSync(current)) throw new Error(`Prepared asset is missing: ${relative}`);
      if (fs.lstatSync(current).isSymbolicLink()) throw new Error(`Prepared asset uses a linked path: ${relative}`);
      if (current === base) break;
    }
    if (!fs.statSync(file).isFile()) throw new Error(`Prepared asset is not a regular file: ${relative}`);
    const bytes = fs.readFileSync(file);
    let inspection;
    if (kind === 'mcd') {
      if (bytes.length < 8 || bytes.toString('ascii', 0, 4) !== 'MCD!') throw new Error(`Invalid MCD container: ${relative}`);
      inspection = { version: bytes.readUInt32LE(4), scope: 'container-header-only' };
    } else if (kind === 'mtls') {
      inspection = mtls.inspect(bytes);
      if (inspection.materials?.some(material => material.status === 'block-error')) throw new Error(`Invalid material block: ${relative}`);
    }
    else {
      inspection = dds.inspect(bytes);
      if (!inspection.width || !inspection.height || bytes.length <= inspection.dataOffset) throw new Error(`DDS has no image payload: ${relative}`);
      convertDds(bytes,relative.replace(/\.dds$/i,'.tex'));
    }
    return { relativePath: relative, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), inspection };
  });
}

module.exports = { inspectPreparedAttire };
