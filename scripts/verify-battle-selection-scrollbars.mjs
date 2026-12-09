#!/usr/bin/env node
/* 戦闘の対象選択・アイテム選択・とくぎパネルにスクロールバーが出ないことの実画面検証。
   使い方: npm run build && node scripts/verify-battle-selection-scrollbars.mjs
   出力: e2e-report/battle-selection-scrollbars/ にスクリーンショットと metrics.json */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'battle-selection-scrollbars');
let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch {
  try { ({ chromium } = await import('/home/hatch/workspace/rpggame/node_modules/playwright-core/index.mjs')); }
  catch { console.error('playwright-core が見つかりません'); process.exit(2); }
}
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist がありません。npm run build を先に'); process.exit(2); }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.normalize(path.join(DIST, p));
    if (!file.startsWith(DIST)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }).end(data);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function evT(page, fn, arg, ms = 300000) {
  for (let a = 0; a < 4; a++) {
    try {
      return await Promise.race([page.evaluate(fn, arg), sleep(ms).then(() => { throw new Error('evaluate timeout'); })]);
    } catch (e) {
      if (!/Execution context was destroyed|Target closed|navigation|evaluate timeout/i.test(String(e.message || e))) throw e;
      await sleep(2000);
    }
  }
  throw new Error('evaluate が繰り返し失敗');
}
let browser = null;
for (let a = 0; a < 4 && !browser; a++) {
  try {
    browser = await chromium.launch({ headless: true, timeout: 600000, args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  } catch (e) { console.error('launch failed', String(e.message || e).slice(0, 160)); await sleep(8000); }
}
if (!browser) process.exit(2);
await mkdir(OUT, { recursive: true });
const metrics = { runs: [] };

async function boot(page) {
  await page.route('https://fonts.googleapis.com/**', r => r.abort()).catch(() => {});
  await page.route('https://fonts.gstatic.com/**', r => r.abort()).catch(() => {});
  await page.addInitScript(() => { try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 })); } catch {} });
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 300000 });
  await page.waitForFunction(() => typeof window.renderPartyRoster === 'function' && typeof ENEMY_TYPES !== 'undefined', null, { timeout: 900000 });
  await sleep(1000);
  await evT(page, () => document.getElementById('btn-title-new')?.click());
  for (let i = 0; i < 600; i++) {
    const st = await evT(page, () => {
      const s = document.getElementById('btn-appearance-start');
      const r = s?.getBoundingClientRect();
      return { confirm: window.confirmDialogOpen === true, ready: !!s && !!r && r.width > 0 && getComputedStyle(s).display !== 'none' };
    }).catch(() => ({}));
    if (st.ready) break;
    if (st.confirm) await evT(page, () => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
    await sleep(400);
  }
  await evT(page, () => document.getElementById('btn-appearance-start')?.click());
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 900000) throw new Error('島に着かない');
    const s = await evT(page, () => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      nameModal: (() => { const el = document.getElementById('name-input-modal'); return !!el && (el.classList.contains('show') || getComputedStyle(el).display !== 'none'); })(),
      confirm: window.confirmDialogOpen === true,
      quiz: (() => { const q = document.getElementById('shrine-quiz-modal'); return !!q && getComputedStyle(q).display !== 'none'; })(),
    })).catch(() => null);
    if (!s) { await sleep(400); continue; }
    if (s.confirm) { await evT(page, () => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {}); await sleep(300); continue; }
    if (s.quiz) { await evT(page, () => { const n = document.getElementById('btn-shrine-quiz-next'); if (n && n.style.display !== 'none') n.click(); else document.querySelector('#shrine-quiz-options button')?.click(); }).catch(() => {}); await sleep(300); continue; }
    if (s.nameModal) { await evT(page, () => { const i = document.getElementById('player-name-input'); if (i) i.value = 'てすと'; document.getElementById('name-confirm-btn')?.click(); }).catch(() => {}); await sleep(300); continue; }
    if (s.dlg) { await evT(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(120); continue; }
    if (!s.cut && s.island) break;
    await sleep(350);
  }
  await sleep(800);
  await evT(page, () => {
    storyFlags.seenTakeoIslandTutorial = true; storyFlags.metTakeo = true; storyFlags.drawnFirstAlly = true;
    storyFlags.seenTakeoBattlePractice = true; storyFlags.seenTakeoFirstBattleAdvice = true;
    storyFlags.seenNutritionTutorial = true; storyFlags.seenTakeoAdviceAllOut = true;
  });
}

