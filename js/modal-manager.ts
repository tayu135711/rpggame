// Trial scope: callers must use closeModal for every managed close until
// additional modal types are migrated to this manager.
const managedModalIds = new Set<string>();
let sceneTransitionTimer: number | null = null;
let sceneTransitionCleanupTimer: number | { cancel: () => void } | null = null;

type SceneTransition = 'cooking' | 'battle' | 'stairs' | 'fall' | 'start' | 'stage';

const SCENE_TRANSITION_COPY: Record<SceneTransition, { title: string; caption: string }> = {
  cooking: { title: '料理のじゅんび中', caption: '食材をもって 厨房へてくてく……' },
  // 2026/12/03 追加(dc): 戦闘開始・階段上昇のローディング。caption は表示時に豆知識1行へ差し替える。
  battle: { title: '戦闘準備中……', caption: 'たべものたちが てくてく移動中……' },
  stairs: { title: '2かいへ のぼる……', caption: '階段を のぼっています……' },
  // 2026/12/03 追加(dj): 落とし穴で下の階へ落ちるときのローディング。
  fall: { title: 'おちた！', caption: 'ゆかの下へ ずるずる……' },
  // 2026/12/04 追加(後読み分割): タイトルで「つづきから/はじめから」を押した時点で
  // 後読みスクリプト(戦闘など)がまだ揃っていないときの待ち表示。
  start: { title: 'ゲームの準備中……', caption: 'たべものたちが てくてく移動中……' },
  // 2026/12/07 追加(ロード画面の見直し): ステージ入場・海域移動・帰港。
  // タイトルは呼び出し側が「○○へ移動中…」のように行き先で上書きする。
  stage: { title: '移動中……', caption: 'たべものたちが てくてく移動中……' },
};

// 2026/12/03 追加(dc): ローディング画面(戦闘開始・階段上昇)。
// 同期的な重い処理の前に表示し、ブラウザに1回描画させてから重い処理へ進む。
// playScreenTransition と違い、自動では消えない(重い処理が終わった呼び出し側が hideTransitionLoading を呼ぶ)。
// 画面は #scene-transition-screen を共用する(新しい WebGL コンテキストは作らない)。
// 2026/12/07 変更(ロード画面の見直し): 処理が早く終わっても豆知識が読み切れる
// 長さは表示する最低表示時間を入れた(実機フィードバック「短すぎる」)。
// hideTransitionLoading は最低表示を過ぎるまで実際の非表示を遅らせる。
// 進捗バーは実進捗(start)または最低表示への近づき具合に追随し、非表示が
// 始まるときに 100% へ寄せる。表示中は isAnyOverlayVisible 経由で
// フィールドの時間が止まるので、最低表示中のタップで二重遷移しない。
const TRANSITION_LOADING_TIP_FALLBACK = 'たべものたちが てくてく移動中……';
const TRANSITION_LOADING_MIN_MS: Record<SceneTransition, number> = {
  battle: 2600,
  stairs: 2600,
  fall: 2600,
  start: 2600,
  cooking: 2600,
  stage: 2600,
};

// 2026/12/07 追加(ロード画面の見直し): 状況に合った表示のための追加情報。
// destination は行き先表示(例: ステージ名)、title は見出しの上書き
// (例: 「○○へ移動中…」)、tipContext は豆知識の選択文脈。
interface TransitionLoadingOptions {
  destination?: string;
  title?: string;
  tipContext?: { kind?: string; species?: string[] };
}

/**
 * ステージ番号から、ロード画面に出す行き先名と、そのステージの種族名を引く。
 * 未発見ステージ(船でまだ発見していない)は「？？？」にして島名を明かさない。
 * ステージ11の名前は STAGES 側でも「？？？」なので二重に守られる。
 */
function getStageLoadingInfo(stageNo: number): { name: string; species: string[] } {
  const w = window as any;
  let name = '？？？';
  const stages: any[] = Array.isArray(w.STAGES) ? w.STAGES : [];
  const found = stages.find((st) => st && st.no === stageNo);
  if (found && typeof found.name === 'string') name = found.name;
  else if (w.EVENT_STAGE_NAMES && typeof w.EVENT_STAGE_NAMES[stageNo] === 'string') name = w.EVENT_STAGE_NAMES[stageNo];
  // 未解放・未発見のステージは、名前だけでなく出現種族も伏せる
  // (呼び出し側が渡し忘れても正体が漏れないようにする)。
  const concealed = (found && found.unlocked === false)
    || (typeof w.isSailDiscoveryBlocked === 'function' && w.isSailDiscoveryBlocked(stageNo));
  if (concealed) return { name: '？？？', species: [] };

  const species: string[] = [];
  const enemyTypes: any[] = Array.isArray(w.ENEMY_TYPES) ? w.ENEMY_TYPES : [];
  const pushSpecies = (idx: any) => {
    const type = typeof idx === 'number' ? enemyTypes[idx] : null;
    if (type && typeof type.name === 'string' && !species.includes(type.name)) species.push(type.name);
  };
  const mobs = w.STAGE_MOB_TYPE_IDX ? w.STAGE_MOB_TYPE_IDX[stageNo] : null;
  if (Array.isArray(mobs)) mobs.forEach(pushSpecies);
  const boss = w.STAGE_BOSS_TYPE_IDX ? w.STAGE_BOSS_TYPE_IDX[stageNo] : null;
  // loop15: ステージ17はクリア前だけ仮の姿の題材にし、最終形態を先出ししない。
  // ステージ11は表に無いためバーガーファイター(idx95)を補う。
  if (stageNo === 17 && !(found && found.cleared)) pushSpecies(68);
  else if (stageNo === 11) pushSpecies(95);
  else if (Array.isArray(boss)) boss.forEach(pushSpecies);
  else pushSpecies(boss);
  return { name, species };
}
const TRANSITION_LOADING_MIN_REDUCED_MS = 600;
let transitionLoadingVisible = false;
let transitionLoadingScene: SceneTransition | null = null;
let transitionLoadingShownAt = 0;
let transitionHideRequested = false;
let transitionHideTimer: number | { cancel: () => void } | null = null;
let transitionOnHiddenCallbacks: Array<() => void> = [];
let transitionProgressValue = 0;
// 2026/12/10 追加(ロードバーの滑らかさ): 表示側の補間状態。
// 実進捗(start)や経過時間(他シーン)で決まる目標値へ、経過時間に応じた
// 割合で寄せるため、前回更新時刻と、非表示要求時点の値・残り時間を持つ。
let transitionProgressLastAt = 0;
let transitionProgressFirstUpdate = true;
let transitionHideStartedAt = 0;
let transitionValueAtHide = 0;
let transitionRemainingAtHide = 0;

function transitionNowMs(): number {
  return (typeof performance !== 'undefined' && typeof performance.now === 'function')
    ? performance.now() : Date.now();
}

