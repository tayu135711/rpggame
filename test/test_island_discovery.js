/*
  島の採集ポイント(js/island-discovery.ts)の回帰テスト (2026/10/16 追加)
  実ブラウザ確認で見つかった不具合の再発防止:
   ・依頼の対象(questOnly)が、序盤島(半径8.5)の外にあって受注直後は届かなかった
   ・4時台だけ朝でも夜でもない「昼」扱いになっていた
   ・ポイントが建物のすぐそば(自動ダイアログの範囲)に置かれていた
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const src = read('js/island-discovery.ts');
const config = read('js/config.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const num = (re, text) => { const m = text.match(re); if (!m) throw new Error('not found: ' + re); return parseFloat(m[1]); };

// ISLAND_DISCOVERIES の各行を読む
const block = src.split('const ISLAND_DISCOVERIES')[1].split('];')[0];
const defs = [...block.matchAll(/\{\s*id:\s*'(\w+)'[^}]*?pos:\s*\{\s*x:\s*(-?[\d.]+),\s*z:\s*(-?[\d.]+)\s*\}[^}]*\}/g)]
  .map(m => ({ id: m[1], x: parseFloat(m[2]), z: parseFloat(m[3]), questOnly: /questOnly:\s*true/.test(m[0]), time: (m[0].match(/time:\s*'(\w+)'/) || [])[1] }));
const radiusA = num(/const ISLAND_RADIUS_PHASE_A\s*=\s*([\d.]+)/, config);
const radiusC = num(/const ISLAND_RADIUS_PHASE_C\s*=\s*([\d.]+)/, config);
const margin = num(/const ISLAND_DISCOVERY_EDGE_MARGIN\s*=\s*([\d.]+)/, src);
const dist = (d) => Math.hypot(d.x, d.z);

console.log('\n[island-discovery] 採集ポイントの配置');
check('3つのポイントを読み取れる(朝の拾い物は撤去済み)', defs.length === 3, `読み取れた数: ${defs.length}`);
check('依頼の対象(questOnly)は、受注できる序盤島(半径8.5)の内側にある',
  defs.filter(d => d.questOnly).length === 1 && defs.filter(d => d.questOnly).every(d => dist(d) <= radiusA - margin),
  defs.filter(d => d.questOnly).map(d => `${d.id}: 距離${dist(d).toFixed(2)} > ${(radiusA - margin).toFixed(2)}`).join(', '));
check('時間帯に関係なく取れるポイントが、序盤島の内側にある',
  defs.some(d => !d.time && !d.questOnly && dist(d) <= radiusA - margin));
check('全ポイントが、最終の島の広さ(半径13.4)の内側にある', defs.every(d => dist(d) <= radiusC - margin));
check('ポイント同士は2.5以上離れている', defs.every((a, i) => defs.every((b, j) => i >= j || Math.hypot(a.x - b.x, a.z - b.z) >= 2.5)));

// 店の建物の中心から、自動ダイアログの範囲(2.2)より十分離れている
const shops = [
  [num(/ITEM_SHOP_POS\s*=\s*\{\s*x:\s*(-?[\d.]+)/, read('js/island-shop.ts')), num(/ITEM_SHOP_POS\s*=\s*\{[^}]*z:\s*(-?[\d.]+)/, read('js/island-shop.ts'))],
  [num(/DIAMOND_SHOP_POS\s*=\s*\{\s*x:\s*(-?[\d.]+)/, read('js/island-shop.ts')), num(/DIAMOND_SHOP_POS\s*=\s*\{[^}]*z:\s*(-?[\d.]+)/, read('js/island-shop.ts'))],
  [num(/FUSION_SHOP_POS\s*=\s*\{\s*x:\s*(-?[\d.]+)/, read('js/island-fusion.ts')), num(/FUSION_SHOP_POS\s*=\s*\{[^}]*z:\s*(-?[\d.]+)/, read('js/island-fusion.ts'))],
  [num(/PORT_POS\s*=\s*\{\s*x:\s*(-?[\d.]+)/, read('js/island-scene.ts')), num(/PORT_POS\s*=\s*\{[^}]*z:\s*(-?[\d.]+)/, read('js/island-scene.ts'))],
];
check('どうぐや・ダイヤショップ・合成屋・港の自動ダイアログ範囲(2.2)に、余裕を持って入らない',
  defs.every(d => shops.every(([sx, sz]) => Math.hypot(d.x - sx, d.z - sz) >= 3.2)));

console.log('\n[island-discovery] 時間帯の判定');
// 2026/12/03 変更(dk): 端末の時刻ではなく Asia/Tokyo(getGameJstHour)を使う。
// JSTの時を返すスタブを window に置いて、全24時間を JST 経由で判定する。
const fnSrc = src.match(/function islandDiscoveryTimeSlot\(\)[\s\S]*?\n\}/)[0];
const js = transformSync('slot.ts', fnSrc).code;
const slots = [];
for (let h = 0; h < 24; h++) {
  const ctx = { window: { getGameJstHour: () => h }, Date: class { getHours() { return 12; } } };
  vm.createContext(ctx);
  vm.runInContext(js, ctx);
  slots.push(vm.runInContext('islandDiscoveryTimeSlot()', ctx));
}
check('0〜23時のどの時刻も 昼/夜 のいずれかになる(朝の拾い物は撤去済み)', slots.every(s => ['day', 'evening'].includes(s)));
check('5〜9時は昼(朝の時間帯は無い)', slots.slice(5, 10).every(s => s === 'day'));
check('10〜17時は昼', slots.slice(10, 18).every(s => s === 'day'));
check('18〜23時と0〜4時は夜', [...slots.slice(18), ...slots.slice(0, 5)].every(s => s === 'evening'), JSON.stringify(slots));
check('時間帯は Asia/Tokyo を使う(getGameJstHour 経由)', src.includes('getGameJstHour'));
// JSTが無ければ端末の時刻にフォールバックする
{
  const ctx = { window: {}, Date: class { getHours() { return 8; } } };
  vm.createContext(ctx);
  vm.runInContext(js, ctx);
  check('JSTが無ければ端末の時刻を使う(8時→昼)', vm.runInContext('islandDiscoveryTimeSlot()', ctx) === 'day');
}

console.log('\n=====================================');
console.log(`Total: ${passed + failed}, Passed: ${passed}, Failed: ${failed}`);
console.log('=====================================');
process.exit(failed ? 1 : 0);
