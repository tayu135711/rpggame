// 2026/12/15 セーブ・引き継ぎ夜間点検のフロント不具合回帰テスト
const fs = require('fs'), path = require('path'), vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = r => fs.readFileSync(path.join(root, r), 'utf8');
const strip = (f, c) => transformSync(path.join(root, f), c).code;
let fail = 0;
function check(name, cond, extra) {
  if (cond) console.log('ok -', name);
  else { fail++; console.log('NG -', name, extra === undefined ? '' : extra); }
}
const SAVE_KEY = 'capture_rpg_save_v1';
function makeCtx(seed) {
  const m = new Map(Object.entries(seed || {}));
  const localStorage = { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
  const ctx = { console, Date, localStorage, document: { getElementById: () => null }, showToast() {}, updateCurrencyUI() {}, updatePartyPanel() {},
    SAVE_KEY, SAVE_VERSION: 7, SKILL_MP_MAX: 30, MAX_PARTY: 3, MAX_LEVEL: 100, MAX_STAMINA: 3, OFFLINE_DECAY_CAP_MS: 1800000, FRIDGE_DECAY_MULT: 0.1,
    NUTRIENT_IDS: ['protein', 'carb', 'fat', 'vitamin', 'mineral'], NUTRIENT_BUFFER_MAX: 3, LOGIN_BONUS_REWARDS: [{}, {}, {}, {}, {}, {}, {}],
    ENEMY_TYPES: [{ name: 'チョコドロップ', baseHp: 32, atk: 5, color: 1, element: 'dark', evolvedName: 'ビターチョコドロップ' }],
    TRAINER: { name: 'あなた', appearance: 'short', gender: 'boy', skin: 'e', color: 1, hp: 50, maxHp: 50, atk: 9, isTrainer: true, element: 'light', skillProfile: { role: 'attack', name: 'x', dmgMult: 1, mpCost: 1, effectElement: 'light', motion: 'slash', desc: '' }, level: 1, exp: 0, rarity: 1, equips: { '頭': null, '服': null, '足': null }, mp: 30, maxMp: 30 },
    party: [], box: [], fieldPartyModels: [], playerEquipInventory: [], STAGES: Array.from({ length: 17 }, (_, i) => ({ no: i + 1, unlocked: i === 0 })),
    openedChestIds: new Set(), pressedSwitchIds: new Set(), brokenCrackedWalls: new Set(), stage12SolvedRooms: new Set(), storyItems: new Set(), storyFlags: {},
    stamina: 3, lastStaminaTick: Date.now(), pendingFoodPoisons: [], fishCount: 0, fishFoodCount: 0,
    loginBonusLastDate: '', loginBonusClaimedDays: 0, loginBonusDismissedDate: '', loginBonusCyclesCompleted: 0,
    fishInventory: {}, nutrientBuffer: [], eatenBonus: { atk: 0, hp: 0, spd: 0, mp: 0 }, fishStock: [], fishLastTickAt: Date.now(),
    takeoAffinity: 0, takeoRecruited: false, fishingRodTier: 0, baitCount: 0, dailyQuizCount: 0, dailyQuizDayKey: '',
    discoveredMonsters: new Set(), caughtMonsters: new Set(), seenEvolvedMonsters: new Set(), discoveredWeaknesses: new Set(), eatenMonsters: new Set(), caughtCounts: {},
    clearedCorridors: new Set(), exStageState: [], EX_STAGES: Array.from({ length: 9 }, () => ({})),
    consumables: { potion: 4, revive: 2, catchInsurance: 0, mpPotion: 2 }, decorationInventory: {}, placedDecorations: {}, freeDecorations: [], placedDecorationRotations: {},
    islandExpansionLevel: 0, dexClaimedMilestones: new Set(), dexHpBonus: 0, dexAtkBonus: 0, dexSpeedBonusMult: 1, dexExpBonusMult: 1, dexCoinBonusMult: 1, dexCompletedAt: null,
    coins: 0, diamonds: 0, stageProofs: 0, isFreshnessTarget: () => false, getEquipPartDisplayName: () => 'ぼうし', repairEquipNameRepeat: n => n,
    LEGACY_BODY_EQUIP_SUFFIX: 'xxx', EQUIP_PART_NAMES: { '頭': '頭', '服': '服', '足': '足' }, buildTrainerModel() { return {}; }, regenStamina() {}, updateStaminaUI() {},
    signatureEquipInventory: [], signatureEquipObtained: new Set(), seenShopAssortmentTier: 0, loreMaxLevels: {}, loreBossDefeatCounts: {},
  };
  ctx.window = ctx; ctx.window.addEventListener = () => {};
  vm.createContext(ctx);
  vm.runInContext(strip('js/save.ts', read('js/save.ts')), ctx);
  return ctx;
}
function base(over) { return Object.assign({ version: 7, savedAt: Date.now(), coins: 100, diamonds: 0, stageProofs: 0,
  trainer: { hp: 50, maxHp: 50, atk: 9, level: 5, exp: 0, rarity: 1, mp: 30, maxMp: 30, equips: { '頭': null, '服': null, '足': null } },
  party: [], box: [], equipInventory: [], stages: [{ no: 1, unlocked: true }], openedChests: [], storyFlags: {}, stamina: 3, consumables: { potion: 4 } }, over || {}); }
function load(save) {
  const ctx = makeCtx({ [SAVE_KEY]: JSON.stringify(save) });
  let ok; try { ok = vm.runInContext('loadGame(false)', ctx); } catch (e) { ok = 'throw:' + e.message; }
  return { ctx, ok };
}
// 3: typeName不正は読み飛ばし、全体は読める
{
  const { ctx, ok } = load(base({ party: [{}, { typeName: 123 }, { typeName: 'チョコドロップ', hp: 10, maxHp: 10, atk: 1, level: 1, equips: {} }] }));
  check('3 party不正要素を読み飛ばして全体ロード成功', ok === true && ctx.party.length === 1, `${ok} party=${ctx.party.length}`);
  const e = load(base({ equipInventory: [
    { id: 1, name: 'x', part: '頭', rarity: 999, hpBonus: 'abc', atkBonus: null },
    { id: 1, name: 'dup', part: '服', rarity: 3, hpBonus: 1, atkBonus: 1 },
    { id: 2, name: 'y', part: '腕', rarity: 3, hpBonus: 5, atkBonus: 2 },
    { id: 3, name: 'z', part: '足', rarity: 0, hpBonus: 1e9, atkBonus: -5 },
  ] }));
  const inv = e.ctx.playerEquipInventory;
  check('3 装備レア度1〜5・ボーナス有限・不正部位と重複IDを除外',
    e.ok === true && inv.length === 2 && inv[0].rarity === 5 && inv[0].hpBonus === 0 && inv[0].atkBonus === 0
    && inv[1].rarity === 1 && inv[1].hpBonus === 999 && inv[1].atkBonus === 0, JSON.stringify(inv));
}
// 4: お絵かき仲間の注入・巨大値
{
  const { ctx, ok } = load(base({ party: [{ typeName: 'らくがき', isDrawnAlly: true,
    drawnIconUrl: 'x" onerror="alert(1)', drawnImageDataUrl: 'javascript:alert(1)',
    drawnAspect: 1e9, drawnCoverage: 1e9, drawnSpikeCount: 1e9, drawnPrimaryColor: 1e18,
    drawnSkillProfile: { role: 'x', name: 'n'.repeat(500), dmgMult: 1e9, mpCost: 1e9, motion: 'x', effectElement: 'x' },
    hp: 10, maxHp: 10, atk: 1, level: 1, equips: {} }] }));
  const v = ctx.party[0] && ctx.party[0].typeRef.drawnVisual;
  check('4 お絵かき画像は安全なPNGのみ・見た目は生成範囲へ丸める',
    ok === true && v && !v.iconUrl && !v.imageDataUrl && v.aspect <= 1.8 && v.coverage <= 1 && v.spikeCount <= 6 && v.primaryColor <= 0xffffff,
    JSON.stringify(v));
  const sp = ctx.party[0] && ctx.party[0].typeRef.skillProfile;
  check('4 お絵かき技プロフィールも範囲内', !!sp && sp.dmgMult <= 5 && sp.mpCost <= 99 && sp.name.length <= 40, JSON.stringify(sp));
}
// 8/9/10: 上限・日付・ステージ1
{
  const f = load(base({ fishInventory: { 'アジ': 2000000 } }));
  check('8 旧形式魚在庫は上限で切り捨て', f.ok === true && f.ctx.fishStock.length === 20000, `fish=${f.ctx.fishStock.length}`);
  const b = load(base({ box: Array.from({ length: 6000 }, () => ({ typeName: 'チョコドロップ', hp: 10, maxHp: 10, atk: 1, level: 1, equips: {} })) }));
  check('8 ボックス上限', b.ok === true && b.ctx.box.length <= 5000, `box=${b.ctx.box.length}`);
  const d = load(base({ loginBonusLastDate: '9999-99-99', loginBonusDismissedDate: 'zzz', dailyQuizDayKey: '2026-02-30', dexCompletedAt: '2026-13-40' }));
  check('9 不正日付は空へ', d.ok === true && d.ctx.loginBonusLastDate === '' && d.ctx.loginBonusDismissedDate === '' && d.ctx.dailyQuizDayKey === '' && !d.ctx.dexCompletedAt,
    `${d.ctx.loginBonusLastDate}/${d.ctx.dailyQuizDayKey}`);
  const d2 = load(base({ loginBonusLastDate: '2026-12-15', dailyQuizDayKey: '2026-12-14' }));
  check('9 実在日付は保持', d2.ctx.loginBonusLastDate === '2026-12-15' && d2.ctx.dailyQuizDayKey === '2026-12-14');
  const st = load(base({ stages: [{ no: 1, unlocked: false }, { no: 2, unlocked: false }] }));
  check('10 ステージ1は常に解放', st.ok === true && st.ctx.STAGES[0].unlocked === true);
}
// 7: 実質差判定
{
  const src = read('js/cloud-save.ts');
  const code = strip('js/cloud-save.ts', src.slice(src.indexOf('const CLOUD_SAVE_METADATA_KEYS'), src.indexOf('/** 進行度の比較用スコア')));
  const ctx = { console }; vm.createContext(ctx); vm.runInContext(code, ctx);
  const eq = (a, b) => vm.runInContext(`cloudSavesSubstantivelyEqual(${JSON.stringify(JSON.stringify(a))},${JSON.stringify(JSON.stringify(b))})`, ctx);
  const b = { coins: 1, savedAt: 1 };
  check('7 sailing初期値と欠落は同等', eq(b, { ...b, sailing: { visitedPorts: [], announcedAreas: [1], announcedReveals: [], revealedAreas: [1], shipDock: 0, departedOnce: false, hullHp: 100, shipParts: { owned: [], equipped: {}, seenIntro: false, flagChar: null } } }));
  check('7 sailing部分項目は初期値で補完', eq({ ...b, sailing: { visitedPorts: [] } }, { ...b, sailing: { visitedPorts: [], shipDock: 0, departedOnce: false } }));
  check('7 islandMovableDecorationsは実質差に含めない', eq(b, { ...b, islandMovableDecorations: { fountain: { x: 1, z: 2 }, boundaryRockAngles: [0, 30] } }));
  check('7 eatenBonusゼロと欠落は同等', eq(b, { ...b, eatenBonus: { atk: 0, hp: 0, spd: 0, mp: 0 } }));
  check('7 stages長さ違いでも解放集合が同じなら同等', eq({ ...b, stages: [{ no: 1, unlocked: true }] }, { ...b, stages: [{ no: 1, unlocked: true }, { no: 2, unlocked: false }] }));
  check('7 実進行差は差として残る', !eq(b, { ...b, coins: 2 }) && !eq(b, { ...b, sailing: { visitedPorts: [2] } }));
  // 6: コード正規化
  const normCode = strip('js/cloud-save.ts', src.slice(src.indexOf('function cloudNormalizeTransferCode'), src.indexOf('async function cloudRedeem')));
  vm.runInContext(normCode, ctx);
  const norm = s => vm.runInContext(`cloudNormalizeTransferCode(${JSON.stringify(s)})`, ctx);
  check('6 全角スペース・各種ダッシュを正規化', norm('ABCD　EFGHーIJKL－MNOP') === 'ABCD-EFGH-IJKL-MNOP', norm('ABCD　EFGHーIJKL－MNOP'));
  check('6 全角英数字も正規化', norm('ａｂｃｄｅｆｇｈｉｊｋｌｍｎｏｐ') === 'ABCD-EFGH-IJKL-MNOP');
}
// 静的ピン: 1/5/11/12/13/14 と料理
{
  const cloud = read('js/cloud-save.ts'), save = read('js/save.ts'), life = read('js/island-life.ts'),
    html = read('index.html'), gfx = read('js/graphics-settings.ts'), coop = read('js/coop-battle.ts'), scene = read('js/island-scene.ts');
  check('1 この端末の続きで保存する出口(画面+設定)', cloud.includes("cloudModalButton('この端末の続きで保存する'") && html.includes('btn-cloud-keep-local'));
  check('1/5 ガード解除は成功後・取得失敗でlastRevisionを落とさない',
    cloud.includes('if (current.status !== 200 && current.status !== 404)') && cloud.includes("if (cloudStatus === 'synced') {"));
  check('4 料理nutrientは既知IDのみ+クラスはエスケープ+上限',
    life.includes('knownNutrients.includes(m.nutrient)') && life.includes('nutrition-${escapeMealText(m.nutrient)}') && life.includes('MEAL_STOCK_CAP'));
  check('4 協力の受信お絵かきも安全PNG+生成範囲', coop.includes('data:image\\/png;base64') && coop.includes('0.55') && coop.includes('spikeCount'));
  check('8 岩角度配列に上限', scene.includes('.slice(0, 128)') && scene.includes('boundaryRockAngles'));
  check('11 設定案内にあとで+猶予は新規でも有効', cloud.includes("cloudModalButton('あとで'") && !cloud.includes('if (!hasLocal) {\n    cloudShowSetupDialog(true);'));
  check('12 bootstrap失敗案内+再試行意思表示', cloud.includes('bootstrapWanted') && cloud.includes('あとで自動で再開します'));
  const render = cloud.slice(cloud.indexOf('function cloudRenderSettings'), cloud.indexOf('function cloudRefreshDisplayName'));
  check('13 状態表示ではプロフィールGETしない', !render.includes('players/me') && cloud.includes('function cloudRefreshDisplayName') && gfx.includes('refreshDisplayName'));
  check('14 設定詳細に180日・1回限り・再発行無効・旧端末', html.includes('180日間・1回だけ') && html.includes('前に発行したコードは使えなくなります') && html.includes('前の端末では自動保存が止まります'));
  check('14 ファイル読み込み確認に保存日時・ステージ・証', save.includes('summarizeSaveDataForConfirm(data)') && save.includes('証 ${proofs}個'));
  check('14 方向案内の逆を修正', cloud.includes("showToast('「自動保存を始める」から始めてください')") && cloud.includes('自動保存はまだ始まっていません。「自動保存を始める」を押してください'));
  check('14 セーブボタン連打で完了表示が残らない', save.includes('saveCompleteTimer') && save.includes('originalLabel'));
  check('14 413はファイル書き出しへ誘導', cloud.includes('くわしい人向けのバックアップ') && cloud.includes('413'));
  check('14 未来版に具体的な更新方法', save.includes('ブラウザのキャッシュを消してから開き直してください'));
  check('14 通信停止中の今すぐ保存に理由表示', cloud.includes('自動保存は止まっています。ページを再読み込みして'));
}
if (fail) { console.log(`\n${fail}件失敗`); process.exit(1); }
console.log('\n全て合格');
