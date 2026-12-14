// tools.js — Cross Section Tool
// Selects KMZ boring markers; pauses Map Viewer identify while selecting.

(function () {
  'use strict';

  const cs = {
    borings: [],
    hScale: 20,
    vScale: 5,
    paper: '11x17',
    mode: 'station',
    startingStation: 0,
    selecting: false
  };

  window.initCrossSectionTool = function () {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;

    sidebar.innerHTML = `
      <div id="cs-panel" style="padding:8px; font-size:13px; height:100%; overflow:auto;">
        <h3 style="margin:0 0 8px 0;">Cross Section</h3>
        <p style="color:#555; margin:0 0 10px 0;">
          Add a .kmz of borings, then click the markers on the map in order.
          Labels (RB-1, etc.) are read automatically. Identify is paused while selecting.
        </p>

        <div style="margin-bottom:10px;">
          <button id="cs-add-kmz" style="width:100%; padding:6px; margin-bottom:6px;">Add .kmz</button>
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
            <label>Horiz. scale</label><br>
            1" = <input id="cs-hscale" type="number" value="20" min="1" step="1" style="width:60px;"> ft
          </div>
          <div>
            <label>Vert. scale</label><br>
            1" = <input id="cs-vscale" type="number" value="5" min="1" step="1" style="width:60px;"> ft
          </div>
          <div>
            <label>Start station (ft)</label><br>
            <input id="cs-start-sta" type="number" value="0" step="1" style="width:80px;">
          </div>
        </div>

        <div style="margin-bottom:8px;">
          <button id="cs-select-mode">Click borings on map to add</button>
          <button id="cs-clear" style="margin-left:6px;">Clear selection</button>
        </div>

        <div id="cs-boring-list" style="border:1px solid #999; background:#fff; min-height:80px; max-height:220px; overflow:auto; margin-bottom:10px; padding:4px;">
          <em style="color:#888;">No borings selected. Add a KMZ then click markers.</em>
        </div>

        <div style="margin-bottom:10px;">
          <button id="cs-plot">Generate Profile</button>
          <button id="cs-export-csv" style="margin-left:6px;">Export CSV</button>
          <button id="cs-export-svg" style="margin-left:6px;">Export SVG (11×17)</button>
        </div>

        <div id="cs-plot-area" style="border:1px solid #808080; background:#f8f8f8; min-height:200px; position:relative;">
          <canvas id="cs-canvas" width="800" height="400" style="width:100%; height:auto; display:block;"></canvas>
          <div id="cs-plot-status" style="position:absolute; top:8px; left:8px; color:#666; font-size:12px;">Profile will appear here</div>
        </div>

        <p style="font-size:11px; color:#777; margin-top:8px;">
          Sandbox. Scales and stationing follow standard practice for 11×17 overlay on plans.
        </p>
      </div>
    `;

    bindUI();
  };

  function bindUI() {
    document.getElementById('cs-add-kmz').addEventListener('click', () => {
      document.getElementById('cs-kmz-file').click();
    });
    document.getElementById('cs-kmz-file').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (typeof window.loadKMZ === 'function') {
        window.loadKMZ(file);
      } else {
        alert('Expose loadKMZ first:\\nwindow.loadKMZ = loadKMZ;');
      }
      e.target.value = '';
    });

    document.getElementById('cs-mode').addEventListener('change', e => cs.mode = e.target.value);
    document.getElementById('cs-hscale').addEventListener('change', e => cs.hScale = parseFloat(e.target.value) || 20);
    document.getElementById('cs-vscale').addEventListener('change', e => cs.vScale = parseFloat(e.target.value) || 5);
    document.getElementById('cs-start-sta').addEventListener('change', e => cs.startingStation = parseFloat(e.target.value) || 0);

    document.getElementById('cs-select-mode').addEventListener('click', () => {
      cs.selecting = !cs.selecting;
      window.csSelecting = cs.selecting;   // flag the main identify handler can check
      const btn = document.getElementById('cs-select-mode');
      if (cs.selecting) {
        btn.textContent = 'Selecting… (click again to stop)';
        document.getElementById('cs-plot-status').textContent = 'Identify paused. Click KMZ markers…';
        if (window.map && !window._csClickBound) {
          window.map.on('click', onMapClickForBoring);
          window._csClickBound = true;
        }
      } else {
        btn.textContent = 'Click borings on map to add';
        document.getElementById('cs-plot-status').textContent = 'Selection paused.';
      }
    });

    document.getElementById('cs-clear').addEventListener('click', () => {
      cs.borings = [];
      cs.selecting = false;
      window.csSelecting = false;
      document.getElementById('cs-select-mode').textContent = 'Click borings on map to add';
      renderBoringList();
      clearPlot();
    });

    document.getElementById('cs-plot').addEventListener('click', generateProfile);
    document.getElementById('cs-export-csv').addEventListener('click', exportCSV);
    document.getElementById('cs-export-svg').addEventListener('click', exportSVG);
  }

  function onMapClickForBoring(e) {
    if (!cs.selecting) return;
    const marker = findKMZMarkerNear(e.latlng);
    if (marker) {
      addBoringFromMarker(marker);
      // Stop further handling if possible
      if (e.originalEvent) {
        L.DomEvent.stopPropagation(e.originalEvent);
      }
    }
  }

  function findKMZMarkerNear(latlng, maxMeters = 80) {
    if (!window.map || !window.layerDefs) return null;
    let best = null;
    let bestDist = maxMeters;
    Object.keys(window.layerDefs).forEach(id => {
      if (!id.startsWith('kmz-')) return;
      const def = window.layerDefs[id];
      if (!def || !def.layer || !window.map.hasLayer(def.layer)) return;
      def.layer.eachLayer(layer => {
        if (!layer.getLatLng) return;
        const d = window.map.distance(latlng, layer.getLatLng());
        if (d < bestDist) {
          bestDist = d;
          best = layer;
        }
      });
    });
    return best;
  }

  function addBoringFromMarker(marker) {
    let name = 'B-' + (cs.borings.length + 1);
    if (marker.getTooltip && marker.getTooltip()) {
      name = marker.getTooltip().getContent() || name;
    }
    const ll = marker.getLatLng();
    if (cs.borings.some(b => b.name === name && b.latlng.equals(ll))) return;

    const boring = {
      id: Date.now() + Math.random(),
      name: name,
      latlng: ll,
      station: cs.startingStation,
      groundElev: null,
      totalDepth: 20,
      ssBottoms: [2.5, 5, 7.5, 10, 12.5, 15, 20]
    };
    cs.borings.push(boring);
    renderBoringList();
    document.getElementById('cs-plot-status').textContent = 'Added ' + name;
  }

  function renderBoringList() {
    const list = document.getElementById('cs-boring-list');
    if (!cs.borings.length) {
      list.innerHTML = '<em style="color:#888;">No borings selected. Add a KMZ then click markers.</em>';
      return;
    }
    list.innerHTML = cs.borings.map((b, i) => `
      <div style="border-bottom:1px solid #ddd; padding:4px 2px; margin-bottom:4px;">
        <strong>${b.name}</strong>
        <span style="float:right; color:#888;">#${i + 1}</span><br>
        Station (ft): <input type="number" data-idx="${i}" data-field="station" value="${b.station}" style="width:70px;" class="cs-field">
        Ground elev (ft): <input type="number" data-idx="${i}" data-field="groundElev" value="${b.groundElev ?? ''}" style="width:70px;" placeholder="DEM" class="cs-field"><br>
        Total depth (ft): <input type="number" data-idx="${i}" data-field="totalDepth" value="${b.totalDepth}" style="width:60px;" class="cs-field">
        SS bottoms (comma ft): <input type="text" data-idx="${i}" data-field="ssBottoms" value="${b.ssBottoms.join(', ')}" style="width:140px;" class="cs-field">
      </div>
    `).join('');

    list.querySelectorAll('.cs-field').forEach(input => {
      input.addEventListener('change', e => {
        const idx = parseInt(e.target.dataset.idx, 10);
        const field = e.target.dataset.field;
        let val = e.target.value;
        if (field === 'ssBottoms') {
          cs.borings[idx].ssBottoms = val.split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n));
        } else if (field === 'groundElev') {
          cs.borings[idx].groundElev = val === '' ? null : parseFloat(val);
        } else {
          cs.borings[idx][field] = parseFloat(val) || 0;
        }
      });
    });
  }

  function generateProfile() {
    if (cs.borings.length < 2) {
      alert('Select at least two borings.');
      return;
    }
    ensureStations();
    const canvas = document.getElementById('cs-canvas');
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const stations = cs.borings.map(b => b.station);
    const minSta = Math.min(...stations);
    const maxSta = Math.max(...stations);
    const elevs = [];
    cs.borings.forEach(b => {
      if (b.groundElev != null) elevs.push(b.groundElev);
      (b.ssBottoms || []).forEach(d => {
        if (b.groundElev != null) elevs.push(b.groundElev - d);
      });
    });
    const minElev = elevs.length ? Math.min(...elevs) - 5 : 0;
    const maxElev = elevs.length ? Math.max(...elevs) + 5 : 100;

    const padL = 50, padR = 20, padT = 30, padB = 40;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    function x(sta) { return padL + ((sta - minSta) / (maxSta - minSta || 1)) * plotW; }
    function y(elev) { return padT + ((maxElev - elev) / (maxElev - minElev || 1)) * plotH; }

    ctx.beginPath();
    cs.borings.forEach((b, i) => {
      const px = x(b.station);
      const py = b.groundElev != null ? y(b.groundElev) : y(maxElev);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = '#1a4a8a';
    ctx.lineWidth = 2;
    ctx.stroke();

    cs.borings.forEach(b => {
      const px = x(b.station);
      if (b.groundElev == null) return;
      (b.ssBottoms || []).forEach((d, si) => {
        const elev = b.groundElev - d;
        const py = y(elev);
        ctx.beginPath();
        ctx.moveTo(px - 4, py);
        ctx.lineTo(px + 4, py);
        ctx.strokeStyle = '#c00';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#c00';
        ctx.font = '10px Tahoma';
        ctx.fillText('SS' + (si + 1), px + 6, py + 3);
      });
      ctx.fillStyle = '#000';
      ctx.font = 'bold 11px Tahoma';
      ctx.fillText(b.name, px - 10, y(b.groundElev) - 6);
    });

    ctx.fillStyle = '#333';
    ctx.font = '12px Tahoma';
    ctx.fillText(`Horiz: 1" = ${cs.hScale}'   Vert: 1" = ${cs.vScale}'   (${cs.mode})`, 10, 16);
    document.getElementById('cs-plot-status').textContent = 'Profile generated.';
  }

  function ensureStations() {
    let cum = cs.startingStation;
    for (let i = 0; i < cs.borings.length; i++) {
      if (i === 0) {
        cs.borings[i].station = cum;
      } else {
        const prev = cs.borings[i - 1].latlng;
        const curr = cs.borings[i].latlng;
        let dist = 0;
        if (window.turf && prev && curr) {
          const line = turf.lineString([[prev.lng, prev.lat], [curr.lng, curr.lat]]);
          dist = turf.length(line, { units: 'feet' });
        } else if (window.map) {
          dist = window.map.distance(prev, curr) * 3.28084;
        } else {
          dist = 100;
        }
        cum += dist;
        if (cs.mode === 'straight' || !cs.borings[i].station) {
          cs.borings[i].station = Math.round(cum);
        }
      }
    }
    renderBoringList();
  }

  function clearPlot() {
    const canvas = document.getElementById('cs-canvas');
    if (canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    const status = document.getElementById('cs-plot-status');
    if (status) status.textContent = 'Profile will appear here';
  }

  function exportCSV() {
    if (!cs.borings.length) return;
    ensureStations();
    let csv = 'Station,Boring,GroundElev,SS_Bottoms\\n';
    cs.borings.forEach(b => {
      csv += `${b.station},"${b.name}",${b.groundElev ?? ''},"${(b.ssBottoms || []).join(';')}"\\n`;
    });
    downloadText(csv, 'cross-section.csv', 'text/csv');
  }

  function exportSVG() {
    alert('True-scale 11×17 SVG is next. CSV works now.');
  }

  function downloadText(text, filename, mime) {
    const blob = new Blob([text], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  window.csTool = cs;
})();
