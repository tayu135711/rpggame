/*
  隠し家具 (2026/12/14 追加) の回帰テスト
   ・ステージ13〜17の隠し報酬家具5種が source='hidden' で定義されている
   ・入手経路: 13/15/17は隠し金箱の中身固定、14はクイズ報酬、16はレア敵撃破報酬
   ・隠し金箱は★4上限のまま(星5を入れない)。一宝箱一景品(固定家具のみ)
   ・全置き合計は上限(HP70/攻撃12/MP25)で止まる
   ・モデル生成関数が models-scenery.ts にある
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const decorSrc = read('js/island-decoration.ts');
const mazeSrc = read('js/maze-generate.ts');
const hiddenSrc = read('js/hidden-rooms.ts');
const scenerySrc = read('js/models-scenery.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

const EXPECTED = [
  { key: 'yakiimostall', label: '焼きいも屋台', builder: 'buildYakiimoStallProp', effect: { hp: 3 } },
  { key: 'kakigorimachine', label: 'かき氷機', builder: 'buildKakigoriMachineProp', effect: { mp: 2 } },
  { key: 'hoshigakinoren', label: '干し柿のれん', builder: 'buildHoshigakiNorenProp', effect: { hp: 3 } },
  { key: 'ameitotrolley', label: '飴の糸のトロッコ', builder: 'buildAmeitoTrolleyProp', effect: { atk: 1 } },
  { key: 'hakkoukame', label: '発酵の甕', builder: 'buildHakkouKameProp', effect: { mp: 2 } },
];

console.log('\n[隠し家具5種の定義]');
const defsBlock = decorSrc.slice(
  decorSrc.indexOf('const DECORATION_ITEM_DEFS'),
  decorSrc.indexOf('const DECORATION_THEME_ORDER'));
const defLines = [...defsBlock.matchAll(/\{ key: '(\w+)',\s+label: '([^']+)'[^\n]*\}/g)]
  .map(m => ({ key: m[1], label: m[2], line: m[0] }));
check('家具は39種', defLines.length === 39, `got ${defLines.length}`);
for (const exp of EXPECTED) {
  const def = defLines.find(d => d.key === exp.key);
  check(`${exp.label}(${exp.key})が隠し家具として定義されている`,
    !!def && def.label === exp.label && /source: 'hidden'/.test(def.line) && /price: 0/.test(def.line),
    def ? def.line : '定義なし');
  const eff = def && /effect: \{ ([^}]+) \}/.exec(def.line);
  const effText = eff ? eff[1].trim() : '';
  const wantText = Object.entries(exp.effect).map(([k, v]) => `${k}: ${v}`).join(', ');
  check(`${exp.label}の効果は ${wantText}`, effText === wantText, `実際=${effText}`);
  check(`${exp.label}のモデル生成関数がある`,
    scenerySrc.includes(`function ${exp.builder}(`) && def.line.includes(`${exp.builder}()`));
  check(`${exp.label}の在庫初期値と歩行半径がある`,
    decorSrc.includes(`${exp.key}: 0`) && new RegExp(`${exp.key}: 0\\.\\d+`).test(decorSrc));
}

console.log('\n[入手経路]');
check('13の記憶の扉の金箱は焼きいも屋台に固定',
  mazeSrc.includes("'hidden-13-memory-door-chest': 'yakiimostall'"));
check('15の隠し金箱は干し柿のれんに固定',
  mazeSrc.includes("'hidden-15-f0-chest': 'hoshigakinoren'"));
check('17の隠し金箱は発酵の甕に固定',
  mazeSrc.includes("'hidden-17-road-chest': 'hakkoukame'"));
check('固定家具の宝箱は抽選・お宝地図の対象外(一宝箱一景品)',
  /fixedFurnitureKey \? 'furniture'/.test(mazeSrc)
  && /!fixedFurnitureKey && !fixedConsumableKey/.test(mazeSrc));
check('14のクイズ報酬はかき氷機、16のレア敵報酬は飴の糸のトロッコ',
  /14: 'kakigorimachine'/.test(hiddenSrc) && /16: 'ameitotrolley'/.test(hiddenSrc)
  && /grantHiddenRoomFurniture\(room\.stageNo\)/.test(hiddenSrc));
check('隠し家具は未所持のときだけ1回付与する',
  /getDecorationOwnedCount\(key\) > 0\) return null/.test(hiddenSrc));
check('既にクリア済みのセーブでも部屋に入れば受け取れる',
  /hasHiddenRoomFlag\(room\.id, ':quiz'\) \|\| hasHiddenRoomFlag\(room\.id, ':cleared'\)/.test(hiddenSrc));

console.log('\n[★4上限とボーナス上限]');
// isStarCappedChestId の判定式を実コードから取り出して確かめる
const capFnMatch = /return \/\^hidden-\[\\w-\]\+-chest\$\/\.test\(id\);/.test(mazeSrc);
check('隠し金箱(hidden-*-chest)は★4上限の対象', capFnMatch
  && ['hidden-13-memory-door-chest', 'hidden-15-f0-chest', 'hidden-17-road-chest']
    .every(id => /^hidden-[\w-]+-chest$/.test(id)));
check('隠し家具は宝箱抽選・店に入らない(source=hidden の除外が残っている)',
  /d\.source !== 'hidden' && d\.source !== 'infinite'/.test(decorSrc));
// 全家具の効果合計(生)と上限適用後
const totals = { hp: 0, atk: 0, mp: 0 };
for (const d of defLines) {
  const eff = /effect: \{ ([^}]+) \}/.exec(d.line);
  if (!eff) continue;
  for (const part of eff[1].split(',')) {
    const m = /(hp|atk|mp): (\d+)/.exec(part);
    if (m) totals[m[1]] += Number(m[2]);
  }
}
check('全39種の生の合計は HP+76/攻撃+11/MP+28',
  totals.hp === 76 && totals.atk === 11 && totals.mp === 28, JSON.stringify(totals));
const capped = {
  hp: Math.min(totals.hp, 70), atk: Math.min(totals.atk, 12), mp: Math.min(totals.mp, 25),
};
check('上限適用後は HP+70/攻撃+11/MP+25(上限を超えない)',
  capped.hp === 70 && capped.atk === 11 && capped.mp === 25, JSON.stringify(capped));
check('上限の定義は HP70/攻撃12/MP25 のまま',
  /DECORATION_BONUS_CAPS: DecorationBonuses = \{ hp: 70, atk: 12, mp: 25 \}/.test(decorSrc));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
