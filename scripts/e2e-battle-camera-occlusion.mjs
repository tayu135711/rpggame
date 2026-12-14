#!/usr/bin/env node
/* 戦闘カメラの隠れ問題の実測 (2026/12/14 追加)
   実機指摘: 技を使ったときにカメラワークで敵に隠れる。桜餅が3番目の編成のとき
   技を使うと敵に隠れる。変な岩が映る。
   桜餅(応援役)の補助技は face カット→ row カット(味方の列を正面から)になるため、
   各編成位置の味方について face / row / side / impact の各カットを実際に cineCut で出し、
   カメラ位置・技を出す本人が敵モデルに遮られる割合・中景プロップ(岩など)への
   近接/遮蔽を測る。PC 1280x720 / スマホ横持ち 740x360。
   使い方: npm run build && BCO_PHASE=before node scripts/e2e-battle-camera-occlusion.mjs
   出力: BCO_OUT (既定 e2e-report/battle-camera-occlusion/<phase>) に
         スクリーンショットと metrics.json。npm test には含めない(ブラウザが必要なため)。 */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const PHASE = process.env.BCO_PHASE || 'before';
const OUT = process.env.BCO_OUT ? path.resolve(process.env.BCO_OUT)
  : path.join(ROOT, 'e2e-report', 'battle-camera-occlusion', PHASE);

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

let browser = null;
for (let attempt = 0; attempt < 4 && !browser; attempt++) {
  try {
    browser = await chromium.launch({
      headless: !process.env.E2E_HEADED,
      executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
      timeout: 600000,
      args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
    });
  } catch (e) { console.error(`chromium launch failed (${attempt + 1}): ${String(e.message || e).slice(0, 200)}`); await sleep(10000); }
}
if (!browser) { console.error('chromium を起動できませんでした'); process.exit(2); }
await mkdir(OUT, { recursive: true });

async function bootToIsland(page) {
  const ev = (fn, arg) => evT(page, fn, arg);
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
  await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
  await page.addInitScript(() => {
    try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 })); } catch (e) {}
    try { Element.prototype.requestFullscreen = () => Promise.resolve(); } catch (e) {}
  });
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 300000 });
  await page.waitForFunction(() => typeof window.renderPartyRoster === 'function' && typeof ENEMY_TYPES !== 'undefined', null, { timeout: 900000 });
  await sleep(1200);
  await ev(() => document.getElementById('title-tap-start')?.click());
  await sleep(600);
  await ev(() => document.getElementById('btn-title-new')?.click());
  for (let i = 0; i < 1200; i++) {
    const st = await ev(() => {
      const start = document.getElementById('btn-appearance-start');
      const rect = start?.getBoundingClientRect();
      return { confirm: window.confirmDialogOpen === true, startReady: !!start && !!rect && rect.width > 0 && rect.height > 0 && getComputedStyle(start).display !== 'none' };
    }).catch(() => ({ confirm: false, startReady: false }));
    if (st.startReady) break;
    if (st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
    await sleep(500);
  }
  await ev(() => document.getElementById('btn-appearance-start')?.click());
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
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(900);
  await evT(page, () => { document.querySelector('#login-bonus-modal .modal-close, #btn-login-bonus-close')?.click(); }).catch(() => {});
  await evT(page, () => {
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.seenTakeoBattlePractice = true;
    storyFlags.seenTakeoFirstBattleAdvice = true;
    storyFlags.seenNutritionTutorial = true;
    storyFlags.seenTakeoAdviceAllOut = true;
  });
  await sleep(400);
}

/* 編成: 主人公 / 板チョコ / 桜餅(3番目) / チョコドロップ。桜餅は恒久加入の形で party に入れる */
async function setupParty(page) {
  return evT(page, () => {
    const mk = (t, lv) => ({
      name: t.name, isTrainer: false, element: t.element || 'light', typeRef: t,
      skillProfile: t.skillProfile || null, level: lv, exp: 0,
      hp: 420, maxHp: 420, atk: 62, rarity: t.rarity || 3,
      equips: { '頭': null, '服': null, '足': null }, mp: 60, maxMp: 60,
    });
    party.length = 0;
    const a = ENEMY_TYPES.find(x => x && x.name === '板チョコ');
    const b = ENEMY_TYPES.find(x => x && x.name === 'チョコドロップ');
    if (a) party.push(mk(a, 40));
    const sakura = buildSweetPotatoGuestFighter();
    sakura.level = 40; sakura.hp = sakura.maxHp = 420; sakura.mp = sakura.maxMp = 60;
    party.push(sakura);
    if (b) party.push(mk(b, 40));
    TRAINER.level = 40; TRAINER.maxHp = 420; TRAINER.hp = 420; TRAINER.atk = 62;
    return getAllFighters().map(f => f.name);
  });
}

