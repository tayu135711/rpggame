#!/usr/bin/env node
/* =========================================================
   みんなと対戦 VS画面のずれ・登場演出 実ブラウザ確認 (2026/12/10 追加)
   使い方: node scripts/e2e-arena-vs-check.mjs [URL] [出力先]
   内容: ゲームを読み込み、クラウド通信をスタブ化してアリーナを開き、
     1) 相手が決まった瞬間に登場演出（相手が見つかりました）が出る
     2) タップでVS画面へ進み、両列の先頭カードの上端がそろう
     3) 戦う/やめるが中央に並ぶ
     4) 戦闘開始で登場演出が二重に出ない
     5) 人数が違う相手（3体・主人公なし）でも崩れない
     6) 登場演出が1〜2秒で自動で進む
   PC(1100x640)とスマホ横持ち(844x390)の両方で確認する。
   ========================================================= */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.argv[2] || 'https://tayu135711.github.io/kuutabi/';
const OUT = process.argv[3] || path.join(ROOT, 'e2e-report', 'arena-vs');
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
    try {
      // locator.screenshot は安定待ちで詰まるため、CDPで直接撮る
      const rect = await safeEval(() => {
        const el = document.getElementById('arena-modal');
        if (!el || el.hidden) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: Math.min(r.width, innerWidth), height: Math.min(r.height, innerHeight) };
      });
      const cdp = await ctx.newCDPSession(page);
      const res = await cdp.send('Page.captureScreenshot', {
        format: 'png',
        clip: rect && rect.width > 10 ? { ...rect, scale: 1 } : undefined,
        captureBeyondViewport: false,
      });
      await writeFile(path.join(OUT, `${label}-${name}.png`), Buffer.from(res.data, 'base64'));
      await cdp.detach().catch(() => {});
    } catch (e) { console.log(`(screenshot ${name} skipped: ${String(e && e.message || e).slice(0, 60)})`); }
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
  const waitFor = async (desc, fn, ms = 120000) => {
    const t0 = Date.now();
    for (;;) {
      if (await safeEval(fn)) return true;
      if (Date.now() - t0 > ms) throw new Error(`timeout: ${desc}`);
      await sleep(300);
    }
  };

  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 });
    // ゲームのスクリプトが読み込まれるまで待つ（タイトル操作はしない）
    await waitFor('ゲーム読み込み', () => typeof onlineOpenArena === 'function' && typeof ENEMY_TYPES !== 'undefined' && ENEMY_TYPES.length > 0, 420000);

    const prepared = await safeEval(() => {
      const st = (window.STAGES || []).find(s => s.no === 5);
      if (st) st.unlocked = true;
      if (typeof storyFlags !== 'undefined') storyFlags.arenaFirstGuideChoice = true;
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
      window.__vsScenario = 'four';
      window.CloudSave = {
        isReady: () => true,
        deviceId: () => 'e2e-arena-vs-device',
        playerId: () => 'e2e-me',
        api: async (method, p) => {
          if (p.includes('/arena/me')) return { status: 200, body: { wins: 2, losses: 1, registered: true, eligible: true } };
          if (p.includes('/arena/opponent')) {
            if (window.__vsScenario === 'three') {
              return { status: 200, body: { matchId: 'm-3', opponentName: 'れんしゅう相手20', partyJson: JSON.stringify([
                { typeName: 'いちごスライム', name: 'いちごスライム', element: 'water', level: 20, maxHp: 287, hp: 287, atk: 30, maxMp: 40, mp: 40, spd: 8 },
                { typeName: 'チョコドロップ', name: 'チョコドロップ', element: 'dark', level: 20, maxHp: 141, hp: 141, atk: 35, maxMp: 40, mp: 40, spd: 6 },
                { typeName: 'マスクメロン将軍', name: 'マスクメロン将軍', element: 'nature', level: 20, maxHp: 182, hp: 182, atk: 33, maxMp: 40, mp: 40, spd: 7 },
              ]) } };
            }
            return { status: 200, body: { matchId: 'm-4', opponentName: 'れんしゅう相手20', partyJson: JSON.stringify([
              { isTrainer: true, name: '練習トレーナー', element: 'fire', level: 20, maxHp: 485, hp: 485, atk: 30, maxMp: 40, mp: 40, spd: 12 },
              { typeName: 'いちごスライム', name: 'いちごスライム', element: 'water', level: 20, maxHp: 287, hp: 287, atk: 30, maxMp: 40, mp: 40, spd: 8 },
              { typeName: 'たい焼き忍者', name: 'たい焼き忍者', element: 'fire', level: 20, maxHp: 248, hp: 248, atk: 38, maxMp: 40, mp: 40, spd: 15 },
              { typeName: 'チョコドロップ', name: 'チョコドロップ', element: 'dark', level: 20, maxHp: 141, hp: 141, atk: 35, maxMp: 40, mp: 40, spd: 6 },
            ]) } };
          }
          if (p.includes('/arena/ranking')) return { status: 200, body: { ranking: [] } };
          if (p.includes('/arena/history')) return { status: 200, body: { history: [] } };
          return { status: 200, body: {} };
        },
      };
      return typeof party !== 'undefined' && party.length === 3;
    });
    check(`${label}:prepared`, prepared === true);

    await safeEval(() => { onlineOpenArena(); });
    await waitFor('アリーナホーム', () => {
      const m = document.getElementById('arena-modal');
      return !!m && m.hidden === false && [...m.querySelectorAll('button')].some(b => b.textContent === '対戦相手を探す');
    });

    // 相手を探す → 登場演出（撮影のため、演出の自動進行タイマー(1600ms)は実行せず控える）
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
    let introText = '';
    {
      const t0 = Date.now();
      for (;;) {
        introText = await safeEval(() => {
          const el = document.getElementById('arena-found');
          return el && el.textContent.includes('相手が見つかりました') ? el.textContent : '';
        });
        if (introText) break;
        if (Date.now() - t0 > 120000) throw new Error('登場演出が出ない');
        await sleep(150);
      }
    }
    check(`${label}:found-intro`, introText.includes('れんしゅう相手20の編成') && introText.includes('Lv合計 80') && (introText.includes('先攻：あなた') || introText.includes('先攻：相手')), introText.replace(/\s+/g, ' ').slice(0, 120));
    const introMineFirst = introText.includes('先攻：あなた');
    await shot('found-intro');

    // タップでVS画面へ
    await safeEval(() => {
      if (window.__origSetTimeout) window.setTimeout = window.__origSetTimeout;
      document.getElementById('arena-found')?.click();
    });
    await waitFor('VS画面', () => [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '戦う'));
    const vsState = await safeEval(() => {
      const opp = document.querySelector('.arena-vs-opponent .arena-fighter-card');
      const mine = document.querySelector('.arena-vs-mine .arena-fighter-card');
      const actions = document.querySelector('.arena-actions');
      const fight = document.querySelector('.arena-fight-btn');
      const box = document.querySelector('.arena-box');
      const fr = fight ? fight.getBoundingClientRect() : null;
      const br = box ? box.getBoundingClientRect() : null;
      return {
        oppTop: opp ? opp.getBoundingClientRect().top : null,
        myTop: mine ? mine.getBoundingClientRect().top : null,
        oppCards: document.querySelectorAll('.arena-vs-opponent .arena-fighter-card').length,
        myCards: document.querySelectorAll('.arena-vs-mine .arena-fighter-card').length,
        justify: actions ? getComputedStyle(actions).justifyContent : '',
        fightCenterDelta: (fr && br) ? Math.abs((fr.left + fr.width / 2) - (br.left + br.width / 2)) : null,
        oppBadge: document.querySelector('.arena-vs-opponent .arena-vs-firstmove')?.textContent || '',
        myBadge: document.querySelector('.arena-vs-mine .arena-vs-firstmove')?.textContent || '',
      };
    });
    check(`${label}:vs-tops-aligned`, vsState.oppTop !== null && vsState.myTop !== null && Math.abs(vsState.oppTop - vsState.myTop) <= 2, `${vsState.oppTop} vs ${vsState.myTop}`);
    check(`${label}:vs-cards`, vsState.oppCards === 4 && vsState.myCards === 4, `${vsState.oppCards} vs ${vsState.myCards}`);
    check(`${label}:vs-badges-match-intro`, vsState.myBadge === (introMineFirst ? '先攻' : '後攻') && vsState.oppBadge === (introMineFirst ? '後攻' : '先攻'), `${vsState.myBadge}/${vsState.oppBadge} introMineFirst=${introMineFirst}`);
    check(`${label}:actions-centered`, vsState.justify === 'center' && vsState.fightCenterDelta !== null && vsState.fightCenterDelta < 80, `justify=${vsState.justify} delta=${vsState.fightCenterDelta}`);
    await shot('vs-screen');
    await safeEval(() => {
      const box = document.querySelector('.arena-box');
      if (box) box.scrollTop = box.scrollHeight;
    });
    await sleep(300);
    await shot('vs-screen-buttons');

    // 戦う → 戦闘開始で登場演出が二重に出ない
    await safeEval(() => {
      window.__arenaSeed = null;
      window.__realStartBattle = window.startBattle;
      window.startBattle = (seed) => { window.__arenaSeed = seed; };
    });
    await safeEval(() => { [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '戦う')?.click(); });
    await waitFor('戦闘開始', () => !!window.__arenaSeed);
    await sleep(400);
    const battleState = await safeEval(() => ({
      seed: !!window.__arenaSeed,
      found: !!document.getElementById('arena-found'),
      entrance: !!document.getElementById('arena-entrance'),
    }));
    check(`${label}:no-double-entrance`, battleState.seed && !battleState.found && !battleState.entrance, JSON.stringify(battleState));
    await safeEval(() => { window.startBattle = window.__realStartBattle; });

    // 人数が違う相手(3体・主人公なし): 自動でVS画面へ進み、崩れない
    await safeEval(() => {
      window.__vsScenario = 'three';
      // 演出の表示時間はページ内の時計で測る(CDP往復の遅延に影響されない)
      window.__introTiming = { foundAt: 0, vsAt: 0 };
      const obs = new MutationObserver(() => {
        const t = window.__introTiming;
        if (!t.foundAt && document.getElementById('arena-found')) t.foundAt = performance.now();
        if (!t.vsAt && [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '戦う')) { t.vsAt = performance.now(); obs.disconnect(); }
      });
      obs.observe(document.body, { childList: true, subtree: true });
      onlineOpenArena();
    });
    await waitFor('アリーナホーム2', () => [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '対戦相手を探す'));
    await safeEval(() => { [...document.querySelectorAll('#arena-modal button')].find(b => b.textContent === '対戦相手を探す')?.click(); });
    await waitFor('VS画面2(自動進行)', () => [...document.querySelectorAll('#arena-modal button')].some(b => b.textContent === '戦う'), 180000);
    const timing = await safeEval(() => window.__introTiming || { foundAt: 0, vsAt: 0 });
    const autoMs = timing.vsAt && timing.foundAt ? Math.round(timing.vsAt - timing.foundAt) : -1;
    // 表示時間そのもの(1600ms)はJSDOMテストで実測する。ここでは自動で進んだことを確認する
    // (ヘッドレス環境では描画負荷でタイマーが遅れるため上限は見ない)
    check(`${label}:intro-auto-advance`, autoMs >= 1200, `${autoMs}ms`);
    const vs2 = await safeEval(() => {
      const opp = document.querySelector('.arena-vs-opponent .arena-fighter-card');
      const mine = document.querySelector('.arena-vs-mine .arena-fighter-card');
      return {
        oppTop: opp ? opp.getBoundingClientRect().top : null,
        myTop: mine ? mine.getBoundingClientRect().top : null,
        oppCards: document.querySelectorAll('.arena-vs-opponent .arena-fighter-card').length,
        myCards: document.querySelectorAll('.arena-vs-mine .arena-fighter-card').length,
      };
    });
    check(`${label}:vs-3v3-aligned`, vs2.oppCards === 3 && vs2.myCards === 3 && Math.abs(vs2.oppTop - vs2.myTop) <= 2, JSON.stringify(vs2));
    await shot('vs-screen-3v3');
  } catch (e) {
    check(`${label}:script-completed`, false, String(e && e.message || e));
    await shot('error').catch(() => {});
  } finally {
    await browser.close().catch(() => {});
  }
}

try {
  await runViewport('pc', { width: 1100, height: 640 });
  await runViewport('landscape', { width: 844, height: 390 });
} finally {
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
}
const failed = results.filter(r => !r.ok).length;
console.log(`\n結果: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
