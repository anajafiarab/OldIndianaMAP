// tools.js — Tools tab controller
//
// Structure:
//   1. Navigation machinery (Menu / Settings / Results / Reset + button highlighting)
//   2. Tool registry (each tool supplies its own settings + results renderers)
//   3. Individual tool implementations (Cross Section lives here for now)
//
// Design goals:
//   - Navigation stays generic so new tools can be added without touching it
//   - All tool-specific state lives on the tool’s own object (csTool, etc.)
//   - Settings writes state; Results only reads it
//   - Menu shows a check mark on the currently active tool

(function () {
  'use strict';

  // ---------- Shared state ----------
  window.currentToolsView = 'menu';   // which pane is showing
  window.activeTool = null;           // id of the chosen tool, or null
  window.csSelecting = false;

  // ---------- Tool registry ----------
  // Each real tool provides:
  //   name, description
  //   settings(sidebar)  → fills the Settings pane
  //   results(sidebar)   → fills the Results pane
  //   reset()            → optional extra cleanup
  const tools = {
    'cross-section': {
      name: 'Cross Section',
      description: 'Upload .kmz of borings, select points on the map, and plot split spoons plus lab classifications.',
      settings: renderCrossSectionSettings,
      results:  renderCrossSectionResults,
      reset:    resetCrossSection
    },
        'seismic': {
      name: 'Seismic Response',
      description: 'Location and site class for seismic design values.',
      settings: renderSeismicSettings,
      results:  renderSeismicResults,
      reset:    resetSeismic
    },
    'create-kmz': {
  name: 'Create .kmz',
  description: 'Build points and lines on the map, then export a .kmz. Cross Section can select the points immediately.',
  settings: renderCreateKmzSettings,
  results:  renderCreateKmzResults,
  reset:    resetCreateKmz
},
    'soil-profile': {
      name: 'Soil Map Profile (beta)',
      description: 'Place published SSURGO typical horizons on an elevation section. Not a site investigation.',
      settings: renderSoilSettings,
      results: renderSoilResults,
      reset: resetSoilProfile
    }
    // Future tools are added here:
    // 'fieldwork': { name: '...', description: '...', settings: ..., results: ..., reset: ... },
    // 'create-kmz': { ... },
    // 'overlay-plans': { ... }
  };

  // ---------- NAVIGATION MACHINERY ----------

  // Build and show the Menu. Called on Tools-tab entry and after Reset.
  window.showToolsMenu = function () {
    window.currentToolsView = 'menu';
    setToolsButtonActive('tool-list-btn');

    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;

    let html = `
      <div style="padding:10px; font-size:13px;">
        <h3 style="margin:0 0 12px 0;">Menu</h3>
    `;

    // Real tools from the registry
    Object.keys(tools).forEach(id => {
      const t = tools[id];
      const isActive = (window.activeTool === id);
      const check = isActive ? ' ✓' : '';
      const bg = isActive ? '#e8f0e8' : '#f5f4ea';
      html += `
        <div class="tool-menu-item" data-tool="${id}" style="padding:8px 10px; margin-bottom:6px; background:${bg}; border:1px solid #808080; border-radius:4px; cursor:pointer;">
          <strong>${t.name}${check}</strong><br>
          <span style="color:#555; font-size:12px;">${t.description}</span>
        </div>
      `;
    });

    // Static placeholders until they become real registry entries
    html += `


        <div class="tool-menu-item" style="padding:8px 10px; margin-bottom:6px; background:#eee; border:1px solid #ccc; border-radius:4px; color:#888;">
          <strong>Overlay Plans</strong> <em>(coming soon)</em>
        </div>
          <div class="tool-menu-item" style="padding:8px 10px; margin-bottom:6px; background:#eee; border:1px solid #ccc; border-radius:4px; color:#888;">
          <strong>Field Planning Tool</strong> <em>(coming soon)</em>
        </div>
        <p style="font-size:11px; color:#777; margin-top:16px;">
          Bottom note goes here.
        </p>
      </div>
    `;

    sidebar.innerHTML = html;

    // Clicking any real tool sets it active and opens Settings
    sidebar.querySelectorAll('[data-tool]').forEach(el => {
el.onclick = () => {
  if (window.activeTool === 'create-kmz' && el.dataset.tool !== 'create-kmz') {
    pauseKmzPlacing();
  }
  if (window.activeTool === 'soil-profile' && el.dataset.tool !== 'soil-profile') {
    stopSoilSelecting();
  }
  window.activeTool = el.dataset.tool;
  window.showToolsSettings();
};
    });
  };

  // Settings pane — hands off to the active tool’s settings renderer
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

    tool.settings(sidebar);
  };

  // Results pane — hands off to the active tool’s results renderer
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

  // Reset — let the active tool clean up, then return to Menu
  window.showToolsReset = function () {
    const tool = tools[window.activeTool];
    if (tool && typeof tool.reset === 'function') {
      tool.reset();
    }
    window.activeTool = null;
    window.csSelecting = false;
    window.showToolsMenu();
  };

  // Highlight the correct toolbar button under the Tools tab
  function setToolsButtonActive(id) {
    document.querySelectorAll('.tool-group[data-mode="tools"] .tool').forEach(btn => {
      btn.classList.remove('active');
    });
    const el = document.getElementById(id);
    if (el) el.classList.add('active');
  }

  // Older map_tools.html code may still call this; point it at the Menu
  window.initCrossSectionTool = window.showToolsMenu;

  // ---------- CROSS SECTION TOOL ----------
  // All state and rendering for this tool lives below.
  // Settings writes into csTool; Results only reads it.

  window.csTool = window.csTool || {
    borings: [],            // ordered list of selected borings
    selecting: false,
    hScale: 20,             // 1" = X ft horizontal
    vScale: 5,              // 1" = X ft vertical
    mode: 'straight',        // 'station' or 'straight'
    startingStation: 0,            // numeric feet (used for straight-line and calculations)
    startingStationText: '1+00',   // display text for stationing mode
    kmzName: '',             // optional label for the KMZ source
    demSpacing: 10,          // ft, straight-line DEM sampling
    groundProfile: null,     // [{x, elev}] once built
    labRows: null,            // entry grid, strings, always one blank row at the end
    labClasses: [],          // complete rows: {boring, depth, lab, classification}
    labClassSkipped: 0,
    lithology: [],           // imported gINT layers: {boring, top, bottom, texture, aashto, lab}
    lithologyFile: '',
    spt: [],                 // {boring, depth, label} depth is the bottom of the drive
    sptFile: '',
    qp: [],                  // pocket pen, at the recorded depth
    wc: [],
    atterberg: [],           // label is PL-LL
    qu: [],                  // unconfined strength
    plots: {},               // which loaded series are drawn
    gintFile: ''
  };
  if (!Array.isArray(window.csTool.labClasses)) window.csTool.labClasses = [];
  if (!Array.isArray(window.csTool.lithology)) window.csTool.lithology = [];
  if (!Array.isArray(window.csTool.spt)) window.csTool.spt = [];
  if (!Array.isArray(window.csTool.qp)) window.csTool.qp = [];
  if (!Array.isArray(window.csTool.wc)) window.csTool.wc = [];
  if (!Array.isArray(window.csTool.atterberg)) window.csTool.atterberg = [];
  if (!Array.isArray(window.csTool.qu)) window.csTool.qu = [];
  if (!window.csTool.plots) window.csTool.plots = {};
let boundMarkers = [];   // tracks which markers we attached click handlers to
let selectionLine = null;   // the polyline that connects selected borings

  function renderCrossSectionSettings(sidebar) {
    const cs = window.csTool;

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
            <option value="station" ${cs.mode === 'station' ? 'selected' : ''}>Stationing</option>
            <option value="straight" ${cs.mode === 'straight' ? 'selected' : ''}>Straight-line distance</option>
          </select>
        </div>

        <div style="display:flex; gap:10px; margin-bottom:10px; flex-wrap:wrap;">
          <div>Horiz 1" = <input id="cs-hscale" type="number" value="${cs.hScale}" min="1" style="width:50px;"> ft</div>
          <div>Vert 1" = <input id="cs-vscale" type="number" value="${cs.vScale}" min="1" style="width:50px;"> ft</div>
          ${cs.mode === 'straight' ? `
            <div>DEM spacing
              <input id="cs-dem-spacing" type="number" min="1" max="50" value="${cs.demSpacing}" style="width:50px;"> ft
            </div>
          ` : ''}
          <div>Start Sta.
  <input id="cs-start-sta" type="text"
         value="${cs.mode === 'station' ? (cs.startingStationText || '1+00') : (cs.startingStation || 0)}"
         style="width:70px;">
</div>
        </div>

        <div style="margin-bottom:8px;">
          <button id="cs-select-mode">${window.csSelecting ? 'Selecting… (click markers)' : 'Click borings on map to add'}</button>
          <button id="cs-clear" style="margin-left:6px;">Clear selection</button>
        </div>
        <div id="cs-status" style="font-size:12px; color:#333; min-height:18px; margin-bottom:6px;"></div>
        <div id="cs-boring-list" style="border:1px solid #999; background:#fff; min-height:60px; max-height:180px; overflow:auto; margin-bottom:8px; padding:4px; font-size:12px;">
          ${renderBoringListHTML()}
        </div>

        <div style="margin-top:8px; font-size:12px;">Soil profile</div>
        <div style="font-size:10px; color:#666; margin:0 0 4px 0;">gINT workbook, the blank template, or a CSV with the Custom columns.</div>
        <div style="margin-bottom:4px;">
          <button id="cs-import-gint" type="button">Import</button>
          <button id="cs-blank-sheet" type="button" style="margin-left:6px;">Blank template</button>
          <button id="cs-clear-gint" type="button" style="margin-left:6px;">Clear import</button>
          <input type="file" id="cs-gint-file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" style="display:none;">
        </div>
        <div id="cs-gint-status" style="font-size:10px; color:#555; min-height:14px; margin-bottom:2px;"></div>
        <div id="cs-gint-options" style="font-size:11px; margin-bottom:4px;"></div>
        <div id="cs-class-grid" style="max-height:210px; overflow:auto; border:1px solid #bbb; background:#fff; padding:3px 4px;"></div>
        <div id="cs-class-status" style="font-size:10px; color:#555; min-height:14px; margin-top:3px;"></div>

        <p style="font-size:11px; color:#777;">
          After selecting borings, use Results for the plot and export.
        </p>
      </div>
    `;

    // Wire controls — they write into csTool
    const spacingInput = document.getElementById('cs-dem-spacing');
if (spacingInput) spacingInput.onchange = e => {
  cs.demSpacing = Math.max(1, Math.min(50, +e.target.value || 10));
  cs.groundProfile = null;
};
    const addBtn = document.getElementById('cs-add-kmz');
    const fileInput = document.getElementById('cs-kmz-file');
    if (addBtn && fileInput) {
      addBtn.onclick = () => fileInput.click();
fileInput.onchange = (e) => {
  const file = e.target.files[0];
  if (file && typeof window.loadKMZ === 'function') {
    window.loadKMZ(file);
    // remember the name (strip extension)
    window.csTool.kmzName = file.name.replace(/\.(kmz|kml)$/i, '');
    const status = document.getElementById('cs-status');
    if (status) status.textContent = 'Loaded ' + window.csTool.kmzName;
  }
  e.target.value = '';
};
    }

const modeSel = document.getElementById('cs-mode');
if (modeSel) modeSel.onchange = e => {
  cs.mode = e.target.value;
  cs.groundProfile = null;
  renderCrossSectionSettings(sidebar);   // rebuild so DEM spacing appears/disappears
};

const hInput = document.getElementById('cs-hscale');
if (hInput) hInput.onchange = e => {
  cs.hScale = +e.target.value || 20;
  refreshPlotIfVisible();
};

const vInput = document.getElementById('cs-vscale');
if (vInput) vInput.onchange = e => {
  cs.vScale = +e.target.value || 5;
  refreshPlotIfVisible();
};

const staInput = document.getElementById('cs-start-sta');
if (staInput) staInput.onchange = e => {
  const val = e.target.value.trim();
  if (cs.mode === 'station') {
    cs.startingStationText = val || '1+00';
    // optional: also keep a numeric version
    const parts = (cs.startingStationText || '').split('+');
    const sta = (parseFloat(parts[0]) || 0) * 100 + (parseFloat(parts[1]) || 0);
    cs.startingStation = sta;
  } else {
    cs.startingStation = parseFloat(val) || 0;
  }
};

const selectBtn = document.getElementById('cs-select-mode');
if (selectBtn) {
  selectBtn.onclick = () => {
    window.csSelecting = !window.csSelecting;
    if (window.csSelecting) {
      selectBtn.textContent = 'Selecting… click markers';
      bindKMZMarkers();          // attach handlers to the KMZ points
    } else {
      selectBtn.textContent = 'Start selecting borings';
      unbindKMZMarkers();
      const status = document.getElementById('cs-status');
      if (status) status.textContent = 'Selection paused.';
    }
  };
}

const clearBtn = document.getElementById('cs-clear');
if (clearBtn) {
  clearBtn.onclick = () => {
    window.csTool.borings = [];
    window.csSelecting = false;
    unbindKMZMarkers();
    if (selectBtn) selectBtn.textContent = 'Start selecting borings';
    const list = document.getElementById('cs-boring-list');
    if (list) list.innerHTML = renderBoringListHTML();
    const status = document.getElementById('cs-status');
    if (status) status.textContent = 'List cleared.';
    updateSelectionLine()
    updateClassStatus();
  };
}
 wireBoringEditors();
  paintLabGrid();
  const gintBtn = document.getElementById('cs-import-gint');
  const gintFile = document.getElementById('cs-gint-file');
  const gintClear = document.getElementById('cs-clear-gint');
  if (gintBtn && gintFile) {
    gintBtn.onclick = () => gintFile.click();
    gintFile.onchange = (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (file) importGintFile(file);
    };
  }
  if (gintClear) gintClear.onclick = clearGintImport;
  const blankBtn = document.getElementById('cs-blank-sheet');
  if (blankBtn) blankBtn.onclick = downloadBlankTemplate;
  paintGintOptions();
  updateGintStatus();
  }

function renderBoringListHTML() {
  const borings = window.csTool.borings;
  if (!borings.length) return '<em style="color:#888;">No borings selected.</em>';

  const showStation = window.csTool.mode === 'station';

  return borings.map((b, i) => `
    <div class="cs-boring-row">
      <strong>${i + 1}. ${b.name}</strong><br>
      ${showStation ? `
        Station
        <input type="text" data-idx="${i}" data-field="station" value="${b.station || ''}" class="cs-edit" style="width:70px;" placeholder="1010+55"><br>
      ` : ''}
      Elev
      <input type="number" data-idx="${i}" data-field="groundElev" value="${b.groundElev ?? ''}" step="0.1" class="cs-edit" placeholder="DEM"> ft<br>
      Depth
      <input type="number" data-idx="${i}" data-field="totalDepth" value="${b.totalDepth}" step="0.5" class="cs-edit"> ft<br>
      Interval 1
      <input type="number" data-idx="${i}" data-field="int1Size" value="${b.int1Size}" step="0.5" class="cs-edit"> ft
      to
      <input type="number" data-idx="${i}" data-field="int1To" value="${b.int1To}" step="0.5" class="cs-edit"> ft<br>
      Interval 2
      <input type="number" data-idx="${i}" data-field="int2Size" value="${b.int2Size}" step="0.5" class="cs-edit"> ft<br>
      <span style="color:#555;">SS: ${(b.ssBottoms || []).join(', ') || '—'}</span>
    </div>
  `).join('');
}

// Boring designation is the leading id: letters, optional hyphen, number,
// optional single offset letter. Anything after that is ignored.
// TB-1/PC-1 and TB-1@20 ft are both TB-1. TB-10 is not TB-1. TB-1A stays TB-1A.
function normBoringName(s) {
  let t = String(s || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  const m = t.match(/^([A-Za-z]{1,12})[\s-]?(\d{1,4})([A-Za-z])?/i);
  if (!m) return t.toUpperCase();
  const num = String(parseInt(m[2], 10));
  return (m[1] + '-' + num + (m[3] || '')).toUpperCase();
}

const LAB_FIELDS = ['boring', 'depth', 'lab', 'classification'];

function refreshPlotIfVisible() {
  if (document.getElementById('cs-canvas')) drawCrossSection();
}

function blankLabRow() {
  return { boring: '', depth: '', lab: '', classification: '' };
}

function labRowHasText(r) {
  if (!r) return false;
  return LAB_FIELDS.some(k => String(r[k] || '').trim() !== '');
}

function ensureLabRows() {
  const cs = window.csTool;
  if (!Array.isArray(cs.labRows)) {
    const seed = [];
    if (cs.labClassText && String(cs.labClassText).trim() && typeof parseLabClasses === 'function') {
      parseLabClasses(cs.labClassText).rows.forEach(r => {
        seed.push({
          boring: r.boring || '',
          depth: r.depth == null ? '' : String(r.depth),
          lab: r.lab || '',
          classification: r.classification || ''
        });
      });
    } else if (Array.isArray(cs.labClasses)) {
      cs.labClasses.forEach(r => {
        seed.push({
          boring: r.boring || '',
          depth: r.depth == null ? '' : String(r.depth),
          lab: r.lab || '',
          classification: r.classification || ''
        });
      });
    }
    cs.labRows = seed;
  }
  if (!cs.labRows.length) {
    for (let i = 0; i < 8; i++) cs.labRows.push(blankLabRow());
  } else if (labRowHasText(cs.labRows[cs.labRows.length - 1])) {
    cs.labRows.push(blankLabRow());
  }
}

function commitLabRows() {
  const cs = window.csTool;
  const rows = [];
  (cs.labRows || []).forEach(r => {
    const boring = String(r.boring || '').trim();
    const depth = parseFloat(r.depth);
    if (!boring || !isFinite(depth)) return;
    rows.push({
      boring: boring,
      depth: depth,
      lab: String(r.lab || '').trim(),
      classification: String(r.classification || '').trim()
    });
  });
  cs.labClasses = rows;
}

function csEscapeHtml(s) {
  return String(s)
    .replace(/&/g, '&' + 'amp;')
    .replace(/</g, '&' + 'lt;')
    .replace(/>/g, '&' + 'gt;')
    .replace(/"/g, '&' + 'quot;');
}

function renderLabGridHTML() {
  const rows = window.csTool.labRows || [];
  const example = ['TB-1', '8.5', '43504', 'A-6 (8) Clay Loam'];
  let html = '<div style="display:grid;grid-template-columns:68px 42px 62px minmax(110px,1fr);gap:2px 3px;align-items:center;min-width:300px;">';
  example.forEach(ex => {
    html += '<div style="position:sticky;top:0;background:#fff;color:#9a9a9a;font:10px Tahoma,sans-serif;padding:1px 2px 2px;white-space:nowrap;overflow:hidden;border-bottom:1px solid #e4e4e4;">' + csEscapeHtml(ex) + '</div>';
  });
  rows.forEach((r, i) => {
    LAB_FIELDS.forEach(k => {
      html += '<input class="cs-lab" spellcheck="false" autocomplete="off" data-row="' + i + '" data-field="' + k + '" value="' + csEscapeHtml(r[k] == null ? '' : r[k]) + '" style="width:100%;box-sizing:border-box;font:11px Tahoma,sans-serif;padding:1px 3px;border:1px solid #ccc;">';
    });
  });
  html += '</div>';
  return html;
}

function focusLabCell(row, field, caret) {
  const el = document.querySelector('#cs-class-grid .cs-lab[data-row="' + row + '"][data-field="' + field + '"]');
  if (!el) return;
  el.focus();
  const n = caret == null ? el.value.length : Math.max(0, Math.min(caret, el.value.length));
  try { el.setSelectionRange(n, n); } catch (err) { /* number inputs have no caret */ }
  if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
}

function paintLabGrid(focusRow, focusField, caret) {
  ensureLabRows();
  const grid = document.getElementById('cs-class-grid');
  if (!grid) return;
  grid.innerHTML = renderLabGridHTML();
  wireLabInputs();
  if (focusRow != null) focusLabCell(focusRow, focusField, caret);
  updateClassStatus();
}

function wireLabInputs() {
  document.querySelectorAll('#cs-class-grid .cs-lab').forEach(input => {
    input.oninput = () => {
      const row = +input.dataset.row;
      const field = input.dataset.field;
      const rec = window.csTool.labRows[row];
      if (!rec) return;
      rec[field] = input.value;
      const rows = window.csTool.labRows;
      const grew = row === rows.length - 1 && labRowHasText(rec);
      if (grew) rows.push(blankLabRow());
      commitLabRows();
      updateClassStatus();
      refreshPlotIfVisible();
      if (grew) paintLabGrid(row, field, input.selectionStart);
    };
    input.onkeydown = (e) => {
      if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const row = +input.dataset.row;
      const field = input.dataset.field;
      const dir = e.key === 'ArrowUp' ? -1 : 1;
      const next = row + dir;
      const rows = window.csTool.labRows;
      if (next < 0) return;
      if (next >= rows.length) {
        if (!labRowHasText(rows[rows.length - 1])) return;
        rows.push(blankLabRow());
        paintLabGrid(next, field, 0);
        return;
      }
      focusLabCell(next, field, 10000);
    };
    input.onpaste = (e) => {
      const text = e.clipboardData ? e.clipboardData.getData('text') : '';
      if (!text || (text.indexOf('\n') === -1 && text.indexOf('\r') === -1 && text.indexOf('\t') === -1)) return;
      e.preventDefault();
      pasteLabBlock(+input.dataset.row, input.dataset.field, text);
    };
  });
}

function pasteLabBlock(startRow, startField, text) {
  const lines = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const startCol = LAB_FIELDS.indexOf(startField);
  const rows = window.csTool.labRows;
  lines.forEach((line, li) => {
    const cells = line.split('\t');
    const ri = startRow + li;
    while (rows.length <= ri) rows.push(blankLabRow());
    cells.forEach((cell, ci) => {
      const fi = startCol + ci;
      if (fi < 0 || fi >= LAB_FIELDS.length) return;
      rows[ri][LAB_FIELDS[fi]] = cell.trim();
    });
  });
  if (labRowHasText(rows[rows.length - 1])) rows.push(blankLabRow());
  commitLabRows();
  const last = Math.min(startRow + Math.max(lines.length, 1) - 1, rows.length - 1);
  paintLabGrid(last, startField, 10000);
  refreshPlotIfVisible();
}

function parseLabClasses(text) {
  const rows = [];
  let skipped = 0;
  let seenData = false;
  String(text || '').split(/\r?\n/).forEach(line => {
    const raw = line.trim();
    if (!raw || raw.startsWith('#') || raw.startsWith('//')) return;
    const useTab = raw.indexOf('\t') !== -1;
    const parts = (useTab ? raw.split('\t') : raw.split(',')).map(s => s.trim());
    if (!seenData) {
      const h0 = (parts[0] || '').toLowerCase();
      const h1 = (parts[1] || '').toLowerCase();
      if (/boring|hole|name/.test(h0) && /depth/.test(h1)) return;
    }
    seenData = true;
    const boring = parts[0] || '';
    const depth = parseFloat(parts[1]);
    if (!boring || !isFinite(depth)) {
      skipped++;
      return;
    }
    rows.push({
      boring: boring,
      depth: depth,
      lab: parts[2] || '',
      classification: parts.slice(3).join(useTab ? ' ' : ', ').trim()
    });
  });
  return { rows: rows, skipped: skipped };
}

function labsForBoring(b) {
  const key = normBoringName(b && b.name);
  if (!key) return [];
  return (window.csTool.labClasses || []).filter(r =>
    normBoringName(r.boring) === key && isFinite(r.depth)
  );
}

function labLabel(r) {
  return [r.lab, r.classification].filter(Boolean).join(' ');
}

// Description over the lab number. One line each, so bunched borings stay narrow.
function labStackLines(r) {
  const lines = [];
  if (r && r.classification) lines.push(String(r.classification));
  if (r && r.lab) lines.push(String(r.lab));
  return lines;
}

// Nudge stacks that would land on top of each other. Dots stay at true depth.
function placeLabLabels(items, lineH) {
  const sorted = items.slice().sort((a, b) => a.py - b.py);
  let lastBottom = -1e9;
  return sorted.map(it => {
    const h = Math.max(lineH, it.lines.length * lineH);
    let top = it.py - h / 2;
    if (top < lastBottom + 1) top = lastBottom + 1;
    lastBottom = top + h;
    return { py: it.py, lines: it.lines, top: top, h: h };
  });
}

// Sheets advance by the plotted width, not the paper width.
// The old step included the margins, so a boring could fall past the right
// match of one sheet and short of the left match of the next.
function crossSectionFrames() {
  const cs = window.csTool;
  computeXPositions();
  const hScale = cs.hScale || 20;
  const xs = cs.borings.map(b => b.x).filter(v => isFinite(v));
  let dataMin = Math.min.apply(null, xs);
  const maxX = Math.max.apply(null, xs);
  if (cs.mode === 'station') {
    const origin = stationToFeet(cs.startingStationText || '0+00');
    if (origin < dataMin) dataMin = origin;
  }
  let minX = dataMin;
  const leftmost = cs.borings.filter(b => isFinite(b.x) && b.x <= dataMin + 0.51);
  let longest = 0;
  leftmost.forEach(b => {
    profileItems(b).labels.forEach(it => {
      it.lines.forEach(line => {
        if (line.length > longest) longest = line.length;
      });
    });
  });
  if (longest) {
    const inches = Math.min(2.2, Math.max(0.9, longest * 10 * 0.58 / 96 + 0.4));
    minX = dataMin - inches * hScale;
  }
  const plotIn = (15.5 * 96 - 60 - 80) / 96;
  const plotFeet = plotIn * hScale;
  const sheets = [];
  let start = minX;
  do {
    sheets.push({ start: start, end: start + plotFeet, dataMin: dataMin });
    start += plotFeet;
  } while (start < maxX - 0.05);
  return { dataMin: dataMin, maxX: maxX, plotFeet: plotFeet, sheets: sheets };
}

function lithologyForBoring(b) {
  const key = normBoringName(b && b.name);
  if (!key) return [];
  return (window.csTool.lithology || []).filter(r =>
    normBoringName(r.boring) === key && isFinite(r.top) && isFinite(r.bottom)
  );
}

// Imported layers win for that boring, and only while Lithology is checked.
function profileItems(b) {
  const showLith = window.csTool.plots && window.csTool.plots.lithology;
  const layers = showLith ? lithologyForBoring(b) : [];
  if (layers.length) {
    const boundaries = [];
    const labels = [];
    layers.forEach(r => {
      [r.top, r.bottom].forEach(d => {
        if (isFinite(d) && !boundaries.some(x => Math.abs(x - d) < 0.04)) boundaries.push(d);
      });
      const lines = [];
      if (r.texture) lines.push(String(r.texture));
      if (r.aashto) lines.push(String(r.aashto));
      if (r.lab) lines.push(String(r.lab));
      if (lines.length) labels.push({ depth: (r.top + r.bottom) / 2, lines: lines });
    });
    return { boundaries: boundaries, dots: [], labels: labels };
  }
  const rows = labsForBoring(b);
  return {
    boundaries: [],
    dots: rows.map(r => r.depth).filter(d => isFinite(d)),
    labels: rows.map(r => ({ depth: r.depth, lines: labStackLines(r) })).filter(it => it.lines.length && isFinite(it.depth))
  };
}

function drawProfileMarks(ctx, px, yAt, prof) {
  ctx.save();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1;
  prof.boundaries.forEach(d => {
    const py = yAt(d);
    ctx.beginPath();
    ctx.moveTo(px - 9, py);
    ctx.lineTo(px + 9, py);
    ctx.stroke();
  });
  ctx.restore();
  prof.dots.forEach(d => {
    const py = yAt(d);
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#6a1b9a';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
  });
}

function drawProfileLabels(ctx, px, yAt, prof, lineH) {
  const placed = placeLabLabels(prof.labels.map(it => ({ py: yAt(it.depth), lines: it.lines })), lineH);
  ctx.font = '9px Tahoma';
  ctx.textAlign = 'right';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#fff';
  ctx.fillStyle = '#6a1b9a';
  placed.forEach(it => {
    const tx = px - 8;
    it.lines.forEach((line, li) => {
      const ty = it.top + (li + 0.85) * lineH;
      ctx.strokeText(line, tx, ty);
      ctx.fillText(line, tx, ty);
    });
    const mid = it.top + it.h / 2;
    if (Math.abs(mid - it.py) > 4) {
      ctx.save();
      ctx.strokeStyle = '#6a1b9a';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(px - 4, it.py);
      ctx.lineTo(tx, mid);
      ctx.stroke();
      ctx.restore();
    }
  });
}

function profileSvg(px, yAt, prof, lineH) {
  let body = '';
  prof.boundaries.forEach(d => {
    const py = yAt(d);
    body += `<line x1="${(px - 9).toFixed(1)}" y1="${py.toFixed(1)}" x2="${(px + 9).toFixed(1)}" y2="${py.toFixed(1)}" stroke="#222" stroke-width="1"/>`;
  });
  prof.dots.forEach(d => {
    const py = yAt(d);
    body += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.4" fill="#6a1b9a" stroke="#fff" stroke-width="1"/>`;
  });
  const placed = placeLabLabels(prof.labels.map(it => ({ py: yAt(it.depth), lines: it.lines })), lineH);
  placed.forEach(it => {
    const tx = px - 8;
    it.lines.forEach((line, li) => {
      const ty = it.top + (li + 0.85) * lineH;
      body += `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" font-family="Tahoma" font-size="10" text-anchor="end" fill="#6a1b9a" stroke="#fff" stroke-width="3" paint-order="stroke">${csEscapeXml(line)}</text>`;
    });
    const mid = it.top + it.h / 2;
    if (Math.abs(mid - it.py) > 4) {
      body += `<line x1="${(px - 4).toFixed(1)}" y1="${it.py.toFixed(1)}" x2="${tx.toFixed(1)}" y2="${mid.toFixed(1)}" stroke="#6a1b9a" stroke-width="0.7"/>`;
    }
  });
  return body;
}

