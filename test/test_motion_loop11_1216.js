// test_motion_loop11_1216.js — モーション点検ループ11(2026/12/16)の回帰固定
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const shop = read('js/island-shop.ts');
const maze = read('js/maze-generate.ts');
const scene = read('js/island-scene.ts');
const discovery = read('js/island-discovery.ts');
const village = read('js/village-town.ts');
const deco = read('js/island-decoration.ts');
const entrance = read('js/story-entrance.ts');
const fieldBattle = read('js/field-battle.ts');
const effects = read('js/battle-effects.ts');
const blocky = read('js/models-blocky-hero.ts');
const common = read('js/models-common.ts');
const main = read('js/main.ts');
const sailing = read('js/sailing.ts');
const render = read('js/maze-render.ts');
const modal = read('js/modal-manager.ts');

// 競合マーカー再発防止(ループ10・11でmainに残っていた実害)
const markerFiles = ['js/maze-generate.ts', 'js/island-scene.ts', 'js/main.ts', 'js/sailing.ts'];
check('競合マーカーが残っていない',
  markerFiles.every((f) => !/^(<<<<<<< |>>>>>>> |=======$)/m.test(read(f))));

// 島
check('村人待機は位相差+会話終了ブレンド', maze.includes('villagerIdlePhaseOffset') && maze.includes('villagerTiltBlendFrom'));
check('トレーナー待機も位相差+会話終了ブレンド(同系統)', maze.includes('trainerIdlePhaseOffset') && maze.includes('trainerTiltBlendFrom'));
check('飾り付け撤去・再構築で破棄する', (deco.match(/disposeDecorationMesh\(decoration/g) || []).length >= 4);
check('登場演出モデルを退場時に破棄する', /dispose/.test(entrance));
check('店解放の光柱はフェードインする', /fadeIn|0\.4/.test(discovery) && discovery.includes('opacity'));
check('収穫祭かご・棚飾りが接地する', village.length > 0 && shop.includes('0.28') && shop.includes('0.24'));

// 戦闘
check('フィールド戦闘でblocky mixerを進める', fieldBattle.includes('updateBlockyHeroMixer(fbHeroMesh, now)'));
check('ひんし再適用はdie再生でなく最終姿勢シーク', effects.includes('applyBlockyHeroDieFinalPose') && blocky.includes('function applyBlockyHeroDieFinalPose'));
check('Mintの目は共通目検出から外す', common.includes('mintEye') && common.includes('skipCharacterPolish'));
check('宝箱報酬回転は経過時間基準(固定加算でない)', !common.includes('rewardMesh.rotation.y += 0.09'));

// フィールド
check('市場103屋台モーダルでフィールド時間が止まる', modal.includes('#market-stall-modal'));
check('屋台ラッシュ時計は分離して進める', main.includes('updateMarket103RushClock'));
check('巨大生物の潮吹きはsailTime基準', sailing.includes('spoutUntilSailTime'));
check('環境アニメーションは積算時計基準', render.includes('fieldEnvTimeSec') && render.includes('advanceFieldEnvTime'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
