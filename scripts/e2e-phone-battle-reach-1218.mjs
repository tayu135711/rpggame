#!/usr/bin/env node
/* スマホ横持ち 740x360 / 740x300 戦闘まわり未到達画面の点検 (2026/12/18)
   もちもの・装備管理・とくぎ/どうぐパネル・対象選択・戦闘メニュー・
   勝利リザルト・レベルアップ・ゲームオーバー・フォークなぞり。
   別セーブ(present-growth-save.json)で開き、購入・受け取り・進行変更はしない。
   使い方: npm run build && node scripts/e2e-phone-battle-reach-1218.mjs
   出力: PHONE_AUDIT_OUT (既定 e2e-report/phone-battle-reach-1218/) */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = process.env.PHONE_AUDIT_OUT || path.join(ROOT, 'e2e-report', 'phone-battle-reach-1218');
const { chromium } = await import('playwright-core');
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません'); process.exit(2); }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.bin': 'application/octet-stream', '.mp3': 'audio/mpeg', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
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
await mkdir(OUT, { recursive: true });
const results = [];
const log = (id, detail) => { results.push({ id, detail }); console.log(`[${id}] ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`); };

const template = JSON.parse(await readFile(path.join(ROOT, '..', 'present-growth-save.json'), 'utf8'));
const save = structuredClone(template);
// 装備・もちものが見えるよう、所持装備と消耗品を別セーブ側だけに足す
save.party = [{ typeName: '毒きのこ', evolved: false, hp: 90, maxHp: 106, atk: 29, level: 11, exp: 4, rarity: 2, mp: 20, maxMp: 45, equips: { '頭': null, '服': null, '足': null }, freshnessElapsedMs: 3600000, freshnessDecayMult: 1 }];
save.box = [];

const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const browser = await chromium.launch({ executablePath: existsSync(CHROME) ? CHROME : undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
const ctx = await browser.newContext({ viewport: { width: 740, height: 360 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
await ctx.addInitScript((saveJson) => {
  try {
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 }));
    localStorage.setItem('capture_rpg_save_v1', saveJson);
    if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('stub'));
  } catch (e) { /* noop */ }
}, JSON.stringify(save));
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 200)));
await page.route('**/*.mp3', (r) => r.abort());
const ev = (fn, arg) => page.evaluate(fn, arg).catch((e) => ({ __err: String(e).slice(0, 200) }));

// 画面計測: ルート内の見えている操作対象・文字・はみ出し・スクロール
const measure = (rootSel) => ev((sel) => {
  const root = sel ? document.querySelector(sel) : document.body;
  if (!root) return { missing: sel };
  const vis = (el) => {
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05;
  };
  const interactives = [...root.querySelectorAll('button, [role="button"], a, input, select, .enemy-target-chip, .ally-card')]
    .filter(vis).map((el) => {
      const r = el.getBoundingClientRect();
      return { t: (el.textContent || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 24), w: Math.round(r.width), h: Math.round(r.height),
        x: Math.round(r.left), y: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom),
        fs: parseFloat(getComputedStyle(el).fontSize) };
    });
  const smallTap = interactives.filter(i => i.h < 36 || i.w < 36);
  const offscreen = interactives.filter(i => i.x < -1 || i.y < -1 || i.r > innerWidth + 1 || i.b > innerHeight + 1);
  const texts = [...root.querySelectorAll('*')].filter(el => vis(el) && el.children.length === 0 && (el.textContent || '').trim())
    .map(el => parseFloat(getComputedStyle(el).fontSize));
  const scrollables = [...root.querySelectorAll('*')].filter(el => vis(el) && el.scrollHeight > el.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(el).overflowY))
    .map(el => ({ cls: (el.className || '').toString().slice(0, 40), id: el.id, sh: el.scrollHeight, ch: el.clientHeight }));
  const rr = root.getBoundingClientRect();
  return {
    vw: innerWidth, vh: innerHeight,
    rootRect: { x: Math.round(rr.left), y: Math.round(rr.top), r: Math.round(rr.right), b: Math.round(rr.bottom), w: Math.round(rr.width), h: Math.round(rr.height) },
    rootInView: rr.left >= -1 && rr.top >= -1 && rr.right <= innerWidth + 1 && rr.bottom <= innerHeight + 1,
    tapCount: interactives.length, smallTap, offscreen,
    minFont: texts.length ? Math.min(...texts) : null,
    fontsUnder11: texts.filter(f => f < 11).length,
    scrollables,
    bodyHOverflow: document.documentElement.scrollWidth > innerWidth + 1,
  };
}, rootSel);