function boringPlotDepth(b) {
  let d = parseFloat(b.totalDepth) || 0;
  labsForBoring(b).forEach(r => {
    if (r.depth > d) d = r.depth;
  });
  if (window.csTool.plots && window.csTool.plots.lithology) {
    lithologyForBoring(b).forEach(r => {
      if (r.bottom > d) d = r.bottom;
      if (r.top > d) d = r.top;
    });
  }
  plottedPointDepths(b).forEach(depth => {
    if (depth > d) d = depth;
  });
  return d;
}

function updateClassStatus() {
  const el = document.getElementById('cs-class-status');
  const cs = window.csTool;
  const rows = cs.labClasses || [];
  if (el) {
    if (!rows.length) {
      el.textContent = '';
    } else {
      const names = new Set((cs.borings || []).map(b => normBoringName(b.name)));
      const matched = rows.filter(r => names.has(normBoringName(r.boring))).length;
      el.textContent = rows.length + ' lab' + (rows.length === 1 ? '' : 's') + ' · ' + matched + ' on this section';
    }
  }
  updateLithStatus();
  updateSptStatus();
  updateGintStatus();
}

function updateLithStatus() {
  const el = document.getElementById('cs-lith-status');
  if (!el) return;
  const rows = window.csTool.lithology || [];
  if (!rows.length) {
    el.textContent = '';
    el.style.color = '#555';
    return;
  }
  const ids = {};
  rows.forEach(r => { ids[normBoringName(r.boring)] = 1; });
  const nBorings = Object.keys(ids).length;
  const selected = new Set((window.csTool.borings || []).map(b => normBoringName(b.name)));
  let hit = 0;
  Object.keys(ids).forEach(k => { if (selected.has(k)) hit++; });
  const file = window.csTool.lithologyFile ? window.csTool.lithologyFile + ' · ' : '';
  el.style.color = '#555';
  el.textContent = file + rows.length + ' layers · ' + nBorings + ' borings'
    + (selected.size ? ' · ' + hit + ' on this section' : '')
    + '. Typed rows used only where this file has no match.';
}

function csEscapeXml(s) {
  return String(s)
    .replace(/&/g, '&' + 'amp;')
    .replace(/</g, '&' + 'lt;')
    .replace(/>/g, '&' + 'gt;')
    .replace(/"/g, '&' + 'quot;');
}

function stationToFeet(text) {
  if (!text) return 0;
  const parts = String(text).split('+');
  const hundreds = parseFloat(parts[0]) || 0;
  const remainder = parseFloat(parts[1]) || 0;
  return hundreds * 100 + remainder;
}

function computeXPositions() {
  const cs = window.csTool;
  const borings = cs.borings;
  if (!borings.length) return;

  if (cs.mode === 'station') {
    borings.forEach(b => {
      b.x = stationToFeet(b.station || cs.startingStationText || '0+00');
    });
  } else {
    // straight-line cumulative distance
    let cum = parseFloat(cs.startingStation) || 0;
    borings.forEach((b, i) => {
      if (i === 0) {
        b.x = cum;
      } else {
        let dist = 0;
        const prev = borings[i - 1];
        if (window.turf && prev.latlng && b.latlng) {
          dist = turf.length(turf.lineString([
            [prev.latlng.lng, prev.latlng.lat],
            [b.latlng.lng, b.latlng.lat]
          ]), { units: 'feet' });
        } else if (window.map && prev.latlng && b.latlng) {
          dist = window.map.distance(prev.latlng, b.latlng) * 3.28084;
        }
        cum += dist;
        b.x = Math.round(cum);
      }
    });
  }
}

function computeGlobalYRange() {
  const elevs = [];
  window.csTool.borings.forEach(b => {
    if (b.groundElev != null) {
      elevs.push(b.groundElev);
      (b.ssBottoms || []).forEach(d => elevs.push(b.groundElev - d));
      labsForBoring(b).forEach(r => elevs.push(b.groundElev - r.depth));
      if (window.csTool.plots && window.csTool.plots.lithology) {
        lithologyForBoring(b).forEach(r => {
          elevs.push(b.groundElev - r.top);
          elevs.push(b.groundElev - r.bottom);
        });
      }
      plottedPointDepths(b).forEach(d => elevs.push(b.groundElev - d));
    }
  });
  if (!elevs.length) return { minY: 0, maxY: 100 };
  return {
    minY: Math.min(...elevs) - 5,
    maxY: Math.max(...elevs) + 10
  };
}

  function renderCrossSectionResults(sidebar) {
    const cs = window.csTool;

    sidebar.innerHTML = `
      <div style="padding:10px; font-size:13px;">
        <h3 style="margin:0 0 10px 0;">Cross Section — Results</h3>
        <p style="color:#555; font-size:12px;">
          ${cs.borings.length} boring(s) selected. 
          Horiz 1" = ${cs.hScale}' &nbsp; Vert 1" = ${cs.vScale}'
        </p>
        <button id="cs-blank-sheet" style="margin:8px 6px 8px 0;">Blank template</button>
        <button id="cs-export-csv" style="margin:8px 6px 8px 0;">Export CSV</button>
        <button id="cs-export-svg">Export 11×17 SVG</button>
        <button id="cs-preview-btn">Full preview</button>
        <div style="margin:4px 0 6px 0;">
        <button id="cs-sheet-prev" type="button">Prev sheet</button>
        <button id="cs-sheet-next" type="button" style="margin-left:6px;">Next sheet</button>
        </div>
        <canvas id="cs-canvas" width="760" height="280" style="width:100%; height:auto; border:1px solid #ccc; background:#f8f8f8; margin-top:8px;"></canvas>
        <div id="cs-plot-status" style="font-size:11px; color:#666; margin-top:4px;"></div>
      </div>
    `;

  buildGroundProfile()
    .then(() => drawCrossSection())
    .catch(err => {
      console.warn('Profile build failed', err);
      drawCrossSection();   // still show boring-to-boring
    });
const prevSheet = document.getElementById('cs-sheet-prev');
const nextSheet = document.getElementById('cs-sheet-next');
if (prevSheet) prevSheet.onclick = () => {
  cs.previewSheet = Math.max(0, (cs.previewSheet || 0) - 1);
  drawCrossSection();
};
if (nextSheet) nextSheet.onclick = () => {
  cs.previewSheet = (cs.previewSheet || 0) + 1;
  drawCrossSection();
};
    const csvBtn = document.getElementById('cs-export-csv');
    if (csvBtn) csvBtn.onclick = exportCrossSectionCSV;
    const blankBtn = document.getElementById('cs-blank-sheet');
    if (blankBtn) blankBtn.onclick = downloadBlankTemplate;

    const svgBtn = document.getElementById('cs-export-svg');
if (svgBtn) svgBtn.onclick = exportCrossSectionSheets;
const preview = document.getElementById('cs-canvas');
if (preview) {
  preview.style.cursor = 'zoom-in';
  preview.onclick = openPreviewModal;
  document.getElementById('cs-preview-btn').onclick = openPreviewModal;
}
   
  }

function wireBoringEditors() {
  document.querySelectorAll('.cs-edit').forEach(input => {
    input.onchange = (e) => {
      const idx = +e.target.dataset.idx;
      const field = e.target.dataset.field;
      const boring = window.csTool.borings[idx];
      if (!boring) return;


      if (field === 'groundElev') {
        boring.groundElev = parseFloat(e.target.value);
        boring.elevSource = 'manual';
        window.csTool.groundProfile = null;   // force rebuild
      } else if (field === 'station') {
        boring.station = e.target.value.trim();
      } else {
        boring[field] = parseFloat(e.target.value) || 0;
        if (field !== 'groundElev') generateSSBottoms(boring);
      }

      // refresh the list and re-bind
      const list = document.getElementById('cs-boring-list');
      if (list) {
        list.innerHTML = renderBoringListHTML();
        wireBoringEditors();
      }
    };
  });
}
  function bindKMZMarkers() {
  unbindKMZMarkers();
  if (!window.layerDefs || !window.map) {
    const status = document.getElementById('cs-status');
    if (status) status.textContent = 'No map or layers found.';
    return;
  }
  let count = 0;
  Object.keys(window.layerDefs).forEach(id => {
    if (!id.startsWith('kmz-')) return;
    const def = window.layerDefs[id];
    if (!def.layer || !window.map.hasLayer(def.layer)) return;
def.layer.eachLayer(layer => {
  if (!layer.getLatLng) return;
  // Skip the unlabeled center dots
  if (!layer.getTooltip || !layer.getTooltip()) return;

  const handler = function (e) {
    if (!window.csSelecting) return;
    if (e.originalEvent) L.DomEvent.stopPropagation(e.originalEvent);
    addBoringFromMarker(layer);
  };
  layer.on('click', handler);
  boundMarkers.push({ layer, handler });
  count++;
});
  });
  const status = document.getElementById('cs-status');
  if (status) {
    status.textContent = count
      ? `Ready — ${count} markers bound. Click them in order.`
      : 'No KMZ markers found. Add a .kmz first.';
  }
}

function unbindKMZMarkers() {
  boundMarkers.forEach(({ layer, handler }) => layer.off('click', handler));
  boundMarkers = [];
  if (selectionLine && window.map) {
  window.map.removeLayer(selectionLine);
  selectionLine = null;
}
}

function updateSelectionLine() {
  // Remove the old line if it exists
  if (selectionLine && window.map) {
    window.map.removeLayer(selectionLine);
    selectionLine = null;
  }

  const borings = window.csTool.borings;
  if (!window.map || borings.length < 2) return;

  const latlngs = borings.map(b => b.latlng);
  selectionLine = L.polyline(latlngs, {
    color: '#1a4a8a',
    weight: 3,
    opacity: 0.8,
    dashArray: '6 4'
  }).addTo(window.map);
}

function addBoringFromMarker(marker) {
  const cs = window.csTool;
  let name = 'B-' + (cs.borings.length + 1);
  if (marker.getTooltip && marker.getTooltip()) {
    const content = marker.getTooltip().getContent();
    if (content) name = String(content).trim();
  }
  const ll = marker.getLatLng();

  function refreshList() {
    const list = document.getElementById('cs-boring-list');
    if (!list) return;
    list.innerHTML = renderBoringListHTML();
    wireBoringEditors();
    updateClassStatus();
  }

  // A typed elevation stays. An empty or auto value can be filled again.
  function demLocked(boring) {
    return boring.elevSource === 'manual' && isFinite(boring.groundElev);
  }

  function writeDem(boring, elev) {
    if (elev == null || !isFinite(elev)) return false;
    if (!cs.borings.includes(boring) || demLocked(boring)) return false;
    boring.groundElev = elev;
    boring.elevSource = 'dem';
    refreshList();
    refreshPlotIfVisible();
    return true;
  }

  function requestDem(boring, onDone) {
    boring._demTry = (boring._demTry || 0) + 1;
    const token = boring._demTry;
    sampleDEM(boring.latlng).then(elev => {
      if (boring._demTry !== token) return;
      const wrote = writeDem(boring, elev);
      if (onDone) onDone(wrote, elev);
    });
  }

  const status = document.getElementById('cs-status');
  const existing = cs.borings.find(b => b.latlng && b.latlng.equals(ll));
  if (existing) {
    if (demLocked(existing)) {
      if (status) status.textContent = existing.name + ' elevation left as typed.';
      return;
    }
    if (status) status.textContent = 'Retrying elevation for ' + existing.name + '…';
    requestDem(existing, (wrote, elev) => {
      if (!status) return;
      if (wrote) status.textContent = existing.name + ' elevation ' + elev + ' ft.';
      else if (!demLocked(existing)) status.textContent = 'DEM elevation failed for ' + existing.name + '.';
    });
    return;
  }

  cs.borings.push({
    name: name,
    latlng: ll,
    station: '',
    groundElev: null,
    totalDepth: 20,
    int1Size: 2.5,
    int1To: 15,
    int2Size: 5,
    ssBottoms: [],
    elevSource: 'dem'
  });

  const boring = cs.borings[cs.borings.length - 1];
  generateSSBottoms(boring);
  refreshList();
  const list = document.getElementById('cs-boring-list');
  if (list) list.scrollTop = list.scrollHeight;

  if (status) status.textContent = `Added ${name} (#${cs.borings.length})`;
  updateSelectionLine();

  requestDem(boring, (wrote, elev) => {
    if (wrote && status) status.textContent = `${name} elevation ${elev} ft.`;
  });
}
function generateSSBottoms(b) {
  const bottoms = [];
  const total = parseFloat(b.totalDepth) || 0;
  const s1 = parseFloat(b.int1Size) || 2.5;
  const to1 = Math.min(parseFloat(b.int1To) || 0, total);
  const s2 = parseFloat(b.int2Size) || 5;

  // Interval 1
  if (s1 > 0 && to1 > 0) {
    for (let d = s1; d <= to1 + 0.001; d += s1) {
      bottoms.push(Math.round(d * 10) / 10);
    }
  }

  // Interval 2
  if (s2 > 0 && total > to1) {
    for (let d = to1 + s2; d <= total + 0.001; d += s2) {
      bottoms.push(Math.round(d * 10) / 10);
    }
  }

  // Guarantee the total depth is included
  if (total > 0 && (!bottoms.length || bottoms[bottoms.length - 1] < total - 0.01)) {
    bottoms.push(total);
  }

  b.ssBottoms = [...new Set(bottoms)].sort((a, c) => a - c);
}
async function sampleDEM(latlng) {
  const base = 'https://di-ingov.img.arcgis.com/arcgis/rest/services/DynamicWebMercator/Indiana_2016_2020_DEM/ImageServer/identify';
  const params = new URLSearchParams({
    geometry: JSON.stringify({
      x: latlng.lng,
      y: latlng.lat,
      spatialReference: { wkid: 4326 }
    }),
    geometryType: 'esriGeometryPoint',
    returnGeometry: 'false',
    f: 'json'
  });

  try {
    const res = await fetch(base + '?' + params.toString());
    const data = await res.json();
    // ImageServer identify returns value in the first catalog item or directly
    let elev = null;
    if (data.value !== undefined && data.value !== 'NoData') {
      elev = parseFloat(data.value);
    } else if (data.catalogItems && data.catalogItems.features && data.catalogItems.features[0]) {
      elev = parseFloat(data.catalogItems.features[0].attributes.Raster.ServicePixelValue || data.properties?.ProcessInfo);
    }
    // Indiana 2016–2020 DEM identify values are feet.
    if (elev != null && !isNaN(elev)) {
      return Math.round(elev * 10) / 10;
    }
  } catch (err) {
    console.warn('DEM sample failed', err);
  }
  return null;
}
async function sampleSegmentDEM(ll1, ll2, spacingFt) {
  if (!window.map) return null;

  // Leaflet distance is meters. Feet are required here so the
  // spacing matches the stationing and the plot scale.
  const distFt = window.map.distance(ll1, ll2) * 3.28084;
  if (distFt < spacingFt) return [];

  const n = Math.max(1, Math.floor(distFt / spacingFt));
  const points = [];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    points.push([
      ll1.lng + (ll2.lng - ll1.lng) * t,
      ll1.lat + (ll2.lat - ll1.lat) * t
    ]);
  }
  if (!points.length) return [];

  // One request cannot carry a mile of points. 40 keeps the URL short.
  const base = 'https://di-ingov.img.arcgis.com/arcgis/rest/services/DynamicWebMercator/Indiana_2016_2020_DEM/ImageServer/getSamples';
  const CHUNK = 40;
  const out = [];

  for (let start = 0; start < points.length; start += CHUNK) {
    const chunk = points.slice(start, start + CHUNK);
    const params = new URLSearchParams({
      geometry: JSON.stringify({
        points: chunk,
        spatialReference: { wkid: 4326 }
      }),
      geometryType: 'esriGeometryMultipoint',
      returnFirstValueOnly: 'true',
      f: 'json'
    });

    try {
      const res = await fetch(base + '?' + params.toString());
      const data = await res.json();
      if (!data.samples) {
        console.warn('getSamples', data.error || data);
        continue;
      }
      data.samples.forEach((s, i) => {
        if (s.value == null || s.value === 'NoData') return;
        const elev = parseFloat(s.value);
        if (isNaN(elev)) return;
        // Service value is already feet. Do not convert.
        out.push({
          t: (start + i + 1) / n,
          elev: Math.round(elev * 10) / 10
        });
      });
    } catch (err) {
      console.warn('getSamples failed', err);
    }
  }

  return out;
}
//Build Ground Profile
async function buildGroundProfile() {
  const cs = window.csTool;
  computeXPositions();
  const borings = cs.borings.filter(b => b.groundElev != null && b.latlng);
  if (borings.length < 2) {
    cs.groundProfile = null;
    return;
  }

  // Stationing, or we only need boring-to-boring
  if (cs.mode !== 'straight') {
    cs.groundProfile = borings.map(b => ({ x: b.x, elev: b.groundElev }));
    return;
  }

  const profile = [];
  for (let i = 0; i < borings.length - 1; i++) {
    const a = borings[i];
    const b = borings[i + 1];

    // always start the segment at boring A (authoritative)
    if (i === 0) profile.push({ x: a.x, elev: a.groundElev });

    const bothAuto = a.elevSource !== 'manual' && b.elevSource !== 'manual';
    let samples = null;
    if (bothAuto) {
      samples = await sampleSegmentDEM(a.latlng, b.latlng, cs.demSpacing || 10);
    }

    if (samples && samples.length) {
      const dx = b.x - a.x;
      samples.forEach(s => {
        profile.push({ x: a.x + dx * s.t, elev: s.elev });
      });
    }
    // if samples is null/empty, we just connect A to B (straight)

    profile.push({ x: b.x, elev: b.groundElev });
  }

  cs.groundProfile = profile;
}

  // Draw Cross Section
function drawCrossSection() {
  const canvas = document.getElementById('cs-canvas');
  if (canvas) drawCrossSectionTo(canvas);
}

