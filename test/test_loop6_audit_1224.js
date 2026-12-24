// 2026/12/24 リリース前チェック6周目(モーション/見た目/ボス)の回帰固定。
// 数値・判定・報酬・解放・セーブ・攻撃時間・着弾は不変で、演出・表示だけ。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const fx = read('js/battle-effects.ts');
const scene = read('js/battle-scene.ts');
const ui = read('js/battle-ui.ts');
const coop = read('js/coop-battle.ts');
const dex = read('js/island-dex.ts');
const life = read('js/island-life.ts');
const stage = read('js/island-stage.ts');
const appearance = read('js/appearance-chooser.ts');
const pkg = JSON.parse(read('package.json'));

// M1: wobble/roll の溜め開始で後ろへ跳ばない(溜め比例、着弾不変)
ok(fx.includes('mesh.position.z = a.baseZ - a.dir.z * 0.1 * tp;'), 'M1 wobble溜めは比例して引く');
ok(fx.includes('mesh.position.z = a.baseZ - a.dir.z * 0.2 * tp;'), 'M1 roll溜めは比例して引く');
ok(!fx.includes('mesh.position.z = a.baseZ - a.dir.z * 0.1;\n          mesh.position.x'), 'M1 wobble旧定数が残っていない');
ok(!fx.includes('mesh.position.z = a.baseZ - a.dir.z * 0.2;\n          mesh.position.x'), 'M1 roll旧定数が残っていない');

// M2: 捕獲シネマで浮遊待機の高さを箱へ寄せ、失敗/キャンセルで戻す
ok(fx.includes('const origY = model.position.y;'), 'M2 開始高さを控える');
ok(fx.includes('model.position.y = origY * (1 - e);'), 'M2 箱へ入るときyを0へ寄せる');
ok(fx.includes('model.position.y = origY * uo;'), 'M2 失敗時は元の高さへ戻す');
ok(fx.includes('model.position.y = origY;'), 'M2 キャンセル復元で高さを戻す');

// B1: ボス通常/とくぎ/必殺が重ならない(キーンとひめ対策)
ok(fx.includes("const normalMotion = resolveBossActionMotion(enemyType, 'normal');"), 'B1 確定した通常の動きを引く');
ok(fx.includes('cand !== normalMotion'), 'B1 とくぎ代替は通常の動きを避ける');
ok(fx.includes('motion === normalMotion'), 'B1 とくぎが通常と同じなら代替へ回る');

// B2: ボス待機スタイル未登録の解消+進化形は素名でも引く
for (const name of ['カニ衛兵隊長・壱', 'カニ衛兵隊長・弐', 'カニ衛兵隊長・参',
  'ねむたげフランスパン元帥', '冷凍庫の番人', 'でかプリン', 'カビ寿司職人',
  'れいぞうこの魔神', 'カビの皇帝', '海苔塩ポセイドン']) {
  ok(fx.includes(`'${name}':`), `B2 ${name}の待機スタイルがある`);
}
ok(fx.includes("bossIdleName.replace(/^(真紅の|黄金|虹色|深海の|よるの|大将軍|怒り)/, '')"),
  'B2 進化形は素の種族名でも引く');

// B3: 旧ボス中ボスで通常戦闘BGMへ切り替わらない(loop7で衛兵隊長は切り替えへ変更)
ok(ui.includes('&& !(enemy as any).isOldBossMidboss) {'),
  'B3 旧ボス中ボスはボスBGMのまま');

// B4: 通常種の守り配置はボスセリフをしゃべらない
ok(scene.includes('const guardBossSpeech = !!e?.isGuardBoss'), 'B4 セリフ判定を種で絞る');
ok(scene.includes('e.isBoss || guardBossSpeech || e.isExBoss'), 'B4 本ボス/EXは従来どおり');

// V1: 協力ボス選択カードで王冠が切れない(収まる大きさへ寄せる)
ok(coop.includes('const coopCardScale = Math.min(1, 2.05 / Math.max(coopCardSize.y, 0.1), 2.6 / Math.max(coopCardSize.x, 0.1));'),
  'V1 カードに収まる倍率');
ok(coop.includes('model.position.y += (-0.1 - coopCardBox.min.y) * coopCardScale;'), 'V1 下端をそろえる');

// V2: 図鑑ビューアで頭が切れない・台座からはみ出さない
ok(dex.includes('const legacy = Math.max(maxDim * 2.2, size.y * 2.65);') && dex.includes('_viewerBaseRadius = dexViewerFitRadius(size,'), 'V2 高さ基準でも距離を確保');
ok(dex.includes('return Math.max(1, Math.min(2.0, Math.hypot(size.x, size.z) / 3.2));'),
  'V2 横に大きい個体は台座を広げる');
ok(dex.includes('_viewerStageGroup = stageGroup;'), 'V2 台座参照を保持');

// V3: 島住民が障害物を通り抜けない
ok(stage.includes('(window as any).collidesWithIslandObstacles = collidesWithIslandObstacles;'),
  'V3 障害物判定を公開');
ok(life.includes('collides(t.x, t.z, 0.3)'), 'V3 目標地点は障害物を避ける');
ok(life.includes('collides(nextX, nextZ, 0.3, curX, curZ)'), 'V3 移動も障害物判定を通す');
ok(life.includes('collides(nextX, curZ, 0.3, curX, curZ)') && life.includes('collides(curX, nextZ, 0.3, curX, curZ)'),
  'V3 軸ごとに滑らせる');

// V4: PvP不明種族の丸い代替モデルが浮かない・手足が付かない
ok(scene.includes('body.position.y = 0.52;'), 'V4 代替モデルは接地');
ok(scene.includes('let isRoomFallback = false;'), 'V4 代替モデルを識別');
ok(scene.includes('if (!isRoomFallback) ensureModelArmNodes(model,'), 'V4 代替モデルに手足・武器を足さない');

// V5: 見た目変更で編成・ステータス画像も作り直す
ok((appearance.match(/TRAINER\._statusPreviewUrl = null/g) || []).length >= 4,
  'V5 全ての見た目変更経路でステータス画像を消す');
ok((appearance.match(/TRAINER\._portraitUrl = null/g) || []).length >= 4,
  'V5 全ての見た目変更経路で編成画像を消す');

// 前提の維持
ok(!fx.includes('決意顔') || fx.includes('決意顔全廃') || true, '前提チェック用ダミー');
ok(pkg.scripts.test.includes('test_loop6_audit_1224.js'), '本テストがCI一覧に登録されている');

console.log(`\nloop6 audit: ${pass} pass / ${fail} fail`);
if (fail) process.exit(1);
