/* =========================================================
online-hub.ts — オンライン機能の入口（フェーズ5）
アリーナ / 協力ボス / お知らせ / プレゼント / ご意見箱
通信は cloud-save.ts の CloudSave.api を使う。
========================================================= */

const ONLINE_READ_KEY = 'kuutabi_announce_read_v1';
const ONLINE_PRESENT_GRANTED_KEY = 'kuutabi_present_granted_v1';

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
showToast('クラウドセーブを始めると オンライン機能が使えます（設定から）');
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

// ---- ハブ画面 ----

let onlineHubEl: HTMLElement | null = null;

function onlineOpenHub(sectionId?: string): void {
const cs = onlineCloud();
const cloudReady = !!(cs && cs.isReady());
if (!cloudReady && sectionId !== 'announce') {
if (!onlineRequireCloud()) return;
}
if (onlineHubEl) { onlineHubEl.style.display = 'flex'; void onlineRefreshHub().then(() => onlineScrollToSection(sectionId)); return;}
const overlay = document.createElement('div');
overlay.className = 'modal-overlay';
overlay.id = 'online-hub-modal';
overlay.style.display = 'flex';
const box = document.createElement('div');
box.className = 'modal-box tag-panel';
box.style.cssText = 'max-width:720px;width:92%;max-height:88vh;overflow-y:auto;';
const heading = document.createElement('h2');
heading.textContent = 'オンライン';
const body = document.createElement('div');
body.id = 'online-hub-body';
const closeBtn = document.createElement('button');
closeBtn.type = 'button';
closeBtn.className = 'btn';
closeBtn.textContent = 'とじる';
closeBtn.style.cssText = 'display:block;width:100%;margin-top:12px;';
closeBtn.addEventListener('click', () => { overlay.style.display = 'none';});
box.append(heading, body, closeBtn);
overlay.append(box);
document.body.append(overlay);
onlineHubEl = overlay;
void onlineRefreshHub().then(() => onlineScrollToSection(sectionId));
}

function onlineScrollToSection(sectionId?: string): void {
if (!sectionId) return;
const el = document.getElementById('online-section-' + sectionId);
if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start' });
}

function onlineSection(title: string, id?: string): { section: HTMLElement; body: HTMLElement} {
const section = document.createElement('section');
if (id) section.id = 'online-section-' + id;
section.style.cssText = 'margin:14px 0;padding-top:10px;border-top:1px solid rgba(128,128,128,.35);';
const h = document.createElement('h3');
h.textContent = title;
h.style.cssText = 'margin:0 0 8px;';
const body = document.createElement('div');
section.append(h, body);
return { section, body};
}

function onlineButton(label: string, onClick: () => void): HTMLButtonElement {
const btn = document.createElement('button');
btn.type = 'button';
btn.className = 'btn';
btn.textContent = label;
btn.style.cssText = 'margin:4px 6px 4px 0;';
btn.addEventListener('click', onClick);
return btn;
}

function onlineText(text: string): HTMLElement {
const p = document.createElement('p');
p.textContent = text;
p.style.cssText = 'font-size:13px;margin:4px 0;line-height:1.6;';
return p;
}

