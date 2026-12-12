/* =====================================================================
   Where Dreams Are Sewn — application logic
   Every piece of content (concepts, palette, measurements, projects,
   pattern pieces, formulas) lives in data.json. This file only reads it.
   ===================================================================== */

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* localStorage can be unavailable (private mode, sandboxed previews), so wrap it. */
const store = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  }
};

function download(filename, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

let DATA = null;

init();

async function init() {
  try {
    const res = await fetch('data.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const text = await res.text();
    try {
      DATA = JSON.parse(text);
    } catch (parseErr) {
      /* Show roughly where the JSON is broken (usually a missing or extra comma). */
      const pos = +(String(parseErr.message).match(/position (\d+)/) || [])[1];
      const line = Number.isFinite(pos) ? text.slice(0, pos).split('\n').length : null;
      throw new Error('data.json has a format error' + (line ? ' near line ' + line : '') + ': ' + parseErr.message);
    }
  } catch (err) {
    console.error(err);
    const msg = String(err.message || err).startsWith('data.json has')
      ? esc(err.message)
      : 'Could not load <code>data.json</code>. Open this folder with a local server (for example VS Code Live Server). Browsers block JSON loading from file://.';
    document.body.insertAdjacentHTML('afterbegin', '<div class="load-error">' + msg + '</div>');
    return;
  }
  initNav();
  initHome();
  initDesign();
  initPattern();
  initPortfolio();
}

/* =====================================================================
   NAVIGATION
   ===================================================================== */
function initNav() {
  /* Section bar: [small index, page title] for each page. */
  const labels = {
    home: ['Prologue', 'Your Dreams Begin Here'],
    pattern: ['Chapter 01 · Pattern Making', 'Shape the Blueprint'],
    design: ['Chapter 02 · Fashion Design', 'See Yourself in the Dream'],
    portfolio: ['Chapter 03 · Portfolio', 'The Dream Lives On']
  };
  const goTo = tab => {
    window.scrollTo({ top: 0 });
    if ($('#crumbIndex')) $('#crumbIndex').textContent = labels[tab][0];
    $$('.nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    Object.keys(labels).forEach(name => $('#' + name + 'Page').classList.toggle('hidden', name !== tab));
    $('#crumbLabel').textContent = labels[tab][1];
  };
  $$('.nav button').forEach(b => (b.onclick = () => goTo(b.dataset.tab)));
  $$('.home-card').forEach(c => (c.onclick = () => goTo(c.dataset.homeTab)));
  $('#resetBtn').onclick = () => location.reload();
  $('#exportBtn').onclick = () => window.print();
}

/* =====================================================================
   FASHION DESIGN
   ===================================================================== */
function initDesign() {
  const D = DATA.design;
  const cats = D.categories;
  const [, , W, H] = D.canvas.crop;
  const canvas = $('#lookCanvas');
  canvas.width = W;
  canvas.height = H;

  /* Current look. Saved looks are reused only if every element still exists. */
  const valid = s => s && cats.every(c => s[c.id] === '' ? c.optional : c.items.some(i => i.id === s[c.id]))
    && D.materials.some(m => m.id === s.material) && D.colors.some(c => c.id === s.color);
  const saved = store.get('maison-forme-look', null);
  const state = valid(saved) ? { ...saved } : { ...D.defaults };
  let showModel = true;

  const itemOf = catId => cats.find(c => c.id === catId).items.find(i => i.id === state[catId]) || null;
  const material = () => D.materials.find(m => m.id === state.material);
  const color = () => D.colors.find(c => c.id === state.color);

  /* ---------- Right-side pickers ---------- */
  $('#designControls').innerHTML = cats.map(c => `
    <div class="control-group">
      <div class="control-label"><div>${esc(c.en || c.label)} <small class="control-note">${esc(c.en ? c.label : '')}${c.note ? ' · ' + esc(c.note) : ''}</small></div>
        <span data-value-for="${c.id}"></span></div>
      <div class="element-grid" data-cat="${c.id}">
        ${c.items.map(i => `
          <button class="element-card" data-id="${i.id}" title="${esc(i.name)}">
            <img src="${i.files}-thumb.png" alt="" loading="lazy">
            <span>${esc(i.name)}</span>
          </button>`).join('')}
        ${c.optional ? `<button class="element-card none" data-id=""><i>∅</i><span>${esc(c.noneLabel || 'None')}</span></button>` : ''}
      </div>
    </div>`).join('');

  $('#materialChips').innerHTML = D.materials.map(m =>
    `<button class="chip" data-material="${m.id}">${esc(m.name)} <small>${esc(m.en || '')}</small></button>`).join('');
  $('#colorList').innerHTML = D.colors.map(c =>
    `<button class="color-option" data-color="${c.id}"><i style="background:${c.hex}"></i>${esc(c.name)}</button>`).join('');

  $('#presetGrid').innerHTML = D.presets.map((p, i) => {
    const col = D.colors.find(c => c.id === p.look.color);
    return `<article class="concept-card" data-preset="${p.id}" style="--card-color:${col ? col.hex : '#b8dce5'}">
      <span class="index">${String(i + 1).padStart(2, '0')}</span>
      <div class="mini-shape"></div>
      <div class="eyebrow">Preset look</div>
      <h4>${esc(p.name)}</h4>
      <p>${esc(p.blurb || '')}</p>
    </article>`;
  }).join('');

  function syncControls() {
    cats.forEach(c => {
      $$(`.element-grid[data-cat="${c.id}"] .element-card`).forEach(b => b.classList.toggle('active', b.dataset.id === (state[c.id] || '')));
      const it = itemOf(c.id);
      $(`[data-value-for="${c.id}"]`).textContent = it ? it.name : (c.noneLabel || 'None');
    });
    $$('#materialChips .chip').forEach(b => b.classList.toggle('active', b.dataset.material === state.material));
    $$('#colorList .color-option').forEach(b => b.classList.toggle('active', b.dataset.color === state.color));
    $('#materialValue').textContent = material().name;
    $('#colorValue').textContent = color().name;
    requestAnimationFrame(revealActive);
    const preset = D.presets.find(p => Object.keys(p.look).every(k => (p.look[k] || '') === (state[k] || '')));
    $$('#presetGrid .concept-card').forEach(c => c.classList.toggle('selected', !!preset && c.dataset.preset === preset.id));
    return preset;
  }

  const changed = () => {
    $('#savedState').textContent = 'Unsaved';
    renderLook();
  };
  /* ---------- Horizontal scrolling rows ----------
     Each row scrolls left/right like a small window. Over a row, the normal
     mouse wheel moves it sideways; at either end the page scrolls again. */
  $$('#designControls .element-grid').forEach(grid => {
    grid.addEventListener('wheel', e => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;   // trackpad sideways swipe: browser handles it
      const max = grid.scrollWidth - grid.clientWidth;
      if (max <= 0) return;
      const atEnd = (e.deltaY < 0 && grid.scrollLeft <= 0) || (e.deltaY > 0 && grid.scrollLeft >= max - 1);
      if (atEnd) return;
      e.preventDefault();
      grid.scrollLeft += e.deltaY;
    }, { passive: false });
  });
  /* Bring each row's selected card into view (after presets or Random). */
  const revealActive = () => $$('#designControls .element-card.active').forEach(card => {
    const grid = card.parentElement;
    const left = card.offsetLeft - grid.offsetLeft, right = left + card.offsetWidth;
    if (left < grid.scrollLeft || right > grid.scrollLeft + grid.clientWidth) {
      grid.scrollTo({ left: left - (grid.clientWidth - card.offsetWidth) / 2, behavior: 'smooth' });
    }
  });

  $('#designControls').addEventListener('click', e => {
    const b = e.target.closest('.element-card');
    if (!b) return;
    state[b.closest('.element-grid').dataset.cat] = b.dataset.id;
    changed();
  });
  $('#materialChips').addEventListener('click', e => {
    const b = e.target.closest('[data-material]');
    if (b) { state.material = b.dataset.material; changed(); }
  });
  $('#colorList').addEventListener('click', e => {
    const b = e.target.closest('[data-color]');
    if (b) { state.color = b.dataset.color; changed(); }
  });
  $('#presetGrid').addEventListener('click', e => {
    const card = e.target.closest('[data-preset]');
    if (!card) return;
    Object.assign(state, D.presets.find(p => p.id === card.dataset.preset).look);
    changed();
  });
  $$('.view-toggle button').forEach(btn => (btn.onclick = () => {
    $$('.view-toggle button').forEach(b => b.classList.toggle('active', b === btn));
    showModel = btn.dataset.view === 'model';
    renderLook();
  }));

  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  $('#randomBtn').onclick = () => {
    cats.forEach(c => {
      const ids = c.items.map(i => i.id);
      state[c.id] = c.optional && Math.random() < 0.2 ? '' : pick(ids);
    });
    state.material = pick(D.materials).id;
    state.color = pick(D.colors).id;
    changed();
  };
  $('#saveBtn').onclick = () => {
    $('#savedState').textContent = store.set('maison-forme-look', state) ? 'Saved locally' : 'Storage unavailable';
  };
  $('#downloadLook').onclick = () => {
    const out = document.createElement('canvas');
    out.width = W; out.height = H;
    const o = out.getContext('2d');
    o.fillStyle = '#ffffff';
    o.fillRect(0, 0, W, H);
    o.drawImage(canvas, 0, 0);
    out.toBlob(b => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = `look-${cats.map(c => state[c.id] || 'none').join('-')}-${state.material}-${state.color}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, 'image/png');
  };

  /* ---------- Draw the look (uses drawLook below) ---------- */
  async function renderLook() {
    const preset = syncControls();
    const mat = material(), col = color();
    const done = await drawLook(canvas, state, { showModel });
    if (done === false) return;                 // a newer choice arrived while loading
    const parts = cats.map(c => itemOf(c.id)?.name).filter(Boolean);
    $('#canvasTag').textContent = `${mat.en || mat.name} · ${col.name}`;
    $('#lookTitle').textContent = preset ? preset.name : 'Custom look';
    $('#lookSubtitle').textContent = preset ? preset.en : `${col.name}${mat.name} · ${parts.length} elements`;
    $('#descTitle').textContent = `${col.name} · ${mat.name}`;
    $('#description').textContent = parts.join('、') + '。';
    $('#canvasCard').style.background = `linear-gradient(160deg,#ffffff 0%,#f3f7f9 58%,${col.hex}38 100%)`;
  }

  renderLook();
}

/* =====================================================================
   LOOK RENDERER
   Draws a look (collar / sleeve / skirt / detail + material + colour) on
   any canvas. Used by the Fashion Design page and by the Home page.
   ===================================================================== */
const lookImages = new Map();
function loadImg(src) {
  if (!lookImages.has(src)) {
    lookImages.set(src, new Promise(resolve => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => { console.warn('Missing image:', src); resolve(null); };
      im.src = src;
    }));
  }
  return lookImages.get(src);
}
let lookTiles = null;
function getTiles() {
  if (lookTiles) return lookTiles;
  const tile = (size, draw) => { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size); return c; };
  lookTiles = {
    noise: tile(96, (g, s) => {
      const d = g.createImageData(s, s);
      for (let i = 0; i < d.data.length; i += 4) {
        const v = Math.random() < 0.5 ? 0 : 255;
        d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
        d.data[i + 3] = Math.random() * 22;
      }
      g.putImageData(d, 0, 0);
    }),
    mesh: tile(6, (g, s) => {
      g.strokeStyle = 'rgba(255,255,255,.45)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, 0.5); g.lineTo(s, 0.5); g.moveTo(0.5, 0); g.lineTo(0.5, s); g.stroke();
    })
  };
  return lookTiles;
}

function applyMaterial(g, effect, W, H) {
  const T = getTiles();
  g.save();
  g.globalCompositeOperation = 'source-atop';
  if (effect === 'satin') {
    /* Diagonal light sweep plus soft vertical folds = satin sheen. */
    const sweep = g.createLinearGradient(0, 0, W, H * 0.6);
    [[0, 'rgba(255,255,255,0)'], [0.16, 'rgba(255,255,255,.34)'], [0.24, 'rgba(255,255,255,0)'],
     [0.42, 'rgba(0,0,0,.16)'], [0.52, 'rgba(255,255,255,.28)'], [0.6, 'rgba(255,255,255,0)'],
     [0.78, 'rgba(0,0,0,.14)'], [0.9, 'rgba(255,255,255,.2)'], [1, 'rgba(255,255,255,0)']]
      .forEach(([o, c]) => sweep.addColorStop(o, c));
    g.fillStyle = sweep;
    g.fillRect(0, 0, W, H);
    const folds = g.createLinearGradient(0, 0, W, 0);
    for (let i = 0; i <= 14; i++) folds.addColorStop(i / 14, i % 2 ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.07)');
    g.fillStyle = folds;
    g.fillRect(0, 0, W, H);
  } else if (effect === 'tulle') {
    /* Light, sheer and slightly hazy; the layer is also drawn see-through. */
    g.fillStyle = 'rgba(255,255,255,.18)';
    g.fillRect(0, 0, W, H);
    g.fillStyle = g.createPattern(T.mesh, 'repeat');
    g.globalAlpha = 0.35;
    g.fillRect(0, 0, W, H);
  } else if (effect === 'matte') {
    /* Flat colour with a fine grain and no shine. */
    g.fillStyle = g.createPattern(T.noise, 'repeat');
    g.fillRect(0, 0, W, H);
    const shade = g.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,.08)');
    g.fillStyle = shade;
    g.fillRect(0, 0, W, H);
  }
  g.restore();
}

/* Draw one look. Returns false if a newer drawing on the same canvas started meanwhile. */
async function drawLook(canvas, look, { showModel = true, crop } = {}) {
  const D = DATA.design;
  const [cropX, cropY, W, H] = crop || D.canvas.crop;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const token = canvas._lookToken = (canvas._lookToken || 0) + 1;

  const itemOf = catId => D.categories.find(c => c.id === catId)?.items.find(i => i.id === look[catId]) || null;
  const mat = D.materials.find(m => m.id === look.material) || D.materials[0];
  const col = D.colors.find(c => c.id === look.color) || D.colors[0];
  const layers = D.drawOrder.map(itemOf).filter(Boolean);
  const files = [D.model];
  layers.forEach(it => {
    files.push(it.files + '-lines.png');
    if (it.fill !== false) files.push(it.files + '-mask.png');
    if (it.shaded) files.push(it.files + '-shade.png');
  });
  const loaded = Object.fromEntries(await Promise.all(files.map(async f => [f, await loadImg(f)])));
  if (token !== canvas._lookToken) return false;

  if (!canvas._scratch || canvas._scratch.width !== W || canvas._scratch.height !== H) {
    canvas._scratch = document.createElement('canvas');
    canvas._scratch.width = W;
    canvas._scratch.height = H;
  }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  if (showModel && loaded[D.model]) ctx.drawImage(loaded[D.model], -cropX, -cropY);
  for (const it of layers) {
    const mask = loaded[it.files + '-mask.png'];
    if (it.fill !== false && mask) {
      const g = canvas._scratch.getContext('2d');
      const shade = loaded[it.files + '-shade.png'];
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      g.clearRect(0, 0, W, H);
      g.drawImage(mask, -cropX, -cropY);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = col.hex;
      g.fillRect(0, 0, W, H);
      if (shade) {
        g.globalCompositeOperation = 'multiply';
        g.globalAlpha = Math.max(0, Math.min(1, (col.shade ?? 1) * (it.shadeStrength ?? 1)));
        g.drawImage(shade, -cropX, -cropY);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'destination-in';
        g.drawImage(mask, -cropX, -cropY);
      }
      g.globalCompositeOperation = 'source-over';
      applyMaterial(g, mat.effect, W, H);
      ctx.globalAlpha = mat.effect === 'tulle' ? (mat.opacity ?? 0.58) : 1;
      ctx.drawImage(canvas._scratch, 0, 0);
      ctx.globalAlpha = 1;
    }
    const lines = loaded[it.files + '-lines.png'];
    if (lines) ctx.drawImage(lines, -cropX, -cropY);
  }
  return true;
}

/* =====================================================================
   HOME PAGE LOOKS
   The two dressed models on the Home page. To change them, edit these
   looks (element ids from data.json), or add to data.json:
     "home": { "cover": { "look": {...}, "crop": [x, y, w, h] },
               "designCard": { "image": "assets/home/my-model.png" } }
   "image" shows your own picture instead of a drawn look.
   crop = the part of the 1053 x 1536 drawing canvas to show.
   ===================================================================== */
const HOME_DEFAULTS = {
  /* Pictures: "position" = which point of the picture stays centred (x% y%). */
  cover: { image: 'assets/home/cover-qipao.jpg', position: '50% 50%' },
  designCard: { image: 'assets/home/card-qipao.jpg', position: '50% 44%' }
  /* To show a drawn look instead, use for example:
     cover: { look: { collar: 'boat', sleeve: 'cap', skirt: 'tiered-ruffle', decoration: '', material: 'satin', color: 'white' },
              crop: [90, 0, 520, 1536] } */
};
function initHome() {
  const cfg = { ...HOME_DEFAULTS, ...(DATA.home || {}) };
  $$('[data-home-look]').forEach(holder => {
    const c = cfg[holder.dataset.homeLook];
    if (!c) return;
    holder.innerHTML = '';
    if (c.image) {
      holder.innerHTML = `<img class="home-look home-photo" src="${esc(c.image)}" alt="" style="object-position:${esc(c.position || '50% 45%')}">`;
      return;
    }
    const cv = document.createElement('canvas');
    cv.className = 'home-look';
    holder.appendChild(cv);
    drawLook(cv, c.look, { showModel: true, crop: c.crop });
  });
}

/* =====================================================================
   PATTERN MAKING — formula engine
   Formulas in data.json are JavaScript expressions. Inside a formula you
   can use: every measurement id (B, W, H …), every "derived" value, every
   project option (length, hemOffset …), every earlier piece var, the
   helpers below, and P.<pointName>.x / .y for points defined earlier.
   ===================================================================== */
const HELPERS = {
  min: Math.min, max: Math.max, abs: Math.abs, sqrt: Math.sqrt, round: Math.round,
  PI: Math.PI, lerp: (a, b, t) => a + (b - a) * t,
  /* x of the straight line A→B at height y, e.g. a point on the side seam. */
  dist: (A, B) => Math.hypot(B.x - A.x, B.y - A.y) || 1,
  xOnLine: (A, B, y) => (Math.abs(B.y - A.y) < 1e-9 ? A.x : A.x + (B.x - A.x) * (y - A.y) / (B.y - A.y))
};
const fnCache = new Map();

function evalExpr(expr, scope, where) {
  if (typeof expr === 'number') return expr;
  const keys = Object.keys(scope);
  const cacheKey = keys.join(',') + '|' + expr;
  let fn = fnCache.get(cacheKey);
  try {
    if (!fn) {
      fn = new Function('S', `const {${keys.join(',')}} = S; return (${expr});`);
      fnCache.set(cacheKey, fn);
    }
    const v = fn(scope);
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('result is ' + v);
    return v;
  } catch (err) {
    throw new Error(`${where}: "${expr}" — ${err.message}`);
  }
}

/* Pattern page state (values always stored in inches). */
const pstate = {
  projectId: null,
  filter: 'all',
  unit: 'in',
  m: {},          // measurements
  opts: {},       // projectId -> { optionKey: value }
  sa: {},         // seam allowances, e.g. { saUpper: 0.5, saSide: 1 }
  show: { dims: true, seam: true, formulas: false },   // what is drawn on the pieces
  overrides: {},  // "projectId:slotId" -> { pointName: [x, y] }
  clientId: null  // id of the saved client being edited (null = new / unsaved)
};
let mDefaults = {};
let clients = {};   // id -> { id, name, m: {B: 34.6, ...}, updated }
let clientDirty = false;
let drag = null;

const toUnit = v => (pstate.unit === 'cm' ? v * 2.54 : v);
const fromUnit = v => (pstate.unit === 'cm' ? v / 2.54 : v);
const fmtNum = v => toUnit(v).toFixed(pstate.unit === 'cm' ? 1 : 2).replace(/\.?0+$/, '');
const fmtU = v => fmtNum(v) + ' ' + pstate.unit;
const n3 = v => +v.toFixed(3);

const project = () => DATA.pattern.projects[pstate.projectId];
const optionValue = (pid, key) => pstate.opts[pid]?.[key] ?? DATA.pattern.projects[pid].options?.[key]?.value;
const saValue = id => pstate.sa[id] ?? (DATA.pattern.seamAllowances || []).find(s => s.id === id)?.default ?? 0;
const savePattern = () => store.set('wdas-pattern', pstate);

function baseScope() {
  const s = { ...HELPERS, ...pstate.m };
  for (const sa of DATA.pattern.seamAllowances || []) s[sa.id] = saValue(sa.id);
  for (const [k, e] of Object.entries(DATA.pattern.derived || {})) s[k] = evalExpr(e, s, 'derived.' + k);
  for (const k of Object.keys(project().options || {})) s[k] = optionValue(pstate.projectId, k);
  return s;
}

/* Compute one slot (front / backLeft / …) of an older, slot-based project. */
function computeSlot(slotId) {
  const slot = project().slots?.[slotId];
  if (!slot) return null;
  const slotDef = (DATA.pattern.slots || []).find(s => s.id === slotId);
  return computePiece(slot.piece, { key: slotId, label: slotDef?.label || slotId, cut: slot.cut, mirror: slot.mirror });
}

/* Compute one JSON piece (pattern.pieces[pieceId]) into something pieceMarkup can draw.
   key = where dragged points are remembered ("projectId:key"). */
function computePiece(pieceId, { key = pieceId, label, cut = '', mirror = false, extra = {} } = {}) {
  const piece = DATA.pattern.pieces[pieceId];
  if (!piece) throw new Error(`Piece "${pieceId}" is not defined in pattern.pieces`);
  const where = pieceId;
  const scope = { ...baseScope(), ...extra };
  for (const [k, e] of Object.entries(piece.vars || {})) scope[k] = evalExpr(e, scope, `${where}.vars.${k}`);
  const P = {};
  scope.P = P;
  const ov = pstate.overrides[pstate.projectId + ':' + key] || {};
  for (const [name, [ex, ey]] of Object.entries(piece.points)) {
    P[name] = ov[name]
      ? { x: ov[name][0], y: ov[name][1], moved: true }
      : { x: evalExpr(ex, scope, `${where}.points.${name}.x`), y: evalExpr(ey, scope, `${where}.points.${name}.y`) };
  }
  const labels = (piece.labels || []).map((l, i) => ({
    text: l.text,
    value: l.value != null ? evalExpr(l.value, scope, `${where}.labels[${i}]`) : null,
    x: evalExpr(l.x, scope, `${where}.labels[${i}].x`),
    y: evalExpr(l.y, scope, `${where}.labels[${i}].y`),
    anchor: l.anchor || 'middle',
    always: !!l.always,
    note: l.note || ""
  }));
  const comp = { id: key, slotId: key, slotLabel: label || piece.name || pieceId, slot: { piece: pieceId, cut }, piece, P, labels, m: mirror ? -1 : 1, scope };

  /* Outline edges → sampled polylines, each with its own seam allowance. */
  comp.edges = [];
  let cur = null, origin = null;
  for (const [i, e] of (piece.outline || []).entries()) {
    const r = samplePath(e.d, comp, cur, origin);
    if (!origin) origin = r.pts[0];
    comp.edges.push({ name: e.edge || 'edge ' + i, pts: dedupe(r.pts), sa: evalExpr(e.sa ?? 0, scope, `${where}.outline[${i}].sa`) });
    cur = r.end;
  }
  comp.outlineD = (piece.outline || []).map(e => e.d).join(' ');
  comp.seam = comp.edges.length ? seamLine(comp.edges) : null;

  /* Dimension lines: the number is the real distance between the two points. */
  comp.dims = (piece.dims || []).map((d, i) => {
    const a = P[d.from], b = P[d.to];
    if (!a || !b) throw new Error(`${where}.dims[${i}]: unknown point "${!a ? d.from : d.to}"`);
    const at = evalExpr(d.at, scope, `${where}.dims[${i}].at`);
    const value = d.type === 'v' ? Math.abs(b.y - a.y) : d.type === 'h' ? Math.abs(b.x - a.x) : Math.hypot(b.x - a.x, b.y - a.y);
    return { type: d.type, a, b, at, value, name: d.label || '' };
  });
  return comp;
}

/* ---------- Geometry helpers ---------- */
const dedupe = pts => pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-6);

