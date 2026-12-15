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
const modalSrc = fs.readFileSync(path.join(root, 'js', 'modal-manager.ts'), 'utf8').replace(/\r\n/g, '\n');
const uiSrc = fs.readFileSync(path.join(root, 'js', 'battle-ui.ts'), 'utf8').replace(/\r\n/g, '\n');
const effectsSrc = fs.readFileSync(path.join(root, 'js', 'battle-effects.ts'), 'utf8').replace(/\r\n/g, '\n');
const sceneSrc = fs.readFileSync(path.join(root, 'js', 'battle-scene.ts'), 'utf8').replace(/\r\n/g, '\n');
const mazeSrc = fs.readFileSync(path.join(root, 'js', 'maze-generate.ts'), 'utf8').replace(/\r\n/g, '\n');
const mainSrc = fs.readFileSync(path.join(root, 'js', 'main.ts'), 'utf8').replace(/\r\n/g, '\n');
const cssSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8').replace(/\r\n/g, '\n');
const htmlSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/\r\n/g, '\n');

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
    .replace(/= window as any;/g, '= window;')
    // 2026/12/07 追加(ロード画面の見直し): 最低表示・豆知識カードで増えた型注釈
    .replace(/\(scene: SceneTransition\): void/g, '(scene)')
    .replace(/\(onHidden\?: \(\) => void\): void/g, '(onHidden)')
    .replace(/\(\): \{ title: string; content: string \} \| null/g, '()')
    .replace(/\(\): number/g, '()')
    .replace(/: Record<SceneTransition, number>/g, '')
    .replace(/: SceneTransition \| null/g, '')
    .replace(/: \(\(\) => void\) \| null/g, '')
    .replace(/: Array<\(\) => void>/g, '')
    // 2026/12/07 追加(ロード画面の見直し): 状況別表示で増えた型注釈
    .replace(/interface \w+ \{(?:[^{}]|\{[^{}]*\})*\}/g, '')
    .replace(/\(scene: SceneTransition, opts\?: TransitionLoadingOptions\)/g, '(scene, opts)')
    .replace(/\(scene: SceneTransition, tipContext\?: \{ kind\?: string; species\?: string\[\] \}\)/g, '(scene, tipContext)')
    .replace(/\(tipContext\?: \{ kind\?: string; species\?: string\[\] \}\)/g, '(tipContext)')
    // 2026/12/10 追加(ロードバーの滑らかさ): 補間ヘルパーの型注釈
    .replace(/\((\w+): number\): number/g, '($1)')
    .replace(/\): \{ title: string; content: string \} \| null/g, ')')
    .replace(/\(stageNo: number\): \{ name: string; species: string\[\] \}/g, '(stageNo)')
    .replace(/: string\[\]/g, '')
    .replace(/: any\[\]/g, '')
    .replace(/\(name: string\)/g, '(name)')
    .replace(/\(idx: any\)/g, '(idx)')
    // 2026/12/16 ループ17: 保留タイマーのハンドル型(number | {cancel} | null)を除去
    .replace(/: number \| \{ cancel: \(\) => void \} \| null/g, '')
    .replace(/\(fn: \(\) => void, waitMs: number\): number \| \{ cancel: \(\) => void \}/g, '(fn, waitMs)')
    .replace(/\(timer: number \| \{ cancel: \(\) => void \} \| null\)/g, '(timer)')
    .replace(/\): void/g, ')')
    .replace(/: number;/g, ';')
    .replace(/: number =/g, ' =');
}

// ---------- (1) ローディング画面の土台 (modal-manager.ts) ----------
check('ローディングの文言に battle / stairs がある',
  modalSrc.includes("battle: { title: '戦闘準備中……'") && modalSrc.includes("stairs: { title: '2かいへ のぼる……'"));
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
check('ローディングの豆知識は getLoadingTip() から取り、題と内容を分けて出す',
  modalSrc.includes('getLoadingTip') && modalSrc.includes('tipTitleEl.textContent = tip.title')
  && modalSrc.includes('caption.textContent = tip.content'));
check('豆知識が取れなくてもローディングは出す(フォールバックあり)',
  modalSrc.includes('TRANSITION_LOADING_TIP_FALLBACK'));
check('hideTransitionLoading は is-exiting でフェードアウトし 320ms 後に片付ける',
  modalSrc.includes("screen.classList.add('is-exiting')") && modalSrc.includes('}, 320);'));
check('ローディングは自動では消えない(呼び出し側が hide する)',
  modalSrc.includes('自動では消えない'));
