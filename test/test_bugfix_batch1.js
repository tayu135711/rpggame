// バグ修正の弾・第3弾(dr)のテスト: 通常ガチャ削除・大1・大2・大3・M1・I2・I3・
// calcMimicFestivalCoins・ボックス全回復・傷んだ魚・呼び出し削除
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(label, cond, detail) {
  if (cond) { passed++; console.log('  [PASS] ' + label); }
  else { failed++; console.log('  [FAIL] ' + label + (detail ? ' (' + detail + ')' : '')); }
}
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }
function stripTypes(file, code) { return transformSync(path.join(root, file), code).code; }
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}
function runJsIn(ctx, file, code, ret) {
  const js = stripTypes(file, code);
  return vm.runInContext('(function(){\n' + js + '\n;return (' + ret + ');\n})()', ctx);
}
// 「無いこと」のチェック用: // コメントと /* */ コメントを除く(コメントに名前が残っていてもコードは無い、とするため)
function stripLineComments(s) { return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''); }

const fusionSrc = read('js/island-fusion.ts');
const shopSrc = read('js/island-shop.ts');
const htmlSrc = read('index.html');
const configSrc = read('js/config.ts');
const saveSrc = read('js/save.ts');
const mainSrc = read('js/main.ts');
const mazeSrc = read('js/maze-generate.ts');
const lifeSrc = read('js/island-life.ts');
const sceneSrc = read('js/island-scene.ts');
const festivalSrc = read('js/festival-stage.ts');
const eventSrc = read('js/event-stage.ts');
const battleCmdSrc = read('js/battle-commands.ts');
const battleUiSrc = read('js/battle-ui.ts');
const freshnessSrc = read('js/freshness.ts');
const stomachSrc = read('js/stomach.ts');

