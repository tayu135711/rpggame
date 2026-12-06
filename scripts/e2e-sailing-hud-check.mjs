#!/usr/bin/env node
/* =========================================================
   航行中HUDの文字量・配置確認 (2026/12/06 追加)

   実ブラウザ (playwright-core + swiftshader) で
   「出航 → 航行中HUDの占有率測定・撮影 → 上陸確認 → 海上釣り →
    帰港」をスマホ横持ち (844x390, タッチ) と PC (1280x800) で通し、
   前方視界を塞ぐ常時表示が残っていないことを数値と画像で確かめる。
   使い方:
     npm run build
     E2E_LABEL=before node scripts/e2e-sailing-hud-check.mjs
   出力: e2e-report/sailing-hud-<label>/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const LABEL = process.env.E2E_LABEL || 'run';
const OUT = path.join(ROOT, 'e2e-report', `sailing-hud-${LABEL}`);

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
/* 重い環境では evaluate が遷移や負荷で落ちることがあるため、数回だけ再試行する */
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

/* ---------- 共通の進行ヘルパー (e2e-sailing-check と同系) ---------- */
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

async function closeLoginBonusIfOpen(page) {
  const visible = await safeEval(page, () => {
    const m = document.getElementById('login-bonus-modal');
    return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
  });
  if (visible) {
    await safeEval(page, () => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
    await sleep(500);
  }
  return visible;
}

async function openStageSelectViaPort(page, timeoutMs = 240000) {
  const t0 = Date.now();
  let away = false;
  let triedDirect = false;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('ステージ選択が開かない');
    // 港の近接判定は低FPS環境で不安定なため、45秒開かなければ直接開く
    // (港経由の導線自体は e2e-sailing-check が通しで確認している)
    if (!triedDirect && Date.now() - t0 > 45000) {
      triedDirect = true;
      const diag = await safeEval(page, () => {
        const out = {};
        try {
          out.waypoints = typeof islandTutorialWaypoints !== 'undefined' ? (islandTutorialWaypoints ? `array(${islandTutorialWaypoints.length})` : null) : 'undef';
          out.awaiting = typeof islandTutorialAwaitingDialogue !== 'undefined' ? islandTutorialAwaitingDialogue : 'undef';
          out.readyBefore = window.isIslandTutorialReadyToDepart ? window.isIslandTutorialReadyToDepart() : 'n/a';
          if (typeof islandTutorialWaypoints !== 'undefined') islandTutorialWaypoints = null;
          if (typeof islandTutorialAwaitingDialogue !== 'undefined') islandTutorialAwaitingDialogue = false;
          out.readyAfter = window.isIslandTutorialReadyToDepart ? window.isIslandTutorialReadyToDepart() : 'n/a';
          out.hasOpenFn = typeof openStageSelectScreen === 'function';
          out.unlockedBeforeOpen = window.isSailingUnlocked ? window.isSailingUnlocked() : 'n/a';
          if (out.hasOpenFn) openStageSelectScreen();
          out.called = true;
          out.unlockedAfterOpen = window.isSailingUnlocked ? window.isSailingUnlocked() : 'n/a';
          out.hasRecordAfter = typeof openedChestIds !== 'undefined' ? openedChestIds.has('stage-cleared:1') : 'n/a';
          try {
            const raw = localStorage.getItem('capture_rpg_save_v1') || '';
            out.saveHasRecord = raw.includes('stage-cleared:1');
            out.saveLen = raw.length;
          } catch (e) { out.saveErr = String(e); }
        } catch (e) { out.error = String(e && e.message || e); }
        const el = document.getElementById('stage-select-screen');
        out.elDisplay = el ? getComputedStyle(el).display : 'no-el';
        out.elRects = el ? el.getClientRects().length : -1;
        out.stageSelectOpen = typeof stageSelectOpen !== 'undefined' ? stageSelectOpen : 'undef';
        out.dlg = typeof dialogueOpen !== 'undefined' ? dialogueOpen : 'undef';
        out.confirm = window.confirmDialogOpen === true;
        return out;
      });
      console.log(`  直接オープン診断: ${JSON.stringify(diag)}`);
      await sleep(1000);
    }
    const s = await safeEval(page, () => {
      const shown = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
      return {
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        choice: shown(document.querySelector('.quiz-option-btn')),
        confirmYes: shown(document.getElementById('btn-generic-confirm-yes')),
        selectOpen: shown(document.getElementById('stage-select-screen')),
        unlocked: window.isSailingUnlocked ? window.isSailingUnlocked() : 'n/a',
        hasRecord: typeof openedChestIds !== 'undefined' ? openedChestIds.has('stage-cleared:1') : 'n/a',
        stage2Unlocked: typeof STAGES !== 'undefined' ? !!(STAGES.find(x => x.no === 2) || {}).unlocked : 'n/a',
        flag: (window.FEATURE_FLAGS && window.FEATURE_FLAGS.sailing) ?? 'n/a',
      };
    });
    if (s.unlocked !== true) {
      console.log(`  [diag] unlocked=${s.unlocked} hasRecord=${s.hasRecord} stage2=${s.stage2Unlocked} flag=${s.flag} dlg=${s.dlg} confirm=${s.confirmYes} select=${s.selectOpen}`);
      const calls = await safeEval(page, () => ({
        marker: window.__bootMarker || 'GONE',
        calls: (window.__resetCalls || []).map(c => `${c.name} :: ${String(c.stack).split('\n').slice(1, 4).join(' <- ')}`),
        titleShown: (() => { const el = document.getElementById('title-screen'); return !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0; })(),
      }));
      console.log(`  [diag] marker/calls/title: ${JSON.stringify(calls)}`);
    }
    if (s.selectOpen) return;
    if (await closeLoginBonusIfOpen(page)) continue;
    if (s.choice) {
      await safeEval(page, () => document.querySelector('.quiz-option-btn')?.click());
      await sleep(300);
      continue;
    }
    if (s.dlg) {
      await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(150);
      continue;
    }
    if (s.confirmYes) {
      await safeEval(page, () => document.getElementById('btn-generic-confirm-yes').click());
      await sleep(600);
      continue;
    }
    await safeEval(page, (a) => {
      islandPlayer.position.set(PORT_POS.x + (a ? 2.6 : 0), 0, PORT_POS.z + (a ? 2.6 : 0));
    }, away);
    away = !away;
    await sleep(1200);
  }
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

/* Playwrightの可視待ちは重い環境で不安定なため、evaluateポーリングで待つ */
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

/* 起動を速くするため、通しプレイ検証の既存セーブ (ステージ2クリア済み) を
   localStorage に仕込んで「つづきから」で入る。セーブが無ければ新規開始に落とす。 */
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
  // Service Worker の初回有効化で controllerchange → location.reload() が走り、
  // 起動途中の状態が消えてしまうため、検証では SW 自体を止める (ゲーム動作には不要)
  await page.route('**/sw.js', (r) => r.abort()).catch(() => {});
  await page.addInitScript((entries) => {
    for (const [k, v] of entries) { try { localStorage.setItem(k, v); } catch (e) { /* noop */ } }
    // 検証環境 (swiftshader) の負荷を下げるため軽量プリセットで描く (HUDの配置には影響しない)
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
    console.log('  つづきからで開始');
    await safeEval(page, () => document.getElementById('btn-title-continue').click());
  } else {
    console.log('  はじめからで開始 (見た目選択→導入を送る)');
    await waitVisible(page, '#btn-title-new');
    await safeEval(page, () => document.getElementById('btn-title-new').click());
    const t0 = Date.now();
    for (;;) {
      const st = await safeEval(page, () => ({
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
      }));
      if (st.appearance) break;
      if (st.confirm) {
        await safeEval(page, () => document.getElementById('btn-generic-confirm-yes').click());
      }
      if (Date.now() - t0 > 300000) throw new Error('見た目選択が出ない');
      await sleep(700);
    }
    await waitVisible(page, '#btn-appearance-start', 300000);
    await safeEval(page, () => document.getElementById('btn-appearance-start').click());
  }
  await waitIslandControllable(page, 600000);
  // 出航できる状態に整える (クリア記録と釣り道具。セーブ仕込み済みならほぼ素通り)
  await safeEval(page, () => {
    // 島チュートリアルのツアーが復帰していると港から出発できないため、完了状態にする
    if (typeof islandTutorialWaypoints !== 'undefined') islandTutorialWaypoints = null;
    if (typeof islandTutorialAwaitingDialogue !== 'undefined') islandTutorialAwaitingDialogue = false;
    openedChestIds.add('stage-cleared:1');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 2) s.unlocked = true; });
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
      const t = ENEMY_TYPES.find(x => x && x.name);
      const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (m) party.push(m);
    }
    if (typeof fishingRodTier !== 'undefined' && fishingRodTier <= 0) fishingRodTier = 1;
    if (typeof baitCount !== 'undefined' && baitCount <= 0) baitCount = 5;
    saveGame(false);
    return {
      unlocked: window.isSailingUnlocked ? window.isSailingUnlocked() : 'n/a',
      cleared1: typeof isStageCleared === 'function' ? isStageCleared(1) : 'n/a',
      flag: (window.FEATURE_FLAGS && window.FEATURE_FLAGS.sailing) ?? 'n/a',
    };
  }).then((r) => console.log(`  仕込み後の解放状態: ${JSON.stringify(r)}`));
  // 状態が勝手に戻る原因を特定するため、リセット系関数の呼び出しを記録する
  await safeEval(page, () => {
    window.__resetCalls = [];
    const wrap = (name) => {
      try {
        const orig = eval(name);
        if (typeof orig !== 'function') return;
        eval(`${name} = function (...args) { window.__resetCalls.push({ name: '${name}', stack: new Error().stack }); return orig.apply(this, args); }`);
      } catch (e) { /* noop */ }
    };
    wrap('loadGame');
    wrap('startNewGameConfirmed');
    wrap('resetGameState');
    wrap('deleteSave');
    window.__bootMarker = 'marker-' + Date.now();
    return {
      marker: window.__bootMarker,
      loadGameWrapped: typeof loadGame === 'function' && String(loadGame).includes('__resetCalls'),
    };
  }).then((r) => console.log(`  記録用フック: ${JSON.stringify(r)}`));
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) console.log('  [nav] framenavigated'); });
  page.on('pageerror', (e) => console.log(`  [pageerror] ${String(e && e.message || e).slice(0, 200)}`));
  await sleep(600);
  await closeLoginBonusIfOpen(page);
}

