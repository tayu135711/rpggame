// test_food_poisoning_random_1216.js — 食中毒仕様 (2026/12/16 ユーザー決定)
// 「ランダムになって3ターン以内に勝たないとゲームオーバーになるでいこう」
// 1 期限切れを食べて発動した食中毒(activeFoodPoison)の通常戦闘だけが対象
// 2 プレイヤーが選んだコマンドは実行内容がランダム(こうげき/とくぎ/ぼうぎょ)
// 3 逃げ道なし(2026/12/25 kani判断): どうぐもランダム化、にげる・リタイア・総攻撃・つかまえるは不可、ため発動も乱れる
// 4 3ターン以内に勝てなければ通常の全滅=ゲームオーバー経路へ
// 5 薬は足さない。戦闘外の島帰還・時間経過だけが落ち着く道
// 5b ボス戦も例外なし。ゲートで会話前に警告して引き返せる
// 6 協力・アリーナ・PvPには持ち込まない(オンラインの公平)
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const config = read('js/config.ts');
const stomach = read('js/stomach.ts');
const bu = read('js/battle-ui.ts');
const bc = read('js/battle-commands.ts');
const dex = read('js/island-dex.ts');
const main = read('js/main.ts');
const html = read('index.html');

check('1 3ターンの定数がある', config.includes('const FOOD_POISON_BATTLE_ROUNDS = 3;'));
check('1 食中毒判定と持ち越しの口がある',
  stomach.includes('function isFoodPoisonActive()')
  && stomach.includes('function getFoodPoisonCarryRounds()')
  && stomach.includes('function setFoodPoisonCarryRounds('));
check('1 戦闘開始で通常戦闘だけ3ターン制限を付ける',
  /battleState\.foodPoisonRoundsLeft = \(!isCoopBattle\(\) && !isArenaBattle\(\)/.test(bu));
check('1 バッジに残りターンとゲームオーバー条件が出る',
  stomach.includes('コマンドがランダム！ あと${battleRounds}ターンで勝てないとゲームオーバー'));
check('1 ラウンド開始ログで残りターンを知らせる',
  bu.includes('あと${battleState!.foodPoisonRoundsLeft}ターン以内に 勝てないと ゲームオーバー'));

check('2 queueActionでプレイヤーのコマンドをランダム化する',
  /isFoodPoisonBattleActive\(\) && !opts\.auto && !fighter\.isGuestNPC/.test(bu));
check('2 候補はこうげき/ぼうぎょ/とくぎ(MP足りる時だけ、まねる除く)',
  bu.includes("label: 'こうげき'") && bu.includes("label: 'ぼうぎょ'")
  && /skill && !skill\.mimic && \(fighter\.mp \|\| 0\) >= \(skill\.mpCost \|\| 0\)/.test(bu));
check('2 対象もランダム', bu.includes('aliveEnemies[Math.floor(Math.random() * aliveEnemies.length)]'));
check('2 乱れたことがログで分かる', bu.includes('食中毒で 指示が 乱れた！'));
check('2 もどるで引き直せない(auto扱い)', /auto: true \};/.test(bu));
check('2 フォーク等の使用回数は返してから差し替える', bu.includes('if (opts.refund) opts.refund();'));
check('2 総攻撃は食中毒中は使えない(入口ガード+ボタン無効)',
  bc.includes('食中毒中は 総攻撃が まとまらない！')
  && bu.includes("isFoodPoisonBattleActive() ? '食中毒中は不可'"));

check('3 どうぐもランダム化対象(免除が残っていない)',
  !bc.includes('foodPoisonExempt') && !bu.includes('foodPoisonExempt'));
check('3 にげるは食中毒中は受け付けない',
  bc.includes('食中毒中は おなかが いたくて にげられない！')
  && bu.includes('battleFleeBlocked() || isFoodPoisonBattleActive()'));
check('3 リタイアは食中毒中は受け付けない',
  bu.includes('食中毒中は リタイアできないよ'));
check('3 ためた技の発動も乱れて消える',
  bu.includes('の ためが 乱れた！') && bu.includes('f.chargingSkill = null; f.chargeTargetRef = null;'));

check('4 ラウンド終了で残りを減らし0でゲームオーバー',
  /battleState\.foodPoisonRoundsLeft = \(battleState\.foodPoisonRoundsLeft \|\| 1\) - 1;/.test(bu)
  && bu.includes('3ターン以内に 勝てなかったため ゲームオーバー！'));
check('4 勝利(敵全滅)が先に成立する順序',
  bu.indexOf('if (!enemiesStillAlive) return;') < bu.indexOf('食中毒が 限界を こえた'));
check('4 装備復活でゲームオーバーを覆さない',
  bu.includes('!(battleState as any).foodPoisonGameOver && typeof window.applyEquipReviveOnce'));
check('4 全滅=ゲームオーバー経路を再利用する',
  /foodPoisonGameOver = true;[\s\S]*?finishRoundBookkeeping\(\);/.test(bu));

check('5 薬では治らない(治療の口自体がない)',
  !stomach.includes('cureFoodPoison') && !bc.includes('cureFoodPoison')
  && !dex.includes('cureFoodPoison') && !main.includes('cureFoodPoison'));
check('5 にげる・リタイアで残りターンを持ち越す印が付く',
  bc.includes('foodPoisonCarryOver = true') && bu.includes('foodPoisonCarryOver = true'));
check('5 戦闘終了で持ち越しを保存し、勝ちでは持ち越さない',
  /setFoodPoisonCarryRounds\([\s\S]*?foodPoisonCarryOver/.test(bu));
check('5 次の戦闘は持ち越し残りターンで始まる',
  bu.includes('getFoodPoisonCarryRounds') && /carryRounds > 0 \? carryRounds/.test(bu));
check('5 あそびかたに逃げ道なし仕様がある',
  html.includes('戦闘ではコマンドがランダムになり、3ターン以内に勝てないとゲームオーバーになります')
  && html.includes('にげる・リタイア・総攻撃・つかまえるはできません')
  && !html.includes('ランダムになりません'));
check('5b つかまえるは食中毒中できない(表示と判定一致)',
  bu.includes('食中毒中は おなかが いたくて 弁当に つめられないよ')
  && bc.includes('食中毒中は おなかが いたくて 弁当に つめられないよ'));
check('5b ボスゲートで会話前に警告して引き返せる',
  main.includes('食中毒のまま ボスと 戦うと') && main.includes("noLabel: '引き返す'"));

check('6 PvP・協力の解決経路に食中毒ランダム化を持ち込まない',
  !read('js/coop-battle.ts').includes('isFoodPoisonBattleActive')
  && !read('js/online-hub.ts').includes('isFoodPoisonBattleActive'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
