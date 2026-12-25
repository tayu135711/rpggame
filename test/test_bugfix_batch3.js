// バグ修正の弾・第5弾(dt)のテスト: 小バグ36件(B6・B7・B8・B9・S4・S5・S6・S7・S9・S10・S11・S13・S14・S15・E4・畑の余りたい肥・compostBoxMember整理・activeMealName・組み合わせ料理の表示・スタンプ順・旅人の守り・ゴールド袋・日替わり目標・デコレ判定・placeDecoration・拡張Dの表示・ムキムキマン紹介・ログインボーナスの再表示・M5・M6・M7・M10・A-6・A-8・混乱中の怒り)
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
// 「無いこと」のチェック用: // コメントと /* */ コメントを除く
function stripLineComments(s) { return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''); }

const battleCmdSrc = read('js/battle-commands.ts');
const battleUiSrc = read('js/battle-ui.ts');
const battleSceneSrc = read('js/battle-scene.ts');
const saveSrc = read('js/save.ts');
const islandStageSrc = read('js/island-stage.ts');
const stomachSrc = read('js/stomach.ts');
const shopSrc = read('js/island-shop.ts');
const compostSrc = read('js/island-compost.ts');
const dexSrc = read('js/island-dex.ts');
const lifeSrc = read('js/island-life.ts');
const eventSrc = read('js/event-stage.ts');
const decorSrc = read('js/island-decoration.ts');
const islandSceneSrc = read('js/island-scene.ts');
const storySrc = read('js/story.ts');
const loginBonusSrc = read('js/login-bonus.ts');
const mazeSrc = read('js/maze-generate.ts');
const confirmSrc = read('js/confirm-dialog.ts');
const cssSrc = read('css/style.css');
const partySrc = read('js/party.ts');
const goldenChestTestSrc = read('test/test_golden_chest_fx.js');
const packageJson = read('package.json');

