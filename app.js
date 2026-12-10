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
    DATA = await res.json();
  } catch (err) {
    console.error(err);
    document.body.insertAdjacentHTML('afterbegin',
      '<div class="load-error">Could not load <code>data.json</code>. Open this folder with a local server ' +
      '(for example VS Code Live Server). Browsers block JSON loading from file://.</div>');
    return;
  }
  initNav();
  initDesign();
  initPattern();
  initPortfolio();
}

/* =====================================================================
   NAVIGATION
   ===================================================================== */
function initNav() {
  const labels = { home: 'Home', pattern: 'Pattern making', design: 'Fashion design', portfolio: 'Portfolio' };
  const goTo = tab => {
    $$('.nav button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    Object.keys(labels).forEach(name => $('#' + name + 'Page').classList.toggle('hidden', name !== tab));
    $('#crumbLabel').textContent = labels[tab];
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
  const [cropX, cropY, W, H] = D.canvas.crop;
  const canvas = $('#lookCanvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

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
      <div class="control-label">${esc(c.label)} ${esc(c.en || '')}${c.note ? ` <small class="control-note">${esc(c.note)}</small>` : ''}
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

  /* ---------- Image loading ---------- */
  const images = new Map();
  const loadImg = src => {
    if (!images.has(src)) {
      images.set(src, new Promise(resolve => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => { console.warn('Missing image:', src); resolve(null); };
        im.src = src;
      }));
    }
    return images.get(src);
  };

  /* ---------- Material effects ---------- */
  const scratch = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; });
  const tile = (size, draw) => { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size); return c; };
  const noiseTile = tile(96, (g, s) => {
    const d = g.createImageData(s, s);
    for (let i = 0; i < d.data.length; i += 4) {
      const v = Math.random() < 0.5 ? 0 : 255;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
      d.data[i + 3] = Math.random() * 22;
    }
    g.putImageData(d, 0, 0);
  });
  const meshTile = tile(6, (g, s) => {
    g.strokeStyle = 'rgba(255,255,255,.45)';
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, 0.5); g.lineTo(s, 0.5); g.moveTo(0.5, 0); g.lineTo(0.5, s); g.stroke();
  });

  function applyMaterial(g, effect) {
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
      g.fillStyle = g.createPattern(meshTile, 'repeat');
      g.globalAlpha = 0.35;
      g.fillRect(0, 0, W, H);
    } else if (effect === 'matte') {
      /* Flat colour with a fine grain and no shine. */
      g.fillStyle = g.createPattern(noiseTile, 'repeat');
      g.fillRect(0, 0, W, H);
      const shade = g.createLinearGradient(0, 0, 0, H);
      shade.addColorStop(0, 'rgba(0,0,0,0)');
      shade.addColorStop(1, 'rgba(0,0,0,.08)');
      g.fillStyle = shade;
      g.fillRect(0, 0, W, H);
    }
    g.restore();
  }

  /* Colour + material inside one element's mask (and its shading, for skirts). */
  function paintFill(mask, shade, hex, effect, shadeAlpha = 1) {
    const c = scratch[0], g = c.getContext('2d');
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.clearRect(0, 0, W, H);
    g.drawImage(mask, -cropX, -cropY);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = hex;
    g.fillRect(0, 0, W, H);
    if (shade) {
      g.globalCompositeOperation = 'multiply';
      g.globalAlpha = Math.max(0, Math.min(1, shadeAlpha));   /* lighter shading for light colours */
      g.drawImage(shade, -cropX, -cropY);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(mask, -cropX, -cropY);
    }
    g.globalCompositeOperation = 'source-over';
    applyMaterial(g, effect);
    return c;
  }

  /* ---------- Draw the look ---------- */
  let renderToken = 0;
  async function renderLook() {
    const token = ++renderToken;
    const preset = syncControls();
    const mat = material(), col = color();
    const layers = D.drawOrder.map(id => itemOf(id)).filter(Boolean);
    const files = [D.model];
    layers.forEach(it => {
      files.push(it.files + '-lines.png');
      if (it.fill !== false) files.push(it.files + '-mask.png');
      if (it.shaded) files.push(it.files + '-shade.png');
    });
    const loaded = Object.fromEntries(await Promise.all(files.map(async f => [f, await loadImg(f)])));
    if (token !== renderToken) return;          // a newer choice arrived while loading

    ctx.clearRect(0, 0, W, H);
    if (showModel && loaded[D.model]) ctx.drawImage(loaded[D.model], -cropX, -cropY);
    for (const it of layers) {
      const mask = loaded[it.files + '-mask.png'];
      if (it.fill !== false && mask) {
        const fill = paintFill(mask, loaded[it.files + '-shade.png'], col.hex, mat.effect,
          (col.shade ?? 1) * (it.shadeStrength ?? 1));
        ctx.globalAlpha = mat.effect === 'tulle' ? (mat.opacity ?? 0.58) : 1;
        ctx.drawImage(fill, 0, 0);
        ctx.globalAlpha = 1;
      }
      const lines = loaded[it.files + '-lines.png'];
      if (lines) ctx.drawImage(lines, -cropX, -cropY);
    }

    const parts = cats.map(c => itemOf(c.id)?.name).filter(Boolean);
    $('#canvasTag').textContent = `${mat.en || mat.name} · ${col.name}`;
    $('#lookTitle').textContent = preset ? preset.name : 'Custom look';
    $('#lookSubtitle').textContent = preset ? preset.en : `${col.name}${mat.name} · ${parts.length} elements`;
    $('#descTitle').textContent = `${col.name} · ${mat.name}`;
    $('#description').textContent = parts.join('、') + '。';
    $('#canvasCard').style.background = `linear-gradient(135deg,#d9e1df 0%,#f5fafb 45%,${col.hex} 160%)`;
  }

  renderLook();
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
  PI: Math.PI, lerp: (a, b, t) => a + (b - a) * t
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
  overrides: {},  // "projectId:slotId" -> { pointName: [x, y] }
  clientId: null  // id of the saved client being edited (null = new / unsaved)
};
let mDefaults = {};
let clients = {};   // id -> { id, name, m: {B: 34.6, ...}, updated }
let clientDirty = false;
let drag = null;