async function depart(page) {
  await openStageSelectViaPort(page);
  // 船オブジェクトと解放状態がそろうまで待ってから出航ボタンを押す
  const t0 = Date.now();
  for (;;) {
    const ready = await safeEval(page, () => ({
      unlocked: window.isSailingUnlocked ? window.isSailingUnlocked() : false,
      boat: typeof islandPort !== 'undefined' && !!islandPort && !!islandPort.userData.boat,
      btnShown: (() => { const b = document.getElementById('btn-sail-depart'); return !!b && b.style.display !== 'none'; })(),
      flag: (window.FEATURE_FLAGS && window.FEATURE_FLAGS.sailing) ?? 'n/a',
      cleared1: typeof isStageCleared === 'function' ? isStageCleared(1) : 'n/a',
      hasRecord: typeof openedChestIds !== 'undefined' ? openedChestIds.has('stage-cleared:1') : 'n/a',
      stage2Unlocked: typeof STAGES !== 'undefined' ? !!(STAGES.find(s => s.no === 2) || {}).unlocked : 'n/a',
    }));
    if (ready.unlocked && ready.boat && ready.btnShown) break;
    if (Date.now() - t0 > 120000) {
      console.log(`  出航準備がそろわない: ${JSON.stringify(ready)}`);
      break;
    }
    await sleep(1000);
  }
  await safeEval(page, () => document.getElementById('btn-sail-depart').click());
  // 航行が始まるまで待つ (始まらなければ理由を出して押し直す)
  const t1 = Date.now();
  for (;;) {
    const s = await safeEval(page, () => ({
      active: window.isSailingActive ? window.isSailingActive() : false,
      hud: (() => { const h = document.getElementById('sailing-hud'); return !!h && h.style.display !== 'none'; })(),
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      toast: (() => { const t = document.getElementById('toast'); return t ? t.textContent.trim() : ''; })(),
    }));
    if (s.active) {
      const diag = await safeEval(page, () => ({
        marker: window.__bootMarker || 'GONE',
        timeOrigin: Math.round(performance.timeOrigin),
        titleShown: (() => { const el = document.getElementById('title-screen'); return !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0; })(),
        islandShown: (() => { const el = document.getElementById('island-overlay'); return !!el && getComputedStyle(el).display !== 'none'; })(),
        active: window.isSailingActive ? window.isSailingActive() : 'n/a',
      }));
      console.log(`  出航直後診断: ${JSON.stringify(diag)}`);
      return s;
    }
    if (s.dlg) {
      await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    } else if (Date.now() - t1 > 10000) {
      await safeEval(page, () => document.getElementById('btn-sail-depart')?.click());
    }
    if (Date.now() - t1 > 90000) {
      console.log(`  航行が始まらない: ${JSON.stringify(s)}`);
      return s;
    }
    await sleep(800);
  }
}

