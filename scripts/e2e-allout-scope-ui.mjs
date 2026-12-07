#!/usr/bin/env node
/* =========================================================
   総攻撃の対象範囲とUI占有の実ブラウザ確認 (2026/12/07 実機報告)
   1. 通常総攻撃(ロックなし)が選んだ敵1体に集中するか
   2. 特殊総攻撃(連携攻撃)がロック対象1体だけに当たるか
   3. 総攻撃UI(胃袋パネルのボタン群・連携バナー)の画面占有率(844x390)
   使い方:
     npm run build
     E2E_PHASE=before node scripts/e2e-allout-scope-ui.mjs
     E2E_PHASE=after  node scripts/e2e-allout-scope-ui.mjs
   出力: e2e-report/allout-scope-ui/<phase>/
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const PHASE = process.env.E2E_PHASE || 'after';
const OUT = path.join(ROOT, 'e2e-report', 'allout-scope-ui', PHASE);

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp' };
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
  results.push({ id, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? '  [OK]  ' : '  [NG]  '} ${id}: ${detail}`);
}

const fullChrome = `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || (existsSync(fullChrome) ? fullChrome : undefined),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const VW = 844, VH = 390;
const context = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 0.5, serviceWorkers: 'block' });
const page = await context.newPage();
page.on('pageerror', e => console.log('  [pageerror]', String(e).slice(0, 220)));
const ev = (fn, arg) => page.evaluate(fn, arg);

async function closeLoginBonusIfOpen() {
  for (let i = 0; i < 12; i++) {
    const target = await ev(() => {
      const visible = (id) => {
        const m = document.getElementById(id);
        return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
      };
      if (visible('login-bonus-modal')) return 'btn-login-bonus-close';
      if (visible('daily-notice-modal')) return 'btn-daily-notice-ok';
      return null;
    }).catch(() => null);
    if (!target) break;
    await ev((id) => document.getElementById(id)?.click(), target);
    await sleep(600);
  }
}

async function bootToIsland() {
  // 実績のある起動手順(e2e-sea-chart-check と同じ): SWを止め、描画を軽くし、
  // 後読みスクリプトがそろってからタイトルを操作する(読み込み中の操作は詰まる)
  await page.route('**/sw.js', (r) => r.abort()).catch(() => {});
  await page.addInitScript(() => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30,
        showFps: false, shake: 'off', flash: 'off', hitStop: 'off', cinema: 'off',
        textSpeed: 'instant', textSize: 'normal', cameraDistance: 'normal',
      }));
    } catch (e) { /* noop */ }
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
  // タイトルは「タップしてスタート」のあとにメニューが出る。スマホ横持ちでは
  // ボタンが最初から見えるとは限らないので、タイトル画面をタップして進める。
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
      await page.mouse.click(VW / 2, VH / 2).catch(() => {});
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
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
        startReady: !!start && !!rect && rect.width > 0 && rect.height > 0 && getComputedStyle(start).display !== 'none',
      };
    }).catch(() => ({ confirm: false, startReady: false }));
    if (i % 20 === 0) console.log('  [boot] appearance-wait ' + JSON.stringify(st));
    if (st.startReady) break;
    if (st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes')?.click());
    await sleep(500);
  }
  console.log('  [boot] appearance ready, click start');
  await ev(() => document.getElementById('btn-appearance-start').click());
  const t0 = Date.now();
  let lastLog = 0;
  for (;;) {
    if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
    const s = await ev(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    }));
    if (Date.now() - lastLog > 30000) { lastLog = Date.now(); console.log('  [boot] island-wait ' + JSON.stringify(s)); }
    if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(120); continue; }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(900);
  await closeLoginBonusIfOpen();
  await ev(() => {
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.seenTakeoBattlePractice = true;
    storyFlags.seenTakeoFirstBattleAdvice = true;
    storyFlags.seenNutritionTutorial = true;
    storyFlags.seenTakeoAdviceAllOut = true;
    if (typeof window.recruitTakeoPermanently === 'function') window.recruitTakeoPermanently();
  });
  await sleep(600);
  await closeLoginBonusIfOpen();
}

