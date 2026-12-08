#!/usr/bin/env node
/* =========================================================
   戦闘まわりの見た目検査 (2026/12/07 追加)

   目的: 実機報告の3件を再現・計測し、修正前後で比べられるようにする。
     1. 攻撃力↑の頭上アイコン(🔺)が大きく浮いて見える問題
        → アイコンのワールド寸法と頭からの距離を測る
     2. 味方が画面端で切れる問題 / ステージ11のボスが暗すぎる問題
        → 味方モデルの画面内範囲(NDC)と、ボス領域の平均輝度を測る
     3. タケオの顔の見え方 → 図鑑アイコン描画とフィールド撮影で確認する
   使い方:
     npm run build
     BV_PHASE=before node scripts/e2e-battle-visuals.mjs
     BV_PHASE=after  node scripts/e2e-battle-visuals.mjs
   出力: e2e-report/battle-visuals/<phase>/ にスクリーンショットと metrics.json
   このスクリプトは npm test には含めない(ブラウザが必要なため)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const PHASE = process.env.BV_PHASE || 'before';
const OUT = path.join(ROOT, 'e2e-report', 'device-fixes-verify');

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

const VIEWPORTS = [
  { name: 'pc', width: 1280, height: 720, mobile: false },
  { name: 'phone844', width: 844, height: 390, mobile: true },
  { name: 'phone740', width: 740, height: 360, mobile: true },
];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
// 高負荷環境では evaluate が長く詰まることがあるため、時間切れを付けて再試行できるようにする
function evT(page, fn, arg, ms = 120000) {
  return Promise.race([
    page.evaluate(fn, arg),
    sleep(ms).then(() => { throw new Error(`evaluate timeout (${ms}ms)`); }),
  ]);
}
const metrics = { phase: PHASE, runs: [] };

// 高負荷環境では Chromium の起動自体が180秒を超えることがあるため、長めの制限で再試行する
let browser = null;
for (let attempt = 0; attempt < 4 && !browser; attempt++) {
  try {
    browser = await chromium.launch({
      headless: !process.env.E2E_HEADED,
      executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
      timeout: 600000,
      args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
    });
  } catch (e) {
    console.error(`chromium launch failed (attempt ${attempt + 1}): ${String(e.message || e).slice(0, 200)}`);
    await sleep(10000);
  }
}
if (!browser) { console.error('chromium を起動できませんでした'); process.exit(2); }
await mkdir(OUT, { recursive: true });

async function bootToIsland(page) {
  const ev = (fn, arg) => evT(page, fn, arg);
  // フォント取得の待ちと、タイトル3Dプレビューの重さで起動が詰まるのを避ける
  // (SwiftShader+高負荷環境対策。e2e-gold-chest-overlap.mjs と同じ手当て)
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
  await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
  await page.addInitScript(() => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0,
      }));
    } catch (e) { /* noop */ }
  });
  let gotoErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 300000 });
      gotoErr = null;
      break;
    } catch (e) { gotoErr = e; await sleep(3000); }
  }
  if (gotoErr) throw gotoErr;
  await page.waitForFunction(() => typeof window.renderPartyRoster === 'function' && typeof ENEMY_TYPES !== 'undefined', null, { timeout: 900000 });
  await sleep(1200);
  await ev(() => document.getElementById('btn-title-new')?.click());
  for (let i = 0; i < 1200; i++) {
    const st = await ev(() => {
      const start = document.getElementById('btn-appearance-start');
      const rect = start?.getBoundingClientRect();
      return {
        confirm: window.confirmDialogOpen === true,
        startReady: !!start && !!rect && rect.width > 0 && rect.height > 0 && getComputedStyle(start).display !== 'none',
        titleNew: !!document.getElementById('btn-title-new'),
      };
    }).catch(() => ({ confirm: false, startReady: false }));
    if (i % 20 === 0) console.log(`  [boot] appearance-wait ${i} ${JSON.stringify(st)}`);
    if (st.startReady) break;
    if (st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
    await sleep(500);
  }
  await ev(() => document.getElementById('btn-appearance-start')?.click());
  const t0 = Date.now();
  let lastLog = 0;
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
    })).catch(() => null);
    if (Date.now() - lastLog > 60000) { lastLog = Date.now(); console.log(`  [boot] island-wait ${Math.round((Date.now() - t0) / 1000)}s ${JSON.stringify(s)}`); }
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
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(900);
  // ログインボーナスを閉じる
  await evT(page, () => { document.querySelector('#login-bonus-modal .modal-close, #btn-login-bonus-close')?.click(); }).catch(() => {});
  await evT(page, () => {
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.seenTakeoBattlePractice = true;
    storyFlags.seenTakeoFirstBattleAdvice = true;
    storyFlags.seenNutritionTutorial = true;
    storyFlags.seenTakeoAdviceAllOut = true;
    storyFlags.seenBossIntro_stage9 = true;
    storyFlags.seenBossIntro_stage11 = true;
  });
  await sleep(400);
}