function drawCrossSectionTo(canvas) {
  const cs = window.csTool;
  const status = document.getElementById('cs-plot-status');
  if (!canvas) return;

  // Sidebar canvas is one sheet: 15.5 in wide by 9.5 in tall.
  if (canvas.id === 'cs-canvas') {
    const parentW = canvas.parentElement ? canvas.parentElement.clientWidth - 16 : 360;
    const w = Math.max(300, Math.min(900, parentW));
    canvas.width = Math.round(w);
    canvas.height = Math.round(w * (9.5 / 15.5));
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  computeXPositions();

  if (cs.borings.length < 2) {
    if (status && canvas.id === 'cs-canvas') status.textContent = 'Select at least two borings.';
    return;
  }

  const frames = crossSectionFrames();
  const hScale = cs.hScale || 20;
  const vScale = cs.vScale || 5;
  const { maxY } = computeGlobalYRange();
  if (!cs.borings.some(b => b.groundElev != null)) {
    if (status && canvas.id === 'cs-canvas') status.textContent = 'Need at least one elevation.';
    return;
  }

  // Fit one sheet in the canvas. The full-preview box is letterboxed to this ratio.
  const sheetAspect = 15.5 / 9.5;
  let dw = canvas.width;
  let dh = Math.round(dw / sheetAspect);
  let ox = 0;
  let oy = 0;
  if (dh > canvas.height) {
    dh = canvas.height;
    dw = Math.round(dh * sheetAspect);
    ox = Math.round((canvas.width - dw) / 2);
  } else {
    oy = Math.round((canvas.height - dh) / 2);
  }

  ctx.fillStyle = '#f8f8f8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  ctx.fillRect(ox, oy, dw, dh);
  ctx.strokeStyle = '#ccc';
  ctx.lineWidth = 1;
  ctx.strokeRect(ox + 0.5, oy + 0.5, dw - 1, dh - 1);

  // Same pad fraction as the SVG (60, 80, 40, 40 on a 1488×912 page).
  const padL = dw * (60 / 1488);
  const padR = dw * (80 / 1488);
  const padT = dh * (40 / 912);
  const padB = dh * (40 / 912);
  const plotL = ox + padL;
  const plotT = oy + padT;
  const plotW = dw - padL - padR;
  const plotH = dh - padT - padB;

  const feetAcross = frames.plotFeet;
  const feetOfHeight = (plotH / dh) * 9.5 * vScale;

  const sheetCount = frames.sheets.length;
  let sheetIndex = cs.previewSheet || 0;
  if (sheetIndex > sheetCount - 1) sheetIndex = sheetCount - 1;
  if (sheetIndex < 0) sheetIndex = 0;
  cs.previewSheet = sheetIndex;

  const x0 = frames.sheets[sheetIndex].start;
  const x1 = frames.sheets[sheetIndex].end;
  const dataMin = frames.dataMin;
  const bottomElev = maxY - feetOfHeight;

  const xPix = x => plotL + ((x - x0) / feetAcross) * plotW;
  const yPix = y => plotT + ((maxY - y) / feetOfHeight) * plotH;

 

    const prevBtn = document.getElementById('cs-sheet-prev');
  const nextBtn = document.getElementById('cs-sheet-next');
  if (prevBtn) prevBtn.disabled = sheetIndex <= 0;
  if (nextBtn) nextBtn.disabled = sheetIndex >= sheetCount - 1;

  // Elevation grid
  ctx.font = '10px Tahoma';
  ctx.fillStyle = '#888';
  ctx.textAlign = 'left';
  let yStep = 5;
  if (feetOfHeight / yStep > 16) yStep = 10;
  if (feetOfHeight / yStep > 16) yStep = 20;
  if (feetOfHeight / yStep > 16) yStep = 50;
  for (let elev = Math.ceil(bottomElev / yStep) * yStep; elev <= maxY; elev += yStep) {
    const py = yPix(elev);
    if (py < plotT - 1 || py > plotT + plotH + 1) continue;
    ctx.strokeStyle = '#ddd';
    ctx.beginPath();
    ctx.moveTo(plotL, py);
    ctx.lineTo(plotL + plotW, py);
    ctx.stroke();
    ctx.fillText(String(Math.round(elev)), plotL + 3, py - 2);
  }

  // 100 ft lines across this sheet only
  ctx.strokeStyle = '#eee';
  for (let x = Math.ceil(x0 / 100) * 100; x <= x1; x += 100) {
    if (x < dataMin - 0.01) continue;
    const px = xPix(x);
    ctx.beginPath();
    ctx.moveTo(px, plotT);
    ctx.lineTo(px, plotT + plotH);
    ctx.stroke();
  }

  // Station labels. Step up if 50 ft would pile up on a small sheet.
  let xStep = 50;
  while (xStep < feetAcross && feetAcross / xStep > 8) xStep *= 2;
  ctx.fillStyle = '#333';
  ctx.textAlign = 'center';
  ctx.strokeStyle = '#666';
  for (let x = Math.ceil(x0 / xStep) * xStep; x <= x1; x += xStep) {
    if (x < dataMin - 0.01) continue;
    const px = xPix(x);
    ctx.beginPath();
    ctx.moveTo(px, plotT + plotH);
    ctx.lineTo(px, plotT + plotH - 4);
    ctx.stroke();
    const label = (cs.mode === 'station') ? formatSta(x) : String(Math.round(x));
    ctx.fillText(label, px, plotT + plotH - 6);
  }

  // Match lines
  ctx.save();
  ctx.strokeStyle = '#c60';
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(plotL, plotT);
  ctx.lineTo(plotL, plotT + plotH);
  ctx.moveTo(plotL + plotW, plotT);
  ctx.lineTo(plotL + plotW, plotT + plotH);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#c60';
  ctx.font = '10px Tahoma';
  ctx.textAlign = 'left';
  ctx.fillText('Sheet ' + (sheetIndex + 1), plotL + 4, plotT + 12);
  if (sheetIndex < sheetCount - 1) {
    ctx.textAlign = 'right';
    ctx.fillText('Sheet ' + (sheetIndex + 2), plotL + plotW - 4, plotT + 12);
  }

  const surface = (cs.groundProfile && cs.groundProfile.length > 1)
    ? cs.groundProfile
    : cs.borings.filter(b => b.groundElev != null).map(b => ({ x: b.x, elev: b.groundElev }));

  ctx.save();
  ctx.beginPath();
  ctx.rect(plotL, plotT, plotW, plotH);
  ctx.clip();

  if (surface.length) {
    ctx.beginPath();
    surface.forEach((p, i) => {
      const px = xPix(p.x);
      const py = yPix(p.elev);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = '#1a4a8a';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  cs.borings.forEach(b => {
    if (b.groundElev == null) return;
    if (b.x < x0 - 0.05 || b.x > x1 + 0.05) return;
    const px = xPix(b.x);
    const gy = yPix(b.groundElev);
    const bottomY = yPix(b.groundElev - boringPlotDepth(b));

    ctx.beginPath();
    ctx.moveTo(px, gy);
    ctx.lineTo(px, bottomY);
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 1;
    ctx.stroke();

    (b.ssBottoms || []).forEach(d => {
      const py = yPix(b.groundElev - d);
      ctx.beginPath();
      ctx.moveTo(px - 5, py);
      ctx.lineTo(px + 5, py);
      ctx.strokeStyle = '#c00';
      ctx.stroke();
    });

    drawProfileMarks(ctx, px, d => yPix(b.groundElev - d), profileItems(b));
  });
  ctx.restore();

  cs.borings.forEach(b => {
    if (b.groundElev == null) return;
    if (b.x < x0 - 0.05 || b.x > x1 + 0.05) return;
    const px = xPix(b.x);
    const gy = yPix(b.groundElev);

    ctx.fillStyle = '#000';
    ctx.font = 'bold 11px Tahoma';
    ctx.textAlign = 'center';
    ctx.fillText(b.name || '', px, gy - 6);

    ctx.fillStyle = '#c00';
    ctx.font = '9px Tahoma';
    ctx.textAlign = 'left';
    (b.ssBottoms || []).forEach((d, si) => {
      const py = yPix(b.groundElev - d);
      ctx.fillText('SS' + (si + 1) + ' (' + d + ')', px + 6, py + 3);
    });

    drawStrength(ctx, b, px, d => yPix(b.groundElev - d), gy, 46);
    drawProfileLabels(ctx, px, d => yPix(b.groundElev - d), profileItems(b), 9);
  });

  if (padT >= 14) {
    ctx.fillStyle = '#333';
    ctx.font = '12px Tahoma';
    ctx.textAlign = 'left';
    ctx.fillText(`Horiz 1" = ${hScale}'   Vert 1" = ${vScale}'   (${cs.mode})`, ox + 8, oy + padT - 4);
  }

  if (status && canvas.id === 'cs-canvas') {
    const xStart = (cs.mode === 'station') ? formatSta(x0) : Math.round(x0);
    const xEnd = (cs.mode === 'station') ? formatSta(x1) : Math.round(x1);
        status.textContent = `Sheet ${sheetIndex + 1} of ${sheetCount}   X: ${xStart}–${xEnd}   Y: ${bottomElev.toFixed(0)}–${maxY.toFixed(0)} ft`;
  }
}


function exportCrossSectionSheets() {
  const cs = window.csTool;
  if (cs.borings.length < 2) {
    alert('Need at least two borings.');
    return;
  }

  const frames = crossSectionFrames();
  const hScale = cs.hScale || 20;
  const vScale = cs.vScale || 5;
  const sheetW = 15.5;
  const sheetH = 9.5;
  const base = (cs.kmzName || 'cross-section').replace(/[^a-z0-9_-]/gi, '_');
  frames.sheets.forEach((sheet, idx) => {
    const svg = buildSheetSVG(sheet, idx + 1, frames.sheets.length, hScale, vScale, sheetW, sheetH);
    downloadText(svg, `${base}-sheet-${idx + 1}.svg`, 'image/svg+xml');
  });
}

function buildSheetSVG(sheet, sheetNum, totalSheets, hScale, vScale, sheetW, sheetH) {
  const cs = window.csTool;
  const borings = cs.borings.filter(b => b.x >= sheet.start - 0.05 && b.x <= sheet.end + 0.05);

  // Same vertical range on every sheet
  const { minY, maxY } = computeGlobalYRange();

  const PPI = 96;
  const W = sheetW * PPI;
  const H = sheetH * PPI;
  const pad = { l: 60, r: 80, t: 40, b: 40 };   // r was 30
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;

  // Constant horizontal scale across all sheets and inside plot area
  const plotWidthIn  = pw / PPI;
  const plotHeightIn = ph / PPI;
  const feetSpan = (sheet.end - sheet.start) || (plotWidthIn * hScale);
  const feetOfHeight = plotHeightIn * vScale;

  const xPix = x => pad.l + ((x - sheet.start) / feetSpan) * pw;
  const yPix = y => pad.t + ((maxY - y) / feetOfHeight) * ph;

  let body = '';

  // Elevation gridlines
  const yStep = 5;
  const bottomElev = maxY - feetOfHeight;
  for (let elev = Math.ceil(bottomElev / yStep) * yStep; elev <= maxY; elev += yStep) {
    const py = yPix(elev);
    if (py < pad.t || py > H - pad.b) continue;
    body += `<line x1="${pad.l}" y1="${py.toFixed(1)}" x2="${W - pad.r}" y2="${py.toFixed(1)}" stroke="#ddd" stroke-width="1"/>`;
    body += `<text x="8" y="${py.toFixed(1)}" font-family="Tahoma" font-size="10" fill="#888">${elev}</text>`;
  }

    // Light vertical lines at every 100 ft
  const xGrid = 100;
  const firstGrid = Math.ceil(sheet.start / xGrid) * xGrid;
  for (let x = firstGrid; x <= sheet.end; x += xGrid) {
    if (sheet.dataMin != null && x < sheet.dataMin - 0.01) continue;
    const px = xPix(x).toFixed(1);
    body += `<line x1="${px}" y1="${pad.t}" x2="${px}" y2="${H - pad.b}" stroke="#eee" stroke-width="1"/>`;
  }
  // X-axis labels every 50 ft
  const xStep = 50;
  const firstTick = Math.ceil(sheet.start / xStep) * xStep;
  for (let x = firstTick; x <= sheet.end; x += xStep) {
    if (sheet.dataMin != null && x < sheet.dataMin - 0.01) continue;
    const px = xPix(x).toFixed(1);
    const label = (cs.mode === 'station') ? formatSta(x) : Math.round(x);
    body += `<line x1="${px}" y1="${H - pad.b}" x2="${px}" y2="${H - pad.b + 5}" stroke="#666" stroke-width="1"/>`;
    body += `<text x="${px}" y="${H - 12}" font-family="Tahoma" font-size="10" text-anchor="middle" fill="#333">${label}</text>`;
  }
    // Match lines at the left and right edges of this sheet
  const leftX  = xPix(sheet.start);
  const rightX = xPix(sheet.end);
  body += `<line x1="${leftX}" y1="${pad.t}" x2="${leftX}" y2="${H - pad.b}" stroke="#c60" stroke-width="1.5" stroke-dasharray="6 4"/>`;
  body += `<line x1="${rightX}" y1="${pad.t}" x2="${rightX}" y2="${H - pad.b}" stroke="#c60" stroke-width="1.5" stroke-dasharray="6 4"/>`;
  body += `<text x="${leftX + 4}" y="${pad.t + 14}" font-family="Tahoma" font-size="10" fill="#c60">Match</text>`;
  body += `<text x="${rightX - 36}" y="${pad.t + 14}" font-family="Tahoma" font-size="10" fill="#c60">Match</text>`;

  // Ground line — DEM profile if present, still starts/ends on the match lines
  const surface = (cs.groundProfile && cs.groundProfile.length > 1)
    ? cs.groundProfile.filter(p => p.x >= sheet.start - 1 && p.x <= sheet.end + 1)
    : borings.filter(b => b.groundElev != null).map(b => ({ x: b.x, elev: b.groundElev }));

  if (surface.length) {
    let ground = '';
    // start on the left match line
    ground += `M${xPix(sheet.start).toFixed(1)} ${yPix(surface[0].elev).toFixed(1)} `;
    surface.forEach(p => {
      ground += `L${xPix(p.x).toFixed(1)} ${yPix(p.elev).toFixed(1)} `;
    });
    // end on the right match line
    ground += `L${xPix(sheet.end).toFixed(1)} ${yPix(surface[surface.length - 1].elev).toFixed(1)} `;
    body += `<path d="${ground}" fill="none" stroke="#1a4a8a" stroke-width="2"/>`;
  }

  // Borings + SS
  borings.forEach(b => {
    if (b.groundElev == null) return;
    const px = xPix(b.x);
    const gy = yPix(b.groundElev);
    const by = yPix(b.groundElev - boringPlotDepth(b));

    body += `<line x1="${px}" y1="${gy}" x2="${px}" y2="${by}" stroke="#444" stroke-width="1"/>`;
    body += `<text x="${px - 12}" y="${gy - 6}" font-family="Tahoma" font-size="12" font-weight="bold">${b.name || ''}</text>`;

    (b.ssBottoms || []).forEach((d, si) => {
      const py = yPix(b.groundElev - d);
      body += `<line x1="${px - 5}" y1="${py}" x2="${px + 5}" y2="${py}" stroke="#c00" stroke-width="1"/>`;
      body += `<text x="${px + 7}" y="${py + 3}" font-family="Tahoma" font-size="10" fill="#c00">SS${si + 1} (${d})</text>`;
    });

    body += strengthSvg(b, px, d => yPix(b.groundElev - d), gy, 50);
    body += profileSvg(px, d => yPix(b.groundElev - d), profileItems(b), 10);
  });

  // Title
  const kmz = cs.kmzName || 'cross-section';
  const xA = (cs.mode === 'station') ? formatSta(sheet.start) : Math.round(sheet.start);
  const xB = (cs.mode === 'station') ? formatSta(sheet.end) : Math.round(sheet.end);
  const title = `${kmz}   Sheet ${sheetNum} of ${totalSheets}   ${xA} to ${xB}   Horiz 1"=${hScale}'  Vert 1"=${vScale}'`;
  body += `<text x="20" y="24" font-family="Tahoma" font-size="14">${title}</text>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${sheetW}in" height="${sheetH}in" viewBox="0 0 ${W} ${H}">
  <rect width="100%" height="100%" fill="white"/>
  ${body}
</svg>`;
}

function formatSta(feet) {
  const f = Math.round(feet);
  const hundreds = Math.floor(f / 100);
  const rem = f % 100;
  return hundreds + '+' + String(rem).padStart(2, '0');
}

function downloadText(text, filename, mime) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
const CUSTOM_COLS = ['Boring', 'Depth', 'Bottom', 'Length', 'Texture', 'AASHTO', 'Lab_Number', 'Type', 'Blows_1st', 'Blows_2nd', 'Blows_3rd', 'N', 'Pocket_Pen', 'Liquid_Limit', 'Plastic_Limit', 'Water_Content', 'Strength'];

function csvToRows(text) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const table = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else cell += ch;
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      table.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  if (cell.length || row.length) {
    row.push(cell);
    table.push(row);
  }
  return table.filter(r => r.some(c => String(c).trim() !== '')).map(r => {
    const map = {};
    r.forEach((val, i) => {
      let n = i + 1;
      let letters = '';
      while (n) {
        const m = (n - 1) % 26;
        letters = String.fromCharCode(65 + m) + letters;
        n = Math.floor((n - 1) / 26);
      }
      map[letters] = val;
    });
    return map;
  });
}

function csvEscape(value) {
  const s = value == null ? '' : String(value);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function splitAtterbergLabel(label) {
  const parts = String(label || '').split('-');
  if (parts.length < 2) return ['', ''];
  const pl = parts[0] === '—' ? '' : parts[0];
  const ll = parts.slice(1).join('-');
  return [pl, ll === '—' ? '' : ll];
}

function exportCrossSectionCSV() {
  const cs = window.csTool;
  const rows = [];
  (cs.lithology || []).forEach(r => {
    rows.push([r.boring, r.top, r.bottom, '', r.texture, r.aashto, r.lab]);
  });
  (cs.spt || []).forEach(r => {
    const line = [r.boring, r.depth];
    line[11] = r.label;
    rows.push(line);
  });
  (cs.qp || []).forEach(r => {
    const line = [r.boring, r.depth];
    line[12] = r.label;
    rows.push(line);
  });
  (cs.atterberg || []).forEach(r => {
    const parts = splitAtterbergLabel(r.label);
    const line = [r.boring, r.depth];
    line[13] = parts[1];
    line[14] = parts[0];
    rows.push(line);
  });
  (cs.wc || []).forEach(r => {
    const line = [r.boring, r.depth];
    line[15] = r.label;
    rows.push(line);
  });
  (cs.qu || []).forEach(r => {
    const line = [r.boring, r.depth];
    line[16] = r.label;
    rows.push(line);
  });
  const csv = [CUSTOM_COLS.join(',')].concat(rows.map(line => {
    const cells = [];
    for (let i = 0; i < CUSTOM_COLS.length; i++) cells.push(csvEscape(line[i] == null ? '' : line[i]));
    return cells.join(',');
  })).join('\n');
  const base = (cs.gintFile || cs.kmzName || 'cross-section').replace(/[^a-z0-9_-]/gi, '_');
  downloadText(csv, base + '-profile.csv', 'text/csv');
}

function xmlEsc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>');
}

function crc32(data) {
  if (!crc32.table) {
    const table = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    crc32.table = table;
  }
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = crc32.table[(crc ^ data[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStore(files) {
  const encoder = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  const u16 = n => Uint8Array.of(n & 255, (n >> 8) & 255);
  const u32 = n => Uint8Array.of(n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255);
  files.forEach(file => {
    const name = encoder.encode(file.name);
    const data = encoder.encode(file.data);
    const crc = crc32(data);
    const local = [
      Uint8Array.of(0x50, 0x4b, 0x03, 0x04),
      u16(20), u16(0), u16(0), u16(0), u16(0),
      u32(crc), u32(data.length), u32(data.length),
      u16(name.length), u16(0),
      name, data
    ];
    let size = 0;
    local.forEach(p => size += p.length);
    const cen = [
      Uint8Array.of(0x50, 0x4b, 0x01, 0x02),
      u16(20), u16(20), u16(0), u16(0), u16(0), u16(0),
      u32(crc), u32(data.length), u32(data.length),
      u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0),
      u32(offset),
      name
    ];
    parts.push.apply(parts, local);
    central.push(cen);
    offset += size;
  });
  const centralStart = offset;
  let centralSize = 0;
  central.forEach(chunks => chunks.forEach(p => centralSize += p.length));
  const end = [
    Uint8Array.of(0x50, 0x4b, 0x05, 0x06),
    u16(0), u16(0), u16(files.length), u16(files.length),
    u32(centralSize), u32(centralStart), u16(0)
  ];
  const chunks = parts.concat(central.reduce((a, c) => a.concat(c), []), end);
  let total = 0;
  chunks.forEach(c => total += c.length);
  const out = new Uint8Array(total);
  let at = 0;
  chunks.forEach(c => { out.set(c, at); at += c.length; });
  return out;
}

function worksheetXml(rows) {
  const body = rows.map((row, ri) => {
    const cells = row.map((val, ci) => {
      if (val == null || val === '') return '';
      let n = ci + 1;
      let letters = '';
      while (n) {
        const m = (n - 1) % 26;
        letters = String.fromCharCode(65 + m) + letters;
        n = Math.floor((n - 1) / 26);
      }
      return `<c r="${letters}${ri + 1}" t="inlineStr"><is><t>${xmlEsc(val)}</t></is></c>`;
    }).join('');
    return `<row r="${ri + 1}">${cells}</row>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

function downloadBlankTemplate() {
  const sheets = [
    ['LITHOLOGY', [['PointID', 'Depth', 'Bottom', 'Texture', 'AASHTO', 'Lab_Number']]],
    ['SAMPLE', [['PointID', 'Depth', 'Length', 'Type', 'Blows_1st', 'Blows_2nd', 'Blows_3rd', 'Pocket Pen']]],
    ['ATTERBERG', [['PointID', 'Depth', 'Liquid_Limit', 'Plastic_Limit']]],
    ['WC DENSITY', [['PointID', 'Depth', 'Water_Content']]],
    ['UNCONF COMPR', [['PointID', 'Depth', 'Strength']]],
    ['CUSTOM', [CUSTOM_COLS]],
    ['NOTES', [[
      'Fill the gINT-named sheets or the Custom sheet, not both. Depth is feet. On Custom, N is plotted at Depth, or at Depth plus Length when Length is the drive. Pocket pen, water content, Atterberg, and strength use Depth. Lithology uses Depth and Bottom. A CSV uses the Custom header.'
    ]]]
  ];
  const files = [
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}
</Types>` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>` },
    { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>
${sheets.map((s, i) => `<sheet name="${xmlEsc(s[0])}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}
</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}
</Relationships>` }
  ];
  sheets.forEach((s, i) => files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: worksheetXml(s[1]) }));
  const bytes = zipStore(files);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = 'cross-section-template.xlsx';
  a.click();
  URL.revokeObjectURL(a.href);
}

function openPreviewModal() {
  const modal = document.getElementById('cs-modal');
  const canvas = document.getElementById('cs-modal-canvas');
  if (!modal || !canvas) return;

  modal.style.display = 'block';

  // wait a frame so the modal has real dimensions
  requestAnimationFrame(() => {
    const box = canvas.parentElement;
    const cssW = box.clientWidth - 24;
    const cssH = box.clientHeight - 48;
    const dpr = window.devicePixelRatio || 1;

    // CSS size (how big it looks)
    canvas.style.width  = cssW + 'px';
    canvas.style.height = cssH + 'px';

    // Backing-store size (actual pixels) — this is what makes it sharp
    canvas.width  = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);   // draw in CSS pixels, render at full res

    if (window.activeTool === 'soil-profile') drawSoilTo(canvas);
    else drawCrossSectionTo(canvas);
  });
}

function closePreviewModal() {
  const modal = document.getElementById('cs-modal');
  if (modal) modal.style.display = 'none';
}

document.addEventListener('click', e => {
  if (e.target && e.target.id === 'cs-modal-close') closePreviewModal();
  if (e.target && e.target.id === 'cs-modal') closePreviewModal(); // click backdrop
});

async function readXlsx(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  const scan = Math.max(0, u8.length - 22 - 65535);
  for (let i = u8.length - 22; i >= scan; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Not an .xlsx file.');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const files = {};
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const compSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOff = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nameLen));
    files[name] = { method: method, compSize: compSize, localOff: localOff };
    p += 46 + nameLen + extraLen + commentLen;
  }
  async function inflate(entry) {
    const local = entry.localOff;
    const nameLen = view.getUint16(local + 26, true);
    const extraLen = view.getUint16(local + 28, true);
    const start = local + 30 + nameLen + extraLen;
    const comp = u8.subarray(start, start + entry.compSize);
    if (entry.method === 0) return new TextDecoder().decode(comp);
    if (entry.method !== 8) throw new Error('Cannot read this .xlsx compression.');
    const stream = new Blob([comp]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const out = await new Response(stream).arrayBuffer();
    return new TextDecoder().decode(out);
  }
  return {
    names: Object.keys(files),
    read: async (name) => files[name] ? inflate(files[name]) : null
  };
}

function xmlNodes(doc, local) {
  return doc.getElementsByTagNameNS('*', local);
}

function xmlText(node) {
  return node ? (node.textContent || '') : '';
}

async function parseLithologyXlsx(buf) {
  const zip = await readXlsx(buf);
  const SS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const wbXml = await zip.read('xl/workbook.xml');
  const relXml = await zip.read('xl/_rels/workbook.xml.rels');
  if (!wbXml || !relXml) throw new Error('This workbook has no sheet list.');
  const wb = new DOMParser().parseFromString(wbXml, 'application/xml');
  const rels = new DOMParser().parseFromString(relXml, 'application/xml');
  let rid = '';
  const sheets = xmlNodes(wb, 'sheet');
  for (let i = 0; i < sheets.length; i++) {
    const name = (sheets[i].getAttribute('name') || '').replace(/\s+/g, '').toLowerCase();
    if (name === 'lithology') {
      rid = sheets[i].getAttributeNS(REL, 'id') || '';
      if (!rid) {
        const attrs = sheets[i].attributes;
        for (let a = 0; a < attrs.length; a++) {
          if (attrs[a].localName === 'id') rid = attrs[a].value;
        }
      }
    }
  }
  if (!rid) throw new Error('No LITHOLOGY sheet in this workbook.');
  let target = '';
  const relNodes = xmlNodes(rels, 'Relationship');
  for (let i = 0; i < relNodes.length; i++) {
    if (relNodes[i].getAttribute('Id') === rid) target = relNodes[i].getAttribute('Target') || '';
  }
  if (!target) throw new Error('LITHOLOGY sheet is missing from the file.');
  const sheetPath = target.charAt(0) === '/' ? target.replace(/^\//, '') : ('xl/' + target.replace(/^\//, ''));
  const sheetXml = await zip.read(sheetPath);
  if (!sheetXml) throw new Error('Could not read the LITHOLOGY sheet.');

  const ss = [];
  const ssXml = await zip.read('xl/sharedStrings.xml');
  if (ssXml) {
    const ssDoc = new DOMParser().parseFromString(ssXml, 'application/xml');
    const items = xmlNodes(ssDoc, 'si');
    for (let i = 0; i < items.length; i++) {
      const ts = items[i].getElementsByTagNameNS(SS, 't');
      let text = '';
      for (let t = 0; t < ts.length; t++) text += ts[t].textContent || '';
      ss.push(text);
    }
  }

  const sheet = new DOMParser().parseFromString(sheetXml, 'application/xml');
  const rows = xmlNodes(sheet, 'row');
  function cellMap(row) {
    const out = {};
    const cells = row.getElementsByTagNameNS(SS, 'c');
    for (let i = 0; i < cells.length; i++) {
      const ref = cells[i].getAttribute('r') || '';
      const col = ref.replace(/[0-9]/g, '');
      const kind = cells[i].getAttribute('t') || '';
      let val = '';
      if (kind === 'inlineStr') {
        val = xmlText(cells[i].getElementsByTagNameNS(SS, 't')[0]);
      } else {
        const v = cells[i].getElementsByTagNameNS(SS, 'v')[0];
        val = v ? (v.textContent || '') : '';
        if (kind === 's') val = ss[parseInt(val, 10)] || '';
      }
      out[col] = val;
    }
    return out;
  }
  function fieldKey(name) {
    const s = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (s === 'pointid' || s === 'point' || s === 'boring' || s === 'holeid') return 'boring';
    if (s === 'depth' || s === 'top' || s === 'depthtop') return 'top';
    if (s === 'bottom' || s === 'base' || s === 'depthbottom') return 'bottom';
    if (s === 'texture' || s === 'texturalclassification') return 'texture';
    if (s === 'aashto') return 'aashto';
    if (s === 'labnumber' || s === 'labno' || s === 'lab') return 'lab';
    return '';
  }
  let header = null;
  let headerRow = -1;
  const parsed = [];
  for (let r = 0; r < rows.length && r < 8 && !header; r++) {
    const cells = cellMap(rows[r]);
    const map = {};
    Object.keys(cells).forEach(col => {
      const key = fieldKey(cells[col]);
      if (key) map[key] = col;
    });
    if (map.boring && map.top && map.bottom) {
      header = map;
      headerRow = r;
    }
  }
  if (!header) throw new Error('LITHOLOGY sheet is missing PointID, Depth, or Bottom.');
  for (let r = headerRow + 1; r < rows.length; r++) {
    const cells = cellMap(rows[r]);
    const boring = String(cells[header.boring] || '').trim();
    const top = parseFloat(cells[header.top]);
    const bottom = parseFloat(cells[header.bottom]);
    if (!boring || !isFinite(top) || !isFinite(bottom)) continue;
    let lab = header.lab ? String(cells[header.lab] || '').trim() : '';
    if (/^\d+\.0+$/.test(lab)) lab = lab.replace(/\.0+$/, '');
    parsed.push({
      boring: boring,
      top: top,
      bottom: bottom,
      texture: header.texture ? String(cells[header.texture] || '').trim() : '',
      aashto: header.aashto ? String(cells[header.aashto] || '').trim() : '',
      lab: lab
    });
  }
  return parsed;
}

async function importLithologyFile(file) {
  const el = document.getElementById('cs-lith-status');
  if (el) {
    el.style.color = '#555';
    el.textContent = 'Reading ' + file.name + '…';
  }
  try {
    const buf = await file.arrayBuffer();
    const rows = await parseLithologyXlsx(buf);
    if (!rows.length) throw new Error('LITHOLOGY sheet has no layers.');
    window.csTool.lithology = rows;
    window.csTool.lithologyFile = file.name.replace(/\.xlsx$/i, '');
    updateLithStatus();
    refreshPlotIfVisible();
  } catch (err) {
    if (el) {
      el.style.color = '#a30';
      el.textContent = err && err.message ? err.message : 'Could not read that file.';
    }
  }
}

function sptForBoring(b) {
  const key = normBoringName(b && b.name);
  if (!key) return [];
  return (window.csTool.spt || []).filter(r =>
    normBoringName(r.boring) === key && isFinite(r.depth)
  );
}

function updateSptStatus() {
  const el = document.getElementById('cs-spt-status');
  if (!el) return;
  const rows = window.csTool.spt || [];
  if (!rows.length) {
    el.textContent = '';
    el.style.color = '#555';
    return;
  }
  const ids = {};
  let errs = 0;
  rows.forEach(r => {
    ids[normBoringName(r.boring)] = 1;
    if (r.label === 'err') errs++;
  });
  const selected = new Set((window.csTool.borings || []).map(b => normBoringName(b.name)));
  let hit = 0;
  Object.keys(ids).forEach(k => { if (selected.has(k)) hit++; });
  const file = window.csTool.sptFile ? window.csTool.sptFile + ' · ' : '';
  el.style.color = '#555';
  el.textContent = file + rows.length + ' tests · ' + errs + ' err · ' + Object.keys(ids).length + ' borings'
    + (selected.size ? ' · ' + hit + ' on this section' : '');
}

// One blow cell. 50/3 means 50 blows in 3 inches. Anything else odd is bad.
function parseBlowCell(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return null;
  if (/^\d+(\.0+)?$/.test(s)) return { kind: 'n', blows: parseInt(s, 10) };
  const m = s.match(/^(\d+)\s*\/\s*(\d+(?:\.\d+)?)\s*"?$/);
  if (m) {
    const inches = parseFloat(m[2]);
    if (!(inches > 0)) return { kind: 'bad' };
    return { kind: 'ref', blows: parseInt(m[1], 10), inches: inches };
  }
  return { kind: 'bad' };
}

function sptInches(n) {
  if (Math.abs(n - Math.round(n)) < 1e-6) return String(Math.round(n));
  return String(Math.round(n * 10) / 10);
}

// N is the 2nd and 3rd 6 inches. Never invent the drives that were not made.
function sptLabel(b1raw, b2raw, b3raw) {
  const b1 = parseBlowCell(b1raw);
  const b2 = parseBlowCell(b2raw);
  const b3 = parseBlowCell(b3raw);
  if ([b1, b2, b3].some(b => b && b.kind === 'bad')) return 'err';
  if (!b1 && !b2 && !b3) return null;
  // 50-over in the seating drive, and the spoon stopped. No N.
  if (b1 && b1.kind === 'ref' && !b2 && !b3) return 'err';
  if (b1 && b1.kind === 'ref') return 'err';
  if (b2 && b2.kind === 'n' && b3 && b3.kind === 'n') return String(b2.blows + b3.blows);
  // Refusal in the last 6 inches: blows over the inches actually driven in the N-zone.
  if (b2 && b2.kind === 'n' && b3 && b3.kind === 'ref') {
    return (b2.blows + b3.blows) + '/' + sptInches(6 + b3.inches);
  }
  // Refusal in the 2nd 6 inches. The 3rd drive was not made.
  if (b2 && b2.kind === 'ref' && !b3) return b2.blows + '/' + sptInches(b2.inches);
  return 'err';
}

function placeSptLabels(rows, yAt, lineH, minY) {
  const items = rows.map(r => ({ py: yAt(r.depth), label: r.label }));
  items.sort((a, b) => a.py - b.py);
  let last = -1e9;
  return items.map(it => {
    let y = it.py;
    if (minY != null && y < minY) y = minY;
    if (y < last + lineH) y = last + lineH;
    last = y;
    return { y: y, label: it.label };
  });
}

function drawSptLabels(ctx, px, yAt, rows) {
  if (!rows.length) return;
  const placed = placeSptLabels(rows, yAt, 9);
  ctx.font = '8px Tahoma';
  ctx.textAlign = 'left';
  ctx.lineWidth = 2;
  placed.forEach(it => {
    const color = it.label === 'err' ? '#a30' : '#0d47a1';
    ctx.strokeStyle = '#fff';
    ctx.fillStyle = color;
    ctx.strokeText(it.label, px + 64, it.y + 3);
    ctx.fillText(it.label, px + 64, it.y + 3);
  });
}

function sptSvg(px, yAt, rows) {
  if (!rows.length) return '';
  const placed = placeSptLabels(rows, yAt, 9);
  let body = '';
  placed.forEach(it => {
    const fill = it.label === 'err' ? '#a30' : '#0d47a1';
    body += `<text x="${(px + 72).toFixed(1)}" y="${(it.y + 3).toFixed(1)}" font-family="Tahoma" font-size="8" fill="${fill}" stroke="#fff" stroke-width="2" paint-order="stroke">${csEscapeXml(it.label)}</text>`;
  });
  return body;
}

async function xlsxRows(buf, wanted) {
  const zip = await readXlsx(buf);
  const SS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const wbXml = await zip.read('xl/workbook.xml');
  const relXml = await zip.read('xl/_rels/workbook.xml.rels');
  if (!wbXml || !relXml) throw new Error('This workbook has no sheet list.');
  const wb = new DOMParser().parseFromString(wbXml, 'application/xml');
  const rels = new DOMParser().parseFromString(relXml, 'application/xml');
  const want = String(wanted || '').replace(/\s+/g, '').toLowerCase();
  let rid = '';
  const sheets = xmlNodes(wb, 'sheet');
  for (let i = 0; i < sheets.length; i++) {
    const name = (sheets[i].getAttribute('name') || '').replace(/\s+/g, '').toLowerCase();
    if (name === want) {
      rid = sheets[i].getAttributeNS(REL, 'id') || '';
      if (!rid) {
        const attrs = sheets[i].attributes;
        for (let a = 0; a < attrs.length; a++) {
          if (attrs[a].localName === 'id') rid = attrs[a].value;
        }
      }
    }
  }
  if (!rid) throw new Error('No ' + wanted + ' sheet in this workbook.');
  let target = '';
  const relNodes = xmlNodes(rels, 'Relationship');
  for (let i = 0; i < relNodes.length; i++) {
    if (relNodes[i].getAttribute('Id') === rid) target = relNodes[i].getAttribute('Target') || '';
  }
  if (!target) throw new Error(wanted + ' sheet is missing from the file.');
  const sheetPath = target.charAt(0) === '/' ? target.replace(/^\//, '') : ('xl/' + target.replace(/^\//, ''));
  const sheetXml = await zip.read(sheetPath);
  if (!sheetXml) throw new Error('Could not read the ' + wanted + ' sheet.');
  const ss = [];
  const ssXml = await zip.read('xl/sharedStrings.xml');
  if (ssXml) {
    const ssDoc = new DOMParser().parseFromString(ssXml, 'application/xml');
    const items = xmlNodes(ssDoc, 'si');
    for (let i = 0; i < items.length; i++) {
      const ts = items[i].getElementsByTagNameNS(SS, 't');
      let text = '';
      for (let t = 0; t < ts.length; t++) text += ts[t].textContent || '';
      ss.push(text);
    }
  }
  const sheet = new DOMParser().parseFromString(sheetXml, 'application/xml');
  const rows = xmlNodes(sheet, 'row');
  const out = [];
  for (let r = 0; r < rows.length; r++) {
    const map = {};
    const cells = rows[r].getElementsByTagNameNS(SS, 'c');
    for (let i = 0; i < cells.length; i++) {
      const ref = cells[i].getAttribute('r') || '';
      const col = ref.replace(/[0-9]/g, '');
      const kind = cells[i].getAttribute('t') || '';
      let val = '';
      if (kind === 'inlineStr') {
        const t = cells[i].getElementsByTagNameNS(SS, 't')[0];
        val = t ? (t.textContent || '') : '';
      } else {
        const v = cells[i].getElementsByTagNameNS(SS, 'v')[0];
        val = v ? (v.textContent || '') : '';
        if (kind === 's') val = ss[parseInt(val, 10)] || '';
      }
      map[col] = val;
    }
    out.push(map);
  }
  return out;
}

function sptFieldKey(name) {
  const s = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (s === 'pointid' || s === 'point' || s === 'boring' || s === 'holeid') return 'boring';
  if (s === 'depth') return 'depth';
  if (s === 'length') return 'length';
  if (s === 'type' || s === 'sampletype') return 'type';
  if (s === 'blows1st' || s === 'blows1' || s === 'blow1') return 'b1';
  if (s === 'blows2nd' || s === 'blows2' || s === 'blow2') return 'b2';
  if (s === 'blows3rd' || s === 'blows3' || s === 'blow3') return 'b3';
  if (s === 'pocketpen' || s === 'pocketpenetrometer' || s === 'pp' || s === 'qp') return 'pp';
  return '';
}

async function parseSampleSpt(buf) {
  const rows = await xlsxRows(buf, 'SAMPLE');
  let header = null;
  let headerRow = -1;
  for (let r = 0; r < rows.length && r < 8 && !header; r++) {
    const map = {};
    Object.keys(rows[r]).forEach(col => {
      const key = sptFieldKey(rows[r][col]);
      if (key) map[key] = col;
    });
    if (map.boring && map.depth && map.b2 && map.b3) {
      header = map;
      headerRow = r;
    }
  }
  if (!header) throw new Error('SAMPLE sheet is missing PointID, Depth, Blows_2nd, or Blows_3rd.');
  const parsed = [];
  for (let r = headerRow + 1; r < rows.length; r++) {
    const cells = rows[r];
    const boring = String(cells[header.boring] || '').trim();
    const top = parseFloat(cells[header.depth]);
    if (!boring || !isFinite(top)) continue;
    const type = header.type ? String(cells[header.type] || '').trim() : '';
    if (type && !/^ss\b/i.test(type) && !/^spt\b/i.test(type)) continue;
    const b1 = header.b1 ? cells[header.b1] : '';
    const b2 = cells[header.b2];
    const b3 = cells[header.b3];
    const label = sptLabel(b1, b2, b3);
    if (!label) continue;
    const len = header.length ? parseFloat(cells[header.length]) : NaN;
    const bottom = (isFinite(len) && len > 0 && len < 8)
      ? Math.round((top + len) * 100) / 100
      : top;
    parsed.push({ boring: boring, depth: bottom, label: label });
  }
  return parsed;
}

async function importSptFile(file) {
  const el = document.getElementById('cs-spt-status');
  if (el) {
    el.style.color = '#555';
    el.textContent = 'Reading ' + file.name + '…';
  }
  try {
    const rows = await parseSampleSpt(await file.arrayBuffer());
    if (!rows.length) throw new Error('SAMPLE sheet has no split-spoon blows.');
    window.csTool.spt = rows;
    window.csTool.sptFile = file.name.replace(/\.xlsx$/i, '');
    updateSptStatus();
    refreshPlotIfVisible();
  } catch (err) {
    if (el) {
      el.style.color = '#a30';
      el.textContent = err && err.message ? err.message : 'Could not read that file.';
    }
  }
}

function strengthLayout() {
  const cs = window.csTool;
  const p = cs.plots || {};
  const all = [
    { id: 'n', title: 'N', color: '#0d47a1', err: true, list: cs.spt },
    { id: 'qp', title: 'qp', color: '#00695c', list: cs.qp },
    { id: 'wc', title: 'wc', color: '#e65100', list: cs.wc },
    { id: 'atterberg', title: 'PL-LL', color: '#2e7d32', list: cs.atterberg },
    { id: 'qu', title: 'UCT', color: '#6a1b9a', list: cs.qu }
  ];
  return all.filter(s => p[s.id] && (s.list || []).length);
}

function rowsForSeries(b, list) {
  const key = normBoringName(b && b.name);
  if (!key) return [];
  return (list || []).filter(r => normBoringName(r.boring) === key && isFinite(r.depth) && r.label);
}

function plottedPointDepths(b) {
  const depths = [];
  strengthLayout().forEach(col => {
    rowsForSeries(b, col.list).forEach(r => depths.push(r.depth));
  });
  return depths;
}

function strengthXs(b, px, base, fontPx) {
  const gap = 1;
  const charW = fontPx * 0.62;
  let x = px + base;
  return strengthLayout().map(col => {
    const at = x;
    let n = col.title.length;
    rowsForSeries(b, col.list).forEach(r => {
      const len = String(r.label || '').length;
      if (len > n) n = len;
    });
    x += Math.max(fontPx * 0.7, n * charW) + gap;
    return at;
  });
}

function drawStrength(ctx, b, px, yAt, gy, base) {
  const cols = strengthLayout();
  if (!cols.length) return;
  const xs = strengthXs(b, px, base, 8);
  ctx.save();
  ctx.font = '8px Tahoma';
  ctx.textAlign = 'left';
  ctx.lineWidth = 2;
  cols.forEach((col, i) => {
    const x = xs[i];
    ctx.strokeStyle = '#fff';
    ctx.fillStyle = col.color;
    ctx.strokeText(col.title, x, gy + 9);
    ctx.fillText(col.title, x, gy + 9);
    const placed = placeSptLabels(rowsForSeries(b, col.list), yAt, 8, gy + 13);
    placed.forEach(it => {
      const color = (col.err && it.label === 'err') ? '#a30' : col.color;
      ctx.strokeStyle = '#fff';
      ctx.fillStyle = color;
      ctx.strokeText(it.label, x, it.y + 3);
      ctx.fillText(it.label, x, it.y + 3);
    });
  });
  ctx.restore();
}

function strengthSvg(b, px, yAt, gy, base) {
  const cols = strengthLayout();
  const xs = strengthXs(b, px, base, 8);
  let body = '';
  cols.forEach((col, i) => {
    const x = xs[i];
    body += `<text x="${x.toFixed(1)}" y="${(gy + 9).toFixed(1)}" font-family="Tahoma" font-size="8" fill="${col.color}" stroke="#fff" stroke-width="2" paint-order="stroke">${csEscapeXml(col.title)}</text>`;
    const placed = placeSptLabels(rowsForSeries(b, col.list), yAt, 8, gy + 13);
    placed.forEach(it => {
      const fill = (col.err && it.label === 'err') ? '#a30' : col.color;
      body += `<text x="${x.toFixed(1)}" y="${(it.y + 3).toFixed(1)}" font-family="Tahoma" font-size="8" fill="${fill}" stroke="#fff" stroke-width="2" paint-order="stroke">${csEscapeXml(it.label)}</text>`;
    });
  });
  return body;
}

function formatReading(raw, digits) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  const m = s.match(/^([<>])\s*([+-]?\d+(?:\.\d+)?)$/);
  const prefix = m ? m[1] : '';
  const num = parseFloat(m ? m[2] : s);
  if (!isFinite(num)) return '';
  let t = num.toFixed(digits);
  t = t.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return prefix + t;
}

function sheetHeader(rows, fieldKey, required) {
  for (let r = 0; r < rows.length && r < 8; r++) {
    const map = {};
    Object.keys(rows[r]).forEach(col => {
      const key = fieldKey(rows[r][col]);
      if (key && !map[key]) map[key] = col;
    });
    if (required.every(k => map[k])) return { map: map, headerRow: r };
  }
  return null;
}

function lithologyFromRows(rows) {
  function fieldKey(name) {
    const s = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (s === 'pointid' || s === 'point' || s === 'boring' || s === 'holeid') return 'boring';
    if (s === 'depth' || s === 'top' || s === 'depthtop') return 'top';
    if (s === 'bottom' || s === 'base' || s === 'depthbottom') return 'bottom';
    if (s === 'texture' || s === 'texturalclassification') return 'texture';
    if (s === 'aashto') return 'aashto';
    if (s === 'labnumber' || s === 'labno' || s === 'lab') return 'lab';
    return '';
  }
  const found = sheetHeader(rows, fieldKey, ['boring', 'top', 'bottom']);
  if (!found) return [];
  const header = found.map;
  const parsed = [];
  for (let r = found.headerRow + 1; r < rows.length; r++) {
    const cells = rows[r];
    const boring = String(cells[header.boring] || '').trim();
    const top = parseFloat(cells[header.top]);
    const bottom = parseFloat(cells[header.bottom]);
    if (!boring || !isFinite(top) || !isFinite(bottom)) continue;
    let lab = header.lab ? String(cells[header.lab] || '').trim() : '';
    if (/^\d+\.0+$/.test(lab)) lab = lab.replace(/\.0+$/, '');
    parsed.push({
      boring: boring,
      top: top,
      bottom: bottom,
      texture: header.texture ? String(cells[header.texture] || '').trim() : '',
      aashto: header.aashto ? String(cells[header.aashto] || '').trim() : '',
      lab: lab
    });
  }
  return parsed;
}

function sampleFromRows(rows) {
  const found = sheetHeader(rows, sptFieldKey, ['boring', 'depth']);
  if (!found) return { spt: [], qp: [] };
  const header = found.map;
  const spt = [];
  const qp = [];
  for (let r = found.headerRow + 1; r < rows.length; r++) {
    const cells = rows[r];
    const boring = String(cells[header.boring] || '').trim();
    const top = parseFloat(cells[header.depth]);
    if (!boring || !isFinite(top)) continue;
    if (header.pp) {
      const pen = formatReading(cells[header.pp], 2);
      if (pen) qp.push({ boring: boring, depth: top, label: pen });
    }
    if (header.b2 && header.b3) {
      const type = header.type ? String(cells[header.type] || '').trim() : '';
      if (!type || /^ss\b/i.test(type) || /^spt\b/i.test(type)) {
        const label = sptLabel(header.b1 ? cells[header.b1] : '', cells[header.b2], cells[header.b3]);
        if (label) {
          const len = header.length ? parseFloat(cells[header.length]) : NaN;
          const bottom = (isFinite(len) && len > 0 && len < 8) ? Math.round((top + len) * 100) / 100 : top;
          spt.push({ boring: boring, depth: bottom, label: label });
        }
      }
    }
  }
  return { spt: spt, qp: qp };
}

function atterbergFromRows(rows) {
  function fieldKey(name) {
    const s = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (s === 'pointid' || s === 'boring' || s === 'holeid') return 'boring';
    if (s === 'depth') return 'depth';
    if (s === 'liquidlimit' || s === 'll') return 'll';
    if (s === 'plasticlimit' || s === 'pl') return 'pl';
    return '';
  }
  const found = sheetHeader(rows, fieldKey, ['boring', 'depth']);
  if (!found || (!found.map.ll && !found.map.pl)) return [];
  const header = found.map;
  const parsed = [];
  for (let r = found.headerRow + 1; r < rows.length; r++) {
    const cells = rows[r];
    const boring = String(cells[header.boring] || '').trim();
    const depth = parseFloat(cells[header.depth]);
    if (!boring || !isFinite(depth)) continue;
    const pl = header.pl ? formatReading(cells[header.pl], 1) : '';
    const ll = header.ll ? formatReading(cells[header.ll], 1) : '';
    if (!pl && !ll) continue;
    parsed.push({ boring: boring, depth: depth, label: (pl || '—') + '-' + (ll || '—') });
  }
  return parsed;
}

function wcFromRows(rows) {
  function fieldKey(name) {
    const s = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (s === 'pointid' || s === 'boring' || s === 'holeid') return 'boring';
    if (s === 'depth') return 'depth';
    if (s === 'watercontent' || s === 'wc' || s === 'moisturecontent') return 'wc';
    return '';
  }
  const found = sheetHeader(rows, fieldKey, ['boring', 'depth', 'wc']);
  if (!found) return [];
  const header = found.map;
  const parsed = [];
  for (let r = found.headerRow + 1; r < rows.length; r++) {
    const cells = rows[r];
    const boring = String(cells[header.boring] || '').trim();
    const depth = parseFloat(cells[header.depth]);
    const label = formatReading(cells[header.wc], 1);
    if (!boring || !isFinite(depth) || !label) continue;
    parsed.push({ boring: boring, depth: depth, label: label });
  }
  return parsed;
}

function quFromRows(rows) {
  function fieldKey(name) {
    const s = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (s === 'pointid' || s === 'boring' || s === 'holeid') return 'boring';
    if (s === 'depth') return 'depth';
    if (s === 'strength' || s === 'qu' || s === 'unconfined' || s === 'unconfinedstrength') return 'qu';
    return '';
  }
  const found = sheetHeader(rows, fieldKey, ['boring', 'depth', 'qu']);
  if (!found) return [];
  const header = found.map;
  const parsed = [];
  for (let r = found.headerRow + 1; r < rows.length; r++) {
    const cells = rows[r];
    const boring = String(cells[header.boring] || '').trim();
    const depth = parseFloat(cells[header.depth]);
    const label = formatReading(cells[header.qu], 2);
    if (!boring || !isFinite(depth) || !label) continue;
    parsed.push({ boring: boring, depth: depth, label: label });
  }
  return parsed;
}

async function readGintBook(buf) {
  const zip = await readXlsx(buf);
  const SS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const wanted = { lithology: 1, sample: 1, atterberg: 1, wcdensity: 1, unconfcompr: 1 };
  const wbXml = await zip.read('xl/workbook.xml');
  const relXml = await zip.read('xl/_rels/workbook.xml.rels');
  if (!wbXml || !relXml) throw new Error('This workbook has no sheet list.');
  const wb = new DOMParser().parseFromString(wbXml, 'application/xml');
  const rels = new DOMParser().parseFromString(relXml, 'application/xml');
  const relNodes = xmlNodes(rels, 'Relationship');
  const byId = {};
  for (let i = 0; i < relNodes.length; i++) byId[relNodes[i].getAttribute('Id')] = relNodes[i].getAttribute('Target') || '';
  const ss = [];
  const ssXml = await zip.read('xl/sharedStrings.xml');
  if (ssXml) {
    const ssDoc = new DOMParser().parseFromString(ssXml, 'application/xml');
    const items = xmlNodes(ssDoc, 'si');
    for (let i = 0; i < items.length; i++) {
      const ts = items[i].getElementsByTagNameNS(SS, 't');
      let text = '';
      for (let t = 0; t < ts.length; t++) text += ts[t].textContent || '';
      ss.push(text);
    }
  }
  const book = { extra: [] };
  const sheets = xmlNodes(wb, 'sheet');
  for (let i = 0; i < sheets.length; i++) {
    const title = sheets[i].getAttribute('name') || '';
    const key = title.replace(/\s+/g, '').toLowerCase();
    let rid = sheets[i].getAttributeNS(REL, 'id') || '';
    if (!rid) {
      const attrs = sheets[i].attributes;
      for (let a = 0; a < attrs.length; a++) if (attrs[a].localName === 'id') rid = attrs[a].value;
    }
    const target = byId[rid] || '';
    if (!target) continue;
    const sheetPath = target.charAt(0) === '/' ? target.replace(/^\//, '') : ('xl/' + target.replace(/^\//, ''));
    const sheetXml = await zip.read(sheetPath);
    if (!sheetXml) continue;
    const sheet = new DOMParser().parseFromString(sheetXml, 'application/xml');
    const rows = xmlNodes(sheet, 'row');
    const out = [];
    for (let r = 0; r < rows.length; r++) {
      const map = {};
      const cells = rows[r].getElementsByTagNameNS(SS, 'c');
      for (let c = 0; c < cells.length; c++) {
        const ref = cells[c].getAttribute('r') || '';
        const col = ref.replace(/[0-9]/g, '');
        const kind = cells[c].getAttribute('t') || '';
        let val = '';
        if (kind === 'inlineStr') {
          const t = cells[c].getElementsByTagNameNS(SS, 't')[0];
          val = t ? (t.textContent || '') : '';
        } else {
          const v = cells[c].getElementsByTagNameNS(SS, 'v')[0];
          val = v ? (v.textContent || '') : '';
          if (kind === 's') val = ss[parseInt(val, 10)] || '';
        }
        map[col] = val;
      }
      out.push(map);
    }
    if (wanted[key]) book[key] = out;
    else book.extra.push({ key: key, rows: out });
  }
  return book;
}

const GINT_PLOTS = [
  { id: 'lithology', label: 'Lithology' },
  { id: 'n', label: 'N' },
  { id: 'qp', label: 'qp' },
  { id: 'wc', label: 'wc' },
  { id: 'atterberg', label: 'PL-LL' },
  { id: 'qu', label: 'UCT' }
];

function gintHas(id) {
  const cs = window.csTool;
  if (id === 'lithology') return (cs.lithology || []).length > 0;
  if (id === 'n') return (cs.spt || []).length > 0;
  if (id === 'qp') return (cs.qp || []).length > 0;
  if (id === 'wc') return (cs.wc || []).length > 0;
  if (id === 'atterberg') return (cs.atterberg || []).length > 0;
  if (id === 'qu') return (cs.qu || []).length > 0;
  return false;
}

function paintGintOptions() {
  const box = document.getElementById('cs-gint-options');
  if (!box) return;
  const cs = window.csTool;
  const opts = GINT_PLOTS.filter(o => gintHas(o.id));
  if (!opts.length) {
    box.innerHTML = '';
    return;
  }
  box.innerHTML = opts.map(o => {
    const on = cs.plots && cs.plots[o.id];
    return `<label style="margin-right:8px; white-space:nowrap;"><input type="checkbox" data-plot="${o.id}" ${on ? 'checked' : ''}> ${o.label}</label>`;
  }).join('');
  box.querySelectorAll('input').forEach(inp => {
    inp.onchange = () => {
      cs.plots = cs.plots || {};
      cs.plots[inp.getAttribute('data-plot')] = inp.checked;
      refreshPlotIfVisible();
    };
  });
}

function updateGintStatus() {
  const el = document.getElementById('cs-gint-status');
  if (!el) return;
  const cs = window.csTool;
  if (!cs.gintFile) {
    el.textContent = '';
    el.style.color = '#555';
    return;
  }
  const bits = [];
  if (gintHas('lithology')) bits.push('Lithology ' + cs.lithology.length);
  if (gintHas('n')) bits.push('N ' + cs.spt.length);
  if (gintHas('qp')) bits.push('qp ' + cs.qp.length);
  if (gintHas('wc')) bits.push('wc ' + cs.wc.length);
  if (gintHas('atterberg')) bits.push('PL-LL ' + cs.atterberg.length);
  if (gintHas('qu')) bits.push('UCT ' + cs.qu.length);
  const errs = (cs.spt || []).filter(r => r.label === 'err').length;
  el.style.color = '#555';
  el.textContent = cs.gintFile + ' · ' + bits.join(' · ') + (errs ? ' · ' + errs + ' N err' : '');
}

function clearGintImport() {
  const cs = window.csTool;
  cs.lithology = [];
  cs.lithologyFile = '';
  cs.spt = [];
  cs.sptFile = '';
  cs.qp = [];
  cs.wc = [];
  cs.atterberg = [];
  cs.qu = [];
  cs.plots = {};
  cs.gintFile = '';
  paintGintOptions();
  updateGintStatus();
  refreshPlotIfVisible();
}

function customFieldKey(name) {
  const s = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (s === 'pointid' || s === 'point' || s === 'boring' || s === 'holeid' || s === 'boringid') return 'boring';
  if (s === 'depth' || s === 'top' || s === 'depthtop') return 'depth';
  if (s === 'bottom' || s === 'base' || s === 'depthbottom' || s === 'to') return 'bottom';
  if (s === 'length') return 'length';
  if (s === 'texture' || s === 'texturalclassification') return 'texture';
  if (s === 'aashto') return 'aashto';
  if (s === 'labnumber' || s === 'labno' || s === 'lab') return 'lab';
  if (s === 'type' || s === 'sampletype') return 'type';
  if (s === 'blows1st' || s === 'blows1' || s === 'blow1') return 'b1';
  if (s === 'blows2nd' || s === 'blows2' || s === 'blow2') return 'b2';
  if (s === 'blows3rd' || s === 'blows3' || s === 'blow3') return 'b3';
  if (s === 'n' || s === 'nvalue' || s === 'sptn' || s === 'sptnvalue') return 'n';
  if (s === 'pocketpen' || s === 'pocketpenetrometer' || s === 'pp' || s === 'qp') return 'pp';
  if (s === 'liquidlimit' || s === 'll') return 'll';
  if (s === 'plasticlimit' || s === 'pl') return 'pl';
  if (s === 'watercontent' || s === 'wc' || s === 'moisturecontent') return 'wc';
  if (s === 'strength' || s === 'qu' || s === 'uct' || s === 'unconfined' || s === 'unconfinedstrength') return 'qu';
  return '';
}

function nAsTyped(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  if (/^err$/i.test(s)) return 'err';
  const ref = s.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (ref) return ref[1].replace(/\.0+$/, '') + '/' + ref[2].replace(/\.0+$/, '');
  return formatReading(s, 1) || s;
}

function customFromRows(rows) {
  const found = sheetHeader(rows, customFieldKey, ['boring', 'depth']);
  if (!found) return null;
  const header = found.map;
  const dataKeys = ['bottom', 'texture', 'aashto', 'lab', 'b1', 'b2', 'b3', 'n', 'pp', 'll', 'pl', 'wc', 'qu'];
  if (!dataKeys.some(k => header[k])) return null;
  const out = { lithology: [], spt: [], qp: [], wc: [], atterberg: [], qu: [] };
  for (let r = found.headerRow + 1; r < rows.length; r++) {
    const cells = rows[r];
    const boring = String(cells[header.boring] || '').trim();
    const top = parseFloat(cells[header.depth]);
    if (!boring || !isFinite(top)) continue;
    const len = header.length ? parseFloat(cells[header.length]) : NaN;
    const bottom = (isFinite(len) && len > 0 && len < 8) ? Math.round((top + len) * 100) / 100 : top;
    const texture = header.texture ? String(cells[header.texture] || '').trim() : '';
    const aashto = header.aashto ? String(cells[header.aashto] || '').trim() : '';
    let lab = header.lab ? String(cells[header.lab] || '').trim() : '';
    if (/^\d+\.0+$/.test(lab)) lab = lab.replace(/\.0+$/, '');
    const layerBottom = header.bottom ? parseFloat(cells[header.bottom]) : NaN;
    if ((texture || aashto || lab) && isFinite(layerBottom)) {
      out.lithology.push({ boring: boring, top: top, bottom: layerBottom, texture: texture, aashto: aashto, lab: lab });
    } else if (texture || aashto || lab) {
      out.lithology.push({ boring: boring, top: top, bottom: top, texture: texture, aashto: aashto, lab: lab });
    }
    const type = header.type ? String(cells[header.type] || '').trim() : '';
    const blowsOk = !type || /^ss\b/i.test(type) || /^spt\b/i.test(type);
    if (blowsOk && header.b2 && header.b3 && (String(cells[header.b2] || '').trim() || String(cells[header.b3] || '').trim() || (header.b1 && String(cells[header.b1] || '').trim()))) {
      const label = sptLabel(header.b1 ? cells[header.b1] : '', cells[header.b2], cells[header.b3]);
      if (label) out.spt.push({ boring: boring, depth: bottom, label: label });
    } else if (header.n) {
      const label = nAsTyped(cells[header.n]);
      if (label) out.spt.push({ boring: boring, depth: bottom, label: label });
    }
    if (header.pp) {
      const pen = formatReading(cells[header.pp], 2);
      if (pen) out.qp.push({ boring: boring, depth: top, label: pen });
    }
    if (header.wc) {
      const water = formatReading(cells[header.wc], 1);
      if (water) out.wc.push({ boring: boring, depth: top, label: water });
    }
    if (header.ll || header.pl) {
      const pl = header.pl ? formatReading(cells[header.pl], 1) : '';
      const ll = header.ll ? formatReading(cells[header.ll], 1) : '';
      if (pl || ll) out.atterberg.push({ boring: boring, depth: top, label: (pl || '—') + '-' + (ll || '—') });
    }
    if (header.qu) {
      const strength = formatReading(cells[header.qu], 2);
      if (strength) out.qu.push({ boring: boring, depth: top, label: strength });
    }
  }
  return out;
}

function takeCustom(book) {
  const named = !!(book.lithology || book.sample || book.atterberg || book.wcdensity || book.unconfcompr);
  const out = { lithology: [], spt: [], qp: [], wc: [], atterberg: [], qu: [] };
  let sawHeader = false;
  (book.extra || []).forEach(sheet => {
    if (sheet.key === 'notes' || sheet.key === 'note') return;
    if (named && sheet.key !== 'custom' && sheet.key !== 'profile' && sheet.key !== 'input') return;
    const got = customFromRows(sheet.rows);
    if (!got) return;
    sawHeader = true;
    ['lithology', 'spt', 'qp', 'wc', 'atterberg', 'qu'].forEach(k => out[k].push.apply(out[k], got[k]));
  });
  out.sawHeader = sawHeader;
  return out;
}

async function importGintFile(file) {
  const el = document.getElementById('cs-gint-status');
  if (el) {
    el.style.color = '#555';
    el.textContent = 'Reading ' + file.name + '…';
  }
  try {
    const isCsv = /\.csv$/i.test(file.name || '') || /csv/i.test(file.type || '');
    let lith = [];
    let spt = [];
    let qp = [];
    let att = [];
    let wc = [];
    let qu = [];
    let sawHeader = false;
    if (isCsv) {
      const got = customFromRows(csvToRows(await file.text()));
      if (!got) throw new Error('CSV needs Boring, Depth, and one data column.');
      sawHeader = true;
      lith = got.lithology;
      spt = got.spt;
      qp = got.qp;
      att = got.atterberg;
      wc = got.wc;
      qu = got.qu;
    } else {
      const book = await readGintBook(await file.arrayBuffer());
      lith = book.lithology ? lithologyFromRows(book.lithology) : [];
      const sample = book.sample ? sampleFromRows(book.sample) : { spt: [], qp: [] };
      spt = sample.spt;
      qp = sample.qp;
      att = book.atterberg ? atterbergFromRows(book.atterberg) : [];
      wc = book.wcdensity ? wcFromRows(book.wcdensity) : [];
      qu = book.unconfcompr ? quFromRows(book.unconfcompr) : [];
      sawHeader = !!(book.lithology || book.sample || book.atterberg || book.wcdensity || book.unconfcompr);
      const extra = takeCustom(book);
      if (extra.sawHeader) sawHeader = true;
      lith = lith.concat(extra.lithology);
      spt = spt.concat(extra.spt);
      qp = qp.concat(extra.qp);
      att = att.concat(extra.atterberg);
      wc = wc.concat(extra.wc);
      qu = qu.concat(extra.qu);
    }
    if (!lith.length && !spt.length && !qp.length && !att.length && !wc.length && !qu.length) {
      throw new Error(sawHeader
        ? 'Headers only. Add data rows and import again.'
        : 'No lithology, sample, Atterberg, water content, strength, or Custom sheet.');
    }
    const cs = window.csTool;
    const prev = cs.plots || {};
    cs.lithology = lith;
    cs.spt = spt;
    cs.qp = qp;
    cs.wc = wc;
    cs.atterberg = att;
    cs.qu = qu;
    cs.gintFile = file.name.replace(/\.(xlsx|csv)$/i, '');
    cs.lithologyFile = cs.gintFile;
    cs.sptFile = cs.gintFile;
    const next = {};
    GINT_PLOTS.forEach(o => {
      if (!gintHas(o.id)) return;
      next[o.id] = (prev[o.id] != null) ? !!prev[o.id] : true;
    });
    cs.plots = next;
    paintGintOptions();
    updateGintStatus();
    refreshPlotIfVisible();
  } catch (err) {
    if (el) {
      el.style.color = '#a30';
      el.textContent = err && err.message ? err.message : 'Could not read that file.';
    }
  }
}

function resetCrossSection() {
  window.csTool.borings = [];
  window.csTool.labRows = [];
  window.csTool.labClassText = '';
  window.csTool.labClasses = [];
  window.csTool.labClassSkipped = 0;
  window.csTool.lithology = [];
  window.csTool.lithologyFile = '';
  window.csTool.spt = [];
  window.csTool.sptFile = '';
  window.csTool.qp = [];
  window.csTool.wc = [];
  window.csTool.atterberg = [];
  window.csTool.qu = [];
  window.csTool.plots = {};
  window.csTool.gintFile = '';
  window.csTool.groundProfile = null;
  window.csSelecting = false;
  unbindKMZMarkers();
  if (selectionLine && window.map) {
  window.map.removeLayer(selectionLine);
  selectionLine = null;
}

  // Remove any KMZ layers that were added
  if (window.layerDefs && window.map) {
    Object.keys(window.layerDefs).forEach(id => {
      if (!id.startsWith('kmz-')) return;
      const def = window.layerDefs[id];
      if (def.layer && window.map.hasLayer(def.layer)) {
        window.map.removeLayer(def.layer);
      }
      delete window.layerDefs[id];
    });
  }
}
  // ---------- SOIL MAP PROFILE ----------
  // Published SSURGO typical horizons, drawn by elevation. Not a boring log.
  window.soilSelecting = false;
  let soilBound = [];
  let soilLine = null;
  let soilQueue = Promise.resolve();

  window.soilTool = window.soilTool || {
    points: [],
    mode: 'straight',
    hScale: 20,
    vScale: 5,
    demSpacing: 10,
    startingStation: 0,
    startingStationText: '0+00',
    groundProfile: null,
    show: { aashto: true, uscs: true, llpl: true, texture: true, om: true },
    previewSheet: 0
  };

  const SOIL_NOTE = 'Beta. Published typical horizons for the map unit, placed by elevation. Not laboratory tests at these points, and not a substitute for a site investigation.';

  function soilFeetBetween(a, b) {
    if (!a || !b) return 0;
    if (window.turf) {
      return turf.length(turf.lineString([[a.lng, a.lat], [b.lng, b.lat]]), { units: 'feet' });
    }
    if (window.map && window.map.distance) return window.map.distance(a, b) * 3.28084;
    const rad = Math.PI / 180;
    const p1 = a.lat * rad;
    const p2 = b.lat * rad;
    const dp = (b.lat - a.lat) * rad;
    const dl = (b.lng - a.lng) * rad;
    const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return 2 * 20902231 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function soilComputeX() {
    const tool = window.soilTool;
    const pts = tool.points;
    if (!pts.length) return;
    if (tool.mode === 'station') {
      pts.forEach(p => { p.x = stationToFeet(p.station || tool.startingStationText || '0+00'); });
      return;
    }
    let cum = parseFloat(tool.startingStation) || 0;
    pts.forEach((p, i) => {
      if (i === 0) p.x = cum;
      else {
        cum += soilFeetBetween(pts[i - 1].latlng, p.latlng);
        p.x = Math.round(cum);
      }
    });
  }

  function spellHorizon(code) {
    const raw = String(code || '').trim();
    if (!raw) return '';
    const bare = raw.replace(/\d+$/, '');
    const exact = bare.toLowerCase();
    if (exact === 'lco') return 'Coprogenous earth';
    if (exact === 'lca') return 'Marl';
    if (exact === 'ldi') return 'Diatomaceous earth';
    const master = { O: 'Organic', A: 'Surface', E: 'Eluvial', B: 'Subsoil', C: 'Parent material', R: 'Bedrock', L: 'Limnic', M: 'Root-limiting', W: 'Water' };
    const suffix = {
      a: 'highly decomposed', e: 'moderately decomposed', i: 'slightly decomposed',
      p: 'plowed', g: 'gleyed', t: 'clay accumulation', w: 'weak development',
      k: 'carbonate', n: 'sodium', s: 'sesquioxides', h: 'organic accumulation',
      b: 'buried', c: 'concretions', d: 'dense', f: 'frozen', j: 'jarosite',
      m: 'cemented', q: 'silica', r: 'weathered', ss: 'slickensides',
      v: 'plinthite', x: 'fragipan', y: 'gypsum', z: 'salts', u: 'manufactured',
      co: 'coprogenous earth', ca: 'marl', di: 'diatomaceous earth'
    };
    const m = bare.match(/^([OAEBCRLWM])(.*)$/i);
    if (!m) return raw;
    let rest = m[2];
    const bits = [];
    while (rest) {
      const two = rest.slice(0, 2).toLowerCase();
      const one = rest.slice(0, 1).toLowerCase();
      if (suffix[two]) { bits.push(suffix[two]); rest = rest.slice(2); }
      else if (suffix[one]) { bits.push(suffix[one]); rest = rest.slice(1); }
      else return raw;
    }
    const head = master[m[1].toUpperCase()] || m[1];
    return bits.length ? head + ', ' + bits.join(', ') : head;
  }

  function soilInk(line) {
    if (/^A-\d/.test(line)) return '#1565c0';
    if (/^(GW|GP|GM|GC|SW|SP|SM|SC|ML|CL|OL|MH|CH|OH|PT)(-[A-Z]{2})?$/.test(line)) return '#6a1b9a';
    return '#4e342e';
  }

  function soilLeftLines(h) {
    const show = window.soilTool.show || {};
    const lines = [];
    const spelled = spellHorizon(h.code);
    if (spelled && spelled.toLowerCase() !== String(h.code || '').toLowerCase()) lines.push(spelled);
    if (h.code) lines.push(String(h.code));
    if (show.aashto && h.aashto) lines.push(String(h.aashto));
    if (show.uscs && h.uscs) lines.push(String(h.uscs));
    return lines;
  }

  function soilTrim(n) {
    if (n == null || !isFinite(n)) return '';
    const t = (Math.round(n * 10) / 10).toFixed(1);
    return t.replace(/\.0$/, '');
  }

  function soilLlpl(h) {
    const ll = isFinite(parseFloat(h.ll)) ? parseFloat(h.ll) : null;
    const pi = isFinite(parseFloat(h.pi)) ? parseFloat(h.pi) : null;
    if (ll == null && pi == null) return '';
    if (ll != null && pi != null) return soilTrim(ll) + '-' + soilTrim(ll - pi) + ' (' + soilTrim(pi) + ')';
    if (ll != null) return 'LL ' + soilTrim(ll);
    return 'PI ' + soilTrim(pi);
  }

  function soilTex(h) {
    if (h.sand == null && h.silt == null && h.clay == null) return '';
    const r = v => (v == null || !isFinite(parseFloat(v))) ? '—' : String(Math.round(parseFloat(v)));
    return r(h.sand) + '/' + r(h.silt) + '/' + r(h.clay);
  }

  function soilOm(h) {
    if (h.om == null || !isFinite(parseFloat(h.om))) return '';
    return soilTrim(parseFloat(h.om));
  }

  function soilRightCols(p) {
    const show = window.soilTool.show || {};
    const cols = [];
    const mid = h => (h.topFt + h.botFt) / 2;
    if (show.llpl) cols.push({ title: 'LL-PL', color: '#2e7d32', rows: (p.horizons || []).map(h => ({ depth: mid(h), label: soilLlpl(h) })).filter(r => r.label) });
    if (show.texture) cols.push({ title: 'S/Si/C', color: '#e65100', rows: (p.horizons || []).map(h => ({ depth: mid(h), label: soilTex(h) })).filter(r => r.label) });
    if (show.om) cols.push({ title: 'OM', color: '#00695c', rows: (p.horizons || []).map(h => ({ depth: mid(h), label: soilOm(h) })).filter(r => r.label) });
    return cols.filter(c => c.rows.length || c.title);
  }

  function soilInches(cm) {
    const n = parseFloat(cm);
    if (!isFinite(n)) return null;
    return Math.round(n * 0.3937);
  }

  function soilHorizonsFromTable(table) {
    if (!table || table.length < 2) return null;
    const h = table[0];
    const ix = name => h.indexOf(name);
    const horizons = [];
    let musym = '', muname = '', component = '', pct = '';
    for (let i = 1; i < table.length; i++) {
      const r = table[i];
      if (!musym) {
        musym = r[ix('musym')] || '';
        muname = r[ix('muname')] || '';
        component = r[ix('compname')] || '';
        pct = r[ix('comppct_r')] || '';
      }
      const topIn = soilInches(r[ix('hzdept_r')]);
      const botIn = soilInches(r[ix('hzdepb_r')]);
      if (topIn == null || botIn == null) continue;
      horizons.push({
        code: r[ix('hzname')] || '',
        topIn: topIn,
        botIn: botIn,
        topFt: topIn / 12,
        botFt: botIn / 12,
        ll: r[ix('ll_r')],
        pi: r[ix('pi_r')],
        om: r[ix('om_r')],
        sand: r[ix('sandtotal_r')],
        silt: r[ix('silttotal_r')],
        clay: r[ix('claytotal_r')],
        uscs: r[ix('unifiedcl')] || '',
        aashto: r[ix('aashtocl')] || ''
      });
    }
    horizons.sort((a, b) => a.topFt - b.topFt);
    return { musym: musym, muname: muname, component: component, pct: pct, horizons: horizons };
  }

  async function sdaTable(sql) {
    const url = 'https://sdmdataaccess.sc.egov.usda.gov/tabular/post.rest';
    const body = 'query=' + encodeURIComponent(sql.replace(/\s+/g, ' ').trim()) + '&format=json%2Bcolumnname';
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body
    });
    if (!res.ok) throw new Error('Soil Data Access did not answer.');
    const json = await res.json();
    return json.Table || null;
  }

  async function fetchSoilAt(latlng) {
    const lat = Number(latlng.lat);
    const lng = Number(latlng.lng);
    if (!isFinite(lat) || !isFinite(lng)) return null;
    const wkt = 'point(' + lng.toFixed(6) + ' ' + lat.toFixed(6) + ')';
    const sql = `
      SELECT mu.musym, mu.muname, co.compname, co.comppct_r,
        ch.hzname, ch.hzdept_r, ch.hzdepb_r, ch.ll_r, ch.pi_r, ch.om_r,
        ch.sandtotal_r, ch.silttotal_r, ch.claytotal_r,
        (SELECT TOP 1 cu.unifiedcl FROM chunified cu WHERE cu.chkey = ch.chkey) AS unifiedcl,
        (SELECT TOP 1 ca.aashtocl FROM chaashto ca WHERE ca.chkey = ch.chkey) AS aashtocl
      FROM mapunit mu
      INNER JOIN component co ON co.mukey = mu.mukey AND co.majcompflag = 'Yes'
      INNER JOIN chorizon ch ON ch.cokey = co.cokey
      WHERE mu.mukey IN (SELECT mukey FROM SDA_Get_Mukey_from_intersection_with_WktWgs84('${wkt}'))
      AND co.comppct_r = (
        SELECT MAX(comppct_r) FROM component WHERE mukey = mu.mukey AND majcompflag = 'Yes'
      )
      ORDER BY ch.hzdept_r
    `;
    const table = await sdaTable(sql);
    return soilHorizonsFromTable(table);
  }

  function soilAsk(point) {
    point._soilTry = (point._soilTry || 0) + 1;
    const token = point._soilTry;
    point.soilStatus = 'asking';
    soilPaintList();
    soilQueue = soilQueue.then(async () => {
      await new Promise(r => setTimeout(r, 250));
      if (point._soilTry !== token) return;
      try {
        const soil = await fetchSoilAt(point.latlng);
        if (point._soilTry !== token) return;
        if (!soil || !soil.horizons.length) {
          point.soil = null;
          point.soilStatus = 'none';
        } else {
          point.soil = soil;
          point.horizons = soil.horizons;
          point.soilStatus = 'ok';
        }
      } catch (err) {
        if (point._soilTry !== token) return;
        point.soilStatus = 'fail';
      }
      soilPaintList();
      const status = document.getElementById('soil-status');
      if (status) {
        if (point.soilStatus === 'ok') status.textContent = point.name + ' · ' + (point.soil.musym || '') + ' ' + (point.soil.muname || '');
        else if (point.soilStatus === 'none') status.textContent = 'No soil map unit at ' + point.name + '.';
        else status.textContent = 'Soil Data Access did not answer for ' + point.name + '. Click the point to try again.';
      }
      if (window.currentToolsView === 'results' && window.activeTool === 'soil-profile') drawSoil();
    }).catch(() => {});
  }

  function soilDemLocked(p) {
    return p.elevSource === 'manual' && isFinite(p.groundElev);
  }

  function soilWriteDem(p, elev) {
    if (elev == null || !isFinite(elev) || soilDemLocked(p)) return false;
    if (!window.soilTool.points.includes(p)) return false;
    p.groundElev = elev;
    p.elevSource = 'dem';
    window.soilTool.groundProfile = null;
    soilPaintList();
    return true;
  }

  function soilRequestDem(p, onDone) {
    p._demTry = (p._demTry || 0) + 1;
    const token = p._demTry;
    sampleDEM(p.latlng).then(elev => {
      if (p._demTry !== token) return;
      const wrote = soilWriteDem(p, elev);
      if (onDone) onDone(wrote, elev);
    });
  }

  function addSoilPoint(marker) {
    const tool = window.soilTool;
    let name = 'P-' + (tool.points.length + 1);
    if (marker.getTooltip && marker.getTooltip()) {
      const content = marker.getTooltip().getContent();
      if (content) name = String(content).trim();
    }
    const ll = marker.getLatLng();
    const status = document.getElementById('soil-status');
    const existing = tool.points.find(p => p.latlng && p.latlng.equals && p.latlng.equals(ll));
    if (existing) {
      if (status) status.textContent = 'Reading ' + existing.name + ' again…';
      if (!soilDemLocked(existing)) soilRequestDem(existing, (wrote, elev) => {
        if (wrote && status) status.textContent = existing.name + ' elevation ' + elev + ' ft.';
      });
      soilAsk(existing);
      return;
    }
    const point = {
      name: name,
      latlng: ll,
      station: '',
      groundElev: null,
      elevSource: 'dem',
      horizons: [],
      soil: null,
      soilStatus: 'asking'
    };
    tool.points.push(point);
    tool.groundProfile = null;
    soilPaintList();
    soilUpdateLine();
    if (status) status.textContent = 'Added ' + name + ' (#' + tool.points.length + ')';
    soilRequestDem(point, (wrote, elev) => {
      if (wrote && status && point.soilStatus !== 'asking') status.textContent = name + ' elevation ' + elev + ' ft.';
    });
    soilAsk(point);
  }

  function soilBindMarkers() {
    soilUnbindMarkers();
    if (!window.layerDefs || !window.map) {
      const status = document.getElementById('soil-status');
      if (status) status.textContent = 'No map or layers found.';
      return;
    }
    let count = 0;
    Object.keys(window.layerDefs).forEach(id => {
      if (!id.startsWith('kmz-')) return;
      const def = window.layerDefs[id];
      if (!def.layer || !window.map.hasLayer(def.layer)) return;
      def.layer.eachLayer(layer => {
        if (!layer.getLatLng || !layer.getTooltip || !layer.getTooltip()) return;
        const handler = function (e) {
          if (!window.soilSelecting || window.activeTool !== 'soil-profile') return;
          if (e.originalEvent) L.DomEvent.stopPropagation(e.originalEvent);
          addSoilPoint(layer);
        };
        layer.on('click', handler);
        soilBound.push({ layer: layer, handler: handler });
        count++;
      });
    });
    const status = document.getElementById('soil-status');
    if (status) {
      status.textContent = count
        ? 'Ready — ' + count + ' points. Click them in order. SSURGO stays in the background.'
        : 'No .kmz points found. Add one, or create one in the other tool.';
    }
  }

  function soilUnbindMarkers() {
    soilBound.forEach(({ layer, handler }) => layer.off('click', handler));
    soilBound = [];
  }

  function stopSoilSelecting() {
    window.soilSelecting = false;
    soilUnbindMarkers();
    const btn = document.getElementById('soil-select');
    if (btn) btn.textContent = 'Click points on the map';
  }

  function soilUpdateLine() {
    if (soilLine && window.map) {
      window.map.removeLayer(soilLine);
      soilLine = null;
    }
    const pts = window.soilTool.points;
    if (!window.map || pts.length < 2 || !window.L) return;
    soilLine = L.polyline(pts.map(p => p.latlng), {
      color: '#2e7d32',
      weight: 3,
      opacity: 0.85,
      dashArray: '6 4'
    }).addTo(window.map);
  }

  function soilPaintList() {
    const list = document.getElementById('soil-list');
    if (!list) return;
    const tool = window.soilTool;
    if (!tool.points.length) {
      list.innerHTML = '<em style="color:#888;">No points selected.</em>';
      return;
    }
    list.innerHTML = tool.points.map((p, i) => {
      const unit = p.soil ? ((p.soil.musym || '') + ' ' + (p.soil.muname || '')).trim() : (p.soilStatus === 'asking' ? 'Asking Web Soil Survey…' : (p.soilStatus === 'fail' ? 'Survey did not answer' : 'No map unit'));
      const elev = p.groundElev == null || !isFinite(p.groundElev) ? '' : p.groundElev;
      return `<div style="margin-bottom:6px;">
        <strong>${i + 1}. ${p.name}</strong>
        <span style="color:#555;"> ${unit}</span><br>
        <input data-i="${i}" data-f="station" value="${p.station || ''}" placeholder="sta" style="width:64px;">
        <input data-i="${i}" data-f="elev" type="number" step="0.1" value="${elev}" placeholder="DEM" style="width:72px;"> ft
      </div>`;
    }).join('');
    list.querySelectorAll('input').forEach(inp => {
      inp.onchange = () => {
        const p = tool.points[Number(inp.dataset.i)];
        if (!p) return;
        if (inp.dataset.f === 'station') p.station = inp.value;
        if (inp.dataset.f === 'elev') {
          const n = parseFloat(inp.value);
          p.groundElev = isFinite(n) ? n : null;
          p.elevSource = 'manual';
          tool.groundProfile = null;
        }
      };
    });
  }

  function renderSoilSettings(sidebar) {
    const tool = window.soilTool;
    const show = tool.show || {};
    const box = (id, label) => `<label style="margin-right:8px; white-space:nowrap;"><input type="checkbox" data-soil="${id}" ${show[id] ? 'checked' : ''}> ${label}</label>`;
    sidebar.innerHTML = `
      <div style="padding:10px; font-size:13px;">
        <h3 style="margin:0 0 8px 0;">Soil Map Profile (beta)</h3>
        <p style="color:#555; font-size:12px; margin:0 0 8px 0;">
          Add a .kmz, or use points already on the map. SSURGO can stay on. Clicks stay on the points. Each point asks Soil Data Access for the published typical profile.
        </p>
        <div style="margin-bottom:8px;">
          <button id="soil-add-kmz" style="width:100%; padding:6px;">Add .kmz</button>
          <input type="file" id="soil-kmz-file" accept=".kmz,.kml" style="display:none;">
        </div>
        <div style="margin-bottom:8px;">
          <label>Mode:</label>
          <select id="soil-mode" style="margin-left:6px;">
            <option value="straight" ${tool.mode !== 'station' ? 'selected' : ''}>Straight-line distance</option>
            <option value="station" ${tool.mode === 'station' ? 'selected' : ''}>Stationing</option>
          </select>
        </div>
        <div style="display:flex; gap:10px; margin-bottom:8px; flex-wrap:wrap;">
          <div>Horiz 1" = <input id="soil-hscale" type="number" value="${tool.hScale}" min="1" style="width:52px;"> ft</div>
          <div>Vert 1" = <input id="soil-vscale" type="number" value="${tool.vScale}" min="1" style="width:52px;"> ft</div>
          ${tool.mode !== 'station' ? `<div>DEM spacing <input id="soil-dem" type="number" min="1" max="50" value="${tool.demSpacing}" style="width:48px;"> ft</div>` : ''}
          <div>Start Sta. <input id="soil-start" type="text" value="${tool.mode === 'station' ? (tool.startingStationText || '0+00') : (tool.startingStation || 0)}" style="width:70px;"></div>
        </div>
        <div style="margin-bottom:6px;">
          <button id="soil-select">${window.soilSelecting ? 'Selecting… (click points)' : 'Click points on the map'}</button>
          <button id="soil-clear" style="margin-left:6px;">Clear selection</button>
        </div>
        <div id="soil-status" style="font-size:12px; color:#333; min-height:18px; margin-bottom:6px;"></div>
        <div id="soil-list" style="border:1px solid #999; background:#fff; min-height:48px; max-height:160px; overflow:auto; margin-bottom:8px; padding:4px; font-size:12px;"></div>
        <div style="font-size:12px; margin-bottom:4px;">Show on the profile</div>
        <div id="soil-toggles" style="font-size:11px; margin-bottom:8px;">
          ${box('aashto', 'AASHTO')}${box('uscs', 'USCS')}${box('llpl', 'LL-PL (PI)')}${box('texture', 'Sand / silt / clay')}${box('om', 'OM')}
        </div>
        <p style="font-size:11px; color:#666; margin:0 0 8px 0;">${SOIL_NOTE}</p>
        <p style="font-size:11px; color:#777;">Then use Results for the plot and the 11×17 SVG.</p>
      </div>
    `;
    const mode = document.getElementById('soil-mode');
    if (mode) mode.onchange = () => {
      tool.mode = mode.value;
      tool.groundProfile = null;
      renderSoilSettings(sidebar);
    };
    const h = document.getElementById('soil-hscale');
    if (h) h.onchange = () => { tool.hScale = Math.max(1, parseFloat(h.value) || 20); };
    const v = document.getElementById('soil-vscale');
    if (v) v.onchange = () => { tool.vScale = Math.max(1, parseFloat(v.value) || 5); };
    const dem = document.getElementById('soil-dem');
    if (dem) dem.onchange = () => { tool.demSpacing = Math.max(1, Math.min(50, parseFloat(dem.value) || 10)); tool.groundProfile = null; };
    const start = document.getElementById('soil-start');
    if (start) start.onchange = () => {
      if (tool.mode === 'station') tool.startingStationText = start.value;
      else tool.startingStation = parseFloat(start.value) || 0;
    };
    const add = document.getElementById('soil-add-kmz');
    const file = document.getElementById('soil-kmz-file');
    if (add && file) {
      add.onclick = () => file.click();
      file.onchange = (e) => {
        const f = e.target.files && e.target.files[0];
        e.target.value = '';
        if (f && typeof window.loadKMZ === 'function') window.loadKMZ(f);
      };
    }
    const sel = document.getElementById('soil-select');
    if (sel) sel.onclick = () => {
      window.soilSelecting = !window.soilSelecting;
      window.csSelecting = false;
      if (window.soilSelecting) {
        sel.textContent = 'Selecting… (click points)';
        soilBindMarkers();
      } else stopSoilSelecting();
    };
    const clear = document.getElementById('soil-clear');
    if (clear) clear.onclick = () => {
      tool.points = [];
      tool.groundProfile = null;
      soilUpdateLine();
      soilPaintList();
      const status = document.getElementById('soil-status');
      if (status) status.textContent = 'Selection cleared.';
    };
    document.querySelectorAll('#soil-toggles input').forEach(inp => {
      inp.onchange = () => {
        tool.show[inp.dataset.soil] = inp.checked;
        if (window.currentToolsView === 'results') drawSoil();
      };
    });
    soilPaintList();
  }

  function soilYRange() {
    const elevs = [];
    window.soilTool.points.forEach(p => {
      if (p.groundElev == null) return;
      elevs.push(p.groundElev);
      (p.horizons || []).forEach(h => {
        elevs.push(p.groundElev - h.topFt);
        elevs.push(p.groundElev - h.botFt);
      });
    });
    (window.soilTool.groundProfile || []).forEach(g => elevs.push(g.elev));
    if (!elevs.length) return { maxY: 100 };
    return { maxY: Math.max.apply(null, elevs) + 8 };
  }

  function soilFrames() {
    const tool = window.soilTool;
    soilComputeX();
    const hScale = tool.hScale || 20;
    const xs = tool.points.map(p => p.x).filter(v => isFinite(v));
    let dataMin = Math.min.apply(null, xs);
    const maxX = Math.max.apply(null, xs);
    if (tool.mode === 'station') {
      const origin = stationToFeet(tool.startingStationText || '0+00');
      if (origin < dataMin) dataMin = origin;
    }
    let longest = 0;
    tool.points.filter(p => isFinite(p.x) && p.x <= dataMin + 0.51).forEach(p => {
      (p.horizons || []).forEach(h => {
        soilLeftLines(h).forEach(line => { if (line.length > longest) longest = line.length; });
      });
    });
    let minX = dataMin;
    if (longest) {
      const inches = Math.min(2.8, Math.max(1.05, longest * 9 * 0.56 / 96 + 0.35));
      minX = dataMin - inches * hScale;
    }
    const plotIn = (15.5 * 96 - 60 - 80) / 96;
    const plotFeet = plotIn * hScale;
    const sheets = [];
    let start = minX;
    do {
      sheets.push({ start: start, end: start + plotFeet, dataMin: dataMin });
      start += plotFeet;
    } while (start < maxX - 0.05);
    return { dataMin: dataMin, maxX: maxX, plotFeet: plotFeet, sheets: sheets };
  }

  async function buildSoilProfile() {
    const tool = window.soilTool;
    soilComputeX();
    const pts = tool.points.filter(p => p.groundElev != null && p.latlng);
    if (tool.mode === 'station' || pts.length < 2) {
      tool.groundProfile = pts.map(p => ({ x: p.x, elev: p.groundElev }));
      return;
    }
    const profile = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (i === 0) profile.push({ x: a.x, elev: a.groundElev });
      const span = b.x - a.x;
      let samples = [];
      if (a.elevSource !== 'manual' && b.elevSource !== 'manual' && span > (tool.demSpacing || 10)) {
        samples = await sampleSegmentDEM(a.latlng, b.latlng, tool.demSpacing || 10) || [];
      }
      samples.forEach(s => profile.push({ x: a.x + s.t * span, elev: s.elev }));
      profile.push({ x: b.x, elev: b.groundElev });
    }
    tool.groundProfile = profile;
  }

  function soilColumnXs(cols, px, base) {
    const charW = 8 * 0.62;
    let x = px + base;
    return cols.map(col => {
      const at = x;
      let n = col.title.length;
      col.rows.forEach(r => { if (String(r.label).length > n) n = String(r.label).length; });
      x += Math.max(8, n * charW) + 2;
      return at;
    });
  }

  function renderSoilResults(sidebar) {
    const tool = window.soilTool;
    sidebar.innerHTML = `
      <div style="padding:10px; font-size:13px;">
        <h3 style="margin:0 0 8px 0;">Soil Map Profile (beta)</h3>
        <p style="color:#555; font-size:12px;">${tool.points.length} point(s). Horiz 1" = ${tool.hScale}' &nbsp; Vert 1" = ${tool.vScale}'</p>
        <button id="soil-export-svg" style="margin:8px 6px 8px 0;">Export 11×17 SVG</button>
        <button id="soil-preview-btn">Full preview</button>
        <div style="margin:4px 0 6px 0;">
          <button id="soil-sheet-prev" type="button">Prev sheet</button>
          <button id="soil-sheet-next" type="button" style="margin-left:6px;">Next sheet</button>
        </div>
        <canvas id="soil-canvas" width="760" height="280" style="width:100%; height:auto; border:1px solid #ccc; background:#f8f8f8; margin-top:8px;"></canvas>
        <div id="soil-plot-status" style="font-size:11px; color:#666; margin-top:4px;"></div>
        <p style="font-size:11px; color:#666;">${SOIL_NOTE}</p>
      </div>
    `;
    const prev = document.getElementById('soil-sheet-prev');
    const next = document.getElementById('soil-sheet-next');
    if (prev) prev.onclick = () => { tool.previewSheet = Math.max(0, (tool.previewSheet || 0) - 1); drawSoil(); };
    if (next) next.onclick = () => { tool.previewSheet = (tool.previewSheet || 0) + 1; drawSoil(); };
    const svg = document.getElementById('soil-export-svg');
    if (svg) svg.onclick = exportSoilSheets;
    const canvas = document.getElementById('soil-canvas');
    if (canvas) canvas.onclick = openPreviewModal;
    const full = document.getElementById('soil-preview-btn');
    if (full) full.onclick = openPreviewModal;
    buildSoilProfile().then(() => drawSoil()).catch(() => drawSoil());
  }

  function drawSoil() {
    const canvas = document.getElementById('soil-canvas');
    if (canvas) drawSoilTo(canvas);
  }

  function drawSoilTo(canvas) {
    const tool = window.soilTool;
    const status = document.getElementById('soil-plot-status');
    if (canvas.id === 'soil-canvas') {
      const parentW = canvas.parentElement ? canvas.parentElement.clientWidth - 16 : 360;
      const w = Math.max(300, Math.min(900, parentW));
      canvas.width = Math.round(w);
      canvas.height = Math.round(w * (9.5 / 15.5));
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    soilComputeX();
    if (tool.points.length < 2) {
      if (status) status.textContent = 'Select at least two points.';
      return;
    }
    if (!tool.points.some(p => p.groundElev != null)) {
      if (status) status.textContent = 'Need at least one elevation.';
      return;
    }
    const frames = soilFrames();
    const hScale = tool.hScale || 20;
    const vScale = tool.vScale || 5;
    const maxY = soilYRange().maxY;
    const sheetAspect = 15.5 / 9.5;
    let dw = canvas.width;
    let dh = Math.round(dw / sheetAspect);
    let ox = 0;
    let oy = 0;
    if (dh > canvas.height) {
      dh = canvas.height;
      dw = Math.round(dh * sheetAspect);
      ox = Math.round((canvas.width - dw) / 2);
    } else oy = Math.round((canvas.height - dh) / 2);
    ctx.fillStyle = '#f8f8f8';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#fff';
    ctx.fillRect(ox, oy, dw, dh);
    const padL = dw * (60 / 1488);
    const padR = dw * (80 / 1488);
    const padT = dh * (48 / 912);
    const padB = dh * (52 / 912);
    const plotL = ox + padL;
    const plotT = oy + padT;
    const plotW = dw - padL - padR;
    const plotH = dh - padT - padB;
    const feetAcross = frames.plotFeet;
    const feetOfHeight = (plotH / dh) * 9.5 * vScale;
    let sheetIndex = tool.previewSheet || 0;
    if (sheetIndex > frames.sheets.length - 1) sheetIndex = frames.sheets.length - 1;
    if (sheetIndex < 0) sheetIndex = 0;
    tool.previewSheet = sheetIndex;
    const x0 = frames.sheets[sheetIndex].start;
    const x1 = frames.sheets[sheetIndex].end;
    const bottomElev = maxY - feetOfHeight;
    const xPix = x => plotL + ((x - x0) / feetAcross) * plotW;
    const yPix = y => plotT + ((maxY - y) / feetOfHeight) * plotH;
    ctx.save();
    ctx.beginPath();
    ctx.rect(plotL, plotT, plotW, plotH);
    ctx.clip();
    ctx.font = '10px Tahoma';
    ctx.fillStyle = '#888';
    ctx.textAlign = 'left';
    let yStep = 5;
    if (feetOfHeight / yStep > 16) yStep = 10;
    for (let elev = Math.ceil(bottomElev / yStep) * yStep; elev <= maxY; elev += yStep) {
      const py = yPix(elev);
      ctx.strokeStyle = '#eee';
      ctx.beginPath();
      ctx.moveTo(plotL, py);
      ctx.lineTo(plotL + plotW, py);
      ctx.stroke();
      ctx.fillText(String(Math.round(elev)), plotL + 3, py - 2);
    }
    const surface = (tool.groundProfile && tool.groundProfile.length > 1)
      ? tool.groundProfile
      : tool.points.filter(p => p.groundElev != null).map(p => ({ x: p.x, elev: p.groundElev }));
    if (surface.length) {
      ctx.beginPath();
      ctx.strokeStyle = '#2e7d32';
      ctx.lineWidth = 1.4;
      surface.forEach((g, i) => {
        const px = xPix(g.x);
        const py = yPix(g.elev);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }
    tool.points.forEach(p => soilDrawPoint(ctx, p, xPix, yPix, x0, x1));
    ctx.restore();
    ctx.strokeStyle = '#c60';
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    ctx.moveTo(plotL, plotT);
    ctx.lineTo(plotL, plotT + plotH);
    ctx.moveTo(plotL + plotW, plotT);
    ctx.lineTo(plotL + plotW, plotT + plotH);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#666';
    ctx.font = '9px Tahoma';
    ctx.textAlign = 'left';
    const xStart = tool.mode === 'station' ? formatSta(x0) : Math.round(x0);
    const xEnd = tool.mode === 'station' ? formatSta(x1) : Math.round(x1);
    ctx.fillText('Sheet ' + (sheetIndex + 1) + ' of ' + frames.sheets.length + '   ' + xStart + ' to ' + xEnd, plotL, plotT - 6);
    if (status && canvas.id === 'soil-canvas') {
      status.textContent = 'Sheet ' + (sheetIndex + 1) + ' of ' + frames.sheets.length + '   X: ' + xStart + '–' + xEnd + '   Y: ' + bottomElev.toFixed(0) + '–' + maxY.toFixed(0) + ' ft';
    }
  }

  function soilDrawPoint(ctx, p, xPix, yPix, x0, x1) {
    if (p.groundElev == null || p.x < x0 - 0.05 || p.x > x1 + 0.05) return;
    const px = xPix(p.x);
    const gy = yPix(p.groundElev);
    const depth = (p.horizons || []).reduce((d, h) => Math.max(d, h.botFt), 0);
    const by = yPix(p.groundElev - depth);
    ctx.strokeStyle = '#5d4037';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(px, gy);
    ctx.lineTo(px, by);
    ctx.stroke();
    const bottoms = {};
    (p.horizons || []).forEach(h => {
      [h.topFt, h.botFt].forEach((d, i) => {
        const py = yPix(p.groundElev - d);
        ctx.beginPath();
        ctx.moveTo(px - 8, py);
        ctx.lineTo(px + 8, py);
        ctx.stroke();
        if (i === 1) bottoms[h.botIn] = py;
      });
    });
    ctx.font = '8px Tahoma';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#666';
    Object.keys(bottoms).forEach(inches => {
      ctx.fillText(inches + ' in', px + 10, bottoms[inches] + 3);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000';
    ctx.font = 'bold 11px Tahoma';
    ctx.fillText(p.name || '', px, gy - 16);
    ctx.font = '9px Tahoma';
    ctx.fillStyle = '#1b5e20';
    const unit = p.soil ? ((p.soil.musym ? p.soil.musym + '  ' : '') + (p.soil.muname || '')) : '';
    if (unit.trim()) ctx.fillText(unit.trim(), px, gy - 4);
    const labels = (p.horizons || []).map(h => ({
      py: yPix(p.groundElev - (h.topFt + h.botFt) / 2),
      lines: soilLeftLines(h)
    })).filter(it => it.lines.length);
    const placed = placeLabLabels(labels, 10);
    ctx.font = '9px Tahoma';
    ctx.textAlign = 'right';
    placed.forEach(it => {
      it.lines.forEach((line, li) => {
        ctx.fillStyle = soilInk(line);
        ctx.fillText(line, px - 12, it.top + (li + 0.85) * 10);
      });
    });
    const cols = soilRightCols(p);
    const xs = soilColumnXs(cols, px, 42);
    ctx.font = '8px Tahoma';
    ctx.textAlign = 'left';
    cols.forEach((col, i) => {
      ctx.fillStyle = col.color;
      ctx.fillText(col.title, xs[i], gy + 11);
      const rows = placeSptLabels(col.rows, d => yPix(p.groundElev - d), 9, gy + 16);
      rows.forEach(it => ctx.fillText(it.label, xs[i], it.y + 3));
    });
  }

  function exportSoilSheets() {
    const tool = window.soilTool;
    if (tool.points.length < 2) {
      alert('Need at least two points.');
      return;
    }
    const frames = soilFrames();
    frames.sheets.forEach((sheet, idx) => {
      const svg = soilSheetSVG(sheet, idx + 1, frames.sheets.length);
      downloadText(svg, 'soil-profile-sheet-' + (idx + 1) + '.svg', 'image/svg+xml');
    });
  }

  function soilSheetSVG(sheet, sheetNum, total) {
    const tool = window.soilTool;
    const hScale = tool.hScale || 20;
    const vScale = tool.vScale || 5;
    const W = 15.5 * 96;
    const H = 9.5 * 96;
    const padL = 60, padR = 80, padT = 48, padB = 56;
    const plotL = padL, plotT = padT, plotW = W - padL - padR, plotH = H - padT - padB;
    const maxY = soilYRange().maxY;
    const feetAcross = (plotW / 96) * hScale;
    const feetOfHeight = (plotH / 96) * vScale;
    const x0 = sheet.start;
    const x1 = sheet.end;
    const bottomElev = maxY - feetOfHeight;
    const xPix = x => plotL + ((x - x0) / (x1 - x0)) * plotW;
    const yPix = y => plotT + ((maxY - y) / feetOfHeight) * plotH;
    let body = '';
    body += `<rect x="${plotL}" y="${plotT}" width="${plotW}" height="${plotH}" fill="none" stroke="#ccc"/>`;
    let yStep = 5;
    if (feetOfHeight / yStep > 16) yStep = 10;
    for (let elev = Math.ceil(bottomElev / yStep) * yStep; elev <= maxY; elev += yStep) {
      const py = yPix(elev);
      body += `<line x1="${plotL}" y1="${py.toFixed(1)}" x2="${plotL + plotW}" y2="${py.toFixed(1)}" stroke="#eee"/>`;
      body += `<text x="${plotL + 3}" y="${(py - 2).toFixed(1)}" font-family="Tahoma" font-size="10" fill="#888">${Math.round(elev)}</text>`;
    }
    const surface = (tool.groundProfile && tool.groundProfile.length > 1)
      ? tool.groundProfile
      : tool.points.filter(p => p.groundElev != null).map(p => ({ x: p.x, elev: p.groundElev }));
    if (surface.length > 1) {
      const d = surface.map((g, i) => (i ? 'L' : 'M') + xPix(g.x).toFixed(1) + ' ' + yPix(g.elev).toFixed(1)).join(' ');
      body += `<path d="${d}" fill="none" stroke="#2e7d32" stroke-width="1.4"/>`;
    }
    tool.points.forEach(p => { body += soilPointSVG(p, xPix, yPix, x0, x1); });
    body += `<line x1="${plotL}" y1="${plotT}" x2="${plotL}" y2="${plotT + plotH}" stroke="#c60" stroke-dasharray="6 4"/>`;
    body += `<line x1="${plotL + plotW}" y1="${plotT}" x2="${plotL + plotW}" y2="${plotT + plotH}" stroke="#c60" stroke-dasharray="6 4"/>`;
    const xA = tool.mode === 'station' ? formatSta(x0) : Math.round(x0);
    const xB = tool.mode === 'station' ? formatSta(x1) : Math.round(x1);
    body += `<text x="20" y="28" font-family="Tahoma" font-size="14">Soil Map Profile (beta)   Sheet ${sheetNum} of ${total}   ${xA} to ${xB}   Horiz 1"=${hScale}'  Vert 1"=${vScale}'</text>`;
    body += `<text x="20" y="${H - 18}" font-family="Tahoma" font-size="10" fill="#555">${csEscapeXml(SOIL_NOTE)}</text>`;
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="15.5in" height="9.5in" viewBox="0 0 ${W} ${H}">
  <rect width="100%" height="100%" fill="white"/>
  ${body}
</svg>`;
  }

  function soilPointSVG(p, xPix, yPix, x0, x1) {
    if (p.groundElev == null || p.x < x0 - 0.05 || p.x > x1 + 0.05) return '';
    const px = xPix(p.x);
    const gy = yPix(p.groundElev);
    const depth = (p.horizons || []).reduce((d, h) => Math.max(d, h.botFt), 0);
    const by = yPix(p.groundElev - depth);
    let body = `<line x1="${px.toFixed(1)}" y1="${gy.toFixed(1)}" x2="${px.toFixed(1)}" y2="${by.toFixed(1)}" stroke="#5d4037" stroke-width="1.2"/>`;
    const seen = {};
    (p.horizons || []).forEach(h => {
      [h.topFt, h.botFt].forEach((d, i) => {
        const py = yPix(p.groundElev - d);
        body += `<line x1="${(px - 8).toFixed(1)}" y1="${py.toFixed(1)}" x2="${(px + 8).toFixed(1)}" y2="${py.toFixed(1)}" stroke="#5d4037"/>`;
        if (i === 1 && !seen[h.botIn]) {
          seen[h.botIn] = 1;
          body += `<text x="${(px + 10).toFixed(1)}" y="${(py + 3).toFixed(1)}" font-family="Tahoma" font-size="8" fill="#666">${h.botIn} in</text>`;
        }
      });
    });
    body += `<text x="${px.toFixed(1)}" y="${(gy - 16).toFixed(1)}" text-anchor="middle" font-family="Tahoma" font-size="12" font-weight="bold">${csEscapeXml(p.name || '')}</text>`;
    const unit = p.soil ? ((p.soil.musym ? p.soil.musym + '  ' : '') + (p.soil.muname || '')).trim() : '';
    if (unit) body += `<text x="${px.toFixed(1)}" y="${(gy - 4).toFixed(1)}" text-anchor="middle" font-family="Tahoma" font-size="10" fill="#1b5e20">${csEscapeXml(unit)}</text>`;
    const labels = (p.horizons || []).map(h => ({
      py: yPix(p.groundElev - (h.topFt + h.botFt) / 2),
      lines: soilLeftLines(h)
    })).filter(it => it.lines.length);
    placeLabLabels(labels, 11).forEach(it => {
      it.lines.forEach((line, li) => {
        const ty = it.top + (li + 0.85) * 11;
        body += `<text x="${(px - 12).toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="end" font-family="Tahoma" font-size="10" fill="${soilInk(line)}">${csEscapeXml(line)}</text>`;
      });
    });
    const cols = soilRightCols(p);
    const xs = soilColumnXs(cols, px, 46);
    cols.forEach((col, i) => {
      body += `<text x="${xs[i].toFixed(1)}" y="${(gy + 12).toFixed(1)}" font-family="Tahoma" font-size="8" fill="${col.color}">${csEscapeXml(col.title)}</text>`;
      placeSptLabels(col.rows, d => yPix(p.groundElev - d), 10, gy + 18).forEach(it => {
        body += `<text x="${xs[i].toFixed(1)}" y="${(it.y + 3).toFixed(1)}" font-family="Tahoma" font-size="9" fill="${col.color}">${csEscapeXml(it.label)}</text>`;
      });
    });
    return body;
  }

  function resetSoilProfile() {
    stopSoilSelecting();
    window.soilTool.points = [];
    window.soilTool.groundProfile = null;
    window.soilTool.previewSheet = 0;
    if (soilLine && window.map) {
      window.map.removeLayer(soilLine);
      soilLine = null;
    }
  }

  // ---------- SEISMIC TOOL ----------
  // All state and rendering for this tool lives below.
  // Settings writes into seisTool; Results only reads it.
  //
  // One specification drives the request:
  //   9th  -> USGS AASHTO-2009, classes A–E, SD1 = Fv × S1
  //   10th -> USGS multi-period curve, classes include BC/CD/DE
  //          2023 is the adopted map; 2026 is a beta of the same procedure

  window.seisTool = window.seisTool || {
    lat: null,
    lng: null,
    siteClass: 'D',
    pin: null,
    placing: false,
    result: null,
    error: null,
    specRef: '--',          // '--', 'lrfd-bridge-9', or 'lrfd-bridge-10'
    mapRef: 'aashto-2023'   // used only with the 10th edition
  };
  if (!window.seisTool.mapRef) window.seisTool.mapRef = 'aashto-2023';

  function seisDisclaimerHtml() {
    return `
      <div style="margin:0 0 10px 0; padding:8px; border:1px solid #8a6d3b; background:#fff8e8; font-size:12px; color:#333; line-height:1.45;">
        <strong>Not for design use.</strong>
        This tool is a preliminary screening aid. It requests values from a USGS web service and applies the specification you select. It is not the specifications, and it is not a USGS product.
        Site class is your input from the upper 100 ft. This tool does not determine it. Site Class F is not offered.
        Confirm all values against the USGS link and the specifications before use.
        Old Indiana Map accepts no responsibility for the use of these numbers or for their accuracy.
      </div>
    `;
  }

  function seisRules(specRef) {
    if (specRef === 'lrfd-bridge-9') {
      return {
        classes: ['A', 'B', 'C', 'D', 'E'],
        note: 'USGS AASHTO-2009. Classes A–E. SD1 = Fv × S1.'
      };
    }
    if (specRef === 'lrfd-bridge-10') {
      return {
        classes: ['A', 'B', 'BC', 'C', 'CD', 'D', 'DE', 'E'],
        note: 'Classes include BC, CD, and DE. SD1 comes from the curve. The 10th edition adopted the 2023 maps.'
      };
    }
    return null;
  }

  function renderSeismicSettings(sidebar) {
    const s = window.seisTool;
    const rules = seisRules(s.specRef);

    const mapHtml = s.specRef === 'lrfd-bridge-10' ? `
      <label style="display:block; margin-top:8px;">Ground-motion reference</label>
      <select id="seis-map" style="margin-top:4px;">
        <option value="aashto-2023" ${s.mapRef !== 'aashto-2026' ? 'selected' : ''}>
          AASHTO 2023 (adopted in the 10th edition)
        </option>
        <option value="aashto-2026" ${s.mapRef === 'aashto-2026' ? 'selected' : ''}>
          AASHTO 2026 (beta, not adopted)
        </option>
      </select>
    ` : '';

    const classOptions = rules
      ? rules.classes.map(c =>
          `<option value="${c}" ${s.siteClass === c ? 'selected' : ''}>${c}</option>`
        ).join('')
      : '<option value="">Choose a specification first</option>';

    sidebar.innerHTML = `
      <div style="padding:10px; font-size:13px;">
        <h3 style="margin:0 0 8px 0;">Seismic Response — Settings</h3>
        ${seisDisclaimerHtml()}
        <p style="color:#555; font-size:12px; margin-bottom:8px;">
          Drop a pin at the site, choose the specification, then the site class for the upper 100 ft.
        </p>

        <div style="margin-bottom:8px;">
          <button id="seis-drop-pin">${s.placing ? 'Click map to place pin…' : 'Drop pin on map'}</button>
          <button id="seis-clear-pin" style="margin-left:6px;">Clear pin</button>
        </div>
        <div style="font-size:12px; margin-bottom:8px;">
          ${s.lat != null
            ? `Pin: ${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}`
            : 'No pin yet.'}
        </div>

        <div style="margin-bottom:8px;">
          <label>Specifications reference:</label><br>
          <select id="seis-spec" style="margin-top:4px;">
            <option value="--" ${s.specRef === '--' ? 'selected' : ''}>--</option>
            <option value="lrfd-bridge-10" ${s.specRef === 'lrfd-bridge-10' ? 'selected' : ''}>
              AASHTO LRFD Bridge 10th
            </option>
            <option value="lrfd-bridge-9" ${s.specRef === 'lrfd-bridge-9' ? 'selected' : ''}>
              AASHTO LRFD Bridge 9th
            </option>
          </select>
          <p style="font-size:11px; color:#777; margin:4px 0 0 0;">
            ${rules ? rules.note : 'Choose a specification before choosing a site class.'}
          </p>
          ${mapHtml}
        </div>

        <div style="margin-bottom:8px;">
          <label>Site class</label><br>
          <select id="seis-class" style="margin-top:4px;" ${rules ? '' : 'disabled'}>
            ${classOptions}
          </select>
        </div>

        <button id="seis-run" style="width:100%; padding:6px;"
          ${rules && s.lat != null ? '' : 'disabled'}>Get spectrum</button>
        <p style="font-size:12px; color:#555; margin:6px 0 0 0;">
          ${!rules
            ? 'Choose a specification.'
            : (s.lat == null ? 'Drop a pin first.' : 'Ready.')}
        </p>
        <div id="seis-status" style="font-size:12px; color:#555; margin-top:6px;"></div>
      </div>
    `;

    document.getElementById('seis-drop-pin').onclick = () => {
      s.placing = !s.placing;
      window.seisPlacing = s.placing;
      renderSeismicSettings(sidebar);
    };
    document.getElementById('seis-clear-pin').onclick = () => {
      if (s.pin && window.map) window.map.removeLayer(s.pin);
      s.pin = null;
      s.lat = s.lng = null;
      s.placing = false;
      window.seisPlacing = false;
      s.result = null;
      renderSeismicSettings(sidebar);
    };
    document.getElementById('seis-class').onchange = e => {
      s.siteClass = e.target.value;
      s.result = null;
    };
    document.getElementById('seis-spec').onchange = e => {
      s.specRef = e.target.value;
      const next = seisRules(s.specRef);
      if (next && next.classes.indexOf(s.siteClass) === -1) s.siteClass = 'D';
      s.result = null;
      s.error = null;
      renderSeismicSettings(sidebar);
    };
    const mapSel = document.getElementById('seis-map');
    if (mapSel) {
      mapSel.onchange = e => {
        s.mapRef = e.target.value === 'aashto-2026' ? 'aashto-2026' : 'aashto-2023';
        s.result = null;
        s.error = null;
        renderSeismicSettings(sidebar);
      };
    }
    document.getElementById('seis-run').onclick = () => runSeismic();
  }

  if (window.map && !window._seisClickBound) {
    window._seisClickBound = true;
    window.map.on('click', function (e) {
      if (!window.seisPlacing) return;
      const s = window.seisTool;
      s.lat = e.latlng.lat;
      s.lng = e.latlng.lng;
      if (s.pin) window.map.removeLayer(s.pin);
      const pinIcon = L.divIcon({
        className: 'old-marker',
        html: `
          <div style="position:relative; width:20px; height:28px; background:transparent;">
            <div style="
              width:16px; height:16px;
              background:#ffcc00;
              border:2px solid #333;
              border-radius:50%;
              position:absolute; top:0; left:2px;
              box-shadow:1px 1px 2px rgba(0,0,0,0.4);
            "></div>
            <div style="
              width:2px; height:20px;
              background:#333;
              position:absolute; top:14px; left:9px;
            "></div>
          </div>`,
        iconSize: [20, 28],
        iconAnchor: [10, 28]
      });
      s.pin = L.marker(e.latlng, { icon: pinIcon }).addTo(window.map);
      const el = s.pin.getElement();
      if (el) {
        el.style.background = 'none';
        el.style.backgroundImage = 'none';
        el.style.border = 'none';
      }
      s.placing = false;
      window.seisPlacing = false;
      if (window.currentToolsView === 'settings' && window.activeTool === 'seismic') {
        renderSeismicSettings(document.getElementById('sidebar'));
      }
    });
  }

  function saAt(xs, ys, t) {
    for (let i = 0; i < xs.length; i++) {
      if (Math.abs(xs[i] - t) < 1e-6) return ys[i];
    }
    for (let i = 0; i < xs.length - 1; i++) {
      if (xs[i] <= t && t <= xs[i + 1]) {
        const f = (t - xs[i]) / (xs[i + 1] - xs[i]);
        return ys[i] * (1 - f) + ys[i + 1] * f;
      }
    }
    return ys[ys.length - 1];
  }

  // 10th-edition procedure. Compare Sa at 1 s with 0.9 × T × Sa.
  // Keep the larger value. Stiff sites use T = 1, 1.5, 2 s.
  // Softer sites also use T = 3, 4, 5 s.
  function sd1FromMultiPeriod(xs, ys, siteClass) {
    const stiff = ['A', 'B', 'BC', 'C'].indexOf(siteClass) !== -1;
    const periods = stiff ? [1, 1.5, 2] : [1, 1.5, 2, 3, 4, 5];
    const sa1 = saAt(xs, ys, 1);
    let maxProd = -Infinity;
    let govT = periods[0];
    periods.forEach(t => {
      const prod = 0.9 * t * saAt(xs, ys, t);
      if (prod > maxProd) { maxProd = prod; govT = t; }
    });
    if (sa1 >= maxProd) {
      return { SD1: sa1, sa1: sa1, governedBy: 'Sa at 1.0 s', periods: periods };
    }
    return {
      SD1: maxProd,
      sa1: sa1,
      governedBy: '0.9 × T × Sa at T = ' + govT + ' s',
      periods: periods
    };
  }

  async function fetchSpectrum(lat, lng, siteClass, specRef, mapRef) {
    if (specRef === 'lrfd-bridge-9') {
      const url = 'https://earthquake.usgs.gov/ws/building-codes/aashto-2009/calculate'
        + `?latitude=${lat}&longitude=${lng}&siteClass=${siteClass}&title=oldindianamap`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('USGS ' + res.status);
      const data = await res.json();
      const d = data.response.data;
      const pts = d.twoPeriodDesignSpectrum || [];
      return {
        edition: '9th',
        specLabel: 'AASHTO LRFD Bridge Design Specifications, 9th Edition (2020)',
        siteClass: siteClass,
        specRef: specRef,
        mapRef: 'aashto-2009',
        PGA: d.pga, FPGA: d.fpga, As: d.as,
        Ss: d.ss, Fa: d.fa, SDS: d.sds,
        S1: d.s1, Fv: d.fv, SD1: d.sd1,
        xs: pts.map(p => p[0]),
        ys: pts.map(p => p[1]),
        url: url
      };
    }

    const ref = mapRef === 'aashto-2026' ? 'aashto-2026' : 'aashto-2023';
    const url = 'https://earthquake.usgs.gov/ws/building-codes/' + ref + '/spectra'
      + `?latitude=${lat}&longitude=${lng}&siteClass=${siteClass}&title=oldindianamap`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('USGS ' + res.status);
    const data = await res.json();
    const xs = data.response.data.xs;
    const ys = data.response.data.ys;
    const sd = sd1FromMultiPeriod(xs, ys, siteClass);
    return {
      edition: '10th',
      mapRef: ref,
      specLabel: ref === 'aashto-2026'
        ? '10th-edition procedure on USGS AASHTO-2026 beta maps. These maps are not adopted in the 10th edition.'
        : 'AASHTO LRFD Bridge Design Specifications, 10th Edition (2024). Ground motions: USGS AASHTO-2023.',
      siteClass: siteClass,
      specRef: specRef,
      As: saAt(xs, ys, 0),
      sa1: sd.sa1,
      SD1: sd.SD1,
      sd1Note: sd.governedBy,
      sd1Periods: sd.periods,
      xs: xs,
      ys: ys,
      url: url
    };
  }

  async function runSeismic() {
    const s = window.seisTool;
    const status = document.getElementById('seis-status');
    const rules = seisRules(s.specRef);
    if (!rules) {
      if (status) status.textContent = 'Choose a specification first.';
      return;
    }
    if (rules.classes.indexOf(s.siteClass) === -1) {
      if (status) status.textContent = 'That site class is not in this edition.';
      return;
    }
    if (s.lat == null) {
      if (status) status.textContent = 'Drop a pin first.';
      return;
    }
    if (status) status.textContent = 'Contacting USGS…';
    s.error = null;
    s.result = null;

    try {
      const out = {};
      out[s.siteClass] = await fetchSpectrum(
        s.lat, s.lng, s.siteClass, s.specRef, s.mapRef
      );
      s.result = out;
      if (status) status.textContent = 'Done. Open Results.';
      window.showToolsResults();
    } catch (err) {
      s.error = err.message || String(err);
      if (status) status.textContent = 'USGS request failed.';
    }
  }

  function aashtoSeismicZone(sd1) {
    if (sd1 <= 0.15) return { zone: 1, rule: 'SD1 ≤ 0.15' };
    if (sd1 <= 0.30) return { zone: 2, rule: '0.15 < SD1 ≤ 0.30' };
    if (sd1 <= 0.50) return { zone: 3, rule: '0.30 < SD1 ≤ 0.50' };
    return { zone: 4, rule: 'SD1 > 0.50' };
  }

  function renderSeismicResults(sidebar) {
    const s = window.seisTool;
    if (!s.result) {
      sidebar.innerHTML = `
        <div style="padding:10px; font-size:13px;">
          <h3>Seismic Response — Results</h3>
          ${seisDisclaimerHtml()}
          <p style="color:#555;">${s.error || 'Run a spectrum from Settings first.'}</p>
        </div>`;
      return;
    }

    const c = Object.keys(s.result)[0];
    const r = s.result[c];
    const liveMap = s.specRef === 'lrfd-bridge-9'
      ? 'aashto-2009'
      : (s.mapRef === 'aashto-2026' ? 'aashto-2026' : 'aashto-2023');
    if (r.specRef !== s.specRef || r.mapRef !== liveMap) {
      sidebar.innerHTML = `
        <div style="padding:10px; font-size:13px;">
          <h3>Seismic Response — Results</h3>
          ${seisDisclaimerHtml()}
          <p style="color:#555;">The specification or the ground-motion reference changed. Run the spectrum again.</p>
        </div>`;
      return;
    }

    const z = aashtoSeismicZone(r.SD1);
    const g = v => Number(v).toFixed(3);
    let numbersHtml = '';
    if (r.edition === '9th') {
      numbersHtml = `
        <p style="margin:0 0 2px 0;"><strong>As:</strong> ${g(r.As)} g</p>
        <p style="margin:0 0 6px 0; font-size:12px; color:#555;">
          As = FPGA × PGA = ${g(r.FPGA)} × ${g(r.PGA)}.
          Peak ground acceleration adjusted for site class.
        </p>
        <p style="margin:0 0 2px 0;"><strong>SDS:</strong> ${g(r.SDS)} g</p>
        <p style="margin:0 0 6px 0; font-size:12px; color:#555;">
          SDS = Fa × Ss = ${g(r.Fa)} × ${g(r.Ss)}.
          Short-period design acceleration. Top of the two-period spectrum.
        </p>
        <p style="margin:0 0 2px 0;"><strong>SD1:</strong> ${g(r.SD1)} g</p>
        <p style="margin:0; font-size:12px; color:#555;">
          SD1 = Fv × S1 = ${g(r.Fv)} × ${g(r.S1)}.
          S1 is the mapped rock value at 1 second. Fv is the site factor.
          This is the number used for the seismic zone.
        </p>
      `;
    } else {
      numbersHtml = `
        <p style="margin:0 0 2px 0;"><strong>As (T = 0):</strong> ${g(r.As)} g</p>
        <p style="margin:0 0 6px 0; font-size:12px; color:#555;">
          Spectral acceleration at zero period, already for this site class.
        </p>
        <p style="margin:0 0 2px 0;"><strong>Sa (T = 1.0 s):</strong> ${g(r.sa1)} g</p>
        <p style="margin:0 0 6px 0; font-size:12px; color:#555;">
          Spectral acceleration read off the curve at 1 second.
          Shown for comparison. The zone is not taken from this reading alone.
        </p>
        <p style="margin:0 0 2px 0;"><strong>SD1:</strong> ${g(r.SD1)} g</p>
        <p style="margin:0; font-size:12px; color:#555;">
          Zone coefficient. Equals Sa at 1 second unless 0.9 × T × Sa is larger
          at T = ${r.sd1Periods.join(', ')} s.
          This site: ${r.sd1Note}.
        </p>
      `;
    }

    const rows = r.xs.map((x, i) =>
      `<tr><td>${x}</td><td>${Number(r.ys[i]).toFixed(4)}</td></tr>`
    ).join('');

    sidebar.innerHTML = `
      <div style="padding:10px; font-size:13px;">
        <h3 style="margin:0 0 8px 0;">Seismic Response — Results</h3>
        ${seisDisclaimerHtml()}
        <p style="font-size:12px; color:#555; margin-bottom:8px;">
          ${s.lat.toFixed(5)}, ${s.lng.toFixed(5)}<br>
          ${r.specLabel}<br>
          Site class ${r.siteClass}
        </p>

        <div style="border:1px solid #ccc; border-radius:4px; padding:8px; margin-bottom:8px; background:#fafafa;">
          ${numbersHtml}
          <p style="margin:8px 0 2px 0;"><strong>Seismic Zone:</strong> ${z.zone}</p>
          <p style="margin:0; font-size:12px; color:#555;">
            Table 3.10.6-1, based on SD1.<br>
            Zone 1: SD1 ≤ 0.15 · Zone 2: 0.15 &lt; SD1 ≤ 0.30 ·
            Zone 3: 0.30 &lt; SD1 ≤ 0.50 · Zone 4: SD1 &gt; 0.50.<br>
            This site falls in Zone ${z.zone} (${z.rule}).
          </p>
        </div>

        <h4 style="margin:10px 0 4px 0;">${r.edition === '9th' ? 'Two-period design spectrum' : 'Multi-period spectrum'}</h4>
        <div style="max-height:220px; overflow:auto; border:1px solid #ddd;">
          <table style="width:100%; border-collapse:collapse; font-size:12px;">
            <thead>
              <tr style="background:#f0f0f0;">
                <th style="text-align:left; padding:3px 6px;">T (s)</th>
                <th style="text-align:left; padding:3px 6px;">Sa (g)</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>

        <p style="font-size:11px; color:#777; margin-top:8px;">
          Source: USGS. Accelerations in g.
          <a href="${r.url}" target="_blank" rel="noopener">View USGS request</a>
        </p>
      </div>
    `;
  }

  function resetSeismic() {
    const s = window.seisTool;
    if (s.pin && window.map) window.map.removeLayer(s.pin);
    s.pin = null;
    s.lat = s.lng = null;
    s.placing = false;
    window.seisPlacing = false;
    s.result = null;
    s.error = null;
  }

  // ---------- CREATE KMZ TOOL ----------
const KMZ_ICONS = [
    { id: 'red-circle', label: 'Red circle',
      url: 'http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png' },
    { id: 'wht-square', label: 'White square',
      url: 'http://maps.google.com/mapfiles/kml/shapes/placemark_square.png' },
    { id: 'triangle', label: 'Triangle',
      url: 'http://maps.google.com/mapfiles/kml/shapes/triangle.png' },
    { id: 'ylw-pushpin', label: 'Yellow pushpin',
      url: 'http://maps.google.com/mapfiles/kml/pushpin/ylw-pushpin.png' }
  ];


window.kmzTool = window.kmzTool || {
  features: [],          // saved { id, type:'point'|'line', name, latlng|latlngs, iconId }
  editing: null,         // the feature currently being edited (draggable)
  mode: 'point',         // 'point' or 'line'
  iconId: 'red-circle',
  draftLayer: null,
  placing: false,
  editingIndex: null    // index in features while editing a saved point, otherwise null
};

function renderCreateKmzSettings(sidebar) {
  const k = window.kmzTool;
  sidebar.innerHTML = `
    <div style="padding:10px; font-size:13px;">
      <h3 style="margin:0 0 8px 0;">Create .kmz — Settings</h3>
      <p style="color:#555; font-size:12px;">Add points or a freehand line. Only the current feature is draggable.</p>

      <div style="margin:8px 0;">
        <button id="kmz-add-point">${k.placing && k.mode === 'point' ? 'Done' : 'Add point'}</button>
        <button id="kmz-add-line" style="margin-left:6px;">${k.placing && k.mode === 'line' ? 'Done' : 'Add line'}</button>
      </div>

      <div style="margin-bottom:8px;">
        <label>Pin style</label><br>
        <select id="kmz-icon" style="margin-top:4px;">
          ${KMZ_ICONS.map(ic =>
            `<option value="${ic.id}" ${k.iconId === ic.id ? 'selected' : ''}>${ic.label}</option>`
          ).join('')}
        </select>
      </div>

      <div id="kmz-edit-panel" style="margin-bottom:8px; font-size:12px; color:#555;">
  ${k.placing && k.mode === 'point'
  ? 'Click the map to place a point. Save it, then click again. Done when finished.'
  : k.placing && k.mode === 'line'
    ? 'Click the map to add vertices. Save line when finished.'
    : 'Click Add point or Add line.'}
      </div>

      <h4 style="margin:10px 0 4px 0;">Saved</h4>
      <div id="kmz-feature-list" style="border:1px solid #ccc; min-height:40px; max-height:160px; overflow:auto; padding:4px; background:#fff;">
        ${renderKmzFeatureList()}
      </div>

      <button id="kmz-export" style="width:100%; margin-top:8px; padding:6px;">Export .kmz</button>
    </div>
  `;

document.getElementById('kmz-add-point').onclick = () => {
  if (window.kmzTool.placing && window.kmzTool.mode === 'point') {
    window.kmzTool.placing = false;
    window.kmzPlacing = false;

    if (window.kmzTool.editing && window.kmzTool.editing.marker) {
      if (window.kmzTool.editingIndex == null) {
        window.map.removeLayer(window.kmzTool.editing.marker);
      } else {
        window.kmzTool.editing.marker.dragging.disable();
      }
      window.kmzTool.editing = null;
      window.kmzTool.editingIndex = null;
    }

    renderCreateKmzSettings(sidebar);
  } else {
    startKmzPoint();
    renderCreateKmzSettings(sidebar);
  }
};
  document.getElementById('kmz-add-line').onclick = () => {
    if (window.kmzTool.placing && window.kmzTool.mode === 'line') {
      finishKmzLineMode();
      renderCreateKmzSettings(sidebar);
    } else {
      startKmzLine();
      renderCreateKmzSettings(sidebar);
    }
  };
  document.getElementById('kmz-icon').onchange = e => { k.iconId = e.target.value; };
  document.getElementById('kmz-export').onclick = exportKmz;

  wireKmzFeatureList();
  if (window.kmzTool.editing) refreshKmzEditPanel();
}
function startKmzPoint() {
  discardKmzDraft();
  const k = window.kmzTool;
  k.mode = 'point';
  k.placing = true;
  window.kmzPlacing = true;
  const panel = document.getElementById('kmz-edit-panel');
  if (panel) panel.textContent = 'Click the map to place a point.';
}
//marker helper
function kmzMarkerIcon(iconId) {
  if (iconId === 'red-circle') {
    return L.divIcon({
      className: '',
      html: '<div style="width:14px;height:14px;border-radius:50%;background:#e00;border:2px solid #000;box-sizing:border-box;"></div>',
      iconSize: [14, 14],
      iconAnchor: [7, 7]
    });
  }
  const ic = KMZ_ICONS.find(i => i.id === iconId) || KMZ_ICONS[0];
  return L.icon({
    iconUrl: ic.url,
    iconSize: [32, 32],
    iconAnchor: [16, 32]
  });
}

function placeKmzPoint(latlng) {
  const k = window.kmzTool;
  if (k.editing && k.editing.marker) {
    if (k.editingIndex == null) {
      window.map.removeLayer(k.editing.marker);
    } else {
      k.editing.marker.dragging.disable();
      k.editingIndex = null;
    }
  }

  const nextNum = k.features.length + 1;
  const marker = L.marker(latlng, {
    draggable: true,
    icon: kmzMarkerIcon(k.iconId)
  }).addTo(window.map);

  k.editing = {
    type: 'point',
    name: 'Point ' + nextNum,
    latlng: latlng,
    iconId: k.iconId,
    marker: marker
  };
  // leave k.placing and window.kmzPlacing true

  marker.on('dragend', () => {
    k.editing.latlng = marker.getLatLng();
    refreshKmzEditPanel();
  });

  refreshKmzEditPanel();
}

function kmzVertexIcon() {
  return L.divIcon({
    className: '',
    html: '<div style="width:10px;height:10px;border-radius:50%;background:#1a4a8a;border:2px solid #fff;box-sizing:border-box;"></div>',
    iconSize: [10, 10],
    iconAnchor: [5, 5]
  });
}

function discardKmzDraft() {
  const k = window.kmzTool;
  const ed = k.editing;
  if (!ed) {
    k.editingIndex = null;
    return;
  }

  if (ed.type === 'line') {
    (ed.vertices || []).forEach(v => window.map.removeLayer(v));
    if (k.editingIndex == null) {
      if (ed.line) window.map.removeLayer(ed.line);
    } else {
      const f = k.features[k.editingIndex];
      if (f && f.line) f.line.setLatLngs(f.latlngs);
    }
  } else if (ed.marker) {
    if (k.editingIndex == null) window.map.removeLayer(ed.marker);
    else ed.marker.dragging.disable();
  }

  k.editing = null;
  k.editingIndex = null;
}

function finishKmzLineMode() {
  discardKmzDraft();
  window.kmzTool.placing = false;
  window.kmzTool.mode = null;
  window.kmzPlacing = false;
  if (window.map && window.map.doubleClickZoom) window.map.doubleClickZoom.enable();
}

function startKmzLine() {
  discardKmzDraft();
  const k = window.kmzTool;
  const n = k.features.filter(f => f.type === 'line').length + 1;
  k.mode = 'line';
  k.placing = true;
  window.kmzPlacing = true;
  k.editingIndex = null;
  k.editing = {
    type: 'line',
    name: 'Line ' + n,
    latlngs: [],
    line: null,
    vertices: []
  };
  if (window.map && window.map.doubleClickZoom) window.map.doubleClickZoom.disable();
}

function syncKmzLine() {
  const ed = window.kmzTool.editing;
  if (!ed || ed.type !== 'line') return;
  if (ed.latlngs.length < 2) {
    if (ed.line) {
      window.map.removeLayer(ed.line);
      ed.line = null;
    }
    return;
  }
  if (!ed.line) {
    ed.line = L.polyline(ed.latlngs, { color: '#1a4a8a', weight: 3 }).addTo(window.map);
  } else {
    ed.line.setLatLngs(ed.latlngs);
  }
}

function addKmzLineVertex(latlng) {
  const k = window.kmzTool;
  if (!k.placing || k.mode !== 'line') return;
  if (!k.editing || k.editing.type !== 'line') startKmzLine();

  const ed = k.editing;
  const index = ed.latlngs.length;
  ed.latlngs.push(L.latLng(latlng.lat, latlng.lng));

  const handle = L.marker(latlng, { draggable: true, icon: kmzVertexIcon() }).addTo(window.map);
  handle.on('click', (e) => L.DomEvent.stopPropagation(e));
  handle.on('dragend', () => {
    if (!k.editing || k.editing.type !== 'line') return;
    k.editing.latlngs[index] = handle.getLatLng();
    syncKmzLine();
  });
  ed.vertices.push(handle);
  syncKmzLine();
  refreshKmzEditPanel();
}

function undoKmzLineVertex() {
  const ed = window.kmzTool.editing;
  if (!ed || ed.type !== 'line' || !ed.latlngs.length) return;
  ed.latlngs.pop();
  const handle = ed.vertices.pop();
  if (handle) window.map.removeLayer(handle);
  syncKmzLine();
  refreshKmzEditPanel();
}

function saveKmzLine() {
  const k = window.kmzTool;
  const ed = k.editing;
  if (!ed || ed.type !== 'line') return;
  if (ed.latlngs.length < 2) {
    alert('A line needs at least two points.');
    return;
  }

  const nameInput = document.getElementById('kmz-name');
  if (nameInput) ed.name = nameInput.value.trim();

  ed.vertices.forEach(v => window.map.removeLayer(v));
  ed.vertices = [];

  const latlngs = ed.latlngs.map(ll => L.latLng(ll.lat, ll.lng));
  if (ed.line) ed.line.setLatLngs(latlngs);
  if (ed.line) kmzCreatedLayer().addLayer(ed.line);
  const saved = {
    type: 'line',
    name: ed.name || ('Line ' + (k.features.length + 1)),
    latlngs: latlngs,
    line: ed.line
  };

  const wasEdit = k.editingIndex != null;
  if (wasEdit) k.features[k.editingIndex] = saved;
  else k.features.push(saved);

  k.editing = null;
  k.editingIndex = null;

  const list = document.getElementById('kmz-feature-list');
  if (list) {
    list.innerHTML = renderKmzFeatureList();
    wireKmzFeatureList();
  }

  const lineBtn = document.getElementById('kmz-add-line');
  if (wasEdit) {
    k.placing = false;
    window.kmzPlacing = false;
    k.mode = null;
    if (lineBtn) lineBtn.textContent = 'Add line';
    if (window.map && window.map.doubleClickZoom) window.map.doubleClickZoom.enable();
    const panel = document.getElementById('kmz-edit-panel');
    if (panel) panel.textContent = 'Saved.';
  } else {
    startKmzLine();
    if (lineBtn) lineBtn.textContent = 'Done';
    refreshKmzEditPanel();
  }
}

function editKmzLine(idx) {
  const k = window.kmzTool;
  discardKmzDraft();
  const f = k.features[idx];
  if (!f || f.type !== 'line') return;

  k.mode = 'line';
  k.placing = true;
  window.kmzPlacing = true;
  k.editingIndex = idx;
  if (window.map && window.map.doubleClickZoom) window.map.doubleClickZoom.disable();

  const latlngs = f.latlngs.map(ll => L.latLng(ll.lat, ll.lng));
  const vertices = latlngs.map((ll, i) => {
    const handle = L.marker(ll, { draggable: true, icon: kmzVertexIcon() }).addTo(window.map);
    handle.on('click', (e) => L.DomEvent.stopPropagation(e));
    handle.on('dragend', () => {
      const ed = k.editing;
      if (!ed || ed.type !== 'line') return;
      ed.latlngs[i] = handle.getLatLng();
      syncKmzLine();
    });
    return handle;
  });

  k.editing = {
    type: 'line',
    name: f.name,
    latlngs: latlngs,
    line: f.line,
    vertices: vertices
  };
  syncKmzLine();

  const lineBtn = document.getElementById('kmz-add-line');
  if (lineBtn) lineBtn.textContent = 'Done';
  const ptBtn = document.getElementById('kmz-add-point');
  if (ptBtn) ptBtn.textContent = 'Add point';
  refreshKmzEditPanel();
}

window.addKmzLineVertex = addKmzLineVertex;





function refreshKmzEditPanel() {
  const panel = document.getElementById('kmz-edit-panel');
  if (!panel) return;
  const ed = window.kmzTool.editing;

  if (!ed) {
    panel.textContent = 'Click Add point or Add line.';
    return;
  }

  if (ed.type === 'line') {
    panel.innerHTML = `
      <div>Name <input id="kmz-name" value="${escKmz(ed.name || '')}" style="width:140px;"></div>
      <div style="margin-top:4px;">Vertices: ${ed.latlngs.length}</div>
      <div style="margin-top:6px;">
        <button type="button" id="kmz-undo-vertex">Undo last</button>
        <button type="button" id="kmz-save-line" style="margin-left:6px;">Save line</button>
      </div>
      <div style="margin-top:4px; color:#555;">Click the map to add a vertex. Drag a dot to move it.</div>
    `;
    document.getElementById('kmz-name').onchange = (e) => { ed.name = e.target.value; };
    document.getElementById('kmz-undo-vertex').onclick = undoKmzLineVertex;
    document.getElementById('kmz-save-line').onclick = saveKmzLine;
    return;
  }

  const ll = ed.latlng;
  panel.innerHTML = `
    <div>Name <input id="kmz-name" value="${escKmz(ed.name || '')}" style="width:140px;"></div>
    <div style="margin-top:4px;">
      Lat <input id="kmz-lat" value="${ll.lat.toFixed(6)}" style="width:90px;">
      Lon <input id="kmz-lng" value="${ll.lng.toFixed(6)}" style="width:90px;">
    </div>
    <button type="button" id="kmz-save-point" style="margin-top:6px;">Save point</button>
  `;
  document.getElementById('kmz-name').onchange = (e) => { ed.name = e.target.value; };
  const move = () => {
    const lat = parseFloat(document.getElementById('kmz-lat').value);
    const lng = parseFloat(document.getElementById('kmz-lng').value);
    if (isNaN(lat) || isNaN(lng)) return;
    ed.latlng = L.latLng(lat, lng);
    ed.marker.setLatLng(ed.latlng);
  };
  document.getElementById('kmz-lat').onchange = move;
  document.getElementById('kmz-lng').onchange = move;
  document.getElementById('kmz-save-point').onclick = saveKmzPoint;
}

function saveKmzPoint() {
  const k = window.kmzTool;
  if (!k.editing) return;
  const ed = k.editing;

  const nameInput = document.getElementById('kmz-name');
  if (nameInput) ed.name = nameInput.value.trim();

  const latInput = document.getElementById('kmz-lat');
  const lngInput = document.getElementById('kmz-lng');
  if (latInput && lngInput) {
    const lat = parseFloat(latInput.value);
    const lng = parseFloat(lngInput.value);
    if (!isNaN(lat) && !isNaN(lng)) {
      ed.latlng = L.latLng(lat, lng);
      ed.marker.setLatLng(ed.latlng);
    }
  }

  ed.marker.dragging.disable();
  const pointName = ed.name || ('Point ' + (k.features.length + 1));
  ed.name = pointName;
  labelKmzMarker(ed.marker, pointName, ed.iconId);
  kmzCreatedLayer().addLayer(ed.marker);

  const saved = {
    type: 'point',
    name: ed.name || ('Point ' + (k.features.length + 1)),
    latlng: ed.latlng,
    iconId: ed.iconId,
    marker: ed.marker
  };

  const wasEdit = k.editingIndex != null;
  if (wasEdit) {
    k.features[k.editingIndex] = saved;
  } else {
    k.features.push(saved);
  }

  k.editing = null;
  k.editingIndex = null;

  if (wasEdit) {
    k.placing = false;
    window.kmzPlacing = false;
    const btn = document.getElementById('kmz-add-point');
    if (btn) btn.textContent = 'Add point';
  }

  const list = document.getElementById('kmz-feature-list');
  if (list) {
    list.innerHTML = renderKmzFeatureList();
    wireKmzFeatureList();
  }

  const panel = document.getElementById('kmz-edit-panel');
  if (panel) {
    panel.textContent = wasEdit
      ? 'Saved.'
      : 'Saved. Click the map for the next point, or Done.';
  }
}

function renderKmzFeatureList() {
  const feats = window.kmzTool.features;
  if (!feats.length) return '<div style="color:#888;">None yet.</div>';
  return feats.map((f, i) => `
    <div style="display:flex; align-items:center; gap:6px; padding:2px 0; border-bottom:1px solid #eee;">
      <span style="flex:1;">${i + 1}. ${escKmz(f.name)} <em style="color:#777;">(${f.type})</em></span>
      <button type="button" class="kmz-edit" data-idx="${i}">Edit</button>
      <button type="button" class="kmz-del" data-idx="${i}">Delete</button>
    </div>
  `).join('');
}


function escKmz(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]
  ));
}