// 2026/12/16 修正(モーション点検ループ17): ロード画面の最低表示・進捗は
// 実時間で数えていたため、縦持ちゲートやタブ非表示の間に豆知識の読み時間
// (2600ms)が消費され、横に戻した瞬間に消えていた。保留中は開始時刻を
// ずらして経過を止める(最低表示・進捗の式は不変)。isPortraitOrientationBlocked
// は本ファイル後半の定義を使う(関数宣言のため巻き上げで参照できる)。
function transitionHeldNow(): boolean {
  return (typeof isPortraitOrientationBlocked === 'function' && isPortraitOrientationBlocked())
    || (typeof document !== 'undefined' && document.visibilityState === 'hidden');
}
function scheduleTransitionHeldTimeout(fn: () => void, waitMs: number): number | { cancel: () => void } {
  const schedule = (window as any).scheduleHeldTimeout;
  if (typeof schedule === 'function') return schedule(fn, waitMs);
  return window.setTimeout(fn, waitMs);
}
function cancelTransitionTimer(timer: number | { cancel: () => void } | null): void {
  if (timer === null) return;
  if (typeof timer === 'object') timer.cancel();
  else clearTimeout(timer);
}

function transitionMinMs(): number {
  const reduceMotion = typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) return TRANSITION_LOADING_MIN_REDUCED_MS;
  return transitionLoadingScene ? TRANSITION_LOADING_MIN_MS[transitionLoadingScene] : 2600;
}

function getTransitionLoadingTip(tipContext?: { kind?: string; species?: string[] }): { title: string; content: string } | null {
  try {
    const w = window as any;
    // 2026/12/07 追加(ロード画面の見直し): 文脈があれば状況に合う豆知識を優先する。
    const tip = (tipContext && typeof w.getLoadingTipForContext === 'function')
      ? w.getLoadingTipForContext(tipContext)
      : (typeof w.getLoadingTip === 'function' ? w.getLoadingTip() : null);
    if (tip && tip.title && tip.content) return tip;
  } catch (e) { /* 豆知識が取れなくてもローディング自体は出す */ }
  return null;
}

// 豆知識カードの描画。fall は驚きの間を殺さないよう固定文だけにする。
function renderTransitionTip(scene: SceneTransition, tipContext?: { kind?: string; species?: string[] }): void {
  const labelEl = document.getElementById('scene-transition-tip-label');
  const tipTitleEl = document.getElementById('scene-transition-tip-title');
  const caption = document.getElementById('scene-transition-caption');
  const cardEl = document.getElementById('scene-transition-tip-card');
  const tip = scene === 'fall' ? null : getTransitionLoadingTip(tipContext);
  if (tip) {
    if (labelEl) labelEl.style.display = '';
    if (tipTitleEl) { tipTitleEl.textContent = tip.title; tipTitleEl.style.display = ''; }
    if (caption) caption.textContent = tip.content;
    if (cardEl) cardEl.classList.add('has-tip');
  } else {
    if (labelEl) labelEl.style.display = 'none';
    if (tipTitleEl) { tipTitleEl.textContent = ''; tipTitleEl.style.display = 'none'; }
    if (caption) caption.textContent = scene === 'fall'
      ? SCENE_TRANSITION_COPY.fall.caption : TRANSITION_LOADING_TIP_FALLBACK;
    if (cardEl) cardEl.classList.remove('has-tip');
  }
}

/**
 * ロード画面の下部を歩くキャラクター (2026/12/08 変更)。
 * CSSで描いた食べ物イラストではなく、実際にゲームにいるキャラの
 * アイコン(パーティのポートレート)を使う。パーティがまだ無い起動時は
 * 代表モンスターのアイコンで代用する。
 */
function renderTransitionWalkers(): void {
  if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return;
  const wrap = document.querySelector('.scene-transition-food');
  if (!wrap) return;
  const w = window as any;
  const urls: string[] = [];
  const fighters: any[] = [];
  if (w.TRAINER) fighters.push(w.TRAINER);
  if (Array.isArray(w.party)) fighters.push(...w.party);
  for (const f of fighters.slice(0, 5)) {
    let url = '';
    try {
      if (typeof w.getPartyPortraitUrl === 'function') url = w.getPartyPortraitUrl(f) || '';
      if (!url && typeof w.getFighterIconUrl === 'function') url = w.getFighterIconUrl(f) || '';
    } catch (e) { url = ''; }
    if (url) urls.push(url);
  }
  // 仲間が少ないうちは代表モンスターのアイコンで5体まで補う
  if (urls.length < 5 && Array.isArray(w.ENEMY_TYPES) && typeof w.getMonsterTypeIconUrl === 'function') {
    [2, 3, 0, 5, 4].forEach(i => {
      if (urls.length >= 5) return;
      try {
        const t = w.ENEMY_TYPES[i];
        if (t) { const u = w.getMonsterTypeIconUrl(t, false); if (u) urls.push(u); }
      } catch (e) { /* 1体取れなくても次へ */ }
    });
  }
  if (!urls.length) return; // 取れなければ従来のイラストのまま
  wrap.innerHTML = urls.map((u, i) =>
    `<img class="scene-walker-icon" src="${u}" alt="" aria-hidden="true" style="left:${6 + i * 19}%; animation-delay:${(-0.18 * i).toFixed(2)}s">`
  ).join('');
}

function showTransitionLoading(scene: SceneTransition, opts?: TransitionLoadingOptions): void {
  const screen = document.getElementById('scene-transition-screen');
  if (!screen) return;
  if (sceneTransitionTimer !== null) clearTimeout(sceneTransitionTimer);
  if (sceneTransitionCleanupTimer !== null) { cancelTransitionTimer(sceneTransitionCleanupTimer); sceneTransitionCleanupTimer = null; }
  if (transitionHideTimer !== null) { cancelTransitionTimer(transitionHideTimer); transitionHideTimer = null; }
  transitionHideRequested = false;
  transitionOnHiddenCallbacks = [];
  transitionLoadingScene = scene;
  transitionLoadingShownAt = transitionNowMs();
  transitionProgressValue = 0;
  transitionProgressLastAt = transitionLoadingShownAt;
  transitionProgressFirstUpdate = true;
  transitionHideStartedAt = 0;
  transitionValueAtHide = 0;
  transitionRemainingAtHide = 0;
  screen.classList.remove('is-active', 'is-exiting');
  screen.dataset.scene = scene;
  const copy = SCENE_TRANSITION_COPY[scene];
  const title = document.getElementById('scene-transition-title');
  if (title) title.textContent = (opts && opts.title) ? opts.title : copy.title;
  const destinationEl = document.getElementById('scene-transition-destination');
  if (destinationEl) {
    if (opts && opts.destination) {
      destinationEl.textContent = opts.destination;
      destinationEl.style.display = '';
    } else {
      destinationEl.textContent = '';
      destinationEl.style.display = 'none';
    }
  }
  renderTransitionTip(scene, opts ? opts.tipContext : undefined);
  renderTransitionWalkers();
  screen.setAttribute('aria-hidden', 'false');
  // 出入りのフェードを滑らかにする: まず透明で表示し、次のフレームで
  // 不透明化する(rAF が無い環境では即時)。
  screen.classList.add('is-entering');
  void screen.offsetWidth;
  const activate = () => { screen.classList.remove('is-entering'); screen.classList.add('is-active'); };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(activate);
  else activate();
  transitionLoadingVisible = true;
  startTransitionProgressLoop();
}