async function setupParty(page) {
  return evT(page, () => {
    const mk = (t, lv) => ({
      name: t.name, isTrainer: false, element: t.element || 'light', typeRef: t,
      skillProfile: t.skillProfile || null, level: lv, exp: 0,
      hp: 420, maxHp: 420, atk: 62, rarity: t.rarity || 3,
      equips: { 頭: null, 服: null, 足: null }, mp: 60, maxMp: 60,
    });
    party.length = 0;
    const wanted = ['板チョコ', 'ビターチョコドロップ', 'ぷにあくあ'];
    for (const n of wanted) {
      const t = ENEMY_TYPES.find(x => x && x.name === n);
      if (t) party.push(mk(t, 31));
    }
    let i = 3;
    while (party.length < 3 && i < ENEMY_TYPES.length) {
      const t = ENEMY_TYPES[i++];
      if (t && t.name && !party.some(p => p.name === t.name)) party.push(mk(t, 31));
    }
    // 2026/12/08 検証用: 実機の5人編成は主人公+仲間3+タケオ(ゲスト)。
    // タケオをパーティにも入れるとゲストと二重に出て6人になるため、ここでは入れない
    TRAINER.level = 31; TRAINER.maxHp = 420; TRAINER.hp = 420; TRAINER.atk = 62;
    return { party: party.map(p => p.name), fighters: window.getAllFighters().map(f => f.name) };
  });
}

async function waitCommandReady(page, timeoutMs = 300000) {
  const t0 = Date.now();
  for (;;) {
    const s = await evT(page, () => {
      const b = document.getElementById('btn-normal-atk');
      return {
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        inBattle: typeof battleState !== 'undefined' && !!battleState,
        enemies: (typeof battleState !== 'undefined' && battleState) ? battleState.enemies.map(e => e.type?.name) : [],
        ready: !!b && b.offsetParent !== null && !b.disabled,
        practice: typeof battleTutorialPracticeActive !== 'undefined' ? battleTutorialPracticeActive : null,
      };
    });
    if (s.inBattle && s.ready) return s;
    if (Date.now() - t0 > timeoutMs) throw new Error('コマンド選択にならない: ' + JSON.stringify(s));
    if (s.dlg) { await evT(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
    if (s.practice) {
      await evT(page, () => {
        for (const sel of ['#btn-normal-atk', '#btn-skill', '#btn-item', '#btn-defend']) {
          const b = document.querySelector(sel);
          if (b && !b.disabled && b.offsetParent !== null) { b.click(); return; }
        }
      });
      await sleep(800);
      continue;
    }
    await sleep(500);
  }
}

const MEASURE_JS = () => {
  const cam = window.battleCamera;
  cam.updateMatrixWorld(true);
  const boxNDC = (obj) => {
    const b = new THREE.Box3().setFromObject(obj);
    if (b.isEmpty()) return null;
    const cs = [];
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
      const p = new THREE.Vector3(x, y, z).project(cam);
      cs.push(p);
    }
    return {
      minX: Math.min(...cs.map(c => c.x)), maxX: Math.max(...cs.map(c => c.x)),
      minY: Math.min(...cs.map(c => c.y)), maxY: Math.max(...cs.map(c => c.y)),
      worldMin: { x: b.min.x, y: b.min.y, z: b.min.z }, worldMax: { x: b.max.x, y: b.max.y, z: b.max.z },
    };
  };
  const allies = (window.allyModels || []).map(m => {
    const icon = m.userData.statusOverheadIcon || null;
    let iconInfo = null;
    let headTopY = null;
    if (icon) {
      m.remove(icon);
      const b0 = new THREE.Box3().setFromObject(m);
      headTopY = b0.isEmpty() ? null : b0.max.y;
      m.add(icon);
      const wp = new THREE.Vector3(); icon.getWorldPosition(wp);
      const ws = new THREE.Vector3(); icon.getWorldScale(ws);
      iconInfo = {
        emoji: m.userData.statusOverheadEmoji || '',
        worldSize: ws.x,
        centerY: wp.y,
        gapAboveHead: headTopY === null ? null : (wp.y - ws.x / 2) - headTopY,
      };
    }
    return {
      name: m.userData.fighter?.name || '?',
      baseX: m.userData.baseX, baseScale: m.userData.baseScale,
      ndc: boxNDC(m), icon: iconInfo,
    };
  });
  const enemies = (window.enemyBattleModels || []).map(m => ({
    name: m.userData.bossName || m.userData.enemy?.type?.name || '?',
    ndc: boxNDC(m),
  }));
  return {
    cameraMode: window.battleCameraMode || null,
    cameraPos: { x: cam.position.x, y: cam.position.y, z: cam.position.z },
    fov: cam.fov, aspect: cam.aspect,
    allies, enemies,
  };
};

async function luminanceOfRect(page, pngBase64, ndc) {
  return evT(page, async ({ b64, ndc }) => {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/png;base64,' + b64; });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    // NDC は戦闘キャンバス基準。スクリーンショット全体ではなくキャンバスの矩形へ写す
    const cv = (window.battleRenderer && window.battleRenderer.domElement) || document.getElementById('battle-canvas');
    const cr = cv ? cv.getBoundingClientRect() : { left: 0, top: 0, width: c.width, height: c.height };
    const px = (nx) => Math.round(cr.left + (nx + 1) / 2 * cr.width);
    const py = (ny) => Math.round(cr.top + (1 - ny) / 2 * cr.height);
    const x0 = Math.max(0, px(ndc.minX)), x1 = Math.min(c.width, px(ndc.maxX));
    const y0 = Math.max(0, py(ndc.maxY)), y1 = Math.min(c.height, py(ndc.minY));
    const mean = (ax0, ay0, ax1, ay1) => {
      if (ax1 <= ax0 || ay1 <= ay0) return null;
      const d = ctx.getImageData(ax0, ay0, ax1 - ax0, ay1 - ay0).data;
      let s = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; n++; }
      return n ? s / n : null;
    };
    const boss = mean(x0, y0, x1, y1);
    // ボス本体の中心部(矩形の内側40%)の明るさ。矩形全体は地面や影も含むため併記する
    const cx0 = Math.round(x0 + (x1 - x0) * 0.3), cx1 = Math.round(x0 + (x1 - x0) * 0.7);
    const cy0 = Math.round(y0 + (y1 - y0) * 0.3), cy1 = Math.round(y0 + (y1 - y0) * 0.7);
    const bossCenter = mean(cx0, cy0, cx1, cy1);
    // 周囲(ボス矩形の外側リング)を背景の明るさとする
    const mx = Math.round((x1 - x0) * 0.35), my = Math.round((y1 - y0) * 0.35);
    const ringParts = [
      mean(Math.max(0, x0 - mx), y0, x0, y1), mean(x1, y0, Math.min(c.width, x1 + mx), y1),
      mean(x0, Math.max(0, y0 - my), x1, y0), mean(x0, y1, x1, Math.min(c.height, y1 + my)),
    ].filter(v => v !== null);
    const bg = ringParts.length ? ringParts.reduce((a, b) => a + b, 0) / ringParts.length : null;
    return { bossLuminance: boss, bossCenterLuminance: bossCenter, bgLuminance: bg, contrast: (boss !== null && bg !== null) ? boss - bg : null, centerContrast: (bossCenter !== null && bg !== null) ? bossCenter - bg : null, rect: { x0, y0, x1, y1, w: c.width, h: c.height } };
  }, { b64: pngBase64, ndc }, 240000);
}