async function waitCommandReady(page) {
  const t0 = Date.now();
  for (;;) {
    const s = await evT(page, () => {
      const b = document.getElementById('btn-normal-atk');
      return {
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        inBattle: typeof battleState !== 'undefined' && !!battleState,
        ready: !!b && b.offsetParent !== null && !b.disabled,
      };
    });
    if (s.inBattle && s.ready && !s.dlg) return s;
    if (Date.now() - t0 > 900000) throw new Error('コマンド選択にならない: ' + JSON.stringify(s));
    if (s.dlg) { await evT(page, () => { for (let i = 0; i < 3; i++) { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); } }); await sleep(150); continue; }
    await sleep(500);
  }
}

/* カットを出して、カメラ位置と本人の遮蔽割合・中景プロップへの近接を測る。
   本人の箱の前面格子点へカメラから線を引き、敵モデル/中景プロップの箱に
   先に当たる割合を遮蔽率とする。 */
const MEASURE_JS = ({ kind, allyIndex, trigger = true }) => {
  const allies = window.allyModels || [];
  const enemies = window.enemyBattleModels || [];
  const caster = allies[allyIndex];
  if (!caster) return { error: 'ally not found', allyCount: allies.length };
  const fighter = caster.userData.fighter;
  const name = fighter ? fighter.name : '?';
  if (trigger) {
    if (typeof window.cineEnd === 'function') window.cineEnd(true);
    if (typeof window.resetAllAllyPoses === 'function') window.resetAllAllyPoses();
  }
  const opts = { name, motion: 'normal', element: 'light', dur: 4000 };
  if (trigger) {
    if (kind === 'face') window.cineCut('face', { ...opts, caster });
    else if (kind === 'row') window.cineCut('row', { ...opts, targets: allies.slice(), soft: true });
    else if (kind === 'side') window.cineCut('side', { ...opts, caster, target: enemies[0] || null });
    else if (kind === 'impact') window.cineCut('impact', { ...opts, caster, targets: enemies.slice() });
  }
  const cam = window.battleCamera;
  cam.updateMatrixWorld(true);
  const camPos = cam.position.clone();
  const boxOf = (m) => { m.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(m); return b.isEmpty() ? null : b; };
  const casterBox = boxOf(caster);
  const enemyBoxes = enemies.map(boxOf).filter(Boolean);
  // 中景プロップ(岩・鳥居など): battleBgGroup の子のうち、敵の列より奥(z<-4)にある背の高いもの
  const propBoxes = [];
  const bg = (typeof battleBgGroup !== "undefined") ? battleBgGroup : null;
  if (bg && bg.children) {
    for (const child of bg.children) {
      const b = boxOf(child);
      if (!b) continue;
      const h = b.max.y - b.min.y;
      const cz = (b.min.z + b.max.z) / 2;
      if (h > 0.8 && cz < -4.0 && b.max.x - b.min.x < 8) propBoxes.push(b);
    }
  }
  const blockedRatio = (boxes) => {
    if (!casterBox || !boxes.length) return 0;
    let blocked = 0, total = 0;
    const ray = new THREE.Ray();
    const hit = new THREE.Vector3();
    for (let ix = 0; ix <= 4; ix++) for (let iy = 0; iy <= 4; iy++) {
      const p = new THREE.Vector3(
        casterBox.min.x + (casterBox.max.x - casterBox.min.x) * ix / 4,
        casterBox.min.y + (casterBox.max.y - casterBox.min.y) * (0.15 + 0.7 * iy / 4),
        (casterBox.min.z + casterBox.max.z) / 2
      );
      const dir = p.clone().sub(camPos);
      const len = dir.length();
      ray.set(camPos, dir.normalize());
      total++;
      for (const b of boxes) {
        if (b.containsPoint(camPos)) { blocked++; break; }
        if (ray.intersectBox(b, hit) && camPos.distanceTo(hit) < len - 0.25) { blocked++; break; }
      }
    }
    return Math.round(blocked / total * 1000) / 10;
  };
  const distToBox = (b) => {
    const dx = Math.max(b.min.x - camPos.x, 0, camPos.x - b.max.x);
    const dy = Math.max(b.min.y - camPos.y, 0, camPos.y - b.max.y);
    const dz = Math.max(b.min.z - camPos.z, 0, camPos.z - b.max.z);
    return Math.hypot(dx, dy, dz);
  };
  const nearestProp = propBoxes.length ? Math.min(...propBoxes.map(distToBox)) : null;
  const camInProp = propBoxes.some(b => b.containsPoint(camPos));
  const r2 = (v) => Math.round(v * 100) / 100;
  return {
    kind, allyIndex, name,
    casterPos: { x: r2(caster.position.x), z: r2(caster.position.z) },
    camPos: { x: r2(camPos.x), y: r2(camPos.y), z: r2(camPos.z) },
    camFov: Math.round(cam.fov),
    blockedByEnemyPct: blockedRatio(enemyBoxes),
    blockedByPropPct: blockedRatio(propBoxes),
    propCount: propBoxes.length,
    nearestPropDist: nearestProp === null ? null : r2(nearestProp),
    camInProp,
    enemyBoxes: enemyBoxes.map(b => ({ x: [r2(b.min.x), r2(b.max.x)], y: [r2(b.min.y), r2(b.max.y)], z: [r2(b.min.z), r2(b.max.z)] })),
    enemyScales: enemies.map(m => ({ scale: r2(m.scale.x), baseScale: m.userData.baseScale, pos: [r2(m.position.x), r2(m.position.y), r2(m.position.z)] })),
    enemyBigChildren: enemies.map((m) => {
      const rows = [];
      m.traverse((o) => {
        if (!o.isMesh) return;
        const b = new THREE.Box3().setFromObject(o);
        if (b.isEmpty()) return;
        const sx = b.max.x - b.min.x, sy = b.max.y - b.min.y, sz = b.max.z - b.min.z;
        if (Math.max(sx, sy, sz) > 2.2) rows.push({ name: o.name || o.type, geo: o.geometry?.type, size: [r2(sx), r2(sy), r2(sz)], center: [r2((b.min.x+b.max.x)/2), r2((b.min.y+b.max.y)/2), r2((b.min.z+b.max.z)/2)], visible: o.visible, opacity: o.material?.opacity, transparent: !!o.material?.transparent });
      });
      return rows.slice(0, 8);
    }),
  };
};

