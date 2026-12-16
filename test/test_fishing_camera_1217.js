/**
 * test/test_fishing_camera_1217.js — 釣りカメラ (2026/12/17 追加)
 *
 * ユーザー要望:
 *   「釣りをするときに竿投げたらカメラも竿のほうに移動してほしい」
 *   「魚が上がってきたときカメラワークを戻す」
 *
 * 島の桟橋・海上・迷路の釣りゲートで、待機・アタリ中だけ投げた先へ寄せ、
 * 決着から元の構図へ戻す。画面のゆれ設定と reduced-motion では寄り量を
 * 小さくする。待ち時間・当たり判定・抽選・報酬・セーブ形式は変えない。
 */
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const fishingSrc = read('js/island-fishing.ts');
const islandStageSrc = read('js/island-stage.ts');
const sailingSrc = read('js/sailing.ts');
const mazeSrc = read('js/maze-generate.ts');
const mainSrc = read('js/main.ts');
const cssSrc = read('css/style.css');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(label, ok, detail) {
  if (ok) {
    console.log(`  [PASS] ${label}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${label}${detail ? `\n         ${detail}` : ''}`);
    failed++;
  }
}
function near(a, b, eps = 1e-9) { return Math.abs(a - b) <= eps; }
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); }
function angleDeg(from, toA, toB) {
  const ax = toA.x - from.x, ay = toA.y - from.y, az = toA.z - from.z;
  const bx = toB.x - from.x, by = toB.y - from.y, bz = toB.z - from.z;
  const dot = ax * bx + ay * by + az * bz;
  const len = Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz);
  return Math.acos(Math.max(-1, Math.min(1, dot / len))) * 180 / Math.PI;
}
// 角度だけでは横長画面の余裕を表せないため、実際の画面内位置(NDC)でも見る
function projectNdc(pos, look, point, fovDeg, aspect) {
  const fwd = { x: look.x - pos.x, y: look.y - pos.y, z: look.z - pos.z };
  const fwdLen = Math.hypot(fwd.x, fwd.y, fwd.z);
  fwd.x /= fwdLen; fwd.y /= fwdLen; fwd.z /= fwdLen;
  // right = normalize(cross(fwd, worldUp))、up = cross(right, fwd)
  let right = { x: -fwd.z, y: 0, z: fwd.x };
  const rightLen = Math.hypot(right.x, right.y, right.z) || 1;
  right = { x: right.x / rightLen, y: 0, z: right.z / rightLen };
  const up = {
    x: right.y * fwd.z - right.z * fwd.y,
    y: right.z * fwd.x - right.x * fwd.z,
    z: right.x * fwd.y - right.y * fwd.x,
  };
  const rel = { x: point.x - pos.x, y: point.y - pos.y, z: point.z - pos.z };
  const depth = rel.x * fwd.x + rel.y * fwd.y + rel.z * fwd.z;
  const tanHalf = Math.tan(fovDeg * Math.PI / 360);
  return {
    x: (rel.x * right.x + rel.y * right.y + rel.z * right.z) / (depth * tanHalf * aspect),
    y: (rel.x * up.x + rel.y * up.y + rel.z * up.z) / (depth * tanHalf),
  };
}
function fnBody(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) return '';
  const next = src.indexOf('\nfunction ', start + 1);
  return src.slice(start, next < 0 ? src.length : next);
}

// ---- 実関数の読み込み ----
let shakeScale = 1;
let reducedMotion = false;
const windowStub = { getScreenShakeScale: () => shakeScale };
const matchMediaStub = () => ({ matches: reducedMotion });
const createTransition = loadActualFunction(
  'js/island-fishing.ts', 'createFishingCameraTransition').invoke;
const targetAmount = loadActualFunction(
  'js/island-fishing.ts', 'fishingCameraTargetAmount').invoke;
const durationMs = loadActualFunction(
  'js/island-fishing.ts', 'fishingCameraDurationMs').invoke;