/* Turn "M A C c1 c2 B L D Z" into a list of [x, y] points (curves sampled). */
function samplePath(spec, comp, start, origin) {
  const toks = spec.trim().split(/\s+/);
  const pt = name => {
    const p = comp.P[name];
    if (!p) throw new Error(`Unknown point "${name}" in outline of ${comp.slot.piece}`);
    return [p.x, p.y];
  };
  const out = start ? [start] : [];
  let cur = start, i = 0;
  while (i < toks.length) {
    const c = toks[i++];
    if (c === 'M') { cur = pt(toks[i++]); out.push(cur); }
    else if (c === 'L') { cur = pt(toks[i++]); out.push(cur); }
    else if (c === 'Q') {
      const c1 = pt(toks[i++]), e = pt(toks[i++]);
      for (let k = 1; k <= 16; k++) {
        const t = k / 16, u = 1 - t;
        out.push([u * u * cur[0] + 2 * u * t * c1[0] + t * t * e[0], u * u * cur[1] + 2 * u * t * c1[1] + t * t * e[1]]);
      }
      cur = e;
    } else if (c === 'C') {
      const c1 = pt(toks[i++]), c2 = pt(toks[i++]), e = pt(toks[i++]);
      for (let k = 1; k <= 24; k++) {
        const t = k / 24, u = 1 - t;
        out.push([
          u * u * u * cur[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * e[0],
          u * u * u * cur[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * e[1]
        ]);
      }
      cur = e;
    } else if (c === 'Z') {
      const o = origin || out[0];
      out.push(o); cur = o;
    } else throw new Error(`Unexpected "${c}" in outline of ${comp.slot.piece}`);
  }
  return { pts: out, end: cur };
}

function segIntersect(p1, p2, p3, p4, asLines = false) {
  const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d;
  const u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d;
  if (!asLines && (t < 0 || t > 1 || u < 0 || u > 1)) return null;
  return { p: [p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])], t, u };
}

