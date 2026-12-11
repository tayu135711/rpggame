#!/usr/bin/env node
/* ステージ9「カニロードの城」構造修正の証拠撮影 (2026/12/11)
   使い方:
     npm run build
     S9_PHASE=before E2E_DIST=<修正前dist> node scripts/e2e-stage9-structure.mjs
     S9_PHASE=after  node scripts/e2e-stage9-structure.mjs
   出力: ~/workspace/stage9-structure-evidence/<phase>/ にスクリーンショット
   起動手順は scripts/e2e-battle-visuals.mjs の bootToIsland に合わせる。 */
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(os.homedir(), 'workspace', 'stage9-guard-dialogue-evidence');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.normalize(path.join(DIST, p));
    if (!file.startsWith(DIST)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }).end(data);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
await mkdir(OUT, { recursive: true });

let browser = null;
for (let attempt = 0; attempt < 4 && !browser; attempt++) {
  try {
    browser = await chromium.launch({
      timeout: 600000,
      args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
    });
  } catch (e) {
    console.error(`chromium launch failed (attempt ${attempt + 1}): ${String(e.message || e).slice(0, 200)}`);
    await sleep(10000);
  }
}
if (!browser) { console.error('chromium を起動できませんでした'); process.exit(2); }
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 200)));
function evT(fn, arg, ms = 60000) {
  return Promise.race([
    page.evaluate(fn, arg),
    sleep(ms).then(() => { throw new Error(`evaluate timeout (${ms}ms)`); }),
  ]);
}
const ev = (fn, arg) => evT(fn, arg);

await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
await page.addInitScript(() => {
  try {
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
      renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0,
    }));
  } catch (e) { /* noop */ }
});
let gotoErr = null;
for (let attempt = 0; attempt < 3; attempt++) {
  try {
    await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 300000 });
    gotoErr = null;
    break;
  } catch (e) { gotoErr = e; await sleep(3000); }
}
if (gotoErr) throw gotoErr;
await page.waitForFunction(() => typeof window.renderPartyRoster === 'function' && typeof ENEMY_TYPES !== 'undefined', null, { timeout: 900000 });
console.log('[boot] scripts ready');
await sleep(1200);
// 初回ロード直後に自己リロードが起きることがあるため、タイトル操作は再試行する
for (let attempt = 0; attempt < 5; attempt++) {
  try {
    await page.waitForFunction(() => typeof window.renderPartyRoster === 'function' && typeof ENEMY_TYPES !== 'undefined', null, { timeout: 120000 });
    await ev(() => document.getElementById('btn-title-new')?.click());
    break;
  } catch (e) {
    console.log('title click retry', attempt, String(e.message || e).slice(0, 120));
    await sleep(3000);
  }
}
for (let i = 0; i < 1200; i++) {
  const st = await ev(() => {
    const start = document.getElementById('btn-appearance-start');
    const rect = start?.getBoundingClientRect();
    return {
      confirm: window.confirmDialogOpen === true,
      startReady: !!start && !!rect && rect.width > 0 && rect.height > 0 && getComputedStyle(start).display !== 'none',
    };
  }).catch(() => ({ confirm: false, startReady: false }));
  if (i % 5 === 0) console.log(`[boot] appearance-wait ${i} ${JSON.stringify(st)}`);
  if (st.startReady) break;
  if (st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
  await sleep(500);
}
for (let attempt = 0; attempt < 5; attempt++) {
  try {
    await ev(() => document.getElementById('btn-appearance-start')?.click());
    break;
  } catch (e) {
    console.log('appearance click retry', attempt, String(e.message || e).slice(0, 120));
    await page.waitForFunction(() => typeof window.renderPartyRoster === 'function' && typeof ENEMY_TYPES !== 'undefined', null, { timeout: 120000 }).catch(() => {});
    await ev(() => document.getElementById('btn-title-new')?.click()).catch(() => {});
    await sleep(3000);
  }
}
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
    const s = await ev(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      nameModal: (() => { const el = document.getElementById('name-input-modal'); return !!el && (el.classList.contains('show') || getComputedStyle(el).display !== 'none'); })(),
      confirm: window.confirmDialogOpen === true,
      quiz: (() => { const q = document.getElementById('shrine-quiz-modal'); return !!q && getComputedStyle(q).display !== 'none'; })(),
    })).catch(() => null);
    if (Math.floor((Date.now() - t0) / 10000) !== Math.floor(((Date.now() - t0) - 400) / 10000)) console.log(`[boot] island-wait ${Math.round((Date.now() - t0) / 1000)}s ${JSON.stringify(s)}`);
    if (!s) { await sleep(500); continue; }
    if (s.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {}); await sleep(400); continue; }
    if (s.quiz) {
      await ev(() => {
        const next = document.getElementById('btn-shrine-quiz-next');
        if (next && next.style.display !== 'none') { next.click(); return; }
        document.querySelector('#shrine-quiz-options button')?.click();
      }).catch(() => {});
      await sleep(400); continue;
    }
    if (s.nameModal) {
      await ev(() => { const i = document.getElementById('player-name-input'); if (i) i.value = 'てすと'; document.getElementById('name-confirm-btn')?.click(); }).catch(() => {});
      await sleep(400); continue;
    }
    if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(150); continue; }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
}
await sleep(900);
await ev(() => { document.querySelector('#login-bonus-modal .modal-close, #btn-login-bonus-close')?.click(); }).catch(() => {});
await ev(() => {
  for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }
  try { loginBonusLastDate = '2999-01-01'; loginBonusDismissedDate = '2999-01-01'; } catch (e) {}
  STAGES.forEach(s => { if (s.no <= 9) s.unlocked = true; });
  storyFlags.metTakeo = true; storyFlags.seenTakeoIslandTutorial = true; storyFlags.drawnFirstAlly = true;
  storyFlags.seenTakeoBattlePractice = true; storyFlags.seenTakeoFirstBattleAdvice = true; storyFlags.seenNutritionTutorial = true;
  storyFlags.seenTakeoAdviceAllOut = true; storyFlags.seenIslandWelcome = true;
  const mk = (typeName) => deserializeMonster({ typeName, level: 50, hp: 4000, maxHp: 4000, atk: 400, mp: 99, maxMp: 99, rarity: 4, exp: 0, evolved: false }, () => null);
  party.push(mk('抹茶ロール'), mk('いちごスライム'), mk('ダークモンブラン'));
  saveGame(false);
});

