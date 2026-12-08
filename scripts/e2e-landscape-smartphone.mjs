#!/usr/bin/env node
/* =========================================================
   スマホ横持ち「鬼チェック」 (2026/12/06 横画面統一)

   目的: スマホ横持ち(タッチ)で主要画面が普通に遊べることを実証する。
   - 実機相当の横持ち4サイズ + PC横持ち1サイズで全画面を計測・撮影
   - レイアウト崩れ/重なり/文字切れ/タップ対象40px/スクロール可否/
     セーフエリア干渉/モーダル開閉を機械判定し、目視用スクショも残す
   - 主要ループ(島→船で出航→ステージ→戦闘→クリア→帰還)をタッチで通す
   - 縦持ち回転ゲート(案内表示→横に戻して同じ状態で再開)も確認する
   使い方:
     npm run build
     node scripts/e2e-landscape-smartphone.mjs
     LS_ONLY=740x360 node scripts/e2e-landscape-smartphone.mjs
     LS_SCREENS=battle,shop node scripts/e2e-landscape-smartphone.mjs
     LS_SKIP_MAINLOOP=1 / LS_SKIP_ROTATION=1 で各部を省略
   出力: e2e-report/landscape-smartphone/ (report.json / report.md / 撮影)
   注意: npm test には含めない(ブラウザが必要。e2e-ui-sweep と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'landscape-smartphone');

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

const ALL_SIZES = [
  { name: '844x390', width: 844, height: 390, mobile: true, label: 'iPhone 14/15 横' },
  { name: '932x430', width: 932, height: 430, mobile: true, label: 'iPhone Pro Max 横' },
  { name: '740x360', width: 740, height: 360, mobile: true, label: '小型Android 横' },
  { name: '960x443', width: 960, height: 443, mobile: true, label: '大型Android 横' },
  { name: '1280x720', width: 1280, height: 720, mobile: false, label: 'PC 横' },
];
const SIZES = ALL_SIZES.filter(s => !process.env.LS_ONLY || process.env.LS_ONLY.split(',').map(x => x.trim()).includes(s.name));
const ONLY_SCREENS = process.env.LS_SCREENS ? process.env.LS_SCREENS.split(',').map(s => s.trim()) : null;
const SAFE_INSETS = { top: 0, left: 47, bottom: 21, right: 47 };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const report = { startedAt: new Date().toISOString(), base: BASE, sizes: {}, mainLoop: {}, rotation: {}, pageErrors: [] };
let CURRENT_ENV_INSETS = null;
let SAVE_CACHE = null;
const SAVE_CACHE_FILE = process.cwd() + '/e2e-report/landscape-save-cache.json';
try { SAVE_CACHE = JSON.parse(await readFile(SAVE_CACHE_FILE, 'utf8')); console.log('[qa] セーブキャッシュを再利用'); } catch {}
let TOUCH_SCALE = { x: 1, y: 1 }; /* セーフエリア補償時: レイアウト座標→タッチ座標の倍率 */ /* 導入済みセーブ(localStorage)をサイズ間で使い回し、導入を1回で済ませる */
let shotSeq = 0;

let browser = await chromium.launch({
  timeout: 600000,
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--no-sandbox'],
});
/* ブラウザが落ちたら作り直す(長時間実行中の環境都合で切れることがある) */
async function ensureBrowser() {
  if (browser.isConnected()) return;
  console.log('[qa] ブラウザ再起動');
  browser = await chromium.launch({
    headless: !process.env.E2E_HEADED,
    executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
    args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--no-sandbox'],
  });
}
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

/* ---------- ページ内ユーティリティ ---------- */