async function runBattleScenario(page, vpName, stageNo, label) {
  const run = { viewport: vpName, stage: stageNo, label, shots: [], measures: {} };
  await evT(page, (s) => { reloadCurrentStage(s); }, stageNo);
  await sleep(2500);
  const bossInfo = await evT(page, (stageNo) => {
    let boss = enemies.find(e => e.isBoss && e.alive);
    // フィールドにボスがいないステージ(11のおにぎりロード等)は ENEMY_TYPES からボスを作る
    if (!boss) {
      const bossNames = { 9: 'カニロード', 11: 'おにぎりロード' };
      const name = bossNames[stageNo];
      const type = name && typeof ENEMY_TYPES !== 'undefined' ? ENEMY_TYPES.find(t => t && t.name === name) : null;
      if (type) {
        const hp = Math.max(100, type.baseHp || 100);
        boss = { type, hp, maxHp: hp, alive: true, isBoss: true, mesh: null, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false };
      }
    }
    if (!boss) boss = enemies.find(e => e.alive);
    if (!boss) return null;
    if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
    startBattle(boss);
    return { name: boss.type?.name, isBoss: !!boss.isBoss };
  }, stageNo);
  run.boss = bossInfo;
  await waitCommandReady(page);
  // ボス登場の会話が後から始まることがあるので、会話が閉じてコマンドに戻るまで送る
  {
    const t0 = Date.now();
    for (;;) {
      const s = await evT(page, () => ({
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        ready: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && b.offsetParent !== null && !b.disabled; })(),
      })).catch(() => ({ dlg: false, ready: false }));
      if (!s.dlg && s.ready) break;
      if (Date.now() - t0 > 300000) break;
      if (s.dlg) await evT(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      await sleep(400);
    }
  }
  await sleep(1200);
  // 全員に攻撃力↑・会心↑を付けて頭上アイコンを出す(実機報告の状態)
  await evT(page, () => {
    window.getAllFighters().forEach(f => {
      f.atkBuffTurns = 3; f.atkBuffMult = 1.25; f.critBuffTurns = 3; f.critBuffPct = 0.25;
      if (typeof window.updateStatusOverheadIcon === 'function') window.updateStatusOverheadIcon(f);
    });
  });
  // アイコンが実際に付くまで待つ(付かない場合はその旨を記録する)
  {
    const t0 = Date.now();
    for (;;) {
      const n = await evT(page, () => (window.allyModels || []).filter(m => m.userData && m.userData.statusOverheadIcon).length).catch(() => 0);
      run.iconsPresent = n;
      if (n > 0) break;
      if (Date.now() - t0 > 90000) break;
      await sleep(1000);
    }
  }
  await sleep(1500);

  const shot = async (name) => {
    const file = `${vpName}-${label}-${name}.png`;
    const buf = await page.screenshot({ path: path.join(OUT, file), timeout: 300000 });
    run.shots.push(file);
    return buf.toString('base64');
  };

  // コマンドカメラ(現在の行動者ごと)
  const fighters = await evT(page, () => window.getAllFighters().map(f => f.name));
  run.measures.command = [];
  for (let i = 0; i < fighters.length; i++) {
    await evT(page, (idx) => {
      const f = window.getAllFighters()[idx];
      if (f && typeof window.setAllyCommandTurn === 'function') window.setAllyCommandTurn(f);
      if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('command');
    }, i);
    await sleep(1100);
    const m = await evT(page, MEASURE_JS, undefined, 240000);
    run.measures.command.push({ actor: fighters[i], ...m });
    if (i === 1) await shot('command');
  }
  // 待機カメラ
  await evT(page, () => { if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('idle'); });
  await sleep(1300);
  run.measures.idle = await evT(page, MEASURE_JS, undefined, 240000);
  const idleB64 = await shot('idle');
  // ボス領域の輝度(待機カメラの画で測る)
  const bossNdc = run.measures.idle.enemies[0]?.ndc;
  if (bossNdc) run.bossLuminance = await luminanceOfRect(page, idleB64, bossNdc);
  metrics.runs.push(run);
  return run;
}

