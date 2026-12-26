/* =========================================================
   cloud-save.ts — クラウドセーブ（フェーズ3）
   ローカルセーブ(localStorage)が正。クラウドは同期先。
   通信に失敗してもゲームは止めない（ローカルで遊び続けられる）。
========================================================= */

interface CloudPending {
  deviceId: string;
  operation: string; // bootstrap | redeem | rotate
  idempotencyKey: string | null;
}

interface CloudState {
  deviceId: string | null;
  playerId: string | null;
  lastRevision: number;
  lastSyncAt: number;
  dirty: boolean;
  pending: CloudPending | null;
  transferred: boolean;
  codePromptedFirstSave: boolean;
  codePromptedProgress: boolean;
  setupDismissedAt: number;
  // 2026/12/09 追加: 表示名。displayName はサーバー保存済みの控え、
  // pendingDisplayName は登録前に決めた名前(登録完了時にサーバーへ送る)。
  displayName: string;
  pendingDisplayName: string;
  // 2026/12/09 追加: 引き継ぎ(redeem)の確定は済んだが、サーバーのセーブの
  // 取り込みが終わっていない状態。true の間は同期PUTを止めてサーバーの
  // セーブを上書きしないようにし、起動時・オンライン復帰時に取り込みを
  // 再試行する。旧セーブには無い項目なので、読み込み時の既定値で補う。
  redeemAdoptPending: boolean;
  // 2026/12/09 追加(実機事故対策): サーバーのセーブを取り込んだ直後は、
  // 実行中のゲームが古い状態をメモリに保持したままで、再読み込み時の
  // 離脱時オートセーブ(beforeunload)が古い状態を書き戻し、一致した
  // lastRevision のまま初期セーブがPUTされてサーバーを上書きした。
  // 取り込み開始から「再読み込み後に読み込まれたセーブがサーバーの
  // セーブと一致する」ことを確認できるまで、このガードで同期PUTを止める。
  // serverAdoptStaleHash は取り込み前のこの端末のセーブ(古い状態)の
  // 指紋、serverAdoptSaveHash は取り込んだサーバーのセーブの指紋。
  serverAdoptPending: boolean;
  serverAdoptRevision: number;
  serverAdoptStaleHash: string;
  serverAdoptSaveHash: string;
  // 2026/12/15 追加(セーブ夜間点検): 自動保存を始める意思表示をしたのに登録が
  // 失敗した状態。次回起動時・オンライン復帰時・定期処理で再試行するために残す。
  bootstrapWanted: boolean;
}

const CLOUD_STATE_KEY = 'kuutabi_cloud_v1';
// 2026/12/10 変更(旧クライアントのバージョンずれ対策): リリースごとに CLOUD_CLIENT_VERSION を上げる。
// package.json の version と合わせて上げること。
// サーバー側の forceUpdateBelow / minClientVersion はこの値と比較され、
// 古すぎるクライアントは cloudCommStopped で同期を止められる。上げ忘れは
// test_save_version_guard.js の pins(package.json との一致)で固定する。
const CLOUD_CLIENT_VERSION = '1.3.0';

// 2026/12/10 追加: サーバーのセーブが未来版のときの案内(セッションに1回だけ)。
// 未来版セーブは取り込みも上書きもせず、同期を止めたまま更新を案内する。
let cloudFutureSaveNoticeShown = false;
function cloudShowFutureSaveNotice(): void {
  cloudConflictPending = true;
  cloudSetStatus('conflict');
  if (cloudFutureSaveNoticeShown) return;
  cloudFutureSaveNoticeShown = true;
  if (typeof (window as any).showFutureSaveMessage === 'function') {
    (window as any).showFutureSaveMessage();
  } else if (typeof showToast === 'function') {
    showToast('新しいバージョンのセーブです。ゲームを更新してください（ページを再読み込みすると最新版になります。再読み込みしても変わらない場合は、ブラウザのキャッシュを消してから開き直してください）');
  }
}

// 2026/12/10 追加(旧クライアントのバージョンずれ対策): サーバーが「このクライアントは
// 古い」として409で同期PUTを拒否したときの受け止め。同期を止めて更新を案内し、
// 上書きの再試行はしない(再試行しても同じ拒否になるうえ、古い形式での上書きが
// 新項目を消す事故につながるため)。同版でキーが消えるPUTはサーバー側で世代を
// 保全して受け付けられるため、ここには来ない(通常の同期成功として扱う)。
let cloudUpdateRequiredShown = false;
function cloudIsUpdateRequiredCode(code: string): boolean {
  return code === 'save_schema_downgrade' || code === 'client_downgrade' || code === 'client_update_required';
}
function cloudStopForUpdateRequired(): void {
  cloudCommStopped = true;
  if (cloudSyncTimer !== null) { window.clearTimeout(cloudSyncTimer); cloudSyncTimer = null; }
  cloudSetStatus('stopped');
  if (cloudUpdateRequiredShown) return;
  cloudUpdateRequiredShown = true;
  cloudShowUpdateGuidance('ゲームを更新してください。ページを再読み込みすると最新版になります。');
}

// 2026/12/16 修正(フロント監査候補4): クラウド/引き継ぎ文字列やlocalStorage本体に
// BOMが付いているとJSON.parseで弾かれ、読み込み・同期が止まる余地があった。
function stripCloudBom(content: unknown): string {
  return typeof content === 'string' ? content.replace(/^\uFEFF/, '') : '';
}

/** サーバーのセーブ文字列が未来版かどうか(壊れたJSONは未来版とみなさない)。 */
function cloudIsFutureSaveData(saveData: string | null): boolean {
  if (typeof saveData !== 'string') return false;
  try {
    return typeof isFutureSaveVersion === 'function' && isFutureSaveVersion(JSON.parse(stripCloudBom(saveData)));
  } catch (err) {
    return false;
  }
}

function cloudApiBase(): string {
  const configured = (window as any).PVP_WS_BASE_URL;
  if (typeof configured === 'string' && configured.trim()) {
    return configured.trim().replace(/\/+$/, '').replace(/^wss:/, 'https:').replace(/^ws:/, 'http:');
  }
  return 'https://kuutabi-backend.onrender.com';
}

