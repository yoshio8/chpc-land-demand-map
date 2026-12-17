// =====================================================================
// Story map engine. You usually only need to edit config.js.
//
// Sections:
//   1. Settings: programs, colors, size groups
//   2. Map setup
//   3. Filters
//   4. Story text, hero and header
//   5. Explorer controls (last chapter)
//   6. Legend
//   7. Small chart (bottom right)
//   8. Larger chart, bottom right (featureChart chapters)
//   9. Map points: one layer per chapter, cross-faded
//  10. Switching chapters
//  11. Popups and click-to-zoom
//  12. Startup: load data, add layers, watch scrolling
// =====================================================================


// ---------------------------------------------------------------------
// 1. Settings: programs, colors, size groups
// ---------------------------------------------------------------------

// Tax incentive groups. Anything not listed is shown as "Other".
var PROGRAMS = ['421a', '485-X', '420c', 'Article XI', 'No Tax Incentive', 'Other'];
var COLORS = {
  '421a': '#f4a261',
  '485-X': '#e76f51',
  '420c': '#08a59d',
  'Article XI': '#7ec270',
  'No Tax Incentive': '#a8b2bd',
  'Other': '#b388eb'
};
var LABELS = { '421a': '421-a', '485-X': '485-x', '420c': '420-c', 'Article XI': 'Article XI', 'No Tax Incentive': 'No tax incentive', 'Other': 'Other programs' };
// Colors drawn inside the map and charts (the page itself is styled in style.css).
var INK = {
  axis: '#9aa3ad',       // chart axis text
  grid: '#2c333b',       // chart grid lines
  text: '#e8eaed',       // value labels on the bars
  neutralBar: '#cfd6dd', // bars when no single program is shown
  mutedBar: '#4a525c',   // the non-highlighted bars (chart.highlight)
  pointStroke: '#111418', // outline around map points
  target: '#ffd166'       // dashed target line (chart.target)
};

// Building size groups (net new units, inclusive), used for the 'size_group'
// chart grouping. Labels must match chart.highlight values in config.js.
var SIZE_GROUPS = [
  { label: '1', min: 1, max: 1 },
  { label: '2', min: 2, max: 2 },
  { label: '3–5', min: 3, max: 5 },
  { label: '6–10', min: 6, max: 10 },
  { label: '11–49', min: 11, max: 49 },
  { label: '50–99', min: 50, max: 99 },
  { label: '100–199', min: 100, max: 199 },
  { label: '200+', min: 200 }
];

// Stops on the explorer's building size slider (net new units). The span
// between the two handles is inclusive; the last stop means "and up".
var SIZE_STOPS = [1, 2, 3, 5, 10, 50, 100, 200];
var YEARS = { min: 0, max: 0 }; // permit year range, filled in from the data

// Current explorer selections.
var exploreState = {
  programs: PROGRAMS.slice(),
  sizeLo: 0, sizeHi: SIZE_STOPS.length - 1, // indexes into SIZE_STOPS
  yearLo: null, yearHi: null,
  groupBy: 'boro_name'
};

var fmt = new Intl.NumberFormat('en-US');
var allFeatures = [];      // every building's properties, once loaded
var current = null;        // the active chapter
var metricOverride = null; // set when the reader clicks Units / Per Building
var skipTarget = null;     // while a skip button glides the page: the chapter it's heading to
var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function programGroup(p) { return PROGRAMS.indexOf(p) >= 0 ? p : 'Other'; }

// A building's value for a chart grouping, e.g. '2019' rather than '2019.0'.
function groupKey(p, groupBy) {
  return p[groupBy] == null ? 'Unknown' : String(p[groupBy]).replace('.0', '');
}
function median(vals) {
  if (!vals.length) return 0;
  var v = vals.slice().sort(function (a, b) { return a - b; });
  return v[Math.floor((v.length - 1) / 2)];
}
function sum(vals) { return vals.reduce(function (a, v) { return a + v; }, 0); }


// ---------------------------------------------------------------------
// 2. Map setup
// ---------------------------------------------------------------------

mapboxgl.accessToken = config.accessToken;
var first = config.chapters[0].location;
var map = new mapboxgl.Map({
  container: 'map',
  style: config.style, // Mapbox Standard
  config: config.styleConfig ? { basemap: config.styleConfig } : undefined,
  center: first.center, zoom: first.zoom, pitch: first.pitch || 0, bearing: first.bearing || 0,
  scrollZoom: false // page scroll drives the story, not map zoom
});

// Our layers go in Standard's "slots" (bottom / middle / top of the
// basemap) and glow at full strength so the night light doesn't dim them.
// Zoning and district shading sit above roads, below labels
// ("middle"); the rest goes on top.
var addLayerBase = map.addLayer.bind(map);
map.addLayer = function (layer, before) {
  if (!before && !layer.slot) layer.slot = /^(zoning|districts)-/.test(layer.id) ? 'middle' : 'top';
  if (layer.type !== 'symbol') {
    layer.paint = layer.paint || {};
    var glow = layer.type + '-emissive-strength';
    if (layer.paint[glow] == null) layer.paint[glow] = 1;
  }
  return addLayerBase(layer, before);
};

// Zoom buttons. buildLegend() puts them inside the legend box.
var navControl = new mapboxgl.NavigationControl({ showCompass: false });

// Keep the header from covering the top of the map: camera centers are
// measured within the area below it.
function headerHeight() { return window.innerWidth <= 760 ? 60 : 80; }
// Phones: the text sheet covers up to the bottom 45% of the screen (see
// style.css), so the camera centers the map in the open area above it.
function isPhone() { return window.innerWidth <= 760; }
function sheetHeight() { return isPhone() ? Math.round(window.innerHeight * 0.45) : 0; }
map.setPadding({ top: headerHeight(), bottom: sheetHeight(), left: 0, right: 0 });

