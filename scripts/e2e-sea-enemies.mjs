#!/usr/bin/env node
/* =========================================================
   海の改善と敵船の通し確認 (2026/12/06 追加)

   実ブラウザ (playwright-core + swiftshader) で
   「出航 → 海の見た目 (波・雲・岸の泡) と描画コール実測 →
    敵船に近づく → 通常戦闘 (海の背景・敵船タイトル) →
    勝利 → 敵船が沈む → 航行再開 →
    再遭遇 → 逃げる → 猶予で即再戦にならない →
    再遭遇 → 弁当につめる (捕獲) で制す → 敵船が離脱する」
   を通しで確認する。
   使い方:
     npm run build
     node scripts/e2e-sea-enemies.mjs
   SEA_E2E_BEFORE=1 を付けると「改善前」モード: 出航して海の写真と
   描画コールだけ測って終わる (旧ビルドの dist を E2E_DIST で渡す)。
   出力: e2e-report/sea-enemies/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'sea-enemies');
const BEFORE = process.env.SEA_E2E_BEFORE === '1';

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
async function shot(name) {
  try { await page.screenshot({ path: path.join(OUT, name), timeout: 90000 }); }
  catch (e) { console.log(`  [shot失敗] ${name}: ${String(e.message || e).slice(0, 120)}`); }
}

const PHASE2 = process.env.SEA_E2E_PHASE2 === '1';
if (!PHASE2) await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
// メモリ節約のため、セーブ仕込み後にブラウザを作り直す (永続プロファイルでセーブを引き継ぐ)
const USER_DATA_DIR = path.join(OUT, 'profile');
let browser = null;
let page = null;
const t0log = Date.now();
const progress = (msg) => console.log(`  [${Math.round((Date.now() - t0log) / 1000)}s] ${msg}`);
async function launchBrowser() {
  browser = await chromium.launchPersistentContext(USER_DATA_DIR, {
    headless: !process.env.E2E_HEADED,
    executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
    viewport: { width: 960, height: 600 },
    args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--disable-extensions'],
  });
  page = browser.pages()[0] || await browser.newPage();
  page.setDefaultTimeout(45000);
  // Service Worker は止めない (初回ロード後の SW リロードを経ないと
  // タイトルが操作可能にならないため。競合は ev の再試行で吸収する)
  // 音声・画像は検証対象外なので読み込まず、メモリと時間を節約する
  await page.route('**/*.mp3', (route) => route.abort());
  await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
  page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) console.log('  [nav]', f.url().slice(0, 80)); });
}
await launchBrowser();
// ナビゲーション (SW更新など) と競合した evaluate を再試行する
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
        px: (typeof islandPlayer !== 'undefined' && islandPlayer) ? Math.round(islandPlayer.position.x * 10) / 10 : null,
        pz: (typeof islandPlayer !== 'undefined' && islandPlayer) ? Math.round(islandPlayer.position.z * 10) / 10 : null,
        overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      };
    });
    if (iter % 8 === 0) progress(`port loop ${iter}: dlg=${s.dlg} choice=${s.choice} confirm=${s.confirmYes} select=${s.selectOpen} pos=(${s.px},${s.pz}) overlay=${s.overlay}`);
    if (s.selectOpen) return;
    if (await closeLoginBonusIfOpen()) continue;
    // 今日のお知らせカード (新タイトル導線) が出ていたら閉じる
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
    // 港の近くに置く (船のワールド座標を基準にする: 近接で案内→選択画面)
    const tpResult = await ev((a) => {
      const p = (typeof islandPlayer !== 'undefined' && islandPlayer) ? islandPlayer : window.islandPlayer;
      if (!p) return 'no-player';
      let px = -4.8, pz = -11.3, src = 'fallback';
      const port = (typeof islandPort !== 'undefined' && islandPort) ? islandPort : window.islandPort;
      if (port && typeof port.getWorldPosition === 'function' && typeof THREE !== 'undefined') {
        const v = new THREE.Vector3();
        port.getWorldPosition(v);
        px = v.x; pz = v.z; src = 'port';
      } else if (typeof PORT_POS !== 'undefined') {
        px = PORT_POS.x; pz = PORT_POS.z; src = 'PORT_POS';
      }
      p.position.set(px + (a ? 2.6 : 0), 0, pz + (a ? 2.6 : 0));
      return `${src} -> (${Math.round(p.position.x * 10) / 10},${Math.round(p.position.z * 10) / 10})`;
    }, away).catch((e) => `error: ${String(e && e.message || e).slice(0, 80)}`);
    if (iter % 4 === 0) progress(`teleport: ${tpResult}`);
    // 近接プロンプトが出たら「はなす」で開く (案内会話済みのセーブでは自動で開かない)
    await ev(() => { const b = document.getElementById('mobile-action'); if (b) b.click(); }).catch(() => {});
    await page.keyboard.press('z').catch(() => {});
    away = !away;
    await sleep(1200);
  }
}
async function measureDrawCalls() {
  return ev(async () => {
    islandRenderer.info.autoReset = false;
    islandRenderer.info.reset();
    const t0 = performance.now();
    let frames = 0;
    await new Promise((resolve) => {
      const tick = () => { frames++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else resolve(); };
      requestAnimationFrame(tick);
    });
    const callsPerFrame = frames > 0 ? Math.round(islandRenderer.info.render.calls / frames) : 0;
    islandRenderer.info.autoReset = true;
    islandRenderer.info.reset();
    return { callsPerFrame, fps: Math.round(frames / 2) };
  });
}

