#!/usr/bin/env node
/* =========================================================
   船移動 Phase 1 の通し確認 (2026/12/06 追加)

   実ブラウザ (playwright-core + swiftshader) で
   「セーブ補完 → 港 → ステージ選択 (発見ゲート) → 出航 → 航行 →
    ステージ1上陸・入場 → 帰還相当 (リロード) → 発見後のファストトラベル」
   を通しで確認し、航行中の描画負荷 (draw calls / FPS) も測る。
   使い方:
     npm run build
     node scripts/e2e-sailing-check.mjs
   出力: e2e-report/sailing-check/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'sailing-check');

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

const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));

/* ---------- 共通の進行ヘルパー ---------- */
// 導入 (カットシーン/会話) を送り切って島で動けるようになるまで待つ
async function waitIslandControllable(timeoutMs = 300000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await page.evaluate(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (s.dlg) {
      await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(120);
      continue;
    }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(800);
}

async function closeLoginBonusIfOpen() {
  // モーダルは .show クラスで表示される (offsetParent では判定できない)
  const visible = await page.evaluate(() => {
    const m = document.getElementById('login-bonus-modal');
    return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
  });
  if (visible) {
    await page.evaluate(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
    await sleep(500);
  }
  return visible;
}

// 港へ近づいてステージ選択を開く (ムキムキマンの航行案内が出たら送る)
async function openStageSelectViaPort(timeoutMs = 90000) {
  const t0 = Date.now();
  let away = false;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('ステージ選択が開かない');
    const s = await page.evaluate(() => {
      const shown = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
      return {
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        choice: shown(document.querySelector('.quiz-option-btn')),
        confirmYes: shown(document.getElementById('btn-generic-confirm-yes')),
        selectOpen: shown(document.getElementById('stage-select-screen')),
      };
    });
    if (s.selectOpen) return;
    // ログインボーナス等のモーダルが開いていると島の近接判定が止まるので先に閉じる
    if (await closeLoginBonusIfOpen()) continue;
    if (s.choice) {
      // 会話の選択肢 (3トーン) が出ていたら先頭を選んで進める
      await page.evaluate(() => document.querySelector('.quiz-option-btn')?.click());
      await sleep(300);
      continue;
    }
    if (s.dlg) {
      await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(150);
      continue;
    }
    if (s.confirmYes) {
      await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click());
      await sleep(600);
      continue;
    }
    // 港の近くに置く。案内会話でラッチが立ったら少し離れて再接近する
    // (近接プロンプトの再表示条件は距離 2.2。広場まで行くと別の会話に当たるので小さく振る)
    await page.evaluate((a) => {
      islandPlayer.position.set(PORT_POS.x + (a ? 2.6 : 0), 0, PORT_POS.z + (a ? 2.6 : 0));
    }, away);
    away = !away;
    await sleep(1200);
  }
}

async function selectStageByNo(no) {
  await page.evaluate((n) => {
    const items = [...document.querySelectorAll('#stage-select-screen .stage-list-item')];
    const item = items.find(el => {
      const t = el.querySelector('.stage-item-text');
      return t && t.textContent.trim().startsWith(n + '.');
    });
    if (!item) throw new Error('ステージの行が見つからない: ' + n);
    item.click();
  }, no);
  await sleep(500);
}

