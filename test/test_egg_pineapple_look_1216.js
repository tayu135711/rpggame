/*
  2026/12/16 実機指摘「これ見た目と違う可能性」(期限切れ卵兵・パイナップル鎧武者)の回帰テスト
  - 素材GLB読み込み前の手組み姿で撮ったカード画像(ポートレート/アイコン/
    ステータスプレビュー/図鑑アイコン/会話顔アイコン)をキャッシュに固定しない。
    固定すると、島・戦闘は素材姿なのにカードだけ手組み姿(卵兵なら盾と
    ヘルメット付き)という食い違いが残る。龍だけにあった保護を
    Mint/Food素材置換キャラとロックチョコゴーレムへ横展開した。
  - Mint卵の顔(目・口・頬)が体の表面より前に浮いていない(横から見て分離しない)。
  - 期限切れ卵兵はゆでたまごぼうやと見分けが付く(期限切れスタンプ+眉)。
  実行方法: node test/test_egg_pineapple_look_1216.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const party = read('js/party.ts');
const mint = read('js/models-mint-monsters.ts');
const food = read('js/models-food-monsters.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('== 素材読み込み前の手組み姿をカード画像に固定しない ==');
check('判定 isAssetFallbackCapture がある', party.includes('function isAssetFallbackCapture(model'));
check('龍の手組み姿も対象', party.includes('ud.isDragonKing && ud.dragonFallback'));
check('ゴーレムの手組み姿も対象', party.includes('ud.isStoneGolemFallback'));
check('素材置換キャラの目印も対象', party.includes('ud.assetFallbackPending'));
check('キャッシュ経路5か所すべてで判定する',
  (party.match(/!isAssetFallbackCapture\(model\)/g) || []).length === 5,
  String((party.match(/!isAssetFallbackCapture\(model\)/g) || []).length));
check('Mint生成が手組み姿に目印を付ける(通常・進化の2経路)',
  (mint.match(/assetFallbackPending = 'mint:' \+ key/g) || []).length === 2);
check('Food生成が手組み姿に目印を付ける(通常・進化の2経路)',
  (food.match(/assetFallbackPending = 'food:' \+ key/g) || []).length === 2);

console.log('== Mint卵の顔が浮いていない ==');
// 撮影で横から見て目・口・頬が体から分離していた旧値(d*0.54/0.68/0.56)へ戻さない
check('卵の目は表面近く(d*0.38)', mint.includes('makeMintEye(0.062), cx + es * w * 0.085, h * 0.7, d * 0.38'));
check('卵の口は表面近く(d*0.54)', mint.includes('makeMintMouth(0.075, 0x8a5a1e), cx, h * 0.36, d * 0.54'));
check('卵の頬は表面近く(d*0.42)', mint.includes('makeMintCheek(0.05), cx + side * w * 0.13, h * 0.54, d * 0.42'));
check('旧い浮いた顔位置が残っていない',
  !mint.includes('h * 0.7, d * 0.54') && !mint.includes('h * 0.36, d * 0.68') && !mint.includes('h * 0.54, d * 0.56'));

console.log('== 期限切れ卵兵とゆでたまごぼうやの見分け ==');
check('卵兵だけに期限切れスタンプを付ける',
  mint.includes("if (variant !== 'new')") && mint.includes('addExpiredStamps(g,'));
check('卵兵だけに眉を付ける', mint.includes("o.userData.mintProp = 'expiredStamp'") && mint.includes("'eggGuardBrow'"));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