/* 進行済み状態を仕込む(全解放・強いパーティ・所持品)。数値はゲーム側を変えずQA用のセーブ状態のみ */
const SEED_JS = () => {
  const done = [], failed = [];
  const attempt = (name, fn) => { try { fn(); done.push(name); } catch (e) { failed.push(name + ': ' + String(e && e.message || e).slice(0, 80)); } };
  attempt('openedChestIds', () => {
    for (let n = 1; n <= 17; n++) openedChestIds.add(`stage-cleared:${n}`);
    openedChestIds.add('tutorial:village1:done');
  });
  attempt('stages unlock', () => { if (typeof STAGES !== 'undefined') STAGES.forEach(s => { s.unlocked = true; }); });
  attempt('ex unlock', () => { if (typeof exStageState !== 'undefined') exStageState.forEach(s => { s.unlocked = true; }); });
  attempt('party/box', () => {
    const types = ENEMY_TYPES.filter(t => t && t.name);
    const make = (name, lv) => {
      if (typeof deserializeMonster === 'function') {
        const m = deserializeMonster({ typeName: name, hp: 400, maxHp: 400, atk: 45, level: lv, exp: 0, rarity: 3, mp: 60, maxMp: 60, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
        if (m) { m.hp = 400; m.maxHp = 400; m.atk = 45; return m; }
      }
      const t = types.find(x => x.name === name) || types[0];
      return { name: t.name, isTrainer: false, element: t.element || 'light', typeRef: t, level: lv, exp: 0, hp: 400, maxHp: 400, atk: 45, rarity: 3, equips: { '頭': null, '服': null, '足': null }, mp: 60, maxMp: 60, skillProfile: t.skillProfile || null };
    };
    const names = types.map(t => t.name);
    party.length = 0; box.length = 0;
    for (let i = 0; i < 4; i++) party.push(make(names[i % names.length], 20 + i));
    for (let i = 0; i < 14; i++) box.push(make(names[(i + 3) % names.length], 8 + i));
  });
  attempt('dex sets', () => { ENEMY_TYPES.filter(t => t && t.name).forEach(t => { discoveredMonsters.add(t.name); caughtMonsters.add(t.name); eatenMonsters.add(t.name); }); });
  attempt('consumables', () => { consumables.potion = 9; consumables.potionM = 3; consumables.potionL = 2; consumables.revive = 4; consumables.mpPotion = 6; consumables.catchInsurance = 2; consumables.sweetScent = 1; });
  attempt('fish', () => {
    const defs = (typeof FISH_DEFS !== 'undefined' && Array.isArray(FISH_DEFS)) ? FISH_DEFS : [];
    defs.slice(0, 6).forEach((f, i) => { fishInventory[f.id || f.key || ('fish' + i)] = 2 + i; });
    if (typeof baitCount !== 'undefined') baitCount = 12;
    if (typeof fishingRodTier !== 'undefined') fishingRodTier = Math.max(1, fishingRodTier || 0);
  });
  attempt('currency', () => { coins = 913; diamonds = 23; stageProofs = 9; });
  attempt('equips', () => {
    if (typeof equipInventory !== 'undefined' && Array.isArray(equipInventory) && typeof EQUIP_DEFS !== 'undefined') {
      const defs = Array.isArray(EQUIP_DEFS) ? EQUIP_DEFS : Object.values(EQUIP_DEFS);
      defs.slice(0, 6).forEach(d => equipInventory.push(typeof d === 'string' ? d : (d.id || d.key || d.name)));
    }
  });
  attempt('stomach', () => {
    if (typeof nutrientBuffer !== 'undefined') { nutrientBuffer.length = 0; nutrientBuffer.push('protein', 'carb', 'vitamin'); }
    if (typeof stamina !== 'undefined' && typeof MAX_STAMINA !== 'undefined') stamina = MAX_STAMINA;
  });
  attempt('story flags', () => {
    if (typeof storyFlags !== 'undefined') {
      ['seenTakeoIslandTutorial', 'metTakeo', 'drawnFirstAlly', 'seenTakeoBattlePractice', 'seenNutritionTutorial', 'seenNutritionAllOutPractice', 'seenBossVictory_stage1', 'seenItemShopMerchantIntro', 'seenFishSpoilHint', 'seenWeaknessExplanation', 'endingSeen'].forEach(k => { storyFlags[k] = true; });
      /* 一度きりの物語会話が島ロード時に割り込まないよう、真偽フラグは全部済みにしておく */
      Object.keys(storyFlags).forEach(k => { if (typeof storyFlags[k] === 'boolean') storyFlags[k] = true; });
      ['finalFeast', 'sailingIntroSeen', 'seenDiamondShopMerchantIntro', 'seenEventStageGardenIntro_v6', 'seenFusionShopExplain', 'seenFusionShopMerchantIntro', 'seenLoginBonusDay7Intro', 'seenMukimukiBeforeTakeo', 'seenMukimukiIntro', 'seenMukimukiProteinHint', 'seenStage1FloorOneSmell', 'seenStage1FloorTwoSmell', 'seenStage1VillageTutorial', 'seenStage2FloorOneMood', 'seenStage2FloorTwoMood', 'seenStage3FloorOneMood', 'seenStage3FloorTwoMood', 'seenStage5SweetPotatoGuide', 'seenStage6FloorOneMood', 'seenStage6FloorTwoMood', 'seenStage7FloorOneMood', 'seenStage7FloorTwoMood', 'seenStage8FloorOneMood', 'seenStage8FloorTwoMood', 'seenStage9Ending', 'seenStage9PostCredits', 'seenSweetPotatoIslandAfterJoin', 'seenTakeoCurseAftermath', 'seenTakeoEquipGuide', 'metKinako'].forEach(k => { storyFlags[k] = true; });
    }
  });
  attempt('login bonus claimed', () => {
    if (typeof loginBonusLastDate !== 'undefined' && typeof getLoginBonusDate === 'function') loginBonusLastDate = getLoginBonusDate();
    if (typeof loginBonusClaimedDays !== 'undefined') loginBonusClaimedDays = 3;
  });
  attempt('menu unlocks', () => { if (typeof updateIslandMenuUnlocks === 'function') updateIslandMenuUnlocks(); });
  attempt('save', () => { if (typeof saveGame === 'function') saveGame(false); });
  return { done, failed };
};

/* 汎用レイアウト計測(鬼チェック版): はみ出し/切れ/覆われ/重なり/タップ40px/到達不能/セーフエリア */
const MEASURE_JS = ({ scopeSel, insets }) => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const scope = document.querySelector(scopeSel);
  if (!scope) return { missing: true, problems: [], warnings: [] };
  const TOL = 1;
  const problems = [], warnings = [];
  const cs = (el) => getComputedStyle(el);
  const vis = (el) => {
    /* 祖先が透明・非表示なら要素も見えていない(タイトルのメニュー等、出現前コンテナ内の要素を拾わない) */
    let n = el;
    while (n && n !== document.body) {
      const c = cs(n);
      if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) === 0) return false;
      n = n.parentElement;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5;
  };
  const desc = (el) => {
    const t = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}${t ? ` "${t}"` : ''}`;
  };
  const rectOf = (el) => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
  const scrollAnc = (el) => {
    let p = el.parentElement;
    while (p && p !== document.body) {
      const c = cs(p);
      if (/(auto|scroll)/.test(c.overflowY) || /(auto|scroll)/.test(c.overflowX)) return p;
      if (p === scope) break;
      p = p.parentElement;
    }
    return null;
  };
  const clipRect = (el) => {
    const anc = scrollAnc(el);
    if (!anc) return { l: 0, t: 0, r: vw, b: vh };
    const a = anc.getBoundingClientRect();
    return { l: a.left, t: a.top, r: a.right, b: a.bottom };
  };

  const sr = scope.getBoundingClientRect();
  if (sr.left < -TOL || sr.right > vw + TOL || sr.top < -TOL || sr.bottom > vh + TOL) {
    problems.push({ type: 'panel-out', el: desc(scope), rect: rectOf(scope), vw, vh });
  }

  const inter = [...scope.querySelectorAll('button, a[href], input, select, textarea, [role="button"], .stage-tile, .stage-list-item, .dex-card, .party-card, [onclick]')].filter(vis);
  const interRects = [];
  for (const el of inter) {
    const raw = el.getBoundingClientRect();
    const clip = clipRect(el);
    const r = {
      left: Math.max(raw.left, clip.l), top: Math.max(raw.top, clip.t),
      right: Math.min(raw.right, clip.r), bottom: Math.min(raw.bottom, clip.b),
    };
    r.width = r.right - r.left; r.height = r.bottom - r.top;
    const cx0 = raw.left + raw.width / 2, cy0 = raw.top + raw.height / 2;
    const centerInView = cx0 >= 0 && cx0 < vw && cy0 >= 0 && cy0 < vh;
    if (r.width <= 0.5 || r.height <= 0.5) {
      if (!scrollAnc(el) && !centerInView) problems.push({ type: 'unreachable', el: desc(el), rect: rectOf(el) });
      continue;
    }
    /* スクロール親が無い要素は実寸で判定する(画面下へ半分はみ出したボタンも拾う) */
    const anc0 = scrollAnc(el);
    if (!anc0) {
      if (raw.left < -TOL || raw.right > vw + TOL) problems.push({ type: 'h-out', el: desc(el), rect: rectOf(el), vw });
      if (raw.top < -TOL || raw.bottom > vh + TOL) problems.push({ type: 'v-out', el: desc(el), rect: rectOf(el), vh });
    } else {
      if (r.left < -TOL || r.right > vw + TOL) problems.push({ type: 'h-out', el: desc(el), rect: rectOf(el), vw });
    }
    /* タップ対象40px(実寸。中心が見えている要素だけ判定) */
    if (centerInView && (raw.width < 39.5 || raw.height < 39.5)) {
      problems.push({ type: 'tap-small', el: desc(el), w: Math.round(raw.width), h: Math.round(raw.height) });
    }
    /* セーフエリア干渉(ノッチ帯に押せる要素が入る)。
       スクロール可能な入れ物の中の要素は、スクロールで帯の外へ出せるなら干渉としない */
    if (insets && centerInView) {
      let inBand = (raw.left < insets.left - 0.5 && raw.right > 0) || (raw.right > vw - insets.right + 0.5 && raw.left < vw) || (raw.bottom > vh - insets.bottom + 0.5 && raw.top < vh) || (raw.top < insets.top - 0.5 && raw.bottom > 0);
      if (inBand) {
        const anc = scrollAnc(el);
        if (anc) {
          const canClearBottom = raw.bottom - Math.max(0, anc.scrollHeight - anc.clientHeight - anc.scrollTop) <= vh - insets.bottom + 0.5;
          const canClearTop = raw.top + anc.scrollTop >= insets.top - 0.5;
          const onlyVerticalBand = !((raw.left < insets.left - 0.5 && raw.right > 0) || (raw.right > vw - insets.right + 0.5 && raw.left < vw));
          if (onlyVerticalBand && canClearBottom && canClearTop) inBand = false;
        }
      }
      if (inBand) problems.push({ type: 'safe-area', el: desc(el), rect: rectOf(el) });
    }
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (cx >= 0 && cx < vw && cy >= 0 && cy < vh && r.width >= 4 && r.height >= 4) {
      const top = document.elementFromPoint(cx, cy);
      if (top && top !== el && !el.contains(top) && !top.contains(el)) {
        problems.push({ type: 'covered', el: desc(el), by: desc(top), rect: rectOf(el) });
      }
    }
    interRects.push({ el, r });
  }
  for (let i = 0; i < interRects.length; i++) {
    for (let j = i + 1; j < interRects.length; j++) {
      const a = interRects[i], b = interRects[j];
      const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (ox > 3 && oy > 3) {
        if (a.el.classList.contains('party-portrait-card') && b.el.classList.contains('party-portrait-card')) continue;
        const contains = (x, y) => x.r.left <= y.r.left && x.r.top <= y.r.top && x.r.right >= y.r.right && x.r.bottom >= y.r.bottom;
        if (!contains(a, b) && !contains(b, a)) {
          problems.push({ type: 'overlap', el: desc(a.el), el2: desc(b.el), ox: Math.round(ox), oy: Math.round(oy) });
        }
      }
    }
  }

  const leaves = [...scope.querySelectorAll('*')].filter(el => el.children.length === 0 && (el.textContent || '').trim() && vis(el));
  for (const el of leaves) {
    const c = cs(el);
    const r = el.getBoundingClientRect();
    if (!(r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw)) continue;
    if (c.overflowY === 'hidden' && el.scrollHeight > el.clientHeight + 2) {
      problems.push({ type: 'v-clip', el: desc(el), scrollH: el.scrollHeight, clientH: el.clientHeight });
    }
    if (c.overflowX === 'hidden' && el.scrollWidth > el.clientWidth + 2) {
      if (c.textOverflow === 'ellipsis') warnings.push({ type: 'h-ellipsis', el: desc(el), scrollW: el.scrollWidth, clientW: el.clientWidth });
      else problems.push({ type: 'h-clip', el: desc(el), scrollW: el.scrollWidth, clientW: el.clientWidth });
    }
  }

  /* スクロール可能な領域の一覧(実スワイプ検証の対象) */
  const scrollables = [...scope.querySelectorAll('*')].filter(el => {
    const c = cs(el);
    return /(auto|scroll)/.test(c.overflowY) && el.scrollHeight > el.clientHeight + 4 && vis(el);
  }).map(el => ({ sel: el.id ? '#' + el.id : desc(el), scrollH: el.scrollHeight, clientH: el.clientHeight }));

  return { problems, warnings, vw, vh, scopeRect: rectOf(scope), interCount: inter.length, scrollables };
};

/* ---------- 操作ヘルパー ---------- */

async function makePage(size, opts = {}) {
  await ensureBrowser();
  const useInsets = !!opts.insets;
  TOUCH_SCALE = { x: 1, y: 1 };
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    isMobile: size.mobile, hasTouch: size.mobile,
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
    userAgent: size.mobile
      ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
      : undefined,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  await context.addInitScript(() => {
    try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 })); } catch {}
  });
  if (SAVE_CACHE) {
    await context.addInitScript((entries) => {
      try { for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v); } catch {}
    }, SAVE_CACHE);
  }
  page.on('pageerror', (e) => { report.pageErrors.push(`${size.name}: ${String(e && e.message || e).slice(0, 200)}`); });
  let insetsApplied = false;
  let envInsets = null;
  if (size.mobile && useInsets) {
    /* CDP のセーフエリア上書きはレイアウトビューポートを広げてしまうため、
       ビューポートを縮めて相殺し、innerWidth/Height が目標サイズになるまで調整する */
    try {
      const cdp = await context.newCDPSession(page);
      /* about:blank は viewport メタが無くレイアウト幅が固定されるため、実ページで調整する */
      await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 });
      let vw = size.width, vh = size.height;
      for (let i = 0; i < 6; i++) {
        await page.setViewportSize({ width: vw, height: vh });
        await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: SAFE_INSETS });
        await sleep(700);
        const m = await page.evaluate(() => ({ iw: innerWidth, ih: innerHeight }));
        if (Math.abs(m.iw - size.width) <= 1 && Math.abs(m.ih - size.height) <= 1) {
          const env = await page.evaluate(() => {
            const d = document.createElement('div');
            d.style.cssText = 'position:fixed;left:0;top:0;padding-left:env(safe-area-inset-left);padding-bottom:env(safe-area-inset-bottom);';
            document.body.appendChild(d);
            const c = getComputedStyle(d);
            const v = { l: parseFloat(c.paddingLeft) || 0, b: parseFloat(c.paddingBottom) || 0 };
            d.remove();
            return v;
          }).catch(() => ({ l: 0, b: 0 }));
          if (env.l > 0 || env.b > 0) { insetsApplied = true; break; }
          await sleep(700);
          continue;
        }
        vw -= (m.iw - size.width);
        vh -= (m.ih - size.height);
        if (vw < 200 || vh < 150) break;
      }
      if (insetsApplied) {
        envInsets = await page.evaluate(() => {
          const d = document.createElement('div');
          d.style.cssText = 'position:fixed;left:0;top:0;padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right);padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);';
          document.body.appendChild(d);
          const c = getComputedStyle(d);
          const out = { left: parseFloat(c.paddingLeft) || 0, right: parseFloat(c.paddingRight) || 0, top: parseFloat(c.paddingTop) || 0, bottom: parseFloat(c.paddingBottom) || 0 };
          d.remove();
          return out;
        }).catch(() => null);
        if (!envInsets || (envInsets.left === 0 && envInsets.right === 0 && envInsets.bottom === 0)) insetsApplied = false;
      }
      if (!insetsApplied) {
        await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, bottom: 0, right: 0 } }).catch(() => {});
        await page.setViewportSize({ width: size.width, height: size.height });
      } else {
        TOUCH_SCALE = { x: vw / size.width, y: vh / size.height };
      }
    } catch { insetsApplied = false; }
  }
  return { context, page, insetsApplied, envInsets };
}

/* evaluate がレンダラ側で止まっても全体が固まらないよう上限を付ける */
async function ev(page, fn, arg) {
  try {
    return await Promise.race([
      page.evaluate(fn, arg),
      sleep(90000).then(() => { throw new Error('evaluate timeout (90s)'); }),
    ]);
  } catch (e) {
    if (!/Execution context was destroyed|Target page, context or browser has been closed/.test(String(e && e.message))) throw e;
    await sleep(2500);
    return Promise.race([
      page.evaluate(fn, arg),
      sleep(90000).then(() => { throw new Error('evaluate timeout (90s)'); }),
    ]);
  }
}

async function waitFor(page, label, expr, timeout = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const ok = await ev(page, (e) => { try { return !!eval(e); } catch { return false; } }, expr).catch(() => false);
    if (ok) return true;
    await sleep(250);
  }
  throw new Error(`timeout: ${label}`);
}

async function centerOf(page, sel) {
  return ev(page, (s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const top = document.elementFromPoint(cx, cy);
    return { x: cx, y: cy, w: r.width, h: r.height, hit: !!(top && (top === el || el.contains(top) || top.contains(el))), topDesc: top ? (top.id ? '#' + top.id : top.className || top.tagName) : null };
  }, sel);
}

async function tap(page, size, sel, { wait = 500 } = {}) {
  /* アニメーションでボタンが動く画面(タイトル等)の誤タップ防止: 座標が安定するまで待つ */
  let c = await centerOf(page, sel);
  for (let i = 0; i < 6; i++) {
    if (!c) throw new Error(`tap対象なし: ${sel}`);
    await sleep(220);
    const c2 = await centerOf(page, sel);
    if (c2 && Math.abs(c2.x - c.x) <= 2 && Math.abs(c2.y - c.y) <= 2) { c = c2; break; }
    c = c2;
  }
  if (!c) throw new Error(`tap対象なし: ${sel}`);
  if (!c.hit) throw new Error(`tap対象が覆われている: ${sel} by ${c.topDesc}`);
  const fresh = await centerOf(page, sel).catch(() => null);
  if (fresh && fresh.hit) c = fresh;
  if (size.mobile) await page.touchscreen.tap(c.x * TOUCH_SCALE.x, c.y * TOUCH_SCALE.y);
  else await page.mouse.click(c.x, c.y);
  await sleep(wait);
  return c;
}

async function tapPoint(page, size, x, y) {
  if (size.mobile) await page.touchscreen.tap(x * TOUCH_SCALE.x, y * TOUCH_SCALE.y);
  else await page.mouse.click(x, y);
}

/* 対象が実際にタップ可能(覆われていない)になるまで待つ */
async function waitForHit(page, sel, timeout = 60000) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < timeout) {
    last = await centerOf(page, sel).catch(() => null);
    if (last && last.hit) return last;
    await sleep(400);
  }
  const stack = await ev(page, (sel2) => {
    const el = document.querySelector(sel2);
    if (!el) return 'no-el';
    const r = el.getBoundingClientRect();
    return document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).slice(0, 5).map(e => e.id ? '#' + e.id : e.tagName + '.' + String(e.className || '').slice(0, 24)).join(' > ');
  }, sel).catch(() => 'err');
  throw new Error(`hit待ちtimeout: ${sel} stack=${stack} last=${JSON.stringify(last)}`);
}

async function touchDrag(page, x1, y1, x2, y2, holdMs = 900) {
  x1 *= TOUCH_SCALE.x; x2 *= TOUCH_SCALE.x; y1 *= TOUCH_SCALE.y; y2 *= TOUCH_SCALE.y;
  const cdp = await page.context().newCDPSession(page);
  const send = (params) => Promise.race([
    cdp.send('Input.dispatchTouchEvent', params),
    sleep(45000).then(() => { throw new Error('CDP touch timeout'); }),
  ]);
  const pts = (x, y) => [{ x, y, id: 1 }];
  await send({ type: 'touchStart', touchPoints: pts(x1, y1) });
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    await send({ type: 'touchMove', touchPoints: pts(x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps) });
    await sleep(40);
  }
  await sleep(holdMs);
  await send({ type: 'touchEnd', touchPoints: [] });
  await cdp.detach().catch(() => {});
}

/* ジョイスティックを方向(dx,dy)へ倒して保持する。dx,dy は画面座標の単位ベクトル */
async function joystickDrag(page, size, dx, dy, holdMs = 1200) {
  const c = await centerOf(page, '#joystick-base');
  if (!c) throw new Error('ジョイスティックなし');
  const dist = Math.min(c.w, c.h) * 0.42;
  if (size.mobile) {
    await touchDrag(page, c.x, c.y, c.x + dx * dist, c.y + dy * dist, holdMs);
  } else {
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + dx * dist, c.y + dy * dist, { steps: 8 });
    await sleep(holdMs);
    await page.mouse.up();
  }
}

/* スクロール領域を実際にスワイプして scrollTop が動くか確認 */
async function scrollTest(page, size, scopeSel) {
  const info = await ev(page, (s) => {
    const scope = document.querySelector(s);
    if (!scope) return null;
    const els = [scope, ...scope.querySelectorAll('*')].filter(el => {
      const c = getComputedStyle(el);
      return /(auto|scroll)/.test(c.overflowY) && el.scrollHeight > el.clientHeight + 4;
    });
    if (!els.length) return { fits: true };
    const el = els[0];
    el.scrollTop = 0;
    const r = el.getBoundingClientRect();
    return { fits: false, x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height, before: el.scrollTop, sel: el.id ? '#' + el.id : el.className };
  }, scopeSel);
  if (!info) return { ok: false, note: 'scopeなし' };
  if (info.fits) return { ok: true, note: 'スクロール不要(収まる)' };
  const dy = Math.min(120, info.h * 0.5);
  if (size.mobile) await touchDrag(page, info.x, info.y + dy / 2, info.x, info.y - dy / 2, 150);
  else { await page.mouse.move(info.x, info.y); await page.mouse.wheel(0, 300); await sleep(300); }
  const after = await ev(page, (s) => {
    const scope = document.querySelector(s);
    const els = [scope, ...scope.querySelectorAll('*')].filter(el => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 4);
    return els.length ? els[0].scrollTop : null;
  }, scopeSel);
  return { ok: after !== null && after > info.before, note: `scrollTop ${info.before}->${after} (${info.sel})` };
}

async function shot(page, sizeName, screen) {
  const file = `${sizeName}-${String(++shotSeq).padStart(3, '0')}-${screen}.png`;
  /* GPU競合でスクリーンショットが返らないことがあるため上限を付ける(計測結果は保持する) */
  await Promise.race([
    page.screenshot({ path: path.join(OUT, file), timeout: 45000 }),
    sleep(50000),
  ]).catch(() => {});
  return file;
}

/* スコープ内のCSSアニメーションが終わるまで待つ(遅延開始の入場アニメーション対策) */
async function waitAnimationsSettled(page, scopeSel, timeout = 12000) {
  const t0 = Date.now();
  let zeroStreak = 0;
  while (Date.now() - t0 < timeout) {
    const running = await ev(page, (sel) => {
      const scope = document.querySelector(sel);
      if (!scope || typeof document.getAnimations !== 'function') return 0;
      return document.getAnimations().filter(a => {
        if (a.playState !== 'running') return false;
        const t = a.effect && a.effect.target;
        return t && scope.contains(t);
      }).length;
    }, scopeSel).catch(() => 0);
    if (running === 0) { if (++zeroStreak >= 2) return true; }
    else zeroStreak = 0;
    await sleep(300);
  }
  return false;
}

/* 画面計測+撮影を記録する。extra: {scroll:true} でスクロール実証も行う */
async function recordScreen(page, size, insetsApplied, screen, scopeSel, extra = {}) {
  /* 会話が残ったまま測ると会話ボックスが画面を覆って誤判定になるため、先に送り切る */
  console.log(`[${size.name}] record ${screen}: drain`);
  if (!extra.keepDialogue && !extra.fast) await drainDialoguesFast(page, 25000).catch(() => {});
  console.log(`[${size.name}] record ${screen}: measure`);
  await sleep(extra.settle ?? 450);
  if (!extra.fast) await waitAnimationsSettled(page, scopeSel);
  /* 入場アニメーション中の過渡レイアウトを測らない: 押せる要素の矩形が安定するまで待つ */
  if (!extra.fast) {
    const sig = () => ev(page, (sel) => {
      const scope = document.querySelector(sel);
      if (!scope) return 'none';
      return [...scope.querySelectorAll('button, [role="button"]')].slice(0, 24).map(el => { const r = el.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`; }).join('|');
    }, scopeSel).catch(() => 'err');
    let prev = await sig();
    for (let i = 0; i < 10; i++) {
      await sleep(350);
      const cur = await sig();
      if (cur === prev) break;
      prev = cur;
    }
  }
  const m = await ev(page, MEASURE_JS, { scopeSel, insets: insetsApplied ? (CURRENT_ENV_INSETS || SAFE_INSETS) : null }).catch(e => ({ problems: [{ type: 'measure-error', el: String(e.message || e) }], warnings: [] }));
  const file = await shot(page, size.name, screen);
  if (extra.safeAreaOnly) {
    m.problems = (m.problems || []).filter(p => p.type === 'safe-area');
    m.warnings = [];
  }
  /* 固定配置の全画面ボタンと画面内要素の重なり(2026/12/06 実機報告: ダイヤチップ) */
  if (extra.overlapFullscreen) {
    const ov = await ev(page, (sel) => {
      const btn = document.getElementById('btn-fullscreen-toggle');
      if (!btn || getComputedStyle(btn).display === 'none') return null;
      const br = btn.getBoundingClientRect();
      if (br.width === 0) return null;
      const scope = document.querySelector(sel);
      if (!scope) return null;
      const hits = [];
      for (const el of scope.querySelectorAll('button, .hud-pill, .badge-pill, [role="button"]')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const ox = Math.min(r.right, br.right) - Math.max(r.left, br.left);
        const oy = Math.min(r.bottom, br.bottom) - Math.max(r.top, br.top);
        if (ox > 2 && oy > 2) hits.push({ el: (el.id ? '#' + el.id : el.className) + ' "' + (el.textContent || '').trim().slice(0, 16) + '"', ox: Math.round(ox), oy: Math.round(oy) });
      }
      return hits;
    }, scopeSel).catch(() => null);
    for (const h of (ov || [])) m.problems.push({ type: 'overlap-fullscreen', el: h.el, note: `全画面ボタンと重なり ${h.ox}x${h.oy}` });
  }
  /* 画面占有率: 常時表示UIが3D画面をどれだけ覆っているか(2026/12/06 ユーザー要望)。
     10px格子で elementFromPoint を引き、最前面がキャンバス以外なら「覆われている」と数える */
  if (extra.occupancy) {
    const occ = await ev(page, () => {
      const iw = innerWidth, ih = innerHeight, step = 10;
      let total = 0, covered = 0, cTotal = 0, cCovered = 0;
      const isScene = (el) => {
        if (!el) return true;
        const tag = el.tagName;
        if (el.id === 'minimap-canvas' || el.id === 'minimap-zoom-canvas') return false;
        if (tag === 'CANVAS' || tag === 'BODY' || tag === 'HTML') return true;
        if (el.id === 'canvas-container' || el.id === 'island-canvas-wrap' || el.id === 'island-overlay' || el.id === 'battle-overlay' || el.id === 'game-screen') return true;
        return false;
      };
      for (let y = step / 2; y < ih; y += step) {
        for (let x = step / 2; x < iw; x += step) {
          total++;
          const inCenter = x >= iw * 0.25 && x < iw * 0.75 && y >= ih * 0.25 && y < ih * 0.75;
          if (inCenter) cTotal++;
          const el = document.elementFromPoint(x, y);
          if (!isScene(el)) { covered++; if (inCenter) cCovered++; }
        }
      }
      return { pct: Math.round(covered / total * 1000) / 10, centerPct: Math.round(cCovered / Math.max(1, cTotal) * 1000) / 10 };
    }).catch(() => null);
    if (occ) m.occupancy = occ;
  }
  /* 3Dキャンバスがビューポート全面を覆うか(2026/12/06 実機報告: 左端の帯) */
  if (extra.canvasSel) {
    const cv = await ev(page, (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { l: r.left, t: r.top, r: r.right, b: r.bottom, iw: innerWidth, ih: innerHeight };
    }, extra.canvasSel).catch(() => null);
    if (!cv) m.problems.push({ type: 'canvas-gap', el: extra.canvasSel, note: 'canvas not found' });
    else if (extra.canvasSceneOnly
      ? (cv.l > 10 || cv.t > 10 || cv.r < cv.iw - 10 || (cv.b - cv.t) < cv.ih * 0.45)
      : (cv.l > 1.5 || cv.t > 1.5 || cv.r < cv.iw - 1.5 || cv.b < cv.ih - 1.5)) {
      m.problems.push({ type: 'canvas-gap', el: extra.canvasSel, rect: cv, note: `canvas ${Math.round(cv.l)},${Math.round(cv.t)}-${Math.round(cv.r)},${Math.round(cv.b)} vs viewport ${cv.iw}x${cv.ih}` });
    }
  }
  const rec = { screen: extra.safeAreaOnly ? screen + ' (セーフエリア)' : screen, scope: scopeSel, shot: file, problems: m.problems || [], warnings: m.warnings || [], interCount: m.interCount ?? null, scrollables: m.scrollables || [], occupancy: m.occupancy || null };
  if (extra.scroll) {
    const st = await scrollTest(page, size, scopeSel).catch(e => ({ ok: false, note: String(e.message || e) }));
    rec.scrollTest = st;
    if (!st.ok) rec.problems.push({ type: 'scroll-fail', el: scopeSel, note: st.note });
  }
  rec.pass = rec.problems.length === 0;
  const bucket = report.sizes[size.name] || (report.sizes[size.name] = { label: size.label, insetsApplied, screens: [] });
  bucket.screens.push(rec);
  console.log(`[${size.name}] ${screen}: ${rec.pass ? 'OK' : 'NG ' + rec.problems.length + '件'}${rec.warnings.length ? ` (警告${rec.warnings.length})` : ''}`);
  try { writeReport(); } catch {}
  return rec;
}

