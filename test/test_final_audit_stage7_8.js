// 最終全点検 ステージ7・8 (2026/12/14) の回帰テスト
// - 小麦粉の棚・炭掘りの宝箱を開けずに離れても、再入場で出し直される
// - ステージ8のボス接近警告が戦闘・島帰還・他場面で残らない
const fs = require('fs');
const path = require('path');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const root = path.join(__dirname, '..');
const s7 = fs.readFileSync(path.join(root, 'js', 'maze-stage7.ts'), 'utf8');
const s8 = fs.readFileSync(path.join(root, 'js', 'maze-stage8.ts'), 'utf8');
const main = fs.readFileSync(path.join(root, 'js', 'main.ts'), 'utf8');
const island = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8');

// 小麦粉の棚: 開封済みなら再入場で未開封の宝箱を出し直す
check('S8 棚の宝箱を再入場で出し直す',
  /shelfFlags\['stage8-f1-flour-shelf'\][\s\S]{0,200}spawnChest\(sx, sz, false, 'stage8-f1-secret-flour'\)/.test(s8));
// 炭掘り: 宝箱が出たことを記録し、再入場で出し直す
check('S7 炭掘りで宝箱が出たことを記録する',
  /flags\[`stage7-f1-coal-\$\{index\}-chest`\] = true/.test(s7));
check('S7 炭掘りの宝箱を再入場で出し直す',
  /coalFlags\[`stage7-f1-coal-\$\{index\}-chest`\][\s\S]{0,200}spawnChest\(x, z, false, `stage7-f1-coal-chest-\$\{index\}`\)/.test(s7));
// 宝箱ID・報酬は変えていない
check('宝箱IDは従来どおり',
  s8.includes("'stage8-f1-secret-flour'") && s7.includes('stage7-f1-coal-chest-${index}'));

// ボス接近警告: ステージ8・2階を歩いている間だけ出す
check('S8 警告は戦闘・島・他ステージで消える判定がある',
  /inStage8Floor2[\s\S]{0,500}!islandVisible && !window\.battleState/.test(s8)
  && /currentStageNo === 8/.test(s8));
check('S8 警告の更新は場面分岐の外で毎フレーム呼ばれる',
  main.indexOf('updateStage8GuardHint()') > -1
  && main.indexOf('updateStage8GuardHint()') < main.indexOf('updateStage8Field(dt)'));
check('S8 警告は島帰還の片付けでも消える',
  /resetStage8GuardHint/.test(island));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
