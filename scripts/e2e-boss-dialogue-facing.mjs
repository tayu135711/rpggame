#!/usr/bin/env node
/* ボスのフィールド会話で、主人公とボスが向かい合って見えるかの実ブラウザ確認
   (2026/12/15 追加)。門の前で会話が始まるステージ1・2・11と、
   ステージ9の衛兵会話を実際に開き、スクリーンショットと投影座標を残す。
   使い方: npm run build && node scripts/e2e-boss-dialogue-facing.mjs [before|after]
   出力先: BDF_OUT 環境変数、既定 e2e-report/boss-dialogue-facing/<phase>
   npm test には含めない(ブラウザが必要なため)。 */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const PHASE = process.argv[2] || 'after';
const OUT = process.env.BDF_OUT ? path.resolve(process.env.BDF_OUT)
  : path.join(ROOT, 'e2e-report', 'boss-dialogue-facing', PHASE);

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.bin': 'application/octet-stream' };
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
function evT(page, fn, arg, ms = 300000) {
  return Promise.race([page.evaluate(fn, arg), sleep(ms).then(() => { throw new Error(`evaluate timeout (${ms}ms)`); })]);
}
const metrics = { phase: PHASE, runs: [] };
await mkdir(OUT, { recursive: true });

let browser = null;
for (let attempt = 0; attempt < 4 && !browser; attempt++) {
  try {
    browser = await chromium.launch({
      headless: !process.env.E2E_HEADED,
      executablePath: process.env.E2E_CHROMIUM_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`,
      timeout: 600000,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1', '--autoplay-policy=no-user-gesture-required'],
    });
  } catch (e) { console.error(`chromium launch failed (${attempt + 1}): ${String(e.message || e).slice(0, 200)}`); await sleep(10000); }
}
if (!browser) { console.error('chromium を起動できませんでした'); process.exit(2); }

async function bootToIsland(page) {
  // 実績のある起動手順(e2e-allout-scope-ui と同じ): SWを止め、描画を軽くし、
  // 後読みスクリプトがそろってからタイトルを操作する
  const ev = (fn, arg) => evT(page, fn, arg);
  await page.route('**/sw.js', (r) => r.abort()).catch(() => {});
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
  await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
  await page.addInitScript(() => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30,
        showFps: false, shake: 'off', flash: 'off', hitStop: 'off', cinema: 'off',
        textSpeed: 'instant', textSize: 'normal', cameraDistance: 'normal',
      }));
    } catch (e) {}
    try {
      Object.defineProperty(navigator, 'serviceWorker', {
        value: { register: () => Promise.resolve({ update: () => Promise.resolve(), addEventListener: () => {} }), addEventListener: () => {}, controller: null },
      });
    } catch (e) {}
  });
  console.log('  [boot] goto title');
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 180000 });
  {
    const t0 = Date.now();
    for (;;) {
      const ok = await ev(() => typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded()).catch(() => false);
      if (ok) break;
      if (Date.now() - t0 > 600000) throw new Error('後読みスクリプトがそろわない');
      await sleep(1000);
    }
  }
  console.log('  [boot] fully loaded');
  // タイトルは「タップしてスタート」のあとにメニューが出る
  {
    const t0 = Date.now();
    for (;;) {
      const st = await ev(() => {
        const b = document.getElementById('btn-title-new');
        const r = b?.getBoundingClientRect();
        return { ready: !!b && !!r && r.width > 0 && r.height > 0 && getComputedStyle(b).display !== 'none' && getComputedStyle(b).visibility !== 'hidden' };
      }).catch(() => ({ ready: false }));
      if (st.ready) break;
      if (Date.now() - t0 > 300000) throw new Error('#btn-title-new が出ない');
      const vp = page.viewportSize() || { width: 1280, height: 720 };
      await page.mouse.click(vp.width / 2, vp.height / 2).catch(() => {});
      await sleep(700);
    }
  }
  console.log('  [boot] title menu ready, click new');
  await ev(() => document.getElementById('btn-title-new').click());
  for (let i = 0; i < 720; i++) {
    const st = await ev(() => {
      const start = document.getElementById('btn-appearance-start');
      const rect = start?.getBoundingClientRect();
      return {
        confirm: window.confirmDialogOpen === true,
        startReady: !!start && !!rect && rect.width > 0 && rect.height > 0 && getComputedStyle(start).display !== 'none',
      };
    }).catch(() => ({ confirm: false, startReady: false }));
    if (st.startReady) break;
    if (st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
    await sleep(500);
  }
  console.log('  [boot] appearance ready, click start');
  await ev(() => {
    const input = document.getElementById('appearance-name-input');
    if (input) input.value = 'てすと';
    document.getElementById('btn-appearance-start').click();
  });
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
      title: typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : null,
    })).catch(() => null);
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
    if (!s.cut && s.island && s.overlay && s.title === false) break;
    await sleep(400);
  }
  await sleep(900);
  await ev(() => { document.querySelector('#login-bonus-modal .modal-close, #btn-login-bonus-close')?.click(); }).catch(() => {});
  await sleep(400);
  console.log('  [boot] island ready');
}

/* 会話を開いた状態で、主人公・ボス(演出モデル)・門・会話ボックスの画面上の位置を測る */
async function measure(page) {
  return evT(page, () => {
    const project = (obj, yOff = 0) => {
      const camera = window.camera;
      if (!obj || !camera) return null;
      const v = obj.position.clone(); v.y += yOff; v.project(camera);
      return {
        x: Math.round((v.x * 0.5 + 0.5) * innerWidth),
        y: Math.round((-v.y * 0.5 + 0.5) * innerHeight),
        behind: v.z > 1,
      };
    };
    const boxOf = (obj) => {
      if (!obj || typeof THREE === 'undefined') return null;
      const b = new THREE.Box3().setFromObject(obj);
      if (!isFinite(b.min.x)) return null;
      const corners = [];
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
        const v = new THREE.Vector3(x, y, z).project(window.camera);
        corners.push({ x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight });
      }
      const xs = corners.map(c => c.x), ys = corners.map(c => c.y);
      return {
        left: Math.round(Math.min(...xs)), right: Math.round(Math.max(...xs)),
        top: Math.round(Math.min(...ys)), bottom: Math.round(Math.max(...ys)),
        worldHeight: Math.round((b.max.y - b.min.y) * 100) / 100,
      };
    };
    const staging = window.__bossDialogueStaging || null;
    const bossMesh = staging && staging.mesh ? staging.mesh : null;
    const dlg = document.getElementById('dialogue-box');
    const dr = dlg ? dlg.getBoundingClientRect() : null;
    return {
      viewport: { width: innerWidth, height: innerHeight },
      dialogueOpen: typeof dialogueOpen !== 'undefined' ? dialogueOpen : null,
      speaker: document.getElementById('dialogue-name')?.textContent || '',
      text: (document.getElementById('dialogue-text')?.textContent || '').slice(0, 60),
      dialogueBox: dr ? { left: Math.round(dr.left), right: Math.round(dr.right), top: Math.round(dr.top), bottom: Math.round(dr.bottom) } : null,
      camera: window.camera ? { x: Math.round(window.camera.position.x * 100) / 100, y: Math.round(window.camera.position.y * 100) / 100, z: Math.round(window.camera.position.z * 100) / 100 } : null,
      player: typeof player !== 'undefined' && player ? {
        pos: { x: Math.round(player.position.x * 100) / 100, z: Math.round(player.position.z * 100) / 100 },
        rotY: Math.round(player.rotation.y * 100) / 100,
        screen: project(player, 0.8), box: boxOf(player),
      } : null,
      boss: bossMesh ? {
        name: staging.name || '',
        pos: { x: Math.round(bossMesh.position.x * 100) / 100, z: Math.round(bossMesh.position.z * 100) / 100 },
        rotY: Math.round(bossMesh.rotation.y * 100) / 100,
        screen: project(bossMesh, 1.2), box: boxOf(bossMesh),
      } : null,
      gate: (typeof bossGate !== 'undefined' && bossGate) ? { x: bossGate.x, z: bossGate.z, kind: bossGate.kind, screen: project(bossGate.mesh, 1.5) } : null,
      stagingActive: !!(staging && staging.active),
      backdrop: staging && staging.backdrop ? {
        children: staging.backdrop.children.length,
        palette: staging.backdrop.userData.palette || null,
        plan: staging.backdrop.userData.plan || null,
        particles: staging.backdropParticles ? staging.backdropParticles.phases.length : 0,
        vignette: (() => { const v = document.getElementById('boss-dialogue-vignette'); return v ? getComputedStyle(v).opacity : null; })(),
      } : null,
    };
  });
}

async function advanceToSpeaker(page, speaker, maxSteps = 14) {
  for (let i = 0; i < maxSteps; i++) {
    const name = await evT(page, () => document.getElementById('dialogue-name')?.textContent || '');
    if (name === speaker) return true;
    await evT(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    await sleep(350);
  }
  return false;
}

async function shot(page, file) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const cdp = await page.context().newCDPSession(page);
      const r = await Promise.race([
        cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }),
        sleep(240000).then(() => { throw new Error('cdp screenshot timeout'); }),
      ]);
      const buf = Buffer.from(r.data, 'base64');
      if (buf.length > 8000) { await writeFile(file, buf); return true; }
    } catch (e) { console.log(`shot fail (${attempt + 1}): ${String(e.message || e).slice(0, 160)}`); }
    await sleep(1000);
  }
  return false;
}

const cases = [
  { id: 'stage2-yokan-pc', viewport: { width: 1280, height: 720 }, speaker: '羊羹将軍',
    setup: () => { delete storyFlags.seenBossIntro_stage2; storyFlags.defeatedStage2MochiGuard = true; setupStage2Floor2(); } },
  { id: 'stage1-cakeking-pc', viewport: { width: 1280, height: 720 }, speaker: 'バースデーケーキ王',
    setup: () => { delete storyFlags.seenBossIntro_stage1; setupStage1Floor2(); } },
  { id: 'stage11-onigiri-phone', viewport: { width: 740, height: 360 }, speaker: 'おにぎりロード',
    setup: () => { delete storyFlags.seenBossIntro_stage11; setupStage11(); } },
  { id: 'stage9-guard-pc', viewport: { width: 1280, height: 720 }, speaker: 'カニ衛兵隊長・壱', guard: true,
    setup: () => { delete storyFlags['stage9-guard1-intro']; setupStage9Arena(1); } },
  { id: 'stage11-onigiri-pc', viewport: { width: 1280, height: 720 }, speaker: 'おにぎりロード',
    setup: () => { delete storyFlags.seenBossIntro_stage11; setupStage11(); } },
  { id: 'stage2-yokan-phone', viewport: { width: 740, height: 360 }, speaker: '羊羹将軍',
    setup: () => { delete storyFlags.seenBossIntro_stage2; storyFlags.defeatedStage2MochiGuard = true; setupStage2Floor2(); } },
  { id: 'stage1-cakeking-phone', viewport: { width: 740, height: 360 }, speaker: 'バースデーケーキ王',
    setup: () => { delete storyFlags.seenBossIntro_stage1; setupStage1Floor2(); } },
];

// 起動は1回だけ(ケースごとに再起動すると撮影が何倍も遅くなる)。
// 画面サイズだけ切り替えて同じページで場面を作り直す。
const ctx = await browser.newContext({ viewport: cases[0].viewport });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log(`[pageerror] ${String(e).slice(0, 240)}`));
page.on('console', (msg) => { if (msg.type() === 'error') console.log(`[console] ${msg.text().slice(0, 240)}`); });
let booted = false;
const onlyCases = (process.env.BDF_CASES || '').split(',').filter(Boolean);
for (const c of cases.filter((x) => !onlyCases.length || onlyCases.includes(x.id))) {
  try {
    await page.setViewportSize(c.viewport);
    if (!booted) { await bootToIsland(page); booted = true; console.log('booted'); }
    await evT(page, () => {
      // 前ケースの会話・確認・演出を片付ける
      if (typeof window.endBossDialogueStaging === 'function') window.endBossDialogueStaging(true);
      for (let i = 0; i < 30 && typeof dialogueOpen !== 'undefined' && dialogueOpen; i++) {
        if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0;
        if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
      }
      document.getElementById('btn-generic-confirm-no')?.click();
    }).catch(() => {});
    await sleep(400);
    await evT(page, () => {
      storyFlags.seenTakeoIslandTutorial = true;
      storyFlags.metTakeo = true;
      storyFlags.drawnFirstAlly = true;
      if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
      document.querySelectorAll('.modal-overlay, .game-modal').forEach((el) => { if (el instanceof HTMLElement) el.style.display = 'none'; });
    });
    await sleep(600);
    // 場面を作り、会話が割り込んでいたら閉じてから門の前へ立つ
    await evT(page, c.setup);
    await sleep(1200);
    await evT(page, () => {
      for (let i = 0; i < 30 && typeof dialogueOpen !== 'undefined' && dialogueOpen; i++) {
        if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0;
        if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
      }
      document.querySelectorAll('.modal-overlay, .game-modal').forEach((el) => { if (el instanceof HTMLElement) el.style.display = 'none'; });
      // 敵に割り込まれないよう、門まわりの敵は止める(撮影専用)
      if (typeof enemies !== 'undefined') enemies.forEach((e) => { e.alive = false; if (e.mesh) e.mesh.visible = false; });
      if (typeof bossGate !== 'undefined' && bossGate && bossGate.x !== null) {
        bossGate.promptAnswered = false;
        player.position.set(bossGate.x, 0, bossGate.z + 1.7);
        player.rotation.y = Math.PI;
      }
    });
    if (c.guard) {
      // 衛兵会話はアリーナ入場時に出る。閉じてしまった場合は出し直す
      const open = await evT(page, () => typeof dialogueOpen !== 'undefined' && dialogueOpen);
      if (!open) {
        await evT(page, () => {
          delete storyFlags['stage9-guard1-intro'];
          if (typeof enemies !== 'undefined') enemies.forEach((e) => { if (e.mesh) { e.alive = true; e.mesh.visible = true; } });
          setupStage9Arena(1);
        });
        await sleep(1000);
      }
    }
    // 会話が開くまで待つ(門の近接判定は毎フレーム)
    let opened = false;
    for (let i = 0; i < 40; i++) {
      opened = await evT(page, () => typeof dialogueOpen !== 'undefined' && dialogueOpen).catch(() => false);
      if (opened) break;
      await sleep(500);
    }
    console.log(`[${c.id}] dialogue opened: ${opened}`);
    console.log(`[${c.id}] state ` + JSON.stringify(await evT(page, () => ({
      mode: typeof currentMapMode !== 'undefined' ? currentMapMode : null,
      stage: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
      islandOverlay: document.getElementById('island-overlay')?.style.display,
      title: typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : null,
      cam: window.camera ? [window.camera.position.x, window.camera.position.y, window.camera.position.z].map((v) => Math.round(v * 10) / 10) : null,
      gate: (typeof bossGate !== 'undefined' && bossGate) ? { x: bossGate.x, z: bossGate.z, kind: bossGate.kind, promptAnswered: bossGate.promptAnswered, promptOpen: bossGate.promptOpen } : null,
    })).catch((e) => String(e).slice(0, 200))));
    await sleep(600);
    const reached = await advanceToSpeaker(page, c.speaker);
    console.log(`[${c.id}] reached speaker ${c.speaker}: ${reached}`);
    await sleep(1400); // カメラの寄せ・話者アニメーションが落ち着くのを待つ
    const m = await measure(page);
    console.log(`[${c.id}] ${JSON.stringify(m)}`);
    await shot(page, path.join(OUT, `${c.id}.png`));
    metrics.runs.push({ case: c.id, opened, reached, measure: m });
  } catch (e) {
    console.log(`[${c.id}] FAILED: ${String(e).slice(0, 400)}`);
    metrics.runs.push({ case: c.id, error: String(e).slice(0, 400) });
    await shot(page, path.join(OUT, `${c.id}-failed.png`)).catch(() => {});
  }
}
await ctx.close().catch(() => {});

await writeFile(path.join(OUT, 'metrics.json'), JSON.stringify(metrics, null, 2));
await browser.close().catch(() => {});
server.close();
console.log('done:', OUT);
process.exit(0);
