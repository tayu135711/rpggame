/**
 * test/test_hidden_boss_companions.js — 龍・石ゴーレム・Mint素材4点の仲間化 (2026/12/14)
 *  - 龍(おこげ龍)・ロックチョコゴーレムは初回捕獲不可・再戦で捕獲可(ボス捕獲ルール)
 *  - 食材カテゴリ: 龍=肉・魚介系(肉枠) / ゴーレム=種類表なし(石・弱点は個別指定ミネラル→ビタミン)
 *    ゆで卵=卵・乳製品 / チーズケーキ=お菓子 / バタークロワッサン=パン / アボカド=野菜・果物
 *  - Mint新種4体は出現プールに入り、専用とくぎ・豆知識・設定を持つ
 *  - 図鑑の分母は65種→71種。裏ボス戦の全体2000ギミックは不変
 * 実行方法: node test/test_hidden_boss_companions.js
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

const enemyTypesSrc = read('js/models-enemy-types.ts');
const configSrc = read('js/config.ts');
const freshnessSrc = read('js/freshness.ts');
const stomachSrc = read('js/stomach.ts');
const battleUiSrc = read('js/battle-ui.ts');
const dexSrc = read('js/island-dex.ts');
const loreSrc = read('js/monster-lore.ts');
const knowledgeSrc = read('js/knowledge.ts');

const names = [...enemyTypesSrc.matchAll(/\{ name: '([^']+)'/g)].map((m) => m[1]);
const idx = (n) => names.indexOf(n);

console.log('== 龍・ゴーレム・Mint新種の仲間化 ==');

// --- 1. 種族と図鑑分母 ---
check('敵種は102種', names.length === 102, String(names.length));
check('龍はidx81・ゴーレムはidx82', idx('おこげ龍') === 81 && idx('ロックチョコゴーレム') === 82);
check('Mint新種はidx83〜86',
  idx('ゆでたまごぼうや') === 83 && idx('チーズケーキの精') === 84
  && idx('バタークロワッサンぼうや') === 85 && idx('アボカドの精') === 86);
// uncatchable は種族エントリの中だけに現れる(87種 - 16種 = 捕獲可能71種)
const uncatchableCount = (enemyTypesSrc.match(/uncatchable: true/g) || []).length;
const capturable = names.filter((n) => {
  const at = enemyTypesSrc.indexOf(`name: '${n}'`);
  const next = enemyTypesSrc.indexOf("{ name: '", at + 1);
  return !/uncatchable: true/.test(enemyTypesSrc.slice(at, next < 0 ? at + 600 : next));
});
check('捕獲可能は86種(図鑑の分母 65→71→74→82→86)', capturable.length === 86, String(capturable.length));
['おこげ龍', 'ロックチョコゴーレム', 'ゆでたまごぼうや', 'チーズケーキの精', 'バタークロワッサンぼうや', 'アボカドの精']
  .forEach((n) => check(`${n} は捕獲可能`, capturable.includes(n)));

// --- 2. 捕獲ロック(初回不可・再戦可)を実コードで確認 ---
function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) return null;
  let depth = 0, end = -1;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
  }
  return transformSync('extract.ts', src.slice(start, end + 1)).code;
}
{
  const sandbox = {
    console,
    ENEMY_TYPES: names.map((name) => ({ name })),
    STAGE_BOSS_TYPE_IDX: { 12: 41, 16: 51 },
    loreBossDefeatCounts: {},
    storyFlags: {},
    isStageCleared: () => true, // ステージ12/16クリア済みでも裏ボス初回はロックされること
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext([
    extractFunction(battleUiSrc, 'bossDefeatCountForCapture'),
    extractFunction(battleUiSrc, 'isBossSpeciesForCapture'),
    extractFunction(battleUiSrc, 'isBossCaptureLocked'),
  ].join('\n'), sandbox);
  const mk = (i) => ({ isBoss: true, enemyTypeIdx: i, type: { name: names[i] } });
  check('龍は初回捕獲不可(ステージ16クリア済みでも)', sandbox.isBossCaptureLocked(mk(81)) === true);
  check('ゴーレムは初回捕獲不可(ステージ12クリア済みでも)', sandbox.isBossCaptureLocked(mk(82)) === true);
  sandbox.loreBossDefeatCounts['おこげ龍'] = 1;
  sandbox.loreBossDefeatCounts['ロックチョコゴーレム'] = 1;
  check('龍は1回倒したあとの再戦で捕獲可', sandbox.isBossCaptureLocked(mk(81)) === false);
  check('ゴーレムは1回倒したあとの再戦で捕獲可', sandbox.isBossCaptureLocked(mk(82)) === false);
  // 旧セーブ補い: 撃破記録が無くても storyFlags の撃破フラグで解ける
  sandbox.loreBossDefeatCounts = {};
  sandbox.storyFlags = { stoneGolemDefeated: true, dragonKingDefeated: true };
  check('旧セーブは撃破フラグで再戦捕獲可になる',
    sandbox.isBossCaptureLocked(mk(81)) === false && sandbox.isBossCaptureLocked(mk(82)) === false);
  check('図鑑の未捕獲案内にも裏ボスが入っている', dexSrc.includes('36, 37, 38, 40, 81, 82'));
}

// --- 3. 食材カテゴリ・栄養・弱点 ---
check('龍は肉・魚介系(肉枠)', freshnessSrc.includes("'おこげ龍': FOOD_CATEGORY.MEAT"));
check('ゆで卵は卵・乳製品(乳製品枠)', freshnessSrc.includes("'ゆでたまごぼうや': FOOD_CATEGORY.DAIRY"));
check('チーズケーキはお菓子(乳製品枠)', freshnessSrc.includes("'チーズケーキの精': FOOD_CATEGORY.DAIRY"));
check('バタークロワッサンはパン(パン枠)', freshnessSrc.includes("'バタークロワッサンぼうや': FOOD_CATEGORY.BREAD"));
check('アボカドは野菜・果物(果物枠)', freshnessSrc.includes("'アボカドの精': FOOD_CATEGORY.FRUIT"));
check('ゴーレムは種類表に入れない(石)', !/'ロックチョコゴーレム': FOOD_CATEGORY/.test(freshnessSrc));
check('ゴーレムの弱点は個別指定(ビタミン)', stomachSrc.includes("'ロックチョコゴーレム': { nutrient: 'vitamin'"));
check('栄養の割り当てがある(龍=タンパク質/ゴーレム=ミネラル/卵=タンパク質/チーズケーキ=脂質/クロワッサン=炭水化物/アボカド=脂質)',
  stomachSrc.includes("'おこげ龍': 'protein', 'ロックチョコゴーレム': 'mineral'")
  && stomachSrc.includes("'ゆでたまごぼうや': 'protein', 'チーズケーキの精': 'fat'")
  && stomachSrc.includes("'バタークロワッサンぼうや': 'carb', 'アボカドの精': 'fat'"));

// --- 4. 出現プール・とくぎ・豆知識・設定 ---
check('アボカドはステージ3プール', /3: \[10, 11, 12, 86, 98\]/.test(configSrc));
check('バタークロワッサンはステージ8プール', /8: \[30, 31, 32, 33, 34, 85\]/.test(configSrc));
check('ゆでたまごはイベント102プール', /102: \[61, 62, 63, 83\]/.test(configSrc));
check('チーズケーキはイベント103プール', /103: \[71, 72, 30, 31, 84\]/.test(configSrc));
['おこげ龍', 'ロックチョコゴーレム', 'ゆでたまごぼうや', 'チーズケーキの精', 'バタークロワッサンぼうや', 'アボカドの精']
  .forEach((n) => {
    check(`${n} の専用とくぎがある`, configSrc.includes(`'${n}':`));
    check(`${n} の豆知識がある`, knowledgeSrc.includes(`target: '${n}'`));
    check(`${n} の設定がある`, loreSrc.includes(`'${n}': [`));
  });

// --- 5. 裏ボス戦ギミックは不変・仲間時の必殺は味方水準 ---
check('全体2000は裏ボス戦ギミックのまま', configSrc.includes('const HIDDEN_BOSS_ULTIMATE_DAMAGE = 2000;'));
check('龍の仲間時必殺説明は2000を含まない',
  /allyUltimateDesc: '大渦でてき全員/.test(enemyTypesSrc));
check('ゴーレムの仲間時必殺説明は2000を含まない',
  /allyUltimateDesc: '大地をふみならして/.test(enemyTypesSrc));
check('龍に bodySlam がある(仲間時の必殺ゲート)', /name: 'おこげ龍'[\s\S]{0,300}bodySlam: true/.test(enemyTypesSrc));

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
