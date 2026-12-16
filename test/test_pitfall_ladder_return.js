// 落とし穴＋戻りはしごの往復ループ防止テスト
// (node test/test_pitfall_ladder_return.js)
// 2026-12-10: ステージ7・2階で、はしごの着地点が落とし穴の判定中心と一致し、
// 登った直後に再落下して往復する進行不能バグがあった (ステージ2も同形)。
// 修正: はしごで戻る際に落とし穴を無効化し、判定範囲の外の安全な着地点へずらす。
// ワープ直後はZ押しっぱなしで反対側の判定を発火させない。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

const root = path.join(__dirname, '..');
const genSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8');
const s2Src = fs.readFileSync(path.join(root, 'js', 'maze-stage2.ts'), 'utf8');
const s6Src = fs.readFileSync(path.join(root, 'js', 'maze-stage6.ts'), 'utf8');
const s7Src = fs.readFileSync(path.join(root, 'js', 'maze-stage7.ts'), 'utf8');

function extractNumber(src, constName) {
  const m = src.match(new RegExp('const ' + constName + '[^=]*=\\s*([0-9.]+)'));
  return m ? parseFloat(m[1]) : null;
}
const TRIGGER = extractNumber(genSrc, 'HIDDEN_PITFALL_TRIGGER_DIST');
const REARM = extractNumber(genSrc, 'HIDDEN_PITFALL_REARM_DIST');
const LADDER_R = extractNumber(genSrc, 'RETURN_LADDER_TRIGGER_DIST');
check('落とし穴の判定は1.1・再武装は3・はしご判定は1.8', TRIGGER === 1.1 && REARM === 3 && LADDER_R === 1.8,
  `TRIGGER=${TRIGGER} REARM=${REARM} LADDER_R=${LADDER_R}`);

const constDeps = { HIDDEN_PITFALL_TRIGGER_DIST: TRIGGER, HIDDEN_PITFALL_REARM_DIST: REARM };
const pitfallFrameStep = loadActualFunction('js/maze-generate.ts', 'pitfallFrameStep', constDeps).invoke;
const pitfallSafeReturnSpot = loadActualFunction('js/maze-generate.ts', 'pitfallSafeReturnSpot').invoke;
const resolveLadderReturn = loadActualFunction('js/maze-generate.ts', 'resolveLadderReturn', { pitfallSafeReturnSpot }).invoke;
const isTeleportJump = loadActualFunction('js/maze-generate.ts', 'isTeleportJump').invoke;

// ---- pitfallFrameStep: 再武装と落下開始 ----
{
  check('武装済みで中心にいれば落ちる', pitfallFrameStep(true, 0).shouldFall === true);
  check('武装済みで判定範囲の外なら落ちない', pitfallFrameStep(true, 1.5).shouldFall === false);
  check('無効化直後は中心でも落ちない', pitfallFrameStep(false, 0).shouldFall === false);
  check('無効化中は範囲内では再武装しない', pitfallFrameStep(false, 1.0).armed === false);
  check('中心から3より離れたら再武装する', pitfallFrameStep(false, 3.1).armed === true);
  check('再武装した直後は範囲外なので落ちない', pitfallFrameStep(false, 3.1).shouldFall === false);
  // 2026/12/16 回帰: armed:false で置いた落とし穴は手がかりを開くまで
  // locked。主人公が最初から遠くにいても距離だけで武装してはいけない。
  check('手がかり前は遠くにいても再武装しない', pitfallFrameStep(false, 10, true).armed === false);
  check('手がかり前は中心でも落ちない', pitfallFrameStep(false, 0, true).shouldFall === false);
  check('手がかりを開いた後は通常どおり落ちられる', pitfallFrameStep(true, 0, false).shouldFall === true);
}

