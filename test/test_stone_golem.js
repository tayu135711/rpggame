/*
  裏ボス「ロックゴーレム」(Stone Golem GLB、2026/12/13) の回帰テスト
  - マロンライダー撃破→金の宝箱と赤いゲートが同時(ゴゴゴ出現演出・推奨レベル99を赤く警告)
  - 先読みが間に合わない・失敗したときは手組みモデル(戦闘中に差し替えない)
  - 2026/12/14 仲間化: 初回捕獲不可・再戦で捕獲可、図鑑の分母は71種
  - クレジット表記(ゲーム内・README・LICENSES.md、CC BY 4.0)
  - GLB本体はプリキャッシュに入れない(実行時キャッシュ)
  実行方法: node test/test_stone_golem.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const models = read('js/models-stone-golem.ts');
const enemyTypes = read('js/models-enemy-types.ts');
const stage12 = read('js/maze-stage12.ts');
const mazeGenerate = read('js/maze-generate.ts');
const main = read('js/main.ts');
const confirmDialog = read('js/confirm-dialog.ts');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const story = read('js/story.ts');
const lore = read('js/monster-lore.ts');
const ending = read('js/ending.ts');
const indexHtml = read('index.html');
const readme = read('README.md');
const publicReadme = read('public/README.md');
const licenses = read('LICENSES.md');
const sw = read('sw.js');
const srcMain = read('src/main.ts');
const modelsCommon = read('js/models-common.ts');
const battleEffects = read('js/battle-effects.ts');
const battleScene = read('js/battle-scene.ts');
const battleUiSrc = battleUi;

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('== 裏ボス ロックゴーレム ==');

// --- 1. GLB素材とアニメーション ---
const glbPath = path.join(root, 'images/models/stone-golem/stone-golem.glb');
check('GLBファイルがある', fs.existsSync(glbPath));
if (fs.existsSync(glbPath)) {
  const buf = fs.readFileSync(glbPath);
  check('GLBマジックが正しい', buf.toString('ascii', 0, 4) === 'glTF');
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  const anims = (gltf.animations || []).map((a) => a.name);
  ['Idle', 'Walk', 'Run', 'Attack', 'Roar', 'Die'].forEach((clip) => {
    check(`アニメーション ${clip} がある`, anims.includes(clip), anims.join(','));
  });
  check('骨(skin)がある', (gltf.skins || []).length >= 1 && gltf.skins[0].joints.length >= 30);
  check('GLB埋め込みクレジットがCC BY 4.0', /vinish\.dev/.test(gltf.asset.copyright || '') && /CC BY 4\.0/.test(gltf.asset.copyright || ''));
}

// --- 2. 種族データ(強さ・捕獲・図鑑分母) ---
const golemLine = enemyTypes.split('\n').find((l) => l.includes("name: 'ロックゴーレム'")) || '';
check('ENEMY_TYPESにロックゴーレムがある', !!golemLine);
check('捕獲可能(2026/12/14 仲間化。初回ロックは test_hidden_boss_companions で固定)', !/uncatchable: true/.test(enemyTypes.slice(enemyTypes.indexOf("name: 'ロックゴーレム'"), enemyTypes.indexOf("name: 'ロックゴーレム'") + 400)));
const baseHp = Number((golemLine.match(/baseHp: (\d+)/) || [])[1]);
const atk = Number((golemLine.match(/atk: (\d+)/) || [])[1]);
// spawnBoss倍率: HP×7.7×ステージ12 bossHp1.40 / 攻撃×1.6×bossAtk1.50
const effHp = Math.round(baseHp * 7.7 * 1.40);
const effAtk = Math.round(atk * 1.6 * 1.50);
check('実効HPが裏ボス級(6500前後、かばう対処で勝てる水準)', effHp >= 6000 && effHp <= 7000, String(effHp));
check('実効攻撃が裏ボス級(110前後)', effAtk >= 100 && effAtk <= 125, String(effAtk));
check('必殺は既存機構(guardUp)の再利用', enemyTypes.includes("ultimateEffect: 'guardUp', selfDefBuffMult: 0.55"));
check('図鑑の設定文がある', lore.includes("'ロックゴーレム': ["));
check('設定は撃破フラグで開く', lore.includes("'ロックゴーレム': 'stoneGolemDefeated'"));

// --- 3. 赤いゲートと推奨レベル99の警告 ---
check('ゲート出現関数がある', stage12.includes('function spawnStoneGolemGate()'));
check('ゲートは赤い(hidden)', stage12.includes("kind: 'hidden'"));
check('ゲートに推奨レベル99の警告', stage12.includes("warning: '推奨レベル99'"));
check('ゲートは宝箱の奥(0,-10.5)', stage12.includes('spawnBossGate(0, -10.5,'));
check('表示レベル99', stage12.includes('displayLevel = 99'));
check('撃破時に宝箱と同時にゲート出現', battleCommands.includes('spawnStoneGolemGate') && battleCommands.includes('currentStageNo === 12') && battleCommands.includes('hiddenGateSpawned'));
check('宝箱開封時は保険のみ(二重出現防止)', mazeGenerate.includes('spawnStoneGolemGate') && stage12.includes("bossGate.kind === 'hidden') return"));
check('ゲート出現演出(せり上がり)', stage12.includes('appear: true') && mazeGenerate.includes('function bossGateAppearPose') && mazeGenerate.includes('function updateBossGateAppearance'));
check('出現演出は地鳴り音と画面揺れ', mazeGenerate.includes('SFX.collapse') && mazeGenerate.includes('triggerFieldRumble(2400)'));
check('出現演出中は近接確認を出さない', main.includes('!bossGate.appearing'));
check('宝箱を開ける前はゲートに入れない', stage12.includes('entryBlocked') && stage12.includes('hasUnopenedBossRewardChest') && main.includes('gate.entryBlocked'));
check('ゴゴゴの案内トースト', stage12.includes('ゴゴゴ…！ 奥に 赤いゲートが 現れた！'));
check('ゴーレム自身の宝箱ではゲートを出さない', mazeGenerate.includes("!(chest.id || '').includes('golem')"));
check('ゲート出現中は自動帰還しない', mazeGenerate.includes('golemGatePending'));
check('赤いゲートの描画(hidden/dragon)', mazeGenerate.includes("kind === 'hidden' || kind === 'dragon'"));
check('ゲート上の赤い警告ラベル', mazeGenerate.includes('hidden-gate-warning'));
check('bossArenaでもゲート近接確認', main.includes("bossGate.kind === 'hidden'"));
check('確認ダイアログの赤い警告行', confirmDialog.includes('opts.warning') && confirmDialog.includes('#e0261a'));
check('ゲート確認に警告を渡す', main.includes('warning: (gate as any).warning'));

// --- 4. 先読みと手組みフォールバック(戦闘中に差し替えない) ---
check('先読み関数がある', models.includes('function preloadStoneGolemGlb()'));
check('ボスの間に入った時点で先読み', stage12.includes('preloadStoneGolemGlb'));
check('間に合わなければ手組みモデル', models.includes('const fallback = buildStoneGolemFallback()'));
check('手組みモデルに素材到着待ちの目印', models.includes("fallback.userData.assetFallbackPending = 'golem'"));
check('読み込み失敗時も手組みのまま', models.includes('slot.failed = true'));
check('ため中はRoarで予告', models.includes("playStoneGolemClip(model, 'charge')"));
check('mixer更新の配線', modelsCommon.includes('updateStoneGolemMixer'));
check('読み込み順(index.html)', indexHtml.indexOf('models-stone-golem.ts') < indexHtml.indexOf('models-enemy-types.ts'));
check('読み込み順(src/main.ts)', srcMain.indexOf('models-stone-golem.ts') < srcMain.indexOf('models-enemy-types.ts'));
check('GLB本体はプリキャッシュに入れない', !sw.includes('stone-golem.glb'));
check('モデルJSはプリキャッシュに入れる', sw.includes('./js/models-stone-golem.js'));

// --- 5. 登場・勝利・専用宝箱 ---
check('登場セリフがある', story.includes('stage12GolemIntro'));
check('勝利セリフがある', story.includes('stage12GolemVictory'));
check('登場セリフの配線', battleUi.includes('getGolemIntroLines'));
check('勝利セリフの配線', battleCommands.includes('getGolemVictoryLines'));
check('専用宝箱ID', battleCommands.includes('stage12-golem-boss-reward-chest'));
check('撃破フラグを記録', battleCommands.includes('stoneGolemDefeated = true'));

// --- 5b. 色(暗い頂点カラーで黒く沈まない・青い発光を上書きしない) ---
check('岩肌の材質色を持ち上げる', models.includes("m.name === 'Fur'") && models.includes('setRGB(3.4, 3.1, 2.8)'));
check('苔の材質色を持ち上げる', models.includes('setRGB(2.4, 2.2, 2.6)'));
check('青い核の自己発光を残して強める', models.includes("m.name === 'Glow_Core'") && models.includes('setRGB(0.05, 0.75, 1.0)'));
check('青い結晶の自己発光を残して強める', models.includes("m.name === 'Crystal'") && models.includes('setRGB(0.02, 0.35, 0.55)'));
check('全材質を灰色の自己発光で上書きしない', !models.includes('setHex(0x39424a)'));
check('手組みモデルにも青い核がある', models.includes('0x0d8fc7'));

// --- 6. クレジット(CC BY 4.0) ---
const credit = '"Stone Golem" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0';
check('スタッフロールにクレジット', ending.includes(credit));
check('あそびかたにクレジット', indexHtml.includes(credit));
check('READMEにクレジット', readme.includes(credit));
check('公開用READMEにクレジット', publicReadme.includes(credit));
check('LICENSES.mdに作者・ライセンス・入手元・確認日',
  licenses.includes('vinish.dev') && licenses.includes('CC BY 4.0')
  && licenses.includes('https://vinish.dev/free-3d-models/') && licenses.includes('2026-12-13'));

// --- 7. 武器なし+技の溜め(2026/12/13 ユーザー指示) ---
check('素材・手組みとも武器なしの目印', (models.match(/noHeldWeapon = true/g) || []).length >= 2
  && (models.match(/bossSkillChargeKind = 'golem'/g) || []).length >= 2);
check('常時武器を付けない', battleScene.includes("opts.name === 'ロックゴーレム'") && battleScene.includes('weaponKind: null'));
check('必殺武器FXを召喚しない', battleEffects.includes('isNoWeaponBossMesh(mesh)) return;'));
check('斬撃の軌跡を出さない', battleEffects.includes('武器なしボスは斬撃の軌跡も出さない'));
check('技は咆哮で溜めてから攻撃', models.includes("playStoneGolemClip(model, 'charge')")
  && models.includes('golemSkillReleaseAt') && models.includes("playStoneGolemClip(model, 'attack', ud.golemSkillReleaseMs)"));
check('技の溜め判定(必殺・とくぎ)', battleEffects.includes('bossSkillCharge:') && battleUiSrc.includes('skillCharge: !!skill || useBodySlam'));

// --- 8. 勝利会話の既読フラグ(2026/12/24 周C点検) ---
// ゲートはマロンライダー撃破後にしか出ないため、既読フラグがステージ12ボスと
// 共通だとゴーレムの勝利会話は常に既読扱いで最後の一言に潰れる。龍と同じく専用にする。
check('ゴーレム勝利会話は専用の既読フラグ', battleCommands.includes("isGolemVictoryLines ? 'seenGolemVictory'"));
check('龍の勝利会話フラグも専用のまま', battleCommands.includes("isDragonVictoryLines ? 'seenDragonVictory'"));
check('ゴーレム勝利セリフ本体がある', story.includes('stage12GolemVictory'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
