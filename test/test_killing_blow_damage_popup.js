/**
 * test/test_killing_blow_damage_popup.js — とどめのダメージ数字の保持表示 (2026/12/11)
 * 問題: 連携攻撃(栄養総攻撃)では撃破処理が演出終了後(7秒後)のため、乱舞の途中で
 * 倒すととどめの数字(表示1.2秒)が倒れる瞬間の1〜3秒前に消え、「HPが0になっても
 * ダメージ表記が出ない」ように見えた。通常攻撃等でもとどめの数字は1.2秒で消えていた。
 * 修正(表示のみ。数値・終了条件は不変):
 * - とどめ(ダメージ適用後にHP≤0)の数字は専用クラスで約2.4秒保持する
 * - 連携攻撃はとどめのダメージを控え、撃破処理の直前に再表示する
 * - 通常攻撃・とくぎ・必殺・総攻撃・追撃・反撃・とげ・継続ダメージ・協力・PvPの
 *   とどめにも同じ保持表示を適用する
 * 実行方法: node test/test_killing_blow_damage_popup.js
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

const scene = read('js/battle-scene.ts');
const css = read('css/style.css');
const commands = read('js/battle-commands.ts');
const coop = read('js/battle-coop.ts');
const ui = read('js/battle-ui.ts');
const party = read('js/party.ts');
const coopBattle = read('js/coop-battle.ts');
const room = read('js/online-room.ts');
const config = read('js/config.ts');

/* ---------- 1. showDamagePopup の保持表示(静的) ---------- */
console.log('\n[1. showDamagePopup の保持表示]');
check('通常の保持時間は1200ms', /const DAMAGE_POPUP_HOLD_MS = 1200;/.test(scene));
check('とどめの保持時間は2400ms', /const KILLING_BLOW_POPUP_HOLD_MS = 2400;/.test(scene));
check('showDamagePopup に killingBlow 引数がある', scene.includes('killingBlow: boolean = false'));
check('とどめのとき killing-blow クラスを付ける', scene.includes("+ (killingBlow ? ' killing-blow' : '')"));
// loop23: 削除タイマーは倍速設定で割る形になった(1倍速では従来どおり)。
check('削除タイマーはとどめで保持時間を切り替える',
  scene.includes('const popupHoldMs = (killingBlow ? KILLING_BLOW_POPUP_HOLD_MS : DAMAGE_POPUP_HOLD_MS) / popupTimeScale;')
  && scene.includes('setTimeout(() => el.remove(), popupHoldMs);'));
check('とどめの数字は1つだけにする(再表示で二重に出さない)',
  scene.includes("damagePopupContainer.querySelectorAll('.damage-popup.killing-blow')"));
