#!/usr/bin/env node
/* =========================================================
   推奨Lv表示の実測合わせ確認 (2026/12/07 追加)
   - メイン3・6・11・17の推奨Lvバッジが 15/28/61/87 になること
   - その他のメインとイベント101〜104・オアシスは従来値のまま
   - 未解放ステージの「？？？」表示とバッジ非表示が壊れていないこと
   実ブラウザ (playwright-core + swiftshader) で確認し、
   スクリーンショットを e2e-report/recommended-lv/ に残す。
   使い方: npm run build && node scripts/e2e-recommended-lv-check.mjs
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'recommended-lv');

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
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
const page = await context.newPage();
page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));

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

async function badgeState() {
  return page.evaluate(() => {
    const b = document.getElementById('stage-detail-lv-badge');
    return {
      badge: b?.textContent.trim() || '',
      badgeShown: !!b && getComputedStyle(b).display !== 'none',
      monsterLv: document.getElementById('stage-detail-monsterlv')?.textContent.trim() || '',
      title: document.getElementById('stage-detail-name')?.textContent.trim() || '',
    };
  });
}

try {
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 300000 });
  for (let i = 0; i < 600; i++) {
    const ready = await page.evaluate(() => typeof STAGES !== 'undefined'
      && typeof openStageSelectScreen === 'function'
      && typeof selectStage === 'function'
      && typeof getStageLevelInfo === 'function'
      && typeof closeTitleScreen === 'function'
      && (typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded())).catch(() => false);
    if (ready) break;
    if (i === 599) throw new Error('ステージ選択のJSが読み込まれない');
    await sleep(1000);
  }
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
    if (typeof openIslandOverlay === 'function') openIslandOverlay();
    try { islandTutorialWaypoints = null; } catch (e) { /* 未定義なら何もしない */ }
    try { islandTutorialAwaitingDialogue = false; } catch (e) { /* 同上 */ }
  });
  await sleep(600);
  await closeLoginBonusIfOpen();
  record('boot', true, 'タイトルを閉じて島を開いた');

  /* ===== 実コードの getStageLevelInfo 全件 ===== */
  const infos = await page.evaluate(() => {
    const out = {};
    for (let no = 1; no <= 17; no++) out[no] = getStageLevelInfo(no);
    for (const no of [99, 101, 102, 103, 104]) out[no] = getStageLevelInfo(no);
    return out;
  });
  const expectedMain = { 1: 1, 2: 6, 3: 15, 4: 16, 5: 21, 6: 28, 7: 31, 8: 36, 9: 41, 10: 46, 11: 61, 12: 56, 13: 61, 14: 66, 15: 71, 16: 76, 17: 87 };
  const mainBad = Object.entries(expectedMain).filter(([no, want]) => infos[no].recommended !== want);
  record('level-info-main', mainBad.length === 0,
    mainBad.length === 0 ? 'メイン17件の推奨Lvが期待どおり' : `不一致: ${mainBad.map(([no, want]) => `${no}:${infos[no].recommended}!=${want}`).join(', ')}`);
  const expectedEvent = { 99: [41, 35, 60], 101: [41, 35, 60], 102: [51, 43, 71], 103: [36, 31, 54], 104: [56, 48, 77] };
  const eventBad = Object.entries(expectedEvent).filter(([no, want]) => {
    const got = [infos[no].recommended, infos[no].minLv, infos[no].maxLv];
    return JSON.stringify(got) !== JSON.stringify(want);
  });
  record('level-info-event', eventBad.length === 0,
    eventBad.length === 0 ? 'イベント・オアシスの推奨/登場Lv帯は従来どおり' : `不一致: ${eventBad.map(([no]) => no).join(', ')}`);
  record('level-info-band', infos[11].minLv === 43 && infos[11].maxLv === 71 && infos[17].minLv === 69 && infos[17].maxLv === 106,
    `ステージ11帯=${infos[11].minLv}〜${infos[11].maxLv} ステージ17帯=${infos[17].minLv}〜${infos[17].maxLv} (敵レベル帯は不変)`);

  /* ===== 詳細バッジの実表示 ===== */
  await openStageSelect();
  await page.evaluate(() => {
    // 表示確認のため対象ステージを解放・発見済みにする(描画は実コード)
    window.isSailDiscoveryBlocked = () => false;
    for (const no of [3, 6, 11, 17]) {
      const st = STAGES.find(s => s.no === no);
      if (st) st.unlocked = true;
    }
  });
  for (const [no, want] of [[3, '推奨 Lv.15'], [6, '推奨 Lv.28'], [11, '推奨 Lv.61'], [17, '推奨 Lv.87']]) {
    await page.evaluate((n) => {
      const st = STAGES.find(s => s.no === n);
      selectStage(st, null);
    }, no);
    await sleep(900);
    const s = await badgeState();
    record(`badge-stage${no}`, s.badge === want && s.badgeShown, `バッジ=「${s.badge}」 表示=${s.badgeShown} 登場=「${s.monsterLv}」`);
    if (no === 11 || no === 17) await page.screenshot({ path: path.join(OUT, `pc-stage${no}.png`), timeout: 120000 });
  }

  /* ===== 未解放は従来どおり伏せる ===== */
  await page.evaluate(() => {
    const st = STAGES.find(s => s.no === 5);
    st.unlocked = false;
    selectStage(st, null);
  });
  await sleep(900);
  const locked = await badgeState();
  record('badge-locked', !locked.badgeShown && locked.title.includes('未解放'),
    `タイトル=「${locked.title}」 バッジ表示=${locked.badgeShown}`);
  await page.screenshot({ path: path.join(OUT, 'pc-stage5-locked.png'), timeout: 120000 });
} catch (e) {
  record('fatal', false, String(e).slice(0, 300));
  await page.screenshot({ path: path.join(OUT, 'fatal.png'), timeout: 120000 }).catch(() => {});
}

await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results }, null, 2));
await browser.close().catch(() => {});
server.close();
const failed = results.filter(r => !r.ok);
console.log(`\n結果: ${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length > 0 ? 1 : 0);
