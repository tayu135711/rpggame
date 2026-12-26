// 2026/12/07: 補助技対応で技データの形式が変わったため 2 に上げた (旧版とは対戦できない)
const PVP_VERSION = 2;
const PVP_TIMEOUT_MS = 60_000;
const PVP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// H-1: 部屋コードは6文字で発行する(文字集合は現行のまま)。旧4文字コードの受付は終了した(2026-12-11)。
const PVP_CODE_LENGTH = 6;

/**
 * 受信した相手チーム情報の上限 (2026/12/05 追加: 対戦監査の不正対策)。
 * チーム情報は各クライアントの自己申告制のため、正規編成ではありえない
 * 数値を受け取ると試合が壊れる (または一方的に不利になる)。
 * 以下は正規編成の実測最大値 (2026/12/05 実測。実データと実関数の組み合わせ):
 *   体数: 主人公 + 仲間 MAX_PARTY(3) = 4 体が上限 (これだけは余裕なしの正規値)
 *   最大HP: 845 (龍のひげ飴の精を Lv100 まで最大ロールで育てた場合。
 *           捕獲レベルを最低と仮定した絶対上限の見積もりでも約 1,275)
 *   攻撃力: 送信値で約 298 (鮮度ボーナス最大 ×1.15 込み。絶対上限の見積もり約 330)
 *   最大MP: 208 (calcMaxMp(100)=178 + 食べた仲間のMP上限 30)
 *   技倍率: 2.2 (進化技「大食いくいしんぼうバゲット」) / 技MPコスト: 15
 *   技の数: 2 (ボス級の 必殺技 + 属性とくぎ)
 * 上限は実測最大の約2〜3倍に置き、正規の範囲には十分な余裕を持たせてある。
 * 超えたデータは「相手の情報が正しくありません」として試合を安全に中断する。
 */
const PVP_MAX_FIGHTERS = 4;
const PVP_CAP_MAX_HP = 3000;
const PVP_CAP_ATK = 1000;
const PVP_CAP_SPD = 1000;
const PVP_CAP_MAX_MP = 400;
const PVP_CAP_SKILL_COUNT = 4;
const PVP_CAP_SKILL_DMG_MULT = 5;
const PVP_CAP_SKILL_MP_COST = 100;
/* 補助技の数値上限 (2026/12/07 追加)。正規の技定義の実測最大に余裕を持たせた値:
   回復・蘇生割合は最大1.0、バフ倍率は最大で攻撃1.4/速さ1.5/防御0.5(被ダメ倍率)、
   デバフ倍率は0.5〜0.7、持続は最大5ターン、毒は最大HPの6%/ターン */
const PVP_CAP_SKILL_PCT = 1;
const PVP_CAP_SKILL_BUFF_MULT = 3;
const PVP_CAP_SKILL_TURNS = 10;
const PVP_CAP_SKILL_POISON_PCT = 0.5;
/** 対戦のはじめの背景(通常戦闘のステージ番号。1 = ケーキのしま) */
const PVP_DEFAULT_BG_STAGE = 1;

type PvpOutcome = 'win' | 'lose' | 'draw';

/** 自分のキャラクターの、カードに出す情報(相手には送らない) */
interface PvpOwnMeta {
  icon: string;
  level: number;
}

/** 自分の技の、パネル表示だけに使う情報(相手には送らない。通常戦闘のパネルと同じ説明文) */
interface PvpSkillMeta {
  desc: string;
  /** 通常戦闘では全体攻撃の技か (対戦では単体扱いが仕様。その旨をパネルに注記するため) */
  aoe: boolean;
  /** 必殺の追加効果(デバフ・こんらん・おこり等)があるか (対戦では付かないため注記する) */
  ultimateExtra?: boolean;
}

/** 演出を見ている間に、相手が先に次のターンの行動を送ってきた場合の取り置き */
interface PvpPendingCommand {
  round: number;
  actions: PvpAction[];
}

let pvpSocket: WebSocket | null = null;
let pvpTimeout: number | null = null;
let pvpDeadline = 0;
let pvpTimerHandle: number | null = null;
let pvpLocalNonce = 0;
/** helloを送済みか。startの重複でnonceを作り直すと両画面のシードがずれるため、再送を止める */
let pvpHelloSent = false;
let pvpRemoteNonce: number | null = null;
let pvpLocalName = '';
let pvpRemoteName = '';
let pvpLocalTeam: PvpTeam | null = null;
let pvpRemoteTeam: PvpTeam | null = null;
let pvpBattleState: PvpBattleState | null = null;
/** 画面に出しているHP/MP。演出中は1回の攻撃ごとに減らし、終わったら pvpBattleState と同じにする */
let pvpView: PvpBattleState | null = null;
let pvpLocalActions: PvpAction[] | null = null;
let pvpRemoteActions: PvpAction[] | null = null;
let pvpPendingRemote: PvpPendingCommand | null = null;
let pvpParent = false;
let pvpFinished = false;
let pvpLeftGraceTimer: number | null = null;
let pvpResolving = false;
let pvpPresentationEpoch = 0;
let pvpStageAnchor: Comment | null = null;
let pvpBarAnchor: Comment | null = null;
let pvpMovedButtons: Array<{ el: HTMLElement; display: string }> = [];
let pvpSavedSkillClass = '';
/** このターンに行動する(生きている)味方の番号と、すでに選んだ行動。通常戦闘と同じく1人ずつ順番に選ぶ */
let pvpCmdOrder: number[] = [];
let pvpCmdPicked: PvpAction[] = [];
let pvpTargetIdx: number | null = null;
let pvpOwnMeta: PvpOwnMeta[] = [];
/** 自分の技の表示用情報 (fighterIdx → skillId → meta)。パネル表示専用で、相手には送らない */
let pvpSkillMeta: Array<Map<string, PvpSkillMeta>> = [];
/** とくぎパネルを開いている味方の番号と、パネル内で選んでいる技の番号 (閉じている間は null) */
let pvpSkillPanelFighter: number | null = null;
let pvpSkillPanelChoice = 0;
/** 味方対象の技 (単体回復・単体バフ・単体蘇生) の対象を選んでいる最中の情報 (2026/12/07) */
let pvpAllyTargetPick: { skillId: string; mode: 'ally' | 'fainted' } | null = null;
let pvpBgStage = PVP_DEFAULT_BG_STAGE;

const pvpOverlay = document.getElementById('pvp-room-overlay') as HTMLDivElement | null;
const pvpSetup = document.getElementById('pvp-room-setup') as HTMLDivElement | null;
const pvpBattle = document.getElementById('pvp-battle-panel') as HTMLDivElement | null;
const pvpBattleStage = document.getElementById('pvp-battle-stage') as HTMLDivElement | null;
const pvpBottomHost = document.getElementById('pvp-bottom-host') as HTMLDivElement | null;
const pvpCodeInput = document.getElementById('pvp-room-code') as HTMLInputElement | null;
const pvpStatus = document.getElementById('pvp-room-status') as HTMLParagraphElement | null;
const pvpTurnChip = document.getElementById('pvp-turn-chip') as HTMLDivElement | null;
const pvpTimerChip = document.getElementById('pvp-timer-chip') as HTMLDivElement | null;
const pvpBgButton = document.getElementById('pvp-bg-button') as HTMLButtonElement | null;
const pvpBgPanel = document.getElementById('pvp-bg-panel') as HTMLDivElement | null;
const pvpBgList = document.getElementById('pvp-bg-list') as HTMLDivElement | null;
const pvpResult = document.getElementById('pvp-result') as HTMLDivElement | null;
const pvpResultTitle = document.getElementById('pvp-result-title') as HTMLDivElement | null;
const pvpResultMessage = document.getElementById('pvp-result-message') as HTMLDivElement | null;
const pvpReturnButton = document.getElementById('pvp-return') as HTMLButtonElement | null;
const pvpLog = document.getElementById('pvp-battle-log') as HTMLOListElement | null;
/** 通常戦闘のとくぎパネル (対戦中だけ対戦画面へ移して使う。通常戦闘と同じ操作にするため) */
const pvpSkillPanel = document.getElementById('skill-panel') as HTMLDivElement | null;
const pvpSkillPanelList = document.getElementById('skill-panel-list') as HTMLDivElement | null;
const pvpSkillPanelName = document.getElementById('skill-panel-name') as HTMLDivElement | null;
const pvpSkillPanelDesc = document.getElementById('skill-panel-desc') as HTMLDivElement | null;
const pvpSkillPanelMp = document.getElementById('skill-panel-mp') as HTMLDivElement | null;
const pvpSkillUseButton = document.getElementById('btn-skill-use') as HTMLButtonElement | null;
const pvpSkillCloseButton = document.getElementById('btn-skill-close') as HTMLButtonElement | null;

/** 通常戦闘のコマンド欄のうち、対戦では使わないボタン(対戦中だけ隠す) */
const PVP_UNUSED_COMMAND_IDS = ['btn-all-out', 'btn-item', 'btn-capture', 'btn-run', 'btn-magic-fork'];

function pvpSetStatus(message: string): void {
  if (pvpStatus) pvpStatus.textContent = message;
}

/** 画面下の帯(通常戦闘の「行動ステータス」)に一言出す。相手の名前が入ることがあるのでエスケープする (2026/12/04 B-1: 共通 escapeHtml に寄せた) */
function pvpActionStatus(message: string, tone: 'action' | 'result' | 'support' = 'action'): void {
  if (typeof window.setBattleActionStatus === 'function') window.setBattleActionStatus(escapeHtml(message), tone);
}

function pvpMountBattleStage(): void {
  const stage = document.getElementById('battle-stage-wrap');
  if (!stage || !pvpBattleStage || !pvpOverlay) {
    throw new Error('3D対戦画面を読み込めませんでした。ゲームを再読み込みしてください。');
  }
  if (!pvpStageAnchor) {
    pvpStageAnchor = document.createComment('battle-stage-home');
    stage.parentNode?.insertBefore(pvpStageAnchor, stage);
  }
  pvpBattleStage.appendChild(stage);
  pvpOverlay.classList.add('is-battle');
  pvpMountCommandBar();
  pvpMountSkillPanel();
  window.requestAnimationFrame(() => window.resizeBattleCanvas?.());
}

/**
 * 通常戦闘のとくぎパネル (#skill-panel) は対戦でも同じ操作で使う。
 * 中身の描画と「つかう/とじる」の処理は対戦専用のものを使う
 * (通常戦闘側のハンドラは battleState が無い間は動かず、対戦側のハンドラは
 *  対戦のパネルを開いていない間は動かないので、同じボタンでも競合しない)。
 * 2026/12/07 変更: パネルは下部コマンド欄 (#battle-bottom-bar) の中へ移したため、
 * コマンド欄と一緒に移動する。ここでは閉じた状態にそろえるだけにした
 * (配置は下部バーの上端基準なので、通常戦闘・対戦のどちらでも重ならない)。
 */
function pvpMountSkillPanel(): void {
  if (pvpSkillPanel) pvpSkillPanel.style.display = 'none';
}

function pvpRestoreSkillPanel(): void {
  pvpCloseSkillPanel();
  if (pvpSkillUseButton) pvpSkillUseButton.disabled = false;
  if (pvpSkillCloseButton) pvpSkillCloseButton.disabled = false;
}

/**
 * 通常戦闘の下部コマンド欄(コマンドボタン+味方HPカード)を対戦画面へ移して使う。
 * 同じ要素なので見た目は通常戦闘と完全に同じ。ただし中のボタンには通常戦闘の処理が
 * 結び付いているため、キャプチャ段階で先にクリックを受け取り、対戦用の処理だけを動かす。
 */
function pvpMountCommandBar(): void {
  const bar = document.getElementById('battle-bottom-bar');
  if (!bar || !pvpBottomHost) {
    throw new Error('対戦のコマンド欄を読み込めませんでした。ゲームを再読み込みしてください。');
  }
  if (!pvpBarAnchor) {
    pvpBarAnchor = document.createComment('battle-bottom-bar-home');
    bar.parentNode?.insertBefore(pvpBarAnchor, bar);
    bar.addEventListener('click', pvpOnBarClick, true);
    pvpMovedButtons = PVP_UNUSED_COMMAND_IDS.flatMap((id) => {
      const el = document.getElementById(id);
      return el ? [{ el, display: el.style.display }] : [];
    });
    pvpMovedButtons.forEach(({ el }) => { el.style.display = 'none'; });
    pvpSavedSkillClass = document.getElementById('btn-skill')?.className || '';
  }
  pvpBottomHost.appendChild(bar);
}

function pvpExitCommandBar(): void {
  const bar = document.getElementById('battle-bottom-bar');
  if (!bar || !pvpBarAnchor) return;
  bar.removeEventListener('click', pvpOnBarClick, true);
  pvpBarAnchor.parentNode?.insertBefore(bar, pvpBarAnchor.nextSibling);
  pvpBarAnchor.remove();
  pvpBarAnchor = null;
  pvpMovedButtons.forEach(({ el, display }) => { el.style.display = display; });
  pvpMovedButtons = [];
  const skillButton = document.getElementById('btn-skill') as HTMLButtonElement | null;
  if (skillButton && pvpSavedSkillClass) skillButton.className = pvpSavedSkillClass;
  const allyList = document.getElementById('ally-hp-list');
  if (allyList) allyList.innerHTML = '';
  const actionStatus = document.getElementById('battle-action-status');
  if (actionStatus) {
    actionStatus.textContent = '';
    delete actionStatus.dataset.tone;
  }
  ['btn-normal-atk', 'btn-skill', 'btn-defend', 'btn-cmd-back', 'btn-battle-retire-cmd'].forEach((id) => {
    const button = document.getElementById(id) as HTMLButtonElement | null;
    if (button) button.disabled = false;
  });
  const enemyRow = document.getElementById('enemy-target-row');
  if (enemyRow) {
    enemyRow.innerHTML = '';
    enemyRow.style.display = '';
    enemyRow.removeEventListener('click', pvpOnEnemyRowClick);
  }
  document.getElementById('battle-stage-wrap')?.removeEventListener('click', pvpOnStageClick);
}

function pvpExitBattleStage(): void {
  pvpPresentationEpoch++;
  pvpRestoreSkillPanel();
  pvpExitCommandBar();
  if (typeof window.endRoomBattlePresentation === 'function') window.endRoomBattlePresentation();
  const stage = document.getElementById('battle-stage-wrap');
  if (stage && pvpStageAnchor?.parentNode) {
    pvpStageAnchor.parentNode.insertBefore(stage, pvpStageAnchor.nextSibling);
  }
  pvpStageAnchor?.remove();
  pvpStageAnchor = null;
  pvpOverlay?.classList.remove('is-battle');
  window.requestAnimationFrame(() => window.resizeBattleCanvas?.());
}

function pvpReset(): void {
  pvpExitBattleStage();
  // 2026/12/24 修正(周N): 相手退出の猶予タイマーが残ると、閉じてすぐ
  // 開き直した新しい部屋を古いタイマーが中断していた。
  if (pvpLeftGraceTimer !== null) { window.clearTimeout(pvpLeftGraceTimer); pvpLeftGraceTimer = null; }
  pvpFinished = false;
  pvpStopPing();
  pvpClearTimeout();
  pvpStopTimerHud();
  pvpRemoteNonce = null;
  pvpHelloSent = false;
  pvpRemoteName = '';
  pvpLocalTeam = null;
  pvpRemoteTeam = null;
  pvpBattleState = null;
  pvpView = null;
  pvpLocalActions = null;
  pvpRemoteActions = null;
  pvpPendingRemote = null;
  pvpParent = false;
  pvpResolving = false;
  pvpCmdOrder = [];
  pvpCmdPicked = [];
  pvpAllyTargetPick = null;
  pvpTargetIdx = null;
  pvpOwnMeta = [];
  pvpSkillMeta = [];
  pvpBgStage = PVP_DEFAULT_BG_STAGE;
  if (pvpLog) pvpLog.replaceChildren();
  if (pvpBattle) pvpBattle.hidden = true;
  if (pvpSetup) pvpSetup.hidden = false;
  if (pvpResult) pvpResult.hidden = true;
  if (pvpBgPanel) pvpBgPanel.hidden = true;
  pvpBgButton?.setAttribute('aria-expanded', 'false');
  if (pvpBgButton) pvpBgButton.disabled = false;
}

function pvpClearTimeout(): void {
  if (pvpTimeout !== null) window.clearTimeout(pvpTimeout);
  pvpTimeout = null;
  pvpDeadline = 0;
  pvpUpdateTimerHud();
}

function pvpArmTimeout(message: string, onTimeout: () => void): void {
  if (pvpTimeout !== null) window.clearTimeout(pvpTimeout);
  pvpDeadline = Date.now() + PVP_TIMEOUT_MS;
  pvpTimeout = window.setTimeout(() => {
    pvpTimeout = null;
    pvpDeadline = 0;
    pvpUpdateTimerHud();
    if (!pvpFinished) onTimeout();
  }, PVP_TIMEOUT_MS);
  pvpSetStatus(message);
  pvpUpdateTimerHud();
}

/** 右上の「のこり ◯秒」。相手の返事を待っている間や、相手が先に選び終えた間だけ出す */
function pvpUpdateTimerHud(): void {
  if (!pvpTimerChip) return;
  if (pvpDeadline === 0 || pvpFinished || !pvpBattleState) {
    pvpTimerChip.hidden = true;
    return;
  }
  const remain = Math.max(0, Math.ceil((pvpDeadline - Date.now()) / 1000));
  pvpTimerChip.textContent = `のこり ${remain}秒`;
  pvpTimerChip.hidden = false;
}

function pvpStopTimerHud(): void {
  if (pvpTimerHandle !== null) window.clearInterval(pvpTimerHandle);
  pvpTimerHandle = null;
}

function pvpRandomNonce(): number {
  const value = new Uint32Array(1);
  crypto.getRandomValues(value);
  return value[0]!;
}

function pvpGenerateRoomCode(): string {
  const random = new Uint8Array(PVP_CODE_LENGTH);
  crypto.getRandomValues(random);
  return Array.from(random, (value) => PVP_CODE_ALPHABET[value % PVP_CODE_ALPHABET.length]).join('');
}

/**
 * H-2: 手入力の部屋コード検証。大文字化してから、文字種(生成集合)と
 * 長さ(6文字)を見る。不正なら理由を返し、送信前に表示する。
 * 協力側の coopValidateRoomCode と同じ作法・同じ理由文に揃える
 * (文字集合だけPvP現行の32文字を使う)。
 */
function pvpValidateRoomCode(raw: string): { ok: boolean; code: string; reason: string } {
  const code = String(raw || '').trim().toUpperCase();
  if (code.length === 4) {
    // 2026/12/17 修正(夜間点検): 旧4文字コードの受付終了と、次にすること
    // (ホストへ新しい6文字コードを聞く)を案内する。協力側と同じ理由文。
    return { ok: false, code, reason: '旧4文字の部屋コードは使えなくなりました。ホストに6文字の新しい部屋コードを聞いてください' };
  }
  if (code.length !== PVP_CODE_LENGTH) {
    return { ok: false, code, reason: '部屋コードは6文字で入力してください' };
  }
  for (const ch of code) {
    if (!PVP_CODE_ALPHABET.includes(ch)) {
      return { ok: false, code, reason: `「${ch}」は部屋コードに使えない文字です` };
    }
  }
  return { ok: true, code, reason: '' };
}

function pvpWebSocketUrl(code: string): string {
  const configuredBase = window.PVP_WS_BASE_URL;
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const base = typeof configuredBase === 'string' && configuredBase.trim()
    ? configuredBase.trim().replace(/\/+$/, '')
    : `${protocol}//${location.host}`;
  const url = new URL('/ws/room', base);
  if (url.protocol === 'https:') url.protocol = 'wss:';
  else if (url.protocol === 'http:') url.protocol = 'ws:';
  if (url.protocol !== 'ws:' && url.protocol !== 'wss:') {
    throw new Error('接続先のURLが正しくありません。');
  }
  url.searchParams.set('code', code);
  // PvP封筒形式への移行: サーバーへ封筒形式であることを知らせる(互換期間中は旧形式の相手とも変換してつながる)
  url.searchParams.set('fmt', 'envelope');
  return url.toString();
}

/** HPは整数に丸めて送る(戦闘中の小数HPが「23.2505…」のまま画面に出ていたため)。生きているなら最低1 */
function pvpWholeHp(hp: number, maxHp: number): number {
  if (!(hp > 0)) return 0;
  return Math.max(1, Math.min(Math.max(1, Math.round(maxHp)), Math.round(hp)));
}

/** 通常戦闘の技定義から、対戦での対象の決まり方を導出する (通常戦闘の対象ラベルと同じ考え方) */
function pvpSkillTargetMode(skill: SkillDef): PvpTargetMode {
  if (skill.nutritionGain) return 'self'; // 発酵のめぐみは対戦では使えない(対象なしで運ぶ)
  switch (skill.role) {
    case 'attack': return 'enemy'; // 全体攻撃も対戦では単体が仕様
    case 'debuff': return skill.target === 'all' ? 'enemyAll' : 'enemy';
    case 'heal': return skill.target === 'single' ? 'ally' : 'allyAll';
    case 'buff': return skill.target === 'single' ? 'ally' : 'allyAll';
    case 'revive': return skill.reviveAll ? 'faintedAll' : 'fainted';
    case 'taunt': return 'self';
    default: return 'enemy';
  }
}

/** 対戦の対象モードの表示ラベル (とくぎパネル用。通常戦闘の getSkillTargetLabel と同じ文言) */
function pvpTargetModeLabel(mode: PvpTargetMode): string {
  switch (mode) {
    case 'enemy': return 'てき1体';
    case 'enemyAll': return 'てき全体';
    case 'ally': return '味方1体';
    case 'allyAll': return '味方全体';
    case 'fainted': return 'たおれた味方1体';
    case 'faintedAll': return 'たおれた味方全員';
    case 'self': return '自分';
    default: return 'てき1体';
  }
}

