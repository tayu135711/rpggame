/**
 * test/test_visual_creepy_fix_1220.js — 見た目修正で気持ち悪くなったものの小修正 2026/12/20
 * PR #658/#659/#660 の記号パーツ過多・単色化・顔消えを戻したことを固定する。
 * 数値・判定・報酬・解放条件・セーブ形式には触らない。
 * 実行方法: node test/test_visual_creepy_fix_1220.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); }
}
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

console.log('== 気持ち悪くなった見た目の修正 ==');
const small = read('js/models-name-fix.ts');
const big = read('js/models-name-fix-big.ts');

// 1. 進化形の共通記号セットが消えている
['generalCrest', 'generalPlume', 'awakeRay', 'awakeBand', 'eliteChevron',
 'eliteStar', 'elitePlume', 'taiyakiHachimaki', 'taiyakiStar', 'anpanHalo',
 'midnightMoon', 'midnightStar', 'goldSparkle', 'grapeWand', 'kakigoriSpoon',
 'hoshigakiWrinkle', 'surumenStripe', 'chickenBone'].forEach((kind) => {
  check(`小修正レイヤーに ${kind} がない`, !small.includes(`'${kind}'`));
});
['yokanCutFace', 'waveCrest', 'waveBase', 'awakeSun', 'bandageCross',
 'epauletteFringe'].forEach((kind) => {
  check(`大きな作り直しに ${kind} がない`, !big.includes(`'${kind}'`));
});
check('おにぎりロードの巨大白三角がない', !big.includes("'onigiriTriangle'"));
check('ジンジャーブレッドの二重飾り(big)がない', !big.includes("'icingDots'"));
check('浮く骨(addChickenBone)がない', !read('js/models-food-monsters.ts').includes('addChickenBone'));

// 2. 色の強さが抑えられている
check('黄金の色寄せが弱い(lerp 0.16)', small.includes('lerpAmt: 0.16'));
check('深海が明るい側へ寄せ直されている', small.includes('[0.72, 0.88, 1.18]'));
check('真紅の色寄せが弱い', small.includes('lerpTo: 0xc21030, lerpAmt: 0.2'));
check('真夜中が顔の見える明るさ', small.includes('[0.8, 0.82, 1.02]'));
// ダークモンブランのピンクの目を守るガードが残っている
check('ピンクの目の保護ガードが残る', small.includes('ダークモンブランのピンクの目'));

// 3. 顔・記号の最小化
check('はなみ団子は緑・白・ピンク', read('js/models-stage2-3.ts').includes('[0x7fb069, 0xfff6e8, 0xf28bb4]'));
check('ソフトクリームの目は黒', read('js/models-stage14-16.ts').includes('eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a2a2a })'));
check('フォールバックの鼻色楕円が小さなおなか模様', read('js/models-event-wreck.ts').includes('SphereGeometry(0.14, 12, 10)'));
check('先代の修行者は黒装束', read('js/models-villagers.ts').includes("robe: 0x33303a"));
check('炭焼き職人に顔の汚れ斑がない', !read('js/models-villagers.ts').includes('soot: true'));
check('村人の首の輪がない', !read('js/models-villagers.ts').includes('TorusGeometry(d.top + 0.02'));

// 4. 二重付け解消(将軍の記号は片側だけ)
check('羊羹将軍の小修正側に将軍記号なし', !/9: \(g, b, ev\) => \{ nameFixGeneral/.test(small));
check('マスクメロン将軍の小修正側に将軍記号なし', !/13: \(g, b, ev\) => nameFixGeneral/.test(small));
check('高野豆腐将軍の小修正側に将軍記号なし', !/48: \(g, b\) => nameFixGeneral/.test(small));

// 5. クラーケン王冠は頭頂中央へ寄せる(箱中心だと頭の左側に浮く)。
//    手組み代替姿(実測寸法なし)は頭が箱中心のため寄せない。
check('クラーケン王冠はGLB姿だけ頭頂中央へ寄せる',
  small.includes("const crownXOff = (g.userData && g.userData.measuredSize) ? b.w * 0.14 : 0;")
    && small.includes("nameFixCrown(g, b, 'krakenCrown', ev ? 0x9fd8f2 : 0xf7c948, 0.85, -b.h * 0.15, crownXOff)"));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