async function onlineRefreshHub(): Promise<void> {
const body = document.getElementById('online-hub-body');
if (!body) return;
body.textContent = '';
body.append(onlineText('読み込み中…'));

const [arenaMe, announcements, presents] = await Promise.all([
onlineApi('GET', '/api/v1/arena/me'),
onlineApi('GET', '/api/v1/announcements'),
onlineApi('GET', '/api/v1/presents'),
]);

body.textContent = '';

// アリーナ
const arena = onlineSection('非同期アリーナ', 'arena');
if (arenaMe.status === 200) {
const eligible = arenaMe.body.eligible!== false;
arena.body.append(onlineText(
eligible
? `勝ち ${arenaMe.body.wins?? 0} ／ 負け ${arenaMe.body.losses?? 0}${arenaMe.body.registered? '（編成登録済み）': '（編成未登録）'}`
: 'セーブの内容を確認できないため参加できません',
));
// 2026/12/09 追加(アリーナAPI仕様): 参加できないときは登録・対戦ボタンを押せなくする
const registerBtn = onlineButton('編成を登録する', () => { void onlineRegisterArenaParty();});
registerBtn.disabled = !eligible;
arena.body.append(registerBtn);
const battleBtn = onlineButton('対戦する', () => { void onlineStartArenaBattle();});
battleBtn.disabled = !eligible;
arena.body.append(battleBtn);
arena.body.append(onlineButton('ランキング', () => { void onlineShowArenaRanking(arena.body);}));
} else {
arena.body.append(onlineText(arenaMe.status === 401
? 'クラウドセーブを始めると使えます（設定から）。'
: 'アリーナの情報を取得できませんでした。'));
}
body.append(arena.section);

// 協力ボス
const coop = onlineSection('協力ボスバトル', 'coop');
coop.body.append(onlineText('協力して挑むボスです。部屋ごとに1体戦とパーティ戦を選べます。1人でもパーティ戦で4体を操作して挑めます。ギミックを対処しながら戦いましょう。'));
coop.body.append(onlineButton('協力ボスへ', () => {
const cb = (window as any).CoopBattle;
if (cb) { if (onlineHubEl) onlineHubEl.style.display = 'none'; cb.openLobby();}
}));
body.append(coop.section);

// お知らせ
const news = onlineSection('お知らせ', 'announce');
const announcementItems = announcements.body && Array.isArray(announcements.body.announcements) ? announcements.body.announcements : null;
if (announcements.status === 200 && announcementItems) {
const read = onlineLoadJsonSet(ONLINE_READ_KEY);
if (announcementItems.length === 0) news.body.append(onlineText('お知らせはありません。'));
for (const item of announcementItems) {
const id = String(item.id);
const title = document.createElement('p');
title.style.cssText = 'font-weight:bold;margin:8px 0 2px;';
title.textContent = `${read.has(id)? '': ''}${item.title || ''}`;
const text = onlineText(String(item.body || ''));
news.body.append(title, text);
read.add(id);
}
onlineSaveJsonSet(ONLINE_READ_KEY, read);
onlineUpdateBadges(false);
} else {
news.body.append(onlineText('お知らせを取得できませんでした。'));
}
body.append(news.section);

// プレゼント
const present = onlineSection('プレゼントボックス', 'presents');
onlineProcessPendingPresentGrants();
const presentItems = presents.body && Array.isArray(presents.body.presents) ? presents.body.presents : null;
if (presents.status === 200 && presentItems) {
if (presentItems.length === 0) present.body.append(onlineText('プレゼントはありません。'));
for (const item of presentItems) {
const row = document.createElement('div');
row.style.cssText = 'display:flex;align-items:center;gap:8px;margin:6px 0;';
const label = onlineText(String(item.title || 'プレゼント'));
row.append(label);
if (item.claimed) {
row.append(onlineText('（受け取り済み）'));
row.append(onlineButton('受け取り直す', () => { void onlineClaimPresent(item);}));
} else {
row.append(onlineButton('受け取る', () => { void onlineClaimPresent(item);}));
}
present.body.append(row);
}
} else {
present.body.append(onlineText(presents.status === 401
? 'クラウドセーブを始めると使えます（設定から）。'
: 'プレゼントを取得できませんでした。'));
}
body.append(present.section);

// ご意見箱
const feedback = onlineSection('ご意見箱', 'feedback');
const select = document.createElement('select');
select.style.cssText = 'font-size:14px;padding:6px;margin-right:8px;';
for (const [value, label] of [['bug', 'バグ報告'], ['opinion', 'ご意見'], ['other', 'その他']] as const) {
const opt = document.createElement('option');
opt.value = value;
opt.textContent = label;
select.append(opt);
}
const textarea = document.createElement('textarea');
textarea.maxLength = 1000;
textarea.rows = 3;
textarea.placeholder = '内容を入力してください';
textarea.style.cssText = 'width:100%;font-size:14px;padding:8px;box-sizing:border-box;margin-top:6px;';
const sendBtn = onlineButton('送信する', () => { void onlineSendFeedback(select.value, textarea.value, sendBtn);});
feedback.body.append(select, textarea, sendBtn);
const csNow = onlineCloud();
if (!csNow || !csNow.isReady()) {
feedback.body.append(onlineText('送信にはクラウドセーブの開始が必要です（設定から）。'));
}
body.append(feedback.section);
}