let transitionProgressTimer: number | null = null;
// 2026/12/10 変更(ロードバーの滑らかさ): 目標値へ一気に合わせず、
// 経過時間に応じた割合(指数補間)で寄せる。実進捗がまとめて進んでも
// バーは飛ばず、止まっている間も目標へ静かに近づく。表示値は決して
// 後戻りしない。非表示が決まったら、最低表示の残り時間でちょうど
// 100% に届くよう目標を配分し、消える瞬間の跳ねをなくす。
function transitionEaseOutCubic(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - c, 3);
}
function transitionProgressTarget(now: number): number {
  if (transitionHideRequested) {
    if (transitionRemainingAtHide <= 0) return 100;
    const t = (now - transitionHideStartedAt) / transitionRemainingAtHide;
    return transitionValueAtHide + (100 - transitionValueAtHide) * transitionEaseOutCubic(t);
  }
  if (transitionLoadingScene === 'start') {
    // 起動待ち(start)は読み込みの実進捗が目標(進捗は src/main.ts が
    // 公開する getGameScriptLoadProgress)。表示は目標を超えない。
    const w = window as any;
    const progress = (typeof w.getGameScriptLoadProgress === 'function') ? w.getGameScriptLoadProgress() : null;
    const real = progress ? progress.percent : 0;
    return Math.min(99, real);
  }
  const elapsed = now - transitionLoadingShownAt;
  const minMs = transitionMinMs();
  if (elapsed <= minMs) return 90 * transitionEaseOutCubic(elapsed / minMs);
  // 最低表示を過ぎてもまだ表示中(重い準備中)は、90% から 97% へ
  // ゆっくり寄せて止まって見えないようにする(100% は非表示決定後)。
  return 90 + 7 * (1 - Math.exp(-(elapsed - minMs) / 4000));
}
function updateTransitionProgress(): void {
  const progressEl = document.getElementById('scene-transition-progress');
  const barEl = document.getElementById('scene-transition-bar');
  const now = transitionNowMs();
  // 保留中(縦持ち・タブ非表示)は開始時刻をずらして経過を止める。
  // 進捗目標も平滑化も進まないので、横に戻した瞬間にバーが跳ばない。
  const heldMs = transitionHeldNow() && transitionProgressLastAt
    ? Math.max(0, now - transitionProgressLastAt) : 0;
  if (heldMs > 0) {
    transitionLoadingShownAt += heldMs;
    if (transitionHideStartedAt) transitionHideStartedAt += heldMs;
  }
  const target = transitionProgressTarget(now);
  if (transitionProgressFirstUpdate) {
    // 最初の1回だけ目標へ合わせる(start は実進捗から始めるため。
    // 他シーンは経過0で目標0なので従来どおり0から始まる)。
    transitionProgressValue = target;
    transitionProgressFirstUpdate = false;
  } else {
    const dt = heldMs > 0 ? 0 : Math.min(100, Math.max(1, now - transitionProgressLastAt));
    if (target > transitionProgressValue) {
      const tau = transitionHideRequested ? 120 : 200;
      transitionProgressValue += (target - transitionProgressValue) * (1 - Math.exp(-dt / tau));
      if (target - transitionProgressValue < 0.05) transitionProgressValue = target;
    }
    // 目標が下がっても表示は後戻りしない(実進捗の揺れ対策)。
    transitionProgressValue = Math.min(100, Math.max(0, transitionProgressValue));
  }
  transitionProgressLastAt = now;
  const shownPct = transitionProgressValue >= 99.95 ? 100 : Math.min(99, Math.round(transitionProgressValue));
  if (progressEl) {
    progressEl.textContent = transitionLoadingScene === 'start'
      ? `ゲームのデータを読み込んでいます ${shownPct}%`
      : `${shownPct}%`;
  }
  if (barEl) barEl.style.width = `${transitionProgressValue}%`;
}
function startTransitionProgressLoop(): void {
  stopTransitionProgressLoop();
  updateTransitionProgress();
  if (typeof window.setInterval === 'function') {
    transitionProgressTimer = window.setInterval(updateTransitionProgress, 33);
  }
}
function stopTransitionProgressLoop(): void {
  if (transitionProgressTimer !== null) { clearInterval(transitionProgressTimer); transitionProgressTimer = null; }
}

function finishHideTransitionLoading(): void {
  const screen = document.getElementById('scene-transition-screen');
  transitionLoadingVisible = false;
  transitionHideRequested = false;
  stopTransitionProgressLoop();
  const barEl = document.getElementById('scene-transition-bar');
  if (barEl) barEl.style.width = '100%';
  const progressEl = document.getElementById('scene-transition-progress');
  if (progressEl) progressEl.textContent = transitionLoadingScene === 'start'
    ? 'ゲームのデータを読み込んでいます 100%' : '100%';
  if (screen) {
    screen.classList.remove('is-entering');
    screen.classList.add('is-exiting');
    screen.setAttribute('aria-hidden', 'true');
    // フェードアウトの片付けも保留中は消費しない(320msは不変)
    const cleanupTimer = scheduleTransitionHeldTimeout(() => {
      screen.classList.remove('is-active', 'is-exiting');
      sceneTransitionCleanupTimer = null;
    }, 320);
    sceneTransitionCleanupTimer = cleanupTimer;
  }
  const callbacks = transitionOnHiddenCallbacks;
  transitionOnHiddenCallbacks = [];
  callbacks.forEach((cb) => cb());
}

function hideTransitionLoading(onHidden?: () => void): void {
  const screen = document.getElementById('scene-transition-screen');
  if (!screen || !transitionLoadingVisible) {
    if (onHidden) onHidden();
    return;
  }
  if (onHidden) transitionOnHiddenCallbacks.push(onHidden);
  if (transitionHideRequested) return;
  transitionHideRequested = true;
  transitionHideStartedAt = transitionNowMs();
  transitionValueAtHide = transitionProgressValue;
  const remaining = transitionMinMs() - (transitionHideStartedAt - transitionLoadingShownAt);
  transitionRemainingAtHide = Math.max(0, remaining);
  if (remaining <= 0) {
    finishHideTransitionLoading();
    return;
  }
  // 最低表示の残り待ちも保留中は消費しない(残り時間の計算は不変)
  transitionHideTimer = scheduleTransitionHeldTimeout(() => {
    transitionHideTimer = null;
    finishHideTransitionLoading();
  }, remaining);
}

function isTransitionLoadingVisible(): boolean {
  return transitionLoadingVisible;
}

// 2026/12/03 追加(dc): rAF ×2 で1フレーム譲る。表示したオーバーレイをブラウザに
// 1回描画させてから、同期的な重い処理へ進むためのもの。rAF が無い環境では setTimeout で代替する。
function afterTwoFrames(cb: () => void): void {
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => requestAnimationFrame(cb));
  } else {
    setTimeout(cb, 32);
  }
}
(window as any).showTransitionLoading = showTransitionLoading;
(window as any).hideTransitionLoading = hideTransitionLoading;
(window as any).isTransitionLoadingVisible = isTransitionLoadingVisible;
(window as any).afterTwoFrames = afterTwoFrames;
(window as any).getStageLoadingInfo = getStageLoadingInfo;

