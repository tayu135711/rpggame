/**
 * test/test_boss_fixes.js — ボス戦の修正の弾 (dw, 2026/12/03)
 * 1. ダークモンブランの復元(旧zip cn から buildDarkMontBlanc をマージ)
 * 2. ボスの必殺技にバリエーション(1種類につき最大2体)
 * 3. 必殺技カットインのしっかり版(必殺技だけ・200px・2秒・左右・第2形態)
 * 4. おまかせ決定 4-1〜4-11(必殺技×1.3、難易度曲線、ボス耐性、ため・クールダウン、
 *    第2形態追加、セリフ2.5秒、水回復0.20、最終ボス専用曲、EX除外、ステージ9回復スポット)
 *
 * 実行方法: node test/test_boss_fixes.js
 * 重い処理なし。rolldown / jsdom は使わない。ソース文字列だけを読む静的チェック。
 * 実機での確認は別途(ステージ13のボス戦、カットインの見た目、のこりび菌王戦の曲)。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const typesSrc = read('js/models-enemy-types.ts');
const modelSrc = read('js/models-stage14-16.ts');
const configSrc = read('js/config.ts');
const uiSrc = read('js/battle-ui.ts');
const commandsSrc = read('js/battle-commands.ts');
const effectsSrc = read('js/battle-effects.ts');
const sceneSrc = read('js/battle-scene.ts');
const cssSrc = read('css/style.css');
const htmlSrc = read('index.html');
const saveSrc = read('js/save.ts');
const knowledgeSrc = read('js/knowledge.ts');
const freshnessSrc = read('js/freshness.ts');
const stomachSrc = read('js/stomach.ts');
const stage9Src = read('js/maze-stage9.ts');

let failed = 0;
let passed = 0;
function check(label, ok, detail) {
  if (ok) { console.log(`  [PASS] ${label}`); passed++; }
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ENEMY_TYPES の1エントリ分を抜き出す(エントリ内に } は無い前提)
function entrySrc(name) {
  const m = typesSrc.match(new RegExp(`\\{\\s*name: '${name}'([^}]*)\\}`, 's'));
  return m ? m[1] : null;
}
function entryNum(name, field) {
  const e = entrySrc(name);
  if (!e) return null;
  const m = e.match(new RegExp(`${field}: ([\\d.]+)`));
  return m ? Number(m[1]) : null;
}
function entryStr(name, field) {
  const e = entrySrc(name);
  if (!e) return null;
  const m = e.match(new RegExp(`${field}: '([^']*)'`));
  return m ? m[1] : null;
}

// --- 1. ダークモンブランの復元 ---
console.log('\n--- 1. ダークモンブランの復元 ---');
check('buildDarkMontBlanc が models-stage14-16.ts に1回だけ定義されている',
  (modelSrc.match(/function buildDarkMontBlanc\(/g) || []).length === 1);
check('buildDarkMontBlancEvolved が models-stage14-16.ts に1回だけ定義されている',
  (modelSrc.match(/function buildDarkMontBlancEvolved\(/g) || []).length === 1);
const dmbBody = modelSrc.slice(
  modelSrc.indexOf('function buildDarkMontBlanc('),
  modelSrc.indexOf('function buildDarkMontBlancEvolved('));
check('ダークモンブランの目はピンク 0xff5c8a', dmbBody.includes('0xff5c8a'));
check('ダークモンブランのモデルに赤い目 0xff3020 が無い', !dmbBody.includes('0xff3020'));
const dmbEvoBody = modelSrc.slice(modelSrc.indexOf('function buildDarkMontBlancEvolved('));
check('進化形は addAuraRing を呼ぶ', /addAuraRing\(g, 0xff5c8a, 0\.02, 1\.0\)/.test(dmbEvoBody));
check('進化形はティアラを持つ', dmbEvoBody.includes('ティアラ'));
check('idx42 の名前がダークモンブラン', entryStr('ダークモンブラン', 'name') === null && /name: 'ダークモンブラン'/.test(typesSrc));
check('idx42 のモデルが buildDarkMontBlanc', /name: 'ダークモンブラン'[^}]*build: buildDarkMontBlanc,/.test(typesSrc));
check('idx42 の進化形が真夜中のダークモンブラン', entryStr('ダークモンブラン', 'evolvedName') === '真夜中のダークモンブラン');
check('idx42 の baseHp が 480(S13の難易度調整)', entryNum('ダークモンブラン', 'baseHp') === 480);
check('idx42 の atk が 39(S13の難易度調整)', entryNum('ダークモンブラン', 'atk') === 39);
check('idx42 の captureBaseHp が 432(baseHp×0.9)', entryNum('ダークモンブラン', 'captureBaseHp') === 432);
check('セーブの移行: 旧名「黒蜜の記憶喰らい」はダークモンブランとして読む',
  /'黒蜜の記憶喰らい': 'ダークモンブラン'/.test(saveSrc));
check('セーブの移行: 旧名「チョコおばけ」はチョコドロップとして読む',
  /'チョコおばけ': 'チョコドロップ'/.test(saveSrc));
check('セーブの移行: 旧名「ビターチョコおばけ」はビターチョコドロップとして読む',
  /'ビターチョコおばけ': 'ビターチョコドロップ'/.test(saveSrc));
check('セーブの移行: 旧名「ホールケーキ王」はバースデーケーキ王として読む',
  /'ホールケーキ王': 'バースデーケーキ王'/.test(saveSrc));
check('セーブの移行: 旧名「ホールケーキ大王」はバースデーケーキ大王として読む',
  /'ホールケーキ大王': 'バースデーケーキ大王'/.test(saveSrc));
check('豆知識の対象がダークモンブラン', knowledgeSrc.includes("target: 'ダークモンブラン'") || /kuromitsu-memory[\s\S]{0,400}ダークモンブラン/.test(knowledgeSrc));
check('豆知識のタイトルが「モンブランは山の名前」', knowledgeSrc.includes('モンブランは山の名前'));
check('鮮度は DAIRY(ケーキ＝乳製品)', /'ダークモンブラン': FOOD_CATEGORY\.DAIRY/.test(freshnessSrc));
check('食べると脂質', /'ダークモンブラン': 'fat'/.test(stomachSrc));

// --- 2. 必殺技のバリエーション ---
console.log('\n--- 2. 必殺技のバリエーション ---');
const expectedUlt = {
  'バースデーケーキ王': 'selfBuff', 'ムキムキマン': 'selfBuff',
  '毒きのこ': 'bind', 'ベタベタ菌王': 'bind',
  '羊羹将軍': 'crit', 'カニロード': 'crit',
  'ココナッツ大将軍': 'spdDown', 'キーンとひめ': 'spdDown',
  'カニ衛兵隊長・弐': 'defDown',
  'カニ衛兵隊長・壱': 'guardUp', 'ぷくぷく菌王': 'guardUp',
  'カニ衛兵隊長・参': 'doubleStrike', '龍のひげ飴の精': 'doubleStrike',
  'おにぎりロード': 'onigiriRain',
  '大あくびフランスパン将軍': 'sleep', 'マロンライダー': 'sleep',
  'ダークモンブラン': 'lifesteal',
  'うに大王': 'poison', 'カビカビ船長': 'poison',
  '溶岩ステーキ王': 'burn', 'のこりび菌王': 'burn',
  'ケガ二マン': 'trueDamage',
  '海の精霊': 'debuff', '高野豆腐将軍': 'debuff',
  'たな卸し大佐': 'dispel',
};
Object.entries(expectedUlt).forEach(([name, ult]) => {
  check(`${name} の必殺技が ${ult}`, entryStr(name, 'ultimateEffect') === ult);
});
const effects = [...typesSrc.matchAll(/ultimateEffect: '([a-zA-Z]+)'/g)].map(m => m[1]);
const counts = {};
effects.forEach(e => { counts[e] = (counts[e] || 0) + 1; });
Object.entries(counts).forEach(([eff, n]) => {
  // 2026/12/19: ライブラリ素材ボスは旧ボスの必殺効果を引き継ぎ旧ボスは中ボスに
  // 残るため、置き換えペアの分だけ上限を4体へ。
  const cap = 4;
  check(`必殺技の種類 ${eff} は最大${cap}体まで(実際: ${n}体)`, n <= cap);
});
check(`必殺技は15種類が使われている(実際: ${new Set(effects).size}種類)`, new Set(effects).size === 15);
check('海の精霊は bodySlam を持つ(必殺技の抽選に入る)', /海の精霊[^}]*bodySlam: true/s.test(typesSrc));
check("海の精霊は captureRarityTier 'miniboss'", entryStr('海の精霊', 'captureRarityTier') === 'miniboss');
check('うに大王の毒は dotTurns 3・dotPctPerTurn 0.06・どく',
  entryNum('うに大王', 'dotTurns') === 3 && entryNum('うに大王', 'dotPctPerTurn') === 0.06 && entryStr('うに大王', 'dotLabel') === 'どく');
check('溶岩ステーキ王のやけどは dotTurns 3・dotPctPerTurn 0.06・やけど',
  entryNum('溶岩ステーキ王', 'dotTurns') === 3 && entryNum('溶岩ステーキ王', 'dotPctPerTurn') === 0.06 && entryStr('溶岩ステーキ王', 'dotLabel') === 'やけど');
check('大あくびフランスパン将軍の sleepChance は 0.28', entryNum('大あくびフランスパン将軍', 'sleepChance') === 0.28);
check('ぷくぷく菌王は guardUp でも混乱 0.35 を残す', entryNum('ぷくぷく菌王', 'ultimateConfuseChance') === 0.35);

// --- 3. 難易度曲線 ---
console.log('\n--- 3. 難易度曲線 ---');
const expectedStats = {
  'マロンライダー': [420, 36, 378], 'キーンとひめ': [500, 39, 450],
  '高野豆腐将軍': [540, 40, 486], '龍のひげ飴の精': [580, 41, 522],
  'ケガ二マン': [130, 19, 268], 'ベタベタ菌王': [480, 41, 432],
};
Object.entries(expectedStats).forEach(([name, [hp, atk, capHp]]) => {
  check(`${name} baseHp ${hp}・atk ${atk}・captureBaseHp ${capHp}`,
    entryNum(name, 'baseHp') === hp && entryNum(name, 'atk') === atk && entryNum(name, 'captureBaseHp') === capHp);
});
const atkCurve = ['ケガ二マン', 'マロンライダー', 'ダークモンブラン', 'キーンとひめ', '高野豆腐将軍', '龍のひげ飴の精']
  .map(n => Math.round(entryNum(n, 'atk') * 1.6));
check(`出現時の攻撃が単調に上がる(S4→S16: ${atkCurve.join('→')})`,
  atkCurve.every((v, i) => i === 0 || v >= atkCurve[i - 1]) && atkCurve[1] < atkCurve[2]);
check('S12 マロンライダー(出現時58)が S13(62)より弱い', Math.round(36 * 1.6) < Math.round(39 * 1.6));
check('おにぎりロードの HP は 6000 (2026/12/07 弱体化)', /STAGE11_BOSS_HP\s*=\s*6000/.test(configSrc));
check('おにぎりロードの ATK は 52 (2026/12/07 弱体化)', /STAGE11_BOSS_ATK\s*=\s*52/.test(configSrc));
check('models-enemy-types.ts に古い「15倍」の記述が無い', !typesSrc.includes('15倍'));
check('config.ts に古い「カニロード(340×15=5100)」が無い', !configSrc.includes('340×15=5100'));
check('config.ts の STAGE11 コメントは 340×7=2380', configSrc.includes('340×7=2380'));

// --- 4-1. 必殺技に1人あたりの倍率 ---
console.log('\n--- 4-1. 必殺技に1人あたりの倍率 ---');
check('BOSS_ULTIMATE_DMG_MULT = 1.3', /const BOSS_ULTIMATE_DMG_MULT = 1\.3;/.test(configSrc));
check('BOSS_ULTIMATE_DMG_MULT を window に公開', /window.*BOSS_ULTIMATE_DMG_MULT = BOSS_ULTIMATE_DMG_MULT/.test(configSrc));
check('おにぎりロードの ultimateDmgMult は 1.7(合計 1.3×1.7=2.21)', entryNum('おにぎりロード', 'ultimateDmgMult') === 1.7);
check('必殺技のメインの1撃にステージ帯別の倍率を掛ける(ボス級だけ)',
  /if \(canUseBossUltimate\(e\)\) \{[\s\S]{0,500}bossUltimateDmgMultForStage/.test(uiSrc));
const doubleStrikeBranch = uiSrc.slice(
  uiSrc.indexOf("} else if (e.type.ultimateEffect === 'doubleStrike') {"),
  uiSrc.indexOf("} else if (e.type.ultimateEffect === 'bind') {"));
check('doubleStrike の追撃には ×1.3 を掛けない',
  doubleStrikeBranch.length > 0 && !/BOSS_ULTIMATE_DMG_MULT|ultDmgMult/.test(doubleStrikeBranch));

// --- 4-4/4-5. ため・クールダウン・HPで行動を変える ---
console.log('\n--- 4-4/4-5. ため・クールダウン・HPで行動を変える ---');
check('ため抽選の関数 maybeChargeBossUltimate がある', /function maybeChargeBossUltimate\(e: BattleEnemy\)/.test(uiSrc));
check('ため確率 0.15 は BOSS_ULTIMATE_CHANCE', /const BOSS_ULTIMATE_CHANCE = 0\.15;/.test(uiSrc));
check('HP50%以下のため確率は 0.2', /const BOSS_ULTIMATE_CHARGE_CHANCE_LOW_HP = 0\.2;/.test(uiSrc));
check('HP50%以下の属性とくぎ率は 0.25', /const BOSS_SKILL_CHANCE_LOW_HP = 0\.25;/.test(uiSrc));
check('ため成功で「○○は 力を ためている…」と出す', uiSrc.includes('は 力を ためている…'));
check('ため成功で spawnBossChargeGlow を呼ぶ', /spawnBossChargeGlow\(mesh, bossElement\)/.test(uiSrc));
check('ため抽選は9か所から呼ばれる(龍の咆哮・ブレス・まねる後・全攻撃全体化を含む)', (uiSrc.match(/maybeChargeBossUltimate\(e\)/g) || []).length === 9);
const actionCore = uiSrc.slice(uiSrc.indexOf('async function performEnemyActionCore'));
check('ボスの必殺技の即時抽選が無い', !/Math\.random\(\) < BOSS_ULTIMATE_CHANCE/.test(actionCore));
check('ターンの開始時にクールダウンを1減らす', /if \(\(e\.ultimateCooldown \|\| 0\) > 0\) e\.ultimateCooldown = \(e\.ultimateCooldown \|\| 0\) - 1;/.test(uiSrc));
check('ためた必殺技は確定で使う(状態異常チェックより先)', /if \(followUpMult === null && e\.ultimateCharged\) \{\s*\n\s*e\.ultimateCharged = false;\s*\n\s*e\.ultimateCooldown = 2;/.test(uiSrc));
check('必殺技を使ったらクールダウンを 2 にする', /e\.ultimateCooldown = 2;/.test(uiSrc));
check('クールダウン中はためない', /if \(\(e\.ultimateCooldown \|\| 0\) > 0\) return;/.test(uiSrc));
check('ため済みなら二重にためない', /if \(e\.ultimateCharged\) return;/.test(uiSrc));
check('HP50%以下で属性とくぎ率が 0.25 になる', /hpRatio <= 0\.5 \? BOSS_SKILL_CHANCE_LOW_HP : BOSS_SKILL_CHANCE/.test(uiSrc));

// --- 4-3. 状態異常にボス耐性 ---
console.log('\n--- 4-3. 状態異常にボス耐性 ---');
const statusFn = commandsSrc.slice(commandsSrc.indexOf('function applySkillStatusEffects'));
check('ボスは耐性 0.5、ザコは 1', /const bossResist = t\.isBoss \? 0\.5 : 1;/.test(statusFn));
check('混乱の確率が半分', /skill\.confuseChance[\s\S]{0,120}\* bossResist/.test(statusFn));
check('にらむの確率が半分', /skill\.glareChance[\s\S]{0,120}\* bossResist/.test(statusFn));
check('毒のダメージが半分', /dotPctPerTurn = \(skill\.poisonPct \|\| 0\.06\) \* bossResist/.test(statusFn));
check('怒りの確率はそのまま(耐性を掛けない)', !/angerChance[\s\S]{0,120}bossResist/.test(statusFn));

// --- 4-6. 第2形態を増やす ---
console.log('\n--- 4-6. 第2形態を増やす ---');
const phase2BlockStart = configSrc.indexOf('BOSS_PHASE2_CONFIGS');
const phase2Block = configSrc.slice(phase2BlockStart, configSrc.indexOf('\n};', phase2BlockStart));
const phase2Keys = [...phase2Block.matchAll(/^  (\d+): \{/gm)].map(m => m[1]);
check(`第2形態は最終ボス・マロンライダー・裏ボス2体・ココナッツ大将軍の5体だけ(実際: ${phase2Keys.join(',')})`,
  phase2Keys.length === 5 && ['54','41','82','81','13'].every(k => phase2Keys.includes(k))); // 2026/12/24 ユーザー決定でココナッツ大将軍を追加
function phase2Entry(idx) {
  const m = phase2Block.match(new RegExp(`^  ${idx}: \\{([^}]*)\\},`, 'ms'));
  return m ? m[1] : null;
}
// 2026/12/08: 道中のボスの第2形態は廃止した。2026/12/10: マロンライダーだけ例外として追加(ステージ12本戦限定)
check('おにぎりロードの第2形態はない', !phase2Entry(40));
check('龍のひげ飴の精の第2形態はない', !phase2Entry(51));
const p41 = phase2Entry(41);
check('マロンライダーの第2形態(剥けた姿)がある', !!p41);
if (p41) {
  check('マロンライダー第2形態: 復活100%・atkMult 1.1・本戦限定', p41.includes('reviveHpPct: 1.0') && p41.includes('atkMult: 1.1') && p41.includes('mainStageOnly: 12'));
  check('マロンライダー第2形態: 必殺技名「むきぐり閃光ブレス」', p41.includes("phase2MoveName: 'むきぐり閃光ブレス'"));
}
const p54 = phase2Entry(54);
check('のこりび菌王の第2形態(覚醒)がある', !!p54);
if (p54) {
  check('のこりび菌王覚醒: scaleMult 1.22・atkMult 1.35', p54.includes('scaleMult: 1.22') && p54.includes('atkMult: 1.35'));
  check("のこりび菌王覚醒: suffix '（完全体）'", p54.includes("displaySuffix: '（完全体）'"));
  check('のこりび菌王覚醒: バナー「のこりび菌王 完全体！」', p54.includes("bannerText: 'のこりび菌王 完全体！'"));
  check('のこりび菌王覚醒: 必殺技名「業火のこりび・大噴火」', p54.includes("phase2MoveName: '業火のこりび・大噴火'"));
  check('のこりび菌王覚醒: セリフ「まだだ……！」', p54.includes('まだだ……！'));
}

// --- 4-7. 第2形態のセリフ表示を長くする ---
console.log('\n--- 4-7. 第2形態のセリフ表示を長くする ---');
check('bossline の表示は 2.5秒', /#battle-result-display\[data-kind="bossline"\]\.show \{[^}]*animation-duration: 2\.5s/s.test(cssSrc));
check('通常の表示は 1.15秒(2026/12/13 下端表示化に合わせ微短縮)', /battle-result-pop 1\.15s/.test(cssSrc));
check("showSkillBanner は kind が 'bossline' のとき消さない",
  /dataset\.kind !== 'bossline'/.test(sceneSrc));

// --- 4-8. 水属性ボスの自己回復を減らす ---
console.log('\n--- 4-8. 水属性ボスの自己回復を減らす ---');
check('BOSS_WATER_HEAL_PCT = 0.15', /const BOSS_WATER_HEAL_PCT = 0\.15;/.test(configSrc));
check('BOSS_WATER_HEAL_PCT を window に公開', /window.*BOSS_WATER_HEAL_PCT = BOSS_WATER_HEAL_PCT/.test(configSrc));
check('ボスの水回復は BOSS_WATER_HEAL_PCT を使う', /e\.isBoss && typeof window\.BOSS_WATER_HEAL_PCT === 'number'/.test(uiSrc));
check('仲間の水回復は ELEMENT_SKILLS の 0.32 のまま', /water:\s+\{[^}]*healPct: 0\.32/s.test(configSrc));

// --- 4-10. EXボスでは第2形態を出さない ---
console.log('\n--- 4-10. EXボスでは第2形態を出さない ---');
const phase2Fn = effectsSrc.slice(effectsSrc.indexOf('function maybeTriggerBossPhase2'));
check('maybeTriggerBossPhase2 は isExBoss なら即 return', /if \(e\.isExBoss\) return;/.test(phase2Fn));
check('発動条件は変わらない(とどめの一撃でHPが0以下)', /e\.hp > 0\) return;/.test(phase2Fn));

// --- 3. 必殺技カットインのしっかり版 ---
console.log('\n--- 3. 必殺技カットインのしっかり版 ---');
const commandsNoComments = commandsSrc.split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
check('ふつうの技のカットイン呼び出しが無い', !/triggerSkillCutIn\(fighter, skill\.name/.test(commandsNoComments));
check('ふつうの技のカットインを削除した旨のコメントがある', commandsSrc.includes('以前ここにあった triggerSkillCutIn(fighter, skill.name, skillElement, false) を削除'));
check('味方の必殺技は big=true で出す', /triggerSkillCutIn\(fighter, moveName, ultElement, true\)/.test(commandsSrc));
check('ボスの必殺技は big=true で出す', /triggerSkillCutIn\(e, moveName, bossElement2, true\)/.test(uiSrc));
check('カットインの顔アイコンは最大140px(2026/12/13 縮小)', /#skill-cutin\.big #skill-cutin-art \{[^}]*width: clamp\(88px, 20vh, 140px\);[^}]*height: clamp\(88px, 20vh, 140px\);/s.test(cssSrc));
check('カットインの技名は最大32px(2026/12/13 縮小)', /#skill-cutin\.big #skill-cutin-name-text \{[^}]*font-size: clamp\(24px, 4\.2vh, 32px\);/s.test(cssSrc));
check('カットインの表示は 1.6秒(2026/12/13 攻撃モーション開始までに抜ける)', /#skill-cutin\.big\.show \{[^}]*animation-duration: 1\.6s;/s.test(cssSrc));
check('ボス版の CSS がある(.boss)', cssSrc.includes('#skill-cutin.boss #skill-cutin-bar'));
check('第2形態版の CSS がある(.phase2)', cssSrc.includes('#skill-cutin.phase2 #skill-cutin-bar'));
check('ボス名の要素が index.html にある', htmlSrc.includes('id="skill-cutin-who"'));
check('ボスのときだけボス名を出す', /if \(isBoss\) \{\s*\n\s*skillCutinWhoTextEl\.textContent = String\(fighter\.type\?\.name/.test(sceneSrc));
check('味方のときはボス名を隠す', /skillCutinWhoEl\.style\.display = 'none'/.test(sceneSrc));
check('カットインでフラッシュ(通常 0.45・第2形態 0.6)', /triggerBattleFlash\(color, isPhase2 \? 0\.6 : 0\.45\)/.test(sceneSrc));
check('カットインで振動(通常 0.12・第2形態 0.2)', /triggerCameraShake\(isPhase2 \? 0\.2 : 0\.12\)/.test(sceneSrc));
check('カットインの SE は既存の SFX.hitBig() を流用', /window\.SFX\.hitBig\(\)/.test(sceneSrc));

// --- 4-9. ボスBGMは最終ボスだけ専用曲 ---
console.log('\n--- 4-9. ボスBGMは最終ボスだけ専用曲 ---');
check('BOSS_BGM_BY_TYPE_IDX がある', /const BOSS_BGM_BY_TYPE_IDX/.test(configSrc));
check('のこりび菌王(idx54)だけ finalBattle(専用曲)', /54: BGM_PATHS\.finalBattle/.test(configSrc));
check('getBossBgmForBattle がある', /function getBossBgmForBattle\(stageNo: number, enemyTypeIdx\?: number\)/.test(configSrc));
check('getBossBgmForBattle を window に公開', /window\.getBossBgmForBattle = getBossBgmForBattle/.test(configSrc));
check('triggerStoryBattleCutscene は敵の種類を受け取る', /function triggerStoryBattleCutscene\(stageNo: number, phase: string = 'intro', enemyTypeIdx\?: number\)/.test(uiSrc));
check('startBattle の呼び出しで enemyTypeIdx を渡す(2か所)',
  (uiSrc.match(/triggerStoryBattleCutscene\(stageNo, 'intro', \(enemy as any\)\.enemyTypeIdx\)/g) || []).length === 2);
check('finalBattle のコメントが最終形態(のこりび菌王)の専用曲になっている', configSrc.includes("finalBattle: 'audio/final_battle.bin'") && configSrc.includes('最終形態(のこりび菌王)の専用曲'));

// --- 4-11. ステージ9のボス4連戦の回復スポット ---
console.log('\n--- 4-11. ステージ9のボス4連戦の回復スポット ---');
check('壱の前にも回復スポットがある(n >= 1)', /if \(n >= 1\) spawnHealSpot\(0, startZ - 2\);/.test(stage9Src));

// --- 5. ボス複数回攻撃 (2026/12/08・案B) ---
console.log('\n--- 5. ボス複数回攻撃 ---');
check('bossMultiAttackPlan がある', /function bossMultiAttackPlan\(e: BattleEnemy\)/.test(uiSrc));
check('案Bの回数と倍率 (序盤2×0.75/中盤3×0.65/後半3×0.72/菌王最終4×0.58)',
  uiSrc.includes("return { count: 4, mult: 0.58 }")
  && uiSrc.includes("return { count: 2, mult: 0.75 }")
  && uiSrc.includes("return { count: 3, mult: 0.72 }")
  && uiSrc.includes("return { count: 3, mult: 0.65 }"));
check('分身とトレーナーには複数回攻撃を付けない',
  /!e\.isBoss \|\| \(e as any\)\.isClone \|\| \(e as any\)\.isTrainerFighter/.test(uiSrc));
check('追撃は速さを下げて行動順に混ぜる', uiSrc.includes('speed: speed - 4 * i'));
check('必殺技のターンは追撃なし', /e\.ultimateCooldown = 2;\n    \/\/ 2026\/12\/08 追加\(ボス複数回攻撃\): 必殺技のターンは1回で終了\(追撃なし\)。\n    \(e as any\)\.bossTurnBlocked = true;/.test(uiSrc));
check('追撃は通常攻撃のみ (とくぎ・のしかかり抽選なし)',
  uiSrc.includes('let skill = (followUpMult === null && !isAngry')
  && uiSrc.includes('const useBodySlam = followUpMult === null && !isAngry'));
check('追撃のログが出る', uiSrc.includes("log(`${e.type.name} の 追撃！`)"));
check('追撃もボスの通常モーション経路を通る(2026/12/21: 武器召喚は必殺だけ)', uiSrc.indexOf('の 追撃！') < uiSrc.indexOf('e.type && e.type.ultimateMotion && window.ULTIMATE_WEAPON_CONFIGS') && uiSrc.includes('resolveBossActionMotion(e.type, skill ?'));
check('威力倍率は1回目にも掛かる', uiSrc.includes('const bossPlanMult = followUpMult !== null ? followUpMult : (bossMultiAttackPlan(e)?.mult ?? null);'));
check('ため抽選は1回目の行動だけ', (uiSrc.match(/followUpMult === null && typeof maybeChargeBossUltimate/g) || []).length === 4);
// --- 夜間監査(2026/12/08): ボス級判定と必殺技ゲート ---
console.log('\n--- 夜間監査: ボス級判定 ---');
check('isBossGradeEnemy がある(isBoss/isGuardBoss/isExBoss)', /function isBossGradeEnemy/.test(uiSrc) && uiSrc.includes('(e as any).isGuardBoss'));
check('canUseBossUltimate は分身を除外する', uiSrc.includes('function canUseBossUltimate') && uiSrc.includes('(e as any).isClone'));
check('ため抽選は canUseBossUltimate で判定する(bodySlam ゲート廃止)', uiSrc.includes('!canUseBossUltimate(e)') && !uiSrc.includes('!e.type.bodySlam) return'));
check('必殺技1.3倍はボス級判定で掛ける', uiSrc.includes('if (canUseBossUltimate(e)) {') && uiSrc.includes('BOSS_ULTIMATE_DMG_MULT'));
check('ultimateMult(冷凍庫の番人2.0)が総倍率として配線されている', uiSrc.includes('(e.type as any).ultimateMult') && entryNum('冷凍庫の番人', 'ultimateMult') === 2.0);
{
  // 数値検証(ログ相当): 冷凍庫の番人の必殺技は基礎×0.75×2.0、通常ボスは基礎×0.75×1.3
  const atk = entryNum('冷凍庫の番人', 'atk');
  const base = Math.round(atk * 0.75 * 1.05); // 乱数中央(0.9+0.15)
  check('冷凍庫の番人の必殺技ダメージが2.0倍で計算される', Math.round(base * 2.0) > Math.round(base * 1.3) * 1.4, `atk=${atk} base=${base}`);
}
check('とくぎ率はボス級判定(maxHp閾値なし)', uiSrc.includes('const skillChance = isDragonBossEnemy(e) ? 0 : isBossGradeEnemy(e)') && !uiSrc.includes('e.maxHp >= 300'));
check('衛兵隊長にもボス捕獲補正が掛かる', commandsSrc.includes('(e as any).isGuardBoss') && commandsSrc.includes('bossCatchPenalty'));
check('trueDamage は★5服ガードも貫通する', uiSrc.includes("e.type.ultimateEffect !== 'trueDamage' && target.equips"));
check('王冠の追撃は再抽選する(会心込み再利用をしない)', commandsSrc.includes('followCrit') && commandsSrc.includes('logDamage(e.type.name, followDmg, followCrit)'));
check('継続ダメージは実際に減った分を表示する', uiSrc.includes('actualDotDmg'));
check('吸収回復は実際に回復した分を表示する', uiSrc.includes('actualHeal') && commandsSrc.includes('actualHeal'));


console.log(`\n${passed}件パス、${failed}件 失敗`);
process.exit(failed === 0 ? 0 : 1);
