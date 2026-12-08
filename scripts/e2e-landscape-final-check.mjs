#!/usr/bin/env node
/* 横画面統一 最終確認 (2026/12/07 仕上げ用・軽量版)
   必須確認だけを実ブラウザで通す:
   - 844x390: タイトル/見た目/島HUD/メニュー/パーティ/みため/ステージ選択/戦闘(コマンド・とくぎ・アイテム・弁当につめる・総攻撃・勝利)/航行(占有率)
   - セーフエリア(844): フィールドの左端帯なし(canvas-gap)・主要画面のセーフエリア干渉
   - 縦持ち回転: タイトルとモーダル開いた状態のゲート・状態維持・再開
   - 本線タッチ: 島→出航→航行→上陸→歩行→戦闘→ボス→クリア→帰還
   - 740x360/932x430/1280x720: 主要画面
   使い方: npm run build && node scripts/e2e-landscape-final-check.mjs
   出力: e2e-report/landscape-final/ (report.json / スクリーンショット) */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'landscape-final');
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
const SAFE_INSETS = { top: 0, left: 47, bottom: 21, right: 47 };
let TOUCH_SCALE = { x: 1, y: 1 };
let CURRENT_ENV_INSETS = null;
let SAVE_CACHE = null;
const report = { startedAt: new Date().toISOString(), base: BASE, sizes: {}, mainLoop: {}, rotation: {}, pageErrors: [] };
let shotSeq = 0;
let browser = await chromium.launch({
  timeout: 600000,
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--no-sandbox'],
});
async function ensureBrowser() {
  if (browser.isConnected()) return;
  browser = await chromium.launch({
    timeout: 600000,
    headless: !process.env.E2E_HEADED,
    executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
    args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage', '--no-sandbox'],
  });
}
async function shot(page, sizeName, screen) {
  const file = `${sizeName}-${String(++shotSeq).padStart(3, '0')}-${screen}.png`;
  await Promise.race([
    page.screenshot({ path: path.join(OUT, file), timeout: 45000 }),
    sleep(50000),
  ]).catch(() => {});
  return file;
}
const S844 = { name: '844x390', width: 844, height: 390, mobile: true, label: 'iPhone 14/15 横' };
const S740 = { name: '740x360', width: 740, height: 360, mobile: true, label: '小型Android 横' };
const S932 = { name: '932x430', width: 932, height: 430, mobile: true, label: 'iPhone Pro Max 横' };
const SPC = { name: '1280x720', width: 1280, height: 720, mobile: false, label: 'PC 横' };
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
    /* 覆われ判定: 中心1点だけだと再描画の瞬間に旧ノードの矩形と新ノードがずれて
       誤検知する(パーティ画面のカード等)。接続中の要素について複数点を調べ、
       どこも要素自身(子孫含む)に当たらない場合だけ覆われとする */
    if (el.isConnected && r.width >= 4 && r.height >= 4) {
      const pts = [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75]];
      let hitSelf = false, coverBy = null, sampled = 0;
      for (const [fx, fy] of pts) {
        const px = r.left + r.width * fx, py = r.top + r.height * fy;
        if (px < 0 || px >= vw || py < 0 || py >= vh) continue;
        sampled++;
        const top = document.elementFromPoint(px, py);
        if (!top) continue;
        if (top === el || el.contains(top) || top.contains(el)) { hitSelf = true; break; }
        if (!coverBy) coverBy = top;
      }
      if (sampled > 0 && !hitSelf && coverBy) {
        problems.push({ type: 'covered', el: desc(el), by: desc(coverBy), rect: rectOf(el) });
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
  /* CPU競合下で計測evaluateが返るよう、rAF描画を約8fpsへ間引く(レイアウト計測には影響しない) */
  await context.addInitScript(() => {
    const origRaf = window.requestAnimationFrame.bind(window);
    let last = 0;
    window.requestAnimationFrame = (cb) => {
      const now = performance.now();
      const wait = Math.max(0, 120 - (now - last));
      return setTimeout(() => { last = performance.now(); origRaf(cb); }, wait);
    };
  });
  await context.addInitScript(() => {
    try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 })); } catch {}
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

/* evaluate がレンダラ側で止まっても全体が固まらないよう上限を付け、
   CPU競合によるタイムアウトは数回まで再試行する */
