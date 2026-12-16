// test_motion_loop22_island_1216.js — モーション点検ループ22 島系統(2026/12/16)の回帰固定
// 1. 食事演出: 途中で次の食事が始まってもCSS一回限り演出(フェードイン・カード上昇・
//    光輪)が頭から再生される(showを一度外してリフロー)。演出長3200msは不変。
// 2. 釣り失敗リール: ウキが竿先で等倍のまま二値消失せず、最後の20%(76ms)で
//    縮んでから消える。軌跡・380ms・判定は不変。
// 3. 冷蔵庫(ボックス): リサイズ再構築で仲間の向きが初期向きへ跳ばず、
//    再構築前の向きを引き継ぐ。歩行位相・速度は不変。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const stomach = read('js/stomach.ts');
const fishing = read('js/island-fishing.ts');
const dex = read('js/island-dex.ts');
const css = read('css/style.css');

// 0. 数値モデル: 失敗リール縮小包絡は t=0.8 で等倍、t=1 で0、単調減少
{
  const factor = (t) => {
    const r = Math.max(0, Math.min(1, (t - 0.8) / 0.2));
    return 1 - r * r * (3 - 2 * r);
  };
  check('0 縮小開始(t=0.8)は等倍', factor(0.8) === 1);
  check('0 終端(t=1)は0', factor(1) === 0);
  check('0 中間(t=0.9)は半分', Math.abs(factor(0.9) - 0.5) < 1e-9);
  check('0 縮小区間は76ms', Math.abs(380 * 0.2 - 76) < 1e-9);
}

// 1. 食事演出の再始動
{
  const seg = stomach.slice(stomach.indexOf('function playFighterEatAnimation'));
  const body = seg.slice(0, seg.indexOf('window.playFighterEatAnimation'));
  const clearAt = body.indexOf("overlay.className = '';");
  const reflowAt = body.indexOf('void overlay.offsetWidth;');
  // 2026/12/16 追随(期限モーション): 期限クラス付きの show 付け直しになった。
  const showAt = body.indexOf("overlay.className = expiry ? `show expiry-${expiry}` : 'show';");
  check('1 show外し→reflow→show付け直しの順',
    clearAt >= 0 && reflowAt > clearAt && showAt > reflowAt);
  check('1 文面切替時刻・演出長不変',
    body.includes('}, 1000));') && body.includes('}, 1900));')
    && body.includes('}, 2750));') && body.includes('}, 3200));'));
  check('1 割り込み時は旧タイマー取消とonFinish即時実行を維持',
    body.includes('fighterEatAnimationTimers.forEach(t => t.cancel());')
    && body.includes('flushFighterEatOnFinish();'));
}
check('1 CSS一回限り演出は.show配下(再始動の対象)',
  css.includes('#meal-eat-animation.show { display: flex; animation: meal-eat-fade-in .18s ease-out both; }')
  && css.includes('#meal-eat-animation.show #meal-eat-card { animation: meal-card-rise .42s'));

// 2. 釣り失敗リールのウキ縮小包絡
check('2 縮小係数の初期値は等倍', fishing.includes('let bobberScaleFactor = 1;'));
check('2 最後の20%でsmoothstep縮小',
  fishing.includes('const failShrinkRaw = Math.max(0, Math.min(1, (t - 0.8) / 0.2));')
  && fishing.includes('bobberScaleFactor = 1 - failShrinkRaw * failShrinkRaw * (3 - 2 * failShrinkRaw);'));
check('2 ウキ scale は竿包絡×縮小係数',
  fishing.includes('fishingBobber.scale.setScalar(Math.max(0.001, rodEnvE * bobberScaleFactor));'));
check('2 失敗リール長380ms・軌跡不変',
  fishing.includes('const FISH_FAIL_MS = 380;')
  && fishing.includes('bx = reel.from.x + (tx - reel.from.x) * e;'));

// 3. 冷蔵庫再構築で向きを引き継ぐ
check('3 再構築前に向きを控える',
  dex.includes('const prevRotationY = new Map<any, number>(boxFridgeActors.map(a => [a.fighter, a.model.rotation.y]));'));
check('3 控えは破棄より前',
  dex.indexOf('prevRotationY') < dex.indexOf('disposeBoxFridgeScene();', dex.indexOf('function initBoxFridgeScene')));
check('3 初回は従来の初期向き、再構築は引き継ぎ',
  dex.includes('model.rotation.y = prevRotationY.get(fighter) ?? (index % 2 ? Math.PI * 0.12 : -Math.PI * 0.12);'));
check('3 選択リング不透明度の引き継ぎも維持',
  dex.includes('prevRingOpacity.get(fighter)'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
