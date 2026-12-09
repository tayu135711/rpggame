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
check('タケオの用件はさかなをあげるだけで交換モーダルは無い (2026/12/09)', /function talkToTakeoErrand[\s\S]*?giveFishToTakeo/.test(eventSrc) && !eventSrc.includes('openHarvestTradeModal') && !eventSrc.includes('function showEventHelpDialogue'));
check('タケオの「おまつりに統合された」という文言が無い', !eventSrc.includes('おまつり屋台通りに統合された'));
check('「上から踏んで」の文言が無い', !eventSrc.includes('上から踏んで'));
check('踏む判定(isJumpStomp)が残っていない', !eventSrc.includes('isJumpStomp'));
check('再戦カウンターはセーブ項目から外れている (オアシス削除)', !eventSrc.includes('killsSinceBoss: Math.max'));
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
    check('オアシス項目は復元で捨てられる', saved.killsSinceBoss === undefined && saved.piratesDefeated === undefined);
    check('市場クリア回数がセーブ・復元される', saved.marketClears === 2 && saved.claimedMarketMilestones.includes(3));
    fns.restoreEventGardenSaveState({});
    check('旧セーブ(未設定)でも復元できる', fns.getEventGardenSaveState().marketClears === 0);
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

console.log('--- 海賊B: オアシス削除後の移設 (2026/12/07) ---');
check('オアシスの海賊・船長の影の仕組みは削除されている',
  !eventSrc.includes('function spawnEventGardenFoe')
  && !eventSrc.includes('function defeatEventGardenFoe')
  && !eventSrc.includes('船長の影は 影にまぎれて 逃げた'));
check('海賊の討伐マイルストーン表は削除されている', !eventSrc.includes('PIRATE_MILESTONES'));
check('海賊の報酬はイベント章の報酬に残っている', eventSrc.includes('grantEventChapterRewards'));

console.log(`\n海賊イベントの刷新テスト: ${failed === 0 ? 'all passed' : failed + '件 不合格'}`);
process.exit(failed ? 1 : 0);