function playScreenTransition(scene: SceneTransition, enter: () => void, opts?: TransitionLoadingOptions): void {
  const screen = document.getElementById('scene-transition-screen');
  if (!screen) {
    enter();
    return;
  }
  // 2026/12/07 変更(ロード画面の見直し): 表示・豆知識・最低表示は
  // showTransitionLoading / hideTransitionLoading に一本化した。
  // enter() は従来どおり表示直後に実行し、画面の裏で遷移先を用意する。
  showTransitionLoading(scene, opts);
  enter();
  hideTransitionLoading();
}

function openModal(modalId: string, display = 'flex'): boolean {
  const modal = document.getElementById(modalId);
  if (!modal) return false;
  modal.style.display = display;
  managedModalIds.add(modalId);
  return true;
}

function closeModal(modalId: string): boolean {
  const modal = document.getElementById(modalId);
  if (!modal) return false;
  modal.style.display = 'none';
  managedModalIds.delete(modalId);
  return true;
}

function isAnyModalOpen(): boolean {
  return managedModalIds.size > 0;
}

/* ---------------------------------------------------------
   状態の組み合わせ対策 (2026/12/05 追加・実機指摘の重点対応)
   「開いているか」の判定が、モーダルごとに手作業のID列挙や開閉フラグの
   同期に依存していると、新しいモーダルを足すたびに「見えているのに
   フィールド/島の時間が止まらない」「閉じ忘れて次の場面に残る」が
   再発してきた (isFieldMenuOpen / isIslandMenuOpen の追記履歴が実例)。
   ここでは DOM 上の「実際に見えているか」を唯一の基準にする。
   対象: .modal-overlay 全般、PvPルーム (.pvp-overlay、hidden 属性で開閉)、
   図鑑の新規登録ポップ (#dex-new-registration、.modal-overlay ではない)。
--------------------------------------------------------- */
// 2026/12/16 修正(モーション点検ループ11): 市場103の屋台モーダルは
// コード生成で .modal-overlay クラスが無く、共通検出から漏れて表示中も
// フィールド時間が進んでいた。IDで走査対象へ載せる(見た目のCSSは
// インライン指定のまま変えないためクラスは付けない)。
// 2026/12/25修正(周BG): 村の店モーダルもコード生成で .modal-overlay が無く、
// 共通検出・焦点範囲・場面遷移の掃除から漏れていた。屋台と同じくIDで載せる。
// 2026/12/26修正(周BZ): 実習オーバーレイ(捕獲/ラッピング/期限探し)も
// コード生成で .modal-overlay が無く、共通検出・焦点範囲・掃除から漏れて
// いた。表示中もTab/Enterで背後のあそびかた・戦闘コマンドを操作でき、
// X/Escapeで背後の画面だけ閉じ、場面遷移後も実習が残って「本番へ進む」が
// 遅れて発火し得た。クラスで走査対象へ載せる(見た目のCSSは変えない)。
// 2026/12/26修正(周CO): 戦闘メニュー(リタイア/とじる)・お宝引き上げ・
// エンディング・記念撮影も .modal-overlay が無く漏れていた。表示中も
// Tab/Enterで背後の戦闘コマンド・操船・島メニューを操作でき、場面遷移の
// 掃除でも残っていた。IDで走査対象へ載せる(見た目のCSSは変えない)。
const OVERLAY_SCAN_SELECTOR = '.modal-overlay, .pvp-overlay, #dex-new-registration, #market-stall-modal, #village-shop-modal, #nutrition-trial-overlay, .fridge-practice-overlay, #battle-menu-panel, #sail-salvage-overlay, #ending-overlay, #feast-photo-overlay';

function isOverlayElementVisible(el: Element): boolean {
  const e = el as HTMLElement;
  if (e.classList.contains('pvp-overlay')) return !e.hidden;
  if (e.hidden) return false;
  if (e.style.display === 'flex' || e.style.display === 'block' || e.classList.contains('show')) return true;
  if (e.style.display === 'none') return false;
  // 2026/12/17 修正(夜間点検): イベント106のオーバーレイは開いている間だけ
  // DOMに存在し、表示はCSS(.nutrition-trial-overlay{display:flex})で決まる。
  // inline display が空のため走査対象へ載せただけでは「見えていない」判定になり、
  // 裏の島が動き続けていた。存在していれば表示中として扱う。
  if (e.id === 'nutrition-trial-overlay') return true;
  // 2026/12/26修正(周BZ): 実習オーバーレイも開いている間だけDOMに存在し、
  // 表示はCSS(.fridge-practice-overlay{display:flex})で決まる。
  // 存在していれば表示中として扱う(イベント106と同じ)。
  if (e.classList.contains('fridge-practice-overlay')) return true;
  // 2026/12/26修正(周CO): エンディング・記念撮影も開いている間だけDOMに
  // 存在し、表示はCSSで決まる。存在していれば表示中として扱う。
  if (e.id === 'ending-overlay' || e.id === 'feast-photo-overlay') return true;
  // 2026/12/08 追加(重なり不具合): hidden属性の付け外しで開閉するモーダル
  // (協力・アリーナ・機能別画面)は inline display が空のため、上の判定では
  // 「見えていない」ことになり掃除(closeAllVisibleOverlays)から漏れていた。
  // inline で決まらない要素だけ計算済みスタイルで判定する。
  // 対象は hidden属性で開閉するモーダル(協力・アリーナ・機能別画面・PvP)に限る。
  // それ以外の .modal-overlay は CSS の #id 指定や opacity で隠すものがあり、
  // 計算済みスタイルだけで「見えている」と誤判定すると島の時間が止まり、
  // 話しかけ等の近接判定が動かなくなる(2026/12/09 e2eで確認)。
  const hiddenManaged = e.id === 'coop-modal' || e.id === 'arena-modal'
    || e.classList.contains('online-feature-overlay') || e.classList.contains('pvp-overlay');
  if (!hiddenManaged) return false;
  try {
    const cs = getComputedStyle(e);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
  } catch (err) { return false; }
}

/* ---------------------------------------------------------
   性能対策 (2026/12/05 追加): isAnyOverlayVisible はメインループから
   毎フレーム呼ばれるため、querySelectorAll (対象32要素・文書全体の走査)
   が 1回あたり約0.8ms の負担になっていた (perf-audit 計測)。
   要素の一覧だけをキャッシュし、DOM の追加・削除があった時だけ
   取り直す。表示状態 (style.display / hidden / .show) は要素ごとに
   毎回読むので、開閉の検出が遅れることはない。
   MutationObserver が使えない環境 (テストのモック等) では従来どおり
   毎回取り直す。
--------------------------------------------------------- */
let overlayScanCache: Element[] | null = null;
let overlayScanStale = true;
let overlayScanObserver: MutationObserver | null = null;

function getOverlayScanElements(): Element[] {
  if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined' && document.documentElement) {
    if (!overlayScanObserver) {
      overlayScanObserver = new MutationObserver(() => { overlayScanStale = true; });
      overlayScanObserver.observe(document.documentElement, { childList: true, subtree: true });
    }
  } else {
    overlayScanStale = true;
  }
  if (overlayScanStale || !overlayScanCache) {
    overlayScanCache = Array.from(document.querySelectorAll(OVERLAY_SCAN_SELECTOR));
    overlayScanStale = false;
  }
  return overlayScanCache;
}

