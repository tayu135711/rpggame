// test_audit_bu_battle_commands2_1225.js — リリース前チェック周BU(2026/12/25)
// 戦闘コマンド・とくぎ・必殺の表示と実判定(2巡目):
//  1. とくぎ対象選択「えらぶ」の二重押しで同じキャラの行動が2件積まれ、
//     次のキャラの番を飛ばしていた(queueActionに二重登録ガードが無かった)。
//  2. コマンド確定直後はボタンが次のキャラ用に有効化されるため、
//     二重押し・決定キー長押しの2回目が次のキャラの同じコマンドになっていた。
//  3. とくぎ「つかう」はパネルが閉じていても確定でき、残留ボタンの
//     Enter連打で次のキャラのとくぎまで確定していた(周BO道具確定の同系統)。
// 数値・判定・報酬・解放条件・セーブ形式は変えない(入力ガードのみ)。
// 食中毒中のため・総攻撃がランダム化しない件は仕様の可能性があるため
// 現状確認に留め、ここでは変えない。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const battleUi = read('js/battle-ui.ts');
const battleCmd = read('js/battle-commands.ts');
const config = read('js/config.ts');
const enemyTypes = read('js/models-enemy-types.ts');
const battleEffects = read('js/battle-effects.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` :: ${detail}` : ''}`); }
}

// ---- 1. queueAction 実関数: 二重登録・連打・自動行動・返却 ----
function setupQueue() {
  const pendingActions = [];
  const queuedFighters = [];
  let nowMs = 100000;
  let nextCalls = 0;
  const ctx = {
    console,
    pendingActions,
    queuedFighters,
    lastPlayerCommandQueuedAt: -1000,
    performance: { now: () => nowMs },
    isFoodPoisonBattleActive: () => false,
    setActionButtons: () => {},
    nextActor: () => { nextCalls++; },
    battlePresentationGuard: (_label, fn) => fn(),
    log: () => {},
    escapeHtml: (s) => s,
    pickFoodPoisonRandomAction: () => ({ label: 'こうげき', isDefend: false, run: () => {} }),
  };
  ctx.window = ctx;
  const queueAction = loadActualFunction('js/battle-ui.ts', 'queueAction', ctx).invoke;
  return {
    queueAction, pendingActions, queuedFighters,
    advance: (ms) => { nowMs += ms; },
    nextCalls: () => nextCalls,
  };
}
{
  const A = { name: 'A', spd: 10 };
  const B = { name: 'B', spd: 10 };

  // 同じキャラの二重登録(対象選択の二重押し再現)
  let s = setupQueue();
  s.queueAction(A, () => {});
  s.advance(1000);
  let refunded = 0;
  s.queueAction(A, () => {}, { refund: () => { refunded++; } });
  check('同じキャラは1ラウンドに1件だけ積まれる', s.pendingActions.length === 1
    && s.queuedFighters.length === 1 && s.nextCalls() === 1,
    `pending=${s.pendingActions.length} next=${s.nextCalls()}`);
  check('二重登録を弾いたとき消費済みは返却される', refunded === 1);

  // 二重押し: A確定直後のB確定は受け付けない(次のキャラの行動を奪わない)
  s = setupQueue();
  s.queueAction(A, () => {});
  s.advance(80);
  refunded = 0;
  s.queueAction(B, () => {}, { refund: () => { refunded++; } });
  check('確定直後(80ms)の次のキャラ確定は受け付けない',
    s.pendingActions.length === 1 && s.queuedFighters[0] === A && refunded === 1,
    `pending=${s.pendingActions.length}`);

  // 長押し連打: 弾いた試行でも窓が延び、連打が続く間は入らない
  s.advance(200);
  s.queueAction(B, () => {});
  s.advance(200);
  s.queueAction(B, () => {});
  check('連打が続く間は次のキャラ確定が入らない', s.pendingActions.length === 1);
  s.advance(300);
  s.queueAction(B, () => {});
  check('連打が止んでから押せば次のキャラも確定できる',
    s.pendingActions.length === 2 && s.queuedFighters[1] === B);

  // 自動行動(ゲスト・こんらん・ため発動)は連打ガード対象外
  s = setupQueue();
  s.queueAction(A, () => {});
  s.queueAction(B, () => {}, { auto: true });
  check('自動行動は確定直後でも積まれる', s.pendingActions.length === 2);

  // 「もどる」・ラウンド開始でガードを解く(選び直しを塞がない)
  check('もどる/ラウンド開始で連打ガードを解く',
    (battleUi.match(/lastPlayerCommandQueuedAt = -1000;/g) || []).length >= 3);
  // 決定キー長押しの repeat は戦闘ボタンだけ止める
  check('決定キー長押し(repeat)は戦闘ボタンを再起動しない',
    battleUi.includes("if (!event.repeat || !battleState) return;")
    && battleUi.includes("target.closest('#battle-overlay')"));
}

