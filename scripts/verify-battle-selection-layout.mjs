#!/usr/bin/env node
/* 戦闘の対象選択・アイテム選択・とくぎパネルのレイアウト検証(軽量版)。
実物の css/style.css と index.html のパネル構造を使い、ゲーム本体を起動せずに
最悪ケース(アイテム8品目・味方4人・長い名前/説明)で収まりを測る。
実ゲームでの通し確認は scripts/verify-battle-selection-scrollbars.mjs が担う。
使い方: node scripts/verify-battle-selection-layout.mjs
出力: e2e-report/battle-selection-scrollbars/layout-*.png と metrics-layout.json */
import { readFile, mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath} from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'e2e-report', 'battle-selection-scrollbars');
let chromium;
try { ({ chromium} = await import('playwright-core'));}
catch {
try { ({ chromium} = await import('/home/hatch/workspace/rpggame/node_modules/playwright-core/index.mjs'));}
catch { console.error('playwright-core が見つかりません'); process.exit(2);}
}
const css = await readFile(path.join(ROOT, 'css', 'style.css'), 'utf8');
await mkdir(OUT, { recursive: true});

const ICON = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
const itemRow = (id, icon, name, detail, count, disabled = false) => `
<div class="item-row">
<span class="item-row-label">
<span class="item-row-icon" aria-hidden="true">${icon}</span>
<span class="item-row-copy"><strong>${name}</strong><small>のこり${count}　·　${detail}</small></span>
</span>
<button class="btn" id="${id}" ${disabled? 'disabled': ''}>つかう</button>
</div>`;
const targetRow = (name, hp, maxHp) => `
<div class="item-row item-target-row">
<img class="item-target-icon" src="${ICON}" alt="${name}">
<span class="item-target-name">${name}<br><span class="item-target-hp">HP ${hp}/${maxHp} (${Math.round(hp / maxHp * 100)}%)</span></span>
<button class="btn">えらぶ</button>
</div>`;

const ITEMS_HTML = [
itemRow('btn-use-potion', '🧪', 'きずぐすり', 'HP +60', 5),
itemRow('btn-use-potionM', '🧪', 'いいきずぐすり', 'HP +110', 3),
itemRow('btn-use-potionL', '🧪', 'すごいきずぐすり', 'HP +200', 2),
itemRow('btn-use-potionMax', '🧪', 'まんたんぐすり', 'HP全回復', 1),
itemRow('btn-use-revive', '✨', 'ふっかつのくすり', 'HP50%で復活', 2, true),
itemRow('btn-use-reviveM', '✨', 'いいふっかつのくすり', 'HP75%で復活', 1, true),
itemRow('btn-use-reviveMax', '✨', 'せいなるふっかつのくすり', 'HP100%で復活', 1, true),
itemRow('btn-use-mp-potion', '💧', 'MPのくすり', 'MP全回復', 3),
].join('');
const TARGETS_HTML = [
targetRow('ビターチョコドロップ', 300, 420),
targetRow('マスクメロン将軍', 1234, 2000),
targetRow('ダークモンブラン', 45, 380),
targetRow('カビカビ船長', 420, 420),
].join('') + '<button class="btn" id="btn-item-target-back">もどる</button>';
const REVIVE_HTML = [
targetRow('ビターチョコドロップ', 0, 420),
targetRow('マスクメロン将軍', 0, 2000),
targetRow('ダークモンブラン', 0, 380),
].join('') + '<button class="btn" id="btn-item-target-back">もどる</button>';
const SKILL_LIST_HTML = `
<button class="skill-choice-btn selected" data-skill-choice="0">▶ あみめディバイド</button>
<button class="skill-choice-btn" data-skill-choice="1">メロンのあみあみバリア</button>`;
const SKILL_DESC_LONG = 'メロンの網目を刃に変えて敵全体を切り裂く。ダメージは攻撃力の1.8倍。さらに命中した敵の防御力を3ターンの間25%下げる。ボス級の敵には防御低下の効果が半分になる。';
const SKILL_DESC_SHORT = 'HPを回復する。';