function isPortraitOrientationBlocked(): boolean {
  // window/document が無い抽出環境(vm)でも落ちない。ブラウザでは従来どおり。
  return (typeof window !== 'undefined' && (window as any).portraitOrientationBlocked === true) ||
    (typeof document !== 'undefined' && !!document.body?.classList.contains('portrait-orientation-blocked'));
}

/**
 * 縦持ちゲート表示中・タブ非表示中は待ち時間を消費しない setTimeout 代替
 * (2026/12/16 追加・モーション点検ループ15)。maze-generate.ts の
 * schedulePortraitHeldTimeout と同じ残り時間保持方式を、島系統の演出
 * タイマー(釣りの制限時間・料理・合成・食事など)でも使えるよう共通化した。
 * 待ち時間そのものは従来どおりで、保留中は残り時間が減らない。
 * extraHold を渡すと、その条件が真の間も繰り延べる(メニュー凍結など)。
 */
function scheduleHeldTimeout(
  fn: () => void,
  waitMs: number,
  extraHold?: () => boolean,
): { cancel: () => void } {
  let remainingMs = Math.max(0, waitMs);
  // performance が無い抽出環境(vm)では Date.now() で代用する
  // (transitionNowMs と同じガード。ブラウザでは performance.now() のまま、
  // 待ち時間・保留の数え方は不変。時計はこのタイマー内で一貫させる)。
  const nowMs = (): number => (typeof performance !== 'undefined' && typeof performance.now === 'function')
    ? performance.now() : Date.now();
  let lastAt = nowMs();
  let timer = 0;
  let cancelled = false;
  const held = (): boolean =>
    isPortraitOrientationBlocked() ||
    (typeof document !== 'undefined' && document.visibilityState === 'hidden') ||
    !!(extraHold && extraHold());
  const tick = () => {
    if (cancelled) return;
    const nowAt = nowMs();
    if (!held()) remainingMs -= nowAt - lastAt;
    lastAt = nowAt;
    if (remainingMs <= 0) { fn(); return; }
    timer = window.setTimeout(tick, Math.min(remainingMs, 100));
  };
  timer = window.setTimeout(tick, Math.min(remainingMs, 100));
  return { cancel: () => { cancelled = true; window.clearTimeout(timer); } };
}
(window as any).scheduleHeldTimeout = scheduleHeldTimeout;

function isAnyOverlayVisible(): boolean {
  // 2026/12/07 追加(ロード画面の見直し): ローディング表示中も「見えている
  // オーバーレイ」として扱い、isFieldMenuOpen 経由でフィールドの時間を止める。
  // 最低表示中にタップしても移動・エンカウントが進まず、二重遷移しない。
  if (transitionLoadingVisible) return true;
  // 縦持ちゲートは .modal-overlay ではないが、表示中はフィールド/島の時間を止める。
  // closeAllVisibleOverlays の走査対象には入れないため、場面遷移で誤って閉じられることはない。
  return isPortraitOrientationBlocked() || getOverlayScanElements().some(isOverlayElementVisible);
}

/**
 * 見えているオーバーレイをすべて閉じる。場面遷移の入口 (ステージ選択を開く等) で
 * 「前の場面のパネルが次の場面に残る」のを防ぐためのもの。
 * 閉じ方は副作用の小さい順に選ぶ:
 *   1. 汎用確認ダイアログは専用の closeConfirmDialog で閉じる (フラグ同期が要るため)
 *   2. 管理対象モーダルは closeModal で閉じる
 *   3. それ以外は、そのオーバーレイ自身の「とじる」ボタンを押して通常の閉じ経路を通す
 *      (ログインボーナスの closeLoginBonus のように、閉じる処理に保存等の副作用が
 *       紐づいているものがあるため、display を直接消すのは最終手段)
 *   4. 閉じるボタンが見つからないものだけ display を直接消す
 * トーストも消す (遷移先に前の場面の文言を持ち越さない)。
 */