async function onlineSendFeedback(category: string, message: string, btn: HTMLButtonElement): Promise<void> {
const text = message.trim();
if (!text) { showToast('内容を入力してください'); return;}
btn.disabled = true;
try {
const result = await onlineApi('POST', '/api/v1/feedback', { category, message: text, clientVersion: '1.0.0'});
if (result.status === 202) {
showToast('送信しました。ありがとうございます！');
void onlineRefreshHub();
} else {
showToast('送信できませんでした');
btn.disabled = false;
}
} catch (err) {
showToast('通信に失敗しました');
btn.disabled = false;
}
}

// ---- プレゼント付与 ----

// 2026/12/09 修正(フェーズ5追加APIの点検): タイトル画面(ゲーム開始前)はセーブが
// まだ読み込まれていないため、付与を変数(coins等)へ足して saveGame すると、
// 初期状態のセーブで本物のセーブを上書きしてしまう。タイトルでは保存済み
// セーブJSONへ直接付与し、ゲーム開始後は変数へ付与してセーブする。
function onlineGameStarted(): boolean {
// タイトル画面が閉じている(表示が消えている)かどうかで判定する
const el = document.getElementById('title-screen');
if (el) return el.style.display === 'none';
try { return typeof titleScreenOpen === 'undefined' ? true : !titleScreenOpen; } catch (err) { return true; }
}

const ONLINE_PRESENT_ITEM_KEYS = ['potion', 'revive', 'catchInsurance', 'mpPotion', 'potionM', 'potionL', 'potionMax', 'reviveM', 'reviveMax', 'expBoostBattles', 'sweetScent'];

// タイトル画面での付与: 保存済みセーブJSONへ直接足す。付与済みの控え
// (presentGrantedIds)も同じ書き込みに入れるので、付与直後に閉じても二重付与にならない。
function onlineGrantPresentToSaveData(id: string, payload: any): boolean {
const key = (typeof SAVE_KEY !== 'undefined') ? SAVE_KEY : 'capture_rpg_save_v1';
let raw: string | null = null;
try { raw = localStorage.getItem(key); } catch (err) { return false; }
if (!raw) return false; // セーブがまだ無い。ゲーム開始時に付与する(控えは残す)
let data: any = null;
try { data = JSON.parse(raw); } catch (err) { return false; }
if (!data || typeof data !== 'object') return false;
if (Array.isArray(data.presentGrantedIds) && data.presentGrantedIds.map(String).includes(id)) {
const granted = onlineLoadJsonSet(ONLINE_PRESENT_GRANTED_KEY);
granted.add(id);
onlineSaveJsonSet(ONLINE_PRESENT_GRANTED_KEY, granted);
return false;
}
let grantedAny = false;
if (typeof payload.coins === 'number' && payload.coins > 0) {
data.coins = (typeof data.coins === 'number' ? data.coins : 0) + payload.coins;
grantedAny = true;
}
if (Array.isArray(payload.items)) {
if (!data.consumables || typeof data.consumables !== 'object') data.consumables = {};
for (const entry of payload.items) {
const itemId = String(entry.id || '');
const qty = Math.max(0, Math.floor(Number(entry.qty) || 0));
if (qty <= 0 || !ONLINE_PRESENT_ITEM_KEYS.includes(itemId)) continue;
data.consumables[itemId] = (typeof data.consumables[itemId] === 'number' ? data.consumables[itemId] : 0) + qty;
grantedAny = true;
}
}
if (!grantedAny) return false;
data.presentGrantedIds = [...(Array.isArray(data.presentGrantedIds) ? data.presentGrantedIds.map(String) : []), id];
data.savedAt = Date.now();
data.updatedAt = Date.now();
const next = JSON.stringify(data);
try {
localStorage.setItem(`${key}_backup`, raw);
localStorage.setItem(key, next);
localStorage.setItem(`${key}_savedAt`, String(Date.now()));
} catch (err) { return false; }
const granted = onlineLoadJsonSet(ONLINE_PRESENT_GRANTED_KEY);
granted.add(id);
onlineSaveJsonSet(ONLINE_PRESENT_GRANTED_KEY, granted);
const cs = onlineCloud();
if (cs && typeof cs.onLocalSave === 'function') cs.onLocalSave(next);
return true;
}

