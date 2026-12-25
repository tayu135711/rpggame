// test_audit_v_endstate_1225.js — リリース前チェック周V(2026/12/25)
// 戦闘・協力・対戦・アリーナ・ボスラッシュの終了後状態:
//  周Rの決着戻し(settleBattleEndPoses)は姿勢・途中モーションを戻すが、
//  エンティティ状態から毎フレーム再適用される常駐表示
//  (ため光 chargeGlow / 構え盾 stanceGlow / 状態文法の姿勢・頭上アイコン /
//   防御盾 / 桜餅バフオーラ)を消しておらず、決着後も
//  「ため中・かばう中・バフ中」の表示と構え姿勢・ため音が結果画面の裏に
//  戻ってきていた。決着済みモデル(battleEndSettled)では再適用しない。
//  あわせて決着戻しが呼ばれていなかった経路
//  (通常勝利・捕獲勝利・通常全滅・協力勝利・協力切断)へ横展開し、
//  ひんし演出(faintAnim)中のモデルは最終姿勢へ即時飛ばさない。
// 数値・判定・報酬・解放条件・セーブ形式は変えない(表示だけ)。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const effects = read('js/battle-effects.ts');
const scene = read('js/battle-scene.ts');
const battleUi = read('js/battle-ui.ts');
const commands = read('js/battle-commands.ts');
const coop = read('js/coop-battle.ts');

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}

