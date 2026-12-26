/* =========================================================
online-hub.ts — 機能別画面（フェーズ5 / 2026/12/08 D で画面分離）
アリーナ専用画面 / お知らせ / プレゼントボックス / ご意見箱。
「オンライン」まとめ画面は作らない。協力ボスは coop-battle.ts。
通信は cloud-save.ts の CloudSave.api を使う。
========================================================= */

const ONLINE_READ_KEY = 'kuutabi_announce_read_v1';
const ONLINE_PRESENT_GRANTED_KEY = 'kuutabi_present_granted_v1';

/**
 * H-5: プレゼントの付与済み記録はセーブデータ内の任意項目 claimedPresentIds が正。
 * クラウド同期の対象になるため、端末をまたいでも二重付与を防げる。
 * 旧 localStorage 記録(ONLINE_PRESENT_GRANTED_KEY)はセーブ読み込み時に
 * save.ts 側で取り込んで移行する(旧セーブは項目なし=空として読む)。
 */
let claimedPresentIds: Set<string> = new Set();
// 2026/12/26修正(周BX): 受け取り通信中のプレゼントID。再描画でボタンが
// 作り直されるとボタン単位の無効化だけでは同じIDへ並行POSTできていた。
const onlinePresentClaimingIds = new Set<string>();
// 2026/12/26修正(周BX): 一覧描画の世代。閉じて開き直したとき等に、古い
// 応答が新しい一覧を上書きしたり、見ていないお知らせを既読にしたりしない。
let onlineAnnouncementsRenderGen = 0;
let onlinePresentsRenderGen = 0;
// 2026/12/10 追加(みんなと対戦の勝利節目報酬): 受け取り済みの節目(セーブ側の記録)
let claimedArenaRewardMilestones: Set<number> = new Set();

function onlinePresentGrantedSet(): Set<string> {
  const w = (window as any).claimedPresentIds;
  if (w && typeof w.has === 'function' && typeof w.add === 'function') {
    claimedPresentIds = w;
    return w;
  }
  (window as any).claimedPresentIds = claimedPresentIds;
  return claimedPresentIds;
}

/** H-5: 旧 localStorage の付与済み記録をセーブ側の集合へ取り込む(移行・冪等)。
 * 取り込むのはセーブに記録項目が無い旧セーブだけ。項目のあるセーブ
 * (初期化・復旧後のセーブを含む)へ取り込むと、中身が入っていないのに
 * 付与済み扱いになり受け取り直せなくなるため、項目があれば旧記録は捨てる。 */
function onlineMigratePresentGranted(): void {
  const granted = onlinePresentGrantedSet();
  let saveHasField = false;
  try {
    const key = (typeof SAVE_KEY !== 'undefined') ? SAVE_KEY : 'capture_rpg_save_v1';
    const raw = localStorage.getItem(key);
    if (raw) {
      const data = JSON.parse(raw);
      saveHasField = !!(data && Array.isArray(data.claimedPresentIds));
    }
  } catch (err) { /* 読めない場合は移行しない */ }
  if (!saveHasField) {
    for (const id of onlineLoadJsonSet(ONLINE_PRESENT_GRANTED_KEY)) granted.add(id);
  }
  try { localStorage.removeItem(ONLINE_PRESENT_GRANTED_KEY); } catch (err) { /* noop */ }
}

function onlineCloud(): any {
return (window as any).CloudSave || null;
}

async function onlineApi(method: string, path: string, body?: any): Promise<{ status: number; body: any}> {
const cs = onlineCloud();
if (!cs) return { status: 0, body: null};
return cs.api(method, path, body, cs.deviceId());
}

function onlineRequireCloud(): boolean {
const cs = onlineCloud();
if (!cs ||!cs.isReady()) {
showToast('セーブの自動保存を始めると オンライン機能が使えます（設定から）。');
return false;
}
return true;
}

function onlineLoadJsonSet(key: string): Set<string> {
try {
const raw = localStorage.getItem(key);
return new Set(raw? JSON.parse(raw): []);
} catch (err) {
return new Set();
}
}

function onlineSaveJsonSet(key: string, set: Set<string>): void {
try { localStorage.setItem(key, JSON.stringify(Array.from(set)));} catch (err) { /* noop */}
}

// ---- 機能別画面 (2026/12/08 D: 「オンライン」まとめ画面は作らない) ----
// お知らせ・プレゼントボックス・ご意見箱は、それぞれ自分の名前と画面を持つ。
// アリーナは下の専用画面、協力ボスは coop-battle.ts のロビーが担当する。
// 見出しに「オンライン」は使わない。

type OnlineFeatureKind = 'announcements' | 'presents' | 'feedback';

const ONLINE_FEATURE_TITLES: Record<OnlineFeatureKind, string> = {
announcements: 'お知らせ',
presents: 'プレゼントボックス',
feedback: 'ご意見箱',
};

const onlineFeatureEls: Partial<Record<OnlineFeatureKind, HTMLElement>> = {};

/** クラウドセーブの初期化を始める(タイトルの入口はメニュー表示前でも押せるため)。 */
function onlineEnsureCloudStarted(): void {
try {
const cs = onlineCloud();
if (cs) {
if (typeof cs.wireSettings === 'function') cs.wireSettings();
if (typeof cs.init === 'function') void cs.init();
}
} catch (err) { /* 初期化の失敗で入口自体は止めない */ }
}

function onlineFeatureEl2(tag: string, className: string, text?: string): HTMLElement {
const el = document.createElement(tag);
el.className = className;
if (typeof text === 'string') el.textContent = text;
return el;
}

/** 空・エラー・読み込みの見せ方を通常画面のカード表現にそろえる(2026/12/10 UI点検)。
 * エラー時は「もう一度ためす」で同じ画面の再描画だけを行う(通信の仕組みは変えない)。 */
function onlineStateCard(text: string, opts?: { loading?: boolean; onRetry?: () => void }): HTMLElement {
const card = onlineFeatureEl2('div', 'online-state-card');
if (opts && opts.loading) card.append(onlineFeatureEl2('span', 'online-spinner'));
card.append(onlineFeatureEl2('p', 'online-state-text', text));
if (opts && opts.onRetry) {
const retryBtn = document.createElement('button');
retryBtn.type = 'button';
retryBtn.className = 'btn online-state-retry-btn';
retryBtn.textContent = 'もう一度ためす';
retryBtn.addEventListener('click', () => { if (opts.onRetry) opts.onRetry(); });
card.append(retryBtn);
}
return card;
}

/** 期限までの残り日数の表示(7日以内だけ添える)。期限切れはその旨を出す。 */
function onlineExpiryRemainingText(expiresAt: any): string {
if (!expiresAt) return '';
const t = new Date(String(expiresAt)).getTime();
if (Number.isNaN(t)) return '';
if (t <= Date.now()) return '（期限切れ）';
const days = Math.ceil((t - Date.now()) / 86400000);
if (days <= 1) return '（今日まで）';
if (days <= 7) return `（あと${days}日）`;
return '';
}

