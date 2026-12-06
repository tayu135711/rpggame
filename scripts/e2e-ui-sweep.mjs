#!/usr/bin/env node
/* =========================================================
   全画面UIのレイアウト総ざらい (2026/12/04 追加)

   目的: 縦持ちスマホ相当の狭幅(390×844)と横向き小画面(914×331)で、
         主要な画面を実際に開き、要素の重なり・画面外へのはみ出し・
         テキストの切れ・覆われて押せないボタンを、人が目で見る前に検出する。
   使い方:
     npm run build                        (先に dist/ を作る)
     node scripts/e2e-ui-sweep.mjs
     E2E_ONLY=portrait node scripts/e2e-ui-sweep.mjs   (1サイズだけ)
     UI_SWEEP_ONLY=dex,todo node scripts/e2e-ui-sweep.mjs  (画面を絞る)
     UI_SWEEP_ONLY=combos node scripts/e2e-ui-sweep.mjs  (状態の組み合わせだけ:
       全モーダルの検出/復帰、開いたままステージ選択、二重表示、開閉繰り返し、PvP)
   出力: e2e-report/ui-sweep/ に report.json と画面ごとのスクリーンショット。
   注意: このスクリプトは npm test には含めない(ブラウザが必要なため、
         e2e-party-layout.mjs と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'ui-sweep');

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

const ALL_VIEWPORTS = [
  { name: 'portrait', width: 390, height: 844, mobile: true },
  { name: 'landscape', width: 914, height: 331, mobile: true },
];
const VIEWPORTS = ALL_VIEWPORTS.filter(v => !process.env.E2E_ONLY || v.name === process.env.E2E_ONLY);
const ONLY = process.env.UI_SWEEP_ONLY ? process.env.UI_SWEEP_ONLY.split(',').map(s => s.trim()) : null;
const TOL = 1;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

/* ---------- ページ内ユーティリティ ---------- */

/* 進行済み状態を仕込む(全メニュー解放・仲間・所持品)。失敗した項目は名前を返す */
const SEED_JS = () => {
  const done = [], failed = [];
  const attempt = (name, fn) => { try { fn(); done.push(name); } catch (e) { failed.push(name + ': ' + String(e && e.message || e).slice(0, 80)); } };
  attempt('openedChestIds', () => {
    for (let n = 1; n <= 17; n++) openedChestIds.add(`stage-cleared:${n}`);
    openedChestIds.add('tutorial:village1:done');
  });
  attempt('stages unlock', () => {
    if (typeof STAGES !== 'undefined' && Array.isArray(STAGES)) STAGES.forEach(s => { s.unlocked = true; });
  });
  attempt('dex', () => {
    const names = ENEMY_TYPES.filter(t => t && t.name).slice(0, 10).map(t => t.name);
    if (typeof discoveredMonsters !== 'undefined') names.forEach(n => discoveredMonsters.add(n));
    if (typeof caughtMonsters !== 'undefined') names.forEach(n => caughtMonsters.add(n));
    if (typeof eatenMonsters !== 'undefined') names.slice(0, 4).forEach(n => eatenMonsters.add(n));
    if (typeof discoveredWeaknesses !== 'undefined' && names[0]) discoveredWeaknesses.add(names[0]);
  });
  attempt('party/box', () => {
    const types = ENEMY_TYPES.filter(t => t && t.name);
    const make = (name, lv) => {
      if (typeof deserializeMonster === 'function') {
        const m = deserializeMonster({ typeName: name, hp: 60, maxHp: 60, atk: 12, level: lv, exp: 0, rarity: 3, mp: 30, maxMp: 30, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
        if (m) return m;
      }
      const t = types.find(x => x.name === name) || types[0];
      return { name: t.name, isTrainer: false, element: t.element || 'light', typeRef: t, level: lv, exp: 0, hp: 60, maxHp: 60, atk: 12, rarity: 3, equips: { '頭': null, '服': null, '足': null }, mp: 30, maxMp: 30, skillProfile: t.skillProfile || null };
    };
    const names = types.map(t => t.name);
    party.length = 0; box.length = 0;
    for (let i = 0; i < 4; i++) party.push(make(names[i % names.length], 12 + i));
    for (let i = 0; i < 14; i++) box.push(make(names[(i + 3) % names.length], 5 + i));
  });
  attempt('dex sets', () => {
    ENEMY_TYPES.filter(t => t && t.name).forEach(t => { discoveredMonsters.add(t.name); caughtMonsters.add(t.name); eatenMonsters.add(t.name); });
  });
  attempt('consumables', () => { consumables.potion = 9; consumables.potionM = 3; consumables.potionL = 2; consumables.revive = 4; consumables.mpPotion = 6; consumables.catchInsurance = 2; consumables.sweetScent = 1; });
  attempt('fish', () => {
    const defs = (typeof FISH_DEFS !== 'undefined' && Array.isArray(FISH_DEFS)) ? FISH_DEFS : [];
    defs.slice(0, 6).forEach((f, i) => { fishInventory[f.id || f.key || ('fish' + i)] = 2 + i; });
    if (typeof baitCount !== 'undefined') baitCount = 12;
    if (typeof fishingRodTier !== 'undefined') fishingRodTier = Math.max(1, fishingRodTier || 0);
  });
  attempt('currency', () => {
    if (typeof coins !== 'undefined') coins = 913;
    if (typeof diamonds !== 'undefined') diamonds = 23;
    if (typeof stageProofs !== 'undefined') stageProofs = 9;
  });
  attempt('equips', () => {
    if (typeof equipInventory !== 'undefined' && Array.isArray(equipInventory) && typeof EQUIP_DEFS !== 'undefined') {
      const defs = Array.isArray(EQUIP_DEFS) ? EQUIP_DEFS : Object.values(EQUIP_DEFS);
      defs.slice(0, 6).forEach(d => equipInventory.push(typeof d === 'string' ? d : (d.id || d.key || d.name)));
    }
  });
  attempt('menu unlocks', () => { if (typeof updateIslandMenuUnlocks === 'function') updateIslandMenuUnlocks(); });
  return { done, failed };
};

/* 汎用レイアウト計測: scope 内の「はみ出し/切れ/覆われ/重なり」を集める */
const MEASURE_JS = (scopeSel) => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const scope = document.querySelector(scopeSel);
  if (!scope) return { missing: true, problems: [] };
  const TOL = 1;
  const problems = [];
  const cs = (el) => getComputedStyle(el);
  const vis = (el) => {
    const c = cs(el);
    if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) === 0) return false;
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

  /* スコープ(パネル)自体が画面に収まるか */
  const sr = scope.getBoundingClientRect();
  if (sr.left < -TOL || sr.right > vw + TOL || sr.top < -TOL || sr.bottom > vh + TOL) {
    problems.push({ type: 'panel-out', el: desc(scope), rect: rectOf(scope), vw, vh });
  }

  /* 押せる要素: はみ出し・覆われ。
     矩形はスクロール親でクリップした「実際に見えている範囲」を使う。
     スクロール領域の中で画面外にある要素は、スクロールで届くので欠陥ではない。 */
  const inter = [...scope.querySelectorAll('button, a[href], input, select, textarea, [role="button"]')].filter(vis);
  const interRects = [];
  for (const el of inter) {
    const raw = el.getBoundingClientRect();
    const clip = clipRect(el);
    const r = {
      left: Math.max(raw.left, clip.l), top: Math.max(raw.top, clip.t),
      right: Math.min(raw.right, clip.r), bottom: Math.min(raw.bottom, clip.b),
    };
    r.width = r.right - r.left; r.height = r.bottom - r.top;
    if (r.width <= 0.5 || r.height <= 0.5) continue; /* スクロールで隠れている */
    const inView = r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
    if (!inView) continue;
    if (r.left < -TOL || r.right > vw + TOL) {
      problems.push({ type: 'h-out', el: desc(el), rect: rectOf(el), vw });
    }
    if (r.top < -TOL || r.bottom > vh + TOL) {
      if (!scrollAnc(el)) problems.push({ type: 'v-out', el: desc(el), rect: rectOf(el), vh });
    }
    /* 見えている範囲の中心でヒットテスト */
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (cx >= 0 && cx < vw && cy >= 0 && cy < vh && r.width >= 4 && r.height >= 4) {
      const top = document.elementFromPoint(cx, cy);
      if (top && top !== el && !el.contains(top) && !top.contains(el)) {
        problems.push({ type: 'covered', el: desc(el), by: desc(top), rect: rectOf(el) });
      }
    }
    interRects.push({ el, r });
  }
  /* 押せる要素同士の重なり(どちらかが他方を内包する場合は除く) */
  for (let i = 0; i < interRects.length; i++) {
    for (let j = i + 1; j < interRects.length; j++) {
      const a = interRects[i], b = interRects[j];
      const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (ox > 3 && oy > 3) {
        /* パーティの斜め列カードは clip-path の平行四辺形で、外接矩形が重なるのが仕様 */
        if (a.el.classList.contains('party-portrait-card') && b.el.classList.contains('party-portrait-card')) continue;
        const contains = (x, y) => x.r.left <= y.r.left && x.r.top <= y.r.top && x.r.right >= y.r.right && x.r.bottom >= y.r.bottom;
        if (!contains(a, b) && !contains(b, a)) {
          problems.push({ type: 'overlap', el: desc(a.el), el2: desc(b.el), ox: Math.round(ox), oy: Math.round(oy) });
        }
      }
    }
  }

  /* テキストの切れ(葉要素のみ) */
  const leaves = [...scope.querySelectorAll('*')].filter(el => el.children.length === 0 && (el.textContent || '').trim() && vis(el));
  for (const el of leaves) {
    const c = cs(el);
    const r = el.getBoundingClientRect();
    if (!(r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw)) continue;
    if (c.overflowY === 'hidden' && el.scrollHeight > el.clientHeight + 2) {
      problems.push({ type: 'v-clip', el: desc(el), scrollH: el.scrollHeight, clientH: el.clientHeight });
    }
    if (c.overflowX === 'hidden' && el.scrollWidth > el.clientWidth + 2) {
      problems.push({ type: c.textOverflow === 'ellipsis' ? 'h-ellipsis' : 'h-clip', el: desc(el), scrollW: el.scrollWidth, clientW: el.clientWidth });
    }
  }
  return { problems, vw, vh, scopeRect: rectOf(scope), interCount: inter.length };
};

