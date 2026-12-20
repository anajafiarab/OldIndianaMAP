// weather.js — Weather tab for Old Indiana Map
//
// Load it the same way as tools.js, after the map script (window.map):
//
//   var w = document.createElement('script');
//   w.src = 'weather.js?v=' + Date.now();
//   document.body.appendChild(w);
//
// Add this button in the Weather tool group, between Options and Results.
// Do not reuse id="settings-btn". That id already belongs to the Tools tab.
//
//   <div class="tool" id="weather-settings-btn">
//     <img src="settings.png" alt="Settings">
//     Settings
//   </div>
//
// Options turns layers on. Settings moves them (opacity, time, playback).
// NWS and IEM are separate. Nothing switches from one to the other.
// Radar draws above Map Viewer layers. Tooltips and popups stay above it.
// The weather pane ignores the mouse, so a click still hits the map.
// Traffic cameras look for traffic_camera.png in the same folder as the map.

(function () {
  'use strict';

  if (window.__oimWeather) return;
  window.__oimWeather = true;

  var STORE = 'oimWeather';
  var TZ = 'America/Indiana/Indianapolis';
  var NWS_URL = 'https://nowcoast.noaa.gov/geoserver/ows';
  var NWS_CAPS = NWS_URL + '?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities';
  var NWS_BREF = 'weather_radar:conus_base_reflectivity_mosaic';

  var DBZ = [
    '#04e9e7', '#019ff4', '#0300f4', '#02fd02', '#01c501', '#008e00',
    '#fdf802', '#e5bc00', '#fd9500', '#fd0000', '#d40000', '#c80000',
    '#ff00f0', '#9600b4', '#ad90f0'
  ];

  // Draw order is bottom to top. menu is the order in the Options list.
  var PRODUCTS = [
    {
      id: 'nws-ir', service: 'NWS', menu: 3, kind: 'tile', clock: 'nws',
      name: 'Cloud cover (day and night)',
      about: 'A satellite picture of the cloud tops. It works after dark, unlike a regular photo from space. Brighter, colder tops usually mean taller clouds and a better chance of storms. It covers the whole map, so lower the opacity under Settings if you still want to read the ground. The time slider moves this layer.',
      url: NWS_URL, layer: 'satellite:goes_longwave_imagery', version: '1.3.0',
      attribution: 'GOES via NWS nowCOAST'
    },
    {
      id: 'nws-snow', service: 'NWS', menu: 4, kind: 'tile', clock: 'nws',
      name: 'Snow and ice',
      about: 'A satellite picture tuned to pick out snow and ice. Useful in winter when you want to see where a storm laid cover down. It covers the whole map. The time slider moves this layer.',
      url: NWS_URL, layer: 'satellite:goes_snow_ice_imagery', version: '1.3.0',
      attribution: 'GOES via NWS nowCOAST'
    },
    {
      id: 'nws-bref', service: 'NWS', menu: 1, kind: 'tile', clock: 'nws',
      name: 'Base reflectivity',
      about: 'Where rain, snow, or hail is, and how heavy it is. The color is radar reflectivity in dBZ. Blue and green are light, yellow is moderate, red is heavy, and purple is extreme. This is the National Weather Service mosaic for the lower 48 states, about 1 km across, updated every few minutes. The time slider walks back through the last several hours.',
      url: NWS_URL, layer: NWS_BREF, version: '1.3.0',
      attribution: 'NWS MRMS via nowCOAST'
    },
    {
      id: 'iem-bref', service: 'IEM', menu: 10, kind: 'tile', clock: 'iem',
      name: 'Base reflectivity',
      prefix: 'nexrad-n0q-900913',
      offsets: [55, 50, 45, 40, 35, 30, 25, 20, 15, 10, 5, 0],
      about: 'The same kind of picture as the NWS base reflectivity: where precipitation is, and how heavy. Iowa State University builds this mosaic from NWS radars. It keeps about the last hour, in steps of about 5 minutes, and those times are approximate. This is not a fallback for the NWS layer. Turn it on when you want it.',
      url: 'https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0q.cgi',
      version: '1.1.1',
      attribution: 'NEXRAD composite via Iowa Environmental Mesonet'
    },
    {
      id: 'iem-echo', service: 'IEM', menu: 11, kind: 'tile', clock: 'iem',
      name: 'Echo tops',
      prefix: 'nexrad-net-900913',
      offsets: [50, 45, 40, 35, 30, 25, 20, 15, 10, 5, 0],
      about: 'How high the radar echo reaches, in thousands of feet. A tall echo means a deeper storm, not just a thicker patch of light rain. About the last 50 minutes, in 5-minute steps. Times are approximate. The colors are height, not rainfall.',
      url: 'https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/net.cgi',
      version: '1.1.1',
      attribution: 'NEXRAD echo tops via Iowa Environmental Mesonet'
    },
    {
      id: 'iem-hour', service: 'IEM', menu: 12, kind: 'overlay', clock: 'now',
      name: 'Rainfall, last hour',
      layer: 'nexrad-daa',
      about: 'An estimate of how much rain fell in the past hour, in inches. This is the latest estimate only. The time slider does not move it. The picture refreshes when you pan or zoom.',
      url: 'https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n1p.cgi',
      attribution: 'NEXRAD 1-hour precip via Iowa Environmental Mesonet'
    },
    {
      id: 'iem-storm', service: 'IEM', menu: 13, kind: 'overlay', clock: 'now',
      name: 'Rainfall, storm total',
      layer: 'nexrad-dta',
      about: 'An estimate of how much rain has fallen since precipitation started over each radar, in inches. Latest estimate only. The time slider does not move it.',
      url: 'https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/ntp.cgi',
      attribution: 'NEXRAD storm total via Iowa Environmental Mesonet'
    },
    {
      id: 'nws-ltg', service: 'NWS', menu: 5, kind: 'tile', clock: 'nws',
      name: 'Lightning',
      about: 'Where lightning has been striking. If this lights up over a site, get off the steel and out of the open. The time slider moves this layer.',
      url: NWS_URL, layer: 'lightning_detection:ldn_lightning_strike_density', version: '1.3.0',
      attribution: 'Lightning via NWS nowCOAST'
    },
    {
      id: 'nws-fx', service: 'NWS', menu: 6, kind: 'forecast', clock: 'now',
      name: 'Grid forecast',
      about: 'The National Weather Service grid for the cell you click, and the written day and night forecast for that spot. The dashed outline is the forecast zone. The smaller box is the grid cell the numbers belong to. A small card sits on the cell and follows the forecast slider. White on that bar is day and black is night, from sunrise and sunset at the point you clicked. The card is the only callout on the map. The full record stays in the side pane. Choose which grid elements to read here. Forecast time is its own slider, separate from the radar clock. It walks the hours the checked elements actually cover. A value is shown only where one was published, and the hours it covers are written next to it. Nothing is filled in. The written forecast is the full wording.',
      attribution: 'NWS National Digital Forecast Database'
    },
    {
      id: 'nws-warn', service: 'NWS', menu: 2, kind: 'tile', clock: 'now',
      name: 'Watches, warnings, and advisories',
      about: 'The official NWS statements in effect right now. A watch means conditions are favorable. A warning means it is happening or about to. An advisory is a lesser hazard that can still matter for a job site. Click a highlighted county. The full statement opens under Results, including every county that statement covers. If more than one statement covers the point you clicked, Previous and Next walk through them. This layer does not move with the time slider. It is always the latest set, drawn on top of the other weather pictures, and under the stations and cameras.',
      url: NWS_URL, layer: 'alerts:watches_warnings_advisories', version: '1.3.0',
      attribution: 'NWS watches and warnings via nowCOAST'
    },
    {
      id: 'iem-sta', service: 'IEM', menu: 14, kind: 'stations', clock: 'now',
      name: 'Airport stations',
      about: 'Indiana airport stations. Iowa State files ASOS and AWOS together in the Indiana ASOS network, and that is the list drawn here. The circle is the temperature in degrees F. The color is a fixed scale, not a ranking of the stations against each other: 32°F and colder is blue, 100°F and hotter is red. A 30 degree reading stays blue. The arrow is the wind. It points where the air is going, not where it came from. The number at the end is the speed in miles per hour. If a gust is reported, the label is a range, sustained to gust. Calm wind has no arrow. Click a station and the observation opens under Results. The page stays put. Stations draw on top of the radar. The time slider and the opacity slider do not change them.',
      network: 'IN_ASOS',
      attribution: 'ASOS and AWOS via Iowa Environmental Mesonet'
    },
    {
      id: 'iem-rwis', service: 'IEM', menu: 15, kind: 'stations', clock: 'now',
      name: 'Road weather stations',
      about: 'Indiana highway sensors, the road-weather stations along the interstates and state routes. Same symbols as the airports. Temperature is in the circle, on the same fixed scale: 32°F and colder is blue, 100°F and hotter is red. The arrow points where the wind is going, and the number is miles per hour. A click lists the sensor under Results, including the road-surface temperature when that sensor has one. These are not the backyard stations on Wundermap. They draw on top of the radar. The time slider and the opacity slider do not change them.',
      network: 'IN_RWIS',
      attribution: 'INDOT RWIS via Iowa Environmental Mesonet'
    },
    {
      id: 'indot-cam', service: 'INDOT', menu: 20, kind: 'cameras', clock: 'now',
      name: 'Traffic cameras',
      about: 'Indiana roadside cameras from INDOT TrafficWise, the same cameras as 511. Each one is a live video stream and also has a still picture. A click puts the still under Results. Click that picture to open it in its own tab. Play video starts the stream here, with play, pause, and the rest of the video controls. Put a file named traffic_camera.png next to the map and that file is the icon. Until the file is there, a plain mark is drawn. Cameras sit on top of the radar. The time slider and the opacity slider do not change them.',
      url: 'https://intg.carsprogram.org/cameras_v1/api/cameras',
      attribution: 'INDOT TrafficWise'
    },
    {
      id: 'indot-plow', service: 'INDOT', menu: 21, kind: 'plows', clock: 'now',
      name: 'Plow trucks',
      about: 'INDOT plow trucks from TrafficWise, the same system as the cameras. A truck is drawn only while it is reporting. Clear weather usually means an empty map, and that is the feed, not a failure. There is no plow-route line in this service, so nothing is drawn on the road itself. A click puts the latest truck picture under Results. Click that picture to open it in a new tab. If the truck sent more than one picture, Previous and Next walk through them. A truck that shows up twice in the feed is drawn once. Trucks sit on top of the radar. The time slider and the opacity slider do not change them.',
      url: 'https://intg.carsprogram.org/avl_v2/api/plows',
      attribution: 'INDOT TrafficWise'
    }
  ];

  var COMING = [
    { id: 'soon-vel', group: 'SOON', name: 'Base velocity', about: 'Wind toward or away from the radar. Not on this service in a form we can draw yet.' },
    { id: 'soon-pws', group: 'STA', name: 'Citizen weather stations', about: 'The dense backyard stations. They are not in the airport or road lists. A free Synoptic token is what unlocks them.' },
    { id: 'soon-usgs', group: 'SOON', name: 'USGS stream gages', about: 'A click will list discharge and gage height.' }
  ];

  var state = loadState();
  var playTimer = null;
  var followTimer = null;
  var frameTimer = null;

  function defaultOn() {
    var o = {};
    PRODUCTS.forEach(function (p) { o[p.id] = false; });
    return o;
  }

  function loadState() {
    var d = {
      opened: false,
      on: defaultOn(),
      opacity: 65,
      legend: true,
      follow: true,
      speed: 500,
      windowMin: 60,
      view: 'options',
      fxPick: {}
    };
    try {
      var saved = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (!saved) return d;
      ['opened', 'opacity', 'legend', 'follow', 'speed', 'windowMin', 'view'].forEach(function (k) {
        if (saved[k] !== undefined) d[k] = saved[k];
      });
      if (saved.on) {
        Object.keys(d.on).forEach(function (id) {
          if (typeof saved.on[id] === 'boolean') d.on[id] = saved.on[id];
        });
      } else if (saved.radarOn) {
        d.on['nws-bref'] = true;
      }
      if (saved.fxPick && typeof saved.fxPick === 'object') {
        Object.keys(saved.fxPick).forEach(function (k) {
          if (typeof saved.fxPick[k] === 'boolean') d.fxPick[k] = saved.fxPick[k];
        });
      }
    } catch (e) { /* keep defaults */ }
    return d;
  }

  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({
        opened: state.opened,
        on: state.on,
        opacity: state.opacity,
        legend: state.legend,
        follow: state.follow,
        speed: state.speed,
        windowMin: state.windowMin,
        view: state.view,
        fxPick: state.fxPick || {}
      }));
    } catch (e) { /* private mode */ }
  }

  state.frames = [];
  state.index = 0;
  state.nwsTimes = [];
  state.clock = 'now';
  state.loading = false;
  state.nwsError = '';
  state.note = '';
  state.layers = {};
  state.errors = {};
  state.errCount = {};
  state.legendCtl = null;
  state.marker = null;
  state.click = null;
  state.playing = false;
  state._holdT = null;
  state.stationId = null;
  state.cameraId = null;
  state.cameraMode = 'still';
  state.camView = 0;
  state.plowId = null;
  state.plowShot = 0;
  state.focus = null;
  state.alerts = [];
  state.alertIndex = 0;
  state.alertAt = null;
  state.alertLoading = false;
  state.alertError = '';
  state.alertToken = 0;
  state.fxPick = state.fxPick || {};
  state.fx = {
    loading: false, error: '', token: 0, at: null, time: null,
    gridId: '', gridX: null, gridY: null, office: '', updated: '', timeZone: '',
    zoneName: '', zoneId: '', zoneError: '', cell: null, zone: null,
    elements: {}, order: [], periods: [], textError: '', callLL: null, callKey: ''
  };
  state.fxZoneLayer = null;
  state.fxCellLayer = null;
  state.fxCallEl = null;
  state.packs = {};
  state.camPacks = {};
  state.plowPacks = {};
  state.hls = null;
  state.camStillTimer = null;
  PRODUCTS.forEach(function (p) {
    if (p.kind === 'stations') state.packs[p.id] = { rows: [], at: 0, loading: false, layer: null };
    if (p.kind === 'cameras') state.camPacks[p.id] = { rows: [], at: 0, loading: false, layer: null };
    if (p.kind === 'plows') state.plowPacks[p.id] = { rows: [], at: 0, loading: false, layer: null };
  });

  function product(id) {
    for (var i = 0; i < PRODUCTS.length; i++) {
      if (PRODUCTS[i].id === id) return PRODUCTS[i];
    }
    return null;
  }

  function layersOn(clock) {
    return PRODUCTS.filter(function (p) { return state.on[p.id] && p.clock === clock; });
  }

  function anyOn() {
    return PRODUCTS.some(function (p) { return state.on[p.id]; });
  }

  function hasTimed() {
    return layersOn('nws').length + layersOn('iem').length > 0;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      }[c];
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
    return inner.slice(gt + 1).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error('timeout')); }, ms);
      promise.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }

  function iemLayerName(prefix, minutes) {
    if (!minutes) return prefix;
    return prefix + '-m' + (minutes < 10 ? '0' : '') + minutes + 'm';
  }

  function iemOffset(p, frame) {
    var age = frame.ageMin;
    if (age == null) {
      age = Math.max(0, Math.round((Date.now() - new Date(frame.t).getTime()) / 60000));
    }
    var best = p.offsets[p.offsets.length - 1];
    var bestDt = Infinity;
    p.offsets.forEach(function (m) {
      var dt = Math.abs(m - age);
      if (dt < bestDt) { bestDt = dt; best = m; }
    });
    return best;
  }

  function buildFrames() {
    var nws = layersOn('nws');
    var iem = layersOn('iem');
    state.note = '';
    if (nws.length && state.nwsTimes.length) {
      state.clock = 'nws';
      state.frames = state.nwsTimes.map(function (t) { return { t: t, est: false }; });
      if (iem.length) {
        state.note = 'IEM layers use the closest 5-minute step to the NWS time.';
      }
      return;
    }
    if (iem.length) {
      state.clock = 'iem';
      var mins = {};
      iem.forEach(function (p) { p.offsets.forEach(function (m) { mins[m] = true; }); });
      var list = Object.keys(mins).map(Number).sort(function (a, b) { return b - a; });
      var now = Date.now();
      state.frames = list.map(function (m) {
        return { t: new Date(now - m * 60000).toISOString(), ageMin: m, est: true };
      });
      if (nws.length) {
        state.note = 'NWS frame times did not load, so the slider is on IEM steps. NWS layers stay as you left them.';
      }
      return;
    }
    state.clock = 'now';
    state.frames = [];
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
    if (isNaN(d.getTime())) return { utc: '—', local: '—', age: '' };
    var utc = d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
    var local = d.toLocaleString('en-US', {
      timeZone: TZ, month: 'short', day: 'numeric',
      hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
    });
    var ageMin = Math.round((Date.now() - d.getTime()) / 60000);
    var age = ageMin <= 1 ? 'current' : (ageMin + ' min ago');
    if (est) age = 'about ' + age;
    return { utc: utc, local: local, age: age };
  }

  function statusText() {
    if (state.loading) return 'Loading NWS frame times…';
    var names = PRODUCTS.filter(function (p) { return state.on[p.id]; }).map(function (p) {
      return p.service + ' ' + p.name.toLowerCase();
    });
    if (!names.length) return 'No weather layers are on. Turn them on under Options.';
    var msg = 'On: ' + names.join('; ');
    var frames = visibleFrames();
    if (state.clock === 'nws' && frames.length) {
      var all = state.frames.length;
      msg += '. NWS time, ' + (frames.length === all ? frames.length : (frames.length + ' of ' + all)) + ' frames';
    } else if (state.clock === 'iem' && frames.length) {
      msg += '. IEM time, ' + frames.length + ' steps of about 5 minutes';
    } else if (!hasTimed()) {
      msg += state.on['nws-fx']
        ? '. Forecast time is its own slider, under Settings and in Results. It does not move the radar.'
        : '. Latest picture only. The time slider starts when a layer with a history is on.';
    }
    if (state.nwsError && layersOn('nws').length) msg += '. ' + state.nwsError;
    if (state.note) msg += '. ' + state.note;
    PRODUCTS.forEach(function (p) {
      if (p.kind !== 'stations' && p.kind !== 'cameras' && p.kind !== 'plows') return;
      if (!state.on[p.id]) return;
      var pack = p.kind === 'stations' ? state.packs[p.id] : (p.kind === 'cameras' ? state.camPacks[p.id] : state.plowPacks[p.id]);
      if (!pack) return;
      if (pack.loading && !pack.rows.length) msg += '. Loading ' + p.name.toLowerCase();
      else if (p.kind === 'plows' && !pack.rows.length) msg += '. No plow trucks are reporting';
      else if (pack.rows.length) msg += '. ' + pack.rows.length + ' ' + p.name.toLowerCase();
    });
    if (state.on['nws-fx'] && state.fx && state.fx.gridId) {
      msg += '. Forecast cell ' + state.fx.gridId + ' ' + state.fx.gridX + ',' + state.fx.gridY;
    }
    return msg;
  }

  function ensurePane() {
    var map = window.map;
    if (!map.getPane('radarPane')) {
      var pane = map.createPane('radarPane');
      pane.style.zIndex = '620';
      pane.style.pointerEvents = 'none';
    }
    if (!map.getPane('wxZonePane')) {
      var zonePane = map.createPane('wxZonePane');
      zonePane.style.zIndex = '640';
      zonePane.style.pointerEvents = 'none';
    }
    if (!map.getPane('wxHitPane')) {
      var hit = map.createPane('wxHitPane');
      hit.style.zIndex = '680';
    }
  }

  function onTileError(id) {
    state.errCount[id] = (state.errCount[id] || 0) + 1;
    if (state.errCount[id] < 4 || state.errors[id]) return;
    var p = product(id);
    state.errors[id] = (p ? p.name : 'This layer') + ' is not drawing. It stays selected. Use Reload times under Settings, or turn on a different layer. Nothing switches for you.';
    var el = document.querySelector('[data-wx-err="' + id + '"]');
    if (el) el.textContent = state.errors[id];
    var st = document.getElementById('wx-status');
    if (st && state.view === 'settings') st.textContent = statusText();
  }

  function makeTile(p) {
    var frame = currentFrame();
    var opts = {
      format: 'image/png',
      transparent: true,
      version: p.version,
      opacity: state.opacity / 100,
      pane: 'radarPane',
      attribution: p.attribution || ''
    };
    if (p.clock === 'iem') {
      var off = frame ? iemOffset(p, frame) : 0;
      opts.layers = iemLayerName(p.prefix, off);
    } else {
      opts.layers = p.layer;
      if (p.clock === 'nws' && frame) opts.time = frame.t;
    }
    var layer = L.tileLayer.wms(p.url, opts);
    layer.on('tileerror', function () { onTileError(p.id); });
    return layer;
  }

  function placeOverlay(p) {
    var map = window.map;
    var old = state.layers[p.id];
    if (old && map.hasLayer(old)) map.removeLayer(old);
    var b = map.getBounds().pad(0.02);
    var size = map.getSize();
    var w = Math.max(64, Math.min(size.x, 1400));
    var h = Math.max(64, Math.min(size.y, 1000));
    var bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map(function (n) {
      return n.toFixed(5);
    }).join(',');
    var url = p.url
      + '?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=' + encodeURIComponent(p.layer)
      + '&STYLES=&FORMAT=image/png&TRANSPARENT=TRUE&SRS=EPSG:4326&BBOX=' + bbox
      + '&WIDTH=' + Math.round(w) + '&HEIGHT=' + Math.round(h);
    var img = L.imageOverlay(url, b, {
      opacity: state.opacity / 100,
      pane: 'radarPane',
      interactive: false
    });
    img.on('error', function () { onTileError(p.id); });
    img.on('add', function () {
      var el = img.getElement();
      if (el) el.style.pointerEvents = 'none';
    });
    img.addTo(map);
    state.layers[p.id] = img;
  }

  function restack() {
    var map = window.map;
    PRODUCTS.forEach(function (p) {
      var layer = state.layers[p.id];
      if (layer && map.hasLayer(layer) && layer.bringToFront) layer.bringToFront();
    });
  }

  function applyTimes() {
    var frame = currentFrame();
    PRODUCTS.forEach(function (p) {
      var layer = state.layers[p.id];
      if (!layer || !state.on[p.id] || p.kind !== 'tile') return;
      if (p.clock === 'nws' && frame) layer.setParams({ time: frame.t });
      if (p.clock === 'iem' && frame) layer.setParams({ layers: iemLayerName(p.prefix, iemOffset(p, frame)) });
    });
    paintLiveReadout();
    updateLegend();
  }

  function scheduleFrame() {
    clearTimeout(frameTimer);
    frameTimer = setTimeout(applyTimes, 80);
  }

  function syncLayers() {
    var map = window.map;
    if (!map) return;
    ensurePane();
    PRODUCTS.forEach(function (p) {
      var existing = state.layers[p.id];
      if (p.kind === 'stations') {
        if (!state.on[p.id]) clearStationSet(p.id);
        else ensureStationSet(p, false);
        return;
      }
      if (p.kind === 'cameras') {
        if (!state.on[p.id]) clearCameraSet(p.id);
        else ensureCameraSet(p, false);
        return;
      }
      if (p.kind === 'plows') {
        if (!state.on[p.id]) clearPlowSet(p.id);
        else ensurePlowSet(p, false);
        return;
      }
      if (p.kind === 'forecast') {
        if (!state.on[p.id]) clearFxShapes();
        else drawFxShapes();
        return;
      }
      if (!state.on[p.id]) {
        if (existing && map.hasLayer(existing)) map.removeLayer(existing);
        state.layers[p.id] = null;
        return;
      }
      if (p.kind === 'overlay') {
        placeOverlay(p);
        return;
      }
      if (!existing) {
        existing = makeTile(p);
        state.layers[p.id] = existing;
      }
      if (!map.hasLayer(existing)) existing.addTo(map);
      existing.setOpacity(state.opacity / 100);
    });
    applyTimes();
    restack();
    updateLegend();
  }

  function legendInner() {
    var parts = ['<div style="font-weight:bold;margin-bottom:3px;">Weather</div>'];
    if (state.on['nws-bref'] || state.on['iem-bref']) {
      var bar = DBZ.map(function (c) {
        return '<span style="flex:1;background:' + c + ';"></span>';
      }).join('');
      parts.push('<div style="display:flex;height:10px;border:1px solid #666;">' + bar + '</div>');
      parts.push('<div style="display:flex;justify-content:space-between;font-size:10px;"><span>5</span><span>35</span><span>75 dBZ</span></div>');
      parts.push('<div style="font-size:10px;">Blue is light precipitation. Red is heavy.</div>');
    }
    if (state.on['iem-echo']) parts.push('<div>Echo tops: color is storm height, not rainfall.</div>');
    if (state.on['iem-hour'] || state.on['iem-storm']) parts.push('<div>Rainfall layers: color is estimated inches.</div>');
    if (state.on['nws-warn']) parts.push('<div>Outlines are NWS watches and warnings in effect now. Click one for the full statement.</div>');
    if (state.on['nws-fx']) parts.push('<div>Dashed line: forecast zone. Smaller box: the grid cell. The card on the cell follows the forecast slider. White is day, black is night.</div>');
    if (stationsOn()) {
      parts.push('<div style="margin-top:4px;">Station temperature</div>');
      parts.push('<div style="display:flex;height:10px;border:1px solid #666;">'
        + '<span style="flex:1;background:#2456b0;"></span>'
        + '<span style="flex:1;background:#289cc4;"></span>'
        + '<span style="flex:1;background:#469648;"></span>'
        + '<span style="flex:1;background:#e8b02a;"></span>'
        + '<span style="flex:1;background:#b02a2a;"></span></div>');
      parts.push('<div style="display:flex;justify-content:space-between;font-size:10px;"><span>32°F</span><span>100°F</span></div>');
      parts.push('<div style="font-size:10px;">32°F and colder is blue. 100°F and hotter is red. The arrow points where the wind is going. The number is mph.</div>');
    }
    if (camerasOn()) {
      parts.push('<div style="margin-top:4px;">Traffic cameras. Click one. The picture opens under Results.</div>');
    }
    if (plowsOn()) {
      parts.push('<div style="margin-top:4px;">Plow trucks. Click one. The picture opens under Results. No route line.</div>');
    }
    var frame = currentFrame();
    if (frame) {
      var clk = clockOf(frame.t, frame.est || state.clock === 'iem');
      parts.push('<div style="margin-top:3px;">' + esc(clk.local) + ' · ' + esc(clk.age) + '</div>');
    }
    return parts.join('');
  }

  function updateLegend() {
    var map = window.map;
    if (!map) return;
    var show = !!(state.legend && anyOn());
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
    var clk = frame ? clockOf(frame.t, frame.est || state.clock === 'iem') : null;
    var label = document.getElementById('wx-time-label');
    var slider = document.getElementById('wx-time');
    if (label) {
      if (!hasTimed()) label.textContent = 'No history on the layers that are on.';
      else if (clk) label.textContent = clk.local + ' · ' + clk.age;
      else label.textContent = 'No frame yet.';
    }
    if (slider && document.body.contains(slider)) {
      var n = visibleFrames().length;
      slider.max = String(Math.max(0, n - 1));
      slider.value = String(Math.min(state.index, Math.max(0, n - 1)));
      slider.disabled = !hasTimed() || n < 2;
    }
    var play = document.getElementById('wx-play');
    if (play) play.textContent = state.playing ? 'Pause' : 'Play';
    ['wx-back', 'wx-fwd', 'wx-play', 'wx-latest'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.disabled = !hasTimed() || visibleFrames().length < 2;
    });
  }

  function stopPlay() {
    state.playing = false;
    if (playTimer) { clearInterval(playTimer); playTimer = null; }
    var play = document.getElementById('wx-play');
    if (play) play.textContent = 'Play';
  }

  function startPlay() {
    if (visibleFrames().length < 2) return;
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
      applyTimes();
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
    applyTimes();
  }

  function jumpLatest() {
    stopPlay();
    state.follow = true;
    var follow = document.getElementById('wx-follow');
    if (follow) follow.checked = true;
    state.index = Math.max(0, visibleFrames().length - 1);
    save();
    applyTimes();
  }

  function loadNwsTimes() {
    return withTimeout(fetch(NWS_CAPS, { headers: { Accept: 'text/xml' } }).then(function (r) {
      if (!r.ok) throw new Error('NWS ' + r.status);
      return r.text();
    }), 12000).then(function (xml) {
      var times = extractTimes(xml, NWS_BREF);
      if (!times.length) throw new Error('empty');
      return times;
    });
  }

  function finishClock(soft) {
    buildFrames();
    keepIndex(state.follow ? null : state._holdT);
    syncLayers();
    if (soft && document.getElementById('wx-status')) {
      document.getElementById('wx-status').textContent = statusText();
      paintLiveReadout();
      return;
    }
    renderIfWeather();
  }

  function ensureClock(soft, force) {
    var prev = currentFrame();
    state._holdT = prev && prev.t;
    if (layersOn('nws').length && (force || !state.nwsTimes.length)) {
      state.loading = true;
      var st = document.getElementById('wx-status');
      if (st) st.textContent = 'Loading NWS frame times…';
      loadNwsTimes().then(function (times) {
        state.loading = false;
        state.nwsTimes = times;
        state.nwsError = '';
        finishClock(soft);
      }).catch(function () {
        state.loading = false;
        state.nwsTimes = [];
        state.nwsError = 'NWS frame times did not load. Nothing switched to IEM. Turn an IEM layer on yourself if you want that picture.';
        finishClock(false);
      });
      return;
    }
    state.loading = false;
    finishClock(soft);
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
    else if (state.view === 'settings') renderSettings();
    else renderOptions();
  }

  function rangeHtml(id, min, max, step, value) {
    return '<input class="wx-range" id="' + id + '" type="range" min="' + min
      + '" max="' + max + '" step="' + step + '" value="' + value + '">';
  }

  function serviceHead(service) {
    if (service === 'NWS') {
      return {
        title: 'National Weather Service',
        blurb: 'Official NWS maps from nowCOAST, plus the grid forecast. Base reflectivity is the radar mosaic. The forecast is not a picture. Turn it on and click the map.'
      };
    }
    if (service === 'STA') {
      return {
        title: 'Stations',
        blurb: 'Airport and road sensors are drawn from this list. The backyard stations are not, until a Synoptic token is added.'
      };
    }
    if (service === 'INDOT') {
      return {
        title: 'INDOT TrafficWise',
        blurb: 'Public roadside cameras from the same feed as 511, and plow trucks when they are reporting. A click puts the picture in Results. The page stays put. These sit on top of the radar. Opacity and the time slider do not change them.'
      };
    }
    return {
      title: 'Iowa Environmental Mesonet',
      blurb: 'Iowa State republishes NWS radar for the whole country. Use these when you want them. They do not turn on by themselves.'
    };
  }

  function optionGroup(p) {
    if (p.kind === 'stations') return 'STA';
    return p.service;
  }

  function aboutHtml(id, text) {
    var open = state.aboutOpen && state.aboutOpen[id];
    return '<p class="wx-about' + (open ? ' wx-about-on' : '') + '" id="wx-about-' + id + '">' + esc(text) + '</p>';
  }

  function renderOptions() {
    state.view = 'options';
    save();
    setWeatherButton('radar-btn');
    var sidebar = document.getElementById('sidebar');
    if (!sidebar) return;
    if (!state.aboutOpen) state.aboutOpen = {};

    var html = '<h3>Options</h3>'
      + '<p id="wx-status" class="wx-status">' + esc(statusText()) + '</p>'
      + '<p class="wx-help">Turn layers on here. Opacity, the time slider, and playback are under Settings. '
      + 'NWS and Iowa State (IEM) are separate pictures. If one does not answer, it stays failed. Pick the other yourself. '
      + 'Click a name to read what that layer is.</p>';

    var groups = ['NWS', 'IEM', 'STA', 'INDOT'];
    var ordered = PRODUCTS.slice().sort(function (a, b) { return a.menu - b.menu; });
    groups.forEach(function (service) {
      var rows = ordered.filter(function (p) { return optionGroup(p) === service; });
      var soon = COMING.filter(function (row) { return row.group === service; });
      if (!rows.length && !soon.length) return;
      var head = serviceHead(service);
      html += '<div class="wx-sec">' + esc(head.title) + '</div>';
      html += '<p class="wx-help">' + esc(head.blurb) + '</p>';
      rows.forEach(function (p) {
        html += '<div class="wx-card">'
          + '<div class="wx-pick"><input type="checkbox" data-wx="' + p.id + '"'
          + (state.on[p.id] ? ' checked' : '') + '>'
          + '<button type="button" class="wx-name" data-wx-about="' + p.id + '">' + esc(p.name) + '</button></div>'
          + aboutHtml(p.id, p.about)
          + '<p class="wx-err" data-wx-err="' + p.id + '">' + esc(state.errors[p.id] || '') + '</p>'
          + (p.id === 'nws-fx' ? fxOptionsExtra() : '')
          + '</div>';
      });
      soon.forEach(function (row) {
        html += '<div class="wx-card">'
          + '<div class="wx-pick"><input type="checkbox" disabled>'
          + '<button type="button" class="wx-name" data-wx-about="' + row.id + '">'
          + esc(row.name) + ' <em>coming soon</em></button></div>'
          + aboutHtml(row.id, row.about)
          + '</div>';
      });
    });

    var later = COMING.filter(function (row) { return row.group === 'SOON'; });
    if (later.length) {
      html += '<div class="wx-sec">Coming soon</div>';
      later.forEach(function (row) {
        html += '<div class="wx-card">'
          + '<div class="wx-pick"><input type="checkbox" disabled>'
          + '<button type="button" class="wx-name" data-wx-about="' + row.id + '">'
          + esc(row.name) + ' <em>coming soon</em></button></div>'
          + aboutHtml(row.id, row.about)
          + '</div>';
      });
    }
    html += '<p class="wx-foot">Reset on this tab turns NWS base reflectivity back on and restores the Settings controls. It does not clear Map Viewer layers.</p>';

    sidebar.innerHTML = html;
    sidebar.querySelectorAll('[data-wx]').forEach(function (el) {
      el.onchange = function () {
        var id = el.getAttribute('data-wx');
        state.on[id] = el.checked;
        state.errCount[id] = 0;
        delete state.errors[id];
        var err = document.querySelector('[data-wx-err="' + id + '"]');
        if (err) err.textContent = '';
        if (!hasTimed()) stopPlay();
        save();
        ensureClock(true, false);
        if (id === 'nws-fx' && state.view === 'options') renderOptions();
      };
    });
    sidebar.querySelectorAll('[data-wx-about]').forEach(function (el) {
      el.onclick = function () {
        var id = el.getAttribute('data-wx-about');
        state.aboutOpen[id] = !state.aboutOpen[id];
        var body = document.getElementById('wx-about-' + id);
        if (body) body.className = 'wx-about' + (state.aboutOpen[id] ? ' wx-about-on' : '');
      };
    });
    sidebar.querySelectorAll('[data-fxel]').forEach(function (el) {
      el.onchange = function () {
        state.fxPick[el.getAttribute('data-fxel')] = !!el.checked;
        save();
        paintFxValues();
      };
    });
  }

  function renderSettings() {
    state.view = 'settings';
    save();
    setWeatherButton('weather-settings-btn');
    var sidebar = document.getElementById('sidebar');
    if (!sidebar) return;

    var frame = currentFrame();
    var clk = frame ? clockOf(frame.t, frame.est || state.clock === 'iem') : null;
    var n = visibleFrames().length;
    var timeLabel = !hasTimed()
      ? 'No history on the layers that are on.'
      : (clk ? (clk.local + ' · ' + clk.age) : 'No frame yet');

    function windowOption(min, label) {
      var on = Number(state.windowMin) === min ? ' selected' : '';
      return '<option value="' + min + '"' + on + '>' + label + '</option>';
    }

    sidebar.innerHTML = ''
      + '<h3>Settings</h3>'
      + '<p id="wx-status" class="wx-status">' + esc(statusText()) + '</p>'
      + '<p class="wx-help">These controls move every weather picture that is on. Airport stations, road sensors, traffic cameras, and plow trucks ignore the time slider and the opacity slider, so the numbers and the pictures stay readable. Turn layers on or off under Options. One opacity covers the radar, satellite, and rainfall pictures.</p>'
      + '<div class="wx-sec">Opacity <span id="wx-op-val">' + state.opacity + '%</span></div>'
      + rangeHtml('wx-opacity', 0, 100, 1, state.opacity)
      + '<p class="wx-help">Lower this when a satellite layer covers the map and you still want the roads and the geology.</p>'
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
      + '<p class="wx-help">NWS base reflectivity keeps several hours. IEM radar keeps about the last hour. Watches, warnings, rainfall estimates, stations, and cameras stay on the latest report. Forecast time is the next slider. It does not move the radar.</p>'
      + fxSettingsHtml()
      + '<label class="layer-item" style="margin-top:8px;"><input type="checkbox" id="wx-legend"'
      + (state.legend ? ' checked' : '') + '><span>Legend on map</span></label>'
      + '<label class="layer-item"><input type="checkbox" id="wx-follow"'
      + (state.follow ? ' checked' : '') + '><span>Follow latest</span></label>'
      + '<p class="wx-help">Leave Follow latest on and the map stays on the newest frame. Scrub the slider, step, or press Play, and it lets go so you can hold a time. Press Latest to catch up again.</p>'
      + '<button type="button" id="wx-reload" class="wx-reload">Reload times</button>'
      + '<p class="wx-foot">Reset turns NWS base reflectivity back on and restores these controls. It does not clear Map Viewer layers.</p>';

    var op = document.getElementById('wx-opacity');
    if (op) op.oninput = function () {
      state.opacity = +op.value;
      var lab = document.getElementById('wx-op-val');
      if (lab) lab.textContent = state.opacity + '%';
      PRODUCTS.forEach(function (p) {
        var layer = state.layers[p.id];
        if (layer && layer.setOpacity) layer.setOpacity(state.opacity / 100);
      });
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
      state._holdT = prev && prev.t;
      keepIndex(state.follow ? null : state._holdT);
      save();
      applyTimes();
      renderSettings();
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
    if (reload) reload.onclick = function () {
      state.errors = {};
      state.errCount = {};
      state.nwsError = '';
      ensureStations(true);
      ensureCameras(true);
      ensurePlows(true);
      if (state.on['nws-fx'] && state.fx && state.fx.at) loadForecast(state.fx.at.lat, state.fx.at.lon);
      ensureClock(false, true);
    };

    paintLiveReadout();
    bindFxControls();
    paintFxValues();
  }

  function fmtNum(v) {
    if (v == null || v === '' || !isFinite(Number(v))) return '';
    var n = Number(v);
    if (Math.abs(n - Math.round(n)) < 0.05) return String(Math.round(n));
    return String(Math.round(n * 10) / 10);
  }

  function fmtInches(v) {
    if (v == null || !isFinite(Number(v))) return null;
    var n = Number(v);
    var s = n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
    if (s.indexOf('.') === -1) s += '.00';
    else if (s.split('.')[1].length === 1) s += '0';
    return s;
  }

  function mphOf(sknt) {
    if (sknt == null || !isFinite(Number(sknt))) return null;
    return Math.round(Number(sknt) * 1.15078);
  }

  var COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

  function compass(deg) {
    if (deg == null || !isFinite(Number(deg))) return '';
    var d = ((Number(deg) % 360) + 360) % 360;
    return COMPASS[Math.round(d / 22.5) % 16];
  }

  var SKYWORD = {
    CLR: 'clear', SKC: 'clear', FEW: 'few', SCT: 'scattered',
    BKN: 'broken', OVC: 'overcast', VV: 'obscured', OVX: 'obscured'
  };

  var WXWORD = {
    BR: 'mist', FG: 'fog', FZFG: 'freezing fog', RA: 'rain', SN: 'snow',
    DZ: 'drizzle', TS: 'thunderstorm', GR: 'hail', GS: 'small hail',
    HZ: 'haze', FU: 'smoke', SQ: 'squall', FC: 'funnel cloud',
    SH: 'showers', FZRA: 'freezing rain', FZDZ: 'freezing drizzle',
    PL: 'ice pellets', UP: 'unknown precipitation', VA: 'volcanic ash',
    DU: 'dust', SA: 'sand', PY: 'spray', SS: 'sandstorm', DS: 'dust storm',
    SHRA: 'rain showers', SHSN: 'snow showers', TSRA: 'thunderstorm with rain',
    TSSN: 'thunderstorm with snow', BLSN: 'blowing snow', BLDU: 'blowing dust'
  };

  function wxPhrase(code) {
    if (!code) return '';
    return String(code).trim().split(/\s+/).map(function (tok) {
      var inten = '';
      if (tok.charAt(0) === '-') { inten = 'light '; tok = tok.slice(1); }
      else if (tok.charAt(0) === '+') { inten = 'heavy '; tok = tok.slice(1); }
      var vic = '';
      if (tok.slice(0, 2) === 'VC') { vic = 'in the vicinity '; tok = tok.slice(2); }
      return (inten + vic + (WXWORD[tok] || tok)).trim();
    }).join(', ');
  }

  function skyPhrase(s) {
    var parts = [];
    for (var i = 1; i <= 4; i++) {
      var cover = s['skyc' + i];
      var feet = s['skyl' + i];
      if (!cover) continue;
      var word = SKYWORD[cover] || cover;
      parts.push(word + (feet != null && isFinite(Number(feet)) ? ' at ' + Math.round(Number(feet)) + ' ft' : ''));
    }
    return parts.join('; ');
  }

  var TEMP_LO = 32;
  var TEMP_HI = 100;

  function tempColor(t) {
    if (t == null || !isFinite(Number(t))) return { bg: '#bdbdbd', fg: '#113d43' };
    var u = (Number(t) - TEMP_LO) / (TEMP_HI - TEMP_LO);
    if (u < 0) u = 0;
    if (u > 1) u = 1;
    var stops = [
      [0, [36, 86, 176]],
      [0.25, [40, 156, 196]],
      [0.5, [70, 150, 72]],
      [0.75, [232, 176, 42]],
      [1, [176, 42, 42]]
    ];
    var i = 0;
    while (i < stops.length - 2 && u > stops[i + 1][0]) i++;
    var a = stops[i];
    var b = stops[i + 1];
    var f = (u - a[0]) / ((b[0] - a[0]) || 1);
    var rgb = [0, 1, 2].map(function (k) { return Math.round(a[1][k] + (b[1][k] - a[1][k]) * f); });
    return { bg: 'rgb(' + rgb.join(',') + ')', fg: (u > 0.32 && u < 0.82) ? '#113d43' : '#fff' };
  }

  function windLabel(s) {
    var sp = mphOf(s.sknt);
    if (sp == null) return '';
    var g = mphOf(s.gust);
    if (g != null && g > sp) return sp + '-' + g;
    return String(sp);
  }

  function stationAgeMin(s) {
    var t = Date.parse(s.utc_valid || '');
    if (!isFinite(t)) return null;
    return (Date.now() - t) / 60000;
  }

  function stationKey(s) {
    return (s.network || '') + '|' + s.station;
  }

  function stationHtml(s) {
    var color = tempColor(s.tmpf);
    var temp = s.tmpf == null || !isFinite(Number(s.tmpf)) ? '—' : fmtNum(s.tmpf);
    var age = stationAgeMin(s);
    var old = age != null && age > 180 ? ' wx-sta-old' : '';
    var pick = state.stationId === stationKey(s) ? ' wx-sta-pick' : '';
    var wind = '';
    var label = windLabel(s);
    var hasDir = s.drct != null && isFinite(Number(s.drct)) && Number(s.sknt) > 0;
    if (hasDir) {
      var toward = (Number(s.drct) + 180) % 360;
      wind = '<div class="wx-sta-wind" style="transform:rotate(' + toward.toFixed(1) + 'deg)">'
        + '<div class="wx-sta-shaft"></div><div class="wx-sta-head"></div>'
        + '<div class="wx-sta-spd" style="transform:rotate(' + (-toward).toFixed(1) + 'deg)">' + esc(label) + '</div>'
        + '</div>';
    } else if (label && Number(s.sknt) > 0) {
      wind = '<div class="wx-sta-wind"><div class="wx-sta-spd" style="top:-18px;left:16px;">' + esc(label) + '</div></div>';
    }
    return '<div class="wx-sta">' + wind
      + '<div class="wx-sta-dot' + old + pick + '" style="background:' + color.bg + ';color:' + color.fg + ';">'
      + esc(temp) + '</div></div>';
  }

  function parseStations(data) {
    var rows = (data && data.data) || [];
    var fields = data && data.schema && data.schema.fields
      ? data.schema.fields.map(function (f) { return f.name; })
      : null;
    return rows.map(function (row) {
      if (row && typeof row === 'object' && !Array.isArray(row)) return row;
      var d = {};
      if (fields && Array.isArray(row)) fields.forEach(function (name, i) { d[name] = row[i]; });
      return d;
    }).filter(function (d) {
      return d && d.station && d.lat != null && d.lon != null && isFinite(Number(d.lat)) && isFinite(Number(d.lon));
    });
  }

  function stationsOn() {
    return PRODUCTS.some(function (p) { return p.kind === 'stations' && state.on[p.id]; });
  }

  function clearStationSet(id) {
    var map = window.map;
    var pack = state.packs[id];
    if (pack && pack.layer && map && map.hasLayer(pack.layer)) map.removeLayer(pack.layer);
    if (pack) pack.layer = null;
  }

  function drawStationSet(id) {
    var map = window.map;
    var pack = state.packs[id];
    if (!map || !pack || !state.on[id]) return;
    ensurePane();
    if (!pack.layer || !map.hasLayer(pack.layer)) pack.layer = L.layerGroup().addTo(map);
    else pack.layer.clearLayers();
    pack.rows.forEach(function (s) {
      var key = stationKey(s);
      var icon = L.divIcon({
        className: 'wx-sta-wrap',
        html: stationHtml(s),
        iconSize: [120, 120],
        iconAnchor: [60, 60]
      });
      var marker = L.marker([Number(s.lat), Number(s.lon)], {
        icon: icon,
        pane: 'wxHitPane',
        zIndexOffset: state.stationId === key ? 1000 : 0,
        keyboard: false,
        interactive: true
      });
      marker.on('click', function (ev) {
        if (ev.originalEvent) L.DomEvent.stop(ev.originalEvent);
        L.DomEvent.stopPropagation(ev);
        state.stationId = key;
        state.focus = 'sta';
        state.view = 'results';
        redrawStationSets();
        renderResults();
      });
      marker.addTo(pack.layer);
    });
    updateLegend();
  }

  function redrawStationSets() {
    Object.keys(state.packs).forEach(function (id) {
      if (state.on[id]) drawStationSet(id);
    });
  }

  function paintStationNote(id) {
    var el = document.querySelector('[data-wx-err="' + id + '"]');
    if (el) el.textContent = state.errors[id] || '';
    var st = document.getElementById('wx-status');
    if (st) st.textContent = statusText();
    if (state.view === 'results' && state.stationId && state.cameraMode !== 'video' && weatherOpen()) renderResults();
  }

  function ensureStationSet(p, force) {
    var pack = state.packs[p.id];
    if (!pack) return;
    if (!state.on[p.id]) {
      clearStationSet(p.id);
      return;
    }
    var age = pack.at ? (Date.now() - pack.at) : Infinity;
    if (!force && pack.rows.length && age < 5 * 60 * 1000) {
      drawStationSet(p.id);
      return;
    }
    if (pack.loading) return;
    pack.loading = true;
    var st = document.getElementById('wx-status');
    if (st && !pack.rows.length) st.textContent = 'Loading ' + p.name.toLowerCase() + '…';
    fetch('https://mesonet.agron.iastate.edu/api/1/currents.json?network=' + encodeURIComponent(p.network), {
      headers: { Accept: 'application/json' }
    }).then(function (r) {
      if (!r.ok) throw new Error('IEM ' + r.status);
      return r.json();
    }).then(function (data) {
      pack.loading = false;
      pack.rows = parseStations(data);
      pack.at = Date.now();
      delete state.errors[p.id];
      if (!pack.rows.length) state.errors[p.id] = 'IEM returned no stations for ' + p.name.toLowerCase() + '.';
      if (state.on[p.id]) drawStationSet(p.id);
      else clearStationSet(p.id);
      paintStationNote(p.id);
    }).catch(function () {
      pack.loading = false;
      state.errors[p.id] = p.name + ' did not load. The checkbox stays on. Nothing else was turned on. Use Reload times under Settings.';
      paintStationNote(p.id);
    });
  }

  function ensureStations(force) {
    PRODUCTS.forEach(function (p) {
      if (p.kind !== 'stations') return;
      if (state.on[p.id]) ensureStationSet(p, force);
      else clearStationSet(p.id);
    });
  }

  function selectedStation() {
    if (!state.stationId) return null;
    var found = null;
    Object.keys(state.packs).forEach(function (id) {
      var rows = state.packs[id].rows;
      for (var i = 0; i < rows.length; i++) {
        if (stationKey(rows[i]) === state.stationId) found = rows[i];
      }
    });
    return found;
  }

  function camerasOn() {
    return PRODUCTS.some(function (p) { return p.kind === 'cameras' && state.on[p.id]; });
  }

  function cameraKey(pid, cam) {
    return pid + '|' + cam.id;
  }

  function stampUrl(url) {
    var join = url.indexOf('?') >= 0 ? String.fromCharCode(38) : '?';
    return url + join + 'oim=' + Date.now();
  }

  function isPlaylist(url) {
    if (!url) return false;
    var u = String(url).toLowerCase();
    return u.indexOf('.m3u8') !== -1 || u.indexOf('rtmp:') === 0;
  }

  function stillUrl(view) {
    if (!view) return '';
    if (view.videoPreviewUrl) return view.videoPreviewUrl;
    if (view.url && !isPlaylist(view.url)) return view.url;
    return '';
  }

  function streamUrl(view) {
    if (!view || !view.url || !isPlaylist(view.url)) return '';
    return view.url;
  }

  function epochClock(ms) {
    var n = Number(ms);
    if (!isFinite(n) || n <= 0) return null;
    return clockOf(new Date(n).toISOString(), false);
  }

  function selectedCamera() {
    if (!state.cameraId) return null;
    var hit = null;
    Object.keys(state.camPacks).forEach(function (id) {
      var rows = state.camPacks[id].rows;
      for (var i = 0; i < rows.length; i++) {
        if (cameraKey(id, rows[i]) === state.cameraId) hit = { id: id, cam: rows[i] };
      }
    });
    return hit;
  }

  function cameraViewOf(cam) {
    var views = (cam && cam.views) || [];
    var i = state.camView || 0;
    if (i < 0 || i >= views.length) i = 0;
    return views[i] || null;
  }

  function stopCamMedia() {
    if (state.camStillTimer) {
      clearInterval(state.camStillTimer);
      state.camStillTimer = null;
    }
    if (state.hls) {
      try { state.hls.destroy(); } catch (e) { /* already gone */ }
      state.hls = null;
    }
  }

  function loadHls(cb) {
    if (window.Hls) { cb(window.Hls); return; }
    state.hlsWait = state.hlsWait || [];
    if (state.hlsLoading) { state.hlsWait.push(cb); return; }
    state.hlsLoading = true;
    var s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js';
    s.onload = function () {
      state.hlsLoading = false;
      cb(window.Hls);
      var wait = state.hlsWait || [];
      state.hlsWait = [];
      wait.forEach(function (fn) { fn(window.Hls); });
    };
    s.onerror = function () {
      state.hlsLoading = false;
      cb(null);
      var wait = state.hlsWait || [];
      state.hlsWait = [];
      wait.forEach(function (fn) { fn(null); });
    };
    document.head.appendChild(s);
  }

  function attachCamVideo(url) {
    var video = document.getElementById('wx-cam-video');
    if (!video) return;
    var note = document.getElementById('wx-cam-note');
    function fail(msg) { if (note) note.textContent = msg; }
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = url;
      var nativePlay = video.play();
      if (nativePlay && nativePlay.catch) nativePlay.catch(function () {});
      return;
    }
    loadHls(function (Hls) {
      var v = document.getElementById('wx-cam-video');
      if (!v) return;
      if (!Hls || !Hls.isSupported()) {
        fail('This browser did not start the stream. Open the stream address, or go back to the still.');
        return;
      }
      if (state.hls) {
        try { state.hls.destroy(); } catch (e) { /* replace */ }
        state.hls = null;
      }
      var hls = new Hls({ enableWorker: false, lowLatencyMode: false });
      state.hls = hls;
      hls.loadSource(url);
      hls.attachMedia(v);
      hls.on(Hls.Events.ERROR, function (ev, data) {
        if (data && data.fatal) fail('The live stream did not start. Use Back to still. The picture is still there.');
      });
      hls.on(Hls.Events.MANIFEST_PARSED, function () {
        var started = v.play();
        if (started && started.catch) started.catch(function () {});
      });
    });
  }

  function armStillRefresh() {
    if (state.camStillTimer) clearInterval(state.camStillTimer);
    state.camStillTimer = setInterval(function () {
      var img = document.getElementById('wx-cam-still');
      if (!img) {
        clearInterval(state.camStillTimer);
        state.camStillTimer = null;
        return;
      }
      var base = img.getAttribute('data-src');
      if (base) img.src = stampUrl(base);
    }, 15000);
  }

  function clearCameraSet(id) {
    var map = window.map;
    var pack = state.camPacks[id];
    if (pack && pack.layer && map && map.hasLayer(pack.layer)) map.removeLayer(pack.layer);
    if (pack) pack.layer = null;
  }

  function cameraIconHtml(pid, cam) {
    var pick = state.cameraId === cameraKey(pid, cam) ? ' wx-cam-pick' : '';
    return '<div class="wx-cam-hit' + pick + '"><img alt="" src="traffic_camera.png"></div>';
  }

  function drawCameraSet(id) {
    var map = window.map;
    var pack = state.camPacks[id];
    if (!map || !pack || !state.on[id]) return;
    ensurePane();
    if (!pack.layer || !map.hasLayer(pack.layer)) pack.layer = L.layerGroup().addTo(map);
    else pack.layer.clearLayers();
    pack.rows.forEach(function (cam) {
      var loc = cam.location || {};
      var key = cameraKey(id, cam);
      var icon = L.divIcon({
        className: 'wx-cam-wrap',
        html: cameraIconHtml(id, cam),
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });
      var marker = L.marker([Number(loc.latitude), Number(loc.longitude)], {
        icon: icon,
        pane: 'wxHitPane',
        title: cam.name || '',
        zIndexOffset: state.cameraId === key ? 1500 : 0,
        keyboard: false,
        interactive: true
      });
      marker.on('add', function () {
        var root = marker.getElement();
        var img = root && root.querySelector('img');
        if (!img || img._wxErr) return;
        img._wxErr = true;
        img.addEventListener('error', function () {
          if (img.parentNode) img.parentNode.classList.add('wx-cam-miss');
        });
      });
      marker.on('click', function (ev) {
        if (ev.originalEvent) L.DomEvent.stop(ev.originalEvent);
        L.DomEvent.stopPropagation(ev);
        state.cameraId = key;
        state.camView = 0;
        state.cameraMode = 'still';
        state.focus = 'cam';
        state.view = 'results';
        drawCameraSet(id);
        renderResults();
      });
      marker.addTo(pack.layer);
    });
    updateLegend();
  }

  function parseCameras(data) {
    if (!Array.isArray(data)) return [];
    return data.filter(function (c) {
      if (!c || c.public === false) return false;
      var loc = c.location;
      return loc && isFinite(Number(loc.latitude)) && isFinite(Number(loc.longitude));
    });
  }

  function paintCameraNote(id) {
    var el = document.querySelector('[data-wx-err="' + id + '"]');
    if (el) el.textContent = state.errors[id] || '';
    var st = document.getElementById('wx-status');
    if (st) st.textContent = statusText();
    if (state.view === 'results' && state.cameraId && state.cameraMode !== 'video' && weatherOpen()) renderResults();
  }

  function ensureCameraSet(p, force) {
    var pack = state.camPacks[p.id];
    if (!pack) return;
    if (!state.on[p.id]) {
      clearCameraSet(p.id);
      return;
    }
    var age = pack.at ? (Date.now() - pack.at) : Infinity;
    if (!force && pack.rows.length && age < 5 * 60 * 1000) {
      drawCameraSet(p.id);
      return;
    }
    if (pack.loading) return;
    pack.loading = true;
    var st = document.getElementById('wx-status');
    if (st && !pack.rows.length) st.textContent = 'Loading traffic cameras…';
    fetch(p.url, { headers: { Accept: 'application/json' } }).then(function (r) {
      if (!r.ok) throw new Error('cameras ' + r.status);
      return r.json();
    }).then(function (data) {
      pack.loading = false;
      pack.rows = parseCameras(data);
      pack.at = Date.now();
      delete state.errors[p.id];
      if (!pack.rows.length) state.errors[p.id] = 'TrafficWise returned no cameras.';
      if (state.on[p.id]) drawCameraSet(p.id);
      else clearCameraSet(p.id);
      paintCameraNote(p.id);
    }).catch(function () {
      pack.loading = false;
      state.errors[p.id] = p.name + ' did not load. The checkbox stays on. Nothing else was turned on. Use Reload times under Settings.';
      paintCameraNote(p.id);
    });
  }

  function ensureCameras(force) {
    PRODUCTS.forEach(function (p) {
      if (p.kind !== 'cameras') return;
      if (state.on[p.id]) ensureCameraSet(p, force);
      else clearCameraSet(p.id);
    });
  }

  function plowsOn() {
    return PRODUCTS.some(function (p) { return p.kind === 'plows' && state.on[p.id]; });
  }

  function plowBaseId(id) {
    return String(id || '').replace(/-i$/i, '');
  }

  function parsePlows(data) {
    if (!Array.isArray(data)) return [];
    var by = {};
    data.forEach(function (item) {
      if (!item) return;
      var id = plowBaseId(item.id);
      if (!id) return;
      if (!by[id]) by[id] = { id: id, name: id, route: '', lat: null, lon: null, mile: null, updated: 0, shots: [] };
      var rec = by[id];
      (item.statuses || []).forEach(function (s) {
        if (!s) return;
        var lat = Number(s.latitude);
        var lon = Number(s.longitude);
        var t = Number(s.timestamp);
        if (!isFinite(t)) t = 0;
        if (s.imageRef) {
          rec.shots.push({
            t: t,
            url: String(s.imageRef),
            route: s.routeDesignator || '',
            mile: s.linearReference
          });
        }
        if (isFinite(lat) && isFinite(lon) && t >= rec.updated) {
          rec.updated = t;
          rec.lat = lat;
          rec.lon = lon;
          if (s.routeDesignator) rec.route = s.routeDesignator;
          if (s.linearReference != null) rec.mile = s.linearReference;
          if (s.vehicleName) rec.name = plowBaseId(s.vehicleName) || rec.name;
        }
      });
    });
    var rows = [];
    Object.keys(by).forEach(function (id) {
      var rec = by[id];
      if (!isFinite(rec.lat) || !isFinite(rec.lon)) return;
      var seen = {};
      rec.shots = rec.shots.filter(function (s) {
        if (!s.url || seen[s.url]) return false;
        seen[s.url] = true;
        return true;
      }).sort(function (a, b) { return b.t - a.t; });
      rows.push(rec);
    });
    rows.sort(function (a, b) { return a.name < b.name ? -1 : (a.name > b.name ? 1 : 0); });
    return rows;
  }

  function selectedPlow() {
    if (!state.plowId) return null;
    var found = null;
    Object.keys(state.plowPacks).forEach(function (id) {
      var rows = state.plowPacks[id].rows;
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].id === state.plowId) found = rows[i];
      }
    });
    return found;
  }

  function clearPlowSet(id) {
    var map = window.map;
    var pack = state.plowPacks[id];
    if (pack && pack.layer && map && map.hasLayer(pack.layer)) map.removeLayer(pack.layer);
    if (pack) pack.layer = null;
  }

  function plowIconHtml(truck) {
    var pick = state.plowId === truck.id ? ' wx-plow-pick' : '';
    return '<div class="wx-plow-hit' + pick + '">'
      + '<svg viewBox="0 0 32 32" aria-hidden="true">'
      + '<path d="M1 19 L6 13 H8 V19 Z" fill="#808080"/>'
      + '<rect x="7" y="12" width="12" height="8" rx="1" fill="#113d43"/>'
      + '<path d="M19 12 H23 L28 17 V20 H19 Z" fill="#113d43"/>'
      + '<rect x="21.2" y="14.2" width="4.2" height="3" fill="#f5f4ea"/>'
      + '<circle cx="12" cy="21.6" r="2.5" fill="#222"/>'
      + '<circle cx="12" cy="21.6" r="1" fill="#ddd"/>'
      + '<circle cx="23" cy="21.6" r="2.5" fill="#222"/>'
      + '<circle cx="23" cy="21.6" r="1" fill="#ddd"/>'
      + '</svg></div>';
  }

  function drawPlowSet(id) {
    var map = window.map;
    var pack = state.plowPacks[id];
    if (!map || !pack || !state.on[id]) return;
    ensurePane();
    if (!pack.layer || !map.hasLayer(pack.layer)) pack.layer = L.layerGroup().addTo(map);
    else pack.layer.clearLayers();
    pack.rows.forEach(function (truck) {
      var icon = L.divIcon({
        className: 'wx-plow-wrap',
        html: plowIconHtml(truck),
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });
      var marker = L.marker([truck.lat, truck.lon], {
        icon: icon,
        pane: 'wxHitPane',
        title: (truck.name || 'Plow') + (truck.route ? ' · ' + truck.route : ''),
        zIndexOffset: state.plowId === truck.id ? 1500 : 0,
        keyboard: false,
        interactive: true
      });
      marker.on('click', function (ev) {
        if (ev.originalEvent) L.DomEvent.stop(ev.originalEvent);
        L.DomEvent.stopPropagation(ev);
        state.plowId = truck.id;
        state.plowShot = 0;
        state.focus = 'plow';
        state.view = 'results';
        drawPlowSet(id);
        renderResults();
      });
      marker.addTo(pack.layer);
    });
    updateLegend();
  }

  function paintPlowNote(id) {
    var el = document.querySelector('[data-wx-err="' + id + '"]');
    if (el) el.textContent = state.errors[id] || '';
    var st = document.getElementById('wx-status');
    if (st) st.textContent = statusText();
    if (state.focus === 'plow' && state.view === 'results' && weatherOpen()) renderResults();
  }

  function ensurePlowSet(p, force) {
    var pack = state.plowPacks[p.id];
    if (!pack) return;
    if (!state.on[p.id]) {
      clearPlowSet(p.id);
      return;
    }
    var age = pack.at ? (Date.now() - pack.at) : Infinity;
    if (!force && pack.at && age < 5 * 60 * 1000) {
      drawPlowSet(p.id);
      return;
    }
    if (pack.loading) return;
    pack.loading = true;
    var st = document.getElementById('wx-status');
    if (st && !pack.rows.length) st.textContent = 'Loading plow trucks…';
    fetch(p.url).then(function (r) {
      if (!r.ok) throw new Error('plows ' + r.status);
      return r.json();
    }).then(function (data) {
      pack.loading = false;
      pack.rows = parsePlows(data);
      pack.at = Date.now();
      delete state.errors[p.id];
      if (state.plowId && !selectedPlow()) state.plowShot = 0;
      if (state.on[p.id]) drawPlowSet(p.id);
      else clearPlowSet(p.id);
      paintPlowNote(p.id);
    }).catch(function () {
      pack.loading = false;
      state.errors[p.id] = 'Plow trucks did not load. The checkbox stays on. Nothing else was turned on. Use Reload times under Settings.';
      paintPlowNote(p.id);
    });
  }

  function ensurePlows(force) {
    PRODUCTS.forEach(function (p) {
      if (p.kind !== 'plows') return;
      if (state.on[p.id]) ensurePlowSet(p, force);
      else clearPlowSet(p.id);
    });
  }

  function plowResultsHtml() {
    var html = '<div id="wx-plow"><div class="wx-sec">Plow truck</div>';
    var truck = selectedPlow();
    if (!truck && !plowsOn()) {
      return html + '<p class="wx-help">Turn on Plow trucks under Options. A truck shows up only while it is reporting. The picture stays in this pane.</p></div>';
    }
    if (!truck) {
      var pack = state.plowPacks['indot-plow'];
      var n = pack && pack.rows ? pack.rows.length : 0;
      if (pack && pack.loading && !n) return html + '<p class="wx-help">Loading plow trucks…</p></div>';
      if (!n) return html + '<p class="wx-help">No plow trucks are reporting. When they are out, they show up on the map. Click one for the picture. No route line is drawn.</p></div>';
      return html + '<p class="wx-help">Click a truck. The latest picture opens here. Click that picture to open it in a new tab.</p></div>';
    }
    var shots = truck.shots || [];
    if (state.plowShot < 0 || state.plowShot >= shots.length) state.plowShot = 0;
    var shot = shots[state.plowShot] || null;
    if (shots.length > 1) {
      html += '<div class="wx-transport">'
        + '<button type="button" id="wx-plow-prev">Previous</button>'
        + '<button type="button" id="wx-plow-next">Next</button>'
        + '</div>';
      html += '<div class="wx-time">' + (state.plowShot + 1) + ' of ' + shots.length + '</div>';
      html += '<p class="wx-help">Pictures from this truck, newest first. Previous and Next do not move the map.</p>';
    }
    if (shot && shot.url) {
      html += '<a class="wx-view" href="' + esc(shot.url) + '" target="_blank" rel="noopener">';
      html += '<img alt="Plow truck" src="' + esc(shot.url) + '">';
      html += '</a>';
      html += '<p class="wx-help">Click the picture to open it in a new tab.</p>';
    } else {
      html += '<p class="wx-help">This truck did not include a picture. The location is still listed below.</p>';
    }
    html += row('Truck', truck.name || truck.id);
    html = addRow(html, 'Route', (shot && shot.route) || truck.route);
    var mile = (shot && shot.mile != null) ? shot.mile : truck.mile;
    if (mile != null && isFinite(Number(mile))) html += row('Linear reference', Number(mile).toFixed(2));
    var when = epochClock((shot && shot.t) || truck.updated);
    if (when) html += row('Reported', when.local + ' · ' + when.age);
    html += row('Latitude', Number(truck.lat).toFixed(5));
    html += row('Longitude', Number(truck.lon).toFixed(5));
    html += '<p class="wx-help">INDOT TrafficWise. This is the truck, not a plow route. No line is drawn.</p>';
    return html + '</div>';
  }

  function bindPlowNav() {
    function go(dir) {
      var truck = selectedPlow();
      var n = truck && truck.shots ? truck.shots.length : 0;
      if (n < 2) return;
      state.plowShot = (state.plowShot + dir + n) % n;
      state.focus = 'plow';
      renderResults();
    }
    var prev = document.getElementById('wx-plow-prev');
    var next = document.getElementById('wx-plow-next');
    if (prev) prev.onclick = function () { go(-1); };
    if (next) next.onclick = function () { go(1); };
  }

  function cameraResultsHtml() {
    var html = '<div class="wx-sec">Traffic camera</div>';
    var hit = selectedCamera();
    if (!hit && !camerasOn()) {
      return html + '<p class="wx-help">Turn on Traffic cameras under Options. Click one. The picture stays in this pane. The map does not go anywhere.</p>';
    }
    if (!hit) {
      return html + '<p class="wx-help">Click a camera. The still picture shows here and refreshes on its own. Click the picture to open it in a new tab. Play video starts the live stream.</p>';
    }
    var cam = hit.cam;
    var loc = cam.location || {};
    var views = cam.views || [];
    var view = cameraViewOf(cam);
    var still = stillUrl(view);
    var stream = streamUrl(view);
    var updated = epochClock(cam.lastUpdated);
    var shot = view ? epochClock(view.imageTimestamp) : null;
    if (views.length > 1) {
      html += '<div class="wx-cam-actions">';
      views.forEach(function (v, i) {
        html += '<button type="button" data-wx-view="' + i + '">' + esc(v.name || ('View ' + (i + 1))) + '</button>';
      });
      html += '</div>';
    }
    if (state.cameraMode === 'video' && stream) {
      html += '<div class="wx-view" id="wx-cam-stage"><video id="wx-cam-video" controls playsinline></video></div>';
      html += '<p id="wx-cam-note" class="wx-help">Live stream. Use the video controls. If it does not start, press play on the video.</p>';
      html += '<div class="wx-cam-actions"><button type="button" id="wx-cam-stillbtn">Back to still</button>';
      html += '<a href="' + esc(stream) + '" target="_blank" rel="noopener">Open stream in a new tab</a></div>';
    } else if (still) {
      html += '<a class="wx-view" id="wx-cam-stage" href="' + esc(still) + '" target="_blank" rel="noopener">';
      html += '<img id="wx-cam-still" alt="Traffic camera" data-src="' + esc(still) + '" src="' + esc(stampUrl(still)) + '">';
      html += '</a>';
      html += '<p class="wx-help">Click the picture to open it in a new tab. The still refreshes about every 15 seconds.</p>';
      if (stream) html += '<div class="wx-cam-actions"><button type="button" id="wx-cam-play">Play video</button></div>';
    } else {
      html += '<p class="wx-help">This camera did not include a picture address.</p>';
    }
    html += row('Camera', cam.name || String(cam.id));
    html = addRow(html, 'Road', loc.routeId || '');
    html = addRow(html, 'Near', loc.cityReference || '');
    if (loc.linearReference != null && isFinite(Number(loc.linearReference))) {
      html += row('Linear reference', Number(loc.linearReference).toFixed(2));
    }
    html = addRow(html, 'Owner', cam.cameraOwner && cam.cameraOwner.name);
    html += row('Active', cam.active === false ? 'no' : 'yes');
    if (updated) html += row('Updated', updated.local + ' · ' + updated.age);
    if (shot) html += row('Picture', shot.local + ' · ' + shot.age);
    if (view && view.type) html += row('Feed', view.type);
    html += row('Latitude', Number(loc.latitude).toFixed(5));
    html += row('Longitude', Number(loc.longitude).toFixed(5));
    if (stream) html += '<div class="wx-sec">Stream address</div><pre class="wx-raw">' + esc(stream) + '</pre>';
    html += '<p class="wx-help">INDOT TrafficWise. The icon file is traffic_camera.png, in the same folder as the map.</p>';
    return html;
  }

  function bindCameraResults() {
    var play = document.getElementById('wx-cam-play');
    if (play) play.onclick = function () {
      state.cameraMode = 'video';
      renderResults();
    };
    var back = document.getElementById('wx-cam-stillbtn');
    if (back) back.onclick = function () {
      state.cameraMode = 'still';
      renderResults();
    };
    document.querySelectorAll('[data-wx-view]').forEach(function (btn) {
      btn.onclick = function () {
        state.camView = Number(btn.getAttribute('data-wx-view')) || 0;
        state.cameraMode = 'still';
        renderResults();
      };
    });
    if (state.cameraMode === 'video') {
      var hit = selectedCamera();
      var view = hit && cameraViewOf(hit.cam);
      var stream = view && streamUrl(view);
      if (stream) attachCamVideo(stream);
    } else if (document.getElementById('wx-cam-still')) {
      armStillRefresh();
    }
  }

  function addRow(html, label, value) {
    if (value == null || value === '') return html;
    return html + row(label, value);
  }

  function stationResultsHtml() {
    var html = '<div class="wx-sec">Station</div>';
    var s = selectedStation();
    if (!s && !stationsOn()) {
      return html + '<p class="wx-help">Turn on Airport stations or Road weather stations under Options. Click one. The observation stays in this pane. The map does not go anywhere.</p>';
    }
    if (!s) {
      return html + '<p class="wx-help">Click a circle. Temperature is in the circle. The arrow points where the wind is going, and the number on the arrow is miles per hour. A dashed circle is more than three hours old.</p>';
    }
    var when = s.utc_valid ? clockOf(s.utc_valid, false) : null;
    var sp = mphOf(s.sknt);
    var gust = mphOf(s.gust);
    var toward = (s.drct != null && isFinite(Number(s.drct))) ? (Number(s.drct) + 180) % 360 : null;
    html += row('Station', s.station + (s.name ? ' · ' + s.name : ''));
    html = addRow(html, 'County', s.county ? (s.county + (s.state ? ', ' + s.state : '')) : '');
    html += row('Network', s.network === 'IN_RWIS'
      ? 'IEM IN_RWIS. Highway road-weather sensor.'
      : ('IEM ' + (s.network || 'IN_ASOS') + '. ASOS and AWOS are in this one list.'));
    if (when) {
      html += row('Observed', when.local);
      html += row('UTC', when.utc);
      html += row('Age', when.age);
    }
    html = addRow(html, 'Temperature', s.tmpf == null ? null : fmtNum(s.tmpf) + ' °F');
    html = addRow(html, 'Road surface', s.tsf0 == null ? null : fmtNum(s.tsf0) + ' °F');
    html = addRow(html, 'Lower road sensor', s.tsf1 == null ? null : fmtNum(s.tsf1) + ' °F');
    html = addRow(html, 'Feels like', s.feel == null ? null : fmtNum(s.feel) + ' °F');
    html = addRow(html, 'Dew point', s.dwpf == null ? null : fmtNum(s.dwpf) + ' °F');
    html = addRow(html, 'Relative humidity', s.relh == null ? null : fmtNum(s.relh) + '%');
    html = addRow(html, 'Wind from', s.drct == null ? null : fmtNum(s.drct) + '° ' + compass(s.drct));
    html = addRow(html, 'Wind toward', toward == null ? null : fmtNum(toward) + '° ' + compass(toward));
    html = addRow(html, 'Wind speed', sp == null ? null : fmtNum(s.sknt) + ' kt (' + sp + ' mph)');
    html = addRow(html, 'Gust', gust == null ? null : fmtNum(s.gust) + ' kt (' + gust + ' mph)');
    html = addRow(html, 'Peak sustained', s.max_sknt == null ? null : fmtNum(s.max_sknt) + ' kt' + (s.utc_max_sknt_ts ? ', ' + clockOf(s.utc_max_sknt_ts, false).local : ''));
    html = addRow(html, 'Peak gust', s.max_gust == null ? null : fmtNum(s.max_gust) + ' kt' + (s.utc_max_gust_ts ? ', ' + clockOf(s.utc_max_gust_ts, false).local : ''));
    html = addRow(html, 'Visibility', s.vsby == null ? null : fmtNum(s.vsby) + ' mi');
    html = addRow(html, 'Sky', skyPhrase(s));
    html = addRow(html, 'Surface condition', s.scond0);
    html = addRow(html, 'Weather', s.wxcodes ? (s.wxcodes + ' · ' + wxPhrase(s.wxcodes)) : null);
    html = addRow(html, 'Altimeter', s.alti == null ? null : fmtNum(s.alti) + ' in Hg');
    html = addRow(html, 'Sea-level pressure', s.mslp == null ? null : fmtNum(s.mslp) + ' mb');
    html = addRow(html, 'Station pressure', s.pres == null ? null : fmtNum(s.pres) + ' mb');
    html = addRow(html, 'Precip, last hour', fmtInches(s.phour) == null ? null : fmtInches(s.phour) + ' in');
    html = addRow(html, 'Precip today', fmtInches(s.pday) == null ? null : fmtInches(s.pday) + ' in');
    html = addRow(html, 'High so far', s.max_tmpf == null ? null : fmtNum(s.max_tmpf) + ' °F');
    html = addRow(html, 'Low so far', s.min_tmpf == null ? null : fmtNum(s.min_tmpf) + ' °F');
    html = addRow(html, 'Ice, 1 hour', fmtInches(s.ice_accretion_1hr) == null ? null : fmtInches(s.ice_accretion_1hr) + ' in');
    html = addRow(html, 'Ice, 3 hours', fmtInches(s.ice_accretion_3hr) == null ? null : fmtInches(s.ice_accretion_3hr) + ' in');
    html = addRow(html, 'Ice, 6 hours', fmtInches(s.ice_accretion_6hr) == null ? null : fmtInches(s.ice_accretion_6hr) + ' in');
    html = addRow(html, 'Snow', s.snow);
    html = addRow(html, 'Snow depth', s.snowd);
    html += row('Latitude', Number(s.lat).toFixed(5));
    html += row('Longitude', Number(s.lon).toFixed(5));
    if (s.raw) html += '<div class="wx-sec">Raw report</div><pre class="wx-raw">' + esc(s.raw) + '</pre>';
    html += '<p class="wx-help">The map arrow uses miles per hour and points where the wind is going. This pane keeps the knots and the direction the wind came from, which is how the station reported it.</p>';
    return html;
  }

  function alertKind(p) {
    var ev = String((p && p.event) || '').toLowerCase();
    if (ev.indexOf('warning') >= 0) return 0;
    if (ev.indexOf('watch') >= 0) return 1;
    if (ev.indexOf('advisory') >= 0) return 2;
    if (ev.indexOf('statement') >= 0) return 3;
    return 4;
  }

  function alertSev(p) {
    var order = { Extreme: 0, Severe: 1, Moderate: 2, Minor: 3, Unknown: 4 };
    var n = order[p && p.severity];
    return n == null ? 5 : n;
  }

  function compareAlerts(a, b) {
    var d = alertKind(a) - alertKind(b);
    if (d) return d;
    d = alertSev(a) - alertSev(b);
    if (d) return d;
    return (Date.parse(b.sent || '') || 0) - (Date.parse(a.sent || '') || 0);
  }

  function paramJoin(p, key) {
    var params = (p && p.parameters) || {};
    var v = params[key];
    if (Array.isArray(v)) return v.filter(Boolean).join(', ');
    if (v == null || v === '') return '';
    return String(v);
  }

  function alertTimeRow(label, iso, withAge) {
    if (!iso) return '';
    var clk = clockOf(iso, false);
    if (!clk || clk.local === '—') return '';
    var text = clk.local;
    if (withAge && clk.age) text += ' · ' + clk.age;
    return row(label, text);
  }

  function alertResultsHtml() {
    var html = '<div id="wx-alert"><div class="wx-sec">Watch, warning, or advisory</div>';
    if (!state.on['nws-warn'] && !state.alertAt) {
      return html + '<p class="wx-help">Turn on Watches, warnings, and advisories. Click a highlighted county. The statement stays in this pane.</p></div>';
    }
    if (!state.alertAt && !state.alertLoading) {
      return html + '<p class="wx-help">Click a highlighted county. The full NWS statement opens here. One statement often names a whole group of counties. If more than one statement covers that point, Previous and Next walk through them.</p></div>';
    }
    if (state.alertAt) {
      html += row('Clicked', Number(state.alertAt.lat).toFixed(4) + ', ' + Number(state.alertAt.lon).toFixed(4));
    }
    if (state.alertLoading) {
      return html + '<p class="wx-help">Loading the NWS statement…</p></div>';
    }
    if (state.alertError) {
      return html + '<p class="wx-err">' + esc(state.alertError) + '</p></div>';
    }
    var list = state.alerts || [];
    if (!list.length) {
      return html + '<p class="wx-help">No watch, warning, advisory, or statement is in effect at this point. If the fill is on a neighboring county, click inside that fill.</p></div>';
    }
    var n = list.length;
    if (state.alertIndex < 0 || state.alertIndex >= n) state.alertIndex = 0;
    var p = list[state.alertIndex];
    if (n > 1) {
      html += '<div class="wx-transport">'
        + '<button type="button" id="wx-alert-prev">Previous</button>'
        + '<button type="button" id="wx-alert-next">Next</button>'
        + '</div>';
      html += '<div class="wx-time">' + (state.alertIndex + 1) + ' of ' + n + '</div>';
      html += '<p class="wx-help">Stacked on this point. Previous and Next move between statements, not between counties. The counties for this statement are listed below.</p>';
    }
    var headline = paramJoin(p, 'NWSheadline');
    html += '<div class="wx-alert-title">' + esc(p.event || 'NWS statement') + '</div>';
    if (headline) html += '<p class="wx-help">' + esc(headline) + '</p>';
    html = addRow(html, 'Issued by', p.senderName);
    html += alertTimeRow('Sent', p.sent, true);
    html += alertTimeRow('Effective', p.effective, false);
    html += alertTimeRow('Expires', p.expires, false);
    html += alertTimeRow('Ends', p.ends, false);
    html = addRow(html, 'Severity', p.severity);
    html = addRow(html, 'Urgency', p.urgency);
    html = addRow(html, 'Certainty', p.certainty);
    if (p.areaDesc) {
      html += '<div class="wx-sec">Areas in this statement</div>';
      html += '<p class="wx-areas">' + esc(p.areaDesc) + '</p>';
    }
    if (p.description) {
      html += '<div class="wx-sec">Statement</div><pre class="wx-raw">' + esc(p.description) + '</pre>';
    }
    if (p.instruction) {
      html += '<div class="wx-sec">Instruction</div><pre class="wx-raw">' + esc(p.instruction) + '</pre>';
    }
    var awips = paramJoin(p, 'AWIPSidentifier');
    var wmo = paramJoin(p, 'WMOidentifier');
    var vtec = paramJoin(p, 'VTEC');
    if (awips || wmo || vtec) {
      html += '<div class="wx-sec">Product codes</div>';
      html = addRow(html, 'AWIPS', awips);
      html = addRow(html, 'WMO', wmo);
      if (vtec) html += '<pre class="wx-raw">' + esc(vtec) + '</pre>';
    }
    if (p._url) {
      html += '<p class="wx-help"><a href="' + esc(p._url) + '" target="_blank" rel="noopener">Open the NWS record</a></p>';
    }
    return html + '</div>';
  }

  function bindAlertNav() {
    function go(dir) {
      var n = (state.alerts || []).length;
      if (n < 2) return;
      state.alertIndex = (state.alertIndex + dir + n) % n;
      state.focus = 'alert';
      renderResults();
    }
    var prev = document.getElementById('wx-alert-prev');
    var next = document.getElementById('wx-alert-next');
    if (prev) prev.onclick = function () { go(-1); };
    if (next) next.onclick = function () { go(1); };
  }

  var FX_SKIP = {
    '@id': 1, '@type': 1, updateTime: 1, validTimes: 1, elevation: 1,
    forecastOffice: 1, gridId: 1, gridX: 1, gridY: 1
  };

  var FX_ORDER = [
    ['temperature', 'Temperature', 'temp'],
    ['dewpoint', 'Dew point', 'temp'],
    ['maxTemperature', 'Daytime high', 'temp'],
    ['minTemperature', 'Nighttime low', 'temp'],
    ['apparentTemperature', 'Feels like', 'temp'],
    ['heatIndex', 'Heat index', 'temp'],
    ['windChill', 'Wind chill', 'temp'],
    ['wetBulbGlobeTemperature', 'Wet-bulb globe', 'temp'],
    ['relativeHumidity', 'Relative humidity', 'pct'],
    ['skyCover', 'Sky cover', 'pct'],
    ['windDirection', 'Wind direction', 'dir'],
    ['windSpeed', 'Wind speed', 'spd'],
    ['windGust', 'Wind gust', 'spd'],
    ['weather', 'Weather', 'wx'],
    ['probabilityOfPrecipitation', 'Chance of precip', 'pct'],
    ['quantitativePrecipitation', 'Rainfall', 'len'],
    ['iceAccumulation', 'Ice', 'len'],
    ['snowfallAmount', 'Snowfall', 'len'],
    ['probabilityOfThunder', 'Chance of thunder', 'pct'],
    ['visibility', 'Visibility', 'vis'],
    ['ceilingHeight', 'Ceiling', 'ft'],
    ['mixingHeight', 'Mixing height', 'ft'],
    ['transportWindSpeed', 'Transport wind speed', 'spd'],
    ['transportWindDirection', 'Transport wind direction', 'dir'],
    ['twentyFootWindSpeed', 'Wind at 20 ft', 'spd'],
    ['twentyFootWindDirection', 'Wind direction at 20 ft', 'dir'],
    ['heatRisk', 'Heat risk', 'raw'],
    ['lowVisibilityOccurrenceRiskIndex', 'Low visibility risk', 'raw'],
    ['atmosphericDispersionIndex', 'Dispersion index', 'raw'],
    ['davisStabilityIndex', 'Davis stability index', 'raw']
  ];

  function fxDurMs(iso) {
    var m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso || '');
    if (!m) return 0;
    var d = +(m[1] || 0);
    var h = +(m[2] || 0);
    var min = +(m[3] || 0);
    var s = +(m[4] || 0);
    return (((d * 24 + h) * 60 + min) * 60 + s) * 1000;
  }

  function fxInterval(validTime) {
    var bits = String(validTime || '').split('/');
    var start = Date.parse(bits[0]);
    if (!isFinite(start)) return null;
    var end = start;
    if (bits[1]) {
      if (bits[1].charAt(0) === 'P') end = start + fxDurMs(bits[1]);
      else end = Date.parse(bits[1]);
    }
    if (!isFinite(end) || end <= start) return null;
    return { start: start, end: end };
  }

  function fxKindFromUom(uom) {
    var u = String(uom || '');
    if (u.indexOf('degC') >= 0) return 'temp';
    if (u.indexOf('percent') >= 0) return 'pct';
    if (u.indexOf('km_h') >= 0) return 'spd';
    if (u.indexOf('degree') >= 0) return 'dir';
    if (u.indexOf('mm') >= 0) return 'len';
    if (u.indexOf(':m') >= 0) return 'ft';
    return 'raw';
  }

  function fxMeaningful(kind, value) {
    if (kind === 'wx') {
      return Array.isArray(value) && value.some(function (item) { return item && item.weather; });
    }
    if (typeof value === 'number') return isFinite(value);
    if (typeof value === 'string') return value !== '';
    return false;
  }

  function fxParseGrid(props) {
    var elements = {};
    var order = [];
    var seen = {};
    function add(id, name, kind, block) {
      if (!block || !Array.isArray(block.values)) return;
      var use = kind === 'raw' ? fxKindFromUom(block.uom) : kind;
      var intervals = [];
      block.values.forEach(function (v) {
        var iv = fxInterval(v && v.validTime);
        if (!iv || !fxMeaningful(use, v.value)) return;
        iv.value = v.value;
        intervals.push(iv);
      });
      if (!intervals.length) return;
      elements[id] = { id: id, name: name, kind: use, intervals: intervals };
      order.push(id);
      seen[id] = true;
    }
    FX_ORDER.forEach(function (row) {
      if (props && props[row[0]]) add(row[0], row[1], row[2], props[row[0]]);
    });
    if (props) {
      Object.keys(props).forEach(function (k) {
        if (seen[k] || FX_SKIP[k]) return;
        var block = props[k];
        if (!block || !Array.isArray(block.values)) return;
        var name = k.replace(/([A-Z])/g, ' $1');
        name = name.charAt(0).toUpperCase() + name.slice(1);
        add(k, name, 'raw', block);
      });
    }
    return { elements: elements, order: order, updated: (props && props.updateTime) || '' };
  }

  function fxParsePeriods(fc) {
    var list = (fc && fc.properties && fc.properties.periods) || [];
    return list.map(function (p) {
      var pop = p.probabilityOfPrecipitation;
      return {
        name: p.name || '',
        start: Date.parse(p.startTime),
        end: Date.parse(p.endTime),
        temp: p.temperature,
        unit: p.temperatureUnit || 'F',
        wind: ((p.windSpeed || '') + ' ' + (p.windDirection || '')).trim(),
        short: p.shortForecast || '',
        detail: p.detailedForecast || '',
        pop: pop && pop.value != null ? pop.value : null
      };
    }).filter(function (p) { return isFinite(p.start) && isFinite(p.end); });
  }

  function fxOn(id) {
    return !state.fxPick || state.fxPick[id] !== false;
  }

  function fxSelectedIds() {
    if (!state.fx || !state.fx.order) return [];
    return state.fx.order.filter(fxOn);
  }

  function fxBounds(ids) {
    var start = Infinity;
    var end = -Infinity;
    var any = false;
    ids.forEach(function (id) {
      var el = state.fx.elements[id];
      if (!el) return;
      el.intervals.forEach(function (iv) {
        any = true;
        if (iv.start < start) start = iv.start;
        if (iv.end > end) end = iv.end;
      });
    });
    if (!any) return null;
    var h = 3600000;
    start = Math.floor(start / h) * h;
    end = Math.ceil(end / h) * h;
    if (end <= start) end = start + h;
    return { start: start, end: end, hours: Math.max(1, Math.round((end - start) / h)) };
  }

  function fxAt(id, t) {
    var el = state.fx.elements[id];
    if (!el) return null;
    var best = null;
    for (var i = 0; i < el.intervals.length; i++) {
      var iv = el.intervals[i];
      if (t >= iv.start && t < iv.end && (!best || iv.start >= best.start)) best = iv;
    }
    return best;
  }

  function fxCovered(id, t) {
    return !!fxAt(id, t);
  }

  function fxMerge(ranges) {
    var s = ranges.slice().sort(function (a, b) { return a.start - b.start; });
    var out = [];
    s.forEach(function (r) {
      var last = out[out.length - 1];
      if (last && r.start <= last.end) {
        if (r.end > last.end) last.end = r.end;
      } else out.push({ start: r.start, end: r.end });
    });
    return out;
  }

  function fxCommonRanges(ids, domain) {
    if (!domain || ids.length < 2) return [];
    var h = 3600000;
    var ranges = [];
    var run = null;
    for (var t = domain.start; t < domain.end; t += h) {
      var ok = true;
      for (var i = 0; i < ids.length; i++) {
        if (!fxCovered(ids[i], t)) { ok = false; break; }
      }
      if (ok && run == null) run = t;
      if (!ok && run != null) {
        ranges.push({ start: run, end: t });
        run = null;
      }
    }
    if (run != null) ranges.push({ start: run, end: domain.end });
    return ranges;
  }

  function fxMoment() {
    var ids = fxSelectedIds();
    var domain = fxBounds(ids);
    if (!domain) return null;
    var h = 3600000;
    var t = state.fx.time;
    if (t == null || !isFinite(t)) t = Date.now();
    if (t < domain.start) t = domain.start;
    if (t >= domain.end) t = domain.end - h;
    var index = Math.round((t - domain.start) / h);
    if (index < 0) index = 0;
    if (index > domain.hours - 1) index = domain.hours - 1;
    t = domain.start + index * h;
    return { t: t, domain: domain, index: index, ids: ids };
  }

  function fxClock(ms) {
    var d = new Date(ms);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleString('en-US', {
      timeZone: TZ,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  }

  function fxSpanShort(a, b) {
    var opt = { timeZone: TZ, hour: 'numeric', minute: '2-digit' };
    var da = new Date(a);
    var db = new Date(b);
    var dayA = da.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' });
    var dayB = db.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' });
    var ta = da.toLocaleTimeString('en-US', opt);
    var tb = db.toLocaleTimeString('en-US', opt);
    if (dayA === dayB) return dayA + ', ' + ta + ' to ' + tb;
    return dayA + ', ' + ta + ' to ' + dayB + ', ' + tb;
  }

  function fxWxPhrase(list) {
    if (!Array.isArray(list)) return '';
    var parts = [];
    list.forEach(function (item) {
      if (!item || !item.weather) return;
      var bits = [];
      if (item.coverage) bits.push(String(item.coverage).replace(/_/g, ' '));
      if (item.intensity) bits.push(String(item.intensity).replace(/_/g, ' '));
      bits.push(String(item.weather).replace(/_/g, ' '));
      parts.push(bits.join(' '));
    });
    return parts.join('; ');
  }

  function fxFormat(kind, value) {
    if (kind === 'wx') return fxWxPhrase(value);
    if (value == null || value === '') return '';
    var n = Number(value);
    if (!isFinite(n) && kind !== 'raw') return '';
    if (kind === 'temp') return fmtNum(n * 9 / 5 + 32) + ' °F';
    if (kind === 'pct') return fmtNum(n) + '%';
    if (kind === 'spd') return fmtNum(n * 0.621371) + ' mph';
    if (kind === 'dir') return fmtNum(n) + '° ' + compass(n);
    if (kind === 'len') {
      var inches = fmtInches(n / 25.4);
      return inches == null ? '' : inches + ' in';
    }
    if (kind === 'vis') return fmtNum(n / 1609.344) + ' mi';
    if (kind === 'ft') return fmtNum(n * 3.28084) + ' ft';
    return String(value);
  }

  function fxValueLine(id, t) {
    var el = state.fx.elements[id];
    var hit = fxAt(id, t);
    if (!hit) return el.name + ': no value at this hour';
    return el.name + ': ' + fxFormat(el.kind, hit.value) + ' (' + fxSpanShort(hit.start, hit.end) + ')';
  }

  function fxSharedText(ids, t, domain) {
    if (ids.length < 2) return 'One element is checked. The bar is the hours NWS published for it.';
    var ranges = fxCommonRanges(ids, domain);
    if (!ranges.length) return 'No shared stretch. The short-range elements end first. Uncheck them under Options if you want a longer overlap.';
    var inside = false;
    var desc = ranges.map(function (r) {
      if (t >= r.start && t < r.end) inside = true;
      return fxSpanShort(r.start, r.end);
    }).join('; ');
    if (inside) return 'Shared by every checked element: ' + desc + '.';
    return 'Shared coverage is ' + desc + '. This hour is outside that stretch.';
  }

  function fxPct(domain, t) {
    var span = domain.end - domain.start;
    if (span <= 0) return 0;
    var x = (t - domain.start) / span * 100;
    if (x < 0) x = 0;
    if (x > 100) x = 100;
    return x;
  }

  function fxSegs(ranges, domain, cls) {
    var span = domain.end - domain.start;
    if (span <= 0) return '';
    return ranges.map(function (r) {
      var a = Math.max(r.start, domain.start);
      var b = Math.min(r.end, domain.end);
      if (b <= a) return '';
      var left = (a - domain.start) / span * 100;
      var width = (b - a) / span * 100;
      if (width < 0.5) width = 0.5;
      return '<i class="' + cls + '" style="left:' + left.toFixed(2) + '%;width:' + width.toFixed(2) + '%;"></i>';
    }).join('');
  }

  function fxBarsHtml(domain, ids, t) {
    var play = '<b class="wx-fx-play" style="left:' + fxPct(domain, t).toFixed(2) + '%;"></b>';
    var html = '';
    if (ids.length > 1) {
      html += '<div class="wx-fx-row">Shared</div><div class="wx-fx-track">'
        + fxSegs(fxCommonRanges(ids, domain), domain, 'wx-fx-seg wx-fx-seg-on') + play + '</div>';
    }
    ids.forEach(function (id) {
      var el = state.fx.elements[id];
      html += '<div class="wx-fx-row">' + esc(el.name) + '</div><div class="wx-fx-track">'
        + fxSegs(fxMerge(el.intervals), domain, 'wx-fx-seg') + play + '</div>';
    });
    return html;
  }

  function fxSliderBlock() {
    if (!state.on['nws-fx']) {
      return '<div class="wx-sec">Forecast time</div><p class="wx-help">Turn on Grid forecast under Options. The radar clock does not move this.</p>';
    }
    if (!state.fx || !state.fx.order || !state.fx.order.length) {
      return '<div class="wx-sec">Forecast time</div><p class="wx-help">Click the map to load a cell. The slider then covers whatever range the checked elements have.</p>';
    }
    var m = fxMoment();
    if (!m) {
      return '<div class="wx-sec">Forecast time</div><p class="wx-help">Check at least one element under Options.</p>';
    }
    return '<div class="wx-sec">Forecast time</div>'
      + '<div id="wx-fx-label" class="wx-time">' + esc(fxClock(m.t)) + '</div>'
      + rangeHtml('wx-fx-time', 0, Math.max(0, m.domain.hours - 1), 1, m.index)
      + '<div class="wx-transport"><button type="button" id="wx-fx-now">Now</button></div>'
      + '<p id="wx-fx-shared" class="wx-help">' + esc(fxSharedText(m.ids, m.t, m.domain)) + '</p>'
      + fxBarsHtml(m.domain, m.ids, m.t);
  }

  function fxSettingsHtml() {
    return fxSliderBlock();
  }

  function fxOptionsExtra() {
    if (!state.on['nws-fx']) return '';
    if (!state.fx || !state.fx.order || !state.fx.order.length) {
      return '<p class="wx-help">Click the map. Elements that have data in that cell show up here. Each one starts checked.</p>';
    }
    var html = '<p class="wx-help">Checked elements are on the forecast slider and in Results. Uncheck a short-range one if you want a longer shared stretch.</p>';
    state.fx.order.forEach(function (id) {
      var el = state.fx.elements[id];
      html += '<label class="layer-item wx-fx-el"><input type="checkbox" data-fxel="' + esc(id) + '"'
        + (fxOn(id) ? ' checked' : '') + '><span>' + esc(el.name) + '</span></label>';
    });
    return html;
  }

  function fxTz() {
    return (state.fx && state.fx.timeZone) || TZ;
  }

  function tzParts(ms, tz) {
    var o = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 };
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    }).formatToParts(new Date(ms)).forEach(function (p) {
      if (p.type in o) o[p.type] = +p.value;
    });
    if (o.hour === 24) o.hour = 0;
    return o;
  }

  function tzOffsetMs(ms, tz) {
    var p = tzParts(ms, tz);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - ms;
  }

  function tzMidnight(ms, tz) {
    var p = tzParts(ms, tz);
    var guess = Date.UTC(p.year, p.month - 1, p.day, 0, 0, 0);
    var off = tzOffsetMs(guess, tz);
    var midnight = guess - off;
    var off2 = tzOffsetMs(midnight, tz);
    if (off2 !== off) midnight = guess - off2;
    return midnight;
  }

  function sunTimes(lat, lon, date) {
    var rad = Math.PI / 180;
    var dayMs = 86400000;
    var J1970 = 2440588;
    var J2000 = 2451545;
    var e = rad * 23.4397;
    function toDays(d) { return d.valueOf() / dayMs - 0.5 + J1970 - J2000; }
    function fromJulian(j) { return (j + 0.5 - J1970) * dayMs; }
    var lw = rad * -lon;
    var phi = rad * lat;
    var d = toDays(date);
    var n = Math.round(d - 0.0009 - lw / (2 * Math.PI));
    var ds = 0.0009 + lw / (2 * Math.PI) + n;
    var M = rad * (357.5291 + 0.98560028 * ds);
    var C = rad * (1.9148 * Math.sin(M) + 0.0200 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    var L = M + C + rad * 102.9372 + Math.PI;
    var dec = Math.asin(Math.sin(L) * Math.sin(e));
    var Jnoon = J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
    var h0 = -0.833 * rad;
    var cosH = (Math.sin(h0) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
    if (cosH > 1 || cosH < -1) return null;
    var w = Math.acos(cosH);
    return {
      rise: fromJulian(Jnoon - w / (2 * Math.PI)),
      set: fromJulian(Jnoon + w / (2 * Math.PI))
    };
  }

  function fxSunBands(domain, lat, lon, tz) {
    var bands = [];
    var cursor = tzMidnight(domain.start, tz);
    var guard = 0;
    while (cursor < domain.end && guard < 20) {
      guard++;
      var next = tzMidnight(cursor + 36 * 3600000, tz);
      if (!(next > cursor)) break;
      var sun = sunTimes(lat, lon, new Date(cursor + 12 * 3600000));
      if (!sun || !(sun.set > sun.rise)) {
        bands.push({ start: cursor, end: next, day: false });
      } else {
        if (sun.rise > cursor) bands.push({ start: cursor, end: Math.min(sun.rise, next), day: false });
        if (sun.set > sun.rise) bands.push({ start: Math.max(sun.rise, cursor), end: Math.min(sun.set, next), day: true });
        if (next > sun.set) bands.push({ start: Math.max(sun.set, cursor), end: next, day: false });
      }
      cursor = next;
    }
    return bands;
  }

  function fxIsDay(bands, t) {
    for (var i = 0; i < bands.length; i++) {
      if (t >= bands[i].start && t < bands[i].end) return !!bands[i].day;
    }
    return false;
  }

  function fxCallDays(domain, tz) {
    var days = [];
    var cursor = tzMidnight(domain.start, tz);
    var guard = 0;
    while (cursor < domain.end && guard < 20) {
      guard++;
      var next = tzMidnight(cursor + 36 * 3600000, tz);
      if (!(next > cursor)) break;
      var noon = new Date(cursor + 12 * 3600000);
      days.push({
        start: cursor,
        end: next,
        name: noon.toLocaleDateString('en-US', { timeZone: tz, weekday: 'short' }),
        full: noon.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long' })
      });
      cursor = next;
    }
    return days;
  }

  function fxDayHtml(days, domain) {
    var span = domain.end - domain.start;
    if (span <= 0) return '';
    return days.map(function (d, i) {
      var a = Math.max(d.start, domain.start);
      var c = Math.min(d.end, domain.end);
      if (c <= a) return '';
      var left = (a - domain.start) / span * 100;
      var width = (c - a) / span * 100;
      var tick = left > 0.8 ? '<i class="wx-call-tick"></i>' : '';
      return '<button type="button" class="wx-call-dayhit" data-fx-day="' + i + '" title="' + esc(d.full)
        + '" style="left:' + left.toFixed(2) + '%;width:' + width.toFixed(2) + '%;">'
        + tick + '<span>' + esc(d.name) + '</span></button>';
    }).join('');
  }

  function fxJumpDay(day) {
    var m = fxCallMoment();
    if (!m || !day) return;
    var t = null;
    var bands = state.fx.callBands || [];
    var i;
    for (i = 0; i < bands.length; i++) {
      var b = bands[i];
      if (!b.day) continue;
      var a = Math.max(b.start, day.start, m.domain.start);
      var c = Math.min(b.end, day.end, m.domain.end);
      if (c > a) { t = a + (c - a) / 2; break; }
    }
    if (t == null) {
      var a2 = Math.max(day.start, m.domain.start);
      var c2 = Math.min(day.end, m.domain.end);
      t = a2 + Math.max(0, c2 - a2) / 2;
    }
    var h = 3600000;
    var index = Math.round((t - m.domain.start) / h);
    if (index < 0) index = 0;
    if (index > m.domain.hours - 1) index = m.domain.hours - 1;
    state.fx.time = m.domain.start + index * h;
    paintFxValues();
    var slider = document.getElementById('wx-fx-time');
    if (slider) {
      var m2 = fxMoment();
      if (m2) slider.value = String(m2.index);
    }
  }

  function fxCallSegs(bands, domain) {
    var span = domain.end - domain.start;
    if (span <= 0) return '';
    return bands.map(function (b) {
      var a = Math.max(b.start, domain.start);
      var c = Math.min(b.end, domain.end);
      if (c <= a) return '';
      var left = (a - domain.start) / span * 100;
      var width = (c - a) / span * 100;
      if (width < 0.4) width = 0.4;
      return '<i class="wx-call-seg ' + (b.day ? 'wx-call-day' : 'wx-call-night') + '" style="left:'
        + left.toFixed(2) + '%;width:' + width.toFixed(2) + '%;"></i>';
    }).join('');
  }

  function fxCallMoment() {
    var m = fxMoment();
    if (m) return m;
    if (!state.fx || !state.fx.order || !state.fx.order.length) return null;
    var ids = state.fx.order.slice();
    var domain = fxBounds(ids);
    if (!domain) return null;
    var h = 3600000;
    var t = state.fx.time;
    if (t == null || !isFinite(t)) t = Date.now();
    if (t < domain.start) t = domain.start;
    if (t >= domain.end) t = domain.end - h;
    var index = Math.round((t - domain.start) / h);
    if (index < 0) index = 0;
    if (index > domain.hours - 1) index = domain.hours - 1;
    t = domain.start + index * h;
    return { t: t, domain: domain, index: index, ids: ids };
  }

  function fxGeomCenter(geom) {
    if (!geom || !window.L) return null;
    try {
      var b = L.geoJSON({ type: 'Feature', properties: {}, geometry: geom }).getBounds();
      if (!b || !b.isValid()) return null;
      return b.getCenter();
    } catch (e) {
      return null;
    }
  }

  function fxHit(id, t) {
    if (!state.fx || !state.fx.elements || !state.fx.elements[id]) return null;
    return fxAt(id, t);
  }

  function fxDurTag(hit) {
    if (!hit) return '';
    var h = (hit.end - hit.start) / 3600000;
    if (!(h > 1.25)) return '';
    var n = Math.abs(h - Math.round(h)) < 0.05 ? String(Math.round(h)) : String(Math.round(h * 10) / 10);
    return ' / ' + n + ' h';
  }

  function ensureCallout() {
    var map = window.map;
    if (!map) return null;
    if (state.fxCallEl) return state.fxCallEl;
    var el = document.createElement('div');
    el.id = 'wx-call';
    el.className = 'wx-call';
    el.innerHTML = '<div class="wx-call-head"><span class="wx-call-kicker">Forecast</span>'
      + '<button type="button" id="wx-call-x" class="wx-call-x" title="Hide the card">\u00d7</button></div>'
      + '<div class="wx-call-time" id="wx-call-time"></div>'
      + '<div class="wx-call-dnrow"><b id="wx-call-dn">Day</b><div class="wx-call-scale">'
      + '<div class="wx-call-bar" id="wx-call-bar"></div><div class="wx-call-days" id="wx-call-days"></div></div></div>'
      + '<div class="wx-call-temp"><b id="wx-call-temp"></b></div>'
      + '<div class="wx-call-hl"><span class="wx-call-h" id="wx-call-hi"></span><span class="wx-call-l" id="wx-call-lo"></span></div>'
      + '<div class="wx-call-line" id="wx-call-feel"></div>'
      + '<div class="wx-call-line" id="wx-call-wind"></div>'
      + '<div class="wx-call-line" id="wx-call-wx"></div>'
      + '<div class="wx-call-line" id="wx-call-pop"></div>'
      + '<div class="wx-call-line" id="wx-call-rain"></div>'
      + '<div class="wx-call-line" id="wx-call-ice"></div>'
      + '<div class="wx-call-line" id="wx-call-snow"></div>'
      + '<i class="wx-call-tip" id="wx-call-tip"></i>';
    map.getContainer().appendChild(el);
    if (window.L && L.DomEvent) {
      L.DomEvent.disableClickPropagation(el);
      L.DomEvent.disableScrollPropagation(el);
    }
    el.addEventListener('click', function (ev) {
      var t = ev.target;
      var btn = t && t.closest ? t.closest('[data-fx-day]') : null;
      if (btn && state.fx && state.fx.callDays) {
        ev.stopPropagation();
        fxJumpDay(state.fx.callDays[+btn.getAttribute('data-fx-day')]);
        return;
      }
      if (t && (t.id === 'wx-call-x' || (t.closest && t.closest('#wx-call-x')))) {
        ev.stopPropagation();
        if (state.fx) state.fx.callClosed = true;
        el.style.display = 'none';
      }
    });
    state.fxCallEl = el;
    return el;
  }

  function removeCallout() {
    if (state.fxCallEl && state.fxCallEl.parentNode) state.fxCallEl.parentNode.removeChild(state.fxCallEl);
    state.fxCallEl = null;
    if (state.fx) {
      state.fx.callKey = '';
      state.fx.callLL = null;
    }
  }

  function placeCallout() {
    var map = window.map;
    var el = state.fxCallEl;
    if (!map || !el) return;
    if (!state.on['nws-fx'] || !state.fx || !state.fx.callLL || state.fx.callClosed) {
      el.style.display = 'none';
      return;
    }
    var pt = map.latLngToContainerPoint(state.fx.callLL);
    var size = map.getSize();
    if (pt.x < -30 || pt.y < -30 || pt.x > size.x + 30 || pt.y > size.y + 30) {
      el.style.display = 'none';
      return;
    }
    el.style.display = 'block';
    var w = el.offsetWidth || 280;
    var h = el.offsetHeight || 268;
    var flip = pt.y - h - 10 < 8;
    var x = Math.round(pt.x - w / 2);
    var y = flip ? Math.round(pt.y + 10) : Math.round(pt.y - h - 10);
    if (x < 4) x = 4;
    if (x + w > size.x - 4) x = Math.max(4, size.x - w - 4);
    if (y < 4) y = 4;
    if (y + h > size.y - 4) y = Math.max(4, size.y - h - 4);
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.classList.toggle('wx-call-flip', flip);
    var tip = document.getElementById('wx-call-tip');
    if (!tip) return;
    var tipX = pt.x - x;
    if (tipX < 12) tipX = 12;
    if (tipX > w - 12) tipX = w - 12;
    tip.style.left = Math.round(tipX) + 'px';
    if (flip) {
      tip.style.top = '-7px';
      tip.style.bottom = 'auto';
      tip.style.borderTop = 'none';
      tip.style.borderBottom = '7px solid #808080';
    } else {
      tip.style.bottom = '-7px';
      tip.style.top = 'auto';
      tip.style.borderBottom = 'none';
      tip.style.borderTop = '7px solid #808080';
    }
  }

  function paintCallBar(m) {
    var bar = document.getElementById('wx-call-bar');
    var daysEl = document.getElementById('wx-call-days');
    var word = document.getElementById('wx-call-dn');
    if (!bar || !state.fx || !state.fx.at) return;
    var key = m.domain.start + ':' + m.domain.end + ':' + Number(state.fx.at.lat).toFixed(4) + ':' + Number(state.fx.at.lon).toFixed(4);
    if (state.fx.callKey !== key) {
      state.fx.callKey = key;
      var tz = fxTz();
      state.fx.callBands = fxSunBands(m.domain, state.fx.at.lat, state.fx.at.lon, tz);
      state.fx.callDays = fxCallDays(m.domain, tz);
      bar.innerHTML = fxCallSegs(state.fx.callBands, m.domain) + '<i id="wx-call-play" class="wx-call-play"></i>';
      if (daysEl) daysEl.innerHTML = fxDayHtml(state.fx.callDays, m.domain);
    }
    var play = document.getElementById('wx-call-play');
    if (play) play.style.left = fxPct(m.domain, m.t).toFixed(2) + '%';
    var day = fxIsDay(state.fx.callBands || [], m.t);
    if (word) {
      word.textContent = day ? 'Day' : 'Night';
      word.className = day ? '' : 'wx-call-nightword';
    }
    var hits = document.querySelectorAll('.wx-call-dayhit');
    var days = state.fx.callDays || [];
    for (var i = 0; i < hits.length; i++) {
      var d = days[+hits[i].getAttribute('data-fx-day')];
      if (d && m.t >= d.start && m.t < d.end) hits[i].classList.add('wx-call-dayon');
      else hits[i].classList.remove('wx-call-dayon');
    }
  }

  function paintCallout() {
    if (!state.fxCallEl || !state.on || !state.on['nws-fx']) return;
    var m = fxCallMoment();
    if (!m) return;
    var t = m.t;
    var time = document.getElementById('wx-call-time');
    if (time) time.textContent = fxClock(t);
    paintCallBar(m);
    var tempHit = fxHit('temperature', t);
    var temp = document.getElementById('wx-call-temp');
    if (temp) temp.textContent = tempHit ? fxFormat('temp', tempHit.value) : '\u2014';
    var hiHit = fxHit('maxTemperature', t);
    var loHit = fxHit('minTemperature', t);
    var hi = document.getElementById('wx-call-hi');
    var lo = document.getElementById('wx-call-lo');
    if (hi) hi.textContent = 'High ' + (hiHit ? fxFormat('temp', hiHit.value) : '\u2014');
    if (lo) lo.textContent = 'Low ' + (loHit ? fxFormat('temp', loHit.value) : '\u2014');
    var feelHit = fxHit('apparentTemperature', t);
    var feel = document.getElementById('wx-call-feel');
    if (feel) feel.textContent = 'Feels like ' + (feelHit ? fxFormat('temp', feelHit.value) : '\u2014');
    var dirHit = fxHit('windDirection', t);
    var spdHit = fxHit('windSpeed', t);
    var gstHit = fxHit('windGust', t);
    var wind = document.getElementById('wx-call-wind');
    if (wind) {
      var bits = [];
      if (dirHit) bits.push(compass(dirHit.value));
      if (spdHit) bits.push(fxFormat('spd', spdHit.value));
      var line = bits.length ? bits.join(' ') : '\u2014';
      if (gstHit && (!spdHit || Number(gstHit.value) > Number(spdHit.value))) {
        line += (bits.length ? ', gust ' : 'gust ') + fxFormat('spd', gstHit.value);
      }
      wind.textContent = 'Wind ' + line;
    }
    var wxHit = fxHit('weather', t);
    var wx = document.getElementById('wx-call-wx');
    if (wx) {
      var phrase = wxHit ? fxFormat('wx', wxHit.value) : '';
      wx.textContent = phrase ? (phrase + fxDurTag(wxHit)) : '\u2014';
    }
    var popHit = fxHit('probabilityOfPrecipitation', t);
    var pop = document.getElementById('wx-call-pop');
    if (pop) pop.textContent = 'Chance of precip ' + (popHit ? (fxFormat('pct', popHit.value) + fxDurTag(popHit)) : '\u2014');
    function amt(id, label, nodeId) {
      var node = document.getElementById(nodeId);
      if (!node) return;
      var hit = fxHit(id, t);
      node.textContent = hit ? (label + ' ' + fxFormat('len', hit.value) + fxDurTag(hit)) : (label + ' \u2014');
    }
    amt('quantitativePrecipitation', 'Rain', 'wx-call-rain');
    amt('iceAccumulation', 'Ice', 'wx-call-ice');
    amt('snowfallAmount', 'Snow', 'wx-call-snow');
    placeCallout();
  }

  function clearFxShapes() {
    var map = window.map;
    if (map) {
      if (state.fxZoneLayer) { map.removeLayer(state.fxZoneLayer); state.fxZoneLayer = null; }
      if (state.fxCellLayer) { map.removeLayer(state.fxCellLayer); state.fxCellLayer = null; }
    }
    removeCallout();
  }

  function fxShape(geom, style) {
    var map = window.map;
    if (!map || !geom || !window.L) return null;
    ensurePane();
    return L.geoJSON({ type: 'Feature', properties: {}, geometry: geom }, {
      pane: 'wxZonePane',
      interactive: false,
      style: style
    }).addTo(map);
  }

  function drawFxShapes() {
    clearFxShapes();
    if (!state.on['nws-fx'] || !state.fx) return;
    state.fxZoneLayer = fxShape(state.fx.zone, {
      color: '#808080', weight: 2, dashArray: '6 4',
      fillColor: '#113d43', fillOpacity: 0.05
    });
    state.fxCellLayer = fxShape(state.fx.cell, {
      color: '#113d43', weight: 3,
      fillColor: '#f5f4ea', fillOpacity: 0.5
    });
    state.fx.callLL = fxGeomCenter(state.fx.cell) || fxGeomCenter(state.fx.zone);
    if (!state.fx.callLL) return;
    ensureCallout();
    paintFxValues();
  }

  function fxGet(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    });
  }

  function loadForecast(lat, lon) {
    if (!state.fx) return;
    var token = ++state.fx.token;
    state.fx.loading = true;
    state.fx.error = '';
    state.fx.textError = '';
    state.fx.zoneError = '';
    state.fx.at = { lat: lat, lon: lon };
    state.fx.callClosed = false;
    state.fx.cell = null;
    state.fx.zone = null;
    clearFxShapes();
    delete state.errors['nws-fx'];
    if (weatherOpen() && (state.view === 'results' || state.view === 'options')) renderIfWeather();
    fxGet('https://api.weather.gov/points/' + Number(lat).toFixed(4) + ',' + Number(lon).toFixed(4)).then(function (pt) {
      if (token !== state.fx.token) return null;
      var props = (pt && pt.properties) || {};
      state.fx.gridId = props.gridId || '';
      state.fx.gridX = props.gridX;
      state.fx.gridY = props.gridY;
      state.fx.timeZone = props.timeZone || TZ;
      if (!props.forecastGridData) throw new Error('no grid');
      return Promise.all([
        fxGet(props.forecastGridData),
        props.forecastZone ? fxGet(props.forecastZone).catch(function () { return null; }) : Promise.resolve(null),
        props.forecast ? fxGet(props.forecast).catch(function () { return null; }) : Promise.resolve(null),
        props.forecastOffice ? fxGet(props.forecastOffice).catch(function () { return null; }) : Promise.resolve(null)
      ]);
    }).then(function (pack) {
      if (!pack || token !== state.fx.token) return;
      var grid = pack[0];
      var zone = pack[1];
      var text = pack[2];
      var office = pack[3];
      var parsed = fxParseGrid((grid && grid.properties) || {});
      state.fx.loading = false;
      state.fx.elements = parsed.elements;
      state.fx.order = parsed.order;
      state.fx.updated = parsed.updated;
      state.fx.cell = grid && grid.geometry ? grid.geometry : null;
      state.fx.zone = zone && zone.geometry ? zone.geometry : null;
      state.fx.zoneName = zone && zone.properties ? (zone.properties.name || '') : '';
      state.fx.zoneId = zone && zone.properties ? (zone.properties.id || '') : '';
      state.fx.office = office && office.name ? office.name : '';
      state.fx.periods = fxParsePeriods(text);
      state.fx.zoneError = state.fx.zone ? '' : 'The forecast zone outline did not load.';
      state.fx.textError = state.fx.periods.length ? '' : 'The written forecast did not load. The grid values are still here.';
      if (state.fx.time == null) state.fx.time = Date.now();
      drawFxShapes();
      if (weatherOpen()) renderIfWeather();
    }).catch(function () {
      if (token !== state.fx.token) return;
      state.fx.loading = false;
      state.fx.error = 'The NWS grid did not load. Nothing else was turned on. Click the map again.';
      state.fx.elements = {};
      state.fx.order = [];
      state.fx.periods = [];
      state.fx.cell = null;
      state.fx.zone = null;
      clearFxShapes();
      state.errors['nws-fx'] = state.fx.error;
      if (weatherOpen()) renderIfWeather();
    });
  }

  function paintFxValues() {
    var m = fxMoment();
    if (!m) {
      paintCallout();
      return;
    }
    var lab = document.getElementById('wx-fx-label');
    if (lab) lab.textContent = fxClock(m.t);
    var shared = document.getElementById('wx-fx-shared');
    if (shared) shared.textContent = fxSharedText(m.ids, m.t, m.domain);
    var pct = fxPct(m.domain, m.t).toFixed(2) + '%';
    var plays = document.querySelectorAll('.wx-fx-play');
    for (var i = 0; i < plays.length; i++) plays[i].style.left = pct;
    var missed = [];
    m.ids.forEach(function (id) {
      var node = document.getElementById('wx-fx-val-' + id);
      if (node) node.textContent = fxValueLine(id, m.t);
      if (!fxAt(id, m.t)) missed.push(state.fx.elements[id].name);
    });
    var miss = document.getElementById('wx-fx-miss');
    if (miss) miss.textContent = missed.length ? ('No value at this hour: ' + missed.join(', ') + '.') : '';
    var periods = document.querySelectorAll('[data-fx-period]');
    for (var p = 0; p < periods.length; p++) {
      var per = state.fx.periods[+periods[p].getAttribute('data-fx-period')];
      if (per && m.t >= per.start && m.t < per.end) periods[p].classList.add('wx-fx-period-on');
      else periods[p].classList.remove('wx-fx-period-on');
    }
    paintCallout();
  }

  function fxJumpNow() {
    if (!state.fx) return;
    state.fx.time = Date.now();
    if (state.view === 'settings') renderSettings();
    else if (state.view === 'results') renderResults();
  }

  function bindFxControls() {
    var slider = document.getElementById('wx-fx-time');
    if (slider) slider.oninput = function () {
      var m = fxMoment();
      if (!m) return;
      state.fx.time = m.domain.start + (+slider.value) * 3600000;
      paintFxValues();
    };
    var now = document.getElementById('wx-fx-now');
    if (now) now.onclick = fxJumpNow;
  }

  function forecastResultsHtml() {
    var html = '<div id="wx-forecast"><div class="wx-sec">Grid forecast</div>';
    if (!state.on || !state.on['nws-fx']) {
      return html + '<p class="wx-help">Turn on Grid forecast under Options. Click the map. The zone and the cell draw on the map. No pin.</p></div>';
    }
    if (!state.fx || !state.fx.at) {
      return html + '<p class="wx-help">Click the map. One click loads the grid cell, the forecast zone, the values, and the written forecast.</p></div>';
    }
    html += row('Clicked', Number(state.fx.at.lat).toFixed(4) + ', ' + Number(state.fx.at.lon).toFixed(4));
    if (state.fx.loading) return html + '<p class="wx-help">Loading the NWS grid…</p></div>';
    if (state.fx.error) return html + '<p class="wx-err">' + esc(state.fx.error) + '</p></div>';
    if (state.fx.office || state.fx.gridId) {
      html += row('Office', (state.fx.office || 'NWS') + (state.fx.gridId ? ' (' + state.fx.gridId + ')' : ''));
    }
    if (state.fx.gridId) html += row('Grid', state.fx.gridId + ' ' + state.fx.gridX + ', ' + state.fx.gridY);
    if (state.fx.zoneName || state.fx.zoneId) {
      html += row('Zone', (state.fx.zoneName || 'Forecast zone') + (state.fx.zoneId ? ' (' + state.fx.zoneId + ')' : ''));
    }
    if (state.fx.updated) {
      var up = Date.parse(state.fx.updated);
      if (isFinite(up)) html += row('Grid updated', fxClock(up));
    }
    html += '<p class="wx-help">Dashed outline: forecast zone. Filled box: grid cell these numbers belong to. Zoom in if the cell is hard to see. The card on the cell is the short read of this hour, and the only callout on the map. X hides the card. Click the map to bring it back. The days under the bar are the forecast days. Click one to land in the daylight. Wind direction is where the wind comes from.</p>';
    if (state.fx.zoneError) html += '<p class="wx-err">' + esc(state.fx.zoneError) + '</p>';
    html += fxSliderBlock();
    var m = fxMoment();
    if (!m) {
      html += '<p class="wx-help">Check at least one element under Options.</p>';
    } else {
      var missed = [];
      m.ids.forEach(function (id) {
        html += '<div class="cs-boring-row" id="wx-fx-val-' + id + '">' + esc(fxValueLine(id, m.t)) + '</div>';
        if (!fxAt(id, m.t)) missed.push(state.fx.elements[id].name);
      });
      html += '<p id="wx-fx-miss" class="wx-help">' + (missed.length ? esc('No value at this hour: ' + missed.join(', ') + '.') : '') + '</p>';
    }
    html += '<div class="wx-sec">Written forecast</div>';
    if (!state.fx.periods.length) {
      html += '<p class="wx-help">' + esc(state.fx.textError || 'No written forecast was returned for this cell.') + '</p>';
    }
    state.fx.periods.forEach(function (p, i) {
      var on = m && m.t >= p.start && m.t < p.end;
      html += '<div class="wx-fx-period' + (on ? ' wx-fx-period-on' : '') + '" data-fx-period="' + i + '">';
      html += '<strong>' + esc(p.name) + '</strong>';
      if (p.temp != null && p.temp !== '') html += ' ' + esc(String(p.temp) + '°' + (p.unit || 'F'));
      if (p.wind) html += ' · ' + esc(p.wind);
      if (p.pop != null && p.pop !== '') html += ' · ' + esc(String(p.pop)) + '% precip';
      html += '<div class="wx-help">' + esc(fxSpanShort(p.start, p.end)) + '</div>';
      if (p.short && p.short !== p.detail) html += '<div class="wx-help">' + esc(p.short) + '</div>';
      if (p.detail) html += '<p class="wx-help">' + esc(p.detail) + '</p>';
      html += '</div>';
    });
    return html + '</div>';
  }

  function renderResults() {
    stopCamMedia();
    state.view = 'results';
    save();
    setWeatherButton('precip-btn');
    var sidebar = document.getElementById('sidebar');
    if (!sidebar) return;

    var frame = currentFrame();
    var clk = frame ? clockOf(frame.t, frame.est || state.clock === 'iem') : null;
    var html = '<h3>Results</h3>';
    var on = PRODUCTS.filter(function (p) { return state.on[p.id]; });

    html += '<div class="wx-sec">Layers on</div>';
    if (!on.length) {
      html += '<p class="wx-help">Nothing is on. Turn a layer on under Options.</p>';
    } else {
      on.forEach(function (p) {
        html += '<div class="cs-boring-row"><strong>' + esc(p.service) + '</strong> ' + esc(p.name) + '</div>';
      });
    }

    if (clk) {
      html += '<div class="wx-sec">Frame</div>'
        + row('Clock', state.clock === 'iem' ? 'IEM (about 5 minutes)' : 'NWS')
        + row('UTC', clk.utc)
        + row('Indiana', clk.local)
        + row('Age', clk.age);
    } else if (on.length) {
      html += state.on['nws-fx'] && !hasTimed()
        ? '<p class="wx-help">Radar time starts when a layer with a history is on. Forecast time is the slider below.</p>'
        : '<p class="wx-help">The layers that are on show the latest picture. They do not have a time history.</p>';
    }

    if (state.focus === 'plow') html += plowResultsHtml() + cameraResultsHtml() + stationResultsHtml() + alertResultsHtml() + forecastResultsHtml();
    else if (state.focus === 'forecast') html += forecastResultsHtml() + alertResultsHtml() + cameraResultsHtml() + plowResultsHtml() + stationResultsHtml();
    else if (state.focus === 'alert') html += alertResultsHtml() + forecastResultsHtml() + cameraResultsHtml() + plowResultsHtml() + stationResultsHtml();
    else if (state.focus === 'sta') html += stationResultsHtml() + cameraResultsHtml() + plowResultsHtml() + alertResultsHtml() + forecastResultsHtml();
    else html += cameraResultsHtml() + plowResultsHtml() + stationResultsHtml() + alertResultsHtml() + forecastResultsHtml();

    html += '<div class="wx-sec">Coming soon</div>'
      + '<p class="wx-help">A click will list a USGS gage the same way Map Viewer lists a boring or a bridge.</p>'
      + '<div class="wx-soon"><strong>USGS stream gages</strong> <em>(coming soon)</em></div>';

    sidebar.innerHTML = html;
    bindCameraResults();
    bindPlowNav();
    bindAlertNav();
    bindFxControls();
    paintFxValues();
  }

  function row(label, value) {
    return '<div class="cs-boring-row"><strong>' + esc(label) + '</strong> ' + esc(value) + '</div>';
  }

  function onWeatherMapClick(ev) {
    // Weather mode still blocks geology identify. No pin.
    // Station and camera clicks stop on the marker and never get here.
    var wantFx = !!state.on['nws-fx'];
    var wantAlert = !!state.on['nws-warn'];
    if (!wantFx && !wantAlert) return;
    var ll = ev && ev.latlng;
    if (!ll) return;
    var lat = Number(ll.lat);
    var lon = Number(ll.lng);
    if (!isFinite(lat) || !isFinite(lon)) return;
    state.view = 'results';
    if (wantAlert) {
      state.alertAt = { lat: lat, lon: lon };
      state.alertLoading = true;
      state.alertError = '';
      state.alerts = [];
      state.alertIndex = 0;
    }
    if (wantFx) state.focus = 'forecast';
    else state.focus = 'alert';
    if (wantFx) loadForecast(lat, lon);
    else renderResults();
    if (!wantAlert) return;
    var token = ++state.alertToken;
    var url = 'https://api.weather.gov/alerts/active?point=' + lat.toFixed(4) + ',' + lon.toFixed(4);
    fetch(url).then(function (r) {
      if (!r.ok) throw new Error('NWS ' + r.status);
      return r.json();
    }).then(function (data) {
      if (token !== state.alertToken) return;
      state.alertLoading = false;
      var feats = (data && data.features) || [];
      state.alerts = feats.map(function (f) {
        if (!f || !f.properties) return null;
        var p = f.properties;
        var rec = '';
        if (typeof f.id === 'string' && f.id.indexOf('http') === 0) rec = f.id;
        else if (typeof p['@id'] === 'string' && p['@id'].indexOf('http') === 0) rec = p['@id'];
        p._url = rec;
        return p;
      }).filter(Boolean);
      state.alerts.sort(compareAlerts);
      state.alertIndex = 0;
      if (weatherOpen()) renderResults();
    }).catch(function () {
      if (token !== state.alertToken) return;
      state.alertLoading = false;
      state.alertError = 'The NWS statement list did not load. The outlines stay on the map. Click the county again.';
      if (weatherOpen()) renderResults();
    });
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

  function showView() {
    if (state.view === 'results') renderResults();
    else if (state.view === 'settings') renderSettings();
    else renderOptions();
  }

  function enterWeather() {
    guardIdentify();
    window.currentMode = 'weather';
    if (!state.opened) {
      state.opened = true;
      state.on['nws-bref'] = true;
      save();
    }
    showView();
    if (anyOn()) ensureClock(true, false);
    else syncLayers();
  }

  window.showWeatherOptions = function () {
    state.view = 'options';
    enterWeather();
  };

  window.showWeatherSettings = function () {
    state.view = 'settings';
    if (window.currentMode !== 'weather') {
      enterWeather();
      return;
    }
    guardIdentify();
    renderSettings();
  };

  window.showWeatherResults = function () {
    state.view = 'results';
    if (window.currentMode !== 'weather') window.currentMode = 'weather';
    guardIdentify();
    renderResults();
  };

  window.showWeatherReset = function () {
    stopPlay();
    state.opened = true;
    state.on = defaultOn();
    state.on['nws-bref'] = true;
    state.opacity = 65;
    state.legend = true;
    state.follow = true;
    state.speed = 500;
    state.windowMin = 60;
    state.view = 'options';
    state.note = '';
    state.nwsError = '';
    state.errors = {};
    state.errCount = {};
    state.click = null;
    state.stationId = null;
    state.cameraId = null;
    state.cameraMode = 'still';
    state.camView = 0;
    state.plowId = null;
    state.plowShot = 0;
    state.focus = null;
    state.alerts = [];
    state.alertIndex = 0;
    state.alertAt = null;
    state.alertLoading = false;
    state.alertError = '';
    state.alertToken = (state.alertToken || 0) + 1;
    var fxToken = ((state.fx && state.fx.token) || 0) + 1;
    state.fxPick = {};
    state.fx = {
      loading: false, error: '', token: fxToken, at: null, time: null,
      gridId: '', gridX: null, gridY: null, office: '', updated: '', timeZone: '',
      zoneName: '', zoneId: '', zoneError: '', cell: null, zone: null,
      elements: {}, order: [], periods: [], textError: '', callLL: null, callKey: ''
    };
    clearFxShapes();
    stopCamMedia();
    if (state.marker && window.map) window.map.removeLayer(state.marker);
    state.marker = null;
    save();
    window.currentMode = 'weather';
    renderOptions();
    ensureClock(false, true);
  };

  function bindChrome() {
    document.querySelectorAll('.tab[data-mode="weather"]').forEach(function (tab) {
      if (tab._wxBound) return;
      tab._wxBound = true;
      tab.addEventListener('click', function () { enterWeather(); });
    });

    function once(id, fn) {
      var el = document.getElementById(id);
      if (!el || el._wxBound) return;
      el._wxBound = true;
      el.addEventListener('click', fn);
    }

    once('radar-btn', function () { window.showWeatherOptions(); });
    once('weather-settings-btn', function () { window.showWeatherSettings(); });
    once('precip-btn', function () { window.showWeatherResults(); });
    once('reset-weather-btn', function () { window.showWeatherReset(); });

    if (!window.map._wxMove) {
      window.map._wxMove = true;
      window.map.on('moveend', function () {
        var any = false;
        PRODUCTS.forEach(function (p) {
          if (state.on[p.id] && p.kind === 'overlay') {
            placeOverlay(p);
            any = true;
          }
        });
        if (any) restack();
        placeCallout();
      });
      window.map.on('move zoom resize', placeCallout);
    }
  }

  function injectStyle() {
    if (document.getElementById('wx-style')) return;
    var css = ''
      + '.wx-status{font-size:12px;color:#333;margin:0 0 8px 0;line-height:1.35;}'
      + '.wx-sec{font-weight:bold;font-size:12px;margin:12px 0 4px;color:#113d43;}'
      + '.wx-help{font-size:11px;color:#555;margin:4px 0 0;line-height:1.35;}'
      + '.wx-err{font-size:11px;color:#6b2a2a;margin:2px 0 0;line-height:1.35;}'
      + '.wx-err:empty{display:none;}'
      + '.wx-card{margin:0 0 1px;padding:0;border:none;}'
      + '.wx-pick{display:flex;align-items:flex-start;gap:6px;margin:1px 0;}'
      + '.wx-pick input{margin:2px 0 0;flex:0 0 auto;}'
      + '.wx-name{font:12px Tahoma,Geneva,sans-serif;color:#111;background:none;border:0;padding:0;margin:0;text-align:left;cursor:pointer;line-height:1.35;}'
      + '.wx-name em{font-style:italic;color:#777;font-weight:normal;}'
      + '.wx-name:hover{text-decoration:underline;}'
      + '.wx-about{display:none;margin:2px 0 4px 22px;font-size:11px;color:#555;line-height:1.35;}'
      + '.wx-about-on{display:block;}'
      + '.wx-foot{font-size:11px;color:#555;margin:12px 0 0;padding-top:8px;border-top:1px solid #ccc;line-height:1.35;}'
      + '.wx-time{font-size:12px;margin-bottom:2px;}'
      + '.wx-field{display:block;font-size:12px;margin-top:8px;}'
      + '.wx-field select{font:12px Tahoma,Geneva,sans-serif;margin-left:4px;max-width:130px;}'
      + '.wx-transport{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;}'
      + '.wx-transport button,.wx-reload{font:12px Tahoma,Geneva,sans-serif;padding:3px 7px;background:#f5f4ea;border:1px solid #808080;border-radius:4px;cursor:pointer;}'
      + '.wx-transport button:disabled,.wx-range:disabled{opacity:0.45;cursor:default;}'
      + '.wx-reload{margin-top:8px;}'
      + '.wx-soon{padding:6px 8px;margin:4px 0;background:#eee;border:1px solid #ccc;border-radius:4px;color:#777;font-size:12px;}'
      + '.wx-legend{background:rgba(255,255,255,0.9);border:1px solid #808080;padding:4px 6px;font:11px Tahoma,Geneva,sans-serif;color:#111;box-shadow:1px 1px 3px rgba(0,0,0,0.25);max-width:220px;}'
      + '.wx-range{-webkit-appearance:none;appearance:none;width:100%;height:22px;margin:2px 0 0;background:transparent;cursor:pointer;'
      + 'background-image:linear-gradient(#b0b0b0,#b0b0b0),repeating-linear-gradient(to right,#606060 0 1px,transparent 1px 25%);'
      + 'background-size:calc(100% - 10px) 3px,calc(100% - 10px) 4px;background-position:center center,center 4px;background-repeat:no-repeat;}'
      + '.wx-range::-webkit-slider-runnable-track{height:3px;background:transparent;border:none;}'
      + '.wx-range::-moz-range-track{height:3px;background:transparent;border:none;}'
      + '.wx-range::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:10px;height:16px;background:#505050;border:1px solid #333;border-radius:1px;cursor:pointer;margin-top:-7px;box-shadow:0 1px 1px rgba(0,0,0,0.3);}'
      + '.wx-range::-moz-range-thumb{width:10px;height:16px;background:#505050;border:1px solid #333;border-radius:1px;cursor:pointer;box-shadow:0 1px 1px rgba(0,0,0,0.3);}'
      + '.leaflet-div-icon.wx-sta-wrap{background:transparent;border:none;pointer-events:none;}'
      + '.wx-sta{position:relative;width:120px;height:120px;}'
      + '.wx-sta-dot{position:absolute;left:50%;top:50%;width:28px;height:28px;margin:-14px 0 0 -14px;border-radius:50%;border:1.5px solid #113d43;box-shadow:0 0 0 1px rgba(255,255,255,0.9);font:700 11px Tahoma,Geneva,sans-serif;display:flex;align-items:center;justify-content:center;z-index:2;pointer-events:auto;cursor:pointer;line-height:1;}'
      + '.wx-sta-pick{box-shadow:0 0 0 2px #fff,0 0 0 4px #113d43;}'
      + '.wx-sta-old{border-style:dashed;}'
      + '.wx-sta-wind{position:absolute;left:50%;top:50%;width:0;height:0;pointer-events:none;}'
      + '.wx-sta-shaft{position:absolute;left:-1px;top:-42px;width:2px;height:26px;background:#113d43;box-shadow:0 0 0 1px rgba(255,255,255,0.9);pointer-events:auto;cursor:pointer;}'
      + '.wx-sta-head{position:absolute;left:-5px;top:-50px;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:8px solid #113d43;filter:drop-shadow(0 0 1px #fff);pointer-events:auto;cursor:pointer;}'
      + '.wx-sta-spd{position:absolute;left:8px;top:-56px;font:600 10px Tahoma,Geneva,sans-serif;color:#113d43;background:rgba(245,244,234,0.94);border:1px solid #808080;padding:0 2px;white-space:nowrap;pointer-events:auto;cursor:pointer;}'
      + '.leaflet-div-icon.wx-cam-wrap{background:transparent;border:none;pointer-events:none;}'
      + '.wx-cam-hit{width:28px;height:28px;pointer-events:auto;cursor:pointer;position:relative;}'
      + '.wx-cam-hit img{width:28px;height:28px;object-fit:contain;display:block;}'
      + '.wx-cam-miss img{display:none;}'
      + '.wx-cam-miss::before{content:"";position:absolute;left:2px;top:6px;width:24px;height:16px;background:#113d43;border-radius:3px;box-shadow:0 0 0 1px #fff;}'
      + '.wx-cam-miss::after{content:"";position:absolute;left:9px;top:9px;width:10px;height:10px;border:2px solid #f5f4ea;border-radius:50%;box-sizing:border-box;}'
      + '.wx-cam-pick{outline:2px solid #fff;box-shadow:0 0 0 3px #113d43;border-radius:3px;}'
      + '.leaflet-div-icon.wx-plow-wrap{background:transparent;border:none;pointer-events:none;}'
      + '.wx-plow-hit{width:28px;height:28px;pointer-events:auto;cursor:pointer;filter:drop-shadow(0 0 1px #fff);}'
      + '.wx-plow-hit svg{display:block;width:28px;height:28px;}'
      + '.wx-plow-pick{outline:2px solid #fff;box-shadow:0 0 0 3px #113d43;border-radius:4px;}'
      + '.wx-view{display:block;margin:6px 0 2px;background:#111;border:1px solid #808080;line-height:0;}'
      + '.wx-view img,.wx-view video{display:block;width:100%;height:auto;background:#111;}'
      + '.wx-cam-actions{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;}'
      + '.wx-cam-actions button,.wx-cam-actions a{font:12px Tahoma,Geneva,sans-serif;padding:3px 7px;background:#f5f4ea;border:1px solid #808080;border-radius:4px;color:#113d43;text-decoration:none;cursor:pointer;}'
      + '.wx-alert-title{font:bold 13px Tahoma,Geneva,sans-serif;color:#113d43;margin:6px 0 2px;line-height:1.3;}'
      + '.wx-areas{font-size:12px;color:#222;margin:2px 0 0;line-height:1.4;}'
      + '.wx-fx-el{margin-left:16px;}'
      + '.wx-fx-row{font-size:10px;color:#333;margin-top:4px;}'
      + '.wx-fx-track{position:relative;display:block;height:10px;background:#fff;border:1px solid #808080;margin:2px 0 6px;}'
      + '.wx-fx-seg{position:absolute;top:0;bottom:0;display:block;background:#808080;}'
      + '.wx-fx-seg-on{background:#113d43;}'
      + '.wx-fx-play{position:absolute;top:-3px;bottom:-3px;width:2px;background:#111;margin-left:-1px;box-shadow:0 0 0 1px #fff;}'
      + '.wx-fx-period{border-top:1px solid #ddd;padding:4px 0;}'
      + '.wx-fx-period-on{background:#f5f4ea;border:1px solid #113d43;padding:4px;}'
      + '.wx-call{position:absolute;z-index:800;width:280px;height:284px;box-sizing:border-box;background:#f5f4ea;border:1px solid #808080;color:#222;font:12px/18px Tahoma,Geneva,sans-serif;padding:8px 10px 8px;box-shadow:1px 1px 4px rgba(0,0,0,.28);pointer-events:auto;overflow:hidden;}'
      + '.wx-call-head{display:flex;align-items:center;justify-content:space-between;height:18px;}'
      + '.wx-call-kicker{font-size:11px;font-weight:bold;color:#808080;}'
      + '.wx-call-x{border:0;background:transparent;color:#113d43;font:bold 18px/16px Tahoma,Geneva,sans-serif;padding:0 2px;cursor:pointer;}'
      + '.wx-call-time{height:20px;line-height:20px;font-weight:bold;color:#113d43;font-size:13px;white-space:nowrap;overflow:hidden;}'
      + '.wx-call-dnrow{display:flex;align-items:flex-start;gap:6px;height:36px;margin:4px 0 6px;}'
      + '.wx-call-dnrow b{width:42px;font-size:13px;line-height:16px;color:#113d43;}'
      + '.wx-call-nightword{color:#222;}'
      + '.wx-call-scale{position:relative;flex:1;height:34px;}'
      + '.wx-call-bar{position:absolute;left:0;right:0;top:0;height:16px;border:1px solid #808080;background:#111;pointer-events:none;}'
      + '.wx-call-days{position:absolute;left:0;right:0;top:0;height:34px;}'
      + '.wx-call-dayhit{position:absolute;top:0;height:34px;border:0;background:transparent;padding:0;margin:0;cursor:pointer;font:9px Tahoma,Geneva,sans-serif;color:#444;}'
      + '.wx-call-dayhit span{position:absolute;left:0;right:0;bottom:0;height:14px;line-height:14px;text-align:center;overflow:hidden;}'
      + '.wx-call-tick{position:absolute;left:0;top:0;width:1px;height:16px;background:#b0b0b0;}'
      + '.wx-call-dayon{color:#113d43;font-weight:bold;}'
      + '.wx-call-seg{position:absolute;top:0;bottom:0;display:block;}'
      + '.wx-call-day{background:#fff;}'
      + '.wx-call-night{background:#111;}'
      + '.wx-call-play{position:absolute;top:-3px;bottom:-3px;width:2px;margin-left:-1px;background:#113d43;box-shadow:0 0 0 1px #fff;z-index:2;}'
      + '.wx-call-temp{height:24px;line-height:24px;white-space:nowrap;overflow:hidden;}'
      + '.wx-call-temp b{font-size:20px;line-height:24px;color:#113d43;}'
      + '.wx-call-hl{height:18px;line-height:18px;white-space:nowrap;overflow:hidden;}'
      + '.wx-call-h{color:#8a3412;font-weight:bold;margin-right:14px;}'
      + '.wx-call-l{color:#2456b0;font-weight:bold;}'
      + '.wx-call-line{height:18px;line-height:18px;color:#333;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}'
      + '.wx-call-tip{position:absolute;width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;}'
      + '.wx-raw{white-space:pre-wrap;word-break:break-word;font:11px Consolas,Menlo,monospace;background:#f5f4ea;border:1px solid #ccc;padding:4px;margin:4px 0 0;}';
    var style = document.createElement('style');
    style.id = 'wx-style';
    style.textContent = css;
    document.head.appendChild(style);
  }

  function startFollowTimer() {
    if (followTimer) clearInterval(followTimer);
    followTimer = setInterval(function () {
      if (!state.follow || state.playing || state.loading) return;
      if (!hasTimed()) return;
      ensureClock(true, true);
    }, 180000);
  }

  function startStationTimer() {
    setInterval(function () {
      if (state.on['iem-sta'] || state.on['iem-rwis']) ensureStations(true);
      if (state.on['indot-cam']) ensureCameras(true);
      if (state.on['indot-plow']) ensurePlows(true);
    }, 300000);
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
    startStationTimer();
    if (state.opened && anyOn()) ensureClock(true, false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { boot(0); });
  } else {
    boot(0);
  }
})();