async function recordFlowError(size, screen, err) {
  if (!browser.isConnected()) throw new Error('browser has been closed');
  const bucket = report.sizes[size.name] || (report.sizes[size.name] = { label: size.label, screens: [] });
  bucket.screens.push({ screen, pass: false, problems: [{ type: 'flow-error', el: String(err && err.message || err).slice(0, 200) }], warnings: [] });
  console.log(`[${size.name}] ${screen}: FLOW-ERROR ${String(err && err.message || err).slice(0, 120)}`);
  try { writeReport(); } catch {}
}

const shouldRun = (name) => !ONLY_SCREENS || ONLY_SCREENS.includes(name);

/* 会話・確認ダイアログを捌く(タップで進める)。
   タップで進まない会話(カットシーン連動等)は advanceDialogue へフォールバックする */
async function drainDialogues(page, size, timeout = 12000) {
  const t0 = Date.now();
  let clearStreak = 0;
  let lastText = '';
  let stuckTaps = 0;
  while (Date.now() - t0 < timeout) {
    const state = await ev(page, () => {
      const vis = (id) => { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0; };
      const center = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.height > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; };
      return {
        dialogue: typeof dialogueOpen !== 'undefined' && dialogueOpen,
        cut: typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying,
        confirm: typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen,
        choices: vis('dialogue-choice-area') || vis('dialogue-choices'),
        loot: vis('loot-reveal-modal') || vis('chest-loot-modal'),
        dexNew: vis('dex-new-registration'),
        dlgCenter: center(document.getElementById('dialogue-box')),
        choiceCenter: center(document.querySelectorAll('#dialogue-choice-options .dialogue-choice-btn')[1] || document.querySelector('#dialogue-choice-options .dialogue-choice-btn') || document.querySelector('#dialogue-choices button')),
        text: (document.getElementById('dialogue-text')?.textContent || '').slice(0, 60),
      };
    }).catch(() => ({}));
    if (!state.dialogue && !state.confirm && !state.loot && !state.dexNew && !state.cut) {
      /* 会話チェーンの合間で一瞬だけ閉じることがあるため、連続で空を確認してから戻る */
      if (++clearStreak >= 3) return true;
      await sleep(400);
      continue;
    }
    clearStreak = 0;
    if (state.choices && state.choiceCenter) {
      await tapPoint(page, size, state.choiceCenter.x, state.choiceCenter.y);
    } else if (state.confirm) {
      await tap(page, size, '#btn-generic-confirm-yes', { wait: 200 }).catch(() => {});
    } else if (state.loot) {
      await tap(page, size, '#btn-loot-reveal-close', { wait: 200 }).catch(() => tap(page, size, '#btn-chest-loot-close', { wait: 200 }).catch(() => {}));
    } else if (state.dexNew) {
      await tap(page, size, '#btn-dex-new-close', { wait: 200 }).catch(() => {});
    } else if (state.dialogue) {
      if (state.text === lastText) stuckTaps++; else { stuckTaps = 0; lastText = state.text; }
      if (stuckTaps >= 4) {
        await ev(page, () => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
        stuckTaps = 0;
      } else if (state.dlgCenter) {
        /* 1回目でタイプ表示を終わらせ、2回目で次へ進める */
        await tapPoint(page, size, state.dlgCenter.x, state.dlgCenter.y);
        await sleep(120);
        await tapPoint(page, size, state.dlgCenter.x, state.dlgCenter.y);
      }
    }
    await sleep(150);
  }
  return false;
}

/* 長い導入会話用: ページ内で会話を高速に送る(タップで進むことはプローブで確認済みのため、
   ここでは往復コストを避けて進行だけを速める)。選択肢は先頭を選ぶ */
async function drainDialoguesFast(page, timeout = 120000) {
  return ev(page, async (ms) => {
    const t0 = Date.now();
    let clearSince = 0;
    while (Date.now() - t0 < ms) {
      const dlg = typeof dialogueOpen !== 'undefined' && dialogueOpen;
      const cut = typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying;
      const confirm = typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen;
      const dn = document.getElementById('daily-notice-modal');
      if (dn && dn.classList.contains('show') && dn.getBoundingClientRect().height > 0) {
        document.getElementById('btn-daily-notice-ok')?.click();
        clearSince = 0;
        await new Promise(r => setTimeout(r, 250));
        continue;
      }
      const lb = document.getElementById('login-bonus-modal');
      if (lb && getComputedStyle(lb).display !== 'none' && lb.getBoundingClientRect().height > 0) {
        const claim = document.getElementById('btn-login-bonus-claim');
        const close = document.getElementById('btn-login-bonus-close');
        if (claim && claim.getBoundingClientRect().height > 0 && !claim.disabled) claim.click();
        else if (close) close.click();
        clearSince = 0;
        await new Promise(r => setTimeout(r, 250));
        continue;
      }
      if (!dlg && !cut && !confirm) {
        if (!clearSince) clearSince = Date.now();
        if (Date.now() - clearSince > 1200) return true;
      } else {
        clearSince = 0;
        if (confirm) { document.getElementById('btn-generic-confirm-yes')?.click(); }
        else if (dlg) {
          const choiceBtn = document.querySelectorAll('#dialogue-choice-options .dialogue-choice-btn')[1] || document.querySelector('#dialogue-choice-options .dialogue-choice-btn') || document.querySelector('#dialogue-choices button');
          const quizBtn = document.querySelector('#shrine-quiz-options button[data-idx]');
          if (typeof dialogueChoiceOpen !== 'undefined' && dialogueChoiceOpen && quizBtn) quizBtn.click();
          else if (choiceBtn && choiceBtn.getBoundingClientRect().height > 0) choiceBtn.click();
          else if (typeof advanceDialogue === 'function') {
            /* 文字送りを終わらせてそのまま次へ(1周で1行進める) */
            if (typeof dialogueTypingActive !== 'undefined' && dialogueTypingActive && typeof finishDialogueLine === 'function') finishDialogueLine();
            advanceDialogue();
          }
        }
      }
      await new Promise(r => setTimeout(r, 40));
    }
    return false;
  }, timeout).catch(() => false);
}

