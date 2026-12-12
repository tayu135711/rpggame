#!/usr/bin/env node
/* =========================================================
   みんなと対戦 表彰台(舞台形式) 実ブラウザ確認 (2026/12/13 作り直し)
   使い方: node scripts/e2e-arena-podium-stage.mjs [URL] [出力先]
   内容: クラウド通信をスタブ化し、PC(1280x720)とスマホ横持ち(740x360)で
     ランキング画面を開いて撮影し、横はみ出し・文字の切り捨て・
     キャラが段の上に立っていること・段の高さの差を実測する。
   ========================================================= */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || path.join(ROOT, 'e2e-report', 'arena-podium-stage');
let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
await mkdir(OUT, { recursive: true });

const results = [];
const check = (id, ok, detail = '') => { results.push({ id, ok, detail }); console.log(`${ok ? '[PASS]' : '[FAIL]'} ${id} ${detail}`); };

async function runViewport(label, viewport) {
  const browser = await chromium.launch({
    headless: !process.env.E2E_HEADED,
    executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
    args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
  });
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const shot = async (name) => {
    const cdp = await ctx.newCDPSession(page);
    const res = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await writeFile(path.join(OUT, `${label}-${name}.png`), Buffer.from(res.data, 'base64'));
    await cdp.detach().catch(() => {});
  };
  const safeEval = async (fn, arg) => {
    for (let i = 0; i < 40; i++) {
      try { return await page.evaluate(fn, arg); }
      catch (e) {
        if (!/destroyed|navigation|context/i.test(String(e && e.message || e))) throw e;
        await sleep(1000);
      }
    }
    throw new Error('evaluate が繰り返し失敗');
  };
  const waitFor = async (desc, fn, ms = 180000, arg) => {
    const t0 = Date.now();
    for (;;) {
      if (await safeEval(fn, arg)) return true;
      if (Date.now() - t0 > ms) throw new Error(`timeout: ${desc}`);
      await sleep(300);
    }
  };

  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
    await waitFor('ゲーム読み込み', () => typeof onlineOpenArena === 'function' && window.CoopBattle && typeof ENEMY_TYPES !== 'undefined' && ENEMY_TYPES.length > 0, 420000);
    await safeEval(() => {
      const st = (window.STAGES || []).find(s => s.no === 5);
      if (st) st.unlocked = true;
      if (typeof storyFlags !== 'undefined') { storyFlags.arenaFirstGuideChoice = true; storyFlags.coopFirstGuideChoice = true; }
      window.CloudSave = {
        isReady: () => true,
        deviceId: () => 'e2e-podium-device',
        playerId: () => 'e2e-me',
        api: async (method, p) => {
          if (p.includes('/arena/me')) return { status: 200, body: { wins: 7, losses: 3, registered: true, eligible: true } };
          if (p.includes('/arena/ranking')) return { status: 200, body: { ranking: [
            { playerId: 'p1', displayName: 'つよいひと', wins: 30, losses: 2 },
            { playerId: 'e2e-me', displayName: 'かけ', wins: 7, losses: 3 },
            { playerId: 'p3', displayName: 'がんばるひと', wins: 5, losses: 5 },
            { playerId: 'p4', displayName: 'よんいのひと', wins: 2, losses: 9 },
          ] } };
          return { status: 200, body: {} };
        },
      };
    });

    await safeEval(() => { onlineOpenArena(); });
    await waitFor('アリーナホーム', () => {
      const m = document.getElementById('arena-modal');
      return !!m && m.hidden === false && [...m.querySelectorAll('button')].some(b => b.textContent === '対戦相手を探す');
    });
    await safeEval(() => {
      [...document.querySelectorAll('#arena-modal .arena-screen-tab')].find(b => b.dataset.tabKey === 'ranking')?.click();
    });
    await waitFor('ランキング表示', () => document.querySelectorAll('#arena-modal .arena-podium-place').length === 3, 60000);
    await sleep(900);

    const m = await safeEval(() => {
      const modal = document.getElementById('arena-modal');
      const podium = modal.querySelector('.arena-ranking-podium');
      const pr = podium.getBoundingClientRect();
      const places = [1, 2, 3].map(i => {
        const place = modal.querySelector(`.arena-podium-place.rank-${i}`);
        const step = place.querySelector('.arena-podium-step');
        const img = place.querySelector('.arena-podium-char');
        const sr = step.getBoundingClientRect();
        const ir = img ? img.getBoundingClientRect() : null;
        return {
          rank: i,
          stepH: Math.round(sr.height), stepTop: Math.round(sr.top),
          img: img ? { w: Math.round(ir.width), h: Math.round(ir.height), bottom: Math.round(ir.bottom), loaded: img.complete && img.naturalWidth > 0 } : null,
          text: place.textContent.replace(/\s+/g, ' ').trim(),
        };
      });
      const overflowEls = [];
      for (const el of modal.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        if (!r.width) continue;
        if (r.right > innerWidth + 1 || r.left < -1) overflowEls.push(`${el.className}:${Math.round(r.left)}..${Math.round(r.right)}`);
        if (overflowEls.length > 5) break;
      }
      const truncated = [];
      for (const el of modal.querySelectorAll('.arena-ranking-name,.arena-ranking-record,.arena-ranking-rank,.arena-ranking-mine')) {
        const cs = getComputedStyle(el);
        if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible') {
          truncated.push(`${el.className}:${el.textContent} sw=${el.scrollWidth} cw=${el.clientWidth}`);
        }
      }
      return {
        podium: { w: Math.round(pr.width), h: Math.round(pr.height), left: Math.round(pr.left), right: Math.round(pr.right) },
        places, overflowEls, truncated,
        docOverflowX: document.documentElement.scrollWidth > innerWidth + 1,
        mineText: (modal.querySelector('.arena-ranking-mine') || {}).textContent || '',
      };
    });
    console.log(label, JSON.stringify(m));
    check(`${label}:podium-no-h-overflow`, !m.docOverflowX && m.overflowEls.length === 0, m.overflowEls.join('/'));
    check(`${label}:podium-text-not-truncated`, m.truncated.length === 0, m.truncated.join(' / '));
    check(`${label}:podium-step-heights`, m.places[0].stepH > m.places[1].stepH && m.places[1].stepH > m.places[2].stepH,
      m.places.map(p => p.stepH).join('>'));
    check(`${label}:podium-chars-standing`, m.places.every(p => p.img && p.img.loaded && p.img.h >= 60
      && p.img.bottom >= p.stepTop - 14 && p.img.bottom <= p.stepTop + 30),
      m.places.map(p => p.img ? `${p.img.w}x${p.img.h}@${p.img.bottom}/${p.stepTop}` : 'none').join(' '));
    check(`${label}:podium-info`, m.places[0].text.includes('つよいひと') && m.places[0].text.includes('勝ち30／負け2')
      && m.mineText.includes('あなたは 2位です'), m.mineText);
    await shot('arena-ranking');
  } finally {
    await browser.close().catch(() => {});
  }
}

await runViewport('pc1280x720', { width: 1280, height: 720 });
await runViewport('phone740x360', { width: 740, height: 360 });
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed, shots in ${OUT}`);
process.exit(failed.length ? 1 : 0);
