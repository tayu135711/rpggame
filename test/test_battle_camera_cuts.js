// test_battle_camera_cuts.js — バトルのカメラのカット割りの確認
// 2026-12-02: (1)コマンド中の敵のアップ(すでに敵が大きく映ることの数値確認)、
// (2)敵の技のクローズアップ(敵への focusCameraOnSkill＋顔のカット＋終わりの解除)、
// (3)全体攻撃の後ろからの広い画(新しい 'backWide' バリアント)
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const cameraSrc = fs.readFileSync(path.join(root, 'js/battle-camera.ts'), 'utf8').replace(/\r\n/g, '\n');
const uiSrc = fs.readFileSync(path.join(root, 'js/battle-ui.ts'), 'utf8').replace(/\r\n/g, '\n');
const cmdSrc = fs.readFileSync(path.join(root, 'js/battle-commands.ts'), 'utf8').replace(/\r\n/g, '\n');
const sceneSrc = fs.readFileSync(path.join(root, 'js/battle-scene.ts'), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('ok - ' + name); }
  else { fail++; console.log('FAIL - ' + name); }
}

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

function countOccurrences(text, needle) {
  return text.split(needle).length - 1;
}

// ---------- 1. コマンド中の敵のアップ ----------
// 戦闘カメラの視野角は 42°(battle-scene.ts の battleCamera)
check('戦闘カメラの視野角は 42°', sceneSrc.includes('new THREE.PerspectiveCamera(42,'));

// calculateBattleCommandCameraTargets を抜き出して動かす(型注釈を剥がす)
// 2026/12/07: 味方の列の収まり計算(battleRequiredAllyPlaneDistance)を使うようになったため、
// 補助関数も一緒に抜き出し、新しい引数(allyRowExtent/aspect)の既定値も残す
const stripTypes = (code) => code.replace(/: number/g, '');
const helperCode = ['battleHorizontalTan', 'battleRequiredAllyPlaneDistance']
  .map((n) => stripTypes(extractFunction(cameraSrc, 'function ' + n + '('))).join('\n');
