#!/usr/bin/env node
/* =========================================================
   パーティ画面のレイアウト検査 (2026/11/17 追加)

   目的: 「操作ボタンの帯(.denpa-detail-bar)が画面の外へ押し出される」「帯が『とじる』と重なる」
         「帯が一覧と一緒に動いてしまう」といった見た目の崩れを、人が目で見る前に検出する。
   使い方:
     npm run build                       (先に dist/ を作る)
     npm run test:party-layout
     E2E_ONLY=mobile npm run test:party-layout     (1サイズだけ)
     E2E_CHROMIUM_PATH=/path/to/chrome npm run test:party-layout
     E2E_DIST=/path/to/dist npm run test:party-layout   (別の dist を測る)
   出力: 失敗時のスクリーンショットは e2e-report/party-layout/ に保存(Gitには入れない)

   検査するもの(1280×720 のPC幅と 390×844 のスマホ幅 × 一覧が少ない/多い × 全員/ボックス/パーティの各タブ):
     1. 帯が画面の中に収まっている(上端・下端・左右)
     2. 帯が画面下の「とじる」ボタンと重なっていない
     3. 帯の中のボタンが見えていて、別の要素に覆われていない・高さ44px以上
     4. 上の一覧をいちばん下までスクロールしても、帯の位置が動かない(=帯が下に固定されている)
   注意:
     ・モーダルの出現アニメ(拡大)の途中で測ると、ボタンが実際より小さく測れてしまう。
       そのため prefers-reduced-motion を有効にして、アニメを切った状態で測る。
     ・dist/ が古いままだと、直した後の画面ではなく古い画面を測ってしまう。必ず先に npm run build する。
   このスクリプトは npm test には含めない(ブラウザが必要で、GitHub Actions の公開前テストを重くしないため)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, stat, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'party-layout');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。\n  npm i -D playwright-core\n  npx playwright-core install chromium\nを実行してください。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

/* dist が、ソース(css/js)より古くないか。古いと「直した後の画面」ではなく古い画面を測ってしまう */
async function warnIfDistIsStale() {
  if (process.env.E2E_DIST) return;
  const distTime = (await stat(path.join(DIST, 'index.html'))).mtimeMs;
  let newest = { file: '', time: 0 };
  const consider = async (file) => { const t = (await stat(file)).mtimeMs; if (t > newest.time) newest = { file: path.relative(ROOT, file), time: t }; };
  await consider(path.join(ROOT, 'css', 'style.css'));
  for (const f of await readdir(path.join(ROOT, 'js'))) if (f.endsWith('.ts')) await consider(path.join(ROOT, 'js', f));
  if (newest.time > distTime) {
    console.warn(`警告: ${newest.file} が dist/ より新しいです。npm run build をやり直さないと、古い画面を測ることになります。\n`);
  }
}
await warnIfDistIsStale();

/* ---------- dist を配信する小さな静的サーバー ---------- */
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

/* ---------- 検査の組み合わせ ---------- */
const ALL_VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 720, mobile: false },
  { name: 'mobile', width: 390, height: 844, mobile: true },
];
const VIEWPORTS = ALL_VIEWPORTS.filter(v => !process.env.E2E_ONLY || v.name === process.env.E2E_ONLY);
const SCENARIOS = [
  { name: '全員タブ・ボックス少', tab: 'all', box: 3 },
  { name: '全員タブ・ボックス多(複数ページ)', tab: 'all', box: 20 },
  { name: 'ボックスタブ・ボックス多', tab: 'box', box: 20 },
  { name: 'パーティタブ', tab: 'party', box: 3 },
];
const MIN_TAP_PX = 44;   // test_ui_foundation と同じ基準(ボタンは高さ44px以上)
const TOLERANCE_PX = 1;  // 小数の丸め誤差

const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const rows = []; // { viewport, scenario, ok, problems[] }

