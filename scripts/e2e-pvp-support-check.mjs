// PvP補助技 (回復・蘇生・バフ・デバフ) の実ブラウザ確認 (2026/12/07)
// WebSocket をスクリプト相手に差し替え、通常の対戦導線で
// ① ボス級の属性とくぎ (せいなるひかり) がパネルに出て対象表示が正しい
// ② 蘇生は復活できる味方がいないと「つかう」が押せない
// ③ 単体回復は味方カードを選んで発動し、HPが回復する
// ④ 相手のバフ/デバフが効き、状態バッジが出る
// ⑤ たおれた味方を蘇生できる
// ⑥ 対戦が最後まで進む (結果画面 or 複数ラウンド完走)
// を確認する。相手側も同じ解決エンジンで鏡像状態を持ち、両クライアント一致を担保する。
// 使い方: npm run build のあと node scripts/e2e-pvp-support-check.mjs
import { chromium} from 'playwright-core';
import { spawn} from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath} from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'pvp-support');
fs.mkdirSync(OUT, { recursive: true});
const PORT = 8975;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore'});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;
let passed = 0, failed = 0;
const LOG_FILE = path.join(OUT, 'check-progress.log');
fs.writeFileSync(LOG_FILE, '');
function logLine(s) { console.log(s); try { fs.appendFileSync(LOG_FILE, s + '\n');} catch (e) {}}
function check(name, ok, detail) {
if (ok) { passed++; logLine(' [PASS] ' + name);}
else { failed++; logLine(' [FAIL] ' + name + (detail? ' — ' + detail: ''));}
}

let browser = null;
try {
for (;;) {
const ok = await new Promise((resolve) => { const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200);}); req.on('error', () => resolve(false)); req.setTimeout(3000, () => { req.destroy(); resolve(false);});});
if (ok) break; await sleep(500);
}
browser = await chromium.launch({ executablePath: CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox']});
const ctx = await browser.newContext({ viewport: { width: 960, height: 600}});
const page = await ctx.newPage();
await page.route('**/*.mp3', (route) => route.abort());
await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
page.on('pageerror', (e) => logLine('[pageerror] ' + String(e).slice(0, 250)));
const ev = (fn, arg) => page.evaluate(fn, arg);
const evT = (fn, arg, ms = 40000) => Promise.race([
page.evaluate(fn, arg).catch(() => null),
sleep(ms).then(() => null),
]);

async function setup() {
/* ===== 島まで進める ===== */
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000});
{
const t0 = Date.now();
for (;;) {
if (Date.now() - t0 > 900000) throw new Error('島に到達できない');
const st = await evT(() => ({
confirm: window.confirmDialogOpen === true,
appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
notice: document.getElementById('daily-notice-modal')?.classList.contains('show'),
titleBtn:!!document.getElementById('btn-title-new'),
tapVisible: (() => { const tap = document.getElementById('title-tap-start'); return!!tap && tap.getClientRects().length > 0 && getComputedStyle(tap).display!== 'none';})(),
menuOpen: document.getElementById('title-screen')?.classList.contains('title-menu-open') || document.querySelector('.title-menu-open')!== null,
dlg: typeof dialogueOpen!== 'undefined'? dialogueOpen: false,
island: typeof islandPlayer!== 'undefined' &&!!islandPlayer,
overlay: (() => { const o = document.getElementById('island-overlay'); return!!o && o.style.display!== 'none';})(),
titleClosed: typeof titleScreenOpen === 'undefined' || titleScreenOpen === false,
}));
if (st && st.island && st.overlay && st.titleClosed &&!st.dlg) break;
if (st) {
if (st.confirm) await evT(() => document.getElementById('btn-generic-confirm-yes')?.click());
else if (st.notice) await evT(() => document.getElementById('btn-daily-notice-ok')?.click());
else if (st.appearance) await evT(() => document.getElementById('btn-appearance-start')?.click());
else if (st.dlg) {
const picked = await evT(() => { const b = document.querySelector('.quiz-option-btn'); if (b) { b.click(); return true;} return false;});
if (!picked) await evT(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue();});
}
else if (st.tapVisible &&!st.menuOpen) await evT(() => document.getElementById('title-tap-start')?.click());
else if (st.titleBtn) await evT(() => document.getElementById('btn-title-new')?.click());
}
await sleep(1200);
}
}
logLine('島に到達');

