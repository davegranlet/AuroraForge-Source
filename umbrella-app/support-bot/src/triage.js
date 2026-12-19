'use strict';

// Deterministic report triage. No network calls, no model, no external service:
// a report is matched against the known AuroraForge failure patterns and the
// result is a suggestion for the owner, never an automatic fix.

const PATTERNS = [
  {
    id: 'verification-discord-role',
    severity: 'high',
    test: /verify|verification|patreon|discord|role|unlock|access|auth/i,
    note: 'Likely verifier/access-gate issue. Check Patreon stage, Discord OAuth callback, guild membership, allowed role IDs, and cached release entitlement.',
    candidateFix: 'Run verifier /health, confirm the Discord bot is in the guild, role IDs match the server, and the app build points at the correct verifier URL.'
  },
  {
    id: 'unsupported-game-version',
    severity: 'high',
    test: /unsupported game version|game version.*unsupported|version profile|profile mismatch/i,
    note: 'Likely Secure DataCtrlLink game-profile mismatch after a WWE update.',
    candidateFix: 'Add or update the WWE build profile, confirm the executable hash/version, then rebuild the loader package.'
  },
  {
    id: 'cak-load-failed',
    severity: 'high',
    test: /failed to load|0 cak|validated archives failed|mount failed|registered 0/i,
    note: 'Likely CAK validation/mount failure. The loader reached startup but rejected the archive.',
    candidateFix: "Review DataCtrlLink.log, the CAK manifest, path layout, archive header and mod folder placement. Confirm the CAK lives under the game's mods folder."
  },
  {
    id: 'texture-scene-revert',
    severity: 'high',
    test: /scene change|entrance.*default|revert|textures? unload|custom.*default|match.*default/i,
    note: 'Likely provider-selection or scene/resource reload issue. Mods mount early, then stock or ResourceSync providers win later.',
    candidateFix: 'Inspect Secure DataCtrlLink provider ordering after ResourceSync mounts. Confirm mod sources remain last for replacement texture keys through entrance-to-match transitions.'
  },
  {
    id: 'match-load-crash',
    severity: 'high',
    test: /match load|loading into match|crash|crashed|fatal|freeze|stuck loading/i,
    note: 'Likely bad payload, missing companion asset, loader/provider race, or a compression/layout issue triggered when match assets materialize.',
    candidateFix: 'Collect crash timing, DataCtrlLink.log, the Windows event entry and the exact CAK list. Re-test with one CAK, then compare accepted archive contents with a known-good bake.'
  },
  {
    id: 'bakeme-layout',
    severity: 'medium',
    test: /bakeme|wrong folder|layout|missing root|folder structure|mskinfo|textures folder/i,
    note: 'Likely BakeMe layout or filename preservation issue.',
    candidateFix: "Run the BakeMe validator and preserve original extensions such as .mskinfo. Fix the baker, not the user's source folder."
  },
  {
    id: 'oodle-compression',
    severity: 'medium',
    test: /oodle|compression|compressed|decompress|memory crash/i,
    note: 'Oodle/compression may be involved, especially if decoded assets load in previews but fail under match pressure.',
    candidateFix: "Compare a known-good CAK payload's compression flags and sizes against the Aurora bake for the same files."
  },
  {
    id: 'custom-music',
    severity: 'medium',
    test: /music|sound|audio|wem|bnk|wwise/i,
    note: 'Likely custom music plugin/editor workflow issue.',
    candidateFix: 'Confirm the custom music plugin is enabled, the current build includes music support, and the pending editor polish is not required for this path.'
  }
];

function analyzeScreenshotNames(screenshotPaths = []) {
  return screenshotPaths.map((item) => String(item).toLowerCase()).flatMap((item) => {
    const hints = [];
    if (item.includes('steam')) hints.push('Screenshot may show Steam/game startup state.');
    if (item.includes('error') || item.includes('failed')) hints.push('Screenshot filename suggests an error dialog.');
    if (item.includes('menu') || item.includes('entrance')) hints.push('Screenshot filename suggests scene/menu texture state.');
    return hints;
  });
}

function reportText(report) {
  return [
    report.summary,
    report.tool,
    report.build,
    report.gameVersion,
    report.steps,
    report.actual,
    report.expected,
    report.failureMode,
    report.extra
  ].filter(Boolean).join('\n');
}

function triageReport(report, screenshotPaths = []) {
  const body = reportText(report);
  const matches = PATTERNS.filter((pattern) => pattern.test.test(body));
  const screenshotHints = analyzeScreenshotNames(screenshotPaths);
  const confidence = matches.length
    ? Math.min(0.35 + matches.length * 0.18 + screenshotHints.length * 0.08, 0.92)
    : screenshotHints.length ? 0.35 : 0.15;

  return {
    confidence: Number(confidence.toFixed(2)),
    needsOwnerReview: true,
    canSuggestFix: matches.length > 0,
    matches,
    screenshotHints,
    summary: matches.length
      ? `Matched ${matches.length} known AuroraForge failure pattern(s).`
      : 'No known AuroraForge failure pattern matched. Owner review needed.'
  };
}

module.exports = { patterns: PATTERNS, triageReport, analyzeScreenshotNames, reportText };
