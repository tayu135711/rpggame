// test_audit_n_online_1224.js — リリース前チェック周N(2026/12/24)
// オンライン/協力/対戦/部屋コード/みんなと対戦の表示と実判定の一致、
// 終了後の向き・姿勢・待機復帰。数値・判定・報酬・解放・セーブ形式は不変
// (ボット枠の上限は従来の仕様どおり4人分で、効いていなかった外し処理の修復)。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const coop = read('js/coop-battle.ts');
const room = read('js/online-room.ts');
const hub = read('js/online-hub.ts');
const pkg = JSON.parse(read('package.json'));
let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`); }
}

// 1. ボット枠: 人が増えて4人分を超えたら後ろのボットを外す
//    (coopBotSlotsAvailable は0で止まるため <0 判定は永遠に不成立だった)
check('ボット外しは合計人数で判定する',
  coop.includes('while (s.members.length + s.bots.length > COOP_MAX_SLOTS && s.bots.length)'));
check('成立しない <0 判定が残っていない',
  !coop.includes('coopBotSlotsAvailable(s.members.length, s.bots.length) < 0'));
check('ゲスト側の枠外ボット切り捨ては従来どおり(前提)',
  coop.includes('const cap = Math.max(0, COOP_MAX_SLOTS - Math.max(0, Math.floor(memberCount) || 0));'));

// 2. 部屋コード対戦を対戦中に閉じたら状態を初期化する
//    (残ると次の通常戦闘のリタイアが対戦扱いになり、戦闘BGMも残った)
const closeFn = room.slice(room.indexOf('function pvpClose()'), room.indexOf('function initOnlineRoom()'));
check('pvpClose は状態を初期化する', closeFn.includes('pvpReset();'));
check('対戦中に閉じたら島BGMへ戻す',
  closeFn.includes('const wasBattle = !!pvpBattleState && !pvpFinished;')
  && closeFn.includes('(window as any).BGM_PATHS.island'));
check('pvpReset は退出猶予タイマーを消す',
  room.includes('if (pvpLeftGraceTimer !== null) { window.clearTimeout(pvpLeftGraceTimer); pvpLeftGraceTimer = null; }'));
// 決着時に味方を待機姿勢へ戻す(倒れた味方は付け直される前提)
check('対戦決着で味方を待機へ戻す',
  room.includes('if (typeof (window as any).resetAllAllyPoses === \'function\') (window as any).resetAllAllyPoses();'));

// 3. 協力の参加キャラ表示は全快(スナップショット・開始時とも全快が前提)
check('参加スナップショットは全快(前提)',
  coop.includes('hp: Math.max(1, Math.round(f.maxHp || f.hp || 1))'));
check('参加キャラカードは全快表示',
  coop.includes('`HP ${Math.round(f.maxHp)}/${Math.round(f.maxHp)}'));
check('全快で戦う案内がある', coop.includes('あなたの参加キャラ（1体選ぶ・HP・MP全快）'));
check('回復を促す旧案内が残っていない', !coop.includes('島に戻って仲間を回復させてから来てね'));

// 4. 協力情報バーの選択済み分母は離脱・戦闘不能を除く
check('選択済み分母は選択できる人だけ',
  coop.includes('const selectableCount = allEntries.filter')
  && coop.includes('選択済み ${doneCount}/${selectableCount}人'));

// 5. ボット候補行は1体戦では参加する先頭1体だけ名前を出す
check('ボット候補名は参加分だけ',
  coop.includes("const shownParty = s.format === 'single' ? party.slice(0, 1) : party;"));

// 6. 部屋パネルの人数はメンバー数と明記(メンバー欄はボット込み)
check('部屋パネルはメンバー数と明記', coop.includes('メンバー${s.members.length}/4人'));

// 7. 協力の切断表示前に味方を待機へ戻す
const discFn = coop.slice(coop.indexOf('function coopHandleDisconnect'), coop.indexOf('function coopShowBattleDisconnectPanel'));
check('切断時に味方を待機へ戻す', discFn.includes('coopResetAllyHighlight();'));

// 8. みんなと対戦: 相手登録編成に装備固有効果が付かない非対称を明記
check('相手編成の装備効果なしを明記',
  hub.includes('相手の登録編成にそうびの固有効果は付きません（自分には付きます）'));

check('package.jsonのtestに登録', pkg.scripts.test.includes('test_audit_n_online_1224.js'));

console.log(`\n周Nオンライン: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