// Outside the city: no roads and no labels. A mask (config.outsideMaskUrl,
// the world minus NYC) in config.outsideLandColor, then water from Mapbox
// Streets on top in config.outsideWaterColor. Both go in the "top" slot
// (under our own layers), which covers Standard's roads and POIs.
// Standard's labels sit above every slot, so styleConfig turns them off and
// addPlaceLabels() draws place names again, inside the city only.
function addOutsideMask(mask) {
  if (!config.outsideLandColor) return;
  var ours = map.getStyle().layers.filter(function (l) { return l.slot === 'top'; })[0];
  var before = ours && ours.id;
  map.addSource('outside-mask', { type: 'geojson', data: mask });
  map.addLayer({ id: 'outside-mask', type: 'fill', source: 'outside-mask', slot: 'top',
    paint: { 'fill-color': config.outsideLandColor, 'fill-antialias': false } }, before);
  map.addLayer({ id: 'outside-water', type: 'fill', source: 'streets', 'source-layer': 'water', slot: 'top',
    paint: { 'fill-color': config.outsideWaterColor || config.outsideLandColor, 'fill-antialias': false } }, before);
  var rings = mask.features[0].geometry.coordinates[0].slice(1);
  addCityOutline(before);
  addPlaceLabels({ type: 'MultiPolygon', coordinates: rings.map(function (r) { return [r]; }) });
}
// A thin line along the city's shoreline and land borders
// (config.cityOutlineUrl), above the outside cover and under our own
// layers. config.cityOutline: its color, or '' for none.
function addCityOutline(before) {
  if (config.cityOutline === '' || !config.cityOutlineUrl) return;
  map.addSource('city-outline', { type: 'geojson', data: config.cityOutlineUrl });
  map.addLayer({ id: 'city-outline', type: 'line', source: 'city-outline', slot: 'top',
    layout: { 'line-join': 'round' },
    paint: { 'line-color': config.cityOutline || '#8fa3bf', 'line-opacity': 0.8,
      'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1, 14, 2] } }, before);
}
// Neighborhood and borough names, inside the city (area) only. No street names.
function addPlaceLabels(area) {
  map.addLayer({
    id: 'nyc-place-labels', type: 'symbol', source: 'streets', 'source-layer': 'place_label',
    filter: ['all', ['within', area], ['<=', ['get', 'filterrank'], 3]],
    layout: {
      'text-field': ['coalesce', ['get', 'name_en'], ['get', 'name']],
      'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'],
      'text-size': ['interpolate', ['linear'], ['zoom'],
        10, ['match', ['get', 'class'], 'settlement', 16, 10],
        14, ['match', ['get', 'class'], 'settlement', 18, 13]],
      'text-transform': ['match', ['get', 'class'], 'settlement', 'none', 'uppercase'],
      'text-letter-spacing': ['match', ['get', 'class'], 'settlement', 0, 0.08],
      'text-max-width': 8
    },
    paint: { 'text-color': ['match', ['get', 'class'], 'settlement', '#e6ebf2', '#a9b4c4'],
      'text-halo-color': '#0b1324', 'text-halo-width': 1.2 }
  });
}
map.on('load', function () {
  map.addSource('streets', { type: 'vector', url: 'mapbox://mapbox.mapbox-streets-v8' });
  if (config.outsideMaskUrl) fetch(config.outsideMaskUrl).then(function (r) { return r.json(); }).then(addOutsideMask)
    .catch(function (err) { console.error('Outside-the-city layers:', err); });
});


// ---------------------------------------------------------------------
// 3. Filters
// One filter "spec" per chapter becomes both a Mapbox expression (for the
// map) and a JS test (for the charts). Spec keys:
//   programs, minUnits, maxUnits, minYear, maxYear.
// ---------------------------------------------------------------------

function filterSpec(ch) {
  if (!ch.explore) return ch.filter || {};
  // Explorer: build the spec from the controls. Each slider only filters
  // when pulled in from its end, so the full range also keeps buildings
  // with 0 units or no permit year.
  var s = { programs: exploreState.programs };
  if (exploreState.sizeLo > 0) s.minUnits = SIZE_STOPS[exploreState.sizeLo];
  if (exploreState.sizeHi < SIZE_STOPS.length - 1) s.maxUnits = SIZE_STOPS[exploreState.sizeHi];
  if (exploreState.yearLo > YEARS.min) s.minYear = exploreState.yearLo;
  if (exploreState.yearHi < YEARS.max) s.maxYear = exploreState.yearHi;
  return s;
}
// Any other filter key is a data field: { zone_group: ['R1', 'R2'] } keeps
// buildings whose zone_group is one of those (a single value works too).
var FILTER_KEYS = ['programs', 'minUnits', 'maxUnits', 'minYear', 'maxYear'];
function fieldFilters(s) {
  return Object.keys(s).filter(function (k) { return FILTER_KEYS.indexOf(k) < 0 && s[k] != null; })
    .map(function (k) { return { key: k, values: [].concat(s[k]) }; });
}
function toMapboxFilter(s) {
  var f = ['all'];
  if (s.programs) f.push(['in', ['get', 'prog'], ['literal', s.programs]]);
  if (s.minUnits != null) f.push(['>=', ['get', 'classanet'], s.minUnits]);
  if (s.maxUnits != null) f.push(['<=', ['get', 'classanet'], s.maxUnits]);
  if (s.minYear != null) f.push(['>=', ['get', 'year'], s.minYear]);
  if (s.maxYear != null) f.push(['<=', ['get', 'year'], s.maxYear]);
  fieldFilters(s).forEach(function (ff) { f.push(['in', ['get', ff.key], ['literal', ff.values]]); });
  return f;
}
function matches(p, s) {
  if (s.programs && s.programs.indexOf(p.prog) < 0) return false;
  if (s.minUnits != null && p.classanet < s.minUnits) return false;
  if (s.maxUnits != null && p.classanet > s.maxUnits) return false;
  if (s.minYear != null && !(p.year >= s.minYear)) return false;
  if (s.maxYear != null && !(p.year <= s.maxYear)) return false;
  return fieldFilters(s).every(function (ff) { return ff.values.indexOf(p[ff.key]) >= 0; });
}


// ---------------------------------------------------------------------
// 4. Story text, hero and header
// ---------------------------------------------------------------------

// A logo image, linked to config.logoLink if set.
function linkedImg(src) {
  var img = '<img src="' + src + '" alt="' + (config.logoAlt || '') + '">';
  return config.logoLink ? '<a href="' + config.logoLink + '" target="_blank" rel="noopener">' + img + '</a>' : img;
}

function buildStory() {
  var story = document.getElementById('story');

  // Hero: big logo over title over subtitle. The logo is actually the fixed
  // header image (see wireHeader); the hero only holds an empty slot for it.
  var exploreCh = config.chapters.find(function (c) { return c.explore; });
  var hero = document.createElement('section');
  hero.id = 'hero';
  hero.innerHTML = (config.headerLogo ? '<div class="hero-logo-slot" aria-hidden="true"></div>' : '') +
    '<div class="hero-text"><h1>' + config.title + '</h1><p class="hero-sub">' + config.subtitle +
    '</p><p class="byline">' + config.byline + '</p></div>' +
    (exploreCh ? '<button type="button" class="skip-btn">Skip to the map explorer</button>' : '') +
    '<div class="hero-cue" aria-hidden="true">Scroll ↓</div>';
  document.body.insertBefore(hero, story);

  // Skip buttons: the big one on the title screen, and the small one in the
  // top-left corner, which reads "Skip to explorer" on every slide and
  // "Start over" on the explorer (see activate). Both glide the page there
  // so the reader sees the story pass by; chapters passed on the way are
  // skipped (see activate) so the map doesn't fly to each one.
  if (exploreCh) {
    var corner = document.createElement('button');
    corner.type = 'button';
    corner.id = 'skip-explore';
    corner.className = 'skip-btn';
    corner.textContent = 'Skip to explorer ↓';
    document.body.appendChild(corner);
    corner.addEventListener('click', function () {
      if (current && current.explore) glideTo(config.chapters[0], function () { return 0; }); // start over
      else skipToExplorer();
    });
    hero.querySelector('.skip-btn').addEventListener('click', skipToExplorer);
  }
  function skipToExplorer() {
    var el = document.getElementById(exploreCh.id);
    // Where the explorer sits, measured fresh each frame: photos load as
    // the scroll passes them and push it further down the page.
    glideTo(exploreCh, function () {
      var r = el.getBoundingClientRect();
      var max = document.documentElement.scrollHeight - window.innerHeight;
      return Math.min(max, window.scrollY + r.top + r.height / 2 - window.innerHeight / 2); // centered
    });
  }
  // Glide to target() (a scroll position), then start chapter dest.
  function glideTo(dest, target) {
    skipTarget = dest;
    scrollSlowly(target, reduceMotion ? 0 : SKIP_MS, function (stopped) {
      skipTarget = null;
      if (!stopped) { // made it: land exactly there and start dest
        window.scrollTo(0, target());
        return activate(dest);
      }
      // The reader stopped the scroll early: start whichever chapter is
      // mid-screen.
      var mid = window.innerHeight / 2;
      var hit = config.chapters.find(function (c) {
        var b = document.getElementById(c.id).getBoundingClientRect();
        return b.top <= mid && b.bottom >= mid;
      });
      if (hit) activate(hit);
    });
  }

  if (config.headerLogo) {
    var bar = document.createElement('header');
    bar.id = 'site-header';
    bar.innerHTML = linkedImg(config.headerLogo) +
      '<span class="header-title" aria-hidden="true">' + config.title + '</span>';
    document.body.appendChild(bar);
  }

  // One box per chapter: title (with a color dot), optional photo, text.
  var html = config.chapters.map(function (ch) {
    var progs = (ch.filter && ch.filter.programs) || [];
    var dot = progs.length === 1 ? COLORS[progs[0]] : ch.color;
    var swatch = dot ? '<span class="swatch" style="background:' + dot + '"></span>' : '';
    var caption = ch.imageCaption ? '<figcaption>' + ch.imageCaption + '</figcaption>' : '';
    var img = ch.compareImages ? '<figure class="step-img">' + compareHTML(ch.compareImages) + caption + '</figure>'
      : ch.image ? '<figure class="step-img"><img src="' + ch.image + '" alt="' + (ch.imageAlt || '') + '" loading="lazy">' + caption + '</figure>'
      : '';
    return '<div class="step panel' + (img ? ' has-img' : '') + (ch.wide ? ' wide' : '') +
      (ch.centerChart ? ' center-step' : '') + (ch.takeover ? ' takeover-step' : '') + '" id="' + ch.id + '"><h2>' + swatch + ch.title + '</h2>' + img +
      '<p>' + ch.description + '</p>' +
      (ch.more ? '<button type="button" class="more-btn" data-page="' + ch.more.page + '">' + (ch.more.label || 'Read more') + ' →</button>' : '') +
      (ch.buttons ? '<div class="step-actions">' + ch.buttons.map(actionHTML).join('') + '</div>' : '') +
      (ch.explore ? exploreControls() : '') + '</div>';
  }).join('');

  // Credits: logo on white, then sources. They sit at the bottom of the
  // explorer box if there is one, otherwise in their own box at the end.
  var brand = config.logo ? '<div class="brand">' + linkedImg(config.logo) + '</div>' : '';
  if (!exploreCh) html += '<div class="footer panel">' + brand + '<div class="footer-body">' + config.footer + '</div></div>';
  story.innerHTML = html;
  story.querySelectorAll('.to-explorer').forEach(function (b) { b.addEventListener('click', skipToExplorer); });
  if (exploreCh) {
    var credits = document.createElement('div');
    credits.className = 'step-credits';
    credits.innerHTML = '<div class="credits-body">' + config.footer + '</div>'; // sources only, no logo
    document.getElementById(exploreCh.id).appendChild(credits);
  }
}

// A chapter's buttons (config buttons): go to the explorer, open a link in
// a new tab, or, with no link yet, a disabled "Coming soon" button.
function actionHTML(b) {
  if (b.explore) return '<button type="button" class="action-btn primary to-explorer">' + b.label + ' ↓</button>';
  if (b.href) return '<a class="action-btn" href="' + b.href + '" target="_blank" rel="noopener">' + b.label + ' ↗</a>';
  return '<span class="action-btn soon" aria-disabled="true">' + b.label + '<small>Coming soon</small></span>';
}

// Scroll the page to target() (re-measured every frame) over ms
// milliseconds, easing in and out. Snapping is paused meanwhile (it would
// fight the animation). A wheel, touch or key from the reader stops it
// where it is, except in the first moment, so leftover trackpad momentum
// from before the click doesn't cancel it. done(stopped) runs at the end.
var SKIP_MS = 1600;
var SKIP_GRACE_MS = 500;
function scrollSlowly(target, ms, done) {
  var root = document.documentElement, from = window.scrollY, start = performance.now(), stopped = false;
  function stop() { if (performance.now() - start > SKIP_GRACE_MS) stopped = true; }
  var events = ['wheel', 'touchstart', 'keydown', 'mousedown'];
  events.forEach(function (ev) { window.addEventListener(ev, stop, { passive: true }); });
  root.style.scrollSnapType = 'none';
  (function step(now) {
    var t = ms ? Math.min(1, (now - start) / ms) : 1;
    var e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; // ease in-out
    if (!stopped) window.scrollTo(0, from + (target() - from) * e);
    if (t < 1 && !stopped) return requestAnimationFrame(step);
    events.forEach(function (ev) { window.removeEventListener(ev, stop); });
    root.style.scrollSnapType = '';
    done(stopped);
  })(start);
}

// "Read more" overlay: a chapter's more.page (an HTML file) shown in a
// scrollable box over the map. Close with ×, Esc, or a click outside.
function wireOverlay() {
  var overlay = document.createElement('div');
  overlay.id = 'overlay';
  overlay.innerHTML = '<div class="overlay-box panel" role="dialog" aria-modal="true">' +
    '<button type="button" class="overlay-close" aria-label="Close">×</button>' +
    '<div class="overlay-body"></div></div>';
  document.body.appendChild(overlay);
  var body = overlay.querySelector('.overlay-body');
  var closeBtn = overlay.querySelector('.overlay-close');
  var opener = null;

  function open(page, btn) {
    opener = btn;
    body.innerHTML = '<p class="overlay-loading">Loading…</p>';
    overlay.classList.add('show');
    document.documentElement.classList.add('overlay-open'); // stops the story scrolling behind
    closeBtn.focus();
    fetch(page).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.text();
    }).then(function (html) {
      body.innerHTML = html;
      body.scrollTop = 0;
    }).catch(function () {
      body.innerHTML = '<p>Could not load ' + page + '.</p>';
    });
  }
  function close() {
    overlay.classList.remove('show');
    document.documentElement.classList.remove('overlay-open');
    if (opener) opener.focus();
  }
  document.querySelectorAll('.more-btn').forEach(function (b) {
    b.addEventListener('click', function () { open(b.dataset.page, b); });
  });
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && overlay.classList.contains('show')) close();
  });
}

