// test_audit_cg_flee_resident_1226.js — リリース前チェック周CG(2026/12/26)
// 戦闘モーション終了後・常駐表示・決着復帰 2巡目:
//  勝利/捕獲/全滅/リタイア/協力/PvP/アリーナの決着は settleBattleEndPoses で
//  常駐表示(ため光・構え盾・状態文法・頭上アイコン・防御盾・桜餅オーラ・
//  対象拡大・敵HPゲージ/対象行)を消していたが、逃走成功だけが決着戻しを
//  呼ばず、逃走モーション中(~1.1秒)もため光・構え盾・状態表示・対象拡大・
//  敵ゲージが残り、再適用側の battleEndSettled ガードも効いていなかった。
//  逃走成功の確定時点で settle(true)(本体モーション保持)し、逃走モーションは
//  その後に付ける。updateHpBar でゲージ・対象行もその場で隠す。
//  逃走成功率・モーション長・数値・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const commands = read('js/battle-commands.ts');

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}

// ---- 1. 逃走成功ブロックの順序(決着戻し→ゲージ更新→逃走モーション) ----
{
  const fleeIdx = commands.indexOf("log('うまく にげきれた！');");
  check('逃走成功ブロックが存在する', fleeIdx >= 0);
  const block = commands.slice(fleeIdx, fleeIdx + 2600);
  const settleIdx = block.indexOf('settleBattleEndPoses(true)');
  const hpIdx = block.indexOf('updateHpBar()');
  const motionIdx = block.indexOf("triggerAttackMotion(model, { x: 0, z: 1 }, 'flee'");
  check('逃走成功で決着戻し settle(true) を呼ぶ(常駐表示を消す)', settleIdx >= 0);
  check('決着戻しの後に updateHpBar で敵ゲージ・対象行を隠す',
    hpIdx > settleIdx && settleIdx >= 0);
  check('逃走モーションは決着戻しの後に付ける(走り去る動きは止めない)',
    motionIdx > settleIdx && settleIdx >= 0);
  check('ひんしの味方は逃走モーションで立ち上がらせない既存ガード維持',
    block.includes('if (f.hp <= 0) return;'));
}

// ---- 2. settle(true) 実関数: 常駐だけ消し本体モーションは保持する ----
function makeMesh(opts) {
  const rot = { x: 0, y: Math.PI, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
  const scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; }, setScalar(s) { this.x = s; this.y = s; this.z = s; } };
  return {
    visible: true,
    position: { x: opts.baseX, y: 0, z: 2.2 },
    rotation: rot, scale,
    userData: {
      baseX: opts.baseX, baseZ: 2.2, baseScale: 0.68, baseRotationY: Math.PI,
      fighter: opts.fighter || null, enemy: opts.enemy || null,
      fainted: !!opts.fainted,
      chargeGlow: { start: 0 }, stanceGlow: { kind: 'cover' },
      highlighted: true, highlightFactor: 1.18, highlightZOffset: 0.55,
      isCommandActive: true, isTargeted: true,
      chargeScale: 1.2, chargeTremble: 1, chargeStart: 123,
      atkAnim: { start: 0, type: 'normal' },
      expression: 'sad', sakuramochiAllyDownSeen: true,
      sakuramochiExpressionHoldUntil: 999999,
      setExpression(name) { this.expression = name; },
      clearSakuramochiExpressionReturn() { this._clearedReturn = true; },
    },
  };
}
{
  const ally = makeMesh({ baseX: -1, fighter: { hp: 10, chargingSkill: { id: 'x' }, coverTurns: 2 } });
  const enemy = makeMesh({ baseX: 1, enemy: { hp: 10 } });
  const fainted = makeMesh({ baseX: 0, fighter: { hp: 0 }, fainted: true });
  const cleared = [];
  const { invoke } = loadActualFunction('js/battle-effects.ts', 'settleBattleEndPoses', {
    window: {
      allyModels: [ally, fainted], enemyBattleModels: [enemy],
      clearBattleEndResidentDisplays: (m) => cleared.push(m),
    },
    cancelOverlayMotionsForMesh: () => {},
    resetMotionParts: () => {},
    resetSakuramochiParts: () => {},
    setChargeGlow: (m) => { m.userData.chargeGlow = null; },
    setStanceGlow: (m) => { m.userData.stanceGlow = null; },
    applyFaintFinalPose: () => {},
    battleNow: () => 1000,
  });
  invoke(true);
  check('逃走決着で味方・敵とも battleEndSettled が付き再適用が止まる',
    ally.userData.battleEndSettled === true && enemy.userData.battleEndSettled === true);
  check('ため光・構え盾・状態文法等の常駐表示を消す',
    ally.userData.chargeGlow === null && ally.userData.stanceGlow === null
    && cleared.includes(ally) && cleared.includes(enemy));
  check('強調・対象拡大・コマンド・ため拡大を中立へ戻す',
    ally.userData.highlighted === false && ally.userData.isTargeted === false
    && ally.userData.isCommandActive === false && ally.userData.chargeScale === 1
    && enemy.userData.isTargeted === false);
  check('本体モーションは保持する(逃走モーションを後から付けられる)',
    !!ally.userData.atkAnim && ally.userData.battleEndMotionStopped !== true);
  check('ひんしの悲は残し、生存個体の表情は通常へ戻す',
    fainted.userData.expression === 'sad' && ally.userData.expression === 'normal');
}

console.log(`\ntest_audit_cg_flee_resident_1226: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
