/*
  フィールド戦闘の試作 (2026/12/13) の回帰テスト
  ・予告→発動(円/扇/直線の当たり判定、予告中はダメージなし、回避無敵で避けられる)
  ・弱点破壊で怯み(予告も止まる)+小回復、時間で再生、属性弱点でダメージ増
  ・勝敗・離脱(ペナルティなしの前提として状態がそこで止まる)
  ・回復アイテム上限、必殺ゲージ、とくぎMP
  ・報酬(初回は家具・証・コイン、再戦はコインだけ。星5なし)
  ・セーブ互換(fieldBattle は任意項目、旧セーブは初期値)
  ・配線(読み込み一覧・航行からの入口・animate分岐)
  実行方法: node test/test_field_battle.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const fbSrc = read('js/field-battle.ts');
const saveSrc = read('js/save.ts');
const sailingSrc = read('js/sailing.ts');
const mainSrc = read('js/main.ts');
const srcMainSrc = read('src/main.ts');
const indexHtml = read('index.html');
const swSrc = read('sw.js');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// ---- field-battle.ts を変換して vm で読み込む(DOM/THREEなしで純粋ロジックだけ駆動) ----
const transformed = transformSync('field-battle.ts', fbSrc).code;
const sandbox = {
  console,
  performance: { now: () => 0 },
  document: undefined,
  THREE: undefined,
  window: null,
  setTimeout: () => 0,
  clearTimeout: () => {},
};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(transformed, sandbox);
const W = sandbox.window;
check('純粋ロジックが公開されている',
  typeof W.createFieldBattleState === 'function' && typeof W.stepFieldBattle === 'function'
  && typeof W.fieldBattleTelegraphHits === 'function' && typeof W.fieldBattleWhaleReward === 'function');
check('開始関数はDOMなしでは安全に失敗する', W.startFieldBattleWhale() === false);

const idle = { mx: 0, mz: 0, dash: false, attack: false, skill: false, ult: false, heal: false, leave: false };
function newState(over = {}) {
  return W.createFieldBattleState({ heroMaxHp: 200, heroAtk: 20, heroMaxMp: 30, form: 'human', rng: () => 0.5, ...over });
}
function stepN(state, input, seconds, dt = 0.05) {
  const events = [];
  for (let t = 0; t < seconds; t += dt) events.push(...W.stepFieldBattle(state, input, dt));
  return events;
}

// ---- 初期状態 ----
{
  const s = newState();
  check('弱点は2つ(潮吹き口・尾びれの付け根)',
    s.weakpoints.length === 2 && s.weakpoints[0].label === '潮吹き口' && s.weakpoints[1].label === '尾びれの付け根');
  check('弱点ごとに属性弱点がある', s.weakpoints[0].weakElement === 'light' && s.weakpoints[1].weakElement === 'nature');
  check('形態で攻撃属性が決まる(人間=光)', s.hero.element === 'light');
  check('形態で攻撃属性が決まる(スライム=自然)', newState({ form: 'slime' }).hero.element === 'nature');
  check('不明な形態は人間に落とす', newState({ form: '???' }).hero.form === 'human');
  check('回復アイテムは3つ持込', s.hero.healItems === 3);
  check('ボス体力は攻撃力に比例する',
    newState({ heroAtk: 40 }).boss.maxHp > newState({ heroAtk: 10 }).boss.maxHp);
}

// ---- 予告の当たり判定(円/扇/直線) ----
{
  const circle = { kind: 'spout', x: 0, z: 0, dirX: 0, dirZ: -1, radius: 3.4, halfAngle: 0, width: 0, length: 0 };
  check('円: 中心は当たる', W.fieldBattleTelegraphHits(circle, 0, 0));
  check('円: 外は当たらない', !W.fieldBattleTelegraphHits(circle, 5, 0));
  const fan = { kind: 'tail', x: 0, z: 0, dirX: 0, dirZ: 1, radius: 15, halfAngle: 0.62, width: 0, length: 0 };
  check('扇: 正面は当たる', W.fieldBattleTelegraphHits(fan, 0, 10));
  check('扇: 横は当たらない', !W.fieldBattleTelegraphHits(fan, 10, 0));
  check('扇: 後ろは当たらない', !W.fieldBattleTelegraphHits(fan, 0, -10));
  check('扇: 射程外は当たらない', !W.fieldBattleTelegraphHits(fan, 0, 20));
  const line = { kind: 'charge', x: 0, z: -10, dirX: 0, dirZ: 1, radius: 0, halfAngle: 0, width: 5.2, length: 30 };
  check('直線: 線上は当たる', W.fieldBattleTelegraphHits(line, 1, 5));
  check('直線: 横にずれれば当たらない', !W.fieldBattleTelegraphHits(line, 5, 5));
  check('直線: 始点より後ろは当たらない', !W.fieldBattleTelegraphHits(line, 0, -14));
}

// ---- 予告→発動の流れ ----
{
  const s = newState();
  s.boss.nextAttackAt = 0.01;
  const ev1 = stepN(s, idle, 0.2);
  check('予告が出る', ev1.some(e => e.type === 'telegraph') && s.boss.mode === 'telegraph');
  const hpBefore = s.hero.hp;
  check('予告中はまだダメージがない', hpBefore === s.hero.maxHp);
  // 潮の柱は主人公の位置に円が出る。動かずに待つと当たる
  const ev2 = stepN(s, idle, 2.0);
  check('発動して当たるとダメージを受ける',
    ev2.some(e => e.type === 'bossAttackFire') && s.hero.hp < hpBefore,
    `hp ${hpBefore} -> ${s.hero.hp}`);
  check('被弾は最大HPの3割未満(2〜3回耐えられる)', hpBefore - s.hero.hp < s.hero.maxHp * 0.3);
}
{
  // 予告の円から歩いて出れば当たらない
  const s = newState();
  s.boss.nextAttackAt = 0.01;
  stepN(s, idle, 0.2);
  const hpBefore = s.hero.hp;
  stepN(s, { ...idle, mx: 1 }, 1.6);
  check('予告範囲から出れば当たらない', s.hero.hp === hpBefore, `hp ${hpBefore} -> ${s.hero.hp}`);
}
{
  // ダッシュ回避の無敵で発動をやり過ごせる
  const s = newState();
  s.boss.nextAttackAt = 0.01;
  stepN(s, idle, 0.2);
  const fireAt = s.boss.telegraph.fireAt;
  // 発動直前にダッシュ(移動入力なし=向き方向へ)
  stepN(s, idle, Math.max(0, fireAt - s.time - 0.1));
  const hpBefore = s.hero.hp;
  const ev = [...W.stepFieldBattle(s, { ...idle, dash: true }, 0.05), ...stepN(s, idle, 0.6)];
  check('ダッシュ回避で被弾を避けられる',
    s.hero.hp === hpBefore && ev.some(e => e.type === 'dodged' || e.type === 'dash'),
    `hp ${hpBefore} -> ${s.hero.hp}`);
  check('ダッシュにはクールダウンがある', s.hero.dashReadyAt > s.time);
}

// ---- 弱点破壊で怯み・再生・属性 ----
{
  const s = newState();
  const wp = s.weakpoints[0];
  // 弱点の真横へ移動して殴り続ける
  s.hero.x = wp.x; s.hero.z = wp.z;
  s.hero.hp = 100;
  s.boss.mode = 'telegraph';
  s.boss.telegraph = { kind: 'spout', label: '潮の柱', startedAt: 0, fireAt: 999, x: 0, z: 0, dirX: 0, dirZ: -1, radius: 3, halfAngle: 0, width: 0, length: 0, damageRatio: 0.18 };
  let broke = false;
  for (let i = 0; i < 60 && !broke; i++) {
    s.hero.x = wp.x; s.hero.z = wp.z;
    const ev = W.stepFieldBattle(s, { ...idle, attack: true }, 0.5);
    if (ev.some(e => e.type === 'weakpointBreak')) broke = true;
  }
  check('弱点を壊せる', broke && wp.broken);
  check('弱点破壊で怯む', s.boss.mode === 'stagger');
  check('怯みで予告が止まる', s.boss.telegraph === null);
  check('弱点破壊で小さく回復する', s.hero.hp > 100, `hp=${s.hero.hp}`);
  // 再生(待っている間の被弾で倒れないようHPを戻しておく)
  s.hero.hp = s.hero.maxHp;
  const ev = stepN(s, idle, 16);
  check('弱点は時間で再生する', !wp.broken && wp.hp === wp.maxHp && ev.some(e => e.type === 'weakpointRegen'));
}
{
  // 属性弱点(光)で殴るとダメージが増える
  const hit = (form) => {
    const s = newState({ form });
    const wp = s.weakpoints[0]; // 光弱点
    s.hero.x = wp.x; s.hero.z = wp.z;
    const before = s.boss.hp;
    W.stepFieldBattle(s, { ...idle, attack: true }, 0.05);
    return before - s.boss.hp;
  };
  check('弱点属性でダメージ増(光形態 > 闇形態)', hit('human') > hit('ghost'),
    `human=${hit('human')} ghost=${hit('ghost')}`);
}

// ---- とくぎ・必殺・回復 ----
{
  const s = newState();
  const wp = s.weakpoints[0];
  s.hero.x = wp.x; s.hero.z = wp.z;
  const mpBefore = s.hero.mp;
  const bossBefore = s.boss.hp;
  W.stepFieldBattle(s, { ...idle, skill: true }, 0.05);
  check('とくぎはMPを消費して大きく削る', s.hero.mp < mpBefore && bossBefore - s.boss.hp >= s.hero.atk * 2);
  const mpAfterSkill = s.hero.mp;
  stepN(s, idle, 2);
  check('MPは時間で回復する', s.hero.mp > mpAfterSkill);
}
{
  const s = newState();
  s.hero.ult = 100;
  const bossBefore = s.boss.hp;
  const ev = W.stepFieldBattle(s, { ...idle, ult: true }, 0.05);
  check('必殺はゲージ全消費で大ダメージ', s.hero.ult === 0 && bossBefore - s.boss.hp >= s.hero.atk * 6
    && ev.some(e => e.type === 'ultFx'));
  const s2 = newState();
  const ev2 = W.stepFieldBattle(s2, { ...idle, ult: true }, 0.05);
  check('ゲージが足りなければ必殺は出ない', !ev2.some(e => e.type === 'ultFx'));
}
{
  const s = newState();
  s.hero.hp = 50;
  const ev = W.stepFieldBattle(s, { ...idle, heal: true }, 0.05);
  check('回復アイテムで回復する', s.hero.hp > 50 && s.hero.healItems === 2 && ev.some(e => e.type === 'heroHeal'));
  s.hero.hp = 50; s.hero.healItems = 0; s.hero.healLockUntil = 0;
  W.stepFieldBattle(s, { ...idle, heal: true }, 0.05);
  check('回復アイテムが無ければ回復しない', s.hero.hp === 50);
}

// ---- 勝敗・離脱 ----
{
  const s = newState();
  s.boss.hp = 1;
  const wp = s.weakpoints[0];
  s.hero.x = wp.x; s.hero.z = wp.z;
  const ev = W.stepFieldBattle(s, { ...idle, attack: true }, 0.05);
  check('ボス体力を削り切ると勝利', s.phase === 'win' && ev.some(e => e.type === 'win'));
  const evAfter = W.stepFieldBattle(s, { ...idle, attack: true }, 0.05);
  check('勝利後は状態が進まない', evAfter.length === 0 && s.phase === 'win');
}
{
  const s = newState();
  s.hero.hp = 1;
  s.boss.nextAttackAt = 0.01;
  stepN(s, idle, 2.5);
  check('主人公HP0で敗北', s.phase === 'lose' && s.hero.hp === 0);
}
{
  const s = newState();
  const ev = W.stepFieldBattle(s, { ...idle, leave: true }, 0.05);
  check('いつでも離脱できる', s.phase === 'leave' && ev.some(e => e.type === 'leave'));
}
{
  // 足場の縁で止まる(落下なし)
  const s = newState();
  stepN(s, { ...idle, mx: 1 }, 6);
  check('足場の縁より外へ出ない', Math.hypot(s.hero.x, s.hero.z) <= 16.01,
    `pos=(${s.hero.x.toFixed(1)},${s.hero.z.toFixed(1)})`);
}

// ---- 報酬 ----
{
  const first = W.fieldBattleWhaleReward(true);
  const again = W.fieldBattleWhaleReward(false);
  check('初回報酬は家具・証・コイン', first.coins === 1500 && first.furnitureKey === 'shellpile' && first.proof === true);
  check('再戦報酬はコインだけ', again.coins === 600 && again.furnitureKey === null && again.proof === false);
}

// ---- セーブ互換 ----
{
  W.restoreFieldBattleSaveState({});
  check('旧セーブ(項目なし)は初期値', W.getFieldBattleRecord().whaleCleared === false
    && W.getFieldBattleRecord().whaleWins === 0);
  W.restoreFieldBattleSaveState({ whaleCleared: true, whaleWins: 3, whaleProof: true });
  const rec = W.getFieldBattleRecord();
  check('記録を復元できる', rec.whaleCleared && rec.whaleWins === 3 && rec.whaleProof);
  W.restoreFieldBattleSaveState({ whaleWins: 'x' });
  check('壊れた値は初期値に寄せる', W.getFieldBattleRecord().whaleWins === 0);
  check('save.ts に任意項目 fieldBattle がある', /fieldBattle\?: \{/.test(saveSrc));
  check('save.ts が書き出し・復元・既知項目に登録している',
    /getFieldBattleSaveState/.test(saveSrc) && /restoreFieldBattleSaveState/.test(saveSrc)
    && /'fieldBattle'/.test(saveSrc));
}

// ---- 配線 ----
check('読み込み一覧3か所に field-battle がある',
  srcMainSrc.includes("'js/field-battle.ts'") && indexHtml.includes('js/field-battle.ts')
  && swSrc.includes("'./js/field-battle.js'"));
check('航行からクジラ近接の入口を呼ぶ', /fieldBattleWhaleUpdate/.test(sailingSrc));
check('animate がフィールド戦闘中は専用更新だけを回す',
  /fieldBattleActive === true[\s\S]{0,200}updateFieldBattle/.test(mainSrc));
check('デバッグ用 window.startFieldBattleWhale がある', /startFieldBattleWhale = startFieldBattleWhale/.test(fbSrc));
check('終了時にレンダラーを破棄する(コンテキスト常駐なし)',
  /forceContextLoss/.test(fbSrc) && /fbOverlay\.remove\(\)/.test(fbSrc));
check('主人公本体のHP・胃袋を触らない(戦闘内コピー)',
  !/TRAINER\.hp\s*=/.test(fbSrc) && !/stomach/i.test(fbSrc));

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
