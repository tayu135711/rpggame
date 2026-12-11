#!/usr/bin/env node
/* ステージ9「カニロードの城」構造修正の証拠撮影 (2026/12/11)
   使い方:
     npm run build
     S9_PHASE=before E2E_DIST=<修正前dist> node scripts/e2e-stage9-structure.mjs
     S9_PHASE=after  node scripts/e2e-stage9-structure.mjs
   出力: ~/workspace/stage9-structure-evidence/<phase>/ にスクリーンショット
   起動手順は scripts/e2e-battle-visuals.mjs の bootToIsland に合わせる。 */
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const PHASE = process.env.S9_PHASE || 'after';
const OUT = path.join(os.homedir(), 'workspace', 'stage9-structure-evidence', PHASE);

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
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
await mkdir(OUT, { recursive: true });

let browser = null;
for (let attempt = 0; attempt < 4 && !browser; attempt++) {
  try {
    browser = await chromium.launch({
      timeout: 600000,
      args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
    });
  } catch (e) {
    console.error(`chromium launch failed (attempt ${attempt + 1}): ${String(e.message || e).slice(0, 200)}`);
    await sleep(10000);
  }
}
if (!browser) { console.error('chromium を起動できませんでした'); process.exit(2); }
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 200)));
function evT(fn, arg, ms = 20000) {
  return Promise.race([
    page.evaluate(fn, arg),
    sleep(ms).then(() => { throw new Error(`evaluate timeout (${ms}ms)`); }),
  ]);
}
const ev = (fn, arg) => evT(fn, arg);

await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
await page.addInitScript(() => {
  try {
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
      renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0,
    }));
  } catch (e) { /* noop */ }
});
let gotoErr = null;
for (let attempt = 0; attempt < 3; attempt++) {
  try {
    await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 300000 });
    gotoErr = null;
    break;
  } catch (e) { gotoErr = e; await sleep(3000); }
}
if (gotoErr) throw gotoErr;
await page.waitForFunction(() => typeof window.renderPartyRoster === 'function' && typeof ENEMY_TYPES !== 'undefined', null, { timeout: 900000 });
console.log('[boot] scripts ready');
await sleep(1200);
// 初回ロード直後に自己リロードが起きることがあるため、タイトル操作は再試行する
for (let attempt = 0; attempt < 5; attempt++) {
  try {
    await page.waitForFunction(() => typeof window.renderPartyRoster === 'function' && typeof ENEMY_TYPES !== 'undefined', null, { timeout: 120000 });
    await ev(() => document.getElementById('btn-title-new')?.click());
    break;
  } catch (e) {
    console.log('title click retry', attempt, String(e.message || e).slice(0, 120));
    await sleep(3000);
  }
}
for (let i = 0; i < 1200; i++) {
  const st = await ev(() => {
    const start = document.getElementById('btn-appearance-start');
    const rect = start?.getBoundingClientRect();
    return {
      confirm: window.confirmDialogOpen === true,
      startReady: !!start && !!rect && rect.width > 0 && rect.height > 0 && getComputedStyle(start).display !== 'none',
    };
  }).catch(() => ({ confirm: false, startReady: false }));
  if (i % 5 === 0) console.log(`[boot] appearance-wait ${i} ${JSON.stringify(st)}`);
  if (st.startReady) break;
  if (st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
  await sleep(500);
}
for (let attempt = 0; attempt < 5; attempt++) {
  try {
    await ev(() => document.getElementById('btn-appearance-start')?.click());
    break;
  } catch (e) {
    console.log('appearance click retry', attempt, String(e.message || e).slice(0, 120));
    await page.waitForFunction(() => typeof window.renderPartyRoster === 'function' && typeof ENEMY_TYPES !== 'undefined', null, { timeout: 120000 }).catch(() => {});
    await ev(() => document.getElementById('btn-title-new')?.click()).catch(() => {});
    await sleep(3000);
  }
}
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
    const s = await ev(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      nameModal: (() => { const el = document.getElementById('name-input-modal'); return !!el && (el.classList.contains('show') || getComputedStyle(el).display !== 'none'); })(),
      confirm: window.confirmDialogOpen === true,
      quiz: (() => { const q = document.getElementById('shrine-quiz-modal'); return !!q && getComputedStyle(q).display !== 'none'; })(),
    })).catch(() => null);
    if (Math.floor((Date.now() - t0) / 10000) !== Math.floor(((Date.now() - t0) - 400) / 10000)) console.log(`[boot] island-wait ${Math.round((Date.now() - t0) / 1000)}s ${JSON.stringify(s)}`);
    if (!s) { await sleep(500); continue; }
    if (s.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {}); await sleep(400); continue; }
    if (s.quiz) {
      await ev(() => {
        const next = document.getElementById('btn-shrine-quiz-next');
        if (next && next.style.display !== 'none') { next.click(); return; }
        document.querySelector('#shrine-quiz-options button')?.click();
      }).catch(() => {});
      await sleep(400); continue;
    }
    if (s.nameModal) {
      await ev(() => { const i = document.getElementById('player-name-input'); if (i) i.value = 'てすと'; document.getElementById('name-confirm-btn')?.click(); }).catch(() => {});
      await sleep(400); continue;
    }
    if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(150); continue; }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
}
await sleep(900);
await ev(() => { document.querySelector('#login-bonus-modal .modal-close, #btn-login-bonus-close')?.click(); }).catch(() => {});
await ev(() => {
  for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }
  try { loginBonusLastDate = '2999-01-01'; loginBonusDismissedDate = '2999-01-01'; } catch (e) {}
  STAGES.forEach(s => { if (s.no <= 9) s.unlocked = true; });
  storyFlags.metTakeo = true; storyFlags.seenTakeoIslandTutorial = true; storyFlags.drawnFirstAlly = true;
  storyFlags.seenTakeoBattlePractice = true; storyFlags.seenTakeoFirstBattleAdvice = true; storyFlags.seenNutritionTutorial = true;
  storyFlags.seenTakeoAdviceAllOut = true; storyFlags.seenIslandWelcome = true;
  const mk = (typeName) => deserializeMonster({ typeName, level: 50, hp: 4000, maxHp: 4000, atk: 400, mp: 99, maxMp: 99, rarity: 4, exp: 0, evolved: false }, () => null);
  party.push(mk('抹茶ロール'), mk('いちごスライム'), mk('ダークモンブラン'));
  saveGame(false);
});