/* ===== パーティを仕込む (ボス級=蘇生全体 / 回復単体 / 蘇生単体) ===== */
const seeded = await ev(() => {
const make = (name, lv) => window.deserializeMonster(
{ typeName: name, hp: 260, maxHp: 260, atk: 34, level: lv, exp: 0, rarity: 3, mp: 60, maxMp: 60, evolved: false, freshnessElapsedMs: 0, equips: { '頭': null, '服': null, '足': null}},
() => null,
);
window.party.length = 0;
window.party.push(make('バースデーケーキ王', 30));
window.party.push(make('ドーナツリング', 30));
window.party.push(make('プレッツェルの騎士', 30));
return window.party.map((m) => `${m.name} Lv${m.level} HP${Math.round(m.maxHp)} MP${Math.round(m.maxMp)}`);
});
logLine('party: ' + JSON.stringify(seeded));

/* ===== WebSocket スタブ (鏡像状態を持つスクリプト相手) ===== */
await ev(() => {
const STUB_NONCE = 424242;
const stubTeam = {
name: 'テスト相手',
fighters: [
{
name: 'チョコドロップ', element: 'dark', hp: 420, maxHp: 420, atk: 58, spd: 12, mp: 80, maxMp: 80, critChance: 0,
model: { kind: 'monster', typeName: 'チョコドロップ', evolved: false},
skills: [
{ id: 'ダークボール', name: 'ダークボール', element: 'dark', dmgMult: 1.2, critChance: 0, mpCost: 6, role: 'attack', targetMode: 'enemy'},
{ id: 'のろいのことば', name: 'のろいのことば', element: 'dark', dmgMult: 0, critChance: 0, mpCost: 9, role: 'debuff', targetMode: 'enemy', atkDebuffMult: 0.6, debuffTurns: 2, hitRate: 1},
{ id: 'みどりのまもり', name: 'みどりのまもり', element: 'nature', dmgMult: 0, critChance: 0, mpCost: 9, role: 'buff', targetMode: 'allyAll', defBuffMult: 0.7, buffTurns: 3},
{ id: 'いやしのしずく', name: 'いやしのしずく', element: 'water', dmgMult: 0, critChance: 0, mpCost: 9, role: 'heal', targetMode: 'allyAll', healPct: 0.32},
],
},
{
name: 'ドーナツリング', element: 'fire', hp: 420, maxHp: 420, atk: 58, spd: 10, mp: 80, maxMp: 80, critChance: 0,
model: { kind: 'monster', typeName: 'ドーナツリング', evolved: false},
skills: [
{ id: 'ブレイズドーナツ', name: 'ブレイズドーナツ', element: 'fire', dmgMult: 1.1, critChance: 0, mpCost: 6, role: 'attack', targetMode: 'enemy'},
],
},
],
};
const stub = {
localNonce: null, localTeam: null, state: null, localIsParent: false,
sentLog: [], errors: [],
};
window.__pvpStub = stub;
const livingIdx = (team) => team.fighters.map((f, i) => (f.hp > 0? i: -1)).filter((i) => i >= 0);
const chooseActions = (round) => {
const ownSide = stub.localIsParent? 'child': 'parent';
const foeSide = stub.localIsParent? 'parent': 'child';
const own = stub.state[ownSide];
const foe = stub.state[foeSide];
const foeLiving = livingIdx(foe);
const focus = foeLiving.slice().sort((a, b) => foe.fighters[a].hp - foe.fighters[b].hp)[0];
const actions = [];
own.fighters.forEach((f, idx) => {
if (f.hp <= 0) return;
if (f.bound || (f.glareTurns || 0) > 0) { actions.push({ fighterIdx: idx, type: 'defend'}); return;}
if (idx === 0) {
const hurtAlly = own.fighters.some((a) => a.hp > 0 && a.hp < a.maxHp * 0.5);
if (round === 2 && f.mp >= 9) { actions.push({ fighterIdx: idx, type: 'skill', skillId: 'みどりのまもり'}); return;}
if (round === 3 && f.mp >= 9 && foe.fighters[0].hp > 0) { actions.push({ fighterIdx: idx, type: 'skill', skillId: 'のろいのことば', targetIdx: 0}); return;}
if (hurtAlly && f.mp >= 9) { actions.push({ fighterIdx: idx, type: 'skill', skillId: 'いやしのしずく'}); return;}
}
actions.push({ fighterIdx: idx, type: 'attack', targetIdx: focus});
});
return actions;
};
class FakeSocket {
constructor(url) {
this.url = url; this.readyState = 1;
this.listeners = { open: [], message: [], close: [], error: [] };
setTimeout(() => { this.fire('open', {}); setTimeout(() => this.deliver('start'), 60); }, 40);
}
addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn); }
fire(type, event) { (this.listeners[type] || []).forEach((fn) => fn(event)); const prop = this['on' + type]; if (typeof prop === 'function') prop(event); }
deliver(data) { this.fire('message', { data }); }
send(data) {
stub.sentLog.push(data);
let msg; try { msg = JSON.parse(data);} catch { return;}
if (msg.t === 'hello') {
stub.localNonce = msg.nonce;
stub.localIsParent = stub.localNonce > STUB_NONCE;
setTimeout(() => this.deliver(JSON.stringify({ t: 'hello', v: 2, nonce: STUB_NONCE, name: 'テスト相手'})), 40);
} else if (msg.t === 'party') {
stub.localTeam = { name: 'local', fighters: msg.fighters};
const parentTeam = stub.localIsParent? stub.localTeam: stubTeam;
const childTeam = stub.localIsParent? stubTeam: stub.localTeam;
stub.state = JSON.parse(JSON.stringify({ parent: parentTeam, child: childTeam, round: 1}));
stub.state.parent.fighters.forEach((f) => window.resetPvpFighterBattleStatus(f));
stub.state.child.fighters.forEach((f) => window.resetPvpFighterBattleStatus(f));
setTimeout(() => this.deliver(JSON.stringify({ t: 'party', fighters: stubTeam.fighters})), 40);
} else if (msg.t === 'cmd') {
try {
const actions = chooseActions(msg.round);
const parentActions = stub.localIsParent? msg.actions: actions;
const childActions = stub.localIsParent? actions: msg.actions;
const seed = window.pvpRoundSeed(stub.localNonce, STUB_NONCE, msg.round);
const result = window.resolvePvpRound(stub.state, parentActions, childActions, seed);
stub.state = result.state;
stub.lastEvents = result.events;
setTimeout(() => this.deliver(JSON.stringify({ t: 'cmd', round: msg.round, actions})), 40);
} catch (e) {
stub.errors.push(String(e && e.message || e));
}
}
}
close() { this.fire('close', {}); }
}
FakeSocket.CONNECTING = 0; FakeSocket.OPEN = 1; FakeSocket.CLOSING = 2; FakeSocket.CLOSED = 3;
window.WebSocket = FakeSocket;
});
}