/* 常時表示UIの占有率測定 (前方視界ゾーン = 中央25-75% x 上8-62%) */
async function measureHud(page) {
  return page.evaluate(() => {
    const vw = innerWidth, vh = innerHeight;
    const zone = { x0: vw * 0.25, x1: vw * 0.75, y0: vh * 0.08, y1: vh * 0.62 };
    const zoneArea = (zone.x1 - zone.x0) * (zone.y1 - zone.y0);
    const items = [];
    const add = (name, el) => {
      if (!el) { items.push({ name, visible: false, areaPct: 0, zonePct: 0 }); return; }
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const visible = cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05 && r.width > 0 && r.height > 0;
      const area = visible ? r.width * r.height : 0;
      const ix = Math.max(0, Math.min(r.right, zone.x1) - Math.max(r.left, zone.x0));
      const iy = Math.max(0, Math.min(r.bottom, zone.y1) - Math.max(r.top, zone.y0));
      items.push({
        name, visible,
        x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
        areaPct: +(100 * area / (vw * vh)).toFixed(2),
        zonePct: +(100 * (visible ? ix * iy : 0) / zoneArea).toFixed(2),
        text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60),
      });
    };
    add('stamina-badge', document.getElementById('stamina-badge'));
    document.querySelectorAll('.currency-badge').forEach((el, i) => add('currency-' + i, el));
    add('weather', document.getElementById('island-weather-line'));
    add('dest-label', document.getElementById('sailing-dest-label'));
    add('return-btn', document.getElementById('btn-sail-return'));
    add('hint', document.getElementById('sailing-hint'));
    add('hanasu', document.getElementById('mobile-action'));
    add('joystick', document.getElementById('joystick-base'));
    add('fullscreen', document.getElementById('btn-fullscreen-toggle'));
    const totalPct = +items.reduce((s, i) => s + i.areaPct, 0).toFixed(2);
    const zonePct = +items.reduce((s, i) => s + i.zonePct, 0).toFixed(2);
    return { vw, vh, items, totalPct, zonePct };
  });
}

