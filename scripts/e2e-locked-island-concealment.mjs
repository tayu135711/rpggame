// 未解放の島の目隠し (2026/12/09 実機指摘) の実ブラウザ確認
//   - 未解放の島 (ステージ6 魚介のしま): 看板が「？？？」で、テーマ飾りが見えず霧が漂う
//   - 解放後: 看板に島名が出て、飾りが見え、霧が消える
// 使い方: npm run build のあと node scripts/e2e-locked-island-concealment.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'locked-island-concealment');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8996;
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`,
  `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`,
].filter(Boolean);
const CHROME = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!CHROME) throw new Error('Chromium が見つからない: ' + CHROME_CANDIDATES.join(', '));
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

let browser = null;
try {
  {
    const probe = () => new Promise((resolve) => {
      const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
      req.on('error', () => resolve(false));
      req.setTimeout(3000, () => { req.destroy(); resolve(false); });
    });
    const t0 = Date.now();
    for (;;) {
      if (await probe()) break;
      if (Date.now() - t0 > 60000) throw new Error('配信サーバーが起動しない');
      await sleep(500);
    }
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1', '--js-flags=--max-old-space-size=256', '--disable-extensions', '--mute-audio'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 600 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  page.on('crash', () => console.log('[crash] renderer crashed'));
  await page.addInitScript(() => {
    const orig = window.requestAnimationFrame.bind(window);
    let last = 0;
    window.requestAnimationFrame = (cb) => orig((t) => { if (t - last >= 100) { last = t; cb(t); } else { window.requestAnimationFrame(cb); } });
  });
  let browserDead = false;
  const ev = (fn, arg) => Promise.race([
    page.evaluate(fn, arg).catch((e) => {
      if (String(e).includes('has been closed')) browserDead = true;
      console.log('[eval-error] ' + String(e).slice(0, 200)); return null;
    }),
    sleep(15000).then(() => null),
  ]);
  const waitEv = async (desc, fn, timeoutMs = 90000) => {
    const t0 = Date.now();
    for (;;) {
      if (await ev(fn)) return true;
      if (browserDead) throw new Error('ブラウザが終了した: ' + desc);
      if (Date.now() - t0 > timeoutMs) throw new Error('タイムアウト: ' + desc);
      await sleep(1200);
    }
  };
  const drainDialogues = async (timeoutMs = 30000) => {
    const t0 = Date.now();
    let quiet = null;
    while (Date.now() - t0 < timeoutMs) {
      const open = await ev(() => typeof dialogueOpen !== 'undefined' && dialogueOpen);
      if (open) {
        quiet = null;
        await ev(() => {
          if (window.dialogueChoiceOpen) {
            const b = document.querySelector('#dialogue-choice-options button[data-idx="0"]');
            if (b) { b.click(); return; }
          }
          if (typeof advanceDialogue === 'function') advanceDialogue();
        });
        await sleep(150);
      } else {
        if (quiet === null) quiet = Date.now();
        if (Date.now() - quiet >= 1000) return;
        await sleep(150);
      }
    }
  };

  console.log('[goto] start');
  await page.goto(BASE, { waitUntil: 'commit', timeout: 120000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
  await waitEv('ゲーム読み込み', () => typeof STAGES !== 'undefined' && typeof startSailing === 'function');
  await ev(() => document.getElementById('btn-title-new')?.click());
  await waitEv('見た目選択', () => {
    const m = document.getElementById('appearance-modal');
    return !!m && m.classList.contains('show');
  });
  await ev(() => document.getElementById('btn-appearance-start')?.click());
  await waitEv('漂着カットシーン終了', () => typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying === false && typeof islandPlayer !== 'undefined' && !!islandPlayer, 120000);
  await drainDialogues(30000);

  // フィクスチャ: ステージ3が境目 (1・2クリア済み、3解放済み、4以降は未解放)
  await ev(() => {
    STAGES.forEach((s) => { s.unlocked = s.no <= 3; });
    openedChestIds.add('stage-cleared:1');
    openedChestIds.add('stage-cleared:2');
    storyFlags.metTakeo = true;
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.drawnFirstAlly = true;
    if (typeof saveGame === 'function') saveGame(false);
  });
  await ev(() => startSailing(0));
  await waitEv('航行開始', () => typeof sailingActive !== 'undefined' && sailingActive === true);

  const placeBoatNearStage6 = async () => {
    await ev(() => {
      const port = SAIL_PORTS.find((p) => p.stageNo === 6);
      const area = SAIL_AREAS.find((a) => a.id === port.areaId);
      const dx = area.cx - port.x, dz = area.cz - port.z;
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len, uz = dz / len;
      const boat = sailBoat();
      boat.position.set(port.x + ux * (port.landRadius + 24), 0, port.z + uz * (port.landRadius + 24));
      sailHeading = Math.atan2(-ux, -uz);
      sailCamYaw = sailHeading;
      sailSpeed = 0;
      if (typeof sailSnapCameraToFrame === 'function') sailSnapCameraToFrame();
    });
    await sleep(2500);
    // 上陸確認が出ていたら閉じる (画面の邪魔をしないため)
    await ev(() => {
      const no = document.getElementById('btn-generic-confirm-no');
      const modal = document.getElementById('generic-confirm-modal');
      if (no && modal && modal.classList.contains('show')) no.click();
    });
    await sleep(600);
  };
  const concealState = (stageNo) => ev((no) => {
    const e = sailIslandVisuals.find((v) => v.stageNo === no);
    if (!e) return null;
    return {
      concealed: e.concealed,
      decoVisible: e.deco ? e.deco.visible : null,
      fogVisible: e.fog ? e.fog.visible : null,
      hasSign: !!e.sign,
      landable: sailIsPortLandable(no),
    };
  }, stageNo);

  await placeBoatNearStage6();
  const locked6 = await concealState(6);
  const open3 = await concealState(3);
  console.log('[locked6] ' + JSON.stringify(locked6) + ' [open3] ' + JSON.stringify(open3));
  check('未解放の島は目隠し状態になる', !!locked6 && locked6.concealed === true && locked6.landable === false, JSON.stringify(locked6));
  check('未解放の島のテーマ飾りが見えない', !!locked6 && locked6.decoVisible === false);
  check('未解放の島に霧が漂う', !!locked6 && locked6.fogVisible === true);
  check('解放済みの島は目隠しされない', !!open3 && open3.concealed === false && open3.decoVisible === true, JSON.stringify(open3));
  await page.screenshot({ path: path.join(OUT, 'locked-stage6.png') });
  console.log('[shot] locked-stage6.png');

  // 解放後: 島名と外観が戻る
  await ev(() => {
    const st = STAGES.find((s) => s.no === 6);
    if (st) st.unlocked = true;
    if (typeof sailOnStageUnlocked === 'function') sailOnStageUnlocked();
  });
  await sleep(800);
  const unlocked6 = await concealState(6);
  console.log('[unlocked6] ' + JSON.stringify(unlocked6));
  check('解放後は目隠しが外れる', !!unlocked6 && unlocked6.concealed === false && unlocked6.landable === true, JSON.stringify(unlocked6));
  check('解放後はテーマ飾りが見える', !!unlocked6 && unlocked6.decoVisible === true);
  check('解放後は霧が消える', !!unlocked6 && unlocked6.fogVisible === false);
  await page.screenshot({ path: path.join(OUT, 'unlocked-stage6.png') });
  console.log('[shot] unlocked-stage6.png');
} catch (e) {
  failed++;
  console.log('[FAIL] 実行エラー: ' + String(e && e.message || e).slice(0, 300));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
console.log(`\n結果: ${passed} passed, ${failed} failed`);
console.log('スクリーンショット: ' + OUT);
process.exit(failed ? 1 : 0);
