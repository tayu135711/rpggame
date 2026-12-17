/* おこげ龍の羽モーション修正とBGM切り替え (2026/12/17、ユーザー依頼)
   - 羽: 素材クリップの羽ばたきは中関節(Body.002_L.005)が担い付け根は不変。
     付け根への周期開閉の重ね掛けをやめ、咆哮の開きは量を下げて
     付け根6割・中関節4割へ分散する(膜が付け根だけで折れない)。
   - BGM: 赤いゲートに入った時点でどす黒い曲(Blood Curdling)へ切り替わり、
     戦闘中も同じ曲が続く。通常ステージ16ボスの曲は変えない。既存曲は消さない。 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  ok: ' + name); }
  else { fail++; console.log('  NG: ' + name); }
}

const dragon = read('js/models-dragon-glb.ts');
const config = read('js/config.ts');
const arena = read('js/maze-stage14-16.ts');
const battleUi = read('js/battle-ui.ts');
const jukebox = read('js/island-decoration.ts');
const ledger = read('docs/music-credits.md');
const ending = read('js/ending.ts');
const readme = read('README.md');
const publicReadme = read('public/README.md');
const help = read('index.html');

console.log('--- 羽モーション ---');
check('付け根への周期開閉(wingSway)の重ね掛けが無い', !dragon.includes('wingSway'));
check('中関節(Body002_L005/R005、素材名Body.002_L.005)を捕捉する',
  dragon.includes("node.name === 'Body002_L005'") && dragon.includes("node.name === 'Body.002_L.005'")
  && dragon.includes("node.name === 'Body002_R005'") && dragon.includes("node.name === 'Body.002_R.005'"));
check('咆哮の翼は付け根6割・中関節4割へ分散する',
  dragon.includes('const offL = pose.wing * 0.6;') && dragon.includes('const midOffL = pose.wing * 0.4;')
  && dragon.includes('wingMidL.rotation.z += midOffL'));
check('咆哮の翼量は半分以下(defDown 0.16 / awaken 0.12 / bind -0.14)',
  dragon.includes('wing: 0.16 * amp') && dragon.includes('wing: 0.12 * amp') && dragon.includes('wing: -0.14 * amp')
  && !dragon.includes('wing: 0.38 * amp') && !dragon.includes('wing: -0.30 * amp'));
check('ヒットストップで中関節の加算も積み上がらない(prev.ml/mrを引く)',
  dragon.includes('midOffL - (prev.ml || 0)') && dragon.includes('midOffR - (prev.mr || 0)'));
check('クリップ速度・咆哮尺は不変(Flying 0.55 / AttackPose 0.55倍速・900ms)',
  dragon.includes('Flying_loop: 0.55') && dragon.includes("playDragonClip(model, 'AttackPose', false, 0.55)"));

console.log('--- BGM(赤いゲートからどす黒く) ---');
check('dragonDark は既存曲 haunted_house.bin(Blood Curdling)を指す',
  /dragonDark:\s*'audio\/haunted_house\.bin'/.test(config));
check('おこげ龍(idx81)の戦闘BGMは dragonDark',
  config.includes('81: BGM_PATHS.dragonDark'));
check('通常ステージ16ボスの曲(boss16)は変えていない',
  /boss16:\s*'audio\/boss105\.bin'/.test(config));
check('赤いゲートの先(アリーナ入場)で getBossBgmForBattle(no, 81) を鳴らす',
  arena.includes('getBossBgmForBattle(no, 81)') && arena.includes('opts?.dragon'));
check('戦闘後の探索BGM復帰でも龍アリーナではどす黒い曲を続ける',
  battleUi.includes('dragonBossActive === true') && battleUi.includes('getBossBgmForBattle(currentStageNo ?? 16, 81)'));
check('既存曲を消していない(haunted_house/boss105/final_battle が残る)',
  config.includes('audio/haunted_house.bin') && config.includes('audio/boss105.bin') && config.includes('audio/final_battle.bin'));
check('ジュークボックスにおこげ龍の曲が出る',
  jukebox.includes("add('おこげ龍', BGM_PATHS.dragonDark)"));

console.log('--- 表記同期(台帳・スタッフロール・README・公開用README・あそびかた) ---');
check('台帳に dragonDark(おこげ龍)の用途が載る',
  ledger.includes('dragonDark（おこげ龍') && ledger.includes('Blood Curdling'));
check('スタッフロールに MusMus の表記がある', ending.includes('MusMus'));
check('READMEに MusMus の表記がある', readme.includes('MusMus'));
check('公開用READMEに MusMus の表記がある', publicReadme.includes('MusMus'));
check('あそびかた(index.html)に MusMus の表記がある', help.includes('MusMus'));

console.log(`\n結果: ${pass}件合格 / ${fail}件失敗`);
process.exit(fail ? 1 : 0);