/* Offset every edge outwards by its own allowance and join the corners. */
function seamLine(edges) {
  const all = edges.flatMap(e => e.pts);
  let area = 0;
  for (let i = 0; i < all.length; i++) {
    const a = all[i], b = all[(i + 1) % all.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const s = area > 0 ? 1 : -1;            // which side is "outside"
  const nrm = (a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    return s > 0 ? [dy / L, -dx / L] : [-dy / L, dx / L];
  };
  const off = edges.map(e => {
    const p = e.pts, d = e.sa;
    if (p.length < 2 || !d) return p.map(q => q.slice());
    return p.map((q, i) => {
      const n1 = i > 0 ? nrm(p[i - 1], q) : null;
      const n2 = i < p.length - 1 ? nrm(q, p[i + 1]) : null;
      let n = n1 && n2 ? [n1[0] + n2[0], n1[1] + n2[1]] : (n1 || n2);
      const L = Math.hypot(n[0], n[1]);
      n = L < 1e-6 ? (n1 || n2) : [n[0] / L, n[1] / L];
      const ref = n1 || n2;
      const k = d / Math.max(0.4, n[0] * ref[0] + n[1] * ref[1]);   // keep the distance at bends
      return [q[0] + n[0] * k, q[1] + n[1] * k];
    });
  });
  const N = off.length;
  for (let i = 0; i < N; i++) {
    const A = off[i], B = off[(i + 1) % N];
    if (A.length < 2 || B.length < 2) continue;
    let joined = false;
    /* Inside corner: the two offset lines cross; cut both at the crossing. */
    for (let a = A.length - 2; a >= Math.max(0, A.length - 20) && !joined; a--) {
      for (let b = 0; b < Math.min(B.length - 1, 20); b++) {
        const X = segIntersect(A[a], A[a + 1], B[b], B[b + 1]);
        if (X) {
          A.splice(a + 1, A.length - a - 1, X.p);
          B.splice(0, b + 1, X.p);
          joined = true;
          break;
        }
      }
    }
    /* Outside corner: extend both lines until they meet (if not too far). */
    if (!joined) {
      const X = segIntersect(A[A.length - 2], A[A.length - 1], B[0], B[1], true);
      const corner = edges[i].pts[edges[i].pts.length - 1];
      const lim = 3 * Math.max(edges[i].sa, edges[(i + 1) % N].sa, 0.3);
      if (X && Math.hypot(X.p[0] - corner[0], X.p[1] - corner[1]) < lim) {
        A[A.length - 1] = X.p;
        B[0] = X.p;
      }
    }
  }
  return dedupe(off.flat());
}

/* Build an SVG path "d" from a spec such as "M CFN C nc1 nc2 NSP L SP Z". */
function buildPath(spec, comp) {
  return spec.trim().split(/\s+/).map(tok => {
    if (/^[MLQCZ]$/.test(tok)) return tok;
    const p = comp.P[tok];
    if (!p) throw new Error(`Unknown point "${tok}" in path of ${comp.slot.piece}`);
    return `${n3(p.x * comp.m)} ${n3(p.y)}`;
  }).join(' ');
}

function labelText(l) {
  return l.value != null ? `${l.text} = ${fmtU(l.value)}` : l.text;
}
function mirroredAnchor(anchor, m) {
  if (m > 0 || anchor === 'middle') return anchor;
  return anchor === 'start' ? 'end' : 'start';
}

/* Returns { inner, box, fs }: the drawing markup in inches plus its bounds. */
function pieceMarkup(comp, { handles = true, show = pstate.show } = {}) {
  const m = comp.m;
  /* Bounds: named points, plus every outline point (generated pieces have few named points). */
  const pts = [...Object.values(comp.P).map(p => [p.x * m, p.y]), ...(comp.edges || []).flatMap(e => e.pts).map(([x, y]) => [x * m, y])];
  let minX = Math.min(...pts.map(p => p[0])), maxX = Math.max(...pts.map(p => p[0]));
  let minY = Math.min(...pts.map(p => p[1])), maxY = Math.max(...pts.map(p => p[1]));
  const fs = Math.min(0.6, Math.max(0.26, Math.max(maxY - minY, (maxX - minX) * 1.4) / 62));
  const grow = (x, y) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); };

  /* Formula labels (optional) and plain text labels marked "always". */
  const labels = comp.labels.filter(l => l.x != null && (show.formulas || l.always)).map(l => {
    const x = l.x * m, anchor = mirroredAnchor(l.anchor, m), txt = labelText(l);
    const w = txt.length * fs * 0.52;
    const x0 = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
    grow(x0, l.y - fs); grow(x0 + w, l.y + fs * 0.3);
    return `<text class="d-label" x="${n3(x)}" y="${n3(l.y)}" font-size="${n3(fs)}" text-anchor="${anchor}">${esc(txt)}</text>`;
  }).join('');

  /* Guides and darts, then the outline (stitch line), then the seam line (cut line). */
  const poly = (q, close) => 'M' + q.map(([x, y]) => `${n3(x * m)} ${n3(y)}`).join(' L') + (close ? ' Z' : '');
  const paths = (comp.piece.paths || []).map(p => `<path class="d-${p.style}" d="${buildPath(p.d, comp)}"/>`).join('') +
    (comp.lines || []).filter(l => l.pts.length > 1).map(l => `<path class="d-${l.style}" d="${poly(l.pts)}"/>`).join('');
  const outline = comp.outlineD ? `<path class="d-outline" d="${buildPath(comp.outlineD, comp)}"/>`
    : comp.generated && comp.edges.length ? `<path class="d-outline" d="${poly(dedupe(comp.edges.flatMap(e => e.pts)), true)}"/>` : '';
  let seam = '';
  if (show.seam && comp.seam) {
    comp.seam.forEach(([x, y]) => grow(x * m, y));
    seam = `<path class="d-seam" fill="none" stroke="#d0342c" stroke-width="1.6" stroke-dasharray="0.5 4.5" stroke-linecap="round" vector-effect="non-scaling-stroke" d="M${comp.seam.map(([x, y]) => `${n3(x * m)} ${n3(y)}`).join(' L')} Z"/>`;
  }

  /* Dimension lines with the measured distance only. */
  const dfs = fs * 0.92, tick = fs * 0.35;
  const dims = !show.dims ? '' : comp.dims.filter(d => d.value > 0.05).map(d => {
    const txt = (d.name ? d.name + ' ' : '') + fmtNum(d.value);
    const tw = txt.length * dfs * 0.55;
    let s = '';
    if (d.type === 'h') {
      const x1 = d.a.x * m, x2 = d.b.x * m, y = d.at;
      [[x1, d.a.y], [x2, d.b.y]].forEach(([x, py]) => {
        if (Math.abs(py - y) > 0.05) s += `<line class="d-ext" stroke="#6d9eaa" vector-effect="non-scaling-stroke" x1="${n3(x)}" y1="${n3(py)}" x2="${n3(x)}" y2="${n3(y + Math.sign(y - py) * tick)}"/>`;
        s += `<line class="d-dim" stroke="#6d9eaa" vector-effect="non-scaling-stroke" x1="${n3(x - tick)}" y1="${n3(y + tick)}" x2="${n3(x + tick)}" y2="${n3(y - tick)}"/>`;
      });
      s += `<line class="d-dim" stroke="#6d9eaa" vector-effect="non-scaling-stroke" x1="${n3(x1)}" y1="${n3(y)}" x2="${n3(x2)}" y2="${n3(y)}"/>`;
      const cx = (x1 + x2) / 2;
      s += `<text class="d-dimtext" fill="#2d5f6b" stroke="#fbfdfd" paint-order="stroke" text-anchor="middle" x="${n3(cx)}" y="${n3(y - dfs * 0.35)}" font-size="${n3(dfs)}" stroke-width="${n3(dfs * 0.3)}">${esc(txt)}</text>`;
      grow(Math.min(x1, x2, cx - tw / 2), y - dfs * 1.4); grow(Math.max(x1, x2, cx + tw / 2), y + tick);
    } else if (d.type === 'v') {
      const x = d.at * m, y1 = d.a.y, y2 = d.b.y;
      [[d.a.x * m, y1], [d.b.x * m, y2]].forEach(([px, y]) => {
        if (Math.abs(px - x) > 0.05) s += `<line class="d-ext" stroke="#6d9eaa" vector-effect="non-scaling-stroke" x1="${n3(px)}" y1="${n3(y)}" x2="${n3(x + Math.sign(x - px) * tick)}" y2="${n3(y)}"/>`;
        s += `<line class="d-dim" stroke="#6d9eaa" vector-effect="non-scaling-stroke" x1="${n3(x - tick)}" y1="${n3(y + tick)}" x2="${n3(x + tick)}" y2="${n3(y - tick)}"/>`;
      });
      s += `<line class="d-dim" stroke="#6d9eaa" vector-effect="non-scaling-stroke" x1="${n3(x)}" y1="${n3(y1)}" x2="${n3(x)}" y2="${n3(y2)}"/>`;
      const cy = (y1 + y2) / 2, tx = x - dfs * 0.35;
      s += `<text class="d-dimtext" fill="#2d5f6b" stroke="#fbfdfd" paint-order="stroke" text-anchor="middle" x="${n3(tx)}" y="${n3(cy)}" font-size="${n3(dfs)}" stroke-width="${n3(dfs * 0.3)}" transform="rotate(-90 ${n3(tx)} ${n3(cy)})">${esc(txt)}</text>`;
      grow(x - dfs * 1.4, Math.min(y1, y2, cy - tw / 2)); grow(x + tick, Math.max(y1, y2, cy + tw / 2));
    } else {
      const ax = d.a.x * m, bx = d.b.x * m;
      s += `<line class="d-dim" stroke="#6d9eaa" vector-effect="non-scaling-stroke" x1="${n3(ax)}" y1="${n3(d.a.y)}" x2="${n3(bx)}" y2="${n3(d.b.y)}"/>`;
      s += `<text class="d-dimtext" fill="#2d5f6b" stroke="#fbfdfd" paint-order="stroke" text-anchor="middle" x="${n3((ax + bx) / 2)}" y="${n3((d.a.y + d.b.y) / 2 - dfs * 0.35)}" font-size="${n3(dfs)}" stroke-width="${n3(dfs * 0.3)}">${esc(txt)}</text>`;
    }
    return s;
  }).join('');

  /* Small hollow circles: division marks such as the ⅓ point on the armhole guide. */
  const marks = (comp.piece.marks || []).filter(k => comp.P[k]).map(k =>
    `<circle class="d-mark" fill="#fff" stroke="#6d9eaa" vector-effect="non-scaling-stroke" cx="${n3(comp.P[k].x * m)}" cy="${n3(comp.P[k].y)}" r="${n3(fs * 0.28)}"/>`).join('');

  /* Named process points on drafts (Q, BP, tangent points). */
  const marks2 = (comp.points2 || []).map(({ p, label }) => {
    const x = p[0] * m, y = p[1];
    if (label) grow(x + fs * 0.6 + label.length * fs * 0.5, y);
    return `<circle class="d-pmark" cx="${n3(x)}" cy="${n3(y)}" r="${n3(fs * 0.3)}"/>` +
      (label ? `<text class="d-plabel" x="${n3(x + fs * 0.55)}" y="${n3(y - fs * 0.35)}" font-size="${n3(fs * 0.95)}">${esc(label)}</text>` : '');
  }).join('');

  const cx = (Math.min(...pts.map(p => p[0])) + Math.max(...pts.map(p => p[0]))) / 2;
  const cyTop = Math.min(...pts.map(p => p[1])), cyBot = Math.max(...pts.map(p => p[1]));
  const cy = cyTop + (cyBot - cyTop) * 0.62;
  const tfs = Math.min(fs * 2, (Math.max(...pts.map(p => p[0])) - Math.min(...pts.map(p => p[0]))) / Math.max(4, comp.slotLabel.length * 0.62));
  const title = `<text class="d-title" x="${n3(cx)}" y="${n3(cy)}" font-size="${n3(tfs)}">${esc(comp.slotLabel.toUpperCase())}</text>` +
    (comp.slot.cut ? `<text class="d-title d-cut" x="${n3(cx)}" y="${n3(cy + tfs * 0.5 + fs * 1.3)}" font-size="${n3(fs * 1.1)}">${esc(comp.slot.cut)}</text>` : '');

  const handleMarkup = handles
    ? (comp.piece.handles || []).filter(h => comp.P[h]).map(h => {
        const p = comp.P[h];
        return `<circle class="d-handle${p.moved ? ' moved' : ''}" data-point="${h}" cx="${n3(p.x * m)}" cy="${n3(p.y)}" r="${n3(fs * 0.38)}"><title>${h}</title></circle>`;
      }).join('')
    : '';

  const pad = 0.5;
  return {
    inner: title + paths + seam + outline + marks + marks2 + dims + labels + handleMarkup,
    box: { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 },
    fs
  };
}

function gridMarkup(box) {
  const step = pstate.unit === 'cm' ? 2 / 2.54 : 1;    // 1 in, or 2 cm
  const major = step * 5;
  let minor = '', maj = '';
  const x0 = Math.floor(box.x / step) * step, y0 = Math.floor(box.y / step) * step;
  for (let x = x0; x <= box.x + box.w; x += step) {
    const isMajor = Math.abs(x / major - Math.round(x / major)) < 1e-6;
    const seg = `M${n3(x)} ${n3(box.y)}V${n3(box.y + box.h)}`;
    isMajor ? (maj += seg) : (minor += seg);
  }
  for (let y = y0; y <= box.y + box.h; y += step) {
    const isMajor = Math.abs(y / major - Math.round(y / major)) < 1e-6;
    const seg = `M${n3(box.x)} ${n3(y)}H${n3(box.x + box.w)}`;
    isMajor ? (maj += seg) : (minor += seg);
  }
  return `<rect class="d-paper" x="${n3(box.x)}" y="${n3(box.y)}" width="${n3(box.w)}" height="${n3(box.h)}"/>` +
    `<path class="d-grid" d="${minor}"/><path class="d-grid major" d="${maj}"/>`;
}

/* Zoom per piece window: "projectId:slotId" -> { k, cx, cy } */
const zoomState = {};
let pan = null;

function setZoom(svg, k, anchor) {
  const fit = svg._fit, vb = svg._box;
  if (!fit || !vb) return;
  k = Math.min(16, Math.max(1, k));
  const key = pstate.projectId + ':' + svg.dataset.slot;
  if (k === 1) { delete zoomState[key]; drawSlot(svg); return; }
  const w = fit.w / k, h = fit.h / k;
  const a = anchor || { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 };
  /* keep the anchor point under the cursor while zooming */
  const nx = a.x - (a.x - vb.x) * (w / vb.w), ny = a.y - (a.y - vb.y) * (h / vb.h);
  zoomState[key] = { k, cx: nx + w / 2, cy: ny + h / 2 };
  drawSlot(svg);
}
function svgPoint(svg, e) {
  const pt = svg.createSVGPoint();
  pt.x = e.clientX; pt.y = e.clientY;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}

/* Draw one slot into its <svg>. A fixed viewBox is kept while dragging. */
function drawSlot(svg) {
  const slotId = svg.dataset.slot;
  try {
    const make = compMakers[slotId];
    if (!make) throw new Error(`No piece "${slotId}" in this project`);
    const comp = make();
    const { inner, box } = pieceMarkup(comp);
    svg._fit = box;
    /* Zoom: k = how much bigger than "fit", centred on (cx, cy) in inches. */
    const z = zoomState[pstate.projectId + ':' + slotId];
    let vb = box;
    if (z && z.k !== 1) {
      const w = box.w / z.k, h = box.h / z.k;
      vb = { x: z.cx - w / 2, y: z.cy - h / 2, w, h };
    }
    vb = svg._fixedBox || vb;
    svg._box = vb;
    const zl = svg.closest('.piece-card')?.querySelector('.zoom-level');
    if (zl) zl.textContent = Math.round((z?.k || 1) * 100) + '%';
    svg.setAttribute('viewBox', `${n3(vb.x)} ${n3(vb.y)} ${n3(vb.w)} ${n3(vb.h)}`);
    svg.dataset.mirror = comp.m < 0 ? '1' : '0';
    svg.innerHTML = gridMarkup(vb) + inner;
    return comp;
  } catch (err) {
    console.error(err);
    svg.outerHTML = `<div class="piece-empty piece-error" data-slot="${slotId}">Formula error<br><code>${esc(err.message)}</code></div>`;
    return null;
  }
}

/* =====================================================================
   GARMENT BUILDERS
   Every garment starts from the qipao block (pattern.pieces.bodiceFront /
   bodiceBack, or skirtFront / skirtBack for a bottom) and is then reshaped
   in code: dart transfer to a princess line, flare below the hip, cutting
   the block at a waist/join line, and the circle-sector skirt.
   Points here are plain [x, y] arrays in inches (y grows downwards).
   ===================================================================== */
const G = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1]],
  mul: (a, k) => [a[0] * k, a[1] * k],
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]),
  unit: a => { const L = Math.hypot(a[0], a[1]) || 1; return [a[0] / L, a[1] / L]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
  ang: v => Math.atan2(v[1], v[0]),
  rot: (p, c, a) => {
    const s = Math.sin(a), k = Math.cos(a), dx = p[0] - c[0], dy = p[1] - c[1];
    return [c[0] + dx * k - dy * s, c[1] + dx * s + dy * k];
  }
};
const last = a => a[a.length - 1];
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
/* Tell each seam which panel it is sewn to (for the notes). */
function linkSeams(panels) {
  const by = {};
  for (const p of panels) for (const b of [p.left, p.right]) if (b.kind === 'seam' && b.seam) (by[b.seam] ||= []).push([p, b]);
  for (const list of Object.values(by)) for (const [p, b] of list) {
    const o = list.find(([q]) => q !== p);
    if (o) b.partner = o[0].label;
  }
}
const clampN = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function cubicPts(a, c1, c2, b, n = 24) {
  const out = [a];
  for (let k = 1; k <= n; k++) {
    const t = k / n, u = 1 - t;
    out.push([u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0],
              u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1]]);
  }
  return out;
}
function quadPts(a, c, b, n = 16) {
  const out = [a];
  for (let k = 1; k <= n; k++) {
    const t = k / n, u = 1 - t;
    out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
  }
  return out;
}
function arcPts(r, a0, a1, n = 48) {          // angle 0 = straight down, growing towards +x
  const out = [];
  for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; out.push([r * Math.sin(a), r * Math.cos(a)]); }
  return out;
}
/* Length of a polyline; "skip" lists segments not counted (an open dart on a seam). */
function polyLen(pts, skip = []) {
  let L = 0;
  for (let i = 0; i < pts.length - 1; i++) if (!skip.includes(i)) L += G.dist(pts[i], pts[i + 1]);
  return L;
}
function arcPoint(pts, s, skip = []) {
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    if (skip.includes(i)) continue;
    const L = G.dist(pts[i], pts[i + 1]);
    if (acc + L >= s) return { p: G.lerp(pts[i], pts[i + 1], L ? (s - acc) / L : 0), i };
    acc += L;
  }
  return { p: last(pts).slice(), i: pts.length - 2 };
}
const truncateAt = (pts, s, skip) => { const { p, i } = arcPoint(pts, s, skip); return dedupe([...pts.slice(0, i + 1), p]); };
const splitAt = (pts, s) => { const { p, i } = arcPoint(pts, s); return [dedupe([...pts.slice(0, i + 1), p]), dedupe([p, ...pts.slice(i + 1)])]; };
function xAtY(pts, y) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) return a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]);
  }
  return y < pts[0][1] ? pts[0][0] : last(pts)[0];
}
/* First place where a polyline (running downwards) crosses below the curve y = fn(x). */
function crossArc(pts, fn, skip = []) {
  if (pts[0][1] - fn(pts[0][0]) > 0) return { s: 0, p: pts[0].slice() };
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], L = G.dist(a, b);
    if (b[1] - fn(b[0]) > 0) {
      let lo = 0, hi = 1;
      for (let k = 0; k < 40; k++) {
        const m = (lo + hi) / 2, q = G.lerp(a, b, m);
        q[1] - fn(q[0]) > 0 ? (hi = m) : (lo = m);
      }
      const t = (lo + hi) / 2;
      return { s: acc + (skip.includes(i) ? 0 : L * t), p: G.lerp(a, b, t) };
    }
    if (!skip.includes(i)) acc += L;
  }
  return null;
}
/* Keep only the parts of a line that are above y = fn(x). */
function clipLine(pts, fn) {
  const out = [];
  let cur = [];
  const inside = p => p[1] <= fn(p[0]) + 1e-9;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (inside(p)) {
      if (!cur.length && i > 0) cur.push(edgeCross(pts[i - 1], p, fn));
      cur.push(p);
    } else if (cur.length) {
      cur.push(edgeCross(cur[cur.length - 1], p, fn));
      out.push(cur); cur = [];
    }
  }
  if (cur.length > 1) out.push(cur);
  return out.filter(l => l.length > 1);
}
function edgeCross(a, b, fn) {
  let lo = 0, hi = 1;
  const va = a[1] - fn(a[0]) > 0;
  for (let k = 0; k < 40; k++) {
    const m = (lo + hi) / 2, q = G.lerp(a, b, m);
    ((q[1] - fn(q[0]) > 0) === va) ? (lo = m) : (hi = m);
  }
  return G.lerp(a, b, (lo + hi) / 2);
}