const VIEWPORTS = [
  { name: 'pc1280x720', width: 1280, height: 720 },
  { name: 'phone740x360', width: 740, height: 360 },
];
const KINDS = ['face', 'row', 'side', 'impact'];

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(String(e).slice(0, 300)));
try {
  console.log('[boot]');
  await bootToIsland(page);
  console.log('[party]', JSON.stringify(await setupParty(page)));
  // ステージ4(カニ): 中景は岩壁・岩。変な岩の再現条件に合わせる
  await evT(page, (stage) => { reloadCurrentStage(stage); }, Number(process.env.BCO_STAGE || 9));
  await sleep(2500);
  const battleInfo = await evT(page, () => {
    let boss = enemies.find(e => e.alive && !e.isBoss) || enemies.find(e => e.alive);
    if (!boss) {
      const type = ENEMY_TYPES.find(t => t && t.name === 'カニロード');
      const hp = Math.max(100, type.baseHp || 100);
      boss = { type, hp, maxHp: hp, alive: true, isBoss: false, mesh: null, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false };
    }
    if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
    startBattle(boss);
    return { name: boss.type?.name };
  });
  console.log('[battle]', JSON.stringify(battleInfo));
  await evT(page, () => { const t = document.getElementById('title-screen'); if (t) t.style.display = 'none'; document.body.classList.remove('title-screen-active'); });
  await waitCommandReady(page);
  await sleep(1500);
  // 入場ズームイン(650msで等倍へ戻る演出)が終わった状態にそろえる。
  // ヘッドレスでは描画ループが進まず演出途中の3.5倍で止まることがあるため。
  await evT(page, () => {
    (window.enemyBattleModels || []).forEach((m) => {
      if (!m) return;
      const bs = m.userData.baseScale || 1;
      m.scale.set(bs, bs, bs);
      delete m.userData.enterAnim;
      m.position.y = 0;
    });
  });
  await sleep(300);
  const allyInfo = await evT(page, () => (window.allyModels || []).map((m, i) => ({
    i, name: m.userData.fighter?.name, x: Math.round(m.position.x * 100) / 100, z: Math.round(m.position.z * 100) / 100,
  })));
  console.log('[allies]', JSON.stringify(allyInfo));
  const dbg1 = await evT(page, () => ({ titleOpen: (typeof titleScreenOpen !== 'undefined') ? titleScreenOpen : null, vnow: (typeof battleNow === 'function') ? battleNow() : null, cam: window.battleCamera?.position?.toArray(), canvas: (() => { const c = document.getElementById('battle-canvas'); return c ? [c.width, c.height, c.clientWidth, c.clientHeight] : null; })(), enemyScale: (window.enemyBattleModels || []).map(m => m.scale.x) }));
  await sleep(1000);
  const dbg2 = await evT(page, () => ({ vnow: (typeof battleNow === 'function') ? battleNow() : null, cam: window.battleCamera?.position?.toArray(), enemyScale: (window.enemyBattleModels || []).map(m => m.scale.x) }));
  console.log('[debug]', JSON.stringify({ dbg1, dbg2 }));
  metrics.debug = { dbg1, dbg2 };
  metrics.allies = allyInfo;

  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await sleep(1200);
    const run = { viewport: vp.name, scenarios: {} };
    for (let allyIndex = 0; allyIndex < allyInfo.length; allyIndex++) {
      for (const kind of KINDS) {
        const key = `${allyIndex}-${allyInfo[allyIndex].name}-${kind}`;
        await evT(page, MEASURE_JS, { kind, allyIndex, trigger: true });
        // ヘッドレスでは描画ループが進まないことがあるため、戦闘仮想時計を
        // 手で進めてカットの移行(blend)を終わらせてから測る・撮る
        await evT(page, () => {
          for (let i = 0; i < 12; i++) {
            battleVirtualTime += 200;
            if (typeof window.updateCameraShake === 'function') window.updateCameraShake();
          }
          try { if (typeof battleComposer !== 'undefined' && battleComposer) battleComposer.render(); } catch (e) {}
        });
        await sleep(300);
        const m = await evT(page, MEASURE_JS, { kind, allyIndex, trigger: false });
        run.scenarios[key] = m;
        console.log(`[${vp.name}] ${key}: cam=${JSON.stringify(m.camPos)} blockedEnemy=${m.blockedByEnemyPct}% blockedProp=${m.blockedByPropPct}% nearestProp=${m.nearestPropDist} camInProp=${m.camInProp}`);
        // 代表場面を撮影: 桜餅(3番目)の face / row と、各位置の row
        const isSakura = allyInfo[allyIndex].name === '桜餅';
        if ((isSakura && (kind === 'face' || kind === 'row')) || kind === 'row') {
          await sleep(300);
          try {
            await page.screenshot({ path: path.join(OUT, `${vp.name}-${allyIndex}-${kind}.png`), timeout: 120000, animations: 'disabled' });
          } catch (e) { console.error(`screenshot failed ${key}: ${String(e.message || e).slice(0, 160)}`); }
        }
        await evT(page, () => { if (typeof window.cineEnd === 'function') window.cineEnd(true); }).catch(() => {});
        await sleep(250);
      }
    }
    metrics.runs.push(run);
    await writeFile(path.join(OUT, 'metrics.json'), JSON.stringify(metrics, null, 2));
  }
} catch (e) {
  console.error(`failed: ${String(e.message || e).slice(0, 500)}`);
  metrics.error = String(e.message || e).slice(0, 500);
}
if (pageErrors.length) metrics.pageErrors = pageErrors.slice(0, 5);
await writeFile(path.join(OUT, 'metrics.json'), JSON.stringify(metrics, null, 2));
await ctx.close().catch(() => {});
await browser.close();
server.close();
console.log(`出力: ${OUT}/`);
if (metrics.error) process.exit(1);