const shakeFn = loadActualFunction(
  'js/island-fishing.ts', 'fishingCameraShakeScale', { window: windowStub }).invoke;
const reducedFn = loadActualFunction(
  'js/island-fishing.ts', 'fishingCameraReducedMotion', { matchMedia: matchMediaStub }).invoke;
const stepTransition = loadActualFunction(
  'js/island-fishing.ts', 'stepFishingCameraTransition', {
    fishingCameraShakeScale: shakeFn,
    fishingCameraReducedMotion: reducedFn,
    fishingCameraTargetAmount: targetAmount,
    fishingCameraDurationMs: durationMs,
  }).invoke;
const resetTransition = loadActualFunction(
  'js/island-fishing.ts', 'resetFishingCameraTransition').invoke;
const shiftFor = loadActualFunction(
  'js/island-fishing.ts', 'fishingCameraShiftFor').invoke;
const applyShift = loadActualFunction(
  'js/island-fishing.ts', 'fishingCameraApplyShift').invoke;

console.log('--- 寄り量と設定連動 ---');
check('通常設定では寄り量1', targetAmount(true, 1, false) === 1);
check('ゆれ弱いでは寄り量0.65', targetAmount(true, 0.5, false) === 0.65);
check('ゆれなしでは寄り量0.35', targetAmount(true, 0, false) === 0.35);
check('reduced-motionでは寄り量0.18', targetAmount(true, 1, true) === 0.18);
check('reduced-motion+ゆれなしでは寄り量0.12', targetAmount(true, 0, true) === 0.12);
check('決着後は設定によらず寄り量0',
  targetAmount(false, 1, false) === 0 && targetAmount(false, 0, true) === 0);
check('弱い設定ほど移動時間を長くする',
  durationMs(800, 1, false) === 800
  && durationMs(800, 0.5, false) === 1000
  && durationMs(800, 0, false) === 1050
  && durationMs(800, 1, true) === 1150);

console.log('--- 遷移のなめらかさ ---');
function runTransition(state, active, baseMs, stepSec = 0.05, maxSteps = 100) {
  const values = [state.amount];
  for (let i = 0; i < maxSteps; i++) {
    values.push(stepTransition(state, active, stepSec, baseMs));
    if (state.elapsedMs >= state.durationMs) break;
  }
  return values;
}
shakeScale = 1;
reducedMotion = false;
const normal = createTransition();
check('dt=0では寄りが進まない', stepTransition(normal, true, 0, 950) === 0);
const inValues = runTransition(normal, true, 950);
const inDeltas = inValues.slice(1).map((v, i) => v - inValues[i]);
check('投げた後の寄りは単調で、950msで寄り切る',
  inValues[inValues.length - 1] === 1
  && inDeltas.every(d => d >= 0)
  && normal.elapsedMs === 950,
  JSON.stringify(inValues));
check('寄りの開始と終了は急でない(両端の1フレーム変化が小さい)',
  inDeltas[0] < 0.012 && inDeltas[inDeltas.length - 1] < 0.012,
  `first=${inDeltas[0]} last=${inDeltas[inDeltas.length - 1]}`);
check('寄りの最大速度も跳ねない(50msで0.085未満)',
  Math.max(...inDeltas) < 0.085, `max=${Math.max(...inDeltas)}`);
const outValues = runTransition(normal, false, 950);
const outDeltas = outValues.slice(1).map((v, i) => outValues[i] - v);
check('魚が上がる決着後は単調に戻り、元の構図へ戻り切る',
  outValues[outValues.length - 1] === 0 && outDeltas.every(d => d >= 0),
  JSON.stringify(outValues));

for (const [label, shake, reduced, want] of [
  ['ゆれ弱い', 0.5, false, 0.65],
  ['ゆれなし', 0, false, 0.35],
  ['reduced-motion', 1, true, 0.18],
  ['reduced-motion+ゆれなし', 0, true, 0.12],
]) {
  shakeScale = shake;
  reducedMotion = reduced;
  const state = createTransition();
  const values = runTransition(state, true, 800);
  check(`${label}では寄り量${want}までで止まる`,
    near(values[values.length - 1], want), JSON.stringify(values));
}

