#!/usr/bin/env node
/* =========================================================
   クリア済みステージの港が「？？？」にならないことの確認 (2026/12/07 追加)

   実機報告: ステージ1をクリアして船で出発すると、ステージ1の港が
   未発見の「？」表示になる。原因は、発見記録 (visitedPorts) が
   船での到達時にしか付かず、ステージ1は船移動の解放前にメニューから
   入ってクリアするため記録が付かないままだったこと。

   この確認では「セーブ再読み込みなしでステージ1をクリアした直後」の
   状態を再現し、発見判定・ステージ選択・航行HUD・海図のすべてで
   ステージ1が発見済み (名前つき) になること、未到達のステージ2は
   従来どおり未発見のままであることを PC (1280x800) と
   スマホ横持ち (844x390) で通す。
   使い方:
     npm run build
     node scripts/e2e-port-discovered-check.mjs
   出力: e2e-report/port-discovered/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'port-discovered');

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
async function safeEval(page, fn, arg) {
  let lastErr;
  for (let i = 0; i < 6; i++) {
    try { return await page.evaluate(fn, arg); }
    catch (e) { lastErr = e; await sleep(900); }
  }
  throw lastErr;
}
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

async function waitIslandControllable(page, timeoutMs = 300000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await safeEval(page, () => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (s.dlg) {
      await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(120);
      continue;
    }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(800);
}

async function waitFullyLoaded(page, timeoutMs = 600000) {
  const t0 = Date.now();
  for (;;) {
    const ok = await safeEval(page, () => typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded()).catch(() => false);
    if (ok) return;
    if (Date.now() - t0 > timeoutMs) throw new Error('後読みスクリプトがそろわない');
    await sleep(1000);
  }
}

async function waitVisible(page, selector, timeoutMs = 240000) {
  const t0 = Date.now();
  for (;;) {
    const ok = await safeEval(page, (sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length > 0;
    }, selector).catch(() => false);
    if (ok) return;
    if (Date.now() - t0 > timeoutMs) throw new Error(`表示されない: ${selector}`);
    await sleep(800);
  }
}

const SEED_SAVE_PATH = process.env.E2E_SAVE_SEED || path.join(ROOT, '..', 'playthrough-run', 'save-after-stage-2.json');
let seedEntries = null;
try {
  const raw = JSON.parse(await readFile(SEED_SAVE_PATH, 'utf8'));
  seedEntries = Object.entries(raw).filter(([, v]) => typeof v === 'string');
  console.log(`セーブ仕込み: ${SEED_SAVE_PATH} (${seedEntries.length}キー)`);
} catch (e) {
  console.log(`セーブ仕込みなし (新規開始で進める): ${e.message}`);
}

async function bootToIsland(page) {
  await page.route('**/sw.js', (r) => r.abort()).catch(() => {});
  await page.addInitScript((entries) => {
    for (const [k, v] of entries) { try { localStorage.setItem(k, v); } catch (e) { /* noop */ } }
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30,
        showFps: false, shake: 'off', flash: 'off', hitStop: 'off', cinema: 'off',
        textSpeed: 'instant', textSize: 'normal', cameraDistance: 'normal',
      }));
    } catch (e) { /* noop */ }
  }, seedEntries || []);
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 180000 });
  await waitFullyLoaded(page);
  const canContinue = await safeEval(page, () => {
    const b = document.getElementById('btn-title-continue');
    return !!b && !b.disabled;
  });
  if (canContinue) {
    await safeEval(page, () => document.getElementById('btn-title-continue').click());
  } else {
    await waitVisible(page, '#btn-title-new');
    await safeEval(page, () => document.getElementById('btn-title-new').click());
    const t0 = Date.now();
    for (;;) {
      const st = await safeEval(page, () => ({
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
      }));
      if (st.appearance) break;
      if (st.confirm) await safeEval(page, () => document.getElementById('btn-generic-confirm-yes').click());
      if (Date.now() - t0 > 300000) throw new Error('見た目選択が出ない');
      await sleep(700);
    }
    await waitVisible(page, '#btn-appearance-start', 300000);
    await safeEval(page, () => document.getElementById('btn-appearance-start').click());
  }
  await waitIslandControllable(page, 600000);
  page.on('pageerror', (e) => console.log(`  [pageerror] ${String(e && e.message || e).slice(0, 200)}`));
  await sleep(600);
}