async function takeoShots(page, vpName) {
  const run = { viewport: vpName, label: 'takeo', shots: [], icons: {} };
  // 図鑑アイコン描画(正面寄りのモデル描画)で顔を見る
  const icons = await evT(page, () => {
    const out = {};
    try {
      if (typeof getMonsterTypeIconUrl === 'function' && typeof buildTakeoNPC === 'function') {
        out.takeo = getMonsterTypeIconUrl({ name: 'タケオ', build: buildTakeoNPC }, false);
      }
    } catch (e) { out.takeoError = String(e).slice(0, 200); }
    try {
      if (typeof getMonsterTypeIconUrl === 'function' && typeof buildTrainerModel === 'function') {
        out.hero = getMonsterTypeIconUrl({ name: 'あなた', build: buildTrainerModel }, false);
      }
    } catch (e) { out.heroError = String(e).slice(0, 200); }
    return out;
  }).catch(e => ({ error: String(e).slice(0, 200) }));
  for (const [k, v] of Object.entries(icons)) {
    if (typeof v === 'string' && v.startsWith('data:image')) {
      const file = `${vpName}-takeo-icon-${k}.png`;
      await writeFile(path.join(OUT, file), Buffer.from(v.split(',')[1], 'base64'));
      run.shots.push(file);
    } else if (v) run.icons[k] = v;
  }
  // フィールドでタケオの近くに立って撮影(実機報告の角度に寄せる)
  const placed = await evT(page, () => {
    try {
      const npc = (typeof takeoNPC !== 'undefined') ? takeoNPC : null;
      if (!npc || typeof islandPlayer === 'undefined' || !islandPlayer) return false;
      const p = npc.position;
      islandPlayer.position.set(p.x + 1.6, p.y, p.z + 2.2);
      islandPlayer.rotation.y = Math.atan2(p.x - islandPlayer.position.x, p.z - islandPlayer.position.z);
      npc.rotation.y = Math.atan2(islandPlayer.position.x - p.x, islandPlayer.position.z - p.z);
      return true;
    } catch (e) { return false; }
  });
  if (placed) {
    await sleep(1200);
    const file = `${vpName}-takeo-field.png`;
    await page.screenshot({ path: path.join(OUT, file), timeout: 300000 });
    run.shots.push(file);
  }
  metrics.runs.push(run);
}

/** 戦闘を終わらせてフィールドへ戻す(敵を倒して、結果・会話・宝箱の表示を送る) */
async function endBattle(page) {
  await evT(page, () => {
    if (typeof battleState !== 'undefined' && battleState) {
      battleState.enemies.forEach(e => { e.hp = 0; });
    }
  }).catch(() => {});
  const t0 = Date.now();
  for (;;) {
    const s = await evT(page, () => ({
      inBattle: typeof battleState !== 'undefined' && !!battleState,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
    })).catch(() => ({ inBattle: false, dlg: false }));
    if (!s.inBattle && !s.dlg) break;
    if (Date.now() - t0 > 300000) throw new Error('戦闘を終われない');
    await evT(page, () => {
      if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
      // 結果・宝箱などのモーダルは、見えているボタンを押して送る
      const btns = [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null && !b.disabled);
      const target = btns.find(b => /とじる|OK|すすむ|つぎへ|もどる/.test(b.textContent || ''));
      if (target) target.click();
    }).catch(() => {});
    await sleep(700);
  }
  await sleep(1200);
}


const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail ?? null });
  console.log(`${ok ? '[PASS]' : '[FAIL]'} ${name}${detail ? ' :: ' + detail : ''}`);
}
const rectOf = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
const overlap = (a, b) => a && b && a.x < b.right && b.x < a.right && a.y < b.bottom && b.y < a.bottom;