function closeAllVisibleOverlays(): number {
  let closed = 0;
  if ((window as any).confirmDialogOpen && typeof (window as any).closeConfirmDialog === 'function') {
    (window as any).closeConfirmDialog();
    closed++;
  }
  // 2026/12/26修正(周DP): 汎用確認以外の手前確認(食べる/ダイヤ)は
  // .modal-overlay ではなく走査対象外のため、場面遷移の掃除でも
  // 残っていた。どちらも「やめる」経路で畳む(食べない・使わない側
  // なので、遷移先で決定が成立することはない)。
  for (const [panelId, noButtonId] of [
    ['eat-confirm-panel', 'btn-eat-no'],
    ['diamond-confirm-panel', 'btn-diamond-confirm-no'],
  ] as const) {
    const panel = document.getElementById(panelId);
    if (!panel || !panel.style.display || panel.style.display === 'none') continue;
    const noButton = document.getElementById(noButtonId);
    if (noButton) noButton.click();
    else panel.style.display = 'none';
    closed++;
  }
  // 島メニューのプルダウンも遷移先へ開いたまま残さない。閉じた
  // パネル内のボタンへ焦点が残ると決定キーで隠れた入口が再押し
  // されるため、パネル内の焦点だけ外す(周CBの closeMenu と同じ)。
  const dropdownPanel = document.getElementById('island-menu-dropdown-panel');
  if (dropdownPanel && dropdownPanel.classList.contains('open')) {
    dropdownPanel.classList.remove('open');
    const dropdownToggle = document.getElementById('btn-island-menu-toggle');
    if (dropdownToggle) dropdownToggle.classList.remove('open');
    const active = document.activeElement as HTMLElement | null;
    if (active && dropdownPanel.contains(active) && typeof active.blur === 'function') {
      active.blur();
    }
    closed++;
  }
  // 2026/12/26修正(周DS): デコ編集中のまま場面遷移すると、配置・
  // ピッカー・ツールバー(z-hud)が戦闘・ステージ選択画面(z-screen)の
  // 上に残り、遷移先で家具配置・撤去・購入導線が成立していた
  // (デコ中に島メニューから協力/アリーナ/対戦へ入る経路)。
  // 通常の「おわる」と同じ終了処理で畳む。保存完了トーストは
  // この後のトースト消去で遷移先へ持ち越さない。
  if (typeof decorationModeActive !== 'undefined' && decorationModeActive
    && typeof (window as any).setDecorationMode === 'function') {
    (window as any).setDecorationMode(false);
    closed++;
  }
  const toast = document.getElementById('toast');
  if (toast && toast.style.opacity !== '0') {
    toast.style.opacity = '0';
    toast.classList.remove('suspense');
  }
  // 2026/12/26修正(周DT): 悪夢ピエロの登場幕は .modal-overlay ではなく
  // 走査対象外のため、登場演出中に戦闘が割り込むと赤い幕とタイトルが
  // 戦闘画面の手前に残っていた(登場タイマーは戦闘中は保留される)。
  // 幕だけ閉じ、登場の続き(会話・おにごっこ開始)は従来どおり
  // 戦闘後にタイマーで再開する。
  const nightmareCurtain = document.getElementById('nightmare-curtain');
  if (nightmareCurtain && nightmareCurtain.classList.contains('open')) {
    nightmareCurtain.classList.remove('open');
    closed++;
  }
  // 2026/12/05 追加: レベルアップ表示(#stat-change-overlay)も遷移に持ち越さない。
  // この要素は上の走査セレクタ(.modal-overlay等)に含まれないため、ここで明示的に消す。
  if (typeof (window as any).hideStatChangeOverlay === 'function') (window as any).hideStatChangeOverlay();
  for (const el of getOverlayScanElements()) {
    const e = el as HTMLElement;
    if (!isOverlayElementVisible(e)) continue;
    if (e.id && managedModalIds.has(e.id)) {
      closeModal(e.id);
      closed++;
      continue;
    }
    // 2026/12/26修正(周DS): 着せ替えは表示だけ消すとプレビューの
    // rAF・WebGLコンテキストと完了処理(島着せ替えの保存/新規開始の
    // 導入)が残るため、自身の畳み経路を通す(完了処理は呼ばない)。
    if (e.id === 'appearance-modal'
      && typeof (window as any).resetAppearanceStateForSaveRestore === 'function') {
      (window as any).resetAppearanceStateForSaveRestore();
      closed++;
      continue;
    }
    // 屋台モーダルは display を直接消すと marketStallOpen / dialogueOpen が
    // 残るため、自身の閉じ経路(ラッシュ中は中断)を通す。
    if (e.id === 'market-stall-modal' && typeof (window as any).closeMarketStallModal === 'function') {
      (window as any).closeMarketStallModal();
      closed++;
      continue;
    }
    // 村の店も display を直接消すと vtShopOpen / 購入確認が残るため、
    // 自身の閉じ経路(購入確認の取消つき)を通す(周BG)。
    if (e.id === 'village-shop-modal' && typeof (window as any).vtCloseShop === 'function') {
      (window as any).vtCloseShop();
      closed++;
      continue;
    }
    // イベント106は display を直接消すと、キー入力リスナー・rAF・獲得台帳の
    // 片付けが残り、次に開けなくなる。必ず「やめて島にもどる」と同じ閉じ経路を通す。
    if (e.id === 'nutrition-trial-overlay') {
      const quitBtn = e.querySelector<HTMLElement>('[data-nt-action="quit"]');
      if (quitBtn) quitBtn.click();
      else if (typeof (window as any).closeNutritionTrialEvent === 'function') {
        (window as any).closeNutritionTrialEvent(false);
      } else {
        e.style.display = 'none';
      }
      closed++;
      continue;
    }
    // ピエロ劇場は display を直接消すとキー入力リスナー・rAF が残るため、
    // 必ず「やめる」と同じ閉じ経路を通す(投げる前ならイベント未消費)。
    if (e.id === 'clown-theater-modal' && typeof (window as any).cancelClownTheater === 'function') {
      (window as any).cancelClownTheater();
      closed++;
      continue;
    }
    // 2026/12/26修正(周BZ): 実習は「とばす」を押すと済み扱いになって本番
    // (捕獲・ラップ判定・期限探し)へ進んでしまうため、掃除では必ず
    // キャンセル経路(済みにしない・本番を消費しない)で閉じる。
    if (e.classList.contains('fridge-practice-overlay')) {
      const cancelPractice = (e as any).__practiceCancel;
      if (typeof cancelPractice === 'function') cancelPractice();
      else e.remove();
      closed++;
      continue;
    }
    // 2026/12/26修正(周CO): 戦闘メニューはパネルだけ消すと背景
    // (#battle-menu-backdrop)が残るため、自身の閉じ経路を通す。
    if (e.id === 'battle-menu-panel') {
      if (typeof (window as any).closeBattleMenu === 'function') {
        (window as any).closeBattleMenu();
      } else {
        e.style.display = 'none';
        const backdrop = document.getElementById('battle-menu-backdrop');
        if (backdrop) backdrop.style.display = 'none';
      }
      closed++;
      continue;
    }
    // お宝引き上げは display を直接消すと sailSalvageOpen とrAFが残り
    // 操船入力が止まったままになるため、「やめる」と同じ閉じ経路を通す。
    if (e.id === 'sail-salvage-overlay') {
      if (typeof (window as any).sailSalvageClose === 'function') {
        (window as any).sailSalvageClose(false);
      } else {
        const cancelBtn = e.querySelector<HTMLElement>('#sail-salvage-cancel');
        if (cancelBtn) cancelBtn.click();
        else e.style.display = 'none';
      }
      closed++;
      continue;
    }
    // エンディング・記念撮影は display を直接消すと閉じた後の処理
    // (島へ戻る等)が呼ばれず止まるため、自身の閉じボタンを押す。
    if (e.id === 'ending-overlay') {
      const closeBtn = e.querySelector<HTMLElement>('.ending-close');
      const skipBtn = e.querySelector<HTMLElement>('.ending-skip');
      if (closeBtn && closeBtn.style.display !== 'none') closeBtn.click();
      else if (skipBtn) skipBtn.click();
      else e.remove();
      closed++;
      continue;
    }
    if (e.id === 'feast-photo-overlay') {
      const closeBtn = e.querySelector<HTMLElement>('.feast-photo-close');
      if (closeBtn) closeBtn.click();
      else e.remove();
      closed++;
      continue;
    }
    const closeBtn = e.querySelector<HTMLElement>('button[id$="-close"], [data-close], .modal-close');
    if (closeBtn && closeBtn.offsetParent !== null) {
      closeBtn.click();
      closed++;
      continue;
    }
    if (e.classList.contains('pvp-overlay')) e.hidden = true;
    else {
      e.style.display = 'none';
      e.classList.remove('show');
    }
    closed++;
  }
  return closed;
}
(window as any).isPortraitOrientationBlocked = isPortraitOrientationBlocked;
(window as any).isAnyOverlayVisible = isAnyOverlayVisible;
(window as any).closeAllVisibleOverlays = closeAllVisibleOverlays;

/**
 * 会話ウィンドウが開いているか。会話は他の入力をブロックする設計
 * (--z-confirm=70 でモーダルより手前) のため、島メニューや機能別画面の
 * 入口は会話中には開かないようにする (2026/12/08 重なり不具合の修正)。
 * 判定は story.ts が同期する dialogueOpen フラグを正とする。
 */
function isDialogueOpenNow(): boolean {
  if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return true;
  if ((window as any).dialogueOpen) return true;
  return false;
}
(window as any).isDialogueOpenNow = isDialogueOpenNow;

