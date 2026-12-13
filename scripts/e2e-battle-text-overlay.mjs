#!/usr/bin/env node
/* 戦闘中の文字表示が敵・味方のモデルを隠していないかの実測 (2026/12/13 追加)
   使い方: npm run build && BTO_PHASE=before node scripts/e2e-battle-text-overlay.mjs
   出力: BTO_OUT (既定 e2e-report/battle-text-overlay/<phase>) に
         PC 1280x720 / スマホ横持ち 740x360 のスクリーンショットと metrics.json
   各表示を実際の表示関数で出し、文字の矩形と敵・味方モデルの画面矩形の
   重なり面積を測る。npm test には含めない(ブラウザが必要なため)。 */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const PHASE = process.env.BTO_PHASE || 'before';
const OUT = process.env.BTO_OUT ? path.resolve(process.env.BTO_OUT)
  : path.join(ROOT, 'e2e-report', 'battle-text-overlay', PHASE);

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.bin': 'application/octet-stream' };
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
  return Promise.race([page.evaluate(fn, arg), sleep(ms).then(() => { throw new Error(`evaluate timeout (${ms}ms)`); })]);
}
const metrics = { phase: PHASE, runs: [] };

let browser = null;
for (let attempt = 0; attempt < 4 && !browser; attempt++) {
  try {
    browser = await chromium.launch({
      headless: !process.env.E2E_HEADED,
      executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
      timeout: 600000,
      args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
    });
  } catch (e) { console.error(`chromium launch failed (${attempt + 1}): ${String(e.message || e).slice(0, 200)}`); await sleep(10000); }
}
if (!browser) { console.error('chromium を起動できませんでした'); process.exit(2); }
await mkdir(OUT, { recursive: true });

async function bootToIsland(page) {
  const ev = (fn, arg) => evT(page, fn, arg);
  await page.route('https://fonts.googleapis.com/**', (r) => r.abort()).catch(() => {});
  await page.route('https://fonts.gstatic.com/**', (r) => r.abort()).catch(() => {});
  await page.addInitScript(() => {
    try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30 })); } catch (e) {}
  });
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 300000 });
  await page.waitForFunction(() => typeof window.renderPartyRoster === 'function' && typeof ENEMY_TYPES !== 'undefined', null, { timeout: 900000 });
  await sleep(1200);
  await ev(() => document.getElementById('btn-title-new')?.click());
  for (let i = 0; i < 1200; i++) {
    const st = await ev(() => {
      const start = document.getElementById('btn-appearance-start');
      const rect = start?.getBoundingClientRect();
      return { confirm: window.confirmDialogOpen === true, startReady: !!start && !!rect && rect.width > 0 && rect.height > 0 && getComputedStyle(start).display !== 'none' };
    }).catch(() => ({ confirm: false, startReady: false }));
    if (st.startReady) break;
    if (st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
    await sleep(500);
  }
  await ev(() => document.getElementById('btn-appearance-start')?.click());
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
  await sleep(900);
  await evT(page, () => { document.querySelector('#login-bonus-modal .modal-close, #btn-login-bonus-close')?.click(); }).catch(() => {});
  await evT(page, () => {
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.seenTakeoBattlePractice = true;
    storyFlags.seenTakeoFirstBattleAdvice = true;
    storyFlags.seenNutritionTutorial = true;
    storyFlags.seenTakeoAdviceAllOut = true;
    storyFlags.seenBossIntro_stage9 = true;
  });
  await sleep(400);
}

async function setupParty(page) {
  return evT(page, () => {
    const mk = (t, lv) => ({
      name: t.name, isTrainer: false, element: t.element || 'light', typeRef: t,
      skillProfile: t.skillProfile || null, level: lv, exp: 0,
      hp: 420, maxHp: 420, atk: 62, rarity: t.rarity || 3,
      equips: { '頭': null, '服': null, '足': null }, mp: 60, maxMp: 60,
    });
    party.length = 0;
    for (const n of ['板チョコ', 'チョコドロップ', 'いちごおばけ']) {
      const t = ENEMY_TYPES.find(x => x && x.name === n);
      if (t) party.push(mk(t, 31));
    }
    let i = 3;
    while (party.length < 3 && i < ENEMY_TYPES.length) {
      const t = ENEMY_TYPES[i++];
      if (t && t.name && !party.some(p => p.name === t.name)) party.push(mk(t, 31));
    }
    TRAINER.level = 31; TRAINER.maxHp = 420; TRAINER.hp = 420; TRAINER.atk = 62;
    return party.map(p => p.name);
  });
}

async function waitCommandReady(page) {
  const t0 = Date.now();
  for (;;) {
    const s = await evT(page, () => {
      const b = document.getElementById('btn-normal-atk');
      return {
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        inBattle: typeof battleState !== 'undefined' && !!battleState,
        ready: !!b && b.offsetParent !== null && !b.disabled,
      };
    });
    if (s.inBattle && s.ready && !s.dlg) return s;
    if (Date.now() - t0 > 900000) throw new Error('コマンド選択にならない: ' + JSON.stringify(s));
    if (s.dlg) { await evT(page, () => { for (let i = 0; i < 3; i++) { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); } }); await sleep(150); continue; }
    await sleep(500);
  }
}

