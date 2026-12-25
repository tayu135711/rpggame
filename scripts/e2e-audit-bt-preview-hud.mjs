// 周BT 確認: 探索プレビュー・ステージ選択・航行HUDの表示一致(2巡目)
//  - ジンジャーブレッド将軍プレビュー(PC1280x720 / 740x360撮影・帯計測)
//  - 初期選択(後半ステージ)が一覧の見える範囲に入るか
//  - 試練画面を閉じてステージ選択へ戻ったとき焦点が残るか
//  - イベント103の門前警告に推奨Lv・仲間不足が出るか
// 使い方: npm run build のあと node scripts/e2e-audit-bt-preview-hud.mjs <出力先>
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'audit-bt');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME_PATH
  || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  fs.readFile(path.join(root, 'dist', p), (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${server.address().port}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail) => {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
};

let browser = null;
try {
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  const ev = (fn, arg) => page.evaluate(fn, arg).catch((e) => { console.log('[eval-error] ' + String(e).slice(0, 300)); return null; });
  const saveDump = JSON.parse(fs.readFileSync(path.join(root, '..', '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
  await page.addInitScript((dump) => {
    for (const [k, v] of Object.entries(dump)) { try { localStorage.setItem(k, v); } catch (e) {} }
    try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 })); } catch (e) {}
    try { Element.prototype.requestFullscreen = () => Promise.resolve(); } catch (e) {}
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = () => Promise.resolve({ scope: location.href, addEventListener() {}, removeEventListener() {}, unregister: () => Promise.resolve(true), update: () => Promise.resolve() });
    }
  }, saveDump);
  await page.goto(BASE, { waitUntil: 'commit', timeout: 120000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
  for (let tries = 0; ; tries++) {
    if (await ev(() => typeof window.openStageSelectScreen === 'function' && !!document.getElementById('btn-title-continue'))) break;
    if (tries > 200) throw new Error('ゲームが読み込めない');
    await sleep(1500);
  }
  await sleep(3000);
  await ev(() => document.getElementById('btn-title-continue')?.click());
  await sleep(4000);

  // A) ステージ2(ジンジャー)プレビュー PC
  await ev(() => { STAGES.forEach((s) => { s.unlocked = true; }); window.openStageSelectScreen(2); });
  // 素材ボスの到着再撮影が終わるまで待つ(仮姿の卵型で撮らない)
  for (let i = 0; i < 20; i++) {
    if (await ev(() => window.__stagePreviewBossPending == null)) break;
    await sleep(2000);
  }
  await ev(() => { window.sailHideFirstDepartGuide?.(); document.querySelectorAll('#dialogue-box, .dialogue-box').forEach((e) => { e.style.display = 'none'; }); });
  await sleep(800);
  const pc = await ev(() => ({
    name: document.getElementById('stage-detail-name')?.textContent,
    boss: document.getElementById('stage-detail-boss-name')?.textContent,
    lv: document.getElementById('stage-detail-lv-badge')?.textContent,
    heroH: Math.round(document.getElementById('stage-preview-hero')?.getBoundingClientRect().height || 0),
  }));
  console.log('[pc]', JSON.stringify(pc));
  check('PC: ステージ2ボス札がジンジャーブレッド将軍', !!pc && pc.boss === 'ボス：ジンジャーブレッド将軍', JSON.stringify(pc));
  await page.screenshot({ path: path.join(OUT, 'pc-1280x720-stage2-preview.png'), timeout: 180000 });

  // B) 740x360 帯計測+後半ステージ初期選択の見え方
  await page.setViewportSize({ width: 740, height: 360 });
  await sleep(800);
  await ev(() => { window.closeStageSelectScreen(); window.openStageSelectScreen(16); });
  await sleep(2500);
  const mob = await ev(() => {
    const grid = document.getElementById('stage-select-grid');
    const pane = document.getElementById('stage-list-pane');
    const sel = grid?.querySelector('.stage-list-item.selected');
    const gr = pane?.getBoundingClientRect(); const sr = sel?.getBoundingClientRect();
    const hero = document.getElementById('stage-preview-hero')?.getBoundingClientRect();
    const depart = document.getElementById('btn-depart')?.getBoundingClientRect();
    return {
      selText: sel?.textContent?.trim().slice(0, 30),
      selVisible: !!(gr && sr && sr.bottom > gr.top && sr.top < gr.bottom),
      gridH: Math.round(gr?.height || 0), selTop: Math.round(sr?.top || 0), gridTop: Math.round(gr?.top || 0), gridBottom: Math.round(gr?.bottom || 0),
      heroH: Math.round(hero?.height || 0), heroW: Math.round(hero?.width || 0),
      departBottom: Math.round(depart?.bottom || 0), vh: window.innerHeight,
      docScrollW: document.documentElement.scrollWidth, iw: window.innerWidth,
      boss: document.getElementById('stage-detail-boss-name')?.textContent,
    };
  });
  console.log('[740x360]', JSON.stringify(mob));
  check('740x360: 初期選択ステージ16が一覧の見える範囲にある', !!mob && mob.selVisible, JSON.stringify(mob));
  check('740x360: プレビュー帯が収まり横スクロールなし', !!mob && mob.heroH > 40 && mob.docScrollW <= mob.iw + 1 && mob.departBottom <= mob.vh + 1, JSON.stringify(mob));
  await page.screenshot({ path: path.join(OUT, 'mobile-740x360-stage16-preview.png'), timeout: 180000 });
  await ev(() => { window.openStageSelectScreen(2); });
  await sleep(2000);
  await page.screenshot({ path: path.join(OUT, 'mobile-740x360-stage2-preview.png'), timeout: 180000 });

  // C) 試練画面を閉じて戻ったときの焦点
  await page.setViewportSize({ width: 1280, height: 720 });
  await sleep(500);
  await ev(() => { window.closeStageSelectScreen(); window.openStageSelectScreen(); });
  await sleep(1200);
  await ev(() => document.getElementById('tab-stage-ex')?.click());
  await sleep(1000);
  const exOpen = await ev(() => document.getElementById('ex-stage-select-screen')?.style.display);
  await ev(() => document.getElementById('btn-ex-stage-select-exit')?.click());
  await sleep(800);
  const focusBack = await ev(() => ({
    activeId: document.activeElement?.id || document.activeElement?.tagName,
    stageDisplay: document.getElementById('stage-select-screen')?.style.display,
    exDisplay: document.getElementById('ex-stage-select-screen')?.style.display,
  }));
  console.log('[focus]', JSON.stringify({ exOpen, focusBack }));
  check('試練を閉じたら焦点がステージ選択画面の中へ戻る',
    !!focusBack && focusBack.stageDisplay === 'block'
      && focusBack.activeId !== 'BODY' && focusBack.activeId !== 'btn-ex-stage-select-exit',
    JSON.stringify(focusBack));

  // D) イベント103門前警告: 推奨Lv36・仲間なし・薬は十分
  const gateMsg = await ev(() => {
    window.closeStageSelectScreen();
    currentStageNo = 103;
    party.length = 0;
    TRAINER.level = 10; TRAINER.hp = TRAINER.maxHp || 100; TRAINER.molded = false;
    window.consumables = { potion: 5, revive: 2 };
    bossGate = { mesh: null, x: null, z: null, triggered: false, promptOpen: false, promptAnswered: false, kind: 'boss', label: '', desc: '', nextAction: () => {} };
    showGateConfirm();
    return document.getElementById('generic-confirm-message')?.textContent
      || document.querySelector('#generic-confirm-panel')?.textContent?.trim().slice(0, 300) || '';
  });
  await sleep(600);
  const gateMsg2 = gateMsg || await ev(() => document.querySelector('#generic-confirm-panel')?.textContent?.trim().slice(0, 300) || '');
  console.log('[gate103]', JSON.stringify(gateMsg2));
  check('イベント103門前警告に推奨Lvと仲間不足が出る',
    !!gateMsg2 && gateMsg2.includes('推奨Lv.36') && gateMsg2.includes('仲間が いない'),
    JSON.stringify(gateMsg2));
  await page.screenshot({ path: path.join(OUT, 'pc-1280x720-event103-gate.png'), timeout: 180000 });

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
}