const html = `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><style>${css}</style>
<style>html,body{margin:0;height:100%}#stage{height:100dvh;display:flex;flex-direction:column;background:#223}
#spacer{flex:1 1 auto}.ally-card{height:58px;flex:1;background:rgba(255,255,255,.15);border-radius:6px}
#ally-hp-list{display:flex;gap:6px}</style></head><body>
<div id="stage"><div id="spacer"></div>
<div id="battle-bottom-bar">
<div id="battle-actions"></div>
<div id="ally-hp-list"><div class="ally-card"></div><div class="ally-card"></div><div class="ally-card"></div><div class="ally-card"></div></div>
<div id="item-panel">
<div id="item-panel-title" class="display">アイテム</div>
<div id="item-panel-list"></div>
<button class="btn" id="btn-item-close">とじる</button>
</div>
<div id="skill-panel">
<div id="skill-panel-title" class="display">とくぎ</div>
<div id="skill-panel-scroll">
<div id="skill-panel-list" style="display:none"></div>
<div id="skill-panel-body">
<div id="skill-panel-name"></div>
<div id="skill-panel-desc"></div>
<div id="skill-panel-mp"></div>
</div>
</div>
<div id="skill-panel-buttons">
<button class="btn" id="btn-skill-use">つかう</button>
<button class="btn" id="btn-skill-close">とじる</button>
</div>
</div>
</div></div>
<script>
window.__show = (state) => {
const ip = document.getElementById('item-panel'), sp = document.getElementById('skill-panel');
const list = document.getElementById('item-panel-list'), title = document.getElementById('item-panel-title');
ip.style.display = 'none'; sp.style.display = 'none';
if (state === 'itemList') { title.textContent = 'アイテム'; list.innerHTML = ${JSON.stringify(ITEMS_HTML)}; ip.style.display = 'flex';}
if (state === 'itemTarget') { title.textContent = 'だれに つかう？'; list.innerHTML = ${JSON.stringify(TARGETS_HTML)}; ip.style.display = 'flex';}
if (state === 'reviveTarget') { title.textContent = 'だれを ふっかつさせる？'; list.innerHTML = ${JSON.stringify(REVIVE_HTML)}; ip.style.display = 'flex';}
if (state.startsWith('skill')) {
const sl = document.getElementById('skill-panel-list');
sl.style.display = 'flex'; sl.innerHTML = ${JSON.stringify(SKILL_LIST_HTML)};
document.getElementById('skill-panel-name').textContent = state === 'skillLong'? 'あみめディバイド': 'メロンのあみあみバリア';
document.getElementById('skill-panel-desc').textContent = state === 'skillLong'? ${JSON.stringify(SKILL_DESC_LONG)}: ${JSON.stringify(SKILL_DESC_SHORT)};
document.getElementById('skill-panel-mp').textContent = 'MP 12';
sp.style.display = 'flex';
}
};
window.__measure = (panelId) => {
const panel = document.getElementById(panelId);
const pr = panel.getBoundingClientRect();
const list = document.getElementById(panelId === 'item-panel'? 'item-panel-list': 'skill-panel-scroll');
const rows = [...panel.querySelectorAll('.item-row,.skill-choice-btn')].map(el => {
const r = el.getBoundingClientRect();
return { text: (el.textContent || '').trim().slice(0, 20), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right),
insidePanel: r.top >= pr.top - 1 && r.bottom <= pr.bottom + 1 && r.left >= pr.left - 1 && r.right <= pr.right + 1,
inViewport: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth};
});
const small = panel.querySelector('.item-row-copy small');
const footerBtns = [...panel.querySelectorAll('#btn-item-close, #btn-skill-use, #btn-skill-close')].map(el => {
  const r = el.getBoundingClientRect();
  return { id: el.id, insidePanel: r.top >= pr.top - 1 && r.bottom <= pr.bottom + 1, inViewport: r.top >= 0 && r.bottom <= innerHeight, h: Math.round(r.height) };
});
return {
  footerBtns, footerOk: footerBtns.every(b => b.insidePanel && b.inViewport),
panel: { top: Math.round(pr.top), bottom: Math.round(pr.bottom), left: Math.round(pr.left), right: Math.round(pr.right), height: Math.round(pr.height)},
viewport: { w: innerWidth, h: innerHeight},
panelInViewport: pr.top >= 0 && pr.bottom <= innerHeight && pr.left >= 0 && pr.right <= innerWidth,
docScrollW: document.documentElement.scrollWidth,
listScroll: list? { scrollHeight: list.scrollHeight, clientHeight: list.clientHeight, scrollWidth: list.scrollWidth, clientWidth: list.clientWidth,
needsScroll: list.scrollHeight > list.clientHeight + 1,
overflowY: getComputedStyle(list).overflowY, overflowX: getComputedStyle(list).overflowX, gutter: getComputedStyle(list).scrollbarGutter}: null,
smallFontPx: small? parseFloat(getComputedStyle(small).fontSize): null,
rows, allRowsVisible: rows.length > 0 && rows.every(r => r.insidePanel && r.inViewport),
};
};
</script></body></html>`;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let browser = null;
for (let a = 0; a < 4 &&!browser; a++) {
try { browser = await chromium.launch({ headless: true, timeout: 300000, args: ['--no-sandbox']});}
catch (e) { console.error('launch failed', String(e.message || e).slice(0, 120)); await sleep(5000);}
}
if (!browser) process.exit(2);