// Before/after photo slider: the "after" photo sits underneath and the
// "before" photo on top is cut off at the slider (--pos, 0–100%).
function compareHTML(c) {
  return '<div class="compare" style="--pos:50%">' +
    '<img src="' + c.after + '" alt="' + (c.alt || '') + '" loading="lazy">' +
    '<img class="compare-before" src="' + c.before + '" alt="" loading="lazy">' +
    '<span class="compare-label left">Before</span><span class="compare-label right">After</span>' +
    '<div class="compare-handle"></div>' +
    '<input type="range" min="0" max="100" value="50" aria-label="Compare before and after photos">' +
    '</div>';
}
function wireCompare() {
  document.querySelectorAll('.compare').forEach(function (box) {
    var input = box.querySelector('input');
    input.addEventListener('input', function () { box.style.setProperty('--pos', input.value + '%'); });
  });
}

// As you scroll, the big hero logo shrinks and slides up into the header,
// where it sits beside the title.
function wireHeader() {
  var bar = document.getElementById('site-header');
  var hero = document.getElementById('hero');
  if (!bar || !hero) return;
  var slot = hero.querySelector('.hero-logo-slot');
  var text = hero.querySelector('.hero-text');
  var logo = bar.querySelector('img');
  var title = bar.querySelector('.header-title');
  var cue = hero.querySelector('.hero-cue');
  var skipBtn = hero.querySelector('.skip-btn');
  var ASPECT = 2716 / 725, GAP = 16; // logo image width / height; gap before title
  var m = {};

  function measure() {
    var phone = window.innerWidth <= 760;
    m.small = phone ? 34 : 44; // docked logo height
    m.top = phone ? 14 : 20;   // docked distance from top
    m.big = Math.min(120, (Math.min(window.innerWidth, 900) - 48) / ASPECT); // hero logo height
    slot.style.height = m.big + 'px';
    m.slotTop = slot.getBoundingClientRect().top + window.scrollY;
    m.showTitle = !phone;
    title.style.display = m.showTitle ? '' : 'none';
    m.titleW = m.showTitle ? title.offsetWidth : 0;
    update();
  }
  function update() {
    var p = Math.min(1, Math.max(0, window.scrollY / Math.max(1, m.slotTop - m.top))); // 0 = top, 1 = docked
    var e = p * p * (3 - 2 * p); // eased
    var h = m.big + (m.small - m.big) * e;
    var y = p >= 1 ? m.top : m.slotTop - window.scrollY; // follow the slot, then park at the top
    var dx = -(m.showTitle ? (GAP + m.titleW) / 2 : 0) * e; // center logo + title as a pair
    logo.style.height = h + 'px';
    bar.style.transform = 'translate(calc(-50% + ' + dx + 'px), ' + y + 'px)';
    bar.style.width = (h * ASPECT) + 'px';
    title.style.opacity = Math.max(0, (p - 0.8) / 0.2);
    // The "Scroll" cue and the glow behind the hero fade out early.
    var early = Math.max(0, 1 - p / 0.35);
    if (cue) cue.style.opacity = early;
    if (skipBtn) { skipBtn.style.opacity = early; skipBtn.style.pointerEvents = early > 0.1 ? '' : 'none'; }
    hero.style.setProperty('--hero-glow', Math.max(0, 1 - p / 0.7));
    // Hero text fades as it slides under the header.
    var tTop = text.getBoundingClientRect().top;
    text.style.opacity = Math.min(1, Math.max(0, (tTop - (m.top + m.small)) / 120));
  }
  window.addEventListener('scroll', function () { requestAnimationFrame(update); }, { passive: true });
  window.addEventListener('resize', measure);
  if (!logo.complete) logo.addEventListener('load', measure);
  measure();
}


// ---------------------------------------------------------------------
// 5. Explorer controls (last chapter)
// ---------------------------------------------------------------------

function exploreControls() {
  return '<div class="controls">' +
    '<fieldset><legend>Program</legend>' + PROGRAMS.map(function (p) {
      return '<label><input type="checkbox" name="prog" value="' + p + '" checked> ' +
        '<span class="swatch" style="background:' + COLORS[p] + '"></span>' + LABELS[p] + '</label>';
    }).join('') + '</fieldset>' +
    layerControlsHTML() +
    rangeSliderHTML('size-range', 'Building size (units)') +
    rangeSliderHTML('year-range', 'Permit year') +
    '<button type="button" id="explore-reset" class="reset-btn">Reset</button>' +
    '</div>';
}

// "Chart by" dropdown. On the explorer it IS the end of the chart title
// ("Units by [Permit Year ▾]"); updateChart puts it there.
var chartBySelect = null;
function addChartBy() {
  chartBySelect = document.createElement('select');
  chartBySelect.id = 'groupby';
  chartBySelect.className = 'title-select';
  chartBySelect.setAttribute('aria-label', 'Chart by');
  chartBySelect.innerHTML =
    '<option value="boro_name">Borough</option><option value="zone_group">Zoning District</option>' +
    '<option value="permityear">Permit Year</option><option value="ntaname20">Neighborhood (Top 12)</option>';
}
// Fit the dropdown to the chosen option's text (plus room for the arrow),
// so the title doesn't have a gap after short options.
var measureCtx = document.createElement('canvas').getContext('2d');
function sizeChartBy() {
  if (!chartBySelect || !chartBySelect.isConnected) return;
  var cs = getComputedStyle(chartBySelect);
  measureCtx.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
  var text = chartBySelect.options[chartBySelect.selectedIndex].text;
  chartBySelect.style.width = Math.ceil(measureCtx.measureText(text).width) + 22 + 'px';
}

// "Map layers" checkboxes: neighborhoods and zoning
// (each only if its file is set in config.js).
function layerControlsHTML() {
  var rows = (config.districtsUrl ? '<label><input type="checkbox" name="layer" id="districts-on"> Units by neighborhood</label>' : '') +
    (config.zoningUrl ? '<label><input type="checkbox" name="layer" id="zoning-on"> Zoning</label>' : '');
  return rows ? '<fieldset><legend>Map layers</legend>' + rows + '</fieldset>' : '';
}

// Redraw the explorer. Slider drags wait 120ms so the map isn't
// re-filtered on every pixel of movement.
var exploreTimer = null;
function refreshExplore(delay) {
  clearTimeout(exploreTimer);
  exploreTimer = setTimeout(function () { if (current && current.explore) render(current, false); }, delay || 0);
}
function checkedValues(name) {
  return Array.prototype.filter.call(document.querySelectorAll('input[name="' + name + '"]'), function (x) { return x.checked; })
    .map(function (x) { return x.value; });
}

function wireExplore() {
  // Program checkboxes
  document.querySelectorAll('input[name="prog"]').forEach(function (cb) {
    cb.addEventListener('change', function () {
      exploreState.programs = checkedValues('prog');
      refreshExplore();
    });
  });

  // Map layer checkboxes
  var dbox = document.getElementById('districts-on');
  if (dbox) dbox.addEventListener('change', function () { setDistricts(dbox.checked); });
  var zbox = document.getElementById('zoning-on');
  if (zbox) zbox.addEventListener('change', function () { setZoning(zbox.checked ? 'all' : false); });

  // Building size slider (the permit year slider is wired once data loads)
  wireRange('size-range', {
    min: 0, max: SIZE_STOPS.length - 1, lo: exploreState.sizeLo, hi: exploreState.sizeHi,
    ticks: SIZE_STOPS.map(function (v, i) {
      return { value: i, label: i === SIZE_STOPS.length - 1 ? v + '+' : String(v) };
    }),
    format: function (lo, hi) {
      var last = SIZE_STOPS.length - 1, a = SIZE_STOPS[lo], b = SIZE_STOPS[hi];
      if (lo === 0 && hi === last) return 'All sizes';
      if (hi === last) return a + '+ units';
      return a === b ? a + (a === 1 ? ' unit' : ' units') : a + '–' + b + ' units';
    },
    onChange: function (lo, hi) { exploreState.sizeLo = lo; exploreState.sizeHi = hi; refreshExplore(120); }
  });

  // "Chart by" dropdown
  if (chartBySelect) chartBySelect.addEventListener('change', function (e) {
    exploreState.groupBy = e.target.value;
    refreshExplore();
  });

  // Reset: everything checked, sliders at full range, chart by borough.
  document.getElementById('explore-reset').addEventListener('click', function () {
    document.querySelectorAll('input[name="prog"]').forEach(function (x) { x.checked = true; });
    exploreState.programs = PROGRAMS.slice();
    exploreState.sizeLo = 0; exploreState.sizeHi = SIZE_STOPS.length - 1;
    ranges['size-range'].set(exploreState.sizeLo, exploreState.sizeHi);
    exploreState.yearLo = YEARS.min; exploreState.yearHi = YEARS.max;
    if (ranges['year-range']) ranges['year-range'].set(YEARS.min, YEARS.max);
    exploreState.groupBy = 'boro_name';
    if (chartBySelect) chartBySelect.value = 'boro_name';
    setDistricts(false);
    setZoning(false);
    metricOverride = null;
    refreshExplore();
  });
}

