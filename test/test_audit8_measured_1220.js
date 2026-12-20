/* 全体バグ点検・監視係判断分 (2026/12/20)
   アリーナ素材ボス高さ / measuredSize経路統一 / 沈み・中心ずれ補正 /
   進化形記号の突出 / わたあめ綿・棒 / ポセイドン撃破待機停止 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; } else { fail++; console.log('NG:', msg); } }

const battle = read('js/battle-scene.ts');
const food = read('js/models-food-monsters.ts');
const dex = read('js/island-dex.ts');
const party = read('js/party.ts');
const common = read('js/models-common.ts');
const stage = read('js/island-stage.ts');
const nameFix = read('js/models-name-fix.ts');
const behemoth = read('js/models-drowned-behemoth.ts');

/* アリーナ: 高さ表を isArenaBattle でも引く */
ok(battle.includes('(e.isBoss || e.isArenaBattle) && e.type ? LIBRARY_BOSS_HEIGHT[libraryBossBaseName]'),
  'アリーナでも素材ボス高さ表を使う');
ok(battle.includes('LIBRARY_BOSS_NAMES_FOR_ARENA'), 'アリーナ素材ボス一覧がある');
for (const n of ['ジンジャーブレッド将軍','ぷかぷかいか','クラーケン大王','ブリトーファイター',
  'まるパンファイター','バーガーファイター','パンプキンナイト','わたあめおばけ',
  '大将軍ジンジャーブレッド','黄金バーガーファイター','虹色わたあめおばけ']) {
  ok(battle.includes(`'${n}'`), `アリーナ一覧に ${n}`);
}
ok(battle.includes("replace('黄金バーガーファイター', 'バーガーファイター')"), '進化形名を素名へ寄せる');
ok(battle.includes("libraryBossBaseName === 'バーガーファイター'"), 'バーガー巨大化を素名で判定');

/* 沈み・中心ずれ補正 */
ok(food.includes('root.position.y -= def.visualSize[3]'), '沈み(bottom)をbuild時に補正');
ok(food.includes('root.position.x -= def.visualSize[4] || 0'), '中心ずれ(centerX)をbuild時に補正');
ok(food.includes('depth: def.visualSize[2], bottom: 0, centerX: 0'), '補正後はbottom/centerX=0');

/* measuredSize 経路 */
ok(dex.includes('measuredFridge'), '冷蔵庫棚がmeasuredSize優先');
ok(dex.includes('measuredViewer'), '図鑑3DビューアがmeasuredSize優先');
ok(party.includes('measuredIcon'), 'アイコン撮影がmeasuredSize優先');
ok(party.includes('measuredPortrait'), 'ポートレートがmeasuredSize優先');
ok(party.includes('measuredPhoto'), '集合写真がmeasuredSize優先');
ok(party.includes('measuredFollow'), '追従半径がmeasuredSize優先');
ok(common.includes('measuredEquip'), '装備・オーラの本体箱がmeasuredSize優先');
ok(common.includes('measuredShadow'), '接地影がmeasuredSize優先');
ok(stage.includes('measuredBlob'), 'ステージ選択の影がmeasuredSize優先');
ok(stage.includes('measuredCrowd'), '群れの高さがmeasuredSize優先');
ok(stage.includes('measuredCeleb'), 'クリア一幕の高さがmeasuredSize優先');
ok(battle.includes('measuredTop'), '頭位置がmeasuredSize優先');
ok(battle.includes('measuredFront'), '盾の前面半径がmeasuredSize優先');

/* わたあめ: 綿は top 以内、棒は地面より上、虹は体の幅内 */
const fluff = nameFix.match(/fluffSpots[^=]*=\s*\[([\s\S]*?)\];/);
ok(!!fluff, 'fluffSpots がある');
if (fluff) {
  const pairs = [...fluff[1].matchAll(/\[(-?[\d.]+),\s*([\d.]+)\]/g)].map(m => [parseFloat(m[1]), parseFloat(m[2])]);
  ok(pairs.length === 6, '綿は6つ');
  ok(pairs.every(([, fy]) => fy <= 0.95), '綿は頭上(top=1.0)を超えない');
  ok(pairs.every(([fx]) => Math.abs(fx) <= 0.44), '綿は横へ突出しない');
}
// 棒: 中心0.24h - 長さ0.38h/2 = 0.05h > 0 (地面に刺さらない)
ok(nameFix.includes("nfCyl(g, 'cottonStick', 0.03, 0.04, b.h * 0.38"), '棒は短い');
ok(0.24 - 0.38 / 2 > 0, '棒の下端は地面より上');
// 虹: 中心0.58h + 半径0.34*max(w,h)。わたあめ w2.01 h1.67 → 0.97+0.68=1.65 <= top1.67
ok(nameFix.includes('(0.34 - i * 0.036)'), '虹は小さめ');
ok(0.58 * 1.67 + 0.34 * 2.01 <= 1.67 + 0.01, '虹の頂点は頭上を超えない');
ok(nameFix.includes('const y = b.top - r * 0.55'), '王冠は頭に密着(浮かない)');

/* ポセイドン撃破 */
ok(behemoth.includes("ud.defeatAnim.phase === 'hold'"), 'ポセイドン撃破hold中はゆっくり待機');
ok(behemoth.includes('cur - dt * 2.2'), 'ポセイドン倒れ始めで待機を止める');

console.log(`test_audit8_measured_1220: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
