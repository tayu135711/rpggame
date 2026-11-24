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
  check('BGM の欄は、書く内容が無い時は出ない', !text.includes('BGM'));
  check('流れる文字の最後が「Thank you for playing!」', ov.querySelector('.ending-scroll').textContent.trim().endsWith('Thank you for playing!'));
  check('タイトル曲(title.mp3)が流れる', calls.bgm.length === 1 && calls.bgm[0] === 'audio/title.mp3', calls.bgm.join());
  check('流れている間は「スキップ」が見えて、「しまへ もどる」は隠れている',
    ov.querySelector('.ending-skip').style.display !== 'none' && ov.querySelector('.ending-close').style.display === 'none');
  ov.querySelector('.ending-scroll').dispatchEvent(new win.Event('animationend'));
  check('流れ終わると「しまへ もどる」が出て、スキップは消える',
    ov.querySelector('.ending-close').style.display === 'block' && ov.querySelector('.ending-skip').style.display === 'none');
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
