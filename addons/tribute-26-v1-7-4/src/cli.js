'use strict';

// Aurora Forge — TRIBUTE 26 BakeMe pipeline CLI (clean-room).
//
//   node cli.js validate <root>
//   node cli.js backup <root>
//   node cli.js apply <root> --bake-me <dir> [--allow-new] [--dry-run]
//   node cli.js restore <root> --backup <n> [--dry-run]
//   node cli.js config get <root> [--section <s>] [--key <k>]
//   node cli.js config set <root> --section <s> --key <k> --value <v> [--allow-unknown]
//   node cli.js handoff <root> [--cakeview <path>]
//   node cli.js selftest
//
// Every command prints JSON. Exit codes: 0 success, 1 pipeline/validation
// failure, 2 usage error. No command launches a game, a baker or the
// reference host; `handoff` is a plan only.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const pipeline = require('./bakeme-pipeline.js');

const TAG = 'tribute-26-v1-7-4';

function out(payload) {
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
}

function fail(error) {
  const code = error && error.code ? error.code : 'ERROR';
  out({ ok: false, tag: TAG, error: { code, message: error && error.message ? error.message : String(error), ...(error.details ? { details: error.details } : {}) } });
  process.exitCode = code === 'USAGE' ? 2 : 1;
}

function usage(message) {
  throw new pipeline.PipelineError('USAGE', message);
}

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i += 1;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function cmdValidate(positional) {
  if (positional.length !== 1) usage('usage: validate <root>');
  const result = pipeline.validate(positional[0]);
  out({ ...result, tag: TAG });
  if (!result.ok) process.exitCode = 1;
}

function cmdBackup(positional) {
  if (positional.length !== 1) usage('usage: backup <root>');
  const result = pipeline.backup(positional[0]);
  out({ ...result, tag: TAG });
}

function cmdApply(positional, flags) {
  if (positional.length !== 1) usage('usage: apply <root> --bake-me <dir> [--allow-new] [--dry-run]');
  if (!flags['bake-me']) usage('apply requires --bake-me <dir>');
  const result = pipeline.apply(positional[0], flags['bake-me'], {
    allowNew: Boolean(flags['allow-new']),
    dryRun: Boolean(flags['dry-run']),
  });
  out({ ...result, tag: TAG });
  if (!result.ok) process.exitCode = 1;
}

function cmdRestore(positional, flags) {
  if (positional.length !== 1) usage('usage: restore <root> --backup <n> [--dry-run]');
  if (flags.backup === undefined) usage('restore requires --backup <n>');
  const result = pipeline.restore(positional[0], flags.backup, { dryRun: Boolean(flags['dry-run']) });
  out({ ...result, tag: TAG });
  if (!result.ok) process.exitCode = 1;
}

function cmdConfigGet(positional, flags) {
  if (positional.length !== 2 || positional[0] !== 'get') usage('usage: config get <root> [--section <s>] [--key <k>]');
  const config = pipeline.readConfig(pipeline.resolveRoot(positional[1]).config);
  if (flags.section) {
    const section = config.sections[flags.section];
    if (!section) {
      out({ ok: false, tag: TAG, error: { code: 'UNKNOWN_SECTION', message: `section [${flags.section}] is not present; sections: ${Object.keys(config.sections).join(', ') || '(none)'}` } });
      process.exitCode = 1;
      return;
    }
    if (flags.key) {
      if (!Object.prototype.hasOwnProperty.call(section, flags.key)) {
        out({ ok: false, tag: TAG, error: { code: 'UNKNOWN_KEY', message: `key ${flags.key} is not present in [${flags.section}]` } });
        process.exitCode = 1;
        return;
      }
      out({ ok: true, tag: TAG, file: config.file, section: flags.section, key: flags.key, value: section[flags.key] });
      return;
    }
    out({ ok: true, tag: TAG, file: config.file, section: flags.section, values: section });
    return;
  }
  out({ ok: true, tag: TAG, file: config.file, bom: config.bom, sections: config.sections, measured: config.measured });
}

function cmdConfigSet(positional, flags) {
  if (positional.length !== 2 || positional[0] !== 'set') usage('usage: config set <root> --section <s> --key <k> --value <v> [--allow-unknown]');
  if (!flags.section || !flags.key || flags.value === undefined) usage('config set requires --section, --key and --value');
  const result = pipeline.setConfigValue(pipeline.resolveRoot(positional[1]).config, flags.section, flags.key, flags.value, {
    allowUnknown: Boolean(flags['allow-unknown']),
  });
  out({ ...result, tag: TAG });
}

function cmdHandoff(positional, flags) {
  if (positional.length !== 1) usage('usage: handoff <root> [--cakeview <path>]');
  const result = pipeline.handoff(positional[0], { cakeview: flags.cakeview || '' });
  out({ ...result, tag: TAG });
}

function cmdSelftest() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bakeme-selftest-'));
  const bakeMe = path.join(root, 'BakeMe');
  const vanilla = path.join(root, 'BACKUP_DATA', 'VANILLA');
  const file = path.join(bakeMe, 'Sdb', 'ENG.sdb');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'synthetic-sdb');
  fs.mkdirSync(path.join(vanilla, 'Sdb'), { recursive: true });
  fs.writeFileSync(path.join(vanilla, 'Sdb', 'ENG.sdb'), 'vanilla-sdb');
  fs.writeFileSync(path.join(root, 'Config.ini'), '[PATHS]\nGamePath=C:\\\\Game\n');
  try {
    const validated = pipeline.validate(root);
    const backedUp = pipeline.backup(root);
    const restored = pipeline.restore(root, backedUp.backupNumber);
    const checks = {
      validate: validated.ok,
      bakeMeFiles: validated.counts.bakeMeFiles === 1,
      backupNumber: backedUp.backupNumber === 1,
      backupVerified: backedUp.verified === true,
      restoreVerified: restored.verified === true,
      restoreSnapshot: Boolean(restored.snapshot),
      contentPreserved: fs.readFileSync(file).toString('utf8') === 'synthetic-sdb',
    };
    const ok = Object.values(checks).every(Boolean);
    out({ ok, tag: TAG, checks, backup: backedUp.file, snapshot: restored.snapshot });
    if (!ok) process.exitCode = 1;
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const USAGE = `usage: node cli.js <validate|backup|apply|restore|config|handoff|selftest> ...
  validate <root>
  backup <root>
  apply <root> --bake-me <dir> [--allow-new] [--dry-run]
  restore <root> --backup <n> [--dry-run]
  config get <root> [--section <s>] [--key <k>]
  config set <root> --section <s> --key <k> --value <v> [--allow-unknown]
  handoff <root> [--cakeview <path>]
  selftest
`;

function main(argv) {
  const { positional, flags } = parseArgs(argv);
  const command = positional[0];
  const rest = positional.slice(1);
  try {
    switch (command) {
      case 'validate': cmdValidate(rest); break;
      case 'backup': cmdBackup(rest); break;
      case 'apply': cmdApply(rest, flags); break;
      case 'restore': cmdRestore(rest, flags); break;
      case 'config':
        if (rest[0] === 'get') cmdConfigGet(rest, flags);
        else if (rest[0] === 'set') cmdConfigSet(rest, flags);
        else usage('config needs get or set');
        break;
      case 'handoff': cmdHandoff(rest, flags); break;
      case 'selftest': cmdSelftest(); break;
      default:
        process.stderr.write(USAGE);
        process.exitCode = 2;
    }
  } catch (error) {
    fail(error);
  }
}

if (require.main === module) main(process.argv.slice(2));

module.exports = { main, parseArgs };
