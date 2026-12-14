// tools.js — Cross Section Tool
// Selects by binding directly to KMZ circleMarkers (they swallow map clicks).

(function () {
  'use strict';

  const cs = {
    borings: [],
    hScale: 20,
    vScale: 5,
    mode: 'station',
    startingStation: 0,
    selecting: false,
    boundMarkers: []
  };

  window.initCrossSectionTool = function () {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;

    sidebar.innerHTML = `
      <div id="cs-panel" style="padding:8px; font-size:13px; height:100%; overflow:auto;">
        <h3 style="margin:0 0 8px 0;">Cross Section</h3>
        <p style="color:#555; margin:0 0 10px 0;">
          Add a .kmz, then turn on selection and click the red markers.
          Identify is paused; clicks go straight to the borings.
        </p>

        <div style="margin-bottom:10px;">
          <button id="cs-add-kmz" style="width:100%; padding:6px;">Add .kmz</button>
          <input type="file" id="cs-kmz-file" accept=".kmz,.kml" style="display:none;">
        </div>

        <div style="margin-bottom:10px;">
          <label>Mode:</label>
          <select id="cs-mode" style="margin-left:6px;">
            <option value="station">Stationing (engineering)</option>
            <option value="straight">Straight-line distance</option>
          </select>
        </div>

        <div style="display:flex; gap:12px; margin-bottom:10px; flex-wrap:wrap;">
          <div>
            Horiz 1" = <input id="cs-hscale" type="number" value="20" min="1" style="width:50px;"> ft
          </div>
          <div>
            Vert 1" = <input id="cs-vscale" type="number" value="5" min="1" style="width:50px;"> ft
          </div>
          <div>
            Start sta <input id="cs-start-sta" type="number" value="0" style="width:70px;">
          </div>
        </div>

        <div style="margin-bottom:8px;">
          <button id="cs-select-mode">Click borings on map to add</button>
          <button id="cs-clear" style="margin-left:6px;">Clear</button>
        </div>

        <div id="cs-boring-list" style="border:1px solid #999; background:#fff; min-height:60px; max-height:200px; overflow:auto; margin-bottom:10px; padding:4px;">
          <em style="color:#888;">No borings selected.</em>
        </div>

        <div style="margin-bottom:10px;">
          <button id="cs-plot">Generate Profile</button>
          <button id="cs-export-csv" style="margin-left:6px;">Export CSV</button>
        </div>

        <div id="cs-plot-area" style="border:1px solid #808080; background:#f8f8f8; min-height:180px;">
          <canvas id="cs-canvas" width="800" height="360" style="width:100%; height:auto;"></canvas>
          <div id="cs-plot-status" style="padding:4px; color:#666; font-size:12px;">Profile will appear here</div>
        </div>
      </div>
    `;

    bindUI();
  };

  function bindUI() {
    document.getElementById('cs-add-kmz').onclick = () => document.getElementById('cs-kmz-file').click();
    document.getElementById('cs-kmz-file').onchange = (e) => {
      const file = e.target.files[0];
      if (file && typeof window.loadKMZ === 'function') window.loadKMZ(file);
      e.target.value = '';
    };

    document.getElementById('cs-mode').onchange = e => cs.mode = e.target.value;
    document.getElementById('cs-hscale').onchange = e => cs.hScale = +e.target.value || 20;
    document.getElementById('cs-vscale').onchange = e => cs.vScale = +e.target.value || 5;
    document.getElementById('cs-start-sta').onchange = e => cs.startingStation = +e.target.value || 0;

    document.getElementById('cs-select-mode').onclick = () => {
      cs.selecting = !cs.selecting;
      window.csSelecting = cs.selecting;
      const btn = document.getElementById('cs-select-mode');
      if (cs.selecting) {
        btn.textContent = 'Selecting… (click markers)';
        document.getElementById('cs-plot-status').textContent = 'Click the red KMZ markers now.';
        bindKMZMarkers();
      } else {
        btn.textContent = 'Click borings on map to add';
        document.getElementById('cs-plot-status').textContent = 'Selection off.';
        unbindKMZMarkers();
      }
    };

    document.getElementById('cs-clear').onclick = () => {
      cs.borings = [];
      cs.selecting = false;
      window.csSelecting = false;
      unbindKMZMarkers();
      document.getElementById('cs-select-mode').textContent = 'Click borings on map to add';
      renderBoringList();
      clearPlot();
    };

    document.getElementById('cs-plot').onclick = generateProfile;
    document.getElementById('cs-export-csv').onclick = exportCSV;
  }

  function bindKMZMarkers() {
    unbindKMZMarkers();
    if (!window.layerDefs || !window.map) return;
    Object.keys(window.layerDefs).forEach(id => {
      if (!id.startsWith('kmz-')) return;
      const def = window.layerDefs[id];
      if (!def.layer || !window.map.hasLayer(def.layer)) return;
      def.layer.eachLayer(layer => {
        if (!layer.getLatLng) return;
        // Prefer the one that has the tooltip (the labeled circle)
        const handler = function () {
          if (!cs.selecting) return;
          addBoringFromMarker(layer);
        };
        layer.on('click', handler);
        cs.boundMarkers.push({ layer, handler });
      });
    });
    document.getElementById('cs-plot-status').textContent =
      'Bound ' + cs.boundMarkers.length + ' markers. Click them.';
  }

  function unbindKMZMarkers() {
    cs.boundMarkers.forEach(({ layer, handler }) => {
      layer.off('click', handler);
    });
    cs.boundMarkers = [];
  }

  function addBoringFromMarker(marker) {
    let name = 'B-' + (cs.borings.length + 1);
    if (marker.getTooltip && marker.getTooltip()) {
      const t = marker.getTooltip().getContent();
      if (t) name = t;
    }
    const ll = marker.getLatLng();
    if (cs.borings.some(b => b.latlng.equals(ll))) return;

    cs.borings.push({
      id: Date.now() + Math.random(),
      name: name,
      latlng: ll,
      station: cs.startingStation,
      groundElev: null,
      totalDepth: 20,
      ssBottoms: [2.5, 5, 7.5, 10, 12.5, 15, 20]
    });
    renderBoringList();
    document.getElementById('cs-plot-status').textContent = 'Added ' + name;
  }

  function renderBoringList() {
    const list = document.getElementById('cs-boring-list');
    if (!cs.borings.length) {
      list.innerHTML = '<em style="color:#888;">No borings selected.</em>';
      return;
    }
    list.innerHTML = cs.borings.map((b, i) => `
      <div style="border-bottom:1px solid #ddd; padding:3px 2px;">
        <strong>${b.name}</strong> #${i + 1}<br>
        Sta: <input type="number" data-idx="${i}" data-field="station" value="${b.station}" style="width:70px;" class="cs-field">
        Elev: <input type="number" data-idx="${i}" data-field="groundElev" value="${b.groundElev ?? ''}" style="width:70px;" placeholder="DEM" class="cs-field">
        Depth: <input type="number" data-idx="${i}" data-field="totalDepth" value="${b.totalDepth}" style="width:50px;" class="cs-field">
        SS: <input type="text" data-idx="${i}" data-field="ssBottoms" value="${b.ssBottoms.join(', ')}" style="width:120px;" class="cs-field">
      </div>
    `).join('');

    list.querySelectorAll('.cs-field').forEach(input => {
      input.onchange = e => {
        const idx = +e.target.dataset.idx;
        const field = e.target.dataset.field;
        const val = e.target.value;
        if (field === 'ssBottoms') {
          cs.borings[idx].ssBottoms = val.split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n));
        } else if (field === 'groundElev') {
          cs.borings[idx].groundElev = val === '' ? null : +val;
        } else {
          cs.borings[idx][field] = +val || 0;
        }
      };
    });
  }

  function generateProfile() {
    if (cs.borings.length < 2) { alert('Need at least two borings'); return; }
    ensureStations();
    const canvas = document.getElementById('cs-canvas');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const stations = cs.borings.map(b => b.station);
    const minSta = Math.min(...stations), maxSta = Math.max(...stations);
    const elevs = [];
    cs.borings.forEach(b => {
      if (b.groundElev != null) {
        elevs.push(b.groundElev);
        b.ssBottoms.forEach(d => elevs.push(b.groundElev - d));
      }
    });
    const minElev = elevs.length ? Math.min(...elevs) - 5 : 0;
    const maxElev = elevs.length ? Math.max(...elevs) + 5 : 100;

    const pad = { l: 40, r: 10, t: 20, b: 30 };
    const pw = canvas.width - pad.l - pad.r;
    const ph = canvas.height - pad.t - pad.b;
    const x = sta => pad.l + (sta - minSta) / (maxSta - minSta || 1) * pw;
    const y = el => pad.t + (maxElev - el) / (maxElev - minElev || 1) * ph;

    ctx.beginPath();
    cs.borings.forEach((b, i) => {
      const px = x(b.station);
      const py = b.groundElev != null ? y(b.groundElev) : y(maxElev);
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    });
    ctx.strokeStyle = '#1a4a8a'; ctx.lineWidth = 2; ctx.stroke();

    cs.borings.forEach(b => {
      if (b.groundElev == null) return;
      const px = x(b.station);
      b.ssBottoms.forEach((d, si) => {
        const py = y(b.groundElev - d);
        ctx.beginPath(); ctx.moveTo(px - 3, py); ctx.lineTo(px + 3, py);
        ctx.strokeStyle = '#c00'; ctx.stroke();
        ctx.fillStyle = '#c00'; ctx.font = '9px Tahoma';
        ctx.fillText('SS' + (si + 1), px + 5, py + 3);
      });
      ctx.fillStyle = '#000'; ctx.font = 'bold 11px Tahoma';
      ctx.fillText(b.name, px - 8, y(b.groundElev) - 4);
    });
    document.getElementById('cs-plot-status').textContent = 'Profile ready.';
  }

  function ensureStations() {
    let cum = cs.startingStation;
    cs.borings.forEach((b, i) => {
      if (i === 0) b.station = cum;
      else {
        let dist = 0;
        if (window.turf) {
          dist = turf.length(turf.lineString([
            [cs.borings[i-1].latlng.lng, cs.borings[i-1].latlng.lat],
            [b.latlng.lng, b.latlng.lat]
          ]), { units: 'feet' });
        } else if (window.map) {
          dist = window.map.distance(cs.borings[i-1].latlng, b.latlng) * 3.28084;
        }
        cum += dist;
        if (cs.mode === 'straight') b.station = Math.round(cum);
      }
    });
    renderBoringList();
  }

  function clearPlot() {
    const c = document.getElementById('cs-canvas');
    if (c) c.getContext('2d').clearRect(0, 0, c.width, c.height);
  }

  function exportCSV() {
    if (!cs.borings.length) return;
    ensureStations();
    let csv = 'Station,Boring,GroundElev,SS_Bottoms\n';
    cs.borings.forEach(b => {
      csv += `${b.station},"${b.name}",${b.groundElev ?? ''},"${b.ssBottoms.join(';')}"\n`;
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'cross-section.csv';
    a.click();
  }

  window.csTool = cs;
})();