/** 「ステージ1をクリアした直後・発見記録なし」の状態を作る (再読み込みなし) */
async function seedJustClearedStage1(page) {
  return safeEval(page, () => {
    if (typeof islandTutorialWaypoints !== 'undefined') islandTutorialWaypoints = null;
    if (typeof islandTutorialAwaitingDialogue !== 'undefined') islandTutorialAwaitingDialogue = false;
    // まず発見記録を空にする (ステージ1未クリアの時点で復元する想定)
    openedChestIds.delete('stage-cleared:1');
    openedChestIds.delete('stage-cleared:2');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { s.unlocked = s.no <= 1; });
    window.restoreSailingSaveState({ visitedPorts: [], announcedAreas: [1] });
    // その後、同じセッションでステージ1をクリアしたことにする (restore は呼ばない)
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no <= 2) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
      const t = ENEMY_TYPES.find(x => x && x.name);
      const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (m) party.push(m);
    }
    return {
      unlocked: window.isSailingUnlocked(),
      visited1: window.isSailPortVisited(1),
      blocked1: window.isSailDiscoveryBlocked(1),
      blocked2: window.isSailDiscoveryBlocked(2),
      savedPorts: window.getSailingSaveState().visitedPorts,
    };
  });
}

async function depart(page) {
  await safeEval(page, () => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
  await sleep(1200);
  const t0 = Date.now();
  for (;;) {
    const ready = await safeEval(page, () => ({
      unlocked: window.isSailingUnlocked ? window.isSailingUnlocked() : false,
      boat: typeof islandPort !== 'undefined' && !!islandPort && !!islandPort.userData.boat,
      btnShown: (() => { const b = document.getElementById('btn-sail-depart'); return !!b && b.style.display !== 'none'; })(),
    }));
    if (ready.unlocked && ready.boat && ready.btnShown) break;
    if (Date.now() - t0 > 240000) { console.log(`  出航準備がそろわない: ${JSON.stringify(ready)}`); break; }
    await sleep(1000);
  }
  await safeEval(page, () => document.getElementById('btn-sail-depart').click());
  const t1 = Date.now();
  let lastLog = 0;
  for (;;) {
    const s = await safeEval(page, () => ({
      active: window.isSailingActive ? window.isSailingActive() : false,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      transitioning: typeof sailTransitioning !== 'undefined' ? sailTransitioning : null,
      boat: typeof islandPort !== 'undefined' && !!islandPort && !!islandPort.userData.boat,
    }));
    if (s.active) return s;
    if (Date.now() - lastLog > 30000) { console.log(`  出航待ち: ${JSON.stringify(s)} (${Math.round((Date.now() - t1) / 1000)}s)`); lastLog = Date.now(); }
    if (s.dlg) await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    if (Date.now() - t1 > 420000) return s;
    await sleep(1000);
  }
}

async function runFlow(page, tag) {
  await bootToIsland(page);
  const seeded = await seedJustClearedStage1(page);
  console.log(`  仕込み後の状態: ${JSON.stringify(seeded)}`);
  record(`${tag}-判定`, seeded.unlocked === true && seeded.visited1 === true && seeded.blocked1 === false,
    `解放=${seeded.unlocked} ステージ1発見済み=${seeded.visited1} ブロック=${seeded.blocked1}`);
  record(`${tag}-未到達は未発見のまま`, seeded.blocked2 === true,
    `ステージ2ブロック=${seeded.blocked2}`);
  record(`${tag}-保存に発見済みが残る`, Array.isArray(seeded.savedPorts) && seeded.savedPorts.includes(1) && !seeded.savedPorts.includes(2),
    `visitedPorts=${JSON.stringify(seeded.savedPorts)}`);

  // ステージ選択でステージ1の名前が出ること
  await safeEval(page, () => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
  await sleep(1500);
  const cardText = await safeEval(page, () => {
    const items = [...document.querySelectorAll('.stage-list-item')];
    const first = items.find(el => (el.textContent || '').includes('1.'));
    return first ? first.textContent.replace(/\s+/g, ' ').trim() : '';
  });
  record(`${tag}-ステージ選択`, cardText.length > 0 && !cardText.includes('？？？'),
    `ステージ1カード: ${cardText.slice(0, 60)}`);
  await page.screenshot({ path: path.join(OUT, `${tag}-01-stage-select.png`), timeout: 180000 }).catch(e => console.log(`  [screenshot NG] ${tag}-01: ${String(e.message||e).slice(0,120)}`));

  // 出航してステージ1の港の近くへ寄せ、HUDの行き先表示を見る
  const dep = await depart(page);
  record(`${tag}-出航`, dep.active === true, `航行中=${dep.active}`);
  const port1 = await safeEval(page, () => {
    const layout = window.getSailLayout();
    const p = layout.ports.find(x => x.stageNo === 1);
    return { name: p.name, x: p.x, z: p.z, landRadius: p.landRadius };
  });
  await safeEval(page, ([bx, bz]) => {
    const boat = islandPort.userData.boat;
    boat.position.set(bx, boat.position.y, bz);
    if (typeof sailSpeed !== 'undefined') sailSpeed = 0;
  }, [port1.x + port1.landRadius + 6, port1.z]);
  let hud = '';
  {
    const tHud = Date.now();
    for (;;) {
      hud = await safeEval(page, () => {
        const el = document.getElementById('sailing-dest-label');
        return el ? el.textContent : '';
      });
      if (hud.includes(port1.name) || Date.now() - tHud > 180000) break;
      await sleep(1000);
    }
  }
  record(`${tag}-航行HUD`, hud.includes(port1.name) && !hud.includes('未発見'),
    `HUD: ${hud}`);
  await page.screenshot({ path: path.join(OUT, `${tag}-02-sailing-hud.png`), timeout: 180000 }).catch(e => console.log(`  [screenshot NG] ${tag}-02: ${String(e.message||e).slice(0,120)}`));

  // 海図: ステージ1は名前つき、ステージ2は名前なし、ステージ11は出ない
  await safeEval(page, () => { if (typeof window.openSeaChart === 'function') window.openSeaChart(); });
  await sleep(1500);
  let markers = null;
  {
    const tChart = Date.now();
    for (;;) {
      markers = await safeEval(page, () => {
        if (typeof window.getSailChartMarkers !== 'function') return null;
        return window.getSailChartMarkers().filter(m => m.kind === 'port').map(m => ({ stageNo: m.stageNo, name: m.name, visited: m.visited }));
      });
      if ((markers && markers.length > 0) || Date.now() - tChart > 120000) break;
      await sleep(1000);
    }
  }
  const m1 = markers && markers.find(m => m.stageNo === 1);
  const m2 = markers && markers.find(m => m.stageNo === 2);
  const m11 = markers && markers.find(m => m.stageNo === 11);
  record(`${tag}-海図ステージ1`, !!m1 && m1.name === port1.name && m1.visited === true,
    `マーカー: ${JSON.stringify(m1)}`);
  record(`${tag}-海図ステージ2は未発見`, !!m2 && m2.name === null && m2.visited === false,
    `マーカー: ${JSON.stringify(m2)}`);
  record(`${tag}-海図ステージ11は姿なし`, !m11,
    `ステージ11マーカー: ${JSON.stringify(m11 || null)}`);
  await page.screenshot({ path: path.join(OUT, `${tag}-03-sea-chart.png`), timeout: 180000 }).catch(e => console.log(`  [screenshot NG] ${tag}-03: ${String(e.message||e).slice(0,120)}`));
  await safeEval(page, () => { if (typeof window.closeSeaChart === 'function') window.closeSeaChart(); });
}

for (const [tag, viewport] of [['pc', { width: 1280, height: 800 }], ['phone', { width: 844, height: 390 }]]) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  try {
    await runFlow(page, tag);
  } catch (e) {
    record(`${tag}-例外`, false, String(e && e.message || e).slice(0, 300));
  }
  await context.close();
}

const ng = results.filter(r => !r.ok).length;
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results }, null, 2));
console.log(`\n結果: ${results.length - ng}/${results.length} OK`);
await browser.close();
server.close();
process.exit(ng > 0 ? 1 : 0);
