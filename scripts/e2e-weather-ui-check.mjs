#!/usr/bin/env node
/* =========================================================
   天気の常時表示を外したことの確認 (2026/12/06 追加)

   目的: 島HUD・ステージ選択・航行中の画面に天気名・効果の説明が
         常時表示されていないことと、ピルを外しても上部HUD
         (通貨バー・メニューボタン)のレイアウトが崩れていないことを、
         横画面(PC 1280×720 / スマホ横持ち 844×390)で確認する。
   使い方:
     npm run build
     node scripts/e2e-weather-ui-check.mjs
   出力: e2e-report/weather-ui/ にスクリーンショットと report.json。
   注意: npm test には含めない(ブラウザが必要なため)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'weather-ui');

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
const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const rows = [];
const record = (id, ok, detail) => { rows.push({ id, ok, detail }); console.log(`${ok ? '[OK]' : '[NG]'} ${id}: ${detail}`); };

/* ページ内で天気表示が残っていないか測る。scopeSel の中だけを見る。
   天気のヒント文(旧ピルの文言)や天気名+時間帯の組み合わせが出ていないこと。 */
const WEATHER_CHECK_JS = (scopeSel) => {
  const problems = [];
  if (document.getElementById('island-weather-line')) problems.push('#island-weather-line が存在する');
  const scope = scopeSel ? document.querySelector(scopeSel) : document.body;
  if (!scope) return { problems: ['scope が見つからない: ' + scopeSel] };
  const hints = ['見つかりにくい', '足取りが軽い', '足はおそい', '足は少しおそい', '雨の日は釣り', '闇の敵が出やすい'];
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const t = node.textContent || '';
    for (const h of hints) {
      if (t.includes(h)) {
        const el = node.parentElement;
        const visible = !!el && el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden';
        if (visible) problems.push(`天気ヒント文が見えている: 「${t.trim().slice(0, 40)}」`);
      }
    }
  }
  return { problems };
};

/* 上部HUD(通貨バー・メニューボタン)が画面内に収まり、互いに重ならないか */
const HUD_CHECK_JS = () => {
  const problems = [];
  const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  const ov = (a, b) => (!a || !b) ? 0 : Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
  const currency = document.getElementById('island-currency');
  const menu = document.getElementById('btn-island-menu-toggle');
  if (!currency) problems.push('#island-currency がない');
  if (!menu) problems.push('#btn-island-menu-toggle がない');
  for (const [name, el] of [['#island-currency', currency], ['#btn-island-menu-toggle', menu]]) {
    if (!el) continue;
    const r = rect(el);
    if (r.l < -1 || r.r > innerWidth + 1) problems.push(`${name} が画面外にはみ出している`);
    if (r.t < -1) problems.push(`${name} が上にはみ出している`);
  }
  if (currency && menu && ov(rect(currency), rect(menu)) > 1) problems.push('通貨バーとメニューボタンが重なっている');
  return { problems };
};

async function waitIslandControllable(page) {
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 300000) throw new Error('導入が5分たっても終わらない');
    const s = await page.evaluate(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : (window.dialogueOpen || false),
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
    }));
    if (s.dlg) {
      await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(120);
      continue;
    }
    if (!s.cut && s.island && Date.now() - t0 > 5000) break;
    await sleep(400);
  }
  await sleep(1200);
}

async function closeLoginBonusIfOpen(page) {
  const visible = await page.evaluate(() => { const m = document.getElementById('login-bonus-modal'); return !!m && m.offsetParent !== null; });
  if (!visible) return;
  await page.evaluate(() => { const b = document.querySelector('#btn-login-bonus-close, #login-bonus-modal .btn'); if (b) b.click(); });
  await sleep(600);
  await page.keyboard.press('Escape').catch(() => {});
  await sleep(400);
}

const VIEWPORTS = [
  { name: 'pc', width: 1280, height: 720 },
  { name: 'phone', width: 844, height: 390 },
];