function onlineFormatDate(value: any): string {
if (!value) return '';
const d = new Date(String(value));
if (Number.isNaN(d.getTime())) return '';
return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

function onlineEnsureFeatureModal(kind: OnlineFeatureKind): { overlay: HTMLElement; body: HTMLElement } {
const existing = onlineFeatureEls[kind];
if (existing) {
return { overlay: existing, body: document.getElementById(`${kind}-body`) as HTMLElement };
}
const overlay = document.createElement('div');
overlay.className = 'modal-overlay online-feature-overlay';
overlay.id = `${kind}-modal`;
overlay.hidden = true;
const box = document.createElement('div');
box.className = 'modal-box tag-panel online-feature-box';
const header = onlineFeatureEl2('div', 'online-feature-header');
header.append(onlineFeatureEl2('h2', 'online-feature-title', ONLINE_FEATURE_TITLES[kind]));
const closeBtn = document.createElement('button');
closeBtn.type = 'button';
closeBtn.className = 'btn online-feature-close-btn';
closeBtn.textContent = 'とじる';
closeBtn.addEventListener('click', () => { overlay.hidden = true; });
header.append(closeBtn);
const body = document.createElement('div');
body.id = `${kind}-body`;
body.className = 'online-feature-body';
box.append(header, body);
overlay.append(box);
document.body.append(overlay);
onlineFeatureEls[kind] = overlay;
return { overlay, body };
}

// 2026/12/08 追加(重なり不具合): 会話中は機能別画面・アリーナを開かない。
// 会話ボックス(--z-confirm)はモーダル(--z-modal)より手前に残るため。
function onlineDialogueBusy(): boolean {
return typeof (window as any).isDialogueOpenNow === 'function' && (window as any).isDialogueOpenNow();
}

function onlineShowFeature(kind: OnlineFeatureKind): HTMLElement {
const { overlay, body } = onlineEnsureFeatureModal(kind);
overlay.hidden = false;
overlay.style.display = '';
return body;
}

// ---- お知らせ ----

function onlineOpenAnnouncements(): void {
if (onlineDialogueBusy()) { showToast('会話が終わってから開いてね'); return; }
onlineEnsureCloudStarted();
const body = onlineShowFeature('announcements');
void onlineRenderAnnouncements(body);
}

// 2026/12/16 修正(点検): 一覧は画像なしで取得し、画像は hasImage のものだけ
// 個別取得する(バックエンドPR #89)。旧応答(imageDataUrl同梱)でも表示できる。
function onlineAnnouncementImageUrl(value: unknown): string {
// 2026/12/16 修正(フロント監査候補3): 改行・空白入りのdata URLも吸収する。
// 形式検証自体は維持し、gifも安全な画像形式として受け付ける。
const url = typeof value === 'string' ? value.replace(/\s+/g, '') : '';
return /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(url) ? url : '';
}

// itemsにnull等が混ざっても一覧全体・未読判定が落ちないようにする。
function onlineAnnouncementItems(result: { status: number; body: any }): any[] | null {
const raw = result.body && Array.isArray(result.body.announcements) ? result.body.announcements : null;
if (!raw) return null;
return raw.filter((item: any) => item && typeof item === 'object' && !Array.isArray(item)).slice(0, 50);
}

// 再描画のたびに画像を再取得しないための小さなキャッシュ(上限つき)。
const onlineAnnouncementImageCache = new Map<string, string>();

function onlineAnnouncementImg(imageUrl: string): HTMLImageElement {
const img = document.createElement('img');
img.className = 'announce-image';
img.src = imageUrl;
img.alt = '';
return img;
}

async function onlineLoadAnnouncementImage(id: string, card: HTMLElement, bodyEl: HTMLElement): Promise<void> {
const cached = onlineAnnouncementImageCache.get(id);
if (cached) {
if (card.isConnected) card.insertBefore(onlineAnnouncementImg(cached), bodyEl);
return;
}
try {
const result = await onlineApi('GET', `/api/v1/announcements/${encodeURIComponent(id)}/image`);
const imageUrl = result.status === 200 && result.body ? onlineAnnouncementImageUrl(result.body.imageDataUrl) : '';
if (!imageUrl) return;
if (onlineAnnouncementImageCache.size >= 20) onlineAnnouncementImageCache.clear();
onlineAnnouncementImageCache.set(id, imageUrl);
if (!card.isConnected) return;
card.insertBefore(onlineAnnouncementImg(imageUrl), bodyEl);
} catch { /* 画像だけ取れなくても本文は出す */ }
}

async function onlineRenderAnnouncements(body: HTMLElement): Promise<void> {
const renderGen = ++onlineAnnouncementsRenderGen;
body.textContent = '';
body.append(onlineFeatureEl2('p', 'online-feature-lead', '運営からのお知らせです。'));
const list = onlineFeatureEl2('div', 'announce-list');
list.append(onlineStateCard('読み込み中……', { loading: true }));
body.append(list);
let result: { status: number; body: any };
try { result = await onlineApi('GET', '/api/v1/announcements?includeImages=false'); }
catch { result = { status: 0, body: null }; }
const items = onlineAnnouncementItems(result);
// 周BX: 古い描画の応答は捨てる。応答前に画面を閉じていたら、見ていない
// お知らせを既読にせず、未読バッジだけ実状態に合わせる。
if (renderGen !== onlineAnnouncementsRenderGen) return;
if (typeof onlineFeatureEls !== 'undefined' && onlineFeatureEls.announcements && onlineFeatureEls.announcements.hidden) {
if (result.status === 200 && items) {
const readNow = onlineLoadJsonSet(ONLINE_READ_KEY);
onlineUpdateBadges(items.some((item: any) => !readNow.has(String(item.id))));
}
return;
}
list.textContent = '';
if (result.status !== 200 || !items) {
list.append(onlineStateCard('お知らせを取得できませんでした。', { onRetry: () => { void onlineRenderAnnouncements(body); } }));
return;
}
if (items.length === 0) list.append(onlineStateCard('お知らせはありません。'));
const read = onlineLoadJsonSet(ONLINE_READ_KEY);
for (const item of items) {
const id = String(item.id);
const unread = !read.has(id);
const card = onlineFeatureEl2('article', `announce-card${unread ? ' unread' : ''}`);
const head = onlineFeatureEl2('div', 'announce-head');
if (unread) {
const dot = onlineFeatureEl2('span', 'announce-unread-dot');
dot.setAttribute('aria-label', '未読');
head.append(dot);
}
head.append(onlineFeatureEl2('span', 'announce-title', String(item.title || '')));
if (unread) head.append(onlineFeatureEl2('span', 'announce-unread-chip', '未読'));
const dateText = onlineFormatDate(item.publishedAt);
if (dateText) head.append(onlineFeatureEl2('span', 'announce-date', dateText));
card.append(head);
const imageUrl = onlineAnnouncementImageUrl(item.imageDataUrl);
if (imageUrl) card.append(onlineAnnouncementImg(imageUrl));
const bodyEl = onlineFeatureEl2('p', 'announce-body', String(item.body || ''));
card.append(bodyEl);
if (!imageUrl && item.hasImage) void onlineLoadAnnouncementImage(id, card, bodyEl);
list.append(card);
read.add(id);
}
onlineSaveJsonSet(ONLINE_READ_KEY, read);
onlineUpdateBadges(false);
}

// ---- プレゼントボックス ----

// 中身表示用: アイテムID→ゲーム内の表示名。付与できるキー(ONLINE_PRESENT_ITEM_KEYS)と対応させる。
const ONLINE_PRESENT_ITEM_NAMES: Record<string, string> = {
potion: 'きずぐすり', potionM: 'いいきずぐすり', potionL: 'すごいきずぐすり', potionMax: 'まんたんぐすり',
revive: 'ふっかつのくすり', reviveM: 'いいふっかつのくすり', reviveMax: 'せいなるふっかつのくすり',
mpPotion: 'MPのくすり', catchInsurance: 'もういっかい！', expBoostBattles: 'けいけんブースト', sweetScent: 'あまい香り',
// 2026/12/10 修正(再点検): 店の品揃えパワーアップ(PR #78)で増えた3種が表示・付与リストから漏れていた
premiumBait: 'とくせいえさ', expBoostGoldBattles: 'けいけんブースト・ゴールド', catchInsuranceGold: 'もういっかい！ゴールド', fullRevivePotion: '金ぴかの完全な復活の薬',
};

// ---- プレゼント拡張(2026/12/10): ダイヤ・装備・家具・キャラの配布 ----
// 装備は「名前つき装備」のカタログで配る。id は効果つき/特技変更は定義キー、
// 名前つきの素の装備は名前そのもの(所持判定 ownsEquipNamed と同じ基準)。
// 専用装備(SIGNATURE_EQUIP_DEFS)は種ごとに複数持てるためカタログに入れない。
interface OnlinePresentEquipEntry {
id: string;
name: string;
part: string;
rarity: number;
effectEquipKey?: string;
skillChangeKey?: string;
specialEffect?: string;
}

function onlinePresentEquipCatalog(): OnlinePresentEquipEntry[] {
const w = window as any;
const entries: OnlinePresentEquipEntry[] = [];
const seenNames = new Set<string>();
const push = (e: OnlinePresentEquipEntry) => {
if (!e.name || seenNames.has(e.name)) return;
seenNames.add(e.name);
entries.push(e);
};
if (Array.isArray(w.EFFECT_EQUIP_DEFS)) {
for (const d of w.EFFECT_EQUIP_DEFS) push({ id: d.key, name: d.name, part: d.part, rarity: d.rarity, effectEquipKey: d.key });
}
if (Array.isArray(w.SKILL_CHANGE_EQUIP_DEFS)) {
for (const d of w.SKILL_CHANGE_EQUIP_DEFS) push({ id: d.key, name: d.name, part: d.part, rarity: d.rarity, skillChangeKey: d.key });
}
const star5 = w.BOSS_STAR5_DROP_TABLE;
if (star5 && typeof star5 === 'object') {
for (const spec of Object.values(star5) as any[]) {
if (!spec || !spec.name) continue;
push({ id: spec.effectEquipKey || spec.name, name: spec.name, part: spec.part, rarity: spec.rarity, effectEquipKey: spec.effectEquipKey });
if (spec.plainName) push({ id: spec.plainName, name: spec.plainName, part: spec.part, rarity: spec.rarity });
}
}
const fixed = w.BOSS_FIXED_DROP_TABLE;
if (fixed && typeof fixed === 'object') {
for (const spec of Object.values(fixed) as any[]) {
if (!spec || !spec.name) continue;
push({ id: spec.effectEquipKey || spec.skillChangeKey || spec.name, name: spec.name, part: spec.part, rarity: spec.rarity, effectEquipKey: spec.effectEquipKey, skillChangeKey: spec.skillChangeKey, specialEffect: spec.specialEffect });
}
}
return entries;
}

function onlinePresentEquipEntry(id: string): OnlinePresentEquipEntry | null {
return onlinePresentEquipCatalog().find(e => e.id === id) || null;
}

function onlinePresentFurnitureDef(key: string): any {
const w = window as any;
if (typeof w.getDecorationItemDef === 'function') return w.getDecorationItemDef(key) || null;
if (Array.isArray(w.DECORATION_ITEM_DEFS)) return w.DECORATION_ITEM_DEFS.find((d: any) => d.key === key) || null;
return null;
}

function onlinePresentSpeciesType(idx: number): any {
const w = window as any;
if (!Array.isArray(w.ENEMY_TYPES)) return null;
if (!Number.isInteger(idx) || idx < 0 || idx >= w.ENEMY_TYPES.length) return null;
return w.ENEMY_TYPES[idx] || null;
}

/** キャラの表示名(レベル指定で進化条件を満たす場合は進化後の名前)。 */
function onlinePresentCharacterLabel(entry: any): string | null {
const type = onlinePresentSpeciesType(Math.floor(Number(entry && entry.speciesIdx)));
if (!type) return null;
const level = (entry && typeof entry.level === 'number' && Number.isFinite(entry.level)) ? Math.floor(entry.level) : null;
const evolveLv = (typeof EVOLVE_LEVEL === 'number') ? EVOLVE_LEVEL : 30;
const canEvolve = (typeof EVOLUTION_ALLOWED_NAMES !== 'undefined')
? EVOLUTION_ALLOWED_NAMES.has(type.name)
: !!type.evolvedBuild;
const evolved = level !== null && level >= evolveLv && canEvolve && !!type.evolvedBuild;
const name = evolved ? (type.evolvedName || type.name) : type.name;
return level !== null ? `${name} Lv${level}` : `${name}（主人公レベル）`;
}

/** 中身(contents / payload)を表示用の文字列リストにする。知らないIDは出さない(付与もされないため)。 */
function onlinePresentContentsParts(contents: any): string[] {
const parts: string[] = [];
if (!contents || typeof contents !== 'object') return parts;
const coins = Math.floor(Number(contents.coins) || 0);
if (coins > 0) parts.push(`コイン ${coins}`);
const diamonds = Math.floor(Number(contents.diamonds) || 0);
if (diamonds > 0) parts.push(`ダイヤ ${diamonds}`);
if (Array.isArray(contents.items)) {
for (const entry of contents.items) {
const name = ONLINE_PRESENT_ITEM_NAMES[String((entry && entry.id) || '')];
const qty = Math.max(0, Math.floor(Number(entry && entry.qty) || 0));
if (name && qty > 0) parts.push(qty > 1 ? `${name}×${qty}` : name);
}
}
if (Array.isArray(contents.equipment)) {
for (const id of contents.equipment) {
const entry = onlinePresentEquipEntry(String(id || ''));
if (entry) parts.push(`装備「${entry.name}」`);
}
}
if (Array.isArray(contents.furniture)) {
for (const key of contents.furniture) {
const def = onlinePresentFurnitureDef(String(key || ''));
if (def) parts.push(`家具「${def.label}」`);
}
}
if (Array.isArray(contents.characters)) {
for (const entry of contents.characters) {
const label = onlinePresentCharacterLabel(entry);
if (label) parts.push(`${label} が仲間になる`);
}
}
return parts;
}

/** 受け取りトースト用に中身を要約する。品目が多いときは先頭3つ＋「など」。 */
function onlinePresentReceivedToast(contents: any, grantedParts?: string[]): string {
const parts = (grantedParts && grantedParts.length > 0) ? grantedParts : onlinePresentContentsParts(contents);
if (parts.length === 0) return 'プレゼントを受け取りました！';
const shown = parts.slice(0, 3).join('、');
return `${shown}${parts.length > 3 ? 'など' : ''}を受け取りました！`;
}

function onlineOpenPresents(): void {
if (onlineDialogueBusy()) { showToast('会話が終わってから開いてね'); return; }
onlineEnsureCloudStarted();
if (!onlineRequireCloud()) return;
const body = onlineShowFeature('presents');
void onlineRenderPresents(body);
}

async function onlineRenderPresents(body: HTMLElement): Promise<void> {
const renderGen = ++onlinePresentsRenderGen;
body.textContent = '';
body.append(onlineFeatureEl2('p', 'online-feature-lead', '受け取れるプレゼントの一覧です。'));
const list = onlineFeatureEl2('div', 'present-list');
list.append(onlineStateCard('読み込み中……', { loading: true }));
body.append(list);
onlineProcessPendingPresentGrants();
let result: { status: number; body: any };
try { result = await onlineApi('GET', '/api/v1/presents'); }
catch { result = { status: 0, body: null }; }
const items = result.body && Array.isArray(result.body.presents) ? result.body.presents : null;
// 周BX: 古い描画の応答で新しい一覧を上書きしない(受け取り済みボタン復活防止)
if (renderGen !== onlinePresentsRenderGen) return;
list.textContent = '';
if (result.status !== 200 || !items) {
list.append(onlineStateCard(result.status === 401
? 'セーブの自動保存を始めると使えます（設定から）。'
: 'プレゼントを取得できませんでした。', result.status === 401 ? undefined : { onRetry: () => { void onlineRenderPresents(body); } }));
return;
}
if (items.length === 0) list.append(onlineStateCard('プレゼントはありません。'));
// 未受取を先に並べる(受け取るものが下に埋もれないように)。同じ組の中はサーバーの順のまま。
const sortedItems = items.slice().sort((a: any, b: any) => Number(!!a.claimed) - Number(!!b.claimed));
for (const item of sortedItems) {
const card = onlineFeatureEl2('div', `present-card${item.claimed ? ' claimed' : ''}`);
const info = onlineFeatureEl2('div', 'present-info');
info.append(onlineFeatureEl2('span', 'present-title', String(item.title || 'プレゼント')));
// 中身が分かるときはカードに出す(受け取り済みでも出す)。旧サーバー応答では contents が無く、何も出ない。
// 1行連結だと品目の切れ目が読み取りにくいため、品目ごとにチップで並べる。
const contentsParts = onlinePresentContentsParts(item.contents);
if (contentsParts.length > 0) {
const contents = onlineFeatureEl2('span', 'present-contents');
contents.append(onlineFeatureEl2('span', 'present-contents-label', '中身：'));
for (const part of contentsParts) contents.append(onlineFeatureEl2('span', 'present-content-chip', part));
info.append(contents);
}
const expiry = onlineFormatDate(item.expiresAt);
if (expiry) {
const remaining = onlineExpiryRemainingText(item.expiresAt);
const expiryEl = onlineFeatureEl2('span', `present-expiry${remaining ? ' expiry-soon' : ''}`, `期限： ${expiry}${remaining}`);
info.append(expiryEl);
}
// 期限切れの未受け取りは30日だけ一覧に残る(受け取ることはできない)
const presentExpired = !item.claimed && (item.expired === true
  || (item.expiresAt && new Date(String(item.expiresAt)).getTime() <= Date.now()));
if (presentExpired) info.append(onlineFeatureEl2('span', 'present-expired-chip', '期限切れ'));
card.append(info);
const actions = onlineFeatureEl2('div', 'present-actions');
if (item.claimed) {
actions.append(onlineFeatureEl2('span', 'present-claimed-chip', '受け取り済み'));
// このセーブへ適用済みなら受け取り直すボタンは出さない。
// セーブに記録が無い(初期化・復旧で中身が入っていない)場合だけ受け取り直せる。
if (!onlinePresentAlreadyGranted(String(item.id))) {
const reclaimBtn = document.createElement('button');
reclaimBtn.type = 'button';
reclaimBtn.className = 'btn present-claim-btn present-reclaim-btn';
reclaimBtn.textContent = '受け取り直す';
reclaimBtn.addEventListener('click', () => { void onlineClaimPresent(item, reclaimBtn); });
actions.append(reclaimBtn);
}
} else if (presentExpired) {
actions.append(onlineFeatureEl2('span', 'present-claimed-chip', '受け取れません'));
} else {
const claimBtn = document.createElement('button');
claimBtn.type = 'button';
claimBtn.className = 'btn present-claim-btn';
claimBtn.textContent = '受け取る';
claimBtn.addEventListener('click', () => { void onlineClaimPresent(item, claimBtn); });
actions.append(claimBtn);
}
card.append(actions);
list.append(card);
}
const hasUnreadAnnouncements = await onlineHasUnreadAnnouncements();
if (renderGen !== onlinePresentsRenderGen) return; // 周BX: 古い描画でバッジを戻さない
onlineUpdateBadges(
hasUnreadAnnouncements,
// 2026/12/14 修正(リリース前点検): カードの期限切れ表示(期限日基準)と
// バッジ判定(expired フラグだけ)が食い違い、受け取れないのにバッジが
// 残ることがあった。表示と同じ基準で未受取を数える。
items.some((item: any) => !item.claimed && item.expired !== true
&& !(item.expiresAt && new Date(String(item.expiresAt)).getTime() <= Date.now())),
);
}

/** プレゼント画面が開いていれば描き直す(受け取り後の反映)。 */
function onlineRerenderPresentsIfOpen(): void {
const overlay = onlineFeatureEls.presents;
if (overlay && !overlay.hidden) {
const body = document.getElementById('presents-body');
if (body) void onlineRenderPresents(body);
} else {
void onlineRefreshBadges();
}
}

// ---- ご意見箱 ----

function onlineOpenFeedback(): void {
if (onlineDialogueBusy()) { showToast('会話が終わってから開いてね'); return; }
onlineEnsureCloudStarted();
if (!onlineRequireCloud()) return;
const body = onlineShowFeature('feedback');
onlineRenderFeedback(body);
}

function onlineRenderFeedback(body: HTMLElement): void {
body.textContent = '';
body.append(onlineFeatureEl2('p', 'online-feature-lead', 'バグの報告や、遊んだ感想を送れます。'));
const form = onlineFeatureEl2('div', 'feedback-form');
const catLabel = onlineFeatureEl2('label', 'feedback-label', 'カテゴリ');
const select = document.createElement('select');
select.className = 'feedback-select';
for (const [value, label] of [['bug', 'バグ報告'], ['opinion', 'ご意見'], ['other', 'その他']] as const) {
const opt = document.createElement('option');
opt.value = value;
opt.textContent = label;
select.append(opt);
}
catLabel.append(select);
form.append(catLabel);
const textLabel = onlineFeatureEl2('label', 'feedback-label', '内容');
textLabel.append(onlineFeatureEl2('span', 'feedback-hint', 'どの画面で・何が起きたか・いつ頃かを書いてもらえると助かります。'));
const textarea = document.createElement('textarea');
textarea.className = 'feedback-textarea';
textarea.maxLength = 1000;
textarea.rows = 5;
textarea.placeholder = '例：ステージ5の村で、門の前で止まってしまいました';
textLabel.append(textarea);
form.append(textLabel);
const meta = onlineFeatureEl2('div', 'feedback-meta');
const count = onlineFeatureEl2('span', 'feedback-count', '0 / 1000');
textarea.addEventListener('input', () => {
count.textContent = `${textarea.value.length} / 1000`;
count.classList.toggle('near-limit', textarea.value.length >= 900);
});
meta.append(count);
form.append(meta);
const sendBtn = document.createElement('button');
sendBtn.type = 'button';
sendBtn.className = 'btn feedback-send-btn';
sendBtn.textContent = '送信する';
const resultEl = onlineFeatureEl2('p', 'feedback-result');
resultEl.setAttribute('role', 'status');
resultEl.setAttribute('aria-live', 'polite');
sendBtn.addEventListener('click', () => { void onlineSendFeedback(select.value, textarea.value, sendBtn, resultEl, textarea); });
form.append(sendBtn, resultEl);
body.append(form);
}

function onlineSetFeedbackResult(resultEl: HTMLElement | undefined, text: string, ok: boolean): void {
if (!resultEl) return;
resultEl.textContent = text;
resultEl.classList.toggle('success', ok);
resultEl.classList.toggle('error', !ok);
}

async function onlineSendFeedback(
category: string,
message: string,
btn: HTMLButtonElement,
resultEl?: HTMLElement,
textarea?: HTMLTextAreaElement,
): Promise<void> {
const text = message.trim();
if (!text) {
showToast('内容を入力してください');
onlineSetFeedbackResult(resultEl, '内容を入力してください。', false);
return;
}
btn.disabled = true;
try {
const result = await onlineApi('POST', '/api/v1/feedback', { category, message: text, clientVersion: '1.3.0' });
if (result.status === 202) {
showToast('送信しました。ありがとうございます！');
onlineSetFeedbackResult(resultEl, '送信しました。ありがとうございます！', true);
if (textarea) {
textarea.value = '';
textarea.dispatchEvent(new Event('input'));
}
btn.disabled = false;
} else {
showToast('送信できませんでした');
onlineSetFeedbackResult(resultEl, '送信できませんでした。少し待ってから、もう一度試してください。', false);
btn.disabled = false;
}
} catch (err) {
showToast('通信に失敗しました。少し待ってから試してね');
onlineSetFeedbackResult(resultEl, '通信に失敗しました。少し待ってから試してね。', false);
btn.disabled = false;
}
}

/** 2026/12/09 追加(会話選択肢の拡大): みんなと対戦/協力ボスの入口を初めて開くときは、
 *  桜餅の案内と3トーンの返事を先に流してから画面を開く。 */
function onlineMaybeShowFirstGuide(kind: 'arena' | 'coop', open: () => void): boolean {
if (!onlineVersusUnlocked()) return false;
const showDialogueFn = (window as any).showDialogue;
if (typeof showDialogueFn !== 'function') return false;
const flags: any = (window as any).storyFlags || (typeof storyFlags !== 'undefined' ? storyFlags : null);
if (!flags) return false;
const key = kind === 'arena' ? 'arenaFirstGuideChoice' : 'coopFirstGuideChoice';
if (flags[key]) return false;
flags[key] = true;
if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
const lines = kind === 'arena' ? [
{ name: '桜餅', text: 'ここは「みんなと対戦」の入口よ。相手はその場にいないけれど、みんなの編成と戦えるの。' },
{
choiceTitle: 'みんなと対戦への へんじ',
choicePrompt: 'なんて返事する？',
choice: [
{ label: '編成を整えて挑む！', tone: 'serious', lines: [
{ name: 'あなた', text: '編成を整えて挑む！' },
{ name: '桜餅', text: 'その意気！ 強い3体を選んで、勝ちに行きましょう。' },
]},
{ label: '楽しそう！', tone: 'normal', lines: [
{ name: 'あなた', text: '楽しそう！' },
{ name: '桜餅', text: 'ふふっ、勝っても負けても記録が残るわよ。' },
]},
{ label: '相手、寝てても勝てる？', tone: 'funny', lines: [
{ name: 'あなた', text: '相手、寝てても勝てる？' },
{ name: '桜餅', text: 'あら、相手の編成はしっかり戦うわよ。油断は禁物よ。' },
]},
],
},
] : [
{ name: '桜餅', text: 'ここは協力ボスの入口よ。みんなで力を合わせて、強いボスに挑むの。参加は1人につき1体だけよ。' },
{
choiceTitle: '協力ボスへの へんじ',
choicePrompt: 'なんて返事する？',
choice: [
{ label: 'みんなで勝とう！', tone: 'serious', lines: [
{ name: 'あなた', text: 'みんなで勝とう！' },
{ name: '桜餅', text: 'その意気！ ボスの大技の予告を見て、力を合わせてね。' },
]},
{ label: '楽しみ！', tone: 'normal', lines: [
{ name: 'あなた', text: '楽しみ！' },
{ name: '桜餅', text: 'ふふっ、スタンプで声をかけ合うと戦いやすいわよ。' },
]},
{ label: '1人でも大丈夫？', tone: 'funny', lines: [
{ name: 'あなた', text: '1人でも大丈夫？' },
{ name: '桜餅', text: 'あら、1人でも挑めるけれど、正面からぶつかるだけでは勝てないわ。工夫が大事よ。' },
]},
],
},
];
showDialogueFn(lines, open);
return true;
}

/** 協力ボスのロビーを開く(初回は案内会話を先に流す)。 */
function onlineOpenCoop(): void {
if (onlineDialogueBusy()) { showToast('会話が終わってから開いてね'); return; }
const cb = (window as any).CoopBattle;
if (!cb) return;
if (onlineMaybeShowFirstGuide('coop', () => onlineOpenCoop())) return;
cb.openLobby();
}

/** 旧入口の互換: セクション名から機能別画面へ振り分ける。 */
function onlineOpenFeature(sectionId?: string): void {
switch (sectionId) {
case 'presents': onlineOpenPresents(); return;
case 'feedback': onlineOpenFeedback(); return;
case 'arena': onlineOpenArena(); return;
case 'coop': onlineOpenCoop(); return;
case 'announce':
case 'announcements':
default:
onlineOpenAnnouncements();
}
}

// ---- プレゼント付与 ----

// 2026/12/09 修正(フェーズ5追加APIの点検): タイトル画面(ゲーム開始前)はセーブが
// まだ読み込まれていないため、付与を変数(coins等)へ足して saveGame すると、
// 初期状態のセーブで本物のセーブを上書きしてしまう。タイトルでは保存済み
// セーブJSONへ直接付与し、ゲーム開始後は変数へ付与してセーブする。
function onlineGameStarted(): boolean {
// 2026/12/10 修正(再点検): 判定は titleScreenOpen フラグを優先する。
// closeTitleScreen はフラグを落としてから processPendingGrants を呼ぶが、
// 表示(display:none)を消すのはその後のため、表示だけで判定すると
// ゲーム開始直後の付与がセーブJSON経路になり、読み込み済みのメモリ値で
// 次のセーブに上書きされて付与分が消えていた。
try { if (typeof titleScreenOpen !== 'undefined') return !titleScreenOpen; } catch (err) { /* 表示判定へ落とす */ }
const el = document.getElementById('title-screen');
if (el) return el.style.display === 'none';
return true;
}

// 2026/12/10 修正(再点検): consumables の全キーと対応させる(とくせいえさ・ゴールド系2種が漏れていた)
const ONLINE_PRESENT_ITEM_KEYS = ['potion', 'revive', 'catchInsurance', 'mpPotion', 'potionM', 'potionL', 'potionMax', 'reviveM', 'reviveMax', 'expBoostBattles', 'sweetScent', 'premiumBait', 'expBoostGoldBattles', 'catchInsuranceGold', 'fullRevivePotion'];

// ---- プレゼント拡張(2026/12/10): 付与計画 ----
// payload を検証して付与計画にする。知らないID・範囲外の値が混ざっていたら
// null を返し、何も付与せず付与済みにもしない(中身が消える事故を防ぐ)。
// 旧クライアントは新しい中身だけのプレゼントを付与できず控え(pending)に残すため、
// 新しいクライアントで開き直せば受け取れる。
interface OnlinePresentPlan {
coins: number;
diamonds: number;
items: { id: string; qty: number }[];
equipment: OnlinePresentEquipEntry[];
furniture: any[];
characters: { speciesIdx: number; level: number | null }[];
}

function onlinePresentPlan(payload: any): OnlinePresentPlan | null {
if (!payload || typeof payload !== 'object') return null;
const plan: OnlinePresentPlan = { coins: 0, diamonds: 0, items: [], equipment: [], furniture: [], characters: [] };
const readAmount = (v: any): number | null => {
if (v === undefined || v === null) return 0;
const n = Number(v);
if (!Number.isFinite(n) || n < 0) return null;
return Math.floor(n);
};
const coins = readAmount(payload.coins);
const diamonds = readAmount(payload.diamonds);
if (coins === null || diamonds === null) return null;
plan.coins = coins;
plan.diamonds = diamonds;
if (payload.items !== undefined) {
if (!Array.isArray(payload.items)) return null;
for (const entry of payload.items) {
const itemId = String((entry && entry.id) || '');
const qty = Math.floor(Number(entry && entry.qty) || 0);
if (!ONLINE_PRESENT_ITEM_KEYS.includes(itemId)) return null;
if (qty > 0) plan.items.push({ id: itemId, qty });
}
}
if (payload.equipment !== undefined) {
if (!Array.isArray(payload.equipment)) return null;
for (const id of payload.equipment) {
const entry = onlinePresentEquipEntry(String(id || ''));
if (!entry) return null;
plan.equipment.push(entry);
}
}
if (payload.furniture !== undefined) {
if (!Array.isArray(payload.furniture)) return null;
for (const key of payload.furniture) {
const def = onlinePresentFurnitureDef(String(key || ''));
if (!def) return null;
plan.furniture.push(def);
}
}
if (payload.characters !== undefined) {
if (!Array.isArray(payload.characters)) return null;
for (const entry of payload.characters) {
const idx = Math.floor(Number(entry && entry.speciesIdx));
if (!onlinePresentSpeciesType(idx)) return null;
let level: number | null = null;
if (entry && entry.level !== undefined && entry.level !== null) {
const lv = Math.floor(Number(entry.level));
if (!Number.isFinite(lv) || lv < 1 || lv > 99) return null;
level = lv;
}
plan.characters.push({ speciesIdx: idx, level });
}
}
const hasAny = plan.coins > 0 || plan.diamonds > 0 || plan.items.length > 0
|| plan.equipment.length > 0 || plan.furniture.length > 0 || plan.characters.length > 0;
return hasAny ? plan : null;
}

/** 装備の重複変換額: どうぐやの売却価格(EQUIP_SELL_PRICE_BY_RARITY)と同額。 */
function onlinePresentEquipConvertCoins(entry: OnlinePresentEquipEntry): number {
const table = (typeof EQUIP_SELL_PRICE_BY_RARITY !== 'undefined') ? EQUIP_SELL_PRICE_BY_RARITY : null;
const price = table ? (table as any)[entry.rarity] : undefined;
return (typeof price === 'number' && price > 0) ? price : 10;
}

/** 家具の重複変換額: どうぐやの価格。売っていない家具(price 0)は100コイン換算。 */
function onlinePresentFurnitureConvertCoins(def: any): number {
return (typeof def.price === 'number' && def.price > 0) ? def.price : 100;
}

function onlinePresentCreateEquipItem(entry: OnlinePresentEquipEntry): any {
const w = window as any;
if (entry.effectEquipKey && typeof w.createEffectEquipItem === 'function') {
const item = w.createEffectEquipItem(entry.effectEquipKey);
if (item) return item;
}
if (typeof w.createFixedEquipItem === 'function') {
return w.createFixedEquipItem({ name: entry.name, part: entry.part, rarity: entry.rarity, specialEffect: entry.specialEffect, skillChangeKey: entry.skillChangeKey, effectEquipKey: entry.effectEquipKey });
}
return null;
}

/**
 * プレゼントのキャラを仲間として生成する。捕獲(battle-commands.ts)と同じ
 * calcRecruitStats を土台にし、レベルぶんの平均成長(HP+4・こうげき+1.5/レベル。
 * gainExp の乱数成長の平均)を足す。進化条件(EVOLVE_LEVEL)を満たせば
 * 進化済みの姿で渡す(gainExp の進化処理と同じ補正)。
 */
function onlineBuildPresentFighter(type: any, level: number): any {
const w = window as any;
const lv = Math.max(1, Math.min(100, Math.floor(level) || 1));
const captureBaseHp = (typeof type.captureBaseHp === 'number') ? type.captureBaseHp : type.baseHp;
const isBossLike = !!(type.bodySlam || type.captureRarityTier);
const stats = (typeof w.calcRecruitStats === 'function')
? w.calcRecruitStats(captureBaseHp, isBossLike)
: { maxHp: Math.round(captureBaseHp * 1.15 * (isBossLike ? 1.3 : 1)), atk: Math.round((5 + captureBaseHp / 9) * (isBossLike ? 1.3 : 1)) };
let maxHp = stats.maxHp + 4 * (lv - 1);
let atk = stats.atk + Math.round(1.5 * (lv - 1));
let rarity = 1;
if (typeof w.rollMonsterCaptureRarity === 'function') {
const rolled = Math.floor(Number(w.rollMonsterCaptureRarity(type)) || 1);
rarity = Math.max(1, Math.min(5, rolled));
}
const mpMax = (typeof w.calcMaxMp === 'function') ? w.calcMaxMp(lv)
: (typeof w.mpMaxForLevel === 'function') ? w.mpMaxForLevel(lv)
: (typeof w.SKILL_MP_MAX !== 'undefined' ? w.SKILL_MP_MAX : 30);
const fighter: any = {
name: type.name,
typeName: type.name,
color: type.color,
hp: maxHp,
maxHp,
atk,
typeRef: type,
element: type.element,
level: lv,
exp: 0,
rarity,
mp: mpMax,
maxMp: mpMax,
equips: { 頭: null, 服: null, 足: null },
};
const evolveLv = (typeof EVOLVE_LEVEL === 'number') ? EVOLVE_LEVEL : 30;
const canEvolve = (typeof EVOLUTION_ALLOWED_NAMES !== 'undefined')
? EVOLUTION_ALLOWED_NAMES.has(type.name)
: !!type.evolvedBuild;
if (lv >= evolveLv && canEvolve && type.evolvedBuild) {
fighter.evolved = true;
fighter.name = type.evolvedName || type.name;
fighter.maxHp += Math.round(fighter.maxHp * 0.3);
fighter.atk += Math.round(fighter.atk * 0.3);
fighter.hp = fighter.maxHp;
if (typeof EVOLVED_SKILL_PROFILES !== 'undefined' && EVOLVED_SKILL_PROFILES[fighter.name]) {
fighter.skillProfile = Object.assign({}, EVOLVED_SKILL_PROFILES[fighter.name]);
}
if (typeof seenEvolvedMonsters !== 'undefined' && seenEvolvedMonsters && typeof seenEvolvedMonsters.add === 'function') {
seenEvolvedMonsters.add(type.name);
}
}
if (typeof w.initFreshness === 'function') w.initFreshness(fighter);
return fighter;
}

/** セーブJSONへ入れる形(serializeMonster と同じ項目)に変換する。 */
function onlinePresentSerializeFighter(fighter: any): any {
return {
typeName: fighter.typeRef ? fighter.typeRef.name : fighter.name,
evolved: !!fighter.evolved,
freshnessElapsedMs: (typeof fighter.freshnessElapsedMs === 'number') ? fighter.freshnessElapsedMs : 0,
freshnessDecayMult: (typeof fighter.freshnessDecayMult === 'number') ? fighter.freshnessDecayMult : 1,
hp: fighter.hp, maxHp: fighter.maxHp, atk: fighter.atk,
level: fighter.level || 1, exp: fighter.exp || 0, rarity: fighter.rarity || 1,
mp: fighter.mp, maxMp: fighter.maxMp,
equips: { 頭: null, 服: null, 足: null },
};
}

interface OnlinePresentGrantResult { granted: boolean; parts: string[] }

// タイトル画面での付与: 保存済みセーブJSONへ直接足す。付与済みの控え
// (presentGrantedIds)も同じ書き込みに入れるので、付与直後に閉じても二重付与にならない。
// 図鑑マイルストーンの判定はゲーム開始後(onlineProcessPendingPresentGrants)に回す。
function onlineGrantPresentToSaveDataDetailed(id: string, payload: any, force: boolean = false): OnlinePresentGrantResult {
const fail: OnlinePresentGrantResult = { granted: false, parts: [] };
const plan = onlinePresentPlan(payload);
if (!plan) return fail;
const key = (typeof SAVE_KEY !== 'undefined') ? SAVE_KEY : 'capture_rpg_save_v1';
let raw: string | null = null;
try { raw = localStorage.getItem(key); } catch (err) { return fail; }
if (!raw) return fail; // セーブがまだ無い。ゲーム開始時に付与する(控えは残す)
let data: any = null;
try { data = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch (err) { return fail; }
if (!data || typeof data !== 'object' || Array.isArray(data)) return fail;
// 2026/12/20 修正(セーブ点検): 未来版セーブへ古い版の理解で直接書き足すと、
// 新しい項目と食い違う内容を同期してしまう。付与は保留のままにして、
// ゲームを更新したあとに付与する(控えは消さない)。
if (typeof isFutureSaveVersion === 'function' && isFutureSaveVersion(data)) return fail;
// 断片JSON({coins:1}等)へ書き足して実セーブらしく見せない。実セーブは
// どの版でも party(配列)と coins(有限数)を必ず持つ(主人公欠落の旧セーブ
// 互換のため trainer は必須にしない)。
if (!Array.isArray(data.party) || typeof data.coins !== 'number' || !Number.isFinite(data.coins)) return fail;
if (!force && ((Array.isArray(data.presentGrantedIds) && data.presentGrantedIds.map(String).includes(id)) || (Array.isArray(data.claimedPresentIds) && data.claimedPresentIds.map(String).includes(id)))) {
const granted = onlineLoadJsonSet(ONLINE_PRESENT_GRANTED_KEY);
granted.add(id);
onlineSaveJsonSet(ONLINE_PRESENT_GRANTED_KEY, granted);
// 2026/12/09 夜間点検で修正: メモリ側の集合にも反映する。反映しないと
// 付与済みの控え(pending)が片付かず、トースト判定も食い違う。
onlinePresentGrantedSet().add(id);
return fail;
}
const parts: string[] = [];
let convertCoins = 0;
if (plan.coins > 0) {
data.coins = (typeof data.coins === 'number' ? data.coins : 0) + plan.coins;
parts.push(`コイン ${plan.coins}`);
}
if (plan.diamonds > 0) {
data.diamonds = (typeof data.diamonds === 'number' ? data.diamonds : 0) + plan.diamonds;
parts.push(`ダイヤ ${plan.diamonds}`);
}
if (plan.items.length > 0) {
if (!data.consumables || typeof data.consumables !== 'object') data.consumables = {};
for (const entry of plan.items) {
data.consumables[entry.id] = (typeof data.consumables[entry.id] === 'number' ? data.consumables[entry.id] : 0) + entry.qty;
const name = ONLINE_PRESENT_ITEM_NAMES[entry.id] || 'どうぐ'; // 未知IDでも英語キーは出さない (2026/12/13 名前点検)
parts.push(entry.qty > 1 ? `${name}×${entry.qty}` : name);
}
}
if (plan.equipment.length > 0) {
if (!Array.isArray(data.equipInventory)) data.equipInventory = [];
for (const entry of plan.equipment) {
const owned = data.equipInventory.some((it: any) => it && ((entry.effectEquipKey && it.effectEquipKey === entry.effectEquipKey)
|| (entry.skillChangeKey && it.skillChangeKey === entry.skillChangeKey) || it.name === entry.name));
if (owned) {
const c = onlinePresentEquipConvertCoins(entry);
convertCoins += c;
parts.push(`装備「${entry.name}」は持っていたのでコイン ${c}に変わりました`);
} else {
const item = onlinePresentCreateEquipItem(entry);
if (!item) return fail;
data.equipInventory.push({
id: item.id, name: item.name, part: item.part, rarity: item.rarity,
hpBonus: item.hpBonus, atkBonus: item.atkBonus, specialEffect: item.specialEffect,
skillChangeKey: item.skillChangeKey, effectEquipKey: item.effectEquipKey,
});
parts.push(`装備「${entry.name}」`);
}
}
}
if (plan.furniture.length > 0) {
if (!data.decorationInventory || typeof data.decorationInventory !== 'object') data.decorationInventory = {};
const placedValues = (data.placedDecorations && typeof data.placedDecorations === 'object') ? Object.values(data.placedDecorations) : [];
const freeKeys = Array.isArray(data.freeDecorations) ? data.freeDecorations.map((r: any) => r && r.itemKey) : [];
for (const def of plan.furniture) {
const owned = (data.decorationInventory[def.key] || 0) > 0 || placedValues.includes(def.key) || freeKeys.includes(def.key);
if (owned) {
const c = onlinePresentFurnitureConvertCoins(def);
convertCoins += c;
parts.push(`家具「${def.label}」は持っていたのでコイン ${c}に変わりました`);
} else {
data.decorationInventory[def.key] = (data.decorationInventory[def.key] || 0) + 1;
parts.push(`家具「${def.label}」`);
}
}
}
if (plan.characters.length > 0) {
if (!Array.isArray(data.party)) data.party = [];
if (!Array.isArray(data.box)) data.box = [];
const trainerLevel = (data.trainer && typeof data.trainer.level === 'number') ? data.trainer.level : 1;
const maxParty = (typeof (window as any).MAX_PARTY === 'number') ? (window as any).MAX_PARTY : 3;
// 2026/12/14 修正(リリース前点検): キャラ生成(calcRecruitStats/calcMaxMp)は
// メモリ側の図鑑・家具ボーナスを読むが、タイトル画面ではセーブ未読み込みで
// 初期値(0)のため、その個体だけボーナス無しで生まれ恒久に弱くなっていた。
// 生成の間だけセーブ側のボーナス値へ差し替え、終わったら元へ戻す
// (進化時の+30%もゲーム開始後経路と同じ土台で計算される)。
const bonusNum = (v: any): number => (typeof v === 'number' && Number.isFinite(v)) ? Math.max(0, v) : 0;
const prevDexHpBonus = (typeof dexHpBonus === 'number') ? dexHpBonus : 0;
const prevDexAtkBonus = (typeof dexAtkBonus === 'number') ? dexAtkBonus : 0;
const decoWindow = window as any;
const prevDeco = (typeof decoWindow.getDecorationBonusApplied === 'function')
? decoWindow.getDecorationBonusApplied() : { hp: 0, atk: 0, mp: 0 };
try {
if (typeof dexHpBonus !== 'undefined') dexHpBonus = bonusNum(data.dexHpBonus);
if (typeof dexAtkBonus !== 'undefined') dexAtkBonus = bonusNum(data.dexAtkBonus);
if (typeof decoWindow.setDecorationBonusApplied === 'function') {
decoWindow.setDecorationBonusApplied(bonusNum(data.decoHpBonusApplied), bonusNum(data.decoAtkBonusApplied), bonusNum(data.decoMpBonusApplied));
}
for (const entry of plan.characters) {
const type = onlinePresentSpeciesType(entry.speciesIdx);
if (!type) return fail;
const fighter = onlineBuildPresentFighter(type, entry.level !== null ? entry.level : trainerLevel);
const serialized = onlinePresentSerializeFighter(fighter);
if (data.party.length < maxParty) data.party.push(serialized);
else data.box.push(serialized);
// 図鑑登録(捕獲不可種も登録する。達成・マイルストーン判定は捕獲可能種だけで数える現行仕様)
if (!Array.isArray(data.caughtMonsters)) data.caughtMonsters = [];
if (!data.caughtMonsters.includes(type.name)) data.caughtMonsters.push(type.name);
if (!Array.isArray(data.discoveredMonsters)) data.discoveredMonsters = [];
if (!data.discoveredMonsters.includes(type.name)) data.discoveredMonsters.push(type.name);
// 2026/12/14 修正(同上): ゲーム開始後経路(markMonsterCaught/recordLoreMaxLevel)と
// 同じく、捕獲回数と図鑑設定の最高レベルもセーブ側へ記録する
if (!data.caughtCounts || typeof data.caughtCounts !== 'object' || Array.isArray(data.caughtCounts)) data.caughtCounts = {};
data.caughtCounts[type.name] = bonusNum(data.caughtCounts[type.name]) + 1;
if (!data.loreMaxLevels || typeof data.loreMaxLevels !== 'object' || Array.isArray(data.loreMaxLevels)) data.loreMaxLevels = {};
data.loreMaxLevels[type.name] = Math.max(bonusNum(data.loreMaxLevels[type.name]), fighter.level || 1);
if (fighter.evolved) {
if (!Array.isArray(data.seenEvolvedMonsters)) data.seenEvolvedMonsters = [];
if (!data.seenEvolvedMonsters.includes(type.name)) data.seenEvolvedMonsters.push(type.name);
}
parts.push(`${fighter.name} Lv.${fighter.level} が仲間になりました`);
}
} finally {
if (typeof dexHpBonus !== 'undefined') dexHpBonus = prevDexHpBonus;
if (typeof dexAtkBonus !== 'undefined') dexAtkBonus = prevDexAtkBonus;
if (typeof decoWindow.setDecorationBonusApplied === 'function') {
decoWindow.setDecorationBonusApplied(prevDeco.hp || 0, prevDeco.atk || 0, prevDeco.mp || 0);
}
}
}
if (convertCoins > 0) {
data.coins = (typeof data.coins === 'number' ? data.coins : 0) + convertCoins;
}
if (parts.length === 0) return fail;
data.presentGrantedIds = [...(Array.isArray(data.presentGrantedIds) ? data.presentGrantedIds.map(String) : []), id];
// H-5: セーブ側の付与済み記録(claimedPresentIds)にも残し、読み込み後の判定と一致させる
data.claimedPresentIds = [...(Array.isArray(data.claimedPresentIds) ? data.claimedPresentIds.map(String) : []), id];
data.savedAt = Date.now();
data.updatedAt = Date.now();
const next = JSON.stringify(data);
try {
// 2026/12/14 修正(セーブ候補3): 控えと保存時刻の書き込み失敗(容量不足)で
// プレゼント付与の本体保存まで止めない。本体の失敗は従来どおり失敗扱い
try { localStorage.setItem(`${key}_backup`, raw); } catch (err) { /* 控えは書けなくても本体を優先する */ }
localStorage.setItem(key, next);
// 2026/12/15 修正(複数タブ対策の追随): 自分が書いた内容を基準にする。
// 更新しないと saveGame の複数タブ判定が「別タブの更新」とみなして、
// 以後の保存をすべて止めてしまう(進行が保存されなくなる)。
(window as any).__kuutabiLastKnownSaveData = next;
try { localStorage.setItem(`${key}_savedAt`, String(Date.now())); } catch (err) { /* noop */ }
} catch (err) { return fail; }
const granted = onlineLoadJsonSet(ONLINE_PRESENT_GRANTED_KEY);
granted.add(id);
onlineSaveJsonSet(ONLINE_PRESENT_GRANTED_KEY, granted);
// セーブJSONへ付与した分はメモリ側の記録にも反映する(受け取り直しボタンの出し分け用)
onlinePresentGrantedSet().add(id);
const cs = onlineCloud();
if (cs && typeof cs.onLocalSave === 'function') cs.onLocalSave(next);
return { granted: true, parts };
}

function onlineGrantPresentToSaveData(id: string, payload: any, force: boolean = false): boolean {
return onlineGrantPresentToSaveDataDetailed(id, payload, force).granted;
}

function onlineGrantPresentDetailed(item: any, force: boolean = false): OnlinePresentGrantResult {
// H-5: 付与済み判定はセーブ側の記録(claimedPresentIds)で行う。
// 旧 localStorage 記録が残っていれば先に取り込んでから判定する。
// force はサーバーが新規受け取りを記録した直後(200応答)だけに使う:
// サーバー側の受け取り記録が正であり、セーブ側の記録が残っていても付与する。
const fail: OnlinePresentGrantResult = { granted: false, parts: [] };
onlineMigratePresentGranted();
const granted = onlinePresentGrantedSet();
const id = String(item.id);
if (!force && granted.has(id)) return fail;
const payload = item.payload || {};
if (!onlineGameStarted()) return onlineGrantPresentToSaveDataDetailed(id, payload, force);
const plan = onlinePresentPlan(payload);
if (!plan) return fail;
const w = window as any;
// ゲーム開始後: 変数へ付与 → 付与済み記録を入れてセーブ、の順にする
// (付与と記録を同じ書き込みで確定させ、セーブ失敗時は全部戻す)。
// 戻せるよう、触る状態は先に控えておく。
const bag = (typeof consumables !== 'undefined' && consumables) ? consumables : w.consumables;
const partyArr: any[] = Array.isArray(w.party) ? w.party : [];
const boxArr: any[] = Array.isArray(w.box) ? w.box : [];
const snapshot = {
coins: (typeof w.coins === 'number') ? w.coins : 0,
diamonds: (typeof w.diamonds === 'number') ? w.diamonds : 0,
consumables: bag ? { ...bag } : null,
equipInventoryLength: Array.isArray(w.playerEquipInventory) ? w.playerEquipInventory.length : 0,
decorationInventory: (typeof w.decorationInventory === 'object' && w.decorationInventory) ? { ...w.decorationInventory } : null,
party: [...partyArr],
box: [...boxArr],
caughtMonsters: (typeof caughtMonsters !== 'undefined' && caughtMonsters && typeof caughtMonsters.forEach === 'function') ? new Set(caughtMonsters) : null,
discoveredMonsters: (typeof discoveredMonsters !== 'undefined' && discoveredMonsters && typeof discoveredMonsters.forEach === 'function') ? new Set(discoveredMonsters) : null,
seenEvolvedMonsters: (typeof seenEvolvedMonsters !== 'undefined' && seenEvolvedMonsters && typeof seenEvolvedMonsters.forEach === 'function') ? new Set(seenEvolvedMonsters) : null,
loreMaxLevels: (typeof loreMaxLevels === 'object' && loreMaxLevels) ? { ...loreMaxLevels } : null,
caughtCounts: (typeof caughtCounts === 'object' && caughtCounts) ? { ...caughtCounts } : null,
};
const restoreSnapshot = () => {
w.coins = snapshot.coins;
w.diamonds = snapshot.diamonds;
if (bag && snapshot.consumables) {
for (const k of Object.keys(bag)) delete bag[k];
Object.assign(bag, snapshot.consumables);
}
if (Array.isArray(w.playerEquipInventory)) w.playerEquipInventory.length = snapshot.equipInventoryLength;
if (snapshot.decorationInventory && typeof w.decorationInventory === 'object' && w.decorationInventory) {
for (const k of Object.keys(w.decorationInventory)) delete w.decorationInventory[k];
Object.assign(w.decorationInventory, snapshot.decorationInventory);
}
partyArr.length = 0; partyArr.push(...snapshot.party);
boxArr.length = 0; boxArr.push(...snapshot.box);
const restoreSet = (target: any, snap: Set<string> | null) => {
if (!target || !snap || typeof target.clear !== 'function') return;
target.clear();
snap.forEach(v => target.add(v));
};
restoreSet((typeof caughtMonsters !== 'undefined') ? caughtMonsters : null, snapshot.caughtMonsters);
restoreSet((typeof discoveredMonsters !== 'undefined') ? discoveredMonsters : null, snapshot.discoveredMonsters);
restoreSet((typeof seenEvolvedMonsters !== 'undefined') ? seenEvolvedMonsters : null, snapshot.seenEvolvedMonsters);
if (snapshot.loreMaxLevels && typeof loreMaxLevels === 'object' && loreMaxLevels) {
for (const k of Object.keys(loreMaxLevels)) delete loreMaxLevels[k];
Object.assign(loreMaxLevels, snapshot.loreMaxLevels);
}
// 2026/12/17 修正: 保存失敗の巻き戻しで捕獲回数だけ残っていた
if (snapshot.caughtCounts && typeof caughtCounts === 'object' && caughtCounts) {
for (const k of Object.keys(caughtCounts)) delete caughtCounts[k];
Object.assign(caughtCounts, snapshot.caughtCounts);
}
};
const parts: string[] = [];
let convertCoins = 0;
const newPartyFighters: any[] = [];
let dexFirstCatch = false;
try {
if (plan.coins > 0) {
if (typeof w.coins !== 'number') throw new Error('present-ungrantable');
w.coins += plan.coins;
parts.push(`コイン ${plan.coins}`);
}
if (plan.diamonds > 0) {
if (typeof w.diamonds !== 'number') throw new Error('present-ungrantable');
w.diamonds += plan.diamonds;
parts.push(`ダイヤ ${plan.diamonds}`);
}
for (const entry of plan.items) {
if (!bag || typeof bag[entry.id] !== 'number') throw new Error('present-ungrantable');
bag[entry.id] += entry.qty;
const name = ONLINE_PRESENT_ITEM_NAMES[entry.id] || 'どうぐ'; // 未知IDでも英語キーは出さない (2026/12/13 名前点検)
parts.push(entry.qty > 1 ? `${name}×${entry.qty}` : name);
}
for (const entry of plan.equipment) {
const inv: any[] = Array.isArray(w.playerEquipInventory) ? w.playerEquipInventory : [];
const owned = inv.some((it: any) => it && ((entry.effectEquipKey && it.effectEquipKey === entry.effectEquipKey)
|| (entry.skillChangeKey && it.skillChangeKey === entry.skillChangeKey) || it.name === entry.name));
if (owned) {
const c = onlinePresentEquipConvertCoins(entry);
convertCoins += c;
parts.push(`装備「${entry.name}」は持っていたのでコイン ${c}に変わりました`);
} else {
const equipItem = onlinePresentCreateEquipItem(entry);
if (!equipItem) throw new Error('present-ungrantable');
inv.push(equipItem);
parts.push(`装備「${entry.name}」`);
}
}
for (const def of plan.furniture) {
const owned = (typeof w.hasDecorationKind === 'function')
? w.hasDecorationKind(def.key)
: (typeof w.getDecorationOwnedCount === 'function' ? w.getDecorationOwnedCount(def.key) > 0 : false);
if (owned) {
const c = onlinePresentFurnitureConvertCoins(def);
convertCoins += c;
parts.push(`家具「${def.label}」は持っていたのでコイン ${c}に変わりました`);
} else {
if (typeof w.decorationInventory !== 'object' || !w.decorationInventory) throw new Error('present-ungrantable');
w.decorationInventory[def.key] = (w.decorationInventory[def.key] || 0) + 1;
parts.push(`家具「${def.label}」`);
}
}
for (const entry of plan.characters) {
const type = onlinePresentSpeciesType(entry.speciesIdx);
if (!type) throw new Error('present-ungrantable');
const trainerLevel = (w.TRAINER && typeof w.TRAINER.level === 'number') ? w.TRAINER.level : 1;
const fighter = onlineBuildPresentFighter(type, entry.level !== null ? entry.level : trainerLevel);
const maxParty = (typeof w.MAX_PARTY === 'number') ? w.MAX_PARTY : 3;
if (partyArr.length < maxParty) {
partyArr.push(fighter);
newPartyFighters.push(fighter);
} else {
boxArr.push(fighter);
}
// 図鑑登録(捕獲不可種も登録する。達成・マイルストーン判定は捕獲可能種だけで数える現行仕様)
if (typeof w.markMonsterCaught === 'function') {
if (w.markMonsterCaught(type.name)) dexFirstCatch = true;
}
if (typeof w.recordLoreMaxLevel === 'function') w.recordLoreMaxLevel(type.name, fighter.level);
parts.push(`${fighter.name} Lv.${fighter.level} が仲間になりました`);
}
if (convertCoins > 0) {
if (typeof w.coins !== 'number') throw new Error('present-ungrantable');
w.coins += convertCoins;
}
} catch (err) {
restoreSnapshot();
return fail;
}
if (parts.length === 0) { restoreSnapshot(); return fail; }
// 2026/12/10 修正(セーブ上書き経路の横展開点検): 付与済み記録をセーブ前に
// 集合へ入れ、付与と記録を同じセーブ書き込みで確定させる。セーブ後に
// 記録すると、そのセーブには記録が入らず、次回セーブ前に閉じると
// 再読み込み後に未付与と判定されて二重付与になる。セーブに失敗したら
// 記録も一緒に戻す(控え(pending)から再付与できる)。
granted.add(id);
let saved = true;
try { saved = (typeof w.saveGame === 'function') ? w.saveGame(false) : true; } catch (err) { saved = false; }
if (!saved) {
// セーブできなかったら付与を取り消して、次回に回す
granted.delete(id);
restoreSnapshot();
return fail;
}
// H-5: 正はセーブ側の記録(saveGame で保存・クラウド同期される)。
// 旧 localStorage へも併記し、旧クライアントへ戻っても二重付与しないようにする。
onlineSaveJsonSet(ONLINE_PRESENT_GRANTED_KEY, granted);
// セーブ確定後の反映(追従モデル・図鑑マイルストーン・家具コンプリート)。
// マイルストーンは内部でセーブするが、付与済み記録は既に確定済みなので二重付与にはならない。
for (const fighter of newPartyFighters) {
if (fighter.typeRef && typeof w.addFieldFollower === 'function') {
try { w.addFieldFollower(fighter.typeRef, fighter); } catch (err) { /* 追従モデルは次回読み込みで作り直される */ }
}
}
if (dexFirstCatch && typeof w.checkDexMilestones === 'function') w.checkDexMilestones();
if (plan.furniture.length > 0 && typeof w.checkDecorationCollectionMilestones === 'function') w.checkDecorationCollectionMilestones();
if (typeof w.updatePartyPanel === 'function') w.updatePartyPanel();
if (typeof w.updateCurrencyUI === 'function') w.updateCurrencyUI();
return { granted: true, parts };
}

function onlineGrantPresentIfNeeded(item: any, force: boolean = false): boolean {
return onlineGrantPresentDetailed(item, force).granted;
}

const ONLINE_PRESENT_PENDING_KEY = 'kuutabi_present_pending_v1';

function onlinePresentGrantedIds(): string[] {
// 付与済み判定の正はセーブ側の記録。旧 localStorage 記録は移行元としてのみ使う
return [...onlinePresentGrantedSet()];
}

/**
 * 2026/12/09 夜間点検で追加: このプレゼントがこのセーブへ付与済みかどうかを、
 * セーブ側の記録まで見て判定する。タイトル画面ではセーブ読み込み前で
 * メモリ側の集合が空のため、集合だけ見ると「付与済みなのに未付与」と誤判定し、
 * 付与されていないのに受け取りトーストが出ていた。
 */
function onlinePresentAlreadyGranted(id: string): boolean {
onlineMigratePresentGranted();
if (onlinePresentGrantedSet().has(id)) return true;
try {
const key = (typeof SAVE_KEY !== 'undefined') ? SAVE_KEY : 'capture_rpg_save_v1';
const raw = localStorage.getItem(key);
if (!raw) return false;
const data = JSON.parse(raw);
return !!data && ((Array.isArray(data.claimedPresentIds) && data.claimedPresentIds.map(String).includes(id))
|| (Array.isArray(data.presentGrantedIds) && data.presentGrantedIds.map(String).includes(id)));
} catch (err) { return false; }
}

function onlineProcessPendingPresentGrants(): void {
try {
const raw = localStorage.getItem(ONLINE_PRESENT_PENDING_KEY);
if (!raw) {
// 控えが無くても、タイトル画面付与分の図鑑マイルストーン追いつきは行う(下の共通処理へ)
throw { __presentNoPending: true };
}
const pending = JSON.parse(raw) as Record<string, any>;
let changed = false;
for (const [id, payload] of Object.entries(pending)) {
// H-5: セーブ側の記録に既にあるものは付与済みとして控えを片付ける
if (onlineGrantPresentIfNeeded({ id, payload }) || onlinePresentGrantedSet().has(id)) {
delete pending[id];
changed = true;
} else if (onlinePresentGrantedIds().includes(id)) {
// 付与済みの控えは残さない
delete pending[id];
changed = true;
}
}
if (changed) localStorage.setItem(ONLINE_PRESENT_PENDING_KEY, JSON.stringify(pending));
} catch (err) { /* noop */ }
// 2026/12/10 追加(プレゼント拡張): タイトル画面でセーブJSONへ付与したキャラの
// 図鑑マイルストーン判定は、ゲーム開始後のここで追いつかせる(冪等)。
if (onlineGameStarted() && typeof (window as any).checkDexMilestones === 'function') {
try { (window as any).checkDexMilestones(); } catch (err) { /* 次回に回す */ }
}
}

/** H-5: alreadyClaimed 応答からの救済用に、付与内容(payload)を探す */
function onlinePresentPayloadForRescue(item: any, resultBody: any): any | null {
  const fromJson = (raw: any): any | null => {
    if (!raw) return null;
    if (typeof raw === 'object') return raw;
    try { const parsed = JSON.parse(String(raw)); return (parsed && typeof parsed === 'object') ? parsed : null; } catch (err) { return null; }
  };
  const fromBody = fromJson(resultBody && resultBody.payloadJson) || fromJson(resultBody && resultBody.payload);
  if (fromBody) return fromBody;
  // 200応答を受け取った直後に閉じた場合の控え(pending)が残っていればそれを使う
  try {
    const raw = localStorage.getItem(ONLINE_PRESENT_PENDING_KEY);
    if (raw) {
      const pending = JSON.parse(raw) as Record<string, any>;
      if (pending && pending[String(item.id)]) return pending[String(item.id)];
    }
  } catch (err) { /* noop */ }
  const fromItem = fromJson(item && item.payloadJson) || fromJson(item && item.payload);
  if (fromItem) return fromItem;
  // 2026/12/10 修正(再点検): カード表示に使っている item.contents も候補にする。
  // 409応答に payloadJson が無く contents だけが来る形では救済が効かなかった。
  // contents の形は payload と同じ {coins, items:[{id,qty}]}。
  return fromJson(item && item.contents);
}

async function onlineClaimPresent(item: any, btn?: HTMLButtonElement): Promise<void> {
// 通信中はボタンを止めて「受け取り中…」と出す(二重押しの手応えなしを防ぐ)。
// 付与の仕組み自体は変えない(サーバー側の二重付与防止は従来どおり)。
// 2026/12/26修正(周BX): 再描画で別ボタンになっても同じIDへ並行POSTしない
// よう、ID単位でも通信中を記録する(閉じて開き直した場合も含む)。
const claimId = String(item && item.id);
if (onlinePresentClaimingIds.has(claimId)) return;
let restoreBtn: (() => void) | null = null;
if (btn) {
if (btn.disabled) return;
const label = btn.textContent;
btn.disabled = true;
btn.setAttribute('aria-busy', 'true');
btn.textContent = '受け取り中……';
restoreBtn = () => {
btn.disabled = false;
btn.removeAttribute('aria-busy');
btn.textContent = label;
};
}
onlinePresentClaimingIds.add(claimId);
try {
const result = await onlineApi('POST', `/api/v1/presents/${item.id}/claim`, {});
if (result.status === 200) {
// 付与の前に中身を控えておく（付与前に閉じても次回起動で付与できる）
let payload: any = {};
try { payload = JSON.parse(result.body.payloadJson || '{}'); } catch (err) { payload = {}; }
try {
const raw = localStorage.getItem(ONLINE_PRESENT_PENDING_KEY);
const pending = raw ? JSON.parse(raw) : {};
pending[String(item.id)] = payload;
localStorage.setItem(ONLINE_PRESENT_PENDING_KEY, JSON.stringify(pending));
} catch (err) { /* noop */ }
// 2026/12/09 夜間点検で修正: 付与済み判定はセーブ側の記録まで見る
// (メモリ側の集合だけだと、タイトル画面で付与済みを未付与と誤判定する)
const grantedBefore = onlinePresentAlreadyGranted(String(item.id));
// サーバーが新規受け取りを記録した直後(alreadyClaimed でない200)だけ、
// セーブ側の記録が残っていても付与する。受け取り済み応答では救済判定に任せる。
const isFreshClaim = !(result.body && result.body.alreadyClaimed);
const grantResult = onlineGrantPresentDetailed({ id: item.id, payload }, isFreshClaim);
const grantedNow = grantResult.granted;
if (grantedNow) {
try {
const raw = localStorage.getItem(ONLINE_PRESENT_PENDING_KEY);
if (raw) {
const pending = JSON.parse(raw);
delete pending[String(item.id)];
localStorage.setItem(ONLINE_PRESENT_PENDING_KEY, JSON.stringify(pending));
}
} catch (err) { /* noop */ }
} else {
onlineProcessPendingPresentGrants();
}
// トーストは「今回実際に付与したか」で出す。付与されず、セーブ側に記録が
// ある場合は「受け取り済みでした」。どちらでもない場合は付与保留(pending)で
// ゲーム開始時に付与されるため、受け取りトーストを出す。
const alreadyGranted = grantedBefore || onlinePresentAlreadyGranted(String(item.id));
showToast(grantedNow ? onlinePresentReceivedToast(payload, grantResult.parts) : (alreadyGranted ? '受け取り済みでした' : onlinePresentReceivedToast(payload)));
onlineRerenderPresentsIfOpen();
} else if (result.status === 409 || (result.body && (result.body.errorCode === 'already_claimed' || result.body.errorCode === 'alreadyClaimed'))) {
// サーバー側は受け取り済み。控えが残っていればここで付与する
onlineProcessPendingPresentGrants();
// H-5: 応答喪失からの救済。サーバーは受け取り済みでも、セーブに記録が無ければ
// 付与内容が分かる範囲で一度だけ付与して記録する(記録があれば付与しない)。
const payload = onlinePresentPayloadForRescue(item, result.body);
let rescued = false;
let rescueParts: string[] = [];
if (payload) {
const rescueResult = onlineGrantPresentDetailed({ id: item.id, payload });
rescued = rescueResult.granted;
rescueParts = rescueResult.parts;
if (rescued) {
try {
const raw = localStorage.getItem(ONLINE_PRESENT_PENDING_KEY);
if (raw) {
const pending = JSON.parse(raw);
delete pending[String(item.id)];
localStorage.setItem(ONLINE_PRESENT_PENDING_KEY, JSON.stringify(pending));
}
} catch (err) { /* noop */ }
}
}
// 2026/12/09 効果音見直し: プレゼント受け取り成功にファンファーレを付けた
if (rescued && typeof (window as any).SFX !== 'undefined' && typeof (window as any).SFX.fanfare === 'function') (window as any).SFX.fanfare();
showToast(rescued ? onlinePresentReceivedToast(payload, rescueParts) : '受け取り済みでした');
onlineRerenderPresentsIfOpen();
} else if (result.status === 410) {
showToast('このプレゼントは期限切れです');
onlineRerenderPresentsIfOpen();
} else {
showToast('受け取れませんでした。少し待ってから試してね');
}
} catch (err) {
showToast('通信に失敗しました。少し待ってから試してね');
} finally {
onlinePresentClaimingIds.delete(claimId);
if (restoreBtn) restoreBtn();
}
}

// ---- アリーナ ----

function onlineFighterSnapshot(f: any): any {
// 2026/12/08 変更(協力戦闘統合): 協力と共通のスナップショット形に寄せた。
// 属性・技・速さ・進化・お絵かき見た目まで持つので、相手の再現が正確になる。
// partyJson は不透明文字列なので後方互換はクライアント側で吸収する
// (旧形式の相手編成は coopNormalizeSnapshot 相当の既定値で読む)。
if (typeof (window as any).buildSharedFighterSnapshot === 'function') {
const snap = (window as any).buildSharedFighterSnapshot(f, '');
return { ...snap, exp: 0 };
}
const typeName = (f.typeRef && f.typeRef.name) || f.typeName || f.name;
return {
typeName,
name: f.name,
level: f.level || 1,
maxHp: Math.max(1, Math.round(f.maxHp || f.hp || 1)),
hp: Math.max(1, Math.round(f.maxHp || f.hp || 1)),
atk: Math.max(0, Math.round(f.atk || 0)),
maxMp: Math.max(0, Math.round(f.maxMp || 0)),
mp: Math.max(0, Math.round(f.maxMp || 0)),
exp: 0,
};
}

/**
 * H-3: アリーナ登録スナップショットをサーバー検証(validateParty)に適合させる。
 * 制約: 配列1〜3体、typeName 64字以内、level 1〜300、maxHp 1〜100万、
 * hp は maxHp の2倍以内、atk/maxMp/mp 0〜10万、exp 0〜1億、
 * 任意の文字列20,000字以内、partyJson全体32KB以内。
 * 範囲外の数値は丸め、長い文字列は切り詰める(画像系は切り詰めると壊れるので落とす)。
 */
function onlineClampInt(value: any, min: number, max: number, fallback: number): number {
const n = Math.round(Number(value));
if (!Number.isFinite(n)) return fallback;
return Math.max(min, Math.min(max, n));
}

function onlineSanitizeArenaValue(value: any, key: string): any {
if (typeof value === 'string') {
if (value.length <= 20000) return value;
// 画像のdataURLは途中で切ると壊れるため、収まらない場合は落とす(色情報で再現する)
if (key === 'imageDataUrl' || key === 'iconUrl') return undefined;
return value.slice(0, 20000);
}
if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
if (Array.isArray(value)) return value.map((v) => onlineSanitizeArenaValue(v, key));
if (value && typeof value === 'object') {
const out: any = {};
for (const [k, v] of Object.entries(value)) {
const sanitized = onlineSanitizeArenaValue(v, k);
if (sanitized !== undefined) out[k] = sanitized;
}
return out;
}
return value;
}

function onlineSanitizeArenaSnapshot(raw: any): any {
const snap = onlineSanitizeArenaValue(raw && typeof raw === 'object' ? { ...raw } : {}, '');
const maxHp = onlineClampInt(snap.maxHp ?? snap.hp, 1, 1000000, 1);
snap.typeName = String(snap.typeName || snap.name || 'なかま').slice(0, 64);
// loop13: 旧名で登録された編成を新名へ寄せる(名前が種族名そのままなら表示名も)
if (typeof (window as any).resolveMonsterTypeNameAlias === 'function') {
  const resolvedType = (window as any).resolveMonsterTypeNameAlias(snap.typeName);
  if (snap.name === snap.typeName) snap.name = resolvedType;
  snap.typeName = resolvedType;
}
snap.name = String(snap.name || snap.typeName).slice(0, 20000);
snap.level = onlineClampInt(snap.level, 1, 300, 1);
snap.maxHp = maxHp;
snap.hp = onlineClampInt(snap.hp ?? maxHp, 1, maxHp * 2, maxHp);
snap.atk = onlineClampInt(snap.atk, 0, 100000, 0);
snap.maxMp = onlineClampInt(snap.maxMp, 0, 100000, 0);
snap.mp = onlineClampInt(snap.mp ?? snap.maxMp, 0, 100000, snap.maxMp);
snap.exp = onlineClampInt(snap.exp, 0, 100000000, 0);
if (typeof snap.spd === 'number') snap.spd = onlineClampInt(snap.spd, 0, 100000, 0);
if (typeof snap.speed === 'number') snap.speed = onlineClampInt(snap.speed, 0, 100000, 0);
if (snap.skill && typeof snap.skill === 'object') {
snap.skill.mpCost = onlineClampInt(snap.skill.mpCost, 0, 100000, 0);
}
return snap;
}

function onlineArenaPartyJsonBytes(snaps: any[]): number {
const json = JSON.stringify(snaps);
return (typeof TextEncoder !== 'undefined') ? new TextEncoder().encode(json).length : json.length;
}

/**
 * H-3: 登録用スナップショット配列を整える(検証適合＋予算ガード)。
 * 全体30KBを超えたら画像から順に落とす(coopApplySnapshotBudget と二重で効かせる)。
 */
function onlinePrepareArenaParty(snaps: any[]): any[] {
// 主人公+仲間3体の最大4体(2026/12/09 4対4化)
let prepared = (Array.isArray(snaps) ? snaps.slice(0, 4) : []).map(onlineSanitizeArenaSnapshot);
if (typeof (window as any).coopApplySnapshotBudget === 'function') {
prepared = (window as any).coopApplySnapshotBudget(prepared, 30000);
}
// 予算ガードの保険: 画像を落としても30KBを超える場合は、説明文・お絵かき詳細の順に落とす
const dropKeys: Array<(s: any) => void> = [
(s) => { if (s.drawn) { s.drawn.imageDataUrl = undefined; s.drawn.iconUrl = undefined; } },
(s) => { if (s.skill) s.skill.desc = ''; },
(s) => { s.drawn = null; },
];
for (const drop of dropKeys) {
if (onlineArenaPartyJsonBytes(prepared) <= 30000) break;
prepared.forEach(drop);
}
return prepared.map(onlineSanitizeArenaSnapshot);
}

/**
 * H-3: お絵かき画像を20,000文字以内に縮小する。縮小できない場合は空文字を返し、
 * 呼び出し側で画像を落として色情報(ブロブモデル)で再現する。
 */
function onlineShrinkImageDataUrl(dataUrl: string, maxLength = 18000): Promise<string> {
return new Promise((resolve) => {
if (typeof dataUrl !== 'string' || !dataUrl) { resolve(''); return; }
if (dataUrl.length <= maxLength) { resolve(dataUrl); return; }
let settled = false;
const done = (v: string) => { if (!settled) { settled = true; resolve(v); } };
const timer = setTimeout(() => done(''), 1500);
try {
const img = new Image();
img.onload = () => {
try {
const sizes = [160, 120, 96, 64];
for (const size of sizes) {
const scale = Math.min(1, size / Math.max(1, img.naturalWidth || img.width || size), size / Math.max(1, img.naturalHeight || img.height || size));
const canvas = document.createElement('canvas');
canvas.width = Math.max(1, Math.round((img.naturalWidth || size) * scale));
canvas.height = Math.max(1, Math.round((img.naturalHeight || size) * scale));
const ctx = canvas.getContext('2d');
if (!ctx) break;
ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
const out = canvas.toDataURL('image/jpeg', 0.72);
if (out && out.length <= maxLength) { clearTimeout(timer); done(out); return; }
}
clearTimeout(timer);
done('');
} catch (err) { clearTimeout(timer); done(''); }
};
img.onerror = () => { clearTimeout(timer); done(''); };
img.src = dataUrl;
} catch (err) { clearTimeout(timer); done(''); }
});
}

/** H-3: PUT /api/v1/arena/party のエラー表示文(ステータスとerrorCodeで分岐) */
function onlineArenaRegisterErrorMessage(status: number, body: any): string {
const code = body && typeof body.errorCode === 'string' ? body.errorCode : '';
if (status === 403 || code === 'save_not_eligible') {
return '今のセーブは検証を通っていないため登録できません。設定の「今すぐ保存」で一度保存してから、開き直して試してください';
}
if (status === 400 && code === 'invalid_party') {
return '編成データが登録条件に合いませんでした。仲間の編成を変えて、もう一度試してください';
}
if (status === 400) return '登録できませんでした。編成データを確認してください';
if (status === 401) return 'セーブの自動保存を始めると使えます（設定から）';
return '登録できませんでした';
}

let onlineArenaRegisterInFlight = false;
async function onlineRegisterArenaParty(): Promise<void> {
if (!onlineVersusUnlocked()) { showToast(onlineVersusLockedText()); return; }
// 周AH: 登録ボタンの二重押しで同じ編成を二重送信しない
if (onlineArenaRegisterInFlight) return;
onlineArenaRegisterInFlight = true;
try {
await onlineRegisterArenaPartyInner();
} finally {
onlineArenaRegisterInFlight = false;
}
}
async function onlineRegisterArenaPartyInner(): Promise<void> {
const partyNow: any[] = (typeof (window as any).party!== 'undefined')? (window as any).party: [];
if (!partyNow.length) { showToast('仲間がまだいません。仲間を増やしてから登録してください'); return;}
const seqAtStart = onlineArenaViewSeq;
// 主人公も編成に含める(相手側も主人公入りの4対4。2026/12/09 ユーザー決定)
const trainerNow = (window as any).TRAINER;
const fighters = trainerNow ? [trainerNow, ...partyNow.slice(0, 3)] : partyNow.slice(0, 3);
const snapshots = fighters.map(onlineFighterSnapshot);
// H-3: 生成側で落とされた大きなお絵かき画像は、縮小して収めることを試みる
for (let i = 0; i < fighters.length; i++) {
const f = fighters[i];
const snap = snapshots[i];
const visual = f && f.isDrawnAlly && f.typeRef ? f.typeRef.drawnVisual : null;
if (snap && snap.drawn && visual && typeof visual.imageDataUrl === 'string' && visual.imageDataUrl) {
if (!snap.drawn.imageDataUrl) {
const shrunk = await onlineShrinkImageDataUrl(visual.imageDataUrl);
if (shrunk) snap.drawn.imageDataUrl = shrunk;
}
if (!snap.drawn.iconUrl && typeof visual.iconUrl === 'string' && visual.iconUrl) {
const shrunkIcon = await onlineShrinkImageDataUrl(visual.iconUrl);
if (shrunkIcon) snap.drawn.iconUrl = shrunkIcon;
}
}
}
const prepared = onlinePrepareArenaParty(snapshots);
try {
const result = await onlineApi('PUT', '/api/v1/arena/party', { partyJson: JSON.stringify(prepared)});
if (result.status === 200) {
showToast('編成を登録しました！');
try { localStorage.setItem('kuutabi_arena_party_has_trainer', '1'); } catch (err) { /* 記録できなくても登録は有効 */ }
onlineArenaMeCache = { ...(onlineArenaMeCache || {}), registered: true };
// 登録中に別の画面(VS等)へ進んでいたら、登録完了の再描画で上書きしない
if (seqAtStart === onlineArenaViewSeq && !onlineArenaOpponent) void onlineRenderArenaHome();
} else {
showToast(onlineArenaRegisterErrorMessage(result.status, result.body));
}
} catch (err) {
showToast('通信に失敗しました。少し待ってから試してね');
}
}

// ---- アリーナ専用画面と相手構築(2026/12/08 アリーナ作り直しC) ----
// アリーナは「オンライン」まとめ画面ではなく、自分の名前と画面を持つ専用画面。
// 入口の配線(島メニュー等)はD担当が onlineOpenArena を呼ぶ形にする。

let onlineArenaMatchId: string | null = null;
let onlineArenaResultDecided = false; // 勝敗確定後のリタイアで二重に結果処理しないため
let onlineArenaOpponentName = '';
let onlineArenaEl: HTMLElement | null = null;
let onlineArenaMeCache: any = null;
let onlineArenaOpponent: { matchId: string; opponentName: string; members: any[] } | null = null;
let onlineArenaPreBattle: Array<{ fighter: any; hp: number; mp: number }> | null = null;
let onlineArenaRankingOpen = false;
// 2026/12/12 作り直し: 一画面一機能。対戦/編成/ごほうび/ランキング/履歴を
// タブで切り替え、選んだ画面だけを出す。再描画でもいまのタブを保つ。
let onlineArenaTab: 'battle' | 'party' | 'rewards' | 'ranking' | 'history' = 'battle';
let onlineArenaViewSeq = 0; // 画面描画の世代。古い非同期描画が新しい画面を上書きしないための印

const ONLINE_ARENA_ELEMENT_LABELS: Record<string, string> = {
fire: '火', water: '水', nature: '自然', dark: '闇', light: '光',
};
const ONLINE_ARENA_ELEMENT_COLORS: Record<string, number> = {
fire: 0xe8541c, water: 0x3a9ad9, nature: 0x5aa843, dark: 0x6a4a8a, light: 0xf2c14e,
};

/** プレイヤーの表示名。空のときは名前が無いことが分かる表示にする */
function onlineArenaPlayerDisplayName(name: unknown): string {
const n = String(name || '').trim();
return n || 'なまえのないプレイヤー';
}

/** 相手編成の見出し（名前が空なら「なまえのないプレイヤーの編成」） */
function onlineArenaOpponentPartyLabel(name: unknown): string {
return `${onlineArenaPlayerDisplayName(name)}の編成`;
}

function onlineArenaNormalize(raw: any): any {
if (typeof (window as any).coopNormalizeSnapshot === 'function') {
return (window as any).coopNormalizeSnapshot(raw, '');
}
const r = raw && typeof raw === 'object' ? raw : {};
const maxHp = Math.max(1, Math.round(Number(r.maxHp) || Number(r.hp) || 1));
const maxMp = Math.max(0, Math.round(Number(r.maxMp) || 0));
const level = Math.max(1, Math.floor(Number(r.level) || 1));
return {
name: String(r.name || r.typeName || 'なかま'), typeName: String(r.typeName || r.name || ''),
element: String(r.element || 'fire'), level, hp: maxHp, maxHp,
atk: Math.max(1, Math.round(Number(r.atk) || 5)), mp: maxMp, maxMp,
speed: 20 + Math.min(15, Math.floor(level / 6)), spd: 20 + Math.min(15, Math.floor(level / 6)),
skill: r.skill || null, isTrainer: !!r.isTrainer, evolved: !!r.evolved, drawn: r.drawn || null,
appearance: r.appearance, gender: r.gender, form: r.form, formColor: r.formColor, skin: r.skin,
};
}

/** 相手の技を戦闘で使える形に整える(旧形式で技が無い場合は属性とくぎで補う) */
function onlineArenaNormalizeSkill(snap: any, baseType: any): any {
let skill = snap && snap.skill ? snap.skill : null;
if (!skill && baseType && baseType.skillProfile) skill = baseType.skillProfile;
if (!skill) {
const profiles = (window as any).ALLY_SKILL_PROFILES || {};
skill = profiles[String((snap && snap.typeName) || '')] || null;
}
if (!skill) {
const elementSkills = (window as any).ELEMENT_SKILLS || {};
skill = elementSkills[String((snap && snap.element) || 'fire')] || elementSkills.fire || null;
}
if (!skill) return null;
return {
...skill,
name: String(skill.name || 'とくぎ'),
role: String(skill.role || 'attack'),
mpCost: Math.max(0, Math.round(Number(skill.mpCost) || 0)),
effectElement: skill.effectElement || (snap && snap.element) || 'fire',
};
}

/** 不明な種族用の簡易モデル(別モンスターに化けさせず、名前と属性色で出す) */
function onlineArenaBlobBuild(colorHex: number): () => any {
return () => {
const THREE = (window as any).THREE;
if (!THREE) return null;
const g = new THREE.Group();
const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1),
new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.7 }));
body.position.y = 0.55; // 2026/12/24 修正: 球底が0.10浮いていた(半径0.55)
body.castShadow = true;
g.add(body);
const eyeMat = new THREE.MeshStandardMaterial({ color: 0x29233a, roughness: 0.6 });
for (const x of [-0.16, 0.16]) {
const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), eyeMat);
eye.position.set(x, 0.68, 0.45);
g.add(eye);
}
return g;
};
}