/* 文字要素と敵・味方モデルの画面矩形・重なりを測る */
const MEASURE_JS = (selectors) => {
  const rectOf = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
      opacity: cs.opacity, fontSize: cs.fontSize, display: cs.display, visibility: cs.visibility,
      text: (el.textContent || '').trim().slice(0, 60) };
  };
  const cam = window.battleCamera;
  cam.updateMatrixWorld(true);
  const cv = (window.battleRenderer && window.battleRenderer.domElement) || document.getElementById('battle-canvas');
  const cr = cv.getBoundingClientRect();
  const modelRect = (m, name) => {
    const b = new THREE.Box3().setFromObject(m);
    if (b.isEmpty()) return null;
    const pts = [];
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
      const p = new THREE.Vector3(x, y, z).project(cam);
      pts.push({ x: cr.left + (p.x + 1) / 2 * cr.width, y: cr.top + (1 - p.y) / 2 * cr.height });
    }
    const x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x));
    const y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y));
    return { name, x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
  };
  const enemies = (window.enemyBattleModels || []).map(m => modelRect(m, m.userData.bossName || m.userData.enemy?.type?.name || '?')).filter(Boolean);
  const allies = (window.allyModels || []).map(m => modelRect(m, m.userData.fighter?.name || '?')).filter(Boolean);
  const overlap = (a, b) => {
    if (!a || !b) return 0;
    const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return Math.round(w * h);
  };
  const texts = {};
  for (const [key, sel] of Object.entries(selectors)) {
    const el = document.querySelector(sel);
    const r = rectOf(el);
    if (r) {
      r.overlapEnemyPx = Math.max(0, ...enemies.map(e => overlap(r, e)));
      r.overlapAllyPx = Math.max(0, ...allies.map(e => overlap(r, e)));
      const modelArea = Math.max(1, ...enemies.map(e => e.w * e.h));
      r.overlapEnemyPctOfEnemy = Math.round(r.overlapEnemyPx / modelArea * 1000) / 10;
    }
    texts[key] = r;
  }
  return {
    viewport: { w: innerWidth, h: innerHeight },
    stage: rectOf(document.getElementById('battle-stage-wrap')),
    bottomBar: rectOf(document.getElementById('battle-bottom-bar')),
    actionStatus: rectOf(document.getElementById('battle-action-status')),
    enemyHp: rectOf(document.getElementById('enemy-hp-float')),
    enemies, allies, texts,
  };
};

const TEXT_SELECTORS = {
  result: '#battle-result-display span',
  skillBanner: '#skill-banner span',
  bossSpeech: '#boss-speech',
  cutin: '#skill-cutin',
  critStamp: '#crit-stamp',
  damagePopup: '.damage-popup',
  resourceCallout: '#battle-resource-callout',
  balancedBurst: '#balanced-nutrition-burst',
  dialogue: '#dialogue-box',
};

/* 各表示を実際の関数で出す。waitMs はアニメーションが落ち着く頃合い */
const SCENARIOS = [
  ['idle', `window.hideBattleResultCentered && window.hideBattleResultCentered();`, 600],
  ['result-debuff', `window.showBattleResultCentered('キーンとひめは からみつかれて うごけない！', 'debuff');`, 450],
  ['result-damage', `window.showBattleResultCentered('てきに 128ダメージ 会心！', 'crit');`, 450],
  ['result-bossline', `window.showBattleResultCentered('ボス「まだまだ これからだ！」', 'bossline');`, 450],
  ['skill-banner', `window.showSkillBanner('からみつくツタ', 'nature');`, 400],
  ['boss-speech', `window.showBossSpeech(battleState.enemies[0], 'skill', 1, 60000);`, 500],
  ['cutin-normal', `window.hideBossSpeech && window.hideBossSpeech(); window.triggerSkillCutIn(window.getAllFighters()[1], 'チョコレート・スラッシュ', 'dark', false);`, 500],
  ['cutin-big', `window.triggerSkillCutIn(battleState.enemies[0], 'はさみギロチン', 'water', true); window.showBossSpeech(battleState.enemies[0], 'ultimate', 1, 60000);`, 600],
  ['crit-damage', `document.getElementById('skill-cutin')?.classList.remove('show','big','boss'); window.hideBossSpeech && window.hideBossSpeech(); window.showDamagePopup(256, true, false, 'enemy', true, (window.enemyBattleModels||[])[0] || null);`, 350],
  ['resource-callout', `window.showBattleResourceCallout('HP 回復！', '板チョコ　200 → 420', 'heal');`, 500],
  ['balanced-burst', `(() => { const stage=document.getElementById('battle-stage-wrap'); document.getElementById('balanced-nutrition-burst')?.remove(); const el=document.createElement('div'); el.id='balanced-nutrition-burst'; el.innerHTML='<strong>栄養バランス完成！</strong><div class="balanced-nutrition-slots"><span>た</span><span>炭</span><span>脂</span></div><small>みんなの力が ひとつになる！</small>'; stage.appendChild(el); requestAnimationFrame(()=>el.classList.add('show')); })();`, 500],
  ['dialogue', `document.getElementById('balanced-nutrition-burst')?.remove(); window.showDialogue([{ name: 'カニロード', text: 'よくぞ ここまで来たな。だが、ここから先は通さぬ！' }]);`, 700],
];

