#!/usr/bin/env node
/* =========================================================
   敵船戦闘の遷移で航行画面(マップ)が一瞬見える不具合の確認
   (2026/12/07 追加)

   実ブラウザで敵船に接触し、戦闘開始までの全フレームを
   rAF で記録する。「島オーバーレイが隠れているのに
   黒フェードが掛かり切っておらず、戦闘画面もローディングも
   出ていないフレーム」= フィールドのマップが見えるフレーム
   が1つでもあれば NG。
   使い方:
     npm run build
     node scripts/e2e-sea-battle-flash.mjs
     FLASH_VIEWPORT=phone node scripts/e2e-sea-battle-flash.mjs
   出力: e2e-report/sea-battle-flash/ に report.json と写真。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const PHONE = process.env.FLASH_VIEWPORT === 'phone';
const OUT = path.join(ROOT, 'e2e-report', PHONE ? 'sea-battle-flash-phone' : 'sea-battle-flash');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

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
const results = [];
function record(id, ok, detail) {
  results.push({ id, ok, detail });
  console.log(`${ok ? '  [OK]  ' : '  [NG]  '} ${id}: ${detail}`);
}
const t0log = Date.now();
const progress = (msg) => console.log(`  [${Math.round((Date.now() - t0log) / 1000)}s] ${msg}`);

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const USER_DATA_DIR = path.join(OUT, 'profile');
let browser = null;
let page = null;
async function launchBrowser() {
  browser = await chromium.launchPersistentContext(USER_DATA_DIR, {
    timeout: 600000,
    headless: !process.env.E2E_HEADED,
    executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
    viewport: PHONE ? { width: 844, height: 390 } : { width: 1280, height: 720 },
    args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-extensions'],
  });
  page = browser.pages()[0] || await browser.newPage();
  page.setDefaultTimeout(45000);
  await page.route('**/*.mp3', (route) => route.abort());
  await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
  await page.route('https://fonts.gstatic.com/**', (r) => r.abort());
  // SwiftShader+高負荷環境での起動詰まり対策: 軽い画質設定を先行投入する
  await page.addInitScript(() => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0,
      }));
    } catch (e) { /* noop */ }
  });
  page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));
}
async function ev(fn, arg) {
  let lastErr;
  for (let i = 0; i < 3; i++) {
    try { return await page.evaluate(fn, arg); }
    catch (e) {
      lastErr = e;
      if (!/Execution context was destroyed|Target closed|navigation/i.test(String(e && e.message || e))) throw e;
      await sleep(800);
    }
  }
  throw lastErr;
}
async function shot(name) {
  // page.screenshot はフォント読み込み待ちで重い環境だと詰まるため CDP で直接撮る
  try {
    const cdp = await page.context().newCDPSession(page);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(path.join(OUT, name), Buffer.from(data, 'base64'));
    await cdp.detach().catch(() => {});
  } catch (e) { console.log(`  [shot失敗] ${name}: ${String(e.message || e).slice(0, 120)}`); }
}
async function tapTitleToMenu() {
  const t0 = Date.now();
  let lastLog = 0;
  for (;;) {
    const st = await ev(() => {
      const tap = document.getElementById('title-tap-start');
      const splash = document.getElementById('title-splash');
      const menuOpen = document.getElementById('title-screen')?.classList.contains('title-menu-open')
        || document.querySelector('.title-menu-open') !== null;
      return {
        tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none',
        splashVisible: !!splash && splash.getClientRects().length > 0,
        scripts: typeof showDialogue === 'function',
        menuOpen,
      };
    }).catch(() => null);
    if (Date.now() - lastLog > 60000) { lastLog = Date.now(); progress(`title wait: ${JSON.stringify(st)}`); }
    if (st && st.menuOpen) return;
    if (st && st.tapVisible) await ev(() => document.getElementById('title-tap-start').click()).catch(() => {});
    else if (st && st.splashVisible) await ev(() => document.getElementById('title-splash').click()).catch(() => {});
    if (Date.now() - t0 > 600000) return;
    await sleep(800);
  }
}
async function waitIslandControllable(timeoutMs = 300000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await ev(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (s.dlg) {
      await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(120);
      continue;
    }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(800);
}
async function closeLoginBonusIfOpen() {
  const visible = await ev(() => {
    const m = document.getElementById('login-bonus-modal');
    return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
  });
  if (visible) {
    await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
    await sleep(500);
  }
  return visible;
}
async function openStageSelectViaPort(timeoutMs = 300000) {
  const t0 = Date.now();
  let away = false;
  let iter = 0;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('ステージ選択が開かない');
    iter++;
    const s = await ev(() => {
      const shown = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
      return {
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        choice: shown(document.querySelector('.quiz-option-btn')),
        confirmYes: shown(document.getElementById('btn-generic-confirm-yes')),
        selectOpen: shown(document.getElementById('stage-select-screen')),
        overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      };
    });
    if (s.selectOpen) return;
    if (await closeLoginBonusIfOpen()) continue;
    const noticeClosed = await ev(() => {
      const m = document.getElementById('daily-notice-modal');
      if (m && m.classList.contains('show')) {
        const b = document.getElementById('btn-daily-notice-ok');
        if (b) { b.click(); return true; }
      }
      return false;
    }).catch(() => false);
    if (noticeClosed) { await sleep(500); continue; }
    if (s.choice) { await ev(() => document.querySelector('.quiz-option-btn')?.click()); await sleep(300); continue; }
    if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
    if (s.confirmYes) { await ev(() => document.getElementById('btn-generic-confirm-yes').click()); await sleep(500); continue; }
    await ev((a) => {
      const p = (typeof islandPlayer !== 'undefined' && islandPlayer) ? islandPlayer : window.islandPlayer;
      if (!p) return;
      let px = -4.8, pz = -11.3;
      const port = (typeof islandPort !== 'undefined' && islandPort) ? islandPort : window.islandPort;
      if (port && typeof port.getWorldPosition === 'function' && typeof THREE !== 'undefined') {
        const v = new THREE.Vector3();
        port.getWorldPosition(v);
        px = v.x; pz = v.z;
      } else if (typeof PORT_POS !== 'undefined') {
        px = PORT_POS.x; pz = PORT_POS.z;
      }
      p.position.set(px + (a ? 2.6 : 0), 0, pz + (a ? 2.6 : 0));
    }, away).catch(() => {});
    await ev(() => { const b = document.getElementById('mobile-action'); if (b) b.click(); }).catch(() => {});
    await page.keyboard.press('z').catch(() => {});
    away = !away;
    await sleep(1200);
  }
}