// ---- pitfallSafeReturnSpot: 安全な着地点 ----
{
  const open = pitfallSafeReturnSpot(0, 0, () => false);
  check('障害物がなければ判定範囲の外に着地する', Math.hypot(open.x, open.z) > TRIGGER, `spot=${open.x},${open.z}`);

  // 行き止まり (東・西・北が壁、南だけ開いている)
  const deadEndBlocked = (x, z) => x > 1.9 || x < -1.9 || z > 1.9;
  const spot = pitfallSafeReturnSpot(0, 0, deadEndBlocked);
  check('行き止まりでは開いた側に着地する', !deadEndBlocked(spot.x, spot.z) && Math.hypot(spot.x, spot.z) > TRIGGER,
    `spot=${spot.x.toFixed(2)},${spot.z.toFixed(2)}`);

  const allBlocked = pitfallSafeReturnSpot(5, 5, () => true);
  check('全部ふさがっていれば中心を返す (無効化で再落下は防ぐ)', allBlocked.x === 5 && allBlocked.z === 5);
}

// ---- 往復シミュレーション (ステージ7・2の形) ----
function roundTrip(label, pit, landing, ladder, isBlocked) {
  // 落ちる: 武装済みで中心に立つ
  let armed = true;
  let step = pitfallFrameStep(armed, 0);
  check(`${label}: 落とし穴に落ちる`, step.shouldFall === true);
  // 着地: 無効化される
  armed = false;
  const distInRoom = Math.hypot(landing.x - pit.x, landing.z - pit.z);
  check(`${label}: 小部屋は再武装距離より遠い (バグの前提)`, distInRoom > REARM, `dist=${distInRoom}`);
  // 小部屋で歩く: 再武装される (ここまでは従来どおり)
  step = pitfallFrameStep(armed, distInRoom);
  armed = step.armed;
  check(`${label}: 小部屋にいる間に再武装される`, armed === true);
  // はしごで戻る
  const dest = resolveLadderReturn(ladder, [pit], isBlocked);
  check(`${label}: 戻りで落とし穴が無効化される`, dest.disarmPitId === pit.id, `disarm=${dest.disarmPitId}`);
  if (dest.disarmPitId === pit.id) armed = false;
  const distAtLanding = Math.hypot(dest.x - pit.x, dest.z - pit.z);
  check(`${label}: 着地点は判定範囲の外か、無効化で落ちない`,
    distAtLanding > TRIGGER || pitfallFrameStep(armed, distAtLanding).shouldFall === false,
    `dist=${distAtLanding.toFixed(2)}`);
  // 着地直後のフレームで再落下しない (往復ループが起きない)
  step = pitfallFrameStep(armed, distAtLanding);
  armed = step.armed;
  check(`${label}: 登った直後に再落下しない`, step.shouldFall === false);
  // 中心へ歩いても、離れて再武装するまでは落ちない
  step = pitfallFrameStep(armed, 0);
  armed = step.armed;
  check(`${label}: 戻った直後に中心へ歩いても落ちない`, step.shouldFall === false);
  // 範囲を出て (3より離れて) 入り直すと再び落ちられる
  step = pitfallFrameStep(armed, REARM + 1);
  armed = step.armed;
  check(`${label}: 離れると再武装する`, armed === true);
  step = pitfallFrameStep(armed, 0.5);
  check(`${label}: 入り直すと再び落ちられる`, step.shouldFall === true);
}

const deadEndBlocked = (x, z) => x > 1.9 || x < -1.9 || z > 1.9;
roundTrip('ステージ7',
  { id: 'stage7-f2-cold-pitfall', x: 0, z: 0 },
  { x: 0, z: 20 },
  { targetX: 0, targetZ: 0 },
  deadEndBlocked);
roundTrip('ステージ2',
  { id: 'stage2-f2-bamboo-pitfall', x: 8, z: -4 },
  { x: 8, z: 24 },
  { targetX: 8, targetZ: -4 },
  (x, z) => x > 9.9 || x < 6.1 || z < -5.9);
roundTrip('全方向ふさがり (フォールバック)',
  { id: 'stage7-f2-cold-pitfall', x: 0, z: 0 },
  { x: 0, z: 20 },
  { targetX: 0, targetZ: 0 },
  () => true);