(async () => {
// ---------- B6: 単体回復とくぎが戦闘不能の味方を蘇生しない ----------
console.log('--- B6: 単体回復とくぎ ---');
{
  check('回復とくぎは生きている味方だけを対象にする(hp > 0 で絞る)',
    /const healTargets = selectedAllies\.filter\(f => f\.hp > 0\)/.test(battleCmdSrc));
  check('回復できる味方がいないときはログを出す',
    battleCmdSrc.includes("log('回復できる みかたが いなかった。')"));
  check('単体・全体のログが healTargets の件数で分かれる',
    battleCmdSrc.includes('if (healTargets.length === 1)') && battleCmdSrc.includes('healTargets.length !== 1'));
  // B5の蘇生チェックが壊れていない
  const reviveIdx = battleCmdSrc.indexOf('if (skill.revivePct)');
  check('蘇生とくぎの実行時チェック(hp <= 0)が残っている',
    reviveIdx >= 0 && battleCmdSrc.indexOf('hp <= 0', reviveIdx) >= 0);
}

// ---------- B7: 蘇生アイテムが、対象がいないのに消費されない ----------
console.log('--- B7: 蘇生アイテムの返金 ---');
{
  const fnSrc = extractFunction(battleCmdSrc, 'async function performReviveHealCore(');
  check('performReviveHeal が抜き出せる', !!fnSrc);
  if (fnSrc) {
    check('倒れている味方がいなければアイテムを1個戻す',
      /consumables.*\[tier\.key\]\+\+/.test(fnSrc));
    check('倒れている味方がいなければログを出す',
      fnSrc.includes('たおれている みかたは いなかった'));
    // vm: 対象なし → 返金される / 対象あり → 復活して減らない
    const run = async (fighters) => {
      const logs = [];
      const consumables = { revive: 2 };
      const ctx = {
        console, window: { getAllFighters: () => fighters },
        battleNow: () => 0,
        waitItemUseMotion: () => Promise.resolve(),
        consumables,
        // 2026/12/04 B-1: escapeHtml は runtime-lifecycle.ts の共通関数になったため、ハーネス側でも用意する
        escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
        log: (m) => logs.push(String(m)),
        findModelFor: () => null,
        // 2026/12/16 追随: アイテムモーションの待ちが battleNow(仮想時計)基準になった
        battleNow: () => 0,
        waitItemUseMotion: () => Promise.resolve(),
        wait: () => Promise.resolve(),
        // 2026/12/16 追随: 蘇生演出が battleNow 基準になったため、仮想時計も渡す
        battleNow: () => 0,
        waitItemUseMotion: () => Promise.resolve(),
        updateAllyHpList: () => {},
      };
      vm.createContext(ctx);
      const fn = runJsIn(ctx, 'js/battle-commands.ts', fnSrc, 'performReviveHealCore');
      await fn(null, { key: 'revive', pct: 0.5 });
      return { logs, reviveLeft: consumables.revive, fighters };
    };
    {
      const r = await run([{ name: 'げんきな子', hp: 50, maxHp: 100 }]);
      check('倒れている味方がいないときは蘇生アイテムが返金される(2→3)',
        r.reviveLeft === 3 && r.logs.some(l => l.includes('たおれている みかたは いなかった')));
    }
    {
      const dead = { name: 'たおれた子', hp: 0, maxHp: 100 };
      const r = await run([dead, { name: 'げんきな子', hp: 50, maxHp: 100 }]);
      check('倒れている味方がいるときは復活してアイテムが減ったまま',
        dead.hp === 50 && r.reviveLeft === 2);
    }
  }
}

// ---------- B8: 食中毒の経験値ログが、倍率を掛けたあとの値を出す ----------
console.log('--- B8: 食中毒の経験値ログ ---');
{
  const shownCount = (battleCmdSrc.match(/gainedExpShown/g) || []).length;
  check('撃破時と捕獲時の両方で、表示用の経験値(倍率適用後)を使う', shownCount >= 4);
  check('撃破時のログが gainedExpShown を出す',
    battleCmdSrc.includes('log(`みかた全員が ${gainedExpShown} のけいけんちをえた！`)'));
  check('lastBattleRewardExp にも倍率適用後の値を足す',
    battleCmdSrc.includes('window.lastBattleRewardExp = (window.lastBattleRewardExp || 0) + gainedExpShown'));
  check('gainExp には倍率適用前の値を渡す(内部で掛ける)', partySrc.includes('foodPoisonRewardMult'));
  check('gainExp の内部で食中毒の倍率を掛ける',
    /foodPoisonRewardMult/.test(partySrc.slice(partySrc.indexOf('function gainExp'))));
}

// ---------- B9: 敵の素早さ・会心バフのターン減少と戦闘開始リセット ----------
console.log('--- B9: 敵のバフターン・リセット ---');
{
  const bookkeeping = battleUiSrc.slice(battleUiSrc.indexOf('function finishRoundBookkeeping'));
  check('ラウンド終了で敵の素早さバフのターンが減る',
    bookkeeping.includes('e.spdBuffTurns = (e.spdBuffTurns || 0) - 1'));
  check('ラウンド終了で敵の会心バフのターンが減る',
    bookkeeping.includes('e.critBuffTurns = (e.critBuffTurns || 0) - 1'));
  check('素早さバフが切れたら倍率が1に戻る',
    bookkeeping.includes('if (e.spdBuffTurns <= 0) e.spdBuffMult = 1'));
  check('会心バフが切れたら上昇分が0に戻る',
    bookkeeping.includes('if (e.critBuffTurns <= 0) e.critBuffPct = 0'));
  check('戦闘開始時の敵リセットに攻撃・防御・素早さ・会心・毒・気絶が全部入る',
    battleUiSrc.includes('e.atkBuffMult = 1; e.atkBuffTurns = 0; e.defBuffMult = 1; e.defBuffTurns = 0; e.spdBuffMult = 1; e.spdBuffTurns = 0; e.critBuffPct = 0; e.critBuffTurns = 0; e.dotTurns = 0;')
    && battleUiSrc.includes('e.stunTurns = 0'));
  check('BattleEnemy に会心バフの項目がある',
    battleSceneSrc.includes('critBuffPct?') && battleSceneSrc.includes('critBuffTurns?'));
}

// ---------- S4: トレーナー・モンスターの数値項目に型チェック ----------
console.log('--- S4: セーブ復元の数値チェック ---');
{
  check('数値チェックのヘルパー numOr がある',
    /function numOr\(value: unknown, fallback: number\): number/.test(saveSrc));
  const deSrc = extractFunction(saveSrc, 'function deserializeMonster(');
  check('deserializeMonster が抜き出せる', !!deSrc);
  if (deSrc) {
    check('最大HP・HP・攻撃・レベル・経験値・レア度に numOr を使う',
      deSrc.includes('numOr(data.maxHp') && deSrc.includes('numOr(data.hp')
      && deSrc.includes('numOr(data.atk') && deSrc.includes('numOr(data.level')
      && deSrc.includes('numOr(data.exp') && deSrc.includes('numOr(data.rarity'));
    check('HPが最大HPの範囲に収まる', deSrc.includes('Math.max(0, Math.min(restoredMaxHp, numOr(data.hp'));
    check('鮮度の経過時間も有限な数値だけ受け入れる',
      deSrc.includes("typeof data.freshnessElapsedMs === 'number' && Number.isFinite(data.freshnessElapsedMs)"));
    // vm: 壊れた数値を渡すと既定値に落ちる
    const numOrSrc = extractFunction(saveSrc, 'function numOr(');
    const run = (data) => {
      const ctx = {
        console, Date,
        ENEMY_TYPES: [{ name: 'テスト', baseHp: 50, atk: 10, color: 1, element: 'fire' }],
        SKILL_MP_MAX: 30,
        buildTrainerModel() { return 'trainer'; },
        buildTakeoNPC() { return 'takeo'; },
        buildSweetPotatoNPC() { return 'sweet-potato'; },
      };
      vm.createContext(ctx);
      const code = numOrSrc + '\n' + deSrc;
      const fn = runJsIn(ctx, 'js/save.ts', code, 'deserializeMonster');
      return fn(data, () => null);
    };
    const broken = run({ typeName: 'テスト', hp: NaN, maxHp: undefined, atk: 'x', level: 0, exp: -5, rarity: 0, mp: 10, maxMp: 30 });
    check('壊れたセーブの数値が既定値に落ちる(HP・最大HP・攻撃・レベル・経験値・レア度)',
      broken && broken.hp === 50 && broken.maxHp === 50 && broken.atk === 10
      && broken.level === 1 && broken.exp === 0 && broken.rarity === 1);
    const decayed = run({ typeName: 'テスト', hp: 10, maxHp: 50, atk: 10, level: 1, exp: 0, rarity: 1, mp: 10, maxMp: 30, freshnessElapsedMs: NaN, freshnessDecayMult: 2.5 });
    check('鮮度の経過時間のNaNは0に、劣化倍率は2.5のまま復元される',
      decayed && decayed.freshnessElapsedMs === 0 && decayed.freshnessDecayMult === 2.5);
  }
  check('トレーナーの復元にも numOr を使う',
    saveSrc.includes('numOr(data.trainer.maxHp') && saveSrc.includes('numOr(data.trainer.hp'));
}

// ---------- S5: スタミナの読み込み検証 ----------
console.log('--- S5: スタミナの検証 ---');
{
  check('スタミナの復元で範囲内に収める(NaN・マイナス・上限超え対策)',
    saveSrc.includes('Math.max(0, Math.min(MAX_STAMINA, Math.floor(data.stamina)))'));
  check('スタミナが無い旧セーブは最大値で復元する',
    saveSrc.includes(': MAX_STAMINA;'));
}

// ---------- S6: スタミナの残量バッジ ----------
console.log('--- S6: スタミナバッジ ---');
{
  check('スタミナの赤バッジは残り1以下で付く(常時赤にならない)',
    islandStageSrc.includes("badge.classList.toggle('low', stamina <= 1)"));
  check('残り3以下で赤になる古いしきい値が残っていない',
    !islandStageSrc.includes("toggle('low', stamina <= 3)"));
}

// ---------- S7・S14: 出発ハンドラー(存在チェック→スタミナ消費) ----------
console.log('--- S7・S14: 出発ハンドラーの順番 ---');
{
  const handlerIdx = islandStageSrc.indexOf("btnDepart.addEventListener");
  const handler = islandStageSrc.slice(handlerIdx, islandStageSrc.indexOf('playDepartureCutscene(setupFn,', handlerIdx) + 30);
  check('出発ハンドラーが抜き出せる', handler.length > 500);
  if (handler.length > 500) {
    const unlockAt = handler.indexOf('isEventStageUnlocked(selectedEventStageNo)');
    const setupAt = handler.indexOf('setupFn =');
    // 2026/12/06 更新(船移動 Phase 0.5): スタミナ消費は commitStageEntryDeparture に
    // 集約された。順番の保証は「解放チェック・setup決定 → commit 呼び出し」の順で見る。
    const staminaAt = handler.indexOf('commitStageEntryDeparture(');
    check('イベントステージの解放チェックがスタミナ消費より先',
      unlockAt >= 0 && staminaAt > 0 && unlockAt < staminaAt);
    check('行き先の setup 関数を決めるのがスタミナ消費より先',
      setupAt >= 0 && staminaAt > 0 && setupAt < staminaAt);
    check('commit の中身が実際にスタミナを消費する',
      /function commitStageEntryDeparture[\s\S]*?consumeStamina\(STAMINA_COST_STAGE\)/.test(islandStageSrc));
    check('未解放のイベントステージは出発しない(トーストで断る)',
      handler.includes('まだ あそべないよ') || handler.includes('まだ解放されていない'));
    check('実りの庭(selectedEventStageNo === null)は解放チェックの対象外',
      handler.includes('selectedEventStageNo !== null') || handler.includes('selectedEventStageNo === null'));
  }
}

// ---------- S9・21: 日付を Asia/Tokyo に統一 ----------
console.log('--- S9・21: 日付の JST 統一 ---');
{
  const todayKeyFn = extractFunction(stomachSrc, 'function getTodayKey(');
  check('getTodayKey が抜き出せる', !!todayKeyFn);
  if (todayKeyFn) {
    check('「今日はもう表示しない」の日付キーが JST の getGameDayKey を使う',
      todayKeyFn.includes('getGameDayKey'));
    const ctx = { console, getGameDayKey: () => '2026-12-03' };
    vm.createContext(ctx);
    const fn = runJsIn(ctx, 'js/stomach.ts', todayKeyFn, 'getTodayKey');
    check('getTodayKey が JST の日付キーを返す', fn() === '2026-12-03');
  }
  check('豆知識クイズの回数リセットが JST の日付キーで変わる(dailyQuizDayKey)',
    shopSrc.includes('dailyQuizDayKey') && shopSrc.includes('getGameDayKey'));
  check('豆知識クイズの「きょうの のこり」表示が残っている',
    shopSrc.includes('きょうの のこり'));
}

// ---------- S10: 緊急食のクールダウン項目は削除済み (2026/12/11 死にコード整理) ----------
console.log('--- S10: 緊急食のクールダウン項目の削除 ---');
{
  check('セーブに emergencyFoodLastAt の項目は無い',
    !saveSrc.includes('emergencyFoodLastAt'));
  check('emergencyFoodLastAt の変数・取得関数は削除済み',
    !stomachSrc.includes('emergencyFoodLastAt') && !stomachSrc.includes('getEmergencyFoodLastAt'));
  // 2026/12/09 変更: 非常食はクールダウン制から300コイン制になった。
  // 付与・案内は getEmergencyFoodPrice を使うことと、クールダウン判定が無いことを確認する。
  check('緊急食の付与・文言が getEmergencyFoodPrice を使う',
    (stomachSrc.match(/getEmergencyFoodPrice\(\)/g) || []).length >= 2);
  check('緊急食のクールダウン判定が残っていない',
    !stomachSrc.includes('isEmergencyFoodAvailableToday'));
}

// ---------- S11: deleteSave() が _backup / _savedAt も消す ----------
console.log('--- S11: セーブの削除 ---');
{
  const fnSrc = extractFunction(saveSrc, 'function deleteSave(');
  check('deleteSave が抜き出せる', !!fnSrc);
  if (fnSrc) {
    check('本体を消す', fnSrc.includes('localStorage.removeItem(SAVE_KEY)'));
    check('バックアップも消す', fnSrc.includes('localStorage.removeItem(`${SAVE_KEY}_backup`)'));
    check('保存時刻も消す', fnSrc.includes('localStorage.removeItem(`${SAVE_KEY}_savedAt`)'));
  }
}

// ---------- S13: ゲストの「パーティから外す」 ----------
console.log('--- S13: ゲストのパーティ外し ---');
{
  // window.togglePartyMembership = function(f) {...}; の形なので、}; まで切り取る
  const toggleLines = dexSrc.split('\n');
  const toggleStart = toggleLines.findIndex((l) => l.includes('window.togglePartyMembership = function('));
  let toggleEnd = -1;
  for (let i = toggleStart + 1; i < toggleLines.length; i++) { if (toggleLines[i] === '};') { toggleEnd = i; break; } }
  const fnSrc = (toggleStart >= 0 && toggleEnd >= 0) ? toggleLines.slice(toggleStart, toggleEnd + 1).join('\n') : null;
  check('togglePartyMembership が抜き出せる', !!fnSrc);
  if (fnSrc) {
    // 2026/12/18 変更(冷蔵庫仕様): カビ警告を挟むため requestSendToBoxWithFridgeWarning 経由になり、
    // moveToBox の戻り値は moveFighterToBoxNow が見て、成功時だけ after() が呼ばれる
    check('moveToBox の戻り値を見る', fnSrc.includes('requestSendToBoxWithFridgeWarning(f,')
      && dexSrc.includes('if (!moveToBox(fighter))'));
    check('外せないときは失敗のトーストを出す', fnSrc.includes('この仲間は パーティから はずせないよ'));
    check('外せないときは成功のトーストを出さない(失敗で return する)',
      fnSrc.indexOf('はずせないよ') < fnSrc.indexOf('ボックスへ もどしました'));
  }
}

// ---------- S15: セーブの容量・クォータ ----------
console.log('--- S15: セーブの容量不足 ---');
{
  const saveFn = saveSrc.slice(saveSrc.indexOf('function saveGame('));
  check('QuotaExceededError を容量不足として見分ける',
    saveFn.includes("name === 'QuotaExceededError'"));
  check('code 22 も容量不足として見分ける', saveFn.includes('code === 22'));
  check('容量不足はセッションに1回だけトーストで知らせる(saveQuotaWarned)',
    saveFn.includes('saveQuotaWarned'));
  check('オートセーブでも容量不足ならトーストが出る',
    saveFn.includes('} else if (isQuota && !saveQuotaWarned'));
}

// ---------- E4: 確認ダイアログの initialFocus (2026/12/24 周Dで仕様変更) ----------
// 旧E4: 決定キーは常に「はい」で initialFocus は見た目だけだった。
// 周Dで「決定キーは見えている選択(フォーカス中のボタン)を実行する」に統一。
console.log('--- E4: 確認ダイアログの initialFocus ---');
{
  check('initialFocus が最初にフォーカスするボタンを決めることが記録されている',
    confirmSrc.includes('initialFocus は「最初にフォーカスする'));
  check('決定キーはフォーカス中のボタンを実行することが記録されている',
    confirmSrc.includes('決定キー(Enter/Z/Space)は') && confirmSrc.includes('フォーカス中のボタンを実行する'));
  check('「いいえ」選択中の決定が「いいえ」を実行するコードがある',
    confirmSrc.includes('document.activeElement === btnConfirmDialogNo ? confirmDialogNoCallback'));
}

// ---------- 素材ストックの復元(2026/12/06 畑削除で仕様変更) ----------
console.log('--- 素材ストックの復元 ---');
{
  const restoreFn = extractFunction(compostSrc, 'function restoreFieldSaveState(');
  check('restoreFieldSaveState が抜き出せる', !!restoreFn);
  if (restoreFn) {
    check('復元は丘の成長に触らない(段階は保存済みのまま固定)',
      !restoreFn.includes('compostGrowth'));
    check('復元後に畑モーダルを描き直す呼び出しはもう無い',
      !restoreFn.includes('renderFieldModal()'));
    check('旧セーブの crop は読み捨てられる', !restoreFn.includes('state.crop') && !restoreFn.includes('state?.crop'));
  }
  check('収穫でたい肥を引く経路はもう無い',
    !compostSrc.includes('compostGrowth = Math.max(0, compostGrowth - crop.readyGrowth)'));
}

// ---------- 古い compostBoxMember(+1ルート)の整理 ----------
console.log('--- compostBoxMember の整理 ---');
{
  check('旧 compostBoxMember(+1ルート)の関数が消えた',
    !stripLineComments(compostSrc).includes('function compostBoxMember'));
  check('おすそわけ側が compostBoxMember を呼ばなくなった',
    !stripLineComments(dexSrc).includes('compostBoxMember'));
  check('仲間を肥料にする経路はもう無い(畑削除)',
    !compostSrc.includes('function addFieldCompanionFertilizer'));
  check('おすそわけ(shareBoxMemberToFestival)はもう無い',
    !dexSrc.includes('shareBoxMemberToFestival') && !dexSrc.includes('data-share-member'));
}

// ---------- 同じ名前のおべんとう(activeMealName) ----------
console.log('--- 同じ名前のおべんとう ---');
{
  check('セーブに activeMealFishName(魚種)が入る',
    lifeSrc.includes('activeMealFishName: activeIslandMeal?.fishName'));
  check('復元で名前と魚種の両方を見る',
    lifeSrc.includes("m.name === state?.activeMealName && (m.fishName || null) === (state?.activeMealFishName || null)"));
  check('旧セーブ(魚種なし)は名前だけで復元するフォールバックがある',
    lifeSrc.includes('|| cookedMeals.find(m => m.name === state?.activeMealName)'));
  check('セーブの型に activeMealFishName がある',
    saveSrc.includes('activeMealFishName?: string | null'));
  // vm: 同じ名前・違う魚のおべんとうが2つあるとき、魚種で正しい方を復元する
  const fnSrc = extractFunction(lifeSrc, 'function restoreCookingSaveState(');
  check('restoreCookingSaveState が抜き出せる', !!fnSrc);
  if (fnSrc) {
    const run = (state) => {
      const ctx = {
        console, window: {},
        state,
        cookedMeals: [],
        activeIslandMeal: null,
        unlockedRecipes: [],
        MEAL_RECIPES: [],
        MEAL_STOCK_CAP: 99, // 2026/12/15 追随: 復元時の所持上限チェックで参照する
        renderActiveMealStatus: () => {},
      };
      vm.createContext(ctx);
      runJsIn(ctx, 'js/island-life.ts', fnSrc + '\nrestoreCookingSaveState(state);', 'activeIslandMeal');
      return ctx.activeIslandMeal;
    };
    const meals = [
      { name: 'タイのハーブソテー', fishName: 'タイ', uses: 1, nutrient: 'mineral' },
      { name: 'タイのハーブソテー', fishName: 'ブリ', uses: 1, nutrient: 'mineral' },
    ];
    const picked = run({ cookedMeals: meals, activeMealName: 'タイのハーブソテー', activeMealFishName: 'ブリ' });
    check('魚種が違う同じ名前のおべんとうから、正しい方を復元する',
      picked && picked.fishName === 'ブリ');
    const oldSave = run({ cookedMeals: meals, activeMealName: 'タイのハーブソテー' });
    check('魚種なしの旧セーブは名前だけで復元する(先頭のもの)',
      oldSave && oldSave.fishName === 'タイ');
  }
}

// ---------- 組み合わせ料理のボタンの表示 ----------
console.log('--- 組み合わせ料理の表示 ---');
{
  const effectCount = (lifeSrc.match(/effectText/g) || []).length;
  // 2026/12/04 変更(イベント連動): 材料に星くずメロンが増えたため、データ定義側の出現は
  // interface 1件 + 材料4種 = 5件が正しい。表示側で使われていないことの確認はそのまま。
  check('effectText は材料データにだけ残り、表示には使われない',
    effectCount === 5, `effectText の出現回数=${effectCount}`);
  check('組み合わせ料理のボタンに「できあがり」のプレビューが出る',
    lifeSrc.includes('できあがり'));
}

// ---------- おまつりのスタンプ目標(2026/12/06 おまつり削除) ----------
console.log('--- おまつりのスタンプ目標の削除 ---');
{
  check('おまつりのスタンプ目標はもう無い',
    !eventSrc.includes('FESTIVAL_STAMP_GOALS') && !eventSrc.includes('まつりのはっぴ'));
}

// ---------- 「旅人の守り」は1回きり ----------
console.log('--- 旅人の守りの1回きり ---');
{
  const charmFn = extractFunction(eventSrc, 'function ownsTravelerCharm(');
  check('ownsTravelerCharm が抜き出せる', !!charmFn);
  if (charmFn) {
    check('所持品(未装備)も見る', charmFn.includes('playerEquipInventory'));
    check('装備中も見る', charmFn.includes('getAllFighters') && charmFn.includes('f.equips'));
    const run = (inv, fighters) => {
      const ctx = { console, window: { playerEquipInventory: inv, getAllFighters: () => fighters } };
      vm.createContext(ctx);
      return runJsIn(ctx, 'js/event-stage.ts', charmFn, 'ownsTravelerCharm()');
    };
    check('所持品にあるときは持っていると判定する',
      run([{ name: '旅人の守り' }], []) === true);
    check('装備しているときは持っていると判定する',
      run([], [{ equips: { 服: { name: '旅人の守り' } } }]) === true);
    check('持っていないときは持っていないと判定する',
      run([{ name: 'ふつうの服' }], [{ equips: { 服: { name: 'ふつうの服' } } }]) === false);
  }
  // 2026/12/09 夜間点検で修正: 判定はマイルストーン分岐の外(クリア数≧3・未付与記録なし)。
  // 挙動の検証は test_traveler_charm_grant.js / test_pirate_material_cycle.js。
  check('「旅人の守り」は難破船3回クリア報酬で渡る (2026/12/09 実り交換の削除で移設)',
    eventSrc.includes("kind === 'wreck' && progress.wreckClears >= 3") && eventSrc.includes('限定装備「旅人の守り」を手に入れた'));
  check('持っているときは重複して渡らない',
    /!progress\.travelerCharmGranted/.test(eventSrc) && /ownsTravelerCharm\(\)/.test(eventSrc));
}

// ---------- 実り交換のゴールド袋・日替わり目標の表示 ----------
console.log('--- ゴールド袋・日替わり目標 ---');
{
  check('実り交換のゴールド袋は削除されている (2026/12/09)',
    !eventSrc.includes('scaleCoinForEvent(150)') && !eventSrc.includes('ゴールド袋'));
  // 2026/12/07 オアシス削除: 日替わり目標そのものが廃止された
  check('日替わり目標の表示コードが残っていない',
    !eventSrc.includes('dailyTarget') && !eventSrc.includes('dailyDone'));
}

// ---------- デコレの「全種類集めた」の判定 ----------
console.log('--- デコレの全種類判定 ---');
{
  const fnSrc = extractFunction(decorSrc, 'function hasDecorationKind(');
  check('hasDecorationKind が抜き出せる', !!fnSrc);
  if (fnSrc) {
    check('在庫を見る', fnSrc.includes('decorationInventory[itemKey]'));
    check('置いたもの(固定スポット)も見る', fnSrc.includes('placedDecorations'));
    check('置いたもの(自由配置)も見る', fnSrc.includes('freeDecorations'));
    const run = (inv, placed, free) => {
      const ctx = { console, window: {}, decorationInventory: inv, placedDecorations: placed, freeDecorations: free };
      vm.createContext(ctx);
      return runJsIn(ctx, 'js/island-decoration.ts', fnSrc, "hasDecorationKind('ヤシの木')");
    };
    check('在庫にある種類は持っている', run({ 'ヤシの木': 1 }, {}, []) === true);
    check('固定スポットに置いた種類は持っている', run({}, { decoA1: 'ヤシの木' }, []) === true);
    check('自由配置で置いた種類は持っている', run({}, {}, [{ itemKey: 'ヤシの木' }]) === true);
    check('どこにも無い種類は持っていない', run({}, {}, []) === false);
  }
  check('全種類集めたの判定が hasDecorationKind を使う(2026/12/08: 黄金の図鑑台は対象外の collectibleDefs 経由)',
    decorSrc.includes('collectibleDefs.every(def => hasDecorationKind(def.key))')
    && decorSrc.includes("DECORATION_ITEM_DEFS.filter(def => def.source !== 'dex')"));
  check('報酬の重複チェックも hasDecorationKind を使う',
    decorSrc.includes('hasDecorationKind') && decorSrc.indexOf('hasDecorationKind', decorSrc.indexOf('grantDecorationRewardIfDue')) >= 0);
}

// ---------- placeDecoration() のフェーズチェック ----------
console.log('--- placeDecoration のフェーズチェック ---');
{
  const fnSrc = extractFunction(decorSrc, 'function placeDecoration(');
  check('placeDecoration が抜き出せる', !!fnSrc);
  if (fnSrc) {
    check('未解放のフェーズのスポットには置けない',
      fnSrc.includes('isPhaseReached(slot.minPhase, cleared)'));
    check('未解放のときはトーストで断る', fnSrc.includes('まだ 解放されていないスポットだよ'));
  }
}

// ---------- 拡張Dの購入で島のコイン表示が更新される ----------
console.log('--- 拡張Dのコイン表示 ---');
{
  const fnSrc = extractFunction(islandSceneSrc, 'function buyIslandExpansionD(');
  check('buyIslandExpansionD が抜き出せる', !!fnSrc);
  if (fnSrc) {
    const payAt = fnSrc.indexOf('coins -= price');
    const uiAt = fnSrc.indexOf('updateCurrencyUI()');
    check('コインを引いたあとに updateCurrencyUI() を呼ぶ',
      payAt >= 0 && uiAt > payAt);
  }
}

// ---------- ムキムキマンの紹介が毎回繰り返さない ----------
console.log('--- ムキムキマンの紹介 ---');
{
  const fnSrc = extractFunction(storySrc, 'function getMukimukiIntroLines(');
  check('getMukimukiIntroLines が抜き出せる', !!fnSrc);
  if (fnSrc) {
    const run = (flags) => {
      const ctx = {
        console,
        STORY: { mukimukiBeforeTakeo: ['自己紹介'], mukimukiIntroTakeo: ['タケオの紹介'], mukimukiIntroSelf: ['自分の紹介'] },
      };
      vm.createContext(ctx);
      return runJsIn(ctx, 'js/story.ts', fnSrc, `getMukimukiIntroLines(${JSON.stringify(flags)})`);
    };
    check('タケオに会う前は自己紹介が出る', (() => { const r = run({}); return r && r.once === false; })());
    check('タケオに会う前に一度紹介を受けたら、もう出ない',
      run({ seenMukimukiBeforeTakeo: true }) === null);
    check('紹介済みでも、タケオに会ったあとの紹介は出る',
      run({ metTakeo: true, seenMukimukiBeforeTakeo: true }) !== null);
    check('タケオの紹介を受けたら、もう出ない',
      run({ seenMukimukiIntro: true }) === null);
  }
  check('タケオに会う前の紹介は showDialogueOnce でフラグを立てる',
    islandSceneSrc.includes("showDialogueOnce('seenMukimukiBeforeTakeo'"));
}

// ---------- ログインボーナスの「あとで」の再表示 ----------
console.log('--- ログインボーナスの再表示 ---');
{
  check('「あとで」で開いた日の日付を記録する(loginBonusDismissedDate・周BX)',
    loginBonusSrc.includes('loginBonusDismissedDate = loginBonusOpenedDate || getLoginBonusDate()'));
  check('同じ日はログインボーナスを出さない',
    loginBonusSrc.includes('if (loginBonusDismissedDate === getLoginBonusDate()) return;'));
  check('「あとで」の日付をセーブしてから閉じる',
    loginBonusSrc.includes('saveGame(false)') || loginBonusSrc.includes('saveGame('));
  check('セーブに loginBonusDismissedDate の項目がある',
    saveSrc.includes('loginBonusDismissedDate?: string'));
  check('セーブ時に loginBonusDismissedDate を保存する',
    saveSrc.includes('loginBonusDismissedDate: (typeof loginBonusDismissedDate'));
}

// ---------- M5: 動くチョコの壁が敵を閉じ込めない ----------
console.log('--- M5: 動くチョコの壁と敵 ---');
{
  const fnSrc = extractFunction(mazeSrc, 'function shoveEnemiesOutOfMovingWall(');
  check('shoveEnemiesOutOfMovingWall が抜き出せる', !!fnSrc);
  if (fnSrc) {
    check('敵を壁のセルの外へ押し出す', fnSrc.includes('enemies') || fnSrc.includes('enemy'));
    check('敵の移動先(wanderTarget)も一緒に動かす', fnSrc.includes('wanderTarget'));
  }
  check('動くチョコの壁の更新で、敵の押し出しも呼ぶ',
    mazeSrc.includes('shoveEnemiesOutOfMovingWall(wall)'));
  check('プレイヤーの押し出しと並んで呼ばれる',
    mazeSrc.includes('shovePlayerOutOfMovingWall(wall)') && mazeSrc.includes('shoveEnemiesOutOfMovingWall(wall)'));
}

// ---------- M6: 落とし穴の宝箱が置けないとき ----------
console.log('--- M6: 落とし穴の宝箱 ---');
{
  const fnSrc = extractFunction(mazeSrc, 'function spawnPitfallTreasure(');
  check('spawnPitfallTreasure が抜き出せる', !!fnSrc);
  if (fnSrc) {
    check('最後の候補が落下地点そのもの([0, 0])になっている',
      fnSrc.includes('[0, 0]'));
    check('それでも置けなければ警告ログを出す',
      fnSrc.includes("console.warn(`[pitfall] 宝箱を置ける場所が無かった"));
  }
}

// ---------- M7: test_golden_chest_fx.js のスライスのバグ(テストだけ) ----------
console.log('--- M7: ゴールデンチェストのテストのスライス ---');
{
  check('ミミックのブロックを波括弧の深さで切り取る(途中の }, 420); で切れない)',
    goldenChestTestSrc.includes('depth') && goldenChestTestSrc.includes("mazeGen[i] === '{'"));
  check('テストが SFX.hitBig() を見ている', goldenChestTestSrc.includes('SFX.hitBig()'));
  check('テストが window.spawnMimic( を見ている', goldenChestTestSrc.includes('window.spawnMimic('));
}

// ---------- M10: #shrine-quiz-box のはみ出し ----------
console.log('--- M10: 神社のクイズボックス ---');
{
  check('#shrine-quiz-box に max-height がある',
    cssSrc.includes('#shrine-quiz-box { max-height: 82vh; overflow-y: auto; }'));
  check('#shrine-result-box にも max-height がある',
    cssSrc.includes('#shrine-result-box { max-height: 82vh; overflow-y: auto; }'));
}

// ---------- A-6: 割引シールの劣化倍率をセーブする ----------
console.log('--- A-6: 劣化倍率のセーブ ---');
{
  check('SerializedMonster に freshnessDecayMult がある',
    saveSrc.includes('freshnessDecayMult?: number'));
  check('serializeMonster が freshnessDecayMult を保存する',
    saveSrc.includes("freshnessDecayMult: (typeof f.freshnessDecayMult === 'number'"));
  check('deserializeMonster が freshnessDecayMult を復元する(無ければ1倍)',
    saveSrc.includes("freshnessDecayMult: (typeof data.freshnessDecayMult === 'number'"));
  // vm: 2.5倍で保存→復元すると2.5倍のまま
  const serCommonSrc = extractFunction(saveSrc, 'function serializeFighterCommon(');
  const serSrc = extractFunction(saveSrc, 'function serializeMonster(');
  const deSrc = extractFunction(saveSrc, 'function deserializeMonster(');
  const numOrSrc = extractFunction(saveSrc, 'function numOr(');
  if (serCommonSrc && serSrc && deSrc && numOrSrc) {
    const run = (f) => {
      const ctx = {
        console, Date,
        f,
        ENEMY_TYPES: [{ name: 'テスト', baseHp: 50, atk: 10, color: 1, element: 'fire' }],
        SKILL_MP_MAX: 30,
        equipIdOf: (x) => (x ? x.id : null),
        buildTrainerModel() { return 'trainer'; },
        buildTakeoNPC() { return 'takeo'; },
        buildSweetPotatoNPC() { return 'sweet-potato'; },
      };
      vm.createContext(ctx);
      const code = numOrSrc + '\n' + serCommonSrc + '\n' + serSrc + '\n' + deSrc;
      const saved = runJsIn(ctx, 'js/save.ts', code, 'serializeMonster(f)');
      ctx.saved = saved;
      const restored = runJsIn(ctx, 'js/save.ts', code, 'deserializeMonster(saved, () => null)');
      return { saved, restored };
    };
    const f = {
      name: 'テスト', isTrainer: false, isDrawnAlly: false, element: 'fire', level: 7, exp: 3,
      hp: 50, maxHp: 50, atk: 10, rarity: 2, mp: 20, maxMp: 30,
      equips: { 頭: null, 服: null, 足: null },
      freshnessElapsedMs: 0, freshnessDecayMult: 2.5,
      typeRef: { name: 'テスト', color: 1, element: 'fire' },
    };
    const { saved, restored } = run(f);
    check('保存データに freshnessDecayMult: 2.5 が入る', saved && saved.freshnessDecayMult === 2.5);
    check('復元しても freshnessDecayMult: 2.5 のまま', restored && restored.freshnessDecayMult === 2.5);
  } else {
    check('serialize/deserialize の抜き出し', false);
  }
}

// ---------- A-8: 迷路の釣りゲートのフォールバックを消す ----------
console.log('--- A-8: 迷路の釣りゲート ---');
{
  const fnSrc = extractFunction(mazeSrc, 'function landMazeFish(');
  check('landMazeFish が抜き出せる', !!fnSrc);
  if (fnSrc) {
    check('旧フォールバック window.fishCount++ が無い',
      !stripLineComments(fnSrc).includes('fishCount++'));
    check('釣った魚は addCaughtFishToStock 経由で在庫に入る',
      fnSrc.includes('addCaughtFishToStock'));
  }
}

// ---------- 混乱中の攻撃のダメージにも怒り×1.3 ----------
console.log('--- 混乱中の攻撃と怒り ---');
{
  const confusedFn = extractFunction(battleCmdSrc, 'function executeConfusedAllyAttack(');
  // 2026/12/16 追随(モーションloop12): executeConfusedAllyAttack が通常攻撃と
  // 同じ着弾時刻を引く getAllyAttackMotionTiming(同じ battle-commands.ts 内の
  // 実物)を呼ぶようになったため、一緒に抜き出す。window 側のモーション長さ
  // 取得が無いこのハーネスでは実物の既定値(1150ms/着弾55%)で動き、wait は
  // 即時解決のモックなのでダメージの検証は従来どおり。
  const timingFn = extractFunction(battleCmdSrc, 'function getAllyAttackMotionTiming(');
  check('executeConfusedAllyAttack が抜き出せる', !!confusedFn && !!timingFn);
  if (confusedFn) {
    check('こんらん中の味方の攻撃に怒り×1.3が入る',
      confusedFn.includes('if ((f.angerTurns || 0) > 0) dmg = Math.round(dmg * (f.angerAtkMult ?? 1.3))'));
    // vm: 怒りありとなしでダメージが変わる
    const run = async (angerTurns) => {
      const logs = [];
      const attacker = { name: 'おこりんぼう', atk: 10, angerTurns, hp: 100, maxHp: 100 };
      const victim = { name: 'なかま', hp: 100, maxHp: 100 };
      const ctx = {
        console, window: { getAllFighters: () => [victim, attacker] },
        battleState: {},
        Math,
        // 2026/12/04 B-1: escapeHtml は runtime-lifecycle.ts の共通関数になったため、ハーネス側でも用意する
        escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
        log: (m) => logs.push(String(m)),
        findModelFor: () => null,
        wait: () => Promise.resolve(),
        // 2026/12/16 追随: 蘇生演出が battleNow 基準になったため、仮想時計も渡す
        battleNow: () => 0,
        waitItemUseMotion: () => Promise.resolve(),
        updateAllyHpList: () => {},
      };
      vm.createContext(ctx);
      // Math.random() = 0 だと、2人のうち先頭(被害者)が選ばれ、ダメージは atk + 0 になる。
      // ホストの Math.random を一時的に差し替え、終わったら戻す。
      const realRandom = Math.random;
      ctx.Math.random = () => 0;
      try {
        const fn = runJsIn(ctx, 'js/battle-commands.ts', timingFn + '\n' + confusedFn, 'executeConfusedAllyAttack');
        await fn(attacker);
      } finally {
        Math.random = realRandom;
      }
      return { victimHp: victim.hp, logs };
    };
    {
      const r = await run(0);
      check('怒りが無いときのこんらん攻撃は通常のダメージ(10)',
        r.victimHp === 90, `victimHp=${r.victimHp}`);
    }
    {
      const r = await run(2);
      check('怒りがあるときのこんらん攻撃は1.3倍のダメージ(13)',
        r.victimHp === 87, `victimHp=${r.victimHp}`);
    }
  }
  const enemyActionSrc = battleUiSrc.slice(battleUiSrc.indexOf('async function performEnemyActionCore'));
  check('こんらんした敵の攻撃にも怒り×1.3が入る',
    enemyActionSrc.includes('if ((e.angerTurns || 0) > 0) confusedDmg = Math.round(confusedDmg * (e.angerAtkMult ?? 1.3))'));
}

// ---------- npm test のチェーン ----------
console.log('--- npm test のチェーン ---');
{
  check('package.json の npm test のチェーンにこのテストが追加されている',
    packageJson.includes('test_bugfix_batch3.js'));
}

console.log(`\nバグ修正の弾・第5弾のテスト: ${passed}件 合格 / ${failed}件 不合格`);
if (failed > 0) process.exit(1);
})();
