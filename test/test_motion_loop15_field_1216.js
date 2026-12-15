// モーション点検ループ15・2周目(フィールド系統)の回帰テスト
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
const main = read('js/main.ts');
const sailing = read('js/sailing.ts');
const gen = read('js/maze-generate.ts');
const render = read('js/maze-render.ts');
const s7 = read('js/maze-stage7.ts');
const s10 = read('js/maze-stage10.ts');

function extractFn(src, name) {
  const m = src.match(new RegExp('function ' + name + '[\\s\\S]*?\\n\\}'));
  return m ? m[0] : null;
}

// 1 航行の縦持ち: main が凍結分へ積み、遷移・戦闘中は積まない
check('1 縦持ち中は航行の凍結分へ積む(main連携)',
  main.includes('(window as any).sailNotePortraitFrozenMs(Math.max(0, dt) * 1000);')
  && sailing.includes('(window as any).sailNotePortraitFrozenMs = sailNotePortraitFrozenMs;'));
{
  const fn = extractFn(sailing, 'sailNotePortraitFrozenMs');
  let ok = !!fn;
  if (ok) {
    const api = new Function(
      'let sailingActive = true, sailTransitioning = false, seaBattlePending = false, seaBattleActive = false;'
      + 'let sailUiFrozenMs = 0;'
      + strip(fn)
      + '; return { note: sailNotePortraitFrozenMs, get: () => sailUiFrozenMs,'
      + ' set: (k, v) => { if (k === "sailingActive") sailingActive = v;'
      + ' else if (k === "sailTransitioning") sailTransitioning = v;'
      + ' else if (k === "seaBattlePending") seaBattlePending = v;'
      + ' else if (k === "seaBattleActive") seaBattleActive = v; } };'
    )();
    api.note(1000); api.note(-50); // 負値は積まない
    ok = api.get() === 1000;
    api.set('sailTransitioning', true); api.note(500);
    api.set('sailTransitioning', false); api.set('seaBattlePending', true); api.note(500);
    api.set('seaBattlePending', false); api.set('seaBattleActive', true); api.note(500);
    api.set('seaBattleActive', false); api.set('sailingActive', false); api.note(500);
    ok = ok && api.get() === 1000; // 遷移・戦闘・非航行では実時間のまま
    api.set('sailingActive', true); api.note(250);
    ok = ok && api.get() === 1250;
  }
  check('1 凍結分は航行中だけ積み、遷移・戦闘中は積まない(数値)', ok);
}
// 復帰時の繰り延べ対象: 敵船・巨大生物・漂流物・ゲート・釣り等
check('1 横復帰時に敵船・巨大生物・漂流物等の期限を一括繰り延べ',
  sailing.includes('for (const drift of sailDriftStates) if (drift.respawnAt > 0) drift.respawnAt += shiftMs;')
  && sailing.includes('if (ship.modeAt > 0) ship.modeAt += shiftMs;')
  && sailing.includes('if (ship.respawnAt > 0) ship.respawnAt += shiftMs;')
  && sailing.includes('if (ship.immunityUntil > 0) ship.immunityUntil += shiftMs;')
  && sailing.includes('if (giant.spoutAt > 0) giant.spoutAt += shiftMs;')
  && sailing.includes('if (giant.chaseAt > 0) giant.chaseAt += shiftMs;')
  && sailing.includes('if (giant.cooldownUntil > 0) giant.cooldownUntil += shiftMs;')
  && sailing.includes('if (giant.lastNow > 0) giant.lastNow += shiftMs;')
  && sailing.includes('if (seaFishCooldownUntil > 0) seaFishCooldownUntil += shiftMs;')
  && sailing.includes('if (Number.isFinite(sailEnemyNoticeSoundAt)) sailEnemyNoticeSoundAt += shiftMs;')
  // 出航・帰港で凍結分を持ち越さない
  && (sailing.match(/sailUiFrozenMs = 0;/g) || []).length >= 3);

// 2 クラゲ・巨大海亀・敵船の初回会話/警告は holdPosition 中に開かない(距離不変)
check('2 クラゲ(30)・海亀(34)・敵船警告(30)はholdPosition中に出さない',
  sailing.includes('if (dist < 30 && !holdPosition) {\n        sailGiantToastFirst(st, slot === \'evening\'')
  && sailing.includes('if (dist < 34 && !holdPosition) sailGiantToastFirst(st,')
  && sailing.includes('if (!sailSeenEnemyShipToast && dist < 30 && !holdPosition) {')
  // クジラ・巨大影の既存ガードも維持
  && sailing.includes('if (dist < 48 && !holdPosition) {')
  && sailing.includes('if (st.mode === \'wander\' && dist < 55 && !holdPosition) {'));
// 横展開: 気配セリフ・閉じたゲート案内・ステージ11発見も釣り中に出さない
check('2 横展開: 気配セリフ・ゲート案内・ステージ11発見も釣り中に出さない',
  sailing.includes('sailUpdateBigShipPresence(dt, shipNow, bx, bz, holdPosition);')
  && sailing.includes('&& !sailTransitioning && !sailChartOpen && !sailInputBlocked() && !holdPosition) {')
  && sailing.includes('if (!blocked && !fishingLock && !traveled) {')
  && sailing.includes('if (!blocked && !fishingLock && sailCurrentAreaId === 3 && !sailIsStage11Visible()) {'));