function wireKmzFeatureList() {
  document.querySelectorAll('.kmz-edit').forEach(btn => {
    btn.onclick = () => editKmzFeature(+btn.dataset.idx);
  });
  document.querySelectorAll('.kmz-del').forEach(btn => {
    btn.onclick = () => deleteKmzFeature(+btn.dataset.idx);
  });
}


function editKmzFeature(idx) {
  const k = window.kmzTool;
    const f = k.features[idx];
  if (!f) return;
  if (f.type === 'line') {
    editKmzLine(idx);
    return;
  }
  
  if (!f || f.type !== 'point') return;

  // drop an unsaved draft, but do not remove a saved marker
  if (k.editing && k.editing.marker && k.editingIndex == null) {
    window.map.removeLayer(k.editing.marker);
  }
  if (k.editingIndex != null && k.features[k.editingIndex]) {
    k.features[k.editingIndex].marker.dragging.disable();
  }

  k.placing = false;
  window.kmzPlacing = false;
  k.mode = 'point';
  k.editingIndex = idx;
  k.iconId = f.iconId || k.iconId;

  f.marker.dragging.enable();
  k.editing = {
    type: 'point',
    name: f.name,
    latlng: f.latlng,
    iconId: f.iconId,
    marker: f.marker
  };
  f.marker.off('dragend');
  f.marker.on('dragend', () => {
    if (!k.editing) return;
    k.editing.latlng = f.marker.getLatLng();
    refreshKmzEditPanel();
  });

  const btn = document.getElementById('kmz-add-point');
  if (btn) btn.textContent = 'Add point';
  refreshKmzEditPanel();
}

