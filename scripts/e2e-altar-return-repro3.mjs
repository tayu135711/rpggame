// 祭壇「離れて戻る」表示崩れの再現 v2 (子メッシュ・カメラ・照明・材質まで記録)
// 実行: node scripts/e2e-altar-return-repro2.mjs  (dist ビルド済み前提)
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(root, '..', '..', 'altar-return-evidence');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8792;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/index.html`;
const probe = () => new Promise((resolve) => {
  const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
  req.on('error', () => resolve(false));
  req.setTimeout(3000, () => { req.destroy(); resolve(false); });
});
for (let i = 0; i < 120; i++) { if (await probe()) break; await sleep(500); }

const browser = await chromium.launch({ headless: true, executablePath: CHROME, args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));
await page.goto(BASE, { waitUntil: 'commit', timeout: 300000 });

async function ev(fn, arg) {
  for (let i = 0; i < 5; i++) {
    try {
      return await Promise.race([page.evaluate(fn, arg), sleep(60000).then(() => { throw new Error('evaluate timeout'); })]);
    } catch (e) {
      if (String(e).includes('Execution context was destroyed') || String(e).includes('navigation')) { await sleep(1500); continue; }
      throw e;
    }
  }
  throw new Error('evaluate failed after retries');
}
async function waitFor(name, fn, timeout = 120000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const ok = await ev(fn).catch(() => false);
    if (ok) return true;
    await sleep(1000);
  }
  throw new Error('waitFor timeout: ' + name);
}
async function drainDialogues(maxMs = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const st = await ev(() => ({
      dlg: (typeof dialogueOpen !== 'undefined' && dialogueOpen) || false,
      choice: !!document.querySelector('.dialogue-choice-btn'),
      confirm: !!(document.getElementById('gate-confirm-panel') && document.getElementById('gate-confirm-panel').style.display !== 'none' && document.getElementById('gate-confirm-panel').offsetParent !== null),
    })).catch(() => null);
    if (!st || (!st.dlg && !st.choice)) return;
    if (st.choice) await ev(() => document.querySelector('.dialogue-choice-btn')?.click()).catch(() => {});
    else await ev(() => { if (typeof advanceDialogue === 'function') advanceDialogue(); }).catch(() => {});
    await sleep(250);
  }
}

// 新規ゲーム開始 (e2e-stage5-f2-darkness-shot と同じ導線)
for (let t0 = Date.now(), lastLog = 0;;) {
  const st = await ev(() => {
    const tap = document.getElementById('title-tap-start');
    return {
      tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none',
      menuOpen: document.querySelector('.title-menu-open') !== null,
      progress: typeof window.getGameScriptLoadProgress === 'function' ? window.getGameScriptLoadProgress() : 'n/a',
      loadError: typeof window.getGameScriptLoadError === 'function' ? String(window.getGameScriptLoadError()) : 'n/a',
      bodyClass: document.body.className,
    };
  }).catch((e) => ({ err: String(e).slice(0, 200) }));
  if (Date.now() - lastLog > 20000) { lastLog = Date.now(); console.log('[title-wait]', JSON.stringify(st)); }
  if (st && st.menuOpen) break;
  if (st && st.tapVisible) await ev(() => document.getElementById('title-tap-start').click()).catch(() => {});
  if (Date.now() - t0 > 300000) { await page.screenshot({ path: path.join(OUT, '00-title-stuck.png') }).catch(() => {}); throw new Error('タイトルメニューが開かない'); }
  await sleep(800);
}
await waitFor('new button', () => { const b = document.getElementById('btn-title-new'); return !!b && b.getClientRects().length > 0; }, 300000);
await ev(() => document.getElementById('btn-title-new').click());
for (let t0 = Date.now(), lastClick = Date.now();;) {
  const st = await ev(() => ({ confirm: window.confirmDialogOpen === true, appearance: document.getElementById('appearance-modal')?.classList.contains('show'), yesVisible: (() => { const b = document.getElementById('btn-generic-confirm-yes'); return !!b && b.getClientRects().length > 0; })() })).catch(() => null);
  if (st && st.appearance) break;
  if (st && (st.confirm || st.yesVisible)) await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
  else if (Date.now() - lastClick > 15000) { lastClick = Date.now(); await ev(() => { const b = document.getElementById('btn-title-new'); if (b) b.click(); }).catch(() => {}); }
  if (Date.now() - t0 > 900000) throw new Error('見た目モーダルが開かない');
  await sleep(1000);
}
await waitFor('appearance start', () => !!document.getElementById('btn-appearance-start'), 180000);
await ev(() => { const b = document.getElementById('btn-appearance-start'); b.scrollIntoView({ block: 'center' }); b.click(); });
for (let t0 = Date.now();;) {
  const s = await ev(() => ({ cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null, dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false, island: typeof islandPlayer !== 'undefined' && !!islandPlayer, overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })() })).catch(() => null);
  if (s && s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(120); continue; }
  if (s && !s.cut && s.island && s.overlay) break;
  if (Date.now() - t0 > 300000) throw new Error('島で動けるようにならない');
  await sleep(400);
}
await waitFor('setupStage10 ready', () => !document.body.classList.contains('title-screen-active') && typeof window.setupStage10 === 'function', 300000);
await ev(() => { if (typeof window.closeIslandOverlay === 'function') window.closeIslandOverlay(); });
await drainDialogues(90000);


const cdp = await page.context().newCDPSession(page);
async function shot(name) {
  await sleep(1800);
  let ok = false;
  for (let i = 0; i < 3 && !ok; i++) {
    try {
      const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.data, 'base64'));
      ok = true;
    } catch (e) { console.log('[screenshot-retry]', name, i, String(e).slice(0, 80)); await sleep(2000); }
  }
  console.log(name, 'shot=' + ok);
}
async function drainAll(timeout = 120000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const st = await ev(() => ({
      dlg: (typeof dialogueOpen !== 'undefined' && dialogueOpen) || false,
      choice: !!document.querySelector('.dialogue-choice-btn'),
      victory: (() => { const v = document.getElementById('battle-victory-modal'); return !!v && v.style.display !== 'none' && v.offsetParent !== null; })(),
    })).catch(() => null);
    if (!st) { await sleep(500); continue; }
    if (st.choice) await ev(() => document.querySelector('.dialogue-choice-btn')?.click()).catch(() => {});
    else if (st.dlg) await ev(() => { if (typeof advanceDialogue === 'function') advanceDialogue(); }).catch(() => {});
    else if (st.victory) await ev(() => { const b = document.querySelector('#battle-victory-modal button'); if (b) b.click(); }).catch(() => {});
    else return;
    await sleep(300);
  }
}

// ユーザー実機に近い状態: EX1クリア済み・EX5解放・EX6クリア済み
await ev(() => {
  exStageState[0].unlocked = true; exStageState[0].cleared = true;
  exStageState[4].unlocked = true;
  exStageState[5].unlocked = true; exStageState[5].cleared = true;
  stageProofs = 3;
});
await ev(() => { window.setupStage10(); });
await waitFor('altar mode', () => (typeof currentMapMode !== 'undefined') && currentMapMode === 'altar');
await drainAll(120000);
await shot('v3-01-altar-center');

// 鳥居6 (EX6) の南から鳥居5・6を見る (ユーザースクショに近い構図)
await ev(() => { const g = altarGates[5]; player.position.set(g.x - 1.5, 0, g.z + 3.2); player.rotation.y = Math.PI; });
await shot('v3-02-gate6-south');

// 鳥居1の南
await ev(() => { const g = altarGates[0]; player.position.set(g.x + 1.2, 0, g.z + 3.0); player.rotation.y = Math.PI; });
await shot('v3-03-gate1-south');

// 鳥居の北側 (本殿側) から見る: 額の裏側
await ev(() => { player.position.set(0, 0, -6.0); player.rotation.y = 0; });
await shot('v3-04-behind-gates');

// ささげずに離れて戻る: 鳥居5で確認を開いて「いいえ」→南へ離れる→戻る
await ev(() => { const g = altarGates[4]; player.position.set(g.x, 0, g.z + 1.4); });
await sleep(600);
await ev(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z' })); });
await sleep(300);
await ev(() => { window.dispatchEvent(new KeyboardEvent('keyup', { key: 'z' })); });
await waitFor('gate confirm', () => { const p = document.getElementById('gate-confirm-panel'); return p && p.style.display !== 'none' && p.offsetParent !== null; }, 30000).catch(() => console.log('gate confirm did not open'));
await shot('v3-05-gate5-prompt');
await ev(() => { const b = document.getElementById('btn-gate-confirm-no'); if (b) b.click(); }).catch(() => {});
await sleep(600);
await ev(() => { player.position.set(0, 0, 10); });
await sleep(1200);
await ev(() => { const g = altarGates[4]; player.position.set(g.x - 1.0, 0, g.z + 3.0); player.rotation.y = Math.PI; });
await shot('v3-06-gate5-after-decline-return');

// 島へ戻って再入場
await ev(() => { window.setupStage10(); });
await waitFor('altar mode 2', () => (typeof currentMapMode !== 'undefined') && currentMapMode === 'altar');
await drainAll(90000);
await ev(() => { const g = altarGates[5]; player.position.set(g.x - 1.5, 0, g.z + 3.2); player.rotation.y = Math.PI; });
await shot('v3-07-gate6-after-reentry');

await browser.close();
server.kill();
console.log('done');
