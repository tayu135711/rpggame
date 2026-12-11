// e2e-first15.mjs — 最初の15分の体験点検（新規開始〜最初のボス）
// 初見プレイヤーの導線を追い、各局面で「次に何をすればいいか」が見えるかを記録する。
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('e2e-report/first15');
fs.mkdirSync(OUT, { recursive: true });
const findings = [];
const note = (step, msg) => { findings.push({ step, msg }); console.log(`[${step}] ${msg}`); try { fs.writeFileSync(path.join(OUT, 'findings.json'), JSON.stringify(findings, null, 2)); } catch {} };

let browser = null;
for (let attempt = 1; attempt <= 4 && !browser; attempt++) {
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROME_PATH,
      timeout: 120000,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'],
    });
  } catch (e) {
    console.log(`launch attempt ${attempt} failed: ${String(e).slice(0, 160)}`);
    await new Promise(r => setTimeout(r, 5000));
  }
}
if (!browser) { console.log('LAUNCH FAILED'); process.exit(2); }
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const cdp = await page.context().newCDPSession(page);
await page.route('**fonts.googleapis.com**', r => r.abort());
await page.route('**fonts.gstatic.com**', r => r.abort());
await page.addInitScript(() => {
  try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ quality: 'low' })); } catch {}
  try { localStorage.removeItem('capture_rpg_save_v1'); } catch {}
  Object.defineProperty(navigator, 'serviceWorker', { value: { register: () => Promise.reject(new Error('stub')), addEventListener() {}, controller: null }, configurable: true });
});
page.on('pageerror', e => note('pageerror', String(e).slice(0, 200)));

const shot = async (name) => {
  try {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(data, 'base64'));
  } catch (e) { note('shot-fail', name + ': ' + String(e).slice(0, 120)); }
};
const ev = (fn, arg) => page.evaluate(fn, arg);
const wait = (ms) => page.waitForTimeout(ms);
const waitFn = async (fn, arg, timeout = 60000) => {
  try { await page.waitForFunction(fn, arg, { timeout, polling: 500 }); return true; }
  catch { return false; }
};
const visibleText = async (sel) => ev((s) => {
  const el = document.querySelector(s);
  if (!el) return null;
  const st = getComputedStyle(el);
  const vis = st.display !== 'none' && st.visibility !== 'hidden' && el.offsetParent !== null || el.classList.contains('show');
  return { text: (el.textContent || '').trim().slice(0, 200), visible: !!vis, display: st.display };
}, sel);
const dialogueState = async () => ev(() => {
  const box = document.getElementById('dialogue-box');
  const name = document.getElementById('dialogue-name');
  const text = document.getElementById('dialogue-text');
  const choices = [...document.querySelectorAll('#dialogue-choices button, .dialogue-choice')].filter(b => b.offsetParent !== null).map(b => b.textContent.trim());
  return {
    open: !!window.dialogueOpen,
    boxVisible: !!box && getComputedStyle(box).display !== 'none',
    name: name ? name.textContent.trim() : null,
    text: text ? text.textContent.trim().slice(0, 160) : null,
    choices,
  };
});
async function advanceDialogues(maxSteps = 120, label = '') {
  const seen = [];
  for (let i = 0; i < maxSteps; i++) {
    const d = await dialogueState();
    if (!d.open && !d.boxVisible) break;
    if (d.text) seen.push(`${d.name || ''}: ${d.text}`);
    if (d.choices.length) {
      note(label || 'dialogue', `選択肢: ${d.choices.join(' / ')}`);
      await ev(() => { const b = [...document.querySelectorAll('#dialogue-choices button, .dialogue-choice')].find(x => x.offsetParent !== null); if (b) b.click(); });
    } else {
      await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
    }
    await wait(600);
  }
  return seen;
}

await page.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
await waitFn(() => typeof window.isGameFullyLoaded === 'function' && window.isGameFullyLoaded(), null, 180000);
await wait(1500);
await shot('01-title');
note('title', JSON.stringify(await ev(() => ({
  newBtn: !!document.getElementById('btn-title-new') && document.getElementById('btn-title-new').offsetParent !== null,
  contBtn: !!document.getElementById('btn-title-continue') && document.getElementById('btn-title-continue').offsetParent !== null,
}))));

