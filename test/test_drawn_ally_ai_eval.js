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
  check('buff: カラフル・エール(攻撃1.18倍・会心+0.06・2ターン)', buff.role === 'buff' && buff.atkBuffMult === 1.18 && buff.critBuffPct === 0.06 && buff.buffTurns === 2 && buff.target === 'all', JSON.stringify(buff));
  check('buff: effectElementは副属性優先', buff.effectElement === 'light', buff.effectElement);

  const debuffBind = buildByEffect('debuff', 'dark', null, 0.8, 0.5, 1, 5);
  check('debuff(線が多い): 束縛・命中0.85', debuffBind.role === 'debuff' && debuffBind.bindTarget === true && debuffBind.hitRate === 0.85 && debuffBind.target === 'single', JSON.stringify(debuffBind));
  const debuffAtk = buildByEffect('debuff', 'dark', null, 0.8, 0.5, 1, 2);
  check('debuff(線が少ない): 攻撃0.75倍・2ターン・命中0.85', debuffAtk.atkDebuffMult === 0.75 && debuffAtk.debuffTurns === 2 && debuffAtk.hitRate === 0.85 && !debuffAtk.bindTarget, JSON.stringify(debuffAtk));

  const guard = buildByEffect('guard', 'nature', null, 0.8, 0.5, 1, 2);
  check('guard: 全体防御0.75・2ターン・MP10', guard.role === 'buff' && guard.defBuffMult === 0.75 && guard.buffTurns === 2 && guard.target === 'all' && guard.mpCost === 10, JSON.stringify(guard));

  const aoe = buildByEffect('attack', 'fire', null, 0.6, 0.5, 1.5, 2);
  check('attack(横長): 全体攻撃1.05', aoe.role === 'attack' && aoe.aoe === true && aoe.dmgMult === 1.05, JSON.stringify(aoe));
  const crit = buildByEffect('attack', 'fire', null, 0.6, 0.5, 0.6, 2);
  check('attack(縦長): 会心1.35・会心率0.14', crit.dmgMult === 1.35 && crit.critChance === 0.14, JSON.stringify(crit));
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

// =========================================================
// 2026/12/09 追加: 描画ツール拡充(パレット所属方式・予算インク・バケツ)
// =========================================================

const BASE_COLORS = { fire: '#c8361a', water: '#1460b0', nature: '#246e2e', dark: '#5a24a0', light: '#b07800' };
const ELEMENT_NAMES_JA = { fire: '炎', water: '水', nature: '自然', dark: '闇', light: '光' };
const hexToNum = loadActualFunction('js/character-draw.ts', 'hexStrToNum').invoke;
const shadeHex = loadActualFunction('js/character-draw.ts', 'shadeColorHex').invoke;
const numToHex = loadActualFunction('js/character-draw.ts', 'numToHexStr').invoke;
const buildPalette = loadActualFunction('js/character-draw.ts', 'buildAllyDrawPalette', {
  hexStrToNum: hexToNum, shadeColorHex: shadeHex, numToHexStr: numToHex,
}).invoke;
const palette = buildPalette(BASE_COLORS, ELEMENT_NAMES_JA);
const classifyPixel = loadActualFunction('js/character-draw.ts', 'classifyAllyDrawPalettePixel').invoke;
const pickDominant = loadActualFunction('js/character-draw.ts', 'pickDominantElements', {
  ALLY_DRAW_SECONDARY_MIN_SHARE: 0.18,
}).invoke;
const budgetInk = loadActualFunction('js/character-draw.ts', 'computeDrawnAllyBudgetInk').invoke;
const floodFill = loadActualFunction('js/character-draw.ts', 'floodFillAllyDrawPixels').invoke;
const sampleStride = loadActualFunction('js/character-draw.ts', 'getAllyDrawSampleStride', {
  ALLY_DRAW_SAMPLE_STRIDE: 3, allyDrawState: { canvasScale: 1 },
}).invoke;

function makeMockCanvas(width, height, paint, drawScale = '1') {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = paint(x, y);
      if (!px) continue;
      const i = (y * width + x) * 4;
      data[i] = px[0]; data[i + 1] = px[1]; data[i + 2] = px[2]; data[i + 3] = px[3];
    }
  }
  return {
    width, height, dataset: { drawScale },
    getContext: () => ({ getImageData: (x, y, w, h) => ({ data, width: w, height: h }) }),
  };
}
function analyzeWithBucketClasses(classes) {
  const countBucket = loadActualFunction('js/character-draw.ts', 'countAllyDrawBucketSamples', {
    allyDrawBucketSampleClasses: classes,
  }).invoke;
  return loadActualFunction('js/character-draw.ts', 'analyzeAllyCanvas', {
    ALLY_DRAW_SAMPLE_STRIDE: 3,
    allyDrawState: { canvasScale: 1, bucketEnclosedSamples: 0, bucketEdgeSamples: 0 },
    getAllyDrawPalette: () => palette,
    classifyAllyDrawPalettePixel: classifyPixel,
    getAllyDrawSampleStride: sampleStride,
    countAllyDrawBucketSamples: countBucket,
    computeDrawnAllyBudgetInk: budgetInk,
  }).invoke;
}
const analyze = analyzeWithBucketClasses(new Uint8Array(0));
const rgbOf = (hex) => { const n = hexToNum(hex); return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255]; };

