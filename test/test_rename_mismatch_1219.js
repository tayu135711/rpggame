/*
  名前と見た目の不一致修正・改名担当 (2026/12/19) の回帰テスト
  - 改名した種族・進化形が現行名で存在し、旧名の種族定義が残っていない
  - 旧名セーブ互換: js/save.ts の TYPE_NAME_ALIASES(仲間復元)と
    RENAMED_MONSTER_NAMES(図鑑・捕獲・撃破回数などの名前記録)の両方に
    旧名→新名があり、寄せ先が現行の種族名/進化形名である
  - 過去の改名の連鎖(ギョロリ大王→あら煮大王→あおカニ大王 等)も
    最終の新名へ直接寄る
  - 期限切れ卵兵は技名「卵兵の号令」等との結び付きが強いため改名しない
  実行方法: node test/test_rename_mismatch_1219.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const enemyTypes = read('js/models-enemy-types.ts');
const save = read('js/save.ts');
const battleScene = read('js/battle-scene.ts');
const lore = read('js/monster-lore.ts');
const knowledge = read('js/knowledge.ts');
const story = read('js/story.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// [旧名, 新名] 進化形も対で含む
const RENAMES = [
  ['みたらし団子三兄弟', 'はなみ団子三兄弟'],
  ['ごまみたらし団子三兄弟', '三色はなみ団子三兄弟'],
  ['タコスファイター', 'ブリトーファイター'],
  ['炎のタコスファイター', '炎のブリトーファイター'],
  ['ゆでたまごぼうや', 'ゆでたまご兄弟'],
  ['たこやきボンバー', 'たこやき一舟ボンバー'],
  ['特製たこやきボンバー', '特製たこやき一舟ボンバー'],
  ['大とろにぎり坊や', 'ねぎとろ巻き坊や'],
  ['アレパファイター', 'まるパンファイター'],
  ['目覚めのアレパファイター', '目覚めのまるパンファイター'],
  ['毒きのこ大王', '毒きのこぐも'],
  ['あら煮大王', 'あおカニ大王'],
  ['深海のあら煮大王', '深海のあおカニ大王'],
  ['ロックチョコゴーレム', 'ロックゴーレム'],
  ['ソフトクリームスライム', 'ソフトクリームの精'],
];

// 現行の種族名・進化形名の一覧
const currentNames = new Set();
for (const m of enemyTypes.matchAll(/(?:name|evolvedName):\s*'([^']+)'/g)) currentNames.add(m[1]);

// save.ts の2つの対応表を抜き出す
function extractTable(marker) {
  const start = save.indexOf(marker);
  if (start < 0) return {};
  const end = save.indexOf('};', start);
  const body = save.slice(start, end);
  const table = {};
  for (const m of body.matchAll(/'([^']+)':\s*'([^']+)'/g)) table[m[1]] = m[2];
  return table;
}
const typeAliases = extractTable('const TYPE_NAME_ALIASES');
const renamedNames = extractTable('const RENAMED_MONSTER_NAMES');

console.log('--- 改名: 現行名の存在と旧名定義の不在 ---');
for (const [oldName, newName] of RENAMES) {
  check(`${oldName} → ${newName}: 新名が種族/進化形として存在`, currentNames.has(newName));
  check(`${oldName} → ${newName}: 旧名の種族定義が残っていない`, !currentNames.has(oldName));
}

console.log('--- 旧名セーブ互換: 両対応表 ---');
for (const [oldName, newName] of RENAMES) {
  check(`仲間復元 TYPE_NAME_ALIASES: ${oldName} → ${newName}`, typeAliases[oldName] === newName,
    `actual=${typeAliases[oldName]}`);
  check(`名前記録 RENAMED_MONSTER_NAMES: ${oldName} → ${newName}`, renamedNames[oldName] === newName,
    `actual=${renamedNames[oldName]}`);
  check(`名前記録 怒りの${oldName} → 怒りの${newName}`,
    renamedNames[`怒りの${oldName}`] === `怒りの${newName}`,
    `actual=${renamedNames[`怒りの${oldName}`]}`);
  // 寄せ先が現行名であること(一段で解決し、存在しない名前へ寄らない)
  check(`${newName} は現行名(寄せ先が実在)`, currentNames.has(typeAliases[oldName]));
}

console.log('--- 過去改名の連鎖が最終名へ直接寄る ---');
const CHAINS = [
  ['ギョロリ大王', 'あおカニ大王'],
  ['深海のギョロリ大王', '深海のあおカニ大王'],
  ['ストーンゴーレム', 'ロックゴーレム'],
  ['大樹のぬし', '毒きのこぐも'],
];
for (const [oldName, newName] of CHAINS) {
  check(`連鎖 TYPE_NAME_ALIASES: ${oldName} → ${newName}`, typeAliases[oldName] === newName,
    `actual=${typeAliases[oldName]}`);
  check(`連鎖 RENAMED_MONSTER_NAMES: ${oldName} → ${newName}`, renamedNames[oldName] === newName,
    `actual=${renamedNames[oldName]}`);
}
check('連鎖 怒りのギョロリ大王 → 怒りのあおカニ大王',
  renamedNames['怒りのギョロリ大王'] === '怒りのあおカニ大王');
check('連鎖 怒りの大樹のぬし → 怒りの毒きのこぐも',
  renamedNames['怒りの大樹のぬし'] === '怒りの毒きのこぐも');

console.log('--- 追随と据え置き ---');
check('期限切れ卵兵は改名しない(技名・兵士三人組との結び付き)',
  currentNames.has('期限切れ卵兵'));
check('毒きのこ(進化前)はそのまま', currentNames.has('毒きのこ'));
check('ソフトクリームの精は手足なし判定を維持(の精で腕が付かない)',
  /スライム\|ソフトクリーム\|/.test(battleScene));
check('図鑑設定文に旧名キーが残っていない',
  !RENAMES.some(([oldName]) => lore.includes(`'${oldName}':`)));
check('豆知識の対象に旧名が残っていない',
  !RENAMES.some(([oldName]) => knowledge.includes(`target: '${oldName}'`)));
check('登場・再戦会話の話者名に旧名が残っていない',
  !RENAMES.some(([oldName]) => story.includes(`name: '${oldName}'`)));
check('ボス登場カード肩書きがブリトーに追随',
  story.includes('灼熱のリングに立つブリトーのファイター'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
