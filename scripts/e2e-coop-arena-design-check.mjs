#!/usr/bin/env node
/* =========================================================
   協力ボス／みんなと対戦 作り直し(一画面一機能) 実ブラウザ確認 (2026/12/12)
   使い方: node scripts/e2e-coop-arena-design-check.mjs [URL] [出力先]
   内容: クラウド通信をスタブ化し、PC(1280x720)とスマホ横持ち(740x360)で
     1) 協力のボス選択(大きな肖像カード)・遊び方・ロビーの各タブ、
        みんなと対戦の各タブ・VS・結果を撮影
     2) 横はみ出し・説明文の切り捨て(ellipsis/非表示)を実測
     3) 一画面に他機能が集まっていないこと、パーティ戦が出ないことを確認
   ========================================================= */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || path.join(ROOT, 'e2e-report', 'coop-arena-design');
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
  // 画面内の実測: 横はみ出しと、説明文の切り捨て/非表示を拾う
  const measure = (modalId) => safeEval((id) => {
    const modal = document.getElementById(id);
    if (!modal || modal.hidden) return { missing: true };
    const box = modal.querySelector('.modal-box') || modal;
    const br = box.getBoundingClientRect();
    const descSel = '.coop-boss-mini,.coop-gimmick-chip span,.coop-format-note,.coop-lobby-lead,.coop-entry-card p,.coop-fighter-skill,.coop-fighter-stats,.arena-p,.arena-lead,.arena-note,.arena-fighter-skill,.arena-fighter-stats,.coop-member-fighters span,.arena-history-row,.arena-reward-label';
    const truncated = [];
    const hiddenDesc = [];
    for (const el of modal.querySelectorAll(descSel)) {
      const text = (el.textContent || '').trim();
      if (!text) continue;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (cs.display === 'none' || r.width === 0) { hiddenDesc.push(`${el.className}:${text.slice(0, 30)}`); continue; }
      // 横方向に内容がはみ出して切り捨てられているか
      if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible') {
        truncated.push(`${el.className}:${text.slice(0, 30)} sw=${el.scrollWidth} cw=${el.clientWidth}`);
      }
    }
    const overflowEls = [];
    for (const el of modal.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      if (r.right > innerWidth + 1 || r.left < -1) overflowEls.push(`${el.className}:${Math.round(r.left)}..${Math.round(r.right)}`);
      if (overflowEls.length > 5) break;
    }
    return {
      missing: false,
      box: { left: Math.round(br.left), right: Math.round(br.right), top: Math.round(br.top), bottom: Math.round(br.bottom), width: Math.round(br.width), height: Math.round(br.height) },
      viewport: { w: innerWidth, h: innerHeight },
      docOverflowX: document.documentElement.scrollWidth > innerWidth + 1,
      truncated, hiddenDesc, overflowEls,
      text: modal.textContent.replace(/\s+/g, ' '),
    };
  }, modalId);
  const assertLayout = async (name, modalId) => {
    const m = await measure(modalId);
    check(`${label}:${name}-exists`, !m.missing);
    if (m.missing) return m;
    check(`${label}:${name}-no-h-overflow`, !m.docOverflowX && m.overflowEls.length === 0 && m.box.left >= -1 && m.box.right <= m.viewport.w + 1,
      `box=${JSON.stringify(m.box)} vp=${JSON.stringify(m.viewport)} els=${m.overflowEls.join('/')}`);
    check(`${label}:${name}-desc-not-truncated`, m.truncated.length === 0, m.truncated.join(' / '));
    check(`${label}:${name}-desc-not-hidden`, m.hiddenDesc.length === 0, m.hiddenDesc.join(' / '));
    return m;
  };

  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
    await waitFor('ゲーム読み込み', () => typeof onlineOpenArena === 'function' && window.CoopBattle && typeof ENEMY_TYPES !== 'undefined' && ENEMY_TYPES.length > 0, 420000);

    await safeEval(() => {
      const st = (window.STAGES || []).find(s => s.no === 5);
      if (st) st.unlocked = true;
      if (typeof storyFlags !== 'undefined') { storyFlags.arenaFirstGuideChoice = true; storyFlags.coopFirstGuideChoice = true; }
      const types = window.ENEMY_TYPES || [];
      const mk = (name, level) => {
        const t = types.find(x => x && x.name === name);
        if (!t) return null;
        const hp = t.baseHp || 100;
        return { type: t, typeRef: t, name: t.name, level, exp: 0, hp, maxHp: hp, mp: 40, maxMp: 40, atk: t.atk, spd: t.spd || 10, element: t.element, rarity: t.rarity || 1, equips: { 頭: null, 服: null, 足: null }, isTrainer: false };
      };
      const extra = [mk('いちごスライム', 21), mk('マスクメロン将軍', 25), mk('チョコドロップ', 20)].filter(Boolean);
      if (typeof party !== 'undefined') { party.length = 0; party.push(...extra); }
      if (window.TRAINER) { window.TRAINER.level = 21; window.TRAINER.spd = 30; window.TRAINER.hp = window.TRAINER.maxHp || 158; }
      const oppParty = JSON.stringify([
        { isTrainer: true, name: '練習トレーナー', element: 'fire', level: 20, maxHp: 485, hp: 485, atk: 30, maxMp: 40, mp: 40, spd: 12 },
        { typeName: 'いちごスライム', name: 'いちごスライム', element: 'water', level: 20, maxHp: 287, hp: 287, atk: 30, maxMp: 40, mp: 40, spd: 8 },
        { typeName: 'たい焼き忍者', name: 'たい焼き忍者', element: 'fire', level: 20, maxHp: 248, hp: 248, atk: 38, maxMp: 40, mp: 40, spd: 15 },
        { typeName: 'チョコドロップ', name: 'チョコドロップ', element: 'dark', level: 20, maxHp: 141, hp: 141, atk: 35, maxMp: 40, mp: 40, spd: 6 },
      ]);
      window.CloudSave = {
        isReady: () => true,
        deviceId: () => 'e2e-design-device',
        playerId: () => 'e2e-me',
        api: async (method, p) => {
          if (p.includes('/arena/me')) return { status: 200, body: { wins: 7, losses: 3, registered: true, eligible: true } };
          if (p.includes('/arena/opponent')) return { status: 200, body: { matchId: 'm-1', opponentName: 'れんしゅう相手20', partyJson: oppParty } };
          if (p.includes('/arena/ranking')) return { status: 200, body: { ranking: [
            { playerId: 'p1', displayName: 'つよいひと', wins: 30, losses: 2 },
            { playerId: 'e2e-me', displayName: 'あなた', wins: 7, losses: 3 },
            { playerId: 'p3', displayName: 'がんばるひと', wins: 5, losses: 5 },
          ] } };
          if (p.includes('/arena/history')) return { status: 200, body: { history: [
            { defender: false, opponentName: 'れんしゅう相手20', won: true, reportedAt: Date.now() - 3600000 },
            { defender: true, opponentName: 'ともだち', won: false, reportedAt: Date.now() - 86400000 },
          ] } };
          if (p.includes('/arena/rewards')) return { status: 200, body: {
            totalWins: 7, nextMilestoneWins: 9, winsToNext: 2,
            milestones: [3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36, 39, 42, 45, 48, 50].map(w => ({
              milestoneWins: w, label: w === 9 ? 'コイン2000' : w === 12 ? '家具' : w === 15 ? 'ダイヤ10' : `コイン${w*100}`, reached: 7 >= w, claimed: 7 >= w,
            })),
          } };
          if (p.includes('/arena/results')) return { status: 200, body: { rewardCoins: 300, wins: 8, losses: 3 } };
          if (p.includes('/arena/bot-parties')) return { status: 200, body: { candidates: [
            { key: 'mine', displayName: 'あなたの登録編成', levelTotal: 87, mine: true, partyJson: oppParty },
            { key: 'p9', displayName: 'ともだち', levelTotal: 80, mine: false, partyJson: oppParty },
          ] } };
          return { status: 200, body: {} };
        },
      };
    });

    const coopTab = (key) => safeEval((k) => {
      [...document.querySelectorAll('#coop-modal .coop-screen-tab')].find(b => b.dataset.tabKey === k)?.click();
    }, key);
    const arenaTab = (key) => safeEval((k) => {
      [...document.querySelectorAll('#arena-modal .arena-screen-tab')].find(b => b.dataset.tabKey === k)?.click();
    }, key);

    // ---- 協力入口・画面1: ボス選択(大きな肖像カードだけ) ----
    await safeEval(() => { window.CoopBattle.openLobby(); });
    await waitFor('ボス選択画面', () => document.querySelectorAll('.coop-boss-card').length === 4);
    await sleep(600);
    const entry = await assertLayout('coop-boss-select', 'coop-modal');
    check(`${label}:coop-boss-select-no-party-format`, !entry.text.includes('パーティ戦'));
    check(`${label}:coop-boss-select-one-function`, await safeEval(() =>
      document.querySelectorAll('.coop-entry-card').length === 0
      && document.querySelectorAll('.coop-boss-portrait').length === 4));
    const portraitSize = await safeEval(() => {
      const r = document.querySelector('.coop-boss-portrait').getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    });
    check(`${label}:coop-boss-portrait-large`, portraitSize.w >= 140 && portraitSize.h >= 60, JSON.stringify(portraitSize));
    await shot('coop-boss-select');

    // ---- 協力入口・画面2: 遊び方 ----
    await safeEval(() => { document.querySelector('.coop-entry-next-btn')?.click(); });
    await waitFor('遊び方画面', () => !!document.querySelector('.coop-solo-btn'));
    await sleep(400);
    await assertLayout('coop-play', 'coop-modal');
    check(`${label}:coop-play-one-function`, await safeEval(() =>
      document.querySelectorAll('.coop-boss-card').length === 0
      && document.querySelectorAll('.coop-entry-card').length === 3));
    await shot('coop-play');

    // ---- 協力ロビー(1人挑戦): タブごとに1機能 ----
    await safeEval(() => { document.querySelector('.coop-solo-btn')?.click(); });
    await waitFor('協力ロビー', () => !!document.querySelector('.coop-start-btn'));
    await sleep(600);
    const lobby = await assertLayout('coop-lobby-pick', 'coop-modal');
    check(`${label}:coop-lobby-no-party-format`, !lobby.text.includes('パーティ戦') && await safeEval(() => document.querySelectorAll('.coop-segment-btn').length === 0));
    check(`${label}:coop-lobby-single`, await safeEval(() => window.CoopBattle._session().format === 'single' && window.CoopBattle._session().readyFighters.m1.length === 1));
    check(`${label}:coop-lobby-one-function`, await safeEval(() =>
      document.querySelectorAll('#coop-modal .coop-lobby-section').length === 1
      && document.querySelectorAll('#coop-modal .coop-screen-tab').length === 4));
    await shot('coop-lobby-pick');
    await coopTab('members');
    await sleep(400);
    await assertLayout('coop-lobby-members', 'coop-modal');
    await shot('coop-lobby-members');
    await coopTab('boss');
    await sleep(400);
    await assertLayout('coop-lobby-boss', 'coop-modal');
    await shot('coop-lobby-boss');
    // ボット候補まで開いて実測
    await coopTab('bots');
    await sleep(300);
    await safeEval(() => { [...document.querySelectorAll('#coop-modal button')].find(b => b.textContent.includes('ボット候補を取得'))?.click(); });
    await waitFor('ボット候補取得', () => [...document.querySelectorAll('#coop-modal button')].some(b => b.textContent.includes('ボット候補を見る')));
    await safeEval(() => { [...document.querySelectorAll('#coop-modal button')].find(b => b.textContent.includes('ボット候補を見る'))?.click(); });
    await sleep(400);
    await assertLayout('coop-lobby-bots', 'coop-modal');
    await shot('coop-lobby-bots');
    await safeEval(() => { window.CoopBattle._close(); });

    // ---- みんなと対戦 入口 ----
    await safeEval(() => { onlineOpenArena(); });
    await waitFor('アリーナホーム', () => {
      const m = document.getElementById('arena-modal');
      return !!m && m.hidden === false && [...m.querySelectorAll('button')].some(b => b.textContent === '対戦相手を探す');
    });
    await sleep(800);
    await assertLayout('arena-battle', 'arena-modal');
    check(`${label}:arena-battle-one-function`, await safeEval(() =>
      document.querySelectorAll('#arena-modal .arena-section').length === 1
      && document.querySelectorAll('#arena-modal .arena-screen-tab').length === 5));
    await shot('arena-battle');
    for (const [key, waitSel] of [['party', '.arena-register-btn'], ['rewards', '.arena-reward-next'], ['ranking', '.arena-ranking'], ['history', '.arena-history']]) {
      await arenaTab(key);
      await waitFor(`アリーナ-${key}`, (sel) => !!document.querySelector(`#arena-modal ${sel}`), 60000, waitSel).catch(() => {});
      await sleep(500);
      await assertLayout(`arena-${key}`, 'arena-modal');
      await shot(`arena-${key}`);
    }
    await arenaTab('battle');
    await waitFor('アリーナ対戦画面', () => [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '対戦相手を探す'));
    await sleep(400);

    // ---- VS画面 ----
    await safeEval(() => {
      window.__introAdvance = null;
      const orig = window.setTimeout;
      window.__origSetTimeout = orig;
      window.setTimeout = (fn, ms, ...a) => {
        if (ms === 1600) { window.__introAdvance = () => fn(...a); return -1; }
        return orig(fn, ms, ...a);
      };
    });
    await safeEval(() => { [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '対戦相手を探す')?.click(); });
    await waitFor('登場演出', () => {
      const el = document.getElementById('arena-found');
      return !!el && el.textContent.includes('相手が見つかりました');
    }, 120000);
    await sleep(400);
    await assertLayout('arena-found', 'arena-modal');
    await shot('arena-found');
    await safeEval(() => {
      if (window.__origSetTimeout) window.setTimeout = window.__origSetTimeout;
      document.getElementById('arena-found')?.click();
    });
    await waitFor('VS画面', () => [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '戦う'));
    await sleep(500);
    await assertLayout('arena-vs', 'arena-modal');
    await shot('arena-vs');
    await safeEval(() => { const b = document.getElementById('arena-body'); if (b) b.scrollTop = b.scrollHeight; });
    await sleep(300);
    await shot('arena-vs-bottom');

    // ---- 結果画面(戦う→勝利コールバック経由) ----
    await safeEval(() => {
      window.__realStartBattle = window.startBattle;
      window.startBattle = () => {};
      [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '戦う')?.click();
    });
    await sleep(500);
    await safeEval(() => {
      window.startBattle = window.__realStartBattle;
      window.__realEndBattle = window.endBattle;
      window.__realOpenIsland = window.openIslandOverlay;
      window.__realPopups = window.showPostBattlePopups;
      window.endBattle = () => {};
      window.openIslandOverlay = () => {};
      window.showPostBattlePopups = (fn) => fn();
      if (typeof window.onArenaBattleVictory === 'function') window.onArenaBattleVictory({});
    });
    await waitFor('結果画面', () => !!document.querySelector('.arena-result-title'), 60000);
    await sleep(600);
    await assertLayout('arena-result', 'arena-modal');
    await shot('arena-result');
    await safeEval(() => {
      window.endBattle = window.__realEndBattle;
      window.openIslandOverlay = window.__realOpenIsland;
      window.showPostBattlePopups = window.__realPopups;
    });
  } finally {
    await browser.close().catch(() => {});
  }
}

await runViewport('pc1280x720', { width: 1280, height: 720 });
await runViewport('phone740x360', { width: 740, height: 360 });
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed, shots in ${OUT}`);
process.exit(failed.length ? 1 : 0);
