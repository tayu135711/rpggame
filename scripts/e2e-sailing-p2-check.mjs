#!/usr/bin/env node
/* =========================================================
   船移動 Phase 2 の通し確認 (2026/12/06 追加)

   実ブラウザ (playwright-core + swiftshader) で
   「全海域への拡張 (ゲート遷移) → 第2海域での上陸 → 海上釣り →
    海流の押し → 漂流物の拾得 → ステージ11の発見表示 → 描画負荷」
   を通しで確認する。
   使い方:
     npm run build
     node scripts/e2e-sailing-p2-check.mjs
   出力: e2e-report/sailing-p2-check/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'sailing-p2-check');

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

/* ---------- 共通ヘルパー (Phase 1 の e2e と同じ流儀) ---------- */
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

async function openStageSelectViaPort(timeoutMs = 240000) {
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
    if (await closeLoginBonusIfOpen()) continue;
    if (s.choice) {
      await page.evaluate(() => document.querySelector('.quiz-option-btn')?.click());
      await sleep(300);
      continue;
    }
    if (s.dlg) {
      await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await page.keyboard.down('z');
      await sleep(60);
      await page.keyboard.up('z');
      await sleep(120);
      continue;
    }
    if (s.confirmYes) {
      await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click());
      await sleep(600);
      continue;
    }
    await page.evaluate((a) => {
      islandPlayer.position.set(PORT_POS.x + (a ? 2.6 : 0), 0, PORT_POS.z + (a ? 2.6 : 0));
    }, away);
    away = !away;
    await sleep(1200);
  }
}

const held = new Set();
async function setKeys(want) {
  for (const k of [...held]) if (!want.includes(k)) { await page.keyboard.up(k); held.delete(k); }
  for (const k of want) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
}
// 画面基準 (カメラ相対) の8方向: phi = camYaw - 目標方位 に対する入力方向
const COMBOS = [
  { keys: ['w'], phi: 0 }, { keys: ['s'], phi: Math.PI },
  { keys: ['a'], phi: -Math.PI / 2 }, { keys: ['d'], phi: Math.PI / 2 },
  { keys: ['w', 'a'], phi: -Math.PI * 0.25 }, { keys: ['w', 'd'], phi: Math.PI * 0.25 },
  { keys: ['s', 'a'], phi: -Math.PI * 0.75 }, { keys: ['s', 'd'], phi: Math.PI * 0.75 },
];
const normA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

/** 船を目標点へ操船し続ける。prompt が出たら yes を押す。ステージに入ったら true */
async function sailToward(target, timeoutMs = 120000, clickPromptYes = true) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) return false;
    const s = await page.evaluate(() => {
      const boat = islandPort.userData.boat;
      const yes = document.getElementById('btn-generic-confirm-yes');
      return {
        x: boat.position.x, z: boat.position.z, camYaw: typeof sailCamYaw !== 'undefined' ? sailCamYaw : 0,
        prompt: !!yes && yes.getClientRects().length > 0,
        inStage: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display === 'none'; })(),
      };
    });
    if (s.inStage) { await setKeys([]); return true; }
    if (s.prompt && clickPromptYes) {
      await setKeys([]);
      await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click());
      await sleep(1500);
      continue;
    }
    const dx = target.x - s.x, dz = target.z - s.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 2.5) { await setKeys([]); await sleep(500); continue; }
    const want = Math.atan2(dx, dz);
    let best = COMBOS[0], bestDiff = 1e9;
    const phi = normA(s.camYaw - want);
    for (const c of COMBOS) { const d = Math.abs(normA(c.phi - phi)); if (d < bestDiff) { bestDiff = d; best = c; } }
    await setKeys(best.keys);
    await sleep(250);
  }
}

async function teleportBoat(x, z) {
  await page.evaluate(([bx, bz]) => {
    const boat = islandPort.userData.boat;
    boat.position.set(bx, boat.position.y, bz);
  }, [x, z]);
  await sleep(400);
}

