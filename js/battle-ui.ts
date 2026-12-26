/* =========================================================
   battle-ui.js — バトル: UIヘルパー・バトル開始/終了・敵の反撃
   (旧 battle.js を分割 / 2026/08/03 リファクタ)
   内容: バトルUI更新ヘルパー, actuallyStartBattle/endBattle,
        ダイヤショップ在庫の確認ダイアログ, 敵の反撃処理
   依存: battle-scene.js, battle-camera.js, battle-effects.js
   読み込み順: ... → battle-effects.js → battle-ui.js → battle-commands.js → ...
========================================================= */

/* ---------------------------------------------------------
   バトルUI ヘルパー
--------------------------------------------------------- */
const overlay        = document.getElementById('battle-overlay') as HTMLElement | null;
const battleActionStatus = document.getElementById('battle-action-status') as HTMLElement | null;
const btnNormalAtk    = document.getElementById('btn-normal-atk') as HTMLButtonElement | null;
const btnAllOut       = document.getElementById('btn-all-out') as HTMLButtonElement | null;
// 2026/08/14 削除: 「おまかせ」コマンドをUIごと廃止したため btnAuto も撤去
// 2026/08/01 削除: btnElementAtk は属性攻撃コマンド廃止に伴い完全撤去
const btnSkill        = document.getElementById('btn-skill') as HTMLButtonElement | null;
// 2026/12/04 削除: 第2のとくぎボタン(btn-skill2)は廃止。属性とくぎは とくぎパネル内の
// 選択リストから選ぶ形に統一したため、コマンド列のボタン定数は持たない。
const btnCapture      = document.getElementById('btn-capture') as HTMLButtonElement | null;
const btnDefend       = document.getElementById('btn-defend') as HTMLButtonElement | null;
const btnRun          = document.getElementById('btn-run') as HTMLButtonElement | null;
// 2026/12/09 追加(戦闘リタイア): コマンド欄の「リタイア」。にげるが選べない戦闘でも選べる
const btnBattleRetireCmd = document.getElementById('btn-battle-retire-cmd') as HTMLButtonElement | null;
const btnItem         = document.getElementById('btn-item') as HTMLButtonElement | null;
// 2026/09/11 追加: 「魔法のフォーク」バトルコマンド
const btnMagicFork    = document.getElementById('btn-magic-fork') as HTMLButtonElement | null;
const magicForkCountEl = document.getElementById('magic-fork-count') as HTMLElement | null;
const itemPanel       = document.getElementById('item-panel') as HTMLElement | null;
const itemPanelList   = document.getElementById('item-panel-list') as HTMLElement | null;
const btnItemClose    = document.getElementById('btn-item-close') as HTMLButtonElement | null;
// 2026/08/12 追加: とくぎ説明ミニウィンドウ
const skillPanel       = document.getElementById('skill-panel') as HTMLElement | null;
// 2026/12/04 追加: とくぎパネル内の技の選択リスト(技が2つあるボス級の仲間だけ中身が出る)
const skillPanelListEl = document.getElementById('skill-panel-list') as HTMLElement | null;
const skillPanelNameEl = document.getElementById('skill-panel-name') as HTMLElement | null;
const skillPanelDescEl = document.getElementById('skill-panel-desc') as HTMLElement | null;
const skillPanelMpEl   = document.getElementById('skill-panel-mp') as HTMLElement | null;
const btnSkillUse      = document.getElementById('btn-skill-use') as HTMLButtonElement | null;
const btnSkillClose    = document.getElementById('btn-skill-close') as HTMLButtonElement | null;
const btnCmdBack      = document.getElementById('btn-cmd-back') as HTMLButtonElement | null;
const battleMenuButton = document.getElementById('battle-menu-button') as HTMLButtonElement | null;
const battleMenuPanel = document.getElementById('battle-menu-panel') as HTMLElement | null;
const battleMenuBackdrop = document.getElementById('battle-menu-backdrop') as HTMLElement | null;
const battleMenuClose = document.getElementById('btn-battle-menu-close') as HTMLButtonElement | null;
const battleRetireButton = document.getElementById('btn-battle-retire') as HTMLButtonElement | null;

function closeBattleMenu(): void {
  if (battleMenuPanel) battleMenuPanel.style.display = 'none';
  if (battleMenuBackdrop) battleMenuBackdrop.style.display = 'none';
  battleMenuButton?.classList.remove('open');
}

function openBattleMenu(): void {
  if (!battleMenuPanel) return;
  battleMenuPanel.style.display = 'flex';
  if (battleMenuBackdrop) battleMenuBackdrop.style.display = 'block';
  battleMenuButton?.classList.add('open');
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
}

// 戦闘中も、画面左上のメニューボタンから「何をする画面か」を確認できるようにする。
battleMenuButton?.addEventListener('click', () => {
  if (battleMenuPanel?.style.display === 'flex') closeBattleMenu();
  else openBattleMenu();
});
battleMenuBackdrop?.addEventListener('click', closeBattleMenu);
battleMenuClose?.addEventListener('click', closeBattleMenu);
// 2026/12/26修正(周CO): 戦闘メニューは共通のオーバーレイ検出・焦点範囲・
// 場面遷移掃除へ載せた(modal-manager.ts)。掃除から自身の閉じ経路を
// 呼べるよう公開し、Escape/Xでも手前のこのメニューだけを閉じる
// (従来は閉じず、背後の画面へキャンセルが漏れる余地があった)。
(window as any).closeBattleMenu = closeBattleMenu;
window.addEventListener('keydown', (event: KeyboardEvent) => {
  if (!battleMenuPanel || battleMenuPanel.style.display !== 'flex') return;
  const key = event.key.toLowerCase();
  if (key !== 'escape' && key !== 'x') return;
  event.preventDefault();
  event.stopPropagation();
  closeBattleMenu();
}, true);
battleRetireButton?.addEventListener('click', () => {
  closeBattleMenu();
  // 2026/12/09 変更(戦闘リタイア): 戦闘中のリタイアは探索の「島にもどる」とは別経路。
  // 戦闘種別(協力・アリーナ・トレーナー等)に応じた確認と終了処理へ回す
  requestBattleRetire();
});
btnBattleRetireCmd?.addEventListener('click', () => {
  if (btnBattleRetireCmd.disabled) return;
  requestBattleRetire();
});

/** このラウンドでまだ行動していないメンバー(行動中のキャラは含まない) */
let turnQueue: Fighter[] = [];
/** 現在コマンド選択中のキャラ */
let activeFighter: Fighter | null = null;
let bossReturnScheduled: boolean = false;
// 2026/12/07 追加(豆知識の表示場所): 戦闘開始時の設定解放状態の控え(種族名→解放済みフラグ)。
// 勝利時に比べ直して、この戦闘で新しく開いた断片を見分ける。
let battleLoreSnapshot: Record<string, boolean[] | null> = {};
/** 2026/10/20 追加: 宝箱が無いボス戦は、勝利リザルト(レベルアップ画面)を閉じてから島へ戻す。true の間は島へ戻る処理を保留している */
let bossReturnAfterResults: boolean = false;
/** 2026/12/09 追加(実機指摘): ボスの金宝箱が出たときは、リザルトを閉じたあとに
    宝箱の見張り帰還 (startBossChestReturnWatch) を始めるための保留フラグ。
    以前は撃破から15秒で自動帰還していたため、リザルトを読んでいる間に
    帰還が走り、宝箱を開け損ねることがあった。 */
let bossChestReturnAfterResults: boolean = false;

let battleCurrentActionActor = '';
function setBattleActionStatus(message: string, tone: 'action' | 'result' | 'support' = 'action'): void {
  // テスト/デバッグ用。通常プレイでは未設定なので追加処理は発生しない。
  if (typeof window.__battleStatusSink === 'function') window.__battleStatusSink(message, tone);
  if (!battleActionStatus) return;
  battleActionStatus.innerHTML = message;
  battleActionStatus.dataset.tone = tone;
  if (tone === 'result') battleCurrentActionActor = '';
}
window.setBattleActionStatus = setBattleActionStatus;

function log(msg: string): void {
  setBattleActionStatus(msg, /ダメージ|回復|ふっかつ|ごうけい/.test(msg) ? 'result' : 'action');
  // 2026/12/02 追加(戦闘の刷新B): 「結果」の行だけ、下部の結果テキストにも出す。
  // 行動の開始の行(「○○の『技名』！」)は結果テキストに出さない(技名はバナーが出しているため)。
  const plain = stripBattleLogTags(msg);
  if (/の 「[^」]*」！$/.test(plain)) return;
  const kind = battleResultKindForLog(plain);
  if (kind) showBattleResultCentered(plain, kind);
}

/**
 * 2026/10/08 追加: 戦闘ログ(テキスト)の定型行。3Dのダメージ数値だけでは「だれが何をして、
 * だれにいくつ入ったのか」が分からない、との指摘への対応。
 * 文言をここに集めておくことで、味方・敵・とくぎで書式がバラバラにならないようにする。
 */
function logAction(actor: string, move: string, target?: string): void {
  battleCurrentActionActor = actor;
  // 2026/12/02 追加(技ログ): 技の使用回数と仲間の行動回数を数える。OFFなら何もしない。
  if (typeof window !== 'undefined' && typeof window.skillLogActionStart === 'function') window.skillLogActionStart(actor, move);
  // 2026/12/04 B-1: 名前は innerHTML に入るのでエスケープする (battleCurrentActionActor 自体は生のまま保持し、表示時だけエスケープ)
  const actionText = target
    ? `<b>${escapeHtml(move)}</b> <span class="battle-log-arrow">→</span> <b class="battle-log-target">${escapeHtml(target)}</b>`
    : `<b>${escapeHtml(move)}中</b>`;
  setBattleActionStatus(`<span class="battle-log-actor">${escapeHtml(actor)}</span>：${actionText}`);
}
function logDamage(target: string, dmg: number, crit: boolean = false): void {
  // 2026/12/02 追加(技ログ): 与ダメージ・被ダメージを技ごとに数える。OFFなら何もしない。
  if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') window.skillLogRecordHit(battleCurrentActionActor, target, dmg, { crit: crit });
  const actor = battleCurrentActionActor ? `<span class="battle-log-actor">${escapeHtml(battleCurrentActionActor)}</span>の行動：` : '';
  setBattleActionStatus(`${actor}<b>${escapeHtml(target)}</b>に <b class="battle-log-damage">${dmg}</b>ダメージ${crit ? ' <span class="battle-log-crit">✦ 会心！</span>' : ''}`, 'result');
  showBattleResultCentered(`${target}に ${dmg}ダメージ${crit ? ' 会心！' : ''}`, crit ? 'crit' : 'damage');
}
function logHeal(target: string, amount: number): void {
  // 2026/12/02 追加(技ログ): 回復量を技ごとに数える。OFFなら何もしない。
  if (typeof window !== 'undefined' && typeof window.skillLogRecordHeal === 'function') window.skillLogRecordHeal(battleCurrentActionActor, target, amount);
  const actor = battleCurrentActionActor ? `<span class="battle-log-actor">${escapeHtml(battleCurrentActionActor)}</span>：` : '';
  setBattleActionStatus(`${actor}<b>${escapeHtml(target)}</b>の HPを <b class="battle-log-heal">${amount}</b>回復`, 'support');
  showBattleResultCentered(`${target}のHPを ${amount}回復`, 'heal');
}

const battleResultDisplayEl = document.getElementById('battle-result-display') as HTMLElement | null;
let battleResultDisplaySeq = 0; // loop37: 結果テキスト消去タイマーの世代
const battleResultTextEl = document.getElementById('battle-result-text') as HTMLElement | null;

/** 結果テキストの種類 → 色分け(data-kind)。bossline はボスの第2形態のセリフ用(2026/12/03 追加) */
type BattleResultKind = 'damage' | 'crit' | 'heal' | 'buff' | 'debuff' | 'status' | 'faint' | 'bossline';

/**
 * 2026/12/02 追加(戦闘の刷新B): 技の結果を出す。技名は #skill-banner の
 * バナーが出すので、ここは「結果」だけを出す。
 * 2026/12/13 変更(実機指摘): 画面中央の大きな表示は敵を隠すため、戦闘ステージの
 * 下端(行動ステータス行のすぐ上)に小さく出す形にした(CSS側)。表示は約1.15秒で
 * フェードアウトし、次の技名バナーが出たら消える。同じ文は行動ステータスにも残る。
 */
function showBattleResultCentered(text: string, kind: BattleResultKind = 'damage'): void {
  if (!battleResultDisplayEl || !battleResultTextEl) return;
  battleResultTextEl.textContent = text;
  battleResultDisplayEl.dataset.kind = kind;
  // loop30: 結果テキストだけ倍速に追随せず、次の行動へ残っていた
  // (数字・バナー・カットインは追随済み)。bosslineは読む時間のため従来どおり。
  const resultScale = (typeof window.battleTimeScale === 'number' && window.battleTimeScale > 0) ? window.battleTimeScale : 1;
  battleResultDisplayEl.style.animationDuration = kind === 'bossline' ? '' : `${1.15 / resultScale}s`;
  battleResultDisplayEl.classList.remove('show');
  void battleResultDisplayEl.offsetWidth; // reflow でアニメーションを再スタートさせる
  battleResultDisplayEl.classList.add('show');
  // loop37: 消去はCSSの forwards(透明化)任せで .show が残っていた。
  // reduced-motionで静止表示にすると居座るため、表示時間(bossline
  // 2500ms・他1150ms/倍速、縦持ち保留)でクラスを外す。世代ガード付き。
  const resultSeq = ++battleResultDisplaySeq;
  const resultHeld = (window as any).portraitHeldTimeout;
  const hideResultIfCurrent = () => {
    if (resultSeq === battleResultDisplaySeq) battleResultDisplayEl.classList.remove('show');
  };
  const resultHoldMs = kind === 'bossline' ? 2500 : 1150 / resultScale;
  if (typeof resultHeld === 'function') resultHeld(hideResultIfCurrent, resultHoldMs);
  else setTimeout(hideResultIfCurrent, resultHoldMs);
}
window.showBattleResultCentered = showBattleResultCentered;

/** 結果テキストをすぐに消す(次の技名バナーが出るとき・戦闘開始時) */
function hideBattleResultCentered(): void {
  battleResultDisplaySeq++; // loop37: 保留中の消去が次の表示を消さない
  if (!battleResultDisplayEl) return;
  battleResultDisplayEl.classList.remove('show');
}
window.hideBattleResultCentered = hideBattleResultCentered;

/** ログのHTMLからタグを除いた plain text を取り出す(結果テキスト用) */
function stripBattleLogTags(html: string): string {
  // 2026/12/04 B-1: 名前はエスケープ済みでログに入るので、textContent で出す結果テキストでは
  // エンティティを元に戻す (&amp; は最後に処理して二重デコードを防ぐ)。
  return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .trim();
}

/**
 * 2026/12/02 追加: ログの文言から「結果」の種類を判定する。結果でなければ null。
 * 判定の順番が大事で、やけど/どくの継続ダメージは「ダメージ」より先に「状態異常」とする。
 * 行動の開始の行はここに来る前に log() 側で弾いている。
 */
function battleResultKindForLog(plainText: string): BattleResultKind | null {
  if (/やけど|どく|「.*」状態になった|ねむけ/.test(plainText)) return 'status';
  if (/会心|ばつぐんだ/.test(plainText)) return 'crit';
  if (/たおれた/.test(plainText)) return 'faint';
  if (/回復|かいふく|ふっかつ|まんたんだ/.test(plainText)) return 'heal';
  if (/上がった|かたくなった|すばやくなった|ひきつけた|もとにもどった/.test(plainText)) return 'buff';
  if (/さがった|きかなかった|いまひとつ|うごけなくなった|からみつかれて|打ち消された/.test(plainText)) return 'debuff';
  if (/ダメージ|ごうけい/.test(plainText)) return 'damage';
  return null;
}

// 戦闘の待ち時間の倍率。
// 2026/11/27: 動きが速すぎて分かりにくいとの指摘で、モーション側(battle-scene.ts の BATTLE_ANIMATION_BASE_SCALE を 1.0 → 0.75)と
// 同じ比率(÷0.75)で待ち時間も伸ばした。動きだけ遅くして待ちが短いままだと、演出の途中で次の行動が始まってしまう。
const BATTLE_PACE_MULT: number = 1.15 / 0.75;
// 2026/09/24 追加: 倍速機能
window.battleTimeScale = 1.0;

// 2026/10/22 追加: 戦闘スコープのタイマー一括管理
// 戦闘が中断(逃走・リタイア・敗北・勝利)した際に、残存タイマーによる画面汚染や不正遷移を防ぐ
const activeBattleTimeouts: number[] = [];
// 2026/12/17 修正(夜間点検): wait() の解決待ち一覧。endBattle の
// clearAllBattleTimeouts() でタイマーだけ消すと、await wait() で止まった
// 非同期処理が二度と再開せず、ラウンド実行フラグや返却処理(finally)が
// 残り続けた。消去時に解決して、呼び出し側の battleState ガードと
// finally(返却・フラグ解除)まで進める(waitBattleVirtualMs と同じ作法)。
const pendingBattleWaitResolvers = new Set<() => void>();
// 敗北演出の戻り処理だけは、以前 setTimeout のまま戦闘スコープ外に残っていた。
// そのため、敗北直後に別のボス戦へ入ると古いコールバックが新しい画面へ
// 「ゲームオーバー」を一瞬だけ再表示することがあった。
let gameOverReturnTimeout: number | null = null;
// loop43: 保留タイマーは tick の連鎖で進むため、最初のIDを消すだけでは
// 止まらない。世代を進めて古い帰還を弾く(ボス帰還loop36と同じ作法)。
let gameOverReturnSeq = 0;
function cancelGameOverReturn(): void {
  gameOverReturnSeq++;
  if (gameOverReturnTimeout !== null) {
    window.clearTimeout(gameOverReturnTimeout);
    gameOverReturnTimeout = null;
  }
}

/**
 * ゲームオーバー画面を閉じる。
 * immediate=true (既定): フェードさせず、その場で消す。新しい戦闘の開始時に使う。
 *   (0.8秒かけてフェードアウトすると、戦闘開始直後に「ゲームオーバー」が薄く見えてしまう)
 * immediate=false: CSS の transition でゆっくり消す。島へ戻るときの演出用。
 *
 * 2026/11/26 修正: 以前は el.style.opacity = '0' を直接書き込んでいた。インラインの指定は
 * `#game-over-overlay.show { opacity: 1 }` より強いので、一度でも閉じると、
 * 次のゲームオーバーでは .show を付けても画面に出なくなっていた。
 * インラインの指定は書き込まず、クラスだけで表示/非表示を切り替える。
 */
function hideGameOverOverlay(immediate: boolean = true): void {
  const el = document.getElementById('game-over-overlay');
  if (!el) return;
  if (immediate) el.style.transition = 'none';
  el.classList.remove('show');
  if (immediate) {
    void el.offsetWidth; // transition:none を反映してから外す
    el.style.removeProperty('transition');
  }
  el.style.removeProperty('opacity');
  el.style.removeProperty('pointer-events');
}

function setBattleTimeout(fn: () => void, ms: number): number {
  const id = window.setTimeout(() => {
    const idx = activeBattleTimeouts.indexOf(id);
    if (idx !== -1) activeBattleTimeouts.splice(idx, 1);
    fn();
  }, ms);
  activeBattleTimeouts.push(id);
  return id;
}
function clearAllBattleTimeouts(): void {
  while (activeBattleTimeouts.length > 0) {
    const id = activeBattleTimeouts.pop();
    if (id !== undefined) clearTimeout(id);
  }
  // wait() で止まっている非同期処理を取り残さない(上のコメント参照)。
  // 解決はマイクロタスクで走るため、endBattle の同期処理が終わってから
  // battleState=null を見て各処理が片付けへ進む。
  const resolvers = Array.from(pendingBattleWaitResolvers);
  pendingBattleWaitResolvers.clear();
  resolvers.forEach((resolve) => resolve());
}
window.setBattleTimeout = setBattleTimeout;
window.clearAllBattleTimeouts = clearAllBattleTimeouts;

// loop27: 縦持ちゲート裏では残り時間を消費しないタイマー(勝利リザルトの
// victoryHeldTimeout と同じ作法)。表示演出の「見せる時間」がゲート裏で
// 消えてしまう箇所(トレーナー登場・協力の終了遷移)で使う。
// loop38: 共通の保留タイマー(scheduleHeldTimeout)や迷宮版(loop28)・
// ダイヤ確認(loop36)はタブ非表示でも保留するのに、戦闘版だけ縦持ち
// のみで、技名バナー・結果テキスト・会心スタンプ・カットイン・
// ダメージ数字・協力スタンプ等の消去/遷移が非表示の裏で消費されて
// いた。非表示中も残り時間を消費しない(待ち時間そのものは不変)。
const portraitHeldTimeout = (fn: () => void, ms: number): number => {
  let remainMs = ms;
  let timerId = 0;
  const tick = () => {
    const blocked = (typeof (window as any).isPortraitOrientationBlocked === 'function'
      && (window as any).isPortraitOrientationBlocked())
      || (typeof document !== 'undefined' && document.hidden);
    if (blocked) { timerId = window.setTimeout(tick, 100); return; }
    if (remainMs > 100) { remainMs -= 100; timerId = window.setTimeout(tick, 100); return; }
    timerId = window.setTimeout(fn, Math.max(0, remainMs));
  };
  // loop48: 初回tickを min(100,ms) 遅らせると、その分を残りから引かない
  // ため全件が指定より100ms(100ms以下は2倍)遅く発火していた
  // (85msの色反転削除が170ms、200msの遷移が300ms)。勝利・進化版と
  // 同じく初回tickを即時にし、指定msどおりに発火させる(待ち自体は不変)。
  // 返り値は次に発火するタイマーのIDで、clearTimeoutで止められる。
  tick();
  return timerId;
};
(window as any).portraitHeldTimeout = portraitHeldTimeout;

/**
 * 2026/12/17 追加(リタイア時のゲームオーバー表示): リタイアしたときに
 * 全滅時と同じゲームオーバー演出(暗転・文字・効果音)を出す。
 * 表示だけの変更で、報酬なし・ペナルティなしで島へ戻れる既存仕様、
 * 数値・判定・報酬・解放条件・セーブ形式は変えない。
 * ゆれは「画面のゆれ」設定、動きは reduced-motion(CSS)、音量は
 * SFX 側の設定にそれぞれ連動する。表示時間は全滅時と同じ3600msで、
 * 縦持ち・タブ非表示の裏では消費しない(portraitHeldTimeout)。
 * after は演出が終わってから呼ぶ(島へ戻る等の後処理)。
 */
function showRetireGameOver(desc: string, after: () => void): void {
  if (typeof window.stopBgm === 'function') window.stopBgm();
  const gameOverEl = document.getElementById('game-over-overlay');
  if (gameOverEl) {
    const shakeScale = (typeof window.getScreenShakeScale === 'function') ? window.getScreenShakeScale() : 1;
    gameOverEl.style.setProperty('--game-over-shake', String(shakeScale));
    const descEl = gameOverEl.querySelector('.game-over-desc');
    if (descEl) descEl.textContent = desc;
    gameOverEl.classList.add('show');
  }
  try { if (typeof window.triggerCameraShake === 'function') window.triggerCameraShake(0.14); } catch (err) { /* 演出の失敗で帰還を止めない */ }
  try {
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.gameOver === 'function') {
      window.SFX.gameOver();
    } else if (typeof window.SFX !== 'undefined' && typeof window.SFX.wipe === 'function') {
      window.SFX.wipe();
    }
  } catch (err) { /* 音の失敗で帰還を止めない */ }
  try { setActionButtons(false); } catch (err) { /* 表示更新の失敗で演出自体を止めない */ }
  const held = (typeof (window as any).portraitHeldTimeout === 'function')
    ? (window as any).portraitHeldTimeout : portraitHeldTimeout;
  const gameOverSeq = ++gameOverReturnSeq;
  gameOverReturnTimeout = held(() => {
    if (gameOverSeq !== gameOverReturnSeq) return;
    gameOverReturnTimeout = null;
    hideGameOverOverlay(false); // 島へ戻る演出なので、ゆっくりフェードアウトさせる
    after();
  }, 3600);
}
(window as any).showRetireGameOver = showRetireGameOver;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => { pendingBattleWaitResolvers.delete(done); resolve(); };
    pendingBattleWaitResolvers.add(done);
    setBattleTimeout(done, (ms * BATTLE_PACE_MULT) / (window.battleTimeScale || 1.0));
  });
}

/**
 * 2026/12/16 追加(バフ・デバフのモーション時間): 戦闘仮想時計(battleNow)で
 * ms ぶん待つ。速度倍率・ヒットストップ/スローモーションは battleNow の
 * 進み方にそのまま追随し、縦持ちゲート・タブ非表示の間は解決しない
 * (実時間で消費しない)。startAt を渡すとモーション開始時刻からの
 * 経過で数えるため、効果発生(42%地点)や終了+余韻を姿勢とそろえられる。
 * 待ち中に戦闘自体が終わったら(開始時にあった battleState が消えたら)
 * 取り残されて次の行動を塞がないよう解決する。
 */
function waitBattleVirtualMs(ms: number, startAt?: number): Promise<void> {
  const hasClock = typeof window.battleNow === 'function';
  const start = hasClock
    ? (typeof startAt === 'number' ? startAt : window.battleNow())
    : 0;
  const hadBattleState = !!(window as any).battleState;
  return new Promise((resolve) => {
    // 安全弁: 縦持ち・非表示でないのに仮想時計が500ms実時間まったく
    // 進まない場合は、描画ループが戦闘分岐にいない異常として解決し、
    // 行動キューを塞がない(ヒットストップ/スロー中も時計は進み続ける)。
    let lastVirtual = hasClock ? window.battleNow() : 0;
    let lastAdvanceReal = Date.now();
    const tick = () => {
      const blocked = (typeof (window as any).isPortraitOrientationBlocked === 'function'
        && (window as any).isPortraitOrientationBlocked())
        || (typeof document !== 'undefined' && document.hidden);
      if (blocked) {
        lastAdvanceReal = Date.now();
      } else {
        if (hadBattleState && !(window as any).battleState) { resolve(); return; }
        if (!hasClock || window.battleNow() - start >= ms) { resolve(); return; }
        const virtualNow = window.battleNow();
        if (virtualNow !== lastVirtual) { lastVirtual = virtualNow; lastAdvanceReal = Date.now(); }
        else if (Date.now() - lastAdvanceReal > 500) { resolve(); return; }
      }
      window.setTimeout(tick, 16);
    };
    tick();
  });
}
(window as any).waitBattleVirtualMs = waitBattleVirtualMs;

/**
 * 支援技の時間配分(仮想ms)。duration=モーション総尺、
 * effectDelay=効果発生(42%地点)、ring=発動点から出す輪の長さ
 * (残り58%+短い余韻)、remainder=効果発生から次へ進むまでの待ち。
 * durationOverride は桜餅全体バフ(1950ms)用。
 */
function supportEffectTiming(role: string, durationOverride?: number): {
  durationMs: number; effectDelayMs: number; ringMs: number; remainderMs: number; afterglowMs: number;
} {
  const fallback: Record<string, number> = { buff: 1750, taunt: 1650, heal: 1750, revive: 2050, debuff: 1650 };
  const durationMs = (typeof durationOverride === 'number' && durationOverride > 0)
    ? durationOverride
    : (typeof window.getSupportSkillMotionDuration === 'function')
      ? window.getSupportSkillMotionDuration(role) : (fallback[role] || 1650);
  const effectDelayMs = (typeof (window as any).getSupportSkillEffectDelayMs === 'function')
    ? (window as any).getSupportSkillEffectDelayMs(role, durationMs)
    : Math.round(durationMs * 0.42);
  const afterglowMs = (typeof (window as any).SUPPORT_AFTERGLOW_MS === 'number')
    ? (window as any).SUPPORT_AFTERGLOW_MS : 120;
  const remainderMs = Math.max(0, durationMs - effectDelayMs) + afterglowMs;
  return { durationMs, effectDelayMs, ringMs: remainderMs, remainderMs, afterglowMs };
}
(window as any).supportEffectTiming = supportEffectTiming;

/**
 * 2026/12/11 追加(ボス捕獲の一般化): そのボスを通常プレイで倒した回数。
 * 記録は loreBossDefeatCounts(ボス撃破時に加算)。記録が無い旧セーブでも、
 * そのボスのステージをクリア済みなら「1回は倒した」として扱う。
 */
function bossDefeatCountForCapture(e: any): number {
  const name = e && e.type && e.type.name;
  if (!name) return 0;
  const base = name.startsWith('怒りの') ? name.slice('怒りの'.length) : name;
  const counts = (typeof loreBossDefeatCounts !== 'undefined' && loreBossDefeatCounts) ? loreBossDefeatCounts : null;
  let n = counts ? (counts[base] || 0) : 0;
  if (n <= 0 && typeof isStageCleared === 'function' && typeof STAGE_BOSS_TYPE_IDX !== 'undefined') {
    const idx = typeof e.enemyTypeIdx === 'number' ? e.enemyTypeIdx
      : (typeof ENEMY_TYPES !== 'undefined' ? ENEMY_TYPES.findIndex((t: any) => t && t.name === base) : -1);
    if (idx >= 0) {
      for (const [stageNo, bossIdx] of Object.entries(STAGE_BOSS_TYPE_IDX)) {
        if (bossIdx === idx && isStageCleared(Number(stageNo))) { n = 1; break; }
      }
      // 2026/12/11 追加(衛兵ボスの捕獲ロック): STAGE_BOSS_TYPE_IDX に無い
      // 衛兵隊長 (idx36〜38、ステージ9) とおにぎりロード (idx40、ステージ11) も、
      // そのステージをクリア済みなら「1回は倒した」として扱う (旧セーブ補い)
      if (n <= 0 && idx >= 36 && idx <= 38 && isStageCleared(9)) n = 1;
      if (n <= 0 && idx === 40 && isStageCleared(11)) n = 1;
      // 2026/12/19: 中ボスへ回った旧ボスも、置き換え前ステージをクリア済みなら倒した扱い
      if (n <= 0) {
        const oldHome: Record<number, number> = { 9: 2, 17: 5, 23: 6, 29: 7, 35: 8, 48: 15, 51: 16, 95: 11 };
        const home = oldHome[idx];
        if (typeof home === 'number' && isStageCleared(home)) n = 1;
      }
      // 2026/12/14 追加(裏ボス仲間化): 龍(idx81)・ゴーレム(idx82)はステージ
      // クリアでは倒したことにならない(赤いゲートの先の任意の強敵)。
      // 撃破記録が無い旧セーブは storyFlags の撃破フラグで補う。
      if (n <= 0 && typeof storyFlags !== 'undefined' && storyFlags) {
        if (idx === 82 && storyFlags.stoneGolemDefeated) n = 1;
        if (idx === 81 && storyFlags.dragonKingDefeated) n = 1;
      }
    }
  }
  return n;
}

/**
 * 2026/12/11 追加(衛兵ボスの捕獲ロック): その敵の種が「ボスの種」かどうか。
 * ステージボス (STAGE_BOSS_TYPE_IDX) と、表に無い衛兵隊長3種 (idx36〜38)・
 * おにぎりロード (idx40) が対象。図鑑の未捕獲ボス案内 (island-dex.ts) と同じ集合。
 * isGuardBoss は通常種の守り配置 (隠し部屋の番人・もち兵隊) や板チョコにも
 * 付くため、捕獲ロックは種で絞って通常種を巻き込まないようにする。
 */
function isBossSpeciesForCapture(e: any): boolean {
  if (!e || !e.type || typeof e.type.name !== 'string') return false;
  const base = e.type.name.startsWith('怒りの') ? e.type.name.slice('怒りの'.length) : e.type.name;
  let idx = typeof e.enemyTypeIdx === 'number' ? e.enemyTypeIdx : -1;
  if (idx < 0 && typeof ENEMY_TYPES !== 'undefined') {
    idx = ENEMY_TYPES.findIndex((t: any) => t && t.name === base);
  }
  if (idx >= 36 && idx <= 38) return true;
  if (idx === 40) return true;
  // 2026/12/19: 中ボスの旧ボスとステージ11のバーガーファイターもボスの種
  if ([9, 17, 23, 29, 35, 48, 51, 95].includes(idx)) return true;
  if (idx === 81 || idx === 82) return true; // 2026/12/14 追加: 裏ボス龍・ゴーレムもボスの種
  if (idx >= 0 && typeof STAGE_BOSS_TYPE_IDX !== 'undefined') {
    return Object.values(STAGE_BOSS_TYPE_IDX).includes(idx);
  }
  return false;
}
(window as any).isBossSpeciesForCapture = isBossSpeciesForCapture;

/**
 * 2026/12/12 追加(敵バランス調整): メインステージ中盤以降の敵こうげき倍率
 * (config.ts の ENEMY_STAGE_SCALE)。通常攻撃・必殺技・追撃・こんらん自傷の
 * 全部に同じ倍率を掛ける。対象はメインステージの雑魚とボスだけ。
 * アリーナ・協力・海上の敵船・無限の島・ボスラッシュは専用調整のため対象外。
 * ミミック・板チョコ・あほなミミック・悪夢ピエロは出現時に帯の数値へ
 * 倍率を畳み込み済み(config.ts の getMimicStatsForStage 等)なので二重に掛けない。
 * ムキムキマン挑戦も主人公連動の専用数値のため対象外。
 */
function enemyStageAtkMultFor(e: any): number {
  if (!e) return 1;
  if (e.isArenaBattle || e.isCoopBattle || e.isSeaEncounter || e.isInfiniteEnemy
    || e.isBossRush || e.isMimic || e.isChocoBar || e.isSillyMimic
    || e.isNightmareClown || e.isMukimukiChallenge) return 1;
  if (typeof window.getEnemyStageScale !== 'function') return 1;
  const stageNo = (typeof currentStageNo === 'number') ? currentStageNo : null;
  const scale = window.getEnemyStageScale(stageNo);
  return e.isBoss ? scale.bossAtk : scale.atk;
}
(window as any).enemyStageAtkMultFor = enemyStageAtkMultFor;

/**
 * 2026/12/11 追加: ボスは初回の戦闘では捕獲できず、1回倒したあとの再戦で捕獲できる。
 * 初回は倒して物語を進めるためで、第2形態も初回に必ず見ることになる。
 * 常時捕獲不可の種(菌王など type.uncatchable)は別扱いで、ここでは false を返す
 * (「再戦で捕獲できる」案内を出さないため)。
 */
function isBossCaptureLocked(e: any): boolean {
  if (!e || !e.type) return false;
  // 2026/12/11 変更(入手経路監査): 衛兵ボス (カニ衛兵隊長・壱/弐/参) は実配置では
  // isGuardBoss のみで isBoss が付かないため、判定から漏れて初回から捕獲できていた。
  // 「衛兵ボス含む全ボスは初回捕獲不可」の決定に合わせ、ボスの種である守り配置も含める。
  const guardBoss = !!e.isGuardBoss && isBossSpeciesForCapture(e);
  if (!e.isBoss && !e.isExBoss && !guardBoss) return false;
  if (e.type.uncatchable) return false;
  return bossDefeatCountForCapture(e) <= 0;
}
(window as any).isBossCaptureLocked = isBossCaptureLocked;

/** 現在ターゲット中の敵が「つかまえられない」相手(精霊の幻など)かどうか (2026/07/28 追加) */
function isCurrentEnemyUncatchable(): boolean {
  const e = (typeof window.currentEnemy === 'function') ? window.currentEnemy() : null;
  // 2026/12/11 変更: ボスは初回の戦闘だけ捕獲不可(1回倒したあとの再戦では弁当につめられる)。
  // 以前はステージ1のボスだけだったが、全ボスへ広げた。図鑑の分母に入っている種は
  // 再戦で捕獲できるため、全図鑑達成は妨げない。
  const bossFirstBattle = isBossCaptureLocked(e);
  // 2026/12/04 追加(eb): 光で復活した敵は、分身・召喚と同じくつかまえられない。
  // 2026/12/08 修正(夜間監査): トレーナー戦・アリーナ戦の敵も捕獲不可にする。
  // トレーナーの「少し先のステージの敵」を捕まえて進行を崩せてしまううえ、
  // 最後の1体を捕獲で制すると勝利フラグ・賞金・アリーナ結果が付かなかった。
  // 2026/12/13 修正(夜のバグ確認): 召喚体 (isSummoned) 自体が判定から漏れていて、
  // ボスが呼んだ仲間を弁当につめられていた。カニロードが呼ぶカニ衛兵隊長は
  // ボス種のため、初回戦闘でも捕獲できてボス捕獲ルールも迂回できていた。
  return !!(e && e.type && (e.type.uncatchable || bossFirstBattle || (e as any).revivedByLight
    || (e as any).isSummoned
    || (e as any).isTrainerBattle || (e as any).isArenaBattle));
}

/**
 * 2026/12/06 追加: ラウンド演出中(行動の実行・アニメーション再生中)は、
 * 3Dシーンを塞ぐ「胃袋の栄養」パネルをフェードアウトさせる状態クラス。
 * (行動順リストは 2026/12/09 に常時非表示として廃止)
 * 実機の縦持ちでは両パネルで画面上部の大半が覆われ、「何が起きているか分からない」
 * という指摘があったための対応。出す/隠すのは CSS の opacity だけで、
 * display は変えないので、オーバーレイ判定(isAnyOverlayVisible 等)には影響しない。
 * 付け外しは resolveRound の isBattleResolving と同じ場所で行い、
 * startRound / endBattle でも保険として外す。
 */
function setBattlePerforming(on: boolean): void {
  if (overlay) overlay.classList.toggle('battle-performing', on);
}
(window as any).setBattlePerforming = setBattlePerforming;

/**
 * 2026/12/08 追加(協力戦闘統合): 今の戦闘が協力ボス戦か。
 * 協力分岐は全てこの判定で閉じ、通常戦闘・ボス戦・PvPの挙動は変えない。
 */
function isCoopBattle(): boolean {
  return !!(battleState && battleState.enemies.some((en: any) => en && en.isCoopBattle));
}
window.isCoopBattle = isCoopBattle;

/**
 * 2026/12/08 追加(アリーナ作り直しC): 今の戦闘がアリーナ戦か。
 * アリーナ分岐(敵の技・コマンド無効化・BGM)は全てこの判定で閉じ、
 * 通常戦闘・ボス戦・トレーナー戦・PvPの挙動は変えない。
 */
function isArenaBattle(): boolean {
  return !!(battleState && battleState.enemies.some((en: any) => en && en.isArenaBattle));
}
window.isArenaBattle = isArenaBattle;

/**
 * 2026/12/09 追加(戦闘リタイア): 戦闘をあきらめて島へ戻る新しい終了経路。
 * 勝利・全滅・逃走の既存経路とは混ざらないよう、ここで種別ごとに分岐して閉じる。
 * - 報酬(経験値・コイン・捕獲)はなし。全滅ペナルティ(コイン没収)も付けない。
 * - パーティのHP・MPは戦闘終了時点のまま(島帰還の全回復は既存仕様どおり)。
 * - 「にげる」が選べない戦闘(ボス・トレーナー・イベント・アリーナ・協力)でも選べる。
 * - トレーナー戦は敗北扱い(勝利フラグを立てないので再挑戦できる)。
 * - アリーナは敗北として記録する(既存の敗北記録経路を使う)。
 * - 部屋コード対戦(PvP)はリタイアした側の敗北として決着させる。
 * - 協力はリタイアした人だけが離脱し、残りは戦闘を続ける(coopRetireBattle)。
 */
let battleRetireInProgress = false;

function battleRetireKind(): 'pvp' | 'coop' | 'arena' | 'trainer' | 'normal' | null {
  if (typeof (window as any).isPvpBattleActive === 'function' && (window as any).isPvpBattleActive()) return 'pvp';
  if (!battleState) return null;
  if (isCoopBattle()) return 'coop';
  if (isArenaBattle()) return 'arena';
  if (battleState.enemies.some((en: any) => en && en.isTrainerBattle)) return 'trainer';
  return 'normal';
}

/**
 * 2026/12/25修正(周BC): 勝敗が決まった後(敵が全員いなくなった後)と
 * 会話表示中はリタイアを受け付けない。ボス勝利・イベントフィナーレの
 * 会話中でも左上の戦闘メニューからリタイアできてしまい、
 * 103/104では報酬・クリア回数が保存済みのまま加入保留の「精」だけが
 * discardPendingRecruits で捨てられ、加入記録だけが保存されて
 * 永久に入手不能になっていた。101/102/105ではリタイア後に会話の
 * 続きで報酬とクリア処理が走り「報酬なし」の約束と食い違っていた。
 * 協力は離脱の仕組みが別(残りの戦闘を続ける)ため対象外にする。
 */
function battleRetireBlockedByDecidedOutcome(kind: string): boolean {
  if (kind === 'coop') return false;
  if ((window as any).dialogueOpen) return true;
  // 2026/12/25修正(周BK): ボス登場演出(登場→叫び→会話→登場カード→
  // 開始のほえ)の途中もリタイアを受け付けない。従来は会話中だけ塞いで
  // いたため、登場カード中にリタイアするとカードが島/フィールドに残り、
  // カード終了後のほえ・ローディングが戦闘外で走っていた。登場演出が
  // 終わって最初のラウンドが始まれば従来どおりリタイアできる。
  if ((window as any).bossIntroSequenceActive) return true;
  return !!battleState && Array.isArray(battleState.enemies) && battleState.enemies.length === 0;
}
(window as any).battleRetireBlockedByDecidedOutcome = battleRetireBlockedByDecidedOutcome;

function requestBattleRetire(): void {
  if (battleRetireInProgress) return;
  const kind = battleRetireKind();
  if (!kind) return;
  if (battleRetireBlockedByDecidedOutcome(kind)) {
    if (typeof window.showToast === 'function') window.showToast('いまは リタイアできないよ。会話と決着が終わるまで待ってね');
    return;
  }
  // 2026/12/17 修正(夜間点検): コマンド欄のリタイアはコマンド選択中だけ
  // 押せるが、戦闘メニュー経由はラウンド実行中でも確認が開き、そのまま
  // 戦闘を畳めてしまった(実行中の非同期・返却処理と競合する)。
  // 協力だけは再生中でも離脱できる従来仕様のため対象外にする。
  if (kind !== 'coop' && (window as any).isBattleResolving) {
    if (typeof window.showToast === 'function') window.showToast('行動中は リタイアできないよ。コマンド選択で えらんでね');
    return;
  }
  // 2026/12/15 修正(夜間バグ探し第2周): アリーナ勝利確定直後(結果表示待ち)に
  // リタイアすると敗北処理と二重に走った。確定後はリタイアを受け付けない。
  // 2026/12/15 修正(第3周): 確定フラグはアリーナ終了後も残るため、ガードは
  // アリーナ戦だけに効かせる(通常・協力・PvPのリタイアまで塞いでいた)。
  if (kind === 'arena' && typeof (window as any).isArenaResultDecided === 'function' && (window as any).isArenaResultDecided()) return;
  const messages: Record<string, string> = {
    pvp: 'リタイアする？\nゲームオーバーになって、あなたの負けとして 決着します',
    coop: 'リタイアする？\nゲームオーバーになって、あなただけ 戦闘から離脱します。\n報酬は もらえません',
    arena: 'リタイアする？\nゲームオーバーになって、負けとして 記録されます',
    trainer: 'リタイアする？\nゲームオーバーになって、はいぼくとして扱われます。もう一度 挑戦できます。\n報酬は もらえません',
    normal: 'リタイアする？\nゲームオーバーになって 島に戻ります。\n報酬は もらえません（ペナルティも ありません）',
  };
  openConfirmDialog({
    id: 'battle-retire',
    message: messages[kind]!,
    yesLabel: 'リタイアする',
    noLabel: 'やめる',
    initialFocus: 'no',
    keyboardFollowsFocus: true,
    onYes: () => executeBattleRetire(kind),
  });
}
window.requestBattleRetire = requestBattleRetire;
// 2026/12/09 追加(戦闘リタイア): PvP・協力は actuallyStartBattle を通らないため、
// 各戦闘の開始経路からリタイア進行中フラグを戻せる口を用意する
window.resetBattleRetireState = () => { battleRetireInProgress = false; };

function executeBattleRetire(kind: 'pvp' | 'coop' | 'arena' | 'trainer' | 'normal'): void {
  if (battleRetireInProgress) return;
  // 周BC: 確認表示中に勝敗が決まった/会話が始まった場合も実行しない
  if (battleRetireBlockedByDecidedOutcome(kind)) return;
  // 確認表示中にラウンド実行へ入っていた場合も、協力以外は実行しない
  if (kind !== 'coop' && (window as any).isBattleResolving) return;
  // 2026/12/15 修正(第3周): 確認ダイアログ表示中にアリーナの勝敗が確定したら、
  // 「リタイアする」を押しても敗北処理を二重に走らせない。
  if (kind === 'arena' && typeof (window as any).isArenaResultDecided === 'function' && (window as any).isArenaResultDecided()) return;
  battleRetireInProgress = true;
  try {
    if (kind === 'pvp') {
      if (typeof (window as any).pvpRetireBattle === 'function') (window as any).pvpRetireBattle();
      return;
    }
    if (!battleState) return;
    if (kind === 'coop') {
      // 協力側が離脱通知・ホスト引き継ぎ・画面終了まで担う(報酬は付与しない)
      if (typeof (window as any).coopRetireBattle === 'function') (window as any).coopRetireBattle();
      return;
    }
    if (kind === 'arena') {
      // 2026/12/16 修正(loop6): 確定した時点でタイマーとラウンド実行を止める
      // (止めないと制限時間切れ・残り行動で復元済みHP・MPが再び減っていた)
      haltArenaBattleExecution();
      // 2026/12/24 修正(周R): リタイア確定時点で味方・敵両方の途中
      // モーションと姿勢を決着時専用戻しで待機へ戻す(ひんしは維持)。
      if (typeof (window as any).settleBattleEndPoses === 'function') (window as any).settleBattleEndPoses();
      // 2026/12/17 追加: ゲームオーバー表示を出してから、敗北として記録し、
      // 戦闘前HP・MPの復元と結果表示まで既存経路に任せる
      showRetireGameOver('リタイアした……', () => {
        if (typeof (window as any).onArenaBattleDefeat === 'function') (window as any).onArenaBattleDefeat();
      });
      return;
    }
    // 通常・ボス・イベント・トレーナー: 報酬なし・ペナルティなしで島へ戻る
    (battleState as any).foodPoisonCarryOver = true;
    setActionButtons(false);
    turnQueue = [];
    discardPendingActions(); // 選択済みアイテムは消費せず返す(逃走時と同じ扱い)
    // 戦闘中につかまえた個体も報酬にしない(endBattle の加入処理へ渡さない)
    if (typeof (window as any).discardPendingRecruits === 'function') (window as any).discardPendingRecruits();
    activeFighter = null;
    if (typeof window !== 'undefined' && typeof window.skillLogSetOutcome === 'function') {
      window.skillLogSetOutcome(kind === 'trainer' ? 'lose' : 'retire');
    }
    if (kind === 'trainer') {
      // 敗北扱い: トレーナーの勝利の声を出し、勝利フラグは立てない(再挑戦できる)
      try {
        if (typeof window.SFX !== 'undefined' && typeof window.SFX.voice === 'function') {
          const foes: any[] = (battleState && Array.isArray((battleState as any).enemies)) ? (battleState as any).enemies : [];
          window.SFX.voice(trainerWinVoiceName(foes.find((en: any) => en && en.isTrainerBattle)));
        }
      } catch (err) { /* 声は失敗しても無視 */ }
      log('リタイアした… トレーナーの勝ちだ');
    } else {
      log('リタイアした… 島へ戻る');
    }
    // 2026/12/24 修正(周R): リタイア確定時点で味方・敵両方の途中
    // モーションと踏み込み・跳躍・拡大した姿勢を決着時専用戻しで
    // 待機へ戻す(ひんしは倒れた姿勢を維持する)。
    if (typeof (window as any).settleBattleEndPoses === 'function') (window as any).settleBattleEndPoses();
    // 2026/12/17 追加: ゲームオーバー表示を出してから島へ戻る
    // (報酬なし・ペナルティなしの既存仕様はそのまま)
    showRetireGameOver(kind === 'trainer' ? 'リタイアした… トレーナーの勝ちだ' : 'リタイアした……', () => {
      if (typeof window !== 'undefined' && typeof (window as any).onSeaBattleRetire === 'function') (window as any).onSeaBattleRetire();
      endBattle();
      if (typeof (window as any).openIslandOverlay === 'function') (window as any).openIslandOverlay();
      if (typeof window.showToast === 'function') window.showToast('リタイアして 島に戻ったよ');
      if (!battleState) battleRetireInProgress = false;
    });
  } finally {
    // endBattle 後は battleState が消えるため、次の戦闘開始で false に戻す(保険でここでも戻す)
    if (!battleState) battleRetireInProgress = false;
  }
}
window.executeBattleRetire = executeBattleRetire;

/**
 * 2026/12/09 追加(みんなと対戦の体験): コマンド選択の制限時間60秒。
 * 協力ボスと同じ扱いで、過ぎたら選んでいない味方は「ぼうぎょ」になる。
 * 通常戦闘・ボス戦・トレーナー戦・PvP・協力では動かない(アリーナ判定で閉じる)。
 */
const ARENA_COMMAND_LIMIT_MS = 60000;
let arenaCommandTimer: number | null = null;
let arenaCommandDeadline = 0;
// 2026/12/16 修正(loop6): アリーナの結果が確定したら実行を止める印。
// タイマー・時間切れ処理・ラウンド継続・次ラウンド開始を止め、HP・MP復元は
// 戦闘終了直前(online-hub.ts)に行う。新しい戦闘開始で戻す。
let arenaBattleHalted = false;

function ensureArenaTimerChip(): HTMLElement | null {
  let chip = document.getElementById('arena-timer-chip');
  if (chip) return chip;
  const overlayEl = document.getElementById('battle-overlay');
  if (!overlayEl) return null;
  chip = document.createElement('div');
  chip.id = 'arena-timer-chip';
  chip.className = 'arena-timer-chip';
  chip.style.display = 'none';
  overlayEl.append(chip);
  return chip;
}

function stopArenaCommandTimer(): void {
  if (arenaCommandTimer !== null) { window.clearInterval(arenaCommandTimer); arenaCommandTimer = null; }
  const chip = document.getElementById('arena-timer-chip');
  if (chip) chip.style.display = 'none';
}

/** アリーナ結果確定時にタイマーと未実行の行動を止める(実行中の1行動は終わらせる) */
function haltArenaBattleExecution(): void {
  arenaBattleHalted = true;
  stopArenaCommandTimer();
  turnQueue = [];
  discardPendingActions();
  activeFighter = null;
  try { setActionButtons(false); } catch (err) { /* 表示更新の失敗で停止自体を止めない */ }
}
(window as any).haltArenaBattleExecution = haltArenaBattleExecution;

function startArenaCommandTimer(): void {
  stopArenaCommandTimer();
  if (!isArenaBattle() || arenaBattleHalted) return;
  arenaCommandDeadline = Date.now() + ARENA_COMMAND_LIMIT_MS;
  const chip = ensureArenaTimerChip();
  // loop28: 縦持ちゲート裏ではコマンド制限時間を消費しない(入力できない
  // 間に時間切れで全員ぼうぎょになっていた。オンラインの協力・対戦は
  // 相手がいるため対象外、アリーナは1人用なので保留できる)。
  // loop38: タブ非表示でも期限だけ実時間で過ぎ、戻った瞬間に時間切れ
  // 解決していた(1人用なので縦持ちと同じく保留できる。制限時間は不変)。
  let arenaTimerLastTickAt = Date.now();
  const tick = () => {
    if (!battleState || !isArenaBattle()) { stopArenaCommandTimer(); return; }
    const nowMs = Date.now();
    const portraitBlocked = (typeof (window as any).isPortraitOrientationBlocked === 'function'
      && (window as any).isPortraitOrientationBlocked())
      || (typeof document !== 'undefined' && document.hidden);
    if (portraitBlocked) arenaCommandDeadline += Math.max(0, nowMs - arenaTimerLastTickAt);
    arenaTimerLastTickAt = nowMs;
    const left = Math.max(0, Math.ceil((arenaCommandDeadline - Date.now()) / 1000));
    if (chip) {
      chip.style.display = '';
      chip.textContent = `コマンド残り ${left}秒`;
      chip.classList.toggle('warning', left <= 10);
    }
    if (left <= 0) {
      stopArenaCommandTimer();
      arenaTimeoutGuard();
    }
  };
  tick();
  arenaCommandTimer = window.setInterval(tick, 500);
}

/** 制限時間切れ: 選んでいない味方をぼうぎょにしてラウンドを実行する */
function arenaTimeoutGuard(): void {
  if (!battleState || arenaBattleHalted || (window as any).isBattleResolving) return;
  if (typeof (window as any).isArenaResultDecided === 'function' && (window as any).isArenaResultDecided()) return;
  log('じかんぎれ！ えらんでいない なかまは ぼうぎょする');
  const getSpd = (typeof window.getSpeed === 'function') ? window.getSpeed : ((f: Fighter) => f.spd || 10);
  const remaining: Fighter[] = [];
  if (activeFighter) remaining.push(activeFighter);
  remaining.push(...turnQueue);
  turnQueue = [];
  activeFighter = null;
  for (const f of remaining) {
    if (!f || f.hp <= 0) continue;
    // 2026/12/25 修正(周AD): nextActorと同じく離脱中は足止め回数を消費しない。
    if ((f as any).rotting) {
      log((f as any).coconutTaken
        ? `${escapeHtml(f.name)} は ココナッツに されて 離脱している！`
        : `${escapeHtml(f.name)} は 腐敗して うごけない！`);
      continue;
    }
    if (f.bound) {
      // 2026/12/12 修正(戦闘点検): 時間切れでも足止めの残り回数を1回ぶん消費する
      // (nextActor と同じ扱い。回数を持たない足止めは1回で解ける)。
      const boundRemain = Math.max(0, ((f.boundTurns || 1) - 1));
      f.boundTurns = boundRemain;
      f.bound = boundRemain > 0;
      log(boundRemain > 0
        ? `${escapeHtml(f.name)} は からみつかれて まだ うごけない！`
        : `${escapeHtml(f.name)} は からみつかれて うごけない！`);
      // 2026/12/14 修正(朝までのバグ見つけ): 時間切れ経路でもため中断を処理する
      if (f.chargingSkill) {
        log(`${escapeHtml(f.name)} の ためは とけてしまった！`);
        f.chargingSkill = null; f.chargeTargetRef = null;
      }
      continue;
    }
    if ((f.confuseTurns || 0) > 0 && Math.random() < 0.5) {
      log(`${escapeHtml(f.name)} は こんらんしている！`);
      if (f.chargingSkill) {
        log(`${escapeHtml(f.name)} の ためは とけてしまった！`);
        f.chargingSkill = null; f.chargeTargetRef = null;
      }
      pendingActions.push({ fighter: f, speed: getSpd(f), run: () => {
        if (typeof window.executeConfusedAllyAttack === 'function') return window.executeConfusedAllyAttack(f);
      }, isDefend: false, auto: true });
      queuedFighters.push(f);
      continue;
    }
    if ((f.angerTurns || 0) > 0 && f.chargingSkill) {
      log(`${escapeHtml(f.name)} の ためは とけてしまった！`);
      f.chargingSkill = null; f.chargeTargetRef = null;
    }
    if ((f.angerTurns || 0) > 0 || f.isGuestNPC) {
      // 2026/12/10 追加(ステージ12): 支援役ゲストは時間切れ経路でも支援行動を選ぶ
      if (f.isGuestNPC && f.guestSupport && (f.angerTurns || 0) <= 0) {
        pendingActions.push({ fighter: f, speed: getSpd(f), run: decideGuestSupportRun(f), isDefend: false, auto: true });
        queuedFighters.push(f);
        continue;
      }
      const aliveEnemies = battleState.enemies.filter((e: BattleEnemy) => e.alive && e.hp > 0);
      const target: BattleEnemy | null = aliveEnemies.length > 0
        ? aliveEnemies[Math.floor(Math.random() * aliveEnemies.length)]!
        : ((typeof window.snapshotCommandTarget === 'function') ? window.snapshotCommandTarget() : null);
      pendingActions.push({ fighter: f, speed: getSpd(f), run: () => {
        if (typeof window.executeSingleAttack === 'function') return window.executeSingleAttack(f, null, target);
      }, isDefend: false, auto: true });
      queuedFighters.push(f);
      continue;
    }
    // 2026/12/14 修正(朝までのバグ見つけ): ため発動待ちが時間切れでぼうぎょに
    // されていた。通常経路と同じくためた技を自動発動する。
    if (f.chargingSkill) {
      const chargeSkill = f.chargingSkill;
      const chargeTarget = f.chargeTargetRef || null;
      log(`<span style="color:var(--gold); font-weight:bold;">${escapeHtml(f.name)} の ためが 完了した！</span>`);
      pendingActions.push({ fighter: f, speed: getSpd(f), run: () => {
        if (typeof window.executeSkillAttack === 'function') return window.executeSkillAttack(f, null, chargeSkill, chargeTarget);
      }, isDefend: false, auto: true });
      queuedFighters.push(f);
      continue;
    }
    pendingActions.push({ fighter: f, speed: getSpd(f), run: () => {
      if (typeof executeDefend === 'function') return executeDefend(f);
      f.defending = true;
    }, isDefend: true });
    queuedFighters.push(f);
  }
  resolveRound();
}

(window as any).arenaCommandTimerState = () => ({
  active: arenaCommandTimer !== null,
  remainingMs: Math.max(0, arenaCommandDeadline - Date.now()),
});
(window as any).arenaExpireCommandTimer = () => { arenaCommandDeadline = Date.now(); };

/**
 * 2026/12/08 追加(逃走不可の戦闘): ボス戦・衛兵ボス戦・トレーナー戦・イベント戦
 * (追跡・突撃イベント)・アリーナ戦では逃げられない。
 * fleeableEvent の敵だけの戦闘は例外として逃げられる(現行の配置では使っていない)。
 * 2026/12/10 変更(逃走フラグ棚卸し): 汎用イベント戦(isEventBattle、仲良し2人組の
 * 勝負など)を対象に加えた。また、ボスが倒れて召喚した雑魚だけが残った状態でも
 * ボス戦として逃げられないよう、一度でも逃走不可の敵がいた戦闘では判定を保持する
 * (倒れた敵は battleState.enemies から取り除かれるため、生存中だけを見ると
 * ボス撃破後の残党戦で逃走が解けてしまっていた)。
 */
function battleFleeBlocked(): boolean {
  if (!battleState || !Array.isArray(battleState.enemies)) return false;
  const blockedNow = battleState.enemies.some((en: any) => en && en.hp > 0 && !en.fleeableEvent
    && (en.isBoss || en.isCoopBattle || en.isGuardBoss || en.isTrainerFighter || en.isTrainerBattle || en.isArenaBattle || en.chaseEvent || en.chargeEvent || en.isBossRush || en.isEventBattle));
  if (blockedNow) (battleState as any).fleeBlockedLatch = true;
  return blockedNow || !!(battleState as any).fleeBlockedLatch;
}
(window as any).battleFleeBlocked = battleFleeBlocked;

/**
 * 2026/12/13 追加(逃走のレベル帯化): 現在の戦闘の「にげる」成功率。
 * 味方は主人公＋パーティの平均Lv (ゲストNPCは含めない)、敵は生存中の
 * 全員の表示Lvと逃走耐性から一番低い成功率を取る (config.ts の
 * calcBattleFleeChance が唯一の定義)。表示Lvが無い敵 (増援など) は
 * ステージ基準Lv (calcCaptureLevel) で代用する。
 * ボタンの説明表示と、実行時のログ・判定はすべてこの結果を使うため
 * 食い違わない。戦闘中でなければ null。
 */
function currentBattleFleeChance(): { chance: number; partyLevel: number; enemyLevel: number; resistance: number } | null {
  if (!battleState || !Array.isArray(battleState.enemies)) return null;
  const fighters = (typeof (window as any).getPlayerFighters === 'function')
    ? (window as any).getPlayerFighters()
    : (typeof window.getAllFighters === 'function' ? window.getAllFighters() : []);
  const partyLevels = (Array.isArray(fighters) ? fighters : []).map((f: any) => (f && f.level) || 1);
  const fallbackEnemyLevel = (typeof window.calcCaptureLevel === 'function')
    ? window.calcCaptureLevel(null, false, (typeof currentStageNo === 'number' ? currentStageNo : 1)) : 1;
  if (typeof (window as any).calcBattleFleeChance !== 'function') return null;
  return (window as any).calcBattleFleeChance(partyLevels, battleState.enemies, fallbackEnemyLevel);
}
(window as any).currentBattleFleeChance = currentBattleFleeChance;

function setCmdLabel(btn: HTMLButtonElement | null, label: string, reason = ''): void {
  if (!btn) return;
  // 2026/12/25 修正(周AL・表示一致): 総攻撃ボタンはラベル span の後ろに
  // 栄養バッジ span(#all-out-nutrient、常時非表示)があるため、
  // span:last-child だと理由表示(仲間がたりない等)が隠れたバッジへ
  // 書かれてボタンに出なかった。アイコン・バッジ・回数表示を除いた
  // 最後の span をラベルとして扱う。
  const labelSpans = Array.from(btn.querySelectorAll('span')).filter((sp) => {
    const el = sp as HTMLElement;
    return !el.classList.contains('cmd-icon')
      && el.id !== 'all-out-nutrient' && el.id !== 'magic-fork-count'
      && el.id !== 'skill-element-badge';
  });
  const el = (labelSpans[labelSpans.length - 1] as HTMLElement | undefined) || null;
  if (el) el.textContent = reason ? `${label}・${reason}` : label;
  btn.title = reason;
  if (reason) btn.setAttribute('aria-label', `${label}（${reason}）`); else btn.removeAttribute('aria-label');
}
let commandButtonsEnabled = false;
function setActionButtons(enabled: boolean): void {
  commandButtonsEnabled = enabled;
  // 行動中も単体敵のHPバーは表示したままにして削れ方をリアルタイムに見せる
  const enemyHpFloatEl = document.getElementById('enemy-hp-float');
  if (enemyHpFloatEl) {
    enemyHpFloatEl.dataset.commandSelect = enabled ? 'true' : 'false';
    if (battleState && battleState.enemies.length <= 1) {
      enemyHpFloatEl.style.display = 'block';
    }
  }
  // 2026/12/08 追加(協力戦闘統合): 協力では総攻撃・栄養コンボ・弁当につめる・
  // アイテム・にげる・魔法のフォークを使えない(コマンドは こうげき/とくぎ/ぼうぎょ のみ)。
  const coopBattle = isCoopBattle();
  // 2026/12/08 追加(アリーナ作り直しC): アリーナではアイテム・捕獲・にげる・
  // 栄養コンボ(特殊必殺技)を使えない。通常の総攻撃は使える。
  const arenaBattle = isArenaBattle();
  // 2026/12/09 追加(ボスラッシュ20連戦): 20連戦では捕獲できない(にげるは battleFleeBlocked 側)
  const bossRushBattle = !!(battleState && Array.isArray(battleState.enemies)
    && battleState.enemies.some((en: any) => en && en.isBossRush));
  // 2026/12/10 追加(無限の島): 中ボス・しんかいの主は捕獲できない(にげるは isBoss で battleFleeBlocked 側)
  const infiniteBossBattle = !!(battleState && Array.isArray(battleState.enemies)
    && battleState.enemies.some((en: any) => en && en.isInfiniteBoss));
  if (btnNormalAtk) {
    btnNormalAtk.disabled  = !enabled;
    // 2026/12/21 追加(ユーザー決定): 全攻撃全体化した種族は通常攻撃も
    // 全体なので、ボタン表示も実判定に合わせて「全体こうげき」にする。
    const normalAoe = !!(activeFighter && typeof isAllAttacksAoeType === 'function' && isAllAttacksAoeType(activeFighter.typeRef, activeFighter.name));
    // スマホ横持ち740pxで「全体こうげき」が省略表示になるため短くする
    setCmdLabel(btnNormalAtk, normalAoe ? '全体攻撃' : 'こうげき');
  }
  if (btnAllOut) btnAllOut.disabled = !enabled || coopBattle;
  if (btnSkill) btnSkill.disabled      = !enabled;
  // つかまえるは全体の有効/無効に加えて、残り回数が尽きているか、幻の敵なら常にグレーアウト(2026/07/28 追加)
  if (btnCapture) {
    const captureUses = (typeof captureUsesLeft === 'number') ? captureUsesLeft : 0;
    btnCapture.disabled = !enabled || coopBattle || arenaBattle || bossRushBattle || infiniteBossBattle || captureUses <= 0 || isCurrentEnemyUncatchable() || isFoodPoisonBattleActive();
  }
  if (btnDefend) btnDefend.disabled     = !enabled;
  if (btnRun) {
    // 2026/12/08 変更(逃走不可の戦闘): ボス戦・トレーナー戦・イベント戦・アリーナ戦は
    // 「にげる」ボタン自体を選べなくする(判定は battleFleeBlocked に集約)。
    const fleeBlocked = battleFleeBlocked();
    btnRun.disabled = !enabled || fleeBlocked;
    // 2026/12/13 追加(逃走のレベル帯化): 押す前に成功率が分かるよう、
    // ボタンの説明に判定と同じ定義 (currentBattleFleeChance) の値を出す。
    const runLabel = btnRun.querySelector('span:last-child');
    if (fleeBlocked) {
      btnRun.title = 'この戦闘からは にげられない';
      // 2026/12/19 厳し目評価: スマホ横持ちでは title が見えないため、
      // ボタン内にも理由を出す(成功率表示と同じ考え方)
      if (runLabel) runLabel.textContent = 'にげられない';
      btnRun.setAttribute('aria-label', 'にげられない（この戦闘からは にげられない）');
    } else {
      const flee = currentBattleFleeChance();
      const fleePct = flee
        ? ((typeof (window as any).fleeChancePct === 'function')
          ? (window as any).fleeChancePct(flee.chance) : Math.round(flee.chance * 100))
        : null;
      btnRun.title = flee ? `にげる（成功率 約${fleePct}%）` : 'にげる';
      btnRun.removeAttribute('aria-label');
      // 2026/12/16 修正(第4周): スマホ横持ちではtitleが見えないためボタン内にも出す
      if (runLabel) runLabel.textContent = flee ? `にげる 約${fleePct}%` : 'にげる';
    }
  }
  if (btnBattleRetireCmd) {
    // 2026/12/09 追加(戦闘リタイア): リタイアは逃走とは別扱いで、にげるが選べない
    // 戦闘でも選べる。通常はコマンド選択中(enabled)だけ押せるが、協力では
    // 全員の選択待ち・再生中でも離脱できるよう押せるままにする。
    btnBattleRetireCmd.disabled = battleRetireInProgress || (!enabled && !coopBattle);
  }
  if (btnItem) {
    btnItem.disabled = !enabled || coopBattle || arenaBattle;
    // 2026/12/14 追加(リリース前点検): 捕獲・総攻撃とそろえて使えない理由を出す
    setCmdLabel(btnItem, 'アイテム', arenaBattle ? '対戦では不可' : coopBattle ? '協力では不可' : '');
  }
  // 2026/09/11 追加: 「魔法のフォーク」。ステージ5入手前は非表示のまま。
  // 入手後は、つかまえるコマンドと同じ要領で残り回数が尽きたらグレーアウトする。
  if (btnMagicFork) {
    const hasFork = typeof window.storyFlags !== 'undefined' && !!window.storyFlags.hasMagicFork;
    btnMagicFork.style.display = hasFork ? '' : 'none';
    if (hasFork) {
      const usesLeft = (battleState && typeof battleState.forkUsesRemaining === 'number') ? battleState.forkUsesRemaining : 0;
      btnMagicFork.disabled = !enabled || coopBattle || usesLeft <= 0;
      btnMagicFork.title = coopBattle ? '協力バトルでは つかえないよ'
        : usesLeft <= 0 ? 'この戦闘では もう つかえないよ' : '';
      const forkLabel = btnMagicFork.querySelector('span:last-child');
      if (forkLabel && forkLabel.firstChild) forkLabel.firstChild.textContent = coopBattle ? 'フォーク・協力不可' : usesLeft <= 0 ? 'フォーク・回数なし' : 'フォーク';
      if (btnMagicFork.title) btnMagicFork.setAttribute('aria-label', `フォーク（${btnMagicFork.title}）`); else btnMagicFork.removeAttribute('aria-label');
      if (magicForkCountEl) magicForkCountEl.textContent = `(${usesLeft})`;
    }
  }
  if (btnCmdBack) {
    const qCount = Array.isArray(queuedFighters) ? queuedFighters.length : 0;
    // 2026/12/14 修正(リリース前点検): 直前が自動行動(こんらん・おこり・ため発動・
    // ゲスト)なら「もどる」で差し戻せないようにする
    const lastPending = pendingActions.length > 0 ? pendingActions[pendingActions.length - 1] : null;
    btnCmdBack.disabled = !enabled || qCount === 0 || !!(lastPending && lastPending.auto);
    setCmdLabel(btnCmdBack, 'もどる', qCount === 0 ? '戻す行動なし' : (lastPending && lastPending.auto) ? '自動行動は不可' : '');
  }
}

/** ストーリー上、タケオがその戦闘に同行しているかを一か所で判定する。 */
function isTakeoStoryGuestAllowed(stageNo: number | null | undefined, flags: any): boolean {
  if (stageNo === 4) return !flags.seenTakeoCurseAftermath;
  if (stageNo === 9) return !flags.seenBossVictory_stage9;
  // 2026/12/10 追加: ステージ12はマロンライダー撃破でタケオが正式加入するため、
  // 撃破後の再戦ではゲスト参戦しない(加入済みならパーティ側で戦う)。
  if (stageNo === 12) return !flags.seenBossVictory_stage12;
  return true;
}
window.isTakeoStoryGuestAllowed = isTakeoStoryGuestAllowed;

/**
 * 2026/12/11 追加(ユーザー決定): ステージ12のマロンライダー戦でタケオが支援参戦するのは
 * 初回(ステージ12未クリア)の戦いだけ。クリア後の再戦では参戦しない。
 * 判定はステージ12のクリア済みかどうかを正とし、旧セーブでもクリア済みなら再戦扱いにする。
 * ボスラッシュ・協力・アリーナ・無限の島のボス戦にも出さない。
 */
function isStage12TakeoGuestAllowed(enemy: any, stageNo: number | null | undefined, flags: any, stage12Cleared: boolean, takeoPermanent: boolean): boolean {
  if (!enemy || !enemy.isBoss) return false;
  if (stageNo !== 12) return false;
  if (enemy.isBossRush || enemy.isCoopBattle || enemy.isArenaBattle || enemy.isInfiniteBoss) return false;
  if (takeoPermanent) return false;
  if (stage12Cleared) return false;
  return isTakeoStoryGuestAllowed(12, flags || {});
}
(window as any).isStage12TakeoGuestAllowed = isStage12TakeoGuestAllowed;

let battleTutorialPracticeActive: boolean = false;
let battleTutorialStepIndex: number = 0;

interface BattleTutorialStep {
  selector: string;
  label: string;
  hint: string;
}

// 2026/08/18 追加: 「こうげき」だけの単発実習だったのを、実戦で覚えられる
// 主要3コマンドを1つずつ実際に押しながら覚える形に拡張(仕様相談の結果)。
// 2026/10/08 変更: とくぎがLv.1から使える設計になったので、「とくぎ」も実習に加えた
// (こうげき → とくぎ → アイテム → ぼうぎょ)。実習中に押した場合は、重複するので
// 一言トーストは出さない(battle-commands.ts側。押したこと自体は「見た」として記録する)。
// つかまえる/総攻撃/にげる・もどるは、従来どおり初めて押した時にトーストのみ表示する。
const BATTLE_TUTORIAL_STEPS: BattleTutorialStep[] = [
  { selector: '#btn-normal-atk', label: 'こうげき', hint: '実習：「こうげき」は MPを使わない基本攻撃だ。押してみよう' },
  { selector: '#btn-skill',      label: 'とくぎ',   hint: '実習：「とくぎ」は MPを使う強力なわざだ。押して中身を見てみよう' },
  { selector: '#btn-item',       label: 'アイテム', hint: '実習：「アイテム」は きずぐすりなどを使うコマンドだ。押してみよう' },
  { selector: '#btn-defend',     label: 'ぼうぎょ', hint: '実習：「ぼうぎょ」は そのターンのダメージを軽くする。押してみよう' },
];

/** ステージ1の最初の戦闘で、主要4コマンドを1つずつ実際に押してもらう。 */
function startBattleTutorialPractice(): void {
  battleTutorialPracticeActive = true;
  battleTutorialStepIndex = 0;
  showBattleTutorialStep();
}

let battleTutorialCursorTimer: number | null = null;

/**
 * 実習カーソルの置き直し(2026/12/08 追加)。
 * 「とくぎ」「アイテム」を押すとパネルが開き、次のステップの対象ボタンが
 * パネルの下に隠れる。隠れている間は枠と指を消し、パネルが閉じたら出し直す。
 * パネルの開閉経路が多いため、実習中だけ短い間隔で見直す形にした。
 */
function refreshBattleTutorialCursor(): void {
  if (!battleTutorialPracticeActive) return;
  const step = BATTLE_TUTORIAL_STEPS[battleTutorialStepIndex];
  if (!step) return;
  const target = document.querySelector(step.selector) as HTMLElement | null;
  const cursor = document.getElementById('takeo-tutorial-cursor');
  const ring = document.getElementById('takeo-tutorial-ring');
  if (!target) return;
  // とくぎ/アイテムのパネルが開いている間は枠を隠す。
  // 画面サイズによってはパネルが次のボタンを覆い、覆わない場合でも
  // 「まずパネルを閉じる」のが正しい次の一手になるため、開いている間は出さない。
  const covered = [skillPanel, itemPanel].some((panel) => !!panel && panel.style.display === 'flex');
  if (covered) {
    if (cursor) cursor.classList.remove('active');
    if (ring) ring.classList.remove('active');
    return;
  }
  if (typeof window.updateTakeoTutorialCursor === 'function') {
    window.updateTakeoTutorialCursor({
      tutorialTarget: step.selector, tutorialCursorLabel: step.label,
      tutorialMode: 'press', tutorialProgress: `${battleTutorialStepIndex + 1}/${BATTLE_TUTORIAL_STEPS.length}`,
    });
  }
}

/** 現在のステップに応じてヒント表示・カーソル・ボタン有効/無効を更新する。 */
function showBattleTutorialStep(): void {
  const step = BATTLE_TUTORIAL_STEPS[battleTutorialStepIndex];
  if (!step) { finishBattleTutorialPractice(); return; }
  const hint = document.getElementById('battle-tutorial-hint');
  if (hint) {
    // 2026/10/02 変更: 「実習 1/3：」と進み具合を出す
    hint.textContent = step.hint.replace(/^実習：/, `実習 ${battleTutorialStepIndex + 1}/${BATTLE_TUTORIAL_STEPS.length}：`);
    hint.style.display = 'block';
  }
  setActionButtons(false);
  const targetBtn = document.querySelector(step.selector) as HTMLButtonElement | null;
  if (targetBtn) targetBtn.disabled = false;
  refreshBattleTutorialCursor();
  if (battleTutorialCursorTimer === null) {
    battleTutorialCursorTimer = window.setInterval(refreshBattleTutorialCursor, 300);
  }
}

/**
 * コマンドボタンのクリックハンドラから呼ぶ。今の実習ステップが対象の
 * ボタンと一致していれば次のステップへ進める(一致しなければ何もしない=false)。
 * @returns {boolean} 実習の対象ボタンだった場合はtrue
 */
function advanceBattleTutorialStep(selector: string): boolean {
  if (!battleTutorialPracticeActive) return false;
  const step = BATTLE_TUTORIAL_STEPS[battleTutorialStepIndex];
  if (!step || step.selector !== selector) return false;
  battleTutorialStepIndex += 1;
  // 2026/08/18 修正: 「アイテム」はパネルを開くだけでラウンドが進まないため、
  // ラウンド解決(nextActor経由)を待たず、ここで即座に次のステップの表示へ
  // 切り替える(「こうげき」「ぼうぎょ」は直後にqueueAction→setActionButtons(false)
  // が走るが、その後nextActor()で改めて同じ内容が表示されるだけなので問題ない)。
  if (battleTutorialStepIndex >= BATTLE_TUTORIAL_STEPS.length) {
    finishBattleTutorialPractice();
  } else {
    showBattleTutorialStep();
  }
  return true;
}

function finishBattleTutorialPractice(): void {
  if (!battleTutorialPracticeActive) return;
  battleTutorialPracticeActive = false;
  if (battleTutorialCursorTimer !== null) {
    window.clearInterval(battleTutorialCursorTimer);
    battleTutorialCursorTimer = null;
  }
  const hint = document.getElementById('battle-tutorial-hint');
  if (hint) hint.style.display = 'none';
  if (typeof window.hideTakeoTutorialCursor === 'function') window.hideTakeoTutorialCursor();
  if (typeof window.storyFlags !== 'undefined') window.storyFlags.seenTakeoBattlePractice = true;
  if (typeof window.saveGame === 'function') window.saveGame(false);
  if (typeof window.showToast === 'function') window.showToast('いいぞ！ いまの操作が、戦闘の基本だ！');
  setActionButtons(true);
}
window.startBattleTutorialPractice = startBattleTutorialPractice;
window.advanceBattleTutorialStep = advanceBattleTutorialStep;

/* ---------------------------------------------------------
   2026/12/04 追加(段階1・案2): 栄養の「総攻撃」誘導実習。
   栄養チュートリアルの文章説明を置き換える実習で、基本実習(4ステップ)が
   終わったあと、同じ戦闘の中で「特殊必殺技(栄養を使う総攻撃)」を一度押させる。
   村の実習(案1)でタンパク質が胃袋に入っているので、ステージ1の敵(弱点=
   タンパク質)には押せば必ず弱点ヒットが出る。ステップ数は増やしていない
   (基本実習のステップは従来どおり4つ。こちらは栄養チュートリアル側の置き換え)。
   敵が先に倒れた等で条件がそろわない戦闘では発動せず、通常の戦闘として進む。
--------------------------------------------------------- */
let nutritionAllOutPracticePending = false;
let nutritionAllOutPracticeActive = false;

/** 栄養チュートリアルが始まる最初の戦闘で、誘導実習の予約を立てる(startBattle から呼ぶ) */
function armNutritionAllOutPractice(): void {
  if (typeof window.storyFlags !== 'undefined' && window.storyFlags.seenNutritionAllOutPractice) return;
  nutritionAllOutPracticePending = true;
}

/** 誘導の発動条件がそろっているか(現在の敵の弱点栄養が胃袋にあり、総攻撃が使えるか) */
function nutritionAllOutPracticeReady(): { weak: string } | null {
  if (!battleState || !battleState.enemies) return null;
  if (typeof window.getEnemyNutrientWeakness !== 'function' || typeof window.getNutritionBuffer !== 'function') return null;
  const target = (typeof window.currentEnemy === 'function') ? window.currentEnemy() : null;
  const enemy = (target && target.hp > 0) ? target : battleState.enemies.find(e => e.hp > 0);
  if (!enemy || !enemy.type) return null;
  const weak = window.getEnemyNutrientWeakness(enemy.type);
  if (!weak) return null;
  if (!window.getNutritionBuffer().includes(weak)) return null;
  // 総攻撃が使えるのは「自分を含めて、まだ行動していない仲間が2人以上」のとき
  if (1 + turnQueue.length < 2) return null;
  // 選ばれている栄養が弱点と違うと刺さらないので、既定の選び方(最新の栄養)で弱点になることも確認する
  if (typeof window.pickAllOutNutrient === 'function' && window.pickAllOutNutrient() !== weak) return null;
  return { weak };
}

/** updateCommandUI の最後で呼ぶ。条件がそろえば誘導を開始する */
function maybeStartNutritionAllOutPractice(): void {
  if (isCoopBattle()) return; // 2026/12/08 追加(協力戦闘統合): 協力では栄養の誘導実習は出さない
  if (isArenaBattle()) return; // 2026/12/08 追加(アリーナ作り直しC): アリーナでは栄養コンボ自体が使えない
  if (!nutritionAllOutPracticePending || nutritionAllOutPracticeActive) return;
  if (battleTutorialPracticeActive) return; // 基本実習が終わってから
  const ready = nutritionAllOutPracticeReady();
  if (!ready) return;
  nutritionAllOutPracticePending = false;
  nutritionAllOutPracticeActive = true;
  // 弱点の栄養が選ばれた状態にしておく(押せば必ず弱点ヒットになる)
  if (typeof window.selectAllOutNutrient === 'function') window.selectAllOutNutrient(ready.weak);
  setActionButtons(false);
  if (btnAllOut) btnAllOut.disabled = false; // 特殊必殺技ボタンの可否判定がこのボタンの disabled を見るため
  applyAllOutPracticeGuide();
  // 2026/12/08 修正(夜間監査): window.NUTRIENT_NAMES は未割当で常に汎用文になっていたため、
  // 既存アクセサ getNutritionDisplayName 経由で実名を出す
  const weakName = (typeof window.getNutritionDisplayName === 'function' && window.getNutritionDisplayName(ready.weak)) || '弱点の栄養';
  const hint = document.getElementById('battle-tutorial-hint');
  if (hint) {
    hint.textContent = `実習：胃袋の${weakName}が このてきの弱点だ！ 右上の「特殊必殺技」を押してみよう`;
    hint.style.display = 'block';
  }
  if (typeof window.updateTakeoTutorialCursor === 'function') {
    window.updateTakeoTutorialCursor({
      tutorialTarget: '#btn-nutrition-all-out', tutorialCursorLabel: '特殊必殺技',
      tutorialMode: 'press', tutorialProgress: '実習',
    });
  }
}

/**
 * 誘導中のパネル側の見た目を整える。栄養パネルは再描画されるたびにボタンが
 * 作り直されるので、stomach.ts の再描画直後からも呼ばれる(window 経由)。
 */
function applyAllOutPracticeGuide(): void {
  if (!nutritionAllOutPracticeActive) return;
  if (btnAllOut) btnAllOut.disabled = false;
  const normalBtn = document.getElementById('btn-normal-all-out') as HTMLButtonElement | null;
  if (normalBtn) normalBtn.disabled = true; // ふつうの総攻撃では弱点ヒットにならないので押させない
}
window.applyAllOutPracticeGuide = applyAllOutPracticeGuide;

/** 特殊必殺技がキューに入ったら誘導を終える(battle-commands.ts の queueAllOut から呼ばれる) */
function completeNutritionAllOutPractice(): void {
  if (!nutritionAllOutPracticeActive && !nutritionAllOutPracticePending) return;
  nutritionAllOutPracticeActive = false;
  nutritionAllOutPracticePending = false;
  const hint = document.getElementById('battle-tutorial-hint');
  if (hint) hint.style.display = 'none';
  if (typeof window.hideTakeoTutorialCursor === 'function') window.hideTakeoTutorialCursor();
  if (typeof window.storyFlags !== 'undefined') window.storyFlags.seenNutritionAllOutPractice = true;
  // 文章説明の代わりの実習が済んだので、栄養チュートリアル本体も体験済みとして畳む
  if (typeof (window as any).markNutritionTutorialSeen === 'function') (window as any).markNutritionTutorialSeen();
  if (typeof window.saveGame === 'function') window.saveGame(false);
  if (typeof window.showToast === 'function') window.showToast('いいぞ！ それが弱点を突く総攻撃だ！');
}
window.completeNutritionAllOutPractice = completeNutritionAllOutPractice;
window.isNutritionAllOutPracticeActive = () => nutritionAllOutPracticeActive;

/**
 * 2026/12/26追加(周DB): セーブ置き換え(競合控え復元・ファイル読み込み・
 * はじめから)で、置き換え前の戦闘実習・栄養実習を畳む。進行や予約を
 * 残すと、置き換え後の冒険で済みフラグが付いたり、体験済みの栄養実習が
 * もう一度誘導されたり、実習のボタン制限だけが残ったりしていた。
 * 済みフラグ・完了トースト・保存は出さず、戦闘中ならコマンド可否を
 * 実判定(updateCommandUI)で組み直す。数値・判定・報酬は変えない。
 */
function resetBattleTutorialForSaveRestore(): void {
  const wasPracticeActive = battleTutorialPracticeActive || nutritionAllOutPracticeActive;
  battleTutorialPracticeActive = false;
  battleTutorialStepIndex = 0;
  nutritionAllOutPracticePending = false;
  nutritionAllOutPracticeActive = false;
  if (battleTutorialCursorTimer !== null) {
    window.clearInterval(battleTutorialCursorTimer);
    battleTutorialCursorTimer = null;
  }
  const hint = document.getElementById('battle-tutorial-hint');
  if (hint) hint.style.display = 'none';
  if (typeof window.hideTakeoTutorialCursor === 'function') window.hideTakeoTutorialCursor();
  if (wasPracticeActive && battleState && activeFighter) updateCommandUI();
}
window.resetBattleTutorialForSaveRestore = resetBattleTutorialForSaveRestore;

/** 行動中キャラのコマンドボタン・行動キュー表示を更新する */
function updateCommandUI(): void {
  if (!activeFighter) return;
  // 2026/12/20 夜のバグ点検: 実習中は対象ボタンだけ有効化されているため、
  // ここで可否を再計算すると実習外のコマンドが押せてしまう。
  if (battleTutorialPracticeActive || nutritionAllOutPracticeActive) return;
  const cmdEnabled = commandButtonsEnabled;

  // 戻るボタンは現在の状態で有効かどうか（既に何かをキューに入れている場合に有効）
  // 2026/12/20 修正(全体バグ点検): setActionButtons の自動行動ガードをここで
  // 上書きして有効表示に戻していた(押しても undo 側で無言で止まる)。
  if (btnCmdBack) {
    const lastPending = pendingActions.length > 0 ? pendingActions[pendingActions.length - 1] : null;
    const autoLast = !!(lastPending && lastPending.auto);
    btnCmdBack.disabled = !cmdEnabled || queuedFighters.length === 0 || autoLast;
    setCmdLabel(btnCmdBack, 'もどる', queuedFighters.length === 0 ? '戻す行動なし' : autoLast ? '自動行動は不可' : '');
  }

  const isTrainer = !!activeFighter.isTrainer;

  // 2026/08/01 修正(UX改善): 以前はコマンドごとにstyle.display='none'/'flex'を切り替えていたため、
  // 行動中のキャラが変わるたびにボタンの並びがガタガタ動いて操作しづらいという指摘があった。
  // 今後は全ボタンを常にdisplay:flexのまま固定位置に置き、「今は選べない」を disabled(グレーアウト)
  // だけで表現する。表示/非表示の切り替えは一切しない。

  // 総攻撃: 自分を含めて、このラウンドでまだ行動していない仲間が2人以上いる時だけ選べる
  // (2026/08/01 追加)
  if (btnAllOut) {
    const remainingActors = [activeFighter, ...turnQueue].filter((f: Fighter) => typeof (window as any).canJoinAllOut !== 'function' || (window as any).canJoinAllOut(f)).length; // 参加可能な者だけ数える
    // 2026/12/08 追加(協力戦闘統合): 協力では総攻撃・栄養コンボは使えない
    const canAllOut = remainingActors >= 2 && !isCoopBattle();
    btnAllOut.disabled = !cmdEnabled || !canAllOut;
    setCmdLabel(btnAllOut, '総攻撃', isCoopBattle() ? '協力では不可' : canAllOut ? '' : '仲間がたりない');
    btnAllOut.title = isCoopBattle() ? '協力バトルでは つかえないよ' : canAllOut ? '' : 'ほかに まだ行動していない仲間がいる時だけ使えるよ';
    // 2026/11/19 追加: 胃袋パネルの「特殊必殺技」ボタンも同じ条件で使えるので、見た目を合わせる
    // 2026/12/08 変更(アリーナ作り直しC): アリーナでは栄養コンボ(特殊必殺技)だけ使えない。
    // 通常の総攻撃(#btn-normal-all-out)は使えるので、見た目を分ける。
    const canNutritionAllOut = canAllOut && !isArenaBattle();
    document.querySelectorAll('#btn-normal-all-out').forEach((el) => el.classList.toggle('is-unavailable', !canAllOut));
    document.querySelectorAll('#btn-nutrition-all-out').forEach((el) => {
      el.classList.toggle('is-unavailable', !canNutritionAllOut);
      // 2026/12/20 修正(全体バグ点検): 協力でも理由が無かった。title+ariaで出す
      const reason = isArenaBattle() ? 'みんなと対戦では つかえないよ'
        : isCoopBattle() ? '協力バトルでは つかえないよ'
        : !canAllOut ? 'ほかに まだ行動していない仲間がいる時だけ使えるよ' : '';
      (el as HTMLElement).title = reason;
      if (reason) el.setAttribute('aria-label', `特殊必殺技（${reason}）`); else el.removeAttribute('aria-label');
    });
  }

  // つかまえる: プレイヤー(トレーナー)専用。仲間の番の時は常にグレーアウトして表示だけ残す
  const captureTextEl = document.getElementById('capture-text');
  const uncatchable = isCurrentEnemyUncatchable();
  const captureUses = (typeof captureUsesLeft === 'number') ? captureUsesLeft : 0;
  if (btnCapture) {
    if (isFoodPoisonBattleActive()) {
      // 食中毒中は捕獲できない(捕獲で戦闘を終わらせる抜け道を塞ぐ)
      if (captureTextEl) captureTextEl.textContent = '弁当につめられない';
      btnCapture.title = '食中毒中は おなかが いたくて 弁当に つめられないよ';
      btnCapture.classList.add('mp-short');
      btnCapture.classList.add('capture-uncatchable');
      btnCapture.disabled = true;
    } else if (isArenaBattle()) {
      // 2026/12/08 追加(アリーナ作り直しC): アリーナの相手は弁当につめられない
      if (captureTextEl) captureTextEl.textContent = '弁当につめられない';
      btnCapture.title = 'みんなと対戦では つかえないよ';
      btnCapture.classList.add('mp-short');
      btnCapture.classList.add('capture-uncatchable');
      btnCapture.disabled = true;
    } else if (isCoopBattle()) {
      // 2026/12/08 追加(協力戦闘統合): 協力ボス・しもべは弁当につめられない
      if (captureTextEl) captureTextEl.textContent = '弁当につめられない';
      btnCapture.title = '協力バトルでは つかえないよ';
      btnCapture.classList.add('mp-short');
      btnCapture.classList.add('capture-uncatchable');
      btnCapture.disabled = true;
    } else if ((typeof window.currentEnemy === 'function') && ((window.currentEnemy() as any)?.isBossRush || (window.currentEnemy() as any)?.isInfiniteBoss)) {
      // 2026/12/14 修正(リリース前点検): ボスラッシュ/無限の島ボスは setActionButtons で
      // 無効化しても、この分岐が無くて「弁当につめる×N」表示+有効に戻り、押すと
      // executeCapture が無言で止めてターンだけ消えていた。理由つきで無効表示にする。
      if (captureTextEl) captureTextEl.textContent = '弁当につめられない';
      btnCapture.title = (window.currentEnemy() as any)?.isBossRush
        ? 'ボスラッシュでは 弁当につめられないよ'
        : '無限の島のボスは 弁当につめられないよ';
      btnCapture.classList.add('mp-short');
      btnCapture.classList.add('capture-uncatchable');
      btnCapture.disabled = true;
    } else if (!isTrainer) {
      if (captureTextEl) captureTextEl.textContent = '弁当・主人公だけ';
      btnCapture.title = 'なかまは 弁当につめられないよ';
      btnCapture.classList.add('mp-short');
      btnCapture.classList.remove('capture-uncatchable');
      btnCapture.disabled = true;
    } else if (uncatchable) {
      // 精霊の分身などは幻なので、そもそも「つかまえる」を選べないことを明示する(2026/07/28 追加)
      // 2026/12/19 厳し目評価: ボス初回は理由が title(ホバー)だけだとスマホで見えないため、
      // ボタン文字そのもので「再戦でつめられる」と分かるようにする(判定・回数は不変)
      const capTargetForText: any = (typeof window.currentEnemy === 'function') ? window.currentEnemy() : null;
      if (captureTextEl) captureTextEl.textContent = isBossCaptureLocked(capTargetForText) ? '再戦でつめられる' : '弁当につめられない';
      // 2026/12/14 修正(リリース前点検): 常時捕獲不可種・光復活・トレーナー戦まで
      // 一律「まぼろし」と誤表示していたため、理由ごとに分ける。
      const capTarget: any = (typeof window.currentEnemy === 'function') ? window.currentEnemy() : null;
      btnCapture.title = isBossCaptureLocked(capTarget)
        ? 'ボスは 1回 たおしたあとの再戦で 弁当につめられるよ'
        : capTarget?.isSummoned
          ? 'よばれた仲間は 弁当につめられない'
          : capTarget?.isTrainerBattle
            ? 'トレーナーの仲間は 弁当につめられない'
            : capTarget?.revivedByLight
              ? '光で よみがえった相手は 弁当につめられない'
              : capTarget?.type?.uncatchable
                ? 'この相手は 弁当につめられない'
                : 'まぼろしの相手は 弁当につめられない';
      btnCapture.classList.add('mp-short');
      // 2026/12/06 追加: 「弁当につめられない」は長いので、狭い画面では折り返して全部見せる
      btnCapture.classList.add('capture-uncatchable');
      btnCapture.disabled = true;
    } else {
      // 残り回数をボタンに表示(2026/07/28 追加: 0になったらグレーアウトはsetActionButtons側で処理)
      if (captureTextEl) captureTextEl.textContent = captureUses <= 0 ? '弁当・回数なし' : `弁当につめる×${captureUses}`;
      // 2026/12/19 厳し目評価: 残り0回のときだけ理由が無かったため添える
      btnCapture.title = captureUses <= 0 ? '弁当につめる回数が のこっていないよ' : '';
      btnCapture.classList.remove('capture-uncatchable');
      btnCapture.classList.toggle('mp-short', captureUses <= 0);
      btnCapture.disabled = !cmdEnabled || captureUses <= 0;
    }
  }

  // 2026/12/20 追加(全体バグ点検): 弁当ボタンの理由は title だけだったため aria にも出す
  if (btnCapture) {
    if (btnCapture.title) btnCapture.setAttribute('aria-label', `${captureTextEl?.textContent || '弁当につめる'}（${btnCapture.title}）`);
    else btnCapture.removeAttribute('aria-label');
  }

  // 2026/12/11 追加(最初の15分点検): 捕獲の案内は「ボタンを押した後」だけだったため、
  // 敵が弱ってきた時点で一度だけ先に知らせる(成功率はHPが減るほど上がる)。
  // 押した時のトースト(battle-commands.ts)とフラグを共有し、どちらか一度だけ出る。
  // 2026/12/19 変更: 初回捕獲では実習を挟むので、実習前の一言案内は重ねない。
  const capturePracticePending = typeof (window as any).capturePracticeBefore === 'function'
    && typeof window.storyFlags !== 'undefined' && !window.storyFlags.seenCapturePractice;
  if (isTrainer && !uncatchable && captureUses > 0 && !capturePracticePending
      && typeof window.storyFlags !== 'undefined' && !window.storyFlags.seenTakeoAdviceCapture
      && typeof window.STORY !== 'undefined' && window.STORY.takeoAdviceCaptureToast
      && typeof window.currentEnemy === 'function') {
    const target = window.currentEnemy();
    if (target && target.hp > 0 && target.maxHp > 0 && target.hp / target.maxHp <= 0.5) {
      window.storyFlags.seenTakeoAdviceCapture = true;
      if (typeof window.saveGame === 'function') window.saveGame(false);
      if (typeof window.showToast === 'function') window.showToast(window.STORY.takeoAdviceCaptureToast);
    }
  }

  // とくぎ (全キャラ共通レベルで解放。2026/07/27 修正: MPコスト表示とMP不足時のグレーアウトを追加)
  const skillReady = (activeFighter.level || 1) >= (typeof window.SKILL_UNLOCK_LEVEL === 'number' ? window.SKILL_UNLOCK_LEVEL : 10);
  if (btnSkill) {
    const skillTextEl = document.getElementById('skill-text');
    const skillElementBadge = document.getElementById('skill-element-badge');
    if (skillReady) {
      const skill = (typeof window.getFighterSkillInfo === 'function')
        ? window.getFighterSkillInfo(activeFighter)
        : (window.ELEMENT_SKILLS && activeFighter.element
          ? window.ELEMENT_SKILLS[activeFighter.element]
          : null);
      const mpCost = (skill && skill.mpCost) || 0;
      // 2026/12/14 修正(リリース前点検): 必殺技のMPだけで無効化すると、MPの軽い
      // 第2のとくぎ(パネル内で選ぶ)にも到達できなかった。PvP側と同じく
      // 「どれか1つでも使える技があれば押せる」判定にする(まねるは選択可)。
      const secondSkill = (typeof window.getFighterSecondSkillInfo === 'function')
        ? window.getFighterSecondSkillInfo(activeFighter) : null;
      const fighterMp = activeFighter.mp || 0;
      const skillAffordable = (sk: any) => !!sk && (!!sk.mimic || fighterMp >= (sk.mpCost || 0));
      const notEnoughMp = !skillAffordable(skill) && !skillAffordable(secondSkill);
      // 2026/10/07 修正: 技名と属性アイコンをわかりやすく表示
      const elemEmoji = activeFighter.element === 'fire' ? '🔥' : activeFighter.element === 'water' ? '💧' : activeFighter.element === 'nature' ? '🌿' : activeFighter.element === 'light' ? '✨' : activeFighter.element === 'dark' ? '💀' : '⚡';
      // 2026/10/13 変更: ボタンの文字は他のコマンドと同じ「名前だけ」に揃え、「とくぎ！」にする
      // (以前は属性の絵文字+とくぎ名で、ボタンの長さ・見た目が他とそろっていなかった)。
      // とくぎ名・消費MPは title と、使ったときの戦闘ログ/とくぎパネルで分かる。
      btnSkill.className = `btn cmd skill-btn element-${activeFighter.element || 'normal'}`;
      btnSkill.dataset.element = activeFighter.element || 'normal';
      if (skillElementBadge) skillElementBadge.textContent = elemEmoji;
      if (skillTextEl) {
        skillTextEl.textContent = notEnoughMp ? 'とくぎ・MP不足' : 'とくぎ！';
      }
      btnSkill.title = notEnoughMp
        ? `MPが たりないよ（のこりMP: ${Math.floor(fighterMp)}）`
        : (skill && secondSkill)
          ? `${skill.name} / ${secondSkill.name} から えらべるよ`
          : skill ? `${skill.name} （消費MP: ${mpCost}）` : '';
      if (notEnoughMp) btnSkill.classList.add('mp-short');
      btnSkill.disabled = !cmdEnabled || notEnoughMp;
    } else {
      // Lv未到達で まだとくぎが使えない (2026/08/01 修正: 消すのではなくグレーアウトのみにする)
      btnSkill.className = `btn cmd skill-btn mp-short element-${activeFighter.element || 'normal'}`;
      btnSkill.dataset.element = activeFighter.element || 'normal';
      if (skillElementBadge) skillElementBadge.textContent = '🔒';
      const unlockLv0 = (typeof window.SKILL_UNLOCK_LEVEL === 'number' ? window.SKILL_UNLOCK_LEVEL : 10);
      if (skillTextEl) skillTextEl.textContent = `とくぎ・Lv${unlockLv0}から`;
      const unlockLv = (typeof window.SKILL_UNLOCK_LEVEL === 'number' ? window.SKILL_UNLOCK_LEVEL : 10);
      btnSkill.title = `Lv.${unlockLv}で 使えるようになるよ`;
      btnSkill.disabled = true;
    }
  }

  // 2026/12/04 変更: 第2のとくぎ(属性とくぎ)はコマンド列のボタンではなく、とくぎパネルの
  // 選択リストから選ぶ形に統一したため、ここで制御するボタンは無い(renderSkillPanel 側で扱う)。

  // 2026/12/04 追加(段階1・案2): 栄養の総攻撃の誘導実習。基本実習が終わったあとの
  // コマンド表示で、条件がそろっていれば特殊必殺技への誘導を始める。
  // 2026/12/20 追加(全体バグ点検): とくぎボタンの理由も aria に出す
  if (btnSkill) {
    const skillLabel = document.getElementById('skill-text')?.textContent || 'とくぎ';
    if (btnSkill.title) btnSkill.setAttribute('aria-label', `${skillLabel}（${btnSkill.title}）`);
    else btnSkill.removeAttribute('aria-label');
  }

  maybeStartNutritionAllOutPractice();
}

/**
 * 2026/09/10 追加: これまで計算だけされていて画面に一切出ていなかった状態異常/バフの
 * 「残りターン数」を、味方カード・敵HPバー・複数戦ターゲット行で共通して出すためのバッジHTML生成。
 * Fighter(味方)・BattleEnemy(敵)のどちらも同名フィールドで持っているため同じ関数で扱える。
 * @param compact trueだと敵ターゲット行など横幅が狭い場所向けに、ラベルのみ(ターン数は title属性のみ)にする
 */
// 2026/12/08 追加(実機指摘): スマホ横持ちの味方カードは幅が狭く、バッジが1つずつ
// 縦に積まれて下部バーが高くなっていた。狭い画面では2文字の短いラベルにして2列に並べる
const STATUS_BADGE_SHORT_LABELS: Record<string, string> = {
  // 2026/12/11 変更: 向きは▲/▼で示すため、短ラベル側の↑/↓は省いて幅を確保する
  'こうげきりょく↑': '攻', 'こうげきりょく↓': '攻', 'ぼうぎょりょく↑': '防', 'ぼうぎょりょく↓': '防',
  'SPD↑': '速', 'SPD↓': '速',
  '会心↑': '会', 'ぼうぎょ中': '防御', 'うごけない': '停止', '挑発中': '挑発',
  'こんらん': '混乱', 'おこり': '怒り', 'にらまれ': '睨み', 'きぜつ': '気絶', 'ココナッツ化': '離脱',
};
function getStatusBadgesHtml(entity: Fighter | BattleEnemy | null | undefined, compact?: boolean, shortLabels?: boolean): string {
  if (!entity) return '';
  const e: any = entity;
  // 2026/12/11 変更(バフ・デバフの見分け): 色だけでは見分けにくいため、
  // バフ=青＋丸いバッジ＋▲、デバフ=赤＋角のあるバッジ＋▼ と、色・形・向きの
  // 3つで区別できる形にする。数値・判定は変えず表示のみの変更。
  // 状態異常(どく・こんらん等)も不利な状態としてデバフ側(赤・角)にそろえる。
  const badges: { label: string; description: string; turns: number | null; kind: 'buff' | 'debuff' | 'neutral'; dir?: 'up' | 'down'; icon: string }[] = [];

  // 2026/09/10 追加: 「ぼうぎょ」コマンドを選んだ後、このラウンドの残り時間ずっとどのキャラが
  // ぼうぎょ中なのか画面から分からなかった問題も同じ根っこのバグなのであわせて表示する
  // (defendingはターン数を持たないラウンド限定のフラグなのでturns:nullで「バッジは出すが丸数字は出さない」扱いにする)
  if (e.defending) {
    badges.push({ label: 'ぼうぎょ中', description: 'このターンの受けるダメージを軽減', turns: null, kind: 'buff', icon: '🛡️' });
  }
  // 2026/12/13 追加(終盤ボスのデバフ無効): 判定と同じ定義
  // (config.ts の isDebuffImmuneBoss)で、効かないことが戦う前に分かるバッジを出す。
  if (typeof window !== 'undefined' && typeof window['isDebuffImmuneBoss'] === 'function'
      && window['isDebuffImmuneBoss'](e, typeof currentStageNo === 'number' ? currentStageNo : null)) {
    badges.push({ label: 'デバフ無効', description: '能力ダウンと阻害が効かない（おこり・強化打ち消しは効く）', turns: null, kind: 'buff', icon: '🛡️' });
  }
  // 2026/12/02 追加(F): 足止め/ねむけ(bound)は次の行動ができないのにバッジにすら出ていなかったので出す。
  // 2026/12/12 修正(戦闘点検): 残り2回以上の足止めは「あと○」を出す (PvPバッジとそろえる)。
  if (e.bound) {
    badges.push({ label: 'うごけない', description: '次の行動ができない', turns: ((e.boundTurns || 0) > 1 ? e.boundTurns : null), kind: 'debuff', icon: '💤' });
  }
  if ((e.dotTurns || 0) > 0) {
    const dotLabel = e.dotLabel || 'どく';
    badges.push({ label: dotLabel, description: '毎ターン継続ダメージ', turns: e.dotTurns, kind: 'debuff', icon: dotLabel === 'やけど' ? '🔥' : '☠️' });
  }
  if ((e.atkDebuffTurns || 0) > 0) {
    badges.push({ label: 'こうげきりょく↓', description: 'こうげきりょくダウン', turns: e.atkDebuffTurns, kind: 'debuff', dir: 'down', icon: '🔻' });
  }
  if ((e.atkBuffTurns || 0) > 0) {
    // loop22: 菌王の腐敗で奪った攻撃力アップ(999ターン)等の永続級は、
    // 防御側(99ターン)と同じく残りターンを出さない(「あと999」になっていた)。
    badges.push({ label: 'こうげきりょく↑', description: 'こうげきりょくアップ', turns: e.atkBuffTurns > 90 ? null : e.atkBuffTurns, kind: 'buff', dir: 'up', icon: '🔺' });
  }
  if ((e.defBuffTurns || 0) > 0) {
    // defBuffMult は「受けるダメージへの倍率」なので、1未満=守りが固くなるバフ、1超=弱くなるデバフ
    const isDown = (e.defBuffMult ?? 1) > 1;
    // 2026/12/16 修正(モーション点検loop15): 防御ダウンは防御アップと
    // 同じ盾にせず下向きアイコンにする(頭上アイコンとそろえる)。
    badges.push({ label: isDown ? 'ぼうぎょりょく↓' : 'ぼうぎょりょく↑', description: isDown ? '受けるダメージが増加' : '受けるダメージが減少', turns: e.defBuffTurns > 90 ? null : e.defBuffTurns, kind: isDown ? 'debuff' : 'buff', dir: isDown ? 'down' : 'up', icon: isDown ? '🔻' : '🛡️' });
  }
  if ((e.spdBuffTurns || 0) > 0) {
    const isDown = (e.spdBuffMult ?? 1) < 1;
    badges.push({ label: isDown ? 'SPD↓' : 'SPD↑', description: isDown ? '行動する速さがダウン' : '行動する速さがアップ', turns: e.spdBuffTurns > 90 ? null : e.spdBuffTurns, kind: isDown ? 'debuff' : 'buff', dir: isDown ? 'down' : 'up', icon: isDown ? '💨' : '⚡' });
  }
  if ((e.critBuffTurns || 0) > 0) {
    badges.push({ label: '会心↑', description: '会心が出やすくなる', turns: e.critBuffTurns > 90 ? null : e.critBuffTurns, kind: 'buff', dir: 'up', icon: '✨' });
  }
  // 2026/09/13 追加: 挑発(ヘイト獲得)中の盾役を表示
  if ((e.tauntTurns || 0) > 0) {
    badges.push({ label: '挑発中', description: 'てきから狙われやすい', turns: e.tauntTurns > 90 ? null : e.tauntTurns, kind: 'neutral', icon: '😡' });
  }
  // 2026/12/11 追加(キャラ強さ調整): 反撃の構え・かばう・ため攻撃のバッジ。
  if ((e.counterStanceTurns || 0) > 0) {
    badges.push({ label: '反撃の構え', description: 'こうげきを受けると 反撃する', turns: e.counterStanceTurns > 90 ? null : e.counterStanceTurns, kind: 'buff', icon: '↩️' });
  }
  // 2026/12/13 追加: ロックゴーレム第2形態の反撃もバッジで知らせる
  if (e.type && e.type.name === 'ロックゴーレム' && e.isPhase2 && (e.counterStanceTurns || 0) <= 0) {
    badges.push({ label: '反撃', description: 'こうげきを受けると 反撃する', turns: null, kind: 'buff', icon: '↩️' });
  }
  if ((e.coverTurns || 0) > 0) {
    badges.push({ label: 'かばう', description: 'みかた全員への こうげきを 代わりに受ける（全体こうげきも全部集まる）', turns: e.coverTurns > 90 ? null : e.coverTurns, kind: 'buff', icon: '🛡️' });
  }
  if (e.chargingSkill) {
    badges.push({ label: 'ため中', description: '次のターンに 大技を はなつ', turns: null, kind: 'buff', icon: '💥' });
  }
  // loop30: ボス必殺のため中・腐敗中・龍の覚醒は恒常/予告状態なのにバッジが無かった
  // (味方の「ため中」だけ出ていた)。残りターンは持たないため丸数字なし。
  if (e.ultimateCharged) {
    badges.push({ label: '大技のため中', description: '次のターンに 大技を はなつ', turns: null, kind: 'debuff', icon: '⚠️' });
  }
  if (e.coconutTaken) {
    badges.push({ label: 'ココナッツ化', description: 'あやつりココナッツを倒すと戻る', turns: null, kind: 'debuff', icon: '🥥' });
  } else if (e.rotting) {
    badges.push({ label: '腐敗中', description: '腐敗して うごけない', turns: null, kind: 'debuff', icon: '🍂' });
  }
  if (e.dragonAwakened) {
    badges.push({ label: '逆鱗', description: 'こうげきりょくが 上がっている', turns: null, kind: 'buff', icon: '🐉' });
  }
  // 2026/12/03 追加(da): こんらん・おこり・にらみのバッジ。にらみは敵専用でターン数は持たない。
  if ((e.confuseTurns || 0) > 0) {
    badges.push({ label: 'こんらん', description: '自分のターンに 味方や自分を 攻撃してしまうことがある', turns: e.confuseTurns, kind: 'debuff', icon: '🌀' });
  }
  if ((e.angerTurns || 0) > 0) {
    badges.push({ label: 'おこり', description: '指示できないけど こうげきりょくが上がる', turns: e.angerTurns, kind: 'debuff', icon: '💢' });
  }
  if ((e.glareTurns || 0) > 0) {
    badges.push({ label: 'にらまれ', description: 'にらまれて 次の行動ができない', turns: null, kind: 'debuff', icon: '👁️' });
  }
  // 2026/12/04 修正(全面点検): 気絶(stunTurns)は実体があるのにバッジにも頭上アイコンにも
  // 出ておらず、敵が行動できない理由がログでしか分からなかった。
  if ((e.stunTurns || 0) > 0) {
    badges.push({ label: 'きぜつ', description: 'きぜつして 次の行動ができない', turns: e.stunTurns, kind: 'debuff', icon: '💫' });
  }

  if (!badges.length) return '';
  return `<div class="status-badges${compact ? ' compact' : ''}">` +
    badges.map(b =>
      `<span class="status-badge status-badge-${b.kind}" data-kind="${b.kind}" tabindex="0" style="--badge-color:var(${b.kind === 'buff' ? '--blue' : b.kind === 'neutral' ? '--white' : '--red'});" title="${escapeHtml(b.description)}${b.turns != null ? `・のこり${b.turns}ターン` : ''}" aria-label="${escapeHtml(b.description)}${b.turns != null ? `・のこり${b.turns}ターン` : ''}" data-status-detail="${escapeHtml(b.description)}${b.turns != null ? `・のこり${b.turns}ターン` : ''}">` +
        // 2026/12/09 修正(実機動画の指摘対応): 残りターン数の数字だけだと「攻撃力↑1」が
        // 効果量(+1)に見えて迷うため、「あと1」と残りターン数だと分かる書き方にする
        // 2026/12/11 追加: 能力の上がり/下がりは ▲/▼ の形でも分かるようにする(色に頼らない区別)
        `<span class="status-badge-icon" aria-hidden="true">${b.icon}</span>${b.dir ? `<span class="status-badge-dir" aria-hidden="true">${b.dir === 'up' ? '▲' : '▼'}</span>` : ''}${escapeHtml(shortLabels ? (STATUS_BADGE_SHORT_LABELS[b.label] || b.label) : b.label)}${(!compact && b.turns != null) ? `<span class="status-badge-turns">あと${b.turns}</span>` : ''}` +
      `</span>`
    ).join('') +
    `</div>`;
}

/**
 * 2026/12/02 追加(F): 状態異常の頭上アイコンを全員ぶん更新する。
 * バッジのHTMLを描き直す updateHpBar()/updateAllyHpList() の末尾から呼ぶので、
 * 状態が付いた・減った・切れた・たおれた、のどの場合もアイコンが追従する。
 * 実際のスプライト操作は js/battle-scene.ts の updateStatusOverheadIcon にある。
 */
function refreshAllStatusOverheadIcons(): void {
  if (typeof window.updateStatusOverheadIcon !== 'function') return;
  if (typeof window.getAllFighters === 'function') {
    window.getAllFighters().forEach((f: Fighter) => {
      window.updateStatusOverheadIcon(f);
      if (typeof window.syncSakuramochiBuffAura === 'function') window.syncSakuramochiBuffAura(f);
    });
    // 味方が倒れたら桜餅は悲の表情になる
    if (typeof (window as any).syncSakuramochiAllyDownExpression === 'function') {
      (window as any).syncSakuramochiAllyDownExpression();
    }
  }
  if (battleState && battleState.enemies) {
    battleState.enemies.forEach((e: BattleEnemy) => { window.updateStatusOverheadIcon(e); });
  }
}

// HPバー遷移用: カード/チップ要素を保持して幅だけ更新するための共通部品。
// 毎回 innerHTML で作り直すと CSS transition が効かず、微量HPも整数丸めで消えていた。
const battleBarEntityKeys = new WeakMap<object, number>();
let battleBarEntityKeySeq = 0;
function battleBarEntityKey(entity: any): number {
  if (!entity || (typeof entity !== 'object' && typeof entity !== 'function')) return 0;
  let key = battleBarEntityKeys.get(entity);
  if (!key) { key = ++battleBarEntityKeySeq; battleBarEntityKeys.set(entity, key); }
  return key;
}
function battleBarWidthText(value: number, max: number): string {
  if (!(max > 0) || !(value > 0)) return '0%';
  const pct = Math.min(100, (value / max) * 100);
  return (Math.round(pct * 100) / 100) + '%';
}
function replaceStatusBadgesHtml(container: HTMLElement, html: string): void {
  const existing = Array.from(container.children).find((c: Element) => c.classList && c.classList.contains('status-badges')) as HTMLElement | undefined;
  if (html) {
    if (existing) { if (existing.outerHTML !== html) existing.outerHTML = html; }
    else container.insertAdjacentHTML('beforeend', html);
  } else if (existing) existing.remove();
}

function updateHpBar(): void {
  const e = (typeof window.currentEnemy === 'function') ? window.currentEnemy() : null;
  if (!e) return;
  // 2026/12/10 修正(協力16体の画面崩れ): 協力では上の大きなHPバーをボスのゲージとして
  // 常に表示する。従来はコマンド選択中かつ敵1体のときだけ表示だったため、行動再生中や
  // しもべ召喚後にボスのHPが画面から消えていた。表示対象はボス敵に固定する
  // (狙っている相手は下のターゲットチップの強調で分かる。HPの数字は従来どおり出さない)。
  const coopActive = !!(window as any).coopBattleActive;
  const coopBoss = (coopActive && battleState && Array.isArray(battleState.enemies))
    ? battleState.enemies.find((en: any) => en && (en.isCoopBoss || en.isBoss))
    : null;
  const gaugeEnemy: any = coopBoss || e;
  // 2026/08/11 修正: 「敵のHPは数字で見せず、緑のバーだけ見えるようにしてほしい」という
  // 要望を受けて、数字テキスト(#enemy-hp-text)の更新をやめた。要素自体はCSS側で非表示にしている
  // (もし将来また数字を出したくなった場合に備え、要素・DOM構造は残したまま中身だけ空にする)。
  const hpTextEl = document.getElementById('enemy-hp-text');
  if (hpTextEl) hpTextEl.textContent = '';
  const pct = Math.max(0, gaugeEnemy.hp / gaugeEnemy.maxHp);
  const bar = document.getElementById('enemy-hpbar');
  if (bar) {
    bar.style.width = (pct * 100) + '%';
    bar.className   = 'hpbar-inner' + (gaugeEnemy.hp > 0 ? ' alive' : '') + (pct < 0.25 ? ' critical' : pct < 0.5 ? ' low' : '');
  }
  const enemyNameEl = document.getElementById('enemy-name');
  // 2026/12/02(G): ボス戦のときだけ名前を出す(ボスゲージには名前が付くのが普通)。
  // ボスでない敵は今まで通り名前を出さず、ログ/ダメージ文だけで伝える。
  // 名前の表示は boss-gauge のCSSとここだけにまとめてある(外すときはここだけ変える)。
  // loop12: 衛兵隊長・中ボスは開始時に名前を付けても updateHpBar が
  // isBoss だけで空へ上書きしていた。表示専用判定をそろえる(アリーナ除外)。
  const gaugeDisplayAsBoss = !gaugeEnemy.isArenaBattle && (!!gaugeEnemy.isBoss || !!gaugeEnemy.isOldBossMidboss
    || (!!gaugeEnemy.isGuardBoss && typeof isBossSpeciesForCapture === 'function' && isBossSpeciesForCapture(gaugeEnemy)));
  const phase2Suffix = (gaugeEnemy.isPhase2 && typeof (window as any).bossPhase2DisplaySuffix === 'function')
    ? String((window as any).bossPhase2DisplaySuffix(gaugeEnemy) || '') : '';
  if (enemyNameEl) enemyNameEl.textContent = (gaugeDisplayAsBoss && gaugeEnemy.type && gaugeEnemy.type.name)
    ? gaugeEnemy.type.name + phase2Suffix : '';
  // 2026/09/13 追加: 「ボスのカードの見た目だけ豪華にしたい」との要望で、ボス戦時は
  // HPバーのカード自体に金縁+光彩フレームを付ける
  const enemyHpFloatElForBoss = document.getElementById('enemy-hp-float');
  if (enemyHpFloatElForBoss) {
    enemyHpFloatElForBoss.classList.toggle('tier-boss-frame', gaugeDisplayAsBoss);
    // 2026/12/02(G): ボス戦のときだけゲージを大きくする(boss-gauge)。見た目だけの変更。
    enemyHpFloatElForBoss.classList.toggle('boss-gauge', gaugeDisplayAsBoss);
  }
  const enemyStatusEl = document.getElementById('enemy-status-badges');
  if (enemyStatusEl) enemyStatusEl.innerHTML = getStatusBadgesHtml(gaugeEnemy);

  // 弱点栄養は戦闘UIには表示しない(内部の弱点判定・総攻撃効果は維持)。
  const weaknessBadgeEl = document.getElementById('enemy-weakness-badge');
  if (weaknessBadgeEl) {
    weaknessBadgeEl.innerHTML = '';
    weaknessBadgeEl.style.display = 'none';
    weaknessBadgeEl.removeAttribute('title');
  }

  // 2026/08/11 追加: ボスの第2形態(フォームチェンジ)の発動チェック。
  // battleStateにいる全ての敵について、HPが設定しきい値を下回った瞬間に一度だけ発動する。
  if (battleState && battleState.enemies) {
    battleState.enemies.forEach((en: BattleEnemy) => {
      if (en.alive !== false && typeof window.maybeTriggerBossPhase2 === 'function') {
        window.maybeTriggerBossPhase2(en);
      }
    });
  }
  // 敵が2体以上のときは、下の「こうどうじゅん」横のミニHP行(enemy-target-row)と
  // 情報が重複してしまうため、上の大きなHPバーは敵が1体のときだけ表示する
  // (2026/07/30 追加: HPバーが2つ表示されて見づらいとの指摘を受けて修正)
  const enemyHpFloatEl = document.getElementById('enemy-hp-float');
  if (enemyHpFloatEl) {
    const commandSelectVisible = enemyHpFloatEl.dataset.commandSelect === 'true';
    // 2026/12/03 修正(cn): 総攻撃の最中も、単体敵の大きなHPバーは表示したままにする。
    // setActionButtons(false) で commandSelect が false になるため、従来は updateHpBar が
    // 呼ばれるたびに display:none になり、約7秒間 HP の削れ方が見えなかった。
    // (setActionButtons 側のコメント「行動中も単体敵のHPバーは表示したまま」とも一致させる)
    // 敵が2体以上のときは上の大きなHPバーを出さない、という条件は変えない。
    const allOutInProgress = !!(window as any).isAllOutAttackInProgress;
    // 2026/12/10 修正(協力16体): 協力では行動再生中・しもべ召喚後もボスゲージを出し続ける
    // 2026/12/25 修正(周W): 決着済み(協力の結果パネル・全滅・リタイア等)では
    // ボスゲージ・名前・状態バッジを出し直さない。協力は常時表示のため、
    // updateHpBar のたびに結果画面の裏へ戻ってきていた。
    const gaugeModel = (typeof (window as any).enemyMeshFor === 'function')
      ? (window as any).enemyMeshFor(gaugeEnemy) : null;
    // 撃破でモデルが一覧から外れた協力ボス等でも判定できるよう、
    // 味方側の決着済みの印も「決着した」として扱う(settle は決着時にだけ呼ぶ)。
    const gaugeSettled = !!(gaugeModel && gaugeModel.userData && gaugeModel.userData.battleEndSettled)
      || (Array.isArray(window.allyModels)
        && window.allyModels.some((m: any) => m && m.userData && m.userData.battleEndSettled));
    enemyHpFloatEl.style.display = gaugeSettled
      ? 'none'
      : coopActive
        ? 'block'
        : (battleState && battleState.enemies.length <= 1 && (commandSelectVisible || allOutInProgress)) ? 'block' : 'none';
  }
  updateEnemyTargetRow();

  // 敵モデルのターゲット表示が残っている場合、HPが尽きたら解除する
  if (Array.isArray(window.enemyBattleModels)) {
    window.enemyBattleModels.forEach((m: any, i: number) => {
      if (!m) return;
      if (battleState && battleState.enemies[i]) return;
      // その敵がいなくなったらリセット
      if (m.userData) {
        // loop54: 大きさは対象拡大の寄せが戻す(直接戻すと跳ぶ)
        m.userData.isTargeted = false;
      }
    });
  }
  // 2026/12/02 追加(F): 状態が変わったとき頭上のアイコンも更新する
  refreshAllStatusOverheadIcons();
}

/** 敵が複数いるときに、狙う相手を選べる小さなターゲット行を表示する (2026/07/25 追加) */
function updateEnemyTargetRow(): void {
  const row = document.getElementById('enemy-target-row');
  if (!row || !battleState) return;
  const state = battleState;
  // loop54: 3D側の対象拡大はチップを押したときだけ付いていて、キャンバスを
  // 押してロックしたときは付かなかった(同じロックなのに見え方が違う)。
  // ロック状態から毎回同期する(未ロックの初期対象は従来どおり拡大しない)
  // 2026/12/25 修正(周W): 決着済みモデルへ対象マーカー(拡大)を付け直さない。
  // ロック状態は決着後も残るため、settle で外しても updateHpBar のたびに
  // 対象拡大が結果画面の裏へ戻ってきていた。全員決着済みなら行自体も隠す
  // (名前・HP・ロック中・状態バッジの常駐表示を残さない)。
  const enemyModelsNow: any[] = Array.isArray(window.enemyBattleModels) ? window.enemyBattleModels : [];
  const allEnemiesSettled = (enemyModelsNow.length > 0
    && enemyModelsNow.every((m: any) => m && m.userData && m.userData.battleEndSettled))
    || (Array.isArray(window.allyModels)
      && window.allyModels.some((m: any) => m && m.userData && m.userData.battleEndSettled));
  if (Array.isArray(window.enemyBattleModels)) {
    window.enemyBattleModels.forEach((m: any, i: number) => {
      if (m && m.userData) {
        m.userData.isTargeted = !m.userData.battleEndSettled
          && state.enemies.length > 1
          && !!(state as any).isLockedOn && i === state.targetIdx;
      }
    });
  }
  if (allEnemiesSettled) {
    row.style.display = 'none';
    return;
  }
  if (state.enemies.length <= 1) {
    row.style.display = 'none';
    row.innerHTML = '';
    (row as any)._chipSignature = '';
    return;
  }
  row.style.display = 'flex';
  // 既存チップを保持して幅だけ更新する(作り直すとHPバーの遷移が効かない)。
  // 敵の顔ぶれが変わったときだけ作り直す。
  const chipSignature = state.enemies.map((e: BattleEnemy) => battleBarEntityKey(e)).join(',')
    + '|' + ((window as any).coopBattleActive ? 'coop' : 'normal');
  const existingChips = Array.from(row.querySelectorAll('.enemy-target-chip')) as HTMLElement[];
  if ((row as any)._chipSignature === chipSignature && existingChips.length === state.enemies.length) {
    state.enemies.forEach((e: BattleEnemy, i: number) => {
      const chip = existingChips[i] as HTMLElement; // 長さ一致を確認済み
      const pct = Math.max(0, e.hp / e.maxHp) * 100;
      const locked = !!(state as any).isLockedOn && i === state.targetIdx;
      const coopChipCls = (window as any).coopBattleActive ? ' coop-enemy-chip' : '';
      const bossChipCls = (e as any).isCoopBoss ? ' coop-boss-chip' : (e as any).isCoopMinion ? ' coop-minion-chip' : '';
      chip.className = `enemy-target-chip${coopChipCls}${bossChipCls}${i === state.targetIdx ? ' active' : ''}`;
      chip.dataset.idx = String(i);
      chip.dataset.hpPct = String(Math.round(pct));
      chip.title = `${e.type.name}：HP ${Math.max(0, Math.ceil(e.hp))}/${Math.ceil(e.maxHp)}${locked ? '・ロック中' : ''}`;
      chip.setAttribute('aria-label', `${e.type.name} HP ${Math.max(0, Math.ceil(e.hp))}/${Math.ceil(e.maxHp)}${locked ? ' ロック中' : ''}`);
      const lockEl = chip.querySelector('.enemy-target-lock');
      if (locked && !lockEl) chip.insertAdjacentHTML('afterbegin', '<span class="enemy-target-lock" aria-hidden="true">ロック中</span>');
      if (!locked && lockEl) lockEl.remove();
      const nameEl = chip.querySelector('.enemy-target-name');
      if (nameEl) nameEl.textContent = e.type.name;
      const barEl = chip.querySelector('.hpbar-inner') as HTMLElement | null;
      if (barEl) {
        barEl.className = 'hpbar-inner' + (e.hp > 0 ? ' alive' : '') + (pct < 25 ? ' critical' : pct < 50 ? ' low' : '');
        barEl.style.width = battleBarWidthText(e.hp, e.maxHp);
      }
      replaceStatusBadgesHtml(chip, getStatusBadgesHtml(e, true));
    });
    return;
  }
  (row as any)._chipSignature = chipSignature;
  row.innerHTML = state.enemies.map((e: BattleEnemy, i: number) => {
    const pct = Math.max(0, e.hp / e.maxHp) * 100;
    const statusBadges = getStatusBadgesHtml(e, true);
    // 2026/12/03 修正(cn): 「ロック中」は選ばれているだけでは出さない。
    // 従来は i === targetIdx だけで決めていたため、ロックしていないのに「ロック中」と出ていた。
    // 選択中の強調(active クラス)は今まで通り targetIdx で付ける。
    const locked = !!(state as any).isLockedOn && i === state.targetIdx;
    const coopChipCls = (window as any).coopBattleActive ? ' coop-enemy-chip' : '';
    const bossChipCls = (e as any).isCoopBoss ? ' coop-boss-chip' : (e as any).isCoopMinion ? ' coop-minion-chip' : '';
    return `
      <div class="enemy-target-chip${coopChipCls}${bossChipCls}${i === state.targetIdx ? ' active' : ''}" data-idx="${i}" data-hp-pct="${Math.round(pct)}" title="${escapeHtml(e.type.name)}：HP ${Math.max(0, Math.ceil(e.hp))}/${Math.ceil(e.maxHp)}${locked ? '・ロック中' : ''}" aria-label="${escapeHtml(e.type.name)} HP ${Math.max(0, Math.ceil(e.hp))}/${Math.ceil(e.maxHp)}${locked ? ' ロック中' : ''}">
        ${locked ? '<span class="enemy-target-lock" aria-hidden="true">ロック中</span>' : ''}
        <div class="enemy-target-name">${e.type.name}</div>
        <div class="hpbar-outer mini"><div class="hpbar-inner${e.hp > 0 ? ' alive' : ''}${pct < 25 ? ' critical' : pct < 50 ? ' low' : ''}" style="width:${battleBarWidthText(e.hp, e.maxHp)}"></div></div>
        ${statusBadges}
      </div>`;
  }).join('');
  row.querySelectorAll('.enemy-target-chip').forEach((chip: Element) => {
    chip.addEventListener('click', () => {
      // 2026/12/03 追加(cn): 総攻撃の進行中はターゲット変更を無効化する。
      // 従来は総攻撃の約7秒間もタップが効き、表示だけ別の敵へ移ってダメージ先と食い違っていた。
      if ((window as any).isAllOutAttackInProgress) return;
      // 2026/12/04 追加: ラウンド実行中(全員のコマンド選択が終わり、行動が進んでいる間)も
      // ターゲット変更を無効化する。(2026/12/07 仕様変更で攻撃対象は選択時に固定されるが、
      // 実行中の切り替えは表示と次のラウンドの初期ロックを紛らわしくするため無効のまま)
      if ((window as any).isBattleResolving) return;
      // 2026/12/26修正(周CX): 前の戦闘のチップが残っていても古い状態を触らない
      if (typeof battleState !== 'undefined' && battleState !== state) return;
      const idx = parseInt((chip as HTMLElement).dataset.idx || '0', 10);
      if (state.enemies[idx] && state.enemies[idx].hp > 0) {
        state.targetIdx = idx;
        state.isLockedOn = true; // 2026/08/06 追加: 明示的にロックオンした状態にする(総攻撃でも固定される)
        updateHpBar();
        // 強調用のターゲットリング（もしモデルがあれば）
        if (Array.isArray(window.enemyBattleModels)) {
          window.enemyBattleModels.forEach((m: any, mi: number) => {
            if (!m) return;
            // loop54: 小さなスケール強調(1.06倍)は常駐表示の寄せで入れる。
            // ここで直接書くと呼吸の伸縮まで消えて1フレームで跳んでいた
            m.userData.isTargeted = mi === idx;
          });
        }
      }
    });
  });
}

function updateAllyHpList(): void {
  const el = document.getElementById('ally-hp-list');
  if (!el) return;
  const fighters = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
  // 2026/12/10 追加(協力16体の画面崩れ修正): 協力で味方が5体以上のときは
  // プレイヤー(ボット含む)ごとに束ね、自分の4体を大きく、他は小さくまとめる。
  // 16枚を1行に並べると1枚60px前後まで潰れて名前・HP・MPが切れていたため。
  const coopGrouped = fighters.length > 4 && fighters.some((f: any) => f && f.isCoopFighter);
  const ownSet = new Set<any>(
    (coopGrouped && typeof (window as any).coopLocalFighters === 'function')
      ? (window as any).coopLocalFighters(fighters)
      : [],
  );
  const cardHtml = (f: Fighter, fighterIndex: number, compact: boolean): string => {
    // 2026/12/03 修正(cn): HP/MP の最大値が欠けていたり NaN だったりすると、
    // バーの width が NaN% になってフィルが消えていた。数値を正規化する(表示する数字は変えない)。
    const hpVal = (typeof f.hp === 'number' && Number.isFinite(f.hp)) ? f.hp : 0;
    const maxHpVal = (typeof f.maxHp === 'number' && Number.isFinite(f.maxHp) && f.maxHp > 0) ? f.maxHp : 0;
    const pct = maxHpVal > 0 ? Math.min(1, Math.max(0, hpVal / maxHpVal)) : 0;
    const hpPct = Math.round(pct * 100);
    const hpNum = Math.max(0, Math.ceil(hpVal));
    // 2026/07/27 修正: 元々「AP」というプレースホルダー表示だったが、
    // とくぎ用のMP制を追加したのでそのまま流用する形にした
    const legacyF: any = f;
    const apValRaw = (typeof f.mp === 'number') ? f.mp : ((typeof legacyF.ap === 'number') ? legacyF.ap : ((typeof legacyF.sp === 'number') ? legacyF.sp : 0));
    const apVal = (typeof apValRaw === 'number' && Number.isFinite(apValRaw)) ? apValRaw : 0;
    // Detect MP max from data if available (maxMp/apMax/maxAp), otherwise fallback to 10
    const apMaxRaw = (typeof f.maxMp === 'number') ? f.maxMp : ((typeof legacyF.apMax === 'number') ? legacyF.apMax : ((typeof legacyF.maxAp === 'number') ? legacyF.maxAp : 10));
    const apMax = (typeof apMaxRaw === 'number' && Number.isFinite(apMaxRaw) && apMaxRaw > 0) ? apMaxRaw : 10;
    const faintedCls = hpVal <= 0 ? ' fainted' : '';
    // 2026/12/09 追加(戦闘リタイア): 協力で離脱した味方はカードに「離脱」と出す
    const coopRetired = !!(f as any).coopRetired;
    const retiredCls = coopRetired ? ' coop-retired' : '';
    const retiredHtml = coopRetired ? '<div class="ally-card-retired">離脱</div>' : '';
    // 2026/12/10 追加(ボット参戦): ボットの味方はカードに「ボット」印を出す
    const coopBot = !!(f as any).coopBot;
    const botCls = coopBot ? ' coop-bot' : '';
    const botHtml = coopBot ? '<div class="ally-card-bot">ボット</div>' : '';
    const activeCls = (activeFighter && activeFighter === f) ? ' active' : '';
    const levelHtml = f.level ? `<div class="ally-card-level">Lv.${f.level}</div>` : '';
    const freshDot = (typeof window.getFreshnessDotHtml === 'function') ? window.getFreshnessDotHtml(f) : '';
    const iconUrl = (typeof window.getFighterIconUrl === 'function') ? window.getFighterIconUrl(f) : '';
    // 2026/12/04 修正(バグ): 状態バッジは本文列(.ally-card-body)の中ではなく、カード全幅の
    // 下段行として出す。本文列は横向き時で約46pxしかなく、バッジ(約93px)が収まらず
    // overflow:hidden で右と下が切れていた。置き場所はテンプレート側(カード直下)で指定。
    // 2026/12/11 変更(バフ・デバフの見分け): 味方カードはPCでも幅が狭く、フルラベルだと
    // 「あと○」の数字がカード端で切れていた。味方カードは常に短いラベル(攻↑・防↓・速↑等)にし、
    // 能力名は title/aria-label の説明で確認できる形にする(▲/▼で向きも分かる)。
    const shortBadgeLabels = true;
    const statusBadges = getStatusBadgesHtml(f, false, shortBadgeLabels);
    // 2026/09/13 追加: 「ボスのカードの見た目だけ豪華にしたい(味方の時も)」との要望で、
    // 仲間になったボス(typeRef.bodySlamを持つ種族)のカードにも金縁+光彩フレームを付ける
    const bossAllyCls = (f.typeRef && ((f.typeRef as any).bodySlam || (f.typeRef as any).captureRarityTier)) ? ' tier-boss-frame' : '';
    return `
      <div class="ally-card${compact ? ' compact' : ''}${faintedCls}${activeCls}${bossAllyCls}${retiredCls}${botCls} hp-state-${hpPct < 25 ? 'critical' : hpPct < 50 ? 'low' : 'safe'}" data-name="${escapeHtml(f.name)}" data-fighter-index="${fighterIndex}" aria-label="${escapeHtml(f.name)} HP ${hpNum}/${Math.ceil(maxHpVal)} MP ${Math.floor(apVal)}/${Math.ceil(apMax)}">
        <div class="ally-card-left">
          <div class="ally-card-icon-wrap" style="position:relative;"><img class="ally-card-icon" src="${iconUrl}" alt="${escapeHtml(f.name)}">${freshDot}</div>
          ${levelHtml}
          ${botHtml}
          ${retiredHtml}
        </div>
        <div class="ally-card-body">
          <div class="ally-card-name">${escapeHtml(f.name)}</div>
          <div class="hp-row">
            <div class="hp-label">HP</div>
            <div class="hpbar-outer small"><div class="hpbar-inner${hpVal > 0 && maxHpVal > 0 ? ' alive' : ''} ${hpPct < 25 ? 'critical' : hpPct < 50 ? 'low' : ''}" style="width:${battleBarWidthText(hpVal, maxHpVal)}"></div></div>
            <div class="hp-num">${hpNum}</div>
          </div>
          <div class="ap-row">
            <div class="ap-label">MP</div>
            <div class="ap-bar-outer"><div class="ap-inner${apVal > 0 ? ' alive' : ''}" style="width:${battleBarWidthText(apVal, apMax)}"></div></div>
            <div class="ap-val">${Math.floor(apVal)}</div>
          </div>
        </div>
        ${statusBadges}
      </div>`;
  };
  // 既存カードを保持してバー幅だけ更新する(作り直すとHP/MPバーの遷移が効かない)。
  // 顔ぶれ・グループ構成が変わったとき、またはレベル/ボット/離脱の有無が変わったときだけ作り直す。
  const cardSignature = fighters.map((f: Fighter) => battleBarEntityKey(f)).join(',')
    + '|' + (coopGrouped ? 'grouped' : 'plain')
    + '|' + fighters.map((f: Fighter) => (ownSet.has(f) ? '1' : '0') + ':' + String((f as any).coopOwner || '')).join(',');
  let retainedCards = false;
  const tryRetainCards = (groups: any, session: any): boolean => {
    if ((el as any)._allyCardSignature !== cardSignature) return false;
    const cards = Array.from(el.querySelectorAll('.ally-card')) as HTMLElement[];
    if (cards.length !== fighters.length) return false;
    const cardByIndex = new Map<number, HTMLElement>();
    cards.forEach((card) => { cardByIndex.set(Number(card.dataset.fighterIndex), card); });
    if (cardByIndex.size !== fighters.length) return false;
    let sections: HTMLElement[] = [];
    if (groups) {
      sections = Array.from(el.querySelectorAll('.ally-group')) as HTMLElement[];
      if (sections.length !== groups.length) return false;
    }
    // 構造が変わる項目(レベル/ボット/離脱の有無)があれば作り直しに回す
    for (let idx = 0; idx < fighters.length; idx++) {
      const f: any = fighters[idx];
      const card = cardByIndex.get(idx);
      if (!card) return false;
      if (!!card.querySelector('.ally-card-level') !== !!f.level) return false;
      if (!!card.querySelector('.ally-card-bot') !== !!f.coopBot) return false;
      if (!!card.querySelector('.ally-card-retired') !== !!f.coopRetired) return false;
      if (!card.querySelector('.hpbar-inner') || !card.querySelector('.ap-inner')) return false;
    }
    if (groups) {
      groups.forEach((group: any, gi: number) => {
        const section = sections[gi] as HTMLElement; // 長さ一致を確認済み
        const first: any = group.items[0]?.f;
        const displayName = (session && session.displayNames && session.displayNames[group.owner]) || '';
        const label = group.own
          ? 'あなた'
          : (first && first.coopBot)
            ? `${first.coopBotName || displayName || 'ボット'}（ボット）`
            : (displayName || 'メンバー');
        let hpSum = 0; let hpMaxSum = 0; let alive = 0; let down = 0; let retired = 0;
        group.items.forEach(({ f }: any) => {
          const hp = (typeof f.hp === 'number' && Number.isFinite(f.hp)) ? Math.max(0, f.hp) : 0;
          const maxHp = (typeof f.maxHp === 'number' && Number.isFinite(f.maxHp) && f.maxHp > 0) ? f.maxHp : 0;
          hpSum += hp; hpMaxSum += maxHp;
          if (f.coopRetired) retired++;
          else if (hp > 0) alive++;
          else down++;
        });
        const hpPctSum = hpMaxSum > 0 ? Math.round((hpSum / hpMaxSum) * 100) : 0;
        const summaryParts = [`HP ${hpPctSum}%`, `${alive}/${group.items.length}体`];
        if (down > 0) summaryParts.push(`戦闘不能 ${down}`);
        if (retired > 0) summaryParts.push(`離脱 ${retired}`);
        section.setAttribute('aria-label', `${label} の味方`);
        const nameEl = section.querySelector('.ally-group-name');
        if (nameEl) nameEl.textContent = label;
        const summaryEl = section.querySelector('.ally-group-summary');
        if (summaryEl) summaryEl.textContent = summaryParts.join('・');
      });
    }
    fighters.forEach((f: Fighter, idx: number) => {
      const card = cardByIndex.get(idx) as HTMLElement;
      const compact = coopGrouped && !ownSet.has(f);
      const hpVal = (typeof f.hp === 'number' && Number.isFinite(f.hp)) ? f.hp : 0;
      const maxHpVal = (typeof f.maxHp === 'number' && Number.isFinite(f.maxHp) && f.maxHp > 0) ? f.maxHp : 0;
      const hpPct = maxHpVal > 0 ? Math.round(Math.min(1, Math.max(0, hpVal / maxHpVal)) * 100) : 0;
      const hpNum = Math.max(0, Math.ceil(hpVal));
      const legacyF: any = f;
      const apValRaw = (typeof f.mp === 'number') ? f.mp : ((typeof legacyF.ap === 'number') ? legacyF.ap : ((typeof legacyF.sp === 'number') ? legacyF.sp : 0));
      const apVal = (typeof apValRaw === 'number' && Number.isFinite(apValRaw)) ? apValRaw : 0;
      const apMaxRaw = (typeof f.maxMp === 'number') ? f.maxMp : ((typeof legacyF.apMax === 'number') ? legacyF.apMax : ((typeof legacyF.maxAp === 'number') ? legacyF.maxAp : 10));
      const apMax = (typeof apMaxRaw === 'number' && Number.isFinite(apMaxRaw) && apMaxRaw > 0) ? apMaxRaw : 10;
      const bossAllyCls = (f.typeRef && ((f.typeRef as any).bodySlam || (f.typeRef as any).captureRarityTier)) ? ' tier-boss-frame' : '';
      card.className = `ally-card${compact ? ' compact' : ''}${hpVal <= 0 ? ' fainted' : ''}${(activeFighter && activeFighter === f) ? ' active' : ''}${bossAllyCls}${legacyF.coopRetired ? ' coop-retired' : ''}${legacyF.coopBot ? ' coop-bot' : ''} hp-state-${hpPct < 25 ? 'critical' : hpPct < 50 ? 'low' : 'safe'}`;
      card.dataset.name = f.name;
      card.setAttribute('aria-label', `${f.name} HP ${hpNum}/${Math.ceil(maxHpVal)} MP ${Math.floor(apVal)}/${Math.ceil(apMax)}`);
      const nameEl = card.querySelector('.ally-card-name');
      if (nameEl) nameEl.textContent = f.name;
      const iconWrap = card.querySelector('.ally-card-icon-wrap') as HTMLElement | null;
      const iconUrl = (typeof window.getFighterIconUrl === 'function') ? window.getFighterIconUrl(f) : '';
      const freshDot = (typeof window.getFreshnessDotHtml === 'function') ? window.getFreshnessDotHtml(f) : '';
      if (iconWrap && iconWrap.dataset.freshHtml !== freshDot) {
        iconWrap.dataset.freshHtml = freshDot;
        iconWrap.innerHTML = `<img class="ally-card-icon" src="${iconUrl}" alt="${escapeHtml(f.name)}">${freshDot}`;
      } else {
        const iconEl = card.querySelector('.ally-card-icon') as HTMLImageElement | null;
        if (iconEl) { if (iconEl.getAttribute('src') !== iconUrl) iconEl.src = iconUrl; iconEl.alt = f.name; }
      }
      const levelEl = card.querySelector('.ally-card-level');
      if (levelEl && f.level) levelEl.textContent = `Lv.${f.level}`;
      const hpBarEl = card.querySelector('.hpbar-inner') as HTMLElement;
      hpBarEl.className = 'hpbar-inner' + (hpVal > 0 && maxHpVal > 0 ? ' alive' : '') + ' ' + (hpPct < 25 ? 'critical' : hpPct < 50 ? 'low' : '');
      hpBarEl.style.width = battleBarWidthText(hpVal, maxHpVal);
      const hpNumEl = card.querySelector('.hp-num');
      if (hpNumEl) hpNumEl.textContent = String(hpNum);
      const apBarEl = card.querySelector('.ap-inner') as HTMLElement;
      apBarEl.className = 'ap-inner' + (apVal > 0 ? ' alive' : '');
      apBarEl.style.width = battleBarWidthText(apVal, apMax);
      const apValEl = card.querySelector('.ap-val');
      if (apValEl) apValEl.textContent = String(Math.floor(apVal));
      replaceStatusBadgesHtml(card, getStatusBadgesHtml(f, false, true));
    });
    return true;
  };
  if (coopGrouped) {
    const session = (typeof (window as any).CoopBattle !== 'undefined' && typeof (window as any).CoopBattle._session === 'function')
      ? (window as any).CoopBattle._session()
      : null;
    const groups: Array<{ owner: string; own: boolean; items: Array<{ f: Fighter; idx: number }> }> = [];
    fighters.forEach((f: Fighter, idx: number) => {
      const owner = String((f as any).coopOwner || '');
      let group = groups.find((g) => g.owner === owner);
      if (!group) {
        group = { owner, own: ownSet.has(f), items: [] };
        groups.push(group);
      }
      group.items.push({ f, idx });
    });
    groups.sort((a, b) => Number(b.own) - Number(a.own));
    el.classList.add('ally-list-grouped');
    retainedCards = tryRetainCards(groups, session);
    if (!retainedCards) {
    (el as any)._allyCardSignature = cardSignature;
    el.innerHTML = groups.map((group) => {
      const first: any = group.items[0]?.f;
      const displayName = (session && session.displayNames && session.displayNames[group.owner]) || '';
      const label = group.own
        ? 'あなた'
        : (first && first.coopBot)
          ? `${first.coopBotName || displayName || 'ボット'}（ボット）`
          : (displayName || 'メンバー');
      let hpSum = 0;
      let hpMaxSum = 0;
      let alive = 0;
      let down = 0;
      let retired = 0;
      group.items.forEach(({ f }) => {
        const hp = (typeof f.hp === 'number' && Number.isFinite(f.hp)) ? Math.max(0, f.hp) : 0;
        const maxHp = (typeof f.maxHp === 'number' && Number.isFinite(f.maxHp) && f.maxHp > 0) ? f.maxHp : 0;
        hpSum += hp;
        hpMaxSum += maxHp;
        if ((f as any).coopRetired) retired++;
        else if (hp > 0) alive++;
        else down++;
      });
      const hpPctSum = hpMaxSum > 0 ? Math.round((hpSum / hpMaxSum) * 100) : 0;
      const summaryParts = [`HP ${hpPctSum}%`, `${alive}/${group.items.length}体`];
      if (down > 0) summaryParts.push(`戦闘不能 ${down}`);
      if (retired > 0) summaryParts.push(`離脱 ${retired}`);
      const cards = group.items.map(({ f, idx }) => cardHtml(f, idx, !group.own)).join('');
      return `<section class="ally-group ${group.own ? 'ally-group-own' : 'ally-group-compact'}" data-owner="${escapeHtml(group.owner)}" aria-label="${escapeHtml(label)} の味方"><div class="ally-group-head"><span class="ally-group-name">${escapeHtml(label)}</span><span class="ally-group-summary">${summaryParts.join('・')}</span></div><div class="ally-group-cards">${cards}</div></section>`;
    }).join('');
    }
  } else {
    el.classList.remove('ally-list-grouped');
    retainedCards = tryRetainCards(null, null);
    if (!retainedCards) {
      (el as any)._allyCardSignature = cardSignature;
      el.innerHTML = fighters.map((f: Fighter, idx: number) => cardHtml(f, idx, false)).join('');
    }
  }

  // 2026/12/09 修正(ユーザー実機指摘): 行動中キャラカードのタップは
  // とくぎパネルを開く入口だけにし、攻撃は実行しない。
  // 従来はとくぎが使えないときに「こうげき」を自動実行していた。
  // 攻撃は「こうげき」ボタン(とくぎはパネルの「つかう」)でのみ実行する。
  // 2026/12/10 修正(協力16体): グループ化でDOM順が変わるため、並び順ではなく
  // data-fighter-index で元の fighters 配列へ対応付ける。
  if (!retainedCards) el.querySelectorAll('.ally-card').forEach((cardEl) => {
    cardEl.addEventListener('click', () => {
      const idx = Number((cardEl as HTMLElement).dataset.fighterIndex);
      const f = fighters[idx];
      if (!f || f.hp <= 0) return;
      if (activeFighter === f && btnSkill && !btnSkill.disabled) {
        btnSkill.click();
      }
    });
  });
  // 2026/12/02 追加(F): 状態が変わったとき頭上のアイコンも更新する
  refreshAllStatusOverheadIcons();
}

function updateBattleHeader(): void {
  const topBonus = document.getElementById('battle-top-bonus');
  if (!topBonus) return;
  const stage = (typeof window.STAGES !== 'undefined' && typeof currentStageNo === 'number')
    ? window.STAGES.find((s: StageDef) => s.no === currentStageNo)
    : null;
  const stageName = stage ? stage.name : (EVENT_STAGE_NAMES[currentStageNo as number] ?? 'ステージ');
  const chips = [`${stageName}`];
  const expMult = (typeof dexExpBonusMult === 'number') ? dexExpBonusMult : 1;
  const expPct = Math.round((expMult - 1) * 100);
  if (expPct > 0) chips.push(`けいけんち +${expPct}%`);
  const coinMult = (typeof dexCoinBonusMult === 'number') ? dexCoinBonusMult : 1;
  const coinPct = Math.round((coinMult - 1) * 100);
  if (coinPct > 0) chips.push(`コイン +${coinPct}%`);
  // 2026/12/03 追加(編成ボーナス): 適用中なら小さく出す。理由(編成の栄養の種類数)は編成画面で見せる。
  const formationRate = (typeof window.getActivePartyFormationBonusRate === 'function') ? window.getActivePartyFormationBonusRate() : 0;
  if (formationRate > 0) chips.push(`編成ボーナス +${Math.round(formationRate * 100)}%`);
  topBonus.innerHTML = chips.map(text => `<div class="battle-bonus-chip">${escapeHtml(text)}</div>`).join('');
}

// escapeHtml は runtime-lifecycle.ts の共通関数を使う (2026/12/04 B-1 で共通化。ここに定義を戻さないこと)

function findModelFor(fighter: Fighter): any {
  if (!Array.isArray(window.allyModels)) return null;
  return window.allyModels.find((m: any) => m && m.userData && m.userData.fighter === fighter);
}

/**
 * ボス導入会話の演出(2026/12/03 追加): 会話の行が変わるたび、話している人に
 * カメラをドアップで寄せる(行単位の話者切り替え)。ボスが話すときはボスの3Dモデル、
 * 仲間が話すときはその仲間の3Dモデルに寄る。地の文(話者なし)の行はカメラを動かさない。
 * beginBattleCameraCinematic はモデルの大きさから寄りすぎを防ぐので、
 * 大きいボス(おにぎりロード等)は頭が切れない範囲で寄る。
 */
function focusCameraOnDialogueSpeaker(speaker: string, bossName: string): void {
  if (!speaker) return;
  if (typeof window.beginBattleCameraCinematic !== 'function') return;
  // 2026/12/16 追加: 撃破後の最後のセリフではボスは盤面(enemyBattleModels)から
  // 外れて defeatingModels 側にいる。名前が合うモデルをそちらからも探す。
  const defeating = Array.isArray((window as any).defeatingModels) ? (window as any).defeatingModels : [];
  const bossModel = (Array.isArray(window.enemyBattleModels) ? window.enemyBattleModels[0] : null)
    || defeating.find((m: any) => m && m.userData && m.userData.isBoss && m.userData.bossName === bossName)
    || null;
  if (bossName && speaker === bossName && bossModel) {
    window.beginBattleCameraCinematic(bossModel, 2.4, 0.9);
    return;
  }
  const fighters = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
  // 2026/12/17 追加: 主人公の返事(話者「あなた」)は名前が一致しないため
  // カメラがボスに寄ったままだった。パーティ先頭(主人公)へ寄せる。
  const fighter = (speaker === 'あなた' || speaker === '主人公' || speaker === 'あなた（主人公）')
    ? fighters[0]
    : fighters.find((f: Fighter) => (f.name || '') === speaker);
  if (fighter) {
    const model = findModelFor(fighter);
    if (model) window.beginBattleCameraCinematic(model, 2.2, 0.9);
  }
  // どちらでもなければカメラはそのまま(話者がパーティにもボスにもいない行)。
}

(window as any).focusCameraOnDialogueSpeaker = focusCameraOnDialogueSpeaker;

/* ---------------------------------------------------------
   バトル開始・終了
--------------------------------------------------------- */
// 2026/12/03 追加(dc): 戦闘開始時のローディング。
// 戦闘開始は同期的な重い処理(placeBattleModels でのモデル生成・シェーダー
// コンパイル等)を含むため、オーバーレイを出してから rAF ×2 で1フレーム譲り、
// ブラウザに1回描画させてから重い処理へ進む。終わったら非表示にする。
// 先読み済みで速く終わる戦闘(2回目以降)では出さない。初回は固まるので出す。
// 2026/12/07 変更(ロード画面の見直し): 最低表示時間は modal-manager.ts の
// TRANSITION_LOADING_MIN_MS に一本化した(戦闘 2600ms)。ここでは表示→処理→
// 非表示の流れだけを持ち、最低表示の待ちは hideTransitionLoading 側が行う。

function shouldShowBattleLoading(): boolean {
  // 先読みが完了しているステージは速いので出さない(2回目以降のエンカウント)。
  if (typeof window.isBattlePrewarmedForStage === 'function') {
    try {
      if (window.isBattlePrewarmedForStage(currentStageNo)) return false;
    } catch (e) { /* 判定できなければ出す側に倒す */ }
  }
  return true;
}

// 2026/12/07 追加(ロード画面の見直し): 戦闘ローディングの文脈。
// 行き先は今いるステージ名、豆知識は戦闘相手とステージの顔ぶれの種族を優先する。
function battleLoadingOptions(enemy?: any): { destination?: string; tipContext: { kind: string; species: string[] } } {
  const species: string[] = [];
  const enemyTypes: any[] = Array.isArray((window as any).ENEMY_TYPES) ? (window as any).ENEMY_TYPES : [];
  const pushSpecies = (idx: any) => {
    const type = typeof idx === 'number' ? enemyTypes[idx] : null;
    if (type && typeof type.name === 'string' && !species.includes(type.name)) species.push(type.name);
  };
  if (enemy) pushSpecies(enemy.enemyTypeIdx);
  let destination: string | undefined;
  let kind = 'battle';
  if (enemy && enemy.isSeaEncounter) {
    // 海戦: 行き先は海域名、豆知識は海と敵船の顔ぶれを優先する。
    kind = 'sea';
    if (Array.isArray(enemy.seaParty)) enemy.seaParty.forEach(pushSpecies);
    if (typeof (window as any).getSailAreaName === 'function' && typeof enemy.seaAreaId === 'number') {
      destination = (window as any).getSailAreaName(enemy.seaAreaId);
    }
  } else if (typeof (window as any).getStageLoadingInfo === 'function' && typeof currentStageNo === 'number') {
    const info = (window as any).getStageLoadingInfo(currentStageNo);
    if (info) {
      if (typeof info.name === 'string' && info.name) destination = info.name;
      if (Array.isArray(info.species)) info.species.forEach((name: string) => { if (!species.includes(name)) species.push(name); });
    }
  }
  return { destination, tipContext: { kind, species } };
}

function beginBattleWithLoading(run: () => void, enemy?: any): void {
  const canShow = typeof window.showTransitionLoading === 'function';
  if (!shouldShowBattleLoading() || !canShow) { run(); return; }
  window.showTransitionLoading('battle', battleLoadingOptions(enemy));
  const finish = () => {
    try {
      run();
    } finally {
      if (typeof window.hideTransitionLoading === 'function') window.hideTransitionLoading();
    }
  };
  if (typeof window.afterTwoFrames === 'function') window.afterTwoFrames(finish);
  else finish();
}
(window as any).beginBattleWithLoading = beginBattleWithLoading;

/**
 * 2026/12/04 追加(海賊ステージ作り替え): カビカビ船長戦の開幕「大砲斉射」。
 * 登場演出と会話が終わり、最初のラウンドが始まるタイミングで一度だけ差し込む
 * (startBattle で予約し、最初の startRound で消費する)。ダメージは無い威嚇射撃で、
 * 画面の揺れ・砲撃音・炎のエフェクト・船長の台詞だけで見せる。
 * 演出が失敗しても戦闘開始は止めない。
 */
// 2026/12/04 追加(海賊ステージ作り替え): カビカビ船長戦の開幕斉射が予約されているか。
// startBattle で立て、最初の startRound で消費する(導入会話の有無に左右されないため)。
let captainBarragePending = false;

async function playCaptainOpeningBarrage(done: () => void): Promise<void> {
  try {
    log(`<span style="color:var(--red); font-weight:bold;">カビカビ船長「まずは あいさつの 大砲だ！ くらえ！」</span>`);
    if (typeof window.showSkillBanner === 'function') window.showSkillBanner('大砲斉射', 'fire');
    const fighters = (typeof window.getAllFighters === 'function')
      ? window.getAllFighters().filter((f: Fighter) => f.hp > 0) : [];
    for (let i = 0; i < 3; i++) {
      if (!battleState) break;
      // 砲撃音は既存の合成SE(重い一撃)を連射で重ねる。新しい音源は作らない。
      if (typeof window.SFX !== 'undefined' && typeof window.SFX.hitBig === 'function') window.SFX.hitBig();
      if (typeof (window as any).triggerCameraShake === 'function') (window as any).triggerCameraShake(0.16);
      if (typeof window.triggerBattleFlash === 'function') window.triggerBattleFlash('#8a5a3a', 0.2);
      const victim = fighters.length ? fighters[i % fighters.length] : null;
      const model = victim ? findModelFor(victim) : null;
      if (model && typeof window.spawnElementEffect === 'function') window.spawnElementEffect(model, 'fire', { skill: true, sourceMesh: model });
      await wait(340);
    }
    if (battleState) {
      log(`<span style="color:var(--dark);">大砲の けむりが はれた。ねらいは わざと はずして あるようだ……。</span>`);
      await wait(420);
    }
  } catch (err) { /* 演出の失敗で戦闘開始を止めない */ }
  done();
}

function startBattle(enemy: BattleEnemy): void {
  // 2026/12/08 追加(重なり不具合の堅牢化): 戦闘開始時に開いているモーダル類を
  // 閉じ、戦闘画面の手前に残らないようにする(協力・アリーナ・通常の全経路が
  // ここを通る)。会話ボックスは対象外(ボス導入会話はこの後に始まる)。
  if (typeof (window as any).closeAllVisibleOverlays === 'function') (window as any).closeAllVisibleOverlays();
  // 協力戦闘の画面(情報バー・スタンプ)が残ったまま別の戦闘が始まらないよう、
  // 協力以外の戦闘では協力戦闘画面を閉じてから始める
  if (!(enemy as any).isCoopBattle && (window as any).coopBattleActive) {
    // 周AH: 画面だけ閉じると協力セッション(接続・開始済み状態)が残って
    // ロビーへ戻れなくなった。別の戦闘が始まるなら協力は片付ける。
    if (typeof (window as any).coopAbandonBattle === 'function') (window as any).coopAbandonBattle();
    else {
      const cb = (window as any).CoopBattle;
      if (cb && typeof cb.exitBattleScreen === 'function') cb.exitBattleScreen();
    }
  }
  // ボス導入会話は実際の戦闘画面を開く前に始まる場合があるため、
  // ここでも前の敗北演出を消しておく。actualStartBattle()だけだと、
  // 会話中に古い「ゲームオーバー」が一瞬見える余地が残る。
  if (gameOverReturnTimeout !== null) cancelGameOverReturn();
  hideGameOverOverlay();
  // 2026/12/04 追加(海賊ステージ作り替え): カビカビ船長戦では開幕の大砲斉射を予約する。
  captainBarragePending = currentStageNo === 101 && !!enemy.isBoss && !!(enemy as any).type && (enemy as any).type.name === 'カビカビ船長';
  // ボス戦は開始前に一言、会話を挟む (初回のみ。2026/07/26 追加)
  // 2026/12/08 追加(協力戦闘統合): 協力ボスはストーリーのボスではないので、
  // ステージのボス導入会話・登場演出には入れず、そのまま戦闘画面へ進む。
  if (enemy.isBoss && !(enemy as any).isCoopBattle && typeof window.getBossIntroLines === 'function') {
    (window as any).bossIntroSequenceActive = true; // 周BK: 登場演出中のリタイア防止
    const stageNo = currentStageNo ?? 1;
    // 2026/12/03 追加: ステージ10のEXボスは導入セリフが無い(getBossIntroLines(10) は null)ので、
    // EXボス共通の短い一行を使う。EXボスごとに初回のみ表示する(フラグは exIdx ごと)。
    const isExBoss = stageNo === 10 && !!(enemy as any).isExBoss;
    const exLines = (isExBoss && typeof window.getExBossIntroLines === 'function')
      ? window.getExBossIntroLines((enemy as any).exIdx) : null;
    // 2026/12/13追加: 裏ボス(ロックゴーレム/おこげ龍)は各ステージボスとは別の登場セリフ
    const isGolemBoss = !!(enemy as any).type && (enemy as any).type.name === ((window as any).STONE_GOLEM_TYPE_NAME || 'ロックゴーレム');
    const isDragonBoss = !!(enemy as any).type && (enemy as any).type.name === ((window as any).DRAGON_TYPE_NAME || 'おこげ龍');
    const lines = ((isGolemBoss && typeof (window as any).getGolemIntroLines === 'function'
      ? (window as any).getGolemIntroLines() : null)
      || (isDragonBoss && typeof (window as any).getDragonIntroLines === 'function'
        ? (window as any).getDragonIntroLines() : null))
      || window.getBossIntroLines(stageNo) || exLines;
    if (lines && lines.length && typeof window.showDialogueOnce === 'function') {
      pushPlayerAwayFromEnemy(enemy, 3.0); // 2026/07/30 追加: 会話中にモデルと重ならないよう距離を取る
      if (stageNo >= 1) {
        // 2026/12/03 追加(dc): 戦闘開始時のローディング。重いセットアップの前に
        // オーバーレイを出して1フレーム譲る(先読み済みなら出さずにそのまま進む)。
        // このあとの導入演出は enemyBattleModels を使うので、セットアップ全体を
        // コールバックの中へ入れて順番を保つ。
        beginBattleWithLoading(() => {
        actuallyStartBattle(enemy, true);
        triggerStoryBattleCutscene(stageNo, 'intro', (enemy as any).enemyTypeIdx);
        // 2026/12/02 追加(ボス戦の会話演出): 叫び・紙の窓を、それぞれ独立した
        // 場面にする(1〜16・101・102・104。ステージ10はEXボスのみ短い導入)。
        // 流れは「登場演出 → 叫び → ボスの会話 → 戦闘開始」。
        // 1つずつ別々に動くので、どれか1つだけ直すときも他に触らない。
        // 2026/12/03 変更: ステージ1〜3も新式に載せた(以前は旧式の会話モーダルだけだった)。
        // EXボスは繰り返し戦う相手なので、叫びは無く、登場演出＋ボスの一行だけ。
        // 2026/12/04 廃止(ユーザー決定): パーティの話・パーティの反応(戦闘開始時に
        // 仲間が大きな会話窓で汎用の一言を言う演出)は、流れを止めるため取り除いた。
        // 残すのはボス自身の登場演出・叫び・物語の会話だけ。
        const isBossTalk = !isExBoss && ((stageNo >= 1 && stageNo <= 17) || stageNo === 101 || stageNo === 102 || stageNo === 103 || stageNo === 104 || stageNo === 105); // 2026/12/24: 103・105も会話の見せ方と咆哮をそろえる
        const introFlag = isGolemBoss ? 'seenGolemIntro' : isDragonBoss ? 'seenDragonIntro'
          : isExBoss ? `seenExBossIntro_${(enemy as any).exIdx}` : `seenBossIntro_stage${currentStageNo}`;
        // loop17: ボスラッシュでは未既読でも本編の初回会話・咆哮を出さない
        const alreadySeen = !!(enemy as any).isBossRush
          || (typeof window.storyFlags !== 'undefined' && !!window.storyFlags[introFlag]);
        // EXボスは元のボスの登場プロフィールを使う(強化版でも見た目は元のボス)。
        const entranceStageNo = (isExBoss && typeof EX_STAGES !== 'undefined' && EX_STAGES[(enemy as any).exIdx])
          ? EX_STAGES[(enemy as any).exIdx].baseStage : stageNo;
        // 2026/12/18 追加(ボス登場カード): 会話が終わって戦闘が始まる直前に、
        // 名前→肩書き→一言のカードを挟む。ボスラッシュ20連戦・アリーナ・
        // 無限の島の中ボスは対象外(連戦で毎回出すと邪魔なため)。
        // 初回は長く、再戦は短く。フィールドで初回会話を見た直後は
        // main.ts が __bossCardFirstTimeStage を立てて初回扱いにする。
        const bossCardText = (() => {
          if ((enemy as any).isBossRush || (enemy as any).isArenaBattle
            || (enemy as any).isInfiniteBoss) return null;
          const special = (window as any).BOSS_INTRO_CARD_SPECIAL || {};
          const text = isDragonBoss ? special.dragon
            : isGolemBoss ? special.golem
            : isExBoss ? special.ex
            : (typeof (window as any).getBossIntroCard === 'function'
              ? (window as any).getBossIntroCard(stageNo) : null);
          if (!text) return null;
          const exStage = isExBoss && typeof EX_STAGES !== 'undefined'
            ? EX_STAGES[(enemy as any).exIdx] : null;
          const name = exStage ? exStage.name : ((enemy as any)?.type?.name || '');
          if (!name) return null;
          // 顔アイコン (2026/12/18 追加): 既存の図鑑アイコン撮影
          // (getMonsterTypeIconUrl、party.ts)を流用し、名前・肩書き・一言と
          // セットで出す。新規素材は使わない。撮影に失敗したら文字だけ出す。
          let iconUrl = '';
          try {
            if ((enemy as any).type && typeof (window as any).getMonsterTypeIconUrl === 'function') {
              iconUrl = (window as any).getMonsterTypeIconUrl((enemy as any).type, !!(enemy as any).isPhase2) || '';
            }
          } catch (e) { iconUrl = ''; }
          return { name, title: text.title, quote: text.quote, iconUrl };
        })();
        const showCardThen = (next: () => void) => {
          // 周BK: カード表示中に戦闘が終わっていたら、ほえ・ラウンド開始へ進まない
          const guardedNext = () => { if (battleState) next(); };
          if (!bossCardText) { guardedNext(); return; }
          const firstTime = !alreadySeen
            || (window as any).__bossCardFirstTimeStage === stageNo;
          (window as any).__bossCardFirstTimeStage = null;
          showBossIntroCard(bossCardText, { short: !firstTime }, guardedNext);
        };
        // (3)終わり: 会話が終わったらカメラを戻して戦闘開始。
        const finishIntro = () => {
          (window as any).onDialogueLineShown = undefined;
          if (typeof window.endBattleCameraCinematic === 'function') window.endBattleCameraCinematic();
          // 2026/12/04 追加(ec): ステージ9の寄生虫は導入会話の間だけ(戦闘が始まったら消す)
          if (stageNo === 9 && typeof window.endStage9ParasiteScene === 'function') window.endStage9ParasiteScene();
          // 2026/12/03 追加(dc): 会話のあと、敵がほえて剣を振り上げる短い演出を入れてから
          // ローディングを挟んで戦闘開始。ボス導入の動画(登場→叫び→会話)とは別の、
          // 戦闘直前の合図。
          // 2026/12/07 変更(ロード画面の見直し): ローディングの最低表示(戦闘 2600ms)を
          // 見せてからラウンドを始める。非表示の開始と同時に startRound する。
          const startAfterRoar = () => {
            if (typeof window.showTransitionLoading === 'function' && typeof window.hideTransitionLoading === 'function') {
              window.showTransitionLoading('battle', battleLoadingOptions(enemy));
              window.hideTransitionLoading(() => startRound());
            } else {
              startRound();
            }
          };
          const introBossMesh = Array.isArray(window.enemyBattleModels) ? window.enemyBattleModels[0] : null;
          // 会話が終わって戦闘が始まる直前に登場カードを挟む(2026/12/18)。
          // カードのあとに既存のほえ演出→ローディング→ラウンド開始へ進む。
          showCardThen(() => {
            if (typeof window.playBattleStartRoar === 'function') {
              window.playBattleStartRoar(introBossMesh, true, startAfterRoar);
            } else {
              startAfterRoar();
            }
          });
        };
        // (2)ボスの会話: 会話窓だけ紙の形にしてパッと広げる。窓は下の定位置。
        // 会話が終わったら仲間の一言は挟まず、そのまま戦闘開始へ進む。
        const startBossDialogue = () => {
          const dialogueBox = document.getElementById('dialogue-box');
          if (isBossTalk && dialogueBox) dialogueBox.classList.add('boss-talk');
          window.showDialogueOnce(introFlag, lines, () => {
            if (dialogueBox) dialogueBox.classList.remove('boss-talk');
            finishIntro();
          });
        };
        const afterEntrance = () => {
          // 2回目以降は初回会話を繰り返さない。ただし一度倒したボスへの再戦では、
          // 各ボス専用の短い再戦セリフを挟む(2026/12/17 追加、ユーザー要望)。
          if (alreadySeen) {
            const rematchBossName = (enemy as any)?.type?.name || '';
            // 2026/12/20 修正(全体バグ点検): 撃破記録は素の種族名で入る
            // (recordLoreBossDefeat が「怒りの」を外す)ため、EXボスの
            // 再戦セリフ判定も接頭辞を外して引く。話者名は従来どおり。
            // 2026/12/24 修正: ステージ17は仮の姿「寄生虫ビブリオ」で戦い始めるが
            // 撃破記録は最終形態「のこりび菌王」で入るため、記録名へ寄せて引く。
            const rematchRecordName = rematchBossName.replace(/^怒りの/, '') === '寄生虫ビブリオ'
              ? 'のこりび菌王' : rematchBossName.replace(/^怒りの/, '');
            let defeatCount = (typeof loreBossDefeatCounts !== 'undefined' && loreBossDefeatCounts)
              ? (loreBossDefeatCounts[rematchRecordName] || 0) : 0;
            // 2026/12/25修正(周AF): 裏ボスは撃破フラグだけが残る旧セーブでも
            // 再戦として扱う(捕獲ロック解除の判定とそろえる)。
            if ((isDragonBoss && window.storyFlags?.dragonKingDefeated)
              || (isGolemBoss && window.storyFlags?.stoneGolemDefeated)) {
              defeatCount = Math.max(defeatCount, 1);
            }
            const gateAlreadyShowed = (window as any).__rematchLineShownForStage === stageNo;
            if (gateAlreadyShowed) (window as any).__rematchLineShownForStage = null;
            // 2026/12/25修正(周AF): 裏ボス(龍/ゴーレム)はステージ番号で引くと
            // 別ボスのセリフになるため専用の短い2行を出す。ボスラッシュは出さない。
            // loop7: EXは撃破記録ではなく、その試練のクリア状態で再戦セリフを判定する
            const exStateEntry = (isExBoss && typeof exStageState !== 'undefined' && Array.isArray(exStageState))
              ? exStageState[(enemy as any).exIdx] : null;
            const exRematchCleared = !!(exStateEntry && exStateEntry.cleared);
            const rematchLines = (isExBoss ? exRematchCleared : defeatCount >= 1) && !gateAlreadyShowed
              && !(enemy as any).isBossRush
              ? ((isDragonBoss || isGolemBoss)
                ? (typeof (window as any).getHiddenBossRematchLines === 'function'
                  ? (window as any).getHiddenBossRematchLines(isDragonBoss ? 'dragon' : 'golem', defeatCount) : null)
                : isExBoss
                  ? (typeof (window as any).getExBossRematchLines === 'function'
                    ? (window as any).getExBossRematchLines((enemy as any).exIdx) : null)
                  : (typeof (window as any).getBossRematchLines === 'function'
                    ? (window as any).getBossRematchLines(stageNo, defeatCount) : null))
              : null;
            if (rematchLines && rematchLines.length && typeof window.showDialogue === 'function') {
              (window as any).onDialogueLineShown = (speaker: string) => {
                focusCameraOnDialogueSpeaker(speaker, rematchBossName);
              };
              const dialogueBox = document.getElementById('dialogue-box');
              if (isBossTalk && dialogueBox) dialogueBox.classList.add('boss-talk');
              window.showDialogue(rematchLines, () => {
                if (dialogueBox) dialogueBox.classList.remove('boss-talk');
                finishIntro();
              });
              return;
            }
            if (typeof window.endBattleCameraCinematic === 'function') window.endBattleCameraCinematic();
            // フィールドで会話を見た直後も、戦闘が始まる直前に登場カードを挟む。
            // 初回会話の直後は長く、再戦・再挑戦は短くする(showCardThen 内で判定)。
            // loop18: フィールド会話経由でも開始のほえを出す(ラッシュは除く)
            showCardThen(() => {
              const roarMesh2 = Array.isArray(window.enemyBattleModels) ? window.enemyBattleModels[0] : null;
              if (!(enemy as any).isBossRush && typeof window.playBattleStartRoar === 'function') {
                window.playBattleStartRoar(roarMesh2, true, () => startRound());
              } else startRound();
            });
            return;
          }
          // 2026/12/03 追加: 会話の行が変わるたび、話している人の3Dモデルへ
          // カメラをドアップで寄せる(行単位の話者切り替え)。
          const bossName = (enemy as any)?.type?.name || '';
          (window as any).onDialogueLineShown = (speaker: string) => {
            focusCameraOnDialogueSpeaker(speaker, bossName);
          };
          // 2026/12/04 追加(ec): ステージ9の導入では、カニロードの甲羅の上で
          // 寄生虫がうごめいている姿も見せる(「命じられていた」の視覚的な裏付け)。
          // 本性が菌王だとは、ここではまだ明かさない。
          if (stageNo === 9 && typeof window.beginStage9ParasiteScene === 'function') {
            window.beginStage9ParasiteScene();
          }
          // (1)叫び: 登場演出のあと、ボスがのけぞって叫ぶだけの短い場面。
          // 終わったら仲間の一言は挟まず、ボスの会話へ進む。
          if (isBossTalk && typeof window.playBossRoarCinematic === 'function') {
            const roarMesh = Array.isArray(window.enemyBattleModels) ? window.enemyBattleModels[0] : null;
            window.playBossRoarCinematic(roarMesh, startBossDialogue);
          } else {
            startBossDialogue();
          }
        };
        const bossMesh = Array.isArray(window.enemyBattleModels) ? window.enemyBattleModels[0] : null;
        if (typeof window.playBossEntranceCinematic === 'function') {
          window.playBossEntranceCinematic(bossMesh, entranceStageNo, afterEntrance);
        } else {
          afterEntrance();
        }
        }, enemy);
      } else {
        // 旧式の会話モーダルだけの流れ(現在は全ステージが新式のため、実質フォールバック)。
        triggerStoryBattleCutscene(stageNo, 'intro', (enemy as any).enemyTypeIdx);
        window.showDialogueOnce(`seenBossIntro_stage${stageNo}`, lines, () => actuallyStartBattle(enemy));
      }
      return;
    }
  }
  // 2026/08/17 修正(バグ): 以前はここ(戦闘開始"前"のフィールド画面)で「タケオが
  // ボタンを指しながら説明する」演出をしていたが、その時点では #btn-normal-atk 等の
  // 戦闘UIがまだ display:none で存在しないため、指マークが一度も表示されずに
  // セリフだけが流れる状態になっていた。実際にボタンが画面に出てから説明するよう、
  // 先に actuallyStartBattle() でバトル画面を開き、その後で説明を挟む形に変更する。
  // 2026/12/03 追加(dc): 通常戦も同じくローディングを挟む。重い処理の前に
  // オーバーレイを出して1フレーム譲る(先読み済みなら出さずにそのまま進む)。
  // このあとのチュートリアル説明はバトル画面が開いてから出すので、まとめて
  // コールバックの中へ入れて順番を保つ。
  beginBattleWithLoading(() => {
  actuallyStartBattle(enemy);

  // 最初の通常戦だけ、栄養の変化を戦闘HUDで見ながら覚えられるようにする。
  // 2026/12/04 変更(段階1・案2): 文章で説明する方式から、総攻撃の誘導実習に置き換えた。
  // 栄養チュートリアル(短い一言)を始め、基本実習が終わったあとに特殊必殺技を押させる。
  if (!enemy.isBoss && currentStageNo === 1
      && typeof window.startNutritionTutorial === 'function') {
    const nutritionWillStart = !(typeof window.storyFlags !== 'undefined' && window.storyFlags.seenNutritionTutorial);
    window.startNutritionTutorial();
    if (nutritionWillStart) armNutritionAllOutPractice();
  }

  // 2026/12/04 修正(全面点検): 開始条件が「説明会話を見たか」だけだったため、実習の途中で
  // 戦闘が終わる(全滅・味方の攻撃で敵が先に倒れる等)と、説明は既読・実習は未完了のまま
  // 二度と実習が出なくなっていた。完了フラグ(seenTakeoBattlePractice)で判定し、
  // 会話自体は showDialogueOnce が既読なら即座に onComplete を呼ぶので再表示されない。
  const battlePracticeDone = typeof window.storyFlags !== 'undefined' && window.storyFlags.seenTakeoBattlePractice;
  if (!enemy.isBoss && !battlePracticeDone && typeof window.STORY !== 'undefined' && window.STORY.takeoFirstBattleAdvice && typeof window.showDialogueOnce === 'function') {
    setActionButtons(false); // 説明が終わるまで誤操作できないようにする
    // 2026/12/26修正(周DB): 説明会話中にセーブ置き換え・はじめからで
    // 冒険が替わっていたら、置き換え後の冒険で実習を始めない
    // (済み判定も完了時点の冒険で見直す)。
    const adviceStoryFlags = typeof window.storyFlags !== 'undefined' ? window.storyFlags : null;
    window.showDialogueOnce('seenTakeoFirstBattleAdvice', window.STORY.takeoFirstBattleAdvice, () => {
      if (adviceStoryFlags && window.storyFlags !== adviceStoryFlags) return;
      if (typeof window.storyFlags !== 'undefined' && window.storyFlags.seenTakeoBattlePractice) return;
      startBattleTutorialPractice();
    });
  }
  }, enemy);
}

/**
 * ボス前後の短いインゲームカットシーン演出。
 * 長い動画を挟まず、画面フラッシュとカメラの揺れだけで「場面が切り替わった」感を出す。
 */
function triggerStoryBattleCutscene(stageNo: number, phase: string = 'intro', enemyTypeIdx?: number): void {
  const colors: Record<number, string> = {
    4: '#142b45', 5: '#54c9ff', 9: '#24101b',
    11: '#332516', 12: '#1b2b1d', 13: '#6f3047',
    17: '#0d2013', // 2026/12/04 追加(eb): 最終決戦の間はカビ色の暗緑
  };
  const color = colors[stageNo] || '#252033';
  // 2026/08/18 追加: 演出の頭で一瞬BGMを止めて「場面が切り替わった」静寂を作る。
  // intro: フラッシュに合わせてボスBGMを頭から鳴らし直す(ビートが落ちる感じ)。
  // victory: あえて鳴らし直さず、勝利セリフの間は無音のまま → セリフが終わって
  //          unlockNextStageAndSave()のステージクリアBGMが流れた瞬間の余韻を強める。
  // 2026/12/03 変更(dw): intro のBGMは getBossBgmForBattle で引く(種族番号が表にあれば専用曲)。
  if (typeof window.stopBgm === 'function') window.stopBgm();
  if (phase === 'intro' && typeof window.playBgm === 'function' && typeof window.getBossBgmForBattle === 'function') {
    const resumeBossBgm = () => window.playBgm(window.getBossBgmForBattle(stageNo, enemyTypeIdx));
    if (typeof window.scopedStoryTimeout === 'function') {
      window.scopedStoryTimeout(resumeBossBgm, 300, { duringBattle: true }); // 戦闘中の演出なので、戦闘終了待ちにしない
    } else {
      setTimeout(resumeBossBgm, 300);
    }
  }
  if (typeof window.triggerBattleFlash === 'function') {
    window.triggerBattleFlash(color, phase === 'victory' ? 0.5 : 0.32);
  }
  if (typeof window.triggerCameraShake === 'function') {
    window.triggerCameraShake(phase === 'victory' ? 0.18 : 0.08);
  }
  if (typeof window.showToast === 'function' && phase === 'intro') {
    const labels: Record<number, string> = { 4: '荒波の向こうから、カニ軍団が現れた……', 5: 'ぷかぷかいかが試練を始める……', 9: '深海の王が、玉座から立ち上がる……', 11: 'バーガーファイターが挑戦状を掲げた……', 12: '森の奥で、タケオの記憶がざわめく……', 13: '夕焼けの祭壇で、記憶の影が目を覚ます……' };
    // loop14: ボスラッシュの衛兵隊長戦(出身ステージ9)でカニロードの文が
    // 出ていた。ステージのボス本人(enemyTypeIdx一致)のときだけ出す。
    const stageBossIdx = (typeof STAGE_BOSS_TYPE_IDX !== 'undefined') ? STAGE_BOSS_TYPE_IDX[stageNo] : undefined;
    if (labels[stageNo] && (typeof enemyTypeIdx !== 'number' || stageBossIdx === undefined || enemyTypeIdx === stageBossIdx)) {
      window.showToast(labels[stageNo]);
    }
  }
}

/**
 * ボスとの会話演出の前に、プレイヤーをボスから一定距離だけ引き離す。
 * (2026/07/30 追加: エンカウント距離が近いままだと、会話ウィンドウ表示中に
 *  カメラとボスモデルが重なって見づらくなるため)
 * 壁にぶつからない範囲でだけ後退させ、無理な場合はその場にとどまる。
 */
function pushPlayerAwayFromEnemy(enemy: BattleEnemy, distance: number): void {
  if (typeof window.player === 'undefined' || !enemy || !enemy.mesh) return;
  const p = window.player;
  const dx = p.position.x - enemy.mesh.position.x;
  const dz = p.position.z - enemy.mesh.position.z;
  const dist = Math.hypot(dx, dz) || 0.001;
  const dirX = dx / dist;
  const dirZ = dz / dist;
  const targetX = enemy.mesh.position.x + dirX * distance;
  const targetZ = enemy.mesh.position.z + dirZ * distance;
  if (typeof window.collidesWithWalls !== 'function' || !window.collidesWithWalls(targetX, targetZ, 0.4)) {
    p.position.x = targetX;
    p.position.z = targetZ;
    if (typeof p.rotation !== 'undefined') {
      p.rotation.y = Math.atan2(-dirX, -dirZ); // ボスの方を向かせる
    }
  }
}

/**
 * 味方1体の「戦闘中だけの状態」を、すべて元に戻す。(2026/11/21 追加)
 *
 * 以前は、戦闘開始時に「攻撃力ダウン・束縛・会心バフ」だけを戻していた。そのため、ボスの必殺技で付いた
 * 「ぼうぎょ↓」「すばやさ↓」「毒・やけど」や、自分にかけた攻撃・ぼうぎょ・すばやさのバフ、挑発が、
 * 戦闘が終わってもターンが残ったまま、次の戦闘に持ち越されていた(連戦のボスで特に目立つ)。
 * 戦闘中だけの状態を新しく足した時は、ここにも必ず足す(test/test_battle_state_reset.js が見張っている)。
 */
function resetFighterBattleStatus(f: Fighter): void {
  f.defending = false;
  f.bound = false;
  // 2026/12/12 修正(戦闘点検): 足止めの残り回数も戻す。残ると次の戦闘の
  // ねむけ等の足止めがその回数ぶん長引いてしまう。
  f.boundTurns = 0;
  f.atkDebuffMult = 1; f.atkDebuffTurns = 0;
  f.atkBuffMult = 1;   f.atkBuffTurns = 0;
  f.defBuffMult = 1;   f.defBuffTurns = 0;
  f.spdBuffMult = 1;   f.spdBuffTurns = 0;
  f.critBuffPct = 0;   f.critBuffTurns = 0;   f.sakuramochiBuffTurns = 0;
  f.dotTurns = 0; f.dotPctPerTurn = 0; f.dotLabel = undefined; f.dotColorVar = undefined;
  f.tauntTurns = 0;
  // 2026/12/03 追加(da): こんらん・おこり・にらみも戦闘が終わったら消す。
  f.confuseTurns = 0;
  f.angerTurns = 0; f.angerAtkMult = 1.3;
  // 2026/12/25 修正(周AU): にらみ・きぜつ・ねばりも戦闘終了で消す
  // (敵側リセットにはあり味方側にだけ無かった。次の戦闘へ残りを持ち越さない)。
  (f as any).glareTurns = 0; (f as any).stunTurns = 0; (f as any).boundSticky = false;
  // 2026/12/11 追加(キャラ強さ調整): 反撃の構え・かばう・ため攻撃も戦闘が終わったら消す。
  f.counterStanceTurns = 0; f.counterMult = 0.7; f.counterUsedThisRound = false; f.coverCounterActionId = undefined;
  f.coverTurns = 0; f.coverMult = 0.7;
  f.chargingSkill = null; f.chargeTargetRef = null;
  // 2026/12/04 追加(eb): 腐敗(仮死状態)も戦闘が終わったら消す。
  (f as any).rotting = false;
  (f as any).coconutTaken = false;
  (f as any).coconutReturnedThisRound = false;
}
window.resetFighterBattleStatus = resetFighterBattleStatus;

/**
 * 敵1体の「戦闘中だけの状態」を、すべて元に戻す。(2026/12/04 追加・段階4 C-2)
 *
 * 以前は同じ内容が actuallyStartBattle の中に直接書かれていて、光復活(performEnemyActionCore)と
 * 菌王の形態変化(maybeTransformKinKingForm)のリセットは「開始時リセットにそろえる」と
 * コメントだけして手で写していたため、漏れる項目が箇所ごとにバラバラだった
 * (復活側: angerAtkMult・summonCount・cloneCount・isPhase2・phase2DialogueShown、
 *  形態変化側: angerAtkMult)。
 * 敵の戦闘中だけの状態を新しく足した時は、ここにも必ず足すこと
 * (test/test_battle_reset_consolidation.js が見張っている)。
 * HP・最大HP・種族・出現時の印(値引きシール/召喚個体/分身など)には触らない。
 */
function resetEnemyBattleStatus(e: BattleEnemy): void {
  e.atkDebuffMult = 1; e.atkDebuffTurns = 0; e.bound = false; e.confuseTurns = 0; e.angerTurns = 0; e.angerAtkMult = 1.3; e.glareTurns = 0; e.summonCount = 0; e.cloneCount = 0;
  // 自己強化(攻撃・防御・すばやさ・会心)・継続ダメージ・気絶も戻す(2026/12/03 小バグB9で開始時リセットへ追加された項目)。
  e.atkBuffMult = 1; e.atkBuffTurns = 0; e.defBuffMult = 1; e.defBuffTurns = 0; e.spdBuffMult = 1; e.spdBuffTurns = 0; e.critBuffPct = 0; e.critBuffTurns = 0; e.dotTurns = 0; e.dotPctPerTurn = 0; e.dotLabel = undefined; e.dotColorVar = undefined; e.stunTurns = 0;
  // 必殺技の「ため」・クールダウン・撃破済み・第2形態も戻す(2026/12/03 第1周QAで開始時リセットへ追加された項目)。
  // 敵オブジェクトを使い回す経路では、ためた必殺技が次の戦闘の初手で出たり、撃破済みフラグで
  // 報酬・勝利処理が走らず戦闘が止まったりする。ふつうは新しい敵なので何も変わらない。
  e.ultimateCharged = false; e.ultimateCooldown = 0; (e as any).defeatHandled = false; e.isPhase2 = false; (e as any).phase2DialogueShown = false;
  // 2026/12/06 追加(宝箱見直し Phase 3): もちもちお守りの「ねばり」フラグも戻す
  (e as any).boundSticky = false;
  // 2026/12/11 追加(キャラ強さ調整): 足止めの残り回数も戻す
  (e as any).boundTurns = 0;
  // 2026/12/08 追加(アリーナ作り直しC): 挑発(アリーナ敵のtaunt技)も戦闘中だけの状態。
  // アリーナ敵のMP(arenaMp)は戦闘開始時に最大値で作られるため、ここでは触らない。
  (e as any).tauntTurns = 0;
  // 2026/12/11 追加(キャラ強さ調整): アリーナ敵の反撃の構え・かばう・ためも戻す
  (e as any).counterStanceTurns = 0; (e as any).counterMult = 0.7; (e as any).counterUsedThisRound = false; (e as any).coverCounterActionId = undefined;
  (e as any).coverTurns = 0; (e as any).coverMult = 0.7; (e as any).chargingSkill = null;
  // 2026/12/15 追加(夜間バグ探し第2周・予防): 龍/裏ボス固有状態も戻す。
  // 敵オブジェクトを使い回す経路で覚醒・クールダウンが次の戦闘へ残らないように。
  (e as any).dragonState = undefined; (e as any).dragonAwakened = false; (e as any).bossTurnBlocked = false;
  (e as any).coconutTakeoverPending = false; (e as any).coconutTakeoverUses = 0;
  (e as any).coconutTakeoverCooldownRounds = 0; (e as any).coconutTakeoverCooldownFresh = false;
  (e as any).coconutTakeoverTarget = null; (e as any).coconutShell = null;
}
window.resetEnemyBattleStatus = resetEnemyBattleStatus;

/* ---------------------------------------------------------
   演出: トレーナー戦の開始演出 (2026/12/07 追加)
   トレーナー戦(isTrainerBattle)が始まるときだけ、トレーナーの
   アイコンと名前、大きな「バトル！」を全画面に短く出してから
   戦闘画面を見せる。アイコンはフィールドのトレーナーと同じ
   3Dモデル(buildTrainerModel)を getPortraitIconUrl で撮影した
   ものを使う(新規素材なし)。表示中はタップで短縮でき、
   時間切れでも必ず消える(世代カウンタ+強制非表示タイマー)。
   戦闘の中身(編成・数値・報酬)には触らない純粋な見せ方だけの演出。
--------------------------------------------------------- */
const TRAINER_INTRO_SHOW_MS = 1400;
const TRAINER_INTRO_FORCE_HIDE_MS = 3000;
const TRAINER_INTRO_TAP_GUARD_MS = 250;
let trainerIntroGeneration = 0;
let trainerIntroShownAt = 0;
let trainerIntroTimers: number[] = [];

/** トレーナー戦の開始演出を出すべき戦闘か(通常・ボス・海の敵船・PvPでは出さない) */
function shouldShowTrainerBattleIntro(enemy: any): boolean {
  return !!(enemy && enemy.isTrainerBattle);
}

/** トレーナーのアイコン画像(dataURL)。撮影できない環境では空文字(色の円だけになる) */
function getTrainerIntroIconUrl(enemy: any): string {
  try {
    if (typeof window.getPortraitIconUrl !== 'function'
      || typeof (window as any).buildTrainerModel !== 'function') return '';
    const gender = (enemy && enemy.trainerGender === 'girl') ? 'girl' : 'boy';
    const paletteName = (enemy && typeof enemy.trainerPalette === 'string') ? enemy.trainerPalette : 'blue';
    const palettes = (window as any).TRAINER_PALETTES || {};
    const palette = palettes[paletteName] || palettes.blue;
    const url = window.getPortraitIconUrl(
      `maze-trainer-${gender}-${paletteName}`,
      () => (window as any).buildTrainerModel({ gender, palette }),
    );
    return url || '';
  } catch (e) { return ''; }
}

/** 帯と光の色に使うトレーナーの服の色(CSSカラー文字列) */
function trainerIntroPaletteColor(enemy: any): string {
  const palettes = (typeof window !== 'undefined' && (window as any).TRAINER_PALETTES) || {};
  const name = (enemy && typeof enemy.trainerPalette === 'string') ? enemy.trainerPalette : 'blue';
  const p = palettes[name] || palettes.blue;
  const jacket = (p && typeof p.jacket === 'number') ? p.jacket : 0x2f6fd0;
  return '#' + jacket.toString(16).padStart(6, '0');
}

function clearTrainerIntroTimers(): void {
  trainerIntroTimers.forEach(id => clearTimeout(id));
  trainerIntroTimers = [];
}

/** 演出を即座に消す(戦闘開始時のリセット・強制非表示用) */
function hideTrainerBattleIntro(): void {
  trainerIntroGeneration++;
  clearTrainerIntroTimers();
  const el = document.getElementById('trainer-battle-intro');
  if (el) el.classList.remove('show', 'leaving');
}

/** 演出をふわっと消す(時間切れ・タップ短縮用) */
function dismissTrainerBattleIntro(): void {
  const el = document.getElementById('trainer-battle-intro');
  if (!el || !el.classList.contains('show') || el.classList.contains('leaving')) return;
  const gen = trainerIntroGeneration;
  el.classList.add('leaving');
  // loop36: 消え際200msだけ実時間で、縦持ちに回すとフェードがゲート裏で
  // 終わり横復帰時には登場演出が消えていた(表示時間loop27の横展開漏れ)。
  trainerIntroTimers.push(portraitHeldTimeout(() => {
    if (gen !== trainerIntroGeneration) return;
    el.classList.remove('show', 'leaving');
  }, 200));
}

// 2026/12/10 追加(音): トレーナーの勝利の声を性別で選ぶ(効果音ラボ声素材のキャラ帰属で判定)
function trainerWinVoiceName(enemy: any): string {
  const girl = !!(enemy && enemy.trainerGender === 'girl');
  if (girl) return 'vGirlWin';
  const keyLen = ((enemy && enemy.trainerKey) || '').length;
  return keyLen % 2 === 0 ? 'vBoyWin1' : 'vBoyWin2';
}

function showTrainerBattleIntro(enemy: any): void {
  const el = document.getElementById('trainer-battle-intro');
  if (!el) return;
  hideTrainerBattleIntro(); // 前回の残りを消して世代を進める
  const gen = trainerIntroGeneration;
  const artEl = document.getElementById('trainer-battle-intro-art');
  const nameEl = document.getElementById('trainer-battle-intro-name');
  el.style.setProperty('--trainer-color', trainerIntroPaletteColor(enemy));
  const iconUrl = getTrainerIntroIconUrl(enemy);
  if (artEl) artEl.style.backgroundImage = iconUrl ? `url(${iconUrl})` : 'none';
  if (nameEl) nameEl.textContent = `トレーナーの${(enemy && enemy.trainerName) || ''}`;
  trainerIntroShownAt = performance.now();
  el.classList.remove('leaving');
  void el.offsetWidth; // reflow でアニメーションを再スタートさせる
  el.classList.add('show');
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.fanfare === 'function') window.SFX.fanfare();
  // 2026/12/08 追加(音): トレーナーのあいさつの声 (性別で2種を回す、効果音ラボ声素材)
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.voice === 'function') {
    const girl = !!(enemy && enemy.trainerGender === 'girl');
    const alt = ((enemy && enemy.trainerKey) || '').length % 2 === 1;
    window.SFX.voice(girl ? (alt ? 'vGreetGirl2' : 'vGreetGirl') : (alt ? 'vGreetBoy2' : 'vGreetBoy'));
  }
  // loop27: 縦持ちゲート裏で表示時間が消費され、横に戻したときには
  // 登場演出が終わっていた。見せる時間は横向きの時間で数える。
  trainerIntroTimers.push(portraitHeldTimeout(() => {
    if (gen === trainerIntroGeneration) dismissTrainerBattleIntro();
  }, TRAINER_INTRO_SHOW_MS));
  // 保険: 何があってもこの時間で必ず消す(画面遷移と重なっても固まらない)
  trainerIntroTimers.push(portraitHeldTimeout(() => {
    if (gen === trainerIntroGeneration) hideTrainerBattleIntro();
  }, TRAINER_INTRO_FORCE_HIDE_MS));
}

function isTrainerBattleIntroVisible(): boolean {
  const el = document.getElementById('trainer-battle-intro');
  return !!(el && el.classList.contains('show'));
}

// タップで短縮。表示直後のタップ(会話送りの名残など)で即消えないよう少しだけ待つ
(function bindTrainerIntroTapSkip(): void {
  const el = document.getElementById('trainer-battle-intro');
  if (!el) return;
  el.addEventListener('pointerdown', () => {
    if (!el.classList.contains('show')) return;
    if (performance.now() - trainerIntroShownAt < TRAINER_INTRO_TAP_GUARD_MS) return;
    dismissTrainerBattleIntro();
  });
})();

window.shouldShowTrainerBattleIntro = shouldShowTrainerBattleIntro;
window.showTrainerBattleIntro = showTrainerBattleIntro;
window.dismissTrainerBattleIntro = dismissTrainerBattleIntro;
window.hideTrainerBattleIntro = hideTrainerBattleIntro;
window.isTrainerBattleIntroVisible = isTrainerBattleIntroVisible;

/**
 * ボス登場カード (2026/12/18 追加、ユーザー要望)。
 * ボスとの会話が終わって戦闘が始まる直前に、名前を大きく叩きつけたあと
 * 肩書き→一言の順に出す魅せる画面。選ぶ画面(コマンド選択)には
 * 機能を足さず、カードが終わってからラウンドを始める。
 * 再戦時は短くし、初回・再戦ともタップやキーで飛ばせる。
 * 動きを減らす設定(reduced-motion / 画面のゆれ「なし」)では
 * 画面全体のゆれや大きなフラッシュを止め、表示自体は残す。
 * 数値・判定・報酬・解放条件・セーブ形式・攻撃時間・当たる瞬間は変えない。
 */
const BOSS_INTRO_CARD_SHOW_MS = 2500; // 初回: 名前→肩書き→一言を順に見せる
const BOSS_INTRO_CARD_SHORT_MS = 1300; // 再戦: 間隔を詰めて短く
const BOSS_INTRO_CARD_SKIP_GUARD_MS = 300; // 会話送りの名残で即飛ばないための猶予
let bossIntroCardGeneration = 0;
let bossIntroCardShownAt = 0;
let bossIntroCardFinish: (() => void) | null = null;

function bossIntroCardReducedMotion(): boolean {
  try {
    if (typeof matchMedia !== 'undefined'
      && matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  } catch (e) { /* 判定できなければ通常表示 */ }
  // 画面のゆれ設定が「なし」のときも、叩きつけのゆれ・フラッシュは止める
  return typeof window.getScreenShakeScale === 'function' && window.getScreenShakeScale() <= 0;
}

/** カードを即座に消す(戦闘開始時のリセット・強制非表示用)。続きは呼ばない */
function hideBossIntroCard(): void {
  bossIntroCardGeneration++;
  bossIntroCardFinish = null;
  const el = document.getElementById('boss-intro-card');
  if (el) el.classList.remove('show', 'leaving', 'short', 'reduced', 'no-face');
}

/**
 * 登場カードを出して、終わったら onDone を一度だけ呼ぶ。
 * 要素が無い環境(抽出テスト等)では何も出さずにすぐ onDone を呼ぶ。
 */
function showBossIntroCard(
  card: { name: string; title: string; quote: string; iconUrl?: string },
  opts: { short?: boolean },
  onDone: () => void,
): void {
  const el = document.getElementById('boss-intro-card');
  if (!el || !card || !card.name) { onDone(); return; }
  hideBossIntroCard(); // 前回の残りを消して世代を進める
  const gen = bossIntroCardGeneration;
  const reduced = bossIntroCardReducedMotion();
  const nameEl = document.getElementById('boss-intro-card-name');
  const titleEl = document.getElementById('boss-intro-card-title');
  const quoteEl = document.getElementById('boss-intro-card-quote');
  if (nameEl) nameEl.textContent = card.name;
  if (titleEl) titleEl.textContent = card.title || '';
  if (quoteEl) quoteEl.textContent = card.quote ? `「${card.quote}」` : '';
  const faceImgEl = document.getElementById('boss-intro-card-face-img') as HTMLImageElement | null;
  const hasFace = !!(card.iconUrl && faceImgEl);
  if (faceImgEl) {
    if (hasFace) { faceImgEl.src = card.iconUrl as string; faceImgEl.alt = card.name; }
    else { faceImgEl.removeAttribute('src'); faceImgEl.alt = ''; }
  }
  el.classList.toggle('no-face', !hasFace);
  el.classList.toggle('short', !!opts.short);
  el.classList.toggle('reduced', reduced);
  bossIntroCardShownAt = performance.now();
  el.classList.remove('leaving');
  void el.offsetWidth; // reflow でアニメーションを再スタートさせる
  el.classList.add('show');
  let finished = false;
  const finish = () => {
    if (finished || gen !== bossIntroCardGeneration) return;
    finished = true;
    bossIntroCardFinish = null;
    el.classList.add('leaving');
    portraitHeldTimeout(() => {
      if (gen !== bossIntroCardGeneration) return;
      el.classList.remove('show', 'leaving', 'short', 'reduced', 'no-face');
    }, 200);
    onDone();
  };
  bossIntroCardFinish = finish;
  if (!reduced) {
    // 名前が叩きつけられる瞬間に、重い一撃の音と小さなゆれ・フラッシュ。
    // ゆれとフラッシュはそれぞれの設定(getScreenShakeScale/getFlashScale)に連動する。
    portraitHeldTimeout(() => {
      if (gen !== bossIntroCardGeneration || finished) return;
      if (typeof window.SFX !== 'undefined' && typeof window.SFX.hitBig === 'function') window.SFX.hitBig();
      if (typeof (window as any).triggerCameraShake === 'function') (window as any).triggerCameraShake(0.12);
      if (typeof window.triggerBattleFlash === 'function') window.triggerBattleFlash('#e8a34c', 0.16);
    }, 320);
  }
  // 見せる時間は縦持ちゲート・タブ非表示の裏では消費しない
  portraitHeldTimeout(finish, opts.short ? BOSS_INTRO_CARD_SHORT_MS : BOSS_INTRO_CARD_SHOW_MS);
  // 保険: 何があってもこの時間で必ず終わらせる(戦闘開始を止めない)
  portraitHeldTimeout(finish, (opts.short ? BOSS_INTRO_CARD_SHORT_MS : BOSS_INTRO_CARD_SHOW_MS) + 4000);
}

/** タップやキーで飛ばす。表示直後の入力(会話送りの名残)では飛ばさない */
function skipBossIntroCard(): void {
  const el = document.getElementById('boss-intro-card');
  if (!el || !el.classList.contains('show')) return;
  if (performance.now() - bossIntroCardShownAt < BOSS_INTRO_CARD_SKIP_GUARD_MS) return;
  if (bossIntroCardFinish) bossIntroCardFinish();
}
(function bindBossIntroCardSkip(): void {
  const el = document.getElementById('boss-intro-card');
  if (el) el.addEventListener('pointerdown', skipBossIntroCard);
  // 2026/12/26修正(周CQ): 決定キー長押しの keydown repeat では飛ばさない。
  // 会話送りで押しっぱなしのままカードが出ると、300msの猶予を過ぎた
  // repeat が名前・肩書き・一言を勝手に飛ばしていた。押し直しだけ受ける。
  document.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.repeat) return;
    skipBossIntroCard();
  });
})();

function isBossIntroCardVisible(): boolean {
  const el = document.getElementById('boss-intro-card');
  return !!(el && el.classList.contains('show'));
}
window.showBossIntroCard = showBossIntroCard;
window.hideBossIntroCard = hideBossIntroCard;
window.isBossIntroCardVisible = isBossIntroCardVisible;

// プレイ計測（メインステージの挑戦・勝利・全滅の集計。個人は特定しない）
function reportStageTelemetry(event: string): void {
  try {
    const stage = (typeof currentStageNo === 'number') ? currentStageNo : null;
    if (!stage || stage < 1 || stage > 17) return;
    const cs = (window as any).CloudSave;
    if (cs && typeof cs.telemetry === 'function') cs.telemetry(stage, event);
  } catch (err) { /* 計測の失敗は無視する */ }
}
(window as any).reportStageTelemetry = reportStageTelemetry;

function actuallyStartBattle(enemy: BattleEnemy, deferRoundStart: boolean = false): void {
  // 周S: NPCのそばで戦闘が始まると「話す」/村の案内ヒントが戦闘画面に残っていた
  if (typeof updateVillagerHint === 'function') updateVillagerHint(false);
  const villageHintEl = document.getElementById('village-town-hint');
  if (villageHintEl) { villageHintEl.style.opacity = '0'; villageHintEl.style.pointerEvents = 'none'; }
  battleRetireInProgress = false; // 2026/12/09 追加(戦闘リタイア): 前の戦闘のリタイア状態を持ち越さない
  arenaBattleHalted = false; // 2026/12/16 修正(loop6): 前のアリーナ確定停止を持ち越さない
  // 2026/12/04 追加(全面点検): フィールドの近接確認ダイアログ(ボスゲート/いやしのいずみ/
  // 学びの回廊/偽の出口など)を開いた直後に敵と接触すると、確認が開いたまま戦闘が始まる
  // 競合があった(近接判定→エンカウントが同じフレームで両方発火する、または戦闘開始の
  // ローディングを挟む数フレームの間に近接判定が開く)。
  // animate() は確認表示中を「操作停止」分岐として扱うため、戦闘中もその分岐に入り続け、
  // 戦闘用の仮想時計(battleNow)が止まって、連携攻撃などの演出が永遠に終わらなくなる。
  // 確認パネルが戦闘画面の上に残って押せてしまうのもおかしい。
  // ここは全ての戦闘の入口(通常・ボス・トレーナー等)が通るので、確認が開いていたら
  // コールバックを呼ばずに閉じ、各プロンプトの promptOpen を戻しておく
  // (戦闘後に近づき直せば、どのプロンプトも再び聞かれる)。
  if (typeof window.closeConfirmDialog === 'function' && (window as any).confirmDialogOpen) {
    window.closeConfirmDialog();
  }
  // 2026/12/09 修正(実機報告: ゲートの確認が戦闘後に再表示されない):
  // startBattle の冒頭で closeAllVisibleOverlays が先に確認ダイアログを閉じるため、
  // 上の分岐(confirmDialogOpen のときだけ promptOpen を戻す)を通らなくなり、
  // promptOpen が true のまま残ってゲート等が二度と聞かれなくなっていた。
  // promptOpen のリセットはダイアログの開閉状態によらず必ず行う
  // (開いていないプロンプトの promptOpen は元々 false なので無害)。
  if (typeof bossGate !== 'undefined' && bossGate) (bossGate as any).promptOpen = false;
  if (typeof pendingHealSpot !== 'undefined' && pendingHealSpot) (pendingHealSpot as any).promptOpen = false;
  if (typeof corridorEntrances !== 'undefined' && Array.isArray(corridorEntrances)) {
    corridorEntrances.forEach((c: any) => { if (c) c.promptOpen = false; });
  }
  if (typeof fakeExits !== 'undefined' && Array.isArray(fakeExits)) {
    fakeExits.forEach((f: any) => { if (f) f.promptOpen = false; });
  }
  if (typeof candyHouses !== 'undefined' && Array.isArray(candyHouses)) {
    candyHouses.forEach((h: any) => { if (h) h.promptOpen = false; });
  }
  if (typeof mysteryElders !== 'undefined' && Array.isArray(mysteryElders)) {
    mysteryElders.forEach((e: any) => { if (e) e.promptOpen = false; });
  }
  // 前の敗北演出の遅延処理と表示を、新しい戦闘へ持ち越さない。
  if (gameOverReturnTimeout !== null) cancelGameOverReturn();
  hideGameOverOverlay();
  if (!(enemy as any).isArenaBattle && !(enemy as any).arenaParty && !(enemy as any).isBossRush) reportStageTelemetry('attempt');
  // 前の戦闘に属するタイマー・演出を切り替え、古いコールバックの残留を防ぐ。
  (window as any).beginGameRuntimeScope?.('battle');
  // 2026/12/03 追加(編成ボーナス): この戦闘に適用する編成ボーナスを、今の編成から確定させる。
  // 対戦は別の開始経路(pvp-battle.ts)なので、ここを通らず適用されない。
  // 2026/12/08 追加(協力戦闘統合): 協力戦闘はホスト解決の数値が正なので、
  // 編成ボーナスは確定させない(実パーティ側の状態も汚さない)。
  if (!(enemy as any).isCoopBattle && typeof window.beginPartyFormationBonus === 'function') window.beginPartyFormationBonus();
  // 前の戦闘から残った説明パネルや遮断レイヤーを状態遷移の起点で確実に閉じる。
  closeBattleMenu();
  if (typeof window.clearBattleTransientEffects === 'function') window.clearBattleTransientEffects();
  if (typeof window.resetBattleCameraState === 'function') window.resetBattleCameraState();
  // 戦闘ログはその戦闘の振り返り用。前の戦闘の履歴を次へ持ち越さない。
  battleCurrentActionActor = '';
  setBattleActionStatus('');
  // 2026/07/31 修正(バグ): 技を発動中に戦闘が終了すると、まれに演出のカメラロックや
  // バナー表示がリセットされないまま残ってしまい、次の戦闘に入った瞬間に
  // 前の技の演出(カメラの寄り・バナー・光条バースト)が一瞬映ってしまうことがあった。
  // 原因を1つずつ潰すより、戦闘開始時に演出系の状態を必ずクリーンな状態へ戻す方が確実なため、
  // ここでまとめてリセットする。
  battleActionVariant      = 'default';
  battleCameraActionLocked = false;
  skillFocusCasterModel    = null;
  const skillBannerEl = document.getElementById('skill-banner');
  const skillBurstEl  = document.getElementById('skill-burst');
  const skillCutinEl  = document.getElementById('skill-cutin');
  const damagePopupContainer = document.getElementById('damage-popup-container');
  if (skillBannerEl) skillBannerEl.classList.remove('show');
  if (skillBurstEl)  skillBurstEl.classList.remove('show');
  // 2026/12/02 追加(戦闘の刷新B): 前の戦闘の結果テキストも残さない
  hideBattleResultCentered();
  // 2026/11/26 追加: 前の戦闘のステージクリアバナー(2.6秒のCSSアニメ)が次の戦闘に重ならないようにする
  document.getElementById('stage-clear-banner')?.classList.remove('show');
  // 2026/09/11 修正(バグ): 必殺技カットイン(#skill-cutin)は2026/09に追加された演出だが、
  // このリセット処理はそれより前(2026/07/31)に書かれたため対象に含まれておらず、
  // skill-banner/skill-burstと同じ「前の戦闘の演出が残る」不具合がskill-cutinにも
  // そのまま起きていた(戦闘開始直後にバー・アイコン枠だけが一瞬/居座って見える)。
  if (skillCutinEl) skillCutinEl.classList.remove('show', 'big', 'boss', 'phase2');
  document.getElementById('battle-overlay')?.classList.remove('cutin-showing');
  // 2026/12/07 追加: トレーナー戦の開始演出も前の戦闘から残さない
  hideTrainerBattleIntro();
  // 2026/12/18 追加: ボス登場カードも前の戦闘から残さない
  hideBossIntroCard();
  if (damagePopupContainer) damagePopupContainer.innerHTML = ''; // 表示待ちのダメージ数値も持ち越さない
  // ステージ4・9はボス戦だけ、タケオが一時的にゲスト参戦する
  // (2026/07/28 追加、2026/08/06 修正: ステージ9のカニロード戦にも対応)
  // ステージ1は「クリアするまでずっと同行している」設定のため、ボス戦に限らず全戦闘に参戦させる
  // (2026/08/14 修正: 以前はステージ1もボス戦限定になっていて、道中の雑魚戦にタケオが
  //  いないのは同行設定と矛盾していた。stage1BossVictoryで離脱するので、そのフラグが立つまでを対象にする)
  // 2026/08/14 追加: 既に(釣りで)恒久的な仲間になっている場合は、party側に本人がいるので
  // ゲスト枠には出さない(二重に出てしまうのを防止)
  // 2026/12/25修正(周BO): 加入フラグだけ欠けた旧セーブでは、パーティ/ボックスに
  // いる正式加入タケオとゲストが重なっていた。桜餅(周AO)と同じく実在も見る。
  const takeoAlreadyPermanent = (typeof takeoRecruited !== 'undefined' && takeoRecruited)
    || (typeof window.party !== 'undefined' && window.party.some((f: Fighter) => f.isTakeoAlly))
    || (typeof window.box !== 'undefined' && Array.isArray(window.box) && window.box.some((f: Fighter) => f.isTakeoAlly));
  const takeoStillTaggingAlongStage1 = currentStageNo === 1 && !takeoAlreadyPermanent &&
    !(typeof window.storyFlags !== 'undefined' && window.storyFlags.seenBossVictory_stage1);
  // 2026/10/20 修正: ストーリー上タケオがいない時にも参戦していた。
  //  ・ステージ4のボス: 「呪いの後日談」(seenTakeoCurseAftermath)でタケオが島を離れたあとに再戦すると出ていた。
  //  ・ステージ9のボス: カニロード撃破の会話で「島には戻れそうにない」と去ったあとに再戦すると出ていた。
  //  初めて挑む=ストーリー上タケオが同行している間だけ、ゲスト参戦させる。
  // 2026/12/10 変更: ステージ12はマロンライダー戦に支援役として参戦するようになった(下記)。
  const storyFlagsNow: any = (typeof window.storyFlags !== 'undefined') ? window.storyFlags : {};
  const takeoWithPartyInStory = (stageNo: number | null | undefined): boolean =>
    isTakeoStoryGuestAllowed(stageNo, storyFlagsNow);
  // 2026/12/03 追加(da): ムキムキマン挑戦は1対1。タケオ・桜餅のゲスト参戦はしない。
  const isMukimukiChallenge = (typeof isMukimukimanChallengeActive === 'function' && isMukimukimanChallengeActive());
  // 2026/12/10 追加(ユーザー決定): ステージ12のボス戦は、タケオを蝕んでいた気配の正体との
  // 戦いのため、タケオが支援役として参戦する(おべんとう回復+とくぎ+通常攻撃)。
  // 2026/12/11 変更(ユーザー決定): 参戦するのは初回(ステージ12未クリア)の戦いだけ。
  // クリア後の再戦では参戦しない(判定は isStage12TakeoGuestAllowed)。
  // ボスラッシュ・協力・アリーナ・無限の島のボス戦にも出さない。
  const stage12ClearedNow = typeof isStageCleared === 'function' && isStageCleared(12);
  const isStage12BossWithTakeo = isStage12TakeoGuestAllowed(enemy, currentStageNo, storyFlagsNow, stage12ClearedNow, takeoAlreadyPermanent);
  // 2026/12/11 追加(同系統確認): ボスラッシュ・協力・アリーナ・無限の島では、
  // ステージ4・9のボス戦でもタケオのゲスト参戦を出さない。
  const guestExcludedBattle = !!(enemy as any).isBossRush || !!(enemy as any).isCoopBattle
    || !!(enemy as any).isArenaBattle || !!(enemy as any).isInfiniteBoss;
  if (typeof window.buildTakeoGuestFighter === 'function' && !isMukimukiChallenge && !guestExcludedBattle &&
      ((enemy.isBoss && (currentStageNo === 4 || currentStageNo === 9) && !takeoAlreadyPermanent && takeoWithPartyInStory(currentStageNo)) || takeoStillTaggingAlongStage1 || isStage12BossWithTakeo)) {
    takeoGuestActive = true;
    takeoFighter = (window.buildTakeoGuestFighter as (opts?: { support?: boolean }) => Fighter)({ support: isStage12BossWithTakeo });
  } else {
    takeoGuestActive = false;
  }
  // ステージ13では桜餅本人を操作可能なゲストとして必ず戦闘に参加させる。
  // ボス撃破後に正式加入させるため、パーティ満員でもこの章では一時枠を使う。
  // 2026/12/25修正(周AO): 正式加入後にボックスへ預けた桜餅を見落とし、
  // ステージ13再戦でゲストの桜餅が重なって参戦していた。ボックスも見る
  // (recruitSweetPotatoPermanently の二重加入防止と同じ数え方)。
  const sweetPotatoAlreadyPermanent = (typeof window.party !== 'undefined' && window.party.some((f: Fighter) => f.isSweetPotatoAlly))
    || (typeof window.box !== 'undefined' && Array.isArray(window.box) && window.box.some((f: Fighter) => f.isSweetPotatoAlly));
  // 2026/12/25修正(周BO): タケオと同じく、ボスラッシュ・協力・アリーナ・
  // 無限の島では桜餅ゲストも出さない(ボスラッシュは originStage=13 になり得る)。
  if (!isMukimukiChallenge && !guestExcludedBattle && currentStageNo === 13 && !sweetPotatoAlreadyPermanent && typeof window.buildSweetPotatoGuestFighter === 'function') {
    sweetPotatoGuestActive = true;
    sweetPotatoFighter = window.buildSweetPotatoGuestFighter();
    if (typeof window.markMonsterDiscovered === 'function') window.markMonsterDiscovered('桜餅');
  } else {
    sweetPotatoGuestActive = false;
    sweetPotatoFighter = null;
  }
  const group = (typeof window.buildEncounterGroup === 'function') ? window.buildEncounterGroup(enemy) : [enemy];
  // 2026/08/04 追加: 出会っただけでも図鑑にシルエット登録する(17シート No.2)
  // 2026/12/08 追加(協力戦闘統合): 協力ボス・しもべは図鑑の種族ではないので登録しない。
  // 2026/12/08 追加(アリーナ作り直しC): アリーナの相手は他プレイヤーの仲間なので、
  // 出会っただけでは図鑑に登録しない(名前も相手の個体名のため)。
  if (typeof window.markMonsterDiscovered === 'function') {
    group.forEach((e: BattleEnemy) => { if (!(e as any).isCoopBattle && !(e as any).isArenaBattle) window.markMonsterDiscovered(e.type.name); });
  }
  // 2026/09/11 追加: 「魔法のフォーク」の1バトルあたりの残り使用回数(2回)。
  // 2026/12/04 追加(eb): faintedEnemies = 光復活の対象プール。たおれたザコをここへ控えておく
  // (battleState.enemies からは従来どおり即座に外れる。戦闘が終われば battleState ごと破棄される)。
  battleState = { enemies: group, targetIdx: 0, isLockedOn: true, forkUsesRemaining: 2, faintedEnemies: [] }; // 2026/12/10 修正: 対象は選んだ時点で固定される仕様のため、戦闘開始直後から先頭の敵が固定対象。「ロック中」表示と固定対象を一致させるためロック状態で始める
  // 2026/12/09 追加(ボスラッシュ20連戦): 「○戦目 / 20」表示を戦闘開始で出す
  if (typeof (window as any).updateBossRushIndicator === 'function') (window as any).updateBossRushIndicator();
  window.battleState = battleState; // 2026/09/01 追加: window.battleStateが読み込み時のnullで
  // 2026/12/16 追加: 食中毒発動中の通常戦闘は3ターン制限付きで始める。
  // 協力・アリーナは持ち込まれないため付けない(PvPは別系統)。
  const carryRounds = (typeof (window as any).getFoodPoisonCarryRounds === 'function')
    ? (window as any).getFoodPoisonCarryRounds() : null;
  battleState.foodPoisonRoundsLeft = (!isCoopBattle() && !isArenaBattle()
    && typeof (window as any).isFoodPoisonActive === 'function' && (window as any).isFoodPoisonActive())
    ? (typeof carryRounds === 'number' && carryRounds > 0 ? carryRounds
      : ((typeof FOOD_POISON_BATTLE_ROUNDS === 'number') ? FOOD_POISON_BATTLE_ROUNDS : 3))
    : null;
  syncFoodPoisonBattleBadge();
  // 2026/12/04 追加(海賊ステージ作り替え): 難破船101の周回ランク用に、戦闘開始時の
  // パーティHPを控える(対象外の戦闘では何もしない。maze-stage14-16.ts 側で判定)。
  if (typeof (window as any).ship101TrackBattleStart === 'function') (window as any).ship101TrackBattleStart();
  // 2026/12/02 追加(技ログ): 戦闘の集計をここから始める。OFFなら何もしない。
  if (typeof window !== 'undefined' && typeof window.skillLogBattleStart === 'function') window.skillLogBattleStart(enemy);
  // 固定されたまま更新されず、maze-generate.ts側の「戦闘中は他の操作をブロックする」ガードが
  // 常にすり抜けてしまっていたバグの修正(allyModels/dialogueOpenと同じ再同期パターンに揃える)
  flushPendingRecruits(); // 2026/10/13 追加: 万一前の戦闘の保留が残っていても取りこぼさない
  discardPendingActions(); // 2026/10/13 修正: 前の戦闘のキューが残っていたら、消費済みアイテムを返してから空にする
  window.lastBattleRewardExp = 0;   // 2026/10/13 追加: リザルト用の獲得量は戦闘ごとに0から足し合わせる
  window.lastBattleRewardCoins = 0;
  (window as any).expBoostConsumedKind = null; // 2026/12/24追加(周M): けいけんブースト消費は戦闘ごとに1回
  bossReturnScheduled = false;
  // 栄養総攻撃の有効属性は戦闘をまたいでステージ中は維持する。
  // ステージ終了(openIslandOverlay)でだけリセットする。
  // 「つよくなった！」演出画面用の集計を、新しい戦闘のたびにリセットする (2026/08/03 追加)
  if (typeof levelUpResultsQueue !== 'undefined') levelUpResultsQueue = [];
  // 図鑑新規登録演出のキューも同様に新しい戦闘のたびリセットする (2026/08/06 追加)
  if (typeof pendingDexNewRegistrations !== 'undefined') pendingDexNewRegistrations = [];
  // 2026/12/06 追加(宝箱見直し Phase 3): 戦闘ドロップの表示行も同様にリセットする
  if (typeof pendingBattleDrops !== 'undefined') pendingBattleDrops.length = 0;
  // 2026/12/07 変更(豆知識の表示場所): 捕獲時の豆知識は勝利リザルトではなく
  // 図鑑登録ポップアップ(捕獲の発表画面)で見せる形に戻した。そのため
  // リザルト向けの豆知識の保留は廃止し、代わりに「この戦闘で新しく開いた
  // 設定断片」を後で見分けられるよう、戦闘開始時の解放状態を控える。
  // 対象は味方全員の種族(レベル到達で開く分)と敵の種族(捕獲・倒すで開く分)。
  battleLoreSnapshot = {};
  if (typeof (window as any).snapshotLoreUnlocks === 'function') {
    const snap = (window as any).snapshotLoreUnlocks as (n: string) => boolean[] | null;
    if (typeof window.getAllFighters === 'function') {
      window.getAllFighters().forEach((f: Fighter) => {
        const nm = f && f.typeRef && f.typeRef.name;
        if (nm && !(nm in battleLoreSnapshot)) battleLoreSnapshot[nm] = snap(nm);
      });
    }
    group.forEach((e: any) => {
      const nm = e && e.type && e.type.name;
      if (nm && !(nm in battleLoreSnapshot)) battleLoreSnapshot[nm] = snap(nm);
    });
  }
  if (typeof (window as any).consumeLoreUnlocks === 'function') (window as any).consumeLoreUnlocks();
  // 状態異常・バフのリセット (前回のバトルの束縛・攻撃力低下・ぼうぎょ↓・すばやさ↓・毒・やけどなどを持ち越さない)
  // 2026/12/04 変更(段階4 C-2): 敵側も味方と同じく専用関数(resetEnemyBattleStatus)に集約した。
  // 入口(通常・ボス・トレーナー・ムキムキマン挑戦)はすべて actuallyStartBattle を
  // 通るので、ここで呼べば全入口に行き渡る。対戦だけは別系統(pvp-battle.ts の PvpFighter)で、
  // そちらは pvpStartBattle(online-room.ts) が resetPvpFighterBattleStatus を両チームに呼ぶ。
  if (typeof window.getAllFighters === 'function') {
    window.getAllFighters().forEach(resetFighterBattleStatus);
  }
  group.forEach(resetEnemyBattleStatus);

  // 2026/12/24 修正(リリース前チェック): 衛兵隊長・中ボス旧ボスは isBoss が立たず
  // 「やせいの〜」表示だったが、捕獲案内ではボス扱いのため表示だけ寄せる
  // (isBoss フラグ自体は勝利処理・報酬へ波及するので触らない)。
  const displayAsBoss = !!enemy.isBoss || !!(enemy as any).isOldBossMidboss
    || (!!(enemy as any).isGuardBoss && typeof isBossSpeciesForCapture === 'function' && isBossSpeciesForCapture(enemy));
  const battleTitleEl = document.getElementById('battle-title');
  if (battleTitleEl) {
    // 2026/12/03 追加(df): 迷宮のトレーナー戦は、トレーナーの名前で勝負をしかけてきたと出す
    battleTitleEl.textContent = (enemy as any).isSeaEncounter
      ? ((enemy as any).isBigSeaShip
        ? `でかい船が あらわれた！ ${enemy.type.name} たち`
        : `てき船が あらわれた！ ${enemy.type.name} たち`)
      : (enemy as any).isArenaBattle
      ? `${(enemy as any).arenaOpponentName || 'あいて'}の ${enemy.type.name} があらわれた！`
      : (enemy as any).isTrainerBattle
      ? `トレーナーの${(enemy as any).trainerName || ''}が 勝負を しかけてきた！`
      : displayAsBoss
      ? `ボスが たちふさがった！ ${enemy.type.name}`
      : (group.length > 1
          ? `やせいの ${enemy.type.name} たちが ${group.length}匹 あらわれた！`
          : `やせいの ${enemy.type.name} があらわれた！`);
    // loop39: 消去はCSSアニメーション(3.2秒 forwards)任せで、reduced-motion
    // で静止表示にすると居座る。表示時間(3.2秒・縦持ち/非表示保留)は
    // 変えずにJSでも消す。あわせて、戦闘画面を開いたまま次の戦闘へ入る
    // 経路ではアニメーションが終わった姿勢(透明)のまま文言だけ替わって
    // いたため、開始のたびに明示的に再生し直す。世代で古い消去が
    // 次の戦闘のタイトルを消さないようにする。
    battleTitleEl.style.visibility = '';
    battleTitleEl.style.animation = 'none';
    void battleTitleEl.offsetWidth;
    battleTitleEl.style.animation = '';
    const titleSeq = String(Number(battleTitleEl.dataset.battleTitleSeq || 0) + 1);
    battleTitleEl.dataset.battleTitleSeq = titleSeq;
    const hideTitleIfCurrent = () => {
      if (battleTitleEl.dataset.battleTitleSeq === titleSeq) {
        battleTitleEl.style.visibility = 'hidden';
      }
    };
    portraitHeldTimeout(hideTitleIfCurrent, 3200);
  }
  const enemyNameEl = document.getElementById('enemy-name');
  if (enemyNameEl && enemy.type) {
    enemyNameEl.textContent =
      enemy.type.name + (displayAsBoss && !(enemy as any).isArenaBattle && !(enemy as any).isCoopBattle ? '（ボス）' : '');
  }
  log('戦闘開始！');
  // 2026/12/11 追加(ボス捕獲の案内): ボス捕獲の可否を戦闘開始時に知らせる。
  // 初回のボス戦では捕獲できないこと、再戦では捕獲できることを子供にも分かるよう出す。
  // 捕獲経路が無い戦闘(協力・アリーナ・ボスラッシュ・無限の島・トレーナー)では出さない。
  const captureGuideBattle = !(enemy as any).isCoopBattle && !(enemy as any).isArenaBattle
    && !(enemy as any).isBossRush && !(enemy as any).isInfiniteBoss && !(enemy as any).isTrainerBattle;
  if (captureGuideBattle) {
    if (group.some((en: any) => isBossCaptureLocked(en))) {
      log('ボスは まだ 弁当につめられない！ 1回 たおして、もういちど たたかうと つかまえられるよ！');
    } else if (group.some((en: any) => en && (en.isBoss || en.isExBoss || (en.isGuardBoss && isBossSpeciesForCapture(en))) && en.type && !en.type.uncatchable)) {
      log('このボスは 弁当につめられるよ！ 弱らせて チャンスをねらおう！');
    }
  }
  // 2026/12/06 追加(装備拡充): 効果つき装備の戦闘開始効果 (栄養素+1・バフ) を
  // リセット直後に適用する。対戦 (PvP) は別系統なのでここは通らない。
  // 2026/12/08 追加(協力戦闘統合): 協力戦闘では実パーティの胃袋・状態を
  // 汚さないため適用しない(数値はホスト解決が正)。
  // 2026/12/08 追加(アリーナ作り直しC): アリーナも消耗しない対戦なので、
  // 栄養素+1のような戦闘外に残る効果は適用しない。
  if (!(enemy as any).isCoopBattle && !(enemy as any).isArenaBattle && typeof window.applyBattleStartEquipEffects === 'function') window.applyBattleStartEquipEffects();
  if (typeof window.SFX !== 'undefined') {
    if (displayAsBoss && typeof window.SFX.bossAppear === 'function') { // loop7: 衛兵隊長・中ボスもボス登場音
      window.SFX.bossAppear();
    } else if (typeof window.SFX.menu === 'function') {
      window.SFX.menu();
    }
  }
  // 通常戦闘は戦闘BGMに切り替える(ボス戦は既にボスの間でボスBGMが鳴っているのでそのまま)
  // 2026/12/05 変更: 全ステージ共通の battle.mp3 から、ステージのテーマで解決する
  // getBattleBgm(ステージ番号) に変更(緊張グループのステージでは strong_enemy が流れる)。
  // 2026/12/16 変更(BGM8曲): 場面ごとの専用曲を優先する。協力は下の協力分岐が
  // 上書きするためここでは触らない(ファイッを協力へ広げない)。
  if (!(enemy as any).isCoopBattle && typeof window.playBgm === 'function' && window.BGM_PATHS) {
    if ((enemy as any).isArenaBattle || (enemy as any).isTrainerBattle) {
      // アリーナ・トレーナー戦: 音楽の卵「ファイッ」(対戦と共通)
      window.playBgm(window.BGM_PATHS.fight || window.BGM_PATHS.battle);
    } else if ((enemy as any).isInfiniteBoss) {
      // 2026/12/24: 無限の島ボスは isBoss のため通常戦闘BGM分岐にも入らず、
      // 探索曲のまま戦っていた。登録済みの boss18(強敵曲)を流す。
      if (typeof window.getBossBgm === 'function') window.playBgm(window.getBossBgm(18));
    } else if ((enemy as any).isNightmareClown) {
      // ピエロ戦闘(悪夢のポップコーンピエロ): PeriTune「Conjurer」
      window.playBgm(window.BGM_PATHS.clown || window.BGM_PATHS.battle);
    } else if (!enemy.isBoss
      // loop7: 切り替え停止(ボスBGMのまま)は旧ボス中ボスだけに絞る。
      // 衛兵隊長は通常戦闘曲へ切り替える。
      && !(enemy as any).isOldBossMidboss) {
      const battleBgm = (typeof window.getBattleBgm === 'function')
        ? window.getBattleBgm(currentStageNo ?? 1)
        : window.BGM_PATHS.battle;
      window.playBgm(battleBgm);
    }
  }
  // 2026/12/08 追加(協力戦闘統合): 協力ボス戦は通常ボス戦と同じくボスBGMを流す
  // (難易度ごとの既存曲。coop-battle.ts が enemy.coopBgmKey を付ける)。
  if ((enemy as any).isCoopBattle && typeof window.playBgm === 'function' && window.BGM_PATHS) {
    const coopBgmKey = (enemy as any).coopBgmKey || 'boss1';
    window.playBgm(window.BGM_PATHS[coopBgmKey] || window.BGM_PATHS.boss1);
  }
  // 2026/10/07 追加: 先制攻撃チャンス演出
  if (window.isPreemptiveStrike) {
    if (typeof window.showToast === 'function') {
      window.showToast('⚡ せんせいこうげき チャンス！');
    }
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.skillReady === 'function') {
      window.SFX.skillReady();
    }
  }
  if (typeof window.triggerSceneFadeReveal === 'function') window.triggerSceneFadeReveal();
  if (overlay) {
    overlay.style.display = 'flex';
    overlay.classList.remove('battle-ui-entering');
    void overlay.offsetWidth;
    overlay.classList.add('battle-ui-entering');
    // loop35: 入りアニメは縦持ちで停止する(loop32)のにクラス削除だけ
    // 実時間で、ゲート裏で外れて横復帰時に続きが見えなかった。
    // 保留タイマー+世代で、次の戦闘の入りを古い削除が消さないようにする。
    const enteringSeq = String(Number(overlay.dataset.enteringSeq || 0) + 1);
    overlay.dataset.enteringSeq = enteringSeq;
    portraitHeldTimeout(() => {
      if (overlay.dataset.enteringSeq === enteringSeq) overlay.classList.remove('battle-ui-entering');
    }, 360);
  }
  if (typeof window.resizeBattleCanvas === 'function') window.resizeBattleCanvas();
  // 2026/07/28 修正(重大バグ): フィールド探索用の「パーティ早見パネル」(#party-panel)が
  // 戦闘開始時に隠されておらず、バトル画面の右側にずっと重なって表示され続けていた。
  const fieldPartyPanel = document.getElementById('party-panel');
  if (fieldPartyPanel) fieldPartyPanel.style.display = 'none';

  // 2026/08/12 追加(バグ): スマホ探索用のdpad・「はなす」ボタン(#mobile-controls/#mobile-action)が
  // 戦闘開始時に隠されておらず、バトルのコマンドボタン列の裏に重なったまま表示・タップ判定が
  // 残っていた(「戦闘画面のスマホ版もできているか確認して」との指摘で発見)。他の画面
  // (ショップ・ステージ選択等)と同様、戦闘中も隠す。
  const battleMobileControls = document.getElementById('mobile-controls');
  const battleMobileAction   = document.getElementById('mobile-action');
  if (battleMobileControls) battleMobileControls.style.display = 'none';
  if (battleMobileAction)   battleMobileAction.style.display = 'none';
  
  // 背景更新
  if (typeof window.updateBattleBackground === 'function') window.updateBattleBackground();
  
  // 2026/08/02 修正: 「battleScaleの数値」からカメラ引き量を逆算する方式は、
  // モデルの実際の縦横比までは考慮できず、今後追加される敵の形状次第では
  // 同じ問題(全身が見切れる)が再発しかねない。placeBattleModels()を先に呼んで
  // 実際にシーンへ置いたメッシュのTHREE.Box3から高さを実測し、その値からカメラを引く。
  if (typeof window.placeBattleModels === 'function') window.placeBattleModels();
  const sizePullback = (typeof window.computeSizePullbackFromEnemyBounds === 'function')
    ? window.computeSizePullbackFromEnemyBounds() : 0;
  const fighterCount = (typeof window.getAllFighters === 'function') ? window.getAllFighters().length : 1;
  if (typeof window.updateIdleCameraForEnemyCount === 'function') {
    window.updateIdleCameraForEnemyCount(battleState.enemies.length, fighterCount, sizePullback);
  }
  if (typeof window.updateActionCameraForEnemyScale === 'function') {
    window.updateActionCameraForEnemyScale(sizePullback); // ボス戦の時だけ、攻撃演出用カメラも追加で引く
  }
  // 最初のコマンド選択時は全員が映るようにカメラを引いて表示する
  battleJustStarted = true;
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  // 入場ズームイン演出
  if (!deferRoundStart && typeof window.triggerEnemyEnterAnimation === 'function') window.triggerEnemyEnterAnimation();
  // 2026/12/07 追加: トレーナー戦だけ、アイコン+「バトル！」の開始演出を出す
  if (shouldShowTrainerBattleIntro(enemy)) showTrainerBattleIntro(enemy);
  updateHpBar();
  updateAllyHpList();
  updateBattleHeader();
  if (typeof window.updateNutritionBattleUI === 'function') window.updateNutritionBattleUI();
  if (deferRoundStart) setActionButtons(false);
  else startRound();
}

/** このラウンドで全員が選んだ行動 (実行はまだ) — 2026/07/25 追加: 全員選択後に素早さ順で一斉実行するため */
interface PendingBattleAction {
  fighter: Fighter;
  speed: number;
  run: () => Promise<void> | void;
  isDefend: boolean;
  /** 2026/12/08 追加(協力戦闘統合): 協力戦闘のコマンド意図。
   *  run は実行せず、resolveRound の協力分岐がこれを取り出してホストへ送る。
   *  targetRef は 'boss' | 'minion0' | 'ally0' 形式(ホスト解決の target と同じ)。 */
  coopIntent?: { action: string; targetRef: string };
  /** 敵の予約行動(buildEnemyActions の戻り値)と1つの配列にまとめて実行する際、
   *  対象の敵を指す。味方の行動では未設定(undefined)。 */
  enemy?: BattleEnemy;
  /** 2026/10/13 追加: アイテム行動を取り消したとき/実行されずに捨てられたときに、消費した個数を戻す処理 */
  refund?: () => void;
  /** 2026/12/14 追加(リリース前点検): こんらん・おこり・ため発動・ゲスト等の
   *  自動行動。「もどる」で差し戻して手動操作できてしまうのを防ぐ。 */
  auto?: boolean;
  actLast?: boolean;
}
let pendingActions: PendingBattleAction[] = [];
let queuedFighters: Fighter[] = []; // プレイヤーがコマンドを選んだ順に積むスタック（戻る操作で使う）;

/**
 * コマンドを1つキューに積んで、次のなかまのコマンド選択に進む。
 * 全員選び終わったら resolveRound() が呼ばれて一斉に実行される。
 */
// 2026/12/13 修正(最終決戦で「○○の番です」のまま止まる実機バグ):
// 演出・表示まわりの例外でターン進行そのものが止まらないよう、
// 表示系の呼び出しは失敗しても握りつぶしてコマンド選択/次ラウンドへ必ず進める。
// (数値・判定は変えない。例外は console.error に残す)
function battlePresentationGuard(label: string, fn: () => void): void {
  try { fn(); } catch (err) { console.error(`[battle] ${label} に失敗(進行は継続)`, err); }
}

/**
 * 2026/12/16 追加(ユーザー決定「ランダムになって3ターン以内に勝たないと
 * ゲームオーバーになるでいこう」): 期限切れを食べて食中毒が発動している間、
 * プレイヤーが選んだコマンドは実行内容がランダムになる(こうげき/とくぎ/
 * ぼうぎょから等確率、対象もランダム)。コマンド選択自体はプレイヤーが
 * 行うためオートバトルにはしない。薬(アイテム)・にげる・リタイアは
 * 逃げ道としてランダム化しない。協力・アリーナ・PvPは食中毒がステージ
 * 限定で持ち込まれないため対象外(オンラインの公平を守る)。
 */
function isFoodPoisonBattleActive(): boolean {
  return !!(battleState && typeof battleState.foodPoisonRoundsLeft === 'number'
    && battleState.foodPoisonRoundsLeft > 0
    && typeof (window as any).isFoodPoisonActive === 'function' && (window as any).isFoodPoisonActive());
}
window.isFoodPoisonBattleActive = isFoodPoisonBattleActive;

function syncFoodPoisonBattleBadge(): void {
  (window as any).foodPoisonBattleRoundsLeft = isFoodPoisonBattleActive()
    ? battleState!.foodPoisonRoundsLeft : null;
  if (typeof (window as any).updateFoodPoisonBadge === 'function') (window as any).updateFoodPoisonBadge();
}

/** 食中毒で乱れたコマンドを1つ決める(こうげき/とくぎ/ぼうぎょ) */
function pickFoodPoisonRandomAction(fighter: Fighter): { label: string; isDefend: boolean; run: () => Promise<void> | void } {
  const aliveEnemies = battleState ? battleState.enemies.filter((e: BattleEnemy) => e.alive !== false && e.hp > 0) : [];
  const randomEnemy: BattleEnemy | null = aliveEnemies.length > 0
    ? aliveEnemies[Math.floor(Math.random() * aliveEnemies.length)]! : null;
  const skill = (typeof window.getFighterSkillInfo === 'function') ? window.getFighterSkillInfo(fighter) : null;
  const candidates: Array<{ label: string; isDefend: boolean; run: () => Promise<void> | void }> = [
    { label: 'こうげき', isDefend: false, run: () => {
        if (typeof window.executeSingleAttack === 'function') return window.executeSingleAttack(fighter, null, randomEnemy);
      } },
    { label: 'ぼうぎょ', isDefend: true, run: () => {
        if (typeof executeDefend === 'function') return executeDefend(fighter);
        fighter.defending = true;
      } },
  ];
  // とくぎはMPが足りるときだけ候補に入れる(まねるは素材依存のため除く)
  if (skill && !skill.mimic && (fighter.mp || 0) >= (skill.mpCost || 0)
      && typeof window.executeSkillAttack === 'function') {
    candidates.push({ label: `とくぎ「${skill.name}」`, isDefend: false, run: () => {
      let allyTarget: Fighter | null = null;
      if (skill.target === 'single' && skill.targetKind) {
        const allies: Fighter[] = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
        const valid = allies.filter((f: Fighter) => skill.targetKind === 'fainted' ? f.hp <= 0 : f.hp > 0);
        allyTarget = valid.length > 0 ? valid[Math.floor(Math.random() * valid.length)]! : null;
      }
      return window.executeSkillAttack(fighter, allyTarget, undefined, randomEnemy);
    } });
  }
  return candidates[Math.floor(Math.random() * candidates.length)]!;
}

function queueAction(fighter: Fighter, run: () => Promise<void> | void, opts: { isDefend?: boolean; refund?: () => void; coopIntent?: { action: string; targetRef: string }; actLast?: boolean; auto?: boolean; foodPoisonExempt?: boolean } = {}): void {
  // 2026/12/25修正(周BU): 同じキャラの行動を1ラウンドに2件積まない。
  // とくぎ対象選択の「えらぶ」を二重押しすると、閉じたパネルの残留
  // ボタンから同じキャラがもう1件積まれ、nextActor が次のキャラを
  // 飛ばしてその番を奪っていた(周BO道具確定の同系統)。消費済みの
  // 道具・フォーク回数は refund で返す。
  if (queuedFighters.includes(fighter)) {
    if (opts.refund) opts.refund();
    return;
  }
  // 食中毒中: プレイヤーが選んだコマンドを実行時にランダム化する。
  // アイテム(薬)は逃げ道なので対象外。自動行動(ゲスト・こんらん等)も対象外。
  // ランダム化した行動は auto 扱いにして「もどる」で引き直せないようにする。
  if (isFoodPoisonBattleActive() && !opts.auto && !opts.foodPoisonExempt && !fighter.isGuestNPC) {
    if (opts.refund) opts.refund(); // フォーク等の使用回数は消費しない
    const picked = pickFoodPoisonRandomAction(fighter);
    log(`<span style="color:var(--red); font-weight:bold;">食中毒で 指示が 乱れた！ ${escapeHtml(fighter.name)} は ${escapeHtml(picked.label)} することになった！</span>`);
    run = picked.run;
    opts = { ...opts, isDefend: picked.isDefend, refund: undefined, coopIntent: undefined, actLast: false, auto: true };
  }
  setActionButtons(false);
  const getSpd = (typeof window.getSpeed === 'function') ? window.getSpeed : ((f: Fighter) => f.spd || 10);
  let speed = fighter.spd || 10;
  battlePresentationGuard('行動順の速さ計算', () => { speed = getSpd(fighter); });
  // pendingActions に行動を保存する際に fighter 参照も保持しておく
  pendingActions.push({ fighter, speed, run, isDefend: !!opts.isDefend, refund: opts.refund, coopIntent: opts.coopIntent, actLast: !!opts.actLast, auto: !!opts.auto });
  queuedFighters.push(fighter);
  nextActor();
}

/** 2026/10/13 追加: 実行されずにキューを捨てるとき(逃走など)、消費済みのアイテムを返してから空にする */
function discardPendingActions(): void {
  pendingActions.forEach(a => { if (a.refund) a.refund(); });
  pendingActions = [];
  queuedFighters = [];
}

/** 直前にキューに入れた行動を取り消して、前のキャラへ戻す (UIの「もどる」ボタン用) */
function undoLastQueuedAction(): void {
  if (queuedFighters.length === 0) return;
  // 2026/12/14 修正(リリース前点検): 自動行動は差し戻せない
  // (こんらん・おこりを手動操作に戻したり、ため発動を差し戻して
  //  chargingSkill が残ったまま翌ラウンドに自動発動させたりできてしまうため)
  const lastPending = pendingActions.length > 0 ? pendingActions[pendingActions.length - 1] : null;
  if (lastPending && lastPending.auto) return;
  // 2026/12/26修正(周CX): 総攻撃・実行中・戦闘外は差し戻せない
  // (総攻撃は参加者全員の行動で、代表者1人分だけ戻すと番が消える)
  if (lastPending && (lastPending as any).allOutParticipants) return;
  if (typeof battleState !== 'undefined' && !battleState) return;
  if (typeof commandButtonsEnabled !== 'undefined' && !commandButtonsEnabled) return;
  if ((window as any).isBattleResolving) return;
  // pendingActionsは同順で積まれているはずなので末尾を取り除く
  // 2026/10/13 修正: アイテムは対象を選んだ時点で個数が減るので、取り消すときは返す
  const undone = pendingActions.pop();
  if (undone && undone.refund) undone.refund();
  const lastFighter = queuedFighters.pop();
  if (!lastFighter) return;

  if (activeFighter && activeFighter !== lastFighter) {
    turnQueue.unshift(activeFighter);
  }
  activeFighter = lastFighter;
  // 2026/12/26修正(周CX): パネルを開いたまま戻ると、次のキャラの
  // とくぎ/アイテム表示のまま前のキャラで確定でき、表示と実判定が
  // 食い違っていた。戻る時点でパネルを閉じる。
  if (typeof itemPanel !== 'undefined' && itemPanel) itemPanel.style.display = 'none';
  if (typeof skillPanel !== 'undefined' && skillPanel) skillPanel.style.display = 'none';

  try {
    if (typeof window.hideAllAllyModels === 'function') window.hideAllAllyModels();
    if (typeof window.setAllyCommandTurn === 'function') window.setAllyCommandTurn(activeFighter!);
    if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('command');
  } catch (err) {
    console.error('[battle] もどる時のモデル表示に失敗(進行は継続)', err);
  }
  setActionButtons(true);
  try { updateCommandUI(); } catch (err) {
    console.error('[battle] もどる時のコマンド表示に失敗(進行は継続)', err);
  }
}

if (btnCmdBack) {
  btnCmdBack.addEventListener('click', () => {
    undoLastQueuedAction();
  });
}

// 2026/12/25修正(周BU): 決定キー(Enter)長押しの keydown repeat で
// 戦闘ボタンが繰り返し起動し、全員分のコマンドが勝手に入らないよう
// 戦闘画面のボタンだけ repeat を止める(移動キー等の長押しは対象外)。
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', (event: KeyboardEvent) => {
    if (!event.repeat || !battleState) return;
    const target = event.target as HTMLElement | null;
    if (target && target.tagName === 'BUTTON'
        && typeof target.closest === 'function' && target.closest('#battle-overlay')) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
  // 2026/12/25修正(周BU): コマンド確定直後はボタンが次のキャラ用に
  // すぐ有効化されるため、二重押しの2回目(detail>=2)が次のキャラの
  // 同じコマンドになっていた。コマンド列ととくぎ/アイテムパネルの
  // ボタンだけ2回目を止める。間を置いた通常の連打(detail=1)や
  // 別ボタンの素早い選択は妨げない。
  document.addEventListener('click', (event: MouseEvent) => {
    if (event.detail < 2 || !battleState) return;
    const target = event.target as HTMLElement | null;
    const button = target && typeof target.closest === 'function'
      ? target.closest('button') as HTMLElement | null : null;
    if (!button) return;
    const commandIds = ['btn-normal-atk', 'btn-skill', 'btn-defend', 'btn-capture',
      'btn-magic-fork', 'btn-all-out', 'btn-item', 'btn-run', 'btn-cmd-back',
      // 2026/12/26修正(周CX): リタイアと胃袋パネルの総攻撃も二重押しの
      // 2回目で次のキャラ/確認へ漏らさない
      'btn-battle-retire-cmd', 'btn-nutrition-all-out', 'btn-normal-all-out'];
    const inPanel = typeof button.closest === 'function'
      && !!(button.closest('#skill-panel') || button.closest('#item-panel'));
    if (commandIds.includes(button.id) || inPanel) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
}

/** 新しいラウンドを開始する (パーティ全員の行動キューを組み直す) */
function startRound(): void {
  if (!battleState) return;
  (window as any).bossIntroSequenceActive = false; // 周BK: 登場演出が終わりコマンド選択へ入った
  if (arenaBattleHalted && isArenaBattle()) return; // 結果確定後は次ラウンドを始めない
  // 2026/12/04 追加(海賊ステージ作り替え): 船長戦の開幕斉射(演出のみ)は最初のラウンドで一度だけ。
  if (captainBarragePending) {
    captainBarragePending = false;
    void playCaptainOpeningBarrage(() => {});
  }
  // 2026/12/04 追加: ラウンド実行中フラグの保険。新しいラウンド(コマンド選択)に
  // 入る時点では必ず解除されているべきものなので、万一残っていたらここで戻す。
  (window as any).isBattleResolving = false;
  // 2026/12/06 追加: 演出中フェードアウトの保険も同じ場所で戻す
  setBattlePerforming(false);
  // 2026/12/09 追加(実機動画の指摘対応): コマンド選択に戻る時点で必殺技カットインが
  // 残っていたら消す。倍速時はカットインの表示がラウンドの終わりより長引くことがあり、
  // とくぎパネルと重なって見えたため、選択フェーズでは必ず消えた状態にする。
  const cutinElAtRoundStart = document.getElementById('skill-cutin');
  if (cutinElAtRoundStart) cutinElAtRoundStart.classList.remove('show', 'big', 'boss', 'phase2');
  document.getElementById('battle-overlay')?.classList.remove('cutin-showing');
  // 2026/12/04 追加(eb・腐敗の安全策): 腐敗中の仲間しか残っていない(他の仲間は全員
  // 戦闘不能)状態では、誰も行動できず戦闘が止まってしまう。その場合は腐敗を解く。
  if (typeof window.getAllFighters === 'function' && typeof (window as any).releaseKinKingRot === 'function'
      && battleState.enemies) {
    const fs = window.getAllFighters();
    const anyRotting = fs.some((f: Fighter) => (f as any).rotting && f.hp > 0);
    const anyActionable = fs.some((f: Fighter) => f.hp > 0 && !(f as any).rotting);
    if (anyRotting && !anyActionable) {
      battlePresentationGuard('離脱の解除', () => {
        battleState!.enemies.forEach((en: BattleEnemy) => {
          if (typeof (window as any).releaseCoconutTakeover === 'function') {
            (window as any).releaseCoconutTakeover(en, 'safety');
          }
          (window as any).releaseKinKingRot(en);
        });
      });
    }
  }
  // 2026/12/02 追加(技ログ): ラウンド数を数える。OFFなら何もしない。
  battlePresentationGuard('ラウンド数の記録', () => {
    if (typeof window !== 'undefined' && typeof window.skillLogRoundStart === 'function') window.skillLogRoundStart();
  });
  // 前ラウンドで発動した「ぼうぎょ」の効果はここでリセットする
  // (敵の反撃 → finishEnemyTurn → startRound の順で呼ばれるため、
  //  防御の効果が実際に使われた"後"にリセットされる)
  if (typeof window.getAllFighters === 'function') {
    window.getAllFighters().forEach((f: Fighter) => { f.defending = false; });
    window.getAllFighters().forEach((f: Fighter) => { (f as any).coconutReturnedThisRound = false; });
    // 2026/12/16 修正: defending を消した直後にカードと頭上表示を描き直す。
    // 以前は描き直しが無く、前ラウンドの盾マークと「ぼうぎょ中」バッジが
    // コマンド選択中も残って見えた(防御効果自体の持続・数値は不変)。
    if (typeof updateAllyHpList === 'function') updateAllyHpList();
    turnQueue = window.getAllFighters().filter((f: Fighter) => f.hp > 0);
    // 2026/12/08 追加(協力戦闘統合): 協力では自分が操作するFighterだけを
    // コマンド選択の対象にする(他プレイヤー分は本人が選ぶ)。
    if (isCoopBattle() && typeof (window as any).coopLocalFighters === 'function') {
      turnQueue = (window as any).coopLocalFighters(turnQueue);
    }
  } else {
    turnQueue = [];
  }
  if (isFoodPoisonBattleActive()) {
    log(`<span style="color:var(--red); font-weight:bold;">食中毒中！ コマンドが ランダムになる。あと${battleState!.foodPoisonRoundsLeft}ターン以内に 勝てないと ゲームオーバー！（にげる・どうぐ・総攻撃・ためた技の発動は 乱れない。つかまえるは できない）</span>`);
    syncFoodPoisonBattleBadge();
  }
  battlePresentationGuard('協力のラウンド開始', () => {
    if (isCoopBattle() && typeof (window as any).coopOnRoundStart === 'function') {
      (window as any).coopOnRoundStart();
    }
  });
  // ラウンド開始時は queuedFighters をクリアしておく
  queuedFighters = [];
  // 2026/12/09 追加(みんなと対戦): コマンド選択の制限時間60秒を始める
  battlePresentationGuard('対戦の制限時間', () => startArenaCommandTimer());
  nextActor();
}

/** キューから次のキャラを取り出してコマンド選択を促す。全員選び終わったら resolveRound() へ */
/**
 * 2026/12/10 追加(ステージ12): 支援役ゲスト(タケオ)の行動決定。
 * トレーナー支援役(敵側)と同じ数値で、味方側に置き換えたもの:
 * 傷ついた味方(HP55%以下・自分含む)がいれば45%でおべんとう回復(最大HPの30%)。
 * それ以外は35%でとくぎ(MPが足りるとき)、残りは通常攻撃。
 * 攻撃対象はコマンド選択時点でロック中の敵を控える(通常のゲスト攻撃と同じ作法)。
 */
function decideGuestSupportRun(f: Fighter): () => Promise<void> | void {
  const fighters: Fighter[] = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
  const hurt = fighters
    .filter((x: Fighter) => x.hp > 0 && !(x as any).coconutTaken && !(x as any).rotting && x.maxHp > 0 && x.hp <= x.maxHp * 0.55)
    .sort((a: Fighter, b: Fighter) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
  if (hurt && Math.random() < 0.45) {
    return () => performGuestBentoHeal(f, hurt);
  }
  const guestTarget = (typeof window.snapshotCommandTarget === 'function') ? window.snapshotCommandTarget() : null;
  const skill = (typeof window.getFighterSkillInfo === 'function') ? window.getFighterSkillInfo(f) : null;
  if (skill && skill.role === 'attack' && (f.mp || 0) >= (skill.mpCost || 0) && Math.random() < 0.35
      && typeof window.executeSkillAttack === 'function') {
    return () => window.executeSkillAttack(f, null, undefined, guestTarget);
  }
  return () => {
    if (typeof window.executeSingleAttack === 'function') {
      return window.executeSingleAttack(f, null, guestTarget);
    }
  };
}

function queueGuestSupportAction(f: Fighter): void {
  queueAction(f, decideGuestSupportRun(f), { auto: true });
}
(window as any).queueGuestSupportAction = queueGuestSupportAction;

/** 支援役ゲストのおべんとう回復(最大HPの30%。トレーナー支援役と同じ回復量) */
async function performGuestBentoHeal(actor: Fighter, target: Fighter): Promise<void> {
  if (!battleState || !target || target.hp <= 0 || (target as any).coconutTaken) return;
  const hpBefore = target.hp;
  target.hp = Math.min(target.maxHp, target.hp + Math.max(1, Math.round(target.maxHp * 0.3)));
  const healed = target.hp - hpBefore;
  if (healed <= 0) return;
  log(`<b>${escapeHtml(actor.name)}</b>は おべんとうを あげた！`);
  logHeal(target.name, healed);
  if (typeof window.showAllyModel === 'function') window.showAllyModel(target, true);
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  // loop25: 渡す側が無動作で、回復した対象だけが光っていた(アイテム回復は
  // 使用モーション+受け側反応がある)。渡す動きと受け側反応をそろえる。
  const actorModel = (typeof window.findModelFor === 'function') ? window.findModelFor(actor) : null;
  if (actorModel && actor !== target && typeof window.triggerItemUseMotion === 'function') {
    window.triggerItemUseMotion(actorModel, !!(actor as any).isTrainer);
  }
  const targetModel = (typeof window.findModelFor === 'function') ? window.findModelFor(target) : null;
  if (targetModel && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(targetModel);
  // loop31: 自分へのおべんとうでは反応を同じ体へ重ねない(敵トレーナー側と同じ)
  if (targetModel && actor !== target && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(targetModel, 'heal');
  if (typeof window.showDamagePopup === 'function') window.showDamagePopup(healed, false, true, 'ally', false, targetModel);
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.heal === 'function') window.SFX.heal();
  updateAllyHpList();
  await wait(650);
}
(window as any).performGuestBentoHeal = performGuestBentoHeal;

function nextActor(): void {
  if (!battleState) return;
  // 2026/12/26修正(周CX): 番が移ったら前のキャラのとくぎ/アイテム
  // パネルを必ず閉じる。自動行動(こんらん・おこり・ため発動・離脱)の
  // 番では閉じておらず、前のキャラの表示のまま残留確定できた。
  if (typeof itemPanel !== 'undefined' && itemPanel) itemPanel.style.display = 'none';
  if (typeof skillPanel !== 'undefined' && skillPanel) skillPanel.style.display = 'none';
  if (turnQueue.length === 0) {
    resolveRound();
    return;
  }
  const f = turnQueue.shift();
  if (!f) return;
  // 2026/12/04 追加(eb): 腐敗(仮死状態)。コマンドは選べず、このラウンドは行動しない。
  // 束縛と違い、菌王の形態変化か撃破まで解けない(ここでは消費しない)。
  // 2026/12/25 修正(周AD): 足止めより先に判定する。離脱中(ココナッツ化・腐敗)は
  // タイマー凍結が仕様のため、足止めの残り回数を消費したり
  // 「からみつかれて」と誤表示したりしない。
  if ((f as any).rotting) {
    log((f as any).coconutTaken
      ? `${escapeHtml(f.name)} は ココナッツに されて 離脱している！`
      : `${escapeHtml(f.name)} は 腐敗して うごけない！`);
    nextActor();
    return;
  }
  if (f.bound) {
    // 2026/12/12 修正(戦闘点検): 足止めの残り回数 (boundTurns) を味方側でも消費する。
    // 以前は回数を見ずに1回で解けていたため、大福おばけ「もちもちバインド」
    // (bindTurns:2、説明は2ターン) が味方に当たった場合だけ1ターンで解けていた
    // (敵側・PvP・協力は回数ぶん続く)。回数を持たない足止め (ねむけ等) は
    // 従来どおり1回で解ける。
    const boundRemain = Math.max(0, ((f.boundTurns || 1) - 1));
    f.boundTurns = boundRemain;
    f.bound = boundRemain > 0;
    log(boundRemain > 0
      ? `${escapeHtml(f.name)} は からみつかれて まだ うごけない！`
      : `${escapeHtml(f.name)} は からみつかれて うごけない！`);
    // 2026/12/11 追加(キャラ強さ調整): ため攻撃は拘束で中断する。
    if (f.chargingSkill) {
      log(`${escapeHtml(f.name)} の ためは とけてしまった！`);
      f.chargingSkill = null; f.chargeTargetRef = null;
    }
    nextActor();
    return;
  }
  // 戦闘不能になった味方がキューに残っていた場合は、行動選択へ進めない。
  if (f.hp <= 0) {
    // 2026/12/11 追加(キャラ強さ調整): ため攻撃は倒されたら消滅する (復活しても戻らない)。
    if (f.chargingSkill) { f.chargingSkill = null; f.chargeTargetRef = null; }
    nextActor();
    return;
  }
  // 2026/12/03 追加(da): こんらん。50%の確率で、味方や自分を攻撃する(コマンドは選べない)。
  if ((f.confuseTurns || 0) > 0 && Math.random() < 0.5) {
    log(`${escapeHtml(f.name)} は こんらんしている！`);
    // 2026/12/11 追加(キャラ強さ調整): ため攻撃はこんらんが発動したら中断する。
    if (f.chargingSkill) {
      log(`${escapeHtml(f.name)} の ためは とけてしまった！`);
      f.chargingSkill = null; f.chargeTargetRef = null;
    }
    setActionButtons(false);
    queueAction(f, () => {
      if (typeof window.executeConfusedAllyAttack === 'function') {
        return window.executeConfusedAllyAttack(f);
      }
    }, { auto: true });
    return;
  }
  // 2026/12/03 追加(da): おこり。コマンドは選べず、通常攻撃だけする(こうげき力アップ)。
  if ((f.angerTurns || 0) > 0) {
    log(`${escapeHtml(f.name)} は おこっている！`);
    // 2026/12/11 追加(キャラ強さ調整): おこりで指示できない間はため攻撃も中断する。
    if (f.chargingSkill) {
      log(`${escapeHtml(f.name)} の ためは とけてしまった！`);
      f.chargingSkill = null; f.chargeTargetRef = null;
    }
    const aliveEnemies = (battleState && battleState.enemies) ? battleState.enemies.filter((e: BattleEnemy) => e.alive && e.hp > 0) : [];
    // 2026/12/07 修正: おこりのランダム対象はこの行動の控えとして渡し、
    // プレイヤーのロック(targetIdx)は動かさない。
    const angerTarget: BattleEnemy | null = aliveEnemies.length > 0
      ? aliveEnemies[Math.floor(Math.random() * aliveEnemies.length)]!
      : null;
    setActionButtons(false);
    queueAction(f, () => {
      if (typeof window.executeSingleAttack === 'function') {
        return window.executeSingleAttack(f, null, angerTarget);
      }
    }, { auto: true });
    return;
  }
  // 2026/12/11 追加(キャラ強さ調整): ため攻撃の発動。前のターンにためた味方は
  // コマンド選択をせず、ためた技をそのまま実行する (対象はためた時点の控え)。
  // ため中の表示 (構え・光) はモーション担当の表示フック (setChargeGlow) へ委ねる。
  if (f.chargingSkill) {
    const chargeSkill = f.chargingSkill;
    const chargeTarget = f.chargeTargetRef || null;
    log(`<span style="color:var(--gold); font-weight:bold;">${escapeHtml(f.name)} の ためが 完了した！</span>`);
    setActionButtons(false);
    if (isCoopBattle()) {
      // 2026/12/11 追加(キャラ強さ調整): 協力では発動もホストが解決するので、
      // ローカル実行はせず「とくぎ」の意図だけを送る(対象はためた時点の控え)。
      queueAction(f, () => {}, { coopIntent: { action: 'skill', targetRef: (f as any).coopChargeTarget || 'boss' }, auto: true });
      return;
    }
    queueAction(f, () => {
      if (typeof window.executeSkillAttack === 'function') {
        return window.executeSkillAttack(f, null, chargeSkill, chargeTarget);
      }
    }, { auto: true });
    return;
  }
  activeFighter = f;
  // 2026/12/16 修正: コマンド選択の番が移るたびにカード強調と状態表示を
  // 描き直す(盾マーク・バッジの残りと、強調のずれを防ぐ)。
  if (typeof updateAllyHpList === 'function') updateAllyHpList();
  battleCurrentActionActor = f.name;
  setBattleActionStatus(`${escapeHtml(f.name)}の番です`); // 2026/12/04 B-1追加確認: 名前は innerHTML に入るのでエスケープする
  battlePresentationGuard('味方モデルの表示切り替え', () => {
    if (typeof window.hideAllAllyModels === 'function') window.hideAllAllyModels();
  });

  // タケオ(ゲストNPC)は操作させず、自動で通常こうげきを行う (2026/07/28 追加)
  if (f.isGuestNPC) {
    battlePresentationGuard('ゲストのカメラ切り替え', () => {
      if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('idle');
    });
    if (itemPanel) itemPanel.style.display = 'none';
    if (skillPanel) skillPanel.style.display = 'none';
    setActionButtons(false);
    try {
      // 2026/12/10 追加(ステージ12): 支援役のタケオはおべんとう回復ととくぎも使う
      if (f.guestSupport) {
        queueGuestSupportAction(f);
        return;
      }
      // 2026/12/07 仕様変更: NPCの自動攻撃も、順番が来た時点でロック中の敵を対象として控える
      const guestTarget = (typeof window.snapshotCommandTarget === 'function') ? window.snapshotCommandTarget() : null;
      queueAction(f, () => {
        if (typeof window.executeSingleAttack === 'function') {
          return window.executeSingleAttack(f, null, guestTarget);
        }
      }, { auto: true });
    } catch (err) {
      // ゲストの自動行動を積めなくても、その1体を飛ばして次へ進める(止まらない)
      console.error('[battle] ゲストの自動行動に失敗(次へ進む)', err);
      nextActor();
    }
    return;
  }

  // 2026/12/13 修正: モデル・カメラの表示切り替えが失敗しても、
  // 「○○の番です」のままボタン無効で止まらないよう必ず有効化まで進める。
  battlePresentationGuard('コマンド選択の表示切り替え', () => {
    if (typeof window.setAllyCommandTurn === 'function') window.setAllyCommandTurn(f); // 2026/11/11: 操作中の味方が顔をカメラへ向ける
    // コマンド選択時は操作キャラの斜め後ろ（肩越し）カメラへ滑らかに寄せる
    if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('command');
    battleJustStarted = false;
  });
  if (itemPanel) itemPanel.style.display = 'none';
  if (skillPanel) skillPanel.style.display = 'none';
  setActionButtons(true);
  battlePresentationGuard('コマンド表示の更新', () => updateCommandUI());
  // 2026/08/18 追加: 実習中(battleTutorialPracticeActive)にラウンドが進んで
  // ここに戻ってきた場合、上のsetActionButtons(true)で全ボタンが解放されて
  // しまうので、現在の実習ステップの表示(次に押すべきボタンだけ有効)へ戻す。
  if (battleTutorialPracticeActive && typeof showBattleTutorialStep === 'function') {
    battlePresentationGuard('戦闘実習の表示', () => showBattleTutorialStep());
  }
}

/* ---------------------------------------------------------
   ダイヤショップの在庫アイテムをその場で使うか確認するダイアログ
   (2026/08/02 追加。捕獲保険・敗北救済の両方で共用する汎用パーツ)
--------------------------------------------------------- */
const diamondConfirmPanelEl = document.getElementById('diamond-confirm-panel') as HTMLElement | null;
const diamondConfirmTitleEl = document.getElementById('diamond-confirm-title') as HTMLElement | null;
const diamondConfirmDescEl  = document.getElementById('diamond-confirm-desc') as HTMLElement | null;
const btnDiamondConfirmYes  = document.getElementById('btn-diamond-confirm-yes') as HTMLButtonElement | null;
const btnDiamondConfirmNo   = document.getElementById('btn-diamond-confirm-no') as HTMLButtonElement | null;
let diamondConfirmResolve: ((value: boolean) => void) | null = null;
let diamondConfirmWatchdog: ReturnType<typeof setTimeout> | null = null; // 2026/08/11 追加(重大バグ修正): 下記参照

/**
 * 2026/08/11 修正(重大バグ): 「つかまえる」失敗時に「もういっかい！」の確認ダイアログを
 * 開いたまま何らかの理由(パネル要素が見つからない・ボタンのクリックが何らかの事情で
 * 届かない等)でユーザーの回答を受け取れなかった場合、executeCapture() が
 * `await confirmDiamondPrompt(...)` の行で永遠に停止し、以後ラウンドの残りの行動は
 * おろか次のコマンド選択にも進めず、ボタンが全てグレーアウトしたまま何を押しても
 * 反応が無い「フリーズ」状態になってしまうバグがあった。
 */
function confirmDiamondPrompt(title: string, desc: string): Promise<boolean> {
  if (!diamondConfirmPanelEl || !btnDiamondConfirmYes || !btnDiamondConfirmNo) {
    // ダイアログ自体が出せない環境なら「使わない」扱いにして、ここで止まらないようにする
    return Promise.resolve(false);
  }
  // 前の確認が未解決のまま残っていたら、フリーズの元になる前にここで片付ける
  if (diamondConfirmResolve) {
    const prev = diamondConfirmResolve;
    diamondConfirmResolve = null;
    if (diamondConfirmWatchdog) { clearTimeout(diamondConfirmWatchdog); diamondConfirmWatchdog = null; }
    prev(false);
  }
  return new Promise<boolean>(resolve => {
    diamondConfirmResolve = resolve;
    if (diamondConfirmTitleEl) diamondConfirmTitleEl.textContent = title;
    if (diamondConfirmDescEl) diamondConfirmDescEl.textContent  = desc;
    diamondConfirmPanelEl.style.display = 'block';
    // 2026/12/10 誤タップ点検: ダイヤ消費の確認は「やめる」側を初期選択にする
    btnDiamondConfirmNo.focus();
    // セーフティネット: 何らかの理由でクリックが処理されなくても、20秒後には
    // 自動的に「使わない」を選んだことにして、ゲームが永久に止まらないようにする
    // loop36: その20秒が実時間で、縦持ちゲート・タブ非表示の裏でも消費され、
    // 入力できない間に「使わない」が自動選択されていた(アリーナ制限時間
    // loop28・とどめ描画loop35と同じ)。見えている横向きの時間で数える。
    let diamondWatchdogRemainMs = 20000;
    const diamondWatchdogTick = () => {
      const blocked = (typeof (window as any).isPortraitOrientationBlocked === 'function'
        && (window as any).isPortraitOrientationBlocked())
        || (typeof document !== 'undefined' && document.hidden);
      if (!blocked) diamondWatchdogRemainMs -= 100;
      if (diamondWatchdogRemainMs > 0) {
        diamondConfirmWatchdog = setTimeout(diamondWatchdogTick, 100);
        return;
      }
      diamondConfirmWatchdog = null;
      if (diamondConfirmPanelEl) diamondConfirmPanelEl.style.display = 'none';
      const r = diamondConfirmResolve; diamondConfirmResolve = null;
      if (r) r(false);
    };
    diamondConfirmWatchdog = setTimeout(diamondWatchdogTick, 100);
  });
}
if (btnDiamondConfirmYes) {
  btnDiamondConfirmYes.addEventListener('click', () => {
    if (diamondConfirmPanelEl) diamondConfirmPanelEl.style.display = 'none';
    if (diamondConfirmWatchdog) { clearTimeout(diamondConfirmWatchdog); diamondConfirmWatchdog = null; }
    const r = diamondConfirmResolve; diamondConfirmResolve = null;
    if (r) r(true);
  });
}
if (btnDiamondConfirmNo) {
  btnDiamondConfirmNo.addEventListener('click', () => {
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.cancel === 'function') window.SFX.cancel();
    if (diamondConfirmPanelEl) diamondConfirmPanelEl.style.display = 'none';
    if (diamondConfirmWatchdog) { clearTimeout(diamondConfirmWatchdog); diamondConfirmWatchdog = null; }
    const r = diamondConfirmResolve; diamondConfirmResolve = null;
    if (r) r(false);
  });
}
/**
 * 2026/11/26 追加: 「もういっかい！」確認ダイアログを、回答待ちのまま強制的に閉じる。
 * 戦闘が別の経路(リタイア等)で終わっても、ダイアログが画面に残ったり、20秒後のウォッチドッグが
 * 戦闘終了後に動いたりしないよう、endBattle() から呼ぶ。待っていた処理には「使わない」を返す。
 */
function cancelDiamondConfirmPrompt(): void {
  if (diamondConfirmWatchdog) { clearTimeout(diamondConfirmWatchdog); diamondConfirmWatchdog = null; }
  if (diamondConfirmPanelEl) diamondConfirmPanelEl.style.display = 'none';
  const r = diamondConfirmResolve; diamondConfirmResolve = null;
  if (r) r(false);
}
/** 戦闘が終わるときに、画面に残る確認ダイアログと必殺技お絵かき(中断)をまとめて片付ける。 */
function cancelBattleOverlays(): void {
  cancelDiamondConfirmPrompt();
  if (finisherDrawAbort) finisherDrawAbort();
  // 2026/12/26修正(周BZ): 捕獲実習を表示したまま戦闘が終わる経路でも、
  // 実習を次の場面へ残さない。済み・捕獲回数を消費しないキャンセルで閉じる。
  const practiceOverlay = document.querySelector('.fridge-practice-overlay') as any;
  if (practiceOverlay) {
    if (typeof practiceOverlay.__practiceCancel === 'function') practiceOverlay.__practiceCancel();
    else practiceOverlay.remove();
  }
}
window.addEventListener('keydown', (event: KeyboardEvent) => {
  if (!diamondConfirmResolve || diamondConfirmPanelEl?.style.display !== 'block') return;
  const key = event.key.toLowerCase();
  // 2026/12/10 誤タップ点検: 決定キーはフォーカス中のボタンを実行する(初期は「やめる」)。
  // 矢印キーで「つかう」へ移せる。戦闘中の決定キー連打でダイヤを誤消費しないようにする。
  // 2026/12/24修正(周D): パネル背景クリック等でフォーカスが外れると決定キーが
  // 「つかう」になっていた。初期選択どおり安全側(やめる)へ倒し、Tabも中で循環させる。
  if (key === 'tab') {
    event.preventDefault();
    event.stopPropagation();
    (document.activeElement === btnDiamondConfirmNo ? btnDiamondConfirmYes : btnDiamondConfirmNo)?.focus();
    return;
  }
  if (key === 'arrowleft' || key === 'arrowright' || key === 'arrowup' || key === 'arrowdown') {
    event.preventDefault();
    event.stopPropagation();
    (document.activeElement === btnDiamondConfirmNo ? btnDiamondConfirmYes : btnDiamondConfirmNo)?.focus();
    return;
  }
  if (key === 'enter' || key === 'z' || key === ' ') {
    event.preventDefault();
    event.stopPropagation();
    (document.activeElement === btnDiamondConfirmYes ? btnDiamondConfirmYes : btnDiamondConfirmNo)?.click();
  } else if (key === 'escape' || key === 'x') {
    event.preventDefault();
    event.stopPropagation();
    btnDiamondConfirmNo?.click();
  }
}, true);

function endBattle(): void {
  if (typeof window.hideBossSpeech === 'function') window.hideBossSpeech(); // 2026/10/23 追加: ボスのセリフが次の戦闘に残らないように
  // 2026/12/25修正(周BK): 登場カード・ボス会話の窓形・話者カメラの
  // フック・船長開幕斉射の予約・クリア表示待ちを戦闘終了で必ず片付ける。
  // 従来は登場カード中に戦闘が終わるとカードが画面に残り、終了後の
  // コールバックでほえとローディングが戦闘外に走り、斉射の予約は
  // 次の戦闘の最初のラウンドで誤発火し得た。クリア記録自体は
  // 勝利確定時に保存済みで、ここで消えるのは表示待ちだけ。
  (window as any).bossIntroSequenceActive = false;
  (window as any).__bossVictorySequenceActive = false; // 周DU: 勝利会話の印も置き去りにしない
  hideBossIntroCard();
  captainBarragePending = false;
  (window as any).onDialogueLineShown = undefined;
  const bossTalkBox = document.getElementById('dialogue-box');
  if (bossTalkBox) bossTalkBox.classList.remove('boss-talk');
  if (typeof (window as any).discardPendingStageClearPresentation === 'function') {
    (window as any).discardPendingStageClearPresentation();
  }
  // 2026/12/08 追加(協力戦闘統合): リタイア等で協力戦闘が外から終わったとき、
  // 協力セッション(接続・タイマー・表示用パーティ)を片付ける。
  // 協力側の正規の終了(coopExitBattleScreen)は coopBattleExiting を立ててから呼ぶ。
  if ((window as any).coopBattleActive && !(window as any).coopBattleExiting
      && typeof (window as any).coopAbandonBattle === 'function') {
    (window as any).coopAbandonBattle();
  }
  // 周AH: みんなと対戦が外から終わった場合も、編成差し替えと戦闘前HP・MPの
  // 控えを残さない(協力の片付けと同系統)。確定後の終了では何もしない。
  if (isArenaBattle() && typeof (window as any).onArenaBattleAbandoned === 'function') {
    (window as any).onArenaBattleAbandoned();
  }
  // 周AH: アリーナの制限時間表示・タイマーを戦闘終了で必ず止める
  stopArenaCommandTimer();
  (window as any).gameRuntime?.cancel?.('battle');
  closeBattleMenu();
  clearAllBattleTimeouts();
  // 2026/12/17 修正(夜間点検): 戦闘が終わったらラウンド実行中フラグも
  // 必ず下ろす(wait解決後の finally でも下りるが、別の非同期で止まって
  // いた場合に次の戦闘へ持ち越さないための保険)
  (window as any).isBattleResolving = false;
  cancelBattleOverlays(); // 2026/11/26 追加: 確認ダイアログ・お絵かきを片付ける
  // 2026/11/26 修正: ゲームオーバー演出の待ち中に、別の経路(リタイア等)で戦闘が終わった場合、
  // 下の clearAllBattleTimeouts() が「島へ戻る」タイマーも消してしまい、ゲームオーバー画面が
  // 出たまま残って、次の戦闘の開始時に一瞬だけ見えていた。ここで一緒に片付ける。
  // (ゲームオーバーの正規の流れでは、タイマーの中で null にしてから呼ぶので、ここは通らない)
  if (gameOverReturnTimeout !== null) {
    cancelGameOverReturn();
    hideGameOverOverlay();
  }
  if (typeof window.clearBattleTransientEffects === 'function') window.clearBattleTransientEffects();
  if (typeof window.resetBattleCameraState === 'function') window.resetBattleCameraState();
  // ボス撃破後の自動帰還は、リタイアや別画面への遷移で戦闘だけ終了した場合も破棄する。
  // 残すと、次の探索中に突然島へ戻される可能性がある。
  if (bossReturnTimeoutId) {
    clearTimeout(bossReturnTimeoutId);
    bossReturnTimeoutId = null;
  }
  bossReturnScheduled = false;
  bossReturnAfterResults = false;
  bossChestReturnAfterResults = false;
  // 2026/09 追加: ボス撃破スローモーション等が万一残っていた場合の保険。
  if (typeof window.resetBattleTimeScale === 'function') window.resetBattleTimeScale();
  battleTutorialPracticeActive = false;
  if (battleTutorialCursorTimer !== null) {
    window.clearInterval(battleTutorialCursorTimer);
    battleTutorialCursorTimer = null;
  }
  closeConfirmDialog('retire');
  closeConfirmDialog('battle-retire'); // 2026/12/09 追加(戦闘リタイア)
  const battleTutorialHint = document.getElementById('battle-tutorial-hint');
  if (battleTutorialHint) battleTutorialHint.style.display = 'none';
  if (typeof window.hideTakeoTutorialCursor === 'function') window.hideTakeoTutorialCursor();
  if (typeof window.triggerSceneFadeReveal === 'function') window.triggerSceneFadeReveal(220);
  if (overlay) overlay.style.display = 'none';
  if (itemPanel) itemPanel.style.display = 'none';
  if (skillPanel) skillPanel.style.display = 'none';
  if (typeof window.clearBattleModels === 'function') window.clearBattleModels();
  // 2026/12/24: 戦闘終了時はココナッツ化を必ず解き、離脱中の味方を戻す。
  if (battleState && typeof (window as any).releaseCoconutTakeover === 'function') {
    battleState.enemies.forEach((en: BattleEnemy) => (window as any).releaseCoconutTakeover(en, 'end'));
  }
  // 食中毒: にげる・リタイアで抜けた場合だけ残りターンを持ち越す。
  // 勝ち・ゲームオーバーでは持ち越さない(次の戦闘は改めて3ターン)。
  if (typeof (window as any).setFoodPoisonCarryRounds === 'function') {
    (window as any).setFoodPoisonCarryRounds(
      battleState && (battleState as any).foodPoisonCarryOver && typeof battleState.foodPoisonRoundsLeft === 'number'
        ? battleState.foodPoisonRoundsLeft : null);
  }
  battleState = null;
  window.battleState = null; // 2026/09/01 追加
  syncFoodPoisonBattleBadge(); // 食中毒バッジをフィールド表示へ戻す
  // 2026/12/09 追加(ボスラッシュ20連戦): 「○戦目 / 20」表示を戦闘終了で隠す
  if (typeof (window as any).updateBossRushIndicator === 'function') (window as any).updateBossRushIndicator();
  // 2026/12/03 追加(da): 挑戦で退避していたパーティを、振り分けの前に戻す。
  if (typeof endMukimukiChallengeParty === 'function') endMukimukiChallengeParty();
  // 栄養総攻撃の属性は戦闘終了では消さない。食べた効果はステージ中続く。
  flushPendingRecruits(); // 2026/10/13 追加: 戦闘中につかまえた個体を、ここでパーティ/ボックスに加える
  setBattlePerforming(false); // 2026/12/06 追加: 演出中フェードアウトが次の戦闘へ残らないようにする
  nutritionAllOutPracticeActive = false; // 2026/12/04 追加(段階1・案2): 栄養の誘導実習の状態も戻す
  nutritionAllOutPracticePending = false;
  // 2026/12/04 追加(ec): 寄生虫のストーリー登場が戦闘側に残っていたら、モデル破棄の前に片付ける(保険)
  if (typeof window.clearBattleParasiteAppearances === 'function') window.clearBattleParasiteAppearances();
  // 2026/12/04 追加(海賊ステージ作り替え): 難破船101の周回ランク用に、この戦闘で
  // 失ったパーティHPを加算する(対象外では何もしない)。
  if (typeof (window as any).ship101TrackBattleEnd === 'function') (window as any).ship101TrackBattleEnd();
  // 2026/12/02 追加(技ログ): 戦闘の集計を出して片付ける。OFFなら何もしない。
  // (endBattleの先頭ではなくここに置く。先頭に置くと、test_suite.js/test_battle_timers.js が
  //  見る「endBattleの冒頭200文字」に hideBossSpeech が入らなくなるため。
  //  なお、戦闘終了時の残りHP/MPには、ここで加わった捕獲個体も含まれる)
  if (typeof window !== 'undefined' && typeof window.skillLogBattleEnd === 'function') window.skillLogBattleEnd();
  // 2026/11/21 追加: 戦闘中だけの状態(ぼうぎょ↓・すばやさ↓・毒・やけど・バフなど)は、戦闘が終わったらその場で消す。
  // (開始時にも消すが、終わった直後の画面や次の探索に、残ったターンを持ち越さないための二重の安全策)
  if (typeof window.getAllFighters === 'function') window.getAllFighters().forEach(resetFighterBattleStatus);
  takeoGuestActive = false; // タケオはあくまでゲスト参戦なので、戦闘が終わるたびに毎回外れる (2026/07/28 追加、2026/08/14 コメント更新)
  sweetPotatoGuestActive = false;
  sweetPotatoFighter = null;
  // 2026/12/03 追加(編成ボーナス): 戦闘が終わったら適用中のボーナスも手放す(次の戦闘で再計算する)
  if (typeof window.endPartyFormationBonus === 'function') window.endPartyFormationBonus();
  if (typeof window.updatePartyPanel === 'function') window.updatePartyPanel();
  // 2026/07/28 修正: 戦闘開始時に隠したparty-panelをフィールドに戻すタイミングで再表示する。
  // ただし島にいる場合(通常は無いが念のため)は表示しない。
  const fieldPartyPanel = document.getElementById('party-panel');
  const islandOpen = document.getElementById('island-overlay')?.style.display !== 'none';
  if (fieldPartyPanel && !islandOpen) fieldPartyPanel.style.display = 'block';
  // 2026/08/12 追加: 戦闘開始時に隠したdpad・「はなす」ボタンを、フィールドに戻すタイミングで
  // 再表示する。島にいる場合は島側の入退場処理が別途表示/非表示を管理しているので触らない。
  const battleMobileControls = document.getElementById('mobile-controls');
  const battleMobileAction   = document.getElementById('mobile-action');
  if (!islandOpen) {
    if (battleMobileControls) battleMobileControls.style.removeProperty('display');
    if (battleMobileAction)   battleMobileAction.style.removeProperty('display');
  }
  // 戦闘終了直後にすぐ再エンカウントしないよう猶予を設ける
  const graceMs = typeof window.ENCOUNTER_GRACE_MS === 'number' ? window.ENCOUNTER_GRACE_MS : 3000;
  encounterGraceUntil = performance.now() + graceMs;
  resumeExplorationBgm();
  // 2026/12/06 追加: 海上戦闘なら、文脈を戻して航行画面へ復帰させる (対象外では何もしない)
  if (typeof window !== 'undefined' && typeof (window as any).onSeaBattleEnd === 'function') (window as any).onSeaBattleEnd();
}
window.endBattle = endBattle;

/**
 * 2026/12/26修正(周CX): セーブ置き換え(競合控え復元・ファイル読み込み)の
 * 適用が戦闘中へ割り込んだら、置き換え前の戦闘を報酬なしで畳む。
 * 設定の入口自体は戦闘中に出ないが、ファイル読み込みの適用待ちや
 * 協力・アリーナのマッチ成立と重なると割り込み得る。畳まないと
 * 置き換え前の敵・行動キュー・捕獲保留が残り、勝利報酬・経験値・
 * 捕獲が置き換え後の冒険へ付いていた(周CP〜CTの戦闘版)。
 * 数値・報酬・解放条件・セーブ形式は変えない(未決着の戦闘を
 * リタイアと同じく報酬なしで終わらせるだけ)。
 */
// 2026/12/26修正(周DI): 決着後の結果画面(電波レベルアップ→勝利
// リザルト→進化演出→図鑑登録)の世代。セーブ置き換えで進め、旧結果の
// 続き(リザルト表示・ボス帰還・図鑑登録・ステージ9ゲート)が置き換え後の
// 冒険へ進まないようにする(周CCの挑戦世代・周DFのepochと同じ作法)。
let battleResultDisplayGeneration = 0;
let battleVictoryCloseHandler: (() => void) | null = null;
let evolutionModalCancel: (() => void) | null = null;

/**
 * 2026/12/26修正(周DI): 結果画面表示中にセーブが置き換わったら、結果
 * モーダルと控えを続きを呼ばずに畳む。従来は戦闘自体だけ畳まれ、勝利・
 * 進化・電波・図鑑登録モーダルが置き換え後の冒険の上に残り、閉じると
 * 置き換え前の進化演出・帰還・図鑑登録が成立していた。図鑑登録は
 * endBattle 後(battleState=null)に出るため、戦闘の有無によらず畳む。
 * 報酬・経験値・進化・登録自体は決着時点で付与済みで、ここで消えるのは
 * 表示と控えだけ。数値・判定・報酬・解放条件・セーブ形式は変えない。
 */
function foldBattleResultDisplaysForSaveRestore(): void {
  battleResultDisplayGeneration++;
  const victoryModal = document.getElementById('battle-victory-modal');
  if (victoryModal) victoryModal.style.display = 'none';
  if (battleVictoryCloseHandler) {
    const victoryCloseBtn = document.getElementById('btn-battle-victory-close');
    if (victoryCloseBtn) victoryCloseBtn.removeEventListener('click', battleVictoryCloseHandler);
    battleVictoryCloseHandler = null;
  }
  if (evolutionModalCancel) {
    const cancelEvolution = evolutionModalCancel;
    evolutionModalCancel = null;
    cancelEvolution();
  }
  const evolutionModal = document.getElementById('evolution-modal');
  if (evolutionModal) evolutionModal.style.display = 'none';
  if (typeof (window as any).cancelDenpaStatusModalForSaveRestore === 'function') {
    (window as any).cancelDenpaStatusModalForSaveRestore();
  }
  const dexEl = document.getElementById('dex-new-registration') as
    (HTMLElement & { _pendingOnClose?: (() => void) | null }) | null;
  if (dexEl) {
    dexEl.style.display = 'none';
    dexEl._pendingOnClose = null;
  }
  if (typeof levelUpResultsQueue !== 'undefined') levelUpResultsQueue = [];
  if (typeof pendingDexNewRegistrations !== 'undefined') pendingDexNewRegistrations = [];
  if (typeof pendingBattleDrops !== 'undefined') pendingBattleDrops.length = 0;
  battleLoreSnapshot = {};
  window.lastBattleRewardExp = 0;
  window.lastBattleRewardCoins = 0;
  // 2026/12/26修正(周DU): ボス登場カード・勝利シーケンスの印・クリア
  // 表示待ち・島帰還後の一幕保留・倒れる演出の保険タイマー先も畳む。
  // 戦闘が終わった後(battleState=null)でもカードや一幕保留は残り得て、
  // 倒れる保険タイマー(5秒)は更新が止まっても発火するため、残すと
  // 置き換え前の宝箱出現・帰還・クリア一幕が置き換え後の冒険で
  // 成立していた。クリア記録自体は勝利確定時点で保存済み(周BK/CQ)。
  if (typeof hideBossIntroCard === 'function') hideBossIntroCard();
  (window as any).bossIntroSequenceActive = false;
  (window as any).__bossVictorySequenceActive = false;
  (window as any).onDialogueLineShown = undefined;
  const bossTalkBox = document.getElementById('dialogue-box');
  if (bossTalkBox) bossTalkBox.classList.remove('boss-talk');
  if (typeof (window as any).discardPendingStageClearPresentation === 'function') {
    (window as any).discardPendingStageClearPresentation();
  }
  (window as any).pendingStageClearCelebration = null;
  // 獲得台帳も置き換え前の入場の控え(仲間・装備の同一性で差分を取る)
  // のため、残すと置き換え後のクリア結果に旧冒険の獲得が混ざる。
  if (typeof (window as any).discardStageRunLedger === 'function') {
    (window as any).discardStageRunLedger();
  }
  const defeating = Array.isArray((window as any).defeatingModels)
    ? (window as any).defeatingModels : [];
  for (const model of defeating) {
    const da = model && model.userData && model.userData.defeatAnim;
    if (da) da.fallDone = null;
  }
}

function resetBattleStateForSaveRestore(): void {
  // 周DI: 結果画面は battleState が消えた後にも残るため、早期returnより
  // 前に必ず畳む(図鑑登録・電波ステータス表示中の置き換えを含む)。
  foldBattleResultDisplaysForSaveRestore();
  const pvpActive = typeof (window as any).isPvpBattleActive === 'function'
    && (window as any).isPvpBattleActive();
  if (!battleState && !pvpActive) {
    if (itemPanel) itemPanel.style.display = 'none';
    if (skillPanel) skillPanel.style.display = 'none';
    closeBattleMenu();
    return;
  }
  if (pvpActive && typeof (window as any).pvpRetireBattle === 'function') {
    (window as any).pvpRetireBattle();
  }
  if (battleState) {
    discardPendingActions(); // 選択済みアイテムは消費せず返す(逃走・リタイアと同じ)
    turnQueue = [];
    activeFighter = null;
    // 戦闘中につかまえた個体も報酬にしない(endBattle の加入処理へ渡さない)
    if (typeof (window as any).discardPendingRecruits === 'function') {
      (window as any).discardPendingRecruits();
    }
    if (typeof (window as any).settleBattleEndPoses === 'function') {
      (window as any).settleBattleEndPoses();
    }
    endBattle();
  }
  if (itemPanel) itemPanel.style.display = 'none';
  if (skillPanel) skillPanel.style.display = 'none';
  closeBattleMenu();
  if (typeof (window as any).openIslandOverlay === 'function') {
    (window as any).openIslandOverlay();
  }
}
(window as any).resetBattleStateForSaveRestore = resetBattleStateForSaveRestore;

/**
 * 戦闘終了後の演出をまとめて呼ぶ入り口 (2026/08/06 追加、同日中に順序を再修正)。
 * 「レベルアップ結果 → 戦闘終了(フィールドに戻る) → 図鑑の新規登録」の順で呼ぶ。
 */
/**
 * 勝利後、報酬画面へ切り替える前に味方を前へ出して短い勝利ポーズを見せる。
 * 一度に全員を大きく動かすと画面が混みやすいため、1人ずつ焦点を渡す。
 */
function showVictoryTeamPoseSequence(onDone: () => void): void {
  // 2026/12/24 修正(周R): 協力で離脱済み(coopRetired)の味方は本体が
  // 消えているため、勝利ポーズに混ぜない。生存かつ未離脱のみ。
  const fighters: Fighter[] = (typeof window.getAllFighters === 'function')
    ? window.getAllFighters().filter((f: Fighter) => f.hp > 0 && !(f as any).coopRetired)
    : [];
  const findModelFn = window.findModelFor;
  const models: any[] = fighters
    .map((f: Fighter) => (typeof findModelFn === 'function' ? findModelFn(f) : null))
    .filter((m: any) => !!m);
  if (!models.length) { onDone(); return; }

  // 2026/10/20 作り直し: 全員がカメラへ振り返り、そろってジャンプして腕を上げる(動きの計算は battle-effects.ts の computeVictoryPose)。
  // 以前は1人ずつ前へ出して体を少し傾けるだけで、背中を向けたまま揺れて見えるのが「変な感じ」だった。
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  battleActionVariant = 'wide';
  if (typeof window.resetAllAllyPoses === 'function') window.resetAllAllyPoses();
  setBattleActionStatus('しょうり！', 'result');

  const stagger: number = typeof window.VICTORY_POSE_STAGGER_MS === 'number' ? window.VICTORY_POSE_STAGGER_MS : 90;
  const poseMs: number = typeof window.VICTORY_POSE_MS === 'number' ? window.VICTORY_POSE_MS : 1500;
  const total = poseMs + stagger * (models.length - 1) + 120;
  const start = battleNow();
  models.forEach((m: any, i: number) => {
    // loop16: かばう戻り途中の残留を消し、開始位置から定位置へ寄せる
    delete m.userData.coverAnim; delete m.userData.counterAnim; delete m.userData.hitAnim;
    m.userData.victoryAnim = { start, delay: i * stagger, i, fromX: m.position.x, fromZ: m.position.z };
  });
  // loop46: きらめきだけ実時間タイマー(280+i*stagger)で、ポーズ本体の
  // 仮想時計(battleNow、基準0.75×倍速)とずれていた。1倍速では跳び開始
  // (仮想280ms)より70ms早く、2倍速では140ms遅く出て、縦持ち・タブ
  // 非表示の裏でも消費されていた。下の poll で仮想時刻が跳び開始へ
  // 達したときに1回だけ出す(表示時間・ポーズ長は不変)。
  const victorySparkled = new Set<number>();

  const realStart = performance.now();
  // loop27: 実時間上限(4.5秒)から縦持ちゲート裏の時間を除く。ゲート裏で
  // 上限だけ消費され、横に戻した瞬間にポーズが打ち切られていた。
  let poseBlockedMs = 0;
  let poseLastPollAt = realStart;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    models.forEach((m: any) => {
      delete m.userData.victoryAnim;
      // 勝利ポーズで止めた主人公素材クリップを再開する(レベルアップ/リザルトで止まったままだった)
      if (m.userData.isBlockyHero) m.userData.blockyMixerPaused = false;
      if (m.userData.armL && m.userData.armR) {
        // 2026/12/12 修正(主人公モーション点検): 腕は基準姿勢へ戻す(0へ戻すと
        // 大福おばけ姿など基準で腕を開いている形態の姿勢が崩れる)
        const armBase = m.userData.victoryArmBase;
        if (armBase) {
          m.userData.armL.rotation.set(armBase.lx, m.userData.armL.rotation.y, armBase.lz);
          m.userData.armR.rotation.set(armBase.rx, m.userData.armR.rotation.y, armBase.rz);
          delete m.userData.victoryArmBase;
        } else {
          m.userData.armL.rotation.set(0, 0, 0);
          m.userData.armR.rotation.set(0, 0, 0);
        }
      }
    });
    if (typeof window.resetAllAllyPoses === 'function') window.resetAllAllyPoses();
    models.forEach((m: any) => { m.position.y = 0; });
    // loop47: ポーズ終了→リザルトの200msも実時間で、縦持ち・タブ
    // 非表示の裏でリザルトが開いていた(勝利会話・戦闘後遷移と同じ
    // 横展開)。保留タイマーで数え、予約時と同じ戦闘の間だけ進める
    // (中断されたらリザルトへ進まない従来の約束は保つ。200msは不変)。
    const poseState = (typeof battleState !== 'undefined') ? battleState : null;
    portraitHeldTimeout(() => {
      if (poseState && (typeof battleState === 'undefined' || battleState !== poseState)) return;
      onDone();
    }, 200);
  };
  // 演出の時計(battleNow)が遅くなっていても(スローモーションの名残)、実時間で最大4.5秒を超えて待たない
  const poll = () => {
    const nowReal = performance.now();
    // loop38: タブ非表示中はrAF自体が止まるため、復帰時の大きな間隔
    // (戦闘時計のdt上限250msと同じ目安超え)も保留として除く。でないと
    // 実時間上限だけ消費され、戻った瞬間に勝利ポーズが打ち切られていた。
    if ((typeof (window as any).isPortraitOrientationBlocked === 'function'
      && (window as any).isPortraitOrientationBlocked())
      || nowReal - poseLastPollAt > 250) {
      poseBlockedMs += Math.max(0, nowReal - poseLastPollAt);
    }
    poseLastPollAt = nowReal;
    const poseElapsed = battleNow() - start;
    models.forEach((m: any, i: number) => {
      if (victorySparkled.has(i) || poseElapsed < 280 + i * stagger) return;
      victorySparkled.add(i);
      if (!finished && m.userData.victoryAnim && typeof window.spawnElementEffect === 'function') {
        window.spawnElementEffect(m, 'light', { offsetY: 0.25 });
      }
    });
    if (poseElapsed >= total || nowReal - realStart - poseBlockedMs > (typeof window.VICTORY_REAL_CAP_MS === 'number' ? window.VICTORY_REAL_CAP_MS : 4500)) finish();
    else requestAnimationFrame(poll);
  };
  requestAnimationFrame(poll);
}

function showPostBattlePopups(onDone: () => void): void {
  // 周DI: 結果表示中にセーブが置き換わったら、旧結果の帰還・図鑑登録・
  // リザルト表示を置き換え後の冒険へ進めない(戦闘自体は置き換え側で
  // 畳み済み。ボスラッシュ・無限の島の finish もここで止まる)。
  const resultGen = battleResultDisplayGeneration;
  const afterBattleEnds = () => {
    if (resultGen !== battleResultDisplayGeneration) return;
    const returnToIsland = bossReturnAfterResults; // endBattle が false に戻すので、先に控える
    const chestWatch = bossChestReturnAfterResults;
    onDone(); // 戦闘画面を閉じてフィールド/島に戻す
    // loop36: リザルト後の帰還350msが実時間で、縦持ちゲート裏で島へ戻り
    // 帰還トースト・クリア祝いが消費されていた(協力終了loop27・アリーナ
    // 戦後loop33と同じ)。横向きの時間で数える(350ms自体は不変)。
    if (returnToIsland) portraitHeldTimeout(returnToIslandAfterBoss, 350);
    if (chestWatch) startBossChestReturnWatch(); // 宝箱が残っている間は自動帰還せず見張る
    if (typeof window.showDexRegistrationQueueThen === 'function') {
      window.showDexRegistrationQueueThen(() => {});
    }
    // 2026/08/06 追加: ステージ9のような「小さな決戦アリーナ」で、通常戦(isBoss:false)の
    // 勝利後に次のゲートを出す等の処理をしたい場合の汎用フック。普段はnullなので何も起きない。
    // 2026/12/08 修正(夜間監査): ステージ9アリーナで全滅・リタイアするとフックが残り、
    // 別ステージで雑魚に勝ったときにステージ9の次ゲートが誤出現していた。
    // 発火は「ステージ9のフィールドにいる」ときだけに限定し、それ以外では破棄する。
    if (typeof window.onArenaEnemyCleared === 'function') {
      const cb = window.onArenaEnemyCleared;
      window.onArenaEnemyCleared = null;
      if (currentStageNo === 9 && currentMapMode === 'stage') cb();
    }
  };

  const proceedToResults = () => {
    if (resultGen !== battleResultDisplayGeneration) return; // 周DI: 置き換え後は旧リザルトを開かない
    // レベルアップした仲間がいれば、画像1の電波人間風ステータス画面を1人ずつ表示してじっくり確認
    const results: LevelUpResult[] = (typeof levelUpResultsQueue !== 'undefined') ? [...levelUpResultsQueue] : [];
    if (results.length > 0 && typeof window.showDenpaLevelUpSequence === 'function') {
      window.showDenpaLevelUpSequence(results, 0, () => {
        showBattleVictoryResults(afterBattleEnds);
      });
    } else {
      showBattleVictoryResults(afterBattleEnds);
    }
  };

  showVictoryTeamPoseSequence(proceedToResults);
}

/**
 * 戦闘勝利リザルト画面 (2026/09 刷新)。
 * 以前はレベルアップしたキャラだけを1人ずつ3Dお披露目する演出だったが、
 * 「個別ポップアップ廃止・パーティ全員の成長を1画面にまとめる」方針に合わせて、
 * 獲得コイン・経験値と、パーティ全員(レベルアップしていないメンバーも含む)の
 * アイコン・レベル・経験値バーを1つのクラシックRPGウィンドウにまとめて表示する。
 * レベルアップしたメンバーには「LEVEL UP!」バッジとステータス上昇量、
 * とくぎ習得・進化があればその場にバッジで表示する。
 * 誰も戦えなかった(パーティが全員ボックス等で参加していない)場合はそのまま onDone を呼ぶ。
 */
function showBattleVictoryResults(onDone: () => void): void {
  const results: LevelUpResult[] = (typeof levelUpResultsQueue !== 'undefined') ? levelUpResultsQueue : [];
  if (typeof levelUpResultsQueue !== 'undefined') levelUpResultsQueue = [];

  const modal = document.getElementById('battle-victory-modal');
  const fighters: Fighter[] = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
  if (!modal || !fighters.length) { onDone(); return; }
  // loop26: 縦持ちゲート裏で経験値バーの遷移開始と習得音が進んでしまい、
  // 横に戻したときには見せ場が終わっていた(進化モーダルの保留と同じ扱い)。
  // ゲート中は残り時間を消費せず、横復帰で続きから進める(表示時間は不変)。
  const victoryHeldTimeout = (fn: () => void, ms: number): void => {
    let remainMs = ms;
    const tick = () => {
      const blocked = (typeof (window as any).isPortraitOrientationBlocked === 'function'
        && (window as any).isPortraitOrientationBlocked())
        || (typeof document !== 'undefined' && document.hidden); // loop38: 非表示でも消費しない
      if (blocked) { setTimeout(tick, 100); return; }
      if (remainMs > 100) { remainMs -= 100; setTimeout(tick, 100); return; }
      setTimeout(fn, Math.max(0, remainMs));
    };
    tick();
  };
  // 2026/11/11 追加: 勝利したら味方が全員カメラの方へ向き直って、にっこり顔になる
  // 2026/12/24 修正(周R): ひんし・協力離脱済みは向き直らせない。
  // 生存かつ未離脱(coopRetiredでない)味方だけを対象にする。
  (window.allyModels || []).forEach((model: any) => {
    if (!model || !model.userData) return;
    const fighter = model.userData.fighter;
    if (fighter && (fighter.hp <= 0 || fighter.coopRetired)) return;
    if (model.userData.fainted) return;
    if (typeof window.setCharacterEmotion === 'function') window.setCharacterEmotion(model, 'happy', 8000);
    model.userData.faceCameraYaw = (model.userData.baseX ?? model.position.x) <= 0 ? 0.42 : -0.42;
  });
  // 2026/10/13 追加: リザルトが表示される間(フェードイン中)、倒した敵のHPバーが VICTORY の文字に重なって見えていた
  const enemyHpFloatOnVictory = document.getElementById('enemy-hp-float');
  if (enemyHpFloatOnVictory) enemyHpFloatOnVictory.style.display = 'none';

  if (typeof window.SFX !== 'undefined' && typeof window.SFX.levelUp === 'function' && results.length) window.SFX.levelUp();
  if (results.length && typeof window.HAPTICS !== 'undefined') window.HAPTICS.levelUp();
  // 2026/08/03追加、2026/08/04再復元: とくぎ解放があれば、レベルアップ音の少し後に専用の効果音を重ねる
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.skillReady === 'function' && results.some((r: LevelUpResult) => r.skillUnlocked)) {
    victoryHeldTimeout(() => window.SFX.skillReady(), 260);
  }

  const gainedExp   = typeof window.lastBattleRewardExp   === 'number' ? window.lastBattleRewardExp   : 0;
  const gainedCoins = typeof window.lastBattleRewardCoins === 'number' ? window.lastBattleRewardCoins : 0;
  // 2026/12/02 追加(ダイヤショップ刷新): けいけんブーストは勝利した戦い1回ぶん使う。
  // 2026/12/24修正(周M): 消費は経験値を得た時点で済んでいる
  // (battle-commands.ts resolveExpBoostForBattle)。ここでは残り表示だけを行い、
  // 二重に減らさない。逃走・全滅でも消費済みのため、ブースト残量は表示と一致する。
  const expBoostShop = (typeof (window as any).consumables !== 'undefined') ? (window as any).consumables : null;
  const expBoostKind = (window as any).expBoostConsumedKind as ('gold' | 'normal' | null | undefined);
  const expBoostGoldActive = !!expBoostShop && expBoostKind === 'gold';
  const expBoostActive = !!expBoostShop && expBoostKind === 'normal';
  const rewardsEl = document.getElementById('battle-victory-rewards');
  if (rewardsEl) {
    // 2026/09/16 修正: 「コイン/経験値の獲得数字が一瞬で確定表示されるのは味気ない」との
    // 指摘を受け、0から目標値までシャリシャリ増えるカウントアップ表示に変更。
    // 数字部分だけ後からJSで書き換えられるよう、値をspanのdata属性に持たせておく。
    rewardsEl.innerHTML = `コイン <span class="battle-victory-coin" data-count-to="${gainedCoins}">+0</span> 経験値 <span class="battle-victory-exp" data-count-to="${gainedExp}">+0</span>（みかた全員）${(expBoostGoldActive && gainedExp > 0) ? ` けいけんブースト・ゴールド のこり${expBoostShop.expBoostGoldBattles}戦` : ((expBoostActive && gainedExp > 0) ? ` けいけんブースト のこり${expBoostShop.expBoostBattles}戦` : '')}`;
    if (typeof window.animateNumberCountUp === 'function') {
      const coinEl = rewardsEl.querySelector('.battle-victory-coin') as HTMLElement | null;
      const expEl  = rewardsEl.querySelector('.battle-victory-exp') as HTMLElement | null;
      if (coinEl) window.animateNumberCountUp(coinEl, gainedCoins, { prefix: '+', duration: 700 });
      if (expEl)  window.animateNumberCountUp(expEl,  gainedExp,  { prefix: '+', duration: 700, delay: 120 });
    } else {
      rewardsEl.innerHTML = `コイン <span class="battle-victory-coin">+${gainedCoins}</span> 経験値 <span class="battle-victory-exp">+${gainedExp}</span>（みかた全員）`;
    }
  }

  // 2026/12/07 変更(豆知識の表示場所): 捕獲時の豆知識は図鑑登録ポップアップ
  // (捕獲の発表画面)で見せる形に戻した。リザルトでは、この戦闘で新しく開いた
  // 設定断片だけを知らせる。初めて登録される種族の分はポップアップ側で出すので、
  // ここでは控えたままにして、ポップアップが取り出す。
  const loreUnlockLines: { name: string; tier: number; text: string }[] = [];
  if (typeof (window as any).queueNewLoreUnlocks === 'function') {
    Object.keys(battleLoreSnapshot).forEach((nm) => (window as any).queueNewLoreUnlocks(nm, battleLoreSnapshot[nm]));
  }
  battleLoreSnapshot = {};
  const popupBoundNames = new Set<string>(
    ((typeof pendingDexNewRegistrations !== 'undefined') ? pendingDexNewRegistrations : [])
      .map((t: any) => t && t.name).filter(Boolean) as string[]);
  if (typeof (window as any).peekLoreUnlocks === 'function') {
    const queued = (window as any).peekLoreUnlocks() as { name: string; tier: number }[];
    const handledNames = new Set<string>();
    queued.forEach((u) => {
      if (popupBoundNames.has(u.name)) return;
      const lore = (typeof (window as any).getMonsterLore === 'function') ? (window as any).getMonsterLore(u.name) : null;
      const text = lore && lore[u.tier] ? lore[u.tier] : '';
      if (text) loreUnlockLines.push({ name: u.name, tier: u.tier, text });
      handledNames.add(u.name);
    });
    handledNames.forEach((nm) => (window as any).consumeLoreUnlocks(nm));
  }
  // 味方の行に付ける分(その子の行の下に出す)と、独立した行で出す分に分ける
  const fighterSpecies = new Set<string>(fighters.map((f: Fighter) => f.typeRef && f.typeRef.name).filter(Boolean) as string[]);
  const loreBySpecies = new Map<string, string[]>();
  const loreBlockLines: string[] = [];
  loreUnlockLines.forEach((u) => {
    if (fighterSpecies.has(u.name)) {
      if (!loreBySpecies.has(u.name)) loreBySpecies.set(u.name, []);
      loreBySpecies.get(u.name)!.push(`📖 設定が開いた：${u.text}`);
    } else {
      loreBlockLines.push(`📖 ${u.name} の設定が開いた：${u.text}`);
    }
  });
  const knowledgeEl = document.getElementById('battle-victory-knowledge');
  if (knowledgeEl) {
    if (loreBlockLines.length > 0) {
      knowledgeEl.innerHTML = loreBlockLines.map((line: string) =>
        `<div class="battle-victory-knowledge-line">${escapeHtml(line)}</div>`).join('');
      knowledgeEl.style.display = 'block';
    } else {
      knowledgeEl.innerHTML = '';
      knowledgeEl.style.display = 'none';
    }
  }

  // 2026/12/06 追加(宝箱見直し Phase 3): 戦闘ドロップ (雑魚専用装備) の表示。
  // 撃破ドロップ・捕獲時の所持どちらも pendingBattleDrops に積まれている。1行ずつ出して消費する。
  const dropsEl = document.getElementById('battle-victory-drops');
  const dropLines = (typeof pendingBattleDrops !== 'undefined') ? pendingBattleDrops.slice() : [];
  if (typeof pendingBattleDrops !== 'undefined') pendingBattleDrops.length = 0;
  if (dropsEl) {
    if (dropLines.length > 0) {
      dropsEl.innerHTML = dropLines.map((line: string) =>
        `<div class="battle-victory-drop-line">${escapeHtml(line)}</div>`).join('');
      dropsEl.style.display = 'block';
    } else {
      dropsEl.innerHTML = '';
      dropsEl.style.display = 'none';
    }
  }

  const maxLv = typeof window.MAX_LEVEL === 'number' ? window.MAX_LEVEL : 50;
  const listEl = document.getElementById('battle-victory-party-list');
  if (listEl) {
    listEl.innerHTML = fighters.map((f: Fighter) => {
      const r = results.find((res: LevelUpResult) => res.fighter === f);
      const iconUrl = (typeof window.getFighterIconUrl === 'function') ? window.getFighterIconUrl(f) : '';
      const nextExp = (typeof window.calcNextExp === 'function') ? window.calcNextExp(f.level) : 0;
      const pct = (f.level >= maxLv || !nextExp) ? 100 : Math.max(2, Math.min(100, Math.round((f.exp / nextExp) * 100)));

      const lvLabel = r
        ? `Lv.${r.startLevel} <span class="battle-victory-lv-arrow">→</span> <span class="battle-victory-lv-new">Lv.${f.level}</span>`
        : `Lv.${f.level}`;
      const levelUpBadge = r ? `<span class="battle-victory-levelup-badge">レベルアップ！</span>` : '';
      // 2026/12/05 修正(実機報告): 狭い画面では行の折り返しが「最大MP」の文字の途中
      // (「最/大MP」)に来て割れて見えた。各項目を .battle-victory-stat-item で包み、
      // 項目の途中では割れず項目単位で折り返すようにする(CSS側で nowrap)。
      const statRow = r ? `<div class="battle-victory-stat-row">${r.hpGrow > 0 ? `<span class="battle-victory-stat-item">最大HP <b>${r.hpBefore ?? f.maxHp - r.hpGrow} → ${r.hpAfter ?? f.maxHp}</b></span>` : ''}${r.atkGrow > 0 ? `<span class="battle-victory-stat-item">こうげき <b>${r.atkBefore ?? f.atk - r.atkGrow} → ${r.atkAfter ?? f.atk}</b></span>` : ''}${(() => { const defOfV = (maxHp: number, atk: number) => (typeof window.getDefenseStat === 'function') ? window.getDefenseStat({ maxHp, atk }) : Math.round(maxHp * 0.2 + atk * 0.45); const defB = defOfV(r.hpBefore ?? f.maxHp - r.hpGrow, r.atkBefore ?? f.atk - r.atkGrow); const defA = defOfV(r.hpAfter ?? f.maxHp, r.atkAfter ?? f.atk); return defA > defB ? `<span class="battle-victory-stat-item">ぼうぎょ <b>${defB} → ${defA}</b></span>` : ''; })()}${r.mpGrow > 0 ? `<span class="battle-victory-stat-item">最大MP <b>${r.mpBefore ?? f.maxMp - r.mpGrow} → ${r.mpAfter ?? f.maxMp}</b></span>` : ''}</div>` : '';
      const evolveBadge = r && r.evolved ? `<div class="battle-victory-badge evolve">しんか！</div>` : '';
      const rarityBadge = r && r.rarityUp ? `<div class="battle-victory-badge rarity">★ レアリティ上昇！</div>` : '';
      const skillBadge  = r && r.skillUnlocked
        ? `<div class="battle-victory-badge skill">とくぎ${r.learnedSkill ? `「${escapeHtml(r.learnedSkill.name)}」` : ''} かいほう！</div>`
        : '';

      return `
        <div class="battle-victory-row${r ? ' leveled' : ''}">
          <img class="battle-victory-icon" src="${iconUrl}" alt="${escapeHtml(f.name)}">
          <div class="battle-victory-row-main">
            <div class="battle-victory-row-top">
              <span class="battle-victory-name">${escapeHtml(f.name)}</span>
              <span class="battle-victory-lv">${lvLabel}</span>
              ${levelUpBadge}
            </div>
            <div class="battle-victory-expbar-outer"><div class="battle-victory-expbar-inner" data-target-pct="${pct}" style="width:${r ? 0 : pct}%;"></div></div>
            ${statRow}
            ${evolveBadge}${rarityBadge}${skillBadge}
            ${(loreBySpecies.get((f.typeRef && f.typeRef.name) || '') || []).map((l: string) => `<div class="battle-victory-lore-line">${escapeHtml(l)}</div>`).join('')}
          </div>
        </div>
      `;
    }).join('');

    // レベルアップしたメンバーの経験値バーだけ、0%から実際の値へアニメーションさせる
    requestAnimationFrame(() => {
      victoryHeldTimeout(() => {
        listEl.querySelectorAll('.battle-victory-expbar-inner').forEach((el: Element) => {
          const bar = el as HTMLElement;
          bar.style.width = `${bar.dataset.targetPct || '0'}%`;
        });
      }, 120);
    });
  }

  modal.style.display = 'flex';
  const victoryScrollEl = document.getElementById('battle-victory-scroll');
  if (victoryScrollEl) victoryScrollEl.scrollTop = 0;

  const closeBtn = document.getElementById('btn-battle-victory-close') as HTMLButtonElement | null;
  const onClose = () => {
    modal.style.display = 'none';
    if (closeBtn) closeBtn.removeEventListener('click', onClose);
    if (battleVictoryCloseHandler === onClose) battleVictoryCloseHandler = null;

    // 2026/08/17 追加: 進化した仲間がいる場合、リザルト画面の後に専用進化演出を順次再生
    const evolvedEntries = results.filter((r: LevelUpResult) => r.evolved);
    if (evolvedEntries.length > 0) {
      showEvolutionSequence(evolvedEntries, 0, onDone);
    } else {
      onDone();
    }
  };
  // 周DI: 表示中にセーブが置き換わったら畳み側からこの処理を外せるよう控える
  battleVictoryCloseHandler = onClose;
  if (closeBtn) closeBtn.addEventListener('click', onClose);
}

/**
 * 進化した仲間たちのシネマティック変身演出を順次再生する (2026/08/17 追加)
 */
function showEvolutionSequence(entries: LevelUpResult[], index: number, onDone: () => void): void {
  if (index >= entries.length) {
    if (onDone) onDone();
    return;
  }
  showEvolutionModal(entries[index]!, () => {
    showEvolutionSequence(entries, index + 1, onDone);
  });
}

/**
 * 1体のモンスターの進化演出モーダルを表示する (2026/08/17 追加)
 */
function showEvolutionModal(entry: LevelUpResult, onComplete: () => void): void {
  const modal      = document.getElementById('evolution-modal');
  const promptEl   = document.getElementById('evolution-stage-prompt');
  const auraEl     = document.getElementById('evolution-light-aura');
  const iconEl     = document.getElementById('evolution-monster-icon') as HTMLImageElement | null;
  const titleEl    = document.getElementById('evolution-main-title');
  const textEl     = document.getElementById('evolution-congrats-text');
  const statsEl    = document.getElementById('evolution-stats-boost');
  const skillEl    = document.getElementById('evolution-skill-unlock');
  const closeBtn   = document.getElementById('btn-evolution-close') as HTMLButtonElement | null;

  if (!modal || !iconEl) {
    if (onComplete) onComplete();
    return;
  }

  // 初期化: 進化前の姿でパルス発光を開始
  if (promptEl) promptEl.textContent = 'おや……？ ようすが……！';
  iconEl.src = entry.preEvoIconUrl || ((typeof window.getFighterIconUrl === 'function') ? window.getFighterIconUrl(entry.fighter) : '');
  iconEl.className = 'pulsing';
  if (auraEl) auraEl.className = 'active';
  if (titleEl) titleEl.textContent = `${entry.preEvoName || entry.fighter.name}`;
  if (textEl) textEl.textContent = 'からだじゅうが まぶしい光につつまれている……！';
  if (statsEl) statsEl.innerHTML = '';
  if (skillEl) skillEl.style.display = 'none';
  if (closeBtn) closeBtn.style.display = 'none';
  modal.style.display = 'flex';

  if (typeof window.SFX !== 'undefined' && typeof window.SFX.fanfare === 'function') window.SFX.fanfare();

  // loop25: 縦持ちゲート裏で変身・閉じるボタン表示が進んでしまい、横に
  // 戻したときには進化の見せ場が終わっていた(合成・料理の保留と同じ扱い)。
  // ゲート中は残り時間を消費せず、横復帰で続きから進める(表示時間は不変)。
  const evolutionHeldTimeout = (fn: () => void, ms: number): void => {
    let remainMs = ms;
    const tick = () => {
      const blocked = (typeof (window as any).isPortraitOrientationBlocked === 'function'
        && (window as any).isPortraitOrientationBlocked())
        || (typeof document !== 'undefined' && document.hidden); // loop38: 非表示でも消費しない
      if (blocked) { setTimeout(tick, 100); return; }
      if (remainMs > 100) { remainMs -= 100; setTimeout(tick, 100); return; }
      setTimeout(fn, Math.max(0, remainMs));
    };
    tick();
  };

  // 周DI: 表示中にセーブが置き換わったら変身タイマーを止める
  // (畳み用キャンセルの控えは onCloseClick 定義後に置く)。
  let evolutionCancelled = false;

  // 1.8秒後、変身（ホワイトアウト・姿の切り替え・ファンファーレ）
  evolutionHeldTimeout(() => {
    if (evolutionCancelled) return;
    if (typeof window.triggerScreenFlashGlobal === 'function') window.triggerScreenFlashGlobal('#ffffff', 0.95);
    if (typeof window.triggerCameraShake === 'function') window.triggerCameraShake(0.18);
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.evolve === 'function') window.SFX.evolve();

    const postName = entry.postEvoName || entry.fighter.name;
    iconEl.src = entry.postEvoIconUrl || ((typeof window.getFighterIconUrl === 'function') ? window.getFighterIconUrl(entry.fighter) : '');
    iconEl.className = 'flash-evolve';

    if (promptEl) promptEl.textContent = 'おめでとう！ しんかした！';
    if (titleEl) titleEl.textContent = `【${postName}】`;
    if (textEl) textEl.innerHTML = `<strong>${entry.preEvoName || 'モンスター'}</strong> は <strong>${postName}</strong> にしんかした！`;

    // ステータス上昇バッジ
    if (statsEl) {
      statsEl.innerHTML = `
        <div class="evo-stat-badge">HP <span class="grow">+${entry.hpBoost || Math.round(entry.fighter.maxHp * 0.3)}</span></div>
        <div class="evo-stat-badge">こうげき <span class="grow">+${entry.atkBoost || Math.round(entry.fighter.atk * 0.3)}</span></div>
      `;
    }

    // 専用強化技の習得案内
    if (skillEl) {
      if (entry.learnedSkill) {
        // 2026/12/13 追加(ユーザー指示): 消費MPはレベル帯で増えるため、
        // 習得案内も実際の消費量 (config.ts の共通定義) で出す。
        const learnedMpCost = (typeof window.skillMpCostForLevel === 'function')
          ? window.skillMpCostForLevel(entry.learnedSkill.mpCost, entry.fighter.level || 1)
          : entry.learnedSkill.mpCost;
        skillEl.innerHTML = `
          <div class="skill-title">専用とくぎ習得！「${entry.learnedSkill.name}」</div>
          <div>${entry.learnedSkill.desc || ''} (消費MP: ${learnedMpCost})</div>
        `;
        skillEl.style.display = 'block';
      } else {
        skillEl.style.display = 'none';
      }
    }

    // 閉じるボタンを表示
    evolutionHeldTimeout(() => {
      if (evolutionCancelled) return; // 周DI: 畳まれた後にボタンを出さない
      if (closeBtn) closeBtn.style.display = 'inline-block';
    }, 400);
  }, 1800);

  const onCloseClick = () => {
    if (closeBtn) closeBtn.removeEventListener('click', onCloseClick);
    evolutionModalCancel = null;
    modal.style.display = 'none';
    if (auraEl) auraEl.className = '';
    iconEl.className = '';
    if (onComplete) onComplete();
  };
  // 周DI: 続き(onComplete)を呼ばずに畳めるよう控える
  evolutionModalCancel = () => {
    evolutionCancelled = true;
    if (closeBtn) closeBtn.removeEventListener('click', onCloseClick);
    modal.style.display = 'none';
    if (auraEl) auraEl.className = '';
    iconEl.className = '';
  };
  if (closeBtn) closeBtn.addEventListener('click', onCloseClick);
}
window.showEvolutionModal = showEvolutionModal;

/** 戦闘が終わったとき、探索していた場所のBGMに戻す (2026/07/26 追加) */
function resumeExplorationBgm(): void {
  if (typeof window.playBgm !== 'function') return;
  // loop16: ボス勝利直後は stageClear を上書きせず、ボス曲へ戻さない
  if ((window as any).__bossVictoryBgmHold) { (window as any).__bossVictoryBgmHold = false; return; }
  if (currentMapMode === 'bossArena') {
    // 2026/12/17 修正: おこげ龍のアリーナでは、戦闘後に通常ボス曲へ戻さず
    // 赤いゲート入場時からのどす黒い曲を続ける。
    if ((window as any).dragonBossActive === true && typeof window.getBossBgmForBattle === 'function') {
      window.playBgm(window.getBossBgmForBattle(currentStageNo ?? 16, 81));
    } else if (typeof window.getBossBgm === 'function') window.playBgm(window.getBossBgm(currentStageNo ?? 1));
  } else if (currentStageNo === 18 && typeof (window as any).getInfiniteExplorationBgm === 'function'
    && (window as any).getInfiniteExplorationBgm()) {
    // 2026/12/24 修正: 無限の島(18)は現在階のテーマ曲へ戻す(stage18未登録で
    // stage1曲へ落ちていた)。
    window.playBgm((window as any).getInfiniteExplorationBgm());
  } else {
    if (typeof window.getStageBgm === 'function') window.playBgm(window.getStageBgm(currentStageNo ?? 1));
  }
}

let bossReturnTimeoutId: ReturnType<typeof setTimeout> | null = null;
// loop36: 通常ボスの自動帰還・宝箱見張りだけ実時間で、縦持ちゲート裏でも
// 帰還・案内トーストが消費されていた(祭壇帰還loop15は保留済みの非対称)。
// 実際の待ちは保留タイマーが持ち、bossReturnTimeoutId は島側
// (island-stage.ts)の clearTimeout 互換ハンドルとして残す。島側で消され
// たら null になるため、発火側は null と世代を見て古い帰還を弾く。
let bossReturnHeldTimer: { cancel: () => void } | null = null;
let bossReturnSeq = 0;
function cancelBossReturnTimer(): void {
  bossReturnSeq++;
  if (bossReturnHeldTimer) { bossReturnHeldTimer.cancel(); bossReturnHeldTimer = null; }
  if (bossReturnTimeoutId) clearTimeout(bossReturnTimeoutId);
  bossReturnTimeoutId = null;
}
function scheduleBossReturnHeld(fn: () => void, delayMs: number): void {
  cancelBossReturnTimer();
  const seq = bossReturnSeq;
  // 互換ハンドル(実処理は保留タイマー側。祭壇帰還と同じ作法)
  bossReturnTimeoutId = setTimeout(() => { /* 互換用ハンドル */ }, delayMs);
  const runIfCurrent = () => {
    if (seq !== bossReturnSeq || !bossReturnTimeoutId) return;
    bossReturnHeldTimer = null;
    clearTimeout(bossReturnTimeoutId);
    bossReturnTimeoutId = null;
    fn();
  };
  const held = (window as any).scheduleHeldTimeout as
    ((f: () => void, ms: number) => { cancel: () => void }) | undefined;
  if (typeof held === 'function') {
    bossReturnHeldTimer = held(runIfCurrent, delayMs);
  } else {
    bossReturnHeldTimer = { cancel: () => {} };
    portraitHeldTimeout(runIfCurrent, delayMs);
  }
}

/**
 * ボス撃破後、しばらくしてから島へ戻る。
 */
function returnToIslandAfterBoss(): void {
  const openIsland = () => {
    try {
      if (typeof window.openIslandOverlay === 'function') window.openIslandOverlay();
    } catch (err) {
      // 2026/12/10 修正: 表示だけ戻すと islandOverlayOpen と食い違い、
      // メインループが島分岐を取れなくなる。フラグも島に戻った状態へ合わせる。
      if (typeof islandOverlayOpen !== 'undefined') islandOverlayOpen = true;
      const island = document.getElementById('island-overlay');
      if (island) island.style.display = 'flex';
    }
    // 2026/12/02 追加(音): 島への帰還は今まで無音だった。SFX.inn(島帰還のジングル。定義は
    // あるが呼ばれていなかった)を鳴らす。帰還で自動回復は無いので、ここでは「帰還のジングル」として使う。
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.inn === 'function') window.SFX.inn();
    if (typeof window.showToast === 'function') window.showToast('しまに戻ってきた！');
    // 2026/12/06 追加(クリア演出): クリアの保留データがあれば、島で「仲間全員で喜ぶ
    // 一幕→リザルト」を再生する。エンディングが先に流れる場合は、閉じたあとに
    // この openIsland が呼ばれるので、一幕もエンディングの後に回る。
    if (typeof window.playStageClearCelebrationIfPending === 'function') window.playStageClearCelebrationIfPending();
  };
  // 2026/11/20 追加: ステージ16を最後までクリアした初回だけ、島へ戻る前にエンディング(スタッフロール)を流す。
  // 流している間も、閉じたあとに必ず openIsland が呼ばれる(ending.ts)。
  (openIsland as any).__endingDedupeKey = 'island-return';
  (openIsland as any).__endingDedupePriority = 2;
  if (typeof window.playEndingIfPending === 'function' && window.playEndingIfPending(openIsland)) return;
  // 2026/12/13 変更(ユーザー指示): 金の宝箱を開けたらステージクリア画面を出してから島に戻る
  const pending = (window as any).pendingStageClearCelebration;
  if (pending && typeof (window as any).showStageClearResultModal === 'function') {
    (window as any).pendingStageClearCelebration = null;
    const loot = (typeof (window as any).buildStageRunLootEntries === 'function')
      ? (window as any).buildStageRunLootEntries() : (pending.loot || []);
    if (typeof (window as any).finishStageRunLedger === 'function') (window as any).finishStageRunLedger();
    (window as any).showStageClearResultModal(loot, pending.stageName || '', () => openIsland(), 'しまに戻る');
    return;
  }
  openIsland();
}

/**
 * 2026/12/09 追加(実機指摘): ボスの金宝箱が出たときの帰還予約。
 * リザルトを閉じるまでは何もせず、閉じたあとに宝箱の見張りを始める。
 */
function scheduleBossChestReturn(): void {
  bossReturnScheduled = true;
  bossChestReturnAfterResults = true;
  cancelBossReturnTimer();
}
window.scheduleBossChestReturn = scheduleBossChestReturn;

/**
 * 宝箱の見張り帰還: 60秒ごとに、未開封のボス宝箱が残っていないか確認する。
 * 残っている間は自動では戻らず、案内を出して見張りを続ける。
 * 宝箱を開けた場合は openChest 側が帰還タイマーを張り替えるので、ここは止まる。
 */
function startBossChestReturnWatch(): void {
  scheduleBossReturnHeld(() => {
    const unopened = typeof (window as any).hasUnopenedBossRewardChest === 'function'
      ? (window as any).hasUnopenedBossRewardChest() : false;
    if (unopened) {
      if (typeof window.showToast === 'function') {
        window.showToast('金の宝箱が まだ残っているよ！ 開けてから しまに戻ろう');
      }
      startBossChestReturnWatch();
      return;
    }
    returnToIslandAfterBoss();
  }, 60000);
}

function scheduleBossReturn(delayMs: number = 15000, deferUntilResults: boolean = false): void {
  bossReturnScheduled = true;
  // 2026/10/21 修正: 帰還方法を待ち時間の長短で推測しない。
  // 通常ボスの結果画面後帰還だけ、呼び出し側が明示的に指定する。
  if (deferUntilResults) {
    cancelBossReturnTimer();
    bossReturnAfterResults = true;
    return;
  }
  scheduleBossReturnHeld(returnToIslandAfterBoss, delayMs);
}

/* ---------------------------------------------------------
   敵の反撃
--------------------------------------------------------- */
/**
 * このラウンドの行動をすべて集め、素早さ順に一斉実行する。
 */
async function resolveRound(): Promise<void> {
  if (!battleState) return;
  if (arenaBattleHalted && isArenaBattle()) return; // 結果確定後はラウンドを実行しない
  // 2026/12/08 追加(協力戦闘統合): 協力ではローカルで行動を実行しない。
  // 全員分の意図(coopIntent)を取り出してホストへ渡し、ホストの解決結果
  // (turn_result)を通常戦闘の演出で再生する。通常の勝利処理・敵行動・
  // ラウンド終了処理(finishRoundBookkeeping)には一切入らない。
  (window as any).isBattleResolving = true;
  // 2026/12/06 追加: 演出中は栄養パネルと行動順を消して、3Dシーンを見せる
  setBattlePerforming(true);
  if (itemPanel) itemPanel.style.display = 'none';
  if (skillPanel) skillPanel.style.display = 'none';
  activeFighter = null;
  stopArenaCommandTimer();
  if (isCoopBattle()) {
    const intents = pendingActions
      .filter((a) => a.coopIntent)
      .map((a) => ({
        fighterIndex: (a.fighter as any).coopIndex as number,
        action: a.coopIntent!.action,
        targetRef: a.coopIntent!.targetRef,
      }));
    pendingActions = [];
    queuedFighters = [];
    setActionButtons(false);
    battlePresentationGuard('協力コマンドの送信', () => {
      if (typeof (window as any).coopSubmitLocalCommands === 'function') {
        (window as any).coopSubmitLocalCommands(intents);
      }
    });
    return;
  }
  // 2026/12/04 追加: ラウンド実行中フラグ。コマンドを全員分選び終わってから行動が
  // 全て終わるまでのあいだ、敵ターゲットの変更(チップ/キャンバスのクリック)を
  // 無効化するための目印。2026/12/07 仕様変更で通常攻撃・攻撃とくぎ・弁当につめるの
  // 対象は選択時に固定されるようになったが、実行中の切り替えは「ロック中」表示と
  // 次のラウンドの初期ロックを紛らわしくするため、無効化はそのまま残す。
  // 総攻撃中の isAllOutAttackInProgress と同じ考え方で、こちらはラウンド実行全体を覆う。
  let enemyActions: ReturnType<typeof buildEnemyActions> = [];
  battlePresentationGuard('敵の行動の組み立て', () => { enemyActions = buildEnemyActions(); });
  // 2026/08/03 修正: 防御はスピードに関係なく必ず先行して効果を発揮させ、かつ
  // 複数人が防御を選んでいた場合は「そうこうげき」と同じように全員同時に
  // 防御の構えを取る演出にする
  const defendActions    = pendingActions.filter(a => a.isDefend);
  const nonDefendActions = pendingActions.filter(a => !a.isDefend);
  defendActions.forEach(a => { if (a.fighter) a.fighter.defending = true; });

  // ★5足装備の特殊能力: 行動順決定時に35%の確率で先制 (2026/12/14 星5異次元強化: 15%→35%)(そのターン最速)
  // speed を 9999 に上書きするだけで sort 後に自動的に先頭に来る
  nonDefendActions.forEach(a => {
    if (a.fighter && a.fighter.equips && a.fighter.equips['足']
        && a.fighter.equips['足'].rarity === 5 && Math.random() < ((typeof window.STAR5_PART_PROC_CHANCE === 'number') ? window.STAR5_PART_PROC_CHANCE : 0.35)) {
      a.speed = 9999;
      log(`<span style="color:var(--gold);">✦ ${escapeHtml(a.fighter.name)}の 足装備が光った！ 先制こうどう！</span>`);
    }
  });

  // 2026/10/07 追加: 敵の背後からエンカウントした「先制攻撃チャンス」
  if (window.isPreemptiveStrike) {
    nonDefendActions.forEach(a => { a.speed += 5000; });
    window.isPreemptiveStrike = false;
  }

  // 2026/12/13 追加(まねる仕様変更): まねるは必ず一番遅く行動する
  // (敵のターンを見てからまねるため。先制・★5足より後)。
  nonDefendActions.forEach(a => { if ((a as any).actLast) a.speed = -9999; });
  const allActions = [...nonDefendActions, ...enemyActions].sort((a, b) => b.speed - a.speed);
  pendingActions = [];
  // 戻る操作のための queuedFighters スタックをリセットする（ラウンド実行後は不要）
  queuedFighters = [];

  if (defendActions.length > 0) {
    if (typeof window.executeGroupDefend === 'function') {
      try {
        await window.executeGroupDefend(defendActions.map(a => a.fighter));
      } catch (err) {
        console.error('[battle] ぼうぎょ演出に失敗(進行は継続)', err);
      }
    }
    if (!battleState) { (window as any).isBattleResolving = false; setBattlePerforming(false); return; }
  }

  // 2026/10/13 追加: 敵が先に全滅した等で実行されなかったアイテム行動は、個数を返す
  const executedActions = new Set<unknown>();
  try {
    for (let actionIdx = 0; actionIdx < allActions.length; actionIdx++) {
      const action = allActions[actionIdx]!;
      if (!battleState) return;
      if (arenaBattleHalted) break; // アリーナ結果確定後は残りの行動を実行しない
      const enemiesLeft = battleState.enemies.some((e: BattleEnemy) => e.hp > 0);
      const alliesLeft  = (typeof window.getPlayerFighters === 'function')
        ? window.getPlayerFighters().some((f: Fighter) => f.hp > 0) : true;
      if (!enemiesLeft || !alliesLeft) break;
      // 2026/08/03 修正(バグ): 味方がラウンド中(例:先に行動した敵の攻撃)で戦闘不能になった場合、
      // すでに選んでいたコマンドを実行しないようにする。
      // 2026/12/16 修正(第4周): 総攻撃は代表者が倒れても生存参加者がいれば実行する
      const allOutAlive = (action as any).allOutParticipants
        ? (action as any).allOutParticipants.some((f: Fighter) => f.hp > 0 && !(f as any).rotting)
        : false;
      if (action.fighter && action.fighter.hp <= 0 && !allOutAlive) continue;
      // 2026/12/04 追加(eb): コマンド選択後に腐敗させられた場合も、行動は実行しない
      // (未実行のアイテムは下の finally で返却される。戦闘不能のときと同じ扱い)。
      if (action.fighter && (action.fighter as any).coconutReturnedThisRound && !allOutAlive) {
        log(`${escapeHtml(action.fighter.name)} は 戻ってきたばかりで このターンは うごけない！`);
        continue;
      }
      if (action.fighter && (action.fighter as any).rotting && !allOutAlive) {
        log((action.fighter as any).coconutTaken
          ? `${escapeHtml(action.fighter.name)} は ココナッツに されて 離脱している！`
          : `${escapeHtml(action.fighter.name)} は 腐敗して うごけない！`);
        continue;
      }
      // 捕獲・撃破で戦闘から外れた敵の予約行動も実行しない。
      if (action.enemy && (action.enemy.hp <= 0 || action.enemy.alive === false)) continue;
      executedActions.add(action);
      // 2026/12/13 修正: 1つの行動の例外でラウンド全体が止まらないよう、
      // 失敗した行動だけ飛ばして残りの行動とラウンド終了処理へ必ず進める。
      try {
        if (typeof action.run === 'function') await action.run();
      } catch (err) {
        console.error('[battle] 行動の実行に失敗(次の行動へ進む)', err);
      }
      // 2026/12/15 変更(かばう反撃の見せ場): 反撃の演出が残っている間は
      // 次の行動へ進まず、受け止め→ため→反撃→余韻まで見せ切る。
      // 行動順・数値は変えず、反撃専用の演出時間だけを確保する。
      const counterRemainMs = (typeof (window as any).counterMotionRemainingMs === 'function')
        ? (window as any).counterMotionRemainingMs() : 0;
      if (counterRemainMs > 0) await wait(counterRemainMs);
      // 行動が終わったら定位置へ戻しつつ、次の行動へ素早く繋ぐ
      battlePresentationGuard('行動後のモデル表示', () => {
        if (typeof window.resetAllAllyPoses === 'function') window.resetAllAllyPoses();
        if (typeof window.hideAllAllyModels === 'function') window.hideAllAllyModels();
      });
      await wait(160);
    }
  } finally {
    nonDefendActions.forEach(a => { if (a.refund && !executedActions.has(a)) a.refund(); });
    // 実行が終わったら(戦闘が途中で終わった場合も)ターゲット変更の無効化を必ず解除する。
    // この後の処理は同期的で入力が割り込む余地は無いため、ここで解除してよい。
    (window as any).isBattleResolving = false;
    // 2026/12/06 追加: 栄養パネルと行動順のフェードアウトも必ず戻す
    setBattlePerforming(false);
  }
  if (!battleState) return;
  try {
    finishRoundBookkeeping();
  } catch (err) {
    console.error('[battle] ラウンド終了処理に失敗', err);
    // 戦闘が続いているのに次ラウンドへ進めていない場合だけ、コマンド選択へ戻す。
    // (勝利・全滅で戦闘が終わっている場合は battleState 側の状態で判定して何もしない)
    const enemiesLeft = !!battleState && battleState.enemies.some((e: BattleEnemy) => e.hp > 0);
    const alliesLeft = (typeof window.getPlayerFighters === 'function')
      ? window.getPlayerFighters().some((f: Fighter) => f.hp > 0) : true;
    if (battleState && enemiesLeft && alliesLeft && !activeFighter) {
      turnQueue = [];
      battlePresentationGuard('次ラウンドの再開', () => startRound());
    }
  }
}

/** 生きている敵それぞれの行動を1つずつ組み立てる */
/**
 * 2026/12/08 追加(ボス複数回攻撃・案B): ボスの行動回数と追撃の威力倍率。
 * 序盤(ステージ1〜6)2回×75% / 中盤(7〜12)3回×55% / 後半(13〜17)3回×60% /
 * のこりび菌王(最終形態)4回×50%。イベント・試練のボスは中盤扱い。
 * 分身・トレーナー・雑魚には付けない。
 */
function bossMultiAttackPlan(e: BattleEnemy): { count: number; mult: number } | null {
  if (!e || !e.isBoss || (e as any).isClone || (e as any).isTrainerFighter) return null;
  if (e.type && e.type.name === 'のこりび菌王') return { count: 4, mult: 0.58 };
  // 2026/12/10 追加(無限の島): 中ボス・しんかいの主は後半帯(3回×72%)で戦う
  if ((e as any).isInfiniteBoss) return { count: 3, mult: 0.72 };
  const stageNo = (typeof currentStageNo === 'number') ? currentStageNo : 0;
  if (stageNo >= 1 && stageNo <= 6) return { count: 2, mult: 0.75 };
  if (stageNo >= 13 && stageNo <= 17) return { count: 3, mult: 0.72 };
  return { count: 3, mult: 0.65 };
}
(window as any).bossMultiAttackPlan = bossMultiAttackPlan;

function buildEnemyActions(): { speed: number; run: () => Promise<void>; fighter?: undefined; enemy?: BattleEnemy }[] {
  if (!battleState) return [];
  const getSpd = (typeof window.getSpeed === 'function') ? window.getSpeed : ((e: BattleEnemy) => (e.type?.spd as number) || 10);
  const actions: { speed: number; run: () => Promise<void>; fighter?: undefined; enemy?: BattleEnemy }[] = [];
  battleState.enemies
    .filter((e: BattleEnemy) => e.hp > 0)
    .forEach((e: BattleEnemy) => {
      // 2026/12/04 追加(海賊ステージ作り替え): 種族ごとの行動順ボーナス(type.speedBonus)。
      // カビハム見張り(先制役)だけが持つ。基礎の速さ計算(getSpeed)自体は変えない。
      // 2026/12/08 追加(アリーナ作り直しC): アリーナ敵は相手スナップショットの
      // 速さ(arenaSpeed)をそのまま行動順に使う(すばやさバフは倍率で反映する)。
      const speed = (e as any).isCoconutShell ? -9999
        : ((e as any).isArenaBattle && typeof (e as any).arenaSpeed === 'number')
        ? (e as any).arenaSpeed * (((e.spdBuffTurns || 0) > 0 && e.spdBuffMult) ? e.spdBuffMult : 1)
        : (getSpd(e) as number) + (((e.type as any)?.speedBonus as number) || 0);
      actions.push({ speed, run: () => performEnemyAction(e), enemy: e });
      // 2026/12/08 追加(ボス複数回攻撃): 追撃は速さを少しずつ下げて行動順に混ぜる
      // (味方が合間に回復・ぼうぎょできるように)。協力ボスはホスト解決側の
      // 行動ロジックが正のため、ここでは追撃を足さない。
      const plan = (e as any).isCoopBattle ? null : bossMultiAttackPlan(e);
      if (plan) {
        for (let i = 1; i < plan.count; i++) {
          const mult = plan.mult;
          actions.push({ speed: speed - 4 * i, run: () => performBossFollowUp(e, mult), enemy: e });
        }
      }
    });
  return actions;
}

/** 2026/12/08 追加(ボス複数回攻撃): 追撃(通常攻撃のみ・威力倍率つき)。 */
async function performBossFollowUp(e: BattleEnemy, mult: number): Promise<void> {
  if (!battleState || e.hp <= 0 || (e as { alive?: boolean }).alive === false) return;
  if ((e as any).bossTurnBlocked) return;
  (e as any).bossFollowUpMult = mult;
  try {
    await performEnemyAction(e);
  } finally {
    delete (e as any).bossFollowUpMult;
  }
}

/** 敵1体分の行動を実行する (旧enemyCounterattackを複数体対応にしたもの) */
/**
 * 敵の行動(通常こうげき・技)。2026/11/15: 攻撃を受ける味方を正面から映す短いカット(cineCut の row・basic)を追加した。
 * どこで抜けても、最後に必ずカット割りを終えて通常のカメラへ戻す。
 */
async function performEnemyAction(e: BattleEnemy): Promise<void> {
  try {
    await performEnemyActionCore(e);
  } finally {
    if (typeof window.cineEnd === 'function') window.cineEnd();
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
  }
}

/**
 * 2026/12/03 追加(da): 敵ボスの技の抽選確率(テストで確認できるよう定数化)。
 * 召喚 0.15→0.20、必殺技 0.12→0.18、属性とくぎ(ボス) 0.12→0.20。
 * 召喚は1戦闘で最大 BOSS_SUMMON_MAX 回、分身は最大 BOSS_CLONE_MAX 体まで。
 */
const BOSS_SUMMON_CHANCE = 0.20;
const BOSS_ULTIMATE_CHANCE = 0.15;
const BOSS_SKILL_CHANCE = 0.20;
const BOSS_CLONE_CHANCE = 0.12;
// 2026/12/04 追加(eb): 菌王の固有技「腐敗」の発動率。形態ごとに1回まで・同時1体まで
// (判定は battle-effects.ts の canKinKingUseRot)。ためた必殺技や状態異常よりは後、
// 召喚・分身よりは後の抽選にする。
const KIN_KING_ROT_CHANCE = 0.25;
// 2026/12/03 追加(dw): HP50%以下のボスだけ上がる確率。ため確率 0.18→0.25、属性とくぎ率 0.20→0.25。
const BOSS_ULTIMATE_CHARGE_CHANCE_LOW_HP = 0.2;
const BOSS_SKILL_CHANCE_LOW_HP = 0.25;
const BOSS_SUMMON_MAX = 5;
const BOSS_CLONE_MAX = 2;
(window as any).BOSS_SUMMON_CHANCE = BOSS_SUMMON_CHANCE;
(window as any).BOSS_ULTIMATE_CHANCE = BOSS_ULTIMATE_CHANCE;
(window as any).BOSS_SKILL_CHANCE = BOSS_SKILL_CHANCE;
(window as any).BOSS_CLONE_CHANCE = BOSS_CLONE_CHANCE;
(window as any).BOSS_ULTIMATE_CHARGE_CHANCE_LOW_HP = BOSS_ULTIMATE_CHARGE_CHANCE_LOW_HP;
(window as any).BOSS_SKILL_CHANCE_LOW_HP = BOSS_SKILL_CHANCE_LOW_HP;
(window as any).BOSS_SUMMON_MAX = BOSS_SUMMON_MAX;
(window as any).BOSS_CLONE_MAX = BOSS_CLONE_MAX;
(window as any).KIN_KING_ROT_CHANCE = KIN_KING_ROT_CHANCE;

/**
 * 2026/12/03 追加(dw): ボス必殺技の「ため」抽選。ボスのターンの終わりに呼ぶ。
 * 必殺技は即時抽選ではなく、前ターンの終わりにためて次ターン確定で使う。
 * ため確率 = 序盤0.15(HP50%以下0.2)、中盤以降0.25(HP50%以下0.35)(2026/12/13)。
 * クールダウン中・すでにため済み・ボス級でない敵はためない。
 * ためが成功したら e.ultimateCharged を立て、ログと溜めの光で予告する。
 * 通常攻撃・属性とくぎ・のしかかりで終わったターンだけ呼ぶこと
 * (召喚・必殺技・分身・スタン・バインド・にらむ・混乱で終わったターンは呼ばない)。
 */
// 2026/12/08 追加(夜間監査): 「ボス級」の判定を1か所に寄せる。
// 従来は bodySlam が必殺技ゲートを兼ねていたため、bodySlam のザコがため必殺技+1.3倍を
// 使い、必殺技持ちのボス級がため抽選に入らない逆転が起きていた。
function isBossGradeEnemy(e: BattleEnemy): boolean {
  return !!(e && (e.isBoss || (e as any).isGuardBoss || (e as any).isExBoss));
}
function canUseBossUltimate(e: BattleEnemy): boolean {
  if (!e || !e.type || (e as any).isClone) return false;
  return isBossGradeEnemy(e) || !!(e.type.ultimateEffect && (e.type as any).captureRarityTier);
}
(window as any).isBossGradeEnemy = isBossGradeEnemy;
(window as any).canUseBossUltimate = canUseBossUltimate;

function maybeChargeBossUltimate(e: BattleEnemy): void {
  if (!battleState || !e || e.hp <= 0 || !canUseBossUltimate(e)) return;
  if ((e.ultimateCooldown || 0) > 0) return;
  if (e.ultimateCharged) return;
  const hpRatio = (e.maxHp > 0) ? e.hp / e.maxHp : 1;
  // 2026/12/13 変更(必殺頻度): 中盤以降(S6〜9・S12〜17)は25%/35%に上げる
  // (config.ts の bossUltimateChargeChanceForStage。序盤・S11・メイン外は従来15%/20%)。
  // 2026/12/13 追加(裏ボスはかばう必須): ロックゴーレムとおこげ龍は
  // 3ターン目に必ずためて必殺2000を放つ(かばうなしでは全滅級)。
  // 2回目以降のため抽選は12%(HP50%以下18%)で、かばう対処で勝てる頻度に留める。
  const isHidden = typeof window['isHiddenBossUltimate'] === 'function' && window['isHiddenBossUltimate'](e);
  if (isHidden) {
    (e as any).hiddenChargeCalls = ((e as any).hiddenChargeCalls || 0) + 1;
    const guaranteed = !(e as any).hiddenUltFired && (e as any).hiddenChargeCalls >= 3;
    if (guaranteed || Math.random() < (hpRatio <= 0.5 ? 0.18 : 0.12)) {
      e.ultimateCharged = true;
      (e as any).hiddenUltFired = true;
      log(isDragonBossEnemy(e)
        ? `<span style="color:var(--red); font-weight:bold;">${e.type.name} が 空高く舞い上がり、飴色の炎を ためている…！ 次のターン、全体2000ダメージが来る！ かばうで守れ！</span>`
        : `<span style="color:var(--red); font-weight:bold;">${e.type.name} が 大地を ふみならして ためている…！ 次のターン、全体2000ダメージが来る！ かばうで守れ！</span>`);
      const mesh2 = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : e.mesh;
      if (mesh2 && typeof window.spawnBossChargeGlow === 'function') window.spawnBossChargeGlow(mesh2, (e.type && e.type.element) || 'nature');
      if (mesh2 && isDragonBossEnemy(e)) {
        mesh2.userData.dragonCharge = { at: battleNow() };
        if (typeof window.spawnSkillChargeEffect === 'function') window.spawnSkillChargeEffect(mesh2, 'fire');
      }
    }
    return;
  }
  const chargeChance = (typeof window['bossUltimateChargeChanceForStage'] === 'function')
    ? window['bossUltimateChargeChanceForStage'](typeof currentStageNo === 'number' ? currentStageNo : null, hpRatio <= 0.5)
    : (hpRatio <= 0.5 ? BOSS_ULTIMATE_CHARGE_CHANCE_LOW_HP : BOSS_ULTIMATE_CHANCE);
  if (Math.random() < chargeChance) {
    e.ultimateCharged = true;
    log(isDragonBossEnemy(e)
      ? `<span style="color:var(--red); font-weight:bold;">${e.type.name} が 空高く舞い上がり、飴色の炎を ためている…！ 次のターン、大技が来る！</span>`
      : `${e.type.name} は 力を ためている…`);
    const mesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : e.mesh;
    const bossElement: ElementKey = (e.type && e.type.element) || 'nature';
    if (mesh && typeof window.spawnBossChargeGlow === 'function') window.spawnBossChargeGlow(mesh, bossElement);
    // 2026/12/13追加(裏ボス龍): 溜めはモーションで予告する。
    // 空へ舞い上がって(GroundToFly)炎をためる姿を、味方のターン中ずっと見せる。
    if (mesh && isDragonBossEnemy(e)) {
      mesh.userData.dragonCharge = { at: battleNow() };
      if (typeof window.spawnSkillChargeEffect === 'function') window.spawnSkillChargeEffect(mesh, bossElement);
    }
  }
}
(window as any).maybeChargeBossUltimate = maybeChargeBossUltimate;

/**
 * 2026/12/08 追加(アリーナ作り直しC): アリーナ敵の状態異常付与(味方側へ)。
 * 味方の applySkillStatusEffects と同じ作法で、効果ごとに個別抽選する。
 * にらみは味方側に専用処理が無いため、同じ「1ターン動けない」束縛に寄せる。
 */
function applyArenaSkillStatusToFighter(skill: any, target: Fighter, hitRoll: boolean): boolean {
  if (!skill || !target || target.hp <= 0 || !hitRoll) return false;
  // loop27: 実際に付いたかどうかを返す(無効装備で弾かれた分は数えない)。
  // 呼び出し側がデバフの輪・反応を出すかどうかの判定に使う。
  let applied = false;
  // 2026/12/09 追加(星5は最強格): 状態異常無効の星5装備は こんらん・にらみ・どくを
  // はね返す (おこりは攻撃力が上がる側なので対象外)
  const statusGuarded = typeof window.getEquipStatusGuardItem === 'function' && !!window.getEquipStatusGuardItem(target);
  let guardLogged = false;
  const noteGuard = () => {
    if (!guardLogged && typeof window.equipStatusGuardLog === 'function') { window.equipStatusGuardLog(target); guardLogged = true; }
  };
  if ((skill.confuseChance || 0) > 0 && Math.random() < skill.confuseChance) {
    if (statusGuarded) noteGuard();
    else {
      applied = true;
      target.confuseTurns = skill.confuseTurns || 2;
      log(`<span style="color:var(--purple);">${escapeHtml(target.name)} は こんらんした！</span>`);
    }
  }
  if ((skill.angerChance || 0) > 0 && Math.random() < skill.angerChance) {
    applied = true;
    target.angerTurns = skill.angerTurns || 2;
    target.angerAtkMult = 1.3;
    log(`<span style="color:var(--red);">${escapeHtml(target.name)} は おこった！ こうげきりょくが 上がった！</span>`);
  }
  if ((skill.glareChance || 0) > 0 && Math.random() < skill.glareChance) {
    if (statusGuarded) noteGuard();
    else {
      applied = true;
      target.bound = true;
      log(`<span style="color:var(--dark);">${escapeHtml(target.name)} は にらまれて うごけなくなった！</span>`);
    }
  }
  if ((skill.poisonChance || 0) > 0 && Math.random() < skill.poisonChance) {
    if (statusGuarded) { noteGuard(); return applied; }
    applied = true;
    target.dotTurns = skill.poisonTurns || 3;
    target.dotPctPerTurn = skill.poisonPct || 0.06;
    target.dotLabel = 'どく';
    target.dotColorVar = '--defend';
    log(`<span style="color:var(--defend);">${escapeHtml(target.name)} は 「どく」状態になった！</span>`);
  }
  if ((skill.burnChance || 0) > 0 && Math.random() < skill.burnChance) {
    if (statusGuarded) { noteGuard(); return applied; }
    applied = true;
    target.dotTurns = skill.burnTurns || 3;
    target.dotPctPerTurn = skill.burnPct || 0.06;
    target.dotLabel = 'やけど';
    target.dotColorVar = '--red';
    log(`<span style="color:var(--red);">${escapeHtml(target.name)} は 「やけど」状態になった！</span>`);
  }
  return applied;
}

/**
 * 2026/12/08 追加(アリーナ作り直しC): アリーナ敵の行動。
 * 相手本人の技(arenaSkill)を敵MP(arenaMp)が足りるときに抽選し、
 * 足りなければ通常攻撃する。回復は傷ついた敵側味方へ、復活は倒れた味方へ、
 * バフ/デバフ/挑発も役割通りに働く。通常敵の performEnemyActionCore は変えず、
 * アリーナ敵だけがここへ分岐する(状態異常で動けない判定は分岐前に済んでいる)。
 */
async function performArenaEnemyAction(e: BattleEnemy, alive: Fighter[]): Promise<void> {
  if (!battleState || e.hp <= 0 || (e as { alive?: boolean }).alive === false) return;
  // かばう反撃は攻撃行動ごとに1回(多段ヒット・全体集約で重ねない)
  const arenaCounterActionId = (typeof (window as any).beginCoverCounterAction === 'function')
    ? (window as any).beginCoverCounterAction() : undefined;
  let skill: any = (e as any).arenaSkill || null;
  const enemyElement: ElementKey = (e.type && e.type.element) || 'nature';
  let skillElement: string = (skill && skill.effectElement) || enemyElement;
  const mesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : e.mesh;
  const livingAllies = battleState.enemies.filter((en: BattleEnemy) => en.hp > 0 && en.alive !== false);
  const faintedPool: BattleEnemy[] = Array.isArray((battleState as any).arenaFaintedEnemies)
    ? (battleState as any).arenaFaintedEnemies : [];
  const faintedAllies = faintedPool.filter((en: BattleEnemy) => en.hp <= 0 && !(en as any).arenaRevived);
  const hurtAllies = livingAllies
    .filter((en: BattleEnemy) => en.maxHp > 0 && en.hp < en.maxHp)
    .sort((a: BattleEnemy, b: BattleEnemy) => (a.hp / a.maxHp) - (b.hp / b.maxHp));

  // 2026/12/11 追加(キャラ強さ調整): アリーナ敵の新とくぎ。
  // ため中はためた技を発動する(おこりでは中断)。まねるは敵側で直前に使われた技を
  // 実行する。発酵のめぐみはアリーナ敵では使わない(栄養の受け皿が無いため)。
  let arenaChargeFire = false;
  (e as any)._arenaMimic = false;
  let arenaSkill = skill;
  if ((e.angerTurns || 0) > 0) (e as any).chargingSkill = null;
  if ((e as any).chargingSkill) {
    arenaSkill = (e as any).chargingSkill;
    arenaChargeFire = true;
  } else if (skill && skill.mimic) {
    // 2026/12/14 修正(朝までのバグ見つけ): まねるは相手陣営の技をまねる仕様。
    // アリーナ敵はプレイヤー側の直前のとくぎ(lastAllySkill)をまねる
    // (以前は自陣の lastArenaEnemySkill を読んでいた)。
    const rec = (battleState as any)?.lastAllySkill;
    arenaSkill = (rec && rec.skill) ? rec.skill : null;
    if (arenaSkill) (e as any)._arenaMimic = true;
  } else if (skill && skill.nutritionGain) {
    arenaSkill = null;
  }
  const effectiveSkill = arenaSkill;
  skill = effectiveSkill;
  skillElement = (skill && skill.effectElement) || enemyElement;
  // 技を使うか: MPが足りて、役割の対象がいて、抽選に当たったときだけ。
  const mpCost = arenaChargeFire ? 0 : (effectiveSkill ? Math.max(0, Math.round(Number(effectiveSkill.mpCost) || 0)) : 0);
  const currentMp = (typeof (e as any).arenaMp === 'number') ? (e as any).arenaMp : 0;
  let useSkill = false;
  if (arenaChargeFire && effectiveSkill) {
    useSkill = true;
  } else if (effectiveSkill && (e.angerTurns || 0) <= 0 && currentMp >= mpCost) {
    const skill = effectiveSkill;
    const role = String(skill.role || 'attack');
    if (role === 'heal') {
      useSkill = hurtAllies.some((en: BattleEnemy) => en.hp <= en.maxHp * 0.85) && Math.random() < 0.8;
    } else if (role === 'revive') {
      useSkill = faintedAllies.length > 0 && Math.random() < 0.9;
    } else if (role === 'taunt') {
      useSkill = ((e as any).tauntTurns || 0) <= 0 && Math.random() < 0.5;
    } else if (role === 'buff') {
      const alreadyBuffed = (skill.defBuffMult && (e.defBuffTurns || 0) > 0)
        || (skill.atkBuffMult && (e.atkBuffTurns || 0) > 0)
        || (skill.spdBuffMult && (e.spdBuffTurns || 0) > 0)
        || (skill.critBuffPct && (e.critBuffTurns || 0) > 0)
        || (skill.coverTurns && ((e as any).coverTurns || 0) > 0)
        || (skill.counterTurns && ((e as any).counterStanceTurns || 0) > 0);
      useSkill = !alreadyBuffed && Math.random() < 0.5;
    } else {
      useSkill = Math.random() < 0.5;
    }
  }
  if (useSkill) {
    (e as any).arenaMp = currentMp - mpCost;
    // まねるの記録(必殺・復活系・ため攻撃・まねる自体・発酵のめぐみは記録しない)
    // まねて実行した技は再記録しない(まね返し連鎖防止。通常・協力・PvPと同じ)。
    // プレイヤー側のまねる用に lastEnemySkill へも記録する(アリーナ敵の技は
    // 通常敵経路を通らないため、以前はプレイヤーのまねるが常に不発だった)。
    if (effectiveSkill && !(e as any)._arenaMimic && !effectiveSkill.mimic && !effectiveSkill.chargeMult && effectiveSkill.role !== 'revive' && !effectiveSkill.revivePct && !effectiveSkill.nutritionGain && battleState) {
      (battleState as any).lastArenaEnemySkill = { skill: effectiveSkill };
      (battleState as any).lastEnemySkill = { skill: { ...effectiveSkill }, enemyName: e.type.name };
    }
    // ため攻撃: ためたターンは構えるだけ。発動は次のターン。
    if (effectiveSkill && effectiveSkill.chargeMult && !arenaChargeFire) {
      (e as any).chargingSkill = effectiveSkill;
      log(`${escapeHtml(e.type.name)} は ようすをうかがっている…`);
      await wait(500);
      if (!battleState) return;
      if (typeof window.showSkillBanner === 'function') window.showSkillBanner(String(effectiveSkill.name || 'とくぎ'), skillElement);
      logAction(e.type.name, String(effectiveSkill.name || 'とくぎ'));
      log(`<span style="color:var(--gold); font-weight:bold;">${escapeHtml(e.type.name)} は 力を ためている！</span>`);
      if (mesh && typeof (window as any).playChargeStartMotion === 'function') (window as any).playChargeStartMotion(mesh, skillElement);
      else if (typeof window.spawnSkillChargeEffect === 'function') window.spawnSkillChargeEffect(mesh, skillElement);
      const chargeMesh = mesh;
      if (chargeMesh && typeof (window as any).setChargeGlow === 'function') (window as any).setChargeGlow(chargeMesh, true, skillElement);
      await wait(700);
      battleCameraActionLocked = false;
      return;
    }
    if (arenaChargeFire) {
      (e as any).chargingSkill = null;
      if (mesh && typeof (window as any).setChargeGlow === 'function') (window as any).setChargeGlow(mesh, false);
    }
    // 2026/12/11 追加(新とくぎ3案): まねるの合図(短い構えと音)
    if ((e as any)._arenaMimic) {
      (e as any)._arenaMimic = false;
      if (mesh && typeof (window as any).playMimicPose === 'function') (window as any).playMimicPose(mesh);
    }
  }
  // 2026/12/12 修正(夜間点検): 技を使わなかったターンはまねるの合図フラグを残さない
  // (残ると次の通常攻撃や別の技で合図が誤って出る)
  if (!useSkill) (e as any)._arenaMimic = false;

  // 2026/12/09 追加(みんなと対戦の体験): 行動前に少し間を入れて、
  // 相手が考えてから動く感じにする(技の使い分けは上の抽選どおり)。
  log(`${escapeHtml(e.type.name)} は ようすをうかがっている…`);
  await wait(500);
  if (!battleState) return;

  const taunting = alive.filter((f: Fighter) => (f.tauntTurns || 0) > 0);
  const pickFighter = (): Fighter => (taunting.length > 0
    ? taunting[Math.floor(Math.random() * taunting.length)]!
    : alive[Math.floor(Math.random() * alive.length)]!);
  // 2026/12/11 追加(キャラ強さ調整): かばう (全員型)。アリーナでも単体の直接攻撃は
  // かばう側が代わりに受ける (挑発が優先、全体技は対象外)。
  let arenaCoveredFrom: Fighter | null = null;
  let primaryTarget = pickFighter();
  // 2026/12/15 修正(残り点検): かばうの差し替え・表示は攻撃する行動だけ。
  // 回復・復活・バフ等でも「かばった」表示と飛び出しが出ていた。
  // 全体技は後段の集約表示に任せ、単体かばう表示と二重に出さない。
  const arenaAttacking = !useSkill || !effectiveSkill
    || effectiveSkill.role === 'attack' || effectiveSkill.role === 'debuff';
  // 2026/12/21 追加(ユーザー決定): 全攻撃全体化した種族はアリーナ敵でも
  // 通常攻撃が全体。技はスナップショットの必殺(全体)を使う。
  const arenaAllAttacksAoe = typeof isAllAttacksAoeType === 'function' && isAllAttacksAoeType(e.type);
  const arenaIsAoe = !!((useSkill && effectiveSkill
    && (effectiveSkill.aoe || (effectiveSkill.role === 'debuff' && effectiveSkill.target === 'all')))
    || (!useSkill && arenaAllAttacksAoe));
  if (taunting.length === 0 && arenaAttacking && !arenaIsAoe) {
    const coverer = alive.find((f: Fighter) => (f.coverTurns || 0) > 0 && f !== primaryTarget);
    if (coverer) {
      arenaCoveredFrom = primaryTarget;
      primaryTarget = coverer;
      log(`<span style="color:var(--blue); font-weight:bold;">${escapeHtml(coverer.name)} が ${escapeHtml(arenaCoveredFrom.name)} を かばった！</span>`);
      const coverModel = findModelFor(coverer);
      if (coverModel && typeof (window as any).flashStanceShield === 'function') (window as any).flashStanceShield(coverModel);
      if (coverModel && typeof (window as any).playCoverStepMotion === 'function') (window as any).playCoverStepMotion(coverModel, findModelFor(arenaCoveredFrom));
    }
  }

  // 演出の入り: 技のときだけ寄って、通常攻撃は広い画のまま(通常敵と同じ作法)
  // loop25: 回復・復活・バフ・挑発は味方が対象ではないのに、抽選した
  // primaryTarget が前に出て「狙われている」ように見えていた(かばう表示は
  // loop15で攻撃だけに絞ったが強調が残っていた)。攻撃する行動だけ強調し、
  // 全体技は協力の大技再生と同じく対象全員を強調する。
  if (typeof window.showAllyModel === 'function' && arenaAttacking) {
    if (arenaIsAoe) {
      alive.forEach((f: Fighter, i: number) => window.showAllyModel!(f, true, i > 0));
    } else {
      window.showAllyModel(primaryTarget, true);
    }
  }
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  battleCameraActionLocked = true;
  if (useSkill || arenaIsAoe) {
    if (typeof window.focusCameraOnSkill === 'function') {
      window.focusCameraOnSkill(e);
      if (typeof window.setSkillCameraStyle === 'function') window.setSkillCameraStyle(arenaIsAoe ? 'wide' : 'medium');
    }
    if (useSkill && typeof window.showSkillBanner === 'function') window.showSkillBanner(String(skill.name || 'とくぎ'), skillElement);
    if (useSkill && typeof window.spawnSkillChargeEffect === 'function') window.spawnSkillChargeEffect(mesh, skillElement);
    if (useSkill && typeof window.cineCut === 'function') {
      window.cineCut('face', { name: e.type.name, motion: 'bodyslam', element: skillElement, caster: mesh, facing: 1, dur: 900 });
    }
  } else {
    battleActionVariant = 'default';
  }
  // loop29: 回復・復活・バフでも赤い攻撃予兆リングが出ていた
  if (arenaAttacking && typeof (window as any).spawnEnemyWarningRingFX === 'function') (window as any).spawnEnemyWarningRingFX(mesh);
  await wait(240);
  if (!battleState) return;

  const rollBaseDmg = (): number => {
    // 相手の攻撃力をそのまま使う(通常敵の ENEMY_ATK_MULT は掛けない)
    let dmg = Math.max(1, Math.round((e.type.atk || 5) + Math.random() * 5));
    if ((e.atkDebuffTurns || 0) > 0) dmg = Math.round(dmg * (e.atkDebuffMult ?? 1));
    if ((e.atkBuffTurns || 0) > 0) dmg = Math.round(dmg * (e.atkBuffMult ?? 1));
    if ((e.angerTurns || 0) > 0) dmg = Math.round(dmg * (e.angerAtkMult ?? 1.3));
    return dmg;
  };
  const mitigateDamage = (target: Fighter, rawDmg: number, covered: boolean = false): { dmg: number; defended: boolean; clothesGuard: boolean } => {
    let dmg = rawDmg;
    let defended = false;
    let clothesGuard = false;
    const defReduction = typeof window.DEFEND_DAMAGE_REDUCTION === 'number' ? window.DEFEND_DAMAGE_REDUCTION : 0.5;
    if (target.defending) { dmg = Math.max(1, Math.round(dmg * defReduction)); defended = true; }
    if ((target.defBuffTurns ?? 0) > 0) dmg = Math.round(dmg * (target.defBuffMult ?? 1));
    // 2026/12/11 追加(キャラ強さ調整): かばって受けた攻撃は coverMult に軽減 (最低1ダメージ)
    if (covered) dmg = Math.max(1, Math.round(dmg * (target.coverMult ?? 0.7)));
    if (typeof getSignatureTauntDamageMult === 'function') {
      const medalMult = getSignatureTauntDamageMult(target);
      if (medalMult < 1) dmg = Math.max(1, Math.round(dmg * medalMult));
    }
    if (target.equips && target.equips['服'] && target.equips['服'].rarity === 5 && Math.random() < ((typeof window.STAR5_PART_PROC_CHANCE === 'number') ? window.STAR5_PART_PROC_CHANCE : 0.35)) {
      dmg = Math.max(1, Math.round(dmg * 0.5));
      clothesGuard = true;
    }
    return { dmg: Math.max(1, dmg), defended, clothesGuard };
  };
  const applyDamageToFighter = (target: Fighter, dmg: number, crit: boolean, element: string, opts?: { multi?: boolean; skipCounter?: boolean }): void => {
    const targetModel = findModelFor(target);
    target.hp = Math.max(0, target.hp - dmg);
    logDamage(target.name, dmg, crit);
    if (typeof window.triggerHitReaction === 'function') {
      window.triggerHitReaction(targetModel, { big: crit, element: element as ElementKey, damage: dmg, critical: crit, sourceMesh: mesh });
    }
    if (typeof (window as any).spawnSlashArcFX === 'function' && targetModel) {
      (window as any).spawnSlashArcFX(targetModel, element, { scale: crit ? 1.15 : 0.88, sourceMesh: mesh });
    }
    // 2026/12/09 修正(実機動画の指摘対応): 味方のダメージ数字は受けた本人の位置に出す
    // (以前は位置がランダムで、誰が受けたか分かりにくかった)
    if (typeof window.showDamagePopup === 'function') window.showDamagePopup(dmg, crit, false, 'ally', crit, targetModel, !!opts?.multi, '', opts?.multi ? target.name : '', target.hp <= 0);
    updateAllyHpList();
    if (target.hp <= 0) {
      target.chargingSkill = null; target.chargeTargetRef = null; // ためは倒れたら消滅
      log(`${escapeHtml(target.name)} は たおれた！`);
      if (typeof window.triggerFaintEffect === 'function') window.triggerFaintEffect(targetModel);
    } else if (!opts?.skipCounter) {
      if (typeof window.maybeEquipCounterAttack === 'function') {
        window.maybeEquipCounterAttack(target, e);
      }
      if (typeof window.maybeCounterStanceAttack === 'function') window.maybeCounterStanceAttack(target, e, arenaCounterActionId);
      if (typeof window.maybeUrchinThornCounterOnAllyHit === 'function') window.maybeUrchinThornCounterOnAllyHit(target, e);
    }
  };
  const strikeMotion = async (motionUsed: string, targetModel: any, element: string, explosion: boolean = false, chargeRelease: boolean = false, desperateIntensity: number = 0, ultimateMotion: string = ''): Promise<void> => {
    // 全攻撃全体化の通常攻撃だけ、見た目と時間(thrust)を分ける
    const timingMotion = arenaAllAttacksAoe && !useSkill ? 'thrust' : motionUsed;
    if (typeof window.triggerAttackMotion === 'function') {
      window.triggerAttackMotion(mesh, { x: 0, z: 1 }, motionUsed, { element, targetMesh: targetModel, explosion, chargeRelease, desperateIntensity, timingMotion, bossUltimate: !!ultimateMotion, bossMotion: ultimateMotion || undefined });
    }
    // 2026/12/24 修正(リリース前チェック3周目): アリーナ敵の仲間ボス必殺技も
    // 武器召喚を出す(必殺だけ。通常・とくぎでは出さない)。
    if (ultimateMotion && ultimateMotion !== 'breath' && typeof window.spawnUltimateWeaponFX === 'function') {
      window.spawnUltimateWeaponFX(mesh, ultimateMotion as any, { x: 0, z: 1 });
    }
    const totalMotionMs = (typeof window.getAttackMotionDuration === 'function')
      ? window.getAttackMotionDuration(timingMotion, true) : 1150;
    const strikeDelayMs = (typeof window.getAttackMotionStrikeDelay === 'function')
      ? window.getAttackMotionStrikeDelay(timingMotion, true) : Math.round(totalMotionMs * 0.5);
    await wait(strikeDelayMs);
    if (!battleState) return;
    // 着弾後の残りモーション分は呼び出し側の最後にまとめて待つため、ここでは控えるだけにする
    (e as any)._arenaMotionRemainderMs = Math.max(0, totalMotionMs - strikeDelayMs) + 320;
  };
  const finishMotion = async (): Promise<void> => {
    const rest = (typeof (e as any)._arenaMotionRemainderMs === 'number') ? (e as any)._arenaMotionRemainderMs : 320;
    (e as any)._arenaMotionRemainderMs = 0;
    await wait(rest);
  };

  if (!useSkill) {
    // 通常攻撃。全攻撃全体化した種族はアリーナ敵でも全体攻撃になる。
    if (arenaAllAttacksAoe) {
      const targets = alive.filter((f: Fighter) => f.hp > 0 && !(f as any).rotting);
      if (targets.length === 0) return;
      logAction(e.type.name, '全体こうげき', targets.length === 1 && targets[0] ? targets[0].name : 'みんな');
      const coverer: Fighter | null = targets.find((t: Fighter) => (t.coverTurns || 0) > 0) || null;
      let coverPending = 0;
      let covererFaintLogged = false;
      if (coverer && targets.length > 1) {
        log(`<span style="color:var(--blue); font-weight:bold;">${escapeHtml(coverer.name)} が みんなを かばった！</span>`);
        const coverModel = findModelFor(coverer);
        if (coverModel && typeof (window as any).playCoverStepMotion === 'function') (window as any).playCoverStepMotion(coverModel, null);
        if (coverModel && typeof (window as any).flashStanceShield === 'function') (window as any).flashStanceShield(coverModel);
      }
      // 2026/12/23 最終点検: 通常攻撃で武器召喚(棘)を出さない。
      // 見た目は通常の動き、時間・着弾は thrust 保持(strikeMotion内)。
      await strikeMotion((typeof (window as any).resolveBossActionMotion === 'function'
        ? (window as any).resolveBossActionMotion(e.type, 'normal') : 'thrust'),
        findModelFor(targets[0] as Fighter), enemyElement, false, false, 0);
      if (!battleState) return;
      if (typeof window.cineCut === 'function') {
        const allyRow = targets.map((t: Fighter) => findModelFor(t)).filter(Boolean);
        window.cineCut('row', { name: e.type.name, motion: 'bodyslam', element: enemyElement, targets: allyRow, power: 0.9, dur: 800, basic: true });
      }
      for (const target of targets) {
        if (!battleState || e.hp <= 0 || (e as { alive?: boolean }).alive === false) break;
        if (target.hp <= 0) continue;
        const raw = Math.max(1, Math.round(rollBaseDmg() * ALL_ATTACKS_AOE_NORMAL_MULT));
        const mitigated = mitigateDamage(target, raw, false);
        if (coverer && target !== coverer && coverer.hp > 0) {
          const coveredDmg = Math.max(1, Math.round(mitigated.dmg * (coverer.coverMult ?? 0.7)));
          coverer.hp = Math.max(0, coverer.hp - coveredDmg);
          coverPending += coveredDmg;
          await wait(70);
          continue;
        }
        if (mitigated.defended) log(`<span style="color:var(--defend);">${escapeHtml(target.name)} は ぼうぎょして ダメージを おさえた！</span>`);
        if (mitigated.clothesGuard) log(`<span style="color:var(--gold);">✦ ${escapeHtml(target.name)}の 服が光った！ ダメージを おさえた！</span>`);
        const wasAlive = target.hp > 0;
        applyDamageToFighter(target, mitigated.dmg, false, enemyElement, { multi: true, skipCounter: target === coverer });
        if (wasAlive && target === coverer && target.hp <= 0) covererFaintLogged = true;
        await wait(70);
      }
      if (coverer && coverPending > 0) {
        const coverModel = findModelFor(coverer);
        if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(coverModel, { element: enemyElement, big: true, sourceMesh: mesh });
        if (typeof window.showDamagePopup === 'function') {
          window.showDamagePopup(coverPending, true, false, 'ally', false, coverModel, true, '', coverer.name, coverer.hp <= 0);
        }
        log(`${escapeHtml(coverer.name)} は かばって ${coverPending} ダメージを 受けた！`);
        if (coverer.hp <= 0 && !covererFaintLogged) {
          coverer.chargingSkill = null; coverer.chargeTargetRef = null;
          log(`${escapeHtml(coverer.name)} は たおれた！`);
          if (typeof window.triggerFaintEffect === 'function') window.triggerFaintEffect(coverModel);
        }
        updateAllyHpList();
        await wait(420);
      }
      if (coverer && coverer.hp > 0 && e.hp > 0) {
        if (typeof window.maybeEquipCounterAttack === 'function') window.maybeEquipCounterAttack(coverer, e);
        if (typeof window.maybeCounterStanceAttack === 'function') window.maybeCounterStanceAttack(coverer, e, arenaCounterActionId);
        if (typeof window.maybeUrchinThornCounterOnAllyHit === 'function') window.maybeUrchinThornCounterOnAllyHit(coverer, e);
      }
      await finishMotion();
      return;
    }
    const target = primaryTarget;
    const targetModel = findModelFor(target);
    const motionUsed = (typeof window.pickEnemyNormalMotion === 'function')
      ? window.pickEnemyNormalMotion(e.type, Math.random()) : 'normal';
    await strikeMotion(motionUsed, targetModel, enemyElement);
    if (!battleState) return;
    const mitigated = mitigateDamage(target, rollBaseDmg(), !!arenaCoveredFrom && target === primaryTarget);
    logAction(e.type.name, 'こうげき', target.name);
    if (mitigated.defended) log(`<span style="color:var(--defend);">${escapeHtml(target.name)} は ぼうぎょして ダメージを おさえた！</span>`);
    if (mitigated.clothesGuard) log(`<span style="color:var(--gold);">✦ ${escapeHtml(target.name)}の 服が光った！ ダメージを おさえた！</span>`);
    applyDamageToFighter(target, mitigated.dmg, false, enemyElement);
    // 2026/12/11 追加(ユーザー決定): 爆発系の通常攻撃は敵も反動を受ける (自傷では倒れない)。
    if (e.hp > 0 && typeof window.applyExplosionSelfDamageToEnemy === 'function') {
      const selfPct = (typeof window.enemyExplosionSelfDamagePct === 'function')
        ? window.enemyExplosionSelfDamagePct(null, (e.type && typeof e.type.moveName === 'string') ? e.type.moveName : null) : 0;
      window.applyExplosionSelfDamageToEnemy(e, selfPct);
    }
    await finishMotion();
    return;
  }

  const role = String(skill.role || 'attack');
  logAction(e.type.name, String(skill.name || 'とくぎ'));

  if (role === 'heal') {
    // 2026/12/16 変更: 回復・バフ系は支援モーションで長く見せる。構え→発動(42%地点)で効果・数字・ログ・輪・反応を出す
    const arenaHealTiming = supportEffectTiming('heal');
    const arenaHealStartAt = (typeof window.battleNow === 'function') ? window.battleNow() : 0;
    if (typeof window.triggerSupportSkillMotion === 'function') window.triggerSupportSkillMotion(mesh, 'heal');
    await waitBattleVirtualMs(arenaHealTiming.effectDelayMs, arenaHealStartAt);
    if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(mesh, skillElement, 'heal', { durationMs: arenaHealTiming.ringMs });
    if (!battleState) return;
    const healTargets = (skill.target === 'single')
      ? hurtAllies.slice(0, 1)
      : livingAllies.filter((en: BattleEnemy) => en.hp < en.maxHp);
    let arenaHealEffectAny = false; // loop30: 何も起きていないのに回復音が鳴っていた
    for (const t of healTargets) {
      const hpBefore = t.hp;
      t.hp = Math.min(t.maxHp, t.hp + Math.max(1, Math.round(t.maxHp * (skill.healPct || 0.3))));
      const gained = t.hp - hpBefore;
      if (gained > 0) {
        arenaHealEffectAny = true;
        const tMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : t.mesh;
        if (typeof window.spawnHealEffect === 'function') window.spawnHealEffect(tMesh, { color: 0x5be0ff });
        if (typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(tMesh, 'heal');
        if (typeof window.showDamagePopup === 'function') window.showDamagePopup(gained, false, true, 'enemy', false, tMesh, healTargets.length > 1, '', healTargets.length > 1 ? t.type.name : '');
        logHeal(t.type.name, gained);
      }
    }
    // 2026/12/14 修正(朝までのバグ見つけ): 回復+バフ複合技(いちごケア等)は
    // heal 分岐でバフが落ちていた。回復対象へバフも付ける。
    // 2026/12/15 修正(夜間バグ探し第2周): 全体技ではバフ・MP回復・浄化は
    // 傷ついた味方だけでなく生存者全員へ(味方側 executeSupportSkill と同じ)。
    // 回復そのものは傷ついた味方だけ、単体技の対象選択は従来どおり。
    const supportTargets = (skill.target === 'single') ? healTargets : livingAllies;
    supportTargets.forEach((t: BattleEnemy) => {
        // 2026/12/15 全体技は生存者全員
      const bt = skill.buffTurns || 2;
      if (skill.atkBuffMult) { const m = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(t.atkBuffMult, t.atkBuffTurns, skill.atkBuffMult, bt, 'higher') : { mult: skill.atkBuffMult, turns: bt }; t.atkBuffMult = m.mult; t.atkBuffTurns = m.turns; }
      if (skill.defBuffMult) { const m = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(t.defBuffMult, t.defBuffTurns, skill.defBuffMult, bt) : { mult: skill.defBuffMult, turns: bt }; t.defBuffMult = m.mult; t.defBuffTurns = m.turns; }
      if (skill.spdBuffMult) { const m = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(t.spdBuffMult, t.spdBuffTurns, skill.spdBuffMult, bt) : { mult: skill.spdBuffMult, turns: bt }; t.spdBuffMult = m.mult; t.spdBuffTurns = m.turns; }
      if (skill.critBuffPct) { const m = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(t.critBuffPct, t.critBuffTurns, skill.critBuffPct, bt, 'higher') : { mult: skill.critBuffPct, turns: bt }; t.critBuffPct = m.mult; t.critBuffTurns = m.turns; }
      // loop40: 全体回復+バフ(するめんのうまみ等)で回復対象でない味方
      // (満タン等)はバフが付いても輪・反応が無く、誰に付いたか体で
      // 分からなかった(味方支援技・協力/対戦再生・アリーナのバフ分岐・
      // 通常敵の防御バフは対象ごとに輪・反応が出る)。回復対象は直前に
      // 回復反応が出ているため重ねず、術者本人も宣言の輪と重ねない。
      const arenaHealBuffApplied = !!(skill.atkBuffMult || skill.defBuffMult || skill.spdBuffMult || skill.critBuffPct);
      const arenaHealBuffMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : t.mesh;
      if (arenaHealBuffApplied && !healTargets.includes(t) && arenaHealBuffMesh && arenaHealBuffMesh !== mesh) {
        if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(arenaHealBuffMesh, skillElement, 'buff', { durationMs: arenaHealTiming.ringMs });
        if (typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(arenaHealBuffMesh, 'buff');
      }
    });
    // loop32: 回復+バフ複合技(いちごケア等)はバフが付いても無言だった
    // (味方支援技・協力/対戦再生・アリーナのバフ分岐は上がった能力を出す。
    // 対象がいないときは付いていないため出さない。数値・ターンは不変)
    if (healTargets.length > 0 && (skill.atkBuffMult || skill.defBuffMult || skill.spdBuffMult || skill.critBuffPct)) {
      const arenaHealBuffParts: string[] = [];
      if (skill.atkBuffMult) arenaHealBuffParts.push('こうげきりょく');
      if (skill.defBuffMult) arenaHealBuffParts.push('ぼうぎょりょく');
      if (skill.spdBuffMult) arenaHealBuffParts.push('すばやさ');
      if (skill.critBuffPct) arenaHealBuffParts.push('会心率');
      log(`<span style="color:var(--blue);">てきの ${arenaHealBuffParts.join('と')}が 上がった！</span>`);
    }
    if (skill.cleanse) {
      const cleanseTargets = (skill.cleanse === 'all' || skill.target !== 'single') ? livingAllies : healTargets;
      let arenaCleansedAny = false; // loop28: 誰も解けていないのに浄化ログが出ていた
      cleanseTargets.forEach((t: BattleEnemy) => {
        // loop26: 実際に解けた対象だけに浄化の光と反応を出す(味方側cleanseと
        // 同じ。従来はログだけで、誰が治ったか頭上・体で分からなかった)。
        const hadStatus = (t.atkDebuffTurns || 0) > 0 || t.bound
          || ((t.defBuffTurns || 0) > 0 && (t.defBuffMult ?? 1) > 1) || ((t.spdBuffTurns || 0) > 0 && (t.spdBuffMult ?? 1) < 1) // 周AU: 残りターン0の古い倍率だけで「もとにもどった」と出さない(味方cleanseとそろえる)
          || (t.confuseTurns || 0) > 0 || (t.angerTurns || 0) > 0
          || (t.glareTurns || 0) > 0 || (t.dotTurns || 0) > 0;
        // 2026/12/15 修正(第3周): ねばり(boundSticky)も消す
        t.atkDebuffTurns = 0; t.atkDebuffMult = 1; t.bound = false; (t as any).boundTurns = 0; (t as any).boundSticky = false;
        if ((t.defBuffTurns || 0) > 0 && (t.defBuffMult ?? 1) > 1) { t.defBuffMult = 1; t.defBuffTurns = 0; }
        if ((t.spdBuffTurns || 0) > 0 && (t.spdBuffMult ?? 1) < 1) { t.spdBuffMult = 1; t.spdBuffTurns = 0; }
        t.confuseTurns = 0; t.angerTurns = 0; t.glareTurns = 0;
        t.dotTurns = 0; t.dotPctPerTurn = 0; t.dotLabel = undefined; t.dotColorVar = undefined; // loop30: 色だけ残っていた
        if (hadStatus) {
          arenaCleansedAny = true;
          const cMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : t.mesh;
          if (cMesh && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(cMesh, { color: 0xa8f0c8 });
          // 回復対象は直前に回復反応が出ているため、反応だけ重ねない
          if (cMesh && !healTargets.includes(t) && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(cMesh, 'buff');
        }
      });
      if (arenaCleansedAny) arenaHealEffectAny = true;
      if (arenaCleansedAny) log(`<span style="color:var(--blue);">${escapeHtml(e.type.name)} の 「${escapeHtml(String(skill.name || 'とくぎ'))}」で からだの へんかが もとにもどった！</span>`);
      // loop37: 解けるものが無いと無言だった(味方支援技・協力・対戦は結果を出す)
      else log('てきの からだの へんかは なかった！');
    }
    if (skill.mpRestore) {
      let arenaMpRestoredAny = false; // loop29: 全員MP満タンでも「かいふくした」と出ていた
      supportTargets.forEach((t: BattleEnemy) => {
        // 2026/12/15 修正(残り点検): 最大MPを超えて蓄積しない(通常・協力・対戦と同じ)
        // 2026/12/16 修正(loop6): arenaMaxMp が数値なら0でも上限として使う
        // (999は未設定のときだけ。最大MP0の相手がMPを蓄積できていた)
        const arenaMpCap = (typeof (t as any).arenaMaxMp === 'number') ? Math.max(0, (t as any).arenaMaxMp) : 999;
        const arenaMpBefore = (t as any).arenaMp || 0;
        (t as any).arenaMp = Math.max(arenaMpBefore, Math.min(arenaMpCap, arenaMpBefore + (skill.mpRestore || 0)));
        // loop26: MP回復だけ頭上の数字が無かった(味方側mpRestore・協力・
        // 対戦のMP再生と同じく「MP +N」。満タンでは出さない)。
        if ((t as any).arenaMp > arenaMpBefore) arenaMpRestoredAny = true;
        if ((t as any).arenaMp > arenaMpBefore) {
          arenaHealEffectAny = true;
          const mpMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : t.mesh;
          if (typeof window.showDamagePopup === 'function') window.showDamagePopup((t as any).arenaMp - arenaMpBefore, false, true, 'enemy', false, mpMesh, true, '', 'MP');
          // loop30: MP回復だけ受け側反応が無かった(味方支援技・協力・対戦は反応あり)
          if (mpMesh && mpMesh !== mesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(mpMesh, 'buff');
        }
      });
      if (arenaMpRestoredAny) log(`<span style="color:var(--blue);">${escapeHtml(e.type.name)} の 「${escapeHtml(String(skill.name || 'とくぎ'))}」で MPが かいふくした！</span>`);
      // loop37: 全員MP満タンだと無言だった(味方支援技・協力・対戦は結果を出す)
      else if (supportTargets.length > 0) log('てきの MPは まんたんだ！');
    }
    if (arenaHealEffectAny && typeof window.SFX !== 'undefined' && typeof window.SFX.heal === 'function') window.SFX.heal();
    updateHpBar();
    await waitBattleVirtualMs(arenaHealTiming.durationMs + arenaHealTiming.afterglowMs, arenaHealStartAt); // 拡散〜余韻まで見せる
    return;
  }

  if (role === 'revive') {
    const arenaReviveTiming = supportEffectTiming('revive');
    const arenaReviveStartAt = (typeof window.battleNow === 'function') ? window.battleNow() : 0;
    if (typeof window.triggerSupportSkillMotion === 'function') window.triggerSupportSkillMotion(mesh, 'revive');
    await waitBattleVirtualMs(arenaReviveTiming.effectDelayMs, arenaReviveStartAt);
    if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(mesh, skillElement, 'revive', { durationMs: arenaReviveTiming.ringMs });
    if (!battleState) return;
    const revivePct = (typeof skill.revivePct === 'number' && skill.revivePct > 0) ? skill.revivePct : 0.55;
    const revived = skill.reviveAll ? faintedAllies : faintedAllies.slice(0, 1);
    revived.forEach((en: BattleEnemy) => {
      en.hp = Math.max(1, Math.round(en.maxHp * revivePct));
      en.alive = true;
      (en as any).arenaRevived = true;
      if (typeof resetEnemyBattleStatus === 'function') resetEnemyBattleStatus(en);
      battleState!.enemies.push(en);
      const poolIdx = faintedPool.indexOf(en);
      if (poolIdx !== -1) faintedPool.splice(poolIdx, 1);
    });
    if (typeof window.placeBattleModels === 'function') window.placeBattleModels();
    revived.forEach((en: BattleEnemy) => {
      const revivedMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(en) : en.mesh;
      // 復活した個体だけに入場姿勢(既存個体は再配置でも動かさない)
      if (typeof (window as any).triggerBattleEntranceForModels === 'function') (window as any).triggerBattleEntranceForModels([revivedMesh]);
      if (revivedMesh && typeof window.spawnReviveEffect === 'function') window.spawnReviveEffect(revivedMesh);
      // loop25: 復活後のHP数字と受け側反応が無く、協力・対戦の復活再生や
      // アリーナの回復と比べて「何HPで戻ったか」が頭上に出なかった。
      if (revivedMesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(revivedMesh, 'revive');
      if (typeof window.showDamagePopup === 'function') window.showDamagePopup(en.hp, false, true, 'enemy', false, revivedMesh, revived.length > 1, '', revived.length > 1 ? en.type.name : '');
      log(`<span style="color:var(--gold); font-weight:bold;">${escapeHtml(en.type.name)} が ふっかつした！</span>`);
    });
    // 復活+回復の技: いちばん傷ついた生存味方1人を回復する
    if (skill.healPct) {
      const healOne = battleState.enemies.filter((en: BattleEnemy) => en.hp > 0 && en.alive !== false && en.hp < en.maxHp)
        .sort((a: BattleEnemy, b: BattleEnemy) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
      if (healOne) {
        const hpBefore = healOne.hp;
        healOne.hp = Math.min(healOne.maxHp, healOne.hp + Math.max(1, Math.round(healOne.maxHp * (skill.healPct || 0))));
        if (healOne.hp > hpBefore) {
          logHeal(healOne.type.name, healOne.hp - hpBefore);
          const healMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(healOne) : healOne.mesh;
          if (typeof window.spawnHealEffect === 'function') window.spawnHealEffect(healMesh, { color: 0x5be0ff });
          if (healMesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(healMesh, 'heal');
          if (typeof window.showDamagePopup === 'function') window.showDamagePopup(healOne.hp - hpBefore, false, true, 'enemy', false, healMesh, false, '', healOne.type.name);
        }
      }
    }
    updateHpBar();
    updateAllyHpList();
    await waitBattleVirtualMs(arenaReviveTiming.durationMs + arenaReviveTiming.afterglowMs, arenaReviveStartAt); // 拡散〜余韻まで見せる
    return;
  }

  if (role === 'taunt') {
    const arenaTauntTiming = supportEffectTiming('taunt');
    const arenaTauntStartAt = (typeof window.battleNow === 'function') ? window.battleNow() : 0;
    if (typeof window.triggerSupportSkillMotion === 'function') window.triggerSupportSkillMotion(mesh, 'taunt');
    await waitBattleVirtualMs(arenaTauntTiming.effectDelayMs, arenaTauntStartAt);
    if (!battleState) return;
    (e as any).tauntTurns = skill.tauntTurns || 3;
    if (skill.selfDefBuffMult) {
      const mergedEnemySelfDef = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(e.defBuffMult, e.defBuffTurns, skill.selfDefBuffMult, skill.tauntTurns || 3) : { mult: skill.selfDefBuffMult, turns: Math.max(e.defBuffTurns || 0, skill.tauntTurns || 3) };
      e.defBuffMult = mergedEnemySelfDef.mult;
      e.defBuffTurns = mergedEnemySelfDef.turns;
    }
    if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(mesh, skillElement, 'buff', { durationMs: arenaTauntTiming.ringMs });
    if (typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(mesh, 'buff');
    if (skill.counterTurns) {
      (e as any).counterStanceTurns = skill.counterTurns;
      (e as any).counterMult = skill.counterMult ?? 0.7;
    }
    log(`<span style="color:var(--blue);">${escapeHtml(e.type.name)} は みんなの こうげきを ひきつける かまえを とった！</span>`);
    // loop40: 挑発+反撃の複合技(パイナップル鎧武者のとげとげのかまえ)は
    // 反撃の構えが付いても無言だった(味方挑発・協力・対戦再生・アリーナの
    // バフ分岐は構えを出す。バッジ・盾の光だけでは気づきにくい)。
    if (skill.counterTurns) {
      log(`<span style="color:var(--blue);">${escapeHtml(e.type.name)} は 反撃の構えを とった！</span>`);
    }
    // 挑発中は対象をその敵へ寄せる(プレイヤーは対象を変え直せる)
    battleState.targetIdx = Math.max(0, battleState.enemies.indexOf(e));
    updateHpBar();
    if (typeof updateEnemyTargetRow === 'function') updateEnemyTargetRow();
    await waitBattleVirtualMs(arenaTauntTiming.durationMs + arenaTauntTiming.afterglowMs, arenaTauntStartAt); // 拡散〜余韻まで見せる
    return;
  }

  if (role === 'buff') {
    const arenaBuffTiming = supportEffectTiming('buff');
    const arenaBuffStartAt = (typeof window.battleNow === 'function') ? window.battleNow() : 0;
    if (typeof window.triggerSupportSkillMotion === 'function') window.triggerSupportSkillMotion(mesh, 'buff');
    await waitBattleVirtualMs(arenaBuffTiming.effectDelayMs, arenaBuffStartAt);
    if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(mesh, skillElement, 'buff', { durationMs: arenaBuffTiming.ringMs });
    if (!battleState) return;
    let buffTargets: BattleEnemy[];
    if (skill.target === 'single') {
      const picked = skill.defBuffMult
        ? (hurtAllies[0] || e)
        : livingAllies.slice().sort((a: BattleEnemy, b: BattleEnemy) => (b.type.atk || 0) - (a.type.atk || 0))[0] || e;
      buffTargets = [picked];
    } else {
      buffTargets = livingAllies;
    }
    const buffTurns = skill.buffTurns || 3;
    buffTargets.forEach((t: BattleEnemy) => {
      // loop29: かばう/反撃/浄化だけのバフ技でも対象全員に輪・反応が出ていた
      const arenaBuffApplied = !!(skill.atkBuffMult || skill.defBuffMult || skill.spdBuffMult || skill.critBuffPct);
      if (skill.atkBuffMult) { const m = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(t.atkBuffMult, t.atkBuffTurns, skill.atkBuffMult, buffTurns, 'higher') : { mult: skill.atkBuffMult, turns: buffTurns }; t.atkBuffMult = m.mult; t.atkBuffTurns = m.turns; }
      if (skill.defBuffMult) { const m = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(t.defBuffMult, t.defBuffTurns, skill.defBuffMult, buffTurns) : { mult: skill.defBuffMult, turns: buffTurns }; t.defBuffMult = m.mult; t.defBuffTurns = m.turns; }
      if (skill.spdBuffMult) { const m = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(t.spdBuffMult, t.spdBuffTurns, skill.spdBuffMult, buffTurns) : { mult: skill.spdBuffMult, turns: buffTurns }; t.spdBuffMult = m.mult; t.spdBuffTurns = m.turns; }
      if (skill.critBuffPct) { const m = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(t.critBuffPct, t.critBuffTurns, skill.critBuffPct, buffTurns, 'higher') : { mult: skill.critBuffPct, turns: buffTurns }; t.critBuffPct = m.mult; t.critBuffTurns = m.turns; }
      const tMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : t.mesh;
      // loop31: 術者本人は宣言で支援モーション+輪が出ているため、対象側の
      // 輪・反応を重ねない(味方バフ・協力バフ再生と同じ)。
      if (arenaBuffApplied && tMesh && tMesh !== mesh && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(tMesh, skillElement, 'buff', { durationMs: arenaBuffTiming.ringMs });
      if (arenaBuffApplied && tMesh && tMesh !== mesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(tMesh, 'buff');
    });
    // 2026/12/14 修正(朝までのバグ見つけ): バフ+回復複合技(ほくほくガード等)は
    // buff 分岐で回復が落ちていた。バフ対象へ回復も付ける。
    if (skill.healPct) {
      buffTargets.forEach((t: BattleEnemy) => {
        if (t.hp <= 0 || t.hp >= t.maxHp) return;
        const hpBefore = t.hp;
        t.hp = Math.min(t.maxHp, t.hp + Math.max(1, Math.round(t.maxHp * (skill.healPct || 0))));
        if (t.hp > hpBefore) {
          logHeal(t.type.name, t.hp - hpBefore);
          const tMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(t) : t.mesh;
          if (typeof window.spawnHealEffect === 'function') window.spawnHealEffect(tMesh, { color: 0x5be0ff });
          // loop30: 能力バフの無い回復複合技では回復の受け側反応が無かった
          if (!(skill.atkBuffMult || skill.defBuffMult || skill.spdBuffMult || skill.critBuffPct)
              && tMesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(tMesh, 'heal');
          if (typeof window.showDamagePopup === 'function') window.showDamagePopup(t.hp - hpBefore, false, true, 'enemy', false, tMesh, buffTargets.length > 1, '', buffTargets.length > 1 ? t.type.name : '');
        }
      });
    }
    if (skill.cleanseSelf) {
      // loop28: 解けるものが無いときも「とりもどした」+緑の光が出ていた
      const arenaCleanseChanged = (e.atkDebuffTurns || 0) > 0 || !!e.bound || ((e as any).boundTurns || 0) > 0
        || (e.confuseTurns || 0) > 0 || (e.angerTurns || 0) > 0 || (e.glareTurns || 0) > 0;
      e.atkDebuffTurns = 0; e.atkDebuffMult = 1; e.bound = false; (e as any).boundTurns = 0; (e as any).boundSticky = false; // loop19: 残り回数も消す(再束縛で古い回数が復活しないように)
      e.confuseTurns = 0; e.angerTurns = 0; e.glareTurns = 0;
      if (arenaCleanseChanged) {
        log(`${escapeHtml(e.type.name)} は ちからを とりもどした！`);
        // loop27: 浄化の緑の光が無かった(通常敵cleanseSelfはloop26で追加済み)
        if (mesh && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(mesh, { color: 0xa8f0c8 });
      } else {
        // loop37: 解けるものが無いと無言だった(味方攻撃技cleanseSelf・対戦は結果を出す)
        log('てきの からだの へんかは なかった！');
      }
    }
    // 2026/12/11 追加(キャラ強さ調整): かばう・反撃の構え(アリーナ敵)
    if (skill.coverTurns) {
      livingAllies.forEach((t: BattleEnemy) => { if (t !== e) (t as any).coverTurns = 0; });
      (e as any).coverTurns = skill.coverTurns;
      (e as any).coverMult = skill.coverMult ?? 0.7;
      if (skill.selfDefBuffMult) {
        const m = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(e.defBuffMult, e.defBuffTurns, skill.selfDefBuffMult, skill.coverTurns) : { mult: skill.selfDefBuffMult, turns: skill.coverTurns };
        e.defBuffMult = m.mult; e.defBuffTurns = m.turns;
      }
      log(`<span style="color:var(--blue);">${escapeHtml(e.type.name)} が みんなを かばう構えを とった！</span>`);
    }
    if (skill.counterTurns) {
      (e as any).counterStanceTurns = skill.counterTurns;
      (e as any).counterMult = skill.counterMult ?? 0.7;
      if (skill.selfDefBuffMult && !skill.coverTurns) {
        const m = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(e.defBuffMult, e.defBuffTurns, skill.selfDefBuffMult, skill.counterTurns) : { mult: skill.selfDefBuffMult, turns: skill.counterTurns };
        e.defBuffMult = m.mult; e.defBuffTurns = m.turns;
      }
      log(`<span style="color:var(--blue);">${escapeHtml(e.type.name)} は 反撃の構えを とった！</span>`);
    }
    // loop30: 能力バフが付いても汎用文だけで何が上がったか分からず、
    // かばう/反撃だけのときは具体ログと汎用文が重なっていた。
    const arenaBuffStatAny = !!(skill.atkBuffMult || skill.defBuffMult || skill.spdBuffMult || skill.critBuffPct);
    if (arenaBuffStatAny) {
      const arenaBuffParts: string[] = [];
      if (skill.atkBuffMult) arenaBuffParts.push('こうげきりょく');
      if (skill.defBuffMult) arenaBuffParts.push('ぼうぎょりょく');
      if (skill.spdBuffMult) arenaBuffParts.push('すばやさ');
      if (skill.critBuffPct) arenaBuffParts.push('会心率');
      log(`<span style="color:var(--blue);">てきの ${arenaBuffParts.join('と')}が 上がった！</span>`);
    }
    if (!arenaBuffStatAny && !skill.coverTurns && !skill.counterTurns && !skill.healPct) {
      log(`<span style="color:var(--blue);">${escapeHtml(e.type.name)} の 「${escapeHtml(String(skill.name || 'とくぎ'))}」！</span>`);
    }
    updateHpBar();
    await waitBattleVirtualMs(arenaBuffTiming.durationMs + arenaBuffTiming.afterglowMs, arenaBuffStartAt); // 拡散〜余韻まで見せる
    return;
  }

  // attack / debuff(ダメージ付きデバフもここで処理する)
  // 2026/12/15 修正(残り点検): 全体デバフは target:'all' 定義で aoe が無い。
  // アリーナ敵だけ1体にしか効いていなかった(プレイヤー側は全体)。
  const arenaSkillIsAoe = !!(skill.aoe || (skill.role === 'debuff' && skill.target === 'all'));
  const targets = arenaSkillIsAoe ? alive.slice() : [primaryTarget];
  const arenaUltimateMotion = (typeof (skill as any).ultimateMotion === 'string' && (skill as any).ultimateMotion) ? (skill as any).ultimateMotion : '';
  const motionUsed = arenaUltimateMotion
    ? (arenaUltimateMotion === 'breath' ? 'breath' : ((window.ULTIMATE_WEAPON_CONFIGS && window.ULTIMATE_WEAPON_CONFIGS[arenaUltimateMotion]?.style) || 'bodyslam'))
    : (typeof skill.motion === 'string' && skill.motion) ? skill.motion : 'normal';
  await strikeMotion(motionUsed, findModelFor(primaryTarget), skillElement, !!(skill as any).explosion, arenaChargeFire, skill.desperate ? 0.15 + 0.85 * Math.max(0, Math.min(1, 1 - (e.hp / Math.max(1, e.maxHp)))) : 0, arenaUltimateMotion);
  if (!battleState) return;
  const hasDamage = typeof skill.dmgMult === 'number' && skill.dmgMult > 0;
  // 2026/12/11 追加(キャラ強さ調整): 背水の一撃・ため攻撃の倍率
  const arenaHpRatio = e.maxHp > 0 ? e.hp / e.maxHp : 1;
  const arenaBaseMult = arenaChargeFire ? (skill.chargeMult || skill.dmgMult || 1)
    : skill.desperate ? 1.2 + (1 - arenaHpRatio) * 1.8
    : (skill.dmgMult || 1);
  let arenaTotalDealt = 0;
  let arenaDebuffHitAny = false;
  // 2026/12/14 修正(リリース前点検): 全体とくぎもかばう役が他の味方の分を
  // 集めて受ける仕様なのに、アリーナ敵の全体技だけ対象外になっていた。
  // ボス必殺と同じく、他者の分は coverMult で集めて最後にかばう側へ当て、
  // 状態異常等の追加効果もかばう役だけに付く。
  const arenaAoeCoverer: Fighter | null = arenaSkillIsAoe
    ? (alive.find((f: Fighter) => (f.coverTurns || 0) > 0 && f.hp > 0) || null) : null;
  let arenaCoverPending = 0;
  // 2026/12/16 修正(loop6): 集約分はその場でかばう役本人へ当て、倒れた時点で
  // 集約を打ち切って以降は各自が受ける(表示だけ最後にまとめる)。追加効果は
  // 実際に直接当たった生存者へ(下の対象ごとの判定がその形)。他経路と同じ扱い。
  let arenaCoverFaintLogged = false;
  const arenaFlushCoverPending = (): void => {
    if (!arenaAoeCoverer || arenaCoverPending <= 0) return;
    const coveredTotal = arenaCoverPending;
    arenaCoverPending = 0;
    const coverModel = findModelFor(arenaAoeCoverer);
    logDamage(arenaAoeCoverer.name, coveredTotal, false);
    if (typeof window.triggerHitReaction === 'function') {
      window.triggerHitReaction(coverModel, { big: false, element: skillElement as ElementKey, damage: coveredTotal, critical: false, sourceMesh: mesh });
    }
    if (typeof (window as any).spawnSlashArcFX === 'function' && coverModel) {
      (window as any).spawnSlashArcFX(coverModel, skillElement, { scale: 0.88, sourceMesh: mesh });
    }
    if (typeof window.showDamagePopup === 'function') window.showDamagePopup(coveredTotal, false, false, 'ally', false, coverModel, false, '', '', arenaAoeCoverer.hp <= 0);
    updateAllyHpList();
    if (arenaAoeCoverer.hp <= 0) {
      arenaAoeCoverer.chargingSkill = null; arenaAoeCoverer.chargeTargetRef = null;
      if (!arenaCoverFaintLogged) {
        arenaCoverFaintLogged = true;
        log(`${escapeHtml(arenaAoeCoverer.name)} は たおれた！`);
        if (typeof window.triggerFaintEffect === 'function') window.triggerFaintEffect(coverModel);
      }
    } else {
      if (typeof window.maybeEquipCounterAttack === 'function') window.maybeEquipCounterAttack(arenaAoeCoverer, e);
      if (typeof window.maybeCounterStanceAttack === 'function') window.maybeCounterStanceAttack(arenaAoeCoverer, e);
      if (typeof window.maybeUrchinThornCounterOnAllyHit === 'function') window.maybeUrchinThornCounterOnAllyHit(arenaAoeCoverer, e);
    }
  };
  if (arenaAoeCoverer && targets.length > 1) {
    log(`<span style="color:var(--blue); font-weight:bold;">${escapeHtml(arenaAoeCoverer.name)} が みんなを かばった！</span>`);
  }
  const hits = Math.max(1, Math.floor(Number(skill.hits) || 1));
  const powerBonus = (typeof (window as any).SKILL_ATTACK_POWER_BONUS === 'number') ? (window as any).SKILL_ATTACK_POWER_BONUS : 1.3;
  let anyEffective = false;
  let anyWeak = false;
  for (const target of targets) {
    if (!battleState) return;
    if (target.hp <= 0) continue;
    if (hasDamage) {
      const affinityMap = window.ELEMENT_AFFINITY ? window.ELEMENT_AFFINITY[skillElement as ElementKey] : null;
      const targetElement: string = target.element || 'nature';
      const affinity = (affinityMap && typeof affinityMap[targetElement as ElementKey] === 'number')
        ? affinityMap[targetElement as ElementKey]! : 1.0;
      if (affinity > 1.0) anyEffective = true;
      else if (affinity < 1.0) anyWeak = true;
      for (let h = 0; h < hits; h++) {
        if (target.hp <= 0) break;
        const critChance = (typeof calcCritRateTotal === 'function')
          ? calcCritRateTotal(((e.critBuffTurns || 0) > 0) ? (e.critBuffPct || 0) : 0, skill.critChance || 0)
          : Math.min(0.65, (skill.critChance || 0) + (((e.critBuffTurns || 0) > 0) ? (e.critBuffPct || 0) : 0));
        const crit = Math.random() < critChance;
        let dmg = rollBaseDmg();
        if (crit) dmg = Math.round(dmg * 1.7);
        dmg = Math.round(dmg * affinity * ((arenaBaseMult * powerBonus) / hits));
        const coveredByAoe = !!(arenaAoeCoverer && target !== arenaAoeCoverer && arenaAoeCoverer.hp > 0);
        const mitigated = mitigateDamage(target, dmg, !!arenaCoveredFrom && !arenaSkillIsAoe && target === primaryTarget);
        if (coveredByAoe) {
          const coveredDmg = Math.max(1, Math.round(mitigated.dmg * (arenaAoeCoverer!.coverMult ?? 0.7)));
          arenaAoeCoverer!.hp = Math.max(0, arenaAoeCoverer!.hp - coveredDmg);
          if (arenaAoeCoverer!.hp <= 0) { arenaAoeCoverer!.chargingSkill = null; arenaAoeCoverer!.chargeTargetRef = null; }
          arenaCoverPending += coveredDmg;
          arenaTotalDealt += coveredDmg;
        } else {
          if (mitigated.defended) log(`<span style="color:var(--defend);">${escapeHtml(target.name)} は ぼうぎょして ダメージを おさえた！</span>`);
          if (mitigated.clothesGuard) log(`<span style="color:var(--gold);">✦ ${escapeHtml(target.name)}の 服が光った！ ダメージを おさえた！</span>`);
          arenaTotalDealt += mitigated.dmg;
          applyDamageToFighter(target, mitigated.dmg, crit, skillElement);
          if (target === arenaAoeCoverer && target.hp <= 0) arenaCoverFaintLogged = true;
        }
        // 2026/12/09 追加(星5は最強格): 反撃で倒れた相手の技はここで止める
        if (e.hp <= 0) break;
      }
    }
    if (e.hp <= 0) break;
    if (target.hp > 0 && !(arenaAoeCoverer && target !== arenaAoeCoverer && arenaAoeCoverer.hp > 0)) {
      const needsHitRoll = !!(skill.bindTarget || skill.atkDebuffMult || skill.defDebuffMult || skill.spdDebuffMult || skill.confuseChance || skill.angerChance || skill.glareChance || skill.poisonChance || skill.burnChance);
      const hitRoll = needsHitRoll
        ? ((typeof window.rollDebuffHit === 'function') ? window.rollDebuffHit(skill) : Math.random() < (skill.hitRate ?? 1))
        : true;
      if (!hitRoll) {
        log(`${escapeHtml(target.name)} には きかなかった！`);
      } else {
        // 2026/12/09 追加(星5は最強格): 状態異常無効の星5装備は足止め・攻撃力ダウンもはね返す
        const statusGuarded = typeof window.getEquipStatusGuardItem === 'function' && !!window.getEquipStatusGuardItem(target);
        let guardLogged = false;
        // loop27: 実際に付いた分だけ数える。デバフの無い攻撃技や、無効装備で
        // 全部弾かれた場合にもデバフの輪・反応が出て被弾反応を上書きしていた。
        let arenaDebuffApplied = false;
        if (skill.bindTarget) {
          if (statusGuarded) {
            if (typeof window.equipStatusGuardLog === 'function') { window.equipStatusGuardLog(target); guardLogged = true; }
          } else {
            arenaDebuffApplied = true;
            target.bound = true;
            target.boundTurns = Math.max(target.boundTurns || 0, skill.bindTurns || 1);
            log(`${escapeHtml(target.name)} は からみつかれて うごけなくなった！`);
          }
        }
        if (skill.defDebuffMult) {
          if (statusGuarded) {
            if (!guardLogged && typeof window.equipStatusGuardLog === 'function') { window.equipStatusGuardLog(target); guardLogged = true; }
          } else {
            arenaDebuffApplied = true;
            const mergedArenaDefDown = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(target.defBuffMult, target.defBuffTurns, skill.defDebuffMult, skill.debuffTurns || 2) : { mult: skill.defDebuffMult, turns: skill.debuffTurns || 2 };
            target.defBuffMult = mergedArenaDefDown.mult;
            target.defBuffTurns = mergedArenaDefDown.turns;
            log(`${escapeHtml(target.name)} の ぼうぎょりょくが さがった！`);
          }
        }
        if (skill.spdDebuffMult) {
          if (statusGuarded) {
            if (!guardLogged && typeof window.equipStatusGuardLog === 'function') { window.equipStatusGuardLog(target); guardLogged = true; }
          } else {
            arenaDebuffApplied = true;
            const mergedArenaSpdDown = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(target.spdBuffMult, target.spdBuffTurns, skill.spdDebuffMult, skill.debuffTurns || 2) : { mult: skill.spdDebuffMult, turns: skill.debuffTurns || 2 };
            target.spdBuffMult = mergedArenaSpdDown.mult;
            target.spdBuffTurns = mergedArenaSpdDown.turns;
            log(`${escapeHtml(target.name)} の すばやさが さがった！`);
          }
        }
        if (skill.atkDebuffMult) {
          if (statusGuarded) {
            if (!guardLogged && typeof window.equipStatusGuardLog === 'function') window.equipStatusGuardLog(target);
          } else {
            arenaDebuffApplied = true;
            const mergedArenaAtkDown = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(target.atkDebuffMult, target.atkDebuffTurns, skill.atkDebuffMult, skill.debuffTurns || 2, 'lower') : { mult: skill.atkDebuffMult, turns: skill.debuffTurns || 2 };
            target.atkDebuffMult = mergedArenaAtkDown.mult;
            target.atkDebuffTurns = mergedArenaAtkDown.turns;
            log(`${escapeHtml(target.name)} の こうげきりょくが さがった！`);
          }
        }
        const arenaStatusApplied = applyArenaSkillStatusToFighter(skill, target, hitRoll);
        // 2026/12/17 修正(夜間点検): 吸収回復の判定は命中抽選ではなく
        // 実際に付いたかどうか。状態異常無効の装備で全部弾かれても
        // 回復していた(通常戦闘のデバフ無効と同じ扱いにそろえる)。
        if (arenaDebuffApplied || arenaStatusApplied) arenaDebuffHitAny = true;
        if (arenaDebuffApplied || arenaStatusApplied) {
          const targetModel = findModelFor(target);
          if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(targetModel, skillElement, 'debuff');
          if (typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(targetModel, 'debuff');
        }
      }
    }
  }
  // 集約分は既に本人へ当て済み。ここは表示だけ(かばう役・攻撃側の生死で消さない)
  arenaFlushCoverPending();
  if (anyEffective) log('<span style="color:var(--red);">こうかは ばつぐんだ！</span>');
  else if (anyWeak) log('<span style="color:var(--gold);">こうかは いまひとつ のようだ…</span>');
  if (e.hp > 0 && skill.cleanseSelf) {
    const arenaAtkCleanseChanged = (e.atkDebuffTurns || 0) > 0 || !!e.bound || ((e as any).boundTurns || 0) > 0; // loop28
    e.atkDebuffTurns = 0; e.atkDebuffMult = 1; e.bound = false; (e as any).boundTurns = 0; (e as any).boundSticky = false; // loop19: 残り回数も消す(再束縛で古い回数が復活しないように)
    if (arenaAtkCleanseChanged) {
      log(`${escapeHtml(e.type.name)} は ちからを とりもどした！`);
      // loop27: 浄化の緑の光と敵バッジ即時更新が無かった(通常敵はloop26で済み)
      if (mesh && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(mesh, { color: 0xa8f0c8 });
    } else {
      // loop37: 解けるものが無いと無言だった(味方攻撃技cleanseSelf・対戦は結果を出す)
      log('てきの からだの へんかは なかった！');
    }
    updateHpBar();
  }
  // 2026/12/11 追加(キャラ強さ調整): 吸収(攻撃技は与ダメージ割合、デバフ技は最大HP割合)
  if (e.hp > 0 && skill.lifestealPct && e.hp < e.maxHp) {
    const drainBase = hasDamage ? arenaTotalDealt : (arenaDebuffHitAny ? e.maxHp : 0);
    if (drainBase > 0) {
      const hpBefore = e.hp;
      e.hp = Math.min(e.maxHp, e.hp + Math.max(1, Math.round(drainBase * skill.lifestealPct)));
      if (e.hp > hpBefore) {
        logHeal(e.type.name, e.hp - hpBefore);
        // loop26: 吸収回復がログだけで、頭上の数字・回復の光・敵HPバー更新が
        // 無かった(味方側lifestealは数字と光が出る)。数値・対象は不変。
        if (mesh && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(mesh, { color: 0xc89bff });
        if (typeof window.showDamagePopup === 'function') window.showDamagePopup(e.hp - hpBefore, false, true, 'enemy', false, mesh);
        updateHpBar();
      }
    }
  }
  // 2026/12/11 追加(ユーザー決定): 爆発系の技は使用者(アリーナの敵)も反動を受ける。
  // 使用1回につき1回だけ。自傷では倒れずHP1で残る。
  if (e.hp > 0 && typeof window.applyExplosionSelfDamageToEnemy === 'function') {
    const selfPct = (typeof window.enemyExplosionSelfDamagePct === 'function')
      ? window.enemyExplosionSelfDamagePct(skill, (e.type && typeof e.type.moveName === 'string') ? e.type.moveName : null) : 0;
    window.applyExplosionSelfDamageToEnemy(e, selfPct);
  }
  updateAllyHpList();
  await finishMotion();
}
window.performArenaEnemyAction = performArenaEnemyAction;


/* =========================================================
   裏ボスおこげ龍の行動表 (2026/12/13、行動・モーション仕様書)
   敵ボスにMPはなく、クールダウンと確率・条件で制御する。
   状態異常・デバフは既存のみ(bind / defDown / やけど)、新機構なし。
   溜め大技は既存 ultimateCharged 経路(performBossUltimate、
   全体2000＋やけど35%)をそのまま使う。
   ========================================================= */
const DRAGON_BREATH_CHANCE = 0.25;
const DRAGON_BREATH_CHANCE_AWAKENED = 0.35;
const DRAGON_BREATH_CD = 2;
const DRAGON_BIND_ROAR_CD = 4;
const DRAGON_BIND_ROAR_CD_AWAKENED = 3;
const DRAGON_DEF_ROAR_CD = 5;
const DRAGON_DEF_ROAR_CD_AWAKENED = 4;
const DRAGON_AWAKEN_ATK_MULT = 1.25;
(window as any).DRAGON_BREATH_CHANCE = DRAGON_BREATH_CHANCE;
(window as any).DRAGON_BIND_ROAR_CD = DRAGON_BIND_ROAR_CD;
(window as any).DRAGON_DEF_ROAR_CD = DRAGON_DEF_ROAR_CD;
(window as any).DRAGON_AWAKEN_ATK_MULT = DRAGON_AWAKEN_ATK_MULT;

function isDragonBossEnemy(e: BattleEnemy): boolean {
  return !!(e && e.type && e.type.name === ((window as any).DRAGON_TYPE_NAME || 'おこげ龍'));
}
(window as any).isDragonBossEnemy = isDragonBossEnemy;

/** 龍の基礎ダメージ(既存の敵攻撃式と同じ作法。倍率だけ技ごとに変える) */
function dragonBaseDamage(e: BattleEnemy, mult: number): number {
  const enemyAtkMult = ((typeof window.ENEMY_ATK_MULT === 'number') ? window.ENEMY_ATK_MULT : 0.75)
    * ((typeof enemyStageAtkMultFor === 'function') ? enemyStageAtkMultFor(e) : 1);
  let dmg = Math.max(1, Math.round((e.type.atk || 5) * enemyAtkMult * (0.9 + Math.random() * 0.2) * mult));
  if ((e.atkDebuffTurns || 0) > 0) dmg = Math.round(dmg * (e.atkDebuffMult ?? 1));
  if ((e.atkBuffTurns || 0) > 0) dmg = Math.round(dmg * (e.atkBuffMult ?? 1));
  if ((e.angerTurns || 0) > 0) dmg = Math.round(dmg * (e.angerAtkMult ?? 1.3));
  if ((e as any).dragonAwakened) dmg = Math.round(dmg * DRAGON_AWAKEN_ATK_MULT);
  return Math.max(1, dmg);
}

/** ぼうぎょ・防御バフ等の軽減(全体技用。既存必殺と同じ作法) */
function dragonMitigate(target: Fighter, dmg: number): number {
  const defReduction = typeof window.DEFEND_DAMAGE_REDUCTION === 'number' ? window.DEFEND_DAMAGE_REDUCTION : 0.5;
  if (target.defending) dmg = Math.max(1, Math.round(dmg * defReduction));
  if ((target.defBuffTurns ?? 0) > 0) dmg = Math.round(dmg * (target.defBuffMult ?? 1));
  return Math.max(1, dmg);
}

/**
 * 龍の通常ターン行動。true を返したらこのターンは終了。
 * false のときは通常攻撃(うねる大龍の爪)へ進む。
 */
// 2026/12/16 修正(判断待ち対応): 龍ブレス・まねる返しも反撃判定を通す。
// 実際に受けた者ごとに1回だけ(かばう集約分は集約後に1回)。
function dragonCounterOnce(recipients: Fighter[], e: BattleEnemy): void {
  const dragonCounterActionId = (typeof (window as any).beginCoverCounterAction === 'function')
    ? (window as any).beginCoverCounterAction() : undefined;
  [...new Set(recipients)].forEach((t: Fighter) => {
    if (t.hp <= 0 || e.hp <= 0) return;
    if (typeof window.maybeEquipCounterAttack === 'function') window.maybeEquipCounterAttack(t, e);
    if (typeof window.maybeCounterStanceAttack === 'function') window.maybeCounterStanceAttack(t, e, dragonCounterActionId);
    if (typeof window.maybeUrchinThornCounterOnAllyHit === 'function') window.maybeUrchinThornCounterOnAllyHit(t, e);
  });
}

/**
 * 龍デバフ咆哮の演出開始(2026/12/16 追加)。姿勢は models-dragon-glb.ts が
 * dragonRoar の種類で分け、赤い気配の波は全味方へ飛ばして到着を
 * 効果適用(wait(850)後)と一致させる。GLB未読込の手組みフォールバックでは
 * 咆哮クリップが出ないため、汎用デバフ支援モーションと足元輪で補完する。
 * 効果量・持続・対象・待ち時間は変えない。
 */
function startDragonDebuffRoarFx(mesh: any, kind: string, alive: Fighter[]): void {
  if (!mesh) return;
  if (mesh.userData && mesh.userData.dragonFallback) {
    if (typeof window.triggerSupportSkillMotion === 'function') window.triggerSupportSkillMotion(mesh, 'debuff');
    if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(mesh, 'fire', 'debuff');
  }
  const targetMeshes = alive.filter((t: Fighter) => t.hp > 0)
    .map((t: Fighter) => findModelFor(t)).filter(Boolean);
  if (typeof (window as any).spawnDragonDebuffWave === 'function') {
    (window as any).spawnDragonDebuffWave(mesh, kind, targetMeshes);
  }
}

async function performDragonTurn(e: BattleEnemy, alive: Fighter[]): Promise<boolean> {
  const mesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : e.mesh;
  const st = (e as any).dragonState || ((e as any).dragonState = { breathCd: 0, bindCd: 2, defCd: 3, mimicCd: 1 });
  if (st.breathCd > 0) st.breathCd--;
  if (st.bindCd > 0) st.bindCd--;
  if (st.defCd > 0) st.defCd--;
  if ((st.mimicCd || 0) > 0) st.mimicCd--;
  const awakened = !!(e as any).dragonAwakened;

  // 覚醒「飴の逆鱗」: HP1/3以下で一度だけ。攻撃×1.25＋咆哮間隔短縮、復活なし
  if (!awakened && e.maxHp > 0 && e.hp <= e.maxHp / 3) {
    (e as any).dragonAwakened = true;
    st.bindCd = Math.min(st.bindCd, 1);
    st.defCd = Math.min(st.defCd, 2);
    if (mesh) mesh.userData.dragonRoar = { kind: 'awaken', at: battleNow() };
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.bossRoar === 'function') window.SFX.bossRoar();
    if (typeof window.spawnBossChargeGlow === 'function') window.spawnBossChargeGlow(mesh, 'fire');
    log(`<span style="color:var(--red); font-weight:bold;">おこげ龍の逆鱗に触れた！ こうげきりょくが 上がった！</span>`);
    await wait(1100);
    return true;
  }

  const allyBuffed = alive.some((f: Fighter) => ((f as any).atkBuffTurns || 0) > 0 || ((f.defBuffTurns ?? 0) > 0 && (f.defBuffMult ?? 1) < 1));
  const roll = Math.random();

  // 2026/12/13 追加(ドラゴンのまねる): 味方が直前に使った攻撃とくぎをまねて返す。
  // 記録は既存の lastAllySkill(必殺・復活・ため攻撃は記録されない)。
  // 威力はまねた技の dmgMult を龍の攻撃力で再現する。かばうは通用する
  // (全体技をまねた場合もかばう役が他の味方の分を集めて受ける)。
  // クールダウン3ターン・発動40%。
  const mimicRec = (battleState as any)?.lastAllySkill as { skill: any; fighterName: string } | undefined;
  if ((st.mimicCd || 0) <= 0 && mimicRec && mimicRec.skill && mimicRec.skill.role === 'attack'
      && (mimicRec.skill.dmgMult || mimicRec.skill.aoe) && Math.random() < 0.4) {
    st.mimicCd = 3;
    const mSkill = mimicRec.skill;
    logAction(e.type.name, `まねる「${mSkill.name}」`, mSkill.aoe ? 'みんな' : 'みかた1人');
    log(`<span style="color:var(--red); font-weight:bold;">おこげ龍が ${escapeHtml(mimicRec.fighterName)} の「${escapeHtml(mSkill.name)}」を まねて返した！</span>`);
    // 2026/12/16 モーション点検loop12: 従来は技によらず800ms固定で、
    // 跳ぶ技(着弾約1148ms)では山の前に、斬る技(約750ms)では山の後に
    // ダメージが入っていた。まねた技のモーション種別の着弾時刻まで待つ
    // (wait の1.15倍換算を割って、数字・判定を着弾に合わせる)。
    const mimicMotion = mSkill.motion || 'breath';
    const mimicStrikeMs = (typeof window.getAttackMotionStrikeDelay === 'function')
      ? window.getAttackMotionStrikeDelay(mimicMotion, true) : 800;
    if (typeof window.triggerAttackMotion === 'function') {
      window.triggerAttackMotion(mesh, { x: 0, z: 1 }, mimicMotion, { element: mSkill.effectElement || 'fire', bossUltimate: false });
    }
    await wait(mimicStrikeMs / 1.15);
    if (!battleState) return true;
    const mimicTargets: Fighter[] = mSkill.aoe ? alive.filter((t: Fighter) => t.hp > 0)
      : [alive[Math.floor(Math.random() * alive.length)]].filter((t): t is Fighter => !!t);
    // かばう通用: 全体技をまねた場合も、かばう役が他の味方の分を集めて受ける。
    const mimicCoverer = alive.find((f: Fighter) => ((f as any).coverTurns || 0) > 0 && f.hp > 0) || null;
    let mimicCoverExtra = 0;
    // 2026/12/16 修正(loop6): 集約分はその場でかばう役本人へ当て、倒れた時点で
    // 集約を打ち切って以降は各自が受ける(表示だけ最後にまとめる)。他経路と同じ。
    let mimicCoverFaintLogged = false;
    const mimicRecipients: Fighter[] = [];
    for (const t of mimicTargets) {
      if (t.hp <= 0) continue;
      let dmg = dragonMitigate(t, dragonBaseDamage(e, (mSkill.dmgMult || 1) * (mSkill.aoe ? 0.8 : 1)));
      if (mimicCoverer && t !== mimicCoverer && mimicCoverer.hp > 0) {
        if (mSkill.aoe) {
          const coveredDmg = Math.max(1, Math.round(dmg * (((mimicCoverer as any).coverMult as number) || 0.7)));
          mimicCoverer.hp = Math.max(0, mimicCoverer.hp - coveredDmg);
          mimicCoverExtra += coveredDmg;
          continue;
        }
        log(`<span style="color:var(--blue); font-weight:bold;">${escapeHtml(mimicCoverer.name)} が ${escapeHtml(t.name)} を かばった！</span>`);
        dmg = Math.round(dmg * (((mimicCoverer as any).coverMult as number) || 0.7));
        const ct = mimicCoverer;
        mimicRecipients.push(ct);
        ct.hp = Math.max(0, ct.hp - dmg);
        const cm = findModelFor(ct);
        // loop27: かばう側だけ被弾反応・盾閃光・倒れる演出が無かった
        // (ブレスのかばう側・まね返しの本対象にはある)。
        if (cm && typeof (window as any).flashStanceShield === 'function') (window as any).flashStanceShield(cm);
        if (cm && typeof window.spawnElementEffect === 'function') window.spawnElementEffect(cm, mSkill.effectElement || 'fire', { sourceMesh: mesh });
        if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(cm, { element: mSkill.effectElement || 'fire', big: true, sourceMesh: mesh });
        if (typeof window.showDamagePopup === 'function') window.showDamagePopup(dmg, true, false, 'ally', false, cm, true, '', ct.name, ct.hp <= 0);
        if (ct.hp <= 0) {
          log(`${escapeHtml(ct.name)} は たおれた！`);
          if (typeof window.triggerFaintEffect === 'function') window.triggerFaintEffect(cm);
        }
        await wait(220);
        continue;
      }
      mimicRecipients.push(t);
      t.hp = Math.max(0, t.hp - dmg);
      const tm = findModelFor(t);
      // loop30: まね返しだけ対象への属性エフェクトが無かった
      if (tm && typeof window.spawnElementEffect === 'function') window.spawnElementEffect(tm, mSkill.effectElement || 'fire', { sourceMesh: mesh });
      if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(tm, { element: mSkill.effectElement || 'fire', big: true, sourceMesh: mesh });
      if (typeof window.showDamagePopup === 'function') window.showDamagePopup(dmg, true, false, 'ally', false, tm, true, '', t.name, t.hp <= 0);
      if (t.hp <= 0) {
        if (t === mimicCoverer) mimicCoverFaintLogged = true;
        log(`${escapeHtml(t.name)} は たおれた！`);
        if (typeof window.triggerFaintEffect === 'function') window.triggerFaintEffect(tm);
      }
      await wait(220);
    }
    if (mimicCoverer && mimicCoverExtra > 0) {
      log(`<span style="color:var(--blue); font-weight:bold;">${escapeHtml(mimicCoverer.name)} が みんなを かばった！</span>`);
      // 集約分は既に本人へ当て済み。ここは表示だけ(倒れていても消さない)
      const cm = findModelFor(mimicCoverer);
      if (cm && typeof (window as any).flashStanceShield === 'function') (window as any).flashStanceShield(cm);
      if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(cm, { element: mSkill.effectElement || 'fire', big: true, sourceMesh: mesh });
      if (typeof window.showDamagePopup === 'function') window.showDamagePopup(mimicCoverExtra, true, false, 'ally', false, cm, true, '', mimicCoverer.name, mimicCoverer.hp <= 0);
      if (mimicCoverer.hp <= 0 && !mimicCoverFaintLogged) {
        mimicCoverFaintLogged = true;
        log(`${escapeHtml(mimicCoverer.name)} は たおれた！`);
        if (typeof window.triggerFaintEffect === 'function') window.triggerFaintEffect(cm);
      }
    }
    if (mimicCoverer && mimicCoverExtra > 0) mimicRecipients.push(mimicCoverer);
    dragonCounterOnce(mimicRecipients, e);
    updateHpBar();
    updateAllyHpList(); // loop27: 味方のHPバーが次の更新まで古いままだった
    await wait(420);
    maybeChargeBossUltimate(e);
    return true;
  }

  // 崩しの咆哮「飴の亀裂」: 全体ぼうぎょダウン(既存defDown、被ダメージ×1.3、2ターン)
  if (st.defCd <= 0 && roll < (allyBuffed ? 0.55 : 0.3)) {
    st.defCd = awakened ? DRAGON_DEF_ROAR_CD_AWAKENED : DRAGON_DEF_ROAR_CD;
    if (mesh) mesh.userData.dragonRoar = { kind: 'defDown', at: battleNow() };
    startDragonDebuffRoarFx(mesh, 'defDown', alive);
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.bossRoar === 'function') window.SFX.bossRoar();
    logAction(e.type.name, '飴の亀裂', 'みんな');
    await wait(850);
    if (!battleState) return true;
    alive.forEach((t: Fighter) => {
      // 2026/12/16 修正(判断待ち対応): 状態異常無効装備は龍の咆哮もはね返す
      if (typeof window.noteEquipStatusGuard === 'function' && window.noteEquipStatusGuard(t)) return;
      const merged = (typeof mergeSharedBuffMultState === 'function')
        ? mergeSharedBuffMultState(t.defBuffMult, t.defBuffTurns, 1.3, 2)
        : { mult: 1.3, turns: 2 };
      t.defBuffMult = merged.mult;
      t.defBuffTurns = merged.turns;
      const tm = findModelFor(t);
      // loop30: 束縛咆哮はデバフ輪なのに防御ダウン咆哮だけ属性エフェクトで種類がずれていた
      if (tm && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(tm, 'fire', 'debuff');
      // loop26: デバフを受けた側の反応が無く、味方バッジも次の更新まで
      // 出なかった(アリーナ敵デバフ・対戦デバフ再生は反応とバッジが即出る)。
      if (tm && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(tm, 'debuff');
    });
    log(`<span style="color:var(--dark);">パーティの ぼうぎょりょくが さがった！</span>`);
    updateHpBar();
    updateAllyHpList();
    await wait(500);
    maybeChargeBossUltimate(e);
    return true;
  }

  // 封じの咆哮「飴の沈黙」: ランダム最大2体を行動封じ(既存bind、1ターン)
  if (st.bindCd <= 0 && alive.length >= 2 && roll < 0.45) {
    st.bindCd = awakened ? DRAGON_BIND_ROAR_CD_AWAKENED : DRAGON_BIND_ROAR_CD;
    if (mesh) mesh.userData.dragonRoar = { kind: 'bind', at: battleNow() };
    startDragonDebuffRoarFx(mesh, 'bind', alive);
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.bossRoar === 'function') window.SFX.bossRoar();
    logAction(e.type.name, '飴の沈黙', 'みんな');
    await wait(850);
    if (!battleState) return true;
    // 2026/12/16 修正(loop6): 候補抽出は無音判定で外す。noteEquipStatusGuard は
    // はね返しログを出すため、選ばれない無効装備者にもログが出ていた
    // (対象数・数値は不変。実際に束縛される者だけが対象になる)
    const pool = alive.filter((f: Fighter) => !(f as any).bound && !(typeof window.isEquipStatusGuarded === 'function' && window.isEquipStatusGuarded(f)));
    const shuffled = pool.slice().sort(() => Math.random() - 0.5);
    const victims = shuffled.slice(0, Math.min(2, shuffled.length));
    victims.forEach((t: Fighter) => {
      (t as any).bound = true;
      (t as any).boundTurns = Math.max((t as any).boundTurns || 0, 1);
      log(`<span style="color:var(--dark);">${escapeHtml(t.name)} は 飴の沈黙で うごけなくなった！</span>`);
      // loop26: 封じられた側に何も起きず、足止めバッジも次の更新まで
      // 出なかった。デバフの輪と反応をその場で出す(数値・対象は不変)。
      const tm = findModelFor(t);
      if (tm && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(tm, 'fire', 'debuff');
      if (tm && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(tm, 'debuff');
    });
    // loop30: 全員束縛済みで対象が空でも咆哮だけで無言だった
    if (victims.length === 0) log('みかたは もう うごけない！');
    updateHpBar();
    updateAllyHpList();
    await wait(500);
    maybeChargeBossUltimate(e);
    return true;
  }

  // とくぎ「飴色の炎ブレス」: 全体0.8倍＋やけど(3ターン・毎ターン最大HP6%)
  if (st.breathCd <= 0 && Math.random() < (awakened ? DRAGON_BREATH_CHANCE_AWAKENED : DRAGON_BREATH_CHANCE)) {
    st.breathCd = DRAGON_BREATH_CD;
    logAction(e.type.name, '飴色の炎ブレス', 'みんな');
    if (typeof window.triggerAttackMotion === 'function') {
      window.triggerAttackMotion(mesh, { x: 0, z: 1 }, 'breath', { element: 'fire', bossUltimate: false, skillCharge: true });
    }
    await wait(800); // breath の着弾比率0.42×1900ms≒798ms
    if (!battleState) return true;
    const sweepTargets = alive.filter((t: Fighter) => t.hp > 0).map((t: Fighter) => findModelFor(t)).filter(Boolean);
    if (typeof window.spawnBreathSweepFX === 'function') window.spawnBreathSweepFX(mesh, 'fire', sweepTargets, 220);
    // 2026/12/14 修正(リリース前点検): 全体技はかばう役が他の味方の分を
    // 集めて受ける仕様なのに、龍ブレスだけ未配線だった(やけど等の追加効果も
    // かばう役だけに付く)。ボス必殺・龍のまねると同じ集約にする。
    const breathCoverer = alive.find((f: Fighter) => ((f as any).coverTurns || 0) > 0 && f.hp > 0) || null;
    let breathCoverExtra = 0;
    // 2026/12/16 修正(loop6): 集約分はその場でかばう役本人へ当て、倒れた時点で
    // 集約を打ち切って以降は各自が受ける(表示だけ最後にまとめる)。やけどは
    // 実際に直接当たった生存者へ付く(下の対象ごとの判定)。他経路と同じ扱い。
    let breathCoverFaintLogged = false;
    const breathRecipients: Fighter[] = [];
    if (breathCoverer && alive.filter((t: Fighter) => t.hp > 0).length > 1) {
      log(`<span style="color:var(--blue); font-weight:bold;">${escapeHtml(breathCoverer.name)} が みんなを かばった！</span>`);
    }
    for (const t of alive) {
      if (!battleState || e.hp <= 0) break;
      if (t.hp <= 0) continue;
      const dmg = dragonMitigate(t, dragonBaseDamage(e, 0.8));
      if (breathCoverer && t !== breathCoverer && breathCoverer.hp > 0) {
        const coveredDmg = Math.max(1, Math.round(dmg * (((breathCoverer as any).coverMult as number) || 0.7)));
        breathCoverer.hp = Math.max(0, breathCoverer.hp - coveredDmg);
        breathCoverExtra += coveredDmg;
        await wait(220);
        continue;
      }
      breathRecipients.push(t);
      t.hp = Math.max(0, t.hp - dmg);
      const tm = findModelFor(t);
      if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(tm, { element: 'fire', big: true, sourceMesh: mesh });
      if (typeof window.showDamagePopup === 'function') window.showDamagePopup(dmg, true, false, 'ally', false, tm, true, '', t.name, t.hp <= 0);
      if (t.hp <= 0) {
        if (t === breathCoverer) breathCoverFaintLogged = true;
        log(`${escapeHtml(t.name)} は たおれた！`);
        if (typeof window.triggerFaintEffect === 'function') window.triggerFaintEffect(tm);
      } else if (Math.random() < 0.5 && !(typeof window.noteEquipStatusGuard === 'function' && window.noteEquipStatusGuard(t))) {
        t.dotTurns = 3; t.dotPctPerTurn = 0.06; t.dotLabel = 'やけど'; t.dotColorVar = '--red';
        log(`<span style="color:var(--red);">${escapeHtml(t.name)} は 「やけど」状態になった！</span>`);
      }
      await wait(220);
    }
    if (breathCoverer && breathCoverExtra > 0) {
      // 集約分は既に本人へ当て済み。ここは表示だけ(倒れていても消さない)
      const cm = findModelFor(breathCoverer);
      // loop30: 集約かばう側だけ盾閃光が無かった(まね返し・ボス必殺は閃光あり)
      if (cm && typeof (window as any).flashStanceShield === 'function') (window as any).flashStanceShield(cm);
      if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(cm, { element: 'fire', big: true, sourceMesh: mesh });
      if (typeof window.showDamagePopup === 'function') window.showDamagePopup(breathCoverExtra, true, false, 'ally', false, cm, true, '', breathCoverer.name, breathCoverer.hp <= 0);
      if (breathCoverer.hp <= 0 && !breathCoverFaintLogged) {
        breathCoverFaintLogged = true;
        log(`${escapeHtml(breathCoverer.name)} は たおれた！`);
        if (typeof window.triggerFaintEffect === 'function') window.triggerFaintEffect(cm);
      }
    }
    if (breathCoverer && breathCoverExtra > 0) breathRecipients.push(breathCoverer);
    dragonCounterOnce(breathRecipients, e);
    updateHpBar();
    updateAllyHpList(); // loop27: ブレスも味方のHPバー更新が漏れていた
    await wait(420);
    maybeChargeBossUltimate(e);
    return true;
  }

  return false; // 通常攻撃「うねる大龍の爪」へ
}
(window as any).performDragonTurn = performDragonTurn;

/**
 * 2026/12/21 追加(ユーザー決定): 全攻撃全体化した種族(クラーケン大王)の
 * 敵側 通常攻撃・のしかかり・追撃・とくぎ。必殺は既存の全体経路を使う。
 * かばう集約・反撃・とげ・状態異常無効の扱いはボス必殺(全体攻撃)にそろえる:
 * 他の味方の分は coverMult でかばう役へ集まり、かばう役が倒れたら以降は
 * 各自が受ける。反撃・とげは直接当たった生存者ごと、かばう役は1行動1回。
 * 反撃で攻撃側が倒れたら残りの味方へは当たらない。挑発は全体攻撃の
 * 対象を1人に絞らない(既存の全体攻撃と同じ)。通常攻撃・とくぎに
 * 状態異常の追加効果はないため、状態異常無効装備の出番はない
 * (必殺のどくは既存経路で無効装備が効く)。
 */
async function performAllAttacksAoeEnemyAction(
  e: BattleEnemy,
  alive: Fighter[],
  skill: any,
  useBodySlam: boolean,
  followUpMult: number | null,
  enemyElement: ElementKey,
  mesh: any,
): Promise<void> {
  const counterActionId = (typeof (window as any).beginCoverCounterAction === 'function')
    ? (window as any).beginCoverCounterAction() : undefined;
  const targets = alive.filter((f: Fighter) => f.hp > 0 && !(f as any).rotting);
  if (targets.length === 0) return;
  const actionName = skill ? (skill.name || 'とくぎ') : (useBodySlam ? 'のしかかり' : '全体こうげき');
  logAction(e.type.name, actionName, targets.length === 1 && targets[0] ? targets[0].name : 'みんな');

  const coverer: Fighter | null = targets.find((t: Fighter) => (t.coverTurns || 0) > 0) || null;
  let coverPending = 0;
  let covererFaintLogged = false;
  if (coverer && targets.length > 1) {
    log(`<span style="color:var(--blue); font-weight:bold;">${escapeHtml(coverer.name)} が みんなを かばった！</span>`);
    const coverModel = findModelFor(coverer);
    if (coverModel && typeof (window as any).playCoverStepMotion === 'function') {
      (window as any).playCoverStepMotion(coverModel, null);
    }
    if (coverModel && typeof (window as any).flashStanceShield === 'function') (window as any).flashStanceShield(coverModel);
  }

  // 触手の薙ぎ払いモーション。2026/12/23 最終点検: 武器召喚は必殺だけ
  // なので通常/とくぎでは棘FXを出さず、見た目は通常/とくぎの動き。
  // 時間・着弾は従来 thrust を timingMotion で保持。
  const firstModel = findModelFor(targets[0] as Fighter);
  const aoeVisualMotion = useBodySlam ? 'bodyslam'
    : (typeof (window as any).resolveBossActionMotion === 'function'
      ? (window as any).resolveBossActionMotion(e.type, skill ? 'skill' : 'normal')
      : 'thrust');
  if (typeof window.triggerAttackMotion === 'function') {
    window.triggerAttackMotion(mesh, { x: 0, z: 1 }, aoeVisualMotion, { element: enemyElement, targetMesh: firstModel, skillCharge: !!skill || useBodySlam, timingMotion: 'thrust' });
  }
  const totalMotionMs = (typeof window.getAttackMotionDuration === 'function')
    ? window.getAttackMotionDuration('thrust', true) : 1150;
  const strikeDelayMs = (typeof window.getAttackMotionStrikeDelay === 'function')
    ? window.getAttackMotionStrikeDelay('thrust', true) : Math.round(totalMotionMs * 0.5);
  await wait(strikeDelayMs);
  if (!battleState) return;

  // 着弾の瞬間は味方の列を映し、全員の数字が同時に見えるようにする。
  if (typeof window.cineCut === 'function') {
    const allyRow = targets.map((t: Fighter) => findModelFor(t)).filter(Boolean);
    window.cineCut('row', { name: e.type.name, motion: 'bodyslam', element: enemyElement, targets: allyRow, power: skill || useBodySlam ? 1.2 : 0.9, dur: 800, basic: !skill && !useBodySlam });
  }

  const enemyAtkMult = ((typeof window.ENEMY_ATK_MULT === 'number') ? window.ENEMY_ATK_MULT : 0.75)
    * ((typeof enemyStageAtkMultFor === 'function') ? enemyStageAtkMultFor(e) : 1);
  const bossPlanMult = followUpMult !== null ? followUpMult : (bossMultiAttackPlan(e)?.mult ?? null);
  const defReduction = typeof window.DEFEND_DAMAGE_REDUCTION === 'number' ? window.DEFEND_DAMAGE_REDUCTION : 0.5;

  let hitIndex = 0;
  for (const target of targets) {
    if (!battleState || e.hp <= 0 || (e as { alive?: boolean }).alive === false) break;
    if (target.hp <= 0) continue;
    const targetModel = findModelFor(target);
    // 1人あたりの威力: 通常・のしかかりは全体化の代償で落とし、
    // とくぎはMPを使うぶん高めにする(倍率は config.ts の定数)。
    // のしかかりの1.4倍は spikeAttack 経路では従来から乗っていないため、
    // 全体化と一緒に隠れて強くはしない。
    let dmg = Math.max(1, Math.round((e.type.atk || 5) * enemyAtkMult * (0.8 + Math.random() * 0.4)));
    if ((e.atkDebuffTurns || 0) > 0) dmg = Math.round(dmg * (e.atkDebuffMult ?? 1));
    if ((e.atkBuffTurns || 0) > 0) dmg = Math.round(dmg * (e.atkBuffMult ?? 1));
    if ((e.angerTurns || 0) > 0) dmg = Math.round(dmg * (e.angerAtkMult ?? 1.3));
    if ((e as any).dragonAwakened) dmg = Math.round(dmg * DRAGON_AWAKEN_ATK_MULT);
    if (skill && typeof skill.dmgMult === 'number') dmg = Math.round(dmg * skill.dmgMult);
    else dmg = Math.max(1, Math.round(dmg * ALL_ATTACKS_AOE_NORMAL_MULT));
    if (bossPlanMult !== null) dmg = Math.max(1, Math.round(dmg * bossPlanMult));

    let defended = false;
    let mitigatedByDefend = 0;
    let mitigatedByDefBuff = 0;
    let mitigatedByClothes = 0;
    let mitigatedByMedal = 0;
    if (target.defending) {
      const before = dmg;
      dmg = Math.max(1, Math.round(dmg * defReduction));
      defended = true;
      mitigatedByDefend = before - dmg;
    }
    if ((target.defBuffTurns ?? 0) > 0) {
      const before = dmg;
      dmg = Math.round(dmg * (target.defBuffMult ?? 1));
      mitigatedByDefBuff = Math.max(0, before - dmg);
    }
    if (typeof getSignatureTauntDamageMult === 'function') {
      const medalMult = getSignatureTauntDamageMult(target);
      if (medalMult < 1) {
        const before = dmg;
        dmg = Math.max(1, Math.round(dmg * medalMult));
        mitigatedByMedal = Math.max(0, before - dmg);
      }
    }
    let clothesGuard = false;
    if (target.equips && target.equips['服'] && target.equips['服'].rarity === 5
        && Math.random() < ((typeof window.STAR5_PART_PROC_CHANCE === 'number') ? window.STAR5_PART_PROC_CHANCE : 0.35)) {
      const before = dmg;
      dmg = Math.max(1, Math.round(dmg * 0.5));
      clothesGuard = true;
      mitigatedByClothes = before - dmg;
    }
    if (typeof window !== 'undefined' && typeof window.skillLogMitigation === 'function') {
      if (mitigatedByDefend > 0) window.skillLogMitigation(target.name, mitigatedByDefend, 'ぼうぎょ');
      if (mitigatedByDefBuff > 0) window.skillLogMitigation(target.name, mitigatedByDefBuff, '防御バフ');
      if (mitigatedByClothes > 0) window.skillLogMitigation(target.name, mitigatedByClothes, '★5服');
      if (mitigatedByMedal > 0) window.skillLogMitigation(target.name, mitigatedByMedal, 'ハサミの勲章');
    }

    // かばう: 他の味方の分はかばう役へ集める(この味方自身は無傷)。
    if (coverer && target !== coverer && coverer.hp > 0) {
      const coveredDmg = Math.max(1, Math.round(dmg * (coverer.coverMult ?? 0.7)));
      coverer.hp = Math.max(0, coverer.hp - coveredDmg);
      coverPending += coveredDmg;
      if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') {
        window.skillLogRecordHit(e.type.name, coverer.name, coveredDmg, { crit: false, skill: actionName });
      }
      await wait(70);
      continue;
    }

    target.hp = Math.max(0, target.hp - dmg);
    logDamage(target.name, dmg);
    if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') {
      window.skillLogRecordHit(e.type.name, target.name, dmg, { crit: false, skill: actionName });
    }
    if (defended) log(`<span style="color:var(--defend);">${escapeHtml(target.name)} は ぼうぎょして ダメージを おさえた！</span>`);
    if (clothesGuard) log(`<span style="color:var(--gold);">✦ ${escapeHtml(target.name)}の 服が光った！ ダメージを おさえた！</span>`);
    if (typeof window.triggerHitReaction === 'function') {
      window.triggerHitReaction(targetModel, { big: useBodySlam || !!skill, element: enemyElement, damage: dmg, sourceMesh: mesh, muteSe: hitIndex > 0 });
    }
    if (typeof (window as any).spawnSlashArcFX === 'function' && targetModel) {
      (window as any).spawnSlashArcFX(targetModel, enemyElement, { scale: useBodySlam ? 1.2 : 0.85, sourceMesh: mesh });
    }
    if (skill && typeof window.spawnElementEffect === 'function') {
      window.spawnElementEffect(targetModel, enemyElement, { skill: true, sourceMesh: mesh });
    }
    if (typeof window.showDamagePopup === 'function') {
      window.showDamagePopup(dmg, useBodySlam || !!skill, false, 'ally', false, targetModel, true, '', target.name, target.hp <= 0);
    }
    updateAllyHpList();
    hitIndex++;
    if (target.hp <= 0) {
      if (target === coverer) covererFaintLogged = true;
      log(`${escapeHtml(target.name)} は たおれた！`);
      if (typeof window.triggerFaintEffect === 'function') window.triggerFaintEffect(targetModel);
    } else if (target !== coverer) {
      // かばう役は集約分を当てたあとに1回だけ反撃判定する。
      if (typeof window.maybeEquipCounterAttack === 'function') window.maybeEquipCounterAttack(target, e);
      if (typeof window.maybeCounterStanceAttack === 'function') window.maybeCounterStanceAttack(target, e, counterActionId);
      if (typeof window.maybeUrchinThornCounterOnAllyHit === 'function') window.maybeUrchinThornCounterOnAllyHit(target, e);
    }
    await wait(70);
  }

  // かばうで集めた分は、反撃で攻撃側が倒れていても表示を消さない。
  if (coverer && coverPending > 0) {
    const coverModel = findModelFor(coverer);
    if (typeof window.triggerHitReaction === 'function') {
      window.triggerHitReaction(coverModel, { element: enemyElement, big: true, sourceMesh: mesh });
    }
    if (typeof window.showDamagePopup === 'function') {
      window.showDamagePopup(coverPending, true, false, 'ally', false, coverModel, true, '', coverer.name, coverer.hp <= 0);
    }
    log(`${escapeHtml(coverer.name)} は かばって ${coverPending} ダメージを 受けた！`);
    if (coverer.hp <= 0 && !covererFaintLogged) {
      covererFaintLogged = true;
      log(`${escapeHtml(coverer.name)} は たおれた！`);
      if (typeof window.triggerFaintEffect === 'function') window.triggerFaintEffect(coverModel);
    }
    updateAllyHpList();
    await wait(420);
  }
  if (coverer && coverer.hp > 0 && e.hp > 0) {
    if (typeof window.maybeEquipCounterAttack === 'function') window.maybeEquipCounterAttack(coverer, e);
    if (typeof window.maybeCounterStanceAttack === 'function') window.maybeCounterStanceAttack(coverer, e, counterActionId);
    if (typeof window.maybeUrchinThornCounterOnAllyHit === 'function') window.maybeUrchinThornCounterOnAllyHit(coverer, e);
  }
  updateAllyHpList();
  updateHpBar();
  await wait(Math.max(0, totalMotionMs - strikeDelayMs) + 320);
  if (followUpMult === null && battleState && e.hp > 0 && typeof maybeChargeBossUltimate === 'function') {
    maybeChargeBossUltimate(e);
  }
}

async function performEnemyActionCore(e: BattleEnemy): Promise<void> {
  if (!battleState || e.hp <= 0 || (e as { alive?: boolean }).alive === false) return;

  // 2026/12/08 追加(ボス複数回攻撃): 追撃モードでは通常攻撃だけを行い、
  // クールダウン減算・ため抽選は1回目の行動だけで行う。
  const followUpMult = (typeof (e as any).bossFollowUpMult === 'number') ? (e as any).bossFollowUpMult as number : null;
  if (followUpMult === null) {
    (e as any).bossTurnBlocked = false;
    // 2026/12/03 追加(dw): 必殺技のクールダウンはターンの開始時に1つ減らす
    // (ため必殺技を使うターンも含め、状態異常のチェックより先に減らす)。
    if ((e.ultimateCooldown || 0) > 0) e.ultimateCooldown = (e.ultimateCooldown || 0) - 1;
  } else if ((e.stunTurns || 0) > 0 || e.bound || (e.glareTurns || 0) > 0) {
    // 合間にスタン・束縛・にらみを受けた追撃は行わない(ターン数の減算は1回目の行動側)。
    (e as any).bossTurnBlocked = true;
    return;
  }

  // 2026/12/24: あやつりココナッツは攻撃せず、敵行動の最後にボスを回復するだけ。
  if ((e as any).isCoconutShell) {
    if (typeof performCoconutShellHeal === 'function') await performCoconutShellHeal(e);
    return;
  }
  // 2026/12/24: ココナッツ化は第2形態になった直後の最初の行動で使う。
  // ためた必殺技より先に出し、必殺技は次の行動へ持ち越す。気絶・束縛・
  // にらみ・こんらんで動けない行動では使わず、動ける最初の行動まで待つ。
  if (followUpMult === null && (e.stunTurns || 0) <= 0 && !e.bound && (e.glareTurns || 0) <= 0
      && !((e.confuseTurns || 0) > 0)
      && typeof canCoconutTakeover === 'function'
      && canCoconutTakeover(e, (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [])) {
    (e as any).bossTurnBlocked = true;
    if (typeof performCoconutTakeover === 'function') await performCoconutTakeover(e);
    return;
  }

  // 2026/12/03 追加(dw): 前ターンにためた必殺技は確定で使う。
  // スタン・バインド・にらむ・混乱のチェックより先に行う(ためた必殺技は状態異常でも止めない)。
  // 使ったらフラグを消し、クールダウンを 2 にする(次の2ターンは必殺技が出ない)。
  if (followUpMult === null && e.ultimateCharged) {
    e.ultimateCharged = false;
    e.ultimateCooldown = 2;
    // 2026/12/08 追加(ボス複数回攻撃): 必殺技のターンは1回で終了(追撃なし)。
    (e as any).bossTurnBlocked = true;
    if (typeof performBossUltimate === 'function') await performBossUltimate(e);
    return;
  }

  // 2026/08/15 追加: 必殺技「おにぎりシャイニングバード」に耐えられた反動で、
  // 1ターン動けなくなる(stunOnSurvive)。ボスの通常攻撃・必殺技どちらも封じる
  if ((e.stunTurns || 0) > 0) {
    (e as any).bossTurnBlocked = true;
    (e as any).chargingSkill = null; // ため攻撃は気絶でも中断する (行動不能系とそろえる)
    e.stunTurns = (e.stunTurns || 0) - 1;
    log(`${e.type.name} は ひっさつわざの はんどうで うごけない！`);
    await wait(500);
    return;
  }

  // 束縛されていたら反撃できない (からみつくツタ の効果)
  if (e.bound) {
    (e as any).bossTurnBlocked = true;
    (e as any).chargingSkill = null; // ため攻撃は拘束で中断する
    // 2026/12/11 追加(キャラ強さ調整): 足止めの回数 (boundTurns)。既定1回で、
    // bindTurns:2 の技 (大福おばけ) は2行動ぶん止まる。ねばり (boundSticky) は+1回。
    const remain = Math.max(0, (((e as any).boundTurns || 1) - 1) + ((e as any).boundSticky ? 1 : 0));
    (e as any).boundSticky = false;
    (e as any).boundTurns = remain;
    e.bound = remain > 0;
    log(remain > 0
      ? `${e.type.name} は もちもちに からみつかれて まだ うごけない！`
      : `${e.type.name} は からみつかれて うごけない！`);
    await wait(500);
    return;
  }

  // 2026/12/03 追加(da): にらみ(敵専用)。にらまれていると、このターンは行動できない。
  if ((e.glareTurns || 0) > 0) {
    (e as any).bossTurnBlocked = true;
    (e as any).chargingSkill = null; // ため攻撃はにらみで中断する
    log(`${e.type.name} は にらまれて うごけない！`);
    await wait(500);
    return;
  }

  // 2026/12/03 追加(da): こんらん。50%の確率で、味方(他の敵)や自分を攻撃する。
  // 自分ひとりだけのときは自分を攻撃する。倒れた敵は通常の撃破処理を通る。
  if (followUpMult === null && (e.confuseTurns || 0) > 0 && Math.random() < 0.5) {
    (e as any).bossTurnBlocked = true;
    (e as any).chargingSkill = null; // ため攻撃はこんらん発動で中断する
    const others = (battleState && battleState.enemies)
      ? battleState.enemies.filter((x: BattleEnemy) => x !== e && x.alive && x.hp > 0) : [];
    const victim = others.length > 0
      ? (others[Math.floor(Math.random() * others.length)] as BattleEnemy)
      : e;
    const enemyAtkMult = ((typeof window.ENEMY_ATK_MULT === 'number') ? window.ENEMY_ATK_MULT : 0.75) * ((typeof enemyStageAtkMultFor === 'function') ? enemyStageAtkMultFor(e) : 1);
    let confusedDmg = Math.max(1, Math.round((e.type.atk || 5) * enemyAtkMult * (0.8 + Math.random() * 0.4)));
    // 2026/12/03 修正(小バグ・dsの残り): こんらん中の攻撃にも、おこりの攻撃力アップ(既定1.3倍)を入れる。
    if ((e.angerTurns || 0) > 0) confusedDmg = Math.round(confusedDmg * (e.angerAtkMult ?? 1.3));
    log(`${e.type.name} は こんらんして ${victim === e ? '自分' : victim.type.name} を こうげきした！`);
    // 2026/12/16 モーション点検loop12: 従来は攻撃・被弾モーションなしで
    // 数字だけがランダム位置に出ていた。通常攻撃と同じ動きを出し、
    // 着弾時刻(wait の1.15倍換算を割って合わせる)に被弾と数字を出す。
    const confusedMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : e.mesh;
    const victimMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(victim) : victim.mesh;
    let confusedMotion = (typeof window.pickEnemyNormalMotion === 'function')
      ? window.pickEnemyNormalMotion(e.type, Math.random()) : 'normal';
    if (confusedMotion === 'normal' && typeof window.pickEnemyAttackVariant === 'function') {
      confusedMotion = window.pickEnemyAttackVariant(e.type, confusedMotion, Math.random());
    }
    const confusedDurationMs = (typeof window.getAttackMotionDuration === 'function')
      ? window.getAttackMotionDuration(confusedMotion, true) : 1650;
    const confusedStrikeMs = (typeof window.getAttackMotionStrikeDelay === 'function')
      ? window.getAttackMotionStrikeDelay(confusedMotion, true) : Math.round(confusedDurationMs * 0.72);
    let confusedDir = { x: 0, z: 1 };
    if (confusedMesh && victimMesh && victimMesh !== confusedMesh) {
      const vx = victimMesh.position.x - confusedMesh.position.x;
      const vz = victimMesh.position.z - confusedMesh.position.z;
      const len = Math.hypot(vx, vz);
      if (len > 0.05) confusedDir = { x: vx / len, z: vz / len };
    }
    if (typeof window.triggerAttackMotion === 'function') {
      window.triggerAttackMotion(confusedMesh, confusedDir, confusedMotion, { element: e.type ? e.type.element : null, targetMesh: victimMesh });
    }
    await wait(confusedStrikeMs / 1.15);
    if (!battleState) return;
    if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(victimMesh, { sourceMesh: confusedMesh });
    if (typeof window.showDamagePopup === 'function') window.showDamagePopup(confusedDmg, false, false, 'enemy', false, victimMesh, false, '', '', victim.hp - confusedDmg <= 0);
    victim.hp -= confusedDmg;
    updateHpBar();
    if (victim.hp <= 0) {
      victim.hp = 0;
      handleEnemyDefeated(victim);
    }
    await wait(Math.max(240, (confusedDurationMs - confusedStrikeMs) / 1.15));
    return;
  }

  // 2026/12/04 変更(eb): 腐敗(仮死状態)の仲間は敵から狙われないので、対象候補から外す。
  // 全員が腐敗中・戦闘不能のときは alive が空になり、このターンの敵は行動しない
  // (腐敗の安全策で、ラウンド開始時に腐敗が解けるため止まることはない)。
  const alive = (typeof window.getAllFighters === 'function')
    ? window.getAllFighters().filter((f: Fighter) => f.hp > 0 && !(f as any).rotting) : [];
  if (alive.length === 0) return;

  // 2026/12/08 追加(アリーナ作り直しC): アリーナ敵は相手本人の技と敵MPで戦う。
  // 召喚・必殺技・属性とくぎ抽選など通常敵のギミックには入らない。
  if ((e as any).isArenaBattle) {
    await performArenaEnemyAction(e, alive);
    return;
  }

  // 2026/12/13追加(裏ボス龍): 龍専用の行動表。咆哮・ブレス・覚醒はここで処理し、
  // 通常攻撃だけ既存経路(うねる大龍の爪)へ進む。属性とくぎ抽選と
  // のしかかりは龍には出さない(skillChance/bodySlam 側で止める)。
  if (followUpMult === null && isDragonBossEnemy(e)) {
    if (await performDragonTurn(e, alive)) return;
  }

  // 2026/12/08 追加: 参戦したトレーナーは支援役。傷ついた味方モンスターがいるときは
  // おべんとうをあげて回復することがある(それ以外は通常攻撃・とくぎ)。
  // 2026/12/08 変更(実機指摘): トレーナー本人も回復対象にする(HPを配る)。回復のログは出さない。
  if ((e as any).isTrainerFighter && battleState && Array.isArray(battleState.enemies)) {
    const hurtAlly = battleState.enemies
      .filter((x: BattleEnemy) => x.alive && !(x as any).isCoconutShell && x.hp > 0 && x.maxHp > 0 && x.hp <= x.maxHp * 0.55)
      .sort((a: BattleEnemy, b: BattleEnemy) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
    if (hurtAlly && Math.random() < 0.45) {
      const hpBeforeHeal = hurtAlly.hp;
      hurtAlly.hp = Math.min(hurtAlly.maxHp, hurtAlly.hp + Math.max(1, Math.round(hurtAlly.maxHp * 0.3)));
      const healedAmt = hurtAlly.hp - hpBeforeHeal;
      // loop26: 敵トレーナーのおべんとうは数字と音だけで、渡す動き・回復の
      // 光・受け側反応が無かった(loop25で直した味方ゲスト側の鏡像漏れ)。
      // 自分への回復では使用モーションと反応を同じ体へ重ねない。
      const trainerMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : e.mesh;
      if (trainerMesh && typeof window.triggerItemUseMotion === 'function') {
        window.triggerItemUseMotion(trainerMesh, !!(e as any).isTrainerFighter);
      }
      const hurtMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(hurtAlly) : hurtAlly.mesh;
      if (hurtMesh && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(hurtMesh);
      if (hurtMesh && hurtAlly !== e && typeof window.triggerSupportTargetReaction === 'function') {
        window.triggerSupportTargetReaction(hurtMesh, 'heal');
      }
      if (typeof window.SFX !== 'undefined' && typeof window.SFX.heal === 'function') window.SFX.heal();
      if (typeof window.showDamagePopup === 'function') window.showDamagePopup(healedAmt, false, true, 'enemy', false, hurtMesh);
      updateHpBar();
      await wait(650);
      return;
    }
  }

  // 2026/12/04 追加(海賊ステージ作り替え): カビカビ船長の見せ場「船員総動員」。
  // HPが半分を切った最初の自分のターンに、通常の召喚抽選より先に必ず出す(1戦闘に1回)。
  // 第2形態では出さない(通常の召喚と同じ決まり)。台詞と間を取る演出は performCaptainSummonWave 側。
  if (followUpMult === null && (e.type as any).summonWaveAtHalf && !(e as any).summonWaveDone && !e.isPhase2 && e.maxHp > 0 && e.hp <= e.maxHp / 2) {
    (e as any).summonWaveDone = true;
    await performCaptainSummonWave(e);
    return;
  }
  // ボスの全体攻撃必殺技 (2026/08/11 追加)
  // 2026/09/09 修正: 「全体攻撃が多すぎる」との指摘を受け、発動率を0.22→0.15に引き下げ
  // 2026/12/03 修正(da): 仲間を呼ぶボスを増やしたので、1戦闘で最大5回まで呼べるようにし、
  // 発動率も0.15→0.20に上げた。第2形態では使えないのはそのまま。
  if (followUpMult === null && e.type.summonAllyIndices && (e.summonCount || 0) < BOSS_SUMMON_MAX && !e.isPhase2 && Math.random() < BOSS_SUMMON_CHANCE) {
    await performBossSummonAlly(e);
    return;
  }
  // 2026/12/03 修正(dw): ボスの必殺技は即時抽選をやめた。
  // 前ターンの終わりの「ため」(maybeChargeBossUltimate)で予告し、
  // 次ターンの開始時に確定で使う。ためていないターンは必殺技が出ない。
  // ザコの必殺技 0.03 はそのまま残す。
  // 2026/09/09 追加: ザコ敵もまれに必殺技(全体大技)を使ってくる。特殊効果(デバフ等)は
  // 付与せず、ボスと同じ全体演出+ダメージのみ(ultimateEffect未設定なので自動的に効果なし)
  // 2026/09/09 修正: 全体攻撃頻度の全体調整に合わせて0.05→0.03に引き下げ
  // 2026/12/03 修正(第1周QA): 分身は必殺技を使わない(「必殺技・召喚・分身は使わず」)。
  // 分身の type はボスのコピーなので、このままでは3%でボスの必殺技を撃ってしまう。
  // 2026/12/04 変更(海賊ステージ作り替え): 確率は種族ごとの mobUltimateChance で上書きできる
  // (カビみかん砲手=範囲攻撃役 0.22)。未設定のザコは従来どおり0.03。ダメージ式は共通。
  const mobUltimateChance = ((e.type as any).mobUltimateChance as number) ?? 0.03;
  if (followUpMult === null && !canUseBossUltimate(e) && !(e as any).isClone && Math.random() < mobUltimateChance) {
    await performBossUltimate(e);
    return;
  }
  // 2026/12/03 追加(da): 分身。本体のコピー(HP30%)を出す。1戦闘で最大2体まで。第2形態では使えない。
  if (followUpMult === null && (e.type as any).canClone && !e.isPhase2 && (e.cloneCount || 0) < BOSS_CLONE_MAX && Math.random() < BOSS_CLONE_CHANCE) {
    await performBossClone(e);
    return;
  }

  // 2026/12/04 追加(eb): 菌王の固有技「腐敗」。仲間1体を仮死状態にし、その力を奪う。
  // 形態ごとに1回まで・同時1体まで・行動できる仲間が2体以上いるときだけ
  // (判定は battle-effects.ts の canKinKingUseRot)。
  if (followUpMult === null && typeof (window as any).canKinKingUseRot === 'function'
      && (window as any).canKinKingUseRot(e, (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [])
      && Math.random() < KIN_KING_ROT_CHANCE) {
    await performKinKingRot(e);
    return;
  }

  // 2026/08/14 修正: ヘイト(重み付き抽選)は「とくぎ」の話であって、敵の通常攻撃の
  // ターゲット選択はランダムのままでよいとのことだったため、元の完全ランダムに戻す
  // 2026/09/13 追加: 「挑発(ヘイト獲得)の盾役がほしい」との要望を受け、tauntTurnsが
  // 残っている味方がいる場合だけは例外として、敵の通常攻撃を最優先でそちらへ向ける。
  // 2026/12/21 追加(ユーザー決定): 全攻撃全体化した種族は、通常攻撃・
  // のしかかり・追撃・とくぎも全体攻撃。対象は1人に絞らず、挑発でも
  // 引きつけられない(既存の全体攻撃と同じ)。かばう集約は全体経路側で行う。
  const allAttacksAoe = typeof isAllAttacksAoeType === 'function' && isAllAttacksAoeType(e.type);
  const taunting    = alive.filter((f: Fighter) => (f.tauntTurns || 0) > 0);
  let target        = taunting.length > 0
    ? taunting[Math.floor(Math.random() * taunting.length)]
    : alive[Math.floor(Math.random() * alive.length)];
  if (!target) return;
  // 2026/12/11 追加(キャラ強さ調整): かばう (全員型)。かばう中の味方がいれば、
  // 単体の直接攻撃はかばう側が代わりに受ける。挑発で引きつけられた攻撃は
  // 挑発側が受ける (挑発が優先)。全体攻撃 (ボス必殺) と継続ダメージは対象外。
  let coverApplied = false;
  let coveredFrom: Fighter | null = null;
  // 2026/12/13 訂正: かばうはドラゴン・ロックゴーレムどちらにも通用する
  // (かばう貫通はなし。全体2000も通常攻撃もかばうで集まる)。
  if (!allAttacksAoe && taunting.length === 0) {
    const coverer = alive.find((f: Fighter) => (f.coverTurns || 0) > 0 && f !== target);
    if (coverer) {
      coveredFrom = target;
      target = coverer;
      coverApplied = true;
    }
  }
  const targetModel = findModelFor(target);
  const mesh        = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : e.mesh;
  // 2026/12/03 修正(cn): 技の抽選をカメラの決定より前に移した。
  // 従来はカメラを決めたあとに抽選していたため、通常攻撃かどうかが分からないまま
  // 全ての敵攻撃でクローズアップしていた。抽選の確率・内容は変えていない。
  // 一定確率で敵も固有属性のとくぎを使ってくる(捕獲後どんな技を使えるかのプレビューにもなる)
  // 2026/12/03 修正(da): ボスの属性とくぎの確率を0.12→0.20に上げた(ザコは0.3のまま)。
  // おこりの敵は、とくぎ・のしかかりを使わず通常攻撃だけする。
  const enemyElement: ElementKey = (e.type && e.type.element) || 'nature';
  const isAngry = (e.angerTurns || 0) > 0;
  // 2026/12/03 修正(dw): HP50%以下のボスは属性とくぎの確率が 0.20→0.25 に上がる(ザコの 0.3 は変えない)。
  const hpRatio = (e.maxHp > 0) ? e.hp / e.maxHp : 1;
  // 2026/12/08 修正(夜間監査): maxHp>=300 の閾値でステージ1ボス(HP231)がザコ率に
  // なっていたため、ボス級判定に寄せる(衛兵隊長もボス率になる)
  const skillChance = isDragonBossEnemy(e) ? 0 : isBossGradeEnemy(e)
    ? (hpRatio <= 0.5 ? BOSS_SKILL_CHANCE_LOW_HP : BOSS_SKILL_CHANCE) : 0.3;
  let skill = (followUpMult === null && !isAngry && Math.random() < skillChance && window.ELEMENT_SKILLS && e.type)
    ? window.ELEMENT_SKILLS[enemyElement] : null;
  // 2026/12/16 修正(判断待ち対応): 敵の全体攻撃技(だいばくはつ等)は実判定が
  // 単体なので、敵用に単体技として分離し名前・説明・aoeを実判定へ合わせる
  // (全体化は威力再調整が要るためしない。味方側の全体技は不変)。
  if (skill && skill.role === 'attack' && skill.aoe && !allAttacksAoe) {
    skill = { ...skill, aoe: false, desc: (skill.desc || '').replace('てき全員', 'てき1体').replace('みかた全員', 'みかた1人') };
  }
  // 2026/12/21 変更(ユーザー決定): 全攻撃全体化した種族の属性とくぎは
  // 自己回復ではなく、仲間時の第2とくぎと同じ全体攻撃にする。
  // まねる記録にもこの技が残る(下の lastEnemySkill)。
  if (allAttacksAoe && skill) {
    const profile = (typeof ALLY_SKILL_PROFILES !== 'undefined' && ALLY_SKILL_PROFILES[e.type.name])
      ? ALLY_SKILL_PROFILES[e.type.name] : null;
    skill = profile && profile.role === 'attack'
      ? { ...profile }
      : { role: 'attack', name: '触手の大波', dmgMult: ALL_ATTACKS_AOE_SKILL_MULT, aoe: true, mpCost: 9, effectElement: enemyElement, motion: 'smash', desc: 'てき全員に 触手の大波で こうげきする' };
  }
  // 2026/12/13 追加(まねる仕様変更): 敵が使ったとくぎを記録する。
  // まねるは一番遅く行動し、この記録(敵のターン)をまねる。
  if (skill && battleState) {
    (battleState as any).lastEnemySkill = { skill: { ...skill }, enemyName: e.type.name };
  }
  // のしかかり(体当たり)もここで抽選する(確率 0.45 は従来通り。後ろのダメージ計算で使う)。
  const useBodySlam = followUpMult === null && !isAngry && !isDragonBossEnemy(e) && e.type.bodySlam && Math.random() < 0.45;
  // 2026/12/08 追加(ボス複数回攻撃): 追撃の合図
  if (followUpMult !== null) log(`${e.type.name} の 追撃！`);
  // loop29: 回復・防御バフ・復活の支援とくぎでも、抽選した味方が前に出て
  // かばう飛び出しまで出て「狙われている」ように見えていた(アリーナ敵は
  // loop25で攻撃だけに絞った横展開漏れ)。復活は対象がいなければ通常攻撃に
  // なるため、対象がいる場合だけ支援として扱う。抽選の順序・確率は不変。
  const enemyRevivePool: BattleEnemy[] = Array.isArray((battleState as any)?.faintedEnemies)
    ? (battleState as any).faintedEnemies : [];
  const enemySupportSkill = !!(skill && (skill.healPct || skill.defBuffMult
    || (skill.revivePct && enemyRevivePool.some((en: BattleEnemy) => en.hp <= 0
      && (typeof (window as any).isLightReviveEligible !== 'function' || (window as any).isLightReviveEligible(en))))));
  if (!enemySupportSkill) {
    // 2026/12/11 追加(新とくぎ3案): かばうの飛び出し(攻撃の予兆に重ねる)
    if (coverApplied && coveredFrom && targetModel && typeof (window as any).playCoverStepMotion === 'function') {
      (window as any).playCoverStepMotion(targetModel, findModelFor(coveredFrom));
    }
    if (typeof window.showAllyModel === 'function') {
      // 全体攻撃は全員が受けるので、全員のモデルを見せる。
      if (allAttacksAoe) alive.forEach((f: Fighter) => window.showAllyModel(f, true));
      else window.showAllyModel(target, true);
    }
  }
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  battleCameraActionLocked = true;
  // 2026/12/03 修正(cn): 敵の通常攻撃では skillFocus のクローズアップをしない。
  // 従来は敵だけを寄って映していたため、攻撃を受ける味方がカメラの後ろ(画面外)にいて、
  // 何をされたか分からなかった。味方の通常攻撃と同じく variant='default' の広い画のままにし、
  // 攻撃する敵と受ける味方が両方入るようにする。とくぎ・のしかかりのときは今まで通り寄る。
  if (skill || useBodySlam || allAttacksAoe) {
    if (typeof window.focusCameraOnSkill === 'function') {
      window.focusCameraOnSkill(e);
      // 大きいボスは寄りすぎないよう広めに、ふつうの敵は少し寄る
      if (typeof window.setSkillCameraStyle === 'function') window.setSkillCameraStyle(e.isBoss ? 'wide' : 'medium');
    }
  } else {
    battleActionVariant = 'default';
  }
  // loop29: 支援とくぎでは赤い攻撃予兆リングを出さない(アリーナ敵と同じ)
  if (!enemySupportSkill && typeof (window as any).spawnEnemyWarningRingFX === 'function') (window as any).spawnEnemyWarningRingFX(mesh);
  // 2026/12/13 追加(ボスの技モーションの溜め): ボス級の攻撃とくぎ・のしかかりは、
  // 必殺技と同じ溜めの見せ方(光が集まる+大きくなる+震える+溜め音)を攻撃の前に
  // 入れる。従来は危険予兆240msだけで即攻撃に入っていた。回復・補助・復活の
  // 支援とくぎと通常攻撃、ザコのとくぎは従来どおり。数値・判定は変えない。
  const bossSkillCharge = isBossGradeEnemy(e) && !isDragonBossEnemy(e)
    && ((skill && skill.role === 'attack') || useBodySlam);
  if (bossSkillCharge) {
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.bossChargeUp === 'function') window.SFX.bossChargeUp();
    if (typeof window.spawnSkillChargeEffect === 'function') window.spawnSkillChargeEffect(mesh, enemyElement);
    if (typeof window.spawnBossChargeGlow === 'function') window.spawnBossChargeGlow(mesh, enemyElement);
    if (mesh) {
      const chargeStart = battleNow();
      mesh.userData.chargeScale = 1;
      mesh.userData.chargeTremble = 1;
      mesh.userData.chargeStart = chargeStart;
      (function animateBossSkillCharge() {
        if (!window.battleState || !mesh || mesh.userData.chargeStart !== chargeStart) {
          if (mesh && mesh.userData.chargeStart === chargeStart) { mesh.userData.chargeScale = 1; mesh.userData.chargeTremble = 0; }
          return;
        }
        const t = Math.min(1, (battleNow() - chargeStart) / 650);
        const eased = 1 - Math.pow(1 - t, 2);
        mesh.userData.chargeScale = 1 + 0.14 * eased;
        if (t < 1) requestAnimationFrame(animateBossSkillCharge);
      })();
    }
    await wait(650); // 溜めの間(必殺技の1050msより短く、通常とくぎの重さに合わせる)
    if (mesh) { mesh.userData.chargeStart = 0; mesh.userData.chargeScale = 1; mesh.userData.chargeTremble = 0; }
    if (!battleState) return;
  } else {
    await wait(240); // 危険予兆を見せてから素早く攻撃へ移る
    if (!battleState) return;
  }
  // 敵のとくぎも味方の必殺技と同じ「ため」の見せ方にする(顔のアップ)
  if (skill && typeof window.cineCut === 'function') {
    window.cineCut('face', { name: e.type.name, motion: 'bodyslam', element: enemyElement, caster: mesh, facing: 1, dur: 900 });
  }
  // 2026/10/23 追加: ボスは技を出しながらしゃべる(とくぎは必ず、通常こうげきは約半分。待たずに同時に出す)
  if (typeof window.showBossSpeech === 'function') window.showBossSpeech(e, skill ? 'skill' : 'attack', skill ? 1 : 0.5);

  if (skill && skill.healPct) {
    // 水: 攻撃せず自己回復。2026/12/16 変更: 発動点(42%)で効果・数字・ログを出す。
    const enemyHealTiming = supportEffectTiming('heal');
    const enemyHealStartAt = (typeof window.battleNow === 'function') ? window.battleNow() : 0;
    if (typeof window.triggerSupportSkillMotion === 'function') window.triggerSupportSkillMotion(mesh, 'heal');
    await waitBattleVirtualMs(enemyHealTiming.effectDelayMs, enemyHealStartAt);
    if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(mesh, enemyElement, 'heal', { durationMs: enemyHealTiming.ringMs });
    if (!battleState) return;
    // 2026/12/03 修正(dw): 水属性ボスの自己回復は BOSS_WATER_HEAL_PCT(0.15)。
    // 仲間の回復は ELEMENT_SKILLS.water の healPct 0.32 のまま。
    const bossHealPct = (e.isBoss && typeof window.BOSS_WATER_HEAL_PCT === 'number')
      ? window.BOSS_WATER_HEAL_PCT : skill.healPct;
    const healAmt = Math.round(e.maxHp * bossHealPct);
    const hpBefore = e.hp;
    e.hp = Math.min(e.maxHp, e.hp + healAmt);
    if (e.hp > hpBefore && typeof window.spawnHealEffect === 'function') {
      window.spawnHealEffect(mesh, { color: 0x5be0ff });
      // 2026/12/03(第14弾 di): 回復を受ける側も跳ねる
      if (typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(mesh, 'heal');
    }
    if (typeof window.spawnElementEffect === 'function') window.spawnElementEffect(mesh, enemyElement, { skill: true, sourceMesh: mesh });
    // 2026/12/03 修正(第1周QA): 回復ポップアップは、実際に増えた量だけ出す。
    // 前は満タンでも healAmt ぶんの「+回復」が出ていた。
    if (e.hp > hpBefore && typeof window.showDamagePopup === 'function') window.showDamagePopup(e.hp - hpBefore, false, true, 'enemy', false, mesh);
    // loop29: 敵の自己回復だけログが無く、満タンでは何が起きたか分からなかった
    if (e.hp > hpBefore) logHeal(e.type.name, e.hp - hpBefore);
    else log(`${escapeHtml(e.type.name)} の HPは まんたんだ！`);
    updateHpBar();
    await waitBattleVirtualMs(enemyHealTiming.durationMs + enemyHealTiming.afterglowMs, enemyHealStartAt); // 拡散〜余韻まで見せる
    // 2026/12/03 追加(dw): 属性とくぎで終わったターンもため抽選をする。
    if (followUpMult === null && typeof maybeChargeBossUltimate === 'function') maybeChargeBossUltimate(e);
    return;
  }
  // 2026/08/20 追加: 自然(なかまをまもる)は敵全員をかたくする防御バフ。
  if (skill && skill.defBuffMult) {
    const enemyBuffTiming = supportEffectTiming('buff');
    const enemyBuffStartAt = (typeof window.battleNow === 'function') ? window.battleNow() : 0;
    if (typeof window.triggerSupportSkillMotion === 'function') window.triggerSupportSkillMotion(mesh, 'buff');
    await waitBattleVirtualMs(enemyBuffTiming.effectDelayMs, enemyBuffStartAt);
    if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(mesh, enemyElement, 'buff', { durationMs: enemyBuffTiming.ringMs });
    if (!battleState) return;
    const livingEnemies = battleState.enemies.filter((en: BattleEnemy) => en.hp > 0 && !(en as any).isCoconutShell);
    livingEnemies.forEach((en: BattleEnemy) => {
      const mergedNatureDef = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(en.defBuffMult, en.defBuffTurns, skill.defBuffMult, skill.buffTurns || 3) : { mult: skill.defBuffMult, turns: skill.buffTurns || 3 };
      en.defBuffMult = mergedNatureDef.mult;
      en.defBuffTurns = mergedNatureDef.turns;
      // loop26: バフを受けた仲間側に輪も反応も無く、術者だけが光っていた
      // (味方バフ・アリーナ敵バフは対象ごとに輪と反応が出る。術者本人は
      // 支援モーション中のため反応側のガードで重ならない)。
      const enMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(en) : en.mesh;
      // loop31: 術者本人は宣言で支援モーション+輪が出ているため重ねない
      // (味方バフ・アリーナ敵バフ・協力バフ再生と同じ)。
      if (enMesh && enMesh !== mesh && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(enMesh, enemyElement, 'buff', { durationMs: enemyBuffTiming.ringMs });
      if (enMesh && enMesh !== mesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(enMesh, 'buff');
    });
    updateHpBar(); // 2026/10/08 追加: かけた直後に敵のバッジ(DEF↑)へ反映(以前は次の更新まで出なかった)
    if (typeof window.spawnElementEffect === 'function') window.spawnElementEffect(mesh, enemyElement, { skill: true, sourceMesh: mesh });
    log(`<span style="color:var(--blue);">${e.type.name} は なかまを まもる たいせいを とった！</span>`);
    await waitBattleVirtualMs(enemyBuffTiming.durationMs + enemyBuffTiming.afterglowMs, enemyBuffStartAt); // 拡散〜余韻まで見せる
    // 2026/12/03 追加(dw): 属性とくぎで終わったターンもため抽選をする。
    if (followUpMult === null && typeof maybeChargeBossUltimate === 'function') maybeChargeBossUltimate(e);
    return;
  }
  // 光(たおれた なかまを ふっかつ)。
  // 2026/12/04 変更(eb): 敵側の復活を実際に動かす。たおれた敵は battleState.enemies から
  // 即座に外れるため、従来の「enemies の中の hp<=0 を探す」では対象が常に空だった。
  // たおれたザコは handleEnemyDefeated が battleState.faintedEnemies へ控えておくので、
  // そこから対象を取る。制約(親の決定):
  //   ・対象はザコのみ(ボス・分身・召喚した仲間は対象外。判定は isLightReviveEligible)
  //   ・復活は最大HPの30%(ENEMY_LIGHT_REVIVE_PCT。味方側の 0.55 は変えない)
  //   ・復活した敵は再撃破しても報酬なし(EXP・コイン・ドロップなし)、捕獲もできない
  //   ・1体の敵は1戦闘で1回まで(revivedByLight)
  //   ・戦闘が終わる状況では復活しない(この分岐は敵の行動中だけ通る。ボスを先に倒せば
  //     戦闘終了処理が先に走り、控えは battleState ごと破棄される)
  if (skill && skill.revivePct) {
    const faintedPool: BattleEnemy[] = Array.isArray((battleState as any).faintedEnemies)
      ? (battleState as any).faintedEnemies : [];
    const faintedEnemies = faintedPool.filter((en: BattleEnemy) => en.hp <= 0
      && (typeof (window as any).isLightReviveEligible !== 'function' || (window as any).isLightReviveEligible(en)));
    if (faintedEnemies.length > 0) {
      const enemyReviveTiming = supportEffectTiming('revive');
      const enemyReviveStartAt = (typeof window.battleNow === 'function') ? window.battleNow() : 0;
      if (typeof window.triggerSupportSkillMotion === 'function') window.triggerSupportSkillMotion(mesh, 'revive');
      await waitBattleVirtualMs(enemyReviveTiming.effectDelayMs, enemyReviveStartAt);
      if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(mesh, enemyElement, 'revive', { durationMs: enemyReviveTiming.ringMs });
      if (!battleState) return;
      const revivePct = (typeof window.ENEMY_LIGHT_REVIVE_PCT === 'number') ? window.ENEMY_LIGHT_REVIVE_PCT : 0.30;
      const revived = skill.reviveAll ? faintedEnemies : faintedEnemies.slice(0, 1);
      revived.forEach((en: BattleEnemy) => {
        en.hp = Math.max(1, Math.round(en.maxHp * revivePct));
        en.alive = true;
        // 重要: defeatHandled を戻さないと、再撃破時に handleEnemyDefeated が即 return して
        // 倒せない敵が残り、戦闘が終わらなくなる(ソフトロック)。
        (en as any).defeatHandled = false;
        (en as any).revivedByLight = true;
        (en as any).rewardExpMult = 0;
        (en as any).rewardCoinMult = 0;
        (en as any).isDiscountSticker = false; // 値引きシールの表示・特典も付け直さない
        // 状態異常・バフはリセットして戻す(2026/12/04 変更・段階4 C-2: 戦闘開始時と共通の
        // resetEnemyBattleStatus に集約した。以前の手写しでは angerAtkMult・summonCount・
        // cloneCount・isPhase2・phase2DialogueShown が漏れていたが、復活対象はザコのみで
        // 召喚・分身・第2形態の対象外、angerAtkMult は常に 1.3 しか代入されないため実挙動は不変)
        if (typeof resetEnemyBattleStatus === 'function') resetEnemyBattleStatus(en);
        battleState.enemies.push(en);
        const poolIdx = faintedPool.indexOf(en);
        if (poolIdx !== -1) faintedPool.splice(poolIdx, 1);
      });
      // モデルを作り直してから復活エフェクトを出す(召喚・分身と同じ placeBattleModels 経路)
      if (typeof window.placeBattleModels === 'function') window.placeBattleModels();
      revived.forEach((en: BattleEnemy) => {
        const revivedMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(en) : en.mesh;
        // 復活した個体だけに入場姿勢(既存個体は再配置でも動かさない)
        if (typeof (window as any).triggerBattleEntranceForModels === 'function') (window as any).triggerBattleEntranceForModels([revivedMesh]);
        if (revivedMesh && typeof window.spawnReviveEffect === 'function') window.spawnReviveEffect(revivedMesh);
        // loop26: 通常敵の光復活だけ復活後HPの数字と受け側反応が無かった
        // (loop25で直したアリーナ復活・協力/対戦の復活再生と同じ見せ方)。
        if (revivedMesh && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(revivedMesh, 'revive');
        if (typeof window.showDamagePopup === 'function') window.showDamagePopup(en.hp, false, true, 'enemy', false, revivedMesh, revived.length > 1, '', revived.length > 1 ? en.type.name : '');
        log(`<span style="color:var(--gold); font-weight:bold;">${en.type.name} が ふっかつした！</span>`);
      });
      updateHpBar();
      updateAllyHpList();
      await waitBattleVirtualMs(enemyReviveTiming.durationMs + enemyReviveTiming.afterglowMs, enemyReviveStartAt); // 拡散〜余韻まで見せる
      // 2026/12/03 追加(dw): 属性とくぎで終わったターンもため抽選をする。
      if (followUpMult === null && typeof maybeChargeBossUltimate === 'function') maybeChargeBossUltimate(e);
      return;
    } else {
      // 2026/12/03 修正(第1周QA): ふっかつ対象がいないときは、ふつうのこうげきになる。
      // skill を残したままだと「せいなるひかり」の技名・演出で通常攻撃が出てしまう。
      skill = null;
    }
  }
  if (!battleState) return;

  // 2026/12/21 追加(ユーザー決定): 全攻撃全体化した種族の通常攻撃・
  // のしかかり・追撃・とくぎは全体経路で解決する(必殺は既存の全体経路)。
  if (allAttacksAoe) {
    await performAllAttacksAoeEnemyAction(e, alive, skill, !!useBodySlam, followUpMult, enemyElement, mesh);
    return;
  }

  // 2026/12/02(タスクC): 敵の攻撃力は ENEMY_ATK_MULT(0.75倍)でまとめて調整する。
  const enemyAtkMult = ((typeof window.ENEMY_ATK_MULT === 'number') ? window.ENEMY_ATK_MULT : 0.75) * ((typeof enemyStageAtkMultFor === 'function') ? enemyStageAtkMultFor(e) : 1);
  let dmg = Math.max(1, Math.round((e.type.atk || 5) * enemyAtkMult * (0.8 + Math.random() * 0.4)));
  if ((e.atkDebuffTurns || 0) > 0) dmg = Math.round(dmg * (e.atkDebuffMult ?? 1));
  // 2026/09/08 追加: ボス自身の自己こうげき上昇(selfBuff)状態を反映
  if ((e.atkBuffTurns || 0) > 0) dmg = Math.round(dmg * (e.atkBuffMult ?? 1));
  // 2026/12/03 追加(da): おこりの敵はこうげき力が上がる(既定1.3倍)。
  if ((e.angerTurns || 0) > 0) dmg = Math.round(dmg * (e.angerAtkMult ?? 1.3));
  if ((e as any).dragonAwakened) dmg = Math.round(dmg * DRAGON_AWAKEN_ATK_MULT); // 飴の逆鱗
  if (skill && skill.role === 'attack' && typeof skill.dmgMult === 'number') {
    dmg = Math.round(dmg * skill.dmgMult);
  }
  // 2026/12/08 追加(ボス複数回攻撃): 威力倍率(案B)は1回目の攻撃にも掛ける
  // (合計ダメージを案Bの倍率に合わせる。必殺技は別経路で対象外)
  const bossPlanMult = followUpMult !== null ? followUpMult : (bossMultiAttackPlan(e)?.mult ?? null);
  if (bossPlanMult !== null) dmg = Math.max(1, Math.round(dmg * bossPlanMult));

  // 2026/12/03 修正(cn): useBodySlam はカメラ決定のために上で抽選済み(確率 0.45 は同じ)。ここでは再抽選しない。
  // 2026/12/11 追加: 爆発系の技は「溜め→爆発→反動」の見せ方を重ねる
  const explosionFlag = !!(skill && (skill as any).explosion);
  let motionUsed: string;
  if (e.type && e.type.spikeAttack) {
    // 2026/12/23 最終点検: 武器召喚はボス必殺だけ。通常/とくぎでは
    // 棘の武器FXを出さず、見た目は通常/とくぎの動きへ寄せる。
    // 攻撃時間・当たる瞬間は従来の thrust を timingMotion で保持。
    motionUsed = 'thrust';
    const spikeVisualMotion = useBodySlam ? 'bodyslam'
      : (typeof (window as any).resolveBossActionMotion === 'function'
        ? (window as any).resolveBossActionMotion(e.type, skill ? 'skill' : 'normal')
        : 'thrust');
    if (typeof window.triggerAttackMotion === 'function') {
      window.triggerAttackMotion(mesh, { x: 0, z: 1 }, spikeVisualMotion, { element: enemyElement, targetMesh: targetModel, explosion: explosionFlag, skillCharge: !!skill || useBodySlam, timingMotion: 'thrust' });
    }
    if (useBodySlam) dmg = Math.round(dmg * 1.4);
  } else if (e.type && e.type.ultimateMotion && window.ULTIMATE_WEAPON_CONFIGS) {
    const ultimateMotionStr = e.type.ultimateMotion as string;
    const wcfg = window.ULTIMATE_WEAPON_CONFIGS[ultimateMotionStr];
    // 2026/12/21 ユーザー要望: ボスの通常・とくぎ・必殺で動きを分ける。
    // 従来は通常もとくぎも必殺と同じstyle+武器召喚だった。通常は得意な
    // 動き、とくぎはキャラ別skillMotion、武器召喚は必殺だけにする。
    // 攻撃時間・当たる瞬間は motionUsed(=従来のstyle) のまま保持し、
    // 見た目だけ timingMotion で寄せる。のしかかり(useBodySlam)は従来どおり。
    motionUsed = wcfg ? wcfg.style : (ultimateMotionStr === 'breath' ? 'breath' : 'normal');
    const bossVisualMotion = useBodySlam ? 'bodyslam'
      : (typeof (window as any).resolveBossActionMotion === 'function'
        ? (window as any).resolveBossActionMotion(e.type, skill ? 'skill' : 'normal')
        : motionUsed);
    if (typeof window.triggerAttackMotion === 'function') {
      window.triggerAttackMotion(mesh, { x: 0, z: 1 }, bossVisualMotion, { element: enemyElement, targetMesh: targetModel, explosion: explosionFlag, skillCharge: !!skill || useBodySlam, timingMotion: motionUsed });
    }
    if (useBodySlam) dmg = Math.round(dmg * 1.4);
  } else if (useBodySlam) {
    motionUsed = 'bodyslam';
    if (typeof window.triggerAttackMotion === 'function') {
      window.triggerAttackMotion(mesh, { x: 0, z: 1 }, 'bodyslam', { element: e.type ? e.type.element : null, explosion: explosionFlag, skillCharge: true });
    }
    dmg = Math.round(dmg * 1.4); // のしかかりは強力
  } else {
    // 2026/11/19 変更: 敵の名前・属性ごとの「得意な動き」から選ぶ(以前は全員が同じ確率でランダム)。
    // 弾を撃つ動き(bolt)は、狙った相手(targetModel)へ飛ぶ。表は battle-effects.ts の ENEMY_MOTION_RULES
    const rand = Math.random();
    motionUsed = (typeof window.pickEnemyNormalMotion === 'function')
      ? window.pickEnemyNormalMotion(e.type, rand)
      : (rand < 0.2 ? 'spin' : rand < 0.4 ? 'jump' : rand < 0.6 ? 'wobble' : rand < 0.8 ? 'roll' : 'normal');
    // 通常攻撃の「動き」選択とは別に、敵の系統ごとの手技(平手打ち・爪・頭突き等)を選ぶ。
    // spin/jump/bolt などの個性ある動きはそのまま優先し、normal のときだけ差し替える。
    if (motionUsed === 'normal' && typeof window.pickEnemyAttackVariant === 'function') {
      motionUsed = window.pickEnemyAttackVariant(e.type, motionUsed, Math.random());
    }
    if (typeof window.triggerAttackMotion === 'function') {
      window.triggerAttackMotion(mesh, { x: 0, z: 1 }, motionUsed, { element: e.type ? e.type.element : null, targetMesh: targetModel, explosion: explosionFlag });
    }
  }

  const totalMotionMs = (typeof window.getAttackMotionDuration === 'function')
    ? window.getAttackMotionDuration(motionUsed, true) : 1150;
  const strikeDelays = typeof window.getAttackMotionStrikeDelays === 'function'
    ? window.getAttackMotionStrikeDelays(motionUsed, true)
    : [(typeof window.getAttackMotionStrikeDelay === 'function')
      ? window.getAttackMotionStrikeDelay(motionUsed, true) : Math.round(totalMotionMs * 0.5)];
  const strikeDelayMs = strikeDelays[strikeDelays.length - 1] ?? Math.round(totalMotionMs * 0.5);
  const motionStartedAt = mesh?.userData?.atkAnim?.start ?? battleNow();
  await wait(strikeDelays[0] ?? strikeDelayMs);
  if (!battleState) return;

  let defended = false;
  const defReduction = typeof window.DEFEND_DAMAGE_REDUCTION === 'number' ? window.DEFEND_DAMAGE_REDUCTION : 0.5;
  // 2026/12/02 追加(技ログ): 軽減量を段階ごとに控える。OFFでも計算はしない。
  let mitigatedByDefend = 0;
  let mitigatedByDefBuff = 0;
  let mitigatedByClothes = 0;
  if (target.defending) {
    const before = dmg;
    dmg = Math.max(1, Math.round(dmg * defReduction));
    defended = true;
    mitigatedByDefend = before - dmg;
  }
  if ((target.defBuffTurns ?? 0) > 0) {
    const before = dmg;
    dmg = Math.round(dmg * (target.defBuffMult ?? 1));
    mitigatedByDefBuff = Math.max(0, before - dmg);
  }
  // 2026/12/11 追加(キャラ強さ調整): かばって受けた攻撃は coverMult (既定0.7) に軽減。
  // ぼうぎょ・防御バフの後に掛かり、最低1ダメージは残る。
  let mitigatedByCover = 0;
  if (coverApplied) {
    const before = dmg;
    dmg = Math.max(1, Math.round(dmg * (target.coverMult ?? 0.7)));
    mitigatedByCover = Math.max(0, before - dmg);
  }
  // 2026/12/06 追加(宝箱見直し Phase 3): ハサミの勲章 (カニマンの専用装備)。
  // 挑発している間だけ、受けるダメージを少し減らす。
  let mitigatedByMedal = 0;
  if (typeof getSignatureTauntDamageMult === 'function') {
    const medalMult = getSignatureTauntDamageMult(target);
    if (medalMult < 1) {
      const before = dmg;
      dmg = Math.max(1, Math.round(dmg * medalMult));
      mitigatedByMedal = Math.max(0, before - dmg);
    }
  }

  let clothesGuard = false;
  if (target.equips && target.equips['服'] && target.equips['服'].rarity === 5
      && Math.random() < ((typeof window.STAR5_PART_PROC_CHANCE === 'number') ? window.STAR5_PART_PROC_CHANCE : 0.35)) {
    const before = dmg;
    dmg = Math.max(1, Math.round(dmg * 0.5));
    clothesGuard = true;
    mitigatedByClothes = before - dmg;
  }
  // 2026/12/02 追加(技ログ): ぼうぎょ・防御バフ・★5服で軽減した分を数える。OFFなら何もしない。
  if (typeof window !== 'undefined' && typeof window.skillLogMitigation === 'function') {
    if (mitigatedByDefend > 0) window.skillLogMitigation(target.name, mitigatedByDefend, 'ぼうぎょ');
    if (mitigatedByDefBuff > 0) window.skillLogMitigation(target.name, mitigatedByDefBuff, '防御バフ');
    if (mitigatedByClothes > 0) window.skillLogMitigation(target.name, mitigatedByClothes, '★5服');
    if (mitigatedByMedal > 0) window.skillLogMitigation(target.name, mitigatedByMedal, 'ハサミの勲章');
  }

  // 2026/10/08 追加: 敵の通常こうげきにはテキストが一切無く、何をされたか分からなかった
  logAction(e.type.name, (skill && (skill as any).name) || 'こうげき', target.name);
  if (coverApplied && coveredFrom) {
    log(`<span style="color:var(--blue); font-weight:bold;">${escapeHtml(target.name)} が ${escapeHtml(coveredFrom.name)} を かばった！</span>`);
    if (targetModel && typeof (window as any).flashStanceShield === 'function') (window as any).flashStanceShield(targetModel);
  }
  if (defended) log(`<span style="color:var(--defend);">${escapeHtml(target.name)} は ぼうぎょして ダメージを おさえた！</span>`);
  if (clothesGuard) log(`<span style="color:var(--gold);">✦ ${escapeHtml(target.name)}の 服が光った！ ダメージを おさえた！</span>`);
  const hitDamages = strikeDelays.length > 1
    ? strikeDelays.map((_, index) => Math.floor(dmg / strikeDelays.length) + (index < dmg % strikeDelays.length ? 1 : 0))
    : [dmg];
  for (let hitIndex = 0; hitIndex < hitDamages.length; hitIndex++) {
    if (hitIndex > 0) {
      const strikeAt = motionStartedAt + strikeDelays[hitIndex]!;
      while (battleNow() < strikeAt) {
        await wait(Math.min(16, strikeAt - battleNow()));
        if (!battleState) return;
      }
    }
    const hitDamage = hitDamages[hitIndex]!;
    if (hitDamage <= 0) continue;
    target.hp = Math.max(0, target.hp - hitDamage);
    logDamage(target.name, hitDamage);
    // 2026/12/03 修正(cn): 着弾の短いカットは通常攻撃でも出す。
    // 従来は体当たり・とくぎのときだけで、通常攻撃は広い画のまま何も起きず、
    // 誰が攻撃を受けたか分からなかった。basic:true なので、設定「技のカメラ演出」が
    // 「なし」/「かんたん」のときは出ない仕組み(cineLevelAllows)はそのまま。
    if (hitIndex === 0 && typeof window.cineCut === 'function' && targetModel) {
      window.cineCut('row', { name: e.type.name, motion: 'normal', element: enemyElement, targets: [targetModel], soft: true, power: 0.55, dur: 480, basic: true });
    }
    if (typeof window.triggerHitReaction === 'function') {
      window.triggerHitReaction(targetModel, { big: useBodySlam, element: enemyElement, damage: hitDamage, sourceMesh: mesh });
    }
    if (typeof (window as any).spawnSlashArcFX === 'function' && targetModel) {
      (window as any).spawnSlashArcFX(targetModel, enemyElement, { scale: useBodySlam ? 1.2 : 0.85, sourceMesh: mesh });
    }
    if (hitIndex === hitDamages.length - 1 && (useBodySlam || skill) && typeof (window as any).triggerCameraFovPunch === 'function') {
      (window as any).triggerCameraFovPunch(useBodySlam ? 1.0 : 0.7);
    }
    if (hitIndex === 0 && skill && typeof window.spawnElementEffect === 'function') {
      window.spawnElementEffect(targetModel, enemyElement, { skill: true, sourceMesh: mesh });
    }
    // 2026/12/09 修正(実機動画の指摘対応): 味方のダメージ数字は受けた本人の位置に出す
    if (typeof window.showDamagePopup === 'function') window.showDamagePopup(hitDamage, useBodySlam, false, 'ally', false, targetModel, false, '', '', target.hp <= 0);
    updateAllyHpList();

    if (target.hp <= 0) {
      log(`${escapeHtml(target.name)} は たおれた！`);
      if (typeof window.triggerFaintEffect === 'function') window.triggerFaintEffect(targetModel);
      break;
    }
  }

  // 2026/12/09 追加(星5は最強格): 状態異常無効+反撃の星5装備 (反撃はデバフ判定の前)
  if (typeof window.maybeEquipCounterAttack === 'function') window.maybeEquipCounterAttack(target, e);
  // 2026/12/11 追加(キャラ強さ調整): 反撃の構え (かばう中は攻撃ごとに1回、かばう無しは1ラウンド1回)
  if (typeof window.maybeCounterStanceAttack === 'function') window.maybeCounterStanceAttack(target, e);
  // 2026/12/10 追加(うに大王のとげの反撃): 装備反撃とは別枠で発動する
  if (typeof window.maybeUrchinThornCounterOnAllyHit === 'function') window.maybeUrchinThornCounterOnAllyHit(target, e);
  // 2026/12/11 追加(ユーザー決定): 爆発系の攻撃は敵も反動を受ける。
  // 行動1回につき1回だけ (ボスの追撃では重ねない)。自傷では倒れずHP1で残る。
  if (followUpMult === null && e.hp > 0 && typeof window.applyExplosionSelfDamageToEnemy === 'function') {
    const selfPct = (typeof window.enemyExplosionSelfDamagePct === 'function')
      ? window.enemyExplosionSelfDamagePct(skill, (e.type && typeof e.type.moveName === 'string') ? e.type.moveName : null) : 0;
    window.applyExplosionSelfDamageToEnemy(e, selfPct);
  }
  // 反撃で倒れた敵のデバフ・自己回復・ため抽選は行わない
  if (!battleState || e.hp <= 0 || (e as { alive?: boolean }).alive === false) return;
  const statusGuarded = typeof window.getEquipStatusGuardItem === 'function' && !!window.getEquipStatusGuardItem(target);
  // 2026/12/02 追加(タスクC): 敵のデバフ技も命中率(hitRate)で外れることがある。足止めと攻撃力ダウンは同じ1回の判定。
  const enemyDebuffHit = (skill && (skill.bindTarget || skill.atkDebuffMult))
    ? ((typeof window.rollDebuffHit === 'function') ? window.rollDebuffHit(skill) : true)
    : true;
  // loop27: 足止め・攻撃力ダウンが付いても対象に輪・反応が無かった
  // (味方デバフ技・アリーナ敵は輪と反応が出る)。付いたら1回だけ出す。
  let enemyDebuffApplied = false;
  if (skill && skill.bindTarget && target.hp > 0) {
    if (enemyDebuffHit && statusGuarded) {
      if (typeof window.equipStatusGuardLog === 'function') window.equipStatusGuardLog(target);
    } else if (enemyDebuffHit) {
      enemyDebuffApplied = true;
      target.bound = true;
      // 2026/12/12 修正(戦闘点検): 足止めの残り回数も付ける (アリーナ敵の付与とそろえる)。
      // 以前は回数が付かず、bindTurns:2 の技でも味方は1ターンで解けていた。
      target.boundTurns = Math.max(target.boundTurns || 0, skill.bindTurns || 1);
      log(`${escapeHtml(target.name)} は からみつかれて うごけなくなった！`);
    } else {
      log(`${escapeHtml(target.name)} には きかなかった！`);
    }
  }
  if (skill && skill.atkDebuffMult && target.hp > 0) {
    if (enemyDebuffHit && statusGuarded) {
      if (!skill.bindTarget && typeof window.equipStatusGuardLog === 'function') window.equipStatusGuardLog(target);
    } else if (enemyDebuffHit) {
      enemyDebuffApplied = true;
      const mergedEnemyAtkDown = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(target.atkDebuffMult, target.atkDebuffTurns, skill.atkDebuffMult, skill.debuffTurns, 'lower') : { mult: skill.atkDebuffMult, turns: skill.debuffTurns || 0 };
      target.atkDebuffMult = mergedEnemyAtkDown.mult;
      target.atkDebuffTurns = mergedEnemyAtkDown.turns;
      log(`${escapeHtml(target.name)} の こうげきりょくが さがった！`);
    } else if (!skill.bindTarget) {
      log(`${escapeHtml(target.name)} には きかなかった！`);
    }
  }
  if (enemyDebuffApplied && targetModel) {
    if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(targetModel, enemyElement, 'debuff');
    if (typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(targetModel, 'debuff');
  }
  if (skill && skill.cleanseSelf) {
    const enemyCleanseChanged = (e.atkDebuffTurns || 0) > 0 || !!e.bound || ((e as any).boundTurns || 0) > 0; // loop28
    e.atkDebuffTurns = 0; e.atkDebuffMult = 1; e.bound = false; (e as any).boundTurns = 0; (e as any).boundSticky = false; // loop19: 残り回数も消す(再束縛で古い回数が復活しないように)
    if (enemyCleanseChanged) {
      log(`${e.type.name} は ちからを とりもどした！`);
      // loop26: 浄化の光が無く、敵バッジも次の更新まで残っていた
      if (mesh && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(mesh, { color: 0xa8f0c8 });
    } else {
      // loop37: 解けるものが無いと無言だった(味方攻撃技cleanseSelf・対戦は結果を出す)
      log('てきの からだの へんかは なかった！');
    }
  }
  // loop26: 足止め・攻撃力ダウン・浄化のバッジをその場で反映する
  // (従来は次の行動の更新まで、付いた/消えたことがカードに出なかった)。
  updateAllyHpList();
  updateHpBar();

  await wait(Math.max(0, totalMotionMs - strikeDelayMs) + 320);
  // 2026/12/03 追加(dw): 通常攻撃・属性とくぎ・のしかかりで終わったターンの終わりにため抽選をする。
  if (followUpMult === null && typeof maybeChargeBossUltimate === 'function') maybeChargeBossUltimate(e);
}

/**
 * カニロード専用: 「仲間を呼ぶ」(2026/08/15追加・仕様会議⑧)
 */
async function performBossSummonAlly(e: BattleEnemy): Promise<void> {
  if (!battleState) return;
  // 2026/12/03 修正(da): 1戦闘で最大5回まで呼べるようにした。summonUsedは後方互換のため残す。
  e.summonCount = (e.summonCount || 0) + 1;
  e.summonUsed = true;
  const bossElement: ElementKey = (e.type && e.type.element) || 'nature';

  const mesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : e.mesh;
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  battleCameraActionLocked = true;
  if (typeof window.focusCameraOnSkill === 'function') {
    window.focusCameraOnSkill(e);
    if (typeof window.setSkillCameraStyle === 'function') window.setSkillCameraStyle('wide');
  }
  log(`<span style="color:var(--dark);">${e.type.name}の 「${e.type.summonMoveName || 'てかを よぶ'}」！</span>`);
  // 2026/12/10 変更(音): 菌王の召喚は3形態とも「出でよ、我がしもべよ！」(声素材は菌王とトレーナーにだけ付ける)
  if ([52, 53, 54].includes((e as any).enemyTypeIdx) && typeof window.SFX !== 'undefined' && typeof window.SFX.voice === 'function') window.SFX.voice('vSummon');
  if (typeof window.showSkillBanner === 'function') window.showSkillBanner(e.type.summonMoveName || 'てかを よぶ', bossElement);
  if (typeof window.triggerAttackMotion === 'function') window.triggerAttackMotion(mesh, { x: 0, z: 1 }, 'roll', { element: bossElement });
  const summonMotionMs = (typeof window.getAttackMotionDuration === 'function') ? window.getAttackMotionDuration('roll', true) : 1150;
  await wait(summonMotionMs);
  if (!battleState) return;

  const idxPool = e.type.summonAllyIndices || [];
  if (idxPool.length === 0) return;
  const allyIdx  = idxPool[Math.floor(Math.random() * idxPool.length)]!;
  const allyType = window.ENEMY_TYPES ? window.ENEMY_TYPES[allyIdx] : null;
  if (!allyType) return;

  const summonedHp = Math.max(1, Math.round(allyType.baseHp * 0.45));
  const summoned = {
    type: allyType, hp: summonedHp, maxHp: summonedHp,
    alive: true, isBoss: false, mesh: null, isSummoned: true,
    atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
    // 2026/12/03 追加(バグ修正の弾・B2): HP45%で出てくる分、経験値・コインも45%にする。
    // 分身は baseHp を30%に下げてあるので少なめだが、召喚は type.baseHp のまま計算されるため、
    // ここで rewardExpMult / rewardCoinMult を付けないと満額になってしまう。
    rewardExpMult: 0.45, rewardCoinMult: 0.45,
  };
  battleState.enemies.push(summoned);
  if (typeof window.markMonsterDiscovered === 'function') window.markMonsterDiscovered(allyType.name);

  log(`<span style="color:var(--dark);">${escapeHtml(allyType.name)} が かけつけた！</span>`);
  if (typeof window.triggerBattleFlash === 'function') window.triggerBattleFlash('#3a2848', 0.35);
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.bossAppear === 'function') window.SFX.bossAppear();

  if (typeof window.placeBattleModels === 'function') window.placeBattleModels();
  if (typeof (window as any).triggerBattleEntranceForModels === 'function') {
    (window as any).triggerBattleEntranceForModels([(typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(summoned as BattleEnemy) : null]);
  }
  updateHpBar();
  updateAllyHpList();
  await wait(500);
}

/**
 * 2026/12/04 追加(海賊ステージ作り替え): カビカビ船長の「船員総動員」。
 * HP半分で一度だけ、台詞→間→船員が次々かけつける、見せ場としての召喚ウェーブ。
 * 船員は通常の召喚(performBossSummonAlly)と同じ作り(HP45%・報酬45%)で、
 * 見張り→砲手→海賊の順に最大3体、場の敵が合計4体を超えない範囲で呼ぶ。
 * 呼んだ数は summonCount に加え、通常召喚の上限(BOSS_SUMMON_MAX)とも合算される。
 */
async function performCaptainSummonWave(e: BattleEnemy): Promise<void> {
  if (!battleState) return;
  const bossElement: ElementKey = (e.type && e.type.element) || 'nature';
  const mesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : e.mesh;
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  battleCameraActionLocked = true;
  if (typeof window.focusCameraOnSkill === 'function') {
    window.focusCameraOnSkill(e);
    if (typeof window.setSkillCameraStyle === 'function') window.setSkillCameraStyle('wide');
  }
  log(`<span style="color:var(--red); font-weight:bold;">${e.type.name}「船員 総動員だ！ 全員、甲板に 集まれええ！」</span>`);
  if (typeof window.showSkillBanner === 'function') window.showSkillBanner('船員総動員', bossElement);
  if (typeof window.showBossSpeech === 'function') window.showBossSpeech(e, 'skill', 1, 2400);
  if (typeof window.triggerAttackMotion === 'function') window.triggerAttackMotion(mesh, { x: 0, z: 1 }, 'roll', { element: bossElement });
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.bossRoar === 'function') window.SFX.bossRoar();
  // 2026/12/08 変更(音): 「ヒッヒッヒ、死ぬがよい！」は菌王専用に移したので、船長の総動員は声なし (咆哮のみ)
  await wait(1100); // 台詞を読ませる間
  if (!battleState) return;

  const waveOrder = [58, 57, 56]; // 見張り→砲手→海賊
  let summonedCount = 0;
  for (const allyIdx of waveOrder) {
    if (!battleState) return;
    if (battleState.enemies.filter((en: BattleEnemy) => en.hp > 0).length >= 4) break;
    const allyType = window.ENEMY_TYPES ? window.ENEMY_TYPES[allyIdx] : null;
    if (!allyType) continue;
    const summonedHp = Math.max(1, Math.round(allyType.baseHp * 0.45));
    const summoned = {
      type: allyType, hp: summonedHp, maxHp: summonedHp,
      alive: true, isBoss: false, mesh: null, isSummoned: true,
      atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
      rewardExpMult: 0.45, rewardCoinMult: 0.45,
    };
    battleState.enemies.push(summoned as BattleEnemy);
    summonedCount++;
    if (typeof window.markMonsterDiscovered === 'function') window.markMonsterDiscovered(allyType.name);
    log(`<span style="color:var(--dark);">${escapeHtml(allyType.name)} が かけつけた！</span>`);
    if (typeof window.triggerBattleFlash === 'function') window.triggerBattleFlash('#3a2848', 0.3);
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.bossAppear === 'function') window.SFX.bossAppear();
    if (typeof window.placeBattleModels === 'function') window.placeBattleModels();
    if (typeof (window as any).triggerBattleEntranceForModels === 'function') {
      (window as any).triggerBattleEntranceForModels([(typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(summoned as BattleEnemy) : null]);
    }
    updateHpBar();
    updateAllyHpList();
    await wait(620); // 1体ずつ現れる間
  }
  if (summonedCount > 0) {
    e.summonCount = (e.summonCount || 0) + summonedCount;
    e.summonUsed = true;
    log(`<span style="color:var(--dark);">船員たちが 甲板に 集まった！ まずは 船員から かたづけよう。</span>`);
  }
  await wait(350);
}

/**
 * 2026/12/03 追加(da): 分身のデータを作る(純粋関数。テスト用にwindow公開)。
 * 本体と同じ種族のコピーで、HPは本体の最大HPの30%。必殺技・召喚・分身は使わず、
 * 捕獲もできない。EXP・コインは baseHp(30%に下げてある)から計算されるので少なめ。
 */
function buildBossClone(e: BattleEnemy): BattleEnemy {
  const cloneHp = Math.max(1, Math.round(e.maxHp * 0.3));
  const cloneType = Object.assign({}, e.type, {
    bodySlam: false, summonAllyIndices: undefined, canClone: undefined,
    baseHp: Math.max(1, Math.round((e.type.baseHp || 10) * 0.3)),
    uncatchable: true,
  });
  return {
    type: cloneType, hp: cloneHp, maxHp: cloneHp, alive: true, isBoss: false, mesh: null,
    isClone: true, cloneOf: e, isSummoned: true,
    atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
  } as BattleEnemy;
}
(window as any).buildBossClone = buildBossClone;

/** 2026/12/03 追加(da): 敵が分身を出す。1戦闘で最大2体まで。第2形態では使えない。 */
async function performBossClone(e: BattleEnemy): Promise<void> {
  if (!battleState) return;
  e.cloneCount = (e.cloneCount || 0) + 1;
  const bossElement: ElementKey = (e.type && e.type.element) || 'nature';
  const mesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : e.mesh;
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  battleCameraActionLocked = true;
  if (typeof window.focusCameraOnSkill === 'function') {
    window.focusCameraOnSkill(e);
    if (typeof window.setSkillCameraStyle === 'function') window.setSkillCameraStyle('wide');
  }
  const moveName = (e.type as any).cloneMoveName || '分身の術';
  log(`<span style="color:var(--dark);">${e.type.name}の 「${moveName}」！</span>`);
  if (typeof window.showSkillBanner === 'function') window.showSkillBanner(moveName, bossElement);
  if (typeof window.triggerAttackMotion === 'function') window.triggerAttackMotion(mesh, { x: 0, z: 1 }, 'spin', { element: bossElement });
  await wait(600);
  if (!battleState) return;
  const clone = buildBossClone(e);
  battleState.enemies.push(clone);
  if (typeof window.markMonsterDiscovered === 'function') window.markMonsterDiscovered(clone.type.name);
  log(`<span style="color:var(--dark);">${e.type.name}の 分身が あらわれた！</span>`);
  // 2026/12/04 変更: のこりび菌王の分身(ぶんしんの胞子)だけは、胞子が燃え広がる
  // イメージで炎色のフラッシュにする(他のボスの分身は今まで通り紫)。
  if (typeof window.triggerBattleFlash === 'function') {
    window.triggerBattleFlash(e.type.name === 'のこりび菌王' ? '#ff5a1a' : '#7c4fae', 0.35);
  }
  if (typeof window.placeBattleModels === 'function') window.placeBattleModels();
  if (typeof (window as any).triggerBattleEntranceForModels === 'function') {
    (window as any).triggerBattleEntranceForModels([(typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(clone) : null]);
  }
  updateHpBar();
  updateAllyHpList();
  await wait(500);
}


/* ---------------------------------------------------------
   2026/12/24 追加(ユーザー決定): ココナッツ大将軍 第2形態専用
   「みんなココナッツ！」。回避策なし・状態異常解除でも解けない。
   味方1体が離脱し、敵側の「あやつりココナッツ（名前）」が
   毎ターン最後にボスを最大HPの5%回復する。殻HPはボス最大HPの
   15%で味方HPとは別枠。殻を倒すと味方は傷つかず戻る。
   同時1体・1戦闘最大2回・戻ってから4ターン再使用なし。
   主人公も対象。捕獲した味方版には付けない(ボス専用)。
--------------------------------------------------------- */
const COCONUT_TAKEOVER_SHELL_HP_PCT = 0.15;
const COCONUT_TAKEOVER_HEAL_PCT = 0.05;
const COCONUT_TAKEOVER_MAX_USES = 2;
const COCONUT_TAKEOVER_COOLDOWN_ROUNDS = 4;
(window as any).COCONUT_TAKEOVER_SHELL_HP_PCT = COCONUT_TAKEOVER_SHELL_HP_PCT;
(window as any).COCONUT_TAKEOVER_HEAL_PCT = COCONUT_TAKEOVER_HEAL_PCT;
(window as any).COCONUT_TAKEOVER_MAX_USES = COCONUT_TAKEOVER_MAX_USES;
(window as any).COCONUT_TAKEOVER_COOLDOWN_ROUNDS = COCONUT_TAKEOVER_COOLDOWN_ROUNDS;

function coconutTakeoverCandidates(fighters: Fighter[]): Fighter[] {
  if (!Array.isArray(fighters)) return [];
  return fighters.filter((f: Fighter) => f && f.hp > 0 && !(f as any).coconutTaken && !(f as any).coopRetired);
}

function canCoconutTakeover(e: BattleEnemy, fighters: Fighter[]): boolean {
  if (!e || !e.isBoss || !e.isPhase2 || e.hp <= 0 || e.alive === false) return false;
  if ((e as any).enemyTypeIdx !== 13) return false;
  if (typeof currentStageNo === 'undefined' || currentStageNo !== 3) return false;
  if (e.isExBoss || (e as any).isBossRush || (e as any).isCoopBattle || (e as any).isArenaBattle) return false;
  if (typeof isCoopBattle === 'function' && isCoopBattle()) return false;
  if (typeof isArenaBattle === 'function' && isArenaBattle()) return false;
  if (!(e as any).coconutTakeoverPending) return false;
  if (((e as any).coconutTakeoverUses || 0) >= COCONUT_TAKEOVER_MAX_USES) return false;
  if (((e as any).coconutTakeoverCooldownRounds || 0) > 0) return false;
  if ((e as any).coconutTakeoverTarget || (e as any).coconutShell) return false;
  // 生きている味方が1体だけなら使わない(全員離脱の詰み防止)。
  return coconutTakeoverCandidates(fighters).length >= 2;
}
(window as any).canCoconutTakeover = canCoconutTakeover;

function buildCoconutShell(e: BattleEnemy, target: Fighter): BattleEnemy {
  const shellHp = Math.max(1, Math.round(e.maxHp * COCONUT_TAKEOVER_SHELL_HP_PCT));
  const shellType: any = {
    name: `あやつりココナッツ（${target.name}）`,
    color: 0xcd8038,
    element: 'nature',
    baseHp: shellHp,
    atk: 0,
    catchMod: 0,
    fleeResistance: 1,
    moveName: 'ボスを回復',
    uncatchable: true,
    build: () => {
      const g = new THREE.Group();
      const nut = typeof (window as any).makeCoconutNutModel === 'function'
        ? (window as any).makeCoconutNutModel(0.62, 0xcd8038, true)
        : new THREE.Mesh(new THREE.SphereGeometry(0.62, 20, 16),
          new THREE.MeshStandardMaterial({ color: 0xcd8038, flatShading: true, roughness: 0.85 }));
      nut.position.y = 0.62;
      g.add(nut);
      g.userData.isFoodGlb = true;
      g.userData.coconutPhase2 = true;
      g.userData.measuredSize = { width: 1.24, height: 1.35, depth: 1.14, bottom: 0, centerX: 0 };
      const dummy = () => { const o = new THREE.Object3D(); g.add(o); return o; };
      g.userData.armL = dummy(); g.userData.armR = dummy();
      g.userData.legL = dummy(); g.userData.legR = dummy();
      const head = new THREE.Object3D(); head.position.set(0, 1.1, 0); g.add(head);
      g.userData.head = head; g.userData.headGroup = head;
      return g;
    },
  };
  return {
    type: shellType, hp: shellHp, maxHp: shellHp, alive: true, isBoss: false, mesh: null,
    isCoconutShell: true, coconutShellBoss: e, coconutTakenFighter: target,
    isSummoned: true, rewardExpMult: 0, rewardCoinMult: 0,
    atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
  } as BattleEnemy;
}
(window as any).buildCoconutShell = buildCoconutShell;

function releaseCoconutTakeover(e: BattleEnemy, reason: 'shell' | 'boss' | 'safety' | 'end' = 'shell'): boolean {
  if (!e) return false;
  const target = (e as any).coconutTakeoverTarget as Fighter | null;
  const shell = (e as any).coconutShell as BattleEnemy | null;
  if (!target && !shell) return false;
  if (target) {
    (target as any).coconutTaken = false;
    (target as any).rotting = false;
    if (reason === 'shell') (target as any).coconutReturnedThisRound = true;
  }
  (e as any).coconutTakeoverTarget = null;
  (e as any).coconutShell = null;
  if (shell && battleState && Array.isArray(battleState.enemies) && battleState.enemies.includes(shell)) {
    shell.hp = 0;
    shell.alive = false;
    if (typeof (window as any).removeEnemyFromBattle === 'function') {
      (window as any).removeEnemyFromBattle(shell);
    } else {
      battleState.enemies.splice(battleState.enemies.indexOf(shell), 1);
    }
  }
  if (reason === 'shell' || reason === 'safety') {
    (e as any).coconutTakeoverCooldownRounds = COCONUT_TAKEOVER_COOLDOWN_ROUNDS;
    (e as any).coconutTakeoverCooldownFresh = true;
    (e as any).coconutTakeoverPending = ((e as any).coconutTakeoverUses || 0) < COCONUT_TAKEOVER_MAX_USES;
  }
  if (target && typeof log === 'function') {
    log(reason === 'safety'
      ? `<span style="color:var(--gold); font-weight:bold;">操りが解けて、${escapeHtml(target.name)} が戻ってきた！</span>`
      : `<span style="color:var(--gold); font-weight:bold;">${escapeHtml(target.name)} が戻ってきた！</span>`);
  }
  // loop9: 戦闘終了(end)はモデル全消去の後なので再配置しない。
  // 殻を倒した/操りが解けたときは、戻る味方に入場と受け側反応を付ける
  // (従来は定位置へ等倍で瞬間出現していた)。殻の480msフェードは
  // 再配置でも defeatingModels に残る。
  if (battleState && reason !== 'end' && typeof window.placeBattleModels === 'function') {
    window.placeBattleModels();
    if (target && (reason === 'shell' || reason === 'safety') && target.hp > 0) {
      const returnedModel = (typeof findModelFor === 'function') ? findModelFor(target) : null;
      if (returnedModel) {
        if (typeof (window as any).triggerBattleEntranceForModels === 'function') {
          (window as any).triggerBattleEntranceForModels([returnedModel]);
        }
        if (typeof (window as any).triggerSupportTargetReaction === 'function') {
          (window as any).triggerSupportTargetReaction(returnedModel, 'revive');
        }
      }
    }
  }
  if (typeof updateHpBar === 'function') updateHpBar();
  if (typeof updateAllyHpList === 'function') updateAllyHpList();
  return true;
}
(window as any).releaseCoconutTakeover = releaseCoconutTakeover;

async function performCoconutTakeover(e: BattleEnemy): Promise<void> {
  if (!battleState) return;
  const fighters = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
  if (!canCoconutTakeover(e, fighters)) return;
  const candidates = coconutTakeoverCandidates(fighters);
  const target = candidates[Math.floor(Math.random() * candidates.length)]!;
  (e as any).coconutTakeoverPending = false;
  (e as any).coconutTakeoverUses = ((e as any).coconutTakeoverUses || 0) + 1;
  (e as any).coconutTakeoverTarget = target;
  (target as any).coconutTaken = true;
  // 既存の「行動・対象・総攻撃・かばう・反撃から外す」経路を共有する。
  // 表示と解除条件は coconutTaken で分け、状態異常解除では解けない。
  (target as any).rotting = true;
  target.defending = false;
  if ((target as any).chargingSkill) {
    (target as any).chargingSkill = null; (target as any).chargeTargetRef = null;
    log(`${escapeHtml(target.name)} の ためは とけてしまった！`);
  }
  const shell = buildCoconutShell(e, target);
  (e as any).coconutShell = shell;
  battleState.enemies.push(shell);

  const mesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : e.mesh;
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  battleCameraActionLocked = true;
  if (typeof window.focusCameraOnSkill === 'function') {
    window.focusCameraOnSkill(e);
    if (typeof window.setSkillCameraStyle === 'function') window.setSkillCameraStyle('wide');
  }
  log(`<span style="color:var(--dark);">${e.type.name}の 「みんなココナッツ！」！</span>`);
  if (typeof window.showSkillBanner === 'function') window.showSkillBanner('みんなココナッツ！', 'nature');
  if (typeof window.showBossSpeech === 'function') window.showBossSpeech(e, 'skill', 1);
  if (typeof window.triggerAttackMotion === 'function') {
    window.triggerAttackMotion(mesh, { x: 0, z: 1 }, 'wobble', { element: 'nature' });
  }
  await wait(650);
  if (!battleState) return;
  const targetModel = findModelFor(target);
  if (targetModel && typeof window.spawnElementEffect === 'function') {
    window.spawnElementEffect(targetModel, 'nature', { skill: true, sourceMesh: mesh });
  }
  log(`<span style="color:var(--red); font-weight:bold;">${escapeHtml(target.name)} は ココナッツに されて 離脱した！</span>`);
  log(`<span style="color:var(--dark);">あやつりココナッツ（${escapeHtml(target.name)}）を倒すと、${escapeHtml(target.name)} が戻ってくる！</span>`);
  if (typeof window.triggerBattleFlash === 'function') window.triggerBattleFlash('#8a5a2a', 0.35);
  if (typeof window.SFX !== 'undefined' && window.SFX.bossAppear) window.SFX.bossAppear();
  if (typeof window.placeBattleModels === 'function') window.placeBattleModels();
  if (typeof (window as any).triggerBattleEntranceForModels === 'function') {
    (window as any).triggerBattleEntranceForModels([
      (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(shell) : null,
    ]);
  }
  updateHpBar();
  updateAllyHpList();
  await wait(650);
}
(window as any).performCoconutTakeover = performCoconutTakeover;

async function performCoconutShellHeal(shell: BattleEnemy): Promise<void> {
  if (!battleState || shell.hp <= 0 || shell.alive === false) return;
  const boss = (shell as any).coconutShellBoss as BattleEnemy | null;
  if (!boss || boss.hp <= 0 || boss.alive === false) return;
  const healAmt = Math.max(1, Math.round(boss.maxHp * COCONUT_TAKEOVER_HEAL_PCT));
  const hpBefore = boss.hp;
  boss.hp = Math.min(boss.maxHp, boss.hp + healAmt);
  const healed = boss.hp - hpBefore;
  const shellMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(shell) : shell.mesh;
  const bossMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(boss) : boss.mesh;
  if (typeof window.triggerSupportSkillMotion === 'function') window.triggerSupportSkillMotion(shellMesh, 'heal');
  await wait(420);
  if (!battleState) return;
  if (healed > 0) {
    log(`<span style="color:var(--green);">${escapeHtml(shell.type.name)} は ${boss.type.name}を 回復した！</span>`);
    logHeal(boss.type.name, healed);
    if (bossMesh && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(bossMesh, { color: 0x5be0ff });
    if (bossMesh && typeof window.triggerSupportTargetReaction === 'function') {
      window.triggerSupportTargetReaction(bossMesh, 'heal');
    }
    if (typeof window.showDamagePopup === 'function') {
      window.showDamagePopup(healed, false, true, 'enemy', false, bossMesh);
    }
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.heal === 'function') window.SFX.heal();
  } else {
    log(`<span style="color:var(--dark);">${escapeHtml(shell.type.name)} は 回復しようとしたが、${boss.type.name}の HPは まんたんだ！</span>`);
  }
  updateHpBar();
  await wait(520);
}
(window as any).performCoconutShellHeal = performCoconutShellHeal;

/**
 * 2026/12/04 追加(eb): 菌王の固有技「腐敗」を実行する。
 * 対象は「生きていて腐敗していない仲間」からランダムに1体。呼び出し側で
 * canKinKingUseRot(行動できる仲間が2体以上)を確認済みだが、ここでも守る。
 * 腐敗させた相手の力を奪い、菌王の攻撃力が上がる(×1.3、腐敗が解けるまで)。
 */
async function performKinKingRot(e: BattleEnemy): Promise<void> {
  if (!battleState) return;
  const fighters = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
  const candidates = fighters.filter((f: Fighter) => f.hp > 0 && !(f as any).rotting && !(typeof window.isEquipStatusGuarded === 'function' && window.isEquipStatusGuarded(f))); // 無効装備は腐敗もはね返す(候補から外す)
  if (candidates.length < 2) return; // 安全策: 行動できる仲間が0体になる使い方はしない
  const target = candidates[Math.floor(Math.random() * candidates.length)]!;
  (e as any).rotUsedThisForm = true;
  (e as any).rotTarget = target;
  (target as any).rotting = true;
  // 2026/12/16 修正(判断待ち対応): 腐敗は行動不能なので、ためは中断する
  if ((target as any).chargingSkill) { (target as any).chargingSkill = null; (target as any).chargeTargetRef = null; log(`${escapeHtml(target.name)} の ためは とけてしまった！`); }
  e.atkBuffMult = (typeof (window as any).KIN_KING_ROT_ATK_BUFF === 'number') ? (window as any).KIN_KING_ROT_ATK_BUFF : 1.3;
  e.atkBuffTurns = 999; // 腐敗が解けるまで(解除時に releaseKinKingRot が戻す)
  (e as any).rotStolenBuff = true;

  const mesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : e.mesh;
  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  battleCameraActionLocked = true;
  if (typeof window.focusCameraOnSkill === 'function') {
    window.focusCameraOnSkill(e);
    if (typeof window.setSkillCameraStyle === 'function') window.setSkillCameraStyle('wide');
  }
  log(`<span style="color:var(--dark);">${e.type.name}の 「腐敗」！</span>`);
  if (typeof window.showSkillBanner === 'function') window.showSkillBanner('腐敗', 'dark');
  if (typeof window.triggerAttackMotion === 'function') {
    window.triggerAttackMotion(mesh, { x: 0, z: 1 }, 'normal', { element: 'dark' });
  }
  await wait(400);
  if (!battleState) return;
  const targetModel = findModelFor(target);
  if (targetModel && typeof window.spawnElementEffect === 'function') {
    window.spawnElementEffect(targetModel, 'dark', { skill: true, sourceMesh: mesh });
  }
  log(`<span style="color:var(--red); font-weight:bold;">${escapeHtml(target.name)} は 腐敗してしまった！ 仮死状態になった…</span>`);
  log(`<span style="color:var(--dark);">${e.type.name} は ${escapeHtml(target.name)} の力を 奪った！</span>`);
  // loop27: 腐敗した側の輪・反応と、力を奪った側のバフの輪が無かった
  // (持続表示の要否は判断待ちのまま、付いた瞬間だけ見せる)。
  if (targetModel && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(targetModel, 'dark', 'debuff');
  if (targetModel && typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(targetModel, 'debuff');
  if (mesh && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(mesh, 'dark', 'buff');
  updateHpBar();
  updateAllyHpList();
  await wait(600);
}

/** 召喚できるかどうか(回数上限の判定。テスト用にwindow公開)。 */
function canBossSummon(e: BattleEnemy): boolean {
  return !!(e.type && e.type.summonAllyIndices && e.type.summonAllyIndices.length > 0
    && !e.isPhase2 && (e.summonCount || 0) < BOSS_SUMMON_MAX);
}
(window as any).canBossSummon = canBossSummon;

/**
 * ボス専用: 全体攻撃の必殺技 (2026/08/11 追加、同日「シーンをしっかり入れる」要望で拡張)
 */
/**
 * 敵ボスの必殺技。2026/11/11: カット割り(顔のアップ→横から→味方の列を正面から)を追加した。
 * 途中でどこから抜けても、最後に必ずカット割りを終えて通常のカメラへ戻す。
 */
async function performBossUltimate(e: BattleEnemy): Promise<void> {
  try {
    await performBossUltimateCore(e);
  } finally {
    if (typeof window.cineEnd === 'function') window.cineEnd();
  }
}

async function performBossUltimateCore(e: BattleEnemy): Promise<void> {
  // かばう反撃は必殺1行動につき1回(本撃+集約+追撃で重ねない)
  const ultCounterActionId = (typeof (window as any).beginCoverCounterAction === 'function')
    ? (window as any).beginCoverCounterAction() : undefined;
  const mesh    = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : e.mesh;
  // 2026/12/04 変更(eb): 腐敗(仮死状態)の仲間は全体必殺技の対象にもならない。
  const targets: Fighter[] = (typeof window.getAllFighters === 'function')
    ? window.getAllFighters().filter((f: Fighter) => f.hp > 0 && !(f as any).rotting) : [];
  if (targets.length === 0) return;

  if (typeof window.setBattleCameraMode === 'function') window.setBattleCameraMode('action');
  battleCameraActionLocked = true; // 演出中はカメラの自動リセットを止める

  /* ---------- 1幕: ボスへ寄せて「ため」をしっかり見せる ---------- */
  battleActionVariant = 'close';

  const bossElement2: ElementKey = (e.type && e.type.element) || 'nature';
  // 2026/12/04 変更(海賊ステージ作り替え): 必殺技専用の名前(ultimateName)があればそちらを出す
  // (カビカビ船長「カビの大砲」。moveName は通常の とくぎ名として残す)。第2形態の名前が最優先。
  const moveName = ((e.isPhase2 && e.type.phase2MoveName) ? e.type.phase2MoveName : ((e.type as any).ultimateName || e.type.moveName || `${e.type.name}の とくぎ`)) as string;
  const isOnigiriUltimate = e.type.ultimateEffect === 'onigiriRain';

  if (isOnigiriUltimate) {
    log(`<span style="color:var(--red);">${e.type.name} は ちからを ためている……</span>`);
    await wait(700);
    if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
    log(`<span style="color:var(--red);">ちからを かいほうした！</span>`);
  }

  if (e.isPhase2 && e.type.phase2Dialogue && !(e as any).phase2DialogueShown) {
    (e as any).phase2DialogueShown = true;
    for (const line of e.type.phase2Dialogue as string[]) {
      log(`<span style="color:var(--red);">${line}</span>`);
      if (typeof window.SFX !== 'undefined' && typeof window.SFX.dialogueBlip === 'function') {
        window.SFX.dialogueBlip(0);
      }
      await wait(550);
      if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
    }
  }

  // 1カット目 = ボス本人の顔のアップ(敵は手前を向いているので、手前側から正面を撮る)
  const ultCineInfo = { name: e.type.name, motion: (e.type.ultimateMotion === 'breath') ? 'breath' : 'bodyslam', element: bossElement2 };
  if (typeof window.cineCut === 'function') window.cineCut('face', { ...ultCineInfo, caster: mesh, facing: 1, dur: 900 });
  logAction(e.type.name, moveName, targets.length === 1 && targets[0] ? targets[0].name : 'みんな');
  // 2026/10/23 追加: ボスはカットインと一緒にセリフをしゃべる(ふきだし。台詞は config.ts の BOSS_SPEECH_LINES)
  if (typeof window.showBossSpeech === 'function') window.showBossSpeech(e, 'ultimate', 1, 2300);
  // 2026/09/11 追加: 仲間になった後のボス必殺技(executeBossUltimateSkill)は顔アイコン付きの
  // カットインまで出るのに、戦闘中の敵ボス本体の必殺技には無く格差があったため揃えた。
  if (typeof window.triggerSkillCutIn === 'function') window.triggerSkillCutIn(e, moveName, bossElement2, true);
  if (typeof window.triggerSkillBurst === 'function') window.triggerSkillBurst(bossElement2);
  if (typeof window.spawnElementEffect === 'function') window.spawnElementEffect(mesh, bossElement2, { skill: true, offsetY: 0.3, sourceMesh: mesh });

  // 2026/12/02 追加(戦闘の刷新E): ボスの必殺技の前に「ため」を入れる。
  // 属性色の光がボスに集まる(溜めのエフェクト) + ボスが大きくなる(溜めのポーズ)。
  // 2026/12/02 追加(音): 溜めの音 SFX.bossChargeUp() もここで鳴らす(約0.8秒、1050msの待ちの間に収まる)。
  // skillReady は技名バナーの音、forkCharge は捕獲の音で流用すると混乱するため専用に作った。
  // bossRoar は登場の叫びでここには合わない。
  // 待ち時間は 1050ms のまま。その待ちの間に溜めの演出を見せる。
  // 2026/12/03(第14弾 di): ためを大きく分かりやすくした。大きさ 1.08→1.20 倍、体が細かく震える、
  // 足元に属性色の光の輪が脈打つ。どれも見た目だけのもので、技の数値は変えていない。
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.bossChargeUp === 'function') window.SFX.bossChargeUp();
  // 2026/12/10 変更(音): ため中の声は菌王(3形態)だけ「食らい尽くせ！」。
  // 「ヒッヒッヒ、死ぬがよい！」は第1形態移行(本性をあらわす場面)へ移した。
  if ([52, 53, 54].includes((e as any).enemyTypeIdx) && typeof window.SFX !== 'undefined' && typeof window.SFX.voice === 'function') {
    window.SFX.voice('vDevour');
  }
  if (typeof window.spawnSkillChargeEffect === 'function') window.spawnSkillChargeEffect(mesh, bossElement2);
  if (typeof window.spawnBossChargeGlow === 'function') window.spawnBossChargeGlow(mesh, bossElement2);
  if (mesh) {
    // 待機モーションが毎フレーム baseScale から scale を決め直すので、見た目の scale だけを
    // 変えても次のフレームで上書きされる。baseScale は変えず、userData.chargeScale という
    // 倍率を別に持ち、待機モーション側(applyBossIdleMotion の呼び出し)で掛け合わせる。
    // chargeTremble は待機モーションに細かい震えを重ねる合図で、ためが終わったら消す。
    const chargeStart = battleNow();
    mesh.userData.chargeScale = 1;
    mesh.userData.chargeTremble = 1;
    mesh.userData.chargeStart = chargeStart;
    (function animateBossUltimateCharge() {
      if (!window.battleState || !mesh || mesh.userData.chargeStart !== chargeStart) {
        if (mesh && mesh.userData.chargeStart === chargeStart) { mesh.userData.chargeScale = 1; mesh.userData.chargeTremble = 0; }
        return;
      }
      const t = Math.min(1, (battleNow() - chargeStart) / 1050);
      const eased = 1 - Math.pow(1 - t, 2);
      mesh.userData.chargeScale = 1 + 0.2 * eased;
      if (t < 1) requestAnimationFrame(animateBossUltimateCharge);
    })();
  }

  await wait(1050); // クローズアップ・バナー・バーストをしっかり見せる「ため」の間
  if (!battleState) { if (mesh) { mesh.userData.chargeStart = 0; mesh.userData.chargeScale = 1; mesh.userData.chargeTremble = 0; } battleActionVariant = 'default'; battleCameraActionLocked = false; return; }
  if (mesh) { mesh.userData.chargeStart = 0; mesh.userData.chargeScale = 1; mesh.userData.chargeTremble = 0; } // 溜めのポーズを元に戻す(2幕はもとの大きさで攻撃する)

  /* ---------- 2幕: 後ろからの広い画へ切り替えて全体攻撃を着弾させる ---------- */
  battleActionVariant = 'backWide'; // 味方の後ろからの広い画(動画の後ろからの広い画)へ切り替え
  // 2カット目 = ボスと味方を横から追う
  if (typeof window.cineCut === 'function') {
    const firstAllyModel = findModelFor(targets[0] as Fighter);
    window.cineCut('side', { ...ultCineInfo, caster: mesh, target: firstAllyModel, dur: 1000 });
  }
  await wait(430); // 敵へ焦点を移した直後に、次の動作を見せるための間
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  const ultimateMotion = e.type.ultimateMotion as string | undefined;
  const bodyMotionType = ultimateMotion === 'breath' ? 'breath'
    : (ultimateMotion && window.ULTIMATE_WEAPON_CONFIGS ? window.ULTIMATE_WEAPON_CONFIGS[ultimateMotion].style : 'bodyslam');
  if (typeof window.triggerAttackMotion === 'function') {
    window.triggerAttackMotion(mesh, { x: 0, z: 1 }, bodyMotionType, {
      element: bossElement2,
      bossUltimate: true,
      bossMotion: ultimateMotion || bodyMotionType,
    });
  }
  if (ultimateMotion === 'breath') {
    // 2026/12/02 追加(ブレス薙ぎ払い): 直線ビームはやめて、列を薙ぎ払うブレスにする。
    // 薙ぎ払いは下のダメージのループの直前で出す(先端とダメージのタイミングを合わせるため)。
  } else if (ultimateMotion) {
    if (typeof window.spawnUltimateWeaponFX === 'function') window.spawnUltimateWeaponFX(mesh, ultimateMotion as any, { x: 0, z: 1 });
  }
  battleActionVariant = 'backWide';

  const ultimateTotalMs  = (typeof window.getAttackMotionDuration === 'function') ? window.getAttackMotionDuration(bodyMotionType, true) : 1800;
  const ultimateStrikeMs = (typeof window.getAttackMotionStrikeDelay === 'function') ? window.getAttackMotionStrikeDelay(bodyMotionType, true) : 650;
  await wait(ultimateStrikeMs);
  if (!battleState) { battleActionVariant = 'default'; battleCameraActionLocked = false; return; }

  let totalDmg = 0;
  const defReduction = typeof window.DEFEND_DAMAGE_REDUCTION === 'number' ? window.DEFEND_DAMAGE_REDUCTION : 0.5;
  // 3カット目 = 味方の列を正面から映す(全員の顔とダメージ数字が同時に見える)
  if (typeof window.cineCut === 'function') {
    const allyRow = targets.map((t: Fighter) => findModelFor(t)).filter(Boolean);
    window.cineCut('row', { ...ultCineInfo, targets: allyRow, power: 1.5, dur: 1000 });
  }
  // 2026/12/02 追加(ブレス薙ぎ払い): ブレスの必殺技は光のブレスが列を横に薙ぎ払い、
  // 通った順にダメージの数字が出る(参考動画の光のブレスと同じ流れ)。
  // 1人あたり 280ms の間をあけるので、数字が1人ずつ順番に出る。
  // たおれている味方にはダメージが入らないし、ループも待たないので、薙ぎ払いも生きている味方だけで出す。
  const isBreathUlt = ultimateMotion === 'breath';
  const breathSweepMs = 280;
  if (isBreathUlt && typeof window.spawnBreathSweepFX === 'function') {
    const sweepTargets = targets.filter((t: Fighter) => t.hp > 0).map((t: Fighter) => findModelFor(t)).filter(Boolean);
    window.spawnBreathSweepFX(mesh, bossElement2, sweepTargets, breathSweepMs);
  }
  // 2026/12/02 追加(武器の薙ぎ払い): 武器の必殺技も、斬撃・衝撃波が列をなぞって
  // 通った順にダメージの数字が出る。ブレスと同じ流れで、間は少し短め(220ms)。
  // 武器の種類(style)は ULTIMATE_WEAPON_CONFIGS から取る(slash/thrust/smash/clamp)。
  const weaponStyle = (ultimateMotion && window.ULTIMATE_WEAPON_CONFIGS && window.ULTIMATE_WEAPON_CONFIGS[ultimateMotion])
    ? window.ULTIMATE_WEAPON_CONFIGS[ultimateMotion].style : null;
  const isWeaponUlt = !isBreathUlt && !!weaponStyle;
  const weaponSweepMs = 220;
  if (isWeaponUlt && !(typeof (window as any).isNoWeaponBossMesh === 'function' && (window as any).isNoWeaponBossMesh(mesh)) && typeof window.spawnWeaponSweepFX === 'function') { // 武器なしボスは軌跡を出さない(間隔は従来どおり)
    const sweepTargets = targets.filter((t: Fighter) => t.hp > 0).map((t: Fighter) => findModelFor(t)).filter(Boolean);
    window.spawnWeaponSweepFX(bossElement2, sweepTargets, weaponSweepMs, weaponStyle);
  }
  // 2026/12/13 変更(かばう): 全体攻撃もかばう対象。かばう中の味方がいれば、
  // 他の味方へのダメージはかばう軽減(coverMult、既定0.7)を掛けて
  // かばう側1人に集まる(自分の分は通常どおり)。状態異常等の追加効果も
  // かばう側だけに付く(下の survivors を絞る)。
  const ultCoverer: Fighter | null = targets.find((t: Fighter) => (t.coverTurns || 0) > 0) || null;
  let ultCoverPending = 0;
  // 2026/12/16 修正(loop6): 集約分は最後にまとめて当てるのではなく、その場で
  // かばう役本人へ当てる(表示だけ最後にまとめる)。かばう役が途中で倒れたら
  // 集約を打ち切り、以降の味方は各自が受ける。集めた分が消えたり、追加効果が
  // 誰にも付かなくなったりしない。追加効果は直接当たった生存者へ付ける。
  const ultDirectTargets: Fighter[] = [];
  let ultCovererFaintLogged = false;
  if (ultCoverer && targets.length > 1) {
    log(`<span style="color:var(--blue); font-weight:bold;">${escapeHtml(ultCoverer.name)} が みんなを かばった！</span>`);
    const coverModel = findModelFor(ultCoverer);
    if (coverModel && typeof (window as any).playCoverStepMotion === 'function') {
      (window as any).playCoverStepMotion(coverModel, null);
    }
  }
  let enemyUltHitIndex = 0;
  for (const target of targets) {
    // 2026/12/09 追加(星5は最強格): 反撃で倒れたボスの必殺技は残りの味方へ当たらない
    if (!battleState || e.hp <= 0 || (e as { alive?: boolean }).alive === false) break;
    if (target.hp <= 0) continue;
    const enemyUltIdx = enemyUltHitIndex++;
    const targetModel = findModelFor(target);

    // 2026/12/02(タスクC): 敵の攻撃力は ENEMY_ATK_MULT(0.75倍)でまとめて調整する(必殺技も同じ)。
    const enemyAtkMult = ((typeof window.ENEMY_ATK_MULT === 'number') ? window.ENEMY_ATK_MULT : 0.75) * ((typeof enemyStageAtkMultFor === 'function') ? enemyStageAtkMultFor(e) : 1);
    let dmg = Math.max(1, Math.round((e.type.atk || 5) * enemyAtkMult * (0.9 + Math.random() * 0.3)));
    // 2026/12/03 追加(dw): 敵ボスの必殺技は1人あたり 1.3倍(BOSS_ULTIMATE_DMG_MULT)。
    // メインの1撃だけに掛け、doubleStrike の追撃には掛けない。ザコの必殺技(0.03)には掛けない。
    // 2026/12/08 修正(夜間監査): 判定を bodySlam からボス級判定へ寄せ、種族ごとの
    // ultimateMult(冷凍庫の番人=2.0)が未配線だったため総倍率として使う。
    if (canUseBossUltimate(e)) {
      // 2026/12/13 変更(ボス攻撃力引き上げ): 必殺倍率はステージ帯で分ける
      // (config.ts の bossUltimateDmgMultForStage。中盤1.8・終盤2.35・
      // S17菌王だけ2026/12/24から2.0・序盤とおにぎりロードは従来1.3)。
      // 種族ごとの ultimateMult は従来どおり優先。
      const ultDmgMult = (typeof (e.type as any).ultimateMult === 'number')
        ? (e.type as any).ultimateMult
        : ((typeof (window as any).bossUltimateDmgMultForStage === 'function')
          ? (window as any).bossUltimateDmgMultForStage(typeof currentStageNo === 'number' ? currentStageNo : null)
          : ((typeof window.BOSS_ULTIMATE_DMG_MULT === 'number') ? window.BOSS_ULTIMATE_DMG_MULT : 1.3));
      dmg = Math.round(dmg * ultDmgMult);
    }
    if ((e.atkDebuffTurns || 0) > 0) dmg = Math.round(dmg * (e.atkDebuffMult ?? 1));
    // 2026/09/08 追加: ボス自身の自己こうげき上昇(selfBuff)状態を反映
    if ((e.atkBuffTurns || 0) > 0) dmg = Math.round(dmg * (e.atkBuffMult ?? 1));
    // 2026/12/03 追加(バグ修正の弾・B4): おこりの敵はこうげき力が上がる(既定1.3倍)。
    // 敵の必殺技にも入れる(おこりのボスが強くなる。意図したバランス変更)。
    if ((e.angerTurns || 0) > 0) dmg = Math.round(dmg * (e.angerAtkMult ?? 1.3));

    if (e.isPhase2 && e.type.phase2MoveName) dmg = Math.round(dmg * 1.25);
    if ((e as any).dragonAwakened) dmg = Math.round(dmg * DRAGON_AWAKEN_ATK_MULT); // 飴の逆鱗

    let isCrit = false;
    if (e.type.ultimateEffect === 'crit' && Math.random() < ((e.type.critChance as number) || 0.28)) {
      isCrit = true;
      dmg = Math.round(dmg * ((e.type.critMult as number) || 1.7));
    }

    // 2026/12/13 追加(裏ボス必殺2000): ロックゴーレムとおこげ龍だけ
    // 味方全員に固定2000ダメージ(攻撃力・倍率・会心・覚醒は掛けない)。
    // ぼうぎょ・防御バフ・かばう軽減は下の通常経路で効く。
    if (typeof window['isHiddenBossUltimate'] === 'function' && window['isHiddenBossUltimate'](e)) {
      dmg = (typeof window['HIDDEN_BOSS_ULTIMATE_DAMAGE'] === 'number') ? window['HIDDEN_BOSS_ULTIMATE_DAMAGE'] : 2000;
      isCrit = false;
    }
    if (isOnigiriUltimate) {
      dmg = Math.round(dmg * ((e.type.ultimateDmgMult as number) || 1.7));
      // 2026/12/03 追加: 巨大化したおにぎりロードの必殺技として、雨の演出も巨大版にする
      // (空が暗くなる・大きいおにぎり・着地の揺れ)。ダメージ計算は変えていない。
      if (typeof window.spawnOnigiriRainFX === 'function') window.spawnOnigiriRainFX(targetModel, { giant: true });
    }

    let defended = false;
    // 2026/12/02 追加(技ログ): 軽減量を段階ごとに控える。OFFでも計算はしない。
    let mitigatedByDefend = 0;
    let mitigatedByDefBuff = 0;
    let mitigatedByClothes = 0;
    let mitigatedByMedal = 0;
    // 2026/09/08 追加: trueDamage(ごうもうクラッシュ系)は「ぼうぎょ」もdefBuffも無視して押し潰す
    if (e.type.ultimateEffect !== 'trueDamage') {
      if (target.defending) {
        const before = dmg;
        dmg = Math.max(1, Math.round(dmg * defReduction));
        defended = true;
        mitigatedByDefend = before - dmg;
      }
      if ((target.defBuffTurns ?? 0) > 0) {
        const before = dmg;
        dmg = Math.round(dmg * (target.defBuffMult ?? 1));
        mitigatedByDefBuff = Math.max(0, before - dmg);
      }
      // 2026/12/06 追加(宝箱見直し Phase 3): ハサミの勲章 (挑発中の被ダメージ軽減)。
      // trueDamage はぼうぎょ・防御バフと同じく無視する側にそろえる。
      if (typeof getSignatureTauntDamageMult === 'function') {
        const medalMult = getSignatureTauntDamageMult(target);
        if (medalMult < 1) {
          const before = dmg;
          dmg = Math.max(1, Math.round(dmg * medalMult));
          mitigatedByMedal = Math.max(0, before - dmg);
        }
      }
    }

    let clothesGuard = false;
    // 2026/12/08 修正(夜間監査): trueDamage は★5服のガードも貫通する(ぼうぎょ等と統一)
    if (e.type.ultimateEffect !== 'trueDamage' && target.equips && target.equips['服'] && target.equips['服'].rarity === 5
        && Math.random() < ((typeof window.STAR5_PART_PROC_CHANCE === 'number') ? window.STAR5_PART_PROC_CHANCE : 0.35)) {
      const before = dmg;
      dmg = Math.max(1, Math.round(dmg * 0.5));
      clothesGuard = true;
      mitigatedByClothes = before - dmg;
    }
    // 2026/12/02 追加(技ログ): ぼうぎょ・防御バフ・★5服で軽減した分を数える。OFFなら何もしない。
    if (typeof window !== 'undefined' && typeof window.skillLogMitigation === 'function') {
      if (mitigatedByDefend > 0) window.skillLogMitigation(target.name, mitigatedByDefend, 'ぼうぎょ');
      if (mitigatedByDefBuff > 0) window.skillLogMitigation(target.name, mitigatedByDefBuff, '防御バフ');
      if (mitigatedByClothes > 0) window.skillLogMitigation(target.name, mitigatedByClothes, '★5服');
      if (mitigatedByMedal > 0) window.skillLogMitigation(target.name, mitigatedByMedal, 'ハサミの勲章');
    }

    // かばう: 他の味方の分はかばう側へ集める(この味方自身は無傷)
    if (ultCoverer && target !== ultCoverer && ultCoverer.hp > 0) {
      const coveredDmg = Math.max(1, Math.round(dmg * (ultCoverer.coverMult ?? 0.7)));
      ultCoverer.hp = Math.max(0, ultCoverer.hp - coveredDmg);
      ultCoverPending += coveredDmg;
      totalDmg += coveredDmg;
      if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') window.skillLogRecordHit(e.type.name, ultCoverer.name, coveredDmg, { crit: false, skill: moveName });
      await wait(isBreathUlt ? breathSweepMs : isWeaponUlt ? weaponSweepMs : 70);
      continue;
    }
    ultDirectTargets.push(target);
    target.hp = Math.max(0, target.hp - dmg);
    totalDmg += dmg;
    // 2026/12/02 追加(技ログ): ボス必殺技は logDamage を通らないので、ここで技ごとに数える。OFFなら何もしない。
    if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') window.skillLogRecordHit(e.type.name, target.name, dmg, { crit: isCrit, skill: moveName });
    if (isCrit) log(`<span style="color:var(--red);">✦ 会心の一撃！ ${escapeHtml(target.name)}に 大ダメージ！</span>`);
    if (defended) log(`<span style="color:var(--defend);">${escapeHtml(target.name)} は ぼうぎょして ダメージを おさえた！</span>`);
    if (clothesGuard) log(`<span style="color:var(--gold);">✦ ${escapeHtml(target.name)}の 服が光った！ ダメージを おさえた！</span>`);
    // 2026/12/11 修正(音の仕上げ): 薙ぎ払い(220〜280ms間隔)は着弾ごとに鳴らすが、
    // 一斉着弾は大きな打撃音が重なるため2人目以降を無音にする(味方必殺と同じ形)
    if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(targetModel, { element: bossElement2, big: true, muteSe: enemyUltIdx > 0 && !isBreathUlt && !ultimateMotion, sourceMesh: mesh });
    // 2026/12/09 修正(実機動画の指摘対応): 全体攻撃の数字には受けた味方の名前を付ける
    if (typeof window.showDamagePopup === 'function') window.showDamagePopup(dmg, true, false, 'ally', isCrit, targetModel, true, '', target.name, target.hp <= 0);
    if (target.hp <= 0) {
      if (target === ultCoverer) ultCovererFaintLogged = true;
      log(`${escapeHtml(target.name)} は たおれた！`);
      if (typeof window.triggerFaintEffect === 'function') window.triggerFaintEffect(targetModel);
    } else if (target !== ultCoverer) { // かばう役は集約分適用後に1回だけ反撃判定
      if (typeof window.maybeEquipCounterAttack === 'function') {
        window.maybeEquipCounterAttack(target, e);
      }
      // 2026/12/11 追加(キャラ強さ調整): 反撃の構え
      if (typeof window.maybeCounterStanceAttack === 'function') window.maybeCounterStanceAttack(target, e, ultCounterActionId);
      // 2026/12/10 追加(うに大王のとげの反撃)
      if (typeof window.maybeUrchinThornCounterOnAllyHit === 'function') window.maybeUrchinThornCounterOnAllyHit(target, e);
    }
    // 2026/12/02 追加(ブレス・武器の薙ぎ払い): ブレスと武器の必殺技は1人ずつ間をあけて当てる
    // (薙ぎ払いの先端と合わせる)。それ以外は今まで通り 70ms。
    await wait(isBreathUlt ? breathSweepMs : isWeaponUlt ? weaponSweepMs : 70);
  }

  // 2026/12/16 修正(判断待ち対応): 反撃でボスが倒れても、かばう集約分は
  // 消さずに先に当てる(アリーナ全体技と同じ扱い)。追加効果・自己回復は行わない。
  // かばうで集めた分をかばう側へまとめて当てる
  if (ultCoverer && ultCoverPending > 0) {
    // 集約分は既に本人へ当て済み。ここは表示だけ(倒れていても消さない)
    const coverModel2 = findModelFor(ultCoverer);
    if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(coverModel2, { element: bossElement2, big: true, sourceMesh: mesh });
    if (typeof window.showDamagePopup === 'function') window.showDamagePopup(ultCoverPending, true, false, 'ally', false, coverModel2, true, '', ultCoverer.name, ultCoverer.hp <= 0);
    log(`${escapeHtml(ultCoverer.name)} は かばって ${ultCoverPending} ダメージを 受けた！`);
    if (ultCoverer.hp <= 0 && !ultCovererFaintLogged) {
      ultCovererFaintLogged = true;
      log(`${escapeHtml(ultCoverer.name)} は たおれた！`);
      if (typeof window.triggerFaintEffect === 'function') window.triggerFaintEffect(coverModel2);
    }
    updateHpBar();
    await wait(420);
  }
  // かばう役の反撃(自分の分+集約分で1回)。ボスが既に倒れていたら出さない。
  if (ultCoverer && ultCoverer.hp > 0 && e.hp > 0) {
    if (typeof window.maybeEquipCounterAttack === 'function') window.maybeEquipCounterAttack(ultCoverer, e);
    if (typeof window.maybeCounterStanceAttack === 'function') window.maybeCounterStanceAttack(ultCoverer, e, ultCounterActionId);
    if (typeof window.maybeUrchinThornCounterOnAllyHit === 'function') window.maybeUrchinThornCounterOnAllyHit(ultCoverer, e);
  }
  // 反撃で倒れたボスの追加効果・自己回復は行わない
  if (!battleState || e.hp <= 0 || (e as { alive?: boolean }).alive === false) {
    battleActionVariant = 'default';
    battleCameraActionLocked = false;
    return;
  }
  // 追加効果は実際に直接当たった生存者へ(かばわれた者は無傷なので付かない。
  // かばう役が途中で倒れた後の直接被弾者には付く)
  const survivors = ultDirectTargets.filter(t => t.hp > 0);
  // 2026/12/10 変更(阻害の確率化): 必殺の阻害は対象ごとに35%で判定する(確率標準B)(以前は全員に確定)。
  // 味方の必殺も同じ判定 (battle-commands.ts)。外れた相手には「きかなかった！」を出す。
  const rollUltDebuff = (): boolean => (typeof window.rollUltimateDebuff === 'function') ? window.rollUltimateDebuff() : Math.random() < 0.35;
  // 2026/12/16 修正(判断待ち対応): 状態異常無効装備はボス必殺の追加効果
  // (能力ダウン・どく/やけど・足止め・ねむけ・こんらん)もはね返す。
  // おこりと強化打ち消しはデバフ無効と同じ線引きで対象外。
  const statusGuardApplies = ['debuff','defDown','spdDown','poison','burn','bind','sleep'].includes(e.type.ultimateEffect as string)
    || ((e.type.ultimateConfuseChance as number) || 0) > 0;
  const guardedSurvivors = survivors.filter(t => {
    const guarded = typeof window.isEquipStatusGuarded === 'function' && window.isEquipStatusGuarded(t);
    if (guarded && statusGuardApplies && typeof window.equipStatusGuardLog === 'function') window.equipStatusGuardLog(t);
    return !guarded;
  });
  if (e.type.ultimateEffect === 'debuff') {
    let ultHitCount = 0;
    guardedSurvivors.forEach(t => {
      if (!rollUltDebuff()) { log(`${escapeHtml(t.name)} には きかなかった！`); return; }
      ultHitCount++;
      const mergedEnemyUltAtkDown = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(t.atkDebuffMult, t.atkDebuffTurns, (e.type.debuffAtkMult as number) || 0.7, (e.type.debuffTurns as number) || 2, 'lower') : { mult: (e.type.debuffAtkMult as number) || 0.7, turns: (e.type.debuffTurns as number) || 2 };
      t.atkDebuffMult  = mergedEnemyUltAtkDown.mult;
      t.atkDebuffTurns = mergedEnemyUltAtkDown.turns;
      // loop27: 追加効果が当たった対象に輪が無く、誰に付いたか見えなかった
      if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(findModelFor(t), bossElement2, 'debuff');
    });
    if (ultHitCount > 0) log(`<span style="color:var(--dark);">パーティの こうげきりょくが さがった！</span>`);
  } else if (e.type.ultimateEffect === 'defDown') {
    let ultHitCount = 0;
    guardedSurvivors.forEach(t => {
      if (!rollUltDebuff()) { log(`${escapeHtml(t.name)} には きかなかった！`); return; }
      ultHitCount++;
      const mergedEnemyUltDefDown = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(t.defBuffMult, t.defBuffTurns, (e.type.debuffDefMult as number) || 1.4, (e.type.debuffTurns as number) || 2) : { mult: (e.type.debuffDefMult as number) || 1.4, turns: (e.type.debuffTurns as number) || 2 };
      t.defBuffMult  = mergedEnemyUltDefDown.mult;
      t.defBuffTurns = mergedEnemyUltDefDown.turns;
      // loop27: 追加効果が当たった対象に輪が無く、誰に付いたか見えなかった
      if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(findModelFor(t), bossElement2, 'debuff');
    });
    if (ultHitCount > 0) log(`<span style="color:var(--dark);">パーティの ぼうぎょりょくが さがった！</span>`);
  } else if (e.type.ultimateEffect === 'spdDown') {
    let ultHitCount = 0;
    guardedSurvivors.forEach(t => {
      if (!rollUltDebuff()) { log(`${escapeHtml(t.name)} には きかなかった！`); return; }
      ultHitCount++;
      const mergedEnemyUltSpdDown = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(t.spdBuffMult, t.spdBuffTurns, (e.type.debuffSpdMult as number) || 0.6, (e.type.debuffTurns as number) || 2) : { mult: (e.type.debuffSpdMult as number) || 0.6, turns: (e.type.debuffTurns as number) || 2 };
      t.spdBuffMult  = mergedEnemyUltSpdDown.mult;
      t.spdBuffTurns = mergedEnemyUltSpdDown.turns;
      // loop27: 追加効果が当たった対象に輪が無く、誰に付いたか見えなかった
      if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(findModelFor(t), bossElement2, 'debuff');
    });
    if (ultHitCount > 0) log(`<span style="color:var(--dark);">パーティの すばやさが さがった！</span>`);
  } else if (e.type.ultimateEffect === 'poison' || e.type.ultimateEffect === 'burn') {
    // 2026/09/08 追加: 継続ダメージ(毒/やけど)状態。ラウンド終了時に
    // finishRoundBookkeeping() 側で最大HPの一定割合を毎ターン削る。
    const isBurn = e.type.ultimateEffect === 'burn';
    const label  = (e.type.dotLabel as string) || (isBurn ? 'やけど' : 'どく');
    let ultHitCount = 0;
    guardedSurvivors.forEach(t => {
      if (!rollUltDebuff()) { log(`${escapeHtml(t.name)} には きかなかった！`); return; }
      ultHitCount++;
      t.dotTurns       = (e.type.dotTurns as number) || 3;
      t.dotPctPerTurn  = (e.type.dotPctPerTurn as number) || 0.06;
      t.dotLabel       = label;
      t.dotColorVar    = isBurn ? '--red' : '--defend';
      // loop27: 追加効果が当たった対象に輪が無く、誰に付いたか見えなかった
      if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(findModelFor(t), bossElement2, 'debuff');
    });
    if (ultHitCount > 0) log(`<span style="color:var(${isBurn ? '--red' : '--defend'});">パーティが 「${label}」状態になった！</span>`);
  } else if (e.type.ultimateEffect === 'doubleStrike') {
    // 2026/09/08 追加: 大バサミで二段構えの追撃。1発ずつは軽めだが着実に削る。
    if (survivors.length > 0) {
      log(`<span style="color:var(--red);">たたみかける ふりきり追撃！</span>`);
      let followHitIndex = 0;
      for (const target of survivors) {
        if (target.hp <= 0) continue;
        const followIdx = followHitIndex++;
        const targetModel = findModelFor(target);
        // 2026/12/02(タスクC): 追撃も ENEMY_ATK_MULT(0.75倍)でまとめて調整する。
        const enemyAtkMult = ((typeof window.ENEMY_ATK_MULT === 'number') ? window.ENEMY_ATK_MULT : 0.75) * ((typeof enemyStageAtkMultFor === 'function') ? enemyStageAtkMultFor(e) : 1);
        let followDmg = Math.max(1, Math.round((e.type.atk || 5) * enemyAtkMult * 0.45 * (0.9 + Math.random() * 0.3)));
        // 2026/12/03 追加(バグ修正の弾・B4): おこりの敵はこうげき力が上がる(既定1.3倍)。追撃も同じ。
        if ((e.angerTurns || 0) > 0) followDmg = Math.round(followDmg * (e.angerAtkMult ?? 1.3));
        // 2026/12/03 修正(第1周QA): 追撃にも本撃と同じ倍率を入れる(攻撃デバフ・自己攻撃バフ・第2形態×1.25)。
        // 前はおこりだけで、デバフ中のボスの追撃が本撃より強く出ていた。
        if ((e.atkDebuffTurns || 0) > 0) followDmg = Math.round(followDmg * (e.atkDebuffMult ?? 1));
        if ((e.atkBuffTurns || 0) > 0) followDmg = Math.round(followDmg * (e.atkBuffMult ?? 1));
        if (e.isPhase2 && e.type.phase2MoveName) followDmg = Math.round(followDmg * 1.25);
        // 2026/12/02 追加(技ログ): 追撃の軽減分を控える。OFFでも計算はしない。
        let followMitigatedByDefend = 0;
        let followMitigatedByDefBuff = 0;
        if (target.defending) {
          const before = followDmg;
          followDmg = Math.max(1, Math.round(followDmg * defReduction));
          followMitigatedByDefend = before - followDmg;
        }
        if ((target.defBuffTurns ?? 0) > 0) {
          const before = followDmg;
          followDmg = Math.round(followDmg * (target.defBuffMult ?? 1));
          followMitigatedByDefBuff = Math.max(0, before - followDmg);
        }
        // 2026/12/06 追加(宝箱見直し Phase 3): 追撃にもハサミの勲章 (挑発中の軽減) を入れる (本撃と同じ)
        if (typeof getSignatureTauntDamageMult === 'function') {
          const medalMult = getSignatureTauntDamageMult(target);
          if (medalMult < 1) followDmg = Math.max(1, Math.round(followDmg * medalMult));
        }
        // 2026/12/03 修正(第1周QA): 追撃にも★5服のガードを入れる(本撃と同じ)。
        let followClothesGuard = false;
        let followMitigatedByClothes = 0;
        if (target.equips && target.equips['服'] && target.equips['服'].rarity === 5
            && Math.random() < ((typeof window.STAR5_PART_PROC_CHANCE === 'number') ? window.STAR5_PART_PROC_CHANCE : 0.35)) {
          const before = followDmg;
          followDmg = Math.max(1, Math.round(followDmg * 0.5));
          followClothesGuard = true;
          followMitigatedByClothes = before - followDmg;
        }
        if (typeof window !== 'undefined' && typeof window.skillLogMitigation === 'function') {
          if (followMitigatedByDefend > 0) window.skillLogMitigation(target.name, followMitigatedByDefend, 'ぼうぎょ');
          if (followMitigatedByDefBuff > 0) window.skillLogMitigation(target.name, followMitigatedByDefBuff, '防御バフ');
          if (followMitigatedByClothes > 0) window.skillLogMitigation(target.name, followMitigatedByClothes, '★5服');
        }
        if (followClothesGuard) log(`<span style="color:var(--gold);">✦ ${escapeHtml(target.name)}の 服が光った！ ダメージを おさえた！</span>`);
        target.hp = Math.max(0, target.hp - followDmg);
        totalDmg += followDmg;
        // 2026/12/02 追加(技ログ): 追撃は logDamage を通らないので、ここで技ごとに数える。OFFなら何もしない。
        if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') window.skillLogRecordHit(e.type.name, target.name, followDmg, { skill: moveName + '（追撃）' });
        // 2026/12/11 修正(音の仕上げ): 追撃の波は60ms間隔で全員に当たるため、打撃音は1人目だけ鳴らす
        if (typeof window.triggerHitReaction === 'function') window.triggerHitReaction(targetModel, { element: bossElement2, muteSe: followIdx > 0, sourceMesh: mesh });
        if (typeof window.showDamagePopup === 'function') window.showDamagePopup(followDmg, false, false, 'ally', false, targetModel, true, '', target.name, target.hp <= 0);
        if (target.hp <= 0) {
          log(`${escapeHtml(target.name)} は たおれた！`);
          if (typeof window.triggerFaintEffect === 'function') window.triggerFaintEffect(targetModel);
        } else {
          // 2026/12/10 修正(QA回帰確認): 追撃は別の1撃なので、本撃と同じく
          // 装備反撃も判定する(とげの反撃だけ入っていて装備反撃が漏れていた)
          if (typeof window.maybeEquipCounterAttack === 'function') window.maybeEquipCounterAttack(target, e);
          // 2026/12/11 追加(キャラ強さ調整): 反撃の構え (追撃も別の1撃なので判定する)
          if (typeof window.maybeCounterStanceAttack === 'function') window.maybeCounterStanceAttack(target, e, ultCounterActionId);
          if (typeof window.maybeUrchinThornCounterOnAllyHit === 'function') {
            // 2026/12/10 追加(うに大王のとげの反撃): 必殺技の追撃は別の1撃なので、ここでも発動する
            window.maybeUrchinThornCounterOnAllyHit(target, e);
          }
        }
        await wait(60);
      }
    }
  } else if (e.type.ultimateEffect === 'bind') {
    // 2026/09/08 追加: 根っこに絡めとり、生存者の中から1体をランダムで拘束(次の行動を封じる)
    // 2026/12/10 変更(阻害の確率化): 拘束は選ばれた1体への40%判定(確率標準B) (以前は確定)。
    if (guardedSurvivors.length > 0) {
      const boundTarget = guardedSurvivors[Math.floor(Math.random() * guardedSurvivors.length)]!;
      const bindHit = (typeof window.rollUltimateBind === 'function') ? window.rollUltimateBind() : Math.random() < 0.4;
      if (bindHit) {
        boundTarget.bound = true;
        if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(findModelFor(boundTarget), bossElement2, 'debuff');
        log(`<span style="color:var(--dark);">${escapeHtml(boundTarget.name)} は 根っこに からみつかれて 動けない！</span>`);
      } else {
        log(`${escapeHtml(boundTarget.name)} には きかなかった！`);
      }
    }
  } else if (e.type.ultimateEffect === 'sleep') {
    // 2026/09/08 追加: 全員に眠気(各自確率で1ターン行動不能)
    const sleepChance = (e.type.sleepChance as number) || 0.28;
    const sleepers = guardedSurvivors.filter(() => Math.random() < sleepChance);
    sleepers.forEach(t => {
      t.bound = true;
      if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(findModelFor(t), bossElement2, 'debuff');
    });
    if (sleepers.length > 0) {
      log(`<span style="color:var(--dark);">${sleepers.map(t => t.name).join('、')} は ねむけに おそわれた！</span>`);
    }
  } else if (e.type.ultimateEffect === 'lifesteal') {
    // 2026/09/08 追加: 与えたダメージの一部を自分のHPに変換して回復
    const stealPct = (e.type.lifestealPct as number) || 0.5;
    const healAmt = Math.max(1, Math.round(totalDmg * stealPct));
    const hpBeforeHeal = e.hp;
    e.hp = Math.min(e.maxHp, e.hp + healAmt);
    // 2026/12/08 修正(夜間監査): HP上限で削られた分を除き、実際に回復した分を表示する
    const actualHeal = e.hp - hpBeforeHeal;
    updateHpBar();
    // loop27: 吸収回復の数字・光が無かった(味方必殺の吸収は数字が出る)
    if (actualHeal > 0 && mesh && typeof window.spawnHealEffect === 'function') window.spawnHealEffect(mesh, { color: 0xc89bff });
    if (actualHeal > 0 && typeof window.showDamagePopup === 'function') window.showDamagePopup(actualHeal, false, true, 'enemy', false, mesh);
    if (actualHeal > 0) log(`<span style="color:var(--defend);">${e.type.name} は 力を吸いとり ${actualHeal} かいふくした！</span>`);
    else log(`<span style="color:var(--defend);">${e.type.name} は 力を吸いとったが、HPは まんたんだ！</span>`);
  } else if (e.type.ultimateEffect === 'trueDamage') {
    if (survivors.length > 0) log(`<span style="color:var(--dark);">ぼうぎょを ものともせず、力づくで 押しつぶした！</span>`);
  } else if (e.type.ultimateEffect === 'guardUp') {
    // 2026/09/08 追加: 自身のぼうぎょりょくを一時的に上げる(被ダメージ軽減)
    const mergedEnemyGuardUp = (typeof mergeSharedBuffMultState === 'function') ? mergeSharedBuffMultState(e.defBuffMult, e.defBuffTurns, (e.type.selfDefBuffMult as number) || 0.6, (e.type.selfBuffTurns as number) || 3) : { mult: (e.type.selfDefBuffMult as number) || 0.6, turns: (e.type.selfBuffTurns as number) || 3 };
    e.defBuffMult  = mergedEnemyGuardUp.mult;
    e.defBuffTurns = mergedEnemyGuardUp.turns;
    if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(mesh, bossElement2, 'buff');
    updateHpBar(); // 2026/10/08 追加: 敵バッジ(DEF↑)を即反映
    log(`<span style="color:var(--blue);">${e.type.name} は 大盾を構え、ぼうぎょりょくが 上がった！</span>`);
  } else if (e.type.ultimateEffect === 'selfBuff') {
    // 2026/09/08 追加: 自身のこうげきりょくを一時的に上げる
    const mergedEnemySelfBuff = (typeof mergeBuffMultState === 'function') ? mergeBuffMultState(e.atkBuffMult, e.atkBuffTurns, (e.type.selfAtkBuffMult as number) || 1.35, (e.type.selfBuffTurns as number) || 2, 'higher') : { mult: (e.type.selfAtkBuffMult as number) || 1.35, turns: (e.type.selfBuffTurns as number) || 2 };
    e.atkBuffMult  = mergedEnemySelfBuff.mult;
    e.atkBuffTurns = mergedEnemySelfBuff.turns;
    if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(mesh, bossElement2, 'buff');
    updateHpBar(); // 2026/10/08 追加: 敵バッジ(ATK↑)を即反映
    log(`<span style="color:var(--red);">${e.type.name} は 閃光を まとい、こうげきりょくが 上がった！</span>`);
  } else if (e.type.ultimateEffect === 'dispel') {
    // 2026/09/08 追加: パーティにかかっている強化効果をすべて打ち消す
    // 2026/12/10 変更(阻害の確率化): 強化打ち消しも対象ごとに50%で判定する。
    let dispelled = false;
    survivors.forEach(t => {
      if (!rollUltDebuff()) { log(`${escapeHtml(t.name)} には きかなかった！`); return; }
      // 2026/12/16 修正(判断待ち対応): 打ち消しは強化方向だけを消す。
      // 防御は倍率1未満・すばやさは1超が強化で、デバフ方向は残す。
      const hadUltBuff = (t.atkBuffTurns || 0) > 0
        || ((t.defBuffTurns || 0) > 0 && (t.defBuffMult ?? 1) < 1)
        || ((t.spdBuffTurns || 0) > 0 && (t.spdBuffMult ?? 1) > 1)
        || (t.critBuffTurns || 0) > 0;
      if (hadUltBuff) dispelled = true;
      if (hadUltBuff && typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(findModelFor(t), bossElement2, 'debuff');
      t.atkBuffTurns = 0; t.atkBuffMult = 1;
      if ((t.defBuffMult ?? 1) < 1) { t.defBuffTurns = 0; t.defBuffMult = 1; }
      if ((t.spdBuffMult ?? 1) > 1) { t.spdBuffTurns = 0; t.spdBuffMult = 1; }
      t.critBuffTurns = 0; t.critBuffPct = 0; t.sakuramochiBuffTurns = 0;
    });
    if (dispelled) log(`<span style="color:var(--dark);">パーティの 強化効果が 打ち消された…</span>`);
  } else if (isOnigiriUltimate && e.type.stunOnSurvive) {
    if (survivors.length > 0) {
      log(`<span style="color:var(--gold);">${e.type.name}「おれの ひっさつわざを たえるだと！！？？」</span>`);
      e.stunTurns = (e.stunTurns || 0) + 1;
    }
  }

  // 2026/12/03 追加(da): 必殺技の追加効果(こんらん・おこり)。既存の ultimateEffect とは
  // 別枠で、対応するボスだけが確率で付与する。生存している味方が対象。
  const confuseChance = (e.type.ultimateConfuseChance as number) || 0;
  if (confuseChance > 0 && survivors.length > 0) {
    // 2026/12/09 追加(星5は最強格): 状態異常無効の星5装備は必殺技のこんらんもはね返す
    const confused = guardedSurvivors.filter(() => Math.random() < confuseChance);
    confused.forEach(t => {
      t.confuseTurns = (e.type.ultimateConfuseTurns as number) || 2;
      if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(findModelFor(t), bossElement2, 'debuff');
    });
    if (confused.length > 0) log(`<span style="color:var(--purple);">${confused.map(t => t.name).join('、')} は こんらんした！</span>`);
  }
  const angerChance = (e.type.ultimateAngerChance as number) || 0;
  if (angerChance > 0 && survivors.length > 0) {
    const angered = survivors.filter(() => Math.random() < angerChance);
    angered.forEach(t => {
      t.angerTurns = (e.type.ultimateAngerTurns as number) || 2; t.angerAtkMult = 1.3;
      if (typeof window.spawnSupportSkillEffect === 'function') window.spawnSupportSkillEffect(findModelFor(t), bossElement2, 'debuff');
    });
    if (angered.length > 0) log(`<span style="color:var(--red);">${angered.map(t => t.name).join('、')} は おこった！ こうげきりょくが 上がった！</span>`);
  }

  updateAllyHpList();
  if (typeof window.showAreaDamageSummary === 'function') {
    window.showAreaDamageSummary(totalDmg, targets.length);
  }
  log(`パーティ 全員に ごうけい ${totalDmg} の ダメージ！`);

  const perTargetWaitMs = 70 * targets.length;
  const remainingMotionMs = Math.max(0, (ultimateTotalMs - ultimateStrikeMs) - perTargetWaitMs);
  await wait(700 + remainingMotionMs);
  battleActionVariant = 'default';
  battleCameraActionLocked = false;
}

/** ラウンド終了後の共通後処理 (勝敗判定・デバフのターン経過・次ラウンドへ) */
function finishRoundBookkeeping(): void {
  if (!battleState) return;
  if (arenaBattleHalted && isArenaBattle()) return; // 結果確定後は次ラウンドへ進めない
  // 2026/12/09 追加(星5は最強格): 復活効果 (再生のマント) は全滅判定の前に適用する
  // 2026/12/16 追加: 食中毒の3ターン切れゲームオーバーは装備復活でも覆らない
  if (!(battleState as any).foodPoisonGameOver && typeof window.applyEquipReviveOnce === 'function') window.applyEquipReviveOnce();
  const stillAlive = (typeof window.getPlayerFighters === 'function')
    ? window.getPlayerFighters().some((f: Fighter) => f.hp > 0) : true;
  if (!stillAlive) {
    if (gameOverReturnTimeout !== null) return; // 全滅・リタイアの帰還確定後は没収を重ねない
    // 2026/12/08 追加(フェーズ5): アリーナの敗北はコインを落とさず、結果記録へ回す
    try {
      const foesNow: any[] = (battleState && Array.isArray((battleState as any).enemies)) ? (battleState as any).enemies : [];
      if (foesNow.some((en: any) => en && en.isArenaBattle) && typeof (window as any).onArenaBattleDefeat === 'function') {
        (window as any).onArenaBattleDefeat();
        return;
      }
    } catch (err) { /* アリーナ処理の失敗で通常の全滅処理を止めない */ }
    // 2026/12/09 追加(ボスラッシュ20連戦): 連戦の全滅は出身ステージの計測に混ぜない
    {
      const foesWipe: any[] = (battleState && Array.isArray((battleState as any).enemies)) ? (battleState as any).enemies : [];
      if (!foesWipe.some((en: any) => en && en.isBossRush)) reportStageTelemetry('wipe');
    }
    // 2026/10/07 修正: GAME OVER シネマティック演出
    // 2026/12/16 変更(絶望度): 戦闘BGMを止めて静寂の中で暗転させ、文字の
    // 着地の震えは「画面のゆれ」設定に連動させる。島へ戻ると島BGMが再開する。
    // 通常・ボス・トレーナー・イベント・試練・無限の島・ボスラッシュ・海上・
    // 食中毒3ターン切れは全てこの経路を通る(アリーナ敗北は結果記録へ分岐)。
    // 2026/12/25 修正(周V): 全滅確定時点で敵・ゲストの途中モーションと
    // 常駐表示(ため光・構え盾・状態表示)を決着戻しで待機へ戻す。
    // ひんしの味方は倒れた姿勢(演出中はその続き)を維持する。
    if (typeof (window as any).settleBattleEndPoses === 'function') (window as any).settleBattleEndPoses(true);
    if (typeof window.stopBgm === 'function') window.stopBgm();
    const gameOverEl = document.getElementById('game-over-overlay');
    if (gameOverEl) {
      const shakeScale = (typeof window.getScreenShakeScale === 'function') ? window.getScreenShakeScale() : 1;
      gameOverEl.style.setProperty('--game-over-shake', String(shakeScale));
      const descEl = gameOverEl.querySelector('.game-over-desc');
      if (descEl) {
        descEl.textContent = (battleState as any).foodPoisonGameOver
          ? '食中毒に たおれてしまった……'
          : 'みんな たおれてしまった……';
      }
      gameOverEl.classList.add('show');
    }
    if (typeof window.triggerCameraShake === 'function') window.triggerCameraShake(0.14);
    if (typeof window.SFX !== 'undefined' && typeof window.SFX.gameOver === 'function') {
      window.SFX.gameOver();
    } else if (typeof window.SFX !== 'undefined' && typeof window.SFX.wipe === 'function') {
      window.SFX.wipe();
    }
    // 2026/12/08 追加(音): トレーナーに負けたときはトレーナーの勝利の声
    // 2026/12/10 変更(音): 声の性別をトレーナーの性別に合わせる(女の子=「まだまだ、未熟ということか…」、男の子=「やった！」「へへん、どうだ！」)
    try {
      const foes: any[] = (battleState && Array.isArray((battleState as any).enemies)) ? (battleState as any).enemies : [];
      const trainer = foes.find((en: any) => en && en.isTrainerBattle);
      if (trainer && typeof window.SFX !== 'undefined' && typeof window.SFX.voice === 'function') {
        window.SFX.voice(trainerWinVoiceName(trainer));
      }
    } catch (err) { /* 声は失敗しても無視 */ }
    const penaltyRatio = typeof window.WIPE_PENALTY_COIN_RATIO === 'number' ? window.WIPE_PENALTY_COIN_RATIO : 0.2;
    const currentCoins = typeof window.coins === 'number' ? window.coins : 0;
    // 2026/12/09 追加(非常食の借金制): 所持金がマイナス(ツケ中)のときにそのまま計算すると
    // lostCoins が負数になり、引くことで借金が消えてしまう。ペナルティは所持金が正のときだけ。
    const lostCoins = currentCoins > 0 ? Math.min(currentCoins, Math.round(currentCoins * penaltyRatio)) : 0;
    if (typeof window.coins === 'number') window.coins -= lostCoins;
    if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
    setActionButtons(false);
    // loop43: ゲームオーバーの表示だけ実時間で、縦持ち・タブ
    // 非表示の裏で島へ戻り、画面も帰還トーストも見えずに消費されていた
    // (アリーナ敗北loop33・協力終了loop27は保留済みの非対称)。
    // 横向き・表示中の時間だけで数える。
    // 2026/12/16 変更(絶望度): 表示2400→3600ms。暗転0.55秒→文字着地1.95秒→
    // 説明文2.35秒→締めの和音(2.65秒〜)の余韻まで見せてから島へ戻る。
    // ペナルティ・復活・島へ戻る流れ自体は不変。
    const gameOverSeq = ++gameOverReturnSeq;
    gameOverReturnTimeout = portraitHeldTimeout(() => {
      if (gameOverSeq !== gameOverReturnSeq) return;
      gameOverReturnTimeout = null;
      // 2026/12/02 追加(技ログ): 負けを控えてから戦闘を終える。OFFなら何もしない。
      if (typeof window !== 'undefined' && typeof window.skillLogSetOutcome === 'function') window.skillLogSetOutcome('lose');
      // 2026/12/06 追加: 海上戦闘中の全滅は、島へ戻る前に航行を畳む (対象外では何もしない)
      if (typeof window !== 'undefined' && typeof (window as any).onSeaBattleWipe === 'function') (window as any).onSeaBattleWipe();
      // 2026/12/09 追加(ボスラッシュ20連戦): 全滅したら挑戦を終えて記録を残す (対象外では何もしない)
      if (typeof window !== 'undefined' && typeof (window as any).onBossRushWipe === 'function') (window as any).onBossRushWipe();
      // 2026/12/10 追加(無限の島): 全滅したら挑戦を終えて記録を残す (対象外では何もしない)
      if (typeof window !== 'undefined' && typeof (window as any).onInfiniteWipe === 'function') (window as any).onInfiniteWipe();

      endBattle();
      hideGameOverOverlay(false); // 島へ戻る演出なので、ゆっくりフェードアウトさせる
      if (typeof window.openIslandOverlay === 'function') window.openIslandOverlay();
      if (typeof window.showToast === 'function') {
        window.showToast(lostCoins > 0 ? '島のベッドで 目を覚ました……（コインを落としてしまった）' : '島のベッドで 目を覚ました……');
      }
    }, 3600);
    return;
  }

  // 味方にかかった攻撃力低下のターン経過
  if (typeof window.getAllFighters === 'function') {
    window.getAllFighters().forEach((f: Fighter) => {
      if ((f as any).coconutTaken) return; // 離脱中は状態の残りターンを止める
      if ((f.atkDebuffTurns || 0) > 0) {
        f.atkDebuffTurns = (f.atkDebuffTurns || 0) - 1;
        if (f.atkDebuffTurns <= 0) f.atkDebuffMult = 1;
      }
    });
  }
  // 2026/09/08 追加: 味方にかかった毒/やけど(継続ダメージ)のターン経過。
  // 最大HPの一定割合を毎ターン削り、0以下にはしない(戦闘不能はふつうの攻撃に任せる)。
  if (typeof window.getAllFighters === 'function') {
    window.getAllFighters().forEach((f: Fighter) => {
      // 2026/12/04 追加(eb): 腐敗(仮死状態)の間は継続ダメージも受けない(ターンの経過も止まる)。
      if ((f as any).rotting) return;
      // 2026/12/25 修正(周AU): ココナッツ化で離脱中も継続ダメージと残りターンを
      // 止める(攻撃ダウン・バフ側の凍結とそろえる。殻を倒すと傷つかず戻る仕様のため、
      // 離脱中にどくで削れて戻るのは表示・仕様と食い違っていた)。
      if ((f as any).coconutTaken) return;
      if ((f.dotTurns || 0) > 0 && f.hp > 0) {
        const dotDmg = Math.max(1, Math.round(f.maxHp * (f.dotPctPerTurn || 0.06)));
        const hpBeforeDot = f.hp;
        f.hp = Math.max(1, f.hp - dotDmg);
        // 2026/12/08 修正(夜間監査): HPは1で止まるため、実際に減った分を表示する
        const actualDotDmg = hpBeforeDot - f.hp;
        // 2026/12/02 追加(技ログ): 味方の継続ダメージを数える。OFFなら何もしない。
        if (typeof window !== 'undefined' && typeof window.skillLogDotDamage === 'function') window.skillLogDotDamage(f.name, actualDotDmg, f.dotLabel || 'どく', false);
        // HP1で止まって減らなかったときは「0のダメージ」と出さず、耐えている文にする
        if (actualDotDmg > 0) log(`<span style="color:var(${f.dotColorVar || '--defend'});">${escapeHtml(f.name)} は 「${f.dotLabel || 'どく'}」で ${actualDotDmg} のダメージを うけた！</span>`);
        else log(`<span style="color:var(${f.dotColorVar || '--defend'});">${escapeHtml(f.name)} は 「${f.dotLabel || 'どく'}」に たえている！</span>`);
        // 2026/12/16 修正(モーション点検): 味方側だけ数字が出ていなかった。
        // 敵側の継続ダメージと対称に、実際に減った分の数字を出す(数値は不変)。
        if (actualDotDmg > 0 && typeof window.showDamagePopup === 'function') {
          const dotMesh = (typeof window.findModelFor === 'function') ? window.findModelFor(f) : null;
          window.showDamagePopup(actualDotDmg, false, false, 'ally', false, dotMesh);
        }
        f.dotTurns = (f.dotTurns || 0) - 1;
        if (f.dotTurns <= 0) { f.dotPctPerTurn = 0; f.dotLabel = undefined; }
      }
    });
    updateAllyHpList();
  }
  // 2026/12/06 追加(装備拡充): 効果つき装備の継続回復 (うるおいの首飾り) を
  // 継続ダメージの直後に適用する。対戦 (PvP) は別系統なのでここは通らない。
  if (typeof window.applyEquipRegenTick === 'function') window.applyEquipRegenTick();
  // 敵にかかった攻撃力低下のターン経過
  battleState.enemies.forEach((e: BattleEnemy) => {
    if ((e.atkDebuffTurns || 0) > 0) {
      e.atkDebuffTurns = (e.atkDebuffTurns || 0) - 1;
      if (e.atkDebuffTurns <= 0) e.atkDebuffMult = 1;
    }
  });
  // 2026/12/03 追加(da): 敵にかかったこんらん・おこり・にらみのターン経過
  battleState.enemies.forEach((e: BattleEnemy) => {
    if ((e.confuseTurns || 0) > 0) e.confuseTurns = (e.confuseTurns || 0) - 1;
    if ((e.angerTurns || 0) > 0) {
      e.angerTurns = (e.angerTurns || 0) - 1;
      if (e.angerTurns <= 0) e.angerAtkMult = 1.3;
    }
    if ((e.glareTurns || 0) > 0) e.glareTurns = (e.glareTurns || 0) - 1;
  });
  // 2026/09/08 追加: 敵にかかった毒/やけど(仲間になったボスの必殺技由来)のターン経過
  // 2026/12/04 修正(全面点検): 実配列をそのまま forEach すると、毒で倒れた敵の除去(splice)で
  // 次の敵の継続ダメージがそのラウンドだけ飛んでいた。複製した配列を回す。
  battleState.enemies.slice().forEach((e: BattleEnemy) => {
    if ((e.dotTurns || 0) > 0 && e.hp > 0) {
      const dotDmg = Math.max(1, Math.round(e.maxHp * (e.dotPctPerTurn || 0.06)));
      const hpBeforeDot = e.hp;
      e.hp = Math.max(0, e.hp - dotDmg);
      const actualDotDmg = hpBeforeDot - e.hp;
      // 2026/12/02 追加(技ログ): 敵への継続ダメージを数える。OFFなら何もしない。
      if (typeof window !== 'undefined' && typeof window.skillLogDotDamage === 'function') window.skillLogDotDamage(e.type.name, actualDotDmg, e.dotLabel || 'どく', true);
      log(`<span style="color:var(${e.dotColorVar || '--defend'});">${e.type.name} は 「${e.dotLabel || 'どく'}」で ${actualDotDmg} のダメージを うけた！</span>`);
      // 2026/12/11 追加(とどめのダメージ数字): 継続ダメージはログだけで数字が出ていなかった。
      // 数字を出し、とどめ(HP≤0)のときは撃破演出の間も読める保持表示にする。
      if (actualDotDmg > 0 && typeof window.showDamagePopup === 'function') {
        const dotMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(e) : null;
        window.showDamagePopup(actualDotDmg, false, false, 'enemy', false, dotMesh, false, '', '', e.hp <= 0);
      }
      e.dotTurns = (e.dotTurns || 0) - 1;
      if (e.dotTurns <= 0) { e.dotPctPerTurn = 0; e.dotLabel = undefined; }
      if (e.hp <= 0) {
        if (typeof window.maybeTriggerBossPhase2 === 'function') window.maybeTriggerBossPhase2(e);
        if (e.hp <= 0) handleEnemyDefeated(e);
      }
    }
  });
  updateHpBar();

  // 2026/09/08 追加: 敵自身にかかった自己強化(guardUp/selfBuff)のターン経過
  battleState.enemies.forEach((e: BattleEnemy) => {
    if ((e.atkBuffTurns || 0) > 0) {
      e.atkBuffTurns = (e.atkBuffTurns || 0) - 1;
      if (e.atkBuffTurns <= 0) e.atkBuffMult = 1;
    }
    if ((e.defBuffTurns || 0) > 0) {
      e.defBuffTurns = (e.defBuffTurns || 0) - 1;
      if (e.defBuffTurns <= 0) e.defBuffMult = 1;
    }
    // 2026/12/03 修正(小バグB9): 敵のすばやさ・会心バフのターンが減っていなかった。
    // 味方側には同じ減算があるのに、敵側のブロックにだけ無かった(潜在バグ)。
    if ((e.spdBuffTurns || 0) > 0) {
      e.spdBuffTurns = (e.spdBuffTurns || 0) - 1;
      if (e.spdBuffTurns <= 0) e.spdBuffMult = 1;
    }
    if ((e.critBuffTurns || 0) > 0) {
      e.critBuffTurns = (e.critBuffTurns || 0) - 1;
      if (e.critBuffTurns <= 0) e.critBuffPct = 0;
    }
    // 2026/12/08 追加(アリーナ作り直しC): 敵の挑発(アリーナ敵のtaunt技)のターン経過
    if (((e as any).tauntTurns || 0) > 0) {
      (e as any).tauntTurns = ((e as any).tauntTurns || 0) - 1;
    }
    // 2026/12/11 追加(キャラ強さ調整): アリーナ敵の反撃の構え・かばうのターン経過
    if (((e as any).counterStanceTurns || 0) > 0) (e as any).counterStanceTurns = ((e as any).counterStanceTurns || 0) - 1;
    (e as any).counterUsedThisRound = false;
    if (((e as any).coverTurns || 0) > 0) (e as any).coverTurns = ((e as any).coverTurns || 0) - 1;
    if (e.hp <= 0) (e as any).chargingSkill = null;
  });

  // 2026/08/14 追加: 味方にかかった全体バフのターン経過
  if (typeof window.getAllFighters === 'function') {
    window.getAllFighters().forEach((f: Fighter) => {
      if ((f as any).coconutTaken) return; // 離脱中はバフ・状態異常の残りターンを止める
      if ((f.atkBuffTurns || 0) > 0) {
        f.atkBuffTurns = (f.atkBuffTurns || 0) - 1;
        if (f.atkBuffTurns <= 0) f.atkBuffMult = 1;
      }
      if ((f.defBuffTurns || 0) > 0) {
        f.defBuffTurns = (f.defBuffTurns || 0) - 1;
        if (f.defBuffTurns <= 0) f.defBuffMult = 1;
      }
      if ((f.spdBuffTurns || 0) > 0) {
        f.spdBuffTurns = (f.spdBuffTurns || 0) - 1;
        if (f.spdBuffTurns <= 0) f.spdBuffMult = 1;
      }
      if ((f.critBuffTurns || 0) > 0) {
        f.critBuffTurns = (f.critBuffTurns || 0) - 1;
        if (f.critBuffTurns <= 0) f.critBuffPct = 0;
      }
      if ((f.sakuramochiBuffTurns || 0) > 0) {
        f.sakuramochiBuffTurns = (f.sakuramochiBuffTurns || 0) - 1;
      }
      // 2026/09/13 追加: 挑発(ヘイト獲得)状態のターン経過
      if ((f.tauntTurns || 0) > 0) {
        f.tauntTurns = (f.tauntTurns || 0) - 1;
      }
      // 2026/12/03 追加(da): こんらん・おこりのターン経過
      if ((f.confuseTurns || 0) > 0) {
        f.confuseTurns = (f.confuseTurns || 0) - 1;
      }
      if ((f.angerTurns || 0) > 0) {
        f.angerTurns = (f.angerTurns || 0) - 1;
        if (f.angerTurns <= 0) f.angerAtkMult = 1.3;
      }
      // 2026/12/11 追加(キャラ強さ調整): 反撃の構え・かばうのターン経過。
      // かばう無しの反撃の「1ラウンド1回」はラウンド終了で戻す。ため攻撃は倒れたら消滅する。
      if ((f.counterStanceTurns || 0) > 0) {
        f.counterStanceTurns = (f.counterStanceTurns || 0) - 1;
      }
      f.counterUsedThisRound = false;
      if ((f.coverTurns || 0) > 0) {
        f.coverTurns = (f.coverTurns || 0) - 1;
      }
      if (f.hp <= 0 && f.chargingSkill) {
        f.chargingSkill = null; f.chargeTargetRef = null;
      }
    });
  }

  // 2026/10/08 修正(「ATK/DEFの表示が1段階遅い」): 上のターン経過(バフ/デバフの残りターンを減らす処理)は、
  // このラウンドで最後に画面を更新したupdateHpBar()/updateAllyHpList()より「後」に走っていたため、
  // 実際の残りターンは2なのにバッジは3のまま、切れた後もバッジだけ次の更新まで残る、という遅れが出ていた。
  // 減らし終わったここで画面を描き直す。
  updateAllyHpList();
  updateHpBar();

  const enemiesStillAlive = battleState.enemies.some((e: BattleEnemy) => e.hp > 0);
  if (!enemiesStillAlive) return;

  // ココナッツ化の再使用待ちは、味方が戻ったラウンドを数えず、その後4ラウンド待つ。
  battleState.enemies.forEach((e: BattleEnemy) => {
    if ((e as any).coconutTakeoverCooldownFresh) {
      (e as any).coconutTakeoverCooldownFresh = false;
    } else if (((e as any).coconutTakeoverCooldownRounds || 0) > 0) {
      (e as any).coconutTakeoverCooldownRounds = ((e as any).coconutTakeoverCooldownRounds || 0) - 1;
    }
  });


  // 2026/12/16 追加(ユーザー決定): 食中毒中は3ターン以内に勝てなければ
  // ゲームオーバー。勝利(敵全滅)は上の return で先に成立する。にげる成功・
  // リタイアは戦闘終了でここへ来ないため逃げ道として残る。
  if (isFoodPoisonBattleActive()) {
    battleState.foodPoisonRoundsLeft = (battleState.foodPoisonRoundsLeft || 1) - 1;
    if (battleState.foodPoisonRoundsLeft <= 0) {
      battleState.foodPoisonRoundsLeft = null;
      (battleState as any).foodPoisonGameOver = true;
      syncFoodPoisonBattleBadge();
      log('<span style="color:var(--red); font-weight:bold;">食中毒が 限界を こえた……！ 3ターン以内に 勝てなかったため ゲームオーバー！</span>');
      // 2026/12/24 修正(周R): HPを0にするのは本来のパーティ
      // (getPlayerFighters)だけのまま、倒れる演出はゲスト(タケオ/桜餅)を
      // 含む参加味方全員(getAllFighters)に揃える。ゲストだけ立ったまま
      // 暗転していた。ゲストのHP・全滅判定・ペナルティは変えない
      // (ゲストは戦闘終了で外れ、次戦で作り直される)。
      const playerFighters: Fighter[] = (typeof window.getPlayerFighters === 'function')
        ? window.getPlayerFighters() : [];
      const allFighters: Fighter[] = (typeof window.getAllFighters === 'function')
        ? window.getAllFighters() : playerFighters;
      const wasAliveByFighter = new Map<Fighter, boolean>();
      allFighters.forEach((f: Fighter) => { wasAliveByFighter.set(f, f.hp > 0); });
      playerFighters.forEach((f: Fighter) => { f.hp = 0; });
      allFighters.forEach((f: Fighter) => {
        if (wasAliveByFighter.get(f) && typeof findModelFor === 'function'
            && typeof window.triggerFaintEffect === 'function') {
          const m = findModelFor(f);
          if (m) window.triggerFaintEffect(m);
        }
      });
      updateAllyHpList();
      finishRoundBookkeeping(); // 通常の全滅=ゲームオーバー経路へ
      return;
    }
    syncFoodPoisonBattleBadge();
  }

  startRound();
}

/* ---------------------------------------------------------
   「魔法のフォーク」とどめの一撃ミニゲーム (2026/09/11 追加)
   マロンライダー撃破時、storyFlags.hasMagicForkが立っていれば
   通常の勝利演出の代わりに一度だけ発生する。
   判定方式: ひらがな一文字のガイドをなぞる。文字認識は行わず、
   総距離と始点・終点・中央の大まかな形だけをゆるく確認する。
--------------------------------------------------------- */
const FINISHER_DRAW_DURATION_MS = 4500; // 2026/09/25 修正: 2500→4500に延長(「もっと描く時間がほしい」要望)
const FINISHER_DRAW_FLIGHT_MS = 550; // 描いた絵が敵まで飛んでいく演出の所要時間
// 2026/11/26 追加: 遊んでいる最中のミニゲームを、戦闘終了時(endBattle)に中断して片付ける関数。onComplete は呼ばない。
let finisherDrawAbort: (() => void) | null = null;
// 一筆書きでサッと気持ちよくなぞれるひらがなのバリエーション
// 点は字形の筆順に沿って置き、案内線はこの点をなめらかな曲線でつないで描く。
// 判定のアンカーも同じ点を使う(案内線と判定経路は同じデータ)。
const FINISHER_DRAW_PROMPTS = [
  { char: 'く', points: [[0.70, 0.20], [0.56, 0.34], [0.42, 0.48], [0.40, 0.52], [0.54, 0.66], [0.70, 0.80]] },
  { char: 'し', points: [[0.42, 0.18], [0.42, 0.36], [0.43, 0.54], [0.47, 0.68], [0.56, 0.77], [0.68, 0.76], [0.76, 0.66]] },
  { char: 'つ', points: [[0.26, 0.36], [0.40, 0.27], [0.58, 0.26], [0.72, 0.34], [0.74, 0.50], [0.64, 0.66], [0.48, 0.74], [0.34, 0.72]] },
  { char: 'へ', points: [[0.20, 0.70], [0.32, 0.52], [0.44, 0.34], [0.50, 0.28], [0.58, 0.38], [0.70, 0.56], [0.80, 0.70]] },
  { char: 'て', points: [[0.26, 0.30], [0.48, 0.27], [0.72, 0.29], [0.60, 0.40], [0.47, 0.54], [0.41, 0.67], [0.47, 0.76], [0.61, 0.77], [0.72, 0.68], [0.76, 0.57]] }, // 2026/12/17: 横棒の右端から左下へなめらかに曲がる字形へ
  // 2026/12/17: 「の」は字形が分かりにくいため、なぞりやすい「ん」へ変更
  // (上から左下へ斜めに下り、下で曲がって右上へはねる一筆)
  { char: 'ん', points: [[0.60, 0.20], [0.49, 0.38], [0.39, 0.56], [0.33, 0.70], [0.41, 0.78], [0.55, 0.73], [0.66, 0.59], [0.73, 0.45]] },
  { char: 'ろ', points: [[0.32, 0.26], [0.52, 0.24], [0.68, 0.27], [0.53, 0.41], [0.39, 0.52], [0.30, 0.58], [0.44, 0.49], [0.60, 0.48], [0.70, 0.57], [0.69, 0.69], [0.56, 0.78], [0.40, 0.78], [0.30, 0.72]] }, // 2026/12/17: 斜め線の先から下の輪へ戻る字形へ(3のような横線にしない)
] as const;

const FINISHER_DRAW_TIERS = [
  { min: 0, label: 'おしい！',       color: '#cfd8dc', bonusMult: 1.0 },
  { min: 1, label: 'まあまあ！',     color: '#8fd0ff', bonusMult: 1.15 },
  { min: 2, label: '会心のとどめ！', color: '#ffb020', bonusMult: 1.4 },
];

/**
 * @param onComplete - ミニゲーム完了後に呼ばれる
 * @param targetMesh - (2026/09/25 追加) 飛んでいく絵の着弾先。渡されなければ画面中央やや上に着弾する。
 */
function showFinisherDrawMinigame(onComplete: () => void, targetMesh?: any): void {
  const overlay   = document.getElementById('finisher-draw-overlay');
  const canvas    = document.getElementById('finisher-draw-canvas') as HTMLCanvasElement | null;
  const timerFill = document.getElementById('finisher-draw-timer-fill');
  const resultEl  = document.getElementById('finisher-draw-result');
  if (!overlay || !canvas || !timerFill || !resultEl) { onComplete(); return; }

  const ctx = canvas.getContext('2d');
  if (!ctx) { onComplete(); return; }

  // 先に表示してからサイズを測る。display:none のまま測ると
  // getBoundingClientRect() が 0x0 になり、内部キャンバスが 1x1 に設定されて
  // 見た目の枠だけ表示されて線を描けなくなる。
  overlay.classList.add('show');
  canvas.style.opacity = '1'; // 2026/09/25 追加: 前回の「飛んでいく」演出でフェードさせた分を必ず戻しておく

  // キャンバスの実ピクセルサイズをCSS表示サイズに合わせる(端末ごとの表示崩れ防止)
  const rect = canvas.getBoundingClientRect();
  canvas.width  = Math.max(1, Math.round(rect.width));
  canvas.height = Math.max(1, Math.round(rect.height));
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#fff3d0';
  ctx.shadowColor = '#ffb020';
  ctx.shadowBlur = 8;

  const prompt = FINISHER_DRAW_PROMPTS[Math.floor(Math.random() * FINISHER_DRAW_PROMPTS.length)]!;
  const guidePoints = prompt.points.map(([x, y]) => ({ x: x * canvas.width, y: y * canvas.height }));
  const promptEl = document.getElementById('finisher-draw-prompt');
  if (promptEl) promptEl.textContent = `フォークで「${prompt.char}」を なぞって とどめを刺せ！`;
  ctx.save();
  ctx.setLineDash([10, 10]);
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(255, 210, 90, 0.48)';
  ctx.shadowBlur = 0;
  ctx.beginPath();
  // 案内線は点を通るなめらかな曲線(Catmull-Rom)で描く。直線でつなぐと
  // 「の」のような曲線の文字が多角形に見えてしまうため。
  guidePoints.forEach((p, i) => {
    if (i === 0) { ctx.moveTo(p.x, p.y); return; }
    const prev = guidePoints[i - 1]!;
    const prev2 = guidePoints[i - 2] ?? prev;
    const next = guidePoints[i + 1] ?? p;
    const cp1x = prev.x + (p.x - prev2.x) / 6;
    const cp1y = prev.y + (p.y - prev2.y) / 6;
    const cp2x = p.x - (next.x - prev.x) / 6;
    const cp2y = p.y - (next.y - prev.y) / 6;
    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p.x, p.y);
  });
  ctx.stroke();
  ctx.restore();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#fff3d0';
  ctx.shadowColor = '#ffb020';
  ctx.shadowBlur = 8;

  resultEl.classList.remove('show');
  resultEl.textContent = '';
  timerFill.style.transition = 'none';
  timerFill.style.transform = 'scaleX(1)';
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.skillReady === 'function') window.SFX.skillReady();

  let drawnLength = 0;
  const drawnPoints: { x: number; y: number }[] = [];
  let drawing = false;
  let lastX = 0, lastY = 0;
  let finished = false;
  let aborted = false; // loop35: 保留タイマーはclearTimeoutで止め切れないため中断を別に持つ
  let flightTimer: number | null = null;
  let resultTimer: number | null = null;
  let flyImgEl: HTMLImageElement | null = null;

  function posFromEvent(ev: PointerEvent): { x: number; y: number } {
    const r = canvas!.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  }
  function onDown(ev: PointerEvent): void {
    drawing = true;
    const p = posFromEvent(ev);
    lastX = p.x; lastY = p.y;
    drawnPoints.push(p);
    ctx!.beginPath();
    ctx!.moveTo(p.x, p.y);
  }
  function onMove(ev: PointerEvent): void {
    if (!drawing) return;
    const p = posFromEvent(ev);
    ctx!.lineTo(p.x, p.y);
    ctx!.stroke();
    drawnLength += Math.hypot(p.x - lastX, p.y - lastY);
    lastX = p.x; lastY = p.y;
    drawnPoints.push(p);
  }
  function onUp(): void { drawing = false; }

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  // 2026/09/28 追加: タッチがOS側に奪われるとpointerupが来ずdrawingがtrueのまま残り、
  // 指を離しているのに線が伸び続ける。キャンセルでも描画を止める(お絵かき小屋側と同じ対策)。
  window.addEventListener('pointercancel', onUp);

  // loop35: 制限時間とタイマーバーが実時間で、縦持ちゲート裏でも描く時間が
  // 減り、横に戻すと描きかけのまま判定されていた。残り時間は横向きの時間で
  // 数え、バーも同じ残りで縮める(4500ms自体と判定は不変)。
  let drawRemainMs = FINISHER_DRAW_DURATION_MS;
  let timeoutId = 0;
  const drawTick = () => {
    if (finished || aborted) return;
    const blocked = (typeof (window as any).isPortraitOrientationBlocked === 'function'
      && (window as any).isPortraitOrientationBlocked())
      || (typeof document !== 'undefined' && document.hidden); // loop38: 描けない非表示中は制限時間を消費しない
    if (!blocked) {
      drawRemainMs -= 100;
      timerFill.style.transition = 'transform 100ms linear';
      timerFill.style.transform = `scaleX(${Math.max(0, drawRemainMs / FINISHER_DRAW_DURATION_MS)})`;
      if (drawRemainMs <= 0) { finish(); return; }
    }
    timeoutId = window.setTimeout(drawTick, 100);
  };
  timeoutId = window.setTimeout(drawTick, 100);

  function abortDraw(): void {
    aborted = true;
    finished = true;
    finisherDrawAbort = null;
    clearTimeout(timeoutId);
    if (flightTimer !== null) { window.clearTimeout(flightTimer); flightTimer = null; }
    if (resultTimer !== null) { window.clearTimeout(resultTimer); resultTimer = null; }
    canvas!.removeEventListener('pointerdown', onDown);
    canvas!.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    if (flyImgEl) { flyImgEl.remove(); flyImgEl = null; }
    canvas!.style.opacity = '1';
    resultEl!.classList.remove('show');
    overlay!.classList.remove('show');
  }
  finisherDrawAbort = abortDraw;

  function finish(): void {
    if (finished) return;
    finished = true;
    clearTimeout(timeoutId);
    canvas!.removeEventListener('pointerdown', onDown);
    canvas!.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);

    // ガイド全体の長さを算出
    let guideLength = 0;
    for (let i = 1; i < guidePoints.length; i++) {
      guideLength += Math.hypot(guidePoints[i]!.x - guidePoints[i - 1]!.x, guidePoints[i]!.y - guidePoints[i - 1]!.y);
    }

    const nearestGuideDistance = (guide: { x: number; y: number }): number => {
      if (!drawnPoints.length) return Infinity;
      return Math.min(...drawnPoints.map(p => Math.hypot(p.x - guide.x, p.y - guide.y)));
    };
    // タッチやマウスでもなぞりやすい十分な判定半径
    const guideRadius = Math.max(38, Math.min(canvas!.width, canvas!.height) * 0.22);
    const anchorsHit = guidePoints.filter(p => nearestGuideDistance(p) <= guideRadius).length;
    const anchorHitRatio = guidePoints.length > 0 ? anchorsHit / guidePoints.length : 0;

    const first = drawnPoints[0];
    const last = drawnPoints[drawnPoints.length - 1];
    const startGuide = guidePoints[0]!;
    const endGuide = guidePoints[guidePoints.length - 1]!;
    const endpointHit = !!first && !!last && (
      (Math.hypot(first.x - startGuide.x, first.y - startGuide.y) <= guideRadius * 1.3
        && Math.hypot(last.x - endGuide.x, last.y - endGuide.y) <= guideRadius * 1.3)
      || (Math.hypot(last.x - startGuide.x, last.y - startGuide.y) <= guideRadius * 1.3
        && Math.hypot(first.x - endGuide.x, first.y - endGuide.y) <= guideRadius * 1.3)
    );

    // 文字の形に大まかになぞれているか (始点・終点とアンカー通過率)
    const shapeMatched = anchorHitRatio >= 0.55 && (endpointHit || anchorHitRatio >= 0.8);
    const lengthOk = drawnLength >= guideLength * 0.45;

    let tier = FINISHER_DRAW_TIERS[0]!; // おしい！
    if (shapeMatched && lengthOk) {
      if (anchorHitRatio >= 0.8 && endpointHit) {
        tier = FINISHER_DRAW_TIERS[2]!; // 会心のとどめ！
      } else {
        tier = FINISHER_DRAW_TIERS[1]!; // まあまあ！
      }
    } else {
      tier = FINISHER_DRAW_TIERS[0]!; // おしい！
    }
    window.lastFinisherDrawBonusMult = tier.bonusMult;

    // 2026/09/25 追加: 描いた絵そのものを切り出して、敵に向かって飛んでいく演出にする。
    // キャンバスは非表示にして(次回開いた時のためopacityは後で戻す)、代わりに同じ見た目・
    // 同じ位置の<img>を画面に重ね、CSS transitionで着弾地点まで飛ばす。
    const snapshotUrl = canvas!.toDataURL('image/png');
    const canvasRect = canvas!.getBoundingClientRect();
    canvas!.style.opacity = '0';

    let targetX = window.innerWidth / 2;
    let targetY = window.innerHeight * 0.32;
    if (targetMesh && typeof projectToCanvasPos === 'function' && window.battleCanvas) {
      const p = projectToCanvasPos(targetMesh.position);
      const battleRect = (window.battleCanvas as HTMLCanvasElement).getBoundingClientRect();
      targetX = battleRect.left + p.x;
      targetY = battleRect.top + p.y;
    }

    const flyImg = document.createElement('img');
    flyImg.className = 'finisher-fly-img'; // loop42: reduced-motionで飛行遷移を止める目印
    flyImg.src = snapshotUrl;
    Object.assign(flyImg.style, {
      position: 'fixed',
      left: `${canvasRect.left}px`,
      top: `${canvasRect.top}px`,
      width: `${canvasRect.width}px`,
      height: `${canvasRect.height}px`,
      borderRadius: '18px',
      zIndex: '65', // #finisher-draw-overlay(60)より前面
      pointerEvents: 'none',
      filter: `drop-shadow(0 0 14px ${tier.color})`,
      transition: 'none',
      transform: 'translate(0px, 0px) scale(1)',
      opacity: '1',
    });
    document.body.appendChild(flyImg);
    flyImgEl = flyImg;

    const dx = targetX - (canvasRect.left + canvasRect.width / 2);
    const dy = targetY - (canvasRect.top + canvasRect.height / 2);
    // loop35: 飛行transitionと着弾・結果表示も縦持ちゲート裏で終わっていた。
    // 横向きに戻るまで飛行を始めず、着弾と結果の待ちは保留タイマーで数える。
    const startFlight = () => {
      if (aborted) return;
      const blocked = (typeof (window as any).isPortraitOrientationBlocked === 'function'
        && (window as any).isPortraitOrientationBlocked())
        || (typeof document !== 'undefined' && document.hidden); // loop38: 非表示でも消費しない
      if (blocked) { window.setTimeout(startFlight, 100); return; }
      requestAnimationFrame(() => {
        if (aborted) return;
        flyImg.style.transition = `transform ${FINISHER_DRAW_FLIGHT_MS}ms cubic-bezier(0.3,0,0.7,1), opacity ${FINISHER_DRAW_FLIGHT_MS}ms ease-in`;
        flyImg.style.transform = `translate(${dx}px, ${dy}px) scale(0.22)`;
        flyImg.style.opacity = '0.15';
      });
      flightTimer = portraitHeldTimeout(() => {
      if (aborted) return;
      flightTimer = null;
      flyImg.remove();
      flyImgEl = null;

      resultEl!.textContent = tier.label;
      (resultEl as HTMLElement).style.color = tier.color;
      resultEl!.classList.add('show');
      if (typeof window.triggerBattleFlash === 'function') window.triggerBattleFlash(tier.color, tier.bonusMult >= 1.4 ? 0.75 : 0.4);
      if (typeof window.triggerCameraShake === 'function') window.triggerCameraShake(tier.bonusMult >= 1.4 ? 0.3 : 0.15);
      if (typeof window.SFX !== 'undefined') {
        if (tier.bonusMult >= 1.4 && typeof window.SFX.captureSuccess === 'function') window.SFX.captureSuccess();
        else if (typeof window.SFX.hit === 'function') window.SFX.hit();
      }

      resultTimer = portraitHeldTimeout(() => {
        if (aborted) return;
        resultTimer = null;
        finisherDrawAbort = null;
        overlay!.classList.remove('show');
        onComplete();
      }, 900);
      }, FINISHER_DRAW_FLIGHT_MS);
    };
    startFlight();
  }
}
window.showFinisherDrawMinigame = showFinisherDrawMinigame;
// 2026/09/24 追加: オートバトルと倍速UIの実装
// (2026/09/24 修正: 以前は「オート」トグルON時に一度だけ総攻撃ボタンを叩くだけの
//  一回限りの処理で、2ラウンド目以降は自動化されず結局毎ターン操作が必要だった。
//  nextActor()側にフックする方式に直し、以後の全ラウンドで自動的に行動が選ばれるようにした)
const btnBattleSpeed = document.getElementById('btn-battle-speed');

if (btnBattleSpeed) {
  btnBattleSpeed.addEventListener('click', () => {
    // 2026/11/27: 1.0 → 1.5 → 2.0 → 1.0 の3段階に変更。基準(1.0倍)を約3割ゆっくりにしたので、
    // 以前の「通常」と同じくらいの速さが欲しいときは 1.5倍 を使う。
    const cur = (typeof window.battleTimeScale === 'number') ? window.battleTimeScale : 1.0;
    const next = cur < 1.25 ? 1.5 : (cur < 1.75 ? 2.0 : 1.0);
    window.battleTimeScale = next;
    btnBattleSpeed.textContent = `速度 ${next.toFixed(1)}倍`;
    if (next === 1.0) {
      btnBattleSpeed.style.background = 'rgba(20,15,20,0.7)';
      btnBattleSpeed.style.color = 'white';
    } else {
      btnBattleSpeed.style.background = 'rgba(255,165,0,0.8)';
      btnBattleSpeed.style.color = '#000';
    }
  });
}

// 2026/12/09 修正(ユーザー実機指摘): 戦闘画面の背景・敵モデルのクリックは
// 対象の選択(ロック)だけに留め、攻撃は実行しない。従来はここで「こうげき」
// ボタンを自動クリックしていたため、背景を押しただけで通常攻撃が出ていた。
// 攻撃は「こうげき」ボタン(とくぎはパネルの「つかう」)でのみ実行する。
// キャンバス自体へのクリックは battle-scene.ts のキャンバス側ハンドラが
// ロックするので、ここではキャンバス以外の演出レイヤー等に当たった
// クリックでも敵モデル付近ならロックできるよう、同じ判定で拾う。
const battleStageWrapEl = document.getElementById('battle-stage-wrap');
if (battleStageWrapEl) {
  battleStageWrapEl.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target && target.closest && target.closest('button, .btn, .enemy-target-chip, .ally-card, #item-panel, #skill-panel, #battle-nutrition-feedback')) return;
    // キャンバスへのクリックはキャンバス側のハンドラでロック済み(二重処理を避ける)
    if (target && target.id === 'battle-canvas') return;
    // 部屋コード対戦の表示中は対戦側(online-room.ts)が対象選択を受け持つ
    if ((window as any).isRoomBattlePresentationActive) return;
    // 総攻撃の進行中・ラウンド実行中はターゲット変更を無効化する(キャンバス側と同じ扱い)
    if ((window as any).isAllOutAttackInProgress) return;
    if ((window as any).isBattleResolving) return;
    const canvas = document.getElementById('battle-canvas');
    if (!canvas || typeof (window as any).pickEnemyAtCanvas !== 'function') return;
    const rect = canvas.getBoundingClientRect();
    const idx = (window as any).pickEnemyAtCanvas(e.clientX - rect.left, e.clientY - rect.top);
    if (idx !== null && battleState && battleState.enemies[idx] && battleState.enemies[idx].hp > 0) {
      battleState.targetIdx = idx;
      battleState.isLockedOn = true;
      updateHpBar();
      if (typeof window.SFX !== 'undefined') window.SFX.menu();
    }
  });
}
