#!/usr/bin/env node
/* 協力ボットのレベル帯 実ブラウザ確認 (2026/12/10 追加)
   使い方: node scripts/e2e-coop-bot-band-check.mjs [URL]
   内容: 自分Lv合計86の編成でロビーを開き、ボット候補(Lv合計100/260/360/自分の登録編成)を表示して
     1) 帯の案内(Lv合計41〜131)が出る
     2) Lv合計260・360の「呼ぶ」が押せない(呼べません表示＋理由)
     3) Lv合計100のボットは呼べる
     4) 自分の登録編成は帯外でも呼べる
   出力: e2e-report/coop-bot-band/ にスクリーンショットと report.json */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'e2e-report', 'coop-bot-band');
const BASE = process.argv[2] || 'http://127.0.0.1:4173/';
let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
await mkdir(OUT, { recursive: true });

const results = [];
const check = (id, ok, detail = '') => { results.push({ id, ok, detail }); console.log(`${ok ? '[PASS]' : '[FAIL]'} ${id} ${detail}`); };

const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
await ctx.addInitScript(() => {
  try {
    localStorage.removeItem('capture_rpg_save_v1');
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 }));
  } catch (e) { /* 保存できない環境では既定のまま */ }
});
const page = await ctx.newPage();
const shot = async (name) => { try { await page.screenshot({ path: path.join(OUT, name + '.png'), timeout: 90000 }); } catch (e) { console.log(`(screenshot ${name} skipped: ${String(e && e.message || e).slice(0, 80)})`); } };
const safeEval = async (fn, arg) => {
  for (let i = 0; i < 30; i++) {
    try { return await page.evaluate(fn, arg); }
    catch (e) {
      if (!/destroyed|navigation|context/i.test(String(e && e.message || e))) throw e;
      await sleep(1000);
    }
  }
  throw new Error('evaluate が繰り返し失敗');
};

await page.goto(BASE, { waitUntil: 'commit' });
// タイトル→新規開始→島到達まで待つ
for (let i = 0; i < 60; i++) {
  const ready = await safeEval(() => !!(window.CoopBattle && window.STAGES));
  if (ready) break;
  await sleep(1000);
}
await safeEval(() => {
  const btns = [...document.querySelectorAll('button')];
  const b = btns.find(x => /はじめから|新規|スタート/.test(x.textContent || ''));
  if (b) b.click();
});
for (let i = 0; i < 90; i++) {
  const onIsland = await safeEval(() => {
    const el = document.querySelector('#island-ui, .island-ui, #hud');
    return !!el && el.offsetParent !== null || !!window.TRAINER;
  });
  if (onIsland) break;
  await sleep(1000);
}
await sleep(2000);

// ロビーを開き、テスト用セッションで候補を表示する
const setup = await safeEval(() => {
  window.STAGES.find(s => s.no === 5).unlocked = true;
  const cb = window.CoopBattle;
  cb.openLobby();
  cb._sessionForTest();
  const s = cb._session();
  s.myId = 'm1'; s.hostId = 'm1'; s.members = ['m1'];
  s.readyFighters.m1 = [22, 22, 21, 21].map((lv, i) => cb._snapshot({
    name: `自分${i}`, typeRef: { name: 'チョコドロップ', element: 'dark' }, element: 'dark',
    level: lv, maxHp: 400, hp: 400, atk: 60, maxMp: 30, mp: 30,
  }, 'm1'));
  s.readyAvailable.m1 = 4;
  const mkCand = (key, levelEach, mine, label) => ({
    key, displayName: label, mine: !!mine, levelTotal: levelEach * 4,
    partyJson: JSON.stringify([0, 1, 2, 3].map(i => ({
      name: `${label}-${i}`, typeName: 'チョコドロップ', element: 'dark', level: levelEach,
      maxHp: 300, hp: 300, atk: 40, maxMp: 30, mp: 30,
      skill: { role: 'attack', name: 'テスト技', dmgMult: 1.2, mpCost: 5, effectElement: 'dark', motion: 'smash', desc: 'テスト' },
    }))),
  });
  s.botParties = [
    mkCand('mine', 99, true, '自分の登録編成'),
    mkCand('p100', 25, false, 'れんしゅう相手100'),
    mkCand('p260', 65, false, '強い助っ人260'),
    mkCand('p360', 90, false, '最強助っ人360'),
  ];
  cb._renderLobby();
  return { ownTotal: cb._ownLevelTotal(s) };
});
check('自分のLv合計が86', setup.ownTotal === 86, JSON.stringify(setup));
await sleep(500);
await shot('01-lobby-band');

const lobby = await safeEval(() => {
  const rows = [...document.querySelectorAll('.coop-bot-candidates .coop-bot-row')].map(r => ({
    text: (r.textContent || '').replace(/\s+/g, ' ').trim(),
    btnText: (r.querySelector('button')?.textContent || '').trim(),
    btnDisabled: !!r.querySelector('button')?.disabled,
  }));
  const bodyText = document.body.textContent || '';
  return { rows, hasBandNote: bodyText.includes('Lv合計41〜131'), hasReason: bodyText.includes('レベルが離れているため呼べません') };
});
check('帯の案内(Lv合計41〜131)が出る', lobby.hasBandNote);
check('呼べない理由が出る', lobby.hasReason);
const row260 = lobby.rows.find(r => r.text.includes('強い助っ人260'));
const row360 = lobby.rows.find(r => r.text.includes('最強助っ人360'));
const row100 = lobby.rows.find(r => r.text.includes('れんしゅう相手100'));
const rowMine = lobby.rows.find(r => r.text.includes('自分の登録編成'));
check('Lv合計260は呼べない表示でボタン無効', !!row260 && row260.btnDisabled && row260.btnText === '呼べません', JSON.stringify(row260));
check('Lv合計360は呼べない表示でボタン無効', !!row360 && row360.btnDisabled && row360.btnText === '呼べません', JSON.stringify(row360));
check('Lv合計100は呼べる', !!row100 && !row100.btnDisabled && row100.btnText === '呼ぶ', JSON.stringify(row100));
check('自分の登録編成は呼べる', !!rowMine && !rowMine.btnDisabled, JSON.stringify(rowMine));

// 実クリック: 100を呼ぶ→参加中になる。自分の編成も呼ぶ
await safeEval(() => {
  const rows = [...document.querySelectorAll('.coop-bot-candidates .coop-bot-row')];
  const r = rows.find(x => (x.textContent || '').includes('れんしゅう相手100'));
  r.querySelector('button').click();
});
await sleep(400);
const after100 = await safeEval(() => window.CoopBattle._session().bots.map(b => b.owner));
check('Lv合計100のボットが参加した', after100.join(',') === 'bot:p100', after100.join(','));
await safeEval(() => {
  const rows = [...document.querySelectorAll('.coop-bot-candidates .coop-bot-row')];
  const r = rows.find(x => (x.textContent || '').includes('自分の登録編成'));
  r.querySelector('button').click();
});
await sleep(400);
const afterMine = await safeEval(() => window.CoopBattle._session().bots.map(b => b.owner));
check('自分の登録編成が参加した', afterMine.join(',') === 'bot:p100,bot:mine', afterMine.join(','));
await shot('02-lobby-joined');

const failed = results.filter(r => !r.ok).length;
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results, failed }, null, 2));
console.log(`\n結果: ${results.length - failed} 合格 / ${failed} 失敗`);
await browser.close();
process.exit(failed ? 1 : 0);