async function drain() {
  for (let i = 0; i < 60; i++) {
    const state = await ev(() => {
      const btn = document.querySelector('#dialogue-choice-options .dialogue-choice-btn');
      if (btn) { btn.click(); return 'choice'; }
      if (typeof dialogueOpen !== 'undefined' && dialogueOpen) { advanceDialogue(); return 'adv'; }
      return 'done';
    }).catch(() => 'done');
    if (state === 'done') return;
    await sleep(150);
  }
}
await drain();

// ステージ9へ出発する(出発カットシーン経由。直接 setupStage9 を呼ぶと島の描画が残るため)
await ev(() => {
  stamina = MAX_STAMINA;
  storyFlags.sendoff_stage9 = true;
  storyFlags.departureCutsceneSeen = true;
  commitStageEntryDeparture({ kind: 'main', stageNo: 9 });
  playDepartureCutscene(window.setupStage9, 9);
});
{
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 600000) throw new Error('ステージ9に入れない');
    const s = await ev(() => ({
      stage: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      confirm: window.confirmDialogOpen === true,
    })).catch(() => null);
    if (s && s.stage === 9) break;
    if (s && s.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {}); }
    if (s && s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); }
    // 出発カットシーンのスキップ(2回目以降はタップ/決定で飛ばせる)
    await page.mouse.click(640, 360).catch(() => {});
    await sleep(400);
  }
}
console.log('[boot] stage9 entered');
await drain();


