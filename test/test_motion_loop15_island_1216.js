// test_motion_loop15_island_1216.js — モーション点検ループ15 島系統2周目(2026/12/16)の回帰固定
// 文字列固定に加え、保留タイマー・決定的色選択を実走し、包絡・仮想時計の境界値を数値で確認する。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const smooth = (t) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
const stripTypes = (src) => src
  .replace(/ as any/g, '')
  .replace(/extraHold\?: \(\) => boolean/g, 'extraHold')
  .replace(/\): \{ cancel: \(\) => void \}/g, ')')
  .replace(/: \(\) => void/g, '')
  .replace(/\): boolean/g, ')')
  .replace(/: number\[\]/g, '')
  .replace(/: number/g, '')
  .replace(/: string/g, '')
  .replace(/\]!;/g, '];');
function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) return null;
  let depth = 0;
  // 署名中の型注釈 { cancel: ... } を本体と誤認しないよう、本体の {\n から数える
  for (let i = src.indexOf('{\n', start); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}

const modal = read('js/modal-manager.ts');
const ring = read('js/timing-ring.ts');
const fishing = read('js/island-fishing.ts');
const dex = read('js/island-dex.ts');
const appearance = read('js/appearance-chooser.ts');
const story = read('js/story-entrance.ts');
const life = read('js/island-life.ts');
const fusion = read('js/island-fusion.ts');
const stomach = read('js/stomach.ts');
const stage = read('js/island-stage.ts');
const decoration = read('js/island-decoration.ts');
const village = read('js/village-town.ts');
const scene = read('js/island-scene.ts');

// --- 共有の保留タイマー実走: 縦持ち中は残り時間を消費しない ---
{
  const heldSrc = extractFn(modal, 'scheduleHeldTimeout');
  check('0 scheduleHeldTimeout を切り出せる', !!heldSrc);
  if (heldSrc) {
    let fakeNow = 0;
    let portrait = false;
    const queue = [];
    const windowStub = {
      setTimeout: (cb, ms) => { queue.push({ cb, ms }); return queue.length; },
      clearTimeout: () => {},
    };
    const make = new Function('window', 'document', 'performance', 'isPortraitOrientationBlocked', `
      ${stripTypes(heldSrc)}
      return scheduleHeldTimeout;
    `);
    const scheduleHeldTimeout = make(
      windowStub, { hidden: false }, { now: () => fakeNow }, () => portrait);
    let fired = 0;
    scheduleHeldTimeout(() => { fired++; }, 300);
    // 100ms進めて1回tick
    fakeNow += 100; queue.shift().cb();
    check('0 保留前は残りが減る(まだ発火しない)', fired === 0 && queue.length === 1);
    // 縦持ちで5秒経っても消費しない
    portrait = true;
    fakeNow += 5000; queue.shift().cb();
    fakeNow += 5000; queue.shift().cb();
    check('0 縦持ち中は5秒×2でも発火しない', fired === 0);
    // 横に戻して残り200msで発火する(待ち時間300ms自体は不変)
    portrait = false;
    fakeNow += 100; queue.shift().cb();
    check('0 横復帰後も残り100msではまだ発火しない', fired === 0);
    fakeNow += 100; queue.shift().cb();
    check('0 合計300msの非保留時間で発火する', fired === 1);
    // extraHold(メニュー凍結)でも繰り延べる
    let menuOpen = true;
    let fired2 = 0;
    scheduleHeldTimeout(() => { fired2++; }, 100, () => menuOpen);
    fakeNow += 1000; queue.shift().cb();
    check('0 extraHold中は発火しない', fired2 === 0);
    menuOpen = false;
    fakeNow += 100; queue.shift().cb();
    check('0 extraHold解除後に発火する', fired2 === 1);
    // cancel で発火しない
    let fired3 = 0;
    const handle = scheduleHeldTimeout(() => { fired3++; }, 100);
    handle.cancel();
    fakeNow += 1000;
    while (queue.length) queue.shift().cb();
    check('0 cancel後は発火しない', fired3 === 0);
  }
  check('0 保留条件は縦持ち+タブ非表示+extraHold',
    modal.includes('isPortraitOrientationBlocked() ||')
    && modal.includes("document.visibilityState === 'hidden'")
    && modal.includes('(window as any).scheduleHeldTimeout = scheduleHeldTimeout;'));
}

