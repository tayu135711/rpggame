#!/usr/bin/env node
/* ボス会話の視点切り替えの実ブラウザ確認 (2026/12/17 追加)。
   ゲート接近→ボス発話(主人公の真後ろ)→プレイヤー発話・返事選択
   (ボスの少し上後方)→確認してボスのフィールドへ→撃破後の会話→
   倒れるモーション+黒い靄、を PC 1280x720 / スマホ横持ち 740x360 で撮る。
   使い方: npm run build && node scripts/e2e-boss-dialogue-view.mjs [before|after]
   出力先: BDF_OUT 環境変数、既定 e2e-report/boss-dialogue-view/<phase>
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
  : path.join(ROOT, 'e2e-report', 'boss-dialogue-view', PHASE);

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
      view: staging ? { view: staging.view, viewT: Math.round(staging.viewT * 100) / 100 } : null,
      backdrop: null, // 舞台セットは廃止(2026/12/15)。背景は既存の門・壁・地面そのもの
      light: (typeof hemi !== 'undefined' && hemi && typeof sun !== 'undefined' && sun)
        ? { hemi: hemi.intensity, sun: sun.intensity, saved: staging ? staging.lightSaved : null } : null,
      fadedWalls: staging ? staging.fadedWalls.length : 0,
      vignette: !!document.getElementById('boss-dialogue-vignette'),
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


// 戦闘まで進むPCケースは最後にする(勝利・ステージクリア画面の
// 後片付けが次のケースの撮影に混ざらないように)
const cases = [
  { id: 'stage1-phone', viewport: { width: 740, height: 360 }, boss: 'バースデーケーキ王', full: false,
    setup: () => { delete storyFlags.seenBossIntro_stage1; setupStage1Floor2(); } },
  { id: 'stage11-phone', viewport: { width: 740, height: 360 }, boss: 'おにぎりロード', full: false,
    setup: () => { delete storyFlags.seenBossIntro_stage11; setupStage11(); } },
  { id: 'stage1-pc', viewport: { width: 1280, height: 720 }, boss: 'バースデーケーキ王', full: true,
    setup: () => { delete storyFlags.seenBossIntro_stage1; delete storyFlags.seenBossVictory_stage1; setupStage1Floor2(); } },
];

const ctx = await browser.newContext({ viewport: cases[0].viewport });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log(`[pageerror] ${String(e).slice(0, 240)}`));
page.on('console', (msg) => { if (msg.type() === 'error') console.log(`[console] ${msg.text().slice(0, 240)}`); });
let booted = false;
const onlyCases = (process.env.BDF_CASES || '').split(',').filter(Boolean);

async function speakerNow() {
  return evT(page, () => ({
    name: document.getElementById('dialogue-name')?.textContent || '',
    choice: !!window.dialogueChoiceOpen,
    dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
    confirm: window.confirmDialogOpen === true,
    view: window.__bossDialogueStaging ? window.__bossDialogueStaging.view : null,
    viewT: window.__bossDialogueStaging ? Math.round(window.__bossDialogueStaging.viewT * 100) / 100 : null,
  })).catch(() => null);
}
async function advanceUntil(pred, maxSteps = 20) {
  for (let i = 0; i < maxSteps; i++) {
    const st = await speakerNow();
    if (st && pred(st)) return st;
    if (st && st.choice) {
      await evT(page, () => document.querySelector('.dialogue-choice-btn')?.click()).catch(() => {});
    } else {
      await evT(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    }
    await sleep(400);
  }
  return speakerNow();
}

/* 前のケースの戦闘・勝利画面・会話を片付けてから次を始める。
   勝利の「つぎへ」を押さないと戦闘画面のまま次のステージを
   セットアップしてしまい、撮影が全部戦闘画面になる(2026/12/17 実測) */
