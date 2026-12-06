// Trial scope: callers must use closeModal for every managed close until
// additional modal types are migrated to this manager.
const managedModalIds = new Set<string>();
let sceneTransitionTimer: number | null = null;
let sceneTransitionCleanupTimer: number | null = null;

type SceneTransition = 'cooking' | 'compost' | 'battle' | 'stairs' | 'fall' | 'start';

const SCENE_TRANSITION_COPY: Record<SceneTransition, { title: string; caption: string }> = {
  cooking: { title: '料理のじゅんび中', caption: '食材をもって 厨房へてくてく……' },
  compost: { title: '丘へおでかけ中', caption: '土のにおいに さそわれて……' },
  // 2026/12/03 追加(dc): 戦闘開始・階段上昇のローディング。caption は表示時に豆知識1行へ差し替える。
  battle: { title: '戦闘準備中…', caption: 'たべものたちが てくてく移動中……' },
  stairs: { title: '2かいへ のぼる…', caption: '階段を のぼっています……' },
  // 2026/12/03 追加(dj): 落とし穴で下の階へ落ちるときのローディング。
  fall: { title: 'おちた！', caption: 'ゆかの下へ ずるずる……' },
  // 2026/12/04 追加(後読み分割): タイトルで「つづきから/はじめから」を押した時点で
  // 後読みスクリプト(戦闘など)がまだ揃っていないときの待ち表示。
  start: { title: 'ゲームの準備中…', caption: 'たべものたちが てくてく移動中……' },
};

// 2026/12/03 追加(dc): ローディング画面(戦闘開始・階段上昇)。
// 同期的な重い処理の前に表示し、ブラウザに1回描画させてから重い処理へ進む。
// playScreenTransition と違い、自動では消えない(重い処理が終わった呼び出し側が hideTransitionLoading を呼ぶ)。
// 画面は #scene-transition-screen を共用する(新しい WebGL コンテキストは作らない)。
const TRANSITION_LOADING_TIP_FALLBACK = 'たべものたちが てくてく移動中……';
let transitionLoadingVisible = false;

function getTransitionLoadingTipLine(): string {
  try {
    const tip = (typeof (window as any).getLoadingTip === 'function')
      ? (window as any).getLoadingTip() : null;
    if (tip && tip.title && tip.content) return `豆知識: ${tip.title}。${tip.content}`;
  } catch (e) { /* 豆知識が取れなくてもローディング自体は出す */ }
  return TRANSITION_LOADING_TIP_FALLBACK;
}

function showTransitionLoading(scene: 'battle' | 'stairs' | 'fall' | 'start'): void {
  const screen = document.getElementById('scene-transition-screen');
  if (!screen) return;
  if (sceneTransitionTimer !== null) clearTimeout(sceneTransitionTimer);
  if (sceneTransitionCleanupTimer !== null) clearTimeout(sceneTransitionCleanupTimer);
  screen.classList.remove('is-active', 'is-exiting');
  screen.dataset.scene = scene;
  const copy = SCENE_TRANSITION_COPY[scene];
  const title = document.getElementById('scene-transition-title');
  const caption = document.getElementById('scene-transition-caption');
  if (title) title.textContent = copy.title;
  if (caption) caption.textContent = getTransitionLoadingTipLine();
  screen.setAttribute('aria-hidden', 'false');
  void screen.offsetWidth;
  screen.classList.add('is-active');
  transitionLoadingVisible = true;
  // 2026/12/06 追加(タイトル作り込み): 起動待ち(start)では読み込みの実進捗を
  // ％とバーで出す。進捗は src/main.ts が公開する getGameScriptLoadProgress。
  stopTransitionProgressPoll();
  if (scene === 'start') startTransitionProgressPoll();
}

let transitionProgressTimer: number | null = null;
function updateTransitionProgress(): void {
  const progressEl = document.getElementById('scene-transition-progress');
  const barEl = document.querySelector('#scene-transition-screen .scene-transition-bar') as HTMLElement | null;
  const w = window as any;
  const progress = (typeof w.getGameScriptLoadProgress === 'function') ? w.getGameScriptLoadProgress() : null;
  if (!progress) return;
  if (progressEl) progressEl.textContent = `ゲームのデータを読み込んでいます ${progress.percent}%`;
  if (barEl) barEl.style.width = `${progress.percent}%`;
}
function startTransitionProgressPoll(): void {
  updateTransitionProgress();
  transitionProgressTimer = window.setInterval(updateTransitionProgress, 150);
}
function stopTransitionProgressPoll(): void {
  if (transitionProgressTimer !== null) { clearInterval(transitionProgressTimer); transitionProgressTimer = null; }
}

function hideTransitionLoading(): void {
  const screen = document.getElementById('scene-transition-screen');
  if (!screen || !transitionLoadingVisible) return;
  transitionLoadingVisible = false;
  stopTransitionProgressPoll();
  screen.classList.add('is-exiting');
  screen.setAttribute('aria-hidden', 'true');
  sceneTransitionCleanupTimer = window.setTimeout(() => {
    screen.classList.remove('is-active', 'is-exiting');
    sceneTransitionCleanupTimer = null;
  }, 320);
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

function playScreenTransition(scene: SceneTransition, enter: () => void): void {
  const screen = document.getElementById('scene-transition-screen');
  if (!screen) {
    enter();
    return;
  }

  if (sceneTransitionTimer !== null) clearTimeout(sceneTransitionTimer);
  if (sceneTransitionCleanupTimer !== null) clearTimeout(sceneTransitionCleanupTimer);
  screen.classList.remove('is-active', 'is-exiting');
  screen.dataset.scene = scene;
  const copy = SCENE_TRANSITION_COPY[scene];
  const title = document.getElementById('scene-transition-title');
  const caption = document.getElementById('scene-transition-caption');
  if (title) title.textContent = copy.title;
  // 2026/12/06 変更(タイトル作り込み): 料理・堆肥の遷移でも豆知識1行を出す
  // (ローディング画面の格上げ)。fall は一瞬で終わるので従来の固定文のまま。
  if (caption) caption.textContent = (scene === 'cooking' || scene === 'compost')
    ? getTransitionLoadingTipLine()
    : copy.caption;
  screen.setAttribute('aria-hidden', 'false');
  void screen.offsetWidth;
  screen.classList.add('is-active');
  enter();

  const reduceMotion = typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration = reduceMotion ? 100 : 820;
  sceneTransitionTimer = window.setTimeout(() => {
    screen.classList.add('is-exiting');
    screen.setAttribute('aria-hidden', 'true');
    sceneTransitionTimer = null;
    sceneTransitionCleanupTimer = window.setTimeout(() => {
      screen.classList.remove('is-active', 'is-exiting');
      sceneTransitionCleanupTimer = null;
    }, 320);
  }, duration);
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
const OVERLAY_SCAN_SELECTOR = '.modal-overlay, .pvp-overlay, #dex-new-registration';

function isOverlayElementVisible(el: Element): boolean {
  const e = el as HTMLElement;
  if (e.classList.contains('pvp-overlay')) return !e.hidden;
  if (e.hidden) return false;
  return e.style.display === 'flex' || e.style.display === 'block' || e.classList.contains('show');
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
  return (window as any).portraitOrientationBlocked === true ||
    !!document.body?.classList.contains('portrait-orientation-blocked');
}

function isAnyOverlayVisible(): boolean {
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
  const toast = document.getElementById('toast');
  if (toast && toast.style.opacity !== '0') {
    toast.style.opacity = '0';
    toast.classList.remove('suspense');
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
