/*
  リリース前チェック周S: イベント/村/NPC会話・選択肢・終了後状態
   ・共有クイズモーダル(#shrine-quiz-modal)表示中に決定キーを押しても
     会話終了扱い(dialogueOpen=false)にならず、選択肢をキーボードで選べる
   ・回廊クイズで問題文を消したあと、別の利用者(ペア返事/掲示板/隠し部屋/
     荷物仕分け)が問題文表示を戻す
   ・NPCの向き復帰は戦闘中は進めず、話しかけヒントは会話/選択/戦闘へ残らない
   ・イベント106の村歩きは上下移動でも進行方向を向き、blurでキーが残らない
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

/* ---- 実DOM: story.ts + 共有クイズモーダル ---- */
const dom = new JSDOM(read('index.html'), {
  url: 'http://localhost:5173/', runScripts: 'dangerously', pretendToBeVisual: true,
});
const { window } = dom;
const document = window.document;
window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16);
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.matchMedia = () => ({
  matches: false, media: '', onchange: null,
  addListener: () => {}, removeListener: () => {},
  addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
});
window.getTextSpeedScale = () => 0;
let loadError = '';
try {
  const code = transformSync(path.join(repoRoot, 'js/story.ts'), read('js/story.ts')).code;
  const scriptEl = document.createElement('script');
  scriptEl.textContent = code;
  document.head.appendChild(scriptEl);
} catch (e) { loadError = e.message; }
check('story.ts が読み込める', !loadError, loadError);

const modal = document.getElementById('shrine-quiz-modal');
const optsEl = document.getElementById('shrine-quiz-options');
modal.style.display = 'flex';
optsEl.style.display = 'grid';
optsEl.innerHTML = '<button class="btn quiz-option-btn" data-idx="0">A</button>'
  + '<button class="btn quiz-option-btn" data-idx="1">B</button>';
let clicked = -1;
optsEl.querySelectorAll('button').forEach((btn) => {
  btn.addEventListener('click', () => { clicked = Number(btn.dataset.idx); });
});
window.eval('dialogueOpen = true; window.dialogueOpen = true; dialogueQueue = []; dialogueOnComplete = null;');
const key = (k, opts = {}) => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }));

key('z');
check('共有クイズ表示中のZで会話終了扱いにならない',
  window.eval('dialogueOpen') === true && window.dialogueOpen === true,
  `dialogueOpen=${window.eval('dialogueOpen')}`);
key('ArrowDown');
check('共有クイズの選択肢へ矢印キーで焦点が移る',
  document.activeElement === optsEl.querySelectorAll('button')[0],
  `active=${document.activeElement && document.activeElement.tagName}`);
key('ArrowDown');
check('共有クイズの選択肢の焦点が次へ移る',
  document.activeElement === optsEl.querySelectorAll('button')[1]);
key('Enter');
check('共有クイズの焦点の選択肢をEnterで選べる', clicked === 1, `clicked=${clicked}`);
check('選択後もモーダル側が閉じるまで会話ロックを勝手に解かない',
  window.eval('dialogueOpen') === true);

/* ---- ソース配線: 共有モーダルの表示状態リセットとヒント残留 ---- */
const maze = read('js/maze-generate.ts');
const village = read('js/village-town.ts');
const hidden = read('js/hidden-rooms.ts');
const late = read('js/maze-stage14-16.ts');
const corridor = read('js/island-corridor.ts');
const battle = read('js/battle-ui.ts');
const main = read('js/main.ts');
const eventStage = read('js/event-stage.ts');

function fnBody(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  if (a < 0) return '';
  const b = endMarker ? src.indexOf(endMarker, a + startMarker.length) : -1;
  return src.slice(a, b > a ? b : a + 6000);
}
check('ペア返事は問題文表示を戻し話しかけヒントを消す',
  /qEl\.style\.display = ''/.test(fnBody(maze, 'function openPairReplyChoice', 'window.openPairReplyChoice'))
  && /updateVillagerHint\(false\)/.test(fnBody(maze, 'function openPairReplyChoice', 'window.openPairReplyChoice')));
check('掲示板クイズは問題文表示を戻し話しかけヒントを消す',
  /qEl\.style\.display = ''/.test(fnBody(village, 'function vtOpenBoardNutritionQuiz', 'window.vtOpenBoardNutritionQuiz'))
  && /updateVillagerHint\(false\)/.test(fnBody(village, 'function vtOpenBoardNutritionQuiz', 'window.vtOpenBoardNutritionQuiz')));