async function setupBattle(page) {
  await evT(page, () => {
    const mk = (t, lv) => ({ name: t.name, isTrainer: false, element: t.element || 'light', typeRef: t, skillProfile: t.skillProfile || null, level: lv, exp: 0, hp: 300, maxHp: 420, atk: 62, rarity: t.rarity || 3, equips: { 頭: null, 服: null, 足: null }, mp: 30, maxMp: 60 });
    party.length = 0;
    for (const n of ['板チョコ', 'ビターチョコドロップ', 'ぷにあくあ']) {
      const t = ENEMY_TYPES.find(x => x && x.name === n); if (t) party.push(mk(t, 31));
    }
    let i = 3;
    while (party.length < 3 && i < ENEMY_TYPES.length) { const t = ENEMY_TYPES[i++]; if (t && t.name && !party.some(p => p.name === t.name)) party.push(mk(t, 31)); }
    TRAINER.level = 31; TRAINER.maxHp = 420; TRAINER.hp = 300; TRAINER.atk = 62; TRAINER.mp = 30; TRAINER.maxMp = 60;
    // 全品目を持たせて最大行数(8品目)にする
    consumables.potion = 5; consumables.potionM = 3; consumables.potionL = 2; consumables.potionMax = 1;
    consumables.revive = 2; consumables.reviveM = 1; consumables.reviveMax = 1; consumables.mpPotion = 3;
    party[2].hp = 0; // 復活の対象もいる状態
    if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
    const t = ENEMY_TYPES.find(x => x && x.name === '板チョコ') || ENEMY_TYPES[3];
    const hp = Math.max(200, t.baseHp || 200);
    startBattle({ type: t, hp, maxHp: hp, alive: true, isBoss: false, mesh: null, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false });
  });
  const t0 = Date.now();
  for (;;) {
    const s = await evT(page, () => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      ready: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && b.offsetParent !== null && !b.disabled; })(),
      practice: typeof battleTutorialPracticeActive !== 'undefined' ? battleTutorialPracticeActive : null,
    })).catch(() => ({}));
    if (s.ready && !s.dlg) break;
    if (Date.now() - t0 > 300000) throw new Error('コマンド選択にならない');
    if (s.dlg) { await evT(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(120); continue; }
    if (s.practice) { await evT(page, () => { document.querySelector('#btn-normal-atk')?.click(); }).catch(() => {}); await sleep(700); continue; }
    await sleep(400);
  }
}

const MEASURE = (panelId) => {
  const panel = document.getElementById(panelId);
  const pr = panel.getBoundingClientRect();
  const list = document.getElementById(panelId === 'item-panel' ? 'item-panel-list' : 'skill-panel-scroll');
  const rows = [...panel.querySelectorAll('.item-row, .skill-choice-btn')].map(el => {
    const r = el.getBoundingClientRect();
    return { text: (el.textContent || '').trim().slice(0, 24), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right),
      insidePanel: r.top >= pr.top - 1 && r.bottom <= pr.bottom + 1 && r.left >= pr.left - 1 && r.right <= pr.right + 1,
      inViewport: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth };
  });
  return {
    panel: { top: Math.round(pr.top), bottom: Math.round(pr.bottom), left: Math.round(pr.left), right: Math.round(pr.right), height: Math.round(pr.height) },
    viewport: { w: innerWidth, h: innerHeight },
    panelInViewport: pr.top >= 0 && pr.bottom <= innerHeight && pr.left >= 0 && pr.right <= innerWidth,
    listScroll: list ? { scrollHeight: list.scrollHeight, clientHeight: list.clientHeight, scrollWidth: list.scrollWidth, clientWidth: list.clientWidth, needsScroll: list.scrollHeight > list.clientHeight + 1, overflowY: getComputedStyle(list).overflowY, overflowX: getComputedStyle(list).overflowX, gutter: getComputedStyle(list).scrollbarGutter } : null,
    rows, allRowsVisible: rows.length > 0 && rows.every(r => r.insidePanel && r.inViewport),
  };
};


async function shot(page, name) {
  for (let a = 0; a < 2; a++) {
    try { await page.screenshot({ path: path.join(OUT, name), timeout: 90000 }); return; }
    catch (e) { console.log(`screenshot retry ${name}: ${String(e.message || e).slice(0, 80)}`); await sleep(3000); }
  }
  console.log(`screenshot failed (continued): ${name}`);
}
async function saveMetrics() { await writeFile(path.join(OUT, 'metrics.json'), JSON.stringify(metrics, null, 2)); }