/* Evaluate a JSON piece's vars and points without drawing it. */
function evalPiece(pieceId, extra, key) {
  const piece = DATA.pattern.pieces[pieceId];
  if (!piece) throw new Error(`Piece "${pieceId}" is not defined in pattern.pieces`);
  const s = { ...baseScope(), ...extra };
  for (const [k, e] of Object.entries(piece.vars || {})) s[k] = evalExpr(e, s, `${pieceId}.vars.${k}`);
  const P = {};
  s.P = P;
  /* Points dragged on the draft (key = "draftFront" …) move the pieces too. */
  const ov = key ? pstate.overrides[pstate.projectId + ':' + key] || {} : {};
  for (const [name, [ex, ey]] of Object.entries(piece.points)) {
    P[name] = ov[name] ? { x: ov[name][0], y: ov[name][1] }
      : { x: evalExpr(ex, s, `${pieceId}.points.${name}.x`), y: evalExpr(ey, s, `${pieceId}.points.${name}.y`) };
  }
  const A = Object.fromEntries(Object.entries(P).map(([k, p]) => [k, [p.x, p.y]]));
  return { P: A, s };
}

/* Princess seam: from Q past the bust point (smoothed, not through it) down to
   the waist-dart leg at the waist, then an S-curve to the hip line. The waist
   keeps the full dart intake, but the line is vertical there, so it has no corner. */
function princessCurve(Q, via, legTop, legWaist, legEnd, hipP) {
  const kUp = Math.abs(legWaist[1] - via[1]) * 0.55;
  const top = cubicPts(Q, G.lerp(Q, via, 0.62), [legWaist[0], legWaist[1] - kUp], legWaist);
  if (hipP[1] <= legWaist[1] + 1e-6) return dedupe(top);
  const kDn = (hipP[1] - legWaist[1]) * 0.45;
  const low = cubicPts(legWaist, [legWaist[0], legWaist[1] + kDn], [hipP[0], hipP[1] - kDn], hipP).slice(1);
  return dedupe([...top, ...low]);
}

/* The bodice block as panels, from the neck down to the hip line.
   style: "dart" (side dart + waist dart), "armhole" or "shoulder" princess.
   Each panel: top edges (left→right), right boundary and left boundary
   (both drawn top→bottom), plus darts and guide lines. */
function bodiceBlock(style, frac, length) {
  const ext = { length, hemOffset: 0 };
  const F = evalPiece('bodiceFront', ext, 'draftFront'), B = evalPiece('bodiceBack', ext, 'draftBack');
  /* Lines added on the drafts to show the in-between steps. */
  const proc = { F: [], B: [] }, marks = { F: [], B: [] };
  const f = F.P, b = B.P;
  const yBust = F.s.yBust, yWF = F.s.yWaist, yWB = B.s.yWaist, yHF = F.s.yHip, yHB = B.s.yHip;

  const neckF = cubicPts(f.CFN, f.nc1, f.nc2, f.NSP), shF = [f.NSP, f.SP];
  const armF = dedupe([f.SP, ...cubicPts(f.armA, f.a2c1, f.a2c2, f.bustSide)]);
  const hipF = quadPts(f.waistSide, f.hc, f.hipSide).slice(1);
  const sideF = dedupe([f.bustSide, f.sd1, f.sd2, f.waistSide, ...hipF]);
  const neckB = cubicPts(b.CBN, b.nc1, b.nc2, b.NSP), shB = [b.NSP, b.SP];
  const armB = dedupe([b.SP, ...cubicPts(b.armA, b.a2c1, b.a2c2, b.bustSide)]);
  const sideB = dedupe([b.bustSide, b.waistSide, ...quadPts(b.waistSide, b.hc, b.hipSide).slice(1)]);

  const fold = { name: 'centre front (fold)', pts: [f.CFN, [0, yHF]], kind: 'fold' };
  const cb = { name: 'centre back', pts: [b.CBN, [0, yHB]], kind: 'cb' };
  const sideBack = { name: 'side seam', pts: sideB, kind: 'seam', seam: 'side', ref: true };
  const E = (name, pts, sa = 'saUpper') => ({ name, pts, sa });
  const panels = [];
  let QF = null, QB = null;

  if (style === 'dart') {
    panels.push({
      id: 'front', label: 'Front', cut: 'CUT × 1 · ON FOLD', half: 'F', yWaist: yWF,
      top: [E('neck', neckF), E('shoulder', shF), E('armhole', armF)],
      right: { name: 'side seam', pts: sideF, kind: 'seam', seam: 'side', skip: [1] },
      left: fold,
      lines: [{ style: 'dart', pts: [f.sd1, f.sdApex, f.sd2] }, { style: 'dart', pts: [f.wdTop, f.wdL, f.wdBot, f.wdR, f.wdTop] }],
      darts: [{ l: [f.wdTop, f.wdL, f.wdBot], r: [f.wdTop, f.wdR, f.wdBot] }]
    }, {
      id: 'back', label: 'Back', cut: 'CUT × 2', half: 'B', yWaist: yWB,
      top: [E('neck', neckB), E('shoulder', shB), E('armhole', armB)],
      right: sideBack, left: cb,
      lines: [{ style: 'dart', pts: [b.dTop, b.dL, b.dBot, b.dR, b.dTop] }],
      darts: [{ l: [b.dTop, b.dL, b.dBot], r: [b.dTop, b.dR, b.dBot] }]
    });
  } else {
    /* Q: the new dart point, by length along the armhole (from the shoulder
       point) or along the shoulder (from the neck point). */
    const cutAt = (pts, t) => splitAt(pts, polyLen(pts) * t);
    let cfTop, sideTopF, bcTop, sideTopB;
    if (style === 'armhole') {
      const [a1, a2] = cutAt(armF, frac), [b1, b2] = cutAt(armB, frac);
      QF = a2[0]; QB = b2[0];
      cfTop = [E('neck', neckF), E('shoulder', shF), E('armhole', a1)];
      sideTopF = [E('armhole', a2)];
      bcTop = [E('neck', neckB), E('shoulder', shB), E('armhole', b1)];
      sideTopB = [E('armhole', b2)];
    } else {
      const [s1, s2] = cutAt(shF, frac), [t1, t2] = cutAt(shB, frac);
      QF = s2[0]; QB = t2[0];
      cfTop = [E('neck', neckF), E('shoulder', s1)];
      sideTopF = [E('shoulder', s2), E('armhole', armF)];
      bcTop = [E('neck', neckB), E('shoulder', t1)];
      sideTopB = [E('shoulder', t2), E('armhole', armB)];
    }
    /* Close the side dart: turn everything above it around the dart point
       until the upper leg lies on the lower leg. The opening moves to Q. */
    const pivot = f.sdApex;
    const turn = G.ang(G.sub(f.sd2, pivot)) - G.ang(G.sub(f.sd1, pivot));
    const R = p => G.rot(p, pivot, turn);
    sideTopF.forEach(e => (e.pts = e.pts.map(R)));
    const hipPF = [f.BP[0], yHF], hipPB = [b.dTop[0], yHB];
    /* Draft: cut line Q → BP (pivot), and both new seam lines before the side panel is turned. */
    proc.F.push({ style: 'proc-cut', pts: [QF, f.BP] },
      { style: 'process', pts: princessCurve(QF, f.BP, f.wdTop, f.wdL, f.wdBot, hipPF) },
      { style: 'process', pts: princessCurve(QF, f.BP, f.wdTop, f.wdR, f.wdBot, hipPF) });
    proc.B.push({ style: 'process', pts: princessCurve(QB, b.dTop, b.dTop, b.dL, b.dBot, hipPB) },
      { style: 'process', pts: princessCurve(QB, b.dTop, b.dTop, b.dR, b.dBot, hipPB) });
    marks.F.push({ p: QF, label: style === 'armhole' ? 'Q · armhole point' : 'Q · shoulder point' }, { p: f.BP, label: 'BP' });
    marks.B.push({ p: QB, label: 'Q' });
    const pF = { name: 'princess seam', kind: 'seam', seam: 'pF' };
    const pB = { name: 'princess seam', kind: 'seam', seam: 'pB' };
    panels.push({
      id: 'frontCentre', label: 'Front centre', cut: 'CUT × 1 · ON FOLD', half: 'F', yWaist: yWF,
      top: cfTop, left: fold,
      right: { ...pF, ref: true, pts: princessCurve(QF, f.BP, f.wdTop, f.wdL, f.wdBot, hipPF) },
      lines: [], darts: []
    }, {
      id: 'frontSide', label: 'Front side', cut: 'CUT × 2', half: 'F', yWaist: yWF,
      top: sideTopF,
      right: { name: 'side seam', kind: 'seam', seam: 'side', pts: dedupe([R(f.bustSide), f.sd2, f.waistSide, ...hipF]) },
      left: { ...pF, pts: princessCurve(R(QF), R(f.BP), f.wdTop, f.wdR, f.wdBot, hipPF) },
      lines: [], darts: [], rotated: { turn, pivot }
    }, {
      id: 'backSide', label: 'Back side', cut: 'CUT × 2', half: 'B', yWaist: yWB,
      top: sideTopB, right: sideBack,
      left: { ...pB, pts: princessCurve(QB, b.dTop, b.dTop, b.dR, b.dBot, hipPB) },
      lines: [], darts: []
    }, {
      id: 'backCentre', label: 'Back centre', cut: 'CUT × 2', half: 'B', yWaist: yWB,
      top: bcTop, left: cb,
      right: { ...pB, ref: true, pts: princessCurve(QB, b.dTop, b.dTop, b.dL, b.dBot, hipPB) },
      lines: [], darts: []
    });
  }
  /* Waist and hip guide lines across every panel. */
  for (const pn of panels) {
    const yW = pn.yWaist, yH = pn.half === 'F' ? yHF : yHB;
    pn.lines.push({ style: 'guide', pts: [[xAtY(pn.left.pts, yW), yW], [xAtY(pn.right.pts, yW), yW]] });
    if (yH > yW + 0.2) pn.lines.push({ style: 'guide', pts: [[xAtY(pn.left.pts, yH), yH], [xAtY(pn.right.pts, yH), yH]] });
  }
  return { panels, F, B, yBust, yWF, yWB, yHF, yHB, sideF, sideB, QF, QB, proc, marks, style };
}

/* Flare below the hip. T = extra hem width for half the garment (− = taper).
   Each panel gets a share in proportion to its width at the hip, split over
   its seams (the fold and the centre back stay straight). Corners keep the
   seam length, and the hem leaves every seam at a right angle, so the joined
   hem is one smooth curve. */
function addFlare(panels, T, yHemOf) {
  const widths = panels.map(p => Math.max(0.1, last(p.right.pts)[0] - last(p.left.pts)[0]));
  const total = widths.reduce((a, b) => a + b, 0);
  panels.forEach((p, i) => {
    const share = T * widths[i] / total;
    const seams = [p.right, p.left].filter(b => b.kind === 'seam');
    const each = seams.length ? share / seams.length : 0;
    p.share = share;
    for (const [b, sign] of [[p.right, 1], [p.left, -1]]) {
      const pts = b.pts, H = last(pts), L = yHemOf(p) - H[1];
      if (L <= 0.01) { b.flare = 0; continue; }
      const f = b.kind === 'seam' ? clampN(each, -0.8 * L, 0.8 * L) : 0;
      b.flare = f;
      /* The straight skirt line leaves the waist–hip curve where it touches it
         (the most outward point seen from the hem corner), not at the hip.
         The seam keeps its length: curve to that point + straight line = to hip + L. */
      const target = polyLen(pts, b.skip) + L;
      const yTop = p.yWaist ?? -1e9;
      const C = [H[0] + sign * f, H[1] + Math.sqrt(L * L - f * f)];
      let ti = pts.length - 1;
      for (let it = 0; it < 4; it++) {
        let best = -Infinity;
        for (let k = pts.length - 1; k >= 0 && pts[k][1] >= yTop - 1e-6; k--) {
          const dy = C[1] - pts[k][1];
          if (dy <= 1e-6) continue;
          const v = sign * (pts[k][0] - C[0]) / dy;
          if (v > best + 1e-9) { best = v; ti = k; }
        }
        const r = target - polyLen(pts.slice(0, ti + 1), b.skip), dx = C[0] - pts[ti][0];
        if (r > Math.abs(dx)) C[1] = pts[ti][1] + Math.sqrt(r * r - dx * dx);
      }
      b.tangent = pts[ti];
      b.tail = [pts[ti], C];
      b.pts = [...pts.slice(0, ti + 1), C];
    }
    p.hem = hemBetween(p.right.pts, p.left.pts);
  });
}
function hemBetween(right, left) {
  const R = last(right), L = last(left);
  const dR = G.unit(G.sub(R, right[right.length - 2])), dL = G.unit(G.sub(L, left[left.length - 2]));
  const perp = d => [-d[1], d[0]];
  const k = G.dist(R, L) / 3;
  return cubicPts(R, G.add(R, G.mul(perp(dR), k)), G.sub(L, G.mul(perp(dL), k)), L);
}

/* Cut the panels at a join / hem line.
   d = distance below the waist (− above). shape = { slant, curve }:
   slant > 0 dips towards the centre, curve > 0 curves down at the centre.
   Matching seams are cut at the same length from the top, so they still sew. */
