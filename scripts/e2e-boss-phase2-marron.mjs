#!/usr/bin/env node
/* =========================================================
   ボス第2形態・マロンライダー＆タケオ支援の実ブラウザ確認 (2026/12/10)

   確認すること:
     1. ステージ12のボス戦でタケオが支援役ゲストとして参戦する
        (戦闘前会話に takeo_177 の一言が出ること含む)
     2. マロンライダーがHP0で「剥けた姿」へ第2形態化し、最大HPの100%で復活する
     3. タケオのおべんとう回復(最大HPの30%)が実際に働く
     4. ボスラッシュ扱いのマロンライダーでは第2形態が出ない
     5. のこりび菌王の覚醒復活が最大HPの100%(攻撃×1.35)
   使い方: npm run build のあと node scripts/e2e-boss-phase2-marron.mjs
   出力: e2e-report/boss-phase2-marron/ にスクリーンショットと results.json
   このスクリプトは npm test には含めない(ブラウザが必要なため)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'boss-phase2-marron');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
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
function evT(page, fn, arg, ms = 300000) {
  return Promise.race([
    page.evaluate(fn, arg),
    sleep(ms).then(() => { throw new Error(`evaluate timeout (${ms}ms)`); }),
  ]);
}


async function evRetry(page, fn, arg, ms = 600000) {
  for (let attempt = 0; ; attempt++) {
    try { return await evT(page, fn, arg, ms); }
    catch (e) {
      const msg = String(e.message || e);
      if ((msg.includes('evaluate timeout') || msg.includes('Execution context was destroyed')) && attempt < 5) {
        console.log(`[evRetry] attempt ${attempt + 1}: ${msg.slice(0, 120)}`);
        await sleep(3000); continue;
      }
      throw e;
    }
  }
}

const results = { checks: [], dialogueTexts: [] };
function check(name, cond, detail) {
  results.checks.push({ name, pass: !!cond, detail: detail ?? null });
  console.log(`${cond ? '[PASS]' : '[FAIL]'} ${name}${detail ? ' :: ' + JSON.stringify(detail) : ''}`);
}

async function shot(page, name) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await evT(page, () => { if (typeof window.__pokeFrame === 'function') window.__pokeFrame(); }, null, 30000).catch(() => {});
      await sleep(300);
      await Promise.race([
        page.screenshot({ path: path.join(OUT, name), timeout: 120000 }),
        sleep(60000).then(() => { throw new Error('screenshot timeout'); }),
      ]);
      console.log('[shot] saved', name);
      return true;
    } catch (e) {
      console.log('[shot] failed', name, String(e.message || e).slice(0, 160));
      await sleep(2000);
    }
  }
  return false;
}

const chromeCandidates = [
  process.env.CHROME_PATH,
  process.env.E2E_CHROMIUM_PATH,
  `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`,
  `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`,
].filter(Boolean);
const executablePath = chromeCandidates.find(p => existsSync(p));

let browser = null;
for (let attempt = 0; attempt < 4 && !browser; attempt++) {
  try {
    browser = await chromium.launch({
      headless: !process.env.E2E_HEADED,
      executablePath,
      timeout: 600000,
      args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'],
    });
  } catch (e) {
    console.error(`chromium launch failed (attempt ${attempt + 1}): ${String(e.message || e).slice(0, 200)}`);
    await sleep(10000);
  }
}
if (!browser) { console.error('chromium を起動できませんでした'); process.exit(2); }
await mkdir(OUT, { recursive: true });


async function advanceBurst(page, maxSteps = 40) {
  return evT(page, (maxSteps) => {
    const texts = [];
    for (let i = 0; i < maxSteps; i++) {
      if (typeof dialogueOpen === 'undefined' || !dialogueOpen) break;
      const t = (document.getElementById('dialogue-text')?.textContent || '').trim();
      if (t && !texts.includes(t)) texts.push(t);
      const choice = document.querySelector('#dialogue-choice-options .dialogue-choice-btn') || document.querySelector('.dialogue-choice-btn');
      if (choice) { choice.click(); continue; }
      const closeBtn = document.querySelector('#btn-login-bonus-close, #btn-announce-close, .modal.show .modal-close, #btn-generic-confirm-yes');
      if (closeBtn && closeBtn.getClientRects().length > 0) { closeBtn.click(); continue; }
      if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
      else { const box = document.getElementById('dialogue-box'); if (box) box.click(); else break; }
    }
    return texts;
  }, maxSteps).catch(() => []);
}

async function bootToIsland(page) {
  const ev = (fn, arg) => evT(page, fn, arg);
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
  await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
  const saveDump = JSON.parse(await readFile(path.join(ROOT, '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
  await page.addInitScript((dump) => {
    for (const [k, v] of Object.entries(dump)) { try { localStorage.setItem(k, v); } catch (e) {} }
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 }));
      const realRaf = window.requestAnimationFrame.bind(window);
      window.__pokeFrame = () => { try { realRaf(() => {}); } catch (e) {} };
      if (navigator.serviceWorker) {
        navigator.serviceWorker.register = () => Promise.resolve({ scope: location.href, addEventListener() {}, removeEventListener() {}, unregister: () => Promise.resolve(true), update: () => Promise.resolve() });
        navigator.serviceWorker.getRegistrations = () => Promise.resolve([]);
        navigator.serviceWorker.getRegistration = () => Promise.resolve(undefined);
      }
    } catch (e) {}
  }, saveDump);
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 300000 });
  console.log('[boot] goto done');
  {
    const t0 = Date.now();
    for (;;) {
      const visible = await ev(() => { const b = document.getElementById('btn-title-continue'); return !!b && b.offsetParent !== null && !b.disabled; }).catch(() => false);
      if (visible) break;
      if (Date.now() - t0 > 600000) throw new Error('タイトルメニューが出ない');
      await page.mouse.click(640, 360).catch(() => {});
      await sleep(1500);
    }
  }
  console.log('[boot] title ready');
  await ev(() => document.getElementById('btn-title-continue').click()).catch(() => {});
  {
    const t0 = Date.now();
    let logAt = 0;
    for (;;) {
      if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
      const s = await ev(() => ({
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
        overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
        titleHidden: (() => { const t = document.getElementById('title-screen'); return !!t && getComputedStyle(t).display === 'none'; })(),
        loading: (() => { const l = document.getElementById('loading-overlay'); return !!l && getComputedStyle(l).display !== 'none'; })(),
        dlgName: (document.getElementById('dialogue-name')?.textContent || '').trim().slice(0, 40),
        dlgText: (document.getElementById('dialogue-text')?.textContent || '').trim().slice(0, 80),
        modals: [...document.querySelectorAll('.modal.show, [id$="-modal"].show')].map(e => e.id).slice(0, 6),
      })).catch(() => null);
      if (Date.now() - logAt > 30000) { logAt = Date.now(); console.log(`[boot] island-wait ${Math.round((Date.now() - t0) / 1000)}s ${JSON.stringify(s)}`); }
      if (!s) { await sleep(1000); continue; }
      if (s.dlg) {
        await ev(() => {
          for (let i = 0; i < 12; i++) {
            if (typeof dialogueOpen === 'undefined' || !dialogueOpen) break;
            try { dialogueQueue.length = 0; dialogueOnComplete = null; } catch (e) {}
            if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
          }
          try {
            storyFlags.seenTakeoIslandTutorial = true;
            storyFlags.metTakeo = true;
            storyFlags.drawnFirstAlly = true;
            storyFlags.seenTakeoBattlePractice = true;
            storyFlags.seenTakeoFirstBattleAdvice = true;
            storyFlags.seenNutritionTutorial = true;
            storyFlags.seenTakeoAdviceAllOut = true;
            storyFlags.seenIslandWelcome = true;
            for (let i = 1; i <= 20; i++) { storyFlags[`welcomed_stage${i}`] = true; storyFlags[`sendoff_stage${i}`] = true; }
          } catch (e) {}
          const lb = document.getElementById('btn-login-bonus-close'); if (lb) lb.click();
          document.querySelectorAll('#btn-daily-notice-close, .modal.show .modal-close, #daily-notice-modal button').forEach(b => { try { b.click(); } catch (e) {} });
          document.querySelectorAll('.modal.show').forEach(m => m.classList.remove('show'));
        }).catch(() => {});
        await sleep(300); continue;
      }
      if (!s.titleHidden && !s.loading) { await ev(() => { const b = document.getElementById('btn-title-continue'); if (b && !b.disabled) b.click(); }).catch(() => {}); await sleep(800); continue; }
      if (s.island && s.overlay && s.titleHidden && !s.dlg) break;
      await sleep(500);
    }
  }
  console.log('[boot] island ready');
  await evRetry(page, () => { document.getElementById('btn-login-bonus-close')?.click(); }).catch(() => {});
  await evRetry(page, () => {
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.seenTakeoBattlePractice = true;
    storyFlags.seenNutritionTutorial = true;
    for (let i = 1; i <= 20; i++) storyFlags[`welcomed_stage${i}`] = true;
    delete storyFlags.seenBossVictory_stage12;
    delete storyFlags.seenBossIntro_stage12;
  });
  await sleep(400);
}

async function setupParty(page) {
  return evRetry(page, () => {
    const mk = (t, lv) => ({
      name: t.name, isTrainer: false, element: t.element || 'light', typeRef: t,
      skillProfile: t.skillProfile || null, level: lv, exp: 0,
      hp: 700, maxHp: 700, atk: 95, rarity: t.rarity || 3,
      equips: { 頭: null, 服: null, 足: null }, mp: 80, maxMp: 80,
    });
    party.length = 0;
    const wanted = ['板チョコ', 'ビターチョコドロップ', 'ぷにあくあ'];
    for (const n of wanted) {
      const t = ENEMY_TYPES.find(x => x && x.name === n);
      if (t) party.push(mk(t, 60));
    }
    let i = 3;
    while (party.length < 3 && i < ENEMY_TYPES.length) {
      const t = ENEMY_TYPES[i++];
      if (t && t.name && !party.some(p => p.name === t.name)) party.push(mk(t, 60));
    }
    TRAINER.level = 60; TRAINER.maxHp = 700; TRAINER.hp = 700; TRAINER.atk = 95; TRAINER.mp = 80; TRAINER.maxMp = 80;
    // エンディングセーブはタケオ加入済みのため、ステージ12初戦の状態へ戻す
    try { takeoRecruited = false; } catch (e) {}
    if (typeof box !== 'undefined' && Array.isArray(box)) {
      for (let i = box.length - 1; i >= 0; i--) { if (box[i] && box[i].isTakeoAlly) box.splice(i, 1); }
    }
    delete storyFlags.seenBossVictory_stage12;
    delete storyFlags.seenBossIntro_stage12;
    return { party: party.map(p => p.name), takeoRecruited: typeof takeoRecruited !== 'undefined' ? takeoRecruited : null };
  });
}

async function drainDialogueAndWaitCommand(page, timeoutMs = 600000) {
  const t0 = Date.now();
  for (;;) {
    const s = await evT(page, () => {
      const b = document.getElementById('btn-normal-atk');
      const dlgText = (document.getElementById('dialogue-text')?.textContent || document.querySelector('#dialogue-box')?.textContent || '').trim();
      const choice = document.querySelector('.dialogue-choice-btn');
      return {
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        dlgText,
        choiceVisible: !!choice && choice.offsetParent !== null,
        inBattle: typeof battleState !== 'undefined' && !!battleState,
        ready: !!b && b.offsetParent !== null && !b.disabled,
      };
    }).catch(() => ({ dlg: false, dlgText: '', choiceVisible: false, inBattle: false, ready: false }));
    if (s.dlgText && (s.dlgText.includes('一緒に戦う') || s.dlgText.includes('おべんとうを出す'))) {
      if (!results.dialogueTexts.includes(s.dlgText)) results.dialogueTexts.push(s.dlgText);
    }
    if (s.inBattle && s.ready && !s.dlg) return s;
    if (Date.now() - t0 > timeoutMs) throw new Error('コマンド選択にならない: ' + JSON.stringify(s));
    if (s.choiceVisible || s.dlg) {
      const texts = await advanceBurst(page, 6);
      for (const t of texts) {
        if ((t.includes('一緒に戦う') || t.includes('おべんとうを出す')) && !results.dialogueTexts.includes(t)) results.dialogueTexts.push(t);
      }
      await sleep(300); continue;
    }
    await sleep(500);
  }
}

try {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 300)));
  await bootToIsland(page);
  const partyInfo = await setupParty(page);
  console.log('party:', JSON.stringify(partyInfo));

  await evRetry(page, () => { reloadCurrentStage(12); });
  await sleep(3000);
  const bossInfo = await evRetry(page, () => {
    delete storyFlags.seenBossVictory_stage12;
    delete storyFlags.seenBossIntro_stage12;
    let boss = enemies.find(e => e && e.isBoss && e.enemyTypeIdx === 41 && e.alive);
    if (!boss && typeof spawnBoss === 'function') {
      spawnBoss(0, -5, 41);
      boss = enemies.find(e => e && e.isBoss && e.enemyTypeIdx === 41 && e.alive);
    }
    if (!boss) return null;
    // お知らせ等のモーダルや残った会話があると戦闘が始まらないため先に片付ける
    for (let i = 0; i < 12; i++) {
      if (typeof dialogueOpen === 'undefined' || !dialogueOpen) break;
      try { dialogueQueue.length = 0; } catch (e) {}
      if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
    }
    document.querySelectorAll('#btn-daily-notice-close, .modal.show .modal-close, #daily-notice-modal button, #btn-login-bonus-close').forEach(b => { try { b.click(); } catch (e) {} });
    document.querySelectorAll('.modal.show').forEach(m => m.classList.remove('show'));
    if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
    startBattle(boss);
    return { name: boss.type?.name, hp: boss.hp, maxHp: boss.maxHp, atk: boss.type?.atk, stage: currentStageNo };
  });
  console.log('boss:', JSON.stringify(bossInfo));
  check('ステージ12のマロンライダー戦が始まる', !!bossInfo && bossInfo.stage === 12, bossInfo);

  await drainDialogueAndWaitCommand(page);
  await sleep(1500);
  check('戦闘前会話にタケオの「一緒に戦う」宣言が出る', results.dialogueTexts.length > 0, results.dialogueTexts);

  const guestInfo = await evT(page, () => {
    const fighters = window.getAllFighters().map(f => ({
      name: f.name, isGuestNPC: !!f.isGuestNPC, guestSupport: !!f.guestSupport,
      skill: (f.skillProfile && f.skillProfile.name) || (typeof window.getFighterSkillInfo === 'function' ? (window.getFighterSkillInfo(f) || {}).name : null),
      hp: f.hp, maxHp: f.maxHp,
    }));
    return { fighters, takeoGuestActive: typeof takeoGuestActive !== 'undefined' ? takeoGuestActive : null };
  });
  results.guestInfo = guestInfo;
  const takeo = guestInfo.fighters.find(f => f.name === 'タケオ');
  check('タケオが支援役ゲストとして参戦している', !!takeo && takeo.isGuestNPC && takeo.guestSupport === true, guestInfo);
  check('タケオのとくぎは一本釣りスラッシュ', !!takeo && takeo.skill === '一本釣りスラッシュ', takeo);
  await shot(page, 'before-phase2.png');

  const phase2 = await evT(page, () => {
    const e = battleState.enemies.find(x => x.enemyTypeIdx === 41);
    if (!e) return null;
    e.hp = 0;
    maybeTriggerBossPhase2(e);
    return {
      isPhase2: !!e.isPhase2, hp: e.hp, maxHp: e.maxHp, atk: e.type.atk,
      moveName: e.type.phase2MoveName || null,
      buildIsPeeled: e.type.build === window.buildChestnutRiderBossPeeled,
    };
  });
  results.phase2 = phase2;
  check('第2形態へ移行し最大HPの100%で復活する', !!phase2 && phase2.isPhase2 && phase2.hp === phase2.maxHp, phase2);
  check('攻撃力は58→64(×1.1)', !!phase2 && phase2.atk === 64, phase2);
  check('専用必殺名と剥けた姿モデルに切り替わる', !!phase2 && phase2.moveName === 'むきぐり閃光ブレス' && phase2.buildIsPeeled === true, phase2);
  await sleep(2500);
  await shot(page, 'phase2-peeled.png');

  const heal = await evT(page, async () => {
    const fighters = window.getAllFighters();
    const t = fighters.find(f => f.name === 'タケオ');
    const target = fighters.find(f => f !== t && f.hp > 0);
    if (!t || !target) return null;
    target.hp = Math.round(target.maxHp * 0.3);
    const before = target.hp;
    await window.performGuestBentoHeal(t, target);
    return {
      before, after: target.hp,
      expected: Math.min(target.maxHp, before + Math.max(1, Math.round(target.maxHp * 0.3))),
      logHasBento: document.body.innerText.includes('おべんとう'),
    };
  });
  results.heal = heal;
  check('タケオのおべんとう回復が最大HPの30%分働く', !!heal && heal.after === heal.expected, heal);
  await shot(page, 'takeo-heal.png');

  const rush = await evT(page, () => {
    const fake = { isBoss: true, isBossRush: true, isPhase2: false, hp: 0, maxHp: 100, alive: true, enemyTypeIdx: 41, type: { name: 'マロンライダー', atk: 58, build: window.buildChestnutRiderBossPeeled } };
    battleState.enemies.push(fake);
    maybeTriggerBossPhase2(fake);
    const res = { isPhase2: !!fake.isPhase2, hp: fake.hp };
    battleState.enemies.splice(battleState.enemies.indexOf(fake), 1);
    return res;
  });
  results.rush = rush;
  check('ボスラッシュ扱いでは第2形態が出ない', !!rush && rush.isPhase2 === false && rush.hp === 0, rush);

  const kinou = await evT(page, () => {
    const fake = { isBoss: true, isPhase2: false, hp: 0, maxHp: 3927, alive: true, enemyTypeIdx: 54, type: { name: 'のこりび菌王', atk: 70 } };
    battleState.enemies.push(fake);
    maybeTriggerBossPhase2(fake);
    const res = { isPhase2: !!fake.isPhase2, hp: fake.hp, maxHp: fake.maxHp, atk: fake.type.atk };
    battleState.enemies.splice(battleState.enemies.indexOf(fake), 1);
    return res;
  });
  results.kinou = kinou;
  check('菌王は最大HPの100%で復活し攻撃×1.35(70→95)', !!kinou && kinou.isPhase2 && kinou.hp === kinou.maxHp && kinou.atk === 95, kinou);

  const failed = results.checks.filter(c => !c.pass).length;
  results.summary = { passed: results.checks.length - failed, failed };
  await writeFile(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results.summary));
  if (failed > 0) process.exitCode = 1;
} finally {
  await browser.close().catch(() => {});
  server.close();
}
