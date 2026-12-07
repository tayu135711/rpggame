/**
 * test/test_pirate_refresh.js — 海賊イベントの刷新と、おまつり・畑の入口が無いこと (2026/12/06 作り直し)
 * 旧 test_festival_pirate_refresh.js の後継。おまつり側の検証を
 * 「入口が無い」確認へ置き換え、海賊A・Bの検証はそのまま残した。
 * 実行方法: node test/test_pirate_refresh.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const eventSrc = fs.readFileSync(path.join(root, 'js', 'event-stage.ts'), 'utf8').replace(/\r\n/g, '\n');
const htmlSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const dexSrc = fs.readFileSync(path.join(root, 'js', 'island-dex.ts'), 'utf8');
const battleCmdSrc = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8');
const storySrc = fs.readFileSync(path.join(root, 'js', 'story.ts'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

function runJsIn(ctx, code, ret) {
  const js = transformSync(path.join(root, 'js', 'event-stage.ts'), code).code;
  return vm.runInContext('(function(){\n' + js + '\n;return (' + ret + ');\n})()', ctx);
}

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

console.log('--- おまつり・畑の入口が無い ---');
check('島メニューに「おまつり」ボタンが無い', !htmlSrc.includes('id="btn-open-festival"'));
check('島メニューに「畑」ボタンが無い', !htmlSrc.includes('id="btn-open-field"'));
check('おまつり・畑のモーダルが無い', !htmlSrc.includes('id="field-modal"') && !htmlSrc.includes('festival-modal'));
check('島メニューの解放条件におまつり・畑が入っていない',
  !/buttonId: 'btn-open-festival'/.test(dexSrc) && !/buttonId: 'btn-open-field'/.test(dexSrc));
check('もちものを他からも開けるよう window 公開している', /window\.openInventoryModal = openInventoryModal/.test(dexSrc));
check('ボックスに「屋台におすそわけ」ボタンが無い', !dexSrc.includes('data-share-member'));
check('イベント側におまつりへの導線が無い', !eventSrc.includes('openFestivalModal') && !eventSrc.includes('おまつり屋台通りへ'));

console.log('--- 海賊A: 矛盾と死んだ機能の整理 ---');
check('ひろい屋から実りの交換モーダルが直接開ける', /function talkToForageNpcInGarden[\s\S]*?openHarvestTradeModal/.test(eventSrc));
check('ひろい屋の「おまつりに統合された」という文言が無い', !eventSrc.includes('おまつり屋台通りに統合された'));
check('「上から踏んで」の文言が無い', !eventSrc.includes('上から踏んで'));
check('踏む判定(isJumpStomp)が残っていない', !eventSrc.includes('isJumpStomp'));
check('再戦カウンターがセーブ項目に入っている', /killsSinceBoss: Math\.max\(0, Math\.floor\(eventGardenProgress\.killsSinceBoss/.test(eventSrc)
  && /killsSinceBoss: Math\.max\(0, Math\.floor\(Number\(raw\.killsSinceBoss\)/.test(eventSrc));
{
  const restoreSrc = extractFunction(eventSrc, 'function restoreEventGardenSaveState(');
  const getSrc = extractFunction(eventSrc, 'function getEventGardenSaveState(');
  check('セーブ・復元関数が抜き出せる', !!restoreSrc && !!getSrc);
  if (restoreSrc && getSrc) {
    const ctx = { console, window: {} };
    vm.createContext(ctx);
    const code = 'let eventGardenProgress = {};\nfunction updateEventGardenQuestHud(){}\n'
      + restoreSrc + '\n' + getSrc;
    const fns = runJsIn(ctx, code, '{ restoreEventGardenSaveState, getEventGardenSaveState }');
    fns.restoreEventGardenSaveState({ killsSinceBoss: 5, marketClears: 2, claimedMarketMilestones: [3], piratesDefeated: 9 });
    const saved = fns.getEventGardenSaveState();
    check('再戦カウンターがセーブ・復元される', saved.killsSinceBoss === 5, `killsSinceBoss=${saved.killsSinceBoss}`);
    check('市場クリア回数がセーブ・復元される', saved.marketClears === 2 && saved.claimedMarketMilestones.includes(3));
    fns.restoreEventGardenSaveState({});
    check('旧セーブ(未設定)でも復元できる', fns.getEventGardenSaveState().killsSinceBoss === 0 && fns.getEventGardenSaveState().marketClears === 0);
  }
}
check('103章にクリア報酬の表がある', /market: \{[\s\S]*?label: '市場'/.test(eventSrc));
check('103章の報酬付与とフィナーレがある', /function grantEventMarketClearRewards/.test(eventSrc) && /function runEventMarketFinale/.test(eventSrc));
check('103章のボス撃破でフィナーレが呼ばれる', /currentStageNo === 103 && currentMapMode === 'bossArena' && typeof window\.runEventMarketFinale === 'function'/.test(battleCmdSrc));
check('103章の勝利会話がある', storySrc.includes('stage103FinalVictory'));
{
  const grantSrc = extractFunction(eventSrc, 'function grantEventChapterRewards(');
  const marketSrc = extractFunction(eventSrc, 'function grantEventMarketClearRewards(');
  const scaleSrc = extractFunction(eventSrc, 'function scaleCoinForEvent(');
  check('市場報酬の関数が抜き出せる', !!grantSrc && !!marketSrc && !!scaleSrc);
  if (grantSrc && marketSrc && scaleSrc) {
    const compost = { berries: 0, nuts: 0, growth: 0 };
    const ctx = {
      console,
      window: {
        getCompostSaveState: () => compost,
        restoreCompostSaveState: (s) => { compost.berries = s.berries; compost.nuts = s.nuts; compost.growth = s.growth; },
        coins: 0, updateCurrencyUI() {}, saveGame() {}, showToast() {},
      },
    };
    vm.createContext(ctx);
    const code = 'let eventGardenProgress = { marketClears: 0, claimedMarketMilestones: [] };\nfunction updateEventGardenQuestHud(){}\n'
      + scaleSrc + '\n' + grantSrc + '\n' + marketSrc;
    const grant = runJsIn(ctx, code, 'grantEventMarketClearRewards');
    const first = grant();
    check('市場初回クリアで報酬メッセージが出る', first.firstClear === true && first.messages.some(m => m.includes('市場クリア')));
    check('市場初回クリアで実りが増える', compost.berries >= 9 && compost.nuts >= 7, `berries=${compost.berries} nuts=${compost.nuts}`);
    check('市場報酬にまつりの実りが含まれない', !first.messages.some(m => m.includes('まつりの実り')));
    const second = grant();
    check('市場2回目は初回でなくなる', second.firstClear === false);
  }
}

console.log('--- 海賊B: 海賊の変化と船長の影 ---');
check('海賊に種類(ふつう・レア・実り)がある', /f\.kind = kindRoll === 7 \? 1 : kindRoll === 3 \? 2 : 0/.test(eventSrc));
check('種類で体の色と目印が変わる', /f\.baseColor = f\.kind === 1/.test(eventSrc) && /f\.marker\.visible = f\.kind !== 0/.test(eventSrc));
check('レアな海賊は落とす物が多い', /isRare \? 150/.test(eventSrc));
check('船長の影は当たるたびに逃げる', /船長の影は 影にまぎれて 逃げた/.test(eventSrc));
check('船長の影の間隔が変わる(1.05秒→1.35秒)', /eventGardenBossCooldown = eventGardenBossHp === 2 \? 1\.05 : 1\.35/.test(eventSrc));
check('船長の影は残り1回になると逃げ回る', /eventGardenBossHp <= 1 && distance < 5/.test(eventSrc));
check('討伐報酬に実り以外(ポーション・げんきのかけら)が混ざる', /items: \[\{ key: 'potion'/.test(eventSrc) && /items: \[\{ key: 'revive'/.test(eventSrc));
check('船長勝利報酬にも実り以外が混ざる', /count: 10, coins: 2500[\s\S]*?items: \[\{ key: 'revive'/.test(eventSrc));
{
  const spawnSrc = extractFunction(eventSrc, 'function spawnEventGardenFoe(');
  const pointSrc = extractFunction(eventSrc, 'function getEventGardenSpawnPoint(');
  const defeatSrc = extractFunction(eventSrc, 'function defeatEventGardenFoe(');
  const scaleSrc = extractFunction(eventSrc, 'function scaleCoinForEvent(');
  const milestonesMatch = eventSrc.match(/const PIRATE_MILESTONES[^=]*= \[[\s\S]*?\n\];/);
  check('海賊の出現・撃破関数が抜き出せる', !!spawnSrc && !!pointSrc && !!defeatSrc && !!scaleSrc);
  if (spawnSrc && pointSrc && defeatSrc && scaleSrc) {
    const compost = { berries: 0, nuts: 0, growth: 0 };
    const toasts = [];
    const ctx = {
      console,
      consumables: { potion: 0, mpPotion: 0, revive: 0 },
      window: {
        getCompostSaveState: () => compost,
        restoreCompostSaveState: (s) => { compost.berries = s.berries; compost.nuts = s.nuts; compost.growth = s.growth; },
        coins: 0, updateCurrencyUI() {}, saveGame() {}, showToast: (m) => toasts.push(m),
        grantFieldHarvest() {},
        SFX: { hitBig() {} },
      },
    };
    vm.createContext(ctx);
    const formations = eventSrc.match(/const EVENT_GARDEN_FORMATIONS = \[[\s\S]*?\];/);
    const todaySrc = extractFunction(eventSrc, 'function getEventGardenToday(');
    const targetSrc = extractFunction(eventSrc, 'function getEventGardenDailyGoalTarget(');
    const dailySrc = extractFunction(eventSrc, 'function updateEventGardenDailyGoal(');
    const code = 'let eventGardenProgress = { piratesDefeated: 14, claimedMilestones: [] };\n'
      + 'let eventGardenBoss = null;\nlet eventGardenFleeIntroShown = false;\nfunction updateEventGardenQuestHud(){}\nfunction spawnGardenBurst(){}\n'
      + (formations ? formations[0] + '\n' : '')
      + (milestonesMatch ? milestonesMatch[0] + '\n' : '')
      + scaleSrc + '\n' + pointSrc + '\n' + todaySrc + '\n' + targetSrc + '\n' + dailySrc + '\n' + spawnSrc + '\n' + defeatSrc;
    const fns = runJsIn(ctx, code, '{ spawnEventGardenFoe, defeatEventGardenFoe }');
    const kinds = new Set();
    for (let n = 0; n < 10; n++) {
      const foe = {
        g: { visible: true, position: { set() {} }, rotation: { y: 0 }, userData: {} }, x: 0, z: 0, t: 0, seed: 0, spawnCount: n,
        m: 0, tm: 1, dashX: 0, dashZ: 0, dashTravelled: 0, dashPattern: 0, dashSide: 1,
        archetype: 0, attackRange: 10, windupDuration: 0.5, recoveryDuration: 1, chaseSpeed: 3,
        coordinationCooldown: 0, flankX: 0, flankZ: 0, arms: [], alive: true,
        kind: 0, baseColor: 0x6b3fa0, marker: { visible: false, material: { color: { setHex() {} } } },
      };
      fns.spawnEventGardenFoe(foe);
      kinds.add(foe.kind);
    }
    check('再出現のたびに種類が変わり、レアと実りも出る', kinds.has(0) && kinds.has(1) && kinds.has(2), `kinds=${[...kinds].join(',')}`);
    const foe = {
      g: { visible: true, position: { set() {} }, rotation: { y: 0 }, userData: {} }, x: 0, z: 0, t: 0, seed: 0, spawnCount: 0,
      m: 0, tm: 1, dashX: 0, dashZ: 0, dashTravelled: 0, dashPattern: 0, dashSide: 1,
      archetype: 0, attackRange: 10, windupDuration: 0.5, recoveryDuration: 1, chaseSpeed: 3,
      coordinationCooldown: 0, flankX: 0, flankZ: 0, arms: [], alive: true,
      kind: 0, baseColor: 0x6b3fa0, marker: null,
    };
    const beforeBerries = compost.berries;
    fns.defeatEventGardenFoe(foe);
    check('討伐で実りとコインが増える', compost.berries > beforeBerries && ctx.window.coins > 0);
    check('15体達成でHPポーションももらえる', ctx.consumables.potion === 2, `potion=${ctx.consumables.potion}`);
    check('撃破トーストに実際の数が表示される', toasts.some(t => t.includes('海賊ゾンビを撃退')));
    check('海賊の報酬で丘の成長は増えない', compost.growth === 0);
  }
}

console.log(`\n海賊イベントの刷新テスト: ${failed === 0 ? 'all passed' : failed + '件 不合格'}`);
process.exit(failed ? 1 : 0);