function cloudLoadState(): CloudState {
  const fallback: CloudState = {
    deviceId: null, playerId: null, lastRevision: 0, lastSyncAt: 0,
    dirty: false, pending: null, transferred: false,
    codePromptedFirstSave: false, codePromptedProgress: false, setupDismissedAt: 0,
    displayName: '', pendingDisplayName: '', redeemAdoptPending: false,
    serverAdoptPending: false, serverAdoptRevision: 0, serverAdoptStaleHash: '', serverAdoptSaveHash: '', bootstrapWanted: false,
  };
  try {
    const raw = localStorage.getItem(CLOUD_STATE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(stripCloudBom(raw));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fallback;
    // 2026/12/20 修正(セーブ夜間点検): 記録の型が崩れていると、壊れた
    // deviceIdで通信し続けたり dirty が解けなくなったりするため、
    // 項目ごとに型を確認し、合わないものは既定値へ戻す。
    const str = (v: any): string => (typeof v === 'string' ? v : '');
    const strOrNull = (v: any): string | null => (typeof v === 'string' && v ? v : null);
    const num = (v: any): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
    const bool = (v: any): boolean => v === true;
    const pendingRaw = parsed.pending;
    const pending: CloudPending | null = pendingRaw && typeof pendingRaw === 'object' && !Array.isArray(pendingRaw)
      && typeof pendingRaw.deviceId === 'string' && pendingRaw.deviceId
      && typeof pendingRaw.operation === 'string' && pendingRaw.operation
      ? {
          deviceId: pendingRaw.deviceId,
          operation: pendingRaw.operation,
          idempotencyKey: typeof pendingRaw.idempotencyKey === 'string' ? pendingRaw.idempotencyKey : null,
        }
      : null;
    return {
      deviceId: strOrNull(parsed.deviceId),
      playerId: strOrNull(parsed.playerId),
      lastRevision: num(parsed.lastRevision),
      lastSyncAt: num(parsed.lastSyncAt),
      dirty: bool(parsed.dirty),
      pending,
      transferred: bool(parsed.transferred),
      codePromptedFirstSave: bool(parsed.codePromptedFirstSave),
      codePromptedProgress: bool(parsed.codePromptedProgress),
      setupDismissedAt: num(parsed.setupDismissedAt),
      displayName: str(parsed.displayName),
      pendingDisplayName: str(parsed.pendingDisplayName),
      redeemAdoptPending: bool(parsed.redeemAdoptPending),
      serverAdoptPending: bool(parsed.serverAdoptPending),
      serverAdoptRevision: num(parsed.serverAdoptRevision),
      serverAdoptStaleHash: str(parsed.serverAdoptStaleHash),
      serverAdoptSaveHash: str(parsed.serverAdoptSaveHash),
      bootstrapWanted: bool(parsed.bootstrapWanted),
    };
  } catch (err) {
    return fallback;
  }
}

// 2026/12/14 追加(セーブ候補3): 自動保存の記録を書けなかったことを知らせたか
// (セッションに1回だけ。記録が無いと再起動時に端末登録を失い、別の登録が
// 作られてしまうため、無言にはしない)。
let cloudStateSaveWarned = false;

function cloudSaveState(state: CloudState): void {
  const text = JSON.stringify(state);
  try {
    localStorage.setItem(CLOUD_STATE_KEY, text);
    return;
  } catch (err) { /* 容量不足の可能性。控えを消して空きを作り、もう一度だけ試す */ }
  // 本体セーブが正常なときだけ控え(_backup)を消す(控えが唯一の写しのときは消さない)
  try {
    const main = localStorage.getItem(SAVE_KEY);
    let mainValid = false;
    if (main) {
      try {
        const parsedMain = JSON.parse(stripCloudBom(main));
        mainValid = typeof isLoadableSaveData === 'function'
          ? isLoadableSaveData(parsedMain)
          : (typeof isValidSaveData === 'function' && isValidSaveData(parsedMain));
      } catch (err) { mainValid = false; }
    }
    const backup = mainValid ? localStorage.getItem(`${SAVE_KEY}_backup`) : null;
    if (mainValid) localStorage.removeItem(`${SAVE_KEY}_backup`);
    try {
      localStorage.setItem(CLOUD_STATE_KEY, text);
    } catch (err) {
      // 記録も書けなかったら控えを戻しておく(書ける範囲で)
      if (backup) {
        try { localStorage.setItem(`${SAVE_KEY}_backup`, backup); } catch (restoreErr) { /* noop */ }
      }
      throw err;
    }
    return;
  } catch (err) { /* それでも書けない場合は下で知らせる */ }
  if (!cloudStateSaveWarned && typeof showToast === 'function') {
    cloudStateSaveWarned = true;
    showToast('セーブの自動保存の記録を 保存できませんでした……（容量がいっぱいかも。設定のバックアップからファイルに書き出しておくと安心だよ）');
  }
}

let cloudState: CloudState = cloudLoadState();
// 2026/12/25 修正(周AC点検): 再読み込み直後は起動時チェックが終わるまで
// 一律「まだ保存されていません」と出ていた。前回保存できていた端末では
// 実態と違うため、端末に残した記録から初期表示を決める(チェック結果で
// あとから正しい状態へ上書きされる)。
function cloudInitialStatus(): string {
  if (cloudState.transferred) return 'transferred';
  if (cloudState.redeemAdoptPending || cloudState.serverAdoptPending) return 'adopt-pending';
  if (!cloudState.deviceId) return 'local';
  if (cloudState.dirty) return 'offline';
  if (cloudState.lastSyncAt > 0) return 'synced';
  return 'local';
}
let cloudStatus: string = cloudInitialStatus(); // local | syncing | synced | offline | stopped | transferred | conflict
let cloudSyncInFlight = false;
// 2026/12/11 追加(安定性試験で検出): 「この端末の続きで上書き」処理の実行中。
// 処理中は定期同期PUTを止め、進行中のPUTが終わってから上書きする。
// 止めないと古いrevisionの定期PUTが409になり、上書きPUTが実行中PUTに
// 飲み込まれて競合が解消できない形になる。
let cloudForceOverwriteInFlight = false;
let cloudSyncTimer: number | null = null;
let cloudLatestSaveData: string | null = null;
let cloudRetryAt = 0;
let cloudStarted = false;
// 2026/12/09 追加(フェーズ5追加API): バージョン条件(forceUpdateBelow/minClientVersion/
// cloudSaveEnabled=false)でクラウド通信を止めた状態。true の間は version 確認と
// エラー報告以外の通信を出さない(ローカル保存で遊び続けられる)。
let cloudCommStopped = false;
let cloudConflictPending = false;
let cloudLastSyncedSaveData: string | null = null;
// 2026/12/08 追加: 「はじめから」でローカルセーブを意図的に消した直後は、
// クラウドの旧セーブを自動で取り込まない(新しい冒険に旧記録が混ざるため)。
// 新しい冒険の最初のセーブが書かれた時点で解除され、そのセーブで上書き同期する。
let cloudSuppressAdoptAfterDelete = false;
// 2026/12/08 追加(監視監査): 恒久的な失敗(400/403/413等)で送れなかったセーブ内容。
// 同じ内容の再送を止め、内容が変わったときだけ再試行する。
let cloudPermanentFailSaveData: string | null = null;
let cloudConfirmInFlight = false;
// 2026/12/16 追加(セーブ・引き継ぎ点検): bootstrap実行中のconfirm期限切れを
// 呼び出し側(cloudBootstrapOnce)へ伝える印。confirm側で cloudBootstrap() を
// await すると、実行中Promiseの完了待ちと循環して永久に止まっていた。
let cloudConfirmExpiredBootstrap = false;
// 2026/12/09 追加: 恒久失敗の理由(設定画面の状態表示に添える)。成功で消す。
let cloudLastErrorReason = '';
// 2026/12/09 追加: invalid_device(サーバー側に端末登録が無い)からの再登録は
// セッション中1回だけ試す。繰り返すとブートストラップの連打になるため。
let cloudInvalidDeviceRecoveryTried = false;
let cloudInvalidDeviceRecoveryInFlight = false;
// 2026/12/09 追加: 引き継ぎ後のセーブ取り込み再試行の二重実行と、
// 再試行ダイアログの重ね表示を防ぐ。
let cloudRedeemAdoptInFlight = false;
let cloudRedeemAdoptDialogOpen = false;
// 2026/12/14 追加(リリース前点検): 発行処理の二重実行防止。同期待ちの間に
// 再度発行すると、先に表示したコードが後発の発行で無効化されてしまうため。
let cloudIssueInFlight = false;
// 2026/12/25 修正(周BL点検): 保存データ削除の二重実行防止。
let cloudDeleteInFlight = false;

/**
 * 2026/12/25 修正(周BL点検): セーブを置き換える操作同士の排他。
 * 前の続き復元・引き継ぎ・コード発行・保存データ削除は、確認ダイアログを
 * 閉じたあと通信が終わるまで設定画面が操作できたため、復元中に引き継ぎや
 * 削除、引き継ぎ中に発行(前のコード無効化)などを重ねて実行できた。
 * どれか1つが実行中なら、他のセーブ操作は理由を出して止める。
 */
function cloudSaveOperationBusy(): boolean {
  // 2026/12/26 修正(周CL点検): 周BLの4操作以外にも、セーブや端末登録を
  // 置き換える進行中処理がある。この端末の続きで保存(上書き)・競合の
  // 自動解決・引き継ぎ取り込み再試行・登録/確定の再開(再読み込み後に
  // 自動で走る)・端末再登録・取り込み検証・前の続き一覧読み込みの最中に
  // 発行/引き継ぎ/削除/復元を重ねると、置き換わる前の続きを指すコードの
  // 発行や、削除したはずの登録の復活、古い端末向け応答による新しい
  // 端末への「引き継ぎ済み」誤判定が起きていた。どれか実行中なら止める。
  // (各処理の内部から呼ぶ同期・取り込み・上書きはこの判定を通らないため
  //  自分自身で止まることはない)
  return !!(cloudRedeemInFlight || cloudIssueInFlight
    || cloudGenerationRestoreInFlight || cloudDeleteInFlight
    || cloudForceOverwriteInFlight || cloudConflictResolving
    || cloudRedeemAdoptInFlight || cloudBootstrapInFlight
    || cloudConfirmInFlight || cloudInvalidDeviceRecoveryInFlight
    || cloudServerAdoptVerifyInFlight || cloudGenerationsInFlight);
}
function cloudGuardSaveOperation(): boolean {
  if (!cloudSaveOperationBusy()) return false;
  showToast('セーブの処理中です。終わってから、もう一度試してください');
  return true;
}

function cloudSetStatus(status: string): void {
  cloudStatus = status;
  cloudRenderSettings();
  const el = document.getElementById('cloud-title-status');
  if (el) el.textContent = 'セーブ：' + cloudStatusText();
}

function cloudStatusText(): string {
  switch (cloudStatus) {
    case 'syncing': return '保存中……';
    case 'synced': return '保存済み';
    case 'offline': return 'まだ保存できていません（あとで送ります）';
    case 'stopped': return '自動保存は止まっています（この端末には保存されています）';
    case 'transferred': return '別の端末へ引き継ぎ済み';
    case 'conflict': return '続きを確認中です';
    case 'adopt-pending': return 'セーブの読み込み待ちです';
    case 'error': return cloudLastErrorReason
      ? `保存できません（${cloudLastErrorReason}。この端末には保存されています）`
      : '保存できません（この端末には保存されています）';
    default: return cloudState.deviceId ? 'まだ保存されていません' : '自動保存はまだ始まっていません';
  }
}

function cloudUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

interface CloudApiResult {
  status: number;
  body: any;
}

async function cloudApi(method: string, path: string, body?: any, token?: string | null): Promise<CloudApiResult> {
  // 2026/12/09 追加(フェーズ5追加API): バージョン条件で通信停止中は、version 確認
  // (メンテナンス復帰の監視)とエラー報告(旧版の診断用)以外を出さない。
  if (cloudCommStopped && path !== '/api/v1/version' && path !== '/api/v1/error-reports') {
    return { status: 0, body: null };
  }
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), 30000) : null;
  try {
    const res = await fetch(`${cloudApiBase()}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller ? controller.signal : undefined,
    });
    let parsed: any = null;
    try { parsed = await res.json(); } catch (err) { parsed = null; }
    if (res.status === 503 && parsed && parsed.errorCode === 'maintenance') {
      cloudShowMaintenance(String(parsed.message || ''));
    }
    // 2026/12/09 追加: 現在の端末登録がサーバーに無い(invalid_device)なら、
    // どの画面の通信でも再登録の復旧へ回す。再登録中の通信(pendingの
    // トークン)は deviceId と一致しないため誤発火しない。
    if (res.status === 401 && parsed && parsed.errorCode === 'invalid_device'
        && token && cloudState.deviceId && token === cloudState.deviceId) {
      void cloudRecoverInvalidDevice();
    }
    return { status: res.status, body: parsed };
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

function cloudErrorCode(result: CloudApiResult): string {
  return result.body && typeof result.body.errorCode === 'string' ? result.body.errorCode : '';
}

function cloudLocalSaveData(): string | null {
  try { return localStorage.getItem(SAVE_KEY); } catch (err) { return null; }
}

function cloudSaveSchemaVersion(saveData: string | null): number {
  // セーブが無い・読めないときは現行の SAVE_VERSION を名乗る(古い版数を
  // 申告すると、サーバー側の版数判定で古いクライアント扱いになるため)
  const fallback = (typeof SAVE_VERSION === 'number') ? SAVE_VERSION : 5;
  if (!saveData) return fallback;
  try {
    const parsed = JSON.parse(stripCloudBom(saveData));
    return typeof parsed.version === 'number' ? parsed.version : fallback;
  } catch (err) {
    return fallback;
  }
}

/** ローカルセーブが書かれた直後に save.ts から呼ばれる。 */
function cloudOnLocalSave(saveData: string): void {
  // 2026/12/09 追加(実機事故対策): サーバーのセーブの取り込みガード中は、
  // 古い状態の書き戻しで dirty 化しない(同期PUTの予約もしない)。
  // 書き戻された内容が本物かどうかは、ガードの検証(cloudVerifyServerAdopt)
  // がサーバーのセーブと比べて判定する。
  if (cloudState.serverAdoptPending) {
    cloudLatestSaveData = saveData;
    return;
  }
  // 新しい冒険のセーブが書かれたら、旧セーブ取り込みの抑制は解除する
  // (このセーブが通常の同期でクラウドを上書きする)
  cloudSuppressAdoptAfterDelete = false;
  cloudLatestSaveData = saveData;
  if (!cloudState.deviceId || cloudState.transferred) return;
  cloudState.dirty = true;
  cloudSaveState(cloudState);
  // 2026/12/25 修正(周AC点検): 送る前の未保存分がある間も「保存済み」の
  // ままだった。表示を実態(まだ送れていない)に合わせる。
  if (cloudStatus === 'synced') cloudSetStatus('offline');
  cloudScheduleSync(1500);
}

/**
 * ローカルセーブが意図的に削除された直後に save.ts から呼ばれる(はじめから)。
 * 旧セーブの控えを捨てて保留中の同期を止め、起動時の自動取り込みも止める。
 * クラウド側の旧セーブ自体は、新しい冒険の最初のセーブ同期で上書きされる。
 */
function cloudOnLocalSaveDeleted(): void {
  cloudClearConflictRestorePending();
  try { localStorage.removeItem(CLOUD_CONFLICT_NOTICE_KEY); } catch (err) { /* noop */ }
  cloudSuppressAdoptAfterDelete = true;
  cloudLatestSaveData = null;
  cloudLastSyncedSaveData = null;
  cloudConflictPending = false;
  // 新しい冒険を始める選択なので、引き継ぎの取り込み待ちは取り消す
  // (新しい冒険の最初のセーブが通常どおり同期される)
  if (cloudState.redeemAdoptPending) {
    cloudState.redeemAdoptPending = false;
    cloudSaveState(cloudState);
  }
  // 取り込みガードも新しい冒険の選択で取り消す
  cloudClearServerAdoptPending();
  if (cloudSyncTimer !== null) { window.clearTimeout(cloudSyncTimer); cloudSyncTimer = null; }
  if (cloudState.dirty) {
    cloudState.dirty = false;
    cloudSaveState(cloudState);
  }
  // 2026/12/26修正(周DN点検): 取り込み待ちを解いても状態表示が
  // 「読み込み待ち」のまま残り、設定を開き直しても古い表示だった。
  // 新しい冒険はまだ保存されていない実態へ合わせる。
  cloudSetStatus(cloudState.transferred ? 'transferred'
    : cloudCommStopped ? 'stopped' : 'local');
}

/**
 * ローカルセーブが意図的に置き換えられた直後に save.ts から呼ばれる
 * (ファイル読み込み・バックアップ復元。置き換え後は loadGame でメモリも
 * 置き換え済み)。取り込みガードは「メモリが古い状態を保持している」前提の
 * 歯止めなので、その前提が消えたここで解く。解かないとガード検証が
 * 置き換えた内容を古い状態の書き戻しとみなし、サーバーのセーブへ戻して
 * 意図的な読み込みを黙って取り消してしまう。引き継ぎの取り込み待ちも
 * 同じく解き、通常の同期(サーバーが進んでいれば409で自動解決)に回す。
 */
function cloudOnLocalSaveReplaced(saveData: string): void {
  cloudClearServerAdoptPending();
  cloudState.redeemAdoptPending = false;
  cloudConflictPending = false;
  cloudSuppressAdoptAfterDelete = false;
  cloudLatestSaveData = saveData;
  if (!cloudState.deviceId || cloudState.transferred) {
    cloudSaveState(cloudState);
    // 2026/12/26修正(周DN点検): 取り込み待ちを解いたら設定表示も合わせる
    // (「この端末の続きで保存する」ボタンと状態表示を古いまま残さない)。
    cloudSetStatus(cloudState.transferred ? 'transferred'
      : cloudCommStopped ? 'stopped' : 'local');
    return;
  }
  cloudState.dirty = true;
  cloudSaveState(cloudState);
  // 2026/12/25 修正(周AC点検): 置き換えた直後の未送信分も「保存済み」と
  // 言わない(通常保存と同じ扱い)。
  // 2026/12/26修正(周DN点検): 取り込み待ち中に置き換えた場合も、解けた
  // 取り込み待ちの表示とボタンを残さないよう、未送信として描き直す。
  cloudSetStatus(cloudCommStopped ? 'stopped' : 'offline');
  cloudScheduleSync(1500);
}

function cloudScheduleSync(delayMs: number): void {
  if (cloudSyncTimer !== null) window.clearTimeout(cloudSyncTimer);
  cloudSyncTimer = window.setTimeout(() => {
    cloudSyncTimer = null;
    void cloudSyncNow();
  }, delayMs);
}

/**
 * 同期PUT成功後に未保存分が残っているか。
 * 2026/12/20 修正(セーブ夜間点検): PUT進行中に「はじめから」で削除すると
 * cloudLatestSaveData が null になり、単純な !== 比較では dirty が true へ
 * 戻って、ローカルセーブが無い間は解けず永続化していた(「前の続きに戻す」
 * が開けなくなる)。削除済み・ローカルと一致する場合は未保存なしとする。
 */
function cloudDirtyAfterSync(sentSaveData: string): boolean {
  if (cloudSuppressAdoptAfterDelete && !cloudLatestSaveData && !cloudLocalSaveData()) return false;
  const current = cloudLatestSaveData || cloudLocalSaveData();
  if (!current) return false;
  return current !== sentSaveData;
}

async function cloudSyncNow(force = false, fromForceOverwrite = false, alignRetried = false): Promise<void> {
  if (cloudCommStopped) return;
  // 上書き処理中は他の同期を止める(上書き側のPUTだけを通す)
  if (cloudForceOverwriteInFlight && !fromForceOverwrite) return;
  if (cloudSyncInFlight) {
    if (!force) return;
    // 強制同期は進行中のPUTが終わるまで待ってから送る(飲み込まれ防止)
    for (let i = 0; i < 300 && cloudSyncInFlight; i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    if (cloudSyncInFlight) return;
  }
  if (!cloudState.deviceId || cloudState.transferred) return;
  // 2026/12/15 修正(セーブ夜間点検): 「この端末の続きで保存する」上書き経路だけは
  // 競合・取り込み待ちガードを越えて送る。ガード自体は成功するまで解かない
  // (失敗したときに取り込み待ちのまま戻れるようにするため)。
  if (cloudConflictPending && !fromForceOverwrite) return;
  // 2026/12/09 追加: 引き継ぎ後の取り込みが終わるまではPUTを出さない。
  // 古いlastRevisionのまま送ると、revisionが偶然一致したときに
  // サーバーのセーブをこの端末のセーブで上書きしてしまうため。
  if (cloudState.redeemAdoptPending && !fromForceOverwrite) { cloudSetStatus('adopt-pending'); return; }
  // 2026/12/09 追加(実機事故対策): サーバーのセーブの取り込みガード中は
  // まず一致の検証を進め、解けない間はPUTを出さない。
  if (cloudState.serverAdoptPending && !fromForceOverwrite) {
    await cloudVerifyServerAdopt();
    if (cloudState.serverAdoptPending) { cloudSetStatus('adopt-pending'); return; }
    if (cloudSyncInFlight) return;
  }
  if (!force && Date.now() < cloudRetryAt) return;
  const saveData = cloudLatestSaveData || cloudLocalSaveData();
  if (!saveData) return;
  if (saveData === cloudPermanentFailSaveData) { cloudSetStatus('error'); return; }
  if (saveData === cloudLastSyncedSaveData) {
    if (cloudState.dirty) { cloudState.dirty = false; cloudSaveState(cloudState); }
    cloudSetStatus('synced');
    return;
  }
  cloudSyncInFlight = true;
  // 2026/12/26 修正(周CL点検): 送信中に削除・引き継ぎで端末が変わった場合、
  // 旧端末向けの応答(401 invalid_device等)を今の状態へ反映しない。
  // 反映すると削除した登録を再登録して削除を取り消したり、新しい端末へ
  // 「引き継ぎ済み」を立てて同期を止めたりしていた。
  const syncDeviceId = cloudState.deviceId;
  cloudSetStatus('syncing');
  // 実質差が無い競合で revision を合わせ直した場合は、その場で1回だけ送り直す
  // (予約だけだと上書き処理の成否判定が古い状態を見てしまうため)
  let retryAfterAlign = false;
  const idempotencyKey = cloudUuid();
  try {
    const result = await cloudApi('PUT', '/api/v1/saves/me', {
      saveData,
      baseRevision: cloudState.lastRevision,
      saveSchemaVersion: cloudSaveSchemaVersion(saveData),
      clientVersion: CLOUD_CLIENT_VERSION,
      idempotencyKey,
    }, syncDeviceId);
    if (cloudState.deviceId !== syncDeviceId) return;
    if (result.status === 200) {
      cloudLastErrorReason = '';
      cloudClearConflictRestorePending();
      cloudLastSyncedSaveData = saveData;
      cloudState.lastRevision = Number(result.body.revision) || cloudState.lastRevision;
      cloudState.lastSyncAt = Date.now();
      cloudState.dirty = cloudDirtyAfterSync(saveData);
      cloudSaveState(cloudState);
      // 2026/12/25 修正(周AC点検): 送信中に進んだ未保存分が残る間は
      // 「保存済み」と言わない。
      cloudSetStatus(cloudState.dirty ? 'offline' : 'synced');
      cloudMaybePromptCodeAfterFirstSave();
      cloudMaybePromptCodeAfterProgress(saveData);
      if (cloudState.dirty) cloudScheduleSync(500);
      return;
    }
    const code = cloudErrorCode(result);
    if (result.status === 409 && code === 'revision_conflict') {
      // 2026/12/08 追加(監視監査): 前回のPUTがサーバーに届いていたのに応答だけ
      // 失われた場合、自分のセーブ同士の競合になる。クラウド側の内容が今回の
      // 送信内容と同一なら、競合ではなく同期済みとして扱う。
      try {
        const current = await cloudApi('GET', '/api/v1/saves/me', undefined, syncDeviceId);
        if (cloudState.deviceId !== syncDeviceId) return;
        if (current.status === 200 && current.body.saveData === saveData) {
          cloudClearConflictRestorePending();
          cloudLastSyncedSaveData = saveData;
          cloudState.lastRevision = Number(current.body.revision) || cloudState.lastRevision;
          cloudState.lastSyncAt = Date.now();
          cloudState.dirty = cloudDirtyAfterSync(saveData);
          cloudSaveState(cloudState);
          cloudSetStatus(cloudState.dirty ? 'offline' : 'synced');
          if (cloudState.dirty) cloudScheduleSync(500);
          return;
        }
        // 2026/12/11 追加(実機報告対策): 文字列は違っても実質差が無い
        // (保存時刻などのメタデータだけの差)場合は競合にしない。
        // この端末の方が新しければ revision を合わせ直して送り直し、
        // 保存された続きの方が新しければ競合の自動解決に回す。
        if (current.status === 200 && typeof current.body.saveData === 'string'
          && cloudSavesSubstantivelyEqual(current.body.saveData, saveData)) {
          const curSummary = cloudSummarizeSave(current.body.saveData);
          const mySummary = cloudSummarizeSave(saveData);
          if (!curSummary || !mySummary || mySummary.savedAt >= curSummary.savedAt) {
            cloudState.lastRevision = Number(current.body.revision) || cloudState.lastRevision;
            cloudState.dirty = true;
            cloudSaveState(cloudState);
            if (!alignRetried) { retryAfterAlign = true; return; }
            cloudScheduleSync(300);
            return;
          }
        }
      } catch (err) { /* 確認できなければ従来どおり競合として扱う */ }
      cloudConflictPending = true;
      if (cloudSyncTimer !== null) { window.clearTimeout(cloudSyncTimer); cloudSyncTimer = null; }
      cloudSetStatus('conflict');
      // 上書き処理中は上書き側が解消するため、自動解決を重ねて走らせない
      if (!cloudForceOverwriteInFlight) void cloudResolveConflictAutomatically();
      return;
    }
    // 2026/12/10 追加: サーバーが古いクライアントとして拒否した409は、
    // 同期を止めて更新を案内する(上書きの再試行はしない)。
    if (result.status === 409 && cloudIsUpdateRequiredCode(code)) {
      cloudStopForUpdateRequired();
      return;
    }
    if (result.status === 401 && (code === 'device_transferred' || code === 'device_revoked')) {
      cloudState.transferred = true;
      cloudSaveState(cloudState);
      cloudSetStatus('transferred');
      cloudShowTransferredDialog();
      return;
    }
    if (result.status === 401 && code === 'invalid_device') {
      // 端末登録がサーバーに無い。恒久失敗ではなく再登録で直る。
      void cloudRecoverInvalidDevice();
      return;
    }
    if (result.status === 503 && code === 'maintenance') {
      cloudRetryAt = Date.now() + 60_000;
      cloudSetStatus('stopped');
      return;
    }
    if (result.status === 503 && code === 'cloud_disabled') {
      cloudRetryAt = Date.now() + 60_000;
      cloudSetStatus('stopped');
      return;
    }
    // 2026/12/08 追加(監視監査): 恒久的な失敗(400/403/413/422/その他の401)は
    // 再送しても直らないため、同じセーブ内容の再送を止めて理由が分かる状態にする。
    // セーブ内容が変われば再試行する(cloudSyncNow冒頭の判定)。
    if (result.status === 400 || result.status === 401 || result.status === 403 || result.status === 413 || result.status === 422) {
      cloudPermanentFailSaveData = saveData;
      cloudLastErrorReason = result.status === 413
        ? 'セーブデータが大きすぎます。設定の「くわしい人向けのバックアップ」からファイルに書き出しておいてください'
        : result.status === 403
          ? '端末の確認ができませんでした'
          : 'セーブ内容が受け付けられませんでした';
      cloudSetStatus('error');
      if (result.status === 413 && typeof showToast === 'function') {
        showToast('セーブデータが大きすぎて保存できません。設定の「くわしい人向けのバックアップ」からファイルに書き出しておいてください');
      }
      return;
    }
    // 429 / その他 / 通信系は後で再送する
    cloudRetryAt = Date.now() + 30_000;
    cloudSetStatus('offline');
  } catch (err) {
    cloudRetryAt = Date.now() + 30_000;
    cloudSetStatus('offline');
  } finally {
    cloudSyncInFlight = false;
  }
  if (retryAfterAlign) await cloudSyncNow(force, fromForceOverwrite, true);
}

/** クラウドのセーブをローカルへ取り込む。 */
async function cloudAdoptCloudSave(): Promise<boolean> {
  const result = await cloudAdoptCloudSaveDetailed();
  return result === 'adopted' || result === 'no-save';
}

type CloudAdoptResult = 'adopted' | 'no-save' | 'failed' | 'cancelled' | 'changed';

/**
 * 2026/12/17 追加(夜間点検): 競合で選ばなかった続きの控え。
 * 通常保存の控え(_backup)は次の保存で上書きされるため、競合で捨てる側は
 * 専用スロット(_conflictBackup)にも残し、通常保存では消えないようにする。
 */
function cloudPreserveConflictBackup(saveData: string | null): void {
  if (!saveData) return;
  // 壊れた内容や断片で、前に残した良い控えを上書きしない
  // (未来版セーブは新しい版で読める可能性があるため控えに残す)
  try {
    const parsed = JSON.parse(stripCloudBom(saveData));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    const loadable = typeof isLoadableSaveData === 'function'
      ? isLoadableSaveData(parsed) : isValidSaveData(parsed);
    if (!loadable && !cloudIsFutureSaveData(saveData)) return;
  } catch (err) {
    return;
  }
  try { localStorage.setItem(`${SAVE_KEY}_backup`, saveData); } catch (err) { /* noop */ }
  try { localStorage.setItem(`${SAVE_KEY}_conflictBackup`, saveData); } catch (err) { /* noop */ }
}

// 2026/12/19 追加(セーブ点検): 競合の自動採用の通知。保存された続きを
// 採用した通知は再読み込み(800ms)で消えて読めなかったため、再読み込み
// 後に一度だけ知らせる。戻る入口自体は設定のセーブタブ(save.ts)にある。
const CLOUD_CONFLICT_NOTICE_KEY = `${SAVE_KEY}_conflictNotice`;
// もうひとつの続きへ明示的に戻した直後の印。戻した内容は保存し直しで保存日時が
// 今になるが、端末の時計がずれている・通信が切れていて保存が遅れる場合に、
// 次の競合判定で日時・進み具合により再び置き換えられないよう、保存が
// 確定するまでこの端末の続きを優先する。保存確定・新しい冒険で消す。
const CLOUD_CONFLICT_RESTORE_PENDING_KEY = `${SAVE_KEY}_conflictRestorePending`;

function cloudConflictRestorePending(): boolean {
  try { return localStorage.getItem(CLOUD_CONFLICT_RESTORE_PENDING_KEY) === '1'; } catch (err) { return false; }
}
function cloudClearConflictRestorePending(): void {
  try { localStorage.removeItem(CLOUD_CONFLICT_RESTORE_PENDING_KEY); } catch (err) { /* noop */ }
}

/** 戻せる前の続き(今の続きと実質差があるもの)。未来版は future で分ける。 */
/**
 * もうひとつの続きへ戻した直後に save.ts から呼ばれる。
 * 保存し直しで保存日時は今になるが、時計ずれ・オフラインで保存が遅れる
 * 場合に次の競合判定で再び置き換えられないよう印を付け、保存された
 * 続きの版を確認してから上書きして確定させる。入れ替え済みの控えを
 * 上書き側の控え保存で消さないよう preserve は切る。
 */
function cloudOnConflictBackupRestored(): void {
  if (!cloudState.deviceId || cloudState.transferred || cloudCommStopped) return;
  try { localStorage.setItem(CLOUD_CONFLICT_RESTORE_PENDING_KEY, '1'); } catch (err) { /* noop */ }
  void cloudForceOverwrite(undefined, { preserveServerBackup: false, quietFailure: true }).then((result) => {
    if (result === 'synced') {
      cloudClearConflictRestorePending();
    } else if (typeof showToast === 'function') {
      showToast('もうひとつの続きに戻しました。保存は通信が戻ったら自動で行います');
    }
    cloudRenderSettings();
  });
}

/**
 * クラウドのセーブをローカルへ取り込む(結果の内訳つき)。
 * 'no-save' はサーバーにセーブが無かった場合で、この端末のセーブを
 * アップロードして続ける(従来どおり)。引き継ぎ時は呼び出し側が
 * 「サーバーにセーブが無かった」ことを正直に表示するために分ける。
 */
// 競合の自動解決で両方を見比べて決めた場合は、進行度確認を重ねない
// (日時・進み具合で決める判定自体が確認の役割を果たす)。
/**
 * 2026/12/14 追加(リリース前点検): 取り込み・検証のGETで「この端末は
 * 引き継ぎ済み/失効」と分かった場合の受け止め。汎用失敗として再試行を
 * 繰り返すと無限ループ＋誤った案内になるため、引き継ぎ済み状態に倒して
 * 取り込み待ちを解消し、案内ダイアログを出す。処理したら true。
 */
function cloudHandleDeviceGone(result: CloudApiResult): boolean {
  if (result.status !== 401) return false;
  const code = cloudErrorCode(result);
  if (code !== 'device_transferred' && code !== 'device_revoked') return false;
  cloudState.transferred = true;
  // 2026/12/16 修正: 競合表示中に引き継ぎ済みになっても競合状態が残り、
  // 競合の自動解決が繰り返し走り続けていた。
  cloudConflictPending = false;
  cloudState.redeemAdoptPending = false;
  cloudClearServerAdoptPending();
  cloudSaveState(cloudState);
  cloudSetStatus('transferred');
  cloudShowTransferredDialog();
  return true;
}

async function cloudAdoptCloudSaveDetailed(options?: { alreadyCompared?: boolean; reloadAfter?: boolean; suppressBehindConfirm?: boolean; expectedRevision?: number | null }): Promise<CloudAdoptResult> {
  if (!cloudState.deviceId) return 'failed';
  try {
    const result = await cloudApi('GET', '/api/v1/saves/me', undefined, cloudState.deviceId);
    if (result.status === 404) {
      // サーバーに守るべきセーブが無いので、取り込み待ちはここで解消する。
      // (同期PUTの停止を解いてから、この端末のセーブを送る)
      cloudState.redeemAdoptPending = false;
      cloudClearServerAdoptPending();
      cloudState.lastRevision = 0;
      cloudSaveState(cloudState);
      await cloudSyncNow(true);
      return 'no-save';
    }
    if (cloudHandleDeviceGone(result)) return 'failed';
    if (result.status !== 200) return 'failed';
    // 2026/12/17 追加(夜間点検): 競合判定で見た版と違う内容が返ってきたら
    // 見ていない続きを取り込まず、判定し直しに回す(判定と実行の間の競合窓対策)。
    if (options?.expectedRevision != null
      && typeof result.body.revision === 'number'
      && result.body.revision !== options.expectedRevision) return 'changed';
    const saveData = result.body.saveData as string;
    // 2026/12/10 追加: サーバーのセーブが未来版のときは取り込まない。
    // 取り込むと読み込みで弾かれ、古い形式での上書きにつながるため、
    // 同期を止めたまま更新を案内する(取り込み待ちのガードは呼び出し側が保持する)。
    if (cloudIsFutureSaveData(saveData)) {
      cloudShowFutureSaveNotice();
      return 'failed';
    }
    // 2026/12/20 修正(セーブ点検): {coins:1} のような断片を取り込むと
    // この端末の進行が初期状態に置き換わるため、実セーブの形(party+coins)
    // を必須にする(主人公欠落の旧セーブは従来どおり取り込める)。
    if (typeof saveData !== 'string') return 'failed';
    {
      const parsedSave = JSON.parse(stripCloudBom(saveData));
      const loadable = typeof isLoadableSaveData === 'function'
        ? isLoadableSaveData(parsedSave) : isValidSaveData(parsedSave);
      if (!loadable) return 'failed';
    }
    const previous = cloudLocalSaveData();
    // 2026/12/09 追加: サーバー側がこの端末より明らかに進んでいない場合は、
    // 確認なしに置き換えない。発行端末のセーブが同期されておらず、サーバーに
    // 初期状態のセーブしか無かった実機事故への歯止め。キャンセルしたら
    // ローカルを守り、呼び出し側が同期を止めたままにする。
    if (previous && previous !== saveData) {
      const serverSummary = cloudSummarizeSave(saveData);
      const localSummary = cloudSummarizeSave(previous, Number(localStorage.getItem(`${SAVE_KEY}_savedAt`) || 0));
      if (!options?.alreadyCompared && serverSummary && localSummary && cloudProgressScore(serverSummary) < cloudProgressScore(localSummary)) {
        // 2026/12/14 追加(リリース前点検): 自動再試行(30秒間隔・オンライン復帰)
        // では確認ダイアログを繰り返し出さない。手動再試行のときだけ聞く。
        if (options?.suppressBehindConfirm) return 'cancelled';
        const confirmed = await cloudConfirmAdoptBehindSave(serverSummary, localSummary);
        if (!confirmed) return 'cancelled';
      }
    }
    // 2026/12/20 修正(セーブ点検): 控えの置き換えは本体書き込みが成功して
    // から行う。先に控えると、容量不足などで取り込みに失敗したときに前に
    // 残した本当の前の続きまで消えてしまう。
    try {
      localStorage.setItem(SAVE_KEY, saveData);
    } catch (err) {
      // 2026/12/20 追加(セーブ点検): 容量不足の救済。通常保存と同じく
      // 通常控え(_backup)を空けて本体だけ再試行する。競合控え
      // (_conflictBackup)は消さない。再試行も失敗したら控えを戻す。
      const isQuotaErr = !!err && ((err as any).name === 'QuotaExceededError' || (err as any).code === 22);
      if (!isQuotaErr) throw err;
      let priorBackup: string | null = null;
      try { priorBackup = localStorage.getItem(`${SAVE_KEY}_backup`); } catch (backupErr) { priorBackup = null; }
      try { localStorage.removeItem(`${SAVE_KEY}_backup`); } catch (removeErr) { /* noop */ }
      try {
        localStorage.setItem(SAVE_KEY, saveData);
      } catch (retryErr) {
        if (priorBackup) {
          try { localStorage.setItem(`${SAVE_KEY}_backup`, priorBackup); } catch (restoreErr) { /* noop */ }
        }
        throw retryErr;
      }
    }
    // 2026/12/19 修正(セーブ点検): 保存時刻などの差だけの取り込みで、前に残した
    // 本当の前の続きを上書きして消さない。実質差があるときだけ控える。
    if (previous && previous !== saveData && !cloudSavesSubstantivelyEqual(previous, saveData)) cloudPreserveConflictBackup(previous);
    // 2026/12/20 修正(セーブ点検): 保存された続きを取り込めた時点で、競合
    // 復元の優先印は役目を終える。残すと後の競合で古い端末側を強制採用して
    // しまう(引き継ぎ取り込み・世代復元もこの経路を通る)。
    cloudClearConflictRestorePending();
    // 2026/12/14 修正(セーブ候補3): 保存時刻の失敗で取り込み全体を失敗扱いに
    // しない(本体は置き換え済みのため、状態の記録まで進める必要がある)
    try { localStorage.setItem(`${SAVE_KEY}_savedAt`, String(Date.now())); } catch (err) { /* noop */ }
    cloudState.lastRevision = Number(result.body.revision) || 0;
    cloudState.lastSyncAt = Date.now();
    cloudState.dirty = false;
    cloudState.redeemAdoptPending = false;
    cloudConflictPending = false;
    cloudLastSyncedSaveData = saveData;
    cloudLatestSaveData = saveData;
    // 2026/12/09 追加(実機事故対策): 取り込み直後は実行中のゲームが古い
    // 状態を保持したまま。再読み込み後に「読み込まれたセーブがサーバーの
    // セーブと一致する」ことを検証できるまでガードでPUTを止める。
    // 再読み込みする場合は、離脱時オートセーブの書き戻し自体も止める。
    cloudState.serverAdoptPending = true;
    cloudState.serverAdoptRevision = cloudState.lastRevision;
    cloudState.serverAdoptStaleHash = cloudSaveFingerprint(previous);
    cloudState.serverAdoptSaveHash = cloudSaveFingerprint(saveData);
    if (options?.reloadAfter) (window as any).__kuutabiSuppressSaveForAdoptReload = true;
    cloudSaveState(cloudState);
    cloudSetStatus('adopt-pending');
    return 'adopted';
  } catch (err) {
    return 'failed';
  }
}

/**
 * 引き継ぎの確定は済んだが取り込みが終わっていない状態にする。
 * 状態を保存して再起動後も引き継ぎの続きとして再試行できるようにし、
 * 同期PUTを止めてサーバーのセーブを守る。
 */
function cloudMarkRedeemAdoptPending(showRetryDialog = true): void {
  cloudState.redeemAdoptPending = true;
  cloudSaveState(cloudState);
  if (cloudSyncTimer !== null) { window.clearTimeout(cloudSyncTimer); cloudSyncTimer = null; }
  cloudSetStatus('adopt-pending');
  if (showRetryDialog) cloudShowRedeemAdoptRetryDialog();
}

/**
 * 2026/12/09 追加(実機事故対策): セーブ内容の指紋。保存時刻(savedAt/updatedAt)
 * は書き直しのたびに変わるため除いて比べる。古い状態が書き戻されたかどうかを
 * 判定するために使う(内容そのものは保存しない)。
 */
function cloudSaveFingerprint(saveData: string | null): string {
  if (!saveData) return '';
  try {
    const d = JSON.parse(stripCloudBom(saveData));
    if (!d || typeof d !== 'object') return '';
    delete d.savedAt;
    delete d.updatedAt;
    const text = JSON.stringify(d);
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return `${text.length}:${(hash >>> 0).toString(16)}`;
  } catch (err) {
    return '';
  }
}

/**
 * サーバーのセーブの取り込みガードを立てる。取り込み開始時点で呼び、
 * 再読み込み後の検証(cloudVerifyServerAdopt)で一致を確認できるまで
 * 同期PUTを止める。staleSaveData は取り込み前のこの端末のセーブ
 * (古い状態が書き戻されたときの照合用)。
 */
function cloudMarkServerAdoptPending(revision = 0, staleSaveData: string | null = null): void {
  cloudState.serverAdoptPending = true;
  if (revision > 0) cloudState.serverAdoptRevision = revision;
  if (staleSaveData !== null) cloudState.serverAdoptStaleHash = cloudSaveFingerprint(staleSaveData);
  // 2026/12/14 追加(リリース前点検): 取り込み完了までは「取り込んだセーブの
  // 指紋」を空にしておく。検証時に空なら取り込み未完了として取り込み直し、
  // 古い枝で進めた内容を「取り込んだセーブから進んだ」と誤判定しない。
  cloudState.serverAdoptSaveHash = '';
  cloudSaveState(cloudState);
  if (cloudSyncTimer !== null) { window.clearTimeout(cloudSyncTimer); cloudSyncTimer = null; }
  cloudSetStatus('adopt-pending');
}

function cloudClearServerAdoptPending(): void {
  if (!cloudState.serverAdoptPending && !cloudState.serverAdoptStaleHash && !cloudState.serverAdoptSaveHash) return;
  cloudState.serverAdoptPending = false;
  cloudState.serverAdoptRevision = 0;
  cloudState.serverAdoptStaleHash = '';
  cloudState.serverAdoptSaveHash = '';
  cloudSaveState(cloudState);
  (window as any).__kuutabiSuppressSaveForAdoptReload = false;
}

let cloudServerAdoptVerifyInFlight = false;

/**
 * 取り込みガードの検証。再読み込み後の起動時と定期処理で呼ぶ。
 * - この端末のセーブがサーバーのセーブと一致 → ガードを解いて同期済みにする
 * - 古い状態(取り込み前のセーブ)が書き戻されている → サーバーから
 *   取り込み直して再読み込みする(サーバーのセーブはPUTが止まっていたため無事)
 * - 取り込んだセーブから進んだ内容 → ガードを解いて通常同期に戻す
 * 取得に失敗したらガードを保持し、PUTは出さないまま次回に再試行する。
 */
async function cloudVerifyServerAdopt(): Promise<void> {
  if (cloudCommStopped || cloudServerAdoptVerifyInFlight) return;
  if (!cloudState.deviceId || cloudState.transferred || !cloudState.serverAdoptPending) return;
  cloudServerAdoptVerifyInFlight = true;
  try {
    const result = await cloudApi('GET', '/api/v1/saves/me', undefined, cloudState.deviceId);
    if (result.status === 404) {
      // サーバーに守るべきセーブが無い。この端末のセーブで続ける
      cloudClearServerAdoptPending();
      cloudState.lastRevision = 0;
      cloudSaveState(cloudState);
      await cloudSyncNow(true);
      return;
    }
    if (cloudHandleDeviceGone(result)) return;
    if (result.status !== 200 || typeof result.body.saveData !== 'string') {
      cloudSetStatus('adopt-pending');
      return;
    }
    const serverSave = result.body.saveData as string;
    const serverRevision = Number(result.body.revision) || 0;
    // 2026/12/10 追加: サーバーのセーブが未来版のときは、取り込み直しも
    // 上書きもせず、ガード(PUT停止)を保ったまま更新を案内する。
    if (cloudIsFutureSaveData(serverSave)) {
      cloudSetStatus('adopt-pending');
      cloudShowFutureSaveNotice();
      return;
    }
    // 2026/12/20 修正(セーブ夜間点検): 断片セーブ({version:8}等)は
    // 取り込み・競合自動解決では弾かれるが、この検証経路だけ判定なしで
    // ローカルへ書き戻していた。ガードを保ったまま取り込まない。
    {
      let loadable = false;
      try {
        const parsedServer = JSON.parse(stripCloudBom(serverSave));
        loadable = typeof isLoadableSaveData === 'function'
          ? isLoadableSaveData(parsedServer) : isValidSaveData(parsedServer);
      } catch (err) { loadable = false; }
      if (!loadable) {
        cloudSetStatus('adopt-pending');
        return;
      }
    }
    const localSave = cloudLocalSaveData();
    if (localSave === serverSave) {
      cloudClearServerAdoptPending();
      cloudState.lastRevision = serverRevision;
      cloudState.lastSyncAt = Date.now();
      cloudState.dirty = false;
      cloudLastSyncedSaveData = serverSave;
      cloudLatestSaveData = serverSave;
      cloudSaveState(cloudState);
      cloudSetStatus('synced');
      return;
    }
    const localSummary = cloudSummarizeSave(localSave, Number(localStorage.getItem(`${SAVE_KEY}_savedAt`) || 0));
    const serverSummary = cloudSummarizeSave(serverSave);
    // 2026/12/11 追加(実機報告対策): 実質差が無い(メタデータだけの差)場合は
    // 競合にしない。この端末の方が新しければガードを解いて通常同期へ戻し、
    // 保存された続きの方が新しければ取り込み直し(下の分岐)に回す。
    const substantivelyEqual = cloudSavesSubstantivelyEqual(localSave, serverSave);
    if (substantivelyEqual && localSummary && serverSummary && localSummary.savedAt >= serverSummary.savedAt
      && cloudIsPlausibleSaveTimeForOrder(localSummary.savedAt)) {
      cloudClearServerAdoptPending();
      cloudState.lastRevision = serverRevision;
      cloudState.dirty = true;
      cloudSaveState(cloudState);
      await cloudSyncNow(true);
      return;
    }
    const localHash = cloudSaveFingerprint(localSave);
    const isStaleRewrite = (!!localHash && localHash === cloudState.serverAdoptStaleHash)
      || !cloudState.serverAdoptSaveHash
      || (substantivelyEqual && !!localSummary && !!serverSummary && serverSummary.savedAt > localSummary.savedAt)
      || (substantivelyEqual && !!localSummary && !!serverSummary
        && !cloudIsPlausibleSaveTimeForOrder(localSummary.savedAt)
        && cloudIsPlausibleSaveTimeForOrder(serverSummary.savedAt));
    // 進行度(到達ステージ・レベル)が取り込んだセーブより後退している
    // ものは、古い状態の書き戻しとみなす。コインだけの増減では判定しない。
    // 2026/12/17 修正: 証はEXステージ解放で正当に消費されるため判定から外す
    // (ガードが残る間に証を使うと、消費前のセーブへ巻き戻されていた)
    const progressBehind = !!(localSummary && serverSummary) && (
      localSummary.maxStage < serverSummary.maxStage
      || (localSummary.maxStage === serverSummary.maxStage && localSummary.level < serverSummary.level)
    );
    // 2026/12/17 修正(夜間点検): 取り込みが終わらないままこの端末で遊び進めた
    // 内容や、取り込み後に後退した内容を、黙って巻き戻さない。取り込み前の
    // セーブそのもの(指紋一致)でない場合は、競合として自動解決に回す
    // (2026/12/18: 選択画面は出さず、日時・進み具合で決めて控えを残す)。
    if (localSave && localHash && !substantivelyEqual
      && localHash !== cloudState.serverAdoptStaleHash
      && localHash !== cloudState.serverAdoptSaveHash
      && (!cloudState.serverAdoptSaveHash || progressBehind)) {
      cloudClearServerAdoptPending();
      cloudConflictPending = true;
      cloudSetStatus('conflict');
      void cloudResolveConflictAutomatically();
      return;
    }
    if (isStaleRewrite || progressBehind || !localSave) {
      // サーバーから取り込み直す。書き戻された古いセーブは控えに残す
      if (localSave && !substantivelyEqual) cloudPreserveConflictBackup(localSave);
      localStorage.setItem(SAVE_KEY, serverSave);
      // 2026/12/14 修正(セーブ候補3): 保存時刻の失敗で取り込み直しを止めない
      try { localStorage.setItem(`${SAVE_KEY}_savedAt`, String(Date.now())); } catch (err) { /* noop */ }
      cloudState.lastRevision = serverRevision;
      cloudState.lastSyncAt = Date.now();
      cloudState.dirty = false;
      cloudState.serverAdoptRevision = serverRevision;
      cloudState.serverAdoptSaveHash = cloudSaveFingerprint(serverSave);
      cloudLastSyncedSaveData = serverSave;
      cloudLatestSaveData = serverSave;
      cloudSaveState(cloudState);
      cloudSetStatus('adopt-pending');
      // 再読み込みの離脱時オートセーブで古い状態を書き戻さない
      (window as any).__kuutabiSuppressSaveForAdoptReload = true;
      showToast('保存された続きを読み込みました。再読み込みします……');
      window.setTimeout(() => window.location.reload(), 800);
      return;
    }
    // 取り込み後にサーバー側も変わっていたら、競合として自動解決に回す
    // (2026/12/18: 選択画面は出さず、最新の両方を見比べて決める)
    if (serverRevision !== cloudState.serverAdoptRevision) {
      cloudClearServerAdoptPending();
      cloudConflictPending = true;
      cloudSetStatus('conflict');
      void cloudResolveConflictAutomatically();
      return;
    }
    // 取り込んだセーブから進んだ内容。ガードを解いて通常同期に戻す
    cloudClearServerAdoptPending();
    cloudState.lastRevision = serverRevision;
    cloudState.dirty = true;
    cloudSaveState(cloudState);
    await cloudSyncNow(true);
  } catch (err) {
    cloudSetStatus('adopt-pending');
  } finally {
    cloudServerAdoptVerifyInFlight = false;
  }
}

/**
 * 未プレイの初期セーブかどうか(保守的な判定)。
 * 到達ステージ1以下・主人公Lv1以下・コイン0・証0 のすべてを満たす場合のみ
 * 未プレイとみなす。少しでも遊んだ形跡があれば「進行あり」として扱う。
 */
function cloudIsUnplayedSave(summary: CloudSaveSummary | null): boolean {
  if (!summary) return false;
  // 2026/12/14 修正(リリース前点検): ダイヤ・ボックス・開けた宝箱・仲間の
  // レベルも見る。コインを使い切っただけの進行セーブを「未プレイ」と
  // 誤判定して選択なしに捨てないため。
  // 2026/12/20 修正(セーブ点検): 家具・魚・図鑑・装備だけ進んだセーブを
  // 初期扱いして捨てないよう、それらの進行(extraProgress)も見る。
  return summary.maxStage <= 1 && summary.level <= 1 && summary.coins === 0 && summary.proofs === 0
    && summary.diamonds === 0 && summary.boxCount === 0 && summary.chestCount === 0
    && summary.partyLevelSum <= summary.partyCount
    && (summary.extraProgress || 0) === 0;
}

/**
 * 引き継ぎ後のセーブ取り込みを再試行する。成功したら再読み込みして続きから遊べるようにする。
 * 定期処理からの自動再試行では、失敗してもダイアログを繰り返し出さない。
 */
async function cloudRetryRedeemAdopt(showDialogOnFailure = true): Promise<boolean> {
  // 2026/12/20 修正(セーブ点検): 手動再試行で進めないときに無言で終わると
  // ボタンが死んで見えるため、理由を知らせる(自動再試行では出さない)。
  if (cloudCommStopped || !cloudState.deviceId || cloudState.transferred || !cloudState.redeemAdoptPending) {
    if (showDialogOnFailure && typeof showToast === 'function') {
      showToast(cloudCommStopped
        ? '自動保存は止まっています。ページを再読み込みして、最新版で試してください'
        : cloudState.transferred
          ? 'この端末のセーブは 別の端末へ 引き継ぎ済みです。この端末では読み込めません'
          : !cloudState.deviceId
            ? '自動保存はまだ始まっていません'
            : '保存された続きの読み込みは終わっています');
    }
    return false;
  }
  if (cloudRedeemAdoptInFlight) return false;
  cloudRedeemAdoptInFlight = true;
  try {
    const result = await cloudAdoptCloudSaveDetailed({ reloadAfter: true, suppressBehindConfirm: !showDialogOnFailure });
    if (result === 'adopted') {
      showToast('引き継ぎが 完了しました！再読み込みします……');
      window.setTimeout(() => window.location.reload(), 800);
      return true;
    }
    if (result === 'no-save') {
      showToast('保存された続きが 見つかりませんでした。この端末のセーブで 続けます');
      return true;
    }
    if (result === 'cancelled') {
      // 進行度の確認でやめた場合は、ローカルを守り同期を止めたままにする。
      // 再試行は設定の「今すぐ保存」や再起動時の再試行から行える。
      // 自動再試行で確認を抑止した場合は、押していないのに「やめました」と出さない。
      cloudSetStatus('adopt-pending');
      // 2026/12/15 修正(セーブ夜間点検): やめたあとに行き止まりにならないよう、
      // 「この端末の続きで保存する」を選べる画面を出す。
      if (showDialogOnFailure) cloudShowRedeemAdoptRetryDialog();
      return false;
    }
    cloudSetStatus('adopt-pending');
    if (showDialogOnFailure) cloudShowRedeemAdoptRetryDialog();
    return false;
  } finally {
    cloudRedeemAdoptInFlight = false;
  }
}

/** 取り込み失敗時に、手動で再試行できるダイアログを出す。 */
function cloudShowRedeemAdoptRetryDialog(): void {
  if (cloudRedeemAdoptDialogOpen) return;
  cloudRedeemAdoptDialogOpen = true;
  const modal = cloudBuildModal('セーブの読み込み');
  const desc = document.createElement('p');
  desc.textContent = '引き継ぎは完了しましたが、セーブの読み込みに失敗しました。通信を確認して、「もう一度読み込む」を押してください。読み込みが終わるまで、保存された続きはそのまま残ります。この端末の続きで遊びたい場合は「この端末の続きで保存する」を選んでください。';
  desc.style.cssText = 'font-size:14px;line-height:1.6;margin:0 0 12px;';
  modal.body.append(desc);
  const close = () => { cloudRedeemAdoptDialogOpen = false; modal.remove(); };
  modal.body.append(cloudModalButton('もう一度読み込む', () => {
    close();
    void cloudRetryRedeemAdopt();
  }));
  // 2026/12/15 追加(セーブ夜間点検): 取り込みをやめてこの端末の続きで保存する出口。
  // これが無いと、進行度の確認でキャンセルしたあと同期が永久に止まっていた。
  modal.body.append(cloudModalButton('この端末の続きで保存する', () => {
    close();
    void cloudKeepLocalSave();
  }));
  modal.body.append(cloudModalButton('あとで', close));
  modal.setEscapeHandler(close);
}

// 2026/12/09 作り直し: セーブが食い違うとき、両方の内容を比べて選べる専用モーダル。
// 競合判定と保存の仕組みは変えず、表示と選択の分かりやすさだけを直す。
interface CloudSaveSummary {
  savedAt: number; maxStage: number; level: number; coins: number; proofs: number;
  // 2026/12/11 追加(実機報告対策): 表示5項目が同じでも実質差がある場合に、
  // 違う項目をカードへ出すための追加材料。
  diamonds: number; partyCount: number; partyLevelSum: number;
  boxCount: number; chestCount: number; stamina: number;
  // 2026/12/20 追加(セーブ点検): 家具・魚・図鑑・装備など、要約の主項目に
  // 出ない進行の数。未プレイ判定で「少しでも遊んだ形跡」として見る。
  extraProgress: number;
}

function cloudSummarizeSave(saveData: string | null, fallbackSavedAt = 0): CloudSaveSummary | null {
  if (!saveData) return null;
  try {
    const d = JSON.parse(stripCloudBom(saveData));
    if (!d || typeof d !== 'object') return null;
    const stages = Array.isArray(d.stages) ? d.stages : [];
    const maxStage = stages.reduce((m: number, st: any) => (st && st.unlocked && typeof st.no === 'number' ? Math.max(m, st.no) : m), 0);
    const party = Array.isArray(d.party) ? d.party : [];
    const countOf = (v: any): number => (Array.isArray(v) ? v.length : 0);
    const furnitureOwned = (d.decorationInventory && typeof d.decorationInventory === 'object' && !Array.isArray(d.decorationInventory))
      ? Object.values(d.decorationInventory).reduce((sum: number, v: any) => sum + (typeof v === 'number' && v > 0 ? v : 0), 0)
      : 0;
    const furniturePlaced = (d.placedDecorations && typeof d.placedDecorations === 'object' && !Array.isArray(d.placedDecorations))
      ? Object.keys(d.placedDecorations).length : 0;
    const extraProgress = furnitureOwned + furniturePlaced + countOf(d.freeDecorations)
      + (typeof d.fishCount === 'number' && d.fishCount > 0 ? d.fishCount : 0)
      + countOf(d.fishStock) + countOf(d.discoveredMonsters) + countOf(d.caughtMonsters)
      + countOf(d.equipInventory) + countOf(d.storyItems);
    return {
      savedAt: typeof d.savedAt === 'number' ? d.savedAt : fallbackSavedAt,
      maxStage,
      level: d.trainer && typeof d.trainer.level === 'number' ? d.trainer.level : 0,
      coins: typeof d.coins === 'number' ? d.coins : 0,
      proofs: typeof d.stageProofs === 'number' ? d.stageProofs : 0,
      diamonds: typeof d.diamonds === 'number' ? d.diamonds : 0,
      partyCount: party.length,
      partyLevelSum: party.reduce((s: number, m: any) => s + (m && typeof m.level === 'number' ? m.level : 0), 0),
      boxCount: Array.isArray(d.box) ? d.box.length : 0,
      chestCount: Array.isArray(d.openedChests) ? d.openedChests.length : 0,
      stamina: typeof d.stamina === 'number' ? d.stamina : 0,
      extraProgress,
    };
  } catch (err) {
    return null;
  }
}

/**
 * 2026/12/11 追加(実機報告対策): 「実質差が無い」判定のための正規化比較。
 * 保存のたびに変わるメタデータ(savedAt/updatedAt/胃袋の回復時刻)と
 * 形式の版数(version)は除き、v4→v5移行で補われる項目は欠けていれば
 * 補った形にそろえる。魚の傷み(ageMs)は時間経過で進むため0にそろえる。
 * それ以外の項目(進行・所持・仲間・記録など)がすべて一致する場合だけ
 * 実質差が無いとみなし、選択ダイアログを出さず新しい方を自動採用する。
 * 判定に使う項目は test_cloud_save.js で固定する。
 */
const CLOUD_SAVE_METADATA_KEYS = ['savedAt', 'updatedAt', 'lastStaminaTick', 'version'];
const CLOUD_SAVE_FILL_DEFAULTS: Record<string, unknown> = {
  // save.ts migrateSaveData の v3→v4 / v4→v5 補完とそろえる
  festivalFruitsConverted: true,
  claimedPresentIds: [],
  claimedArenaRewardMilestones: [],
  signatureEquipInventory: [],
  signatureEquipObtained: [],
  brokenCrackedWalls: [],
  stage12SolvedRooms: [],
  loginBonusCyclesCompleted: 0,
  seenShopAssortmentTier: 0,
  decoHpBonusApplied: 0,
  decoAtkBonusApplied: 0,
  decoMpBonusApplied: 0,
  dexCompletedAt: null,
  // 2026/12/15 追加(セーブ夜間点検): 最近足された項目と、欠けている場合の初期値が
  // 決まっている項目を追随させる。欠けた項目と初期値だけの項目で、理由の分からない
  // 競合ダイアログが出ていた。
  pendingRecruits: [],
  diamonds: 0,
  stageProofs: 0,
  loginBonusClaimedDays: 0,
  islandExpansionLevel: 0,
  dexHpBonus: 0,
  dexAtkBonus: 0,
  dexSpeedBonusMult: 1,
  dexExpBonusMult: 1,
  dexCoinBonusMult: 1,
  fishCount: 0,
  fishFoodCount: 0,
  takeoAffinity: 0,
  takeoRecruited: false,
  fishingRodTier: 0,
  baitCount: 0,
  dailyQuizCount: 0,
  dailyJankenCount: 0,
  potionCompensationGranted: false,
};
// 2026/12/14 追加(夜間点検): 後から足された記録項目は、未着手でも初期値の
// オブジェクトとして書き出される(boss-rush.ts / infinite-island.ts /
// field-battle.ts / event-stage.ts / island-life.ts / island-compost.ts の
// 初期値とそろえる)。項目が無い旧セーブと初期値だけの新セーブは同じ進行
// なのに実質差ありと判定され、選ぶ理由の分からない競合ダイアログが出て
// いた。初期値と完全に一致する記録は「無い」と同じ扱いに落とす。
// 一部だけ欠けた記録(後からサブ項目が足された場合)は欠けた分を初期値で
// 補ってから比べる。初期値から1つでも進んでいれば実質差として残る。
const CLOUD_SAVE_DEFAULT_RECORDS: Record<string, Record<string, unknown>> = {
  bossRushGate: { bestStreak: 0, cleared: false, claimedMilestones: [], letterOwned: false, thanksSeen: false, gateNoticeSeen: false },
  infiniteIsland: { bestFloor: 0, checkpoint: 0, cleared: false, claimedMilestones: [], runSeedCounter: 0, noticeSeen: false, thanksSeen: false },
  fieldBattle: { whaleCleared: false, whaleWins: 0, whaleProof: false },
  eventGarden: {
    bossCleared: false, wreckClears: 0, claimedWreckMilestones: [],
    warehouseClears: 0, claimedWarehouseMilestones: [],
    stationClears: 0, claimedStationMilestones: [],
    marketClears: 0, claimedMarketMilestones: [],
    weekdayNoticeDay: '', warehouseBestScore: 0, marketBestScore: 0,
    stationBestCapsuleTime: 0, shipBattleBestRank: '', shipBattlePlays: 0,
    fishGivenToTakeo: 0, fishGrudgeUnlocked: false, fishGrudgeClears: 0,
    claimedFishGrudgeMilestones: [], travelerCharmGranted: false,
  },
  cooking: { cookedMeals: [], activeMealName: null, activeMealFishName: null, unlockedRecipes: ['ぽかぽかおべんとう'], noMeal: false },
  compost: { berries: 0, nuts: 0 },
  field: { vegetable: 0, herb: 0, melon: 0 },
  // 2026/12/15 追加(セーブ夜間点検): sailing.ts / ship-parts.ts の初期値とそろえる。
  // shipParts は入れ子のため cloudCanonicalSave 側で初期値だけなら落とす。
  sailing: {
    visitedPorts: [], announcedAreas: [1], announcedReveals: [], revealedAreas: [1],
    shipDock: 0, departedOnce: false, hullHp: 100,
  },
  eatenBonus: { atk: 0, hp: 0, spd: 0, mp: 0 },
  consumables: {
    potion: 4, revive: 2, catchInsurance: 0, mpPotion: 2, potionM: 0, potionL: 0,
    potionMax: 0, reviveM: 0, reviveMax: 0, expBoostBattles: 0, sweetScent: 0,
    premiumBait: 0, expBoostGoldBattles: 0, catchInsuranceGold: 0, fullRevivePotion: 0,
  },
};

function cloudStableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(cloudStableStringify).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${cloudStableStringify(obj[k])}`).join(',')}}`;
}

function cloudCanonicalSave(saveData: string | null): string | null {
  if (!saveData) return null;
  try {
    // BOM正規化は切り出し実行でも効くようここで直接行う(stripCloudBomは前方定義)
    const parsed = JSON.parse(saveData.replace(/^\uFEFF/, ''));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const d: Record<string, unknown> = { ...parsed };
    for (const k of CLOUD_SAVE_METADATA_KEYS) delete d[k];
    for (const [k, v] of Object.entries(CLOUD_SAVE_FILL_DEFAULTS)) {
      if (d[k] === undefined) d[k] = v;
    }
    // 初期値だけの記録項目は「無い」と同じ扱いに落とす(上のコメント参照)。
    // 欠けたサブ項目は初期値で補い、初期値と一致すれば落とす。
    for (const [k, defaults] of Object.entries(CLOUD_SAVE_DEFAULT_RECORDS)) {
      const rec = d[k];
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) continue;
      const filled: Record<string, unknown> = { ...defaults, ...(rec as Record<string, unknown>) };
      if (cloudStableStringify(filled) === cloudStableStringify(defaults)) delete d[k];
      else d[k] = filled;
    }
    // 2026/12/15 追加(セーブ夜間点検): 入れ子の初期値・見た目だけの項目をそろえる。
    // - sailing.shipParts が初期値だけなら落とす(欠けた旧セーブと一致させる)
    // - islandMovableDecorations は家具の位置(見た目)で、初期位置は島の配置に
    //   依存してここでは判定できない。進行が同じなのに競合になるのを避けるため
    //   比較から外す(新しい方を採用する判定で、動かした側の位置は保たれる)。
    // - stages は解放済み番号の集合だけを比べる(ステージ追加で配列が伸びても同じ進行)
    // - exStageState が全て未解放・未クリアなら落とす
    // - decorationInventory の0個の項目は落とす
    // - 仲間の初期値だけのサブ項目(劣化倍率1・かびていない等)は落とす
    if (d.sailing && typeof d.sailing === 'object' && !Array.isArray(d.sailing)) {
      const sailing = { ...(d.sailing as Record<string, unknown>) };
      const shipPartsDefault = {
        owned: [], equipped: { hull: null, cannon: null, sail: null, figurehead: null },
        seenIntro: false, flagChar: null,
      };
      if (sailing.shipParts && typeof sailing.shipParts === 'object' && !Array.isArray(sailing.shipParts)) {
        const rawParts = sailing.shipParts as Record<string, unknown>;
        const filledParts = {
          ...shipPartsDefault, ...rawParts,
          equipped: {
            ...shipPartsDefault.equipped,
            ...(rawParts.equipped && typeof rawParts.equipped === 'object' && !Array.isArray(rawParts.equipped)
              ? rawParts.equipped as Record<string, unknown> : {}),
          },
        };
        if (cloudStableStringify(filledParts) === cloudStableStringify(shipPartsDefault)) delete sailing.shipParts;
        else sailing.shipParts = filledParts;
      }
      d.sailing = sailing;
      // sailing 自体が初期値だけなら、上の記録判定と同じく落とす
      const sailingDefaults = CLOUD_SAVE_DEFAULT_RECORDS.sailing!;
      const filledSailing = { ...sailingDefaults, ...sailing };
      if (cloudStableStringify(filledSailing) === cloudStableStringify(sailingDefaults)) delete d.sailing;
      else d.sailing = filledSailing;
    }
    delete d.islandMovableDecorations;
    if (Array.isArray(d.stages)) {
      d.stages = (d.stages as any[])
        .filter((st) => st && typeof st.no === 'number' && st.unlocked)
        .map((st) => st.no)
        .sort((a: number, b: number) => a - b);
    }
    if (Array.isArray(d.exStageState)
      && (d.exStageState as any[]).every((st) => !st || (!st.unlocked && !st.cleared))) {
      delete d.exStageState;
    }
    if (d.decorationInventory && typeof d.decorationInventory === 'object' && !Array.isArray(d.decorationInventory)) {
      const cleanDeco: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(d.decorationInventory as Record<string, unknown>)) {
        if (v !== 0) cleanDeco[k] = v;
      }
      d.decorationInventory = cleanDeco;
    }
    for (const listKey of ['party', 'box', 'pendingRecruits']) {
      if (!Array.isArray(d[listKey])) continue;
      d[listKey] = (d[listKey] as any[]).map((m) => {
        if (!m || typeof m !== 'object') return m;
        const rec = { ...m };
        if (rec.freshnessDecayMult === 1) delete rec.freshnessDecayMult;
        if (rec.molded === false) delete rec.molded;
        if (rec.isMukimukiAlly === false) delete rec.isMukimukiAlly;
        if (rec.presentBonusHp === 0) delete rec.presentBonusHp;
        if (rec.presentBonusAtk === 0) delete rec.presentBonusAtk;
        if (rec.presentBonusMp === 0) delete rec.presentBonusMp;
        // 2026/12/19 追加(セーブ点検): 冷蔵庫仕様(v8)の初期値。移行で補われた
        // 未配置・未確認・未判定だけの個体と、項目の無い旧セーブの個体は同じ進行。
        // 期限の印字場所は移行時にランダムで決まる見た目の項目なので比べない
        // (確認済みかどうかは expiryChecked 側で比べる)。
        if (rec.fridgeShelf === null) delete rec.fridgeShelf;
        if (rec.fridgeSlot === null) delete rec.fridgeSlot;
        if (rec.fridgePage === null) delete rec.fridgePage;
        delete rec.expiryPrintPos;
        if (rec.expiryChecked === false) delete rec.expiryChecked;
        if (rec.wrapResult === null) delete rec.wrapResult;
        if (rec.wrapped === false) delete rec.wrapped;
        if (rec.wrapBonusHp === 0) delete rec.wrapBonusHp;
        if (rec.wrapBonusAtk === 0) delete rec.wrapBonusAtk;
        return rec;
      });
    }
    // 空の入れ物は「無い」と同じ意味として落とす(旧セーブの欠けた項目との一致用)
    for (const k of Object.keys(d)) {
      const v = d[k];
      if (v === null || v === '' || (Array.isArray(v) && v.length === 0)
        || (typeof v === 'object' && !Array.isArray(v) && Object.keys(v as object).length === 0)) {
        delete d[k];
      }
    }
    // 魚の傷みは時間経過で進むため、比較では0にそろえる(新しい方を採用すれば実値は保たれる)
    if (Array.isArray(d.fishStock)) {
      d.fishStock = (d.fishStock as any[]).map((f) => {
        if (!f || typeof f !== 'object') return f;
        const rec = { ...f, ageMs: 0 };
        if (rec.pinnedFresh === false) delete rec.pinnedFresh;
        return rec;
      });
    }
    return cloudStableStringify(d);
  } catch (err) {
    return null;
  }
}

function cloudSavesSubstantivelyEqual(a: string | null, b: string | null): boolean {
  const ca = cloudCanonicalSave(a);
  const cb = cloudCanonicalSave(b);
  return ca !== null && cb !== null && ca === cb;
}

/**
 * 2026/12/17 夜間点検: 違いがコイン・ダイヤ・胃袋（と保存時刻などの
 * メタデータ）だけかどうか。正規化したセーブ全体からこの3項目を除いて
 * 比べるため、装備・消耗品・家具・図鑑・受取記録・ストーリーフラグなど
 * 要約に出ない進行に差がある場合は false になる。
 * 要約一致だけで自動採用すると、要約に出ない進行を黙って捨てていた。
 */
function cloudSavesDifferOnlySmallValues(a: string | null, b: string | null): boolean {
  const ca = cloudCanonicalSave(a);
  const cb = cloudCanonicalSave(b);
  if (ca === null || cb === null) return false;
  try {
    const da = JSON.parse(ca);
    const db = JSON.parse(cb);
    for (const d of [da, db]) {
      delete d.coins;
      delete d.diamonds;
      delete d.stamina;
    }
    return cloudStableStringify(da) === cloudStableStringify(db);
  } catch (err) {
    return false;
  }
}

/**
 * 2026/12/17 追加(実機報告対策): 進み具合の要約が一致するか。
 * 到達ステージ・主人公レベル・証・パーティ・ボックス・開けた宝箱まで
 * 一致した場合だけ true。保存日時は比べない。
 *
 * 同日追加の線引き: コイン・ダイヤ・胃袋(スタミナ)は、買い物や回復で
 * 上下する値なので比べない。進み具合が同じでこれらだけ違う画面を
 * 見せられても、プレイヤーは選ぶ理由を判断できないため、選択を迫らず
 * あとで保存した方を自動で使う。選ばなかった続きは保存の記録
 * (世代・控え)として残る。2026/12/18 からは進み具合そのものに
 * 差がある場合も選択画面は出さず、競合の自動解決で決める。
 */
function cloudSaveSummariesMatchExceptTime(
  a: CloudSaveSummary | null, b: CloudSaveSummary | null,
): boolean {
  if (!a || !b) return false;
  return a.maxStage === b.maxStage
    && a.level === b.level
    && a.proofs === b.proofs
    && a.partyCount === b.partyCount
    && a.partyLevelSum === b.partyLevelSum
    && a.boxCount === b.boxCount
    && a.chestCount === b.chestCount;
}

/** 保存日時として信用できる範囲か(表示の「不明」判定とそろえる)。 */
function cloudIsPlausibleSaveTime(ts: number): boolean {
  return Number.isFinite(ts) && ts >= Date.UTC(2020, 0, 1)
    && ts <= Date.now() + 24 * 60 * 60 * 1000;
}

/**
 * 2026/12/17 追加(夜間点検): 「あとで保存した方」の順序判定に使える日時か。
 * 表示用の+24時間は広すぎ、時計が進んだ端末の古い進行を新しいと誤判定して
 * 自動採用してしまうため、順序判定では現在+10分までしか信用しない。
 * それを超える未来日時の側がある場合は、その日時を順序判定に使わず
 * 進み具合で決める(2026/12/18 競合の自動解決)。
 */
function cloudIsPlausibleSaveTimeForOrder(ts: number): boolean {
  return Number.isFinite(ts) && ts >= Date.UTC(2020, 0, 1)
    && ts <= Date.now() + 10 * 60 * 1000;
}

/** 進行度の比較用スコア。到達ステージと証を主、レベルとコインを従にする。 */
function cloudProgressScore(s: CloudSaveSummary): number {
  return s.maxStage * 10000 + s.proofs * 1000 + s.level * 100 + Math.min(Math.max(s.coins, 0), 9999) / 100;
}

function cloudProgressLine(s: CloudSaveSummary): string {
  const stage = s.maxStage > 0 ? `ステージ${s.maxStage}まで` : 'はじめの島';
  return `${stage}／証${s.proofs}個／Lv ${s.level > 0 ? s.level : '不明'}／コイン ${s.coins}／最終セーブ ${cloudFormatSaveTime(s.savedAt)}`;
}

/**
 * サーバー側のセーブがこの端末より進んでいないときに、両方の進行度を
 * 表示して明示確認を取る。確認できなければ置き換えない。
 */
function cloudConfirmAdoptBehindSave(serverSummary: CloudSaveSummary, localSummary: CloudSaveSummary): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof openConfirmDialog !== 'function') { resolve(false); return; }
    const opened = openConfirmDialog({
      id: 'cloud-save-adopt-behind-confirm',
      message: `保存された続きは、この端末のセーブより進んでいないようです。\n保存された続き: ${cloudProgressLine(serverSummary)}\nこの端末: ${cloudProgressLine(localSummary)}\n「保存された続きを読み込む」を押すと、この端末の続きは「もうひとつの続き」として残り、設定の「セーブ」から戻せます。`,
      yesLabel: '保存された続きを読み込む',
      noLabel: 'やめる',
      initialFocus: 'no',
      keyboardFollowsFocus: true, // 2026/12/10 誤タップ点検: 取り返しのつかない確認は「やめる」側を初期選択にし、決定キーもフォーカス側を実行する
      onYes: () => resolve(true),
      onNo: () => resolve(false),
    });
    if (!opened) resolve(false);
  });
}

function cloudFormatSaveTime(ts: number): string {
  if (!ts || !Number.isFinite(ts) || ts < Date.UTC(2020, 0, 1) || ts > Date.now() + 24 * 60 * 60 * 1000) return '不明';
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * 2026/12/18 変更(ユーザー指示): 競合の選択画面はプレイヤーへ出さない。
 * 「最新のデータから遊ぶのが自然」という方針で、両方を見比べて自動で決める。
 *
 * 決め方(cloudDecideConflictSide):
 * - 片方が未プレイの初期セーブなら、進んでいる方を使う(初期セーブで
 *   進行を上書きしない従来の歯止め。両方未プレイなら保存された続きに寄せる)
 * - 実質差が無い(保存時刻などのメタデータだけの差)なら新しい方、
 *   日時で分けられなければ保存された続きに寄せる
 * - 両方の日時が信用できる範囲(2020年〜現在+10分)で違うなら、新しい方を
 *   使う。進み具合が大きく戻る場合でも選択画面は出さない
 * - 同時刻、または日時が信用できない場合(時計ずれの未来日時・欠け・
 *   桁違い)は日時で決めず、進んでいる方を使う。進み具合も同じなら
 *   日時が信用できる側、それも同じなら保存された続きに寄せる。
 *   未来日時の側を「新しい」と誤判定して進行を巻き戻さないため
 *
 * 選ばなかった続きは競合専用控え(_conflictBackup)と通常控え(_backup)に
 * 残す。保存された続きを使う場合は取り込みガード(再読み込み後の検証まで
 * PUTを止める形)を維持し、この端末の続きを使う場合は再取得で見た版と
 * 同じときだけ上書きする。判定の間に保存された続きが変わっていたら、
 * 古い判定のまま進めず最新で判定し直す(上限つき)。取得に失敗したら
 * 見ていない内容を上書きせず、競合状態のまま定期処理・オンライン復帰・
 * 設定の「今すぐ保存」で自動で再試行する。未来版セーブは取り込みも
 * 上書きもせず、更新案内だけを出す。
 */
function cloudDecideConflictSide(
  localSummary: CloudSaveSummary, serverSummary: CloudSaveSummary, substantivelyEqual: boolean,
): 'local' | 'server' {
  const localUnplayed = cloudIsUnplayedSave(localSummary);
  const serverUnplayed = cloudIsUnplayedSave(serverSummary);
  if (localUnplayed && !serverUnplayed) return 'server';
  if (serverUnplayed && !localUnplayed) return 'local';
  if (localUnplayed && serverUnplayed) return 'server';
  const localTimeTrusted = cloudIsPlausibleSaveTimeForOrder(localSummary.savedAt);
  const serverTimeTrusted = cloudIsPlausibleSaveTimeForOrder(serverSummary.savedAt);
  if (substantivelyEqual) {
    if (localTimeTrusted && serverTimeTrusted && localSummary.savedAt > serverSummary.savedAt) return 'local';
    return 'server';
  }
  if (localTimeTrusted && serverTimeTrusted && localSummary.savedAt !== serverSummary.savedAt) {
    return localSummary.savedAt > serverSummary.savedAt ? 'local' : 'server';
  }
  const localScore = cloudProgressScore(localSummary);
  const serverScore = cloudProgressScore(serverSummary);
  if (localScore !== serverScore) return localScore > serverScore ? 'local' : 'server';
  if (localTimeTrusted && !serverTimeTrusted) return 'local';
  return 'server';
}

let cloudConflictResolving = false;
let cloudConflictResolveQueued = false;
let cloudConflictFailureToastAt = 0;

function cloudToastConflictFailure(manual: boolean): void {
  const now = Date.now();
  if (!manual && now - cloudConflictFailureToastAt < 10 * 60 * 1000) return;
  cloudConflictFailureToastAt = now;
  if (typeof showToast === 'function') {
    showToast('続きを確認できませんでした。あとで自動でもう一度試します');
  }
}

async function cloudResolveConflictAutomatically(manual = false): Promise<void> {
  // 2026/12/16 修正: 引き継ぎ済み端末では競合解決を走らせない(進めないため)
  if (cloudState.transferred) { cloudConflictPending = false; return; }
  if (cloudCommStopped) return;
  if (cloudConflictResolving) { cloudConflictResolveQueued = true; return; }
  cloudConflictResolving = true;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const result = await cloudResolveConflictOnce(manual);
      if (result !== 'changed') return;
    }
    // 判定のたびに保存された続きが変わり続ける場合は、古い判定で進めず
    // 競合状態のまま定期処理の再試行に回す
    cloudConflictPending = true;
    cloudSetStatus('conflict');
    cloudToastConflictFailure(manual);
  } catch (err) {
    cloudConflictPending = true;
    cloudSetStatus('conflict');
    cloudToastConflictFailure(manual);
  } finally {
    cloudConflictResolving = false;
    if (cloudConflictResolveQueued) {
      cloudConflictResolveQueued = false;
      void cloudResolveConflictAutomatically();
    }
  }
}

async function cloudResolveConflictOnce(manual: boolean): Promise<'done' | 'changed' | 'pending'> {
  if (!cloudState.deviceId) return 'done';
  let result: CloudApiResult;
  try {
    result = await cloudApi('GET', '/api/v1/saves/me', undefined, cloudState.deviceId);
  } catch (err) {
    cloudConflictPending = true;
    cloudSetStatus('conflict');
    cloudToastConflictFailure(manual);
    return 'pending';
  }
  if (cloudHandleDeviceGone(result)) return 'done';
  if (result.status === 404) {
    // 保存された続きが無い。この端末の続きを保存して続ける
    const overwriteResult = await cloudForceOverwrite(null);
    if (overwriteResult === 'synced') {
      cloudClearConflictRestorePending();
      showToast('この端末の続きを保存しました');
      return 'done';
    }
    if (overwriteResult === 'changed' || overwriteResult === 'conflict') return 'changed';
    cloudConflictPending = true;
    cloudSetStatus('conflict');
    return 'pending';
  }
  if (result.status !== 200 || typeof result.body.saveData !== 'string') {
    // 見ていない保存された続きを上書きしない。競合状態のまま再試行に回す
    cloudConflictPending = true;
    cloudSetStatus('conflict');
    cloudToastConflictFailure(manual);
    return 'pending';
  }
  const serverSaveData = result.body.saveData as string;
  const serverRevision = typeof result.body.revision === 'number' ? result.body.revision : null;

  // 未来版のときは、自動解決(取り込み・上書き含む)を一切しない。古い形式で
  // 上書きすると新しい項目が消えるため、同期を止めたまま更新を案内する。
  // 案内は自動では1回だけ、手動(設定の「今すぐ保存」)では毎回出す。
  if (cloudIsFutureSaveData(serverSaveData)) {
    cloudConflictPending = true;
    cloudSetStatus('conflict');
    if (manual || !cloudFutureSaveNoticeShown) {
      cloudFutureSaveNoticeShown = true;
      const modal = cloudBuildModal('セーブの更新が必要です');
      const desc = document.createElement('p');
      desc.textContent = '新しいバージョンのセーブです。ゲームを更新してください（ページを再読み込みすると最新版になります。再読み込みしても変わらない場合は、ブラウザのキャッシュを消してから開き直してください）。保存された続きは新しいバージョンで保存されているため、この端末では読み込めません。自動保存は止まっています。この端末のセーブでそのまま遊べます。';
      desc.style.cssText = 'font-size:14px;line-height:1.6;margin:0 0 12px;';
      modal.body.append(desc);
      modal.body.append(cloudModalButton('とじる', () => modal.remove()));
    }
    return 'pending';
  }

  const localSaveData = cloudLocalSaveData();
  const localSummary = cloudSummarizeSave(localSaveData, Number(localStorage.getItem(`${SAVE_KEY}_savedAt`) || 0));
  const serverSummary = cloudSummarizeSave(serverSaveData);
  if (!serverSummary) {
    // 保存された続きの内容が読めない。取り込みも上書きもせず再試行に回す
    cloudConflictPending = true;
    cloudSetStatus('conflict');
    cloudToastConflictFailure(manual);
    return 'pending';
  }
  const substantivelyEqual = cloudSavesSubstantivelyEqual(localSaveData, serverSaveData);
  // 2026/12/19 追加(セーブ点検): もうひとつの続きへ明示的に戻した直後は、時計ずれや
  // 進み具合で再び置き換えず、この端末の続きを保存して確定させる。
  const side = localSummary
    ? (cloudConflictRestorePending() ? 'local'
      : cloudDecideConflictSide(localSummary, serverSummary, substantivelyEqual))
    : 'server';

  if (side === 'server') {
    // 判定後にこの端末で遊び進めていたら、古い判定のまま取り込まず判定し直す
    const currentLocal = cloudLocalSaveData();
    if (currentLocal !== localSaveData && !cloudSavesSubstantivelyEqual(currentLocal, localSaveData)) {
      return 'changed';
    }
    cloudMarkServerAdoptPending(serverRevision ?? 0, currentLocal);
    if (typeof (window as any).showLoadingOverlay === 'function') (window as any).showLoadingOverlay('読み込み中……');
    const adoptResult = await cloudAdoptCloudSaveDetailed({ alreadyCompared: true, reloadAfter: true, expectedRevision: serverRevision });
    if (adoptResult === 'adopted' || adoptResult === 'no-save') {
      // 再読み込みで通知が消えるため、選ばれなかった続きがある場合は
      // 再読み込み後に一度だけ知らせる印を残す(2026/12/19 セーブ点検)。
      if (adoptResult === 'adopted' && !substantivelyEqual) {
        try { localStorage.setItem(CLOUD_CONFLICT_NOTICE_KEY, '1'); } catch (err) { /* noop */ }
      }
      showToast(adoptResult === 'no-save'
        ? '保存された続きが 見つからなかったため、この端末のセーブを 保存しました。再読み込みします……'
        : '保存された続きで遊びます。再読み込みします……');
      window.setTimeout(() => window.location.reload(), 800);
      return 'done';
    }
    if (typeof (window as any).hideLoadingOverlay === 'function') (window as any).hideLoadingOverlay();
    cloudClearServerAdoptPending();
    if (adoptResult === 'changed') return 'changed';
    cloudConflictPending = true;
    cloudSetStatus('conflict');
    cloudToastConflictFailure(manual);
    return 'pending';
  }

  const overwriteResult = await cloudForceOverwrite(serverRevision);
  if (overwriteResult === 'synced') {
    cloudClearConflictRestorePending();
    showToast(substantivelyEqual
      ? 'この端末の続きを保存しました'
      : 'この端末の続きを保存しました。選ばれなかった続きは、設定の「セーブ」の「もうひとつの続きに戻す」から戻せます');
    return 'done';
  }
  if (overwriteResult === 'changed' || overwriteResult === 'conflict') return 'changed';
  cloudConflictPending = true;
  cloudSetStatus('conflict');
  cloudToastConflictFailure(manual);
  return 'pending';
}

async function cloudForceOverwrite(expectedRevision?: number | null, options?: { preserveServerBackup?: boolean; quietFailure?: boolean }): Promise<'changed' | 'conflict' | 'synced' | 'failed'> {
  if (!cloudState.deviceId || cloudForceOverwriteInFlight) return 'failed';
  let changedSinceDecision = false;
  cloudForceOverwriteInFlight = true;
  try {
    // 進行中の同期PUTが終わるまで待つ。待たずに進むと古いrevisionの
    // 定期PUTが409になり、上書きPUTが実行中PUTに飲み込まれる(2026/12/11 検出)
    for (let i = 0; i < 300 && cloudSyncInFlight; i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    // 2026/12/15 修正(セーブ夜間点検): 競合・取り込み待ちのガードは、上書きが
    // 成功するまで解かない。先に解くと、取得や送信に失敗したときに同期が
    // 止まったまま戻れず、行き止まりになっていた。
    const current = await cloudApi('GET', '/api/v1/saves/me', undefined, cloudState.deviceId);
    if (cloudHandleDeviceGone(current)) return 'failed';
    // 2026/12/17 追加(夜間点検): 競合判定で見た版と違う内容になっていたら、
    // 見ていない続きを上書きせず、競合状態のまま判定し直しに回す。
    if (expectedRevision != null && current.status === 200
      && typeof current.body.revision === 'number'
      && current.body.revision !== expectedRevision) {
      changedSinceDecision = true;
      cloudConflictPending = true;
      cloudSetStatus('conflict');
      return 'changed';
    }
    // 2026/12/10 追加: サーバーのセーブが未来版のときは上書きしない。
    // 古い形式で上書きすると新しい項目が消えるため、競合状態に戻して案内する。
    if (current.status === 200 && cloudIsFutureSaveData(typeof current.body.saveData === 'string' ? current.body.saveData : null)) {
      cloudShowFutureSaveNotice();
      return 'failed';
    }
    // 2026/12/15 修正(セーブ夜間点検): 取得に失敗したときは同期基準(lastRevision)を
    // 0へ落とさず、変更せずに中止して案内する。0へ落とすと次回同期が不要な
    // 競合になっていた。404(保存された続きが無い)だけ0にする。
    if (current.status !== 200 && current.status !== 404) {
      cloudSetStatus(cloudState.redeemAdoptPending || cloudState.serverAdoptPending
        ? 'adopt-pending' : (cloudConflictPending ? 'conflict' : 'offline'));
      if (!options?.quietFailure && typeof showToast === 'function') {
        showToast('保存された続きを 確認できませんでした。通信を 確認して、もう一度 お試しください');
      }
      return 'failed';
    }
    // 2026/12/18 追加: 上書きされる保存された続きを競合専用控えに残す。
    // 自動解決でこの端末の続きを使う場合も、選ばなかった続きへ戻れる余地を
    // 残すため(取り込み側は cloudAdoptCloudSaveDetailed が控えを残す)。
    // 2026/12/20 修正(セーブ点検): 控えの置き換え自体は同期成功後に行う。
    // 先に控えると、上書きに失敗したときに前に残した控えまで消えてしまう。
    let serverSaveToPreserve: string | null = null;
    if (options?.preserveServerBackup !== false
      && current.status === 200 && typeof current.body.saveData === 'string'
      && current.body.saveData !== cloudLocalSaveData()
      && !cloudSavesSubstantivelyEqual(current.body.saveData, cloudLocalSaveData())) {
      serverSaveToPreserve = current.body.saveData;
    }
    cloudState.lastRevision = current.status === 200 ? Number(current.body.revision) || 0 : 0;
    cloudState.dirty = true;
    cloudSaveState(cloudState);
    // 明示的な上書き選択なので、同期済み・恒久失敗の控えで送信を止めない
    cloudLastSyncedSaveData = null;
    cloudPermanentFailSaveData = null;
    await cloudSyncNow(true, true);
    if (cloudStatus === 'synced') {
      // 上書きが確定してから、選ばなかった続きを控えに残す(2026/12/20)
      if (serverSaveToPreserve) cloudPreserveConflictBackup(serverSaveToPreserve);
      // 成功してからガードを解く
      cloudConflictPending = false;
      cloudState.redeemAdoptPending = false;
      cloudClearServerAdoptPending();
      cloudSaveState(cloudState);
      cloudRenderSettings();
    } else if (cloudState.redeemAdoptPending || cloudState.serverAdoptPending) {
      cloudSetStatus('adopt-pending');
    }
  } catch (err) {
    cloudSetStatus(cloudState.redeemAdoptPending || cloudState.serverAdoptPending ? 'adopt-pending' : 'offline');
    if (!options?.quietFailure && typeof showToast === 'function') {
      showToast('保存できませんでした。通信を 確認して、もう一度 お試しください');
    }
  } finally {
    cloudForceOverwriteInFlight = false;
  }
  // 上書きが競合で終わった場合(上書きPUTが409)は、競合の自動解決で
  // 最新の両方を見比べて判定し直す。戻さないと再読み込みまで競合を
  // 解決できない(2026/12/11 夜間点検で検出)。版が変わっていた場合は
  // 呼び出し側が判定し直すため、ここでは走らせない(二重実行防止)。
  if (cloudStatus === 'synced') return 'synced';
  if (cloudConflictPending && !changedSinceDecision) {
    if (!cloudConflictResolving) void cloudResolveConflictAutomatically();
    return 'conflict';
  }
  return 'failed';
}

/**
 * 2026/12/15 追加(セーブ夜間点検): 引き継ぎの取り込みをやめて、この端末の
 * 続きで保存する出口。取り込み待ち画面と設定画面から呼ぶ。成功するまで
 * 取り込み待ちガードは解かない(cloudForceOverwrite 側で処理)。
 */
async function cloudKeepLocalSave(): Promise<void> {
  // 周BL: 復元・引き継ぎ等の最中に上書き保存を重ねない
  if (cloudSaveOperationBusy()) { cloudGuardSaveOperation(); return; }
  if (!cloudState.deviceId) {
    if (typeof showToast === 'function') showToast('自動保存はまだ始まっていません');
    return;
  }
  if (cloudCommStopped) {
    if (typeof showToast === 'function') {
      showToast('自動保存は止まっています。ページを再読み込みして、最新版で試してください');
    }
    return;
  }
  await cloudForceOverwrite();
  if (cloudStatus === 'synced' && typeof showToast === 'function') {
    showToast('この端末の続きを保存しました');
  }
}

function cloudShowTransferredDialog(): void {
  if (typeof openConfirmDialog !== 'function') return;
  openConfirmDialog({
    id: 'cloud-save-transferred',
    message: 'この端末のセーブは 別の端末へ 引き継がれました。\nこの端末のセーブは そのまま遊べます。\n引き継ぎコードで この端末に 戻しますか？',
    yesLabel: 'コードで戻す',
    noLabel: 'このまま遊ぶ',
    initialFocus: 'no',
    keyboardFollowsFocus: true, // 2026/12/10 誤タップ点検: 取り返しのつかない確認は「やめる」側を初期選択にし、決定キーもフォーカス側を実行する
    onYes: () => cloudOpenRedeemDialog(),
    onNo: () => { /* ローカルのまま */ },
  });
}

/**
 * 2026/12/08 追加(監視監査): pending(端末確定待ち)があるのにオフラインで起動すると
 * cloudInitが途中で終わり、そのセッションでは確定が再開されなかった。
 * オンライン復帰と30秒間隔の処理から確定を再開する。
 */
function cloudResumePending(): void {
  if (cloudCommStopped) return;
  if (!cloudState.pending || cloudConfirmInFlight) return;
  void cloudConfirmPending();
}

async function cloudConfirmPending(fromUserAction = false): Promise<boolean> {
  const pending = cloudState.pending;
  if (!pending || cloudConfirmInFlight) return false;
  cloudConfirmInFlight = true;
  const localSave = pending.operation === 'redeem' ? null : cloudLocalSaveData();
  try {
    const result = await cloudApi('POST', '/api/v1/devices/confirm', {
      localSaveData: localSave,
      saveSchemaVersion: cloudSaveSchemaVersion(localSave),
      clientVersion: CLOUD_CLIENT_VERSION,
    }, pending.deviceId);
    if (result.status === 200) {
      cloudState.deviceId = pending.deviceId;
      cloudState.playerId = result.body.playerId || cloudState.playerId;
      cloudState.pending = null;
      cloudState.transferred = false;
      cloudSaveState(cloudState);
      if (pending.operation === 'redeem') {
        // 2026/12/09 修正: 取り込み失敗時も成功扱いで再読み込みしていたため、
        // 失敗時は成功を返さず、取り込み待ち状態にして再試行できるようにする。
        // (コードは確定時点で消費済みなので、コードの再入力では直らない)
        // 2026/12/10 修正(セーブ上書き経路の横展開点検): 取り込み後に再読み込み
        // しないと、ゲーム中のメモリ(引き継ぎ前の冒険)がそのまま遊べてしまい、
        // オートセーブで書き戻された内容がガード検証の「進んだ内容」判定を通って
        // 引き継いだセーブをサーバーごと上書きした。再試行経路と同じく
        // 再読み込みして、メモリを取り込んだセーブにそろえる。
        const adoptResult = await cloudAdoptCloudSaveDetailed({ reloadAfter: true });
        if (adoptResult === 'adopted') {
          showToast('引き継ぎが 完了しました！再読み込みします……');
          window.setTimeout(() => window.location.reload(), 800);
        } else if (adoptResult === 'no-save') {
          showToast('保存された続きが 見つかりませんでした。この端末のセーブで 続けます');
          return false;
        } else if (adoptResult === 'cancelled') {
          // 進行度の確認でやめた場合は、再試行ダイアログを重ねずに
          // 取り込み待ちとして同期を止めたままにする
          cloudMarkRedeemAdoptPending(false);
          cloudShowRedeemAdoptRetryDialog();
          return false;
        } else {
          cloudMarkRedeemAdoptPending();
          return false;
        }
      } else {
        // 2026/12/09 追加: 登録前に決めた表示名があれば、登録完了のこの時点で送る。
        void cloudApplyPendingDisplayName();
        // confirmで送ったローカルセーブがそのまま現在のセーブになっている。
        // サーバー側のrevisionを読み直してから同期状態を合わせる
        // (読み直さないと baseRevision=0 のPUTが競合扱いになる)。
        await cloudRefreshRevisionAfterConfirm();
      }
      return true;
    }
    const code = cloudErrorCode(result);
    // 2026/12/10 追加: 確定(confirm)でも古いクライアントとして拒否されたら、
    // 同期を止めて更新を案内する。pending は捨てない(更新後の再読み込みで
    // まだ有効なら確定を再開できる)。
    if (result.status === 409 && cloudIsUpdateRequiredCode(code)) {
      cloudStopForUpdateRequired();
      return false;
    }
    if (result.status === 410 || code === 'pending_expired' || result.status === 401) {
      const operation = pending.operation;
      cloudState.pending = null;
      cloudSaveState(cloudState);
      if (operation === 'bootstrap') {
        // 2026/12/16 修正: bootstrap実行中(cloudBootstrapOnceから呼ばれた)なら
        // 実行中Promiseを待たず、印を立てて呼び出し側にやり直させる。
        if (cloudBootstrapInFlight) cloudConfirmExpiredBootstrap = true;
        else await cloudBootstrap();
      } else if (operation === 'redeem') {
        showToast('引き継ぎコードの 有効期限が 切れました。もう一度 入力してください');
        cloudOpenRedeemDialog(false, true);
      }
      return false;
    }
    // 通信不明・一時エラーでは pending を捨てない
    cloudSetStatus('offline');
    // 2026/12/14 追加(リリース前点検): 入力直後の失敗を無言にしない。
    // コードは消費済みの可能性があるため、再入力ではなく自動再開を案内する。
    if (fromUserAction && pending.operation === 'redeem') {
      showToast('通信に 失敗しました。引き継ぎは 自動で再開します。コードを もう一度入力しないでください');
    }
    return false;
  } catch (err) {
    cloudSetStatus('offline');
    if (fromUserAction && pending.operation === 'redeem') {
      showToast('通信に 失敗しました。引き継ぎは 自動で再開します。コードを もう一度入力しないでください');
    }
    return false;
  } finally {
    cloudConfirmInFlight = false;
  }
}

/** confirm直後にサーバーのrevisionを読み直し、同期状態を合わせる。 */
async function cloudRefreshRevisionAfterConfirm(): Promise<void> {
  if (!cloudState.deviceId) return;
  try {
    const result = await cloudApi('GET', '/api/v1/saves/me', undefined, cloudState.deviceId);
    if (result.status === 404) {
      cloudState.lastRevision = 0;
      cloudSaveState(cloudState);
      await cloudSyncNow(true);
      return;
    }
    if (result.status !== 200) {
      // 2026/12/14 追加(セーブ候補5): 起動時チェック未完了として、
      // オンライン復帰時・定期処理でやり直す
      cloudStartupCheckPending = true;
      cloudSetStatus('offline');
      return;
    }
    // 2026/12/10 追加: サーバーのセーブが未来版のときは、取り込みも同期も
    // せず、更新を案内する(古い形式での上書き防止)。
    if (cloudIsFutureSaveData(typeof result.body.saveData === 'string' ? result.body.saveData : null)) {
      cloudShowFutureSaveNotice();
      return;
    }
    const remoteRevision = Number(result.body.revision) || 0;
    const localSave = cloudLocalSaveData();
    if (localSave && result.body.saveData === localSave) {
      cloudLastSyncedSaveData = localSave;
      cloudState.lastRevision = remoteRevision;
      cloudState.lastSyncAt = Date.now();
      cloudState.dirty = false;
      cloudLatestSaveData = localSave;
      cloudSaveState(cloudState);
      cloudSetStatus('synced');
      cloudMaybePromptCodeAfterFirstSave();
      return;
    }
    // confirm中にローカルが進んでいた場合は、サーバー基準で上書き同期する
    cloudState.lastRevision = remoteRevision;
    cloudSaveState(cloudState);
    await cloudSyncNow(true);
  } catch (err) {
    cloudSetStatus('offline');
  }
}

// 2026/12/14 追加(セーブ候補6): 登録(bootstrap)と引き継ぎ(redeem)の二重実行防止。
// 連打で二重に走ると、先の登録が孤児になり、pending の上書きで取り違える。
// 実行中は同じ処理の完了を共有し、新しい通信は出さない。
let cloudBootstrapInFlight: Promise<boolean> | null = null;
let cloudRedeemInFlight: Promise<boolean> | null = null;

function cloudBootstrap(showNotice = false): Promise<boolean> {
  if (cloudBootstrapInFlight) return cloudBootstrapInFlight;
  // 2026/12/17 修正(夜間点検): 引き継ぎ(redeem)と同時進行すると pending を
  // 互いに上書きして取り違えるため、先行処理の完了を待ってから始める。
  const start = cloudRedeemInFlight
    ? cloudRedeemInFlight.catch(() => false).then(() => cloudBootstrapOnce(showNotice))
    : cloudBootstrapOnce(showNotice);
  cloudBootstrapInFlight = start.finally(() => { cloudBootstrapInFlight = null; });
  return cloudBootstrapInFlight;
}

async function cloudBootstrapOnce(showNotice = false): Promise<boolean> {
  if (cloudCommStopped) {
    cloudSetStatus('stopped');
    if (showNotice && typeof showToast === 'function') {
      showToast('自動保存は止まっています。ページを再読み込みして、最新版で試してください');
    }
    return false;
  }
  // 2026/12/15 追加(セーブ夜間点検): 始める意思表示を残し、失敗しても次回起動時・
  // オンライン復帰時・定期処理で再試行する(無言で終わらせない)。
  cloudState.bootstrapWanted = true;
  cloudSaveState(cloudState);
  // 2026/12/16 修正: confirm期限切れのときだけ、上限つきで登録からやり直す
  for (let attempt = 0; attempt < 2; attempt++) {
  try {
    const idempotencyKey = cloudUuid();
    const result = await cloudApi('POST', '/api/v1/saves/bootstrap', { idempotencyKey });
    if (result.status !== 200) {
      cloudSetStatus(result.status === 503 ? 'stopped' : 'offline');
      if (showNotice && typeof showToast === 'function') {
        if (result.status === 503) showToast('いま自動保存を始められません。少し待ってから、もう一度 試してください');
        else if (result.status === 429) showToast('試行回数が 多すぎます。少し待ってから 試してください');
        else showToast('通信に 失敗しました。自動保存は あとで自動で再開します');
      }
      return false;
    }
    cloudState.pending = {
      deviceId: result.body.deviceId,
      operation: 'bootstrap',
      idempotencyKey,
    };
    cloudState.playerId = result.body.playerId || null;
    cloudSaveState(cloudState);
    cloudConfirmExpiredBootstrap = false;
    const confirmed = await cloudConfirmPending();
    if (!confirmed && cloudConfirmExpiredBootstrap && attempt === 0) continue;
    if (confirmed) {
      cloudState.bootstrapWanted = false;
      cloudSaveState(cloudState);
    } else if (showNotice && typeof showToast === 'function' && !cloudState.deviceId) {
      showToast('自動保存の準備が 終わりませんでした。あとで自動で再開します');
    }
    return confirmed;
  } catch (err) {
    cloudSetStatus('offline');
    if (showNotice && typeof showToast === 'function') {
      showToast('通信に 失敗しました。自動保存は あとで自動で再開します');
    }
    return false;
  }
  }
  return false;
}

// 2026/12/09 追加: サーバー側に端末登録が無い(invalid_device)場合の復旧。
// サーバーのデータが消えた・端末登録が失われたときに起きる。この端末のセーブが
// 唯一の正なので、登録を作り直してこの端末のセーブで再開する。
// 古い引き継ぎコードは無効になるため、再開後に新しいコードの発行を促す。
async function cloudRecoverInvalidDevice(): Promise<void> {
  if (cloudInvalidDeviceRecoveryTried || cloudInvalidDeviceRecoveryInFlight) return;
  if (cloudCommStopped) return;
  // 引き継ぎ進行中に pending を消して登録を始めると取り違えるため、今回は見送る
  if (cloudRedeemInFlight) return;
  cloudInvalidDeviceRecoveryTried = true;
  cloudInvalidDeviceRecoveryInFlight = true;
  try {
    cloudState.deviceId = null;
    cloudState.playerId = null;
    cloudState.lastRevision = 0;
    cloudState.transferred = false;
    cloudState.pending = null;
    cloudState.redeemAdoptPending = false;
    // 初回セーブ時のコード案内と再登録の案内が競合しないよう、案内は
    // 再登録ダイアログ側に一本化する(そちらで発行を促す)。
    cloudState.codePromptedFirstSave = true;
    cloudState.codePromptedProgress = true;
    cloudState.setupDismissedAt = 0;
    cloudState.dirty = true;
    cloudSaveState(cloudState);
    cloudPermanentFailSaveData = null;
    cloudLastSyncedSaveData = null;
    cloudLastErrorReason = '';
    cloudConflictPending = false;
    const ok = await cloudBootstrap();
    if (!ok) return;
    if (typeof openConfirmDialog === 'function') {
      openConfirmDialog({
        id: 'cloud-save-reregistered',
        message: '登録が見つからなかったため、この端末のセーブで自動保存を再開しました。\n前の端末で発行した引き継ぎコードは使えなくなっています。新しいコードを発行しますか？',
        yesLabel: '発行する',
        noLabel: 'あとで',
        onYes: () => { void cloudIssueCode(); },
        onNo: () => { /* あとで */ },
      });
    }
  } finally {
    cloudInvalidDeviceRecoveryInFlight = false;
  }
}

function cloudNormalizeTransferCode(code: string): string {
  // 2026/12/15 修正(セーブ夜間点検): 全角スペースなどの空白類と各種ダッシュを
  // 送信前に正規化する。長さ判定では除去するのに送信文字列に残っていたため、
  // 全角スペース入りの正しいコードが弾かれていた。
  const compact = String(code || '')
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[\s\u00a0\u3000]+/g, '')
    .replace(/[\-\u2010\u2011\u2012\u2013\u2014\u2015\u2212\u30fc\uff0d\ufe63]+/g, '-')
    .replace(/-/g, '')
    .toUpperCase();
  if (compact.length !== 16) return compact;
  return `${compact.slice(0, 4)}-${compact.slice(4, 8)}-${compact.slice(8, 12)}-${compact.slice(12, 16)}`;
}

function cloudRedeem(code: string): Promise<boolean> {
  if (cloudRedeemInFlight) return cloudRedeemInFlight;
  // 2026/12/17 修正(夜間点検): 登録(bootstrap)と同時進行すると pending を
  // 互いに上書きして取り違えるため、先行処理の完了を待ってから始める。
  const start = cloudBootstrapInFlight
    ? cloudBootstrapInFlight.catch(() => false).then(() => cloudRedeemOnce(code))
    : cloudRedeemOnce(code);
  cloudRedeemInFlight = start.finally(() => { cloudRedeemInFlight = null; });
  return cloudRedeemInFlight;
}

async function cloudRedeemOnce(code: string): Promise<boolean> {
  // 2026/12/14 追加(リリース前点検): 全角英数字・全角ハイフンを半角へ直し、
  // 形式が明らかに違う入力は通信せずに案内する(試行回数を消費しない)。
  const normalizedInput = cloudNormalizeTransferCode(code);
  if (normalizedInput.replace(/-/g, '').length !== 16) {
    // 2026/12/17 修正(夜間点検): 部屋コード(6文字)と取り違えた入力でも、
    // どこで発行したコードか分かる案内にする。
    showToast('引き継ぎコードは 16文字です。前の端末で発行したコードを 確認してください');
    return false;
  }
  try {
    const idempotencyKey = cloudUuid();
    const result = await cloudApi('POST', '/api/v1/transfer-codes/redeem', { code: normalizedInput, idempotencyKey });
    if (result.status !== 200) {
      // 2026/12/14 修正(リリース前点検): メンテナンス・通信停止・サーバー
      // エラーを「コードが違う」と表示しない(正しいコードの再発行で
      // 旧コードを無効化する誤誘導になるため)。
      if (result.status === 429) {
        // 2026/12/17 修正(夜間点検): 失敗上限は10分窓のため、待ち時間の目安と
        // コード自体は無効になっていないこと(再発行しないでよいこと)を伝える。
        showToast('引き継ぎの試行回数が 多すぎます。10分ほど待ってから、同じコードで 試してください。コードは無効になっていません');
      } else if (result.status === 503 || result.status === 0 || result.status >= 500) {
        showToast('いま引き継ぎできません。少し待ってから、同じコードで もう一度 試してください');
      } else {
        // 2026/12/17 修正(夜間点検): 無効・使用済み・期限切れは区別しない
        // (総当たり対策)まま、次に何をすればいいかを案内する。
        showToast('引き継ぎコードが 正しくありません。入力を 確認してください。合っている場合は、使用済み・期限切れ・再発行で無効になった可能性があります。前の端末で新しいコードを発行してください');
      }
      return false;
    }
    cloudState.pending = {
      deviceId: result.body.deviceId,
      operation: 'redeem',
      idempotencyKey,
    };
    cloudState.playerId = result.body.playerId || null;
    cloudSaveState(cloudState);
    return cloudConfirmPending(true);
  } catch (err) {
    showToast('通信に 失敗しました。同じコードで もう一度 試してください');
    return false;
  }
}

async function cloudIssueCode(): Promise<void> {
  if (cloudIssueInFlight) return;
  // 周BL: 引き継ぎ・復元・削除の最中に発行すると、置き換わる前の続きを
  // 指すコードで前の有効なコードを無効化してしまう
  if (cloudSaveOperationBusy()) { cloudGuardSaveOperation(); return; }
  cloudIssueInFlight = true;
  try {
  if (!cloudState.deviceId) return;
  if (cloudCommStopped) {
    showToast('自動保存は止まっています。ページを再読み込みして、最新版で試してください');
    return;
  }
  // 2026/12/09 追加: 発行前に同期を済ませる。未同期のまま発行すると、
  // コードが指すサーバー側セーブが古い/無い状態になり、引き継ぎ先で
  // 「復旧できない」体験になるため、未同期が残る場合は発行を中止する。
  if (cloudState.transferred) {
    showToast('この端末のセーブは 別の端末へ 引き継ぎ済みです');
    return;
  }
  if (cloudState.redeemAdoptPending) {
    showToast('引き継いだセーブの読み込みが 終わってから 発行してください');
    cloudShowRedeemAdoptRetryDialog();
    return;
  }
  // 周BL: ローカルセーブが無いのに発行すると、引き継げる続きが無いまま
  // 前の有効なコードを無効化し、1日3回の発行枠も消費してしまう
  if (!cloudLocalSaveData()) {
    showToast('まだセーブがありません。遊んで保存されてから発行してください');
    return;
  }
  if (cloudState.serverAdoptPending) {
    // まず一致の検証を進め、解けたら発行へ進む
    await cloudVerifyServerAdopt();
    if (cloudState.serverAdoptPending) {
      showToast('セーブの読み込みが 終わってから 発行してください');
      return;
    }
  }
  if (cloudLocalSaveData()) {
    for (let i = 0; i < 150 && cloudSyncInFlight; i++) {
      await new Promise((r) => window.setTimeout(r, 200));
    }
    if (cloudConflictPending) await cloudResolveConflictAutomatically(true);
    else if (cloudState.dirty) await cloudSyncNow(true);
    for (let i = 0; i < 150 && cloudSyncInFlight; i++) {
      await new Promise((r) => window.setTimeout(r, 200));
    }
    if (cloudConflictPending) {
      showToast('続きの確認が 終わってから 発行してください');
      return;
    }
    if (cloudState.dirty) {
      // 2026/12/15 修正(セーブ夜間点検): 恒久的な失敗(大きすぎる等)を通信の問題と
      // 案内しない。理由が分かっている場合はその理由を出す。
      if (cloudPermanentFailSaveData && cloudLastErrorReason) {
        showToast(`セーブを 保存できていないため、コードを 発行しませんでした（${cloudLastErrorReason}）`);
      } else {
        showToast('セーブを まだ保存できていないため、コードを 発行しませんでした。通信を 確認して、もう一度 お試しください');
      }
      return;
    }
  }
  try {
    const result = await cloudApi('POST', '/api/v1/transfer-codes', {}, cloudState.deviceId);
    if (result.status !== 200) {
      // 2026/12/14 修正(リリース前点検): 発行上限・メンテナンス・通信停止を
      // 区別して案内する(上限到達時に再試行を繰り返させないため)。
      if (result.status === 429) {
        showToast('今日はもう コードを発行できません。明日 もう一度 試してください（発行は1日3回までです）');
      } else if (result.status === 503 || result.status === 0 || result.status >= 500) {
        showToast('いまコードを 発行できません。少し待ってから もう一度 試してください');
      } else if (cloudHandleDeviceGone(result)) {
        return;
      } else {
        showToast('コードを 発行できませんでした');
      }
      return;
    }
    const code = String(result.body.code || '');
    if (!code) {
      showToast('コードを 発行できませんでした。もう一度 試してください');
      return;
    }
    cloudShowCodeDialog(code);
  } catch (err) {
    showToast('通信に 失敗しました');
  }
  } finally {
    cloudIssueInFlight = false;
  }
}
function cloudPromptIssueCode(message: string): void {
  if (typeof openConfirmDialog !== 'function') return;
  openConfirmDialog({
    id: 'cloud-save-issue-code-prompt',
    message: `${message}\nコードは一度だけ表示されます。メモして、人に見せないでください。\n新しいコードを発行すると、前に発行したコードは使えなくなります。`,
    yesLabel: '発行する',
    noLabel: 'あとで',
    initialFocus: 'no',
    keyboardFollowsFocus: true, // 2026/12/10 誤タップ点検: 取り返しのつかない確認は「やめる」側を初期選択にし、決定キーもフォーカス側を実行する
    onYes: () => { cloudMaybePracticeBeforeIssue(() => { void cloudIssueCode(); }); },
    onNo: () => { /* あとで */ },
  });
}

function cloudMaybePromptCodeAfterFirstSave(): void {
  if (cloudState.codePromptedFirstSave) return;
  cloudState.codePromptedFirstSave = true;
  cloudSaveState(cloudState);
  cloudPromptIssueCode('セーブを 保存しました！端末を変えるときのために、引き継ぎコードを発行しますか？');
}

function cloudMaybePromptCodeAfterProgress(saveData: string): void {
  if (cloudState.codePromptedProgress) return;
  try {
    const parsed = JSON.parse(stripCloudBom(saveData));
    const proofs = typeof parsed.stageProofs === 'number' ? parsed.stageProofs : 0;
    if (proofs < 1) return;
    cloudState.codePromptedProgress = true;
    cloudSaveState(cloudState);
    cloudPromptIssueCode('ステージをクリアしましたね！引き継ぎコードを発行しておくと、端末が壊れても引き継げます。発行しますか？');
  } catch (err) { /* noop */ }
}

/** 起動時の初期化。タイトル表示後に呼ぶ。 */
// 2026/12/14 追加(セーブ候補5): 起動時にオフラインで起動時チェックが
// 走らなかった場合、そのセッションでは復帰後も同期PUTだけが走り、
// 保存された続きが進んでいると競合になっていた。チェック未完了を
// 覚えておき、オンライン復帰時と定期処理で起動時チェックからやり直す。
let cloudStartupCheckPending = false;
let cloudInitInFlight: Promise<void> | null = null;

function cloudInit(): Promise<void> {
  if (cloudInitInFlight) return cloudInitInFlight;
  if (cloudStarted && !cloudStartupCheckPending) return Promise.resolve();
  cloudInitInFlight = cloudInitOnce().finally(() => { cloudInitInFlight = null; });
  return cloudInitInFlight;
}

async function cloudInitOnce(): Promise<void> {
  const firstStart = !cloudStarted;
  cloudStarted = true;
  cloudStartupCheckPending = false;
  if (firstStart) {
  cloudInstallErrorReporting();
  cloudEnsureTitleStatus();
  cloudRenderSettings();
  // 競合で保存された続きを採用した通知は再読み込みで消えるため、ここで一度だけ出す
  try {
    if (localStorage.getItem(CLOUD_CONFLICT_NOTICE_KEY) === '1') {
      localStorage.removeItem(CLOUD_CONFLICT_NOTICE_KEY);
      if (typeof showToast === 'function') {
        showToast('保存された続きで遊びます。選ばれなかった続きは、設定の「セーブ」の「もうひとつの続きに戻す」から戻せます', { duration: 6000 });
      }
    }
  } catch (err) { /* noop */ }
  window.addEventListener('online', () => {
    cloudRetryAt = 0;
    // 起動時チェックが未完了なら、同期PUTより先にそちらをやり直す
    if (cloudStartupCheckPending) { void cloudInit(); return; }
    cloudResumePending();
    if (cloudState.bootstrapWanted && !cloudState.deviceId && !cloudState.pending && !cloudState.transferred) {
      void cloudBootstrap();
      return;
    }
    // 取り込み待ちの間は同期PUTではなく取り込みの再試行を優先する
    if (cloudState.redeemAdoptPending) void cloudRetryRedeemAdopt(false);
    else if (cloudState.serverAdoptPending) void cloudVerifyServerAdopt();
    else if (cloudConflictPending) void cloudResolveConflictAutomatically();
    else void cloudSyncNow();
  });
  window.setInterval(() => {
    if (cloudStartupCheckPending) { void cloudInit(); return; }
    cloudResumePending();
    if (cloudState.bootstrapWanted && !cloudState.deviceId && !cloudState.pending && !cloudState.transferred) {
      void cloudBootstrap();
      return;
    }
    if (cloudState.redeemAdoptPending) void cloudRetryRedeemAdopt(false);
    else if (cloudState.serverAdoptPending) void cloudVerifyServerAdopt();
    else if (cloudConflictPending) void cloudResolveConflictAutomatically();
    else if (cloudState.dirty && cloudState.deviceId && !cloudState.transferred) void cloudSyncNow();
  }, 30000);
  // プレゼンス（管理画面のオンライン人数用）。60秒ごとの小さな合図だけ送る。
  window.setInterval(() => { void cloudHeartbeat(); }, 60000);
  }

  try {
    const version = await cloudApi('GET', '/api/v1/version');
    if (version.status === 200) {
      const forceBelow = String(version.body.forceUpdateBelow || '');
      if (forceBelow && cloudCompareVersion(CLOUD_CLIENT_VERSION, forceBelow) < 0) {
        cloudCommStopped = true;
        cloudSetStatus('stopped');
        cloudShowForceUpdate(String(version.body.updateMessage || ''));
        return;
      }
      // 2026/12/09 追加(フェーズ5追加API): minClientVersion 未満は通信を止めて更新案内を出す
      // (強制更新ほど強くは止めないが、クラウド通信は出さない。ローカル保存で遊び続けられる)。
      const minClient = String(version.body.minClientVersion || '');
      if (minClient && cloudCompareVersion(CLOUD_CLIENT_VERSION, minClient) < 0) {
        cloudCommStopped = true;
        cloudSetStatus('stopped');
        cloudShowUpdateGuidance(String(version.body.updateMessage || ''));
        return;
      }
      if (version.body.maintenanceEnabled === true) {
        cloudSetStatus('stopped');
        cloudShowMaintenance(String(version.body.maintenanceMessage || ''));
        return;
      }
      if (version.body.cloudSaveEnabled === false) {
        cloudCommStopped = true;
        cloudSetStatus('stopped');
        return;
      }
    }
  } catch (err) {
    // 起動時チェックは未完了。オンライン復帰時・定期処理でやり直す
    cloudStartupCheckPending = true;
    cloudSetStatus('offline');
    return;
  }

  if (cloudState.pending) {
    await cloudConfirmPending();
    return;
  }
  if (cloudState.deviceId) {
    if (cloudState.transferred) {
      cloudSetStatus('transferred');
      return;
    }
    // 2026/12/25 修正(周AC点検): 通信失敗で残った保留中の表示名は、
    // 起動時に送り直す(登録完了時だけだと二度と送られなかった)。
    if (cloudState.pendingDisplayName) void cloudApplyPendingDisplayName();
    void cloudHeartbeat();
    // 2026/12/09 追加: 引き継ぎの取り込みが終わっていない場合は、通常の
    // 起動時チェック(同期PUT→409→競合の自動解決)ではなく、引き継ぎの
    // 続きとして取り込みを再試行する。
    if (cloudState.redeemAdoptPending) {
      await cloudRetryRedeemAdopt();
      return;
    }
    // 2026/12/09 追加(実機事故対策): 取り込みガード中は通常の起動時チェック
    // ではなく、読み込まれたセーブがサーバーのセーブと一致するか検証する
    if (cloudState.serverAdoptPending) {
      await cloudVerifyServerAdopt();
      return;
    }
    await cloudCheckRemoteAtStartup();
    return;
  }
  // deviceId なし
  // 2026/12/15 修正(セーブ夜間点検): 始める意思表示をしたのに登録が失敗していたら
  // 起動時に再試行する。ローカルセーブが無い新規利用者にも、猶予(7日)内は
  // 設定案内を毎回出さない。
  if (cloudState.bootstrapWanted && !cloudState.transferred) {
    await cloudBootstrap();
    return;
  }
  const hasLocal = !!cloudLocalSaveData();
  const dismissedRecently = Date.now() - cloudState.setupDismissedAt < 7 * 24 * 3600 * 1000;
  if (!dismissedRecently) {
    // 起動時に出た初期設定案内を「あとで」／Escapeで閉じた場合と、
    // そこから引き継ぎ入力へ進んで「やめる」した場合だけ、案内を7日間
    // 抑制する。設定から自分で開いた場合は抑制しない。
    cloudShowSetupDialog(!hasLocal, true);
  } else {
    cloudSetStatus('local');
  }
}

// プレイ計測の集計イベント（個人は特定しない。失敗してもゲームに影響させない）
const cloudTelemetryLastSent: Record<string, number> = {};
function cloudTelemetry(stage: number, event: string): void {
  if (!cloudState.deviceId || cloudState.transferred) return;
  const key = stage + ':' + event;
  const now = Date.now();
  if (cloudTelemetryLastSent[key] && now - cloudTelemetryLastSent[key] < 2000) return;
  cloudTelemetryLastSent[key] = now;
  cloudApi('POST', '/api/v1/telemetry/stage', { stage, event }, cloudState.deviceId)
    .catch(() => { /* 計測の失敗は無視する */ });
}

async function cloudHeartbeat(): Promise<void> {
  if (cloudCommStopped) return;
  if (!cloudState.deviceId || cloudState.transferred) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  try {
    await cloudApi('POST', '/api/v1/presence', {}, cloudState.deviceId);
  } catch (err) { /* 合図の失敗は無視する */ }
}

async function cloudCheckRemoteAtStartup(): Promise<void> {
  if (!cloudState.deviceId) return;
  // 取り込み待ちの間は競合判定に回さず、取り込みの再試行へ進む
  if (cloudState.redeemAdoptPending) { await cloudRetryRedeemAdopt(); return; }
  // 取り込みガード中は競合判定に回さず、一致の検証へ進む
  if (cloudState.serverAdoptPending) { await cloudVerifyServerAdopt(); return; }
  try {
    const result = await cloudApi('GET', '/api/v1/saves/me', undefined, cloudState.deviceId);
    if (result.status === 404) {
      await cloudSyncNow(true);
      return;
    }
    if (result.status === 401) {
      const code = cloudErrorCode(result);
      if (code === 'device_transferred' || code === 'device_revoked') {
        cloudState.transferred = true;
        cloudSaveState(cloudState);
        cloudSetStatus('transferred');
        cloudShowTransferredDialog();
      } else if (code === 'invalid_device') {
        await cloudRecoverInvalidDevice();
      }
      return;
    }
    if (result.status !== 200) {
      // 2026/12/14 追加(セーブ候補5): 起動時チェック未完了として、
      // オンライン復帰時・定期処理でやり直す
      cloudStartupCheckPending = true;
      cloudSetStatus('offline');
      return;
    }
    // 2026/12/10 追加: サーバーのセーブが未来版のときは、取り込みも同期も
    // せず、更新を案内する(古い形式での上書き防止)。
    if (cloudIsFutureSaveData(typeof result.body.saveData === 'string' ? result.body.saveData : null)) {
      cloudShowFutureSaveNotice();
      return;
    }
    const remoteRevision = Number(result.body.revision) || 0;
    const localSave = cloudLocalSaveData();
    if (!localSave) {
      // 「はじめから」で消した直後は旧セーブを取り込まない(新しい冒険を守る)
      if (cloudSuppressAdoptAfterDelete) return;
      const adoptResult = await cloudAdoptCloudSaveDetailed({ reloadAfter: true });
      if (adoptResult === 'adopted') {
        showToast('保存された続きを読み込みました。再読み込みします……');
        window.setTimeout(() => window.location.reload(), 800);
      } else if (adoptResult === 'failed' && !cloudState.transferred) {
        // 2026/12/14 修正(リリース前点検): 取り込み失敗を無言で終わらせず、
        // ガードを立てて定期処理の検証で再試行し、その間PUTも止める。
        cloudMarkServerAdoptPending(Number(result.body.revision) || 0, null);
      }
      return;
    }
    if (remoteRevision > cloudState.lastRevision) {
      const localSavedAt = Number(localStorage.getItem(`${SAVE_KEY}_savedAt`) || 0);
      const localChangedSinceSync = cloudState.dirty || localSavedAt > cloudState.lastSyncAt;
      // 2026/12/11 追加(実機報告対策): 実質差が無い(保存時刻などの
      // メタデータだけの差)場合は競合にせず、新しい方へ寄せる。
      // この端末の方が新しければ revision を合わせ直して送り、
      // 保存された続きの方が新しければ通常の取り込みに回す。
      const remoteSaveData = typeof result.body.saveData === 'string' ? result.body.saveData : null;
      if (remoteSaveData && cloudSavesSubstantivelyEqual(localSave, remoteSaveData)) {
        const localSummary = cloudSummarizeSave(localSave, localSavedAt);
        const remoteSummary = cloudSummarizeSave(remoteSaveData);
        if (localSummary && remoteSummary && localSummary.savedAt > remoteSummary.savedAt) {
          cloudState.lastRevision = remoteRevision;
          cloudState.dirty = true;
          cloudSaveState(cloudState);
          await cloudSyncNow(true);
          return;
        }
        const adoptResult = await cloudAdoptCloudSaveDetailed({ alreadyCompared: true, reloadAfter: true });
        if (adoptResult === 'adopted' || adoptResult === 'no-save') return;
        cloudConflictPending = true;
        cloudSetStatus('conflict');
        void cloudResolveConflictAutomatically();
        return;
      }
      if (localChangedSinceSync) {
        cloudConflictPending = true;
        cloudSetStatus('conflict');
        void cloudResolveConflictAutomatically();
      } else {
        // 2026/12/14 修正(リリース前点検): 取り込み開始時点でガードを立て、
        // 起動直後に遊び始めても古い枝のセーブでサーバーを上書きしない。
        // 取り込み後は再読み込みしてメモリも取り込んだセーブにそろえる。
        cloudMarkServerAdoptPending(remoteRevision, localSave);
        const adoptResult = await cloudAdoptCloudSaveDetailed({ reloadAfter: true });
        if (adoptResult === 'adopted') {
          showToast('保存された続きを読み込みました。再読み込みします……');
          window.setTimeout(() => window.location.reload(), 800);
        } else if (adoptResult === 'cancelled') {
          // 進行度の確認でやめた場合は、競合の自動解決で日時・進み具合から決める
          cloudClearServerAdoptPending();
          cloudConflictPending = true;
          cloudSetStatus('conflict');
          void cloudResolveConflictAutomatically();
        } else if (adoptResult === 'failed' && !cloudState.transferred) {
          // ガードを保ったまま定期処理の検証で再試行する(無言で終わらせない)
          cloudSetStatus('adopt-pending');
        }
      }
      return;
    }
    if (cloudState.dirty) {
      await cloudSyncNow(true);
    } else {
      cloudSetStatus('synced');
    }
  } catch (err) {
    // 2026/12/14 追加(セーブ候補5): 起動時チェック未完了としてやり直す
    cloudStartupCheckPending = true;
    cloudSetStatus('offline');
  }
}

function cloudShowSetupDialog(isNewPlayer: boolean, dismissSetupOnCancel = false): void {
  // 2026/12/15 修正(セーブ夜間点検): 「あとで」を明示し、選んだら猶予期間は
  // 案内を繰り返さない。始める・コードで引き継ぐ・あとでの3択にする。
  // 2026/12/20 修正(監視係判断): 7日間抑制は起動時に出た案内を閉じた場合だけ。
  // 設定の「自動保存を始める」から自分で開いて閉じた場合は抑制しない
  // (引き継ぎ入力の「やめる」と同じ原則)。
  const modal = cloudBuildModal('セーブの自動保存');
  const desc = document.createElement('p');
  desc.textContent = isNewPlayer
    ? 'セーブの自動保存を 使いますか？端末を変えても、続きを引き継げます。別の端末で遊んでいた人は、引き継ぎコードで引き継げます。'
    : 'セーブの自動保存を 始めますか？この端末のセーブが自動で保存されます。別の端末のセーブを引き継ぐ場合は、コードで引き継いでください。';
  desc.style.cssText = 'font-size:14px;line-height:1.6;margin:0 0 12px;';
  modal.body.append(desc);
  modal.body.append(cloudModalButton('始める', () => {
    modal.remove();
    void cloudBootstrap(true);
  }));
  modal.body.append(cloudModalButton('コードで引き継ぐ', () => {
    modal.remove();
    cloudOpenRedeemDialog(dismissSetupOnCancel);
  }));
  const dismissSetup = () => {
    if (dismissSetupOnCancel) {
      cloudState.setupDismissedAt = Date.now();
      cloudState.bootstrapWanted = false;
      cloudSaveState(cloudState);
      cloudSetStatus('local');
    }
    modal.remove();
  };
  modal.body.append(cloudModalButton('あとで', dismissSetup));
  modal.setEscapeHandler(dismissSetup);
}

// メンテナンス画面。サーバーがメンテナンス中の間、ゲームに入れないようにする。
// 実際の停止はサーバー側（503）でも効くため、この画面は案内と操作ブロックを担う。
let cloudMaintenanceTimer: number | null = null;

function cloudShowMaintenance(message: string): void {
  const existing = document.getElementById('cloud-maintenance-message');
  if (existing) {
    // 既に表示中なら、運営メッセージの更新だけ反映する
    if (message) existing.textContent = message;
    return;
  }
  const overlay = document.createElement('div');
  overlay.id = 'cloud-maintenance-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(16,20,32,0.94);padding:20px;box-sizing:border-box;';
  const card = document.createElement('div');
  card.style.cssText = 'background:#232838;color:#f2ead8;border:2px solid var(--gold-soft);border-radius:16px;padding:28px 24px;max-width:440px;width:100%;text-align:center;box-shadow:0 12px 36px rgba(0,0,0,0.45);';
  const icon = document.createElement('div');
  icon.textContent = '🔧';
  icon.style.cssText = 'font-size:44px;line-height:1;margin-bottom:10px;';
  const title = document.createElement('div');
  title.textContent = 'メンテナンス中';
  title.style.cssText = 'font-size:24px;font-weight:bold;margin-bottom:6px;';
  const sub = document.createElement('div');
  sub.textContent = 'くうたびは、ただいまお休みしています';
  sub.style.cssText = 'font-size:14px;opacity:0.8;margin-bottom:16px;';
  const msgBox = document.createElement('div');
  msgBox.style.cssText = 'background:#2d3348;border-radius:10px;padding:12px 14px;margin-bottom:16px;';
  const msgLabel = document.createElement('div');
  msgLabel.textContent = '運営からのお知らせ';
  msgLabel.style.cssText = 'font-size:12px;color:#c9a86a;margin-bottom:4px;';
  const text = document.createElement('p');
  text.id = 'cloud-maintenance-message';
  text.textContent = message || 'ただいまメンテナンス中です。しばらくお待ちください。';
  text.style.cssText = 'font-size:15px;line-height:1.7;margin:0;';
  msgBox.append(msgLabel, text);
  const reassure = document.createElement('p');
  reassure.textContent = 'セーブデータは消えません。メンテナンスが終わると、この画面が自動でゲームに戻ります。';
  reassure.style.cssText = 'font-size:14px;line-height:1.7;margin:0 0 14px;';
  const status = document.createElement('p');
  status.id = 'cloud-maintenance-status';
  status.textContent = '終了を自動で確認しています……';
  status.style.cssText = 'font-size:13px;opacity:0.75;margin:0 0 16px;';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = '今すぐ再読み込み';
  btn.style.cssText = 'font-size:15px;padding:12px 26px;border:none;border-radius:10px;background:#e08a2e;color:#fff;cursor:pointer;min-height:48px;';
  btn.addEventListener('click', () => window.location.reload());
  card.append(icon, title, sub, msgBox, reassure, status, btn);
  overlay.append(card);
  document.body.append(overlay);
  cloudStartMaintenanceWatch();
}

/** メンテナンス終了を定期確認し、終わったら自動で再読み込みする。 */
function cloudStartMaintenanceWatch(): void {
  if (cloudMaintenanceTimer !== null) return;
  const check = async (): Promise<void> => {
    try {
      const res = await cloudApi('GET', '/api/v1/version');
      const statusEl = document.getElementById('cloud-maintenance-status');
      if (res.status === 200 && res.body && res.body.maintenanceEnabled === false) {
        if (statusEl) statusEl.textContent = 'メンテナンスが終わりました。再読み込みします……';
        try { window.location.reload(); } catch (err) { /* テスト環境など */ }
        return;
      }
      if (statusEl) {
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        const ss = String(now.getSeconds()).padStart(2, '0');
        statusEl.textContent = '終了を自動で確認しています……（最終確認 ' + hh + ':' + mm + ':' + ss + '）';
      }
    } catch (err) { /* 通信失敗時は次の確認で再試行 */ }
  };
  cloudMaintenanceTimer = window.setInterval(() => { void check(); }, 20000);
}

function cloudShowForceUpdate(updateMessage: string): void {
  if (typeof openConfirmDialog !== 'function') return;
  openConfirmDialog({
    id: 'cloud-save-force-update',
    message: `新しいバージョンが あります。\n${updateMessage || 'ページを再読み込みして、最新版で遊んでください。'}`,
    yesLabel: '再読み込み',
    noLabel: 'あとで',
    onYes: () => window.location.reload(),
    onNo: () => { cloudSetStatus('stopped'); },
  });
}

// 2026/12/09 追加(フェーズ5追加API): minClientVersion 未満の更新案内。
// 強制更新と違い、案内を閉じてもローカル保存で遊び続けられる(クラウド通信だけ止まる)。
function cloudShowUpdateGuidance(updateMessage: string): void {
  if (typeof openConfirmDialog !== 'function') return;
  const guidance = updateMessage
    ? `${updateMessage}\n`
    : '新しいバージョンが あります。ページを再読み込みして、最新版で遊んでください。\n';
  openConfirmDialog({
    id: 'cloud-save-update-guidance',
    message: `${guidance}セーブの自動保存は停止中です（この端末に保存されます）。`,
    yesLabel: '再読み込み',
    noLabel: 'あとで',
    onYes: () => window.location.reload(),
    onNo: () => { cloudSetStatus('stopped'); },
  });
}

function cloudCompareVersion(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

// ---- ダイアログ（コード表示・入力・表示名） ----

function cloudShowCodeDialog(code: string): void {
  const modal = cloudBuildModal('引き継ぎコード');
  const note = document.createElement('p');
  note.textContent = 'このコードは一度だけ表示されます。メモして、人に見せないでください。新しいコードを発行すると、このコードは使えなくなります。コードは180日間・1回だけ使えます。';
  const codeEl = document.createElement('div');
  codeEl.textContent = code;
  codeEl.style.cssText = 'font-size:28px;letter-spacing:2px;text-align:center;margin:14px 0;font-weight:bold;';
  const copyBtn = cloudModalButton('コピーする', () => {
    // 2026/12/14 修正(リリース前点検): コピーできていないのに「コピーしました」
    // と出すと、控えたつもりでコードを失う。結果を確認してから表示する。
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
      showToast('コピーできませんでした。コードを メモしてください');
      return;
    }
    navigator.clipboard.writeText(code).then(
      () => { showToast('コピーしました'); savedCheck.checked = true; syncClose(); },
      () => showToast('コピーできませんでした。コードを メモしてください'),
    );
  });
  // 2026/12/19 採点対応: コピーもメモもせず閉じてコードを失う事故への歯止め。
  // 「控えた」確認にチェックするまで「とじる」を押せない(コピー成功で自動チェック)。
  const savedLabel = document.createElement('label');
  savedLabel.style.cssText = 'display:flex;align-items:center;gap:10px;min-height:40px;margin-top:10px;cursor:pointer;';
  const savedCheck = document.createElement('input');
  savedCheck.type = 'checkbox';
  savedCheck.id = 'cloud-code-saved-check';
  savedCheck.style.cssText = 'width:22px;height:22px;flex:0 0 auto;';
  const savedText = document.createElement('span');
  savedText.textContent = 'コードをコピーした／メモした';
  savedLabel.append(savedCheck, savedText);
  const closeBtn = cloudModalButton('とじる', () => modal.remove());
  closeBtn.id = 'cloud-code-close';
  // Escapeでも「控えた」確認を飛ばして閉じられないようにする
  modal.setEscapeHandler(() => {
    if (savedCheck.checked) modal.remove();
    else showToast('コードをコピーした／メモしたにチェックしてから閉じてください');
  });
  const syncClose = () => { closeBtn.disabled = !savedCheck.checked; };
  savedCheck.addEventListener('change', syncClose);
  syncClose();
  modal.body.append(note, codeEl, copyBtn, savedLabel, closeBtn);
}

// 2026/12/19 採点対応: 引き継ぎの実習。説明を読むだけにせず、練習コードを
// 実際に手で入力して手順を一度体験できる形にする。本物の発行・確定は消費せず、
// 練習コードはサーバーへ送らない。済んだかどうかは端末内だけに覚え、
// 2回目以降は自動では出さない(設定のボタンからいつでも見直せる)。
const CLOUD_PRACTICE_CODE = 'RENS-HUU0-1234-5678';
const CLOUD_PRACTICE_SEEN_KEY = 'kuutabi-transfer-practice-seen';
function cloudPracticeSeen(): boolean {
  try { return localStorage.getItem(CLOUD_PRACTICE_SEEN_KEY) === '1'; } catch (err) { return false; }
}
function cloudMarkPracticeSeen(): void {
  try { localStorage.setItem(CLOUD_PRACTICE_SEEN_KEY, '1'); } catch (err) { /* noop */ }
}
function cloudOpenPracticeDialog(onDone: (() => void) | null): void {
  const modal = cloudBuildModal('引き継ぎの練習');
  modal.body.id = 'cloud-practice-dialog';
  const note = document.createElement('p');
  note.textContent = '練習です。本物のコードは発行されません。下の練習コードを、新しい端末で入力するつもりで打ってみてください。';
  const codeEl = document.createElement('div');
  codeEl.id = 'cloud-practice-code';
  codeEl.textContent = '練習コード：' + CLOUD_PRACTICE_CODE;
  codeEl.style.cssText = 'font-size:22px;letter-spacing:1px;text-align:center;margin:12px 0;font-weight:bold;';
  const input = document.createElement('input');
  input.type = 'text';
  input.id = 'cloud-practice-input';
  input.placeholder = 'XXXX-XXXX-XXXX-XXXX';
  input.autocomplete = 'off';
  input.autocapitalize = 'characters';
  input.setAttribute('autocorrect', 'off');
  input.spellcheck = false;
  input.style.cssText = 'width:100%;font-size:20px;padding:10px;text-align:center;box-sizing:border-box;';
  const result = document.createElement('p');
  result.id = 'cloud-practice-result';
  result.style.cssText = 'min-height:1.6em;margin:8px 0 0;';
  // 2026/12/20 全体バグ点検: 練習をせずに閉じただけで「済み」になり、
  // 初回発行時の実習が出なくなっていた。済みにするのは、入力できた
  // ときと、発行前に明示的に「とばす」を選んだときだけにする。
  let completed = false;
  const finish = (markSeen: boolean, proceed: boolean) => {
    if (markSeen) cloudMarkPracticeSeen();
    modal.remove();
    if (proceed && onDone) onDone();
  };
  const checkBtn = cloudModalButton('入力できたか確かめる', () => {
    if (cloudNormalizeTransferCode(input.value) === CLOUD_PRACTICE_CODE) {
      completed = true;
      result.textContent = 'できました。本物も同じ手順です。コードは180日間・1回だけ使えて、新しく発行すると前のコードは使えなくなります。人に見せないでください。';
      checkBtn.textContent = 'わかった';
      checkBtn.onclick = () => finish(true, true);
    } else {
      result.textContent = '練習コードと違います。ハイフンはあってもなくても大丈夫です。もう一度打ってみてください。';
    }
  });
  checkBtn.id = 'cloud-practice-check';
  const skipBtn = cloudModalButton(onDone ? '練習をとばす' : 'とじる',
    () => finish(onDone ? true : completed, true));
  skipBtn.id = 'cloud-practice-close';
  modal.setEscapeHandler(() => finish(completed, false));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); checkBtn.click(); }
  });
  modal.body.append(note, codeEl, input, result, checkBtn, skipBtn);
  input.focus();
}
function cloudMaybePracticeBeforeIssue(onProceed: () => void): void {
  if (cloudPracticeSeen()) { onProceed(); return; }
  cloudOpenPracticeDialog(onProceed);
}

function cloudOpenRedeemDialog(dismissSetupOnCancel = false, allowBusy = false): void {
  // 周BL: 復元・発行・削除の最中に引き継ぎを重ねない
  // (confirm期限切れの再入力だけは直前の失敗の続きなので通す)
  if (!allowBusy && cloudGuardSaveOperation()) return;
  const modal = cloudBuildModal('引き継ぎコードで引き継ぐ');
  const note = document.createElement('p');
  note.textContent = '別の端末で発行した引き継ぎコード（16文字）を入力してください。引き継ぐと、この端末のセーブは保存された続きに置き換わります（今の続きは「もうひとつの続き」として残り、設定の「セーブ」から戻せます）。';
  const input = document.createElement('input');
  input.type = 'text';
  input.placeholder = 'XXXX-XXXX-XXXX-XXXX';
  input.autocomplete = 'off';
  // 2026/12/19 厳し目評価: スマホで小文字・自動修正に邪魔されない入力にする
  input.autocapitalize = 'characters';
  input.setAttribute('autocorrect', 'off');
  input.spellcheck = false;
  input.style.cssText = 'width:100%;font-size:20px;padding:10px;text-align:center;box-sizing:border-box;';
  const okBtn = cloudModalButton('引き継ぐ', () => {
    const code = input.value.trim();
    if (!code) { showToast('引き継ぎコードを 入力してください'); return; }
    modal.remove();
    // 2026/12/09 追加: 通信待ちの間「引き継ぎ中…」を表示する。成功時は再読み込みまで表示を続け、失敗時だけ消す。
    if (typeof (window as any).showLoadingOverlay === 'function') (window as any).showLoadingOverlay('引き継ぎ中……');
    void cloudRedeem(code).then((ok) => {
      if (ok) {
        showToast('引き継ぎました。再読み込みします……');
        window.setTimeout(() => window.location.reload(), 800);
      } else if (typeof (window as any).hideLoadingOverlay === 'function') {
        (window as any).hideLoadingOverlay();
      }
    }).catch(() => {
      if (typeof (window as any).hideLoadingOverlay === 'function') (window as any).hideLoadingOverlay();
    });
  });
  const cancelBtn = cloudModalButton('やめる', () => {
    // 2026/12/20 監視係判断: 初期設定案内から開いた場合だけ7日間抑制する。
    // 設定などから自分で開いて閉じただけでは、案内を消さない。
    if (dismissSetupOnCancel) {
      cloudState.setupDismissedAt = Date.now();
      cloudSaveState(cloudState);
    }
    modal.remove();
  });
  modal.setEscapeHandler(() => cancelBtn.click());
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); okBtn.click(); }
  });
  modal.body.append(note, input, okBtn, cancelBtn);
  input.focus();
}

function cloudOpenDisplayNameDialog(current: string): void {
  const modal = cloudBuildModal('表示名');
  const note = document.createElement('p');
  note.textContent = 'オンラインで表示される名前です（1〜12文字、文字と数字のみ）。';
  const input = document.createElement('input');
  input.type = 'text';
  input.value = current || '';
  input.maxLength = 12;
  input.autocomplete = 'off';
  input.style.cssText = 'width:100%;font-size:18px;padding:10px;box-sizing:border-box;';
  // 2026/12/20 夜のバグ点検: 保存待ちの間に連打すると保存が複数回
  // 飛んでいた。保存中はボタンと入力を止める。
  let saving = false;
  const cancelBtn = cloudModalButton('やめる', () => modal.remove());
  const okBtn = cloudModalButton('保存する', () => {
    if (saving) return;
    saving = true;
    okBtn.disabled = true;
    cancelBtn.disabled = true;
    input.disabled = true;
    void cloudSaveDisplayName(input.value.trim()).then((result) => {
      if (result === 'saved') { modal.remove(); return; }
      saving = false;
      okBtn.disabled = false;
      cancelBtn.disabled = false;
      input.disabled = false;
    });
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); okBtn.click(); }
  });
  modal.body.append(note, input, okBtn, cancelBtn);
  input.focus();
}

// 2026/12/25 修正(周AC点検): 失敗の内訳を返す。通信・サーバー側の失敗まで
// 「その名前は使えません」と出すと、正しい名前を変えさせてしまう。
// また保留中の表示名は、名前自体が弾かれたときだけ捨てる(通信失敗で
// 決めた名前が黙って消えていた)。
type CloudDisplayNameResult = 'saved' | 'invalid' | 'failed';
async function cloudSaveDisplayName(name: string): Promise<CloudDisplayNameResult> {
  if (!name) { showToast('名前を入れてね'); return 'invalid'; }
  // キャラ選択画面と同じ判定を先に通す(記号入りを送って弾かれる前に知らせる)
  const length = [...name].length;
  if (length > 12 || !/^[\p{L}\p{N} ]+$/u.test(name)) {
    showToast('その名前は 使えません（1〜12文字、文字と数字のみ）');
    return 'invalid';
  }
  if (!cloudState.deviceId) return 'failed';
  // 2026/12/26 修正(周CL点検): 送信中に削除・引き継ぎで端末が変わったら、
  // 旧端末へ保存できた名前を今の端末の表示名として残さない。
  const nameDeviceId = cloudState.deviceId;
  try {
    const result = await cloudApi('PUT', '/api/v1/players/me/display-name', { displayName: name }, nameDeviceId);
    if (cloudState.deviceId !== nameDeviceId) return 'failed';
    if (result.status === 200) {
      cloudState.displayName = name;
      if (cloudState.pendingDisplayName === name) cloudState.pendingDisplayName = '';
      cloudSaveState(cloudState);
      showToast('表示名を 保存しました');
      cloudRenderSettings();
      return 'saved';
    }
    if (result.status === 400 || result.status === 422) {
      showToast('その名前は 使えません（1〜12文字、文字と数字のみ）');
      return 'invalid';
    }
    if (result.status === 429) {
      showToast('試行回数が 多すぎます。少し待ってから 試してください');
      return 'failed';
    }
    showToast('いま表示名を 保存できません。少し待ってから、もう一度 試してください');
    return 'failed';
  } catch (err) {
    showToast('通信に 失敗しました');
    return 'failed';
  }
}

// 2026/12/09 追加: キャラ選択画面などから表示名を受け取る公開口。
// サーバー登録済みなら即保存、未登録なら保留して登録完了時に送る。
function cloudSetDisplayNamePublic(name: string): void {
  const trimmed = (name || '').trim();
  if (!trimmed) return;
  if (cloudState.deviceId) {
    void cloudSaveDisplayName(trimmed);
    return;
  }
  cloudState.pendingDisplayName = trimmed;
  cloudSaveState(cloudState);
}

async function cloudApplyPendingDisplayName(): Promise<void> {
  const name = cloudState.pendingDisplayName;
  if (!name || !cloudState.deviceId) return;
  const result = await cloudSaveDisplayName(name);
  if (result === 'invalid') {
    // サーバーに弾かれた名前(禁止語など)は保留を捨てる。設定から直せる。
    // 通信失敗のときは保留を残し、次回に送り直す。
    cloudState.pendingDisplayName = '';
    cloudSaveState(cloudState);
  }
}

/* ---------------------------------------------------------
   前の続きに戻す入口 (2026/12/20 追加)
   自動保存のたびに残る前の続きの一覧から選んで戻せる。
   - 一覧は日時と残し方だけが出る(中身の要約は出ない)ため、
     「残した日時」として正直に出し、専門用語は使わない。
   - 戻す前に未保存分を保存し終える。今の続きは戻すときに
     自動で残るうえ、この端末の控え(もうひとつの続き)にも
     残るので、あとからまた戻せる。
   - 戻した続きは新しい版として保存され、この端末も同じ版を
     読み込んでから再読み込みする。取り込みガードが解けるまで
     同期は止まるため、次回同期で前の続きに置き換わらない。
   - 戻す通信の結果が分からないときは、取り込み待ちにして
     同期を止めたまま読み込み直す(古い続きで上書きしない)。
--------------------------------------------------------- */
interface CloudGeneration {
  generationId: string;
  revision: number;
  kind: string;
  createdAt: string;
  checksum: string;
}

let cloudGenerationsInFlight = false;
let cloudGenerationsToken = 0;
// 2026/12/20 修正(セーブ夜間点検): 復元実行中は一覧読み込みとは別の印で
// 守る。同じ印だと、復元の前半(保存・確認中)に一覧を再度開けて印が
// 競合し、復元の終了で一覧側の印まで消えていた。
let cloudGenerationRestoreInFlight = false;

function cloudGenerationKindLabel(kind: string): string {
  if (kind === 'conflict_local') return '別の続きが選ばれたときの控え';
  if (kind === 'pre_restore') return '前に戻したときの続き';
  if (kind === 'pre_recovery_local') return '引き継ぎのときに残した続き';
  if (kind === 'transfer') return '引き継ぎのときに残した続き';
  return '自動で残した前の続き';
}

function cloudFormatGenerationTime(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '日時不明';
  const d = new Date(t);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function cloudGenerationsGuardMessage(): string | null {
  // 周BL: 引き継ぎ・発行・削除の最中に一覧/復元を重ねない
  if (cloudSaveOperationBusy()) return 'セーブの処理中です。終わってから、もう一度試してください';
  if (cloudCommStopped) return '自動保存は止まっています。ページを再読み込みして、最新版で試してください';
  if (!cloudState.deviceId) return '自動保存はまだ始まっていません。「自動保存を始める」を押してください';
  if (cloudState.transferred) return 'この端末のセーブは 別の端末へ 引き継ぎ済みです。この端末では前の続きに戻せません';
  if (cloudState.redeemAdoptPending) return '保存された続きの読み込みが 終わってから 試してください';
  if (cloudState.serverAdoptPending) return 'セーブの読み込みが 終わってから 試してください';
  if (cloudConflictPending) return '続きの確認が 終わってから 試してください';
  return null;
}

async function cloudOpenGenerationsDialog(): Promise<void> {
  if (cloudGenerationRestoreInFlight) { showToast('前の続きに戻しています。少し待ってから、もう一度試してください'); return; }
  const guard = cloudGenerationsGuardMessage();
  if (guard) { showToast(guard); return; }
  // 2026/12/20 全体バグ点検: 読み込み中に閉じてすぐ開き直すと、
  // 読み込み中フラグで無言で何も出なかった。ダイアログが閉じている
  // 場合は開き直せるようにし、古い読み込みの終了で新しい方を
  // 終わったことにしないよう世代番号で見分ける。
  if (cloudGenerationsInFlight && document.getElementById('cloud-generations-dialog')) return;
  cloudGenerationsInFlight = true;
  // 2026/12/26 修正(周CL点検): 読み込み中に端末が変わっていたら、旧端末向け
  // 応答を反映しない(401 device_transferred で新しい端末へ「引き継ぎ済み」
  // を立てて同期を止めていた)。
  const generationsDeviceId = cloudState.deviceId;
  const token = ++cloudGenerationsToken;
  const modal = cloudBuildModal('前の続きに戻す');
  modal.body.id = 'cloud-generations-dialog';
  const note = document.createElement('p');
  note.textContent = '自動で残した前の続きです。戻すと今の続きも残ります。';
  note.style.cssText = 'margin:0 0 4px;';
  const listEl = document.createElement('div');
  listEl.id = 'cloud-generations-list';
  listEl.textContent = '読み込み中……';
  const closeBtn = cloudModalButton('とじる', () => modal.remove());
  closeBtn.id = 'cloud-generations-close';
  // 2026/12/20 夜のバグ点検: 740x300では一覧4件で「とじる」が画面外に
  // 切れていた。下に貼り付けて常に見える形にする。
  closeBtn.style.position = 'sticky';
  closeBtn.style.bottom = '0';
  modal.body.append(note, listEl, closeBtn);
  try {
    // 未保存分があると今の続きが残らないまま戻してしまうため、先に保存し終える
    if (cloudState.dirty) await cloudSyncNow(true);
    if (cloudState.deviceId !== generationsDeviceId) return;
    if (cloudState.dirty) {
      listEl.textContent = '今の続きをまだ保存できていません。通信を確認して、もう一度試してください。';
      return;
    }
    const current = await cloudApi('GET', '/api/v1/saves/me', undefined, generationsDeviceId);
    if (cloudState.deviceId !== generationsDeviceId) return;
    if (cloudHandleDeviceGone(current)) { modal.remove(); return; }
    if (current.status === 404) {
      listEl.textContent = '戻せる前の続きはまだありません。遊んで保存されると、自動で残ります。';
      return;
    }
    if (current.status !== 200) {
      listEl.textContent = '前の続きを読み込めませんでした。少し待ってから、もう一度試してください。';
      return;
    }
    const currentRevision = Number(current.body.revision) || 0;
    const currentChecksum = typeof current.body.checksum === 'string' ? current.body.checksum : '';
    const result = await cloudApi('GET', '/api/v1/saves/me/generations', undefined, generationsDeviceId);
    if (cloudState.deviceId !== generationsDeviceId) return;
    if (cloudHandleDeviceGone(result)) { modal.remove(); return; }
    if (result.status !== 200 || !result.body || !Array.isArray(result.body.generations)) {
      listEl.textContent = result.status === 429
        ? '試行回数が多すぎます。少し待ってから試してください。'
        : '前の続きを読み込めませんでした。少し待ってから、もう一度試してください。';
      return;
    }
    const generations = (result.body.generations as any[])
      .filter((g) => g && typeof g.generationId === 'string' && g.generationId)
      .slice(0, 4) as CloudGeneration[];
    listEl.textContent = '';
    if (!generations.length) {
      listEl.textContent = '戻せる前の続きはまだありません。遊んで保存されると、自動で残ります。';
      return;
    }
    for (const gen of generations) {
      const sameAsCurrent = !!currentChecksum && gen.checksum === currentChecksum;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn cloud-generation-btn';
      btn.dataset.generationId = gen.generationId;
      btn.style.cssText = 'display:block;width:100%;margin-top:4px;min-height:40px;padding:4px 10px;text-align:left;';
      const when = document.createElement('span');
      when.textContent = `${cloudFormatGenerationTime(gen.createdAt)}に残した続き`;
      const kind = document.createElement('small');
      kind.style.cssText = 'display:block;font-weight:normal;opacity:.85;font-size:12px;line-height:1.25;';
      kind.textContent = sameAsCurrent ? '今の続きと同じです' : cloudGenerationKindLabel(gen.kind);
      btn.append(when, kind);
      btn.disabled = sameAsCurrent;
      btn.addEventListener('click', () => {
        modal.remove();
        cloudConfirmRestoreGeneration(gen, currentRevision);
      });
      listEl.append(btn);
    }
  } catch (err) {
    listEl.textContent = '通信に失敗しました。少し待ってから、もう一度試してください。';
  } finally {
    if (token === cloudGenerationsToken) cloudGenerationsInFlight = false;
  }
}

function cloudConfirmRestoreGeneration(gen: CloudGeneration, baseRevision: number): void {
  const run = () => { void cloudRestoreGeneration(gen, baseRevision); };
  if (typeof openConfirmDialog !== 'function') { run(); return; }
  const opened = openConfirmDialog({
    id: 'cloud-restore-generation',
    message: `${cloudFormatGenerationTime(gen.createdAt)}に残した続きに戻しますか？\n今の続きも残るので、あとからまた戻せます。`,
    yesLabel: '戻す',
    noLabel: 'やめる',
    initialFocus: 'no',
    keyboardFollowsFocus: true, // 取り返しのつかない確認は「やめる」側を初期選択にする
    onYes: run,
    onNo: () => { /* やめる */ },
  });
  if (!opened) showToast('少し待ってから、もう一度押してね');
}

async function cloudRestoreGeneration(gen: CloudGeneration, baseRevision: number): Promise<void> {
  if (cloudGenerationRestoreInFlight) return;
  const guard = cloudGenerationsGuardMessage();
  if (guard) { showToast(guard); return; }
  cloudGenerationRestoreInFlight = true;
  try {
    // 一覧を見ている間に進んだ分も、今の続きとして残してから戻す
    if (cloudState.dirty) {
      await cloudSyncNow(true);
      if (cloudState.dirty) {
        showToast('今の続きをまだ保存できていないため、戻しませんでした。通信を確認して、もう一度試してください');
        return;
      }
      const current = await cloudApi('GET', '/api/v1/saves/me', undefined, cloudState.deviceId);
      if (current.status === 200) {
        baseRevision = Number(current.body.revision) || baseRevision;
        if (gen.checksum && current.body.checksum === gen.checksum) {
          showToast('その続きは今の続きと同じです');
          return;
        }
      }
    }
    // 戻す通信のあとは、読み込みが終わるまで同期を止める。結果が
    // 分からないまま古い続きを送ると、戻した続きを上書きしてしまうため。
    cloudState.redeemAdoptPending = true;
    cloudSaveState(cloudState);
    let result: CloudApiResult;
    try {
      result = await cloudApi('POST', `/api/v1/saves/me/generations/${encodeURIComponent(gen.generationId)}/restore`,
        { baseRevision }, cloudState.deviceId);
    } catch (err) {
      result = { status: 0, body: null };
    }
    if (result.status === 200) {
      const newRevision = Number(result.body && result.body.revision) || 0;
      const adopted = await cloudAdoptCloudSaveDetailed({
        alreadyCompared: true, reloadAfter: true,
        expectedRevision: newRevision > 0 ? newRevision : null,
      });
      if (adopted === 'adopted') {
        showToast('前の続きに戻しました。再読み込みします……');
        window.setTimeout(() => window.location.reload(), 800);
      } else {
        // 戻すこと自体は終わっている。取り込み待ちのまま再試行できるようにする
        showToast('前の続きに戻しましたが、読み込みが終わっていません。もう一度読み込んでください');
        cloudShowRedeemAdoptRetryDialog();
      }
      return;
    }
    if (cloudHandleDeviceGone(result)) {
      cloudState.redeemAdoptPending = false;
      cloudSaveState(cloudState);
      return;
    }
    const code = cloudErrorCode(result);
    if (result.status === 409 || code === 'revision_conflict') {
      cloudState.redeemAdoptPending = false;
      cloudSaveState(cloudState);
      showToast('続きが新しくなったため、もう一度選んでください');
      cloudGenerationRestoreInFlight = false;
      void cloudOpenGenerationsDialog();
      return;
    }
    if (result.status === 404 || code === 'generation_not_found') {
      cloudState.redeemAdoptPending = false;
      cloudSaveState(cloudState);
      showToast('その続きはもう残っていません。もう一度選んでください');
      cloudGenerationRestoreInFlight = false;
      void cloudOpenGenerationsDialog();
      return;
    }
    if (result.status === 429) {
      cloudState.redeemAdoptPending = false;
      cloudSaveState(cloudState);
      showToast('試行回数が多すぎます。少し待ってから試してください');
      return;
    }
    if (result.status >= 400 && result.status < 500) {
      cloudState.redeemAdoptPending = false;
      cloudSaveState(cloudState);
      showToast('前の続きに戻せませんでした。少し待ってから、もう一度試してください');
      return;
    }
    // 通信不明・一時エラー: 戻せたかどうか分からないので、同期を止めた
    // まま保存された続きを読み込み直す。読み込めればそれが今の続きになる。
    const adopted = await cloudAdoptCloudSaveDetailed({ alreadyCompared: true, reloadAfter: true });
    if (adopted === 'adopted') {
      showToast('保存された続きを読み込みました。再読み込みします……');
      window.setTimeout(() => window.location.reload(), 800);
    } else {
      showToast('戻せたか確認できませんでした。もう一度読み込んでください');
      cloudShowRedeemAdoptRetryDialog();
    }
  } catch (err) {
    // 2026/12/20 修正(セーブ点検): 保存・取得の例外で無言のまま終わらせない。
    // 取り込み待ちに入っている場合は同期を止めたまま再試行できる形にする。
    if (cloudState.redeemAdoptPending) {
      showToast('前の続きに戻しましたが、読み込みが終わっていません。もう一度読み込んでください');
      cloudShowRedeemAdoptRetryDialog();
    } else {
      showToast('前の続きに戻せませんでした。通信を確認して、もう一度試してください');
    }
  } finally {
    cloudGenerationRestoreInFlight = false;
    cloudRenderSettings();
  }
}

interface CloudModalHandle {
  body: HTMLElement;
  remove: () => void;
  setEscapeHandler: (fn: (() => void) | null) => void;
}
function cloudBuildModal(title: string): CloudModalHandle {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay cloud-dialog-overlay';
  overlay.style.display = 'flex';
  // 2026/12/20 残件修正: 設定モーダル(z-modal+1)から開く練習・発行・引き継ぎ・
  // 前の続きの一覧のダイアログが設定の下に隠れていたため、設定より上に出す
  overlay.style.zIndex = 'calc(var(--z-modal) + 2)';
  const box = document.createElement('div');
  box.className = 'modal-box tag-panel';
  // 2026/12/20 残件修正: スマホ横持ち740x360で練習ダイアログの下部ボタンが
  // 画面外に切れていたため、箱の高さを画面内に収めて中をスクロール可能にする
  box.style.maxHeight = 'calc(100dvh - 16px)';
  box.style.overflowY = 'auto';
  const heading = document.createElement('h2');
  heading.textContent = title;
  const body = document.createElement('div');
  box.append(heading, body);
  overlay.append(box);
  document.body.append(overlay);
  // 2026/12/20 全体バグ点検: このダイアログが開いている間、Escapeで
  // 後ろの設定画面だけが閉じたり、Tabで後ろのタイトルボタンへ
  // フォーカスが抜けて押せてしまった。Escapeは一番手前のこの
  // ダイアログだけに効かせ(閉じ方は各ダイアログが指定できる)、
  // Tabはダイアログの中で循環させる。閉じたら元の場所へ戻す。
  const previouslyFocused = document.activeElement as HTMLElement | null;
  let escapeHandler: (() => void) | null = null;
  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    window.removeEventListener('keydown', onKeydown, true);
    overlay.remove();
    if (previouslyFocused && previouslyFocused !== document.body
      && document.contains(previouslyFocused)
      && typeof previouslyFocused.focus === 'function') {
      previouslyFocused.focus();
    }
  };
  const onKeydown = (event: KeyboardEvent) => {
    if (removed) return;
    // 確認ダイアログが手前にあるときはそちらのキー操作を優先する
    if ((window as any).confirmDialogOpen) return;
    const overlays = document.querySelectorAll('body > .cloud-dialog-overlay');
    if (overlays[overlays.length - 1] !== overlay) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (escapeHandler) escapeHandler();
      else remove();
      return;
    }
    if (event.key === 'Tab') {
      const focusables = [...box.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), summary, [tabindex]:not([tabindex="-1"])')]
        .filter((el) => el.getClientRects().length > 0 || el === document.activeElement);
      if (!focusables.length) return;
      const idx = focusables.indexOf(document.activeElement as HTMLElement);
      event.preventDefault();
      event.stopPropagation();
      const next = event.shiftKey
        ? focusables[idx <= 0 ? focusables.length - 1 : idx - 1]
        : focusables[idx < 0 || idx === focusables.length - 1 ? 0 : idx + 1];
      if (next) next.focus();
    }
  };
  window.addEventListener('keydown', onKeydown, true);
  return { body, remove, setEscapeHandler: (fn) => { escapeHandler = fn; } };
}

function cloudModalButton(label: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn';
  btn.textContent = label;
  btn.style.cssText = 'display:block;width:100%;margin-top:10px;';
  btn.addEventListener('click', onClick);
  return btn;
}

// ---- 設定画面とタイトル表示 ----

function cloudEnsureTitleStatus(): void {
  const title = document.getElementById('title-screen');
  if (!title || document.getElementById('cloud-title-status')) return;
  const el = document.createElement('div');
  el.id = 'cloud-title-status';
  el.setAttribute('role', 'status');
  el.style.cssText = 'position:absolute;left:50%;transform:translateX(-50%);bottom:44px;font-size:12px;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.5);';
  el.textContent = 'セーブ：' + cloudStatusText();
  title.append(el);
}

function cloudRenderSettings(): void {
  const host = document.getElementById('cloud-settings-section');
  if (!host) return;
  const statusEl = document.getElementById('cloud-settings-status');
  if (statusEl) statusEl.textContent = 'セーブ：' + cloudStatusText();
  // 2026/12/09 追加: 未設定のときだけ「自動保存を始める」を出す(引き継ぎ済みでは出さない)
  const startBtn = document.getElementById('btn-cloud-start');
  if (startBtn) startBtn.style.display = (!cloudState.deviceId && !cloudState.transferred) ? '' : 'none';
  // 2026/12/15 追加(セーブ夜間点検): 取り込み待ちのときだけ、設定からも
  // 「この端末の続きで保存する」出口を出す。
  const keepLocalBtn = document.getElementById('btn-cloud-keep-local');
  if (keepLocalBtn) {
    keepLocalBtn.style.display = (cloudState.redeemAdoptPending && cloudState.deviceId && !cloudState.transferred) ? '' : 'none';
  }
  // 2026/12/15 修正(セーブ夜間点検): 状態表示のたびにプロフィールGETを飛ばさない。
  // 表示名は控えを表示し、取得は設定画面を開いたとき(cloudRefreshDisplayName)だけにする。
  const nameEl = document.getElementById('cloud-display-name');
  if (nameEl) {
    // 保留中(送信待ち)の表示名も、決めた名前として出す
    const shownName = cloudState.displayName || cloudState.pendingDisplayName;
    nameEl.textContent = cloudState.deviceId
      ? (shownName ? `表示名：${shownName}` : '表示名：たびびと（既定）')
      : (shownName ? `表示名：${shownName}` : '表示名：まだ決めていません');
  }
}

/** 設定画面を開いたときだけ表示名を取得する。 */
function cloudRefreshDisplayName(): void {
  const nameEl = document.getElementById('cloud-display-name');
  if (!nameEl || !cloudState.deviceId || cloudCommStopped) return;
  const refreshDeviceId = cloudState.deviceId;
  void cloudApi('GET', '/api/v1/players/me', undefined, refreshDeviceId).then((result) => {
    // 周CL: 取得中に端末が変わっていたら旧端末の表示名を反映しない
    if (cloudState.deviceId !== refreshDeviceId) return;
    if (result.status === 200) {
      cloudState.displayName = result.body.displayName || '';
      cloudSaveState(cloudState);
      // 2026/12/26修正(周DN点検): サーバー側が空でも、送信待ちの表示名は
      // 決めた名前として出し続ける(既定名へ戻ったように見せない)。
      const shownName = result.body.displayName || cloudState.pendingDisplayName;
      nameEl.textContent = shownName ? `表示名：${shownName}` : '表示名：たびびと（既定）';
    }
  }).catch(() => { /* noop */ });
}

let cloudSettingsWired = false;
function cloudWireSettingsButtons(): void {
  // 設定を開くたびに呼ばれても配線は1回だけ(タイトルの設定アイコンから
  // 直接開いた場合も発行・練習ボタンが効くようにするため)
  if (cloudSettingsWired) return;
  cloudSettingsWired = true;
  const startBtn = document.getElementById('btn-cloud-start');
  if (startBtn) startBtn.addEventListener('click', () => {
    // 周CL: 登録/確定の再開など処理中に設定案内を重ねて開かない
    if (cloudGuardSaveOperation()) return;
    if (cloudState.deviceId || cloudState.transferred) return;
    cloudShowSetupDialog(!cloudLocalSaveData());
  });
  const keepLocalBtn = document.getElementById('btn-cloud-keep-local');
  if (keepLocalBtn) keepLocalBtn.addEventListener('click', () => {
    if (cloudGuardSaveOperation()) return;
    void cloudKeepLocalSave();
  });
  const syncBtn = document.getElementById('btn-cloud-sync-now');
  if (syncBtn) syncBtn.addEventListener('click', () => {
    if (cloudGuardSaveOperation()) return;
    // 2026/12/15 修正(セーブ夜間点検): 通信停止中に押しても無反応だったため理由を出す
    if (cloudCommStopped) {
      showToast('自動保存は止まっています。ページを再読み込みして、最新版で試してください');
      return;
    }
    // 2026/12/14 修正(セーブ候補8): 引き継ぎ済み端末では同期が止まっており、
    // 押しても無言だった。理由と、この端末では保存されないことを伝える
    if (cloudState.transferred) {
      showToast('この端末のセーブは 別の端末へ 引き継ぎ済みです。この端末では自動保存されません');
      return;
    }
    if (!cloudState.deviceId) { void cloudBootstrap(true); return; }
    cloudRetryAt = 0;
    // 引き継ぎの取り込み待ちでは、「今すぐ保存」で取り込みを再試行する
    if (cloudState.redeemAdoptPending) { void cloudRetryRedeemAdopt(); return; }
    // 取り込みガード中は、「今すぐ保存」で一致の検証を進める
    if (cloudState.serverAdoptPending) { void cloudVerifyServerAdopt(); return; }
    // 競合状態では、同期ではなく自動解決を手動で再試行する
    // (同期は競合中は止まるため、押しても何も起きない形をなくす)
    if (cloudConflictPending) { void cloudResolveConflictAutomatically(true); return; }
    void cloudSyncNow(true);
  });
  const issueBtn = document.getElementById('btn-cloud-issue-code');
  if (issueBtn) issueBtn.addEventListener('click', () => {
    if (cloudGuardSaveOperation()) return;
    if (!cloudState.deviceId) { showToast('「自動保存を始める」から始めてください'); return; }
    // 周BL: セーブが無いときは練習・確認まで進めず理由を出す
    if (!cloudLocalSaveData()) { showToast('まだセーブがありません。遊んで保存されてから発行してください'); return; }
    cloudMaybePracticeBeforeIssue(() => cloudPromptIssueCode('引き継ぎコードを発行しますか？'));
  });
  const redeemBtn = document.getElementById('btn-cloud-redeem');
  if (redeemBtn) redeemBtn.addEventListener('click', () => {
    if (cloudGuardSaveOperation()) return;
    cloudOpenRedeemDialog();
  });
  const practiceBtn = document.getElementById('btn-cloud-practice');
  if (practiceBtn) practiceBtn.addEventListener('click', () => {
    if (cloudGuardSaveOperation()) return;
    cloudOpenPracticeDialog(null);
  });
  const generationsBtn = document.getElementById('btn-cloud-generations');
  if (generationsBtn) generationsBtn.addEventListener('click', () => { void cloudOpenGenerationsDialog(); });
  const nameBtn = document.getElementById('btn-cloud-display-name');
  let displayNameOpening = false;
  if (nameBtn) nameBtn.addEventListener('click', () => {
    if (cloudGuardSaveOperation()) return;
    if (!cloudState.deviceId) { showToast('「自動保存を始める」から始めてください'); return; }
    // 取得待ちの間に連打すると表示名ダイアログが重なって開いていた
    if (displayNameOpening) return;
    displayNameOpening = true;
    void cloudApi('GET', '/api/v1/players/me', undefined, cloudState.deviceId).then((result) => {
      // 2026/12/25 修正(周AC点検): 取得に失敗したとき空欄で開くと、今の
      // 表示名が無いように見えて上書きしてしまう。端末の控えを出す。
      // 2026/12/26修正(周DN点検): 送信待ちの表示名も控えとして出す。
      cloudOpenDisplayNameDialog(result.status === 200
        ? (result.body.displayName || cloudState.pendingDisplayName || '')
        : (cloudState.displayName || cloudState.pendingDisplayName || ''));
    }).catch(() => cloudOpenDisplayNameDialog(cloudState.displayName || cloudState.pendingDisplayName || '')).finally(() => { displayNameOpening = false; });
  });
  const deleteBtn = document.getElementById('btn-cloud-delete');
  if (deleteBtn) deleteBtn.addEventListener('click', () => {
    if (cloudGuardSaveOperation()) return;
    if (!cloudState.deviceId) { showToast('自動保存はまだ始まっていません。「自動保存を始める」を押してください'); return; }
    if (typeof openConfirmDialog !== 'function') return;
    openConfirmDialog({
      id: 'cloud-save-delete',
      message: '保存されたセーブとアカウント情報を すべて削除します。\nこの端末のセーブは残りますが、削除した続きは取り戻せなくなります。\n本当に削除しますか？',
      yesLabel: '削除する',
      noLabel: 'やめる',
      initialFocus: 'no',
      keyboardFollowsFocus: true, // 2026/12/10 誤タップ点検: 取り返しのつかない確認は「やめる」側を初期選択にし、決定キーもフォーカス側を実行する
      onYes: () => { void cloudDeleteAccount(); },
      onNo: () => { /* やめる */ },
    });
  });
}

async function cloudDeleteAccount(): Promise<void> {
  if (cloudDeleteInFlight) return;
  // 周BL: 引き継ぎ・復元・発行の最中に削除を重ねない
  if (cloudSaveOperationBusy()) { cloudGuardSaveOperation(); return; }
  if (!cloudState.deviceId) return;
  cloudDeleteInFlight = true;
  try {
    const result = await cloudApi('DELETE', '/api/v1/players/me', { confirm: true }, cloudState.deviceId);
    if (result.status === 200) {
      cloudState = {
        deviceId: null, playerId: null, lastRevision: 0, lastSyncAt: 0,
        dirty: false, pending: null, transferred: false,
        codePromptedFirstSave: false, codePromptedProgress: false, setupDismissedAt: Date.now(),
        displayName: '', pendingDisplayName: '', redeemAdoptPending: false,
        serverAdoptPending: false, serverAdoptRevision: 0, serverAdoptStaleHash: '', serverAdoptSaveHash: '', bootstrapWanted: false,
      };
      cloudSaveState(cloudState);
      cloudClearConflictRestorePending();
      // 2026/12/26 修正(周CL点検): 削除前の競合待ち・同期済み控え・恒久失敗
      // 控えを残すと、再登録後の同期が競合待ちで止まったり、同じ内容の
      // セーブが「同期済み」扱いで送られなかったりしていた。
      cloudConflictPending = false;
      cloudLastSyncedSaveData = null;
      cloudPermanentFailSaveData = null;
      cloudSetStatus('local');
      cloudRenderSettings();
      showToast('保存されたデータを 削除しました');
    } else {
      showToast('削除できませんでした');
    }
  } catch (err) {
    showToast('通信に 失敗しました');
  } finally {
    cloudDeleteInFlight = false;
  }
}

// ---- エラー自動収集 ----

let cloudErrorReportCount = 0;
let cloudLastErrorReportAt = 0;

function cloudInstallErrorReporting(): void {
  const report = (message: string, stack: string) => {
    const now = Date.now();
    if (cloudErrorReportCount >= 5 || now - cloudLastErrorReportAt < 60_000) return;
    cloudErrorReportCount++;
    cloudLastErrorReportAt = now;
    void cloudApi('POST', '/api/v1/error-reports', {
      message: String(message || '').slice(0, 500),
      stack: String(stack || '').slice(0, 4000),
      clientVersion: CLOUD_CLIENT_VERSION,
      page: location.pathname,
    }).catch(() => { /* noop */ });
  };
  window.addEventListener('error', (event) => {
    report(event.message || 'error', (event.error && event.error.stack) || '');
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason: any = event.reason;
    report(reason && reason.message ? reason.message : String(reason), reason && reason.stack ? reason.stack : '');
  });
}

window.CloudSave = {
  init: cloudInit,
  onLocalSave: cloudOnLocalSave,
  onLocalSaveDeleted: cloudOnLocalSaveDeleted,
  onLocalSaveReplaced: cloudOnLocalSaveReplaced,
  syncNow: () => cloudSyncNow(true),
  // 2026/12/11 追加(実機報告対策): 実質差判定のテスト用公開
  savesSubstantivelyEqual: cloudSavesSubstantivelyEqual,
  // 2026/12/17 追加(実機報告対策): 要約一致判定のテスト用公開
  summarizeSave: cloudSummarizeSave,
  saveSummariesMatchExceptTime: cloudSaveSummariesMatchExceptTime,
  savesDifferOnlySmallValues: cloudSavesDifferOnlySmallValues,
  // 2026/12/18 追加(競合の自動解決): 判定のテスト用公開
  decideConflictSide: cloudDecideConflictSide,
  status: () => cloudStatus,
  wireSettings: cloudWireSettingsButtons,
  showMaintenance: cloudShowMaintenance,
  heartbeat: cloudHeartbeat,
  telemetry: cloudTelemetry,
  renderSettings: cloudRenderSettings,
  refreshDisplayName: cloudRefreshDisplayName,
  normalizeTransferCode: cloudNormalizeTransferCode,
  keepLocalSave: cloudKeepLocalSave,
  // 周BL: ファイル読み込み・競合控え復元(save.ts)との排他判定
  isSaveOperationBusy: cloudSaveOperationBusy,
  openGenerations: cloudOpenGenerationsDialog,
  onConflictBackupRestored: cloudOnConflictBackupRestored,
  // 2026/12/08 追加(フェーズ5): オンライン機能(アリーナ・協力・お知らせ等)から使う
  api: cloudApi,
  apiBase: cloudApiBase,
  deviceId: () => cloudState.deviceId,
  playerId: () => cloudState.playerId,
  isReady: () => !!cloudState.deviceId && !cloudState.transferred,
  // 2026/12/09 追加: 最初のキャラ選択画面で決めた表示名の受け口。
  // 登録前なら保留し、登録完了時にサーバーへ送る。
  setDisplayName: cloudSetDisplayNamePublic,
  displayName: () => cloudState.displayName || cloudState.pendingDisplayName || 'たびびと',
};
