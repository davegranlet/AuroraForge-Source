'use strict';
// Bridge for the JSFB structural writer. Methods map a public name to an IPC channel.
// preload/extras.js wraps each entry as (payload) => ipcRenderer.invoke(channel, payload).
module.exports = {
  name: 'jsfbStructure',
  methods: {
    targets: 'desktop:jsfb-structure-targets',
    duplicateRecord: 'desktop:jsfb-structure-duplicate-record',
    duplicateStruct: 'desktop:jsfb-structure-duplicate-struct'
  }
};