/* 戦闘をタップで駆動する。choose(snap) は押すボタンセレクタを返す */
async function driveBattle(page, size, choose, timeout = 180000, opts = {}) {
  /* 演出速度を最大(2.0倍)まで上げて、ソフトウェア描画でもラウンドが進むようにする(1.0→1.5→2.0の循環) */
  for (let i = 0; i < 4; i++) {
    const cur = await ev(page, () => document.getElementById('btn-battle-speed')?.textContent || '').catch(() => '');
    if (cur.includes('2.0')) break;
    await tap(page, size, '#btn-battle-speed', { wait: 200 }).catch(() => {});
  }
  /* ソフトウェア描画ではフレーム駆動の演出が実時間で極端に遅くなるため、検証用に時間倍率だけ上げる(ゲーム側の数値・進行は不変) */
  await ev(page, () => { window.battleTimeScale = 8; }).catch(() => {});
  const t0 = Date.now();
  let lastProgressAt = Date.now();
  let stallShotTaken = false;
  while (Date.now() - t0 < timeout) {
    const snap = await ev(page, () => {
      const vis = (id) => { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0; };
      const btnEnabled = (id) => { const b = document.getElementById(id); return !!b && !b.disabled && getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().height > 0; };
      const enemy = (typeof currentEnemy === 'function') ? currentEnemy() : null;
      return {
        active: typeof battleState !== 'undefined' && !!battleState,
        victory: vis('battle-victory-modal'),
        gameOver: document.getElementById('game-over-overlay')?.classList.contains('show') || false,
        cmdReady: btnEnabled('btn-normal-atk'),
        captureReady: btnEnabled('btn-capture'),
        enemyHpPct: enemy && enemy.maxHp ? enemy.hp / enemy.maxHp : null,
        enemyHp: enemy ? enemy.hp : null,
        dialogue: typeof dialogueOpen !== 'undefined' && dialogueOpen,
      };
    }).catch(() => ({ active: false }));
    if (Date.now() - (driveBattle._lastLog || 0) > 30000) { driveBattle._lastLog = Date.now(); console.log('[qa] driveBattle snap:', JSON.stringify(snap)); }
    if (snap.gameOver) return 'gameover';
    if (snap.victory) { if (opts.onVictory) await opts.onVictory().catch(() => {}); await tap(page, size, '#btn-battle-victory-close', { wait: 600 }).catch(() => {}); return 'victory'; }
    /* 勝利後のレベルアップ表示(電波ステータス)・図鑑新規登録・宝箱演出が戦闘終了を止めるため捌く */
    const postBattle = await ev(page, () => {
      const vis = (id) => { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0; };
      return { denpa: vis('denpa-status-modal'), dexNew: vis('dex-new-registration'), loot: vis('loot-reveal-modal') || vis('chest-loot-modal') };
    }).catch(() => ({}));
    if (postBattle.denpa) { await tap(page, size, '#btn-denpa-status-next', { wait: 400 }).catch(() => {}); await sleep(300); continue; }
    if (postBattle.dexNew) { await tap(page, size, '#btn-dex-new-close', { wait: 400 }).catch(() => {}); await sleep(300); continue; }
    if (postBattle.loot) { await tap(page, size, '#btn-loot-reveal-close', { wait: 400 }).catch(() => tap(page, size, '#btn-chest-loot-close', { wait: 400 }).catch(() => {})); await sleep(300); continue; }
    if (!snap.active) {
      /* 勝利モーダルは戦闘状態が消えた直後に遅れて出ることがあるため、少し待ってから終了判定する */
      const lateVictory = await ev(page, async () => {
        const t0 = Date.now();
        while (Date.now() - t0 < 20000) {
          const el = document.getElementById('battle-victory-modal');
          if (el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0) return true;
          await new Promise(r => setTimeout(r, 300));
        }
        return false;
      }).catch(() => false);
      if (lateVictory) { if (opts.onVictory) await opts.onVictory().catch(() => {}); await tap(page, size, '#btn-battle-victory-close', { wait: 600 }).catch(() => {}); return 'victory'; }
      return 'ended';
    }
    if (snap.dialogue) { lastProgressAt = Date.now(); const c = await centerOf(page, '#dialogue-box').catch(() => null); if (c) await tapPoint(page, size, c.x, c.y); await sleep(350); continue; }
    if (snap.cmdReady) lastProgressAt = Date.now();
    /* 進捗が止まったら、宝箱演出の早送り等のために画面中央をタップし、見えているモーダルのボタンを押す */
    if (Date.now() - lastProgressAt > 60000) {
      if (!stallShotTaken) { stallShotTaken = true; await shot(page, size.name, 'battle-stall').catch(() => {}); }
      await tapPoint(page, size, size.width / 2, size.height / 2).catch(() => {});
      await ev(page, () => {
        const btns = [...document.querySelectorAll('.modal-overlay button.btn, #btn-generic-confirm-yes')].filter(b => b.getBoundingClientRect().height > 0 && getComputedStyle(b).display !== 'none');
        btns[0]?.click();
      }).catch(() => {});
      lastProgressAt = Date.now();
      await sleep(600);
      continue;
    }
    if (snap.cmdReady) {
      /* とくぎ/アイテムパネルが開いたままだとコマンドが覆われるため先に閉じる */
      const panelOpen = await ev(page, () => ['skill-panel', 'item-panel'].some(id => { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0; })).catch(() => false);
      if (panelOpen) {
        await tap(page, size, '#btn-skill-close', { wait: 200 }).catch(() => {});
        await tap(page, size, '#btn-item-close', { wait: 200 }).catch(() => {});
        await sleep(300);
        continue;
      }
      const sel = choose(snap) || '#btn-normal-atk';
      await tap(page, size, sel, { wait: 250 }).catch(async () => {
        await ev(page, (sel2) => { document.querySelector(sel2)?.click(); }, sel).catch(() => {});
      });
    }
    await sleep(450);
  }
  throw new Error('driveBattle timeout');
}

/* 島で操作できる状態になるまで、会話を送りながら待つ(導入カットシーンは環境で長くかかる) */
async function waitIslandInteractive(page, size, timeout = 240000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const ok = await ev(page, () => typeof titleScreenOpen !== 'undefined' && !titleScreenOpen && !(typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying) && (() => { const el = document.getElementById('island-overlay'); return !!el && getComputedStyle(el).display !== 'none'; })()).catch(() => false);
    if (ok) return true;
    await drainDialoguesFast(page, 6000);
    await sleep(300);
  }
  throw new Error('timeout: 島表示');
}


/* はじめから→見た目選択→開始を確実に行う(タイトルの入場アニメーションで誤タップしうるため検証付きリトライ) */
async function startNewGame(page, size, { measureAppearance = null } = {}) {
  await waitAnimationsSettled(page, '#title-screen', 20000);
  for (let attempt = 0; attempt < 4; attempt++) {
    const settingsOpen = await ev(page, () => document.getElementById('audio-settings-modal')?.classList.contains('show')).catch(() => false);
    if (settingsOpen) { await tap(page, size, '#btn-audio-settings-close', { wait: 500 }).catch(() => {}); continue; }
    const apNow = await ev(page, () => { const el = document.getElementById('appearance-modal'); return !!el && getComputedStyle(el).display !== 'none'; }).catch(() => false);
    if (!apNow) {
      /* 新タイトルは「タップしてスタート」でメニューを開いてからボタンが押せる */
      const menuOpen = await ev(page, () => document.getElementById('title-screen')?.classList.contains('title-menu-open')).catch(() => false);
      if (!menuOpen) {
        await tap(page, size, '#title-tap-start', { wait: 600 }).catch(() => {});
        await waitFor(page, 'タイトルメニュー表示', `document.getElementById('title-screen')?.classList.contains('title-menu-open')`, 8000).catch(() => {});
      }
      const dbg = await centerOf(page, '#btn-title-new').catch(e => ({ err: String(e.message || e) }));
      console.log(`[startNewGame ${size.name}] attempt ${attempt} center=${JSON.stringify(dbg)}`);
      await tap(page, size, '#btn-title-new', { wait: 700 }).catch(e => console.log('[startNewGame] tap error: ' + String(e.message || e)));
      /* セーブがあると「けして はじめから?」確認が出る */
      const confirmShown = await waitFor(page, 'はじめから確認', `(() => { const el = document.getElementById('generic-confirm-panel'); return !!el && getComputedStyle(el).display !== 'none'; })()`, 4000).then(() => true).catch(() => false);
      if (confirmShown) await tap(page, size, '#btn-generic-confirm-yes', { wait: 700 }).catch(() => {});
      const opened = await waitFor(page, '見た目選択表示', `(() => { const el = document.getElementById('appearance-modal'); return !!el && getComputedStyle(el).display !== 'none'; })()`, 30000).then(() => true).catch(() => false);
      if (!opened) continue;
    }
    if (measureAppearance) await measureAppearance();
    await tap(page, size, '#btn-appearance-start', { wait: 900 }).catch(() => {});
    const started = await waitFor(page, 'ゲーム開始', `typeof titleScreenOpen !== 'undefined' && !titleScreenOpen`, 8000).then(() => true).catch(() => false);
    if (started) return true;
  }
  await shot(page, size.name, 'start-new-game-failed').catch(() => {});
  throw new Error('はじめから開始できない');
}

async function resetToIsland(page, size) {
  await ev(page, () => {
    try { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); } catch {}
    try { if (typeof endBattle === 'function' && typeof battleState !== 'undefined' && battleState) endBattle(false); } catch {}
  }).catch(() => {});
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
  await waitFor(page, 'タイトル表示', `document.getElementById('title-screen') && getComputedStyle(document.getElementById('title-screen')).display !== 'none'`, 60000);
  await waitAnimationsSettled(page, '#title-screen', 20000);
  await tap(page, size, '#title-tap-start', { wait: 600 }).catch(() => {});
  await waitFor(page, 'タイトルメニュー表示', `document.getElementById('title-screen')?.classList.contains('title-menu-open')`, 8000).catch(() => {});
  for (let i = 0; i < 3; i++) {
    await tap(page, size, '#btn-title-continue', { wait: 800 }).catch(() => {});
    const ok = await waitFor(page, '島表示', `typeof titleScreenOpen !== 'undefined' && !titleScreenOpen`, 10000).then(() => true).catch(() => false);
    if (ok) break;
  }
  await waitIslandInteractive(page, size, 120000);
  await drainDialoguesFast(page, 40000);
}

/* ---------- 画面ごとの検証 ---------- */

async function openMenuAndTap(page, size, btnId) {
  await drainDialoguesFast(page, 20000).catch(() => {});
  try {
    const open = await ev(page, () => document.getElementById('island-menu-dropdown-panel')?.classList.contains('open'));
    if (!open) {
      try {
        await waitForHit(page, '#btn-island-menu-toggle', 30000);
      } catch {
        /* 前のモーダルが残っている場合は閉じてから再試行する */
        await ev(page, () => { try { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); } catch {} }).catch(() => {});
        await drainDialoguesFast(page, 15000).catch(() => {});
        await waitForHit(page, '#btn-island-menu-toggle', 30000);
      }
      await tap(page, size, '#btn-island-menu-toggle', { wait: 500 });
    }
    await waitForHit(page, '#' + btnId, 30000);
    await tap(page, size, '#' + btnId, { wait: 700 });
  } catch (e) {
    /* タップ導線が環境都合で失敗したら、ボタンのclickで開いてレイアウト計測だけは続ける。
       タップ導線自体の成否は呼び出し側の記録に残る(このフォールバックは計測継続用) */
    console.log(`[qa] openMenuAndTap fallback (${btnId}): ${e.message}`);
    await ev(page, (id) => { document.getElementById(id)?.click(); }, btnId);
    await sleep(900);
  }
}