// Two-handle range slider: two stacked <input type="range"> on one track,
// with a colored fill between the handles.
var ranges = {}; // slider id -> { set(lo, hi) }, used by the reset button
function rangeSliderHTML(id, label) {
  return '<div class="range" id="' + id + '">' +
    '<div class="range-head"><span>' + label + '</span><span class="range-val"></span></div>' +
    '<div class="range-track"><div class="range-fill"></div>' +
    '<input type="range" class="lo" aria-label="' + label + ' from">' +
    '<input type="range" class="hi" aria-label="' + label + ' to"></div>' +
    '<div class="range-ticks"></div></div>';
}
// o = { min, max, lo, hi, ticks: [{ value, label }], format(lo, hi), onChange(lo, hi) }
function wireRange(id, o) {
  var root = document.getElementById(id);
  var lo = root.querySelector('.lo'), hi = root.querySelector('.hi');
  var fill = root.querySelector('.range-fill'), val = root.querySelector('.range-val');
  var span = Math.max(1, o.max - o.min);
  function pos(v) { return (v - o.min) / span; } // 0–1 along the track
  [lo, hi].forEach(function (el) { el.min = o.min; el.max = o.max; el.step = 1; });
  lo.value = o.lo; hi.value = o.hi;
  root.querySelector('.range-ticks').innerHTML = o.ticks.map(function (t) {
    return '<span class="tick" style="--p:' + pos(t.value) + '">' + (t.label || '') + '</span>';
  }).join('');
  function update(fromLo) {
    var a = +lo.value, b = +hi.value;
    if (a > b) { if (fromLo) lo.value = a = b; else hi.value = b = a; } // handles can't cross
    fill.style.setProperty('--a', pos(a));
    fill.style.setProperty('--b', pos(b));
    lo.style.zIndex = a === o.max ? 3 : 2; // keep the low handle grabbable at the far end
    val.textContent = o.format(a, b);
    return [a, b];
  }
  lo.addEventListener('input', function () { var r = update(true); o.onChange(r[0], r[1]); });
  hi.addEventListener('input', function () { var r = update(false); o.onChange(r[0], r[1]); });
  update(true);
  ranges[id] = { set: function (a, b) { lo.value = a; hi.value = b; update(true); } };
}


// ---------------------------------------------------------------------
// 6. Legend (top right, with the zoom buttons)
// ---------------------------------------------------------------------

function buildLegend() {
  var legend = document.getElementById('legend');
  // Sections, each with a title. Housing Program hides on slides with
  // dots: false; the layer keys show only while their layer is on.
  legend.innerHTML = '<div class="legend-body">' +
    '<div class="programs-legend"><div class="legend-title">Housing Program</div>' + PROGRAMS.map(function (p) {
      return '<div class="row" data-prog="' + p + '"><span class="dot" style="background:' + COLORS[p] + '"></span>' + LABELS[p] + '</div>';
    }).join('') + '<div class="note">Point size = building size</div></div>' +
    (config.districtsUrl ? districtLegendHTML() : '') +
    (config.zoningUrl ? zoningLegendHTML() : '') +
    (config.subwayRoutesUrl ? '<div class="row subway"><span class="line"></span>Subway</div>' : '') + '</div>';
  legend.appendChild(navControl.onAdd(map));
}
// Layer keys: a title and colors, shown only while the layer is on. The
// on/off checkboxes live in the explorer (exploreControls).
function zoningLegendHTML() {
  return '<div class="layer-key zoning-legend"><div class="legend-title">Zoning</div>' +
    '<div class="district-key">' + ZONING_BUCKETS.map(function (b) {
      return '<span data-bucket="' + b.key + '" title="' + b.zones + '"><i style="background:' + b.color + '"></i>' + b.label + '</span>';
    }).join('') + '</div></div>';
}
function districtLegendHTML() {
  var k = function (n) { return n >= 1000 ? n / 1000 + 'k' : String(n); };
  return '<div class="layer-key districts-legend"><div class="legend-title">Units by Neighborhood</div>' +
    '<div class="district-key">' + DISTRICT_STEPS.map(function (s, i) {
      var next = DISTRICT_STEPS[i + 1];
      return '<span><i style="background:' + s[1] + '"></i>' + (next ? k(s[0]) + '–' + k(next[0]) : k(s[0]) + '+') + '</span>';
    }).join('') + '</div></div>';
}
// Dim the programs the current chapter isn't showing.
function updateLegend(s) {
  document.querySelectorAll('#legend .row[data-prog]').forEach(function (r) {
    r.classList.toggle('off', !!s.programs && s.programs.indexOf(r.dataset.prog) < 0);
  });
}


// ---------------------------------------------------------------------
// 7. Small chart (bottom right)
// chapter.chart = { groupBy, metric, title, filter, highlight }
// metric: 'units' (sum), 'perbuilding' (median units per building) or
//         'lotarea' (median lot area, sq ft)
// ---------------------------------------------------------------------

var chart = null;
var chartTip = null; // tooltip text, set on each update
var METRIC_NAMES = { units: 'Units', perbuilding: 'Median Units per Building', lotarea: 'Median Lot Area (sq ft)' };
var GROUP_NAMES = { size_group: 'building size', prog: 'tax incentive', boro_name: 'borough',
  zone_group: 'zoning district', permityear: 'permit year', ntaname20: 'neighborhood', cdtanamesimple: 'neighborhood' };

// Writes each highlighted bar's number at its end (right of a horizontal
// bar, above a vertical one). Set per update as dataset.valueLabels.
var highlightLabel = {
  id: 'highlightLabel',
  afterDatasetsDraw: function (c) {
    var d = c.data.datasets[0], labs = (d && d.valueLabels) || [];
    var ctx = c.ctx, horizontal = c.options.indexAxis === 'y';
    ctx.save();
    ctx.fillStyle = INK.text;
    ctx.font = '600 12px ' + Chart.defaults.font.family;
    ctx.textAlign = horizontal ? 'left' : 'center';
    ctx.textBaseline = horizontal ? 'middle' : 'bottom';
    labs.forEach(function (lab) {
      var bar = c.getDatasetMeta(0).data[lab.index];
      if (bar) ctx.fillText(lab.text, horizontal ? bar.x + 6 : bar.x, horizontal ? bar.y : bar.y - 4);
    });
    ctx.restore();
  }
};

// chart.target = { value, label }: a dashed line across the chart at that
// value (e.g. the production needed each year), labeled at its right end.
// Set per update as dataset.target.
var targetLine = {
  id: 'targetLine',
  afterDatasetsDraw: function (c) {
    var t = c.data.datasets[0] && c.data.datasets[0].target;
    if (!t) return;
    var horizontal = c.options.indexAxis === 'y'; // bars run left to right
    var scale = horizontal ? c.scales.x : c.scales.y, area = c.chartArea;
    var p = scale.getPixelForValue(t.value);
    var ctx = c.ctx;
    ctx.save();
    ctx.strokeStyle = INK.target; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]);
    ctx.beginPath();
    if (horizontal) { ctx.moveTo(p, area.top); ctx.lineTo(p, area.bottom); }
    else { ctx.moveTo(area.left, p); ctx.lineTo(area.right, p); }
    ctx.stroke();
    if (t.label) {
      ctx.setLineDash([]);
      ctx.fillStyle = INK.target;
      ctx.font = '600 11.5px ' + Chart.defaults.font.family;
      ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
      if (horizontal) { ctx.save(); ctx.translate(p - 4, area.top); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'right'; ctx.fillText(t.label, 0, 0); ctx.restore(); }
      else ctx.fillText(t.label, area.right, p - 4);
    }
    ctx.restore();
  }
};

// Horizontal charts with dataset.namesOnBars: each bar's name written just
// past its end, or, when there's no room there, inside the bar and
// right-justified (dark text on light bars, white on dark).
var barNames = {
  id: 'barNames',
  afterDatasetsDraw: function (c) {
    var d = c.data.datasets[0];
    if (!d || !d.namesOnBars || c.options.indexAxis !== 'y') return;
    var ctx = c.ctx;
    ctx.save();
    ctx.font = '600 11.5px ' + Chart.defaults.font.family;
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    c.getDatasetMeta(0).data.forEach(function (bar, i) {
      var text = String(c.data.labels[i]), w = ctx.measureText(text).width;
      var end = Math.max(bar.base, bar.x), len = Math.abs(bar.x - bar.base);
      var outside = c.chartArea.right - (end + 6); // room to the right of the bar
      if (w <= outside || outside >= len) {
        // Past the bar's end (the usual place); "…" if it still doesn't fit.
        while (text.length > 4 && ctx.measureText(text).width > outside) text = text.slice(0, -2) + '…';
        ctx.textAlign = 'left';
        ctx.fillStyle = INK.text;
        ctx.fillText(text, end + 6, bar.y);
      } else {
        // No room outside: inside the bar, right-justified at its end.
        while (text.length > 4 && ctx.measureText(text).width > len - 12) text = text.slice(0, -2) + '…';
        var bg = [].concat(d.backgroundColor)[Array.isArray(d.backgroundColor) ? i : 0];
        ctx.textAlign = 'right';
        ctx.fillStyle = isLight(bg) ? '#14171c' : '#ffffff';
        ctx.fillText(text, end - 6, bar.y);
      }
    });
    ctx.restore();
  }
};
// True for light colors ('#rrggbb'), which need dark text on top.
function isLight(hex) {
  var m = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return true;
  var n = parseInt(m[1], 16);
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150;
}