function printMeasure(tag, m) {
  console.log(`  --- ${tag} (${m.vw}x${m.vh}) 常時UI合計=${m.totalPct}% 前方ゾーン占有=${m.zonePct}%`);
  for (const i of m.items) {
    console.log(`      ${i.name}: visible=${i.visible} ${i.visible ? `(${i.x},${i.y} ${i.w}x${i.h}) area=${i.areaPct}% zone=${i.zonePct}% 「${i.text}」` : ''}`);
  }
}

/** 開いている会話を最後まで送って閉じる (確認プロンプトは会話中に出ないため) */
async function closeDialogue(page, timeoutMs = 60000) {
  const t0 = Date.now();
  for (;;) {
    const s = await safeEval(page, () => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      choice: !!document.querySelector('.quiz-option-btn'),
    }));
    if (!s.dlg) return true;
    if (s.choice) {
      await page.click('.quiz-option-btn', { timeout: 5000 }).catch(() => {});
    } else {
      await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    }
    if (Date.now() - t0 > timeoutMs) return false;
    await sleep(500);
  }
}

/** 船を指定地点へ寄せ続けながら確認ダイアログを待つ (潮流で流れる・会話が割り込む対策) */
async function waitConfirmNear(page, placeFn, timeoutMs = 60000) {
  const t0 = Date.now();
  for (;;) {
    await safeEval(page, placeFn);
    const msg = await waitConfirm(page, 8000);
    if (msg) return msg;
    await closeDialogue(page, 15000);
    if (Date.now() - t0 > timeoutMs) return null;
  }
}

