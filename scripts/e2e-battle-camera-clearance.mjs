#!/usr/bin/env node
/* 戦闘カメラの近接ガード確認 (2026/12/10)
   味方の通常攻撃でカメラが敵モデルに寄りすぎて画面が敵の体で埋まる件の
   再現・計測。モーション証拠と同じ仮想時計方式で50ms刻みに進め、
   各ステップでカメラと敵モデルの距離・注視点までの距離を測る。
   使い方: npm run build && node scripts/e2e-battle-camera-clearance.mjs */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'battle-camera-clearance');
let chromium;
try { ({ chromium } = await import('playwright-core')); } catch { console.error('playwright-core が見つかりません'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist がありません'); process.exit(2); }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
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

const browser = await chromium.launch({
  timeout: 600000,
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || process.env.CHROME_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--js-flags=--max-old-space-size=1536'],
});
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const saveDump = JSON.parse(await readFile(path.join(ROOT, '..', '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
await page.addInitScript((dump) => {
  for (const [k, v] of Object.entries(dump)) { try { localStorage.setItem(k, v); } catch (e) {} }
  try {
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.25', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 }));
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
    try { return await page.evaluate(fn, arg); }
    catch (e) {
      if (String(e.message || e).includes('Execution context was destroyed') && attempt < 10) { await sleep(2000); continue; }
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
    atkReady: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && b.offsetParent !== null && !b.disabled; })(),
    dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
    victoryClose: (() => { const x = document.getElementById('btn-battle-victory-close'); return !!x && x.offsetParent !== null; })(),
    notice: (() => { const x = document.getElementById('daily-notice-modal'); return !!x && x.getAttribute('aria-hidden') !== 'true' && getComputedStyle(x).display !== 'none'; })(),
    loginBonus: (() => { const x = document.getElementById('login-bonus-modal'); return !!x && getComputedStyle(x).display !== 'none'; })(),
  };
}).catch((e) => ({ error: true, why: String(e && e.message || e).slice(0, 120) }));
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
      if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
      else { const box = document.getElementById('dialogue-box'); if (box) box.click(); }
    }
    return 'burst-done';
  }).catch(() => null);
}
// 実時間でコマンド選択状態を待つ。evaluate には時間切れを付け、高負荷で
// 詰まってもループが進んで状態が見えるようにする(モーション証拠の方式)。
// ステップ駆動は攻撃の計測時だけ使う(戦闘開始直後のステップ駆動は
// ローディングと噛み合わずブラウザが落ちることがあった)。
function evT(fn, arg, ms = 25000) {
  return Promise.race([
    ev(fn, arg),
    sleep(ms).then(() => { throw new Error(`evaluate timeout (${ms}ms)`); }),
  ]);
}
async function waitCommandReady(maxMs = 900000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const s = await evT(() => {
      if (typeof battleState === 'undefined' || !battleState) return null;
      return {
        resolving: !!window.isBattleResolving,
        active: (typeof activeFighter !== 'undefined' && activeFighter) ? activeFighter.name : null,
        atkReady: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && b.offsetParent !== null && !b.disabled; })(),
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      };
    }).catch((e) => ({ error: true, why: String(e && e.message || e).slice(0, 80) }));
    if (s && s.dlg) { await advanceAnyDialogue(); await sleep(250); continue; }
    if (s && !s.error && s.atkReady && s.active && !s.resolving) return s;
    console.log('[cmd-wait]', Math.round((Date.now() - t0) / 1000) + 's', JSON.stringify(s));
    await sleep(600);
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
async function guardUntilActor(name) {
  for (let i = 0; i < 8; i++) {
    const s = await waitCommandReady();
    if (s.active === name) return s;
    await clickBtn('btn-defend');
  }
  return waitCommandReady();
}
const probeOnce = () => ev(() => {
  const cam = window.battleCamera;
  if (!cam || !Array.isArray(window.enemyBattleModels)) return null;
  const p = cam.position;
  let minClear = 999, inside = false;
  window.enemyBattleModels.forEach(m => {
    if (!m || m.visible === false) return;
    m.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(m);
    if (b.isEmpty()) return;
    const dx = Math.max(b.min.x - p.x, 0, p.x - b.max.x);
    const dy = Math.max(b.min.y - p.y, 0, p.y - b.max.y);
    const dz = Math.max(b.min.z - p.z, 0, p.z - b.max.z);
    const d = Math.hypot(dx, dy, dz);
    if (b.containsPoint(p)) inside = true;
    if (d < minClear) minClear = d;
  });
  let lookDist = 999;
  if (typeof battleCameraCurrentLook !== 'undefined' && battleCameraCurrentLook) lookDist = p.distanceTo(battleCameraCurrentLook);
  return { clear: +minClear.toFixed(3), inside, look: +lookDist.toFixed(3), cine: typeof window.cineIsActive === 'function' ? window.cineIsActive() : null, pos: { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) } };
}).catch(() => null);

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
    await page.mouse.click(480, 270).catch(() => {});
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
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      titleHidden: (() => { const t = document.getElementById('title-screen'); return !!t && getComputedStyle(t).display === 'none'; })(),
      loading: (() => { const l = document.getElementById('loading-overlay'); return !!l && getComputedStyle(l).display !== 'none'; })(),
      canBattle: typeof startBattle === 'function' && typeof deserializeMonster === 'function' && Array.isArray(window.party),
    })).catch(() => null);
    if (s && s.dlg) { await advanceAnyDialogue(); await sleep(300); continue; }
    // 戦闘を直接始められる状態なら、タイトルの消え待ちは省略する(高負荷時の描画待ち回避)
    if (s && s.canBattle && !s.loading && (s.overlay || s.titleHidden)) break;
    if (Math.floor((Date.now() - t0) / 30000) !== Math.floor((Date.now() - t0 - 600) / 30000)) console.log('[island-wait]', JSON.stringify(s));
    await sleep(600);
  }
}
console.log('[info] 島に入った');

