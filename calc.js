// Roblox Grow a Garden — Mutation Stack & Crop Sheckles Value Calculator
(function () {
  const CROPS = [
    { id: 'candy_blossom', name: '🍬 Candy Blossom', baseVal: 100000, baseKg: 3.0 },
    { id: 'bone_blossom', name: '🦴 Bone Blossom', baseVal: 175000, baseKg: 3.0 },
    { id: 'moon_blossom', name: '🌙 Moon Blossom', baseVal: 66000, baseKg: 3.0 },
    { id: 'sunflower', name: '🌻 Sunflower', baseVal: 145000, baseKg: 15.0 },
    { id: 'dragon_pepper', name: '🌶️ Dragon Pepper', baseVal: 80000, baseKg: 6.0 },
    { id: 'sugar_apple', name: '🍏 Sugar Apple', baseVal: 48000, baseKg: 9.0 },
    { id: 'ember_lily', name: '🔥 Ember Lily', baseVal: 55000, baseKg: 12.0 },
    { id: 'beanstalk', name: '🌱 Beanstalk', baseVal: 28000, baseKg: 10.0 },
    { id: 'cacao', name: '🍫 Cacao', baseVal: 12000, baseKg: 8.0 },
    { id: 'pepper', name: '🫑 Pepper', baseVal: 8000, baseKg: 5.0 },
    { id: 'mushroom', name: '🍄 Mushroom', baseVal: 151000, baseKg: 25.0 },
    { id: 'grape', name: '🍇 Grape', baseVal: 7850, baseKg: 3.0 },
    { id: 'mango', name: '🥭 Mango', baseVal: 6500, baseKg: 15.0 },
    { id: 'dragon_fruit', name: '🐉 Dragon Fruit', baseVal: 4750, baseKg: 12.0 },
    { id: 'bamboo', name: '🎍 Bamboo', baseVal: 4000, baseKg: 4.0 },
    { id: 'watermelon', name: '🍉 Watermelon', baseVal: 3000, baseKg: 7.0 },
    { id: 'coconut', name: '🥥 Coconut', baseVal: 400, baseKg: 14.0 },
    { id: 'strawberry', name: '🍓 Strawberry', baseVal: 15, baseKg: 0.3 }
  ];

  const MUTATIONS = [
    { id: 'voidtouched', name: 'Voidtouched', mult: 135 },
    { id: 'disco', name: 'Disco', mult: 125 },
    { id: 'celestial', name: 'Celestial', mult: 120 },
    { id: 'shocked', name: 'Shocked', mult: 100 },
    { id: 'zombified', name: 'Zombified', mult: 25 },
    { id: 'frozen', name: 'Frozen', mult: 10 },
    { id: 'heavenly', name: 'Heavenly', mult: 5 },
    { id: 'honeyglazed', name: 'HoneyGlazed', mult: 5 },
    { id: 'bloodlit', name: 'Bloodlit', mult: 4 },
    { id: 'pollinated', name: 'Pollinated', mult: 3 },
    { id: 'moonlit', name: 'Moonlit', mult: 2 },
    { id: 'wet', name: 'Wet', mult: 2 },
    { id: 'chilled', name: 'Chilled', mult: 2 },
    { id: 'chocolate', name: 'Chocolate', mult: 2 }
  ];

  const elCrop = document.getElementById('cropSelect');
  const elWeight = document.getElementById('weightInput');
  const elQty = document.getElementById('qtyInput');
  const elMutGrid = document.getElementById('mutGrid');
  const elFinal = document.getElementById('finalVal');
  const elMultSub = document.getElementById('multSub');
  const elTheirVal = document.getElementById('theirVal');
  const elVerdict = document.getElementById('tradeVerdict');

  let variantMult = 50; // Default Rainbow so user sees awesome instant result!
  let activeMuts = new Set(['shocked', 'celestial']);
  let latestValue = 0;

  function fmt(n) {
    if (n >= 1e12) return (n / 1e12).toFixed(2) + 'T';
    if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
    return Math.round(n).toLocaleString();
  }

  function calc() {
    const crop = CROPS.find(c => c.id === elCrop.value) || CROPS[0];
    const kg = Math.max(0.1, parseFloat(elWeight.value) || crop.baseKg);
    const qty = Math.max(1, parseInt(elQty.value, 10) || 1);

    // Grow a Garden stacking formula:
    // EnvMult = 1 + sum(mult - 1) for each active environmental mutation
    let envAdd = 0;
    activeMuts.forEach(id => {
      const m = MUTATIONS.find(x => x.id === id);
      if (m) envAdd += (m.mult - 1);
    });
    const envTotal = 1 + envAdd;
    const totalMult = variantMult * envTotal;
    const weightRatio = Math.max(1, kg / crop.baseKg);
    const singleVal = crop.baseVal * (weightRatio * weightRatio) * totalMult;
    latestValue = singleVal * qty;

    elFinal.textContent = `${fmt(latestValue)} Sheckles`;
    elMultSub.textContent = `Exact: ${Math.round(latestValue).toLocaleString()} ¢  •  Total Multiplier: ${totalMult.toLocaleString()}x (Variant ${variantMult}x × Env ${envTotal}x)`;
    updateTrade();
  }

  function updateTrade() {
    const their = parseFloat(elTheirVal.value) || 0;
    if (their <= 0) {
      elVerdict.className = 'trade-verdict v-fair';
      elVerdict.textContent = 'Enter their offered Sheckles value above to check Win / Fair / Lose';
      return;
    }
    const ratio = their / Math.max(1, latestValue);
    if (ratio >= 1.1) {
      elVerdict.className = 'trade-verdict v-win';
      elVerdict.textContent = `✅ BIG WIN! Their offer is +${Math.round((ratio - 1) * 100)}% higher than your crop`;
    } else if (ratio >= 0.9) {
      elVerdict.className = 'trade-verdict v-fair';
      elVerdict.textContent = `⚖️ FAIR TRADE (Within ±10% of equal Sheckles value)`;
    } else {
      elVerdict.className = 'trade-verdict v-lose';
      elVerdict.textContent = `❌ LOSE! You are overpaying by ${Math.round((1 - ratio) * 100)}% — ask for adds!`;
    }
  }

  // Populate crops
  CROPS.forEach(c => {
    const o = document.createElement('option');
    o.value = c.id; o.textContent = `${c.name} (Base: ${fmt(c.baseVal)} ¢ / ${c.baseKg}kg)`;
    elCrop.appendChild(o);
  });
  const params = new URLSearchParams(window.location.search);
  const qCrop = params.get('crop');
  const qKg = parseFloat(params.get('kg'));
  const qMuts = params.get('muts');
  const matchedCrop = CROPS.find(c => c.id === qCrop);
  elCrop.value = matchedCrop ? matchedCrop.id : 'candy_blossom';
  elWeight.value = (!isNaN(qKg) && qKg > 0) ? String(qKg) : (matchedCrop ? String(matchedCrop.baseKg * 4) : '12');
  if (qMuts) {
    activeMuts = new Set(qMuts.split(',').filter(id => MUTATIONS.some(m => m.id === id)));
  }

  // Populate mutations
  function renderMuts() {
    elMutGrid.innerHTML = '';
    MUTATIONS.forEach(m => {
      const chip = document.createElement('div');
      chip.className = 'mchip' + (activeMuts.has(m.id) ? ' on' : '');
      chip.innerHTML = `<span>${m.name}</span><span class="mx">${m.mult}x</span>`;
      chip.addEventListener('click', () => {
        if (activeMuts.has(m.id)) activeMuts.delete(m.id); else activeMuts.add(m.id);
        renderMuts();
        calc();
      });
      elMutGrid.appendChild(chip);
    });
  }

  document.querySelectorAll('.vbtn').forEach(b => {
    b.addEventListener('click', () => {
      document.querySelectorAll('.vbtn').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      variantMult = parseInt(b.dataset.mult, 10);
      calc();
    });
  });

  elCrop.addEventListener('change', () => {
    const crop = CROPS.find(c => c.id === elCrop.value);
    if (crop) elWeight.value = String(crop.baseKg * 2);
    calc();
  });
  elWeight.addEventListener('input', calc);
  elQty.addEventListener('input', calc);
  elTheirVal.addEventListener('input', updateTrade);

  document.getElementById('btnClearMuts').addEventListener('click', () => {
    activeMuts.clear(); renderMuts(); calc();
  });
  document.getElementById('btnMaxStack').addEventListener('click', () => {
    ['voidtouched', 'disco', 'celestial', 'shocked', 'frozen'].forEach(id => activeMuts.add(id));
    renderMuts(); calc();
  });

  renderMuts();
  calc();
})();
