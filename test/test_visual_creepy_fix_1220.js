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
check('黄金の色寄せが弱い(lerp 0.08)', small.includes('lerpAmt: 0.08'));
check('深海が明るい側へ寄せ直されている', small.includes('[0.8, 0.92, 1.12]'));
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

// 5. クラーケン王冠は外す(骨非追従では頭頂中央に密着して読めず、
//    左寄り・浮き・埋没した。読めない記号は残さない)。装備名は別物。
check('クラーケンに王冠記号を付けない', !small.includes("'krakenCrown'"));

// 6. 抹茶ロールだけ実機フィードバックで以前の姿へ戻す(2026/12/21)。
//    PR #698 で細く淡くした渦リングと特濃の色寄せを、太い渦・濃い緑へ戻した。
//    他のキャラの見た目修正は戻さない。
check('抹茶ロールの渦が以前の太さ(0.038)', small.includes("'matchaSwirl', Math.min(b.w, b.h) * (fr as number), 0.038"));
check('抹茶ロールの渦が以前の大きさ・濃さ', small.includes('[0.36, ev ? 0x1e4a22 : 0x2f5a28]'));
check('特濃抹茶ロールが以前の濃い緑', small.includes('[0.5, 0.78, 0.5], { lerpTo: 0x1e4a22, lerpAmt: 0.35 }'));

// 7. 全キャラ点検(2026/12/21): 本体にある記号の二重付けを外した
['donutRingFront','tartBerry','grapeWing','bigClaw','ebiTail','gyozaPleat',
 'melonpanLattice','pretzelSalt','kakigoriIce','chefHat','navigatorCap',
 'expiryMark','umeboshiWrinkle','chocoGroove','cottonFluff','rainbowFluff',
 'anninGrain','xiaolongbaoPleat','squidCheek','awakeEye','generalEpaulette',
 'generalMedal','deepBubble','deepGlow'].forEach((kind) => {
  check(`小修正レイヤーに二重記号 ${kind} がない`, !small.includes(`'${kind}'`));
});
['epaulette','medal','medalRibbon','sausageLink','croissantSwirl',
 'baguetteSlash','bigMouth','sleepyEye','yawnMouth','zzz','tofuFace',
 'dragonHorn','freezerDoor','mochiLower','mochiUpper'].forEach((kind) => {
  check(`大きな作り直しに二重記号 ${kind} がない`, !big.includes(`'${kind}'`));
});
check('マスクメロン将軍に後付け将軍記号なし', big.includes('マスクメロン将軍') && !/case 13:[^]*?generalGear/.test(big.split('case 15')[0].split('case 13')[1] || ''));
check('決意顔は全廃されている', !read('js/models-common.ts').includes('DETERMINED_FACE') && !read('js/models-common.ts').includes('addDeterminedFaceParts'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