/**
 * C-2: 相手スナップショットからアリーナ敵を構築する。
 * typeName→ENEMY_TYPES(進化は evolvedBuild)、お絵かきは drawnVisual から
 * buildDrawnAllyModel で構築し、属性・技・速さ・HP・攻撃力を再現する。
 * 種族が本当に不明なときだけ簡易モデルにし、その場合も名前は相手の名前を出す。
 */
function onlineBuildArenaEnemy(rawMember: any, index: number): any {
const snap = onlineArenaNormalize(rawMember);
const types: any[] = (window as any).ENEMY_TYPES || [];
let baseType = types.find((t) => t.name === snap.typeName) || null;
let evolved = !!snap.evolved;
if (!baseType) {
const byEvolvedName = types.find((t) => t.evolvedName === snap.typeName) || null;
if (byEvolvedName) { baseType = byEvolvedName; evolved = true; }
}
const skill = onlineArenaNormalizeSkill(snap, baseType);
// 2026/12/21 修正(全攻撃全体化): 捕獲ボスの合成必殺には dmgMult が無く、
// アリーナ敵のクラーケン必殺がダメージ0・どくなしになっていた。
// 仲間時の必殺(攻撃力×0.9〜1.2+強いどく)に合わせ、威力倍率と
// どく(35%・3ターン・最大HP8%)を補う。旧登録スナップショットでも効く。
const arenaSkill = (skill && typeof (window as any).isAllAttacksAoeType === 'function'
&& (window as any).isAllAttacksAoeType(baseType, snap.typeName)
&& skill.role === 'attack' && skill.aoe)
? {
...skill,
dmgMult: (typeof skill.dmgMult === 'number' && skill.dmgMult > 0) ? skill.dmgMult : 0.8,
poisonChance: (typeof skill.poisonChance === 'number') ? skill.poisonChance : 0.35,
poisonTurns: skill.poisonTurns || 3,
poisonPct: skill.poisonPct || 0.08,
effectElement: skill.effectElement || 'water',
motion: skill.motion || 'smash',
}
: skill;
let type: any;
if (snap.isTrainer) {
const fighterLike = {
name: snap.name, isTrainer: true, appearance: snap.appearance, gender: snap.gender,
form: snap.form, formColor: snap.formColor, skin: snap.skin, element: snap.element,
};
type = {
// 相手の主人公は相手の名前で出す
name: onlineArenaOpponentName || snap.name, element: snap.element, color: ONLINE_ARENA_ELEMENT_COLORS[snap.element] ?? 0xcccccc,
build: () => {
if (typeof (window as any).buildHeroModel === 'function') {
const model = (window as any).buildHeroModel(fighterLike);
if (model) return model;
}
if (typeof (window as any).buildTrainerModel === 'function') {
return (window as any).buildTrainerModel({ appearance: snap.appearance, gender: snap.gender });
}
return onlineArenaBlobBuild(ONLINE_ARENA_ELEMENT_COLORS[snap.element] ?? 0xcccccc)();
},
};
} else if (snap.drawn) {
const visual = snap.drawn;
if (typeof (window as any).preloadDrawnAllyArt === 'function') {
try { (window as any).preloadDrawnAllyArt(visual); } catch (err) { /* 見た目だけなので続ける */ }
}
type = {
name: snap.name,
element: snap.element,
color: (typeof visual.primaryColor === 'number') ? visual.primaryColor : (ONLINE_ARENA_ELEMENT_COLORS[snap.element] ?? 0xcccccc),
drawnVisual: visual,
build: (typeof (window as any).buildDrawnAllyModel === 'function')
? () => (window as any).buildDrawnAllyModel(visual)
: onlineArenaBlobBuild((typeof visual.primaryColor === 'number') ? visual.primaryColor : 0xcccccc),
};
} else if (baseType) {
type = { ...baseType };
if (evolved && typeof baseType.evolvedBuild === 'function') {
type.build = () => baseType.evolvedBuild({ ally: false });
}
type.name = snap.name;
type.element = snap.element;
} else {
type = {
name: snap.name,
element: snap.element,
color: ONLINE_ARENA_ELEMENT_COLORS[snap.element] ?? 0xcccccc,
build: onlineArenaBlobBuild(ONLINE_ARENA_ELEMENT_COLORS[snap.element] ?? 0xcccccc),
};
}
// アリーナ敵は相手本人の技だけを使う(種族のボス級ギミックは持ち込まない)
type.atk = snap.atk;
type.baseHp = snap.maxHp;
type.skillProfile = arenaSkill || undefined;
type.uncatchable = true;
type.fleeResistance = 1;
type.mobUltimateChance = 0;
delete type.summonAllyIndices;
delete type.canClone;
delete type.bodySlam;
delete type.summonWaveAtHalf;
return {
type,
hp: snap.maxHp,
maxHp: snap.maxHp,
alive: true,
isBoss: false,
mesh: null,
isArenaBattle: true,
arenaMatchId: onlineArenaMatchId,
arenaOpponentName: onlineArenaOpponentName,
arenaIndex: index,
arenaLevel: snap.level,
arenaTypeName: snap.typeName,
arenaElement: snap.element,
arenaEvolved: evolved,
arenaDrawn: !!snap.drawn,
arenaSkill: arenaSkill,
arenaMp: snap.maxMp,
arenaMaxMp: snap.maxMp,
arenaSpeed: (typeof snap.spd === 'number') ? snap.spd : snap.speed,
rewardExpMult: 0,
rewardCoinMult: 0,
atkDebuffMult: 1,
atkDebuffTurns: 0,
bound: false,
};
}

