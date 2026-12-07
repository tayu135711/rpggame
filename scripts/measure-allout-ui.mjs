#!/usr/bin/env node
/* 総攻撃UIの占有測定(軽量版): 実CSSで栄養パネルと連携バナーの矩形を測る。
   ゲーム本体のブートは重いため、stomach.ts が生成するDOM構造を再現してレイアウトだけ測る。
   使い方: node scripts/measure-allout-ui.mjs <outDir> */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(ROOT, 'e2e-report', 'allout-scope-ui', 'layout');

const HARNESS = `<!doctype html><html lang="ja"><head><meta charset="utf-8">
<link rel="stylesheet" href="/css/style.css">
<style>html,body{margin:0;padding:0;background:#2a2438;height:100%;overflow:hidden}</style>
</head><body>
<div id="battle-nutrition-feedback" class="show has-allout-ready">
  <div class="battle-nutrition-title"><span>胃袋の栄養</span></div>
  <div class="battle-nutrition-slots"><button type="button" class="battle-nutrition-slot nutrition-protein picked is-weakness" aria-pressed="true"><span class="slot-weak-badge">弱点</span><span class="slot-name">たんぱく質</span><span class="slot-el">炎</span></button><button type="button" class="battle-nutrition-slot nutrition-fat" aria-pressed="false"><span class="slot-name">脂質</span><span class="slot-el">水</span></button><button type="button" class="battle-nutrition-slot empty">―</button></div>
  <div class="nutrition-allout-wrap has-special"><button type="button" id="btn-nutrition-all-out" class="nutrition-all-out-trigger is-weak-hit"><span class="btn-cap">特殊必殺技</span><span class="btn-main">炎</span><span class="btn-weak">弱点</span></button><button type="button" id="btn-normal-all-out" class="normal-all-out-trigger"><span class="btn-cap">ふつう</span><span class="btn-main">総攻撃</span></button></div>
</div>
<script>
window.__bannerOld = function(){
  document.getElementById('coop-banner')?.remove();
  const el=document.createElement('div'); el.id='coop-banner';
  el.style.cssText='position:fixed; left:0; right:0; top:16%; text-align:center; z-index:60; pointer-events:none;'
    +'opacity:1; transform:scale(1); font-weight:900; letter-spacing:0.06em; color:#fff;'
    +'text-shadow: 0 0 10px #ff8a28, 0 0 24px #ff8a28, 3px 3px 0 #000, -3px -3px 0 #000, 3px -3px 0 #000, -3px 3px 0 #000;';
  const t=document.createElement('div'); t.style.cssText='font-size:clamp(28px, 9vw, 56px); line-height:1.1;'; t.textContent='そうこうげき！';
  const s=document.createElement('div'); s.style.cssText='font-size:clamp(13px, 3.6vw, 20px); margin-top:6px;'; s.textContent='たんぱく質の力 ── 炎の連携攻撃';
  el.appendChild(t); el.appendChild(s); document.body.appendChild(el);
};
window.__bannerNew = function(){
  document.getElementById('coop-banner')?.remove();
  const el=document.createElement('div'); el.id='coop-banner';
  el.style.cssText='position:fixed; left:50%; top:9%; max-width:94vw; text-align:center; z-index:60; pointer-events:none;'
    +'opacity:1; transform:translateX(-50%) scale(1); font-weight:900; letter-spacing:0.06em; color:#fff;'
    +'text-shadow: 0 0 8px #ff8a28, 0 0 16px #ff8a28, 2px 2px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000;';
  const t=document.createElement('div'); t.style.cssText='font-size:clamp(20px, 5.2vw, 34px); line-height:1.1;'; t.textContent='そうこうげき！';
  const s=document.createElement('div'); s.style.cssText='font-size:clamp(11px, 2.4vw, 15px); margin-top:4px;'; s.textContent='たんぱく質の力 ── 炎の連携攻撃';
  el.appendChild(t); el.appendChild(s); document.body.appendChild(el);
};
window.__rect = function(sel){
  const el=document.querySelector(sel); if(!el) return null;
  const r=el.getBoundingClientRect(); const cs=getComputedStyle(el);
  if(cs.display==='none'||r.width===0) return null;
  return {x:Math.round(r.x*10)/10,y:Math.round(r.y*10)/10,w:Math.round(r.width*10)/10,h:Math.round(r.height*10)/10};
};
</script></body></html>`;

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  try {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/harness.html') { res.writeHead(200, { 'Content-Type': MIME['.html'] }).end(HARNESS); return; }
    const file = path.normalize(path.join(ROOT, p));
    if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }).end(data);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
const fullChrome = `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.E2E_CHROMIUM_PATH || (existsSync(fullChrome) ? fullChrome : undefined),
  args: ['--no-sandbox'],
});
await mkdir(OUT, { recursive: true });

const results = {};
for (const vp of [{ w: 844, h: 390, name: '844x390' }, { w: 740, h: 360, name: '740x360' }, { w: 1280, h: 720, name: 'pc1280x720' }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(180000);
  await page.goto(BASE + 'harness.html', { waitUntil: 'load', timeout: 180000 });
  await page.waitForTimeout(300);
  const occ = (r) => r ? Math.round((r.w * r.h) / (vp.w * vp.h) * 1000) / 10 : 0;
  const m = {};
  m.panel = await page.evaluate(() => window.__rect('#battle-nutrition-feedback'));
  m.specialBtn = await page.evaluate(() => window.__rect('.nutrition-all-out-trigger'));
  m.normalBtn = await page.evaluate(() => window.__rect('.normal-all-out-trigger'));
  m.slot = await page.evaluate(() => window.__rect('.battle-nutrition-slot'));
  m.panelOcc = occ(m.panel);
  await page.screenshot({ timeout: 180000, path: path.join(OUT, `panel-${vp.name}.png`) });
  await page.evaluate(() => window.__bannerOld());
  await page.waitForTimeout(150);
  m.bannerOld = await page.evaluate(() => window.__rect('#coop-banner'));
  m.bannerOldOcc = occ(m.bannerOld);
  await page.screenshot({ timeout: 180000, path: path.join(OUT, `banner-old-${vp.name}.png`) });
  await page.evaluate(() => window.__bannerNew());
  await page.waitForTimeout(150);
  m.bannerNew = await page.evaluate(() => window.__rect('#coop-banner'));
  m.bannerNewOcc = occ(m.bannerNew);
  await page.screenshot({ timeout: 180000, path: path.join(OUT, `banner-new-${vp.name}.png`) });
  results[vp.name] = m;
  console.log(vp.name, JSON.stringify(m));
  await ctx.close();
}
await writeFile(path.join(OUT, 'measure.json'), JSON.stringify(results, null, 2));
await browser.close();
server.close();
console.log('done ->', OUT);
