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
  gingerbreadMan: ['ジンジャーブレッド将軍', 2.6, 2.15, 3.6, 3.9],
  squidBoss: ['ぷかぷかいか', 2.45, 2.15, 3.6, 3.9],
  kraken: ['クラーケン大王', 2.6, 4.1, 3.6, 5.0],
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
  ok(battleH >= 1.9 && battleH <= 2.65, `${name} 戦闘高さ ${battleH.toFixed(2)} が 1.9〜2.65`);
  ok(fieldH >= 2.45 && fieldH <= 3.65, `${name} フィールド高さ ${fieldH.toFixed(2)} が 2.45〜3.65`);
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
// バーガーは会話・フィールド配置・戦闘で巨大化の決まりがそろうこと
ok((maze.match(/バーガーファイター' \? 5\.6/g) || []).length >= 2, 'バーガー幅上限5.6が会話と配置の両方');
ok(battle.includes('isBurgerBoss && isGiantBoss'), 'バーガー戦闘巨大化の専用値');

console.log(`test_boss_size_1219: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