// ---- 2. とくぎパネル・対象選択の確定ガード(周BO同系統) ----
{
  const skillUse = battleCmd.slice(battleCmd.indexOf('btnSkillUse.addEventListener'),
    battleCmd.indexOf('btnSkillUse.addEventListener') + 1400);
  check('とくぎ「つかう」はパネルが開いている間だけ確定できる',
    skillUse.includes("if (skillPanel && skillPanel.style.display !== 'flex') return;"));
  const targetBtn = battleCmd.slice(battleCmd.indexOf("button[data-skill-target]"),
    battleCmd.indexOf("button[data-skill-target]") + 900);
  check('とくぎ対象「えらぶ」はパネル表示中かつ本人の番だけ確定できる',
    targetBtn.includes("if (itemPanel && itemPanel.style.display !== 'flex') return;")
    && targetBtn.includes('activeFighter !== fighter'));
  // 道具確定(周BO)のガードが残っている回帰
  check('道具確定の二重押しガードが残っている(周BO回帰)',
    (battleCmd.match(/if \(itemPanel && itemPanel\.style\.display !== 'flex'\) return;/g) || []).length >= 3);
}

// ---- 3. とくぎ全定義の説明文と実判定の機械照合 ----
function objectsWith(file, marker) {
  const src = read(file);
  const out = [];
  let i = 0;
  while (true) {
    const idx = src.indexOf(marker, i);
    if (idx < 0) break;
    i = idx + marker.length;
    let depth = 0;
    let start = -1;
    for (let j = idx; j >= 0; j--) {
      const c = src[j];
      if (c === '}') depth++;
      else if (c === '{') { if (depth === 0) { start = j; break; } depth--; }
    }
    if (start < 0) continue;
    depth = 0;
    let end = -1;
    let inStr = null;
    for (let j = start; j < src.length; j++) {
      const c = src[j];
      if (inStr) { if (c === inStr && src[j - 1] !== '\\') inStr = null; continue; }
      if (c === "'" || c === '"' || c === '`') { inStr = c; continue; }
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) { end = j; break; } }
    }
    if (end < 0) continue;
    const before = src.slice(Math.max(0, start - 80), start);
    const keyM = before.match(/(?:'([^']+)'|(\w+))\s*:\s*$/);
    out.push({ file, key: keyM ? (keyM[1] || keyM[2]) : '?', text: src.slice(start, end + 1) });
  }
  const seen = new Set();
  return out.filter((o) => {
    const k = o.file + o.key + o.text.slice(0, 80);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
function parseObj(text) {
  const o = {};
  const re = /(\w+)\s*:\s*('[^']*'|true|false|-?[\d.]+)/g;
  let m;
  while ((m = re.exec(text))) {
    let v = m[2];
    if (v.startsWith("'")) v = v.slice(1, -1);
    else if (v === 'true') v = true;
    else if (v === 'false') v = false;
    else v = parseFloat(v);
    o[m[1]] = v;
  }
  return o;
}
{
  const skills = [];
  for (const f of ['js/config.ts', 'js/character-draw.ts', 'js/party.ts']) {
    for (const o of objectsWith(f, 'desc:')) {
      const p = parseObj(o.text);
      if (p.role && p.name) skills.push({ ...p, _key: o.key });
    }
  }
  check(`とくぎ定義を機械抽出できる(${skills.length}件)`, skills.length >= 120, String(skills.length));
  const issues = [];
  const has = (d, ws) => ws.some((w) => d.includes(w));
  for (const s of skills) {
    const d = s.desc || '';
    const id = `${s._key}/${s.name}`;
    const turnFields = ['buffTurns', 'debuffTurns', 'tauntTurns', 'bindTurns', 'counterTurns',
      'coverTurns', 'confuseTurns', 'angerTurns', 'glareTurns', 'poisonTurns', 'burnTurns']
      .filter((f) => s[f] != null).map((f) => s[f]);
    for (const m of d.matchAll(/(\d+)ターン/g)) {
      const n = +m[1];
      // ため攻撃の「1ターンためて」は chargeMult の説明で持続ターンではない
      if (s.chargeMult && n === 1) continue;
      if (!turnFields.includes(n)) issues.push(`${id}: desc ${n}ターン vs ${turnFields} :: ${d}`);
    }
    const pctFields = ['healPct', 'revivePct', 'selfDamagePct', 'poisonPct', 'burnPct',
      'lifestealPct', 'critChance', 'critBuffPct', 'confuseChance', 'angerChance',
      'glareChance', 'poisonChance', 'burnChance', 'hitRate']
      .filter((f) => s[f] != null).map((f) => Math.round(s[f] * 100));
    for (const m of d.matchAll(/(\d+(?:\.\d+)?)%/g)) {
      if (!pctFields.includes(+m[1])) issues.push(`${id}: desc ${m[1]}% vs ${pctFields} :: ${d}`);
    }
    for (const m of d.matchAll(/MP(\d+)/g)) {
      if (+m[1] !== s.mpCost && +m[1] !== s.mpRestore) {
        issues.push(`${id}: desc MP${m[1]} vs mpCost ${s.mpCost} mpRestore ${s.mpRestore} :: ${d}`);
      }
    }
    const aoe = s.aoe === true || s.target === 'all';
    if (has(d, ['てき全員', '敵全員', 'てき全体', '敵全体', '全体攻撃', '全体こうげき'])
        && !aoe && s.role !== 'buff' && !s.coverTurns) {
      issues.push(`${id}: desc全体 but aoe=${s.aoe} target=${s.target} :: ${d}`);
    }
    if (has(d, ['てき1体', '敵1体']) && aoe) issues.push(`${id}: desc敵1体 but aoe/all :: ${d}`);
    if (has(d, ['みかた1人', '味方1人']) && s.target !== 'single' && s.role !== 'revive') {
      issues.push(`${id}: desc味方1人 but target=${s.target} :: ${d}`);
    }
    const kw = [
      ['healPct', ['回復']], ['revivePct', ['復活']], ['poisonChance', ['どく', '毒']],
      ['burnChance', ['やけど']], ['confuseChance', ['こんらん']],
      ['angerChance', ['おこり', 'おこら']], ['glareChance', ['にらみ', 'うごけなく', '足止め']],
      ['bindTarget', ['うごけなく', '足止め', 'からめ', '止める']],
      ['critChance', ['会心']], ['critBuffPct', ['会心']],
      ['lifestealPct', ['吸', '回復']], ['mpRestore', ['MP']],
      ['cleanse', ['状態異常', '治す']], ['counterTurns', ['反撃']],
      ['coverTurns', ['かばう']], ['chargeMult', ['ため']],
      ['mimic', ['まね']], ['desperate', ['HPが', '背水']],
      ['nutritionGain', ['栄養']], ['selfDamagePct', ['自分も']],
      ['atkBuffMult', ['こうげき', '攻撃']],
      ['defBuffMult', ['ダメージを', '守り', '守る', 'ぼうぎょ', '防御']],
      ['spdBuffMult', ['速く', 'すばやさ']],
      ['atkDebuffMult', ['こうげき', '攻撃']],
      ['defDebuffMult', ['ぼうぎょ', '防御', 'ダメージ']],
      ['spdDebuffMult', ['すばやさ', '遅く']],
      ['tauntTurns', ['ひきつけ', '引きつけ']],
      ['hits', ['段', '連撃', '回', '連続']],
    ];
    for (const [f, ws] of kw) {
      if (s[f] != null && s[f] !== false && !has(d, ws)) {
        issues.push(`${id}: field ${f}=${s[f]} not in desc :: ${d}`);
      }
    }
    if (s.mpCost == null) issues.push(`${id}: no mpCost`);
  }
  check('とくぎ説明文(対象・ターン・%・MP・効果)と実判定が全定義で一致',
    issues.length === 0, issues.slice(0, 10).join(' / '));
}

// ---- 4. ボス必殺(敵版・味方版)の説明と効果の照合 ----
{
  const parts = enemyTypes.split(/\n  \{ name: /).slice(1);
  const bosses = [];
  for (const p of parts) {
    const name = (p.match(/^'([^']+)'/) || [])[1];
    const get = (k) => { const m = p.match(new RegExp(`${k}:\\s*'([^']*)'`)); return m ? m[1] : null; };
    if (get('ultimateEffect') || get('ultimateDesc')) {
      bosses.push({
        name, effect: get('ultimateEffect'), desc: get('ultimateDesc'),
        allyDesc: get('allyUltimateDesc'),
        confuse: /ultimateConfuseChance:/.test(p),
        anger: /ultimateAngerChance:/.test(p),
      });
    }
  }
  check(`ボス必殺定義を機械抽出できる(${bosses.length}件)`, bosses.length >= 35, String(bosses.length));
  const kw = {
    crit: ['会心'], trueDamage: ['貫く', '貫かれて'], bind: ['うごけなく', 'からめ'],
    debuff: ['下げる'], defDown: ['ぼうぎょ', '防御'],
    spdDown: ['すばやさ', 'にぶく'], poison: ['どく'], burn: ['やけど'],
    sleep: ['ねむけ', '眠'], doubleStrike: ['二度', '追撃', 'たたみかける'],
    lifesteal: ['吸', '回復'], guardUp: ['ぼうぎょ', '守り', '構え'],
    selfBuff: ['こうげきりょく', 'あげる', '上げる'],
    dispel: ['消', '解除', 'はがす', '打ち消'],
    onigiriRain: ['おにぎり', 'バーガー'],
  };
  const issues = [];
  for (const b of bosses) {
    const ws = kw[b.effect];
    if (!ws) { issues.push(`${b.name}: unknown effect ${b.effect}`); continue; }
    const ally = b.allyDesc || b.desc || '';
    if (!ws.some((w) => ally.includes(w))) issues.push(`${b.name} ally ${b.effect} :: ${ally}`);
    if (b.desc && !ws.some((w) => b.desc.includes(w))) issues.push(`${b.name} enemy ${b.effect} :: ${b.desc}`);
    if (b.confuse && !ally.includes('こんらん')) issues.push(`${b.name} confuse :: ${ally}`);
    if (b.anger && !ally.includes('おこり')) issues.push(`${b.name} anger :: ${ally}`);
  }
  check('ボス必殺の説明(敵版・味方版)と効果が全定義で一致',
    issues.length === 0, issues.slice(0, 10).join(' / '));
  // 味方版ボス必殺は全体攻撃である旨(周H前置+aoe)の回帰
  check('味方ボス必殺は全体攻撃として説明・対象表示される',
    battleCmd.includes('てき全体にダメージ。${ultRawDesc}')
    && battleCmd.includes('aoe: true'));
  check('trueDamage必殺の味方版説明に「守りを貫く」(周AL回帰)',
    enemyTypes.includes("allyUltimateDesc: '守りを貫くハサミでてき全員を押しつぶす（威力1.3倍）'")
    && enemyTypes.includes("allyUltimateDesc: '守りを貫く冷気で全体攻撃（威力1.55倍）'"));
  // 状態異常無効装備のモード例外表示(周K回帰)
  check('状態異常無効装備は協力・部屋コード対戦で効かない旨を表示',
    config.includes('状態異常を受けず') && config.includes('（協力・部屋コード対戦では効かない）'));
}

// ---- 5. ため攻撃・食中毒の仕様回帰 ----
{
  // ため発動失敗でもためが残る: impairment return より前に chargingSkill を消していない
  const impair = battleCmd.slice(battleCmd.indexOf('const preSkillImpairment'),
    battleCmd.indexOf('const preSkillImpairment') + 900);
  check('ため発動失敗ではためが残りログでも明示する',
    impair.includes('ためは のこっている！') && !impair.includes('chargingSkill = null'));
  check('食中毒中はコマンドがランダムになり例外をログで明示する',
    battleUi.includes('にげる・どうぐ・総攻撃・ためた技の発動は 乱れない。つかまえるは できない')
    && battleUi.includes('function pickFoodPoisonRandomAction'));
  check('食中毒は3ターン以内に勝てないとゲームオーバー',
    battleUi.includes('3ターン以内に 勝てなかったため ゲームオーバー')
    && battleUi.includes('foodPoisonRoundsLeft'));
}

// ---- 6. クラーケン・ファイター・戦闘終了後常駐表示の回帰 ----
{
  check('クラーケンは全攻撃全体・部屋コード対戦では単体の表示',
    config.includes('こうげき・とくぎ・必殺のすべてが全体こうげき（部屋コード対戦では単体）')
    && config.includes('function isAllAttacksAoeType'));
  check('ファイター系必殺は拳だけ(剣等を出さない)',
    battleEffects.includes("weaponKey === 'salsafist' || weaponKey === 'panfist' || weaponKey === 'burgerfist'")
    && battleEffects.includes('剣・棍棒・へらは出さない'));
  const endBattle = battleUi.slice(battleUi.indexOf('function endBattle()'),
    battleUi.indexOf('function endBattle()') + 9000);
  check('戦闘終了で常駐表示・モデル・状態を片付ける',
    endBattle.includes('clearBattleTransientEffects')
    && endBattle.includes('clearBattleModels')
    && endBattle.includes('resetFighterBattleStatus')
    && endBattle.includes('cancelBattleOverlays'));
  check('package.json に本テストが登録されている',
    pkg.scripts.test.includes('test_audit_bu_battle_commands2_1225.js'));
}

console.log(`\ntest_audit_bu_battle_commands2_1225: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
