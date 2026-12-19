// Shared ModsGoHere bake — contract: AGENTS.md "Mod flow" (owner-stated 2026-11-15).
// Every editor writes into the one ModsGoHere folder; this panel bakes that folder into a single
// CAK in the game's mods folder, replacing the previous bake, and refuses any file that another
// enabled CAK already provides.
(function () {
  'use strict';

  var planButton = document.getElementById('modsBakePlan');
  if (!planButton) return;

  var runButton = document.getElementById('modsBakeRun');
  var summary = document.getElementById('modsBakeSummary');
  var message = document.getElementById('modsBakeMessage');
  var host = document.getElementById('modsBakeConflicts');
  var bridge = window.WWE2K26Desktop && window.WWE2K26Desktop.modsBake;

  function say(text, bad) {
    if (!message) return;
    message.textContent = text;
    message.className = bad ? 'cak-message cak-message-error' : 'cak-message';
  }

  function ready(ok) {
    if (runButton) runButton.disabled = !ok;
  }

  function renderConflicts(conflicts) {
    if (!host) return;
    host.textContent = '';
    if (!conflicts || !conflicts.length) return;
    var table = document.createElement('table');
    table.className = 'cak-table';
    var head = document.createElement('tr');
    ['File', 'Already provided by'].forEach(function (label) {
      var th = document.createElement('th');
      th.textContent = label;
      head.appendChild(th);
    });
    table.appendChild(head);
    conflicts.forEach(function (conflict) {
      var tr = document.createElement('tr');
      var file = document.createElement('td');
      file.textContent = conflict.file;
      var owners = document.createElement('td');
      owners.textContent = conflict.archives.join(', ');
      tr.appendChild(file);
      tr.appendChild(owners);
      table.appendChild(tr);
    });
    host.appendChild(table);
  }

  function plan() {
    if (!bridge) {
      say('Baking is not available in this build.', true);
      return;
    }
    say('Checking ModsGoHere against the CAKs in the mods folder...');
    ready(false);
    bridge.plan({}).then(function (result) {
      renderConflicts(result.conflicts);
      if (result.conflicts.length) {
        summary.textContent = result.files + ' file(s) in ModsGoHere; ' + result.conflicts.length + ' clash with an existing CAK.';
        say('Bake refused: another CAK already provides these files. Nothing was written.', true);
        return;
      }
      summary.textContent = result.files + ' file(s) in ModsGoHere; no conflicts. Output will be ' + result.name + '.';
      say('Ready to bake.');
      ready(true);
    }).catch(function (error) {
      say(error.message, true);
    });
  }

  function run() {
    if (!bridge) return;
    say('Baking... this can take a moment.');
    ready(false);
    bridge.run({ confirm: true }).then(function (result) {
      if (!result || result.ok === false) {
        renderConflicts(result ? result.conflicts : []);
        say(result && result.refused ? 'Bake refused: a file conflict was found.' : 'Bake did not run.', true);
        return;
      }
      renderConflicts([]);
      summary.textContent = result.name + ' - ' + result.bytes + ' bytes from ' + result.files + ' file(s)' + (result.replaced ? ' (replaced the previous bake)' : '') + '.';
      say('Baked and enabled. Launch the game with the loader to test it.');
    }).catch(function (error) {
      say(error.message, true);
    });
  }

  planButton.addEventListener('click', plan);
  if (runButton) runButton.addEventListener('click', run);
}());
