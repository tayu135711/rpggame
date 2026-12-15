// モーション点検ループ10・2周目(フィールド系統)の回帰テスト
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
const party = read('js/party.ts');
const gen = read('js/maze-generate.ts');
const main = read('js/main.ts');
const s2 = read('js/maze-stage2.ts');
const s5 = read('js/maze-stage5.ts');
const s6 = read('js/maze-stage6.ts');
const s10 = read('js/maze-stage10.ts');
const s12 = read('js/maze-stage12.ts');
const s13 = read('js/maze-stage13.ts');
const s1416 = read('js/maze-stage14-16.ts');
const hidden = read('js/hidden-rooms.ts');

check('1 航行はblocked中stepDt=0で速度保持・岩/渦潮停止',
  sailing.includes('const stepDt = blocked ? 0 : dt;')
  && sailing.includes('if (!blocked && (Math.abs(sailSpeed) > 0.01')
  && sailing.includes('sailSpeed = sailApproachSpeed(sailSpeed, targetSpeed, speedTau, stepDt);')
  && sailing.includes('sailUiFrozenMs'));
check('2 ワープ直後に追従仲間を寄せる+跳び検知',
  party.includes('function snapFieldFollowersBehindPlayer()')
  && party.includes('playerTeleported || dist > 14')
  && (gen.match(/snapFieldFollowersBehindPlayer/g) || []).length >= 2
  && s6.includes('snapFieldFollowersBehindPlayer')
  && s12.includes('snapFieldFollowersBehindPlayer'));
check('3 大振幅位相はdt積算(鳥居/ピエロ/精霊/回復/光輪)',
  s10.includes('altarPhaseSec += Math.max(0, dt);')
  && gen.includes('mysteryElderPhaseSec += Math.max(0, dt);')
  && gen.includes('healSpotPhaseSec += Math.max(0, dt);')
  && s5.includes('spiritLightPhaseSec += Math.max(0, dt);'));
check('4 会話中の停止分岐でも向き補間を進める',
  main.includes('if (typeof updateVillagerIdle === \'function\') updateVillagerIdle(dt);\n    if (typeof updateMazeTrainers === \'function\') updateMazeTrainers(dt);'));
check('5 水門は判定即時・水面/レバー/兵隊は補間',
  s2.includes('function applyStage2WaterVisual()')
  && s2.includes('stage2WaterLevelAnim')
  && s2.includes('stage2PondGuardRiseT'));
check('6 敵タイマーは会話・メニュー分だけ繰り延べ',
  main.includes('fieldUiBlockedMs')
  && main.includes('e.chargeStartedAt += shiftMs')
  && main.includes('e.chaseStartAt += shiftMs')
  && main.includes('encounterGraceUntil += shiftMs'));
check('7 トレーナー向きはfaceTargetYaw補間',
  gen.includes('t.mesh.userData.faceTargetYaw = Math.atan2(dx, dz);')
  && gen.includes('player.userData.faceTargetYaw = Math.atan2(t.mesh.position.x')
  && !gen.includes('player.rotation.y = Math.atan2(t.mesh.position.x'));
check('8 102荷物は出現/退場/敵せり上がり',
  s1416.includes('appearT: number;')
  && s1416.includes("cargo.exitKind = 'ship';")
  && s1416.includes("cargo.exitKind = 'sort';")
  && s1416.includes('_warehouse102RiseT'));
check('9 ウインチはdt×540度/秒',
  sailing.includes('Math.max(0, dt) * 540')
  && sailing.includes('sailSalvageRender(dt);'));
check('10 粒子周期の端でフェード/沈下',
  s13.includes('colAttr.setXYZ')
  && s1416.includes('function particleEdgeFade(t: number)')
  && (s1416.match(/particleEdgeFade\(t\)/g) || []).length >= 3);
check('11 ひびは不透明度・破片は接地後縮小',
  hidden.includes('mat.opacity = eased;')
  && hidden.includes('d.grounded = true;')
  && hidden.includes('if (d.grounded && d.lifeMs <= 0)'));
check('12 金の皿門は判定即時・板だけ沈下',
  s6.includes('function updateStage6GoldGatePanel(dt: number)')
  && s6.includes('stage6GoldGatePanelT'));

console.log(`\n結果: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
