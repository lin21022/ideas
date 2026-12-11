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
    home: ['Prologue', 'Dreams Begin Here'],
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
     [0.42, 'rgba(70,95,115,.10)'], [0.52, 'rgba(255,255,255,.28)'], [0.6, 'rgba(255,255,255,0)'],
     [0.78, 'rgba(70,95,115,.08)'], [0.9, 'rgba(255,255,255,.2)'], [1, 'rgba(255,255,255,0)']]
      .forEach(([o, c]) => sweep.addColorStop(o, c));
    g.fillStyle = sweep;
    g.fillRect(0, 0, W, H);
    const folds = g.createLinearGradient(0, 0, W, 0);
    for (let i = 0; i <= 14; i++) folds.addColorStop(i / 14, i % 2 ? 'rgba(255,255,255,.12)' : 'rgba(70,95,115,.025)');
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
    shade.addColorStop(1, 'rgba(0,0,0,.05)');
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
const optionValue = (pid, key) => pstate.opts[pid]?.[key] ?? DATA.pattern.projects[pid].options[key].value;
const saValue = id => pstate.sa[id] ?? (DATA.pattern.seamAllowances || []).find(s => s.id === id)?.default ?? 0;
const savePattern = () => store.set('wdas-pattern', pstate);

function baseScope() {
  const s = { ...HELPERS, ...pstate.m };
  for (const sa of DATA.pattern.seamAllowances || []) s[sa.id] = saValue(sa.id);
  for (const [k, e] of Object.entries(DATA.pattern.derived || {})) s[k] = evalExpr(e, s, 'derived.' + k);
  for (const k of Object.keys(project().options || {})) s[k] = optionValue(pstate.projectId, k);
  return s;
}

