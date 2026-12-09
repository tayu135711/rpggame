// お絵かきAI一本化の挙動テスト: 属性の採用・能力配分の寄せ・技の型選択を
// character-draw.ts の実関数で検証する(2026/12/09 追加)。
const { loadActualFunction } = require('./actual_logic_loader');

let passed = 0;
let failed = 0;
function check(label, ok, detail = '') {
  if (ok) { console.log(`  [PASS] ${label}`); passed++; }
  else { console.error(`  [FAIL] ${label}${detail ? ` (${detail})` : ''}`); failed++; }
}

const SKILL_NAMES = {
  fire: 'ラクガキファイア', water: 'ラクガキアクア', nature: 'ラクガキグロウ',
  dark: 'ラクガキシャドウ', light: 'ラクガキビーム',
};
const pickElement = loadActualFunction('js/character-draw.ts', 'pickDrawnAllyElement').invoke;
const applyFocus = loadActualFunction('js/character-draw.ts', 'applyDrawnAllyStatFocus').invoke;
const buildSkill = loadActualFunction('js/character-draw.ts', 'buildDrawnAllySkill', { ALLY_DRAW_SKILL_NAMES: SKILL_NAMES }).invoke;
const buildByEffect = loadActualFunction('js/character-draw.ts', 'buildDrawnAllySkillByEffect', {
  ALLY_DRAW_SKILL_NAMES: SKILL_NAMES,
  buildDrawnAllySkill: buildSkill,
}).invoke;
const fallbackEval = loadActualFunction('js/character-draw.ts', 'buildDrawnAllyFallbackEvaluation').invoke;

// --- 属性: 色判定を主とし、AI属性は使った色の範囲内のみ採用 ---
{
  const dom = { primary: 'fire', secondary: 'water', primaryShare: 0.6 };
  const adopted = pickElement(dom, 'water');
  check('AI属性が副属性と一致すれば主属性になる', adopted.primary === 'water' && adopted.secondary === 'fire', JSON.stringify(adopted));
  const same = pickElement(dom, 'fire');
  check('AI属性が主属性と一致すればそのまま', same.primary === 'fire' && same.secondary === 'water', JSON.stringify(same));
  const rejected = pickElement(dom, 'dark');
  check('使っていない色のAI属性は採用しない', rejected.primary === 'fire' && rejected.secondary === 'water', JSON.stringify(rejected));
  const noAi = pickElement(dom, null);
  check('AI無しは色判定のまま', noAi.primary === 'fire' && noAi.secondary === 'water', JSON.stringify(noAi));
  const single = pickElement({ primary: 'nature', secondary: null, primaryShare: 1 }, 'water');
  check('一色だけの絵では別のAI属性を採用しない', single.primary === 'nature' && single.secondary === null, JSON.stringify(single));
}

