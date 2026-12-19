'use strict';
// Bridge for the roster/attire editor additions. Methods map a public name to a channel.
// Destructive/scoped operations send the loaded project folder with every call so no
// hidden main-process project state can redirect a write.
module.exports = {
  name: 'rosterExtras',
  methods: {
    assignWrestlerSlot: 'desktop:roster-extras-assign-wrestler-slot',
    duplicateAttire: 'desktop:roster-extras-duplicate-attire',
    removeAttire: 'desktop:roster-extras-remove-attire',
    deleteWrestlerSlot: 'desktop:roster-extras-delete-wrestler-slot'
  }
};