/* Compute one slot (front / backLeft / …) of the current project. */
function computeSlot(slotId) {
  const slot = project().slots[slotId];
  if (!slot) return null;
  const piece = DATA.pattern.pieces[slot.piece];
  if (!piece) throw new Error(`Piece "${slot.piece}" is not defined in pattern.pieces`);
  const where = slot.piece;
  const scope = baseScope();
  for (const [k, e] of Object.entries(piece.vars || {})) scope[k] = evalExpr(e, scope, `${where}.vars.${k}`);
  const P = {};
  scope.P = P;
  const ov = pstate.overrides[pstate.projectId + ':' + slotId] || {};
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
    always: !!l.always
  }));
  const slotDef = DATA.pattern.slots.find(s => s.id === slotId);
  const comp = { slotId, slotLabel: slotDef?.label || slotId, slot, piece, P, labels, m: slot.mirror ? -1 : 1 };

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
  const pts = Object.values(comp.P).map(p => [p.x * m, p.y]);
  let minX = Math.min(...pts.map(p => p[0])), maxX = Math.max(...pts.map(p => p[0]));
  let minY = Math.min(...pts.map(p => p[1])), maxY = Math.max(...pts.map(p => p[1]));
  const fs = Math.min(0.6, Math.max(0.26, Math.max(maxY - minY, (maxX - minX) * 1.4) / 62));
  const grow = (x, y) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); };

  /* Formula labels (optional) and plain text labels marked "always". */
  const labels = comp.labels.filter(l => show.formulas || l.always).map(l => {
    const x = l.x * m, anchor = mirroredAnchor(l.anchor, m), txt = labelText(l);
    const w = txt.length * fs * 0.52;
    const x0 = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
    grow(x0, l.y - fs); grow(x0 + w, l.y + fs * 0.3);
    return `<text class="d-label" x="${n3(x)}" y="${n3(l.y)}" font-size="${n3(fs)}" text-anchor="${anchor}">${esc(txt)}</text>`;
  }).join('');

  /* Guides and darts, then the outline (stitch line), then the seam line (cut line). */
  const paths = comp.piece.paths.map(p => `<path class="d-${p.style}" d="${buildPath(p.d, comp)}"/>`).join('');
  const outline = comp.outlineD ? `<path class="d-outline" d="${buildPath(comp.outlineD, comp)}"/>` : '';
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

  const cx = (Math.min(...pts.map(p => p[0])) + Math.max(...pts.map(p => p[0]))) / 2;
  const cyTop = Math.min(...pts.map(p => p[1])), cyBot = Math.max(...pts.map(p => p[1]));
  const cy = cyTop + (cyBot - cyTop) * 0.62;
  const title = `<text class="d-title" x="${n3(cx)}" y="${n3(cy)}" font-size="${n3(fs * 2)}">${esc(comp.slotLabel.toUpperCase())}</text>` +
    (comp.slot.cut ? `<text class="d-title d-cut" x="${n3(cx)}" y="${n3(cy + fs * 1.6)}" font-size="${n3(fs * 1.1)}">${esc(comp.slot.cut)}</text>` : '');

  const handleMarkup = handles
    ? (comp.piece.handles || []).filter(h => comp.P[h]).map(h => {
        const p = comp.P[h];
        return `<circle class="d-handle${p.moved ? ' moved' : ''}" data-point="${h}" cx="${n3(p.x * m)}" cy="${n3(p.y)}" r="${n3(fs * 0.38)}"><title>${h}</title></circle>`;
      }).join('')
    : '';

  const pad = 0.5;
  return {
    inner: title + paths + seam + outline + marks + dims + labels + handleMarkup,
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
    const comp = computeSlot(slotId);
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
    pstate.projectId = b.dataset.project;
    pstate.filter = 'all';
    savePattern();
    renderProjectTabs(); renderInputs(); renderPattern();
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
  $('#patternPage').addEventListener('input', e => {
    const inp = e.target;
    if (!inp.dataset.key) return;
    const v = parseFloat(inp.value);
    if (!Number.isFinite(v)) return;
    if (inp.dataset.kind === 'm') { pstate.m[inp.dataset.key] = fromUnit(v); markClientDirty(true); }
    else if (inp.dataset.kind === 's') pstate.sa[inp.dataset.key] = fromUnit(v);
    else (pstate.opts[pstate.projectId] ||= {})[inp.dataset.key] = fromUnit(v);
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
      for (const k of Object.keys(p.options || {})) p.options[k].value = +(+optionValue(pid, k)).toFixed(3);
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
  $('#pieceGrid').addEventListener('wheel', e => {
    const svg = e.target.closest('svg[data-slot]');
    if (!svg || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const z = zoomState[pstate.projectId + ':' + svg.dataset.slot];
    setZoom(svg, (z?.k || 1) * Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.01), svgPoint(svg, e));
  }, { passive: false });
  $('#pieceGrid').addEventListener('click', e => {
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
  $('#pieceGrid').addEventListener('dblclick', e => {
    const svg = e.target.closest('svg[data-slot]');
    if (svg && !e.target.closest('.d-handle')) setZoom(svg, 1);
  });

  $('#pieceGrid').addEventListener('pointerdown', e => {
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

function renderProjectTabs() {
  $('#projectTabs').innerHTML = Object.entries(DATA.pattern.projects).map(([id, p]) =>
    `<button class="chip${id === pstate.projectId ? ' active' : ''}" data-project="${id}">${esc(p.name)}</button>`).join('');
}

function renderInputs() {
  $$('.unit-switch button').forEach(b => b.classList.toggle('active', b.dataset.unit === pstate.unit));
  const step = pstate.unit === 'cm' ? 0.1 : 0.125;
  const field = (kind, key, label, value) => `
    <div class="measure">
      <label>${esc(label)} <i>${kind === 'm' ? esc(key) : ''}</i></label>
      <input type="number" step="${step}" data-kind="${kind}" data-key="${key}" value="${+toUnit(value).toFixed(2)}">
    </div>`;
  $('#measureGrid').innerHTML = DATA.pattern.measurements.map(m => field('m', m.id, m.label, pstate.m[m.id])).join('');
  const p = project();
  $('#optionsFor').textContent = p.name;
  $('#optionGrid').innerHTML = Object.entries(p.options || {}).map(([k, o]) =>
    field('o', k, o.label, optionValue(pstate.projectId, k))).join('') || '<div class="small-note">No options for this project.</div>';
  if ($('#seamGrid')) $('#seamGrid').innerHTML = (DATA.pattern.seamAllowances || []).map(sa => field('s', sa.id, sa.label, saValue(sa.id))).join('');
}

function visibleSlots() {
  const ids = DATA.pattern.slots.map(s => s.id);
  return pstate.filter === 'all' ? ids : ids.filter(id => id === pstate.filter);
}

function renderPattern() {
  const p = project();
  $('#patternProjectName').textContent = p.name;
  $('#patternProjectDesc').textContent = p.description || '';

  $('#pieceTabs').innerHTML = [{ id: 'all', label: 'All pieces' }, ...DATA.pattern.slots].map(s =>
    `<button data-filter="${s.id}" class="${s.id === pstate.filter ? 'active' : ''}${s.id !== 'all' && !p.slots[s.id] ? ' unused' : ''}">${esc(s.label)}</button>`).join('');

  const slots = visibleSlots();
  const grid = $('#pieceGrid');
  grid.classList.toggle('single', slots.length === 1);
  grid.innerHTML = slots.map(id => {
    const def = DATA.pattern.slots.find(s => s.id === id);
    const slot = p.slots[id];
    if (!slot) {
      return `<article class="piece-card"><header><div><h4>${esc(def.label)}</h4><small>Not used</small></div></header>
        <div class="piece-empty">This project has no ${esc(def.label.toLowerCase())} piece.</div></article>`;
    }
    const pieceName = DATA.pattern.pieces[slot.piece]?.name || slot.piece;
    return `<article class="piece-card">
      <header>
        <div><h4>${esc(def.label)}</h4><small>${esc(pieceName)} · ${esc(slot.cut || '')}</small></div>
      </header>
      <svg data-slot="${id}" preserveAspectRatio="xMidYMid meet" aria-label="${esc(def.label)} pattern piece"></svg>
      <footer class="piece-tools">
        <button class="mini-btn" data-zoom="out" title="Zoom out 5%">−</button>
        <span class="zoom-level">100%</span>
        <button class="mini-btn" data-zoom="in" title="Zoom in 5%">＋</button>
        <button class="mini-btn" data-zoom="fit" title="Fit to window">⤢</button>
        <button class="mini-btn export" data-export="${id}">SVG</button>
      </footer>
    </article>`;
  }).join('');

  const comps = $$('svg[data-slot]', grid).map(drawSlot).filter(Boolean);
  $$('[data-export]', grid).forEach(b => (b.onclick = () => exportDraft([b.dataset.export])));
  renderCalcs(comps);
}

function renderCalcs(comps) {
  try {
    const s = baseScope();
    $('#derivedNote').innerHTML = 'Formulas come from <code>data.json</code> → <code>pattern.pieces</code>. ' +
      (DATA.pattern.derivedNotes || []).map(d => `<br><strong>${esc(d.label)}</strong>: ${fmtU(evalExpr(d.expr, s, 'derivedNotes'))}`).join('');
  } catch (err) {
    $('#derivedNote').textContent = err.message;
  }
  /* Back-left and back-right share numbers, so list each piece type once. */
  const seen = new Set();
  $('#calcList').innerHTML = comps.filter(c => !seen.has(c.slot.piece) && seen.add(c.slot.piece)).map((c, i) => `
    <details class="calc-group"${i === 0 ? ' open' : ''}>
      <summary>${esc(c.piece.name)}</summary>
      ${c.labels.filter(l => l.value != null).map(l =>
        `<div class="calc-row"><span>${esc(l.text)}</span><span>${fmtU(l.value)}</span></div>`).join('')}
    </details>`).join('');
}

/* Export pieces side by side at true scale (1 SVG unit = 1 inch). */
function exportDraft(slotIds) {
  const p = project();
  const comps = slotIds.filter(id => p.slots[id]).map(id => { try { return computeSlot(id); } catch { return null; } }).filter(Boolean);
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