// 2026/12/24 リリース前チェック4周目(モーション・見た目・ボス)の回帰固定。
// 数値・判定・報酬・解放・セーブ形式は変えず、復帰/表示/文言だけ直した分。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const battleScene = read('js/battle-scene.ts');
const battleEffects = read('js/battle-effects.ts');
const battleUi = read('js/battle-ui.ts');
const foodMonsters = read('js/models-food-monsters.ts');
const foodGlb = read('js/models-food-glb.ts');
const villagers = read('js/models-villagers.ts');
const config = read('js/config.ts');
const enemyTypes = read('js/models-enemy-types.ts');
const pkg = read('package.json');

// 1. 第2形態の拡大・再着色はモデル再配置でも付け直す(二重適用は防ぐ)
ok(battleScene.includes('const phase2Cfg = e.isPhase2'), '再配置時に第2形態設定を引く');
ok(battleScene.includes('bScale *= (phase2Cfg.scaleMult || 1)'), '再配置時に第2形態の拡大を掛ける');
ok(battleScene.includes('m.userData.phase2 = true'), '再配置時に覚醒の印を付け直す');
ok(battleEffects.includes('const phase2VisualApplied = !!mesh.userData.phase2'),
  '発動直後の二重拡大・二重再着色を防ぐ');
ok(battleEffects.includes('const newScale = phase2VisualApplied ? oldScale'),
  '拡大済みなら跳ねる演出だけ今の大きさ基準');

// 2. かばう飛び出し中の再配置で coverAnim を引き継ぐ(瞬間移動しない)
ok(battleScene.includes('const carryByOwner = new Map'), '再配置前に coverAnim を控える');
ok(battleScene.includes('reattachCarried(m, f)'), '味方の新モデルへかばうを引き継ぐ');
ok(battleScene.includes('reattachCarried(m, e)'), '敵の新モデルへかばうを引き継ぐ');
ok(battleScene.includes('a.fromX = m.userData.baseX'), '始点は新しい定位置へ寄せる');

// 3. 食中毒ゲームオーバーでも味方が倒れる演出を出す
ok(battleUi.includes('wasAliveByFighter.set(f, f.hp > 0)'), '食中毒ゲームオーバーで生存味方を控える');
ok(battleUi.includes('window.triggerFaintEffect(m)'), 'ひんし演出を出す');

// 4. 無限の島ボス戦で boss18 が鳴る
ok(battleUi.includes('(enemy as any).isInfiniteBoss'), '無限の島ボスのBGM分岐がある');
ok(battleUi.includes('window.getBossBgm(18)'), 'boss18 を流す');
ok(config.includes("boss18:"), 'boss18 が登録済み');

// 5. パンプキンナイト待機は崩れる後半を切り取る
ok(foodMonsters.includes("idleRange: [0, 0.83]"), 'パンプキン待機は前半だけ');
ok(foodMonsters.includes('THREE.AnimationUtils.subclip'), '待機クリップを切り取る');
// GLB実測: pose1 は1.667秒で後半が崩れる
const glb = fs.readFileSync(path.join(root, 'images/models/boss-library/pumpkin-knight.glb'));
const jsonLen = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.slice(20, 20 + jsonLen).toString());
const pose = (gltf.animations || []).find((a) => a.name === 'pumpkin pose1');
let poseDur = 0;
for (const s of pose.samplers) poseDur = Math.max(poseDur, gltf.accessors[s.input].max[0]);
ok(poseDur > 1.6 && poseDur < 1.75, 'pose1 実測1.667秒(切り取り前提)');
ok(0.83 < poseDur, '切り取り範囲はクリップ内');

// 6. 素材ボス7体の足元補正(大きさ不変・接地のみ)
for (const v of [
  'visualSize: [1.25, 1.79, 0.8, 0.00]',   // ジンジャー
  'visualSize: [1.03, 1.69, 0.9, -0.09]',  // ぷかぷかいか
  'visualSize: [3.92, 2.33, 3.13, -0.02, 0.27]', // クラーケン
  'visualSize: [2.07, 1.75, 1.0, 0.01]',   // ブリトー
  'visualSize: [2.96, 1.69, 1.05, 0.00]',  // まるパン
  'visualSize: [3.66, 1.68, 1.72, -0.01]', // バーガー
  'visualSize: [3.13, 2.31, 1.54, -0.16]', // パンプキン
]) ok(foodMonsters.includes(v), '足元補正 ' + v);

// 7. かがみもちさま背景板は影も落とさない
ok(foodGlb.includes("o.visible = false; o.castShadow = false;"), '背景板メッシュを外す');
ok(foodGlb.includes('o.geometry.groups = o.geometry.groups.filter'), '複数材質は該当グループを落とす');

// 8. female-a 村人の沈み補正
ok(villagers.includes("if (key === 'female-a') root.position.y += targetHeight * 0.067"),
  'female-a だけ持ち上げる');

// 9. ボス待機スタイル未登録4体
for (const n of ['あおカニ大王', 'おこげ龍', 'ロックゴーレム', 'ムキムキマン']) {
  ok(battleEffects.includes(`'${n}':`), 'ボス待機スタイル ' + n);
}

// 10. 戦闘中セリフ未登録13体
for (const n of ['毒きのこ', 'カニ衛兵隊長・壱', 'カニ衛兵隊長・弐', 'カニ衛兵隊長・参',
  'ムキムキマン', 'あおカニ大王', 'おこげ龍', 'ロックゴーレム',
  'でかプリン', 'カビ寿司職人', 'れいぞうこの魔神', 'カビの皇帝', '海苔塩ポセイドン']) {
  ok(config.includes(`'${n}': {`), '戦闘中セリフ ' + n);
}

// 11. ムキムキマン必殺は拳(パン棍棒ではない)。styleは同じsmash
ok(enemyTypes.includes("moveName: 'ムキムキパンチ', ultimateMotion: 'fist'"), 'ムキムキ必殺は拳');
ok(battleEffects.includes("fist:         { style: 'smash'"), 'fist は smash');
ok(battleEffects.includes("breadclub:    { style: 'smash'"), 'breadclub も smash(タイミング不変)');

// 12. 毒きのこの図鑑ホームステージは12(表示だけ)。ステージ8説明は現ボス
ok(config.includes('MONSTER_HOME_STAGE_EXTRA: Record<number, number> = { 5: 12,'), '毒きのこ図鑑表示はステージ12');
ok(config.includes('まるパンファイターが 拳を 構えて 待っている'), 'ステージ8説明が現ボス');
ok(!config.includes('ねむる将軍を、おこさぬように'), '旧ボス前提の説明が残っていない');

// 前提の維持
ok(!foodMonsters.includes('matchaSwirl'), '抹茶ロールの渦後付けが無い');
ok(read('js/models-name-fix.ts').includes('0xff5c8a') || read('js/models-name-fix-big.ts').includes('0xff5c8a')
  || config.includes('0xff5c8a') || battleEffects.includes('0xff5c8a'), 'ダークモンブランの目はピンク');
ok(pkg.includes('test_loop4_motion_visual_boss_1224.js'), 'package.jsonのテスト一覧に登録済み');

console.log(`\n結果: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