check('ローディング画面は既存の #scene-transition-screen を共用する(新しい WebGL コンテキストを作らない)',
  modalSrc.includes("document.getElementById('scene-transition-screen')") && !modalSrc.includes('createElement'));

// ---------- (1) 戦闘開始時のローディング (battle-ui.ts / battle-scene.ts) ----------
// 2026/12/07 変更(ロード画面の見直し): 最低表示時間は modal-manager.ts に一本化。
check('最低表示時間 TRANSITION_LOADING_MIN_MS がある(全遷移2600ms)',
  modalSrc.includes('const TRANSITION_LOADING_MIN_MS')
  && modalSrc.includes('battle: 2600') && modalSrc.includes('stairs: 2600')
  && modalSrc.includes('fall: 2600') && modalSrc.includes('start: 2600')
  && modalSrc.includes('cooking: 2600') && modalSrc.includes('stage: 2600'));
check('最低表示は hideTransitionLoading 側で残り時間を待つ',
  modalSrc.includes('transitionMinMs() - (transitionHideStartedAt - transitionLoadingShownAt)'));
check('非表示が始まるときに進捗を 100% へ寄せる',
  modalSrc.includes("barEl.style.width = '100%'"));
check('ローディング表示中はフィールドの時間を止める(isAnyOverlayVisible に含む)',
  modalSrc.includes('if (transitionLoadingVisible) return true;'));
check('出入りのフェードは is-entering → is-active の2段',
  modalSrc.includes("screen.classList.add('is-entering')") && cssSrc.includes('#scene-transition-screen.is-entering'));
check('戦闘側の旧しきい値(250ms/300ms)は廃止されている',
  !uiSrc.includes('const BATTLE_LOADING_DELAY_MS') && !uiSrc.includes('const BATTLE_LOADING_BEAT_MS'));
check('beginBattleWithLoading が定義され window 公開されている',
  uiSrc.includes('function beginBattleWithLoading(') && uiSrc.includes('(window as any).beginBattleWithLoading = beginBattleWithLoading'));
check('先読み済みならローディングを出さない(shouldShowBattleLoading が isBattlePrewarmedForStage を見る)',
  uiSrc.includes('function shouldShowBattleLoading(') && uiSrc.includes('window.isBattlePrewarmedForStage'));
check('beginBattleWithLoading は表示→rAF×2→重い処理→非表示の流れ',
  uiSrc.includes("window.showTransitionLoading('battle',") && uiSrc.includes('window.afterTwoFrames(finish)')
  && uiSrc.includes('window.hideTransitionLoading'));
// 2026/12/16 ループ17: 最低表示の残り待ちは保留タイマー経由になったため文字列を追随
check('速く終わっても最低表示までは見せてチラつきにしない(hide 側で遅延)',
  modalSrc.includes('transitionHideTimer = scheduleTransitionHeldTimeout'));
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
// 2026/12/16 追随: 実時間600msを保ったまま battleNow(仮想時計)基準になった。
// 仮想時計は1.0倍で実時間の0.75倍進むため、duration は 600*0.75。
check('playBattleStartRoar は 600ms の短い演出',
  effectsSrc.includes('const duration = 600 * 0.75;') && effectsSrc.includes('const start = battleNow();'));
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
  && uiSrc.includes("window.showTransitionLoading('battle',")
  && uiSrc.includes('startRound();'));
check('会話のあとのローディングは最低表示を見せてから startRound する(非表示開始のコールバック)',
  uiSrc.includes('window.hideTransitionLoading(() => startRound())'));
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
check('階段とゲートが分かれている(段は同色・踊り場は木・ゲートは柱と光る面)',
  mazeSrc.includes('new THREE.BoxGeometry(2.2, h, stepDepth), stepMat')
  && mazeSrc.includes('landingMat')
  && mazeSrc.includes('new THREE.PlaneGeometry(1.8, 2.2)')
  && !mazeSrc.includes('new THREE.BoxGeometry(2.2, 0.1, stepDepth), accent'));
// 2026/12/08 修正: ゲート裏へすり抜けられない・段に沈まない
check('ゲートの面に当たり判定がある', mazeSrc.includes("mazeWallColliders.push({ minX: x - 1.3, maxX: x + 1.3, minZ: z - 1.8, maxZ: z - 1.45 })"));
check('階段の確認ダイアログは上段に立ったときだけ出る',
  mainSrc.includes('stairsAtTop') && mainSrc.includes('gateDist < 2.0 && stairsAtTop'));