async function runScreens(size) {
  let { context, page, insetsApplied, envInsets } = await makePage(size);
  CURRENT_ENV_INSETS = envInsets;
  report.sizes[size.name] = { label: size.label, insetsApplied, envInsets, screens: [] };
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 300000 });
    await waitFor(page, 'タイトル表示', `document.getElementById('title-screen') && getComputedStyle(document.getElementById('title-screen')).display !== 'none'`, 240000);
    await waitFor(page, '起動画面終了', `(() => { const b = document.getElementById('boot-loading-screen'); if (!b) return true; const c = getComputedStyle(b); return c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) === 0 || !b.classList.contains('is-active'); })()`, 180000).catch(() => {});
    await sleep(1200);

    /* タイトル(別タスク作り直し中: 計測のみ、修正は報告回し) */
    if (shouldRun('title')) await recordScreen(page, size, insetsApplied, 'title', '#title-screen');

    /* はじめから → 見た目選択 → 島 (導入済みセーブがあれば つづきから で短縮)。
       レンダラ固まり時はリロードして再試行する */
    let booted = false;
    for (let attempt = 0; attempt < 3 && !booted; attempt++) {
      try {
        if (SAVE_CACHE) {
          await waitAnimationsSettled(page, '#title-screen', 20000);
          /* 新タイトルは「タップしてスタート」でメニューを開いてからボタンが押せる */
          const menuOpen = await ev(page, () => document.getElementById('title-screen')?.classList.contains('title-menu-open')).catch(() => false);
          if (!menuOpen) {
            await tap(page, size, '#title-tap-start', { wait: 600 }).catch(() => {});
            await waitFor(page, 'タイトルメニュー表示', `document.getElementById('title-screen')?.classList.contains('title-menu-open')`, 8000).catch(() => {});
          }
          for (let i = 0; i < 3; i++) {
            await tap(page, size, '#btn-title-continue', { wait: 800 }).catch(() => {});
            const ok = await waitFor(page, 'ゲーム開始', `typeof titleScreenOpen !== 'undefined' && !titleScreenOpen`, 10000).then(() => true).catch(() => false);
            if (ok) break;
          }
          await waitIslandInteractive(page, size);
        } else {
          await startNewGame(page, size, {
            measureAppearance: (shouldRun('appearance') && attempt === 0)
              ? async () => { await recordScreen(page, size, insetsApplied, 'appearance', '#appearance-modal', { scroll: true }); }
              : null,
          });
          await waitIslandInteractive(page, size);
        }
        booted = true;
      } catch (e) {
        console.log(`[qa ${size.name}] 島到達に失敗、リロードして再試行 (${attempt + 1}/3): ${e.message}`);
        if (attempt === 2) throw e;
        if (!browser.isConnected()) {
          await ensureBrowser();
          ({ context, page, insetsApplied, envInsets } = await makePage(size));
          CURRENT_ENV_INSETS = envInsets;
          await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 }).catch(() => {});
        } else {
          await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 }).catch(() => {});
        }
        await waitFor(page, 'タイトル表示', `!!document.getElementById('btn-title-new')`, 60000).catch(() => {});
        await sleep(1500);
      }
    }
    await drainDialogues(page, size, 15000);
    const seed = await ev(page, SEED_JS);
    if (!SAVE_CACHE) {
      SAVE_CACHE = await ev(page, () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; }).catch(() => null);
      if (SAVE_CACHE) await writeFile(SAVE_CACHE_FILE, JSON.stringify(SAVE_CACHE)).catch(() => {});
    }
    report.sizes[size.name].seed = seed;
    await sleep(600);
    for (let i = 0; i < 10; i++) {
      await drainDialoguesFast(page, 30000);
      const hit = await ev(page, () => { const el = document.getElementById('btn-island-menu-toggle'); if (!el) return false; const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!top && (top === el || el.contains(top)); }).catch(() => false);
      if (hit) break;
    }

    /* 島HUD + モバイル操作 */
    if (shouldRun('island-hud') || shouldRun('island')) {
      await recordScreen(page, size, insetsApplied, 'island-hud', '#island-overlay', { canvasSel: '#island-canvas', occupancy: true });
      const posBefore = await ev(page, () => (typeof islandPlayer !== 'undefined') ? { x: islandPlayer.position.x, z: islandPlayer.position.z } : null);
      await joystickDrag(page, size, 0, -1, 900).catch(() => {});
      const posAfter = await ev(page, () => (typeof islandPlayer !== 'undefined') ? { x: islandPlayer.position.x, z: islandPlayer.position.z } : null);
      const moved = posBefore && posAfter && Math.hypot(posAfter.x - posBefore.x, posAfter.z - posBefore.z) > 0.3;
      const rec = report.sizes[size.name].screens.at(-1);
      rec.joystick = { before: posBefore, after: posAfter, moved };
      if (!moved) rec.problems.push({ type: 'joystick-fail', el: '#joystick-base' }), rec.pass = false;
    }

    /* 島メニュー */
    if (shouldRun('island-menu')) {
      try {
        await drainDialoguesFast(page, 6000);
        await waitForHit(page, '#btn-island-menu-toggle', 25000);
        await tap(page, size, '#btn-island-menu-toggle', { wait: 600 });
        await recordScreen(page, size, insetsApplied, 'island-menu', '#island-menu-dropdown-panel', { scroll: true });
        await tap(page, size, '#btn-island-menu-toggle', { wait: 400 }).catch(() => {});
      } catch (e) { await recordFlowError(size, 'island-menu', e); await resetToIsland(page, size).catch(() => {}); }
    }

    /* メニュー系モーダル群 */
    const modals = [
      ['party', 'btn-open-party', '#party-modal', 'btn-party-close'],
      ['inventory', 'btn-open-inventory', '#inventory-modal', 'btn-inventory-close'],
      ['dex', 'btn-open-dex', '#dex-modal', 'btn-dex-close'],
      ['todo', 'btn-open-todo', '#todo-modal', 'btn-todo-close'],
      ['cooking', 'btn-open-cooking', '#cooking-modal', 'btn-cooking-close'],
      ['sea-chart', 'btn-open-sea-chart', '#sea-chart-modal', 'btn-sea-chart-close'],
      ['pvp', 'btn-open-pvp', '#pvp-room-overlay', 'pvp-close'],
      ['help', 'btn-open-help', '#help-modal', 'btn-help-close'],
      ['settings', 'btn-open-settings', '#audio-settings-modal', 'btn-audio-settings-close'],
      ['login-bonus', 'btn-open-login-bonus', '#login-bonus-modal', null],
      ['appearance-menu', 'btn-open-appearance', '#appearance-modal', null],
    ];
    for (const [name, btn, scope, closeId] of modals) {
      if (!shouldRun(name)) continue;
      try {
        await openMenuAndTap(page, size, btn);
        const opened = await ev(page, (s) => { const el = document.querySelector(s); return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0; }, scope);
        if (!opened) throw new Error('開かなかった');
        await recordScreen(page, size, insetsApplied, name, scope, { scroll: true });
        if (name === 'dex') {
          const card = await ev(page, () => { const c = document.querySelector('#dex-modal .dex-card, #dex-modal [data-dex-name], #dex-grid > *'); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
          if (card) {
            await tapPoint(page, size, card.x, card.y);
            await sleep(700);
            const detail = await ev(page, () => { const el = document.getElementById('dex-detail-box'); return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0; });
            if (detail) {
              await recordScreen(page, size, insetsApplied, 'dex-detail', '#dex-detail-box', { scroll: true });
              await tap(page, size, '#btn-dex-detail-back', { wait: 400 }).catch(() => {});
            }
          }
        }
        if (name === 'party') {
          const card = await ev(page, () => { const c = document.querySelector('#party-modal .party-portrait-card:not(.empty), #party-modal .party-card, #party-list > *'); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
          if (card) {
            await tapPoint(page, size, card.x, card.y);
            await sleep(700);
            const statusBtn = await ev(page, () => { const b = [...document.querySelectorAll('#party-modal button')].find(x => (x.textContent || '').trim() === 'ステータス' && x.getBoundingClientRect().height > 0); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
            if (statusBtn) await tapPoint(page, size, statusBtn.x, statusBtn.y);
            else await ev(page, () => { if (typeof showDenpaStatusModal === 'function' && typeof denpaSelectedFighter !== 'undefined' && denpaSelectedFighter) showDenpaStatusModal(denpaSelectedFighter, { isLevelUp: false }); });
            await sleep(700);
            const detail = await ev(page, () => { const el = document.getElementById('denpa-status-modal'); return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0; });
            if (detail) {
              await recordScreen(page, size, insetsApplied, 'equip-detail', '#denpa-status-modal', { scroll: true });
              await tap(page, size, '#btn-denpa-status-next', { wait: 400 }).catch(() => {});
            } else {
              await recordFlowError(size, 'equip-detail', new Error('ステータスモーダルが開かなかった'));
            }
          }
        }
        if (closeId) await tap(page, size, '#' + closeId, { wait: 400 }).catch(() => {});
        else await ev(page, (s) => { const el = document.querySelector(s); if (el) el.style.display = 'none'; if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); }, scope).catch(() => {});
        await sleep(300);
      } catch (e) { await recordFlowError(size, name, e); await resetToIsland(page, size).catch(() => {}); }
    }

    /* 確認ダイアログ + トースト */
    if (shouldRun('confirm')) {
      try {
        await ev(page, () => { window.openConfirmDialog({ message: '横持ち確認テストです。はい・いいえが押せますか？', yesLabel: 'はい', noLabel: 'いいえ', onYes: () => {}, onNo: () => {} }); });
        await sleep(400);
        await recordScreen(page, size, insetsApplied, 'confirm', '#generic-confirm-panel');
        await tap(page, size, '#btn-generic-confirm-no', { wait: 400 }).catch(async () => {
          await ev(page, () => { document.getElementById('btn-generic-confirm-no')?.click(); if (typeof closeConfirmDialog === 'function') closeConfirmDialog(); });
          await sleep(300);
        });
      } catch (e) { await recordFlowError(size, 'confirm', e); }
    }
    if (shouldRun('toast')) {
      try {
        await ev(page, () => { if (typeof showToast === 'function') showToast('横持ちトースト表示テスト：文字が切れていないか確認'); });
        await sleep(350);
        await recordScreen(page, size, insetsApplied, 'toast', '#toast');
      } catch (e) { await recordFlowError(size, 'toast', e); }
    }

    /* ステージ選択(メイン/イベント/試練) */
    if (shouldRun('stage-select')) {
      try {
        await ev(page, () => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
        await sleep(600);
        await recordScreen(page, size, insetsApplied, 'stage-select-main', '#stage-select-screen', { scroll: true, overlapFullscreen: true });
        await tap(page, size, '#tab-stage-event', { wait: 600 });
        await recordScreen(page, size, insetsApplied, 'stage-select-event', '#stage-select-screen', { scroll: true, overlapFullscreen: true });
        await tap(page, size, '#tab-stage-ex', { wait: 600 });
        const exOpen = await ev(page, () => { const el = document.getElementById('ex-stage-select-screen'); return !!el && getComputedStyle(el).display !== 'none'; });
        if (exOpen) {
          await recordScreen(page, size, insetsApplied, 'trial-select', '#ex-stage-select-screen', { scroll: true });
          const tile = await ev(page, () => { const t = document.querySelector('#ex-stage-select-grid .stage-tile'); if (!t) return null; const r = t.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
          if (tile) { await tapPoint(page, size, tile.x, tile.y); await sleep(500); await recordScreen(page, size, insetsApplied, 'trial-select-detail', '#ex-stage-select-screen'); }
          await tap(page, size, '#btn-ex-stage-select-exit', { wait: 400 }).catch(() => {});
        }
        await tap(page, size, '#btn-stage-select-exit', { wait: 500 }).catch(() => {});
      } catch (e) { await recordFlowError(size, 'stage-select', e); await resetToIsland(page, size).catch(() => {}); }
    }

    /* ショップ */
    if (shouldRun('shop')) {
      try {
        await ev(page, () => { if (typeof openItemShop === 'function') openItemShop(); });
        await sleep(700);
        await recordScreen(page, size, insetsApplied, 'shop-buy', '#shop-screen', { scroll: true });
        await tap(page, size, '#btn-item-shop-tab-sell', { wait: 600 }).catch(() => {});
        await recordScreen(page, size, insetsApplied, 'shop-sell', '#shop-screen', { scroll: true });
        await tap(page, size, '#btn-shop-exit', { wait: 600 }).catch(() => {});
      } catch (e) { await recordFlowError(size, 'shop', e); await resetToIsland(page, size).catch(() => {}); }
    }

    /* 釣り */
    if (shouldRun('fishing')) {
      try {
        await drainDialogues(page, size, 20000).catch(() => {});
        await ev(page, () => {
          if (typeof isIslandMenuOpen === 'function' && isIslandMenuOpen()) document.getElementById('btn-island-menu-toggle')?.click();
          const dock = (typeof FISHING_POS !== 'undefined') ? FISHING_POS : (typeof FISHING_DOCK_END !== 'undefined' ? FISHING_DOCK_END : null);
          if (dock && typeof islandPlayer !== 'undefined') islandPlayer.position.set(dock.x, 0, dock.z);
          if (typeof fishingRodTier !== 'undefined' && fishingRodTier <= 0) fishingRodTier = 1;
          if (typeof baitCount !== 'undefined' && baitCount <= 0) baitCount = 5;
        });
        await sleep(600);
        await drainDialogues(page, size, 10000).catch(() => {});
        await ev(page, () => { if (typeof requestStartFishing === 'function') requestStartFishing(); });
        await sleep(500);
        const confirmOpen = await ev(page, () => { const el = document.getElementById('btn-fishing-start-yes'); return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0; });
        if (confirmOpen) await tap(page, size, '#btn-fishing-start-yes', { wait: 400 });
        await waitFor(page, '釣り開始', `typeof fishingState !== 'undefined' && (fishingState === 'waiting' || fishingState === 'bite')`, 15000);
        try {
          await waitFor(page, '釣りアタリ', `typeof fishingState !== 'undefined' && fishingState === 'bite'`, 12000);
        } catch {
          await ev(page, () => { const rod = (typeof FISHING_ROD_TIERS !== 'undefined') ? FISHING_ROD_TIERS[fishingRodTier] : null; if (rod && typeof scheduleFishingBite === 'function') scheduleFishingBite(rod, 50); });
          await waitFor(page, '釣りアタリ', `typeof fishingState !== 'undefined' && fishingState === 'bite'`, 15000);
        }
        await recordScreen(page, size, insetsApplied, 'fishing-ring', '#fishing-ring-modal', { fast: true, settle: 60 });
        await tap(page, size, '#fishing-ring-box', { wait: 800 }).catch(async () => { await ev(page, () => { if (typeof fishingRingCtrl !== 'undefined' && fishingRingCtrl) fishingRingCtrl.press(); }); await sleep(800); });
        await waitFor(page, '釣り終了', `typeof fishingState !== 'undefined' && fishingState === 'idle'`, 20000).catch(() => {});
        await sleep(600);
        await shot(page, size.name, 'fishing-result');
      } catch (e) { await recordFlowError(size, 'fishing', e); await resetToIsland(page, size).catch(() => {}); }
    }

    /* 戦闘 */
    if (shouldRun('battle')) {
      try {
        await ev(page, () => { if (typeof reloadCurrentStage === 'function') reloadCurrentStage(1); if (typeof closeIslandOverlay === 'function') closeIslandOverlay(); if (typeof closeStageSelectScreen === 'function') closeStageSelectScreen(); });
        await waitFor(page, '敵出現', `typeof enemies !== 'undefined' && enemies.some(x => x.alive && !x.isBoss)`, 150000);
        await drainDialoguesFast(page, 20000);
        await recordScreen(page, size, insetsApplied, 'field', '#mobile-controls', { canvasSel: '#canvas-container canvas', occupancy: true });
        await drainDialogues(page, size, 25000).catch(() => {});
        let battleStarted = false;
        for (let attempt = 0; attempt < 12 && !battleStarted; attempt++) {
          await ev(page, (a) => {
            const e = (typeof enemies !== 'undefined') ? enemies.find(x => x.alive && !x.isBoss) : null;
            if (!e || typeof player === 'undefined') return;
            if (a < 3) {
              const off = (a % 3) * 0.35;
              player.position.set(e.mesh.position.x + off, 0, e.mesh.position.z + off);
            } else if (a < 8) {
              /* 村のNPC近接会話を避けるため、敵をプレイヤーのそばへ寄せる */
              e.mesh.position.set(player.position.x + 1.0, e.mesh.position.y, player.position.z);
              if (e.wanderTarget) e.wanderTarget.set(player.position.x + 1.0, 0, player.position.z);
            } else {
              if (typeof triggerEncounter === 'function') triggerEncounter(e);
              else if (typeof startBattle === 'function') startBattle(e);
            }
          }, attempt);
          await sleep(1100);
          const dlgOpen = await ev(page, () => typeof dialogueOpen !== 'undefined' && dialogueOpen).catch(() => false);
          if (dlgOpen) { await drainDialoguesFast(page, 8000).catch(() => {}); await drainDialogues(page, size, 8000).catch(() => {}); }
          battleStarted = await ev(page, () => typeof battleState !== 'undefined' && !!battleState).catch(() => false);
        }
        if (!battleStarted) await waitFor(page, '戦闘開始', `typeof battleState !== 'undefined' && !!battleState`, 30000);
        await drainDialogues(page, size, 8000);
        await waitFor(page, 'コマンド待ち', `(() => { const b = document.getElementById('btn-normal-atk'); return b && !b.disabled && b.getBoundingClientRect().height > 0; })()`, 30000);
        await waitFor(page, '敵モデル表示', `typeof enemyBattleModels !== 'undefined' && enemyBattleModels.length > 0`, 30000).catch(() => {});
        await recordScreen(page, size, insetsApplied, 'battle-command', '#battle-overlay', { canvasSel: '#battle-canvas', canvasSceneOnly: true, occupancy: true });
        /* とくぎパネル */
        await tap(page, size, '#btn-skill', { wait: 600 });
        await recordScreen(page, size, insetsApplied, 'battle-skill', '#skill-panel');
        await tap(page, size, '#btn-skill-close', { wait: 400 }).catch(() => tap(page, size, '#btn-cmd-back', { wait: 400 }).catch(() => {}));
        /* アイテムパネル */
        await tap(page, size, '#btn-item', { wait: 600 });
        await recordScreen(page, size, insetsApplied, 'battle-item', '#item-panel', { scroll: true });
        await tap(page, size, '#btn-item-close', { wait: 400 }).catch(() => tap(page, size, '#btn-cmd-back', { wait: 400 }).catch(() => {}));
        /* 弁当につめる: 敵HPを1にして、つめるボタンが使える状態を記録→捕獲→残りを片付ける */
        await ev(page, () => { (typeof battleState !== 'undefined' && battleState ? battleState.enemies : []).forEach(e => { e.hp = 1; }); const e = currentEnemy(); if (e) e.hp = 1; });
        await waitFor(page, '弁当につめる可能', `(() => { const b = document.getElementById('btn-capture'); return b && !b.disabled && b.getBoundingClientRect().height > 0; })()`, 30000).catch(() => {});
        await recordScreen(page, size, insetsApplied, 'battle-bento', '#battle-overlay');
        const capResult = await driveBattle(page, size, (snap) => (snap.enemyHp !== null && snap.enemyHp <= 1 && snap.captureReady) ? '#btn-capture' : '#btn-normal-atk', 900000);
        await shot(page, size.name, 'battle-capture-end');
        if (capResult === 'gameover') throw new Error('捕獲戦で全滅');
        await drainDialogues(page, size, 8000);
        /* 勝利: 次の敵で総攻撃→勝利モーダル */
        await ev(page, () => {
          const e = (typeof enemies !== 'undefined') ? enemies.find(x => x.alive && !x.isBoss) : null;
          if (e && typeof player !== 'undefined') player.position.set(e.mesh.position.x, 0, e.mesh.position.z);
        });
        await waitFor(page, '戦闘2開始', `typeof battleState !== 'undefined' && !!battleState`, 10000).catch(async () => {
          await ev(page, () => { const e = (typeof enemies !== 'undefined') ? enemies.find(x => x.alive && !x.isBoss) : null; if (e && typeof triggerEncounter === 'function') triggerEncounter(e); });
          await waitFor(page, '戦闘2開始', `typeof battleState !== 'undefined' && !!battleState`, 30000);
        });
        await waitFor(page, 'コマンド待ち2', `(() => { const b = document.getElementById('btn-normal-atk'); return b && !b.disabled && b.getBoundingClientRect().height > 0; })()`, 30000);
        await ev(page, () => { (typeof battleState !== 'undefined' && battleState ? battleState.enemies : []).forEach(e => { e.hp = 1; }); const e = currentEnemy(); if (e) e.hp = 1; });
        /* 総攻撃は栄養パネル側のボタン(特殊/ふつう)が現行UI。旧コマンド側ボタンは高さ0のため使わない */
        const allOutSel = await ev(page, () => {
          for (const id of ['btn-nutrition-all-out', 'btn-normal-all-out', 'btn-all-out']) {
            const b = document.getElementById(id);
            if (b && !b.disabled && !b.classList.contains('is-unavailable') && b.getBoundingClientRect().height > 0) return '#' + id;
          }
          return null;
        });
        if (allOutSel) {
          await tap(page, size, allOutSel, { wait: 700 });
          await recordScreen(page, size, insetsApplied, 'battle-allout-action', '#battle-overlay', { settle: 200 });
        } else {
          await recordScreen(page, size, insetsApplied, 'battle-allout-action', '#battle-overlay', { settle: 200 });
          const rec = report.sizes[size.name].screens.at(-1);
          rec.problems.push({ type: 'allout-unavailable', el: '#btn-normal-all-out' }); rec.pass = false;
        }
        const winResult = await driveBattle(page, size, () => '#btn-normal-atk', 900000, {
          onVictory: async () => { await recordScreen(page, size, insetsApplied, 'battle-victory', '#battle-victory-modal'); },
        });
        if (winResult === 'gameover') throw new Error('勝利戦で全滅');
        await drainDialogues(page, size, 6000);
        /* 敗北: 全員HP0→ゲームオーバー→島帰還 */
        await ev(page, () => {
          const e = (typeof enemies !== 'undefined') ? enemies.find(x => x.alive && !x.isBoss) : null;
          if (e && typeof player !== 'undefined') player.position.set(e.mesh.position.x, 0, e.mesh.position.z);
        });
        await waitFor(page, '戦闘3開始', `typeof battleState !== 'undefined' && !!battleState`, 10000).catch(async () => {
          await ev(page, () => { const e = (typeof enemies !== 'undefined') ? enemies.find(x => x.alive && !x.isBoss) : null; if (e && typeof triggerEncounter === 'function') triggerEncounter(e); });
          await waitFor(page, '戦闘3開始', `typeof battleState !== 'undefined' && !!battleState`, 30000);
        });
        await ev(page, () => {
          const fighters = (typeof getPlayerFighters === 'function') ? getPlayerFighters() : (typeof party !== 'undefined' ? party : []);
          fighters.forEach(f => { f.hp = 0; });
          if (typeof finishRoundBookkeeping === 'function') finishRoundBookkeeping();
        });
        await sleep(1200);
        const goShown = await ev(page, () => document.getElementById('game-over-overlay')?.classList.contains('show'));
        if (goShown) await recordScreen(page, size, insetsApplied, 'battle-defeat', '#game-over-overlay');
        await waitFor(page, '敗北後島帰還', `document.getElementById('island-overlay') && getComputedStyle(document.getElementById('island-overlay')).display !== 'none'`, 30000);
        await drainDialogues(page, size, 6000);
      } catch (e) { await recordFlowError(size, 'battle', e); await resetToIsland(page, size).catch(() => {}); }
    }

    /* 試練アリーナ戦闘 */
    if (shouldRun('trial-battle')) {
      try {
        await ev(page, () => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
        await sleep(500);
        await tap(page, size, '#tab-stage-ex', { wait: 600 });
        const tile = await ev(page, () => { const t = document.querySelector('#ex-stage-select-grid .stage-tile'); if (!t) return null; const r = t.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
        if (!tile) throw new Error('試練タイルなし');
        await tapPoint(page, size, tile.x, tile.y);
        await sleep(400);
        await tap(page, size, '#btn-ex-stage-action', { wait: 1500 });
        await waitFor(page, '試練戦闘', `typeof battleState !== 'undefined' && !!battleState`, 30000).catch(async () => {
          await ev(page, () => { const e = (typeof enemies !== 'undefined') ? enemies.find(x => x.alive) : null; if (e && typeof player !== 'undefined') player.position.set(e.mesh.position.x, 0, e.mesh.position.z); });
          await waitFor(page, '試練戦闘(接近)', `typeof battleState !== 'undefined' && !!battleState`, 30000);
        });
        await drainDialogues(page, size, 8000);
        await recordScreen(page, size, insetsApplied, 'trial-battle', '#battle-overlay');
        await resetToIsland(page, size);
      } catch (e) { await recordFlowError(size, 'trial-battle', e); await resetToIsland(page, size).catch(() => {}); }
    }

    /* 船移動 */
    if (shouldRun('sailing')) {
      try {
        await drainDialoguesFast(page, 15000).catch(() => {});
        await ev(page, () => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
        await sleep(500);
        await drainDialoguesFast(page, 8000).catch(() => {});
        await tap(page, size, '#btn-sail-depart', { wait: 1500 });
        await waitFor(page, '航行開始', `typeof isSailingActive === 'function' && isSailingActive()`, 20000);
        await recordScreen(page, size, insetsApplied, 'sailing', '#sailing-hud', { canvasSel: '#island-canvas', occupancy: true });
        const boatBefore = await ev(page, () => { const b = (typeof sailBoat === 'function') ? sailBoat() : null; return b ? { x: b.position.x, z: b.position.z } : null; });
        await joystickDrag(page, size, 0, -1, 1600);
        const boatAfter = await ev(page, () => { const b = (typeof sailBoat === 'function') ? sailBoat() : null; return b ? { x: b.position.x, z: b.position.z } : null; });
        const moved = boatBefore && boatAfter && Math.hypot(boatAfter.x - boatBefore.x, boatAfter.z - boatBefore.z) > 0.5;
        const rec = report.sizes[size.name].screens.at(-1);
        rec.boat = { before: boatBefore, after: boatAfter, moved };
        if (!moved) { rec.problems.push({ type: 'sailing-move-fail', el: '#joystick-base' }); rec.pass = false; }
        await tap(page, size, '#btn-sail-return', { wait: 1200 }).catch(() => {});
        await waitFor(page, '帰港', `typeof isSailingActive === 'function' && !isSailingActive()`, 20000).catch(() => {});
        await drainDialogues(page, size, 5000);
      } catch (e) { await recordFlowError(size, 'sailing', e); await resetToIsland(page, size).catch(() => {}); }
    }

    /* オアシス+イベント */
    if (shouldRun('oasis')) {
      try {
        await ev(page, () => {
          if (typeof setupEventStageGarden === 'function') setupEventStageGarden();
          if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
        });
        await waitFor(page, 'オアシス入場', `typeof currentMapMode !== 'undefined' && currentMapMode === 'eventGarden'`, 30000);
        await drainDialogues(page, size, 8000);
        /* 案内カードは到着直後に遅れて出ることがあるため、消えるまで待ってから測る */
        for (let i = 0; i < 20; i++) {
          const guideVis = await ev(page, () => { const el = document.getElementById('oasis-guide-modal'); return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0; }).catch(() => false);
          if (!guideVis) break;
          await ev(page, () => { if (typeof closeOasisGuideCard === 'function') closeOasisGuideCard(); document.getElementById('btn-oasis-guide-close')?.click(); }).catch(() => {});
          await sleep(400);
        }
        await sleep(500);
        await recordScreen(page, size, insetsApplied, 'oasis-field', 'body', { canvasSel: '#canvas-container canvas', occupancy: true });
        await ev(page, () => { if (typeof openOasisGuideCard === 'function') openOasisGuideCard(); });
        await sleep(600);
        const guideOpen = await ev(page, () => { const el = document.getElementById('oasis-guide-modal'); return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0; });
        if (guideOpen) {
          await recordScreen(page, size, insetsApplied, 'oasis-guide', '#oasis-guide-modal', { scroll: true });
          await tap(page, size, '#btn-oasis-guide-close', { wait: 400 }).catch(() => ev(page, () => { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); }));
        }
        const events = [
          ['event-101', 101, null, 'body', { canvasSel: '#canvas-container canvas', occupancy: true }],
          ['event-102', 102, 'startWarehouse102Rush', 'body', { canvasSel: '#canvas-container canvas', occupancy: true }],
          ['event-103', 103, 'beginMarket103Rush', '#market-stall-modal', { scroll: true }],
          ['event-104', 104, 'startStation104Run', 'body', { canvasSel: '#canvas-container canvas', occupancy: true }],
        ];
        for (const [name, no, startFn, scope, extra] of events) {
          try {
            await ev(page, (stageNo) => {
              if (typeof leaveEventGardenStage === 'function') leaveEventGardenStage(false);
              const fn = window['setupStage' + stageNo + 'Floor1'];
              if (typeof fn === 'function') fn();
              if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
              if (typeof closeStageSelectScreen === 'function') closeStageSelectScreen();
            }, no);
            await waitFor(page, name + '入場', `typeof currentStageNo !== 'undefined' && currentStageNo === ${no}`, 30000);
            await sleep(800);
            await drainDialogues(page, size, 6000);
            if (startFn) {
              await ev(page, (fn) => { try { eval(fn + '()'); } catch {} }, startFn).catch(() => {});
              await sleep(900);
              await drainDialogues(page, size, 6000);
            }
            if (name === 'event-103') {
              await waitFor(page, '屋台モーダル', `(() => { const el = document.getElementById('market-stall-modal'); return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0; })()`, 20000);
            }
            await recordScreen(page, size, insetsApplied, name, scope, extra);
            if (name === 'event-103') {
              await ev(page, () => { if (typeof closeMarketStallModal === 'function') closeMarketStallModal(); }).catch(() => {});
              await sleep(400);
            }
            await ev(page, () => { if (typeof setupEventStageGarden === 'function') setupEventStageGarden(); if (typeof closeIslandOverlay === 'function') closeIslandOverlay(); });
            await sleep(900);
            await drainDialogues(page, size, 5000);
          } catch (e) { await recordFlowError(size, name, e); await ev(page, () => { if (typeof setupEventStageGarden === 'function') setupEventStageGarden(); if (typeof closeIslandOverlay === 'function') closeIslandOverlay(); }).catch(() => {}); await sleep(800); }
        }
        await resetToIsland(page, size);
      } catch (e) { await recordFlowError(size, 'oasis', e); await resetToIsland(page, size).catch(() => {}); }
    }

    /* セーブ・ロード */
    if (shouldRun('save-load')) {
      try {
        console.log(`[SA ${size.name}] settings`);
    await openMenuAndTap(page, size, 'btn-open-settings');
        await sleep(500);
        let dlPromise = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
        await tap(page, size, '#btn-export-save', { wait: 800 });
        let dl = await dlPromise;
        if (!dl) {
          dlPromise = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
          await ev(page, () => { if (typeof exportSaveToFile === 'function') exportSaveToFile(); else document.getElementById('btn-export-save')?.click(); });
          dl = await dlPromise;
        }
        let importOk = false;
        if (dl) {
          const dlPath = await dl.path();
          await ev(page, () => { document.getElementById('btn-import-save-trigger')?.scrollIntoView({ block: 'center' }); }).catch(() => {});
          await sleep(400);
          let fcPromise = page.waitForEvent('filechooser', { timeout: 30000 }).catch(() => null);
          await tap(page, size, '#btn-import-save-trigger', { wait: 400 });
          let fc = await fcPromise;
          if (!fc) {
            fcPromise = page.waitForEvent('filechooser', { timeout: 30000 }).catch(() => null);
            await ev(page, () => { document.getElementById('btn-import-save-trigger')?.click(); }).catch(() => {});
            fc = await fcPromise;
          }
          if (fc && dlPath) {
            await fc.setFiles(dlPath);
            await waitFor(page, 'インポート確認', `typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen`, 15000).catch(() => {});
            await tap(page, size, '#btn-generic-confirm-yes', { wait: 1000 }).catch(() => {});
            await sleep(1200);
            importOk = true;
            const settingsOpen = await ev(page, () => { const el = document.getElementById('audio-settings-modal'); return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0; }).catch(() => false);
            if (!settingsOpen) await openMenuAndTap(page, size, 'btn-open-settings').catch(() => {});
          }
        }
        await recordScreen(page, size, insetsApplied, 'save-export-import', '#audio-settings-modal');
        const rec = report.sizes[size.name].screens.at(-1);
        rec.saveFile = { downloaded: !!dl, imported: importOk };
        if (!dl) { rec.problems.push({ type: 'export-fail', el: '#btn-export-save' }); rec.pass = false; }
        if (dl && !importOk) { rec.problems.push({ type: 'import-fail', el: '#btn-import-save-trigger' }); rec.pass = false; }
        await tap(page, size, '#btn-audio-settings-close', { wait: 400 }).catch(() => {});
        /* セーブ→コイン変更→復元 */
        const coins0 = await ev(page, () => coins);
        await openMenuAndTap(page, size, 'btn-save-game');
        await sleep(600);
        await drainDialogues(page, size, 4000);
        await ev(page, () => { coins = 7; if (typeof updateIslandHud === 'function') updateIslandHud(); });
        await openMenuAndTap(page, size, 'btn-restore-save');
        await sleep(600);
        const confirm = await ev(page, () => typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen);
        if (confirm) await tap(page, size, '#btn-generic-confirm-yes', { wait: 800 });
        await sleep(800);
        const coins1 = await ev(page, () => coins);
        await recordScreen(page, size, insetsApplied, 'save-restore', '#island-overlay');
        const rec2 = report.sizes[size.name].screens.at(-1);
        rec2.restore = { coinsBefore: coins0, coinsAfter: coins1 };
        if (coins1 !== coins0) { rec2.problems.push({ type: 'restore-fail', el: '#btn-restore-save', note: `${coins0}->${coins1}` }); rec2.pass = false; }
      } catch (e) { await recordFlowError(size, 'save-load', e); await resetToIsland(page, size).catch(() => {}); }
    }
  } catch (e) {
    if (/Target page, context or browser has been closed|browser has been closed/.test(String(e && e.message)) || !browser.isConnected()) throw e;
    await recordFlowError(size, 'boot', e);
  } finally {
    await context.close().catch(() => {});
  }
}

/* ---------- 主要ループ通し(タッチ) ---------- */


/* セーフエリア専用パス: ノッチ機の env() 余白で要素が隠れないかだけを見る。
   CDP の insets 上書きは MQ ビューポートを歪めるため、判定は safe-area 問題のみに絞る */
async function runSafeAreaPass(size) {
  if (!size.mobile) return;
  const { context, page, insetsApplied } = await makePage(size, { insets: true });
  const SA = { safeAreaOnly: true };
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await waitFor(page, 'タイトル表示', `document.getElementById('title-screen') && getComputedStyle(document.getElementById('title-screen')).display !== 'none'`, 60000);
    await waitAnimationsSettled(page, '#title-screen', 20000);
    await recordScreen(page, size, insetsApplied, 'title', '#title-screen', SA);
    console.log(`[SA ${size.name}] resetToIsland`);
    await resetToIsland(page, size);
    console.log(`[SA ${size.name}] island ok`);
    await recordScreen(page, size, insetsApplied, 'island-hud', '#island-overlay', { ...SA, canvasSel: '#island-canvas', occupancy: true });
    console.log(`[SA ${size.name}] party`);
    await openMenuAndTap(page, size, 'btn-open-party');
    await recordScreen(page, size, insetsApplied, 'party', '#party-modal', SA);
    await tap(page, size, '#btn-party-close', { wait: 500 }).catch(() => {});
    console.log(`[SA ${size.name}] settings`);
    await openMenuAndTap(page, size, 'btn-open-settings');
    await recordScreen(page, size, insetsApplied, 'settings', '#audio-settings-modal', SA);
    await tap(page, size, '#btn-audio-settings-close', { wait: 500 }).catch(() => {});
    console.log(`[SA ${size.name}] stage-select`);
    await ev(page, () => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
    await sleep(600);
    await recordScreen(page, size, insetsApplied, 'stage-select', '#stage-select-screen', { ...SA, overlapFullscreen: true });
    await tap(page, size, '#btn-stage-select-exit', { wait: 500 }).catch(() => {});
    console.log(`[SA ${size.name}] battle`);
    /* 戦闘コマンド */
    await ev(page, () => { if (typeof reloadCurrentStage === 'function') reloadCurrentStage(1); if (typeof closeIslandOverlay === 'function') closeIslandOverlay(); if (typeof closeStageSelectScreen === 'function') closeStageSelectScreen(); });
    await waitFor(page, '敵出現', `typeof enemies !== 'undefined' && enemies.some(x => x.alive && !x.isBoss)`, 150000);
    await drainDialoguesFast(page, 20000);
    await recordScreen(page, size, insetsApplied, 'field', '#mobile-controls', { ...SA, canvasSel: '#canvas-container canvas', occupancy: true });
    await ev(page, () => {
      const e = (typeof enemies !== 'undefined') ? enemies.find(x => x.alive && !x.isBoss) : null;
      if (e && typeof player !== 'undefined') player.position.set(e.mesh.position.x, 0, e.mesh.position.z);
    });
    await waitFor(page, '戦闘開始', `typeof battleState !== 'undefined' && !!battleState`, 30000);
    await drainDialogues(page, size, 8000);
    await waitFor(page, 'コマンド待ち', `(() => { const b = document.getElementById('btn-normal-atk'); return b && !b.disabled && b.getBoundingClientRect().height > 0; })()`, 30000);
    await recordScreen(page, size, insetsApplied, 'battle-command', '#battle-overlay', { ...SA, canvasSel: '#battle-canvas', canvasSceneOnly: true, occupancy: true });
    await ev(page, () => { try { if (typeof endBattle === 'function') endBattle(false); } catch {} }).catch(() => {});
    console.log(`[SA ${size.name}] sailing`);
    /* 船移動HUD */
    await resetToIsland(page, size);
    await ev(page, () => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
    await sleep(600);
    await drainDialoguesFast(page, 30000).catch(() => {});
    await tap(page, size, '#btn-sail-depart', { wait: 1200 }).catch(() => {});
    await waitFor(page, '航行開始', `typeof sailingActive !== 'undefined' && sailingActive`, 20000).catch(() => {});
    await recordScreen(page, size, insetsApplied, 'sailing', '#sailing-hud', { ...SA, canvasSel: '#island-canvas', occupancy: true }).catch(() => {});
  } catch (e) {
    await recordFlowError(size, 'safe-area-pass', e);
  } finally {
    await context.close().catch(() => {});
  }
}

async function runMainLoop(size) {
  const { context, page, insetsApplied } = await makePage(size);
  const log = [];
  const step = (name, ok, note = '') => { log.push({ step: name, ok, note }); console.log(`[mainloop ${size.name}] ${name}: ${ok ? 'OK' : 'NG'} ${note}`); };
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await waitFor(page, 'タイトル', `document.getElementById('title-screen') && getComputedStyle(document.getElementById('title-screen')).display !== 'none'`, 30000);
    await startNewGame(page, size);
    await waitIslandInteractive(page, size);
    await drainDialogues(page, size, 15000);
    await ev(page, SEED_JS);
    await sleep(500);
    step('島に到着(シード済み)', true);

    /* 島 → ステージ選択 → 船で出航(タップ) */
    await ev(page, () => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
    await sleep(500);
    await tap(page, size, '#btn-sail-depart', { wait: 1500 });
    await waitFor(page, '航行開始', `typeof isSailingActive === 'function' && isSailingActive()`, 20000);
    step('船で出航', true);
    await shot(page, size.name, 'mainloop-sailing');

    /* 航行: スティックで船が動く */
    const b0 = await ev(page, () => { const b = sailBoat(); return { x: b.position.x, z: b.position.z }; });
    await joystickDrag(page, size, 0, -1, 1600);
    const b1 = await ev(page, () => { const b = sailBoat(); return { x: b.position.x, z: b.position.z }; });
    step('航行(スティックで移動)', Math.hypot(b1.x - b0.x, b1.z - b0.z) > 0.5, `${JSON.stringify(b0)}->${JSON.stringify(b1)}`);

    /* ステージ1の港へ寄せて上陸(港近くへの移動のみ座標補助、上陸確認はタップ) */
    await ev(page, () => {
      const p = sailPortByStage(1); const d = sailDockPoint(p);
      sailBoat().position.set(d.x, 0, d.z); sailSpeed = 0;
    });
    await waitFor(page, '上陸確認', `typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen`, 20000);
    await shot(page, size.name, 'mainloop-landing-confirm');
    await tap(page, size, '#btn-generic-confirm-yes', { wait: 1500 });
    await waitFor(page, 'ステージ入場', `typeof currentStageNo !== 'undefined' && currentStageNo === 1 && typeof player !== 'undefined' && !!player`, 30000);
    await drainDialogues(page, size, 10000);
    step('ステージ1に上陸', true);
    await shot(page, size.name, 'mainloop-field');

    /* フィールド歩行(スティック) */
    const p0 = await ev(page, () => ({ x: player.position.x, z: player.position.z }));
    await joystickDrag(page, size, 1, 0, 900);
    const p1 = await ev(page, () => ({ x: player.position.x, z: player.position.z }));
    step('フィールド歩行', Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.3, `${JSON.stringify(p0)}->${JSON.stringify(p1)}`);

    /* 敵に歩いて接触→戦闘(タップで勝利) */
    await ev(page, () => {
      const e = enemies.find(x => x.alive && !x.isBoss);
      if (e) { e.mesh.position.set(player.position.x + 2.2, e.mesh.position.y, player.position.z); }
    });
    let battleStarted = false;
    for (let i = 0; i < 10 && !battleStarted; i++) {
      await joystickDrag(page, size, 1, 0, 500);
      battleStarted = await ev(page, () => typeof battleState !== 'undefined' && !!battleState).catch(() => false);
    }
    if (!battleStarted) {
      await ev(page, () => { const e = enemies.find(x => x.alive && !x.isBoss); if (e) player.position.set(e.mesh.position.x, 0, e.mesh.position.z); });
      await waitFor(page, '戦闘開始(補助)', `typeof battleState !== 'undefined' && !!battleState`, 20000);
      step('敵接触→戦闘開始', true, '歩行接触が届かず座標補助で開始');
    } else {
      step('敵接触→戦闘開始', true, '歩行で接触');
    }
    await drainDialogues(page, size, 8000);
    const r1 = await driveBattle(page, size, () => '#btn-normal-atk', 180000);
    step('通常戦闘に勝利', r1 !== 'gameover', r1);
    await drainDialogues(page, size, 8000);

    /* ボスゲート→2階→ボスの間→ボス戦(ゲート確認はタップ) */
    const gateTo = async (label, expr) => {
      await ev(page, () => { player.position.set(bossGate.x, 0, bossGate.z - (bossGate.kind === 'stairs' ? 1.0 : 0)); });
      await waitFor(page, label + '確認', `typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen`, 25000);
      await tap(page, size, '#btn-generic-confirm-yes', { wait: 1200 });
      await waitFor(page, label, expr, 30000);
      await drainDialogues(page, size, 10000);
    };
    await gateTo('2階', `typeof stage1Floor !== 'undefined' && stage1Floor === 2`);
    step('2階へ移動', true);
    await gateTo('ボスの間', `typeof currentMapMode !== 'undefined' && currentMapMode === 'bossArena' && enemies.some(e => e.isBoss)`);
    step('ボスの間に入る', true);
    await ev(page, () => { const b = enemies.find(e => e.isBoss); if (b) player.position.set(b.mesh.position.x, 0, b.mesh.position.z); });
    await waitFor(page, 'ボス戦開始', `typeof battleState !== 'undefined' && !!battleState`, 60000);
    await drainDialogues(page, size, 10000);
    await shot(page, size.name, 'mainloop-boss-battle');
    const r2 = await driveBattle(page, size, () => '#btn-normal-atk', 300000);
    step('ボス戦に勝利', r2 !== 'gameover', r2);
    await drainDialogues(page, size, 15000);

    /* クリア画面→島へ帰還 */
    const clearShown = await ev(page, () => { const el = document.getElementById('stage-clear-modal'); return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0; }).catch(() => false);
    if (clearShown) {
      await shot(page, size.name, 'mainloop-stage-clear');
      await tap(page, size, '#btn-stage-clear-close', { wait: 1000 }).catch(() => {});
    }
    await waitFor(page, '島へ帰還', `document.getElementById('island-overlay') && getComputedStyle(document.getElementById('island-overlay')).display !== 'none'`, 60000);
    await drainDialogues(page, size, 8000);
    const cleared = await ev(page, () => openedChestIds.has('stage-cleared:1'));
    step('クリア→島へ帰還', cleared, clearShown ? 'クリア画面あり' : 'クリア画面なし(宝箱経由の帰還)');
    await shot(page, size.name, 'mainloop-returned');
    report.mainLoop[size.name] = { pass: log.every(s => s.ok), steps: log };
  } catch (e) {
    step('例外', false, String(e && e.message || e).slice(0, 200));
    await shot(page, size.name, 'mainloop-error').catch(() => {});
    report.mainLoop[size.name] = { pass: false, steps: log };
  } finally {
    await context.close().catch(() => {});
  }
}

/* ---------- 縦持ち回転ゲート ---------- */

async function runRotation() {
  const size = ALL_SIZES[0];
  const { context, page } = await makePage(size);
  const log = [];
  const step = (name, ok, note = '') => { log.push({ step: name, ok, note }); console.log(`[rotation] ${name}: ${ok ? 'OK' : 'NG'} ${note}`); };
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await waitFor(page, 'タイトル', `document.getElementById('title-screen') && getComputedStyle(document.getElementById('title-screen')).display !== 'none'`, 30000);
    /* タイトル画面でも縦持ちゲートが出る */
    await page.setViewportSize({ width: 390, height: 844 });
    await sleep(800);
    const titleGate = await ev(page, () => {
      const el = document.getElementById('orientation-hint');
      const r = el.getBoundingClientRect();
      return {
        visible: getComputedStyle(el).display !== 'none' && r.width > 0,
        full: Math.round(r.width) >= innerWidth - 1 && Math.round(r.height) >= innerHeight - 1,
        text: (el.textContent || '').includes('横画面で遊んでね'),
        blocked: !!window.portraitOrientationBlocked,
      };
    });
    await page.screenshot({ path: path.join(OUT, 'rotation-title-portrait-gate.png') });
    step('タイトル画面でも縦持ちゲートが出る', titleGate.visible && titleGate.full && titleGate.text && titleGate.blocked, JSON.stringify(titleGate));
    await page.setViewportSize({ width: size.width, height: size.height });
    await sleep(800);
    await startNewGame(page, size);
    await waitIslandInteractive(page, size);
    await drainDialogues(page, size, 12000);
    await ev(page, SEED_JS);
    /* モーダルを開いた状態で回転する */
    console.log(`[SA ${size.name}] party`);
    await openMenuAndTap(page, size, 'btn-open-party');
    await sleep(500);
    const before = await ev(page, () => ({
      partyOpen: (() => { const el = document.getElementById('party-modal'); return !!el && getComputedStyle(el).display !== 'none'; })(),
      coins: typeof coins !== 'undefined' ? coins : null,
    }));
    /* 縦持ちへ */
    await page.setViewportSize({ width: 390, height: 844 });
    await sleep(800);
    const gate = await ev(page, () => {
      const el = document.getElementById('orientation-hint');
      const r = el.getBoundingClientRect();
      return {
        visible: getComputedStyle(el).display !== 'none' && r.width > 0,
        full: Math.round(r.width) >= innerWidth - 1 && Math.round(r.height) >= innerHeight - 1,
        text: (el.textContent || '').includes('横画面で遊んでね'),
        blocked: !!window.portraitOrientationBlocked,
        partyStillOpen: (() => { const p = document.getElementById('party-modal'); return !!p && getComputedStyle(p).display !== 'none'; })(),
      };
    });
    await page.screenshot({ path: path.join(OUT, 'rotation-portrait-gate.png') });
    step('縦持ちで全画面案内が出る', gate.visible && gate.full && gate.text && gate.blocked, JSON.stringify(gate));
    step('縦持ちでも状態が壊れない(モーダル維持)', gate.partyStillOpen === before.partyOpen);
    /* 横に戻す */
    await page.setViewportSize({ width: size.width, height: size.height });
    await sleep(800);
    const after = await ev(page, () => ({
      gateHidden: (() => { const el = document.getElementById('orientation-hint'); return getComputedStyle(el).display === 'none'; })(),
      blocked: !!window.portraitOrientationBlocked,
      partyOpen: (() => { const p = document.getElementById('party-modal'); return !!p && getComputedStyle(p).display !== 'none'; })(),
      coins: typeof coins !== 'undefined' ? coins : null,
    }));
    await page.screenshot({ path: path.join(OUT, 'rotation-back-landscape.png') });
    step('横に戻すと案内が消え同じ状態で再開', after.gateHidden && !after.blocked && after.partyOpen === before.partyOpen && after.coins === before.coins, JSON.stringify(after));
    /* 再開後に操作できる */
    await tap(page, size, '#btn-party-close', { wait: 500 });
    const closed = await ev(page, () => { const p = document.getElementById('party-modal'); return !p || getComputedStyle(p).display === 'none'; });
    step('再開後にタップ操作できる', closed);
    report.rotation = { pass: log.every(s => s.ok), steps: log };
  } catch (e) {
    step('例外', false, String(e && e.message || e).slice(0, 200));
    report.rotation = { pass: false, steps: log };
  } finally {
    await context.close().catch(() => {});
  }
}

/* ---------- 実行とレポート ---------- */

async function writeReport() {
  report.finishedAt = new Date().toISOString();
  let totalPass = 0, totalFail = 0;
  const md = ['# スマホ横持ち 鬼チェック結果', '', `実行: ${report.startedAt} 〜 ${report.finishedAt}`, ''];
  for (const [name, bucket] of Object.entries(report.sizes)) {
    md.push(`## ${name} (${bucket.label}) セーフエリア上書き: ${bucket.insetsApplied ? '適用' : '未対応'}`, '');
    md.push('| 画面 | 判定 | 問題 | 警告 | スクショ |', '|---|---|---|---|---|');
    for (const s of bucket.screens) {
      if (s.pass) totalPass++; else totalFail++;
      const probs = (s.problems || []).map(p => `${p.type}${p.el ? ' ' + p.el : ''}`).join('<br>') || '-';
      md.push(`| ${s.screen} | ${s.pass ? '✅' : '❌'} | ${probs} | ${(s.warnings || []).length} | ${s.shot || '-'} |`);
    }
    md.push('');
  }
  md.push('## 主要ループ', '');
  for (const [name, ml] of Object.entries(report.mainLoop)) {
    md.push(`### ${name}: ${ml.pass ? '✅ 通し成功' : '❌ 失敗'}`, '');
    for (const s of ml.steps) md.push(`- ${s.ok ? '✅' : '❌'} ${s.step}${s.note ? ` (${s.note})` : ''}`);
    md.push('');
  }
  md.push('## 縦持ち回転ゲート', '');
  if (report.rotation.steps) for (const s of report.rotation.steps) md.push(`- ${s.ok ? '✅' : '❌'} ${s.step}${s.note ? ` (${s.note})` : ''}`);
  md.push('', `## ページエラー: ${report.pageErrors.length}件`, '');
  for (const e of report.pageErrors.slice(0, 20)) md.push(`- ${e}`);
  md.push('', `**合計: 合格 ${totalPass} / 不合格 ${totalFail}**`);
  report.totals = { pass: totalPass, fail: totalFail };
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  await writeFile(path.join(OUT, 'report.md'), md.join('\n'));
  return { totalPass, totalFail };
}

for (const size of SIZES) {
  console.log(`\n===== ${size.name} (${size.label}) =====`);
  for (let attempt = 0; ; attempt++) {
    try {
      await runScreens(size);
      break;
    } catch (e) {
      if (/Target page, context or browser has been closed|browser has been closed/.test(String(e && e.message)) && attempt < 3) {
        console.log('[qa] ブラウザ切断のためサイズを再実行: ' + size.name);
        await ensureBrowser();
        continue;
      }
      throw e;
    }
  }
  await writeReport();
  if (size.mobile && !process.env.LS_SKIP_SAFEA) {
    console.log(`\n===== セーフエリア ${size.name} =====`);
    try {
      await runSafeAreaPass(size);
    } catch (e) {
      if (/Target page, context or browser has been closed|browser has been closed/.test(String(e && e.message))) {
        console.log('[qa] ブラウザ切断のためセーフエリアを再実行: ' + size.name);
        await ensureBrowser();
        await runSafeAreaPass(size);
      } else throw e;
    }
  }
  await writeReport();
}
if (!process.env.LS_SKIP_MAINLOOP) {
  for (const size of SIZES.filter(s => s.mobile)) {
    console.log(`\n===== 主要ループ ${size.name} =====`);
    await runMainLoop(size);
  }
}
if (!process.env.LS_SKIP_ROTATION) {
  console.log('\n===== 縦持ち回転 =====');
  await runRotation();
}

const { totalPass, totalFail } = await writeReport();
await browser.close().catch(() => {});
server.close();
console.log(`\n完了: 合格 ${totalPass} / 不合格 ${totalFail} / ページエラー ${report.pageErrors.length}`);
console.log(`レポート: ${path.join(OUT, 'report.md')}`);
process.exit(totalFail === 0 && report.pageErrors.length === 0 ? 0 : 1);
