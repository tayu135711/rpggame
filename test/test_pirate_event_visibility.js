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
const sailingSrcVis = fs.readFileSync(path.join(__dirname, '..', 'js', 'sailing.ts'), 'utf8');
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
console.log('--- オアシス削除: 逃げる海賊・日替わり目標・宝箱は無い (2026/12/07) ---');
check('オアシスの海賊出現・撃破の仕組みは削除されている',
  !/spawnEventGardenFoe|defeatEventGardenFoe|flees/.test(eventSrc));
check('日替わりの討伐目標は削除されている',
  !/updateEventGardenDailyGoal|dailyGoalClaimed|getEventGardenDailyGoalTarget/.test(eventSrc));
check('オアシスの宝箱は削除されている',
  !/eventGardenChest|spawnEventGardenChest/.test(eventSrc));
check('save.ts の型に日替わり目標の項目が無い', !/dailyGoalClaimed/.test(saveSrc));
check('海賊は海の敵船に移設されている', sailingSrcVis.includes('SAIL_PIRATE_TYPE_IDX'));
{
  const restoreSrc = extractFunction(eventSrc, 'function restoreEventGardenSaveState(');
  const getSrc = extractFunction(eventSrc, 'function getEventGardenSaveState(');
  check('セーブ・復元の関数が抜き出せる', !!restoreSrc && !!getSrc);
  if (restoreSrc && getSrc) {
    const ctx = { console, window: {} };
    // 2026/12/16 追随: 本体が performance/window を参照するため不足分を補う
    if (!ctx.performance) ctx.performance = performance;
    if (!ctx.window) ctx.window = ctx;
    if (!ctx.setTimeout) ctx.setTimeout = setTimeout;
    if (!ctx.clearTimeout) ctx.clearTimeout = clearTimeout;
    vm.createContext(ctx);
    const code = 'let eventGardenProgress = {};\n' + restoreSrc + '\n' + getSrc;
    const fns = runJsIn(ctx, code, '{ restoreEventGardenSaveState, getEventGardenSaveState }');
    fns.restoreEventGardenSaveState({ dailyDate: '2026-12-06', dailyDefeats: 7, dailyGoalClaimed: true, wreckClears: 2 });
    check('旧セーブの日替わり項目は捨てられ、章の記録は残る',
      fns.getEventGardenSaveState().dailyGoalClaimed === undefined && fns.getEventGardenSaveState().wreckClears === 2);
    fns.restoreEventGardenSaveState({});
    check('旧セーブ(未設定)でも復元できる', fns.getEventGardenSaveState().wreckClears === 0);
  }
}

console.log('--- イベントステージの見せ方 ---');
check('未解放のカードは？？？と解放条件だけが見える(実名・説明・敵名なし)', stageSrc.includes('<div class="stage-item-text">？？？</div><small>🔒 ${getEventStageUnlockHint(event.no)}</small>') && !stageSrc.includes('出現: ${event.enemies}'));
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
    const makeCtx = (flags, unlockedNos, partyMembers = []) => {
      const toasts = [];
      const dialogues = [];
      const ctx = {
        console,
        // 2026/12/16: checkEventStageUnlockNotice が縦持ちゲート中は待つようになり
        // window.isPortraitOrientationBlocked を参照するため、ブラウザ同様に window を
        // 渡す。横向き（ブロックされていない）状態として false を返す（モック不足の修正）。
        window: { isPortraitOrientationBlocked: () => false },
        storyFlags: flags,
        party: partyMembers,
        stageSelectOpen: false,
        islandOverlayOpen: true,
        dialogueOpen: false,
        isIslandMenuOpen: () => false,
        isEventStageUnlocked: (no) => unlockedNos.includes(no),
        showToast: (m) => toasts.push(m),
        showDialogueOnce: (key, lines) => { dialogues.push({ key, lines }); },
        saveGame: () => {},
        refreshEventTabLoginBadge: () => {},
        setTimeout: (fn) => { fn(); return 0; },
        window: {}, // 2026/12/16 追随(loop17): 縦持ち判定 window.isPortraitOrientationBlocked?.() を読むようになった
      };
      // 2026/12/16 追随: 本体が performance/window を参照するため不足分を補う
      if (!ctx.performance) ctx.performance = performance;
      if (!ctx.window) ctx.window = ctx;
      if (!ctx.setTimeout) ctx.setTimeout = setTimeout;
      if (!ctx.clearTimeout) ctx.clearTimeout = clearTimeout;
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
    const t4 = makeCtx({ eventUnlockNoticeReady: true, seenTakeoCurseAftermath: true }, [101]);
    run(t4);
    check('タケオ不在時はシステム案内だけになる', t4.dialogues.length === 0
      && t4.toasts.some(x => x.includes('カビた難破船') && x.includes('解放された'))
      && t4.ctx.storyFlags.eventUnlockBadgePending === true
      && t4.ctx.storyFlags.seenEventUnlock101 === true);
    const t5 = makeCtx({ eventUnlockNoticeReady: true, seenTakeoCurseAftermath: true }, [101], [{ name: 'タケオ', isTakeoAlly: true }]);
    run(t5);
    check('タケオがパーティにいる場合はタケオの案内になる', t5.dialogues.length === 1
      && t5.dialogues[0].lines.some(l => l.name === 'タケオ' && l.voice === 'takeo_062'));
    check('ステージ選択中は解放案内を割り込ませない', /stageSelectOpen[\s\S]{0,120}setTimeout\(tick, 500\)/.test(noticeSrc));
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
      // 2026/12/16 追随: 本体が performance/window を参照するため不足分を補う
      if (!ctx.performance) ctx.performance = performance;
      if (!ctx.window) ctx.window = ctx;
      if (!ctx.setTimeout) ctx.setTimeout = setTimeout;
      if (!ctx.clearTimeout) ctx.clearTimeout = clearTimeout;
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
check('海賊: オアシスの気質・隊形・連携の仕組みは削除されている (2026/12/07)',
  !/EVENT_GARDEN_FORMATIONS|coordinatingLeader|archetype = Math\.abs/.test(eventSrc));
check('海賊: 討伐マイルストーンと船長の影は削除されている',
  !eventSrc.includes('PIRATE_MILESTONES') && !/eventGardenBossHp = 3/.test(eventSrc));
check('海賊: 報酬はイベント章の報酬に残っている',
  eventSrc.includes('grantEventChapterRewards') && eventSrc.includes('berries: 6, nuts: 5'));
check('海賊: 再戦カウンターはセーブ項目から外れている', !eventSrc.includes('killsSinceBoss: Math.max'));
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
