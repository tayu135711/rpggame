// test_audit_r_endpose_1224.js — リリース前チェック周R(2026/12/24)
// 戦闘終了後の向き・姿勢・待機復帰:
//  1. 決着時の専用戻し(settleBattleEndPoses)が味方・敵両方の途中モーションと
//     縦/奥行き/大きさ/腕脚角度を消し、ひんしは倒れた姿勢を維持する。
//     PvP決着・協力敗北・アリーナ敗北・リタイア確定で呼ぶ(通常行動後リセットには混ぜない)。
//  2. 協力勝利ポーズ・リザルト顔向きは生存かつ未離脱(coopRetiredでない)のみ。
//  3. 食中毒ゲームオーバーは参加味方全員(ゲスト含む)に倒れる演出を揃える
//     (HPを0にするのは本来のパーティだけ。判定・ペナルティは不変)。
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const effects = read('js/battle-effects.ts');
const battleUi = read('js/battle-ui.ts');
const coop = read('js/coop-battle.ts');
const onlineRoom = read('js/online-room.ts');
const onlineHub = read('js/online-hub.ts');

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}

// ---- 1. 決着時専用戻しの実関数 ----
function makeMesh(opts) {
  const rot = { x: 0.9, y: 2.2, z: -0.7, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
  const scale = { x: 3, y: 0.4, z: 3, set(x, y, z) { this.x = x; this.y = y; this.z = z; }, setScalar(s) { this.x = s; this.y = s; this.z = s; } };
  const armRot = () => ({ x: -2.7, y: 0.3, z: 1.1, set(x, y, z) { this.x = x; this.y = y; this.z = z; } });
  return {
    visible: true,
    position: { x: 5, y: 1.4, z: -6 },
    rotation: rot,
    scale,
    userData: {
      baseX: opts.baseX, baseZ: opts.baseZ, baseScale: opts.baseScale, baseRotationY: opts.baseRotationY,
      fighter: opts.fighter || null,
      enemy: opts.enemy || null,
      fainted: !!opts.fainted,
      defeatAnim: opts.defeatAnim || undefined,
      atkAnim: { start: 0 }, hitAnim: { start: 0 }, defendAnim: { start: 0 },
      victoryAnim: { start: 0 }, coopAnim: { start: 0 }, counterAnim: { start: 0 },
      coverAnim: { start: 0 }, coverGatherAnim: { start: 0 }, mimicAnim: { start: 0 },
      chargeStartAnim: { start: 0 }, landAnim: { start: 0 }, bossSkillChargeAnim: { start: 0 },
      settleAnim: { start: 0 }, enterAnim: { start: 0 },
      highlighted: true, highlightFactor: 1.18, highlightZOffset: 0.55,
      isCommandActive: true, isTargeted: true, faceCameraYaw: 0.42,
      chargeScale: 1.2, chargeTremble: 1, chargeStart: 123,
      _residentScaleFactor: 1.3, _residentZOffset: 0.4,
      _highlightFactorValue: 1.18, _highlightZValue: 0.55,
      _targetBlend: 1, _commandBlend: 1, _chargeFactor: 1.2, _chargeTrembleBlend: 1,
      armL: { rotation: armRot() }, armR: { rotation: armRot() },
      victoryArmBase: { lx: 0.1, lz: -0.2, rx: 0.15, rz: 0.25 },
    },
  };
}

{
  const ally = makeMesh({ baseX: -1, baseZ: 2.2, baseScale: 0.68, baseRotationY: Math.PI, fighter: { hp: 10 } });
  const enemy = makeMesh({ baseX: 0.5, baseZ: -2.2, baseScale: 1.4, baseRotationY: 0, enemy: { hp: 10 } });
  const fainted = makeMesh({ baseX: 1, baseZ: 2.2, baseScale: 0.68, baseRotationY: Math.PI, fighter: { hp: 0 }, fainted: true });
  const retired = makeMesh({ baseX: 2, baseZ: 2.2, baseScale: 0.68, baseRotationY: Math.PI, fighter: { hp: 10, coopRetired: true } });
  retired.visible = false;
  const defeated = makeMesh({ baseX: 0, baseZ: -2.2, baseScale: 2, baseRotationY: 0, enemy: { hp: 0 }, defeatAnim: { start: 0, duration: 480 } });

  const calls = { cancel: [], parts: [], sakura: [], faint: [] };
  let invoke = null;
  try {
    ({ invoke } = loadActualFunction('js/battle-effects.ts', 'settleBattleEndPoses', {
      window: { allyModels: [ally, fainted, retired], enemyBattleModels: [enemy, defeated] },
      cancelOverlayMotionsForMesh: (m) => calls.cancel.push(m),
      resetMotionParts: (m) => calls.parts.push(m),
      resetSakuramochiParts: (m) => calls.sakura.push(m),
      applyFaintFinalPose: (m) => {
        calls.faint.push(m);
        m.position.x = m.userData.baseX; m.position.z = m.userData.baseZ;
        m.position.y = -0.16; m.rotation.x = 0.3; m.rotation.z = 0.22; m.rotation.y = m.userData.baseRotationY;
      },
    }));
  } catch (err) {
    check('決着時専用戻し settleBattleEndPoses が存在する', false, String(err && err.message));
  }
  if (invoke) {
    invoke();
    const animKeys = ['atkAnim', 'hitAnim', 'defendAnim', 'victoryAnim', 'coopAnim', 'counterAnim',
      'coverAnim', 'coverGatherAnim', 'mimicAnim', 'chargeStartAnim', 'landAnim',
      'bossSkillChargeAnim', 'settleAnim', 'enterAnim'];
    check('味方の途中モーションを全部消す', animKeys.every((k) => ally.userData[k] === undefined));
    check('敵の途中モーションも全部消す(敵側に戻しが無かった)', animKeys.every((k) => enemy.userData[k] === undefined));
    check('味方が定位置・地面・基準向きへ戻る',
      ally.position.x === -1 && ally.position.y === 0 && ally.position.z === 2.2
      && ally.rotation.x === 0 && ally.rotation.y === Math.PI && ally.rotation.z === 0,
      JSON.stringify({ p: ally.position, r: ally.rotation }));
    check('敵が定位置・地面・基準向きへ戻る',
      enemy.position.x === 0.5 && enemy.position.y === 0 && enemy.position.z === -2.2
      && enemy.rotation.x === 0 && enemy.rotation.y === 0 && enemy.rotation.z === 0);
    check('大きさが基準へ戻る(強調・ため拡大の残りなし)',
      ally.scale.x === 0.68 && ally.scale.y === 0.68 && enemy.scale.x === 1.4
      && ally.userData.chargeScale === 1 && !ally.userData.chargeTremble);
    check('強調・コマンド・顔向きの残りを消す',
      ally.userData.highlighted === false && ally.userData.isCommandActive === false
      && ally.userData.faceCameraYaw === undefined && ally.userData._residentScaleFactor === 1
      && ally.userData._residentZOffset === 0);
    check('腕が勝利ポーズ前の基準角度へ戻る',
      ally.userData.armL.rotation.x === 0.1 && ally.userData.armL.rotation.z === -0.2
      && ally.userData.armR.rotation.x === 0.15 && ally.userData.armR.rotation.z === 0.25
      && ally.userData.victoryArmBase === undefined);
    check('パーツ・桜餅パーツ・重ねモーションも戻す',
      calls.cancel.includes(ally) && calls.cancel.includes(enemy)
      && calls.parts.includes(ally) && calls.parts.includes(enemy)
      && calls.sakura.includes(ally) && calls.sakura.includes(enemy));
    check('ひんしは直立へ戻さず倒れた姿勢を維持する',
      calls.faint.includes(fainted) && fainted.position.y === -0.16 && fainted.rotation.x === 0.3
      && fainted.userData.atkAnim === undefined);
    check('離脱済みは表示へ戻さない', retired.visible === false);
    check('撃破演出中の敵は触らない', !!defeated.userData.defeatAnim && defeated.position.y === 1.4);
  }
}
check('決着時専用戻しを window へ出す',
  effects.includes('window.settleBattleEndPoses = settleBattleEndPoses;'));
// 通常行動後リセット(resetAllAllyPoses)には混ぜない
check('通常行動後リセットは従来のまま(決着戻しを混ぜない)',
  !read('js/battle-camera.ts').includes('settleBattleEndPoses'));

// 呼び出し箇所: PvP決着 / 協力敗北 / アリーナ敗北 / リタイア確定
check('PvP決着(pvpFinish)で決着戻しを呼ぶ',
  /function pvpFinish[\s\S]{0,1600}settleBattleEndPoses/.test(onlineRoom));
check('協力敗北(coopFinishBattle の敗北側)で決着戻しを呼ぶ',
  /allRetired[\s\S]{0,600}settleBattleEndPoses|settleBattleEndPoses[\s\S]{0,600}allRetired/.test(coop));
check('アリーナ敗北(onArenaBattleDefeat)で決着戻しを呼ぶ',
  /onArenaBattleDefeat[\s\S]{0,800}settleBattleEndPoses/.test(onlineHub));
check('通常リタイア確定(executeBattleRetire)で決着戻しを呼ぶ',
  /function executeBattleRetire[\s\S]{0,4000}settleBattleEndPoses/.test(battleUi));

// ---- 2. 勝利ポーズ・リザルト顔向きは生存かつ未離脱のみ ----
check('勝利ポーズは生存かつ未離脱のみ',
  battleUi.includes('f.hp > 0 && !(f as any).coopRetired'));
check('リザルト顔向き・笑顔は生存かつ未離脱のみ',
  /showBattleVictoryResults[\s\S]{0,3000}coopRetired/.test(battleUi));

// ---- 3. 食中毒ゲームオーバー: ゲスト含む参加味方全員に倒れる演出 ----
check('食中毒ゲームオーバーは参加味方全員(getAllFighters)に倒れる演出を出す',
  /foodPoisonGameOver = true;[\s\S]{0,1600}getAllFighters[\s\S]{0,800}triggerFaintEffect/.test(battleUi));
check('HPを0にするのは本来のパーティ(getPlayerFighters)だけのまま',
  /foodPoisonGameOver = true;[\s\S]{0,1600}getPlayerFighters/.test(battleUi));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