function makeMesh(opts) {
  const rot = { x: 0.9, y: 2.2, z: -0.7, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
  const scale = { x: 3, y: 0.4, z: 3, set(x, y, z) { this.x = x; this.y = y; this.z = z; }, setScalar(s) { this.x = s; this.y = s; this.z = s; } };
  return {
    visible: true,
    position: { x: 5, y: 1.4, z: -6 },
    rotation: rot,
    scale,
    userData: {
      baseX: opts.baseX, baseZ: opts.baseZ, baseScale: 0.68, baseRotationY: Math.PI,
      fighter: opts.fighter || null,
      enemy: opts.enemy || null,
      fainted: !!opts.fainted,
      faintAnim: opts.faintAnim || undefined,
      atkAnim: { start: 0 }, chargeStartAnim: { start: 0 },
      chargeGlow: { group: {}, entity: opts.fighter || opts.enemy || null },
      stanceGlow: { group: {}, kind: 'cover' },
      defendFrontShield: { visible: true },
      statusOverheadIcon: { visible: true },
      statusOverheadEmoji: '💥|buff',
      statusGrammarVisual: { visible: true },
      sakuramochiBuffAura: { userData: {} },
      sakuramochiBuffFlowerOpen: true,
    },
  };
}

{
  const ally = makeMesh({ baseX: -1, baseZ: 2.2, fighter: { hp: 10, chargingSkill: { name: 'ため' }, coverTurns: 2 } });
  const enemy = makeMesh({ baseX: 0.5, baseZ: -2.2, enemy: { hp: 10, chargingSkill: { name: 'ため' }, counterStanceTurns: 2 } });
  const fainting = makeMesh({ baseX: 1, baseZ: 2.2, fighter: { hp: 0 }, fainted: true, faintAnim: { start: 0, duration: 500 } });
  const faintedDone = makeMesh({ baseX: 2, baseZ: 2.2, fighter: { hp: 0 }, fainted: true });

  const calls = { chargeOff: [], stanceOff: [], faintFinal: [], clearOverhead: [] };
  let invoke = null;
  try {
    ({ invoke } = loadActualFunction('js/battle-effects.ts', 'settleBattleEndPoses', {
      window: {
        allyModels: [ally, fainting, faintedDone],
        enemyBattleModels: [enemy],
        clearBattleEndResidentDisplays: (m) => {
          calls.clearOverhead.push(m);
          m.userData.defendFrontShield = null;
          m.userData.statusOverheadIcon = null;
          m.userData.statusOverheadEmoji = '';
          m.userData.statusGrammarVisual = null;
        },
      },
      cancelOverlayMotionsForMesh: () => {},
      resetMotionParts: () => {},
      resetSakuramochiParts: () => {},
      setChargeGlow: (m, on) => { if (!on) { calls.chargeOff.push(m); delete m.userData.chargeGlow; } },
      setStanceGlow: (m, kind) => { if (!kind) { calls.stanceOff.push(m); delete m.userData.stanceGlow; } },
      applyFaintFinalPose: (m) => { calls.faintFinal.push(m); delete m.userData.faintAnim; },
      battleNow: () => 1000,
    }));
  } catch (err) {
    check('settleBattleEndPoses が存在する', false, String(err && err.message));
  }
  if (invoke) {
    invoke();
    check('決着済みの印(battleEndSettled)が味方・敵に付く',
      ally.userData.battleEndSettled === true && enemy.userData.battleEndSettled === true);
    check('ため光(chargeGlow)を決着時に消す',
      calls.chargeOff.includes(ally) && calls.chargeOff.includes(enemy)
      && ally.userData.chargeGlow === undefined && enemy.userData.chargeGlow === undefined);
    check('構え盾(stanceGlow)を決着時に消す',
      calls.stanceOff.includes(ally) && calls.stanceOff.includes(enemy)
      && ally.userData.stanceGlow === undefined && enemy.userData.stanceGlow === undefined);
    check('防御盾・頭上アイコン・状態文法表示を決着時に消す',
      calls.clearOverhead.includes(ally) && calls.clearOverhead.includes(enemy)
      && ally.userData.defendFrontShield === null
      && ally.userData.statusOverheadIcon === null
      && ally.userData.statusGrammarVisual === null);
    check('桜餅バフオーラは薄れて消える側へ倒す',
      ally.userData.sakuramochiBuffAura.userData.fadeOutStart === 1000
      && ally.userData.sakuramochiBuffFlowerOpen === false);
    check('ひんし演出(faintAnim)中は最終姿勢へ即時飛ばさない',
      !!fainting.userData.faintAnim && !calls.faintFinal.includes(fainting));
    check('ひんし演出が終わった個体は従来どおり最終姿勢を維持する',
      calls.faintFinal.includes(faintedDone));
    check('ため・かばうの実状態(判定側)は変えない',
      !!ally.userData.fighter.chargingSkill && ally.userData.fighter.coverTurns === 2
      && enemy.userData.enemy.counterStanceTurns === 2);
  }
}

{
  // 通常勝利・全滅はとどめモーションの途中なので、本体は止めず常駐表示だけ消す
  const ally = makeMesh({ baseX: -1, baseZ: 2.2, fighter: { hp: 10, chargingSkill: { name: 'ため' } } });
  const { invoke } = loadActualFunction('js/battle-effects.ts', 'settleBattleEndPoses', {
    window: { allyModels: [ally], enemyBattleModels: [], clearBattleEndResidentDisplays: () => {} },
    cancelOverlayMotionsForMesh: () => { throw new Error('overlayを止めてはいけない'); },
    resetMotionParts: () => {}, resetSakuramochiParts: () => {},
    setChargeGlow: (m, on) => { if (!on) delete m.userData.chargeGlow; },
    setStanceGlow: (m, kind) => { if (!kind) delete m.userData.stanceGlow; },
    applyFaintFinalPose: () => {}, battleNow: () => 1000,
  });
  invoke(true);
  check('とどめモーション保持時は本体モーション・位置を止めない',
    !!ally.userData.atkAnim && ally.position.x === 5 && ally.position.y === 1.4);
  check('とどめモーション保持時も常駐表示は消え決着済みになる',
    ally.userData.battleEndSettled === true && ally.userData.chargeGlow === undefined
    && ally.userData.stanceGlow === undefined);
}

// 常駐表示の再適用側が決着済みモデルを触らないこと
check('ため光の再作成は決着済みモデルではしない',
  /function updateChargeGlowForMesh[\s\S]{0,500}battleEndSettled/.test(effects));
check('構え盾の再作成は決着済みモデルではしない',
  /function updateStanceGlowForMesh[\s\S]{0,500}battleEndSettled/.test(effects));
check('桜餅バフオーラの同期は決着済みでは有効扱いしない',
  /function syncSakuramochiBuffAura[\s\S]{0,900}battleEndSettled/.test(effects));
check('状態文法の姿勢は決着済みモデルへ重ねない',
  /function applyStatusGrammarPose[\s\S]{0,400}battleEndSettled/.test(scene));
check('頭上アイコン・状態文法表示は決着済みモデルへ付け直さない',
  /function updateStatusOverheadIcon[\s\S]{0,900}battleEndSettled/.test(scene));
check('防御盾は決着済みモデルへ出し直さない',
  /function updateDefendFrontShield[\s\S]{0,700}battleEndSettled/.test(scene));
check('決着時の常駐表示片付け入口を window へ出す',
  scene.includes('clearBattleEndResidentDisplays'));
check('素材ボスのためクリップは決着後に待機へ戻る',
  read('js/models-stone-golem.ts').includes('!ud.battleEndSettled')
  && read('js/models-drowned-behemoth.ts').includes('!ud.battleEndSettled'));

// 決着戻しの横展開(周Rで未カバーだった経路)
check('通常勝利(敵全滅確定)で決着戻しを呼ぶ',
  /const allDefeated = removeEnemyFromBattle\(e\);\s*\n\s*if \(!allDefeated\) return;[\s\S]{0,1200}settleBattleEndPoses/.test(commands));
check('捕獲で全員制した勝利でも決着戻しを呼ぶ',
  /const allDefeated = removeEnemyFromBattle\(e\);\s*\n\s*if \(!allDefeated\) \{ await wait\(200\); return; \}[\s\S]{0,600}settleBattleEndPoses/.test(commands));
check('通常全滅(ゲームオーバー確定)で決着戻しを呼ぶ',
  /function finishRoundBookkeeping[\s\S]{0,3000}settleBattleEndPoses/.test(battleUi));
check('協力勝利(coopFinishBattle の勝利側)で決着戻しを呼ぶ',
  /function coopFinishBattle[\s\S]{0,1600}settleBattleEndPoses/.test(coop));
check('協力切断(異常終了パネル前)で決着戻しを呼ぶ',
  /function coopHandleDisconnect[\s\S]{0,1200}settleBattleEndPoses/.test(coop));
// 逃走成功も決着の一種(周CGで修正)。settle(true)は本体モーションを保持
// するので逃走モーションは止まらず、常駐表示だけ消える。逃走モーションは
// 決着戻しの後に付けること。
check('逃走成功は settle(true) で常駐表示だけ消し逃走モーションは後付け',
  /うまく にげきれた[\s\S]{0,900}settleBattleEndPoses\(true\)[\s\S]{0,900}triggerAttackMotion\(model, \{ x: 0, z: 1 \}, 'flee'/.test(commands));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