const calcFn = extractFunction(cameraSrc, 'function calculateBattleCommandCameraTargets(');
check('calculateBattleCommandCameraTargets がある', !!calcFn);
const calcCode = helperCode + '\n' + calcFn.replace(
  /function calculateBattleCommandCameraTargets\([\s\S]*?\)\s*:\s*\{[\s\S]*?\}\s*\{/,
  'function calculateBattleCommandCameraTargets(allyX, allyZ, enemyX, enemyY, enemyZ, enemyHeight, enemySpan, allyRowExtent = 0.5, aspect = 1.78) {',
);
const calc = new Function(
  'NORMAL_ENEMY_HEIGHT_BASELINE', 'NORMAL_ENEMY_SPAN_BASELINE',
  calcCode + '\nreturn calculateBattleCommandCameraTargets;',
)(
  Number(/NORMAL_ENEMY_HEIGHT_BASELINE\s*=\s*([\d.]+)/.exec(cameraSrc)[1]),
  Number(/NORMAL_ENEMY_SPAN_BASELINE\s*=\s*([\d.]+)/.exec(cameraSrc)[1]),
);

// 敵の画面の高さの割合を計算する(視野角 42°、半角 21°)
function frameHeightFraction(camPos, enemyCenter, enemyHeight) {
  const dx = camPos.x - enemyCenter.x;
  const dy = camPos.y - enemyCenter.y;
  const dz = camPos.z - enemyCenter.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const visible = 2 * dist * Math.tan(21 * Math.PI / 180);
  return enemyHeight / visible;
}

// ふつうの敵(高さ1.6、幅2.2)。味方は (0, -0.1)、敵は (0, 1.0, -2.4)。
const normalFrame = calc(0, -0.1, 0, 1.0, -2.4, 1.6, 2.2);
check('コマンドの画: ふつうの敵の肩越しショットが計算できる', !!normalFrame && !!normalFrame.position && !!normalFrame.look);
check('コマンドの画: カメラは味方の後ろにある', normalFrame.position.z > -0.1);
check('コマンドの画: 注視点は敵の列にある', Math.abs(normalFrame.look.z - (-2.4)) < 0.01);
const normalFraction = frameHeightFraction(normalFrame.position, { x: 0, y: 1.0, z: -2.4 }, 1.6);
check('コマンドの画: ふつうの敵が画面の高さの4割以上を占める(' + normalFraction.toFixed(2) + ')', normalFraction >= 0.4);

// ボス(高さ3.0、幅3.0、中心 y=1.5)
const bossFrame = calc(0, -0.1, 0, 1.5, -2.4, 3.0, 3.0);
const bossFraction = frameHeightFraction(bossFrame.position, { x: 0, y: 1.5, z: -2.4 }, 3.0);
check('コマンドの画: ボスが画面の高さの4割以上を占める(' + bossFraction.toFixed(2) + ')', bossFraction >= 0.4);
check('コマンドの画: ボスはふつうの敵より大きく映る', bossFraction > normalFraction);

// コマンドの画はすでに敵が大きく映るので、command モード自体は変えていないこと
check('コマンドの画: shoulder の計算が残っている', cameraSrc.includes('function updateCommandShoulderCameraTarget'));
check('コマンドの画: 敵がいないときは idle の画に戻る', cameraSrc.includes('BATTLE_CAM_COMMAND_POS.copy(BATTLE_CAM_IDLE_POS)'));

// ---------- 3. 全体攻撃の後ろからの広い画('backWide') ----------
// battle-camera.ts に backWide の定数・分岐・再計算・公開があること
check("backWide: 位置の定数がある", cameraSrc.includes('BATTLE_CAM_ACTION_POS_BACKWIDE'));
check("backWide: 注視点の定数がある", cameraSrc.includes('BATTLE_CAM_ACTION_LOOK_BACKWIDE'));
check("backWide: バリアントの一覧に入っている", cameraSrc.includes("'backWide'"));
check("backWide: updateCamera の action 分岐にある", cameraSrc.includes("battleActionVariant === 'backWide'"));
check("backWide: 敵の大きさに合わせた再計算がある", cameraSrc.includes('BATTLE_CAM_ACTION_POS_BACKWIDE.copy(basePos)'));
check("backWide: window に公開されている", cameraSrc.includes('window.BATTLE_CAM_ACTION_POS_BACKWIDE'));

// updateActionCameraForEnemyScale をモック付きで動かし、backWide の位置・注視点を確認する
class MockVector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  clone() { return new MockVector3(this.x, this.y, this.z); }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
}
const updFn = extractFunction(cameraSrc, 'function updateActionCameraForEnemyScale(');
check('updateActionCameraForEnemyScale がある', !!updFn);
const updCode = updFn
  .replace('function updateActionCameraForEnemyScale(sizePullback: number = 0, allyCountOverride: number | null = null): void {', 'function updateActionCameraForEnemyScale(sizePullback = 0, allyCountOverride = null) {')
  .replace(/new THREE\.Vector3/g, 'new Vector3');