// 設定を途中で変えても現在値から寄せ直し、跳ばない
shakeScale = 1;
reducedMotion = false;
const changing = createTransition();
for (let i = 0; i < 10; i++) stepTransition(changing, true, 0.05, 950);
const beforeChange = changing.amount;
reducedMotion = true;
const afterChange = stepTransition(changing, true, 0.05, 950);
check('途中でreduced-motionへ変わってもカメラ量が跳ばない',
  Math.abs(afterChange - beforeChange) < 0.02,
  `before=${beforeChange} after=${afterChange}`);
runTransition(changing, true, 950);
check('設定変更後は小さい寄り量へ収まる', near(changing.amount, 0.18));
resetTransition(changing);
check('リセットで寄りが残らない',
  changing.amount === 0 && changing.to === 0 && changing.elapsedMs === 0);

console.log('--- 構図の数値確認 ---');
// 島: 桟橋の釣り位置と着水点は実コードの定数から計算する
const dockStart = { x: -9.5, z: 8.5 };
const dockEnd = { x: -13.5, z: 12.0 };
const player = {
  x: dockStart.x + (dockEnd.x - dockStart.x) * 0.78,
  y: 0,
  z: dockStart.z + (dockEnd.z - dockStart.z) * 0.78,
};
const dockLen = Math.hypot(dockEnd.x - dockStart.x, dockEnd.z - dockStart.z);
const islandFocus = {
  x: dockEnd.x + (dockEnd.x - dockStart.x) / dockLen * 2.6,
  y: -0.035 + 0.12,
  z: dockEnd.z + (dockEnd.z - dockStart.z) / dockLen * 2.6,
};
const islandNormalPos = { x: player.x, y: player.y + 3.2, z: player.z + 7.2 };
const islandNormalLook = { x: player.x, y: player.y + 0.28, z: player.z };
const islandShift = shiftFor(islandNormalPos, islandNormalLook, islandFocus, 0.22, 0.62);
const islandFrame0 = applyShift(islandNormalPos, islandNormalLook, islandShift, 0);
const islandFrame1 = applyShift(islandNormalPos, islandNormalLook, islandShift, 1);
check('島: 寄り量0では通常構図と完全一致',
  JSON.stringify(islandFrame0.pos) === JSON.stringify(islandNormalPos)
  && JSON.stringify(islandFrame0.look) === JSON.stringify(islandNormalLook));
check('島: カメラと注視点がウキへ近づく',
  dist(islandFrame1.pos, islandFocus) < dist(islandNormalPos, islandFocus)
  && dist(islandFrame1.look, islandFocus) < dist(islandNormalLook, islandFocus));
const islandFocusNdc = projectNdc(islandFrame1.pos, islandFrame1.look, islandFocus, 45, 16 / 9);
const islandPlayerNdc = projectNdc(islandFrame1.pos, islandFrame1.look, { ...player, y: 0.55 }, 45, 16 / 9);
check('島: ウキが視線中心へ寄り、主人公も視野内に残る',
  angleDeg(islandFrame1.pos, islandFrame1.look, islandFocus)
    < angleDeg(islandNormalPos, islandNormalLook, islandFocus)
  && Math.abs(islandFocusNdc.x) < 0.55 && Math.abs(islandFocusNdc.y) < 0.55
  && Math.abs(islandPlayerNdc.x) < 0.7 && Math.abs(islandPlayerNdc.y) < 0.7,
  `focusNdc=${JSON.stringify(islandFocusNdc)} playerNdc=${JSON.stringify(islandPlayerNdc)}`);

