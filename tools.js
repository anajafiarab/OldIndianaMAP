// tools.js — Tools tab side-pane controller
// Menu is the default. Cross Section is one tool among others.

(function () {
  'use strict';

  window.currentToolsView = 'menu';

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

    sidebar.querySelector('[data-tool="cross-section"]').onclick = () => {
      window.showCrossSectionTool();
    };
  };

  window.showToolsSettings = function () {
    window.currentToolsView = 'settings';
    setToolsButtonActive('settings-btn');
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;
    sidebar.innerHTML = `
      <div style="padding:10px; font-size:13px;">
        <h3 style="margin:0 0 10px 0;">Settings</h3>
        <p style="color:#555;">Cross Section settings (Add .kmz, mode, scales, stationing) will live here.</p>
        <p style="color:#888; font-size:12px;">Placeholder — wire the actual controls next.</p>
      </div>
    `;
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
    if (window.csTool) {
      window.csTool.borings = [];
      window.csTool.selecting = false;
      window.csSelecting = false;
    }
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
