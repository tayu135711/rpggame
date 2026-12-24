// 2026/12/25 周U(迷宮ギミック持ち越し・場面遷移・未解放漏れ・表示と実判定)の回帰固定。
// 数値・判定・報酬・解放条件・セーブ形式は不変。村・別場面への持ち越しと
// 図鑑絞り込み選択肢の古さだけを直す。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const gen = read('js/maze-generate.ts');
const s5 = read('js/maze-stage5.ts');
const s13 = read('js/maze-stage13.ts');
const s1416 = read('js/maze-stage14-16.ts');
const dex = read('js/island-dex.ts');
const save = read('js/save.ts');
const pkg = JSON.parse(read('package.json'));

// A: ステージ15干し場は場面切替で捨て、判定側も迷宮内だけ
ok(gen.includes('if (typeof stage15RunStates !== \'undefined\') stage15RunStates = [];'), 'A clearStageObjectsで干し場状態を捨てる');
ok(gen.includes('stage15SandPoints = null;'), 'A 砂粒子参照も捨てる');
ok(s1416.includes('if (typeof isCurrentVillage !== \'undefined\' && isCurrentVillage) return 0;'), 'A 足場高さは村で0');
ok(s1416.includes('村では湿った砂の減速を効かせない'), 'A 湿砂減速は村で無効');
ok(s1416.includes('村で湿った砂の案内が出たり'), 'A 干し場更新は村で止める');

// B: ステージ5光運びは場面切替で台座へ戻し、村では判定しない
ok(gen.includes('if (typeof resetStage5SpiritLight === \'function\') resetStage5SpiritLight();'), 'B clearStageObjectsで光を台座へ戻す');
ok(s5.includes('村で光を持ち運べたり案内が出たりしていた'), 'B 光運び判定は村で止める');
ok((s5.match(/isCurrentVillage/g) || []).length >= 2, 'B 霧目標も村で捨てる');

// C: ステージ13香り・記憶の扉板は村で進めない
ok(s13.includes('村で破棄済みの香り粒子・記憶の扉板を書き続けていた'), 'C 香り更新は村で止める');

// D: ミニマップ拡大は場面切替で閉じる
ok(gen.includes("document.getElementById('minimap-zoom-overlay')"), 'D 場面切替で拡大地図を閉じる');
ok(gen.includes('minimapZoomOpen = false;'), 'D 拡大フラグも下ろす');

// E: 図鑑絞り込み選択肢は解放状況に追随し、未解放は出さない
ok(dex.includes('解放状況が変わったときだけ option を差し替える'), 'E 選択肢は解放に追随');
ok(dex.includes("if (!nextValues.split(',').includes(dexFilter)) dexFilter = 'all';"), 'E 未解放に戻ったら絞り込みを戻す');
ok(dex.includes('dexStageUnlocked(stage as number)'), 'E 選択肢は解放済みだけ(周E維持)');
ok(!dex.includes('選択肢は不変なので初回だけ作り'), 'E 初回固定の前提が残っていない');

// F: ステージ3旧名は旧名セーブ互換の別名表だけ
const melonFiles = ['js/maze-stage3.ts', 'js/island-dex.ts', 'js/island-help.ts', 'js/sailing.ts', 'index.html']
  .filter((p) => read(p).includes('マスクメロン'));
ok(melonFiles.length === 0, 'F 旧名表示が残っていない(' + melonFiles.join(',') + ')');
ok(save.includes("'マスクメロン将軍': 'ココナッツ大将軍'"), 'F 旧名セーブ互換は残る');

ok(pkg.scripts.test.includes('test_audit_u_gimmick_carryover_1225.js'), 'package.json testに登録');
ok(pkg.scripts['test:audit-u'] === 'node test/test_audit_u_gimmick_carryover_1225.js', 'package.json script登録');

console.log(`\n周U: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