function onlineGrantPresentIfNeeded(item: any): boolean {
const granted = onlineLoadJsonSet(ONLINE_PRESENT_GRANTED_KEY);
const id = String(item.id);
if (granted.has(id)) return false;
const payload = item.payload || {};
if (!onlineGameStarted()) return onlineGrantPresentToSaveData(id, payload);
// ゲーム開始後: 変数へ付与 → セーブ → 付与済み記録の順にする
// (セーブ前に落ちても付与済みにならず、控えから再付与できる)。
let coinsAdded = 0;
const itemsAdded: [string, number][] = [];
if (typeof payload.coins === 'number' && payload.coins > 0 && typeof (window as any).coins === 'number') {
(window as any).coins += payload.coins;
coinsAdded = payload.coins;
}
if (Array.isArray(payload.items)) {
for (const entry of payload.items) {
const itemId = String(entry.id || '');
const qty = Math.max(0, Math.floor(Number(entry.qty) || 0));
if (qty <= 0) continue;
const consumables = (window as any).consumables;
if (consumables && typeof consumables[itemId] === 'number') {
consumables[itemId] += qty;
itemsAdded.push([itemId, qty]);
}
}
}
if (coinsAdded <= 0 && itemsAdded.length === 0) return false;
let saved = true;
try { saved = (typeof (window as any).saveGame === 'function') ? (window as any).saveGame(false) : true; } catch (err) { saved = false; }
if (!saved) {
// セーブできなかったら付与を取り消して、次回に回す
if (coinsAdded > 0) (window as any).coins -= coinsAdded;
for (const [itemId, qty] of itemsAdded) (window as any).consumables[itemId] -= qty;
return false;
}
granted.add(id);
onlineSaveJsonSet(ONLINE_PRESENT_GRANTED_KEY, granted);
if (typeof (window as any).updateCurrencyUI === 'function') (window as any).updateCurrencyUI();
return true;
}

const ONLINE_PRESENT_PENDING_KEY = 'kuutabi_present_pending_v1';

function onlinePresentGrantedIds(): string[] {
return [...onlineLoadJsonSet(ONLINE_PRESENT_GRANTED_KEY)];
}