// 海上: 船首4.2先のウキ、通常航行カメラ(距離6・高さ3・先読み4.5)
const seaFocus = { x: 0, y: 0.18, z: 4.2 };
const seaNormalPos = { x: 0, y: 3.0, z: -6.0 };
const seaNormalLook = { x: 0, y: 2.05, z: 4.5 };
const seaShift = shiftFor(seaNormalPos, seaNormalLook, seaFocus, 0.18, 0.65);
const seaFrame1 = applyShift(seaNormalPos, seaNormalLook, seaShift, 1);
check('海上: カメラと注視点がウキへ近づく',
  dist(seaFrame1.pos, seaFocus) < dist(seaNormalPos, seaFocus)
  && dist(seaFrame1.look, seaFocus) < dist(seaNormalLook, seaFocus));
check('海上: ウキが視線中心へ寄り、船も視野内に残る',
  angleDeg(seaFrame1.pos, seaFrame1.look, seaFocus)
    < angleDeg(seaNormalPos, seaNormalLook, seaFocus)
  && angleDeg(seaFrame1.pos, seaFrame1.look, { x: 0, y: 1.2, z: 0 }) < 20);

// 迷路: ステージ6相当の見下ろしから、近くの釣り目印へ寄せる
const mazeFocus = { x: 1, y: 1.4, z: -1 };
const mazeNormalPos = { x: 0, y: 8.2, z: 6.4 };
const mazeNormalLook = { x: 0, y: 0.6, z: 0 };
const mazeShift = shiftFor(mazeNormalPos, mazeNormalLook, mazeFocus, 0.12, 0.5);
const mazeFrame1 = applyShift(mazeNormalPos, mazeNormalLook, mazeShift, 1);
check('迷路: カメラと注視点が目印へ近づき、主人公も視野内に残る',
  dist(mazeFrame1.pos, mazeFocus) < dist(mazeNormalPos, mazeFocus)
  && dist(mazeFrame1.look, mazeFocus) < dist(mazeNormalLook, mazeFocus)
  && angleDeg(mazeFrame1.pos, mazeFrame1.look, { x: 0, y: 0.6, z: 0 }) < 20);

