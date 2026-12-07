#!/usr/bin/env node
/* =========================================================
   ステージ順次解放と解放演出の確認 (2026/12/07 追加)

   確認すること:
   - ステージを解放すると、島で落ち着いたタイミングに
     「○○が解放されました！」の演出 (島の外観つき) が出る
   - 未解放の港に近づくと「？？？の島だ。まだ行けないよ。
     ステージ○をクリアしよう！」と出て上陸できない (島名は出ない)
   - 解放済みの港には従来どおり上陸できる
   PC (1280x720) とスマホ横持ち (844x390) で通す。
   使い方:
     npm run build
     node scripts/e2e-stage-unlock-reveal.mjs
   出力: e2e-report/stage-unlock-reveal/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'stage-unlock-reveal');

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

async function waitIslandControllable(page, timeoutMs = 600000) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > timeoutMs) throw new Error('島で動けるようにならない');
    const s = await safeEval(page, () => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      // タイトル画面の裏でも島は描かれているため、タイトルが閉じたことと
      // 島UIが実際に見えていること (計算済みスタイル) まで確認する
      titleClosed: (() => { const t = document.getElementById('title-screen'); return !t || getComputedStyle(t).display === 'none'; })(),
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && getComputedStyle(o).display !== 'none' && o.getClientRects().length > 0; })(),
      reveal: (() => { const m = document.getElementById('stage-unlock-reveal-modal'); return !!m && getComputedStyle(m).display !== 'none'; })(),
    }));
    // 解放演出が先に出ていたら、自動で閉じる前にここで抜けて捕まえる
    if (s.reveal) break;
    if (!s.titleClosed) { await sleep(600); continue; }
    if (s.dlg) {
      await safeEval(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await page.keyboard.press('Enter').catch(() => {});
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
  }).catch(() => false);
  if (visible) {
    await safeEval(page, () => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
    await sleep(500);
  }
  return visible;
}

// 解放演出は5.2秒で自動で閉じる。高負荷では evaluate の往復がそれを超えるため、
// ページ側の MutationObserver で開いた瞬間に検知して自動クローズを止める。
const revealSeenTitles = [];
let revealObserverReady = false;
async function installRevealObserver(page) {
  if (revealObserverReady) return;
  await page.exposeFunction('__revealSeen', (title) => { revealSeenTitles.push(title); }).catch(() => {});
  await page.evaluate(() => {
    if (window.__revealObserverInstalled) return;
    window.__revealObserverInstalled = true;
    const m = document.getElementById('stage-unlock-reveal-modal');
    if (!m) return;
    const check = () => {
      if (getComputedStyle(m).display !== 'none') {
        if (typeof sailRevealTimer !== 'undefined' && sailRevealTimer !== null) {
          clearTimeout(sailRevealTimer);
          sailRevealTimer = null;
        }
        const t = document.getElementById('stage-unlock-reveal-title');
        if (typeof window.__revealSeen === 'function') window.__revealSeen(t ? t.textContent : '');
      }
    };
    new MutationObserver(check).observe(m, { attributes: true, attributeFilter: ['style', 'class'] });
    check();
  }).catch(() => {});
  revealObserverReady = await page.evaluate(() => !!window.__revealObserverInstalled).catch(() => false);
}

async function waitRevealModal(page, timeoutMs = 240000) {
  await installRevealObserver(page);
  const seenBefore = revealSeenTitles.length;
  const t0 = Date.now();
  for (;;) {
    await closeLoginBonusIfOpen(page);
    // 海域のお知らせが先に開いていたら閉じて、解放演出の番を待つ
    await page.evaluate(() => {
      const area = document.getElementById('sea-area-notice-modal');
      if (area && getComputedStyle(area).display !== 'none') document.getElementById('btn-sea-area-notice-close')?.click();
    }).catch(() => {});
    // 会話が残っていたら送る (演出は会話中に出ないため)
    await page.evaluate(() => {
      if (typeof dialogueOpen !== 'undefined' && dialogueOpen && typeof window.advanceDialogue === 'function') window.advanceDialogue();
    }).catch(() => {});
    const s = await page.evaluate(() => {
      const m = document.getElementById('stage-unlock-reveal-modal');
      const t = document.getElementById('stage-unlock-reveal-title');
      const c = document.getElementById('stage-unlock-reveal-canvas');
      return {
        open: !!m && getComputedStyle(m).display !== 'none',
        title: t ? t.textContent : '',
        canvasShown: !!c && c.style.display !== 'none',
      };
    }).catch(() => ({ open: false, title: '', canvasShown: false }));
    if (s.open) return s;
    if (revealSeenTitles.length > seenBefore) {
      // Observer が検知済み (タイマーは止まっているはず)。開いている状態を読み直す
      const s2 = await page.evaluate(() => {
        const m = document.getElementById('stage-unlock-reveal-modal');
        const t = document.getElementById('stage-unlock-reveal-title');
        const c = document.getElementById('stage-unlock-reveal-canvas');
        return {
          open: !!m && getComputedStyle(m).display !== 'none',
          title: t ? t.textContent : '',
          canvasShown: !!c && c.style.display !== 'none',
        };
      }).catch(() => null);
      if (s2 && s2.open) return s2;
    }
    if (Date.now() - t0 > timeoutMs) {
      const diag = await safeEval(page, () => ({
        pending: typeof window.sailPendingStageReveals === 'function' ? window.sailPendingStageReveals() : 'n/a',
        announced: typeof window.getSailingSaveState === 'function' ? window.getSailingSaveState().announcedReveals : 'n/a',
        unlocked: typeof STAGES !== 'undefined' ? STAGES.filter(s => s.unlocked).map(s => s.no) : null,
        canShow: typeof window.sailCanShowAreaNotice === 'function' ? window.sailCanShowAreaNotice() : 'n/a',
        dialogueOpen: typeof dialogueOpen !== 'undefined' ? dialogueOpen : null,
        confirmOpen: typeof confirmDialogOpen !== 'undefined' ? confirmDialogOpen : null,
        transitioning: typeof sailTransitioning !== 'undefined' ? sailTransitioning : null,
        celebrationPending: !!window.pendingStageClearCelebration,
        overlayVisible: typeof isAnyOverlayVisible === 'function' ? isAnyOverlayVisible() : null,
        sailingActive: typeof sailingActive !== 'undefined' ? sailingActive : null,
        titleDisplay: (() => { const t = document.getElementById('title-screen'); return t ? getComputedStyle(t).display : null; })(),
        selectDisplay: (() => { const t = document.getElementById('stage-select-screen'); return t ? getComputedStyle(t).display : null; })(),
        battleDisplay: (() => { const t = document.getElementById('battle-overlay'); return t ? getComputedStyle(t).display : null; })(),
        islandOverlay: (() => { const io = document.getElementById('island-overlay'); return io ? io.style.display : null; })(),
      })).catch((e) => String(e && e.message || e));
      throw new Error('解放演出が出ない diag=' + JSON.stringify(diag));
    }
    await sleep(500);
  }
}

async function closeReveal(page) {
  await safeEval(page, () => document.getElementById('btn-stage-unlock-reveal-close').click());
  await sleep(700);
}

// 解放演出は5.2秒で自動で閉じるため、安定待ちのある通常撮影では間に合わない。
// CDPで現在のフレームを直接撮る。
let cdpSession = null;
async function fastShot(page, filePath) {
  if (!cdpSession) cdpSession = await page.context().newCDPSession(page);
  const { data } = await cdpSession.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(filePath, Buffer.from(data, 'base64'));
}

const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
const page = await context.newPage();
page.on('pageerror', (err) => console.error('  [pageerror]', err.message));
await page.route('**/*.mp3', (route) => route.abort());
await page.route('https://fonts.googleapis.com/**', (route) => route.abort());
await page.route('https://fonts.gstatic.com/**', (route) => route.abort());
await page.addInitScript(() => {
  try {
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
      renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 60,
      showFps: false, shake: 'off', flash: 'off', hitStop: 'off', cinema: 'off',
      textSpeed: 'fast', textSize: 'normal', cameraDistance: 'normal',
    }));
  } catch (e) { /* noop */ }
});
try {
  /* ===== 1. 新規開始 → 島 ===== */
  await page.goto(BASE, { waitUntil: 'load', timeout: 180000 });
  await page.waitForSelector('#title-tap-start', { state: 'visible', timeout: 300000 }).catch(() => {});
  await page.evaluate(() => { const t = document.getElementById('title-tap-start'); if (t) t.click(); }).catch(() => {});
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 120000 });
  await page.evaluate(() => document.getElementById('btn-title-new').click());
  for (let i = 0; i < 20; i++) {
    const st = await page.evaluate(() => ({
      confirm: window.confirmDialogOpen === true,
      appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
    }));
    if (st.appearance) break;
    if (st.confirm) { await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click()); break; }
    await sleep(500);
  }
  await page.waitForSelector('#btn-appearance-start', { state: 'visible', timeout: 60000 });
  await page.evaluate(() => document.getElementById('btn-appearance-start').click());
  await waitIslandControllable(page);
  record('boot', true, '新規開始→島に到着');

  /* ===== 2. ステージ1〜3クリア済み (4まで解放) を仕込んでリロード ===== */
  await page.evaluate(() => {
    [1, 2, 3].forEach(n => openedChestIds.add('stage-cleared:' + n));
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no <= 4) s.unlocked = true; });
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
  await page.reload({ waitUntil: 'commit', timeout: 300000 });
  // リロード後のタイトル→島入りは状態が多い (タップ開始→メニュー→つづきから→
  // 後読み関所→ロード→会話) ため、島で動けるまで一つのループで面倒を見る
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 900000) throw new Error('リロード後に島へ入れない');
      const st = await page.evaluate(() => {
        const vis = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
        const title = document.getElementById('title-screen');
        const titleClosed = !title || getComputedStyle(title).display === 'none';
        const io = document.getElementById('island-overlay');
        const reveal = document.getElementById('stage-unlock-reveal-modal');
        return {
          titleClosed,
          menuOpen: !!title && title.classList.contains('title-menu-open'),
          tapVis: vis(document.getElementById('title-tap-start')),
          contEnabled: (() => { const b = document.getElementById('btn-title-continue'); return !!b && !b.disabled; })(),
          confirmOpen: typeof confirmDialogOpen !== 'undefined' ? confirmDialogOpen : false,
          dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
          cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
          island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
          overlay: !!io && getComputedStyle(io).display !== 'none' && io.getClientRects().length > 0,
          reveal: !!reveal && getComputedStyle(reveal).display !== 'none',
          loading: !!document.querySelector('.scene-transition-loading.is-active, #scene-transition-loading.is-active'),
        };
      }).catch(() => null);
      if (!st) { await sleep(1000); continue; }
      if (st.titleClosed) await installRevealObserver(page);
      if (st.reveal) break;
      if (!st.titleClosed) {
        if (st.confirmOpen) {
          await page.evaluate(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
        } else if (!st.menuOpen && st.tapVis) {
          await page.evaluate(() => document.getElementById('title-tap-start')?.click()).catch(() => {});
        } else if (st.menuOpen && st.contEnabled && !st.loading) {
          await page.evaluate(() => document.getElementById('btn-title-continue')?.click()).catch(() => {});
        }
        await sleep(1200);
        continue;
      }
      if (st.dlg) {
        await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
        await page.keyboard.press('Enter').catch(() => {});
        await sleep(150);
        continue;
      }
      if (!st.cut && st.island && st.overlay) break;
      await sleep(500);
    }
    await sleep(800);
  }

  /* ===== 3. 解放演出が順に出る (PC) ===== */
  const reveal2 = await waitRevealModal(page);
  record('reveal-first', reveal2.title.includes('が解放されました') && reveal2.canvasShown, `タイトル=「${reveal2.title}」 島描画=${reveal2.canvasShown}`);
  await sleep(800);
  await fastShot(page, path.join(OUT, 'pc-reveal.png'));
  await closeReveal(page);
  // 高負荷では自動クローズ (5.2秒) に撮影が追いつかないことがあるため、
  // 残りの演出は「順に出て発表済みになる」ことをタイトル採取と記録で確かめる
  const seenTitles = [reveal2.title];
  let areaNoticeAfterReveals = null; // null=未観測 / true=演出の後 / false=演出より先 (順序違反)
  {
    const t0 = Date.now();
    for (;;) {
      // 会話が演出を塞ぐため、残っていたら送る
      await page.evaluate(() => {
        if (typeof dialogueOpen !== 'undefined' && dialogueOpen && typeof window.advanceDialogue === 'function') window.advanceDialogue();
      }).catch(() => {});
      await closeLoginBonusIfOpen(page);
      const st = await page.evaluate(() => {
        const m = document.getElementById('stage-unlock-reveal-modal');
        const open = !!m && getComputedStyle(m).display !== 'none';
        const title = document.getElementById('stage-unlock-reveal-title')?.textContent || '';
        const announced = typeof window.getSailingSaveState === 'function' ? window.getSailingSaveState().announcedReveals : [];
        const area = document.getElementById('sea-area-notice-modal');
        const areaOpen = !!area && getComputedStyle(area).display !== 'none';
        return { open, title, announced, areaOpen };
      }).catch(() => null);
      if (st) {
        if (st.open && st.title && !seenTitles.includes(st.title)) seenTitles.push(st.title);
        // Observer が自動クローズを止めているため、採取したら手で閉じて次へ進める
        if (st.open) await page.evaluate(() => document.getElementById('btn-stage-unlock-reveal-close')?.click()).catch(() => {});
        if (st.areaOpen) {
          // 海域のお知らせが演出より先に出ていたら順序違反として記録する
          if (![2, 3, 4].every(n => st.announced.includes(n))) areaNoticeAfterReveals = false;
          else areaNoticeAfterReveals = true;
          await page.evaluate(() => document.getElementById('btn-sea-area-notice-close')?.click()).catch(() => {});
        }
        if ([2, 3, 4].every(n => st.announced.includes(n)) && !st.open) break;
      }
      if (Date.now() - t0 > 300000) throw new Error('解放演出が最後まで進まない seen=' + JSON.stringify(seenTitles));
      await sleep(300);
    }
    // 演出のあとに海域のお知らせが続くか、少し待って確かめる
    const t1 = Date.now();
    while (Date.now() - t1 < 90000) {
      await page.evaluate(() => {
        if (typeof dialogueOpen !== 'undefined' && dialogueOpen && typeof window.advanceDialogue === 'function') window.advanceDialogue();
      }).catch(() => {});
      const areaOpen = await page.evaluate(() => {
        const area = document.getElementById('sea-area-notice-modal');
        return !!area && getComputedStyle(area).display !== 'none';
      }).catch(() => false);
      if (areaOpen) {
        areaNoticeAfterReveals = true;
        await page.evaluate(() => document.getElementById('btn-sea-area-notice-close')?.click()).catch(() => {});
        break;
      }
      await sleep(500);
    }
  }
  record('reveal-sequence', areaNoticeAfterReveals !== false,
    `採取できたタイトル=${JSON.stringify(seenTitles)} / 発表済み記録で2〜4完了 / 海域お知らせは演出の後=${areaNoticeAfterReveals}`);

  /* ===== 4. スマホ横持ちで解放演出 (ステージ5を解放) ===== */
  await page.setViewportSize({ width: 844, height: 390 });
  await sleep(600);
  await page.evaluate(() => {
    openedChestIds.add('stage-cleared:4');
    if (typeof STAGES !== 'undefined') STAGES.forEach(s => { if (s.no === 5) s.unlocked = true; });
    saveGame(false);
    if (typeof window.sailOnStageUnlocked === 'function') window.sailOnStageUnlocked();
  });
  const reveal5 = await waitRevealModal(page);
  record('reveal-stage5-phone', reveal5.title.includes('海の精霊の修行の場が解放されました'), `タイトル=「${reveal5.title}」 島描画=${reveal5.canvasShown}`);
  await sleep(800);
  await fastShot(page, path.join(OUT, 'phone-reveal-stage5.png'));
  await closeReveal(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await sleep(600);

  /* ===== 5. 出航 → 未解放港 (ステージ6) で理由表示 ===== */
  await page.evaluate(() => {
    // 港のステージ選択を開く (港の近くへ寄せてからボタン経由が本筋だが、
    // 確認の主眼は上陸の門なので出航関数を直接呼ぶ)
    if (typeof startSailing === 'function') startSailing();
  });
  await sleep(1500);
  const sailingOn = await safeEval(page, () => window.isSailingActive ? window.isSailingActive() : false);
  record('depart', !!sailingOn, `航行開始=${sailingOn}`);

  // 海域1→2のゲート (126,-24) をくぐって うみかぜ海 へ入る
  // (船の位置だけ移しても海域クランプで戻されるため、ゲート遷移を通す。
  //  会話・モーダル中は操船入力が止まりゲート判定も進まないので先に片付ける)
  await page.evaluate(() => {
    const boat = islandPort.userData.boat;
    boat.position.set(126, boat.position.y, -24);
  });
  {
    const t0 = Date.now();
    for (;;) {
      await page.evaluate(() => {
        if (typeof dialogueOpen !== 'undefined' && dialogueOpen && typeof window.advanceDialogue === 'function') window.advanceDialogue();
        const area = document.getElementById('sea-area-notice-modal');
        if (area && getComputedStyle(area).display !== 'none') document.getElementById('btn-sea-area-notice-close')?.click();
        const lb = document.getElementById('login-bonus-modal');
        if (lb && (lb.classList.contains('show') || getComputedStyle(lb).display !== 'none')) document.getElementById('btn-login-bonus-close')?.click();
      }).catch(() => {});
      const area = await safeEval(page, () => (typeof sailCurrentAreaId !== 'undefined' ? sailCurrentAreaId : null)).catch(() => null);
      if (area === 2) break;
      if (Date.now() - t0 > 240000) throw new Error('ゲートをくぐれない area=' + area);
      await sleep(600);
    }
  }
  record('gate-to-area2', true, 'ゲートをくぐって うみかぜ海 に入った');

  // ステージ6の港 (1094,40) の桟橋近くへ寄せる (未解放: 5未クリア)
  await page.evaluate(() => {
    const boat = islandPort.userData.boat;
    boat.position.set(1082 + 4, boat.position.y, 34.9 + 2);
  });
  let lockedMsg = '';
  for (let i = 0; i < 40; i++) {
    const s = await safeEval(page, () => ({
      open: window.confirmDialogOpen === true,
      msg: document.getElementById('generic-confirm-message')?.textContent || '',
      area: typeof sailCurrentAreaId !== 'undefined' ? sailCurrentAreaId : null,
    }));
    if (s.open) { lockedMsg = s.msg; break; }
    await sleep(500);
  }
  record('locked-port', lockedMsg.includes('？？？') && lockedMsg.includes('ステージ5') && !lockedMsg.includes('魚介'),
    `未解放港の表示=「${lockedMsg}」`);
  await page.screenshot({ path: path.join(OUT, 'pc-locked-port.png'), timeout: 180000 });
  await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click());
  await sleep(600);
  const stillSailing = await safeEval(page, () => window.isSailingActive ? window.isSailingActive() : false);
  record('locked-no-land', !!stillSailing, `上陸せず航行継続=${stillSailing}`);

  /* ===== 6. 解放済み港 (ステージ5) へ上陸 ===== */
  await page.evaluate(() => {
    if (typeof stamina !== 'undefined') stamina = 100;
    const boat = islandPort.userData.boat;
    boat.position.set(985.8 + 3, boat.position.y, -103.1 + 2);
  });
  let landMsg = '';
  for (let i = 0; i < 40; i++) {
    const s = await safeEval(page, () => ({
      open: window.confirmDialogOpen === true,
      msg: document.getElementById('generic-confirm-message')?.textContent || '',
    }));
    if (s.open) { landMsg = s.msg; break; }
    await sleep(500);
  }
  record('unlocked-port-prompt', landMsg.includes('海の精霊の修行の場'), `解放済み港の表示=「${landMsg}」`);
  await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click());
  let landedStage = null;
  for (let i = 0; i < 60; i++) {
    landedStage = await safeEval(page, () => (typeof currentStageNo !== 'undefined' ? currentStageNo : null));
    if (landedStage === 5) break;
    await sleep(500);
  }
  record('landed-stage5', landedStage === 5, `上陸後のステージ=${landedStage}`);
  await page.screenshot({ path: path.join(OUT, 'pc-landed-stage5.png'), timeout: 180000 });
} catch (e) {
  record('fatal', false, String(e && e.message || e));
  await page.screenshot({ path: path.join(OUT, 'fatal.png') }).catch(() => {});
} finally {
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
  await browser.close().catch(() => {});
  server.close();
}
const ng = results.filter(r => !r.ok);
console.log(`\n結果: ${results.length - ng.length} OK / ${ng.length} NG`);
process.exit(ng.length ? 1 : 0);
