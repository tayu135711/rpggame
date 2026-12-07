#!/usr/bin/env node
/* =========================================================
   船の旗カスタマイズ (図鑑登録済みキャラを旗に出す) の確認 (2026/12/06 追加)
   - カスタマイズ画面に旗の項目が出て、候補は図鑑登録済みキャラだけ
   - キャラを選ぶと港の船と航行中の船の旗に絵柄が出る
   - セーブして読み直しても旗のキャラが残る / 素の旗に戻せる
   - 描画コールが増えないこと (旗はテクスチャ差し替えのみ)
   実ブラウザ (playwright-core + swiftshader) で通し確認し、
   スクリーンショットを e2e-report/ship-flag/ に残す。
   使い方: npm run build && node scripts/e2e-ship-flag-check.mjs
   npm test には含めない (他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'ship-flag');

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
async function safeEval(fn, arg) {
  for (let i = 0; i < 20; i++) {
    try { return await page.evaluate(fn, arg); }
    catch (e) {
      if (!String(e).includes('Execution context was destroyed') && !String(e).includes('navigation')) throw e;
      await page.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => {});
      await sleep(1000);
    }
  }
  return page.evaluate(fn, arg);
}
const results = [];
function record(id, ok, detail) {
  results.push({ id, ok, detail });
  console.log(`${ok ? '  [OK]  ' : '  [NG]  '} ${id}: ${detail}`);
}

const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
// swiftshader の負荷を抑えるため本編は小さめの横画面で回し、最後にスマホ横持ちへ切り替える
const context = await browser.newContext({ viewport: { width: 1024, height: 600 }, hasTouch: true });
const page = await context.newPage();
page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));

async function clickTitleTapStart() {
  await safeEval(() => {
    const t = document.getElementById('title-tap-start');
    if (t && t.getClientRects().length) t.click();
  });
}

async function waitIslandControllable(timeoutMs = 900000) {
  const t0 = Date.now();
  let lastLog = 0;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await safeEval(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      choice: !!document.querySelector('.quiz-option-btn')?.getClientRects().length,
      confirm: window.confirmDialogOpen === true,
      appearance: !!document.getElementById('appearance-modal')?.classList.contains('show'),
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      title: typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : false,
      tapStart: (() => { const t = document.getElementById('title-tap-start'); return !!t && t.getClientRects().length > 0; })(),
      notice: (() => { const m = document.getElementById('daily-notice-modal'); return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none'); })(),
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (Date.now() - lastLog > 30000) {
      lastLog = Date.now();
      console.log('  [waitIsland]', JSON.stringify(s));
    }
    if (s.appearance) {
      await safeEval(() => document.getElementById('btn-appearance-start')?.click());
      await sleep(600);
      continue;
    }
    if (s.notice) {
      await safeEval(() => { const b = document.getElementById('btn-daily-notice-ok') || document.getElementById('btn-daily-notice-close'); if (b) b.click(); });
      await sleep(500);
      continue;
    }
    if (s.title) {
      if (s.tapStart) await clickTitleTapStart();
      await safeEval(() => {
        const b = document.getElementById('btn-title-continue');
        if (b && !b.disabled && b.getClientRects().length) b.click();
      });
      await sleep(600);
      continue;
    }
    if (s.choice) {
      await safeEval(() => document.querySelector('.quiz-option-btn')?.click());
      await sleep(250);
      continue;
    }
    if (s.confirm) {
      await safeEval(() => { const b = document.getElementById('btn-generic-confirm-no'); if (b) b.click(); });
      await sleep(250);
      continue;
    }
    if (s.dlg) {
      await safeEval(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(120);
      continue;
    }
    if (!s.cut && !s.title && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(800);
}

async function closeLoginBonusIfOpen() {
  const visible = await safeEval(() => {
    const m = document.getElementById('login-bonus-modal');
    return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
  });
  if (visible) {
    await safeEval(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
    await sleep(500);
  }
  return visible;
}

async function dismissDialogues(timeoutMs = 90000) {
  const t0 = Date.now();
  for (;;) {
    const s = await safeEval(() => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      choice: !!document.querySelector('.quiz-option-btn')?.getClientRects().length,
      confirm: window.confirmDialogOpen === true,
    }));
    if (!s.dlg && !s.choice && !s.confirm) return;
    if (Date.now() - t0 > timeoutMs) throw new Error('会話が閉じない');
    if (s.choice) {
      await safeEval(() => document.querySelector('.quiz-option-btn')?.click());
    } else if (s.dlg) {
      await safeEval(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    } else if (s.confirm) {
      await safeEval(() => { const b = document.getElementById('btn-generic-confirm-no'); if (b) b.click(); });
    }
    await sleep(250);
  }
}

async function flagState() {
  return safeEval(() => {
    const boat = islandPort.userData.boat;
    const flag = boat.userData.boatParts.flag;
    return {
      char: window.getShipFlagChar ? window.getShipFlagChar() : null,
      hasMap: !!(flag.material && flag.material.map),
      color: flag.material && flag.material.color ? flag.material.color.getHex() : null,
      scale: flag.scale.x,
      growth: boat.userData.growthLevel,
      calls: islandRenderer.info.render.calls,
      sailing: window.isSailingActive ? window.isSailingActive() : false,
    };
  });
}

try {
  /* ===== 1. 新規開始 → ステージ1クリア済み＋図鑑登録2種を仕込んでリロード ===== */
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 300000 });
  const waitFor = async (fn, timeoutMs, label) => {
    const t0 = Date.now();
    for (;;) {
      const v = await safeEval(fn);
      if (v) return v;
      if (Date.now() - t0 > timeoutMs) throw new Error(`${label} が時間内に現れない`);
      await sleep(600);
    }
  };
  await waitFor(() => {
    const t = document.getElementById('title-tap-start');
    if (t && t.getClientRects().length) t.click();
    const b = document.getElementById('btn-title-new');
    return !!b && b.getClientRects().length > 0;
  }, 300000, 'タイトルの新規ボタン');
  await waitFor(() => typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded(), 900000, '全スクリプト読み込み');
  await safeEval(() => document.getElementById('btn-title-new').click());
  {
    const t0 = Date.now();
    let lastClick = Date.now();
    for (;;) {
      const st = await safeEval(() => ({
        confirm: window.confirmDialogOpen === true,
        appearance: !!document.getElementById('appearance-modal')?.classList.contains('show'),
        title: typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : false,
      }));
      if (st.appearance) break;
      if (Date.now() - t0 > 900000) throw new Error('見た目選択モーダル が時間内に現れない');
      if (st.confirm) {
        await safeEval(() => document.getElementById('btn-generic-confirm-yes')?.click());
        lastClick = Date.now();
      } else if (st.title && Date.now() - lastClick > 60000) {
        await safeEval(() => document.getElementById('btn-title-new').click());
        lastClick = Date.now();
      }
      await sleep(800);
    }
  }
  await safeEval(() => document.getElementById('btn-appearance-start').click());
  await sleep(1000);
  await waitIslandControllable();
  // 仕込みに使うグローバルがそろうまで待つ (遅延読み込みや再読込との競合対策)
  await waitFor(() => typeof openedChestIds !== 'undefined' && typeof storyFlags !== 'undefined'
    && typeof caughtMonsters !== 'undefined' && typeof saveGame === 'function', 300000, '仕込み用グローバル');
  await safeEval(() => {
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.sailingIntroSeen = true;
    caughtMonsters.add('いちごタルト姫');
    caughtMonsters.add('チョコドロップ');
    discoveredMonsters.add('いちごタルト姫');
    discoveredMonsters.add('チョコドロップ');
    if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
      const t = ENEMY_TYPES.find(x => x && x.name);
      const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (m) party.push(m);
    }
    saveGame(false);
  });
  await sleep(600);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 300000 });
  await waitFor(() => {
    const t = document.getElementById('title-tap-start');
    if (t && t.getClientRects().length) t.click();
    const b = document.getElementById('btn-title-continue');
    return !!b && b.getClientRects().length > 0 && !b.disabled;
  }, 600000, 'タイトルのつづきボタン');
  await waitFor(() => typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded(), 900000, '全スクリプト読み込み(再読込後)');
  {
    const t0 = Date.now();
    let lastClick = 0;
    for (;;) {
      const title = await safeEval(() => (typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : true));
      if (!title) break;
      if (Date.now() - t0 > 900000) throw new Error('つづきからでタイトルが閉じない');
      if (Date.now() - lastClick > 60000) {
        await clickTitleTapStart();
        await safeEval(() => document.getElementById('btn-title-continue')?.click());
        lastClick = Date.now();
      }
      await sleep(800);
    }
  }
  await waitIslandControllable();
  await closeLoginBonusIfOpen();

  /* ===== 2. カスタマイズ画面: 旗の項目と候補 ===== */
  const before = await flagState();
  record('flag-initial', before.char === null && before.hasMap === false && before.color === 0xc8362a,
    `初期は素の旗 (char=${before.char} map=${before.hasMap} color=${(before.color || 0).toString(16)})`);
  await safeEval(() => window.openShipPartsUI());
  await sleep(1500);
  const ui = await safeEval(() => {
    const list = document.getElementById('ship-parts-list');
    const flagBtns = Array.from(list.querySelectorAll('button[data-action="flag"]')).map(b => b.getAttribute('data-key'));
    const cells = Array.from(list.querySelectorAll('.ship-flag-cell .ship-flag-name')).map(e => e.textContent);
    const modal = document.getElementById('ship-parts-modal');
    return {
      flagBtns, cells,
      hasFlagTitle: list.textContent.includes('旗'),
      modalOpen: !!modal && (modal.classList.contains('show') || getComputedStyle(modal).display !== 'none'),
      candidates: window.getShipFlagCandidates().map(c => c.name),
      uncaughtRejected: window.setShipFlagChar('大福おばけ') === false,
    };
  });
  record('flag-ui-candidates',
    ui.modalOpen && ui.hasFlagTitle && ui.candidates.join(',') === 'チョコドロップ,いちごタルト姫'
      && ui.cells.join(',') === 'チョコドロップ,いちごタルト姫' && ui.uncaughtRejected,
    `候補=${ui.candidates.join('/')} セル=${ui.cells.join('/')} 未登録拒否=${ui.uncaughtRejected}`);
  await page.screenshot({ path: path.join(OUT, '01-customize-ui.png'), timeout: 120000 });

  /* ===== 3. 旗にキャラを設定 → 港の船に反映 ===== */
  await safeEval(() => {
    const b = document.querySelector('button[data-action="flag"][data-key="いちごタルト姫"]');
    if (b) b.click();
  });
  await sleep(1200);
  const afterSet = await flagState();
  record('flag-set-port',
    afterSet.char === 'いちごタルト姫' && afterSet.hasMap === true && Math.abs(afterSet.scale - 2.85) < 0.01,
    `char=${afterSet.char} map=${afterSet.hasMap} scale=${afterSet.scale.toFixed(2)}`);
  record('flag-draw-calls', Math.abs(afterSet.calls - before.calls) <= 2,
    `描画コール 変更前=${before.calls} 変更後=${afterSet.calls} (旗はテクスチャ差し替えのみ)`);
  await safeEval(() => window.closeShipPartsUI());
  await sleep(800);
  // 主人公を港の船の近くへ寄せて船を写す
  await safeEval(() => {
    const boat = islandPort.userData.boat;
    const wp = new THREE.Vector3();
    boat.getWorldPosition(wp);
    islandPlayer.position.set(wp.x + 2.2, islandPlayer.position.y, wp.z + 3.2);
  });
  await sleep(2500);
  await page.screenshot({ path: path.join(OUT, '02-port-flag.png'), timeout: 120000 });
  // スマホ横持ちでも港の船の旗を確認 (2026/12/07 旗拡大)
  await page.setViewportSize({ width: 844, height: 390 });
  await sleep(2000);
  await page.screenshot({ path: path.join(OUT, '02b-port-phone.png'), timeout: 120000 });
  await page.setViewportSize({ width: 1024, height: 600 });
  await sleep(1000);

  /* ===== 4. 出航 → 航行中の船にも旗が出る ===== */
  await safeEval(() => { if (typeof window.openStageSelect === 'function') window.openStageSelect(); });
  await sleep(2000);
  let departed = false;
  for (let attempt = 0; attempt < 3 && !departed; attempt++) {
    await safeEval(() => document.getElementById('btn-sail-depart').click());
    const t0 = Date.now();
    while (Date.now() - t0 < 45000) {
      const st = await flagState();
      if (st.sailing) { departed = true; break; }
      await sleep(500);
    }
    if (!departed) {
      await dismissDialogues().catch(() => {});
      await safeEval(() => { if (typeof window.openStageSelect === 'function') window.openStageSelect(); });
      await sleep(1000);
    }
  }
  if (!departed) throw new Error('出航できなかった');
  await dismissDialogues();
  await safeEval(() => {
    const boat = islandPort.userData.boat;
    boat.position.set(-30, boat.position.y, -38);
    sailHeading = Math.PI;
    sailCamYaw = sailHeading;
    sailSpeed = 0; sailTurnVel = 0;
    sailSnapCameraToFrame();
  });
  await page.keyboard.down('w');
  await sleep(6000);
  const sailing = await flagState();
  record('flag-sailing', sailing.sailing && sailing.char === 'いちごタルト姫' && sailing.hasMap === true,
    `航行中=${sailing.sailing} char=${sailing.char} map=${sailing.hasMap}`);
  await page.screenshot({ path: path.join(OUT, '03-sailing-flag.png'), timeout: 120000 });
  await page.keyboard.up('w');

  /* ===== 4b. 旗拡大後の前方視界 (PC・スマホ横持ち) ===== */
  async function flagScreenBox() {
    return safeEval(() => {
      const boat = islandPort.userData.boat;
      const flag = boat.userData.boatParts.flag;
      flag.updateWorldMatrix(true, false);
      const bb = flag.geometry.boundingBox || (flag.geometry.computeBoundingBox(), flag.geometry.boundingBox);
      const corners = [
        new THREE.Vector3(bb.min.x, bb.min.y, 0), new THREE.Vector3(bb.max.x, bb.min.y, 0),
        new THREE.Vector3(bb.min.x, bb.max.y, 0), new THREE.Vector3(bb.max.x, bb.max.y, 0),
      ].map(v => v.applyMatrix4(flag.matrixWorld).project(islandCamera));
      const xs = corners.map(c => (c.x + 1) / 2 * 100);
      const ys = corners.map(c => (1 - c.y) / 2 * 100);
      const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
      // 前方ゾーン (x 25-75%, y 8-62%) のうち旗が占める割合
      const ox = Math.max(0, Math.min(box.x1, 75) - Math.max(box.x0, 25));
      const oy = Math.max(0, Math.min(box.y1, 62) - Math.max(box.y0, 8));
      box.forwardPct = (ox * oy) / (50 * 54) * 100;
      box.coversCenter = box.x0 < 50 && box.x1 > 50 && box.y0 < 35 && box.y1 > 35;
      return box;
    });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await sleep(1500);
  await safeEval(() => sailSnapCameraToFrame());
  await sleep(1200);
  const pcBox = await flagScreenBox();
  record('flag-forward-pc', pcBox.forwardPct < 25,
    `PC1280x720 旗 x=${pcBox.x0.toFixed(1)}-${pcBox.x1.toFixed(1)}% y=${pcBox.y0.toFixed(1)}-${pcBox.y1.toFixed(1)}% 前方ゾーン占有=${pcBox.forwardPct.toFixed(1)}%`);
  await page.screenshot({ path: path.join(OUT, '03c-sailing-pc.png'), timeout: 120000 });
  await page.setViewportSize({ width: 844, height: 390 });
  await sleep(1500);
  await safeEval(() => sailSnapCameraToFrame());
  await sleep(1200);
  const phoneBox = await flagScreenBox();
  record('flag-forward-phone', phoneBox.forwardPct < 25,
    `スマホ844x390 旗 x=${phoneBox.x0.toFixed(1)}-${phoneBox.x1.toFixed(1)}% y=${phoneBox.y0.toFixed(1)}-${phoneBox.y1.toFixed(1)}% 前方ゾーン占有=${phoneBox.forwardPct.toFixed(1)}%`);
  await page.screenshot({ path: path.join(OUT, '03b-sailing-phone.png'), timeout: 120000 });
  await page.setViewportSize({ width: 1024, height: 600 });
  await sleep(1000);

  /* ===== 5. セーブ → 読み直しで旗が残る / 素の旗に戻せる ===== */
  await safeEval(() => saveGame(false));
  await sleep(600);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 300000 });
  await waitFor(() => {
    const t = document.getElementById('title-tap-start');
    if (t && t.getClientRects().length) t.click();
    const b = document.getElementById('btn-title-continue');
    return !!b && b.getClientRects().length > 0 && !b.disabled;
  }, 600000, 'タイトルのつづきボタン(2回目)');
  await waitFor(() => typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded(), 900000, '全スクリプト読み込み(2回目)');
  {
    const t0 = Date.now();
    let lastClick = 0;
    for (;;) {
      const title = await safeEval(() => (typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : true));
      if (!title) break;
      if (Date.now() - t0 > 900000) throw new Error('つづきからでタイトルが閉じない(2回目)');
      if (Date.now() - lastClick > 60000) {
        await clickTitleTapStart();
        await safeEval(() => document.getElementById('btn-title-continue')?.click());
        lastClick = Date.now();
      }
      await sleep(800);
    }
  }
  await waitIslandControllable();
  await closeLoginBonusIfOpen();
  const reloaded = await flagState();
  record('flag-save-reload', reloaded.char === 'いちごタルト姫' && reloaded.hasMap === true,
    `読み直し後 char=${reloaded.char} map=${reloaded.hasMap}`);

  await safeEval(() => window.openShipPartsUI());
  await sleep(1200);
  await safeEval(() => {
    const b = document.querySelector('button[data-action="flag"][data-key=""]');
    if (b) b.click();
  });
  await sleep(1000);
  const reverted = await flagState();
  record('flag-revert', reverted.char === null && reverted.hasMap === false && reverted.color === 0xc8362a,
    `素の旗へ char=${reverted.char} map=${reverted.hasMap} color=${(reverted.color || 0).toString(16)}`);
  await safeEval(() => window.closeShipPartsUI());

  /* ===== 6. スマホ横持ちでカスタマイズ画面 ===== */
  await page.setViewportSize({ width: 844, height: 390 });
  await sleep(800);
  await safeEval(() => window.openShipPartsUI());
  await sleep(1500);
  const phone = await safeEval(() => {
    const box = document.getElementById('ship-parts-box');
    const r = box.getBoundingClientRect();
    return { w: r.width, h: r.height, vw: innerWidth, vh: innerHeight, cells: document.querySelectorAll('.ship-flag-cell').length };
  });
  record('flag-ui-phone', phone.w <= phone.vw && phone.h <= phone.vh + 1 && phone.cells === 2,
    `844x390 で box=${Math.round(phone.w)}x${Math.round(phone.h)} 旗セル=${phone.cells}`);
  await page.screenshot({ path: path.join(OUT, '04-customize-phone.png'), timeout: 120000 });
  await safeEval(() => window.closeShipPartsUI());
} catch (e) {
  record('fatal', false, String(e && e.message ? e.message : e).slice(0, 400));
  await page.screenshot({ path: path.join(OUT, '99-fatal.png'), timeout: 60000 }).catch(() => {});
}

const failed = results.filter(r => !r.ok);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results }, null, 2));
console.log(`\n結果: ${results.length - failed.length}/${results.length} OK`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
