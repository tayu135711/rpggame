// みんなと対戦の4対4化テスト (2026/12/09 ユーザー決定: 相手の編成にも主人公を入れる)
// 自分だけ主人公+仲間3体の4体で相手が3体だけだった非対称を、両側4体にそろえる。
// 主人公のいない旧登録の相手とは、仲間だけの3対3で公平に戦う。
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

// 1. 登録編成に主人公が含まれる
check('編成登録に主人公を含める',
  /trainerNow \? \[trainerNow, \.\.\.partyNow\.slice\(0, 3\)\]/.test(hub));
check('登録スナップショットは最大4体まで残す',
  /snaps\.slice\(0, 4\)/.test(hub));
check('相手の編成は最大4体まで受け取る',
  /members: members\.slice\(0, 4\)/.test(hub));

// 2. 戦闘の味方編成が相手に合わせて対称になる
check('相手に主人公がいれば自分も主人公入りで戦う',
  /onlineArenaOpponentHasTrainer\(\)\s*\?\s*onlineArenaMyFighters\(\)/.test(hub));
check('相手が旧登録(仲間のみ)なら自分も仲間だけにする',
  /filter\(\(f: any\) => !f\.isTrainer\)/.test(hub));
check('getAllFighters/getPlayerFighters がアリーナ用の味方差し替えを返す',
  (party.match(/arenaBattleFighters/g) || []).length >= 2);
check('戦闘終了の復元で差し替えを外す',
  /arenaBattleFighters = null/.test(hub));

// 3. VS画面の表示が実際に戦う編成と合う
check('VS画面のLv合計は実際に戦う編成で合計する',
  /const myLevelTotal = myBattleFighters\.reduce/.test(hub));
check('相手の主人公カードは相手の名前で出す',
  /snap\.isTrainer \? `\$\{onlineArenaOpponentName/.test(hub));

// 4. 相手の主人公は主人公モデルで再現される
check('相手の主人公は主人公モデルで構築する',
  /buildHeroModel\(fighterLike\)/.test(hub));

console.log(`\nアリーナ4対4化テスト: ${passed}件 合格 / ${failed}件 不合格`);
process.exit(failed === 0 ? 0 : 1);
