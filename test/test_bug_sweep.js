// バグ点検(2026/12/09): 村での誤発火ガードと、扉を考慮した敵の経路探索の回帰テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' => ' + detail : ''}`); }
}

const stage2 = fs.readFileSync(path.join(root, 'js/maze-stage2.ts'), 'utf8');
const stage3 = fs.readFileSync(path.join(root, 'js/maze-stage3.ts'), 'utf8');
const gen = fs.readFileSync(path.join(root, 'js/maze-generate.ts'), 'utf8');

function fnBody(src, name) {
  const i = src.indexOf(`function ${name}`);
  if (i < 0) return '';
  return src.slice(i, i + 600);
}

check('ステージ2水門: 村ガードがある',
  fnBody(stage2, 'updateStage2Watergate').includes('isCurrentVillage'));
check('ステージ3偽の部屋: 村ガードがある',
  fnBody(stage3, 'updateStage3FakeRoom').includes('isCurrentVillage'));
check('経路探索: 扉の開閉をコライダーで見る補助関数がある',
  gen.includes('function mazeDoorEdgePassable') && gen.includes('mazeDoorEdgePassable(cur.r, cur.c, d)'));

/* ---- mazeFindPath の扉対応を実際に動かして確かめる ---- */
function extractFn(src, name) {
  const start = src.indexOf(`function ${name}`);
  if (start < 0) throw new Error(`not found: ${name}`);
  // 引数の閉じ括弧を探し、その後の戻り値型(<>内の{}含む)を飛ばして本体の{へ
  let i = src.indexOf('(', start);
  let pd = 0;
  for (; i < src.length; i++) {
    if (src[i] === '(') pd++;
    else if (src[i] === ')') { pd--; if (pd === 0) { i++; break; } }
  }
  let ad = 0;
  for (; i < src.length; i++) {
    if (src[i] === '<') ad++;
    else if (src[i] === '>') ad--;
    else if (src[i] === '{' && ad === 0) break;
  }
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(start, j + 1); }
  }
  throw new Error(`unbalanced: ${name}`);
}
function stripTypes(code) {
  const { transformSync } = require('rolldown/experimental');
  return transformSync('eval.ts', code).code;
}
const code = stripTypes(extractFn(gen, 'mazeDoorEdgePassable')) + '\n' + stripTypes(extractFn(gen, 'mazeFindPath'));

// 1x3 の横並び。真ん中のセルへの辺に壁フラグがある(扉)
function makeGrid() {
  const cell = (walls) => ({ walls: { N: true, S: true, E: true, W: true, ...walls } });
  return [[cell({ E: true }), cell({ W: true, E: false }), cell({ W: false })]];
}
// cellToWorld: CELL=4、中心は (c-1)*4, (r)*4 とする
const sandbox = new Function('collidesWithWalls', 'cellToWorldX', 'cellToWorldZ', `
  ${code}
  return { mazeFindPath, mazeDoorEdgePassable };
`);
const cx = (c) => (c - 1) * 4;
const cz = (r) => r * 4;

// 扉が閉じている(コライダーあり): 経路なし
let api = sandbox(() => true, cx, cz);
check('扉が閉じていると経路は引けない', api.mazeFindPath(makeGrid(), 0, 0, 0, 2).length === 0);

// 扉が開いている(コライダーなし): 経路が引ける
api = sandbox(() => false, cx, cz);
const openPath = api.mazeFindPath(makeGrid(), 0, 0, 0, 2);
check('扉が開いていると経路が引ける(帰巣できる)', openPath.length === 2 && openPath[1].c === 2, JSON.stringify(openPath));

// コライダーが取得できない環境では従来どおり壁扱い
api = sandbox(undefined, cx, cz);
check('コライダー不明時は壁として扱う(従来互換)', api.mazeFindPath(makeGrid(), 0, 0, 0, 2).length === 0);

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
