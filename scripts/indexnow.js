const urls = [
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/es/",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/pt/",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/ja/",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/zh/",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/all-mutations-multipliers.html",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/best-high-value-crops.html",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/candy-blossom-value-calculator.html",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/bone-blossom-value-calculator.html",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/moon-blossom-value-calculator.html",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/dragon-pepper-value-calculator.html",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/sunflower-value-calculator.html",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/beanstalk-value-calculator.html",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/voidtouched-mutation-calculator.html",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/shocked-celestial-disco-combo.html",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/trade-value-win-fair-lose-guide.html",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/weight-scaling-formula-explained.html",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/about.html",
  "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/privacy.html"
];
fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({
    host: "acfun233333-boop.github.io",
    key: "f4c8a9e2b7d14036958e2a1c6f3b0d94",
    keyLocation: "https://acfun233333-boop.github.io/roblox-grow-a-garden-calc/f4c8a9e2b7d14036958e2a1c6f3b0d94.txt",
    urlList: urls
  })
}).then(r => console.log("roblox-grow-a-garden-calc IndexNow HTTP", r.status));
