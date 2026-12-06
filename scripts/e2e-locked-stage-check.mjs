#!/usr/bin/env node
/* =========================================================
   未解放ステージの見せ方確認 (2026/12/06 追加)
   - 未解放(メイン/イベント/試練): 敵名を出さず「？？？」だけにし、
     プレビューは暗転＋大きな鍵、カードは暗くロックらしく見えること
   - 解放済み: 敵チップとプレビューが従来どおり出ること
   実ブラウザ (playwright-core + swiftshader) で確認し、
   スクリーンショットを e2e-report/locked-stage/ に残す。
   使い方: npm run build && node scripts/e2e-locked-stage-check.mjs
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'locked-stage');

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
// Service Worker の controllerchange リロードが検証途中で走るとタイトル画面が
// 戻ってスクリーンショットが汚れるため、検証では SW を止める。
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
const page = await context.newPage();
page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));

async function waitIslandControllable(timeoutMs = 600000) {
  const t0 = Date.now();
  let lastState = null;
  for (;;) {
    if (Date.now() - t0 > timeoutMs) {
      await page.screenshot({ path: path.join(OUT, 'boot-stuck.png'), timeout: 120000 }).catch(() => {});
      throw new Error('島で動けるようにならない: ' + JSON.stringify(lastState));
    }
    const s = await page.evaluate(() => {
      const shown = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
      return {
        cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
        overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
        titleHidden: (() => { const t = document.getElementById('title-screen'); return !!t && getComputedStyle(t).display === 'none'; })(),
        choice: shown(document.querySelector('.quiz-option-btn')),
        confirmYes: shown(document.getElementById('btn-generic-confirm-yes')),
        appearance: document.getElementById('appearance-modal')?.classList.contains('show') === true,
      };
    }).catch(() => null);
    if (!s) { await sleep(1000); continue; }
    lastState = s;
    if (s.appearance) {
      await page.evaluate(() => document.getElementById('btn-appearance-start')?.click()).catch(() => {});
      await sleep(500);
      continue;
    }
    if (s.choice) {
      await page.evaluate(() => document.querySelector('.quiz-option-btn')?.click()).catch(() => {});
      await sleep(300);
      continue;
    }
    if (s.confirmYes) {
      await page.evaluate(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
      await sleep(500);
      continue;
    }
    if (s.dlg) {
      await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      await sleep(120);
      continue;
    }
    if (!s.cut && s.island && s.overlay && s.titleHidden) break;
    await sleep(400);
  }
  await sleep(800);
}

async function closeLoginBonusIfOpen() {
  const visible = await page.evaluate(() => {
    const m = document.getElementById('login-bonus-modal');
    return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
  }).catch(() => false);
  if (visible) {
    await page.evaluate(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
    await sleep(500);
  }
}

async function openStageSelect() {
  for (let i = 0; i < 120; i++) {
    const opened = await page.evaluate(() => {
      if (typeof dialogueOpen !== 'undefined' && dialogueOpen && typeof window.advanceDialogue === 'function') window.advanceDialogue();
      const el = document.getElementById('stage-select-screen');
      const shown = !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
      if (!shown && typeof openStageSelectScreen === 'function') openStageSelectScreen();
      return shown;
    }).catch(() => false);
    if (opened) break;
    if (i === 119) throw new Error('ステージ選択が開かない');
    await sleep(1000);
  }
  await sleep(600);
}

async function detailState() {
  return page.evaluate(() => ({
    title: document.getElementById('stage-detail-name')?.textContent.trim() || '',
    enemyText: document.getElementById('stage-preview-enemy-list')?.textContent.trim() || '',
    mapLabel: document.getElementById('stage-preview-map-label')?.textContent.trim() || '',
    monsterLv: document.getElementById('stage-detail-monsterlv')?.textContent.trim() || '',
    lvBadge: document.getElementById('stage-detail-lv-badge')?.textContent.trim() || '',
    desc: document.getElementById('stage-detail-desc')?.textContent.trim() || '',
    heroLocked: document.getElementById('stage-preview-hero')?.classList.contains('stage-preview-locked') || false,
    previewLabel: document.querySelector('#stage-detail-scene-preview span')?.textContent.trim() || '',
    departText: document.getElementById('btn-depart')?.textContent.trim() || '',
    departDisabled: document.getElementById('btn-depart')?.disabled === true,
  }));
}

try {
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 300000 });
  // 高負荷の swiftshader 環境では waitForSelector の可視判定が安定しないため、
  // JS の読み込み完了を evaluate のポーリングで待つ。
  for (let i = 0; i < 600; i++) {
    const ready = await page.evaluate(() => typeof STAGES !== 'undefined'
      && typeof openStageSelectScreen === 'function'
      && typeof selectStage === 'function'
      && typeof selectDirectEventStage === 'function'
      && typeof closeTitleScreen === 'function'
      && (typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded())).catch(() => false);
    if (ready) break;
    if (i === 599) throw new Error('ステージ選択のJSが読み込まれない');
    await sleep(1000);
  }
  // 見た目選択〜漂着演出は swiftshader 環境で極端に遅く検証対象でもないため、
  // タイトルを閉じて島を開くところまでを直接セットアップする(表示の描画自体は実コード)。
  await page.evaluate(() => {
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    if (typeof party !== 'undefined' && party.length === 0 && typeof deserializeMonster === 'function') {
      const t = ENEMY_TYPES.find(x => x && x.name);
      const m = deserializeMonster({ typeName: t.name, hp: 60, maxHp: 60, atk: 12, level: 5, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
      if (m) party.push(m);
    }
    saveGame(false);
    if (typeof closeTitleScreen === 'function') closeTitleScreen();
    // 実フロー同様に島を開いてからステージ選択へ行く(プレビュー描画が島シーン前提のため)。
    // チュートリアルツアーは検証対象外なので、再開されたら止めて出発ガードを通す。
    if (typeof openIslandOverlay === 'function') openIslandOverlay();
    try { islandTutorialWaypoints = null; } catch (e) { /* 未定義なら何もしない */ }
    try { islandTutorialAwaitingDialogue = false; } catch (e) { /* 同上 */ }
  });
  await sleep(600);
  await closeLoginBonusIfOpen();
  record('boot', true, 'タイトルを閉じて島を開いた');

  /* ===== メイン解放済み(ステージ1)は従来表示 ===== */
  await openStageSelect();
  await page.evaluate(() => {
    const item = [...document.querySelectorAll('#stage-select-screen .stage-list-item')]
      .find(el => (el.querySelector('.stage-item-text')?.textContent || '').trim().startsWith('1.'));
    item?.click();
  });
  await sleep(800);
  const mainOpen = await detailState();
  record('main-unlocked', mainOpen.title.includes('ケーキのしま') && mainOpen.enemyText.includes('チョコドロップ') && !mainOpen.heroLocked,
    `タイトル=「${mainOpen.title}」 敵欄にチョコドロップ=${mainOpen.enemyText.includes('チョコドロップ')} ロック覆い=${mainOpen.heroLocked}`);
  await page.screenshot({ path: path.join(OUT, 'pc-main-unlocked.png'), timeout: 120000 });

  /* ===== メイン未解放(ステージ3)は鍵＋？？？ ===== */
  await page.evaluate(() => {
    const st = STAGES.find(s => s.no === 3);
    selectStage(st, null);
  });
  await sleep(800);
  const mainLocked = await detailState();
  record('main-locked', mainLocked.title === 'ステージ3 (未解放)' && mainLocked.enemyText === '？？？' && mainLocked.mapLabel === '？？？' && mainLocked.heroLocked && mainLocked.previewLabel.includes('🔒') && mainLocked.departDisabled,
    `タイトル=「${mainLocked.title}」 敵欄=「${mainLocked.enemyText}」 プレビュー=「${mainLocked.previewLabel}」 出発disabled=${mainLocked.departDisabled}`);
  record('main-locked-desc', mainLocked.desc.includes('🔒') && mainLocked.desc.includes('クリアして解放') && !mainLocked.desc.includes('フルーツ'),
    `説明=「${mainLocked.desc}」`);
  await page.screenshot({ path: path.join(OUT, 'pc-main-locked.png'), timeout: 120000 });

  /* ===== イベント未解放(101)はカード・詳細とも敵名なし ===== */
  await page.evaluate(() => document.getElementById('tab-stage-event').click());
  await sleep(800);
  const cardState = await page.evaluate(() => {
    const card = [...document.querySelectorAll('.direct-event-stage')]
      .find(el => (el.querySelector('.stage-item-text')?.textContent || '').includes('カビた難破船'));
    return {
      found: !!card,
      text: card ? card.textContent.replace(/\s+/g, ' ').trim() : '',
      locked: !!card && card.classList.contains('locked'),
    };
  });
  record('event-card-locked', cardState.found && cardState.locked && cardState.text.includes('ステージ9をクリアすると解放されます') && !cardState.text.includes('カビパン海賊') && !cardState.text.includes('カビみかん砲手') && !cardState.text.includes('出現:'),
    `カード=「${cardState.text}」`);
  await page.evaluate(() => {
    const card = [...document.querySelectorAll('.direct-event-stage')]
      .find(el => (el.querySelector('.stage-item-text')?.textContent || '').includes('カビた難破船'));
    card?.click();
  });
  await sleep(800);
  const eventLocked = await detailState();
  record('event-locked', eventLocked.enemyText === '？？？' && eventLocked.mapLabel === '？？？' && eventLocked.monsterLv === '？？？' && eventLocked.heroLocked && eventLocked.previewLabel.includes('🔒') && eventLocked.departDisabled && eventLocked.departText === '未解放',
    `敵欄=「${eventLocked.enemyText}」 マップ名=「${eventLocked.mapLabel}」 プレビュー=「${eventLocked.previewLabel}」 ボタン=「${eventLocked.departText}」`);
  await page.screenshot({ path: path.join(OUT, 'pc-event-locked.png'), timeout: 120000 });

  /* ===== イベント解放済み(101)は敵チップとプレビューが戻る ===== */
  await page.evaluate(() => {
    openedChestIds.add('stage-cleared:9');
    renderStageSelectGrid();
  });
  await sleep(800);
  const openCardText = await page.evaluate(() => {
    const card = [...document.querySelectorAll('.direct-event-stage')]
      .find(el => (el.querySelector('.stage-item-text')?.textContent || '').includes('カビた難破船'));
    return card ? card.textContent.replace(/\s+/g, ' ').trim() : '';
  });
  record('event-card-unlocked', openCardText.includes('カビ海賊の難破船を探索して、船長を倒そう') && !openCardText.includes('カビパン海賊'),
    `カード=「${openCardText}」`);
  await page.evaluate(() => {
    const card = [...document.querySelectorAll('.direct-event-stage')]
      .find(el => (el.querySelector('.stage-item-text')?.textContent || '').includes('カビた難破船'));
    card?.click();
  });
  await sleep(800);
  const eventOpen = await detailState();
  record('event-unlocked', eventOpen.enemyText.includes('カビパン海賊') && eventOpen.enemyText.includes('カビみかん砲手') && !eventOpen.heroLocked && eventOpen.previewLabel.includes('敵編成プレビュー'),
    `敵欄=「${eventOpen.enemyText}」 プレビュー=「${eventOpen.previewLabel}」 ロック覆い=${eventOpen.heroLocked}`);
  record('event-level-band', eventOpen.lvBadge.includes('推奨 Lv.41') && eventOpen.monsterLv.includes('Lv.35〜60'),
    `推奨=「${eventOpen.lvBadge}」 登場=「${eventOpen.monsterLv}」`);
  await page.screenshot({ path: path.join(OUT, 'pc-event-unlocked.png'), timeout: 120000 });

  /* ===== 試練未解放は選択中でも暗いまま ===== */
  await page.evaluate(() => {
    const st10 = STAGES.find(s => s.no === 10);
    if (st10) st10.unlocked = true;
    openExStageSelectScreen();
  });
  await sleep(800);
  const exState = await page.evaluate(() => {
    const tile = document.querySelector('#ex-stage-select-grid .stage-tile');
    tile?.click();
    const icon = document.getElementById('ex-stage-detail-icon');
    return {
      tileClass: tile ? tile.className : '',
      tileName: tile?.querySelector('.stage-tile-name')?.textContent.trim() || '',
      iconBg: icon ? getComputedStyle(icon).backgroundImage : '',
      detailName: document.getElementById('ex-stage-detail-name')?.textContent.trim() || '',
      detailDesc: document.getElementById('ex-stage-detail-desc')?.textContent.trim() || '',
    };
  });
  record('trial-locked', exState.tileClass.includes('ex-stage-locked-tile') && exState.tileName === '？？？' && exState.iconBg.includes('74, 74, 88') && exState.detailName === '試練1',
    `タイル名=「${exState.tileName}」 詳細=「${exState.detailName}」 アイコン背景に灰色=${exState.iconBg.includes('74, 74, 88')}`);
  await page.screenshot({ path: path.join(OUT, 'pc-trial-locked.png'), timeout: 120000 });

  /* ===== スマホ横持ち 844×390: 未解放イベント(102)と解放済みメイン ===== */
  await page.setViewportSize({ width: 844, height: 390 });
  await page.evaluate(() => {
    if (typeof closeExStageSelectScreen === 'function') closeExStageSelectScreen();
    openStageSelectScreen();
  });
  await sleep(800);
  await page.evaluate(() => document.getElementById('tab-stage-event').click());
  await sleep(800);
  await page.evaluate(() => {
    const card = [...document.querySelectorAll('.direct-event-stage')]
      .find(el => (el.querySelector('.stage-item-text')?.textContent || '').includes('忘れられた倉庫'));
    card?.scrollIntoView({ block: 'center' });
    card?.click();
  });
  await sleep(800);
  const phoneLocked = await detailState();
  record('phone-event-locked', phoneLocked.enemyText === '？？？' && phoneLocked.heroLocked && phoneLocked.departDisabled,
    `敵欄=「${phoneLocked.enemyText}」 ロック覆い=${phoneLocked.heroLocked} 出発disabled=${phoneLocked.departDisabled}`);
  await page.screenshot({ path: path.join(OUT, 'phone-event-locked.png'), timeout: 120000 });
  await page.evaluate(() => document.getElementById('tab-stage-main').click());
  await sleep(800);
  const phoneMain = await detailState();
  record('phone-main-unlocked', phoneMain.enemyText.includes('チョコドロップ') && !phoneMain.heroLocked,
    `敵欄にチョコドロップ=${phoneMain.enemyText.includes('チョコドロップ')} ロック覆い=${phoneMain.heroLocked}`);
  await page.screenshot({ path: path.join(OUT, 'phone-main-unlocked.png'), timeout: 120000 });
} catch (e) {
  record('fatal', false, String(e && e.message || e).slice(0, 300));
}

const failed = results.filter(r => !r.ok).length;
console.log(`\n結果: ${results.length - failed} passed, ${failed} failed`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
