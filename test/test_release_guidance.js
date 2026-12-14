/**
 * test/test_release_guidance.js — リリース前点検「できない理由の案内・進行不能の救済」
 * (2026/12/14 追加)
 *
 * 実行方法: node test/test_release_guidance.js
 *
 * 確認すること:
 * A. ボスラッシュ/無限の島ボス戦で捕獲ボタンが「弁当につめられない」+理由titleで
 *    無効化され、updateCommandUI に上書きされない。executeCapture も直接選択時に
 *    理由ログを出す(無言でターンが消えない)。
 * B. とくぎボタンは必殺技のMP不足でも、第2のとくぎが使えれば押せる。
 * C. アリーナ参加不可の文言に救済(設定の「今すぐ保存」)が含まれる。
 * D. 非常食の会話がボックスの状態で言い分けられる。
 * E. 買えないボタンの理由表示(村の店・船パーツ・どうぐやの不足額)。
 * F. その他の案内追加(合成除外の注記、パーティ満員の次の一手、アイテム理由、
 *    手動セーブのガード理由、会話中のオンライン入口トースト)。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { console.log(` [PASS] ${label}`); passed++; }
  else { console.error(` [FAIL] ${label}${detail ? '\n ' + detail : ''}`); failed++; }
}

const battleUi = read('js/battle-ui.ts');
const battleCmd = read('js/battle-commands.ts');
const onlineHub = read('js/online-hub.ts');
const stomach = read('js/stomach.ts');
const village = read('js/village-town.ts');
const shipParts = read('js/ship-parts.ts');
const shop = read('js/island-shop.ts');
const fusion = read('js/island-fusion.ts');
const dex = read('js/island-dex.ts');
const save = read('js/save.ts');
const coop = read('js/coop-battle.ts');

// A. 捕獲ボタンの再有効化防止
check('A1 updateCommandUIにボスラッシュ/無限の島の捕獲不可分岐がある',
  battleUi.includes("isBossRush") && battleUi.includes('ボスラッシュでは 弁当につめられないよ')
  && battleUi.includes('無限の島のボスは 弁当につめられないよ'));
const capBranchIdx = battleUi.indexOf('ボスラッシュでは 弁当につめられないよ');
const capElseIdx = battleUi.indexOf('弁当につめる×${captureUses}');
check('A2 捕獲不可分岐が「弁当につめる×N」表示より前に評価される',
  capBranchIdx > 0 && capElseIdx > capBranchIdx);
check('A3 捕獲不可の理由titleが相手ごとに分かれている(トレーナー/光復活/常時不可種)',
  battleUi.includes('トレーナーの仲間は 弁当につめられない')
  && battleUi.includes('光で よみがえった相手は 弁当につめられない')
  && battleUi.includes('この相手は 弁当につめられない'));
check('A4 executeCaptureが直接選択時も理由ログを出す',
  battleCmd.includes('log(`${toName} は 弁当につめられない…！`);')
  && !battleCmd.includes('UIでボタン無効化済みのため従来どおり無言'));

// B. とくぎボタン
check('B1 とくぎボタンは第2のとくぎのMPも見て有効化される',
  battleUi.includes('getFighterSecondSkillInfo') && battleUi.includes('skillAffordable(secondSkill)'));
check('B2 MP不足時のtitleに理由と残りMPが出る',
  battleUi.includes('MPが たりないよ（のこりMP:'));

// C. アリーナ参加不可の救済案内
check('C1 登録エラーの検証不可文言に「今すぐ保存」の救済がある',
  onlineHub.includes('検証を通っていないため登録できません。設定の「今すぐ保存」'));
check('C2 参加不可表示に「今すぐ保存」の救済がある',
  onlineHub.includes('みんなと対戦に参加できません。設定の「今すぐ保存」'));

// D. 非常食の会話
check('D1 非常食の第一声がボックス状態で言い分けられる',
  stomach.includes('const boxEmpty = getEdibleBoxMonsters().length === 0;')
  && stomach.includes('非常食にしよっか'));

// E. 買えない理由
check('E1 村の店のコイン不足ボタンに理由が出る',
  village.includes('コイン（コイン不足）'));
check('E2 船パーツのコイン不足ボタンに理由が出る',
  shipParts.includes("coinsNow < def.price ? '（コイン不足）' : ''"));
check('E3 どうぐやのコイン不足に不足額が出る',
  shop.includes('あと${price - balance}${unit}不足'));

// F. その他の案内
check('F1 合成の説明に合成できない仲間の注記がある',
  fusion.includes('タケオ・桜餅・お絵かきの仲間は 合成できないよ'));
check('F2 パーティ満員トーストに次の一手がある',
  dex.includes('誰かと入れ替えてね'));
check('F3 探索中アイテムの使えない理由が出る',
  dex.includes('たおれている仲間がいないよ') && dex.includes('みんなHPまんたんだよ'));
check('F4 戦闘アイテム行に使えない理由が出る',
  battleCmd.includes("hasFainted ? `HP${Math.round(REVIVE_HEAL_PCT * 100)}%で復活` : 'たおれている仲間がいないよ'")
  && battleCmd.includes("hasMpToRestore ? 'MP全回復' : 'みんなMPまんたんだよ'"));
check('F5 アイテム/フォークの使えない理由titleがある',
  battleUi.includes("btnItem.title = arenaBattle ? 'みんなと対戦では つかえないよ'")
  && battleUi.includes("btnMagicFork.title = coopBattle ? '協力バトルでは つかえないよ'"));
check('F6 手動セーブがガードで止まると理由トーストが出る',
  save.includes('ムキムキマン挑戦中はセーブできないよ')
  && save.includes('まだセーブを読み込んでいないよ'));
check('F7 会話中にオンライン入口を押すと案内トーストが出る',
  (onlineHub.match(/会話が終わってから開いてね/g) || []).length >= 5
  && coop.includes('会話が終わってから開いてね'));
check('F8 協力ロビーで参加キャラがいないとき次の一手がある',
  coop.includes('島に戻って仲間を回復させてから来てね'));
check('F9 通信失敗トーストに次の一手がある',
  !onlineHub.includes("showToast('通信に失敗しました');")
  && onlineHub.includes('通信に失敗しました。少し待ってから試してね'));

console.log(`\ntest_release_guidance: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
