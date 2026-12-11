// 祭壇「離れて戻る」表示崩れの再現 v2 (子メッシュ・カメラ・照明・材質まで記録)
// 実行: node scripts/e2e-altar-return-repro2.mjs  (dist ビルド済み前提)
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(root, '..', '..', 'altar-return-evidence');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8792;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/index.html`;
const probe = () => new Promise((resolve) => {
  const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
  req.on('error', () => resolve(false));
  req.setTimeout(3000, () => { req.destroy(); resolve(false); });
});
for (let i = 0; i < 120; i++) { if (await probe()) break; await sleep(500); }

const browser = await chromium.launch({ headless: true, executablePath: CHROME, args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));
await page.goto(BASE, { waitUntil: 'commit', timeout: 300000 });

async function ev(fn, arg) {
  for (let i = 0; i < 5; i++) {
    try {
      return await Promise.race([page.evaluate(fn, arg), sleep(60000).then(() => { throw new Error('evaluate timeout'); })]);
    } catch (e) {
      if (String(e).includes('Execution context was destroyed') || String(e).includes('navigation')) { await sleep(1500); continue; }
      throw e;
    }
  }
  throw new Error('evaluate failed after retries');
}
async function waitFor(name, fn, timeout = 120000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const ok = await ev(fn).catch(() => false);
    if (ok) return true;
    await sleep(1000);
  }
  throw new Error('waitFor timeout: ' + name);
}
async function drainDialogues(maxMs = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const st = await ev(() => ({
      dlg: (typeof dialogueOpen !== 'undefined' && dialogueOpen) || false,
      choice: !!document.querySelector('.dialogue-choice-btn'),
      confirm: !!(document.getElementById('gate-confirm-panel') && document.getElementById('gate-confirm-panel').style.display !== 'none' && document.getElementById('gate-confirm-panel').offsetParent !== null),
    })).catch(() => null);
    if (!st || (!st.dlg && !st.choice)) return;
    if (st.choice) await ev(() => document.querySelector('.dialogue-choice-btn')?.click()).catch(() => {});
    else await ev(() => { if (typeof advanceDialogue === 'function') advanceDialogue(); }).catch(() => {});
    await sleep(250);
  }
}

// 新規ゲーム開始 (e2e-stage5-f2-darkness-shot と同じ導線)
for (let t0 = Date.now(), lastLog = 0;;) {
  const st = await ev(() => {
    const tap = document.getElementById('title-tap-start');
    return {
      tapVisible: !!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display !== 'none',
      menuOpen: document.querySelector('.title-menu-open') !== null,
      progress: typeof window.getGameScriptLoadProgress === 'function' ? window.getGameScriptLoadProgress() : 'n/a',
      loadError: typeof window.getGameScriptLoadError === 'function' ? String(window.getGameScriptLoadError()) : 'n/a',
      bodyClass: document.body.className,
    };
  }).catch((e) => ({ err: String(e).slice(0, 200) }));
  if (Date.now() - lastLog > 20000) { lastLog = Date.now(); console.log('[title-wait]', JSON.stringify(st)); }
  if (st && st.menuOpen) break;
  if (st && st.tapVisible) await ev(() => document.getElementById('title-tap-start').click()).catch(() => {});
  if (Date.now() - t0 > 300000) { await page.screenshot({ path: path.join(OUT, '00-title-stuck.png') }).catch(() => {}); throw new Error('タイトルメニューが開かない'); }
  await sleep(800);
}
await waitFor('new button', () => { const b = document.getElementById('btn-title-new'); return !!b && b.getClientRects().length > 0; }, 300000);
await ev(() => document.getElementById('btn-title-new').click());
for (let t0 = Date.now(), lastClick = Date.now();;) {
  const st = await ev(() => ({ confirm: window.confirmDialogOpen === true, appearance: document.getElementById('appearance-modal')?.classList.contains('show'), yesVisible: (() => { const b = document.getElementById('btn-generic-confirm-yes'); return !!b && b.getClientRects().length > 0; })() })).catch(() => null);
  if (st && st.appearance) break;
  if (st && (st.confirm || st.yesVisible)) await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
  else if (Date.now() - lastClick > 15000) { lastClick = Date.now(); await ev(() => { const b = document.getElementById('btn-title-new'); if (b) b.click(); }).catch(() => {}); }
  if (Date.now() - t0 > 900000) throw new Error('見た目モーダルが開かない');
  await sleep(1000);
}
await waitFor('appearance start', () => !!document.getElementById('btn-appearance-start'), 180000);
await ev(() => { const b = document.getElementById('btn-appearance-start'); b.scrollIntoView({ block: 'center' }); b.click(); });
for (let t0 = Date.now();;) {
  const s = await ev(() => ({ cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null, dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false, island: typeof islandPlayer !== 'undefined' && !!islandPlayer, overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })() })).catch(() => null);
  if (s && s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(120); continue; }
  if (s && !s.cut && s.island && s.overlay) break;
  if (Date.now() - t0 > 300000) throw new Error('島で動けるようにならない');
  await sleep(400);
}
await waitFor('setupStage10 ready', () => !document.body.classList.contains('title-screen-active') && typeof window.setupStage10 === 'function', 300000);
await ev(() => { if (typeof window.closeIslandOverlay === 'function') window.closeIslandOverlay(); });
await drainDialogues(90000);

const dumpAll = () => ev(() => {
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const fmt = (o) => o ? {
    p: [o.position.x, o.position.y, o.position.z].map(r3),
    r: [o.rotation.x, o.rotation.y, o.rotation.z].map(r3),
    s: [o.scale.x, o.scale.y, o.scale.z].map(r3),
    vis: o.visible,
    kids: o.children ? o.children.length : 0,
  } : null;
  const deep = (o, depth) => {
    if (!o) return null;
    const base = { ...fmt(o), type: o.type, geo: o.geometry ? o.geometry.type : null };
    if (o.material) {
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      base.mat = { color: m && m.color ? m.color.getHexString() : null, emissive: m && m.emissive ? m.emissive.getHexString() : null, ei: m ? r3(m.emissiveIntensity || 0) : null, op: m ? r3(m.opacity ?? 1) : null, map: !!(m && m.map) };
    }
    if (depth > 0 && o.children && o.children.length) base.children = o.children.map((c) => deep(c, depth - 1));
    return base;
  };
  const hex = (c) => c ? c.getHexString() : null;
  return {
    mode: (typeof currentMapMode !== 'undefined') ? currentMapMode : null,
    stageNo: (typeof currentStageNo !== 'undefined') ? currentStageNo : null,
    sceneKids: (typeof scene !== 'undefined' && scene) ? scene.children.length : null,
    camera: (typeof camera !== 'undefined' && camera) ? { p: [camera.position.x, camera.position.y, camera.position.z].map(r3), fov: r3(camera.fov) } : null,
    lights: {
      hemi: (typeof hemi !== 'undefined' && hemi) ? r3(hemi.intensity) : null,
      sun: (typeof sun !== 'undefined' && sun) ? r3(sun.intensity) : null,
      fog: (typeof scene !== 'undefined' && scene && scene.fog) ? { color: hex(scene.fog.color), near: scene.fog.near, far: scene.fog.far } : null,
      bg: (typeof scene !== 'undefined' && scene) ? hex(scene.background) : null,
      floor: (typeof mazeFloorMat !== 'undefined' && mazeFloorMat) ? hex(mazeFloorMat.color) : null,
      wall: (typeof wallMat !== 'undefined' && wallMat) ? hex(wallMat.color) : null,
    },
    torches: (typeof torches !== 'undefined') ? torches.map((t) => deep(t, 1)) : null,
    gates: (typeof altarGates !== 'undefined') ? altarGates.map((g) => ({ ex: g.exIdx, x: g.x, z: g.z, facing: g.facing, mesh: deep(g.mesh, 2) })) : null,
    decors: (typeof stageDecorations !== 'undefined') ? stageDecorations.map((d) => deep(d, 1)) : null,
    healSpots: (typeof healSpots !== 'undefined') ? healSpots.map((s) => fmt(s.mesh)) : null,
    enemies: (typeof enemies !== 'undefined') ? enemies.map((e) => ({ name: e.type ? e.type.name : null, mesh: fmt(e.mesh) })) : null,
    chests: (typeof chests !== 'undefined') ? chests.map((c) => ({ id: c.id, mesh: fmt(c.mesh) })) : null,
    player: (typeof player !== 'undefined' && player) ? fmt(player) : null,
    party: (typeof fieldPartyModels !== 'undefined') ? fieldPartyModels.map(fmt) : null,
    exState: (typeof exStageState !== 'undefined') ? exStageState.map((s) => ({ u: !!s.unlocked, c: !!s.cleared })) : null,
    proofs: (typeof stageProofs !== 'undefined') ? stageProofs : null,
  };
});
async function shot(name) {
  await sleep(1500);
  let ok = false;
  for (let i = 0; i < 2 && !ok; i++) {
    try { await page.screenshot({ path: path.join(OUT, name + '.png'), timeout: 45000 }); ok = true; }
    catch (e) { console.log('[screenshot-retry]', name, i, String(e).slice(0, 80)); await sleep(2000); }
  }
  const d = await dumpAll();
  fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify(d, null, 1));
  console.log(name, 'mode=' + d.mode, 'sceneKids=' + d.sceneKids, 'torches=' + (d.torches ? d.torches.length : 'n/a'), 'gates=' + (d.gates ? d.gates.length : 'n/a'), 'heal=' + (d.healSpots ? d.healSpots.length : 'n/a'), 'enemies=' + (d.enemies ? d.enemies.length : 'n/a'), 'shot=' + ok);
  return d;
}

// 1. 祭壇へ入場
await ev(() => { window.setupStage10(); });
await waitFor('altar mode', () => (typeof currentMapMode !== 'undefined') && currentMapMode === 'altar');
await drainDialogues(90000);
await shot('v2-01-altar-first-entry');

// 2. 鳥居0に近づいて確認を開き、ささげずに離れて戻る
await ev(() => { const g = altarGates[0]; player.position.set(g.x, 0, g.z + 1.2); });
await sleep(800);
await ev(() => { keys['z'] = true; });
await sleep(400);
await ev(() => { keys['z'] = false; });
await waitFor('gate confirm', () => { const p = document.getElementById('gate-confirm-panel'); return p && p.style.display !== 'none'; }, 30000).catch(() => console.log('gate confirm did not open'));
await ev(() => { const b = document.getElementById('btn-gate-confirm-no'); if (b) b.click(); }).catch(() => {});
await sleep(600);
await ev(() => { player.position.set(0, 0, 10); });
await sleep(1000);
await ev(() => { const g = altarGates[0]; player.position.set(g.x, 0, g.z + 1.2); });
await shot('v2-02-after-decline-and-return');

// 3. 鳥居0を解放 (refreshAltarGateVisual 経路) して離れて戻る
await ev(() => { stageProofs = 5; });
await ev(() => { if (typeof unlockExStage === 'function') unlockExStage(0); });
await sleep(1600);
await shot('v2-03-after-unlock');
await ev(() => { player.position.set(0, 0, 10); });
await sleep(1000);
await ev(() => { const g = altarGates[0]; player.position.set(g.x, 0, g.z + 1.2); });
await shot('v2-04-unlocked-decline-return');

// 4. EXアリーナへ入って勝利処理を通し、祭壇へ戻る
await ev(() => { if (typeof enterExArena === 'function') enterExArena(0); });
await waitFor('arena mode', () => (typeof currentMapMode !== 'undefined') && currentMapMode === 'bossArena', 60000).catch(() => console.log('arena did not start'));
await shot('v2-05-ex-arena');
await ev(() => { if (typeof runExBossVictorySequence === 'function') runExBossVictorySequence(false, 0); });
await sleep(2500);
await shot('v2-06-arena-victory');
await ev(() => { window.setupStage10(); });
await waitFor('altar mode 3', () => (typeof currentMapMode !== 'undefined') && currentMapMode === 'altar');
await drainDialogues(60000);
await shot('v2-07-altar-after-victory');

// 5. 島へ戻って再入場
await ev(() => { window.setupStage10(); });
await waitFor('altar mode 4', () => (typeof currentMapMode !== 'undefined') && currentMapMode === 'altar');
await drainDialogues(60000);
await shot('v2-08-altar-reentry');

await browser.close();
server.kill();
console.log('done');
