/*
  戦闘まわりのタイマー・画面の持ち越しに関する回帰テスト (2026/11/26 追加)

  見つかった問題と、このテストで守るもの:
   ・battle-commands.ts のステージ16の勝利処理に `}), 900);` が二重にあり、構文エラーで読み込めなかった
   ・ゲームオーバー画面を閉じる処理が style.opacity='0' を書き込み、次のゲームオーバーが画面に出なくなる
   ・戦闘がほかの経路で終わると、ゲームオーバー画面が出たまま残り、次の戦闘の開始時に一瞬見える
   ・リザルト・逃走後の戦闘終了・ボスの吹き出しの消去が、戦闘スコープ外の生 setTimeout だった
   ・島を出るとき、店紹介の待ちタイマーが残る
   ・第2形態が、いまの戦闘に属さない敵で誤発動しうる
*/
const fs = require('fs');
const path = require('path');
const { transformSync } = require('rolldown/experimental');
const { loadActualFunction } = require('./actual_logic_loader');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
function fnSource(src, name) {
  const s = src.indexOf(`function ${name}`);
  if (s < 0) return '';
  const next = src.indexOf('\n}\n', s);
  return src.slice(s, next + 3);
}

console.log('\n[js/*.ts がすべて構文エラー無く読み込める]');
{
  const bad = [];
  for (const f of fs.readdirSync(path.join(root, 'js')).filter(f => f.endsWith('.ts'))) {
    const r = transformSync(path.join(root, 'js', f), read(`js/${f}`));
    if (r.errors && r.errors.length) bad.push(f);
  }
  check('構文エラーのファイルが無い', bad.length === 0, bad.join(', '));
}

