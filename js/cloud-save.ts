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
    return { ...fallback, ...JSON.parse(stripCloudBom(raw)) };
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
      try { mainValid = typeof isValidSaveData === 'function' && isValidSaveData(JSON.parse(stripCloudBom(main))); } catch (err) { mainValid = false; }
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
let cloudStatus: string = 'local'; // local | syncing | synced | offline | stopped | transferred | conflict
let cloudSyncInFlight = false;
// 2026/12/11 追加(安定性試験で検出): 「この端末の続きで上書き」処理の実行中。
// 処理中は定期同期PUTを止め、進行中のPUTが終わってから上書きする。
// 止めないと古いrevisionの定期PUTが409になり、上書きPUTが実行中PUTに
// 飲み込まれて選択ダイアログが再表示される競合が起きる。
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
    case 'conflict': return '確認が必要です';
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
  cloudScheduleSync(1500);
}

/**
 * ローカルセーブが意図的に削除された直後に save.ts から呼ばれる(はじめから)。
 * 旧セーブの控えを捨てて保留中の同期を止め、起動時の自動取り込みも止める。
 * クラウド側の旧セーブ自体は、新しい冒険の最初のセーブ同期で上書きされる。
 */
function cloudOnLocalSaveDeleted(): void {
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
}

/**
 * ローカルセーブが意図的に置き換えられた直後に save.ts から呼ばれる
 * (ファイル読み込み・バックアップ復元。置き換え後は loadGame でメモリも
 * 置き換え済み)。取り込みガードは「メモリが古い状態を保持している」前提の
 * 歯止めなので、その前提が消えたここで解く。解かないとガード検証が
 * 置き換えた内容を古い状態の書き戻しとみなし、サーバーのセーブへ戻して
 * 意図的な読み込みを黙って取り消してしまう。引き継ぎの取り込み待ちも
 * 同じく解き、通常の同期(サーバーが進んでいれば409で選択画面)に回す。
 */
function cloudOnLocalSaveReplaced(saveData: string): void {
  cloudClearServerAdoptPending();
  cloudState.redeemAdoptPending = false;
  cloudConflictPending = false;
  cloudSuppressAdoptAfterDelete = false;
  cloudLatestSaveData = saveData;
  if (!cloudState.deviceId || cloudState.transferred) {
    cloudSaveState(cloudState);
    return;
  }
  cloudState.dirty = true;
  cloudSaveState(cloudState);
  cloudScheduleSync(1500);
}

function cloudScheduleSync(delayMs: number): void {
  if (cloudSyncTimer !== null) window.clearTimeout(cloudSyncTimer);
  cloudSyncTimer = window.setTimeout(() => {
    cloudSyncTimer = null;
    void cloudSyncNow();
  }, delayMs);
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
    }, cloudState.deviceId);
    if (result.status === 200) {
      cloudLastErrorReason = '';
      cloudLastSyncedSaveData = saveData;
      cloudState.lastRevision = Number(result.body.revision) || cloudState.lastRevision;
      cloudState.lastSyncAt = Date.now();
      cloudState.dirty = cloudLatestSaveData !== saveData;
      cloudSaveState(cloudState);
      cloudSetStatus('synced');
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
        const current = await cloudApi('GET', '/api/v1/saves/me', undefined, cloudState.deviceId);
        if (current.status === 200 && current.body.saveData === saveData) {
          cloudLastSyncedSaveData = saveData;
          cloudState.lastRevision = Number(current.body.revision) || cloudState.lastRevision;
          cloudState.lastSyncAt = Date.now();
          cloudState.dirty = cloudLatestSaveData !== saveData;
          cloudSaveState(cloudState);
          cloudSetStatus('synced');
          if (cloudState.dirty) cloudScheduleSync(500);
          return;
        }
        // 2026/12/11 追加(実機報告対策): 文字列は違っても実質差が無い
        // (保存時刻などのメタデータだけの差)場合は競合にしない。
        // この端末の方が新しければ revision を合わせ直して送り直し、
        // 保存された続きの方が新しければ選択画面側の自動採用に回す。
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
      // 上書き処理中は上書き側が解消するため、選択ダイアログを重ねて出さない
      if (!cloudForceOverwriteInFlight) void cloudShowConflictDialog();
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
  try { localStorage.setItem(`${SAVE_KEY}_backup`, saveData); } catch (err) { /* noop */ }
  try { localStorage.setItem(`${SAVE_KEY}_conflictBackup`, saveData); } catch (err) { /* noop */ }
}

/**
 * クラウドのセーブをローカルへ取り込む(結果の内訳つき)。
 * 'no-save' はサーバーにセーブが無かった場合で、この端末のセーブを
 * アップロードして続ける(従来どおり)。引き継ぎ時は呼び出し側が
 * 「サーバーにセーブが無かった」ことを正直に表示するために分ける。
 */
