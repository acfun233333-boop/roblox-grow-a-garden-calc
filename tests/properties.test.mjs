import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const calc = require('../calc.js');
const indexnow = require('../scripts/indexnow.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Deterministic Mulberry32 PRNG (zero external dependencies)
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Generic deterministic property runner with counterexample shrinking
function forall(name, { seed = 20261221, runs = 400 }, gen, prop, shrink) {
  const rng = mulberry32(seed);
  for (let i = 0; i < runs; i++) {
    const sample = gen(rng, i);
    try {
      prop(sample);
    } catch (err) {
      let minimal = sample;
      if (shrink) {
        for (let step = 0; step < 64; step++) {
          let shrunk = false;
          for (const cand of shrink(minimal)) {
            try { prop(cand); } catch (_) { minimal = cand; shrunk = true; break; }
          }
          if (!shrunk) break;
        }
      }
      throw new Error(`Property "${name}" failed on trial ${i} (minimal counterexample: ${JSON.stringify(minimal)}): ${err.message}`);
    }
  }
}

function shrinkNum(n) {
  if (!Number.isFinite(n) || n === 0) return [];
  const out = [0, n / 2, Math.trunc(n)];
  if (n > 1) out.push(1, n - 1);
  if (n < -1) out.push(-1, n + 1);
  return out.filter((x) => x !== n && Math.abs(x) < Math.abs(n));
}

function makeMockEl(tag, id = '') {
  const classes = new Set();
  const attrs = new Map();
  const listeners = new Map();
  return {
    id, tagName: tag.toUpperCase(), className: '', textContent: '', value: '', dataset: {}, children: [],
    classList: {
      toggle(c, force) { if (force === undefined ? !classes.has(c) : force) classes.add(c); else classes.delete(c); },
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      contains(c) { return classes.has(c); }
    },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    hasAttribute(k) { return attrs.has(k); },
    appendChild(node) {
      if (node && node._isFragment) this.children.push(...node.children);
      else this.children.push(node);
      return node;
    },
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
    dispatch(type, evt = {}) { for (const fn of (listeners.get(type) || [])) fn(evt); },
    closest(sel) {
      if (sel === '.mchip' && this.className.includes('mchip')) return this;
      if (sel === 'a[href]' && this.tagName === 'A' && attrs.has('href')) return this;
      if (sel.includes('button') && this.tagName === 'BUTTON') return this;
      return null;
    }
  };
}

test('P1: Bitmask encode/decode bijection & LUT exactness across ALL 16,384 subsets', () => {
  assert.strictEqual(calc.ENV_MULT_LUT.length, 16384);
  assert.strictEqual(calc.ALL_MUT_MASK, 16383);
  for (let mask = 0; mask <= calc.ALL_MUT_MASK; mask++) {
    const ids = calc.decodeMutations(mask);
    assert.strictEqual(calc.encodeMutations(ids), mask);
    assert.strictEqual(calc.encodeMutations(ids.join(', ')), mask);
    let expected = 1;
    for (let i = 0; i < calc.MUTATIONS.length; i++) {
      if (mask & (1 << i)) expected += calc.MUTATIONS[i].mult - 1;
    }
    assert.strictEqual(calc.ENV_MULT_LUT[mask], expected);
    assert.strictEqual(calc.envMultiplier(mask), expected);
  }
  assert.strictEqual(calc.ENV_MULT_LUT[0], 1);
  assert.strictEqual(calc.ENV_MULT_LUT[calc.GOD_STACK_MASK], 486);
  assert.strictEqual(calc.ENV_MULT_LUT[calc.ALL_MUT_MASK], 527);
});

test('P2: Environmental multiplier inclusion-exclusion & idempotence + adversarial inputs', () => {
  forall('inclusion-exclusion', { seed: 101, runs: 600 }, (rng) => ({
    a: Math.floor(rng() * 16384),
    b: Math.floor(rng() * 16384)
  }), ({ a, b }) => {
    const union = calc.envMultiplier(a | b);
    const inter = calc.envMultiplier(a & b);
    assert.strictEqual(union + inter, calc.envMultiplier(a) + calc.envMultiplier(b));
    assert.ok(union >= Math.max(calc.envMultiplier(a), calc.envMultiplier(b)));
  });

  // Duplicate, mixed-case, whitespace, negative, non-finite, and prototype-pollution safety
  assert.strictEqual(calc.encodeMutations(['SHOCKED', ' shocked ', 'shocked', '__proto__', 'constructor', 'toString', null, 42]), calc.MUT_BIT_BY_ID.shocked);
  assert.strictEqual(calc.encodeMutations(-1), 0);
  assert.strictEqual(calc.envMultiplier(-1), 1);
  assert.strictEqual(calc.envMultiplier(NaN), 1);
  assert.strictEqual(calc.envMultiplier(Infinity), 1);
  assert.strictEqual(calc.encodeMutations(1.5), 0);
  assert.strictEqual(calc.resolveCrop('__proto__').id, 'candy_blossom');
  assert.strictEqual(calc.resolveCrop('constructor').id, 'candy_blossom');
  assert.strictEqual(calc.resolveCrop('toString').id, 'candy_blossom');
});

test('P3: Weight sanitization monotonicity (fixes kg=0 falsy fallback discontinuity)', () => {
  forall('weight-monotonicity', { seed: 202, runs: 600 }, (rng) => {
    const crop = calc.CROPS[Math.floor(rng() * calc.CROPS.length)];
    const w1 = (rng() - 0.3) * 100;
    const w2 = w1 + rng() * 100;
    return { cropId: crop.id, baseKg: crop.baseKg, w1, w2 };
  }, ({ cropId, baseKg, w1, w2 }) => {
    const s1 = calc.sanitizeWeight(w1, baseKg);
    const s2 = calc.sanitizeWeight(w2, baseKg);
    assert.ok(s1 <= s2, `sanitizeWeight not monotone: ${w1}->${s1} > ${w2}->${s2}`);
    assert.ok(s1 >= calc.MIN_WEIGHT && s2 <= calc.MAX_WEIGHT);
    const r1 = calc.calculateValue({ cropId, weightKg: w1, qty: 1, variantMult: 50, mutMask: 0 });
    const r2 = calc.calculateValue({ cropId, weightKg: w2, qty: 1, variantMult: 50, mutMask: 0 });
    assert.ok(r1.totalVal <= r2.totalVal);
  });

  // Explicit regression check for kg = -5 vs 0 vs 0.05 on Sunflower (baseKg=15)
  assert.strictEqual(calc.sanitizeWeight('-5', 15), 0.1);
  assert.strictEqual(calc.sanitizeWeight('0', 15), 0.1);
  assert.strictEqual(calc.sanitizeWeight(0, 15), 0.1);
  assert.strictEqual(calc.sanitizeWeight('0.05', 15), 0.1);
  assert.strictEqual(calc.sanitizeWeight('', 15), 15);
  assert.strictEqual(calc.sanitizeWeight('Infinity', 15), 15);
  assert.strictEqual(calc.sanitizeWeight(NaN, 15), 15);
});

test('P4: Quadratic weight scaling, linear qty scaling (incl. 1e5), and multiplicative variant', () => {
  // Regression for parseInt("1e5", 10) === 1 bug
  assert.strictEqual(calc.sanitizeQty('1e5'), 100000);
  assert.strictEqual(calc.sanitizeQty('1.9'), 1);
  assert.strictEqual(calc.sanitizeQty('-10'), 1);
  assert.strictEqual(calc.sanitizeQty('Infinity'), 1);
  assert.strictEqual(calc.sanitizeQty(1e20), calc.MAX_QTY);

  forall('algebraic-scaling', { seed: 303, runs: 500 }, (rng) => {
    const crop = calc.CROPS[Math.floor(rng() * calc.CROPS.length)];
    const mult = 1 + Math.floor(rng() * 20);
    const qty = 1 + Math.floor(rng() * 50);
    const variantMult = calc.VARIANTS[Math.floor(rng() * 3)];
    const mutMask = Math.floor(rng() * 16384);
    return { cropId: crop.id, baseKg: crop.baseKg, mult, qty, variantMult, mutMask };
  }, ({ cropId, baseKg, mult, qty, variantMult, mutMask }) => {
    const base = calc.calculateValue({ cropId, weightKg: baseKg, qty: 1, variantMult: 1, mutMask });
    const wScaled = calc.calculateValue({ cropId, weightKg: baseKg * mult, qty: 1, variantMult: 1, mutMask });
    const full = calc.calculateValue({ cropId, weightKg: baseKg * mult, qty, variantMult, mutMask });
    assert.ok(Math.abs(wScaled.singleVal - base.singleVal * mult * mult) <= 1e-6 * wScaled.singleVal);
    assert.ok(Math.abs(full.totalVal - wScaled.singleVal * variantMult * qty) <= 1e-6 * full.totalVal);
    assert.ok(Number.isFinite(full.totalVal) && full.totalVal > 0);
  });

  // Invalid variants must sanitize safely to 1
  for (const bad of [0, -1, 2, 100, NaN, Infinity, '50x', null]) {
    assert.strictEqual(calc.sanitizeVariant(bad), 1);
  }
});

test('P5: Global finiteness & positivity under adversarial inputs (0, neg, huge, NaN, Infinity)', () => {
  const edgeVals = [0, -0, -1, -1e9, 0.001, 1e15, 1e308, Infinity, -Infinity, NaN, '', '  ', 'abc', '1e500', null, undefined, {}, []];
  for (const w of edgeVals) {
    for (const q of [0, -5, 1, '1e5', 1e308, Infinity, NaN, '']) {
      const r = calc.calculateValue({ cropId: 'bone_blossom', weightKg: w, qty: q, variantMult: 50, mutMask: calc.ALL_MUT_MASK });
      assert.ok(Number.isFinite(r.totalVal) && r.totalVal > 0, `Non-finite/non-positive for w=${String(w)} q=${String(q)}`);
      assert.ok(!calc.fmt(r.totalVal).includes('NaN') && !calc.fmt(r.totalVal).includes('Infinity'));
    }
  }
});

test('P6: Trade W/F/L exact ±10% boundaries (fixes IEEE-754 division bugs) & monotonicity', () => {
  // Exact counterexamples that failed in original calc.js (3.3/3 < 1.1, 8.1/9 < 0.9, 141288.4/128444 < 1.1)
  for (const [v, t11, t9] of [[3, 3.3, 2.7], [9, 9.9, 8.1], [29, 31.9, 26.1], [128444, 141288.4, 115599.6], [136111, 149722.1, 122499.9]]) {
    const win = calc.evaluateTrade(t11, v);
    assert.strictEqual(win.status, 'win', `Exact +10% must be win for v=${v}`);
    assert.ok(win.pct >= 10);
    const fair = calc.evaluateTrade(t9, v);
    assert.strictEqual(fair.status, 'fair', `Exact -10% must be fair for v=${v}`);
  }

  forall('trade-boundaries-and-monotonicity', { seed: 404, runs: 600 }, (rng) => {
    const v = 1 + Math.floor(rng() * 5e9);
    return v;
  }, (v) => {
    const winRes = calc.evaluateTrade((v * 11) / 10, v);
    const eqRes = calc.evaluateTrade(v, v);
    const fairRes = calc.evaluateTrade((v * 9) / 10, v);
    const loseRes = calc.evaluateTrade(Math.max(1e-6, (v * 9) / 10 - 1e-4 * v), v);
    assert.strictEqual(winRes.status, 'win');
    assert.strictEqual(eqRes.status, 'fair');
    assert.strictEqual(fairRes.status, 'fair');
    assert.strictEqual(loseRes.status, 'lose');
    assert.ok(loseRes.pct >= 10 && loseRes.pct <= 100);
  }, shrinkNum);

  // Extreme & non-finite offers never emit Infinity% or NaN%
  for (const badOffer of [0, -100, '', NaN, Infinity, -Infinity, '1e309']) {
    const res = calc.evaluateTrade(badOffer, 100000);
    assert.strictEqual(res.status, 'idle');
    assert.ok(!res.text.includes('Infinity') && !res.text.includes('NaN'));
  }
  const hugeWin = calc.evaluateTrade(1e307, 1);
  assert.strictEqual(hugeWin.status, 'win');
  assert.ok(Number.isFinite(hugeWin.pct) && !hugeWin.text.includes('Infinity'));
});

test('P7: fmt() and fmtInt() rollover-free, odd-symmetric, and non-finite safe', () => {
  // Explicit rollover counterexamples fixed from original calc.js
  assert.strictEqual(calc.fmt(999.49), '999');
  assert.strictEqual(calc.fmt(999.5), '1.0K');
  assert.strictEqual(calc.fmt(999949), '999.9K');
  assert.strictEqual(calc.fmt(999950), '1.00M');
  assert.strictEqual(calc.fmt(999995000), '1.00B');
  assert.strictEqual(calc.fmt(999995000000), '1.00T');
  assert.strictEqual(calc.fmt(999995000000000), '1.00Q');
  assert.strictEqual(calc.fmt(Infinity), '0');
  assert.strictEqual(calc.fmt(-Infinity), '0');
  assert.strictEqual(calc.fmt(NaN), '0');
  assert.strictEqual(calc.fmt(-0), '0');
  assert.strictEqual(calc.fmt(-0.4), '0');
  assert.strictEqual(calc.fmt(-5000), '-5.0K');
  assert.strictEqual(calc.fmtInt(17520000000), '17,520,000,000');
  assert.strictEqual(calc.fmtInt(-0), '0');
  assert.strictEqual(calc.fmtInt(Infinity), '0');

  forall('fmt-invariants', { seed: 505, runs: 800 }, (rng) => {
    const exp = rng() * 17;
    return Math.pow(10, exp) * (0.5 + rng());
  }, (n) => {
    const s = calc.fmt(n);
    assert.ok(!s.includes('NaN') && !s.includes('Infinity'));
    assert.strictEqual(calc.fmt(-n), '-' + s);
    const m = s.match(/^([0-9]+\.[0-9]+)([KMBT])$/);
    if (m) {
      const mantissa = Number(m[1]);
      assert.ok(mantissa >= 1 && mantissa < 1000, `Rollover violation: fmt(${n}) = ${s}`);
    }
  });
});

test('P8: parseQueryParams fuzzing — XSS, Unicode, Infinity, and prototype-pollution safe', () => {
  const payloads = [
    '', '?crop=candy_blossom&kg=12&muts=shocked,celestial',
    '?crop=BONE_BLOSSOM&kg=Infinity&muts=Shocked, Celestial',
    '?crop=__proto__&kg=-99&muts=<script>alert(1)</script>,voidtouched',
    '?crop=%3Cimg%20onerror%3D1%3E&kg=1e500&muts=constructor,toString,disco',
    '?crop=sunflower&kg=0&muts=你好,🌱,frozen'
  ];
  for (const q of payloads) {
    const parsed = calc.parseQueryParams(q);
    assert.ok(calc.CROP_BY_ID[parsed.cropId], `Invalid cropId from ${q}`);
    assert.ok(Number.isFinite(parsed.weightKg) && parsed.weightKg >= calc.MIN_WEIGHT && parsed.weightKg <= calc.MAX_WEIGHT);
    assert.ok(Number.isInteger(parsed.mutMask) && parsed.mutMask >= 0 && parsed.mutMask <= calc.ALL_MUT_MASK);
  }
  assert.deepStrictEqual(calc.parseQueryParams('?crop=bone_blossom&kg=Infinity&muts=Shocked, Celestial'), {
    cropId: 'bone_blossom', weightKg: 12, mutMask: calc.DEFAULT_MUT_MASK
  });
});

test('P9: DOM Controller (initApp) + GA4 tracker (bindMatrixGa) end-to-end behavior', () => {
  const elements = {
    cropSelect: makeMockEl('select', 'cropSelect'),
    weightInput: makeMockEl('input', 'weightInput'),
    qtyInput: makeMockEl('input', 'qtyInput'),
    mutGrid: makeMockEl('div', 'mutGrid'),
    finalVal: makeMockEl('div', 'finalVal'),
    multSub: makeMockEl('div', 'multSub'),
    theirVal: makeMockEl('input', 'theirVal'),
    tradeVerdict: makeMockEl('div', 'tradeVerdict'),
    btnClearMuts: makeMockEl('button', 'btnClearMuts'),
    btnMaxStack: makeMockEl('button', 'btnMaxStack')
  };
  elements.qtyInput.value = '1';
  elements.tradeVerdict.textContent = '在上方输入对方出价即可判定 Win / Fair / Lose';
  const vbtns = [1, 20, 50].map((m) => {
    const b = makeMockEl('button');
    b.dataset.mult = String(m);
    if (m === 50) b.classList.add('active');
    return b;
  });
  const docListeners = new Map();
  const doc = {
    getElementById: (id) => elements[id] || null,
    createElement: (tag) => makeMockEl(tag),
    createDocumentFragment: () => ({ _isFragment: true, children: [], appendChild(n) { this.children.push(n); return n; } }),
    querySelectorAll: (sel) => (sel === '.vbtn' ? vbtns : []),
    addEventListener(type, fn) { if (!docListeners.has(type)) docListeners.set(type, []); docListeners.get(type).push(fn); }
  };
  const gaEvents = [];
  const win = {
    location: { pathname: '/roblox-grow-a-garden-calc/zh/', search: '' },
    gtag: (cmd, name, params) => gaEvents.push({ cmd, name, params })
  };

  const ctrl = calc.initApp(doc, win);
  assert.strictEqual(elements.cropSelect.children.length, 18);
  assert.strictEqual(elements.mutGrid.children.length, 14);
  assert.strictEqual(elements.finalVal.textContent, '17.52B Sheckles');
  assert.ok(elements.multSub.textContent.includes('10,950x (Variant 50x × Env 219x)'));
  // Localized Chinese idle verdict preserved!
  assert.strictEqual(elements.tradeVerdict.textContent, '在上方输入对方出价即可判定 Win / Fair / Lose');

  // Toggle God Stack -> idempotent on 2nd click
  elements.btnMaxStack.dispatch('click');
  const godVal = ctrl.getValue();
  assert.strictEqual(ctrl.getMask(), calc.GOD_STACK_MASK);
  assert.strictEqual(elements.finalVal.textContent, '38.88B Sheckles');
  elements.btnMaxStack.dispatch('click');
  assert.strictEqual(ctrl.getValue(), godVal);

  // Clear mutations -> env 1x
  elements.btnClearMuts.dispatch('click');
  assert.strictEqual(ctrl.getMask(), 0);
  assert.strictEqual(elements.finalVal.textContent, '80.00M Sheckles');

  // Switch variant to Gold (20x)
  vbtns[1].dispatch('click');
  assert.strictEqual(elements.finalVal.textContent, '32.00M Sheckles');

  // GA4 idempotence + cross-link event
  calc.bindMatrixGa(win, doc);
  assert.strictEqual(docListeners.get('click').length, 1);
  const crossLink = makeMockEl('a');
  crossLink.setAttribute('href', 'https://acfun233333-boop.github.io/robux-tax-calculator/');
  crossLink.setAttribute('data-matrix-link', '1');
  crossLink.textContent = 'Robux Calc';
  docListeners.get('click')[0]({ target: crossLink });
  assert.strictEqual(gaEvents.length, 1);
  assert.strictEqual(gaEvents[0].name, 'matrix_cross_click');
  assert.strictEqual(gaEvents[0].params.target_site, 'robux-tax-calculator');

  // Guide-page graceful no-op when #cropSelect is absent
  const guideWin = { location: { pathname: '/roblox-grow-a-garden-calc/all-mutations-multipliers.html', search: '' } };
  const guideDoc = { getElementById: () => null, addEventListener: () => {} };
  assert.strictEqual(calc.initApp(guideDoc, guideWin), null);
  assert.strictEqual(guideWin.__matrixGaBound, true);
});

test('P10: SEO HTML integrity, relative paths, zero duplicated inline blocks, and IndexNow sitemap sync', () => {
  const payload = indexnow.buildPayload();
  assert.strictEqual(payload.urlList.length, 19);
  assert.ok(payload.urlList.every((u) => u.startsWith('https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/')));

  const subPages = ['es/index.html', 'ja/index.html', 'pt/index.html', 'zh/index.html'];
  const rootPages = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html') && !f.startsWith('google'));

  for (const rel of [...rootPages, ...subPages]) {
    const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const isSub = rel.includes('/');
    assert.ok(/<h1>[\s\S]+?<\/h1>/.test(html), `Missing static <h1> in ${rel}`);
    assert.ok(!/<style data-matrix-css="1">/.test(html), `Duplicated inline matrix CSS left in ${rel}`);
    assert.ok(!/<script data-matrix-ga="1">\s*\(function/.test(html), `Duplicated inline matrix GA script left in ${rel}`);
    if (rel !== 'about.html' && rel !== 'privacy.html') {
      const expectedCss = isSub ? '../style.css' : 'style.css';
      const expectedJs = isSub ? '../calc.js' : 'calc.js';
      assert.ok(html.includes(`href="${expectedCss}"`), `Wrong CSS path in ${rel}`);
      assert.ok(html.includes(`src="${expectedJs}"`), `Wrong JS path in ${rel}`);
      assert.ok(html.includes('58e7ec0127e7b1b1457c7a83a70e2176'), `Missing top Adsterra banner in ${rel}`);
      assert.ok(html.includes('1bdbbdad6a2acc6546c24332c0c0223d'), `Missing native Adsterra banner in ${rel}`);
    }
    if (rel === 'index.html' || isSub) {
      assert.ok(html.includes('>17.52B Sheckles<'), `Outdated initial placeholder in ${rel}`);
      assert.ok(html.includes('>Variant 50x × Env 219x<'), `Outdated initial env mult placeholder in ${rel}`);
    }
  }
});

test('P11: Pure browser <script> execution in isolated VM (zero CommonJS globals)', () => {
  const code = fs.readFileSync(path.join(ROOT, 'calc.js'), 'utf8');
  const ids = ['cropSelect', 'weightInput', 'qtyInput', 'mutGrid', 'finalVal', 'multSub', 'theirVal', 'tradeVerdict', 'btnClearMuts', 'btnMaxStack'];
  const els = Object.fromEntries(ids.map((id) => [id, makeMockEl('div', id)]));
  els.qtyInput.value = '1';
  const sandbox = {
    URLSearchParams,
    document: {
      getElementById: (id) => els[id] || null,
      createElement: (tag) => makeMockEl(tag),
      createDocumentFragment: () => ({ _isFragment: true, children: [], appendChild(n) { this.children.push(n); return n; } }),
      querySelectorAll: () => [],
      addEventListener: () => {}
    }
  };
  sandbox.window = sandbox;
  sandbox.window.location = { pathname: '/roblox-grow-a-garden-calc/', search: '?crop=bone_blossom&kg=12&muts=shocked,celestial' };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox);
  assert.strictEqual(els.finalVal.textContent, '30.66B Sheckles');
  assert.strictEqual(sandbox.GrowAGardenCalc.CROPS.length, 18);
  assert.strictEqual(sandbox.window.__matrixGaBound, true);
});