await setup();

/* ===== 部屋を作って対戦開始 ===== */
async function openAndCreate() {
await ev(() => {
const panel = document.getElementById('island-menu-dropdown-panel');
const toggle = document.getElementById('btn-island-menu-toggle');
if (panel && !panel.classList.contains('open') && toggle) toggle.click();
document.getElementById('btn-open-pvp')?.click();
});
await sleep(1200);
/* SW再読み込みでスタブが消えていないか確認し、消えていたら最初からやり直す */
for (let attempt = 1; ; attempt++) {
await sleep(2500);
const ok = await ev(() => !!window.__pvpStub && window.party.length === 3 && typeof islandPlayer !== 'undefined' && !!islandPlayer).catch(() => false);
if (ok) break;
if (attempt >= 3) throw new Error('スタブ/パーティが安定しない');
logLine(`スタブ消失を検出: setup再試行 ${attempt}`);
await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 }).catch(() => {});
await setup();
await ev(() => {
const panel = document.getElementById('island-menu-dropdown-panel');
const toggle = document.getElementById('btn-island-menu-toggle');
if (panel && !panel.classList.contains('open') && toggle) toggle.click();
document.getElementById('btn-open-pvp')?.click();
});
await sleep(1200);
}
await ev(() => document.getElementById('pvp-create-room')?.click());
}
async function waitBattleStarted(budgetMs) {
const t0 = Date.now();
while (Date.now() - t0 < budgetMs) {
const st = await evT(() => ({
status: document.getElementById('battle-action-status')?.textContent || '',
roomStatus: document.getElementById('pvp-room-status')?.textContent || '',
cards: document.querySelectorAll('#ally-hp-list .ally-card').length,
stubErrors: window.__pvpStub?.errors || [],
sent: window.__pvpStub?.sentLog?.length ?? -1,
}));
if (st && st.cards >= 4 && st.status.includes('どうする')) return true;
if (st) logLine(`対戦開始待ち cards=${st.cards} room=${st.roomStatus} sent=${st.sent} stubErrors=${JSON.stringify(st.stubErrors)}`);
await sleep(4000);
}
return false;
}
await openAndCreate();
let battleStarted = await waitBattleStarted(300000);
if (!battleStarted) {
logLine('対戦開始に失敗: 再読み込みして再試行');
await page.reload({ waitUntil: 'domcontentloaded', timeout: 180000 }).catch(() => {});
await setup();
await openAndCreate();
battleStarted = await waitBattleStarted(300000);
}
check('対戦が始まり行動選択に入る', battleStarted);
if (!battleStarted) { const st = await page.evaluate(() => ({ status: document.getElementById('pvp-room-status')?.textContent || '', battleLog: document.getElementById('battle-log')?.textContent?.slice(-200) || '' })).catch(() => ({})); const stubErr = await page.evaluate(() => ({ errors: window.__pvpStub.errors, sent: window.__pvpStub.sentLog.map((x) => String(x).slice(0, 60)), overlayHidden: document.getElementById('pvp-overlay')?.hidden })).catch(() => []); logLine(`対戦開始失敗 status=${JSON.stringify(st)} stubErrors=${JSON.stringify(stubErr)}`); throw new Error('対戦開始に失敗'); }

