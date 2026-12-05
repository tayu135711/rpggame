#!/usr/bin/env node
/* =========================================================
   UIの「読みやすさ」計測 (2026/12/05 追加)

   目的: 配置・重なりを見る e2e-ui-sweep.mjs と対で、文字の大きさ・
         コントラスト・タップ対象の大きさを数値で測る。
         - 小さすぎる文字: computed font-size が 12px 未満の表示テキスト
         - コントラスト不足: 文字色と実効背景色(スクリーンショットの
           実ピクセルから推定)の WCAG コントラスト比が、通常文字 4.5 /
           大きい文字(18px以上 or 14px以上の太字) 3.0 を下回るもの
         - タップ対象: 主要な押せる要素で 40px 四方を大きく下回るもの
   使い方:
     npm run build
     node scripts/e2e-readability.mjs
     E2E_ONLY=portrait node scripts/e2e-readability.mjs
     UI_SWEEP_ONLY=battle,dex node scripts/e2e-readability.mjs
   出力: e2e-report/readability/ に report.json とスクリーンショット。
   npm test には含めない(ブラウザが必要なため、ui-sweep と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'readability');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/webmanifest+json' };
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
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

/* ---------- 状態の仕込み (ui-sweep と同一) ---------- */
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

/* ---------- 読みやすさ計測 (ページ内で要素情報を集める) ---------- */
/* 返す各 item: {desc, text, fs, fw, color:[r,g,b,a], bg:[r,g,b]|null(不透明背景),
   bgA: 背景合成の不透明度(1=下が見えない), grad: 背景画像/グラデあり,
   rect:{x,y,w,h}, inter: 押せる要素か, tag } */