function pvpBuildLocalTeam(): PvpTeam {
  if (typeof getPlayerFighters !== 'function' || typeof getFreshnessEffects !== 'function') {
    throw new Error('パーティ情報を読み込めませんでした。ゲームを再読み込みしてください。');
  }
  const fighters = getPlayerFighters();
  if (fighters.length === 0) throw new Error('対戦できるキャラクターがいません。');

  pvpSkillMeta = [];
  const pvpFighters: PvpFighter[] = fighters.map((fighter) => {
    // 2026/12/06 変更(宝箱見直し Phase 4): 特技変更装備の技は対戦に持ち込まない。
    // getFighterSkillInfo は装備技を最優先で返すため、対戦のチーム構築では
    // 装備技を見ない getFighterSkillInfoForPvp で素のとくぎを解決する。
    const skill = typeof getFighterSkillInfoForPvp === 'function' ? getFighterSkillInfoForPvp(fighter)
      : (typeof getFighterSkillInfo === 'function' ? getFighterSkillInfo(fighter) : null);
    const skillUnlocked = fighter.level >= (window.SKILL_UNLOCK_LEVEL || 1);
    const pvpSkills: PvpSkill[] = [];
    const meta = new Map<string, PvpSkillMeta>();
    const addSkill = (candidate: SkillDef | null): void => {
      if (!candidate) return;
      if (pvpSkills.some((entry) => entry.id === candidate.name)) return;
      // 2026/12/07 変更 (補助技対応): 回復・バフ・デバフ・蘇生・挑発も対戦に持ち込む。
      // 数値は通常戦闘の技定義そのままで、新しい数値は作らない。
      // 装備由来の上乗せ (回復量アップ・足止めのねばり等) は対戦には持ち込まない
      // (特技変更装備を除外する getFighterSkillInfoForPvp と同じ扱い)。
      const num = (value: number | undefined): number | undefined => (
        typeof value === 'number' && Number.isFinite(value) ? value : undefined
      );
      pvpSkills.push({
        id: candidate.name,
        name: candidate.name,
        element: candidate.effectElement || fighter.element || 'nature',
        dmgMult: typeof candidate.dmgMult === 'number' ? candidate.dmgMult : 1,
        critChance: typeof candidate.critChance === 'number' ? candidate.critChance : 0,
        mpCost: candidate.mpCost || 0,
        baseMpCost: (candidate as any).baseMpCost ?? candidate.mpCost ?? 0,
        role: candidate.role,
        targetMode: pvpSkillTargetMode(candidate),
        healPct: num(candidate.healPct),
        revivePct: num(candidate.revivePct),
        atkBuffMult: num(candidate.atkBuffMult),
        defBuffMult: num(candidate.defBuffMult),
        spdBuffMult: num(candidate.spdBuffMult),
        critBuffPct: num(candidate.critBuffPct),
        buffTurns: num(candidate.buffTurns),
        atkDebuffMult: num(candidate.atkDebuffMult),
        debuffTurns: num(candidate.debuffTurns),
        hitRate: num(candidate.hitRate),
        bindTarget: candidate.bindTarget ? true : undefined,
        tauntTurns: num(candidate.tauntTurns),
        selfDefBuffMult: num(candidate.selfDefBuffMult),
        confuseChance: num(candidate.confuseChance),
        confuseTurns: num(candidate.confuseTurns),
        angerChance: num(candidate.angerChance),
        angerTurns: num(candidate.angerTurns),
        glareChance: num(candidate.glareChance),
        glareTurns: num(candidate.glareTurns),
        poisonChance: num(candidate.poisonChance),
        poisonTurns: num(candidate.poisonTurns),
        poisonPct: num(candidate.poisonPct),
        cleanseSelf: candidate.cleanseSelf ? true : undefined,
        // 2026/12/11 追加(キャラ強さ調整): 新とくぎ・付随効果
        bindTurns: num(candidate.bindTurns),
        defDebuffMult: num(candidate.defDebuffMult),
        spdDebuffMult: num(candidate.spdDebuffMult),
        burnChance: num(candidate.burnChance),
        burnTurns: num(candidate.burnTurns),
        burnPct: num(candidate.burnPct),
        lifestealPct: num(candidate.lifestealPct),
        cleanse: (candidate.cleanse === 'target' || candidate.cleanse === 'all') ? candidate.cleanse : undefined,
        mpRestore: num(candidate.mpRestore),
        counterTurns: num(candidate.counterTurns),
        counterMult: num(candidate.counterMult),
        coverTurns: num(candidate.coverTurns),
        coverMult: num(candidate.coverMult),
        chargeMult: num(candidate.chargeMult),
        mimic: candidate.mimic ? true : undefined,
        desperate: candidate.desperate ? true : undefined,
        nutritionGain: num(candidate.nutritionGain),
        motion: typeof candidate.motion === 'string' ? candidate.motion : undefined,
        explosion: candidate.explosion ? true : undefined,
        selfDamagePct: num(candidate.selfDamagePct),
      });
      const ultRef: any = fighter.typeRef || {};
      meta.set(candidate.name, {
        desc: candidate.desc || '',
        aoe: Boolean(candidate.aoe),
        // 2026/12/15 修正(夜間バグ探し第2周): 仲間ボスの必殺(第1のとくぎ)は
        // 対戦では追加効果が付かないため、パネル注記用に控える
        ultimateExtra: Boolean(candidate === skill && ultRef.bodySlam
          && (ultRef.ultimateEffect || ultRef.ultimateConfuseChance || ultRef.ultimateAngerChance)),
      });
    };
    if (skillUnlocked) {
      addSkill(skill);
      // 2026/12/05 追加 (対戦監査): ボス級の仲間の第2のとくぎ (属性とくぎ) も対戦に持ち込む。
      // 2026/12/07 変更: 攻撃系 (火) だけでなく、水=回復/自然=バフ/闇=デバフ/光=復活 の
      // 属性とくぎも使えるようになった。必殺技などの全体攻撃 (aoe) は、対戦では
      // 単体扱いが仕様のまま (pvp-battle.ts は攻撃技を単体で計算する)。
      const second = typeof window.getFighterSecondSkillInfo === 'function'
        ? window.getFighterSecondSkillInfo(fighter) : null;
      addSkill(second);
    }
    pvpSkillMeta.push(meta);

    return {
      name: fighter.name,
      level: fighter.level || 1,
      element: fighter.element || 'nature',
      hp: pvpWholeHp(fighter.hp, fighter.maxHp),
      maxHp: Math.max(1, Math.round(fighter.maxHp)),
      mp: Math.max(0, Math.min(Math.floor(fighter.maxMp), Math.floor(fighter.mp))),
      maxMp: Math.max(0, Math.floor(fighter.maxMp)),
      atk: fighter.atk * getFreshnessEffects(fighter).atkMult,
      spd: typeof fighter.spd === 'number' ? fighter.spd : 10,
      critChance: 0,
      skills: pvpSkills,
      model: pvpBuildModelDescriptor(fighter),
    };
  });
  if (!pvpFighters.some((fighter) => fighter.hp > 0)) {
    throw new Error('HPが残っているキャラクターがいないため、対戦できません。');
  }
  pvpOwnMeta = fighters.map((fighter) => {
    let icon = '';
    try {
      icon = typeof getFighterIconUrl === 'function' ? getFighterIconUrl(fighter) || '' : '';
    } catch {
      icon = '';
    }
    return { icon, level: fighter.level || 0 };
  });

  return { name: pvpLocalName, fighters: pvpFighters };
}

function pvpIsRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pvpReadModelDescriptor(value: unknown, fallbackName: string): PvpModelDescriptor {
  if (value === undefined) {
    return pvpBuildModelDescriptor({ name: fallbackName, typeName: fallbackName });
  }
  if (!pvpIsRecord(value) || !['trainer', 'monster', 'generic'].includes(String(value.kind))) {
    throw new Error('相手のキャラクター表示情報が正しくありません。');
  }
  if (value.kind === 'trainer') {
    if ((value.appearance !== undefined && !['short', 'cap', 'ribbon'].includes(String(value.appearance)))
        || (value.gender !== undefined && !['boy', 'girl'].includes(String(value.gender)))
        || (value.skin !== undefined && (typeof value.skin !== 'string' || !/^[a-r]$/.test(value.skin)))) {
      throw new Error('相手の主人公の見た目情報が正しくありません。');
    }
    // 2026/12/05 追加: すがた(form/formColor)は、旧バージョンの相手には無く、
    // 壊れた値が来ても対戦自体は続けられるよう、エラーにせず既定値に落とす
    // (form はホワイトリスト外なら主人公(人間)に落とす)。
    // 2026/12/06 作り直し: モンスター形態は色ちがいを廃止し本人の色に固定したので、
    // formColor はモンスター形態では何が届いても 0 に寄せる(色ちがい時代の相手対策)。
    // 旧バージョンの相手から未知の形態が届いても、生成側(buildHeroModel)が人間に落とす。
    const form = (typeof value.form === 'string' && ['human', 'slime', 'golem', 'ghost'].includes(value.form)) ? value.form : 'human';
    const formColor = form === 'human'
      ? ((typeof value.formColor === 'number' && Number.isFinite(value.formColor))
        ? Math.max(0, Math.min(15, Math.floor(value.formColor))) : 0)
      : 0;
    return {
      kind: 'trainer',
      appearance: value.appearance as PvpModelDescriptor['appearance'],
      gender: value.gender as PvpModelDescriptor['gender'],
      skin: typeof value.skin === 'string' ? value.skin : undefined,
      form,
      formColor,
    };
  }
  if (value.kind === 'monster') {
    if (typeof value.typeName !== 'string' || value.typeName.length < 1 || value.typeName.length > 80
        || typeof value.evolved !== 'boolean') {
      throw new Error('相手のモンスター表示情報が正しくありません。');
    }
    // loop13: 旧名の表示情報を新名へ寄せる
    const resolvedTypeName = (typeof (window as any).resolveMonsterTypeNameAlias === 'function')
      ? (window as any).resolveMonsterTypeNameAlias(value.typeName) : value.typeName;
    return { kind: 'monster', typeName: resolvedTypeName, evolved: value.evolved };
  }
  if (value.color !== undefined && (!Number.isInteger(value.color) || Number(value.color) < 0 || Number(value.color) > 0xffffff)) {
    throw new Error('相手のキャラクター色が正しくありません。');
  }
  return { kind: 'generic', color: value.color === undefined ? undefined : Number(value.color) };
}

function pvpReadRemoteTeam(value: unknown): PvpTeam {
  if (!pvpIsRecord(value) || typeof value.name !== 'string' || value.name.length < 1 || value.name.length > 40
      || !Array.isArray(value.fighters) || value.fighters.length < 1 || value.fighters.length > PVP_MAX_FIGHTERS) {
    throw new Error('相手のパーティ情報が正しくありません。');
  }

  const fighters = value.fighters.map((entry): PvpFighter => {
    // 2026/12/15 修正(夜間バグ探し第3周): 正規の送信値はHP/MP/すばやさが整数で、
    // 名前と属性は必ず入る。小数・空名・属性なしは検証漏れとして弾く
    // (攻撃力だけは鮮度倍率で小数になるため有限値のまま通す)。
    if (!pvpIsRecord(entry) || typeof entry.name !== 'string' || entry.name.length < 1 || entry.name.length > 40
        || !Number.isInteger(entry.hp) || !Number.isInteger(entry.maxHp) || !Number.isFinite(entry.atk)
        || !Number.isInteger(entry.mp) || !Number.isInteger(entry.maxMp) || !Number.isInteger(entry.spd)
        || !Number.isFinite(entry.critChance) || !Array.isArray(entry.skills)
        || entry.skills.length > PVP_CAP_SKILL_COUNT
        || Number(entry.maxHp) <= 0 || Number(entry.maxHp) > PVP_CAP_MAX_HP
        || Number(entry.hp) < 0 || Number(entry.hp) > Number(entry.maxHp)
        || Number(entry.maxMp) < 0 || Number(entry.maxMp) > PVP_CAP_MAX_MP
        || Number(entry.mp) < 0 || Number(entry.mp) > Number(entry.maxMp)
        || Number(entry.atk) < 0 || Number(entry.atk) > PVP_CAP_ATK
        || Number(entry.spd) < 0 || Number(entry.spd) > PVP_CAP_SPD
        || Number(entry.critChance) < 0 || Number(entry.critChance) > 1
        || typeof entry.element !== 'string'
        || !['fire', 'water', 'nature', 'dark', 'light'].includes(entry.element)) {
      throw new Error('相手のキャラクター情報が正しくありません。');
    }
    const skills = entry.skills.map((rawSkill): PvpSkill => {
      // 補助技の数値も上限チェックする (2026/12/07)。未設定の数値は undefined のまま通す。
      const optNum = (value: unknown, min: number, max: number): number | undefined => {
        if (value === undefined) return undefined;
        if (!Number.isFinite(value) || Number(value) < min || Number(value) > max) {
          throw new Error('相手の技情報が正しくありません。');
        }
        return Number(value);
      };
      const optTurns = (value: unknown): number | undefined => {
        // ターン数は正規では1以上の整数。0は解決側で既定値(2〜3)に化けるため弾く。
        if (value === undefined) return undefined;
        if (!Number.isInteger(value) || Number(value) < 1 || Number(value) > PVP_CAP_SKILL_TURNS) {
          throw new Error('相手の技情報が正しくありません。');
        }
        return Number(value);
      };
      const optPosNum = (value: unknown, max: number): number | undefined => {
        // 割合・倍率の0は既定値に化けたり別効果になったりするため、入っているなら正の値だけ通す
        const num = optNum(value, 0, max);
        if (num !== undefined && num <= 0) throw new Error('相手の技情報が正しくありません。');
        return num;
      };
      const optFlag = (value: unknown): boolean | undefined => {
        if (value === undefined) return undefined;
        if (typeof value !== 'boolean') throw new Error('相手の技情報が正しくありません。');
        return value ? true : undefined;
      };
      if (!pvpIsRecord(rawSkill) || typeof rawSkill.id !== 'string' || rawSkill.id.length < 1 || rawSkill.id.length > 40
          || typeof rawSkill.name !== 'string' || rawSkill.name.length < 1 || rawSkill.name.length > 40
          || typeof rawSkill.element !== 'string' || !Number.isFinite(rawSkill.dmgMult)
          || !Number.isFinite(rawSkill.critChance) || !Number.isInteger(rawSkill.mpCost)
          || !['fire', 'water', 'nature', 'dark', 'light'].includes(rawSkill.element)
          || Number(rawSkill.dmgMult) < 0 || Number(rawSkill.dmgMult) > PVP_CAP_SKILL_DMG_MULT
          || Number(rawSkill.critChance) < 0
          || Number(rawSkill.critChance) > 1 || Number(rawSkill.mpCost) < 0
          || Number(rawSkill.mpCost) > PVP_CAP_SKILL_MP_COST) {
        throw new Error('相手の技情報が正しくありません。');
      }
      // 役割と対象モードの組み合わせは正規の導出 (pvpSkillTargetMode) と同じ範囲だけ通す
      const roleModes: Record<string, string[]> = {
        attack: ['enemy'],
        debuff: ['enemy', 'enemyAll'],
        heal: ['ally', 'allyAll'],
        buff: ['ally', 'allyAll', 'self'],
        revive: ['fainted', 'faintedAll'],
        taunt: ['self'],
      };
      if (typeof rawSkill.role !== 'string' || typeof rawSkill.targetMode !== 'string'
          || !roleModes[rawSkill.role]?.includes(rawSkill.targetMode)) {
        throw new Error('相手の技情報が正しくありません。');
      }
      return {
        id: rawSkill.id,
        name: rawSkill.name,
        element: rawSkill.element as ElementKey,
        dmgMult: Number(rawSkill.dmgMult),
        critChance: Number(rawSkill.critChance),
        mpCost: Number(rawSkill.mpCost),
        baseMpCost: (() => { const v = optNum(rawSkill.baseMpCost, 0, PVP_CAP_SKILL_MP_COST); return v === undefined ? Number(rawSkill.mpCost) : v; })(),
        role: rawSkill.role as PvpSkillRole,
        targetMode: rawSkill.targetMode as PvpTargetMode,
        healPct: optPosNum(rawSkill.healPct, PVP_CAP_SKILL_PCT),
        revivePct: optPosNum(rawSkill.revivePct, PVP_CAP_SKILL_PCT),
        atkBuffMult: optNum(rawSkill.atkBuffMult, 1, PVP_CAP_SKILL_BUFF_MULT),
        defBuffMult: optNum(rawSkill.defBuffMult, 0.1, 1),
        spdBuffMult: optNum(rawSkill.spdBuffMult, 1, PVP_CAP_SKILL_BUFF_MULT),
        critBuffPct: optPosNum(rawSkill.critBuffPct, 1),
        buffTurns: optTurns(rawSkill.buffTurns),
        atkDebuffMult: optNum(rawSkill.atkDebuffMult, 0.1, 1),
        debuffTurns: optTurns(rawSkill.debuffTurns),
        hitRate: optNum(rawSkill.hitRate, 0, 1),
        bindTarget: optFlag(rawSkill.bindTarget),
        tauntTurns: optTurns(rawSkill.tauntTurns),
        selfDefBuffMult: optNum(rawSkill.selfDefBuffMult, 0.1, 1),
        confuseChance: optNum(rawSkill.confuseChance, 0, 1),
        confuseTurns: optTurns(rawSkill.confuseTurns),
        angerChance: optNum(rawSkill.angerChance, 0, 1),
        angerTurns: optTurns(rawSkill.angerTurns),
        glareChance: optNum(rawSkill.glareChance, 0, 1),
        glareTurns: optTurns(rawSkill.glareTurns),
        poisonChance: optNum(rawSkill.poisonChance, 0, 1),
        poisonTurns: optTurns(rawSkill.poisonTurns),
        poisonPct: optPosNum(rawSkill.poisonPct, PVP_CAP_SKILL_POISON_PCT),
        cleanseSelf: optFlag(rawSkill.cleanseSelf),
        bindTurns: optTurns(rawSkill.bindTurns),
        defDebuffMult: optNum(rawSkill.defDebuffMult, 1, 5),
        spdDebuffMult: optNum(rawSkill.spdDebuffMult, 0.1, 1),
        burnChance: optNum(rawSkill.burnChance, 0, 1),
        burnTurns: optTurns(rawSkill.burnTurns),
        burnPct: optPosNum(rawSkill.burnPct, PVP_CAP_SKILL_POISON_PCT),
        lifestealPct: optPosNum(rawSkill.lifestealPct, 1),
        cleanse: (() => {
          if (rawSkill.cleanse === undefined) return undefined;
          if (rawSkill.cleanse !== 'target' && rawSkill.cleanse !== 'all') {
            throw new Error('相手の技情報が正しくありません。');
          }
          return rawSkill.cleanse;
        })(),
        mpRestore: (() => {
          if (rawSkill.mpRestore === undefined) return undefined;
          if (!Number.isInteger(rawSkill.mpRestore) || Number(rawSkill.mpRestore) < 1
              || Number(rawSkill.mpRestore) > PVP_CAP_SKILL_MP_COST) {
            throw new Error('相手の技情報が正しくありません。');
          }
          return Number(rawSkill.mpRestore);
        })(),
        counterTurns: optTurns(rawSkill.counterTurns),
        counterMult: optNum(rawSkill.counterMult, 0, 5),
        coverTurns: optTurns(rawSkill.coverTurns),
        coverMult: optNum(rawSkill.coverMult, 0.1, 1),
        chargeMult: optPosNum(rawSkill.chargeMult, PVP_CAP_SKILL_DMG_MULT),
        mimic: optFlag(rawSkill.mimic),
        desperate: optFlag(rawSkill.desperate),
        nutritionGain: optPosNum(rawSkill.nutritionGain, 3),
        motion: (typeof rawSkill.motion === 'string'
          && ['spin', 'heal', 'buff', 'jump', 'slash', 'debuff', 'smash', 'revive', 'guard', 'fishing'].includes(rawSkill.motion))
          ? rawSkill.motion : undefined,
        explosion: optFlag(rawSkill.explosion),
        selfDamagePct: optPosNum(rawSkill.selfDamagePct, 0.5),
      };
    });
    if (new Set(skills.map((entrySkill) => entrySkill.id)).size !== skills.length) {
      throw new Error('相手の技情報が正しくありません。');
    }
    // モデル情報は正規の送信では必ず入る。無い場合に名前から推測すると、
    // 名前だけ「うに大王」にしてとげの反撃を付けられてしまうため弾く。
    if (entry.model === undefined) {
      throw new Error('相手のキャラクター表示情報が正しくありません。');
    }
    const model = pvpReadModelDescriptor(entry.model, entry.name);
    if (model.kind === 'monster' && model.typeName === 'うに大王'
        && !((entry.name === 'うに大王' || entry.name === '深海のうに大王') && entry.element === 'water')) {
      throw new Error('相手のキャラクター表示情報が正しくありません。');
    }
    return {
      name: entry.name,
      level: (() => { const v = Number((entry as any).level); return Number.isInteger(v) && v >= 1 && v <= 300 ? v : 1; })(),
      element: entry.element as ElementKey,
      hp: Number(entry.hp),
      maxHp: Number(entry.maxHp),
      mp: Number(entry.mp),
      maxMp: Number(entry.maxMp),
      atk: Number(entry.atk),
      spd: Number(entry.spd),
      critChance: Number(entry.critChance),
      skills,
      model,
    };
  });
  if (!fighters.some((fighter) => fighter.hp > 0)) {
    throw new Error('相手のパーティにHPが残っているキャラクターがいません。');
  }
  return { name: value.name, fighters };
}

// H-8: WSテキストping。サーバーのpingフレームはCloudflare経由で届かず
// ロビー待機で無通信切断されるため、接続中は25秒ごとに {"type":"ping"} を
// 送る(サーバーは中継せず消費し、無受信180秒でゾンビとして閉じる)。
const PVP_PING_INTERVAL_MS = 25000;
let pvpPingTimer: number | null = null;

