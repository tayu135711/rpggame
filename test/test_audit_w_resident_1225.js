// test_audit_w_resident_1225.js — リリース前チェック周W(2026/12/25)
// 常駐表示の終了後残留(周Vの続き):
//  周Vで ため光・構え盾・状態文法・頭上アイコン・防御盾・桜餅バフオーラは
//  決着済み印(battleEndSettled)で止めたが、以下が未掘りだった。
//  1. 桜餅の表情保持(味方が倒れたときの悲): 同期(syncSakuramochiAllyDownExpression)
//     と待機ポーズが決着後も悲を付け直し、結果画面・勝利ポーズの裏に残り、
//     勝利のにっこり顔(happy)も保持に負けて出なかった。
//  2. 対象マーカー: ロック状態が決着後も残り、updateEnemyTargetRow が
//     isTargeted(対象拡大)を付け直していた。対象行(名前・HP・ロック中・
//     状態バッジ)も決着後に表示され直していた。
//  3. 敵HPゲージ: 協力は常時表示のため updateHpBar のたびにボスゲージ・
//     名前・状態バッジが結果パネルの裏へ戻ってきていた。
//  4. 召喚武器: 本体モーションを止める決着(切断・リタイア・敗北)でも
//     必殺の召喚武器rAFが結果画面の裏で振り続け、常駐武器も隠れたままだった。
//  5. ボス技ため予告の記録(bossChargeGlowAt)が決着後も残っていた。
// 数値・判定・報酬・解放条件・セーブ形式は変えない(表示だけ)。
// 装備オーラ(★5の足元輪)は装備の見た目そのものなので決着後も残すのが正しく、
// 戦闘配置では stripBattleFootRings で外れていることを確認する。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const effects = read('js/battle-effects.ts');
const battleUi = read('js/battle-ui.ts');
const scene = read('js/battle-scene.ts');

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}

function makeMesh(opts) {
  const rot = { x: 0, y: Math.PI, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
  const scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; }, setScalar(s) { this.x = s; this.y = s; this.z = s; } };
  const ud = {
    baseX: opts.baseX, baseZ: 2.2, baseScale: 0.68, baseRotationY: Math.PI,
    fighter: opts.fighter || null,
    enemy: opts.enemy || null,
    fainted: !!opts.fainted,
    isSakuramochi: !!opts.isSakuramochi,
    expression: opts.expression || 'normal',
    sakuramochiAllyDownSeen: !!opts.allyDownSeen,
    sakuramochiExpressionHoldUntil: opts.holdUntil || 0,
    sakuramochiExpressionActive: !!opts.expressionActive,
    bossChargeGlowAt: opts.bossChargeGlowAt,
    weaponMesh: opts.weaponMesh || null,
    _ultimateFxHeldWeaponCount: opts.heldWeaponCount || 0,
    setExpression(name) { this.expression = name; },
    setExpressionFor(name) { this.expression = name; this._setForCalls = (this._setForCalls || 0) + 1; },
    clearSakuramochiExpressionReturn() { this._clearedReturn = true; },
  };
  return { visible: true, position: { x: opts.baseX, y: 0, z: 2.2 }, rotation: rot, scale, userData: ud };
}

function loadSettle(models) {
  return loadActualFunction('js/battle-effects.ts', 'settleBattleEndPoses', {
    window: {
      allyModels: models.ally, enemyBattleModels: models.enemy,
      clearBattleEndResidentDisplays: () => {},
    },
    cancelOverlayMotionsForMesh: () => {},
    resetMotionParts: () => {},
    resetSakuramochiParts: () => {},
    setChargeGlow: () => {},
    setStanceGlow: () => {},
    applyFaintFinalPose: () => {},
    battleNow: () => 1000,
  }).invoke;
}

{
  // 生存桜餅(悲保持中)+ひんし桜餅相当+必殺中の敵
  const sakura = makeMesh({
    baseX: -1, isSakuramochi: true, expression: 'sad', allyDownSeen: true,
    holdUntil: 999999, expressionActive: true, fighter: { hp: 10 },
  });
  const fainted = makeMesh({
    baseX: 0, isSakuramochi: true, expression: 'sad', allyDownSeen: true,
    holdUntil: 999999, fainted: true, fighter: { hp: 0 },
  });
  const weapon = { visible: false };
  const boss = makeMesh({
    baseX: 1, enemy: { hp: 10 }, bossChargeGlowAt: 500,
    weaponMesh: weapon, heldWeaponCount: 1,
  });
  loadSettle({ ally: [sakura, fainted], enemy: [boss] })();
  check('決着で悲の保持(allyDownSeen・保持期限・戻りタイマー)を解く',
    sakura.userData.sakuramochiAllyDownSeen === false
    && sakura.userData.sakuramochiExpressionHoldUntil === 0
    && sakura.userData._clearedReturn === true
    && sakura.userData.sakuramochiExpressionActive === false);
  check('生存個体の表情は通常へ戻す(勝利のにっこり顔を保持が邪魔しない)',
    sakura.userData.expression === 'normal');
  check('ひんし本人の悲は倒れた姿勢の一部として残す',
    fainted.userData.expression === 'sad' && fainted.userData.fainted === true);
  check('ボス技ため予告の記録を決着で消す',
    boss.userData.bossChargeGlowAt === undefined);
  check('本体モーションを止める決着では召喚武器演出へ終了を伝え常駐武器を戻す',
    boss.userData.battleEndMotionStopped === true
    && weapon.visible === true
    && boss.userData._ultimateFxHeldWeaponCount === 0);
}

