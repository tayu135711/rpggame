// 復活薬の上位行の使用可否 (2026/12/07 通しプレイ検証で発見):
// 基本のふっかつのくすりが0個でも、いいふっかつのくすり／せいなるふっかつのくすりは
// 持っていれば使えること。基本薬の行は従来どおり基本薬の個数で判定する。
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'js/battle-commands.ts'), 'utf8');

let passed = 0;
let failed = 0;
function check(name, ok, detail = '') {
  if (ok) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${detail ? ` (${detail})` : ''}`);
  }
}

console.log('--- 復活薬の使用可否 ---');
check('上位復活薬用の判定 canUseReviveTier がある',
  src.includes('const canUseReviveTier = !!battleState && hasFainted;'));
check('上位復活薬の行は canUseReviveTier で判定する',
  src.includes('consumableCount(t.key), !canUseReviveTier)'));
check('上位復活薬の行が基本薬の個数判定 canUseRevive に縛られていない',
  !src.includes('consumableCount(t.key), !canUseRevive)'));
check('基本薬の行は従来どおり canUseRevive で判定する',
  src.includes('consumables.revive, !canUseRevive)'));
check('canUseRevive は基本薬の個数を含む',
  src.includes('const canUseRevive   = consumables.revive > 0 && !!battleState && hasFainted;'));
check('上位復活薬の行は所持数>0のときだけ出す',
  src.includes('REVIVE_TIERS.slice(1).filter(t => consumableCount(t.key) > 0)'));

console.log('--- 判定ロジックの再現 ---');
// 判定式をそのまま再現し、基本薬0＋上位薬ありで上位薬が有効になることを固定する
function gating({ revive, reviveM, reviveMax, inBattle, hasFainted }) {
  const canUseRevive = revive > 0 && inBattle && hasFainted;
  const canUseReviveTier = inBattle && hasFainted;
  return {
    basic: canUseRevive,
    reviveM: reviveM > 0 && canUseReviveTier,
    reviveMax: reviveMax > 0 && canUseReviveTier,
  };
}
let g = gating({ revive: 0, reviveM: 2, reviveMax: 1, inBattle: true, hasFainted: true });
check('基本薬0＋上位薬あり: 上位薬は使える', g.reviveM === true && g.reviveMax === true);
check('基本薬0: 基本薬の行は使えない', g.basic === false);
g = gating({ revive: 1, reviveM: 0, reviveMax: 0, inBattle: true, hasFainted: true });
check('基本薬あり: 基本薬は使える', g.basic === true);
check('上位薬0: 上位薬の行は出ない', g.reviveM === false && g.reviveMax === false);
g = gating({ revive: 0, reviveM: 2, reviveMax: 0, inBattle: true, hasFainted: false });
check('倒れた味方がいない: 復活薬は使えない', g.reviveM === false);
g = gating({ revive: 1, reviveM: 1, reviveMax: 1, inBattle: false, hasFainted: true });
check('戦闘中でない: 復活薬は使えない', g.basic === false && g.reviveM === false);

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