function pvpStartPing(socket: WebSocket): void {
  pvpStopPing();
  pvpPingTimer = window.setInterval(() => {
    if (pvpSocket !== socket || socket.readyState !== WebSocket.OPEN) { pvpStopPing(); return; }
    try { socket.send(JSON.stringify({ type: 'ping' })); } catch (err) { pvpStopPing(); }
  }, PVP_PING_INTERVAL_MS);
}

function pvpStopPing(): void {
  if (pvpPingTimer !== null) { window.clearInterval(pvpPingTimer); pvpPingTimer = null; }
}

function pvpSend(message: object): void {
  if (!pvpSocket || pvpSocket.readyState !== WebSocket.OPEN) {
    throw new Error('通信が切れました。もう一度部屋に入り直してください。');
  }
  pvpSocket.send(JSON.stringify(message));
}

function pvpSendHello(): void {
  pvpHelloSent = true;
  pvpLocalNonce = pvpRandomNonce();
  pvpSend({ t: 'hello', v: PVP_VERSION, nonce: pvpLocalNonce, name: pvpLocalName });
}

function pvpSendParty(): void {
  if (!pvpLocalTeam) pvpLocalTeam = pvpBuildLocalTeam();
  pvpSend({ t: 'party', fighters: pvpLocalTeam.fighters });
}

function pvpOwnSide(): PvpSide {
  return pvpParent ? 'parent' : 'child';
}

function pvpOtherSide(): PvpSide {
  return pvpParent ? 'child' : 'parent';
}

function pvpIsLocalSide(side: PvpSide): boolean {
  return (side === 'parent') === pvpParent;
}

function pvpCloneState(state: PvpBattleState): PvpBattleState {
  return {
    parent: pvpCloneTeam(state.parent), child: pvpCloneTeam(state.child), round: state.round,
    lastSkillBySide: state.lastSkillBySide ? {
      parent: state.lastSkillBySide.parent ? { skill: { ...state.lastSkillBySide.parent.skill }, fighterIdx: state.lastSkillBySide.parent.fighterIdx } : undefined,
      child: state.lastSkillBySide.child ? { skill: { ...state.lastSkillBySide.child.skill }, fighterIdx: state.lastSkillBySide.child.fighterIdx } : undefined,
    } : undefined,
  };
}

function pvpStartBattle(): void {
  if (!pvpLocalTeam || !pvpRemoteTeam || pvpRemoteNonce === null || pvpBattleState) return;
  // 2026/12/09 追加(戦闘リタイア): 前の対戦のリタイア状態を持ち越さない
  if (typeof (window as any).resetBattleRetireState === 'function') (window as any).resetBattleRetireState();
  pvpParent = pvpLocalNonce > pvpRemoteNonce;
  pvpBattleState = {
    parent: pvpParent ? pvpLocalTeam : pvpRemoteTeam,
    child: pvpParent ? pvpRemoteTeam : pvpLocalTeam,
    round: 1,
  };
  // 2026/12/04 追加(段階4 C-2): 戦闘開始時の状態リセットを、本編の actuallyStartBattle と
  // 同じく開始経路で必ず通す。対戦は別系統(PvpFighter)なので、専用の
  // resetPvpFighterBattleStatus を両チーム全員に呼ぶ(通常は作り直した直後で何も付いていない)。
  pvpBattleState.parent.fighters.forEach(resetPvpFighterBattleStatus);
  pvpBattleState.child.fighters.forEach(resetPvpFighterBattleStatus);
  try {
    pvpMountBattleStage();
    const ownTeam = pvpBattleState[pvpOwnSide()];
    const otherTeam = pvpBattleState[pvpOtherSide()];
    if (typeof window.startRoomBattlePresentation !== 'function') {
      throw new Error('3D対戦の準備ができていません。ゲームを再読み込みしてください。');
    }
    window.startRoomBattlePresentation(ownTeam.fighters, otherTeam.fighters);
    // パーティ交換用に張った60秒のタイマーが残ったままだと、最初の行動を考えている間に対戦が中止されてしまう
    pvpClearTimeout();
    pvpView = pvpCloneState(pvpBattleState);
    pvpApplyBackground(PVP_DEFAULT_BG_STAGE);
    pvpBuildBackgroundList();
    if (pvpSetup) pvpSetup.hidden = true;
    if (pvpBattle) pvpBattle.hidden = false;
    document.getElementById('enemy-target-row')?.addEventListener('click', pvpOnEnemyRowClick);
    document.getElementById('battle-stage-wrap')?.addEventListener('click', pvpOnStageClick);
    pvpSetStatus(`${pvpRemoteName} と対戦中`);
    // 2026/12/04 追加(BGM監査): 対戦中も戦闘BGMへ切り替える。
    // 以前は対戦だけBGMの切り替えが無く、島の曲が対戦中も流れ続けていた。
    // 2026/12/16 変更(BGM8曲): 対戦専用曲 音楽の卵「ファイッ」へ(アリーナ・トレーナー戦と共通。協力には広げない)。
    if (typeof (window as any).playBgm === 'function' && (window as any).BGM_PATHS) {
      (window as any).playBgm((window as any).BGM_PATHS.fight || (window as any).BGM_PATHS.battle);
    }
    pvpStopTimerHud();
    pvpTimerHandle = window.setInterval(pvpUpdateTimerHud, 250);
    pvpBeginCommands();
  } catch (error) {
    pvpExitBattleStage();
    throw error;
  }
}

function pvpAppendLog(message: string): void {
  if (!pvpLog) return;
  const item = document.createElement('li');
  item.textContent = message;
  pvpLog.appendChild(item);
  while (pvpLog.children.length > 40) pvpLog.firstElementChild?.remove();
  pvpLog.scrollTop = pvpLog.scrollHeight;
}

/* ---------- 背景(通常戦闘のステージ背景から、ふたりで選ぶ) ---------- */

function pvpBackgroundStages(): Array<{ no: number; name: string }> {
  // 周BJ: 未解放ステージの名前・背景は選択画面に出さない
  // (相手から届いた未解放背景もこのリストで引けず無視される)。
  return typeof STAGES !== 'undefined'
    ? STAGES.filter((stage) => stage.unlocked).map((stage) => ({ no: stage.no, name: stage.name }))
    : [];
}

function pvpApplyBackground(stageNo: number): void {
  pvpBgStage = stageNo;
  window.setRoomBattleBackground?.(stageNo);
  pvpBgList?.querySelectorAll<HTMLButtonElement>('button[data-stage]').forEach((button) => {
    const selected = Number(button.dataset.stage) === stageNo;
    button.setAttribute('aria-checked', String(selected));
    button.classList.toggle('is-selected', selected);
  });
}

function pvpBuildBackgroundList(): void {
  if (!pvpBgList) return;
  const colors = typeof STAGE_THEME_COLORS !== 'undefined' ? STAGE_THEME_COLORS : {};
  const fallback = typeof STAGE_THEME_DEFAULT !== 'undefined' ? STAGE_THEME_DEFAULT : ['#9aa3ad', '#5f6870'];
  pvpBgList.replaceChildren(...pvpBackgroundStages().map((stage) => {
    const [top, bottom] = colors[stage.no] || fallback;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pvp-bg-option';
    button.dataset.stage = String(stage.no);
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', 'false');
    const chip = document.createElement('span');
    chip.className = 'pvp-bg-chip';
    chip.style.background = `linear-gradient(180deg, ${top}, ${bottom})`;
    chip.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.className = 'pvp-bg-name';
    label.textContent = stage.name;
    button.append(chip, label);
    return button;
  }));
  pvpApplyBackground(pvpBgStage);
}

function pvpPickBackground(stageNo: number): void {
  if (!pvpBattleState || pvpFinished || stageNo === pvpBgStage) return;
  const stage = pvpBackgroundStages().find((entry) => entry.no === stageNo);
  if (!stage) return;
  try {
    pvpSend({ t: 'bg', stage: stageNo });
  } catch (error) {
    pvpSetStatus(error instanceof Error ? error.message : '背景を相手に送れませんでした。');
    return;
  }
  pvpApplyBackground(stageNo);
  pvpAppendLog(`背景を「${stage.name}」に変えました。`);
  if (pvpBgPanel) pvpBgPanel.hidden = true;
  pvpBgButton?.setAttribute('aria-expanded', 'false');
}

function pvpReceiveBackground(stageNo: unknown): void {
  if (!pvpBattleState || pvpFinished) return;
  const stage = pvpBackgroundStages().find((entry) => entry.no === stageNo);
  // 背景は見た目だけなので、不正な指定で対戦を中断せず無視する
  if (!stage) return;
  if (stage.no === pvpBgStage) return;
  pvpApplyBackground(stage.no);
  pvpAppendLog(`${pvpRemoteName} が背景を「${stage.name}」に変えました。`);
}

/* ---------- 画面(通常戦闘と同じ味方HPカード・敵ターゲット行) ---------- */

function pvpHpClass(ratio: number): string {
  return ratio < 0.25 ? 'critical' : ratio < 0.5 ? 'low' : '';
}
function pvpBarWidthText(value: number, max: number): string {
  if (!(max > 0) || !(value > 0)) return '0%';
  return (Math.round(Math.min(100, (value / max) * 100) * 100) / 100) + '%';
}

function pvpCreateAllyCard(fighter: PvpFighter, idx: number, active: boolean): HTMLElement {
  const ratio = fighter.maxHp > 0 ? Math.max(0, fighter.hp / fighter.maxHp) : 0;
  const hpNum = Math.max(0, Math.ceil(fighter.hp));
  const state = ratio < 0.25 ? 'critical' : ratio < 0.5 ? 'low' : 'safe';

  const card = document.createElement('div');
  card.className = `ally-card${fighter.hp <= 0 ? ' fainted' : ''}${active ? ' active' : ''} hp-state-${state}`;
  card.dataset.idx = String(idx);
  card.setAttribute('aria-label', `${fighter.name} HP ${hpNum}/${Math.ceil(fighter.maxHp)}`);

  const left = document.createElement('div');
  left.className = 'ally-card-left';
  const iconWrap = document.createElement('div');
  iconWrap.className = 'ally-card-icon-wrap';
  iconWrap.style.position = 'relative';
  const meta = pvpOwnMeta[idx];
  if (meta?.icon) {
    const icon = document.createElement('img');
    icon.className = 'ally-card-icon';
    icon.src = meta.icon;
    icon.alt = fighter.name;
    iconWrap.appendChild(icon);
  }
  left.appendChild(iconWrap);
  if (meta?.level) {
    const level = document.createElement('div');
    level.className = 'ally-card-level';
    level.textContent = `Lv.${meta.level}`;
    left.appendChild(level);
  }

  const body = document.createElement('div');
  body.className = 'ally-card-body';
  const name = document.createElement('div');
  name.className = 'ally-card-name';
  name.textContent = fighter.name;

  const hpRow = document.createElement('div');
  hpRow.className = 'hp-row';
  const hpLabel = document.createElement('div');
  hpLabel.className = 'hp-label';
  hpLabel.textContent = 'HP';
  const hpOuter = document.createElement('div');
  hpOuter.className = 'hpbar-outer small';
  // フィル要素は常に置き、生存中(alive)だけ最小幅を効かせる。
  // 要素を保持して幅だけ変えることで遷移が効き、微量HPも空に見えない。
  const hpInner = document.createElement('div');
  hpInner.className = `hpbar-inner${fighter.hp > 0 ? ' alive' : ''} ${pvpHpClass(ratio)}`.trim();
  hpInner.style.width = pvpBarWidthText(fighter.hp, fighter.maxHp);
  hpOuter.appendChild(hpInner);
  const hpValue = document.createElement('div');
  hpValue.className = 'hp-num';
  hpValue.textContent = String(hpNum);
  hpRow.append(hpLabel, hpOuter, hpValue);

  const apRow = document.createElement('div');
  apRow.className = 'ap-row';
  const apLabel = document.createElement('div');
  apLabel.className = 'ap-label';
  apLabel.textContent = 'MP';
  const apOuter = document.createElement('div');
  apOuter.className = 'ap-bar-outer';
  const apInner = document.createElement('div');
  apInner.className = 'ap-inner' + (fighter.mp > 0 ? ' alive' : '');
  apInner.style.width = pvpBarWidthText(fighter.mp, fighter.maxMp);
  apOuter.appendChild(apInner);
  const apValue = document.createElement('div');
  apValue.className = 'ap-val';
  apValue.textContent = String(Math.floor(fighter.mp));
  apRow.append(apLabel, apOuter, apValue);

  body.append(name, hpRow, apRow);
  const badges = pvpStatusBadges(fighter);
  if (badges.length > 0) {
    const status = document.createElement('div');
    status.className = 'ally-card-status';
    pvpRenderStatusBadges(status, badges);
    body.appendChild(status);
  }
  if (pvpAllyTargetPick && !pvpIsLocked()) { // 周BJ: ロック中は対象強調しない
    const eligible = pvpAllyTargetPick.mode === 'ally' ? fighter.hp > 0 : fighter.hp <= 0;
    if (eligible) card.classList.add('pvp-targetable');
  }
  card.append(left, body);
  return card;
}

/** カード・チップに出す状態表示 (バフ・デバフ・状態異常と残りターン) */
// 2026/12/11 修正(夜間点検): 通常戦闘のバッジ (バフ=青・丸・▲ / デバフ=赤・角・▼、
// 残りターンは「あと○」) と見分け方をそろえる。以前は文字の羅列だけで、
// 数字が効果量にも見えていた。
type PvpStatusBadge = { label: string; kind: 'buff' | 'debuff' | 'neutral'; dir?: 'up' | 'down'; turns: number | null };
function pvpStatusBadges(fighter: PvpFighter): PvpStatusBadge[] {
  const badges: PvpStatusBadge[] = [];
  if (fighter.defending) badges.push({ label: 'ぼうぎょ中', kind: 'buff', turns: null });
  if ((fighter.atkBuffTurns || 0) > 0) badges.push({ label: '攻', kind: 'buff', dir: 'up', turns: fighter.atkBuffTurns! });
  if ((fighter.defBuffTurns || 0) > 0) {
    // defBuffMult は被ダメージ倍率。1超は守りが弱くなる側 (通常戦闘バッジと同じ向き判定)
    const defDown = (fighter.defBuffMult ?? 1) > 1;
    badges.push({ label: '守', kind: defDown ? 'debuff' : 'buff', dir: defDown ? 'down' : 'up', turns: fighter.defBuffTurns! });
  }
  if ((fighter.spdBuffTurns || 0) > 0 && (fighter.spdBuffMult ?? 1) >= 1) badges.push({ label: '速', kind: 'buff', dir: 'up', turns: fighter.spdBuffTurns! });
  if ((fighter.critBuffTurns || 0) > 0) badges.push({ label: '会心', kind: 'buff', dir: 'up', turns: fighter.critBuffTurns! });
  if ((fighter.atkDebuffTurns || 0) > 0) badges.push({ label: '攻', kind: 'debuff', dir: 'down', turns: fighter.atkDebuffTurns! });
  if ((fighter.tauntTurns || 0) > 0) badges.push({ label: '挑発中', kind: 'neutral', turns: fighter.tauntTurns! }); // 周AU: 通常戦闘・状態文法と同じ中立(狙われやすさは有利不利どちらでもない)
  if (fighter.bound || (fighter.boundTurns || 0) > 0) badges.push({ label: '足止め', kind: 'debuff', turns: (fighter.boundTurns || 0) > 1 ? fighter.boundTurns! : null });
  if ((fighter.confuseTurns || 0) > 0) badges.push({ label: 'こんらん', kind: 'debuff', turns: fighter.confuseTurns! });
  if ((fighter.angerTurns || 0) > 0) badges.push({ label: 'おこり', kind: 'debuff', turns: fighter.angerTurns! });
  if ((fighter.glareTurns || 0) > 0) badges.push({ label: 'にらみ', kind: 'debuff', turns: fighter.glareTurns! });
  if ((fighter.dotTurns || 0) > 0) badges.push({ label: fighter.dotLabel || 'どく', kind: 'debuff', turns: fighter.dotTurns! });
  if ((fighter.defDebuffTurns || 0) > 0) badges.push({ label: '守', kind: 'debuff', dir: 'down', turns: fighter.defDebuffTurns! });
  if ((fighter.spdBuffTurns || 0) > 0 && (fighter.spdBuffMult ?? 1) < 1) badges.push({ label: '速', kind: 'debuff', dir: 'down', turns: fighter.spdBuffTurns! });
  if ((fighter.counterStanceTurns || 0) > 0) badges.push({ label: '反撃の構え', kind: 'buff', turns: fighter.counterStanceTurns! });
  if ((fighter.coverTurns || 0) > 0) badges.push({ label: 'かばう中', kind: 'buff', turns: fighter.coverTurns! });
  if (fighter.chargingSkillId) badges.push({ label: 'ため中', kind: 'buff', turns: null });
  // loop41: ぼうぎょ中は冒頭で通常戦闘と同じ位置に出している。
  // loop22で末尾にも足していたため、同じバッジが2つ並んでいた。
  return badges;
}

/** PvP バッジを通常戦闘と同じ形 (status-badge) で描く */
function pvpRenderStatusBadges(container: HTMLElement, badges: PvpStatusBadge[], compact?: boolean): void {
  container.classList.add('status-badges');
  if (compact) container.classList.add('compact');
  for (const b of badges) {
    const span = document.createElement('span');
    span.className = `status-badge status-badge-${b.kind}`;
    span.dataset.kind = b.kind;
    span.style.setProperty('--badge-color', `var(${b.kind === 'buff' ? '--blue' : b.kind === 'neutral' ? '--white' : '--red'})`); // 周AU: 中立は通常戦闘と同じ白
    const detail = `${b.label}${b.dir ? (b.dir === 'up' ? 'アップ' : 'ダウン') : ''}${b.turns != null ? `・のこり${b.turns}ターン` : ''}`;
    span.title = detail;
    span.setAttribute('aria-label', detail);
    span.dataset.statusDetail = detail;
    if (b.dir) {
      const dir = document.createElement('span');
      dir.className = 'status-badge-dir';
      dir.setAttribute('aria-hidden', 'true');
      dir.textContent = b.dir === 'up' ? '▲' : '▼';
      span.appendChild(dir);
    }
    span.appendChild(document.createTextNode(b.label));
    if (b.turns != null) {
      const turns = document.createElement('span');
      turns.className = 'status-badge-turns';
      turns.textContent = `あと${b.turns}`;
      span.appendChild(turns);
    }
    container.appendChild(span);
  }
}

function pvpStatusBadgesText(badges: PvpStatusBadge[]): string {
  return badges.map((b) => `${b.label}${b.dir ? (b.dir === 'up' ? '▲' : '▼') : ''}${b.turns != null ? `あと${b.turns}` : ''}`).join(' ');
}

function pvpRenderAllyCards(): void {
  const list = document.getElementById('ally-hp-list');
  if (!list || !pvpView) return;
  const activeIdx = pvpActiveFighterIdx();
  const fighters = pvpView[pvpOwnSide()].fighters;
  // 既存カードを保持してバー幅だけ更新する(作り直すと遷移が効かない)
  const signature = fighters.map((fighter, idx) => `${fighter.name}:${pvpOwnMeta[idx]?.icon || ''}:${pvpOwnMeta[idx]?.level || ''}`).join('|');
  const existing = Array.from(list.querySelectorAll('.ally-card')) as HTMLElement[];
  if ((list as any)._pvpCardSignature === signature && existing.length === fighters.length
    && existing.every((card) => card.dataset.idx !== undefined && card.querySelector('.hpbar-inner') && card.querySelector('.ap-inner'))) {
    fighters.forEach((fighter, idx) => {
      const card = existing[idx] as HTMLElement; // 長さ一致を確認済み
      const ratio = fighter.maxHp > 0 ? Math.max(0, fighter.hp / fighter.maxHp) : 0;
      const state = ratio < 0.25 ? 'critical' : ratio < 0.5 ? 'low' : 'safe';
      card.className = `ally-card${fighter.hp <= 0 ? ' fainted' : ''}${idx === activeIdx ? ' active' : ''} hp-state-${state}`;
      card.dataset.idx = String(idx);
      card.setAttribute('aria-label', `${fighter.name} HP ${Math.max(0, Math.ceil(fighter.hp))}/${Math.ceil(fighter.maxHp)}`);
      const hpBar = card.querySelector('.hpbar-inner') as HTMLElement;
      hpBar.className = `hpbar-inner${fighter.hp > 0 ? ' alive' : ''} ${pvpHpClass(ratio)}`.trim();
      hpBar.style.width = pvpBarWidthText(fighter.hp, fighter.maxHp);
      const hpNumEl = card.querySelector('.hp-num');
      if (hpNumEl) hpNumEl.textContent = String(Math.max(0, Math.ceil(fighter.hp)));
      const apBar = card.querySelector('.ap-inner') as HTMLElement;
      apBar.className = 'ap-inner' + (fighter.mp > 0 ? ' alive' : '');
      apBar.style.width = pvpBarWidthText(fighter.mp, fighter.maxMp);
      const apValEl = card.querySelector('.ap-val');
      if (apValEl) apValEl.textContent = String(Math.floor(fighter.mp));
      const body = card.querySelector('.ally-card-body') as HTMLElement | null;
      let status = card.querySelector('.ally-card-status') as HTMLElement | null;
      const badges = pvpStatusBadges(fighter);
      if (badges.length > 0 && body) {
        if (!status) { status = document.createElement('div'); status.className = 'ally-card-status'; body.appendChild(status); }
        status.replaceChildren();
        pvpRenderStatusBadges(status, badges);
      } else if (status) status.remove();
      if (pvpAllyTargetPick && !pvpIsLocked()) {
        const eligible = pvpAllyTargetPick.mode === 'ally' ? fighter.hp > 0 : fighter.hp <= 0;
        card.classList.toggle('pvp-targetable', eligible);
      }
    });
    return;
  }
  (list as any)._pvpCardSignature = signature;
  list.replaceChildren(...fighters.map(
    (fighter, idx) => pvpCreateAllyCard(fighter, idx, idx === activeIdx),
  ));
}