function onlineArenaFighterIcon(fighter: any): string {
try {
if (fighter && fighter.isDrawnAlly && fighter.typeRef && fighter.typeRef.drawnVisual && fighter.typeRef.drawnVisual.iconUrl) {
return String(fighter.typeRef.drawnVisual.iconUrl);
}
if (typeof (window as any).getFighterIconUrl === 'function') {
return String((window as any).getFighterIconUrl(fighter) || '');
}
} catch (err) { /* アイコンが無くてもカードは出す */ }
return '';
}

function onlineArenaSnapshotIcon(rawMember: any): string {
const snap = onlineArenaNormalize(rawMember);
if (snap.drawn && snap.drawn.iconUrl) return String(snap.drawn.iconUrl);
try {
const cb = (window as any).CoopBattle;
if (cb && typeof cb._buildBattleFighter === 'function') {
return onlineArenaFighterIcon(cb._buildBattleFighter(snap, 0));
}
const enemy = onlineBuildArenaEnemy(rawMember, 0);
return onlineArenaFighterIcon({
name: snap.name, element: snap.element, level: snap.level, evolved: snap.evolved,
isDrawnAlly: !!snap.drawn, typeRef: enemy.type, equips: { '頭': null, '服': null, '足': null },
});
} catch (err) {
return '';
}
}