function clipBlock(blk, d, shape) {
  const { panels } = blk;
  const xsF = Math.max(1, xAtY(blk.sideF, blk.yWF + d)), xsB = Math.max(1, xAtY(blk.sideB, blk.yWB + d));
  const g = xs => x => { const u = clampN(x / xs, 0, 1); return shape.slant * (1 - u) + shape.curve * (1 - u * u); };
  const gF = g(xsF), gB = g(xsB);
  const yRef = { F: x => blk.yWF + d + gF(x), B: x => blk.yWB + d + gB(x) };
  const gOf = { F: gF, B: gB };
  const sMap = {};
  for (const p of panels) for (const b of [p.left, p.right]) {
    if (b.ref) { const c = crossArc(b.pts, yRef[p.half], b.skip); sMap[b.seam] = c ? c.s : polyLen(b.pts, b.skip); }
  }
  let half = 0, intake = 0;
  for (const p of panels) {
    for (const b of [p.left, p.right]) {
      let s;
      if (b.kind !== 'seam' || sMap[b.seam] == null) { const c = crossArc(b.pts, yRef[p.half], b.skip); s = c ? c.s : polyLen(b.pts, b.skip); }
      else s = sMap[b.seam];
      b.pts = truncateAt(b.pts, s, b.skip);
    }
    const PR = last(p.right.pts), PL = last(p.left.pts), gg = gOf[p.half];
    const cutY = x => {
      const t = Math.abs(PL[0] - PR[0]) < 1e-6 ? 0 : (x - PR[0]) / (PL[0] - PR[0]);
      return PR[1] + (PL[1] - PR[1]) * t + gg(x) - (gg(PR[0]) + (gg(PL[0]) - gg(PR[0])) * t);
    };
    p.hem = [];
    for (let k = 0; k <= 24; k++) { const x = PR[0] + (PL[0] - PR[0]) * k / 24; p.hem.push([x, cutY(x)]); }
    p.hem[0] = PR.slice(); p.hem[24] = PL.slice();
    p.lines = p.lines.flatMap(l => clipLine(l.pts, cutY).map(pts => ({ style: l.style, pts })));
    let dart = 0;
    for (const dt of p.darts) {
      const a = crossArc(dt.l, cutY), c = crossArc(dt.r, cutY);
      if (a && c && a.s > 0 && c.s > 0) dart += G.dist(a.p, c.p);
    }
    p.joinLen = polyLen(p.hem) - dart;
    intake += dart;
    half += p.joinLen;
  }
  return { half, intake };
}

/* Panel → a comp that pieceMarkup / seamLine / exportDraft understand. */
function panelComp(p, { hemName = 'hem', hemSa = 'saHem', splitY = -Infinity } = {}) {
  const sa = id => typeof id === 'number' ? id : saValue(id);
  const edges = p.top.map(e => ({ name: e.name, pts: dedupe(e.pts), sa: sa(e.sa) }));
  const boundary = (b, reverse) => {
    const pts = dedupe(b.pts);
    let parts;
    /* Fold: none. Centre back: its own allowance. Every vertical seam (side and
       princess lines) takes the side-seam allowance from top to hem. */
    if (b.kind === 'fold') parts = [{ name: b.name, pts, sa: 0 }];
    else if (b.kind === 'cb') parts = [{ name: b.name, pts, sa: saValue('saSide') }];
    else parts = [{ name: b.name, pts, sa: sa('saSide') }];
    if (reverse) parts = parts.reverse().map(e => ({ ...e, pts: e.pts.slice().reverse() }));
    edges.push(...parts);
  };
  boundary(p.right, false);
  edges.push({ name: hemName, pts: dedupe(p.hem), sa: sa(hemSa) });
  boundary(p.left, true);

  const all = edges.flatMap(e => e.pts);
  const xs = all.map(q => q[0]), ys = all.map(q => q[1]);
  const maxX = Math.max(...xs), minX = Math.min(...xs);
  const R0 = p.right.pts[0], Rn = last(p.right.pts), Ln = last(p.left.pts);
  const at = (x, y) => ({ x, y });
  const dims = [
    { type: 'v', a: at(R0[0], R0[1]), b: at(Rn[0], Rn[1]), at: maxX + 1.4, value: Math.abs(Rn[1] - R0[1]), name: '' },
    { type: 'h', a: at(Ln[0], Ln[1]), b: at(Rn[0], Rn[1]), at: Math.max(...ys) + 1.6, value: Math.abs(Rn[0] - Ln[0]), name: '' }
  ];
  /* Grain line through the middle of the panel. */
  const midX = (xAtY(p.left.pts, (R0[1] + Rn[1]) / 2) + xAtY(p.right.pts, (R0[1] + Rn[1]) / 2)) / 2;
  const top = Math.min(...ys), bot = Math.max(...ys), span = bot - top;
  const lines = [...p.lines, { style: 'grain', pts: [[midX, top + span * 0.18], [midX, bot - span * 0.12]] }];

  const rows = [];
  const len = b => polyLen(b.pts, b.skip);
  const seamNote = b => b.partner ? `Sewn to ${b.partner} — the two lengths should match.` : 'Seam length.';
  if (p.right.kind === 'seam') rows.push({ text: `${cap(p.right.name)} (right)`, value: len(p.right), note: seamNote(p.right) });
  if (p.left.kind === 'seam') rows.push({ text: `${cap(p.left.name)} (left)`, value: len(p.left), note: seamNote(p.left) });
  if (p.left.kind === 'fold') rows.push({ text: 'Centre front', value: len(p.left), note: 'Place on the fold — no seam allowance.' });
  if (p.left.kind === 'cb') rows.push({ text: 'Centre back', value: len(p.left), note: 'Centre back seam (zip side).' });
  rows.push(hemName === 'join'
    ? { text: 'Join edge', value: polyLen(p.hem), note: 'Sewn to the skirt waist.' }
    : { text: 'Hem edge', value: polyLen(p.hem), note: 'Finished with the hem allowance.' });
  if (p.joinLen != null && Math.abs(p.joinLen - polyLen(p.hem)) > 0.01) rows.push({ text: `${cap(hemName)} after the dart is sewn`, value: p.joinLen, note: 'Counted into the join circumference.' });
  if (p.share != null) rows.push({ text: 'Hem flare share', value: p.share, note: 'Extra hem width for this panel (by its hip width), split over its seams.' });
  for (const b of [p.right, p.left]) if (b.tangent && b.kind === 'seam' && Math.abs(b.flare) > 0.01) {
    rows.push({ text: `${cap(b.name)}: flare`, value: Math.abs(b.flare), note: `${b.flare > 0 ? 'Out' : 'In'} at the hem corner; the straight line starts where it touches the hip curve.` });
  }

  return {
    id: p.id, slotId: p.id, slotLabel: p.label, slot: { cut: p.cut }, generated: true,
    piece: { name: p.label, paths: [], marks: [], handles: [] },
    P: {}, labels: rows, m: 1, edges, outlineD: '', lines, dims,
    seam: seamLine(edges)
  };
}

/* A sector (part of a ring): the circle-skirt family.
   Shown as half the skirt, centre front on the fold. */
/* A sector (part of a ring): the circle-skirt family. Shown as half the skirt,
   centre front on the fold.
   ease = extra horizontal width for the whole skirt (e.g. a bubble / tulip skirt).
   The half piece is slashed at 3 lines and each part slides sideways (parallel,
   not turned), so waist and hem both grow and the shape goes from a fan towards a
   trapezoid. The extra waist width is gathered or pleated in. */
function sectorComp({ id, label, C, angle, length, ease = 0, waistSa = 'saUpper' }) {
  const th = clampN(angle, 10, 360) * Math.PI / 180;
  const rIn = C / th;                       // diameter = C × 360 ÷ angle ÷ π
  const rOut = rIn + length;
  const a = th / 2;
  const k = 3, half = Math.max(0, ease) / 2, step = half / k;
  const cuts = Array.from({ length: k + 2 }, (_, j) => a * j / (k + 1));      // 0, slashes…, a
  /* offset of each part: the sum of the slides before it, each across its slash */
  const off = [[0, 0]];
  for (let j = 1; j <= k; j++) {
    const ps = cuts[j], prev = off[j - 1];
    off.push([prev[0] + step * Math.cos(ps), prev[1] - step * Math.sin(ps)]);
  }
  const mv = (pts, o) => pts.map(([x, y]) => [x + o[0], y + o[1]]);
  let inner = [], outer = [];
  for (let j = 0; j <= k; j++) {
    inner.push(...mv(arcPts(rIn, cuts[j], cuts[j + 1], 16), off[j]));
    outer.unshift(...mv(arcPts(rOut, cuts[j + 1], cuts[j], 16), off[j]));
  }
  inner = dedupe(inner); outer = dedupe(outer);
  const edges = [
    { name: 'waist', pts: inner, sa: saValue(waistSa) },
    { name: 'centre back', pts: [last(inner), outer[0]], sa: saValue('saSide') },
    { name: 'hem', pts: outer, sa: saValue('saHem') },
    { name: 'centre front (fold)', pts: [last(outer), inner[0]], sa: 0 }
  ];
  const at = (x, y) => ({ x, y });
  const o = [0, 0], i0 = inner[0], i1 = last(inner), o1 = outer[0];
  /* guides: the original fan lines, and the slash lines on the spread piece */
  const lines = [{ style: 'guide', pts: [o, arcPts(rIn, 0, 0, 1)[0]] }, { style: 'guide', pts: [o, arcPts(rIn, a, a, 1)[0]] }];
  if (half > 0.01) for (let j = 1; j <= k; j++) {
    const u = [Math.sin(cuts[j]), Math.cos(cuts[j])];
    for (const q of [off[j - 1], off[j]]) lines.push({ style: 'proc-cut', pts: [[u[0] * rIn + q[0], u[1] * rIn + q[1]], [u[0] * rOut + q[0], u[1] * rOut + q[1]]] });
  }
  const mid = Math.floor((k + 1) / 2), am = (cuts[mid] + cuts[mid + 1]) / 2, om = off[mid];
  lines.push({ style: 'grain', pts: [[(rIn + length * 0.15) * Math.sin(am) + om[0], (rIn + length * 0.15) * Math.cos(am) + om[1]], [(rOut - length * 0.15) * Math.sin(am) + om[0], (rOut - length * 0.15) * Math.cos(am) + om[1]]] });
  const waistArc = polyLen(inner), hemArc = polyLen(outer);
  return {
    id, slotId: id, slotLabel: label, slot: { cut: 'CUT × 1 · ON FOLD' }, generated: true,
    piece: { name: label, paths: [], marks: [], handles: [] },
    P: { apex: { x: 0, y: 0 } }, m: 1, edges, outlineD: '', lines,
    dims: [
      { type: 'd', a: at(...o), b: at(...arcPts(rIn, 0, 0, 1)[0]), at: 0, value: rIn, name: 'r' },
      { type: 'd', a: at(...i1), b: at(...o1), at: 0, value: length, name: '' }
    ],
    labels: [
      { text: 'Inner radius', value: rIn, note: 'Waist arc, drawn from the corner point.' },
      { text: 'Outer radius', value: rOut, note: 'Hem arc = inner radius + skirt length.' },
      { text: 'Waist edge, this half', value: waistArc, note: half > 0.01 ? `Half of C + ${fmtU(half)} ease — gather or pleat to fit.` : 'Half of C — sewn to the bodice / waistband.' },
      { text: 'Hem edge, this half', value: hemArc, note: 'Hem length of this piece.' },
      { text: 'Length at centre front (fold)', value: G.dist(last(outer), inner[0]), note: 'Left side of the piece.' },
      { text: 'Length at centre back', value: G.dist(last(inner), outer[0]), note: 'Right side — equal to the fold, so the hem is level.' }
    ],
    seam: seamLine(edges), rIn, rOut, ease: Math.max(0, ease)
  };
}

const opt = k => optionValue(pstate.projectId, k);
const optNum = (k, dflt = 0) => { const v = +opt(k); return Number.isFinite(v) ? v : dflt; };
/* Flare for half the garment: silhouette preset + extra. */
function flareFromOptions() {
  const o = project().options.silhouette;
  const c = o?.choices?.find(c => c.value === opt('silhouette'));
  return (c?.flare || 0) + optNum('flareExtra');
}
/* Princess point: armhole 1/3–1/2 from the shoulder point, shoulder 1/3–2/3 from the neck (limits from data.json). */
const qLimits = (pid, key) => { const o = DATA.pattern.projects[pid]?.options?.[key] || {}; return [o.min ?? (key === 'armholePoint' ? 1 / 3 : 1 / 3), o.max ?? (key === 'armholePoint' ? 0.5 : 2 / 3)]; };
const dartFrac = style => { const key = style === 'armhole' ? 'armholePoint' : 'shoulderPoint'; const [lo, hi] = qLimits(pstate.projectId, key); return clampN(optNum(key, (lo + hi) / 2), lo, hi); };
/* Length of a cut bodice: between 1 in below the bust line and the hip line. */
function joinDepth(blk, key) {
  const top = blk.yBust + 1 - blk.yWB, bot = Math.min(blk.yHB - blk.yWB, blk.yHF - blk.yWF);
  return clampN(optNum(key), top, bot);
}
function shapeFrom(prefix) {
  const t = opt(prefix + 'Type');
  return { slant: t === 'curve' ? 0 : optNum(prefix + 'Slant'), curve: t === 'curve' ? optNum(prefix + 'Curve') : 0 };
}

/* A draft card: the JSON block with every construction line, formula label,
   dimension and draggable point, plus the extra process lines of this garment.
   Not a cut piece, so no seam allowance. */
function draftMaker({ id, label, pieceId, key, extra, proc = [], marks = [] }) {
  return {
    id, label, sub: 'Draft · construction lines',
    make: () => {
      const c = computePiece(pieceId, { key, label, cut: 'DRAFT · NOT A CUT PIECE', extra });
      c.seam = null; c.lines = proc; c.points2 = marks; c.draft = true;
      return c;
    }
  };
}
/* After flaring / cutting: show the flare lines, tangent points and hem or cut line on the draft. */
function procFromPanels(blk, cutStyle) {
  for (const p of blk.panels) {
    const P = blk.proc[p.half], M = blk.marks[p.half];
    for (const b of [p.right, p.left]) if (b.tail) {
      P.push({ style: 'process', pts: b.tail });
      if (Math.abs(b.flare) > 0.01) M.push({ p: b.tangent, label: '' });
    }
    if (p.hem) P.push({ style: cutStyle, pts: p.hem });
  }
}
function blockDrafts(blk, extra) {
  return [
    draftMaker({ id: 'draftFront', label: 'Front draft', pieceId: 'bodiceFront', key: 'draftFront', extra, proc: blk.proc.F, marks: blk.marks.F }),
    draftMaker({ id: 'draftBack', label: 'Back draft', pieceId: 'bodiceBack', key: 'draftBack', extra, proc: blk.proc.B, marks: blk.marks.B })
  ];
}
function baseRows(withBust = true) {
  const s = baseScope();
  const rows = [{ text: 'Hip length', value: s.HL, note: 'Height under 160 cm → 7¾ in, otherwise 8 in. Sets the hip line.' }];
  if (withBust) rows.push({ text: 'Bust line, from the neck point', value: s.yBust, note: '½ + back length ÷ 2. Sets the underarm / bust line.' });
  return rows;
}
const hipCheck = (room) => ({
  text: room >= pstate.m.H + 1 ? 'Hip check: fits' : 'Hip check: too tight', value: room,
  note: room >= pstate.m.H + 1 ? 'Skirt width at hip depth ≥ hip + 1 in ease.' : 'Skirt width at hip depth is under hip + 1 in. Widen the angle.'
});
const sectorEase = () => opt('sectorSpread') === 'on' ? Math.max(0, optNum('sectorEase', 0)) : 0;
const sectorRows = (C, angle, sk) => [
  ...(sk.ease > 0.01 ? [{ text: 'Horizontal ease', value: sk.ease, note: 'Added across the skirt (parallel slash & spread). Gathered into the waist; widens the hem.' }] : []),
  { text: 'Inner diameter', value: sk.rIn * 2, note: `C × 360 ÷ ${angle}° ÷ π. The skirt's waist circle.` },
  { text: 'Inner radius', value: sk.rIn, note: 'Draw the waist arc with this radius.' },
  { text: 'Outer radius', value: sk.rOut, note: 'Inner radius + skirt length. Draw the hem arc.' }
];

