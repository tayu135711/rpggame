// いやしのいずみの回復モーションで手の向きを確認する (2026/12/06)
// 実ブラウザでステージ1のいずみまで行き、回復を実行して
// ① モーション中の腕の回転値を採取 ② 正面からのスクリーンショットを撮る。
// 使い方: npm run build のあと node scripts/e2e-spring-hand-check.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'spring-hand');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8971;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let browser = null;
try {
  {
    const http = await import('node:http');
    const t0 = Date.now();
    for (;;) {
      const ok = await new Promise((resolve) => {
        const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode < 500); });
        req.on('error', () => resolve(false));
        req.setTimeout(2000, () => { req.destroy(); resolve(false); });
      });
      if (ok) break;
      if (Date.now() - t0 > 60000) throw new Error('配信サーバーが起動しない');
      await sleep(500);
    }
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
  const ev = (fn, arg) => page.evaluate(fn, arg);

  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 240000 });
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 240000 });
  await ev(() => document.getElementById('btn-title-new').click());
  for (let i = 0; i < 20; i++) {
    const st = await ev(() => ({
      confirm: window.confirmDialogOpen === true,
      appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
    }));
    if (st.appearance) break;
    if (st.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes').click()); break; }
    await sleep(500);
  }
  await page.waitForSelector('#btn-appearance-start', { state: 'visible', timeout: 240000 });
  await ev(() => document.getElementById('btn-appearance-start').click());
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 300000) throw new Error('島で動けるようにならない');
      const s = await ev(() => ({
        cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
        overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      }));
      if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(120); continue; }
      if (!s.cut && s.island && s.overlay) break;
      await sleep(400);
    }
  }
  await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
  console.log('[ok] 島に到着');

  // ステージ1へ
  await ev(() => { closeIslandOverlay(); reloadCurrentStage(1); });
  await sleep(3000);
  // ステージ導入の会話を送り切る
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 180000) throw new Error('ステージ導入会話が終わらない');
      const s = await ev(() => ({
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        choice: typeof dialogueChoiceOpen !== 'undefined' ? dialogueChoiceOpen : false,
      }));
      if (!s.dlg) break;
      if (s.choice) { await ev(() => { const b = document.querySelector('#shrine-quiz-modal .quiz-choice, #shrine-quiz-modal button'); if (b) b.click(); }); await sleep(300); continue; }
      await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(150);
    }
  }
  await sleep(1500);
  const st1 = await ev(() => ({
    stage: typeof currentStageNo === 'number' ? currentStageNo : null,
    hasPlayer: !!window.player,
    spots: (typeof healSpots !== 'undefined' ? healSpots.length : -1),
    isBlocky: !!(window.player && window.player.userData && window.player.userData.isBlockyHero),
  }));
  console.log('[stage]', JSON.stringify(st1));

  // 出現地点の近くにいずみを置き、カメラへ正対させる (遠距離テレポートはカメラ追従と相性が悪い)
  await ev(() => {
    const px = window.player.position.x, pz = window.player.position.z;
    spawnHealSpot(px + 1.6, pz + 1.6);
    window.__spot = healSpots[healSpots.length - 1];
    window.__faceCam = setInterval(() => {
      const c = (typeof camera !== 'undefined' ? camera : window.camera);
      if (!c || !window.player) return;
      const dx = c.position.x - window.player.position.x;
      const dz = c.position.z - window.player.position.z;
      window.player.rotation.y = Math.atan2(dx, dz);
    }, 100);
  });
  // カメラがプレイヤーへ追いつくまで待つ (低FPS環境では数フレームかかる)
  const waitCam = async (label) => {
    const t0 = Date.now();
    for (;;) {
      const v = await ev(() => {
        camera.updateMatrixWorld();
        const p = window.player.position.clone(); p.y += 0.8; p.project(camera);
        return { ndc: [+p.x.toFixed(2), +p.y.toFixed(2)], cam: [camera.position.x, camera.position.y, camera.position.z].map((n) => +n.toFixed(1)), pos: [window.player.position.x, window.player.position.z].map((n) => +n.toFixed(1)) };
      });
      console.log('[vis:' + label + ']', JSON.stringify(v));
      if (Math.abs(v.ndc[0]) < 0.5 && Math.abs(v.ndc[1]) < 0.5) return v;
      if (Date.now() - t0 > 240000) throw new Error('カメラが追いつかない ' + label);
      await sleep(1500);
    }
  };
  await waitCam('rest');
  await page.screenshot({ timeout: 180000, path: path.join(OUT, '01-rest-front.png') });

  // 回復を実行 (実経路: 確認ダイアログ → はい)
  await ev(() => { window.__spot.promptAnswered = false; window.showHealSpotConfirm(window.__spot); });
  await sleep(600);
  await page.screenshot({ timeout: 180000, path: path.join(OUT, '02-confirm.png') });
  await ev(() => document.getElementById('btn-generic-confirm-yes').click());

  // モーション中の回転値サンプリング + 連続撮影
  const samples = [];
  for (let i = 0; i < 6; i++) {
    const s = await ev(() => {
      const u = window.player.userData;
      const rd = (a) => a ? { x: +a.rotation.x.toFixed(3), y: +a.rotation.y.toFixed(3), z: +a.rotation.z.toFixed(3) } : null;
      return { t: performance.now(), armL: rd(u.armL), armR: rd(u.armR), until: u.fieldHealMotionUntil || 0 };
    });
    samples.push(s);
    await page.screenshot({ timeout: 180000, path: path.join(OUT, `03-motion-${String(i).padStart(2, '0')}.png`) });
    await sleep(220);
  }
  fs.writeFileSync(path.join(OUT, 'arm-samples.json'), JSON.stringify(samples, null, 2));
  console.log('[samples]', JSON.stringify(samples.filter((s) => s.until > 0).slice(0, 6)));

  // ピーク姿勢を固定して正面から撮る (モーション式の lift=1 を再現)
  const peak = await ev(() => {
    const u = window.player.userData;
    const base = { lx: u.armL.rotation.x, ly: u.armL.rotation.y, lz: u.armL.rotation.z, rx: u.armR.rotation.x, ry: u.armR.rotation.y, rz: u.armR.rotation.z };
    u.fieldHealMotionUntil = performance.now() + 60000; // 歩行アニメの上書きを止める
    if (u.isBlockyHero) u.blockyMixerPaused = true;
    u.armL.rotation.set(base.lx - 1.15, base.ly, base.lz + 0.28);
    u.armR.rotation.set(base.rx - 1.15, base.ry, base.rz - 0.28);
    // 手のワールド座標と、腕ローカル+z面のワールド向きを記録
    const info = {};
    window.player.updateMatrixWorld(true);
    const grab = (arm, key) => {
      const tip = arm.localToWorld(new THREE.Vector3(0, -1.0, 0));
      const shoulder = arm.getWorldPosition(new THREE.Vector3());
      const q = arm.getWorldQuaternion(new THREE.Quaternion());
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
      info[key] = {
        shoulder: [shoulder.x, shoulder.y, shoulder.z].map((v) => +v.toFixed(2)),
        tip: [tip.x, tip.y, tip.z].map((v) => +v.toFixed(2)),
        localZ: [fwd.x, fwd.y, fwd.z].map((v) => +v.toFixed(2)),
        localY: [up.x, up.y, up.z].map((v) => +v.toFixed(2)),
      };
    };
    grab(u.armL, 'armL'); grab(u.armR, 'armR');
    return info;
  });
  console.log('[peak]', JSON.stringify(peak));
  await waitCam('peak');
  await sleep(700);
  await page.screenshot({ timeout: 180000, path: path.join(OUT, '04-peak-front.png') });

  // 真横からも撮る (カメラ方向に対して90度回す)
  await ev(() => {
    clearInterval(window.__faceCam);
    const c = (typeof camera !== 'undefined' ? camera : window.camera);
    const dx = c.position.x - window.player.position.x;
    const dz = c.position.z - window.player.position.z;
    window.player.rotation.y = Math.atan2(dx, dz) + Math.PI / 2;
  });
  await waitCam('side');
  await sleep(700);
  await page.screenshot({ timeout: 180000, path: path.join(OUT, '05-peak-side.png') });
  // 修正後: 正準姿勢を実コードの関数で固定して撮影
  const face = async (offset) => {
    await ev((offset) => {
      const c = camera;
      const dx = c.position.x - window.player.position.x;
      const dz = c.position.z - window.player.position.z;
      window.player.rotation.y = Math.atan2(dx, dz) + offset;
    }, offset);
    await sleep(600);
  };
  const freezeCanonical = async () => {
    await ev(() => {
      const u = window.player.userData;
      u.fieldHealMotionUntil = performance.now() + 60000;
      if (u.isBlockyHero) u.blockyMixerPaused = true;
      const twist = !u.isBlockyHero && !u.heroForm;
      const apply = (arm) => {
        const side = window.armOutwardSign(arm);
        const q = window.computeSpringHealArmQuaternion(side, twist, 0);
        arm.quaternion.set(q.x, q.y, q.z, q.w);
      };
      apply(u.armL); apply(u.armR);
    });
    await waitCam('canonical');
    await sleep(500);
  };
  await face(0);
  await freezeCanonical();
  await page.screenshot({ timeout: 180000, path: path.join(OUT, '06-after-blocky-front.png') });
  await face(Math.PI / 2);
  await page.screenshot({ timeout: 180000, path: path.join(OUT, '07-after-blocky-side.png') });
  // 手続きモデルへ切り替えて同じ撮影
  await face(0);
  await ev(() => { window.USE_BLOCKY_HERO = false; if (typeof window.refreshPlayerFieldModel === 'function') window.refreshPlayerFieldModel(); });
  await sleep(2500);
  const procInfo = await ev(() => ({ isBlocky: !!window.player.userData.isBlockyHero, armLx: window.player.userData.armL?.position.x, armRx: window.player.userData.armR?.position.x, heroForm: window.player.userData.heroForm || null }));
  console.log('[procedural]', JSON.stringify(procInfo));
  await face(0);
  await waitCam('proc-rest');
  await page.screenshot({ timeout: 180000, path: path.join(OUT, '08-after-proc-rest-front.png') });
  await freezeCanonical();
  await page.screenshot({ timeout: 180000, path: path.join(OUT, '09-after-proc-front.png') });
  await face(Math.PI / 2);
  await page.screenshot({ timeout: 180000, path: path.join(OUT, '10-after-proc-side.png') });
  console.log('[done] screenshots in', OUT);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