const updRunner = new Function(
  'window', 'Vector3',
  'const BATTLE_CAM_ACTION_POS = new Vector3(0, 0, 0);\n' +
  'const BATTLE_CAM_ACTION_LOOK = new Vector3(0, 0, 0);\n' +
  'const BATTLE_CAM_ACTION_POS_WIDE = new Vector3(0, 0, 0);\n' +
  'const BATTLE_CAM_ACTION_LOOK_WIDE = new Vector3(0, 0, 0);\n' +
  'const BATTLE_CAM_ACTION_POS_CLOSE = new Vector3(0, 0, 0);\n' +
  'const BATTLE_CAM_ACTION_LOOK_CLOSE = new Vector3(0, 0, 0);\n' +
  'const BATTLE_CAM_ACTION_POS_MED = new Vector3(0, 0, 0);\n' +
  'const BATTLE_CAM_ACTION_LOOK_MED = new Vector3(0, 0, 0);\n' +
  'const BATTLE_CAM_ACTION_POS_BACKWIDE = new Vector3(0, 0, 0);\n' +
  'const BATTLE_CAM_ACTION_LOOK_BACKWIDE = new Vector3(0, 0, 0);\n' +
  // 2026/12/07: 味方の列の収まり計算の補助関数も入れる
  stripTypes(extractFunction(cameraSrc, 'function battleAllyRowExtent(')) + '\n' +
  helperCode + '\n' +
  updCode +
  '\nreturn { run: updateActionCameraForEnemyScale, pos: BATTLE_CAM_ACTION_POS_BACKWIDE, look: BATTLE_CAM_ACTION_LOOK_BACKWIDE, actionPos: BATTLE_CAM_ACTION_POS };',
);
const upd = updRunner({}, MockVector3);
upd.run(0);
check('backWide: 位置は味方の後ろにある(z=5.8)', Math.abs(upd.pos.z - 5.8) < 0.01);
check('backWide: 位置は行動カメラより高い(y=3.0)', Math.abs(upd.pos.y - 3.0) < 0.01);
check('backWide: 注視点は敵の列の中心(z=-2.9)', Math.abs(upd.look.z - (-2.9)) < 0.01);
check('backWide: カメラ・味方・敵の順に並ぶ', upd.pos.z > -0.1 && -0.1 > -2.9);
check('backWide: 行動カメラより後ろにある', upd.pos.z > upd.actionPos.z);

// 味方の必殺技の2幕と着弾が backWide で、ほかの 'wide' は変わっていないこと
check("味方の必殺技: backWide が2か所ある", countOccurrences(cmdSrc, "battleActionVariant = 'backWide'") === 2);
check("味方の必殺技: ほかの 'wide' は3か所のまま", countOccurrences(cmdSrc, "battleActionVariant = 'wide'") === 3);
check("ボスの必殺技: backWide が2か所ある", countOccurrences(uiSrc, "battleActionVariant = 'backWide'") === 2);
check("ボスの必殺技: 勝利ポーズの 'wide' は残っている", countOccurrences(uiSrc, "battleActionVariant = 'wide'") === 1);

// ---------- 2. 敵の技のクローズアップ ----------
// focusCameraOnSkill が敵にも使えること(enemyMeshFor へのフォールバック)
const focusFn = extractFunction(cameraSrc, 'function focusCameraOnSkill(');
check('focusCameraOnSkill がある', !!focusFn);
check('focusCameraOnSkill: 敵は enemyMeshFor でモデルを取る', focusFn.includes('enemyMeshFor'));
check('focusCameraOnSkill: 味方は今まで通り findModelFor', focusFn.includes('window.findModelFor'));

// performEnemyActionCore の静的チェック
const core = extractFunction(uiSrc, 'async function performEnemyActionCore(');
check('performEnemyActionCore がある', !!core);
check('敵の行動: カメラを action にする', core.includes("setBattleCameraMode('action')"));
check('敵の行動: ロックをかける', core.includes('battleCameraActionLocked = true'));
check('敵の行動: 敵にカメラを向ける', core.includes('focusCameraOnSkill(e)'));
check('敵の行動: ボスは広め・ふつうは少し寄る', core.includes("setSkillCameraStyle(e.isBoss ? 'wide' : 'medium')"));
check('敵の行動: カメラは action モードの直後', core.indexOf("setBattleCameraMode('action')") < core.indexOf('focusCameraOnSkill(e)'));
check('敵の行動: とくぎの顔のアップのカットがある', core.includes("cineCut('face'"));
check('敵の行動: 顔のカットは敵のモデルを使う', core.includes('caster: mesh'));
check('敵の行動: 顔のカットは手前側から撮る(facing: 1)', core.includes('facing: 1'));
check('敵の行動: 顔のカットは 900ms', core.includes('dur: 900'));
check('敵の行動: 顔のカットはとくぎが決まったあと', core.indexOf('const skill = ') < core.indexOf("cineCut('face'"));
check('敵の行動: 顔のカットは motion: bodyslam', core.includes("motion: 'bodyslam'"));

