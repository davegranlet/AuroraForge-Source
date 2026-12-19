const { contextBridge, ipcRenderer } = require('electron');

// Sandboxed preloads may not require local modules, so the bridges are declared inline.
// scripts/verify-package.js checks these channels against electron/preload/*-bridge.js.
const bridge = {
  getAccessStatus: () => ipcRenderer.invoke('desktop:access-status'),
  getUnlockedReleases: () => ipcRenderer.invoke('desktop:access-grants'),
  verifyAccess: () => ipcRenderer.invoke('desktop:verify-access'),
  updates: {
    check: (payload) => ipcRenderer.invoke('desktop:update-check', payload),
    download: () => ipcRenderer.invoke('desktop:update-download'),
    install: () => ipcRenderer.invoke('desktop:update-install'),
    status: () => ipcRenderer.invoke('desktop:update-status')
  },
  getAppInfo: () => ipcRenderer.invoke('desktop:get-app-info'),
  openAnimationConverter: () => ipcRenderer.invoke('desktop:open-animation-converter'),
  chooseProjectFolder: () => ipcRenderer.invoke('desktop:choose-project-folder'),
  openDefaultProjectsFolder: () => ipcRenderer.invoke('desktop:open-default-projects-folder'),
  openDefaultExportsFolder: () => ipcRenderer.invoke('desktop:open-default-exports-folder'),
  saveTextFile: (payload) => ipcRenderer.invoke('desktop:save-text-file', payload),
  createProjectFolder: (payload) => ipcRenderer.invoke('desktop:create-project-folder', payload),
  saveProjectJson: (payload) => ipcRenderer.invoke('desktop:save-project-json', payload),
  saveStudioProject: (project) => ipcRenderer.invoke('desktop:save-studio-project', project),
  openStudioProject: (filePath) => ipcRenderer.invoke('desktop:roster-editor-open-studio-project', filePath),
  openProjectJson: () => ipcRenderer.invoke('desktop:open-project-json'),
  getToolConfig: () => ipcRenderer.invoke('desktop:get-tool-config'),
  chooseToolPath: (toolId) => ipcRenderer.invoke('desktop:choose-tool-path', toolId),
  clearToolPath: (toolId) => ipcRenderer.invoke('desktop:clear-tool-path', toolId),
  openConfiguredTool: (toolId) => ipcRenderer.invoke('desktop:open-configured-tool', toolId),
  checkAuroraLoader: () => ipcRenderer.invoke('desktop:check-aurora-loader'),
  loaderStatus: (gameId) => ipcRenderer.invoke('desktop:loaders-status', gameId),
  installLoaders: (gameId, request) => ipcRenderer.invoke('desktop:loaders-install', gameId, request),
  runtimeSignatureSurvey: () => ipcRenderer.invoke('desktop:runtime-signature-survey'),
  getDdsConverterStatus: () => ipcRenderer.invoke('desktop:dds-converter-status'),
  chooseDdsConverterInputs: (mode) => ipcRenderer.invoke('desktop:dds-converter-choose-inputs', mode),
  chooseDdsConverterFolder: (mode) => ipcRenderer.invoke('desktop:dds-converter-choose-folder', mode),
  chooseDdsConverterOutput: () => ipcRenderer.invoke('desktop:dds-converter-choose-output'),
  chooseDdsReferenceFolder: () => ipcRenderer.invoke('desktop:dds-converter-choose-reference-folder'),
  runDdsConversion: (payload) => ipcRenderer.invoke('desktop:dds-converter-run', payload),
  openDdsConverterOutput: () => ipcRenderer.invoke('desktop:dds-converter-open-output')
  ,openReferenceModelsFolder: () => ipcRenderer.invoke('desktop:open-reference-models-folder')
  ,getCakExplorerStatus: () => ipcRenderer.invoke('desktop:cak-explorer-status')
  ,chooseCakArchive: () => ipcRenderer.invoke('desktop:cak-explorer-choose-archive')
  ,openCakArchive: (archivePath, gameVersion) => ipcRenderer.invoke('desktop:cak-explorer-open', archivePath, gameVersion)
  ,openAllCakArchives: (gameVersion) => ipcRenderer.invoke('desktop:cak-explorer-open-all', gameVersion)
  ,searchCakArchive: (options) => ipcRenderer.invoke('desktop:cak-explorer-search', options)
  ,chooseCakOutput: () => ipcRenderer.invoke('desktop:cak-explorer-choose-output')
   ,extractCakEntries: (payload) => ipcRenderer.invoke('desktop:cak-explorer-extract', payload)
  ,openCakOutput: () => ipcRenderer.invoke('desktop:cak-explorer-open-output')
  ,chooseRepackSource: () => ipcRenderer.invoke('desktop:repackager-choose-source')
  ,buildRepackPackage: (sourceRoot) => ipcRenderer.invoke('desktop:repackager-build', sourceRoot)
  ,verifyRepackPackage: () => ipcRenderer.invoke('desktop:repackager-verify')
  ,openRepackOutput: () => ipcRenderer.invoke('desktop:repackager-open-output')
  ,createModSuiteWorkspace: () => ipcRenderer.invoke('desktop:mod-suite-create-workspace')
  ,chooseAndAuditModFolder: () => ipcRenderer.invoke('desktop:mod-suite-choose-audit-folder')
  ,planUpdateMerge: () => ipcRenderer.invoke('desktop:mod-suite-plan-update-merge')
  ,applyUpdateMerge: (groups) => ipcRenderer.invoke('desktop:mod-suite-apply-update-merge', groups)
  ,openModSuiteFolder: (folderPath) => ipcRenderer.invoke('desktop:mod-suite-open-folder', folderPath)
  ,notTribute: {
    getCatalog: () => ipcRenderer.invoke('desktop:not-tribute-get-catalog'),
    createWorkspace: () => ipcRenderer.invoke('desktop:not-tribute-create-workspace'),
    provisionWorkspace: (payload) => ipcRenderer.invoke('desktop:workspace-provision', payload),
    analyzeReferencePackage: () => ipcRenderer.invoke('desktop:not-tribute-analyze-reference-package'),
    importReferencePackage: (packageRoot, workspaceRoot) => ipcRenderer.invoke('desktop:not-tribute-import-reference-package', packageRoot, workspaceRoot)
  }
  ,profileTextEditor: {
    chooseAndInspect: () => ipcRenderer.invoke('desktop:profile-text-choose-inspect'),
    saveCopy: (payload) => ipcRenderer.invoke('desktop:profile-text-save-copy', payload),
    generatePropProfile: (payload) => ipcRenderer.invoke('desktop:profile-text-generate-prop', payload)
  }
  ,propmapsEditor: {
    chooseAndInspect: () => ipcRenderer.invoke('desktop:propmaps-choose-inspect'),
    saveCopy: (payload) => ipcRenderer.invoke('desktop:propmaps-save-copy', payload),
    importArenaProps: (payload) => ipcRenderer.invoke('desktop:propmaps-import-arena-props', payload)
  }
  ,propsMatchEditor: {
    choosePositions: () => ipcRenderer.invoke('desktop:props-match-choose-positions'),
    choosePropsSet: () => ipcRenderer.invoke('desktop:props-match-choose-set'),
    saveCopy: (payload) => ipcRenderer.invoke('desktop:props-match-save-copy', payload),
    listFields: (payload) => ipcRenderer.invoke('desktop:props-match-list-fields', payload),
    writeField: (payload) => ipcRenderer.invoke('desktop:props-match-write-field', payload)
  }
  ,rosterEditor: {
    chooseFolder: () => ipcRenderer.invoke('desktop:roster-editor-choose-folder'),
    openStudioProject: (filePath) => ipcRenderer.invoke('desktop:roster-editor-open-studio-project', filePath),
    status: () => ipcRenderer.invoke('desktop:roster-editor-status'),
    tables: () => ipcRenderer.invoke('desktop:roster-editor-tables'),
    listTableFields: (payload) => ipcRenderer.invoke('desktop:roster-editor-list-table-fields', payload),
    writeTableField: (payload) => ipcRenderer.invoke('desktop:roster-editor-write-table-field', payload),
    readEntVic: (id) => ipcRenderer.invoke('desktop:roster-editor-read-entvic', id),
    previewEntVic: (payload) => ipcRenderer.invoke('desktop:roster-editor-preview-entvic', payload),
    saveEntVic: (payload) => ipcRenderer.invoke('desktop:roster-editor-save-entvic', payload),
    importEntVic: () => ipcRenderer.invoke('desktop:roster-editor-import-entvic'),
    exportEntVic: (document) => ipcRenderer.invoke('desktop:roster-editor-export-entvic', document),
    readMoveset: (id) => ipcRenderer.invoke('desktop:roster-editor-read-moveset', id),
    saveMoveset: (payload) => ipcRenderer.invoke('desktop:roster-editor-save-moveset', payload),
    importMoveset: (payload) => ipcRenderer.invoke('desktop:roster-editor-import-moveset', payload),
    exportMoveset: (payload) => ipcRenderer.invoke('desktop:roster-editor-export-moveset', payload),
    readAttributes: (wrestlerId) => ipcRenderer.invoke('desktop:roster-editor-read-attributes', wrestlerId),
    saveAttributes: (payload) => ipcRenderer.invoke('desktop:roster-editor-save-attributes', payload),
    importAttributes: (payload) => ipcRenderer.invoke('desktop:roster-editor-import-attributes', payload),
    exportAttributes: (payload) => ipcRenderer.invoke('desktop:roster-editor-export-attributes', payload),
    calculateAttributesRating: (values) => ipcRenderer.invoke('desktop:roster-editor-calculate-rating', values),
    previewAttire: (payload) => ipcRenderer.invoke('desktop:roster-editor-preview-attire', payload),
    chooseAttireSource: () => ipcRenderer.invoke('desktop:roster-editor-choose-attire-source'),
    chooseAttireRender: () => ipcRenderer.invoke('desktop:roster-editor-choose-attire-render'),
    savePreparedAttire: (payload) => ipcRenderer.invoke('desktop:roster-editor-save-prepared-attire', payload),
    apply: (payload) => ipcRenderer.invoke('desktop:roster-editor-apply', payload),
    applyWrestlerSlot: (payload) => ipcRenderer.invoke('desktop:roster-editor-apply-wrestler', payload),
    applyCharacterDetails: (payload) => ipcRenderer.invoke('desktop:roster-editor-apply-details', payload),
    applyCharacterMappingEdit: (payload) => ipcRenderer.invoke('desktop:roster-editor-apply-charmapping-edit', payload),
    applyCharacterMappingNew: (payload) => ipcRenderer.invoke('desktop:roster-editor-apply-charmapping-new', payload),
    applyArenaSlot: (payload) => ipcRenderer.invoke('desktop:roster-editor-apply-arena-slot', payload),
    applyArenaRename: (payload) => ipcRenderer.invoke('desktop:roster-editor-rename-arena', payload)
  }
  ,jsfbEditor: {
    chooseFile: () => ipcRenderer.invoke('desktop:jsfb-editor-choose-file'),
    openPath: (file) => ipcRenderer.invoke('desktop:jsfb-editor-open-path', file),
    scanFolder: () => ipcRenderer.invoke('desktop:jsfb-editor-scan-folder'),
    exportStructure: () => ipcRenderer.invoke('desktop:jsfb-editor-export'),
    chooseCompareA: () => ipcRenderer.invoke('desktop:jsfb-editor-choose-compare-a'),
    chooseCompareB: () => ipcRenderer.invoke('desktop:jsfb-editor-choose-compare-b'),
    compare: (files) => ipcRenderer.invoke('desktop:jsfb-editor-compare', files),
    exportCompare: (files) => ipcRenderer.invoke('desktop:jsfb-editor-export-compare', files),
    fields: (file) => ipcRenderer.invoke('desktop:jsfb-editor-fields', file),
    writeFields: (payload) => ipcRenderer.invoke('desktop:jsfb-editor-write-fields', payload)
  }
  ,movieGfx: {
    status: () => ipcRenderer.invoke('desktop:movie-gfx-status'),
    save: (payload) => ipcRenderer.invoke('desktop:movie-gfx-save', payload),
    listFields: () => ipcRenderer.invoke('desktop:movie-gfx-list-fields'),
    writeField: (payload) => ipcRenderer.invoke('desktop:movie-gfx-write-field', payload)
  }
  ,clipsEditor: {
    chooseFile: () => ipcRenderer.invoke('desktop:clips-editor-choose-file'),
    search: (query) => ipcRenderer.invoke('desktop:clips-editor-search', query),
    exportRecord: (recordIndex) => ipcRenderer.invoke('desktop:clips-editor-export-record', recordIndex),
    replaceRecord: (recordIndex) => ipcRenderer.invoke('desktop:clips-editor-replace-record', recordIndex),
    retimeRecord: (payload) => ipcRenderer.invoke('desktop:clips-editor-retime-record', payload),
    inspectFrame: (payload) => ipcRenderer.invoke('desktop:clips-editor-inspect-frame', payload),
    group90: (payload) => ipcRenderer.invoke('desktop:clips-editor-group90', payload),
    writeGroup90: (payload) => ipcRenderer.invoke('desktop:clips-editor-write-group90', payload),
    exportSlice: (payload) => ipcRenderer.invoke('desktop:clips-editor-export-slice', payload),
    spliceRecord: (payload) => ipcRenderer.invoke('desktop:clips-editor-splice-record', payload)
  }
  ,formatInspector: {
    capabilities: () => ipcRenderer.invoke('desktop:format-inspector-capabilities'),
    chooseAndInspect: () => ipcRenderer.invoke('desktop:format-inspector-choose'),
    exportReport: (file) => ipcRenderer.invoke('desktop:format-inspector-export', { file }),
    compareScenes: () => ipcRenderer.invoke('desktop:format-inspector-compare-scenes'),
    checkProps: () => ipcRenderer.invoke('desktop:format-inspector-check-props')
  }
  ,getPac19Status: () => ipcRenderer.invoke('desktop:pac19-status')
  ,choosePac19GameFolder: () => ipcRenderer.invoke('desktop:pac19-choose-game-folder')
  ,choosePac19Archive: () => ipcRenderer.invoke('desktop:pac19-choose-archive')
  ,openPac19Archive: (archivePath) => ipcRenderer.invoke('desktop:pac19-open', archivePath)
  ,previewPac19Entries: (payload) => ipcRenderer.invoke('desktop:pac19-preview', payload)
  ,choosePac19Output: () => ipcRenderer.invoke('desktop:pac19-choose-output')
  ,extractPac19Entries: (payload) => ipcRenderer.invoke('desktop:pac19-extract', payload)
  ,openPac19Output: () => ipcRenderer.invoke('desktop:pac19-open-output')
  ,choosePac19Replacement: () => ipcRenderer.invoke('desktop:pac19-choose-replacement')
  ,replacePac19Entry: (payload) => ipcRenderer.invoke('desktop:pac19-replace', payload)
  ,getCak20Status: () => ipcRenderer.invoke('desktop:cak20-status')
  ,chooseCak20GameFolder: () => ipcRenderer.invoke('desktop:cak20-choose-game-folder')
  ,listCak20Files: (options) => ipcRenderer.invoke('desktop:cak20-list-files', options)
  ,chooseCak20Output: () => ipcRenderer.invoke('desktop:cak20-choose-output')
  ,extractCak20Entries: (payload) => ipcRenderer.invoke('desktop:cak20-extract', payload)
  ,openCak20Output: () => ipcRenderer.invoke('desktop:cak20-open-output')
  ,getWorkshopCapabilities: () => ipcRenderer.invoke('desktop:workshop-capabilities')
  ,chooseWwe2K26Install: () => ipcRenderer.invoke('desktop:workshop-choose-wwe2k26')
  ,chooseSecureDataCtrlLink: () => ipcRenderer.invoke('desktop:workshop-choose-secure-loader')
  ,chooseSecureDataCtrlLinkZip: () => ipcRenderer.invoke('desktop:workshop-choose-secure-loader-zip')
  ,downloadSecureDataCtrlLink: () => ipcRenderer.invoke('desktop:workshop-download-secure-loader', { confirm: true })
  ,installSecureDataCtrlLink: () => ipcRenderer.invoke('desktop:workshop-install-secure-loader', { confirm: true })
  ,rollbackSecureDataCtrlLink: (operationId) => ipcRenderer.invoke('desktop:workshop-rollback-secure-loader', { confirm: true, operationId })
  ,getWorkshopJournal: () => ipcRenderer.invoke('desktop:workshop-journal')
  ,getWorkshopRedactedReport: () => ipcRenderer.invoke('desktop:workshop-redacted-report')
  ,getSecureDataCtrlLinkDiagnostics: () => ipcRenderer.invoke('desktop:workshop-loader-diagnostics')
  ,getCakCollisionReport: () => ipcRenderer.invoke('desktop:workshop-cak-collisions')
  ,getModManifest: () => ipcRenderer.invoke('desktop:workshop-mod-manifest')
  ,hidelink: {
    open: () => ipcRenderer.invoke('desktop:hidelink-open'),
    save: (request) => ipcRenderer.invoke('desktop:hidelink-save', request)
  }
  ,saveModManifest: (request) => ipcRenderer.invoke('desktop:workshop-save-mod-manifest', request)
  ,sharedSdb: {
    getState: () => ipcRenderer.invoke('desktop:shared-sdb-state'),
    setModsGoHere: (folder) => ipcRenderer.invoke('desktop:shared-sdb-set-folder', folder)
  }
  ,entryStudio: {
    getDefaults: () => ipcRenderer.invoke('desktop:entry-studio-defaults'),
    saveConfig: (patch) => ipcRenderer.invoke('desktop:entry-studio-save-config', patch),
    chooseFolder: () => ipcRenderer.invoke('desktop:entry-studio-choose-folder'),
    scan: (folder) => ipcRenderer.invoke('desktop:entry-studio-scan', folder),
    addFiles: () => ipcRenderer.invoke('desktop:entry-studio-add-files'),
    convert: (payload) => ipcRenderer.invoke('desktop:entry-studio-convert', payload),
    listEntries: () => ipcRenderer.invoke('desktop:entry-studio-entries'),
    listTableFields: (payload) => ipcRenderer.invoke('desktop:entry-studio-list-table-fields', payload),
    writeTableField: (payload) => ipcRenderer.invoke('desktop:entry-studio-write-table-field', payload),
    createEntry: (payload) => ipcRenderer.invoke('desktop:entry-studio-create', payload),
    getEntry: (entryId) => ipcRenderer.invoke('desktop:entry-studio-get-entry', entryId),
    writeEntry: (payload) => ipcRenderer.invoke('desktop:entry-studio-write-entry', payload),
    applyRosterAction: (payload) => ipcRenderer.invoke('desktop:entry-studio-roster-action', payload),
    music: () => ipcRenderer.invoke('desktop:entry-studio-music'),
    bake: (payload) => ipcRenderer.invoke('desktop:entry-studio-bake', payload),
    stage: (payload) => ipcRenderer.invoke('desktop:entry-studio-stage', payload)
  }
  ,hairLab: {
    getConfig: () => ipcRenderer.invoke('desktop:hair-lab-config'),
    saveConfig: (patch) => ipcRenderer.invoke('desktop:hair-lab-save-config', patch),
    chooseFolder: () => ipcRenderer.invoke('desktop:hair-lab-choose-folder'),
    chooseOutput: () => ipcRenderer.invoke('desktop:hair-lab-choose-output'),
    scan: (folder) => ipcRenderer.invoke('desktop:hair-lab-scan', folder),
    apply: (payload) => ipcRenderer.invoke('desktop:hair-lab-apply', payload),
    exportProfiles: (payload) => ipcRenderer.invoke('desktop:hair-lab-export', payload)
  }
  ,adefs: {
    chooseFile: () => ipcRenderer.invoke('desktop:adefs-choose-file'),
    inspect: (file) => ipcRenderer.invoke('desktop:adefs-inspect', file),
    fields: (file) => ipcRenderer.invoke('desktop:adefs-fields', file),
    exportJson: (file) => ipcRenderer.invoke('desktop:adefs-export-json', file),
    rename: (payload) => ipcRenderer.invoke('desktop:adefs-rename', payload),
    rescale: (payload) => ipcRenderer.invoke('desktop:adefs-rescale', payload),
    editFields: (payload) => ipcRenderer.invoke('desktop:adefs-edit-fields', payload)
  }
  ,universeProfile: {
    chooseFile: () => ipcRenderer.invoke('desktop:universe-choose-file'),
    inspect: (file) => ipcRenderer.invoke('desktop:universe-inspect', file),
    mergePreview: (baseFile, overlayFile) => ipcRenderer.invoke('desktop:universe-merge-preview', baseFile, overlayFile),
    saveCopy: (payload) => ipcRenderer.invoke('desktop:universe-save-copy', payload),
    saveCopyAs: (payload) => ipcRenderer.invoke('desktop:universe-save-copy-as', payload)
  }
  ,audioStudio: {
    getDefaults: () => ipcRenderer.invoke('desktop:audio-studio-defaults'),
    saveConfig: (patch) => ipcRenderer.invoke('desktop:audio-studio-save-config', patch),
    chooseFolder: () => ipcRenderer.invoke('desktop:audio-studio-choose-folder'),
    chooseMusicList: () => ipcRenderer.invoke('desktop:audio-studio-choose-musiclist'),
    newMusicList: () => ipcRenderer.invoke('desktop:audio-studio-new-musiclist'),
    listMusic: () => ipcRenderer.invoke('desktop:audio-studio-list'),
    addFiles: () => ipcRenderer.invoke('desktop:audio-studio-add-files'),
    build: (payload) => ipcRenderer.invoke('desktop:audio-studio-build', payload),
    renameTrack: (payload) => ipcRenderer.invoke('desktop:audio-studio-rename', payload),
    editTrack: (payload) => ipcRenderer.invoke('desktop:audio-studio-edit-track', payload),
    choosePackage: () => ipcRenderer.invoke('desktop:audio-studio-choose-package'),
    importPackage: (payload) => ipcRenderer.invoke('desktop:audio-studio-import-package', payload),
    chooseQuery: () => ipcRenderer.invoke('desktop:audio-studio-choose-query'),
    chooseEvents: () => ipcRenderer.invoke('desktop:audio-studio-choose-events'),
    slotCatalog: () => ipcRenderer.invoke('desktop:audio-studio-slot-catalog'),
    allocateSlots: (payload) => ipcRenderer.invoke('desktop:audio-studio-allocate-slots', payload),
    registerRingAnnouncer: (payload) => ipcRenderer.invoke('desktop:audio-studio-register-ring-announcer', payload)
  }
  ,converter: {
    getDefaults: () => ipcRenderer.invoke('desktop:converter-defaults'),
    conversionMatrix: () => ipcRenderer.invoke('desktop:converter-conversion-matrix'),
    saveConfig: (patch) => ipcRenderer.invoke('desktop:converter-save-config', patch),
    gameVersion: (folder) => ipcRenderer.invoke('desktop:converter-game-version', folder),
    chooseFolder: () => ipcRenderer.invoke('desktop:converter-choose-folder'),
    chooseOutput: () => ipcRenderer.invoke('desktop:converter-choose-output'),
    extract: (payload) => ipcRenderer.invoke('desktop:converter-extract', payload),
    build: (payload) => ipcRenderer.invoke('desktop:converter-build', payload),
    onLog: (callback) => ipcRenderer.on('converter-log', (_event, text) => callback(text))
  }
  ,gameSave: {
    status: () => ipcRenderer.invoke('desktop:gamesave-status'),
    choose: () => ipcRenderer.invoke('desktop:gamesave-choose'),
    storeKey: (key) => ipcRenderer.invoke('desktop:gamesave-store-key', key),
    clearKey: () => ipcRenderer.invoke('desktop:gamesave-clear-key'),
    inspect: (file) => ipcRenderer.invoke('desktop:gamesave-inspect', file),
    open: (file) => ipcRenderer.invoke('desktop:gamesave-open', file),
    saveCopy: (file, edits) => ipcRenderer.invoke('desktop:gamesave-save-copy', { file, edits }),
    deriveKey: (saveFile) => ipcRenderer.invoke('desktop:gamesave-derive-key', saveFile)
  },
  mods: {
    state: () => ipcRenderer.invoke('desktop:mods-state'),
    create: () => ipcRenderer.invoke('desktop:mods-create'),
    choose: () => ipcRenderer.invoke('desktop:mods-choose'),
    openFolder: () => ipcRenderer.invoke('desktop:mods-open-folder'),
    backupNow: () => ipcRenderer.invoke('desktop:mods-backup-now'),
    backups: (limit) => ipcRenderer.invoke('desktop:mods-backups', { limit }),
    restore: (id) => ipcRenderer.invoke('desktop:mods-restore', { id, confirm: true }),
    verify: () => ipcRenderer.invoke('desktop:mods-verify')
  }
  ,jsfbStructure: {
    targets: (payload) => ipcRenderer.invoke('desktop:jsfb-structure-targets', payload),
    duplicateRecord: (payload) => ipcRenderer.invoke('desktop:jsfb-structure-duplicate-record', payload),
    duplicateStruct: (payload) => ipcRenderer.invoke('desktop:jsfb-structure-duplicate-struct', payload)
  }
  ,rosterExtras: {
    assignWrestlerSlot: (payload) => ipcRenderer.invoke('desktop:roster-extras-assign-wrestler-slot', payload),
    duplicateAttire: (payload) => ipcRenderer.invoke('desktop:roster-extras-duplicate-attire', payload),
    removeAttire: (payload) => ipcRenderer.invoke('desktop:roster-extras-remove-attire', payload),
    deleteWrestlerSlot: (payload) => ipcRenderer.invoke('desktop:roster-extras-delete-wrestler-slot', payload)
  }
  ,teamEditor: {
    openTable: (payload) => ipcRenderer.invoke('desktop:team-editor-open', payload),
    inspect: (payload) => ipcRenderer.invoke('desktop:team-editor-inspect', payload),
    createTeam: (payload) => ipcRenderer.invoke('desktop:team-editor-create', payload),
    changeMembers: (payload) => ipcRenderer.invoke('desktop:team-editor-members', payload),
    renameTeam: (payload) => ipcRenderer.invoke('desktop:team-editor-rename', payload),
    deleteTeam: (payload) => ipcRenderer.invoke('desktop:team-editor-delete', payload),
    chooseSdb: (payload) => ipcRenderer.invoke('desktop:team-editor-sdb-open', payload),
    chooseStableRoot: () => ipcRenderer.invoke('desktop:team-editor-stable-choose-root'),
    inspectStable: (payload) => ipcRenderer.invoke('desktop:team-editor-stable-inspect', payload),
    writeStableField: (payload) => ipcRenderer.invoke('desktop:team-editor-stable-write-field', payload),
    duplicateStableRow: (payload) => ipcRenderer.invoke('desktop:team-editor-stable-duplicate-row', payload)
  }
  ,matchType: {
    inspect: (payload) => ipcRenderer.invoke('desktop:match-type-inspect', payload),
    chooseRoot: () => ipcRenderer.invoke('desktop:match-type-choose-root'),
    writeField: (payload) => ipcRenderer.invoke('desktop:match-type-write-field', payload),
    appendMatchType: (payload) => ipcRenderer.invoke('desktop:match-type-append', payload),
    exportReport: (payload) => ipcRenderer.invoke('desktop:match-type-export', payload)
  }
  ,cutscene: {
    inspect: (payload) => ipcRenderer.invoke('desktop:cutscene-inspect', payload),
    chooseRoot: () => ipcRenderer.invoke('desktop:cutscene-choose-root'),
    writeField: (payload) => ipcRenderer.invoke('desktop:cutscene-write-field', payload),
    appendRegistry: (payload) => ipcRenderer.invoke('desktop:cutscene-append-registry', payload),
    duplicateRow: (payload) => ipcRenderer.invoke('desktop:cutscene-duplicate-row', payload)
  }
  ,audioTables: {
    chooseRoot: () => ipcRenderer.invoke('desktop:audio-tables-choose-root'),
    inspect: (payload) => ipcRenderer.invoke('desktop:audio-tables-inspect', payload),
    writeField: (payload) => ipcRenderer.invoke('desktop:audio-tables-write-field', payload),
    duplicateRow: (payload) => ipcRenderer.invoke('desktop:audio-tables-duplicate-row', payload),
    apply: (payload) => ipcRenderer.invoke('desktop:audio-tables-apply', payload),
    writeFields: (payload) => ipcRenderer.invoke('desktop:audio-tables-write-fields', payload)
  }
  ,rosterTables: {
    chooseRoot: () => ipcRenderer.invoke('desktop:roster-tables-choose-root'),
    inspect: (payload) => ipcRenderer.invoke('desktop:roster-tables-inspect', payload),
    writeField: (payload) => ipcRenderer.invoke('desktop:roster-tables-write-field', payload),
    duplicateRow: (payload) => ipcRenderer.invoke('desktop:roster-tables-duplicate-row', payload)
  }
  ,cakImport: {
    defaultFolder: () => ipcRenderer.invoke('desktop:cak-import-default-folder'),
    chooseFolder: () => ipcRenderer.invoke('desktop:cak-import-choose-folder'),
    scan: (request) => ipcRenderer.invoke('desktop:cak-import-scan', request),
    scanChildren: (request) => ipcRenderer.invoke('desktop:import-scan-children', request),
    planAdditive: (request) => ipcRenderer.invoke('desktop:import-additive-plan', request),
    convertAdditive: (request) => ipcRenderer.invoke('desktop:import-additive-convert', request),
    planOverwrite: (request) => ipcRenderer.invoke('desktop:import-overwrite-plan', request),
    importOverwrite: (request) => ipcRenderer.invoke('desktop:import-overwrite-import', request),
    commitGated: (request) => ipcRenderer.invoke('desktop:import-cak-commit-gated', request),
    rejects: (request) => ipcRenderer.invoke('desktop:cak-import-rejects', request),
    planFixes: (request) => ipcRenderer.invoke('desktop:cak-import-plan-fixes', request),
    applyFixes: (request) => ipcRenderer.invoke('desktop:cak-import-apply-fixes', request),
    commit: (request) => ipcRenderer.invoke('desktop:cak-import-commit', request),
    discard: (request) => ipcRenderer.invoke('desktop:cak-import-discard', request),
    normalizeManifest: (request) => ipcRenderer.invoke('desktop:cak-import-normalize-manifest', request)
  }
  ,gameMods: {
    classify: () => ipcRenderer.invoke('desktop:game-mods-classify'),
    backup: (request) => ipcRenderer.invoke('desktop:game-mods-backup', request),
    backups: () => ipcRenderer.invoke('desktop:game-mods-backups'),
    stageImports: (request) => ipcRenderer.invoke('desktop:game-mods-stage-imports', request),
    rollbackStage: (request) => ipcRenderer.invoke('desktop:game-mods-stage-rollback', request),
    stages: () => ipcRenderer.invoke('desktop:game-mods-stages'),
    gatePreflight: (gameId) => ipcRenderer.invoke('desktop:import-gate-preflight', gameId),
    // B7: no renderer-forgeable gate. The main process alone decides, completes
    // and verifies backups; there is no renderer "gate complete/fail" bridge.
    runPreflight: () => ipcRenderer.invoke('desktop:import-run-preflight'),
    detectSource: (request) => ipcRenderer.invoke('desktop:import-detect-source', request),
    runStart: (request) => ipcRenderer.invoke('desktop:import-run-start', request),
    runStatus: (request) => ipcRenderer.invoke('desktop:import-run-status', request),
    runList: () => ipcRenderer.invoke('desktop:import-run-list'),
    runCommit: (request) => ipcRenderer.invoke('desktop:import-run-commit', request),
    runRollback: (request) => ipcRenderer.invoke('desktop:import-run-rollback', request),
    runFixSafe: (request) => ipcRenderer.invoke('desktop:import-run-fix-safe', request),
    runAbandon: (request) => ipcRenderer.invoke('desktop:import-run-abandon', request)
  }
  ,modsBake: {
    plan: (request) => ipcRenderer.invoke('desktop:mods-bake-plan', request),
    run: (request) => ipcRenderer.invoke('desktop:mods-bake-run', request)
  }
  ,pyro: {
    catalogue: () => ipcRenderer.invoke('desktop:pyro-catalogue'),
    chooseFile: () => ipcRenderer.invoke('desktop:pyro-choose-file'),
    choosePlacementFile: () => ipcRenderer.invoke('desktop:pyro-choose-placement-file'),
    chooseOutput: () => ipcRenderer.invoke('desktop:pyro-choose-output'),
    scan: (request) => ipcRenderer.invoke('desktop:pyro-scan', request),
    plan: (request) => ipcRenderer.invoke('desktop:pyro-plan', request),
    write: (request) => ipcRenderer.invoke('desktop:pyro-write', request),
    listPlacements: (request) => ipcRenderer.invoke('desktop:pyro-list-placements', request),
    writePlacement: (request) => ipcRenderer.invoke('desktop:pyro-write-placement', request),
    inspectSequence: (request) => ipcRenderer.invoke('desktop:pyro-inspect-sequence', request),
    writeSequenceTiming: (request) => ipcRenderer.invoke('desktop:pyro-write-sequence-timing', request),
    saveReport: (request) => ipcRenderer.invoke('desktop:pyro-save-report', request),
    characters: () => ipcRenderer.invoke('desktop:pyro-characters'),
    prepareCharacters: () => ipcRenderer.invoke('desktop:pyro-prepare-characters'),
    effectColours: (request) => ipcRenderer.invoke('desktop:pyro-effect-colours', request),
    recolour: (request) => ipcRenderer.invoke('desktop:pyro-recolour', request),
    writeWorkspace: (request) => ipcRenderer.invoke('desktop:pyro-write-workspace', request)
  }
};

contextBridge.exposeInMainWorld('WWE2K26Desktop', bridge);
