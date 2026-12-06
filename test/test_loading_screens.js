/**
 * test/test_loading_screens.js — ローディング画面＋戦闘開始時の演出＋2階への階段 (2026/12/03 zip dc)
 * やること(小さい範囲):
 *  (1) 戦闘開始時のローディング: フェード＋「戦闘準備中…」＋豆知識1行。250msの
 *      しきい値で、速く終わる(先読み済み)戦闘では出さない。重い処理の前に rAF ×2 で1フレーム譲る。
 *  (2) 戦闘開始時の演出: 会話が終わったあと、敵がほえる／剣を振り上げる短い演出
 *      (playBattleStartRoar・600ms)を入れてからローディング(300ms)、 then 戦闘開始。
 *  (3) 2階への階段: kind が 'stairs' のときは門ではなく階段の3Dモデルにし、
 *      上がるときにローディング画面を出す(showGateConfirm)。
 * 実行方法: node test/test_loading_screens.js
 * 重い処理なし。jsdom / rolldown は使わない。対象の関数を抜き出して動かし、
 * あとはソースの静的チェック。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const modalSrc = fs.readFileSync(path.join(root, 'js', 'modal-manager.ts'), 'utf8');
const uiSrc = fs.readFileSync(path.join(root, 'js', 'battle-ui.ts'), 'utf8');
const effectsSrc = fs.readFileSync(path.join(root, 'js', 'battle-effects.ts'), 'utf8');
const sceneSrc = fs.readFileSync(path.join(root, 'js', 'battle-scene.ts'), 'utf8');
const mazeSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8');
const mainSrc = fs.readFileSync(path.join(root, 'js', 'main.ts'), 'utf8');
const cssSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ---------- 抜き出し用ヘルパー ----------
function extractBlock(text, startMarker, endMarkerInclusive) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(startMarker));
  const end = lines.findIndex((l) => l.includes(endMarkerInclusive));
  if (start < 0 || end < 0 || end < start) return null;
  return lines.slice(start, end + 1).join('\n');
}
function extractFunctionTo(text, signature, endMarkerExclusive) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  const end = lines.findIndex((l) => l.includes(endMarkerExclusive));
  if (start < 0 || end < 0 || end <= start) return null;
  return lines.slice(start, end).join('\n');
}
function stripTsAnnotations(code) {
  return code
    .replace(/\(window as any\)/g, 'window')
    .replace(/\(scene: 'battle' \| 'stairs' \| 'fall' \| 'start'\): void/g, '(scene)')
    .replace(/\(cb: \(\) => void\): void/g, '(cb)')
    .replace(/\(\): string/g, '()')
    .replace(/\(\): boolean/g, '()')
    .replace(/\(\): void/g, '()')
    // 2026/12/06 追加(タイトル作り込み): 起動待ちの進捗ポーリングで増えた型注釈
    .replace(/: number \| null/g, '')
    .replace(/ as HTMLElement \| null/g, '')
    .replace(/= window as any;/g, '= window;');
}

// ---------- (1) ローディング画面の土台 (modal-manager.ts) ----------
check('ローディングの文言に battle / stairs がある',
  modalSrc.includes("battle: { title: '戦闘準備中…'") && modalSrc.includes("stairs: { title: '2かいへ のぼる…'"));
check('ローディングの文言に fall がある(落とし穴用・dj追加)',
  modalSrc.includes("fall: { title: 'おちた！'") && modalSrc.includes("'battle' | 'stairs' | 'fall'"));
check('showTransitionLoading / hideTransitionLoading / afterTwoFrames が定義され window 公開されている',
  modalSrc.includes('function showTransitionLoading(') && modalSrc.includes('function hideTransitionLoading(')
  && modalSrc.includes('function afterTwoFrames(')
  && modalSrc.includes('(window as any).showTransitionLoading = showTransitionLoading')
  && modalSrc.includes('(window as any).hideTransitionLoading = hideTransitionLoading')
  && modalSrc.includes('(window as any).afterTwoFrames = afterTwoFrames'));
check('afterTwoFrames は rAF を2回重ねる',
  modalSrc.includes('requestAnimationFrame(() => requestAnimationFrame(cb))'));
check('afterTwoFrames は rAF が無い環境では setTimeout で代替する',
  modalSrc.includes('setTimeout(cb, 32)'));
check('ローディングの豆知識は getLoadingTip() から取る',
  modalSrc.includes('getLoadingTip') && modalSrc.includes('豆知識: ${tip.title}。${tip.content}'));
check('豆知識が取れなくてもローディングは出す(フォールバックあり)',
  modalSrc.includes('TRANSITION_LOADING_TIP_FALLBACK'));
check('hideTransitionLoading は is-exiting でフェードアウトし 320ms 後に片付ける',
  modalSrc.includes("screen.classList.add('is-exiting')") && modalSrc.includes('}, 320);'));
check('ローディングは自動では消えない(呼び出し側が hide する)',
  modalSrc.includes('自動では消えない'));
check('ローディング画面は既存の #scene-transition-screen を共用する(新しい WebGL コンテキストを作らない)',
  modalSrc.includes("document.getElementById('scene-transition-screen')") && !modalSrc.includes('createElement'));

// ---------- (1) 戦闘開始時のローディング (battle-ui.ts / battle-scene.ts) ----------
check('遅延しきい値 BATTLE_LOADING_DELAY_MS = 250 がある',
  uiSrc.includes('const BATTLE_LOADING_DELAY_MS = 250;'));
check('戦闘直前の合図のローディング表示時間 BATTLE_LOADING_BEAT_MS = 300 がある',
  uiSrc.includes('const BATTLE_LOADING_BEAT_MS = 300;'));
check('beginBattleWithLoading が定義され window 公開されている',
  uiSrc.includes('function beginBattleWithLoading(') && uiSrc.includes('(window as any).beginBattleWithLoading = beginBattleWithLoading'));
check('先読み済みならローディングを出さない(shouldShowBattleLoading が isBattlePrewarmedForStage を見る)',
  uiSrc.includes('function shouldShowBattleLoading(') && uiSrc.includes('window.isBattlePrewarmedForStage'));
check('beginBattleWithLoading は表示→rAF×2→重い処理→非表示の流れ',
  uiSrc.includes("window.showTransitionLoading('battle')") && uiSrc.includes('window.afterTwoFrames(finish)')
  && uiSrc.includes('window.hideTransitionLoading'));
check('速く終わっても 250ms は見せてチラつきにしない',
  uiSrc.includes('BATTLE_LOADING_DELAY_MS - elapsed'));
check('ボス戦の導入セットアップ全体がローディングのコールバックの中に入っている',
  uiSrc.includes('beginBattleWithLoading(() => {') && uiSrc.includes('actuallyStartBattle(enemy, true);'));
check('通常戦もローディングのコールバックの中で actuallyStartBattle を呼ぶ',
  uiSrc.includes('beginBattleWithLoading(() => {\n  actuallyStartBattle(enemy);'));
check('通常戦のチュートリアル説明はバトル画面が開いてから(コールバックの中)',
  uiSrc.includes("window.showDialogueOnce('seenTakeoFirstBattleAdvice'"));
check('先読み完了フラグ battlePrewarmDoneStage がある(battle-scene.ts)',
  sceneSrc.includes('let battlePrewarmDoneStage: number | null = null;'));
check('先読み完了時にフラグを立てる(finishPrewarm)',
  sceneSrc.includes('battlePrewarmDoneStage = stageNo;'));
check('新しいステージの先読み開始時に完了フラグを落とす',
  sceneSrc.includes('battlePrewarmDoneStage = null;'));
check('isBattlePrewarmedForStage が定義され window 公開されている',
  sceneSrc.includes('function isBattlePrewarmedForStage(') && sceneSrc.includes('(window as any).isBattlePrewarmedForStage = isBattlePrewarmedForStage'));

// ---------- (2) 戦闘開始時の演出 (battle-effects.ts / battle-ui.ts) ----------
check('playBattleStartRoar が定義され window 公開されている',
  effectsSrc.includes('function playBattleStartRoar(') && effectsSrc.includes('window.playBattleStartRoar = playBattleStartRoar'));
check('playBattleStartRoar は 600ms の短い演出',
  effectsSrc.includes('const duration = 600;'));
check('playBattleStartRoar はボス導入の叫びとは別物と明記されている',
  effectsSrc.includes('playBossRoarCinematic') && effectsSrc.includes('別物'));
check('playBattleStartRoar は終わったら scale・位置・傾きを元に戻す',
  effectsSrc.includes('mesh.scale.setScalar(baseScale);')
  && effectsSrc.includes('mesh.position.y = baseY;')
  && effectsSrc.includes('mesh.rotation.x = baseRotX;'));
check('playBattleStartRoar はボスのときだけほえ声の SFX を鳴らす',
  effectsSrc.includes("if (isBoss && typeof window.SFX !== 'undefined'") && effectsSrc.includes('SFX.bossRoar'));
check('会話が終わったらほえ演出→ローディング→startRound の流れ(finishIntro)',
  uiSrc.includes('window.playBattleStartRoar(introBossMesh, true, startAfterRoar)')
  && uiSrc.includes("window.showTransitionLoading('battle')")
  && uiSrc.includes('startRound();'));
check('会話のあとのローディングは 300ms だけ見せる',
  uiSrc.includes('}, BATTLE_LOADING_BEAT_MS);'));
check('ボス導入の叫び(会話の前)はそのまま残っている(終わったら仲間の一言を挟まずボスの会話へ直行)',
  uiSrc.includes('window.playBossRoarCinematic(roarMesh, startBossDialogue)')
  && !uiSrc.includes('startPartyTalk') && !uiSrc.includes('startPartyReaction'));

// ---------- (3) 2階への階段 (maze-generate.ts / main.ts) ----------
check('buildStairsGate が定義されている',
  mazeSrc.includes('function buildStairsGate('));
check('buildBossGate は kind が stairs のとき階段モデルを返す',
  mazeSrc.includes("if (kind === 'stairs') return buildStairsGate();"));
check('階段は5段ある',
  mazeSrc.includes('const stepCount = 5;'));
check('階段に手すり(両側の斜めの板)がある',
  mazeSrc.includes('[-1.15, 1.15].forEach') && mazeSrc.includes('rail.rotation.x = railAngle'));
check('階段の上に上向きの矢印(青い円錐)がある',
  mazeSrc.includes('ConeGeometry(0.3, 0.6, 4)') && mazeSrc.includes('0x6fd0ff'));
check('階段の段は全部同じ色で、一番上に青いアクセントの薄い板(踊り場)がある',
  mazeSrc.includes('new THREE.BoxGeometry(2.2, h, stepDepth), stepMat')
  && mazeSrc.includes('new THREE.BoxGeometry(2.2, 0.1, stepDepth), accent'));
check('showGateConfirm は階段のときにローディングを出す',
  mainSrc.includes("if (isStairs && typeof window.showTransitionLoading === 'function') window.showTransitionLoading('stairs');"));
check('階段のセットアップは rAF×2 で描画してから実行する',
  mainSrc.includes('window.afterTwoFrames(runGateAction)'));
check('階段のローディングは終わったら必ず消す(finally と戦闘割り込みの両方)',
  mainSrc.includes('hideStairsLoading();') && mainSrc.includes('} finally {\n          hideStairsLoading();'));
check('ボスの間はローディングを出さない(階段だけ)',
  mainSrc.includes("const isStairs = gate.kind === 'stairs';"));

// ---------- CSS / HTML ----------
check('scene-transition-screen が HTML にある(ローディング画面の共用)',
  htmlSrc.includes('id="scene-transition-screen"'));
check('戦闘シーンの背景色がある(CSS)',
  cssSrc.includes('#scene-transition-screen[data-scene="battle"]'));
check('階段シーンの背景色がある(CSS)',
  cssSrc.includes('#scene-transition-screen[data-scene="stairs"]'));
check('新しいCSSに #hex の直書きが無い',
  !/#scene-transition-screen\[data-scene="(battle|stairs)"\][^{]*\{[^}]*#[0-9a-fA-F]{3,8}/.test(cssSrc));
check('豆知識の行は読みやすい幅と行間になっている',
  cssSrc.includes('#scene-transition-screen[data-scene="battle"] .scene-transition-copy span'));
check('階移動ローディング用にタイトル画面と同じロゴとバーの部品がある(HTML)',
  htmlSrc.includes('class="scene-transition-logo"') && htmlSrc.includes('class="scene-transition-bar-outer"')
  && htmlSrc.includes('class="scene-transition-bar"'));
check('階移動(stairs / fall)のローディングは起動ロードと同じ背景 var(--ink) になる(CSS)',
  cssSrc.includes('#scene-transition-screen[data-scene="stairs"], #scene-transition-screen[data-scene="fall"] { background: var(--ink); }'));
check('階移動のローディングでは風景イラストを隠し、ロゴとバーを出す(CSS)',
  cssSrc.includes('#scene-transition-screen[data-scene="stairs"] .scene-transition-world')
  && cssSrc.includes('#scene-transition-screen[data-scene="stairs"] .scene-transition-logo')
  && cssSrc.includes('#scene-transition-screen[data-scene="stairs"] .scene-transition-bar-outer'));
check('バーは起動ロードと同じ金色で、流れるアニメーションになっている(CSS)',
  cssSrc.includes('.scene-transition-bar {') && cssSrc.includes('background: var(--gold)')
  && cssSrc.includes('@keyframes transition-loading-bar-slide'));

// ---------- 実行時チェック: ローディングの表示・非表示 (modal-manager.ts を抜き出して動かす) ----------
function makeStubEl() {
  const classes = new Set();
  const el = {
    classList: {
      add: (...names) => { names.forEach((n) => classes.add(n)); },
      remove: (...names) => { names.forEach((n) => classes.delete(n)); },
      contains: (n) => classes.has(n),
    },
    dataset: {},
    attributes: {},
    textContent: '',
    offsetWidth: 0,
    setAttribute: (k, v) => { el.attributes[k] = v; },
    _classes: classes,
  };
  return el;
}
const loadingBlock = extractBlock(modalSrc,
  'ローディング画面(戦闘開始・階段上昇)',
  '(window as any).afterTwoFrames = afterTwoFrames;');
check('ローディングのブロックを抜き出せた', !!loadingBlock);
if (loadingBlock) {
  const code = 'let sceneTransitionTimer = null;\nlet sceneTransitionCleanupTimer = null;\n'
    + stripTsAnnotations(loadingBlock)
    + '\nreturn { showTransitionLoading, hideTransitionLoading, afterTwoFrames, getTransitionLoadingTipLine, isTransitionLoadingVisible };';
  const screenEl = makeStubEl();
  const titleEl = makeStubEl();
  const captionEl = makeStubEl();
  const progressEl = makeStubEl();
  const barEl = makeStubEl();
  barEl.style = {};
  const fakeDocument = {
    getElementById: (id) => {
      if (id === 'scene-transition-screen') return screenEl;
      if (id === 'scene-transition-title') return titleEl;
      if (id === 'scene-transition-caption') return captionEl;
      if (id === 'scene-transition-progress') return progressEl;
      return null;
    },
    querySelector: (sel) => (sel.includes('scene-transition-bar') ? barEl : null),
  };
  const timeoutCalls = [];
  const intervalCalls = [];
  const fakeWindow = {
    getLoadingTip: () => ({ title: 'テストの豆知識', content: 'テストの内容だよ' }),
    // 2026/12/06 追加(タイトル作り込み): 起動待ち(start)の進捗ポーリング用
    getGameScriptLoadProgress: () => ({ settled: 30, total: 97, coreDone: true, percent: 31 }),
    setTimeout: (fn, ms) => { timeoutCalls.push(ms); return timeoutCalls.length; },
    setInterval: (fn, ms) => { intervalCalls.push(ms); return intervalCalls.length; },
    clearInterval: () => {},
  };
  const fakeRaf = (cb) => { cb(); return 1; };
  const fakeTimeout = (fn, ms) => { timeoutCalls.push(ms); fn(); return timeoutCalls.length; };
  const factory = new Function('window', 'document', 'requestAnimationFrame', 'setTimeout', 'clearTimeout', 'SCENE_TRANSITION_COPY', code);
  const api = factory(fakeWindow, fakeDocument, fakeRaf, fakeTimeout, () => {}, {
    battle: { title: '戦闘準備中…', caption: 'たべものたちが てくてく移動中……' },
    stairs: { title: '2かいへ のぼる…', caption: '階段を のぼっています……' },
    // 2026/12/03 追加(dj): 落とし穴の fall モード。
    fall: { title: 'おちた！', caption: 'ゆかの下へ ずるずる……' },
    // 2026/12/06 追加(タイトル作り込み): 起動待ちの start モード。
    start: { title: 'ゲームの準備中…', caption: 'たべものたちが てくてく移動中……' },
  });

  check('getTransitionLoadingTipLine は豆知識1行を返す',
    api.getTransitionLoadingTipLine() === '豆知識: テストの豆知識。テストの内容だよ');
  api.showTransitionLoading('battle');
  check('showTransitionLoading(battle) は「戦闘準備中…」と豆知識を表示する',
    titleEl.textContent === '戦闘準備中…' && captionEl.textContent === '豆知識: テストの豆知識。テストの内容だよ');
  check('showTransitionLoading は画面を表示状態にする',
    screenEl._classes.has('is-active') && api.isTransitionLoadingVisible() === true);
  api.showTransitionLoading('stairs');
  check('showTransitionLoading(stairs) は「2かいへ のぼる…」を表示する',
    titleEl.textContent === '2かいへ のぼる…');
  api.showTransitionLoading('fall');
  check('showTransitionLoading(fall) は「おちた！」を表示する(落とし穴用・dj追加)',
    titleEl.textContent === 'おちた！');
  const timeoutsBeforeHide = timeoutCalls.length;
  api.hideTransitionLoading();
  check('hideTransitionLoading は is-exiting を付けて 320ms 後に片付ける',
    screenEl._classes.has('is-exiting') && timeoutCalls.includes(320));
  check('hideTransitionLoading のあとは表示状態ではなくなる',
    api.isTransitionLoadingVisible() === false);
  api.hideTransitionLoading();
  check('hideTransitionLoading を2回呼んでも余計なタイマーは増えない',
    timeoutCalls.length === timeoutsBeforeHide + 1);

  // 2026/12/06 追加(タイトル作り込み): 起動待ち(start)は読み込みの実進捗を％とバーで出す
  api.showTransitionLoading('start');
  check('showTransitionLoading(start) は進捗％を表示する',
    progressEl.textContent.includes('31%') && barEl.style.width === '31%');
  check('start の進捗はポーリングで更新される',
    intervalCalls.length >= 1);
  api.hideTransitionLoading();
  check('hideTransitionLoading で進捗ポーリングが止まる(表示状態でなくなる)',
    api.isTransitionLoadingVisible() === false);

  let rafCalled = false;
  api.afterTwoFrames(() => { rafCalled = true; });
  check('afterTwoFrames はコールバックを呼ぶ', rafCalled === true);

  // rAF が無い環境では setTimeout で代替する
  const apiNoRaf = factory(fakeWindow, fakeDocument, undefined, fakeTimeout, () => {}, {
    battle: { title: '戦闘準備中…', caption: 'x' },
    stairs: { title: '2かいへ のぼる…', caption: 'x' },
  });
  let fallbackCalled = false;
  const timeoutsBefore = timeoutCalls.length;
  apiNoRaf.afterTwoFrames(() => { fallbackCalled = true; });
  check('afterTwoFrames は rAF が無ければ setTimeout(32ms) で代替する',
    fallbackCalled === true && timeoutCalls.slice(timeoutsBefore).includes(32));

  // 豆知識が取れないときはフォールバック文になる
  const fakeWindowNoTip = { getLoadingTip: () => null, setTimeout: fakeWindow.setTimeout };
  const apiNoTip = factory(fakeWindowNoTip, fakeDocument, fakeRaf, fakeTimeout, () => {}, {
    battle: { title: '戦闘準備中…', caption: 'x' },
    stairs: { title: '2かいへ のぼる…', caption: 'x' },
  });
  check('豆知識が取れないときはフォールバック文になる',
    apiNoTip.getTransitionLoadingTipLine() === 'たべものたちが てくてく移動中……');
}

// ---------- 実行時チェック: 戦闘開始のほえ演出 (battle-effects.ts を抜き出して動かす) ----------
const roarCode = extractFunctionTo(effectsSrc,
  'function playBattleStartRoar(', 'window.playBattleStartRoar = playBattleStartRoar;');
check('playBattleStartRoar を抜き出せた', !!roarCode);
if (roarCode) {
  const code = stripTsAnnotations(roarCode)
    .replace('function playBattleStartRoar(mesh: BattleObject3DLike | null, isBoss: boolean, onDone: () => void): void', 'function playBattleStartRoar(mesh, isBoss, onDone)')
    + '\nreturn playBattleStartRoar;';
  let fakeNow = 0;
  const fakePerformance = { now: () => { const v = fakeNow; fakeNow += 150; return v; } };
  const fakeRaf = (cb) => { cb(); return 1; };
  let roarSfxCount = 0;
  let shakeCount = 0;
  const fakeWindow = {
    SFX: { bossRoar: () => { roarSfxCount++; } },
    triggerCameraShake: () => { shakeCount++; },
  };
  const factory = new Function('window', 'performance', 'requestAnimationFrame', code);
  const playBattleStartRoar = factory(fakeWindow, fakePerformance, fakeRaf);

  const makeMesh = () => {
    const mesh = {
      position: { y: 0.5 },
      scale: { _v: 1, setScalar(v) { this._v = v; } },
      rotation: { x: 0.1 },
      userData: { baseScale: 1 },
    };
    return mesh;
  };
  const mesh = makeMesh();
  let doneCount = 0;
  fakeNow = 0;
  playBattleStartRoar(mesh, true, () => { doneCount++; });
  check('playBattleStartRoar は終わったら onDone を呼ぶ', doneCount === 1);
  check('playBattleStartRoar は終わったら scale・位置・傾きを元に戻す',
    mesh.scale._v === 1 && mesh.position.y === 0.5 && mesh.rotation.x === 0.1);
  check('playBattleStartRoar はボスのときほえ声の SFX を鳴らす', roarSfxCount === 1);
  check('playBattleStartRoar はカメラを揺らす', shakeCount === 1);
  roarSfxCount = 0;
  let doneCount2 = 0;
  fakeNow = 0;
  playBattleStartRoar(makeMesh(), false, () => { doneCount2++; });
  check('playBattleStartRoar はボスでないとき SFX を鳴らさない', roarSfxCount === 0 && doneCount2 === 1);
  let doneCount3 = 0;
  fakeNow = 0;
  playBattleStartRoar(null, true, () => { doneCount3++; });
  check('playBattleStartRoar はモデルが無くても onDone を呼ぶ', doneCount3 === 1);
}

console.log(failed === 0 ? 'ローディング画面＋戦闘開始時の演出＋2階への階段: all passed' : `ローディング画面＋戦闘開始時の演出＋2階への階段: ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
