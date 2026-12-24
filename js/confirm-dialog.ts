/* ===========================================================
   confirm-dialog.ts — 汎用「はい/いいえ」確認ダイアログ (2026/09/01 追加)

   経緯:
   ゲート・宝箱・回復スポット・港・釣り開始・デコ撤去・回廊ゲート・どうぐや(装備売却)・
   ダイヤショップ・合成屋・満腹確認……このプロジェクトには「はい/いいえ」だけの
   小さな確認ダイアログが十数個あり、それぞれ個別に
     let ○○ConfirmOpen = false;
     function showXxx() { ○○ConfirmOpen = true;  window.○○ConfirmOpen = true; ... }
     function hideXxx() { ○○ConfirmOpen = false; window.○○ConfirmOpen = false; ... }
   という同じ形を毎回コピペしてきた。var→letのTS移行時、この「window側も忘れず
   更新する」という手作業の同期を書き忘れた箇所が複数見つかり(dialogueOpen /
   fishingStartConfirmOpen / battleState など)、「会話中や戦闘中でも他の操作が
   すり抜けてしまう」というバグの温床になっていた。

   このファイルは、その「開閉フラグ+window同期」を1箇所に集約したもの。
   openConfirmDialog()を呼ぶだけで良く、window同期は常にこの中で行われるため、
   利用する側が同期を書き忘れることが構造的にできない。

   使い方:
     openConfirmDialog({
       message: 'かたづけますか？',
       yesLabel: 'かたづける',   // 省略時は「はい」
       noLabel:  'やめる',        // 省略時は「いいえ」
       onYes: () => { ... },
       onNo:  () => { ... },      // 省略可
     });

   注意: 既存の十数個の確認ダイアログは、動作実績を優先してそのまま残してある。
   触る機会があるものから少しずつこちらへ寄せていく方針。新規に確認ダイアログを
   追加したくなったときは、まずこれが使えないか検討すること。
=========================================================== */

interface ConfirmDialogOptions {
  id?: string;
  message: string;
  warning?: string; // 2026/12/13追加: 赤く表示する警告行(裏ボスの推奨レベルなど)
  yesLabel?: string;
  noLabel?: string;
  // 2026/12/03 注記(小バグE4・仕様として記録): initialFocus は「最初にフォーカスする
  // ボタン」(見た目の選択状態)だけを決める。キーボードの Enter / Z / Space は、
  // 共有の「Enter=決定」のルールで常に「はい」を実行するため、initialFocus:'no' でも
  // キーボード決定は「いいえ」にならない。誤って「はい」を押すのを防ぐ目的なら、
  // initialFocus ではなく別の確認手段が必要。共有ルールはここでは触らない。
  initialFocus?: 'yes' | 'no';
  // 2026/12/08 追加: true のとき、キーボード決定(Enter/Z/Space)はフォーカス中の
  // ボタンを実行し、矢印キーでフォーカスを移せる。取り返しのつかない確認
  // (はじめから等)で、初期フォーカスの「やめる」が決定キーでも効くようにするため。
  // 既定は従来どおり「決定=はい」の共有ルール。
  keyboardFollowsFocus?: boolean;
  onYes: () => void;
  onNo?: () => void;
  // 2026/12/17追加: 3つ目の選択肢 (港の「船で出航/ステージ選択/やめる」用)。通常は非表示
  altLabel?: string;
  onAlt?: () => void;
}

let confirmDialogOpen = false;
let confirmDialogCurrentId: string | null = null;
let confirmDialogYesCallback: (() => void) | null = null;
let confirmDialogNoCallback: (() => void) | null = null;
let confirmDialogAltCallback: (() => void) | null = null;
let confirmDialogKeyboardFollowsFocus = false;
let confirmDialogPreviouslyFocused: HTMLElement | null = null;

const confirmDialogPanel     = document.getElementById('generic-confirm-panel');
const confirmDialogMessageEl = document.getElementById('generic-confirm-message');
const btnConfirmDialogYes    = document.getElementById('btn-generic-confirm-yes');
const btnConfirmDialogNo     = document.getElementById('btn-generic-confirm-no');
const btnConfirmDialogAlt    = document.getElementById('btn-generic-confirm-alt');