async function shotBoth(name, rootSel) {
  for (const h of [360, 300]) {
    await page.setViewportSize({ width: 740, height: h });
    await sleep(700);
    const m = await measure(rootSel);
    log(`${name}-740x${h}`, m);
    await page.screenshot({ path: path.join(OUT, `${name}-740x${h}.png`), timeout: 120000, animations: 'disabled' }).catch(e => log(`${name}-shot-fail`, String(e).slice(0, 120)));
  }
  await page.setViewportSize({ width: 740, height: 360 });
  await sleep(400);
}

// ---- 起動して島へ ----
await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 240000 });
{
  const t0 = Date.now();
  for (;;) {
    const st = await ev(() => ({
      fighters: (typeof window.getAllFighters === 'function') ? window.getAllFighters().length : -1,
      cont: (() => { const el = document.getElementById('btn-title-continue'); return !!el && el.offsetParent !== null; })(),
      tap: (() => { const el = document.getElementById('title-tap-start'); return !!el && el.offsetParent !== null; })(),
    }));
    if (st && st.fighters > 1) break;
    if (st && st.cont) await ev(() => document.getElementById('btn-title-continue').click());
    else if (st && st.tap) await ev(() => document.getElementById('title-tap-start').click());
    if (Date.now() - t0 > 300000) throw new Error('起動タイムアウト ' + JSON.stringify(st));
    await sleep(1500);
  }
}
await sleep(2500);
for (let i = 0; i < 60; i++) {
  const acted = await ev(() => {
    let a = false;
    const lb = document.getElementById('btn-login-bonus-close'); if (lb && lb.offsetParent !== null) { lb.click(); a = true; }
    const dn = document.getElementById('btn-daily-notice-ok'); const dnm = document.getElementById('daily-notice-modal');
    if (dn && dnm && dnm.classList.contains('show')) { dn.click(); a = true; }
    if (typeof dialogueOpen !== 'undefined' && dialogueOpen) {
      const c = document.querySelector('#dialogue-choice-options .dialogue-choice-btn') || document.querySelector('.dialogue-choice-btn');
      if (c) c.click(); else if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
      a = true;
    }
    return a;
  });
  if (!acted) break;
  await sleep(600);
}
log('boot', '島到達');

// 装備所持を足す(別セーブ内のみ・保存しない)
await ev(() => {
  try {
    if (Array.isArray(window.playerEquipInventory) && window.playerEquipInventory.length < 6 && typeof window.createEquipItem === 'function') {
      for (const part of ['頭', '服', '足', '頭', '服', '足']) {
        const it = window.createEquipItem(part, 2);
        if (it) window.playerEquipInventory.push(it);
      }
    }
    if (window.consumables) { window.consumables.healPotion = Math.max(window.consumables.healPotion || 0, 3); }
  } catch (e) { /* noop */ }
});

// ---- もちもの ----
await ev(() => { if (typeof window.openInventoryModal === 'function') window.openInventoryModal(); });
await sleep(1200);
await shotBoth('inventory', '#inventory-modal');
await ev(() => document.getElementById('btn-inventory-close')?.click());
await sleep(600);

// ---- 装備管理(主人公のみ装備可) ----
await ev(() => document.getElementById('btn-open-party')?.click());
await sleep(1000);
await ev(() => { if (typeof window.openEquipManager === 'function') window.openEquipManager(0); });
await sleep(1200);
await shotBoth('equip-manager', '#party-modal');
await ev(() => {
  document.querySelectorAll('button').forEach(b => { if (/とじる|もどる|閉じる/.test(b.textContent) && b.offsetParent !== null) b.click(); });
});
await sleep(600);