// --- パレット: 20色の生成と所属判定 ---
{
  check('パレットは20色でIDが重複しない', palette.length === 20 && new Set(palette.map((c) => c.id)).size === 20);
  const byId = Object.fromEntries(palette.map((c) => [c.id, c]));
  check('濃淡は shadeColorHex ±0.22 で生成される',
    byId['fire-light'].hex === '#ff6e52' && byId['fire-dark'].hex === '#900000'
    && byId['water-light'].hex === '#4c98e8' && byId['water-dark'].hex === '#002878'
    && byId['light-dark'].hex === '#784000',
    palette.map((c) => `${c.id}:${c.hex}`).join(' '));
  check('かざり色5色が指定の色になっている',
    byId['neutral-black'].hex === '#2b2540' && byId['neutral-white'].hex === '#ffffff'
    && byId['neutral-brown'].hex === '#8a5a2b' && byId['neutral-pink'].hex === '#f28bb4'
    && byId['neutral-gray'].hex === '#8d8d99');
  check('全20色は自分自身に分類される(濃淡は同属性・かざり色は無属性)',
    palette.every((c) => classifyPixel(c.r, c.g, c.b, palette).id === c.id));
  check('従来5色は従来どおりの属性に分類される(回帰)',
    Object.entries(BASE_COLORS).every(([el, hex]) => {
      const [r, g, b] = rgbOf(hex);
      const hit = classifyPixel(r, g, b, palette);
      return hit.element === el && hit.id === `${el}-normal`;
    }));
  check('光のこい色は茶色に寄らない', classifyPixel(120, 64, 0, palette).id === 'light-dark');
  check('黒は闇に寄らずかざり色になる', classifyPixel(43, 37, 64, palette).element === null);
  check('白は光に寄らずかざり色になる', classifyPixel(255, 255, 255, palette).element === null);
  check('少しずれた濃淡色も同属性に寄る', classifyPixel(250, 105, 80, palette).element === 'fire'
    && classifyPixel(80, 155, 230, palette).element === 'water');
}

// --- 解析: 属性シェアは属性インクの中で計算し、かざり色は属性に数えない ---
{
  const half = analyze(makeMockCanvas(30, 30, (x) => (x < 15 ? rgbOf('#ff6e52') : rgbOf('#2b2540'))));
  check('かざり色は全インクに数えるが属性には数えない',
    half.totalInk === 100 && half.elementInk === 50 && half.neutralInk === 50 && half.counts.fire === 50,
    JSON.stringify({ t: half.totalInk, e: half.elementInk, n: half.neutralInk, f: half.counts.fire }));
  const halfDom = pickDominant(half.counts, half.elementInk, half.fallbackElement);
  check('属性シェアは属性インク基準(炎100%)', halfDom.primary === 'fire' && halfDom.primaryShare === 1 && halfDom.secondary === null,
    JSON.stringify(halfDom));

  const shades = analyze(makeMockCanvas(30, 30, (x) => (x < 9 ? rgbOf('#ff6e52') : x < 15 ? rgbOf('#900000') : rgbOf('#1460b0'))));
  check('同じ属性の濃淡は合算される', shades.counts.fire === 50 && shades.counts.water === 50,
    JSON.stringify(shades.counts));
  const shadesDom = pickDominant(shades.counts, shades.elementInk, shades.fallbackElement);
  check('混色の副属性判定が従来どおり効く', shadesDom.primary === 'fire' && shadesDom.secondary === 'water' && shadesDom.primaryShare === 0.5,
    JSON.stringify(shadesDom));

  const fiveColors = analyze(makeMockCanvas(50, 30, (x) => rgbOf(Object.values(BASE_COLORS)[Math.floor(x / 10)])));
  check('従来5色だけの絵は従来どおり数えられる(回帰)',
    fiveColors.totalInk === 170 && fiveColors.elementInk === 170 && fiveColors.neutralInk === 0
    && fiveColors.counts.fire === 40 && fiveColors.counts.water === 30 && fiveColors.counts.nature === 30
    && fiveColors.counts.dark === 40 && fiveColors.counts.light === 30,
    JSON.stringify(fiveColors.counts));

  const pinkOnly = analyze(makeMockCanvas(30, 30, () => rgbOf('#f28bb4')));
  check('全部かざり色の絵は属性インク0でフォールバック属性を持つ',
    pinkOnly.elementInk === 0 && pinkOnly.totalInk === 100 && pinkOnly.fallbackElement === 'fire',
    JSON.stringify({ e: pinkOnly.elementInk, f: pinkOnly.fallbackElement }));
  const pinkDom = pickDominant(pinkOnly.counts, pinkOnly.elementInk, pinkOnly.fallbackElement);
  check('属性インク0ではフォールバック属性が主属性になる', pinkDom.primary === 'fire' && pinkDom.primaryShare === 0,
    JSON.stringify(pinkDom));
  const pinkAi = pickElement(pinkDom, 'water');
  check('属性インク0のときはAI属性を採用する', pinkAi.primary === 'water' && pinkAi.secondary === null,
    JSON.stringify(pinkAi));
  const pinkNoAi = pickElement(pinkDom, null);
  check('属性インク0でAI無しはフォールバック属性のまま', pinkNoAi.primary === 'fire', JSON.stringify(pinkNoAi));
}

