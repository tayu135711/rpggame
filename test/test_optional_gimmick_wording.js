// 任意ギミックの表示文テスト (node test/test_optional_gimmick_wording.js)
// 2026-12-11 実機指摘: ステージ8・1階でパン壁の「おなか いっぱい……入り直すと
// また食べられそうだ」を見て「進めない」と受け取られた。パン壁は近道で本線は
// 別にあるのに、そのことが文言から分からなかった。
// 任意ギミック (パン壁・お菓子の家・栄養の扉・食べ物の雨) は
// 「やらなくても先へ進める」ことが表示から分かることと、
// 満腹・上限の状態でも本線が止まらないことを固定する。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const stage8Src = read('js/maze-stage8.ts');
const genSrc = read('js/maze-generate.ts');

// 関数本体を取り出す (素朴な波括弧カウント)
function fnBody(src, name) {
  const i = src.indexOf(`function ${name}(`);
  if (i < 0) return '';
  const open = src.indexOf('{', i);
  let depth = 0;
  for (let j = open; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(open, j + 1); }
  }
  return '';
}

console.log('--- パン壁 (ステージ8): 近道であることと満腹表示 ---');
const stage8CreateEatState = loadActualFunction('js/maze-stage8.ts', 'stage8CreateEatState', { STAGE8_EAT_MAX_PER_ENTRY: 3 }).invoke;
const stage8EatBreadWall = loadActualFunction('js/maze-stage8.ts', 'stage8EatBreadWall').invoke;
{
  const st = stage8CreateEatState();
  stage8EatBreadWall(st, 'w1'); stage8EatBreadWall(st, 'w2'); stage8EatBreadWall(st, 'w3');
  check('入場内3回で満腹になる', stage8EatBreadWall(st, 'w4') === 'full');
  check('入り直すと食べられる回数が回復する', stage8EatBreadWall(stage8CreateEatState(), 'w4') === 'eaten');
}
check('パン壁の満腹判定は栄養バッファ(胃袋)とは無関係',
  !/nutrient|Nutrient|buffer|Buffer/.test(fnBody(stage8Src, 'stage8EatBreadWall')));
check('パン壁は近道の辺だけに置かれる (本線の形を変えない)',
  /stage8FindShortcutEdges\(grid, cols, rows, stairCell, fermentKeys, 5, 2\)/.test(stage8Src));
check('満腹表示で「近道」「食べなくても進める」が分かる',
  stage8Src.includes('この壁は近道だよ。食べなくても回り道で先へ進める'));
check('満腹表示で「入り直すと また食べられる」が分かる',
  stage8Src.includes('入り直すと また食べられる'));
check('旧い満腹表示(進めないと読める文言)が残っていない',
  !stage8Src.includes('おなか いっぱい……入り直すと また食べられそうだ')
  && !stage8Src.includes('パンの壁だ。でも おなか いっぱい……'));
check('近接ヒントでも近道であることが分かる',
  /パンの壁を食べる \(近道・あと/.test(stage8Src));

console.log('--- お菓子の家: 任意であることと通路を塞がないこと ---');
const spawnHouseBody = fnBody(genSrc, 'spawnCandyHouse');
check('お菓子の家は当たり判定を置かない (通路を塞がない)',
  spawnHouseBody.length > 0 && !spawnHouseBody.includes('obstacles.push'));
check('お菓子の家は行き止まり優先で置かれる',
  genSrc.includes('const candyDeadEnds = deadEnds.filter'));
const witchCallers = (genSrc.match(/startCandyWitchBattle\(/g) || []).length;
check('魔女戦は壁を食べたときだけ始まる (進行条件になっていない)',
  witchCallers === 2 && fnBody(genSrc, 'eatCandyHouseWall').includes('startCandyWitchBattle(house)'));
check('お菓子の家の確認文で「食べなくても進める」が分かる',
  genSrc.includes('食べなくても先へ進めるよ'));
check('お菓子の家を食べる処理は胃袋上限で止まらない (栄養は加算のみ)',
  !/full|いっぱい/.test(fnBody(genSrc, 'eatCandyHouseWall')));

console.log('--- 栄養の扉: 隠し入口で任意であること ---');
check('栄養の扉のヒントで「開けなくても進める」が分かる',
  genSrc.includes('開けなくても先へ進めるよ'));
{
  const spawnIds = [...genSrc.matchAll(/spawnNutritionDoor\([^)]*'([a-z0-9-]+-nutrition-door)'/g)].map(m => m[1]);
  const stageFiles = ['js/maze-stage2.ts', 'js/maze-stage3.ts', 'js/maze-stage6.ts'];
  const ids = stageFiles.flatMap(f => [...read(f).matchAll(/'([a-z0-9-]+-nutrition-door)'/g)].map(m => m[1]));
  check('栄養の扉は隠し入口の4か所だけに置かれる',
    ids.length === 4 && ids.every(id => /stage[236]-f[12]-nutrition-door/.test(id)),
    `ids=${ids.join(',')}`);
}

console.log('--- 食べ物の雨: 取らなくても進めること ---');
check('食べ物の雨の開始表示で任意であることが分かる',
  genSrc.includes('キャッチしてね（取らなくても進めるよ）'));

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
