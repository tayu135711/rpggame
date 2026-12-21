/**
 * test/test_ex_library_color_1221.js — EX・進化形のライブラリ素材色 2026/12/21
 * ユーザー実機指摘「怒りのジンジャーブレッド将軍が真っピンク単色」への対応。
 * ライブラリ素材は素材そのまま: EX色違い・複製時明るさ倍率を付けない。
 * 数値・判定・報酬・解放条件・セーブ形式には触らない。
 * 実行方法: node test/test_ex_library_color_1221.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(label, ok) {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}`); }
}
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const maze = read('js/maze-generate.ts');
const stage10 = read('js/maze-stage10.ts');
const battle = read('js/battle-scene.ts');
const food = read('js/models-food-monsters.ts');
const config = read('js/config.ts');

console.log('== EX色違いはライブラリ素材へ付けない ==');
check('applyColorVariantToMeshに素材そのまま指定がある',
  maze.includes('respectLibraryAsIs: boolean = false'));
check('素材フラグ3種で除外する',
  maze.includes('ud.isFoodMonster || ud.isFoodGlb || ud.isMintMonster'));
check('未解放シルエット(0.95)は除外対象外',
  maze.includes('respectLibraryAsIs && intensity <= 0.7')
  && stage10.includes('applyColorVariantToMesh(mesh, 0x101018, 0x000000, 0.95)'));
check('フィールドEX配置が素材そのまま指定',
  stage10.includes('applyColorVariantToMesh(e.mesh, theme[0], theme[1], exIntensity, true)'));
check('祭壇の解放済み表示が素材そのまま指定',
  stage10.includes('applyColorVariantToMesh(mesh, theme[0], theme[1], k, true)'));
check('戦闘用モデルのEX色違いが素材そのまま指定',
  battle.includes('e.colorVariant.intensity, true)'));
check('戦闘側が呼ぶwindow公開がある',
  maze.includes('(window as any).applyColorVariantToMesh = applyColorVariantToMesh'));
check('鮮度・第2形態の状態表示は素材そのまま指定なし(従来どおり)',
  battle.includes('window.applyColorVariantToMesh(m, tint.colorHex, tint.emissiveHex, tint.intensity);'));

console.log('== EXライブラリボスは5体とも素材姿 ==');
for (const [idx, name] of [[90, 'ジンジャーブレッド将軍'], [91, 'ぷかぷかいか'],
  [92, 'クラーケン大王'], [93, 'ブリトーファイター'], [94, 'まるパンファイター']]) {
  check(`EX ${name} は素材ボスidx${idx}`,
    config.includes(`bossTypeIdx: ${idx}, name: '怒りの${name}'`)
    && food.includes(`'${name}': { build:`));
}

console.log('== 複製時の明るさ倍率・発光上書きが無い ==');
for (const s of ['[1.72, 1.60, 1.52]', '[1.16, 1.13, 1.11]', '[1.18, 1.14, 1.10]',
  'setRGB(3.2, 2.9, 2.5)', 'emissive.setRGB(0.17, 0.05, 0.045)']) {
  check(`food-monstersに ${s} が無い`, !food.includes(s));
}
check('ジンジャーの霧外しだけ残る', food.includes('m.fog = false'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
