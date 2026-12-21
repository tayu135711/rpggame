/* 2026/12/19 素材ボス8体のサイズ感点検の回帰テスト。
   待機中の実測寸法(visualSize)で戦闘・フィールド正規化したとき、
   旧ボス(戦闘高さ1.83〜2.41 / フィールド高さ約3.6)と比べて
   潰れすぎ・大きすぎにならないことを固定する。数値・報酬は対象外。 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const food = fs.readFileSync(path.join(root, 'js/models-food-monsters.ts'), 'utf8');
const battle = fs.readFileSync(path.join(root, 'js/battle-scene.ts'), 'utf8');
const maze = fs.readFileSync(path.join(root, 'js/maze-generate.ts'), 'utf8');
const nameFix = fs.readFileSync(path.join(root, 'js/models-name-fix.ts'), 'utf8');

let pass = 0, fail = 0;
function ok(cond, label) {
  if (cond) { pass++; } else { fail++; console.error('FAIL:', label); }
}

// 素材キー -> [名前, 戦闘目標高さ, 戦闘幅上限, フィールド目標高さ, フィールド幅上限]
const BOSSES = {
  // 2026/12/20 厳し目再評価: ジンジャーは戦闘目標高さ2.6→2.95・幅上限2.3、
  // クラーケンはフィールド幅上限5.0→5.6(会話・フィールドで小さく見えた)
  gingerbreadMan: ['ジンジャーブレッド将軍', 2.95, 2.3, 3.6, 3.9],
  squidBoss: ['ぷかぷかいか', 2.45, 2.15, 3.6, 3.9],
  kraken: ['クラーケン大王', 2.6, 4.1, 3.6, 5.6],
  tacoFighter: ['ブリトーファイター', 2.45, 2.6, 3.6, 3.9],
  arepaFighter: ['まるパンファイター', 2.45, 3.7, 3.6, 4.8],
  hamburguerFighter: ['バーガーファイター', 3.1, 5.0, 4.3, 5.6],
  pumpkinKnight: ['パンプキンナイト', 2.15, 2.9, 3.6, 4.8],
  cuteGhost: ['わたあめおばけ', 2.45, 2.9, 3.6, 3.9], // 中心ずれ修正後の実測で幅上限を広げた
};

for (const [key, [name, bTarget, bCap, fTarget, fCap]] of Object.entries(BOSSES)) {
  const m = food.match(new RegExp(key + ':[\\s\\S]*?visualSize: \\[([\\d.]+), ([\\d.]+), ([\\d.]+), (-?[\\d.]+)\\]'));
  ok(!!m, `${name} visualSize がある`);
  if (!m) continue;
  const [w, h] = [parseFloat(m[1]), parseFloat(m[2])];
  const battleH = h * Math.min(bTarget / h, bCap / w);
  const fieldH = h * Math.min(fTarget / h, fCap / w);
  ok(battleH >= 1.9 && battleH <= 3.0, `${name} 戦闘高さ ${battleH.toFixed(2)} が 1.9〜3.0`);
  ok(fieldH >= 2.45 && fieldH <= 3.65, `${name} フィールド高さ ${fieldH.toFixed(2)} が 2.45〜3.65`);
  // 2026/12/20: 個別に引き上げた2体の実効高さが実際に上がっていること
  if (key === 'gingerbreadMan') ok(battleH >= 2.85, `ジンジャーブレッド戦闘高さ ${battleH.toFixed(2)} >= 2.85`);
  if (key === 'kraken') ok(fieldH >= 3.25, `クラーケンフィールド高さ ${fieldH.toFixed(2)} >= 3.25`);
}

// 正規化側が実測寸法を優先すること
ok(food.includes('g.userData.measuredSize'), 'buildFoodMonsterModel が measuredSize を持たせる');
ok(battle.includes('measured ? measured.height'), '戦闘正規化が measuredSize を優先');
ok(maze.includes('measured ? measured.height'), 'フィールド正規化が measuredSize を優先');
ok(nameFix.includes('g.userData.measuredSize'), '名前修正パーツ配置が measuredSize を優先');

// 横に広い素材ボスの幅上限が戦闘・フィールド両方にあること
for (const name of ['クラーケン大王', 'ブリトーファイター', 'まるパンファイター', 'パンプキンナイト', 'わたあめおばけ']) {
  ok(battle.includes(`'${name}':`), `戦闘幅上限に ${name}`);
}
for (const name of ['クラーケン大王', 'まるパンファイター', 'パンプキンナイト']) {
  ok(maze.includes(`'${name}':`), `フィールド幅上限に ${name}`);
}
// 2026/12/20 厳し目再評価の実値がソース側の表にあること
ok(battle.includes("'ジンジャーブレッド将軍': 2.95"), '戦闘目標高さ表にジンジャー2.95');
ok(battle.includes("'ジンジャーブレッド将軍': 2.3"), '戦闘幅上限表にジンジャー2.3');
ok(maze.includes("'クラーケン大王': 5.6"), 'フィールド幅上限表にクラーケン5.6');
// 明るさ補正: 複製済みの個体材質だけを明るくし、共有材質を汚さないこと。
// ジンジャーは名前修正側の上限(maxColor)で打ち消されないこと。
ok(food.includes("key === 'kraken' || key === 'gingerbreadMan' || key === 'squidBoss'"), 'クラーケン/ジンジャー/ぷかぷかいかの明るさ補正がある');
ok(food.includes('[1.72, 1.60, 1.52]'), 'クラーケンの明るさ倍率1.72/1.60/1.52');
ok(food.includes('[1.16, 1.13, 1.11]'), 'ぷかぷかいかの明るさ倍率1.16/1.13/1.11(会話の白飛び回避)');
// 2026/12/21 全キャラ点検: ぷかぷかいかの帽子の後付けは除去(素材そのまま)
ok(!nameFix.includes('0x35609c'), 'ぷかぷかいかに帽子の後付けが無い');
ok(food.indexOf('o.material = Array.isArray(o.material)')
  < food.indexOf("key === 'kraken' || key === 'gingerbreadMan'"),
  '明るさ補正は材質複製の後に当てる(共有材質を汚さない)');
const nameFixSrc = nameFix;
// 2026/12/21: ジンジャーの色寄せ後付けは除去し、露出補正は本体側(food)に移した
ok(food.includes('[2.1, 1.85, 1.55]'), 'ジンジャーの露出補正が本体側にある');

// バーガーは会話・フィールド配置・戦闘で巨大化の決まりがそろうこと
ok((maze.match(/バーガーファイター' \? 5\.6/g) || []).length >= 2, 'バーガー幅上限5.6が会話と配置の両方');
ok(battle.includes('isBurgerBoss && isGiantBoss'), 'バーガー戦闘巨大化の専用値');

console.log(`test_boss_size_1219: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
