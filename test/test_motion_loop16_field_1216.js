// モーション点検ループ16(フィールド系統)の回帰テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const { stripTypeScriptTypes } = require('node:module');
const strip = (src) => stripTypeScriptTypes(src);
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
const render = read('js/maze-render.ts');
const gen = read('js/maze-generate.ts');
const s10 = read('js/maze-stage10.ts');
const s11 = read('js/maze-stage11.ts');
const s1416 = read('js/maze-stage14-16.ts');
const infinite = read('js/infinite-island.ts');
const sailing = read('js/sailing.ts');

function extractFn(src, name) {
  const m = src.match(new RegExp('function ' + name + '[\\s\\S]*?\\n\\}'));
  return m ? m[0] : null;
}

// 1 調べるキー: 通常フレームでは即反応、停止明けの長押しでは再発火しない
{
  const fn = extractFn(render, 'fieldInteractJustPressed');
  let ok = !!fn;
  if (ok) {
    const edge = new Function(
      'const FIELD_INTERACT_RESUME_GAP_MS = 250;'
      + strip(fn) + '; return fieldInteractJustPressed;')();
    ok = edge(true, false, 1000, 1016) === true      // 通常フレーム
      && edge(true, false, 1000, 1033) === true      // 最大FPS30でも反応
      && edge(true, false, 1000, 1250) === true      // 境界250msは従来どおり
      && edge(true, false, 1000, 1251) === false     // 停止明けの長押しは拾わない
      && edge(true, false, 1000, 9000) === false     // 会話・メニュー・戦闘明け
      && edge(true, true, 1000, 1016) === false      // 長押し継続
      && edge(false, false, 1000, 1016) === false    // 離している
      && edge(true, false, 0, 9000) === true;        // 初回は従来どおり
  }
  check('1 調べるキーのエッジは停止明けだけ抑止する(数値)', ok);
}
check('1 村人・鳥居・帰還の門は共通エッジ判定を使う',
  gen.includes('fieldInteractJustPressed(\n    keyDown, villagerInteractKeyWasDown, villagerInteractLastCallMs, nowMs)')
  && s10.includes('fieldInteractJustPressed(\n    keyDown, altarInteractKeyWasDown, altarInteractLastCallMs, nowMs)')
  && infinite.includes('fieldInteractJustPressed(\n    keyDown, infiniteInteractKeyWasDown, infiniteInteractLastCallMs, nowMs)')
  // 鳥居・帰還の門は会話・確認中もキー状態を同期する(判定より前に更新)
  && s10.indexOf('altarInteractLastCallMs = nowMs;')
    < s10.indexOf("if (typeof dialogueOpen !== 'undefined' && dialogueOpen) { hideAltarInfoPanel(); return; }")
  && infinite.indexOf('infiniteInteractLastCallMs = nowMs;')
    < infinite.indexOf("if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;"));
// 横展開: トレーナー・迷路釣りは停止中も呼ばれるので同期位置を前へ、
// トロッコは復帰フレームで前回キーを同期する
{
  const trainerFn = gen.slice(gen.indexOf('function updateMazeTrainers'));
  const fishingFn = gen.slice(gen.indexOf('function updateMazeFishingGate'));
  check('1 横展開: トレーナー・釣り・トロッコも長押し再発火を防ぐ',
    trainerFn.indexOf('mazeTrainerInteractKeyWasDown = keyDown;')
      < trainerFn.indexOf("if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;")
    && fishingFn.indexOf('mazeFishingInteractKeyWasDown = keyDown;')
      < fishingFn.indexOf("if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;")
  && s1416.includes('nowMs - stage16TrolleyLastUpdateMs > FIELD_INTERACT_RESUME_GAP_MS')
  && s1416.includes('stage16Ride.prevKeys = { ...(((window as any).keys || {}) as Record<string, boolean>) };'));
}

// 2 ステージ14温度帯・15湿砂の案内は停止中に出さず、探索復帰後に出す
check('2 温度帯・湿砂の案内はvisualDt=0で出さない(鮮度倍率は即時)',
  s1416.includes('if (first || visualDt > 0) {')
  && s1416.indexOf('(window as any).__stage14FreshnessMult = stage14ZoneFreshnessMult(zone);')
    < s1416.indexOf('if (first || visualDt > 0) {')
  && s1416.includes('if (!stage15WetHintShown && visualDt > 0) {'));

