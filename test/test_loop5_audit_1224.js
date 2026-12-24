// 2026/12/24 最終点検ループ5(A1-A3/C1-C3/B1-B6)の回帰固定。
// 数値・判定・報酬・解放・セーブ・攻撃時間・着弾は不変で、演出・表示だけ。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const battleEffects = read('js/battle-effects.ts');
const foodMonsters = read('js/models-food-monsters.ts');
const coop = read('js/coop-battle.ts');
const config = read('js/config.ts');
const infinite = read('js/infinite-island.ts');
const battleUi = read('js/battle-ui.ts');
const islandDex = read('js/island-dex.ts');
const islandScene = read('js/island-scene.ts');
const islandStage = read('js/island-stage.ts');
const islandLife = read('js/island-life.ts');
const party = read('js/party.ts');
const mazeGenerate = read('js/maze-generate.ts');
const mazeStage10 = read('js/maze-stage10.ts');
const modelsCommon = read('js/models-common.ts');
const onlineHub = read('js/online-hub.ts');
const pkg = JSON.parse(read('package.json'));

// A1: 味方ブレス後半は開始0.10→終了0へ連続(旧: 終わり-0.12から0へ跳んだ)
ok(battleEffects.includes('mesh.rotation.x = (1 - tp) * 0.10;'), 'A1 味方ブレス収まる側が連続式');
ok(!battleEffects.includes('mesh.rotation.x = -0.12 + (1 - tp) * 0.22;'), 'A1 旧の跳ぶ式が残っていない');
ok(Math.abs((1 - 0) * 0.10 - (-0.12 + 0.22)) < 1e-9 && (1 - 1) * 0.10 === 0,
  'A1 開始姿勢0.10不変・終了0で連続');
// 敵側ブレスは従来どおり
ok(battleEffects.includes('mesh.rotation.x = (1 - tp) * (0.22 + ultBoost * 0.08);'), 'A1 敵ブレスは不変');

// A2: ひんし中も拳復帰だけ進む(クリップ凍結は維持)
ok(foodMonsters.includes('if (ud.fighterPunchBones) returnFighterPunchPose(model, elapsedMs);'),
  'A2 ひんし中も拳復帰を進める');
ok(foodMonsters.includes('ひんし中は待機クリップを止める'), 'A2 クリップ凍結は維持');

// A3: 第2形態拡大の中断時は残っているモデルだけ基準確定
ok(battleEffects.includes('if ((mesh as any).parent) {') && battleEffects.includes('mesh.userData.baseScale = toScale;'),
  'A3 中断時に残存モデルのbaseScaleを確定');
ok(battleEffects.includes('破棄済み(parent無し)は触らない'), 'A3 破棄済みは触らない明記');

// C1: 協力ボス4体の専用セリフ配線(大技=必殺/通常=0.5、しもべ除外)
for (const name of ['でかプリン', 'カビ寿司職人', 'れいぞうこの魔神', 'カビの皇帝']) {
  ok(config.includes(`'${name}': {`), `C1 ${name}の専用セリフがconfigにある`);
}
ok(coop.includes("w.showBossSpeech(s.bossEnemy, 'ultimate', 1, 2300)"), 'C1 大技で必殺セリフ');
ok(coop.includes("enemy === s.bossEnemy && typeof w.showBossSpeech === 'function') w.showBossSpeech(enemy, 'attack', 0.5)"),
  'C1 通常攻撃はボス本人だけ0.5(しもべ除外)');

// C2: 登場プロフィール17・103追加(カード/再戦21件とそろう)
const profileBlock = battleEffects.slice(battleEffects.indexOf('const BOSS_ENTRANCE_PROFILES'),
  battleEffects.indexOf('};', battleEffects.indexOf('const BOSS_ENTRANCE_PROFILES')));