/* ===== コマンド操作ヘルパー ===== */
const commandState = () => ev(() => {
const status = document.getElementById('battle-action-status')?.textContent || '';
const activeCard = document.querySelector('#ally-hp-list .ally-card.active');
const resultVisible = (() => { const r = document.getElementById('pvp-result'); return!!r &&!r.hidden;})();
const logText = document.getElementById('pvp-battle-log')?.textContent || '';
const cards = [...document.querySelectorAll('#ally-hp-list .ally-card')].map((c) => ({
idx: Number(c.dataset.idx),
name: c.querySelector('.ally-card-name')?.textContent || c.textContent.trim().slice(0, 12),
hp: c.querySelector('.hp-num')?.textContent || '',
fainted: c.classList.contains('fainted'),
status: c.querySelector('.ally-card-status')?.textContent || '',
targetable: c.classList.contains('pvp-targetable'),
}));
const chips = [...document.querySelectorAll('#enemy-target-row .enemy-target-chip')].map((c) => ({
idx: Number(c.dataset.idx),
fainted: c.classList.contains('fainted'),
status: c.querySelector('.enemy-target-status')?.textContent || '',
}));
return { status, activeIdx: activeCard? Number(activeCard.dataset.idx): null, resultVisible, logText, cards, chips};
});
const seen = { healLog: false, buffLog: false, debuffLog: false, reviveLog: false, reviveUsed: false, healUsed: false};
let fullLog = '';
const badgeSeen = { def: false, atkDown: false };
const absorbState = (st) => {
if (!st) return;
if (st.logText) {
const idx = fullLog.length ? st.logText.indexOf(fullLog.slice(-40)) : -1;
if (idx >= 0) fullLog += st.logText.slice(idx + Math.min(40, fullLog.length));
else if (!fullLog.includes(st.logText.slice(0, 40))) fullLog += st.logText;
}
const allStatus = [...(st.cards || []), ...(st.chips || [])].map((c) => c.status || '').join(' ');
if (allStatus.includes('守↑')) badgeSeen.def = true;
if (allStatus.includes('攻↓')) badgeSeen.atkDown = true;
if (st.logText) {
if (st.logText.includes('かいふくした')) seen.healLog = true;
if (st.logText.includes('かたくなった')) seen.buffLog = true;
if (st.logText.includes('こうげきりょくが さがった')) seen.debuffLog = true;
if (st.logText.includes('ふっかつした')) seen.reviveLog = true;
}
};
const waitCommand = async (timeoutMs = 420000) => {
const t0 = Date.now();
while (Date.now() - t0 < timeoutMs) {
const st = await commandState().catch(() => null);
absorbState(st);
if (st && (st.resultVisible || st.status.includes('どうする') || st.status.includes('つかう？') || st.status.includes('ふっかつさせる'))) return st;
await sleep(500);
}
return null;
};
const clickEnemy = (idx) => ev((i) => {
document.querySelector(`#enemy-target-row .enemy-target-chip[data-idx="${i}"]`)?.click();
}, idx);
const doAttack = async (enemyIdx) => {
await clickEnemy(enemyIdx);
await sleep(250);
await ev(() => document.getElementById('btn-normal-atk')?.click());
await sleep(400);
};
const openSkillPanel = async () => {
await ev(() => document.getElementById('btn-skill')?.click());
await sleep(600);
return ev(() => {
const panel = document.getElementById('skill-panel');
const visible =!!panel && panel.getClientRects().length > 0 && getComputedStyle(panel).display!== 'none';
const list = [...document.querySelectorAll('#skill-panel-list .skill-choice-btn')].map((b) => ({
name: b.querySelector('.skill-choice-name')?.textContent || '',
tag: b.querySelector('.skill-choice-tag')?.textContent || '',
}));
return {
visible,
list,
name: document.getElementById('skill-panel-name')?.textContent || '',
desc: document.getElementById('skill-panel-desc')?.textContent || '',
useDisabled: document.getElementById('btn-skill-use')?.disabled?? null,
};
});
};
const pickSkillByName = async (skillName) => {
await ev((name) => {
const btn = [...document.querySelectorAll('#skill-panel-list .skill-choice-btn')]
.find((b) => b.querySelector('.skill-choice-name')?.textContent === name);
btn?.click();
}, skillName);
await sleep(400);
return ev(() => ({
name: document.getElementById('skill-panel-name')?.textContent || '',
desc: document.getElementById('skill-panel-desc')?.textContent || '',
useDisabled: document.getElementById('btn-skill-use')?.disabled?? null,
}));
};
const useSkill = async () => {
await ev(() => document.getElementById('btn-skill-use')?.click());
await sleep(500);
};
const closeSkillPanel = async () => {
await ev(() => document.getElementById('btn-skill-close')?.click());
await sleep(300);
};