for (const vp of VIEWPORTS) {
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
  page.on('pageerror', (e) => record(`${vp.name}-pageerror`, false, String(e && e.message || e).slice(0, 160)));
  try {
    /* ===== 1. 新規開始 → ステージ1クリア済みを仕込んでリロード ===== */
    await page.goto(BASE + 'index.html', { waitUntil: 'load', timeout: 120000 });
    await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 60000 });
    await page.evaluate(() => document.getElementById('btn-title-new').click());
    for (let i = 0; i < 60; i++) {
      const st = await page.evaluate(() => ({
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
      }));
      if (st.appearance) break;
      if (st.confirm) {
        await page.evaluate(() => document.getElementById('btn-generic-confirm-yes').click());
        break;
      }
      await sleep(500);
    }
    await page.waitForSelector('#btn-appearance-start', { state: 'visible', timeout: 120000 });
    await page.evaluate(() => document.getElementById('btn-appearance-start').click());
    await waitIslandControllable(page);
    await page.evaluate(() => {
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
      saveGame(false);
    });
    await sleep(600);
    await page.reload({ waitUntil: 'load', timeout: 120000 });
    await page.waitForSelector('#btn-title-continue', { state: 'visible', timeout: 60000 });
    await page.evaluate(() => document.getElementById('btn-title-continue').click());
    await waitIslandControllable(page);
    await closeLoginBonusIfOpen(page);

    /* ===== 2. 島HUD: 天気表示が無く、上部HUDが崩れていない ===== */
    await sleep(1500); // 天気更新(1秒間隔)が回っても表示が出ないことの確認を兼ねる
    const islandW = await page.evaluate(WEATHER_CHECK_JS, '#island-overlay');
    record(`${vp.name}-island-no-weather`, islandW.problems.length === 0,
      islandW.problems.length ? islandW.problems.join(' / ') : '島HUDに天気表示なし');
    const islandHud = await page.evaluate(HUD_CHECK_JS);
    record(`${vp.name}-island-hud`, islandHud.problems.length === 0,
      islandHud.problems.length ? islandHud.problems.join(' / ') : '通貨バー/メニューボタンは画面内で重なりなし');
    await page.screenshot({ path: path.join(OUT, `${vp.name}-island.png`), timeout: 120000 });

    /* ===== 3. ステージ選択: 天気表示が無い ===== */
    await page.evaluate(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
    await sleep(1200);
    const ssW = await page.evaluate(WEATHER_CHECK_JS, '#stage-select-screen');
    record(`${vp.name}-stageselect-no-weather`, ssW.problems.length === 0,
      ssW.problems.length ? ssW.problems.join(' / ') : 'ステージ選択に天気表示なし');
    await page.screenshot({ path: path.join(OUT, `${vp.name}-stage-select.png`), timeout: 120000 });

    /* ===== 4. 航行中: 天気表示が無い(ステージ選択内の出航ボタンから出る) ===== */
    const departVisible = await page.evaluate(() => { const b = document.getElementById('btn-sail-depart'); return !!b && b.offsetParent !== null; });
    if (departVisible) {
      await page.evaluate(() => document.getElementById('btn-sail-depart').click());
      await sleep(2500);
      const sailingOn = await page.evaluate(() => (window.isSailingActive ? window.isSailingActive() : false));
      const sailW = await page.evaluate(WEATHER_CHECK_JS, '#island-overlay');
      record(`${vp.name}-sailing-no-weather`, sailingOn && sailW.problems.length === 0,
        `航行中=${sailingOn} ` + (sailW.problems.length ? sailW.problems.join(' / ') : '航行HUDに天気表示なし'));
      const sailHud = await page.evaluate(HUD_CHECK_JS);
      record(`${vp.name}-sailing-hud`, sailHud.problems.length === 0,
        sailHud.problems.length ? sailHud.problems.join(' / ') : '航行中も通貨バー/メニューボタンは画面内で重なりなし');
      await page.screenshot({ path: path.join(OUT, `${vp.name}-sailing.png`), timeout: 120000 });
      await page.evaluate(() => { const b = document.getElementById('btn-sail-return'); if (b) b.click(); });
      await sleep(1500);
    } else {
      record(`${vp.name}-sailing-no-weather`, false, '出航ボタンが見つからず航行確認を省略');
    }
  } catch (e) {
    record(`${vp.name}-flow`, false, '例外: ' + String(e && e.message || e).slice(0, 200));
  } finally {
    await page.close().catch(() => {});
  }
}

await browser.close().catch(() => {});
server.close();
await writeFile(path.join(OUT, 'report.json'), JSON.stringify(rows, null, 2));
const ng = rows.filter(r => !r.ok);
console.log(`\n${rows.length - ng.length}/${rows.length} 合格`);
process.exit(ng.length === 0 ? 0 : 1);