// --- 解像度対応: 倍率2でもサンプル数が変わらない ---
{
  check('サンプル間引きは倍率に応じて伸びる', sampleStride({ dataset: { drawScale: '1' } }) === 3
    && sampleStride({ dataset: { drawScale: '2' } }) === 6);
  const hiRes = analyze(makeMockCanvas(60, 60, () => rgbOf('#c8361a'), '2'));
  check('倍率2でもサンプル数と塗り量の比率が変わらない',
    hiRes.sampleArea === 100 && hiRes.totalInk === 100 && hiRes.counts.fire === 100,
    JSON.stringify({ s: hiRes.sampleArea, t: hiRes.totalInk, f: hiRes.counts.fire }));
}

// --- 予算インク: バケツの閉範囲50%・端接5% ---
{
  check('予算インク: バケツ無しは全インク', budgetInk(1000, 0, 0) === 1000);
  check('予算インク: 閉範囲は50%で数える', budgetInk(1000, 400, 0) === 800);
  check('予算インク: 端接は5%で数える', budgetInk(1000, 0, 400) === 620);
  check('予算インク: 混在', budgetInk(1000, 200, 200) === 710);
  check('予算インク: 0未満にはならない', budgetInk(100, 1000, 1000) === 0);

  const classes = new Uint8Array(100);
  classes.fill(1, 0, 10); classes.fill(2, 10, 20);
  const withBucket = analyzeWithBucketClasses(classes)(makeMockCanvas(30, 30, () => rgbOf('#c8361a')));
  check('解析がバケツ所有サンプルを予算インクへ反映する',
    withBucket.bucketEnclosedSamples === 10 && withBucket.bucketEdgeSamples === 10 && withBucket.budgetInk === 85.5,
    JSON.stringify({ e: withBucket.bucketEnclosedSamples, g: withBucket.bucketEdgeSamples, b: withBucket.budgetInk }));
}

// --- バケツ: 塗りつぶしの範囲と端接判定 ---
{
  const W = 10, H = 10;
  const bordered = new Uint8ClampedArray(W * H * 4);
  for (let y = 2; y <= 7; y++) {
    for (let x = 2; x <= 7; x++) {
      if (x === 2 || x === 7 || y === 2 || y === 7) {
        const i = (y * W + x) * 4;
        bordered[i] = 200; bordered[i + 1] = 54; bordered[i + 2] = 26; bordered[i + 3] = 255;
      }
    }
  }
  const inside = floodFill(bordered, W, H, 4, 4, { r: 20, g: 96, b: 176 }, 42);
  check('バケツ: 閉じた範囲だけを塗り端に接しない',
    inside.changed && inside.pixelCount === 16 && inside.touchesEdge === false,
    JSON.stringify({ n: inside.pixelCount, e: inside.touchesEdge }));
  check('バケツ: 塗り色が不透明で入る', bordered[(4 * W + 4) * 4 + 3] === 255 && bordered[(4 * W + 4) * 4] === 20);
  const outside = floodFill(bordered, W, H, 0, 0, { r: 36, g: 110, b: 46 }, 42);
  check('バケツ: 端に接する範囲は端接として判定される',
    outside.changed && outside.pixelCount === 64 && outside.touchesEdge === true,
    JSON.stringify({ n: outside.pixelCount, e: outside.touchesEdge }));
  const noop = floodFill(bordered, W, H, 4, 4, { r: 20, g: 96, b: 176 }, 42);
  check('バケツ: 同じ色の上では何もしない', noop.changed === false && noop.pixelCount === 0);

  const faintLine = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const i = (y * W + 5) * 4;
    faintLine[i] = 200; faintLine[i + 1] = 54; faintLine[i + 2] = 26; faintLine[i + 3] = 40;
  }
  const crossed = floodFill(faintLine, W, H, 0, 0, { r: 20, g: 96, b: 176 }, 42);
  check('バケツ: 薄いアンチエイリアスの縁は跨ぐ', crossed.pixelCount === 100 && crossed.touchesEdge === true,
    JSON.stringify({ n: crossed.pixelCount }));
  const solidLine = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const i = (y * W + 5) * 4;
    solidLine[i] = 200; solidLine[i + 1] = 54; solidLine[i + 2] = 26; solidLine[i + 3] = 255;
  }
  const blocked = floodFill(solidLine, W, H, 0, 0, { r: 20, g: 96, b: 176 }, 42);
  check('バケツ: 不透明な線は跨がない', blocked.pixelCount === 50 && solidLine[(0 * W + 9) * 4 + 3] === 0,
    JSON.stringify({ n: blocked.pixelCount }));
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
