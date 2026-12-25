/*
  周AS(2026/12/25): エンディング・フィナーレ・記念撮影・島帰還の状態遷移
   ・食卓→記念撮影→スタッフロール再生中に島帰還がもう一度呼ばれても、
     会話・写真・ロールが二重に始まらず、帰還後の処理は全員分1回ずつ呼ばれる
     (従来は予約フラグがロールを閉じるまで残るため、二重呼び出しで
      食卓が継ぎ足され、写真の上にロールが開き、先の帰還処理が消えていた)
   ・スタッフロール/記念撮影を二重に開いても、閉じた後の処理は消えない
   ・endingSeen と endingPending が両方立った矛盾セーブは、予約だけ掃除して流さない
   ・見た後の再戦で予約し直しても流れない(数値・報酬・解放条件は不変)
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function makeWorld(storyFlags, opened) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true });
  const win = dom.window;
  const calls = { saves: 0 };
  win.storyFlags = storyFlags || {};
  win.saveGame = () => { calls.saves++; };
  win.playBgm = () => {};
  win.BGM_PATHS = { title: 'audio/title.mp3', island: 'audio/island.mp3' };
  const f = path.join(root, 'js/ending.ts');
  const code = transformSync(f, fs.readFileSync(f, 'utf8')).code;
  win.eval(`var openedChestIds = new Set(${JSON.stringify(opened || [])});\n` + code);
  return { win, calls, doc: win.document };
}

console.log('[再生中の二重呼び出し: 食卓→記念撮影→ロール]');
{
  const flags = {};
  const { win, doc } = makeWorld(flags, ['stage-cleared:17']);
  win.STORY = { finalFeast: [{ name: 'タケオ', text: 'よう' }] };
  let feastShown = 0;
  let finishFeast = null;
  win.showDialogueOnce = (key, lines, cb) => {
    if (win.storyFlags[key]) { cb && cb(); return; }
    feastShown++;
    finishFeast = () => { win.storyFlags[key] = true; cb && cb(); };
  };
  win.getAllFighters = () => [{ name: 'あなた' }];
  win.captureGroupPhotoUrl = () => 'data:image/png;base64,x';
  let after1 = 0, after2 = 0, after3 = 0;
  win.queueEnding();
  check('1回目の島帰還で食卓が始まる(true)',
    win.playEndingIfPending(() => after1++) === true && feastShown === 1);
  check('食卓の最中の2回目も true で、食卓は継ぎ足されない',
    win.playEndingIfPending(() => after2++) === true && feastShown === 1,
    `feastShown=${feastShown}`);
  finishFeast();
  check('食卓が終わると記念撮影が1つだけ開く',
    doc.querySelectorAll('#feast-photo-overlay').length === 1
    && !doc.getElementById('ending-overlay'));
  check('記念撮影の最中の3回目でもロールは先に開かない',
    win.playEndingIfPending(() => after3++) === true
    && !doc.getElementById('ending-overlay')
    && doc.querySelectorAll('#feast-photo-overlay').length === 1);
  doc.querySelector('.feast-photo-close').click();
  check('写真を閉じるとスタッフロールが1つだけ開く',
    doc.querySelectorAll('#ending-overlay').length === 1
    && !doc.getElementById('feast-photo-overlay'));
  check('ロールの最中の4回目でも二重に開かない',
    win.playEndingIfPending(() => after3++) === true
    && doc.querySelectorAll('#ending-overlay').length === 1);
  doc.querySelector('.ending-skip').click();
  check('閉じると帰還後の処理が全員分1回ずつ呼ばれる',
    after1 === 1 && after2 === 1 && after3 === 2,
    `after=${after1},${after2},${after3}`);
  check('見終わると endingSeen が立ち予約が消える',
    flags.endingSeen === true && !flags.endingPending);
  check('終わった後はもう流れない',
    win.playEndingIfPending(() => after1++) === false && after1 === 1);
}

console.log('[スタッフロール/記念撮影の二重オープン]');
{
  const { win, doc } = makeWorld({});
  let closed1 = 0, closed2 = 0;
  win.showEnding(() => closed1++);
  win.showEnding(() => closed2++);
  check('ロールは1つだけ開く', doc.querySelectorAll('#ending-overlay').length === 1);
  doc.querySelector('.ending-skip').click();
  check('二重に開いた分の閉じた後処理も消えずに1回ずつ呼ばれる',
    closed1 === 1 && closed2 === 1, `closed=${closed1},${closed2}`);
}
{
  const { win, doc } = makeWorld({});
  win.getAllFighters = () => [{ name: 'あなた' }];
  win.captureGroupPhotoUrl = () => 'data:image/png;base64,x';
  let next1 = 0, next2 = 0;
  win.showFeastGroupPhoto(() => next1++);
  win.showFeastGroupPhoto(() => next2++);
  check('記念撮影は1つだけ開き、2つ目の次処理は先に進まない',
    doc.querySelectorAll('#feast-photo-overlay').length === 1 && next1 === 0 && next2 === 0,
    `next=${next1},${next2}`);
  doc.querySelector('.feast-photo-close').click();
  check('写真を閉じると次処理が全員分1回ずつ呼ばれる',
    next1 === 1 && next2 === 1, `next=${next1},${next2}`);
}

console.log('[矛盾セーブと再戦]');
{
  const flags = { endingSeen: true, endingPending: true };
  const { win, calls, doc } = makeWorld(flags, ['stage-cleared:17']);
  let after = 0;
  check('見た記録と予約が両方あるセーブでは流れない',
    win.playEndingIfPending(() => after++) === false && after === 0
    && !doc.getElementById('ending-overlay'));
  check('残っていた予約だけ掃除して保存される',
    !flags.endingPending && flags.endingSeen === true && calls.saves >= 1);
}
{
  const flags = { endingSeen: true };
  const { win, doc } = makeWorld(flags, ['stage-cleared:17']);
  win.queueEnding();
  check('見た後の再戦で予約しても予約は立たず流れない',
    !flags.endingPending
    && win.playEndingIfPending(() => {}) === false
    && !doc.getElementById('ending-overlay'));
}

console.log('[クレジット]');
{
  const { win, doc } = makeWorld({});
  win.showEnding(() => {});
  const text = doc.getElementById('ending-overlay').textContent;
  check('スタッフロールに AquaMea の整備士クレジットがある',
    text.includes('AquaMea') && text.includes('Low poly Worker - Rigged')
    && text.includes('正式なライセンス名は未確認'));
  doc.querySelector('.ending-skip').click();
}


console.log('[QA残観点: 後処理例外と再生中フラグ滞留]');
{
  // 後処理の1つが例外を投げても、残りの島帰還等は実行される
  const flags = {};
  const { win, doc } = makeWorld(flags, ['stage-cleared:17']);
  let after2 = 0;
  win.queueEnding();
  win.playEndingIfPending(() => { throw new Error('after1 boom'); });
  win.playEndingIfPending(() => after2++);
  doc.querySelector('.ending-skip').click();
  check('例外を投げた後処理の後でも残りの後処理が実行される', after2 === 1, `after2=${after2}`);
}
{
  // スタッフロール二重オープンの閉じた後処理でも例外で残りが消えない
  const { win, doc } = makeWorld({});
  let closed2 = 0;
  win.showEnding(() => { throw new Error('close1 boom'); });
  win.showEnding(() => closed2++);
  doc.querySelector('.ending-skip').click();
  check('ロール後処理の例外でも残りが実行される', closed2 === 1, `closed2=${closed2}`);
}
{
  // 記念撮影の次処理でも例外で残りが消えない
  const { win, doc } = makeWorld({});
  win.getAllFighters = () => [{ name: 'あなた' }];
  win.captureGroupPhotoUrl = () => 'data:image/png;base64,x';
  let next2 = 0;
  win.showFeastGroupPhoto(() => { throw new Error('next1 boom'); });
  win.showFeastGroupPhoto(() => next2++);
  doc.querySelector('.feast-photo-close').click();
  check('記念撮影の次処理の例外でも残りが実行される', next2 === 1, `next2=${next2}`);
}
{
  // 食卓開始で同期例外が出ても再生中フラグが滞留せず、後処理が実行される
  const flags = {};
  const { win } = makeWorld(flags, ['stage-cleared:17']);
  win.STORY = { finalFeast: [{ name: 'タケオ', text: 'よう' }] };
  win.showDialogueOnce = () => { throw new Error('feast boom'); };
  let after1 = 0, after2 = 0;
  win.queueEnding();
  check('食卓開始の例外でも後処理が実行される',
    win.playEndingIfPending(() => after1++) === true && after1 === 1, `after1=${after1}`);
  check('例外後も再生中フラグが滞留せず次回も後処理が実行される',
    win.playEndingIfPending(() => after2++) === true && after2 === 1, `after2=${after2}`);
}


{
  // 同じ後処理を重複登録しても1回だけ実行される
  const flags = {};
  const { win, doc } = makeWorld(flags, ['stage-cleared:17']);
  let after = 0;
  const sameAfter = () => after++;
  win.queueEnding();
  win.playEndingIfPending(sameAfter);
  win.playEndingIfPending(sameAfter);
  win.playEndingIfPending(sameAfter);
  doc.querySelector('.ending-skip').click();
  check('同じ後処理の重複登録は1回だけ実行される', after === 1, `after=${after}`);
}
{
  const { win, doc } = makeWorld({});
  let closed = 0;
  const sameClose = () => closed++;
  win.showEnding(sameClose);
  win.showEnding(sameClose);
  doc.querySelector('.ending-skip').click();
  check('同じ閉じた後処理の重複登録は1回だけ実行される', closed === 1, `closed=${closed}`);
}


{
  // 島帰還のように別々の関数でも同じキーなら1回だけ実行される
  // (位置・向き・カメラ初期化や帰還ジングル・トーストの繰り返し防止)
  const flags = {};
  const { win, doc } = makeWorld(flags, ['stage-cleared:17']);
  let islandOpens = 0;
  const openA = () => islandOpens++;
  const openB = () => islandOpens++;
  openA.__endingDedupeKey = 'island-return';
  openB.__endingDedupeKey = 'island-return';
  win.queueEnding();
  win.playEndingIfPending(openA);
  win.playEndingIfPending(openB);
  win.playEndingIfPending(openA);
  doc.querySelector('.ending-skip').click();
  check('同じキーの島帰還後処理は1回だけ実行される', islandOpens === 1, `islandOpens=${islandOpens}`);
}
{
  // 先に素の島表示、後からジングル等を含む包み側が来たら包み側だけ実行される
  const flags = {};
  const { win, doc } = makeWorld(flags, ['stage-cleared:17']);
  let plain = 0, wrapped = 0;
  const openPlain = () => plain++;
  const openWrapped = () => wrapped++;
  openPlain.__endingDedupeKey = 'island-return';
  openWrapped.__endingDedupeKey = 'island-return';
  openWrapped.__endingDedupePriority = 2;
  win.queueEnding();
  win.playEndingIfPending(openPlain);
  win.playEndingIfPending(openWrapped);
  doc.querySelector('.ending-skip').click();
  check('島帰還は包み側を優先して1回だけ実行される', plain === 0 && wrapped === 1, `plain=${plain} wrapped=${wrapped}`);
}

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
