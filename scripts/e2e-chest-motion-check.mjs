// 金の宝箱の開封モーションの目視確認 (2026/12/06)
// 電波人間の動画をお手本にしたモーションを、実ブラウザ (headless Chromium) で確認する:
//   ① 蓋が開く → ② お宝が宝箱の中からせり上がる → ③ 主人公がジャンプして喜ぶ
//   → ④ お宝が宝箱の上に浮かび「○○を手に入れた！」が出る → ⑤ タップで早送り
// スマホ横持ち (844x390) で段階ごとのスクリーンショットを撮り、PC横画面 (1280x720) でも確認する。
// 計測はページ内サンプラー（50ms間隔・直接参照）で行う。ヘッドレス描画が遅い環境でも
// 状態の推移を取りこぼさないため、描画負荷はグラフィック設定の軽量側に寄せる
// （モーション自体の検証が目的。実機の見え方は別途未確認）。
// 使い方: npm run build のあと node scripts/e2e-chest-motion-check.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'chest-motion');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8977;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-c', `
import http.server, functools, sys
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=sys.argv[1])
http.server.ThreadingHTTPServer(('127.0.0.1', ${PORT}), handler).serve_forever()
`, path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const logPath = path.join(OUT, 'check-progress.log');
fs.writeFileSync(logPath, '');
async function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  try { fs.appendFileSync(logPath, line + '\n'); } catch {}
}
let passed = 0, failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' — ' + detail : ''}`); }
}
function waitServer() {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      const req = http.get(`http://127.0.0.1:${PORT}/`, (res) => { res.resume(); resolve(); });
      req.on('error', () => { if (Date.now() - t0 > 30000) reject(new Error('server timeout')); else setTimeout(tick, 300); });
    };
    tick();
  });
}

