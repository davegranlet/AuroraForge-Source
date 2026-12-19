'use strict';

// The user configures a game folder once, in Setup. Several services (mod manifest,
// CAK collisions, CAK import, loader capabilities) read a separate install registry file
// instead, which is why Setup could show "Ready" while those services answered
// "Choose the WWE 2K26 folder first". This module makes the registry a projection of the
// config: one truth, rebuilt on every read, including removal when the folder is cleared.

const GAME_FOLDER_KEYS = Object.freeze({
  wwe2k26: 'gameFolder',
  wwe2k25: 'game25Folder'
});

function createGameRootSync({ registry, readConfig, isDirectory, verify }) {
  if (!registry || typeof registry.set !== 'function' || typeof registry.getAll !== 'function') {
    throw new Error('game-root-sync needs a registry with getAll and set.');
  }
  if (typeof readConfig !== 'function') throw new Error('game-root-sync needs a config reader.');
  if (typeof registry.remove !== 'function') {
    throw new Error('game-root-sync needs a registry with remove, otherwise a cleared folder leaves a stale entry.');
  }

  const checkDirectory = typeof isDirectory === 'function' ? isDirectory : () => true;
  const verifyRoot = typeof verify === 'function' ? verify : () => ({});

  function sync() {
    const config = readConfig() || {};
    const current = registry.getAll() || {};
    const registered = [];
    const removed = [];
    const unchanged = [];

    for (const [gameId, configKey] of Object.entries(GAME_FOLDER_KEYS)) {
      const configured = typeof config[configKey] === 'string' ? config[configKey].trim() : '';
      const usable = configured && checkDirectory(configured);

      if (!usable) {
        if (current[gameId]) {
          registry.remove(gameId);
          removed.push(gameId);
        }
        continue;
      }

      const details = verifyRoot(gameId, configured) || {};
      const existing = current[gameId];
      const same = existing
        && existing.root === configured
        && (existing.lastVerifiedExeSha256 || '') === (details.lastVerifiedExeSha256 || '');
      if (same) {
        unchanged.push(gameId);
        continue;
      }
      registry.set(gameId, configured, details);
      registered.push(gameId);
    }

    return { registered, removed, unchanged };
  }

  return { sync, gameFolderKeys: GAME_FOLDER_KEYS };
}

module.exports = { createGameRootSync, GAME_FOLDER_KEYS };