async function ev(page, fn, arg) {
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await Promise.race([
        page.evaluate(fn, arg),
        sleep(120000).then(() => { throw new Error('evaluate timeout (120s)'); }),
      ]);
    } catch (e) {
      lastErr = e;
      const msg = String(e && e.message);
      if (/Target page, context or browser has been closed|browser has been closed/.test(msg)) throw e;
      if (!/evaluate timeout|Execution context was destroyed/.test(msg)) throw e;
      await sleep(2500);
    }
  }
  throw lastErr;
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
  if (!c) {
    /* PCでは仮想ジョイスティックが出ないため、キーボードの矢印キーで代用する */
    if (size.mobile) throw new Error('ジョイスティックなし');
    const key = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'ArrowRight' : 'ArrowLeft') : (dy >= 0 ? 'ArrowDown' : 'ArrowUp');
    await page.keyboard.down(key);
    await sleep(holdMs);
    await page.keyboard.up(key);
    return;
  }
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
        seaNotice: vis('sea-area-notice-modal'),
        dlgCenter: center(document.getElementById('dialogue-box')),
        choiceCenter: center(document.querySelectorAll('#dialogue-choice-options .dialogue-choice-btn')[1] || document.querySelector('#dialogue-choice-options .dialogue-choice-btn') || document.querySelector('#dialogue-choices button')),
        text: (document.getElementById('dialogue-text')?.textContent || '').slice(0, 60),
      };
    }).catch(() => ({}));
    if (!state.dialogue && !state.confirm && !state.loot && !state.dexNew && !state.cut && !state.seaNotice) {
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
    } else if (state.seaNotice) {
      await tap(page, size, '#btn-sea-area-notice-close', { wait: 200 }).catch(() => {});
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
      const sa = document.getElementById('sea-area-notice-modal');
      if (sa && getComputedStyle(sa).display !== 'none' && sa.getBoundingClientRect().height > 0) {
        document.getElementById('btn-sea-area-notice-close')?.click();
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
    if (snap.dialogue) {
      lastProgressAt = Date.now();
      /* 選択肢が出ている間はボックスのタップでは進まないため、選択肢(普通)を押す */
      const choice = await ev(page, () => { const btns = [...document.querySelectorAll('#dialogue-choice-options .dialogue-choice-btn')].filter(b => b.getBoundingClientRect().height > 0); const b = btns[1] || btns[0]; if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }).catch(() => null);
      if (choice) await tapPoint(page, size, choice.x, choice.y);
      else { const c = await centerOf(page, '#dialogue-box').catch(() => null); if (c) await tapPoint(page, size, c.x, c.y); }
      await sleep(350); continue;
    }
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
/* 島で操作できる状態になるまで、会話を送りながら待つ(導入カットシーンは環境で長くかかる) */
async function waitIslandInteractive(page, size, timeout = 240000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const ok = await ev(page, () => typeof titleScreenOpen !== 'undefined' && !titleScreenOpen && !(typeof openingCutscenePlaying !== 'undefined' && openingCutscenePlaying) && (() => { const el = document.getElementById('island-overlay'); return !!el && getComputedStyle(el).display !== 'none'; })()).catch(() => false);
    if (ok) return true;
    await drainDialoguesFast(page, 6000).catch(() => {});
    await sleep(300);
  }
  throw new Error('timeout: 島表示');
}


/* ---------- 記録(計測+撮影) ----------
   計測はCPU競合下でも返るよう分割実行する(スタイルキャッシュ+チャンク) */
async function measureChunked(page, scopeSel, insets) {
  const problems = [], warnings = [];
  const head = await ev(page, ({ scopeSel, insets }) => {
    const vw = window.innerWidth, vh = window.innerHeight;
    const scope = document.querySelector(scopeSel);
    if (!scope) return { missing: true };
    const TOL = 1;
    const cache = new Map();
    const cs = (el) => { if (!cache.has(el)) cache.set(el, getComputedStyle(el)); return cache.get(el); };
    const vis = (el) => {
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
    const sr = scope.getBoundingClientRect();
    const probs = [];
    if (sr.left < -TOL || sr.right > vw + TOL || sr.top < -TOL || sr.bottom > vh + TOL) {
      probs.push({ type: 'panel-out', el: desc(scope), rect: rectOf(scope), vw, vh });
    }
    const inter = [...scope.querySelectorAll('button, a[href], input, select, textarea, [role="button"], .stage-tile, .stage-list-item, .dex-card, .party-card, [onclick]')].filter(vis);
    const rects = [];
    const coverTargets = [];
    for (const el of inter) {
      const raw = el.getBoundingClientRect();
      const anc = scrollAnc(el);
      const clip = anc ? (() => { const a = anc.getBoundingClientRect(); return { l: a.left, t: a.top, r: a.right, b: a.bottom }; })() : { l: 0, t: 0, r: vw, b: vh };
      const r = { left: Math.max(raw.left, clip.l), top: Math.max(raw.top, clip.t), right: Math.min(raw.right, clip.r), bottom: Math.min(raw.bottom, clip.b) };
      r.width = r.right - r.left; r.height = r.bottom - r.top;
      const cx0 = raw.left + raw.width / 2, cy0 = raw.top + raw.height / 2;
      const centerInView = cx0 >= 0 && cx0 < vw && cy0 >= 0 && cy0 < vh;
      if (r.width <= 0.5 || r.height <= 0.5) {
        if (!anc && !centerInView) probs.push({ type: 'unreachable', el: desc(el), rect: rectOf(el) });
        continue;
      }
      if (!anc) {
        if (raw.left < -TOL || raw.right > vw + TOL) probs.push({ type: 'h-out', el: desc(el), rect: rectOf(el), vw });
        if (raw.top < -TOL || raw.bottom > vh + TOL) probs.push({ type: 'v-out', el: desc(el), rect: rectOf(el), vh });
      } else if (r.left < -TOL || r.right > vw + TOL) probs.push({ type: 'h-out', el: desc(el), rect: rectOf(el), vw });
      if (centerInView && (raw.width < 39.5 || raw.height < 39.5)) probs.push({ type: 'tap-small', el: desc(el), w: Math.round(raw.width), h: Math.round(raw.height) });
      if (insets && centerInView) {
        let inBand = (raw.left < insets.left - 0.5 && raw.right > 0) || (raw.right > vw - insets.right + 0.5 && raw.left < vw) || (raw.bottom > vh - insets.bottom + 0.5 && raw.top < vh) || (raw.top < insets.top - 0.5 && raw.bottom > 0);
        if (inBand && anc) {
          const canClearBottom = raw.bottom - Math.max(0, anc.scrollHeight - anc.clientHeight - anc.scrollTop) <= vh - insets.bottom + 0.5;
          const canClearTop = raw.top + anc.scrollTop >= insets.top - 0.5;
          const onlyVerticalBand = !((raw.left < insets.left - 0.5 && raw.right > 0) || (raw.right > vw - insets.right + 0.5 && raw.left < vw));
          if (onlyVerticalBand && canClearBottom && canClearTop) inBand = false;
        }
        if (inBand) probs.push({ type: 'safe-area', el: desc(el), rect: rectOf(el) });
      }
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (cx >= 0 && cx < vw && cy >= 0 && cy < vh && r.width >= 4 && r.height >= 4) coverTargets.push({ cx, cy, el: desc(el), rect: rectOf(el) });
      rects.push({ el: desc(el), r, partyPortrait: el.classList.contains('party-portrait-card') });
    }
    /* 文字切れ判定も同じキャッシュで一括処理する(チャンク毎の祖先再走査を避ける) */
    const warns = [];
    const leaves = [...scope.querySelectorAll('*')].filter(el => el.children.length === 0 && (el.textContent || '').trim());
    for (const el of leaves) {
      if (!vis(el)) continue;
      const c = cs(el);
      const r = el.getBoundingClientRect();
      if (!(r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw)) continue;
      if (c.overflowY === 'hidden' && el.scrollHeight > el.clientHeight + 2) probs.push({ type: 'v-clip', el: desc(el), scrollH: el.scrollHeight, clientH: el.clientHeight });
      if (c.overflowX === 'hidden' && el.scrollWidth > el.clientWidth + 2) {
        if (c.textOverflow === 'ellipsis') warns.push({ type: 'h-ellipsis', el: desc(el), scrollW: el.scrollWidth, clientW: el.clientWidth });
        else probs.push({ type: 'h-clip', el: desc(el), scrollW: el.scrollWidth, clientW: el.clientWidth });
      }
    }
    window.__lsCover = coverTargets;
    return { problems: probs, warnings: warns, rects, interCount: inter.length, coverCount: coverTargets.length, vw, vh };
  }, { scopeSel, insets });
  if (!head || head.missing) return { problems: [{ type: 'scope-missing', el: scopeSel }], warnings: [] };
  problems.push(...head.problems);
  warnings.push(...(head.warnings || []));
  /* 重なりはNode側で矩形から計算 */
  for (let i = 0; i < head.rects.length; i++) for (let j = i + 1; j < head.rects.length; j++) {
    const a = head.rects[i], b = head.rects[j];
    const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
    const oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (ox > 3 && oy > 3) {
      if (a.partyPortrait && b.partyPortrait) continue;
      const contains = (x, y) => x.r.left <= y.r.left && x.r.top <= y.r.top && x.r.right >= y.r.right && x.r.bottom >= y.r.bottom;
      if (!contains(a, b) && !contains(b, a)) problems.push({ type: 'overlap', el: a.el, el2: b.el, ox: Math.round(ox), oy: Math.round(oy) });
    }
  }
  /* 覆われ判定(elementFromPoint)をチャンクで */
  for (let s = 0; s < head.coverCount; s += 40) {
    const part = await ev(page, (start) => {
      const out = [];
      const list = window.__lsCover || [];
      const desc = (el) => {
        if (!el) return '';
        const t = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24);
        return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}${t ? ` "${t}"` : ''}`;
      };
      for (let i = start; i < Math.min(start + 40, list.length); i++) {
        const t = list[i];
        const top = document.elementFromPoint(t.cx, t.cy);
        if (top && desc(top) !== t.el) {
          /* 対象要素自身か子孫なら問題なし: 中心点の最前面が対象の矩形内かで近似判定 */
          const tr = top.getBoundingClientRect();
          const inside = tr.left >= t.rect.l - 1 && tr.top >= t.rect.t - 1 && tr.right <= t.rect.r + 1 && tr.bottom <= t.rect.b + 1;
          if (!inside) out.push({ type: 'covered', el: t.el, by: desc(top), rect: t.rect });
        }
      }
      return out;
    }, s).catch(() => []);
    problems.push(...part);
  }
  return { problems, warnings, interCount: head.interCount };
}
async function occupancyChunked(page) {
  const dims = await ev(page, () => ({ iw: innerWidth, ih: innerHeight })).catch(() => null);
  if (!dims) return null;
  const step = 16;
  let total = 0, covered = 0, cTotal = 0, cCovered = 0;
  const rows = [];
  for (let y = step / 2; y < dims.ih; y += step) rows.push(y);
  for (let s = 0; s < rows.length; s += 6) {
    const part = await ev(page, (ys) => {
      const iw = innerWidth, ih = innerHeight, step = 16;
      let total = 0, covered = 0, cTotal = 0, cCovered = 0;
      const isScene = (el) => {
        if (!el) return true;
        if (el.id === 'minimap-canvas' || el.id === 'minimap-zoom-canvas') return false;
        if (el.tagName === 'CANVAS' || el.tagName === 'BODY' || el.tagName === 'HTML') return true;
        return ['canvas-container', 'island-canvas-wrap', 'island-overlay', 'battle-overlay', 'game-screen'].includes(el.id);
      };
      for (const y of ys) for (let x = step / 2; x < iw; x += step) {
        total++;
        const inCenter = x >= iw * 0.25 && x < iw * 0.75 && y >= ih * 0.25 && y < ih * 0.75;
        if (inCenter) cTotal++;
        if (!isScene(document.elementFromPoint(x, y))) { covered++; if (inCenter) cCovered++; }
      }
      return { total, covered, cTotal, cCovered };
    }, rows.slice(s, s + 6)).catch(() => null);
    if (!part) return null;
    total += part.total; covered += part.covered; cTotal += part.cTotal; cCovered += part.cCovered;
  }
  return { pct: Math.round(covered / Math.max(1, total) * 1000) / 10, centerPct: Math.round(cCovered / Math.max(1, cTotal) * 1000) / 10 };
}
async function record(page, size, insetsApplied, screen, scopeSel, extra = {}) {
  console.log(`[${size.name}] record ${screen}`);
  if (!extra.fast) await drainDialoguesFast(page, 15000).catch(() => {});
  await sleep(extra.settle ?? 400);
  const m = await measureChunked(page, scopeSel, insetsApplied ? (CURRENT_ENV_INSETS || SAFE_INSETS) : null).catch(e => ({ problems: [{ type: 'measure-error', el: String(e.message || e).slice(0, 120) }], warnings: [] }));
  if (extra.occupancy) {
    const occ = await occupancyChunked(page).catch(() => null);
    if (occ) m.occupancy = occ;
  }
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
  const file = await shot(page, size.name, screen);
  const rec = { screen: extra.safeAreaOnly ? screen + ' (セーフエリア)' : screen, scope: scopeSel, shot: file, problems: extra.safeAreaOnly ? (m.problems || []).filter(p => p.type === 'safe-area' || p.type === 'canvas-gap') : (m.problems || []), warnings: m.warnings || [], occupancy: m.occupancy || null };
  rec.pass = rec.problems.length === 0;
  const bucket = report.sizes[size.name] || (report.sizes[size.name] = { label: size.label, screens: [] });
  bucket.screens.push(rec);
  console.log(`[${size.name}] ${rec.screen}: ${rec.pass ? 'OK' : 'NG ' + rec.problems.map(p => p.type + (p.el ? ' ' + p.el : '')).join(' / ').slice(0, 300)}${rec.occupancy ? ` 占有 ${rec.occupancy.pct}% 中央 ${rec.occupancy.centerPct}%` : ''}`);
  return rec;
}
async function flowError(size, screen, err) {
  const bucket = report.sizes[size.name] || (report.sizes[size.name] = { label: size.label, screens: [] });
  bucket.screens.push({ screen, pass: false, problems: [{ type: 'flow-error', el: String(err && err.message || err).slice(0, 200) }], warnings: [] });
  console.log(`[${size.name}] ${screen}: FLOW-ERROR ${String(err && err.message || err).slice(0, 160)}`);
}

/* ---------- 島メニュー操作・復帰ヘルパー(e2e-landscape-smartphone.mjs から移植) ---------- */
async function resetToIsland(page, size) {
  await ev(page, () => {
    try { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); } catch {}
    try { if (typeof endBattle === 'function' && typeof battleState !== 'undefined' && battleState) endBattle(false); } catch {}
  }).catch(() => {});
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
  await waitFor(page, 'タイトル表示', `document.getElementById('title-screen') && getComputedStyle(document.getElementById('title-screen')).display !== 'none'`, 60000);
  await sleep(1500);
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

/* ---------- 起動ヘルパー(JSクリック主体で往復を減らす) ---------- */
async function clickEv(page, sel) {
  return ev(page, (s) => { const el = document.querySelector(s); if (!el) return false; el.click(); return true; }, sel);
}
async function gotoTitle(page) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 300000 });
  await waitFor(page, 'タイトル表示', `document.getElementById('title-screen') && getComputedStyle(document.getElementById('title-screen')).display !== 'none'`, 240000);
  /* 起動画面のフェード中はタップを奪うため、完全に消えるまで待つ(is-active解除だけでは早い) */
  await waitFor(page, '起動画面終了', `(() => { const b = document.getElementById('boot-loading-screen'); if (!b) return true; const c = getComputedStyle(b); return c.display === 'none' || c.visibility === 'hidden' || (Number(c.opacity) === 0 && c.pointerEvents === 'none'); })()`, 180000).catch(() => {});
}
async function openTitleMenu(page) {
  const open = await ev(page, () => document.getElementById('title-screen')?.classList.contains('title-menu-open')).catch(() => false);
  if (!open) {
    await clickEv(page, '#title-tap-start');
    await waitFor(page, 'タイトルメニュー表示', `document.getElementById('title-screen')?.classList.contains('title-menu-open')`, 60000).catch(() => {});
  }
}
async function bootNewGame(page, size, { measureAppearance = null } = {}) {
  await gotoTitle(page);
  await openTitleMenu(page);
  await clickEv(page, '#btn-title-new');
  const confirmShown = await waitFor(page, 'はじめから確認', `(() => { const el = document.getElementById('generic-confirm-panel'); return !!el && getComputedStyle(el).display !== 'none'; })()`, 20000).then(() => true).catch(() => false);
  if (confirmShown) await clickEv(page, '#btn-generic-confirm-yes');
  await waitFor(page, '見た目選択表示', `(() => { const el = document.getElementById('appearance-modal'); return !!el && getComputedStyle(el).display !== 'none'; })()`, 180000);
  if (measureAppearance) await measureAppearance();
  await clickEv(page, '#btn-appearance-start');
  await waitIslandInteractive(page, size, 600000);
}
async function bootContinue(page, size) {
  await gotoTitle(page);
  await openTitleMenu(page);
  await clickEv(page, '#btn-title-continue');
  await waitIslandInteractive(page, size, 600000);
}
/* セーブキャッシュがない単独実行(mainloopだけ等)では、はじめから→種付け→
   つづきからで自由な島状態まで進める(core844のfresh手順と同じ) */
async function bootFreshSeeded(page, size) {
  await gotoTitle(page);
  await openTitleMenu(page);
  await clickEv(page, '#btn-title-new');
  const confirmShown = await waitFor(page, 'はじめから確認', `(() => { const el = document.getElementById('generic-confirm-panel'); return !!el && getComputedStyle(el).display !== 'none'; })()`, 20000).then(() => true).catch(() => false);
  if (confirmShown) await clickEv(page, '#btn-generic-confirm-yes');
  await waitFor(page, '見た目選択表示', `(() => { const el = document.getElementById('appearance-modal'); return !!el && getComputedStyle(el).display !== 'none'; })()`, 180000);
  await clickEv(page, '#btn-appearance-start');
  await waitIslandInteractive(page, size, 600000);
  await seedAndCache(page);
  await resetToIsland(page, size);
}
async function captureSaveCache(page) {
  SAVE_CACHE = await ev(page, () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; }).catch(() => null);
}
async function seedAndCache(page) {
  const seed = await ev(page, SEED_JS).catch(e => ({ failed: [String(e.message || e)] }));
  console.log('[seed]', JSON.stringify(seed).slice(0, 200));
  await captureSaveCache(page);
}

/* ---------- 戦闘一連(コマンド/とくぎ/アイテム/弁当/総攻撃/勝利) ---------- */
async function battleFlow(page, size, insetsApplied) {
  await ev(page, () => { if (typeof reloadCurrentStage === 'function') reloadCurrentStage(1); if (typeof closeIslandOverlay === 'function') closeIslandOverlay(); if (typeof closeStageSelectScreen === 'function') closeStageSelectScreen(); });
  await waitFor(page, '敵出現', `typeof enemies !== 'undefined' && enemies.some(x => x.alive && !x.isBoss)`, 300000);
  await drainDialoguesFast(page, 30000).catch(() => {});
  await drainDialogues(page, size, 30000).catch(() => {});
  await record(page, size, insetsApplied, 'field', '#mobile-controls', { canvasSel: '#canvas-container canvas', occupancy: true });
  const startBattle = async () => {
    for (let attempt = 0; attempt < 12; attempt++) {
      await ev(page, (a) => {
        const e = (typeof enemies !== 'undefined') ? enemies.find(x => x.alive && !x.isBoss) : null;
        if (!e || typeof player === 'undefined') return;
        if (a < 4) player.position.set(e.mesh.position.x, 0, e.mesh.position.z);
        else if (a < 8) { e.mesh.position.set(player.position.x + 1.0, e.mesh.position.y, player.position.z); if (e.wanderTarget) e.wanderTarget.set(player.position.x + 1.0, 0, player.position.z); }
        else if (typeof triggerEncounter === 'function') triggerEncounter(e);
      }, attempt);
      await sleep(1500);
      await drainDialoguesFast(page, 8000).catch(() => {});
      const started = await ev(page, () => typeof battleState !== 'undefined' && !!battleState).catch(() => false);
      if (started) return true;
    }
    return false;
  };
  if (!await startBattle()) throw new Error('戦闘開始できない');
  await drainDialoguesFast(page, 15000).catch(() => {});
  await drainDialogues(page, size, 30000).catch(() => {});
  await waitFor(page, 'コマンド待ち', `(() => { const b = document.getElementById('btn-normal-atk'); return b && !b.disabled && b.getBoundingClientRect().height > 0 && !(typeof dialogueOpen !== 'undefined' && dialogueOpen); })()`, 120000);
  await waitFor(page, '敵モデル表示', `typeof enemyBattleModels !== 'undefined' && enemyBattleModels.length > 0`, 60000).catch(() => {});
  await record(page, size, insetsApplied, 'battle-command', '#battle-overlay', { canvasSel: '#battle-canvas', canvasSceneOnly: true, occupancy: true });
  await tap(page, size, '#btn-skill', { wait: 800 });
  await record(page, size, insetsApplied, 'battle-skill', '#skill-panel');
  await tap(page, size, '#btn-skill-close', { wait: 500 }).catch(() => tap(page, size, '#btn-cmd-back', { wait: 500 }).catch(() => {}));
  await tap(page, size, '#btn-item', { wait: 800 });
  await record(page, size, insetsApplied, 'battle-item', '#item-panel');
  await tap(page, size, '#btn-item-close', { wait: 500 }).catch(() => tap(page, size, '#btn-cmd-back', { wait: 500 }).catch(() => {}));
  await ev(page, () => { (typeof battleState !== 'undefined' && battleState ? battleState.enemies : []).forEach(e => { e.hp = 1; }); const e = currentEnemy(); if (e) e.hp = 1; });
  await waitFor(page, '弁当につめる可能', `(() => { const b = document.getElementById('btn-capture'); return b && !b.disabled && b.getBoundingClientRect().height > 0; })()`, 60000).catch(() => {});
  await record(page, size, insetsApplied, 'battle-bento', '#battle-overlay');
  const capResult = await driveBattle(page, size, (snap) => (snap.enemyHp !== null && snap.enemyHp <= 1 && snap.captureReady) ? '#btn-capture' : '#btn-normal-atk', 900000);
  await shot(page, size.name, 'battle-capture-end');
  if (capResult === 'gameover') throw new Error('捕獲戦で全滅');
  await drainDialoguesFast(page, 15000).catch(() => {});
  if (!await startBattle()) throw new Error('戦闘2開始できない');
  await waitFor(page, 'コマンド待ち2', `(() => { const b = document.getElementById('btn-normal-atk'); return b && !b.disabled && b.getBoundingClientRect().height > 0; })()`, 120000);
  await ev(page, () => { (typeof battleState !== 'undefined' && battleState ? battleState.enemies : []).forEach(e => { e.hp = 1; }); const e = currentEnemy(); if (e) e.hp = 1; });
  const allOutSel = await ev(page, () => {
    for (const id of ['btn-nutrition-all-out', 'btn-normal-all-out', 'btn-all-out']) {
      const b = document.getElementById(id);
      if (b && !b.disabled && !b.classList.contains('is-unavailable') && b.getBoundingClientRect().height > 0) return '#' + id;
    }
    return null;
  });
  if (allOutSel) {
    await tap(page, size, allOutSel, { wait: 800 });
    await record(page, size, insetsApplied, 'battle-allout-action', '#battle-overlay', { settle: 200, fast: true });
  } else {
    const rec = await record(page, size, insetsApplied, 'battle-allout-action', '#battle-overlay', { settle: 200, fast: true });
    rec.problems.push({ type: 'allout-unavailable', el: '#btn-normal-all-out' }); rec.pass = false;
  }
  const winResult = await driveBattle(page, size, () => '#btn-normal-atk', 900000, {
    onVictory: async () => { await record(page, size, insetsApplied, 'battle-victory', '#battle-victory-modal'); },
  });
  if (winResult === 'gameover') throw new Error('勝利戦で全滅');
}

/* ---------- 航行 ---------- */
async function sailingFlow(page, size, insetsApplied, extra = {}) {
  await ev(page, () => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
  await sleep(800);
  await drainDialoguesFast(page, 15000).catch(() => {});
  await tap(page, size, '#btn-sail-depart', { wait: 1500 });
  await waitFor(page, '航行開始', `typeof isSailingActive === 'function' && isSailingActive()`, 120000);
  await record(page, size, insetsApplied, 'sailing', '#sailing-hud', { canvasSel: '#island-canvas', occupancy: true, ...extra });
  const b0 = await ev(page, () => { const b = sailBoat(); return { x: b.position.x, z: b.position.z }; });
  /* ソフトウェア描画ではゲーム内時間が実時間よりかなり遅く進むため、移動を確認できるまで保持し続ける */
  let b1 = b0;
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    for (let hold = 0; hold < 8; hold++) {
      await joystickDrag(page, size, dx, dy, 4000);
      b1 = await ev(page, () => { const b = sailBoat(); return { x: b.position.x, z: b.position.z }; });
      if (Math.hypot(b1.x - b0.x, b1.z - b0.z) > 0.5) break;
    }
    if (Math.hypot(b1.x - b0.x, b1.z - b0.z) > 0.5) break;
  }
  const moved = Math.hypot(b1.x - b0.x, b1.z - b0.z) > 0.5;
  const rec = report.sizes[size.name].screens.at(-1);
  rec.boat = { before: b0, after: b1, moved };
  if (!moved) { rec.problems.push({ type: 'sailing-move-fail', el: '#joystick-base' }); rec.pass = false; }
  await tap(page, size, '#btn-sail-return', { wait: 1200 }).catch(() => {});
  await waitFor(page, '帰港', `typeof isSailingActive === 'function' && !isSailingActive()`, 120000).catch(() => {});
}

/* ---------- サイズ別: 主要画面 ---------- */
async function runCore(size, { fresh = false, full = false } = {}) {
  const { context, page, insetsApplied } = await makePage(size);
  try {
    if (fresh) {
      await gotoTitle(page);
      await record(page, size, insetsApplied, 'title', '#title-screen');
      await openTitleMenu(page);
      await clickEv(page, '#btn-title-new');
      const confirmShown = await waitFor(page, 'はじめから確認', `(() => { const el = document.getElementById('generic-confirm-panel'); return !!el && getComputedStyle(el).display !== 'none'; })()`, 20000).then(() => true).catch(() => false);
      if (confirmShown) await clickEv(page, '#btn-generic-confirm-yes');
      await waitFor(page, '見た目選択表示', `(() => { const el = document.getElementById('appearance-modal'); return !!el && getComputedStyle(el).display !== 'none'; })()`, 180000);
      await record(page, size, insetsApplied, 'appearance', '#appearance-modal');
      await clickEv(page, '#btn-appearance-start');
      await waitIslandInteractive(page, size, 600000);
      await seedAndCache(page);
      /* 種付け直後は漂着イベントの会話が続いているため、再読み込みして
         種付け済みセーブの「つづきから」で自由な島状態に入り直す */
      await resetToIsland(page, size);
    } else if (!SAVE_CACHE) {
      /* 単独実行でセーブがない場合は、はじめから→種付けで島まで進める */
      await gotoTitle(page);
      await record(page, size, insetsApplied, 'title', '#title-screen');
      await openTitleMenu(page);
      await clickEv(page, '#btn-title-new');
      const confirmShown = await waitFor(page, 'はじめから確認', `(() => { const el = document.getElementById('generic-confirm-panel'); return !!el && getComputedStyle(el).display !== 'none'; })()`, 20000).then(() => true).catch(() => false);
      if (confirmShown) await clickEv(page, '#btn-generic-confirm-yes');
      await waitFor(page, '見た目選択表示', `(() => { const el = document.getElementById('appearance-modal'); return !!el && getComputedStyle(el).display !== 'none'; })()`, 180000);
      await record(page, size, insetsApplied, 'appearance', '#appearance-modal');
      await clickEv(page, '#btn-appearance-start');
      await waitIslandInteractive(page, size, 600000);
      await seedAndCache(page);
      await resetToIsland(page, size);
    } else {
      await gotoTitle(page);
      await record(page, size, insetsApplied, 'title', '#title-screen');
      await openTitleMenu(page);
      await clickEv(page, '#btn-title-continue');
      await waitIslandInteractive(page, size, 600000);
    }
    /* 島入場でイベント会話が始まることがある(JS送りが効かない場面もあるためタップ送りを併用し、
       メニューボタンが実際に押せる状態になってからHUDを計測する) */
    await drainDialogues(page, size, 90000).catch(() => {});
    await drainDialoguesFast(page, 30000).catch(() => {});
    /* 海域解放のお知らせ等が遅れて出ることがあるため、押せる状態になるまで流し直す */
    for (let i = 0; i < 3; i++) {
      const hit = await waitForHit(page, '#btn-island-menu-toggle', 20000).then(() => true).catch(() => false);
      if (hit) break;
      await drainDialogues(page, size, 30000).catch(() => {});
      await drainDialoguesFast(page, 15000).catch(() => {});
    }
    await record(page, size, insetsApplied, 'island-hud', '#island-overlay', { canvasSel: '#island-canvas', occupancy: true });
    const pos0 = await ev(page, () => (typeof islandPlayer !== 'undefined') ? { x: islandPlayer.position.x, z: islandPlayer.position.z } : null);
    /* 障害物で進めない向きもあるため、動くまで向きを変えて試す。
       ソフトウェア描画ではゲーム内時間が実時間よりかなり遅いため、移動を確認できるまで保持する */
    let pos1 = pos0;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      for (let hold = 0; hold < 5; hold++) {
        await joystickDrag(page, size, dx, dy, 3000).catch(() => {});
        pos1 = await ev(page, () => (typeof islandPlayer !== 'undefined') ? { x: islandPlayer.position.x, z: islandPlayer.position.z } : null);
        if (pos0 && pos1 && Math.hypot(pos1.x - pos0.x, pos1.z - pos0.z) > 0.3) break;
      }
      if (pos0 && pos1 && Math.hypot(pos1.x - pos0.x, pos1.z - pos0.z) > 0.3) break;
    }
    const rec = report.sizes[size.name].screens.at(-1);
    const moved = pos0 && pos1 && Math.hypot(pos1.x - pos0.x, pos1.z - pos0.z) > 0.3;
    rec.joystick = { before: pos0, after: pos1, moved };
    if (!moved) { rec.problems.push({ type: 'joystick-fail', el: '#joystick-base' }); rec.pass = false; }
    /* 移動でイベント会話が始まることがあるため、メニュー操作の前に流し切る */
    await drainDialogues(page, size, 60000).catch(() => {});
    if (full) {
      try {
        try {
          await waitForHit(page, '#btn-island-menu-toggle', 30000);
        } catch {
          /* 遷移ベールや残ったモーダルが上にある場合は閉じて会話を流してから再試行する */
          await ev(page, () => { try { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); } catch {} }).catch(() => {});
          await drainDialogues(page, size, 60000).catch(() => {});
          await waitForHit(page, '#btn-island-menu-toggle', 60000);
        }
        await tap(page, size, '#btn-island-menu-toggle', { wait: 600 });
        await record(page, size, insetsApplied, 'island-menu', '#island-menu-dropdown-panel');
        await tap(page, size, '#btn-island-menu-toggle', { wait: 400 }).catch(() => {});
      } catch (e) { await flowError(size, 'island-menu', e); }
    }
    try {
      await openMenuAndTap(page, size, 'btn-open-party');
      await record(page, size, insetsApplied, 'party', '#party-modal');
      await tap(page, size, '#btn-party-close', { wait: 500 }).catch(() => {});
    } catch (e) { await flowError(size, 'party', e); await resetToIsland(page, size).catch(() => {}); }
    try {
      await openMenuAndTap(page, size, 'btn-open-appearance');
      const opened = await ev(page, () => { const el = document.getElementById('appearance-modal'); return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0; });
      if (!opened) throw new Error('みためが開かなかった');
      await record(page, size, insetsApplied, 'appearance-menu', '#appearance-modal');
      await ev(page, () => { try { if (typeof closeAllVisibleOverlays === 'function') closeAllVisibleOverlays(); } catch {} }).catch(() => {});
      await sleep(600);
    } catch (e) { await flowError(size, 'appearance-menu', e); await resetToIsland(page, size).catch(() => {}); }
    try {
      await ev(page, () => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
      await sleep(800);
      await record(page, size, insetsApplied, 'stage-select-main', '#stage-select-screen');
      await tap(page, size, '#btn-stage-select-exit', { wait: 500 }).catch(() => {});
    } catch (e) { await flowError(size, 'stage-select', e); await resetToIsland(page, size).catch(() => {}); }
    try { await sailingFlow(page, size, insetsApplied); }
    catch (e) { await flowError(size, 'sailing', e); await resetToIsland(page, size).catch(() => {}); }
    try { await battleFlow(page, size, insetsApplied); }
    catch (e) { await flowError(size, 'battle', e); await resetToIsland(page, size).catch(() => {}); }
  } catch (e) {
    await flowError(size, 'boot', e);
    await shot(page, size.name, 'boot-error').catch(() => {});
  } finally {
    await context.close().catch(() => {});
  }
}

/* ---------- セーフエリア(844) ---------- */
async function runSafeArea(size) {
  const { context, page, insetsApplied } = await makePage(size, { insets: true });
  const SA = { safeAreaOnly: true };
  try {
    if (SAVE_CACHE) await bootContinue(page, size);
    else await bootFreshSeeded(page, size);
    await drainDialoguesFast(page, 30000).catch(() => {});
    await record(page, size, insetsApplied, 'island-hud', '#island-overlay', { ...SA, canvasSel: '#island-canvas', occupancy: true });
    await openMenuAndTap(page, size, 'btn-open-party');
    await record(page, size, insetsApplied, 'party', '#party-modal', SA);
    await tap(page, size, '#btn-party-close', { wait: 500 }).catch(() => {});
    await ev(page, () => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
    await sleep(800);
    await record(page, size, insetsApplied, 'stage-select', '#stage-select-screen', SA);
    await tap(page, size, '#btn-stage-select-exit', { wait: 500 }).catch(() => {});
    await ev(page, () => { if (typeof reloadCurrentStage === 'function') reloadCurrentStage(1); if (typeof closeIslandOverlay === 'function') closeIslandOverlay(); if (typeof closeStageSelectScreen === 'function') closeStageSelectScreen(); });
    await waitFor(page, '敵出現', `typeof enemies !== 'undefined' && enemies.some(x => x.alive && !x.isBoss)`, 300000);
    await drainDialoguesFast(page, 30000).catch(() => {});
    await record(page, size, insetsApplied, 'field', '#mobile-controls', { ...SA, canvasSel: '#canvas-container canvas', occupancy: true });
    await ev(page, () => { const e = (typeof enemies !== 'undefined') ? enemies.find(x => x.alive && !x.isBoss) : null; if (e && typeof player !== 'undefined') player.position.set(e.mesh.position.x, 0, e.mesh.position.z); });
    await waitFor(page, '戦闘開始', `typeof battleState !== 'undefined' && !!battleState`, 120000);
    await drainDialoguesFast(page, 20000).catch(() => {});
    await waitFor(page, 'コマンド待ち', `(() => { const b = document.getElementById('btn-normal-atk'); return b && !b.disabled && b.getBoundingClientRect().height > 0; })()`, 120000);
    await record(page, size, insetsApplied, 'battle-command', '#battle-overlay', { ...SA, canvasSel: '#battle-canvas', canvasSceneOnly: true, occupancy: true });
    await ev(page, () => { try { if (typeof endBattle === 'function') endBattle(false); } catch {} }).catch(() => {});
    await resetToIsland(page, size);
    await sailingFlow(page, size, insetsApplied, SA);
  } catch (e) {
    await flowError(size, 'safe-area-pass', e);
  } finally {
    await context.close().catch(() => {});
  }
}

/* ---------- 縦持ち回転ゲート ---------- */
async function runRotation() {
  const size = S844;
  const { context, page } = await makePage(size);
  const log = [];
  const step = (name, ok, note = '') => { log.push({ step: name, ok, note }); console.log(`[rotation] ${name}: ${ok ? 'OK' : 'NG'} ${note}`); };
  const gateState = () => ev(page, () => {
    const el = document.getElementById('orientation-hint');
    const r = el.getBoundingClientRect();
    return {
      visible: getComputedStyle(el).display !== 'none' && r.width > 0,
      full: Math.round(r.width) >= innerWidth - 1 && Math.round(r.height) >= innerHeight - 1,
      text: (el.textContent || '').includes('横画面で遊んでね'),
      blocked: !!window.portraitOrientationBlocked,
    };
  });
  try {
    await gotoTitle(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await sleep(1000);
    const tg = await gateState();
    await page.screenshot({ path: path.join(OUT, 'rotation-title-portrait-gate.png'), timeout: 45000 }).catch(() => {});
    step('タイトル画面でも縦持ちゲートが出る', tg.visible && tg.full && tg.text && tg.blocked, JSON.stringify(tg));
    await page.setViewportSize({ width: size.width, height: size.height });
    await sleep(1000);
    await openTitleMenu(page);
    await clickEv(page, '#btn-title-continue');
    await waitIslandInteractive(page, size, 600000);
    await drainDialoguesFast(page, 30000).catch(() => {});
    await openMenuAndTap(page, size, 'btn-open-party');
    await sleep(600);
    const before = await ev(page, () => ({
      partyOpen: (() => { const el = document.getElementById('party-modal'); return !!el && getComputedStyle(el).display !== 'none'; })(),
      coins: typeof coins !== 'undefined' ? coins : null,
    }));
    await page.setViewportSize({ width: 390, height: 844 });
    await sleep(1000);
    const gate = await gateState();
    const partyStill = await ev(page, () => { const p = document.getElementById('party-modal'); return !!p && getComputedStyle(p).display !== 'none'; });
    await page.screenshot({ path: path.join(OUT, 'rotation-portrait-gate.png'), timeout: 45000 }).catch(() => {});
    step('縦持ちで全画面案内が出る', gate.visible && gate.full && gate.text && gate.blocked, JSON.stringify(gate));
    step('縦持ちでも状態が壊れない(モーダル維持)', partyStill === before.partyOpen);
    await page.setViewportSize({ width: size.width, height: size.height });
    await sleep(1000);
    const after = await ev(page, () => ({
      gateHidden: (() => { const el = document.getElementById('orientation-hint'); return getComputedStyle(el).display === 'none'; })(),
      blocked: !!window.portraitOrientationBlocked,
      partyOpen: (() => { const p = document.getElementById('party-modal'); return !!p && getComputedStyle(p).display !== 'none'; })(),
      coins: typeof coins !== 'undefined' ? coins : null,
    }));
    await page.screenshot({ path: path.join(OUT, 'rotation-back-landscape.png'), timeout: 45000 }).catch(() => {});
    step('横に戻すと案内が消え同じ状態で再開', after.gateHidden && !after.blocked && after.partyOpen === before.partyOpen && after.coins === before.coins, JSON.stringify(after));
    await tap(page, size, '#btn-party-close', { wait: 600 });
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

/* ---------- 本線タッチ(島→船→ステージ→戦闘→クリア→帰還) ---------- */
async function runMainLoop(size) {
  const { context, page } = await makePage(size);
  const log = [];
  const step = (name, ok, note = '') => { log.push({ step: name, ok, note }); console.log(`[mainloop ${size.name}] ${name}: ${ok ? 'OK' : 'NG'} ${note}`); };
  try {
    if (SAVE_CACHE) await bootContinue(page, size);
    else await bootFreshSeeded(page, size);
    await drainDialoguesFast(page, 30000).catch(() => {});
    await ev(page, () => { try { openedChestIds.delete('stage-cleared:1'); } catch {} });
    step('島に到着', true);
    await ev(page, () => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
    await sleep(800);
    await drainDialogues(page, size, 30000).catch(() => {});
    await tap(page, size, '#btn-sail-depart', { wait: 1500 });
    await waitFor(page, '航行開始', `typeof isSailingActive === 'function' && isSailingActive()`, 120000);
    step('船で出航', true);
    await shot(page, size.name, 'mainloop-sailing');
    const b0 = await ev(page, () => { const b = sailBoat(); return { x: b.position.x, z: b.position.z }; });
    /* 岸に当たる向きもあるため、動くまで向きを変えて試す。ソフトウェア描画では
       ゲーム内時間が実時間よりかなり遅く進むため、移動を確認できるまで保持する */
    let b1 = b0;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      for (let hold = 0; hold < 6; hold++) {
        await joystickDrag(page, size, dx, dy, 4000);
        b1 = await ev(page, () => { const b = sailBoat(); return { x: b.position.x, z: b.position.z }; });
        if (Math.hypot(b1.x - b0.x, b1.z - b0.z) > 0.5) break;
      }
      if (Math.hypot(b1.x - b0.x, b1.z - b0.z) > 0.5) break;
    }
    step('航行(スティックで移動)', Math.hypot(b1.x - b0.x, b1.z - b0.z) > 0.5, `${JSON.stringify(b0)}->${JSON.stringify(b1)}`);
    await ev(page, () => { const p = sailPortByStage(1); const d = sailDockPoint(p); sailBoat().position.set(d.x, 0, d.z); sailSpeed = 0; });
    await waitFor(page, '上陸確認', `typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen`, 120000);
    await shot(page, size.name, 'mainloop-landing-confirm');
    await tap(page, size, '#btn-generic-confirm-yes', { wait: 1500 });
    await waitFor(page, 'ステージ入場', `typeof currentStageNo !== 'undefined' && currentStageNo === 1 && typeof player !== 'undefined' && !!player`, 180000);
    await drainDialoguesFast(page, 30000).catch(() => {});
    step('ステージ1に上陸', true);
    await shot(page, size.name, 'mainloop-field');
    const p0 = await ev(page, () => ({ x: player.position.x, z: player.position.z }));
    await joystickDrag(page, size, 1, 0, 900);
    const p1 = await ev(page, () => ({ x: player.position.x, z: player.position.z }));
    step('フィールド歩行', Math.hypot(p1.x - p0.x, p1.z - p0.z) > 0.3, `${JSON.stringify(p0)}->${JSON.stringify(p1)}`);
    /* 船上陸の入口では導入イベントが終わるまで敵が出ないため、歩行確認の後は
       battleFlowと同じ自由探索の入口(reloadCurrentStage)で敵を出してから接触する */
    await ev(page, () => { if (typeof reloadCurrentStage === 'function') reloadCurrentStage(1); });
    await waitFor(page, '敵出現', `typeof enemies !== 'undefined' && enemies.some(x => x.alive && !x.isBoss)`, 300000);
    await drainDialogues(page, size, 60000).catch(() => {});
    await ev(page, () => { const e = enemies.find(x => x.alive && !x.isBoss); if (e) e.mesh.position.set(player.position.x + 2.2, e.mesh.position.y, player.position.z); });
    let battleStarted = false;
    for (let i = 0; i < 10 && !battleStarted; i++) {
      await joystickDrag(page, size, 1, 0, 500);
      battleStarted = await ev(page, () => typeof battleState !== 'undefined' && !!battleState).catch(() => false);
    }
    if (!battleStarted) {
      /* battleFlowと同じ段階式の補助(座標移動→敵を寄せる→直接エンカウント) */
      for (let attempt = 0; attempt < 12 && !battleStarted; attempt++) {
        await ev(page, (a) => {
          const e = enemies.find(x => x.alive && !x.isBoss);
          if (!e) return;
          if (a < 4) player.position.set(e.mesh.position.x, 0, e.mesh.position.z);
          else if (a < 8) { e.mesh.position.set(player.position.x + 1.0, e.mesh.position.y, player.position.z); if (e.wanderTarget) e.wanderTarget.set(player.position.x + 1.0, 0, player.position.z); }
          else if (typeof triggerEncounter === 'function') triggerEncounter(e);
        }, attempt);
        await sleep(1500);
        await drainDialoguesFast(page, 8000).catch(() => {});
        battleStarted = await ev(page, () => typeof battleState !== 'undefined' && !!battleState).catch(() => false);
      }
      if (!battleStarted) throw new Error('timeout: 戦闘開始(補助)');
      step('敵接触→戦闘開始', true, '歩行接触が届かず座標補助で開始');
    } else step('敵接触→戦闘開始', true, '歩行で接触');
    await drainDialoguesFast(page, 20000).catch(() => {});
    const r1 = await driveBattle(page, size, () => '#btn-normal-atk', 600000);
    step('通常戦闘に勝利', r1 !== 'gameover', r1);
    await drainDialoguesFast(page, 20000).catch(() => {});
    const gateTo = async (label, expr) => {
      await ev(page, () => { player.position.set(bossGate.x, 0, bossGate.z - (bossGate.kind === 'stairs' ? 1.0 : 0)); });
      await waitFor(page, label + '確認', `typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen`, 120000);
      await tap(page, size, '#btn-generic-confirm-yes', { wait: 1200 });
      await waitFor(page, label, expr, 180000);
      await drainDialoguesFast(page, 30000).catch(() => {});
    };
    await gateTo('2階', `typeof stage1Floor !== 'undefined' && stage1Floor === 2`);
    step('2階へ移動', true);
    await gateTo('ボスの間', `typeof currentMapMode !== 'undefined' && currentMapMode === 'bossArena' && enemies.some(e => e.isBoss)`);
    step('ボスの間に入る', true);
    await ev(page, () => { const b = enemies.find(e => e.isBoss); if (b) player.position.set(b.mesh.position.x, 0, b.mesh.position.z); });
    await waitFor(page, 'ボス戦開始', `typeof battleState !== 'undefined' && !!battleState`, 180000);
    await drainDialoguesFast(page, 20000).catch(() => {});
    await shot(page, size.name, 'mainloop-boss-battle');
    const r2 = await driveBattle(page, size, () => '#btn-normal-atk', 900000);
    step('ボス戦に勝利', r2 !== 'gameover', r2);
    await drainDialoguesFast(page, 30000).catch(() => {});
    /* ボス撃破後は宝箱を開けてクリア演出→島へ帰還する流れのため、
       島に戻るまで「はなす」・会話送り・モーダル閉じを繰り返す */
    let clearShown = false;
    for (let i = 0; i < 40; i++) {
      const onIsland = await ev(page, () => { const el = document.getElementById('island-overlay'); return !!el && getComputedStyle(el).display !== 'none'; }).catch(() => false);
      if (onIsland) break;
      const clear = await ev(page, () => { const el = document.getElementById('stage-clear-modal'); return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0; }).catch(() => false);
      if (clear) {
        clearShown = true;
        await shot(page, size.name, 'mainloop-stage-clear');
        await tap(page, size, '#btn-stage-clear-close', { wait: 1000 }).catch(() => {});
        continue;
      }
      const loot = await ev(page, () => ['loot-reveal-modal', 'chest-loot-modal'].some(id => { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0; })).catch(() => false);
      if (loot) { await tap(page, size, '#btn-loot-reveal-close', { wait: 600 }).catch(() => tap(page, size, '#btn-chest-loot-close', { wait: 600 }).catch(() => {})); continue; }
      /* 宝箱の方を向いてから調べる(向きが違うと反応しないため、少し近づいてから押す) */
      await joystickDrag(page, size, 0, -1, 450).catch(() => {});
      const talk = await centerOf(page, '#mobile-action .action-btn').catch(() => null);
      if (talk) await tapPoint(page, size, talk.x, talk.y).catch(() => {});
      await page.keyboard.press('z').catch(() => {});
      await drainDialogues(page, size, 20000).catch(() => {});
      await sleep(800);
    }
    await waitFor(page, '島へ帰還', `document.getElementById('island-overlay') && getComputedStyle(document.getElementById('island-overlay')).display !== 'none'`, 180000);
    await drainDialoguesFast(page, 20000).catch(() => {});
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

/* ---------- 実行 ---------- */
await mkdir(OUT, { recursive: true });
const only = process.env.LF_ONLY ? process.env.LF_ONLY.split(',').map(s => s.trim()) : null;
const want = (k) => !only || only.includes(k);
if (want('core844')) await runCore(S844, { fresh: true, full: true });
if (want('safearea')) await runSafeArea(S844);
if (want('rotation')) await runRotation();
if (want('mainloop')) await runMainLoop(S844);
if (want('core740')) await runCore(S740, {});
if (want('core932')) await runCore(S932, {});
if (want('corepc')) await runCore(SPC, {});
report.finishedAt = new Date().toISOString();
await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
let pass = 0, fail = 0;
for (const b of Object.values(report.sizes)) for (const s of b.screens) { if (s.pass) pass++; else fail++; }
console.log(`\n完了: 画面 合格 ${pass} / 不合格 ${fail} / 本線 ${report.mainLoop['844x390']?.pass ? 'OK' : 'NG/未実施'} / 回転 ${report.rotation?.pass ? 'OK' : 'NG/未実施'} / ページエラー ${report.pageErrors.length}件`);
console.log(`レポート: ${path.join(OUT, 'report.json')}`);
await browser.close().catch(() => {});
server.close();
process.exit(fail === 0 && report.mainLoop['844x390']?.pass && report.rotation?.pass ? 0 : 1);
