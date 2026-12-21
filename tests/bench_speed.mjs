import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const prod = require('../calc.js');

// Exact baseline implementation extracted verbatim from original calc.js (commit 0a07ddb)
const BASE_CROPS = prod.CROPS.map((c) => ({ id: c.id, name: c.name, baseVal: c.baseVal, baseKg: c.baseKg }));
const BASE_MUTS = prod.MUTATIONS.map((m) => ({ id: m.id, name: m.name, mult: m.mult }));
const ALL_MUT_IDS = BASE_MUTS.map((m) => m.id);

function baselineEval(cropId, kg, qty, variantMult, activeSet) {
  const crop = BASE_CROPS.find((c) => c.id === cropId) || BASE_CROPS[0];
  const safeKg = Math.max(0.1, kg || crop.baseKg);
  const safeQty = Math.max(1, qty || 1);
  let envAdd = 0;
  activeSet.forEach((id) => {
    const m = BASE_MUTS.find((x) => x.id === id);
    if (m) envAdd += (m.mult - 1);
  });
  const envTotal = 1 + envAdd;
  const totalMult = variantMult * envTotal;
  const weightRatio = Math.max(1, safeKg / crop.baseKg);
  const singleVal = crop.baseVal * (weightRatio * weightRatio) * totalMult;
  return { totalVal: singleVal * safeQty, totalMult, envTotal };
}

function baselineFmtSub(val, totalMult, variantMult, envTotal) {
  return `Exact: ${Math.round(val).toLocaleString('en-US')} ¢  •  Total Multiplier: ${totalMult.toLocaleString('en-US')}x (Variant ${variantMult}x × Env ${envTotal}x)`;
}

function prodFmtSub(val, totalMult, variantMult, envTotal) {
  return `Exact: ${prod.fmtInt(val)} ¢  •  Total Multiplier: ${prod.fmtInt(totalMult)}x (Variant ${variantMult}x × Env ${envTotal}x)`;
}

// Prebuild the 16,384 mutation Sets once so Workload 1 isolates evaluation math (not Set creation)
const ALL_SETS = new Array(1 << BASE_MUTS.length);
for (let mask = 0; mask < ALL_SETS.length; mask++) {
  const s = new Set();
  for (let i = 0; i < ALL_MUT_IDS.length; i++) if (mask & (1 << i)) s.add(ALL_MUT_IDS[i]);
  ALL_SETS[mask] = s;
}

function bench(fn, warmup = 1, runs = 5) {
  for (let i = 0; i < warmup; i++) fn();
  const times = [];
  let res;
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    res = fn();
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  return { medianMs: times[Math.floor(times.length / 2)], res };
}

// Workload 1: Exhaustive 2^14 = 16,384 mutation stacks x 18 crops = 294,912 valuations
const w1Base = bench(() => {
  let sum = 0;
  for (let ci = 0; ci < BASE_CROPS.length; ci++) {
    const c = BASE_CROPS[ci];
    const kg = c.baseKg * 4;
    for (let mask = 0; mask < ALL_SETS.length; mask++) {
      sum += baselineEval(c.id, kg, 1, 50, ALL_SETS[mask]).totalVal;
    }
  }
  return sum;
}, 1, 5);

const w1Prod = bench(() => {
  let sum = 0;
  for (let ci = 0; ci < prod.CROPS.length; ci++) {
    const c = prod.CROPS[ci];
    const kg = c.baseKg * 4;
    for (let mask = 0; mask < 16384; mask++) {
      sum += prod.evalFast(c, kg, 1, 50, mask);
    }
  }
  return sum;
}, 2, 7);

assert.strictEqual(w1Base.res, w1Prod.res, 'Workload 1 exact numerical parity failed');

// Workload 2: Interactive calc + exact subtitle formatting (100,000 updates)
const SAMPLE_CASES = [];
for (let i = 0; i < 1000; i++) {
  const c = prod.CROPS[i % prod.CROPS.length];
  const mask = (i * 131 + 17) & prod.ALL_MUT_MASK;
  SAMPLE_CASES.push({
    id: c.id,
    crop: c,
    kg: c.baseKg * (1 + (i % 8)),
    qty: 1 + (i % 5),
    v: prod.VARIANTS[i % 3],
    mask,
    set: ALL_SETS[mask]
  });
}

const w2Base = bench(() => {
  let len = 0;
  for (let r = 0; r < 100; r++) {
    for (let i = 0; i < SAMPLE_CASES.length; i++) {
      const tc = SAMPLE_CASES[i];
      const out = baselineEval(tc.id, tc.kg, tc.qty, tc.v, tc.set);
      len += baselineFmtSub(out.totalVal, out.totalMult, tc.v, out.envTotal).length;
    }
  }
  return len;
}, 1, 5);

const w2Prod = bench(() => {
  let len = 0;
  for (let r = 0; r < 100; r++) {
    for (let i = 0; i < SAMPLE_CASES.length; i++) {
      const tc = SAMPLE_CASES[i];
      const envTotal = prod.ENV_MULT_LUT[tc.mask];
      const totalMult = tc.v * envTotal;
      const totalVal = prod.evalFast(tc.crop, tc.kg, tc.qty, tc.v, tc.mask);
      len += prodFmtSub(totalVal, totalMult, tc.v, envTotal).length;
    }
  }
  return len;
}, 2, 7);

assert.strictEqual(w2Base.res, w2Prod.res, 'Workload 2 exact formatted subtitle length parity failed');