/* ---------------------------------------------------------
   モーダル全般のフォーカス管理 (2026/12/25 周AB)
   確認ダイアログ・設定・引き継ぎ等は個別に「開いたら中へ移す/Tabを
   中で循環させる/閉じたら戻す」を持っていたが、図鑑・もちもの・
   パーティ・冷蔵庫(ボックス)・弁当・店・協力ロビー等は開いても
   フォーカスが背後のボタンに残り、Tabで背後の画面へ抜けて押せた。
   ここでは見えているオーバーレイ/店・ステージ選択画面を共通の
   フォーカス範囲として扱い、開閉の遷移だけを監視してそろえる。
   - 開いたら中へ移す。ただし「とじる/自動そうび/購入/クイズの答え」
     等へ当てると決定キーの誤操作になる画面は、入れ物自体
     (tabindex=-1)へ移し、決定キーは何も実行しない。Tabで初めて
     中の要素へ進む。「つぎへ」だけが主操作の結果画面はそのボタンへ。
   - Tabは一番手前の範囲の中だけで循環させる。
   - 閉じたら開く前の場所へ戻す。開いたボタンが閉じたメニューの中
     等で見えていない島メニュー由来の画面は、メニュートグルへ戻す
     (周AAのあそびかた/やること帳と同じ)。店・ステージ選択画面は
     島へ戻った直後の決定キーの意味を変えないよう、戻さず外す。
   - 自前の管理を持つ設定・引き継ぎダイアログと、手前の確認
     パネル(汎用/食べる/ダイヤ)・会話内クイズのキー操作には
     割り込まない(安全側の初期選択を守る)。
--------------------------------------------------------- */
const FOCUS_SCOPE_SELECTOR = OVERLAY_SCAN_SELECTOR
  + ', #shop-screen, #diamond-shop-screen, #fusion-shop-screen'
  + ', #stage-select-screen, #ex-stage-select-screen'
  // 2026/12/26修正(周CO): 協力の結果・切断パネルと、エラー復帰・
  // WebGL・メンテナンス表示は中央パネル型だが共通の焦点範囲から
  // 漏れ、Tab/Enterで背後の画面を操作できた。焦点範囲だけへ載せる
  // (場面遷移の掃除対象にはしない: 結果パネルは戦闘画面の片付けで
  // 畳み、復帰・メンテナンス表示は勝手に消さない)。
  + ', #coop-result-panel, #coop-disconnect-panel'
  + ', #error-recovery-overlay, #webgl-context-lost-overlay'
  + ', #cloud-maintenance-overlay';
const FOCUS_SCREEN_IDS = new Set([
  'shop-screen', 'diamond-shop-screen', 'fusion-shop-screen',
  'stage-select-screen', 'ex-stage-select-screen',
]);
// 「つぎへ/うけとる」だけが主操作で、決定キーが当たっても安全な結果画面
const FOCUS_PRIMARY_BUTTON_IDS: Record<string, string> = {
  'battle-victory-modal': 'btn-battle-victory-close',
  'evolution-modal': 'btn-evolution-close',
  'fish-catch-modal': 'btn-fish-catch-close',
  'loot-reveal-modal': 'btn-loot-reveal-next',
  'stage-clear-modal': 'btn-stage-clear-close',
  'chest-loot-modal': 'btn-chest-loot-close',
  'shrine-result-modal': 'btn-shrine-result-close',
  'fusion-reveal-modal': 'btn-fusion-reveal-close',
  'dex-new-registration': 'btn-dex-new-registration-close',
  'daily-notice-modal': 'btn-daily-notice-ok',
  'minimap-zoom-overlay': 'btn-minimap-zoom-close',
  'stage-unlock-reveal-modal': 'btn-stage-unlock-reveal-close',
  'denpa-status-modal': 'btn-denpa-status-next',
  'login-bonus-modal': 'btn-login-bonus-claim',
  'sea-area-notice-modal': 'btn-sea-area-notice-close',
};
// 島メニューから開く画面。開いたボタンが見えなくなっていたら
// 閉じたあとの戻り先は島メニューのトグルにする
const FOCUS_RETURN_TO_ISLAND_TOGGLE_IDS = new Set([
  'dex-modal', 'party-modal', 'inventory-modal', 'todo-modal', 'help-modal',
  'cooking-modal', 'meal-select-modal', 'nutrition-note-modal',
  'dexstand-modal', 'ally-draw-modal', 'coop-modal', 'arena-modal',
  'appearance-modal', 'ship-parts-modal', 'sea-chart-modal',
]);
const focusScopeWasVisible = new Map<Element, boolean>();
const focusScopePreviouslyFocused = new Map<Element, HTMLElement | null>();
let focusScopeObserver: MutationObserver | null = null;

