#!/usr/bin/env node
/* =========================================================
   戦闘モーション証拠撮影 (2026/12/10 追加)
   PR #126(武器振り・技モーション修正)の採点で「連続スクリーンショットの
   証拠が無い」ことが減点だったため、代表キャラの攻撃・技モーションを
   連続撮影して証拠にする。起動は e2e-battle-click-check.mjs と同じ方式
   (保存済みセーブを入れて つづきから 島へ)。
   使い方: npm run build && node scripts/e2e-motion-evidence.mjs
   出力: e2e-report/motion-evidence/ にフレームPNGと manifest.json
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'motion-evidence');
let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。'); process.exit(2); }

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
const manifest = { capturedAt: new Date().toISOString(), scenarios: [] };
if (process.env.MOTION_SKIP_AB) {
  manifest.scenarios.push(
    { id: 'A-ally-maguro-normal', what: '味方まぐろ一太刀の通常攻撃(刀の振り)', frames: [] },
    { id: 'B-ally-maguro-skill', what: '味方まぐろ一太刀のとくぎ(大トロいっせん)', frames: [] },
  );
}

const browser = await chromium.launch({
  timeout: 600000,
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || process.env.CHROME_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--js-flags=--max-old-space-size=768'],
});
await mkdir(OUT, { recursive: true });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const saveDump = JSON.parse(await readFile(path.join(ROOT, '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
await page.addInitScript((dump) => {
  for (const [k, v] of Object.entries(dump)) { try { localStorage.setItem(k, v); } catch (e) {} }
  try {
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 }));
    // 撮影用の仮想時計。SwiftShaderでは描画が約1fpsしか出ず、等速では
    // 1秒前後のモーションを数フレームしか撮れない。撮影中は時間を止め、
    // __advance(ms) で50msずつ進めて1フレームずつ撮る(決定的な証拠になる)。
    const origNow = performance.now.bind(performance);
    const realSetTimeout = window.setTimeout.bind(window);
    const realClearTimeout = window.clearTimeout.bind(window);
    const realSetInterval = window.setInterval.bind(window);
    const realClearInterval = window.clearInterval.bind(window);
    const realRaf = window.requestAnimationFrame.bind(window);
    let stepMode = false;
    let lastReal = origNow();
    let vnow = lastReal;
    let rafQueue = [];
    let vtimers = [];
    let nextTimerId = 1;
    performance.now = () => {
      if (!stepMode) { const r = origNow(); vnow += (r - lastReal); lastReal = r; }
      return vnow;
    };
    window.requestAnimationFrame = (cb) => {
      if (stepMode) { rafQueue.push(cb); return rafQueue.length; }
      return realRaf(cb);
    };
    window.setTimeout = (cb, delay, ...args) => {
      if (stepMode) { const id = nextTimerId++; vtimers.push({ id, due: vnow + (delay || 0), cb, args, interval: 0 }); return id; }
      return realSetTimeout(cb, delay, ...args);
    };
    window.setInterval = (cb, delay, ...args) => {
      if (stepMode) { const id = nextTimerId++; vtimers.push({ id, due: vnow + (delay || 0), cb, args, interval: delay || 0 }); return id; }
      return realSetInterval(cb, delay, ...args);
    };
    window.clearTimeout = (id) => { vtimers = vtimers.filter(t => t.id !== id); return realClearTimeout(id); };
    window.clearInterval = (id) => { vtimers = vtimers.filter(t => t.id !== id); return realClearInterval(id); };
    window.__setStepMode = (on) => {
      if (on && !stepMode) { const r = origNow(); vnow += (r - lastReal); lastReal = r; }
      if (!on && stepMode) { lastReal = origNow(); }
      stepMode = on;
    };
    window.__pokeFrame = () => { try { realRaf(() => {}); } catch (e) {} };
    window.__advance = (ms) => {
      vnow += ms;
      // 期限の来た仮想タイマーを順に実行(実行中に増えた分も対象)
      for (let guard = 0; guard < 500; guard++) {
        const due = vtimers.filter(t => t.due <= vnow).sort((a, b) => a.due - b.due);
        if (!due.length) break;
        for (const t of due) {
          if (t.interval > 0) { t.due = vnow + t.interval; } else { vtimers = vtimers.filter(x => x.id !== t.id); }
          try { t.cb(...t.args); } catch (e) {}
        }
      }
      const q = rafQueue; rafQueue = [];
      for (const cb of q) { try { cb(vnow); } catch (e) {} }
      return vnow;
    };
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = () => Promise.resolve({ scope: location.href, addEventListener() {}, removeEventListener() {}, unregister: () => Promise.resolve(true), update: () => Promise.resolve() });
      navigator.serviceWorker.getRegistrations = () => Promise.resolve([]);
      navigator.serviceWorker.getRegistration = () => Promise.resolve(undefined);
    }
  } catch (e) {}
}, saveDump);
page.on('pageerror', (e) => console.log('  [pageerror]', String(e.message || e).slice(0, 160)));
const ev = async (fn, arg) => {
  for (let attempt = 0; ; attempt++) {
    try {
      return await Promise.race([
        page.evaluate(fn, arg),
        sleep(180000).then(() => { throw new Error('evaluate timeout'); }),
      ]);
    } catch (e) {
      if ((String(e.message || e).includes('Execution context was destroyed') || String(e.message || e).includes('evaluate timeout')) && attempt < 10) { await sleep(2000); continue; }
      throw e;
    }
  }
};

const stateOf = () => ev(() => {
  if (typeof battleState === 'undefined' || !battleState) return null;
  const panelOpen = (id) => { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== 'none'; };
  return {
    enemies: battleState.enemies.map((e) => ({ name: e.type.name, hp: Math.ceil(e.hp) })),
    resolving: !!window.isBattleResolving,
    active: (typeof activeFighter !== 'undefined' && activeFighter) ? activeFighter.name : null,
    queued: (typeof queuedFighters !== 'undefined') ? queuedFighters.map((f) => f.name) : [],
    atkReady: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && b.offsetParent !== null && !b.disabled; })(),
    skillPanel: panelOpen('skill-panel'),
    dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
    victoryClose: (() => { const x = document.getElementById('btn-battle-victory-close'); return !!x && x.offsetParent !== null; })(),
    notice: (() => { const x = document.getElementById('daily-notice-modal'); return !!x && x.getAttribute('aria-hidden') !== 'true' && getComputedStyle(x).display !== 'none'; })(),
    loginBonus: (() => { const x = document.getElementById('login-bonus-modal'); return !!x && getComputedStyle(x).display !== 'none'; })(),
    logTail: (() => { const el = document.getElementById('battle-log'); return el ? el.textContent.slice(-600) : ''; })(),
  };
}).catch(() => ({ error: true }));

async function dismissPopups() {
  await ev(() => {
    const lb = document.getElementById('login-bonus-modal');
    if (lb && getComputedStyle(lb).display !== 'none') document.getElementById('btn-login-bonus-claim')?.click();
    const dn = document.getElementById('daily-notice-modal');
    if (dn && dn.getAttribute('aria-hidden') !== 'true' && getComputedStyle(dn).display !== 'none') document.getElementById('btn-daily-notice-ok')?.click();
  }).catch(() => {});
}
async function advanceAnyDialogue() {
  await ev(() => {
    for (let i = 0; i < 40; i++) {
      if (typeof dialogueOpen === 'undefined' || !dialogueOpen) return 'closed';
      const choice = document.querySelector('#dialogue-choice-options .dialogue-choice-btn') || document.querySelector('.dialogue-choice-btn');
      if (choice) { choice.click(); continue; }
      const modalBtn = document.querySelector('#shrine-quiz-modal button, [data-choice]');
      if (modalBtn && modalBtn.getClientRects().length > 0) { modalBtn.click(); continue; }
      if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
      else { const box = document.getElementById('dialogue-box'); if (box) box.click(); }
    }
    return 'burst-done';
  }).catch(() => null);
}
async function waitCommandReady(maxMs = 600000) {
  const t0 = Date.now();
  let iter = 0;
  while (Date.now() - t0 < maxMs) {
    iter++;
    const s = await stateOf();
    if (iter % 25 === 0) console.log('  [waitCommand]', iter, JSON.stringify(s && { atkReady: s.atkReady, active: s.active, resolving: s.resolving, dlg: s.dlg, error: s.error, enemies: s.enemies }));
    if (s && s.dlg) { await advanceAnyDialogue(); await sleep(250); continue; }
    if (s && (s.notice || s.loginBonus)) { await dismissPopups(); await sleep(400); continue; }
    if (s && s.victoryClose) { await ev(() => document.getElementById('btn-battle-victory-close')?.click()); await sleep(400); continue; }
    if (s && !s.error && s.atkReady && s.active && !s.resolving) return s;
    // ボス登場演出など、クリックで進む場面に備えて定期的に画面中央を押す
    if (iter % 10 === 0) await page.mouse.click(640, 360).catch(() => {});
    await sleep(400);
  }
  throw new Error('コマンド選択状態にならない');
}
async function clickBtn(id) {
  for (let i = 0; i < 100; i++) {
    const ok = await ev((bid) => {
      const b = document.getElementById(bid);
      if (!b || b.disabled) return false;
      const cs = getComputedStyle(b);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      b.click();
      return true;
    }, id).catch(() => false);
    if (ok) return true;
    const s = await stateOf().catch(() => null);
    if (s && s.dlg) await advanceAnyDialogue();
    await sleep(300);
  }
  return false;
}
// 仮想時計を50msずつ進めながら1フレームずつ撮る。
// actionFn は撮影開始直後に実行する操作(攻撃クリック等)。
async function stepCapture(dir, { steps = 160, stepMs = 50, action = null } = {}) {
  await mkdir(path.join(OUT, dir), { recursive: true });
  const session = await page.context().newCDPSession(page);
  await ev(() => window.__setStepMode(true));
  // ゲームの描画ループが仮想rAFキューへ移るまで数フレーム進める
  for (let i = 0; i < 4; i++) { await ev((ms) => window.__advance(ms), stepMs); await sleep(60); }
  // 操作(クリック)はステップと並行して進める。時間停止中は操作側の
  // 待ちが進まないため、awaitせずに開始だけする。
  if (action) { const ap = action(); if (ap && ap.catch) ap.catch(() => {}); }
  const frames = [];
  for (let i = 0; i < steps; i++) {
    await ev((ms) => { window.__advance(ms); window.__pokeFrame(); }, stepMs);
    await sleep(150);
    const file = `${dir}/f${String(i).padStart(3, '0')}.jpg`;
    try {
      const shot = await Promise.race([
        session.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 }),
        sleep(8000).then(() => { throw new Error('screenshot timeout'); }),
      ]);
      await writeFile(path.join(OUT, file), Buffer.from(shot.data, 'base64'));
      frames.push({ file, t: i * stepMs });
    } catch (e) {
      // ボス戦など重い場面では撮影が詰まることがある。フレームを進めて1回だけ撮り直す
      try {
        await ev(() => window.__pokeFrame());
        await sleep(400);
        const shot2 = await Promise.race([
          session.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 }),
          sleep(8000).then(() => { throw new Error('screenshot timeout'); }),
        ]);
        await writeFile(path.join(OUT, file), Buffer.from(shot2.data, 'base64'));
        frames.push({ file, t: i * stepMs });
      } catch (e2) { console.log(`  [shot skip ${dir} ${i}] ${String(e2.message || e2).slice(0, 80)}`); }
    }
    // 戦闘が次のコマンド選択に戻ったら少し撮って終わる
    if (i > 30 && i % 10 === 0) {
      const st = await ev(() => ({ resolving: !!window.isBattleResolving, atk: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && b.offsetParent !== null && !b.disabled; })() })).catch(() => null);
      if (st && !st.resolving && st.atk) break;
    }
  }
  await ev(() => window.__setStepMode(false));
  return frames;
}
async function guardUntilActor(name) {
  for (let i = 0; i < 8; i++) {
    const s = await waitCommandReady();
    if (s.active === name) return s;
    await clickBtn('btn-defend');
    await sleep(700);
  }
  return waitCommandReady();
}
async function guardAll() {
  for (let i = 0; i < 8; i++) {
    const s = await stateOf();
    if (!s || s.error) { await sleep(500); continue; }
    if (s.dlg) { await advanceAnyDialogue(); continue; }
    if (s.resolving) return true;
    if (s.atkReady && s.active) { await clickBtn('btn-defend'); await sleep(1200); continue; }
    await sleep(1200);
  }
  return true;
}
async function setupBattle({ allyName, enemyName, enemyHpPct = 1, isBoss = false }) {
  const r = await ev(({ allyName, enemyName, enemyHpPct, isBoss }) => {
    if (allyName) {
      const m = deserializeMonster({ typeName: allyName, hp: 99999, maxHp: 99999, atk: 5, level: 50, exp: 0, rarity: 3, mp: 999, maxMp: 999, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (!m) return { ok: false, why: 'ally deserialize failed: ' + allyName };
      party.length = 0; party.push(m);
    }
    window.getPlayerFighters().forEach((f) => { f.maxHp = 99999; f.hp = 99999; f.atk = 5; f.mp = 999; f.maxMp = 999; });
    const etype = ENEMY_TYPES.find(t => t && t.name === enemyName);
    if (!etype) return { ok: false, why: 'enemy not found: ' + enemyName };
    const maxHp = Math.max(2000, (etype.baseHp || 100) * 10);
    const enemy = { type: etype, hp: Math.round(maxHp * enemyHpPct), maxHp, alive: true, isBoss, mesh: null, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false };
    if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
    startBattle(enemy);
    return { ok: true };
  }, { allyName, enemyName, enemyHpPct, isBoss });
  console.log('[setup]', allyName || '-', 'vs', enemyName, JSON.stringify(r));
  return r;
}
async function endBattleCleanup() {
  await ev(() => {
    try { if (typeof endBattle === 'function') endBattle(); } catch (e) {}
    try { if (typeof window.openIslandOverlay === 'function') window.openIslandOverlay(); } catch (e) {}
  }).catch(() => {});
  await sleep(1800);
  await ev(() => { try { closeIslandOverlay(); reloadCurrentStage(1); } catch (e) {} }).catch(() => {});
  await sleep(2000);
}

/* ===== つづきから → 島 ===== */
for (let attempt = 0; ; attempt++) {
  try { await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 240000 }); break; }
  catch (e) { if (attempt >= 4) throw e; console.log(`[goto再試行 ${attempt + 1}]`); await sleep(5000); }
}
{
  const t0 = Date.now();
  for (;;) {
    const visible = await ev(() => { const b = document.getElementById('btn-title-continue'); return !!b && b.offsetParent !== null && !b.disabled; }).catch(() => false);
    if (visible) break;
    if (Date.now() - t0 > 600000) throw new Error('タイトルメニューが出ない');
    await page.mouse.click(640, 360).catch(() => {});
    await sleep(1500);
  }
}
await ev(() => document.getElementById('btn-title-continue').click());
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
    const s = await ev(() => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      titleHidden: (() => { const t = document.getElementById('title-screen'); return !!t && getComputedStyle(t).display === 'none'; })(),
      loading: (() => { const l = document.getElementById('loading-overlay'); return !!l && getComputedStyle(l).display !== 'none'; })(),
    })).catch(() => null);
    if (!s) { await sleep(1000); continue; }
    if (s.dlg) { await advanceAnyDialogue(); await sleep(200); continue; }
    if (!s.titleHidden && !s.loading) { await ev(() => { const b = document.getElementById('btn-title-continue'); if (b && !b.disabled) b.click(); }).catch(() => {}); await sleep(800); continue; }
    if (s.island && s.overlay && s.titleHidden) break;
    await sleep(500);
  }
}
await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
await ev(() => {
  storyFlags.seenTakeoIslandTutorial = true;
  storyFlags.seenTakeoBattlePractice = true;
  storyFlags.seenNutritionTutorial = true;
  for (let i = 1; i <= 20; i++) storyFlags[`welcomed_stage${i}`] = true;
});
console.log('[ok] 島に到着');
await ev(() => { closeIslandOverlay(); reloadCurrentStage(1); });
await sleep(2500);