const metrics = { runs: []};
const VIEWPORTS = [
{ name: 'pc', width: 1280, height: 720},
{ name: 'phone844', width: 844, height: 390},
{ name: 'phone915', width: 915, height: 412},
];
const STATES = [
{ state: 'itemList', panel: 'item-panel'},
{ state: 'itemTarget', panel: 'item-panel'},
{ state: 'reviveTarget', panel: 'item-panel'},
{ state: 'skillLong', panel: 'skill-panel'},
{ state: 'skillShort', panel: 'skill-panel'},
];
for (const vp of VIEWPORTS) {
const run = { viewport: vp.name, checks: {}};
metrics.runs.push(run);
const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height}});
const page = await ctx.newPage();
await page.setContent(html, { waitUntil: 'load', timeout: 120000});
await sleep(300);
for (const s of STATES) {
await page.evaluate((st) => window.__show(st), s.state);
await sleep(150);
run.checks[s.state] = await page.evaluate((p) => window.__measure(p), s.panel);
await page.screenshot({ path: path.join(OUT, `layout-${vp.name}-${s.state}.png`), timeout: 120000});
}
await ctx.close();
}
await browser.close();
await writeFile(path.join(OUT, 'metrics-layout.json'), JSON.stringify(metrics, null, 2));

let ok = true;
for (const run of metrics.runs) {
for (const [k, v] of Object.entries(run.checks)) {
const isSkill = k.startsWith('skill');
const skillReserveOk = isSkill && v.listScroll?.gutter === 'stable' && v.listScroll.scrollWidth <= v.listScroll.clientWidth + 1;
const fontOk = v.smallFontPx == null || v.smallFontPx >= 12;
const good = v.panelInViewport && v.allRowsVisible && v.footerOk && v.docScrollW <= v.viewport.w + 1 && fontOk && (!v.listScroll?.needsScroll || skillReserveOk);
console.log(`${run.viewport} ${k}: panelInViewport=${v.panelInViewport} allRowsVisible=${v.allRowsVisible} footerOk=${v.footerOk} needsScroll=${v.listScroll?.needsScroll} gutter=${v.listScroll?.gutter} rows=${v.rows.length} panelH=${v.panel.height} font=${v.smallFontPx} -> ${good? 'OK': 'NG'}`);
if (!good) ok = false;
}
const a = run.checks.skillLong?.listScroll, b = run.checks.skillShort?.listScroll;
if (a && b) {
const same = a.clientWidth === b.clientWidth;
console.log(`${run.viewport} skillSwitchWidth: long=${a.clientWidth} short=${b.clientWidth} same=${same}`);
if (!same) ok = false;
}
}
console.log(ok? 'ALL OK': 'SOME FAILED');
process.exit(ok? 0: 1);