// ---------- 1. 通常ガチャの削除(kani決定) ----------
console.log('--- 通常ガチャの削除 ---');
check('ガチャのタブUIが無い(#gacha-tabs)', !/#gacha-tabs/.test(htmlSrc));
check('HTMLに通常そうびガチャの表示が無い', !/通常そうびガチャ/.test(htmlSrc));
check('ガチャのタイトルはプレミアムそうびガチャ', /プレミアムそうびガチャ/.test(htmlSrc));
check('通常ガチャの入口 openGachaModal が無い',
  !/function openGachaModal/.test(stripLineComments(shopSrc)) && !/openGachaModal\(\)/.test(stripLineComments(shopSrc)));
check('通常ガチャの実行が無い(プレミアムの実行だけ残る)',
  /function executeEquipGachaPull/.test(fusionSrc) && !/GACHA_COST_EQUIP/.test(fusionSrc) && !/currentGachaTab/.test(fusionSrc));
check('プレミアムそうびガチャ(ダイヤ20)が残っている',
  /function openPremiumEquipGacha/.test(fusionSrc) && /GACHA_COST_PREMIUM_EQUIP/.test(fusionSrc));
check('レア食材ガチャ(ダイヤ10)が残っている', /buyRareFoodGacha/.test(shopSrc));

// ---------- 2. 大1: ボスを先に倒すとクリアにならない ----------
console.log('--- 大1: ボスを先に倒すとクリアになる ---');
{
  const fnSrc = extractFunction(battleCmdSrc, 'function removeBossSummonedMinions(');
  check('removeBossSummonedMinions が抜き出せる', !!fnSrc);
  if (fnSrc) {
    const removed = [];
    const logs = [];
    const boss = { name: 'ボス', alive: true };
    const summoned = { name: 'よんだ仲間', alive: true, isSummoned: true };
    const clone = { name: '分身', alive: true, isSummoned: true, isClone: true };
    const normal = { name: 'ふつうの敵', alive: true };
    const deadSummoned = { name: '死んだ召喚', alive: false, isSummoned: true };
    const ctx = {
      console,
      battleState: { enemies: [boss, summoned, clone, normal, deadSummoned] },
      removeEnemyFromBattle: (e) => { e.alive = false; removed.push(e); return false; },
      log: (m) => logs.push(m),
    };
    vm.createContext(ctx);
    const fn = runJsIn(ctx, 'js/battle-commands.ts', fnSrc, 'removeBossSummonedMinions');
    fn(boss);
    check('ボスを倒すと召喚された仲間が消える', removed.includes(summoned), `removed=${removed.map((e) => e.name).join(',')}`);
    check('ボスを倒すと分身も消える', removed.includes(clone));
    check('ボス本人は消えない', !removed.includes(boss) && boss.alive);
    check('召喚されていない敵は残る', !removed.includes(normal) && normal.alive);
    check('すでに死んだ召喚は対象外', !removed.includes(deadSummoned));
    check('分身と召喚の消えるメッセージが出る',
      logs.some((m) => m.includes('分身が 消えた')) && logs.some((m) => m.includes('よんだ仲間が 消えた')));
  }
  check('handleEnemyDefeated はボス撃破時に召喚雑魚を消す',
    /if \(e\.isBoss\) removeBossSummonedMinions\(e\);/.test(battleCmdSrc));
  check('召喚雑魚を消してから全滅判定をする(順番が正しい)',
    battleCmdSrc.indexOf('removeBossSummonedMinions(e)') < battleCmdSrc.indexOf('const allDefeated = removeEnemyFromBattle(e)'));
  check('捕獲時もボスの召喚雑魚を消す', /if \(e\.isBoss\) removeBossSummonedMinions\(e\);/.test(battleCmdSrc)
    && battleCmdSrc.indexOf('removeBossSummonedMinions', battleCmdSrc.indexOf('function executeCapture')) >= 0);
  check('召喚時に isSummoned が付く', /isSummoned: true/.test(battleUiSrc));
  check('分身にも isSummoned が付く', /isClone: true, cloneOf: e, isSummoned: true/.test(battleUiSrc));
}

// ---------- 3. 大2: 薬の報酬が consumables に届く＋救済 ----------
console.log('--- 大2: 薬の報酬が consumables に届く＋救済 ---');
{
  // festivalGiveItem: そのまま呼ぶ
  const giveSrc = extractFunction(festivalSrc, 'function festivalGiveItem(');
  check('festivalGiveItem が抜き出せる', !!giveSrc);
  if (giveSrc) {
    const ctx = { console, consumables: { potion: 0, mpPotion: 0, revive: 0 } };
    vm.createContext(ctx);
    const give = runJsIn(ctx, 'js/festival-stage.ts', giveSrc, 'festivalGiveItem');
    give('potion', 2);
    give('revive', 1);
    check('おまつりの薬が consumables に入る', ctx.consumables.potion === 2 && ctx.consumables.revive === 1,
      `potion=${ctx.consumables.potion} revive=${ctx.consumables.revive}`);
    give('nope', 5);
    check('知らない薬キーは無視される', ctx.consumables.nope === undefined);
  }
  // スタンプ報酬の救済: すでに claimed 済みの薬だけまとめて付与
  const compTable = festivalSrc.match(/const FESTIVAL_STAMP_POTION_COMPENSATION[^=]*= \[[\s\S]*?\n\];/);
  const compSrc = extractFunction(festivalSrc, 'function grantFestivalStampPotionCompensation(');
  check('スタンプ救済の表と関数が抜き出せる', !!compTable && !!compSrc);
  if (compTable && compSrc) {
    const ctx = {
      console,
      consumables: { potion: 0, mpPotion: 0, revive: 0 },
      festivalState: { claimedStamps: [3, 5, 7, 25] },
    };
    vm.createContext(ctx);
    const grant = runJsIn(ctx, 'js/festival-stage.ts',
      giveSrc + '\n' + compTable[0] + '\n' + compSrc, 'grantFestivalStampPotionCompensation');
    check('救済で薬がまとめて付与される(3→1・5→3・7→MP2・25→かけら2)',
      grant() === true && ctx.consumables.potion === 4 && ctx.consumables.mpPotion === 2 && ctx.consumables.revive === 2,
      `potion=${ctx.consumables.potion} mp=${ctx.consumables.mpPotion} revive=${ctx.consumables.revive}`);
    const ctx2 = {
      console,
      consumables: { potion: 0, mpPotion: 0, revive: 0 },
      festivalState: { claimedStamps: [] },
    };
    vm.createContext(ctx2);
    const grant2 = runJsIn(ctx2, 'js/festival-stage.ts',
      giveSrc + '\n' + compTable[0] + '\n' + compSrc, 'grantFestivalStampPotionCompensation');
    check('claimed が無ければ救済はなにもしない', grant2() === false
      && ctx2.consumables.potion === 0 && ctx2.consumables.mpPotion === 0 && ctx2.consumables.revive === 0);
  }
  // 実り交換の薬: HARVEST_TRADES の onTrade を直接呼ぶ
  const tradesMatch = eventSrc.match(/const HARVEST_TRADES[^=]*= \[[\s\S]*?\n\];/);
  check('HARVEST_TRADES が抜き出せる', !!tradesMatch);
  if (tradesMatch) {
    const ctx = { console, consumables: { potion: 0, mpPotion: 0, revive: 0 } };
    vm.createContext(ctx);
    const trades = runJsIn(ctx, 'js/event-stage.ts', tradesMatch[0], 'HARVEST_TRADES');
    trades.find((t) => t.id === 'potion').onTrade();
    trades.find((t) => t.id === 'mpPotion').onTrade();
    trades.find((t) => t.id === 'revive').onTrade();
    check('実り交換の薬が consumables に入る',
      ctx.consumables.potion === 1 && ctx.consumables.mpPotion === 1 && ctx.consumables.revive === 1,
      `potion=${ctx.consumables.potion} mp=${ctx.consumables.mpPotion} revive=${ctx.consumables.revive}`);
  }
  // オアシスのマイルストーン救済
  const pirateTable = eventSrc.match(/const PIRATE_MILESTONES[^=]*= \[[\s\S]*?\n\];/);
  const captainTable = eventSrc.match(/const CAPTAIN_MILESTONES[^=]*= \[[\s\S]*?\n\];/);
  const gardenCompSrc = extractFunction(eventSrc, 'function grantEventGardenPotionCompensation(');
  check('オアシス救済の表と関数が抜き出せる', !!pirateTable && !!captainTable && !!gardenCompSrc);
  if (pirateTable && captainTable && gardenCompSrc) {
    const ctx = {
      console,
      consumables: { potion: 0, mpPotion: 0, revive: 0 },
      eventGardenProgress: { claimedMilestones: [15, 30, 50], claimedBossMilestones: [3, 5, 10] },
    };
    vm.createContext(ctx);
    const grant = runJsIn(ctx, 'js/event-stage.ts',
      pirateTable[0] + '\n' + captainTable[0] + '\n' + gardenCompSrc, 'grantEventGardenPotionCompensation');
    check('オアシスの救済で薬がまとめて付与される(海賊15・30・50＋船長3・5・10)',
      grant() === true && ctx.consumables.potion === 5 && ctx.consumables.mpPotion === 5 && ctx.consumables.revive === 3,
      `potion=${ctx.consumables.potion} mp=${ctx.consumables.mpPotion} revive=${ctx.consumables.revive}`);
  }
  // 救済はロード時に一度だけ(フラグ付き)
  check('救済は potionCompensationGranted フラグで一度だけ',
    /potionCompensationGranted/.test(saveSrc)
    && saveSrc.indexOf('grantFestivalStampPotionCompensation') >= 0
    && saveSrc.indexOf('grantEventGardenPotionCompensation') >= 0);
  check('ゲーム側に playerInventory への書き込みが残っていない(コメントを除く)',
    !/playerInventory/.test(stripLineComments(festivalSrc)) && !/playerInventory/.test(stripLineComments(eventSrc)));
}

// ---------- 4. 大3: ロード時の収穫引き継ぎが現行セーブで発火しない ----------
console.log('--- 大3: ロード時の収穫引き継ぎ ---');
check('loadGame に migrateHarvestToFestival の呼び出しが無い',
  !/migrateHarvestToFestival\(/.test(saveSrc));
check('v2→v3 の移行は migrateSaveData の中に残っている',
  /data\.festival\.migratedHarvest = true/.test(saveSrc));
check('ロード時に migrateSaveData が呼ばれる', /migrateSaveData\(/.test(saveSrc));

// ---------- 5. M1: 仲良し2人組のHP+4%回復は1回だけ ----------
console.log('--- M1: 仲良し2人組の回復は1回だけ ---');
check('2回目の回復は _healed フラグで1回だけ',
  mazeSrc.includes('${flagKey}_healed') && mazeSrc.includes('flags[healKey] = true'));
check('回復はフラグが無いときだけ', /if \(!flags\[healKey\]\)/.test(mazeSrc));
check('回復量は今まで通りHP4%', /healPartyByPct\(0\.04\)/.test(mazeSrc));
check('回復の文言は回復したときだけ出る(1か所だけ)',
  mazeSrc.split('パーティ全員のHPが少し回復した').length - 1 === 1);

// ---------- 6. I2: 拡張Dの案内より仲間化の挑戦を先に出す ----------
console.log('--- I2: 仲間化の挑戦が拡張Dの案内より先 ---');
{
  const fnSrc = extractFunction(sceneSrc, 'function talkToMukimukiMan(');
  check('talkToMukimukiMan が抜き出せる', !!fnSrc);
  if (fnSrc) {
    check('仲間化の判定が拡張Dの案内より先',
      fnSrc.indexOf('hasAllProteinCompanions') >= 0
      && fnSrc.indexOf('hasAllProteinCompanions') < fnSrc.indexOf('isIslandExpansionDAvailable'));
    check('挑戦の案内が拡張の案内より先',
      fnSrc.indexOf('showMukimukiChallengeOffer') >= 0
      && fnSrc.indexOf('showMukimukiChallengeOffer') < fnSrc.indexOf('showMukimukiExpansionOffer'));
    check('10体そろえば挑戦の案内が出る', /showMukimukiChallengeOffer\(\)/.test(fnSrc));
  }
}

// ---------- 7. I3: 期限切れ(SPOILED)の魚は通常の料理に使えない ----------
console.log('--- I3: 傷んだ魚は料理に使えない ---');
{
  const countSrc = extractFunction(lifeSrc, 'function getCookableFishCountForSpecies(');
  const consumeSrc = extractFunction(lifeSrc, 'function consumeCookableFish(');
  check('料理用の魚の関数が抜き出せる', !!countSrc && !!consumeSrc);
  if (countSrc && consumeSrc) {
    const summaries = {
      'タイ': { fresh: 1, expired: 0, spoiled: 2 },
      'サバ': { fresh: 0, expired: 1, spoiled: 5 },
      'アジ': { fresh: 0, expired: 0, spoiled: 3 },
    };
    const ctx = {
      console,
      getFishFreshnessSummaryForSpecies: (name) => summaries[name] || null,
      FRESHNESS_STATUS: { FRESH: 'FRESH', EXPIRED: 'EXPIRED', SPOILED: 'SPOILED' },
      consumeOneFish: () => null,
    };
    vm.createContext(ctx);
    const fns = runJsIn(ctx, 'js/island-life.ts', countSrc + '\n' + consumeSrc,
      '{ getCookableFishCountForSpecies, consumeCookableFish }');
    check('使える魚の数は新鮮＋期限切れだけ(傷んだ2匹は数えない)',
      fns.getCookableFishCountForSpecies('タイ', 0) === 1, `count=${fns.getCookableFishCountForSpecies('タイ', 0)}`);
    check('期限切れだけでも使える', fns.getCookableFishCountForSpecies('サバ', 0) === 1);
    check('傷んだだけの魚は使えない(0匹)', fns.getCookableFishCountForSpecies('アジ', 0) === 0);
    // 消費は FRESH→EXPIRED の順で、SPOILED は絶対に取り出さない
    const calls = [];
    const ctx2 = {
      console,
      getFishFreshnessSummaryForSpecies: (name) => summaries[name] || null,
      FRESHNESS_STATUS: { FRESH: 'FRESH', EXPIRED: 'EXPIRED', SPOILED: 'SPOILED' },
      consumeOneFish: (purpose, status, species) => {
        calls.push([purpose, status, species]);
        // 新鮮があれば新鮮を、無ければ期限切れを返す。傷んだ魚は返さない。
        if (status === 'FRESH') return summaries[species] && summaries[species].fresh > 0 ? { name: species } : null;
        if (status === 'EXPIRED') return summaries[species] && summaries[species].expired > 0 ? { name: species } : null;
        return null;
      },
    };
    vm.createContext(ctx2);
    const fns2 = runJsIn(ctx2, 'js/island-life.ts', countSrc + '\n' + consumeSrc,
      '{ getCookableFishCountForSpecies, consumeCookableFish }');
    calls.length = 0;
    check('新鮮な魚があるときは新鮮な魚を使う',
      fns2.consumeCookableFish('タイ') && calls.length === 1 && calls[0][1] === 'FRESH');
    calls.length = 0;
    check('新鮮が無ければ期限切れの魚を使う',
      fns2.consumeCookableFish('サバ') && calls.length === 2 && calls[1][1] === 'EXPIRED');
    calls.length = 0;
    check('傷んだだけの魚は消費できない',
      fns2.consumeCookableFish('アジ') === null && calls.every((c) => c[1] !== 'SPOILED'));
  }
  check('料理の魚えらびは使える数で表示する', /getCookableFishCountForSpecies\(s\.name/.test(lifeSrc));
  check('通常の料理で consumeCookableFish を使う', /consumeCookableFish\(speciesName\)/.test(lifeSrc));
  check('組み合わせ料理で consumeCookableFish を使う', /consumeCookableFish\(fishName\)/.test(lifeSrc));
}

// ---------- 8. calcMimicFestivalCoins: ミミック祭りのコイン2倍 ----------
console.log('--- 8. ミミック祭りのコイン2倍 ---');
{
  const calcSrc = extractFunction(configSrc, 'function calcMimicFestivalCoins(');
  const daySrc = extractFunction(configSrc, 'function isMimicFestivalDay(');
  const hashSrc = extractFunction(configSrc, 'function mimicFestivalDayHash(');
  check('ミミック祭りの関数が抜き出せる', !!calcSrc && !!daySrc && !!hashSrc);
  if (calcSrc && daySrc && hashSrc) {
    const ctx = { console, window: { getGameDayKey: () => '2026-12-03' } };
    vm.createContext(ctx);
    const fns = runJsIn(ctx, 'js/config.ts', calcSrc + '\n' + daySrc + '\n' + hashSrc,
      '{ calcMimicFestivalCoins, isMimicFestivalDay }');
    let festivalDay = null; let normalDay = null;
    for (let d = 1; d <= 31; d++) {
      const key = `2026-12-${String(d).padStart(2, '0')}`;
      if (fns.isMimicFestivalDay(key)) { if (!festivalDay) festivalDay = key; }
      else if (!normalDay) normalDay = key;
    }
    check('ミミック祭りの日がある(7日に1回くらい)', !!festivalDay && !!normalDay,
      `festival=${festivalDay} normal=${normalDay}`);
    if (festivalDay && normalDay) {
      check('ミミック祭りの日はコイン2倍', fns.calcMimicFestivalCoins(100, festivalDay) === 200,
        `day=${festivalDay} coins=${fns.calcMimicFestivalCoins(100, festivalDay)}`);
      check('ふつうの日はコインそのまま', fns.calcMimicFestivalCoins(100, normalDay) === 100);
      check('同じ日は同じ結果になる', fns.calcMimicFestivalCoins(100, festivalDay) === fns.calcMimicFestivalCoins(100, festivalDay));
    }
    check('日付を渡さないときは getGameDayKey を使う',
      typeof fns.isMimicFestivalDay() === 'boolean');
  }
  check('ミミックの逃げたコインが祭りで2倍になる呼び出しがある',
    /calcMimicFestivalCoins/.test(mazeSrc));
  check('ミミック祭りのコイン計算が config.ts にある', /calcMimicFestivalCoins/.test(configSrc));
}

// ---------- 9. ボックス回復は全回復 ----------
console.log('--- 9. ボックス回復は全回復 ---');
{
  const fnSrc = extractFunction(freshnessSrc, 'function tickFreshness(');
  check('tickFreshness が抜き出せる', !!fnSrc);
  if (fnSrc) {
    check('tickFreshness に Math.max(1, ...) の下限が無い(コメントを除く)', !/Math\.max\(1,/.test(stripLineComments(fnSrc)));
    const fighter = { hp: 10, maxHp: 100, mp: 5, maxMp: 30, freshnessElapsedMs: 0, lastFreshnessTick: Date.now() };
    const ctx = {
      console,
      box: [fighter],
      isFreshnessTarget: () => true,
      initFreshness: (f) => { f.freshnessElapsedMs = 0; },
      getFreshnessDecayMult: () => 1,
    };
    vm.createContext(ctx);
    const tick = runJsIn(ctx, 'js/freshness.ts', fnSrc, 'tickFreshness');
    tick(fighter);
    check('ボックスに入れるとHPが全回復する', fighter.hp === 100, `hp=${fighter.hp}`);
    check('ボックスに入れるとMPが全回復する', fighter.mp === 30, `mp=${fighter.mp}`);
    const fighter2 = { hp: 10, maxHp: 100, mp: 5, maxMp: 30, freshnessElapsedMs: 0, lastFreshnessTick: Date.now() };
    ctx.box = [];
    tick(fighter2);
    check('ボックスに入っていない仲間は回復しない', fighter2.hp === 10 && fighter2.mp === 5,
      `hp=${fighter2.hp} mp=${fighter2.mp}`);
    const fighter3 = { hp: 100, maxHp: 100, mp: 30, maxMp: 30, freshnessElapsedMs: 0, lastFreshnessTick: Date.now() };
    ctx.box = [fighter3];
    tick(fighter3);
    check('すでに満タンの仲間はそのまま', fighter3.hp === 100 && fighter3.mp === 30);
  }
}

// ---------- 10. 傷んだ魚の胃袋回復は 0 ----------
console.log('--- 10. 傷んだ魚の胃袋回復は 0 ---');
{
  const fnSrc = extractFunction(stomachSrc, 'function eatFishOfStatus(');
  check('eatFishOfStatus が抜き出せる', !!fnSrc);
  if (fnSrc) {
    const ctx = {
      console,
      stamina: 0,
      MAX_STAMINA: 3,
      FRESHNESS_STATUS: { FRESH: 'FRESH', EXPIRED: 'EXPIRED', SPOILED: 'SPOILED' },
      consumeOneFish: () => ({ name: 'マグロ', eatRestore: 40 }),
      getFreshnessEatMultByStatus: (status) => (status === 'SPOILED' ? 0 : status === 'EXPIRED' ? 0.85 : 1),
      rollFoodPoisonByStatus: () => {},
      getNutrientOfFish: () => 'protein',
      addNutrient: () => {},
      NUTRIENT_NAMES: { protein: 'たんぱく質' },
      getNutrientToastNote: () => '',
      healPartyOnEat: () => {},
      showToast: () => {},
      playFighterEatAnimation: () => {},
      updateStaminaUI: () => {},
      updateFishUI: () => {},
      updateInventoryUI: () => {},
      saveGame: () => {},
      setTimeout: (fn) => 0,
      clearTimeout: () => {},
    };
    vm.createContext(ctx);
    const eat = runJsIn(ctx, 'js/stomach.ts', 'let eatFishToastTimers = [];\n' + fnSrc, 'eatFishOfStatus');
    ctx.stamina = 0;
    eat('SPOILED');
    check('傷んだ魚を食べても胃袋は回復しない(0)', ctx.stamina === 0, `stamina=${ctx.stamina}`);
    ctx.stamina = 0;
    eat('FRESH');
    check('新鮮な魚は今まで通り回復する', ctx.stamina > 0, `stamina=${ctx.stamina}`);
    ctx.stamina = 0;
    // 食べる力が1の魚でも、期限切れは下限で1は回復する
    ctx.consumeOneFish = () => ({ name: 'アジ', eatRestore: 1 });
    eat('EXPIRED');
    check('期限切れの魚は下限で1は回復する(FRESH・EXPIREDの下限は残す)', ctx.stamina === 1, `stamina=${ctx.stamina}`);
    check('傷んだ魚のトーストに回復量が出ない', !/胃袋\+/.test(fnSrc.split('消費期限切れ:')[1] || ''));
  }
}

// ---------- 11. 未実装の呼び出しを消す ----------
console.log('--- 11. 未実装の呼び出しを消す ---');
check('main.ts に updateStage11PlayerLight の呼び出しが無い', !/updateStage11PlayerLight/.test(stripLineComments(mainSrc)));
check('main.ts に updateStage11Horror の呼び出しが無い', !/updateStage11Horror/.test(stripLineComments(mainSrc)));
check('main.ts に updateStageRandomEvents の呼び出しが無い', !/updateStageRandomEvents/.test(stripLineComments(mainSrc)));
check('maze-generate.ts に maybeSpawnStageRandomEvent の呼び出しが無い', !/maybeSpawnStageRandomEvent/.test(stripLineComments(mazeSrc)));
check('maze-generate.ts に resetStageRandomEvents の呼び出しが無い', !/resetStageRandomEvents/.test(stripLineComments(mazeSrc)));
check('ステージ11の制限時間ギミックは残っている',
  /updateStage11LightOfferings/.test(mainSrc) && /updateStage11Darkness/.test(mainSrc));
check('謎の老人は残っている', /maybeSpawnMysteryElder/.test(mazeSrc));

// ---------- npm test のチェーン ----------
console.log('--- npm test のチェーン ---');
const pkgSrc = read('package.json');
check('npm test のチェーンにこのテストが追加されている', pkgSrc.includes('test_bugfix_batch1.js'));

console.log(`\nバグ修正の弾・第3弾のテスト: ${passed}件 合格 / ${failed}件 不合格`);
if (failed > 0) process.exit(1);