function onlineArenaEl2(tag: string, className: string, text?: string): HTMLElement {
const el = document.createElement(tag);
el.className = className;
if (typeof text === 'string') el.textContent = text;
return el;
}

function onlineArenaFighterCard(opts: {
iconUrl: string; name: string; level: number; element?: string;
hpText?: string; skillName?: string; drawn?: boolean;
}): HTMLElement {
const card = onlineArenaEl2('div', 'arena-fighter-card');
if (opts.iconUrl) {
const img = document.createElement('img');
img.className = 'arena-fighter-icon';
img.src = opts.iconUrl;
img.alt = '';
card.append(img);
} else {
const tile = onlineArenaEl2('div', 'arena-fighter-icon arena-fighter-icon-empty', String(opts.name || '?').slice(0, 1));
if (opts.element) tile.classList.add(`element-${opts.element}`);
card.append(tile);
}
const info = onlineArenaEl2('div', 'arena-fighter-info');
const nameRow = onlineArenaEl2('div', 'arena-fighter-name-row');
nameRow.append(onlineArenaEl2('span', 'arena-fighter-name', opts.name));
if (opts.element && ONLINE_ARENA_ELEMENT_LABELS[opts.element]) {
nameRow.append(onlineArenaEl2('span', `arena-element-chip element-${opts.element}`, ONLINE_ARENA_ELEMENT_LABELS[opts.element]));
}
if (opts.drawn) nameRow.append(onlineArenaEl2('span', 'arena-drawn-chip', 'お絵かき'));
info.append(nameRow);
info.append(onlineArenaEl2('div', 'arena-fighter-stats', `Lv.${opts.level}${opts.hpText ? `　${opts.hpText}` : ''}`));
if (opts.skillName) info.append(onlineArenaEl2('div', 'arena-fighter-skill', `とくぎ： ${opts.skillName}`));
card.append(info);
return card;
}

function onlineArenaMyPartyCards(): HTMLElement {
const wrap = onlineArenaEl2('div', 'arena-fighter-grid');
const partyNow: any[] = (typeof (window as any).party !== 'undefined') ? (window as any).party : [];
// 2026/12/15 修正(夜間バグ探し第3周): 登録内容は主人公+仲間3体を全快で送る形
// (onlineRegisterArenaParty) なのに、編成タブは仲間だけを現在HP/MPで出していた。
// 表示を登録内容そのもの (主人公入り・全快) に合わせる。
const trainerNow = (window as any).TRAINER;
const fighters = trainerNow ? [trainerNow, ...partyNow.slice(0, 3)] : partyNow.slice(0, 3);
if (!partyNow.length) {
wrap.append(onlineArenaEl2('p', 'arena-p', '仲間がまだいません。仲間を増やすと登録できます。'));
}
for (const f of fighters) {
const skill = (typeof (window as any).getFighterSkillInfo === 'function')
? (window as any).getFighterSkillInfo(f) : null;
wrap.append(onlineArenaFighterCard({
iconUrl: onlineArenaFighterIcon(f),
name: String(f.name || 'なかま'),
level: f.level || 1,
element: f.element,
hpText: `HP${Math.round(f.maxHp || f.hp || 0)}/${Math.round(f.maxHp || f.hp || 0)}・MP${Math.round(f.maxMp || 0)}/${Math.round(f.maxMp || 0)}`,
skillName: skill ? String(skill.name || '') : '',
drawn: !!f.isDrawnAlly,
}));
}
return wrap;
}

function onlineArenaMyBattleCards(): HTMLElement {
const wrap = onlineArenaEl2('div', 'arena-fighter-grid');
// VS画面でも実際に戦う編成を見せる(相手に主人公がいない旧登録なら仲間だけ)
const fighters: any[] = onlineArenaOpponentHasTrainer()
? onlineArenaMyFighters()
: onlineArenaMyFighters().filter((f: any) => !f.isTrainer);
for (const f of fighters) {
const skill = (typeof (window as any).getFighterSkillInfo === 'function')
? (window as any).getFighterSkillInfo(f) : null;
wrap.append(onlineArenaFighterCard({
iconUrl: onlineArenaFighterIcon(f),
name: String(f.name || 'なかま'),
level: f.level || 1,
element: f.element,
hpText: `HP ${Math.round(f.hp || 0)}/${Math.round(f.maxHp || 0)}`,
skillName: skill ? String(skill.name || '') : '',
drawn: !!f.isDrawnAlly,
}));
}
return wrap;
}

function onlineArenaOpponentCards(members: any[]): HTMLElement {
const wrap = onlineArenaEl2('div', 'arena-fighter-grid');
for (const raw of members) {
const snap = onlineArenaNormalize(raw);
const skill = onlineArenaNormalizeSkill(snap, null);
wrap.append(onlineArenaFighterCard({
iconUrl: onlineArenaSnapshotIcon(raw),
// 相手の主人公は相手の名前で出す(スナップショットの名前は「あなた」になっている)
name: snap.isTrainer ? `${onlineArenaOpponentName || snap.name}` : snap.name,
level: snap.level,
element: snap.element,
hpText: `HP ${snap.hp}/${snap.maxHp}`,
skillName: skill ? String(skill.name || '') : '',
drawn: !!snap.drawn,
}));
}
return wrap;
}

function onlineEnsureArenaModal(): HTMLElement {
if (onlineArenaEl) return onlineArenaEl;
const overlay = document.createElement('div');
overlay.className = 'modal-overlay arena-overlay';
overlay.id = 'arena-modal';
overlay.hidden = true;
const box = document.createElement('div');
box.className = 'modal-box tag-panel arena-box';
const header = onlineArenaEl2('div', 'arena-header');
const arenaTitles = onlineArenaEl2('div', 'arena-titles');
arenaTitles.append(onlineArenaEl2('h2', 'arena-title', 'みんなと対戦'));
arenaTitles.append(onlineArenaEl2('div', 'arena-subtitle', 'ほかのプレイヤーの編成と戦おう'));
header.append(arenaTitles);
const closeBtn = document.createElement('button');
closeBtn.type = 'button';
closeBtn.className = 'btn arena-close-btn';
// loop32島: 場面遷移の汎用掃除(closeAllVisibleOverlays)でも
// onlineCloseArena 経由で閉じ、世代を進めて裏の演出を止める
closeBtn.dataset.close = 'arena';
closeBtn.textContent = 'とじる';
closeBtn.addEventListener('click', () => onlineCloseArena());
header.append(closeBtn);
const body = document.createElement('div');
body.id = 'arena-body';
body.className = 'arena-body';
box.append(header, body);
overlay.append(box);
document.body.append(overlay);
onlineArenaEl = overlay;
return overlay;
}

function onlineCloseArena(): void {
// loop32島: 閉じても世代が進まず、検索完了後の相手発見演出と
// ファンファーレが閉じた画面の裏で再生されていた。閉じたら古い
// 非同期描画・保留中の登場演出を無効にする(開き直しはホーム描画)
onlineArenaViewSeq++;
if (onlineArenaEl) onlineArenaEl.hidden = true;
}

/** 対戦系が未解放のときの案内文(判定は config.ts の isVersusUnlocked が正)。 */
function onlineVersusLockedText(): string {
const msg = (window as any).VERSUS_LOCKED_MESSAGE;
return typeof msg === 'string' && msg ? msg : 'ステージ5が開くと遊べるよ（ステージ4をクリアしよう）';
}

function onlineVersusUnlocked(): boolean {
return typeof (window as any).isVersusUnlocked !== 'function' || (window as any).isVersusUnlocked();
}

/** アリーナのロック表示(ステージ5未解放)。条件だけを伝える軽い画面。 */
function onlineRenderArenaLocked(): void {
onlineArenaViewSeq++;
const body = document.getElementById('arena-body');
if (!body) return;
body.textContent = '';
const panel = onlineArenaEl2('div', 'arena-locked');
panel.append(onlineArenaEl2('h3', 'arena-locked-title', 'まだ遊べません'));
panel.append(onlineArenaEl2('p', 'arena-p', onlineVersusLockedText()));
panel.append(onlineArenaEl2('p', 'arena-note', 'お知らせ・プレゼントボックス・ご意見箱は今から使えます。'));
// 文面で伝えるだけでなく、その場で開けるようにする(2026/12/10 UI点検)
const lockedActions = onlineArenaEl2('div', 'arena-locked-actions');
const announceBtn = document.createElement('button');
announceBtn.type = 'button';
announceBtn.className = 'btn';
announceBtn.textContent = 'お知らせを見る';
announceBtn.addEventListener('click', () => { onlineCloseArena(); onlineOpenAnnouncements(); });
const presentsBtn = document.createElement('button');
presentsBtn.type = 'button';
presentsBtn.className = 'btn';
presentsBtn.textContent = 'プレゼントボックス';
presentsBtn.addEventListener('click', () => { onlineCloseArena(); onlineOpenPresents(); });
lockedActions.append(announceBtn, presentsBtn);
panel.append(lockedActions);
body.append(panel);
}

function onlineOpenArena(): void {
if (onlineDialogueBusy()) { showToast('会話が終わってから開いてね'); return; }
if (!onlineVersusUnlocked()) {
const overlay = onlineEnsureArenaModal();
overlay.hidden = false;
overlay.style.display = '';
onlineRenderArenaLocked();
return;
}
if (!onlineRequireCloud()) return;
if (onlineMaybeShowFirstGuide('arena', () => onlineOpenArena())) return;
onlineArenaTab = 'battle';
const overlay = onlineEnsureArenaModal();
overlay.hidden = false;
overlay.style.display = '';
void onlineRenderArenaHome();
}
(window as any).onlineOpenArena = onlineOpenArena;

function onlineArenaRecordText(me: any): string {
if (!me) return '';
return `勝ち ${me.wins ?? 0} ／ 負け ${me.losses ?? 0}`;
}

async function onlineRenderArenaHome(): Promise<void> {
const body = document.getElementById('arena-body');
if (!body) return;
// 応答喪失・保存失敗で残ったアリーナ結果の控えを再送・再付与する
void onlineProcessArenaResultPending();
// 周BI: 節目報酬の控えも、ごほうびタブを開かなくても付与を完了させる
onlineProcessArenaRewardPending();
const seq = ++onlineArenaViewSeq;
body.textContent = '';
body.append(onlineStateCard('読み込み中……', { loading: true }));
let meResult: { status: number; body: any };
try { meResult = await onlineApi('GET', '/api/v1/arena/me'); }
catch { meResult = { status: 0, body: null }; }
if (seq !== onlineArenaViewSeq) return;
body.textContent = '';
if (meResult.status !== 200) {
body.append(onlineStateCard(meResult.status === 401
? 'セーブの自動保存を始めると使えます（設定から）。'
: 'みんなと対戦の情報を取得できませんでした。', meResult.status === 401 ? undefined : { onRetry: () => { void onlineRenderArenaHome(); } }));
return;
}
const me = meResult.body || {};
onlineArenaMeCache = me;
const eligible = me.eligible !== false;
const registered = !!(me.registered || me.partyRegistered);

// 2026/12/12 作り直し: タブで画面を切り替える(どこに何があるか分かる形)
const tabBar = onlineArenaEl2('div', 'arena-screen-tabs');
tabBar.setAttribute('role', 'tablist');
const arenaTabs: Array<{ key: typeof onlineArenaTab; label: string; badge?: string }> = [
{ key: 'battle', label: '対戦', badge: eligible ? onlineArenaRecordText(me) : undefined },
{ key: 'party', label: '編成', badge: registered ? '登録済み' : '未登録' },
{ key: 'rewards', label: 'ごほうび' },
{ key: 'ranking', label: 'ランキング' },
{ key: 'history', label: '履歴' },
];
for (const tab of arenaTabs) {
const tabBtn = document.createElement('button');
tabBtn.type = 'button';
tabBtn.className = `btn arena-screen-tab${onlineArenaTab === tab.key ? ' active' : ''}`;
tabBtn.dataset.tabKey = tab.key;
tabBtn.setAttribute('role', 'tab');
tabBtn.setAttribute('aria-selected', onlineArenaTab === tab.key ? 'true' : 'false');
const tabLabel = document.createElement('span');
tabLabel.textContent = tab.label;
tabBtn.append(tabLabel);
if (tab.badge) tabBtn.append(onlineArenaEl2('span', 'arena-screen-tab-badge', tab.badge));
tabBtn.addEventListener('click', () => {
onlineArenaTab = tab.key;
void onlineRenderArenaHome();
});
tabBar.append(tabBtn);
}
body.append(tabBar);

// 2026/12/10 追加(勝利節目報酬): 3勝ごとの報酬と「あとN勝で次の報酬」表示
if (onlineArenaTab === 'rewards') {
const rewardsSection = onlineArenaEl2('section', 'arena-section');
rewardsSection.append(onlineArenaEl2('h3', 'arena-section-title', '勝利のごほうび'));
const rewardsHost = onlineArenaEl2('div', 'arena-rewards');
rewardsSection.append(rewardsHost);
body.append(rewardsSection);
void onlineRenderArenaRewards(rewardsHost);
}

if (onlineArenaTab === 'party') {
const partySection = onlineArenaEl2('section', 'arena-section');
partySection.append(onlineArenaEl2('h3', 'arena-section-title', '登録編成'));
partySection.append(onlineArenaEl2('p', 'arena-p', '主人公と仲間編成が全快で登録されます。編成を変えたら登録し直してください。'));
partySection.append(onlineArenaMyPartyCards());
const registerBtn = document.createElement('button');
registerBtn.type = 'button';
registerBtn.className = 'btn arena-main-btn arena-register-btn';
registerBtn.textContent = '編成を登録する';
registerBtn.disabled = !eligible;
registerBtn.addEventListener('click', () => { void onlineRegisterArenaParty(); });
partySection.append(registerBtn);
body.append(partySection);
}

if (onlineArenaTab === 'battle') {
body.append(onlineArenaEl2('p', 'arena-lead', 'ほかのプレイヤーの編成と戦います。相手はその場にいません。戦ってもHPやMPは減りません。'));
const record = onlineArenaEl2('div', 'arena-record');
record.append(onlineArenaEl2('span', 'arena-record-text', eligible
? `${onlineArenaRecordText(me)}${registered ? '（編成登録済み）' : '（編成未登録）'}`
: '今のセーブは検証を通っていないため、みんなと対戦に参加できません。設定の「今すぐ保存」で一度保存してから、開き直してみてください。'));
body.append(record);
const battleSection = onlineArenaEl2('section', 'arena-section arena-battle-section');
battleSection.append(onlineArenaEl2('h3', 'arena-section-title', '対戦'));
battleSection.append(onlineArenaEl2('p', 'arena-p', 'アイテム・捕獲・にげる・栄養コンボは使えません（総攻撃は使えます）。相手の登録編成にそうびの固有効果は付きません（自分には付きます）。'));
const findBtn = document.createElement('button');
findBtn.type = 'button';
findBtn.className = 'btn arena-main-btn arena-find-btn';
findBtn.textContent = '対戦相手を探す';
findBtn.disabled = !eligible;
findBtn.addEventListener('click', () => { void onlineFindArenaOpponent(); });
battleSection.append(findBtn);
if (!registered) battleSection.append(onlineArenaEl2('p', 'arena-note', '先に編成を登録すると対戦できます。'));
// 主人公入りの編成に更新していない登録には、登録し直しの案内を出す(4対4化)
let partyHasTrainer = false;
try { partyHasTrainer = localStorage.getItem('kuutabi_arena_party_has_trainer') === '1'; } catch (err) { partyHasTrainer = false; }
if (registered && !partyHasTrainer) battleSection.append(onlineArenaEl2('p', 'arena-note', '編成を登録し直すと、主人公も一緒に戦えます（4対4）。'));
body.append(battleSection);
}

if (onlineArenaTab === 'ranking') {
const rankingSection = onlineArenaEl2('section', 'arena-section');
rankingSection.append(onlineArenaEl2('h3', 'arena-section-title', 'ランキング'));
const rankingHost = onlineArenaEl2('div', 'arena-ranking');
rankingSection.append(rankingHost);
body.append(rankingSection);
void onlineRenderArenaRanking(rankingHost);
}

// 2026/12/09 追加(みんなと対戦の体験): 最近の対戦履歴。自分の編成が
// 留守中に戦った分(防衛側)も見えるようにする。
if (onlineArenaTab === 'history') {
const historySection = onlineArenaEl2('section', 'arena-section');
historySection.append(onlineArenaEl2('h3', 'arena-section-title', 'さいきんの対戦'));
const historyHost = onlineArenaEl2('div', 'arena-history');
historySection.append(historyHost);
body.append(historySection);
void onlineRenderArenaHistory(historyHost);
}
}

function onlineArenaHistoryDateText(reportedAt: unknown): string {
const t = typeof reportedAt === 'string' || typeof reportedAt === 'number' ? new Date(reportedAt) : null;
if (!t || Number.isNaN(t.getTime())) return '';
const mm = String(t.getMonth() + 1).padStart(2, '0');
const dd = String(t.getDate()).padStart(2, '0');
const hh = String(t.getHours()).padStart(2, '0');
const mi = String(t.getMinutes()).padStart(2, '0');
return `${mm}/${dd} ${hh}:${mi}`;
}

// ---- みんなと対戦の勝利節目報酬 (2026/12/10 追加) ----
// 節目は通算勝利数で3勝ごと、50勝まで(同じ相手への勝利も数える)。各節目は生涯一度だけ。
// 受け取りの正はサーバーの記録。付与は控え(pending)を残してから行い、
// セーブ側の記録(claimedArenaRewardMilestones)と同時に確定させる。
const ONLINE_ARENA_REWARD_PENDING_KEY = 'kuutabi_arena_reward_pending_v1';

// 2026/12/26修正(周CC): 控えは節目ごとの待ち行列にする。以前は1件だけで、
// 付与に失敗した節目の控えが次の節目の受け取りで上書きされ、解決時に
// まとめて消えていた(結果控え周BIの横展開漏れ)。1件のときは従来どおり
// 単体形式で保存する(旧版互換)。
function onlineArenaRewardPendingList(): any[] {
try {
const raw = localStorage.getItem(ONLINE_ARENA_REWARD_PENDING_KEY);
const parsed = raw ? JSON.parse(raw) : null;
const list = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
return list.filter((pending: any) => pending
&& Math.floor(Number(pending.milestoneWins) || 0) > 0);
} catch (err) { return []; }
}

function onlineArenaRewardPending(): any {
return onlineArenaRewardPendingList()[0] || null;
}

function onlineArenaRewardSetPendingList(list: any[]): void {
try {
if (!list.length) localStorage.removeItem(ONLINE_ARENA_REWARD_PENDING_KEY);
else if (list.length === 1) localStorage.setItem(ONLINE_ARENA_REWARD_PENDING_KEY, JSON.stringify(list[0]));
else localStorage.setItem(ONLINE_ARENA_REWARD_PENDING_KEY, JSON.stringify(list));
} catch (err) { /* 控えが残せなくても付与自体は進める */ }
}

/** value があればその節目の控えを足す/置き換える。null なら指定節目だけ取り除く(指定なしは全消し) */
function onlineArenaRewardSetPending(value: any, removeMilestoneWins?: number): void {
if (value) {
const wins = Math.floor(Number(value.milestoneWins) || 0);
const list = onlineArenaRewardPendingList();
const idx = list.findIndex((pending: any) => Math.floor(Number(pending.milestoneWins) || 0) === wins);
if (idx >= 0) list[idx] = value;
else list.push(value);
onlineArenaRewardSetPendingList(list);
} else if (typeof removeMilestoneWins === 'number') {
onlineArenaRewardSetPendingList(onlineArenaRewardPendingList()
.filter((pending: any) => Math.floor(Number(pending.milestoneWins) || 0) !== removeMilestoneWins));
} else {
onlineArenaRewardSetPendingList([]);
}
}

/** 星5装備を1品付与する。未所持プールから選び、全種所持済みならコイン5000に置換する */
function onlineGrantArenaStar5(): string {
const w = window as any;
const pool: any[] = [];
const table = w.BOSS_STAR5_DROP_TABLE;
if (table && typeof table === 'object' && typeof w.resolveBossStar5SpecForBoss === 'function') {
for (const bossName of Object.keys(table)) {
const spec = w.resolveBossStar5SpecForBoss(bossName);
if (!spec || (typeof w.ownsEquipNamed === 'function' && w.ownsEquipNamed(spec.name))) continue;
if (spec.effectEquipKey && typeof w.getEffectEquipDef === 'function') {
const def = w.getEffectEquipDef(spec.effectEquipKey);
if (def && def.rarity !== 5) continue;
}
pool.push(spec);
}
}
const skillDefs: any[] = Array.isArray(w.SKILL_CHANGE_EQUIP_DEFS) ? w.SKILL_CHANGE_EQUIP_DEFS : [];
for (const def of skillDefs) {
if (!def || def.rarity !== 5 || typeof def.name !== 'string') continue;
if (typeof w.ownsEquipNamed === 'function' && w.ownsEquipNamed(def.name)) continue;
pool.push({ name: def.name, part: def.part, rarity: 5, skillChangeKey: def.key });
}
if (!pool.length || typeof w.createFixedEquipItem !== 'function' || !Array.isArray(w.playerEquipInventory)) {
if (typeof w.coins === 'number') w.coins += 5000;
return 'コイン5000（星5装備は全種所持済みのため置換）';
}
const spec = pool[Math.floor(Math.random() * pool.length)];
const item = w.createFixedEquipItem(spec);
if (!item) {
if (typeof w.coins === 'number') w.coins += 5000;
return 'コイン5000（星5装備は全種所持済みのため置換）';
}
w.playerEquipInventory.push(item);
return `星5装備「${item.name}」`;
}