const COLLECT_JS = (scopeSel) => {
  const scope = document.querySelector(scopeSel);
  if (!scope) return { missing: true, items: [] };
  const vw = window.innerWidth, vh = window.innerHeight;
  const cs = (el) => getComputedStyle(el);
  const vis = (el) => {
    const c = cs(el);
    if (c.display === 'none' || c.visibility === 'hidden' || Number(c.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
  };
  const parseRGBA = (s) => {
    const m = /rgba?\(([^)]+)\)/.exec(s || '');
    if (!m) return null;
    const p = m[1].split(',').map(x => parseFloat(x));
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  };
  const desc = (el) => {
    const t = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}${t ? ` "${t}"` : ''}`;
  };
  /* 実効背景: 祖先の background-color を下から合成し、不透明になったら確定。
     途中で background-image / gradient があれば実ピクセル推定に切り替える印を付ける。
     注意: このゲームはパネル背景を linear-gradient(background-image)で塗る箇所が多く、
     background-color が透明でも実際は不透明に描かれる。gradient を検出したら
     不透明な祖先色で確定させず、必ず実ピクセル推定に回すこと(2026/12/05 計測バグ修正) */
  const effBg = (el) => {
    let acc = null; // [r,g,b,a] 上に重ねた色
    let grad = false;
    let node = el;
    while (node && node !== document.documentElement) {
      const c = cs(node);
      const bi = c.backgroundImage;
      if (bi && bi !== 'none') grad = true;
      const col = parseRGBA(c.backgroundColor);
      if (col && col[3] > 0) {
        if (!acc) acc = [col[0], col[1], col[2], col[3]];
        else {
          const a = col[3] + acc[3] * (1 - col[3]);
          acc = [
            (col[0] * col[3] + acc[0] * acc[3] * (1 - col[3])) / a,
            (col[1] * col[3] + acc[1] * acc[3] * (1 - col[3])) / a,
            (col[2] * col[3] + acc[2] * acc[3] * (1 - col[3])) / a, a];
        }
        if (acc[3] >= 0.999 && !grad) return { bg: [acc[0], acc[1], acc[2]], bgA: 1, grad: false };
        if (acc[3] >= 0.999 && grad) return { bg: null, bgA: 1, grad: true };
      }
      node = node.parentElement;
    }
    return { bg: acc ? [acc[0], acc[1], acc[2]] : null, bgA: acc ? acc[3] : 0, grad };
  };
  const items = [];
  const seen = new Set();
  const els = [scope, ...scope.querySelectorAll('*')];
  for (const el of els) {
    if (!vis(el)) continue;
    if (el.closest('[aria-hidden="true"]')) continue;
    /* 自分のテキストノードを持つ要素だけを対象にする(親子で二重に数えない) */
    let ownText = '';
    for (const n of el.childNodes) if (n.nodeType === 3) ownText += n.textContent;
    ownText = ownText.trim().replace(/\s+/g, ' ');
    const isInter = el.matches('button, a[href], input, select, textarea, [role="button"]');
    if (!ownText && !isInter) continue;
    if (seen.has(el)) continue;
    seen.add(el);
    const c = cs(el);
    const r = el.getBoundingClientRect();
    const col = parseRGBA(c.color) || [0, 0, 0, 1];
    const bg = effBg(el);
    items.push({
      desc: desc(el),
      text: (ownText || (el.textContent || '').trim().replace(/\s+/g, ' ')).slice(0, 40),
      fs: Math.round(parseFloat(c.fontSize) * 10) / 10,
      fw: parseInt(c.fontWeight, 10) || 400,
      color: col,
      bg: bg.bg, bgA: Math.round(bg.bgA * 100) / 100, grad: bg.grad,
      rect: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) },
      inter: isInter,
      placeholder: el.tagName === 'INPUT' ? (el.getAttribute('placeholder') || '') : '',
    });
  }
  return { items, vw, vh };
};

/* スクリーンショットをページ内に読み込み、要素の内側の縁ピクセルから
   「実際に描かれた背景色」の中央値を推定する */
const LOAD_SHOT_JS = async (b64) => {
  const img = new Image();
  img.src = 'data:image/png;base64,' + b64;
  await img.decode();
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  window.__rbShot = { g, w: img.width, h: img.height, scale: img.width / window.innerWidth };
  return { w: img.width, h: img.height };
};
const SAMPLE_JS = (rects) => {
  const S = window.__rbShot;
  if (!S) return rects.map(() => null);
  const med = (arr) => { arr.sort((a, b) => a - b); return arr[Math.floor(arr.length / 2)]; };
  return rects.map((r) => {
    const rx0 = Math.max(0, Math.floor(r.x * S.scale)), ry0 = Math.max(0, Math.floor(r.y * S.scale));
    const rx1 = Math.min(S.w - 1, Math.ceil((r.x + r.w) * S.scale)), ry1 = Math.min(S.h - 1, Math.ceil((r.y + r.h) * S.scale));
    if (rx1 - rx0 < 4 || ry1 - ry0 < 4) return null;
    /* 枠線(このゲームは2pxの濃色ボーダーが多い)を避けるため、縁から少し
       内側に入った矩形の周囲を集める。文字の線も縁までは届きにくい */
    const inset = Math.max(1, Math.min(Math.round(3 * S.scale), Math.floor(Math.min(rx1 - rx0, ry1 - ry0) * 0.25)));
    const x0 = rx0 + inset, x1 = rx1 - inset, y0 = ry0 + inset, y1 = ry1 - inset;
    if (x1 - x0 < 1 || y1 - y0 < 1) return null;
    const pts = [];
    const step = Math.max(1, Math.floor(Math.min(x1 - x0, y1 - y0) / 24)) || 1;
    for (let x = x0; x <= x1; x += step) { pts.push([x, y0]); pts.push([x, y1]); }
    for (let y = y0; y <= y1; y += step) { pts.push([x0, y]); pts.push([x1, y]); }
    if (!pts.length) return null;
    const rs = [], gs = [], bs = [];
    for (const [x, y] of pts) {
      const d = S.g.getImageData(x, y, 1, 1).data;
      rs.push(d[0]); gs.push(d[1]); bs.push(d[2]);
    }
    return [med(rs), med(gs), med(bs)];
  });
};

/* ---------- 画面を開く道具 (ui-sweep と同一) ---------- */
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
const CLOSE_ALL_JS = () => {
  const closeIds = ['btn-party-close', 'btn-inventory-close', 'btn-dex-close', 'btn-todo-close', 'btn-cooking-close', 'btn-field-close', 'btn-fishing-tournament-close', 'btn-boss-rush-close', 'pvp-close', 'btn-help-close', 'btn-audio-settings-close', 'btn-generic-confirm-no'];
  let closed = 0;
  for (const id of closeIds) {
    const b = document.getElementById(id);
    if (b && b.offsetParent !== null) { b.click(); closed++; }
  }
  const fest = document.getElementById('festival-modal');
  if (fest && fest.offsetParent !== null) {
    const cb = fest.querySelector('#btn-festival-close, .modal-close, [data-close]');
    if (cb) { cb.click(); closed++; }
  }
  return closed;
};
const waitVisible = async (page, sel, ms = 6000) => {
  try { await page.waitForSelector(sel, { state: 'visible', timeout: ms }); return true; } catch { return false; }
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

/* ---------- コントラスト計算 ---------- */
const lum = ([r, g, b]) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (c1, c2) => {
  const l1 = lum(c1), l2 = lum(c2);
  return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100;
};
const over = (fg, bg) => { /* fg=[r,g,b,a] を bg=[r,g,b] の上に合成 */
  const a = fg[3];
  return [Math.round(fg[0] * a + bg[0] * (1 - a)), Math.round(fg[1] * a + bg[1] * (1 - a)), Math.round(fg[2] * a + bg[2] * (1 - a))];
};

/* ---------- メイン ---------- */
const report = { viewports: {} };

for (const vp of VIEWPORTS) {
  const dir = path.join(OUT, vp.name);
  await mkdir(dir, { recursive: true });
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile,
    serviceWorkers: 'block', reducedMotion: 'reduce',
  });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 }));
    } catch (e) { /* ignore */ }
  });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e).slice(0, 200)));
  const screens = [];

  /* 1画面分を測る: 要素収集 → スクショ → 背景ピクセル推定 → 比の算出 */
  const measure = async (id, name, scopeSel) => {
    for (let i = 0; i < 12; i++) {
      const busy = await page.evaluate(() => !!document.querySelector('#scene-transition-screen.is-active')).catch(() => false);
      if (!busy) break;
      await sleep(400);
    }
    await sleep(650);
    const col = await page.evaluate(COLLECT_JS, scopeSel);
    if (col.missing) { screens.push({ id, name, missing: true, items: [] }); return; }
    const shotBuf = await page.screenshot({ path: path.join(dir, id + '.png') });
    await page.evaluate(LOAD_SHOT_JS, shotBuf.toString('base64'));
    const needSample = col.items.map((it, idx) => (it.bgA < 0.999 || it.grad) ? idx : -1).filter(i => i >= 0);
    let samples = {};
    if (needSample.length) {
      const rects = needSample.map(i => col.items[i].rect);
      const vals = await page.evaluate(SAMPLE_JS, rects);
      needSample.forEach((itemIdx, k) => { samples[itemIdx] = vals[k]; });
    }
    const items = col.items.map((it, idx) => {
      let bgEff = null, bgSrc = null;
      if (it.bgA >= 0.999 && !it.grad) { bgEff = it.bg; bgSrc = 'css'; }
      else if (samples[idx]) {
        /* スクリーンショットの実ピクセルは合成済みの最終色なので、そのまま背景とする */
        bgEff = samples[idx];
        bgSrc = 'pixel';
      }
      const fg = bgEff ? over(it.color, bgEff) : it.color.slice(0, 3);
      const ratio = bgEff ? contrast(fg, bgEff) : null;
      const large = it.fs >= 18 || (it.fs >= 14 && it.fw >= 700);
      const flags = [];
      if (it.fs < 12) flags.push('small-font');
      if (ratio !== null && ratio < (large ? 3.0 : 4.5)) flags.push('low-contrast');
      if (it.inter && (it.rect.w < 40 || it.rect.h < 40)) flags.push(it.rect.w < 32 || it.rect.h < 32 ? 'tap-small' : 'tap-under40');
      return { ...it, bgEff, bgSrc, ratio, large, flags };
    });
    screens.push({ id, name, items });
  };

  try {
    await page.goto(BASE + 'index.html', { waitUntil: 'load', timeout: 120000 });

    if (!ONLY || ONLY.includes('title')) {
      await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 60000 });
      await measure('title', 'タイトル画面', '#title-screen');
    } else {
      await page.waitForSelector('#btn-title-new, #btn-appearance-start', { state: 'visible', timeout: 60000 });
    }
    if (await page.isVisible('#btn-title-new') && !(await page.isVisible('#btn-appearance-start'))) {
      await page.evaluate(() => document.getElementById('btn-title-new').click());
      await page.waitForSelector('#btn-appearance-start', { state: 'visible', timeout: 30000 });
    }
    if (!ONLY || ONLY.includes('appearance')) await measure('appearance', '見た目選択', '#appearance-modal');
    await page.evaluate(() => document.getElementById('btn-appearance-start').click());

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

    const bonusVisible = await page.evaluate(() => { const m = document.getElementById('login-bonus-modal'); return !!m && m.offsetParent !== null; });
    if (bonusVisible) {
      if (!ONLY || ONLY.includes('loginbonus')) await measure('loginbonus', 'ログインボーナス', '#login-bonus-modal');
      await clickIfVisible(page, '#btn-login-bonus-close, #login-bonus-modal .btn');
      await escClose(page);
    }

    const seed = await page.evaluate(SEED_JS);
    if (seed.failed.length) screens.push({ id: '_seed', name: '状態の仕込み失敗', items: [], seedFailed: seed.failed });

    if (!ONLY || ONLY.includes('island')) {
      for (let i = 0; i < 16; i++) {
        const hint = await page.evaluate(() => { const h = document.getElementById('orientation-hint'); return !!h && h.offsetParent !== null && getComputedStyle(h).opacity !== '0'; });
        if (!hint) break;
        await sleep(500);
      }
      await page.evaluate(() => { if (typeof renderIslandWeatherLine === 'function') renderIslandWeatherLine(); });
      await sleep(350);
      await measure('island', '島HUD', '#island-overlay');
    }

    /* ステージ選択 */
    if (!ONLY || ONLY.includes('stageselect')) {
      const opened = await page.evaluate(() => {
        if (typeof openStageSelectScreen !== 'function') return false;
        openStageSelectScreen();
        return true;
      });
      if (opened) {
        await sleep(800);
        await measure('stageselect', 'ステージ選択', '#stage-select-screen');
        await clickIfVisible(page, '#btn-stage-select-exit');
        await sleep(400);
      } else screens.push({ id: 'stageselect', name: 'ステージ選択', missing: true, items: [] });
    }

    /* 各モーダル */
    for (const sc of SCREENS) {
      if (ONLY && !ONLY.includes(sc.id)) continue;
      try {
        await page.evaluate(CLOSE_ALL_JS);
        await escClose(page);
        const opened = await menuClick(sc.openBtn)(page);
        if (opened !== 'clicked') { screens.push({ id: sc.id, name: sc.name, missing: true, items: [], note: opened }); continue; }
        const vis = await waitVisible(page, sc.scope, 10000);
        if (!vis) { screens.push({ id: sc.id, name: sc.name, missing: true, items: [] }); await page.evaluate(CLOSE_ALL_JS); await escClose(page); continue; }
        await measure(sc.id, sc.name, sc.scope);
        if (sc.closeSel) await clickIfVisible(page, sc.closeSel);
        else if (sc.closeFn) await sc.closeFn(page);
        await page.evaluate(CLOSE_ALL_JS);
        await escClose(page);
      } catch (e) {
        screens.push({ id: sc.id, name: sc.name, missing: true, items: [], note: String(e && e.message || e).slice(0, 200) });
        await escClose(page).catch(() => {});
      }
    }

    /* 装備/仲間詳細: パーティ画面からカードを開く */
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
          await measure('equip', '装備/仲間詳細', scopeSel);
        } else screens.push({ id: 'equip', name: '装備/仲間詳細', missing: true, items: [] });
        await clickIfVisible(page, '#btn-party-close');
        await escClose(page);
      } catch (e) {
        screens.push({ id: 'equip', name: '装備/仲間詳細', missing: true, items: [], note: String(e && e.message || e).slice(0, 200) });
      }
    }

    /* 図鑑の詳細 */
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
          if (clickedCell && detailVisible) await measure('dexdetail', '図鑑(詳細)', '#dex-modal');
          else screens.push({ id: 'dexdetail', name: '図鑑(詳細)', missing: true, items: [] });
        } else screens.push({ id: 'dexdetail', name: '図鑑(詳細)', missing: true, items: [] });
        await clickIfVisible(page, '#btn-dex-close');
        await page.evaluate(CLOSE_ALL_JS);
        await escClose(page);
      } catch (e) {
        screens.push({ id: 'dexdetail', name: '図鑑(詳細)', missing: true, items: [], note: String(e && e.message || e).slice(0, 200) });
      }
    }

    /* 確認ダイアログ */
    if (!ONLY || ONLY.includes('confirm')) {
      const opened = await page.evaluate(() => {
        if (typeof window.openConfirmDialog !== 'function') return false;
        return window.openConfirmDialog({ message: 'これは確認ダイアログの読みやすさ確認です。長い文章でも読みにくくならないかを見ています。', yesLabel: 'はい', noLabel: 'いいえ', onYes: () => {} });
      });
      if (opened) {
        await measure('confirm', '確認ダイアログ', '#generic-confirm-panel');
        await clickIfVisible(page, '#btn-generic-confirm-no');
      } else screens.push({ id: 'confirm', name: '確認ダイアログ', missing: true, items: [] });
    }

    /* トースト */
    if (!ONLY || ONLY.includes('toast')) {
      await page.evaluate(() => { if (typeof window.showToast === 'function') window.showToast('トーストの読みやすさ確認です。長いお知らせ文でも読みにくくならないかを見ています。'); });
      await sleep(400);
      await measure('toast', 'トースト', '#toast');
    }

    /* 戦闘: ステージ選択からステージ1へ入り、敵を出して戦闘を開始する */
    if (!ONLY || ONLY.includes('battle')) {
      try {
        await page.evaluate(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
        await sleep(800);
        const clickedStage = await page.evaluate(() => {
          const cand = document.querySelector('#stage-list .stage-item:not(.locked), .stage-item:not(.locked), [data-stage-id="1"], #stage-select-screen button');
          if (!cand) return false;
          cand.click();
          return true;
        });
        if (!clickedStage) throw new Error('ステージのカードが見つからない');
        /* 出発演出と会話を送り切り、迷路に入るまで待つ */
        const tb = Date.now();
        let inMaze = false;
        for (;;) {
          if (Date.now() - tb > 240000) throw new Error('ステージに入れない');
          const s = await page.evaluate(() => ({
            dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
            mode: typeof currentMapMode !== 'undefined' ? currentMapMode : null,
            hasPlayer: typeof player !== 'undefined' && !!player,
          }));
          if (s.dlg) { await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
          if (s.hasPlayer && s.mode && s.mode !== 'island') { inMaze = true; break; }
          await sleep(500);
        }
        if (inMaze) {
          await page.evaluate(() => { spawnEnemy(player.position.x + 2.5, player.position.z, [0]); startBattle(enemies.find(x => x.alive)); });
          const tc = Date.now();
          for (;;) {
            if (Date.now() - tc > 180000) throw new Error('戦闘のコマンドが有効にならない');
            const s = await page.evaluate(() => {
              const b = document.getElementById('btn-normal-atk');
              return { dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false, ready: !!b && b.offsetParent !== null && !b.disabled };
            });
            if (s.dlg) { await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(200); continue; }
            if (s.ready) break;
            await sleep(600);
          }
          await measure('battle', '戦闘', '#battle-overlay');
          /* とくぎパネルも開いて測る */
          await page.evaluate(() => { const b = document.getElementById('btn-skill'); if (b && !b.disabled) b.click(); });
          await sleep(700);
          await measure('battle-skill', '戦闘(とくぎパネル)', '#battle-overlay');
        }
      } catch (e) {
        screens.push({ id: 'battle', name: '戦闘', missing: true, items: [], note: String(e && e.message || e).slice(0, 200) });
      }
    }
  } catch (e) {
    screens.push({ id: '_fatal', name: '実行全体', missing: true, items: [], note: String(e && e.message || e).slice(0, 300) });
  }
  report.viewports[vp.name] = { screens, pageErrors };
  await ctx.close();
}

await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));

/* ---------- サマリ表示 ---------- */
let flagTotal = 0;
for (const [vpn, v] of Object.entries(report.viewports)) {
  console.log(`\n===== ${vpn} =====`);
  for (const sc of v.screens) {
    if (sc.missing) { console.log(`  [${sc.id}] 開けなかった ${sc.note || ''}`); continue; }
    const flagged = sc.items.filter(i => i.flags.length);
    flagTotal += flagged.length;
    console.log(`  [${sc.id}] ${sc.name}: 要素${sc.items.length}件 / 要確認${flagged.length}件`);
    for (const i of flagged) {
      console.log(`    - ${i.flags.join(',')} fs=${i.fs} ratio=${i.ratio} ${i.rect.w}x${i.rect.h} ${i.desc} "${i.text}"`);
    }
  }
  if (v.pageErrors.length) console.log('  pageErrors: ' + v.pageErrors.slice(0, 3).join(' | '));
}
console.log(`\n要確認フラグ合計: ${flagTotal}`);
console.log('詳細: e2e-report/readability/report.json');
await browser.close();
server.close();