const toUnit = v => (pstate.unit === 'cm' ? v * 2.54 : v);
const fromUnit = v => (pstate.unit === 'cm' ? v / 2.54 : v);
const fmtU = v => toUnit(v).toFixed(pstate.unit === 'cm' ? 1 : 2).replace(/\.?0+$/, '') + ' ' + pstate.unit;
const n3 = v => +v.toFixed(3);

const project = () => DATA.pattern.projects[pstate.projectId];
const optionValue = (pid, key) => pstate.opts[pid]?.[key] ?? DATA.pattern.projects[pid].options[key].value;
const savePattern = () => store.set('wdas-pattern', pstate);

function baseScope() {
  const s = { ...HELPERS, ...pstate.m };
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
  const scope = baseScope();
  for (const [k, e] of Object.entries(piece.vars || {})) scope[k] = evalExpr(e, scope, `${slot.piece}.vars.${k}`);
  const P = {};
  scope.P = P;
  const ov = pstate.overrides[pstate.projectId + ':' + slotId] || {};
  for (const [name, [ex, ey]] of Object.entries(piece.points)) {
    P[name] = ov[name]
      ? { x: ov[name][0], y: ov[name][1], moved: true }
      : { x: evalExpr(ex, scope, `${slot.piece}.points.${name}.x`), y: evalExpr(ey, scope, `${slot.piece}.points.${name}.y`) };
  }
  const labels = (piece.labels || []).map((l, i) => ({
    text: l.text,
    value: l.value != null ? evalExpr(l.value, scope, `${slot.piece}.labels[${i}]`) : null,
    x: evalExpr(l.x, scope, `${slot.piece}.labels[${i}].x`),
    y: evalExpr(l.y, scope, `${slot.piece}.labels[${i}].y`),
    anchor: l.anchor || 'middle'
  }));
  const slotDef = DATA.pattern.slots.find(s => s.id === slotId);
  return { slotId, slotLabel: slotDef?.label || slotId, slot, piece, P, labels, m: slot.mirror ? -1 : 1 };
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
function pieceMarkup(comp, { handles = true } = {}) {
  const pts = Object.values(comp.P).map(p => [p.x * comp.m, p.y]);
  let minX = Math.min(...pts.map(p => p[0])), maxX = Math.max(...pts.map(p => p[0]));
  let minY = Math.min(...pts.map(p => p[1])), maxY = Math.max(...pts.map(p => p[1]));
  const fs = Math.min(0.6, Math.max(0.26, Math.max(maxY - minY, (maxX - minX) * 1.4) / 62));

  const labels = comp.labels.map(l => {
    const x = l.x * comp.m, anchor = mirroredAnchor(l.anchor, comp.m), txt = labelText(l);
    const w = txt.length * fs * 0.52;
    const x0 = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
    minX = Math.min(minX, x0); maxX = Math.max(maxX, x0 + w);
    minY = Math.min(minY, l.y - fs); maxY = Math.max(maxY, l.y + fs * 0.3);
    return `<text class="d-label" x="${n3(x)}" y="${n3(l.y)}" font-size="${n3(fs)}" text-anchor="${anchor}">${esc(txt)}</text>`;
  }).join('');

  const paths = comp.piece.paths.map(p => `<path class="d-${p.style}" d="${buildPath(p.d, comp)}"/>`).join('');

  const outlinePts = pts;
  const cx = (Math.min(...outlinePts.map(p => p[0])) + Math.max(...outlinePts.map(p => p[0]))) / 2;
  const cyTop = Math.min(...outlinePts.map(p => p[1])), cyBot = Math.max(...outlinePts.map(p => p[1]));
  const cy = cyTop + (cyBot - cyTop) * 0.62;
  const title = `<text class="d-title" x="${n3(cx)}" y="${n3(cy)}" font-size="${n3(fs * 2)}">${esc(comp.slotLabel.toUpperCase())}</text>` +
    (comp.slot.cut ? `<text class="d-title d-cut" x="${n3(cx)}" y="${n3(cy + fs * 1.6)}" font-size="${n3(fs * 1.1)}">${esc(comp.slot.cut)}</text>` : '');

  const handleMarkup = handles
    ? (comp.piece.handles || []).filter(h => comp.P[h]).map(h => {
        const p = comp.P[h];
        return `<circle class="d-handle${p.moved ? ' moved' : ''}" data-point="${h}" cx="${n3(p.x * comp.m)}" cy="${n3(p.y)}" r="${n3(fs * 0.38)}"><title>${h}</title></circle>`;
      }).join('')
    : '';

  const pad = 0.6;
  return {
    inner: title + paths + labels + handleMarkup,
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

/* Draw one slot into its <svg>. A fixed viewBox is kept while dragging. */
function drawSlot(svg) {
  const slotId = svg.dataset.slot;
  try {
    const comp = computeSlot(slotId);
    const { inner, box } = pieceMarkup(comp);
    const vb = svg._fixedBox || box;
    svg._box = vb;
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
function initPattern() {
  const PD = DATA.pattern;
  const saved = store.get('wdas-pattern', {});
  const defaults = mDefaults = Object.fromEntries(PD.measurements.map(m => [m.id, m.default]));
  pstate.m = { ...defaults, ...(saved.m || {}) };
  loadClients();
  pstate.clientId = clients[saved.clientId] ? saved.clientId : null;
  pstate.opts = saved.opts || {};
  pstate.overrides = saved.overrides || {};
  pstate.unit = saved.unit === 'cm' ? 'cm' : 'in';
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
    else (pstate.opts[pstate.projectId] ||= {})[inp.dataset.key] = fromUnit(v);
    savePattern();
    renderPattern();
  });

  $('#resetMeasurements').onclick = () => {
    /* With a client selected, go back to that client's last saved values. */
    pstate.m = pstate.clientId ? { ...defaults, ...clients[pstate.clientId].m } : { ...defaults };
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
  $('#pieceGrid').addEventListener('pointerdown', e => {
    const h = e.target.closest('.d-handle');
    if (!h) return;
    const svg = h.ownerSVGElement;
    svg._fixedBox = svg._box;
    drag = { svg, slot: svg.dataset.slot, point: h.dataset.point, mirror: svg.dataset.mirror === '1' };
    e.preventDefault();
  });
  window.addEventListener('pointermove', e => {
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
        <div><h4>${esc(def.label)}</h4><small>${esc(pieceName)}${slot.mirror ? ' · mirrored' : ''} · ${esc(slot.cut || '')}</small></div>
        <button class="mini-btn" data-export="${id}">SVG</button>
      </header>
      <svg data-slot="${id}" preserveAspectRatio="xMidYMid meet" aria-label="${esc(def.label)} pattern piece"></svg>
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
