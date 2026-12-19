/*
  ステージ16裏ボス「おこげ龍」(龍GLB、2026/12/13) の回帰テスト
  - 赤いゲートの出現条件(ステージ16ボス宝箱の開封後・龍宝箱では出ない)
  - 強さが過去最強(実効HP・こうげきが既存最強格を上回る)
  - 2026/12/14 仲間化: 初回捕獲不可・再戦で捕獲可・龍のひげ飴の精は残る
  - GLB読み込み失敗時の手組みフォールバックと骨クローンの作法
  - クレジット表記(ライセンスのバージョンを書かない)
  実行方法: node test/test_dragon_hidden_boss.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' :: ' + detail : ''}`); }
}

console.log('== 裏ボスおこげ龍 ==');

const enemyTypes = read('js/models-enemy-types.ts');
const dragonModel = read('js/models-dragon-glb.ts');
const mazeGenerate = read('js/maze-generate.ts');
const mazeStage = read('js/maze-stage14-16.ts');
const battleCommands = read('js/battle-commands.ts');
const battleUi = read('js/battle-ui.ts');
const battleEffects = read('js/battle-effects.ts');
const battleScene = read('js/battle-scene.ts');
const indexHtml = read('index.html');
const sw = read('sw.js');

// --- 敵タイプと強さ ---
const dragonEntry = enemyTypes.match(/name: 'おこげ龍'[\s\S]*?speedBonus: 6 \}/);
check('敵タイプにおこげ龍がいる', !!dragonEntry);
const num = (re) => { const m = dragonEntry && dragonEntry[0].match(re); return m ? Number(m[1]) : NaN; };
const baseHp = num(/baseHp: (\d+)/);
const atk = num(/atk: (\d+)/);
// 実効値: HP = baseHp×7.7(BOSS_HP_MULT)×1.45(S16 bossHp)
//         こうげき = atk×1.6×1.5(S16 bossAtk)
const effHp = Math.round(baseHp * 7.7 * 1.45);
const effAtk = Math.round(atk * 1.6 * 1.5);
check(`実効HP ${effHp} が龍のひげ飴の精(約6476)・おにぎりロード(6000)を上回る`,
  effHp > 6476 && effHp > 6000);
check(`実効こうげき ${effAtk} が龍のひげ飴の精(約98)を上回る`, effAtk > 98);
check('捕獲可能(2026/12/14 仲間化。初回ロックは test_hidden_boss_companions で固定)',
  !!dragonEntry && !dragonEntry[0].includes('uncatchable: true'));
check('仲間化の土台(captureBaseHp)を持つ',
  !!dragonEntry && /captureBaseHp: \d+/.test(dragonEntry[0]));
// 2026/12/19: ステージ16本線ボスはわたあめおばけへ置き換え。龍のひげ飴の精の種族自体は残る
check('龍のひげ飴の精は削除されていない',
  enemyTypes.includes("name: '龍のひげ飴の精'") && mazeStage.includes("bossName: 'わたあめおばけ'"));

// --- ゲート出現条件 ---
check('ステージ16のボス宝箱開封で赤いゲートが出る',
  mazeGenerate.includes("currentStageNo === 16 && !(chest.id || '').includes('dragon')")
  && mazeGenerate.includes('spawnDragonGate'));
check('龍の宝箱ではゲートが再出現しない(専用ID)',
  battleCommands.includes("'stage16-dragon-boss-reward-chest'"));
check('ゲートの案内文「この先は強敵が待っています」がある',
  mazeStage.includes('この先は強敵が待っています'));
check('赤いゲート(kind=dragon)は赤い扉で描かれる',
  mazeGenerate.includes("isHiddenGate = kind === 'hidden' || kind === 'dragon'")
  && mazeGenerate.includes('color: 0xc0271b'));
check('龍ゲートは推奨レベル99を赤く警告表示する',
  mazeStage.includes("warning: '推奨レベル99'")
  && mazeStage.includes('推奨レベル99の強敵が待っています'));
check('ゲート出現中は自動帰還しない(任意の強敵)',
  mazeGenerate.includes('dragonGatePending'));
check('龍ゲートもゴゴゴ出現演出(条件は従来どおり)',
  mazeStage.includes('appear: true') && mazeStage.includes('ゴゴゴ…！ 奥に 赤いゲートが 現れた！'));
check('龍撃破の記録は storyFlags(セーブ移行不要)',
  battleCommands.includes('storyFlags.dragonKingDefeated'));

// --- GLBモデル ---
check('GLBファイルが同梱されている',
  fs.existsSync(path.join(root, 'images/models/dragon/dragon.glb')));
check('sw.jsプリキャッシュにGLBとモデルJSがある',
  sw.includes("'./images/models/dragon/dragon.glb'")
  && sw.includes("'./js/models-dragon-glb.js'"));
check('読み込み失敗時は手組みモデルに戻る',
  dragonModel.includes('dragonGlbFailed') && dragonModel.includes('buildDragonBeardCandySpirit'));
check('骨の張り替え複製(SkeletonUtils.clone相当)がある',
  dragonModel.includes('boneMap') && dragonModel.includes('new THREE.Skeleton'));
check('マテリアルを個体ごとにクローンする',
  dragonModel.includes('node.material.clone()'));
check('待機はFlying_loop・攻撃はAttack・必殺はAttackPose',
  dragonModel.includes("'Flying_loop'") && dragonModel.includes("'Attack'")
  && dragonModel.includes("'AttackPose'"));
check('MixerはbattleNowで進む(ヒットストップ同期)',
  dragonModel.includes('window.battleNow()'));
// 2026/12/16 ユーザー決定: 色候補3案からB案「焦げ黒×炎」に固定し、
// localStorage切り替えは除去した。期待値はB案の値だけを固定する
// (A案・C案の色が戻ったり切り替えが復活したら落とす)。
check('龍の色はB案「焦げ黒×炎」に固定されている',
  dragonModel.includes("label: '焦げ黒×炎'")
  && dragonModel.includes("'30,22,60': [92, 60, 46]")     // 胴体 焦げ茶黒
  && dragonModel.includes("'70,120,81': [255, 128, 52]")  // 腹 橙
  && dragonModel.includes("'113,193,131': [255, 70, 42]") // 翼膜・棘 炎色
  && dragonModel.includes("'237,147,122': [255, 216, 124]") // 頭部 薄い金(目は赤くしない)
  && !dragonModel.includes('[70, 54, 78]')   // A案は残さない
  && !dragonModel.includes('[52, 44, 84]')); // C案は残さない
check('色の切り替え(localStorage)は除去されている',
  !dragonModel.includes('kuutabi-dragon-color-candidate')
  && !dragonModel.includes('DRAGON_COLOR_CANDIDATE'));
check('自己発光0.64・roughness0.34で旧1.05の平坦な明るさに戻らない',
  dragonModel.includes('emissiveIntensity: 0.64, roughness: 0.34')
  && dragonModel.includes('m.emissiveIntensity = DRAGON_COLOR.emissiveIntensity')
  && dragonModel.includes('node.material.emissiveIntensity = DRAGON_COLOR.fallbackEmissiveIntensity')
  && !dragonModel.includes('m.emissiveIntensity = 1.05'));
check('手組みフォールバック色もB案に合わせている',
  dragonModel.includes('fallbackTint: [0.55, 0.38, 0.34]'));
check('同じ色替え絵をemissiveMapに使い一律色の自己発光で潰さない',
  dragonModel.includes('m.emissiveMap = recolored')
  && !dragonModel.includes('m.emissive.setHex(0x9a4420)'));
check('輪郭線の骨なし複製(bind poseの黒い塊)を付けない',
  dragonModel.includes('node.userData.skipCharacterPolish = true'));

// --- クレジット ---
const CREDIT = '"Low Poly Dragon" by bocdagla (https://bocdagla.itch.io/low-poly-dragon), CC BY. 大きさ・色などの改変あり';
check('クレジット画面に指定の1行がそのままある', indexHtml.includes(CREDIT));
check('公開用READMEにも同じクレジットがある', read('public/README.md').includes(CREDIT));
check('戦闘中は手組みモデルから差し替えない',
  dragonModel.includes('flushDragonPendingModels') && dragonModel.includes('if (inBattle) return;'));
check('ステージ16突入時に先読みする',
  mazeStage.includes('ステージ16突入時に龍GLBを先読みする'));
check('ライセンスのバージョンを書いていない',
  !/bocdagla[\s\S]{0,80}CC BY [0-9]/.test(indexHtml));


// --- 行動表(2026/12/13 仕様書) ---
check('必殺名は飴の大渦・天落とし(溜め→全体1.3倍+やけど)',
  enemyTypes.includes("ultimateName: '飴の大渦・天落とし'") && enemyTypes.includes("ultimateEffect: 'burn'"));
check('通常攻撃はうねる大龍の爪・のしかかり/属性とくぎは出ない',
  enemyTypes.includes("moveName: 'うねる大龍の爪'")
  && battleUi.includes('isDragonBossEnemy(e) ? 0 :')
  && battleUi.includes('!isDragonBossEnemy(e) && e.type.bodySlam'));
check('ブレス全体0.8倍+やけど・クールダウン2',
  battleUi.includes('飴色の炎ブレス') && battleUi.includes('dragonBaseDamage(e, 0.8)')
  && battleUi.includes('DRAGON_BREATH_CD = 2'));
check('飴の沈黙は最大2体・1ターン・クールダウン4',
  battleUi.includes('飴の沈黙') && battleUi.includes('slice(0, Math.min(2, shuffled.length))')
  && battleUi.includes('DRAGON_BIND_ROAR_CD = 4'));
check('飴の亀裂は全体ぼうぎょダウン×1.3・2ターン・クールダウン5',
  battleUi.includes('飴の亀裂') && battleUi.includes('mergeSharedBuffMultState(t.defBuffMult, t.defBuffTurns, 1.3, 2)')
  && battleUi.includes('DRAGON_DEF_ROAR_CD = 5'));
check('飴の逆鱗はHP1/3以下で攻撃×1.25・復活なし',
  battleUi.includes('おこげ龍の逆鱗に触れた') && battleUi.includes('e.hp <= e.maxHp / 3')
  && battleUi.includes('DRAGON_AWAKEN_ATK_MULT = 1.25'));
check('溜めはモーションで予告する(GroundToFly+頭を引く)',
  battleUi.includes('dragonCharge') && dragonModel.includes('dragonCharging')
  && dragonModel.includes("'GroundToFly'"));
check('GLB6種すべて使う(登場Walk/咆哮AttackPose/攻撃Attack/飛び上がりGroundToFly/待機Flying/着地Idle)',
  ['Walk_menacing_loop','AttackPose','Attack','GroundToFly','Flying_loop','Idle_loop']
    .every(c => dragonModel.includes(`'${c}'`)));
check('咆哮は頭と首の骨を動かす',
  dragonModel.includes('dragonHeadBone') && dragonModel.includes('dragonNeckBone'));
check('待機は息の上下がある', dragonModel.includes('待機の息'));

// --- 武器なし+技の溜め(2026/12/13 ユーザー指示) ---
check('素材・手組みとも武器なしの目印', dragonModel.includes('noHeldWeapon = true')
  && dragonModel.includes("bossSkillChargeKind = 'dragon'"));
check('常時武器を付けない', battleScene.includes("name === 'おこげ龍'") && battleScene.includes('weaponKind: null'));
check('必殺武器FXを召喚しない', battleEffects.includes('isNoWeaponBossMesh(mesh)) return;'));
check('斬撃の軌跡を出さない', battleEffects.includes('武器なしボスは斬撃の軌跡も出さない'));
check('必殺は構えで溜めてから攻撃(着弾798ms維持)', dragonModel.includes('dragonSkillChargeUntil = nowMs + 300')
  && dragonModel.includes("queue([['Attack', false, 1.02, 300]"));
check('ブレスは頭を引いて溜めながら飛び上がる', dragonModel.includes('dragonSkillChargeUntil = nowMs + 380')
  && battleUi.includes('skillCharge: true'));

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
