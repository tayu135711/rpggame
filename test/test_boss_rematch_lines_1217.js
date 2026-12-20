// test_boss_rematch_lines_1217.js — ボス再戦時の短いセリフ (2026/12/17)
// - 一度倒したボスへの再戦で、各ボス専用の「また来たか」系セリフが出る
// - 初回会話は繰り返さず、倒していない相手には出ない
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const story = read('js/story.ts');
const battleUi = read('js/battle-ui.ts');
const main = read('js/main.ts');

// 導入会話のある全ステージに再戦セリフがある
const introStages = [...story.matchAll(/stage(\d+)BossIntro:/g)].map((m) => Number(m[1]));
const rematchBlock = story.slice(story.indexOf('BOSS_REMATCH_LINES'), story.indexOf('function getBossRematchLines'));
const rematchStages = [...rematchBlock.matchAll(/^\s+(\d+): \[/gm)].map((m) => Number(m[1]));
check('導入会話のある全ボスに再戦セリフがある',
  introStages.every((n) => rematchStages.includes(n)),
  `intro=${introStages.join(',')} rematch=${rematchStages.join(',')}`);
check('再戦セリフは短い(各ボス2行)',
  (rematchBlock.match(/name: 'あなた'/g) || []).length === rematchStages.length);
check('主人公の返事に一人称が入っていない',
  !/name: 'あなた', text: '[^']*(ぼく|わたし|俺|私)/.test(rematchBlock));
check('getBossRematchLines が公開されている',
  story.includes('window.getBossRematchLines = getBossRematchLines'));
check('EXボス再戦セリフがある',
  story.includes('getExBossRematchLines') && story.includes('また来たか。怒りの姿で、迎え撃つぞ！'));
check('撃破記録があるときだけ再戦セリフを出す',
  // 2026/12/20: 記録は素の種族名で入るため、EXの「怒りの」を外した名前で引く
  battleUi.includes('loreBossDefeatCounts[rematchRecordName]') && battleUi.includes('defeatCount >= 1'));
check('再戦セリフは初回会話を繰り返さない経路(alreadySeen)で出す',
  battleUi.indexOf('getBossRematchLines') > battleUi.indexOf('if (alreadySeen)'));
check('再戦セリフのあとは通常の戦闘開始へ進む',
  battleUi.includes('window.showDialogue(rematchLines') && battleUi.includes('finishIntro();'));

check('ボスのフィールドでも再戦セリフを挟む(視点切り替えの演出つき)',
  main.includes('getBossRematchLines(currentStageNo)') && main.includes('startBossArenaDialogueStaging(boss, speakerNames)'));
check('フィールドで出した再戦セリフを戦闘で繰り返さない',
  main.includes('__rematchLineShownForStage') && battleUi.includes('gateAlreadyShowed'));

check('2回目以降の再戦は別の一言になる(毎回同じにしない)',
  story.includes('BOSS_REMATCH_ALT_LINES') && story.includes('defeatCount >= 2')
    && battleUi.includes('getBossRematchLines(stageNo, defeatCount)')
    && main.includes('getBossRematchLines(currentStageNo, defeatCount)'));

console.log(`\n結果: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
