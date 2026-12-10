/**
 * test/test_present_item_keys.js — プレゼントの付与・表示リストが consumables 全キーと対応するか (2026/12/10)
 * 検証:
 *  - consumables の全キー(save.ts の初期値)が ONLINE_PRESENT_ITEM_KEYS に含まれる
 *  - ONLINE_PRESENT_ITEM_NAMES にも全キーの表示名がある(表示と付与の対応)
 *  - とくせいえさ・けいけんブースト・ゴールド・もういっかい！ゴールドが中身表示に出る
 *  - 知らないIDは表示に出ない(従来どおり)
 * 実行方法: node test/test_present_item_keys.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// consumables の全キー(save.ts の初期値オブジェクトから抽出)
const saveSrc = read('js/save.ts');
const consMatch = saveSrc.match(/consumables = \{([^}]+)\}/);
const consumableKeys = consMatch ? [...consMatch[1].matchAll(/(\w+):/g)].map((m) => m[1]) : [];
check('consumables のキーが抽出できる', consumableKeys.length >= 14, consumableKeys.join(','));

// 付与リストと表示名表(online-hub.ts から抽出)
const hubSrc = read('js/online-hub.ts');
const keysMatch = hubSrc.match(/ONLINE_PRESENT_ITEM_KEYS = \[([^\]]+)\]/);
const presentKeys = keysMatch ? [...keysMatch[1].matchAll(/'(\w+)'/g)].map((m) => m[1]) : [];
const namesMatch = hubSrc.match(/ONLINE_PRESENT_ITEM_NAMES[^=]*=\s*\{([\s\S]*?)\n\};/);
const nameKeys = namesMatch ? [...namesMatch[1].matchAll(/(\w+):/g)].map((m) => m[1]) : [];

for (const k of consumableKeys) {
  check(`付与リストに ${k} がある`, presentKeys.includes(k));
  check(`表示名表に ${k} がある`, nameKeys.includes(k));
}
check('付与リストに consumables 外のキーが無い', presentKeys.every((k) => consumableKeys.includes(k)), presentKeys.filter((k) => !consumableKeys.includes(k)).join(','));
check('表示名表と付与リストが一致する', nameKeys.length === presentKeys.length && nameKeys.every((k) => presentKeys.includes(k)));

// 中身表示の実関数で確認(名前表と関数だけを抜き出す)
const namesStart = hubSrc.indexOf('const ONLINE_PRESENT_ITEM_NAMES');
const namesEnd = hubSrc.indexOf('\n};', namesStart) + 3;
const fnStart = hubSrc.indexOf('function onlinePresentContentsParts');
// 波括弧の対応で関数末尾を取る(内側の閉じ括弧も行頭にあるため)
let fnEnd = fnStart;
{
  let depth = 0;
  for (let i = hubSrc.indexOf('{', fnStart); i < hubSrc.length; i++) {
    if (hubSrc[i] === '{') depth++;
    else if (hubSrc[i] === '}') { depth--; if (depth === 0) { fnEnd = i + 1; break; } }
  }
}
const slice = hubSrc.slice(namesStart, namesEnd) + '\n' + hubSrc.slice(fnStart, fnEnd);
// 型注釈だけ落として素のJSとして実行する(この2塊は型以外のTS構文を含まない)
const js = slice
  .replace(/: Record<string, string>/g, '')
  .replace(/\(contents: any\): string\[\]/g, '(contents)')
  .replace(/: string\[\]/g, '');
const parts = new Function(js + '\nreturn onlinePresentContentsParts;')();

const shown = parts({ coins: 100, items: [
  { id: 'premiumBait', qty: 5 },
  { id: 'expBoostGoldBattles', qty: 1 },
  { id: 'catchInsuranceGold', qty: 2 },
  { id: 'unknownItem', qty: 3 },
] });
check('とくせいえさが中身表示に出る', shown.includes('とくせいえさ×5'), shown.join(' / '));
check('けいけんブースト・ゴールドが中身表示に出る', shown.includes('けいけんブースト・ゴールド'), shown.join(' / '));
check('もういっかい！ゴールドが中身表示に出る', shown.includes('もういっかい！ゴールド×2'), shown.join(' / '));
check('知らないIDは表示に出ない', shown.length === 4, shown.join(' / '));

console.log(`\n結果: ${failed === 0 ? '全件合格' : failed + '件 不合格'}`);
process.exit(failed === 0 ? 0 : 1);