/* ---------- 画面の定義 ---------- */
/* open: ページ内で実行する関数(page.evaluate に渡す)。true を返したら開けたとみなす */
function menuClick(btnId) {
  return async (page) => {
    const state = await page.evaluate((id) => {
      const panel = document.getElementById('island-menu-dropdown-panel');
      const toggle = document.getElementById('btn-island-menu-toggle');
      if (panel && !panel.classList.contains('open') && toggle) toggle.click();
      const b = document.getElementById(id);
      if (!b) return 'no-button';
      if (getComputedStyle(b).display === 'none') return 'locked';
      return 'ready';
    }, btnId);
    if (state !== 'ready') return state;
    await sleep(400);
    await page.evaluate((id) => { document.getElementById(id).click(); }, btnId);
    return 'clicked';
  };
}
/* 開いているモーダルを全部閉じる(次の画面の計測に残さない) */
const CLOSE_ALL_JS = () => {
  const closeIds = ['btn-party-close', 'btn-inventory-close', 'btn-dex-close', 'btn-todo-close', 'btn-cooking-close', 'btn-field-close', 'btn-fishing-tournament-close', 'btn-boss-rush-close', 'pvp-close', 'btn-help-close', 'btn-audio-settings-close', 'btn-generic-confirm-no', 'btn-daily-notice-ok', 'btn-login-bonus-close'];
  let closed = 0;
  for (const id of closeIds) {
    const b = document.getElementById(id);
    /* fixed 配置のモーダル内ボタンは offsetParent が null になるため、表示判定は computed style と矩形で行う */
    if (b) {
      const c = getComputedStyle(b);
      const r = b.getBoundingClientRect();
      if (c.display !== 'none' && c.visibility !== 'hidden' && r.width > 0 && r.height > 0) { b.click(); closed++; }
    }
  }
  const fest = document.getElementById('festival-modal');
  if (fest && fest.offsetParent !== null) {
    const cb = fest.querySelector('#btn-festival-close, .modal-close, [data-close]');
    if (cb) { cb.click(); closed++; }
  }
  return closed;
};
/* waitForSelector はページ側の遷移(load 未完了など)が終わらないと、要素が見えていても
   待ち続けることがあるため、evaluate のポーリングで可視判定する */
const isShownNow = async (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return false;
  const c = getComputedStyle(el);
  if (c.display === 'none' || c.visibility === 'hidden') return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}, sel).catch(() => false);
const waitVisible = async (page, sel, ms = 6000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await isShownNow(page, sel)) return true;
    await sleep(250);
  }
  return isShownNow(page, sel);
};
const escClose = async (page) => { await page.keyboard.press('Escape'); await sleep(450); };
const clickIfVisible = async (page, sel) => {
  const ok = await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    const c = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (c.display === 'none' || c.visibility === 'hidden' || r.width === 0 || r.height === 0) return false;
    el.click();
    return true;
  }, sel);
  await sleep(450);
  return ok;
};