// はじめから
await ev(() => document.getElementById('btn-title-new').click());
await wait(1500);
await shot('02-appearance');
note('appearance', JSON.stringify(await ev(() => {
  const els = [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null).map(b => b.id || b.textContent.trim().slice(0, 20));
  return els.slice(0, 20);
})));
// 見た目選択を確定（確定系ボタンを探す）
await ev(() => {
  const btns = [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null);
  const ok = btns.find(b => /決定|これで|スタート|はじめる|OK/.test(b.textContent)) || btns[btns.length - 1];
  if (ok) ok.click();
});
await wait(2500);
await shot('03-island-arrival');
note('island', JSON.stringify(await ev(() => ({
  guide: (document.getElementById('island-guide-hint') || {}).textContent,
  stomachHud: (document.getElementById('island-currency') || {}).textContent?.trim().slice(0, 80),
  dialogueOpen: !!window.dialogueOpen,
}))));
const introLines = await advanceDialogues(40, 'intro');
note('intro-lines', introLines.slice(0, 6).join(' | '));
await shot('04-island-after-intro');
note('island-guide', JSON.stringify(await visibleText('#island-guide-hint')));

// タケオへテレポートしてチュートリアル会話
await ev(() => {
  if (typeof takeoNPC !== 'undefined' && typeof islandPlayer !== 'undefined') {
    islandPlayer.position.set(takeoNPC.position.x + 1.2, islandPlayer.position.y, takeoNPC.position.z + 1.2);
  }
});
await wait(1200);
await shot('05-near-takeo');
// 近接ヒントが出たら操作（Zキー）
await page.keyboard.press('z');
await wait(800);
const tutLines = await advanceDialogues(60, 'takeo-tutorial');
note('takeo-tutorial-lines', tutLines.slice(0, 10).join(' | '));
await shot('06-after-takeo-tutorial');
note('tour-state', JSON.stringify(await ev(() => ({
  guide: (document.getElementById('island-guide-hint') || {}).textContent,
  seenTut: !!(window.storyFlags && window.storyFlags.seenTakeoIslandTutorial),
}))));

// つり場へ
await ev(() => {
  const p = (typeof FISHING_POS !== 'undefined') ? FISHING_POS : { x: -11, z: 10 };
  islandPlayer.position.set(p.x, islandPlayer.position.y, p.z);
});
await wait(1500);
const fishLines = await advanceDialogues(40, 'fishing');
note('fishing-lines', fishLines.join(' | '));
await shot('07-fishing');
note('rod', JSON.stringify(await ev(() => ({ rodTier: window.fishingRodTier, gifted: !!(window.storyFlags && window.storyFlags.takeoRodGifted), guide: (document.getElementById('island-guide-hint') || {}).textContent }))));