/** 家具を1種付与する。未所持優先、無ければコイン500に置換する(2026/12/10 経済バランス見直しで1500から変更。家具の店価格は60〜140) */
function onlineGrantArenaFurniture(): string {
const w = window as any;
const defs: any[] = Array.isArray(w.DECORATION_ITEM_DEFS) ? w.DECORATION_ITEM_DEFS : [];
// 2026/12/11 修正(条件漏れ): 隠しの家具(source='hidden')は迷宮の隠し場所でのみ入手できるため
// 抽選に入れない。節目の家具(unlockStage付き)は、その節目に着くまでは出さない
// (金の宝箱の抽選 rollChestFurnitureKey と同じ条件。到達・解放済みの家具だけが対象)
const stageReached = (no: number): boolean => {
if (typeof w.isStageReachedNo === 'function') return !!w.isStageReachedNo(no);
const stages: any[] = Array.isArray(w.STAGES) ? w.STAGES : [];
return no <= 1 || stages.some((st: any) => st && st.no === no && st.unlocked);
};
const unowned = defs.filter((d: any) => d && typeof d.key === 'string'
&& d.source !== 'dex' && d.source !== 'infinite' && d.source !== 'hidden'
&& (!d.unlockStage || stageReached(d.unlockStage))
&& !(typeof w.hasDecorationKind === 'function' && w.hasDecorationKind(d.key)));
if (!unowned.length || typeof w.grantDecorationItem !== 'function') {
if (typeof w.coins === 'number') w.coins += 500;
return 'コイン500（抽選対象の家具がないため置換）';
}
const def = unowned[Math.floor(Math.random() * unowned.length)];
w.grantDecorationItem(def.key, 1);
return `家具「${def.label}」`;
}

/** 節目報酬を付与する。付与内容の説明文を返す。既に付与済みなら null */
function onlineApplyArenaReward(claim: any): string | null {
const w = window as any;
const milestoneWins = Math.floor(Number(claim && claim.milestoneWins) || 0);
if (!milestoneWins) return null;
if (claimedArenaRewardMilestones.has(milestoneWins)) return null;
// 2026/12/17 修正: 保存失敗時に付与も戻せるよう、触る状態を控える(プレゼント付与と同じ形)
const arenaSnapshot = {
coins: (typeof w.coins === 'number') ? w.coins : null,
diamonds: (typeof w.diamonds === 'number') ? w.diamonds : null,
consumables: (w.consumables && typeof w.consumables === 'object') ? { ...w.consumables } : null,
equipInventoryLength: Array.isArray(w.playerEquipInventory) ? w.playerEquipInventory.length : null,
decorationInventory: (typeof w.decorationInventory === 'object' && w.decorationInventory) ? { ...w.decorationInventory } : null,
};
let granted = '';
if (claim.type === 'coins' && typeof claim.coins === 'number' && claim.coins > 0 && typeof w.coins === 'number') {
w.coins += claim.coins;
granted = `コイン ${claim.coins}`;
} else if (claim.type === 'diamonds' && typeof claim.diamonds === 'number' && claim.diamonds > 0 && typeof w.diamonds === 'number') {
w.diamonds += claim.diamonds;
granted = `ダイヤ${claim.diamonds}`;
} else if (claim.type === 'item' && typeof claim.itemId === 'string' && ONLINE_PRESENT_ITEM_KEYS.includes(claim.itemId)
&& w.consumables && typeof w.consumables === 'object') {
const qty = Math.max(1, Math.floor(Number(claim.itemQty) || 1));
w.consumables[claim.itemId] = (typeof w.consumables[claim.itemId] === 'number' ? w.consumables[claim.itemId] : 0) + qty;
granted = String(claim.label || ONLINE_PRESENT_ITEM_NAMES[claim.itemId] || 'どうぐ'); // 英語キーは出さない (2026/12/13 名前点検)
} else if (claim.type === 'furniture') {
granted = onlineGrantArenaFurniture();
} else if (claim.type === 'star5') {
granted = onlineGrantArenaStar5();
}
if (!granted) return null;
claimedArenaRewardMilestones.add(milestoneWins);
// 2026/12/10 修正(設定の効き点検): 節目報酬のコイン/ダイヤが島の通貨表示に反映されていなかった
if (typeof w.updateCurrencyUI === 'function') w.updateCurrencyUI();
// 2026/12/17 修正: 保存に失敗したら受け取り済み記録を戻し、控えから再付与できるようにする
// (付与物自体は次回セーブで確定する。記録だけ先に消えると報酬が恒久に失われていた)
let arenaSaved = true;
try { arenaSaved = (typeof w.saveGame === 'function') ? w.saveGame(false) !== false : true; } catch (err) { arenaSaved = false; }
if (!arenaSaved) {
claimedArenaRewardMilestones.delete(milestoneWins);
if (arenaSnapshot.coins !== null) w.coins = arenaSnapshot.coins;
if (arenaSnapshot.diamonds !== null) w.diamonds = arenaSnapshot.diamonds;
if (arenaSnapshot.consumables && w.consumables && typeof w.consumables === 'object') {
for (const k of Object.keys(w.consumables)) delete w.consumables[k];
Object.assign(w.consumables, arenaSnapshot.consumables);
}
if (arenaSnapshot.equipInventoryLength !== null && Array.isArray(w.playerEquipInventory)) {
w.playerEquipInventory.length = arenaSnapshot.equipInventoryLength;
}
if (arenaSnapshot.decorationInventory && typeof w.decorationInventory === 'object' && w.decorationInventory) {
for (const k of Object.keys(w.decorationInventory)) delete w.decorationInventory[k];
Object.assign(w.decorationInventory, arenaSnapshot.decorationInventory);
}
if (typeof w.updateCurrencyUI === 'function') w.updateCurrencyUI();
return null;
}
return granted;
}

/**
 * 2026/12/10 修正(QA回帰確認): 控えを消してよいのは、付与できたときか、
 * セーブ側の記録に既にあるときだけ。知らない中身(将来の報酬種別・アイテム)
 * で付与できなかった控えを消すと、サーバー側は受け取り済みなのに報酬だけ
 * 消えてしまうため、控えに残して付与できる状態で開き直したときに渡す
 * (プレゼントの付与計画と同じ考え方)。
 */
function onlineArenaRewardPendingResolved(pending: any, granted: string | null): boolean {
if (granted) return true;
const milestoneWins = Math.floor(Number(pending && pending.milestoneWins) || 0);
return milestoneWins > 0 && claimedArenaRewardMilestones.has(milestoneWins);
}

/** 控えが残っていれば付与を完了させる(受け取り直後の離脱対策) */
function onlineProcessArenaRewardPending(): void {
// 周CC: 控えが複数節目分あるときは全部回す(1件の失敗で他を止めない)
for (const pending of onlineArenaRewardPendingList()) {
const granted = onlineApplyArenaReward(pending);
if (onlineArenaRewardPendingResolved(pending, granted)) {
onlineArenaRewardSetPending(null, Math.floor(Number(pending.milestoneWins) || 0));
}
if (granted && typeof (window as any).showToast === 'function') {
(window as any).showToast(`勝利のごほうびを受け取りました：${granted}`);
}
}
}

const onlineArenaClaiming = new Set<number>();
async function onlineClaimArenaReward(milestoneWins: number): Promise<void> {
// 連打・二重ボタンで、付与されないまま受け取り済み記録だけ残る競合を防ぐ
if (onlineArenaClaiming.has(milestoneWins)) return;
onlineArenaClaiming.add(milestoneWins);
try {
const result = await onlineApi('POST', '/api/v1/arena/rewards/claim', { milestoneWins });
if (result.status !== 200 || !result.body) {
if (typeof (window as any).showToast === 'function') (window as any).showToast('ごほうびを受け取れませんでした。少し待ってから試してね。');
return;
}
if (result.body.alreadyClaimed
&& (claimedArenaRewardMilestones.has(milestoneWins)
|| !['coins', 'diamonds', 'item', 'furniture', 'star5'].includes(result.body.type))) {
// サーバー側で受け取り済みで、付与済み(セーブ側の記録あり)か、
// 付与内容が返ってこない場合は、セーブ側の記録だけそろえる。
// 2026/12/25修正(周BI): 受け取り応答が失われた場合はサーバー側だけ
// 受け取り済みになり、記録だけそろえると報酬が恒久に消えていた。
// 未付与(記録なし)で付与内容が返ってきたら、下の通常付与へ回す
// (プレゼントの alreadyClaimed 救済と同じ考え方。二重付与は
// onlineApplyArenaReward が記録で止める)。
claimedArenaRewardMilestones.add(milestoneWins);
let alreadySaved = true;
try { alreadySaved = (typeof (window as any).saveGame === 'function') ? (window as any).saveGame(false) !== false : true; } catch (err) { alreadySaved = false; }
if (!alreadySaved) claimedArenaRewardMilestones.delete(milestoneWins);
void onlineRenderArenaHome();
return;
}
onlineArenaRewardSetPending(result.body);
const granted = onlineApplyArenaReward(result.body);
// 2026/12/10 修正(QA回帰確認): 付与できなかった中身は控えに残す(報酬を消さない)
// 周CC: 消すのはこの節目の控えだけ(他節目の未付与控えを消さない)
if (onlineArenaRewardPendingResolved(result.body, granted)) onlineArenaRewardSetPending(null, milestoneWins);
if (typeof (window as any).showToast === 'function') {
(window as any).showToast(granted ? `勝利のごほうびを受け取りました：${granted}` : 'ごほうびを受け取りました。渡せるようになったらお渡しします。');
}
void onlineRenderArenaHome();
} catch {
if (typeof (window as any).showToast === 'function') (window as any).showToast('通信に失敗しました。少し待ってから試してね。');
} finally {
onlineArenaClaiming.delete(milestoneWins);
}
}

async function onlineRenderArenaRewards(host: HTMLElement): Promise<void> {
host.textContent = '読み込み中……';
onlineProcessArenaRewardPending();
try {
const result = await onlineApi('GET', '/api/v1/arena/rewards');
host.textContent = '';
if (result.status !== 200 || !result.body || !Array.isArray(result.body.milestones)) {
host.append(onlineArenaEl2('p', 'arena-p', 'ごほうびの情報を取得できませんでした。'));
return;
}
const rewards = result.body;
const totalWins = Math.max(0, Math.floor(Number(rewards.totalWins) || 0));
const milestones: any[] = rewards.milestones;
// 2026/12/10 見直し(実機指摘): 17段階が同じ見た目で並びスクロールしないと
// 全体が見えなかったため、「つぎのごほうび」を大きく見せ、進み具合の帯と
// 17段階の一覧グリッドで全体が1画面に収まる形にした。
// 2026/12/25修正(周BI): サーバー側だけ受け取り済みで未付与(応答喪失)の
// 節目は、受け取るボタンを出して救済付与へ回す。付与済みの正は
// セーブ側の記録(claimedArenaRewardMilestones)で数える。
const needsRescue = (m: any): boolean => !!(m.claimed
&& !claimedArenaRewardMilestones.has(Math.floor(Number(m.milestoneWins) || 0)));
const claimable = milestones.filter((m: any) => m.reached && (!m.claimed || needsRescue(m)));
const nextUnclaimed = milestones.find((m: any) => !m.claimed || needsRescue(m)) || null;
const claimedCount = milestones.filter((m: any) => m.claimed && !needsRescue(m)).length;
const makeClaimBtn = (milestoneWins: number, cls: string): HTMLButtonElement => {
const btn = document.createElement('button');
btn.type = 'button';
btn.className = cls;
btn.textContent = '受け取る';
btn.addEventListener('click', () => { void onlineClaimArenaReward(milestoneWins); });
return btn;
};
// つぎのごほうび(大きく目立たせる)
const hero = onlineArenaEl2('div', `arena-reward-next${claimable.length ? ' claimable' : ''}`);
hero.append(onlineArenaEl2('span', 'arena-reward-next-title', claimable.length ? '受け取れるごほうび' : 'つぎのごほうび'));
if (nextUnclaimed) {
const nextWins = Math.max(0, Math.floor(Number(nextUnclaimed.milestoneWins) || 0));
const toNext = Math.max(0, nextWins - totalWins);
hero.append(onlineArenaEl2('span', 'arena-reward-next-label', String(nextUnclaimed.label || '')));
hero.append(onlineArenaEl2('span', 'arena-reward-next-sub', claimable.length
? `${nextWins}勝のごほうびです。今すぐ受け取れます。`
: `あと${toNext}勝で次のごほうび（${nextWins}勝）です。`));
// 前の節目から次の節目までの進み具合のバー
const prevWins = milestones.reduce((acc: number, m: any) => {
const w = Math.max(0, Math.floor(Number(m.milestoneWins) || 0));
return w < nextWins && w > acc ? w : acc;
}, 0);
const segTotal = Math.max(1, nextWins - prevWins);
const segDone = Math.min(segTotal, Math.max(0, totalWins - prevWins));
const bar = onlineArenaEl2('div', 'arena-reward-next-bar');
const fill = onlineArenaEl2('div', 'arena-reward-next-fill');
fill.style.width = `${Math.round((segDone / segTotal) * 100)}%`;
bar.append(fill);
hero.append(bar);
hero.append(onlineArenaEl2('span', 'arena-reward-next-count', `通算${totalWins}勝 ／ 受け取り済み ${claimedCount}／${milestones.length}`));
if (nextUnclaimed.reached) hero.append(makeClaimBtn(nextWins, 'btn arena-reward-claim-btn arena-reward-claim-btn-big'));
} else {
hero.append(onlineArenaEl2('span', 'arena-reward-next-label', '全部受け取りました！'));
hero.append(onlineArenaEl2('span', 'arena-reward-next-sub', `通算${totalWins}勝。ごほうびは全て達成しました。`));
}
host.append(hero);
// 進み具合の帯(17段階)
const band = onlineArenaEl2('div', 'arena-reward-band');
band.setAttribute('aria-label', `ごほうびの進み具合 ${claimedCount}/${milestones.length}`);
for (const m of milestones) {
const wins = Math.max(0, Math.floor(Number(m.milestoneWins) || 0));
const isNext = nextUnclaimed && wins === Math.max(0, Math.floor(Number(nextUnclaimed.milestoneWins) || 0));
const seg = onlineArenaEl2('span', `arena-reward-seg${m.claimed && !needsRescue(m) ? ' claimed' : (m.reached ? ' reached' : (isNext ? ' next' : ''))}`, m.claimed && !needsRescue(m) ? '✓' : String(wins));
seg.title = `${wins}勝：${String(m.label || '')}${m.claimed && !needsRescue(m) ? '（受け取り済み）' : (m.reached ? '（受け取れます）' : '')}`;
band.append(seg);
}
host.append(band);
// 17段階の一覧(グリッドで1画面に収める)
const grid = onlineArenaEl2('div', 'arena-rewards-grid');
for (const m of milestones) {
const wins = Math.max(0, Math.floor(Number(m.milestoneWins) || 0));
const card = onlineArenaEl2('div', `arena-reward-card${m.claimed && !needsRescue(m) ? ' claimed' : (m.reached ? ' reached' : '')}`);
const top = onlineArenaEl2('div', 'arena-reward-card-top');
if (m.reached && (!m.claimed || needsRescue(m))) {
// 受け取れるカードはボタンを全幅にして目立たせる(勝利数は下の行に出す)
top.append(makeClaimBtn(wins, 'btn arena-reward-claim-btn arena-reward-claim-btn-wide'));
card.append(top);
card.append(onlineArenaEl2('span', 'arena-reward-label', `${wins}勝 ${String(m.label || '')}`));
} else {
top.append(onlineArenaEl2('span', 'arena-reward-wins', `${wins}勝`));
if (m.claimed && !needsRescue(m)) {
top.append(onlineArenaEl2('span', 'arena-reward-state', '✓ 済み'));
} else {
top.append(onlineArenaEl2('span', 'arena-reward-state', `あと${Math.max(0, wins - totalWins)}勝`));
}
card.append(top);
card.append(onlineArenaEl2('span', 'arena-reward-label', String(m.label || '')));
}
grid.append(card);
}
host.append(grid);
} catch (err) {
host.textContent = '';
host.append(onlineArenaEl2('p', 'arena-p', 'ごほうびの情報を取得できませんでした。'));
}
}

async function onlineRenderArenaHistory(host: HTMLElement): Promise<void> {
host.textContent = '読み込み中……';
try {
const result = await onlineApi('GET', '/api/v1/arena/history');
const history = result.body && Array.isArray(result.body.history) ? result.body.history : null;
host.textContent = '';
if (result.status !== 200 || !history) {
host.append(onlineArenaEl2('p', 'arena-p', '対戦履歴を取得できませんでした。'));
return;
}
if (history.length === 0) {
host.append(onlineArenaEl2('p', 'arena-p', 'まだ対戦の記録がありません。'));
return;
}
const list = onlineArenaEl2('ul', 'arena-history-list');
history.slice(0, 10).forEach((h: any) => {
const row = onlineArenaEl2('li', `arena-history-row${h.won ? ' win' : ' lose'}`);
row.append(onlineArenaEl2('span', 'arena-history-kind', h.defender ? 'あなたの編成が戦いました' : 'あなたが挑戦しました'));
row.append(onlineArenaEl2('span', 'arena-history-name', onlineArenaPlayerDisplayName(h.opponentName)));
row.append(onlineArenaEl2('span', 'arena-history-result', h.won ? '勝ち' : '負け'));
const dateText = onlineArenaHistoryDateText(h.reportedAt);
if (dateText) row.append(onlineArenaEl2('span', 'arena-history-date', dateText));
list.append(row);
});
host.append(list);
} catch (err) {
host.textContent = '';
host.append(onlineArenaEl2('p', 'arena-p', '対戦履歴を取得できませんでした。'));
}
}

// 表彰台に立つキャラの絵(2026/12/13 作り直し: カードではなく段の上に立つ舞台)。
// ランキングAPIは名前と勝敗だけなので、他プレイヤーの見た目は分からない。
// 自分は実際の主人公の姿、他は主人公モデルの見た目違いを代表として立たせる。
// 絵が作れない環境では名前の頭文字タイルに落とす(情報は名前札で出す)。
const onlineArenaPodiumCharCache: Record<string, string> = {};
function onlineArenaPodiumCharUrl(rank: number, isMine: boolean): string {
try {
const w = window as any;
if (typeof w.getPartyPortraitUrl !== 'function') return '';
if (isMine && w.TRAINER) return String(w.getPartyPortraitUrl(w.TRAINER) || '');
const variants = [
{ skin: 'd', appearance: 'cap', gender: 'boy' },
{ skin: 'a', appearance: 'short', gender: 'boy' },
{ skin: 'm', appearance: 'ribbon', gender: 'girl' },
];
const v = variants[Math.min(Math.max(rank - 1, 0), variants.length - 1)]!;
const key = `${v.skin}-${v.appearance}-${v.gender}`;
if (onlineArenaPodiumCharCache[key]) return onlineArenaPodiumCharCache[key];
const fighterLike = {
isTrainer: true, form: 'human', skin: v.skin, appearance: v.appearance, gender: v.gender,
equips: { '頭': null, '服': null, '足': null },
};
const url = String(w.getPartyPortraitUrl(fighterLike) || '');
if (url && (fighterLike as any)._portraitUrl === url) onlineArenaPodiumCharCache[key] = url; // loop12: 素材未到着の仮姿を固定しない
return url;
} catch (err) {
return '';
}
}

// 2026/12/17 夜間点検: 自分の行判定はサーバーの isSelf を優先する。
// playerId は互換のため残っているが、伏せられても「あなた」印と順位が
// 出るようにする（playerId照合はフォールバック）。
function onlineArenaMyRankingIndex(ranking: any[]): number {
const selfIndex = ranking.findIndex((r: any) => r && r.isSelf === true);
if (selfIndex >= 0) return selfIndex;
const cs = onlineCloud();
const myId = cs && typeof cs.playerId === 'function' ? String(cs.playerId() || '') : '';
return myId ? ranking.findIndex((r: any) => String((r && r.playerId) || '') === myId) : -1;
}

async function onlineRenderArenaRanking(host: HTMLElement): Promise<void> {
host.textContent = '読み込み中……';
try {
// 立つキャラの絵を撮る前に、主人公モデルと見た目の絵の読み込みを待つ(取得と並行)。
// 読み込み前に撮ると従来モデルや別の服の絵で固定されてしまうため。待ち切れなくても進む。
const charWait = (async () => {
try {
const w = window as any;
const waits: Promise<any>[] = [];
if (typeof w.loadBlockyHeroAssets === 'function') waits.push(w.loadBlockyHeroAssets());
if (typeof w.loadBlockySkinTexture === 'function') {
for (const skin of ['d', 'a', 'm', w.TRAINER && w.TRAINER.skin]) waits.push(w.loadBlockySkinTexture(skin));
}
await Promise.all(waits);
} catch (err) { /* 見た目だけなので続ける */ }
})();
// 表彰台は上位3位だけ見せるが、自分の順位(4位以下)を正確に出すため取得は100件(サーバー上限)
const result = await onlineApi('GET', '/api/v1/arena/ranking?limit=100');
const ranking = result.body && Array.isArray(result.body.ranking) ? result.body.ranking : null;
host.textContent = '';
if (result.status !== 200 || !ranking) {
host.append(onlineArenaEl2('p', 'arena-p', 'ランキングを取得できませんでした。'));
return;
}
if (ranking.length === 0) {
host.append(onlineArenaEl2('p', 'arena-p', 'まだ記録がありません。'));
return;
}
const myIndex = onlineArenaMyRankingIndex(ranking);
onlineArenaMyRankCache = myIndex >= 0 ? myIndex + 1 : null;
await Promise.race([charWait, new Promise((resolve) => setTimeout(resolve, 5000))]);
// 表彰台: 1位が中央で一番高く、2位・3位が左右に並ぶ。4位以下の一覧は出さない。
// DOM順は1位→2位→3位(読み上げ順)、配置はCSSのgrid-columnで 2位|1位|3位 にする。
// 3人未満のときは空の段を出さず、1位は中央のままにする。
const podium = onlineArenaEl2('div', 'arena-ranking-podium');
podium.setAttribute('role', 'list');
podium.setAttribute('aria-label', 'ランキング上位3位');
ranking.slice(0, 3).forEach((r: any, i: number) => {
const isMine = i === myIndex;
const place = onlineArenaEl2('div', `arena-podium-place rank-${i + 1}${isMine ? ' mine' : ''}`);
place.setAttribute('role', 'listitem');
place.setAttribute('aria-label', `${i + 1}位 ${onlineArenaPlayerDisplayName(r.displayName)} 勝ち${r.wins ?? 0} 負け${r.losses ?? 0}${isMine ? ' あなた' : ''}`);
// 舞台の形: キャラが段の上に立ち、名前札は段の前面に付く
const figure = onlineArenaEl2('div', 'arena-podium-figure');
figure.setAttribute('aria-hidden', 'true');
const charUrl = onlineArenaPodiumCharUrl(i + 1, isMine);
if (charUrl) {
const img = document.createElement('img');
img.className = 'arena-podium-char';
img.src = charUrl;
img.alt = '';
figure.append(img);
} else {
figure.append(onlineArenaEl2('span', 'arena-podium-char arena-podium-char-empty', onlineArenaPlayerDisplayName(r.displayName).slice(0, 1)));
}
figure.append(onlineArenaEl2('span', 'arena-podium-medal', i === 0 ? '👑' : (i === 1 ? '🥈' : '🥉')));
place.append(figure);
const step = onlineArenaEl2('div', 'arena-podium-step');
step.append(onlineArenaEl2('span', 'arena-podium-step-num', `${i + 1}`));
const card = onlineArenaEl2('div', 'arena-podium-card');
card.append(onlineArenaEl2('span', 'arena-ranking-rank', `${i + 1}位`));
card.append(onlineArenaEl2('span', 'arena-ranking-name', onlineArenaPlayerDisplayName(r.displayName)));
if (isMine) card.append(onlineArenaEl2('span', 'arena-ranking-you', 'あなた'));
card.append(onlineArenaEl2('span', 'arena-ranking-record', `勝ち${r.wins ?? 0}／負け${r.losses ?? 0}`));
step.append(card);
place.append(step);
podium.append(place);
});
host.append(podium);
// 自分の順位は表彰台の下に1行で示す(3位以内なら表彰台の「あなた」印でも分かる)
const mineLine = onlineArenaEl2('p', 'arena-ranking-mine');
if (myIndex >= 0) {
const mine = ranking[myIndex];
mineLine.textContent = `あなたは ${myIndex + 1}位です（勝ち${mine.wins ?? 0}／負け${mine.losses ?? 0}）`;
} else if (onlineArenaMeCache && (onlineArenaMeCache.wins || onlineArenaMeCache.losses)) {
// 2026/12/25 修正(周AC点検): 取得上限(100件)に届いていないのに
// 「上位○位の外」と出すと実態と違う。その場合は未掲載として出す。
mineLine.textContent = ranking.length >= 100
? `あなたの順位は上位${ranking.length}位の外です（${onlineArenaRecordText(onlineArenaMeCache)}）`
: `あなたの順位はまだランキングに載っていません（${onlineArenaRecordText(onlineArenaMeCache)}）`;
} else {
mineLine.textContent = '対戦すると、ここに順位が載ります';
}
host.append(mineLine);
} catch (err) {
host.textContent = '';
host.append(onlineArenaEl2('p', 'arena-p', 'ランキングを取得できませんでした。'));
}
}