// --- 能力配分: 合計の強さ(攻撃×HP)は不変で配分だけ寄る ---
{
  const base = { atk: 20, maxHp: 100 };
  const product = (s) => s.atk * s.maxHp;
  // 丸め誤差の範囲(±3%)で合計が変わらないこと。倍率は逆数の組で組んである。
  const near = (s) => Math.abs(product(s) / product(base) - 1) <= 0.03;

  const atk = applyFocus(base, 'attack');
  check('attack寄せ: 攻撃×1.12・HP÷1.12', atk.atk === 22 && atk.maxHp === 89, JSON.stringify(atk));
  const hp = applyFocus(base, 'hp');
  check('hp寄せ: HP×1.12・攻撃÷1.12', hp.atk === 18 && hp.maxHp === 112, JSON.stringify(hp));
  const spd = applyFocus(base, 'speed');
  check('speed寄せ: spd=14・攻撃×1.02・合計は速さの対価で4%減', spd.spd === 14 && spd.atk === 20 && spd.maxHp === 94, JSON.stringify(spd));
  const def = applyFocus(base, 'defense');
  check('defense寄せ: HP×1.10・攻撃÷1.10', def.atk === 18 && def.maxHp === 110, JSON.stringify(def));
  const bal = applyFocus(base, 'balanced');
  check('balancedは変更なし', bal.atk === 20 && bal.maxHp === 100 && bal.spd === undefined, JSON.stringify(bal));
  const none = applyFocus(base, null);
  check('AI無し(null)は変更なし', none.atk === 20 && none.maxHp === 100 && none.spd === undefined, JSON.stringify(none));
  check('寄せても合計の強さ(攻撃×HP)は丸め誤差±3%以内', [atk, hp, def].every(near),
    [atk, hp, def].map((s) => (product(s) / product(base)).toFixed(3)).join(','));
  check('speed寄せの合計は0.93〜1.00倍(速さの対価ぶんだけ下がる)',
    product(spd) / product(base) >= 0.93 && product(spd) / product(base) <= 1.0, (product(spd) / product(base)).toFixed(3));
  // 大きい基礎値では丸め誤差がほぼ消え、合計は±1%以内に収まる
  const big = { atk: 200, maxHp: 1600 };
  const bigNear = (s) => Math.abs(product(s) / product(big) - 1) <= 0.01;
  check('大きい基礎値では合計が±1%以内(attack/hp/defense)',
    ['attack', 'hp', 'defense'].every((f) => bigNear(applyFocus(big, f))),
    ['attack', 'hp', 'defense'].map((f) => (product(applyFocus(big, f)) / product(big)).toFixed(4)).join(','));
  const tiny = applyFocus({ atk: 1, maxHp: 2 }, 'attack');
  check('小さい値でも1未満にならない', tiny.atk >= 1 && tiny.maxHp >= 1, JSON.stringify(tiny));
}

// --- 白紙判定: 何も描いていないときだけ白紙 ---
{
  const isBlank = loadActualFunction('js/character-draw.ts', 'isDrawnCanvasBlank').invoke;
  check('インクなし・ストロークなしは白紙', isBlank(0, 0) === true);
  check('点だけ描いた(ストロークあり)は白紙でない', isBlank(0, 1) === false);
  check('インクがあれば白紙でない', isBlank(5, 0) === false);
}