function pvpRenderEnemyRow(): void {
  const row = document.getElementById('enemy-target-row');
  if (!row || !pvpView) return;
  const commanding = !pvpIsLocked();
  row.style.display = 'flex';
  const fighters = pvpView[pvpOtherSide()].fighters;
  // 既存チップを保持してバー幅だけ更新する(作り直すと遷移が効かない)
  const signature = fighters.map((fighter) => fighter.name).join('|');
  const existing = Array.from(row.querySelectorAll('.enemy-target-chip')) as HTMLElement[];
  if ((row as any)._pvpChipSignature === signature && existing.length === fighters.length
    && existing.every((chip) => chip.dataset.hpPct === undefined && chip.querySelector('.hpbar-inner'))) {
    fighters.forEach((fighter, idx) => {
      const chip = existing[idx] as HTMLElement; // 長さ一致を確認済み
      const alive = fighter.hp > 0;
      const isTarget = commanding && alive && idx === pvpTargetIdx;
      const ratio = fighter.maxHp > 0 ? Math.max(0, fighter.hp / fighter.maxHp) : 0;
      chip.className = `enemy-target-chip${isTarget ? ' active' : ''}${alive ? '' : ' fainted'}`;
      chip.dataset.idx = String(idx);
      chip.title = `${fighter.name}：${alive ? `HP ${Math.ceil(fighter.hp)}/${Math.ceil(fighter.maxHp)}` : 'たおれた'}`;
      const badges = pvpStatusBadges(fighter);
      if (badges.length > 0) chip.title += ` / ${pvpStatusBadgesText(badges)}`;
      chip.setAttribute('aria-label', `${fighter.name}：${alive ? `HP ${Math.ceil(fighter.hp)}/${Math.ceil(fighter.maxHp)}` : 'たおれた'}` + (isTarget ? ' ロック中' : ''));
      const lockEl = chip.querySelector('.enemy-target-lock');
      if (isTarget && !lockEl) {
        const lock = document.createElement('span');
        lock.className = 'enemy-target-lock';
        lock.setAttribute('aria-hidden', 'true');
        lock.textContent = 'ロック中';
        chip.insertBefore(lock, chip.firstChild);
      }
      if (!isTarget && lockEl) lockEl.remove();
      const bar = chip.querySelector('.hpbar-inner') as HTMLElement;
      bar.className = `hpbar-inner${alive ? ' alive' : ''} ${pvpHpClass(ratio)}`.trim();
      bar.style.width = pvpBarWidthText(fighter.hp, fighter.maxHp);
      let status = chip.querySelector('.enemy-target-status') as HTMLElement | null;
      if (badges.length > 0) {
        if (!status) { status = document.createElement('div'); status.className = 'enemy-target-status'; chip.appendChild(status); }
        status.replaceChildren();
        pvpRenderStatusBadges(status, badges, true);
      } else if (status) status.remove();
    });
    return;
  }
  (row as any)._pvpChipSignature = signature;
  row.replaceChildren(...fighters.map((fighter, idx) => {
    const alive = fighter.hp > 0;
    const isTarget = commanding && alive && idx === pvpTargetIdx;
    const chip = document.createElement('div');
    chip.className = `enemy-target-chip${isTarget ? ' active' : ''}${alive ? '' : ' fainted'}`;
    chip.dataset.idx = String(idx);
    chip.title = `${fighter.name}：${alive ? `HP ${Math.ceil(fighter.hp)}/${Math.ceil(fighter.maxHp)}` : 'たおれた'}`;
    chip.setAttribute('aria-label', chip.title + (isTarget ? ' ロック中' : ''));
    if (isTarget) {
      const lock = document.createElement('span');
      lock.className = 'enemy-target-lock';
      lock.setAttribute('aria-hidden', 'true');
      lock.textContent = 'ロック中';
      chip.appendChild(lock);
    }
    const name = document.createElement('div');
    name.className = 'enemy-target-name';
    name.textContent = fighter.name;
    const outer = document.createElement('div');
    outer.className = 'hpbar-outer mini';
    const inner = document.createElement('div');
    const ratio = fighter.maxHp > 0 ? Math.max(0, fighter.hp / fighter.maxHp) : 0;
    inner.className = `hpbar-inner${alive ? ' alive' : ''} ${pvpHpClass(ratio)}`.trim();
    inner.style.width = pvpBarWidthText(fighter.hp, fighter.maxHp);
    outer.appendChild(inner);
    chip.append(name, outer);
    const badges = pvpStatusBadges(fighter);
    if (badges.length > 0) {
      const status = document.createElement('div');
      status.className = 'enemy-target-status';
      pvpRenderStatusBadges(status, badges, true);
      chip.appendChild(status);
      chip.title += ` / ${pvpStatusBadgesText(badges)}`;
    }
    return chip;
  }));
}

function pvpRefreshHud(): void {
  if (pvpTurnChip && pvpView) pvpTurnChip.textContent = `ターン ${pvpView.round}`;
  pvpRenderAllyCards();
  pvpRenderEnemyRow();
}

/* ---------- コマンド(通常戦闘と同じ「1人ずつ えらぶ」流れ) ---------- */

function pvpIsLocked(): boolean {
  return !pvpBattleState || pvpFinished || pvpResolving || pvpLocalActions !== null;
}

function pvpActiveFighterIdx(): number | null {
  if (pvpIsLocked()) return null;
  return pvpCmdOrder[pvpCmdPicked.length] ?? null;
}

/** いま狙っている相手。たおれていたら、生きている先頭の相手にきりかえる */
function pvpEnsureTarget(): number | null {
  if (!pvpBattleState) return null;
  const enemies = pvpBattleState[pvpOtherSide()].fighters;
  if (pvpTargetIdx !== null && (enemies[pvpTargetIdx]?.hp ?? 0) > 0) return pvpTargetIdx;
  const next = enemies.findIndex((fighter) => fighter.hp > 0);
  pvpTargetIdx = next >= 0 ? next : null;
  return pvpTargetIdx;
}

function pvpBeginCommands(): void {
  if (!pvpBattleState) return;
  pvpCmdOrder = [];
  pvpBattleState[pvpOwnSide()].fighters.forEach((fighter, idx) => {
    if (fighter.hp > 0) pvpCmdOrder.push(idx);
  });
  pvpCmdPicked = [];
  pvpAllyTargetPick = null;
  pvpEnsureTarget();
  pvpAutoPickForced();
  // 2026/12/15 修正(夜間バグ探し第3周): 全員が強制行動で自動確定したときも
  // 送信まで進める (以前は誰も送信せず、両者とも全員強制だと無期限に止まった)。
  if (pvpCmdOrder.length > 0 && pvpCmdPicked.length >= pvpCmdOrder.length) {
    pvpSubmitCommands();
    return;
  }
  pvpUpdateCommandUI();
}

/**
 * 指示できない味方の行動を自動で決める (2026/12/07 補助技対応)。
 * 足止め・にらみ中は行動自体が飛ぶので仮の「ぼうぎょ」を入れ (解決側で構えも取らない)、
 * おこり中は通常攻撃を入れる (対象と倍率は解決側で通常戦闘と同じに決まる)。
 */
function pvpAutoPickForced(): void {
  if (!pvpBattleState) return;
  while (pvpCmdPicked.length < pvpCmdOrder.length) {
    const idx = pvpCmdOrder[pvpCmdPicked.length]!;
    const fighter = pvpBattleState[pvpOwnSide()].fighters[idx]!;
    if (fighter.bound || (fighter.boundTurns || 0) > 0 || (fighter.glareTurns || 0) > 0) {
      pvpCmdPicked.push({ fighterIdx: idx, type: 'defend' });
      continue;
    }
    if ((fighter.angerTurns || 0) > 0) {
      const target = pvpEnsureTarget();
      if (target === null) break;
      pvpCmdPicked.push({ fighterIdx: idx, type: 'attack', targetIdx: target });
      continue;
    }
    // ため中はためた技の発動で自動確定する(対象はためた時点の控え)
    if (fighter.chargingSkillId) {
      // ためた時点の対象が倒れていたら、生きている相手へ切り替えて送る
      const chargeTarget = fighter.chargeTargetIdx;
      const target = (chargeTarget !== undefined
        && (pvpBattleState[pvpOtherSide()].fighters[chargeTarget]?.hp ?? 0) > 0)
        ? chargeTarget : pvpEnsureTarget();
      if (target === null || target === undefined) break;
      pvpCmdPicked.push({ fighterIdx: idx, type: 'skill', targetIdx: target, skillId: fighter.chargingSkillId });
      continue;
    }
    break;
  }
}

function pvpUpdateCommandUI(): void {
  const attack = document.getElementById('btn-normal-atk') as HTMLButtonElement | null;
  const skillButton = document.getElementById('btn-skill') as HTMLButtonElement | null;
  const defend = document.getElementById('btn-defend') as HTMLButtonElement | null;
  const back = document.getElementById('btn-cmd-back') as HTMLButtonElement | null;
  // 2026/12/09 追加(戦闘リタイア): 対戦中もリタイアできる(リタイアした側の敗北)
  const retireBtn = document.getElementById('btn-battle-retire-cmd') as HTMLButtonElement | null;
  if (retireBtn) retireBtn.disabled = !pvpBattleState || pvpFinished;
  const activeIdx = pvpActiveFighterIdx();
  const fighter = activeIdx === null || !pvpBattleState ? null : pvpBattleState[pvpOwnSide()].fighters[activeIdx] ?? null;
  const hasTarget = pvpEnsureTarget() !== null;

  // とくぎパネルは「開いたときの行動キャラ」専用。行動キャラが移ったり操作がロックされたら閉じる
  if (pvpSkillPanelFighter !== null && pvpSkillPanelFighter !== activeIdx) pvpCloseSkillPanel();

  if (attack) attack.disabled = !fighter || !hasTarget || !!pvpAllyTargetPick;
  if (defend) defend.disabled = !fighter || !!pvpAllyTargetPick;
  if (back) back.disabled = pvpIsLocked() || (pvpCmdPicked.length === 0 && !pvpAllyTargetPick);
  if (skillButton) {
    const skillTextEl = document.getElementById('skill-text');
    const badgeEl = document.getElementById('skill-element-badge');
    const skill = fighter?.skills[0];
    if (fighter && skill) {
      const emoji = fighter.element === 'fire' ? '🔥' : fighter.element === 'water' ? '💧'
        : fighter.element === 'nature' ? '🌿' : fighter.element === 'light' ? '✨'
        : fighter.element === 'dark' ? '💀' : '⚡';
      skillButton.className = `btn cmd skill-btn element-${fighter.element}`;
      skillButton.dataset.element = fighter.element;
      if (badgeEl) badgeEl.textContent = emoji;
      if (skillTextEl) skillTextEl.textContent = 'とくぎ！';
      skillButton.title = fighter.skills.length >= 2
        ? `${fighter.skills.map((entry) => entry.name).join(' / ')} から えらべるよ`
        : `${skill.name} （消費MP: ${skill.mpCost}）`;
      // 2026/12/05 変更: ボタンはパネルを開く役目になったので、どれか1つでも使える技があれば押せる
      // (足りない技はパネル側の「つかう」が押せなくなる。通常戦闘のパネルと同じ)
      // 2026/12/07 変更: 味方対象の補助技は敵の対象が無くても使えるため、敵対象の有無では止めない
      skillButton.disabled = !fighter.skills.some((entry) => fighter.mp >= entry.mpCost);
    } else {
      skillButton.className = `btn cmd skill-btn mp-short element-${fighter?.element || 'normal'}`;
      if (badgeEl) badgeEl.textContent = '🔒';
      if (skillTextEl) skillTextEl.textContent = 'とくぎ！';
      skillButton.title = fighter ? 'まだ とくぎを おぼえていないよ' : '';
      skillButton.disabled = true;
    }
  }

  if (fighter && pvpAllyTargetPick) {
    pvpActionStatus(pvpAllyTargetPick.mode === 'fainted'
      ? 'だれを ふっかつさせる？'
      : 'だれに つかう？', 'support');
  } else if (fighter) {
    const confuseNote = (fighter.confuseTurns || 0) > 0 ? '（こんらん中）' : '';
    pvpActionStatus(`「${fighter.name}」は どうする？${confuseNote}`);
  } else if (pvpLocalActions) {
    pvpActionStatus('あいての選択を まっています……', 'support');
  }
  pvpRefreshHud();
}

function pvpChooseAction(type: PvpActionType): void {
  const idx = pvpActiveFighterIdx();
  if (idx === null || !pvpBattleState) return;
  const fighter = pvpBattleState[pvpOwnSide()].fighters[idx];
  if (!fighter) return;

  // とくぎは通常戦闘と同じく、まずパネルを開いて選ぶ (確定はパネルの「つかう」)
  if (type === 'skill') { pvpToggleSkillPanel(); return; }
  if (type === 'defend') {
    pvpCmdPicked.push({ fighterIdx: idx, type: 'defend' });
  } else {
    const target = pvpEnsureTarget();
    if (target === null) return;
    pvpCmdPicked.push({ fighterIdx: idx, type: 'attack', targetIdx: target });
  }
  pvpCloseSkillPanel();
  pvpAutoPickForced();
  if (pvpCmdPicked.length >= pvpCmdOrder.length) pvpSubmitCommands();
  else pvpUpdateCommandUI();
}

/* ---------- とくぎパネル (通常戦闘と同じパネル・同じ操作) ---------- */

function pvpCloseSkillPanel(): void {
  pvpSkillPanelFighter = null;
  pvpSkillPanelChoice = 0;
  if (pvpSkillPanel) pvpSkillPanel.style.display = 'none';
}

function pvpToggleSkillPanel(): void {
  const idx = pvpActiveFighterIdx();
  if (idx === null || !pvpBattleState) return;
  // 味方対象を選んでいる最中は、とくぎボタンで対象選びを取り消してパネルへ戻る
  if (pvpAllyTargetPick) pvpAllyTargetPick = null;
  if (pvpSkillPanelFighter === idx) { pvpCloseSkillPanel(); return; }
  const fighter = pvpBattleState[pvpOwnSide()].fighters[idx];
  if (!fighter || fighter.skills.length === 0) return;
  pvpSkillPanelFighter = idx;
  pvpSkillPanelChoice = 0;
  pvpRenderSkillPanel();
  if (pvpSkillPanel) pvpSkillPanel.style.display = 'flex';
}

/** 通常戦闘の renderSkillPanel と同じ見た目・文言で、対戦用に描く */
function pvpRenderSkillPanel(): void {
  if (pvpSkillPanelFighter === null || !pvpBattleState) return;
  const fighter = pvpBattleState[pvpOwnSide()].fighters[pvpSkillPanelFighter];
  const skill = fighter?.skills[pvpSkillPanelChoice] || fighter?.skills[0];
  if (!fighter || !skill) return;
  const meta = pvpSkillMeta[pvpSkillPanelFighter]?.get(skill.id);
  if (pvpSkillPanelName) pvpSkillPanelName.textContent = skill.name;
  // 2026/12/13 修正(確率表示の合計表示): 会心は通常分 (素の会心率＋
  // 会心バフ。判定 pvpEffCritChance と同じ内訳、上限65%) と合わせた合計を出す。
  // 詳細と選択リストの両方で使うため、説明欄の外で作る
  const pvpCritBaseRate = (fighter.critChance || 0)
    + (((fighter.critBuffTurns || 0) > 0) ? (fighter.critBuffPct || 0) : 0);
  if (pvpSkillPanelDesc) {
    // 全体攻撃の技は対戦では単体が仕様なので、その旨を注記する (攻撃技だけ)
    const aoeNote = skill.role === 'attack' && meta?.aoe ? ' ※対戦では単体' : '';
    const ultNote = meta?.ultimateExtra ? ' ※対戦では追加効果なし' : '';
    // ターン数のある補助技は通常戦闘のパネルと同じ注記を付ける (足止めは数え方が違うので除く)
    // 2026/12/14 修正(朝までのバグ見つけ): かばう・反撃にも注記を出す(通常戦闘と同じ)
    const countsCastTurn = !skill.bindTarget && !!(skill.buffTurns || skill.debuffTurns || skill.tauntTurns || skill.coverTurns || skill.counterTurns);
    const turnNote = countsCastTurn ? ' ※使用ターン含む' : '';
    // 2026/12/09 修正(実機動画の指摘対応): 通常戦闘と同じく「【対象：〇〇】」の途中で折り返さない
    // 2026/12/11 追加(確率表示): 対戦でも通常戦闘と同じ付与確率の表示を出す。
    // 対戦の必殺には追加効果が無いため、技定義側の確率だけが対象になる。
    // 全体デバフ (enemyAll) は対象ごとに判定する (pvp-battle.ts と同じ)。
    // 2026/12/14 修正(朝までのバグ見つけ): 背水の一撃の現在倍率を対戦でも出す
    const desperateLabel = skill.desperate
      ? `【いま ×${(1.2 + (1 - Math.max(0, Math.min(1, fighter.maxHp > 0 ? fighter.hp / fighter.maxHp : 1))) * 1.8).toFixed(2)}】`
      : '';
    const procLabel = desperateLabel || ((typeof window.formatSkillProcLabel === 'function')
      ? window.formatSkillProcLabel(skill as unknown as SkillDef, {
        mainPerTarget: skill.targetMode === 'enemyAll',
        statusPerTarget: skill.targetMode === 'enemyAll',
        critBaseRate: pvpCritBaseRate,
        critCapRate: undefined,
      })
      : '');
    const procTag = procLabel ? `<span class="skill-proc-tag">${escapeHtml(procLabel)}</span>` : '';
    // 2026/12/11 追加(キャラ強さ調整): まねるは直前の味方とくぎ、発酵のめぐみは使えない表示
    const mimicRec = skill.mimic ? pvpBattleState.lastSkillBySide?.[pvpOwnSide() === 'parent' ? 'child' : 'parent'] : undefined;
    const mimicNote = skill.mimic
      ? (mimicRec ? ` まねる技：${mimicRec.skill.name}（MP${(typeof window.skillMpCostForLevel === 'function') ? window.skillMpCostForLevel((mimicRec.skill as any).baseMpCost ?? mimicRec.skill.mpCost ?? 0, fighter.level || 1) : mimicRec.skill.mpCost}）` : ' まねる技なし')
      : '';
    const nutritionNote = skill.nutritionGain ? ' ※対戦では不可' : '';
    pvpSkillPanelDesc.innerHTML = `${escapeHtml(meta?.desc || '')}${escapeHtml(mimicNote)}${escapeHtml(nutritionNote)}${escapeHtml(aoeNote)}${escapeHtml(ultNote)}${escapeHtml(turnNote)}<span class="skill-target-tag">【対象：${escapeHtml(pvpTargetModeLabel(skill.targetMode))}】</span>${procTag}`;
  }
  const pvpMimicRec = skill.mimic ? pvpBattleState.lastSkillBySide?.[pvpOwnSide() === 'parent' ? 'child' : 'parent'] : undefined;
  const pvpEffectiveMpCost = skill.mimic ? (pvpMimicRec ? ((typeof window.skillMpCostForLevel === 'function') ? window.skillMpCostForLevel((pvpMimicRec.skill as any).baseMpCost ?? pvpMimicRec.skill.mpCost ?? 0, fighter.level || 1) : pvpMimicRec.skill.mpCost) : 0) : skill.mpCost;
  if (pvpSkillPanelMp) pvpSkillPanelMp.textContent = skill.mimic && !pvpMimicRec
    ? `ひつようMP: - （のこりMP: ${Math.floor(fighter.mp)}）`
    : `ひつようMP: ${pvpEffectiveMpCost} （のこりMP: ${Math.floor(fighter.mp)}）`;
  if (pvpSkillUseButton) {
    // 蘇生は復活できる味方がいないと使えない (通常戦闘の対象選択と同じ)。
    // 敵対象の技は狙える敵がいないと使えない。
    const ownFighters = pvpBattleState[pvpOwnSide()].fighters;
    const noReviveTarget = (skill.targetMode === 'fainted' || skill.targetMode === 'faintedAll')
      && !ownFighters.some((entry) => entry.hp <= 0);
    const noEnemyTarget = skill.targetMode === 'enemy' && pvpEnsureTarget() === null;
    const mimicBlocked = false; // 一番遅く行動するので記録が無くても選べる(実行時不発)
    // 2026/12/14 修正(朝までのバグ見つけ): まねるは一番遅く行動して記録が変わりうるため、
    // 選択時点の記録技MP不足では無効化しない(通常戦闘と同じ。実行時に不発)。
    pvpSkillUseButton.disabled = !!skill.nutritionGain || mimicBlocked || (!skill.mimic && fighter.mp < pvpEffectiveMpCost) || noReviveTarget || noEnemyTarget;
  }
  if (!pvpSkillPanelList) return;
  if (fighter.skills.length < 2) {
    pvpSkillPanelList.replaceChildren();
    pvpSkillPanelList.style.display = 'none';
    return;
  }
  // 技が2つあるのはボス級の仲間 (ひっさつ + 属性とくぎ) だけ。通常戦闘と同じ選択リストを出す
  pvpSkillPanelList.style.display = '';
  pvpSkillPanelList.replaceChildren(...fighter.skills.map((entry, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `btn skill-choice-btn${i === pvpSkillPanelChoice ? ' selected' : ''}${!entry.mimic && fighter.mp < entry.mpCost ? ' mp-short' : ''}`;
    const tag = document.createElement('span');
    tag.className = 'skill-choice-tag';
    tag.textContent = i === 0 ? 'ひっさつ' : '属性とくぎ';
    const name = document.createElement('span');
    name.className = 'skill-choice-name';
    name.textContent = entry.name;
    // 2026/12/11 追加(確率表示): 選択リストの行にも付与確率を出す (通常戦闘と同じ)
    const entryMimicRec = entry.mimic ? pvpBattleState?.lastSkillBySide?.[pvpOwnSide() === 'parent' ? 'child' : 'parent'] : undefined;
    const entryMpCost = entry.mimic ? (entryMimicRec ? ((typeof window.skillMpCostForLevel === 'function') ? window.skillMpCostForLevel((entryMimicRec.skill as any).baseMpCost ?? entryMimicRec.skill.mpCost ?? 0, fighter.level || 1) : entryMimicRec.skill.mpCost) : 0) : entry.mpCost;
    const entryDesperateLabel = entry.desperate
      ? `【いま ×${(1.2 + (1 - Math.max(0, Math.min(1, fighter.maxHp > 0 ? fighter.hp / fighter.maxHp : 1))) * 1.8).toFixed(2)}】`
      : '';
    const entryProcLabel = entryDesperateLabel || ((typeof window.formatSkillProcLabel === 'function')
      ? window.formatSkillProcLabel(entry as unknown as SkillDef, {
        mainPerTarget: entry.targetMode === 'enemyAll',
        statusPerTarget: entry.targetMode === 'enemyAll',
        critBaseRate: pvpCritBaseRate,
        critCapRate: undefined,
      })
      : '');
    const mp = document.createElement('span');
    mp.className = 'skill-choice-mp';
    mp.textContent = entry.mimic && !entryMimicRec ? 'MP -' : `MP ${entryMpCost}`;
    if (entryProcLabel) {
      const proc = document.createElement('span');
      proc.className = 'skill-choice-proc';
      proc.textContent = entryProcLabel;
      button.append(tag, name, proc, mp);
    } else {
      button.append(tag, name, mp);
    }
    button.addEventListener('click', () => {
      pvpSkillPanelChoice = i;
      pvpRenderSkillPanel();
    });
    return button;
  }));
}