{
  // とどめモーション保持の決着では召喚武器・表情以外を止めない
  const weapon = { visible: false };
  const boss = makeMesh({
    baseX: 1, enemy: { hp: 0 }, weaponMesh: weapon, heldWeaponCount: 1,
    expression: 'sad', allyDownSeen: true, holdUntil: 999999,
  });
  boss.userData.atkAnim = { start: 0 };
  loadSettle({ ally: [], enemy: [boss] })(true);
  check('とどめモーション保持時は召喚武器を畳まず最後まで見せる',
    !boss.userData.battleEndMotionStopped && weapon.visible === false && !!boss.userData.atkAnim);
  check('とどめモーション保持時も表情保持は解く',
    boss.userData.sakuramochiAllyDownSeen === false
    && boss.userData.sakuramochiExpressionHoldUntil === 0);
}

{
  // 表情同期は決着済みモデルへ悲を付け直さない
  const sakura = makeMesh({
    baseX: -1, isSakuramochi: true, expression: 'normal', fighter: { hp: 10 },
  });
  sakura.userData.battleEndSettled = true;
  sakura.userData.sakuramochiAllyDownSeen = true;
  const { invoke } = loadActualFunction('js/battle-effects.ts', 'syncSakuramochiAllyDownExpression', {
    window: {
      allyModels: [sakura],
      getAllFighters: () => [sakura.userData.fighter, { hp: 0 }],
    },
  });
  invoke();
  check('決着後は表情同期が悲を付け直さない',
    sakura.userData.expression === 'normal'
    && !sakura.userData._setForCalls
    && sakura.userData.sakuramochiAllyDownSeen === false);
}

{
  // 決着前は従来どおり悲になる(回帰確認)
  const sakura = makeMesh({
    baseX: -1, isSakuramochi: true, expression: 'normal', fighter: { hp: 10 },
  });
  const { invoke } = loadActualFunction('js/battle-effects.ts', 'syncSakuramochiAllyDownExpression', {
    window: {
      allyModels: [sakura],
      getAllFighters: () => [sakura.userData.fighter, { hp: 0 }],
    },
  });
  invoke();
  check('決着前は味方が倒れたら従来どおり悲になる',
    sakura.userData.expression === 'sad' && sakura.userData.sakuramochiAllyDownSeen === true);
}

// 再適用側のガード(ソース確認)
check('桜餅待機ポーズの悲の付け直しは決着済みではしない',
  /!mesh\.userData\.battleEndSettled && mesh\.userData\.sakuramochiAllyDownSeen/.test(effects));
check('召喚武器演出は本体モーション停止の決着で畳む',
  /battleEndMotionStopped[\s\S]{0,200}restoreHeldWeaponAfterUltimate/.test(effects));
check('対象マーカー(isTargeted)は決着済みモデルへ付け直さない',
  /m\.userData\.isTargeted = !m\.userData\.battleEndSettled/.test(battleUi));
check('決着後は対象行(名前・HP・ロック中)を隠す',
  /allEnemiesSettled[\s\S]{0,300}row\.style\.display = 'none'/.test(battleUi));
check('決着後は敵HPゲージ・名前・状態バッジを出し直さない',
  /gaugeSettled[\s\S]{0,400}enemyHpFloatEl\.style\.display = gaugeSettled/.test(battleUi));
// 装備オーラは装備の見た目。戦闘配置で足元輪を外す既存処理が残っていること
check('装備オーラの足元輪は戦闘配置で外れる(決着後残留ではない)',
  scene.includes('stripBattleFootRings'));
// モデルは戦闘ごとに作り直される前提の再確認
check('戦闘開始・対戦開始でモデルを作り直す(clearBattleModels)',
  (scene.match(/clearBattleModels\((?:true)?\);/g) || []).length >= 3);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
