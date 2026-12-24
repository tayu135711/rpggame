/*
  周AF: ステージ10〜17終盤・試練・ボスラッシュ・アリーナの状態遷移点検
  - 裏ボス(おこげ龍/ロックゴーレム)再戦の短い2行
  - ステージ17石像を全部読んだときの表示(既読会話でも件数を出す)
  - ボスラッシュ開始/終了/出現失敗の二重・残留ガード、節目記録の重複除去
  - ステージ11/12クリア済み旧セーブの次ステージ解放補完
  - アリーナ家具抽選が到達・解放済みだけであることの再確認
  実行方法: node test/test_audit_af_late_state_1225.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const story = read('js/story.ts');
const battleUi = read('js/battle-ui.ts');
const maze1416 = read('js/maze-stage14-16.ts');
const bossRush = read('js/boss-rush.ts');
const islandStage = read('js/island-stage.ts');
const onlineHub = read('js/online-hub.ts');
const mainTs = read('js/main.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

console.log('\n[裏ボス再戦セリフ]');
check('おこげ龍の再戦2行がある',
  story.includes("dragon: [")
  && story.includes("{ name: 'おこげ龍', text: 'また来たか。われとのうねり、忘れられなかったようだな。' }")
  && story.includes("{ name: 'あなた', text: 'もう一度、本気でいきます！' }"));
check('ロックゴーレムの再戦2行がある',
  story.includes("golem: [")
  && story.includes("{ name: 'ロックゴーレム', text: '……また来たのか。森の番人は、今日も眠らない。' }")
  && story.includes("{ name: 'あなた', text: 'お手合わせ、お願いします！' }"));
check('裏ボス再戦セリフ取得関数を公開する',
  story.includes('function getHiddenBossRematchLines')
  && story.includes('window.getHiddenBossRematchLines = getHiddenBossRematchLines;'));
check('戦闘側が裏ボスを通常ボスの再戦セリフで代用しない',
  battleUi.includes('getHiddenBossRematchLines')
  && !battleUi.includes('&& !isDragonBoss && !isGolemBoss && !(enemy as any).isBossRush'));
check('裏ボス撃破フラグだけの旧セーブでも再戦扱いになる',
  battleUi.includes('window.storyFlags?.dragonKingDefeated')
  && battleUi.includes('window.storyFlags?.stoneGolemDefeated')
  && battleUi.includes('defeatCount = Math.max(defeatCount, 1);'));
check('再戦会話の後は既存の終了処理で向き・姿勢を戦闘待機へ戻す',
  battleUi.includes("dialogueBox.classList.remove('boss-talk');\n                finishIntro();"));

console.log('\n[ステージ17石像・松明・門前案内]');
check('石像は15体(ステージ11追加後)で既読フラグ番号を保つ',
  maze1416.includes('const bossStages = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16];')
  && maze1416.includes('const flagIndex = stageNo === 11 ? bossStages.length - 1'));
check('封印松明は8対16本',
  maze1416.includes('for (let i = 0; i < 8; i++)')
  && maze1416.includes('spawnStage17SealingTorch(-halfW + 0.7, z);')
  && maze1416.includes('spawnStage17SealingTorch(halfW - 0.7, z);'));
check('全読み会話が既読でも最後の1体の件数トーストを出す',
  maze1416.includes('!flags.stage17StatueAllRead'));
check('門前長丁場案内は回復薬1〜11個のときだけ',
  mainTs.includes('💊 菌王は長丁場。回復薬は多めが安心'));

console.log('\n[ボスラッシュ状態遷移]');
check('挑戦中の再開始で連勝・台帳を初期化しない',
  bossRush.includes('if (!isBossRushUnlocked() || bossRushRun.active) return;'));
check('終了済み挑戦の制覇締めを繰り返さない',
  bossRush.includes('if (!bossRushRun.active) return;')
  && !bossRush.includes("if (!bossRushRun.active && reason !== 'clear') return;"));
check('ボス出現に失敗したら挑戦を締めて島へ戻す',
  bossRush.includes('function failBossRushSpawn()')
  && bossRush.includes("finishBossRushRun('interrupt');")
  && bossRush.includes('openIslandOverlay()'));
{
  const sandbox = {
    console,
    performance: { now: () => 0 },
    document: { getElementById: () => null },
    THREE: {},
    window: null,
    setTimeout: () => 0,
    clearTimeout: () => {},
  };
  sandbox.window = sandbox;
  sandbox.window.ENEMY_TYPES = [];
  sandbox.window.coins = 0;
  sandbox.window.playerEquipInventory = [];
  sandbox.saveGame = () => {};
  sandbox.isStageCleared = () => true;
  vm.createContext(sandbox);
  vm.runInContext(transformSync('boss-rush.ts', bossRush).code, sandbox);
  sandbox.window.restoreBossRushSaveState({
    bestStreak: 15, cleared: false, claimedMilestones: [15, 5, 5, 10, 7],
  });
  check('節目記録の重複を除き昇順にそろえる',
    JSON.stringify(sandbox.window.getBossRushRecord().claimedMilestones) === '[5,10,15]',
    JSON.stringify(sandbox.window.getBossRushRecord().claimedMilestones));
}

console.log('\n[終盤ステージ解放補完]');
check('ステージ11・12クリア済みでも次ステージ解放を補う',
  islandStage.includes('for (let no = 11; no <= 16; no++)'));

console.log('\n[アリーナ家具抽選]');
check('家具抽選は隠し・図鑑・無限と未到達節目を除く',
  onlineHub.includes("d.source !== 'dex' && d.source !== 'infinite' && d.source !== 'hidden'")
  && onlineHub.includes('(!d.unlockStage || stageReached(d.unlockStage))'));

console.log(`\ntest_audit_af_late_state_1225: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