function deleteKmzFeature(idx) {
  const k = window.kmzTool;
  const f = k.features[idx];
  if (!f) return;
  if (k.editingIndex === idx && k.editing && k.editing.vertices) {
    k.editing.vertices.forEach(v => window.map.removeLayer(v));
    k.editing = null;
    k.editingIndex = null;
  }
  if (f.marker && window.map) window.map.removeLayer(f.marker);
  if (f.line && window.map) window.map.removeLayer(f.line);

  if (k.editingIndex === idx) {
    k.editing = null;
    k.editingIndex = null;
    const panel = document.getElementById('kmz-edit-panel');
    if (panel) panel.textContent = 'Deleted.';
  } else if (k.editingIndex != null && idx < k.editingIndex) {
    k.editingIndex -= 1;
  }

  k.features.splice(idx, 1);
  const list = document.getElementById('kmz-feature-list');
  if (list) {
    list.innerHTML = renderKmzFeatureList();
    wireKmzFeatureList();
  }
}

function renderCreateKmzResults(sidebar) {
  sidebar.innerHTML = `
    <div style="padding:10px; font-size:13px;">
      <h3>Create .kmz — Results</h3>
      <p style="color:#555;">Export from Settings. Saved points are already on the map for Cross Section.</p>
    </div>`;
}
// Create .kmz owns this click handler
if (window.map && !window._kmzClickBound) {
  window._kmzClickBound = true;
  window.map.on('click', function (e) {
    if (window.currentMode !== 'tools') return;
    if (!window.kmzPlacing || !window.kmzTool) return;

    if (window.kmzTool.mode === 'point') {
      placeKmzPoint(e.latlng);
    } else if (window.kmzTool.mode === 'line') {
      addKmzLineVertex(e.latlng);
    }
  });
}

