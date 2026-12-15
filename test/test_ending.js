/*
  エンディング(スタッフロール)のテスト (2026/11/20 追加)
   ・文字の内容(タイトル・たびのおわりに・制作・Kenneyのクレジット・Thank you for playing!)が出る
   ・スキップで閉じ、閉じたあとの処理(島へ戻る)が必ず1回だけ呼ばれ、「見た」記録が保存される
   ・初回クリアの時だけ流れ、見たあと・予約なしでは流れない
   ・島へ戻る処理・ステージ16の最後・読み込み一覧・CSS に、つなぎ込みがある
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function makeWorld() {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true });
  const win = dom.window;
  const calls = { saves: 0, bgm: [], closed: 0 };
  win.storyFlags = {};
  win.saveGame = () => { calls.saves++; };
  win.playBgm = (p) => calls.bgm.push(p);
  win.BGM_PATHS = { title: 'audio/title.mp3' };
  const f = path.join(root, 'js/ending.ts');
  win.eval(transformSync(f, fs.readFileSync(f, 'utf8')).code);
  return { win, calls, doc: win.document };
}

console.log('\n[表示される内容]');
{
  const { win, calls, doc } = makeWorld();
  win.showEnding(() => { calls.closed++; });
  const ov = doc.getElementById('ending-overlay');
  const text = ov ? ov.textContent : '';
  check('エンディングの画面ができる', !!ov);
  check('ゲームのタイトルが出る', text.includes('くうたび｜食べて、集めて、強くなる'));
  check('「たびのおわりに」に食中毒予防のまとめが出る', text.includes('たびのおわりに') && text.includes('加熱して、やっつける。') && text.includes('いい菌とは、なかよく'));
  check('制作者の名前が出る', text.includes('制作') && text.includes('クレープ'));
  check('Kenney の素材クレジットが出る', text.includes('Blocky Characters') && text.includes('Kenney') && text.includes('CC0'));
  check('BGM のクレジットが出る(2026/12/08 著作権対応)', text.includes('BGM') && text.includes('MusMus') && text.includes('PeriTune'));
  check('流れる文字の最後が「Thank you for playing!」', ov.querySelector('.ending-scroll').textContent.trim().endsWith('Thank you for playing!'));
  check('タイトル曲(title.mp3)が流れる', calls.bgm.length === 1 && calls.bgm[0] === 'audio/title.mp3', calls.bgm.join());
  check('流れている間は「スキップ」が見えて、「しまへ もどる」は隠れている',
    ov.querySelector('.ending-skip').style.display !== 'none' && ov.querySelector('.ending-close').style.display === 'none');
  ov.querySelector('.ending-scroll').dispatchEvent(new win.Event('animationend'));
  // loop45島: スキップは二値消失でなくフェードアウト(.18秒)し、押せなくなる
  check('流れ終わると「しまへ もどる」が出て、スキップはフェードで消える',
    ov.querySelector('.ending-close').style.display === 'block'
    && ov.querySelector('.ending-skip').classList.contains('ending-skip-out')
    && ov.querySelector('.ending-skip').tabIndex === -1);
}

console.log('\n[閉じる]');
{
  const { win, calls, doc } = makeWorld();
  win.showEnding(() => { calls.closed++; });
  doc.querySelector('.ending-skip').click();
  check('スキップで画面が消える', !doc.getElementById('ending-overlay'));
  check('閉じたあとの処理が1回呼ばれる', calls.closed === 1);
  check('「見た」記録(endingSeen)が保存された', win.storyFlags.endingSeen === true && calls.saves === 1);
  win.showEnding(() => { calls.closed++; });
  const btn = doc.querySelector('.ending-skip');
  btn.click(); btn.click();
  check('ボタンを連打しても、閉じた後の処理は1回だけ', calls.closed === 2, String(calls.closed));
}

console.log('\n[初回だけ流れる]');
{
  const { win, calls, doc } = makeWorld();
  let after = 0;
  check('予約が無い時は流れない(false)で、after も呼ばれない', win.playEndingIfPending(() => after++) === false && after === 0 && !doc.getElementById('ending-overlay'));
  win.queueEnding();
  check('予約すると流れる(true)', win.playEndingIfPending(() => after++) === true && !!doc.getElementById('ending-overlay'));
  doc.querySelector('.ending-skip').click();
  check('閉じると after(島へ戻る)が1回呼ばれる', after === 1);
  check('続けて呼んでも流れない(予約は1回で消える)', win.playEndingIfPending(() => after++) === false && after === 1);
  win.queueEnding();
  check('一度見たあとは、予約しても流れない(2周目以降)', win.playEndingIfPending(() => after++) === false && after === 1);
}

console.log('\n[最後の食卓(スタッフロールの直前)]');
{
  // 会話システム(showDialogueOnce)は、story.ts と同じ約束(見たら即コールバック・見ていなければ会話→フラグ保存→コールバック)の替え玉で確認する
  const { win, calls, doc } = makeWorld();
  const shown = [];
  win.STORY = { finalFeast: ['dummy-1', 'dummy-2'] };
  win.BGM_PATHS = { title: 'audio/title.mp3', island: 'audio/island.mp3' };
  let finishDialogue = null;
  win.showDialogueOnce = (key, lines, cb) => {
    if (win.storyFlags[key]) { cb && cb(); return; }
    shown.push(key);
    finishDialogue = () => { win.storyFlags[key] = true; cb && cb(); };
  };
  let after = 0;
  win.queueEnding();
  check('食卓がある時、予約があれば流れる(true)', win.playEndingIfPending(() => after++) === true);
  check('先に食卓の会話が出て、まだスタッフロールは出ていない', shown.join() === 'finalFeast' && !doc.getElementById('ending-overlay') && after === 0);
  check('食卓の間は、のどかな曲(island.mp3)が流れる', calls.bgm[0] === 'audio/island.mp3', calls.bgm.join());
  finishDialogue();
  check('会話が終わると、スタッフロールが出る(タイトル曲に切り替わる)', !!doc.getElementById('ending-overlay') && calls.bgm[calls.bgm.length - 1] === 'audio/title.mp3' && after === 0);
  doc.querySelector('.ending-skip').click();
  check('スタッフロールを閉じると、島へ戻る処理が1回だけ呼ばれる', after === 1);
}
{
  // 食卓を見たあと(フラグあり)や、会話システムが無い時は、すぐスタッフロールへ進む
  const { win, doc } = makeWorld();
  win.STORY = { finalFeast: ['dummy'] };
  win.storyFlags.finalFeast = true;
  win.showDialogueOnce = (key, lines, cb) => { if (win.storyFlags[key]) { cb && cb(); return; } throw new Error('見た後は会話を出さない'); };
  win.queueEnding();
  check('食卓を見た後は、会話を出さずにスタッフロールへ進む', win.playEndingIfPending(() => {}) === true && !!doc.getElementById('ending-overlay'));
}
{
  const { win, doc } = makeWorld(); // STORY も showDialogueOnce も無い世界
  win.queueEnding();
  check('会話システムが無くても、スタッフロールは流れる(食卓は飛ばす)', win.playEndingIfPending(() => {}) === true && !!doc.getElementById('ending-overlay'));
}
{
  const story = read('js/story.ts');
  const i = story.indexOf('  finalFeast: [');
  const block = i >= 0 ? story.slice(i, story.indexOf('\n  ],', i)) : '';
  const n = (block.match(/^\s{4}(\{|')/gm) || []).length;
  check('台本 finalFeast がある(10〜20行)', i >= 0 && n >= 10 && n <= 20, String(n));
  check('登場は、あなた・タケオ・桜餅・麹の精(4人固定)', ['あなた', 'タケオ', '桜餅', '麹の精'].every(s => block.includes(`name: '${s}'`)));
  check('4原則のうち「洗う」「加熱」「冷やす」が会話に出る', block.includes('手を洗') && block.includes('火を通') && block.includes('冷や'));
  check('旅の目的(うまいもの探し)が回収される', block.includes('うまいものを探して'));
  check('主人公のセリフに「ぼく」「わたし」が無い(性別に依存しない)', !/name: 'あなた', text: '[^']*(ぼく|わたし)/.test(block));
  check('ending.ts が食卓(finalFeast)を、スタッフロールの前に出す', (() => {
    const e = read('js/ending.ts');
    return e.includes("showDialogueOnce('finalFeast'") && e.includes('playFinalFeastThen(() => showEnding(after))');
  })());
}

console.log('\n[最後の食卓: ダークモンブランは仲間の時だけ (2026/12/03 dz)]');
{
  // 仲間にしている時: ダークモンブランの行が残る
  const { win } = makeWorld();
  const shown = [];
  win.STORY = { finalFeast: [
    'ナレーション',
    { name: 'タケオ', text: 'よう' },
    { name: 'ダークモンブラン', text: 'あたしの渾身のモンブランも、並べておいたわ。' },
    { name: '麹の精', text: 'ぼくのは、おみそのスープだよ。' },
  ] };
  win.getOwnedCompanionNames = () => new Set(['ダークモンブラン']);
  win.showDialogueOnce = (key, lines, cb) => { shown.push(lines); cb && cb(); };
  win.queueEnding();
  win.playEndingIfPending(() => {});
  check('仲間にしている時は、ダークモンブランの行が残る', shown.length === 1 && shown[0].some(l => l && l.name === 'ダークモンブラン'), JSON.stringify(shown[0]));
}
{
  // 仲間にしていない時: ダークモンブランの行だけ抜ける(他の行・順番はそのまま)
  const { win } = makeWorld();
  const shown = [];
  win.STORY = { finalFeast: [
    'ナレーション',
    { name: 'タケオ', text: 'よう' },
    { name: 'ダークモンブラン', text: 'あたしの渾身のモンブランも、並べておいたわ。' },
    { name: '麹の精', text: 'ぼくのは、おみそのスープだよ。' },
  ] };
  win.getOwnedCompanionNames = () => new Set([]);
  win.showDialogueOnce = (key, lines, cb) => { shown.push(lines); cb && cb(); };
  win.queueEnding();
  win.playEndingIfPending(() => {});
  const lines = shown[0] || [];
  check('仲間にしていない時は、ダークモンブランの行だけ抜ける', lines.length === 3 && !lines.some(l => l && l.name === 'ダークモンブラン'), JSON.stringify(lines));
  check('他の行の順番はそのまま', lines[0] === 'ナレーション' && lines[1].name === 'タケオ' && lines[2].name === '麹の精');
}

console.log('\n[つなぎ込み]');
const bui = read('js/battle-ui.ts');
check('島へ戻る処理が、エンディングを流したあとに島を開く', bui.includes('window.playEndingIfPending(openIsland)') && bui.includes('const openIsland = () =>'));
const maze = read('js/maze-stage14-16.ts');
check('ステージ16の最後の1体のあとに、エンディングを予約する', /grantKojiSprite\(\);\s*\n\s*if \(typeof window\.queueEnding === 'function'\) window\.queueEnding\(\)/.test(maze));
check('src/main.ts・index.html・tsconfig・sw.js に ending が登録されている',
  read('src/main.ts').includes("'js/ending.ts'") && read('index.html').includes('js/ending.ts') && read('tsconfig.json').includes('js/ending.ts') && read('sw.js').includes('./js/ending.js'));
check('島を開く処理(openIslandOverlay)でも予約を確認する(自力で島へ戻っても、予約が別のボス撃破まで持ち越されない)', (() => {
  const isl = read('js/island-stage.ts');
  const fn = isl.slice(isl.indexOf('function openIslandOverlay()'));
  const hook = fn.indexOf('window.playEndingIfPending(() => openIslandOverlay())');
  const timerClear = fn.indexOf('clearTimeout(bossReturnTimeoutId)');
  return hook > 0 && timerClear > 0 && timerClear < hook; // 保険タイマーを解除したあとに流す(エンディング中に二重に島が開かない)
})());
const css = read('css/style.css');
check('CSS に #ending-overlay と流れるアニメーションがある', css.includes('#ending-overlay') && css.includes('@keyframes ending-roll'));

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
