const { parseChangelogCount } = require('./changelog');

function parseCommand(text) {
  const match = /^!(report|reports|fixed|report-fixed|announce|changelog)(?:\s+([\s\S]*))?$/i.exec(text.trim());
  if (!match) return null;
  const name = match[1].toLowerCase();
  const args = (match[2] || '').trim();
  if ((name === 'report' || name === 'reports') && args) return null;
  if (name === 'fixed' || name === 'report-fixed') {
    const fixed = /^(\S+)\s+([\s\S]+)$/.exec(args);
    return { name: 'fixed', reportId: fixed?.[1] || null, fixedMessage: fixed?.[2].trim() || '' };
  }
  if (name === 'changelog') return { name, args, count: parseChangelogCount(args) };
  return { name, args };
}

module.exports = { parseCommand };