// Long bar labels (e.g. "Long Island City-Sunnyside-Woodside") break into
// lines at hyphens, about max characters each (default 18), so the bars
// keep their room.
function wrapLabel(text, max) {
  max = max || 18;
  if (text.length <= max) return text;
  var lines = [''];
  text.split(/(?<=-)/).forEach(function (part) {
    var last = lines.length - 1;
    if (lines[last] && (lines[last] + part).length > max) lines.push(part);
    else lines[last] += part;
  });
  return lines.length > 1 ? lines : text;
}

function lotAreas(rows) {
  return rows.map(function (p) { return +p.lotarea; }).filter(function (v) { return v > 0; });
}

// Bar order: fixed for sizes, years and zoning; otherwise null = by value.
function sortKeys(keys, groupBy) {
  if (groupBy === 'size_group') return SIZE_GROUPS.map(function (g) { return g.label; })
    .filter(function (l) { return keys.indexOf(l) >= 0; });
  if (groupBy === 'permityear') return keys.sort();
  if (groupBy === 'zone_group') return keys.sort(function (a, b) {
    var na = parseInt(a.replace(/\D/g, ''), 10), nb = parseInt(b.replace(/\D/g, ''), 10);
    return (isNaN(na) ? 99 : na) - (isNaN(nb) ? 99 : nb);
  });
  return null;
}

function updateChart(ch, s) {
  var groupBy = ch.explore ? exploreState.groupBy : ch.chart.groupBy;
  var metric = metricOverride || ch.chart.metric;
  // chart.filter lets the chart show different buildings than the map.
  var cs = (!ch.explore && ch.chart.filter) || s;
  var rows = allFeatures.filter(function (p) { return matches(p, cs); });

  // Group the buildings, then compute the metric for each group.
  var groups = {};
  rows.forEach(function (p) {
    if (groupBy === 'size_group' && p.size_group == null) return; // 0-unit buildings
    // Zoning charts: only bars for R1–R10 (no R11/R12, mixed or non-residential).
    if (groupBy === 'zone_group' && !/^R([1-9]|10)$/.test(p.zone_group)) return;
    var k = groupKey(p, groupBy);
    (groups[k] = groups[k] || []).push(p);
  });
  var totals = {}, counts = {};
  Object.keys(groups).forEach(function (k) {
    var g = groups[k], units = g.map(function (p) { return p.classanet; });
    if (metric === 'lotarea') {
      var lots = lotAreas(g);
      if (!lots.length) return; // no lot areas in this group: leave it out
      counts[k] = lots.length; totals[k] = median(lots);
    } else {
      counts[k] = g.length;
      totals[k] = metric === 'units' ? sum(units) : median(units);
    }
  });

  // Order the bars, then keep the top N: chart.top if set, else 12 for
  // explorer neighborhoods. For medians, the N with the most buildings,
  // so tiny groups don't dominate.
  var keys = Object.keys(totals);
  keys = sortKeys(keys, groupBy) || keys.sort(function (a, b) { return totals[b] - totals[a]; });
  var top = (!ch.explore && ch.chart.top) || (groupBy === 'ntaname20' ? 12 : 0);
  if (top) {
    if (metric === 'units') keys = keys.slice(0, top);
    else keys = keys.slice().sort(function (a, b) { return counts[b] - counts[a]; }).slice(0, top)
      .sort(function (a, b) { return totals[b] - totals[a]; });
  }

  // Stats line: matches the metric shown (Units tab = totals,
  // Per Building tab = the median, lot area = the median lot).
  var allUnits = rows.map(function (p) { return p.classanet; });
  document.getElementById('chart-stats').textContent =
    metric === 'perbuilding' ? 'Median ' + fmt.format(median(allUnits)) + ' units per building'
    : metric === 'lotarea' ? 'Median lot ' + fmt.format(median(lotAreas(rows))) + ' sq ft'
    : fmt.format(rows.length) + ' buildings · ' + fmt.format(sum(allUnits)) + ' new units';
  var titleEl = document.getElementById('chart-title');
  if (ch.explore && chartBySelect) {
    // Explorer: "Units by [Borough ▾]", the grouping is the dropdown.
    titleEl.textContent = METRIC_NAMES[metric] + ' by ';
    titleEl.appendChild(chartBySelect);
    sizeChartBy();
  } else {
    titleEl.textContent = metricOverride
      ? METRIC_NAMES[metric] + ' by ' + (GROUP_NAMES[groupBy] || groupBy)
      : ch.chart.title || '';
  }
  titleEl.style.display = titleEl.textContent ? '' : 'none'; // no title: no empty line
  // Units / Per Building buttons only show on charts that use one of those.
  var toggleable = ch.explore || ch.chart.metric === 'units' || ch.chart.metric === 'perbuilding';
  document.getElementById('metric-toggle').style.display = toggleable ? '' : 'none';
  document.querySelectorAll('#metric-toggle button').forEach(function (b) { b.classList.toggle('on', b.dataset.metric === metric); });

  // Bar colors: the chapter's color, its one program's color, or neutral;
  // per-program colors when charting by program; chart.highlight mutes the rest.
  var progs = cs.programs || [];
  var color = ch.color || (progs.length === 1 ? COLORS[progs[0]] : INK.neutralBar);
  if (groupBy === 'prog') color = keys.map(function (k) { return COLORS[k] || INK.neutralBar; });
  // Neighborhood bars match their district's shade on the map.
  if (groupBy === 'ntaname20' && districtsOn) color = keys.map(function (k) { return districtColor(districtUnits[k] || 0); });
  // chart.highlight: one bar name or a list of them.
  var hi = !ch.explore && ch.chart.highlight ? [].concat(ch.chart.highlight) : [];
  if (hi.length) {
    var colorOf = color;
    color = keys.map(function (k, i) {
      if (hi.indexOf(k) < 0) return INK.mutedBar;
      return typeof colorOf === 'string' ? colorOf : colorOf[i];
    });
  }

  // Draw. Years run left to right; everything else is horizontal bars.
  // Neighborhood charts write the names on the bars (barNames), so there's
  // no label column and the bars get the full width.
  var onBars = groupBy === 'ntaname20';
  var short = config.shortNames || {};
  var labels = keys.map(function (k) {
    if (groupBy === 'prog') return LABELS[k] || k;
    return onBars ? short[k] || k : wrapLabel(short[k] || k);
  });
  var axis = groupBy === 'permityear' ? 'x' : 'y';
  var data = { labels: labels, datasets: [{ data: keys.map(function (k) { return totals[k]; }), backgroundColor: color, borderRadius: 3,
    namesOnBars: onBars }] };
  chartTip = function (c) {
    var k = keys[c.dataIndex], n = fmt.format(counts[k]) + (counts[k] === 1 ? ' Building' : ' Buildings');
    if (metric === 'units') return fmt.format(c.raw) + ' Units';
    if (metric === 'lotarea') return fmt.format(c.raw) + ' sq ft Median Lot (' + n + ')';
    return fmt.format(c.raw) + ' Units per Building (median of ' + n + ')';
  };
  // Highlighted bars: write each one's number next to it.
  data.datasets[0].valueLabels = keys.map(function (k, i) {
    return hi.indexOf(k) < 0 ? null : { index: i, text: fmt.format(totals[k]) + (metric === 'lotarea' ? ' sq ft' : '') };
  }).filter(Boolean);
  var pad = data.datasets[0].valueLabels.length ? (axis === 'y' ? { right: 60 } : { top: 18 }) : {};
  // Target line: stretch the value axis so the line and its label fit.
  var target = !ch.explore && ch.chart.target && metric === ch.chart.metric ? ch.chart.target : null;
  data.datasets[0].target = target;
  var valueMax = target ? target.value * 1.1 : undefined; // e.g. 70k line -> axis to 80k
  var valueKey = axis === 'y' ? 'x' : 'y';
  // chart.axisLabels: { x, y } titles along the axes (none if left out).
  var axisLabels = (!ch.explore && !metricOverride && ch.chart.axisLabels) || {};
  function axisTitle(text) { return { display: !!text, text: text || '', color: INK.axis, font: { size: 12 } }; }
  if (chart && chart.options.indexAxis !== axis) { chart.destroy(); chart = null; }
  if (chart) {
    chart.options.layout.padding = pad;
    chart.options.scales[valueKey].suggestedMax = valueMax;
    chart.options.scales[axis].ticks.display = !onBars;
    chart.options.scales.x.title = axisTitle(axisLabels.x);
    chart.options.scales.y.title = axisTitle(axisLabels.y);
    chart.data = data; chart.update(); return;
  }
  var valueAxis = { grid: { color: INK.grid }, beginAtZero: true, suggestedMax: valueMax,
    ticks: { callback: function (v) { return fmt.format(v); } } };
  var catAxis = { grid: { display: false }, ticks: { autoSkip: false, font: { size: 11 }, display: !onBars } };
  var scales = axis === 'y' ? { x: valueAxis, y: catAxis } : { x: catAxis, y: valueAxis };
  scales.x.title = axisTitle(axisLabels.x);
  scales.y.title = axisTitle(axisLabels.y);
  chart = new Chart(document.getElementById('chart'), {
    type: 'bar', data: data, plugins: [highlightLabel, targetLine, barNames],
    options: {
      indexAxis: axis, maintainAspectRatio: false, animation: { duration: 500 },
      layout: { padding: pad },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (c) { return chartTip(c); } } } },
      scales: scales
    }
  });
}


// ---------------------------------------------------------------------
// 8. Larger chart, bottom right (featureChart chapters): one bar per program
// featureChart = { title, note, programs, metric }
// metric: 'units' (sum) or 'average' (mean units per building)
// ---------------------------------------------------------------------

var featureChart = null;

