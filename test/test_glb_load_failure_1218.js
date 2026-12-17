/*
  GLB読み込み失敗時の受け皿点検 (2026/12/18) の回帰テスト
  - 全GLB読み込み箇所に onError があること
  - 読み込み成功コールバック内の処理で例外が出ても、失敗として
    解決し、手組み姿などでゲームが続くこと
    (GLTFLoader の afterRoot 連鎖には catch が無く、onLoad 内の
     例外は未処理の Promise 拒否になって読み込み中状態が残るため)
  - 読み込み開始自体が同期的に投げても Promise が拒否で固まらないこと
  実行方法: node test/test_glb_load_failure_1218.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('== GLB読み込み失敗時の受け皿 ==');

// GLBを読み込む全ファイルと、その読み込み箇所の数
const loaderFiles = [
  ['js/models-blocky-hero.ts', 1],
  ['js/models-dragon-glb.ts', 1],
  ['js/models-drowned-behemoth.ts', 1],
  ['js/models-food-glb.ts', 1],
  ['js/models-food-monsters.ts', 1],
  ['js/models-mint-monsters.ts', 1],
  ['js/models-stone-golem.ts', 1],
  ['js/models-villagers.ts', 1],
  ['js/battle-effects.ts', 1],
  ['js/maze-stage14-16.ts', 1],
];

loaderFiles.forEach(([file, count]) => {
  const src = read(file);
  const loads = (src.match(/GLTFLoader/g) || []).length;
  check(`${file}: GLTFLoader を使う`, loads >= count);
  // onError 引数(undefined の次のコールバック)があること
  check(`${file}: onError の受け皿がある`, /undefined,\s*(\(\)|\(err)/.test(src));
  // 成功コールバック内の例外を失敗として受ける印
  check(`${file}: 成功コールバック内の例外も失敗として受ける`,
    src.includes('読み込み後の処理に失敗'));
});

// 同期的に投げる読み込み開始への受け皿(戦闘小物・イベント景観)
const battle = read('js/battle-effects.ts');
check('battle-effects: 読み込み開始の例外でも null で解決する',
  /try\s*\{\s*loader\.load/.test(battle) && battle.includes('kenneyAllOutPropCache[file] = null; resolve(null);'));
const maze = read('js/maze-stage14-16.ts');
check('maze-stage14-16: 読み込み開始の例外でも null で解決しキャッシュを残さない',
  /try\s*\{\s*eventKenneyLoader\.load/.test(maze) && maze.includes('delete eventKenneyCache[key];'));

// 失敗時は手組み姿などで続く既存の形を壊していないこと
check('dragon: 失敗時は待ちモデルを捨てて手組みで続く',
  read('js/models-dragon-glb.ts').includes('dragonPendingModels.clear()'));
check('villagers: 失敗時は failed にして手組み村人のまま',
  read('js/models-villagers.ts').includes('slot!.failed = true; slot!.loading = false;'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