const BUILDERS = {
  /* One-piece dresses: the block runs to the hem; flare starts from the hip curve. */
  dress(p) {
    const style = p.style || opt('dart') || 'dart';
    const length = Math.max(1, optNum('length', 24));
    const blk = bodiceBlock(style, dartFrac(style), length);
    linkSeams(blk.panels);
    const T = flareFromOptions();
    addFlare(blk.panels, T, pn => pn.yWaist + length);
    procFromPanels(blk, 'process');
    const pieces = blk.panels.map(pn => panelComp(pn, { splitY: blk.yBust }));
    const summary = [
      ...baseRows(),
      { text: 'Hem flare, half garment', value: T, note: 'Silhouette preset + extra width. Shared out to the panels by hip width.' },
      { text: 'Hem, full circumference', value: 2 * blk.panels.reduce((a, pn) => a + polyLen(pn.hem), 0), note: 'All hem edges × 2. For fabric and hem finishing.' }
    ];
    if (style !== 'dart') summary.push({ text: 'Side dart moved to the princess line', value: G.dist(blk.F.P.sd1, blk.F.P.sd2), note: 'Closed by turning the upper front side around the dart point; opens at Q.' });
    return { drafts: blockDrafts(blk, { length, hemOffset: 0 }), pieces, summary };
  },
  /* Tops: the block cut between the bust line and the hip. */
  top() {
    const style = opt('dart') || 'dart';
    const HL = baseScope().HL;
    const blk = bodiceBlock(style, dartFrac(style), HL);
    linkSeams(blk.panels);
    const d = joinDepth(blk, 'topLength');
    const r = clipBlock(blk, d, shapeFrom('hem'));
    procFromPanels(blk, 'proc-cut');
    return {
      drafts: blockDrafts(blk, { length: HL, hemOffset: 0 }),
      pieces: blk.panels.map(pn => panelComp(pn, { splitY: blk.yBust })),
      summary: [...baseRows(),
        { text: 'Length below waist (used)', value: d, note: 'Kept between 1 in below the bust line and the hip line. Places the hem line.' },
        { text: 'Hem, full circumference', value: 2 * r.half, note: 'All hem edges × 2.' }]
    };
  },
  /* Bodice + circle-sector skirt. */
  bodiceSkirt() {
    const style = opt('dart') || 'dart';
    const HL = baseScope().HL;
    const blk = bodiceBlock(style, dartFrac(style), HL);
    linkSeams(blk.panels);
    const d = joinDepth(blk, 'bodiceLength');
    const r = clipBlock(blk, d, shapeFrom('join'));
    procFromPanels(blk, 'proc-cut');
    const C = 2 * r.half;
    const angle = clampN(optNum('skirtAngle', 360), 10, 360), length = Math.max(1, optNum('skirtLength', 30));
    const pieces = blk.panels.map(pn => panelComp(pn, { hemName: 'join', hemSa: 'saUpper', splitY: blk.yBust }));
    const sk = sectorComp({ id: 'skirt', label: 'Skirt', C, angle, length, ease: sectorEase() });
    pieces.push(sk);
    const hipDepth = Math.max(0, Math.min(blk.yHB - blk.yWB, blk.yHF - blk.yWF) - d);
    return {
      drafts: blockDrafts(blk, { length: HL, hemOffset: 0 }),
      pieces,
      summary: [
        ...baseRows(),
        { text: 'Bodice length below waist (used)', value: d, note: 'Kept between 1 in below the bust line and the hip line. Places the join line.' },
        { text: 'Join circumference C', value: C, note: 'All join edges × 2, darts taken out. Gives the skirt inner diameter.' },
        ...(r.intake > 0.01 ? [{ text: 'Waist darts at the join', value: 2 * r.intake, note: 'Dart width on the join line. Subtracted from C.' }] : []),
        ...sectorRows(C, angle, sk),
        hipCheck((sk.rIn + hipDepth) * angle * Math.PI / 180 + sk.ease)
      ]
    };
  },
  /* Bottoms: panel skirt (darted block + flare) or sector skirt. */
  bottom() {
    const length = Math.max(2, optNum('length', 24));
    if (opt('cut') === 'sector') {
      const C = pstate.m.W + optNum('waistEase', 0.5);
      const angle = clampN(optNum('skirtAngle', 360), 10, 360);
      const sk = sectorComp({ id: 'skirt', label: 'Skirt', C, angle, length, ease: sectorEase() });
      return {
        drafts: [], pieces: [sk],
        summary: [
          ...baseRows(false),
          { text: 'Waist + ease C', value: C, note: 'The skirt waist circle. Gives the inner diameter.' },
          ...sectorRows(C, angle, sk),
          hipCheck((sk.rIn + baseScope().HL) * angle * Math.PI / 180 + sk.ease)
        ]
      };
    }
    const ext = { length, hemOffset: 0 };
    const F = evalPiece('skirtFront', ext, 'draftSkirtFront').P, B = evalPiece('skirtBack', ext, 'draftSkirtBack').P;
    const yH = F.HS[1];
    const side = (P) => dedupe(quadPts(P.WS, P.hc, P.HS));
    const panels = [{
      id: 'front', label: 'Front skirt', cut: 'CUT × 1 · ON FOLD', half: 'F',
      top: [{ name: 'waist', pts: quadPts(F.CFW, F.wc, F.WS), sa: 'saUpper' }],
      right: { name: 'side seam', pts: side(F), kind: 'seam', seam: 'side' },
      left: { name: 'centre front (fold)', pts: [F.CFW, [0, yH]], kind: 'fold' },
      lines: [{ style: 'dart', pts: [F.dL, F.dTip, F.dR] }, { style: 'guide', pts: [[0, yH], F.HS] }], darts: []
    }, {
      id: 'back', label: 'Back skirt', cut: 'CUT × 2', half: 'B',
      top: [{ name: 'waist', pts: quadPts(B.CBW, B.wc, B.WS), sa: 'saUpper' }],
      right: { name: 'side seam', pts: side(B), kind: 'seam', seam: 'side', ref: true },
      left: { name: 'centre back', pts: [B.CBW, [0, yH]], kind: 'cb' },
      lines: [{ style: 'dart', pts: [B.dL, B.dTip, B.dR] }, { style: 'guide', pts: [[0, yH], B.HS] }], darts: []
    }];
    linkSeams(panels);
    const T = flareFromOptions();
    addFlare(panels, T, () => length);
    const blk = { panels, proc: { F: [], B: [] }, marks: { F: [], B: [] }, yWF: -1e9 };
    procFromPanels(blk, 'process');
    return {
      drafts: [
        draftMaker({ id: 'draftFront', label: 'Front draft', pieceId: 'skirtFront', key: 'draftSkirtFront', extra: ext, proc: blk.proc.F, marks: blk.marks.F }),
        draftMaker({ id: 'draftBack', label: 'Back draft', pieceId: 'skirtBack', key: 'draftSkirtBack', extra: ext, proc: blk.proc.B, marks: blk.marks.B })
      ],
      pieces: panels.map(pn => panelComp(pn, { splitY: -Infinity })),
      summary: [...baseRows(false),
        { text: 'Hem flare, half garment', value: T, note: 'Silhouette preset + extra width. Shared out to front and back by hip width.' },
        { text: 'Hem, full circumference', value: 2 * panels.reduce((a, pn) => a + polyLen(pn.hem), 0), note: 'All hem edges × 2.' }]
    };
  }
};

/* =====================================================================
   GARMENT ILLUSTRATIONS (assets/pattern/<project>.jpg, 320 × 690 px)
   Each option row shows the project's illustration, cropped to the part
   the row adjusts, with numbered markers that match the option fields.
   The positions below are pixels on those images.
   ===================================================================== */
const ILLUS = {
  onepiece:         { waist: 213, hem: 470, hemL: 52, hemR: 265, side: [238, 330] },
  armholePrincess:  { waist: 205, hem: 468, hemL: 62, hemR: 265, side: [238, 330], Q: [208, 147] },
  shoulderPrincess: { waist: 205, hem: 468, hemL: 62, hemR: 262, side: [236, 330], Q: [211, 113] },
  bodiceSkirt:      { waist: 210, joinL: 143, joinR: 205, hem: 452, hemL: 70, hemR: 272, side: [242, 330], Q: [208, 150] },
  top:              { waist: 205, hemTop: 264, hemL: 120, hemR: 215, Q: [205, 150] },
  bottom:           { waist: 222, hem: 468, hemL: 62, hemR: 268, side: [244, 340] }
};
const ILLUS_COMMON = { neck: [170, 113], shoulderQ: [211, 113], bust: [203, 168], sleeveL: [120, 145], sleeveTop: [240, 120], sleeveBot: [245, 172], sleeveHemI: [214, 172] };
const illusImage = pid => DATA.pattern.projects[pid]?.image || `assets/pattern/${pid}.jpg`;

/* Crop of each row (x, y, w, h in image px). */
const ILLUS_CROPS = {
  upper: [60, 82, 220, 200],
  cut: [60, 110, 220, 200],
  skirt: (I) => { const y0 = (I.waist || 210) - 40, y1 = (I.hem || 470) + 30; const h = y1 - y0; return [160 - h * 0.55, y0, h * 1.1, h]; }
};
const illusCrop = (keys, I) => {
  if (keys.some(k => k.startsWith('sleeve') || ['dart', 'armholePoint', 'shoulderPoint'].includes(k))) return ILLUS_CROPS.upper;
  if (keys.some(k => /^(bodice|top|join|hem)/.test(k))) return ILLUS_CROPS.cut;
  return ILLUS_CROPS.skirt(I);
};

function illusSVG(pid, keys) {
  const I = { ...ILLUS_COMMON, ...(ILLUS[pid] || ILLUS.onepiece) };
  const [cx, cy, cw, ch] = illusCrop(keys, I);
  const r = Math.max(7.5, cw * 0.045);
  const style = DATA.pattern.projects[pid]?.style || optionValue(pid, 'dart');
  const Q = style === 'shoulder' ? I.shoulderQ : (I.Q || [208, 147]);
  const A = (a, b, both = true) => `<line class="il-arrow" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" marker-end="url(#ilArrow)"${both ? ' marker-start="url(#ilArrow)"' : ''}/>`;
  const B = (n, x, y) => `<g class="il-badge"><circle cx="${n3(x)}" cy="${n3(y)}" r="${n3(r)}"/><text x="${n3(x)}" y="${n3(y + r * 0.4)}" font-size="${n3(r * 1.2)}">${n}</text></g>`;
  const dot = p => `<circle class="il-dot" cx="${p[0]}" cy="${p[1]}" r="${n3(r * 0.5)}"/>`;
  const lead = (p, q) => `<line class="il-lead" x1="${p[0]}" y1="${p[1]}" x2="${n3(q[0])}" y2="${n3(q[1])}"/>`;
  const leftX = cx + r * 1.6, hemY = I.hem || I.hemTop || 470, joinY = I.waist;
  const M = {
    dart: n => dot(I.bust) + lead(I.bust, [cx + cw - r * 1.5, I.bust[1] + 20]) + B(n, cx + cw - r * 1.5, I.bust[1] + 20),
    armholePoint: n => dot(Q) + lead(Q, [cx + cw - r * 1.5, Q[1] - 18]) + B(n, cx + cw - r * 1.5, Q[1] - 18),
    shoulderPoint: n => dot(Q) + lead(Q, [cx + cw - r * 1.5, Q[1] - 12]) + B(n, cx + cw - r * 1.5, Q[1] - 12),
    length: n => A([leftX, I.waist], [leftX, hemY]) + B(n, leftX, (I.waist + hemY) / 2),
    skirtLength: n => A([leftX, joinY], [leftX, hemY]) + B(n, leftX, (joinY + hemY) / 2),
    silhouette: n => lead(I.side, [I.side[0] + 22, I.side[1]]) + B(n, I.side[0] + 22 + r, I.side[1]),
    flareExtra: n => A([I.hemR - 40, hemY + 14], [I.hemR, hemY + 14]) + B(n, I.hemR + r * 1.6, hemY + 14),
    bodiceLength: n => `<line class="il-lead" x1="${I.joinL || 140}" y1="${joinY}" x2="${leftX}" y2="${joinY}"/>` + B(n, leftX, joinY),
    topLength: n => A([leftX, I.waist], [leftX, I.hemTop]) + B(n, leftX, (I.waist + I.hemTop) / 2) + `<line class="il-lead" x1="${leftX}" y1="${I.waist}" x2="${I.hemL + 30}" y2="${I.waist}"/>`,
    joinType: n => lead([I.joinR, joinY], [cx + cw - r * 1.5, joinY]) + B(n, cx + cw - r * 1.5, joinY),
    hemType: n => lead([I.hemR, I.hemTop], [cx + cw - r * 1.5, I.hemTop]) + B(n, cx + cw - r * 1.5, I.hemTop),
    joinSlant: n => A([170, joinY - 14], [170, joinY + 14]) + B(n, 170 - r * 2.2, joinY + 20),
    joinCurve: n => A([170, joinY - 14], [170, joinY + 14]) + B(n, 170 - r * 2.2, joinY + 20),
    hemSlant: n => A([165, I.hemTop - 14], [165, I.hemTop + 14]) + B(n, 165 - r * 2.2, I.hemTop + 22),
    hemCurve: n => A([165, I.hemTop - 14], [165, I.hemTop + 14]) + B(n, 165 - r * 2.2, I.hemTop + 22),
    skirtAngle: n => { const y = hemY - 60, x0 = I.hemL + 35, x1 = I.hemR - 35; return `<path class="il-arrow" d="M${x0} ${y} Q170 ${y + 40} ${x1} ${y}" marker-start="url(#ilArrow)" marker-end="url(#ilArrow)"/>` + B(n, 170, y + 34); },
    cut: n => B(n, 170, (I.waist + hemY) / 2 - 20),
    sectorSpread: n => A([I.hemL + 40, hemY - 120], [I.hemL + 80, hemY - 120]) + B(n, I.hemL + 60, hemY - 138),
    sectorEase: n => A([I.hemR - 80, hemY - 120], [I.hemR - 40, hemY - 120]) + B(n, I.hemR - 60, hemY - 138),
    waistEase: n => A([140, I.waist - 12], [200, I.waist - 12]) + B(n, 200 + r * 1.6, I.waist - 12),
    sleeve: n => B(n, I.sleeveL[0], I.sleeveL[1]),
    sleeveLength: n => A([I.sleeveTop[0] + 12, I.sleeveTop[1]], [I.sleeveBot[0] + 12, I.sleeveBot[1]]) + B(n, I.sleeveBot[0] + 12 + r * 1.4, (I.sleeveTop[1] + I.sleeveBot[1]) / 2),
    sleeveHem: n => A([I.sleeveHemI[0], I.sleeveBot[1] + 12], [I.sleeveBot[0], I.sleeveBot[1] + 12]) + B(n, (I.sleeveHemI[0] + I.sleeveBot[0]) / 2, I.sleeveBot[1] + 12 + r * 1.9)
  };
  const marks = keys.map((k, i) => M[k] ? M[k](i + 1) : '').join('');
  return `<svg class="illus" viewBox="${n3(cx)} ${n3(cy)} ${n3(cw)} ${n3(ch)}" preserveAspectRatio="xMidYMid meet">
    <defs><marker id="ilArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="il-head"/></marker></defs>
    <rect class="il-paper" x="-50" y="-50" width="420" height="790"/>
    <image href="${esc(illusImage(pid))}" x="0" y="0" width="320" height="690"/>${marks}</svg>`;
}