const SCREENS = [
  { id: 'party', name: 'パーティ/ボックス', openBtn: 'btn-open-party', scope: '#party-modal', closeSel: '#btn-party-close' },
  { id: 'inventory', name: 'もちもの', openBtn: 'btn-open-inventory', scope: '#inventory-modal', closeSel: '#btn-inventory-close' },
  { id: 'dex', name: '図鑑', openBtn: 'btn-open-dex', scope: '#dex-modal', closeSel: '#btn-dex-close' },
  { id: 'todo', name: 'やること帳', openBtn: 'btn-open-todo', scope: '#todo-modal', closeSel: '#btn-todo-close' },
  { id: 'cooking', name: '料理・おべんとう', openBtn: 'btn-open-cooking', scope: '#cooking-modal', closeSel: '#btn-cooking-close' },
  { id: 'festival', name: 'おまつり', openBtn: 'btn-open-festival', scope: '#festival-modal', closeFn: async (page) => { await clickIfVisible(page, '#festival-modal .modal-close, #festival-modal [data-close], #btn-festival-close'); } },
  { id: 'field', name: '畑', openBtn: 'btn-open-field', scope: '#field-modal', closeSel: '#btn-field-close' },
  { id: 'fishing', name: '釣り大会', openBtn: 'btn-open-fishing-tournament', scope: '#fishing-tournament-modal', closeSel: '#btn-fishing-tournament-close' },
  { id: 'bossrush', name: 'ボスラッシュ', openBtn: 'btn-open-boss-rush', scope: '#boss-rush-modal', closeSel: '#btn-boss-rush-close' },
  { id: 'pvp', name: '対戦(部屋コード)', openBtn: 'btn-open-pvp', scope: '#pvp-room-overlay', closeSel: '#pvp-close' },
  { id: 'help', name: 'あそびかた', openBtn: 'btn-open-help', scope: '#help-modal', closeSel: '#btn-help-close' },
  { id: 'settings', name: '設定', openBtn: 'btn-open-settings', scope: '#audio-settings-modal', closeSel: '#btn-audio-settings-close' },
];

/* ---------- メイン ---------- */
const report = { viewports: {} };