console.log('--- 配線 ---');
check('島: 投げ開始で寄り先を決める',
  /function beginFishingCast\(\): void \{\s*\n\s*beginIslandFishingCameraFocus\(\);/.test(fishingSrc));
check('島: 待機・アタリ中だけ寄せ、決着後は戻す',
  /fishingState === 'waiting' \|\| fishingState === 'bite'/.test(fnBody(fishingSrc, 'getIslandFishingCameraFrame')));
check('島: 通常カメラへ寄りを重ねる',
  islandStageSrc.includes('getIslandFishingCameraFrame(targetPos, lookPos, camDt, fishingCameraHeld)'));
check('島: メニュー中は寄りを止め、アタリと結果表示中は進める',
  islandStageSrc.includes("fishingState === 'bite'")
  && islandStageSrc.includes('fishCatchPresentationOpen')
  && islandStageSrc.includes('followIslandCamera(false, !('));
check('島: 開いた瞬間と閉じる時に寄りを残さない',
  (islandStageSrc.match(/resetIslandFishingCameraFocus/g) || []).length >= 2);
check('島: snapでも釣り待機中は寄りを消さない',
  fnBody(fishingSrc, 'resetIslandFishingCameraFocus').includes('beginIslandFishingCameraFocus()')
  && islandStageSrc.includes('snapFishingFrame'));
check('島: メニューから出航しても釣りと寄りを持ち越さない',
  fnBody(sailingSrc, 'startSailing').includes('cancelFishing()')
  && fnBody(sailingSrc, 'startSailing').includes('resetIslandFishingCameraFocus'));
check('海上: 投げ先が決まった時点で寄り先を決める',
  /seaFishTarget = \{[\s\S]*?\};\s*\n\s*sailBeginSeaFishingCameraFocus\(boat\);/.test(sailingSrc));
check('海上: 待機・アタリ中だけ寄せ、停止中は進めない',
  sailingSrc.includes("seaFishState === 'waiting' || seaFishState === 'bite'")
  && sailingSrc.includes('blocked ? 0 : dt'));
check('海上: 中断・場面遷移で寄りを残さない',
  fnBody(sailingSrc, 'sailCancelSeaFishing').includes('sailResetSeaFishingCameraFocus()'));
check('迷路: 待機・アタリ中だけ目印を有効にする',
  fnBody(mazeSrc, 'getMazeFishingCameraFocus').includes(
    "mazeFishingState === 'waiting' || mazeFishingState === 'bite'"));
check('迷路: フィールドカメラへ寄りを重ね、クランプを通す',
  (() => {
    const body = fnBody(mainSrc, 'updateCamera');
    return body.includes('getMazeFishingCameraFocus')
      && body.indexOf('mazeFishingCameraAmount') >= 0
      && body.indexOf('mazeFishingCameraAmount') < body.indexOf('clampMazeCameraTarget(');
  })());
check('迷路: 場面切替で寄りを残さない',
  fnBody(mazeSrc, 'clearStageObjects').includes('resetMazeFishingCameraFocus'));

console.log('--- 魚情報と数値の不変 ---');
const cutinBody = fnBody(fishingSrc, 'showFishCatchCutin');
check('結果表示は「つづける」まで残り、自動で消えない',
  cutinBody.includes("closeBtn.addEventListener('click', doClose)")
  && !/setTimeout\([^)]*doClose/.test(cutinBody));
check('結果表示の箱は素の姿勢でも透明にならない',
  /#fish-catch-box \{[\s\S]*?transform: none;\s*\n\s*opacity: 1;/.test(cssSrc)
  && cssSrc.includes(':not(#fish-catch-box)'));
check('島: 魚が上がる決着でidleへ戻してからジャンプ演出を始める',
  fnBody(fishingSrc, 'landFish').indexOf("fishingState = 'idle'")
    < fnBody(fishingSrc, 'landFish').indexOf('beginFishJump(caught, showResult)'));
check('海上: 魚が上がる決着でidleへ戻してからジャンプ演出を始める',
  fnBody(sailingSrc, 'sailLandSeaFish').indexOf("seaFishState = 'idle'")
    < fnBody(sailingSrc, 'sailLandSeaFish').indexOf('seaFishAnim = {'));
check('迷路: 決着でidleへ戻してから結果表示を出す',
  fnBody(mazeSrc, 'landMazeFish').indexOf("mazeFishingState = 'idle'")
    < fnBody(mazeSrc, 'landMazeFish').indexOf('showFishCatchCutin'));
check('島の投げ・ジャンプ・ピチピチ・失敗時間は不変',
  fishingSrc.includes('const FISH_CAST_MS = 600;')
  && fishingSrc.includes('const FISH_JUMP_MS = 850;')
  && fishingSrc.includes('const FISH_FLOP_MS = 700;')
  && fishingSrc.includes('const FISH_FAIL_MS = 380;'));
check('海上の投げ先4.2・ジャンプ850ms・クールダウン900msは不変',
  sailingSrc.includes('Math.sin(sailHeading) * 4.2')
  && sailingSrc.includes('const SEA_FISH_JUMP_MS = 850;')
  && sailingSrc.includes('seaFishCooldownUntil = performance.now() + 900;'));
check('迷路のキャスト550ms・クールダウン900msは不変',
  mazeSrc.includes('mazeFishingCastUntil = performance.now() + 550;')
  && mazeSrc.includes('mazeFishingCooldownUntil = performance.now() + 900;'));
check('竿1段階目の待ち・リング数値は不変',
  fishingSrc.includes('waitMin: 1200, waitMax: 3000, ringSpinMs: 1300, hitDurationMs: 1700, zoneSizeDeg: 70'));
check('新規テストが npm test のチェーンに入っている',
  pkg.scripts.test.includes('node test/test_fishing_camera_1217.js'));

console.log(`\n=== 結果: ${passed} passed, ${failed} failed ===`);
process.exit(failed > 0 ? 1 : 0);