// 3 チョコ壁の震え振幅は警告の出入りで連続(フェーズ・fraction不変)
{
  const fn = extractFn(gen, 'movingChocoWallPhaseAt');
  let ok = !!fn;
  if (ok) {
    const phaseAt = new Function(
      'const MOVING_CHOCO_WALL_DOWN_MS = 2600;'
      + 'const MOVING_CHOCO_WALL_WARN_MS = 900;'
      + 'const MOVING_CHOCO_WALL_MOVE_MS = 600;'
      + 'const MOVING_CHOCO_WALL_UP_MS = 2400;'
      + 'const MOVING_CHOCO_WALL_WARN_BEFORE_LOWER_MS = 500;'
      + 'const MOVING_CHOCO_WALL_CYCLE_MS = 7100;'
      + 'const MOVING_CHOCO_WALL_WARN_PEEK = 0.08;'
      + strip(fn) + '; return movingChocoWallPhaseAt;')();
    ok = phaseAt(2599).shakeAmp === 0 && phaseAt(2600).shakeAmp === 0
      && Math.abs(phaseAt(2700).shakeAmp - 0.5) < 1e-9
      && phaseAt(3050).shakeAmp === 1
      && Math.abs(phaseAt(3400).shakeAmp - 0.5) < 1e-9
      && phaseAt(3500).shakeAmp === 0
      && phaseAt(6000).shakeAmp === 0
      && Math.abs(phaseAt(6100).shakeAmp - 0.5) < 1e-9
      && phaseAt(6250).shakeAmp === 1
      && Math.abs(phaseAt(6400).shakeAmp - 0.5) < 1e-9
      && phaseAt(6500).shakeAmp === 0
      // フェーズとfractionは従来どおり
      && phaseAt(2600).phase === 'warn' && phaseAt(2600).fraction === 0
      && phaseAt(3500).phase === 'rising' && Math.abs(phaseAt(3500).fraction - 0.08) < 1e-9
      && phaseAt(4100).phase === 'up' && phaseAt(4100).fraction === 1
      && phaseAt(6500).phase === 'lowering';
    // 全周期で振幅が跳ばない(1ms刻み)
    let prev = phaseAt(0).shakeAmp;
    for (let t = 1; t <= 7100; t++) {
      const amp = phaseAt(t).shakeAmp;
      // loop50追随: 包絡化で最大傾きは線形の1.5倍(0.0075/ms)になるため閾値を合わせる
      if (Math.abs(amp - prev) > 0.008) ok = false;
      prev = amp;
    }
  }
  check('3 チョコ壁の震え振幅は連続ランプ(数値、判定時刻不変)', ok
    && gen.includes('const sh = Math.sin(wall.t * 0.045) * 0.06 * state.shakeAmp;'));
}

// 4 サルベージ: 揺れはdt積算、縦持ちで長押し解除
check('4 サルベージの揺れはdt積算で、縦持ち中は長押しを解除する',
  sailing.includes('sailSalvageSwayMs += Math.max(0, dt) * 1000;')
  && sailing.includes('Math.sin(sailSalvageSwayMs / 420)')
  && sailing.includes('Math.sin(sailSalvageSwayMs / 520)')
  && !sailing.includes('Math.sin(now / 420)')
  && (sailing.match(/sailSalvageSwayMs = 0;/g) || []).length >= 2 // 開始・再挑戦
  // ループ24追随: 水しぶき期限の繰り延べが不要になり、縦持ち分岐の
  // 次行が sailSalvageLastTs 代入へ変わった(長押し解除自体は不変)
  && sailing.includes("sailSalvageEls.hold.classList.remove('is-holding');\n    }\n    sailSalvageLastTs = ts;"));

// 5 捧げもの・流れ着いた樽の回収退場(報酬・判定は即時のまま)
check('5 捧げものは炎を落として浮き上がって消える(時間回復は即時)',
  s11.includes('offer.fadeT = 0;')
  // 2026/12/16 追随(loop40): 縮み・浮き上がりにsmoothstep包絡(exitE)が
  // 掛かり両端の速度跳びが消えた(0.35秒・終端・時間回復は不変。炎側は
  // applyTorchFlicker が同じ包絡を掛けるため線形のまま渡す)。
  && s11.includes('const exitE = offer.fadeT * offer.fadeT * (3 - 2 * offer.fadeT);')
  && s11.includes('offer.mesh.userData.flameFade01 = 1 - offer.fadeT;')
  && s11.includes('offer.mesh.scale.setScalar(Math.max(0.01, 0.55 * (1 - exitE)));')
  && s11.includes('offer.mesh.position.y = exitE * 0.3;')
  // ループ29追随: 包絡終わりで装飾リスト除去+破棄まで行う形へ変わった
  // (消え方・時間回復は不変)
  && s11.includes('if (offer.fadeT >= 1) {')
  && !s11.includes('offer.collected = true;\n      scene.remove(offer.mesh);')
  && s11.includes('stage11TimeLeftMs = Math.min(STAGE11_TIME_LIMIT_MS, stage11TimeLeftMs + STAGE11_LIGHT_TIME_BONUS_MS);'));
check('5 流れ着いた樽は浮き上がって縮んで消え、破棄まで済ませる',
  s1416.includes('w.exitT = 0;')
  && s1416.includes('if (w.exitT >= 1) disposeShip101Object(w.mesh);')
  && s1416.includes('for (const w of ship101Washups) if (w.taken) disposeShip101Object(w.mesh);')
  && !s1416.includes('w.taken = true;\n      disposeShip101Object(w.mesh);'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