// 終わりにロックが外れること(performEnemyAction の finally)
const enemyAction = extractFunction(uiSrc, 'async function performEnemyAction(');
check('performEnemyAction がある', !!enemyAction);
check('敵の行動: 終わりにカット割りを終える(cineEnd)', enemyAction.includes('cineEnd()'));
check('敵の行動: 終わりにバリアントが default に戻る', enemyAction.includes("battleActionVariant = 'default'"));
check('敵の行動: 終わりにロックが外れる', enemyAction.includes('battleCameraActionLocked = false'));

// ボスの召喚も同じ扱い
const summon = extractFunction(uiSrc, 'async function performBossSummonAlly(');
check('performBossSummonAlly がある', !!summon);
check('ボスの召喚: ロックをかける', summon.includes('battleCameraActionLocked = true'));
check('ボスの召喚: ボスにカメラを向ける', summon.includes('focusCameraOnSkill(e)'));

// ボスの必殺技はもともとクローズアップ＋顔のカットがある(変わっていないこと)
const bossUlt = extractFunction(uiSrc, 'async function performBossUltimateCore(');
check('performBossUltimateCore がある', !!bossUlt);
check('ボスの必殺技: 1幕はクローズアップのまま', bossUlt.includes("battleActionVariant = 'close'"));
check('ボスの必殺技: 1幕の顔のアップが残っている', bossUlt.includes("cineCut('face'") && bossUlt.includes('facing: 1'));
check('ボスの必殺技: 終わりにロックが外れる', bossUlt.includes("battleActionVariant = 'default';\n  battleCameraActionLocked = false;"));

// 味方のとくぎ・通常攻撃・必殺技・アイテムのカメラは変わっていないこと
check('味方のとくぎ: focusCameraOnSkill(fighter) が残っている', (cmdSrc.match(/focusCameraOnSkill\(fighter\)/g) || []).length >= 2);
check('味方の必殺技: 1幕の顔のアップが残っている', cmdSrc.includes("cineCut('face', { ...ultCineInfo, caster: model, dur: 900 })"));
check('味方の必殺技: 終わりにロックが外れる', cmdSrc.includes("battleActionVariant = 'default';\n  battleCameraActionLocked = false;"));
check('味方のアイテム: focusCameraOnSkill(target) が残っている', cmdSrc.includes('focusCameraOnSkill(target)'));

// --- 動かして確認: focusCameraOnSkill が敵のモデルを取れる ---
const focusCode = focusFn
  .replace('function focusCameraOnSkill(fighter: any): void {', 'function focusCameraOnSkill(fighter) {')
  .replace(/\(window as any\)/g, '(window)');
const focusRunner = new Function(
  'window',
  'let skillFocusCasterModel = null;\nlet skillCameraFocusStyle = "close";\nlet battleActionVariant = "default";\nlet updateCalled = false;\nfunction updateSkillFocusCameraTarget() { updateCalled = true; }\n' + focusCode +
  '\nreturn { fn: focusCameraOnSkill, getModel: () => skillFocusCasterModel, getStyle: () => skillCameraFocusStyle, getVariant: () => battleActionVariant, wasUpdated: () => updateCalled };',
);
const allyModel2 = { id: 'ally-model' };
const enemyMesh2 = { id: 'enemy-mesh', position: { x: 0, y: 0, z: -2.4 } };
const focusWindow = {
  findModelFor: (f) => (f && f.isAlly ? allyModel2 : null),
  enemyMeshFor: (f) => (f && f.isEnemy ? enemyMesh2 : null),
};
const focusTest = focusRunner(focusWindow);
focusTest.fn({ isAlly: true, name: '味方' });
check('実行: 味方は findModelFor でモデルを取る', focusTest.getModel() === allyModel2);
check('実行: 味方は skillFocus になる', focusTest.getVariant() === 'skillFocus');
focusTest.fn({ isEnemy: true, name: '敵' });
check('実行: 敵は enemyMeshFor でモデルを取る', focusTest.getModel() === enemyMesh2);
check('実行: 敵も skillFocus になる', focusTest.getVariant() === 'skillFocus');
check('実行: 目標が更新される', focusTest.wasUpdated());