/* ---- 衛兵3戦の会話確認 (2026/12/11 追加) ---- */
const results = [];
function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? '[PASS]' : '[FAIL]'} ${name} ${detail}`);
}

async function waitFor(fn, timeoutMs, label) {
  const t0 = Date.now();
  for (;;) {
    const v = await ev(fn).catch(() => null);
    if (v) return { value: v, ms: Date.now() - t0 };
    if (Date.now() - t0 > timeoutMs) {
      const diag = await ev(() => ({
        dialogueOpen: typeof dialogueOpen !== 'undefined' ? dialogueOpen : 'undef',
        pending: typeof dialogueStartPendingCount !== 'undefined' ? dialogueStartPendingCount : 'undef',
        resultUi: (() => { try { return isBattleResultUiOpen(); } catch (e) { return String(e); } })(),
        stage: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
        mode: typeof currentMapMode !== 'undefined' ? currentMapMode : null,
        enemies: (typeof enemies !== 'undefined' && Array.isArray(enemies)) ? enemies.map(e => ({ name: e.type && e.type.name, guard: !!e.isGuardBoss })) : 'undef',
        flags: Object.keys(storyFlags || {}).filter(k => k.includes('stage9')),
        dlgEl: (() => { const el = document.getElementById('dialogue-box'); return el ? getComputedStyle(el).display : 'no-el'; })(),
        battle: typeof battleState !== 'undefined' ? !!battleState : 'undef',
      })).catch(e => ({ diagError: String(e) }));
      console.log('[diag]', label, JSON.stringify(diag));
      throw new Error(`timeout: ${label}`);
    }
    await sleep(200);
  }
}

async function winGuardBattle() {
  await ev(() => {
    window.battleTimeScale = 6;
    const seed = enemies.find(x => x && x.isGuardBoss && x.alive !== false);
    if (!seed) throw new Error('guard seed not found');
    startBattle(seed);
  });
  await waitFor(() => typeof battleState !== 'undefined' && !!battleState, 120000, 'battle start');
  const t0 = Date.now();
  for (;;) {
    const s = await ev(() => {
      const b = document.getElementById('btn-normal-atk');
      if (typeof battleState !== 'undefined' && battleState) battleState.enemies.forEach(e => { if (e.hp > 1) e.hp = 1; });
      return {
        inBattle: typeof battleState !== 'undefined' && !!battleState,
        ready: !!b && !b.disabled,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        enemies: (typeof battleState !== 'undefined' && battleState) ? battleState.enemies.map(e => e.hp) : [],
      };
    }).catch(() => ({ inBattle: false, ready: false, dlg: false, enemies: [] }));
    if (!s.inBattle) return Date.now() - t0;
    if (Date.now() - t0 > 900000) throw new Error(`battle does not end: ${JSON.stringify(s)}`);
    if (s.dlg) { await ev(() => advanceDialogue()).catch(() => {}); await sleep(150); continue; }
    if (s.ready) { await ev(() => document.getElementById('btn-normal-atk')?.click()).catch(() => {}); }
    else {
      // 勝利リザルト/レベルアップ等の進行ボタンを押す
      await ev(() => {
        const vc = document.getElementById('btn-battle-victory-close');
        if (vc && vc.offsetParent !== null && !vc.disabled) { vc.click(); return; }
        const btns = [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null && !b.disabled);
        const next = btns.find(b => /つぎ|とじる|OK|すすむ|閉じる/.test(b.textContent || ''));
        if (next) next.click();
      }).catch(() => {});
    }
    await sleep(400);
  }
}

const nextNames = { 1: 'カニ衛兵隊長・弐', 2: 'カニ衛兵隊長・参', 3: 'タケオ' };

/* 自己リロード等でページが初期化された場合の復帰: つづきから→島→ステージ9再入場。
   showDialogueOnce の既読は saveGame で localStorage に残るため、復帰後も維持される。 */
async function recoverToStage9() {
  console.log('[recover] ページ状態を復帰します');
  await page.waitForFunction(() => typeof window.renderPartyRoster === 'function' && typeof ENEMY_TYPES !== 'undefined', null, { timeout: 300000 }).catch(() => {});
  await sleep(1500);
  const atTitle = await ev(() => {
    const b = document.getElementById('btn-title-continue');
    const r = b?.getBoundingClientRect();
    return !!b && !!r && r.width > 0 && getComputedStyle(b).display !== 'none';
  }).catch(() => false);
  if (atTitle) {
    await ev(() => document.getElementById('btn-title-continue')?.click()).catch(() => {});
    await sleep(2000);
  }
  const t0 = Date.now();
  for (;;) {
    if (Date.now() - t0 > 600000) throw new Error('recover: 島に戻れない');
    const s = await ev(() => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      stage: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
      confirm: window.confirmDialogOpen === true,
    })).catch(() => null);
    if (s && s.stage === 9) break;
    if (s && s.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {}); await sleep(400); continue; }
    if (s && s.dlg) { await ev(() => advanceDialogue()).catch(() => {}); await sleep(200); continue; }
    if (s && s.island && s.overlay) {
      await ev(() => {
        for (const k in SFX) { if (typeof SFX[k] === 'function') SFX[k] = () => {}; }
        try { loginBonusLastDate = '2999-01-01'; loginBonusDismissedDate = '2999-01-01'; } catch (e) {}
        STAGES.forEach(s2 => { if (s2.no <= 9) s2.unlocked = true; });
        stamina = MAX_STAMINA;
        storyFlags.sendoff_stage9 = true;
        storyFlags.departureCutsceneSeen = true;
        commitStageEntryDeparture({ kind: 'main', stageNo: 9 });
        playDepartureCutscene(window.setupStage9, 9);
      }).catch(() => {});
      await sleep(2000);
      continue;
    }
    await page.mouse.click(640, 360).catch(() => {});
    await sleep(500);
  }
  await drain();
  console.log('[recover] ステージ9に復帰しました');
}

async function runGuard(n) {
  // ブート時のリロード競合でタイトルが閉じていない場合があるため、ゲーム開始時と同じ後始末をする
  await ev(() => { if (typeof titleScreenOpen !== 'undefined' && titleScreenOpen && typeof closeTitleScreen === 'function') closeTitleScreen(); }).catch(() => {});
  const tSetup = Date.now();
  await ev((nn) => setupStage9Arena(nn), n);
  {
    // 会話が開くか、既読フラグが立つ(復帰前に表示・完了済み)まで待つ
    const tIntro = Date.now();
    let introDone = false;
    for (;;) {
      const s = await ev((nn) => ({
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        flag: !!(storyFlags && storyFlags[`stage9-guard${nn}-intro`]),
      }), n).catch(() => null);
      if (s && s.dlg) {
        record(`衛兵${n}: 入場会話が表示される`, true, `setup後 ${Date.now() - tSetup}ms`);
        await sleep(700);
        await page.screenshot({ path: path.join(OUT, `guard${n}-intro.png`), timeout: 180000, animations: 'disabled' });
        const introText = await ev(() => document.getElementById('dialogue-text')?.textContent || '').catch(() => '');
        record(`衛兵${n}: 入場セリフ本文`, introText.length > 0, introText.slice(0, 40));
        await drain();
        introDone = true;
        break;
      }
      if (s && s.flag) {
        record(`衛兵${n}: 入場会話が表示される`, true, '復帰前に表示済み(フラグで確認)');
        await page.screenshot({ path: path.join(OUT, `guard${n}-intro.png`), timeout: 180000, animations: 'disabled' }).catch(() => {});
        introDone = true;
        break;
      }
      if (Date.now() - tIntro > 240000) throw new Error(`guard${n} intro timeout`);
      await sleep(300);
    }
    if (!introDone) throw new Error(`guard${n} intro not done`);
  }
  const introFlag = await ev((nn) => !!(storyFlags && storyFlags[`stage9-guard${nn}-intro`]), n);
  record(`衛兵${n}: 入場フラグが立つ`, introFlag === true);

  const battleMs = await winGuardBattle();
  record(`衛兵${n}: 戦闘に勝利できる`, true, `${battleMs}ms`);

  // 勝利後: 結果表示を経て勝利会話が出るのを待つ
  let winShot = false;
  const tWin = Date.now();
  for (;;) {
    const s = await ev(() => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      dlgText: document.getElementById('dialogue-text')?.textContent || '',
      gate: (typeof bossGate !== 'undefined' && bossGate) ? (bossGate.label || '') : '',
      confirm: window.confirmDialogOpen === true,
    })).catch(() => null);
    if (s && s.dlg && !winShot) {
      await sleep(700);
      await page.screenshot({ path: path.join(OUT, `guard${n}-win.png`), timeout: 180000, animations: 'disabled' });
      record(`衛兵${n}: 勝利会話が表示される`, true, s.dlgText.slice(0, 40));
      winShot = true;
    }
    if (s && s.gate && s.gate.includes(nextNames[n])) break;
    if (Date.now() - tWin > 600000) throw new Error(`guard${n}: next gate timeout ${JSON.stringify(s)}`);
    if (s && s.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {}); await sleep(300); continue; }
    if (s && s.dlg) { await ev(() => advanceDialogue()).catch(() => {}); await sleep(200); continue; }
    // レベルアップ等のモーダルは見えるボタンを押して進める
    await ev(() => {
      const vc = document.getElementById('btn-battle-victory-close');
      if (vc && vc.offsetParent !== null && !vc.disabled) { vc.click(); return; }
      const btns = [...document.querySelectorAll('button')].filter(b => b.offsetParent !== null && !b.disabled);
      const next = btns.find(b => /つぎ|とじる|OK|すすむ|閉じる/.test(b.textContent || ''));
      if (next) next.click();
    }).catch(() => {});
    await sleep(400);
  }
  const winFlag = await ev((nn) => !!(storyFlags && storyFlags[`stage9-guard${nn}-win`]), n);
  if (!winShot && winFlag === true) record(`衛兵${n}: 勝利会話が表示される`, true, '復帰前に表示済み(フラグで確認)');
  record(`衛兵${n}: 勝利フラグが立つ`, winFlag === true);
  record(`衛兵${n}: 次のゲート(${nextNames[n]})が出る`, true);
  await sleep(600);
  await page.screenshot({ path: path.join(OUT, `guard${n}-next-gate.png`), timeout: 180000, animations: 'disabled' });
}

for (const n of [1, 2, 3]) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await runGuard(n);
      break;
    } catch (e) {
      console.log(`[retry] guard${n} attempt ${attempt + 1}: ${String(e.message || e).slice(0, 160)}`);
      if (attempt === 2) throw e;
      await recoverToStage9();
    }
  }
}

const { writeFile } = await import('node:fs/promises');
await writeFile(path.join(OUT, 'result.json'), JSON.stringify(results, null, 2));
const failed = results.filter(r => !r.ok).length;
console.log(`\n結果: ${results.length - failed} passed / ${failed} failed`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
