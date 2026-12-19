#!/usr/bin/env node
'use strict';

// CLI for the TRIBUTE 26 Remastered read-only auditors.
//
//   node src/cli.js audit --root <path> [--required <rel> ...]
//   node src/cli.js validate-plugin --folder <path> [--root <path>]
//                                    [--no-entry-check]
//   node src/cli.js bake-plan --root <path> --folder <path> --name <name>
//                             [--exe <path>] [--no-path-check]
//
// All commands print JSON on stdout and never write to the audited tree.
// Exit codes: 0 ok, 1 validation/refusal, 2 usage or IO error.

const path = require('node:path');
const { auditBakemeTree, readConfig } = require('./bakeme-tree');
const { validatePluginFolder, validatePluginCatalog } = require('./tribute-plugin-manifest');
const { buildBakeInvocation } = require('./cakeview-invocation');

const USAGE = `usage:
  node src/cli.js audit --root <path> [--required <rel>]... [--no-plugin-check]
  node src/cli.js validate-plugin --folder <path> [--no-entry-check]
  node src/cli.js validate-catalog --root <path> [--no-entry-check]
  node src/cli.js bake-plan --root <path> --folder <path> --name <name> [--exe <path>] [--no-path-check]
`;

function parseArgs(argv) {
  const out = { command: argv[0] || '', positional: [] };
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      out.help = true;
      continue;
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq > 0) {
        out[arg.slice(2, eq)] = arg.slice(eq + 1);
        continue;
      }
      const key = arg.slice(2);
      const next = argv[i + 1];
      const value = next !== undefined && !next.startsWith('--') ? next : true;
      if (next !== undefined && !next.startsWith('--')) i += 1;
      if (out[key] === undefined) {
        out[key] = value;
      } else if (Array.isArray(out[key])) {
        out[key].push(value);
      } else {
        out[key] = [out[key], value];
      }
      continue;
    }
    out.positional.push(arg);
  }
  return out;
}

function emit(payload) {
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(2);
}

function cmdAudit(args) {
  if (!args.root) fail('audit: --root is required.\n' + USAGE);
  const options = {};
  if (Array.isArray(args.required)) options.requiredFiles = args.required;
  else if (typeof args.required === 'string') options.requiredFiles = [args.required];
  if (args['no-plugin-check']) options.validatePlugins = false;
  if (args['no-entry-check']) options.checkEntry = false;
  const report = auditBakemeTree(args.root, options);
  emit(report);
  process.exit(report.ok ? 0 : 1);
}

function cmdValidatePlugin(args) {
  if (!args.folder) fail('validate-plugin: --folder is required.\n' + USAGE);
  // The default host-assembly discovery derives <root> from the folder's
  // grandparent (<root>/Plugins/<folder>); no --root is needed.
  const options = { checkEntry: args['no-entry-check'] !== true };
  const result = validatePluginFolder(args.folder, options);
  emit(result);
  if (result.status === 'valid' || result.status === 'skipped') process.exit(0);
  process.exit(1);
}

function cmdValidateCatalog(args) {
  if (!args.root) fail('validate-catalog: --root is required.\n' + USAGE);
  const pluginsRoot = path.join(path.resolve(args.root), 'Plugins');
  const options = { checkEntry: args['no-entry-check'] !== true };
  const result = validatePluginCatalog(pluginsRoot, options);
  emit(result);
  process.exit(result.problems.length === 0 ? 0 : 1);
}

function cmdBakePlan(args) {
  if (!args.root || !args.folder || !args.name) {
    fail('bake-plan: --root, --folder and --name are required.\n' + USAGE);
  }
  let exe = typeof args.exe === 'string' ? args.exe : '';
  const root = path.resolve(args.root);
  if (!exe) {
    const config = readConfig(root);
    exe = config.cakeviewPath;
    if (!exe) {
      emit({
        ok: false,
        fileName: '',
        arguments: '',
        workingDirectory: root,
        useShellExecute: false,
        argv: [],
        errors: ['CakeviewPath is blank; the host would raise BakeFailed.'],
        warnings: [],
      });
      process.exit(1);
    }
  }
  const plan = buildBakeInvocation({
    root,
    exe,
    folder: args.folder,
    name: args.name,
    checkPaths: args['no-path-check'] !== true,
  });
  emit(plan);
  process.exit(plan.ok ? 0 : 1);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.command) {
    process.stdout.write(USAGE);
    process.exit(args.help ? 0 : 2);
  }
  switch (args.command) {
    case 'audit':
      cmdAudit(args);
      break;
    case 'validate-plugin':
      cmdValidatePlugin(args);
      break;
    case 'validate-catalog':
      cmdValidateCatalog(args);
      break;
    case 'bake-plan':
      cmdBakePlan(args);
      break;
    default:
      fail(`unknown command: ${args.command}\n${USAGE}`);
  }
}

main();