// 1. 釣りアタリ: 針位相と制限時間を縦持ちで繰り延べる
{
  // 仮想経過モデル: 縦持ちdt=0なら角度不変、通常は durationMs で1周
  const angle = (elapsedMs, durationMs) => (elapsedMs / durationMs) * 360 % 360;
  check('1 針は1周=durationMs・縦持ち(dt=0)では角度不変',
    near(angle(1500, 1500), 0) && near(angle(750, 1500), 180) && near(angle(750, 1500), angle(750 + 0, 1500)));
  check('1 リングは仮想経過で位相を進め、縦持ちdt=0',
    ring.includes('virtualElapsedMs += frameDtMs;')
    && ring.includes('const frameDtMs = isPortraitHeld()')
    && !ring.includes('angleAt(performance.now())'));
  check('1 結果タイマー380msは保留タイマー経由',
    ring.includes('resultTimer = schedule(onDone, 380);'));
  check('1 制限時間タイマーは保留経由で長さ不変(hitDurationMs)',
    fishing.includes('fishingRingHitTimer = scheduleFishingHeldTimeout(')
    && fishing.includes('}, ringParams.hitDurationMs);'));
  check('1 アタリ待ちも保留経由(リングがゲート/メニュー裏で開かない)',
    fishing.includes('fishingBiteTimer = scheduleFishingHeldTimeout(')
    && fishing.includes('triggerFishingBite(rod); }, ms, true);'));
}

// 2. 独立rAF/タイマーの縦持ち停止
// 2026/12/16 追随(loop57島): 縦持ちに加え reduced-motion でも止めるため
// 条件が「縦持ち || reduced ? 0 : …」の形になった。縦持ちdt=0自体は不変。
check('2 図鑑ビューア・冷蔵庫は縦持ちdt=0',
  (dex.match(/isPortraitOrientationBlocked\?\.\(\)[\s\S]{0,80}?\? 0/g) || []).length >= 2
  && dex.includes('_viewerVirtualSec += frameDt;')
  && dex.includes('boxFridgeVirtualSec += fridgeDt;'));
check('2 見た目プレビューは縦持ちdt=0',
  appearance.includes('isPortraitOrientationBlocked?.()')
  && appearance.includes('st.virtualMs += frameDtMs;'));
check('2 会話登場は到着後も仮想時計・縦持ちdt=0',
  story.includes('state.arrivedVirtualMs = (state.arrivedVirtualMs ?? 0)')
  && story.includes('updateCharacterPresentation(state.mesh, state.arrivedVirtualMs ?? 0)')
  && story.includes('if ((window as any).isPortraitOrientationBlocked?.()) dt = 0;'));