// --- 技の型: skillEffect で選ぶ ---
{
  const heal = buildByEffect('heal', 'water', null, 0.8, 0.5, 1, 2);
  check('heal: 全体回復0.30・MP10', heal.role === 'heal' && heal.healPct === 0.30 && heal.target === 'all' && heal.mpCost === 10 && heal.motion === 'heal' && heal.name === 'ラクガキヒール', JSON.stringify(heal));
  check('heal: 説明が実効果(全体回復)と一致', heal.desc.includes('味方全員') && heal.desc.includes('回復'), heal.desc);

  const buff = buildByEffect('buff', 'fire', 'light', 0.55, 0.7, 1, 3);
  check('buff: カラフル・エール(攻撃1.18倍・会心+0.1・2ターン)', buff.role === 'buff' && buff.atkBuffMult === 1.18 && buff.critBuffPct === 0.1 && buff.buffTurns === 2 && buff.target === 'all', JSON.stringify(buff));
  check('buff: effectElementは副属性優先', buff.effectElement === 'light', buff.effectElement);

  const debuffBind = buildByEffect('debuff', 'dark', null, 0.8, 0.5, 1, 5);
  check('debuff(線が多い): 束縛・命中1', debuffBind.role === 'debuff' && debuffBind.bindTarget === true && debuffBind.hitRate === 1 && debuffBind.target === 'single', JSON.stringify(debuffBind));
  const debuffAtk = buildByEffect('debuff', 'dark', null, 0.8, 0.5, 1, 2);
  check('debuff(線が少ない): 攻撃0.75倍・2ターン・命中0.9', debuffAtk.atkDebuffMult === 0.75 && debuffAtk.debuffTurns === 2 && debuffAtk.hitRate === 0.9 && !debuffAtk.bindTarget, JSON.stringify(debuffAtk));

  const guard = buildByEffect('guard', 'nature', null, 0.8, 0.5, 1, 2);
  check('guard: 全体防御0.75・2ターン・MP10', guard.role === 'buff' && guard.defBuffMult === 0.75 && guard.buffTurns === 2 && guard.target === 'all' && guard.mpCost === 10, JSON.stringify(guard));

  const aoe = buildByEffect('attack', 'fire', null, 0.6, 0.5, 1.5, 2);
  check('attack(横長): 全体攻撃1.05', aoe.role === 'attack' && aoe.aoe === true && aoe.dmgMult === 1.05, JSON.stringify(aoe));
  const crit = buildByEffect('attack', 'fire', null, 0.6, 0.5, 0.6, 2);
  check('attack(縦長): 会心1.35・会心率0.2', crit.dmgMult === 1.35 && crit.critChance === 0.2, JSON.stringify(crit));
  const bind = buildByEffect('attack', 'fire', null, 0.5, 0.5, 1, 5);
  check('attack(線が多い): 束縛1.05', bind.bindTarget === true && bind.dmgMult === 1.05, JSON.stringify(bind));
  const plain = buildByEffect('attack', 'fire', null, 0.5, 0.5, 1, 2);
  check('attack(通常): 属性の基本技1.25', plain.dmgMult === 1.25 && plain.name === 'ラクガキファイア' && plain.effectElement === 'fire', JSON.stringify(plain));
  const noBuffBranch = buildByEffect('attack', 'fire', 'water', 0.55, 0.9, 1, 2);
  check('attack指定では応援分岐を使わない', noBuffBranch.role === 'attack', JSON.stringify(noBuffBranch));

  // AI無し(null)は従来の形ベース判定へ落ちる
  const fallbackBuff = buildByEffect(null, 'fire', 'water', 0.55, 0.9, 1, 2);
  check('AI無し: 従来判定(混色+描き込み→応援)', fallbackBuff.role === 'buff' && fallbackBuff.name === 'カラフル・エール', JSON.stringify(fallbackBuff));
  const fallbackPlain = buildByEffect(null, 'water', null, 0.5, 0.5, 1, 2);
  check('AI無し: 従来判定(通常攻撃)', fallbackPlain.role === 'attack' && fallbackPlain.name === 'ラクガキアクア', JSON.stringify(fallbackPlain));
}

// --- AI無しの定型評価文 ---
{
  check('評価文: 描き込みが多い', fallbackEval(0.9, 1, 2) === 'しっかり描き込まれた絵だね');
  check('評価文: 横長', fallbackEval(0.5, 1.5, 2) === 'のびのび横に広がる絵だね');
  check('評価文: 既定', fallbackEval(0.5, 1, 2) === 'じぶんらしい絵だね');
}

console.log(`お絵かきAI評価テスト: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;

{
  // 2026/12/09 追加: 本番実測(応答3.0〜5.5秒・接続切断あり)を受けて、
  // タイムアウト延長と通信エラー時の再試行が入っていることを固定する
  const drawSrc = require('fs').readFileSync(require('path').join(__dirname, '../js/character-draw.ts'), 'utf8');
  const timeoutMatch = drawSrc.match(/DRAWN_ALLY_AI_TIMEOUT_MS = (\d+)/);
  check('AI評価のタイムアウトが15秒以上ある', !!timeoutMatch && Number(timeoutMatch[1]) >= 15000);
  const attemptsMatch = drawSrc.match(/DRAWN_ALLY_AI_MAX_ATTEMPTS = (\d+)/);
  check('AI評価に再試行がある', !!attemptsMatch && Number(attemptsMatch[1]) >= 2);
  check('AI評価中の待ち表示がある', drawSrc.includes('AIが絵をみてるよ'));
}