/** パネルの「つかう」: 選んでいる技で、このキャラの行動を確定する */
function pvpUseSelectedSkill(): void {
  if (pvpSkillPanelFighter === null || !pvpBattleState) return;
  const idx = pvpSkillPanelFighter;
  const fighter = pvpBattleState[pvpOwnSide()].fighters[idx];
  const skill = fighter?.skills[pvpSkillPanelChoice] || fighter?.skills[0];
  if (!fighter || !skill || (!skill.mimic && fighter.mp < skill.mpCost)) return;
  // 味方1体・たおれた味方1体が対象の技は、カードをタップして対象を選ぶ
  if (skill.targetMode === 'ally' || skill.targetMode === 'fainted') {
    pvpAllyTargetPick = { skillId: skill.id, mode: skill.targetMode };
    pvpCloseSkillPanel();
    pvpUpdateCommandUI();
    return;
  }
  if (skill.targetMode === 'enemy') {
    const target = pvpEnsureTarget();
    if (target === null) return;
    pvpCmdPicked.push({ fighterIdx: idx, type: 'skill', targetIdx: target, skillId: skill.id });
  } else {
    pvpCmdPicked.push({ fighterIdx: idx, type: 'skill', skillId: skill.id });
  }
  pvpCloseSkillPanel();
  pvpAutoPickForced();
  if (pvpCmdPicked.length >= pvpCmdOrder.length) pvpSubmitCommands();
  else pvpUpdateCommandUI();
}

/** 味方対象の技の対象カードが選ばれたときの確定処理 */
function pvpPickAllyTarget(targetIdx: number): void {
  if (!pvpAllyTargetPick || !pvpBattleState) return;
  const idx = pvpActiveFighterIdx();
  if (idx === null) return;
  const target = pvpBattleState[pvpOwnSide()].fighters[targetIdx];
  if (!target) return;
  if (pvpAllyTargetPick.mode === 'ally' ? target.hp <= 0 : target.hp > 0) return;
  pvpCmdPicked.push({ fighterIdx: idx, type: 'skill', targetIdx, skillId: pvpAllyTargetPick.skillId });
  pvpAllyTargetPick = null;
  pvpAutoPickForced();
  if (pvpCmdPicked.length >= pvpCmdOrder.length) pvpSubmitCommands();
  else pvpUpdateCommandUI();
}

function pvpUndoAction(): void {
  if (pvpIsLocked()) return;
  // 味方対象を選んでいる最中は、まず対象選びを取り消す
  if (pvpAllyTargetPick) {
    pvpAllyTargetPick = null;
    pvpUpdateCommandUI();
    return;
  }
  if (pvpCmdPicked.length === 0) return;
  // 自動で決まった行動 (足止め・にらみ・おこり) は取り消しの対象にせず、
  // その手前の手動の行動まで戻す
  let removedManual = false;
  while (pvpCmdPicked.length > 0 && !removedManual) {
    const last = pvpCmdPicked[pvpCmdPicked.length - 1]!;
    const lastFighter = pvpBattleState?.[pvpOwnSide()].fighters[last.fighterIdx];
    const forced = !!lastFighter && (lastFighter.bound || (lastFighter.boundTurns || 0) > 0
      || (lastFighter.glareTurns || 0) > 0 || (lastFighter.angerTurns || 0) > 0
      || !!lastFighter.chargingSkillId);
    pvpCmdPicked.pop();
    if (!forced) removedManual = true;
  }
  pvpAutoPickForced();
  if (pvpCmdOrder.length > 0 && pvpCmdPicked.length >= pvpCmdOrder.length) {
    pvpSubmitCommands();
    return;
  }
  pvpUpdateCommandUI();
}

function pvpSubmitCommands(): void {
  if (!pvpBattleState || pvpLocalActions || pvpFinished || pvpResolving) return;
  try {
    pvpLocalActions = pvpCmdPicked.slice();
    pvpSend({ t: 'cmd', round: pvpBattleState.round, actions: pvpLocalActions });
    pvpUpdateCommandUI();
    pvpArmTimeout('相手の選択をまっています……', () => pvpFinish('相手が応答しませんでした。あなたの勝ちです！', 'win'));
    pvpResolveIfReady();
  } catch (error) {
    pvpLocalActions = null;
    pvpSetStatus(error instanceof Error ? error.message : '行動を送信できませんでした。');
    // 全員自動確定のときは選び直しが無いため、再開すると送信失敗を繰り返す。
    // そのまま止めて切断側の処理に任せる (手動分があるときだけ選び直す)。
    if (pvpCmdPicked.length < pvpCmdOrder.length) pvpBeginCommands();
    else pvpUpdateCommandUI();
  }
}

/** コマンド欄のクリックを先に受け取る(通常戦闘の処理を動かさない)。ボタン/味方カード/敵カードが対象 */
function pvpOnBarClick(event: Event): void {
  event.stopPropagation();
  event.preventDefault();
  const target = event.target as HTMLElement | null;
  const button = target?.closest<HTMLButtonElement>('button');
  if (button) {
    if (button.disabled) return;
    if (button.id === 'btn-battle-retire-cmd') {
      // 2026/12/09 追加(戦闘リタイア): 確認ダイアログは通常戦闘側(requestBattleRetire)に任せる
      if (typeof (window as any).requestBattleRetire === 'function') (window as any).requestBattleRetire();
    }
    else if (button.id === 'btn-normal-atk') pvpChooseAction('attack');
    else if (button.id === 'btn-skill') pvpChooseAction('skill');
    else if (button.id === 'btn-defend') pvpChooseAction('defend');
    else if (button.id === 'btn-cmd-back') pvpUndoAction();
    return;
  }
  const card = target?.closest<HTMLElement>('.ally-card');
  // 味方対象の技の対象選び中は、カードのタップで対象を確定する
  if (pvpAllyTargetPick && card) {
    pvpPickAllyTarget(Number(card.dataset.idx));
    return;
  }
  // 2026/12/09 修正(ユーザー実機指摘): 行動中のキャラのカードをタップしても
  // 攻撃は実行しない。とくぎパネルの入口だけにし、攻撃は「こうげき」
  // ボタン(とくぎはパネルの「つかう」)でのみ実行する(通常戦闘と同じ扱い)。
  if (card?.classList.contains('active')) {
    const skillButton = document.getElementById('btn-skill') as HTMLButtonElement | null;
    if (skillButton && !skillButton.disabled) pvpChooseAction('skill');
  }
}

function pvpOnEnemyRowClick(event: Event): void {
  const chip = (event.target as HTMLElement | null)?.closest<HTMLElement>('.enemy-target-chip');
  if (!chip || pvpIsLocked() || !pvpBattleState) return;
  const idx = Number(chip.dataset.idx);
  if ((pvpBattleState[pvpOtherSide()].fighters[idx]?.hp ?? 0) <= 0) return;
  pvpTargetIdx = idx;
  pvpUpdateCommandUI();
}

/**
 * 2026/12/09 追加(ユーザー実機指摘): 対戦中の敵モデル・背景クリックは
 * 対象の選択だけに留め、攻撃は実行しない。敵モデルの近くを押したら
 * その敵を選ぶ(チップと同じ扱い)。攻撃は「こうげき」ボタンでのみ実行する。
 */
function pvpOnStageClick(event: MouseEvent): void {
  if (!pvpBattleState || pvpIsLocked()) return;
  const target = event.target as HTMLElement | null;
  if (target && target.closest && target.closest('button, .btn, .enemy-target-chip, .ally-card, #item-panel, #skill-panel, #battle-nutrition-feedback')) return;
  const canvas = document.getElementById('battle-canvas');
  const models = (window as any).enemyBattleModels;
  if (!canvas || !Array.isArray(models) || typeof (window as any).battleCamera === 'undefined') return;
  const rect = canvas.getBoundingClientRect();
  const px = event.clientX - rect.left;
  const py = event.clientY - rect.top;
  const fighters = pvpBattleState[pvpOtherSide()].fighters;
  let best: number | null = null;
  let bestDist = Infinity;
  models.forEach((m: any, i: number) => {
    if (!m || !fighters[i] || fighters[i].hp <= 0) return;
    const v = m.position.clone();
    v.project((window as any).battleCamera);
    const x = (v.x * 0.5 + 0.5) * rect.width;
    const y = (-v.y * 0.5 + 0.5) * rect.height;
    const d = Math.hypot(x - px, y - py);
    if (d < bestDist) { bestDist = d; best = i; }
  });
  const minSide = Math.min(rect.width, rect.height);
  if (best !== null && bestDist < Math.max(24, minSide * 0.06)) {
    pvpTargetIdx = best;
    pvpUpdateCommandUI();
    if (typeof window.SFX !== 'undefined') window.SFX.menu();
  }
}

/* ---------- ターンの再生(3D演出) ---------- */

function pvpModelForSide(side: PvpSide, fighterIdx: number): any {
  const models = pvpIsLocalSide(side) ? window.allyModels : window.enemyBattleModels;
  const model = models?.[fighterIdx];
  if (!model) throw new Error('3Dキャラクターを見つけられませんでした。');
  return model;
}

function pvpWaitForBattleTime(duration: number, epoch: number): Promise<boolean> {
  if (duration <= 0) return Promise.resolve(epoch === pvpPresentationEpoch && !pvpFinished);
  return new Promise((resolve) => {
    const start = window.battleNow();
    const tick = () => {
      if (epoch !== pvpPresentationEpoch || pvpFinished || !(window as any).isRoomBattlePresentationActive) {
        resolve(false);
      } else if (window.battleNow() - start >= duration) {
        resolve(true);
      } else {
        window.requestAnimationFrame(tick);
      }
    };
    window.requestAnimationFrame(tick);
  });
}

