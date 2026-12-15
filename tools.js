// tools.js — Tools tab side-pane controller
// Menu is the default. Cross Section is one tool among others.

(function () {
  'use strict';

  window.currentToolsView = 'menu';
  window.activeTool = null;   // 'cross-section' or null

  // Called when the Tools tab is activated
  window.showToolsMenu = function () {
    window.currentToolsView = 'menu';
    setToolsButtonActive('tool-list-btn');
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;

    sidebar.innerHTML = `
      <div style="padding:10px; font-size:13px;">
        <h3 style="margin:0 0 12px 0;">Menu</h3>
        <div class="tool-menu-item" data-tool="cross-section" style="padding:8px 10px; margin-bottom:6px; background:#f5f4ea; border:1px solid #808080; border-radius:4px; cursor:pointer;">
          <strong>Cross Section</strong><br>
          <span style="color:#555; font-size:12px;">Plot split-spoon bottoms by elevation so borings can be compared and geology sketched.</span>
        </div>
        <div class="tool-menu-item" style="padding:8px 10px; margin-bottom:6px; background:#eee; border:1px solid #ccc; border-radius:4px; color:#888; cursor:default;">
          <strong>Fieldwork Planning</strong> <em>(coming soon)</em>
        </div>
        <div class="tool-menu-item" style="padding:8px 10px; margin-bottom:6px; background:#eee; border:1px solid #ccc; border-radius:4px; color:#888; cursor:default;">
          <strong>Create .kmz</strong> <em>(coming soon)</em>
        </div>
        <div class="tool-menu-item" style="padding:8px 10px; margin-bottom:6px; background:#eee; border:1px solid #ccc; border-radius:4px; color:#888; cursor:default;">
          <strong>Overlay Plans</strong> <em>(coming soon)</em>
        </div>
        <p style="font-size:11px; color:#777; margin-top:16px;">
          Map Viewer is the geology powerhouse. Tools is where planning starts to turn into field work and sketches.
        </p>
      </div>
    `;
const csItem = sidebar.querySelector('[data-tool="cross-section"]');
if (csItem) {
  csItem.onclick = () => {
    window.activeTool = 'cross-section';
    window.showToolsSettings();
  };
}
csItem.onclick = () => {
  window.activeTool = 'cross-section';
  window.showToolsSettings();
};
  };

window.showToolsSettings = function () {
  window.currentToolsView = 'settings';
  setToolsButtonActive('settings-btn');
  const sidebar = document.getElementById('sidebar');
  if (!sidebar) return;

  if (window.activeTool !== 'cross-section') {
    sidebar.innerHTML = `
      <div style="padding:10px; font-size:13px;">
        <h3 style="margin:0 0 10px 0;">Settings</h3>
        <p style="color:#555;">Select a tool from the Menu first.</p>
      </div>
    `;
    return;
  }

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
        <div>Horiz 1" = <input id="cs-hscale" type="number" value="20" min="1" style="width:50px;"> ft</div>
        <div>Vert 1" = <input id="cs-vscale" type="number" value="5" min="1" style="width:50px;"> ft</div>
        <div>Start sta <input id="cs-start-sta" type="number" value="0" style="width:70px;"></div>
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

  // Wire the controls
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
      if (window.csTool) window.csTool.borings = [];
      window.csSelecting = false;
      const list = document.getElementById('cs-boring-list');
      if (list) list.innerHTML = '<em style="color:#888;">No borings selected.</em>';
      if (selectBtn) selectBtn.textContent = 'Click borings on map to add';
    };
  }
};

  window.showToolsResults = function () {
    window.currentToolsView = 'results';
    setToolsButtonActive('results-btn');
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;
    sidebar.innerHTML = `
      <div style="padding:10px; font-size:13px;">
        <h3 style="margin:0 0 10px 0;">Results</h3>
        <p style="color:#555;">Summary, CSV export, and 11×17 plot download will appear here once a cross section is built.</p>
        <button id="cs-export-csv-placeholder" style="margin-top:8px;">Export CSV (placeholder)</button>
      </div>
    `;
  };

window.showToolsReset = function () {
  window.activeTool = null;
  window.csSelecting = false;
  if (window.csTool) window.csTool.borings = [];
  window.showToolsMenu();
};

  // Temporary Cross Section entry point (keeps existing logic available)
  window.showCrossSectionTool = function () {
    window.currentToolsView = 'cross-section';
    setToolsButtonActive('tool-list-btn'); // stay under Menu conceptually
    if (typeof window.initCrossSectionTool === 'function') {
      // Re-use the previous panel for now; we will split Settings/Results later
      const old = window.initCrossSectionTool;
      // Call a simplified version or the existing one
      initCrossSectionPanel();
    }
  };

  function initCrossSectionPanel() {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;
    sidebar.innerHTML = `
      <div style="padding:8px; font-size:13px;">
        <h3 style="margin:0 0 8px 0;">Cross Section</h3>
        <p style="color:#555; font-size:12px; margin-bottom:8px;">
          Plot split-spoon bottoms against elevation. Compare borings, avoid lab tests on material that will be excavated, then sketch geology.
        </p>
        <button id="cs-back-to-menu" style="margin-bottom:8px;">← Back to Menu</button>
        <div id="cs-working-area">
          <p style="color:#666;">Working area — selection, scales, and plot will be refined here next.</p>
          <p style="font-size:12px; color:#888;">(Previous click-to-select logic can be re-attached once the pane flow is solid.)</p>
        </div>
      </div>
    `;
    document.getElementById('cs-back-to-menu').onclick = window.showToolsMenu;
  }

  function setToolsButtonActive(id) {
    document.querySelectorAll('.tool-group[data-mode="tools"] .tool').forEach(btn => {
      btn.classList.remove('active');
    });
    const el = document.getElementById(id);
    if (el) el.classList.add('active');
  }

  // Keep a stub so older calls don't break
  window.initCrossSectionTool = function () {
    window.showToolsMenu();
  };

  window.csTool = window.csTool || { borings: [], selecting: false };
})();
