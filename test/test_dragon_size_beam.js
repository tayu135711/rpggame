/*
  おこげ龍の大きさ・見え方・ビーム口元の回帰テスト (2026/12/15 追加)
  実機感想: 龍が大きすぎて敵とコマンドを隠す / ビームは口から出る形に /
  レベルアップ画面でも龍が見えない。ロックチョコゴーレムはいい感じなので不変。
  原因:
   (1) 戦闘目標高さ5.0・幅6.8で、横カットで翼がコマンド側まで広がっていた。
   (2) 素材の素の寸法(高さ約10.4)を正規化しておらず、レベルアップ/図鑑/
       編成の撮影距離がカメラ遠面20を超えて龍が写らなかった。
   (3) ブレスの発射口が全キャラ共通で「体の中心・高さ1.05」固定だった。
  数値・攻撃時間・当たる瞬間は変えず、大きさと発射位置だけを直した。
*/
const fs = require('fs');
const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

const dragon = read('js/models-dragon-glb.ts');
const effects = read('js/battle-effects.ts');
const party = read('js/party.ts');
const maze = read('js/maze-generate.ts');
const golem = read('js/models-stone-golem.ts');
const scene = read('js/battle-scene.ts');

console.log('\n[dragon size] 戦闘・フィールドの大きさ');
const num = (src, name) => {
  const m = src.match(new RegExp(`const ${name} = ([\\d.]+);`));
  return m ? Number(m[1]) : null;
};
check('戦闘目標高さは3.4(旧5.0)', num(dragon, 'DRAGON_BATTLE_HEIGHT') === 3.4);
check('戦闘幅上限は4.6(旧6.8)', num(dragon, 'DRAGON_BATTLE_SPAN') === 4.6);
check('ゴーレム(2.6)より大きくおにぎりロード(4.3)より小さい',
  num(dragon, 'DRAGON_BATTLE_HEIGHT') > 2.6 && num(dragon, 'DRAGON_BATTLE_HEIGHT') < 4.3);
check('フィールドは高さ4.0・幅5.2(旧4.6/6.2)',
  maze.includes('isFieldDragonBoss ? 4.0 :') && maze.includes('isFieldDragonBoss ? 5.2 :'));
check('ロックチョコゴーレムの正規化高さ2.3は不変', num(golem, 'STONE_GOLEM_HEIGHT') === 2.3);
check('戦闘側の龍判定と目標高さの配線が残っている',
  scene.includes('window.DRAGON_BATTLE_HEIGHT || 3.4')
  && scene.includes('window.DRAGON_BATTLE_SPAN || 4.6'));

console.log('\n[dragon size] モデル正規化(レベルアップ/図鑑/編成で写る)');
check('正規化高さ DRAGON_MODEL_HEIGHT=2.3', num(dragon, 'DRAGON_MODEL_HEIGHT') === 2.3);
check('生成時に箱を測って正規化し中心を合わせる',
  dragon.includes('const rawBox = new THREE.Box3().setFromObject(inner);')
  && dragon.includes('const s = DRAGON_MODEL_HEIGHT / rawSize.y;')
  && dragon.includes('inner.position.set(-centerX * s, dragonBaseY, -centerZ * s);'));
check('待機の上下ゆれ・溜め・撃破は dragonBaseY 基準(正規化位置を上書きしない)',
  (dragon.match(/dragonBaseY/g) || []).length >= 6
  && !dragon.includes('ud.dragonInner.position.y = 0.35 + breath;')
  && !dragon.includes('ud.dragonInner.position.y = 0.85 + breath'));
check('撮影カメラの遠面は60(アイコン/ポートレートとも)',
  party.includes('new THREE.PerspectiveCamera(32, 1, 0.1, 60)')
  && party.includes('new THREE.PerspectiveCamera(28, 192 / 320, 0.1, 60)'));
check('手組み龍で撮影した画像はキャッシュに残さない(5経路)',
  // 2026/12/16 追随: 判定を isAssetFallbackCapture へ一般化し、
  // getPortraitIconUrl 経路も加わって5経路になった(龍の保護は維持)。
  party.includes('function isAssetFallbackCapture(model')
  && party.includes('ud.isDragonKing && ud.dragonFallback')
  && (party.match(/!isAssetFallbackCapture\(model\)/g) || []).length === 5);

console.log('\n[dragon beam] ビームは口から出る');
check('発射口の共通処理 breathMuzzlePosition がある',
  effects.includes('function breathMuzzlePosition(')
  && effects.includes('window.breathMuzzlePosition = breathMuzzlePosition;'));
check('龍は頭の骨の現在位置を口元にする',
  effects.includes('ud.dragonHeadBone')
  && effects.includes('head.getWorldPosition(p);'));
check('口元光と薙ぎ払いビームの両方が同じ発射口を使う',
  (effects.match(/breathMuzzlePosition\(mesh, dir/g) || []).length === 2);
check('他のキャラは従来どおり体の中心・高さ1.05',
  effects.includes('y: useBase ? 1.05 : mesh.position.y + 1.05'));
check('旧固定発射口(中心+0.5/+0.7の直書き)は残っていない',
  !effects.includes('mesh.position.x + ux * 0.5, mesh.position.y + 1.05')
  && !effects.includes('const muzzleY = 1.05;'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