/* ---------- Pattern page UI ---------- */
/* Older index.html files lack the seam-allowance fields and the show/hide
   boxes; add them here so the pattern page never breaks because of that. */
function ensurePatternUI() {
  if (!$('#seamGrid') && $('#optionGrid')) {
    $('#optionGrid').insertAdjacentHTML('afterend',
      '<div class="panel-subhead">Seam allowance</div><div class="measure-grid full" id="seamGrid"></div>');
  }
  if (!$('.draft-toggles') && $('#pieceTabs')) {
    $('#pieceTabs').insertAdjacentHTML('afterend', `
      <div class="draft-toggles">
        <label><input type="checkbox" data-show="dims" checked> Dimensions</label>
        <label><input type="checkbox" data-show="seam" checked> Seam allowance</label>
        <label><input type="checkbox" data-show="formulas"> Formulas</label>
      </div>`);
  }
}

function initPattern() {
  ensurePatternUI();
  const PD = DATA.pattern;
  const saved = store.get('wdas-pattern', {});
  const defaults = mDefaults = Object.fromEntries(PD.measurements.map(m => [m.id, m.default]));
  pstate.m = { ...defaults, ...(saved.m || {}) };
  loadClients();
  pstate.clientId = clients[saved.clientId] ? saved.clientId : null;
  pstate.opts = saved.opts || {};
  pstate.overrides = saved.overrides || {};
  pstate.sa = saved.sa || {};
  pstate.show = { dims: true, seam: true, formulas: false, ...(saved.show || {}) };
  pstate.unit = saved.unit === 'cm' ? 'cm' : 'in';

  /* Show / hide: dimension lines, seam allowance, formula labels. */
  $$('[data-show]').forEach(cb => {
    cb.checked = !!pstate.show[cb.dataset.show];
    cb.onchange = () => { pstate.show[cb.dataset.show] = cb.checked; savePattern(); renderPattern(); };
  });
  pstate.projectId = PD.projects[saved.projectId] ? saved.projectId : Object.keys(PD.projects)[0];

  renderProjectTabs();
  renderClients();
  renderInputs();
  renderPattern();
  initClients();

  $('#projectTabs').addEventListener('click', e => {
    const b = e.target.closest('[data-project]');
    if (!b) return;
    const same = b.dataset.project === pstate.projectId;
    const scroll = $('#projectTabs').scrollLeft;
    pstate.projectId = b.dataset.project;
    pstate.filter = 'all';
    savePattern();
    renderProjectTabs(); renderInputs(); renderPattern();
    $('#projectTabs').scrollLeft = scroll;
    princessFx($(`.project-card[data-project="${pstate.projectId}"]`), same);
  });

  $('#pieceTabs').addEventListener('click', e => {
    const b = e.target.closest('[data-filter]');
    if (!b) return;
    pstate.filter = b.dataset.filter;
    renderPattern();
  });

  $$('.unit-switch button').forEach(btn => (btn.onclick = () => {
    if (btn.dataset.unit === pstate.unit) return;
    pstate.unit = btn.dataset.unit;
    savePattern();
    renderInputs(); renderPattern();
  }));

  /* Typing in any measurement / option field redraws all pieces. */
  $('#patternPage').addEventListener('change', e => {
    const inp = e.target;
    if (inp.dataset.kind !== 'c') return;
    (pstate.opts[pstate.projectId] ||= {})[inp.dataset.key] = inp.value;
    savePattern();
    renderInputs(); renderPattern();
  });
  $('#patternPage').addEventListener('input', e => {
    const inp = e.target;
    if (!inp.dataset.key || inp.dataset.kind === 'c') return;
    const v = parseFloat(inp.value);
    if (!Number.isFinite(v)) return;
    if (inp.dataset.kind === 'm') { pstate.m[inp.dataset.key] = fromUnit(v); markClientDirty(true); }
    else if (inp.dataset.kind === 's') pstate.sa[inp.dataset.key] = fromUnit(v);
    else (pstate.opts[pstate.projectId] ||= {})[inp.dataset.key] = inp.dataset.raw ? v : fromUnit(v);
    if (inp.type === 'range') setQOut(inp.dataset.key, v);
    savePattern();
    renderPattern();
  });

  $('#resetMeasurements').onclick = () => {
    /* With a client selected, go back to that client's last saved values. */
    pstate.m = pstate.clientId ? { ...defaults, ...clients[pstate.clientId].m } : { ...defaults };
    pstate.sa = {};
    markClientDirty(false);
    delete pstate.opts[pstate.projectId];
    savePattern();
    renderInputs(); renderPattern();
  };
  $('#resetPoints').onclick = () => {
    Object.keys(pstate.overrides).filter(k => k.startsWith(pstate.projectId + ':')).forEach(k => delete pstate.overrides[k]);
    savePattern();
    renderPattern();
  };

  $('#downloadPattern').onclick = () => exportDraft(visibleSlots());

  $('#downloadData').onclick = () => {
    const copy = JSON.parse(JSON.stringify(DATA));
    if (!pstate.clientId) copy.pattern.measurements.forEach(m => (m.default = +(+pstate.m[m.id]).toFixed(3)));
    copy.pattern.clients = Object.values(clients);
    (copy.pattern.seamAllowances || []).forEach(s => (s.default = +(+saValue(s.id)).toFixed(3)));
    for (const [pid, p] of Object.entries(copy.pattern.projects)) {
      for (const [k, o] of Object.entries(p.options || {})) {
      const v = optionValue(pid, k);
      o.value = o.type === 'choice' ? v : +(+v).toFixed(3);
    }
    }
    download('data.json', JSON.stringify(copy, null, 2), 'application/json');
  };

  $('#patternUpload').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const t = JSON.parse(await file.text());
      const src = t.pattern || t;
      if (!src.projects && !src.pieces) throw new Error('No "projects" or "pieces" found.');
      Object.assign(PD.pieces, src.pieces || {});
      Object.assign(PD.projects, src.projects || {});
      const first = Object.keys(src.projects || {})[0];
      if (first) pstate.projectId = first;
      renderProjectTabs(); renderInputs(); renderPattern();
      $('#uploadNote').textContent = `Imported ${file.name}: ${Object.keys(src.projects || {}).length} project(s), ${Object.keys(src.pieces || {}).length} piece(s). Use "Download data.json" to keep them.`;
    } catch (err) {
      $('#uploadNote').textContent = `Could not import ${file.name}: ${err.message}`;
    }
    e.target.value = '';
  };

  /* Dragging points: delegated on the grid, tracked on window. */
  /* Zoom: Ctrl/⌘ + wheel or trackpad pinch, and the − / + / fit buttons. */
  $('#patternPage').addEventListener('wheel', e => {
    const svg = e.target.closest('svg[data-slot]');
    if (!svg || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const z = zoomState[pstate.projectId + ':' + svg.dataset.slot];
    setZoom(svg, (z?.k || 1) * Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.01), svgPoint(svg, e));
  }, { passive: false });
  $('#patternPage').addEventListener('click', e => {
    const ex = e.target.closest('[data-export]');
    if (ex) { exportDraft([ex.dataset.export]); return; }
    const b = e.target.closest('[data-zoom]');
    if (!b) return;
    const svg = b.closest('.piece-card').querySelector('svg[data-slot]');
    if (!svg) return;
    const z = zoomState[pstate.projectId + ':' + svg.dataset.slot];
    const k = z?.k || 1;
    const step = 0.05;                                   // each click = 5%
    const next = Math.round((b.dataset.zoom === 'in' ? k + step : k - step) * 100) / 100;
    setZoom(svg, b.dataset.zoom === 'fit' ? 1 : next);
  });
  $('#patternPage').addEventListener('dblclick', e => {
    const svg = e.target.closest('svg[data-slot]');
    if (svg && !e.target.closest('.d-handle')) setZoom(svg, 1);
  });

  $('#patternPage').addEventListener('pointerdown', e => {
    const h = e.target.closest('.d-handle');
    if (!h) {
      /* Drag on an empty spot of a zoomed piece = move the view. */
      const svg = e.target.closest('svg[data-slot]');
      const z = svg && zoomState[pstate.projectId + ':' + svg.dataset.slot];
      if (svg && z && e.button === 0) {
        pan = { svg, z, x: e.clientX, y: e.clientY, cx: z.cx, cy: z.cy };
        svg.classList.add('panning');
        e.preventDefault();
      }
      return;
    }
    const svg = h.ownerSVGElement;
    svg._fixedBox = svg._box;
    drag = { svg, slot: svg.dataset.slot, point: h.dataset.point, mirror: svg.dataset.mirror === '1' };
    e.preventDefault();
  });
  window.addEventListener('pointermove', e => {
    if (pan) {
      const vb = pan.svg._box;
      const scale = Math.min(pan.svg.clientWidth / vb.w, pan.svg.clientHeight / vb.h);
      pan.z.cx = pan.cx - (e.clientX - pan.x) / scale;
      pan.z.cy = pan.cy - (e.clientY - pan.y) / scale;
      drawSlot(pan.svg);
      return;
    }
    if (!drag) return;
    const pt = drag.svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(drag.svg.getScreenCTM().inverse());
    const snap = v => Math.round(v * 8) / 8;           // snap to ⅛ in
    const key = pstate.projectId + ':' + drag.slot;
    (pstate.overrides[key] ||= {})[drag.point] = [snap(drag.mirror ? -p.x : p.x), snap(p.y)];
    drawSlot(drag.svg);
  });
  window.addEventListener('pointerup', () => {
    if (pan) { pan.svg.classList.remove('panning'); pan = null; return; }
    if (!drag) return;
    drag.svg._fixedBox = null;
    drag = null;
    savePattern();
    renderPattern();
  });
}

/* ---------- Saved clients ----------
   Clients live in this browser (localStorage "wdas-clients"). The first time,
   they are seeded from data.json → pattern.clients. "Download data.json"
   writes every client back into the file so they can be kept or moved.
   Measurements are always stored in inches. */
function loadClients() {
  const local = store.get('wdas-clients', null);
  const list = local ? Object.values(local) : (DATA.pattern.clients || []);
  clients = Object.fromEntries(list.filter(c => c && c.id && c.name).map(c => [c.id, c]));
}
function saveClients() {
  return store.set('wdas-clients', clients);
}
function clientNote(text) {
  $('#clientNote').textContent = text;
}
function markClientDirty(dirty) {
  clientDirty = dirty;
  $('#saveClient').classList.toggle('attention', dirty);
  if (dirty) clientNote(pstate.clientId ? 'Unsaved changes, click Save client to keep them.' : 'New client: enter a name, then click Save client.');
}
function renderClients() {
  const list = Object.values(clients).sort((a, b) => a.name.localeCompare(b.name));
  $('#clientSelect').innerHTML =
    `<option value="">— New client (unsaved) —</option>` +
    list.map(c => `<option value="${c.id}"${c.id === pstate.clientId ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
  $('#clientName').value = pstate.clientId ? clients[pstate.clientId].name : $('#clientName').value;
  $('#deleteClient').disabled = !pstate.clientId;
}
function selectClient(id) {
  pstate.clientId = id || null;
  if (id) {
    const c = clients[id];
    pstate.m = { ...mDefaults, ...c.m };
    $('#clientName').value = c.name;
    clientNote(`Loaded ${c.name}` + (c.updated ? ` · last saved ${new Date(c.updated).toLocaleString()}` : ''));
  } else {
    pstate.m = { ...mDefaults };
    $('#clientName').value = '';
    clientNote('New client: enter a name and measurements, then click Save client.');
  }
  clientDirty = false;
  $('#saveClient').classList.remove('attention');
  savePattern();
  renderClients(); renderInputs(); renderPattern();
}
function initClients() {
  if (pstate.clientId) {
    const savedM = { ...mDefaults, ...clients[pstate.clientId].m };
    const changed = Object.keys(savedM).some(k => Math.abs(savedM[k] - pstate.m[k]) > 1e-9);
    if (changed) markClientDirty(true); else clientNote(`Editing ${clients[pstate.clientId].name}`);
  }
  else clientNote(Object.keys(clients).length ? 'Pick a saved client, or enter a new one.' : 'No saved clients yet. Enter a name and measurements, then click Save client.');

  $('#clientSelect').onchange = e => {
    if (clientDirty && !confirm('Discard the unsaved measurement changes?')) {
      e.target.value = pstate.clientId || '';
      return;
    }
    selectClient(e.target.value);
  };
  $('#clientName').oninput = () => markClientDirty(true);

  $('#newClient').onclick = () => {
    if (clientDirty && !confirm('Discard the unsaved measurement changes?')) return;
    selectClient(null);
    $('#clientName').focus();
  };

  $('#saveClient').onclick = () => {
    const name = $('#clientName').value.trim();
    if (!name) { clientNote('Please enter a client name first.'); $('#clientName').focus(); return; }
    let id = pstate.clientId;
    if (!id) {
      const same = Object.values(clients).find(c => c.name.toLowerCase() === name.toLowerCase());
      if (same && !confirm(`A client called "${same.name}" already exists. Overwrite their measurements?`)) return;
      id = same ? same.id : 'c' + Date.now().toString(36);
    }
    clients[id] = { id, name, m: { ...pstate.m }, updated: new Date().toISOString() };
    pstate.clientId = id;
    const ok = saveClients();
    savePattern();
    clientDirty = false;
    $('#saveClient').classList.remove('attention');
    renderClients();
    clientNote(ok ? `Saved ${name} · ${new Date().toLocaleString()}`
                  : 'This browser blocked saving. Use "Download data.json" to keep the client.');
  };

  $('#deleteClient').onclick = () => {
    const c = clients[pstate.clientId];
    if (!c || !confirm(`Delete client "${c.name}"? This cannot be undone.`)) return;
    delete clients[c.id];
    saveClients();
    selectClient(null);
    clientNote(`Deleted ${c.name}.`);
  };
}

/* "Princess transformation" when a project is chosen: a soft glow at her feet,
   white / pale gold sparkles, rising fairy dust and a little twirl. */
function princessFx(card) {
  if (!card || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  card.querySelector('.fx-layer')?.remove();
  const fx = document.createElement('span');
  fx.className = 'fx-layer';
  const colors = ['#ffffff', '#fff6dc', '#ffffff', '#fbeec4'];   // white and pale gold
  let html = '<span class="fx-glow"></span>';
  for (let i = 0; i < 22; i++) {
    const ang = Math.random() * Math.PI * 2, dist = 40 + Math.random() * 70;
    const size = 6 + Math.random() * 10, delay = Math.random() * 0.35;
    html += `<span class="fx-spark" style="--dx:${(Math.cos(ang) * dist).toFixed(1)}px;--dy:${(Math.sin(ang) * dist - 20).toFixed(1)}px;` +
      `--s:${size.toFixed(1)}px;--d:${delay.toFixed(2)}s;--c:${colors[i % colors.length]};--r:${Math.round(Math.random() * 180)}deg"></span>`;
  }
  for (let i = 0; i < 10; i++) {   // little stars drifting upward like fairy dust
    html += `<span class="fx-dust" style="--x:${(10 + Math.random() * 80).toFixed(1)}%;--d:${(0.2 + Math.random() * 0.6).toFixed(2)}s;--h:${(60 + Math.random() * 90).toFixed(0)}px"></span>`;
  }
  fx.innerHTML = html;
  card.querySelector('.project-thumb').appendChild(fx);
  card.classList.remove('is-transforming'); void card.offsetWidth;
  card.classList.add('is-transforming');
  setTimeout(() => { fx.remove(); card.classList.remove('is-transforming'); }, 1700);
}