async function drain() {
  for (let i = 0; i < 60; i++) {
    const state = await ev(() => {
      const btn = document.querySelector('#dialogue-choice-options .dialogue-choice-btn');
      if (btn) { btn.click(); return 'choice'; }
      if (typeof dialogueOpen !== 'undefined' && dialogueOpen) { advanceDialogue(); return 'adv'; }
      return 'done';
    }).catch(() => 'done');
    if (state === 'done') return;
    await sleep(150);
  }
}
await drain();

// ステージ9へ出発する(出発カットシーン経由。直接 setupStage9 を呼ぶと島の描画が残るため)
await ev(() => {
  stamina = MAX_STAMINA;
  storyFlags.sendoff_stage9 = true;
  storyFlags.departureCutsceneSeen = true;
  commitStageEntryDeparture({ kind: 'main', stageNo: 9 });
  playDepartureCutscene(window.setupStage9, 9);
});
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 600000) throw new Error('ステージ9に入れない');
    const s = await ev(() => ({
      stage: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      confirm: window.confirmDialogOpen === true,
    })).catch(() => null);
    if (s && s.stage === 9) break;
    if (s && s.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {}); }
    if (s && s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); }
    // 出発カットシーンのスキップ(2回目以降はタップ/決定で飛ばせる)
    await page.mouse.click(640, 360).catch(() => {});
    await sleep(400);
  }
}
console.log('[boot] stage9 entered');
await drain();

async function shot(name, setupCode) {
  await evT((code) => { eval(code); }, setupCode, 180000);
  await sleep(900);
  await drain();
  await sleep(600);
  await page.screenshot({ path: path.join(OUT, name + '.png'), timeout: 180000, animations: 'disabled' });
  console.log('shot', name);
}

await shot('01-entrance', `player.position.set(0, 0, 7);`);
await shot('02-north-of-partition', `player.position.set(0, 0, -3.6);`);
await shot('03-sw-corner', `player.position.set(-7.5, 0, 7.5);`);
await shot('04-east-wall-hidden', `player.position.set(7.5, 0, 7);`);
await shot('05-arena1', `setupStage9Arena(1); player.position.set(0, 0, 4);`);
await shot('06-arena4-throne', `setupStage9Arena(4); player.position.set(0, 0, 4);`);
await browser.close();
server.close();
console.log('done', OUT);
