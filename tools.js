// tools.js — Tools tab controller
//
// Structure:
//   1. Navigation machinery (Menu / Settings / Results / Reset + button highlighting)
//   2. Tool registry (each tool supplies its own settings + results renderers)
//   3. Individual tool implementations (Cross Section lives here for now)

(function () {
  'use strict';

  // ---------- Shared state ----------
  window.currentToolsView = 'menu';
  window.activeTool = null;          // id of the currently chosen tool, or null

  // ---------- Tool registry ----------
  // Each tool can provide:
  //   settings()  → fills the Settings pane
  //   results()   → fills the Results pane
  //   reset()     → optional extra cleanup
  const tools = {
    'cross-section': {
      name: 'Cross Section',
      description: 'Plot split-spoon bottoms by elevation so borings can be compared and geology sketched.',
      settings: renderCrossSectionSettings,
      results:  renderCrossSectionResults,
      reset:    resetCrossSection
    }
    // Future tools go here:
    // 'fieldwork': { name: '...', settings: ..., results: ..., reset: ... },
    // 'create-kmz': { ... },
    // 'overlay-plans': { ... }
  };

  // ---------- NAVIGATION MACHINERY ----------

  window.showToolsMenu = function () {
    window.currentToolsView = 'menu';
    setToolsButtonActive('tool-list-btn');

    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;

    // Build menu items from the registry + the coming-soon placeholders
    let html = `
      <div style="padding:10px; font-size:13px;">
        <h3 style="margin:0 0 12px 0;">Menu</h3>
    `;

    // Real tools
    Object.keys(tools).forEach(id => {
      const t = tools[id];
      html += `
        <div class="tool-menu-item" data-tool="${id}" style="padding:8px 10px; margin-bottom:6px; background:#f5f4ea; border:1px solid #808080; border-radius:4px; cursor:pointer;">
          <strong>${t.name}</strong><br>
          <span style="color:#555; font-size:12px;">${t.description}</span>
        </div>
      `;
    });

    // Placeholders
    html += `
        <div class="tool-menu-item" style="padding:8px 10px; margin-bottom:6px; background:#eee; border:1px solid #ccc; border-radius:4px; color:#888;">
          <strong>Fieldwork Planning</strong> <em>(coming soon)</em>
        </div>
        <div class="tool-menu-item" style="padding:8px 10px; margin-bottom:6px; background:#eee; border:1px solid #ccc; border-radius:4px; color:#888;">
          <strong>Create .kmz</strong> <em>(coming soon)</em>
        </div>
        <div class="tool-menu-item" style="padding:8px 10px; margin-bottom:6px; background:#eee; border:1px solid #ccc; border-radius:4px; color:#888;">
          <strong>Overlay Plans</strong> <em>(coming soon)</em>
        </div>
        <p style="font-size:11px; color:#777; margin-top:16px;">
          Map Viewer is the geology powerhouse. Tools is where planning starts to turn into field work and sketches.
        </p>
      </div>
    `;

    sidebar.innerHTML = html;

    // Wire clicks for every real tool
    sidebar.querySelectorAll('[data-tool]').forEach(el => {
      el.onclick = () => {
        window.activeTool = el.dataset.tool;
        window.showToolsSettings();
      };
    });
  };

  window.showToolsSettings = function () {
    window.currentToolsView = 'settings';
    setToolsButtonActive('settings-btn');

    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;

    const tool = tools[window.activeTool];
    if (!tool) {
      sidebar.innerHTML = `
        <div style="padding:10px; font-size:13px;">
          <h3 style="margin:0 0 10px 0;">Settings</h3>
          <p style="color:#555;">Select a tool from the Menu first.</p>
        </div>
      `;
      return;
    }

    // Hand off to the tool’s own settings renderer
    tool.settings(sidebar);
  };

  window.showToolsResults = function () {
    window.currentToolsView = 'results';
    setToolsButtonActive('results-btn');

    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;

    const tool = tools[window.activeTool];
    if (!tool) {
      sidebar.innerHTML = `
        <div style="padding:10px; font-size:13px;">
          <h3 style="margin:0 0 10px 0;">Results</h3>
          <p style="color:#555;">Select a tool from the Menu first.</p>
        </div>
      `;
      return;
    }

    tool.results(sidebar);
  };

  window.showToolsReset = function () {
    const tool = tools[window.activeTool];
    if (tool && typeof tool.reset === 'function') {
      tool.reset();
    }
    window.activeTool = null;
    window.csSelecting = false;
    window.showToolsMenu();
  };

  function setToolsButtonActive(id) {
    document.querySelectorAll('.tool-group[data-mode="tools"] .tool').forEach(btn => {
      btn.classList.remove('active');
    });
    const el = document.getElementById(id);
    if (el) el.classList.add('active');
  }

  // Compatibility with older calls from map_tools.html
  window.initCrossSectionTool = window.showToolsMenu;

  // ---------- CROSS SECTION TOOL ----------
  // Everything specific to this tool lives below.
  // Other tools will get their own similar blocks later.

  window.csTool = window.csTool || {
    borings: [],
    selecting: false,
    hScale: 20,
    vScale: 5,
    mode: 'station',
    startingStation: 0
  };

  function renderCrossSectionSettings(sidebar) {
    sidebar.innerHTML = `
      <div style="padding:10px; font-size:13px;">
        <h3 style="margin:0 0 10px 0;">Cross Section — Settings</h3>
        <p style="color:#555; font-size:12px; margin-bottom:10px;">
          Add a .kmz of borings, set scales and stationing, then select points on the map.
        </p>

        <div style="margin-bottom:10px;">
          <button id="cs-add-kmz" style="width:100%; padding:6px;">Add .kmz</button>
          <input type="file" id="cs-kmz-file" accept=".kmz,.kml" style="display:none;">
        </div>

        <div style="margin-bottom:8px;">
          <label>Mode:</label>
          <select id="cs-mode" style="margin-left:6px;">
            <option value="station">Stationing (engineering)</option>
            <option value="straight">Straight-line distance</option>
          </select>
        </div>

        <div style="display:flex; gap:10px; margin-bottom:10px; flex-wrap:wrap;">
          <div>Horiz 1" = <input id="cs-hscale" type="number" value="${window.csTool.hScale}" min="1" style="width:50px;"> ft</div>
          <div>Vert 1" = <input id="cs-vscale" type="number" value="${window.csTool.vScale}" min="1" style="width:50px;"> ft</div>
          <div>Start sta <input id="cs-start-sta" type="number" value="${window.csTool.startingStation}" style="width:70px;"></div>
        </div>

        <div style="margin-bottom:8px;">
          <button id="cs-select-mode">Click borings on map to add</button>
          <button id="cs-clear" style="margin-left:6px;">Clear selection</button>
        </div>

        <div id="cs-boring-list" style="border:1px solid #999; background:#fff; min-height:60px; max-height:180px; overflow:auto; margin-bottom:8px; padding:4px; font-size:12px;">
          <em style="color:#888;">No borings selected.</em>
        </div>

        <p style="font-size:11px; color:#777;">
          After selecting borings, use Results for the plot and export.
        </p>
      </div>
    `;

    // Wire controls
    const addBtn = document.getElementById('cs-add-kmz');
    const fileInput = document.getElementById('cs-kmz-file');
    if (addBtn && fileInput) {
      addBtn.onclick = () => fileInput.click();
      fileInput.onchange = (e) => {
        const file = e.target.files[0];
        if (file && typeof window.loadKMZ === 'function') window.loadKMZ(file);
        e.target.value = '';
      };
    }

    const modeSel = document.getElementById('cs-mode');
    if (modeSel) modeSel.onchange = e => window.csTool.mode = e.target.value;

    const hInput = document.getElementById('cs-hscale');
    if (hInput) hInput.onchange = e => window.csTool.hScale = +e.target.value || 20;

    const vInput = document.getElementById('cs-vscale');
    if (vInput) vInput.onchange = e => window.csTool.vScale = +e.target.value || 5;

    const staInput = document.getElementById('cs-start-sta');
    if (staInput) staInput.onchange = e => window.csTool.startingStation = +e.target.value || 0;

    const selectBtn = document.getElementById('cs-select-mode');
    if (selectBtn) {
      selectBtn.onclick = () => {
        window.csSelecting = !window.csSelecting;
        selectBtn.textContent = window.csSelecting
          ? 'Selecting… (click markers)'
          : 'Click borings on map to add';
      };
    }

    const clearBtn = document.getElementById('cs-clear');
    if (clearBtn) {
      clearBtn.onclick = () => {
        window.csTool.borings = [];
        window.csSelecting = false;
        const list = document.getElementById('cs-boring-list');
        if (list) list.innerHTML = '<em style="color:#888;">No borings selected.</em>';
        if (selectBtn) selectBtn.textContent = 'Click borings on map to add';
      };
    }
  }

  function renderCrossSectionResults(sidebar) {
    sidebar.innerHTML = `
      <div style="padding:10px; font-size:13px;">
        <h3 style="margin:0 0 10px 0;">Cross Section — Results</h3>
        <p style="color:#555;">Summary, CSV export, and 11×17 plot will appear here once borings are selected.</p>
        <button id="cs-export-csv" style="margin-top:8px;">Export CSV</button>
        <div id="cs-plot-preview" style="margin-top:12px; border:1px solid #ccc; min-height:100px; background:#f8f8f8; padding:8px; color:#666; font-size:12px;">
          Profile preview placeholder
        </div>
      </div>
    `;
    // Export button wiring will go here later
  }

  function resetCrossSection() {
    window.csTool.borings = [];
    window.csTool.selecting = false;
    window.csSelecting = false;
  }

})();