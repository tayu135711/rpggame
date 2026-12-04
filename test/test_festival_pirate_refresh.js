/**
 * test/test_festival_pirate_refresh.js — おまつりと海賊イベントの刷新 (2026/12/03 zip cp 追加、おまつりA+B・海賊A+B)
 * おまつりA: 島メニューから直接開ける、胃袋が空のときに「食べる」へ行ける導線、
 *   ごほうびの日替わり変化(大あたりの日・特別な屋台)、スタンプ目標の間隔を詰める。
 * おまつりB: 屋台ごとの豆知識クイズ(正解でおまけ、まちがえても減らない)、店主のセリフ。
 * 海賊A: 交換モーダルをひろい屋から直接開ける、「上から踏んで」の文言修正、
 *   再戦カウンターをセーブに残す、103章(市場)にクリア報酬を追加。
 * 海賊B: 海賊の種類(ふつう・レア・実り)と落とす物の変化、船長の影の逃げ・間隔の変化、
 *   討伐報酬に実り以外(ポーション・げんきのかけら)を混ぜる。
 * 実行方法: node test/test_festival_pirate_refresh.js
 * 重い処理なし。festival-stage.ts は vm で動かし、event-stage.ts は関数を抜き出して動かす。
 * 既存テストの更新: test_event_garden_boss.js の再戦カウンターと船長の影のテストは
 *   仕様変更(セーブに残す・逃げる)に合わせて更新済み。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const festivalSrc = fs.readFileSync(path.join(root, 'js', 'festival-stage.ts'), 'utf8');
const eventSrc = fs.readFileSync(path.join(root, 'js', 'event-stage.ts'), 'utf8').replace(/\r\n/g, '\n');
const htmlSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const dexSrc = fs.readFileSync(path.join(root, 'js', 'island-dex.ts'), 'utf8');
const battleCmdSrc = fs.readFileSync(path.join(root, 'js', 'battle-commands.ts'), 'utf8');
const storySrc = fs.readFileSync(path.join(root, 'js', 'story.ts'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ---------- festival-stage.ts を vm で動かす ----------
function makeFestivalEnv(fixedDay) {
  const toasts = [];
  const ctx = {
    console,
    document: { getElementById: () => null, createElement: () => ({}), body: { appendChild() {} }, addEventListener() {} },
    nutrientBuffer: [],
    NUTRIENT_NAMES: { protein: 'たんぱく質', fat: '脂質', carb: '炭水化物', vitamin: 'ビタミン', mineral: 'ミネラル' },
    consumeNutrient(n) { const i = ctx.nutrientBuffer.indexOf(n); if (i < 0) return false; ctx.nutrientBuffer.splice(i, 1); return true; },
    updateNutritionStatusUI() {},
  };
  if (fixedDay) { const RealDate = Date; ctx.Date = function () { return new RealDate(fixedDay + 'T12:00:00'); }; }
  ctx.window = ctx;
  ctx.consumables = { potion: 0, mpPotion: 0, revive: 0 };
  ctx.window.playerEquipInventory = [];
  ctx.window.coins = 0;
  ctx.window.showToast = (m) => toasts.push(m);
  ctx.window.saveGame = () => {};
  vm.createContext(ctx);
  vm.runInContext(transformSync(path.join(root, 'js', 'festival-stage.ts'), festivalSrc).code, ctx, { filename: 'festival-stage.ts' });
  return { ctx, toasts, ev: (s) => vm.runInContext(s, ctx) };
}

// 大あたりの日でも特別な屋台でもない日を探す(ごほうびの基本額で検証するため)
function findPlainDay() {
  const probe = makeFestivalEnv();
  for (let d = 1; d <= 28; d++) {
    const k = `2026-12-${String(d).padStart(2, '0')}`;
    const stall = probe.ev(`getFestivalTodayStalls("${k}").filter(s => s.need !== "balanced")[0]`);
    if (!probe.ev(`isFestivalLuckyDay("${k}")`) && probe.ev(`getFestivalSpecialStallId("${k}")`) !== stall.id) return { day: k, stall };
  }
  return null;
}
function findLuckyDay() {
  const probe = makeFestivalEnv();
  for (let d = 1; d <= 28; d++) {
    const k = `2026-12-${String(d).padStart(2, '0')}`;
    if (probe.ev(`isFestivalLuckyDay("${k}")`)) return k;
  }
  return null;
}

// 抜き出したTS関数をJSへ変換し、与えた vm コンテキストの中で実行して返す
// (型注釈を落とし、window 等は ctx のものを見る。ret は返す値の式)
function runJsIn(ctx, code, ret) {
  const js = transformSync(path.join(root, 'js', 'event-stage.ts'), code).code;
  return vm.runInContext('(function(){\n' + js + '\n;return (' + ret + ');\n})()', ctx);
}

console.log('--- おまつりA: 導線と報酬の手直し ---');
check('島メニューに「おまつり」ボタンがある', htmlSrc.includes('id="btn-open-festival"') && htmlSrc.includes('おまつり'));
check('島メニューのボタンがおまつりモーダルを開く', /getElementById\('btn-open-festival'\)\?\.addEventListener\('click', openFestivalModal\)/.test(festivalSrc));
check('島メニューの解放条件に「おまつり」が入っている', /buttonId: 'btn-open-festival'/.test(dexSrc));
check('胃袋が空のときに「食べる」への導線がある', /festival-eat-guide/.test(festivalSrc) && /openFestivalEatGuide/.test(festivalSrc));
check('食べる導線はもちものを開く', /function openFestivalEatGuide[\s\S]*?openInventoryModal/.test(festivalSrc));
check('もちものを他からも開けるよう window 公開している', /window\.openInventoryModal = openInventoryModal/.test(dexSrc));
{
  const probe = makeFestivalEnv();
  let luckyCount = 0;
  for (let d = 1; d <= 28; d++) if (probe.ev(`isFestivalLuckyDay("2026-12-${String(d).padStart(2, '0')}")`)) luckyCount++;
  check('大あたりの日がたまに来る(28日で1〜7日)', luckyCount >= 1 && luckyCount <= 7, `lucky=${luckyCount}`);
  check('大あたりの日は同じ日なら同じ結果', probe.ev('isFestivalLuckyDay("2026-12-05")') === probe.ev('isFestivalLuckyDay("2026-12-05")'));
  const special = probe.ev('getFestivalSpecialStallId("2026-12-05")');
  check('特別な屋台はきょう営業する3けんの中から1けん', !!special && probe.ev(`getFestivalTodayStalls("2026-12-05").some(s => s.id === "${special}")`));
  check('特別な屋台は同じ日なら同じ屋台', probe.ev('getFestivalSpecialStallId("2026-12-05")') === probe.ev('getFestivalSpecialStallId("2026-12-05")'));
}
{
  // 大あたりの日のごほうび2倍(コインの屋台がある大あたりの日で検証)
  const probe = makeFestivalEnv();
  let luckyDay = null;
  let luckyStall = null;
  for (let d = 1; d <= 28 && !luckyDay; d++) {
    const k = `2026-12-${String(d).padStart(2, '0')}`;
    if (!probe.ev(`isFestivalLuckyDay("${k}")`)) continue;
    const stall = probe.ev(`getFestivalTodayStalls("${k}").find(s => s.reward.kind === "coins")`);
    if (stall) { luckyDay = k; luckyStall = stall; }
  }
  check('コインの屋台がある大あたりの日が見つかる', !!luckyDay);
  if (luckyDay && luckyStall) {
    const { ctx, ev } = makeFestivalEnv(luckyDay);
    ev('restoreFestivalSaveState({})');
    ctx.nutrientBuffer.push(...luckyStall.need.slice());
    const before = ctx.coins;
    ev(`serveFestivalStall("${luckyStall.id}")`);
    check('大あたりの日はコインのごほうびが2倍になる', ctx.coins - before === luckyStall.reward.amount * 2, `gained=${ctx.coins - before} expected=${luckyStall.reward.amount * 2}`);
  }
}
{
  // スタンプ目標の間隔: 3こで報酬がもらえる
  const { ctx, ev } = makeFestivalEnv();
  ev('restoreFestivalSaveState({ totalServed: 2 })');
  const stall = ev('getFestivalTodayStalls().filter(s => s.need !== "balanced")[0]');
  ctx.nutrientBuffer.push(...stall.need);
  ev(`serveFestivalStall("${stall.id}")`);
  check('スタンプ3こで小さな報酬がもらえる(目標の間隔が詰まっている)', ev('getFestivalSaveState().claimedStamps').includes(3) && ev('getFestivalSaveState().totalServed') === 3);
  check('スタンプ目標に 3・7・20・25 が増えている', /goal: 3,/.test(festivalSrc) && /goal: 7,/.test(festivalSrc) && /goal: 20,/.test(festivalSrc) && /goal: 25,/.test(festivalSrc));
  check('最上位の「まつりのはっぴ」(30こ)は残っている', /goal: 30,[\s\S]*?まつりのはっぴ/.test(festivalSrc));
}

console.log('--- おまつりB: 屋台のクイズと店主のセリフ ---');
check('屋台の「わたす」はクイズ経由になる', /onclick="tryServeFestivalStall/.test(festivalSrc));
check('屋台クイズは既存の豆知識クイズと回廊のモーダルを流用する', /getRandomQuizQuestion/.test(festivalSrc) && /shrine-quiz-modal/.test(festivalSrc));
check('店主のひとことが屋台カードに出る', /festival-stall-say/.test(festivalSrc) && /say: '/.test(festivalSrc));
check('成功時に店主のひとことが出る', /thanks: '/.test(festivalSrc) && /「\$\{stall\.thanks\}」/.test(festivalSrc));
check('特別な屋台の目印がある', /きょうの特別な屋台/.test(festivalSrc));
{
  // クイズ正解のおまけ: クイズなしの serveFestivalStall(stallId, true) で直接検証
  const plain = findPlainDay();
  check('検証用のふつうの日が見つかる', !!plain);
  if (plain) {
    const { ctx, ev } = makeFestivalEnv(plain.day);
    ev('restoreFestivalSaveState({})');
    const stall = ev('getFestivalTodayStalls().filter(s => s.need !== "balanced")[0]');
    ctx.nutrientBuffer.push(...stall.need);
    const before = stall.reward.kind === 'coins' ? ctx.coins : ctx.consumables[stall.reward.key];
    ev(`serveFestivalStall("${stall.id}", true)`);
    const after = stall.reward.kind === 'coins' ? ctx.coins : ctx.consumables[stall.reward.key];
    const expected = stall.reward.kind === 'coins'
      ? stall.reward.amount + Math.round(stall.reward.amount / 2)
      : stall.reward.amount + 1;
    check('クイズ正解でごほうびにおまけがつく', after - before === expected, `gained=${after - before} expected=${expected}`);
  }
  {
    // まちがえてもごほうびは減らない(クイズなし = おまけなしの基本額)
    const { ctx, ev } = makeFestivalEnv(plain.day);
    ev('restoreFestivalSaveState({})');
    const stall = ev('getFestivalTodayStalls().filter(s => s.need !== "balanced")[0]');
    ctx.nutrientBuffer.push(...stall.need);
    const before = stall.reward.kind === 'coins' ? ctx.coins : ctx.consumables[stall.reward.key];
    ev(`serveFestivalStall("${stall.id}", false)`);
    const after = stall.reward.kind === 'coins' ? ctx.coins : ctx.consumables[stall.reward.key];
    check('クイズなしでも基本のごほうびはもらえる', after - before === stall.reward.amount, `gained=${after - before} base=${stall.reward.amount}`);
  }
}

// ---------- 屋台クイズの画面フロー(簡易DOMで動かす) ----------
function makeQuizDomEnv(fixedDay) {
  const toasts = [];
  const registry = {};
  function fakeEl(id) {
    const el = {
      id, innerHTML: '', textContent: '', style: {},
      classList: { add() {}, remove() {} },
      addEventListener() {},
      querySelectorAll(sel) {
        if (sel !== 'button[data-idx]') return [];
        // 同じ innerHTML なら同じボタンオブジェクトを返す(付けたリスナーが残るようにする)
        if (el._optionButtons && el._optionButtonsHtml === el.innerHTML) return el._optionButtons;
        const out = [];
        const re = /data-idx="(\d+)"/g;
        let m;
        while ((m = re.exec(el.innerHTML || '')) !== null) {
          const btn = { dataset: { idx: m[1] }, _fn: null, addEventListener(_t, fn) { this._fn = fn; }, click() { if (this._fn) this._fn(); } };
          out.push(btn);
        }
        el._optionButtons = out;
        el._optionButtonsHtml = el.innerHTML;
        return out;
      },
    };
    return el;
  }
  ['festival-modal', 'festival-box', 'shrine-quiz-modal', 'shrine-quiz-title', 'shrine-quiz-question',
   'shrine-quiz-options', 'shrine-quiz-result', 'btn-shrine-quiz-next', 'shrine-quiz-gate-no'].forEach(id => { registry[id] = fakeEl(id); });
  const ctx = {
    console,
    document: {
      getElementById: (id) => registry[id] || null,
      createElement: () => fakeEl(''),
      body: { appendChild() {}, classList: { add() {}, remove() {} } },
      addEventListener() {},
    },
    nutrientBuffer: [],
    NUTRIENT_NAMES: { protein: 'たんぱく質', fat: '脂質', carb: '炭水化物', vitamin: 'ビタミン', mineral: 'ミネラル' },
    consumeNutrient(n) { const i = ctx.nutrientBuffer.indexOf(n); if (i < 0) return false; ctx.nutrientBuffer.splice(i, 1); return true; },
    updateNutritionStatusUI() {},
    getRandomQuizQuestion: () => ({ question: 'テストの説明文。', correctAnswer: '答え', correctTitle: 'タイトル', correctContent: '本文', options: ['答え', 'はずれ1', 'はずれ2', 'はずれ3'] }),
  };
  if (fixedDay) { const RealDate = Date; ctx.Date = function () { return new RealDate(fixedDay + 'T12:00:00'); }; }
  ctx.window = ctx;
  ctx.consumables = { potion: 0, mpPotion: 0, revive: 0 };
  ctx.window.playerEquipInventory = [];
  ctx.window.coins = 0;
  ctx.window.showToast = (m) => toasts.push(m);
  ctx.window.saveGame = () => {};
  vm.createContext(ctx);
  vm.runInContext(transformSync(path.join(root, 'js', 'festival-stage.ts'), festivalSrc).code, ctx, { filename: 'festival-stage.ts' });
  return { ctx, toasts, registry, ev: (s) => vm.runInContext(s, ctx) };
}
{
  const plain = findPlainDay();
  const { ctx, registry, ev } = makeQuizDomEnv(plain.day);
  ev('restoreFestivalSaveState({})');
  const stall = ev('getFestivalTodayStalls().filter(s => s.need !== "balanced")[0]');
  ctx.nutrientBuffer.push(...stall.need);
  ev(`tryServeFestivalStall("${stall.id}")`);
  check('「わたす」で屋台クイズが開く', registry['shrine-quiz-modal'].style.display === 'flex');
  check('クイズに問いかけ行が出る', registry['shrine-quiz-question'].innerHTML.includes('何についての話でしょう'));
  const buttons = registry['shrine-quiz-options'].querySelectorAll('button[data-idx]');
  check('クイズの選択肢が4つ出る', buttons.length === 4);
  buttons[0].click(); // 正解(0番目)
  check('正解すると「せいかい！」が出る', registry['shrine-quiz-result'].innerHTML.includes('せいかい！'));
  check('正解すると次へボタンが出る', registry['btn-shrine-quiz-next'].style.display === 'inline-block');
  const before = stall.reward.kind === 'coins' ? ctx.coins : ctx.consumables[stall.reward.key];
  registry['btn-shrine-quiz-next'].onclick();
  const after = stall.reward.kind === 'coins' ? ctx.coins : ctx.consumables[stall.reward.key];
  const expected = stall.reward.kind === 'coins'
    ? stall.reward.amount + Math.round(stall.reward.amount / 2)
    : stall.reward.amount + 1;
  check('クイズに答えて「ごほうびを受け取る」で、おまけつきのごほうびがもらえる', after - before === expected, `gained=${after - before} expected=${expected}`);
  check('クイズのあとおまつりモーダルに戻る', registry['festival-modal'].style.display === 'flex');
  check('渡した屋台はその日1回まで(済みになる)', ev('getFestivalSaveState().servedToday').includes(stall.id));
}

// ---------- event-stage.ts の関数を抜き出して動かす ----------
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

console.log('--- 海賊A: 矛盾と死んだ機能の整理 ---');
check('ひろい屋から実りの交換モーダルが直接開ける', /function talkToForageNpcInGarden[\s\S]*?openHarvestTradeModal/.test(eventSrc));
check('ひろい屋の「おまつりに統合された」という文言が無い', !eventSrc.includes('おまつり屋台通りに統合された'));
check('「上から踏んで」の文言が無い', !eventSrc.includes('上から踏んで'));
check('踏む判定(isJumpStomp)が残っていない', !eventSrc.includes('isJumpStomp'));
check('再戦カウンターがセーブ項目に入っている', /killsSinceBoss: Math\.max\(0, Math\.floor\(eventGardenProgress\.killsSinceBoss/.test(eventSrc)
  && /killsSinceBoss: Math\.max\(0, Math\.floor\(Number\(raw\.killsSinceBoss\)/.test(eventSrc));
{
  // セーブ・復元の実行テスト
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
  // 市場クリア報酬の実行テスト
  const grantSrc = extractFunction(eventSrc, 'function grantEventChapterRewards(');
  const marketSrc = extractFunction(eventSrc, 'function grantEventMarketClearRewards(');
  const scaleSrc = extractFunction(eventSrc, 'function scaleCoinForEvent(');
  // 2026/12/03 追加(バグ修正の弾・I5): 章クリア報酬も addEventGardenGrowth を呼ぶので、一緒に抜き出す
  const growthSrc = extractFunction(eventSrc, 'function addEventGardenGrowth(');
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
      + (growthSrc || '') + '\n'
      + scaleSrc + '\n' + grantSrc + '\n' + marketSrc;
    const grant = runJsIn(ctx, code, 'grantEventMarketClearRewards');
    const first = grant();
    check('市場初回クリアで報酬メッセージが出る', first.firstClear === true && first.messages.some(m => m.includes('市場クリア')));
    check('市場初回クリアで実りが増える', compost.berries >= 9 && compost.nuts >= 7, `berries=${compost.berries} nuts=${compost.nuts}`);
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
  // 海賊の種類と討伐の実行テスト
  const spawnSrc = extractFunction(eventSrc, 'function spawnEventGardenFoe(');
  const pointSrc = extractFunction(eventSrc, 'function getEventGardenSpawnPoint(');
  const defeatSrc = extractFunction(eventSrc, 'function defeatEventGardenFoe(');
  const scaleSrc = extractFunction(eventSrc, 'function scaleCoinForEvent(');
  // 2026/12/03 追加(バグ修正の弾・大2): マイルストーンの表を関数内から外へ出したので、抜き出しも必要。
  const milestonesMatch = eventSrc.match(/const PIRATE_MILESTONES[^=]*= \[[\s\S]*?\n\];/);
  check('海賊の出現・撃破関数が抜き出せる', !!spawnSrc && !!pointSrc && !!defeatSrc && !!scaleSrc);
  if (spawnSrc && pointSrc && defeatSrc && scaleSrc) {
    const compost = { berries: 0, nuts: 0, growth: 0 };
    const toasts = [];
    const ctx = {
      console,
      // 2026/12/03 変更(バグ修正の弾・大2): 薬は consumables に入る(playerInventory は未定義)。
      consumables: { potion: 0, mpPotion: 0, revive: 0 },
      window: {
        getCompostSaveState: () => compost,
        restoreCompostSaveState: (s) => { compost.berries = s.berries; compost.nuts = s.nuts; compost.growth = s.growth; },
        coins: 0, updateCurrencyUI() {}, saveGame() {}, showToast: (m) => toasts.push(m),
        SFX: { hitBig() {} },
      },
    };
    vm.createContext(ctx);
    const formations = eventSrc.match(/const EVENT_GARDEN_FORMATIONS = \[[\s\S]*?\];/);
    const todaySrc = extractFunction(eventSrc, 'function getEventGardenToday(');
    const targetSrc = extractFunction(eventSrc, 'function getEventGardenDailyGoalTarget(');
    const dailySrc = extractFunction(eventSrc, 'function updateEventGardenDailyGoal(');
    // 2026/12/03 追加(バグ修正の弾・I5): 撃破まわりは addEventGardenGrowth も呼ぶので、一緒に抜き出す
    const growthSrc = extractFunction(eventSrc, 'function addEventGardenGrowth(');
    const code = 'let eventGardenProgress = { piratesDefeated: 14, claimedMilestones: [] };\n'
      + 'let eventGardenBoss = null;\nlet eventGardenFleeIntroShown = false;\nfunction updateEventGardenQuestHud(){}\nfunction spawnGardenBurst(){}\n'
      + (formations ? formations[0] + '\n' : '')
      + (milestonesMatch ? milestonesMatch[0] + '\n' : '')
      + (growthSrc || '') + '\n'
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
    // 15体目の討伐報酬(ポーションつき)を実行で確認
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
  }
}

// ---------- 新しいCSSに #hex の直書きが無い ----------
{
  const start = cssSrc.indexOf('/* 2026/12/03 追加(cp)');
  const block = start >= 0 ? cssSrc.slice(start, cssSrc.indexOf('.festival-eat-link', start) + 400) : '';
  check('新しいCSS(おまつり追加分)に #hex の直書きが無い', block.length > 0 && !/#[0-9a-fA-F]{3,8}\b/.test(block), block.length === 0 ? '追加ブロックが見つからない' : undefined);
}

console.log(`\nおまつり・海賊の刷新テスト: ${failed === 0 ? 'all passed' : failed + '件 不合格'}`);
process.exit(failed ? 1 : 0);
