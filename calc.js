// Roblox Grow a Garden — Mutation Stack & Crop Sheckles Value Calculator
(function (root) {
  'use strict';

  const MIN_WEIGHT = 0.1, MAX_WEIGHT = 1e12, MAX_QTY = 1e9;
  const VARIANTS = Object.freeze([1, 20, 50]);
  const VARIANT_SET = new Set(VARIANTS);
  const DEFAULT_IDLE = 'Enter their offered Sheckles value above to check Win / Fair / Lose';
  const SHARE_RE = /download|share|copy|png|export|certificate|challenge|导出|下载|分享|复制|证书/;
  const UNITS = [[1e3, 1, 'K'], [1e6, 2, 'M'], [1e9, 2, 'B'], [1e12, 2, 'T'], [1e15, 2, 'Q']];

  const CROP_ROWS = [
    ['candy_blossom', '🍬 Candy Blossom', 100000, 3], ['bone_blossom', '🦴 Bone Blossom', 175000, 3],
    ['moon_blossom', '🌙 Moon Blossom', 66000, 3], ['sunflower', '🌻 Sunflower', 145000, 15],
    ['dragon_pepper', '🌶️ Dragon Pepper', 80000, 6], ['sugar_apple', '🍏 Sugar Apple', 48000, 9],
    ['ember_lily', '🔥 Ember Lily', 55000, 12], ['beanstalk', '🌱 Beanstalk', 28000, 10],
    ['cacao', '🍫 Cacao', 12000, 8], ['pepper', '🫑 Pepper', 8000, 5],
    ['mushroom', '🍄 Mushroom', 151000, 25], ['grape', '🍇 Grape', 7850, 3],
    ['mango', '🥭 Mango', 6500, 15], ['dragon_fruit', '🐉 Dragon Fruit', 4750, 12],
    ['bamboo', '🎍 Bamboo', 4000, 4], ['watermelon', '🍉 Watermelon', 3000, 7],
    ['coconut', '🥥 Coconut', 400, 14], ['strawberry', '🍓 Strawberry', 15, 0.3]
  ];

  const MUT_ROWS = [
    ['voidtouched', 'Voidtouched', 135], ['disco', 'Disco', 125], ['celestial', 'Celestial', 120],
    ['shocked', 'Shocked', 100], ['zombified', 'Zombified', 25], ['frozen', 'Frozen', 10],
    ['heavenly', 'Heavenly', 5], ['honeyglazed', 'HoneyGlazed', 5], ['bloodlit', 'Bloodlit', 4],
    ['pollinated', 'Pollinated', 3], ['moonlit', 'Moonlit', 2], ['wet', 'Wet', 2],
    ['chilled', 'Chilled', 2], ['chocolate', 'Chocolate', 2]
  ];

  const CROP_BY_ID = Object.create(null);
  const CROPS = Object.freeze(CROP_ROWS.map(([id, name, baseVal, baseKg], idx) =>
    (CROP_BY_ID[id] = Object.freeze({ id, name, baseVal, baseKg, idx }))));

  const MUT_BIT_BY_ID = Object.create(null);
  const MUTATIONS = Object.freeze(MUT_ROWS.map(([id, name, mult], idx) => {
    const bit = 1 << idx;
    MUT_BIT_BY_ID[id] = bit;
    return Object.freeze({ id, name, mult, idx, bit });
  }));

  const ALL_MUT_MASK = (1 << MUTATIONS.length) - 1;
  // Precompute all 2^14 = 16,384 environmental stacks once via DP -> O(1) lookup, zero allocations
  const ENV_MULT_LUT = new Uint16Array(1 << MUTATIONS.length);
  ENV_MULT_LUT[0] = 1;
  for (let i = 0; i < MUTATIONS.length; i++) {
    const bit = 1 << i, add = MUTATIONS[i].mult - 1;
    for (let m = 0; m < bit; m++) ENV_MULT_LUT[m | bit] = ENV_MULT_LUT[m] + add;
  }

  const DEFAULT_MUT_MASK = MUT_BIT_BY_ID.shocked | MUT_BIT_BY_ID.celestial;
  const GOD_STACK_MASK = MUT_BIT_BY_ID.voidtouched | MUT_BIT_BY_ID.disco |
    MUT_BIT_BY_ID.celestial | MUT_BIT_BY_ID.shocked | MUT_BIT_BY_ID.frozen;

  function parseFiniteNum(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
    if (typeof v !== 'string') return NaN;
    const s = v.trim();
    if (!s) return NaN;
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  const clamp = (n, lo, hi) => (n < lo ? lo : n > hi ? hi : n);
  const sanitizeWeight = (raw, baseKg) => {
    const n = parseFiniteNum(raw);
    return clamp(Number.isNaN(n) ? baseKg : n, MIN_WEIGHT, MAX_WEIGHT);
  };
  const sanitizeQty = (raw) => {
    const n = parseFiniteNum(raw);
    return Number.isNaN(n) ? 1 : clamp(Math.floor(n), 1, MAX_QTY);
  };
  const sanitizeVariant = (raw) => {
    const n = parseFiniteNum(raw);
    return VARIANT_SET.has(n) ? n : 1;
  };
  const resolveCrop = (c) => {
    if (c && typeof c === 'object' && typeof c.id === 'string') return CROP_BY_ID[c.id] || CROPS[0];
    return typeof c === 'string' ? (CROP_BY_ID[c.trim().toLowerCase()] || CROPS[0]) : CROPS[0];
  };

  function encodeMutations(muts) {
    if (typeof muts === 'number') return Number.isInteger(muts) && muts >= 0 ? (muts & ALL_MUT_MASK) : 0;
    if (!muts) return 0;
    const items = typeof muts === 'string' ? muts.split(',') : muts;
    if (typeof items[Symbol.iterator] !== 'function') return 0;
    let mask = 0;
    for (const item of items) {
      if (typeof item === 'string') {
        const bit = MUT_BIT_BY_ID[item.trim().toLowerCase()];
        if (bit) mask |= bit;
      }
    }
    return mask;
  }

  function decodeMutations(mask) {
    const m = encodeMutations(mask), ids = [];
    for (let i = 0; i < MUTATIONS.length; i++) if (m & (1 << i)) ids.push(MUTATIONS[i].id);
    return ids;
  }

  const envMultiplier = (mask) => ENV_MULT_LUT[encodeMutations(mask)];

  function evalFast(crop, kg, qty, variantMult, mask) {
    const r = kg > crop.baseKg ? kg / crop.baseKg : 1;
    return crop.baseVal * (r * r) * (variantMult * ENV_MULT_LUT[mask & ALL_MUT_MASK]) * qty;
  }

  function calculateValue(opts) {
    const o = opts || {};
    const crop = resolveCrop(o.cropId !== undefined ? o.cropId : o.crop);
    const kg = sanitizeWeight(o.weightKg !== undefined ? o.weightKg : o.kg, crop.baseKg);
    const qty = sanitizeQty(o.qty);
    const variantMult = sanitizeVariant(o.variantMult !== undefined ? o.variantMult : 50);
    const mask = encodeMutations(o.mutMask !== undefined ? o.mutMask : o.mutations);
    const envTotal = ENV_MULT_LUT[mask];
    const totalMult = variantMult * envTotal;
    const weightRatio = kg > crop.baseKg ? kg / crop.baseKg : 1;
    const singleVal = crop.baseVal * (weightRatio * weightRatio) * totalMult;
    return { crop, kg, qty, variantMult, mask, envTotal, totalMult, weightRatio, singleVal, totalVal: singleVal * qty };
  }

  function fmtInt(n) {
    if (!Number.isFinite(n)) return '0';
    const r = Math.round(n);
    if (r === 0) return '0';
    const neg = r < 0, s = String(neg ? -r : r);
    if (s.length <= 3 || s.indexOf('e') !== -1) return neg ? '-' + s : s;
    let out = '', i = s.length;
    while (i > 3) { i -= 3; out = ',' + s.slice(i, i + 3) + out; }
    return (neg ? '-' : '') + s.slice(0, i) + out;
  }

  function fmt(n) {
    if (!Number.isFinite(n)) return '0';
    const sign = n < 0 ? '-' : '', abs = Math.abs(n);
    if (abs < 999.5) { const r = Math.round(abs); return r === 0 ? '0' : sign + String(r); }
    for (let i = 0; i < UNITS.length; i++) {
      const [div, dec, suf] = UNITS[i], isLast = i === UNITS.length - 1;
      if (isLast || abs < div * 1000) {
        const s = (abs / div).toFixed(dec);
        if (isLast || s.length <= dec + 4) return sign + s + suf;
      }
    }
  }

  function evaluateTrade(theirOffer, myValue, idleText) {
    const their = parseFiniteNum(theirOffer), ours = parseFiniteNum(myValue);
    if (!(their > 0) || !(ours >= 0)) {
      return { status: 'idle', className: 'trade-verdict v-fair', ratio: 0, pct: 0, text: idleText || DEFAULT_IDLE };
    }
    const base = ours > 1 ? ours : 1, ratio = their / base;
    const safeCross = their <= 1e295 && base <= 1e295;
    if (safeCross ? their * 10 >= base * 11 : ratio >= 1.1) {
      const rawPct = (ratio - 1) * 100;
      const pct = Number.isFinite(rawPct) ? Math.min(1e15, Math.max(10, Math.round(rawPct))) : 1e15;
      return { status: 'win', className: 'trade-verdict v-win', ratio, pct, text: `✅ BIG WIN! Their offer is +${pct}% higher than your crop` };
    }
    if (safeCross ? their * 10 >= base * 9 : ratio >= 0.9) {
      return { status: 'fair', className: 'trade-verdict v-fair', ratio, pct: 0, text: '⚖️ FAIR TRADE (Within ±10% of equal Sheckles value)' };
    }
    const pct = Math.max(10, Math.round((1 - ratio) * 100));
    return { status: 'lose', className: 'trade-verdict v-lose', ratio, pct, text: `❌ LOSE! You are overpaying by ${pct}% — ask for adds!` };
  }

  function parseQueryParams(search) {
    const params = new URLSearchParams(search || '');
    const crop = resolveCrop(params.get('crop'));
    const qKg = parseFiniteNum(params.get('kg'));
    const qMuts = params.get('muts');
    return {
      cropId: crop.id,
      weightKg: qKg > 0 ? clamp(qKg, MIN_WEIGHT, MAX_WEIGHT) : crop.baseKg * 4,
      mutMask: qMuts ? encodeMutations(qMuts) : DEFAULT_MUT_MASK
    };
  }

  function bindMatrixGa(win, doc) {
    if (!win || !doc || win.__matrixGaBound) return;
    win.__matrixGaBound = true;
    const siteSlug = ((win.location && win.location.pathname) || '').split('/').filter(Boolean)[0] || 'root';
    let lastToolTs = 0;
    const sendEvt = (name, params) => {
      try { if (typeof win.gtag === 'function') win.gtag('event', name, Object.assign({ site_slug: siteSlug }, params)); } catch (_) {}
    };
    const sendToolUse = (label) => {
      const now = Date.now();
      if (now - lastToolTs > 4000) { lastToolTs = now; sendEvt('tool_use', { action_label: label }); }
    };
    doc.addEventListener('click', (e) => {
      const t = e.target;
      if (!t || !t.closest) return;
      const a = t.closest('a[href]');
      if (a) {
        const href = a.getAttribute('href') || '';
        if (a.hasAttribute('data-matrix-link') || (href.indexOf('acfun233333-boop.github.io/') !== -1 && href.indexOf('/' + siteSlug + '/') === -1)) {
          const m = href.match(/github\.io\/([^\/?#]+)/);
          sendEvt('matrix_cross_click', { target_site: m ? m[1] : href, link_text: (a.textContent || '').trim().slice(0, 60) });
        }
        return;
      }
      const btn = t.closest('button, [role="button"]');
      if (!btn) return;
      const raw = (btn.id || btn.textContent || '').trim().slice(0, 60);
      if (SHARE_RE.test(((btn.id || '') + ' ' + (btn.textContent || '')).toLowerCase())) sendEvt('share_or_download', { action_label: raw });
      else sendToolUse(raw);
    }, { passive: true });
    doc.addEventListener('change', (e) => {
      const el = e.target;
      if (el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) sendToolUse((el.id || el.name || el.tagName).slice(0, 60));
    }, { passive: true });
  }

  function initApp(doc, win) {
    bindMatrixGa(win, doc);
    const elCrop = doc.getElementById('cropSelect');
    if (!elCrop) return null;
    const $ = (id) => doc.getElementById(id);
    const elWeight = $('weightInput'), elQty = $('qtyInput'), elMutGrid = $('mutGrid');
    const elFinal = $('finalVal'), elMultSub = $('multSub'), elTheirVal = $('theirVal'), elVerdict = $('tradeVerdict');
    const idleText = (elVerdict.textContent || '').trim() || DEFAULT_IDLE;

    let variantMult = 50, activeMask = DEFAULT_MUT_MASK, renderedMask = -1, latestValue = 0;
    let lastFinal = '', lastSub = '', lastVClass = '', lastVText = '';

    const cropFrag = doc.createDocumentFragment();
    for (const c of CROPS) {
      const o = doc.createElement('option');
      o.value = c.id;
      o.textContent = `${c.name} (Base: ${fmt(c.baseVal)} ¢ / ${c.baseKg}kg)`;
      cropFrag.appendChild(o);
    }
    elCrop.appendChild(cropFrag);

    const init = parseQueryParams(win && win.location ? win.location.search : '');
    elCrop.value = init.cropId;
    elWeight.value = String(init.weightKg);
    activeMask = init.mutMask;

    const mutChips = new Array(MUTATIONS.length);
    const mutFrag = doc.createDocumentFragment();
    for (let i = 0; i < MUTATIONS.length; i++) {
      const m = MUTATIONS[i], chip = doc.createElement('div');
      const sName = doc.createElement('span'), sMult = doc.createElement('span');
      chip.className = 'mchip'; chip.dataset.idx = String(i);
      sName.textContent = m.name;
      sMult.className = 'mx'; sMult.textContent = m.mult + 'x';
      chip.appendChild(sName);
      chip.appendChild(sMult);
      mutChips[i] = chip;
      mutFrag.appendChild(chip);
    }
    elMutGrid.textContent = '';
    elMutGrid.appendChild(mutFrag);

    function syncMutChips() {
      let diff = renderedMask === -1 ? ALL_MUT_MASK : (activeMask ^ renderedMask);
      while (diff) {
        const lsb = diff & -diff, idx = 31 - Math.clz32(lsb);
        mutChips[idx].classList.toggle('on', (activeMask & lsb) !== 0);
        diff ^= lsb;
      }
      renderedMask = activeMask;
    }

    function updateTrade() {
      const res = evaluateTrade(elTheirVal.value, latestValue, idleText);
      if (res.className !== lastVClass) elVerdict.className = lastVClass = res.className;
      if (res.text !== lastVText) elVerdict.textContent = lastVText = res.text;
    }

    function calc() {
      const r = calculateValue({ cropId: elCrop.value, weightKg: elWeight.value, qty: elQty.value, variantMult, mutMask: activeMask });
      latestValue = r.totalVal;
      const finalText = `${fmt(latestValue)} Sheckles`;
      const subText = `Exact: ${fmtInt(latestValue)} ¢  •  Total Multiplier: ${fmtInt(r.totalMult)}x (Variant ${r.variantMult}x × Env ${r.envTotal}x)`;
      if (finalText !== lastFinal) elFinal.textContent = lastFinal = finalText;
      if (subText !== lastSub) elMultSub.textContent = lastSub = subText;
      updateTrade();
    }

    elMutGrid.addEventListener('click', (e) => {
      const chip = e.target && e.target.closest ? e.target.closest('.mchip') : null;
      if (!chip) return;
      const idx = Number(chip.dataset.idx);
      if (Number.isInteger(idx) && idx >= 0 && idx < MUTATIONS.length) { activeMask ^= (1 << idx); syncMutChips(); calc(); }
    });

    const vbtns = Array.from(doc.querySelectorAll('.vbtn'));
    vbtns.forEach((b) => b.addEventListener('click', () => {
      vbtns.forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      variantMult = sanitizeVariant(b.dataset.mult);
      calc();
    }));

    elCrop.addEventListener('change', () => { const c = CROP_BY_ID[elCrop.value]; if (c) elWeight.value = String(c.baseKg * 2); calc(); });
    elWeight.addEventListener('input', calc);
    elQty.addEventListener('input', calc);
    elTheirVal.addEventListener('input', updateTrade);
    const btnClear = $('btnClearMuts'), btnMax = $('btnMaxStack');
    if (btnClear) btnClear.addEventListener('click', () => { activeMask = 0; syncMutChips(); calc(); });
    if (btnMax) btnMax.addEventListener('click', () => { activeMask |= GOD_STACK_MASK; syncMutChips(); calc(); });

    syncMutChips(); calc();
    return { calc, updateTrade, getMask: () => activeMask, getValue: () => latestValue };
  }

  const api = {
    MIN_WEIGHT, MAX_WEIGHT, MAX_QTY, VARIANTS, CROPS, MUTATIONS,
    CROP_BY_ID, MUT_BIT_BY_ID, ENV_MULT_LUT, ALL_MUT_MASK, DEFAULT_MUT_MASK, GOD_STACK_MASK,
    parseFiniteNum, sanitizeWeight, sanitizeQty, sanitizeVariant, resolveCrop,
    encodeMutations, decodeMutations, envMultiplier, evalFast, calculateValue,
    fmt, fmtInt, evaluateTrade, parseQueryParams, bindMatrixGa, initApp
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GrowAGardenCalc = api;
  if (typeof document !== 'undefined' && typeof window !== 'undefined') initApp(document, window);
})(typeof globalThis !== 'undefined' ? globalThis : this);