let browser;
try {
  await waitServer();
  browser = await chromium.launch({ executablePath: CHROME, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  // 外部フォントの取得待ちで起動が止まらないよう遮断する (見た目の検証には影響しない範囲)
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
  await page.route('https://fonts.gstatic.com/**', (r) => r.abort());
  page.on('pageerror', (e) => log('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') log('console.error: ' + m.text().slice(0, 300)); });
  page.on('requestfailed', (r) => log('requestfailed: ' + r.url().slice(0, 160) + ' ' + (r.failure()?.errorText || '')));
  const ev = (fn, arg) => page.evaluate(fn, arg);

  async function drainDialogues(timeoutMs) {
    const t0 = Date.now();
    let stable = 0;
    while (Date.now() - t0 < timeoutMs) {
      const state = await ev(() => {
        // 2026/12/07 変更: 会話選択肢は会話ボックス内(#dialogue-choice-options)に出る
        if (typeof dialogueChoiceOpen !== 'undefined' && dialogueChoiceOpen) {
          const opt = document.querySelector('#dialogue-choice-options button');
          if (opt) { opt.click(); return 'choice-opt'; }
          return 'choice-wait';
        }
        const quiz = document.getElementById('shrine-quiz-modal');
        const quizOpen = !!quiz && getComputedStyle(quiz).display !== 'none';
        if (quizOpen) {
          const next = document.getElementById('btn-shrine-quiz-next');
          if (next && next.style.display !== 'none') { next.click(); return 'quiz-next'; }
          const opt = document.querySelector('#shrine-quiz-options button');
          if (opt) { opt.click(); return 'quiz-opt'; }
          return 'quiz-wait';
        }
        if (typeof dialogueOpen !== 'undefined' && dialogueOpen) {
          if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
          return 'dialogue';
        }
        return 'clear';
      }).catch(() => 'error');
      if (state === 'clear') { stable++; if (stable >= 3) return true; }
      else stable = 0;
      await sleep(600);
    }
    return false;
  }

  // 起動: タイトル → はじめから → 見た目選択 → 島（e2e-chest-clear-check と同じ手順）
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 600000 });
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 600000 });
  // Service Worker の更新リロードと競合しないよう、少し待ってからストレージを消す
  await sleep(4000);
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 600000 });
  for (let i = 0; i < 10; i++) {
    try { await ev(() => { localStorage.clear(); sessionStorage.clear(); }); break; }
    catch (e) { await sleep(2000); await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 180000 }).catch(() => {}); }
  }
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 600000 });
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 600000 });
  await log('タイトル到達');
  await ev(() => document.getElementById('btn-title-new').click());
  for (let i = 0; i < 160; i++) {
    const st = await ev(() => ({
      confirm: window.confirmDialogOpen === true,
      appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
    })).catch(() => ({}));
    if (st.appearance) break;
    if (st.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes').click()); break; }
    await sleep(500);
  }
  await page.waitForSelector('#btn-appearance-start', { state: 'visible', timeout: 180000 });
  await ev(() => document.getElementById('btn-appearance-start').click());
  {
    const t0 = Date.now();
    let lastLog = 0;
    for (;;) {
      if (Date.now() - t0 > 600000) throw new Error('島で動けるようにならない');
      const s = await ev(() => ({
        cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
        overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
        nameModal: (() => { const el = document.getElementById('name-input-modal'); return !!el && (el.classList.contains('show') || getComputedStyle(el).display !== 'none'); })(),
        confirm: window.confirmDialogOpen === true,
        quiz: (() => { const q = document.getElementById('shrine-quiz-modal'); return !!q && getComputedStyle(q).display !== 'none'; })(),
      })).catch(() => null);
      if (!s) { await sleep(500); continue; }
      if (Date.now() - lastLog > 20000) { lastLog = Date.now(); await log('島待ち状態: ' + JSON.stringify(s)); }
      if (s.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()); await sleep(400); continue; }
      if (s.quiz) {
        await ev(() => {
          const next = document.getElementById('btn-shrine-quiz-next');
          if (next && next.style.display !== 'none') { next.click(); return; }
          document.querySelector('#shrine-quiz-options button')?.click();
        });
        await sleep(400); continue;
      }
      if (s.nameModal) {
        await ev(() => { const i = document.getElementById('player-name-input'); if (i) i.value = 'てすと'; document.getElementById('name-confirm-btn')?.click(); });
        await sleep(400); continue;
      }
      if (s.dlg) { await ev(() => { if (typeof dialogueChoiceOpen !== 'undefined' && dialogueChoiceOpen) { document.querySelector('#dialogue-choice-options button')?.click(); return; } if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
      if (!s.cut && s.island && s.overlay) break;
      await sleep(400);
    }
  }
  await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
  await drainDialogues(60000);
  await log('島に到着');

  // ステージ1へ
  await ev(() => { if (typeof closeIslandOverlay === 'function') closeIslandOverlay(); window.reloadCurrentStage(1); });
  {
    const t0 = Date.now();
    let entered = false;
    while (Date.now() - t0 < 240000) {
      const s = await ev(() => ({
        stageNo: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
        scene: typeof currentScene !== 'undefined' ? currentScene : null,
        mapMode: typeof currentMapMode !== 'undefined' ? currentMapMode : null,
        player: typeof player !== 'undefined' && !!player,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      })).catch(() => null);
      if (s && s.stageNo === 1 && s.player) { entered = true; await log('ステージ1到達状態: ' + JSON.stringify(s)); break; }
      if (s && s.dlg) await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      await sleep(800);
    }
    if (!entered) throw new Error('ステージ1に入れない');
  }
  // 描画負荷を軽量設定へ（ヘッドレスでのフレーム落ち対策。モーション検証用）
  await ev(() => {
    try { gfxChangeSettings({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 }); } catch (e) { /* noop */ }
    try { renderer.setPixelRatio(0.3); window.dispatchEvent(new Event('resize')); } catch (e) { /* noop */ }
  });
  await drainDialogues(120000);
  await log('ステージ1に到着');
  check('ステージ1に入った', true);

  // FPS計測（参考）
  const fps = await ev(() => new Promise((resolve) => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else resolve(Math.round(n / 2)); };
    requestAnimationFrame(tick);
  })).catch(() => -1);
  await log(`計測FPS(軽量設定): ${fps}`);

  // 金の宝箱を主人公の北に置いて開ける
  async function openGoldenChest(tag) {
    return ev((tag) => {
      const px = player.position.x, pz = player.position.z;
      spawnChest(px, pz - 1.6, true, tag, false);
      const c = chests.find((x) => x.id === tag);
      player.position.set(px, 0, pz + 0.4);
      player.rotation.y = Math.atan2(px - player.position.x, (pz - 1.6) - player.position.z);
      const base = {
        armRX: player.userData?.armR?.rotation.x ?? null,
        heroY: player.position.y,
      };
      openChest(c);
      return { opened: !!c.opened, base };
    }, tag);
  }

  // 宝箱を開け、同じ evaluate 内でサンプラーを仕込む
  // （evaluate の往復が数秒かかる環境でも、開封と計測開始のずれをなくす）
  async function openChestWithSampler(tag) {
    return ev((tag) => {
      const px = player.position.x, pz = player.position.z;
      spawnChest(px, pz - 1.6, true, tag, false);
      const c = chests.find((x) => x.id === tag);
      player.position.set(px, 0, pz + 0.4);
      player.rotation.y = Math.atan2(px - player.position.x, (pz - 1.6) - player.position.z);
      const base = { armRX: player.userData?.armR?.rotation.x ?? null, heroY: player.position.y };
      openChest(c);
      // ショーケースの光を起点にグループ内の お宝/粒子 を特定する
      let light = null;
      scene.traverse((o) => { if (o.isPointLight && o.color.getHex() === 0xffc860) light = o; });
      const group = light ? light.parent : null;
      const gem = group ? group.children.find((o) => o.geometry && o.geometry.type === 'OctahedronGeometry') : null;
      const points = group ? group.children.some((o) => o.isPoints) : false;
      window.__ms = { t0: performance.now(), samples: [] };
      // タイマーが飢餓する環境でもフレームごとに記録できるよう RAF をフックする
      const origRAF = window.requestAnimationFrame.bind(window);
      const record = () => {
        const t = performance.now() - window.__ms.t0;
        if (t > 6000) { window.requestAnimationFrame = origRAF; return; }
        const fx = document.getElementById('golden-chest-fx');
        const bannerEl = document.getElementById('golden-chest-fx-banner');
        const rect = bannerEl ? bannerEl.getBoundingClientRect() : null;
        window.__ms.samples.push({
          t: Math.round(t),
          lid: c.mesh?.userData?.lidHinge ? c.mesh.userData.lidHinge.rotation.x : null,
          chestInScene: !!(c.mesh && c.mesh.parent),
          gemY: gem ? gem.position.y : null,
          gemVisible: gem ? gem.visible : false,
          lightOn: !!(light && light.parent),
          points,
          heroY: player.position.y,
          armRX: player.userData?.armR ? player.userData.armR.rotation.x : null,
          fxShown: !!(fx && fx.classList.contains('show')),
          banner: bannerEl?.textContent || '',
          bannerInView: !!rect && rect.width > 0 && rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
        });
      };
      window.requestAnimationFrame = (cb) => origRAF((ts) => { cb(ts); record(); });
      record();
      return { opened: !!c.opened, base, foundGem: !!gem, foundLight: !!light, points };
    }, tag);
  }

  // ---- 1つ目: モーション計測（計測中はページ操作をしない） ----
  // シェーダーの初回コンパイルでフレームが止まらないよう、先に1つ開けて温める
  const warmup = await openGoldenChest('e2e-motion-warmup');
  check('温め用宝箱を開けた', warmup.opened === true);
  await sleep(3200);
  await drainDialogues(60000);

  const open1 = await openChestWithSampler('e2e-motion-1');
  check('金の宝箱を開けた', open1.opened === true);
  const baseArmRX = open1.base.armRX ?? 0;
  await log(`サンプラー開始 gem=${open1.foundGem} light=${open1.foundLight} points=${open1.points}`);
  await sleep(7600);
  const samples = await ev(() => window.__ms.samples);
  await log(`計測サンプル数: ${samples.length}`);
  fs.writeFileSync(path.join(OUT, 'samples-1.json'), JSON.stringify(samples, null, 1));

  const minLid = Math.min(...samples.map((s) => s.lid ?? 0));
  const maxGemY = Math.max(...samples.map((s) => s.gemY ?? 0));
  const early = samples.filter((s) => s.t <= 650);
  const floatSample = samples.filter((s) => s.t >= 1400 && s.t <= 2300);
  const maxHeroY = Math.max(...samples.map((s) => s.heroY ?? 0));
  const minArmRX = Math.min(...samples.map((s) => s.armRX ?? 0));
  const landed = samples.filter((s) => s.t >= 2600);
  const banners = samples.map((s) => s.banner).filter(Boolean);

  check('蓋が開いた (ヒンジが-1.8rad以上回転)', minLid < -1.8, `minLid=${minLid.toFixed(2)}`);
  check('開き始めはお宝が宝箱の中 (非表示または低い)', early.length > 0 && early.every((s) => !s.gemVisible || (s.gemY ?? 0) < 1.35), JSON.stringify(early.slice(0, 3)));
  check('お宝が宝箱の上までせり上がった (y>1.8)', maxGemY > 1.8, `maxGemY=${maxGemY.toFixed(2)}`);
  check('キラキラ粒子と光が出た', samples.some((s) => s.points && s.lightOn));
  check('浮遊中も開いた宝箱が見えている', floatSample.length > 0 && floatSample.some((s) => s.chestInScene && (s.gemY ?? 0) > 1.8));
  // 低FPS環境では頂点のフレームを取りこぼすことがあるため、足が離れた事実 (y>0.2) で判定する
  // (頂点0.62の曲線自体は test_chest_clear_presentation.js が担保している)
  check('主人公がジャンプした (足が地面を離れた)', maxHeroY > 0.2, `maxHeroY=${maxHeroY.toFixed(2)}`);
  check('頂点付近で両腕が上がった', minArmRX < baseArmRX - 0.7, `base=${baseArmRX.toFixed(2)} min=${minArmRX.toFixed(2)}`);
  check('着地して地面に戻った', landed.length > 0 && landed.every((s) => Math.abs(s.heroY ?? 0) < 0.12), JSON.stringify(landed.slice(-3)));
  check('「○○を手に入れた！」が出た', samples.some((s) => s.fxShown && s.bannerInView) && banners.some((b) => /を手に入れた！$/.test(b)), JSON.stringify(banners.slice(0, 2)));

  await drainDialogues(60000);

  // ---- 段階ごとのスクリーンショット（宝箱を1つずつ開けて撮る） ----
  const shots = [
    [350, '01-lid.png'],
    [800, '02-rise.png'],
    [1100, '03-jump.png'],
    [1750, '04-float.png'],
  ];
  let shotIdx = 0;
  for (const [at, name] of shots) {
    shotIdx++;
    const opened = await openGoldenChest(`e2e-motion-shot${shotIdx}`);
    check(`撮影用宝箱${shotIdx}を開けた (${name})`, opened.opened === true);
    await sleep(at);
    await page.screenshot({ path: path.join(OUT, name), timeout: 180000 }).catch((e) => log('screenshot失敗 ' + name + ': ' + e.message));
    await log(`撮影 ${name} (${at}ms)`);
    await drainDialogues(60000);
  }

  // ---- タップ早送り ----
  const open2 = await openGoldenChest('e2e-motion-2');
  check('早送り用宝箱を開けた', open2.opened === true);
  await sleep(1500);
  const beforeSkip = await ev((tag) => {
    const c = chests.find((x) => x.id === tag);
    let light = false;
    scene.traverse((o) => { if (o.isPointLight && o.color.getHex() === 0xffc860 && o.parent) light = true; });
    return { chestInScene: !!(c.mesh && c.mesh.parent), light };
  }, 'e2e-motion-2');
  check('早送り前はショーケースが出ている', beforeSkip.chestInScene && beforeSkip.light, JSON.stringify(beforeSkip));
  await page.mouse.click(422, 120);
  let skipOk = false;
  for (let i = 0; i < 16 && !skipOk; i++) {
    await sleep(150);
    const after = await ev((tag) => {
      const c = chests.find((x) => x.id === tag);
      let light = false;
      scene.traverse((o) => { if (o.isPointLight && o.color.getHex() === 0xffc860 && o.parent) light = true; });
      return { chestInScene: !!(c.mesh && c.mesh.parent), light };
    }, 'e2e-motion-2').catch(() => ({ chestInScene: true, light: true }));
    if (!after.chestInScene && !after.light) skipOk = true;
  }
  check('タップ早送りでショーケースと宝箱が消えた', skipOk);
  await drainDialogues(60000);

  // ---- PC横画面 ----
  await page.setViewportSize({ width: 1280, height: 720 });
  await sleep(600);
  const open3 = await openChestWithSampler('e2e-motion-3');
  check('PC横画面で金の宝箱を開けた', open3.opened === true);
  await sleep(7600);
  const pcSamples = await ev(() => window.__ms.samples);
  fs.writeFileSync(path.join(OUT, 'samples-pc.json'), JSON.stringify(pcSamples, null, 1));
  const pcMaxGemY = Math.max(...pcSamples.map((s) => s.gemY ?? 0));
  check('PC横画面でもお宝が浮かびバナーが画面内', pcMaxGemY > 1.8 && pcSamples.some((s) => s.fxShown && s.bannerInView), `maxGemY=${pcMaxGemY.toFixed(2)} samples=${pcSamples.length}`);
  await drainDialogues(60000);
  const openPcShot = await openGoldenChest('e2e-motion-pc-shot');
  check('PC撮影用宝箱を開けた', openPcShot.opened === true);
  await sleep(1700);
  await page.screenshot({ path: path.join(OUT, '05-pc-float.png'), timeout: 180000 }).catch((e) => log('screenshot失敗 05: ' + e.message));
} catch (e) {
  check('例外', false, e.message);
  await log('例外: ' + e.stack);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
  console.log(`\n[e2e-chest-motion-check] ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}