// Workload 3: DOM mutation chip toggle hot path (20,000 clicks)
// Baseline: innerHTML = '' + 14 createElement + 14 innerHTML parses + 14 listeners per click
// Production: 1 single classList.toggle via XOR dirty bitmask + dirty-flag text writes
function makeMockEl(tag) {
  const classes = new Set();
  const listeners = new Map();
  return {
    tagName: tag.toUpperCase(),
    className: '',
    textContent: '',
    value: '',
    dataset: {},
    children: [],
    classList: {
      toggle(c, force) { if (force === undefined ? !classes.has(c) : force) classes.add(c); else classes.delete(c); },
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      contains(c) { return classes.has(c); }
    },
    set innerHTML(html) { this.children = html ? [{ raw: html }] : []; },
    appendChild(node) { this.children.push(node); return node; },
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
    dispatch(type, evt) { for (const fn of (listeners.get(type) || [])) fn(evt); },
    closest(sel) { return sel === '.mchip' && this.className.includes('mchip') ? this : null; }
  };
}

const w3Base = bench(() => {
  const grid = makeMockEl('div');
  const elFinal = makeMockEl('div'), elSub = makeMockEl('div'), elVerdict = makeMockEl('div');
  const active = new Set(['shocked', 'celestial']);
  let ops = 0;
  function renderMuts() {
    grid.innerHTML = '';
    for (let i = 0; i < BASE_MUTS.length; i++) {
      const m = BASE_MUTS[i];
      const chip = makeMockEl('div');
      chip.className = 'mchip' + (active.has(m.id) ? ' on' : '');
      chip.innerHTML = `<span>${m.name}</span><span class="mx">${m.mult}x</span>`;
      chip.addEventListener('click', () => {});
      grid.appendChild(chip);
      ops++;
    }
  }
  function calc() {
    const out = baselineEval('candy_blossom', 12, 1, 50, active);
    elFinal.textContent = `${prod.fmt(out.totalVal)} Sheckles`;
    elSub.textContent = baselineFmtSub(out.totalVal, out.totalMult, 50, out.envTotal);
    elVerdict.className = 'trade-verdict v-fair';
    elVerdict.textContent = 'Enter their offered Sheckles value above to check Win / Fair / Lose';
  }
  renderMuts();
  calc();
  for (let i = 0; i < 20000; i++) {
    const id = ALL_MUT_IDS[i % ALL_MUT_IDS.length];
    if (active.has(id)) active.delete(id); else active.add(id);
    renderMuts();
    calc();
  }
  return { ops, final: elFinal.textContent, sub: elSub.textContent };
}, 1, 5);

const w3Prod = bench(() => {
  const elements = {
    cropSelect: makeMockEl('select'),
    weightInput: makeMockEl('input'),
    qtyInput: makeMockEl('input'),
    mutGrid: makeMockEl('div'),
    finalVal: makeMockEl('div'),
    multSub: makeMockEl('div'),
    theirVal: makeMockEl('input'),
    tradeVerdict: makeMockEl('div'),
    btnClearMuts: makeMockEl('button'),
    btnMaxStack: makeMockEl('button')
  };
  elements.qtyInput.value = '1';
  const doc = {
    getElementById: (id) => elements[id] || null,
    createElement: (tag) => makeMockEl(tag),
    createDocumentFragment: () => ({ children: [], appendChild(n) { this.children.push(n); return n; } }),
    querySelectorAll: () => [],
    addEventListener: () => {}
  };
  const win = { location: { pathname: '/roblox-grow-a-garden-calc/', search: '' } };
  elements.cropSelect.appendChild = function (frag) { this.children.push(...(frag.children || [frag])); };
  elements.mutGrid.appendChild = function (frag) { this.children.push(...(frag.children || [frag])); };
  prod.initApp(doc, win);
  const chips = elements.mutGrid.children;
  for (let i = 0; i < 20000; i++) {
    const chip = chips[i % chips.length];
    elements.mutGrid.dispatch('click', { target: chip });
  }
  return { final: elements.finalVal.textContent, sub: elements.multSub.textContent };
}, 1, 5);

assert.strictEqual(w3Base.res.final, w3Prod.res.final, 'Workload 3 final value parity failed');
assert.strictEqual(w3Base.res.sub, w3Prod.res.sub, 'Workload 3 subtitle parity failed');

const s1 = w1Base.medianMs / w1Prod.medianMs;
const s2 = w2Base.medianMs / w2Prod.medianMs;
const s3 = w3Base.medianMs / w3Prod.medianMs;

console.log('=== Grow a Garden Calc Performance Benchmark ===');
console.log(`W1 Exhaustive 294,912 valuations (18 crops x 2^14 stacks):`);
console.log(`   Baseline: ${w1Base.medianMs.toFixed(2)} ms | Optimized (LUT): ${w1Prod.medianMs.toFixed(2)} ms | Speedup: ${s1.toFixed(1)}x`);
console.log(`W2 100,000 calc + exact subtitle formats (toLocaleString vs fmtInt + LUT):`);
console.log(`   Baseline: ${w2Base.medianMs.toFixed(2)} ms | Optimized:       ${w2Prod.medianMs.toFixed(2)} ms | Speedup: ${s2.toFixed(1)}x`);
console.log(`W3 20,000 DOM mutation toggles (full innerHTML rebuild vs XOR bit-diff + dirty flags):`);
console.log(`   Baseline: ${w3Base.medianMs.toFixed(2)} ms | Optimized:       ${w3Prod.medianMs.toFixed(2)} ms | Speedup: ${s3.toFixed(1)}x`);