async function cleanupBetweenCases() {
  for (let i = 0; i < 60; i++) {
    const st = await evT(page, () => {
      if (typeof window.endBossDialogueStaging === 'function') window.endBossDialogueStaging(true);
      for (let j = 0; j < 30 && typeof dialogueOpen !== 'undefined' && dialogueOpen; j++) {
        if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0;
        if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
      }
      document.getElementById('btn-generic-confirm-no')?.click();
      const clickIfVisible = (id) => {
        const b = document.getElementById(id);
        if (b && b.offsetParent !== null && !b.disabled) { b.click(); return true; }
        return false;
      };
      const clicked = clickIfVisible('btn-battle-victory-close')
        || clickIfVisible('btn-stage-clear-close')
        || clickIfVisible('btn-loot-reveal-next')
        || clickIfVisible('btn-denpa-status-next');
      const clearModal = document.getElementById('stage-clear-modal');
      return {
        battle: typeof battleState !== 'undefined' && !!battleState,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        // ステージクリア画面が遅れて出ると次のケースの画を覆う
        clearModal: !!clearModal && getComputedStyle(clearModal).display !== 'none',
        clicked,
      };
    }).catch(() => null);
    if (st && !st.battle && !st.dlg && !st.clearModal) return true;
    await sleep(700);
  }
  return false;
}