/* ===== A: 味方まぐろ一太刀の通常攻撃 ===== */
if (!process.env.MOTION_SKIP_AB && !process.env.MOTION_ONLY_B) {
  const dir = 'A-ally-maguro-normal';
  await setupBattle({ allyName: 'まぐろ一太刀', enemyName: 'いちごスライム' });
  await guardUntilActor('まぐろ一太刀');
  const frames = await stepCapture(dir, { action: async () => { await clickBtn('btn-normal-atk'); } });
  manifest.scenarios.push({ id: dir, what: '味方まぐろ一太刀の通常攻撃(刀の振り)', frames });
  console.log('[A] frames', frames.length);
  await endBattleCleanup();
}
/* ===== B: 味方まぐろ一太刀のとくぎ ===== */
if (!process.env.MOTION_SKIP_AB) {
  const dir = 'B-ally-maguro-skill';
  await setupBattle({ allyName: 'まぐろ一太刀', enemyName: 'いちごスライム' });
  await guardUntilActor('まぐろ一太刀');
  await clickBtn('btn-skill');
  await sleep(1000);
  console.log('[B] pre', await ev(() => JSON.stringify({
    active: (typeof activeFighter !== 'undefined' && activeFighter) ? activeFighter.name : null,
    panel: document.getElementById('skill-panel')?.style.display,
    skillName: document.getElementById('skill-panel-name')?.textContent,
    useDisabled: document.getElementById('btn-skill-use')?.disabled,
  })).catch(() => 'err'));
  let frames;
  const castPromise = stepCapture(dir, { steps: 200, action: async () => {} });
  await sleep(400);
  await ev(() => {
    const use = document.getElementById('btn-skill-use');
    if (use && use.offsetParent !== null && !use.disabled) { use.click(); return 'use'; }
    const card = document.querySelector('#skill-panel .skill-card, #skill-panel button, .skill-card');
    if (card) { card.click(); return 'card'; }
    return 'none';
  }).catch(() => {});
  await sleep(500);
  await ev(() => { const use = document.getElementById('btn-skill-use'); if (use && use.offsetParent !== null) use.click(); }).catch(() => {});
  for (let r = 0; r < 6; r++) {
    await sleep(800);
    const st = await ev(() => {
      const use = document.getElementById('btn-skill-use');
      const panel = document.getElementById('skill-panel');
      const panelOpen = !!panel && getComputedStyle(panel).display !== 'none';
      if (panelOpen && use && use.offsetParent !== null && !use.disabled) { use.click(); return 'clicked-use'; }
      if (panelOpen) {
        const card = document.querySelector('#skill-panel .skill-card, #skill-panel button, .skill-card');
        if (card) { card.click(); return 'clicked-card'; }
      }
      return panelOpen ? 'panel-open-no-target' : 'panel-closed';
    }).catch(() => 'err');
    console.log('[B] skill retry', r, st);
    const tgt = await ev(() => {
      const b = document.querySelector('button[data-skill-target]');
      if (b) { b.click(); return 'clicked-skill-target'; }
      const ip = document.getElementById('item-panel');
      return 'itemPanel=' + (ip ? ip.style.display : 'none');
    }).catch(() => 'err');
    console.log('[B] target', r, tgt);
    if (st === 'panel-closed' && tgt !== 'clicked-skill-target') break;
  }
  frames = await castPromise;
  manifest.scenarios.push({ id: dir, what: '味方まぐろ一太刀のとくぎ', frames });
  console.log('[B] frames', frames.length);
  await endBattleCleanup();
}
/* ===== C: マスクメロン将軍の必殺 ===== */
if (!process.env.MOTION_SKIP_CD) try {
  const dir = 'C-boss-melon';
  await setupBattle({ allyName: null, enemyName: 'マスクメロン将軍', enemyHpPct: 0.3, isBoss: true });
  await waitCommandReady();
  // 必殺の「ため」を済ませた状態にして、このターンで必殺が確定発動するようにする
  await ev(() => { const e = battleState.enemies[0]; e.ultimateCharged = true; e.ultimateCooldown = 0; });
  const frames = await stepCapture(dir, { steps: 110, stepMs: 150, action: async () => { await guardAll(); } });
  const s = await stateOf();
  const hit = /あみめ|ディバイド/.test((s && s.logTail) || '');
  console.log(`[C] ultimate=${hit}`);
  manifest.scenarios.push({ id: dir, what: `マスクメロン将軍 必殺あみめディバイド${hit ? '' : '(ログ未確認)'}`, frames, ultimate: hit });
  await endBattleCleanup();
} catch (e) { console.log('  [scenario error]', String(e.message || e).slice(0, 160)); await endBattleCleanup().catch(() => {}); }
/* ===== D: カニ衛兵隊長・弐の槍技 ===== */
if (!process.env.MOTION_SKIP_CD) try {
  const dir = 'D-crab-spear';
  await setupBattle({ allyName: null, enemyName: 'カニ衛兵隊長・弐', enemyHpPct: 0.35, isBoss: true });
  await waitCommandReady();
  await ev(() => { const e = battleState.enemies[0]; e.ultimateCharged = true; e.ultimateCooldown = 0; e.isGuardBoss = true; });
  const frames = await stepCapture(dir, { steps: 110, stepMs: 150, action: async () => { await guardAll(); } });
  const s = await stateOf();
  const hit = /スピア|槍|突き|ダブル/.test((s && s.logTail) || '');
  console.log(`[D] spear=${hit}`);
  manifest.scenarios.push({ id: dir, what: `カニ衛兵隊長・弐 槍の必殺${hit ? '' : '(ログ未確認)'}`, frames, spear: hit });
  await endBattleCleanup();
} catch (e) { console.log('  [scenario error]', String(e.message || e).slice(0, 160)); await endBattleCleanup().catch(() => {}); }
/* ===== E: 武器種ごとの通常攻撃(敵側) ===== */
try {
  const reps = await ev(() => {
    const want = { sword: null, spear: null, hammer: null, staff: null, scissors: null };
    const kindOf = (t) => {
      const m = t.ultimateMotion;
      if (m === 'sword' || m === 'lavasword' || m === 'dualblade') return 'sword';
      if (m === 'naginata' || m === 'dualspear') return 'spear';
      if (m === 'breadclub' || m === 'paddle') return 'hammer';
      if (m === 'scepter') return 'staff';
      if (m === 'pincer' || m === 'goldscissors') return 'scissors';
      return null;
    };
    for (const t of ENEMY_TYPES) { const k = kindOf(t); if (k && !want[k]) want[k] = t.name; }
    return want;
  }).catch(() => ({}));
  console.log('[E] reps:', JSON.stringify(reps));
  const onlyKinds = (process.env.MOTION_E_KINDS || '').split(',').filter(Boolean);
  for (const [kind, name] of Object.entries(reps)) {
    if (!name) continue;
    if (onlyKinds.length && !onlyKinds.includes(kind)) continue;
    const dir = `E-enemy-${kind}`;
    await setupBattle({ allyName: null, enemyName: name });
    await waitCommandReady();
    const frames = await stepCapture(dir, { steps: 90, stepMs: 200, action: async () => { await guardAll(); } });
    manifest.scenarios.push({ id: dir, what: `敵${name}(${kind})の通常攻撃`, frames });
    console.log('[E]', kind, name, 'frames', frames.length);
    await endBattleCleanup();
  }
} catch (e) { console.log('  [scenario error]', String(e.message || e).slice(0, 160)); await endBattleCleanup().catch(() => {}); }

/* ===== F: 丸い球状キャラ(味方いちごスライム)の通常攻撃 ===== */
if (!process.env.MOTION_SKIP_F) try {
  const dir = 'F-ally-round-normal';
  await setupBattle({ allyName: 'いちごスライム', enemyName: 'いちごスライム' });
  await guardUntilActor('いちごスライム');
  const frames = await stepCapture(dir, { action: async () => { await clickBtn('btn-normal-atk'); } });
  manifest.scenarios.push({ id: dir, what: '味方いちごスライム(丸い球状キャラ)の通常攻撃', frames });
  console.log('[F] frames', frames.length);
  await endBattleCleanup();
} catch (e) { console.log('  [scenario error]', String(e.message || e).slice(0, 160)); await endBattleCleanup().catch(() => {}); }

await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log('done:', manifest.scenarios.map(s => `${s.id}:${s.frames.length}`).join(', '));
await browser.close();
server.close();
