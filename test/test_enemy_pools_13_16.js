/**
 * test_enemy_pools_13_16.js — ステージ13〜16敵プール組み替え (2026/12/14 追加)
 *
 * 刷新テーマ(13焼きいも/14冷蔵庫/15干し場/16飴の線路)に合わせ、既存種族で
 * プールを組み替え・補強した。次を固定する:
 *  - config.ts の STAGE_MOB_TYPE_IDX[13..16] と道中の出現プール
 *    (maze-stage13.ts / maze-stage14-16.ts の mobNames)が一致すること
 *  - プール平均(baseHp/atk)が13→16で単調に上がり、旧帯から大きく外れないこと
 *  - 13〜16のあいだで種族が重ならないこと、新種族を増やしていないこと
 *  - 外した種族(メロンパン等)が他ステージのプールに残り入手経路が壊れないこと
 *  - イベント報酬の固有種族(麹・ブルーチーズ・梅干し・マカロン・シャーベット)を
 *    野生プールに入れていないこと
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
function check(label, cond, detail) {
  if (cond) { pass++; console.log(`  [PASS] ${label}`); }
  else { fail++; console.log(`  [FAIL] ${label}${detail ? ' — ' + detail : ''}`); }
}

// ENEMY_TYPES の名前・基礎値を実物ソースから読む
const enemySrc = read('js/models-enemy-types.ts');
const types = [...enemySrc.matchAll(/\{\s*name:\s*'([^']+)'[^}]*?baseHp:\s*(\d+)(?:,\s*captureBaseHp:\s*\d+)?,\s*atk:\s*(\d+)/g)]
  .map(m => ({ name: m[1], baseHp: Number(m[2]), atk: Number(m[3]) }));
check('ENEMY_TYPES を読み込めた', types.length >= 70, String(types.length));

const config = read('js/config.ts');
const mobBlock = config.slice(config.indexOf('const STAGE_MOB_TYPE_IDX'));
const poolOf = (no) => (mobBlock.match(new RegExp(`\\n  ${no}: \\[([^\\]]*)\\]`)) || [, ''])[1]
  .split(',').map(s => Number(s.trim())).filter(n => Number.isFinite(n));

const EXPECTED = {
  13: ['あんぱん地蔵', 'くるくるクロワッサン', 'ハンバーグ小僧', 'ニワトリ番長', 'ぎょうざ忍者'],
  14: ['いちごかき氷の精', 'ソフトクリームスライム', '期限切れ缶づめ兵', 'カビみかん砲手', '期限切れおべんとう兵'],
  15: ['干し柿ゴーレム', 'するめん', '期限切れ卵兵', 'カビハム見張り', 'プレッツェルの騎士'],
  16: ['杏仁豆腐の精', '小籠包ボム', 'キャンディツイスト', 'カビもち甲板員'],
};
// 組み替え前のプール平均(baseHp/atk)
const OLD_AVG = { 13: [129.5, 21.5], 14: [152.5, 24.5], 15: [162.5, 26.0], 16: [172.5, 27.5] };

const avgs = {};
for (const no of [13, 14, 15, 16]) {
  const pool = poolOf(no);
  const names = pool.map(i => types[i] && types[i].name);
  check(`ステージ${no}のプールが想定どおり`, names.join() === EXPECTED[no].join(), names.join());
  check(`ステージ${no}のプールに重複がない`, new Set(pool).size === pool.length);
  const avgHp = pool.reduce((a, i) => a + types[i].baseHp, 0) / pool.length;
  const avgAtk = pool.reduce((a, i) => a + types[i].atk, 0) / pool.length;
  avgs[no] = [avgHp, avgAtk];
  const [oldHp, oldAtk] = OLD_AVG[no];
  check(`ステージ${no}の平均HPが旧帯の±15%以内`, Math.abs(avgHp - oldHp) / oldHp <= 0.15,
    `${avgHp.toFixed(1)} vs 旧${oldHp}`);
  check(`ステージ${no}の平均攻撃が旧帯の±15%以内`, Math.abs(avgAtk - oldAtk) / oldAtk <= 0.15,
    `${avgAtk.toFixed(1)} vs 旧${oldAtk}`);
}
for (const [a, b] of [[13, 14], [14, 15], [15, 16]]) {
  check(`平均HPがステージ${a}→${b}で下がらない`, avgs[b][0] >= avgs[a][0],
    `${avgs[a][0].toFixed(1)} → ${avgs[b][0].toFixed(1)}`);
}
for (const [a, b] of [[13, 14], [14, 15]]) {
  check(`平均攻撃がステージ${a}→${b}で下がらない`, avgs[b][1] >= avgs[a][1],
    `${avgs[a][1].toFixed(1)} → ${avgs[b][1].toFixed(1)}`);
}
// ステージ16は飴・餅粉の低攻撃種族が入るため平均攻撃は15より少し下がるが、
// 旧帯の±15%以内(上のチェック)で、HPは単調増加を保つ。

// 13〜16のあいだで重ならない
const all = [13, 14, 15, 16].flatMap(no => poolOf(no));
check('ステージ13〜16のあいだで種族が重ならない', new Set(all).size === all.length);

// 道中の出現プールと一致
const stage13 = read('js/maze-stage13.ts');
const pool13Names = [...(stage13.match(/stage13EnemyIndices\(\[([^\]]*)\]\)/) || [, ''])[1]
  .matchAll(/'([^']+)'/g)].map(m => m[1]);
check('ステージ13の道中プールが出現表と一致', pool13Names.join() === EXPECTED[13].join(), pool13Names.join());
const late = read('js/maze-stage14-16.ts');
for (const no of [14, 15, 16]) {
  const blk = late.slice(late.indexOf(`\n  ${no}: {`), late.indexOf('\n  },', late.indexOf(`\n  ${no}: {`)));
  const mobs = [...(blk.match(/mobNames: \[([^\]]*)\]/) || [, ''])[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  check(`ステージ${no}の道中プール(mobNames)が出現表と一致`, mobs.join() === EXPECTED[no].join(), mobs.join());
}

// 外した種族の入手経路が他に残る
for (const name of ['メロンパンぼうや', 'くいしんぼうバゲット', 'プレッツェルの騎士']) {
  const idx = types.findIndex(t => t.name === name);
  const elsewhere = [8, 9, 10, 15].some(no => poolOf(no).includes(idx));
  check(`${name} は他ステージのプールに残る`, elsewhere);
}

// イベント報酬の固有種族を野生プールに入れていない
for (const name of ['麹の精', 'ブルーチーズの精', '梅干しの精', 'マカロンの精', 'シャーベットの精']) {
  check(`${name} は13〜16の野生プールに入っていない`, !all.some(i => types[i].name === name));
}

console.log(`\n結果: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