for (const vp of [{ name: 'pc', width: 1280, height: 720 }, { name: 'phone844', width: 844, height: 390 }]) {
  const run = { viewport: vp.name, checks: {} };
  metrics.runs.push(run);
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  const page = await ctx.newPage();
  console.log(`== ${vp.name}`);
  await boot(page);
  await setupBattle(page);
  await sleep(600);
  // アイテム一覧(8品目)
  await evT(page, () => document.getElementById('btn-item')?.click());
  await sleep(500);
  run.checks.itemList = await evT(page, MEASURE, 'item-panel');
  await saveMetrics(); await shot(page, `${vp.name}-item-list.png`); console.log(`  ${vp.name} itemList done`);
  // 対象選択(味方: 生存3人)
  await evT(page, () => document.getElementById('btn-use-potion')?.click());
  await sleep(400);
  run.checks.itemTarget = await evT(page, MEASURE, 'item-panel');
  await saveMetrics(); await shot(page, `${vp.name}-item-target.png`); console.log(`  ${vp.name} itemTarget done`);
  // 復活の対象選択(倒れた1人)
  await evT(page, () => document.getElementById('btn-item-target-back')?.click());
  await sleep(300);
  await evT(page, () => document.getElementById('btn-use-revive')?.click());
  await sleep(400);
  run.checks.reviveTarget = await evT(page, MEASURE, 'item-panel');
  await saveMetrics(); await shot(page, `${vp.name}-revive-target.png`); console.log(`  ${vp.name} reviveTarget done`);
  await evT(page, () => document.getElementById('btn-item-target-back')?.click());
  await sleep(300);
  await evT(page, () => document.getElementById('btn-item-close')?.click());
  await sleep(300);
  // とくぎパネル
  await evT(page, () => document.getElementById('btn-skill')?.click());
  await sleep(500);
  run.checks.skillPanel = await evT(page, MEASURE, 'skill-panel');
  await saveMetrics(); await shot(page, `${vp.name}-skill-panel.png`); console.log(`  ${vp.name} skillPanel done`);
  // とくぎ切り替え(選択リストがあれば2回切り替えて再計測)
  const switched = await evT(page, () => {
    const btns = document.querySelectorAll('#skill-panel-list button[data-skill-choice]');
    if (btns.length < 2) return 0;
    btns[1].click(); btns[0].click();
    return btns.length;
  });
  await sleep(300);
  run.checks.skillSwitchCount = switched;
  run.checks.skillPanelAfterSwitch = await evT(page, MEASURE, 'skill-panel');
  await saveMetrics();
  await ctx.close();
}
await browser.close();
server.close();
await writeFile(path.join(OUT, 'metrics.json'), JSON.stringify(metrics, null, 2));
let ok = true;
for (const run of metrics.runs) {
  for (const [k, v] of Object.entries(run.checks)) {
    if (v && typeof v === 'object' && 'allRowsVisible' in v) {
      // とくぎパネルは PR #108 の確保方式: 縦スクロール可でも、横スクロール無し+場所確保ならちらつきなしとして合格
      const skillReserveOk = k.startsWith('skillPanel') && v.listScroll?.gutter === 'stable' && v.listScroll.scrollWidth <= v.listScroll.clientWidth + 1;
      const good = v.panelInViewport && v.allRowsVisible && (!v.listScroll?.needsScroll || skillReserveOk);
      console.log(`${run.viewport} ${k}: panelInViewport=${v.panelInViewport} allRowsVisible=${v.allRowsVisible} needsScroll=${v.listScroll?.needsScroll} rows=${v.rows.length}`);
      if (!good) ok = false;
    }
  }
}
for (const run of metrics.runs) {
  const a = run.checks.skillPanel?.listScroll, b = run.checks.skillPanelAfterSwitch?.listScroll;
  if (a && b) {
    const same = a.clientWidth === b.clientWidth;
    console.log(`${run.viewport} skillSwitchWidth: before=${a.clientWidth} after=${b.clientWidth} same=${same}`);
    if (!same) ok = false;
  }
}
console.log(ok ? 'ALL OK' : 'SOME FAILED');
process.exit(ok ? 0 : 1);