// 港へ → お絵かきイベント
await ev(() => { islandPlayer.position.set(PORT_POS.x, islandPlayer.position.y, PORT_POS.z); });
await wait(1800);
await shot('08-port');
const portLines = await advanceDialogues(40, 'port');
note('port-lines', portLines.join(' | '));
await wait(1000);
note('draw-modal', JSON.stringify(await ev(() => {
  const m = document.getElementById('ally-draw-modal');
  return { exists: !!m, visible: !!m && getComputedStyle(m).display !== 'none', closeBtn: !!document.getElementById('btn-ally-draw-close') && document.getElementById('btn-ally-draw-close').offsetParent !== null };
})));
await shot('09-draw');
// キャンバスに線を描く
const canvasBox = await ev(() => {
  const c = document.querySelector('#ally-draw-modal canvas');
  if (!c) return null;
  const r = c.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
if (canvasBox) {
  const { x, y, w, h } = canvasBox;
  await page.mouse.move(x + w * 0.3, y + h * 0.7);
  await page.mouse.down();
  await page.mouse.move(x + w * 0.5, y + h * 0.3, { steps: 12 });
  await page.mouse.move(x + w * 0.7, y + h * 0.7, { steps: 12 });
  await page.mouse.move(x + w * 0.3, y + h * 0.7, { steps: 12 });
  await page.mouse.up();
  await wait(600);
  await shot('10-drawn');
  // 完成ボタン
  await ev(() => {
    const btns = [...document.querySelectorAll('#ally-draw-modal button')].filter(b => b.offsetParent !== null && !b.disabled);
    const fin = btns.find(b => /完成|かんせい|できた|決定/.test(b.textContent));
    if (fin) fin.click();
  });
  await wait(2500);
  await shot('11-draw-finish');
  // 名前入力等があれば進める
  await ev(() => {
    const input = document.querySelector('#ally-draw-modal input[type="text"], #ally-draw-modal input:not([type])');
    if (input && input.offsetParent !== null) { input.value = 'まるまる'; input.dispatchEvent(new Event('input', { bubbles: true })); }
    const btns = [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null && !b.disabled);
    const ok = btns.find(b => /決定|仲間|OK|かんせい|完成/.test(b.textContent));
    if (ok) ok.click();
  });
  await wait(2000);
  const joinLines = await advanceDialogues(30, 'ally-join');
  note('ally-join-lines', joinLines.join(' | '));
}
note('party', JSON.stringify(await ev(() => ({ party: (window.party || []).length, drawnFirstAlly: !!(window.storyFlags && window.storyFlags.drawnFirstAlly), guide: (document.getElementById('island-guide-hint') || {}).textContent }))));
await shot('12-ally-joined');

// 出発（港で操作 → ステージ選択）
await ev(() => { islandPlayer.position.set(PORT_POS.x, islandPlayer.position.y, PORT_POS.z); });
await wait(1000);
await page.keyboard.press('z');
await wait(1500);
await shot('13-stage-select');
note('stage-select', JSON.stringify(await ev(() => {
  const stages = [...document.querySelectorAll('.stage-card, .stage-item, [data-stage]')].filter(e => e.offsetParent !== null).map(e => e.textContent.trim().slice(0, 30));
  const depart = document.getElementById('btn-depart') || [...document.querySelectorAll('button')].find(b => /出発/.test(b.textContent) && b.offsetParent !== null);
  return { stages: stages.slice(0, 5), departText: depart ? depart.textContent.trim() : null, departDisabled: depart ? depart.disabled : null };
})));
// ステージ1を選んで出発
await ev(() => {
  const cards = [...document.querySelectorAll('.stage-card, .stage-item, [data-stage]')].filter(e => e.offsetParent !== null);
  if (cards[0]) cards[0].click();
});
await wait(800);
await shot('14-stage1-selected');
note('stage1-detail', JSON.stringify(await ev(() => {
  const d = document.querySelector('.stage-detail, #stage-detail');
  return d ? d.textContent.trim().slice(0, 300) : null;
})));
await ev(() => {
  const depart = document.getElementById('btn-depart') || [...document.querySelectorAll('button')].find(b => /出発/.test(b.textContent) && b.offsetParent !== null && !b.disabled);
  if (depart) depart.click();
});
await wait(3000);
await shot('15-depart-confirm');
const depLines = await advanceDialogues(20, 'depart');
note('depart-lines', depLines.join(' | '));
await wait(2500);
await shot('16-village');
note('village', JSON.stringify(await ev(() => ({
  inVillage: typeof window.vtActive !== 'undefined' ? window.vtActive : (typeof vtActive !== 'undefined' ? vtActive : null),
  stage: window.currentStageNo || window.currentStage || null,
  hint: (document.querySelector('.field-hint, #field-hint, .interact-hint') || {}).textContent || null,
}))));

// 村の宝箱（魚の実習）: 隠し宝箱ではなく村の宝箱を開ける
await ev(() => {
  // 村の宝箱位置へ移動して開ける（vtTargetsの宝箱ラベルを探す）
  if (typeof vtTargets !== 'undefined') {
    const t = vtTargets.find(x => /宝箱|たから/.test(x.label || ''));
    if (t && typeof islandPlayer !== 'undefined') { /* 村では player 変数が別 */ }
  }
});
note('village-player-probe', JSON.stringify(await ev(() => ({
  hasPlayer: typeof player !== 'undefined',
  hasPlayerMesh: typeof playerMesh !== 'undefined',
  keys: ['player', 'playerMesh', 'islandPlayer', 'vtTargets', 'enemies'].map(k => k + ':' + (typeof window[k] !== 'undefined' || typeof eval(k) !== 'undefined')),
}))));

// 迷宮へ: ゲート経由が難しければ直接ステージ開始関数を探す
await ev(() => {
  const fns = ['startMaze', 'enterMaze', 'startStageExploration', 'beginStage', 'enterStage1Maze'];
  for (const f of fns) if (typeof window[f] === 'function') { window[f](1); return f; }
  return null;
}).then(r => note('maze-entry-fn', String(r)));
await wait(3000);
await shot('17-maze');
const mazeLines = await advanceDialogues(30, 'maze-intro');
note('maze-lines', mazeLines.join(' | '));
note('maze-state', JSON.stringify(await ev(() => ({
  enemies: (typeof enemies !== 'undefined' ? enemies.length : null),
  inBattle: !!window.battleState,
  guideHint: (() => { const g = document.getElementById('stage-guide-hint'); return g ? { text: g.textContent, display: getComputedStyle(g).display } : null; })(),
}))));

// 最初の敵へテレポートして戦闘
await ev(() => {
  if (typeof enemies !== 'undefined' && enemies.length && typeof player !== 'undefined') {
    const e = enemies[0];
    const p = e.mesh ? e.mesh.position : e.position;
    if (p) player.position.set(p.x + 0.8, player.position.y, p.z + 0.8);
  }
});
await wait(2500);
await shot('18-first-battle');
note('battle-tutorial', JSON.stringify(await ev(() => ({
  inBattle: !!window.battleState,
  hint: (document.getElementById('battle-tutorial-hint') || {}).textContent,
  hintVisible: (() => { const h = document.getElementById('battle-tutorial-hint'); return !!h && getComputedStyle(h).display !== 'none'; })(),
  captureDisabled: (() => { const b = document.getElementById('btn-capture'); return b ? b.disabled : null; })(),
  atkDisabled: (() => { const b = document.getElementById('btn-normal-atk'); return b ? b.disabled : null; })(),
}))));
// 実習を4ステップ進める
for (const sel of ['#btn-normal-atk', '#btn-skill', '#btn-item', '#btn-defend']) {
  await ev((s) => { const b = document.querySelector(s); if (b && !b.disabled) b.click(); }, sel);
  await wait(900);
  // パネルが開いたら閉じる
  await ev(() => {
    const panels = [...document.querySelectorAll('.battle-panel, #skill-panel, #item-panel')].filter(p => p.offsetParent !== null);
    panels.forEach(p => { const back = [...p.querySelectorAll('button')].find(b => /もどる|閉じる|とじる/.test(b.textContent)); if (back) back.click(); });
  });
  await wait(700);
  note('practice-step', sel + ' → ' + JSON.stringify(await ev(() => ({ hint: (document.getElementById('battle-tutorial-hint') || {}).textContent }))));
}
await shot('19-after-practice');
note('capture-after-practice', JSON.stringify(await ev(() => {
  const b = document.getElementById('btn-capture');
  return { exists: !!b, disabled: b ? b.disabled : null, label: b ? b.textContent.trim() : null, title: b ? b.title : null };
})));
// 敵HPを40%にして捕獲案内の先出しを確認（2026/12/11 追加分）
await ev(() => {
  if (window.battleState && window.battleState.enemies) {
    window.battleState.enemies.forEach(e => { if (e.hp > 0) e.hp = Math.max(1, Math.floor(e.maxHp * 0.4)); });
  }
  if (typeof window.updateCommandUI === 'function') window.updateCommandUI();
});
await wait(1000);
await shot('19b-capture-hint');
note('capture-hint-proactive', JSON.stringify(await ev(() => {
  const t = document.querySelector('.toast, #toast');
  return { toast: t ? t.textContent.trim().slice(0, 160) : null, flag: !!(window.storyFlags && window.storyFlags.seenTakeoAdviceCapture) };
})));
// 捕獲ボタンを押してトースト確認
await ev(() => { const b = document.getElementById('btn-capture'); if (b && !b.disabled) b.click(); });
await wait(1200);
await shot('20-capture-press');
note('capture-toast', JSON.stringify(await ev(() => {
  const t = document.querySelector('.toast, #toast');
  return t ? t.textContent.trim().slice(0, 160) : null;
})));
// 戦闘を終わらせる（敵HPを削って攻撃）
for (let i = 0; i < 12; i++) {
  const inB = await ev(() => !!window.battleState);
  if (!inB) break;
  await ev(() => {
    if (window.battleState && window.battleState.enemies) window.battleState.enemies.forEach(e => { if (e.hp > 3) e.hp = 3; });
    const b = document.getElementById('btn-normal-atk');
    if (b && !b.disabled) b.click();
  });
  await wait(2600);
  await advanceDialogues(5, 'battle-end');
}
await shot('21-after-first-battle');
note('after-battle', JSON.stringify(await ev(() => ({ inBattle: !!window.battleState, party: (window.party || []).length }))));

// ボスへ: ボスゲート位置へテレポート
await ev(() => {
  if (typeof bossGate !== 'undefined' && bossGate && typeof player !== 'undefined') {
    player.position.set(bossGate.x, player.position.y, bossGate.z + 1.5);
  }
});
await wait(2000);
await shot('22-boss-gate');
const gateLines = await advanceDialogues(20, 'boss-gate');
note('boss-gate-lines', gateLines.join(' | '));
await wait(2000);
await shot('23-boss-battle');
note('boss-battle', JSON.stringify(await ev(() => {
  const log = document.getElementById('battle-log');
  return {
    inBattle: !!window.battleState,
    logTail: log ? log.textContent.trim().slice(-300) : null,
    captureTitle: (() => { const b = document.getElementById('btn-capture'); return b ? b.title : null; })(),
  };
})));

// やること帳の導線（島メニューから開けるか）
note('todo-access', JSON.stringify(await ev(() => {
  const btns = [...document.querySelectorAll('button')].map(b => b.id).filter(id => /todo|やること/.test(id));
  return btns;
})));

fs.writeFileSync(path.join(OUT, 'findings.json'), JSON.stringify(findings, null, 2));
console.log('DONE');
await browser.close();
