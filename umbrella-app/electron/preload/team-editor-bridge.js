'use strict';
// Bridge for the team/stable editor. Methods map a public name to an IPC channel.
module.exports = {
  name: 'teamEditor',
  methods: {
    openTable: 'desktop:team-editor-open',
    inspect: 'desktop:team-editor-inspect',
    createTeam: 'desktop:team-editor-create',
    changeMembers: 'desktop:team-editor-members',
    renameTeam: 'desktop:team-editor-rename',
    deleteTeam: 'desktop:team-editor-delete',
    chooseSdb: 'desktop:team-editor-sdb-open'
  }
};
