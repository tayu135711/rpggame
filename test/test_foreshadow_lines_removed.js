// 伏線・気づき系セリフの撤去テスト (node test/test_foreshadow_lines_removed.js)
// 2026-12-11 ユーザー決定: 「通路が前と違う気がする」「この道さっきも見た」のような
// 伏線・気づき系セリフは不要。進行に必要な案内(ギミック説明・罠ヒント・潮表示など)は残す。
// 外したもの: ドア/橋ずれの気づき会話×6(ステージ1〜3・5・7・8)、ステージ3の既視感表示、
// 色の歌の気づき文、ステージ3説明文の伏線文。
// 残したもの(案内・物語): 偽の出口の結果表示、ステージ11の暗闇案内、ステージ5の壁文字ヒント、
// ボス門の確認、タケオのボイス配線行、村の住人の物語セリフ。
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const allJs = fs.readdirSync(path.join(root, 'js'))
  .filter(f => f.endsWith('.ts'))
  .map(f => [f, read('js/' + f)]);

console.log('--- 外した伏線・気づき文が残っていない ---');
const removedPhrases = [
  '通路が 前と少しちがう気がする',
  '橋の場所が 前と少しちがう気がする',
  'この曲がり角、さっきも見た気がする',
  '誰かに 名前を呼ばれたような',
  '内側のドアの場所が、前に来たときと 変わってる',
  'どこからか 歌が聞こえた気がする',
  '見おぼえがある 気がするのは きのせい',
  'stage2-f2-bridge-shifted',
  'stage3-f2-door-shifted',
  'stage5-f2-door-shifted',
  'stage7-f2-door-shifted',
  'stage8-f2-door-shifted',
  'stage1F2DoorShift:',
  'updateStage3Dejavu',
  'stage3Dejavu',
];
for (const phrase of removedPhrases) {
  const found = allJs.filter(([, src]) => src.includes(phrase)).map(([f]) => f);
  check(`「${phrase}」が残っていない`, found.length === 0, found.join(','));
}

console.log('--- 進行に必要な案内は残っている ---');
const genSrc = read('js/maze-generate.ts');
const stage3Src = read('js/maze-stage3.ts');
const stage5Src = read('js/maze-stage5.ts');
const stage11Src = read('js/maze-stage11.ts');
check('色の順番パズルの案内(歌の順)が残っている',
  stage3Src.includes('あか・きいろ・みどり、じゅんばんに おしてね')
  && stage3Src.includes('色のボタンは、歌の順番に押すのが大事みたいだ'));
check('偽の出口の結果表示が残っている',
  genSrc.includes('さっきの場所に もどってきた！ 偽の出口だったみたい！'));
check('ステージ11の暗闇案内が残っている',
  stage11Src.includes('あかりの捧げもの'));
check('ステージ5の壁文字ヒントが残っている',
  stage5Src.includes('壁に何か書いてある気がする……光がほしい'));
check('罠の近接ヒントが残っている',
  genSrc.includes('trapNearHintText'));
check('潮の残り時間表示が残っている',
  read('js/maze-stage6.ts').includes('stage6TideBadgeText'));

console.log('--- ずれギミック自体は残っている ---');
check('ドアずれの適用処理が残っている',
  genSrc.includes('applyMazeDoorShift'));
check('ステージ1のドアずれ状態が残っている',
  read('js/maze-stage1.ts').includes('stage1F2DoorShifted'));

console.log('--- タケオのボイス配線行は触れていない ---');
const storySrc = read('js/story.ts');
check('ボイス配線行が残っている (takeo_123 等)',
  read('js/maze-stage12.ts').includes("voice: 'takeo_123'")
  && storySrc.includes("voice: 'takeo_105'"));

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