// 3 悪夢ピエロ: escape/timeout で破棄、defeat は現行どおり
{
  const fn = extractFn(gen, 'finishNightmareChase') || '';
  check('3 ピエロ逃走・時間切れでモデルを破棄する(defeatは不変)',
    fn.includes("if (clearedBy !== 'defeat') {")
    && fn.includes('disposeStageGeometry(nightmareChaseEnemy.mesh);')
    && fn.indexOf('disposeStageGeometry(nightmareChaseEnemy.mesh);') > fn.indexOf('window.scene.remove(nightmareChaseEnemy.mesh)')
    && fn.indexOf('disposeStageGeometry(nightmareChaseEnemy.mesh);') < fn.indexOf('enemies.splice(idx, 1)')
    // 横展開: 監査用に敵を外す窓口でも破棄する
    && render.includes('if (e.mesh) disposeStageGeometry(e.mesh);'));
}

// 4 祭壇自動帰還: 縦持ち・メニュー・会話中保留、待ち時間・条件不変
check('4 祭壇帰還は保留つきタイマー経由(待ち時間180000/800/1200/60000不変)',
  s10.includes('altarReturnTimer = schedulePortraitHeldTimeout(() => {')
  && s10.includes('}, delayMs, altarReturnHeld);')
  && s10.includes('scheduleAltarReturn(180000);')
  && s10.includes('scheduleAltarReturn(800);')
  && s10.includes('scheduleAltarReturn(60000);')
  && gen.includes('(window as any).scheduleAltarReturn(1200);')
  && s10.includes("if (currentMapMode !== 'bossArena' || currentStageNo !== 10) return;")
  && s10.includes('function cancelAltarReturnTimer(): void {')
  && (s10.match(/cancelAltarReturnTimer\(\);/g) || []).length >= 3 // setup・enter・schedule
  && s10.includes('if ((window as any).dialogueOpen) return true;')
  && s10.includes('if ((window as any).confirmDialogOpen) return true;')
  && s10.includes('(window as any).isFieldMenuOpen()) return true;'));
// 保留つきタイマー自体の挙動: 縦持ち・holdWhile中は消費せず、解除後に残りで発火
{
  const fn = extractFn(gen, 'schedulePortraitHeldTimeout');
  let ok = !!fn;
  if (ok) {
    let t = 0;
    const timers = [];
    const fakeWindow = {
      portraitOrientationBlocked: false,
      setTimeout: (cb, ms) => { timers.push({ cb, at: t + ms }); return timers.length; },
      clearTimeout: () => {},
    };
    const fakePerformance = { now: () => t };
    const schedule = new Function('window', 'performance',
      strip(fn) + '; return schedulePortraitHeldTimeout;')(fakeWindow, fakePerformance);
    const advance = (ms) => {
      const end = t + ms;
      for (;;) {
        const due = timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        timers.splice(timers.indexOf(due), 1);
        t = due.at;
        due.cb();
      }
      t = end;
    };
    let fired = 0;
    let menuOpen = false;
    schedule(() => { fired++; }, 1000, () => menuOpen);
    advance(400); // 400ms消費、残り600
    fakeWindow.portraitOrientationBlocked = true;
    advance(5000); // 縦持ち中は消費しない
    ok = fired === 0;
    fakeWindow.portraitOrientationBlocked = false;
    menuOpen = true;
    advance(5000); // メニュー中も消費しない
    ok = ok && fired === 0;
    menuOpen = false;
    advance(599);
    ok = ok && fired === 0;
    advance(1); // 残り600を消費し切って発火
    ok = ok && fired === 1;
    // cancel で発火しない
    const h = schedule(() => { fired++; }, 500);
    h.cancel();
    advance(2000);
    ok = ok && fired === 1;
  }
  check('4 保留中は待ち時間を消費せず、解除後に残りで発火する(数値)', ok);
}

// 5 ポップコーン震え: heatT 0.8→1.0 で振幅0→0.05へ連続(弾ける時刻不変)
{
  const ampSrc = extractFn(s7, 'stage7PopcornShakeAmp');
  const phaseSrc = extractFn(s7, 'stage7PopcornPhaseAt');
  let ok = !!ampSrc && !!phaseSrc;
  if (ok) {
    const api = new Function(
      'const STAGE7_POPCORN_PERIOD = 4; const STAGE7_POPCORN_POP_AT = 3.2;'
      + strip(ampSrc) + strip(phaseSrc)
      + '; return { amp: stage7PopcornShakeAmp, phase: stage7PopcornPhaseAt };'
    )();
    ok = api.amp(0) === 0 && api.amp(0.8) === 0
      && Math.abs(api.amp(0.9) - 0.025) < 1e-9
      && Math.abs(api.amp(1) - 0.05) < 1e-9
      && api.amp(0.8001) < 0.001 // 0.8直後も跳ばない
      && api.phase(3.19, 0) === 'heat' && api.phase(3.2, 0) === 'pop';
    let prev = 0;
    for (let heatT = 0.8; heatT <= 1.0001; heatT += 0.01) {
      const a = api.amp(heatT);
      // loop50追随: 包絡化で最大傾きは線形の1.5倍(0.00375/0.01)になるため閾値を合わせる
      if (a < prev || a - prev > 0.004) ok = false; // 単調で段差なし
      prev = a;
    }
  }
  check('5 ポップコーン震え振幅は連続ランプ(数値、弾ける時刻不変)', ok
    && s7.includes('kernel.position.x = Math.sin(envMs * 0.05) * stage7PopcornShakeAmp(heatT);')
    && !s7.includes('heatT > 0.8 ? Math.sin(envMs * 0.05) * 0.05 : 0'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