/** イベントを順に3Dで再生する。最後まで再生できたら true(途中で中断されたら false) */
async function pvpAnimateRound(result: PvpRoundResult, epoch: number): Promise<boolean> {
  if (!pvpBattleState) return false;
  pvpView = pvpCloneState(pvpBattleState);
  // loop22: 生成側はぼうぎょの構えを行動順の前に全員へ付けるため、
  // defendイベントより先に受ける攻撃でも軽減が効いている。表示側も
  // 再生開始時点でぼうぎょ中にして、バッジの出る時刻をそろえる。
  for (const event of result.events) {
    if (event.type === 'defend') {
      const viewDefender = pvpView[event.side].fighters[event.fighterIdx];
      if (viewDefender) viewDefender.defending = true;
    }
  }
  pvpRefreshHud();
  // loop31: 直前の支援技宣言の術者を控える。バフ対象が術者本人のとき、
  // 宣言で出た支援モーション+輪へ対象側の輪・反応を重ねないため
  // (通常戦闘の味方バフ・協力バフ再生と同じ)。攻撃技のcleanseSelf等、
  // 宣言を伴わないバフでは控えが無いため従来どおり出す。
  let pvpLastSkillActor: { side: PvpSide; fighterIdx: number } | null = null;

  for (const event of result.events) {
    if (epoch !== pvpPresentationEpoch || pvpFinished) return false;
    if (event.type === 'result') continue;
    const team = event.side === 'parent' ? pvpBattleState.parent : pvpBattleState.child;
    const fighter = team.fighters[event.fighterIdx];
    if (!fighter) continue;
    if (event.type === 'skill') {
      pvpLastSkillActor = { side: event.side, fighterIdx: event.fighterIdx };
    } else if (event.type !== 'buff' && event.type !== 'debuff'
      && event.type !== 'heal' && event.type !== 'revive') {
      pvpLastSkillActor = null;
    }

    if (event.type === 'defend') {
      if (pvpView) {
        const viewDefender = pvpView[event.side].fighters[event.fighterIdx];
        if (viewDefender) viewDefender.defending = true;
        pvpRefreshHud();
      }
      pvpAppendLog(`${fighter.name} は ぼうぎょの構え！`);
      pvpActionStatus(`${fighter.name} は ぼうぎょの構え！`);
      const model = pvpModelForSide(event.side, event.fighterIdx);
      window.setBattleCameraMode?.('action');
      window.triggerDefendMotion?.(model);
      // 2026/12/04 追加(SE監査): 通常戦闘のぼうぎょでは SFX.defend が鳴るのに対戦だけ無音だった
      if (typeof window.SFX !== 'undefined' && typeof window.SFX.defend === 'function') window.SFX.defend();
      if (!await pvpWaitForBattleTime(420, epoch)) return false;
      window.setBattleCameraMode?.('room');
      continue;
    }

    if (event.type === 'damage') {
      const targetSide: PvpSide = event.targetSide ?? (event.side === 'parent' ? 'child' : 'parent');
      const targetTeam = targetSide === 'parent' ? pvpBattleState.parent : pvpBattleState.child;
      const target = targetTeam.fighters[event.targetIdx!];
      if (!target) continue;
      // 2026/12/16 修正(loop16): 爆発系の自傷ととげの反撃が、通常攻撃
      // モーションで(自傷は自分へ)殴りに行って見えていた。通常戦闘・
      // 協力と同じく攻撃モーションは出さず、被弾・数字・HP反映だけ見せる。
      // 目印が無い旧イベントは moveName+対象で拾う。
      const isSelfDamage = !!event.selfDamage
        || (event.moveName === 'ばくはつの反動' && targetSide === event.side && event.targetIdx === event.fighterIdx);
      const isThorn = !!event.thorn || event.moveName === 'とげの反撃';
      if (isSelfDamage || isThorn) {
        const recoilText = isSelfDamage
          ? `${fighter.name} は ばくはつの はんどうで ${event.damage} ダメージ`
          : `${fighter.name}の とげが 刺さった！ ${target.name}に ${event.damage} ダメージ`;
        pvpAppendLog(recoilText);
        pvpActionStatus(recoilText, 'result');
        const recoilAttackerModel = pvpModelForSide(event.side, event.fighterIdx);
        const recoilTargetModel = pvpModelForSide(targetSide, event.targetIdx!);
        window.setBattleCameraMode?.('action');
        const recoilHpBefore = pvpView ? pvpView[targetSide].fighters[event.targetIdx!]?.hp : undefined;
        const recoilKilling = recoilHpBefore !== undefined && recoilHpBefore - (event.damage || 0) <= 0;
        window.triggerHitReaction?.(recoilTargetModel, {
          element: isSelfDamage ? (event.skillElement || fighter.element) : fighter.element,
          damage: event.damage,
          sourceMesh: recoilAttackerModel,
        });
        if (isSelfDamage && typeof (window as any).spawnElementEffect === 'function') {
          (window as any).spawnElementEffect(recoilTargetModel, event.skillElement || fighter.element, { sourceMesh: recoilTargetModel });
        }
        window.showDamagePopup?.(
          event.damage || 0, false, false,
          pvpIsLocalSide(targetSide) ? 'ally' : 'enemy',
          false, recoilTargetModel, false, '', '', recoilKilling,
        );
        if (pvpView) {
          const viewTarget = pvpView[targetSide].fighters[event.targetIdx!];
          if (viewTarget) viewTarget.hp = Math.max(0, viewTarget.hp - (event.damage || 0));
          pvpRefreshHud();
        }
        if (!await pvpWaitForBattleTime(620, epoch)) return false;
        window.setBattleCameraMode?.('room');
        continue;
      }
      const weakness = event.affinity! > 1 ? ' 効果ばつぐん！' : event.affinity! < 1 ? ' いまひとつ……' : '';
      const critical = event.critical ? ' 会心！' : '';
      if (event.forced === 'confuse') {
        pvpAppendLog(`${fighter.name} は こんらんして ${target === fighter ? '自分' : target.name} を こうげきした！ ${event.damage} のダメージ！`);
        pvpActionStatus(`${fighter.name} は こんらんしている！`);
      } else if (event.forced === 'anger') {
        pvpAppendLog(`${fighter.name} は おこっている！ ${target.name} に ${event.damage} ダメージ。${critical}${weakness}`);
        pvpActionStatus(`${fighter.name} は おこっている！`);
      } else {
        pvpAppendLog(`${fighter.name} の ${event.moveName}！ ${target.name} に ${event.damage} ダメージ。${critical}${weakness}`);
        pvpActionStatus(`${fighter.name} の ${event.moveName}！`);
      }

      const attackerModel = pvpModelForSide(event.side, event.fighterIdx);
      const targetModel = pvpModelForSide(targetSide, event.targetIdx!);
      // loop20: おこり・こんらんで強制攻撃になると生成側はためを中断するのに、
      // 再生側は「ため中」バッジとため光をラウンド終了まで残していた
      // (足止め・にらみの skip 再生では消していた横展開漏れ)。
      if (event.forced && pvpView) {
        const forcedActor = pvpView[event.side].fighters[event.fighterIdx];
        if (forcedActor && forcedActor.chargingSkillId) {
          forcedActor.chargingSkillId = undefined;
          if (attackerModel && typeof (window as any).setChargeGlow === 'function') {
            (window as any).setChargeGlow(attackerModel, false);
          }
          pvpRefreshHud();
        }
      }
      const isEnemyAttacker = !pvpIsLocalSide(event.side);
      // 2026/12/09 変更: 通常攻撃はそのキャラの得意な動きを使う(通常戦闘と同じ)
      // 2026/12/09 修正(夜間監査): 攻撃とくぎも一律 bolt にせず、技のモーションを使う。
      // 必殺技(そのキャラの moveName)は武器FXと専用の体の動きも出す。
      const pvpSkillOwn = event.actionType === 'skill'
        ? fighter.skills.find((entry) => entry.name === event.moveName) : undefined;
      // 2026/12/11 追加(新とくぎ3案): まねるは記録した技の名前で届くため、
      // 自分の技に無い名前+まねる所持なら記録技を引いて合図を出す。
      // 2026/12/16 修正(モーション点検loop14): 記録技は敵陣営の技なのに
      // 自陣営だけを探していて見つからず、技固有モーション・爆発・背水・
      // ため判定が落ちていた。buff/debuff再生と同じく両陣営から探す。
      const pvpMimic = event.actionType === 'skill' && !pvpSkillOwn
        && fighter.skills.some((entry) => (entry as any).mimic);
      const pvpSkill = pvpSkillOwn || (pvpMimic
        ? (pvpBattleState[event.side].fighters.flatMap((entry) => entry.skills).find((entry) => entry.name === event.moveName)
          || pvpBattleState[event.side === 'parent' ? 'child' : 'parent'].fighters.flatMap((entry) => entry.skills).find((entry) => entry.name === event.moveName))
        : undefined);
      // 2026/12/24 修正(リリース前チェック3周目): 進化後は fighter.name が
      // 進化後名になり種族が引けず、おこげ龍は技名が ultimateName のため
      // moveName と一致せず、必殺の体の動きと武器FXが落ちていた。
      const pvpTypeName = (fighter as any).model?.typeName || fighter.name;
      const pvpType = (window.ENEMY_TYPES || []).find((entry: any) => entry && (entry.name === pvpTypeName || entry.name === fighter.name));
      const pvpUltimateMotion = (pvpSkill && pvpType && ((pvpType.ultimateName || pvpType.moveName) === pvpSkill.name || pvpType.moveName === pvpSkill.name))
        ? String(pvpType.ultimateMotion || '') : '';
      const PVP_SKILL_MOTION_MAP: Record<string, string> = { fire: 'spin', water: 'jump', nature: 'jump', dark: 'spin', light: 'spin' };
      // 2026/12/17 修正: 旧版の相手から一本釣りスラッシュが slash で届いても、
      // 竿・糸・針の釣りモーションで再生する(長さ・当たる瞬間は slash と同じ)。
      const pvpSkillMotion = pvpUltimateMotion
        ? (pvpUltimateMotion === 'breath' ? 'breath'
          : (window.ULTIMATE_WEAPON_CONFIGS?.[pvpUltimateMotion]?.style || 'bodyslam'))
        : pvpSkill?.name === '一本釣りスラッシュ' ? 'fishing'
        : (pvpSkill?.motion && ['spin', 'jump', 'slash', 'smash', 'fishing', 'dragonClaw', 'dragonRoar'].includes(pvpSkill.motion)
          ? pvpSkill.motion
          : (PVP_SKILL_MOTION_MAP[String(pvpSkill?.element || fighter.element)] || 'bolt'));
      const rawMotion = event.actionType === 'skill' ? pvpSkillMotion
        : (typeof (window as any).resolveCharacterNormalMotion === 'function' ? (window as any).resolveCharacterNormalMotion(fighter) : 'normal');
      // おこげ龍の属性攻撃は対戦でも爪/咆哮へ(必殺の専用見せ方は除く)
      const motion = (!pvpUltimateMotion && typeof (window as any).resolveCharacterElementMotion === 'function')
        ? (window as any).resolveCharacterElementMotion(fighter, pvpSkill?.element || fighter.element, rawMotion)
        : rawMotion;
      const direction = { x: 0, z: isEnemyAttacker ? 1 : -1 };
      const isCounter = event.moveName === '反撃';
      const pvpChargeRelease = !!(pvpSkill as any)?.chargeMult
        && !!pvpView && pvpView[event.side].fighters[event.fighterIdx]?.chargingSkillId === (pvpSkill as any).id;
      // かばう反撃は通常攻撃モーション、それ以外は専用モーション。
      // 長さと当たる瞬間は playCounterMotion の結果から取る(下で確定)。
      let strikeDelay = window.getAttackMotionStrikeDelay(motion, isEnemyAttacker);
      let duration = window.getAttackMotionDuration(motion, isEnemyAttacker);
      window.setBattleCameraMode?.('action');
      // 2026/12/12 修正(かばう合図の統一): 飛び出しは仕様側の damage イベントの
      // coveredFromIdx(本来の対象)で拾う。targetIdx はかばう側。
      if (typeof event.coveredFromIdx === 'number' && targetModel && typeof (window as any).playCoverStepMotion === 'function') {
        (window as any).playCoverStepMotion(targetModel, pvpModelForSide(targetSide, event.coveredFromIdx));
      }
      if (pvpMimic && attackerModel && typeof (window as any).playMimicPose === 'function') (window as any).playMimicPose(attackerModel);
      if (isCounter && typeof (window as any).playCounterMotion === 'function') {
        const pvpCoverCounter = ((pvpView ? pvpView[event.side].fighters[event.fighterIdx]?.coverTurns : fighter.coverTurns) || 0) > 0;
        duration = (window as any).playCounterMotion(attackerModel, targetModel, { coverCounter: pvpCoverCounter }) || 1250;
        strikeDelay = (typeof (window as any).getCounterStrikeDelayMs === 'function')
          ? (window as any).getCounterStrikeDelayMs() : Math.round(duration * 0.62);
      } else {
        if (pvpChargeRelease) {
          const viewActor2 = pvpView ? pvpView[event.side].fighters[event.fighterIdx] : undefined;
          if (viewActor2) viewActor2.chargingSkillId = undefined;
          if (attackerModel && typeof (window as any).setChargeGlow === 'function') (window as any).setChargeGlow(attackerModel, false);
        }
        window.triggerAttackMotion(attackerModel, direction, motion, {
          element: (event.actionType === 'skill' && pvpSkill?.element) ? pvpSkill.element : fighter.element,
          targetMesh: targetModel,
          bossUltimate: Boolean(pvpUltimateMotion),
          bossMotion: pvpUltimateMotion || undefined,
          explosion: event.actionType === 'skill' && !!(pvpSkill as any)?.explosion,
          skillCharge: event.actionType === 'skill',
          chargeRelease: pvpChargeRelease,
          desperateIntensity: (pvpSkill as any)?.desperate
            ? 0.15 + 0.85 * Math.max(0, Math.min(1, 1 - ((pvpView ? pvpView[event.side].fighters[event.fighterIdx]?.hp : fighter.hp) || 0) / Math.max(1, fighter.maxHp)))
            : 0,
        });
      }
      if (pvpUltimateMotion && pvpUltimateMotion !== 'breath'
        && typeof window.spawnUltimateWeaponFX === 'function') {
        window.spawnUltimateWeaponFX(attackerModel, pvpUltimateMotion as any, direction);
      }
      if (!await pvpWaitForBattleTime(strikeDelay, epoch)) return false;
      window.triggerHitReaction(targetModel, {
        big: Number(event.damage) >= 20 || Boolean(event.critical),
        element: (event.actionType === 'skill' && pvpSkill?.element) ? pvpSkill.element : fighter.element,
        damage: event.damage,
        critical: event.critical,
        sourceMesh: attackerModel,
      });
      // 2026/12/11 追加(とどめのダメージ数字): HPの反映はこの直後のため、
      // 反映前のHPから「この一撃で倒れるか」を判定して保持表示にする
      const pvpTargetHpBefore = pvpView ? pvpView[targetSide].fighters[event.targetIdx!]?.hp : undefined;
      const pvpKillingBlow = pvpTargetHpBefore !== undefined && pvpTargetHpBefore - (event.damage || 0) <= 0;
      window.showDamagePopup(
        event.damage || 0,
        Number(event.damage) >= 20,
        false,
        pvpIsLocalSide(targetSide) ? 'ally' : 'enemy',
        Boolean(event.critical),
        targetModel,
        false,
        '',
        '',
        pvpKillingBlow,
      );
      if (event.actionType === 'skill') window.triggerSkillCameraBeat?.(event.critical ? 0.26 : 0.16);

      // 当たった瞬間に、HPカード・敵のHPバー・MPを減らして見せる(通常戦闘と同じ)
      if (pvpView) {
        const viewTarget = pvpView[targetSide].fighters[event.targetIdx!];
        const viewActor = pvpView[event.side].fighters[event.fighterIdx];
        if (viewTarget) viewTarget.hp = Math.max(0, viewTarget.hp - (event.damage || 0));
        if (viewActor && event.mpCost) viewActor.mp = Math.max(0, viewActor.mp - event.mpCost);
        pvpRefreshHud();
      }
      pvpActionStatus(`${target.name} に ${event.damage} ダメージ！${critical}${weakness}`, 'result');

      if (!await pvpWaitForBattleTime(isCounter ? Math.max(0, duration - strikeDelay) : Math.min(240, Math.max(0, duration - strikeDelay)), epoch)) return false;
      window.setBattleCameraMode?.('room');
      continue;
    }

    if (event.type === 'faint') {
      pvpAppendLog(`${fighter.name} は たおれた！`);
      pvpActionStatus(`${fighter.name} は たおれた！`, 'result');
      const model = pvpModelForSide(event.side, event.fighterIdx);
      // 2026/12/16 修正(loop17): ため中に倒れると、生成側ではためが
      // 中断するのに表示側の「ため中」バッジとため光が残っていた
      // (協力の down で消す修正の横展開漏れ)。復活後も残らないよう
      // ここで表示側の控えと光を消す。
      if (pvpView) {
        const viewFainted = pvpView[event.side].fighters[event.fighterIdx];
        if (viewFainted) viewFainted.chargingSkillId = undefined;
      }
      if (model && typeof (window as any).setChargeGlow === 'function') {
        (window as any).setChargeGlow(model, false);
      }
      // loop20: 倒れたらかばう/反撃の盾もその場で消す(残りターンは残し復活で戻す)
      if (model && typeof (window as any).setStanceGlow === 'function') {
        const faintedView = pvpView ? pvpView[event.side].fighters[event.fighterIdx] : fighter;
        (window as any).setStanceGlow(model, null, faintedView, pvpIsLocalSide(event.side) ? -1 : 1);
      }
      window.triggerFaintEffect?.(model);
      pvpRefreshHud();
      if (!await pvpWaitForBattleTime(480, epoch)) return false;
      continue;
    }

    if (event.type === 'skill') {
      // 補助技の使用宣言。効果は続く heal/revive/buff/debuff イベントで見せる
      // 2026/12/16 修正(モーション点検loop14): まねた支援技は宣言が記録技の
      // 1本だけになり、viaMimic でまねる合図と宣言文を出す。役割・属性は
      // イベントの skillRole/skillElement を優先し、無い旧イベントでは
      // 両陣営の技から引く(従来は自陣営だけ見て既定に寄っていた)。
      const skill = fighter.skills.find((entry) => entry.name === event.moveName)
        || pvpBattleState[event.side].fighters.flatMap((entry) => entry.skills).find((entry) => entry.name === event.moveName)
        || pvpBattleState[event.side === 'parent' ? 'child' : 'parent'].fighters.flatMap((entry) => entry.skills).find((entry) => entry.name === event.moveName);
      const skillRole = event.skillRole || skill?.role || 'buff';
      const skillElement = event.skillElement || skill?.element || fighter.element;
      const declaration = event.viaMimic
        ? `${fighter.name} は ${event.moveName} を まねた！`
        : `${fighter.name} の ${event.moveName}！`;
      pvpAppendLog(declaration);
      pvpActionStatus(declaration);
      const model = pvpModelForSide(event.side, event.fighterIdx);
      window.setBattleCameraMode?.('action');
      if (event.viaMimic && model && typeof (window as any).playMimicPose === 'function') (window as any).playMimicPose(model);
      // 攻撃技の宣言では支援モーションを出さない(待ち時間・まねる合図は従来どおり)
      if (skillRole !== 'attack' && typeof window.triggerSupportSkillMotion === 'function') {
        window.triggerSupportSkillMotion(model, skillRole, event.moveName);
      }
      if (pvpView && event.mpCost) {
        const viewActor = pvpView[event.side].fighters[event.fighterIdx];
        if (viewActor) viewActor.mp = Math.max(0, viewActor.mp - event.mpCost);
        pvpRefreshHud();
      }
      // 2026/12/16 変更: 支援モーション延長ぶんは技宣言側だけを延ばす
      // (従来850仮想ms + 延長ぶん。対象ごとの効果イベント待ち450/600/650等は
      // 延ばさないため、全体対象でも追加時間は対象数に比例しない)。
      // 輪は宣言の待ちが終わって効果イベントへ入る直前に出す。
      const pvpSupportExtensionMs = (typeof (window as any).getSupportSkillMotionExtensionMs === 'function')
        ? (window as any).getSupportSkillMotionExtensionMs(skillRole) : 350;
      if (!await pvpWaitForBattleTime(850 + pvpSupportExtensionMs, epoch)) return false;
      if (skillRole !== 'attack' && typeof window.spawnSupportSkillEffect === 'function') {
        const pvpSupportDurationMs = (typeof window.getSupportSkillMotionDuration === 'function')
          ? window.getSupportSkillMotionDuration(skillRole) : 1750;
        window.spawnSupportSkillEffect(model, skillElement, skillRole,
          { durationMs: Math.max(240, pvpSupportDurationMs - (850 + pvpSupportExtensionMs) + 120) });
      }
      window.setBattleCameraMode?.('room');
      continue;
    }

    if (event.type === 'heal') {
      // loop29: 表示側HPから実際に増える量でログ・数字・音を出す
      // (旧イベントの名目量が満タン近くで実量を超えていた。協力loop28と同じ)
      const viewHpBeforeHeal = pvpView ? pvpView[event.side].fighters[event.fighterIdx]?.hp : undefined;
      const viewMaxHpHeal = pvpView ? pvpView[event.side].fighters[event.fighterIdx]?.maxHp : undefined;
      const amount = (viewHpBeforeHeal !== undefined && viewMaxHpHeal !== undefined)
        ? Math.max(0, Math.min(event.amount || 0, viewMaxHpHeal - viewHpBeforeHeal))
        : (event.amount || 0);
      pvpAppendLog(amount > 0
        ? `${fighter.name} の HPが ${amount} かいふくした！`
        : `${fighter.name} の HPは まんたんだ！`);
      pvpActionStatus(amount > 0 ? `${fighter.name} の HPが かいふくした！` : `${fighter.name} の HPは まんたんだ！`, 'support');
      const model = pvpModelForSide(event.side, event.fighterIdx);
      if (amount > 0 && typeof window.spawnHealEffect === 'function') {
        window.spawnHealEffect(model, { color: 0x5be0ff });
      }
      if (amount > 0 && typeof window.triggerSupportTargetReaction === 'function') {
        window.triggerSupportTargetReaction(model, 'heal');
      }
      if (amount > 0 && typeof window.SFX !== 'undefined' && typeof window.SFX.heal === 'function') window.SFX.heal();
      // 2026/12/16 修正(モーション点検loop14): 実際に増えたHP量を頭上に出す
      // (満タン=amount 0 では出さない。通常戦闘・協力とそろえる)
      if (amount > 0 && typeof window.showDamagePopup === 'function') {
        window.showDamagePopup(amount, false, true, pvpIsLocalSide(event.side) ? 'ally' : 'enemy', false, model);
      }
      if (pvpView) {
        const viewTarget = pvpView[event.side].fighters[event.fighterIdx];
        if (viewTarget) viewTarget.hp = Math.min(viewTarget.maxHp, viewTarget.hp + amount);
        pvpRefreshHud();
      }
      if (!await pvpWaitForBattleTime(600, epoch)) return false;
      continue;
    }

    if (event.type === 'revive') {
      pvpAppendLog(`${fighter.name} が ふっかつした！`);
      pvpActionStatus(`${fighter.name} が ふっかつした！`, 'support');
      const model = pvpModelForSide(event.side, event.fighterIdx);
      if (typeof window.triggerReviveVisual === 'function') window.triggerReviveVisual(model);
      if (typeof window.triggerSupportTargetReaction === 'function') {
        window.triggerSupportTargetReaction(model, 'revive');
      }
      // 2026/12/16 修正(モーション点検loop14): 復活後のHPを頭上に出す
      if ((event.amount || 0) > 0 && typeof window.showDamagePopup === 'function') {
        window.showDamagePopup(event.amount || 0, false, true, pvpIsLocalSide(event.side) ? 'ally' : 'enemy', false, model);
      }
      if (pvpView) {
        const viewTarget = pvpView[event.side].fighters[event.fighterIdx];
        if (viewTarget) viewTarget.hp = event.amount || viewTarget.hp;
        // loop21: 気絶で消したかばう/反撃の盾は、構えの残りターンがあれば
        // 復活の時点で戻す(loop20で「復活で戻る」としたが付け直しが無く、
        // ラウンド終了の pvpRefreshStanceGlows まで盾が出なかった。
        // 協力の復活再生と同じ横展開。かばう優先もそろえる)。
        if (viewTarget && model && typeof (window as any).setStanceGlow === 'function') {
          const reviveKind = (viewTarget.coverTurns || 0) > 0 ? 'cover'
            : (viewTarget.counterStanceTurns || 0) > 0 ? 'counter' : null;
          if (reviveKind) {
            (window as any).setStanceGlow(model, reviveKind, viewTarget, pvpIsLocalSide(event.side) ? -1 : 1);
          }
        }
        pvpRefreshHud();
      }
      if (!await pvpWaitForBattleTime(650, epoch)) return false;
      continue;
    }

    if (event.type === 'buff' || event.type === 'debuff') {
      // 2026/12/16 修正(モーション点検loop15): かばう成立の合図
      // (stat='cover', moveName='かばう')は構え取得ではない。文言を分け、
      // 技名検索で見つからないことを理由に盾閃光が落ちないようにする。
      const isCoverTrigger = event.stat === 'cover' && event.moveName === 'かばう';
      const buffText: Record<string, string> = {
        atk: `${fighter.name} の こうげきりょくが 上がった！`,
        def: `${fighter.name} が かたくなった！`,
        spd: `${fighter.name} が すばやくなった！`,
        crit: `${fighter.name} の 会心率が 上がった！`,
        taunt: `${fighter.name} が てきの こうげきを ひきつけた！`,
        cleanse: `${fighter.name} の からだの へんかが もとにもどった！`,
        atkDown: `${fighter.name} の こうげきりょくが さがった！`,
        bind: `${fighter.name} は からみつかれて うごけなくなった！`,
        confuse: `${fighter.name} は こんらんした！`,
        anger: `${fighter.name} は おこった！ こうげきりょくが 上がった！`,
        glare: `${fighter.name} は にらまれて うごけなくなった！`,
        poison: `${fighter.name} は 「どく」状態になった！`,
        defDown: `${fighter.name} の ぼうぎょりょくが さがった！`,
        spdDown: `${fighter.name} の すばやさが さがった！`,
        burn: `${fighter.name} は 「やけど」状態になった！`,
        counter: `${fighter.name} は 反撃の構えを とった！`,
        cover: `${fighter.name} が みんなを かばう構えを とった！`,
        charge: `${fighter.name} は 力を ためている！`,
        mpRestore: `${fighter.name} の MPが かいふくした！`,
      };
      const text = isCoverTrigger
        ? `${fighter.name} が みかたを かばった！`
        : buffText[event.stat || ''] || `${fighter.name} に 効果があった！`;
      pvpAppendLog(text);
      pvpActionStatus(text, event.type === 'buff' ? 'support' : 'result');
      const model = pvpModelForSide(event.side, event.fighterIdx);
      // 2026/12/16 修正(モーション点検loop14): MP回復量を「MP +N」で頭上に出す
      if (event.stat === 'mpRestore' && (event.amount || 0) > 0 && typeof window.showDamagePopup === 'function') {
        window.showDamagePopup(event.amount || 0, false, true, pvpIsLocalSide(event.side) ? 'ally' : 'enemy', false, model, true, '', 'MP');
      }
      // ため開始は専用モーションが主役。受け側反応(1100ms)を重ねるとoverlay分岐で
      // ため開始の姿勢が一度も反映されず消えてしまうため、chargeでは出さない。
      const pvpBuffIsActor = !!pvpLastSkillActor
        && pvpLastSkillActor.side === event.side
        && pvpLastSkillActor.fighterIdx === event.fighterIdx;
      if (!pvpBuffIsActor && event.stat !== 'charge' && !isCoverTrigger && typeof window.triggerSupportTargetReaction === 'function') {
        window.triggerSupportTargetReaction(model, event.type === 'buff' ? 'buff' : 'debuff');
      }
      // loop26: 受け側の輪が無く、宣言側(術者)だけが光っていた(協力の
      // バフ/デバフ再生・通常戦闘は対象ごとに輪が出る)。ため開始は専用
      // 演出、かばう成立は盾閃光、MP回復は数字が主役のため出さない。
      // 浄化は通常戦闘と同じ緑の光にする。
      if (!pvpBuffIsActor && model && event.stat === 'cleanse' && typeof window.spawnHealEffect === 'function') {
        window.spawnHealEffect(model, { color: 0xa8f0c8 });
      } else if (!pvpBuffIsActor && model && event.stat !== 'charge' && event.stat !== 'mpRestore' && !isCoverTrigger
        && typeof window.spawnSupportSkillEffect === 'function') {
        window.spawnSupportSkillEffect(model, event.skillElement || fighter.element, event.type === 'buff' ? 'buff' : 'debuff');
      }
      // 表示側の状態も合わせておく (バッジ表示用。ラウンド終了時に正しい状態へ置き換わる)
      if (isCoverTrigger && model && typeof (window as any).flashStanceShield === 'function') {
        // 構え盾がモデル再生成等で消えていたら付け直してから閃光させる
        const coverView = pvpView ? pvpView[event.side].fighters[event.fighterIdx] : null;
        if (coverView && (coverView.coverTurns || 0) > 0
          && !(model.userData && model.userData.stanceGlow)
          && typeof (window as any).setStanceGlow === 'function') {
          (window as any).setStanceGlow(model, 'cover', coverView, pvpIsLocalSide(event.side) ? -1 : 1);
        }
        (window as any).flashStanceShield(model);
        // 飛び出しは damage イベントの coveredFromIdx で拾う(2026/12/12 統一)
      }
      if (pvpView) {
        const viewTarget = pvpView[event.side].fighters[event.fighterIdx];
        const skill = pvpBattleState[event.side].fighters
          .flatMap((entry) => entry.skills)
          .find((entry) => entry.name === event.moveName)
          || pvpBattleState[event.side === 'parent' ? 'child' : 'parent'].fighters
            .flatMap((entry) => entry.skills)
            .find((entry) => entry.name === event.moveName);
        if (viewTarget && event.stat === 'cover' && event.moveName === 'かばう') {
          viewTarget.coverTurns = event.effectTurns ?? viewTarget.coverTurns;
          viewTarget.coverMult = event.effectMult ?? viewTarget.coverMult;
        }
        if (viewTarget && skill) {
          // 2026/12/16 修正(モーション点検loop19): 生成側は再付与時に
          // 「強い方・長い方を残す」合流(mergeBuffMultState等)なのに、
          // 再生側は新しい技の値で上書きしていた。弱い/短いバフを重ねると
          // バッジの残りターンが一度縮んで、ラウンド終了の同期で戻っていた。
          // 再生側も同じ合流で表示する(合流関数が無い環境は従来の上書き)。
          const mergeBuff = (window as any).mergeBuffMultState;
          const mergeShared = (window as any).mergeSharedBuffMultState;
          if (event.stat === 'atk') {
            const m = typeof mergeBuff === 'function' ? mergeBuff(viewTarget.atkBuffMult, viewTarget.atkBuffTurns, skill.atkBuffMult, skill.buffTurns || 3, 'higher') : { mult: skill.atkBuffMult, turns: skill.buffTurns || 3 };
            viewTarget.atkBuffMult = m.mult; viewTarget.atkBuffTurns = m.turns;
          }
          if (event.stat === 'def') {
            const m = typeof mergeShared === 'function' ? mergeShared(viewTarget.defBuffMult, viewTarget.defBuffTurns, skill.defBuffMult, skill.buffTurns || 3) : { mult: skill.defBuffMult, turns: skill.buffTurns || 3 };
            viewTarget.defBuffMult = m.mult; viewTarget.defBuffTurns = m.turns;
          }
          if (event.stat === 'spd') {
            const m = typeof mergeShared === 'function' ? mergeShared(viewTarget.spdBuffMult, viewTarget.spdBuffTurns, skill.spdBuffMult, skill.buffTurns || 3) : { mult: skill.spdBuffMult, turns: skill.buffTurns || 3 };
            viewTarget.spdBuffMult = m.mult; viewTarget.spdBuffTurns = m.turns;
          }
          if (event.stat === 'crit') {
            const m = typeof mergeBuff === 'function' ? mergeBuff(viewTarget.critBuffPct, viewTarget.critBuffTurns, skill.critBuffPct, skill.buffTurns || 3, 'higher') : { mult: skill.critBuffPct, turns: skill.buffTurns || 3 };
            viewTarget.critBuffPct = m.mult; viewTarget.critBuffTurns = m.turns;
          }
          if (event.stat === 'taunt') {
            viewTarget.tauntTurns = skill.tauntTurns || 0;
            if (skill.selfDefBuffMult) {
              const m = typeof mergeShared === 'function' ? mergeShared(viewTarget.defBuffMult, viewTarget.defBuffTurns, skill.selfDefBuffMult, skill.tauntTurns || 0) : { mult: skill.selfDefBuffMult, turns: Math.max(viewTarget.defBuffTurns || 0, skill.tauntTurns || 0) };
              viewTarget.defBuffMult = m.mult; viewTarget.defBuffTurns = m.turns;
            }
          }
          if (event.stat === 'cleanse') {
            viewTarget.atkDebuffTurns = 0; viewTarget.atkDebuffMult = 1; viewTarget.bound = false; viewTarget.boundTurns = 0;
            // loop20: cleanseSelf は攻撃力低下・足止めだけを解く部分浄化。
            // 全状態を消すと、生成側に残るこんらん・どく等のバッジが
            // 再生中だけ消えて同期で戻っていた。目印が無い旧イベントは
            // 技の cleanseSelf 有無で拾う。
            const partialCleanse = !!event.cleanseSelf || !!(skill as any).cleanseSelf;
            if (!partialCleanse) {
              viewTarget.defDebuffTurns = 0; viewTarget.defDebuffMult = 1;
              if ((viewTarget.spdBuffMult ?? 1) < 1) { viewTarget.spdBuffMult = 1; viewTarget.spdBuffTurns = 0; }
              viewTarget.confuseTurns = 0; viewTarget.angerTurns = 0; viewTarget.glareTurns = 0;
              viewTarget.dotTurns = 0; viewTarget.dotPctPerTurn = 0; viewTarget.dotLabel = undefined;
            }
          }
          if (event.stat === 'atkDown') {
            const m = typeof mergeBuff === 'function' ? mergeBuff(viewTarget.atkDebuffMult, viewTarget.atkDebuffTurns, skill.atkDebuffMult, skill.debuffTurns || 2, 'lower') : { mult: skill.atkDebuffMult, turns: skill.debuffTurns || 2 };
            viewTarget.atkDebuffMult = m.mult; viewTarget.atkDebuffTurns = m.turns;
          }
          // loop18: 生成側は boundTurns を積むのに表示側は bound だけ立て、
          // bindTurns:2(もちもちバインド等)でもバッジに残りターンが出なかった。
          if (event.stat === 'bind') {
            viewTarget.bound = true;
            viewTarget.boundTurns = Math.max(viewTarget.boundTurns || 0, skill.bindTurns || 1);
          }
          if (event.stat === 'confuse') viewTarget.confuseTurns = skill.confuseTurns || 2;
          if (event.stat === 'anger') viewTarget.angerTurns = skill.angerTurns || 2;
          if (event.stat === 'glare') viewTarget.glareTurns = skill.glareTurns || 1;
          if (event.stat === 'poison') { viewTarget.dotTurns = skill.poisonTurns || 3; viewTarget.dotPctPerTurn = skill.poisonPct || 0.06; viewTarget.dotLabel = 'どく'; }
          if (event.stat === 'defDown') {
            const m = typeof mergeBuff === 'function' ? mergeBuff(viewTarget.defDebuffMult, viewTarget.defDebuffTurns, skill.defDebuffMult, skill.debuffTurns || 2, 'higher') : { mult: skill.defDebuffMult, turns: skill.debuffTurns || 2 };
            viewTarget.defDebuffMult = m.mult; viewTarget.defDebuffTurns = m.turns;
          }
          if (event.stat === 'spdDown') {
            const m = typeof mergeShared === 'function' ? mergeShared(viewTarget.spdBuffMult, viewTarget.spdBuffTurns, skill.spdDebuffMult, skill.debuffTurns || 2) : { mult: skill.spdDebuffMult, turns: skill.debuffTurns || 2 };
            viewTarget.spdBuffMult = m.mult; viewTarget.spdBuffTurns = m.turns;
          }
          if (event.stat === 'burn') { viewTarget.dotTurns = skill.burnTurns || 3; viewTarget.dotPctPerTurn = skill.burnPct || 0.06; viewTarget.dotLabel = 'やけど'; }
          if (event.stat === 'counter') {
            viewTarget.counterStanceTurns = skill.counterTurns || 3; viewTarget.counterMult = skill.counterMult ?? 0.7;
            // loop19: かばう無しの反撃構えに付く自己防御バフ(selfDefBuffMult)が
            // 再生側で落ち、守▲バッジがラウンド終了まで出なかった
            // (生成側は coverTurns が無いときだけ付ける。taunt側と同じ扱い)。
            if (skill.selfDefBuffMult && !skill.coverTurns) {
              const m = typeof mergeShared === 'function' ? mergeShared(viewTarget.defBuffMult, viewTarget.defBuffTurns, skill.selfDefBuffMult, skill.counterTurns || 3) : { mult: skill.selfDefBuffMult, turns: Math.max(viewTarget.defBuffTurns || 0, skill.counterTurns || 3) };
              viewTarget.defBuffMult = m.mult; viewTarget.defBuffTurns = m.turns;
            }
          }
          if (event.stat === 'cover' && !isCoverTrigger) {
            // loop19: かばう交代で前の人の「かばう中」バッジと盾の光が
            // ラウンド終了まで残っていた(生成側は他の全員の coverTurns を
            // 消す。協力の skill イベント再生と同じ横展開)。
            pvpView[event.side].fighters.forEach((other, otherIdx) => {
              if (otherIdx === event.fighterIdx || (other.coverTurns || 0) <= 0) return;
              other.coverTurns = 0;
              const otherModel = pvpModelForSide(event.side, otherIdx);
              if (otherModel && typeof (window as any).setStanceGlow === 'function') {
                const otherKind = (other.counterStanceTurns || 0) > 0 ? 'counter' : null;
                (window as any).setStanceGlow(otherModel, otherKind, other, pvpIsLocalSide(event.side) ? -1 : 1);
              }
            });
            viewTarget.coverTurns = skill.coverTurns || 2; viewTarget.coverMult = skill.coverMult ?? 0.7;
            // loop19: かばう構えに付く自己防御バフの守▲バッジもその場で出す。
            if (skill.selfDefBuffMult) {
              const m = typeof mergeShared === 'function' ? mergeShared(viewTarget.defBuffMult, viewTarget.defBuffTurns, skill.selfDefBuffMult, skill.coverTurns || 2) : { mult: skill.selfDefBuffMult, turns: Math.max(viewTarget.defBuffTurns || 0, skill.coverTurns || 2) };
              viewTarget.defBuffMult = m.mult; viewTarget.defBuffTurns = m.turns;
            }
          }
          // 2026/12/11 追加(ため・反撃モーション): 構え取得時の盾の光。
          // かばう成立の閃光は技名検索の外(上)で実行済み。
          {
            const stanceModel = pvpModelForSide(event.side, event.fighterIdx);
            const stanceFacing = pvpIsLocalSide(event.side) ? -1 : 1;
            if (stanceModel && !isCoverTrigger && (event.stat === 'counter' || event.stat === 'cover') && typeof (window as any).setStanceGlow === 'function') {
              // loop19: かばう+反撃の複合技は cover→counter の順にイベントが
              // 来るため、盾の光が反撃色に上書きされ、ラウンド終了の
              // pvpRefreshStanceGlows(かばう優先)で色が戻っていた。
              // 再生中もかばう優先でそろえる。
              const stanceKind = (viewTarget.coverTurns || 0) > 0 ? 'cover' : 'counter';
              (window as any).setStanceGlow(stanceModel, stanceKind, viewTarget, stanceFacing);
            }
          }
          if (event.stat === 'charge') {
            viewTarget.chargingSkillId = skill.id;
            const chargeModel = pvpModelForSide(event.side, event.fighterIdx);
            if (chargeModel && typeof (window as any).playChargeStartMotion === 'function') (window as any).playChargeStartMotion(chargeModel, skill.element || null);
            if (chargeModel && typeof (window as any).setChargeGlow === 'function') {
              (window as any).setChargeGlow(chargeModel, true, skill.element || null);
              if (chargeModel.userData.chargeGlow) chargeModel.userData.chargeGlow.entity = viewTarget;
            }
          }
          if (event.stat === 'mpRestore') { viewTarget.mp = Math.min(viewTarget.maxMp, viewTarget.mp + (event.amount || 0)); }
        }
        pvpRefreshHud();
      }
      if (!await pvpWaitForBattleTime(450, epoch)) return false;
      continue;
    }

    if (event.type === 'miss') {
      // 2026/12/16 修正(モーション点検loop14): まねた回復・復活技の不発は
      // 自陣営の名前検索では役割が分からず「きかなかった」になっていた。
      // イベントの skillRole を優先し、無い旧イベントでは両陣営から引く。
      const skill = fighter.skills.find((entry) => entry.name === event.moveName)
        || pvpBattleState[event.side].fighters.flatMap((entry) => entry.skills).find((entry) => entry.name === event.moveName)
        || pvpBattleState[event.side === 'parent' ? 'child' : 'parent'].fighters.flatMap((entry) => entry.skills).find((entry) => entry.name === event.moveName);
      const missRole = event.skillRole || skill?.role;
      // loop29: 浄化・MP回復の空振りは生成側の結果文をそのまま出す
      const text = event.missText ? event.missText : missRole === 'heal'
        ? '回復できる みかたが いなかった。'
        : missRole === 'revive'
          ? 'たおれている みかたは いなかった。'
          : `${fighter.name} には きかなかった！`;
      pvpAppendLog(text);
      pvpActionStatus(text, 'support');
      if (!await pvpWaitForBattleTime(320, epoch)) return false;
      continue;
    }

    if (event.type === 'skip') {
      const text = event.stat === 'glare'
        ? `${fighter.name} は にらまれて うごけない！`
        : `${fighter.name} は からみつかれて うごけない！`;
      pvpAppendLog(text);
      pvpActionStatus(text, 'result');
      if (pvpView) {
        const viewTarget = pvpView[event.side].fighters[event.fighterIdx];
        // loop18: 生成側は boundTurns を1減らして残れば足止め継続なのに、
        // 表示側は無条件に消し、残りがある間もバッジが消えていた。
        if (viewTarget && event.stat === 'bind') {
          if ((viewTarget.boundTurns || 0) > 0) viewTarget.boundTurns = (viewTarget.boundTurns || 0) - 1;
          viewTarget.bound = (viewTarget.boundTurns || 0) > 0;
        }
        // 束縛・にらみでためが中断されたら、ため光と構えも消す
        if (viewTarget && viewTarget.chargingSkillId) {
          viewTarget.chargingSkillId = undefined;
          const skipModel = pvpModelForSide(event.side, event.fighterIdx);
          if (skipModel && typeof (window as any).setChargeGlow === 'function') (window as any).setChargeGlow(skipModel, false);
        }
        pvpRefreshHud();
      }
      if (!await pvpWaitForBattleTime(380, epoch)) return false;
      continue;
    }

    if (event.type === 'poison') {
      // 2026/12/16 修正(loop16): HP1で止まる継続ダメージが名目量のまま
      // ログ・数字に出ていた(旧イベント含む)。表示側HPから実量を出し、
      // 減らなければ通常戦闘と同じ「たえている」で数字・被弾を出さない。
      // 減ったときは協力の継続ダメージと同じく被弾・属性演出も出す。
      const model = pvpModelForSide(event.side, event.fighterIdx);
      const viewHpBefore = pvpView ? pvpView[event.side].fighters[event.fighterIdx]?.hp : undefined;
      const actualDamage = viewHpBefore !== undefined
        ? Math.min(event.damage || 0, Math.max(0, viewHpBefore - 1))
        : (event.damage || 0);
      if (actualDamage > 0) {
        pvpAppendLog(`${fighter.name} は 「${event.dotLabel || 'どく'}」で ${actualDamage} のダメージを うけた！`);
        pvpActionStatus(`${fighter.name} は 「${event.dotLabel || 'どく'}」で ダメージ！`, 'result');
        const dotElement = event.dotLabel === 'やけど' ? 'fire' : 'dark';
        window.triggerHitReaction?.(model, { element: dotElement as any, damage: actualDamage });
        if (typeof (window as any).spawnElementEffect === 'function') {
          (window as any).spawnElementEffect(model, dotElement, {});
        }
        window.showDamagePopup?.(
          actualDamage, false, false,
          pvpIsLocalSide(event.side) ? 'ally' : 'enemy', false, model,
        );
      } else {
        pvpAppendLog(`${fighter.name} は 「${event.dotLabel || 'どく'}」に たえている！`);
        pvpActionStatus(`${fighter.name} は 「${event.dotLabel || 'どく'}」に たえている！`, 'result');
      }
      if (pvpView) {
        const viewTarget = pvpView[event.side].fighters[event.fighterIdx];
        if (viewTarget) viewTarget.hp = Math.max(1, viewTarget.hp - actualDamage);
        // loop21: 生成側はラウンド終了に継続ダメージの残りターンを1減らす
        // のに、再生側はバッジの残りターンを同期まで減らさなかった
        // (最後の1ターンでも毒・やけどバッジが残って見えた。通常戦闘・
        // 協力の継続ダメージ再生と同じく、この時点で消費する)。
        if (viewTarget && (viewTarget.dotTurns || 0) > 0) {
          viewTarget.dotTurns = (viewTarget.dotTurns || 0) - 1;
          if (viewTarget.dotTurns <= 0) { viewTarget.dotPctPerTurn = 0; viewTarget.dotLabel = undefined; }
        }
        pvpRefreshHud();
      }
      if (!await pvpWaitForBattleTime(actualDamage > 0 ? 520 : 340, epoch)) return false;
      continue;
    }
  }
  return epoch === pvpPresentationEpoch && !pvpFinished;
}

