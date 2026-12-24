/**
 * test/test_battle_foot_rings_removed.js — 戦闘の足元の輪っか全削除と
 * ぼうぎょ盾マークのコマンド選択中残り修正 (2026/12/16)
 *
 * ユーザー指示「味方や敵の周りにある下のわっかみたいなの全部削除して」と
 * 「守るしたときの盾のマークがコマンド選択中もついていたりする」への対応。
 * - 戦闘配置(通常・協力・アリーナ・ボス・トレーナー・ボスラッシュ・
 *   無限の島・試練・イベント戦は placeBattleModels、対戦は
 *   buildRoomBattleFighterModel)で足元の輪を付けず、モデル生成側で
 *   付いた輪も取り除く。接地影は残す。
 * - 桜餅バフの金の輪、コマンドターンリング、かばう/反撃の足元輪、
 *   ため中の足元輪、ボスための輪、敵の危険予兆リング、アリーナ台の
 *   縁の輪を削除。桜粒・正面の盾・ための殻と粒と音・bossChargeGlowAt
 *   の記録・バッジ・頭上アイコンは残す。
 * - 盾マークは守る実行中(isBattleResolving)だけ出し、コマンド選択へ
 *   戻る時点(startRound / nextActor)でカードと頭上表示を描き直す。
 *   防御効果の持続・数値とカード側バッジは変えない。
 * 実行方法: node test/test_battle_foot_rings_removed.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const sceneSrc = read('js/battle-scene.ts');
const fxSrc = read('js/battle-effects.ts');
const uiSrc = read('js/battle-ui.ts');
const commonSrc = read('js/models-common.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// モデル生成側の輪に印が付き、戦闘配置で取り除ける
check('addAuraRing の輪に足元輪の印が付く',
  commonSrc.includes("ring.name = 'foot-aura-ring';")
  && commonSrc.includes('ring.userData.isFootAuraRing = true;'));
check('アクセント光輪にも足元輪の印が付く',
  commonSrc.includes("aura.name = 'character-accent-ring';\n    aura.userData.isFootAuraRing = true;"));
check('戦闘配置の除去関数が輪だけを取り除く(接地影は対象外)',
  sceneSrc.includes('function stripBattleFootRings(model: any): void {')
  && sceneSrc.includes('ud.isFootAuraRing || ud.equipmentAura')
  && !sceneSrc.includes("o.name === 'character-contact-shadow'"));
check('味方・敵・対戦モデルの配置で輪を取り除く',
  (sceneSrc.match(/stripBattleFootRings\(m\);/g) || []).length >= 2
  && sceneSrc.includes('stripBattleFootRings(model);'));
check('戦闘配置ではアクセント光輪を付けない(味方・敵・対戦・先読み)',
  !/enhanceCharacterModel\(m, \{[^}]*accentColor/.test(sceneSrc)
  && !/enhanceCharacterModel\(model, \{[^}]*accentColor/.test(sceneSrc));
check('アリーナ台の縁の輪が無い(台そのものは残る)',
  sceneSrc.includes('battleBgGroup.add(platform);')
  && !sceneSrc.includes('new THREE.TorusGeometry(3.5, 0.035, 8, 48)'));

// 状態・予兆の足元輪
check('コマンドターンリングは出ない(入口だけ残る)',
  fxSrc.includes('commandTurnRing.visible = false;')
  && !fxSrc.includes('new THREE.RingGeometry(0.46, 0.56, 32)'));
check('敵の危険予兆リングは出ない(入口だけ残る)',
  fxSrc.includes('function spawnEnemyWarningRingFX(enemyMesh: BattleObject3DLike): void {\n  void enemyMesh;'));
check('ボスための輪は出ず、咆哮判定の記録だけ残る',
  fxSrc.includes('mesh.userData.bossChargeGlowAt = battleNow();')
  && !fxSrc.includes('new THREE.TorusGeometry(0.55, 0.05, 8, 32)'));
check('桜餅バフは金の輪が無く桜粒だけ残る',
  !fxSrc.includes('new THREE.TorusGeometry(B.aura.ringRadius, 0.018, 8, 36)')
  && fxSrc.includes('petal.userData.isSakuramochiAuraPetal = true;'));
check('ため中は足元の輪が無く殻と集まる粒が残る',
  !fxSrc.includes('new THREE.RingGeometry(0.50, 0.82, 32)')
  && !fxSrc.includes('new THREE.RingGeometry(0.56, 0.72, 32)')
  && fxSrc.includes('g.shell.material.opacity = (0.12 + pulse * 0.12) * glowEnv * fadeEnv;'));
check('かばう/反撃は足元の輪が無く正面の盾と縁が残る',
  !fxSrc.includes('group, shield, rim, ring, kind,')
  && fxSrc.includes('group, shield, rim, kind,')
  && fxSrc.includes('g.rim.material.opacity = (0.6 + pulse * 0.2) * stanceEnv + flash * 0.3;'));

// 盾マークは実行中だけ
check('盾マークは守る実行中だけ出す',
  // 2026/12/25 周V: 決着後(battleEndSettled)も出さない条件が加わった
  sceneSrc.includes('const show = !!entity.defending && (entity.hp ?? 1) > 0')
  && sceneSrc.includes('!(model.userData && model.userData.battleEndSettled)')
  && sceneSrc.includes('&& !!(window as any).isBattleResolving;'));
check('ラウンド開始で defending を消した直後に描き直す',
  uiSrc.includes('window.getAllFighters().forEach((f: Fighter) => { f.defending = false; });')
  && /f\.defending = false; \}\);\n(?:.*\n){0,4}?.*updateAllyHpList\(\);/.test(uiSrc));
check('コマンド選択の番が移るたびに描き直す',
  /activeFighter = f;\n(?:.*\n){0,3}?.*updateAllyHpList\(\);/.test(uiSrc));
check('カード側の「ぼうぎょ中」バッジは残る',
  uiSrc.includes('ぼうぎょ中') || read('js/online-room.ts').includes('ぼうぎょ中'));

if (failed) { console.error(`\n${failed}件失敗`); process.exit(1); }
console.log('\n全件合格');