check('隠し部屋クイズは問題文表示を戻し話しかけヒントを消す',
  /qEl\.style\.display = ''/.test(fnBody(hidden, 'function openHiddenRoomQuiz', '/** ステージを出るとき'))
  && /updateVillagerHint\(false\)/.test(fnBody(hidden, 'function openHiddenRoomQuiz', '/** ステージを出るとき')));
check('荷物仕分けは問題文表示を戻し話しかけヒントを消す',
  /qEl\.style\.display = ''/.test(fnBody(late, 'function openWarehouse102SortChoice', '/** 仕分けの判定'))
  && /updateVillagerHint\(false\)/.test(fnBody(late, 'function openWarehouse102SortChoice', '/** 仕分けの判定')));
check('回廊クイズも話しかけヒントを消す',
  /updateVillagerHint\(false\)/.test(fnBody(corridor, 'function openShrineQuiz', 'window.openShrineQuiz')));
check('村人の向き復帰は戦闘中は進めない(ペア勝負の終了後復帰)',
  /villagerHomeYaw[\s\S]{0,400}battleState/.test(fnBody(maze, 'function updateVillagerIdle', '/** 村人への近接判定')));
check('村人近接は確認/メニュー中もキー状態を同期してヒントを消す',
  /confirmDialogOpen/.test(fnBody(maze, 'function updateVillagerProximity', 'function updateVillagerHint'))
  && /updateVillagerHint\(false\)/.test(fnBody(maze, 'function updateVillagerProximity', 'function updateVillagerHint'))
  && /isFieldMenuOpen/.test(fnBody(maze, 'function updateVillagerProximity', 'function updateVillagerHint')));
check('村の対象判定はメニュー/ステージ選択中は発火しない',
  /isFieldMenuOpen/.test(fnBody(village, 'function updateVillageTown', '/* ---------------------------------------------------------\n   お店'))
  && /stageSelectOpen/.test(fnBody(village, 'function updateVillageTown', '/* ---------------------------------------------------------\n   お店')));
const stoppedBranch = fnBody(main, '話しかけ向きだけは会話中も進める', 'if (typeof player !== \'undefined\' && player) {\n      if (typeof updateWalkAnimation');
check('操作停止分岐でも村人/村のキー同期とヒント消しを進める',
  /updateVillagerProximity\(\)/.test(stoppedBranch)
  && /updateVillageTown\(\)/.test(stoppedBranch), stoppedBranch.slice(0, 300));
check('戦闘開始で話しかけ/村ヒントを消す',
  /updateVillagerHint\(false\)/.test(fnBody(battle, 'function actuallyStartBattle', 'battleRetireInProgress = false; // 2026/12/09'))
  || /villager-talk-hint[\s\S]{0,200}village-town-hint/.test(fnBody(battle, 'function actuallyStartBattle', 'const takeoAlreadyPermanent')));
check('イベント106の村歩きは上下移動でも進行方向を向く',
  /field3d\.draw\(pos\.x, pos\.y, !!\(vx \|\| vy\), vx, vy\)/.test(eventStage)
  && /Math\.atan2\(dirX, dirY/.test(eventStage));
check('イベント106の村歩きはblurで押下キーを消す',
  /addEventListener\('blur'/.test(eventStage) && /removeEventListener\('blur'/.test(eventStage));

/* 共有クイズ表示中に来た会話は消えず、閉じたあとに出る */
window.eval('dialogueOpen = true; window.dialogueOpen = true;');
window.eval("showDialogue([{ name: '村の人', text: 'あとで話そう' }]);");
setTimeout(() => {
  check('共有クイズ表示中は次の会話を裏で始めない',
    !document.getElementById('dialogue-text').textContent.includes('あとで話そう'));
  modal.style.display = 'none';
  window.eval('dialogueOpen = false; window.dialogueOpen = false;');
  setTimeout(() => {
    check('共有クイズを閉じたら控えていた会話が出る',
      document.getElementById('dialogue-text').textContent.includes('あとで話そう'),
      document.getElementById('dialogue-text').textContent);
    console.log(`\n周S イベント/NPC: ${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  }, 500);
}, 100);