/** ゲートの手前に船を置き、目標へ進んで海域が変わるまで待つ */
async function sailThroughGate(fromX, fromZ, targetX, targetZ, expectArea, timeoutMs = 60000) {
  await teleportBoat(fromX, fromZ);
  const t0 = Date.now();
  for (;;) {
    const area = await page.evaluate(() => window.getSailCurrentAreaId());
    if (area === expectArea) { await setKeys([]); return true; }
    if (Date.now() - t0 > timeoutMs) { await setKeys([]); return false; }
    // 釣りの誘いなど、航行の邪魔になる確認が開いていたら「いいえ」で流す
    const cf = await page.evaluate(() => {
      const y = document.getElementById('btn-generic-confirm-yes');
      return !!y && y.getClientRects().length > 0;
    });
    if (cf) {
      await page.evaluate(() => document.getElementById('btn-generic-confirm-no').click());
      await sleep(400);
      continue;
    }
    const s = await page.evaluate(() => { const b = islandPort.userData.boat; return { x: b.position.x, z: b.position.z, camYaw: typeof sailCamYaw !== 'undefined' ? sailCamYaw : 0 }; });
    const want = Math.atan2(targetX - s.x, targetZ - s.z);
    let best = COMBOS[0], bestDiff = 1e9;
    const phi = normA(s.camYaw - want);
    for (const c of COMBOS) { const d = Math.abs(normA(c.phi - phi)); if (d < bestDiff) { bestDiff = d; best = c; } }
    await setKeys(best.keys);
    await sleep(250);
  }
}

async function startSailingFromSelect() {
  await openStageSelectViaPort();
  await page.evaluate(() => document.getElementById('btn-sail-depart').click());
  await sleep(1200);
  return page.evaluate(() => window.isSailingActive ? window.isSailingActive() : false);
}