// 2026/12/09 統合: セーブ選択モーダルで両方を見比べて選んだ場合は、
// 進行度確認を重ねない(モーダル自体が明示確認の役割を果たす)。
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
  // 選択画面が再表示され続けて閉じられなくなっていた。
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
    // 見ていない続きを取り込まず、出し直しに回す(判定と実行の間の競合窓対策)。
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
    if (typeof saveData !== 'string' || !isValidSaveData(JSON.parse(stripCloudBom(saveData)))) return 'failed';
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
    if (previous && previous !== saveData) cloudPreserveConflictBackup(previous);
    localStorage.setItem(SAVE_KEY, saveData);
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
    // セーブそのもの(指紋一致)でない場合は、競合として選んでもらう。
    if (localSave && localHash && !substantivelyEqual
      && localHash !== cloudState.serverAdoptStaleHash
      && localHash !== cloudState.serverAdoptSaveHash
      && (!cloudState.serverAdoptSaveHash || progressBehind)) {
      cloudClearServerAdoptPending();
      cloudConflictPending = true;
      cloudSetStatus('conflict');
      void cloudShowConflictDialog();
      return;
    }
    if (isStaleRewrite || progressBehind || !localSave) {
      // サーバーから取り込み直す。書き戻された古いセーブは控えに残す
      if (localSave) cloudPreserveConflictBackup(localSave);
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
    // 取り込み後にサーバー側も変わっていたら、進んだ内容かどうかを
    // 機械的に決めず、競合として選んでもらう(黙って上書きしない)
    if (serverRevision !== cloudState.serverAdoptRevision) {
      cloudClearServerAdoptPending();
      cloudConflictPending = true;
      cloudSetStatus('conflict');
      void cloudShowConflictDialog();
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
  return summary.maxStage <= 1 && summary.level <= 1 && summary.coins === 0 && summary.proofs === 0
    && summary.diamonds === 0 && summary.boxCount === 0 && summary.chestCount === 0
    && summary.partyLevelSum <= summary.partyCount;
}

/**
 * 引き継ぎ後のセーブ取り込みを再試行する。成功したら再読み込みして続きから遊べるようにする。
 * 定期処理からの自動再試行では、失敗してもダイアログを繰り返し出さない。
 */
async function cloudRetryRedeemAdopt(showDialogOnFailure = true): Promise<boolean> {
  if (cloudCommStopped) return false;
  if (!cloudState.deviceId || cloudState.transferred || !cloudState.redeemAdoptPending) return false;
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
}

// 2026/12/09 作り直し: セーブが食い違うとき、両方の内容を比べて選べる専用モーダル。
// 競合判定と保存の仕組みは変えず、表示と選択の分かりやすさだけを直す。
interface CloudSaveSummary {
  savedAt: number; maxStage: number; level: number; coins: number; proofs: number;
  // 2026/12/11 追加(実機報告対策): 表示5項目が同じでも実質差がある場合に、
  // 違う項目をカードへ出すための追加材料。
  diamonds: number; partyCount: number; partyLevelSum: number;
  boxCount: number; chestCount: number; stamina: number;
}

function cloudSummarizeSave(saveData: string | null, fallbackSavedAt = 0): CloudSaveSummary | null {
  if (!saveData) return null;
  try {
    const d = JSON.parse(stripCloudBom(saveData));
    if (!d || typeof d !== 'object') return null;
    const stages = Array.isArray(d.stages) ? d.stages : [];
    const maxStage = stages.reduce((m: number, st: any) => (st && st.unlocked && typeof st.no === 'number' ? Math.max(m, st.no) : m), 0);
    const party = Array.isArray(d.party) ? d.party : [];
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
 * (世代・控え)として残る。到達・レベル・証・仲間・宝箱のような
 * 進み具合そのものに差がある場合だけ、選択画面を出す。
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
 * それを超える未来日時の側がある場合は自動で決めず選択画面に出す。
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
      message: `保存された続きは、この端末のセーブより進んでいないようです。\n保存された続き: ${cloudProgressLine(serverSummary)}\nこの端末: ${cloudProgressLine(localSummary)}\n「保存された続きを読み込む」を押すと、この端末の続きは、保存の記録として残ります。`,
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

/** 競合カード用。秒差で見分けられるよう秒まで出す(2026/12/11 実機報告対策)。 */
function cloudFormatSaveTimeWithSeconds(ts: number): string {
  if (!ts || !Number.isFinite(ts) || ts < Date.UTC(2020, 0, 1) || ts > Date.now() + 24 * 60 * 60 * 1000) return '不明';
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

let cloudConflictDialogOpen = false;

async function cloudShowConflictDialog(notice?: string): Promise<void> {
  if (cloudConflictDialogOpen) return;
  // 2026/12/16 修正: 引き継ぎ済み端末では競合選択を出さない(選んでも進めない)
  if (cloudState.transferred) { cloudConflictPending = false; return; }
  cloudConflictDialogOpen = true;
  try {
    const displayedLocalSaveData = cloudLocalSaveData();
    const localSummary = cloudSummarizeSave(displayedLocalSaveData, Number(localStorage.getItem(`${SAVE_KEY}_savedAt`) || 0));
    let serverSummary: CloudSaveSummary | null = null;
    let serverRevision: number | null = null;
    let serverSaveData: string | null = null;
    try {
      if (cloudState.deviceId) {
        const result = await cloudApi('GET', '/api/v1/saves/me', undefined, cloudState.deviceId);
        if (result.status === 200 && typeof result.body.saveData === 'string') {
          serverSaveData = result.body.saveData;
          serverSummary = cloudSummarizeSave(result.body.saveData);
          serverRevision = typeof result.body.revision === 'number' ? result.body.revision : null;
        }
      }
    } catch (err) { /* 取得できなくても選べるよう、材料なしで進める */ }

    // 2026/12/10 追加(旧クライアントのバージョンずれ対策): サーバーのセーブが
    // 未来版のときは、選択(自動採用・上書き含む)を一切出さない。古い形式で
    // 上書きすると新しい項目が消えるため、同期を止めたまま更新を案内する。
    if (cloudIsFutureSaveData(serverSaveData)) {
      cloudConflictPending = true;
      cloudSetStatus('conflict');
      const modal = cloudBuildModal('セーブの更新が必要です');
      const desc = document.createElement('p');
      desc.textContent = '新しいバージョンのセーブです。ゲームを更新してください（ページを再読み込みすると最新版になります。再読み込みしても変わらない場合は、ブラウザのキャッシュを消してから開き直してください）。保存された続きは新しいバージョンで保存されているため、この端末では読み込めません。自動保存は止まっています。この端末のセーブでそのまま遊べます。';
      desc.style.cssText = 'font-size:14px;line-height:1.6;margin:0 0 12px;';
      modal.body.append(desc);
      modal.body.append(cloudModalButton('とじる', () => {
        modal.remove();
        cloudConflictDialogOpen = false;
      }));
      return;
    }

    const both = !!(localSummary && serverSummary);
    let autoResolveNotice = notice;

    // 選ばせず片方を自動で使う共通処理。成功したら true(呼び出し側は return)。
    // 失敗したら競合状態を保持したまま選択モーダルへ落とす。
    // 取り込みガード(serverAdoptPending)は取り込み開始時点で立て、
    // 再読み込み後の検証まで同期PUTを止める(上書き事故防止は従来どおり)。
    const tryAutoResolve = async (
      side: 'local' | 'server', localSavedToast?: string,
    ): Promise<boolean | 'changed'> => {
      if (side === 'server') {
        cloudMarkServerAdoptPending(serverRevision ?? 0, cloudLocalSaveData());
        if (typeof (window as any).showLoadingOverlay === 'function') (window as any).showLoadingOverlay('読み込み中……');
        const adoptResult = await cloudAdoptCloudSaveDetailed({ alreadyCompared: true, reloadAfter: true, expectedRevision: serverRevision });
        if (adoptResult === 'adopted' || adoptResult === 'no-save') {
          cloudConflictDialogOpen = false;
          showToast(adoptResult === 'no-save' ? '保存された続きが 見つからなかったため、この端末のセーブを 保存しました。再読み込みします……' : '保存された続きを読み込みました。再読み込みします……');
          window.setTimeout(() => window.location.reload(), 800);
          return true;
        }
        if (typeof (window as any).hideLoadingOverlay === 'function') (window as any).hideLoadingOverlay();
        cloudClearServerAdoptPending();
        if (adoptResult === 'changed') {
          cloudConflictPending = true;
          cloudSetStatus('conflict');
          return 'changed';
        }
      } else {
        const overwriteResult = await cloudForceOverwrite(serverRevision);
        if (cloudStatus === 'synced') {
          cloudConflictDialogOpen = false;
          if (localSavedToast) showToast(localSavedToast);
          return true;
        }
        if (overwriteResult === 'changed') return 'changed';
      }
      cloudConflictPending = true;
      cloudSetStatus('conflict');
      return false;
    };
    // 判定後に保存された続きが変わっていたら、古い表示のまま進めず出し直す。
    const reopenIfChanged = (result: boolean | 'changed'): boolean => {
      if (result !== 'changed') return result;
      cloudConflictDialogOpen = false;
      void cloudShowConflictDialog('保存された続きが更新されました。もう一度選んでください');
      return true;
    };

    // 2026/12/11 追加(実機報告対策): 実質差が無い(保存時刻などの
    // メタデータだけの差)場合は、選択を迫らず新しい方を自動採用する。
    // 自動採用に失敗したら従来の選択モーダルへ落とす。
    if (both && serverSaveData && cloudSavesSubstantivelyEqual(cloudLocalSaveData(), serverSaveData)
      && cloudIsPlausibleSaveTimeForOrder(localSummary!.savedAt)
      && cloudIsPlausibleSaveTimeForOrder(serverSummary!.savedAt)) {
      if (reopenIfChanged(await tryAutoResolve(serverSummary!.savedAt >= localSummary!.savedAt ? 'server' : 'local'))) return;
    }

    // 2026/12/09 追加(実機事故対策): 片方が未プレイの初期セーブでもう片方に
    // 進行がある場合は、選ばせず進んでいる方を自動採用する(ユーザー指摘)。
    // 両方とも未プレイならサーバー側に寄せて同期済みにする。両方に進行が
    // ある場合だけ選択モーダルを出す。要約が取れない場合は従来どおり出す。
    // 自動採用に失敗したらモーダルへ落として手で選べるようにする。
    if (both) {
      const localUnplayed = cloudIsUnplayedSave(localSummary);
      const serverUnplayed = cloudIsUnplayedSave(serverSummary);
      if (localUnplayed) {
        if (reopenIfChanged(await tryAutoResolve('server'))) return;
        showToast('保存された続きを読み込めませんでした。通信を確認して、もう一度お試しください');
      } else if (serverUnplayed && !localUnplayed) {
        if (reopenIfChanged(await tryAutoResolve('local', 'この端末の続きを保存しました'))) return;
      }
    }

    // 2026/12/17 追加(実機報告対策): 進み具合(到達・レベル・証・仲間・
    // 宝箱)が同じで、違いが日時とコイン・ダイヤ・胃袋のような上下する
    // 値だけの場合は選ばせず、あとで保存した
    // 方を自動で使う。日時が信用できない場合や同時刻の場合は自動で
    // 決めず、下の選択モーダルで選んでもらう。
    if (both && serverSaveData && cloudSaveSummariesMatchExceptTime(localSummary, serverSummary)
      && cloudSavesDifferOnlySmallValues(cloudLocalSaveData(), serverSaveData)
      && cloudIsPlausibleSaveTimeForOrder(localSummary!.savedAt)
      && cloudIsPlausibleSaveTimeForOrder(serverSummary!.savedAt)
      && localSummary!.savedAt !== serverSummary!.savedAt) {
      const newer = localSummary!.savedAt > serverSummary!.savedAt ? 'local' : 'server';
      if (reopenIfChanged(await tryAutoResolve(newer, 'あとで保存したこの端末の続きを保存しました'))) return;
      autoResolveNotice = autoResolveNotice
        ?? '新しい続きを自動で選べませんでした。通信を確認して、選んでください。';
    }

    const newerSide = both ? (localSummary!.savedAt === serverSummary!.savedAt ? null : (localSummary!.savedAt > serverSummary!.savedAt ? 'local' : 'server')) : null;
    const aheadSide = both ? (localSummary!.maxStage === serverSummary!.maxStage ? null : (localSummary!.maxStage > serverSummary!.maxStage ? 'local' : 'server')) : null;
    // カードに出す項目。ちがう項目は目立たせて、選ぶ理由が分かるようにする
    // (2026/12/11 実機報告対策)。最終セーブは秒まで出す。
    interface ConflictRow { label: string; local: string; server: string; }
    const conflictRows: ConflictRow[] = both ? [
      { label: '最終セーブ', local: cloudFormatSaveTimeWithSeconds(localSummary!.savedAt), server: cloudFormatSaveTimeWithSeconds(serverSummary!.savedAt) },
      { label: '到達ステージ', local: localSummary!.maxStage > 0 ? `ステージ${localSummary!.maxStage}まで` : 'はじめの島', server: serverSummary!.maxStage > 0 ? `ステージ${serverSummary!.maxStage}まで` : 'はじめの島' },
      { label: '主人公のレベル', local: localSummary!.level > 0 ? `Lv ${localSummary!.level}` : '不明', server: serverSummary!.level > 0 ? `Lv ${serverSummary!.level}` : '不明' },
      { label: '証の数', local: `${localSummary!.proofs}`, server: `${serverSummary!.proofs}` },
      { label: 'コイン', local: `${localSummary!.coins}`, server: `${serverSummary!.coins}` },
      { label: 'ダイヤ', local: `${localSummary!.diamonds}`, server: `${serverSummary!.diamonds}` },
      { label: 'パーティ', local: `${localSummary!.partyCount}体（合計Lv ${localSummary!.partyLevelSum}）`, server: `${serverSummary!.partyCount}体（合計Lv ${serverSummary!.partyLevelSum}）` },
      { label: 'ボックスの数', local: `${localSummary!.boxCount}体`, server: `${serverSummary!.boxCount}体` },
      { label: '開けた宝箱', local: `${localSummary!.chestCount}個`, server: `${serverSummary!.chestCount}個` },
      { label: '胃袋', local: `${localSummary!.stamina}`, server: `${serverSummary!.stamina}` },
    ] : [];
    // 2026/12/17 修正(実機報告対策): 説明は違いを言う1行だけにする。
    // カードには保存日時と、進み具合のうちちがう項目だけを出す。
    // コイン・ダイヤ・胃袋の差は、進み具合の差がある画面では出さない
    // (小さい違いだけなら上の自動採用で選ばせないため)。
    const smallDiffLabels = ['コイン', 'ダイヤ', '胃袋'];
    const differingRows = conflictRows.slice(1).filter((r) => r.local !== r.server);
    const progressDifferingRows = differingRows.filter((r) => !smallDiffLabels.includes(r.label));
    const visibleRows = conflictRows.length
      ? [conflictRows[0]!, ...(progressDifferingRows.length ? progressDifferingRows : differingRows)]
      : [];
    // 日時以外がすべて同じ場合(自動採用できなかった場合だけここへ来る)
    const summariesEqual = both && differingRows.length === 0;
    // おすすめ: 到達ステージが大きい方、同じならあとで保存した方。
    // どちらも同じなら進行度スコア、最後は保存済みの続きをすすめる
    const recommended: 'local' | 'server' | null = both
      ? (summariesEqual
        ? (newerSide ?? 'server')
        : (aheadSide ?? newerSide
          ?? (cloudProgressScore(localSummary!) > cloudProgressScore(serverSummary!) ? 'local' : 'server')))
      : null;

    const modal = cloudBuildModal('どちらの続きから遊びますか？');
    // 2026/12/17 修正: スマホ横持ち(740×360)でも2枚のカードが横に並び、
    // スクロールなしで全部見えるよう、この画面だけ箱を広げて余白を詰める。
    const compactLayout = window.innerHeight <= 430;
    const modalBox = modal.body.parentElement;
    if (modalBox) {
      modalBox.style.width = 'min(680px, 100%)';
      if (compactLayout) {
        modalBox.style.padding = '4px 14px';
        const heading = modalBox.querySelector('h2') as HTMLElement | null;
        if (heading) { heading.style.fontSize = '16px'; heading.style.margin = '0 0 2px'; }
      }
    }
    if (both) {
      const diffEl = document.createElement('p');
      const hasHiddenDiff = !!(serverSaveData
        && !cloudSavesDifferOnlySmallValues(cloudLocalSaveData(), serverSaveData));
      diffEl.textContent = progressDifferingRows.length
        ? `ちがいは「${progressDifferingRows.map((r) => r.label).join('・')}」だけです。`
        : (hasHiddenDiff ? '持ち物や記録に違いがあります。' : '進み具合は同じです。');
      diffEl.style.cssText = compactLayout ? 'font-size:13px;font-weight:700;line-height:1.4;margin:0 0 6px;text-align:center;' : 'font-size:15px;font-weight:700;line-height:1.6;margin:0 0 12px;text-align:center;';
      modal.body.append(diffEl);
    }
    if (autoResolveNotice) {
      const noticeEl = document.createElement('p');
      noticeEl.textContent = autoResolveNotice;
      noticeEl.style.cssText = 'font-size:14px;font-weight:700;line-height:1.6;margin:0 0 12px;';
      modal.body.append(noticeEl);
    }

    const cards = document.createElement('div');
    cards.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;';
    modal.body.append(cards);

    const makeCard = (side: 'local' | 'server', title: string, summary: CloudSaveSummary | null, buttonLabel: string, onPick: () => void): HTMLButtonElement => {
      const card = document.createElement('div');
      card.style.cssText = `flex:1 1 190px;min-width:min(190px,100%);border:2px solid var(--gold-soft);border-radius:12px;padding:${compactLayout ? '6px 8px' : '12px'};background:rgba(255,255,255,0.04);`;
      const head = document.createElement('div');
      head.style.cssText = compactLayout ? 'font-weight:700;font-size:13px;margin-bottom:2px;' : 'font-weight:700;font-size:15px;margin-bottom:6px;';
      head.textContent = title;
      card.append(head);
      const badges: string[] = [];
      if (recommended === side) badges.push('おすすめ');
      if (badges.length) {
        const badgeEl = document.createElement('div');
        badgeEl.style.cssText = compactLayout ? 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:4px;' : 'display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;';
        for (const b of badges) {
          const chip = document.createElement('span');
          chip.textContent = b;
          chip.style.cssText = compactLayout ? 'font-size:12px;font-weight:700;background:var(--gold-soft);color:var(--night);border-radius:999px;padding:1px 6px;' : 'font-size:12px;font-weight:700;background:var(--gold-soft);color:var(--night);border-radius:999px;padding:2px 8px;';
          badgeEl.append(chip);
        }
        card.append(badgeEl);
      }
      const rows: { label: string; value: string; differs: boolean }[] = summary
        ? (both
          ? visibleRows.map((r) => ({ label: r.label, value: side === 'local' ? r.local : r.server, differs: r.local !== r.server }))
          : [
            { label: '最終セーブ', value: cloudFormatSaveTimeWithSeconds(summary.savedAt), differs: false },
            { label: '到達ステージ', value: summary.maxStage > 0 ? `ステージ${summary.maxStage}まで` : 'はじめの島', differs: false },
            { label: '主人公のレベル', value: summary.level > 0 ? `Lv ${summary.level}` : '不明', differs: false },
            { label: '証の数', value: `${summary.proofs}`, differs: false },
            { label: 'コイン', value: `${summary.coins}`, differs: false },
          ])
        : [{ label: '内容', value: '確認できませんでした', differs: false }];
      for (const { label, value, differs } of rows) {
        const row = document.createElement('div');
        row.style.cssText = compactLayout
          ? `display:flex;justify-content:space-between;gap:8px;font-size:12px;margin:1px 0;padding:1px 6px;border-radius:6px;${differs ? 'background:rgba(255,213,79,0.18);' : ''}`
          : differs
            ? 'display:flex;justify-content:space-between;gap:8px;font-size:13px;margin:3px 0;padding:2px 6px;border-radius:6px;background:rgba(255,213,79,0.18);'
            : 'display:flex;justify-content:space-between;gap:8px;font-size:13px;margin:3px 0;padding:2px 6px;';
        const keyEl = document.createElement('span'); keyEl.textContent = label; keyEl.style.opacity = '0.8'; keyEl.style.whiteSpace = 'nowrap';
        const valEl = document.createElement('span'); valEl.textContent = value; valEl.style.fontWeight = '700'; valEl.style.whiteSpace = 'nowrap';
        row.append(keyEl, valEl);
        card.append(row);
      }
      const btn = cloudModalButton(buttonLabel, onPick);
      btn.dataset.conflictSide = side;
      btn.setAttribute('aria-label', `${buttonLabel}（${title}）`);
      if (compactLayout) { btn.style.marginTop = '4px'; btn.style.padding = '4px 10px'; }
      card.append(btn);
      cards.append(card);
      return btn;
    };

    // 押下時にサーバー側を再取得し、表示した内容と食い違えば実行せず出し直す。
    // 再取得は読み取り(GET)のみで、再取得の前後で競合状態
    // (cloudConflictPending)と取り込みガードは解除しない。再取得中に
    // 同期PUTが出る経路は作らない(競合中は cloudSyncNow が止まる)。
    // 出し直しでは最新の要約で自動採用(初期セーブ判定)もやり直す。
    // 再取得に失敗したら従来の選択を実行する(通信失敗で操作を止めない)。
    let picking = false;
    // 2026/12/16 修正(セーブ・引き継ぎ点検): 再取得に失敗したら「変わっていない」
    // 扱いにせず unknown を返す。見ていないサーバー内容をローカルで上書きする
    // 側だけは、確認できたときだけ実行する(サーバー側選択は取り込みGETが
    // 最新を取るため従来どおり進める)。表示後にローカルが進んだ場合も出し直す。
    const serverChangedSinceDisplay = async (): Promise<'same' | 'changed' | 'unknown'> => {
      if (!both || !cloudState.deviceId) return 'same';
      const currentLocal = cloudLocalSaveData();
      if (currentLocal !== displayedLocalSaveData
        && !cloudSavesSubstantivelyEqual(currentLocal, displayedLocalSaveData)) return 'changed';
      try {
        const result = await cloudApi('GET', '/api/v1/saves/me', undefined, cloudState.deviceId);
        if (result.status !== 200 || typeof result.body.saveData !== 'string') return 'unknown';
        // 実質差が無い更新(メタデータだけの差)は「変わった」とみなさない
        if (serverSaveData && cloudSavesSubstantivelyEqual(result.body.saveData, serverSaveData)) return 'same';
        const fresh = cloudSummarizeSave(result.body.saveData);
        if (!fresh) return 'unknown';
        const freshRevision = typeof result.body.revision === 'number' ? result.body.revision : null;
        if (serverRevision !== null && freshRevision !== null && freshRevision !== serverRevision) return 'changed';
        return (fresh.savedAt !== serverSummary!.savedAt
          || fresh.maxStage !== serverSummary!.maxStage
          || fresh.level !== serverSummary!.level
          || fresh.proofs !== serverSummary!.proofs
          || fresh.coins !== serverSummary!.coins
          || fresh.diamonds !== serverSummary!.diamonds
          || fresh.partyCount !== serverSummary!.partyCount
          || fresh.partyLevelSum !== serverSummary!.partyLevelSum
          || fresh.boxCount !== serverSummary!.boxCount
          || fresh.chestCount !== serverSummary!.chestCount
          || fresh.stamina !== serverSummary!.stamina) ? 'changed' : 'same';
      } catch (err) {
        return 'unknown';
      }
    };
    const guardPick = (side: 'local' | 'server', run: () => void) => () => {
      if (picking) return;
      picking = true;
      void serverChangedSinceDisplay().then((result) => {
        if (result === 'changed') {
          modal.remove();
          cloudConflictDialogOpen = false;
          void cloudShowConflictDialog('保存された続きが更新されました。もう一度選んでください');
          return;
        }
        if (result === 'unknown' && side === 'local') {
          picking = false;
          showToast('保存された続きを 確認できませんでした。通信を 確認して、もう一度 選んでください');
          return;
        }
        run();
      });
    };

    const pickServer = guardPick('server', () => {
      modal.remove();
      cloudConflictDialogOpen = false;
      // 取り込みの間「読み込み中…」を表示し、成功時は再読み込みまで続ける
      if (typeof (window as any).showLoadingOverlay === 'function') (window as any).showLoadingOverlay('読み込み中……');
      // 取り込み開始時点でガードを立て、再読み込み後の検証までPUTを止める
      cloudMarkServerAdoptPending(serverRevision ?? 0, cloudLocalSaveData());
      // 両方の材料を比べて選んだ場合だけ二重確認を省く。サーバー取得に失敗した簡易表示では
      // 比較できていないため、進行度が低い場合の明示確認(PR #82 の歯止め)を残す。
      void cloudAdoptCloudSaveDetailed({ alreadyCompared: both, reloadAfter: true, expectedRevision: both ? serverRevision : null }).then((adoptResult) => {
        // 2026/12/08 修正(夜間監査): 取り込み失敗時もリロードして成功したように見えていた。
        // 失敗時はリロードせず、競合状態を保持して再試行できるようにする。
        if (adoptResult === 'adopted' || adoptResult === 'no-save') {
          showToast(adoptResult === 'no-save' ? '保存された続きが 見つからなかったため、この端末のセーブを 保存しました。再読み込みします……' : '保存された続きを読み込みました。再読み込みします……');
          window.setTimeout(() => window.location.reload(), 800);
        } else if (adoptResult === 'cancelled') {
          // 進行度の確認でやめた場合は、ローカルを守って選択画面へ戻す
          if (typeof (window as any).hideLoadingOverlay === 'function') (window as any).hideLoadingOverlay();
          cloudClearServerAdoptPending();
          cloudConflictPending = true;
          cloudSetStatus('conflict');
          showToast('読み込みを やめました。この端末のセーブは そのままです');
          void cloudShowConflictDialog();
        } else {
          // 取り込み失敗時は競合状態を保持し、選択画面へ戻して再試行できるようにする(PUTは出さない)
          if (typeof (window as any).hideLoadingOverlay === 'function') (window as any).hideLoadingOverlay();
          cloudClearServerAdoptPending();
          cloudConflictPending = true;
          cloudSetStatus('conflict');
          showToast('保存された続きを読み込めませんでした。通信を確認して、もう一度お試しください');
          void cloudShowConflictDialog();
        }
      }).catch(() => {
        if (typeof (window as any).hideLoadingOverlay === 'function') (window as any).hideLoadingOverlay();
        cloudClearServerAdoptPending();
        cloudConflictPending = true;
        cloudSetStatus('conflict');
        showToast('保存された続きを読み込めませんでした。通信を確認して、もう一度お試しください');
        void cloudShowConflictDialog();
      });
    });
    const pickLocal = guardPick('local', () => {
      modal.remove();
      cloudConflictDialogOpen = false;
      const run = async () => {
        const overwriteResult = await cloudForceOverwrite(both ? serverRevision : null);
        if (overwriteResult === 'changed') {
          void cloudShowConflictDialog('保存された続きが更新されました。もう一度選んでください');
        } else if (cloudStatus === 'synced') showToast('この端末の続きを保存しました');
        else showToast('保存できませんでした。通信を確認して、もう一度お試しください');
      };
      if (typeof (window as any).withLoadingOverlay === 'function') void (window as any).withLoadingOverlay('読み込み中……', run);
      else void run();
    });

    // ボタンは新しい／前だけで言い切る。日時で分けられないときだけ場所で言う。
    const localBtn = makeCard('local', 'この端末', localSummary,
      newerSide ? (newerSide === 'local' ? '新しい続きで遊ぶ' : '前の続きで遊ぶ') : 'この端末の続きで遊ぶ', pickLocal);
    const serverBtn = makeCard('server', '保存された続き', serverSummary,
      newerSide ? (newerSide === 'server' ? '新しい続きで遊ぶ' : '前の続きで遊ぶ') : '保存された続きで遊ぶ', pickServer);

    const note = document.createElement('p');
    note.textContent = '選ばなかった続きは控えに残ります。';
    note.style.cssText = compactLayout ? 'font-size:12px;opacity:0.85;margin:4px 0 0;text-align:center;' : 'font-size:12px;opacity:0.85;margin:12px 0 0;text-align:center;';
    modal.body.append(note);
    // 2026/12/16 追加: 通信できないとき等に閉じて遊び続けられる出口。
    // 競合状態は保持し、設定の「今すぐ保存」から選択画面へ戻れる。
    const laterBtn = cloudModalButton('あとで決める', () => {
      modal.remove();
      cloudConflictDialogOpen = false;
      cloudConflictPending = true;
      cloudSetStatus('conflict');
    });
    if (compactLayout) { laterBtn.style.marginTop = '4px'; laterBtn.style.padding = '4px 10px'; }
    modal.body.append(laterBtn);

    (recommended === 'local' ? localBtn : serverBtn).focus();
  } catch (err) {
    cloudConflictDialogOpen = false;
  }
}

async function cloudForceOverwrite(expectedRevision?: number | null): Promise<'changed' | void> {
  if (!cloudState.deviceId || cloudForceOverwriteInFlight) return;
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
    if (cloudHandleDeviceGone(current)) return;
    // 2026/12/17 追加(夜間点検): 競合判定で見た版と違う内容になっていたら、
    // 見ていない続きを上書きせず、競合状態のまま出し直しに回す。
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
      return;
    }
    // 2026/12/15 修正(セーブ夜間点検): 取得に失敗したときは同期基準(lastRevision)を
    // 0へ落とさず、変更せずに中止して案内する。0へ落とすと次回同期が不要な
    // 競合になっていた。404(保存された続きが無い)だけ0にする。
    if (current.status !== 200 && current.status !== 404) {
      cloudSetStatus(cloudState.redeemAdoptPending || cloudState.serverAdoptPending
        ? 'adopt-pending' : (cloudConflictPending ? 'conflict' : 'offline'));
      if (typeof showToast === 'function') {
        showToast('保存された続きを 確認できませんでした。通信を 確認して、もう一度 お試しください');
      }
      return;
    }
    cloudState.lastRevision = current.status === 200 ? Number(current.body.revision) || 0 : 0;
    cloudState.dirty = true;
    cloudSaveState(cloudState);
    // 明示的な上書き選択なので、同期済み・恒久失敗の控えで送信を止めない
    cloudLastSyncedSaveData = null;
    cloudPermanentFailSaveData = null;
    await cloudSyncNow(true, true);
    if (cloudStatus === 'synced') {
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
    if (typeof showToast === 'function') {
      showToast('保存できませんでした。通信を 確認して、もう一度 お試しください');
    }
  } finally {
    cloudForceOverwriteInFlight = false;
  }
  // 上書きが競合で終わった場合(上書きPUTが409)は、選択画面へ戻して
  // 選び直せるようにする。戻さないと再読み込みまで競合を解決できない
  // (2026/12/11 夜間点検で検出)。版が変わっていた場合は呼び出し側が
  // 出し直すため、ここでは出さない(二重表示防止)。
  if (cloudConflictPending && !changedSinceDecision) void cloudShowConflictDialog();
}

/**
 * 2026/12/15 追加(セーブ夜間点検): 引き継ぎの取り込みをやめて、この端末の
 * 続きで保存する出口。取り込み待ち画面と設定画面から呼ぶ。成功するまで
 * 取り込み待ちガードは解かない(cloudForceOverwrite 側で処理)。
 */
async function cloudKeepLocalSave(): Promise<void> {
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
        cloudOpenRedeemDialog();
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
    if (cloudState.dirty || cloudConflictPending) await cloudSyncNow(true);
    for (let i = 0; i < 150 && cloudSyncInFlight; i++) {
      await new Promise((r) => window.setTimeout(r, 200));
    }
    if (cloudConflictPending) {
      showToast('セーブの確認が 終わってから 発行してください');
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
    onYes: () => { void cloudIssueCode(); },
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
// 保存された続きが進んでいると競合ダイアログになっていた。チェック未完了を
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
    void cloudHeartbeat();
    // 2026/12/09 追加: 引き継ぎの取り込みが終わっていない場合は、通常の
    // 起動時チェック(同期PUT→409→競合ダイアログ)ではなく、引き継ぎの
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
    cloudShowSetupDialog(!hasLocal);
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
        void cloudShowConflictDialog();
        return;
      }
      if (localChangedSinceSync) {
        cloudConflictPending = true;
        cloudSetStatus('conflict');
        void cloudShowConflictDialog();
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
          // 進行度の確認でやめた場合は、両方を見比べて選べる画面へ進む
          cloudClearServerAdoptPending();
          cloudConflictPending = true;
          cloudSetStatus('conflict');
          void cloudShowConflictDialog();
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

function cloudShowSetupDialog(isNewPlayer: boolean): void {
  // 2026/12/15 修正(セーブ夜間点検): 「あとで」を明示し、選んだら猶予期間は
  // 案内を繰り返さない。始める・コードで引き継ぐ・あとでの3択にする。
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
    cloudOpenRedeemDialog();
  }));
  modal.body.append(cloudModalButton('あとで', () => {
    cloudState.setupDismissedAt = Date.now();
    cloudState.bootstrapWanted = false;
    cloudSaveState(cloudState);
    cloudSetStatus('local');
    modal.remove();
  }));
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
      () => showToast('コピーしました'),
      () => showToast('コピーできませんでした。コードを メモしてください'),
    );
  });
  const closeBtn = cloudModalButton('とじる', () => modal.remove());
  modal.body.append(note, codeEl, copyBtn, closeBtn);
}

