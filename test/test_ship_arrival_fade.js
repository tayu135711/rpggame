/*
  船の到着遷移 (上陸・帰港・海域ゲート) のフェード解除の回帰テスト (2026/12/06 追加)

  実機報告「船で島に到着した時に画面が黒くなる」の修正を固定する。
  原因: sailLandAtPort が暗転 (sailFadeToBlack) のあとフェードを戻しておらず、
  #opening-fade (既定 opacity:1) が残って黒画面のまま固まっていた。

  到着遷移の仕様として次を検証する:
  - 上陸・帰港・ゲート通過のいずれでも、遷移後に暗転が必ず解除される
  - setupFn 等が例外を投げても解除される (finally 保証)
  - rAF が回らない環境でも保険タイマーで解除される
  - 古いフェードアウトの後始末が新しいフェードインを打ち消さない
  - 入場処理の順序 (発見登録 → prepare → commit → 航行終了 → 食事消費 →
    setup → 島オーバーレイを閉じる) が従来どおり
  実行方法: node test/test_ship_arrival_fade.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const paren = src.indexOf('(', start);
  let pDepth = 0, closeParen = -1;
  for (let i = paren; i < src.length; i++) {
    if (src[i] === '(') pDepth++;
    else if (src[i] === ')') { pDepth--; if (pDepth === 0) { closeParen = i; break; } }
  }
  if (closeParen < 0) throw new Error('unbalanced parens: ' + name);
  const candidates = [];
  for (let i = closeParen + 1; i < src.length && candidates.length < 5; i++) {
    if (src[i] === '{') candidates.push(i);
  }
  for (const brace of candidates) {
    let depth = 0, end = -1;
    for (let i = brace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) continue;
    const slice = src.slice(start, end + 1);
    try {
      const code = transformSync('extract.ts', slice);
      if (!code.errors.length && code.code.includes('function ' + name)) return slice;
    } catch (e) { /* 次の候補へ */ }
  }
  throw new Error('body not found: ' + name);
}
function extractConst(src, marker, endMarker) {
  const start = src.indexOf(marker);
  if (start < 0) throw new Error('const not found: ' + marker);
  const end = src.indexOf(endMarker, start);
  if (end < 0) throw new Error('end marker not found: ' + marker);
  return src.slice(start, end + endMarker.length);
}