// Writes each bar's value above it.
var barValueLabels = {
  id: 'barValueLabels',
  afterDatasetsDraw: function (ch) {
    var ctx = ch.ctx;
    ctx.save();
    ctx.fillStyle = INK.text;
    ctx.font = '600 13px ' + Chart.defaults.font.family;
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ch.getDatasetMeta(0).data.forEach(function (bar, j) {
      var v = ch.data.datasets[0].data[j];
      if (v != null) ctx.fillText(fmt.format(v), bar.x, bar.y - 4);
    });
    ctx.restore();
  }
};

function updateFeatureChart(fc) {
  var metric = fc.metric || 'units';
  var units = {}; // program -> list of units per building
  fc.programs.forEach(function (p) { units[p] = []; });
  allFeatures.forEach(function (f) { if (units[f.prog]) units[f.prog].push(f.classanet); });
  function value(list) {
    if (!list.length) return null;
    if (metric === 'average') return Math.round(sum(list) / list.length * 10) / 10;
    return sum(list);
  }
  var counts = fc.programs.map(function (p) { return units[p].length; });
  var data = {
    labels: fc.programs.map(function (p) { return LABELS[p]; }),
    datasets: [{
      borderRadius: 4, maxBarThickness: 90,
      backgroundColor: fc.programs.map(function (p) { return COLORS[p]; }),
      data: fc.programs.map(function (p) { return value(units[p]); })
    }]
  };
  document.getElementById('feature-title').textContent = fc.title || '';
  document.getElementById('feature-note').textContent = fc.note || '';
  if (featureChart) { featureChart.data = data; featureChart.update(); return; }
  featureChart = new Chart(document.getElementById('feature-canvas'), {
    type: 'bar', data: data, plugins: [barValueLabels],
    options: {
      maintainAspectRatio: false, animation: { duration: 600 },
      layout: { padding: { top: 22 } }, // room for the value labels
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: function (c) {
          var n = counts[c.dataIndex], bldgs = fmt.format(n) + (n === 1 ? ' Building' : ' Buildings');
          if (metric === 'average') return fmt.format(c.raw) + ' Units per Building (average of ' + bldgs + ')';
          return fmt.format(c.raw) + ' Units';
        } } }
      },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 13 } } },
        y: { grid: { color: INK.grid }, beginAtZero: true, ticks: { callback: function (v) { return fmt.format(v); } } }
      }
    }
  });
}


// ---------------------------------------------------------------------
// 9. Map points: one layer per chapter, cross-faded
// Changing a visible layer's filter makes the points "pop" while Mapbox
// rebuilds them. So each chapter gets its own pre-filtered layer and
// switching chapters just fades opacity. The explorer uses two layers that
// take turns: filter the hidden one, wait for it to rebuild, then fade.
// ---------------------------------------------------------------------

var POINT_OPACITY = 0.75;
var FADE_MS = 700;
var pointLayers = [];   // every point layer id
var activeLayer = null; // the one currently shown
var exploreSlots = ['pts-explore-a', 'pts-explore-b'], exploreSlot = 0, exploreFilterKey = null, exploreToken = 0;

function layerIdFor(ch) { return ch.explore ? exploreSlots[exploreSlot] : 'pts-' + ch.id; }

function addPointLayer(id, filter) {
  var fade = { duration: reduceMotion ? 0 : FADE_MS, delay: 0 };
  var size = ['sqrt', ['max', ['get', 'classanet'], 1]]; // dot size grows with units
  map.addLayer({
    id: id, type: 'circle', source: 'nc', filter: filter,
    paint: {
      'circle-color': ['get', 'color'], // set from COLORS when the data loads
      'circle-radius': ['interpolate', ['linear'], ['zoom'],
        9,  ['interpolate', ['linear'], size, 1, 1.4, 10, 4, 30, 9],
        14, ['interpolate', ['linear'], size, 1, 4, 10, 12, 30, 26]],
      'circle-opacity': 0, 'circle-opacity-transition': fade,
      'circle-stroke-opacity': 0, 'circle-stroke-opacity-transition': fade,
      'circle-stroke-color': INK.pointStroke, 'circle-stroke-width': 0.4
    }
  });
  pointLayers.push(id);
}

// Subway lines and stations, drawn under the building points. Lines use
// the MTA colors (by rt_symbol); stations show from zoom 12, names from 14.
var SUBWAY_COLORS = {
  '1': '#ee352e', '4': '#00933c', '7': '#b933ad', 'A': '#0039a6', 'SI': '#0039a6',
  'B': '#ff6319', 'G': '#6cbe45', 'J': '#996633', 'L': '#a7a9ac', 'N': '#fccc0a'
};
function addSubway() {
  if (!config.subwayRoutesUrl) return;
  map.addSource('subway-routes', { type: 'geojson', data: config.subwayRoutesUrl });
  var color = ['match', ['get', 'rt_symbol']];
  Object.keys(SUBWAY_COLORS).forEach(function (k) { color.push(k, SUBWAY_COLORS[k]); });
  color.push('#808183');
  map.addLayer({
    id: 'subway-lines', type: 'line', source: 'subway-routes',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': color, 'line-opacity': 0.75,
      'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.5, 10, 2, 12, 2.5, 15, 4],
      // Lines of two colors sharing a corridor are only ~18 m apart, so
      // zoomed out one would hide the other. Each shifts away from its
      // neighbor (side: 1 / -1 / 0, precomputed in the data) by about half
      // a line width, easing to 0 once the real gap shows (zoom 15).
      'line-offset': ['interpolate', ['linear'], ['zoom'],
        9, ['*', ['coalesce', ['get', 'side'], 0], 0.75],
        10, ['*', ['coalesce', ['get', 'side'], 0], 1],
        12, ['*', ['coalesce', ['get', 'side'], 0], 1.3],
        13, ['*', ['coalesce', ['get', 'side'], 0], 1.3],
        14, ['*', ['coalesce', ['get', 'side'], 0], 0.8],
        15, 0]
    }
  });
  if (!config.subwayStopsUrl) return;
  map.addSource('subway-stops', { type: 'geojson', data: config.subwayStopsUrl });
  map.addLayer({
    id: 'subway-stations', type: 'circle', source: 'subway-stops', minzoom: 12,
    paint: {
      'circle-color': '#ffffff', 'circle-stroke-color': '#111418', 'circle-stroke-width': 1,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 2, 15, 4],
      'circle-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0, 12.5, 1],
      'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0, 12.5, 1]
    }
  });
  map.addLayer({
    id: 'subway-station-labels', type: 'symbol', source: 'subway-stops', minzoom: 14,
    layout: {
      'text-field': ['get', 'name'], 'text-size': 12, 'text-offset': [0, 1.1], 'text-anchor': 'top',
      'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular']
    },
    paint: { 'text-color': '#c9d0d8', 'text-halo-color': '#111418', 'text-halo-width': 1.2 }
  });
}

// Neighborhoods (2020 NTAs), shaded by total new units (classanet) in each.
// Drawn under the subway and points; off unless a slide has
// districts: true or the reader ticks the box in the explorer.
// The NTA file and the buildings share the nta2020 code (e.g. BK0101).
// Dark-to-hot ramp: low production fades into the basemap, the highest
// glows orange and yellow.
var DISTRICT_STEPS = [            // [from this many units, color]
  [0, '#1e2238'], [250, '#4b2a6b'], [1000, '#a3307e'], [2500, '#f0604d'], [5000, '#fde28b']
];
var districtsOn = false;
var districtUnits = {}; // neighborhood name (ntaname20) -> total units, for bar colors
// The district color for a unit total (same steps as the map).
function districtColor(units) {
  var c = DISTRICT_STEPS[0][1];
  DISTRICT_STEPS.forEach(function (s) { if (units >= s[0]) c = s[1]; });
  return c;
}
function addDistricts(geoD) {
  var totals = {};
  allFeatures.forEach(function (p) {
    totals[p.nta2020] = (totals[p.nta2020] || 0) + p.classanet;
    districtUnits[p.ntaname20] = (districtUnits[p.ntaname20] || 0) + p.classanet;
  });
  if (!geoD) return;
  geoD.features.forEach(function (f) {
    var q = f.properties;
    // Residential NTAs (ntatype 0) are shaded even with no new units;
    // parks, airports and cemeteries are left unshaded.
    if (totals[q.nta2020] == null && q.ntatype !== '0') return;
    q.units = Math.round(totals[q.nta2020] || 0);
    q.name = q.ntaname;
  });
  var color = ['step', ['get', 'units'], DISTRICT_STEPS[0][1]];
  DISTRICT_STEPS.slice(1).forEach(function (s) { color.push(s[0], s[1]); });
  map.addSource('districts', { type: 'geojson', data: geoD });
  map.addLayer({
    id: 'districts-fill', type: 'fill', source: 'districts', layout: { visibility: 'none' },
    paint: { 'fill-color': ['case', ['has', 'units'], color, 'rgba(0,0,0,0)'], 'fill-opacity': 1 }
  });
  map.addLayer({
    id: 'districts-line', type: 'line', source: 'districts', layout: { visibility: 'none' },
    paint: { 'line-color': '#0b0e12', 'line-width': 0.8, 'line-opacity': 0.8 }
  });
}
function setDistricts(on) {
  districtsOn = on;
  var box = document.getElementById('districts-on');
  if (box) box.checked = on;
  document.getElementById('legend').classList.toggle('districts-shown', on);
  if (!map.getLayer('districts-fill')) return;
  ['districts-fill', 'districts-line'].forEach(function (id) {
    map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  });
}