/** ページ内で実行: 検査用の仲間を入れて、パーティ画面を開く。主人公は party に入れない(本番と同じ) */
const SETUP_JS = ({ tab, boxCount }) => {
  if (typeof ENEMY_TYPES === 'undefined' || typeof party === 'undefined' || typeof box === 'undefined') {
    throw new Error('ENEMY_TYPES / party / box が見つかりません(検査用データの作り方を見直してください)');
  }
  const types = ENEMY_TYPES.filter(t => t && t.name).slice(0, 12);
  if (types.length === 0) throw new Error('ENEMY_TYPES が空です');
  const make = (t, i) => ({
    name: t.name, isTrainer: false, element: t.element || 'light', typeRef: t, level: 5 + i, exp: 0,
    hp: 30, maxHp: 30, atk: 8, rarity: 2, equips: { 頭: null, 服: null, 足: null }, mp: 10, maxMp: 10,
    skillProfile: t.skillProfile || null,
  });
  party.length = 0; box.length = 0;
  for (let i = 0; i < 2; i++) party.push(make(types[i % types.length], i));
  for (let i = 0; i < boxCount; i++) box.push(make(types[i % types.length], i));
  document.getElementById('btn-open-party').click();
  window.switchDenpaTab(tab);
  const first = tab === 'party'
    ? document.querySelector('.party-portrait-card:not(.empty)')
    : document.querySelector('.denpa-roster-grid .denpa-slot');
  if (!first) throw new Error('一覧にカードが1枚も出ていません');
  first.click();
  return { party: party.length, box: box.length };
};

/** ページ内で実行: 位置と大きさを測る(変形アニメの影響を受けない offsetHeight も使う) */
const MEASURE_JS = () => {
  const rect = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right }; };
  const bar = document.querySelector('.denpa-detail-bar');
  const scroll = document.querySelector('.denpa-roster-scroll');
  const close = document.getElementById('btn-party-close');
  const box = document.getElementById('party-box');
  const buttons = [];
  if (bar) {
    bar.querySelectorAll('button').forEach(b => {
      const r = b.getBoundingClientRect(); const cs = getComputedStyle(b);
      if (r.width < 2 || r.height < 2 || cs.display === 'none' || cs.visibility === 'hidden') return;
      const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2));
      const y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
      const topEl = document.elementFromPoint(x, y);
      buttons.push({ label: b.textContent.trim().slice(0, 16), height: b.offsetHeight, covered: !!(topEl && topEl !== b && !b.contains(topEl)), coveredBy: topEl ? (topEl.id || topEl.className || topEl.tagName) : '' });
    });
  }
  return {
    vw: innerWidth, vh: innerHeight, bar: rect(bar), close: rect(close), box: rect(box), buttons,
    scrollable: scroll ? scroll.scrollHeight > scroll.clientHeight + 1 : null,
    hasScroll: !!scroll,
  };
};

/** ページ内で実行: 画面内のスクロールできる箱(一覧・その親)を全部いちばん下までスクロールして、帯の上端を返す。
 *  「一覧だけが動く」設計なら帯は動かない。帯ごと親がスクロールする崩れ方も拾えるよう、親側も動かす */
const SCROLL_AND_MEASURE_JS = () => {
  const bar = document.querySelector('.denpa-detail-bar');
  ['.denpa-roster-scroll', '.denpa-roster-view', '#party-roster', '#party-box'].forEach(sel => {
    const el = document.querySelector(sel);
    if (el) el.scrollTop = el.scrollHeight;
  });
  return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(bar ? bar.getBoundingClientRect().top : null))));
};