/** 確認ダイアログを開く。開閉のたびに必ずwindow側も同時に更新するので、呼び出し側が同期を意識する必要はない
 * 2026/12/03 修正(バグ修正の弾・M3): すでに開いているときは false を返して開かない。
 * 旧: 開いている最中でもコールバックを無条件で上書きしていたため、先に開いた側の
 * promptOpen がずっと true のままになり、ボスの扉・階段をロックすることがあった。
 * 呼び出し側は、true が返ったときだけ promptOpen を立てること。 */
function openConfirmDialog(opts: ConfirmDialogOptions): boolean {
  if (confirmDialogOpen) return false;
  // 2026/12/20 夜のバグ点検: 閉じたときに元の場所へフォーカスを戻す
  const active = document.activeElement as HTMLElement | null;
  confirmDialogPreviouslyFocused = (active && active !== document.body) ? active : null;
  confirmDialogOpen = true;
  window.confirmDialogOpen = true;
  confirmDialogCurrentId   = opts.id || null;
  confirmDialogYesCallback = opts.onYes;
  confirmDialogNoCallback  = opts.onNo || null;
  confirmDialogAltCallback = opts.onAlt || null;
  if (typeof btnConfirmDialogAlt !== 'undefined' && btnConfirmDialogAlt) {
    btnConfirmDialogAlt.textContent = opts.altLabel || '';
    btnConfirmDialogAlt.style.display = (opts.altLabel && opts.onAlt) ? '' : 'none';
  }
  confirmDialogKeyboardFollowsFocus = !!opts.keyboardFollowsFocus;
  if (confirmDialogMessageEl) {
    confirmDialogMessageEl.textContent = opts.message;
    // 2026/12/13追加: 警告行は赤く太く表示する
    if (opts.warning) {
      const warn = document.createElement('div');
      warn.textContent = opts.warning;
      warn.style.color = '#e0261a';
      warn.style.fontWeight = 'bold';
      warn.style.marginTop = '6px';
      confirmDialogMessageEl.appendChild(warn);
    }
  }
  if (btnConfirmDialogYes) btnConfirmDialogYes.textContent = opts.yesLabel || 'はい';
  if (btnConfirmDialogNo)  btnConfirmDialogNo.textContent  = opts.noLabel  || 'いいえ';
  if (confirmDialogPanel) confirmDialogPanel.style.display = 'block';
  // 確認画面を開いた直後に選択状態を置き、マウスへ移らなくても続けられるようにする。
  const initialButton = opts.initialFocus === 'no' ? btnConfirmDialogNo : btnConfirmDialogYes;
  (initialButton as HTMLButtonElement | null)?.focus();
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
  return true;
}
window.openConfirmDialog = openConfirmDialog;

/**
 * ダイアログを閉じる。idが渡された場合は、現在開いているダイアログのidと一致するときのみ閉じる。
 * (2026/09/14 修正: 他のプロキシミティ判定が勝手に別施設のダイアログを閉じてしまう無限ループを防止)
 */
function closeConfirmDialog(id?: string): void {
  if (id && confirmDialogCurrentId !== id) {
    return; // 他の施設が開いたダイアログなので閉じない
  }
  confirmDialogOpen = false;
  window.confirmDialogOpen = false;
  confirmDialogCurrentId   = null;
  confirmDialogYesCallback = null;
  confirmDialogNoCallback  = null;
  confirmDialogAltCallback = null;
  confirmDialogKeyboardFollowsFocus = false;
  if (confirmDialogPanel) confirmDialogPanel.style.display = 'none';
  const prev = confirmDialogPreviouslyFocused;
  confirmDialogPreviouslyFocused = null;
  if (prev && document.contains(prev)
    && typeof prev.focus === 'function') {
    prev.focus();
  }
}
window.closeConfirmDialog = closeConfirmDialog;

if (btnConfirmDialogYes) {
  btnConfirmDialogYes.addEventListener('click', () => {
    const cb = confirmDialogYesCallback;
    closeConfirmDialog();
    if (cb) cb();
  });
}
if (typeof btnConfirmDialogAlt !== 'undefined' && btnConfirmDialogAlt) {
  btnConfirmDialogAlt.addEventListener('click', () => {
    const cb = confirmDialogAltCallback;
    closeConfirmDialog();
    if (cb) cb();
  });
}
if (btnConfirmDialogNo) {
  btnConfirmDialogNo.addEventListener('click', () => {
    const cb = confirmDialogNoCallback;
    closeConfirmDialog();
    if (cb) cb();
  });
}