// Zoning, from MapPLUTO 26v3 (each lot's ZoneDist1; parks and cemeteries
// left out). Each feature has bucket: one of the keys below.
// Drawn under the subway and points. A slide shows it with
// zoning: 'low' (the low-density buckets), 'high' (medium and high) or
// true (all five); readers can also switch all of it on in the explorer.
var ZONING_BUCKETS = [
  { key: 'single', group: 'low',  color: '#5aa8f0', label: 'Single-family', zones: 'R1, R2' },
  { key: 'two',    group: 'low',  color: '#2f74e0', label: 'Two-family', zones: 'R3-1, R3X, R3A, R4A, R4B, R5A, C3A' },
  { key: 'lowmf',  group: 'low',  color: '#2346b8', label: 'Low-density multifamily', zones: 'R3-2, R4, R4-1, R5, R5B, R5D, C3, C4-1' },
  { key: 'medium', group: 'high', color: '#d9609f', label: 'Medium-density multifamily', zones: 'R6, R7, R8' },
  { key: 'high',   group: 'high', color: '#8f1d5c', label: 'High-density multifamily', zones: 'R9, R10 and up' }
];
var zoningOn = false; // false, 'low', 'high' or 'all'
function zoningBucket(key) {
  return ZONING_BUCKETS.filter(function (b) { return b.key === key; })[0];
}
// Two layers, low and high, always loaded (so they're ready before their
// slide) and faded in and out with their opacity.
var ZONING_OPACITY = 0.9, ZONING_FADE_MS = 700;
function addZoning() {
  if (!config.zoningUrl) return;
  map.addSource('zoning', { type: 'geojson', data: config.zoningUrl });
  var color = ['match', ['get', 'bucket']];
  ZONING_BUCKETS.forEach(function (b) { color.push(b.key, b.color); });
  color.push('rgba(0,0,0,0)');
  ['low', 'high'].forEach(function (g) {
    var keys = ZONING_BUCKETS.filter(function (b) { return b.group === g; }).map(function (b) { return b.key; });
    map.addLayer({
      id: 'zoning-' + g, type: 'fill', source: 'zoning',
      filter: ['in', ['get', 'bucket'], ['literal', keys]],
      paint: { 'fill-color': color, 'fill-opacity': 0,
        'fill-opacity-transition': { duration: ZONING_FADE_MS, delay: 0 } }
    });
  });
}
function zoningGroupOn(g) { return zoningOn === 'all' || zoningOn === g; }
function setZoning(mode) {
  if (mode === true) mode = 'all';
  zoningOn = mode || false;
  var box = document.getElementById('zoning-on');
  if (box) box.checked = !!zoningOn;
  document.getElementById('legend').classList.toggle('zoning-shown', !!zoningOn);
  var keys = ZONING_BUCKETS.filter(function (b) { return zoningOn === 'all' || b.group === zoningOn; })
    .map(function (b) { return b.key; });
  // Legend: only the buckets this slide shows.
  document.querySelectorAll('#legend .zoning-legend [data-bucket]').forEach(function (el) {
    el.style.display = keys.indexOf(el.getAttribute('data-bucket')) >= 0 ? '' : 'none';
  });
  ['low', 'high'].forEach(function (g) {
    if (map.getLayer('zoning-' + g)) map.setPaintProperty('zoning-' + g, 'fill-opacity', zoningGroupOn(g) ? ZONING_OPACITY : 0);
  });
}

// Ring around a chapter's focus building (chapter.focus = its address).
function addFocusRing() {
  map.addLayer({
    id: 'focus-ring', type: 'circle', source: 'nc', filter: ['==', ['get', 'address'], ''],
    paint: {
      'circle-radius': 22, 'circle-color': 'rgba(0,0,0,0)',
      'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5,
      'circle-stroke-opacity': 0,
      'circle-stroke-opacity-transition': { duration: reduceMotion ? 0 : FADE_MS, delay: 0 }
    }
  });
}

function fadeTo(id) {
  if (activeLayer === id) return;
  pointLayers.forEach(function (l) {
    var v = l === id ? POINT_OPACITY : 0;
    map.setPaintProperty(l, 'circle-opacity', v);
    map.setPaintProperty(l, 'circle-stroke-opacity', v);
  });
  activeLayer = id;
}
// Wait until the points have been rebuilt after a filter change (max 600ms).
function whenRebuilt(cb) {
  var start = performance.now(), frames = 0;
  (function check() {
    frames++;
    if ((frames > 2 && map.isSourceLoaded('nc')) || performance.now() - start > 600) return cb();
    requestAnimationFrame(check);
  })();
}
function applyFilter(ch, s) {
  if (ch.dots === false || ch.takeover || onHero()) return fadeTo(null); // no building dots on this slide / the title screen
  if (!ch.explore) return fadeTo(layerIdFor(ch));
  var key = JSON.stringify(toMapboxFilter(s));
  if (key === exploreFilterKey) return fadeTo(exploreSlots[exploreSlot]);
  exploreFilterKey = key;
  exploreSlot = 1 - exploreSlot;
  var id = exploreSlots[exploreSlot], token = ++exploreToken;
  map.setFilter(id, toMapboxFilter(s));
  whenRebuilt(function () { if (token === exploreToken && current === ch) fadeTo(id); });
}


// ---------------------------------------------------------------------
// 10. Switching chapters
// ---------------------------------------------------------------------

// The chart panels for a chapter. centerChart slides: the chart panel moves
// to the middle, headed by the slide title (style.css, body.chart-center).
var chartSwapTimer = null, CHART_SWAP_MS = 300; // match body.chart-swap in style.css
function drawCharts(ch, s) {
  document.body.classList.toggle('feature-on', !!ch.featureChart);
  document.body.classList.toggle('chart-center', !!ch.centerChart);
  document.getElementById('chart-heading').textContent = ch.centerChart ? ch.title : '';
  document.getElementById('chart-intro').innerHTML = ch.centerChart ? (ch.description || '') : '';
  document.body.classList.toggle('no-chart', !ch.featureChart && !ch.chart && !ch.explore);
  if (ch.featureChart) updateFeatureChart(ch.featureChart);
  else if (ch.chart || ch.explore) updateChart(ch, s);
}

// Draw a chapter: points, focus ring, legend, chart; optionally fly there.
function render(ch, moveCamera) {
  var s = filterSpec(ch);
  if (ch.focus) map.setFilter('focus-ring', ['==', ['get', 'address'], ch.focus]);
  map.setPaintProperty('focus-ring', 'circle-stroke-opacity', ch.focus ? 0.9 : 0);
  applyFilter(ch, s);
  updateLegend(s);
  // Moving between a centered chart and the corner one: fade the panel out,
  // move and redraw it while it's hidden, then fade it back in (no jump).
  var body = document.body;
  clearTimeout(chartSwapTimer);
  if (body.classList.contains('chart-center') !== !!ch.centerChart && !onHero()) {
    body.classList.add('chart-swap');
    chartSwapTimer = setTimeout(function () {
      if (current !== ch) return;
      drawCharts(ch, s);
      chartSwapTimer = setTimeout(function () { body.classList.remove('chart-swap'); }, 80);
    }, CHART_SWAP_MS);
  } else {
    body.classList.remove('chart-swap');
    drawCharts(ch, s);
  }
  if (moveCamera) {
    var loc = Object.assign({}, ch.location);
    // Phones: the open map area is small, so zoom out a little to fit the
    // same view (e.g. the whole city).
    if (isPhone() && ch.location) loc.zoom = ch.location.zoom - 0.8;
    map.flyTo(Object.assign({ duration: 2200, essential: true }, loc, focusCamera(ch)));
  }
}

// Focus slides: put the building halfway between the right edge of the
// text box and the left edge of the chart panel (whether or not the slide
// shows a chart). Other slides use their config location as is.
// The top padding always keeps the camera clear of the header.
var focusPoints = {}; // address -> [lng, lat], filled when the data loads
function focusCamera(ch) {
  var none = { padding: { top: headerHeight(), bottom: sheetHeight(), left: 0, right: 0 } };
  if (isPhone()) {
    // Phones: center the focus building in the open area above the sheet.
    if (ch.focus && focusPoints[ch.focus]) none.center = focusPoints[ch.focus];
    return none;
  }
  if (!ch.focus) return none;
  var box = document.getElementById(ch.id).getBoundingClientRect();
  var left = Math.max(0, box.right);
  var right = 396; // chart panel: 380px wide + 16px from the screen edge
  if (left + right > window.innerWidth - 200) return none; // too little room left
  var cam = { padding: { top: headerHeight(), bottom: 0, left: left, right: right } };
  if (focusPoints[ch.focus]) cam.center = focusPoints[ch.focus];
  return cam;
}

function activate(ch) {
  if (current === ch) return;
  if (skipTarget && ch !== skipTarget) return; // passing through during a skip
  skipTarget = null;
  current = ch;
  metricOverride = null;
  document.querySelectorAll('.step').forEach(function (el) { el.classList.toggle('active', el.id === ch.id); });
  // Corner button: "Start over" on the explorer, "Skip to explorer" elsewhere.
  var corner = document.getElementById('skip-explore');
  if (corner) corner.textContent = ch.explore ? 'Start over ↑' : 'Skip to explorer ↓';
  // Phones: the map only takes touches on the explorer (see style.css).
  document.body.classList.toggle('map-live', !!ch.explore);  setZoomLock(true);
  setDistricts(!!ch.districts); // each slide starts with its own setting
  // Slides without building dots: the legend leaves out Housing Program.
  document.getElementById('legend').classList.toggle('no-dots', ch.dots === false);
  document.body.classList.toggle('no-legend', ch.legend === false || !!ch.takeover);
  // Takeover slides: the map is darkened behind a centered box (style.css).
  document.body.classList.toggle('takeover', !!ch.takeover);
  render(ch, true);
  setZoning(ch.zoning || false);
}


// ---------------------------------------------------------------------
// 11. Popups and click-to-zoom
// ---------------------------------------------------------------------

