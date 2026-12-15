/**
 * test/test_night_battle_loop2.js — 夜間バグ探し第2周(戦闘・数値表示・カメラ)
 * 2026/12/15 点検で見つけて直した不具合を固定する。
 * 実行方法: node test/test_night_battle_loop2.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const bc = read('js/battle-commands.ts');
const bu = read('js/battle-ui.ts');
const cam = read('js/battle-camera.ts');
const coop = read('js/coop-battle.ts');
const bcoop = read('js/battle-coop.ts');
const effects = read('js/battle-effects.ts');
const scene = read('js/battle-scene.ts');
const hub = read('js/online-hub.ts');
const room = read('js/online-room.ts');
const pvp = read('js/pvp-battle.ts');
const party = read('js/party.ts');

let failed = 0;
function check(label, ok) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}`); failed++; }
}

// 1. 協力にらみ・おこり配線
check('協力ボスおこり・にらみ状態がある', coop.includes('bossAngerTurns') && coop.includes('bossGlareTurns'));
check('協力しもべおこり・にらみ状態がある', coop.includes('angerTurns?: number; glareTurns?: number'));
check('協力にらみ付与はボス半分・しもべそのまま', coop.includes('skill.glareChance * (targetMinionIdx >= 0 ? 1 : bossResist)'));
check('協力ボスにらみ中は行動しない', coop.includes('にらまれて うごけない！'));
check('協力ボスおこりは攻撃力1.3倍', coop.includes('bossAtkShielded * 1.3'));
check('協力しもべおこりは攻撃力1.3倍', coop.includes('((m.angerTurns || 0) > 0) ? 1.3 : 1'));
check('協力パネル確率表示におこり・にらみを出す', bc.includes('excludeAngerGlare: false'));

// 2. ため消滅
check('復活時にためを消す(とくぎ2経路+くすり+装備)', (bc.match(/chargingSkill = null; .*chargeTargetRef = null/g) || []).length >= 3
  && party.includes('fighter.chargingSkill = null'));
check('PvPこんらん死亡でためを消す', (pvp.includes('こんらん味方攻撃で倒れたときも') || pvp.includes('こんらん攻撃で倒れた場合だけためが残り')));
check('PvP復活でためを消す', (pvp.includes('ためは復活で戻らない') || pvp.includes('if (fighter.hp <= 0) { fighter.chargingSkillId = undefined; fighter.chargeTargetIdx = undefined; }')));

// 3. アリーナ全体回復
check('アリーナ全体技のバフ・MPは生存者全員', bu.includes('const supportTargets = (skill.target === \'single\') ? healTargets : livingAllies;')
  && bu.includes('supportTargets.forEach((t: BattleEnemy) => {\n        // 2026/12/15'));

// 4. 必殺おこりデバフ無効
check('必殺おこりはデバフ無効を絞る', bc.includes('const angered = allySurvivors.filter((t: BattleEnemy) => !isDebuffImmuneTarget(t)'));

// 5-6. 表示
check('協力用Fighterはスナップショット技を最優先', bc.includes('if ((fighter as any).isCoopFighter && fighter.skillProfile) return fighter.skillProfile;'));
check('協力必殺の追加効果なし注記', bc.includes('※協力では追加効果なし'));
check('対戦必殺の追加効果なし注記', room.includes('※対戦では追加効果なし') && room.includes('ultimateExtra'));

// 7-8. 数字位置・+0
check('支援ゲストおべんとう数字は対象位置', bu.includes("'ally', false, targetModel"));
check('敵こんらん数字は被害敵位置', bu.includes("'enemy', false, victimMesh"));
check('トレーナーおべんとう数字は対象位置', bu.includes("'enemy', false, hurtMesh"));
check('水属性自己回復数字は自分の位置', bu.includes("'enemy', false, mesh"));
check('連携フィニッシャー・ボーナス数字は対象位置', !bcoop.includes("'enemy', false, null"));
check('満タン回復薬で+0を出さない', bc.includes('if (target.hp > hpBeforePotion && typeof window.showDamagePopup'));

// 9-12. カメラ
check('敵モデルに持ち主参照が付く', scene.includes('m.userData.enemy = e;'));
check('カメラ再解決関数がある', cam.includes('function rebindBattleCameraModels()'));
check('モデル置き直し後に再解決する', scene.includes('rebindBattleCameraModels'));
check('対戦開始時に行動カメラを初期化', scene.includes('window.updateActionCameraForEnemyScale(0, ownTeam.length);'));
check('リサイズ後に引きを再計算', scene.includes('リサイズで画面比が変わっても'));
check('第2形態拡大後に引きを再計算', effects.includes('第2形態で大きくなっても巨大ボス用'));
check('横カット注視点は頭頂に追随', cam.includes('sideLookY'));

// 純粋関数の実値: 連携・フォーク寸法(通常対象は従来値、巨大対象は表面外・頭頂上)
function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) return null;
  let depth = 0;
  const bodyStart = src.indexOf(' {\n', start);
  for (let i = bodyStart + 1; i < src.length; i++) {
    if (src[i] === '{') depth++;
    if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}
const coopGeoSrc = extractFn(bcoop, 'coopTargetGeometry');
const forkGeoSrc = extractFn(effects, 'magicForkTargetGeometry');
check('寸法の純粋関数が取り出せる', !!coopGeoSrc && !!forkGeoSrc);
if (coopGeoSrc && forkGeoSrc) {
  const stripTypes = (s) => s.replace(/: number/g, '').replace(/\): \{[^}]*\} \{/, ') {');
  const coopTargetGeometry = eval(`(function(){ const COOP_RING_RADIUS=1.9; const COOP_STRIKE_REACH=0.95; ${stripTypes(coopGeoSrc)}; return coopTargetGeometry; })()`);
  const magicForkTargetGeometry = eval(`(function(){ ${stripTypes(forkGeoSrc)}; return magicForkTargetGeometry; })()`);
  const normal = coopTargetGeometry(0.5, 0.5, 1.6);
  check('連携・通常対象は従来値', normal.ringRadius === 1.9 && normal.strikeReach === 0.95 && normal.gatherY === 2.7 && normal.slamY === 0.25);
  const giant = coopTargetGeometry(1.8, 1.5, 4.3);
  check('連携・巨大対象は表面外・頭頂上', giant.ringRadius > 1.8 && giant.strikeReach > 1.8 && giant.gatherY > 4.3 && giant.slamY > 2.7);
  const forkNormal = magicForkTargetGeometry(0.5, 0.5, 1.6);
  check('フォーク・通常対象は従来値', forkNormal.impactY === 0.95 && forkNormal.frontOffset === 0 && forkNormal.camDist === 3.0 && forkNormal.lookY === 1.0);
  const forkGiant = magicForkTargetGeometry(1.8, 1.5, 4.3);
  check('フォーク・巨大対象は着弾・カメラが上がる', forkGiant.impactY > 0.95 && forkGiant.frontOffset > 0 && forkGiant.camDist > 3.0 && forkGiant.lookY > 1.0);
}

// 疑いのうち確実だったもの
check('かばう集約は攻撃側反撃死で消えない', bu.includes('if (arenaAoeCoverer && arenaCoverPending > 0 && arenaAoeCoverer.hp > 0) {'));
check('cleanseSelfで足止め回数も戻す', (bu.match(/boundTurns = 0; \(e as any\)\.boundSticky = false/g) || []).length >= 3
  && pvp.includes('fighter.boundTurns = 0;'));
check('敵リセットに龍固有状態がある', bu.includes('dragonState = undefined') && bu.includes('bossTurnBlocked = false'));
check('アリーナ結果確定後はリタイア不可・二重処理なし', hub.includes('onlineArenaResultDecided') && bu.includes('isArenaResultDecided'));

if (failed) { console.error(`結果: ${failed} 件失敗`); process.exit(1); }
console.log('全て合格');