// ---- レベルアップ ----
await ev(() => {
  const all = window.getAllFighters();
  const f = all[1] || all[0];
  const result = { fighter: f, startLevel: (f.level || 2) - 1, hpGrow: 4, mpGrow: 2, atkGrow: 1, evolved: false, skillUnlocked: false, learnedSkill: null };
  window.showDenpaStatusModal(f, { levelUpResult: result, isLevelUp: true, pageIndex: 0, totalCount: 1, onDone: () => {} });
});
await sleep(1200);
await shotBoth('levelup', '#denpa-status-modal');
await ev(() => { const m = document.getElementById('denpa-status-modal'); if (m) m.style.display = 'none'; });
await sleep(400);

// ---- フォークなぞり(戦闘外から開くためオーバーレイを body 直下へ) ----
await ev(() => {
  const ov = document.getElementById('finisher-draw-overlay');
  if (ov && ov.parentElement !== document.body) { document.body.appendChild(ov); ov.style.position = 'fixed'; ov.style.inset = '0'; }
  window.showFinisherDrawMinigame(() => {});
});
await sleep(900);
await shotBoth('fork-draw', '#finisher-draw-overlay');
{
  const t0 = Date.now();
  while (Date.now() - t0 < 30000) {
    const closed = await ev(() => !document.getElementById('finisher-draw-overlay').classList.contains('show'));
    if (closed) break;
    await sleep(500);
  }
  log('fork-closed', 'done');
}

if (process.env.PHONE_AUDIT_EARLY_ONLY) { await writeFile(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2)); await browser.close().catch(() => {}); server.close(); console.log('完了(early): ' + OUT); process.exit(0); }
// ---- 戦闘開始 ----
await ev(() => {
  const m = deserializeMonster({ typeName: 'カニマン', hp: 9999, maxHp: 9999, atk: 30, level: 20, exp: 0, rarity: 3, mp: 60, maxMp: 60, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null } }, () => null);
  if (m) { party.length = 0; party.push(m); }
  window.getPlayerFighters().forEach((f) => { f.maxHp = 9999; f.hp = 9999; f.atk = 500; f.mp = 99; f.maxMp = 99; });
  storyFlags.seenTakeoIslandTutorial = true;
  storyFlags.seenTakeoBattlePractice = true;
  storyFlags.seenNutritionTutorial = true;
  for (let i = 1; i <= 20; i++) storyFlags[`welcomed_stage${i}`] = true;
});
await ev(() => { if (typeof closeIslandOverlay === 'function') closeIslandOverlay(); if (typeof reloadCurrentStage === 'function') reloadCurrentStage(1); });
await sleep(3000);
for (let i = 0; i < 30; i++) {
  const s = await ev(() => ({ dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false }));
  if (!s || !s.dlg) break;
  await ev(() => {
    const choice = document.querySelector('#dialogue-choice-options .dialogue-choice-btn') || document.querySelector('.dialogue-choice-btn');
    if (choice) { choice.click(); return; }
    if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
  });
  await sleep(400);
}
await ev(() => {
  const type = ENEMY_TYPES.find((t) => t.name === 'いちごスライム');
  const seedEnemy = { type, hp: 99999, maxHp: 99999, alive: true, isBoss: false, mesh: null, eventGroupSize: 2, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false };
  startBattle(seedEnemy);
});
{
  const t0 = Date.now();
  for (;;) {
    const s = await ev(() => ({
      enemies: (typeof battleState !== 'undefined' && battleState) ? battleState.enemies.length : 0,
      atkReady: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && b.offsetParent !== null && !b.disabled; })(),
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
    }));
    if (s && s.dlg) { await ev(() => { const c = document.querySelector('.dialogue-choice-btn'); if (c) c.click(); else if (window.advanceDialogue) window.advanceDialogue(); }); await sleep(400); continue; }
    if (s && s.enemies === 2 && s.atkReady) break;
    if (Date.now() - t0 > 240000) throw new Error('戦闘開始タイムアウト ' + JSON.stringify(s));
    await sleep(600);
  }
}
await ev(() => {
  battleState.enemies.forEach((e) => { e.hp = 99999; e.maxHp = 99999; e.atk = 1; e.mp = 0; e.maxMp = 0; e.spd = 1; });
  window.getAllFighters().forEach((f) => { f.hp = f.maxHp = 9999; f.atk = 500; f.mp = 99; f.maxMp = 99; });
});
await sleep(1000);
log('battle', 'コマンド選択到達');