// 2026/12/25修正(周BI): 「対戦相手を探す」「もう一度対戦」の二重押しで
// 相手取得を二重に発行し、使われない試合が作られていた。検索中の世代を
// 覚えて二重押しを止める。キャンセル・画面を閉じる等で世代が進んだら
// 検索し直せる(古い検索の完了は世代チェックで捨てる従来どおり)。
let onlineArenaFindSeq: number | null = null;
async function onlineFindArenaOpponent(): Promise<void> {
if (onlineArenaFindSeq !== null && onlineArenaFindSeq === onlineArenaViewSeq) return;
const seq = ++onlineArenaViewSeq;
onlineArenaFindSeq = seq;
try {
await onlineFindArenaOpponentInner(seq);
} finally {
if (onlineArenaFindSeq === seq) onlineArenaFindSeq = null;
}
}

async function onlineFindArenaOpponentInner(seq: number): Promise<void> {
if (!onlineVersusUnlocked()) { showToast(onlineVersusLockedText()); onlineRenderArenaLocked(); return; }
const body = document.getElementById('arena-body');
// 2026/12/09 追加(みんなと対戦の体験): 検索の間を作る。経過秒を見せ、
// キャンセルでき、相手がすぐ決まっても少し待ってからVSへ進む。
const searchStartedAt = Date.now();
let searchTimer: number | null = null;
const stopSearchTimer = () => { if (searchTimer !== null) { window.clearInterval(searchTimer); searchTimer = null; } };
if (body) {
body.textContent = '';
const searchPanel = onlineArenaEl2('div', 'arena-searching');
searchPanel.append(onlineArenaEl2('span', 'online-spinner arena-search-spinner'));
searchPanel.append(onlineArenaEl2('p', 'arena-searching-title', '相手を探しています……'));
const searchCount = onlineArenaEl2('p', 'arena-searching-count', '0秒');
searchPanel.append(searchCount);
searchPanel.append(onlineArenaEl2('p', 'arena-note', 'ほかのプレイヤーの編成の中から対戦相手を選びます。'));
const cancelBtn = document.createElement('button');
cancelBtn.type = 'button';
cancelBtn.className = 'btn arena-search-cancel';
cancelBtn.textContent = 'キャンセル';
cancelBtn.addEventListener('click', () => {
stopSearchTimer();
onlineArenaViewSeq++;
void onlineRenderArenaHome();
});
searchPanel.append(cancelBtn);
body.append(searchPanel);
searchTimer = window.setInterval(() => {
if (seq !== onlineArenaViewSeq) { stopSearchTimer(); return; }
const sec = Math.floor((Date.now() - searchStartedAt) / 1000);
searchCount.textContent = `${sec}秒`;
}, 500);
}
try {
const result = await onlineApi('GET', '/api/v1/arena/opponent');
if (seq !== onlineArenaViewSeq) { stopSearchTimer(); return; }
const searchWaitMs = 2200 - (Date.now() - searchStartedAt);
if (searchWaitMs > 0) await new Promise((resolve) => window.setTimeout(resolve, searchWaitMs));
stopSearchTimer();
if (seq !== onlineArenaViewSeq) return;
if (result.status === 409) { showToast('先に編成を登録してください'); void onlineRenderArenaHome(); return; }
if (result.status === 404) { showToast('対戦相手がまだいません。少し待ってから試してください'); void onlineRenderArenaHome(); return; }
if (result.status !== 200) { showToast('対戦相手を取得できませんでした。少し待ってから試してね'); void onlineRenderArenaHome(); return; }
const members = JSON.parse(result.body.partyJson || '[]');
if (!Array.isArray(members) || members.length === 0) { showToast('対戦相手の編成が不正でした'); void onlineRenderArenaHome(); return; }
onlineArenaOpponent = {
matchId: String(result.body.matchId),
opponentName: String(result.body.opponentName || '').trim(),
members: members.slice(0, 4),
};
onlineShowArenaFoundIntro();
 } catch (err) {
stopSearchTimer();
// キャンセル済みなら、遅れて来た失敗で表示を上書きしない
if (seq !== onlineArenaViewSeq) return;
showToast('通信に失敗しました。少し待ってから試してね');
void onlineRenderArenaHome();
}
}

let onlineArenaMyRankCache: number | null = null;
let onlineArenaRankBeforeBattle: number | null = null;

let onlineArenaFirstMoveText = '';

function onlineArenaMyFighters(): any[] {
// 2026/12/09 修正(4対4化): 相手の編成にも主人公が入るため、自分側も
// 主人公+仲間3体を返す(ゲストNPCは含めない)。
const partyNow: any[] = (typeof (window as any).party !== 'undefined') ? (window as any).party : [];
const trainerNow = (window as any).TRAINER;
return trainerNow ? [trainerNow, ...partyNow.slice(0, 3)] : partyNow.slice(0, 3);
}

/** 相手の登録編成に主人公が含まれるか(旧登録は仲間のみ) */
function onlineArenaOpponentHasTrainer(): boolean {
if (!onlineArenaOpponent) return false;
return onlineArenaOpponent.members.some((m: any) => !!onlineArenaNormalize(m).isTrainer);
}

function onlineArenaFighterSpeed(f: any): number {
// 2026/12/15 修正(残り点検): getSpeed には乱数(+0〜2)が入るため、表示のたびに
// 先攻が変わりうる。表示は乱数なしの基準値で決める(実戦の行動順の乱数は従来どおり)。
// 2026/12/15 修正(夜間バグ探し第3周): 基準値の式自体も実戦 getSpeed
// (battle-scene.ts) に合わせる。主人公は食べた仲間のすばやさ分を含み、
// 仲間は鮮度のすばやさ倍率を含む。すばやさバフは戦闘開始で消えるため入れない。
if (f?.isTrainer) {
return 14 + ((typeof eatenBonus !== 'undefined' && typeof eatenBonus.spd === 'number') ? eatenBonus.spd : 0);
}
const atk = typeof f?.atk === 'number'
? f.atk
: ((f?.typeRef && typeof f.typeRef.atk === 'number') ? f.typeRef.atk : 5);
const drawnSpdBonus = (f?.isDrawnAlly && typeof f?.spd === 'number') ? Math.max(0, f.spd - 10) : 0;
const freshnessSpdMult = (typeof getFreshnessEffects === 'function')
? getFreshnessEffects(f).spdMult : 1;
return (6 + atk * 0.9 + drawnSpdBonus) * freshnessSpdMult;
}

function onlineArenaMemberSpeed(raw: any): number {
const snap = onlineArenaNormalize(raw);
const direct = (typeof snap.spd === 'number') ? snap.spd : snap.speed;
if (typeof direct === 'number' && Number.isFinite(direct)) return direct;
const types = (window as any).ENEMY_TYPES;
if (Array.isArray(types)) {
const t = types.find((x: any) => x && x.name === snap.typeName);
if (t && typeof t.spd === 'number') return t.spd;
}
return 10;
}

/** 先攻は両編成で一番すばやい者の速さで決まる(行動順と同じ基準) */
function onlineArenaFirstMove(members: any[]): { mine: boolean; text: string } {
// 相手に主人公がいない旧登録では自分も仲間だけが戦うため、先攻判定も同じ編成で見る
const myFirstMoveFighters = onlineArenaOpponentHasTrainer()
? onlineArenaMyFighters()
: onlineArenaMyFighters().filter((f: any) => !f.isTrainer);
const myMax = Math.max(0, ...myFirstMoveFighters.filter((f: any) => (f.hp || 0) > 0).map((f: any) => onlineArenaFighterSpeed(f)));
const oppMax = Math.max(0, ...members.map((m: any) => onlineArenaMemberSpeed(m)));
const mine = myMax >= oppMax;
// 2026/12/16 修正(判断待ち対応): 実戦は乱数+0〜2等で初手が変わりうるため断定しない
  return { mine, text: mine ? 'すばやさ有利：あなた（行動順はゆらぎあり）' : 'すばやさ有利：相手（行動順はゆらぎあり）' };
}

/** VS画面と登場演出で共通の集計(先攻・両編成のLv合計) */
let onlineArenaVsSummaryCache: { matchId: string; summary: { firstMove: { mine: boolean; text: string }; opponentLevelTotal: number; myLevelTotal: number } } | null = null;

function onlineArenaVsSummary(): { firstMove: { mine: boolean; text: string }; opponentLevelTotal: number; myLevelTotal: number } {
const opponent = onlineArenaOpponent;
if (!opponent) return { firstMove: { mine: true, text: 'すばやさ有利：あなた（行動順はゆらぎあり）' }, opponentLevelTotal: 0, myLevelTotal: 0 };
// 先攻判定はすばやさ計算に乱数が入るため、同じ対戦では一度決めた結果を使い回す
// (登場演出とVS画面で先攻表示が食い違わないように)
if (onlineArenaVsSummaryCache && onlineArenaVsSummaryCache.matchId === opponent.matchId) {
return onlineArenaVsSummaryCache.summary;
}
const firstMove = onlineArenaFirstMove(opponent.members);
const opponentLevelTotal = opponent.members.reduce((sum: number, m: any) => sum + (onlineArenaNormalize(m).level || 1), 0);
// 実際に戦う編成(相手に主人公がいない旧登録なら自分も仲間だけ)で合計する
const myBattleFighters = onlineArenaOpponentHasTrainer()
? onlineArenaMyFighters()
: onlineArenaMyFighters().filter((f: any) => !f.isTrainer);
const myLevelTotal = myBattleFighters.reduce((sum: number, f: any) => sum + (Number(f.level) || 1), 0);
const summary = { firstMove, opponentLevelTotal, myLevelTotal };
onlineArenaVsSummaryCache = { matchId: opponent.matchId, summary };
return summary;
}

/** 相手が決まった瞬間の登場演出。短く見せてVS画面へ進む(タップで飛ばせる) */
function onlineShowArenaFoundIntro(): void {
const body = document.getElementById('arena-body');
if (!body || !onlineArenaOpponent) return;
// loop32島: 縦持ちゲート・タブ非表示の裏で検索が終わると、登場演出と
// ファンファーレだけが消費されていた。見える状態になるまで登場自体を
// 保留する(待ち時間は増やさず、保留中は世代が変わったら中止する)
const scheduleHeldIntro = (window as any).scheduleHeldTimeout as
  ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
const introHeld = !!((window as any).isPortraitOrientationBlocked?.()
  || (typeof document !== 'undefined' && document.hidden));
if (introHeld && typeof scheduleHeldIntro === 'function') {
  const seqAtDefer = onlineArenaViewSeq;
  scheduleHeldIntro(() => {
    if (seqAtDefer !== onlineArenaViewSeq) return;
    onlineShowArenaFoundIntro();
  }, 1);
  return;
}
const seq = ++onlineArenaViewSeq;
const summary = onlineArenaVsSummary();
onlineArenaFirstMoveText = summary.firstMove.text;
body.textContent = '';
const panel = onlineArenaEl2('div', 'arena-found');
panel.id = 'arena-found';
panel.append(onlineArenaEl2('p', 'arena-found-title', '相手が見つかりました！'));
const names = onlineArenaEl2('div', 'arena-found-names');
names.append(onlineArenaEl2('span', 'arena-found-name arena-found-opponent', onlineArenaOpponentPartyLabel(onlineArenaOpponent.opponentName)));
names.append(onlineArenaEl2('span', 'arena-vs-mark arena-found-mark', 'VS'));
names.append(onlineArenaEl2('span', 'arena-found-name arena-found-mine', 'あなたの編成'));
panel.append(names);
panel.append(onlineArenaEl2('p', 'arena-found-strength', `相手の強さ：Lv合計 ${summary.opponentLevelTotal} ／ あなたの強さ：Lv合計 ${summary.myLevelTotal}`));
panel.append(onlineArenaEl2('p', 'arena-found-firstmove', `${summary.firstMove.text}（すばやさで決まります）`));
panel.append(onlineArenaEl2('p', 'arena-found-hint', 'タップで進む'));
body.append(panel);
try {
const sfx = (window as any).SFX;
if (sfx && typeof sfx.fanfare === 'function') sfx.fanfare();
} catch (err) { /* noop */ }
let advanced = false;
const advance = () => {
if (advanced) return;
advanced = true;
if (seq !== onlineArenaViewSeq) return;
onlineRenderArenaVs();
};
panel.addEventListener('click', advance);
// loop32島: 自動進行も保留タイマーへ(縦持ち・タブ非表示で1600msを
// 消費してVS画面へ進んでいた。表示時間・タップ飛ばしは不変)
const scheduleHeldAdvance = (window as any).scheduleHeldTimeout as
  ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
if (typeof scheduleHeldAdvance === 'function') scheduleHeldAdvance(advance, 1600);
else window.setTimeout(advance, 1600);
}

/** 両列で同じ高さの見出しを作る(先攻/後攻バッジと戦績の有無でカード開始位置がずれないように) */
function onlineArenaVsHead(name: string, levelTotal: number, isFirst: boolean, recordText: string): HTMLElement {
const head = onlineArenaEl2('div', 'arena-vs-head');
head.append(onlineArenaEl2('h3', 'arena-vs-name', name));
head.append(onlineArenaEl2('p', 'arena-vs-strength', `編成の強さ：Lv合計 ${levelTotal}`));
const meta = onlineArenaEl2('div', 'arena-vs-meta');
meta.append(onlineArenaEl2('span', `arena-vs-firstmove${isFirst ? '' : ' is-second'}`, isFirst ? '先攻' : '後攻'));
if (recordText) meta.append(onlineArenaEl2('span', 'arena-vs-record', recordText));
head.append(meta);
return head;
}

function onlineRenderArenaVs(): void {
const body = document.getElementById('arena-body');
if (!body || !onlineArenaOpponent) return;
onlineArenaViewSeq++;
body.textContent = '';
const vs = onlineArenaEl2('div', 'arena-vs');
const summary = onlineArenaVsSummary();
const firstMove = summary.firstMove;
onlineArenaFirstMoveText = firstMove.text;
const opponentSide = onlineArenaEl2('section', 'arena-vs-side arena-vs-opponent');
opponentSide.append(onlineArenaVsHead(onlineArenaOpponentPartyLabel(onlineArenaOpponent.opponentName), summary.opponentLevelTotal, !firstMove.mine, ''));
opponentSide.append(onlineArenaOpponentCards(onlineArenaOpponent.members));
vs.append(opponentSide);
const vsCenter = onlineArenaEl2('div', 'arena-vs-center');
vsCenter.append(onlineArenaEl2('div', 'arena-vs-mark', 'VS'));
vsCenter.append(onlineArenaEl2('p', 'arena-vs-firstmove-note', `${firstMove.text}（すばやさで決まります）`));
vs.append(vsCenter);
const mySide = onlineArenaEl2('section', 'arena-vs-side arena-vs-mine');
mySide.append(onlineArenaVsHead('自分の編成', summary.myLevelTotal, firstMove.mine, onlineArenaMeCache ? onlineArenaRecordText(onlineArenaMeCache) : ''));
mySide.append(onlineArenaMyBattleCards());
vs.append(mySide);
body.append(vs);
const actions = onlineArenaEl2('div', 'arena-actions');
const fightBtn = document.createElement('button');
fightBtn.type = 'button';
fightBtn.className = 'btn arena-main-btn arena-fight-btn';
fightBtn.textContent = '戦う';
fightBtn.addEventListener('click', () => {
fightBtn.disabled = true;
onlineArenaRankBeforeBattle = onlineArenaMyRankCache;
onlineBeginArenaBattle();
if (!onlineArenaMatchId) fightBtn.disabled = false;
});
const backBtn = document.createElement('button');
backBtn.type = 'button';
backBtn.className = 'btn';
backBtn.textContent = 'やめる';
backBtn.addEventListener('click', () => { onlineArenaOpponent = null; void onlineRenderArenaHome(); });
actions.append(fightBtn, backBtn);
body.append(actions);
}

/** 戦闘前の味方HP/MPを控える(アリーナは消耗しない) */
function onlineCaptureArenaPreBattle(): void {
const fighters: any[] = (typeof (window as any).getAllFighters === 'function')
? (window as any).getAllFighters()
: ((typeof (window as any).party !== 'undefined') ? (window as any).party : []);
onlineArenaPreBattle = fighters.map((f) => ({ fighter: f, hp: f.hp || 0, mp: f.mp || 0 }));
}

/** 戦闘後に味方HP/MPを戦闘前へ戻す */
function onlineRestoreArenaPreBattle(): void {
// 対称化の味方差し替えは戦闘終了で必ず外す(復元が二重に呼ばれても安全)
(window as any).arenaBattleFighters = null;
if (!onlineArenaPreBattle) return;
for (const saved of onlineArenaPreBattle) {
const f = saved.fighter;
if (!f) continue;
f.hp = Math.max(0, Math.min(Math.round(f.maxHp || saved.hp), saved.hp));
f.mp = Math.max(0, Math.min(Math.round(f.maxMp || saved.mp), saved.mp));
}
onlineArenaPreBattle = null;
// 表示更新の失敗で結果表示まで止めない(数値の復元自体は上で済んでいる)
try { if (typeof (window as any).updateAllyHpList === 'function') (window as any).updateAllyHpList(); } catch (err) { /* noop */ }
try { if (typeof (window as any).updatePartyPanel === 'function') (window as any).updatePartyPanel(); } catch (err) { /* noop */ }
}

/** 周AH: みんなと対戦が外から終わったとき(endBattle)の片付け。
 * 勝敗が確定していない試合は記録せず、戦闘前HP・MPへ戻して編成差し替えを外す。
 * 確定後の通常の終了では何もしない(結果処理が復元・表示まで担う)。 */
function onlineArenaAbandonBattle(): void {
if (onlineArenaResultDecided) return;
if (!onlineArenaMatchId && !onlineArenaPreBattle && !(window as any).arenaBattleFighters) return;
onlineArenaMatchId = null;
onlineArenaOpponent = null;
onlineArenaVsSummaryCache = null;
onlineRestoreArenaPreBattle();
}
(window as any).onArenaBattleAbandoned = onlineArenaAbandonBattle;

/**
 * 2026/12/26修正(周DF): セーブ置き換えでみんなと対戦の状態も畳む。
 * 戦闘中は周CXの戦闘畳みが片付けるが、相手発見/VS画面(試合成立済み・
 * 戦闘前)と決着後の結果待ちは素通りしていた。残すと置き換え前の相手
 * 編成との試合を置き換え後の編成で始められたり、結果画面が置き換え後の
 * 冒険の上に開いたりしていた。結果控え/節目控えの救済付与はアカウント
 * 側の記録のため従来どおり残す(消すと報酬が恒久に失われる)。
 */
function resetOnlineArenaStateForSaveRestore(): void {
onlineArenaSaveEpoch++;
onlineCloseArena();
onlineArenaMatchId = null;
onlineArenaResultDecided = false;
onlineArenaOpponent = null;
onlineArenaOpponentName = '';
onlineArenaPreBattle = null;
onlineArenaVsSummaryCache = null;
onlineArenaMeCache = null;
onlineArenaMyRankCache = null;
onlineArenaRankBeforeBattle = null;
onlineArenaFirstMoveText = '';
onlineArenaTab = 'battle';
(window as any).arenaBattleFighters = null;
}
(window as any).resetOnlineArenaStateForSaveRestore = resetOnlineArenaStateForSaveRestore;
// 周DE: アリーナ試合の世代。勝敗確定後の結果送信・結果表示待ち中に
// セーブが置き換わると、旧試合の結果画面・島再表示・戦闘前HP復元が
// 置き換え後の冒険へ漏れていた(周CC世代ガードの横展開漏れ)。
// 結果控え・節目控えの行列は既知の判断待ちのためここでは触らない。
let onlineArenaSaveEpoch = 0; // 周DF: セーブ置き換えの世代。決着後の結果表示が置き換え後の冒険へ開かないための印
let onlineArenaBattleGen = 0;
function resetArenaStateForSaveRestore(): void {
onlineArenaBattleGen++;
onlineArenaMatchId = null;
onlineArenaOpponent = null;
onlineArenaVsSummaryCache = null;
onlineArenaResultDecided = false;
onlineArenaPreBattle = null;
(window as any).arenaBattleFighters = null;
onlineCloseArena();
}
(window as any).resetArenaStateForSaveRestore = resetArenaStateForSaveRestore;

function onlineBeginArenaBattle(): void {
if (!onlineVersusUnlocked()) { showToast(onlineVersusLockedText()); onlineRenderArenaLocked(); return; }
if (!onlineArenaOpponent) return;
// 周AH: 「戦う」の二重押しで同じ試合を二重に始めない(戦闘前HPの控えも上書きしない)
if (onlineArenaMatchId === onlineArenaOpponent.matchId) return;
if (typeof (window as any).startBattle !== 'function') { showToast('対戦の準備ができていません。ゲームを再読み込みしてください'); return; }
onlineArenaMatchId = onlineArenaOpponent.matchId;
onlineArenaVsSummaryCache = null;
onlineArenaResultDecided = false;
onlineArenaOpponentName = onlineArenaOpponent.opponentName;
// 周CD: 編成構築が例外になると matchId が残り「戦う」が押せないまま
// 再挑戦もできなかった(周BJの空編成と同系統)。失敗したら戻す。
let arenaParty: any[];
try {
arenaParty = onlineArenaOpponent.members.map((m: any, i: number) => onlineBuildArenaEnemy(m, i));
} catch (err) {
onlineArenaMatchId = null;
showToast('対戦相手の編成が不正でした');
return;
}
if (!arenaParty.length) { onlineArenaMatchId = null; showToast('対戦相手の編成が不正でした'); return; } // 周BJ: matchIdを残すと戦うボタンが押せないまま再挑戦もできない
const seed = arenaParty[0];
seed.arenaParty = arenaParty;
// 4対4化: 相手の編成に主人公がいれば自分も主人公入り、いない旧登録の相手とは
// 仲間だけの3対3で公平に戦う。終了時の復元で外す。
(window as any).arenaBattleFighters = onlineArenaOpponentHasTrainer()
? onlineArenaMyFighters()
: onlineArenaMyFighters().filter((f: any) => !f.isTrainer);
onlineCaptureArenaPreBattle();
onlineCloseArena();
// 島画面から戦闘を始めると、島オーバーレイが表示中のまま戦闘描画が止まってしまう
// (main.ts の animate が島分岐を優先するため)。戦闘前に島を隠し、終了時に戻す。
const islandEl = document.getElementById('island-overlay');
if (islandEl) islandEl.style.display = 'none';
showToast(`${onlineArenaOpponentPartyLabel(onlineArenaOpponentName)}と対戦します！`);
if (typeof (window as any).startBattle === 'function') (window as any).startBattle(seed);
}

// 2026/12/17 夜間点検: アリーナ結果は送信前に控え(pending)を残す。
// 応答喪失・通信失敗・保存失敗で、サーバー側の勝敗記録だけ残って
// 報酬コインが恒久に消えていた（プレゼント・節目報酬と同じ控え方式）。
const ONLINE_ARENA_RESULT_PENDING_KEY = 'kuutabi_arena_result_pending_v1';
type OnlineArenaResultReport = { ok: boolean; rewardCoins: number; wins: number | null; losses: number | null };
let onlineArenaResultPendingInFlight: Promise<Map<string, OnlineArenaResultReport>> | null = null;

