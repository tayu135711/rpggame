// 2026/12/25 ループ8(モーション/見た目/ボス整合)の回帰固定。
// 数値・判定・報酬・解放・セーブ・攻撃時間・着弾は不変で、演出・表示だけ。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const fx = read('js/battle-effects.ts');
const scene = read('js/battle-scene.ts');
const camera = read('js/battle-camera.ts');
const maze1416 = read('js/maze-stage14-16.ts');
const mazeGen = read('js/maze-generate.ts');
const sailing = read('js/sailing.ts');
const dex = read('js/island-dex.ts');
const party = read('js/party.ts');
const blocky = read('js/models-blocky-hero.ts');
const appearance = read('js/appearance-chooser.ts');
const save = read('js/save.ts');
const pkg = JSON.parse(read('package.json'));

// A: 石像の素材到着差し替えで向きが反転しない
ok(maze1416.includes('buildStage17BossStatue(typeIdx, x, 0, false)'), 'A 石像差し替えは元のxを渡す');
ok(!maze1416.includes('buildStage17BossStatue(typeIdx, 0, 0, false)'), 'A x=0固定が残っていない');

// B: 主人公・仲間の画像キャッシュは3種まとめて破棄
ok(blocky.includes('trainer._portraitUrl = null; trainer._statusPreviewUrl = null;'), 'B blocky到着で編成・ステータスも破棄');
ok((blocky.match(/_statusPreviewUrl = null/g) || []).length >= 2, 'B blocky2経路とも破棄');
ok(appearance.includes('TRAINER._statusPreviewUrl = null; // loop8'), 'B モンスター形態でステータス破棄');
ok(save.includes('TRAINER._portraitUrl = null; TRAINER._statusPreviewUrl = null;'), 'B セーブ読み込みで3種破棄');
ok((party.match(/fighter\._portraitUrl = null; \/\/ loop8/g) || []).length === 3, 'B 専用装備・正規化3経路で編成画像破棄');

// C: アリーナ進化形ボスの大きさ
ok(scene.includes("'黄金おにぎりロード', '大将軍ココナッツ'"), 'C 進化形2体がアリーナ集合にある');
ok(scene.includes(".replace('大将軍ココナッツ', 'ココナッツ大将軍')"), 'C 大将軍ココナッツは素名で引く');
ok(scene.includes(".replace('黄金おにぎりロード', 'おにぎりロード')"), 'C 黄金おにぎりロードは素名で引く');
ok(scene.includes("libraryBossBaseName === 'おにぎりロード'"), 'C 巨大化判定は素名基準');

// D: ステージ3の目印・隠しはヤシの木
ok(sailing.includes('大きなヤシの木とジュースの旗'), 'D 航行画面ステージ3はヤシの木');
ok(!sailing.includes('大きなメロンとジュースの旗'), 'D メロン造形の文言が残っていない');
ok(mazeGen.includes('文言「ヤシの木をゆらす」に合わせ'), 'D 隠し木はヤシ葉+茶色い実');
ok(!mazeGen.includes('const melon = new THREE.Mesh('), 'D 緑の実(melon)が残っていない');

// E: 図鑑の自動回転は期限探し後に戻る
ok(dex.includes('_viewerAutoRotateBeforeExpiry'), 'E 期限探し前の値を控える');
ok((dex.match(/_viewerAutoRotate = _viewerAutoRotateBeforeExpiry;/g) || []).length === 2, 'E 閉じる/通常表示の両方で復元');
ok(dex.includes('_viewerAutoRotateBeforeExpiry = null; // loop8: 手で切り替えたら'), 'E 手動切替が新しい設定になる');

// F: 加算式モーションも非待機(待機復帰ブレンド)
for (const k of ['counterAnim', 'coverAnim', 'coverGatherAnim', 'chargeStartAnim', 'mimicAnim', 'bossSkillChargeAnim']) {
  ok(fx.includes(`!mesh.userData.${k}`), `F idleOnlyに${k}を含む`);
}

// G: かばう反撃は被弾反応を消費する
ok(fx.includes('かばう反撃は受け止めた被弾への返し'), 'G 被弾消費の意図が明記');
ok(fx.indexOf('if (mesh.userData.hitAnim) delete mesh.userData.hitAnim;')
  < fx.indexOf('triggerAttackMotion(mesh, { x: 0, z: isEnemy ? 1 : -1 }'),
  'G 反撃モーション開始前に被弾を消す');

// H: ボス撃破は踏み込み位置・向きから吸収する
ok(fx.includes('startX: mesh.position.x, startZ: mesh.position.z, startRotY: mesh.rotation.y || 0'), 'H 撃破開始姿勢を控える');
ok(fx.includes('(battleNow() - (da.holdStart || da.start)) / 420'), 'H 420msで吸収');
ok(fx.includes('while (rotDelta > Math.PI) rotDelta -= Math.PI * 2;'), 'H 向きは最短回転で補間');
ok(!fx.includes('mesh.rotation.y = mesh.userData.baseRotationY ?? 0;\n        mesh.position.x = bx;'), 'H 即時定位置書きが残っていない');

// I: resetAllAllyPosesは進行中モーションを切らない
ok(camera.includes('const poseMotionActive ='), 'I 進行中モーション判定がある');
ok(camera.includes('if (!poseMotionActive && m.userData.baseX !== undefined) m.position.x = m.userData.baseX;'), 'I 横位置はモーション中は戻さない');
ok(camera.includes('if (!poseMotionActive && m.rotation'), 'I 向きはモーション中は戻さない');

// J: テスト登録
ok(String(pkg.scripts.test).includes('test/test_loop8_audit_1225.js'), 'J CIチェーンに登録');
ok(pkg.scripts['test:loop8-audit'] === 'node test/test_loop8_audit_1225.js', 'J 個別スクリプト登録');

console.log(`\nloop8 audit: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