/* ===== 戦闘セットアップ: まぐろ一太刀 vs いちごスライム ===== */
const setup = await ev(() => {
  const m = deserializeMonster({ typeName: 'まぐろ一太刀', hp: 99999, maxHp: 99999, atk: 5, level: 50, exp: 0, rarity: 3, mp: 999, maxMp: 999, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
  if (!m) return { ok: false, why: 'ally deserialize failed' };
  party.length = 0; party.push(m);
  window.getPlayerFighters().forEach((f) => { f.maxHp = 99999; f.hp = 99999; f.atk = 5; f.mp = 999; f.maxMp = 999; });
  const etype = ENEMY_TYPES.find(t => t && t.name === 'いちごスライム');
  if (!etype) return { ok: false, why: 'enemy not found' };
  const maxHp = Math.max(2000, (etype.baseHp || 100) * 10);
  const enemy = { type: etype, hp: maxHp, maxHp, alive: true, isBoss: false, mesh: null, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false };
  if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
  startBattle(enemy);
  return { ok: true };
});
console.log('[setup]', JSON.stringify(setup));
if (!setup.ok) { await browser.close(); server.close(); process.exit(1); }
await waitCommandReady();
const st0 = await stateOf();
console.log('[info] 敵:', JSON.stringify(st0.enemies));

/* ===== 通常攻撃を仮想時計で刻みながら計測 ===== */
await guardUntilActor('まぐろ一太刀');
await ev(() => window.__setStepMode(true));
for (let i = 0; i < 4; i++) { await ev((ms) => window.__advance(ms), 50); await sleep(60); }
const clickP = clickBtn('btn-normal-atk');
clickP.catch(() => {});
const samples = [];
let worstShot = null;
const session = await page.context().newCDPSession(page);
for (let i = 0; i < 220; i++) {
  await ev((ms) => { window.__advance(ms); window.__pokeFrame(); }, 50);
  await sleep(80);
  const pr = await probeOnce();
  if (pr) {
    samples.push({ t: i * 50, ...pr });
    if (pr.cine && (!worstShot || pr.clear < worstShot.clear)) {
      try {
        const shot = await Promise.race([
          session.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 }),
          sleep(20000).then(() => { throw new Error('screenshot timeout'); }),
        ]);
        worstShot = { clear: pr.clear, data: shot.data, t: i * 50 };
      } catch {}
    }
  }
  if (i > 40 && i % 10 === 0) {
    const st = await stateOf().catch(() => null);
    if (st && !st.resolving && st.atkReady) break;
  }
}
await ev(() => window.__setStepMode(false));
if (worstShot) await writeFile(path.join(OUT, 'worst-clearance.jpg'), Buffer.from(worstShot.data, 'base64'));
await writeFile(path.join(OUT, 'samples.json'), JSON.stringify(samples, null, 1));

const cineSamples = samples.filter(s => s.cine);
const pool = cineSamples.length ? cineSamples : samples;
const minClear = Math.min(...pool.map(s => s.clear));
const minLook = Math.min(...pool.map(s => s.look));
const insideCount = pool.filter(s => s.inside).length;
console.log(`[probe] samples=${samples.length} cine=${cineSamples.length} minClear=${minClear} minLook=${minLook} inside=${insideCount} worstT=${worstShot ? worstShot.t : '-'}`);

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; console.log(`  [PASS] ${name}`); } else { fail++; console.log(`  [FAIL] ${name} ${detail}`); } };
check('カメラが敵モデルの中に入らない', insideCount === 0, `inside=${insideCount}`);
check('カメラと敵モデルの距離が0.28以上ある', minClear >= 0.28, `minClear=${minClear}`);
check('注視点までの距離が1.9以上ある', minLook >= 1.9, `minLook=${minLook}`);
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
server.close();
process.exit(fail ? 1 : 0);
