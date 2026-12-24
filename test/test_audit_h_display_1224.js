// 2026/12/24 リリース前チェック周H(表示一致・説明文)の回帰固定。
// 数値・判定・報酬・解放・セーブ形式は変えず、表示/文言だけ直した分。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; console.log('  [PASS] ' + label); } else { fail++; console.log('  [FAIL] ' + label); } };

const battleCommands = read('js/battle-commands.ts');
const battleUi = read('js/battle-ui.ts');
const config = read('js/config.ts');
const todo = read('js/island-todo.ts');
const sailing = read('js/sailing.ts');
const indexHtml = read('index.html');
const onlineRoom = read('js/online-room.ts');
const pkg = JSON.parse(read('package.json'));

// 1. 味方ボス必殺: 実判定は常にてき全体ダメージ。説明に全体が無ければ頭に明記
ok(battleCommands.includes('const ultRawDesc ='), '味方ボス必殺の説明を正規化する');
ok(battleCommands.includes('`てき全体にダメージ。${ultRawDesc}`'), '全体記載が無い必殺説明に全体ダメージを明記');
ok(/てき全体\|敵全体\|全体攻撃\|全体こうげき\|てき全員\|敵全員/.test(battleCommands),
  '既に全体と書かれた説明は二重に足さない');
ok(battleCommands.includes('aoe: true'), '必殺の対象ラベルはてき全体のまま');
ok(onlineRoom.includes('※対戦では単体'), '対戦で単体になる例外注記は対戦パネルにある');
// みかた全員バフ型でも全体ダメージが明記される(全員だけでは足りない)
const aoeRe = /てき全体|敵全体|全体攻撃|全体こうげき|てき全員|敵全員/;
ok(!aoeRe.test('自分のぼうぎょが大きく上がり、みかた全員の守りも2ターン上がる'),
  'みかた全員バフ型は全体ダメージ明記の対象になる');
ok(aoeRe.test('とげで全体攻撃。強いどく'), '全体攻撃と書かれた説明はそのまま');

// 2. 状態異常無効装備: 協力・対戦では効かない例外をラベルに明記
ok(config.includes('状態異常を受けず') && config.includes('（協力・部屋コード対戦では効かない）'),
  '状態異常無効ラベルにモード例外がある(周Kで部屋コード対戦に特定)');

// 3. 食中毒: ためた技の発動は乱れない例外をあそびかたと戦闘ログに明記
ok(indexHtml.includes('前のターンにためた技の発動はランダムになりません'),
  'あそびかた食中毒にため発動の例外がある');
ok(battleUi.includes('ためた技の発動は 乱れない'),
  '戦闘ログ食中毒にため発動の例外がある');
ok(battleUi.includes('chargingSkill') && battleUi.includes('auto: true'),
  'ため発動は自動行動としてランダム化を免れる(実判定)');

// 4. やること帳: locked は解放条件だけ、段階・報酬は伏せる(受取可能は残す)
ok(todo.includes("if (entry.state === 'locked' && !claimed && !claimableTier) return '';"),
  'locked目標の段階行を伏せる(受取済み・受取可能は例外)');

// 5. 航行HUD: 未発見の目的島は「？？？の島（ステージN）」で表記統一
ok(sailing.includes('`？？？の島（ステージ${port.stageNo}）`'),
  '航行HUDの目的島表記が？？？の島に統一');
ok(!sailing.includes('`ステージ${port.stageNo}？`'),
  '旧表記ステージN？が残っていない');

// 6. 意図的誘導の可能性があるものは消していない(案として分ける)
ok(indexHtml.includes('裏ボスのロックゴーレムとおこげ龍'),
  'あそびかた裏ボス実名は勝手に消していない');

ok(pkg.scripts.test.includes('test_audit_h_display_1224.js'), 'package.jsonのtestに登録');

console.log(`\n周H表示一致: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);