function cloudOpenRedeemDialog(): void {
  const modal = cloudBuildModal('引き継ぎコードで引き継ぐ');
  const note = document.createElement('p');
  note.textContent = '別の端末で発行した引き継ぎコード（16文字）を入力してください。引き継ぐと、この端末のセーブは保存された続きに置き換わります（今のセーブはバックアップに残ります）。';
  const input = document.createElement('input');
  input.type = 'text';
  input.placeholder = 'XXXX-XXXX-XXXX-XXXX';
  input.autocomplete = 'off';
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
    cloudState.setupDismissedAt = Date.now();
    cloudSaveState(cloudState);
    modal.remove();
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
  input.style.cssText = 'width:100%;font-size:18px;padding:10px;box-sizing:border-box;';
  const okBtn = cloudModalButton('保存する', () => {
    void cloudSaveDisplayName(input.value.trim()).then((ok) => { if (ok) modal.remove(); });
  });
  const cancelBtn = cloudModalButton('やめる', () => modal.remove());
  modal.body.append(note, input, okBtn, cancelBtn);
  input.focus();
}

async function cloudSaveDisplayName(name: string): Promise<boolean> {
  if (!name) { showToast('名前を入れてね'); return false; }
  if (!cloudState.deviceId) return false;
  try {
    const result = await cloudApi('PUT', '/api/v1/players/me/display-name', { displayName: name }, cloudState.deviceId);
    if (result.status === 200) {
      cloudState.displayName = name;
      if (cloudState.pendingDisplayName === name) cloudState.pendingDisplayName = '';
      cloudSaveState(cloudState);
      showToast('表示名を 保存しました');
      cloudRenderSettings();
      return true;
    }
    showToast('その名前は 使えません（1〜12文字、文字と数字のみ）');
    return false;
  } catch (err) {
    showToast('通信に 失敗しました');
    return false;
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
  const ok = await cloudSaveDisplayName(name);
  if (!ok) {
    // サーバーに弾かれた名前(禁止語など)は保留を捨てる。設定から直せる。
    cloudState.pendingDisplayName = '';
    cloudSaveState(cloudState);
  }
}

function cloudBuildModal(title: string): { body: HTMLElement; remove: () => void } {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.style.display = 'flex';
  const box = document.createElement('div');
  box.className = 'modal-box tag-panel';
  const heading = document.createElement('h2');
  heading.textContent = title;
  const body = document.createElement('div');
  box.append(heading, body);
  overlay.append(box);
  document.body.append(overlay);
  return { body, remove: () => overlay.remove() };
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
    nameEl.textContent = cloudState.deviceId
      ? (cloudState.displayName ? `表示名：${cloudState.displayName}` : '表示名：たびびと（既定）')
      : '';
  }
}