check('階段の段差でプレイヤーの高さが上がる', mazeSrc.includes('function updateStairsStepUp') && mainSrc.includes('updateStairsStepUp(dt)'));
check('ポータルに内側の明るい面がある', mazeSrc.includes('portalCore'));
// 2026/12/08 変更: ロード画面の歩行キャラは実キャラのアイコン
// modalSrc は既存の読み込みを使う
check('ロード画面は実キャラのアイコンを歩かせる', modalSrc.includes('renderTransitionWalkers') && modalSrc.includes('getPartyPortraitUrl'));
check('パーティが無いときは代表モンスターのアイコンで代用する', modalSrc.includes('getMonsterTypeIconUrl'));
check('showGateConfirm は階段のときにローディングを出す',
  mainSrc.includes("if (isStairs && typeof window.showTransitionLoading === 'function')")
  && mainSrc.includes("window.showTransitionLoading('stairs',"));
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
check('豆知識はカード状に整えられ、読みやすい幅と行間になっている',
  cssSrc.includes('.loading-tip-card') && cssSrc.includes('width: min(480px, 86vw)')
  && htmlSrc.includes('id="scene-transition-tip-card"') && htmlSrc.includes('id="scene-transition-tip-title"'));
// 2026/12/07 実機フィードバック: 豆知識は黒いテキストでメインにしない。
check('豆知識カードは黒系の文字で控えめ(太字900にしない)',
  cssSrc.includes('.loading-tip-card strong { font-size: clamp(14px, 3.2vw, 16px); font-weight: 700;')
  && cssSrc.includes('.loading-tip-card span:last-child { font-size: clamp(12.5px, 3vw, 14px); font-weight: 500;')
  && cssSrc.includes('background: rgba(255,250,238,.92);')
  && !cssSrc.includes('.loading-tip-card strong { font-size: clamp(15px, 3.6vw, 19px); font-weight: 900;'));
check('豆知識カードは進捗バーの下に置かれている(主役は景色とバー)',
  htmlSrc.indexOf('id="boot-loading-bar-outer"') < htmlSrc.indexOf('id="boot-loading-tip-card"')
  && htmlSrc.indexOf('class="scene-transition-bar-outer"') < htmlSrc.indexOf('id="scene-transition-tip-card"'));
check('豆知識ラベルに絵文字が無い',
  htmlSrc.includes('<span class="loading-tip-label">豆知識</span>')
  && htmlSrc.includes('<span id="scene-transition-tip-label" class="loading-tip-label">豆知識</span>')
  && !htmlSrc.includes('📖 豆知識'));
check('ロゴとバーの部品がある(HTML)',
  htmlSrc.includes('class="scene-transition-logo"') && htmlSrc.includes('class="scene-transition-bar-outer"')
  && htmlSrc.includes('class="scene-transition-bar"'));
check('全シーン共通で島の景色(丘・海・小道)と歩く食べ物キャラが出る',
  cssSrc.includes('.loading-ground') && htmlSrc.includes('class="loading-ground"')
  && htmlSrc.includes('scene-walker-cake') && htmlSrc.includes('scene-walker-berry'));
// 2026/12/07 実機フィードバック: 絵文字は安っぽく見えるためCSS図形にする。
const loadingHtml = htmlSrc.slice(htmlSrc.indexOf('id="boot-loading-screen"'), htmlSrc.indexOf('id="canvas-container"'));
check('ロード画面(起動+遷移)に食べ物などの絵文字が無い',
  !['🍙', '🥕', '🐟', '🍓', '🍰', '📖', '🧭'].some((e) => loadingHtml.includes(e))
  && !modalSrc.includes('🧭'));
check('食べ物キャラはCSS図形で描かれている(おにぎり・にんじん・さかな・いちご・ケーキ)',
  cssSrc.includes('.boot-food-rice::after') && cssSrc.includes('.scene-walker-rice::after')
  && cssSrc.includes('.scene-walker-carrot::after') && cssSrc.includes('.scene-walker-fish::after')
  && cssSrc.includes('.scene-walker-berry::before') && cssSrc.includes('.scene-walker-cake::before')
  && cssSrc.includes('clip-path: polygon(50% 4%, 95% 92%, 5% 92%)'));
