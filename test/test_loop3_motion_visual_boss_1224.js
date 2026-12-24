// 2026/12/24 リリース前チェック3周目(モーション・見た目・ボス)の回帰固定。
// 数値・判定・報酬・解放・セーブ形式は変えず、表示/文言/復帰だけ直した分。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const battleEffects = read('js/battle-effects.ts');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const coop = read('js/coop-battle.ts');
const onlineRoom = read('js/online-room.ts');
const bossRush = read('js/boss-rush.ts');
const main = read('js/main.ts');
const battleScene = read('js/battle-scene.ts');
const behemoth = read('js/models-drowned-behemoth.ts');
const maze1416 = read('js/maze-stage14-16.ts');
const pkg = read('package.json');

// 1. 必殺武器FXは攻撃者モデルが作り直されたら終了する(旧位置で振り続けない)
ok(battleEffects.includes('const attackerWasListed'), '必殺武器FXが攻撃者の一覧所属を控える');
ok(battleEffects.includes('const attackerGone = attackerWasListed'), '攻撃者が一覧から消えたらFXを終える');
ok(battleEffects.includes('window.allyModels'), '味方モデル一覧は allyModels を見る');

// 2. 魔法のフォーク余韻終了は自分のシネマティックだけ片付ける
ok(battleEffects.includes('const forkCinematic = {'), 'フォークが自分のシネマティックを控える');
ok(battleEffects.includes('const forkOwnsCinematic = window.battleCinematic === forkCinematic'),
  '次行動のカメラ・バナー・FXを消さない');

// 3. ボスラッシュ進行表示は現在の敵名(菌王の形態変化に追随)
ok(bossRush.includes('bs.enemies.find'), 'ボスラッシュ表示が現在の敵名を優先する');
ok(battleEffects.includes('updateBossRushIndicator();\n  // 形態変化した個体だけ'),
  '形態変化時に進行表示を更新する');

// 4. イベント103・105もボス会話の見せ方と咆哮が付く
ok(battleUi.includes('stageNo === 103 || stageNo === 104 || stageNo === 105'),
  'isBossTalk に103・105が入る');

// 5. ボス会話の高さ測定から頭上マーカー(Sprite)を除く
ok(main.includes('obj.isMesh && obj.geometry'), '会話構図の箱はメッシュだけを測る');

// 6. 海苔塩ポセイドンにIdle実測寸法
ok(behemoth.includes('measuredSize = { width: 2.05, height: 2.58'),
  'ポセイドンに measuredSize がある');

// 7. PvP部屋表示は横幅上限1.65を下限で破らない
ok(battleScene.includes('rawSpan > 0.1 ? 1.65 / rawSpan : 1.05'),
  '部屋表示で横幅上限を再適用する');
// 数値固定: クラーケン(幅3.92)・バーガー(幅3.66)は上限内
ok(3.92 * Math.min(0.48, 1.65 / 3.92) <= 1.65 + 1e-9, 'クラーケン実効幅が1.65以内');
ok(3.66 * Math.min(0.48, 1.65 / 3.66) <= 1.65 + 1e-9, 'バーガー実効幅が1.65以内');

// 8. PvP必殺判定は進化形と ultimateName(龍)でも当たる
ok(onlineRoom.includes('model?.typeName'), 'PvP種族引きは素の種族名を使う');
ok(onlineRoom.includes('(pvpType.ultimateName || pvpType.moveName) === pvpSkill.name'),
  'PvP必殺判定は ultimateName でも当たる');

// 9. 仲間ボス必殺は協力・アリーナでも必殺モーション+武器召喚
ok(read('js/config.ts').includes('ultimateMotion?: string;'), 'SkillDefに必殺の印がある');
ok(battleCommands.includes('ultimateMotion: (fighter.typeRef as any).ultimateMotion'),
  '合成必殺技に ultimateMotion が付く');
ok(coop.includes('ultimateMotion: skill.ultimateMotion'), '協力イベントに必殺の印が載る');
ok(coop.includes('coopUltimateMotion') && coop.includes('spawnUltimateWeaponFX(model, coopUltimateMotion'),
  '協力再生で必殺モーションと武器召喚を出す');
ok(battleUi.includes('arenaUltimateMotion') && battleUi.includes('spawnUltimateWeaponFX(mesh, ultimateMotion'),
  'アリーナ敵でも必殺モーションと武器召喚を出す');

// 10. ステージ17石像の回想が現行ボスと合う(旧ボス文面が残っていない)
for (const old of ['羊羹の重い一撃', '棘だらけの王様', '溶岩のように熱い鉄板', '乾いた体に水を吸う', '細い飴の糸と、職人の技']) {
  ok(!maze1416.includes(old), `石像回想に旧文面「${old}」が残っていない`);
}
for (const cur of ['ジンジャーの香り', '深海から現れた大王の触手', '巻かれたトルティーヤ', '丸いパンと、重い左拳', 'かぼちゃの兜と、騎士の剣', 'ふわりと漂うわたあめの体']) {
  ok(maze1416.includes(cur), `石像回想が現行ボス「${cur}」と合う`);
}

// 11. 前提の維持
ok(!read('js/models-name-fix.ts').includes('matchaSwirl'), '抹茶ロールの渦後付けが無い');
ok(read('js/models-stage14-16.ts').includes('0xff5c8a'), 'ダークモンブランの目はピンク');
ok(pkg.includes('test_loop3_motion_visual_boss_1224.js'), 'package.jsonのテスト一覧に登録済み');

console.log(`\n結果: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