function pauseKmzPlacing() {
  if (!window.kmzTool) return;
  discardKmzDraft();
  window.kmzTool.placing = false;
  window.kmzTool.mode = null;
  window.kmzPlacing = false;
  if (window.map && window.map.doubleClickZoom) window.map.doubleClickZoom.enable();
}

// One layer group, registered the same way an imported .kmz is.
// Cross Section's binder looks for layer ids that start with "kmz-".
function kmzCreatedLayer() {
  const k = window.kmzTool;
  if (!k.layer) {
    k.layer = L.layerGroup();
    if (window.layerDefs) {
      window.layerDefs['kmz-created'] = {
        name: 'Created KMZ',
        group: 'User',
        layer: k.layer,
        opacity: 1,
        source: { label: 'Created in Tools', url: '' }
      };
    }
    if (window.csTool && !window.csTool.kmzName) window.csTool.kmzName = 'Created KMZ';
  }
  if (window.map && !window.map.hasLayer(k.layer)) k.layer.addTo(window.map);
  return k.layer;
}

function labelKmzMarker(marker, name, iconId) {
  const offset = iconId === 'red-circle' ? [0, -10] : [0, -36];
  if (marker.getTooltip && marker.getTooltip()) marker.unbindTooltip();
  marker.bindTooltip(name, {
    permanent: true,
    direction: 'top',
    offset: offset,
    className: 'kmz-label'
  });
}