// ---- 落とし穴と対でないはしご (ステージ6の滝) は戻り先を変えない ----
{
  const dest = resolveLadderReturn({ targetX: 4, targetZ: 8 }, [{ id: 'x', x: 0, z: 0 }], () => false);
  check('ステージ6: 滝のはしごは戻り先そのまま・無効化なし',
    dest.x === 4 && dest.z === 8 && dest.disarmPitId === null);
}

// ---- ワープ検知 (Z押しっぱなしの再発火防止) ----
{
  check('落下の着地はワープとして検知される', isTeleportJump(0, 0, 0, 20) === true);
  check('はしごの登りはワープとして検知される', isTeleportJump(-1.2, 20, 0, -1.7) === true);
  check('通常の歩行はワープではない', isTeleportJump(0, 0, 0.08, 0) === false);
}

// ---- 配線: 共通処理が修正を使っている ----
{
  check('updateHiddenPitfallsがresolveLadderReturnを使う', /resolveLadderReturn\(ladder, hiddenPitfalls/.test(genSrc));
  check('updateHiddenPitfallsがpitfallFrameStepを使う', /pitfallFrameStep\(pit\.armed, dist, pit\.locked\)/.test(genSrc));
  check('armed:falseで置いた落とし穴はlockedになる', /locked: opts\.armed === false/.test(genSrc));
  check('手がかりを開くとlockedが外れて武装する',
    /pit\.locked = false;[\s\S]{0,80}pit\.armed = true;/.test(genSrc));
  check('戻り時に落とし穴を無効化する配線がある', /dest\.disarmPitId/.test(genSrc) && /pit\.armed = false/.test(genSrc));
  check('落下完了時にZラッチを立てる配線がある', /returnLadderKeyLatch = true/.test(genSrc));
  check('はしご判定がZラッチを見る', /keyHeld && !returnLadderKeyLatch/.test(genSrc));
  check('ステージ6の滝がZラッチを見る', /returnLadderKeyLatched/.test(s6Src));
}

// ---- 横展開: はしごの設置箇所は3か所だけで、落とし穴と対の2か所は中心一致が前提 ----
{
  const sites = (s2Src.match(/spawnReturnLadder\(/g) || []).length
    + (s6Src.match(/spawnReturnLadder\(/g) || []).length
    + (s7Src.match(/spawnReturnLadder\(/g) || []).length;
  check('はしごの設置はステージ2・6・7の3か所だけ', sites === 3, `sites=${sites}`);
  check('ステージ2のはしご戻り先は落とし穴中心と一致 (修正対象)',
    /spawnReturnLadder\(landingX - 1\.2, landingZ, bx, bz\)/.test(s2Src)
    && /spawnHiddenPitfall\(bx, bz, landingX, landingZ, 'stage2-f2-bamboo-pitfall'/.test(s2Src));
  check('ステージ7のはしご戻り先は落とし穴中心と一致 (修正対象)',
    /spawnReturnLadder\(bx - 1\.2, landingZ, bx, bz\)/.test(s7Src)
    && /spawnHiddenPitfall\(bx, bz, bx, landingZ, 'stage7-f2-cold-pitfall'/.test(s7Src));
  check('ステージ6のはしごは落とし穴と対ではない (滝の裏)',
    /spawnReturnLadder\(wx - 1\.2, landingZ, wx, frontZ\)/.test(s6Src)
    && !/spawnHiddenPitfall/.test(s6Src));
  check('落とし穴の設置はステージ2・7の2か所だけ',
    ((s2Src.match(/spawnHiddenPitfall\(/g) || []).length + (s7Src.match(/spawnHiddenPitfall\(/g) || []).length) === 2);
  check('階段ゲートは確認ダイアログ式のまま (再発火なし)',
    /stairsGateAtTop/.test(genSrc) && /spawnBossGate/.test(genSrc));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
