/**
 * test/test_event105_boss_name.js — イベント105の説明文のボス名が実ボスと一致するか (2026/12/10)
 * 検証:
 *  - イベント105のボスは STAGE_BOSS_TYPE_IDX[105] の種で、その名前を
 *    案内カード目的文・イベントカード説明・詳細説明・未解放時の目的文・発見ヒントの
 *    5か所すべてが含んでいる
 *  - 105の文面に旧ボス名「うに大王」が残っていない
 *  - 同系統: イベント101/102/104の目的文は実ボス名を含み、103は実ボス名の末尾「元帥」を含む
 * 実行方法: node test/test_event105_boss_name.js
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const configSrc = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');
const typesSrc = fs.readFileSync(path.join(root, 'js', 'models-enemy-types.ts'), 'utf8');
const eventSrc = fs.readFileSync(path.join(root, 'js', 'event-stage.ts'), 'utf8');
const islandSrc = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 実ボス名を STAGE_BOSS_TYPE_IDX と ENEMY_TYPES の並びから引く
const bossIdxMatch = configSrc.match(/STAGE_BOSS_TYPE_IDX[^=]*=\s*\{([^}]+)\}/);
const bossIdx = {};
if (bossIdxMatch) {
  for (const m of bossIdxMatch[1].matchAll(/(\d+):\s*(\d+)/g)) bossIdx[Number(m[1])] = Number(m[2]);
}
const typeNames = [...typesSrc.matchAll(/\{ name: '([^']+)'/g)].map((m) => m[1]);
function bossName(stageNo) {
  const idx = bossIdx[stageNo];
  return typeof idx === 'number' ? typeNames[idx] : null;
}

const name105 = bossName(105);
check('イベント105の実ボス名が引ける', !!name105, `idx=${bossIdx[105]}`);

// 105の文面5か所
function lineContaining(src, needle) {
  return src.split('\n').find((l) => l.includes(needle)) || '';
}
const spots105 = [
  ['案内カード目的文(event-stage)', lineContaining(eventSrc, "objective: 'うらみを持った魚たちを鎮めて")],
  ['イベントカード説明(island-stage directEvents)', lineContaining(islandSrc, "{ no: 105, name: '魚のうらみ'")],
  ['詳細説明(island-stage descriptions)', lineContaining(islandSrc, "105: 'うらみを持った魚たちを鎮めて")],
  ['未解放時の目的文(island-stage purposes)', islandSrc.split('\n').filter((l) => l.includes("105: 'うらみを持った魚たちを鎮めて")).pop() || ''],
  ['発見ヒント(island-stage discoveryTexts)', lineContaining(islandSrc, "105: { mood: 'タケオに魚をあげすぎて")],
];
for (const [label, line] of spots105) {
  check(`105 ${label} に実ボス名「${name105}」がある`, !!name105 && line.includes(name105), line.trim());
  check(`105 ${label} に旧ボス名「うに大王」が残っていない`, !line.includes('うに大王'), line.trim());
}

// 同系統: 他イベントの目的文と実ボス名
for (const no of [101, 102, 104]) {
  const name = bossName(no);
  const line = lineContaining(eventSrc, `objective:`) && eventSrc.split('\n').find((l) => l.includes('objective:') && name && l.includes(name));
  check(`イベント${no} の目的文に実ボス名「${name}」がある`, !!line);
}
{
  const name103 = bossName(103);
  const line = eventSrc.split('\n').find((l) => l.includes('objective:') && l.includes('元帥'));
  check(`イベント103 の目的文の「元帥」が実ボス名「${name103}」と合う`, !!name103 && name103.endsWith('元帥') && !!line);
}

console.log(`\n結果: ${failed === 0 ? '全件合格' : failed + '件 不合格'}`);
process.exit(failed === 0 ? 0 : 1);