try {
  /* ===== 1. 新規開始 → 導入を抜ける ===== */
  await page.goto(BASE + 'index.html', { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#title-tap-start', { state: 'visible', timeout: 300000 }).catch(() => {});
  await page.evaluate(() => { const t = document.getElementById('title-tap-start'); if (t) t.click(); }).catch(() => {});
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 60000 });
  await page.evaluate(() => document.getElementById('btn-title-new').click());
  // 起動時点で初期セーブが作られていると「セーブデータを けして…」の確認が
  // 先に出る。その場合は「はじめから」を押して進める。
  for (let i = 0; i < 20; i++) {
    const st = await page.evaluate(() => ({
      confirm: window.confirmDialogOpen === true,
      appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
    }));
    if (st.appearance) break;
    if (st.confirm) {
      await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click());
      break;
    }
    await sleep(500);
  }
  await page.waitForSelector('#btn-appearance-start', { state: 'visible', timeout: 60000 });
  await page.evaluate(() => document.getElementById('btn-appearance-start').click());
  await waitIslandControllable();
  record('boot', true, '新規開始→島に到着');

  /* ===== 2. ステージ1クリア済みの状態を仕込んで保存 → リロードで補完を確認 ===== */
  await page.evaluate(() => {
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2) s.unlocked = true; });
    // 島チュートリアルを終えたプレイヤーの状態にする (ツアー中は港から出発できないため)。
    // ツアーの復帰条件 (仲間がおらず drawnFirstAlly が無い) を外し、案内済みフラグを立てる。
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
      const t = ENEMY_TYPES.find(x => x && x.name);
      const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (m) party.push(m);
    }
    saveGame(false);
  });
  await sleep(600);
  await page.reload({ waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#title-tap-start', { state: 'visible', timeout: 300000 }).catch(() => {});
  await page.evaluate(() => { const t = document.getElementById('title-tap-start'); if (t) t.click(); }).catch(() => {});
  await page.waitForSelector('#btn-title-continue', { state: 'visible', timeout: 60000 });
  await page.evaluate(() => document.getElementById('btn-title-continue').click());
  await waitIslandControllable();
  await closeLoginBonusIfOpen();
  const backfill = await page.evaluate(() => ({
    unlocked: window.isSailingUnlocked(),
    visited1: window.isSailPortVisited(1),
    blocked2: window.isSailDiscoveryBlocked(2),
    blocked99: window.isSailDiscoveryBlocked(99),
  }));
  record('backfill', backfill.unlocked && backfill.visited1 && backfill.blocked2 && backfill.blocked99,
    `解放=${backfill.unlocked} ステージ1発見済み=${backfill.visited1} ステージ2ブロック=${backfill.blocked2} オアシスブロック=${backfill.blocked99}`);

  /* ===== 3. ステージ選択: 発見ゲートの表示とブロック ===== */
  await openStageSelectViaPort();
  const sailBtnVisible = await page.evaluate(() => {
    const b = document.getElementById('btn-sail-depart');
    return !!b && b.style.display !== 'none';
  });
  record('sail-button', sailBtnVisible, '「船で出航する」ボタンがステージ選択に出る');
  await page.screenshot({ path: path.join(OUT, 'stage-select.png') });

  await selectStageByNo(2);
  const blockedLabel = await page.evaluate(() => document.getElementById('btn-depart').textContent.trim());
  const staminaBeforeBlock = await page.evaluate(() => stamina);
  await page.evaluate(() => document.getElementById('btn-depart').click());
  await sleep(800);
  const afterBlock = await page.evaluate(() => ({
    selectOpen: (() => { const el = document.getElementById('stage-select-screen'); return !!el && getComputedStyle(el).display !== 'none'; })(),
    stamina,
  }));
  record('discovery-gate', blockedLabel.includes('船で探しに行こう') && afterBlock.selectOpen && afterBlock.stamina === staminaBeforeBlock,
    `未発見の出発ボタン文言=「${blockedLabel}」 / 押しても選択画面のまま=${afterBlock.selectOpen} / 胃袋不変=${afterBlock.stamina === staminaBeforeBlock}`);

  await selectStageByNo(1);
  const ftLabel = await page.evaluate(() => document.getElementById('btn-depart').textContent.trim());
  record('fasttravel-label', !ftLabel.includes('船で探しに行こう'), `発見済みステージ1の出発ボタン文言=「${ftLabel}」`);

  /* ===== 4. 出航 → 航行 → ステージ1上陸 ===== */
  await page.evaluate(() => document.getElementById('btn-sail-depart').click());
  await sleep(1200);
  const sailingOn = await page.evaluate(() => ({
    active: window.isSailingActive ? window.isSailingActive() : false,
    hud: (() => { const h = document.getElementById('sailing-hud'); return !!h && h.style.display !== 'none'; })(),
  }));
  record('depart', sailingOn.active && sailingOn.hud, `航行開始=${sailingOn.active} 航行HUD=${sailingOn.hud}`);
  await page.screenshot({ path: path.join(OUT, 'sailing-start.png') });

  // 描画負荷: draw calls と FPS (swiftshader なので FPS は参考値)。
  // 島シーンは EffectComposer で描くため info.render.calls は最終パスの値に
  // なってしまう。autoReset を止めて1秒分を積算し、フレームあたりに直す。
  const perf = await page.evaluate(async () => {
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
    // 海グループの追加オブジェクト数 (追加の描画負荷の目安)
    let seaObjects = 0;
    islandScene.traverse((o) => { if (o.name === 'sailSea') o.traverse(() => { seaObjects++; }); });
    return { callsPerFrame, fps: Math.round(frames / 2), seaObjects };
  });
  record('perf', perf.callsPerFrame > 0, `航行中 draw calls/フレーム≈${perf.callsPerFrame} / 海の追加オブジェクト=${perf.seaObjects} / FPS(swiftshader参考)=${perf.fps}`);

  // キーボード操船でステージ1の接岸点へ向かう。
  // ヘッドレス環境は描画が極端に遅く (数FPS)、全行程だと制限時間に収まらないため、
  // 島の手前まで船を寄せてから操船する (操船・確認・上陸・入場は実操作で通す)。
  const DOCK1 = { x: -69.47, z: -50.37 }; // SAIL_PORTS ステージ1: 中心(-80,-58) から拠点寄り landRadius+2.5
  await page.evaluate((d) => {
    const boat = islandPort.userData.boat;
    boat.position.set(d.x + 0.8097 * 20, boat.position.y, d.z + 0.5868 * 20);
  }, DOCK1);
  await sleep(500);
  const held = new Set();
  const setKeys = async (want) => {
    for (const k of [...held]) if (!want.includes(k)) { await page.keyboard.up(k); held.delete(k); }
    for (const k of want) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
  };
  // 画面基準 (カメラ相対) の8方向: phi = camYaw - 目標方位 に対する入力方向
  const COMBOS = [
    { keys: ['w'], phi: 0 }, { keys: ['s'], phi: Math.PI },
    { keys: ['a'], phi: -Math.PI / 2 }, { keys: ['d'], phi: Math.PI / 2 },
    { keys: ['w', 'a'], phi: -Math.PI * 0.25 }, { keys: ['w', 'd'], phi: Math.PI * 0.25 },
    { keys: ['s', 'a'], phi: -Math.PI * 0.75 }, { keys: ['s', 'd'], phi: Math.PI * 0.75 },
  ];
  const norm = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  let landed = false;
  const sailT0 = Date.now();
  for (;;) {
    if (Date.now() - sailT0 > 150000) break;
    const s = await page.evaluate(() => {
      const boat = islandPort.userData.boat;
      const yes = document.getElementById('btn-generic-confirm-yes');
      return {
        x: boat.position.x, z: boat.position.z, camYaw: typeof sailCamYaw !== 'undefined' ? sailCamYaw : 0,
        prompt: !!yes && yes.getClientRects().length > 0,
        inStage: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display === 'none'; })(),
      };
    });
    if (s.inStage) { landed = true; break; }
    if (s.prompt) {
      await setKeys([]);
      await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click());
      await sleep(1500);
      continue;
    }
    const dx = DOCK1.x - s.x, dz = DOCK1.z - s.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 3) { await setKeys([]); await sleep(600); continue; }
    const want = Math.atan2(dx, dz);
    let best = COMBOS[0], bestDiff = 1e9;
    const phi = norm(s.camYaw - want);
    for (const c of COMBOS) { const d = Math.abs(norm(c.phi - phi)); if (d < bestDiff) { bestDiff = d; best = c; } }
    await setKeys(best.keys);
    await sleep(250);
  }
  await setKeys([]);
  record('landing', landed, landed ? '航行してステージ1に上陸し、ステージに入った' : '制限時間内に上陸できなかった');
  await page.screenshot({ path: path.join(OUT, 'after-landing.png') });
  const saveCheck = await page.evaluate(() => {
    const raw = localStorage.getItem(Object.keys(localStorage).find(k => k.includes('kuutabi') || k.includes('save')) || '');
    return { visited: window.isSailPortVisited(1), rawHas: raw ? raw.includes('"visitedPorts"') : false };
  });
  record('discovery-save', saveCheck.visited && saveCheck.rawHas, `発見が保存された=${saveCheck.visited} セーブに visitedPorts がある=${saveCheck.rawHas}`);

  /* ===== 5. リロード (=帰還相当) → ファストトラベルで即出発 ===== */
  await page.reload({ waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#title-tap-start', { state: 'visible', timeout: 300000 }).catch(() => {});
  await page.evaluate(() => { const t = document.getElementById('title-tap-start'); if (t) t.click(); }).catch(() => {});
  await page.waitForSelector('#btn-title-continue', { state: 'visible', timeout: 60000 });
  await page.evaluate(() => document.getElementById('btn-title-continue').click());
  await waitIslandControllable();
  await closeLoginBonusIfOpen();
  await openStageSelectViaPort();
  await selectStageByNo(1);
  await page.evaluate(() => document.getElementById('btn-depart').click());
  let ftEntered = false;
  const ftT0 = Date.now();
  for (;;) {
    if (Date.now() - ftT0 > 60000) break;
    const inStage = await page.evaluate(() => {
      const o = document.getElementById('island-overlay');
      const ss = document.getElementById('stage-select-screen');
      return !!o && o.style.display === 'none' && !!ss && getComputedStyle(ss).display === 'none';
    });
    if (inStage) { ftEntered = true; break; }
    await sleep(700);
  }
  record('fasttravel', ftEntered, '発見後はメニューから即出発してステージに入れる');
  await page.screenshot({ path: path.join(OUT, 'fasttravel.png') });
} catch (e) {
  record('fatal', false, String(e && e.message || e).slice(0, 300));
  try { await page.screenshot({ path: path.join(OUT, 'fatal.png') }); } catch {}
}

const okCount = results.filter(r => r.ok).length;
console.log(`\n結果: ${okCount}/${results.length} OK`);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
await browser.close();
server.close();
process.exit(results.every(r => r.ok) ? 0 : 1);