// 2026/12/25修正(周BI): 前戦の控えを送信中に次戦が終わると、次戦の控えが
// 前戦を上書きし、送信中の処理の結果を次戦の結果として返していたため、
// 次戦の勝敗・報酬が送信されずに消えていた。控えは試合ごとの待ち行列に
// し、順番に送る。1件のときは従来どおり単体形式で保存する(旧版互換)。
function onlineArenaResultPendingList(): any[] {
try {
const raw = localStorage.getItem(ONLINE_ARENA_RESULT_PENDING_KEY);
const parsed = raw ? JSON.parse(raw) : null;
const list = Array.isArray(parsed) ? parsed : (parsed ? [parsed] : []);
return list.filter((pending: any) => pending && typeof pending.matchId === 'string'
&& (pending.result === 'win' || pending.result === 'lose'));
} catch (err) { return []; }
}

function onlineArenaResultPending(): any {
return onlineArenaResultPendingList()[0] || null;
}

function onlineArenaResultSetPendingList(list: any[]): void {
try {
if (!list.length) localStorage.removeItem(ONLINE_ARENA_RESULT_PENDING_KEY);
else if (list.length === 1) localStorage.setItem(ONLINE_ARENA_RESULT_PENDING_KEY, JSON.stringify(list[0]));
else localStorage.setItem(ONLINE_ARENA_RESULT_PENDING_KEY, JSON.stringify(list));
} catch (err) { /* 控えが残せなくても送信自体は進める */ }
}

/** 同じ試合の控えがあれば置き換え、無ければ待ち行列の末尾へ足す */
function onlineArenaResultUpsertPending(pending: any): void {
const list = onlineArenaResultPendingList();
const idx = list.findIndex((p: any) => p.matchId === pending.matchId);
if (idx >= 0) list[idx] = pending;
else list.push(pending);
onlineArenaResultSetPendingList(list);
}

/** その試合の控えだけを取り除く(他の試合の控えは残す) */
function onlineArenaResultRemovePending(matchId: string): void {
onlineArenaResultSetPendingList(
onlineArenaResultPendingList().filter((p: any) => p.matchId !== matchId));
}

/** 報酬コインを付与して保存する。保存できたら控えを消して true。 */
function onlineGrantArenaResultCoins(pending: any, reward: number): boolean {
const w = window as any;
const before = (typeof w.coins === 'number') ? w.coins : null;
if (reward > 0 && before !== null) {
w.coins += reward;
try { if (typeof w.updateCurrencyUI === 'function') w.updateCurrencyUI(); } catch (err) { /* noop */ }
}
let saved = true;
try { saved = (typeof w.saveGame === 'function') ? w.saveGame(false) !== false : true; } catch (err) { saved = false; }
if (!saved) {
// 保存できない間は付与を戻し、控えから再付与できるようにする
if (before !== null) w.coins = before;
try { if (typeof w.updateCurrencyUI === 'function') w.updateCurrencyUI(); } catch (err) { /* noop */ }
onlineArenaResultUpsertPending({ ...pending, rewardCoins: reward });
return false;
}
onlineArenaResultRemovePending(pending.matchId);
return true;
}

async function onlineSendArenaResultPending(pending: any): Promise<{ ok: boolean; rewardCoins: number; wins: number | null; losses: number | null }> {
// 報酬額が分かっている控え（保存失敗からの再付与）は再送信しない
if (typeof pending.rewardCoins === 'number') {
const granted = onlineGrantArenaResultCoins(pending, pending.rewardCoins);
return { ok: granted, rewardCoins: granted ? pending.rewardCoins : 0, wins: null, losses: null };
}
try {
const res = await onlineApi('POST', '/api/v1/arena/results', { matchId: pending.matchId, result: pending.result });
if (res.status === 200) {
const reward = Number(res.body.rewardCoins) || 0;
const wins = (typeof res.body.wins === 'number') ? res.body.wins : null;
const losses = (typeof res.body.losses === 'number') ? res.body.losses : null;
if (wins !== null && losses !== null) {
onlineArenaMeCache = { ...(onlineArenaMeCache || {}), wins, losses, registered: true };
}
const granted = onlineGrantArenaResultCoins(pending, reward);
if (!granted) showToast('報酬コインは、次にみんなと対戦を開いたときに渡します。');
return { ok: true, rewardCoins: granted ? reward : 0, wins, losses };
}
if (res.status === 409) {
// 記録済み（応答喪失からの再送）。サーバーが返す報酬額で付与する
let wins409: number | null = (typeof res.body.wins === 'number') ? res.body.wins : null;
let losses409: number | null = (typeof res.body.losses === 'number') ? res.body.losses : null;
if (wins409 === null || losses409 === null) {
try {
const me = await onlineApi('GET', '/api/v1/arena/me');
if (me.status === 200 && me.body) {
wins409 = (typeof me.body.wins === 'number') ? me.body.wins : wins409;
losses409 = (typeof me.body.losses === 'number') ? me.body.losses : losses409;
onlineArenaMeCache = { ...(onlineArenaMeCache || {}), ...me.body, registered: true };
}
} catch (err) { /* noop */ }
}
const reward409 = (typeof res.body.rewardCoins === 'number') ? res.body.rewardCoins : null;
if (reward409 === null) {
// 報酬額が分からない間は控えを残し、次回開いたときに再送する
return { ok: true, rewardCoins: 0, wins: wins409, losses: losses409 };
}
const granted409 = onlineGrantArenaResultCoins(pending, reward409);
return { ok: true, rewardCoins: granted409 ? reward409 : 0, wins: wins409, losses: losses409 };
}
// 通信失敗などは控えを残して、次にみんなと対戦を開いたときに再送する
return { ok: false, rewardCoins: 0, wins: null, losses: null };
} catch (err) {
return { ok: false, rewardCoins: 0, wins: null, losses: null };
}
}

/**
 * 控えの待ち行列を順番に送る。送信中に次戦の控えが足されたら、その分も
 * 続けて送る(周BI)。失敗した試合・報酬額が分からない試合で止め、その
 * 控えは次回開いたときの再送に残す。戻り値は試合ごとの結果。
 */
function onlineRunArenaResultPendingQueue(): Promise<Map<string, OnlineArenaResultReport>> {
if (onlineArenaResultPendingInFlight) return onlineArenaResultPendingInFlight;
onlineArenaResultPendingInFlight = (async () => {
const reports = new Map<string, OnlineArenaResultReport>();
for (;;) {
const next = onlineArenaResultPendingList()[0];
if (!next || reports.has(next.matchId)) break;
const report = await onlineSendArenaResultPending(next);
reports.set(next.matchId, report);
if (!report.ok) break;
// 報酬額不明(409)・保存失敗で控えが残った試合は、ここで止める
if (onlineArenaResultPendingList().some((p: any) => p.matchId === next.matchId)) break;
}
return reports;
})().finally(() => { onlineArenaResultPendingInFlight = null; });
return onlineArenaResultPendingInFlight;
}

async function onlineProcessArenaResultPending(): Promise<OnlineArenaResultReport | null> {
const initialIds = onlineArenaResultPendingList().map((p: any) => p.matchId);
if (!initialIds.length && !onlineArenaResultPendingInFlight) return null;
const reports = await onlineRunArenaResultPendingQueue();
// 開いた時点で控えにあった分だけをまとめて知らせる(次戦分は結果画面で出す)
let rewardCoins = 0;
let wins: number | null = null;
let losses: number | null = null;
let ok = true;
for (const matchId of initialIds) {
const report = reports.get(matchId);
if (!report) { ok = false; continue; }
if (!report.ok) ok = false;
rewardCoins += report.rewardCoins;
if (report.wins !== null) wins = report.wins;
if (report.losses !== null) losses = report.losses;
}
if (rewardCoins > 0) showToast(`アリーナの報酬 ${rewardCoins}コインを受け取りました`);
return { ok, rewardCoins, wins, losses };
}

async function onlineReportArenaResult(result: 'win' | 'lose'): Promise<OnlineArenaResultReport> {
if (!onlineArenaMatchId) return { ok: false, rewardCoins: 0, wins: null, losses: null };
const pending = { matchId: onlineArenaMatchId, result, rewardCoins: null };
onlineArenaMatchId = null;
// 前戦の控えを上書きせず、待ち行列へ足してから順番に送る(周BI)
onlineArenaResultUpsertPending(pending);
let reports = await onlineRunArenaResultPendingQueue();
if (!reports.has(pending.matchId)) {
reports = await onlineRunArenaResultPendingQueue();
}
return reports.get(pending.matchId)
|| { ok: false, rewardCoins: 0, wins: null, losses: null };
}

function onlineShowArenaResult(result: 'win' | 'lose', report: { ok: boolean; rewardCoins: number; wins: number | null; losses: number | null }): void {
// 2026/12/15 修正(第3周): 結果表示まで来たら確定フラグの役目は終わり。
// 残すと次の通常・協力・PvP戦闘でもリタイアできなくなっていた。
onlineArenaResultDecided = false;
// 周AH: 終わった相手の編成を残さない(もう一度対戦は新しい相手を探す)
onlineArenaOpponent = null;
onlineArenaVsSummaryCache = null;
onlineArenaViewSeq++;
const overlay = onlineEnsureArenaModal();
overlay.hidden = false;
overlay.style.display = '';
const body = document.getElementById('arena-body');
if (!body) return;
body.textContent = '';
const panel = onlineArenaEl2('div', `arena-result ${result === 'win' ? 'win' : 'lose'}`);
panel.append(onlineArenaEl2('h3', 'arena-result-title', result === 'win' ? 'しょうり！' : 'はいぼく……'));
panel.append(onlineArenaEl2('p', 'arena-p', `${onlineArenaOpponentPartyLabel(onlineArenaOpponentName)}との対戦`));
if (report.ok) {
panel.append(onlineArenaEl2('p', 'arena-result-reward', `${report.rewardCoins}コイン獲得`));
if (report.wins !== null && report.losses !== null) {
panel.append(onlineArenaEl2('p', 'arena-result-record', `勝ち ${report.wins} ／ 負け ${report.losses}`));
}
} else {
panel.append(onlineArenaEl2('p', 'arena-p', '結果の記録に失敗しました。みんなと対戦の画面で戦績を確認してください。'));
}
const rankLine = onlineArenaEl2('p', 'arena-result-rank', '');
if (report.ok) {
panel.append(rankLine);
void (async () => {
try {
const rankingResult = await onlineApi('GET', '/api/v1/arena/ranking?limit=100');
const ranking = rankingResult.body && Array.isArray(rankingResult.body.ranking) ? rankingResult.body.ranking : null;
if (rankingResult.status !== 200 || !ranking) return;
const myIndex = onlineArenaMyRankingIndex(ranking);
const rankAfter = myIndex >= 0 ? myIndex + 1 : null;
onlineArenaMyRankCache = rankAfter;
if (rankAfter !== null && onlineArenaRankBeforeBattle !== null && rankAfter !== onlineArenaRankBeforeBattle) {
rankLine.textContent = `順位：${onlineArenaRankBeforeBattle}位 → ${rankAfter}位`;
} else if (rankAfter !== null) {
rankLine.textContent = `順位：${rankAfter}位`;
} else {
rankLine.textContent = `順位は上位${ranking.length}位の外です`;
}
} catch (err) { /* 順位が取れなくても結果表示はそのまま */ }
})();
}
panel.append(onlineArenaEl2('p', 'arena-note', '味方のHPとMPは戦闘前に戻っています。'));
// 2026/12/10 追加(勝利節目報酬): 結果画面にも次のごほうびまでの残り勝数を出す
const rewardLine = onlineArenaEl2('p', 'arena-result-reward-progress', '');
panel.append(rewardLine);
void (async () => {
try {
const rewardsResult = await onlineApi('GET', '/api/v1/arena/rewards');
if (rewardsResult.status !== 200 || !rewardsResult.body) return;
const next = Math.floor(Number(rewardsResult.body.nextMilestoneWins) || 0);
const toNext = Math.floor(Number(rewardsResult.body.winsToNext) || 0);
const claimable = Array.isArray(rewardsResult.body.milestones)
&& rewardsResult.body.milestones.some((m: any) => m && m.reached && !m.claimed);
rewardLine.textContent = claimable
? '勝利のごほうびを受け取れます。「みんなと対戦へ戻る」から受け取ってください。'
: (next > 0 ? `あと${toNext}勝で次のごほうび（${next}勝）です。` : '勝利のごほうびは全て達成しました。');
} catch (err) { /* 取れなくても結果表示はそのまま */ }
})();
body.append(panel);
const actions = onlineArenaEl2('div', 'arena-actions');
const againBtn = document.createElement('button');
againBtn.type = 'button';
againBtn.className = 'btn arena-main-btn';
againBtn.textContent = 'もう一度対戦';
againBtn.addEventListener('click', () => { void onlineFindArenaOpponent(); });
const homeBtn = document.createElement('button');
homeBtn.type = 'button';
homeBtn.className = 'btn';
homeBtn.textContent = 'みんなと対戦へ戻る';
homeBtn.addEventListener('click', () => { void onlineRenderArenaHome(); });
const islandBtn = document.createElement('button');
islandBtn.type = 'button';
islandBtn.className = 'btn';
islandBtn.textContent = '島へ戻る';
islandBtn.addEventListener('click', () => onlineCloseArena());
actions.append(againBtn, homeBtn, islandBtn);
body.append(actions);
}

(window as any).isArenaResultDecided = () => onlineArenaResultDecided;
(window as any).onArenaBattleVictory = (e: any) => {
if (onlineArenaResultDecided) return;
onlineArenaResultDecided = true;
const battleGen = onlineArenaBattleGen;
// 2026/12/16 修正(loop6): 確定時にタイマー・ラウンド実行を止め、HP・MP復元は
// 実行停止後の戦闘終了直前へ(復元後に残り行動で再び減らないように)
if (typeof (window as any).haltArenaBattleExecution === 'function') (window as any).haltArenaBattleExecution();
const epochAtDecide = onlineArenaSaveEpoch;
void (async () => {
const report = await onlineReportArenaResult('win');
// 周DE: 送信中に置き換わっていたら旧結果画面を出さない(控えは残る)
if (battleGen !== onlineArenaBattleGen) return;
const finish = () => {
// 周DF: 決着後にセーブが置き換わっていたら、結果画面・島復帰を
// 置き換え後の冒険へ開かない(戦闘自体は置き換え側で畳み済み)。
if (epochAtDecide !== onlineArenaSaveEpoch) return;
if (battleGen !== onlineArenaBattleGen) return;
onlineRestoreArenaPreBattle();
if (typeof (window as any).endBattle === 'function') (window as any).endBattle();
if (typeof (window as any).openIslandOverlay === 'function') (window as any).openIslandOverlay();
onlineShowArenaResult('win', report);
};
// loop33島: 戦後の島復帰・結果表示(900ms)も保留タイマーへ。縦持ち・
// タブ非表示の裏で消費されると、結果モーダルの入りと戦後ポップアップが
// 見えないまま開いていた(表示までの待ち時間は不変)
const scheduleHeldResult = (window as any).scheduleHeldTimeout as
  ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
const showResult = () => {
if (epochAtDecide !== onlineArenaSaveEpoch) return;
if (typeof (window as any).showPostBattlePopups === 'function') {
(window as any).showPostBattlePopups(finish);
} else {
finish();
}
};
if (typeof scheduleHeldResult === 'function') scheduleHeldResult(showResult, 900);
else setTimeout(showResult, 900);
})();
};

(window as any).onArenaBattleDefeat = () => {
if (onlineArenaResultDecided) return;
onlineArenaResultDecided = true;
const battleGen = onlineArenaBattleGen;
// 2026/12/16 修正(loop6): リタイア・全滅の確定時にタイマー・ラウンド実行を止め、
// HP・MP復元は実行停止後の戦闘終了直前へ(復元後に再び減らないように)
if (typeof (window as any).haltArenaBattleExecution === 'function') (window as any).haltArenaBattleExecution();
if (typeof (window as any).setActionButtons === 'function') (window as any).setActionButtons(false);
// 2026/12/24 修正(周R): 敗北確定時は味方・敵両方の途中モーションと
// 踏み込み・跳躍・拡大した姿勢を決着時専用戻しで待機へ戻す
// (ひんしは倒れた姿勢を維持する。結果表示までの待ち時間は不変)。
if (typeof (window as any).settleBattleEndPoses === 'function') (window as any).settleBattleEndPoses();
const epochAtDecide = onlineArenaSaveEpoch;
void (async () => {
const report = await onlineReportArenaResult('lose');
if (battleGen !== onlineArenaBattleGen) return;
// loop33島: 敗北側(1200ms)も勝利側と同じく保留タイマーへ(待ち時間は不変)
const scheduleHeldResult = (window as any).scheduleHeldTimeout as
  ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
const showResult = () => {
// 周DF: 決着後にセーブが置き換わっていたら結果画面を開かない(勝利側と同じ)。
if (epochAtDecide !== onlineArenaSaveEpoch) return;
if (battleGen !== onlineArenaBattleGen) return;
onlineRestoreArenaPreBattle();
if (typeof (window as any).endBattle === 'function') (window as any).endBattle();
if (typeof (window as any).openIslandOverlay === 'function') (window as any).openIslandOverlay();
onlineShowArenaResult('lose', report);
};
if (typeof scheduleHeldResult === 'function') scheduleHeldResult(showResult, 1200);
else setTimeout(showResult, 1200);
})();
};

/** バッジ(未読・未受取)の表示を切り替える。 */
function onlineSetBadge(id: string, show: boolean): void {
const badge = document.getElementById(id);
if (badge) badge.style.display = show ? '' : 'none';
}

function onlineUpdateBadges(hasUnreadAnnouncements: boolean, hasUnclaimedPresents?: boolean): void {
onlineSetBadge('title-announce-badge', hasUnreadAnnouncements);
onlineSetBadge('island-announce-badge', hasUnreadAnnouncements);
if (typeof hasUnclaimedPresents === 'boolean') {
onlineSetBadge('title-present-badge', hasUnclaimedPresents);
onlineSetBadge('island-present-badge', hasUnclaimedPresents);
}
}

async function onlineHasUnreadAnnouncements(): Promise<boolean> {
const cs = onlineCloud();
if (!cs) return false;
try {
const result = await onlineApi('GET', '/api/v1/announcements?includeImages=false');
const items = onlineAnnouncementItems(result);
if (result.status !== 200 || !items) return false;
const read = onlineLoadJsonSet(ONLINE_READ_KEY);
return items.some((item: any) => !read.has(String(item.id)));
} catch (err) {
return false;
}
}

async function onlineHasUnclaimedPresents(): Promise<boolean> {
const cs = onlineCloud();
if (!cs || !cs.isReady()) return false;
try {
const result = await onlineApi('GET', '/api/v1/presents');
const items = result.body && Array.isArray(result.body.presents) ? result.body.presents : null;
if (result.status !== 200 || !items) return false;
return items.some((item: any) => !item.claimed && item.expired !== true
  && !(item.expiresAt && new Date(String(item.expiresAt)).getTime() <= Date.now()));
} catch (err) {
return false;
}
}

async function onlineRefreshBadges(): Promise<void> {
const [announce, presents] = await Promise.all([
onlineHasUnreadAnnouncements(),
onlineHasUnclaimedPresents(),
]);
onlineUpdateBadges(announce, presents);
}

/** 島メニューの対戦系ボタンに、解放状態(説明文とロック見た目)を反映する。 */
const ONLINE_VERSUS_MENU_BUTTONS: Array<{ id: string; desc: string }> = [
{ id: 'btn-open-pvp', desc: '友だちと対戦する' },
{ id: 'btn-open-arena', desc: 'ほかのプレイヤーの編成と戦う' },
{ id: 'btn-open-coop', desc: 'みんなでボスに挑む' },
];

function onlineRefreshVersusMenuButtons(): void {
const unlocked = onlineVersusUnlocked();
for (const { id, desc } of ONLINE_VERSUS_MENU_BUTTONS) {
const btn = document.getElementById(id);
if (!btn) continue;
btn.classList.toggle('menu-btn-locked', !unlocked);
const descEl = btn.querySelector('.menu-btn-desc');
if (descEl) descEl.textContent = unlocked ? desc : onlineVersusLockedText();
}
}
(window as any).refreshVersusMenuButtons = onlineRefreshVersusMenuButtons;

function onlineWireMenuButton(): void {
const wire = (id: string, open: () => void): void => {
const el = document.getElementById(id);
if (el && !(el as any).dataset.onlineWired) {
(el as any).dataset.onlineWired = '1';
el.addEventListener('click', open);
}
};
// 島メニュー(機能別)
// 2026/12/08 追加(重なり不具合): 会話中は機能別画面を開かない。
// 会話ボックス(--z-confirm)はモーダル(--z-modal)より手前に残るため、
// 開いた画面の下部ボタンが会話に隠れて押せなくなる。
const islandWire = (id: string, open: () => void): void => {
wire(id, () => {
if (typeof (window as any).isDialogueOpenNow === 'function' && (window as any).isDialogueOpenNow()) return;
open();
});
};
islandWire('btn-open-arena', () => onlineOpenArena());
islandWire('btn-open-coop', () => onlineOpenCoop());
islandWire('btn-open-announcements', () => onlineOpenAnnouncements());
islandWire('btn-open-presents', () => onlineOpenPresents());
islandWire('btn-open-feedback', () => onlineOpenFeedback());
// タイトル画面の右上入口
wire('btn-title-announce', () => onlineOpenAnnouncements());
wire('btn-title-presents', () => onlineOpenPresents());
wire('btn-title-feedback', () => onlineOpenFeedback());
onlineRefreshVersusMenuButtons();
void onlineRefreshBadges();
// 2026/12/09 追加: 受け取り済みプレゼントの未付与分を、タイトル表示時点で付与する
// (タイトルでは保存済みセーブへ直接付与するので、セーブを壊さない)。
onlineProcessPendingPresentGrants();
}

(window as any).onlineOpenAnnouncements = onlineOpenAnnouncements;
(window as any).onlineOpenPresents = onlineOpenPresents;
(window as any).onlineOpenFeedback = onlineOpenFeedback;

(window as any).OnlineHub = {
open: onlineOpenFeature,
openSection: onlineOpenFeature,
openArena: onlineOpenArena,
openAnnouncements: onlineOpenAnnouncements,
openPresents: onlineOpenPresents,
openFeedback: onlineOpenFeedback,
refreshBadges: onlineRefreshBadges,
refreshVersusMenuButtons: onlineRefreshVersusMenuButtons,
wireMenuButton: onlineWireMenuButton,
fighterSnapshot: onlineFighterSnapshot,
grantPresentIfNeeded: onlineGrantPresentIfNeeded,
grantPresentDetailed: onlineGrantPresentDetailed,
presentContentsParts: onlinePresentContentsParts,
presentEquipCatalog: onlinePresentEquipCatalog,
presentPlan: onlinePresentPlan,
buildPresentFighter: onlineBuildPresentFighter,
claimPresent: onlineClaimPresent,
processPendingPresentGrants: onlineProcessPendingPresentGrants,
presentGrantedSet: onlinePresentGrantedSet,
migratePresentGranted: onlineMigratePresentGranted,
// テスト・後続担当向けの公開(アリーナ作り直しC)
registerArenaParty: onlineRegisterArenaParty,
findArenaOpponent: onlineFindArenaOpponent,
beginArenaBattle: onlineBeginArenaBattle,
buildArenaEnemy: onlineBuildArenaEnemy,
normalizeArenaSnapshot: onlineArenaNormalize,
prepareArenaParty: onlinePrepareArenaParty,
sanitizeArenaSnapshot: onlineSanitizeArenaSnapshot,
arenaPartyJsonBytes: onlineArenaPartyJsonBytes,
arenaRegisterErrorMessage: onlineArenaRegisterErrorMessage,
shrinkImageDataUrl: onlineShrinkImageDataUrl,
captureArenaPreBattle: onlineCaptureArenaPreBattle,
restoreArenaPreBattle: onlineRestoreArenaPreBattle,
showArenaResult: onlineShowArenaResult,
processPendingGrants: onlineProcessPendingPresentGrants,
processArenaResultPending: onlineProcessArenaResultPending,
reportArenaResult: onlineReportArenaResult,
myRankingIndex: onlineArenaMyRankingIndex,
};
