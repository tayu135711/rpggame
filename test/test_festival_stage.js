// おまつり屋台通り(js/festival-stage.ts)のテスト: 日替わりの屋台・栄養の消費・1日1回・スタンプ報酬・保存/復元
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { transformSync } = require('rolldown/experimental');

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name); }
}

const file = path.join(__dirname, '..', 'js', 'festival-stage.ts');
const code = transformSync(file, fs.readFileSync(file, 'utf8')).code;

function makeEnv(fixedDay) {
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
  ctx.window.playerInventory = { potion: 0, mpPotion: 0, revive: 0 };
  ctx.window.playerEquipInventory = [];
  ctx.window.coins = 0;
  ctx.window.showToast = (m) => toasts.push(m);
  ctx.window.saveGame = () => {};
  vm.createContext(ctx);
  vm.runInContext(code, ctx, { filename: 'festival-stage.ts' });
  return { ctx, toasts, ev: (s) => vm.runInContext(s, ctx) };
}

console.log('--- おまつり屋台通り ---');
{
  const { ctx, ev } = makeEnv();
  const a = ev('getFestivalTodayStalls("2026-11-18").map(s => s.id)');
  const b = ev('getFestivalTodayStalls("2026-11-18").map(s => s.id)');
  check('毎日3けんの屋台が営業し、同じ日は同じ並びになる', a.length === 3 && new Set(a).size === 3 && JSON.stringify(a) === JSON.stringify(b));
  const days = new Set();
  for (let d = 1; d <= 20; d++) days.add(ev(`getFestivalTodayStalls("2026-12-${String(d).padStart(2, '0')}").map(s => s.id).join()`));
  check('日がかわると屋台の組み合わせがかわる', days.size > 1);
}
{
  const { ctx, toasts, ev } = makeEnv();
  ev('restoreFestivalSaveState({})');
  const today = ev('getFestivalTodayStalls().filter(s => s.need !== "balanced")[0]');
  const id = today.id; const need = today.need.slice();
  check('栄養がたりないときは わたせず、栄養も減らない', ev(`serveFestivalStall("${id}")`) === false && ctx.nutrientBuffer.length === 0);
  ctx.nutrientBuffer.push(...need, 'mineral');
  const before = ctx.nutrientBuffer.length;
  check('お題の栄養がそろえば わたせる', ev(`serveFestivalStall("${id}")`) === true);
  check('わたした栄養だけが消費され、ほかの栄養は残る', ctx.nutrientBuffer.length === before - 2);
  check('ごほうびがもらえる(コイン/アイテム)', ctx.coins > 0 || ctx.window.playerInventory.potion > 0 || ctx.window.playerInventory.mpPotion > 0 || ctx.window.playerInventory.revive > 0);
  ctx.nutrientBuffer.push(...need);
  check('同じ屋台は1日1回まで', ev(`serveFestivalStall("${id}")`) === false);
  check('きょうの休みの屋台には わたせない', (() => {
    const off = ev('["yakitori","kakigori","oden","fruit","balance"].find(i => !getFestivalTodayStalls().some(s => s.id === i))');
    ctx.nutrientBuffer.push('protein', 'fat', 'carb', 'vitamin', 'mineral');
    return ev(`serveFestivalStall("${off}")`) === false;
  })());
  const saved = JSON.parse(JSON.stringify(ev('getFestivalSaveState()')));
  check('保存状態に 今日の屋台とスタンプ数が入る', saved.totalServed === 1 && saved.servedToday.includes(id));
  const e2 = makeEnv();
  e2.ev(`restoreFestivalSaveState(${JSON.stringify(saved)})`);
  check('復元すると同じ日のうちは1日1回の記録が残る', e2.ev('getFestivalSaveState()').servedToday.includes(id) && e2.ev('getFestivalSaveState().totalServed') === 1);
  e2.ev(`restoreFestivalSaveState(${JSON.stringify({ ...saved, day: '2000-01-01' })})`);
  check('日がかわると その日の記録だけリセットされ、スタンプは残る', e2.ev('getFestivalSaveState().servedToday.length') === 0 && e2.ev('getFestivalSaveState().totalServed') === 1);
  check('旧セーブ(未設定)でも復元できる', (() => { e2.ev('restoreFestivalSaveState(undefined)'); return e2.ev('getFestivalSaveState().totalServed') === 0; })());
}
{
  const { ctx, ev } = makeEnv();
  ev('restoreFestivalSaveState({ totalServed: 4 })');
  const stall = ev('getFestivalTodayStalls().filter(s => s.need !== "balanced")[0]');
  ctx.nutrientBuffer.push(...stall.need);
  ev(`serveFestivalStall("${stall.id}")`);
  check('スタンプ5こで特別ごほうび(HPポーション×3)がもらえ、一度だけ', ctx.window.playerInventory.potion >= 3 && ev('getFestivalSaveState().claimedStamps').includes(5));
}
{
  // バランス屋台が営業している日を探して、その日に固定して検証する
  const probe = makeEnv();
  let day = null;
  for (let d = 1; d <= 28 && !day; d++) {
    const k = `2027-01-${String(d).padStart(2, '0')}`;
    if (probe.ev(`getFestivalTodayStalls("${k}").some(s => s.id === "balance")`)) day = k;
  }
  check('バランス屋台が営業する日が見つかる', !!day);
  const { ctx, ev } = makeEnv(day);
  ev('restoreFestivalSaveState({})');
  ctx.nutrientBuffer.push('protein', 'protein', 'fat');
  check('バランス屋台: 同じ栄養がダブると わたせない', ev('serveFestivalStall("balance")') === false);
  ctx.nutrientBuffer.length = 0; ctx.nutrientBuffer.push('protein', 'fat', 'carb');
  check('バランス屋台: 3つともちがえば わたせて、3つとも消費される', ev('serveFestivalStall("balance")') === true && ctx.nutrientBuffer.length === 0);
}