console.log('\n[ゲームオーバー画面の閉じ方]');
{
  const makeEl = () => {
    const classes = new Set(['show']);
    const el = {
      offsetWidth: 0,
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
      style: {
        removeProperty(name) { delete this[name.replace(/-([a-z])/g, (_, c) => c.toUpperCase())]; },
      },
      classes,
    };
    return el;
  };
  const el = makeEl();
  // 以前の不具合で、インラインの opacity が残ってしまった状態から始める
  el.style.opacity = '0';
  el.style.pointerEvents = 'none';
  const doc = { getElementById: (id) => (id === 'game-over-overlay' ? el : null) };
  const hide = loadActualFunction('js/battle-ui.ts', 'hideGameOverOverlay', { document: doc });
  hide.invoke();
  check('.show が外れる', !el.classes.has('show'));
  check('インラインの opacity / pointer-events を残さない(次のゲームオーバーが .show で表示できる)', !('opacity' in el.style) && !('pointerEvents' in el.style));
  check('即時に消した場合、transition の上書きを残さない', !('transition' in el.style));
  const el2 = makeEl();
  const hide2 = loadActualFunction('js/battle-ui.ts', 'hideGameOverOverlay', { document: { getElementById: () => el2 } });
  hide2.invoke(false);
  check('フェード指定(false)でも .show だけが外れ、インラインの指定は書き込まれない', !el2.classes.has('show') && !('opacity' in el2.style) && !('transition' in el2.style));
  const ui = read('js/battle-ui.ts');
  check('hideGameOverOverlay は opacity を直接書き込まない', !/style\.opacity\s*=/.test(fnSource(ui, 'hideGameOverOverlay')));
  const end = fnSource(ui, 'endBattle');
  check('endBattle が、待機中のゲームオーバー演出も片付ける', /gameOverReturnTimeout !== null[\s\S]{0,200}hideGameOverOverlay\(\)/.test(end));
  check('endBattle の冒頭付近で hideBossSpeech を呼ぶ(既存テストとの整合)', /function endBattle\(\): void \{[\s\S]{0,200}window\.hideBossSpeech\(\)/.test(ui));
}

console.log('\n[戦闘スコープ外の生タイマーが残っていない]');
{
  const cmd = read('js/battle-commands.ts');
  check('勝利後のリザルト(showPostBattlePopups)を生 setTimeout で予約していない', !/\bsetTimeout\(\s*\(\)\s*=>\s*showPostBattlePopups/.test(cmd));
  // 2026/12/16 追随(loop13): 逃走終了は生タイマー/battleScopedTimeout の直接予約から、
  // 仮想時計基準の wait(FLEE_MOTION_MS/1.15) へ。wait は setBattleTimeout 経由なので
  // 戦闘スコープのまま(戦闘終了で消え、倍速・スローにも追随する)。
  // 2026/12/24追随(周P): フィールド敵全員の引き離し準備が増えたため範囲を広げる
  const flee = cmd.slice(cmd.indexOf('const fledEnemy = e;'), cmd.indexOf('const fledEnemy = e;') + 700);
  check('逃走成功後の戦闘終了が戦闘スコープのタイマー',
    /await wait\(fleeMotionMs \/ 1\.15\)/.test(flee) && !/\bsetTimeout\(/.test(flee)
    && /function wait\(ms: number\): Promise<void> \{[\s\S]{0,300}setBattleTimeout\(done,/.test(read('js/battle-ui.ts')));
  // loop36追随: バナー削除は縦持ち保留+世代へ(戦闘スコープ外でも世代で
  // 次の表示を消さず、開始時の消去も残る)。解放反映は戦闘終了後も実行
  // される性質を保ったまま、開始遅延だけ縦持ち保留へ寄せた。
  check('ステージクリアバナーを消すタイマーが縦持ち保留+世代ガード',
    /bannerHeld\(hideBannerIfCurrent, 2700\)/.test(cmd) && /el\.dataset\.clearBannerSeq === bannerSeq/.test(cmd));
  check('ステージ解放の反映は、戦闘が先に終わっても実行されるよう保留タイマーのまま',
    /scheduleUnlockNotice\(\(\) => \{\s*\/\/ 2026\/09\/11 修正\(バグ\): どうぐや/.test(cmd));
  // 2026/12/07 更新(豆知識の表示場所): 捕獲の豆知識は図鑑登録ポップアップ
  // (捕獲の発表画面)で出す形に戻り、リザルト向けの保留キューは廃止された。
  // タイマー方式にも戻っていないことを見る(戦闘が先に終わっても消えない)。
  check('捕獲の豆知識は、発表画面で出す方式で、タイマーにもリザルト用キューにも載っていない',
    !/pendingCaptureKnowledge/.test(cmd)
    && !/pendingCaptureKnowledge/.test(read('js/battle-ui.ts'))
    && !/battleScopedTimeout\([^\n]*knowledgeLine/.test(cmd)
    && /getMonsterKnowledgeLine\(type\.name, 'dex'\)/.test(read('js/island-dex.ts')));
  const scene = read('js/battle-scene.ts');
  check('ボスの吹き出しを消すタイマーが戦闘スコープ/世代ガード付き縦持ち保留', /scopedTimeout\(hideIfCurrent, holdMs \/ speechScale\)/.test(scene) && /speechSeq === bossSpeechSeq/.test(scene));
  const ui = read('js/battle-ui.ts');
  // loop47: 縦持ち保留+予約時と同じ戦闘だけ発火するガードへ変更
  // (戦闘スコープの約束=中断時にリザルトへ進まない、は維持)
  check('勝利ポーズ後の遷移(onDone)が縦持ち保留+戦闘スコープガード',
    /portraitHeldTimeout\(\(\) => \{[\s\S]{0,200}battleState !== poseState[\s\S]{0,80}onDone\(\);[\s\S]{0,40}\}, 200\);/.test(ui));
  check('戦闘の開始時に、前のステージクリアバナーを消す', /actuallyStartBattle[\s\S]{0,6000}getElementById\('stage-clear-banner'\)\?\.classList\.remove\('show'\)/.test(ui));
}

console.log('\n[島を出るとき、店紹介の待ちタイマーを止める]');
{
  const island = read('js/island-stage.ts');
  const close = fnSource(island, 'closeIslandOverlay');
  check('closeIslandOverlay が shopRevealWatchId を clearTimeout して null に戻す',
    /shopRevealWatchId !== null[\s\S]{0,120}clearTimeout\(shopRevealWatchId\)[\s\S]{0,60}shopRevealWatchId = null/.test(close));
}

console.log('\n[第2形態は、いまの戦闘に属する敵だけで発動する]');
{
  const make = (battleState) => {
    const win = {
      battleState,
      BOSS_PHASE2_CONFIGS: { 3: { atkMult: 1.5, colorHex: 0xff0000, emissiveHex: 0x330000, scaleMult: 1.2 } },
      log: () => {},
    };
    return { win, fn: loadActualFunction('js/battle-effects.ts', 'maybeTriggerBossPhase2', { window: win, setTimeout: () => 0 }) };
  };
  const boss = () => ({ isBoss: true, hp: 0, maxHp: 100, alive: true, enemyTypeIdx: 3, type: { name: 'テストボス', atk: 10 } });

  let b = boss(); let t = make({ enemies: [b] });
  t.fn.invoke(b);
  check('いまの戦闘の敵なら発動する(HP復帰・isPhase2)', b.isPhase2 === true && b.hp > 0 && b.type.atk === 15);

  b = boss(); const stale = boss(); t = make({ enemies: [stale] });
  t.fn.invoke(b);
  check('前の戦闘の敵(いまの battleState に居ない)では発動しない', !b.isPhase2 && b.hp === 0);

  b = boss(); t = make(null);
  t.fn.invoke(b);
  check('戦闘が無い(battleState が null)ときは発動しない', !b.isPhase2 && b.hp === 0);

  b = boss(); b.alive = false; t = make({ enemies: [b] });
  t.fn.invoke(b);
  check('すでに戦闘から取り除かれた敵(alive=false)では発動しない', !b.isPhase2 && b.hp === 0);

  b = boss(); b.isPhase2 = true; t = make({ enemies: [b] });
  t.fn.invoke(b);
  check('第2形態は一度だけ(2回目は何もしない)', b.hp === 0);
}

console.log('\n[会話: 表示中にもう一度呼ばれても、先の会話の onComplete が消えない]');
{
  const make = (open) => {
    const calls = { advance: 0 };
    const t = loadActualFunction('js/story.ts', 'showDialogue', {
      dialogueOpen: open, dialogueQueue: ['先の残り行'], dialogueOnComplete: null,
      // 2026/12/07 追加: showDialogue が開始時に選択肢状態をリセットするようになったため
      dialogueChoiceOpen: false, closeDialogueChoiceArea: () => {},
      // 2026/12/26追加(周DW): 開始待ち会話の置き換え世代
      dialogueStartGeneration: 0,
      isBattleResultUiOpen: () => false, stopDialogueTyping: () => {}, advanceDialogue: () => { calls.advance++; },
      document: { body: { classList: { add: () => {}, remove: () => {}, toggle: () => {} } } },
      window: {}, dialogueBoxEl: null, setTimeout: () => 0,
    });
    return { t, calls };
  };
  const order = [];
  let { t, calls } = make(true);
  t.context.dialogueOnComplete = () => order.push('A');
  t.invoke(['後の会話'], () => order.push('B'));
  check('表示中に呼ぶと、後の会話の行は先の会話の後ろに足される(上書きしない)', t.context.dialogueQueue.join('|') === '先の残り行|後の会話');
  check('表示中に呼んでも、会話を最初からやり直さない(advanceDialogue を呼ばない)', calls.advance === 0);
  t.context.dialogueOnComplete();
  check('会話が終わると、先の onComplete → 後の onComplete の順に両方呼ばれる', order.join(',') === 'A,B');

  const order2 = [];
  ({ t, calls } = make(true));
  t.context.dialogueOnComplete = () => { order2.push('A'); throw new Error('A が失敗'); };
  t.invoke('後の会話', () => order2.push('B'));
  let thrown = false;
  try { t.context.dialogueOnComplete(); } catch (e) { thrown = true; }
  check('先の onComplete が例外を投げても、後の onComplete は呼ばれる', order2.join(',') === 'A,B' && thrown);

  ({ t, calls } = make(true));
  t.invoke(['後の会話']);
  check('どちらにも onComplete が無ければ、onComplete は null のまま', t.context.dialogueOnComplete === null);

  ({ t, calls } = make(false));
  const fresh = () => {};
  t.invoke(['新しい会話'], fresh);
  check('表示中でなければ、従来どおり新しく始める(キューを置き換えて advanceDialogue を呼ぶ)',
    t.context.dialogueQueue.join('|') === '新しい会話' && t.context.dialogueOnComplete === fresh && t.context.dialogueOpen === true && calls.advance === 1);
}

console.log('\n[必殺技お絵かき: 戦闘が終わったら中断して片付ける]');
{
  const ui = read('js/battle-ui.ts');
  const end = fnSource(ui, 'endBattle');
  check('endBattle が cancelBattleOverlays を呼ぶ', /cancelBattleOverlays\(\)/.test(end));
  check('cancelBattleOverlays が、確認ダイアログとお絵かきの両方を片付ける',
    /function cancelBattleOverlays\(\): void \{[\s\S]{0,200}cancelDiamondConfirmPrompt\(\)[\s\S]{0,100}finisherDrawAbort\(\)/.test(ui));

  const make = () => {
    const timers = new Map(); let nextId = 1; const listeners = new Set(); const raf = [];
    const mkEl = () => ({ classes: new Set(), style: {}, classList: null });
    const overlay = mkEl(), timerFill = mkEl(), resultEl = mkEl();
    for (const el of [overlay, timerFill, resultEl]) el.classList = { add: (c) => el.classes.add(c), remove: (c) => el.classes.delete(c), contains: (c) => el.classes.has(c) };
    const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
    const canvas = {
      style: {}, width: 0, height: 0, getContext: () => ctx,
      getBoundingClientRect: () => ({ left: 10, top: 10, width: 200, height: 200 }),
      addEventListener: (n) => listeners.add('canvas:' + n), removeEventListener: (n) => listeners.delete('canvas:' + n),
      toDataURL: () => 'data:image/png;base64,x',
    };
    const flyImgs = [];
    const els = { 'finisher-draw-overlay': overlay, 'finisher-draw-canvas': canvas, 'finisher-draw-timer-fill': timerFill, 'finisher-draw-result': resultEl };
    const fakeSet = (fn, ms) => { const id = nextId++; timers.set(id, { fn, ms }); return id; };
    const fakeClear = (id) => { timers.delete(id); };
    const win = {
      innerWidth: 800, innerHeight: 600, setTimeout: fakeSet, clearTimeout: fakeClear,
      addEventListener: (n) => listeners.add('window:' + n), removeEventListener: (n) => listeners.delete('window:' + n),
      triggerBattleFlash: () => {}, triggerCameraShake: () => {},
    };
    const document = {
      getElementById: (id) => els[id] || null,
      createElement: () => { const img = { style: {}, removed: false, remove() { this.removed = true; } }; flyImgs.push(img); return img; },
      body: { appendChild: () => {} },
    };
    const t = loadActualFunction('js/battle-ui.ts', 'showFinisherDrawMinigame', {
      document, window: win, setTimeout: fakeSet, clearTimeout: fakeClear, requestAnimationFrame: (fn) => { raf.push(fn); },
      // loop36追随: loop35で飛行・結果の待ちが portraitHeldTimeout になったため偽物を渡す
      portraitHeldTimeout: fakeSet,
      FINISHER_DRAW_DURATION_MS: 4500, FINISHER_DRAW_FLIGHT_MS: 550, finisherDrawAbort: null,
      FINISHER_DRAW_PROMPTS: [{ char: 'く', points: [[0.3, 0.3], [0.5, 0.5], [0.7, 0.7]] }],
      FINISHER_DRAW_TIERS: [{ label: 'おしい！', color: '#ccc', bonusMult: 1.0 }, { label: 'まあまあ！', color: '#8cf', bonusMult: 1.15 }, { label: '会心！', color: '#fb2', bonusMult: 1.4 }],
    });
    return { t, timers, listeners, flyImgs, overlay, canvas, resultEl };
  };
  const runNext = (timers) => { const [id, tm] = [...timers.entries()][0]; timers.delete(id); tm.fn(); };
  // loop36追随: loop35で制限時間が100msごとのtick(横向き時間で数える)になったため、
  // 1回進めるだけでは切れない。絵が飛ぶまでtickを進める(4500ms/100ms=45回)。
  const expireDraw = (m) => { for (let i = 0; i < 60 && m.flyImgs.length === 0 && m.timers.size > 0; i++) runNext(m.timers); };

  // 描いている最中に中断
  let m = make(); let done = 0;
  m.t.invoke(() => { done++; });
  check('開始するとオーバーレイが出て、中断用の関数が登録される', m.overlay.classes.has('show') && typeof m.t.context.finisherDrawAbort === 'function');
  m.t.context.finisherDrawAbort();
  check('描いている最中に中断すると、オーバーレイが消え、制限時間タイマーとイベントが残らず、onComplete は呼ばれない',
    !m.overlay.classes.has('show') && m.timers.size === 0 && m.listeners.size === 0 && done === 0 && m.t.context.finisherDrawAbort === null);

  // 絵が飛んでいる最中に中断
  m = make(); done = 0;
  m.t.invoke(() => { done++; });
  expireDraw(m); // 制限時間切れ → 判定 → 飛んでいく演出を予約
  check('制限時間が切れると、飛んでいく絵(img)が出て、飛翔のタイマーが予約される', m.flyImgs.length === 1 && m.timers.size === 1);
  m.t.context.finisherDrawAbort();
  check('飛んでいる最中に中断すると、絵(img)を消し、タイマーも全部止め、onComplete は呼ばれない',
    m.flyImgs[0].removed === true && m.timers.size === 0 && !m.overlay.classes.has('show') && m.canvas.style.opacity === '1' && done === 0);

  // 結果表示の最中に中断
  m = make(); done = 0;
  m.t.invoke(() => { done++; });
  expireDraw(m); runNext(m.timers); // 判定 → 飛翔が終わって結果表示、閉じるタイマーを予約
  check('結果を表示している最中は、閉じるタイマーだけが残っている', m.resultEl.classes.has('show') && m.timers.size === 1);
  m.t.context.finisherDrawAbort();
  check('結果表示の最中に中断すると、結果もオーバーレイも消え、タイマーが止まり、onComplete は呼ばれない',
    !m.resultEl.classes.has('show') && !m.overlay.classes.has('show') && m.timers.size === 0 && done === 0);

  // 通常どおり最後まで遊ぶ
  m = make(); done = 0;
  m.t.invoke(() => { done++; });
  expireDraw(m); runNext(m.timers); runNext(m.timers);
  check('通常どおり最後まで進むと、onComplete がちょうど1回呼ばれ、オーバーレイが閉じ、中断用の関数が外れる',
    done === 1 && !m.overlay.classes.has('show') && m.timers.size === 0 && m.t.context.finisherDrawAbort === null);
}

// 2026/11/27 追加: 釣りの「アタリ待ち」タイマー
// 以前は番号を持たない setTimeout で、中断(桟橋を離れる)しても消えなかった。
// 中断してすぐ投げ直すと、前回の古いタイマーが新しい待ち時間の途中で発動し、すぐアタリが来ていた。
{
  const fishing = read('js/island-fishing.ts');
  const cancelBody = (fishing.match(/function cancelFishing\(\): void \{[\s\S]*?\n\}/) || [''])[0];
  check('釣り: 中断(cancelFishing)でアタリ待ちタイマーを消す', /clearFishingBiteTimer\(\)/.test(cancelBody));
  check('釣り: アタリ待ちの予約は、番号を持つ関数(scheduleFishingBite)だけを通す(生の setTimeout で triggerFishingBite を呼ばない)',
    !/setTimeout\(\(\) => triggerFishingBite\(/.test(fishing) && (fishing.match(/scheduleFishingBite\(rod,/g) || []).length === 3); // 周DC: タイトル画面での待ち直しが1件増えた
  check('釣り: 予約する前に、古い予約を必ず消す(2重に予約しない)',
    /function scheduleFishingBite[\s\S]*?\{\s*clearFishingBiteTimer\(\);/.test(fishing));
}

// 2026/12/04 追加(判断バッチ): エンカウント演出タイマーの場面世代ガード
// 演出(260ms+460ms)の間にゲート移動などで場面が切り替わると、切り替わった先で
// 古い敵との戦闘が始まってしまう。mazeSceneGeneration が変わっていたら開始しない。
{
  const main = read('js/main.ts');
  const trigger = fnSource(main, 'triggerEncounter');
  check('エンカウント: 開始時に場面の世代(mazeSceneGeneration)を控える',
    /const encounterGeneration = \(typeof mazeSceneGeneration === 'number'\) \? mazeSceneGeneration : null;/.test(trigger));
  check('エンカウント: 戦闘開始の直前に世代を照合し、変わっていたら開始しない',
    /if \(encounterSceneChanged\(\)\) \{[\s\S]*?encounterLocked = false;[\s\S]*?return;[\s\S]*?\}\s*\/\/ 2026\/08\/04/.test(trigger)
    && (trigger.match(/encounterSceneChanged\(\)/g) || []).length >= 2);
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