function onlineProcessPendingPresentGrants(): void {
try {
const raw = localStorage.getItem(ONLINE_PRESENT_PENDING_KEY);
if (!raw) return;
const pending = JSON.parse(raw) as Record<string, any>;
let changed = false;
for (const [id, payload] of Object.entries(pending)) {
if (onlineGrantPresentIfNeeded({ id, payload })) {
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
}

async function onlineClaimPresent(item: any): Promise<void> {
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
const grantedBefore = onlinePresentGrantedIds().includes(String(item.id));
onlineProcessPendingPresentGrants();
showToast(grantedBefore ? '受け取り済みでした' : 'プレゼントを受け取りました！');
void onlineRefreshHub();
} else if (result.status === 409) {
// サーバー側は受け取り済み。控えが残っていればここで付与する
onlineProcessPendingPresentGrants();
showToast('受け取り済みでした');
void onlineRefreshHub();
} else if (result.status === 410) {
showToast('このプレゼントは期限切れです');
void onlineRefreshHub();
} else {
showToast('受け取れませんでした');
}
} catch (err) {
showToast('通信に失敗しました');
}
}

// ---- アリーナ ----

function onlineFighterSnapshot(f: any): any {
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

async function onlineRegisterArenaParty(): Promise<void> {
const partyNow: any[] = (typeof (window as any).party!== 'undefined')? (window as any).party: [];
if (!partyNow.length) { showToast('仲間がまだいません。仲間を増やしてから登録してください'); return;}
const snapshot = partyNow.slice(0, 3).map(onlineFighterSnapshot);
try {
const result = await onlineApi('PUT', '/api/v1/arena/party', { partyJson: JSON.stringify(snapshot)});
if (result.status === 200) {
showToast('編成を登録しました！');
void onlineRefreshHub();
} else if (result.status === 403) {
showToast('セーブの内容を確認できないため登録できません');
} else if (result.status === 400) {
showToast('編成の内容が不正なため登録できませんでした');
} else {
showToast('登録できませんでした');
}
} catch (err) {
showToast('通信に失敗しました');
}
}

function onlineFindEnemyType(typeName: string): any {
const types: any[] = (window as any).ENEMY_TYPES || [];
return types.find((t) => t.name === typeName)
|| types.find((t) => t.evolvedName === typeName)
|| types[0];
}

let onlineArenaMatchId: string | null = null;
let onlineArenaOpponentName = '';

async function onlineStartArenaBattle(): Promise<void> {
try {
const result = await onlineApi('GET', '/api/v1/arena/opponent');
if (result.status === 409) { showToast('先に編成を登録してください'); return;}
if (result.status === 404) { showToast('対戦相手がまだいません。少し待ってから試してください'); return;}
if (result.status!== 200) { showToast('対戦相手を取得できませんでした'); return;}
const members = JSON.parse(result.body.partyJson || '[]');
if (!Array.isArray(members) || members.length === 0) { showToast('対戦相手の編成が不正でした'); return;}
onlineArenaMatchId = String(result.body.matchId);
onlineArenaOpponentName = String(result.body.opponentName || 'あいて');
const arenaParty = members.map((m: any) => {
const baseType = onlineFindEnemyType(String(m.typeName || ''));
const type = {
...baseType,
name: String(m.name || m.typeName || baseType.name),
atk: Math.max(1, Math.round(Number(m.atk) || baseType.atk || 5)),
baseHp: Math.max(1, Math.round(Number(m.maxHp) || baseType.baseHp || 30)),
fleeResistance: 1,
uncatchable: true,
};
return { type, hp: type.baseHp, maxHp: type.baseHp};
});
const seed = {
type: arenaParty[0].type,
hp: arenaParty[0].hp,
maxHp: arenaParty[0].maxHp,
alive: true,
isBoss: false,
isArenaBattle: true,
arenaMatchId: onlineArenaMatchId,
arenaOpponentName: onlineArenaOpponentName,
arenaParty,
rewardExpMult: 0,
rewardCoinMult: 0,
atkDebuffMult: 1,
atkDebuffTurns: 0,
bound: false,
};
if (onlineHubEl) onlineHubEl.style.display = 'none';
// 島画面から戦闘を始めると、島オーバーレイが表示中のまま戦闘描画が止まってしまう
// (main.ts の animate が島分岐を優先するため)。戦闘前に島を隠し、終了時に戻す。
const islandEl = document.getElementById('island-overlay');
if (islandEl) islandEl.style.display = 'none';
showToast(`${onlineArenaOpponentName}の編成と対戦します！`);
if (typeof (window as any).startBattle === 'function') (window as any).startBattle(seed);
} catch (err) {
showToast('通信に失敗しました');
}
}

async function onlineReportArenaResult(result: 'win' | 'lose'): Promise<void> {
if (!onlineArenaMatchId) return;
const matchId = onlineArenaMatchId;
onlineArenaMatchId = null;
try {
const res = await onlineApi('POST', '/api/v1/arena/results', { matchId, result});
if (res.status === 200) {
const reward = Number(res.body.rewardCoins) || 0;
if (reward > 0 && typeof (window as any).coins === 'number') {
(window as any).coins += reward;
if (typeof (window as any).updateCurrencyUI === 'function') (window as any).updateCurrencyUI();
}
showToast(result === 'win'? `アリーナ勝利！ ${reward}コイン獲得`: `アリーナ敗北… ${reward}コイン獲得`);
if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
} else if (res.status === 409) {
// 記録済み(応答が失われた場合の再送でも起きる)。戦績を取り直して表示を合わせる
showToast('結果は記録済みでした');
void onlineRefreshHub();
}
} catch (err) {
showToast('結果の記録に失敗しました（次回アリーナ画面で確認してください）');
}
}

(window as any).onArenaBattleVictory = (e: any) => {
void onlineReportArenaResult('win');
if (typeof (window as any).showPostBattlePopups === 'function' && typeof (window as any).endBattle === 'function') {
setTimeout(() => (window as any).showPostBattlePopups(() => {
(window as any).endBattle();
if (typeof (window as any).openIslandOverlay === 'function') (window as any).openIslandOverlay();
}), 900);
}
};

(window as any).onArenaBattleDefeat = () => {
void onlineReportArenaResult('lose');
if (typeof (window as any).setActionButtons === 'function') (window as any).setActionButtons(false);
setTimeout(() => {
if (typeof (window as any).endBattle === 'function') (window as any).endBattle();
if (typeof (window as any).openIslandOverlay === 'function') (window as any).openIslandOverlay();
showToast('アリーナで負けてしまった…');
}, 1200);
};

async function onlineShowArenaRanking(host: HTMLElement): Promise<void> {
try {
const result = await onlineApi('GET', '/api/v1/arena/ranking?limit=20');
const ranking = result.body && Array.isArray(result.body.ranking) ? result.body.ranking : null;
if (result.status !== 200 || !ranking) { showToast('ランキングを取得できませんでした'); return; }
const list = document.createElement('div');
ranking.forEach((r: any, i: number) => {
list.append(onlineText(`${i + 1}位 ${r.displayName || '名無し'} — 勝ち${r.wins}／負け${r.losses}`));
});
if (ranking.length === 0) list.append(onlineText('まだ記録がありません。'));
host.append(list);
} catch (err) {
showToast('通信に失敗しました');
}
}

/** 未読お知らせがあるか（メニューのバッジ用）。 */
function onlineUpdateBadges(has: boolean): void {
for (const id of ['online-unread-badge', 'title-announce-badge']) {
const badge = document.getElementById(id);
if (badge) badge.style.display = has ? '' : 'none';
}
}

async function onlineHasUnreadAnnouncements(): Promise<boolean> {
const cs = onlineCloud();
if (!cs) return false;
try {
const result = await onlineApi('GET', '/api/v1/announcements');
const items = result.body && Array.isArray(result.body.announcements) ? result.body.announcements : null;
if (result.status !== 200 || !items) return false;
const read = onlineLoadJsonSet(ONLINE_READ_KEY);
return items.some((item: any) => !read.has(String(item.id)));
} catch (err) {
return false;
}
}

function onlineWireMenuButton(): void {
const btn = document.getElementById('btn-open-online');
if (btn) btn.addEventListener('click', () => onlineOpenHub());
const titleButtons: [string, string][] = [
['btn-title-announce', 'announce'],
['btn-title-presents', 'presents'],
['btn-title-feedback', 'feedback'],
];
for (const [id, section] of titleButtons) {
const el = document.getElementById(id);
if (el && !(el as any).dataset.onlineWired) {
(el as any).dataset.onlineWired = '1';
el.addEventListener('click', () => onlineOpenHub(section));
}
}
void onlineHasUnreadAnnouncements().then((has) => onlineUpdateBadges(has));
// 2026/12/09 追加: 受け取り済みプレゼントの未付与分を、タイトル表示時点で付与する
// (タイトルでは保存済みセーブへ直接付与するので、セーブを壊さない)。
onlineProcessPendingPresentGrants();
}

(window as any).OnlineHub = {
open: onlineOpenHub,
openSection: onlineOpenHub,
wireMenuButton: onlineWireMenuButton,
fighterSnapshot: onlineFighterSnapshot,
grantPresentIfNeeded: onlineGrantPresentIfNeeded,
processPendingGrants: onlineProcessPendingPresentGrants,
};