async function reloadAndContinue() {
  await page.reload({ waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#title-tap-start', { state: 'visible', timeout: 300000 }).catch(() => {});
  await page.evaluate(() => { const t = document.getElementById('title-tap-start'); if (t) t.click(); }).catch(() => {});
  await page.waitForSelector('#btn-title-continue', { state: 'visible', timeout: 60000 });
  await page.evaluate(() => document.getElementById('btn-title-continue').click());
  await waitIslandControllable();
  await closeLoginBonusIfOpen();
  await ensureRodAndBait();
}

/** つりざお (2段階目) とえさを、このページのメモリ上で確実に持たせる (検証用の仕込み) */
async function ensureRodAndBait() {
  return page.evaluate(() => {
    fishingRodTier = 2;
    if (typeof window.addFishingBait === 'function' && window.baitCount < 10) window.addFishingBait(10 - window.baitCount);
    return fishingRodTier;
  }).catch(() => 0);
}

try {
  /* ===== 1. 新規開始 → ステージ12クリア相当まで仕込む ===== */
  await page.goto(BASE + 'index.html', { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#title-tap-start', { state: 'visible', timeout: 300000 }).catch(() => {});
  await page.evaluate(() => { const t = document.getElementById('title-tap-start'); if (t) t.click(); }).catch(() => {});
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 120000 });
  await page.evaluate(() => document.getElementById('btn-title-new').click());
  // 起動時点で初期セーブが作られていると「セーブデータを けして…」の確認が
  // 先に出る。確認を捌きながら、外見選択が出るまで粘る (低速環境対策)。
  const bootT0 = Date.now();
  for (;;) {
    if (Date.now() - bootT0 > 180000) throw new Error('外見選択が出ない');
    const st = await page.evaluate(() => ({
      confirm: window.confirmDialogOpen === true,
      appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
    }));
    if (st.appearance) break;
    if (st.confirm) {
      await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click());
    }
    await sleep(700);
  }
  await page.evaluate(() => document.getElementById('btn-appearance-start').click());
  await waitIslandControllable();
  record('boot', true, '新規開始→島に到着');

  await page.evaluate(() => {
    // ステージ11は「未発見のまま」を確かめるため、クリア済みには入れない
    // (第4海域の確認は、後段でステージ12をクリア済みにしてから行う)。
    for (let n = 1; n <= 10; n++) openedChestIds.add('stage-cleared:' + n);
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no <= 11) s.unlocked = true; });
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
  await reloadAndContinue();

  const seed = await page.evaluate(() => ({
    rod: fishingRodTier,
    visited3: window.isSailPortVisited(3),
    visited9: window.isSailPortVisited(9),
    blocked13: window.isSailDiscoveryBlocked(13),
    blocked5: window.isSailDiscoveryBlocked(5),
    area2open: window.sailIsAreaOpen(window.getSailLayout().areas[1]),
    area4open: window.sailIsAreaOpen(window.getSailLayout().areas[3]),
  }));
  // ステージ10は海に配置しない設計なので、補完の確認は配置のあるステージ9で行う
  record('seed-backfill', seed.rod === 2 && seed.visited3 && seed.visited9 && seed.blocked13 && !seed.blocked5 && seed.area2open && !seed.area4open,
    `竿=${seed.rod} 補完(3)=${seed.visited3} 補完(9)=${seed.visited9} 未発見13ブロック=${seed.blocked13} クリア済5は自由=${!seed.blocked5} 海域2開=${seed.area2open} 海域4はまだ閉=${!seed.area4open}`);

  /* ===== 2. 出航 → ゲートで第2海域へ → ステージ3上陸 ===== */
  const on = await startSailingFromSelect();
  record('depart', on, '航行開始');

  const perf1 = await page.evaluate(async () => {
    islandRenderer.info.autoReset = false;
    islandRenderer.info.reset();
    const t0 = performance.now();
    let frames = 0;
    await new Promise((resolve) => {
      const tick = () => { frames++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else resolve(); };
      requestAnimationFrame(tick);
    });
    const calls = frames > 0 ? Math.round(islandRenderer.info.render.calls / frames) : 0;
    islandRenderer.info.autoReset = true;
    islandRenderer.info.reset();
    return { calls, fps: Math.round(frames / 2) };
  });
  record('perf-area1', perf1.calls > 0, `第1海域 draw calls/フレーム≈${perf1.calls} / FPS(swiftshader参考)=${perf1.fps}`);

  // 海流: 帯の始点に置いて、入力なしで流れに押されるか。
  // メインループは dt を 0.05s で頭打ちにする (main.ts) ため、低FPS環境では
  // 実時間よりゲーム内時間が遅れる。フレーム数からゲーム内時間を推定して判定する。
  await teleportBoat(24, -16);
  await page.evaluate(() => {
    window.__e2eFrames = 0;
    const step = () => { window.__e2eFrames++; requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
  const before = await page.evaluate(() => { const b = islandPort.userData.boat; return { x: b.position.x, z: b.position.z }; });
  let driftVec = { x: 0, z: 0 };
  let driftLen = 0;
  let frames = 0;
  const cT0 = Date.now();
  for (;;) {
    await sleep(700);
    const cur = await page.evaluate(() => {
      const b = islandPort.userData.boat;
      return { x: b.position.x, z: b.position.z, f: window.__e2eFrames || 0 };
    });
    driftVec = { x: cur.x - before.x, z: cur.z - before.z };
    driftLen = Math.hypot(driftVec.x, driftVec.z);
    frames = cur.f;
    if (driftLen > 2.2 || Date.now() - cT0 > 60000) break;
  }
  const expectedPush = 3.2 * frames * 0.05; // 強さ3.2 × ゲーム内秒数 (dt上限0.05×フレーム数) の上限見積もり
  const driftOk = driftLen > 1.2 && driftVec.x < 0 && driftVec.z < 0 && driftLen >= expectedPush * 0.25;
  record('current', driftOk, `海流で押された量=${driftLen.toFixed(1)} 方向=(${driftVec.x.toFixed(1)}, ${driftVec.z.toFixed(1)}) フレーム数=${frames} 期待上限≈${expectedPush.toFixed(1)}`);

  // 漂流物: スポットに船を重ねて拾えるか
  const wealthBefore = await page.evaluate(() => ({ coins: window.coins, bait: window.baitCount }));
  await teleportBoat(-25, -70);
  await sleep(1500);
  const wealthAfter = await page.evaluate(() => ({ coins: window.coins, bait: window.baitCount }));
  record('drift-pickup', wealthAfter.coins > wealthBefore.coins || wealthAfter.bait > wealthBefore.bait,
    `コイン ${wealthBefore.coins}→${wealthAfter.coins} / えさ ${wealthBefore.bait}→${wealthAfter.bait}`);

  // ゲート (126,-24) を通って第2海域へ
  const gateOk = await sailThroughGate(112, -24, 150, -24, 2);
  const areaNow = await page.evaluate(() => window.getSailCurrentAreaId());
  record('gate-to-area2', gateOk && areaNow === 2, `ゲート通過後の海域=${areaNow}`);
  await page.screenshot({ path: path.join(OUT, 'area2.png') });

  // ステージ3の接岸点へ操船して上陸
  const dock3 = await page.evaluate(() => {
    const L = window.getSailLayout();
    const p = L.ports.find(pp => pp.stageNo === 3);
    const a = L.areas.find(aa => aa.id === p.areaId);
    const dx = a.cx - p.x, dz = a.cz - p.z;
    const len = Math.hypot(dx, dz) || 1;
    const r = p.landRadius + 2.5;
    return { x: p.x + (dx / len) * r, z: p.z + (dz / len) * r, cx: p.x, cz: p.z };
  });
  await teleportBoat(dock3.x + (dock3.x - dock3.cx) * 1.6, dock3.z + (dock3.z - dock3.cz) * 1.6);
  const landed3 = await sailToward({ x: dock3.x, z: dock3.z }, 120000, true);
  record('landing-stage3', landed3, '第2海域でステージ3に上陸し、ステージに入った');
  await page.screenshot({ path: path.join(OUT, 'after-landing3.png') });

  await reloadAndContinue();
  const visited3 = await page.evaluate(() => window.isSailPortVisited(3));
  record('discovery-save3', visited3, `ステージ3の発見が保存された=${visited3}`);

  /* ===== 3. 海上釣り (第1海域の魚影スポット) ===== */
  await startSailingFromSelect();
  // リングの針は実時間で進むが、この環境では描画が ~1FPS まで落ちて針の DOM が
  // 1フレームで約290度進んでしまう。釣りの間だけ描画サイズを落として負荷を下げる
  await page.evaluate(() => {
    if (typeof islandRenderer !== 'undefined' && islandRenderer) {
      islandRenderer.setPixelRatio(1);
      islandRenderer.setSize(160, 100);
    }
  });
  await page.evaluate(() => {
    if (typeof window.addFishingBait === 'function' && window.baitCount < 40) window.addFishingBait(40 - window.baitCount);
  });
  const fishBefore = await page.evaluate(() => ({ fish: window.fishCount, bait: window.baitCount }));
  await teleportBoat(-40, -95);
  // 魚影の確認ダイアログが出るまで待つ
  async function waitFishPrompt(timeoutMs = 30000) {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > timeoutMs) return false;
      const s = await page.evaluate(() => {
        const msg = document.getElementById('generic-confirm-message');
        const yes = document.getElementById('btn-generic-confirm-yes');
        return { shown: !!yes && yes.getClientRects().length > 0, text: msg ? msg.textContent : '' };
      });
      if (s.shown && s.text.includes('魚影')) return true;
      if (s.shown) { // 別の確認 (帰港など) が出たら「いいえ」で流す
        await page.evaluate(() => document.getElementById('btn-generic-confirm-no').click());
        await sleep(600);
        continue;
      }
      await sleep(500);
    }
  }
  // あわせはタイミング勝負なので、逃げられたら誘い直して最大8回まで試す
  let fishPromptSeen = false;
  let fishWaitingSeen = false;
  let caught = false;
  for (let attempt = 0; attempt < 8 && !caught; attempt++) {
    const prompted = await waitFishPrompt();
    if (prompted) fishPromptSeen = true;
    if (!prompted) break;
    await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click());
    await sleep(600);
    // 釣り開始確認 (えさ消費の確認) が出たら「はい」
    const startPanel = await page.evaluate(() => {
      const p = document.getElementById('fishing-start-confirm-panel');
      return !!p && getComputedStyle(p).display !== 'none';
    });
    if (startPanel) {
      await page.evaluate(() => document.getElementById('btn-fishing-start-yes').click());
      await sleep(500);
    }
    if ((await page.evaluate(() => window.getSailSeaFishState())) === 'waiting') fishWaitingSeen = true;
    // あわせの仕掛けは「アタリ前」から置く。リングの開始時刻は「針要素が初めて
    // 見えたフレームのタイムスタンプ」と一致する (timing-ring.ts の startTime は
    // 初回 tick の now) ので、rAF でそれを掴み、ゾーン中央に針が来る実時刻を
    // 計算して setTimeout でクリックする。回転速度はゾーン幅から推定する
    // (通常 85度→1600ms / レア魚は幅が狭く速い)。針の DOM を見て押す方法は、
    // 低FPS環境では針が1フレームで約290度進むため使えない。
    await page.evaluate(() => {
      const w = { startTime: null, timer: null };
      window.__e2eRingWatch2 = w;
      const ang = (x, y) => { const a = Math.atan2(y - 54, x - 54) * 180 / Math.PI + 90; return (a % 360 + 360) % 360; };
      const loop = (ts) => {
        if (w.startTime === null) {
          const ptr = document.querySelector('.timing-ring-pointer');
          const zone = document.querySelector('.timing-ring-zone');
          if (ptr && zone) {
            const nums = (zone.getAttribute('d') || '').match(/-?\d+\.?\d*/g).map(Number);
            if (nums.length >= 9) {
              w.startTime = ts;
              const za = ang(nums[0], nums[1]);
              const ze = ang(nums[7], nums[8]);
              let sweep = ze - za; if (sweep <= 0) sweep += 360;
              const duration = sweep > 75 ? 1600 : (sweep >= 60 ? 1354 : 1169);
              const center = za + sweep / 2;
              const pressAt = ts + (center / 360) * duration;
              w.timer = setTimeout(() => {
                const box = document.getElementById('fishing-ring-box');
                if (box) box.click();
              }, Math.max(0, pressAt - performance.now()));
            }
          }
          requestAnimationFrame(loop);
          return;
        }
        if (ts - w.startTime < 5000) requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      setTimeout(() => { if (w.timer) clearTimeout(w.timer); }, 30000);
    });
    const biteT0 = Date.now();
    for (;;) {
      if (Date.now() - biteT0 > 45000) break;
      const st = await page.evaluate(() => window.getSailSeaFishState());
      const f = await page.evaluate(() => window.fishCount);
      if (f > fishBefore.fish) { caught = true; break; }
      if (st === 'idle' && Date.now() - biteT0 > 8000) break; // 逃げられた → 次の挑戦へ
      await sleep(250);
    }
  }
  // 描画サイズを戻す (リサイズイベントで本来の追従をさせる)
  await page.evaluate(() => { window.dispatchEvent(new Event('resize')); }).catch(() => {});
  record('fish-prompt', fishPromptSeen, '魚影スポットで釣りの誘いが出る');
  record('fish-waiting', fishWaitingSeen, '海上釣りが待機状態に入る');
  const fishAfter = await page.evaluate(() => ({ fish: window.fishCount, bait: window.baitCount }));
  record('fish-catch', caught && fishAfter.bait < fishBefore.bait,
    `魚 ${fishBefore.fish}→${fishAfter.fish} / えさ ${fishBefore.bait}→${fishAfter.bait} (消費された)`);
  await page.screenshot({ path: path.join(OUT, 'sea-fishing.png') });

  /* ===== 4. 第3海域: ステージ11の発見表示 / 第4海域の描画負荷 ===== */
  // ゲートを2つ通る (1→2→3)。船を各ゲートの手前に置いて東へ進む
  await sailThroughGate(112, -24, 150, -24, 2);
  await sailThroughGate(1112, 16, 1150, 16, 3);
  const area3 = await page.evaluate(() => window.getSailCurrentAreaId());
  record('gate-to-area3', area3 === 3, `第3海域への遷移=${area3}`);

  const hiddenBefore = await page.evaluate(() => window.sailIsStage11Visible());
  await teleportBoat(2096 - 45, 54 - 30); // ステージ11から約54先 (まだ見えない距離)
  await sleep(600);
  const hiddenFar = await page.evaluate(() => window.sailIsStage11Visible());
  await teleportBoat(2096 - 20, 54 - 12); // 約23先 (発見距離34の内側)
  let revealed = false;
  const rvT0 = Date.now();
  for (;;) {
    if (Date.now() - rvT0 > 20000) break;
    revealed = await page.evaluate(() => window.sailIsStage11Visible());
    if (revealed) break;
    await sleep(500);
  }
  record('stage11-reveal', !hiddenBefore && !hiddenFar && revealed,
    `遠景: 最初=${hiddenBefore} 遠く=${hiddenFar} 近づくと発見=${revealed}`);
  await page.screenshot({ path: path.join(OUT, 'stage11-revealed.png') });

  // ここでステージ12をクリア済みにして第4海域を開く (解放は実データとして保存し直す)。
  // 航行状態はセーブされない設計なので、保存してリロードすれば島に戻れる。
  await page.evaluate(() => {
    openedChestIds.add('stage-cleared:11');
    openedChestIds.add('stage-cleared:12');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no <= 13) s.unlocked = true; });
    saveGame(false);
  });
  await sleep(600);
  await reloadAndContinue();
  const seedB = await page.evaluate(() => ({
    visited12: window.isSailPortVisited(12),
    area4open: window.sailIsAreaOpen(window.getSailLayout().areas[3]),
  }));
  record('seed-backfill-12', seedB.visited12 && seedB.area4open,
    `ステージ12の補完=${seedB.visited12} 海域4開=${seedB.area4open}`);

  // ゲート (2126,-36) を通って第4海域へ。描画負荷を測る
  await startSailingFromSelect();
  await sailThroughGate(112, -24, 150, -24, 2);
  await sailThroughGate(1112, 16, 1150, 16, 3);
  await sailThroughGate(2112, -36, 2150, -36, 4);
  const area4 = await page.evaluate(() => window.getSailCurrentAreaId());
  record('gate-to-area4', area4 === 4, `第4海域への遷移=${area4}`);
  const perf4 = await page.evaluate(async () => {
    islandRenderer.info.autoReset = false;
    islandRenderer.info.reset();
    const t0 = performance.now();
    let frames = 0;
    await new Promise((resolve) => {
      const tick = () => { frames++; if (performance.now() - t0 < 2000) requestAnimationFrame(tick); else resolve(); };
      requestAnimationFrame(tick);
    });
    const calls = frames > 0 ? Math.round(islandRenderer.info.render.calls / frames) : 0;
    islandRenderer.info.autoReset = true;
    islandRenderer.info.reset();
    let visibleSeaObjects = 0;
    islandScene.traverse((o) => { if (o.name && o.name.startsWith('sailSea') && o.visible) o.traverse(() => { visibleSeaObjects++; }); });
    return { calls, fps: Math.round(frames / 2), visibleSeaObjects };
  });
  record('perf-area4', perf4.calls > 0, `第4海域 draw calls/フレーム≈${perf4.calls} / 表示中の海オブジェクト=${perf4.visibleSeaObjects} / FPS(swiftshader参考)=${perf4.fps}`);
  await page.screenshot({ path: path.join(OUT, 'area4.png') });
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
