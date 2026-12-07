/**
 * test/test_pirate_event_visibility.js — 海賊の要素増やし＋イベントステージの見せ方 (2026/12/03 zip cw 追加)
 * 海賊: 逃げる海賊(水色の◆。近づくと逃げ、倒すと報酬多め)／日替わりの討伐目標(5・10・15体)／
 *   オアシスの宝箱(一定時間ごとに出現。開けると実り・コイン。海賊に触れると消える)。
 *   やらなかったもの: ボーナスタイム(日替わり目標と役割が重なる)、波システム(船長の影の8体トリガーとぶつかる)、
 *   突進のリスク＋ダッシュ回避・海賊の巣(バランスと操作の作り直しになるため)。
 * 見せ方: 未解放のカードは説明と解放条件だけが見え、敵名は出さない(2026/12/06 実機指摘で変更)／
 *   解放されたらトースト＋タケオの一言で一度だけ知らせる／イベントタブのNEWバッジ(ログインボーナスのバッジと共用)。
 * 実行方法: node test/test_pirate_event_visibility.js
 * event-stage.ts / island-stage.ts は関数を抜き出して vm で動かす(既存のテストと同じ形)。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const eventSrc = fs.readFileSync(path.join(root, 'js', 'event-stage.ts'), 'utf8').replace(/\r\n/g, '\n');
const stageSrc = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8');
const saveSrc = fs.readFileSync(path.join(root, 'js', 'save.ts'), 'utf8');
const packageJson = fs.readFileSync(path.join(root, 'package.json'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 抜き出したTS関数をJSへ変換し、与えた vm コンテキストの中で実行して返す
function runJsIn(ctx, code, ret) {
  const js = transformSync(path.join(root, 'js', 'event-stage.ts'), code).code;
  return vm.runInContext('(function(){\n' + js + '\n;return (' + ret + ');\n})()', ctx);
}

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let depth = 0;
  let end = start;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    for (const ch of line) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    if (i > start && depth <= 0) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

// Math.random を 0 に固定した Math(コイン抽選を決定的にする)
const fixedMath = {
  random: () => 0, max: Math.max, min: Math.min, floor: Math.floor, round: Math.round,
  hypot: Math.hypot, cos: Math.cos, sin: Math.sin, abs: Math.abs, atan2: Math.atan2, PI: Math.PI,
};

// ---------- 逃げる海賊 ----------
console.log('--- 逃げる海賊 ---');
check('海賊に flees の項目がある', /flees: boolean/.test(eventSrc));
check('再出現のたびに逃げるかどうか決め直す', /f\.flees = \(Math\.abs\(f\.seed \* 31 \+ f\.spawnCount \* 11\) % 4 === 0\)/.test(eventSrc));
check('逃げる海賊は水色の◆で見分ける', eventSrc.includes('0x7dd7ff'));
check('逃げる海賊は連携の回り込み役にならない', /flankers = eventGardenFoes\.filter\([^)]*!f\.flees\)/.test(eventSrc));
check('逃げる海賊は通常の追跡をしない(逃げの動きだけ)', /f\.m === 0 && !f\.flees && dist < 18/.test(eventSrc));
check('逃げる海賊は逃げる方向を向く', /else if \(f\.flees\) f\.g\.rotation\.y = Math\.atan2\(f\.x - px, f\.z - pz\)/.test(eventSrc));

function makeFoe(overrides) {
  const marker = { visible: false, material: { color: { setHex(v) { marker.color = v; } } }, rotation: { y: 0 }, color: 0 };
  return {
    g: { visible: true, position: { set() {} }, rotation: { y: 0 }, userData: {} },
    x: 0, z: 0, t: 0, seed: 0, spawnCount: 0,
    m: 0, tm: 1, dashX: 0, dashZ: 0, dashTravelled: 0, dashPattern: 0, dashSide: 1,
    archetype: 0, attackRange: 10, windupDuration: 0.5, recoveryDuration: 1, chaseSpeed: 3,
    coordinationCooldown: 0, flankX: 0, flankZ: 0, arms: [], alive: true,
    kind: 0, flees: false, baseColor: 0x6b3fa0, marker,
    ...(overrides || {}),
  };
}
{
  // スポーンで flees が決まり、約1/4が逃げる個体になる
  const spawnPointSrc = extractFunction(eventSrc, 'function getEventGardenSpawnPoint(');
  const formationsSrc = (eventSrc.match(/const EVENT_GARDEN_FORMATIONS[\s\S]*?^];/m) || [])[0] || '';
  const spawnSrc = extractFunction(eventSrc, 'function spawnEventGardenFoe(');
  check('スポーン関数が抜き出せる', !!(spawnSrc && spawnPointSrc && formationsSrc));
  if (spawnSrc && spawnPointSrc && formationsSrc) {
    const toasts = [];
    const ctx = { console, Math: fixedMath, window: { showToast: (m) => toasts.push(m) } };
    vm.createContext(ctx);
    const code = 'let eventGardenFleeIntroShown = false;\n' + formationsSrc + '\n' + spawnPointSrc + '\n' + spawnSrc;
    const spawn = runJsIn(ctx, code, 'spawnEventGardenFoe');
    let fleeCount = 0;
    for (let sc = 0; sc < 40; sc++) {
      const foe = makeFoe({ seed: 0, spawnCount: sc });
      foe.g.position.set = function (x, y, z) { this.x = x; this.y = y; this.z = z; };
      spawn(foe);
      if (foe.flees) fleeCount++;
    }
    check('逃げる海賊は約1/4の確率で現れる(40回中10回)', fleeCount === 10, `fleeCount=${fleeCount}`);
    // spawnEventGardenFoe は spawnCount を+1してから抽選するので、逃げる個体は spawnCount: 3(抽選時は4)で作る
    const fleeing = makeFoe({ seed: 0, spawnCount: 3 });
    spawn(fleeing);
    check('逃げる海賊は水色の◆が付く', fleeing.flees && fleeing.marker.visible && fleeing.marker.color === 0x7dd7ff);
    check('逃げる海賊の初回案内が一度だけ出る', toasts.some(t => t.includes('逃げるよ')));
    const normal = makeFoe({ seed: 0, spawnCount: 1 });
    spawn(normal);
    check('逃げない海賊には◆が付かない(ふつう)', !normal.flees && !normal.marker.visible);
  }
}
{
  // 撃破報酬: 逃げる海賊はコイン1.5倍・野いちご+1
  const scaleSrc = extractFunction(eventSrc, 'function scaleCoinForEvent(');
  const todaySrc = extractFunction(eventSrc, 'function getEventGardenToday(');
  const targetSrc = extractFunction(eventSrc, 'function getEventGardenDailyGoalTarget(');
  const dailySrc = extractFunction(eventSrc, 'function updateEventGardenDailyGoal(');
  const defeatSrc = extractFunction(eventSrc, 'function defeatEventGardenFoe(');
  // 2026/12/03 追加(バグ修正の弾・I5): 撃破まわりは addEventGardenGrowth も呼ぶので、一緒に抜き出す
  const growthSrc = extractFunction(eventSrc, 'function addEventGardenGrowth(');
  // 2026/12/03 追加(バグ修正の弾・大2): マイルストーンの表を関数内から外へ出したので、抜き出しも必要。
  const milestonesMatch = eventSrc.match(/const PIRATE_MILESTONES[^=]*= \[[\s\S]*?\n\];/);
  check('撃破・日替わり目標の関数が抜き出せる', !!(scaleSrc && todaySrc && targetSrc && dailySrc && defeatSrc));
  if (scaleSrc && todaySrc && targetSrc && dailySrc && defeatSrc) {
    const makeCtx = () => {
      const compost = { berries: 0, nuts: 0, growth: 0 };
      const toasts = [];
      const harvestCalls = [];
      const ctx = {
        console, Math: fixedMath,
        // 2026/12/03 変更(バグ修正の弾・大2): 薬は consumables に入る(playerInventory は未定義)。
        consumables: { potion: 0, mpPotion: 0, revive: 0 },
        window: {
          getCompostSaveState: () => ({ ...compost }),
          restoreCompostSaveState: (s) => { compost.berries = s.berries; compost.nuts = s.nuts; compost.growth = s.growth; },
          coins: 0, updateCurrencyUI() {}, saveGame() {}, showToast: (m) => toasts.push(m),
          grantFieldHarvest: (kind, n) => { harvestCalls.push([kind, n]); },
          SFX: { hitBig() {} },
          showDialogue: () => {},
        },
      };
      vm.createContext(ctx);
      return { ctx, compost, toasts, harvestCalls };
    };
    const code = 'let eventGardenProgress = { piratesDefeated: 0, claimedMilestones: [], dailyDate: "", dailyDefeats: 0, dailyGoalClaimed: false };\n'
      + 'let eventGardenBoss = null;\nfunction updateEventGardenQuestHud(){}\nfunction spawnGardenBurst(){}\n'
      + (milestonesMatch ? milestonesMatch[0] + '\n' : '')
      + (growthSrc || '') + '\n'
      + scaleSrc + '\n' + todaySrc + '\n' + targetSrc + '\n' + dailySrc + '\n' + defeatSrc;
    const t = makeCtx();
    const defeat = runJsIn(t.ctx, code, 'defeatEventGardenFoe');
    defeat(makeFoe({ seed: 0, spawnCount: 0 })); // ふつう(乱数0: コイン50・野いちご1)
    const normalCoins = t.ctx.window.coins;
    const normalBerries = t.compost.berries;
    const t2 = makeCtx();
    const defeat2 = runJsIn(t2.ctx, code, 'defeatEventGardenFoe');
    defeat2(makeFoe({ seed: 0, spawnCount: 0, flees: true })); // 逃げる(コイン75・野いちご2)
    check('逃げる海賊はコイン1.5倍(50→75)', normalCoins === 50 && t2.ctx.window.coins === 75, `normal=${normalCoins} flee=${t2.ctx.window.coins}`);
    check('逃げる海賊は野いちご+1多い', normalBerries === 1 && t2.compost.berries === 2, `normal=${normalBerries} flee=${t2.compost.berries}`);
    check('逃げる海賊の撃破トーストに名前が出る', t2.toasts.some(x => x.includes('逃げる海賊ゾンビ')));
  }
}

// ---------- 日替わりの討伐目標 ----------
console.log('--- 日替わりの討伐目標 ---');
check('セーブ項目に日替わり目標がある', /dailyDate: string/.test(eventSrc) && /dailyDefeats: number/.test(eventSrc) && /dailyGoalClaimed: boolean/.test(eventSrc));
check('目標の数は日によって5・10・15体', /return 5 \+ \(day % 3\) \* 5/.test(eventSrc));
check('クエストHUDに今日の目標が出る', eventSrc.includes('今日の目標: 海賊×'));
{
  const todaySrc = extractFunction(eventSrc, 'function getEventGardenToday(');
  const targetSrc = extractFunction(eventSrc, 'function getEventGardenDailyGoalTarget(');
  const dailySrc = extractFunction(eventSrc, 'function updateEventGardenDailyGoal(');
  const scaleSrc = extractFunction(eventSrc, 'function scaleCoinForEvent(');
  // 2026/12/03 追加(バグ修正の弾・I5): 日替わり目標も addEventGardenGrowth を呼ぶので、一緒に抜き出す
  const growthSrc = extractFunction(eventSrc, 'function addEventGardenGrowth(');
  check('日替わり目標の関数が抜き出せる', !!(todaySrc && targetSrc && dailySrc && scaleSrc));
  if (todaySrc && targetSrc && dailySrc && scaleSrc) {
    const ctx = { console, Math: fixedMath, window: { coins: 0, updateCurrencyUI() {}, showToast: () => {} } };
    vm.createContext(ctx);
    const target = runJsIn(ctx, targetSrc, 'getEventGardenDailyGoalTarget');
    check('1日は目標10体', target('2026-12-01') === 10);
    check('2日は目標15体', target('2026-12-02') === 15);
    check('3日は目標5体', target('2026-12-03') === 5);
    // 達成の流れ: 目標回数までは何も出ず、達成した回だけ報酬が出て、次は出ない
    const code = 'let eventGardenProgress = { dailyDate: "", dailyDefeats: 0, dailyGoalClaimed: false };\n'
      + (growthSrc || '') + '\n'
      + todaySrc + '\n' + targetSrc + '\n' + scaleSrc + '\n' + dailySrc;
    const fns = runJsIn(ctx, code, '{ getEventGardenToday, getEventGardenDailyGoalTarget, updateEventGardenDailyGoal }');
    const today = fns.getEventGardenToday();
    const goal = fns.getEventGardenDailyGoalTarget(today);
    const compost = { berries: 0, nuts: 0, growth: 0 };
    let messages = 0;
    for (let i = 0; i < goal; i++) {
      if (fns.updateEventGardenDailyGoal(compost) !== '') messages++;
    }
    check('目標回数ちょうどで1回だけ報酬が出る', messages === 1 && compost.berries === 2 && compost.nuts === 1, `messages=${messages} berries=${compost.berries}`);
    check('達成したあとはもう報酬が出ない', fns.updateEventGardenDailyGoal(compost) === '');
    check('達成報酬はコイン200G', ctx.window.coins === 200, `coins=${ctx.window.coins}`);
    // 日付が変わればリセットされる
    const code2 = 'let eventGardenProgress = { dailyDate: "2026-01-01", dailyDefeats: 4, dailyGoalClaimed: true };\n'
      + (growthSrc || '') + '\n'
      + todaySrc + '\n' + targetSrc + '\n' + scaleSrc + '\n' + dailySrc
      + '\nupdateEventGardenDailyGoal({ berries: 0, nuts: 0, growth: 0 });\n';
    const state2 = runJsIn(ctx, code2, 'eventGardenProgress');
    check('日付が変わると討伐数が0から数え直される', state2.dailyDefeats === 1 && state2.dailyGoalClaimed === false, `defeats=${state2.dailyDefeats}`);
  }
}
{
  // セーブ・復元と旧セーブ互換
  const restoreSrc = extractFunction(eventSrc, 'function restoreEventGardenSaveState(');
  const getSrc = extractFunction(eventSrc, 'function getEventGardenSaveState(');
  check('セーブ・復元の関数が抜き出せる', !!restoreSrc && !!getSrc);
  if (restoreSrc && getSrc) {
    const ctx = { console, window: {} };
    vm.createContext(ctx);
    const code = 'let eventGardenProgress = {};\nfunction updateEventGardenQuestHud(){}\n' + restoreSrc + '\n' + getSrc;
    const fns = runJsIn(ctx, code, '{ restoreEventGardenSaveState, getEventGardenSaveState }');
    fns.restoreEventGardenSaveState({ dailyDate: '2026-12-03', dailyDefeats: 4, dailyGoalClaimed: true });
    const s = fns.getEventGardenSaveState();
    check('日替わり目標がセーブ・復元される', s.dailyDate === '2026-12-03' && s.dailyDefeats === 4 && s.dailyGoalClaimed === true);
    fns.restoreEventGardenSaveState({});
    const old = fns.getEventGardenSaveState();
    check('旧セーブ(未設定)でも復元できる', old.dailyDate === '' && old.dailyDefeats === 0 && old.dailyGoalClaimed === false);
  }
  check('save.ts の型にも日替わり目標の項目がある', saveSrc.includes('dailyDate?: string') && saveSrc.includes('dailyDefeats?: number') && saveSrc.includes('dailyGoalClaimed?: boolean'));
}

// ---------- オアシスの宝箱 ----------
console.log('--- オアシスの宝箱 ---');
check('宝箱の関数がある', /function buildEventGardenChest/.test(eventSrc) && /function spawnEventGardenChest/.test(eventSrc)
  && /function despawnEventGardenChest/.test(eventSrc) && /function openEventGardenChest/.test(eventSrc));
check('宝箱は入って20秒後に現れる', /eventGardenChestTimer = 20/.test(eventSrc));
check('宝箱は開けるか取られるかしてから45秒後にまた現れる', /eventGardenChestTimer = 45/.test(eventSrc));
check('海賊が宝箱に触れると消える', /despawnEventGardenChest\('pirate'\)/.test(eventSrc));
check('宝箱の近くでは開けるヒントが出る', eventSrc.includes("target = 'chest'") && eventSrc.includes('宝箱を開ける'));
check('Zキーで宝箱が開く', /target === 'chest'\) \{\s*\n?\s*openEventGardenChest\(\)/.test(eventSrc));
check('島を出ると宝箱の参照が消える', /eventGardenChest = null;/.test(eventSrc));
{
  // 置き場所: NPC・施設・船から離れている
  const pickSrc = extractFunction(eventSrc, 'function pickEventGardenChestPosition(');
  const chestSpotsSrc = (eventSrc.match(/const EVENT_GARDEN_CHEST_SPOTS[\s\S]*?^];/m) || [])[0] || '';
  check('宝箱の置き場所を決める関数が抜き出せる', !!(pickSrc && chestSpotsSrc));
  if (pickSrc && chestSpotsSrc) {
    const ctx = { console, Math };
    vm.createContext(ctx);
    const pick = runJsIn(ctx, chestSpotsSrc + '\n' + pickSrc, 'pickEventGardenChestPosition');
    const spots = [[3.5, 0.5], [0, 9.5], [-1.8, 9.5], [8.5, -8.5], [-8.5, -8.5], [8.5, -0.5], [-8.5, 8.5], [0, 8.2]];
    let ok = true;
    for (let i = 0; i < 50; i++) {
      const p = pick();
      const r = Math.hypot(p.x, p.z);
      if (r < 5.5 || r > 14.01) { ok = false; break; }
      if (spots.some(s => Math.hypot(p.x - s[0], p.z - s[1]) < 3.2)) { ok = false; break; }
    }
    check('宝箱はNPC・施設から離れた開けた場所に出る(50回)', ok);
    // フォールバック位置も同じ条件を満たすこと (2026/12/07: 旧 {0,-4} は半径4で条件外だった)
    const fb = pickSrc.match(/return \{ x: (-?[\d.]+), z: (-?[\d.]+) \};/);
    let fbOk = false;
    if (fb) {
      const fx = parseFloat(fb[1]); const fz = parseFloat(fb[2]);
      const fr = Math.hypot(fx, fz);
      fbOk = fr >= 5.5 && fr <= 14.01 && !spots.some(s => Math.hypot(fx - s[0], fz - s[1]) < 3.2);
    }
    check('宝箱のフォールバック位置も条件を満たす', fbOk);
  }
}
{
  // 開ける・取られる
  const scaleSrc = extractFunction(eventSrc, 'function scaleCoinForEvent(');
  const spawnBurstSrc = 'function spawnGardenBurst(){}';
  const despawnSrc = extractFunction(eventSrc, 'function despawnEventGardenChest(');
  const openSrc = extractFunction(eventSrc, 'function openEventGardenChest(');
  // 2026/12/03 追加(バグ修正の弾・I5): 宝箱も addEventGardenGrowth を呼ぶので、一緒に抜き出す
  const growthSrc = extractFunction(eventSrc, 'function addEventGardenGrowth(');
  check('宝箱の開閉関数が抜き出せる', !!(scaleSrc && despawnSrc && openSrc));
  if (scaleSrc && despawnSrc && openSrc) {
    const compost = { berries: 0, nuts: 0, growth: 0 };
    const toasts = [];
    const harvestCalls = [];
    const ctx = {
      console, Math: fixedMath,
      window: {
        getCompostSaveState: () => ({ ...compost }),
        restoreCompostSaveState: (s) => { compost.berries = s.berries; compost.nuts = s.nuts; compost.growth = s.growth; },
        coins: 0, updateCurrencyUI() {}, saveGame() {}, showToast: (m) => toasts.push(m),
        grantFieldHarvest: (kind, n) => { harvestCalls.push([kind, n]); },
        SFX: { chest() {} },
      },
    };
    vm.createContext(ctx);
    const code = 'let eventGardenChest = { visible: true, position: { x: 1, z: 2 }, userData: {} };\nlet eventGardenChestTimer = 0;\n'
      + (growthSrc || '') + '\n'
      + scaleSrc + '\n' + spawnBurstSrc + '\n' + despawnSrc + '\n' + openSrc
      + '\nopenEventGardenChest();\n';
    const afterOpen = runJsIn(ctx, code, '{ visible: eventGardenChest.visible, timer: eventGardenChestTimer }');
    check('宝箱を開けるとコイン100G・野いちご+2・木の実+1がもらえる', ctx.window.coins === 100 && compost.berries === 2 && compost.nuts === 1, `coins=${ctx.window.coins} berries=${compost.berries} nuts=${compost.nuts}`);
    check('宝箱を開けると宝箱が消えて45秒後にまた現れる', afterOpen.visible === false && afterOpen.timer === 45, `visible=${afterOpen.visible} timer=${afterOpen.timer}`);
    check('宝箱を開けたトーストが出る', toasts.some(t => t.includes('宝箱を開けた')));
    // 取られる場合
    const ctx2 = {
      console, Math: fixedMath,
      window: { showToast: (m) => toasts.push(m) },
    };
    vm.createContext(ctx2);
    const code2 = 'let eventGardenChest = { visible: true, position: { x: 1, z: 2 }, userData: {} };\nlet eventGardenChestTimer = 0;\n'
      + scaleSrc + '\n' + spawnBurstSrc + '\n' + despawnSrc
      + '\ndespawnEventGardenChest(\'pirate\');\n';
    const afterPirate = runJsIn(ctx2, code2, '{ visible: eventGardenChest.visible, timer: eventGardenChestTimer }');
    check('海賊に取られると宝箱が消えてトーストが出る', afterPirate.visible === false && afterPirate.timer === 45 && toasts.some(t => t.includes('取られた')));
  }
}

// ---------- イベントステージの見せ方 ----------
console.log('--- イベントステージの見せ方 ---');
check('未解放のカードは説明と解放条件だけが見える(敵名なし)', /event\.desc\}<br>🔒/.test(stageSrc) && !stageSrc.includes('出現: ${event.enemies}'));
check('未解放のカードでも解放条件が見える', stageSrc.includes('getEventStageUnlockHint(event.no)'));
check('未解放のカードにインラインの style が無い(CSSの直書きなし)', !/style=/.test(stageSrc.match(/card\.innerHTML = unlocked[\s\S]*?`;/g)?.[0] || ''));
check('解放通知の関数がある', /function checkEventStageUnlockNotice/.test(stageSrc));
check('解放通知は島に戻ったときに呼ばれる', stageSrc.includes('checkEventStageUnlockNotice();'));
check('解放通知は初回は黙って見たことにする', stageSrc.includes('eventUnlockNoticeReady'));
check('解放通知は会話・メニュー中は待つ', /checkEventStageUnlockNotice[\s\S]{0,900}dialogueOpen[\s\S]{0,200}isIslandMenuOpen/.test(stageSrc));
{
  // 解放通知を vm で動かす
  const noticeSrc = extractFunction(stageSrc, 'function checkEventStageUnlockNotice(');
  check('解放通知の関数が抜き出せる', !!noticeSrc);
  if (noticeSrc) {
    const makeCtx = (flags, unlockedNos) => {
      const toasts = [];
      const dialogues = [];
      const ctx = {
        console,
        storyFlags: flags,
        islandOverlayOpen: true,
        dialogueOpen: false,
        isIslandMenuOpen: () => false,
        isEventStageUnlocked: (no) => unlockedNos.includes(no),
        showToast: (m) => toasts.push(m),
        showDialogueOnce: (key, lines) => { dialogues.push({ key, lines }); },
        saveGame: () => {},
        refreshEventTabLoginBadge: () => {},
        setTimeout: (fn) => { fn(); return 0; },
      };
      vm.createContext(ctx);
      return { ctx, toasts, dialogues };
    };
    const preamble = 'const EVENT_STAGE_NUMBERS = [101, 102, 103, 104];\n'
      + 'const EVENT_STAGE_NAMES = { 101: "カビた難破船", 102: "忘れられた倉庫", 103: "おかし工房の市場", 104: "星くず宇宙ステーション" };\n'
      + 'let eventUnlockNoticeWatchId = null;\n';
    // 抜き出した island-stage.ts の関数は TS なので runJsIn で変換して動かす
    const run = (t) => runJsIn(t.ctx, preamble + noticeSrc + '\ncheckEventStageUnlockNotice();\n', '1');
    const t1 = makeCtx({}, [101]);
    run(t1);
    check('初回はすでに解放済みのステージを黙って見たことにする', t1.ctx.storyFlags.seenEventUnlock101 === true
      && t1.ctx.storyFlags.eventUnlockNoticeReady === true && t1.toasts.length === 0 && t1.dialogues.length === 0);
    const t2 = makeCtx({ eventUnlockNoticeReady: true, seenEventUnlock101: true }, [101, 103]);
    run(t2);
    check('新しく解放されたステージを知らせる', t2.toasts.some(x => x.includes('おかし工房の市場'))
      && t2.dialogues.length === 1 && t2.dialogues[0].lines.some(l => l.name === 'タケオ'));
    check('新しく解放されたステージにバッジ待ちが立つ', t2.ctx.storyFlags.eventUnlockBadgePending === true
      && t2.ctx.storyFlags.seenEventUnlock103 === true);
    const t3 = makeCtx({ eventUnlockNoticeReady: true, seenEventUnlock101: true, seenEventUnlock103: true }, [101, 103]);
    run(t3);
    check('解放が無ければ何も出ない', t3.toasts.length === 0 && t3.dialogues.length === 0);
  }
}
{
  // NEWバッジ: ログインボーナスと解放通知の両方で出す
  const badgeSrc = extractFunction(stageSrc, 'function refreshEventTabLoginBadge(');
  check('バッジ更新の関数が抜き出せる', !!badgeSrc);
  if (badgeSrc) {
    const run = (flags, claimed) => {
      const badge = { style: { display: 'none' } };
      const ctx = {
        console,
        document: { getElementById: () => badge },
        loginBonusClaimedDays: claimed,
        storyFlags: flags,
      };
      vm.createContext(ctx);
      // 抜き出した関数は TS なので runJsIn で変換して動かす
      runJsIn(ctx, badgeSrc + '\nrefreshEventTabLoginBadge();\n', '1');
      return badge.style.display;
    };
    check('解放通知があるとバッジが出る', run({ eventUnlockBadgePending: true }, 0) === 'inline-block');
    check('7日目を受け取っていないとバッジは出ない', run({}, 0) === 'none');
    check('7日目を受け取ってタブを開いていないとバッジが出る', run({}, 7) === 'inline-block');
    check('7日目を受け取ってタブを開いたあとは解放通知が無ければバッジは消える', run({ seenEventTabAfterLogin7: true }, 7) === 'none');
    check('両方の条件があるときもバッジは1つだけ出る', run({ eventUnlockBadgePending: true }, 7) === 'inline-block');
  }
  check('タブを開いたら解放通知のバッジも消える', /eventUnlockBadgePending = false/.test(stageSrc));
}

// ---------- 既存の仕組みが残っている ----------
console.log('--- 既存の仕組みが残っている ---');
check('海賊: 4つの気質と3段階の動きが残っている', /archetype = Math\.abs\(f\.seed\) % 4/.test(eventSrc)
  && /f\.m === 0[\s\S]*?f\.m === 1[\s\S]*?f\.m === 2/.test(eventSrc));
check('海賊: 5種の隊形が残っている', /EVENT_GARDEN_FORMATIONS/.test(eventSrc) && ['ring', 'wedge', 'flank', 'stagger', 'ambush'].every(n => eventSrc.includes(`name: '${n}'`)));
check('海賊: 3種類と再出現のたびの抽選が残っている', /f\.kind = kindRoll === 7 \? 1 : kindRoll === 3 \? 2 : 0/.test(eventSrc));
check('海賊: 連携(回り込み)が残っている', /coordinatingLeader/.test(eventSrc) && /flanker\.m = 3/.test(eventSrc));
check('海賊: 7.5秒後の再スポーンが残っている', /f\.t = 7\.5/.test(eventSrc));
check('海賊: 討伐マイルストーン5・15・30・50が残っている', [5, 15, 30, 50].every(n => eventSrc.includes(`count: ${n},`)));
check('海賊: 船長の影(来訪時から出現・HP3・再戦)が残っている', /group\.visible = true;/.test(eventSrc) && /eventGardenBossHp = 3/.test(eventSrc) && !/EVENT_GARDEN_BOSS_REMATCH_KILLS/.test(eventSrc));
check('海賊: レアのやさい・船長の影の収穫物が残っている', eventSrc.includes("grantFieldHarvest('vegetable', 1)") && eventSrc.includes("grantFieldHarvest('vegetable', firstClear ? 2 : 1)"));
check('海賊: 再戦カウンターのセーブ・復元が残っている', eventSrc.includes('killsSinceBoss'));
check('イベント: 解放条件は相当ステージのクリア＋クリア済み保護 (2026/12/06 付け直し)', stageSrc.includes('cleared(9)') && stageSrc.includes('cleared(11)') && stageSrc.includes('cleared(8)') && stageSrc.includes('cleared(12)') && !stageSrc.includes("chests.has('stage6-tide-niche-chest')") && !stageSrc.includes("chests.has('stage3-f1-fruit-parlor')"));
check('イベント: ログインボーナス7日目のバッジの仕組みが残っている', /claimed7 && !seen/.test(stageSrc) && stageSrc.includes('seenEventTabAfterLogin7'));
check('イベント: ジオラマは詳細で表示される(カードをタップしたとき)', stageSrc.includes('getStagePreviewDioramaUrl(stageNo)'));
check('やらなかったもの: ボーナスタイム・波システム・突進のリスク・海賊の巣は無い',
  !/bonusTime|BONUS_TIME/.test(eventSrc) && !/waveSystem|EVENT_GARDEN_WAVE/.test(eventSrc) && !/pirateNest|PIRATE_NEST/.test(eventSrc));

// ---------- テストのチェーン ----------
console.log('--- テストのチェーン ---');
check('npm test のチェーンに新しいテストが追加されている', packageJson.includes('test_pirate_event_visibility.js'));

console.log(`\n海賊の要素増やし・イベントステージの見せ方のテスト: ${failed === 0 ? 'all passed' : failed + ' failed'}`);
process.exitCode = failed ? 1 : 0;