for (const c of cases.filter((x) => !onlyCases.length || onlyCases.includes(x.id))) {
  try {
    await page.setViewportSize(c.viewport);
    if (!booted) { await bootToIsland(page); booted = true; console.log('booted'); }
    const cleaned = await cleanupBetweenCases();
    console.log(`[${c.id}] cleanup: ${cleaned}`);
    await sleep(400);
    await evT(page, () => {
      storyFlags.seenTakeoIslandTutorial = true;
      storyFlags.metTakeo = true;
      storyFlags.drawnFirstAlly = true;
      if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
      document.querySelectorAll('.modal-overlay, .game-modal').forEach((el) => { if (el instanceof HTMLElement) el.style.display = 'none'; });
    });
    await sleep(600);
    await evT(page, c.setup);
    await sleep(1200);
    // ゲート接近の画: 少し離れて門を見る(会話はまだ開かない距離)
    await evT(page, () => {
      for (let i = 0; i < 30 && typeof dialogueOpen !== 'undefined' && dialogueOpen; i++) {
        if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0;
        if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
      }
      document.querySelectorAll('.modal-overlay, .game-modal').forEach((el) => { if (el instanceof HTMLElement) el.style.display = 'none'; });
      if (typeof enemies !== 'undefined') enemies.forEach((e) => { e.alive = false; if (e.mesh) e.mesh.visible = false; });
      if (typeof bossGate !== 'undefined' && bossGate && bossGate.x !== null) {
        bossGate.promptAnswered = true; // 接近画の間は開かせない
        player.position.set(bossGate.x, 0, bossGate.z + 3.4);
        player.rotation.y = Math.PI;
      }
    });
    // ステージ開始の独り言が残っていると会話ボックス入りの画になる。
    // 閉じるまで送ってから撮る(低fpsでは固定sleepだと間に合わない)
    let gateDialogueOpen = true;
    for (let i = 0; i < 40 && gateDialogueOpen; i++) {
      gateDialogueOpen = await evT(page, () => {
        for (let j = 0; j < 30 && typeof dialogueOpen !== 'undefined' && dialogueOpen; j++) {
          if (typeof dialogueQueue !== 'undefined') dialogueQueue.length = 0;
          if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
        }
        return typeof dialogueOpen !== 'undefined' ? dialogueOpen : false;
      }).catch(() => false);
      if (gateDialogueOpen) await sleep(700);
    }
    await sleep(900);
    await shot(page, path.join(OUT, `${c.id}-1-gate.png`));
    // 門の前へ進んで会話を開く
    await evT(page, () => {
      if (typeof bossGate !== 'undefined' && bossGate && bossGate.x !== null) {
        bossGate.promptAnswered = false;
        player.position.set(bossGate.x, 0, bossGate.z + 1.7);
        player.rotation.y = Math.PI;
      }
    });
    let opened = false;
    for (let i = 0; i < 40; i++) {
      opened = await evT(page, () => typeof dialogueOpen !== 'undefined' && dialogueOpen).catch(() => false);
      if (opened) break;
      await sleep(500);
    }
    console.log(`[${c.id}] dialogue opened: ${opened}`);
    const run = { case: c.id, opened, gateDialogueOpen };
    // ボス発話(主人公の真後ろ)
    run.bossLine = await advanceUntil((st) => st.name === c.boss);
    await sleep(1600);
    run.bossMeasure = await measure(page);
    console.log(`[${c.id}] boss line ${JSON.stringify(run.bossLine)} cam=${JSON.stringify(run.bossMeasure.camera)} view=${JSON.stringify(run.bossMeasure.view)}`);
    await shot(page, path.join(OUT, `${c.id}-2-boss-line.png`));
    // プレイヤー発話(ボスの少し上後方)
    run.playerLine = await advanceUntil((st) => st.name === 'あなた');
    for (let i = 0; i < 60; i++) {
      const st = await speakerNow();
      if (st && st.view === 'player' && st.viewT >= 0.99) { run.playerLine = st; break; }
      await sleep(700);
    }
    await sleep(600);
    run.playerMeasure = await measure(page);
    console.log(`[${c.id}] player line ${JSON.stringify(run.playerLine)} cam=${JSON.stringify(run.playerMeasure.camera)} view=${JSON.stringify(run.playerMeasure.view)}`);
    await shot(page, path.join(OUT, `${c.id}-3-player-line.png`));
    // 返事の選択(プレイヤー視点のまま)
    run.choice = await advanceUntil((st) => st.choice, 24);
    if (run.choice && run.choice.choice) {
      // 選択肢ボタンが実際に見えるまで待つ(固定sleepだと低fpsで
      // ボタン未表示の会話ボックスだけが写ることがある)
      run.choiceButtons = 0;
      for (let i = 0; i < 40; i++) {
        run.choiceButtons = await evT(page, () => [...document.querySelectorAll('.dialogue-choice-btn')]
          .filter((b) => b.offsetParent !== null && b.getBoundingClientRect().height > 0).length).catch(() => 0);
        if (run.choiceButtons > 0) break;
        await sleep(700);
      }
      await sleep(1200);
      await shot(page, path.join(OUT, `${c.id}-4-choice.png`));
      await evT(page, () => document.querySelector('.dialogue-choice-btn')?.click()).catch(() => {});
      await sleep(600);
    }
    console.log(`[${c.id}] choice ${JSON.stringify(run.choice)}`);
    if (c.full) {
      // 会話を終えて確認ダイアログ→はい→ボスのフィールドへ移動
      // 確認が出るまで待つ(会話が閉じた直後に撮ると何もない画になる)
      run.confirm = await advanceUntil((st) => st.confirm, 24);
      await sleep(1200);
      await shot(page, path.join(OUT, `${c.id}-5-confirm.png`));
      await evT(page, () => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
      await sleep(2500);
      run.arena = await evT(page, () => ({
        mode: typeof currentMapMode !== 'undefined' ? currentMapMode : null,
        boss: (() => { const b = (typeof enemies !== 'undefined') ? enemies.find((e) => e.isBoss) : null;
          return b ? { x: b.mesh.position.x, z: b.mesh.position.z } : null; })(),
      })).catch(() => null);
      console.log(`[${c.id}] arena ${JSON.stringify(run.arena)}`);
      await shot(page, path.join(OUT, `${c.id}-6-boss-field.png`));
      // ボスへ近づいて戦闘→HP1にして倒す→撃破後の会話→倒れる+黒い靄
      await evT(page, () => {
        window.getPlayerFighters().forEach((f) => { f.maxHp = Math.max(f.maxHp, 500); f.hp = f.maxHp; f.atk = Math.max(f.atk || 0, 200); });
        const b = enemies.find((e) => e.isBoss);
        if (b) { b.alive = true; if (b.mesh) b.mesh.visible = true; player.position.set(b.mesh.position.x, 0, b.mesh.position.z + 1.2); }
      }).catch(() => {});
      let inBattle = false;
      for (let i = 0; i < 60 && !inBattle; i++) {
        inBattle = await evT(page, () => typeof battleState !== 'undefined' && !!battleState).catch(() => false);
        if (!inBattle) { await advanceUntil((st) => !st.dlg, 3); await sleep(400); }
      }
      console.log(`[${c.id}] battle started: ${inBattle}`);
      // 導入会話があれば送り、攻撃で倒す
      for (let i = 0; i < 90; i++) {
        const st = await evT(page, () => {
          const b = document.getElementById('btn-normal-atk');
          return {
            battle: typeof battleState !== 'undefined' && !!battleState,
            dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
            name: document.getElementById('dialogue-name')?.textContent || '',
            btnReady: !!b && b.offsetParent !== null && !b.disabled,
            victory: (() => { const x = document.getElementById('btn-battle-victory-close'); return !!x && x.offsetParent !== null; })(),
          };
        }).catch(() => null);
        if (!st) { await sleep(600); continue; }
        if (st.dlg && st.name === c.boss && !run.victoryLine) {
          // 撃破後の最後の会話(ボスが立ったまま喋る)
          run.victoryLine = st;
          await sleep(1200);
          await shot(page, path.join(OUT, `${c.id}-7-victory-line.png`));
        }
        if (st.victory) break;
        if (st.dlg) { await evT(page, () => window.advanceDialogue()).catch(() => {}); await sleep(500); continue; }
        if (!st.battle) break;
        await evT(page, () => {
          if (typeof battleState !== 'undefined' && battleState) battleState.enemies.forEach((e) => { e.hp = 1; });
          window.getPlayerFighters().forEach((f) => { if (f.hp < f.maxHp) f.hp = f.maxHp; });
        }).catch(() => {});
        if (st.btnReady) await evT(page, () => document.getElementById('btn-normal-atk')?.click()).catch(() => {});
        await sleep(900);
        // 倒れるモーション+黒い靄の途中を撮る。phase='fall' 直後は
        // よろけ始めで立ったまま写るため、倒れ込み(rotation.x)か
        // 黒い靄(mistGroup)が見える瞬間まで短い間隔で見張って撮る
        if (!run.fallShot && run.victoryLine) {
          for (let k = 0; k < 24; k++) {
            const pose = await evT(page, () => {
              const models = Array.isArray(window.defeatingModels) ? window.defeatingModels : [];
              const m = models.find((x) => x && x.userData && x.userData.defeatAnim && x.userData.defeatAnim.bossFall);
              if (!m) return null;
              const da = m.userData.defeatAnim;
              return {
                phase: da.phase,
                rotX: Math.round(m.rotation.x * 100) / 100,
                mist: !!(da.mistGroup && da.mistGroup.visible),
              };
            }).catch(() => null);
            if (pose && pose.phase === 'fall' && (pose.mist || Math.abs(pose.rotX) > 0.45)) {
              run.fallShot = true;
              run.fallPose = pose;
              await shot(page, path.join(OUT, `${c.id}-8-fall-mist.png`));
              break;
            }
            if (!pose && run.victoryLine) break; // 既に消えた
            await sleep(250);
          }
        }
      }
      run.afterBattle = await speakerNow();
      console.log(`[${c.id}] after battle ${JSON.stringify(run.afterBattle)} victoryLine=${JSON.stringify(run.victoryLine || null)} fallShot=${!!run.fallShot}`);
      await sleep(1500);
      await shot(page, path.join(OUT, `${c.id}-9-after.png`));
    }
    metrics.runs.push(run);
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
