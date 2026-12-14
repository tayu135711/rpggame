/**
 * test/test_skill_proc_display.js — 確率で効く技の確率%表示 (2026/12/11 ユーザー要望)
 *
 * 方針:
 * - 味方のとくぎ・必殺のうち確率で効果が付くものは、とくぎ選択画面で
 *   選ぶ前に付与確率が分かる形にする (【40%】【対象ごとに 85%】【必中】等)。
 * - 表示は判定と同じ定義 (hitRate / 状態異常確率 / ULTIMATE_*_CHANCE) から
 *   config.ts の getSkillProcEntries / getUltimateProcEntries で作る。
 *   パネル側は数字を自前で持たない。
 * - 会心は上乗せぶんだけではなく、通常分 (会心バフ・料理ボーナス等) と
 *   合わせた合計と内訳を出す (2026/12/13 実機指摘)。合計と上限は判定と
 *   同じ calcCritRateTotal で計算する。
 * - 状態異常は命中判定を通ってから付くため、実効確率
 *   (hitRate × 付与確率) を出す (2026/12/13)。
 * - 全体技で対象ごとに判定するものは「対象ごとに」と出す。
 * - 必中 (100%) は「必中」と出す (95% の技と見分けられるため)。
 * - 協力・アリーナは通常戦闘のパネルを共用する。対戦 (PvP) は同じ
 *   変換関数を targetMode 基準で使う。
 *
 * 確認すること:
 * 1) 実関数が技定義どおりの表示を作る (代表技の文字列を固定)
 * 2) 全ての味方技 (属性・種族別・進化・装備変更・お絵かき・協力・物語加入)
 *    について、定義の確率と表示%が一致し、確率の無い技は表示が出ない
 * 3) 必殺 (仲間になったボス全種) の表示が判定定数と一致する
 * 4) パネル配線 (通常・選択リスト・対戦) と専用装備の上乗せ反映
 *
 * 実行方法: node test/test_skill_proc_display.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const configSrc = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');
const commandsSrc = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8');
const onlineRoomSrc = fs.readFileSync(path.join(root, 'js', 'online-room.ts'), 'utf8');
const drawSrc = fs.readFileSync(path.join(root, 'js', 'character-draw.ts'), 'utf8');
const coopSrc = fs.readFileSync(path.join(root, 'js', 'coop-battle.ts'), 'utf8');
const partySrc = fs.readFileSync(path.join(root, 'js', 'party.ts'), 'utf8');
const enemyTypesSrc = fs.readFileSync(path.join(root, 'js', 'models-enemy-types.ts'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

let failed = 0;
let passed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  // 署名が複数行で型注釈に { } を含む場合があるため、本体の開き括弧
  // (行末の「) {」や「): 型 {」) から数え始める
  let bodyStart = -1;
  for (let i = start; i < Math.min(lines.length, start + 6); i++) {
    if (/\)\s*(:[^{]+)?\{\s*$/.test(lines[i])) { bodyStart = i; break; }
  }
  if (bodyStart < 0) return null;
  let depth = 0;
  let end = bodyStart;
  for (let i = bodyStart; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    end = i;
    if (depth === 0) break;
  }
  return lines.slice(start, end + 1).join('\n');
}

// --- 1) 実関数の表示 ---
console.log('--- 実関数の表示 ---');
const fnNames = ['calcCritRateTotal', 'skillProcPct', 'getSkillProcEntries', 'formatSkillProcEntry', 'formatSkillProcLabel', 'getUltimateProcEntries', 'formatUltimateProcLabel'];
const fnSrcs = fnNames.map((n) => extractFunction(configSrc, `function ${n}(`));
fnNames.forEach((n, i) => check(`config.ts に ${n} がある`, !!fnSrcs[i]));

const ctx = vm.createContext({ console });
vm.runInContext(transformSync(path.join(root, 'js', 'config.ts'),
  'const ULTIMATE_DEBUFF_CHANCE = 0.35;\nconst ULTIMATE_BIND_CHANCE = 0.4;\nconst CRIT_RATE_CAP = 0.65;\n' + fnSrcs.join('\n')).code
  + '\nglobalThis.getSkillProcEntries = getSkillProcEntries; globalThis.formatSkillProcLabel = formatSkillProcLabel;'
  + ' globalThis.getUltimateProcEntries = getUltimateProcEntries; globalThis.formatUltimateProcLabel = formatUltimateProcLabel;'
  + ' globalThis.calcCritRateTotal = calcCritRateTotal;', ctx);

const label = (skill, opts) => ctx.formatSkillProcLabel(skill, opts);
check('攻撃+攻撃低下40% は【40%】', label({ role: 'attack', atkDebuffMult: 0.7, hitRate: 0.4 }) === '【40%（終盤ボス無効）】', label({ role: 'attack', atkDebuffMult: 0.7, hitRate: 0.4 }));
check('攻撃+足止め25% は【25%】', label({ role: 'attack', bindTarget: true, hitRate: 0.25 }) === '【25%（終盤ボス無効）】');
check('阻害のみ単体95% は【95%】', label({ role: 'debuff', atkDebuffMult: 0.6, hitRate: 0.95, target: 'single' }) === '【95%（終盤ボス無効）】');
check('阻害のみ全体85% は【対象ごとに 85%】', label({ role: 'debuff', atkDebuffMult: 0.58, hitRate: 0.85, target: 'all' }) === '【対象ごとに 85%（終盤ボス無効）】');
check('必中 (hitRate 1) は【必中】', label({ role: 'debuff', bindTarget: true, hitRate: 1, target: 'single' }) === '【必中（終盤ボス無効）】');
check('必中 (hitRate 未設定の足止め) は【必中】', label({ role: 'attack', bindTarget: true }) === '【必中（終盤ボス無効）】');
check('全体+どくは実効確率【対象ごとに 85%】【どく 対象ごとに 34%】(85%×40%)',
  label({ role: 'debuff', atkDebuffMult: 0.58, hitRate: 0.85, target: 'all', poisonChance: 0.4 }) === '【対象ごとに 85%（終盤ボス無効）】【どく 対象ごとに 34%（終盤ボス無効）】',
  label({ role: 'debuff', atkDebuffMult: 0.58, hitRate: 0.85, target: 'all', poisonChance: 0.4 }));
check('単体+こんらんは実効確率【95%】【こんらん 48%（ボスには半分・終盤ボス無効）】(95%×50%)',
  label({ role: 'debuff', bindTarget: true, atkDebuffMult: 0.8, hitRate: 0.95, target: 'single', confuseChance: 0.5 }) === '【95%（終盤ボス無効）】【こんらん 48%（ボスには半分・終盤ボス無効）】',
  label({ role: 'debuff', bindTarget: true, atkDebuffMult: 0.8, hitRate: 0.95, target: 'single', confuseChance: 0.5 }));
check('命中必中 (hitRate未設定) の状態異常は付与確率そのまま',
  label({ role: 'attack', aoe: true, poisonChance: 0.3 }) === '【どく 対象ごとに 30%（終盤ボス無効）】');
check('協力の攻撃役 (statusHitGate=false) は命中と掛けない',
  label({ role: 'attack', hitRate: 0.85, poisonChance: 0.4 }, { statusHitGate: false }) === '【どく 40%（終盤ボス無効）】',
  label({ role: 'attack', hitRate: 0.85, poisonChance: 0.4 }, { statusHitGate: false }));
check('全体攻撃+おこりは【おこり 対象ごとに 30%】',
  label({ role: 'attack', aoe: true, angerChance: 0.3 }) === '【おこり 対象ごとに 30%】');
check('にらみ+会心は【にらみ 15%（ボスには半分・終盤ボス無効）】【会心率 20%（通常0%＋20%）】',
  label({ role: 'attack', glareChance: 0.15, critChance: 0.2 }) === '【にらみ 15%（ボスには半分・終盤ボス無効）】【会心率 20%（通常0%＋20%）】',
  label({ role: 'attack', glareChance: 0.15, critChance: 0.2 }));
check('会心のみは合計と内訳【会心率 50%（通常0%＋50%）】',
  label({ role: 'attack', critChance: 0.5 }) === '【会心率 50%（通常0%＋50%）】');
check('通常分15%+上乗せ20%は【会心率 35%（通常15%＋20%）】',
  label({ role: 'attack', critChance: 0.2 }, { critBaseRate: 0.15 }) === '【会心率 35%（通常15%＋20%）】',
  label({ role: 'attack', critChance: 0.2 }, { critBaseRate: 0.15 }));
check('上限65%にかかったら合計は65%で上限を出す',
  label({ role: 'attack', critChance: 0.35 }, { critBaseRate: 0.6 }) === '【会心率 65%（通常60%＋35%・上限65%）】',
  label({ role: 'attack', critChance: 0.35 }, { critBaseRate: 0.6 }));
check('対戦・協力も上限65% (critCapRate 未指定で同じ)',
  label({ role: 'attack', critChance: 0.35 }, { critBaseRate: 0.6 }) === '【会心率 65%（通常60%＋35%・上限65%）】');
check('calcCritRateTotal は判定と同じ合計・上限 (通常0.15+0.2=0.35、上限0.65)',
  Math.abs(ctx.calcCritRateTotal(0.15, 0.2) - 0.35) < 1e-9
  && ctx.calcCritRateTotal(0.6, 0.35) === 0.65
  && Math.abs(ctx.calcCritRateTotal(0.15, 0.1) - 0.25) < 1e-9
  && ctx.calcCritRateTotal(0, 0) === 0);
check('確率の無い攻撃技は表示なし', label({ role: 'attack', dmgMult: 1.3 }) === '');
check('回復・バフ技は表示なし', label({ role: 'heal', healPct: 0.3 }) === '' && label({ role: 'buff', atkBuffMult: 1.3 }) === '');
check('null は表示なし', label(null) === '');
check('対戦向け上書き (enemyAll) は対象ごとに',
  label({ role: 'debuff', atkDebuffMult: 0.58, hitRate: 0.85 }, { mainPerTarget: true, statusPerTarget: true }) === '【対象ごとに 85%（終盤ボス無効）】');
check('対戦向け上書き (単体) は対象ごとに無し',
  label({ role: 'debuff', atkDebuffMult: 0.58, hitRate: 0.85, target: 'all' }, { mainPerTarget: false, statusPerTarget: false }) === '【85%（終盤ボス無効）】');
// 専用装備の上乗せ後の技 (hitRate 1) は必中表示になる
check('上乗せで100%になった技は【必中】', label({ role: 'debuff', atkDebuffMult: 0.6, hitRate: 1 }) === '【必中（終盤ボス無効）】');

const ultLabel = (typeRef) => ctx.formatUltimateProcLabel(typeRef);
check('必殺デバフは【対象ごとに 35%】', ultLabel({ ultimateEffect: 'debuff' }) === '【対象ごとに 35%（終盤ボス無効）】');
check('必殺どくは【対象ごとに 35%】', ultLabel({ ultimateEffect: 'poison' }) === '【対象ごとに 35%（終盤ボス無効）】');
check('必殺打ち消しは終盤ボスにも効くので注記なし【対象ごとに 35%】', ultLabel({ ultimateEffect: 'dispel' }) === '【対象ごとに 35%】');
check('必殺拘束は【拘束 40%】', ultLabel({ ultimateEffect: 'bind' }) === '【拘束 40%（終盤ボス無効）】');
check('必殺ねむり28%は【ねむり 対象ごとに 28%】', ultLabel({ ultimateEffect: 'sleep', sleepChance: 0.28 }) === '【ねむり 対象ごとに 28%（終盤ボス無効）】');
check('必殺ねむり (未設定) は既定28%', ultLabel({ ultimateEffect: 'sleep' }) === '【ねむり 対象ごとに 28%（終盤ボス無効）】');
check('必殺会心は【会心率 対象ごとに 28%】(そのまま合計)', ultLabel({ ultimateEffect: 'crit', critChance: 0.28 }) === '【会心率 対象ごとに 28%】');
check('必殺すばやさ低下+こんらんは両方出る',
  ultLabel({ ultimateEffect: 'spdDown', ultimateConfuseChance: 0.28 }) === '【対象ごとに 35%（終盤ボス無効）】【こんらん 対象ごとに 28%（終盤ボス無効）】',
  ultLabel({ ultimateEffect: 'spdDown', ultimateConfuseChance: 0.28 }));
check('必殺やけど+おこりは両方出る',
  ultLabel({ ultimateEffect: 'burn', ultimateAngerChance: 0.35 }) === '【対象ごとに 35%（終盤ボス無効）】【おこり 対象ごとに 35%】');
check('必殺自己バフは表示なし', ultLabel({ ultimateEffect: 'selfBuff' }) === '');
check('必殺追撃は表示なし', ultLabel({ ultimateEffect: 'doubleStrike' }) === '');
check('必殺おにぎり雨 (仲間版は追加効果なし) は表示なし', ultLabel({ ultimateEffect: 'onigiriRain', stunOnSurvive: true }) === '');

// --- 2) 全味方技の定義と表示の一致 ---
console.log('--- 全味方技の定義と表示 ---');
function parseSkills(src, srcName) {
  const skills = [];
  const re = /name: '([^']+)'/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    const nameIdx = m.index;
    const start = src.lastIndexOf('{', nameIdx);
    if (start < 0) continue;
    const end = src.indexOf('}', nameIdx);
    if (end < 0) continue;
    const chunk = src.slice(start, end + 1);
    if (!chunk.includes('role:') || !chunk.includes('mpCost:')) continue;
    const num = (key) => {
      const mm = chunk.match(new RegExp(`${key}: ([0-9.]+)`));
      return mm ? parseFloat(mm[1]) : undefined;
    };
    const str = (key) => {
      const mm = chunk.match(new RegExp(`${key}: '([^']+)'`));
      return mm ? mm[1] : undefined;
    };
    const descM = chunk.match(/desc: '([^']*)'/);
    skills.push({
      srcName,
      name: m[1],
      role: str('role'),
      target: str('target'),
      aoe: /aoe: true/.test(chunk),
      bindTarget: /bindTarget: true/.test(chunk) ? true : undefined,
      atkDebuffMult: num('atkDebuffMult'),
      defDebuffMult: num('defDebuffMult'),
      spdDebuffMult: num('spdDebuffMult'),
      hitRate: num('hitRate'),
      confuseChance: num('confuseChance'),
      angerChance: num('angerChance'),
      glareChance: num('glareChance'),
      poisonChance: num('poisonChance'),
      burnChance: num('burnChance'),
      critChance: num('critChance'),
      desc: descM ? descM[1] : '',
    });
  }
  return skills;
}

const allSkills = [
  ...parseSkills(configSrc, 'config.ts'),
  ...parseSkills(drawSrc, 'character-draw.ts'),
  ...parseSkills(coopSrc, 'coop-battle.ts'),
  ...parseSkills(partySrc, 'party.ts'),
];
check('味方技の定義を60件以上拾えた', allSkills.length >= 60, String(allSkills.length));

function expectedLabel(skill) {
  const parts = [];
  const pct = (r) => Math.round(r * 100 + 1e-9);
  if (skill.bindTarget || typeof skill.atkDebuffMult === 'number' || typeof skill.defDebuffMult === 'number' || typeof skill.spdDebuffMult === 'number') {
    const rate = typeof skill.hitRate === 'number' ? skill.hitRate : 1;
    if (rate >= 1) parts.push('【必中（終盤ボス無効）】');
    else if (skill.role === 'debuff' && skill.target === 'all') parts.push(`【対象ごとに ${pct(rate)}%（終盤ボス無効）】`);
    else parts.push(`【${pct(rate)}%（終盤ボス無効）】`);
  }
  const statusPerTarget = skill.target === 'all' || skill.aoe;
  const statuses = [
    ['こんらん', skill.confuseChance, true], ['おこり', skill.angerChance],
    ['にらみ', skill.glareChance, true], ['どく', skill.poisonChance], ['やけど', skill.burnChance],
  ];
  const hitRate = typeof skill.hitRate === 'number' ? skill.hitRate : 1;
  statuses.forEach(([word, rate, bossHalf]) => {
    if (typeof rate === 'number' && rate > 0) {
      const effective = pct(hitRate * rate);
      const note = word === 'おこり' ? '' : bossHalf ? '（ボスには半分・終盤ボス無効）' : '（終盤ボス無効）';
      parts.push(statusPerTarget ? `【${word} 対象ごとに ${effective}%${note}】` : `【${word} ${effective}%${note}】`);
    }
  });
  if (typeof skill.critChance === 'number' && skill.critChance > 0) {
    parts.push(`【会心率 ${pct(skill.critChance)}%（通常0%＋${pct(skill.critChance)}%）】`);
  }
  return parts.join('');
}

let procSkillCount = 0;
allSkills.forEach((skill) => {
  const actual = label(skill);
  const expected = expectedLabel(skill);
  if (expected) procSkillCount++;
  check(`${skill.srcName} ${skill.name}: 表示が定義と一致`, actual === expected, `actual=${actual} expected=${expected}`);
  // 説明文に書かれた%は表示にも出る (説明と表示の食い違い防止)
  const descPcts = [...skill.desc.matchAll(/([0-9]+)%の確率で/g)].map((x) => x[1]);
  descPcts.forEach((p) => {
    check(`${skill.name}: 説明文の ${p}% が表示にもある`, actual.includes(`${p}%`), `actual=${actual} desc=${skill.desc}`);
  });
  if (skill.desc.includes('必ず') && (skill.bindTarget || typeof skill.atkDebuffMult === 'number')) {
    check(`${skill.name}: 「必ず」の技は【必中】表示`, actual.includes('【必中（終盤ボス無効）】'), actual);
  }
});
check('確率で効く味方技が20件以上ある', procSkillCount >= 20, String(procSkillCount));

// 代表技の表示を文字列で固定する
function labelOf(name) {
  const skill = allSkills.find((s) => s.name === name);
  return skill ? label(skill) : '(定義なし)';
}
check('かぜきり は【60%】(星5異次元強化)', labelOf('かぜきり') === '【60%（終盤ボス無効）】', labelOf('かぜきり'));
check('大物一本釣り は【25%】', labelOf('大物一本釣り') === '【25%（終盤ボス無効）】', labelOf('大物一本釣り'));
check('さかなダンス は【こんらん 40%（ボスには半分・終盤ボス無効）】(星5異次元強化)', labelOf('さかなダンス') === '【こんらん 40%（ボスには半分・終盤ボス無効）】', labelOf('さかなダンス'));
check('ゆうきの連撃 は【会心率 7%（通常0%＋7%）】', labelOf('ゆうきの連撃') === '【会心率 7%（通常0%＋7%）】', labelOf('ゆうきの連撃'));
check('のろいのことば は【85%】', labelOf('のろいのことば') === '【85%（終盤ボス無効）】', labelOf('のろいのことば'));
check('もちもちバインド は【85%】', labelOf('もちもちバインド') === '【85%（終盤ボス無効）】', labelOf('もちもちバインド'));
check('期限切れのにおい は【対象ごとに 75%】【こんらん 対象ごとに 11%（ボスには半分・終盤ボス無効）】(75%×15%)', labelOf('期限切れのにおい') === '【対象ごとに 75%（終盤ボス無効）】【こんらん 対象ごとに 11%（ボスには半分・終盤ボス無効）】', labelOf('期限切れのにおい'));
check('にんにく煙幕・大 は【対象ごとに 75%】【どく 対象ごとに 19%（終盤ボス無効）】(75%×25%)', labelOf('にんにく煙幕・大') === '【対象ごとに 75%（終盤ボス無効）】【どく 対象ごとに 19%（終盤ボス無効）】', labelOf('にんにく煙幕・大'));
check('極上パリッと煙幕 は【対象ごとに 70%】', labelOf('極上パリッと煙幕') === '【対象ごとに 70%（終盤ボス無効）】', labelOf('極上パリッと煙幕'));
check('大トロいっせん は【にらみ 15%（ボスには半分・終盤ボス無効）】【会心率 20%（通常0%＋20%）】', labelOf('大トロいっせん') === '【にらみ 15%（ボスには半分・終盤ボス無効）】【会心率 20%（通常0%＋20%）】', labelOf('大トロいっせん'));
check('からあげ大旋回 は【おこり 対象ごとに 22%】', labelOf('からあげ大旋回') === '【おこり 対象ごとに 22%】', labelOf('からあげ大旋回'));
check('秘剣・極上赤身斬り は【会心率 35%（通常0%＋35%）】', labelOf('秘剣・極上赤身斬り') === '【会心率 35%（通常0%＋35%）】', labelOf('秘剣・極上赤身斬り'));
check('にじみラクガキ は【85%】', labelOf('にじみラクガキ') === '【85%（終盤ボス無効）】', labelOf('にじみラクガキ'));
check('からみつきラクガキ は【85%】', labelOf('からみつきラクガキ') === '【85%（終盤ボス無効）】', labelOf('からみつきラクガキ'));
check('するどいラクガキ は【会心率 14%（通常0%＋14%）】', labelOf('するどいラクガキ') === '【会心率 14%（通常0%＋14%）】', labelOf('するどいラクガキ'));
check('カビまみれ は【85%】【どく 17%】(85%×20%)', labelOf('カビまみれ') === '【85%（終盤ボス無効）】【どく 17%（終盤ボス無効）】', labelOf('カビまみれ'));
check('カビの王剣 は【会心率 18%（通常0%＋18%）】', labelOf('カビの王剣') === '【会心率 18%（通常0%＋18%）】', labelOf('カビの王剣'));
check('いやしのしずく は表示なし', labelOf('いやしのしずく') === '', labelOf('いやしのしずく'));
check('ゆうきの一撃 は表示なし', labelOf('ゆうきの一撃') === '', labelOf('ゆうきの一撃'));
check('みんな応援！ は表示なし', labelOf('みんな応援！') === '', labelOf('みんな応援！'));

// --- 3) 必殺 (仲間になったボス全種) の表示 ---
console.log('--- 必殺の表示 ---');
const typeChunks = enemyTypesSrc.split(/\n  \{ name: '/).slice(1);
let ultProcCount = 0;
let bossCount = 0;
typeChunks.forEach((chunk) => {
  if (!chunk.includes('bodySlam: true')) return;
  bossCount++;
  const nameM = chunk.match(/^([^']+)'/);
  const name = nameM ? nameM[1] : '(不明)';
  const effM = chunk.match(/ultimateEffect: '(\w+)'/);
  const num = (key) => {
    const mm = chunk.match(new RegExp(`${key}: ([0-9.]+)`));
    return mm ? parseFloat(mm[1]) : undefined;
  };
  const typeRef = {
    ultimateEffect: effM ? effM[1] : undefined,
    sleepChance: num('sleepChance'),
    critChance: num('critChance'),
    ultimateConfuseChance: num('ultimateConfuseChance'),
    ultimateAngerChance: num('ultimateAngerChance'),
  };
  const actual = ultLabel(typeRef);
  const pct = (r) => Math.round(r * 100 + 1e-9);
  const parts = [];
  const debuffEffects = ['debuff', 'defDown', 'spdDown', 'poison', 'burn', 'dispel'];
  if (debuffEffects.includes(typeRef.ultimateEffect)) parts.push(typeRef.ultimateEffect === 'dispel' ? '【対象ごとに 35%】' : '【対象ごとに 35%（終盤ボス無効）】');
  else if (typeRef.ultimateEffect === 'bind') parts.push('【拘束 40%（終盤ボス無効）】');
  else if (typeRef.ultimateEffect === 'sleep') parts.push(`【ねむり 対象ごとに ${pct(typeRef.sleepChance ?? 0.28)}%（終盤ボス無効）】`);
  else if (typeRef.ultimateEffect === 'crit') parts.push(`【会心率 対象ごとに ${pct(typeRef.critChance ?? 0.28)}%】`);
  if (typeRef.ultimateConfuseChance > 0) parts.push(`【こんらん 対象ごとに ${pct(typeRef.ultimateConfuseChance)}%（終盤ボス無効）】`);
  if (typeRef.ultimateAngerChance > 0) parts.push(`【おこり 対象ごとに ${pct(typeRef.ultimateAngerChance)}%】`);
  const expected = parts.join('');
  if (expected) ultProcCount++;
  check(`${name} の必殺表示が判定と一致`, actual === expected, `actual=${actual} expected=${expected} effect=${typeRef.ultimateEffect}`);
});
check('ボス級 (bodySlam) を20種以上拾えた', bossCount >= 20, String(bossCount));
check('確率で効く必殺が15種以上ある', ultProcCount >= 15, String(ultProcCount));

// --- 4) パネル配線 ---
console.log('--- パネル配線 ---');
check('config.ts が window へ表示関数を公開する',
  configSrc.includes('(window as any).formatSkillProcLabel = formatSkillProcLabel;')
  && configSrc.includes('(window as any).formatUltimateProcLabel = formatUltimateProcLabel;'));
check('通常パネルが確率タグを出す', commandsSrc.includes('skill-proc-tag') && commandsSrc.includes('getSkillPanelProcLabel(activeFighter, skill, isUltimateSkill)'));
check('選択リストが確率を出す', commandsSrc.includes('skill-choice-proc') && commandsSrc.includes('getSkillPanelProcLabel(fighter, c.skill, !c.isSecond)'));
check('専用装備の上乗せを表示に反映する', commandsSrc.includes('applySignatureSkillAdjust(fighter, skill)') && commandsSrc.includes('window.formatSkillProcLabel(effSkill, {'));
check('通常パネルは会心の通常分 (バフ+料理) を渡す', commandsSrc.includes('critBaseRate: critBuff + mealCrit'));
check('判定 (fighterCritChance) も表示と同じ calcCritRateTotal を使う',
  commandsSrc.includes('calcCritRateTotal(buff + mealCrit, own)'));
check('config.ts が calcCritRateTotal と上限を window へ公開する',
  configSrc.includes('(window as any).calcCritRateTotal = calcCritRateTotal;')
  && configSrc.includes('const CRIT_RATE_CAP = 0.65;'));
check('協力では必殺の確率を出さない (追加効果が無いため)', commandsSrc.includes('isUltimate && !(fighter as any).isCoopFighter'));
check('対戦パネルが確率タグを出す', onlineRoomSrc.includes('skill-proc-tag') && onlineRoomSrc.includes('window.formatSkillProcLabel(skill as unknown as SkillDef'));
check('対戦の選択リストが確率を出す', onlineRoomSrc.includes('skill-choice-proc') && onlineRoomSrc.includes('entryProcLabel'));
check('対戦は enemyAll を対象ごとに判定として表示する', onlineRoomSrc.includes("mainPerTarget: skill.targetMode === 'enemyAll'"));
check('対戦パネルは会心の通常分 (素+バフ) を渡し上限は通常と同じ65%',
  onlineRoomSrc.includes('critBaseRate: pvpCritBaseRate') && !onlineRoomSrc.includes('critCapRate: 1'));
check('CSS に確率タグのスタイルがある', cssSrc.includes('.skill-proc-tag') && cssSrc.includes('.skill-choice-proc'));
// 2026/12/13 確率標準B (技系のみ) の判定定数
check('ULTIMATE_DEBUFF_CHANCE = 0.35', /const ULTIMATE_DEBUFF_CHANCE = 0\.35;/.test(configSrc));
check('ULTIMATE_BIND_CHANCE = 0.4', /const ULTIMATE_BIND_CHANCE = 0\.4;/.test(configSrc));
check('CRIT_RATE_CAP = 0.65', /const CRIT_RATE_CAP = 0\.65;/.test(configSrc));

console.log(`\n結果: ${passed} 件成功 / ${failed} 件失敗`);
if (failed > 0) process.exit(1);
