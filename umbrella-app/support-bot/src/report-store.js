const fs = require('node:fs');
const path = require('node:path');

function createReportStore(outputRoot) {
  const indexPath = path.join(outputRoot, 'report-index.json');
  function writeReportIndex(index) {
    fs.mkdirSync(outputRoot, { recursive: true });
    const temporaryPath = `${indexPath}.tmp`;
    fs.writeFileSync(temporaryPath, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
    fs.renameSync(temporaryPath, indexPath);
  }
  function ensureReportIndex() {
    if (!fs.existsSync(indexPath)) writeReportIndex({ version: 1, reports: [] });
  }
  function readReportIndex() {
    ensureReportIndex();
    const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.reports) ||
        parsed.reports.some((record) => !record || typeof record.id !== 'string')) {
      throw new Error('Invalid report index; restore or repair report-index.json before continuing.');
    }
    return parsed;
  }
  function upsertReportIndex(record) {
    const index = readReportIndex();
    const existing = index.reports.findIndex((item) => item.id === record.id);
    if (existing >= 0) index.reports[existing] = { ...index.reports[existing], ...record };
    else index.reports.push(record);
    writeReportIndex(index);
  }
  return { ensureReportIndex, readReportIndex, writeReportIndex, upsertReportIndex };
}

module.exports = { createReportStore };