function judge(m, barTopAfterScroll) {
  const problems = [];
  const f = (n) => Math.round(n);
  if (!m.bar) { problems.push('操作ボタンの帯(.denpa-detail-bar)が画面に出ていない'); return problems; }
  if (!m.hasScroll) problems.push('スクロール領域(.denpa-roster-scroll)がない');
  if (m.bar.top < -TOLERANCE_PX) problems.push(`帯が画面の上にはみ出し(上端 ${f(m.bar.top)}px)`);
  if (m.bar.bottom > m.vh + TOLERANCE_PX) problems.push(`帯が画面の下にはみ出し(下端 ${f(m.bar.bottom)}px / 画面の高さ ${m.vh}px)`);
  if (m.bar.left < -TOLERANCE_PX || m.bar.right > m.vw + TOLERANCE_PX) problems.push(`帯が画面の横にはみ出し(左 ${f(m.bar.left)}px 〜 右 ${f(m.bar.right)}px / 画面の幅 ${m.vw}px)`);
  if (m.box && m.bar.bottom > m.box.bottom + TOLERANCE_PX) problems.push(`帯がパーティ画面の枠の外へはみ出し(帯の下端 ${f(m.bar.bottom)}px / 枠の下端 ${f(m.box.bottom)}px)`);
  if (m.close && m.bar.bottom > m.close.top + TOLERANCE_PX) problems.push(`帯が「とじる」ボタンと重なっている(帯の下端 ${f(m.bar.bottom)}px / とじるの上端 ${f(m.close.top)}px)`);
  if (m.buttons.length === 0) problems.push('帯の中に押せるボタンが1つもない');
  for (const b of m.buttons) {
    if (b.covered) problems.push(`帯のボタン「${b.label}」が別の要素に覆われている(${b.coveredBy})`);
    if (b.height < MIN_TAP_PX) problems.push(`帯のボタン「${b.label}」の高さが ${b.height}px (${MIN_TAP_PX}px 未満)`);
  }
  if (barTopAfterScroll !== null && Math.abs(barTopAfterScroll - m.bar.top) > TOLERANCE_PX) {
    problems.push(`一覧をスクロールすると帯が動く(${f(m.bar.top)}px → ${f(barTopAfterScroll)}px)。帯が下に固定されていない`);
  }
  return problems;
}

for (const vp of VIEWPORTS) {
  const dir = path.join(OUT, vp.name);
  await mkdir(dir, { recursive: true });
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile,
    serviceWorkers: 'block', reducedMotion: 'reduce', // アニメを切る(出現アニメの途中で測ると小さく測れてしまう)
  });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e).slice(0, 300)));
  try {
    await page.goto(BASE + 'index.html', { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => typeof window.renderPartyRoster === 'function' && typeof ENEMY_TYPES !== 'undefined', null, { timeout: 60000 });
    await sleep(1500);
  } catch (e) {
    rows.push({ viewport: vp.name, scenario: '起動', ok: false, problems: [`ゲームの起動に失敗: ${String(e.message || e).slice(0, 200)}`] });
    await ctx.close();
    continue;
  }

  let shotNo = 0;
  for (const sc of SCENARIOS) {
    let problems = [];
    try {
      await page.evaluate(SETUP_JS, { tab: sc.tab, boxCount: sc.box });
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      await sleep(400);
      const m = await page.evaluate(MEASURE_JS);
      const barTopAfterScroll = await page.evaluate(SCROLL_AND_MEASURE_JS);
      problems = judge(m, barTopAfterScroll);
    } catch (e) {
      problems = [`検査中にエラー: ${String(e.message || e).slice(0, 200)}`];
    }
    if (problems.length) {
      try { await page.screenshot({ path: path.join(dir, `${String(++shotNo).padStart(2, '0')}-NG-${sc.tab}-${sc.box}.png`), timeout: 120000 }); } catch { /* 撮れなくても続行 */ }
    }
    rows.push({ viewport: vp.name, scenario: sc.name, ok: problems.length === 0, problems });
    // 次の組み合わせのために閉じる
    await page.evaluate(() => { const c = document.getElementById('btn-party-close'); if (c) c.click(); }).catch(() => {});
  }
  if (pageErrors.length) rows.push({ viewport: vp.name, scenario: 'JSエラー', ok: false, problems: pageErrors.slice(0, 3) });
  await ctx.close();
}

await browser.close();
server.close();

/* ---------- 結果の表示 ---------- */
let failures = 0;
for (const r of rows) {
  if (r.ok) { console.log(`OK  [${r.viewport}] ${r.scenario}`); continue; }
  failures++;
  console.log(`NG  [${r.viewport}] ${r.scenario}`);
  for (const p of r.problems) console.log(`      - ${p}`);
}
console.log(`\n${failures === 0 ? '全て問題なし' : `失敗 ${failures}件`} (全${rows.length}件)${failures ? `\nスクリーンショット: ${path.relative(ROOT, OUT)}/` : ''}`);
process.exit(failures === 0 ? 0 : 1);