/* ---------- 偽DOM・偽タイマーの環境 ---------- */
function makeEnv(opts = {}) {
  const calls = [];
  const fadeEl = {
    style: {},
    offsetHeight: 100,
    classList: {
      set: new Set(['hidden']),
      add(c) { this.set.add(c); },
      remove(c) { this.set.delete(c); },
      contains(c) { return this.set.has(c); },
    },
  };
  let now = 0;
  const timers = [];
  const rafQueue = [];
  const globals = {
    console, Math, performance: { now: () => now },
    document: { getElementById: (id) => (id === 'opening-fade' ? fadeEl : null) },
    setTimeout: (fn, ms) => { timers.push({ fn, at: now + (ms || 0) }); return timers.length; },
    requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length; },
    window: {},
    // 航行の状態 (sailing.ts のモジュール変数の代わり)
    sailingActive: true,
    sailTransitioning: false,
    // 海上戦闘の状態 (帰港のガードが参照する)
    seaBattlePending: false,
    seaBattleActive: false,
    sailCurrentAreaId: 1,
    sailHeading: 0, sailCamYaw: 0, sailTurnVel: 0,
    sailInputVecX: 0, sailInputVecZ: 0, sailSpeed: 0,
    sailPromptTarget: null, sailDeclinedKey: null, sailGateCooldownUntil: 0,
    // 2026/12/11 追加: 甲羅の島の歩行中は帰港を止める判定 (sailReturnToPort) 用スタブ
    sailTurtleWalkActive: false,
    // 2026/12/26追加(周CJ): 引き上げ中は帰港しない判定用スタブ
    sailSalvageOpen: false,
    sailChartTarget: null,
    // 2026/12/08 追加: 船体ダメージ (港で修理) のスタブ
    SAIL_HULL_MAX: 100,
    sailHullHp: 100,
    sailApplyHullDamageVisual: () => { calls.push('hullVisual'); },
    sailVisitedPorts: new Set(),
    isSailPortVisited: (no) => globals.sailVisitedPorts.has(no),
    // 2026/12/07 追加: 上陸の門 (順次解放) の判定用スタブ
    STAGES: [{ no: 1, name: 'ケーキのしま', unlocked: true }],
    SAIL_PORTS: [{ stageNo: 1, name: 'ケーキのしま' }],
    isStageCleared: () => false,
    // 依存関数のスタブ (呼び出し順を記録する)
    sailBoat: () => ({ position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } } }),
    sailApplyAreaVisibility: () => { calls.push('applyAreaVisibility'); if (opts.throwInApplyArea) throw new Error('applyArea boom'); },
    sailSnapCameraToFrame: () => { calls.push('snapCamera'); },
    // 2026/12/09 追加(会話選択肢の拡大): ゲート通過時の新海域会話。フェード検証の
    // 対象外なので、抽出バンドルに無い関数の呼び出し先として空スタブを置く
    sailMaybeShowNewAreaDialogue: () => {},
    sailAreaById: (id) => ({ id, name: '海域' + id }),
    sailCancelSeaFishing: () => { calls.push('cancelSeaFishing'); },
    endSailingMode: (restore) => {
      calls.push('endSailingMode:' + restore);
      globals.sailingActive = false;
      globals.sailTransitioning = false;
      if (opts.throwInEndSailing) throw new Error('endSailing boom');
    },
    markSailPortVisited: (no) => { calls.push('markVisited:' + no); },
    // 2026/12/10 追加: 海図の段階開示 (ゲート通過時の呼び出し先スタブ)
    sailMarkAreaRevealed: (id) => { calls.push('markRevealed:' + id); },
    saveGame: () => { calls.push('saveGame'); },
    showToast: (msg) => { calls.push('toast:' + msg); },
    closeIslandOverlay: () => { calls.push('closeIslandOverlay'); },
  };
  globals.window.prepareStageEntryDeparture = () => { calls.push('prepare'); return opts.prepareOk !== false; };
  globals.window.commitStageEntryDeparture = (arg) => { calls.push('commit:' + arg.kind + ':' + arg.stageNo); };
  globals.window.consumeActiveMeal = () => { calls.push('consumeMeal'); };
  globals.window.setupStage1 = () => { calls.push('setupStage1'); if (opts.throwInSetup) throw new Error('setup boom'); };
  globals.window.setupEventStageGarden = () => { calls.push('setupGarden'); if (opts.throwInSetup) throw new Error('setup boom'); };
  globals.sailPlayAreaBgm = () => { calls.push('areaBgm'); };

  const bundle = [
    extractConst(sailing, 'let sailFadeSeq', ';'),
    // 2026/12/16 追随(モーション点検ループ27): 遷移待ちが保留タイマー経由に
    // なったため抽出対象へ追加。vm環境では scheduleHeldTimeout が無いので
    // 従来の setTimeout へ落ち、待ち時間・順序の検証はそのまま成り立つ
    extractFunction(sailing, 'sailScheduleTransition'),
    extractFunction(sailing, 'sailFadeEl'),
    extractFunction(sailing, 'sailFadeToBlack'),
    extractFunction(sailing, 'sailFadeFromBlack'),
    extractFunction(sailing, 'sailReturnToPort'),
    extractFunction(sailing, 'sailMaybeShowNewAreaDialogue'),
    extractFunction(sailing, 'sailTravelThroughGate'),
    extractFunction(sailing, 'sailResolveSetupFn'),
    extractFunction(sailing, 'sailIsStageUnlocked'),
    extractFunction(sailing, 'sailIsPortLandable'),
    extractFunction(sailing, 'sailStageNameOf'),
    extractFunction(sailing, 'sailLockedPortReason'),
    extractFunction(sailing, 'sailPortByStage'),
    extractFunction(sailing, 'sailLandAtPort'),
    // 2026/12/09 追加: ゲート通過時の新海域あいさつ(会話選択肢の拡大で追加された呼び出し先)
    extractFunction(sailing, 'sailMaybeShowNewAreaDialogue'),
  ].join('\n');
  const ctx = vm.createContext(globals);
  const code = transformSync('bundle.ts', bundle);
  if (code.errors.length) throw new Error(code.errors.map((e) => e.message).join('\n'));
  vm.runInContext(code.code, ctx, { filename: 'bundle.ts' });

  function flushRaf() {
    const q = rafQueue.splice(0, rafQueue.length);
    q.forEach((fn) => fn(now));
  }
  function runTimers(upToMs) {
    const limit = now + upToMs;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const idx = timers.findIndex((t) => t.at <= limit);
      if (idx < 0) break;
      const [t] = timers.splice(idx, 1);
      now = Math.max(now, t.at);
      t.fn();
    }
    now = limit;
  }
  return { ctx, globals, fadeEl, calls, flushRaf, runTimers, rafQueue };
}
const isOpaque = (env) => !env.fadeEl.classList.contains('hidden');
const isClear = (env) => env.fadeEl.classList.contains('hidden');