const VIEWPORTS = [
  { name: 'pc1280x720', width: 1280, height: 720 },
  { name: 'phone740x360', width: 740, height: 360 },
];

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const pageErrors = [];
page.on('pageerror', e => pageErrors.push(String(e).slice(0, 300)));
try {
  console.log('[boot]');
  await bootToIsland(page);
  console.log('[party]', JSON.stringify(await setupParty(page)));
  await evT(page, () => { reloadCurrentStage(9); });
  await sleep(2500);
  const bossInfo = await evT(page, () => {
    // ボス登場会話・叫び演出を避けるため、通常敵で戦闘を始め、開始後に
    // ボス扱いにしてセリフ・カットインの表示関数をそのまま使う
    let boss = enemies.find(e => !e.isBoss && e.alive) || enemies.find(e => e.alive);
    if (!boss) {
      const type = ENEMY_TYPES.find(t => t && t.name === 'カニロード');
      const hp = Math.max(100, type.baseHp || 100);
      boss = { type, hp, maxHp: hp, alive: true, isBoss: false, mesh: null, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false };
    }
    if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
    startBattle(boss);
    boss.isBoss = true;
    if (typeof battleState !== 'undefined' && battleState && battleState.enemies[0]) battleState.enemies[0].isBoss = true;
    return { name: boss.type?.name, isBoss: !!boss.isBoss };
  });
  console.log('[battle]', JSON.stringify(bossInfo));
  await waitCommandReady(page);
  await sleep(1500);

  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await sleep(1200);
    const run = { viewport: vp.name, scenarios: {} };
    for (const [name, js, waitMs] of SCENARIOS) {
      await evT(page, (code) => { eval(code); }, js).catch(e => console.error(`[${vp.name}] ${name} trigger failed: ${String(e.message || e).slice(0, 200)}`));
      await sleep(waitMs);
      const m = await evT(page, MEASURE_JS, TEXT_SELECTORS);
      run.scenarios[name] = m;
      // 撮影は代表場面だけ(BTO_SHOTS で指定可)。表示が消える前に出し直し、
      // animations:'disabled' でアニメーションを止めてから撮る
      const shotSet = (process.env.BTO_SHOTS || 'idle,result-debuff,skill-banner,boss-speech,cutin-big,crit-damage,dialogue').split(',');
      if (shotSet.includes(name)) {
        const file = `${vp.name}-${name}.png`;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            await evT(page, (code) => { eval(code); }, js).catch(() => {});
            await sleep(Math.min(waitMs, 450));
            await page.screenshot({ path: path.join(OUT, file), timeout: 120000, animations: 'disabled' });
            break;
          } catch (e) {
            console.error(`[${vp.name}] ${name} screenshot failed (${attempt + 1}): ${String(e.message || e).slice(0, 200)}`);
            await sleep(2000);
          }
        }
      }
      const t = m.texts;
      const pick = { 'result-debuff': t.result, 'result-damage': t.result, 'result-bossline': t.result,
        'skill-banner': t.skillBanner, 'boss-speech': t.bossSpeech, 'cutin-normal': t.cutin, 'cutin-big': t.cutin,
        'crit-damage': t.damagePopup, 'resource-callout': t.resourceCallout, 'balanced-burst': t.balancedBurst,
        'dialogue': t.dialogue }[name];
      console.log(`[${vp.name}] ${name}: enemy=${JSON.stringify(m.enemies[0])} text=${JSON.stringify(pick)}`);
      if (name === 'dialogue') {
        await evT(page, () => { for (let i = 0; i < 12 && dialogueOpen; i++) window.advanceDialogue(); }).catch(() => {});
        await sleep(500);
      }
    }
    metrics.runs.push(run);
    await writeFile(path.join(OUT, 'metrics.json'), JSON.stringify(metrics, null, 2));
  }
} catch (e) {
  console.error(`failed: ${String(e.message || e).slice(0, 500)}`);
  metrics.error = String(e.message || e).slice(0, 500);
}
if (pageErrors.length) metrics.pageErrors = pageErrors.slice(0, 5);
await writeFile(path.join(OUT, 'metrics.json'), JSON.stringify(metrics, null, 2));
await ctx.close().catch(() => {});
await browser.close();
server.close();
console.log(`出力: ${OUT}/`);
if (metrics.error) process.exit(1);