for (const vp of VIEWPORTS) {
  const dir = path.join(OUT, vp.name);
  await mkdir(dir, { recursive: true });
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile,
    serviceWorkers: 'block', reducedMotion: 'reduce',
  });
  /* 計測環境(swiftshader)は3D描画が重く、タイマーやCSSアニメーションが大幅に
     遅延して食事演出などの時間依存の計測ができない。描画設定を最軽量にして
     実機に近い時間の進みに寄せる(CSSレイアウトには影響しない)。 */
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 }));
    } catch (e) { /* 保存できない環境では既定のまま */ }
  });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e).slice(0, 200)));
  const rows = [];
  const shot = async (name) => { await page.screenshot({ path: path.join(dir, name + '.png') }).catch(() => {}); };
  const record = async (id, name, scopeSel) => {
    /* 画面遷移の演出(料理の「じゅんび中」など)が終わるまで待つ: 演出中は全画面が
       オーバーレイに覆われるのが仕様で、計測すると covered だらけになる */
    for (let i = 0; i < 12; i++) {
      const busy = await page.evaluate(() => !!document.querySelector('#scene-transition-screen.is-active')).catch(() => false);
      if (!busy) break;
      await sleep(400);
    }
    await sleep(650);
    const m = await page.evaluate(MEASURE_JS, scopeSel);
    if (m.missing) { rows.push({ id, name, ok: false, problems: [{ type: 'scope-missing', el: scopeSel }] }); return; }
    rows.push({ id, name, ok: m.problems.length === 0, problems: m.problems, scopeRect: m.scopeRect, interCount: m.interCount });
    await shot(id);
  };

  try {
    /* 'load' 待ちは外部リソースの遅延で完了しないことがあるため DOM 構築までで進み、
       要素の出現は下の waitForSelector で担保する */
    await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 120000 });

    /* 縦持ちは廃止(2026/12/06 横画面統一): 全画面の回転案内が出ることだけを確認し、
       以後の画面計測は横持ちに回してから行う(縦持ちレイアウトは検証対象外) */
    if (vp.height > vp.width) {
      await sleep(800);
      const gate = await page.evaluate(() => {
        const problems = [];
        const el = document.getElementById('orientation-hint');
        if (!el) return [{ type: 'missing', el: '#orientation-hint' }];
        const r = el.getBoundingClientRect();
        if (getComputedStyle(el).display === 'none' || r.width <= 0) problems.push({ type: 'not-visible', el: '#orientation-hint' });
        if (Math.round(r.width) < innerWidth - 1 || Math.round(r.height) < innerHeight - 1) problems.push({ type: 'not-fullscreen', el: '#orientation-hint', rect: { w: Math.round(r.width), h: Math.round(r.height), vw: innerWidth, vh: innerHeight } });
        if (!(el.textContent || '').includes('横画面で遊んでね')) problems.push({ type: 'text-missing', el: '#orientation-hint' });
        if (!window.portraitOrientationBlocked) problems.push({ type: 'not-blocked', el: 'window.portraitOrientationBlocked' });
        return problems;
      });
      rows.push({ id: 'portrait-gate', name: '縦持ち回転案内', ok: gate.length === 0, problems: gate });
      await shot('portrait-gate');
      await page.setViewportSize({ width: 844, height: 390 });
      await sleep(800);
      const resumed = await page.evaluate(() => {
        const el = document.getElementById('orientation-hint');
        return !!el && getComputedStyle(el).display === 'none' && !window.portraitOrientationBlocked;
      });
      rows.push({ id: 'portrait-resume', name: '横に戻して再開', ok: resumed, problems: resumed ? [] : [{ type: 'not-resumed', el: '#orientation-hint' }] });
    }

    /* タイトル画面 */
    /* 2026/12/06: タイトルは「タップしてスタート」→メニューの2段になった。
       実プレイ同様にタップしてメニューを開いてから測る */
    /* swiftshader 環境では waitForSelector の visible 判定が遅れることがあるため、
       evaluate 側のポーリングでも待つ */
    const waitShown = async (id, ms = 180000) => {
      await page.waitForFunction((elId) => {
        const el = document.getElementById(elId);
        if (!el) return false;
        const c = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return c.display !== 'none' && c.visibility !== 'hidden' && r.width > 0 && r.height > 0;
      }, id, { timeout: ms, polling: 500 });
    };
    await waitShown('title-tap-start');
    await page.evaluate(() => document.getElementById('title-tap-start').click());
    await sleep(600);
    if (!ONLY || ONLY.includes('title')) {
      if (!await waitVisible(page, '#btn-title-new', 180000)) throw new Error('タイトルのはじめからが出ない');
      await record('title', 'タイトル画面', '#title-screen');
    } else {
      if (!await waitVisible(page, '#btn-title-new, #btn-appearance-start', 180000)) throw new Error('タイトルが出ない');
    }

    /* 見た目選択 → 島(ハンドラ未装着のうちのクリック空振りに備えて押し直す) */
    if (await page.isVisible('#btn-title-new') && !(await page.isVisible('#btn-appearance-start'))) {
      const t0 = Date.now();
      for (;;) {
        await page.evaluate(() => document.getElementById('btn-title-new')?.click()).catch(() => {});
        const shown = await waitVisible(page, '#btn-appearance-start', 8000);
        if (shown) break;
        if (Date.now() - t0 > 240000) throw new Error('見た目選択が開かない');
      }
    }
    if (!ONLY || ONLY.includes('appearance')) await record('appearance', '見た目選択', '#appearance-modal');
    /* page.click はプレビューのアニメーションで stable にならず失敗することがあるため evaluate で押す */
    await page.evaluate(() => document.getElementById('btn-appearance-start').click());

    /* 導入: カットシーンと会話を送り切る */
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

    /* ログインボーナス等が自動で開いていたら測って閉じる */
    const bonusVisible = await page.evaluate(() => { const m = document.getElementById('login-bonus-modal'); return !!m && m.offsetParent !== null; });
    if (bonusVisible) {
      if (!ONLY || ONLY.includes('loginbonus')) await record('loginbonus', 'ログインボーナス', '#login-bonus-modal');
      await clickIfVisible(page, '#btn-login-bonus-close, #login-bonus-modal .btn');
      await escClose(page);
    }
    /* 2026/12/06: ログインボーナスの次に今日のお知らせカードが出る。
       測って閉じないと以降のモーダルが開けない */
    for (let i = 0; i < 20; i++) {
      const noticeVisible = await page.evaluate(() => { const m = document.getElementById('daily-notice-modal'); return !!m && m.classList.contains('show'); });
      if (!noticeVisible) break;
      if (!ONLY || ONLY.includes('dailynotice')) await record('dailynotice', '今日のお知らせ', '#daily-notice-modal');
      await page.evaluate(() => document.getElementById('btn-daily-notice-ok')?.click());
      await sleep(500);
    }

    /* 進行済み状態を仕込む */
    const seed = await page.evaluate(SEED_JS);
    rows.push({ id: '_seed', name: '状態の仕込み', ok: seed.failed.length === 0, problems: seed.failed.map(f => ({ type: 'seed-failed', el: f })) });

    /* 島HUD自体: 横画面の案内帯が消えるまで待ってから測る */
    if (!ONLY || ONLY.includes('island')) {
      for (let i = 0; i < 16; i++) {
        const hint = await page.evaluate(() => { const h = document.getElementById('orientation-hint'); return !!h && h.offsetParent !== null && getComputedStyle(h).opacity !== '0'; });
        if (!hint) break;
        await sleep(500);
      }
      await record('island', '島HUD', '#island-overlay');
    }

    /* 島HUD上部: 天気の常時表示ピルは廃止済み(2026/12/06 ユーザー要望)。
       ピル要素が存在しないことと、通貨バー/メニューボタンが画面内に
       収まっていることを確認する。 */
    if (!ONLY || ONLY.includes('weatherhud')) {
      await sleep(350);
      const w = await page.evaluate(() => {
        const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
        const problems = [];
        const pill = document.getElementById('island-weather-line');
        if (pill) problems.push({ type: 'should-not-exist', el: '#island-weather-line' });
        for (const [name, el] of [['#island-currency', document.getElementById('island-currency')], ['#btn-island-menu-toggle', document.getElementById('btn-island-menu-toggle')]]) {
          if (!el) { problems.push({ type: 'missing', el: name }); continue; }
          const r = rect(el);
          if (r.l < -1 || r.r > innerWidth + 1) problems.push({ type: 'h-out', el: name, rect: r });
        }
        return problems;
      });
      /* 案内ピル(#orientation-hint)表示中: 通貨バー/メニューボタンと
         重ならないか。2026/12/05 追加(実機指摘): 縦持ちでピルが通貨チップに
         重なり、コインの数字とメニューのバッジが隠れた。
         自動/タップで閉じた状態(.orientation-hint-dismissed)を外して
         「表示中」を再現してから測り、測り終わったら閉じた状態に戻す。
         横持ちではピル自体が出ない(display:none)ことを確認するだけ。 */
      const op = await page.evaluate(() => {
        const hint = document.getElementById('orientation-hint');
        if (!hint) return [{ type: 'missing', el: '#orientation-hint' }];
        hint.classList.remove('orientation-hint-dismissed');
        return [];
      });
      w.push(...op);
      /* フェードイン(transition .45s)が終わるまで待つ。この計測環境では
         CSS遷移が実時間より遅れて進むため、固定スリープではなくポーリングする */
      for (let i = 0; i < 12; i++) {
        const opv = await page.evaluate(() => {
          const h = document.getElementById('orientation-hint');
          if (!h) return 1;
          const c = getComputedStyle(h);
          return c.display === 'none' ? 1 : Number(c.opacity);
        }).catch(() => 1);
        if (opv > 0.9) break;
        await sleep(500);
      }
      const op2 = await page.evaluate(() => {
        const problems = [];
        const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
        const ov = (a, b) => (!a || !b) ? 0 : Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
        const hint = document.getElementById('orientation-hint');
        const hc = getComputedStyle(hint);
        if (hc.display === 'none') return problems; // 横持ち: 出ないのが仕様
        if (hc.visibility === 'hidden') problems.push({ type: 'not-visible', el: '#orientation-hint' });
        const hr = rect(hint);
        const targets = [
          ['#island-currency', document.getElementById('island-currency')],
          ['#btn-island-menu-toggle', document.getElementById('btn-island-menu-toggle')],
        ];
        for (const [name, el] of targets) {
          if (!el) continue;
          const o = ov(hr, rect(el));
          if (o > 1) problems.push({ type: 'overlap', el: '#orientation-hint × ' + name, rect: { area: Math.round(o) } });
        }
        if (hr.l < -1 || hr.r > innerWidth + 1) problems.push({ type: 'h-out', el: '#orientation-hint', rect: hr });
        hint.classList.add('orientation-hint-dismissed');
        return problems;
      });
      w.push(...op2);
      rows.push({ id: 'weatherhud', name: '島HUD上部(天気表示なし・案内ピル)', ok: w.length === 0, problems: w });
      await shot('weatherhud');
    }

    /* オアシスのイベント案内パネル: パネル表示中+トースト表示+探索ボタン列の組み合わせ。
       2026/12/05 追加(実機指摘): 本文の切れ、トーストとの重なり、背後のボタンの覗き */
    if (!ONLY || ONLY.includes('questhud')) {
      const mounted = await page.evaluate(() => {
        if (typeof mountEventGardenQuestHud !== 'function') return false;
        mountEventGardenQuestHud();
        const eb = document.getElementById('explore-menu-buttons');
        if (eb) eb.style.display = 'flex';
        if (typeof window.showToast === 'function') window.showToast('カビパン海賊を撃退！ +45G / 野いちご+1 / 木の実+1');
        return true;
      });
      await sleep(450);
      if (!mounted) {
        rows.push({ id: 'questhud', name: 'イベント案内パネル', ok: false, problems: [{ type: 'not-opened', el: 'mountEventGardenQuestHud' }] });
      } else {
        const q = await page.evaluate(() => {
          const problems = [];
          const rect = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
          const ov = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
          const p = document.getElementById('event-garden-quest-hud');
          // 2026/12/05 追加(文章整理の担保): 要約/詳細に分けても情報が欠けていないこと。
          // 2026/12/06 変更(視界改善): 常時表示は「タイトル＋目的1行」の要約だけにし、
          // 進み具合・今日の目標・報酬条件・素材説明はすべて詳細(details)側へ移した。
          const summaryEl = p.querySelector('#event-garden-quest-summary');
          if (!summaryEl || !summaryEl.textContent.trim()) problems.push({ type: 'content-missing', el: '#event-garden-quest-summary(目的1行)' });
          else if (summaryEl.closest('details')) problems.push({ type: 'content-missing', el: '#event-garden-quest-summary は詳細の外(常時表示)でなければならない' });
          const detailsEl = p.querySelector('details.event-garden-quest-details');
          if (!detailsEl) problems.push({ type: 'content-missing', el: 'details.event-garden-quest-details' });
          else {
            const statusEl = detailsEl.querySelector('#event-garden-quest-status');
            if (!statusEl || !statusEl.textContent.includes('今日の目標')) problems.push({ type: 'content-missing', el: 'details > #event-garden-quest-status(今日の目標)' });
            for (const key of ['追加報酬', 'まつりの実り', '星くずメロン']) {
              if (!detailsEl.textContent.includes(key)) problems.push({ type: 'content-missing', el: 'details(' + key + ')' });
            }
          }
          const pr = rect(p);
          if (pr.t < -1 || pr.b > innerHeight + 1 || pr.r > innerWidth + 1 || pr.l < -1) problems.push({ type: 'panel-out', el: '#event-garden-quest-hud', rect: pr });
          if (p.scrollHeight > p.clientHeight + 2 && !/(auto|scroll)/.test(getComputedStyle(p).overflowY)) {
            problems.push({ type: 'v-clip', el: '#event-garden-quest-hud', scrollH: p.scrollHeight, clientH: p.clientHeight });
          }
          const toast = document.getElementById('toast');
          if (toast && Number(getComputedStyle(toast).opacity) > 0.3) {
            const o = ov(pr, rect(toast));
            if (o > 1) problems.push({ type: 'overlap', el: '#event-garden-quest-hud × #toast', rect: { area: Math.round(o) } });
          }
          for (const b of document.querySelectorAll('#explore-menu-buttons .btn')) {
            if (b.offsetParent === null) continue;
            const o = ov(pr, rect(b));
            if (o > 1) problems.push({ type: 'overlap', el: '#event-garden-quest-hud × 探索ボタン「' + b.textContent.trim() + '」', rect: { area: Math.round(o) } });
          }
          return problems;
        });
        rows.push({ id: 'questhud', name: 'イベント案内パネル', ok: q.length === 0, problems: q });
        await shot('questhud');
        await page.evaluate(() => {
          if (typeof unmountEventGardenQuestHud === 'function') unmountEventGardenQuestHud();
          const eb = document.getElementById('explore-menu-buttons');
          if (eb) eb.style.display = '';
        });
      }
    }

    /* 食事演出: 閉じ切るか、結果トーストは演出の終了後に出るか、カードだけが先に
       消える旧ルールが残っていないか。2026/12/05 追加(実機指摘)。
       なお不透明度そのものは、この計測環境(swiftshader)ではCSSアニメーションが
       実時間で進まず測れないため、「カード単体をフェードさせるルールが無いこと」を
       配信CSSのルール走査で担保する(実機ではカードに消えるアニメーション自体が無い)。 */
    if (!ONLY || ONLY.includes('meal')) {
      const problems = [];
      const cssCheck = await page.evaluate(() => {
        let ghostRule = false, overlayFadeRule = false;
        for (const sheet of document.styleSheets) {
          let rules;
          try { rules = sheet.cssRules; } catch (e) { continue; }
          for (const rule of rules) {
            const sel = rule.selectorText || '';
            if (sel.includes('#meal-eat-animation.finish #meal-eat-card')) ghostRule = true;
            if (sel.includes('#meal-eat-animation') && sel.includes('finish') && !sel.includes('#meal-eat-card')) overlayFadeRule = true;
          }
        }
        return { ghostRule, overlayFadeRule };
      });
      if (cssCheck.ghostRule) problems.push({ type: 'ghost-fade-rule', el: '#meal-eat-animation.finish #meal-eat-card' });
      if (!cssCheck.overlayFadeRule) problems.push({ type: 'no-overlay-fade', el: '#meal-eat-animation.finish' });
      // 前の計測のトーストが残っていたら消えるまで待つ(重なりの誤検知防止)
      for (let i = 0; i < 24; i++) {
        const vis = await page.evaluate(() => { const t = document.getElementById('toast'); return t ? Number(getComputedStyle(t).opacity) : 0; }).catch(() => 0);
        if (vis < 0.05) break;
        await sleep(500);
      }
      const started = await page.evaluate(() => {
        if (typeof playFighterEatAnimation !== 'function') return false;
        // 計測環境では page.evaluate 自体が数秒かかることがあるため、結果トーストの
        // 表示時間は実プレイ(2800ms)より長くして、消える前に測れるようにする。
        playFighterEatAnimation('アジ', 'たんぱく質', { onFinish: () => { if (typeof window.showToast === 'function') window.showToast('🍽️ アジを食べた！ 胃袋+1 / HP回復 / たんぱく質（連携攻撃）', { duration: 10000 }); } });
        return true;
      });
      if (!started) problems.push({ type: 'not-opened', el: 'playFighterEatAnimation' });
      else {
        let sawShow = false, hiddenAfter = false, toastAfter = false, toastWhileShown = false;
        for (let i = 0; i < 80 && !(hiddenAfter && toastAfter); i++) {
          const st = await page.evaluate(() => {
            const o = document.getElementById('meal-eat-animation');
            const t = document.getElementById('toast');
            return { disp: o ? getComputedStyle(o).display : 'none', toastOp: t ? Number(getComputedStyle(t).opacity) : 0 };
          }).catch(() => ({ disp: 'none', toastOp: 0 }));
          if (st.disp !== 'none') { sawShow = true; if (st.toastOp > 0.3) toastWhileShown = true; }
          else if (sawShow) { hiddenAfter = true; if (st.toastOp > 0.3) toastAfter = true; }
          await sleep(500);
        }
        if (!sawShow) problems.push({ type: 'not-opened', el: '#meal-eat-animation' });
        if (!hiddenAfter) problems.push({ type: 'not-closed', el: '#meal-eat-animation' });
        if (toastWhileShown) problems.push({ type: 'toast-during-animation', el: '#toast' });
        if (!toastAfter) problems.push({ type: 'no-result-toast', el: '#toast' });
      }
      rows.push({ id: 'meal', name: '食事演出', ok: problems.length === 0, problems });
      await shot('meal');
    }

    /* ステージ選択: 案内帯がステータスのピルを覆わないか、ロック中カード名が切れないか。
       2026/12/05 追加(実機スクショの再発防止): 昨夜の修正(c27cdad)の回帰ガード */
    if (!ONLY || ONLY.includes('stageselect')) {
      const opened = await page.evaluate(() => {
        if (typeof openStageSelectScreen !== 'function') return false;
        openStageSelectScreen();
        return true;
      });
      if (!opened) {
        rows.push({ id: 'stageselect', name: 'ステージ選択', ok: false, problems: [{ type: 'not-opened', el: 'openStageSelectScreen' }] });
      } else {
        await sleep(800);
        const s = await page.evaluate(() => {
          const problems = [];
          const rect = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
          const ov = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
          const hint = document.getElementById('orientation-hint');
          const hud = document.getElementById('stage-select-status-hud');
          if (hint && hud) {
            const hc = getComputedStyle(hint);
            const hintVisible = hc.display !== 'none' && hc.visibility !== 'hidden' && Number(hc.opacity) > 0.05;
            if (hintVisible && ov(rect(hint), rect(hud)) > 1) problems.push({ type: 'overlap', el: '#orientation-hint × #stage-select-status-hud' });
          }
          const tab = document.getElementById('tab-stage-event');
          if (tab) tab.click();
          return problems;
        });
        await sleep(600);
        const names = await page.evaluate(() => [...document.querySelectorAll('.direct-event-stage .stage-item-text')].map(el => ({ text: el.textContent.trim(), sw: el.scrollWidth, cw: el.clientWidth })));
        for (const n of names) if (n.sw > n.cw + 1) s.push({ type: 'h-clip', el: '.stage-item-text "' + n.text + '"', scrollW: n.sw, clientW: n.cw });
        rows.push({ id: 'stageselect', name: 'ステージ選択', ok: s.length === 0, problems: s });
        await shot('stageselect');
        await clickIfVisible(page, '#btn-stage-select-exit');
        await sleep(400);
      }
    }

    /* 各画面 */
    for (const sc of SCREENS) {
      if (ONLY && !ONLY.includes(sc.id)) continue;
      try {
        await page.evaluate(CLOSE_ALL_JS);
        await escClose(page);
        const opened = await menuClick(sc.openBtn)(page);
        if (opened === 'locked') { rows.push({ id: sc.id, name: sc.name, ok: false, problems: [{ type: 'locked', el: sc.openBtn }] }); continue; }
        if (opened !== 'clicked') { rows.push({ id: sc.id, name: sc.name, ok: false, problems: [{ type: 'open-button-missing', el: sc.openBtn }] }); continue; }
        let vis = await waitVisible(page, sc.scope, 10000);
        if (!vis) {
          /* swiftshader 環境では開くまでの描画が遅れることがあるため、1回だけ開き直して長く待つ */
          await page.evaluate(CLOSE_ALL_JS);
          await escClose(page);
          const retry = await menuClick(sc.openBtn)(page);
          if (retry === 'clicked') vis = await waitVisible(page, sc.scope, 30000);
        }
        if (!vis) { rows.push({ id: sc.id, name: sc.name, ok: false, problems: [{ type: 'not-opened', el: sc.scope }] }); await page.evaluate(CLOSE_ALL_JS); await escClose(page); continue; }
        await record(sc.id, sc.name, sc.scope);
        if (process.env.E2E_PROBE === sc.id) {
          const dump = await page.evaluate(() => {
            const cards = [...document.querySelectorAll('.party-portrait-card')];
            return cards.map(c => {
              const r = c.getBoundingClientRect();
              const s = getComputedStyle(c);
              let chain = [];
              let p = c.parentElement;
              for (let i = 0; i < 4 && p; i++) { chain.push(p.className || p.id || p.tagName); p = p.parentElement; }
              return { cls: c.className, l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), t: Math.round(r.top), b: Math.round(r.bottom), flex: s.flex, margin: s.margin, chain };
            });
          });
          console.log('PROBE ' + sc.id + ' ' + JSON.stringify(dump, null, 1));
        }
        if (sc.closeSel) await clickIfVisible(page, sc.closeSel);
        else if (sc.closeFn) await sc.closeFn(page);
        await page.evaluate(CLOSE_ALL_JS);
        await escClose(page);
      } catch (e) {
        rows.push({ id: sc.id, name: sc.name, ok: false, problems: [{ type: 'exception', el: String(e && e.message || e).slice(0, 200) }] });
        await escClose(page).catch(() => {});
      }
    }

    /* 装備: パーティ画面から仲間の詳細/装備を開く */
    if (!ONLY || ONLY.includes('equip')) {
      try {
        await menuClick('btn-open-party')(page);
        await waitVisible(page, '#party-modal', 6000);
        const clicked = await page.evaluate(() => {
          const card = document.querySelector('.party-portrait-card:not(.empty), .denpa-roster-grid .denpa-slot');
          if (!card) return false;
          card.click();
          return true;
        });
        await sleep(700);
        if (clicked) {
          const scopeSel = await page.evaluate(() => {
            const cand = ['#denpa-status-modal', '#equip-modal', '.denpa-detail', '#party-detail'];
            for (const s of cand) { const el = document.querySelector(s); if (el && el.offsetParent !== null) return s; }
            return '#party-modal';
          });
          await record('equip', '装備/仲間詳細', scopeSel);
        } else {
          rows.push({ id: 'equip', name: '装備/仲間詳細', ok: false, problems: [{ type: 'no-card', el: 'party card' }] });
        }
        await clickIfVisible(page, '#btn-party-close');
        await escClose(page);
      } catch (e) {
        rows.push({ id: 'equip', name: '装備/仲間詳細', ok: false, problems: [{ type: 'exception', el: String(e && e.message || e).slice(0, 200) }] });
      }
    }

    /* 図鑑の詳細: 一覧から捕獲済みのセルを開く */
    if (!ONLY || ONLY.includes('dexdetail')) {
      try {
        await page.evaluate(CLOSE_ALL_JS);
        await escClose(page);
        const opened = await menuClick('btn-open-dex')(page);
        if (opened === 'clicked' && await waitVisible(page, '#dex-modal', 10000)) {
          const clickedCell = await page.evaluate(() => {
            const cell = document.querySelector('#dex-grid .dex-cell:not(.dex-cell-locked)') || document.querySelector('#dex-grid .dex-cell');
            if (!cell) return false;
            cell.click();
            return true;
          });
          await sleep(900);
          const detailVisible = await page.evaluate(() => { const d = document.getElementById('dex-detail-box'); return !!d && d.offsetParent !== null; });
          if (clickedCell && detailVisible) await record('dexdetail', '図鑑(詳細)', '#dex-modal');
          else rows.push({ id: 'dexdetail', name: '図鑑(詳細)', ok: false, problems: [{ type: 'not-opened', el: '#dex-detail-box' }] });
        } else {
          rows.push({ id: 'dexdetail', name: '図鑑(詳細)', ok: false, problems: [{ type: 'not-opened', el: '#dex-modal' }] });
        }
        await clickIfVisible(page, '#btn-dex-close');
        await page.evaluate(CLOSE_ALL_JS);
        await escClose(page);
      } catch (e) {
        rows.push({ id: 'dexdetail', name: '図鑑(詳細)', ok: false, problems: [{ type: 'exception', el: String(e && e.message || e).slice(0, 200) }] });
      }
    }

    /* 確認ダイアログ */
    if (!ONLY || ONLY.includes('confirm')) {
      const opened = await page.evaluate(() => {
        if (typeof window.openConfirmDialog !== 'function') return false;
        return window.openConfirmDialog({ message: 'これは確認ダイアログのレイアウト確認です。長い文章でもボタンが画面の外に出たり、他の要素に隠れたりしないかを見ています。', yesLabel: 'はい', noLabel: 'いいえ', onYes: () => {} });
      });
      if (opened) {
        await record('confirm', '確認ダイアログ', '#generic-confirm-panel');
        await clickIfVisible(page, '#btn-generic-confirm-no');
      } else rows.push({ id: 'confirm', name: '確認ダイアログ', ok: false, problems: [{ type: 'not-opened', el: 'openConfirmDialog' }] });
    }

    /* トースト */
    if (!ONLY || ONLY.includes('toast')) {
      await page.evaluate(() => { if (typeof window.showToast === 'function') window.showToast('トーストのレイアウト確認です。長いお知らせ文でも画面からはみ出さないかを見ています。'); });
      await sleep(400);
      const t = await page.evaluate(() => {
        const el = document.getElementById('toast');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const c = getComputedStyle(el);
        return { rect: { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }, visible: el.offsetParent !== null && c.visibility !== 'hidden' && Number(c.opacity) > 0, vw: innerWidth, vh: innerHeight };
      });
      const problems = [];
      if (!t) problems.push({ type: 'missing', el: '#toast' });
      else if (t.visible && (t.rect.l < -TOL || t.rect.r > t.vw + TOL || t.rect.t < -TOL || t.rect.b > t.vh + TOL)) problems.push({ type: 'out', el: '#toast', rect: t.rect });
      rows.push({ id: 'toast', name: 'トースト', ok: problems.length === 0, problems });
      await shot('toast');
    }

    /* 状態の組み合わせ (2026/12/05 追加・重点対応)
       静的な配置ではなく「開いたまま遷移」「二重表示」「閉じ忘れの残骸」を測る。
       不変条件: オーバーレイが見えている間は isIslandMenuOpen / isFieldMenuOpen /
       body.field-ui-blocked がすべて立ち、閉じたらすべて戻る (modal-manager.ts の
       可視スキャンが基準。ID列挙への依存をやめたので、モーダル追加時も自動で対象)。 */
    if (!ONLY || ONLY.includes('combos')) {
      const PRED = () => ({
        island: typeof isIslandMenuOpen === 'function' ? isIslandMenuOpen() : null,
        field: typeof isFieldMenuOpen === 'function' ? isFieldMenuOpen() : null,
        blocked: document.body.classList.contains('field-ui-blocked'),
        anyManaged: typeof isAnyModalOpen === 'function' ? isAnyModalOpen() : null,
      });
      const visOf = (id) => { const e = document.getElementById(id); return !!e && getComputedStyle(e).display !== 'none'; };
      const comboRow = (cid, name, problems) => rows.push({ id: 'combo-' + cid, name, ok: problems.length === 0, problems });
      const comboTry = async (cid, name, fn) => {
        try { comboRow(cid, name, await fn()); }
        catch (e) { comboRow(cid, name, [{ type: 'exception', el: String(e && e.message || e).slice(0, 200) }]); }
      };

      /* A: 全 .modal-overlay の検出と復帰 */
      await comboTry('detect', '組み合わせ: 全モーダルの検出/復帰', async () => {
        const problems = [];
        const ids = await page.evaluate(() => [...document.querySelectorAll('.modal-overlay')].map(e => e.id).filter(Boolean));
        for (const mid of ids) {
          const prev = await page.evaluate((id) => {
            const el = document.getElementById(id);
            const p = { d: el.style.display, s: el.classList.contains('show') };
            el.classList.add('show'); el.style.display = 'flex';
            return p;
          }, mid);
          await sleep(300);
          const during = await page.evaluate(PRED);
          await page.evaluate((arg) => {
            const el = document.getElementById(arg.id);
            el.style.display = arg.d;
            if (!arg.s) el.classList.remove('show');
          }, { id: mid, d: prev.d, s: prev.s });
          await sleep(300);
          const after = await page.evaluate(PRED);
          if (!(during.island && during.field && during.blocked)) problems.push({ type: 'not-detected-while-open', el: mid });
          if (after.island || after.field || after.blocked) problems.push({ type: 'stuck-after-close', el: mid });
        }
        return problems;
      });

      /* C: パネル/確認を開いたままステージ選択へ → 残らないこと */
      await comboTry('transition', '組み合わせ: 開いたままステージ選択', async () => {
        const problems = [];
        await menuClick('btn-open-party')(page);
        await sleep(400);
        await page.evaluate(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
        await sleep(400);
        const c1 = await page.evaluate(visOf, 'party-modal');
        if (c1) problems.push({ type: 'remnant-over-stageselect', el: 'party-modal' });
        await shot('combo-transition-party');
        await page.evaluate(() => { if (typeof closeStageSelectScreen === 'function') closeStageSelectScreen(); });
        await sleep(300);
        await page.evaluate(() => {
          if (typeof window.openConfirmDialog === 'function') window.openConfirmDialog({ message: '組み合わせ確認用', onYes: () => {} });
          if (typeof openStageSelectScreen === 'function') openStageSelectScreen();
        });
        await sleep(400);
        const c2 = await page.evaluate(() => {
          const e = document.getElementById('generic-confirm-panel');
          return {
            panel: !!e && getComputedStyle(e).display !== 'none',
            flag: !!window.confirmDialogOpen,
          };
        });
        if (c2.panel || c2.flag) problems.push({ type: 'remnant-over-stageselect', el: 'generic-confirm-panel' });
        await page.evaluate(() => {
          if (typeof window.closeConfirmDialog === 'function') window.closeConfirmDialog();
          if (typeof closeStageSelectScreen === 'function') closeStageSelectScreen();
          const b = document.getElementById('btn-party-close'); if (b) b.click();
        });
        await sleep(300);
        return problems;
      });

      /* D: 二重表示 (親パネルの上にポップ) → 子だけ閉じて親が残ること */
      await comboTry('double', '組み合わせ: 二重表示の開閉', async () => {
        const problems = [];
        await menuClick('btn-open-party')(page);
        await sleep(400);
        await page.evaluate(() => { const r = document.getElementById('dex-new-registration'); if (r) r.style.display = 'flex'; });
        await sleep(300);
        const both = await page.evaluate((arg) => {
          const e1 = document.getElementById(arg.a); const e2 = document.getElementById(arg.b);
          return { p: !!e1 && getComputedStyle(e1).display !== 'none', r: !!e2 && getComputedStyle(e2).display !== 'none' };
        }, { a: 'party-modal', b: 'dex-new-registration' });
        if (!(both.p && both.r)) problems.push({ type: 'double-open-failed', el: 'party-modal + dex-new-registration' });
        await page.evaluate(() => { const b = document.getElementById('btn-dex-new-registration-close'); if (b) b.click(); });
        await sleep(300);
        const afterChild = await page.evaluate((arg) => {
          const e1 = document.getElementById(arg.a); const e2 = document.getElementById(arg.b);
          return { p: !!e1 && getComputedStyle(e1).display !== 'none', r: !!e2 && getComputedStyle(e2).display !== 'none' };
        }, { a: 'party-modal', b: 'dex-new-registration' });
        if (!afterChild.p || afterChild.r) problems.push({ type: 'child-close-broke-parent', el: 'dex-new-registration' });
        await page.evaluate(() => { const b = document.getElementById('btn-party-close'); if (b) b.click(); });
        await sleep(300);
        const pred = await page.evaluate(PRED);
        if (pred.island || pred.field || pred.blocked) problems.push({ type: 'stuck-after-all-closed', el: 'party-modal' });
        return problems;
      });

      /* E: 管理対象モーダルの開閉繰り返しで状態が壊れないこと */
      await comboTry('repeat', '組み合わせ: 開閉の繰り返し', async () => {
        const problems = [];
        for (let i = 0; i < 2; i++) {
          await menuClick('btn-open-cooking')(page);
          await sleep(300);
          const open = await page.evaluate(PRED);
          if (!open.anyManaged) problems.push({ type: 'managed-set-not-registered', el: 'cooking-modal #' + i });
          await page.evaluate(() => { const b = document.getElementById('btn-cooking-close'); if (b) b.click(); });
          await sleep(350);
          const closed = await page.evaluate(PRED);
          if (closed.anyManaged || closed.island || closed.blocked) problems.push({ type: 'managed-set-leak', el: 'cooking-modal #' + i });
        }
        return problems;
      });

      /* F: PvPルーム表示中も島の時間が止まること (hidden 属性で開閉する特殊系) */
      await comboTry('pvp', '組み合わせ: PvPルーム表示中', async () => {
        const problems = [];
        await menuClick('btn-open-pvp')(page);
        await sleep(600);
        const st = await page.evaluate(() => {
          const o = document.getElementById('pvp-room-overlay');
          return { hidden: o ? o.hidden : null };
        });
        const pred = await page.evaluate(PRED);
        if (st.hidden !== false) problems.push({ type: 'not-opened', el: 'pvp-room-overlay' });
        else if (!(pred.island && pred.blocked)) problems.push({ type: 'not-detected-while-open', el: 'pvp-room-overlay' });
        await page.evaluate(() => { const b = document.getElementById('pvp-close'); if (b) b.click(); });
        await sleep(400);
        const pred2 = await page.evaluate(PRED);
        if (pred2.island || pred2.blocked) problems.push({ type: 'stuck-after-close', el: 'pvp-room-overlay' });
        return problems;
      });
    }

    /* エンディング */
    if (!ONLY || ONLY.includes('ending')) {
      const opened = await page.evaluate(() => { if (typeof window.showEnding !== 'function') return false; window.showEnding(() => {}); return true; });
      if (opened) {
        await record('ending', 'エンディング', '#ending-overlay');
        await page.evaluate(() => { const o = document.getElementById('ending-overlay'); if (o) o.remove(); });
      } else rows.push({ id: 'ending', name: 'エンディング', ok: false, problems: [{ type: 'not-opened', el: 'showEnding' }] });
    }

    /* 記念撮影 */
    if (!ONLY || ONLY.includes('photo')) {
      const opened = await page.evaluate(() => { if (typeof window.showFeastGroupPhoto !== 'function') return false; window.showFeastGroupPhoto(() => {}); return true; });
      if (opened) {
        await record('photo', '記念撮影', '#feast-photo-overlay');
        await page.evaluate(() => { const o = document.getElementById('feast-photo-overlay'); if (o) o.remove(); });
      } else rows.push({ id: 'photo', name: '記念撮影', ok: false, problems: [{ type: 'not-opened', el: 'showFeastGroupPhoto' }] });
    }
  } catch (e) {
    rows.push({ id: '_fatal', name: '実行全体', ok: false, problems: [{ type: 'exception', el: String(e && e.message || e).slice(0, 300) }] });
    await shot('_fatal').catch(() => {});
  }
  report.viewports[vp.name] = { rows, pageErrors };
  await ctx.close();
}

await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
let failCount = 0;
for (const [vpn, v] of Object.entries(report.viewports)) {
  console.log(`\n=== ${vpn} ===`);
  for (const r of v.rows) {
    console.log(`${r.ok ? '[OK]  ' : '[NG]  '}${r.name} (${r.id}) 問題 ${r.problems.length}件`);
    for (const p of r.problems) { failCount++; console.log(`   - ${p.type}: ${p.el || ''}${p.el2 ? ' × ' + p.el2 : ''}${p.by ? ' ← ' + p.by : ''} ${p.rect ? JSON.stringify(p.rect) : ''}`); }
  }
  if (v.pageErrors.length) console.log('pageerrors:', v.pageErrors.slice(0, 3).join(' | '));
}
console.log(`\n合計の問題: ${failCount}件 (詳細は e2e-report/ui-sweep/report.json)`);
await browser.close();
server.close();
process.exitCode = failCount ? 1 : 0;