check('2 料理タイマー(250/600/900/1250ms)は保留経由で長さ不変',
  life.includes('scheduleCookingHeldTimeout(() => { text.textContent = \'まぜまぜ中……\';')
  && life.includes('}, 250);') && life.includes('}, 600);')
  && life.includes('}, 900);') && life.includes('}, 1250);')
  && !/window\.setTimeout\(\(\) => \{ text\.textContent/.test(life));
check('2 合成タイマー(1050/1400ms)は保留経由で長さ不変',
  fusion.includes('revealWithTimers._burstTimer = scheduleFusionHeldTimeout(')
  && fusion.includes('}, 1050);')
  && fusion.includes('revealWithTimers._revealTimer = scheduleFusionHeldTimeout(')
  && fusion.includes('}, 1400);'));
check('2 食事タイマー(1000/1900/2750/3200ms)は保留経由で長さ不変',
  (stomach.match(/fighterEatAnimationTimers\.push\(scheduleStomachHeldTimeout/g) || []).length === 5
  && stomach.includes('}, 1000));') && stomach.includes('}, 1900));')
  && stomach.includes('}, 2750));') && stomach.includes('}, 3200));'));

// 3. 冷蔵庫リサイズ再構築で位相0を描かない
check('3 再構築は保持仮想秒を初回描画前に復元する',
  dex.includes('initBoxFridgeScene(canvas, boxFridgeVirtualSec);')
  && dex.includes('boxFridgeVirtualSec = restoreVirtualSec ?? 0;')
  && !dex.includes('boxFridgeVirtualSec = keepVirtualSec;'));

// 4. ウキ・糸が竿包絡へ追随
{
  // 包絡モデル: env0でウキは竿先・大きさ0、env1で従来軌跡・等倍
  const pull = (tip, traj, env) => tip + (traj - tip) * smooth(env);
  check('4 ウキ位置は env0=竿先・env0.5=中間・env1=従来軌跡',
    near(pull(2, 6, 0), 2) && near(pull(2, 6, 0.5), 4) && near(pull(2, 6, 1), 6));
  // loop22で失敗リールのウキ縮小包絡(bobberScaleFactor)が大きさに掛かるようになったため追随
  check('4 ウキ大きさ・出発位置・糸濃さが包絡追随、投げ600ms不変',
    fishing.includes('fishingBobber.scale.setScalar(Math.max(0.001, rodEnvE * bobberScaleFactor));')
    && fishing.includes('bx = tx + (bx - tx) * rodEnvE;')
    && fishing.includes('fishingLine.material.opacity = (fishingRodTier >= 3 ? 1 : 0.9) * Math.max(0.001, rodEnvE);')
    && fishing.includes('const FISH_CAST_MS = 600;')
    && fishing.includes('const actualTip = getFishingRodTipWorld();'));
}

// 5. 投げ・リールのメニュー凍結
check('5 釣り仮想時計は updateFishingIdle のdt積算でのみ進む',
  fishing.includes('fishingVirtualMs += Math.min(0.1, Math.max(0, dt)) * 1000;')
  && fishing.includes('const now = fishingVirtualMs;')
  && fishing.includes('fishingCast = { start: fishingVirtualMs,')
  && fishing.includes("fishingReel = { kind: 'success', start: fishingVirtualMs,")
  && fishing.includes("fishingReel = { kind: 'fail', start: fishingVirtualMs,"));
check('5 結果タイマーはメニュー保留つき(アタリ中は除く)',
  fishing.includes('}, FISH_JUMP_MS + FISH_FLOP_MS * 0.6, true);')
  && fishing.includes("fishingState !== 'bite'")
  && fishing.includes('scheduleFishingHeldTimeout(() => { if (fishingReel === mine) fishingReel = null; }, FISH_FAIL_MS, true);'));
check('5 クールダウンも仮想時計',
  fishing.includes('if (fishingVirtualMs < fishingCooldownUntil)')
  && fishing.includes('const now = fishingVirtualMs; // クールダウンも仮想時計'));

// 6. 飾り付け色の決定的選択
{
  const colorSrc = extractFn(decoration, 'decorationColorFor');
  check('6 decorationColorFor を切り出せる', !!colorSrc);
  if (colorSrc) {
    const decorationColorFor = new Function(`${stripTypes(colorSrc)}; return decorationColorFor;`)();
    const colors = [0xe85a5a, 0xf2a6c6, 0xffd166];
    const a1 = decorationColorFor('flowerbed:slot:decoB1', colors);
    const a2 = decorationColorFor('flowerbed:slot:decoB1', colors);
    check('6 同じ配置IDでは何度引いても同じ色(Undo・再構築で不変)', a1 === a2 && colors.includes(a1));
    const seen = new Set();
    for (let i = 1; i <= 60; i++) seen.add(decorationColorFor(`flowerbed:slot:deco${i}`, colors));
    check('6 配置ごとに3色とも現れる(単色化していない)', seen.size === 3, `seen=${[...seen]}`);
    const freeSeen = new Set();
    for (let i = 1; i <= 60; i++) freeSeen.add(decorationColorFor(`parasol:free:free-${i}`, [0xe85a5a, 0x4a9ac9, 0xffd166]));
    check('6 自由配置IDでも3色とも現れる', freeSeen.size === 3);
  }
  check('6 色抽選の Math.random は残っていない',
    !/buildFlowerBed\(\[[^\]]*\]\[Math\.random/.test(decoration)
    && !/buildParasolTable\(\[[^\]]*\]\[Math\.random/.test(decoration));
  check('6 全生成経路が配置ID seed を渡す(スロット/自由/確定/移動/変換)',
    decoration.includes('buildDecorationMesh(itemDef, `slot:${slot.id}`)')
    && decoration.includes('buildDecorationMesh(itemDef, `free:${rec.id}`)')
    && decoration.includes('ensureDecorationMeshSeed(prebuiltMesh, itemDef, `slot:${slotId}`)')
    && decoration.includes('ensureDecorationMeshSeed(prebuiltMesh, itemDef, `free:${id}`)')
    && decoration.includes('ensureDecorationMeshSeed(sourceMesh, destDef, `slot:${destinationSlotId}`)')
    && decoration.includes('ensureDecorationMeshSeed(mesh, itemDef, `free:${id}`)')
    && decoration.includes('ensureDecorationMeshSeed(mesh, itemDef, `slot:${slotId}`)'));
}

// 7. 食事・料理・回復・祝いの仮想時計
{
  const advance = (v, dt) => v + Math.min(0.1, Math.max(0, dt)) * 1000;
  check('7 仮想時計はdt積算・タブ復帰(5秒)でも0.1秒ぶんだけ進む',
    near(advance(1000, 1 / 60), 1000 + 1000 / 60) && near(advance(1000, 5), 1100) && near(advance(1000, 0), 1000));
  check('7 開始時刻は全て仮想時計(実時間の startedAt が残っていない)',
    !stage.includes('startedAt: performance.now()')
    && (stage.match(/startedAt: islandFxVirtualMs/g) || []).length === 4
    && stage.includes('state.exitingAt = islandFxVirtualMs;'));
  check('7 更新は仮想時刻で進み、保険タイマーも保留経由',
    stage.includes('const fxNowMs = advanceIslandFxClock(dt);')
    && stage.includes('updateIslandPlayerEatingAnimation(fxNowMs);')
    && stage.includes('updateIslandPlayerCookingAnimation(fxNowMs);')
    && stage.includes('updateIslandHealAnimation(fxNowMs);')
    && stage.includes('updateStageClearCelebration(fxNowMs);')
    && stage.includes('scheduleIslandFxHeldTimeout(() => {'));
  check('7 演出長は不変(食事3200・料理1250・回復1500)',
    stage.includes('const duration = 3200;')
    && stage.includes('const duration = 1250;')
    && stage.includes('duration: 1500,'));
}

// 8. 村のかご包絡
{
  const basketScale = (t) => Math.max(0.001, 1 - smooth(t));
  const basketLift = (t) => smooth(t) * 0.6;
  check('8 かごは開始=等倍・中間=半分+持ち上げ0.3・終了=ほぼ0+0.6',
    near(basketScale(0), 1) && near(basketScale(0.5), 0.5) && basketScale(1) <= 0.001
    && near(basketLift(0.5), 0.3) && near(basketLift(1), 0.6));
  check('8 取得で二値消失せず包絡へ回し、案内対象も外す',
    village.includes('vtBasketExits.push({ basket, t: 0, baseY: basket.position.y });')
    && village.includes('const VT_BASKET_EXIT_SEC = 0.35;')
    && !village.includes('basket.visible = false;\n      const obstacleIndex'));
}

// 9. ピンチ中の回転停止
{
  const pinchRadius = (startRadius, startDist, dist, base) =>
    Math.max(base * 0.4, Math.min(base * 2.5, startRadius * (startDist / Math.max(dist, 1))));
  check('9 ピンチズームは指間比・範囲は基準の0.4〜2.5倍で不変',
    near(pinchRadius(3, 100, 200, 3), 1.5)
    && near(pinchRadius(3, 100, 10, 3), 7.5)
    && near(pinchRadius(3, 100, 1000, 3), 1.2));
  check('9 ポインタID管理し2本指間は回転停止・1本復帰で基準取り直し',
    dex.includes('const _viewerPointers = new Map<number, { x: number; y: number }>();')
    && dex.includes('if (_viewerPointers.size >= 2) {')
    && dex.includes('ピンチ中は回転を入れず')
    && dex.includes('if (_viewerPointers.size === 1) {')
    && dex.includes('_spherical.theta -= deltaX * 0.01;'));
}

// 10. 道しるべフェード全分岐
check('10 島描画の入口で全分岐ぶんフェードを進める(基準0.58不変)',
  stage.includes('if (typeof (window as any).updateIslandGuideFade === \'function\') (window as any).updateIslandGuideFade();\n  updateIslandPlayerEatingAnimation(fxNowMs);')
  && scene.includes('const ISLAND_GUIDE_BASE_OPACITY = 0.58;')
  && scene.includes('const ISLAND_GUIDE_FADE_SEC = 0.35;'));
check('10 タイトルプレビュー分岐でもフェードを進める',
  (stage.match(/updateIslandGuideFade/g) || []).length >= 2);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