// 操船: 目標へ向けてキーボード8方向で近づく (e2e-sailing-check と同じ作法)
const held = new Set();
async function setKeys(want) {
  for (const k of [...held]) if (!want.includes(k)) { await page.keyboard.up(k); held.delete(k); }
  for (const k of want) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
}
// 操船入力は画面基準 (カメラ相対): desired = camYaw - atan2(inputX, -inputZ)。
// 目標方位 want に対して φ = camYaw - want を8方向へ量子化してキーを選ぶ。
const COMBOS = [
  { keys: ['w'], phi: 0 }, { keys: ['s'], phi: Math.PI },
  { keys: ['d'], phi: Math.PI / 2 }, { keys: ['a'], phi: -Math.PI / 2 },
  { keys: ['w', 'd'], phi: Math.PI * 0.25 }, { keys: ['w', 'a'], phi: -Math.PI * 0.25 },
  { keys: ['s', 'd'], phi: Math.PI * 0.75 }, { keys: ['s', 'a'], phi: -Math.PI * 0.75 },
];
const norm = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
async function steerTowardShip(timeoutMs) {
  // 低FPS環境ではゲーム内時間が実時間より遅いため、1回の evaluate で
  // 自船・敵船・戦闘状態をまとめて取り、長めにキーを押し続ける
  const t0 = Date.now();
  let iter = 0;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) { await setKeys([]); return false; }
    iter++;
    const s = await ev(() => {
      const boat = islandPort.userData.boat;
      const ships = (typeof window.getSailEnemyShips === 'function')
        ? window.getSailEnemyShips().filter(x => x.areaId === 1 && x.mode === 'patrol') : [];
      let ship = null, bestD = 1e9;
      for (const sh of ships) {
        const d = Math.hypot(boat.position.x - sh.x, boat.position.z - sh.z);
        if (d < bestD) { bestD = d; ship = sh; }
      }
      return {
        x: boat.position.x, z: boat.position.z,
        camYaw: (typeof sailCamYaw === 'number') ? sailCamYaw : (typeof sailHeading === 'number' ? sailHeading : 0),
        battle: typeof battleState !== 'undefined' && !!battleState,
        seaBattle: typeof window.isSeaBattleActive === 'function' ? window.isSeaBattleActive() : false,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        confirm: window.confirmDialogOpen === true,
        choice: (() => { const b = document.querySelector('.quiz-option-btn'); return !!b && b.getClientRects().length > 0; })(),
        keysDown: (typeof keys !== 'undefined') ? Object.keys(keys).filter(k => keys[k]) : null,
        modals: [...document.querySelectorAll('.modal.show, [class*="modal"].show')].map(m => m.id).slice(0, 4),
        notice: (() => { const m = document.getElementById('daily-notice-modal'); return !!m && m.classList.contains('show'); })(),
        dexReg: (() => { const m = document.getElementById('dex-new-registration'); return !!m && m.getClientRects().length > 0; })(),
        loginBonus: (() => { const m = document.getElementById('login-bonus-modal'); return !!m && m.classList.contains('show'); })(),
        ship, dist: bestD,
      };
    });
    if (iter % 6 === 0) progress(`steer diag: keys=${JSON.stringify(s.keysDown)} modals=${JSON.stringify(s.modals)} notice=${s.notice} login=${s.loginBonus} dlg=${s.dlg} confirm=${s.confirm}`);
    if (s.dexReg) { await dismissPopups().catch(() => {}); await sleep(400); continue; }
    if (s.notice) { await ev(() => document.getElementById('btn-daily-notice-ok')?.click()).catch(() => {}); await sleep(400); continue; }
    if (s.loginBonus) { await ev(() => document.getElementById('btn-login-bonus-close')?.click()).catch(() => {}); await sleep(400); continue; }
    if (s.battle || s.seaBattle) { await setKeys([]); return true; }
    // 航行案内などの会話・確認が出ていたら進める (入力遮断で船が止まるため)
    if (s.choice) { await ev(() => document.querySelector('.quiz-option-btn')?.click()).catch(() => {}); await sleep(400); continue; }
    if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(300); continue; }
    if (s.confirm) { await dismissPopups().catch(() => {}); await sleep(500); continue; }
    if (!s.ship) { await setKeys([]); return false; }
    if (iter % 6 === 0) progress(`steer ${iter}: dist=${Math.round(s.dist * 10) / 10}`);
    const dx = s.ship.x - s.x, dz = s.ship.z - s.z;
    if (s.dist < 2.5) { await setKeys([]); await sleep(400); continue; }
    const want = Math.atan2(dx, dz);
    const phi = norm(s.camYaw - want);
    let best = COMBOS[0], bestDiff = 1e9;
    for (const c of COMBOS) { const d = Math.abs(norm(c.phi - phi)); if (d < bestDiff) { bestDiff = d; best = c; } }
    await setKeys(best.keys);
    // 近距離では緩やかな旋回で周回しないよう、短く押して離す (減速しながら寄せる)
    if (s.dist < 12) {
      await sleep(300);
      await setKeys([]);
      await sleep(250);
    } else {
      await sleep(600);
    }
  }
}
async function getShipPos(index = 0) {
  return ev((i) => {
    if (typeof window.getSailEnemyShips !== 'function') return null;
    const ships = window.getSailEnemyShips().filter(s => s.areaId === 1 && s.mode === 'patrol');
    return ships[i] || ships[0] || null;
  }, index);
}
async function dismissPopups() {
  // 戦闘後のポップアップ (レベルアップ・図鑑など) を進める
  await ev(() => {
    // 航行の確認 (帰港・上陸・釣り) は戦闘後に自動表示されることがある。
    // 「はい」で進めると航行が終わってしまうため、航行系は「やめる」側を選ぶ。
    const panel = document.getElementById('generic-confirm-panel');
    const msg = document.getElementById('generic-confirm-message');
    if (panel && panel.getClientRects().length > 0 && msg && /港に もどりますか|上陸しますか|釣りをしますか/.test(msg.textContent || '')) {
      const no = document.getElementById('btn-generic-confirm-no');
      if (no) { no.click(); return; }
    }
    const dexClose = document.getElementById('btn-dex-new-registration-close');
    if (dexClose && dexClose.getClientRects().length > 0) { dexClose.click(); return; }
    const yes = document.getElementById('btn-generic-confirm-yes');
    if (yes && yes.getClientRects().length > 0) { yes.click(); return; }
    // 汎用検索はモーダル内のボタンだけに絞る (航行HUDの「港にもどる」等を
    // 誤って押して航行を終わらせないため)。
    const btns = [...document.querySelectorAll('button')].filter(b => b.getClientRects().length > 0 && !b.disabled && b.closest('.modal-overlay'));
    const target = btns.find(b => /とじる|OK|すすむ|つぎへ|もどる/.test(b.textContent || ''));
    if (target) target.click();
  });
}
async function advancePostBattle() {
  // 勝利リザルト・レベルアップ画面は battleState が残ったまま表示されるため、
  // コマンド入力待ちでない間はここで「つぎへ」系を進める (2026/12/07 追加)。
  await ev(() => {
    const ids = ['btn-battle-victory-close', 'btn-denpa-status-next'];
    for (const id of ids) {
      const b = document.getElementById(id);
      if (b && !b.disabled && b.getClientRects().length > 0) { b.click(); return; }
    }
  });
  await dismissPopups();
}
async function battleLoop(mode, timeoutMs = 700000) {
  // mode: 'attack' | 'run' | 'capture'
  const t0 = Date.now();
  let capturedOnce = false;
  let capStall = 0;
  // 低FPS環境では戦闘が長引いてブラウザが落ちやすいため、撃破系の検証では
  // 敵HPを1にして短く終わらせる (勝利後の流れそのものは通常どおり通る)
  if (mode === 'attack') {
    await ev(() => {
      if (typeof battleState !== 'undefined' && battleState) battleState.enemies.forEach(e => { e.hp = 1; });
    }).catch(() => {});
  }
  let iter = 0;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) return { ended: false, capturedOnce };
    iter++;
    const s = await ev(() => ({
      battle: typeof battleState !== 'undefined' && !!battleState,
      enemies: (typeof battleState !== 'undefined' && battleState) ? battleState.enemies.filter(e => e.alive).length : 0,
      atkReady: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && !b.disabled && b.getClientRects().length > 0; })(),
      capReady: (() => { const b = document.getElementById('btn-capture'); return !!b && !b.disabled && b.getClientRects().length > 0; })(),
      defReady: (() => { const b = document.getElementById('btn-defend'); return !!b && !b.disabled && b.getClientRects().length > 0; })(),
      trainerTurn: typeof activeFighter !== 'undefined' && !!activeFighter && !!activeFighter.isTrainer,
      runReady: (() => { const b = document.getElementById('btn-run'); return !!b && !b.disabled && b.getClientRects().length > 0; })(),
      victoryModal: (() => { const m = document.getElementById('battle-victory-modal'); return !!m && m.getClientRects().length > 0; })(),
      denpaModal: (() => { const m = document.getElementById('denpa-status-modal'); return !!m && m.getClientRects().length > 0; })(),
      pend: (typeof pendingRecruits !== 'undefined' && pendingRecruits) ? pendingRecruits.length : 0,
      capUses: (typeof captureUsesLeft === 'number') ? captureUsesLeft : -1,
      diamondPrompt: (() => { const p = document.getElementById('diamond-confirm-panel'); return !!p && p.style.display !== 'none' && p.getClientRects().length > 0; })(),
      sailing: typeof window.isSailingActive === 'function' ? window.isSailingActive() : false,
      islandVisible: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (iter % 25 === 0) progress(`battle ${mode} iter=${iter} enemies=${s.enemies} atk=${s.atkReady} cap=${s.capReady} run=${s.runReady} victory=${s.victoryModal} denpa=${s.denpaModal} captured=${capturedOnce} trainer=${s.trainerTurn} capUses=${s.capUses} diamond=${s.diamondPrompt}`);
    if (!s.battle) {
      await dismissPopups();
      await sleep(600);
      const s2 = await ev(() => ({
        battle: typeof battleState !== 'undefined' && !!battleState,
        sailing: typeof window.isSailingActive === 'function' ? window.isSailingActive() : false,
        islandVisible: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      }));
      if (!s2.battle && s2.sailing && s2.islandVisible) return { ended: true, capturedOnce };
      if (!s2.battle && !s2.sailing) return { ended: true, capturedOnce, sailingEnded: true };
      continue;
    }
    if (mode === 'capture') {
      // 捕獲の成立は pendingRecruits で判定する (ラウンド実行まで時間がかかるため
      // 敵の生存数の変化では取りこぼす)。「弁当につめる」は主人公のターンでしか
      // 効かない (ボタンの有効表示は主人公以外でも出る) ため、仲間のターンは
      // ぼうぎょで回し、主人公のターンに捕獲を積む。捕獲が尽きた場合だけ攻撃へ回す。
      if (s.pend > 0) capturedOnce = true;
      if (s.trainerTurn && s.capReady) {
        capStall = 0;
        await ev(() => document.getElementById('btn-capture').click());
        await sleep(400);
        continue;
      }
      if (!s.trainerTurn && s.defReady) {
        await ev(() => document.getElementById('btn-defend').click());
        await sleep(300);
        continue;
      }
      if (s.diamondPrompt) {
        // 「もういっかい！」保険の確認: 使って投げなおす
        await ev(() => document.getElementById('btn-diamond-confirm-yes')?.click()).catch(() => {});
        await sleep(400);
        continue;
      }
      if (s.trainerTurn && !s.capReady) capStall++;
      if (capStall <= 60) {
        if (s.victoryModal || s.denpaModal) await advancePostBattle();
        await sleep(250);
        continue;
      }
      // 捕獲が尽きたとみなして通常攻撃へ落とす
    }
    if (mode === 'run' && s.runReady) {
      await ev(() => document.getElementById('btn-run').click());
      await sleep(900);
      continue;
    }
    if (s.atkReady) {
      await ev(() => document.getElementById('btn-normal-atk').click());
      await sleep(500);
      continue;
    }
    // コマンド入力待ちでない間は、勝利リザルト等の戦闘後画面を進める
    await advancePostBattle();
    await sleep(350);
  }
}