function xmlEscape(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]
  ));
}

function buildKmzKml() {
  const feats = window.kmzTool.features;
  const styles = KMZ_ICONS.map(ic => `
    <Style id="${ic.id}">
      <IconStyle>
        <Icon><href>${xmlEscape(ic.url)}</href></Icon>
      </IconStyle>
    </Style>`).join('');

  const marks = feats.map(f => {
    if (f.type === 'point' && f.latlng) {
      return `
      <Placemark>
        <name>${xmlEscape(f.name)}</name>
        <styleUrl>#${f.iconId || 'red-circle'}</styleUrl>
        <Point><coordinates>${f.latlng.lng.toFixed(6)},${f.latlng.lat.toFixed(6)},0</coordinates></Point>
      </Placemark>`;
    }
    if (f.type === 'line' && f.latlngs && f.latlngs.length) {
      const coords = f.latlngs.map(ll =>
        ll.lng.toFixed(6) + ',' + ll.lat.toFixed(6) + ',0'
      ).join(' ');
      return `
      <Placemark>
        <name>${xmlEscape(f.name)}</name>
        <Style><LineStyle><color>ff8a4a1a</color><width>3</width></LineStyle></Style>
        <LineString><tessellate>1</tessellate><coordinates>${coords}</coordinates></LineString>
      </Placemark>`;
    }
    return '';
  }).join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Created KMZ</name>
    ${styles}
    ${marks}
  </Document>
</kml>`;
}

async function exportKmz() {
  const feats = window.kmzTool.features;
  if (!feats.length) {
    alert('Save at least one point or line first.');
    return;
  }
  const kml = buildKmzKml();
  let blob;
  let filename = 'borings.kmz';
  if (typeof JSZip === 'function') {
    const zip = new JSZip();
    zip.file('doc.kml', kml);
    blob = await zip.generateAsync({ type: 'blob' });
  } else {
    blob = new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' });
    filename = 'borings.kml';
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

function resetCreateKmz() {
  const k = window.kmzTool;

  if (k.editing) {
    if (k.editing.marker && window.map) window.map.removeLayer(k.editing.marker);
    (k.editing.vertices || []).forEach(v => window.map && window.map.removeLayer(v));
    if (k.editing.line && window.map) window.map.removeLayer(k.editing.line);
  }

  k.features.forEach(f => {
    if (f.marker && window.map) window.map.removeLayer(f.marker);
    if (f.line && window.map) window.map.removeLayer(f.line);
  });

  if (k.draftLayer && window.map) window.map.removeLayer(k.draftLayer);

  k.features = [];
  k.editing = null;
  k.editingIndex = null;
  k.draftLayer = null;
  k.placing = false;
  k.mode = null;
  window.kmzPlacing = false;
  if (window.map && window.map.doubleClickZoom) window.map.doubleClickZoom.enable();
    if (k.layer && window.map) window.map.removeLayer(k.layer);
  k.layer = null;
  if (window.layerDefs) delete window.layerDefs['kmz-created'];
}


})();