check('シーンごとの空の色がある(battle/stairs/fall/cooking)',
  cssSrc.includes('#scene-transition-screen[data-scene="fall"]')
  && cssSrc.includes('#scene-transition-screen[data-scene="cooking"]')
  && cssSrc.includes('linear-gradient(180deg, rgb(74,105,132) 0%, rgb(42,70,96) 58%, rgb(24,44,64) 100%)'));
// 2026/12/10 ユーザー指摘: ロード画面周りの背景がうるさい。彩度と柄の動きを落とす。
check('ロード画面の背景は落ち着いた色と静かな景色になっている',
  cssSrc.includes('linear-gradient(180deg, rgb(246,205,170) 0%, rgb(225,154,132) 42%, rgb(176,96,94) 74%, rgb(112,62,70) 100%)')
  && cssSrc.includes('.loading-hill, .loading-sea, .loading-path { filter: saturate(.75) contrast(.96) brightness(1.02); }')
  && cssSrc.includes('.loading-sea::before { position: absolute; inset: 0; content: \'\'; opacity: .5; background: linear-gradient(180deg, rgba(255,255,255,.18), transparent 55%); animation: none; }')
  && cssSrc.includes('.loading-path::before { position: absolute; inset: 0; content: \'\'; border-radius: inherit; opacity: .45; background: linear-gradient(180deg, rgba(255,255,255,.16), transparent 60%); animation: none; }')
  && !cssSrc.includes('loading-sea-shimmer')
  && !cssSrc.includes('loading-path-move')
  && cssSrc.includes('animation: transition-food-walk 1.9s cubic-bezier(.36,.03,.62,.98) infinite')
  && cssSrc.includes('opacity: .28; animation: none;'));
check('バーは金色の実進捗バーで、流れる不定形アニメーションではない',
  cssSrc.includes('.scene-transition-bar {') && cssSrc.includes('var(--gold)')
  && cssSrc.includes('transition: width .15s linear')
  && !cssSrc.includes('transition-loading-bar-slide'));
check('起動画面にも豆知識カードと景色がある(HTML)',
  htmlSrc.includes('id="boot-loading-tip-card"') && htmlSrc.includes('id="boot-loading-tip-title"'));

// ---------- 状況に合ったテキスト(行き先・文脈別の豆知識) ----------
const knowledgeSrc = fs.readFileSync(path.join(root, 'js', 'knowledge.ts'), 'utf8');
const sailingSrc = fs.readFileSync(path.join(root, 'js', 'sailing.ts'), 'utf8');
const islandStageSrc = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8');
const islandLifeSrc = fs.readFileSync(path.join(root, 'js', 'island-life.ts'), 'utf8');
check('状況別の豆知識選択 getLoadingTipForContext がある(knowledge.ts)',
  knowledgeSrc.includes('function getLoadingTipForContext(')
  && knowledgeSrc.includes('window.getLoadingTipForContext = getLoadingTipForContext'));
check('豆知識は種族別→場面別→一般の順で選ぶ',
  knowledgeSrc.includes("entry.category === 'モンスター別'")
  && knowledgeSrc.includes("case 'sea':") && knowledgeSrc.includes("case 'cooking':")
  && knowledgeSrc.includes("case 'battle':"));
check('行き先表示の要素がある(HTML/CSS)',
  htmlSrc.includes('id="scene-transition-destination"') && cssSrc.includes('.scene-transition-destination'));
check('行き先名は未発見ステージで「？？？」になる(getStageLoadingInfo)',
  modalSrc.includes('function getStageLoadingInfo(') && modalSrc.includes('isSailDiscoveryBlocked'));
check('戦闘ローディングは行き先と種族の文脈を渡す(battle-ui.ts)',
  uiSrc.includes('function battleLoadingOptions(') && uiSrc.includes("kind: 'battle'") || uiSrc.includes('kind = \'battle\''));
check('海戦ローディングは海域名と海の文脈を渡す(battle-ui.ts)',
  uiSrc.includes('isSeaEncounter') && uiSrc.includes('getSailAreaName'));
check('階段ローディングは行き先と種族の文脈を渡す(main.ts)',
  mainSrc.includes("kind: 'stairs'") && mainSrc.includes('getStageLoadingInfo'));
check('落とし穴ローディングは行き先だけ添える(maze-generate.ts)',
  mazeSrc.includes("showTransitionLoading('fall'") && mazeSrc.includes('getStageLoadingInfo'));
check('料理ローディングは料理の文脈を渡す(island-life.ts)',
  islandLifeSrc.includes("tipContext: { kind: 'cooking' }"));