{
  // --- たい肥統合: おすそわけ機能のテスト ---
  const { ctx, toasts, ev } = makeEnv();
  const fighterSpoiled = { name: 'サバのすし', isTrainer: false, isGuestNPC: false, isDrawnAlly: false };
  const fighterFresh = { name: '新鮮リンゴ', isTrainer: false, isGuestNPC: false, isDrawnAlly: false };
  ctx.box = [fighterSpoiled, fighterFresh];
  ctx.party = [];
  ctx.isFreshnessTarget = (f) => true;
  ctx.getDeadlineType = (f) => 'use';
  ctx.FRESHNESS_STATUS = { SPOILED: 'spoiled', FRESH: 'fresh' };
  ctx.getFreshnessStatus = (f) => f === fighterSpoiled ? 'spoiled' : 'fresh';
  ctx.getNutrientOfFighter = (f) => 'protein';
  ctx.openConfirmDialog = ({ onYes }) => onYes();

  check('消費期限切れの仲間だけがおすそわけ対象になる', ev('isFestivalShareEligible(box[0])') === true && ev('isFestivalShareEligible(box[1])') === false);
  
  const beforeStamps = ev('getFestivalSaveState().totalServed');
  ev('shareBoxMemberToFestival(0)');
  check('おすそわけするとボックスから消え、スタンプ+1と栄養が胃袋に入る', ctx.box.length === 1 && ctx.box[0] === fighterFresh && ev('getFestivalSaveState().totalServed') === beforeStamps + 1 && ctx.nutrientBuffer.includes('protein'));
  check('おすそわけ成功のトーストが表示される', toasts.some(t => t.includes('おすそわけした')));
}

{
  // --- 旧セーブ(野いちご・木の実)の引き継ぎテスト ---
  const { ctx, ev } = makeEnv();
  ev('restoreFestivalSaveState({})');
  ctx.compostOld = { growth: 6, berries: 5, nuts: 3 };
  const res = ev('migrateHarvestToFestival(compostOld)');
  // nuts: 3 -> 3スタンプ
  // berries: 5 -> 2スタンプ + 100G
  // growth: 6 -> 2スタンプ
  // total: 7スタンプ, 100G
  check('旧実りがスタンプとコインに換算される', res.stamps === 7 && res.coins === 100 && ev('getFestivalSaveState().totalServed') === 7 && ctx.coins === 100);
  check('スタンプ5こ報酬(HPポーション×3)が自動で受取済みになる', ev('getFestivalSaveState().claimedStamps').includes(5) && ctx.window.playerInventory.potion >= 3);
  check('旧実りの在庫は0になり二重移行されない', ctx.compostOld.berries === 0 && ctx.compostOld.nuts === 0 && ev('migrateHarvestToFestival(compostOld)').stamps === 0);
}

{
  // --- スタンプ10個で限定装備「旅人の守り」 ---
  const { ctx, ev } = makeEnv();
  ev('restoreFestivalSaveState({ totalServed: 9 })');
  const stall = ev('getFestivalTodayStalls().filter(s => s.need !== "balanced")[0]');
  ctx.nutrientBuffer.push(...stall.need);
  ev(`serveFestivalStall("${stall.id}")`);
  const state = ev('getFestivalSaveState()');
  check('スタンプ10こで限定装備「旅人の守り」がもらえる', state.totalServed === 10 && state.claimedStamps.includes(10) && ctx.window.playerEquipInventory.some(e => e.name === '旅人の守り'));
}
console.log(`\nおまつり屋台通りのテスト: ${passed}件 合格 / ${failed}件 不合格`);
process.exit(failed ? 1 : 0);