// --- 動かして確認: 敵の通常攻撃・とくぎでカメラが敵に寄る ---
// 2026/12/08 更新(夜間監査でCIチェーンへ取り込み): 型注釈の手剥がしは
// 新しい注釈のたびに壊れるため、rolldown の transformSync で一括して剥がす
const { transformSync } = require('rolldown/experimental');
// performEnemyActionCore はボス級判定ヘルパーを呼ぶため、本体と一緒に取り出して評価する
const bossGradeFn = extractFunction(uiSrc, 'function isBossGradeEnemy(');
const bossUltimateFn = extractFunction(uiSrc, 'function canUseBossUltimate(');
const chargeFn = extractFunction(uiSrc, 'function maybeChargeBossUltimate(');
// 2026/12/09 追加(ボス複数回攻撃): performEnemyActionCore が bossMultiAttackPlan を呼ぶため一緒に取り出す
const bossPlanFn = extractFunction(uiSrc, 'function bossMultiAttackPlan(');
// 2026/12/13追加(裏ボス龍): performEnemyActionCore が isDragonBossEnemy を呼ぶため一緒に取り出す
const dragonBossFn = extractFunction(uiSrc, 'function isDragonBossEnemy(');
check('ボス級判定ヘルパーを取り出せる', !!bossGradeFn && !!bossUltimateFn && !!chargeFn && !!bossPlanFn && !!dragonBossFn);
const coreStripped = transformSync('eval.ts', [bossGradeFn, bossUltimateFn, chargeFn, bossPlanFn, dragonBossFn, core].join('\n'));
if (coreStripped.errors.length > 0) throw new Error('型除去に失敗: ' + coreStripped.errors.map((e) => e.message).join('\n'));
const coreCode = coreStripped.code;
const enemyCalls = [];
const enemyMesh = { position: { x: 0, y: 0, z: -2.4 }, userData: { atkAnim: { start: 1000 } } };
const allyModel = { id: 'ally-model' };
const enemy = { type: { name: 'テスト敵', atk: 5, element: 'fire', spd: 10 }, hp: 100, maxHp: 100, isBoss: false, alive: true, stunTurns: 0, bound: false, atkDebuffTurns: 0, atkBuffTurns: 0, mesh: enemyMesh };
const ally = { name: 'テスト味方', hp: 100, maxHp: 100, defending: false, defBuffTurns: 0, equips: {} };
const coreWindow = {
  getAllFighters: () => [ally],
  showAllyModel: () => { enemyCalls.push('showAllyModel'); },
  setBattleCameraMode: (m) => { enemyCalls.push('cameraMode:' + m); },
  focusCameraOnSkill: (f) => { enemyCalls.push('focus:' + (f === enemy ? 'enemy' : 'other')); },
  setSkillCameraStyle: (s) => { enemyCalls.push('style:' + s); },
  cineCut: (kind, opts) => { enemyCalls.push('cineCut:' + kind + ':' + opts.name + ':' + (opts.caster === enemyMesh ? 'enemyMesh' : 'other') + ':facing' + opts.facing + ':dur' + opts.dur); },
  spawnEnemyWarningRingFX: () => { enemyCalls.push('warningRing'); },
  ELEMENT_SKILLS: { fire: { name: 'ファイア', role: 'attack', dmgMult: 1.5 } },
  showBossSpeech: () => {},
  triggerAttackMotion: () => { enemyCalls.push('attackMotion'); },
  getAttackMotionDuration: () => 1150,
  getAttackMotionStrikeDelays: () => [575],
  getAttackMotionStrikeDelay: () => 575,
  spawnElementEffect: () => { enemyCalls.push('elementEffect'); },
  showDamagePopup: () => { enemyCalls.push('damagePopup'); },
  triggerHitReaction: () => {},
  spawnSlashArcFX: () => {},
  triggerCameraFovPunch: () => { enemyCalls.push('fovPunch'); },
  triggerFaintEffect: () => {},
  rollDebuffHit: () => true,
  ENEMY_ATK_MULT: 0.85,
  DEFEND_DAMAGE_REDUCTION: 0.5,
  pickEnemyNormalMotion: () => 'normal',
  ULTIMATE_WEAPON_CONFIGS: {},
  spawnUltimateWeaponFX: () => {},
  enemyMeshFor: (e) => (e === enemy ? enemyMesh : null),
  spawnHealEffect: () => {},
};
const coreRunner = new Function(
  'window', 'findModelFor', 'wait', 'battleNow', 'log', 'logAction', 'logDamage', 'updateAllyHpList', 'updateHpBar',
  'let battleState = null;\nlet battleCameraActionLocked = false;\nlet battleActionVariant = "default";\nconst BOSS_ULTIMATE_CHANCE = 0.18;\nconst BOSS_ULTIMATE_CHANCE_LOW_HP = 0.25;\n' + coreCode +
  '\nreturn { fn: performEnemyActionCore, setBattleState: (s) => { battleState = s; }, getLock: () => battleCameraActionLocked, getVariant: () => battleActionVariant };',
);
const coreTest = coreRunner(
  coreWindow,
  (f) => (f === ally ? allyModel : null),
  async (ms) => { enemyCalls.push('wait:' + ms); },
  () => 1000,
  () => {},
  () => { enemyCalls.push('logAction'); },
  () => { enemyCalls.push('logDamage'); },
  () => { enemyCalls.push('updateHpList'); },
  () => {},
);
coreTest.setBattleState({ enemies: [enemy] });
// 乱数を固定する(召喚なし・必殺技なし・とくぎあり・ダメージ普通・動き normal)
const randomSeq = [0.5, 0.5, 0.1, 0.5, 0.5];
let randomIdx = 0;
const realRandom = Math.random;
Math.random = () => (randomIdx < randomSeq.length ? randomSeq[randomIdx++] : 0.5);

(async () => {
  await coreTest.fn(enemy);
  Math.random = realRandom;
  check('実行: 敵の行動が最後まで進む', enemyCalls.includes('wait:895'));
  check('実行: カメラが action になる', enemyCalls.includes('cameraMode:action'));
  check('実行: 敵にカメラを向ける', enemyCalls.includes('focus:enemy'));
  check('実行: ふつうの敵は medium', enemyCalls.includes('style:medium'));
  check('実行: 顔のアップのカットが出る', enemyCalls.some((c) => c.startsWith('cineCut:face:テスト敵:enemyMesh:facing1:dur900')));
  check('実行: カメラは顔のカットより先', enemyCalls.indexOf('focus:enemy') < enemyCalls.findIndex((c) => c.startsWith('cineCut:face:')));
  check('実行: 顔のカットは攻撃モーションより先', enemyCalls.findIndex((c) => c.startsWith('cineCut:face:')) < enemyCalls.indexOf('attackMotion'));
  check('実行: 着弾の row カットも出る', enemyCalls.some((c) => c.startsWith('cineCut:row:')));
  check('実行: ダメージが入る', ally.hp < 100 && ally.hp > 0);
  check('実行: 行動中はロックがかかったまま', coreTest.getLock() === true);
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