function renderProjectTabs() {
  $('#projectTabs').innerHTML = Object.entries(DATA.pattern.projects).map(([id, p]) =>
    `<button class="project-card${id === pstate.projectId ? ' active' : ''}" data-project="${id}">
      <span class="project-thumb"><img src="${esc(illusImage(id))}" alt="" loading="lazy"></span>
      <span class="project-name">${esc(p.name)}</span>
    </button>`).join('');
}
/* Option-row diagrams + the large front view + this project's card thumbnail. */
let optionGroups = [];
function setQOut(key, v) {
  const o = $(`[data-out="${key}"]`), def = project().options?.[key];
  if (o) o.textContent = `${Math.round(v * 100)}%${def?.from ? ' · ' + def.from : ''}`;
}
function renderSketches() {
  $$('.opt-illus[data-group]').forEach(fig => {
    const keys = optionGroups[+fig.dataset.group] || [];
    fig.innerHTML = illusSVG(pstate.projectId, keys);
  });
  const fp = $('#frontPreview');
  if (fp) fp.innerHTML = `<img src="${esc(illusImage(pstate.projectId))}" alt="">`;
}

/* Fractions drawn the same way everywhere (the ⅓ and ½ glyphs differ between fonts). */
const fracText = v => {
  const f = [[1, 3], [1, 2], [2, 3], [1, 4], [3, 4]].find(([a, b]) => Math.abs(v - a / b) < 0.01);
  return f ? `<span class="frac">${f[0]}/${f[1]}</span>` : String(v);
};
function renderInputs() {
  $$('.unit-switch button').forEach(b => b.classList.toggle('active', b.dataset.unit === pstate.unit));
  const step = pstate.unit === 'cm' ? 0.1 : 0.125;
  const field = (kind, key, label, value, o = {}, badge = '') => {
    const b = badge ? `<b class="opt-num">${badge}</b>` : '';
    const tip = o.tip ? ` title="${esc(o.tip)}"` : '';
    if (o.type === 'choice') {
      return `<div class="measure measure-choice"${tip}>
        <label>${b}${esc(label)}</label>
        <select data-kind="c" data-key="${key}">${o.choices.map(c =>
          `<option value="${esc(c.value)}"${c.value === value ? ' selected' : ''}>${esc(c.label)}</option>`).join('')}</select>
      </div>`;
    }
    if (o.control === 'range') {
      const [lo, hi] = qLimits(pstate.projectId, key), v = clampN(+value, lo, hi);
      return `<div class="measure measure-range">
        <label>${b}${esc(label)} <i>${fracText(lo)} – ${fracText(hi)}</i></label>
        <div class="range-wrap"><span>${fracText(lo)}</span>
          <input type="range" min="${lo}" max="${hi}" step="0.01" data-kind="o" data-raw="1" data-key="${key}" value="${v}">
          <span>${fracText(hi)}</span></div>
        <output data-out="${key}">${Math.round(v * 100)}% ${o.from ? '· ' + esc(o.from) : ''}</output>
      </div>`;
    }
    /* Options with a unit other than length (degrees, ratios) are never converted to cm. */
    const raw = o.unit && o.unit !== 'in';
    const unitTag = o.unit === 'deg' ? '°' : o.unit === 'ratio' ? '0–1' : '';
    return `<div class="measure"${tip}>
      <label>${b}${esc(label)} <i>${kind === 'm' ? esc(key) : unitTag || esc(o.note || '')}</i></label>
      <input type="number" step="${raw ? (o.step || 0.05) : step}" ${o.min != null ? `min="${o.min}"` : ''} ${o.max != null ? `max="${o.max}"` : ''}
        data-kind="${kind}" data-key="${key}"${raw ? ' data-raw="1"' : ''} value="${raw ? +(+value).toFixed(2) : +toUnit(value).toFixed(2)}">
    </div>`;
  };
  $('#measureGrid').innerHTML = DATA.pattern.measurements.map(m => field('m', m.id, m.label, pstate.m[m.id])).join('');
  const p = project();
  $('#optionsFor').textContent = p.name;
  /* showIf: { "dart": ["armhole"] } → only shown when that choice is picked. */
  const shown = o => !o.showIf || Object.entries(o.showIf).every(([k, v]) => [].concat(v).includes(optionValue(pstate.projectId, k)));
  /* Options in rows by "group"; each row has a diagram whose numbers match the fields. */
  const groups = [];
  for (const [k, o] of Object.entries(p.options || {})) {
    if (!shown(o)) continue;
    const name = o.group || 'Options';
    let g = groups.find(x => x.name === name);
    if (!g) groups.push(g = { name, items: [] });
    g.items.push([k, o]);
  }
  const ORDER = ['Bodice', 'Join line', 'Hem line', 'Skirt', 'Sleeve'];
  const rank = n => { const i = ORDER.indexOf(n); return i < 0 ? 99 : i; };
  groups.sort((a, b) => rank(a.name) - rank(b.name));
  $('#optionGrid').innerHTML = groups.map((g, gi) => `
    <div class="opt-row">
      <figure class="opt-illus" data-group="${gi}"></figure>
      <div class="opt-body">
        <div class="opt-row-title">${esc(g.name)}</div>
        <div class="opt-fields">${g.items.map(([k, o], i) => field('o', k, o.label, optionValue(pstate.projectId, k), o, i + 1)).join('')}</div>
      </div>
    </div>`).join('') || '<div class="small-note">No options for this project.</div>';
  optionGroups = groups.map(g => g.items.map(([k]) => k));
  renderSketches();
  if ($('#seamGrid')) $('#seamGrid').innerHTML = (DATA.pattern.seamAllowances || []).map(sa => field('s', sa.id, sa.label, saValue(sa.id))).join('');
}

/* Makers: slotId → function returning a drawable comp (re-run while dragging). */
let compMakers = {};
let mainList = [], summaryRows = [];

function visibleSlots() {
  const ids = mainList.map(m => m.id);
  return pstate.filter === 'all' || !ids.includes(pstate.filter) ? ids : [pstate.filter];
}

/* Collect this project's pieces. Builder projects make them in code; older
   projects list JSON pieces in "slots". The sleeve always goes to its own block. */
function collectPieces() {
  const p = project();
  compMakers = {}; mainList = []; summaryRows = [];
  let sleeve = null, error = null;
  if (p.builder) {
    try {
      const fn = BUILDERS[p.builder];
      if (!fn) throw new Error(`Unknown builder "${p.builder}"`);
      const r = fn(p);
      summaryRows = r.summary || [];
      for (const d of r.drafts || []) {
        compMakers[d.id] = d.make;
        mainList.push({ id: d.id, label: d.label, sub: d.sub, draft: true });
      }
      for (const c of r.pieces) {
        compMakers[c.id] = () => c;
        mainList.push({ id: c.id, label: c.slotLabel, sub: c.slot.cut });
      }
    } catch (err) { console.error(err); error = err; }
    const wantsSleeve = p.sleeve !== false && optionValue(pstate.projectId, 'sleeve') !== 'none';
    if (wantsSleeve && DATA.pattern.pieces.sleeve) sleeve = { id: 'sleeve', label: 'Sleeve', sub: 'CUT × 2 · mirror', piece: 'sleeve' };
  } else {
    for (const sd of DATA.pattern.slots || []) {
      const slot = p.slots?.[sd.id];
      if (!slot) continue;
      const item = { id: sd.id, label: sd.label, sub: `${DATA.pattern.pieces[slot.piece]?.name || slot.piece} · ${slot.cut || ''}` };
      if (sd.id === 'sleeve') { sleeve = item; continue; }
      compMakers[sd.id] = () => computeSlot(sd.id);
      mainList.push(item);
    }
  }
  if (sleeve) {
    compMakers.sleeve = sleeve.piece ? () => computePiece('sleeve', { key: 'sleeve', label: 'Sleeve', cut: 'CUT × 2' }) : () => computeSlot('sleeve');
  }
  return { sleeve, error };
}

const pieceCard = it => `<article class="piece-card${it.draft ? ' is-draft' : ''}">
      <header>
        <div><h4>${esc(it.label)}</h4><small>${esc(it.sub || '')}</small></div>
      </header>
      <svg data-slot="${it.id}" preserveAspectRatio="xMidYMid meet" aria-label="${esc(it.label)} pattern piece"></svg>
      <footer class="piece-tools">
        <button class="mini-btn" data-zoom="out" title="Zoom out 5%">−</button>
        <span class="zoom-level">100%</span>
        <button class="mini-btn" data-zoom="in" title="Zoom in 5%">＋</button>
        <button class="mini-btn" data-zoom="fit" title="Fit to window">⤢</button>
        <button class="mini-btn export" data-export="${it.id}">SVG</button>
      </footer>
    </article>`;

function renderPattern() {
  const p = project();
  const { sleeve, error } = collectPieces();

  const ids = visibleSlots();
  $('#pieceTabs').innerHTML = [{ id: 'all', label: 'All pieces' }, ...mainList].map(s =>
    `<button data-filter="${s.id}" class="${(ids.length > 1 ? 'all' : ids[0]) === s.id ? 'active' : ''}">${esc(s.label)}</button>`).join('');

  const grid = $('#pieceGrid');
  grid.classList.toggle('single', ids.length === 1);
  grid.innerHTML = error
    ? `<div class="piece-empty piece-error">Pattern error<br><code>${esc(error.message)}</code></div>`
    : mainList.filter(it => ids.includes(it.id)).map(pieceCard).join('');

  const sb = $('#sleeveBlock');
  if (sb) {
    sb.hidden = !sleeve;
    $('#sleeveGrid').innerHTML = sleeve ? pieceCard(sleeve) : '';
  }
  const comps = $$('svg[data-slot]', $('#patternPage')).map(drawSlot).filter(Boolean);
  renderCalcs(comps);
  renderSketches();
}

function renderCalcs(comps) {
  /* Each result, with a short note under it: what it is / where it is used. */
  const row = l => `<div class="calc-item"><div class="calc-row"><span>${esc(l.text)}</span><span>${fmtU(l.value)}</span></div>` +
    (l.note ? `<div class="calc-note">${esc(l.note)}</div>` : '') + '</div>';
  const seen = new Set();
  const groups = comps.filter(c => { const k = c.slot.piece ? c.slot.piece + (c.draft ? 'd' : '') : c.id; return !seen.has(k) && seen.add(k); }).map(c => `
    <details class="calc-group">
      <summary>${esc(c.slotLabel || c.piece.name)}</summary>
      ${c.labels.filter(l => l.value != null).map(row).join('')}
    </details>`);
  if (summaryRows.length) groups.unshift(`<details class="calc-group calc-summary" open><summary>Summary</summary>${summaryRows.map(row).join('')}</details>`);
  else if (groups.length) groups[0] = groups[0].replace('<details class="calc-group">', '<details class="calc-group" open>');
  $('#calcList').innerHTML = groups.join('');
}

/* Export pieces side by side at true scale (1 SVG unit = 1 inch). */
function exportDraft(slotIds) {
  const comps = slotIds.map(id => { try { return compMakers[id]?.(); } catch { return null; } }).filter(Boolean);
  if (!comps.length) return;
  let x = 0, h = 0, body = '';
  for (const c of comps) {
    const { inner, box } = pieceMarkup(c, { handles: false });
    body += `<g transform="translate(${n3(x - box.x)} ${n3(-box.y)})">${inner}</g>`;
    x += box.w + 1;
    h = Math.max(h, box.h);
  }
  const w = x - 1;
  const css = `.d-outline{fill:none;stroke:#2d373b;stroke-width:.03}.d-guide{fill:none;stroke:#8a9a9d;stroke-width:.015;stroke-dasharray:.15 .12}
.d-grain{fill:none;stroke:#8a9a9d;stroke-width:.02;stroke-dasharray:.6 .15 .1 .15}
.d-process{fill:none;stroke:#2f78a8;stroke-width:.03}.d-proc-cut{fill:none;stroke:#2f78a8;stroke-width:.025;stroke-dasharray:.2 .1}
.d-pmark{fill:#fff;stroke:#2f78a8;stroke-width:.02}.d-plabel{fill:#2f78a8;font-family:Arial,sans-serif}
.d-dart{fill:none;stroke:#c0565f;stroke-width:.025}.d-label{fill:#45707a;font-family:Arial,sans-serif}
.d-seam{fill:none;stroke:#d0342c;stroke-width:.025;stroke-dasharray:.01 .09;stroke-linecap:round;vector-effect:none}
.d-dim,.d-ext{stroke:#6d9eaa;stroke-width:.012}.d-ext{stroke-opacity:.6}
.d-dimtext{fill:#2d5f6b;font-family:Arial,sans-serif;text-anchor:middle;paint-order:stroke;stroke:#fff}
.d-mark{fill:#fff;stroke:#6d9eaa;stroke-width:.015}
.d-title{fill:#2d373b;opacity:.25;font-family:Georgia,serif;text-anchor:middle}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${n3(w)}in" height="${n3(h)}in" viewBox="0 0 ${n3(w)} ${n3(h)}"><style>${css}</style>${body}</svg>`;
  const who = pstate.clientId ? clients[pstate.clientId].name.trim().replace(/[^\p{L}\p{N}]+/gu, '-') + '-' : '';
  const name = `${who}${pstate.projectId}-${slotIds.length === 1 ? slotIds[0] : 'draft'}.svg`;
  download(name, svg, 'image/svg+xml');
}

/* =====================================================================
   PORTFOLIO
   ===================================================================== */
function initPortfolio() {
  let portfolio = store.get('maison-forme-portfolio', []);
  const readImage = file => new Promise(resolve => {
    if (!file) return resolve('');
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
  const render = () => {
    $('#portfolioGrid').innerHTML = portfolio.length
      ? portfolio.map((p, i) => `
        <article class="portfolio-card">
          <div class="portfolio-images">
            <img src="${p.sketch || ''}" alt="${esc(p.title)} sketch">
            <img src="${p.final || ''}" alt="${esc(p.title)} final look">
          </div>
          <div class="portfolio-card-body">
            <h3>${esc(p.title)}</h3>
            <p>${esc(p.description)}</p>
            <button class="pill" data-remove-project="${i}">Remove</button>
          </div>
        </article>`).join('')
      : '<div class="pattern-card"><div class="panel-kicker">No projects yet</div><h2>Your archive starts here.</h2><p>Add a sketch and final look above to create your first portfolio card.</p></div>';
  };
  render();
  $('#addProject').onclick = async () => {
    const sketch = await readImage($('#sketchUpload').files[0]);
    const final = await readImage($('#finalUpload').files[0]);
    portfolio.unshift({
      title: $('#projectTitle').value || 'Untitled study',
      description: $('#projectDescription').value || '',
      sketch, final
    });
    store.set('maison-forme-portfolio', portfolio);
    render();
  };
  $('#portfolioGrid').onclick = e => {
    const btn = e.target.closest('[data-remove-project]');
    if (!btn) return;
    portfolio.splice(+btn.dataset.removeProject, 1);
    store.set('maison-forme-portfolio', portfolio);
    render();
  };
}
