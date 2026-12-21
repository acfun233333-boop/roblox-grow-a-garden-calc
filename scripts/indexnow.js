'use strict';
const fs = require('fs');
const path = require('path');

const HOST = 'acfun233333-boop.github.io';
const KEY = 'f4c8a9e2b7d14036958e2a1c6f3b0d94';
const SITEMAP_PATH = path.join(__dirname, '..', 'sitemap.xml');

function extractSitemapUrls(xml) {
  return Array.from(String(xml || '').matchAll(/<loc>([^<]+)<\/loc>/g), (m) => m[1].trim()).filter(Boolean);
}

function buildPayload(sitemapPath = SITEMAP_PATH) {
  return {
    host: HOST,
    key: KEY,
    keyLocation: `https://${HOST}/roblox-grow-a-garden-calc/${KEY}.txt`,
    urlList: extractSitemapUrls(fs.readFileSync(sitemapPath, 'utf8'))
  };
}

if (require.main === module) {
  fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(buildPayload())
  }).then((r) => console.log('roblox-grow-a-garden-calc IndexNow HTTP', r.status));
}

module.exports = { HOST, KEY, extractSitemapUrls, buildPayload };