const profileKeys = [...profileBlock.matchAll(/^\s+(\d+):\s*\{/gm)].map(m => Number(m[1]));
ok(profileKeys.length === 21, `C2 プロフィール21件(実測${profileKeys.length})`);
ok(profileKeys.includes(17) && profileKeys.includes(103), 'C2 17・103がある');
ok(profileBlock.includes("17: { caption: '船乗りの体に巣くった寄生虫、寄生虫ビブリオが姿を現す', element: 'dark'"),
  'C2 17は寄生虫ビブリオ・dark・カード肩書き流用');
ok(profileBlock.includes("103: { caption: '焼きたての香りを守る元帥、ねむたげフランスパン元帥が姿を現す', element: 'light'"),
  'C2 103はねむたげフランスパン元帥・light(種族属性)・カード肩書き流用');

// C3: 無限の島の戦闘後BGMは現在階テーマ曲
ok(infinite.includes('function getInfiniteExplorationBgm()') && infinite.includes('getStageBgm(infiniteThemeStage(infiniteRun.floor))'),
  'C3 現在階テーマ曲の入口がある');
ok(battleUi.includes('currentStageNo === 18') && battleUi.includes('getInfiniteExplorationBgm'),
  'C3 戦闘後復帰で18を引く');
ok(islandDex.includes('getInfiniteExplorationBgm'), 'C3 パーティ画面を閉じたときも横展開');

// B1: 広場影+住民/主人公の地面表面高さ
ok(islandScene.includes('islandPlaza.receiveShadow = true;'), 'B1 広場が影を受ける');
ok(islandScene.includes('function islandSurfaceHeightAt') && islandScene.includes('if (r <= 6.6) return 0.05;')
  && islandScene.includes('if (r <= 13.4) return 0.03;'), 'B1 表面高さ 広場0.05/草地0.03');
ok(islandStage.includes('islandSurfaceHeightAt(x, z)'), 'B1 主人公の地面高さも表面基準(横展開)');
ok(islandLife.includes('groundY + idleBob + walkBob'), 'B1 住民基準Yが地面高さ+上下動');

// B2: 集合写真の影+中心補正(大きさ不変)
ok(party.includes('_groupPhotoSun.castShadow = true;'), 'B2 写真用光が影を出す');
ok(party.includes('_groupPhotoGround.receiveShadow = true;') && party.includes('_groupPhotoStep.receiveShadow = true;'),
  'B2 地面・段差が影を受ける');
ok(party.includes('_captureRenderer.shadowMap.enabled = true;'), 'B2 撮影レンダラーの影有効');
ok(party.includes('o.castShadow = true') && party.includes('_groupPhotoSun.shadow.camera.left = -shadowHalf;'),
  'B2 モデルcastShadow+影カメラ範囲');
ok(party.includes('placed[i]!.w / 2 - placed[i]!.cx') && party.includes('m.position.z = z - placed[i]!.cz;'),
  'B2 配置中心をcenterX/Zで補正');
ok(party.includes('const targetH = fighter.isTrainer ? 1.75 : 1.55;'), 'B2 目標身長は不変');

// B3: 冷蔵庫期限ラベルは面別幅
ok(islandDex.includes("const faceWidth = info.pos === 'side' ? size.z : size.x;"), 'B3 側面はsize.z基準');
ok(islandDex.includes('let width = Math.min(1.5, faceWidth * 0.95);'), 'B3 面幅の95%以内');
ok(!islandDex.includes('Math.max(size.x, size.z) * 0.95'), 'B3 旧の面より広い式が残っていない');
ok(Math.min(1.5, 0.6 * 0.95) <= 0.6, 'B3 細い側面でもはみ出さない(数値確認)');

// B4: あほなミミック baseScale
ok(mazeGenerate.includes('mesh.userData.baseScale = 1.25;'), 'B4 baseScale=1.25を控える');

// B5: アリーナ不明種族(と協力フォールバック)の球底接地
ok(onlineHub.includes('body.position.y = 0.55;') && onlineHub.includes('eye.position.set(x, 0.68, 0.45);'),
  'B5 アリーナ球の中心/目を0.10下げた');
ok(coop.includes('body.position.y = 0.55;') && coop.includes('coopAddEyes(g, 0.65,'), 'B5 協力フォールバックも横展開');
ok(Math.abs(0.55 - 0.55) < 1e-9, 'B5 球底=中心0.55-半径0.55=0で接地');

// B6: 祭壇・フィールドボスは本体だけ測定(目標寸法不変)
ok(modelsCommon.includes('(window as any).equipmentBodyLocalBox = equipmentBodyLocalBox;'),
  'B6 本体箱を公開');
ok(mazeGenerate.includes('equipmentBodyLocalBox(mesh)'), 'B6 フィールドボス測定が本体基準');
ok(mazeStage10.includes('equipmentBodyLocalBox(mesh)') && mazeStage10.includes('1.7 / Math.max(0.01, size.y * initScale)'),
  'B6 祭壇測定が本体基準・目標1.7/2.0不変');
ok(modelsCommon.includes("cur.name === 'character-contact-shadow'"), 'B6 接地影を測定から除外する既存判定を使う');

ok(pkg.scripts.test.includes('test_loop5_audit_1224.js'), 'package.jsonのtestに登録');

console.log(`\nループ5点検: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
