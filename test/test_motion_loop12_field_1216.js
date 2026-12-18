// モーション点検ループ12・2周目(フィールド系統)の回帰テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
const sailing = read('js/sailing.ts');
const gen = read('js/maze-generate.ts');
const main = read('js/main.ts');
const party = read('js/party.ts');
const render = read('js/maze-render.ts');
const infinite = read('js/infinite-island.ts');
const s2 = read('js/maze-stage2.ts');
const s3 = read('js/maze-stage3.ts');
const s5 = read('js/maze-stage5.ts');
const s6 = read('js/maze-stage6.ts');
const s11 = read('js/maze-stage11.ts');
const s12 = read('js/maze-stage12.ts');

// 1 巨大な影: holdPosition中は追跡・捕捉・逃走・諦めを止め期限を繰り延べる
check('1 影はholdPositionで追跡停止+期限繰り延べ、速度不変',
  sailing.includes('const shadowFrameMs = st.lastNow > 0')
  && sailing.includes('if (holdPosition) {')
  && sailing.includes('if (st.chaseAt > 0) st.chaseAt += shadowFrameMs;')
  && sailing.includes('if (st.cooldownUntil > now) st.cooldownUntil += shadowFrameMs;')
  && sailing.includes('const SAIL_SHADOW_CHASE_SPEED = 12.5;'));

// 2 ピエロ: dt積算キュー、保留条件、場面変化の扱い、的の割合不変
check('2 ピエロ系はdt積算キューで保留・場面変化対応、的の割合不変',
  gen.includes('function scheduleClownFieldTimer(')
  && gen.includes('function updateClownFieldTimers(dt: number): void')
  && gen.includes('function openClownTheaterDarts(')
  && gen.includes("scheduleClownFieldTimer('roulette', 0")
  && gen.includes("scheduleClownFieldTimer('staging', 2100")
  && gen.includes("scheduleClownFieldTimer('staging', 600")
  && gen.includes("scheduleClownFieldTimer('cleanup', 250")
  && gen.includes('if (sceneChanged && t.kind === \'encounter\') continue;')
  && gen.includes("result: 'jackpot', label: '大当たり', span: 0.40")
  && gen.includes("result: 'prize', label: '中当たり', span: 0.30")
  && main.includes('updateClownFieldTimers(dt)'));

// 3 赤いゲート: dt積算、中間音も積算、duration不変
check('3 赤ゲート出現はdt積算+中間音1100ms、duration2400不変',
  gen.includes('function updateBossGateAppearance(dt: number = 0): void')
  && gen.includes('gate.appearElapsedMs >= 1100')
  && gen.includes('appearDurationMs: appearing ? 2400 : undefined')
  && !gen.includes('appearStartedAt')
  && render.includes('appearElapsedMs?: number;')
  && main.includes('updateBossGateAppearance(dt)'));

// 4 金の宝箱ショーケース: 独自RAF廃止、dt積算、duration不変
check('4 ショーケースはメインループdt積算、独自RAFなし、duration2400不変',
  gen.includes('function updateGoldenChestShowcase(dt: number): void')
  && gen.includes('const DURATION = 2400;')
  && !gen.includes('animateShowcase')
  && gen.includes('elapsedMs: 0, fadeElapsedMs: -1')
  && main.includes('updateGoldenChestShowcase(dt)'));

// 5 取り外し壁: 沈下/せり上がり、ジオメトリ破棄、共有マテリアル保護
check('5 取り外し壁は沈下/せり上がり+ジオメトリ破棄、wallMat保護',
  gen.includes('function updateRemovableWallAnims(dt: number): void')
  && gen.includes('const REMOVABLE_WALL_ANIM_SEC = 0.45;')
  && gen.includes('riseIn?: boolean')
  && gen.includes('instant?: boolean')
  && s2.includes('animate: boolean = false')
  && s2.includes('setStage2WaterLevel(!stage2WaterDrained, cols, rows, true)')
  && s3.includes('{ riseIn: true }')
  && s3.includes('{ instant: true }')
  && s5.includes('{ instant: true }')
  && s6.includes('{ riseIn: true }')
  && main.includes('updateRemovableWallAnims(dt)'));

// 6 トレーナー予約: 残り時間dt積算、遅延700ms不変
check('6 トレーナー予約は残り時間dt積算、遅延700ms不変',
  gen.includes('challengeRemainMs: number;')
  && gen.includes('t.challengeRemainMs = TRAINER_CHALLENGE_DELAY_MS;')
  && gen.includes('t.challengeRemainMs -= Math.max(0, Math.min(dt || 0, 0.1)) * 1000;')
  && !gen.includes('challengeAt')
  && gen.includes('const TRAINER_CHALLENGE_DELAY_MS = 700;'));