function isFocusScopeVisible(el: Element): boolean {
  const e = el as HTMLElement;
  if (FOCUS_SCREEN_IDS.has(e.id)) return e.style.display === 'block';
  // 2026/12/26修正(周CO): 協力の結果・切断パネルは戦闘クロームの中に
  // あり、親が隠れている間もパネル自体の display は flex のまま残る。
  // 親が隠れている間は見えていないものとして扱う(島のTabを奪わない)。
  if (e.classList.contains('coop-result-panel')) {
    if (!isOverlayElementVisible(e)) return false;
    let node = e.parentElement;
    while (node && node !== document.body) {
      if (node.style && node.style.display === 'none') return false;
      node = node.parentElement;
    }
    return true;
  }
  return isOverlayElementVisible(e);
}
function isOwnManagedFocusScope(el: Element): boolean {
  const e = el as HTMLElement;
  return e.id === 'audio-settings-modal' || e.classList.contains('cloud-dialog-overlay');
}
function isFrontConfirmPanelOpen(): boolean {
  if ((window as any).confirmDialogOpen) return true;
  for (const id of ['generic-confirm-panel', 'eat-confirm-panel', 'diamond-confirm-panel']) {
    const panel = document.getElementById(id);
    if (panel && panel.style.display && panel.style.display !== 'none') return true;
  }
  return false;
}
function isElementRendered(el: HTMLElement): boolean {
  if (!document.contains(el)) return false;
  let node: HTMLElement | null = el;
  while (node && node !== document.body) {
    if (typeof getComputedStyle === 'function') {
      try {
        const cs = getComputedStyle(node);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      } catch (err) { /* 判定できなければ次の手がかりへ */ }
    }
    node = node.parentElement;
  }
  if (typeof el.getClientRects === 'function') return el.getClientRects().length > 0;
  return true;
}
function focusableElementsIn(scope: Element): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(
    'button:not(:disabled), input:not(:disabled), select:not(:disabled),'
    + ' textarea:not(:disabled), summary, a[href], [tabindex]:not([tabindex="-1"])',
  )).filter((el) => isElementRendered(el) || el === document.activeElement);
}
function topmostVisibleFocusScope(): HTMLElement | null {
  let top: HTMLElement | null = null;
  let topZ = -Infinity;
  for (const el of Array.from(document.querySelectorAll(FOCUS_SCOPE_SELECTOR))) {
    if (!isFocusScopeVisible(el)) continue;
    let z = 0;
    if (typeof getComputedStyle === 'function') {
      try {
        const parsed = parseInt(getComputedStyle(el as HTMLElement).zIndex, 10);
        if (!Number.isNaN(parsed)) z = parsed;
      } catch (err) { /* zが取れなければDOM順で決める */ }
    }
    // 同じzならDOMで後ろにあるものが手前
    if (z >= topZ) { top = el as HTMLElement; topZ = z; }
  }
  return top;
}
function focusScopeContainer(scope: HTMLElement): void {
  if (!scope.getAttribute('tabindex')) scope.setAttribute('tabindex', '-1');
  scope.style.outline = 'none';
  scope.focus({ preventScroll: true });
}
function handleFocusScopeOpened(scope: HTMLElement): void {
  const active = document.activeElement as HTMLElement | null;
  focusScopePreviouslyFocused.set(scope,
    active && active !== document.body && !scope.contains(active) ? active : null);
  if (isOwnManagedFocusScope(scope)) return;
  if (isFrontConfirmPanelOpen() || (window as any).dialogueChoiceOpen) return;
  if (active && scope.contains(active)) return; // 開く側が既に中へ移している
  const tag = active && active.tagName ? active.tagName.toLowerCase() : '';
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  if (topmostVisibleFocusScope() !== scope) return; // 手前に別の画面がある
  const primaryId = FOCUS_PRIMARY_BUTTON_IDS[scope.id];
  const primary = primaryId ? document.getElementById(primaryId) as HTMLElement | null : null;
  if (primary && scope.contains(primary) && isElementRendered(primary)) {
    primary.focus({ preventScroll: true });
    return;
  }
  focusScopeContainer(scope);
}
function handleFocusScopeClosed(scope: HTMLElement): void {
  const prev = focusScopePreviouslyFocused.get(scope) || null;
  focusScopePreviouslyFocused.delete(scope);
  if (isOwnManagedFocusScope(scope)) return;
  const active = document.activeElement as HTMLElement | null;
  // 閉じる側が既に戻り先へ移している(あそびかた等)なら上書きしない
  if (active && active !== document.body && !scope.contains(active)) return;
  if (FOCUS_SCREEN_IDS.has(scope.id)) {
    // 2026/12/26修正(周BT): 試練画面を閉じてステージ選択へ戻るような
    // 「下にまだ画面がある」閉じ方では、焦点を外したままにせず下の画面の
    // 入れ物へ移す(決定キーは何も実行しない)。下が無いときは従来どおり
    // 外し、島へ戻った直後の決定キーの意味を変えない。
    const underScreen = topmostVisibleFocusScope();
    if (underScreen && underScreen !== scope && !isOwnManagedFocusScope(underScreen)) {
      focusScopeContainer(underScreen);
      return;
    }
    if (active && scope.contains(active)) active.blur();
    return;
  }
  // 2026/12/26修正(周DP): 手前に別の画面が残っているときは、戻り先が
  // その画面の中にある場合だけ戻す。戻り先が手前の画面の外(島メニュー
  // トグル等)だと、焦点が手前の画面から抜けて背後を操作できていた
  // (下の画面だけがセーブ置き換えの畳み等で閉じる経路)。その場合は
  // 手前の画面の入れ物へ寄せる(決定キーは何も実行しない)。
  const under = topmostVisibleFocusScope();
  if (under && under !== scope) {
    if (prev && under.contains(prev) && isElementRendered(prev)) {
      prev.focus({ preventScroll: true });
      return;
    }
    focusScopeContainer(under);
    return;
  }
  if (prev && !scope.contains(prev) && isElementRendered(prev)) {
    prev.focus({ preventScroll: true });
    return;
  }
  if (FOCUS_RETURN_TO_ISLAND_TOGGLE_IDS.has(scope.id)
    || scope.classList.contains('online-feature-overlay')) {
    const toggle = document.getElementById('btn-island-menu-toggle');
    const islandOverlay = document.getElementById('island-overlay');
    if (toggle && islandOverlay && islandOverlay.style.display !== 'none'
      && isElementRendered(toggle)) {
      toggle.focus({ preventScroll: true });
      return;
    }
  }
  if (active && scope.contains(active)) active.blur();
}
function syncFocusScopeVisibility(scope: HTMLElement): void {
  const visible = isFocusScopeVisible(scope);
  const was = focusScopeWasVisible.get(scope);
  if (was === visible) return;
  focusScopeWasVisible.set(scope, visible);
  if (was === undefined) return; // 初期状態は記録だけ(起動時に奪わない)
  if (visible) handleFocusScopeOpened(scope);
  else handleFocusScopeClosed(scope);
}
function registerFocusScope(scope: HTMLElement): void {
  if (focusScopeWasVisible.has(scope)) return;
  focusScopeWasVisible.set(scope, isFocusScopeVisible(scope));
  if (focusScopeObserver) {
    focusScopeObserver.observe(scope, {
      attributes: true, attributeFilter: ['style', 'class', 'hidden'],
    });
  }
}
function initModalFocusManagement(): void {
  if (typeof document === 'undefined' || !document.body
    || typeof document.querySelectorAll !== 'function') return;
  if (typeof MutationObserver !== 'undefined') {
    focusScopeObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'attributes') {
          syncFocusScopeVisibility(mutation.target as HTMLElement);
        } else if (mutation.type === 'childList') {
          mutation.addedNodes.forEach((node) => {
            const el = node as HTMLElement;
            if (!el || typeof el.querySelectorAll !== 'function') return;
            const added: HTMLElement[] = [];
            if (typeof el.matches === 'function' && el.matches(FOCUS_SCOPE_SELECTOR)) added.push(el);
            // 子孫監視(周CO)で通常の小さい追加まで走査しないよう、
            // 子要素があるときだけ中を探す。
            if (el.children && el.children.length > 0) {
              el.querySelectorAll(FOCUS_SCOPE_SELECTOR).forEach((child) => added.push(child as HTMLElement));
            }
            for (const scope of added) {
              registerFocusScope(scope);
              // 追加された時点で見えているもの(イベント106・引き継ぎ等)は開いた扱い
              if (isFocusScopeVisible(scope)) {
                focusScopeWasVisible.set(scope, true);
                handleFocusScopeOpened(scope);
              }
            }
          });
          mutation.removedNodes.forEach((node) => {
            const el = node as HTMLElement;
            if (!el || !focusScopeWasVisible.has(el)) return;
            const was = focusScopeWasVisible.get(el);
            focusScopeWasVisible.delete(el);
            if (was) handleFocusScopeClosed(el);
          });
        }
      }
    });
    // 2026/12/26修正(周CO): 協力の結果・切断パネルは body 直下ではなく
    // 戦闘画面の中にコード生成されるため、body直下だけの監視では
    // 登録されず焦点が移らなかった。子孫の追加・削除も見る
    // (追加ノードの照合だけなので、通常の描画更新では何もしない)。
    focusScopeObserver.observe(document.body, { childList: true, subtree: true });
  }
  document.querySelectorAll(FOCUS_SCOPE_SELECTOR)
    .forEach((el) => registerFocusScope(el as HTMLElement));
  if (typeof window.addEventListener !== 'function') return;
  window.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key !== 'Tab') return;
    if (isFrontConfirmPanelOpen()) return;
    const top = topmostVisibleFocusScope();
    if (!top || isOwnManagedFocusScope(top)) return;
    // 会話内クイズのTabは story.ts 側(選択肢循環+効果音)に任せる
    if (top.id === 'shrine-quiz-modal' && (window as any).dialogueOpen) return;
    const focusables = focusableElementsIn(top);
    event.preventDefault();
    event.stopPropagation();
    if (!focusables.length) {
      if (document.activeElement !== top) focusScopeContainer(top);
      return;
    }
    const idx = focusables.indexOf(document.activeElement as HTMLElement);
    const next = event.shiftKey
      ? focusables[idx <= 0 ? focusables.length - 1 : idx - 1]
      : focusables[idx < 0 || idx === focusables.length - 1 ? 0 : idx + 1];
    if (next) next.focus({ preventScroll: true });
  }, true);
}
initModalFocusManagement();