/* ---------- 1. フェードの基本動作 ---------- */
{
  const env = makeEnv();
  env.ctx.sailFadeToBlack(350);
  env.flushRaf();
  check('fadeToBlack: rAF後に不透明 (黒) になる', isOpaque(env));
  env.ctx.sailFadeFromBlack(450);
  env.flushRaf();
  check('fadeFromBlack: rAF後に透明へ戻る', isClear(env));
}
{
  // rAF が一切回らない環境でも保険タイマーで解除される
  const env = makeEnv();
  env.ctx.sailFadeToBlack(350);
  // rAF を回さないまま fadeFromBlack
  env.ctx.sailFadeFromBlack(450);
  check('rAF停止中: 保険タイマー前はまだ不透明', isOpaque(env));
  env.runTimers(450 + 250);
  check('rAF停止中: 保険タイマーで透明へ戻る', isClear(env));
}
{
  // フェードアウト開始直後に新しいフェードインが始まったら、古い後始末は無効
  const env = makeEnv();
  env.ctx.sailFadeToBlack(350);
  env.flushRaf();
  env.ctx.sailFadeFromBlack(450); // rAF と保険タイマーが仕掛かる
  env.ctx.sailFadeToBlack(350);   // 新しい暗転が始まる
  env.flushRaf();                 // 古い rAF も新しい rAF も発火
  env.runTimers(1000);            // 古い保険タイマーも発火
  check('世代ガード: 新しい暗転が古い解除で消えない', isOpaque(env));
}

/* ---------- 2. 上陸 (ステージ島) ---------- */
{
  const env = makeEnv();
  env.ctx.sailLandAtPort({ stageNo: 1, name: 'ケーキのしま' });
  env.flushRaf();
  check('上陸: 暗転が始まる', isOpaque(env));
  env.runTimers(560);
  env.flushRaf();
  const order = env.calls.join('>');
  check('上陸: 入場処理の順序が従来どおり',
    order.startsWith('markVisited:1>saveGame>prepare>commit:main:1>endSailingMode:false>consumeMeal>setupStage1>closeIslandOverlay'),
    order);
  check('上陸: 遷移後に暗転が解除される (黒画面バグの回帰)', isClear(env));
  check('上陸: 航行が終了している', env.globals.sailingActive === false);
}
{
  // setupFn が例外を投げても暗転は解除される
  const env = makeEnv({ throwInSetup: true });
  env.ctx.sailLandAtPort({ stageNo: 1, name: 'ケーキのしま' });
  env.flushRaf();
  let threw = false;
  try { env.runTimers(560); } catch (e) { threw = true; }
  env.flushRaf();
  check('上陸(例外時): 例外は伝播するが暗転は解除される', threw && isClear(env));
  env.runTimers(1000);
  check('上陸(例外時): 保険タイマー後も透明のまま', isClear(env));
}
{
  // 胃袋が空などで prepare が止めたら、暗転自体が始まらない
  const env = makeEnv({ prepareOk: false });
  env.ctx.sailLandAtPort({ stageNo: 1, name: 'ケーキのしま' });
  env.flushRaf();
  env.runTimers(2000);
  check('上陸(入場不可): 暗転せず航行が続く',
    isClear(env) && env.globals.sailingActive === true && !env.calls.some((c) => c.startsWith('commit')));
}
{
  // 2026/12/07 オアシス削除: 99 は港として存在しないため入場は確定しない
  const env = makeEnv();
  env.ctx.sailLandAtPort({ stageNo: 99, name: '実りのオアシス' });
  env.flushRaf();
  env.runTimers(560);
  env.flushRaf();
  check('上陸(削除済み99): 入場が確定せず暗転も残らない',
    !env.calls.some((c) => c.startsWith('commit')) && !env.calls.includes('setupGarden') && isClear(env),
    env.calls.join('>'));
}