// 7 無限の島帰還門の高さ(数値: 回転した階段プロファイル)
{
  const m = infinite.match(/function infiniteReturnGateHeightAt[\s\S]*?\n\}/);
  let ok = !!m;
  if (ok) {
    const src = m[0].replace('(x: number, z: number): number', '(x, z)');
    const infiniteReturnGates = [{ x: 10, z: 20 }];
    const fn = new Function('infiniteReturnGates', src + '; return infiniteReturnGateHeightAt;')(infiniteReturnGates);
    const cases = [
      [10, 19.0, 0.5],   // lz=-1.0 最下段
      [10, 19.4, 1.0],   // lz=-0.6
      [10, 19.8, 1.5],   // lz=-0.2
      [10, 20.2, 2.0],   // lz=0.2
      [10, 20.6, 2.5],   // lz=0.6
      [10, 21.0, 2.5],   // lz=1.0 踊り場
      [10, 21.25, 2.5],  // 踊り場中心
      [10, 21.5, 0],     // lz=1.5 範囲外
      [10, 18.9, 0],     // lz=-1.1 範囲外
      [11.2, 20.2, 0],   // lx=1.2 横外
      [8.8, 20.2, 0],    // lx=-1.2 横外
    ];
    ok = cases.every(([x, z, want]) => Math.abs(fn(x, z) - want) < 1e-9);
  }
  check('7 帰還門の地面高さプロファイル(数値)', ok
    && gen.includes('infiniteReturnGateHeightAt')
    && gen.includes('return bossStairsHeightAt(x, z) >= STAIRS_GATE_TOP_HEIGHT;'));
}

// 8 ステージ6ベルト上面高さ
check('8 ベルト上面0.085を共通接地へ統合、押し流し不変',
  s6.includes('const STAGE6_BELT_TOP_Y = 0.085;')
  && s6.includes('function stage6BeltHeightAt(px: number, pz: number): number')
  && s6.includes('return getStage6BeltDriftAt(px, pz) ? STAGE6_BELT_TOP_Y : 0;')
  && gen.includes('stage6BeltHeightAt'));

// 9 追加出現のせり上がり+壁ミミック剥がれ
check('9 追加敵はせり上がり+土煙、壁ミミックは剥がれ姿勢',
  gen.includes('function beginEnemySpawnRise(enemy: any): void')
  && gen.includes('function updateEnemySpawnRise(enemy: any, dt: number): void')
  && gen.includes('const ENEMY_SPAWN_RISE_SEC = 0.55;')
  && gen.includes('beginEnemySpawnRise(e);')
  && gen.includes('m.peelT = 0;')
  && gen.includes('beginEnemySpawnRise(mimicEnemy);')
  && gen.includes('beginEnemySpawnRise(sillyEnemy);')
  && (s12.match(/beginEnemySpawnRise\(awakened/g) || []).length === 4
  && main.includes('updateEnemySpawnRise(e, dt)'));

// 10 亡霊フェード+捕獲暗転、報酬不変
check('10 亡霊は出現/消失フェード+捕獲暗転、報酬500不変',
  s11.includes('function beginStage11GhostFadeOut(mesh: any): void')
  && s11.includes('stage11GhostFadeIn = { mesh, t: 0, duration: 0.8')
  && s11.includes('triggerSceneFadeReveal(420)')
  && s11.includes('const STAGE11_CHASE_REWARD_COINS = 500;')
  && s11.includes('updateStage11GhostFades(dt);'));

// 11 海面床・ワープ渦・釣り門マーカーは環境時計
check('11 海面/渦/釣りマーカーはfieldEnvTimeSec、振幅・周期不変',
  gen.includes('const t = (typeof fieldEnvTimeSec === \'function\') ? fieldEnvTimeSec() : performance.now() * 0.001;')
  && gen.includes('Math.sin(t * 1.7) * 0.008')
  && gen.includes('const pulse = 1 + Math.sin(t0 * 3 + z.mesh.userData.phase) * 0.12;')
  && gen.includes('Math.sin(markerEnvSec * 1.4) * 0.08'));

// 12 敵・追従仲間の待機上下動は環境時計、周期不変
check('12 敵/仲間の待機上下動は環境時計、周期不変',
  main.includes('fieldSoftAbsSin01(envSec * (1000 / 95) + e.mesh.id)') // loop58: 接地尖点をsoftAbs化、周期は不変
  && main.includes('Math.sin(envSec * 2.5 + e.mesh.id)')
  && party.includes('Math.sin(followerEnvSec * 2.5 + model.id)')
  && !main.includes('Math.sin(performance.now() / 400 + e.mesh.id)')
  && !party.includes('Math.sin(performance.now() / 400 + model.id)'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