async function measureCards(page, vpName) {
  const m = await evT(page, () => {
    const R = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
    const cards = [...document.querySelectorAll('#ally-hp-list .ally-card')];
    const cardData = cards.map((c) => {
      const name = c.querySelector('.ally-card-name');
      const badges = [...c.querySelectorAll('.status-badge')];
      return {
        rect: R(c),
        name: name ? name.textContent : null,
        nameRect: R(name),
        nameScrollW: name ? name.scrollWidth : null,
        nameClientW: name ? name.clientWidth : null,
        badges: badges.map((b) => ({ text: b.textContent, rect: R(b) })),
      };
    });
    return {
      vw: window.innerWidth, vh: window.innerHeight,
      cards: cardData,
      listRect: R(document.getElementById('ally-hp-list')),
      turnRect: R(document.getElementById('battle-turn-order')),
      turnItems: [...document.querySelectorAll('#battle-turn-order .turn-order-item')].map((el) => el.textContent.trim().slice(0, 20)),
      enemyHpRect: R(document.getElementById('enemy-hpbar')),
      enemyNameRect: R(document.getElementById('enemy-name')),
      targetRect: R(document.getElementById('enemy-target-row')),
      btnRect: R(document.getElementById('btn-normal-atk')),
      bottomBarRect: R(document.getElementById('battle-bottom-bar')),
    };
  });
  check(`${vpName}: 味方カードが5枚ある`, m.cards.length === 5, `count=${m.cards.length}`);
  if (m.cards.length) {
    const tops = m.cards.map((c) => Math.round(c.rect.y));
    // 行動中のカードは translateY(-4px) で少し浮く仕様なので、その分は許容する
    check(`${vpName}: カードが1行に並ぶ(折り返しなし)`, Math.max(...tops) - Math.min(...tops) <= 8, `tops=${tops.join(',')}`);
    const badgeOut = [];
    m.cards.forEach((c, i) => c.badges.forEach((b) => {
      if (b.rect.x < c.rect.x - 1 || b.rect.right > c.rect.right + 1 || b.rect.y < c.rect.y - 1 || b.rect.bottom > c.rect.bottom + 1) badgeOut.push(`${i}:${b.text}`);
    }));
    check(`${vpName}: バフバッジがカードからはみ出さない`, badgeOut.length === 0, badgeOut.join(' ') || `badges=${m.cards.map((c) => c.badges.length).join(',')}`);
    const nameOut = m.cards.filter((c) => c.nameRect && (c.nameRect.right > c.rect.right + 1 || c.nameRect.x < c.rect.x - 1)).map((c) => c.name);
    check(`${vpName}: 名前がカードからはみ出さない`, nameOut.length === 0, nameOut.join(' ') || 'ok');
  }
  check(`${vpName}: 行動順(NOW/NEXT)がカード列と重ならない`, !overlap(m.turnRect, m.listRect), JSON.stringify({ turn: m.turnRect, list: m.listRect }));
  check(`${vpName}: 敵HPバーが見えてカード列と重ならない`, !!m.enemyHpRect && m.enemyHpRect.w > 0 && !overlap(m.enemyHpRect, m.listRect), JSON.stringify(m.enemyHpRect));
  check(`${vpName}: コマンドボタンが画面内にある`, !!m.btnRect && m.btnRect.bottom <= m.vh + 1 && m.btnRect.w > 0, JSON.stringify(m.btnRect));
  check(`${vpName}: 下部バーが画面内に収まる`, !!m.bottomBarRect && m.bottomBarRect.bottom <= m.vh + 1, JSON.stringify(m.bottomBarRect));
  await page.screenshot({ path: path.join(OUT, `cards-${vpName}.png`) }).catch(() => {});
  return m;
}

async function startBossBattle(page, stageNo) {
  await evT(page, (s) => { reloadCurrentStage(s); }, stageNo);
  await sleep(2500);
  await evT(page, (stageNo) => {
    let boss = enemies.find(e => e.isBoss && e.alive);
    if (!boss) {
      const bossNames = { 9: 'カニロード', 11: 'おにぎりロード' };
      const name = bossNames[stageNo];
      const type = name ? ENEMY_TYPES.find(t => t && t.name === name) : null;
      if (type) {
        const hp = Math.max(100, type.baseHp || 100);
        boss = { type, hp, maxHp: hp, alive: true, isBoss: true, mesh: null, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false };
      }
    }
    if (!boss) boss = enemies.find(e => e.alive);
    if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
    startBattle(boss);
  }, stageNo);
  await waitCommandReady(page);
  const t0 = Date.now();
  for (;;) {
    const s = await evT(page, () => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      ready: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && b.offsetParent !== null && !b.disabled; })(),
    })).catch(() => ({ dlg: false, ready: false }));
    if (!s.dlg && s.ready) break;
    if (Date.now() - t0 > 300000) break;
    if (s.dlg) await evT(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    await sleep(400);
  }
  await sleep(1000);
}

