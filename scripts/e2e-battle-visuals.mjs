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
const OUT = path.join(ROOT, 'e2e-report', 'battle-visuals', PHASE);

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
  { name: 'phone', width: 844, height: 390, mobile: true },
];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const metrics = { phase: PHASE, runs: [] };

const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
await mkdir(OUT, { recursive: true });

async function bootToIsland(page) {
  let gotoErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 300000 });
      gotoErr = null;
      break;
    } catch (e) { gotoErr = e; await sleep(3000); }
  }
  if (gotoErr) throw gotoErr;
  await page.waitForFunction(() => typeof window.renderPartyRoster === 'function' && typeof ENEMY_TYPES !== 'undefined', null, { timeout: 600000 });
  await sleep(1200);
  await page.evaluate(() => document.getElementById('btn-title-new')?.click());
  for (let i = 0; i < 1200; i++) {
    const st = await page.evaluate(() => {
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
    if (st.confirm) await page.evaluate(() => document.getElementById('btn-generic-confirm-yes')?.click());
    await sleep(500);
  }
  await page.evaluate(() => document.getElementById('btn-appearance-start')?.click());
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 600000) throw new Error('島で動けるようにならない');
    const s = await page.evaluate(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (s.dlg) { await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(120); continue; }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(900);
  // ログインボーナスを閉じる
  await page.evaluate(() => { document.querySelector('#login-bonus-modal .modal-close, #btn-login-bonus-close')?.click(); }).catch(() => {});
  await page.evaluate(() => {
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
  return page.evaluate(() => {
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
    if (typeof window.recruitTakeoPermanently === 'function') window.recruitTakeoPermanently();
    TRAINER.level = 31; TRAINER.maxHp = 420; TRAINER.hp = 420; TRAINER.atk = 62;
    return { party: party.map(p => p.name), fighters: window.getAllFighters().map(f => f.name) };
  });
}

async function waitCommandReady(page, timeoutMs = 300000) {
  const t0 = Date.now();
  for (;;) {
    const s = await page.evaluate(() => {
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
    if (s.dlg) { await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
    if (s.practice) {
      await page.evaluate(() => {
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
  return page.evaluate(async ({ b64, ndc }) => {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/png;base64,' + b64; });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const px = (nx) => Math.round((nx + 1) / 2 * c.width);
    const py = (ny) => Math.round((1 - ny) / 2 * c.height);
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
    // 周囲(ボス矩形の外側リング)を背景の明るさとする
    const mx = Math.round((x1 - x0) * 0.35), my = Math.round((y1 - y0) * 0.35);
    const ringParts = [
      mean(Math.max(0, x0 - mx), y0, x0, y1), mean(x1, y0, Math.min(c.width, x1 + mx), y1),
      mean(x0, Math.max(0, y0 - my), x1, y0), mean(x0, y1, x1, Math.min(c.height, y1 + my)),
    ].filter(v => v !== null);
    const bg = ringParts.length ? ringParts.reduce((a, b) => a + b, 0) / ringParts.length : null;
    return { bossLuminance: boss, bgLuminance: bg, contrast: (boss !== null && bg !== null) ? boss - bg : null, rect: { x0, y0, x1, y1, w: c.width, h: c.height } };
  }, { b64: pngBase64, ndc });
}

async function runBattleScenario(page, vpName, stageNo, label) {
  const run = { viewport: vpName, stage: stageNo, label, shots: [], measures: {} };
  await page.evaluate((s) => { reloadCurrentStage(s); }, stageNo);
  await sleep(2500);
  const bossInfo = await page.evaluate(() => {
    const boss = enemies.find(e => e.isBoss && e.alive) || enemies.find(e => e.alive);
    if (!boss) return null;
    if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
    startBattle(boss);
    return { name: boss.type?.name, isBoss: !!boss.isBoss };
  });
  run.boss = bossInfo;
  await waitCommandReady(page);
  await sleep(1200);
  // 全員に攻撃力↑・会心↑を付けて頭上アイコンを出す(実機報告の状態)
  await page.evaluate(() => {
    window.getAllFighters().forEach(f => {
      f.atkBuffTurns = 3; f.atkBuffMult = 1.25; f.critBuffTurns = 3; f.critBuffPct = 0.25;
      if (typeof window.updateStatusOverheadIcon === 'function') window.updateStatusOverheadIcon(f);
    });
  });
  await sleep(1500);

  const shot = async (name) => {
    const file = `${vpName}-${label}-${name}.png`;
    const buf = await page.screenshot({ path: path.join(OUT, file), timeout: 120000 });
    run.shots.push(file);
    return buf.toString('base64');
  };

  // コマンドカメラ(現在の行動者ごと)
  const fighters = await page.evaluate(() => window.getAllFighters().map(f => f.name));
  run.measures.command = [];
  for (let i = 0; i < fighters.length; i++) {
    await page.evaluate((idx) => {
      const f = window.getAllFighters()[idx];
      if (f && typeof window.setAllyCommandTurn === 'function') window.setAllyCommandTurn(f);
      if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('command');
    }, i);
    await sleep(1100);
    const m = await page.evaluate(MEASURE_JS);
    run.measures.command.push({ actor: fighters[i], ...m });
    if (i === 1) await shot('command');
  }
  // 待機カメラ
  await page.evaluate(() => { if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('idle'); });
  await sleep(1300);
  run.measures.idle = await page.evaluate(MEASURE_JS);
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
  const icons = await page.evaluate(() => {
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
  const placed = await page.evaluate(() => {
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
    await page.screenshot({ path: path.join(OUT, file), timeout: 120000 });
    run.shots.push(file);
  }
  metrics.runs.push(run);
}

/** 戦闘を終わらせてフィールドへ戻す(敵を倒して、結果・会話・宝箱の表示を送る) */
async function endBattle(page) {
  await page.evaluate(() => {
    if (typeof battleState !== 'undefined' && battleState) {
      battleState.enemies.forEach(e => { e.hp = 0; });
    }
  }).catch(() => {});
  const t0 = Date.now();
  for (;;) {
    const s = await page.evaluate(() => ({
      inBattle: typeof battleState !== 'undefined' && !!battleState,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
    })).catch(() => ({ inBattle: false, dlg: false }));
    if (!s.inBattle && !s.dlg) break;
    if (Date.now() - t0 > 300000) throw new Error('戦闘を終われない');
    await page.evaluate(() => {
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

/* 起動は1回だけにして、画面サイズの切り替えと戦闘の終了で回す(起動が重いため) */
{
  const ctx = await browser.newContext({
    viewport: { width: VIEWPORTS[0].width, height: VIEWPORTS[0].height },
    serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e).slice(0, 300)));
  try {
    console.log('[pc] boot');
    await bootToIsland(page);
    console.log('[pc] takeo');
    await takeoShots(page, 'pc');
    const partyInfo = await setupParty(page);
    console.log(`[pc] party: ${JSON.stringify(partyInfo)}`);
  } catch (e) {
    console.error(`boot failed: ${String(e.message || e).slice(0, 400)}`);
    metrics.runs.push({ viewport: 'pc', label: 'boot', error: String(e.message || e).slice(0, 400) });
  }
  for (const vp of VIEWPORTS) {
    try {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await sleep(800);
      if (vp.name === 'phone') {
        console.log('[phone] takeo field');
        await takeoShots(page, 'phone');
      }
      console.log(`[${vp.name}] stage9 kani lord`);
      await runBattleScenario(page, vp.name, 9, 'kani');
      await endBattle(page);
      console.log(`[${vp.name}] stage11 onigiri lord`);
      await runBattleScenario(page, vp.name, 11, 'onigiri');
      await endBattle(page);
    } catch (e) {
      console.error(`[${vp.name}] failed: ${String(e.message || e).slice(0, 400)}`);
      metrics.runs.push({ viewport: vp.name, label: 'scenario', error: String(e.message || e).slice(0, 400) });
      await endBattle(page).catch(() => {});
    }
  }
  if (pageErrors.length) metrics.runs.push({ viewport: 'all', label: 'pageErrors', errors: pageErrors.slice(0, 5) });
  await ctx.close().catch(() => {});
}

await browser.close();
server.close();
await writeFile(path.join(OUT, 'metrics.json'), JSON.stringify(metrics, null, 2));

/* ---------- 要約 ---------- */
const f2 = (n) => (typeof n === 'number' ? n.toFixed(2) : String(n));
for (const r of metrics.runs) {
  if (r.error) { console.log(`NG [${r.viewport}] ${r.label}: ${r.error}`); continue; }
  if (r.label === 'takeo') { console.log(`[${r.viewport}] takeo shots: ${r.shots.join(', ')} ${JSON.stringify(r.icons)}`); continue; }
  if (r.label === 'pageErrors') { console.log(`[${r.viewport}] pageErrors: ${r.errors.join(' | ')}`); continue; }
  console.log(`\n[${r.viewport}] stage${r.stage} ${r.label} boss=${r.boss?.name}`);
  for (const c of r.measures.command || []) {
    const worst = Math.max(...c.allies.map(a => Math.max(Math.abs(a.ndc?.minX ?? 0), Math.abs(a.ndc?.maxX ?? 0))));
    const cut = c.allies.filter(a => a.ndc && (a.ndc.minX < -1 || a.ndc.maxX > 1)).map(a => a.name);
    console.log(`  command actor=${c.actor}: max|NDC.x|=${f2(worst)} cut=${cut.join(',') || 'none'}`);
  }
  const idle = r.measures.idle;
  if (idle) {
    const worst = Math.max(...idle.allies.map(a => Math.max(Math.abs(a.ndc?.minX ?? 0), Math.abs(a.ndc?.maxX ?? 0))));
    const cut = idle.allies.filter(a => a.ndc && (a.ndc.minX < -1 || a.ndc.maxX > 1)).map(a => a.name);
    console.log(`  idle: max|NDC.x|=${f2(worst)} cut=${cut.join(',') || 'none'}`);
    for (const a of idle.allies) {
      if (a.icon) console.log(`    icon ${a.name}: size=${f2(a.icon.worldSize)} gap=${f2(a.icon.gapAboveHead)} emoji=${a.icon.emoji}`);
    }
  }
  if (r.bossLuminance) console.log(`  boss luminance=${f2(r.bossLuminance.bossLuminance)} bg=${f2(r.bossLuminance.bgLuminance)} contrast=${f2(r.bossLuminance.contrast)}`);
}
console.log(`\n出力: ${path.relative(ROOT, OUT)}/`);
