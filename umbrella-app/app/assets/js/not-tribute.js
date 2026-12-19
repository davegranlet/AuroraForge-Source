(function () {
  'use strict';
  var state = { catalog: null, items: [], packageRoot: null, workspaceRoot: null };
  var byId = function (id) { return document.getElementById(id); };
  function escapeHtml(value) { return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;'); }
  function api() { return window.WWE2K26Desktop && window.WWE2K26Desktop.notTribute; }
  function provisionSummary(report) {
    if (!report) return '';
    if (report.error) return ' Base files were not copied: ' + report.error;
    var counts = report.counts || {};
    var order = ['provisioned', 'identical', 'kept', 'missing-from-game', 'unsupported', 'failed', 'refused'];
    var parts = [];
    order.forEach(function (key) { if (counts[key]) parts.push(key.replace(/-/g, ' ') + ': ' + counts[key]); });
    return ' Base files: ' + (parts.length ? parts.join(', ') : 'nothing to do') + '. Details: PROVISION-REPORT.json beside ModsGoHere.';
  }
  function setMessage(text, error) { var node = byId('ntStatusText'); node.textContent = text || ''; node.classList.toggle('error-status', Boolean(error)); }
  var LAYOUT = [
    {
      id: 'tools',
      title: 'Tools',
      blurb: 'Standalone utilities that read, convert, package or preview game files.',
      items: [
        { id: 'audio-studio', text: 'Custom music audio studio. Add tracks, assign slots and edit music entries.' },
        { id: 'animation-converter', text: 'Convert entrance and victory animations from WWE 2K19 to WWE 2K26. The code already supports WWE 2K13 through 2K26 and cross-game combinations; the button is not exposed yet.' },
        { id: 'cak-foundry', text: 'Open, edit, save and create the game .cak files.' },
        { id: 'pac19-explorer', text: 'Manage WWE 2K19 file types.' },
        { id: 'cak20-explorer', text: 'Manage WWE 2K20 file types.' },
        { id: 'character-preview', text: 'Preview character edits.' },
        { id: 'dds-converter', text: 'Convert single DDS or PNG files, or whole folders, in both directions.' }
      ]
    },
    {
      id: 'editors',
      title: 'Editors',
      blurb: 'Screens that load a table or package, edit it, and save a copy.',
      items: [
        { id: 'arena-prop-profile-editor', text: 'Edit arenas and arena props.' },
        { id: 'movie-gfx', text: 'Load, edit, save and create entrance GFX: Titantron, barricade and media.' },
        { id: 'clips-editor', text: 'Inspect and edit .clip animations.' },
        { title: 'Hair Lab', href: 'hair-lab.html', text: 'Adjust native hair collision for the whole roster or one model, with timestamped backups and read-back verification.' },
        { id: 'custom-animation', text: 'Create new .clip animations.' },
        { id: 'roster-editors', text: 'Edit roster, attire, moveset and registration rows.' },
        { id: 'team-editor', text: 'Edit teams and stables.' },
        { id: 'universe-profile', text: 'Universe profile editor.' },
        { title: 'Hide & Unlock', href: 'hidelink-editor.html', text: 'Hide or unlock roster entries and saves.' }
      ]
    },
    {
      id: 'advanced',
      title: 'Advanced Editors',
      blurb: 'Lower-level editors for data that needs format knowledge.',
      items: [
        { id: 'adefs-editor', text: 'Edit ADEFS graphs.' },
        { id: 'cutscene-editor', text: 'Scene and cutscene registry editor.' },
        { id: 'entry-studio', text: 'Full entrance editor. Work in progress.', badge: 'WIP' },
        { id: 'propmaps-editor', text: 'Edit arena prop maps.' },
        { title: 'Arena Props Match Link', href: 'props-match-editor.html', text: 'Link arena props to match IDs.' },
        { id: 'jsfb-editor', text: 'Inspect any JSFB table.' }
      ]
    },
    {
      id: 'prompt',
      title: 'Prompt Builders',
      blurb: 'All 13 guided prompt builders in one place. Each one assembles a prompt; the creative tool you choose makes the artwork.',
      promptBuilders: [
        { name: 'Complete Character', href: 'caw-character-builder.html', text: 'Build a complete character plan.' },
        { name: 'Face Texture', href: 'face-texture-studio.html', text: 'Plan a face texture set.' },
        { name: 'Tattoo', href: 'tattoo-pipeline.html', text: 'Plan tattoo artwork and placement.' },
        { name: 'Luchador Mask', href: 'lmask-project-studio.html', text: 'Design a luchador mask.' },
        { name: 'Gear / Attire', href: 'gear-attire-studio.html', text: 'Plan ring gear and attire.' },
        { name: 'Entrance Gear', href: 'entrance-gear-studio.html', text: 'Plan entrance-only clothing.' },
        { name: 'Material / Fabric', href: 'material-fabric-studio.html', text: 'Describe cloth, leather, metal and wear.' },
        { name: 'Normal / Shader', href: 'normal-map-shader-helper.html', text: 'Plan surface depth and shader details.' },
        { name: 'Logo / Emblem', href: 'logo-emblem-studio.html', text: 'Create logos and identity marks.' },
        { name: 'Reference Cleanup', href: 'reference-cleanup-pipeline.html', text: 'Clean reference images before use.' },
        { name: 'Championship Belt', href: 'championship-belt-studio.html', text: 'Plan belt plates, strap and materials.' },
        { name: 'Arena / Ring Branding', href: 'arena-ring-branding-studio.html', text: 'Plan ring, stage and broadcast graphics.' },
        { name: 'Faction Pack', href: 'faction-pack-builder.html', text: 'Build one shared team identity.' }
      ]
    },
    {
      id: 'roadmap',
      title: 'Experimental and Planned',
      blurb: 'Experimental writers and roadmap targets. These are not finished production tools.',
      roadmap: true
    }
  ];

  var HIDDEN_IDS = {
    'format-inspector': true,
    'external-package-intake': true,
    'audio-package-intake': true,
    'mod-manifest': true,
    'folder-audit': true,
    'wge-save-browser': true
  };
  function allItems(data) { return data.capabilities.concat(data.parityRoadmap.map(function (item) { return Object.assign({ operations: [], formats: [] }, item); })); }
  function card(item) {
    var operations = (item.operations || []).join(' · ');
    var action = item.route && item.status !== 'planned' ? '<a class="ai-btn" href="' + escapeHtml(item.route) + '">' + escapeHtml(item.button || 'Open Editor') + '</a>' : '<button class="ai-btn ghost" type="button" disabled>Roadmap</button>';
    var formats = (item.formats || []).length ? '<div class="nt-formats">' + escapeHtml(item.formats.join(', ')) + '</div>' : '';
    var engine = item.engine ? '<div class="nt-engine"><strong>Aurora engine:</strong> ' + escapeHtml(item.engine) + '</div>' : '';
    var plannedText = item.engine
      ? '<p>Dedicated editor screen not shipped. The Aurora engine below already exists.</p>'
      : '<p>Planned editor. AuroraForge has not shipped a working writer for it yet.</p>';
    return '<article class="nt-card"><header><span class="nt-status ' + escapeHtml(item.status) + '">' + escapeHtml(item.status) + '</span></header><div><small>' + escapeHtml(item.category) + '</small><h3>' + escapeHtml(item.title) + '</h3>' + (operations ? '<p>' + escapeHtml(operations) + '</p>' : plannedText) + '</div>' + formats + engine + '<footer>' + action + '</footer></article>';
  }
  function registrationLines(registration) {
    if (!registration) return [];
    var lines = [];
    if (registration.slotTables && registration.slotTables.length) {
      lines.push('--- Documented slot requirements (from the pack itself) ---');
      registration.slotTables.forEach(function (table) {
        lines.push('source: ' + table.source);
        table.entries.forEach(function (entry) {
          lines.push('  slot ' + entry.id + '  ' + entry.name + '  ' + entry.characters + ' / ' + entry.actorType);
        });
      });
      registration.crossCheck.matches.forEach(function (match) {
        lines.push('  slot ' + match.id + ' payload: ' + (match.present ? match.payloadMotionIds.join(', ') : 'MISSING from this package'));
      });
      if (registration.crossCheck.documentedWithoutPayload.length) {
        lines.push('warning: documented slot(s) with no payload in this package: ' + registration.crossCheck.documentedWithoutPayload.join(', '));
      }
    } else {
      lines.push('No documented new-slot table found. Payload motion IDs below replace existing entrances unless you register them yourself.');
    }
    if (registration.replacements && registration.replacements.length) {
      lines.push('--- Documented replacement mapping (from the pack itself) ---');
      registration.replacements.forEach(function (table) {
        lines.push('source: ' + table.source + ' (' + table.entries.length + ' entries)');
        table.entries.slice(0, 40).forEach(function (entry) {
          lines.push('  ' + entry.subject + (entry.sourceGame ? ' [' + entry.sourceGame + ']' : '') + ' -> ' + entry.target);
        });
        if (table.entries.length > 40) lines.push('  ... ' + (table.entries.length - 40) + ' more');
      });
    }
    return lines;
  }

  function cutsceneLines(cutscene) {
    if (!cutscene || !cutscene.summary) {
      return cutscene && cutscene.unavailable ? ['--- Cutscene view unavailable: ' + cutscene.unavailable] : [];
    }
    var lines = ['--- ADefs/Cutscene package view ---'];
    var s = cutscene.summary;
    lines.push('motion IDs: ' + s.motionCount + '   complete companion sets: ' + s.completeCompanions + '   incomplete: ' + s.incompleteCompanions);
    lines.push('JSFB tables scanned: ' + cutscene.registration.tablesScanned + ' in ' + cutscene.registration.jsfbFilesScanned + ' file(s)   motion references found: ' + s.registrationReferenceCount);
    lines.push('motion IDs referenced by this pack own tables: ' + s.motionsWithRegistrationReferences + '   without any reference: ' + s.motionsWithoutRegistrationReferences);
    var incomplete = cutscene.companions.motions.filter(function (motion) { return !motion.complete; });
    if (incomplete.length) {
      lines.push('incomplete motions (first 12):');
      incomplete.slice(0, 12).forEach(function (motion) {
        lines.push('  ' + motion.motionId + ' missing ' + motion.missing.join(', '));
      });
      if (incomplete.length > 12) lines.push('  ... ' + (incomplete.length - 12) + ' more');
    }
    if (s.motionsWithoutRegistrationReferences) {
      lines.push('note: motion IDs with no reference inside the pack rely on registration that is not included here.');
    }
    if (cutscene.registration.truncated) lines.push('note: the reference scan hit its limit, so the list is partial.');
    return lines;
  }

  function runtimeLines(runtime) {
    if (!runtime || !runtime.summary) {
      return runtime && runtime.unavailable ? ['--- Runtime add-on report unavailable: ' + runtime.unavailable] : [];
    }
    var s = runtime.summary;
    var lines = ['--- Third-party runtime add-ons (classified, never installed) ---'];
    lines.push('binaries: ' + s.binaryCount + '   config files: ' + s.configCount + '   ID lists: ' + s.idListCount + ' (' + s.totalIds + ' IDs)');
    runtime.binaries.forEach(function (binary) {
      lines.push('  ' + binary.kind.padEnd(22) + binary.relativePath + '  (' + binary.bytes + ' B)  sha256 ' + binary.sha256.slice(0, 16) + '…');
    });
    runtime.configs.forEach(function (config) {
      var sections = config.sections.filter(function (section) { return section.name; });
      lines.push('  config ' + config.relativePath + ' -> ' + sections.map(function (section) { return section.name + ' (' + section.entries.length + ')'; }).join(', '));
    });
    runtime.idLists.forEach(function (list) {
      lines.push('  id list ' + list.relativePath + ' -> ' + list.count + ' IDs (' + list.min + '..' + list.max + ')');
    });
    lines.push('Aurora does not install, load, or execute any of these. Review them yourself before using them.');
    return lines;
  }

  function itemById(id) {
    return state.items.find(function (item) { return item.id === id; }) || null;
  }
  function matches(query, text) {
    return !query || String(text || '').toLowerCase().indexOf(query) !== -1;
  }
  function cardSearchText(item) {
    return [item.title, item.status, item.engine || ''].concat(item.operations || [], item.formats || []).join(' ').toLowerCase();
  }
  function simpleCard(entry, query) {
    var item = itemById(entry.id) || {};
    var title = entry.title || item.title || '';
    var href = entry.href || item.route || '';
    if (!title || !href) return '';
    var text = entry.text || '';
    if (!matches(query, [title, text].concat(item.operations || []).join(' '))) return '';
    var badge = entry.badge ? '<span class="nt-status experimental">' + escapeHtml(entry.badge) + '</span>' : '';
    return '<article class="nt-card"><header>' + badge + '</header><div><h3>' + escapeHtml(title) + '</h3><p>' + escapeHtml(text) + '</p></div><footer><a class="ai-btn" href="' + escapeHtml(href) + '">' + escapeHtml(item.button || 'Open') + '</a></footer></article>';
  }
  function promptCard(entry, query) {
    if (!matches(query, entry.name + ' ' + entry.text)) return '';
    return '<a class="nt-link" href="' + escapeHtml(entry.href) + '"><strong>' + escapeHtml(entry.name) + '</strong><span>' + escapeHtml(entry.text) + '</span></a>';
  }
  function roadmapCard(item, query) {
    if (!matches(query, cardSearchText(item))) return '';
    return card(item);
  }
  function render() {
    var query = String(byId('ntSearch').value || '').trim().toLowerCase();
    var listed = {};
    LAYOUT.forEach(function (section) {
      (section.items || []).forEach(function (entry) { listed[entry.id] = true; });
    });
    var html = '';
    LAYOUT.forEach(function (section) {
      var body = '';
      if (section.promptBuilders) {
        body = section.promptBuilders.map(function (entry) { return promptCard(entry, query); }).join('');
        if (body) body = '<div class="nt-links">' + body + '</div>';
      } else if (section.roadmap) {
        var experimental = state.catalog.capabilities.filter(function (item) {
          return item.status === 'experimental' && !listed[item.id] && !HIDDEN_IDS[item.id];
        });
        var planned = state.catalog.parityRoadmap.map(function (item) {
          return Object.assign({ operations: [], formats: [] }, item);
        });
        body = experimental.concat(planned).map(function (item) { return roadmapCard(item, query); }).join('');
        if (body) body = '<div class="nt-grid">' + body + '</div>';
      } else {
        body = section.items.map(function (entry) { return simpleCard(entry, query); }).join('');
        if (body) body = '<div class="nt-grid">' + body + '</div>';
      }
      if (!body) return;
      html += '<section class="nt-section"><h3 class="nt-section-title">' + escapeHtml(section.title) + '</h3><p class="nt-section-blurb">' + escapeHtml(section.blurb) + '</p>' + body + '</section>';
    });
    byId('ntGrid').innerHTML = html || '<div class="nt-empty">No tools match that search.</div>';
  }
  async function loadCatalog() {
    if (api()) return api().getCatalog();
    var response = await fetch('data/not-tribute-2k26.json');
    return response.json();
  }
  document.addEventListener('DOMContentLoaded', async function () {
    try {
      // One mods folder owns everything, so the editor layer reuses it instead of asking
      // for a project or workspace folder.
      try {
        if (window.WWE2K26Desktop && window.WWE2K26Desktop.mods) {
          var modsState = (await window.WWE2K26Desktop.mods.state()).state;
          if (modsState && modsState.configured && modsState.workspaceRoot) state.workspaceRoot = modsState.workspaceRoot;
        }
      } catch (_ignored) {
        // The page still works without the desktop bridge.
      }
      state.catalog = await loadCatalog(); state.items = allItems(state.catalog);
      var layout = state.catalog.modsGoHere;
      byId('ntTree').innerHTML = [layout.payloadRoot].concat(layout.supportFolders || []).map(function (x) { return '<li>' + escapeHtml(x) + '/</li>'; }).join('') + (layout.starterFiles || []).map(function (x) { return '<li>' + escapeHtml(x) + '</li>'; }).join('');
      byId('ntSearch').addEventListener('input', render);
      byId('ntShowTree').addEventListener('click', function () { byId('ntTreePanel').hidden = !byId('ntTreePanel').hidden; });
      byId('ntCreate').addEventListener('click', async function () {
        if (!api()) return setMessage('Open this page in the AuroraForge desktop app to use your mods folder.', true);
        var mods = window.WWE2K26Desktop && window.WWE2K26Desktop.mods;
        if (!mods) return setMessage('Open this page in the AuroraForge desktop app to use your mods folder.', true);
        try {
          var modsState = (await mods.state()).state;
          if (!modsState.configured || !modsState.exists) {
            return setMessage('Choose your mods folder in Setup first. Everything happens there, so there is no project to create.', true);
          }
          await mods.openFolder();
          setMessage('Your mods folder: ' + modsState.modsGoHere + '. Put mod files in it using the same folder names the game uses, then bake it in CAK Foundry.');
        } catch (error) {
          setMessage('Could not open your mods folder: ' + error.message, true);
        }
      });
      byId('ntAnalyzePackage').addEventListener('click', async function () {
        if (!api()) return setMessage('Open this page in the AuroraForge desktop app to analyze a package.', true);
        try {
          var result = await api().analyzeReferencePackage();
          if (!result || result.canceled) return;
          var analysis = result.analysis;
          state.packageRoot = analysis.packageRoot;
          byId('ntPackageAnalysis').hidden = false;
          byId('ntPackageAnalysis').textContent = [
            'Package: ' + analysis.packageRoot,
            'Files: ' + analysis.totals.files,
            'Compatible payload files: ' + analysis.totals.payload,
            'Audio PCKs: ' + analysis.totals.audioPackages,
            'Prebuilt archives (reference only): ' + analysis.totals.archives,
            'Runtime plugins/executables (excluded): ' + analysis.totals.runtimePlugins,
            'Scripts/source tools (reference only): ' + analysis.totals.sourceTools,
            'Compatible editor/profile artifacts: ' + analysis.totals.supportArtifacts,
            'Blocked entitlement files: ' + analysis.totals.blocked
            ,'Duplicate payload paths (must resolve first): ' + analysis.totals.duplicatePayloadPaths
            ,'Animation CLIPS/ADEFS pairs: ' + analysis.animation.completePairs
            ,'Animation dependency warnings: ' + analysis.animation.warnings
            ,'Motion IDs in payload: ' + analysis.animation.motionIds.length
          ].concat(registrationLines(analysis.registration)).concat(cutsceneLines(analysis.cutscene)).concat(runtimeLines(analysis.runtime)).join('\n');
          setMessage('Package analysis complete. To import files, use Setup > Imports.');
        } catch (error) { setMessage('Package analysis failed: ' + error.message, true); }
      });
      render();
    } catch (error) { setMessage('Could not load the editor catalog: ' + error.message, true); }
  });
})();