{
  const ctx = await browser.newContext({
    viewport: { width: VIEWPORTS[0].width, height: VIEWPORTS[0].height },
    serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e.message || e).slice(0, 200)));
  await bootToIsland(page);
  console.log('[boot] island reached');

  // 島の確認: きなこヒントが無い / 採集NPCは南西 / 街灯グローは空
  const island = await evT(page, () => ({
    kinakoHint: !!document.getElementById('kinako-talk-hint'),
    foragePos: window.FORAGE_NPC_POS || null,
  }));
  check('島: きなこの会話ヒント要素が無い', island.kinakoHint === false);
  check('島: 採集NPCが南西(-4.6,-4.6)にいる', island.foragePos && island.foragePos.x === -4.6 && island.foragePos.z === -4.6, JSON.stringify(island.foragePos));
  await page.screenshot({ path: path.join(OUT, 'island-pc.png') }).catch(() => {});

  const partyInfo = await setupParty(page);
  console.log(`party: ${JSON.stringify(partyInfo)}`);
  check('編成: 戦闘前は主人公+仲間3(タケオは戦闘でゲスト参加)', partyInfo.fighters.length === 4, JSON.stringify(partyInfo.fighters));

  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height }).catch(() => {});
    await sleep(800);
    try {
      await startBossBattle(page, 9);
      await evT(page, () => {
        window.getAllFighters().forEach(f => {
          f.atkBuffTurns = 3; f.atkBuffMult = 1.25;
          f.defBuffTurns = 2; f.defBuffMult = 1.2;
          f.spdBuffTurns = 3; f.spdBuffMult = 1.2;
          f.critBuffTurns = 3; f.critBuffPct = 0.25;
        });
        if (typeof window.updateAllyHpList === 'function') window.updateAllyHpList();
      });
      await sleep(1500);
      await measureCards(page, vp.name);
    } catch (e) {
      check(`${vp.name}: 戦闘カード計測`, false, String(e.message || e).slice(0, 300));
    }
    await endBattle(page).catch(() => {});
  }

  // チュートリアルの枠: UI変更後も対象ボタンに枠が合っているか(スマホ横持ち)
  await page.setViewportSize({ width: 844, height: 390 }).catch(() => {});
  try {
    await startBossBattle(page, 9);
    await evT(page, () => { if (typeof window.startBattleTutorialPractice === 'function') window.startBattleTutorialPractice(); });
    await sleep(900);
    const ringCheck = async (selector) => evT(page, (sel) => {
      const ring = document.getElementById('takeo-tutorial-ring');
      const target = document.querySelector(sel);
      if (!ring || !target) return { sel, ok: false, why: 'missing' };
      const rr = ring.getBoundingClientRect(); const tr = target.getBoundingClientRect();
      const contains = rr.left <= tr.left + 1 && rr.top <= tr.top + 1 && rr.right >= tr.right - 1 && rr.bottom >= tr.bottom - 1;
      const tight = (tr.left - rr.left) <= 8 && (tr.top - rr.top) <= 8;
      return { sel, ok: contains && tight && ring.classList.contains('active'), ring: { x: Math.round(rr.x), y: Math.round(rr.y), w: Math.round(rr.width), h: Math.round(rr.height) }, target: { x: Math.round(tr.x), y: Math.round(tr.y), w: Math.round(tr.width), h: Math.round(tr.height) } };
    }, selector);
    const step1 = await ringCheck('#btn-normal-atk');
    check('チュートリアル: 実習の枠が「こうげき」に合う', step1.ok === true, JSON.stringify(step1));
    await page.screenshot({ path: path.join(OUT, 'tutorial-ring.png') }).catch(() => {});
    // 実クリックで進める: こうげき → とくぎ(パネルが開く間は枠が消える) → とじる → アイテム → ぼうぎょ
    const ringActive = () => evT(page, () => {
      const ring = document.getElementById('takeo-tutorial-ring');
      return !!(ring && ring.classList.contains('active'));
    });
    const waitRingOn = async (sel, timeoutMs = 60000) => {
      const t0 = Date.now();
      for (;;) {
        const r = await ringCheck(sel).catch(() => ({ ok: false }));
        if (r.ok) return r;
        if (Date.now() - t0 > timeoutMs) return r;
        await sleep(500);
      }
    };
    await page.click('#btn-normal-atk').catch(() => {});
    await sleep(800);
    await page.click('.enemy-target-chip').catch(() => {}); // 対象選択が出たら敵を選んで進める
    const step2 = await waitRingOn('#btn-skill');
    check('チュートリアル: 枠が「とくぎ」に移る', step2.ok === true, JSON.stringify(step2));
    await page.click('#btn-skill').catch(() => {});
    await sleep(1200);
    const panelOpen = await evT(page, () => {
      const p = document.getElementById('skill-panel');
      return !!(p && p.style.display === 'flex');
    });
    check('チュートリアル: とくぎパネルが開く', panelOpen === true, '');
    check('チュートリアル: パネルが開いている間は枠が消える', (await ringActive()) === false, '');
    await page.screenshot({ path: path.join(OUT, 'tutorial-skill-panel.png') }).catch(() => {});
    await page.click('#btn-skill-close').catch(() => {});
    const step3 = await waitRingOn('#btn-item');
    check('チュートリアル: とじたら枠が「アイテム」に出る', step3.ok === true, JSON.stringify(step3));
    await page.click('#btn-item').catch(() => {});
    await sleep(1200);
    check('チュートリアル: アイテムパネル中も枠が消える', (await ringActive()) === false, '');
    await page.click('#btn-item-close').catch(() => {});
    const step4 = await waitRingOn('#btn-defend');
    check('チュートリアル: 枠が「ぼうぎょ」に出る', step4.ok === true, JSON.stringify(step4));
    await page.click('#btn-defend').catch(() => {});
    await sleep(1500);
    const finished = await evT(page, () => {
      const hint = document.getElementById('battle-tutorial-hint');
      return !!(hint && hint.style.display === 'none');
    });
    check('チュートリアル: 実習が完了する', finished === true, '');
  } catch (e) {
    check('チュートリアル: 枠の確認', false, String(e.message || e).slice(0, 300));
  }
  await endBattle(page).catch(() => {});

  // 総攻撃ボタンの置き場所: PCはコマンドの下、スマホは胃袋パネルの中
  try {
    await page.setViewportSize({ width: 1280, height: 720 }).catch(() => {});
    await startBossBattle(page, 9);
    await evT(page, () => { if (typeof window.updateNutritionBattleUI === 'function') window.updateNutritionBattleUI(); });
    await sleep(1200);
    const pcPlace = await evT(page, () => {
      const wrap = document.querySelector('.nutrition-allout-wrap');
      const actions = document.getElementById('battle-actions');
      const run = document.getElementById('btn-run');
      const panel = document.getElementById('battle-nutrition-feedback');
      if (!wrap || !actions) return { ok: false, why: 'missing' };
      const wr = wrap.getBoundingClientRect(); const rr = run ? run.getBoundingClientRect() : null;
      const pr = panel ? panel.getBoundingClientRect() : null;
      const overlapPanel = pr ? (wr.left < pr.right && wr.right > pr.left && wr.top < pr.bottom && wr.bottom > pr.top) : false;
      return {
        ok: wrap.parentElement === actions && wr.bottom <= window.innerHeight && !overlapPanel,
        parent: wrap.parentElement ? wrap.parentElement.id : '',
        wrap: { x: Math.round(wr.x), y: Math.round(wr.y), w: Math.round(wr.width), h: Math.round(wr.height) },
        runBottom: rr ? Math.round(rr.bottom) : null, overlapPanel,
      };
    });
    check('総攻撃: PCではコマンド列の下にある', pcPlace.ok === true, JSON.stringify(pcPlace));
    await page.screenshot({ path: path.join(OUT, 'allout-pc.png') }).catch(() => {});
    await page.setViewportSize({ width: 844, height: 390 }).catch(() => {});
    await sleep(800);
    const phonePlace = await evT(page, () => {
      const wrap = document.querySelector('.nutrition-allout-wrap');
      return wrap && wrap.parentElement ? wrap.parentElement.id : '';
    });
    check('総攻撃: スマホでは胃袋パネルの中にある', phonePlace === 'battle-nutrition-feedback', String(phonePlace));
  } catch (e) {
    check('総攻撃: 置き場所の確認', false, String(e.message || e).slice(0, 300));
  }
  await endBattle(page).catch(() => {});

  // 階段とゲートの分離: 3Dモデルとロード画面
  try {
    await page.setViewportSize({ width: 1280, height: 720 }).catch(() => {});
    const gateInfo = await evT(page, () => {
      if (typeof window.buildStairsGate !== 'function') return { ok: false, why: 'no builder' };
      const g = window.buildStairsGate();
      const parts = [];
      g.traverse((c) => {
        if (!c.geometry) return;
        const p = c.geometry.parameters || {};
        const hex = c.material && c.material.color ? c.material.color.getHex() : -1;
        parts.push({ type: c.geometry.type, w: p.width, h: p.height, d: p.depth, x: c.position.x, y: c.position.y, z: c.position.z, hex });
      });
      const portal = parts.find((p) => p.type === 'PlaneGeometry');
      const landing = parts.find((p) => p.type === 'BoxGeometry' && Math.abs(p.z + 1.25) < 0.01 && p.h === 2.5);
      const gatePosts = parts.filter((p) => p.type === 'BoxGeometry' && Math.abs(p.z + 1.6) < 0.01 && p.h === 2.2);
      const bluePlate = parts.some((p) => p.hex === 0x3fa0c8);
      const steps = parts.filter((p) => p.type === 'BoxGeometry' && p.w === 2.2 && p.d === 0.4);
      return { ok: !!portal && !!landing && gatePosts.length === 2 && !bluePlate && steps.length === 5, portal: !!portal, landing: !!landing, gatePosts: gatePosts.length, bluePlate, steps: steps.length };
    });
    check('階段: 段・踊り場・ゲートが分かれている', gateInfo.ok === true, JSON.stringify(gateInfo));
    await evT(page, () => { reloadCurrentStage(1); });
    await sleep(2500);
    await evT(page, () => {
      const g = window.buildStairsGate();
      const p = window.player;
      g.position.set(p.position.x, 0, p.position.z - 7);
      window.scene.add(g);
      window.__stairsProbe = g;
    });
    await sleep(1500);
    await page.screenshot({ path: path.join(OUT, 'stairs-gate.png') }).catch(() => {});
    await evT(page, () => { if (window.__stairsProbe) { window.scene.remove(window.__stairsProbe); window.__stairsProbe = null; } });
    await evT(page, () => { if (typeof window.showTransitionLoading === 'function') window.showTransitionLoading('stairs'); });
    await sleep(1200);
    const loadArt = await evT(page, () => {
      const st = document.querySelector('.scene-transition-stairs');
      const gt = document.querySelector('.scene-transition-gate');
      if (!st || !gt) return { ok: false, why: 'missing' };
      const sr = st.getBoundingClientRect(); const gr = gt.getBoundingClientRect();
      const visible = getComputedStyle(st).display !== 'none' && getComputedStyle(gt).display !== 'none';
      const gateAbove = gr.bottom <= sr.top + 4;
      return { ok: visible && gateAbove, visible, gateAbove, stairs: { y: Math.round(sr.y), h: Math.round(sr.height) }, gate: { y: Math.round(gr.y), h: Math.round(gr.height) } };
    });
    check('ロード画面: 階段とゲートが分かれて描かれる', loadArt.ok === true, JSON.stringify(loadArt));
    await page.screenshot({ path: path.join(OUT, 'loading-stairs.png') }).catch(() => {});
    await evT(page, () => { if (typeof window.hideTransitionLoading === 'function') window.hideTransitionLoading(); });
    await sleep(800);
  } catch (e) {
    check('階段とゲートの分離', false, String(e.message || e).slice(0, 300));
  }

  // 海の戦闘: カビ船員3種(新種)で戦闘が組めるか
  await page.setViewportSize({ width: 1280, height: 720 }).catch(() => {});
  try {
    await evT(page, () => { reloadCurrentStage(9); });
    await sleep(2000);
    const sea = await evT(page, () => {
      const idxs = [77, 78, 79];
      const partyTypes = idxs.map(i => ENEMY_TYPES[i]);
      const lead = partyTypes[0];
      const hp = (typeof window.scaleEnemyHp === 'function') ? window.scaleEnemyHp(lead.baseHp) : lead.baseHp;
      const enemy = {
        type: lead, hp, maxHp: hp, alive: true, isBoss: false, mesh: null,
        atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
        isSeaEncounter: true, seaParty: partyTypes, seaAreaId: 3, isBigSeaShip: false,
        displayLevel: 41,
      };
      if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
      startBattle(enemy);
      return true;
    });
    await waitCommandReady(page);
    await sleep(1500);
    const seaState = await evT(page, () => ({
      enemies: battleState ? battleState.enemies.map(e => e.type.name) : [],
      meshes: battleState ? battleState.enemies.map(e => !!(typeof window.enemyMeshFor === 'function' && window.enemyMeshFor(e))) : [],
    }));
    check('海戦: 敵がカビ船員3種で組まれる', JSON.stringify(seaState.enemies) === JSON.stringify(['カビもち甲板員', 'カビきのこ航海士', 'カビケーキ調理長']), JSON.stringify(seaState.enemies));
    check('海戦: 新種3体のモデルが生成される', seaState.meshes.every(Boolean), JSON.stringify(seaState.meshes));
    await page.screenshot({ path: path.join(OUT, 'sea-mold-battle.png') }).catch(() => {});
  } catch (e) {
    check('海戦: カビ船員3種の戦闘', false, String(e.message || e).slice(0, 300));
  }
  await endBattle(page).catch(() => {});

  // 最終ボス第二形態: 演出つきで発動するか
  try {
    await evT(page, () => { reloadCurrentStage(17); });
    await sleep(2500);
    await evT(page, () => {
      const type = ENEMY_TYPES[54];
      const hp = Math.max(100, type.baseHp || 100);
      const boss = { type, hp, maxHp: hp, alive: true, isBoss: true, mesh: null, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false, enemyTypeIdx: 54 };
      if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
      startBattle(boss);
    });
    await waitCommandReady(page);
    const t0 = Date.now();
    for (;;) {
      const s = await evT(page, () => ({
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        ready: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && b.offsetParent !== null && !b.disabled; })(),
      })).catch(() => ({ dlg: false, ready: false }));
      if (!s.dlg && s.ready) break;
      if (Date.now() - t0 > 300000) break;
      if (s.dlg) await evT(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      await sleep(400);
    }
    await evT(page, () => {
      window.__p2Status = [];
      window.__battleStatusSink = (msg) => { window.__p2Status.push(String(msg)); };
      const e = battleState.enemies[0];
      if (typeof e.enemyTypeIdx !== 'number') e.enemyTypeIdx = 54;
      e.hp = 0; e.alive = true;
      window.maybeTriggerBossPhase2(e);
    });
    await sleep(3500);
    const p2 = await evT(page, () => {
      const e = battleState.enemies[0];
      const status = (window.__p2Status || []).join(' / ');
      const banner = document.getElementById('battle-result-display')?.textContent || '';
      return { isPhase2: !!e.isPhase2, hp: e.hp, maxHp: e.maxHp, logHas: status.includes('完全な すがた'), banner: banner.slice(0, 60), name: e.type.name };
    });
    check('最終ボス: 第二形態が発動する', p2.isPhase2 === true, JSON.stringify(p2));
    check('最終ボス: 完全体のログが出る', p2.logHas === true, `banner=${p2.banner}`);
    await page.screenshot({ path: path.join(OUT, 'final-boss-phase2.png') }).catch(() => {});
  } catch (e) {
    check('最終ボス: 第二形態の演出', false, String(e.message || e).slice(0, 300));
  }
  await endBattle(page).catch(() => {});

  check('実行時エラーが出ていない', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  await ctx.close().catch(() => {});
}

await browser.close();
server.close();
await writeFile(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
const failed = results.filter(r => !r.ok);
console.log(`\n結果: ${results.length - failed.length} passed / ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
