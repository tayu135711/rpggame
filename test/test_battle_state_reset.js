/*
  戦闘中だけの状態が、次の戦闘に持ち越されないことのテスト (2026/11/21 追加)

  見つかった問題: 戦闘開始時に戻していたのは「攻撃力ダウン・束縛・会心バフ」だけだった。
  そのため、ボスの必殺技で付いた「ぼうぎょ↓」「すばやさ↓」「毒・やけど」や、自分にかけたバフ・挑発が、
  戦闘が終わってもターンが残ったまま、次の戦闘(連戦の次のボスなど)に持ち越されていた。
   ・resetFighterBattleStatus が、味方の戦闘中だけの状態を全部戻す
   ・戦闘の開始時と終了時の両方で呼ばれる
   ・ソースを走査して、戦闘で使っている状態の項目が、リセットに足し忘れられていない(今後の足し忘れも見張る)
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const ui = read('js/battle-ui.ts');
const s0 = ui.indexOf('function resetFighterBattleStatus');
const helperSrc = ui.slice(s0, ui.indexOf('\n}\n', s0) + 3);

console.log('\n[味方の状態のリセット]');
{
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(transformSync(path.join(root, 'js/battle-ui.ts'), helperSrc).code, ctx);
  // ボス戦の終わりに、あらゆる状態が付いたままの味方
  const f = {
    name: 'テスト', hp: 50, maxHp: 100,
    defending: true, bound: true,
    atkDebuffMult: 0.7, atkDebuffTurns: 2, atkBuffMult: 1.35, atkBuffTurns: 2,
    defBuffMult: 1.4, defBuffTurns: 2, spdBuffMult: 0.6, spdBuffTurns: 2,
    critBuffPct: 25, critBuffTurns: 3,
    dotTurns: 3, dotPctPerTurn: 0.06, dotLabel: 'どく', dotColorVar: '--defend', tauntTurns: 2,
  };
  ctx.resetFighterBattleStatus(f);
  check('ぼうぎょ↓(ボスの必殺技 defDown)が消える', f.defBuffTurns === 0 && f.defBuffMult === 1);
  check('すばやさ↓(ボスの必殺技 spdDown)が消える', f.spdBuffTurns === 0 && f.spdBuffMult === 1);
  check('毒・やけど(継続ダメージ)が消える', f.dotTurns === 0 && f.dotPctPerTurn === 0 && f.dotLabel === undefined && f.dotColorVar === undefined);
  check('攻撃力ダウン・攻撃力アップが消える', f.atkDebuffTurns === 0 && f.atkDebuffMult === 1 && f.atkBuffTurns === 0 && f.atkBuffMult === 1);
  check('会心バフが消える', f.critBuffTurns === 0 && f.critBuffPct === 0);
  check('束縛・ねむけ(bound)・ぼうぎょ中・挑発が消える', f.bound === false && f.defending === false && f.tauntTurns === 0);
  check('HP・名前など、戦闘をまたいで残すべきものには触らない', f.hp === 50 && f.maxHp === 100 && f.name === 'テスト');
  const g = { name: 'まっさら', hp: 10, maxHp: 10 };
  ctx.resetFighterBattleStatus(g);
  check('何も付いていない味方に使っても壊れない(0/1に揃うだけ)', g.defBuffTurns === 0 && g.spdBuffMult === 1 && g.hp === 10);
}

console.log('\n[戦闘の開始時と終了時に呼ばれる]');
{
  const s0 = ui.search(/function actuallyStartBattle/);
  const startSrc = ui.slice(s0, ui.indexOf('\nfunction ', s0 + 10));
  check('戦闘の開始時(actuallyStartBattle)に、全員のリセットを呼ぶ', startSrc.includes('window.getAllFighters().forEach(resetFighterBattleStatus)'));
  const e0 = ui.indexOf('function endBattle');
  const endSrc = ui.slice(e0, ui.indexOf('\nwindow.endBattle = endBattle;', e0));
  check('戦闘の終了時(endBattle)にも、全員のリセットを呼ぶ', endSrc.includes('window.getAllFighters().forEach(resetFighterBattleStatus)'));
  check('終了時のリセットは、ゲスト(タケオ等)を外す処理より前にある(ゲストも戻す)', endSrc.indexOf('resetFighterBattleStatus') < endSrc.indexOf('takeoGuestActive = false'));
}

console.log('\n[足し忘れの見張り: 戦闘で使っている状態は、すべてリセットされているか]');
{
  const files = ['js/battle-commands.ts', 'js/battle-ui.ts', 'js/battle-coop.ts'];
  const used = new Set();
  for (const f of files) {
    for (const line of read(f).split('\n')) {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue;
      for (const m of line.matchAll(/\.((?:atk|def|spd|crit)(?:Buff|Debuff)(?:Mult|Turns|Pct)|dot(?:Turns|PctPerTurn|Label|ColorVar)|tauntTurns|bound)\s*=[^=]/g)) used.add(m[1]);
    }
  }
  // 敵だけが持つ状態(味方には付かない)はここに書く
  const enemyOnly = new Set(['stunTurns']);
  const names = [...used].sort();
  console.log('         (参考) 戦闘で代入されている状態の項目: ' + names.join(', '));
  check('走査で、主な状態の項目が見つかっている(確認が空振りしていない)', names.length >= 12, String(names.length));
  const missing = names.filter(n => !enemyOnly.has(n) && !new RegExp(`\\.${n}\\s*=`).test(helperSrc));
  check('代入されている状態は、すべて resetFighterBattleStatus にも入っている', missing.length === 0, '足し忘れ: ' + missing.join(', '));
  check('敵だけの状態 stunTurns は、味方の型(Fighter)には無い', !/stunTurns/.test(read('js/party.ts')));
}

console.log('\n[連戦(ステージ16の菌王)で、前の段階のボス技が残らない]');
{
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(transformSync(path.join(root, 'js/battle-ui.ts'), helperSrc).code, ctx);
  const party = [{ name: 'A', hp: 80, maxHp: 100 }, { name: 'B', hp: 60, maxHp: 90 }];
  // ベタベタ菌王の必殺技(defDown: 1.3倍・2ターン)をあびた直後に、菌王を倒した
  party.forEach(f => { f.defBuffMult = 1.3; f.defBuffTurns = 2; });
  party.forEach(ctx.resetFighterBattleStatus); // endBattle で呼ばれる
  // 次の段階(ぷくぷく菌王)の最初のターン: 受けるダメージの倍率が1倍に戻っている
  const dmgMult = (f) => ((f.defBuffTurns || 0) > 0 ? (f.defBuffMult ?? 1) : 1);
  check('ベタベタ菌王のぼうぎょ↓が、次のぷくぷく菌王の戦いに残らない', party.every(f => dmgMult(f) === 1));
}

console.log('\n[同じ敵の撃破処理が二重に走らない]');
{
  const bc = read('js/battle-commands.ts');
  const s = bc.indexOf('function handleEnemyDefeated');
  const fnSrc = bc.slice(s, bc.indexOf('\n}\n', s) + 3);
  const guard = fnSrc.indexOf('(e as any).defeatHandled = true;');
  const firstEffect = fnSrc.indexOf('log(`${e.type.name} をたおした！`);');
  check('撃破処理の最初に「処理済み」の目印を確認して、2回目は何もせず戻る', guard > 0 && fnSrc.indexOf('if ((e as any).defeatHandled) return;') > 0 && guard < firstEffect);
  // ボス撃破の処理が走った回数を数える
  const calls = { victory: 0, coins: 0 };
  const ctx = {
    window: { coins: 0, updateCurrencyUI() {}, getAllFighters: () => [], spawnVictoryParticles() {}, SFX: {} },
    dexExpBonusMult: 1, log() {}, showPostBattlePopups() {}, endBattle() {},
    removeEnemyFromBattle: () => true, // 最後の1体だった(=ボス戦の終わり)
    runBossVictorySequence: () => { calls.victory++; },
  };
  ctx.window.window = ctx.window;
  vm.createContext(ctx);
  // 2026/12/03 追加(バグ修正の弾・大1): handleEnemyDefeated は removeBossSummonedMinions を呼ぶので、
  // 一緒に抜き出す(無いと ReferenceError)。battleState が無い環境ではすぐ戻るだけ。
  // 2026/12/04 追加(eb): 光復活の記録(recordFaintedEnemy / isLightReviveEligible)も呼ぶので一緒に抜き出す。
  const helperS = bc.indexOf('function removeBossSummonedMinions');
  const helperFnSrc = bc.slice(helperS, bc.indexOf('\n}\n', helperS) + 3);
  const reviveS = bc.indexOf('function isLightReviveEligible');
  const reviveFnSrc = bc.slice(reviveS, bc.indexOf('function handleEnemyDefeated', reviveS));
  vm.runInContext(transformSync(path.join(root, 'js/battle-commands.ts'), helperFnSrc + '\n' + reviveFnSrc + '\n' + fnSrc).code, ctx);
  const boss = { type: { name: 'ベタベタ菌王', baseHp: 480 }, isBoss: true, hp: 0, maxHp: 480 };
  ctx.handleEnemyDefeated(boss);
  ctx.handleEnemyDefeated(boss); // 何かの拍子に2回呼ばれても
  check('ボス撃破の処理(runBossVictorySequence)は1回だけ走る', calls.victory === 1, String(calls.victory));
  check('コインも二重にもらわない', ctx.window.coins === Math.round(480 * 0.3) + 2, String(ctx.window.coins));
  const boss2 = { type: { name: 'ぷくぷく菌王', baseHp: 540 }, isBoss: true, hp: 0, maxHp: 540 };
  ctx.handleEnemyDefeated(boss2);
  check('別の敵(次の段階のボス)は、ふつうに処理される', calls.victory === 2);
}

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
