// weather.js — Weather tab for Old Indiana Map
//
// Drop this file next to map_tools.html and load it the same way as tools.js,
// after the map script (that script already sets window.map):
//
//   var w = document.createElement('script');
//   w.src = 'weather.js?v=' + Date.now();
//   document.body.appendChild(w);
//
// No other edit is required. The Weather tab, Options, Results, and Reset
// buttons are already in the page. This file binds them.
//
// Radar draws above Map Viewer layers (polygons, lines, images, and
// markers). Tooltips and popups stay above it. The pane ignores the
// mouse, so a click still identifies whatever is underneath.
//
// Source order: NWS nowCOAST MRMS mosaic, then the Iowa Environmental
// Mesonet NEXRAD composite if NWS does not answer. The user can pin either.

(function () {
  'use strict';

  if (window.__oimWeather) return;
  window.__oimWeather = true;

  var STORE = 'oimWeather';
  var TZ = 'America/Indiana/Indianapolis';
  var NWS_URL = 'https://nowcoast.noaa.gov/geoserver/ows';
  var NWS_LAYER = 'weather_radar:conus_base_reflectivity_mosaic';
  var NWS_CAPS = NWS_URL + '?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities';
  var IEM_URL = 'https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0q.cgi';

  // Classic NWS reflectivity colors, 5 dBZ steps. A legend, not a measurement.
  var DBZ = [
    [5, '#04e9e7'], [10, '#019ff4'], [15, '#0300f4'], [20, '#02fd02'],
    [25, '#01c501'], [30, '#008e00'], [35, '#fdf802'], [40, '#e5bc00'],
    [45, '#fd9500'], [50, '#fd0000'], [55, '#d40000'], [60, '#c80000'],
    [65, '#ff00f0'], [70, '#9600b4'], [75, '#ad90f0']
  ];

  var COMING = [
    'Base velocity',
    '1-hour precipitation',
    'Storm-total precipitation',
    'Echo tops',
    'Weather stations (ASOS / AWOS)',
    'USGS stream gages',
    'NWS watches and warnings'
  ];

  var state = loadState();
  var playTimer = null;
  var followTimer = null;
  var frameTimer = null;
  var tileErrors = 0;
  var tileTimer = null;

  function defaults() {
    return {
      radarOn: false,
      opened: false,
      source: 'auto',
      opacity: 65,
      legend: true,
      follow: true,
      speed: 500,
      windowMin: 60,
      view: 'options'
    };
  }

  function loadState() {
    var d = defaults();
    try {
      var saved = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (!saved) return d;
      Object.keys(d).forEach(function (k) {
        if (saved[k] !== undefined) d[k] = saved[k];
      });
    } catch (e) { /* keep defaults */ }
    return d;
  }

  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({
        radarOn: state.radarOn,
        opened: state.opened,
        source: state.source,
        opacity: state.opacity,
        legend: state.legend,
        follow: state.follow,
        speed: state.speed,
        windowMin: state.windowMin,
        view: state.view
      }));
    } catch (e) { /* private mode */ }
  }

  // Runtime fields that are not stored.
  state.frames = [];
  state.provider = null;
  state.index = 0;
  state.loading = false;
  state.error = '';
  state.note = '';
  state.layer = null;
  state.legendCtl = null;
  state.marker = null;
  state.click = null;
  state.playing = false;
  state.failingOver = false;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&', '<': '<', '>': '>', '"': '"', "'": '&#39;' }[c];
    });
  }

  function extractTimes(xml, layerName) {
    var token = '<Name>' + layerName + '</Name>';
    var i = xml.indexOf(token);
    if (i < 0) return [];
    var slice = xml.slice(i, i + 30000);
    var nextLayer = slice.indexOf('<Layer');
    var region = nextLayer > 0 ? slice.slice(0, nextLayer) : slice;
    var d = region.indexOf('<Dimension name="time"');
    if (d < 0) return [];
    var dim = region.slice(d);
    var close = dim.indexOf('</Dimension>');
    if (close < 0) return [];
    var inner = dim.slice(0, close);
    var gt = inner.indexOf('>');
    if (gt < 0) return [];
    return inner.slice(gt + 1).split(',').map(function (s) {
      return s.trim();
    }).filter(Boolean);
  }

  function iemFrames() {
    var now = Date.now();
    var mins = [55, 50, 45, 40, 35, 30, 25, 20, 15, 10, 5, 0];
    return mins.map(function (m) {
      var layer = m === 0
        ? 'nexrad-n0q-900913'
        : ('nexrad-n0q-900913-m' + (m < 10 ? '0' : '') + m + 'm');
      return { t: new Date(now - m * 60000).toISOString(), layer: layer, est: true };
    });
  }

  function visibleFrames() {
    var all = state.frames || [];
    if (!all.length) return [];
    if (!state.windowMin) return all;
    var last = new Date(all[all.length - 1].t).getTime();
    var cut = last - state.windowMin * 60000;
    var v = all.filter(function (f) { return new Date(f.t).getTime() >= cut; });
    return v.length ? v : [all[all.length - 1]];
  }

  function clampIndex() {
    var n = visibleFrames().length;
    if (!n) { state.index = 0; return; }
    if (state.index > n - 1) state.index = n - 1;
    if (state.index < 0) state.index = 0;
  }

  function currentFrame() {
    var frames = visibleFrames();
    if (!frames.length) return null;
    clampIndex();
    return frames[state.index];
  }

  function keepIndex(oldT) {
    var frames = visibleFrames();
    if (!frames.length) { state.index = 0; return; }
    if (state.follow || !oldT) {
      state.index = frames.length - 1;
      return;
    }
    var target = new Date(oldT).getTime();
    var best = 0;
    var bestDt = Infinity;
    for (var i = 0; i < frames.length; i++) {
      var dt = Math.abs(new Date(frames[i].t).getTime() - target);
      if (dt < bestDt) { bestDt = dt; best = i; }
    }
    state.index = best;
  }

  function clockOf(iso, est) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) {
      return { utc: '—', local: '—', age: '' };
    }
    var utc = d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
    var local = d.toLocaleString('en-US', {
      timeZone: TZ,
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short'
    });
    var ageMin = Math.round((Date.now() - d.getTime()) / 60000);
    var age = ageMin <= 1 ? 'current' : (ageMin + ' min ago');
    if (est) age = 'about ' + age;
    return { utc: utc, local: local, age: age };
  }

  function providerLabel() {
    return state.provider === 'iem'
      ? 'IEM backup (NEXRAD composite)'
      : 'NWS nowCOAST (MRMS)';
  }

  function statusText() {
    if (state.loading) {
      return state.source === 'iem' ? 'Loading IEM backup…' : 'Loading NWS frames…';
    }
    if (state.error) return state.error;
    if (!state.frames.length) return 'No radar frames yet.';
    var n = visibleFrames().length;
    var all = state.frames.length;
    var count = (n === all)
      ? (n + (n === 1 ? ' frame' : ' frames'))
      : (n + ' of ' + all + ' frames');
    var msg = providerLabel() + ' · ' + count;
    if (state.note) msg += '. ' + state.note;
    return msg;
  }

  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error('timeout')); }, ms);
      promise.then(function (v) {
        clearTimeout(t);
        resolve(v);
      }, function (e) {
        clearTimeout(t);
        reject(e);
      });
    });
  }

  function ensurePane() {
    var map = window.map;
    if (map.getPane('radarPane')) return;
    var pane = map.createPane('radarPane');
    // overlayPane is 400, markerPane is 600, tooltipPane is 650, popupPane is 700.
    pane.style.zIndex = '620';
    pane.style.pointerEvents = 'none';
    if (!map.getPane('wxHitPane')) {
      var hit = map.createPane('wxHitPane');
      hit.style.zIndex = '680';
    }
  }

  function makeLayer() {
    var frame = currentFrame();
    var opacity = state.opacity / 100;
    if (state.provider === 'iem') {
      return L.tileLayer.wms(IEM_URL, {
        layers: frame ? frame.layer : 'nexrad-n0q-900913',
        format: 'image/png',
        transparent: true,
        version: '1.1.1',
        opacity: opacity,
        pane: 'radarPane',
        attribution: 'NEXRAD composite via Iowa Environmental Mesonet'
      });
    }
    return L.tileLayer.wms(NWS_URL, {
      layers: NWS_LAYER,
      format: 'image/png',
      transparent: true,
      version: '1.3.0',
      time: frame ? frame.t : '',
      opacity: opacity,
      pane: 'radarPane',
      attribution: 'NWS MRMS via nowCOAST'
    });
  }

  function onTileError() {
    tileErrors += 1;
    clearTimeout(tileTimer);
    tileTimer = setTimeout(function () { tileErrors = 0; }, 10000);
    if (tileErrors < 5) return;
    tileErrors = 0;
    if (state.provider !== 'nws') {
      state.error = 'Radar tiles are not loading.';
      renderIfWeather();
      return;
    }
    if (state.source === 'nws') {
      state.error = 'NWS tiles are not loading. Switch Source to the IEM backup, or reload times.';
      renderIfWeather();
      return;
    }
    if (state.source === 'auto' && !state.failingOver) {
      state.failingOver = true;
      state.note = 'NWS tiles failed. Showing the IEM backup.';
      loadIem();
    }
  }

  function applyFrame() {
    if (!state.layer) return;
    var frame = currentFrame();
    if (!frame) return;
    if (state.provider === 'iem') state.layer.setParams({ layers: frame.layer });
    else state.layer.setParams({ time: frame.t });
    paintLiveReadout();
    updateLegend();
  }

  function scheduleFrame() {
    clearTimeout(frameTimer);
    frameTimer = setTimeout(applyFrame, 80);
  }

  function syncLayer() {
    var map = window.map;
    if (!map) return;
    ensurePane();
    if (!state.radarOn || !state.frames.length) {
      if (state.layer && map.hasLayer(state.layer)) map.removeLayer(state.layer);
      stopPlay();
      updateLegend();
      return;
    }
    var stale = !state.layer || state.layer._wxProvider !== state.provider;
    if (stale) {
      if (state.layer && map.hasLayer(state.layer)) map.removeLayer(state.layer);
      state.layer = makeLayer();
      state.layer._wxProvider = state.provider;
      state.layer.on('tileerror', onTileError);
    }
    if (!map.hasLayer(state.layer)) state.layer.addTo(map);
    state.layer.setOpacity(state.opacity / 100);
    applyFrame();
  }

  function legendInner() {
    var frame = currentFrame();
    var clk = frame ? clockOf(frame.t, frame.est) : null;
    var src = state.provider === 'iem' ? 'IEM NEXRAD backup' : 'NWS MRMS';
    var bar = DBZ.map(function (s) {
      return '<span style="flex:1; background:' + s[1] + ';"></span>';
    }).join('');
    return ''
      + '<div style="font-weight:bold; margin-bottom:3px;">Base reflectivity</div>'
      + '<div style="display:flex; height:10px; border:1px solid #666;">' + bar + '</div>'
      + '<div style="display:flex; justify-content:space-between; font-size:10px; margin-top:1px;">'
      + '<span>5</span><span>25</span><span>45</span><span>75 dBZ</span></div>'
      + '<div class="wx-legend-time" style="margin-top:3px;">' + (clk ? esc(clk.utc) : '—') + '</div>'
      + '<div style="color:#444;">' + esc(src) + (clk ? ' · ' + esc(clk.age) : '') + '</div>';
  }

  function updateLegend() {
    var map = window.map;
    if (!map) return;
    var show = !!(state.radarOn && state.legend && state.layer && map.hasLayer(state.layer));
    if (!show) {
      if (state.legendCtl) {
        map.removeControl(state.legendCtl);
        state.legendCtl = null;
      }
      return;
    }
    if (!state.legendCtl) {
      var Legend = L.Control.extend({
        options: { position: 'bottomleft' },
        onAdd: function () {
          var div = L.DomUtil.create('div', 'wx-legend');
          div.innerHTML = legendInner();
          L.DomEvent.disableClickPropagation(div);
          return div;
        }
      });
      state.legendCtl = new Legend();
      state.legendCtl.addTo(map);
    } else {
      var el = document.querySelector('.wx-legend');
      if (el) el.innerHTML = legendInner();
    }
  }

  function paintLiveReadout() {
    var frame = currentFrame();
    var clk = frame ? clockOf(frame.t, frame.est) : null;
    var label = document.getElementById('wx-time-label');
    var slider = document.getElementById('wx-time');
    if (label && clk) {
      label.textContent = clk.local + ' · ' + clk.age;
    }
    if (slider && document.body.contains(slider)) {
      var n = visibleFrames().length;
      slider.max = String(Math.max(0, n - 1));
      slider.value = String(state.index);
    }
    var play = document.getElementById('wx-play');
    if (play) play.textContent = state.playing ? 'Pause' : 'Play';
  }

  function stopPlay() {
    state.playing = false;
    if (playTimer) {
      clearInterval(playTimer);
      playTimer = null;
    }
    var play = document.getElementById('wx-play');
    if (play) play.textContent = 'Play';
  }

  function startPlay() {
    var frames = visibleFrames();
    if (frames.length < 2) return;
    stopPlay();
    state.playing = true;
    state.follow = false;
    var follow = document.getElementById('wx-follow');
    if (follow) follow.checked = false;
    save();
    var play = document.getElementById('wx-play');
    if (play) play.textContent = 'Pause';
    playTimer = setInterval(function () {
      var n = visibleFrames().length;
      if (n < 2) { stopPlay(); return; }
      state.index = (state.index + 1) % n;
      applyFrame();
    }, state.speed);
  }

  function togglePlay() {
    if (state.playing) stopPlay();
    else startPlay();
  }

  function step(dir) {
    stopPlay();
    state.follow = false;
    var follow = document.getElementById('wx-follow');
    if (follow) follow.checked = false;
    var n = visibleFrames().length;
    if (!n) return;
    state.index = (state.index + dir + n) % n;
    save();
    applyFrame();
  }

  function jumpLatest() {
    stopPlay();
    state.follow = true;
    var follow = document.getElementById('wx-follow');
    if (follow) follow.checked = true;
    state.index = Math.max(0, visibleFrames().length - 1);
    save();
    applyFrame();
  }

  function loadIem(soft) {
    var prev = currentFrame();
    state.frames = iemFrames();
    state.provider = 'iem';
    state.loading = false;
    state.error = '';
    state.failingOver = false;
    keepIndex(prev && prev.t);
    save();
    finishLoad(soft);
  }

  function loadNws(soft) {
    var prev = currentFrame();
    if (!soft) {
      state.loading = true;
      state.error = '';
      renderIfWeather();
    }
    return withTimeout(fetch(NWS_CAPS, { headers: { Accept: 'text/xml' } }).then(function (r) {
      if (!r.ok) throw new Error('NWS ' + r.status);
      return r.text();
    }), 12000).then(function (xml) {
      var times = extractTimes(xml, NWS_LAYER);
      if (!times.length) throw new Error('empty');
      state.frames = times.map(function (t) {
        return { t: t, layer: NWS_LAYER, est: false };
      });
      state.provider = 'nws';
      state.loading = false;
      state.note = '';
      state.failingOver = false;
      keepIndex(prev && prev.t);
      save();
      finishLoad(soft);
    });
  }

  // soft = refresh frames and the clock without rebuilding the sidebar
  function finishLoad(soft) {
    syncLayer();
    var status = document.getElementById('wx-status');
    if (soft && status) {
      status.textContent = statusText();
      return;
    }
    renderIfWeather();
  }

  function loadFrames(soft) {
    if (state.source === 'iem') {
      loadIem(soft);
      return;
    }
    loadNws(soft).catch(function () {
      if (state.source === 'nws') {
        state.loading = false;
        state.error = 'NWS did not answer. Switch Source to the IEM backup, or reload times.';
        renderIfWeather();
        return;
      }
      state.note = 'NWS did not answer. Showing the IEM backup.';
      loadIem(false);
    });
  }

  function setWeatherButton(id) {
    document.querySelectorAll('.tool-group[data-mode="weather"] .tool').forEach(function (btn) {
      btn.classList.remove('active');
    });
    var el = document.getElementById(id);
    if (el) el.classList.add('active');
  }

  function weatherOpen() {
    return window.currentMode === 'weather';
  }

  function renderIfWeather() {
    if (!weatherOpen()) {
      paintLiveReadout();
      return;
    }
    if (state.view === 'results') renderResults();
    else renderOptions();
  }

  function rangeHtml(id, min, max, step, value) {
    return '<input class="wx-range" id="' + id + '" type="range" min="' + min
      + '" max="' + max + '" step="' + step + '" value="' + value + '">';
  }

  function comingHtml() {
    return COMING.map(function (name) {
      return '<div class="wx-soon"><strong>' + esc(name) + '</strong> <em>(coming soon)</em></div>';
    }).join('');
  }

  function renderOptions() {
    state.view = 'options';
    save();
    setWeatherButton('radar-btn');
    var sidebar = document.getElementById('sidebar');
    if (!sidebar) return;

    var frame = currentFrame();
    var clk = frame ? clockOf(frame.t, frame.est) : null;
    var n = visibleFrames().length;
    var timeLabel = clk ? (clk.local + ' · ' + clk.age) : 'No frame yet';
    var checked = state.radarOn ? ' checked' : '';
    var legendOn = state.legend ? ' checked' : '';
    var followOn = state.follow ? ' checked' : '';

    function radio(val, label) {
      var on = state.source === val ? ' checked' : '';
      return '<label class="wx-radio"><input type="radio" name="wx-source" value="' + val + '"'
        + on + '> ' + label + '</label>';
    }

    sidebar.innerHTML = ''
      + '<h3>Options</h3>'
      + '<p id="wx-status" class="wx-status">' + esc(statusText()) + '</p>'

      + '<div class="wx-sec">Layers</div>'
      + '<label class="layer-item"><input type="checkbox" id="wx-on"' + checked + '>'
      + '<span>Base reflectivity</span></label>'
      + '<p class="wx-help">Quality-controlled mosaic, about 1 km, lowest tilt. '
      + 'Draws on top of Map Viewer layers. '
      + 'Stays on the map when you return to Map Viewer.</p>'

      + '<div class="wx-sec">Source</div>'
      + radio('auto', 'NWS, then IEM if NWS fails')
      + radio('nws', 'NWS only')
      + radio('iem', 'IEM backup only')
      + '<p class="wx-help">NWS is the MRMS composite from nowCOAST. '
      + 'IEM is the Iowa State NEXRAD composite, about 5 minutes apart. '
      + 'IEM times are approximate.</p>'

      + '<div class="wx-sec">Opacity <span id="wx-op-val">' + state.opacity + '%</span></div>'
      + rangeHtml('wx-opacity', 0, 100, 1, state.opacity)

      + '<div class="wx-sec">Time</div>'
      + '<div id="wx-time-label" class="wx-time">' + esc(timeLabel) + '</div>'
      + rangeHtml('wx-time', 0, Math.max(0, n - 1), 1, Math.min(state.index, Math.max(0, n - 1)))
      + '<div class="wx-transport">'
      + '<button type="button" id="wx-back">Step back</button>'
      + '<button type="button" id="wx-play">' + (state.playing ? 'Pause' : 'Play') + '</button>'
      + '<button type="button" id="wx-fwd">Step forward</button>'
      + '<button type="button" id="wx-latest">Latest</button>'
      + '</div>'

      + '<div class="wx-sec">Speed <span id="wx-speed-val">' + (state.speed / 1000).toFixed(1) + ' s</span></div>'
      + rangeHtml('wx-speed', 200, 1600, 100, state.speed)

      + '<label class="wx-field">Time window '
      + '<select id="wx-window">'
      + windowOption(30, '30 minutes')
      + windowOption(60, '1 hour')
      + windowOption(120, '2 hours')
      + windowOption(240, '4 hours')
      + windowOption(0, 'All available')
      + '</select></label>'

      + '<label class="layer-item" style="margin-top:8px;"><input type="checkbox" id="wx-legend"' + legendOn + '>'
      + '<span>Legend on map</span></label>'
      + '<label class="layer-item"><input type="checkbox" id="wx-follow"' + followOn + '>'
      + '<span>Follow latest</span></label>'
      + '<p class="wx-help">Follow latest jumps to the newest frame when times reload. '
      + 'Scrubbing or playing turns it off and holds your frame.</p>'

      + '<button type="button" id="wx-reload" class="wx-reload">Reload times</button>'

      + '<div class="wx-sec">Coming soon</div>'
      + comingHtml()

      + '<p class="wx-foot">Reset on this tab restores these radar defaults. '
      + 'It does not clear Map Viewer layers.</p>';

    bindOptionEvents();
    paintLiveReadout();
  }

  function windowOption(min, label) {
    var on = Number(state.windowMin) === min ? ' selected' : '';
    return '<option value="' + min + '"' + on + '>' + label + '</option>';
  }

  function bindOptionEvents() {
    var on = document.getElementById('wx-on');
    if (on) on.onchange = function () {
      state.radarOn = on.checked;
      save();
      syncLayer();
    };

    document.querySelectorAll('input[name="wx-source"]').forEach(function (el) {
      el.onchange = function () {
        if (!el.checked) return;
        state.source = el.value;
        state.note = '';
        state.error = '';
        state.failingOver = false;
        save();
        loadFrames();
      };
    });

    var op = document.getElementById('wx-opacity');
    if (op) op.oninput = function () {
      state.opacity = +op.value;
      var lab = document.getElementById('wx-op-val');
      if (lab) lab.textContent = state.opacity + '%';
      if (state.layer) state.layer.setOpacity(state.opacity / 100);
      save();
    };

    var time = document.getElementById('wx-time');
    if (time) time.oninput = function () {
      stopPlay();
      state.follow = false;
      var follow = document.getElementById('wx-follow');
      if (follow) follow.checked = false;
      state.index = +time.value;
      save();
      scheduleFrame();
      paintLiveReadout();
    };

    var back = document.getElementById('wx-back');
    if (back) back.onclick = function () { step(-1); };
    var fwd = document.getElementById('wx-fwd');
    if (fwd) fwd.onclick = function () { step(1); };
    var play = document.getElementById('wx-play');
    if (play) play.onclick = togglePlay;
    var latest = document.getElementById('wx-latest');
    if (latest) latest.onclick = jumpLatest;

    var speed = document.getElementById('wx-speed');
    if (speed) speed.oninput = function () {
      state.speed = +speed.value;
      var lab = document.getElementById('wx-speed-val');
      if (lab) lab.textContent = (state.speed / 1000).toFixed(1) + ' s';
      save();
      if (state.playing) startPlay();
    };

    var win = document.getElementById('wx-window');
    if (win) win.onchange = function () {
      var prev = currentFrame();
      state.windowMin = +win.value;
      keepIndex(prev && prev.t);
      save();
      applyFrame();
      renderOptions();
    };

    var legend = document.getElementById('wx-legend');
    if (legend) legend.onchange = function () {
      state.legend = legend.checked;
      save();
      updateLegend();
    };

    var follow = document.getElementById('wx-follow');
    if (follow) follow.onchange = function () {
      state.follow = follow.checked;
      save();
      if (state.follow) jumpLatest();
    };

    var reload = document.getElementById('wx-reload');
    if (reload) reload.onclick = function () { loadFrames(); };
  }

  function renderResults() {
    state.view = 'results';
    save();
    setWeatherButton('precip-btn');
    var sidebar = document.getElementById('sidebar');
    if (!sidebar) return;

    var frame = currentFrame();
    var clk = frame ? clockOf(frame.t, frame.est) : null;
    var html = '<h3>Results</h3>';

    if (!state.radarOn) {
      html += '<p class="wx-help">Radar is off. Turn on base reflectivity under Options.</p>';
    } else if (clk) {
      html += '<div class="wx-sec">Frame</div>'
        + row('Product', 'Base reflectivity')
        + row('Source', providerLabel())
        + row('UTC', clk.utc)
        + row('Indiana', clk.local)
        + row('Age', clk.age);
    } else {
      html += '<p class="wx-help">' + esc(statusText()) + '</p>';
    }

    html += '<div class="wx-sec">Location</div>';
    if (state.click) {
      html += row('Latitude', state.click.lat.toFixed(5))
        + row('Longitude', state.click.lng.toFixed(5));
    } else {
      html += '<p class="wx-help">Click the map. The point is recorded here with the frame that was showing.</p>';
    }

    html += '<div class="wx-sec">Coming soon</div>'
      + '<p class="wx-help">A click will list a weather station or a USGS gage the same way Map Viewer lists a boring or a bridge.</p>'
      + '<div class="wx-soon"><strong>Weather stations (ASOS / AWOS)</strong> <em>(coming soon)</em></div>'
      + '<div class="wx-soon"><strong>USGS stream gages</strong> <em>(coming soon)</em></div>';

    sidebar.innerHTML = html;
  }

  function row(label, value) {
    return '<div class="cs-boring-row"><strong>' + esc(label) + '</strong> ' + esc(value) + '</div>';
  }

  function onWeatherMapClick(e) {
    if (!e || !e.latlng || window.currentMode !== 'weather') return;
    state.click = { lat: e.latlng.lat, lng: e.latlng.lng };
    var map = window.map;
    if (state.marker) map.removeLayer(state.marker);
    state.marker = L.circleMarker(e.latlng, {
      radius: 6,
      color: '#113d43',
      weight: 2,
      fillColor: '#ffcc00',
      fillOpacity: 0.95,
      pane: 'wxHitPane'
    }).addTo(map);
    state.view = 'results';
    renderResults();
  }

  window.onWeatherMapClick = onWeatherMapClick;

  function guardIdentify() {
    var map = window.map;
    var ev = map && map._events && map._events.click;
    if (!ev || !ev.length) return;
    for (var i = 0; i < ev.length; i++) {
      var h = ev[i];
      if (!h || h._wxWrapped || typeof h.fn !== 'function') continue;
      var src = '';
      try { src = Function.prototype.toString.call(h.fn); } catch (e) { src = ''; }
      if (src.indexOf('pointInLayer') === -1) continue;
      (function (handler, orig) {
        handler.fn = function (evn) {
          if (window.currentMode === 'weather') {
            onWeatherMapClick(evn);
            return;
          }
          return orig.apply(this, arguments);
        };
        handler._wxWrapped = true;
      })(h, h.fn);
    }
  }

  function enterWeather() {
    guardIdentify();
    window.currentMode = 'weather';
    if (!state.opened) {
      state.opened = true;
      state.radarOn = true;
      save();
    }
    if (!state.frames.length && !state.loading) loadFrames();
    else syncLayer();
    if (state.view === 'results') renderResults();
    else renderOptions();
  }

  window.showWeatherOptions = function () {
    state.view = 'options';
    enterWeather();
  };

  window.showWeatherResults = function () {
    state.view = 'results';
    if (window.currentMode !== 'weather') window.currentMode = 'weather';
    guardIdentify();
    renderResults();
  };

  window.showWeatherReset = function () {
    stopPlay();
    state.radarOn = true;
    state.opened = true;
    state.source = 'auto';
    state.opacity = 65;
    state.legend = true;
    state.follow = true;
    state.speed = 500;
    state.windowMin = 60;
    state.view = 'options';
    state.note = '';
    state.error = '';
    state.click = null;
    state.failingOver = false;
    if (state.marker && window.map) window.map.removeLayer(state.marker);
    state.marker = null;
    save();
    loadFrames();
    renderOptions();
  };

  function bindChrome() {
    document.querySelectorAll('.tab[data-mode="weather"]').forEach(function (tab) {
      if (tab._wxBound) return;
      tab._wxBound = true;
      tab.addEventListener('click', function () {
        // The page handler runs first and would otherwise leave "Coming Soon".
        enterWeather();
      });
    });

    function once(id, fn) {
      var el = document.getElementById(id);
      if (!el || el._wxBound) return;
      el._wxBound = true;
      el.addEventListener('click', fn);
    }

    once('radar-btn', function () { window.showWeatherOptions(); });
    once('precip-btn', function () { window.showWeatherResults(); });
    once('reset-weather-btn', function () { window.showWeatherReset(); });
  }

  function injectStyle() {
    if (document.getElementById('wx-style')) return;
    var css = ''
      + '.wx-status{font-size:12px;color:#333;margin:0 0 8px 0;line-height:1.35;}'
      + '.wx-sec{font-weight:bold;font-size:12px;margin:12px 0 4px;color:#113d43;}'
      + '.wx-help{font-size:11px;color:#555;margin:4px 0 0;line-height:1.35;}'
      + '.wx-foot{font-size:11px;color:#555;margin:12px 0 0;padding-top:8px;border-top:1px solid #ccc;line-height:1.35;}'
      + '.wx-time{font-size:12px;margin-bottom:2px;}'
      + '.wx-radio{display:block;font-size:12px;margin:2px 0;cursor:pointer;}'
      + '.wx-field{display:block;font-size:12px;margin-top:8px;}'
      + '.wx-field select{font:12px Tahoma,Geneva,sans-serif;margin-left:4px;max-width:130px;}'
      + '.wx-transport{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;}'
      + '.wx-transport button,.wx-reload{font:12px Tahoma,Geneva,sans-serif;padding:3px 7px;background:#f5f4ea;border:1px solid #808080;border-radius:4px;cursor:pointer;}'
      + '.wx-reload{margin-top:8px;}'
      + '.wx-soon{padding:6px 8px;margin:4px 0;background:#eee;border:1px solid #ccc;border-radius:4px;color:#777;font-size:12px;}'
      + '.wx-legend{background:rgba(255,255,255,0.9);border:1px solid #808080;padding:4px 6px;font:11px Tahoma,Geneva,sans-serif;color:#111;box-shadow:1px 1px 3px rgba(0,0,0,0.25);}'
      + '.wx-range{-webkit-appearance:none;appearance:none;width:100%;height:22px;margin:2px 0 0;background:transparent;cursor:pointer;'
      + 'background-image:linear-gradient(#b0b0b0,#b0b0b0),repeating-linear-gradient(to right,#606060 0 1px,transparent 1px 25%);'
      + 'background-size:calc(100% - 10px) 3px,calc(100% - 10px) 4px;background-position:center center,center 4px;background-repeat:no-repeat;}'
      + '.wx-range::-webkit-slider-runnable-track{height:3px;background:transparent;border:none;}'
      + '.wx-range::-moz-range-track{height:3px;background:transparent;border:none;}'
      + '.wx-range::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:10px;height:16px;background:#505050;border:1px solid #333;border-radius:1px;cursor:pointer;margin-top:-7px;box-shadow:0 1px 1px rgba(0,0,0,0.3);}'
      + '.wx-range::-moz-range-thumb{width:10px;height:16px;background:#505050;border:1px solid #333;border-radius:1px;cursor:pointer;box-shadow:0 1px 1px rgba(0,0,0,0.3);}';
    var style = document.createElement('style');
    style.id = 'wx-style';
    style.textContent = css;
    document.head.appendChild(style);
  }

  function startFollowTimer() {
    if (followTimer) clearInterval(followTimer);
    followTimer = setInterval(function () {
      if (!state.radarOn || !state.follow || state.playing) return;
      if (state.loading) return;
      loadFrames(true);
    }, 180000);
  }

  function boot(tries) {
    if (!window.map || !window.L) {
      if (tries > 60) return;
      setTimeout(function () { boot(tries + 1); }, 100);
      return;
    }
    injectStyle();
    bindChrome();
    guardIdentify();
    startFollowTimer();
    if (state.opened && state.radarOn) loadFrames();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { boot(0); });
  } else {
    boot(0);
  }
})();