// Scroll-wheel zoom stays off so reaching the end of the story doesn't
// suddenly start zooming the map. In the explorer a hint asks the reader
// to click the map first; that click turns scroll zoom on.
var zoomHint = document.createElement('div');
zoomHint.id = 'zoom-hint';
zoomHint.textContent = 'Click the map to zoom with scroll';
document.body.appendChild(zoomHint);
function setZoomLock(locked) {
  map.scrollZoom[locked ? 'disable' : 'enable']();
  zoomHint.classList.toggle('show', locked && !!current && !!current.explore);
}

function popup(lngLat, html) {
  new mapboxgl.Popup({ closeButton: true, maxWidth: '260px' }).setLngLat(lngLat).setHTML(html).addTo(map);
}
// Click a point: address, tax incentive, units, permit year.
function addPopups() {
  map.on('click', function (e) {
    if (current && current.explore) setZoomLock(false);
    var hit = activeLayer && map.queryRenderedFeatures(e.point, { layers: [activeLayer] })[0];
    if (!hit) return districtPopup(e);
    var p = hit.properties;
    var program = p.prog === 'Other' ? p.afford_program : LABELS[p.prog];
    popup(hit.geometry.coordinates, '<b>' + (p.address || '') + '</b><br>' +
      '<span style="color:' + COLORS[p.prog] + '">●</span> ' + program + '<br>' +
      fmt.format(p.classanet) + (p.classanet === 1 ? ' unit' : ' units') + '<br>' +
      'Permitted in ' + groupKey(p, 'permityear'));
  });
  map.on('mousemove', function (e) {
    var hit = activeLayer && map.queryRenderedFeatures(e.point, { layers: [activeLayer] }).length;
    map.getCanvas().style.cursor = hit ? 'pointer' : '';
  });
}
// Click a shaded district (not on a point): its name and total new units.
function districtPopup(e) {
  if (zoningOn && !districtsOn) {
    var shown = ['low', 'high'].filter(zoningGroupOn).map(function (g) { return 'zoning-' + g; })
      .filter(function (id) { return map.getLayer(id); });
    var z = shown.length && map.queryRenderedFeatures(e.point, { layers: shown })[0];
    var zb = z && ZONING_BUCKETS.find(function (b) { return b.key === z.properties.bucket; });
    if (zb) popup(e.lngLat, '<b>' + zb.label + '</b><br>' + zb.zones);
    return;
  }
  if (!districtsOn) return;
  var d = map.queryRenderedFeatures(e.point, { layers: ['districts-fill'] })[0];
  if (d && d.properties.units != null) {
    popup(e.lngLat, '<b>' + d.properties.name + '</b><br>' + fmt.format(d.properties.units) + ' new units');
  }
}


// ---------------------------------------------------------------------
// 12. Startup: load data, add layers, watch scrolling
// ---------------------------------------------------------------------

Chart.defaults.color = INK.axis;
Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;

buildStory();
wireHeader();
wireCompare();
wireOverlay();
buildLegend();
if (config.chapters.some(function (c) { return c.explore; })) addChartBy();
// Heading and text for centerChart slides (empty and hidden otherwise):
// the slide's title above the chart, its description below it.
(function () {
  var panel = document.getElementById('chart-panel');
  var h = document.createElement('h2');
  h.id = 'chart-heading';
  panel.insertBefore(h, panel.firstChild);
  var p = document.createElement('p');
  p.id = 'chart-intro';
  panel.appendChild(p);
})();
wireExplore();

// Phones: a "Chart" button shows or hides the chart (hidden by default so
// it doesn't cover the map). Hidden on desktop by style.css.
var chartBtn = document.createElement('button');
chartBtn.id = 'chart-btn';
chartBtn.type = 'button';
chartBtn.textContent = 'Show chart';
chartBtn.setAttribute('aria-pressed', 'false');
chartBtn.addEventListener('click', function () {
  var open = document.body.classList.toggle('chart-open');
  chartBtn.textContent = open ? 'Hide chart' : 'Show chart';
  chartBtn.setAttribute('aria-pressed', String(open));
});
document.body.appendChild(chartBtn);
// While the title screen is showing: hide the chart button and the
// building dots (they fade in as the first slide scrolls up).
function onHero() { return document.body.classList.contains('on-hero'); }
function updateOnHero() {
  var hero = document.getElementById('hero');
  var was = onHero();
  document.body.classList.toggle('on-hero', !!hero && hero.getBoundingClientRect().bottom > window.innerHeight * 0.5);
  if (onHero() !== was && current) applyFilter(current, filterSpec(current));
}
window.addEventListener('scroll', function () { requestAnimationFrame(updateOnHero); }, { passive: true });
updateOnHero();

// Progress line along the bottom of the screen: fills left to right from
// the title screen (empty) to the explorer (full).
var progress = document.createElement('div');
progress.id = 'progress';
progress.setAttribute('aria-hidden', 'true');
progress.innerHTML = '<div class="progress-fill"></div>';
document.body.appendChild(progress);
var progressFill = progress.firstChild;
function updateProgress() {
  var max = document.documentElement.scrollHeight - window.innerHeight;
  var p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
  progressFill.style.transform = 'scaleX(' + p + ')';
}
window.addEventListener('scroll', function () { requestAnimationFrame(updateProgress); }, { passive: true });
window.addEventListener('resize', updateProgress);
window.addEventListener('load', updateProgress); // page height settles once photos load
updateProgress();

// Phones: long text boxes scroll inside themselves (style.css). Fade the
// bottom edge while there's more text below, so readers know to keep going.
function updateMoreBelow(el) {
  el.classList.toggle('more-below', el.scrollHeight - el.clientHeight - el.scrollTop > 4);
}
document.querySelectorAll('.step').forEach(function (el) {
  el.addEventListener('scroll', function () { updateMoreBelow(el); }, { passive: true });
  updateMoreBelow(el);
});
window.addEventListener('resize', function () {
  document.querySelectorAll('.step').forEach(updateMoreBelow);
});
window.addEventListener('load', function () {
  document.querySelectorAll('.step').forEach(updateMoreBelow); // after photos load
});

document.querySelectorAll('#metric-toggle button').forEach(function (b) {
  b.addEventListener('click', function () { metricOverride = b.dataset.metric; if (current) render(current, false); });
});

var dataReady = fetch(config.dataUrl).then(function (r) {
  if (!r.ok) throw new Error('Could not load ' + config.dataUrl + ' (' + r.status + ')');
  return r.json();
});
var mapReady = new Promise(function (res) { map.on('load', res); });
// Community districts are optional: if the file is missing, skip the layer.
var districtsReady = config.districtsUrl ? fetch(config.districtsUrl)
  .then(function (r) { return r.ok ? r.json() : null; })
  .catch(function () { return null; }) : Promise.resolve(null);

Promise.all([dataReady, mapReady, districtsReady]).then(function (out) {
  var geo = out[0];

  // Add helper fields to each building: program group, units as a number,
  // permit year as a number, and size group.
  geo.features.forEach(function (f) {
    var p = f.properties;
    p.prog = programGroup(p.afford_program);
    p.color = COLORS[p.prog]; // dot color, straight from COLORS
    if (f.geometry) focusPoints[p.address] = f.geometry.coordinates; // for focus slides
    p.classanet = +p.classanet || 0;
    p.year = parseInt(p.permityear, 10) || null;
    var sg = SIZE_GROUPS.find(function (g) { return p.classanet >= g.min && (g.max == null || p.classanet <= g.max); });
    p.size_group = sg ? sg.label : null; // null for 0-unit buildings
  });
  allFeatures = geo.features.map(function (f) { return f.properties; });

  // Permit year slider spans the years in the data (every other year labeled).
  var yrs = allFeatures.map(function (p) { return p.year; }).filter(Boolean);
  YEARS.min = Math.min.apply(null, yrs); YEARS.max = Math.max.apply(null, yrs);
  exploreState.yearLo = YEARS.min; exploreState.yearHi = YEARS.max;
  if (document.getElementById('year-range')) {
    var yearTicks = [];
    for (var y = YEARS.min; y <= YEARS.max; y++) {
      yearTicks.push({ value: y, label: (y - YEARS.min) % 2 === 0 || y === YEARS.max ? String(y) : '' });
    }
    wireRange('year-range', {
      min: YEARS.min, max: YEARS.max, lo: YEARS.min, hi: YEARS.max, ticks: yearTicks,
      format: function (lo, hi) { return lo === hi ? String(lo) : lo + '–' + hi; },
      onChange: function (lo, hi) { exploreState.yearLo = lo; exploreState.yearHi = hi; refreshExplore(120); }
    });
  }

  // Map layers, bottom to top: neighborhoods, zoning, subway, one point
  // layer per story chapter, two for the explorer, and the focus ring.
  addDistricts(out[2]);
  addZoning();
  addSubway();
  map.addSource('nc', { type: 'geojson', data: geo });
  config.chapters.forEach(function (ch) {
    if (!ch.explore) addPointLayer(layerIdFor(ch), toMapboxFilter(ch.filter || {}));
  });
  var exploreCh = config.chapters.find(function (c) { return c.explore; });
  if (exploreCh) {
    var f0 = toMapboxFilter(filterSpec(exploreCh));
    exploreFilterKey = JSON.stringify(f0);
    exploreSlots.forEach(function (id) { addPointLayer(id, f0); });
  }
  addFocusRing();
  addPopups();

  // A chapter starts when its box crosses the middle of the screen
  // (phones: a line 85% down, as soon as the box scrolls into view).
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) activate(config.chapters.find(function (c) { return c.id === e.target.id; }));
    });
  }, { rootMargin: isPhone() ? '-85% 0px -15% 0px' : '-50% 0px -50% 0px' });
  document.querySelectorAll('.step').forEach(function (el) { observer.observe(el); });
  activate(config.chapters[0]);
}).catch(function (err) {
  console.error(err);
  document.getElementById('chart-stats').textContent = 'Error: ' + err.message +
    '. If you opened index.html by double-clicking, run a local server instead (see README).';
});