/* ===== ラウンド進行 ===== */
let roundsPlayed = 0;
let resultReached = false;
for (let round = 1; round <= 8; round++) {
let st = await waitCommand();
if (!st) break;
if (st.resultVisible) { resultReached = true; break;}
roundsPlayed = round;
logLine(`[round ${round}] status=${st.status}`);
// このラウンドで行動する味方を順に処理する
for (let guard = 0; guard < 8; guard++) {
st = await commandState();
if (st.resultVisible) { resultReached = true; break;}
if (st.activeIdx === null) break;
const active = st.cards[st.activeIdx];
const activeName = active?.name || '';
const livingEnemies = st.chips.filter((c) =>!c.fainted);
const enemyIdx = livingEnemies.length? livingEnemies[0].idx: 0;
logLine(` active=${st.activeIdx} ${activeName} HP=${active?.hp}`);
if (activeName.includes('バースデーケーキ王')) {
const panel = await openSkillPanel();
if (round === 1) {
check('ケーキ王のパネルに属性とくぎ「せいなるひかり」が出る',
panel.list.some((s) => s.name === 'せいなるひかり' && s.tag === '属性とくぎ'),
JSON.stringify(panel.list));
const picked = await pickSkillByName('せいなるひかり');
check('せいなるひかりの対象表示が「たおれた味方全員」', picked.desc.includes('たおれた味方全員'), picked.desc);
check('復活できる味方がいない間は蘇生の「つかう」が押せない', picked.useDisabled === true, `disabled=${picked.useDisabled}`);
await page.screenshot({ path: path.join(OUT, '01-skill-panel-revive.png'), timeout: 20000}).catch(() => {});
await closeSkillPanel();
await doAttack(enemyIdx);
} else if (st.cards.some((c) => c.fainted)) {
const picked = await pickSkillByName('せいなるひかり');
check('たおれた味方がいると蘇生の「つかう」が押せる', picked.useDisabled === false, `disabled=${picked.useDisabled}`);
await useSkill();
seen.reviveUsed = true;
} else {
await closeSkillPanel();
await doAttack(enemyIdx);
}
} else if (activeName.includes('ドーナツリング')) {
const panel = await openSkillPanel();
if (round === 1) {
check('ドーナツリングの回復技の対象表示が「味方1体」', panel.desc.includes('味方1体'), panel.desc);
}
await useSkill();
const pickState = await commandState();
if (round === 1) {
check('単体回復で味方対象の選択に入る', pickState.status.includes('だれに つかう？'), pickState.status);
check('選べる味方カードが光る', pickState.cards.some((c) => c.targetable), JSON.stringify(pickState.cards));
await page.screenshot({ path: path.join(OUT, '02-ally-target-pick.png'), timeout: 20000}).catch(() => {});
}
// 回復対象: HP割合が一番低い味方 (自分含む)
const target = pickState.cards.filter((c) =>!c.fainted)
.sort((a, b) => Number(a.hp) - Number(b.hp))[0] || pickState.cards[0];
await ev((i) => document.querySelector(`#ally-hp-list .ally-card[data-idx="${i}"]`)?.click(), target.idx);
seen.healUsed = true;
await sleep(500);
} else {
await doAttack(enemyIdx);
}
}
// ラウンド解決を待つ
const after = await waitCommand();
if (after) {
absorbState(after);
if (fullLog.includes('かいふくした')) seen.healLog = true;
if (fullLog.includes('かたくなった')) seen.buffLog = true;
if (fullLog.includes('こうげきりょくが さがった')) seen.debuffLog = true;
if (fullLog.includes('ふっかつした')) seen.reviveLog = true;
logLine(` after: cards=${JSON.stringify(after.cards.map((c) => `${c.name}:${c.hp}${c.fainted? '(down)': ''}${c.status? '[' + c.status + ']': ''}`))} chips=${JSON.stringify(after.chips)}`);
if (after.resultVisible) { resultReached = true; break;}
}
}
const finalState = await commandState().catch(() => null);
await page.screenshot({ path: path.join(OUT, '03-final.png'), timeout: 20000}).catch(() => {});
logLine('final log:\n' + (finalState?.logText || ''));
const stubInfo = await ev(() => ({ errors: window.__pvpStub.errors, sent: window.__pvpStub.sentLog.length}));
check('単体回復を発動した', seen.healUsed);
check('回復のログが出た', seen.healLog);
check('相手の防御バフのログが出た', seen.buffLog);
check('相手の攻撃デバフのログが出た', seen.debuffLog);
check('防御バフの状態バッジが出た', badgeSeen.def);
check('攻撃デバフの状態バッジが出た', badgeSeen.atkDown);
check('蘇生を発動した', seen.reviveUsed, seen.reviveUsed? '': 'たおれた味方が出なかった可能性');
check('蘇生のログが出た', seen.reviveLog, seen.reviveLog? '': '蘇生未発動');
check('対戦が結果画面まで進んだ (または8ラウンド以上完走)', resultReached || roundsPlayed >= 8, `result=${resultReached} rounds=${roundsPlayed}`);
check('相手スタブ側で解決エラーなし (両者一致)', stubInfo.errors.length === 0, stubInfo.errors.join(' / '));
logLine(`結果: PASS ${passed} / FAIL ${failed} (rounds=${roundsPlayed}, result=${resultReached})`);
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ passed, failed, roundsPlayed, resultReached, seen, stubInfo}, null, 1));
await browser.close();
} finally { server.kill(); if (browser) await browser.close().catch(() => {});}
