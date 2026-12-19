'use strict';

// Team and stable editor: reads Stable/TeamsTable.jsfb, lists teams, their
// ENG.sdb name ids and member character ids, and saves a new copy with one
// validated change (rename, delete, clone, add member, remove member).
// The opened file is never modified.

(function () {
  var state = { file: '', engSdb: '', inspection: null, selectedTeamId: null };

  function api() { return window.WWE2K26Desktop && window.WWE2K26Desktop.teamEditor; }
  function byId(id) { return document.getElementById(id); }

  function say(message, kind) {
    var el = byId('teamStatus');
    if (!el) return;
    el.textContent = message || '';
    el.style.color = kind === 'bad' ? '#ff8080' : (kind === 'good' ? '#7ef0c3' : '');
  }

  function shortHash(hash) {
    return hash ? hash.slice(0, 16) + '…' : '';
  }

  function readableTeams() {
    if (!state.inspection) return [];
    return state.inspection.teams.filter(function (team) { return team.readable && team.teamId !== null; });
  }

  function editableTeams() {
    return readableTeams().filter(function (team) { return !team.sentinel; });
  }

  function findTeam(teamId) {
    return readableTeams().find(function (team) { return team.teamId === teamId; }) || null;
  }

  function teamName(team) {
    if (!team) return '';
    if (team.name0Text) return team.name0Text.replace(/\s+/g, ' ');
    if (team.namesReadable === false) return team.nameError || 'name fields unreadable';
    return '';
  }

  function setWorking(working) {
    var open = byId('teamOpen');
    if (open) open.disabled = working;
    var choose = byId('teamSdbChoose');
    if (choose) choose.disabled = working;
    var create = byId('teamCreate');
    if (create) create.disabled = working || !state.inspection;
    var rename = byId('teamRename');
    var remove2 = byId('teamDelete');
    var team = state.selectedTeamId === null ? null : findTeam(state.selectedTeamId);
    var canRename = Boolean(team && !team.sentinel && team.namesReadable && state.engSdb);
    var canDelete = Boolean(team && !team.sentinel);
    if (rename) rename.disabled = working || !canRename;
    if (remove2) remove2.disabled = working || !canDelete;
    var add = byId('teamAddMember');
    var remove = byId('teamRemoveMember');
    var canEditMembers = Boolean(team && team.membersReadable);
    if (add) add.disabled = working || !canEditMembers;
    if (remove) remove.disabled = working || !canEditMembers;
  }

  function memberText(team) {
    if (!team) return '';
    if (!team.membersReadable) return team.memberError || 'member list unreadable';
    return (team.members || []).join(', ');
  }

  function renderRows() {
    var tbody = byId('teamRows');
    if (!tbody) return;
    tbody.textContent = '';
    if (!state.inspection) {
      var empty = document.createElement('tr');
      var emptyCell = document.createElement('td');
      emptyCell.colSpan = 5;
      emptyCell.className = 'muted';
      emptyCell.textContent = 'Open a table to list its teams.';
      empty.appendChild(emptyCell);
      tbody.appendChild(empty);
      return;
    }
    state.inspection.teams.forEach(function (team) {
      var row = document.createElement('tr');
      row.dataset.index = String(team.index);
      if (team.teamId !== null) row.dataset.teamId = String(team.teamId);
      if (!team.readable) row.className = 'is-unreadable';
      if (team.teamId !== null && team.teamId === state.selectedTeamId) row.classList.add('is-selected');

      var indexCell = document.createElement('td');
      indexCell.textContent = String(team.index + 1);
      var idCell = document.createElement('td');
      idCell.textContent = team.teamId === null ? '—' : (team.sentinel ? String(team.teamId) + ' (sentinel)' : String(team.teamId));
      var nameCell = document.createElement('td');
      nameCell.textContent = team.readable ? (team.name0Text || (state.engSdb ? '—' : '')) : '—';
      if (team.readable && state.engSdb && !team.name0Text) nameCell.className = 'team-warn';
      var countCell = document.createElement('td');
      countCell.textContent = team.memberCount === null || team.memberCount === undefined ? '—' : String(team.memberCount);
      var membersCell = document.createElement('td');
      membersCell.className = 'team-members';
      membersCell.textContent = memberText(team);

      row.appendChild(indexCell);
      row.appendChild(idCell);
      row.appendChild(nameCell);
      row.appendChild(countCell);
      row.appendChild(membersCell);
      if (team.readable && team.teamId !== null) {
        row.addEventListener('click', function () { selectTeam(team.teamId); });
      }
      tbody.appendChild(row);
    });
  }

  function renderSelection() {
    var selected = byId('teamSelected');
    var currentName = byId('teamCurrentName');
    if (!selected) return;
    var team = state.selectedTeamId === null ? null : findTeam(state.selectedTeamId);
    if (!team) {
      selected.textContent = 'No team selected.';
      if (currentName) currentName.textContent = 'Select a team to see its current ENG.sdb name.';
      return;
    }
    var text = 'Team ' + team.teamId + ' · row ' + (team.index + 1) + ' · ';
    if (team.membersReadable) {
      text += (team.members || []).length + ' member(s): ' + memberText(team);
    } else {
      text += 'member list unreadable (' + (team.memberError || 'unknown shape') + ')';
    }
    selected.textContent = text;

    if (currentName) {
      if (team.sentinel) {
        currentName.textContent = 'Team ' + team.teamId + ' is a sentinel slot; rename and delete are refused.';
      } else if (!state.engSdb) {
        currentName.textContent = 'Choose the matching ENG.sdb to read the current team name.';
      } else if (!team.namesReadable) {
        currentName.textContent = 'Name fields unreadable: ' + (team.nameError || 'unknown shape');
      } else {
        currentName.textContent = 'Current name: "' + (team.name0Text || '(id ' + team.name0 + ' is not in this ENG.sdb)') + '"' +
          ' · name id ' + team.name0 + ' · secondary name id ' + team.name1 + (team.name1Text ? ' ("' + team.name1Text.replace(/\s+/g, ' ') + '")' : '');
      }
    }

    var template = byId('teamTemplateId');
    if (template && !template.value && !team.sentinel) template.value = String(team.teamId);
  }

  function renderInspection() {
    var file = byId('teamFile');
    var sdbPath = byId('teamSdbPath');
    var summary = byId('teamSummary');
    var limits = byId('teamLimits');
    var inspection = state.inspection;
    if (!inspection) {
      if (file) file.textContent = 'No Team table selected.';
      if (summary) summary.textContent = '';
      if (limits) limits.textContent = '';
      if (sdbPath) {
        sdbPath.textContent = state.engSdb
          ? 'ENG.sdb: ' + state.engSdb + ' (open a team table to read names)'
          : 'No ENG.sdb selected. Team names are ENG.sdb string ids, so names stay hidden until the matching SDB is chosen.';
      }
      return;
    }
    if (file) file.textContent = state.file;
    if (sdbPath) {
      sdbPath.textContent = state.engSdb
        ? 'ENG.sdb: ' + state.engSdb + (inspection.engSdb ? ' · ' + inspection.engSdb.records + ' string(s) · ' + inspection.engSdb.encoding : '')
        : 'No ENG.sdb selected. Team names stay hidden until the matching SDB is chosen.';
    }
    if (summary) {
      summary.textContent = inspection.count + ' row(s) · ' + inspection.readableTeams + ' readable team(s) · ' +
        inspection.unreadableRows + ' unreadable row(s) · ' + inspection.bytes + ' bytes · SHA-256 ' +
        shortHash(inspection.sha256);
    }
    if (limits) {
      limits.textContent = inspection.limits && inspection.limits.rename
        ? 'Rename is supported but needs ENG.sdb: the table stores two u32 name ids per team, not a name string. Delete removes one team slot and leaves ENG.sdb and other assets untouched.'
        : '';
    }
    renderRows();
    renderSelection();
  }

  function adoptOutput(response) {
    if (!response || !response.inspection) return;
    state.file = response.output;
    state.inspection = response.inspection;
    renderInspection();
  }

  function selectTeam(teamId) {
    state.selectedTeamId = teamId;
    renderRows();
    renderSelection();
    setWorking(false);
    var team = findTeam(teamId);
    var template = byId('teamTemplateId');
    if (template && team && !team.sentinel) template.value = String(teamId);
  }

  async function refreshInspection() {
    var bridge = api();
    if (!bridge || !state.file) return;
    var response = await bridge.inspect({ file: state.file, engSdb: state.engSdb });
    if (response && response.inspection) {
      state.inspection = response.inspection;
      renderInspection();
    }
  }

  async function openTable() {
    var bridge = api();
    if (!bridge) return say('Open this page in the desktop app to use the team editor.', 'bad');
    try {
      setWorking(true);
      var response = await bridge.openTable();
      if (!response || response.canceled) { setWorking(false); return; }
      state.file = response.file;
      state.inspection = response.inspection;
      state.selectedTeamId = null;
      var sdbWarning = '';
      if (state.engSdb) {
        try { await refreshInspection(); } catch (error) { sdbWarning = ' The selected ENG.sdb could not be read: ' + error.message; }
      }
      var first = editableTeams().find(function (team) { return team.membersReadable; }) || editableTeams()[0] || null;
      if (first) state.selectedTeamId = first.teamId;
      renderInspection();
      var template = byId('teamTemplateId');
      if (template && state.selectedTeamId !== null) template.value = String(state.selectedTeamId);
      say('Opened ' + response.inspection.count + ' row(s). Select a team to edit or delete it.' + sdbWarning, sdbWarning ? 'bad' : 'good');
    } catch (error) {
      say('Could not open that table: ' + error.message, 'bad');
    } finally {
      setWorking(false);
    }
  }

  async function chooseSdb() {
    var bridge = api();
    if (!bridge) return say('Open this page in the desktop app to use the team editor.', 'bad');
    try {
      setWorking(true);
      var response = await bridge.chooseSdb();
      if (!response || response.canceled) { setWorking(false); return; }
      var candidate = response.file;
      if (state.file) {
        var probe = await bridge.inspect({ file: state.file, engSdb: candidate });
        if (!probe || !probe.inspection) throw new Error('the SDB could not be read');
        state.engSdb = candidate;
        state.inspection = probe.inspection;
      } else {
        state.engSdb = candidate;
      }
      renderInspection();
      say('Using ENG.sdb ' + state.engSdb + '.', 'good');
    } catch (error) {
      say('Could not read that ENG.sdb: ' + error.message, 'bad');
    } finally {
      setWorking(false);
    }
  }

  function readMemberId() {
    var value = Number(byId('teamMemberId').value);
    if (!Number.isInteger(value) || value < 1 || value > 65534) {
      say('Enter a whole-number character id between 1 and 65534.', 'bad');
      return null;
    }
    return value;
  }

  async function changeMember(kind) {
    var bridge = api();
    if (!bridge) return say('Open this page in the desktop app to use the team editor.', 'bad');
    if (!state.file || state.selectedTeamId === null) return say('Open a table and select a team first.', 'bad');
    var id = readMemberId();
    if (id === null) return;
    var payload = { file: state.file, teamId: state.selectedTeamId, engSdb: state.engSdb };
    payload[kind] = id;
    try {
      setWorking(true);
      var response = await bridge.changeMembers(payload);
      if (!response || response.canceled) { setWorking(false); return; }
      adoptOutput(response);
      selectTeam(response.teamId);
      say((kind === 'add' ? 'Added member ' : 'Removed member ') + id + ' for team ' + response.teamId +
        '. Saved ' + response.output + ' (' + response.outputBytes + ' bytes, SHA-256 ' + shortHash(response.outputSha256) + ').', 'good');
      byId('teamMemberId').value = '';
    } catch (error) {
      say('Member change failed: ' + error.message, 'bad');
    } finally {
      setWorking(false);
    }
  }

  async function renameTeam() {
    var bridge = api();
    if (!bridge) return say('Open this page in the desktop app to use the team editor.', 'bad');
    if (!state.file || state.selectedTeamId === null) return say('Open a table and select a team first.', 'bad');
    var team = findTeam(state.selectedTeamId);
    if (!team || team.sentinel) return say('Sentinel rows cannot be renamed.', 'bad');
    if (!state.engSdb) return say('Choose the matching ENG.sdb before renaming: team names are ENG.sdb string ids.', 'bad');
    var nameText = byId('teamNewName').value;
    var nameIdText = byId('teamNameId').value;
    if (!nameText.trim() && !nameIdText.trim()) return say('Enter the new team name (or an existing ENG.sdb name id).', 'bad');
    var target = nameIdText.trim() ? 'ENG.sdb id ' + nameIdText.trim() : '"' + nameText + '"';
    if (!window.confirm('Rename team ' + team.teamId + ' (row ' + (team.index + 1) + ') from "' + teamName(team) +
      '" to ' + target + '?\n\nThe new copy changes only the two name-id words and keeps every other team byte-identical. ' +
      'The name must already exist in ENG.sdb; this editor does not add strings to ENG.sdb.')) return;
    var payload = {
      file: state.file,
      teamId: team.teamId,
      engSdb: state.engSdb,
      expectedTeamId: team.teamId,
      expectedRowIndex: team.index,
      expectedName0: team.name0,
      expectedName1: team.name1
    };
    if (nameIdText.trim()) payload.nameId = Number(nameIdText);
    else payload.name = nameText;
    try {
      setWorking(true);
      var response = await bridge.renameTeam(payload);
      if (!response || response.canceled) { setWorking(false); return; }
      adoptOutput(response);
      selectTeam(response.teamId);
      say('Renamed team ' + response.teamId + ' from "' + response.beforeName0Text.replace(/\s+/g, ' ') + '" to "' +
        response.nameText.replace(/\s+/g, ' ') + '" (ENG.sdb id ' + response.nameId + ').' +
        (response.sharedNameTeamIds && response.sharedNameTeamIds.length
          ? ' The same name is also used by team ' + response.sharedNameTeamIds.join(', ') + '.'
          : '') +
        ' Saved ' + response.output +
        ' (' + response.outputBytes + ' bytes, SHA-256 ' + shortHash(response.outputSha256) + ').', 'good');
      byId('teamNewName').value = '';
      byId('teamNameId').value = '';
    } catch (error) {
      say('Rename failed: ' + error.message, 'bad');
    } finally {
      setWorking(false);
    }
  }

  async function deleteTeam() {
    var bridge = api();
    if (!bridge) return say('Open this page in the desktop app to use the team editor.', 'bad');
    if (!state.file || state.selectedTeamId === null) return say('Open a table and select a team first.', 'bad');
    var team = findTeam(state.selectedTeamId);
    if (!team || team.sentinel) return say('Sentinel rows cannot be deleted.', 'bad');
    var label = teamName(team) || ('team ' + team.teamId);
    if (!window.confirm('Delete "' + label + '" (team id ' + team.teamId + ', row ' + (team.index + 1) + ') from the new copy?\n\n' +
      'The new copy removes one top-level team slot and keeps every surviving team id, name id and member list unchanged. ' +
      'Its ENG.sdb name and any other asset that references team ' + team.teamId + ' are not removed.')) return;
    try {
      setWorking(true);
      var response = await bridge.deleteTeam({
        file: state.file,
        teamId: team.teamId,
        engSdb: state.engSdb,
        expectedTeamId: team.teamId,
        expectedRowIndex: team.index
      });
      if (!response || response.canceled) { setWorking(false); return; }
      adoptOutput(response);
      state.selectedTeamId = null;
      var next = editableTeams()[0] || null;
      if (next) selectTeam(next.teamId);
      renderInspection();
      say('Deleted team ' + response.teamId + ' (row ' + (response.removedRow + 1) + '). ' + response.beforeCount +
        ' -> ' + response.afterCount + ' team slot(s). Saved ' + response.output + ' (' + response.outputBytes +
        ' bytes, SHA-256 ' + shortHash(response.outputSha256) + ').', 'good');
    } catch (error) {
      say('Delete failed: ' + error.message, 'bad');
    } finally {
      setWorking(false);
    }
  }

  async function createTeam() {
    var bridge = api();
    if (!bridge) return say('Open this page in the desktop app to use the team editor.', 'bad');
    if (!state.file || !state.inspection) return say('Open a table first.', 'bad');
    var templateTeamId = Number(byId('teamTemplateId').value);
    var newTeamId = Number(byId('teamNewId').value);
    if (!Number.isInteger(templateTeamId) || !findTeam(templateTeamId) || findTeam(templateTeamId).sentinel) {
      say('Enter the id of an existing real team as the template (sentinel rows cannot be used).', 'bad');
      return;
    }
    if (!Number.isInteger(newTeamId) || newTeamId < 14000 || newTeamId > 65534) {
      say('Enter a new team id between 14000 and 65534.', 'bad');
      return;
    }
    try {
      setWorking(true);
      var response = await bridge.createTeam({ file: state.file, templateTeamId: templateTeamId, newTeamId: newTeamId, engSdb: state.engSdb });
      if (!response || response.canceled) { setWorking(false); return; }
      adoptOutput(response);
      selectTeam(response.newTeamId);
      say('Cloned team ' + templateTeamId + ' as team ' + response.newTeamId + ' at row ' + (response.createdRow + 1) +
        '. Saved ' + response.output + ' (' + response.outputBytes + ' bytes, SHA-256 ' + shortHash(response.outputSha256) + ').', 'good');
    } catch (error) {
      say('Clone failed: ' + error.message, 'bad');
    } finally {
      setWorking(false);
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    byId('teamOpen').addEventListener('click', openTable);
    byId('teamSdbChoose').addEventListener('click', chooseSdb);
    byId('teamAddMember').addEventListener('click', function () { changeMember('add'); });
    byId('teamRemoveMember').addEventListener('click', function () { changeMember('remove'); });
    byId('teamRename').addEventListener('click', renameTeam);
    byId('teamDelete').addEventListener('click', deleteTeam);
    byId('teamCreate').addEventListener('click', createTeam);
    renderInspection();
    setWorking(false);
  });
})();