async function waitCommandReady(timeoutMs = 300000) {
  const t0 = Date.now();
  for (;;) {
    const s = await ev(() => {
      const b = document.getElementById('btn-normal-atk');
      return {
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        inBattle: typeof battleState !== 'undefined' && !!battleState,
        enemies: (typeof battleState !== 'undefined' && battleState) ? battleState.enemies.length : 0,
        ready: !!b && b.offsetParent !== null && !b.disabled,
        practice: typeof battleTutorialPracticeActive !== 'undefined' ? battleTutorialPracticeActive : null,
      };
    });
    if (s.inBattle && s.ready) return s;
    if (Date.now() - t0 > timeoutMs) throw new Error('コマンド選択にならない: ' + JSON.stringify(s));
    if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
    if (s.practice) {
      await ev(() => {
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

async function startBattleWithGroup(minEnemies) {
  for (let attempt = 0; attempt < 10; attempt++) {
    await ev(() => {
      if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
      reloadCurrentStage(1);
    });
    await sleep(2000);
    await ev(() => {
      spawnEnemy(player.position.x + 2.5, player.position.z, [0, 1, 2, 3, 4]);
      const seed = enemies.find(x => x.alive);
      // 敵3体を確実に出すため、指定数グループの経路(eventGroupSize)を使う
      seed.eventGroupSize = 3;
      startBattle(seed);
    });
    const s = await waitCommandReady();
    if (s.enemies >= minEnemies) return s.enemies;
    console.log(`  [battle] 敵${s.enemies}体のため再抽選 (${attempt + 1})`);
    // 逃げて戦闘を終える
    await ev(() => { const b = document.getElementById('btn-run'); if (b && !b.disabled) b.click(); });
    const t0 = Date.now();
    for (;;) {
      const done = await ev(() => typeof battleState === 'undefined' || !battleState);
      if (done) break;
      if (Date.now() - t0 > 60000) {
        // 逃げられない場合は敵を倒して終える
        await ev(() => { if (battleState) battleState.enemies.forEach(e => { e.hp = 0; }); });
        await sleep(3000);
        break;
      }
      await sleep(500);
    }
    await sleep(1500);
  }
  throw new Error('敵3体以上の戦闘を作れない');
}

async function snapshotEnemies() {
  return ev(() => battleState.enemies.map(e => ({ name: e.type.name, hp: e.hp, maxHp: e.maxHp })));
}

async function waitAllOutDone(timeoutMs = 180000) {
  const t0 = Date.now();
  // まず総攻撃が始まるのを待つ
  for (;;) {
    const started = await ev(() => !!window.isAllOutAttackInProgress);
    if (started) break;
    if (Date.now() - t0 > 30000) throw new Error('総攻撃が始まらない');
    await sleep(200);
  }
  for (;;) {
    const s = await ev(() => ({
      inProgress: !!window.isAllOutAttackInProgress,
      inBattle: typeof battleState !== 'undefined' && !!battleState,
    }));
    if (!s.inProgress) return s;
    if (Date.now() - t0 > timeoutMs) throw new Error('総攻撃が終わらない');
    await sleep(400);
  }
}

async function measureRect(sel) {
  return ev((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || r.width === 0) return null;
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  }, sel);
}
const occ = (r) => r ? (r.w * r.h) / (VW * VH) * 100 : 0;

try {
  await bootToIsland();
  const nEnemies = await startBattleWithGroup(3);
  record('battle-group', nEnemies >= 3, `敵${nEnemies}体の戦闘を開始`);

  // 誰も倒れないよう敵HPを大きくし、味方の攻撃力を固定する
  await ev(() => {
    battleState.enemies.forEach(e => { e.hp = 99999; e.maxHp = 99999; });
    const fighters = (typeof getPartyFighters === 'function') ? getPartyFighters() : [];
    fighters.forEach(f => { f.atk = 30; f.hp = f.maxHp = 9999; });
    if (typeof updateHpBar === 'function') updateHpBar();
    if (typeof updateAllyHpList === 'function') updateAllyHpList();
  });
  await sleep(600);

  const partySize = await ev(() => (typeof getPartyFighters === 'function') ? getPartyFighters().filter(f => f.hp > 0).length : 0);
  record('party-size', partySize >= 2, `味方${partySize}人`);

  // --- UI占有の測定(コマンド選択中) ---
  const panelRect = await measureRect('#battle-nutrition-feedback');
  const specialRect = await measureRect('.nutrition-all-out-trigger');
  const normalRect = await measureRect('.normal-all-out-trigger');
  const planRect = await measureRect('.battle-nutrition-plan');
  const uiMeasure = {
    panel: panelRect, panelOcc: occ(panelRect),
    specialBtn: specialRect, specialOcc: occ(specialRect),
    normalBtn: normalRect, normalOcc: occ(normalRect),
    plan: planRect, planOcc: occ(planRect),
  };
  console.log('  [measure] ' + JSON.stringify(uiMeasure));
  await page.screenshot({ path: path.join(OUT, 'command-844x390.png') });

  // --- Case A: 通常総攻撃(ロックなし、選択は敵[1]) ---
  const beforeA = await snapshotEnemies();
  await ev(() => { battleState.targetIdx = 1; battleState.isLockedOn = false; if (typeof updateHpBar === 'function') updateHpBar(); });
  await sleep(300);
  await ev(() => { const b = document.querySelector('.normal-all-out-trigger'); if (b) b.click(); });
  await waitAllOutDone();
  await sleep(800);
  const afterA = await snapshotEnemies();
  const deltasA = beforeA.map((b, i) => ({ name: b.name, dmg: b.hp - (afterA[i] ? afterA[i].hp : 0) }));
  const damagedA = deltasA.filter(d => d.dmg > 0);
  console.log('  [caseA] ' + JSON.stringify(deltasA));
  record('normal-allout-single-target', damagedA.length === 1 && deltasA[1].dmg > 0,
    `通常総攻撃(ロックなし・選択=敵[1])でダメージを受けた敵: ${damagedA.map(d => d.name + ':' + d.dmg).join(', ') || 'なし'}`);

  // 次のコマンド選択まで待つ(敵のターンが終わる)
  await waitCommandReady(240000);
  await ev(() => { battleState.enemies.forEach(e => { e.hp = 99999; e.maxHp = 99999; }); if (typeof updateHpBar === 'function') updateHpBar(); });
  await sleep(400);

  // --- Case B: 特殊総攻撃(連携攻撃、ロック対象=敵[2]) ---
  const beforeB = await snapshotEnemies();
  await ev(() => {
    if (typeof addNutrient === 'function') addNutrient('protein');
    battleState.targetIdx = 2;
    battleState.isLockedOn = true;
    if (typeof updateHpBar === 'function') updateHpBar();
    if (typeof updateNutritionBattleUI === 'function') updateNutritionBattleUI();
  });
  await sleep(500);
  await ev(() => { const b = document.querySelector('.nutrition-all-out-trigger'); if (b) b.click(); });

  // バナーの測定と撮影
  let bannerRect = null;
  {
    const t0 = Date.now();
    for (;;) {
      bannerRect = await measureRect('#coop-banner');
      if (bannerRect) break;
      if (Date.now() - t0 > 30000) break;
      await sleep(150);
    }
  }
  if (bannerRect) {
    await page.screenshot({ path: path.join(OUT, 'coop-banner-844x390.png') });
  }
  const bannerOcc = occ(bannerRect);
  console.log('  [measure] banner=' + JSON.stringify(bannerRect) + ' occ=' + bannerOcc.toFixed(2) + '%');
  record('coop-banner-measured', !!bannerRect, bannerRect ? `バナー ${Math.round(bannerRect.w)}x${Math.round(bannerRect.h)}px 占有${bannerOcc.toFixed(1)}%` : 'バナーを測れなかった');

  await waitAllOutDone(240000);
  await sleep(800);
  const afterB = await snapshotEnemies();
  const deltasB = beforeB.map((b, i) => ({ name: b.name, dmg: b.hp - (afterB[i] ? afterB[i].hp : 0) }));
  const damagedB = deltasB.filter(d => d.dmg > 0);
  console.log('  [caseB] ' + JSON.stringify(deltasB));
  record('coop-single-target', damagedB.length === 1 && deltasB[2].dmg > 0,
    `特殊総攻撃(ロック=敵[2])でダメージを受けた敵: ${damagedB.map(d => d.name + ':' + d.dmg).join(', ') || 'なし'}`);

  await page.screenshot({ path: path.join(OUT, 'after-coop-844x390.png') });

  const report = { phase: PHASE, viewport: { w: VW, h: VH }, uiMeasure, banner: bannerRect, bannerOcc, deltasA, deltasB, results };
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
} catch (e) {
  record('fatal', false, e.message);
  await page.screenshot({ path: path.join(OUT, 'fatal.png') }).catch(() => {});
}

await browser.close();
server.close();
const failed = results.filter(r => !r.ok).length;
console.log(`\n総攻撃E2E (${PHASE}): ${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