try {
  await launchBrowser();
  progress('goto');
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await tapTitleToMenu();
  {
    const t0 = Date.now();
    for (;;) {
      const ok = await ev(() => { const b = document.getElementById('btn-title-new'); return !!b && b.getClientRects().length > 0 && getComputedStyle(b).display !== 'none'; }).catch(() => false);
      if (ok) break;
      if (Date.now() - t0 > 300000) throw new Error('タイトルの新規ボタンが出ない');
      await sleep(1000);
    }
  }
  await ev(() => document.getElementById('btn-title-new').click());
  progress('title-new clicked');
  {
    const t0 = Date.now();
    let lastClick = Date.now();
    let lastLog = 0;
    for (;;) {
      const st = await ev(() => ({
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
      })).catch(() => null);
      if (Date.now() - lastLog > 60000) { lastLog = Date.now(); progress(`appearance wait: ${JSON.stringify(st)}`); }
      if (st && st.appearance) break;
      if (st && st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes').click()).catch(() => {});
      else if (Date.now() - lastClick > 15000) {
        lastClick = Date.now();
        await ev(() => { const b = document.getElementById('btn-title-new'); if (b) b.click(); }).catch(() => {});
      }
      if (Date.now() - t0 > 400000) throw new Error('見た目モーダルが開かない');
      await sleep(1000);
    }
  }
  await ev(() => {
    const b = document.getElementById('btn-appearance-start');
    b.scrollIntoView({ block: 'center' });
    b.click();
  });
  await waitIslandControllable();
  record('boot', true, '新規開始→島に到着');

  // ステージ1クリア済み+強いパーティを仕込んでリロード
  // (後読みスクリプトのグローバルが揃うまで待つ)
  {
    const t0 = Date.now();
    for (;;) {
      const ready = await ev(() => typeof openedChestIds !== 'undefined'
        && typeof deserializeMonster === 'function'
        && typeof saveGame === 'function').catch(() => false);
      if (ready) break;
      if (Date.now() - t0 > 300000) throw new Error('仕込み用グローバルが揃わない');
      await sleep(1000);
    }
  }
  await ev(() => {
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.seenTakeoBattlePractice = true;
    if (typeof party !== 'undefined' && typeof deserializeMonster === 'function') {
      const names = ['カニマン', 'たい焼き忍者', 'いちごタルト姫'];
      for (const nm of names) {
        const t = ENEMY_TYPES.find(x => x && x.name === nm);
        if (!t) continue;
        const m = deserializeMonster({ typeName: t.name, hp: 400, maxHp: 400, atk: 60, level: 30, exp: 0, rarity: 3, mp: 60, maxMp: 60, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
        if (m) party.push(m);
      }
    }
    saveGame(false);
  });
  await sleep(600);
  await browser.close();
  await launchBrowser();
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await tapTitleToMenu();
  {
    const t0 = Date.now();
    for (;;) {
      const st = await ev(() => {
        const vis = (id) => { const el = document.getElementById(id); return !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none'; };
        return { cont: vis('btn-title-continue'), fresh: vis('btn-title-new') };
      }).catch(() => null);
      if (st && st.cont) break;
      if (Date.now() - t0 > 300000) throw new Error('つづきからボタンが出ない');
      await sleep(1000);
    }
  }
  await ev(() => document.getElementById('btn-title-continue').click());
  await waitIslandControllable();
  await closeLoginBonusIfOpen();

  // 出航 (港の近接操作は重い環境で詰まりやすいため、解放条件を満たした上で
  // startSailing を直接呼ぶ。出航ボタンの経路自体は既存E2Eで確認済み)
  {
    const t0 = Date.now();
    let lastLog = 0;
    for (;;) {
      const st = await ev(() => ({
        active: window.isSailingActive ? window.isSailingActive() : false,
        unlocked: window.isSailingUnlocked ? window.isSailingUnlocked() : null,
        cleared1: typeof isStageCleared === 'function' ? isStageCleared(1) : null,
        featureOn: !!(window.FEATURE_FLAGS && window.FEATURE_FLAGS.sailing),
        boat: typeof islandPort !== 'undefined' && !!islandPort?.userData?.boat,
        transitioning: typeof sailTransitioning !== 'undefined' ? sailTransitioning : null,
        startErr: window.__sailStartErr || null,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        confirm: window.confirmDialogOpen === true,
      })).catch(() => null);
      if (Date.now() - lastLog > 30000) { lastLog = Date.now(); progress(`depart wait: ${JSON.stringify(st)}`); }
      if (st && st.active) break;
      if (st && st.unlocked === false) {
        await ev(() => {
          try {
            if (typeof openedChestIds !== 'undefined') openedChestIds.add('stage-cleared:1');
            if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2) s.unlocked = true; });
            if (typeof window.markSailPortVisited === 'function') window.markSailPortVisited(1);
            saveGame(false);
          } catch (e) { /* 次の周回で再試行 */ }
        }).catch(() => {});
      }
      if (st && st.dlg) await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      else if (st && st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes').click()).catch(() => {});
      else await ev(() => {
        try { if (typeof window.startSailing === 'function') window.startSailing(); }
        catch (e) { window.__sailStartErr = String(e && e.message || e).slice(0, 200); }
      }).catch(() => {});
      if (Date.now() - t0 > 300000) break;
      await sleep(1500);
    }
  }
  const sailingOn = await ev(() => window.isSailingActive ? window.isSailingActive() : false);
  record('depart', sailingOn, `航行開始=${sailingOn}`);
  if (!sailingOn) throw new Error('出航できない');

  // フレーム記録を仕込む (rAF = 実際に描かれるフレームごとに状態を残す)
  await ev(() => {
    window.__flashLog = [];
    window.__flashStop = false;
    const t0 = performance.now();
    const rec = () => {
      const io = document.getElementById('island-overlay');
      const fl = document.getElementById('encounter-flash');
      const bo = document.getElementById('battle-overlay');
      const st = document.getElementById('scene-transition-screen');
      const ex = document.getElementById('encounter-exclaim');
      window.__flashLog.push([
        Math.round(performance.now() - t0),
        io ? io.style.display : '?',
        fl ? Math.round(parseFloat(getComputedStyle(fl).opacity) * 100) / 100 : -1,
        bo ? bo.style.display : '?',
        st && st.classList.contains('is-active') ? 1 : 0,
        (typeof battleState !== 'undefined' && !!battleState) ? 1 : 0,
        (typeof window.isSeaBattleActive === 'function' && window.isSeaBattleActive()) ? 1 : 0,
        ex && ex.classList.contains('show') ? 1 : 0,
      ]);
      if (window.__flashLog.length > 4000) window.__flashLog.shift();
      if (!window.__flashStop) requestAnimationFrame(rec);
    };
    requestAnimationFrame(rec);
  });

  // 敵船の真上に自船を置いて接触させる (会話やお知らせが開いていると
  // 接触判定が止まるため、閉じながら繰り返し寄せる)
  const ship0 = await ev(() => {
    const ships = window.getSailEnemyShips ? window.getSailEnemyShips().filter(s => s.areaId === 1 && s.mode === 'patrol') : [];
    return ships[0] || null;
  });
  record('ships-exist', !!ship0, `第1海域の敵船=${ship0 ? 'あり' : 'なし'}`);
  await shot('01-sailing-before.png');
  {
    const t0 = Date.now();
    for (;;) {
      const s = await ev(() => {
        const boat = islandPort.userData.boat;
        const ships = window.getSailEnemyShips ? window.getSailEnemyShips().filter(x => x.areaId === 1 && x.mode === 'patrol') : [];
        let ship = null, bestD = 1e9;
        for (const sh of ships) {
          const d = Math.hypot(boat.position.x - sh.x, boat.position.z - sh.z);
          if (d < bestD) { bestD = d; ship = sh; }
        }
        if (ship) boat.position.set(ship.x, boat.position.y, ship.z);
        const notice = document.getElementById('daily-notice-modal');
        if (notice && notice.classList.contains('show')) document.getElementById('btn-daily-notice-ok')?.click();
        return {
          sea: typeof window.isSeaBattleActive === 'function' ? window.isSeaBattleActive() : false,
          battle: typeof battleState !== 'undefined' && !!battleState,
          dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
          dist: bestD,
        };
      }).catch(() => null);
      if (s && (s.sea || s.battle)) break;
      if (s && s.dlg) await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      if (Date.now() - t0 > 300000) break;
      await sleep(1500);
    }
  }

  // 遷移中: 露出フレームを見つけたら写真を撮る (最大3枚)
  let exposedShots = 0;
  let battleSeen = false;
  {
    const t0 = Date.now();
    for (;;) {
      const s = await ev(() => {
        const io = document.getElementById('island-overlay');
        const fl = document.getElementById('encounter-flash');
        const bo = document.getElementById('battle-overlay');
        const st = document.getElementById('scene-transition-screen');
        const flash = fl ? parseFloat(getComputedStyle(fl).opacity) : 0;
        const boShown = !!bo && getComputedStyle(bo).display !== 'none' && bo.getClientRects().length > 0;
        const exposed = io && io.style.display === 'none' && flash < 0.99
          && !boShown && !(st && st.classList.contains('is-active'));
        return {
          exposed,
          battle: typeof battleState !== 'undefined' && !!battleState,
          boShown,
        };
      }).catch(() => null);
      if (s && s.exposed && exposedShots < 3) {
        exposedShots++;
        await shot(`02-exposed-${exposedShots}.png`);
      }
      if (s && s.battle && s.boShown) { battleSeen = true; break; }
      if (Date.now() - t0 > 600000) break;
      await sleep(30);
    }
  }
  record('battle-started', battleSeen, `戦闘画面到達=${battleSeen}`);
  await sleep(1500);
  await shot('03-battle.png');
  const seaBg = await ev(() => window.__seaBattleBg === true).catch(() => false);
  record('sea-bg', seaBg, `海の戦闘背景フラグ=${seaBg}`);

  // フレーム記録の解析
  const log = await ev(() => { window.__flashStop = true; return window.__flashLog; });
  await writeFile(path.join(OUT, 'frames.json'), JSON.stringify(log));
  const exposed = log.filter(f => f[1] === 'none' && f[2] < 0.99 && f[3] !== 'flex' && f[4] === 0);
  const firstSea = log.findIndex(f => f[6] === 1);
  const firstBattle = log.findIndex(f => f[5] === 1);
  record('no-map-flash', exposed.length === 0,
    `マップが見えるフレーム=${exposed.length}件 / 全${log.length}フレーム (敵船戦闘開始フレーム=${firstSea}, 戦闘状態開始=${firstBattle})`);
  if (exposed.length) {
    progress(`露出フレーム例: ${JSON.stringify(exposed.slice(0, 5))}`);
  }

  // 逃げて航行に戻れること
  let fled = false;
  {
    const t0 = Date.now();
    for (;;) {
      const s = await ev(() => ({
        battle: typeof battleState !== 'undefined' && !!battleState,
        sailing: typeof window.isSailingActive === 'function' ? window.isSailingActive() : false,
        io: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
        runReady: (() => { const b = document.getElementById('btn-run'); return !!b && !b.disabled && b.getClientRects().length > 0; })(),
      })).catch(() => null);
      if (s && !s.battle && s.sailing && s.io) { fled = true; break; }
      if (s && s.runReady) await ev(() => document.getElementById('btn-run').click()).catch(() => {});
      if (Date.now() - t0 > 600000) break;
      await sleep(600);
    }
  }
  record('flee-resume', fled, `逃走後に航行再開=${fled}`);
  await shot('04-sailing-after.png');
} catch (e) {
  record('fatal', false, String(e && e.message || e).slice(0, 300));
} finally {
  const ng = results.filter(r => !r.ok).length;
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ viewport: PHONE ? 'phone' : 'pc', results }, null, 2));
  console.log(`\n結果: ${results.length - ng} OK / ${ng} NG`);
  try { await browser?.close(); } catch { /* 終了処理 */ }
  server.close();
  process.exit(ng ? 1 : 0);
}
