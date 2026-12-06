// FTUE(最初の15分)監査 (2026/12/05) の回帰テスト
//  ・島チュートリアルのツアー途中でリロードすると、ツアーも「最初の仲間
//    お絵かきイベント」も二度と発生しなくなる穴 → 島を開くたびに復帰させる
//  ・会話文中の決定キー表記「Z・Enter・Space」がタッチ端末でもそのまま出る
//    → 表示直前に端末向けへ読み替える (localizeDialogueKeyText)
//  ・島NPC(タケオ/ムキムキマン/きなこ)への話しかけが「向き」必須で、近づいても
//    ヒントすら出ないことがある → 店・港と同じく距離だけで反応させる
//  ・話しかけヒントの静的文面がPC向けキー表記のまま → 端末に合わせて書き換える
//  ・あそびかた「あるく・話す」がキーボード操作しか説明していない → 両対応に
// 第2弾 (FTUEフォローアップ):
//  ・出発カットシーンが毎回スキップ不可 → 初回はフル、2回目以降はスキップ可に
//  ・釣り場の近接判定にだけ向き条件が残っていた → 距離だけに統一
//  ・あそびかた「デコモード」節とデコ内の案内がPC前提の文面 → 端末向けに読み替え
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let passed = 0;
let failed = 0;
function check(name, condition) {
  if (condition) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}`); }
}

const islandSceneSrc = read('js/island-scene.ts');
const islandStageSrc = read('js/island-stage.ts');
const islandFishingSrc = read('js/island-fishing.ts');
const islandHelpSrc = read('js/island-help.ts');
const storySrc = read('js/story.ts');
const decorationSrc = read('js/island-decoration.ts');
const mazeGenerateSrc = read('js/maze-generate.ts');
const indexHtml = read('index.html');
const styleCss = read('css/style.css');

/* ---------- 1. ツアーの復帰 ---------- */
console.log('\n[1] 島チュートリアルツアーの復帰');
check('maybeResumeIslandTutorialTour が定義されている',
  /^function maybeResumeIslandTutorialTour\(/m.test(islandSceneSrc));
check('window に公開されている',
  islandSceneSrc.includes('window.maybeResumeIslandTutorialTour = maybeResumeIslandTutorialTour'));
check('復帰条件に 説明済み/お絵かき未完/パーティ空 のガードがある',
  islandSceneSrc.includes('!storyFlags.seenTakeoIslandTutorial || storyFlags.drawnFirstAlly') &&
  islandSceneSrc.includes('party.length > 0'));
check('ツアー進行中は再開しない',
  islandSceneSrc.includes('if (islandTutorialWaypoints) return;'));
check('島を開く処理(openIslandOverlay)から復帰が呼ばれる',
  islandStageSrc.includes('window.maybeResumeIslandTutorialTour()'));

/* ---------- 2. 会話文のキー表記の読み替え ---------- */
console.log('\n[2] 会話文のキー表記の読み替え (story.ts)');
check('localizeDialogueKeyText が定義されている',
  /^function localizeDialogueKeyText\(/m.test(storySrc));
check('advanceDialogue が表示テキストに読み替えを適用している',
  storySrc.includes('localizeDialogueKeyText(typeof line ==='));

function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) return null;
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
function runLocalize(coarse) {
  const sandbox = {
    window: {
      isCoarsePointerDevice: () => coarse,
      interactKeyLabel: () => (coarse ? '「はなす」ボタン' : 'Z / Enter / Space'),
    },
  };
  vm.createContext(sandbox);
  const fnSrc = extractFn(storySrc, 'localizeDialogueKeyText');
  if (!fnSrc) return null;
  vm.runInContext(transformSync('story-helper.ts', fnSrc).code, sandbox);
  return (text) => vm.runInContext(`localizeDialogueKeyText(${JSON.stringify(text)})`, sandbox);
}
const touchLoc = runLocalize(true);
check('タッチ: Z・Enter・Space が「はなす」ボタンに読み替わる',
  touchLoc && touchLoc('タケオに Z・Enter・Space で 話しかけてみよう') === 'タケオに 「はなす」ボタン で 話しかけてみよう');
check('タッチ: Z / Enter / Space 表記も読み替わる',
  touchLoc && touchLoc('Z / Enter / Space を押す') === '「はなす」ボタン を押す');
check('タッチ: 村の入口ヒント「Zの表示」が「タップの表示」になる',
  touchLoc && touchLoc('近づくと出る「Z」の表示を押せば(スマホはタップ)、中に入れるぞ') === '近づくと出る「タップ」の表示を押せば、中に入れるぞ');
check('タッチ: キー表記を含まない文はそのまま',
  touchLoc && touchLoc('いっしょに歩いてまわろう') === 'いっしょに歩いてまわろう');
const pcLoc = runLocalize(false);
check('PC: 原文のまま表示される',
  pcLoc && pcLoc('タケオに Z・Enter・Space で 話しかけてみよう') === 'タケオに Z・Enter・Space で 話しかけてみよう');

/* ---------- 3. 島NPCの向き判定の撤廃 ---------- */
console.log('\n[3] 島NPCへの話しかけ (向き判定なし)');
check('タケオの近接判定に向き条件が無い', !islandSceneSrc.includes('isFacingTarget(TAKEO_POS)'));
check('ムキムキマンの近接判定に向き条件が無い', !islandSceneSrc.includes('isFacingTarget(MUKIMUKI_POS)'));
check('きなこの近接判定に向き条件が無い', !islandSceneSrc.includes('isFacingTarget(KINAKO_POS)'));

/* ---------- 4. 話しかけヒントの端末対応 ---------- */
console.log('\n[4] 話しかけヒントのキー表記');
check('タケオのヒントを端末向けに書き換える',
  islandSceneSrc.includes("takeoTalkHintEl.textContent = `${interactKeyLabel()} で 話す`"));
check('ムキムキマンのヒントを端末向けに書き換える',
  islandSceneSrc.includes("mukimukiTalkHintEl.textContent = `${interactKeyLabel()} で 話す`"));
check('きなこのヒントを端末向けに書き換える',
  islandSceneSrc.includes("kinakoTalkHintEl.textContent = `${interactKeyLabel()} で 話す`"));
check('かざるヒントを端末向けに書き換える',
  decorationSrc.includes("decorationTalkHintEl.textContent = `${interactKeyLabel()} で かざる`"));
check('村人ヒント(updateVillagerHint)を端末向けに書き換える',
  mazeGenerateSrc.includes("const label = `${interactKeyLabel()} で 話す`;"));

/* ---------- 5. あそびかた ---------- */
console.log('\n[5] あそびかた「あるく・話す」');
check('スマホの操作(スティック/はなすボタン)も併記されている',
  indexHtml.includes('スマホは左のスティック') && indexHtml.includes('スマホは「はなす」ボタン'));

/* ---------- 6. FTUEフォローアップ (2026/12/05 第2弾) ---------- */
console.log('\n[6] FTUEフォローアップ (出発スキップ/釣り場/デコ文面)');
check('出発カットシーン: 見たかどうかを storyFlags で判定する',
  islandStageSrc.includes('storyFlags.departureCutsceneSeen'));
check('出発カットシーン: スキップ要求と締め処理が分かれている',
  islandStageSrc.includes('function requestSkipDeparture()') &&
  islandStageSrc.includes('function finishDeparture()'));
check('出発カットシーン: スキップ案内の要素を使う',
  islandStageSrc.includes("getElementById('departure-skip-hint')") &&
  indexHtml.includes('id="departure-skip-hint"') &&
  styleCss.includes('#departure-skip-hint'));
check('釣り場の近接判定に向き条件が無い',
  !islandFishingSrc.includes('isFacingTarget(FISHING_POS)') &&
  islandFishingSrc.includes('const near = dist <= 1.9;'));
check('あそびかた「デコモード」節に読み替え対象のIDがある',
  indexHtml.includes('id="help-deco-mode-text"'));
check('デコモード節をタッチ向け(タップ/↺↻ボタン)に読み替える',
  islandHelpSrc.includes('help-deco-mode-text') &&
  islandHelpSrc.includes('置く場所をタップして') &&
  islandHelpSrc.includes('緑の輪'));
check('デコモード内の移動先案内が端末向けの動詞を使う',
  decorationSrc.includes('function decorationTapVerb()') &&
  !decorationSrc.includes('をクリックしてね') &&
  !decorationSrc.includes('を クリックしてね'));

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