// すべての汎用確認画面で同じキー操作を使えるようにする。
// 宝箱のZ操作と揃え、決定: Enter/Z/Space、キャンセル: Escape/X とする。
window.addEventListener('keydown', (event: KeyboardEvent) => {
  if (!confirmDialogOpen) return;
  const key = event.key.toLowerCase();
  // 2026/12/20 夜のバグ点検: Tabで後ろの画面のボタンへフォーカスが
  // 抜けて押せてしまった。確認ダイアログのボタンの中だけで循環させる。
  if (key === 'tab') {
    const buttons = [btnConfirmDialogYes, btnConfirmDialogNo, btnConfirmDialogAlt]
      .filter((b): b is HTMLElement => !!b && b.style.display !== 'none');
    if (!buttons.length) return;
    const idx = buttons.indexOf(document.activeElement as HTMLElement);
    event.preventDefault();
    event.stopPropagation();
    const next = event.shiftKey
      ? buttons[idx <= 0 ? buttons.length - 1 : idx - 1]
      : buttons[idx < 0 || idx === buttons.length - 1 ? 0 : idx + 1];
    if (next) next.focus();
    return;
  }
  // keyboardFollowsFocus の確認では、矢印キーで選択を移し、決定はフォーカス側を実行する
  if (confirmDialogKeyboardFollowsFocus) {
    if (key === 'arrowleft' || key === 'arrowright' || key === 'arrowup' || key === 'arrowdown') {
      event.preventDefault();
      event.stopPropagation();
      // 3つ目の選択肢があるときも矢印で届くように循環させる
      const buttons = [btnConfirmDialogYes, btnConfirmDialogNo, btnConfirmDialogAlt]
        .filter((b): b is HTMLElement => !!b && b.style.display !== 'none');
      const rawIdx = buttons.indexOf(document.activeElement as HTMLElement);
      // フォーカスが外れているときは「引き返す」位置から数える(いきなり「すすむ」へ跳ばない)
      const idx = rawIdx >= 0 ? rawIdx : Math.max(0, buttons.indexOf(btnConfirmDialogNo as HTMLElement));
      const dir = (key === 'arrowleft' || key === 'arrowup') ? -1 : 1;
      const next = buttons[(idx + dir + buttons.length) % buttons.length] || btnConfirmDialogNo;
      next?.focus();
      return;
    }
    if (key === 'enter' || key === 'z' || key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      // 2026/12/24修正(周B): パネル背景のクリック等でフォーカスが外れた状態で
      // 決定キーを押すと、初期選択の「引き返す」ではなく「すすむ」が実行されて
      // いた。フォーカスがどのボタンにも無いときは安全側(no)を実行する。
      const cb = document.activeElement === btnConfirmDialogYes ? confirmDialogYesCallback
        : (btnConfirmDialogAlt && document.activeElement === btnConfirmDialogAlt
          && btnConfirmDialogAlt.style.display !== 'none')
          ? confirmDialogAltCallback : confirmDialogNoCallback;
      closeConfirmDialog();
      if (cb) cb();
      return;
    }
    if (key !== 'escape' && key !== 'x') return;
    event.preventDefault();
    event.stopPropagation();
    const cb = confirmDialogNoCallback;
    closeConfirmDialog();
    if (cb) cb();
    return;
  }
  const isYes = key === 'enter' || key === 'z' || key === ' ';
  const isNo = key === 'escape' || key === 'x';
  if (!isYes && !isNo) return;
  event.preventDefault();
  event.stopPropagation();
  if (isYes) {
    // フォーカスが3つ目ボタンにあるときは、そのボタンの内容を実行する
    const altFocused = typeof btnConfirmDialogAlt !== 'undefined' && btnConfirmDialogAlt
      && document.activeElement === btnConfirmDialogAlt
      && btnConfirmDialogAlt.style.display !== 'none';
    const cb = altFocused ? confirmDialogAltCallback : confirmDialogYesCallback;
    closeConfirmDialog();
    if (cb) cb();
  } else {
    const cb = confirmDialogNoCallback;
    closeConfirmDialog();
    if (cb) cb();
  }
}, true);