check('ステージ入場は行き先タイトルつきのロード画面を出す(island-stage.ts)',
  islandStageSrc.includes("showTransitionLoading('stage'") && islandStageSrc.includes('へ移動中…'));
check('船の到着は初回発見で島名を明かさない(sailing.ts)',
  sailingSrc.includes('firstDiscovery') && sailingSrc.includes("firstDiscovery ? '？？？'"));
check('船の到着は初回発見で種族別の豆知識も出さない(sailing.ts)',
  sailingSrc.includes('species: firstDiscovery ? []'));
check('海域移動と帰港も行き先つきのロード画面を出す(sailing.ts)',
  sailingSrc.includes('へ移動中…') && sailingSrc.includes('島へ帰る…'));
check('航行中はロード表示中に入力と敵船遭遇を止める(sailing.ts)',
  sailingSrc.includes('isTransitionLoadingVisible') && sailingSrc.includes('function sailInputBlocked()'));
check('海域移動はロードが消え始めるまで遷移中フラグを保つ(sailing.ts)',
  sailingSrc.includes('hideTransitionLoading(() => {') && sailingSrc.includes('sailTransitioning = false;'));
const storySrc = fs.readFileSync(path.join(root, 'js', 'story.ts'), 'utf8');
check('ロード表示中は会話をキーで進めず、演出も裏で出さない(story.ts)',
  storySrc.includes('isTransitionLoadingVisible') && storySrc.includes('isLoadingVisible()'));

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
    style: {},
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
    + '\nreturn { showTransitionLoading, hideTransitionLoading, afterTwoFrames, getTransitionLoadingTip, isTransitionLoadingVisible, getStageLoadingInfo };';
  const screenEl = makeStubEl();
  const titleEl = makeStubEl();
  const captionEl = makeStubEl();
  const progressEl = makeStubEl();
  const barEl = makeStubEl();
  const tipTitleEl = makeStubEl();
  const tipLabelEl = makeStubEl();
  const tipCardEl = makeStubEl();
  const destinationEl = makeStubEl();
  const fakeDocument = {
    getElementById: (id) => {
      if (id === 'scene-transition-screen') return screenEl;
      if (id === 'scene-transition-title') return titleEl;
      if (id === 'scene-transition-caption') return captionEl;
      if (id === 'scene-transition-progress') return progressEl;
      if (id === 'scene-transition-bar') return barEl;
      if (id === 'scene-transition-tip-title') return tipTitleEl;
      if (id === 'scene-transition-tip-label') return tipLabelEl;
      if (id === 'scene-transition-tip-card') return tipCardEl;
      if (id === 'scene-transition-destination') return destinationEl;
      return null;
    },
    querySelector: (sel) => (sel.includes('scene-transition-bar') ? barEl : null),
  };
  // window.setTimeout はコールバックを貯めて、テスト側で発火させる(最低表示の検証用)
  const windowTimers = [];
  const timeoutCalls = [];
  const intervalCalls = [];
  const intervalFns = [];
  let fakeScriptPercent = 31;
  let fakeNow = 1000;
  const fakePerformance = { now: () => fakeNow };
  const fireWindowTimer = (ms) => {
    const idx = windowTimers.findIndex((t) => t.ms === ms);
    if (idx < 0) return false;
    const [timer] = windowTimers.splice(idx, 1);
    timer.fn();
    return true;
  };
  const fakeWindow = {
    getLoadingTip: () => ({ title: 'テストの豆知識', content: 'テストの内容だよ' }),
    getLoadingTipForContext: (ctx) => (ctx && ctx.kind === 'sea'
      ? { title: '海の豆知識', content: '海の内容だよ' }
      : { title: 'テストの豆知識', content: 'テストの内容だよ' }),
    // 2026/12/06 追加(タイトル作り込み): 起動待ち(start)の進捗ポーリング用
    getGameScriptLoadProgress: () => ({ settled: 30, total: 97, coreDone: true, percent: fakeScriptPercent }),
    setTimeout: (fn, ms) => { windowTimers.push({ fn, ms }); timeoutCalls.push(ms); return windowTimers.length; },
    setInterval: (fn, ms) => { intervalCalls.push(ms); intervalFns.push(fn); return intervalCalls.length; },
    clearInterval: () => {},
    STAGES: [{ no: 1, name: 'ケーキのしま' }, { no: 11, name: '？？？' }],
    EVENT_STAGE_NAMES: { 101: 'カビた難破船' },
    ENEMY_TYPES: [{ name: 'チョコドロップ' }, { name: 'バースデーケーキ王' }, { name: 'ドーナツリング' }],
    STAGE_MOB_TYPE_IDX: { 1: [0, 2] },
    STAGE_BOSS_TYPE_IDX: { 1: 1 },
    isSailDiscoveryBlocked: (stageNo) => stageNo === 11,
  };
  const fakeRaf = (cb) => { cb(); return 1; };
  const fakeTimeout = (fn, ms) => { timeoutCalls.push(ms); fn(); return timeoutCalls.length; };
  const factory = new Function('window', 'document', 'requestAnimationFrame', 'setTimeout', 'clearTimeout', 'performance', 'SCENE_TRANSITION_COPY', code);
  const COPY = {
    battle: { title: '戦闘準備中……', caption: 'たべものたちが てくてく移動中……' },
    stairs: { title: '2かいへ のぼる……', caption: '階段を のぼっています……' },
    fall: { title: 'おちた！', caption: 'ゆかの下へ ずるずる……' },
    start: { title: 'ゲームの準備中…', caption: 'たべものたちが てくてく移動中……' },
    cooking: { title: '料理のじゅんび中', caption: '食材をもって 厨房へてくてく……' },
    stage: { title: '移動中…', caption: 'たべものたちが てくてく移動中……' },
  };
  const api = factory(fakeWindow, fakeDocument, fakeRaf, fakeTimeout, () => {}, fakePerformance, COPY);

  check('getTransitionLoadingTip は豆知識の題と内容を返す',
    JSON.stringify(api.getTransitionLoadingTip()) === JSON.stringify({ title: 'テストの豆知識', content: 'テストの内容だよ' }));
  fakeNow = 1000;
  api.showTransitionLoading('battle');
  check('showTransitionLoading(battle) は「戦闘準備中…」と豆知識カードを表示する',
    titleEl.textContent === '戦闘準備中……' && tipTitleEl.textContent === 'テストの豆知識'
    && captionEl.textContent === 'テストの内容だよ' && tipCardEl._classes.has('has-tip'));
  check('showTransitionLoading は画面を表示状態にする',
    screenEl._classes.has('is-active') && api.isTransitionLoadingVisible() === true);
  check('行き先が無いときは行き先表示を隠す',
    destinationEl.style.display === 'none');

  // 最低表示: 表示から500msで hide しても、残り2100ms(2600-500)待ってから消える
  fakeNow = 1500;
  let hiddenCount = 0;
  api.hideTransitionLoading(() => { hiddenCount++; });
  api.hideTransitionLoading(() => { hiddenCount++; });
  check('最低表示前は hide してもすぐには消えない(残り時間を待つ)',
    api.isTransitionLoadingVisible() === true && !screenEl._classes.has('is-exiting')
    && windowTimers.some((t) => t.ms === 2100));
  check('最低表示が終わるまで onHidden は呼ばれない', hiddenCount === 0);
  fireWindowTimer(2100);
  check('最低表示が終わると is-exiting でフェードアウトし 320ms 後に片付ける',
    screenEl._classes.has('is-exiting') && windowTimers.some((t) => t.ms === 320));
  check('非表示が始まると onHidden が全て呼ばれる(2件)', hiddenCount === 2);
  check('非表示が始まると進捗は 100% になる',
    barEl.style.width === '100%' && progressEl.textContent === '100%');
  check('hideTransitionLoading のあとは表示状態ではなくなる',
    api.isTransitionLoadingVisible() === false);
  const timersBeforeSecondHide = windowTimers.length;
  api.hideTransitionLoading();
  check('hideTransitionLoading を2回呼んでも余計なタイマーは増えない',
    windowTimers.length === timersBeforeSecondHide);
  fireWindowTimer(320);
  check('片付けで is-active が外れる', !screenEl._classes.has('is-active'));

  // 最低表示を過ぎていれば hide で即座に消え始める
  fakeNow = 10000;
  api.showTransitionLoading('stairs', { destination: 'ケーキのしま', tipContext: { kind: 'stairs', species: ['チョコドロップ'] } });
  check('showTransitionLoading(stairs) は「2かいへ のぼる…」と行き先を表示する',
    titleEl.textContent === '2かいへ のぼる……' && destinationEl.textContent === 'ケーキのしま'
    && destinationEl.style.display === '');
  fakeNow = 14000;
  api.hideTransitionLoading();
  check('最低表示を過ぎていれば hide で即座に消え始める',
    screenEl._classes.has('is-exiting') && api.isTransitionLoadingVisible() === false);
  fireWindowTimer(320);

  // 状況に合った豆知識と行き先タイトル(stage)
  fakeNow = 20000;
  api.showTransitionLoading('stage', { title: '？？？へ移動中…', tipContext: { kind: 'sea', species: [] } });
  check('stage は行き先タイトルと海の豆知識を表示する',
    titleEl.textContent === '？？？へ移動中…' && tipTitleEl.textContent === '海の豆知識'
    && captionEl.textContent === '海の内容だよ');
  fakeNow = 24000;
  api.hideTransitionLoading();
  fireWindowTimer(320);

  api.showTransitionLoading('fall', { destination: 'ケーキのしま' });
  check('showTransitionLoading(fall) は「おちた！」と固定文を表示する(豆知識なし)',
    titleEl.textContent === 'おちた！' && captionEl.textContent === 'ゆかの下へ ずるずる……'
    && tipLabelEl.style.display === 'none');
  fakeNow = 26000;
  api.hideTransitionLoading();
  fireWindowTimer(320);

  // 起動待ち(start)は読み込みの実進捗を％とバーで出す
  fakeNow = 30000;
  api.showTransitionLoading('start');
  check('showTransitionLoading(start) は進捗％を表示する',
    progressEl.textContent.includes('31%') && barEl.style.width === '31%');
  check('進捗はポーリングで更新される',
    intervalCalls.length >= 1);
  fakeNow = 34000;
  api.hideTransitionLoading();
  check('hideTransitionLoading で表示状態ではなくなり進捗は 100% になる',
    api.isTransitionLoadingVisible() === false
    && progressEl.textContent === 'ゲームのデータを読み込んでいます 100%');
  fireWindowTimer(320);

  // 進捗バーの滑らかさ: 目標へ飛ばずに寄り、後戻りせず、非表示決定後は
  // 最低表示の残り時間で 100% に届く(2026/12/10 ユーザー要望)
  const barWidth = () => parseFloat(barEl.style.width);
  const tickProgress = (steps) => {
    const fn = intervalFns[intervalFns.length - 1];
    const widths = [];
    for (let i = 0; i < steps; i++) { fakeNow += 33; fn(); widths.push(barWidth()); }
    return widths;
  };
  fakeNow = 40000;
  api.showTransitionLoading('battle');
  const battleWidths = tickProgress(30);
  check('進捗バーは少しずつ進み、1回の更新で飛ばない',
    battleWidths.every((w, i) => i === 0 || (w >= battleWidths[i - 1] && w - battleWidths[i - 1] < 8)));
  check('進捗バーは表示中 90% を超えない', battleWidths[battleWidths.length - 1] <= 90);
  api.hideTransitionLoading();
  const finishWidths = tickProgress(80);
  check('非表示が決まると進捗バーは滑らかに 100% へ届く',
    finishWidths[finishWidths.length - 1] >= 99.9
    && finishWidths.every((w, i) => i === 0 || w >= finishWidths[i - 1]));
  fireWindowTimer(2600 - 990); // 残り時間のタイマー(表示から990msで hide)
  check('最低表示が終わると進捗は 100% のまま消え始める',
    barEl.style.width === '100%' && screenEl._classes.has('is-exiting'));
  fireWindowTimer(320);

  fakeScriptPercent = 31;
  fakeNow = 50000;
  api.showTransitionLoading('start');
  fakeScriptPercent = 80;
  const startWidths = tickProgress(3);
  check('起動待ちの進捗は実進捗へ一気に飛ばずに寄る',
    startWidths[0] > 31 && startWidths[0] < 60);
  const startWidths2 = tickProgress(40);
  check('起動待ちの進捗は実進捗へ近づく',
    startWidths2[startWidths2.length - 1] > 78 && startWidths2[startWidths2.length - 1] <= 80);
  fakeScriptPercent = 50;
  const startWidths3 = tickProgress(10);
  check('実進捗が下がっても表示は後戻りしない',
    startWidths3.every((w) => w >= startWidths2[startWidths2.length - 1] - 0.001));
  fakeNow = 54000;
  api.hideTransitionLoading();
  fireWindowTimer(320);

  // getStageLoadingInfo: 未発見ステージは「？？？」、種族はモブ+ボス
  const info1 = api.getStageLoadingInfo(1);
  check('getStageLoadingInfo はステージ名と種族(モブ+ボス)を返す',
    info1.name === 'ケーキのしま'
    && info1.species.includes('チョコドロップ') && info1.species.includes('バースデーケーキ王'));
  const info11 = api.getStageLoadingInfo(11);
  check('getStageLoadingInfo は未発見ステージの名前を「？？？」にする',
    info11.name === '？？？');
  const info101 = api.getStageLoadingInfo(101);
  check('getStageLoadingInfo はイベントステージ名も返す',
    info101.name === 'カビた難破船');

  let rafCalled = false;
  api.afterTwoFrames(() => { rafCalled = true; });
  check('afterTwoFrames はコールバックを呼ぶ', rafCalled === true);

  // rAF が無い環境では setTimeout で代替する
  const apiNoRaf = factory(fakeWindow, fakeDocument, undefined, fakeTimeout, () => {}, fakePerformance, COPY);
  let fallbackCalled = false;
  const timeoutsBefore = timeoutCalls.length;
  apiNoRaf.afterTwoFrames(() => { fallbackCalled = true; });
  check('afterTwoFrames は rAF が無ければ setTimeout(32ms) で代替する',
    fallbackCalled === true && timeoutCalls.slice(timeoutsBefore).includes(32));

  // 豆知識が取れないときはフォールバック文になる
  const fakeWindowNoTip = { getLoadingTip: () => null, setTimeout: fakeWindow.setTimeout };
  const apiNoTip = factory(fakeWindowNoTip, fakeDocument, fakeRaf, fakeTimeout, () => {}, fakePerformance, COPY);
  check('豆知識が取れないときは null になる (描画側がフォールバック文を出す)',
    apiNoTip.getTransitionLoadingTip() === null);
}