/* ---------- 3. 帰港 ---------- */
{
  const env = makeEnv();
  env.ctx.sailReturnToPort();
  env.flushRaf();
  env.runTimers(380);
  env.flushRaf();
  check('帰港: 暗転が解除され主人公復帰つきで航行終了',
    isClear(env) && env.calls.includes('endSailingMode:true') && env.calls.includes('toast:港にもどった'));
}
{
  const env = makeEnv({ throwInEndSailing: true });
  env.ctx.sailReturnToPort();
  env.flushRaf();
  let threw = false;
  try { env.runTimers(380); } catch (e) { threw = true; }
  env.flushRaf();
  check('帰港(例外時): 暗転は解除される', threw && isClear(env));
}

/* ---------- 4. 海域ゲート通過 ---------- */
{
  const env = makeEnv();
  env.ctx.sailTravelThroughGate({ toAreaId: 2, spawnX: 882, spawnZ: -24, spawnHeading: Math.PI / 2 });
  env.flushRaf();
  env.runTimers(380);
  env.flushRaf();
  check('ゲート: 海域が切り替わり暗転が解除され遷移フラグが戻る',
    env.globals.sailCurrentAreaId === 2 && isClear(env) && env.globals.sailTransitioning === false);
  check('ゲート: 新海域の既読フラグ保存が走る(あいさつ会話の前提)',
    env.calls.includes('saveGame'));
}
{
  const env = makeEnv({ throwInApplyArea: true });
  env.ctx.sailTravelThroughGate({ toAreaId: 2, spawnX: 882, spawnZ: -24, spawnHeading: Math.PI / 2 });
  env.flushRaf();
  let threw = false;
  try { env.runTimers(380); } catch (e) { threw = true; }
  env.flushRaf();
  check('ゲート(例外時): 暗転が解除され遷移フラグが戻る',
    threw && isClear(env) && env.globals.sailTransitioning === false);
}

/* ---------- 5. 配線の静的チェック (削除事故の防止) ---------- */
{
  const land = extractFunction(sailing, 'sailLandAtPort');
  check('配線: sailLandAtPort が finally で sailFadeFromBlack を呼ぶ',
    land.includes('finally') && land.includes('sailFadeFromBlack'));
  const ret = extractFunction(sailing, 'sailReturnToPort');
  check('配線: sailReturnToPort が finally で sailFadeFromBlack を呼ぶ',
    ret.includes('finally') && ret.includes('sailFadeFromBlack'));
  const gate = extractFunction(sailing, 'sailTravelThroughGate');
  check('配線: sailTravelThroughGate が finally で sailFadeFromBlack を呼ぶ',
    gate.includes('finally') && gate.includes('sailFadeFromBlack'));
  const fromBlack = extractFunction(sailing, 'sailFadeFromBlack');
  check('配線: sailFadeFromBlack に保険タイマーがある',
    fromBlack.includes('setTimeout') && fromBlack.includes('sailFadeSeq'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