check('CSS: killing-blow は2.3秒アニメーション', /\.damage-popup\.killing-blow \{\s*animation: damage-float-killing 2\.3s/.test(css));
check('CSS: 会心+とどめでも保持アニメーションを使う', css.includes('.damage-popup.crit.killing-blow'));
{
  const kf = css.slice(css.indexOf('@keyframes damage-float-killing'));
  check('CSS: とどめアニメーションは72%まで不透明', /72%\s*\{\s*opacity: 1;/.test(kf));
  check('CSS: 通常アニメーションは従来どおり(1.1s)', css.includes('animation: damage-float 1.1s ease-out forwards;'));
}

/* ---------- 2. showDamagePopup の実物実行 ---------- */
console.log('\n[2. showDamagePopup の実物実行]');
{
  const start = scene.indexOf('const DAMAGE_POPUP_HOLD_MS');
  const end = scene.indexOf('/** 全体攻撃の結果を', start);
  check('showDamagePopup の切り取り範囲が取れる', start >= 0 && end > start);
  const src = scene.slice(start, end);
  const js = transformSync('js/battle-scene.ts', src).code;

  const timers = [];
  const children = [];
  const makeEl = () => ({
    className: '', textContent: '', style: {}, children: [],
    appendChild(c) { this.children.push(c); },
    remove() { const i = children.indexOf(this); if (i >= 0) children.splice(i, 1); this.removed = true; },
  });
  const container = {
    appendChild(el) { children.push(el); },
    querySelectorAll(sel) {
      if (sel === '.damage-popup.killing-blow') return children.filter((c) => c.className.includes('killing-blow'));
      return [];
    },
  };
  const sandbox = {
    console,
    document: { createElement: () => makeEl() },
    damagePopupContainer: container,
    battleCanvas: null,
    window: {},
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    Date,
    Math,
  };
  vm.createContext(sandbox);
  vm.runInContext(js, sandbox);
  const show = sandbox.showDamagePopup;
  check('showDamagePopup が実行できる', typeof show === 'function');

  // 通常の数字: クラスなし・1200ms
  show(120, false, false, 'enemy', false);
  const normal = children[children.length - 1];
  check('通常の数字にとどめクラスが付かない', !normal.className.includes('killing-blow'), normal.className);
  check('通常の数字の削除は1200ms', timers[timers.length - 1].ms === 1200, String(timers[timers.length - 1].ms));

  // とどめの数字: クラスあり・2400ms
  show(340, true, false, 'enemy', false, null, false, '', '', true);
  const kb1 = children[children.length - 1];
  check('とどめの数字に killing-blow クラスが付く', kb1.className.includes('killing-blow'), kb1.className);
  check('とどめの数字の削除は2400ms', timers[timers.length - 1].ms === 2400, String(timers[timers.length - 1].ms));
  check('とどめの数字の値がそのまま出る', kb1.textContent === '340', kb1.textContent);

  // 撃破直前の再表示: 前のとどめ数字は消えて1つだけになる
  show(340, true, false, 'enemy', true, null, false, '', '', true);
  const kbList = children.filter((c) => c.className.includes('killing-blow'));
  check('再表示でとどめの数字は1つだけになる', kbList.length === 1, `count=${kbList.length}`);
  check('会心+とどめでは両クラスが付く', kbList[0].className.includes('crit') && kbList[0].className.includes('killing-blow'), kbList[0].className);
  check('通常の数字は再表示で消えない', children.includes(normal));

  // 回復の数字は従来どおり
  show(80, false, true, 'ally', false);
  const heal = children[children.length - 1];
  check('回復の数字は従来どおり1200ms', timers[timers.length - 1].ms === 1200 && heal.textContent === '+80', `${timers[timers.length - 1].ms} ${heal.textContent}`);

  // ラベル付き(全体攻撃)でもとどめクラスが付く
  show(55, true, false, 'ally', false, null, true, '', 'なかま', true);
  const labeled = children[children.length - 1];
  check('ラベル付きでもとどめクラスと名前が付く',
    labeled.className.includes('killing-blow') && labeled.children.length === 2, labeled.className);
}

/* ---------- 3. 連携攻撃の控えと再表示 ---------- */
console.log('\n[3. 連携攻撃の控えと再表示]');
check('とどめの控え(coopKillingBlowDmg)がある', coop.includes('let coopKillingBlowDmg = 0;'));
check('乱舞のとどめを控える', coop.includes('if (target.hp <= 0) { coopKillingBlowDmg = row.dmg; coopKillingBlowCrit = row.crit; }'));
check('フィニッシュのとどめを控える', coop.includes('if (target.hp <= 0) { coopKillingBlowDmg = plan.finisher; coopKillingBlowCrit = false; }'));
check('弱点ボーナスのとどめを控える', coop.includes('if (target.hp <= 0) { coopKillingBlowDmg = bonusDmg; coopKillingBlowCrit = false; }'));
check('乱舞の数字にとどめ判定を渡す',
  coop.includes("window.showDamagePopup(row.dmg, plan.affinity > 1.0, false, 'enemy', row.crit, tMesh, false, plan.affinity > 1.0 ? 'weak' : '', '', target.hp <= 0)"));
check('フィニッシュの数字にとどめ判定を渡す',
  coop.includes("window.showDamagePopup(plan.finisher, true, false, 'enemy', false, tMesh, false, '', '', target.hp <= 0)"));
check('弱点ボーナスの数字にとどめ判定を渡す',
  coop.includes("window.showDamagePopup(bonusDmg, true, false, 'enemy', false, tMesh, false, '', '', target.hp <= 0)"));
{
  const fnStart = coop.indexOf('async function executeCoopAttack');
  const body = coop.slice(fnStart);
  const redisp = body.indexOf('window.showDamagePopup(coopKillingBlowDmg, true, false, \'enemy\', coopKillingBlowCrit, tMesh, false, \'\', \'\', true);');
  const defeat = body.indexOf('if (target.hp <= 0) handleEnemyDefeated(target);');
  check('撃破直前にとどめの数字を再表示する', redisp >= 0 && defeat > redisp, `redisp=${redisp} defeat=${defeat}`);
  check('再表示は控えがあるときだけ', body.includes('if (target.hp <= 0 && coopKillingBlowDmg > 0'));
  // 終了条件と数値の不変(PR #156)
  check('終了条件: 対象死亡で乱舞を打ち切る(不変)', body.includes('if (!coopTargetAlive()) { coopEndedByKill = true; return; }'));
  check('合計は実際に与えたダメージだけ(不変)', body.includes('const total = appliedSum + appliedFinisher + bonusDmg;'));
  check('乗り換え処理が無い(不変)', !/retargetCoopIfNeeded/.test(coop));
}
// 2026/12/11 総攻撃の威力調整で倍率を1.0へ変更したため、固定値を追随させる
// (とどめ数字の仕組み自体は数値に依存しない。倍率の正は test_allout_power.js)
check('総攻撃の倍率は1.0(ALL_OUT_DAMAGE_MULT=1.0)', /const ALL_OUT_DAMAGE_MULT = 1\.0/.test(config));

/* ---------- 4. 横展開: 各攻撃経路のとどめ判定 ---------- */
console.log('\n[4. 横展開: 各攻撃経路のとどめ判定]');
const sites = [
  ['通常総攻撃', commands, "window.showDamagePopup(dmg, false, false, 'enemy', allOutCrit, tMesh, false, '', '', target.hp <= 0)"],
  ['とくぎ(多段ヒット含む)', commands, "window.showDamagePopup(partDmg, isFinalHit, false, 'enemy', isFinalHit && hitCrit, tMesh, !!skill.aoe, '', skill.aoe ? target.type.name : '', target.hp <= 0)"],
  ['味方必殺技', commands, "window.showDamagePopup(dmg, true, false, 'enemy', isCrit, tMesh, true, '', target.type.name, target.hp <= 0)"],
  ['必殺技の追撃', commands, "window.showDamagePopup(followDmg, false, false, 'enemy', false, tMesh2, false, '', '', target.hp <= 0)"],
  ['通常攻撃', commands, "window.showDamagePopup(dmg, affinity > 1.0, false, 'enemy', normalCrit || elementCrit, targetMesh, false, affinity > 1.0 ? 'weak' : '', '', e.hp <= 0)"],
  ['王冠の追撃', commands, "window.showDamagePopup(followDmg, false, false, 'enemy', followCrit, targetMesh, false, '', '', e.hp <= 0)"],
  ['こんらん味方の攻撃', commands, "window.showDamagePopup(dmg, false, false, 'ally', false, victimModel, true, '', victim.name, victim.hp <= 0)"],
  ['魔法のフォーク', commands, "window.showDamagePopup(dmg, isBigHit, false, 'enemy', isBigHit, targetMesh, false, '', '', e.hp <= 0)"],
  ['敵の攻撃(共通処理)', ui, "window.showDamagePopup(dmg, crit, false, 'ally', crit, targetModel, false, '', '', target.hp <= 0)"],
  ['敵のこんらん攻撃', ui, "window.showDamagePopup(confusedDmg, false, false, 'enemy', false, victimMesh, false, '', '', victim.hp - confusedDmg <= 0)"],
  ['敵の通常攻撃・とくぎ', ui, "window.showDamagePopup(hitDamage, useBodySlam, false, 'ally', false, targetModel, false, '', '', target.hp <= 0)"],
  ['ボス必殺技', ui, "window.showDamagePopup(dmg, true, false, 'ally', isCrit, targetModel, true, '', target.name, target.hp <= 0)"],
  ['ボス必殺技の追撃', ui, "window.showDamagePopup(followDmg, false, false, 'ally', false, targetModel, true, '', target.name, target.hp <= 0)"],
  ['敵の継続ダメージ', ui, "window.showDamagePopup(actualDotDmg, false, false, 'enemy', false, dotMesh, false, '', '', e.hp <= 0)"],
  ['装備反撃', party, "window.showDamagePopup(dmg, false, false, 'enemy', false, mesh, false, '', '', attacker.hp <= 0)"],
  ['とげの反撃(味方が受ける)', party, "window.showDamagePopup(dmg, false, false, 'ally', false, mesh, false, '', '', fighter.hp <= 0)"],
  ['とげの反撃(敵が受ける)', party, "window.showDamagePopup(dmg, false, false, 'enemy', false, mesh, false, '', '', enemy.hp <= 0)"],
  ['協力: 味方の攻撃', coopBattle, "w.showDamagePopup(amount, !!(ev.weak || ev.crit), false, 'enemy', !!ev.crit, targetMesh, false, '', '', !ev.shieldHit && enemy.hp <= 0)"],
  ['協力: 敵の攻撃', coopBattle, "w.showDamagePopup(amount, false, false, 'ally', false, allyModel, false, '', '', fighter.hp <= 0)"],
];
for (const [name, src, needle] of sites) {
  check(`${name}: とどめ判定を渡す`, src.includes(needle), needle);
}
check('PvP: 反映前のHPでとどめ判定する', room.includes('const pvpKillingBlow = pvpTargetHpBefore !== undefined && pvpTargetHpBefore - (event.damage || 0) <= 0;'));
check('PvP: とどめ判定を数字へ渡す', room.includes('pvpKillingBlow,\n      );'));
check('協力: シールド命中ではとどめ扱いしない', coopBattle.includes('!ev.shieldHit && enemy.hp <= 0'));

/* ---------- 5. 数値・処理の不変 ---------- */
console.log('\n[5. 数値・処理の不変]');
check('通常総攻撃: 対象死亡で終了(不変)', /focusTarget\.hp <= 0[\s\S]{0,200}?break;/.test(commands));
// 2026/12/16 更新(モーション点検): 味方側の継続ダメージにも数字を出すように
// なったため、同じ呼び出しが味方側(前)にもある。敵側の数字は最後の出現で見る。
check('敵の継続ダメージ: 第2形態→撃破の順(不変)',
  ui.indexOf('maybeTriggerBossPhase2(e)') < ui.lastIndexOf('window.showDamagePopup(actualDotDmg') + 2000
  && ui.includes('if (e.hp <= 0) handleEnemyDefeated(e);'));
check('味方の継続ダメージはHP1で止まる(不変・とどめなし)', ui.includes('f.hp = Math.max(1, f.hp - dotDmg);'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