// 対象選択(敵チップを含むコマンド画面)
await shotBoth('target-select', '#battle-overlay');

// とくぎパネル
await ev(() => document.getElementById('btn-skill')?.click());
await sleep(1000);
await shotBoth('skill-panel', '#skill-panel');
await ev(() => document.getElementById('btn-skill-close')?.click());
await sleep(600);

// どうぐパネル
await ev(() => document.getElementById('btn-item')?.click());
await sleep(1000);
await shotBoth('item-panel', '#item-panel');
await ev(() => document.getElementById('btn-item-close')?.click());
await sleep(600);

// 戦闘メニュー
await ev(() => document.getElementById('battle-menu-button')?.click());
await sleep(800);
await shotBoth('battle-menu', '#battle-menu-panel');
await ev(() => document.getElementById('btn-battle-menu-close')?.click());
await sleep(600);

// ---- 勝利リザルト: 敵を倒す ----
await ev(() => { battleState.enemies.forEach((e) => { e.hp = 1; }); });
for (let round = 0; round < 6; round++) {
  const st = await ev(() => ({
    victory: (() => { const m = document.getElementById('battle-victory-modal'); return !!m && getComputedStyle(m).display !== 'none' && m.getBoundingClientRect().height > 50; })(),
    atkReady: (() => { const b = document.getElementById('btn-normal-atk'); return !!b && b.offsetParent !== null && !b.disabled; })(),
    dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
  }));
  if (st && st.victory) break;
  if (st && st.dlg) { await ev(() => { const c = document.querySelector('.dialogue-choice-btn'); if (c) c.click(); else if (window.advanceDialogue) window.advanceDialogue(); }); await sleep(500); continue; }
  if (st && st.atkReady) {
    await ev(() => document.getElementById('btn-normal-atk')?.click());
    await sleep(1200);
    // 2人目も攻撃
    await ev(() => { const b = document.getElementById('btn-normal-atk'); if (b && !b.disabled && b.offsetParent !== null) b.click(); });
  }
  await sleep(2500);
}
{
  const t0 = Date.now();
  for (;;) {
    const v = await ev(() => { const m = document.getElementById('battle-victory-modal'); return !!m && getComputedStyle(m).display !== 'none' && m.getBoundingClientRect().height > 50; });
    if (v) break;
    const dlg = await ev(() => typeof dialogueOpen !== 'undefined' ? dialogueOpen : false);
    if (dlg) await ev(() => { const c = document.querySelector('.dialogue-choice-btn'); if (c) c.click(); else if (window.advanceDialogue) window.advanceDialogue(); });
    if (Date.now() - t0 > 180000) { log('victory-timeout', '勝利リザルトに到達できず'); break; }
    await sleep(800);
  }
}
await sleep(1500);
await shotBoth('victory-result', '#battle-victory-modal');
await ev(() => document.getElementById('btn-battle-victory-close')?.click());
await sleep(2000);

// ---- ゲームオーバー(リタイア表示の実関数。高さごとに再表示) ----
for (const h of [360, 300]) {
  await page.setViewportSize({ width: 740, height: h });
  await ev(() => {
    const ov = document.getElementById('game-over-overlay');
    if (ov && ov.parentElement !== document.body) { document.body.appendChild(ov); ov.style.position = 'fixed'; ov.style.inset = '0'; ov.style.zIndex = '99999'; }
    if (typeof window.showRetireGameOver === 'function') window.showRetireGameOver('リタイアした……', () => {});
  });
  await sleep(2600);
  await ev(() => { document.getElementById('game-over-overlay')?.getAnimations({ subtree: true }).forEach(a => { try { a.finish(); } catch (e) {} }); });
  const m = await measure('#game-over-overlay');
  log(`game-over-740x${h}`, m);
  await page.screenshot({ path: path.join(OUT, `game-over-740x${h}.png`), timeout: 120000, animations: 'disabled' }).catch(() => {});
  await sleep(1500);
}

await writeFile(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
await browser.close().catch(() => {});
server.close();
console.log('完了: ' + OUT);