// SWリロード等で goto が中断されても再試行する
async function gotoRetry(url) {
  let lastErr;
  for (let i = 0; i < 5; i++) {
    try { await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 180000 }); return; }
    catch (e) {
      lastErr = e;
      if (!/ERR_ABORTED|Execution context was destroyed|Target closed|navigation/i.test(String(e && e.message || e))) throw e;
      await sleep(1500);
    }
  }
  throw lastErr;
}

// 新タイトル導線: 「タップしてスタート」を押してメニューを開く
async function tapTitleToMenu() {
  const t0 = Date.now();
  for (;;) {
    const st = await ev(() => {
      const tap = document.getElementById('title-tap-start');
      const menuOpen = document.getElementById('title-screen')?.classList.contains('title-menu-open')
        || document.querySelector('.title-menu-open') !== null;
      return { tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none', menuOpen };
    }).catch(() => null);
    if (st && st.menuOpen) return;
    if (st && st.tapVisible) await ev(() => document.getElementById('title-tap-start').click()).catch(() => {});
    if (Date.now() - t0 > 120000) return; // 旧導線では何もしない
    await sleep(800);
  }
}

try {
  if (PHASE2) {
    // 前回の実行で仕込んだセーブ (永続プロファイル) から「つづきから」再開する
    progress('phase2 goto');
    await gotoRetry(BASE);
    await tapTitleToMenu();
    {
      const t0 = Date.now();
      for (;;) {
        const st = await ev(() => {
          const vis = (id) => { const el = document.getElementById(id); return !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none'; };
          return { cont: vis('btn-title-continue'), fresh: vis('btn-title-new') };
        }).catch(() => null);
        if (st && st.cont) break;
        if (Date.now() - t0 > 300000) throw new Error(`つづきからボタンが出ない (new=${st && st.fresh})`);
        await sleep(1000);
      }
    }
    await ev(() => document.getElementById('btn-title-continue').click());
    await waitIslandControllable();
    await closeLoginBonusIfOpen();
    // プロファイル側の仕込みが不十分な場合に備え、同じ条件を再適用する
    // (島ツアーが始まっていると位置を上書きされるため、再適用後に読み直す)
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
          if (party.some(p => p && p.type && p.type.name === nm)) continue;
          const t = ENEMY_TYPES.find(x => x && x.name === nm);
          if (!t) continue;
          const m = deserializeMonster({ typeName: t.name, hp: 400, maxHp: 400, atk: 60, level: 30, exp: 0, rarity: 3, mp: 60, maxMp: 60, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
          if (m) party.push(m);
        }
      }
      if (typeof window.markSailPortVisited === 'function') window.markSailPortVisited(1);
      saveGame(false);
    }).catch(() => {});
    await gotoRetry(BASE);
    await tapTitleToMenu();
    {
      const t0 = Date.now();
      for (;;) {
        const ok = await ev(() => { const b = document.getElementById('btn-title-continue'); return !!b && b.getClientRects().length > 0 && getComputedStyle(b).display !== 'none' && !b.disabled; }).catch(() => false);
        if (ok) break;
        if (Date.now() - t0 > 300000) throw new Error('再開後につづきからが出ない');
        await sleep(1000);
      }
    }
    await ev(() => document.getElementById('btn-title-continue').click());
    await waitIslandControllable();
    await closeLoginBonusIfOpen();
    record('phase2-resume', true, '仕込み済みセーブから再開した');
  }
  if (!PHASE2) {
  /* ===== 1. 新規開始 → 島 ===== */
  progress('goto');
  await gotoRetry(BASE);
  progress('title');
  await tapTitleToMenu();
  // waitForSelector の安定判定が重い環境で詰まるため、evaluate ポーリングで待つ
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
  // 見た目モーダルが開くまでポーリング (確認ダイアログが出たら「はじめから」を押す。
  // 重い環境ではモーダル表示まで時間がかかるため長めに待つ)
  {
    const t0 = Date.now();
    let lastClick = Date.now();
    for (;;) {
      const st = await ev(() => ({
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
      })).catch(() => null);
      if (st && st.appearance) break;
      if (st && st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes').click()).catch(() => {});
      // ハンドラ未配線のタイミングで押してしまった場合に備え、定期的に押し直す
      else if (Date.now() - lastClick > 15000) {
        lastClick = Date.now();
        await ev(() => { const b = document.getElementById('btn-title-new'); if (b) b.click(); }).catch(() => {});
      }
      if (Date.now() - t0 > 400000) throw new Error('見た目モーダルが開かない');
      await sleep(1000);
    }
  }
  // 見た目モーダルは縦に長く、開始ボタンが画面外にあるため visible 待ちは使わない
  {
    const t0 = Date.now();
    for (;;) {
      const ok = await ev(() => !!document.getElementById('btn-appearance-start')).catch(() => false);
      if (ok) break;
      if (Date.now() - t0 > 180000) throw new Error('見た目の開始ボタンが無い');
      await sleep(1000);
    }
  }
  await ev(() => {
    const b = document.getElementById('btn-appearance-start');
    b.scrollIntoView({ block: 'center' });
    b.click();
  });
  progress('appearance done, waiting island');
  await waitIslandControllable();
  record('boot', true, '新規開始→島に到着');
  progress('island ready');

  /* ===== 2. ステージ1クリア済み+強いパーティを仕込んでリロード ===== */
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
  const saveWritten = await ev(() => {
    const keys = Object.keys(localStorage);
    return { keys: keys.slice(0, 8), hasSave: keys.some(k => /save/i.test(k)) };
  });
  record('seed-save', saveWritten.hasSave, `localStorage keys=${saveWritten.keys.join(',')}`);
  // ブラウザを作り直してメモリを解放し、同じプロファイルで「つづきから」進める
  await browser.close();
  await launchBrowser();
  await gotoRetry(BASE);
  await tapTitleToMenu();
  // タイトルの「つづきから」が出るまで待つ (重い環境向けに長め。途中経過も記録する)
  {
    const t0 = Date.now();
    let lastState = null;
    for (;;) {
      const st = await ev(() => {
        const vis = (id) => { const el = document.getElementById(id); return !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none'; };
        return { cont: vis('btn-title-continue'), fresh: vis('btn-title-new') };
      }).catch(() => null);
      if (st && st.cont) break;
      if (Math.round((Date.now() - t0) / 1000) % 30 < 2) progress(`continue wait: ${JSON.stringify(st)}`);
      if (Date.now() - t0 > 300000) {
        lastState = st;
        throw new Error(`つづきからボタンが出ない (new=${lastState && lastState.fresh})`);
      }
      await sleep(1000);
    }
  }
  await ev(() => document.getElementById('btn-title-continue').click());
  await waitIslandControllable();
  await closeLoginBonusIfOpen();
  }

  /* ===== 3. 出航 ===== */
  await openStageSelectViaPort();
  {
    const t0 = Date.now();
    for (;;) {
      const st = await ev(() => ({
        active: window.isSailingActive ? window.isSailingActive() : false,
        unlocked: window.isSailingUnlocked ? window.isSailingUnlocked() : null,
        btnVisible: (() => { const b = document.getElementById('btn-sail-depart'); return !!b && b.style.display !== 'none' && b.getClientRects().length > 0; })(),
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        confirm: window.confirmDialogOpen === true,
      })).catch(() => null);
      if (st && st.active) break;
      if (st && st.unlocked === false) {
        // 解放条件 (ステージ1クリア記録) を再適用する
        const seedResult = await ev(() => {
          const out = { chest: false, stage2: false, cleared: null };
          try {
            if (typeof openedChestIds !== 'undefined') { openedChestIds.add('stage-cleared:1'); out.chest = openedChestIds.has('stage-cleared:1'); }
            if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2) { s.unlocked = true; out.stage2 = true; } });
            out.cleared = (typeof window.isStageCleared === 'function') ? window.isStageCleared(1) : null;
            if (typeof window.markSailPortVisited === 'function') window.markSailPortVisited(1);
            saveGame(false);
          } catch (e) { out.error = String(e && e.message || e); }
          return out;
        }).catch((e) => ({ error: String(e && e.message || e) }));
        progress(`depart reseed: ${JSON.stringify(seedResult)}`);
      }
      if (st && st.dlg) await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      else if (st && st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes').click()).catch(() => {});
      else await ev(() => { const b = document.getElementById('btn-sail-depart'); if (b) b.click(); }).catch(() => {});
      if (Date.now() - t0 > 180000) { progress(`depart stuck: ${JSON.stringify(st)}`); break; }
      await sleep(1200);
    }
  }
  const sailingOn = await ev(() => window.isSailingActive ? window.isSailingActive() : false);
  record('depart', sailingOn, `航行開始=${sailingOn}`);

  // 沖へ少し進んで海の写真と描画コール
  await setKeys(['s']);
  await sleep(2500);
  await setKeys([]);
  await sleep(600);
  await shot(BEFORE ? 'sea-before.png' : 'sea-after.png');
  const perf = await measureDrawCalls();
  record('perf', perf.callsPerFrame > 0, `航行中 draw calls/フレーム≈${perf.callsPerFrame} / FPS(swiftshader参考)=${perf.fps}`);

  if (BEFORE) {
    record('before-mode', true, '改善前モード: 海の写真と描画コールのみ');
  } else {
    /* ===== 4. 敵船へ近づいて戦闘 ===== */
    const ships0 = await ev(() => window.getSailEnemyShips ? window.getSailEnemyShips() : []);
    record('ships-exist', ships0.filter(s => s.areaId === 1 && s.mode === 'patrol').length === 3,
      `第1海域の敵船=${ships0.filter(s => s.areaId === 1).length}隻`);
    // 敵船の近く (約16手前) まで寄せてから操船で接触する
    const ship0 = await getShipPos(0);
    await ev((t) => {
      const boat = islandPort.userData.boat;
      boat.position.set(t.x + 5, boat.position.y, t.z + 5);
    }, ship0);
    await sleep(500);
    await shot('enemy-ship-approach.png');
    const encountered = await steerTowardShip(360000);
    record('encounter', encountered, encountered ? '敵船に近づいて戦闘が始まった' : '敵船に接触できなかった');
    // 戦闘画面の構築が終わるまで待つ (低FPS環境では時間がかかる)
    {
      const t0 = Date.now();
      for (;;) {
        const ready = await ev(() => typeof battleState !== 'undefined' && !!battleState && battleState.enemies.length > 0).catch(() => false);
        if (ready) break;
        if (Date.now() - t0 > 240000) break;
        await sleep(1000);
      }
    }
    const battleInfo = await ev(() => ({
      title: document.getElementById('battle-title')?.textContent || '',
      enemies: (typeof battleState !== 'undefined' && battleState) ? battleState.enemies.map(e => ({ name: e.type.name, sea: !!e.isSeaEncounter })) : [],
      seaBg: window.__seaBattleBg === true,
      stageNo: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
      islandHidden: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display === 'none'; })(),
    }));
    record('battle-start',
      battleInfo.title.includes('てき船') && battleInfo.enemies.length >= 2 && battleInfo.enemies.every(e => e.sea) && battleInfo.seaBg && battleInfo.islandHidden,
      `タイトル=「${battleInfo.title}」 敵=${battleInfo.enemies.map(e => e.name).join(',')} 海背景=${battleInfo.seaBg} 代表ステージ=${battleInfo.stageNo}`);
    await shot('sea-battle.png');
    // スマホ横持ちサイズでも1枚
    await page.setViewportSize({ width: 844, height: 390 });
    await sleep(1200);
    await shot('sea-battle-phone-landscape.png');
    await page.setViewportSize({ width: 1280, height: 800 });
    await sleep(800);

    /* ===== 5. 勝利 → 敵船が沈む → 航行再開 ===== */
    const win = await battleLoop('attack');
    const afterWin = await ev(() => ({
      sailing: window.isSailingActive ? window.isSailingActive() : false,
      stageNo: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
      seaBg: window.__seaBattleBg === true,
      ships: window.getSailEnemyShips ? window.getSailEnemyShips().filter(s => s.areaId === 1).map(s => s.mode) : [],
    }));
    record('victory-resume', win.ended && afterWin.sailing && !afterWin.seaBg,
      `勝利後に航行再開=${afterWin.sailing} 文脈復帰(海背景OFF)=${!afterWin.seaBg} ステージ番号=${afterWin.stageNo}`);
    record('ship-sinking', afterWin.ships.includes('sinking') || afterWin.ships.includes('gone'),
      `敵船の状態=${afterWin.ships.join(',')}`);
    await sleep(1500);
    await shot('ship-sinking.png');
    await sleep(2500);
    const goneCheck = await ev(() => window.getSailEnemyShips().filter(s => s.areaId === 1).map(s => s.mode));
    record('ship-gone', goneCheck.includes('gone'), `沈没後の敵船の状態=${goneCheck.join(',')}`);

    /* ===== 6. 再遭遇 → 逃げる → 猶予で即再戦にならない ===== */
    const ship1 = await getShipPos(0);
    await ev((t) => {
      const boat = islandPort.userData.boat;
      boat.position.set(t.x + 5, boat.position.y, t.z + 5);
    }, ship1);
    await sleep(500);
    const encountered2 = await steerTowardShip(360000);
    record('encounter2', encountered2, '2隻目に遭遇した');
    const fled = await battleLoop('run');
    await sleep(3500);
    const afterFlee = await ev(() => ({
      battle: typeof battleState !== 'undefined' && !!battleState,
      sailing: window.isSailingActive ? window.isSailingActive() : false,
      ships: window.getSailEnemyShips().filter(s => s.areaId === 1).map(s => s.mode),
    }));
    record('flee-immunity', fled.ended && afterFlee.sailing && !afterFlee.battle,
      `逃走後に航行再開=${afterFlee.sailing} 即再戦していない=${!afterFlee.battle} 敵船=${afterFlee.ships.join(',')}`);
    await shot('after-flee.png');

    /* ===== 7. 再遭遇 → 捕獲で制す → 敵船が離脱する ===== */
    // 猶予が切れるまで待ってから再接触する
    await sleep(21000);
    const ship2 = await getShipPos(0);
    await ev((t) => {
      const boat = islandPort.userData.boat;
      boat.position.set(t.x + 5, boat.position.y, t.z + 5);
    }, ship2);
    await sleep(500);
    const encountered3 = await steerTowardShip(360000);
    record('encounter3', encountered3, '猶予後に再遭遇した');
    // 捕獲しやすいよう敵HPを下げてから「弁当につめる」を繰り返す
    await ev(() => {
      if (typeof battleState !== 'undefined' && battleState) battleState.enemies.forEach(e => { e.hp = 1; });
      // 低FPS環境でラウンド数を抑えるための補助 (HP1と同じ扱い): あまい香りと保険を持たせる
      if (typeof consumables !== 'undefined' && consumables) {
        consumables.sweetScent = Math.max(consumables.sweetScent || 0, 10);
        consumables.catchInsurance = Math.max(consumables.catchInsurance || 0, 5);
      }
    });
    const cap = await battleLoop('capture', 1800000);
    // 戦闘の完全終了 (battleState が消える) まで勝利画面等を閉じながら待つ。
    // battleLoop が時間切れでも、捕獲が成立していればここで終了まで見届ける。
    let battleEnded = cap.ended;
    {
      const t0 = Date.now();
      while (Date.now() - t0 < 300000) {
        const st = await ev(() => ({
          battle: typeof battleState !== 'undefined' && !!battleState,
          pend: (typeof pendingRecruits !== 'undefined' && pendingRecruits) ? pendingRecruits.length : 0,
        })).catch(() => ({ battle: true, pend: 0 }));
        if (st.pend > 0) cap.capturedOnce = true;
        if (!st.battle) { battleEnded = true; break; }
        await advancePostBattle();
        await sleep(600);
      }
    }
    // 離脱 (leaving は約6秒で gone になり、90秒後に再出現) を取りこぼさないよう
    // 船の状態をしばらく見張り、leaving/gone を観測したら記録する。
    let seenLeaving = false;
    let seenGone = false;
    let afterCap = { sailing: false, ships: [] };
    {
      const t0 = Date.now();
      while (Date.now() - t0 < 150000) {
        afterCap = await ev(() => ({
          sailing: window.isSailingActive ? window.isSailingActive() : false,
          ships: window.getSailEnemyShips().filter(s => s.areaId === 1).map(s => s.mode),
        })).catch(() => afterCap);
        if (afterCap.ships.includes('leaving')) seenLeaving = true;
        if (afterCap.ships.includes('gone')) seenGone = true;
        if (seenLeaving) { await shot('ship-leaving.png'); break; }
        if (seenGone && afterCap.sailing) break;
        await sleep(2000);
      }
    }
    record('capture-win', battleEnded && cap.capturedOnce && afterCap.sailing,
      `捕獲成功=${cap.capturedOnce} 戦闘終了=${battleEnded} 航行再開=${afterCap.sailing} 敵船=${afterCap.ships.join(',')}`);
    record('ship-leaving', seenLeaving || seenGone,
      `捕獲勝利後の敵船の状態=${afterCap.ships.join(',')} leaving観測=${seenLeaving} gone観測=${seenGone}`);
    if (!seenLeaving) await shot('ship-leaving.png');

    // スマホ横持ちで航行画面も1枚
    await page.setViewportSize({ width: 844, height: 390 });
    await sleep(1200);
    await shot('sailing-phone-landscape.png');
  }
} catch (e) {
  record('fatal', false, String(e && e.message || e).slice(0, 300));
  await shot('fatal.png');
} finally {
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ before: BEFORE, results }, null, 2));
  const ng = results.filter(r => !r.ok);
  console.log(`\n結果: ${results.length - ng.length}/${results.length} OK`);
  await browser.close();
  server.close();
  process.exit(ng.length ? 1 : 0);
}