// 2026/12/11 追加(ため・反撃モーション): ラウンド終了で表示状態が作り直されるため、
// 構え中の盾表示を新しい表示状態へ結び直す。
function pvpRefreshStanceGlows(): void {
  if (!pvpView) return;
  (['parent', 'child'] as PvpSide[]).forEach((side) => {
    pvpView![side].fighters.forEach((fighter, idx) => {
      const model = pvpModelForSide(side, idx);
      if (!model) return;
      // loop20: 気絶中は盾を付け直さない(復活で戻る。残りターンは不変)
      const kind = fighter.hp <= 0 ? null : (fighter.coverTurns || 0) > 0 ? 'cover' : (fighter.counterStanceTurns || 0) > 0 ? 'counter' : null;
      (window as any).setStanceGlow(model, kind, fighter, pvpIsLocalSide(side) ? -1 : 1);
      // ため光も権威状態へ再同期する(おこり・こんらんで中断された場合の残りを消す)
      if (typeof (window as any).setChargeGlow === 'function') {
        if ((fighter as any).chargingSkillId) {
          (window as any).setChargeGlow(model, true, fighter.element || null);
          if (model.userData.chargeGlow) model.userData.chargeGlow.entity = fighter;
        } else {
          (window as any).setChargeGlow(model, false);
        }
      }
    });
  });
}

/** 1ターンの再生が終わったあとの処理: 状態を次のターンへ進め、決着ならリザルト、続くなら次のコマンド選び */
function pvpAfterRound(result: PvpRoundResult): void {
  pvpBattleState = result.state;
  pvpView = pvpCloneState(result.state);
  pvpRefreshStanceGlows();
  pvpLocalActions = null;
  pvpRemoteActions = null;
  pvpCmdPicked = [];

  if (result.state.winner) {
    const outcome: PvpOutcome = result.state.winner === 'draw'
      ? 'draw'
      : (result.state.winner === 'parent') === pvpParent ? 'win' : 'lose';
    pvpRefreshHud();
    // ラウンド上限で決着した場合は、その旨を結果に出す (2026/12/05 追加)
    const byRoundLimit = result.events.some((event) => event.type === 'result' && event.roundLimit);
    if (byRoundLimit) {
      pvpAppendLog(`${PVP_MAX_ROUNDS}ラウンドの上限に達したため、残りHPの割合で勝敗を決めました。`);
      pvpFinish(
        outcome === 'win' ? 'ラウンド上限！ 残りHPの割合でしょうり！'
          : outcome === 'lose' ? 'ラウンド上限！ 残りHPの割合ではいぼく……'
            : 'ラウンド上限！ 残りHPの割合も同点で引き分け！',
        outcome,
      );
    } else {
      pvpFinish(outcome === 'win' ? 'しょうり！' : outcome === 'lose' ? 'はいぼく……' : '引き分け！', outcome);
    }
    return;
  }

  // 演出を見ている間に相手が先に次のターンを選び終えていた場合は、ここで受け付ける
  const pending = pvpPendingRemote;
  pvpPendingRemote = null;
  if (pending && pending.round === result.state.round) pvpRemoteActions = pending.actions;

  pvpBeginCommands();
  pvpSetStatus(`${pvpRemoteName} と対戦中`);
  if (pvpRemoteActions && !pvpLocalActions && !pvpResolving) {
    pvpArmTimeout('相手の選択を受け取りました。行動を決めてください……', () => pvpFinish('時間切れです。相手の勝ちです。', 'lose'));
  }
}

function pvpResolveIfReady(): void {
  if (!pvpBattleState || !pvpLocalActions || !pvpRemoteActions || pvpFinished || pvpResolving) return;
  pvpClearTimeout();
  try {
    const parentActions = pvpParent ? pvpLocalActions : pvpRemoteActions;
    const childActions = pvpParent ? pvpRemoteActions : pvpLocalActions;
    const roundSeed = pvpRoundSeed(pvpLocalNonce, pvpRemoteNonce!, pvpBattleState.round);
    const result = resolvePvpRound(pvpBattleState, parentActions, childActions, roundSeed);
    pvpResolving = true;
    pvpSetStatus('行動を読み合い、戦闘の結果を反映しています……');
    pvpUpdateCommandUI();
    pvpActionStatus('ターン開始！');
    const epoch = pvpPresentationEpoch;
    void pvpAnimateRound(result, epoch).then(
      (completed) => {
        pvpResolving = false;
        if (completed && epoch === pvpPresentationEpoch && !pvpFinished) pvpAfterRound(result);
      },
      (error) => {
        pvpResolving = false;
        pvpAbort(error instanceof Error ? error.message : '対戦演出を再生できませんでした。');
      },
    );
  } catch (error) {
    pvpAbort(error instanceof Error ? error.message : '対戦を続けられません。');
  }
}

// 2026/12/09 追加(戦闘リタイア): 部屋コード対戦のリタイア。リタイアした側の敗北として決着させる
function isPvpBattleActive(): boolean {
  return !!pvpBattleState && !pvpFinished;
}
(window as any).isPvpBattleActive = isPvpBattleActive;

function pvpRetireBattle(): void {
  if (!pvpBattleState || pvpFinished) return;
  // 相手への通知と敗北の決着は即時に行い(相手を待たせない)、
  // ゲームオーバー表示は自分の画面にだけ結果画面の上へ出す。
  pvpSend({ t: 'retire' });
  pvpFinish('リタイアしました。相手の勝ちです。', 'lose', true); // 敗北SEはゲームオーバー演出側で鳴らす
  const show = (window as any).showRetireGameOver;
  if (typeof show === 'function') {
    show('リタイアした……', () => {
      if (typeof (window as any).playBgm === 'function' && (window as any).BGM_PATHS) {
        (window as any).playBgm((window as any).BGM_PATHS.island);
      }
    });
  }
}
(window as any).pvpRetireBattle = pvpRetireBattle;

function pvpFinish(message: string, outcome?: PvpOutcome, skipWipeSe?: boolean): void {
  if (pvpFinished) return;
  pvpFinished = true;
  // 周BJ: 味方対象選びの強調を結果画面の裏に残さない
  pvpAllyTargetPick = null;
  // 周AH: 決着後は背景えらびを開けないようにする(押しても効かない表示を残さない)
  if (pvpBgButton) pvpBgButton.disabled = true;
  // 周BJ: 戦闘前の中断でも開いた背景パネルを閉じる(閉じる手段が無くなる)
  if (pvpBgPanel) pvpBgPanel.hidden = true;
  pvpBgButton?.setAttribute('aria-expanded', 'false');
  pvpPresentationEpoch++;
  pvpClearTimeout();
  pvpStopTimerHud();
  pvpSetStatus(message);
  // 2026/12/04 追加(SE監査): 通常戦闘の決着では勝利/全滅のジングルが鳴るのに対戦だけ無音だった。
  // 中断(outcome なし)と引き分けでは鳴らさない。
  if (outcome === 'win' && typeof window.SFX !== 'undefined' && typeof window.SFX.victory === 'function') window.SFX.victory();
  if (outcome === 'lose' && !skipWipeSe && typeof window.SFX !== 'undefined' && typeof window.SFX.wipe === 'function') window.SFX.wipe();
  if (pvpBattleState) {
    // 2026/12/04 追加(BGM監査): 対戦が終わったら島の曲へ戻す(対戦ルームは島の上の画面なので、
    // 戦闘BGMを流したまま部屋に残ると、ロビーでも戦闘曲が流れ続けてしまう)。
    if (typeof (window as any).playBgm === 'function' && (window as any).BGM_PATHS) {
      (window as any).playBgm((window as any).BGM_PATHS.island);
    }
    // 中断された場合も、画面のHPは正しい状態に合わせる
    pvpView = pvpCloneState(pvpBattleState);
    pvpResolving = false;
    // 2026/12/24 修正(周N): 演出中に決着(退出・リタイア・時間切れ)すると
    // 味方が強調・向きの途中で止まって結果画面の裏に残った。待機へ戻す
    // (倒れている味方は resetAllAllyPoses が倒れた姿勢を付け直す)。
    // 2026/12/24 修正(周R): 味方だけでなく敵側も、途中モーション・縦位置・
    // 奥行き・大きさ・腕脚角度まで決着時専用戻しで待機へ戻す
    // (ひんしは倒れた姿勢を維持する)。
    if (typeof (window as any).settleBattleEndPoses === 'function') (window as any).settleBattleEndPoses();
    else if (typeof (window as any).resetAllAllyPoses === 'function') (window as any).resetAllAllyPoses();
    pvpCloseSkillPanel();
    pvpUpdateCommandUI();
    pvpActionStatus(message, 'result');
    if (pvpBgPanel) pvpBgPanel.hidden = true;
    if (pvpResult && pvpResultTitle && pvpResultMessage) {
      pvpResult.dataset.outcome = outcome ?? 'abort';
      pvpResultTitle.textContent = outcome === 'win' ? 'しょうり！' : outcome === 'lose' ? 'はいぼく……'
        : outcome === 'draw' ? 'ひきわけ' : 'たいせん しゅうりょう';
      pvpResultMessage.textContent = message;
      pvpResult.hidden = false;
    }
  }
  pvpStopPing();
  if (pvpSocket && pvpSocket.readyState < WebSocket.CLOSING) pvpSocket.close();
}

