/**
 * test/test_skill_panel_choice.js — とくぎパネル内の技の選択リスト (2026/12/04)
 *
 * ユーザーの要望で、第2のとくぎ(ボス級の仲間の属性とくぎ)の出し方を変更した:
 *   旧: コマンド列の独立ボタン(btn-skill2)から開く
 *   新: コマンド列に枠は持たず、「とくぎ！」を開いた先のパネル内の選択リストで選ぶ
 *
 * 確認すること:
 * 1) コマンド列に btn-skill2 が無い(index.html / battle-ui.ts / battle-commands.ts / 対戦)
 * 2) パネル内に選択リストの置き場(#skill-panel-list)がある
 * 3) ボス級の仲間では2つの技が並び、初期表示は第1のとくぎ(必殺技)
 * 4) 属性とくぎの行を選ぶと、詳細と「つかう」の対象が属性とくぎに切り替わる
 * 5) 必殺技の行を選び直すと戻る
 * 6) MP不足のときは、選んだ技に対して「つかう」が押せない(従来どおり)
 * 7) 技が1つだけの仲間では選択リストが出ない(従来のパネルのまま)
 *
 * battle-commands.ts の関数を抜き出して vm で動かす(既存のテストと同じ形)。
 * 実行方法: node test/test_skill_panel_choice.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const commandsSrc = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8');
const uiSrc = fs.readFileSync(path.join(root, 'js', 'battle-ui.ts'), 'utf8');
const lifecycleSrc = fs.readFileSync(path.join(root, 'js', 'runtime-lifecycle.ts'), 'utf8');
const onlineRoomSrc = fs.readFileSync(path.join(root, 'js', 'online-room.ts'), 'utf8');
const indexSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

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
  // (行末の「) {」や「): 型 {」) から数え始める (2026/12/11 確率表示の関数対応)
  let bodyStart = -1;
  for (let i = start; i < Math.min(lines.length, start + 6); i++) {
    if (/\)\s*(:[^{]+)?\{\s*$/.test(lines[i])) { bodyStart = i; break; }
  }
  if (bodyStart < 0) return null;
  let depth = 0;
  let end = bodyStart;
  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i];
    for (const ch of line) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    end = i;
    if (depth <= 0) break;
  }
  return lines.slice(start, end + 1).join('\n');
}

// ---------- 1) 出し方の静的確認 ----------
console.log('--- 1) コマンド列に独立ボタンが無いこと ---');
check('index.html に btn-skill2 ボタンが無い', !indexSrc.includes('id="btn-skill2"') && !indexSrc.includes('id="skill2-text"'));
check('battle-ui.ts に btnSkill2 の定数が無い', !uiSrc.includes('btnSkill2'));
check('battle-commands.ts に btnSkill2 のハンドラが無い', !commandsSrc.includes('btnSkill2'));
check('対戦(online-room.ts)も btn-skill2 に触れていない', !onlineRoomSrc.includes('btn-skill2'));
check('とくぎパネル内に選択リストの置き場がある', indexSrc.includes('id="skill-panel-list"'));
check('選択リストはパネルの中(タイトルと本文の間)にある',
  indexSrc.indexOf('id="skill-panel"') < indexSrc.indexOf('id="skill-panel-list"')
  && indexSrc.indexOf('id="skill-panel-list"') < indexSrc.indexOf('id="skill-panel-body"'));

// ---------- 2〜7) パネルの振る舞い ----------
console.log('--- 2) パネル選択の振る舞い ---');

function fakeEl() {
  return {
    textContent: '',
    innerHTML: '',
    disabled: false,
    style: {},
    dataset: {},
    _listeners: {},
    _buttons: [],
    addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); },
    click() { (this._listeners.click || []).forEach((fn) => fn()); },
    querySelectorAll() {
      // renderSkillChoiceList が作った行ボタン(data-skill-choice)を再現する
      const out = [];
      const re = /data-skill-choice="(primary|second)"/g;
      let m;
      while ((m = re.exec(this.innerHTML))) {
        const btn = fakeEl();
        btn.dataset.skillChoice = m[1];
        // 行の class も innerHTML から拾っておく(選択中・MP不足の確認用)
        const before = this.innerHTML.slice(0, m.index);
        const classMatch = before.match(/class="([^"]*)"[^>]*$/);
        btn.className = classMatch ? classMatch[1] : '';
        out.push(btn);
      }
      this._buttons = out;
      return out;
    },
  };
}

const skillPanelListEl = fakeEl();
const skillPanelNameEl = fakeEl();
const skillPanelDescEl = fakeEl();
const skillPanelMpEl = fakeEl();
const btnSkillUse = fakeEl();

const ctx = vm.createContext({
  window: {
    ELEMENT_SKILLS: {
      fire: { role: 'attack', name: 'だいばくはつ', desc: 'ほのおの全体こうげき', mpCost: 12 },
      water: { role: 'attack', name: 'みずバースト', desc: 'みずのこうげき', mpCost: 12 },
    },
    ALLY_SKILL_PROFILES: {},
  },
  skillPanelListEl,
  skillPanelNameEl,
  skillPanelDescEl,
  skillPanelMpEl,
  btnSkillUse,
});

const configSrc = fs.readFileSync(path.join(root, 'js', 'config.ts'), 'utf8');
const parts = [
  'let activeFighter = null;',
  'const ULTIMATE_DEBUFF_CHANCE = 0.35;',
  'const ULTIMATE_BIND_CHANCE = 0.4;',
  'const CRIT_RATE_CAP = 0.9;',
  extractFunction(configSrc, 'function calcCritRateTotal'),
  extractFunction(configSrc, 'function skillProcPct'),
  extractFunction(configSrc, 'function getSkillProcEntries'),
  extractFunction(configSrc, 'function formatSkillProcEntry'),
  extractFunction(configSrc, 'function formatSkillProcLabel'),
  extractFunction(configSrc, 'function getUltimateProcEntries'),
  extractFunction(configSrc, 'function formatUltimateProcLabel'),
  'window.formatSkillProcLabel = formatSkillProcLabel;',
  'window.formatUltimateProcLabel = formatUltimateProcLabel;',
  extractFunction(lifecycleSrc, 'function escapeHtml'),
  extractFunction(commandsSrc, 'function getFighterSkillInfo'),
  extractFunction(commandsSrc, 'function getFighterSecondSkillInfo'),
  extractFunction(commandsSrc, 'function getSkillTargetLabel'),
  extractFunction(commandsSrc, 'function getSkillPanelProcLabel'),
  (commandsSrc.match(/let skillPanelSkillOverride[^;]*;/) || [null])[0],
  extractFunction(commandsSrc, 'function renderSkillChoiceList'),
  extractFunction(commandsSrc, 'function renderSkillPanel'),
  'window.getFighterSecondSkillInfo = getFighterSecondSkillInfo;',
  'function __setActiveFighter(f) { activeFighter = f; }',
  'function __getOverride() { return skillPanelSkillOverride; }',
  'function __resetOverride() { skillPanelSkillOverride = null; }',
];
check('必要な関数が全部抜き出せる', parts.every(Boolean));

const js = transformSync(path.join(root, 'js', 'battle-commands.ts'), parts.join('\n')).code;
const api = vm.runInContext(
  '(function(){\n' + js + '\n;return { renderSkillPanel, __setActiveFighter, __getOverride, __resetOverride };\n})()',
  ctx,
);

// ボス級の仲間(捕獲したボス: bodySlam あり)。必殺技は moveName、属性とくぎは火のだいばくはつ
const bossAlly = {
  name: 'カニロード', element: 'fire', level: 20, mp: 30,
  typeRef: { name: 'カニロード', bodySlam: true, moveName: 'カニロード・スマッシュ', ultimateEffect: 'debuff', ultimateDesc: 'てき ぜんいんに必殺の全体こうげき' },
};
// ふつうの仲間(技は1つだけ)
const normalAlly = {
  name: 'カニマン', element: 'water', level: 20, mp: 30,
  typeRef: { name: 'カニマン' },
  skillProfile: { role: 'attack', name: 'みずでっぽう', desc: 'みずのこうげき', mpCost: 5 },
};

// 3) ボス級: 2つの技が並び、初期表示は必殺技
api.__resetOverride();
api.__setActiveFighter(bossAlly);
api.renderSkillPanel();
check('ボス級では選択リストが表示される', skillPanelListEl.style.display === '' && skillPanelListEl.innerHTML.length > 0);
check('選択リストに必殺技と属性とくぎの2行がある',
  skillPanelListEl.innerHTML.includes('カニロード・スマッシュ') && skillPanelListEl.innerHTML.includes('だいばくはつ')
  && skillPanelListEl.innerHTML.includes('data-skill-choice="primary"') && skillPanelListEl.innerHTML.includes('data-skill-choice="second"'));
// 2026/12/08 変更: 選択行が一目で分かる (▶・対象ラベル・aria-pressed)
check('選択行に▶マークと対象ラベルが出る',
  skillPanelListEl.innerHTML.includes('skill-choice-mark')
  && skillPanelListEl.innerHTML.includes('skill-choice-target')
  && skillPanelListEl.innerHTML.includes('aria-pressed="true"'));
const cssSrc = require('fs').readFileSync(require('path').join(__dirname, '..', 'css', 'style.css'), 'utf8');
check('選択行は濃い地に白文字で読める配色', cssSrc.includes('.skill-choice-btn.selected') && cssSrc.includes('color: var(--white);'));
check('非選択行は白地に濃い文字', cssSrc.includes('background: var(--white);\n  color: var(--ink);'));
check('初期表示は第1のとくぎ(必殺技)', skillPanelNameEl.textContent === 'カニロード・スマッシュ');
check('初期状態では必殺技の行が選択中', (skillPanelListEl._buttons[0] || {}).className.includes('selected'));
check('MPが足りれば「つかう」が押せる', btnSkillUse.disabled === false);

// 4) 属性とくぎを選ぶと切り替わる
skillPanelListEl._buttons[1].click();
check('属性とくぎを選ぶと詳細が属性とくぎになる', skillPanelNameEl.textContent === 'だいばくはつ');
check('上書き(実行対象)が属性とくぎになる', api.__getOverride() && api.__getOverride().name === 'だいばくはつ');
check('属性とくぎの行が選択中になる', (skillPanelListEl._buttons[1] || {}).className.includes('selected'));

// 5) 必殺技を選び直すと戻る
skillPanelListEl._buttons[0].click();
check('必殺技を選び直すと詳細が必殺技に戻る', skillPanelNameEl.textContent === 'カニロード・スマッシュ');
check('上書きが外れる(必殺技の実行に戻る)', api.__getOverride() === null);

// 6) MP不足: 選んだ技に対して「つかう」が押せない
api.__resetOverride();
api.__setActiveFighter({ ...bossAlly, mp: 5 });
api.renderSkillPanel();
check('MP不足では必殺技でも「つかう」が押せない', btnSkillUse.disabled === true);
check('MP不足の行は薄く表示される(mp-short)', (skillPanelListEl._buttons[1] || {}).className.includes('mp-short'));
skillPanelListEl._buttons[1].click();
check('MP不足でも属性とくぎを選んで説明は読める', skillPanelNameEl.textContent === 'だいばくはつ');
check('MP不足の属性とくぎでは「つかう」が押せない', btnSkillUse.disabled === true);

// 7) 技が1つだけの仲間ではリストが出ない
api.__resetOverride();
api.__setActiveFighter(normalAlly);
api.renderSkillPanel();
check('ふつうの仲間では選択リストが出ない', skillPanelListEl.style.display === 'none' && skillPanelListEl.innerHTML === '');
check('ふつうの仲間は従来どおり自分の技が表示される', skillPanelNameEl.textContent === 'みずでっぽう');
check('確率の無い技には確率タグが出ない', !skillPanelDescEl.innerHTML.includes('skill-proc-tag'));

// 8) 確率で効く技は選ぶ前に確率が分かる (2026/12/11 ユーザー要望)
api.__resetOverride();
api.__setActiveFighter(bossAlly);
api.renderSkillPanel();
check('必殺の詳細に【対象ごとに 35%（終盤ボス無効）】が出る', skillPanelDescEl.innerHTML.includes('skill-proc-tag') && skillPanelDescEl.innerHTML.includes('【対象ごとに 35%（終盤ボス無効）】'), skillPanelDescEl.innerHTML);
check('選択リストの必殺行に確率が出る', skillPanelListEl.innerHTML.includes('skill-choice-proc') && skillPanelListEl.innerHTML.includes('【対象ごとに 35%（終盤ボス無効）】'));
skillPanelListEl._buttons[1].click();
check('確率の無い属性とくぎの詳細には確率タグが出ない', !skillPanelDescEl.innerHTML.includes('skill-proc-tag'), skillPanelDescEl.innerHTML);
const debuffAlly = {
  name: 'ぶどう妖精トリオ', element: 'dark', level: 20, mp: 30,
  typeRef: { name: 'ぶどう妖精トリオ' },
  skillProfile: { role: 'debuff', name: 'ぶどうミスト', desc: '85%の確率で 敵1体の こうげき力を 下げる。25%の確率で こんらんさせることもある', mpCost: 7, atkDebuffMult: 0.7, debuffTurns: 2, hitRate: 0.85, target: 'single', confuseChance: 0.25, confuseTurns: 2 },
};
api.__resetOverride();
api.__setActiveFighter(debuffAlly);
api.renderSkillPanel();
check('デバフ技の詳細に実効確率【85%（終盤ボス無効）】【こんらん 21%（ボスには半分・終盤ボス無効）】が出る (85%×25%)', skillPanelDescEl.innerHTML.includes('【85%（終盤ボス無効）】【こんらん 21%（ボスには半分・終盤ボス無効）】'), skillPanelDescEl.innerHTML);

// 9) 会心は通常分 (バフ+料理) と合わせた合計と内訳が出る (2026/12/13 実機指摘)
const critAlly = {
  name: 'するどいラクガキ味方', element: 'dark', level: 20, mp: 30,
  critBuffPct: 0.1, critBuffTurns: 2,
  typeRef: { name: 'するどいラクガキ味方' },
  skillProfile: { role: 'attack', name: 'するどいラクガキ', desc: 'てき1体に 会心を狙う一撃', mpCost: 10, dmgMult: 1.35, critChance: 0.2 },
};
ctx.window.cookingBuff = { critBonus: 0.05 };
api.__resetOverride();
api.__setActiveFighter(critAlly);
api.renderSkillPanel();
check('会心の詳細に合計【会心率 35%（通常15%＋20%）】が出る (バフ10%+料理5%+技20%)',
  skillPanelDescEl.innerHTML.includes('【会心率 35%（通常15%＋20%）】'), skillPanelDescEl.innerHTML);
ctx.window.cookingBuff = null;
api.renderSkillPanel();
check('料理なしでは【会心率 30%（通常10%＋20%）】になる',
  skillPanelDescEl.innerHTML.includes('【会心率 30%（通常10%＋20%）】'), skillPanelDescEl.innerHTML);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