/** 設定画面を開いたときだけ表示名を取得する。 */
function cloudRefreshDisplayName(): void {
  const nameEl = document.getElementById('cloud-display-name');
  if (!nameEl || !cloudState.deviceId || cloudCommStopped) return;
  void cloudApi('GET', '/api/v1/players/me', undefined, cloudState.deviceId).then((result) => {
    if (result.status === 200) {
      cloudState.displayName = result.body.displayName || '';
      cloudSaveState(cloudState);
      nameEl.textContent = result.body.displayName ? `表示名：${result.body.displayName}` : '表示名：たびびと（既定）';
    }
  }).catch(() => { /* noop */ });
}

function cloudWireSettingsButtons(): void {
  const startBtn = document.getElementById('btn-cloud-start');
  if (startBtn) startBtn.addEventListener('click', () => {
    if (cloudState.deviceId || cloudState.transferred) return;
    cloudShowSetupDialog(!cloudLocalSaveData());
  });
  const keepLocalBtn = document.getElementById('btn-cloud-keep-local');
  if (keepLocalBtn) keepLocalBtn.addEventListener('click', () => { void cloudKeepLocalSave(); });
  const syncBtn = document.getElementById('btn-cloud-sync-now');
  if (syncBtn) syncBtn.addEventListener('click', () => {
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
    // 競合状態では、同期ではなく選択・案内画面へ戻す
    // (同期は競合中は止まるため、押しても何も起きない形をなくす)
    if (cloudConflictPending) { void cloudShowConflictDialog(); return; }
    void cloudSyncNow(true);
  });
  const issueBtn = document.getElementById('btn-cloud-issue-code');
  if (issueBtn) issueBtn.addEventListener('click', () => {
    if (!cloudState.deviceId) { showToast('「自動保存を始める」から始めてください'); return; }
    cloudPromptIssueCode('引き継ぎコードを発行しますか？');
  });
  const redeemBtn = document.getElementById('btn-cloud-redeem');
  if (redeemBtn) redeemBtn.addEventListener('click', () => cloudOpenRedeemDialog());
  const nameBtn = document.getElementById('btn-cloud-display-name');
  if (nameBtn) nameBtn.addEventListener('click', () => {
    if (!cloudState.deviceId) { showToast('下の「自動保存を始める」から始めてください'); return; }
    void cloudApi('GET', '/api/v1/players/me', undefined, cloudState.deviceId).then((result) => {
      cloudOpenDisplayNameDialog(result.status === 200 ? (result.body.displayName || '') : '');
    }).catch(() => cloudOpenDisplayNameDialog(''));
  });
  const deleteBtn = document.getElementById('btn-cloud-delete');
  if (deleteBtn) deleteBtn.addEventListener('click', () => {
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
  if (!cloudState.deviceId) return;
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
      cloudSetStatus('local');
      showToast('保存されたデータを 削除しました');
    } else {
      showToast('削除できませんでした');
    }
  } catch (err) {
    showToast('通信に 失敗しました');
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
  status: () => cloudStatus,
  wireSettings: cloudWireSettingsButtons,
  showMaintenance: cloudShowMaintenance,
  heartbeat: cloudHeartbeat,
  telemetry: cloudTelemetry,
  renderSettings: cloudRenderSettings,
  refreshDisplayName: cloudRefreshDisplayName,
  normalizeTransferCode: cloudNormalizeTransferCode,
  keepLocalSave: cloudKeepLocalSave,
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