function pvpAbort(message: string): void {
  pvpFinish(message);
}

// PvP封筒形式: {type:'relay', from, data} の封筒をほどく。封筒でなければそのまま返す。
// 封筒の中身が t を持つオブジェクトでない場合(文字列のサーバー信号偽装など)は null を返す。
function pvpUnwrapEnvelope(message: unknown): unknown {
  if (pvpIsRecord(message) && message.type === 'relay' && 'data' in message) {
    const inner = (message as any).data;
    if (!pvpIsRecord(inner) || typeof inner.t !== 'string') return null;
    return inner;
  }
  return message;
}

function pvpHandleMessage(data: string): void {
  // 周AH: 決着・中断後に遅れて届いた通知で結果画面や状態を書き換えない
  if (pvpFinished) return;
  // サーバーからの入室拒否（切断コードが届かない経路があるため先にメッセージで来る）
  if (data.startsWith('{"type":"rejected"')) {
    let code = 0;
    try { code = Number(JSON.parse(data).code) || 0; } catch { /* コード不明でも拒否として扱う */ }
    pvpClearTimeout();
    pvpStopPing(); // 周DF: close側は同一性チェックで戻るため、ここで止める
    if (pvpSocket) {
      const socket = pvpSocket;
      pvpSocket = null;
      try { socket.close(); } catch { /* noop */ }
    }
    pvpSetStatus(code === 1008 ? 'その部屋は満員です。'
      : code === 1007 ? '部屋コードが正しくありません。'
      : code === 1013 ? 'メンテナンス中です。しばらく待ってから試してください。'
      : '部屋に入れませんでした。');
    return;
  }
  if (data === 'start') {
    if (pvpHelloSent) return; // start重複でnonceを作り直さない
    // ゾンビ入替の left の直後に来た start なら、退出扱いを取り消して対戦を始める
    if (pvpLeftGraceTimer !== null) { window.clearTimeout(pvpLeftGraceTimer); pvpLeftGraceTimer = null; }
    pvpSendHello();
    pvpArmTimeout('相手の情報を待っています……', () => pvpAbort('相手の応答がありません。対戦を中止しました。'));
    return;
  }
  if (data === 'left') {
    if (pvpBattleState) { pvpFinish('相手が退出しました。あなたの勝ちです！', 'win'); return; }
    // 相手のゾンビ接続が入れ替わった場合は left の直後に start が来る。
    // 即終了せず短時間だけ待つ（来なければ従来どおり退出表示）
    pvpSetStatus('相手が退出しました。新しい相手を待っています……');
    if (pvpLeftGraceTimer !== null) window.clearTimeout(pvpLeftGraceTimer);
    pvpLeftGraceTimer = window.setTimeout(() => {
      pvpLeftGraceTimer = null;
      if (!pvpBattleState) pvpAbort('相手が退出しました。部屋に入り直してください。');
    }, 1500);
    return;
  }
  if (data === 'rejected') {
    // サーバーの入室拒否。理由の区別(コード不正/満員)は close コード側で出す
    pvpSetStatus('部屋に入れませんでした。コードを確認してください。');
    return;
  }

  // PvP封筒形式: {type:'relay', from, data} の封筒はほどいて中身だけを処理する。
  // 封筒の中身が文字列(start/left等)の場合はサーバー信号の偽装になりうるため無視する。
  // 旧形式(封筒なし)のメッセージも互換期間中はそのまま受け付ける。
  let message: unknown;
  try {
    message = JSON.parse(data);
  } catch {
    // H-9: start/left/rejected 以外の非JSONテキストは無視する
    // (将来のサーバー通知で対戦を落とさない)
    return;
  }
  message = pvpUnwrapEnvelope(message);
  if (message === null) return;
  if (!pvpIsRecord(message) || typeof message.t !== 'string') {
    // H-9: type フィールドのサーバー通知やレコードでないものは無視する。
    // 既知の種類(hello/party/cmd/bg)の中身不正は従来どおり中断する。
    return;
  }

  if (message.t === 'hello') {
    if (pvpBattleState || pvpFinished) return;
    if (pvpRemoteNonce !== null && message.nonce === pvpRemoteNonce) return;
    // 対戦開始後のhello再送は無視する (nonceを変えるとシードがずれる)。
    // 同一nonceの再送も、partyの送り直しとタイムアウト延長を避けるため無視する。
    // nonce衝突時の作り直し (別nonce・開始前) は従来どおり受け付ける。
    if (pvpBattleState || pvpFinished) return;
    if (pvpRemoteNonce !== null && message.nonce === pvpRemoteNonce) return;
    if (message.v !== PVP_VERSION) {
      pvpAbort('相手の対戦バージョンが違います。');
      return;
    }
    if (!Number.isInteger(message.nonce) || Number(message.nonce) < 0 || Number(message.nonce) > 0xffffffff
        || typeof message.name !== 'string' || message.name.length > 40) {
      throw new Error('相手の接続情報が正しくありません。');
    }
    pvpRemoteNonce = Number(message.nonce);
    pvpRemoteName = message.name || 'あいて';
    if (pvpRemoteNonce === pvpLocalNonce) {
      pvpSendHello();
      pvpArmTimeout('接続を調整しています……', () => pvpAbort('接続が確立できませんでした。'));
      return;
    }
    pvpSendParty();
    pvpArmTimeout('パーティ情報を交換しています……', () => pvpAbort('相手のパーティ情報が届きません。'));
    return;
  }
  if (message.t === 'party') {
    if (pvpBattleState || pvpFinished) return; // 開始後の再送は無視する
    if (pvpRemoteNonce === null || pvpLocalTeam === null) {
      throw new Error('相手のパーティ情報を受け取る順番が正しくありません。');
    }
    pvpRemoteTeam = pvpReadRemoteTeam({ name: pvpRemoteName, fighters: message.fighters });
    pvpStartBattle();
    return;
  }
  if (message.t === 'cmd') {
    if (!pvpBattleState || !Array.isArray(message.actions) || !Number.isInteger(message.round)) {
      throw new Error('相手のターン情報が正しくありません。');
    }
    // 同一内容の再送は無視する (内容が違う重複・未来ラウンドは従来どおり中断)。
    // 過ぎたラウンドの再送も状態に影響しないため無視する。
    const sameActions = (known: PvpAction[] | null | undefined): boolean => {
      if (!known || known.length !== (message.actions as unknown[]).length) return false;
      const norm = (list: unknown[]): string => JSON.stringify(list.map((entry) => {
        const a = (entry && typeof entry === 'object') ? entry as Record<string, unknown> : {};
        return [a.fighterIdx ?? null, a.type ?? null, a.targetIdx ?? null, a.skillId ?? null];
      }));
      return norm(known) === norm(message.actions as unknown[]);
    };
    if (Number(message.round) < pvpBattleState.round) return;
    if (Number(message.round) === pvpBattleState.round && sameActions(pvpRemoteActions)) return;
    if (pvpPendingRemote && Number(message.round) === pvpPendingRemote.round
        && sameActions(pvpPendingRemote.actions)) return;
    // こちらがまだ演出を見ている間に、相手が先に次のターンを選んで送ってくることがある。取り置いて、演出のあとで受け付ける
    if (pvpResolving && message.round === pvpBattleState.round + 1 && !pvpPendingRemote) {
      pvpPendingRemote = { round: Number(message.round), actions: message.actions as PvpAction[] };
      return;
    }
    if (pvpRemoteActions || message.round !== pvpBattleState.round) {
      throw new Error('相手のターン情報が正しくありません。');
    }
    pvpRemoteActions = message.actions as PvpAction[];
    if (!pvpResolving && !pvpLocalActions) {
      pvpArmTimeout('相手の選択を受け取りました。行動を決めてください……', () => pvpFinish('時間切れです。相手の勝ちです。', 'lose'));
    }
    pvpResolveIfReady();
    return;
  }
  if (message.t === 'bg') {
    pvpReceiveBackground(message.stage);
    return;
  }
  if (message.t === 'retire') {
    // 2026/12/09 追加(戦闘リタイア): 相手のリタイアはこちらの勝ちとして決着させる
    if (pvpBattleState) pvpFinish('相手がリタイアしました。あなたの勝ちです！', 'win');
    return;
  }
  // H-9: 未知の種類は無視する(将来の拡張で対戦を落とさない)
}

function pvpConnect(rawCode: string): void {
  // H-6: どの経路から呼ばれても文字集合・長さの検証を通す(入力欄側の検証と二重に効かせる)
  const validation = pvpValidateRoomCode(rawCode);
  if (!validation.ok) {
    pvpSetStatus(validation.reason);
    return;
  }
  const code = validation.code;
  if (!pvpRequireVersus()) {
    const msg = (window as any).VERSUS_LOCKED_MESSAGE;
    pvpSetStatus(typeof msg === 'string' && msg ? msg : 'ステージ5が開くと遊べるよ（ステージ4をクリアしよう）');
    return;
  }
  // 2026/12/03 修正(R3-2): 接続中に「部屋を作る/入る」をもう一度押すと、以前は
  // 何も言わずに return していた(入れたのか押せていないのか分からない)。状態を出す。
  if (pvpSocket) { pvpSetStatus('すでに部屋に入っています。'); return; }
  pvpReset();
  try {
    pvpLocalName = typeof TRAINER !== 'undefined' && TRAINER.name ? TRAINER.name : 'プレイヤー';
    pvpLocalTeam = pvpBuildLocalTeam();
  } catch (error) {
    pvpSetStatus(error instanceof Error ? error.message : 'パーティを読み込めませんでした。');
    return;
  }

  let socket: WebSocket;
  try {
    socket = new WebSocket(pvpWebSocketUrl(code));
  } catch {
    pvpSetStatus('接続先URLを確認してください。');
    return;
  }
  pvpSocket = socket;
  pvpArmTimeout('サーバーに接続しています……', () => pvpAbort('接続がタイムアウトしました。'));

  // 周CD: 切断(close)側と同じく接続の同一性を見る。部屋を閉じてすぐ
  // 別の部屋へ入ると、古い接続の遅延通知(left/cmd等)やopen/errorが
  // 新しい部屋の対戦・タイムアウト・状態表示を書き換えていた。
  socket.addEventListener('open', () => {
    if (pvpSocket !== socket) return;
    pvpStartPing(socket);
    pvpArmTimeout('相手が入室するのを待っています……', () => pvpAbort('相手が見つかりませんでした。'));
  });
  socket.addEventListener('message', (event) => {
    if (pvpSocket !== socket) return;
    try {
      pvpHandleMessage(String(event.data));
    } catch (error) {
      pvpAbort(error instanceof Error ? error.message : '通信内容を確認できませんでした。');
    }
  });
  socket.addEventListener('error', () => {
    if (pvpSocket !== socket) return;
    pvpSetStatus('接続エラーです。接続先とネットワークを確認してください。');
  });
  socket.addEventListener('close', (event) => {
    // 2026/12/26修正(周DF): 同一性チェックを先に行う。従来は古い接続の
    // closeでもping停止・タイムアウト消去が走り、部屋を閉じてすぐ別の
    // 部屋へ入ると新しい部屋のping/タイムアウトが止まっていた。
    if (pvpSocket !== socket) return;
    pvpStopPing();
    pvpClearTimeout();
    pvpSocket = null;
    if (pvpFinished) return;
    // 2026/12/05 修正 (対戦監査): 「left」を伴わずソケットだけ切れた場合 (サーバー障害など)、
    // 以前はステータス表示だけで対戦画面が残り続け、試合が宙に浮いていた。
    // 対戦中なら中断の結果画面まで進める。対戦開始前は従来どおりステータス表示のみ。
    if (pvpBattleState) {
      pvpFinish('通信が切れました。対戦を中止しました。');
      return;
    }
    if (event.code === 1007) pvpSetStatus('部屋コードが正しくありません。');
    else if (event.code === 1008) pvpSetStatus('その部屋は満員です。');
    else if (event.code === 1013) pvpSetStatus('メンテナンス中です。しばらく待ってから試してください。');
    else pvpSetStatus('通信が切れました。部屋に入り直してください。');
  });
}

/** コピーボタンは、コピーできるコードがあるときだけ押せる見た目にする(2026/12/10 UI点検) */
function pvpSyncCopyButton(): void {
  const copyBtn = document.getElementById('pvp-copy-code') as HTMLButtonElement | null;
  if (!copyBtn) return;
  copyBtn.disabled = !pvpValidateRoomCode(pvpCodeInput?.value || '').ok;
}

/** 部屋コードをクリップボードへコピーする (入力欄にある6文字が対象) */
async function pvpCopyRoomCode(): Promise<void> {
  const validation = pvpValidateRoomCode(pvpCodeInput?.value || '');
  const code = validation.code;
  if (!validation.ok) {
    pvpSetStatus('コピーできる部屋コードがありません。部屋を作るか、コードを入力してください。');
    return;
  }
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(code);
    } else if (pvpCodeInput) {
      // Clipboard API が使えない環境向けの予備手段
      pvpCodeInput.focus();
      pvpCodeInput.select();
      if (!document.execCommand('copy')) throw new Error('copy failed');
    }
    pvpSetStatus(`部屋コード ${code} をコピーしました。友だちに伝えてください。`);
  } catch {
    pvpSetStatus(`コピーできませんでした。部屋コード ${code} を手で伝えてください。`);
  }
}

function pvpJoinFromInput(): void {
  // H-2: 送信前に大文字化・文字種・長さ(6文字)を検証し、不正なら理由を表示する
  const validation = pvpValidateRoomCode(pvpCodeInput?.value || '');
  if (!validation.ok) {
    pvpSetStatus(validation.reason);
    return;
  }
  if (pvpCodeInput) pvpCodeInput.value = validation.code;
  pvpConnect(validation.code);
}

/** ステージ5ゲート(部屋コード対戦)。未解放なら条件を伝えて false。 */
function pvpRequireVersus(): boolean {
  if (typeof (window as any).requireVersusUnlocked === 'function') return (window as any).requireVersusUnlocked();
  return true;
}

function pvpOpen(): void {
  if (!pvpOverlay) return;
  // 2026/12/08 追加(重なり不具合): 会話中は部屋コード対戦を開かない
  if (typeof (window as any).isDialogueOpenNow === 'function' && (window as any).isDialogueOpenNow()) return;
  if (!pvpRequireVersus()) return;
  // 周AH: 接続中・対戦中に開き直しても状態を初期化しない(接続だけ残って
  // 「すでに部屋に入っています」で詰まる)。閉じた接続の残りだけ片付ける。
  if (pvpSocket && pvpSocket.readyState < WebSocket.CLOSING) {
    pvpOverlay.hidden = false;
    return;
  }
  pvpSocket = null;
  pvpReset();
  pvpSetStatus('部屋を作るか、友だちのコードを入力してください。');
  pvpOverlay.hidden = false;
  pvpSyncCopyButton();
  // タッチ端末では開いた直後にキーボードが出て画面を覆わないよう、細かいポインタのときだけ入力欄へ寄せる
  if (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches) pvpCodeInput?.focus();
  pvpWarmBackend();
}

function pvpWarmBackend(): void {
  try {
    const url = new URL(pvpWebSocketUrl(''));
    url.pathname = '/health';
    url.search = '';
    url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
    void fetch(url.toString(), { mode: 'no-cors' }).then(() => {
      if (!pvpSocket) pvpSetStatus('サーバーに接続しました。部屋を作るか、コードを入力してください。');
    }).catch(() => {
      if (!pvpSocket) pvpSetStatus('サーバーの起動を確認できませんでした。接続時に再試行します。');
    });
  } catch (error) {
    pvpSetStatus(error instanceof Error ? error.message : '接続先を確認してください。');
  }
}

function pvpClose(): void {
  // 2026/12/24 修正(周N): 対戦中に閉じても pvpBattleState が残り、
  // isPvpBattleActive が true のままだった(次の通常戦闘のリタイアが
  // 対戦リタイア扱いになる)。戦闘BGMも島で流れ続けた。閉じたら
  // 状態を初期化し、対戦中だった場合は島の曲へ戻す。
  const wasBattle = !!pvpBattleState && !pvpFinished;
  pvpReset();
  pvpStopPing();
  if (pvpSocket && pvpSocket.readyState < WebSocket.CLOSING) pvpSocket.close();
  pvpClearTimeout();
  pvpStopTimerHud();
  if (wasBattle && typeof (window as any).playBgm === 'function' && (window as any).BGM_PATHS) {
    (window as any).playBgm((window as any).BGM_PATHS.island);
  }
  if (pvpOverlay) pvpOverlay.hidden = true;
  pvpSocket = null;
}

/**
 * 2026/12/26修正(周DF): セーブ置き換えで部屋コード対戦の状態も畳む。
 * 対戦中は周CXの戦闘畳みがリタイア決着させるが、部屋待機(接続済み・
 * パーティ交換済み)と結果画面は battleState が無く素通りしていた。
 * 残すと置き換え前の編成で対戦が始まったり、結果画面が置き換え後の
 * 冒険の上に残ったりしていた。通常の閉じ処理(pvpClose)で接続・
 * タイマー・画面・編成を片付ける。
 */
function resetPvpRoomStateForSaveRestore(): void {
  pvpClose();
}
(window as any).resetPvpRoomStateForSaveRestore = resetPvpRoomStateForSaveRestore;

function initOnlineRoom(): void {
  document.getElementById('btn-open-pvp')?.addEventListener('click', pvpOpen);
  document.getElementById('pvp-create-room')?.addEventListener('click', () => {
    const code = pvpGenerateRoomCode();
    if (pvpCodeInput) pvpCodeInput.value = code;
    pvpSyncCopyButton();
    pvpSetStatus(`部屋コード ${code} を友だちに伝えてください。接続しています……`);
    pvpConnect(code);
  });
  document.getElementById('pvp-join-room')?.addEventListener('click', pvpJoinFromInput);
  // 部屋コードのコピーボタン (2026/12/05 追加: コードを手で伝える手間をなくす)
  document.getElementById('pvp-copy-code')?.addEventListener('click', () => { void pvpCopyRoomCode(); });
  // とくぎパネルの「つかう/とじる」: 通常戦闘側のハンドラは対戦中 (battleState なし) は
  // 動かないため、対戦のパネルを開いている間だけこちらが処理する
  pvpSkillUseButton?.addEventListener('click', () => { if (pvpSkillPanelFighter !== null) pvpUseSelectedSkill(); });
  pvpSkillCloseButton?.addEventListener('click', () => { if (pvpSkillPanelFighter !== null) pvpCloseSkillPanel(); });
  document.getElementById('pvp-close')?.addEventListener('click', () => {
    // 2026/12/10 誤タップ点検: 部屋につながっているときは確認を挟む。
    // 対戦中の誤タップは相手の勝ち(切断負け)になるため、文面でも知らせる。
    const connected = !!pvpSocket && pvpSocket.readyState < WebSocket.CLOSING;
    if (!connected || typeof (window as any).openConfirmDialog !== 'function') { pvpClose(); return; }
    const opened = (window as any).openConfirmDialog({
      id: 'pvp-close-confirm',
      message: pvpBattleState
        ? '対戦の途中です。画面をとじると あなたの負けになります。\n本当に 閉じますか？'
        : '部屋を出て 画面を閉じますか？',
      yesLabel: 'とじる',
      noLabel: 'やめる',
      initialFocus: 'no',
      keyboardFollowsFocus: true,
      onYes: () => pvpClose(),
    });
    if (!opened && typeof showToast === 'function') showToast('いま 確認中だよ');
  });
  pvpCodeInput?.addEventListener('input', () => {
    // H-2: 入力時に大文字化＋生成集合の文字だけ残す(長さは最大6文字)
    pvpCodeInput.value = pvpCodeInput.value.toUpperCase().split('').filter((ch) => PVP_CODE_ALPHABET.includes(ch)).join('').slice(0, PVP_CODE_LENGTH);
    pvpSyncCopyButton();
  });
  // Enterキーでも部屋に入れる(2026/12/10 UI点検)
  pvpCodeInput?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      pvpJoinFromInput();
    }
  });
  pvpSyncCopyButton();
  pvpBgButton?.addEventListener('click', () => {
    if (!pvpBgPanel) return;
    pvpBgPanel.hidden = !pvpBgPanel.hidden;
    pvpBgButton.setAttribute('aria-expanded', String(!pvpBgPanel.hidden));
  });
  pvpBgList?.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-stage]');
    if (button) pvpPickBackground(Number(button.dataset.stage));
  });
  pvpReturnButton?.addEventListener('click', pvpClose);
}

// テスト・後続担当向けの公開(H-1/H-2 部屋コード)
(window as any).PvpRoomCode = {
  alphabet: PVP_CODE_ALPHABET,
  length: PVP_CODE_LENGTH,
  generate: pvpGenerateRoomCode,
  validate: pvpValidateRoomCode,
  connect: pvpConnect,
  unwrapEnvelope: pvpUnwrapEnvelope,
};

initOnlineRoom();
