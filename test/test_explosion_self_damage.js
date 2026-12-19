/*
  爆発系の技の自傷ダメージ (2026/12/11 ユーザー決定) の回帰テスト
  ・だいばくはつ・アツアツ大爆発は、使用者の最大HPの10%の自傷を受ける
  ・自傷は使用1回につき1回だけ (全体技でも対象数分は重ならない)
  ・自傷では倒れずHP1で残る (HP1のときは自傷0)
  ・自傷に対して装備反撃・とげの反撃は発動しない (反撃の発動経路を通らない)
  ・敵の爆発系 (だいばくはつ技・アツアツばくはつ等の通常攻撃) も同じ自傷を受ける。
    敵も自傷では倒れない。ボスの追撃では重ねない
  ・協力・アリーナ・PvP でも同じ仕様。PvPは乱数を使わないため両クライアントで一致する
  ・説明文に自傷の量 (最大HPの10%) が書いてある
  実行方法: node test/test_explosion_self_damage.js
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const configSrc = read('js/config.ts');
const partySrc = read('js/party.ts');
const battleCommandsSrc = read('js/battle-commands.ts');
const battleUiSrc = read('js/battle-ui.ts');
const coopSrc = read('js/coop-battle.ts');
const pvpSrc = read('js/pvp-battle.ts');
const onlineRoomSrc = read('js/online-room.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// ---- 定義 ----
check('自傷の割合は最大HPの10%', /const EXPLOSION_SELF_DAMAGE_PCT = 0\.10;/.test(configSrc));
check('だいばくはつに selfDamagePct がある', /fire:\s*\{[^}]*selfDamagePct: 0\.10/.test(configSrc));
check('アツアツ大爆発に selfDamagePct がある', /'たこやき一舟ボンバー':\s*\{[^}]*selfDamagePct: 0\.10/.test(configSrc));
check('技定義の自傷割合が定数と一致する', (() => {
  const m = configSrc.match(/const EXPLOSION_SELF_DAMAGE_PCT = ([\d.]+);/);
  const pct = m ? parseFloat(m[1]) : NaN;
  const fire = configSrc.match(/fire:\s*\{[^}]*selfDamagePct: ([\d.]+)/);
  const tako = configSrc.match(/'たこやき一舟ボンバー':\s*\{[^}]*selfDamagePct: ([\d.]+)/);
  return fire && tako && parseFloat(fire[1]) === pct && parseFloat(tako[1]) === pct;
})());
check('だいばくはつの説明文に自傷の量がある', /てき全員に ばくはつこうげき！ 自分も最大HPの10%のダメージを受ける/.test(configSrc));
check('アツアツ大爆発の説明文に自傷の量がある', /てき全員に大爆発。自分も最大HP10%のダメージ/.test(configSrc));
check('敵の爆発系の通常攻撃名が3件登録されている',
  /EXPLOSION_ENEMY_MOVES[\s\S]{0,200}'アツアツばくはつ'[\s\S]{0,120}'だいばくはつあくび'[\s\S]{0,120}'あつあつスープばくだん'/.test(configSrc));
check('説明文の10%と定数が一致する', (() => {
  const m = configSrc.match(/const EXPLOSION_SELF_DAMAGE_PCT = ([\d.]+);/);
  return m && Math.round(parseFloat(m[1]) * 100) === 10;
})());

// ---- 実関数: calcExplosionSelfDamage / explosionSelfDamageAmount ----
const calc = loadActualFunction('js/config.ts', 'calcExplosionSelfDamage', {}).invoke;
check('最大HP200・10% → 20ダメージ', calc(200, 0.10) === 20);
check('最大HP1617・10% → 162ダメージ', calc(1617, 0.10) === 162);
check('最大HP5・10% → 1ダメージ (最低1)', calc(5, 0.10) === 1);
check('割合0 → 0ダメージ', calc(200, 0) === 0);
check('割合未設定 → 0ダメージ', calc(200, undefined) === 0);

const amount = loadActualFunction('js/config.ts', 'explosionSelfDamageAmount', {
  calcExplosionSelfDamage: calc,
}).invoke;
check('HP満タン200 → 20ダメージ', amount(200, 200, 0.10) === 20);
check('HP15 → 14ダメージ (HP1で残る)', amount(15, 200, 0.10) === 14);
check('HP1 → 0ダメージ (自傷で倒れない)', amount(1, 200, 0.10) === 0);
check('HP0 → 0ダメージ', amount(0, 200, 0.10) === 0);

// ---- 実関数: enemyExplosionSelfDamagePct ----
const enemyPct = loadActualFunction('js/config.ts', 'enemyExplosionSelfDamagePct', {
  EXPLOSION_SELF_DAMAGE_PCT: 0.10,
  EXPLOSION_ENEMY_MOVES: new Set(['アツアツばくはつ', 'だいばくはつあくび', 'あつあつスープばくだん']),
}).invoke;
check('爆発技 (selfDamagePct) はその割合', enemyPct({ selfDamagePct: 0.10 }, 'こうげき') === 0.10);
check('アツアツばくはつ (通常攻撃) は10%', enemyPct(null, 'アツアツばくはつ') === 0.10);
check('だいばくはつあくびは10%', enemyPct(null, 'だいばくはつあくび') === 0.10);
check('あつあつスープばくだんは10%', enemyPct(null, 'あつあつスープばくだん') === 0.10);
check('通常の攻撃名は0%', enemyPct(null, 'こうげき') === 0);
check('技も攻撃名も無ければ0%', enemyPct(null, null) === 0);

// ---- 実関数: applyExplosionSelfDamageToFighter / ToEnemy ----
function makePartyContext() {
  const logs = [];
  const calls = { popupAlly: 0, popupEnemy: 0, skillLog: [] };
  const windowStub = {
    explosionSelfDamageAmount: amount,
    showDamagePopup: (dmg, a, b, side) => { if (side === 'ally') calls.popupAlly++; else calls.popupEnemy++; },
    updateAllyHpList: () => {},
    updateHpBar: () => {},
    skillLogRecordHit: (atk, tgt, dmg, opts) => { calls.skillLog.push({ atk, tgt, dmg, skill: opts && opts.skill }); },
    enemyMeshFor: () => null,
  };
  return { logs, calls, windowStub };
}

const ctx1 = makePartyContext();
const applyToFighter = loadActualFunction('js/party.ts', 'applyExplosionSelfDamageToFighter', {
  window: ctx1.windowStub,
  escapeHtml: (s) => s,
  findModelFor: () => null,
  log: (html) => ctx1.logs.push(html),
}).invoke;
const fighter1 = { name: '龍のひげ飴の精', hp: 200, maxHp: 200 };
applyToFighter(fighter1, { selfDamagePct: 0.10 });
check('味方: 最大HP200で20ダメージ', fighter1.hp === 180, `hp=${fighter1.hp}`);
check('味方: 反動のログが出る', ctx1.logs.some((l) => l.includes('ばくはつの はんどうで 20')));
check('味方: ダメージ数字が出る', ctx1.calls.popupAlly === 1);
const fighter2 = { name: 'たこやき一舟ボンバー', hp: 15, maxHp: 200 };
applyToFighter(fighter2, { selfDamagePct: 0.10 });
check('味方: HP15ではHP1で残る (倒れない)', fighter2.hp === 1, `hp=${fighter2.hp}`);
const fighter3 = { name: 'たこやき一舟ボンバー', hp: 1, maxHp: 200 };
applyToFighter(fighter3, { selfDamagePct: 0.10 });
check('味方: HP1では自傷0', fighter3.hp === 1);
const fighter4 = { name: 'たこやき一舟ボンバー', hp: 200, maxHp: 200 };
applyToFighter(fighter4, { dmgMult: 1.0 });
check('味方: selfDamagePct の無い技では自傷なし', fighter4.hp === 200);

const ctx2 = makePartyContext();
const applyToEnemy = loadActualFunction('js/party.ts', 'applyExplosionSelfDamageToEnemy', {
  window: ctx2.windowStub,
  escapeHtml: (s) => s,
  log: (html) => ctx2.logs.push(html),
}).invoke;
const enemy1 = { type: { name: 'たこやき一舟ボンバー' }, hp: 500, maxHp: 500 };
applyToEnemy(enemy1, 0.10);
check('敵: 最大HP500で50ダメージ', enemy1.hp === 450, `hp=${enemy1.hp}`);
check('敵: 反動のログが出る', ctx2.logs.some((l) => l.includes('ばくはつの はんどうで 50')));
const enemy2 = { type: { name: 'たこやき一舟ボンバー' }, hp: 30, maxHp: 500 };
applyToEnemy(enemy2, 0.10);
check('敵: HP30ではHP1で残る (自傷で倒れない)', enemy2.hp === 1, `hp=${enemy2.hp}`);
const enemy3 = { type: { name: 'たこやき一舟ボンバー' }, hp: 500, maxHp: 500 };
applyToEnemy(enemy3, 0);
check('敵: 割合0では自傷なし', enemy3.hp === 500);

// ---- 配線: 通常戦闘 (味方) ----
check('味方のとくぎ実行で自傷が1回だけ適用される',
  (battleCommandsSrc.match(/applyExplosionSelfDamageToFighter\(fighter, skill\)/g) || []).length === 1);
check('自傷はとげの反撃の後に適用される (反撃で倒れたら受けない)',
  battleCommandsSrc.indexOf('maybeUrchinThornCounterOnEnemyHit(t, fighter)') <
  battleCommandsSrc.indexOf('applyExplosionSelfDamageToFighter(fighter, skill)'));

// ---- 配線: 通常戦闘 (敵) ----
check('敵の行動で自傷が適用される', /applyExplosionSelfDamageToEnemy\(e, selfPct\)/.test(battleUiSrc));
check('ボスの追撃では自傷を重ねない (followUpMult === null のときだけ)',
  /followUpMult === null && e\.hp > 0 && typeof window\.applyExplosionSelfDamageToEnemy/.test(battleUiSrc));
check('敵の自傷割合は技と通常攻撃名の両方で決まる',
  /enemyExplosionSelfDamagePct\(skill, \(e\.type && typeof e\.type\.moveName === 'string'\) \? e\.type\.moveName : null\)/.test(battleUiSrc));

// ---- 配線: アリーナ ----
check('アリーナの敵のとくぎでも自傷が適用される',
  (battleUiSrc.match(/applyExplosionSelfDamageToEnemy\(e, selfPct\)/g) || []).length >= 2);
check('アリーナの敵の通常攻撃でも自傷が適用される',
  /enemyExplosionSelfDamagePct\(null, \(e\.type && typeof e\.type\.moveName === 'string'\) \? e\.type\.moveName : null\)/.test(battleUiSrc));

// ---- 配線: 協力 ----
check('協力の技スナップショットに selfDamagePct がある', /selfDamagePct: skill\.selfDamagePct/.test(coopSrc));
check('協力の技サニタイズで selfDamagePct を切り捨てる', /clampOpt\('selfDamagePct', 0, 0\.5\)/.test(coopSrc));
check('協力の攻撃技解決で自傷が適用される', /skill\.selfDamagePct > 0 && f\.hp > 1/.test(coopSrc));
check('協力の自傷はHP1で残る', /f\.hp = Math\.max\(1, f\.hp - selfDmg\)/.test(coopSrc));
check('協力の自傷は使用1回につき1回 (攻撃技の分岐内)', (() => {
  const attackCase = coopSrc.indexOf("case 'attack':");
  const selfIdx = coopSrc.indexOf('ばくはつの はんどうで');
  const healCase = coopSrc.indexOf("case 'heal':");
  return attackCase >= 0 && selfIdx > attackCase && selfIdx < healCase;
})());

// ---- 配線: PvP ----
check('PvPの技定義に selfDamagePct がある', /selfDamagePct\?: number;/.test(pvpSrc));
check('PvPの攻撃技解決で自傷が適用される', /skill\.selfDamagePct > 0 && actor\.hp > 1/.test(pvpSrc));
check('PvPの自傷はHP1で残る', /actor\.hp = Math\.max\(1, actor\.hp - selfDmg\)/.test(pvpSrc));
check('PvPの自傷は乱数を使わない (両クライアント一致)', (() => {
  const idx = pvpSrc.indexOf('ばくはつの反動');
  const before = pvpSrc.slice(Math.max(0, idx - 600), idx);
  return idx >= 0 && !before.includes('random()');
})());
check('対戦の技直列化に selfDamagePct がある', /selfDamagePct: num\(candidate\.selfDamagePct\)/.test(onlineRoomSrc));
check('対戦の技読み取りで selfDamagePct を切り捨てる', /selfDamagePct: optPosNum\(rawSkill\.selfDamagePct, 0\.5\)/.test(onlineRoomSrc));

// ---- 反撃との相互作用 ----
check('自傷は反撃の発動経路を通らない (自傷ヘルパーは反撃を呼ばない)', (() => {
  const start = partySrc.indexOf('function applyExplosionSelfDamageToFighter');
  const end = partySrc.indexOf('window.applyExplosionSelfDamageToEnemy');
  const body = partySrc.slice(start, end);
  return start >= 0 && !body.includes('maybeEquipCounterAttack') && !body.includes('maybeUrchinThornCounter');
})());
check('自傷では撃破処理を呼ばない (HP1残りのため)', (() => {
  const start = partySrc.indexOf('function applyExplosionSelfDamageToEnemy');
  const end = partySrc.indexOf('window.applyExplosionSelfDamageToEnemy = applyExplosionSelfDamageToEnemy;');
  const body = partySrc.slice(start, end);
  return start >= 0 && !body.includes('handleEnemyDefeated');
})());

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
