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
  const state = { ...D.defaults };

  /* Concept cards */
  $('#conceptGrid').innerHTML = Object.entries(D.concepts).map(([id, c], i) => `
    <article class="concept-card${id === state.concept ? ' selected' : ''}" data-concept="${id}" style="--card-color:${c.color}">
      <span class="index">${String(i + 1).padStart(2, '0')}</span>
      <div class="mini-shape"></div>
      <div class="eyebrow">Concept study</div>
      <h4>${esc(c.name)}</h4>
      <p>${esc(c.blurb)}</p>
    </article>`).join('');

  /* Chip groups + construction modules */
  const chipRow = (id, options) => `<div class="chips" data-control="${id}">${options.map(o =>
    `<button class="chip${o === state[id] ? ' active' : ''}" data-value="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
  $('#designControls').innerHTML =
    D.chipGroups.map(g => `
      <div class="control-group">
        <div class="control-label">${esc(g.label)} <span data-value-for="${g.id}">${esc(state[g.id])}</span></div>
        ${chipRow(g.id, g.options)}
      </div>`).join('') +
    `<div class="control-group">
       <div class="control-label">Construction modules</div>
       ${D.modules.map(m => `
         <div class="module-row">
           <div class="module-label">${esc(m.label)} <span data-value-for="${m.id}">${esc(state[m.id])}</span></div>
           ${chipRow(m.id, m.options)}
         </div>`).join('')}
     </div>`;

  /* Swatches */
  $('#swatches').innerHTML = D.palette.map(c =>
    `<button class="swatch${c === state.color ? ' active' : ''}" style="background:${c}" data-color="${c}" aria-label="${c}"></button>`).join('');

  $('#volume').value = state.volume;
  $('#volumeValue').textContent = state.volume + '%';

  const setChoice = (key, value) => {
    state[key] = value;
    $$(`.chips[data-control="${key}"] .chip`).forEach(c => c.classList.toggle('active', c.dataset.value === value));
    const lbl = $(`[data-value-for="${key}"]`);
    if (lbl) lbl.textContent = value;
  };
  const setConcept = id => {
    state.concept = id;
    state.color = D.concepts[id].color;
    $$('.concept-card').forEach(c => c.classList.toggle('selected', c.dataset.concept === id));
    $$('.swatch').forEach(s => s.classList.toggle('active', s.dataset.color === state.color));
  };

  $('#designPanel').addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (chip) { setChoice(chip.closest('.chips').dataset.control, chip.dataset.value); renderLook(); return; }
    const sw = e.target.closest('.swatch');
    if (sw) {
      state.color = sw.dataset.color;
      $$('.swatch').forEach(s => s.classList.toggle('active', s === sw));
      renderLook();
    }
  });
  $('#conceptGrid').addEventListener('click', e => {
    const card = e.target.closest('.concept-card');
    if (card) { setConcept(card.dataset.concept); renderLook(); }
  });
  $('#volume').oninput = e => {
    state.volume = +e.target.value;
    $('#volumeValue').textContent = state.volume + '%';
    renderLook();
  };
  $$('.view-toggle button').forEach(btn => (btn.onclick = () => {
    $$('.view-toggle button').forEach(b => b.classList.toggle('active', b === btn));
    state.view = btn.dataset.view;
    $('#look').style.filter = state.view === 'detail' ? 'saturate(1.35) contrast(1.05)' : state.view === 'flat' ? 'grayscale(.7) contrast(1.1)' : '';
  }));

  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  $('#randomBtn').onclick = () => {
    setConcept(pick(Object.keys(D.concepts)));
    [...D.chipGroups, ...D.modules].filter(g => g.id !== 'garment').forEach(g => setChoice(g.id, pick(g.options)));
    state.volume = Math.floor(25 + Math.random() * 65);
    $('#volume').value = state.volume;
    $('#volumeValue').textContent = state.volume + '%';
    renderLook();
  };
  $('#saveBtn').onclick = () => {
    $('#savedState').textContent = store.set('maison-forme-design', state) ? 'Saved locally' : 'Storage unavailable';
  };

  function renderLook() {
    const c = D.concepts[state.concept], vol = +state.volume, hue = state.color;
    const wide = D.silhouetteWidth[state.silhouette] ?? 120;
    const fill = `url(#${D.fabricFill[state.fabric] || 'cloth'})`;
    const L = 160 - wide / 2, R = 160 + wide / 2;

    const collar = {
      'V-neck': '<path d="M132 87 L160 116 L188 87"/>',
      'Square': '<path d="M134 87 L134 108 L186 108 L186 87"/>',
      'Round': '<path d="M132 88 Q160 108 188 88"/>',
      'Sweetheart': '<path d="M132 88 Q146 106 160 97 Q174 106 188 88"/>'
    }[state.collar] || '';
    const sleeve = {
      'Long sleeve': '<path d="M130 105 L108 132 L102 220"/><path d="M190 105 L212 132 L218 220"/>',
      'Short sleeve': '<path d="M130 105 L108 132 L113 160"/><path d="M190 105 L212 132 L207 160"/>',
      'Sleeveless': ''
    }[state.sleeve] || '';
    const detail = {
      'Bow tie': `<path d="M160 124 l-18 -9 l3 18 Z M160 124 l18 -9 l-3 18 Z" fill="${hue}" stroke="#6b565b" stroke-width="1.5"/>`,
      'Belt': `<path d="M${L + 4} 243 H${R - 4}" stroke="#4d4447" stroke-width="7" opacity=".75"/><rect x="152" y="236" width="16" height="14" fill="none" stroke="#edf5f6" stroke-width="2"/>`,
      'Buttons': [130, 160, 190, 220].map(y => `<circle cx="160" cy="${y}" r="3.2" fill="#edf5f6" stroke="#6b565b"/>`).join(''),
      'None': ''
    }[state.detail] || '';
    const skirt = {
      'Pleated': '<g stroke="#fff" fill="none" opacity=".55">' + [0, 1, 2, 3, 4, 5].map(i => `<path d="M${110 + i * 20} 250 L${160 - wide + i * (wide * 2 / 5)} 465"/>`).join('') + '</g>',
      'Straight': `<path d="M${L} 250 L${160 - wide + 20} 465 M${R} 250 L${160 + wide - 20} 465" stroke="#fff" opacity=".4"/>`,
      'Gathered': '<g stroke="#fff" fill="none" opacity=".38">' + [0, 1, 2, 3, 4].map(i => `<path d="M${115 + i * 22} 250 Q${125 + i * 18} 330 ${160 - wide + 20 + i * ((wide * 2 - 40) / 4)} 465"/>`).join('') + '</g>'
    }[state.skirt] || '';

    $('#look').innerHTML = `<svg viewBox="0 0 320 540">
      <defs>
        <linearGradient id="cloth" x1="0" x2="1"><stop stop-color="${hue}"/><stop offset=".5" stop-color="#edf5f6"/><stop offset="1" stop-color="${hue}"/></linearGradient>
        <pattern id="soft" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="${hue}"/><path d="M0 0L12 12M-3 9L3 15M9-3L15 3" stroke="#fff" opacity=".27"/></pattern>
        <pattern id="tweed" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="${hue}"/><path d="M0 1h8M0 5h8M1 0v8M5 0v8" stroke="#fff" opacity=".2"/></pattern>
      </defs>
      <g stroke="#4d4447" stroke-width="2" stroke-linecap="round" fill="none">
        <path d="M132 82 Q160 68 188 82"/>${sleeve}<path d="M160 105 L160 244" opacity=".35"/>
      </g>
      <path d="M131 88 Q160 75 189 88 L205 137 Q${160 + wide / 3} 184 ${R} 245 L${160 + wide} 466 Q160 500 ${160 - wide} 466 L${L} 245 Q${160 - wide / 3} 184 115 137 Z" fill="${fill}" stroke="#6b565b" stroke-width="2"/>
      <g stroke="#4d4447" stroke-width="2" stroke-linecap="round" fill="none">${collar}</g>
      ${detail}
      <path d="M119 140 Q160 164 201 140" fill="none" stroke="#fff" stroke-width="4" opacity=".55"/>
      <path d="M${160 - wide} 465 Q160 ${480 + vol / 5} ${160 + wide} 465" fill="none" stroke="#785d64" stroke-width="3"/>
      ${skirt}
      <path d="M132 470 L124 526 M188 470 L196 526" stroke="#4d4447" stroke-width="2"/>
      <path d="M118 528h25M177 528h25" stroke="#4d4447" stroke-width="3"/>
    </svg>`;

    $('#canvasTag').textContent = c.tag;
    $('#lookTitle').textContent = c.title;
    $('#lookSubtitle').textContent = c.subtitle;
    $('#descTitle').textContent = c.descTitle;
    const extras = [
      `${state.collar} neckline`,
      state.sleeve.toLowerCase(),
      `${state.skirt.toLowerCase()} skirt`,
      state.detail === 'None' ? null : `${state.detail.toLowerCase()} detail`
    ].filter(Boolean);
    $('#description').textContent = `${c.description} ${state.garment} in ${state.fabric.toLowerCase()}, ${state.silhouette}: ${extras.join(', ')}.`;
    $('#canvasCard').style.background = `linear-gradient(135deg,#d9e1df 0%,#f5fafb 45%,${c.color} 140%)`;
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
  overrides: {}   // "projectId:slotId" -> { pointName: [x, y] }
};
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
  const defaults = Object.fromEntries(PD.measurements.map(m => [m.id, m.default]));
  pstate.m = { ...defaults, ...(saved.m || {}) };
  pstate.opts = saved.opts || {};
  pstate.overrides = saved.overrides || {};
  pstate.unit = saved.unit === 'cm' ? 'cm' : 'in';
  pstate.projectId = PD.projects[saved.projectId] ? saved.projectId : Object.keys(PD.projects)[0];

  renderProjectTabs();
  renderInputs();
  renderPattern();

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
    if (inp.dataset.kind === 'm') pstate.m[inp.dataset.key] = fromUnit(v);
    else (pstate.opts[pstate.projectId] ||= {})[inp.dataset.key] = fromUnit(v);
    savePattern();
    renderPattern();
  });

  $('#resetMeasurements').onclick = () => {
    pstate.m = { ...defaults };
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
    copy.pattern.measurements.forEach(m => (m.default = +(+pstate.m[m.id]).toFixed(3)));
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
  const name = `${pstate.projectId}-${slotIds.length === 1 ? slotIds[0] : 'draft'}.svg`;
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