// ---------- 実行時チェック: 戦闘開始のほえ演出 (battle-effects.ts を抜き出して動かす) ----------
const roarCode = extractFunctionTo(effectsSrc,
  'function playBattleStartRoar(', 'window.playBattleStartRoar = playBattleStartRoar;');
// 2026/12/15 追随: ほえ演出は待機上書き防止に begin/endOverlayMotion を
// 呼ぶようになった。単体抽出では未定義になるため、実物の補助関数も
// 一緒に抜き出して前に付ける(スタブではなく実コードで数える)。
const overlayCode = extractFunctionTo(effectsSrc,
  'function beginOverlayMotion(', 'function triggerSupportSkillMotion(');
check('playBattleStartRoar を抜き出せた', !!roarCode);
check('begin/endOverlayMotion を抜き出せた', !!overlayCode);
if (roarCode && overlayCode) {
  const code = stripTsAnnotations(overlayCode)
    // loop12: overlay 予約管理(interface/ジェネリクス)も一緒に抜き出されるため型だけ外す
    .replace(/interface OverlayMotionHandle \{[\s\S]*?\n\}/, '')
    .replace('new Set<OverlayMotionHandle>()', 'new Set()')
    .replace('function startOverlayMotion(mesh: any, onCancel?: () => void): OverlayMotionHandle', 'function startOverlayMotion(mesh, onCancel)')
    .replace('let rafId: number | null = null;', 'let rafId = null;')
    .replace('const handle: OverlayMotionHandle = {', 'const handle = {')
    .replace('schedule(fn: () => void) {', 'schedule(fn) {')
    .replace(/complete\(\): void \{/g, 'complete() {')
    .replace(/cancel\(\): void \{/g, 'cancel() {')
    .replace('(models: any[])', '(models)')
    .replace(/\(window as any\)\./g, 'window.')
    .replace(/\(mesh: any\)/g, '(mesh)') // stripTsAnnotations が ): void を先に外す + '\n'
    + stripTsAnnotations(roarCode)
    .replace('function playBattleStartRoar(mesh: BattleObject3DLike | null, isBoss: boolean, onDone: () => void)', 'function playBattleStartRoar(mesh, isBoss, onDone)')
    .replace('(cancelled: boolean)', '(cancelled)')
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
  // 2026/12/16 追随: battleNow(仮想時計)を使うようになったため、同じ進み方の偽時計を渡す
  const fakeBattleNow = () => { const v = fakeNow; fakeNow += 150; return v; };
  const factory = new Function('window', 'performance', 'requestAnimationFrame', 'battleNow', 'cancelAnimationFrame', code);
  const playBattleStartRoar = factory(fakeWindow, fakePerformance, fakeRaf, fakeBattleNow, () => {});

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
  check('playBattleStartRoar は終わったらオーバーレイ数を戻す',
    mesh.userData.overlayMotionCount === 0);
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