async function waitConfirm(page, timeoutMs = 30000) {
  const t0 = Date.now();
  for (;;) {
    const s = await safeEval(page, () => {
      const yes = document.getElementById('btn-generic-confirm-yes');
      const msg = document.getElementById('generic-confirm-message');
      return {
        open: !!yes && yes.getClientRects().length > 0 && getComputedStyle(yes).display !== 'none',
        message: msg ? msg.textContent.trim() : '',
      };
    });
    if (s.open) return s.message;
    if (Date.now() - t0 > timeoutMs) return null;
    await sleep(400);
  }
}

const report = { label: LABEL, measures: {} };
const sailZone = (m) => +m.items.filter(i => ['dest-label', 'return-btn', 'hint', 'hanasu'].includes(i.name)).reduce((s, i) => s + i.zonePct, 0).toFixed(2);

const ONLY = process.env.E2E_ONLY || '';
try {
  if (ONLY !== 'pc') {
  /* ===== スマホ横持ち (844x390, タッチ) ===== */
  const phoneCtx = await browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
  });
  const phone = await phoneCtx.newPage();
  phone.on('framenavigated', (f) => { if (f === phone.mainFrame()) console.log(`  [nav] ${f.url()}`); });
  phone.on('load', () => console.log('  [nav] load event'));
  phone.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));
  await bootToIsland(phone);
  record('phone-boot', true, '新規開始→セーブ仕込み→島に到着');

  const dep = await depart(phone);
  record('phone-depart', dep.active && dep.hud, `航行開始=${dep.active} 航行HUD=${dep.hud}`);

  // 出航直後 (ヒント表示中のはず) の測定と撮影
  await sleep(600);
  const m0 = await measureHud(phone);
  report.measures.phoneAtDepart = m0;
  printMeasure('phone 出航直後', m0);
  await phone.screenshot({ timeout: 120000, animations: 'disabled', path: path.join(OUT, 'phone-at-depart.png') });

  // 少し航行してから (ヒントが消えた後) の測定と撮影
  await safeEval(phone, () => { const b = islandPort.userData.boat; b.position.x -= 6; b.position.z -= 4; });
  await sleep(9000);
  const m1 = await measureHud(phone);
  report.measures.phoneSailing = m1;
  printMeasure('phone 航行中 (9秒後)', m1);
  await phone.screenshot({ timeout: 120000, animations: 'disabled', path: path.join(OUT, 'phone-sailing.png') });

  const hintAfter = m1.items.find(i => i.name === 'hint');
  record('phone-hint-transient', !!hintAfter && !hintAfter.visible,
    `9秒後のヒント表示=${hintAfter ? hintAfter.visible : '要素なし'} (常時表示でないこと)`);
  const hanasu = m1.items.find(i => i.name === 'hanasu');
  record('phone-hanasu-hidden', !!hanasu && !hanasu.visible,
    `航行中の「はなす」表示=${hanasu ? hanasu.visible : '要素なし'} (出ていないこと)`);
  const dest = m1.items.find(i => i.name === 'dest-label');
  record('phone-dest-compact', !!dest && dest.visible && dest.text.length <= 24 && !dest.text.includes('いちばん近い島'),
    `行き先表示=「${dest ? dest.text : ''}」 (${dest ? dest.text.length : 0}文字)`);
  record('phone-forward-clear', sailZone(m1) <= 1,
    `前方ゾーン占有率: 航行HUD分=${sailZone(m1)}% (1%以下が目安) / 全UI=${m1.zonePct}% (天気ピル分は別タスクで削除中)`);
  const ret = m1.items.find(i => i.name === 'return-btn');
  record('phone-return-visible', !!ret && ret.visible, `「港にもどる」表示=${ret ? ret.visible : '要素なし'}`);

  /* 上陸確認: ステージ1の桟橋近くへ寄せる */
  await closeDialogue(phone);
  const landMsg = await waitConfirmNear(phone, () => {
    const port = window.getSailLayout().ports.find(p => p.stageNo === 1);
    const dock = sailDockPoint(port);
    const boat = islandPort.userData.boat;
    boat.position.set(dock.x, boat.position.y, dock.z);
    if (typeof sailSpeed !== 'undefined') sailSpeed = 0;
  });
  record('phone-landing-prompt', !!landMsg && landMsg.includes('上陸'),
    `上陸確認=${landMsg ? `「${landMsg}」` : '出なかった'}`);
  await phone.screenshot({ timeout: 120000, animations: 'disabled', path: path.join(OUT, 'phone-landing-prompt.png') });
  if (landMsg) {
    await safeEval(phone, () => document.getElementById('btn-generic-confirm-no').click());
    await sleep(600);
  }

  /* 海上釣り: 魚影スポットへ寄せて止まる */
  await closeDialogue(phone);
  const fishSpot = await safeEval(phone, () => window.getSailLayout().fishSpots.find(s => s.areaId === 1));
  const fishMsg = await waitConfirmNear(phone, () => {
    const spot = window.getSailLayout().fishSpots.find(s => s.areaId === 1);
    const boat = islandPort.userData.boat;
    boat.position.set(spot.x, boat.position.y, spot.z);
    if (typeof sailSpeed !== 'undefined') sailSpeed = 0;
  });
  record('phone-fishing-prompt', !!fishMsg && fishMsg.includes('釣り'),
    `釣り確認=${fishMsg ? `「${fishMsg}」` : '出なかった'} (spot=${fishSpot.x},${fishSpot.z})`);
  if (fishMsg) {
    await safeEval(phone, () => document.getElementById('btn-generic-confirm-yes').click());
    // 釣り開始の確認パネル (showFishingStartConfirm) が出たら「なげる」を押す
    const tStart = Date.now();
    for (;;) {
      const panel = await safeEval(phone, () => {
        const el = document.getElementById('fishing-start-confirm-panel');
        return !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
      });
      if (panel) {
        await safeEval(phone, () => document.getElementById('btn-fishing-start-yes').click());
        break;
      }
      if (Date.now() - tStart > 20000) break;
      await sleep(400);
    }
    // 釣りが始まった瞬間を捉える (あわせ待ちの間に状態と「はなす」を読む)
    let fishState = { state: 'idle', hanasuVisible: false };
    const tFish = Date.now();
    for (;;) {
      fishState = await safeEval(phone, () => ({
        state: window.getSailSeaFishState ? window.getSailSeaFishState() : 'unknown',
        hanasuVisible: (() => { const el = document.getElementById('mobile-action'); if (!el) return false; const cs = getComputedStyle(el); return cs.display !== 'none' && el.getClientRects().length > 0; })(),
      }));
      if (fishState.state !== 'idle') break;
      if (Date.now() - tFish > 20000) break;
      await sleep(300);
    }
    record('phone-fishing-started', fishState.state !== 'idle',
      `海上釣り状態=${fishState.state}`);
    record('phone-hanasu-during-fishing', fishState.hanasuVisible,
      `釣り中の「はなす」表示=${fishState.hanasuVisible} (あわせ用に出ていること)`);
    await phone.screenshot({ timeout: 120000, animations: 'disabled', path: path.join(OUT, 'phone-fishing.png') });
  }

  /* 帰港: 「港にもどる」で島へ戻り、はなすが復帰すること */
  await safeEval(phone, () => document.getElementById('btn-sail-return').click());
  await sleep(2500);
  const back = await safeEval(phone, () => ({
    active: window.isSailingActive ? window.isSailingActive() : false,
    hudHidden: (() => { const h = document.getElementById('sailing-hud'); return !!h && h.style.display === 'none'; })(),
    hanasuVisible: (() => { const el = document.getElementById('mobile-action'); if (!el) return false; const cs = getComputedStyle(el); return cs.display !== 'none' && el.getClientRects().length > 0; })(),
  }));
  record('phone-return-to-port', !back.active && back.hudHidden && back.hanasuVisible,
    `帰港後: 航行中=${back.active} HUD非表示=${back.hudHidden} はなす復帰=${back.hanasuVisible}`);
  await phone.screenshot({ timeout: 120000, animations: 'disabled', path: path.join(OUT, 'phone-back-at-port.png') });
  await phoneCtx.close();
  }

  if (ONLY !== 'phone') {
  /* ===== PC (1280x800) ===== */
  const pcCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const pc = await pcCtx.newPage();
  pc.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));
  await bootToIsland(pc);
  const depPc = await depart(pc);
  record('pc-depart', depPc.active && depPc.hud, `航行開始=${depPc.active} 航行HUD=${depPc.hud}`);
  await safeEval(pc, () => { const b = islandPort.userData.boat; b.position.x -= 6; b.position.z -= 4; });
  await sleep(9000);
  const mPc = await measureHud(pc);
  report.measures.pcSailing = mPc;
  printMeasure('PC 航行中 (9秒後)', mPc);
  await pc.screenshot({ timeout: 120000, animations: 'disabled', path: path.join(OUT, 'pc-sailing.png') });
  const hintPc = mPc.items.find(i => i.name === 'hint');
  record('pc-hint-transient', !!hintPc && !hintPc.visible,
    `9秒後のヒント表示=${hintPc ? hintPc.visible : '要素なし'}`);
  record('pc-forward-clear', sailZone(mPc) <= 1,
    `前方ゾーン占有率: 航行HUD分=${sailZone(mPc)}% (1%以下が目安) / 全UI=${mPc.zonePct}%`);
  await closeDialogue(pc);
  await safeEval(pc, () => document.getElementById('btn-sail-return').click());
  let backPc = true;
  const tRet = Date.now();
  for (;;) {
    const s = await safeEval(pc, () => ({
      active: window.isSailingActive ? window.isSailingActive() : false,
      confirm: (() => { const y = document.getElementById('btn-generic-confirm-yes'); return !!y && y.getClientRects().length > 0; })(),
    }));
    backPc = s.active;
    if (!s.active) break;
    if (s.confirm) await safeEval(pc, () => document.getElementById('btn-generic-confirm-yes').click());
    if (Date.now() - tRet > 30000) break;
    await sleep(600);
  }
  record('pc-return-to-port', !backPc, `帰港後の航行中=${backPc}`);
  await pcCtx.close();
  }
} catch (e) {
  record('fatal', false, String(e && e.message || e).slice(0, 300));
}

report.results = results;
await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
const ng = results.filter(r => !r.ok).length;
console.log(`\n結果: ${results.length - ng}/${results.length} OK (NG=${ng}) label=${LABEL}`);
await browser.close();
server.close();
process.exit(ng > 0 ? 1 : 0);
