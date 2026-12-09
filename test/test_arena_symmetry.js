// みんなと対戦の対称化テスト (2026/12/09 実機指摘: 自分だけ主人公+仲間3体の4体で、
// 相手は仲間3体だけだった。Lv合計表示も主人公込みで水増しされていた)
const fs = require('fs');
const path = require('path');

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? '\n         ' + detail : '')); }
}
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const party = read('js/party.ts');
const hub = read('js/online-hub.ts');

// 1. アリーナ戦闘中は仲間だけが味方になる差し替えがある
check('getAllFighters がアリーナ用の味方差し替えを返す',
  /arenaBattleFighters/.test(party) && /getAllFighters\(\)[\s\S]{0,600}arenaBattleFighters/.test(party));
check('getPlayerFighters(全滅判定)もアリーナ中は仲間だけ',
  /function getPlayerFighters\(\): Fighter\[\] \{[\s\S]{0,300}arenaBattleFighters/.test(party));

// 2. 戦闘開始で差し替えを設定し、終了時の復元で必ず外す
check('アリーナ戦闘開始で仲間だけの味方を設定する',
  /arenaBattleFighters = onlineArenaMyFighters\(\)/.test(hub));
check('戦闘終了の復元で差し替えを外す',
  /arenaBattleFighters = null/.test(hub));

// 3. VS画面の自分の編成とLv合計は仲間だけ(主人公を含めない)
check('onlineArenaMyFighters は仲間だけを返す',
  /function onlineArenaMyFighters\(\): any\[\] \{[\s\S]{0,400}partyNow\.slice\(0, 3\)/.test(hub));
check('VS画面の自分のカードは仲間だけ',
  /const fighters: any\[\] = onlineArenaMyFighters\(\);/.test(hub));
check('VS画面のLv合計は仲間だけの合計',
  /const myLevelTotal = onlineArenaMyFighters\(\)\.reduce/.test(hub));

console.log(`\nアリーナ対称化テスト: ${passed}件 合格 / ${failed}件 不合格`);
process.exit(failed === 0 ? 0 : 1);
