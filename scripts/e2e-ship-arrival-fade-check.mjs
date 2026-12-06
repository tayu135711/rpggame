#!/usr/bin/env node
/* =========================================================
   船で島に到着した時の黒画面の再現・回帰確認 (2026/12/06 追加)

   実ブラウザ (playwright-core + swiftshader) で船の到着遷移を
   複数パターン通し、遷移後に #opening-fade が解除されている
   (不透明な黒で残っていない) ことを確認する。
     A. ステージ1の島へ上陸 → ステージ入場
     B. 港にもどる (帰港)
     C. 実りのオアシス (stageNo 99) へ上陸
     D. 海域ゲート通過 (ひだまり海 → うみかぜ海)
   各パターンでフェード要素の状態 (opacity / class / display) と
   スクリーンショットを残す。PC横画面とスマホ横持ち (844x390) の
   両方で実行する (E2E_VIEWPORT=phone でスマホのみ)。
   使い方:
     npm run build
     node scripts/e2e-ship-arrival-fade-check.mjs
   出力: e2e-report/ship-arrival-fade/
   npm test には含めない (ブラウザが必要なため)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'ship-arrival-fade' + (process.env.E2E_PATTERNS ? '-' + process.env.E2E_PATTERNS.toLowerCase().replace(/[^a-z0-9]/g, '') : ''));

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

const VIEWPORTS = process.env.E2E_VIEWPORT === 'phone'
  ? [{ name: 'phone', width: 844, height: 390 }]
  : process.env.E2E_VIEWPORT === 'pc'
    ? [{ name: 'pc', width: 1280, height: 720 }]
    : [{ name: 'pc', width: 1280, height: 720 }, { name: 'phone', width: 844, height: 390 }];

const SAVE_SEED_PATH = process.env.E2E_SAVE_SEED || path.join(ROOT, '..', 'playthrough-run', 'save-after-stage-2.json');
let saveSeed = null;
try { saveSeed = JSON.parse(await readFile(SAVE_SEED_PATH, 'utf8')); } catch { saveSeed = null; }

for (const vp of VIEWPORTS) {
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block' });
  if (saveSeed) {
    await page.addInitScript((seed) => {
      try { for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v); } catch {}
    }, saveSeed);
  }
  const pageErrors = [];
  page.on('pageerror', (e) => { pageErrors.push(String(e).slice(0, 200)); console.log('  [pageerror]', String(e).slice(0, 200)); });
  const shot = async (name) => {
    for (let i = 0; i < 3; i++) {
      try { await page.screenshot({ path: path.join(OUT, `${vp.name}-${name}.png`), timeout: 90000 }); return; }
      catch (e) { console.log(`  [info] スクリーンショット失敗 ${name} (${i + 1}回目): ${String(e).slice(0, 80)}`); await sleep(2000); }
    }
  };

  /* ---------- 共通ヘルパー ---------- */
  // Service Worker のリロード等で実行コンテキストが壊れたら null を返して
  // ポーリング側で再試行させる (負荷環境での安定化)
  const ev = async (fn, arg) => { try { return await page.evaluate(fn, arg); } catch { return null; } };

  // 負荷環境でも進むよう、タイトルボタンは evaluate ポーリング + DOMクリックで押す
  // (waitForSelector は高負荷時に visible 判定で詰まる。e2e-initial-currency と同じ作法)
  async function waitScriptsLoaded(timeoutMs = 1200000) {
    const t0 = Date.now();
    let lastPct = -1;
    for (;;) {
      const st = await ev(() => ({
        loaded: typeof window.isGameFullyLoaded === 'function' ? window.isGameFullyLoaded() : null,
        pct: typeof window.getGameScriptLoadProgress === 'function' ? window.getGameScriptLoadProgress().percent : null,
      }));
      if (st && st.loaded) { console.log(`  [info] スクリプト読み込み完了 (${Math.round((Date.now() - t0) / 1000)}s)`); return; }
      if (st && st.pct !== null && st.pct !== lastPct) {
        lastPct = st.pct;
        console.log(`  [info] スクリプト読み込み中 ${st.pct}% (${Math.round((Date.now() - t0) / 1000)}s)`);
      }
      if (Date.now() - t0 > timeoutMs) throw new Error('スクリプト読み込みが終わらない');
      await sleep(2000);
    }
  }
  async function clickTitleButton(id, timeoutMs = 1200000) {
    const t0 = Date.now();
    let attempt = 0;
    for (;;) {
      attempt++;
      if (attempt % 5 === 1) console.log(`  [info] ${id} 待ち (${attempt}回目, ${Math.round((Date.now() - t0) / 1000)}s)`);
      if (Date.now() - t0 > timeoutMs) throw new Error('タイトルボタンが押せない: ' + id);
      // readyState は 'interactive' のまま長く止まることがあるため条件にしない。
      // ボタンが存在して見えていることだけを条件にする。
      const ready = await page.evaluate((bid) => {
        // タイトル作り込み後は「タップしてスタート」でメニューを開くまでボタンが見えない。
        // DOMクリックは表示状態によらず効くので、存在だけを条件にし、先にメニューを開く。
        const tap = document.getElementById('title-tap-start');
        if (tap) tap.click();
        return !!document.getElementById(bid);
      }, id).catch(() => false);
      if (ready) {
        await sleep(1500); // Service Worker のリロードをやり過ごす
        const clicked = await page.evaluate((bid) => {
          const b = document.getElementById(bid);
          if (!b) return false;
          b.click();
          return true;
        }, id).catch(() => false);
        if (clicked) {
          // クリックが効いたか (確認ダイアログ/見た目選択/タイトル非表示) を確かめる。
          // ハンドラ未配線のうちに押すと無反応なので、その場合は押し直す。
          for (let i = 0; i < 6; i++) {
            const moved = await ev(() => {
              const t = document.getElementById('title-screen');
              const titleGone = !t || getComputedStyle(t).display === 'none';
              const confirm = window.confirmDialogOpen === true;
              const appearance = document.getElementById('appearance-modal')?.classList.contains('show');
              const island = (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none' && titleGone; })();
              return titleGone || confirm || appearance || island;
            });
            if (moved) return;
            await sleep(1000);
          }
          console.log(`  [info] ${id} のクリックが効いていないようなので押し直す`);
        }
      }
      await sleep(2000);
    }
  }
  async function waitAppearanceStart(timeoutMs = 900000) {
    const t0 = Date.now();
    let n = 0;
    for (;;) {
      n++;
      if (n % 10 === 1) {
        const st = await ev(() => ({
          title: (() => { const t = document.getElementById('title-screen'); return t ? getComputedStyle(t).display : 'no-el'; })(),
          appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
          confirm: window.confirmDialogOpen === true,
        }));
        console.log(`  [info] 見た目選択待ち (${Math.round((Date.now() - t0) / 1000)}s) ${JSON.stringify(st)}`);
        await shot('boot-wait');
      }
      if (Date.now() - t0 > timeoutMs) throw new Error('見た目選択が開かない');
      const shown = await page.evaluate(() => document.getElementById('appearance-modal')?.classList.contains('show')).catch(() => false);
      if (shown) {
        await page.evaluate(() => document.getElementById('btn-appearance-start').click());
        return;
      }
      await sleep(1000);
    }
  }
  async function fadeState() {
    const r = await ev(() => {
      const el = document.getElementById('opening-fade');
      if (!el) return { exists: false };
      const cs = getComputedStyle(el);
      return {
        exists: true,
        opacity: parseFloat(cs.opacity),
        display: cs.display,
        hasHidden: el.classList.contains('hidden'),
        inlineTransition: el.style.transition,
      };
    });
    return r || { exists: false, opacity: 1, display: 'unknown', hasHidden: false };
  }
  // フェードが解除済み (透明 or 非表示) になるまで待つ。解除されなければ false。
  async function waitFadeClear(timeoutMs = 8000) {
    const t0 = Date.now();
    for (;;) {
      const f = await fadeState();
      if (!f.exists || f.display === 'none' || f.opacity < 0.05) return { clear: true, state: f, waitedMs: Date.now() - t0 };
      if (Date.now() - t0 > timeoutMs) return { clear: false, state: f, waitedMs: Date.now() - t0 };
      await sleep(250);
    }
  }
  async function waitIslandControllable(timeoutMs = 900000) {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
      const s = await ev(() => ({
        cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
        overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      }));
      if (!s) { await sleep(1000); continue; }
      if (Math.floor((Date.now() - t0) / 10000) !== Math.floor(((Date.now() - t0) - 500) / 10000)) {
        console.log(`  [info] 島待ち (${Math.round((Date.now() - t0) / 1000)}s) cut=${s.cut} dlg=${s.dlg} island=${s.island} overlay=${s.overlay}`);
      }
      if (s.dlg) {
        await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
        await sleep(120);
        continue;
      }
      if (!s.cut && s.island && s.overlay) break;
      await sleep(400);
    }
    await sleep(800);
  }
  async function closeLoginBonusIfOpen() {
    const visible = await ev(() => {
      const m = document.getElementById('login-bonus-modal');
      return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
    });
    if (visible) {
      await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
      await sleep(500);
    }
    return visible;
  }
  async function closeDailyNoticeIfOpen() {
    const visible = await ev(() => {
      const m = document.getElementById('daily-notice-modal');
      return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
    });
    if (visible) {
      await ev(() => { const b = document.getElementById('btn-daily-notice-ok') || document.getElementById('btn-daily-notice-close'); if (b) b.click(); });
      await sleep(500);
    }
    return !!visible;
  }
  async function openStageSelectViaPort(timeoutMs = 300000) {
    const t0 = Date.now();
    let away = false;
    for (;;) {
      if (Date.now() - t0 > timeoutMs) throw new Error('ステージ選択が開かない');
      const s = await ev(() => {
        const shown = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
        return {
          dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
          choice: shown(document.querySelector('.quiz-option-btn')),
          confirmYes: shown(document.getElementById('btn-generic-confirm-yes')),
          selectOpen: shown(document.getElementById('stage-select-screen')),
        };
      });
      if (!s) { await sleep(1000); continue; }
      if (s.selectOpen) return;
      const onTitle = await ev(() => { const t = document.getElementById('title-screen'); return !!t && getComputedStyle(t).display !== 'none'; });
      if (onTitle) {
        console.log('  [info] タイトルに戻っていたので島へ復帰する');
        await waitScriptsLoaded();
        await clickTitleButton('btn-title-continue');
        await waitIslandControllable();
        await closeLoginBonusIfOpen();
        await closeDailyNoticeIfOpen();
        await seedState();
        continue;
      }
      if (await closeLoginBonusIfOpen()) continue;
      if (await closeDailyNoticeIfOpen()) continue;
      if (s.choice) { await ev(() => document.querySelector('.quiz-option-btn')?.click()); await sleep(300); continue; }
      if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
      if (s.confirmYes) { await ev(() => document.getElementById('btn-generic-confirm-yes').click()); await sleep(600); continue; }
      await ev((a) => {
        islandPlayer.position.set(PORT_POS.x + (a ? 2.6 : 0), 0, PORT_POS.z + (a ? 2.6 : 0));
      }, away);
      away = !away;
      await sleep(1200);
    }
  }
  async function departByShip() {
    await openStageSelectViaPort();
    await ev(() => document.getElementById('btn-sail-depart').click());
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 300000) throw new Error('航行が始まらない');
      const active = await ev(() => window.isSailingActive ? window.isSailingActive() : false);
      if (active) break;
      await sleep(400);
    }
    await sleep(600);
  }
  // 船を指定座標へ置き、上陸/帰港の確認ダイアログで「はい」を押す
  async function confirmAt(x, z, timeoutMs = 240000) {
    await ev(([px, pz]) => {
      const boat = islandPort.userData.boat;
      boat.position.set(px, boat.position.y, pz);
    }, [x, z]);
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > timeoutMs) throw new Error(`確認ダイアログが出ない (${x},${z})`);
      const s = await ev(() => {
        const yes = document.getElementById('btn-generic-confirm-yes');
        return {
          prompt: !!yes && yes.getClientRects().length > 0,
          dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        };
      });
      if (!s) { await sleep(1000); continue; }
      if (Math.floor((Date.now() - t0) / 10000) !== Math.floor(((Date.now() - t0) - 500) / 10000)) {
        console.log(`  [info] 島待ち (${Math.round((Date.now() - t0) / 1000)}s) cut=${s.cut} dlg=${s.dlg} island=${s.island} overlay=${s.overlay}`);
      }
      if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
      if (s.prompt) {
        await ev(() => document.getElementById('btn-generic-confirm-yes').click());
        return;
      }
      await sleep(400);
    }
  }
  async function waitInStage(timeoutMs = 240000) {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > timeoutMs) return false;
      const inStage = await ev(() => {
        const o = document.getElementById('island-overlay');
        return !!o && o.style.display === 'none';
      });
      if (inStage) return true;
      await sleep(400);
    }
  }
  async function seedState() {
    for (let seedTry = 0; seedTry < 5; seedTry++) {
      const seeded = await ev(() => {
        openedChestIds.add('stage-cleared:1');
        openedChestIds.add('stage-cleared:2');
        if (typeof STAGES !== 'undefined') STAGES.forEach(s2 => { if (s2.no === 2 || s2.no === 3) s2.unlocked = true; });
        storyFlags.seenTakeoIslandTutorial = true;
        storyFlags.metTakeo = true;
        storyFlags.drawnFirstAlly = true;
        if (typeof stamina !== 'undefined') stamina = 99;
        saveGame(false);
        return true;
      });
      if (seeded) return;
      await waitIslandControllable();
    }
  }
  async function reloadToIsland() {
    await page.reload({ waitUntil: 'commit', timeout: 120000 }).catch(() => {});
    await waitScriptsLoaded();
    await clickTitleButton('btn-title-continue');
    await waitIslandControllable();
    await closeLoginBonusIfOpen();
    await closeDailyNoticeIfOpen();
    await seedState();
  }

  const PATTERNS = (process.env.E2E_PATTERNS || 'A,B,C,D').split(',').map(x => x.trim()).filter(Boolean);
  try {
    /* ===== セットアップ: セーブ注入 → つづきから → 航行条件を整える ===== */
    await page.goto(BASE + 'index.html', { waitUntil: 'commit', timeout: 120000 }).catch(() => {});
    await waitScriptsLoaded();
    await clickTitleButton('btn-title-continue');
    console.log('  [info] つづきからを押した。島待ち');
    await waitIslandControllable();
    await closeLoginBonusIfOpen();
    await closeDailyNoticeIfOpen();
    await seedState();
    await sleep(600);
    record(`${vp.name}:boot`, true, 'セットアップ完了 (ステージ1・2クリア済み)');
    console.log('  [info] セットアップ完了');

    /* ===== A. ステージ1の島へ上陸 ===== */
    if (PATTERNS.includes('A')) {
    console.log('  [info] A: ステージ1へ上陸');
    await departByShip();
    await shot('a-sailing');
    // ステージ1の接岸点 (中心(-80,-58) から拠点寄り landRadius+2.5)
    await confirmAt(-69.47, -50.37);
    const aInStage = await waitInStage();
    await sleep(1500);
    const aFade = await waitFadeClear();
    await shot('a-after-landing-stage1');
    const aState = await ev(() => ({
      sailing: window.isSailingActive ? window.isSailingActive() : null,
      heroVisible: typeof islandPlayer !== 'undefined' && islandPlayer ? islandPlayer.visible : null,
    }));
    record(`${vp.name}:A-land-stage1`, aInStage && aFade.clear && aState.sailing === false,
      `ステージ入場=${aInStage} フェード解除=${aFade.clear}(opacity=${aFade.state.opacity}, display=${aFade.state.display}, hidden=${aFade.state.hasHidden}) 航行終了=${aState.sailing === false}`);

    }
    /* ===== B. 帰港 (港にもどるボタン) ===== */
    if (PATTERNS.includes('B')) {
    console.log('  [info] B: 帰港');
    if (PATTERNS.includes('A')) await reloadToIsland();
    await departByShip();
    await ev(() => document.getElementById('btn-sail-return').click());
    await sleep(1500);
    const bFade = await waitFadeClear();
    await shot('b-after-return-home');
    const bState = await ev(() => ({
      sailing: window.isSailingActive ? window.isSailingActive() : null,
      heroVisible: typeof islandPlayer !== 'undefined' && islandPlayer ? islandPlayer.visible : null,
      hudHidden: (() => { const h = document.getElementById('sailing-hud'); return !h || h.style.display === 'none'; })(),
    }));
    record(`${vp.name}:B-return-home`, bFade.clear && bState.sailing === false && bState.heroVisible === true && bState.hudHidden,
      `フェード解除=${bFade.clear}(opacity=${bFade.state.opacity}) 航行終了=${bState.sailing === false} 主人公表示=${bState.heroVisible} HUD非表示=${bState.hudHidden}`);

    }
    /* ===== C. 実りのオアシス (99) へ上陸 ===== */
    if (PATTERNS.includes('C')) {
    console.log('  [info] C: オアシスへ上陸');
    await departByShip();
    // オアシス中心 (6,-126) の接岸点: 拠点 (0,0) 方向へ landRadius+2.5=13
    const oasisDock = { x: 6 + (0 - 6) / Math.hypot(6, 126) * 13, z: -126 + (0 + 126) / Math.hypot(6, 126) * 13 };
    await confirmAt(oasisDock.x, oasisDock.z);
    const cInStage = await waitInStage();
    await sleep(1500);
    const cFade = await waitFadeClear();
    await shot('c-after-landing-oasis');
    record(`${vp.name}:C-land-oasis`, cInStage && cFade.clear,
      `オアシス入場=${cInStage} フェード解除=${cFade.clear}(opacity=${cFade.state.opacity}, display=${cFade.state.display}, hidden=${cFade.state.hasHidden})`);

    }
    /* ===== D. 海域ゲート通過 (1→2) ===== */
    if (PATTERNS.includes('D')) {
    console.log('  [info] D: ゲート通過');
    if (PATTERNS.includes('A') || PATTERNS.includes('C')) await reloadToIsland();
    await departByShip();
    await ev(() => {
      const boat = islandPort.userData.boat;
      boat.position.set(126, boat.position.y, -24);
    });
    const dT0 = Date.now();
    let dArea = null;
    for (;;) {
      if (Date.now() - dT0 > 240000) break;
      dArea = await ev(() => window.getSailCurrentAreaId ? window.getSailCurrentAreaId() : null);
      if (dArea === 2) break;
      await sleep(400);
    }
    await sleep(1500);
    const dFade = await waitFadeClear();
    await shot('d-after-gate');
    record(`${vp.name}:D-gate-travel`, dArea === 2 && dFade.clear,
      `海域2へ移動=${dArea === 2} フェード解除=${dFade.clear}(opacity=${dFade.state.opacity})`);

    }
    record(`${vp.name}:pageerrors`, pageErrors.length === 0, pageErrors.length ? pageErrors.join(' / ') : 'ページエラーなし');
  } catch (e) {
    record(`${vp.name}:fatal`, false, String(e && e.message || e).slice(0, 300));
    await shot('fatal');
  }
  await page.close();
}

const okCount = results.filter(r => r.ok).length;
console.log(`\n結果: ${okCount}/${results.length} OK`);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
await browser.close();
server.close();
process.exit(results.every(r => r.ok) ? 0 : 1);
