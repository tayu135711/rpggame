#!/usr/bin/env node
/* =========================================================
   バフ・デバフバッジの見分け検査 (2026/12/11 追加)

   目的: バフ（青・丸）とデバフ（赤・角）の見分けが形でも分かることを、
   変更前後でスクリーンショットと実測で比べる。
   使い方:
     npm run build
     BDB_PHASE=before node scripts/e2e-buff-debuff-badges.mjs
     BDB_PHASE=after  node scripts/e2e-buff-debuff-badges.mjs
   出力: e2e-report/buff-debuff-badges/<phase>/ にスクリーンショットと metrics.json
   このスクリプトは npm test には含めない（ブラウザが必要なため）。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const PHASE = process.env.BDB_PHASE || 'before';
const OUT = path.join(ROOT, 'e2e-report', 'buff-debuff-badges', PHASE);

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

const VIEWPORTS = [
  { name: 'pc', width: 1280, height: 720, mobile: false },
  { name: 'sp844', width: 844, height: 390, mobile: true },
  { name: 'sp915', width: 915, height: 412, mobile: true },
];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function evT(page, fn, arg, ms = 120000) {
  return Promise.race([
    page.evaluate(fn, arg),
    sleep(ms).then(() => { throw new Error(`evaluate timeout (${ms}ms)`); }),
  ]);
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
  } catch (e) {
    console.error(`chromium launch failed (attempt ${attempt + 1}): ${String(e.message || e).slice(0, 200)}`);
    await sleep(10000);
  }
}
if (!browser) { console.error('chromium を起動できませんでした'); process.exit(2); }
await mkdir(OUT, { recursive: true });

async function bootToIsland(page) {
  const ev = (fn, arg) => evT(page, fn, arg);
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
  await sleep(1200);
  // クリックで画面遷移が起きると evaluate の文脈が壊れることがあるため、失敗しても先へ進める
  await ev(() => document.getElementById('btn-title-new')?.click()).catch(() => {});
  await page.waitForFunction(() => typeof window.renderPartyRoster === 'function' && typeof ENEMY_TYPES !== 'undefined', null, { timeout: 300000 }).catch(() => {});
  await sleep(800);
  {
    const tA = Date.now();
    let lastLogA = 0;
    for (;;) {
      if (Date.now() - tA > 600000) throw new Error('appearance 画面にならない');
      const st = await evT(page, () => {
        const start = document.getElementById('btn-appearance-start');
        const rect = start?.getBoundingClientRect();
        return {
          confirm: window.confirmDialogOpen === true,
          startReady: !!start && !!rect && rect.width > 0 && rect.height > 0 && getComputedStyle(start).display !== 'none',
          titleNew: !!document.getElementById('btn-title-new'),
        };
      }, null, 30000).catch(() => ({ confirm: false, startReady: false, titleNew: false }));
      if (Date.now() - lastLogA > 30000) { lastLogA = Date.now(); console.log(`  [boot] appearance-wait ${Math.round((Date.now() - tA) / 1000)}s ${JSON.stringify(st)}`); }
      if (st.startReady) break;
      if (st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
      else if (st.titleNew) await ev(() => document.getElementById('btn-title-new')?.click()).catch(() => {});
      await sleep(500);
    }
  }
  await ev(() => document.getElementById('btn-appearance-start')?.click()).catch(() => {});
  const t0 = Date.now();
  let lastLog = 0;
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
    if (Date.now() - lastLog > 60000) { lastLog = Date.now(); console.log(`  [boot] island-wait ${Math.round((Date.now() - t0) / 1000)}s ${JSON.stringify(s)}`); }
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
  });
  await sleep(400);
  // 味方2人以上になるようパーティを組む(バッジの混在表示を見るため)
  await evT(page, () => {
    const mk = (t, lv) => ({
      name: t.name, isTrainer: false, element: t.element || 'light', typeRef: t,
      skillProfile: t.skillProfile || null, level: lv, exp: 0,
      hp: 420, maxHp: 420, atk: 62, rarity: t.rarity || 3,
      equips: { 頭: null, 服: null, 足: null }, mp: 60, maxMp: 60,
    });
    party.length = 0;
    for (const n of ['板チョコ', 'いちごスライム']) {
      const t = ENEMY_TYPES.find(x => x && x.name === n);
      if (t) party.push(mk(t, 31));
    }
    TRAINER.level = 31; TRAINER.maxHp = 420; TRAINER.hp = 420; TRAINER.atk = 62;
  });
}

async function startBattleAndInject(page) {
  const ev = (fn, arg) => evT(page, fn, arg);
  await ev(() => {
    const type = ENEMY_TYPES.find((t) => t.name === 'いちごスライム');
    if (!type) throw new Error('いちごスライムが見つからない');
    const seedEnemy = {
      type, hp: 99999, maxHp: 99999, alive: true, isBoss: false, mesh: null,
      eventGroupSize: 2, atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
    };
    startBattle(seedEnemy);
  });
  // 戦闘が始まり敵2体がそろうまで待つ
  const t0 = Date.now();
  let lastLog = 0;
  while (Date.now() - t0 < 600000) {
    const s = await ev(() => ({
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      enemies: (typeof battleState !== 'undefined' && battleState && battleState.enemies) ? battleState.enemies.length : 0,
      practice: typeof battleTutorialPracticeActive !== 'undefined' ? battleTutorialPracticeActive : null,
    })).catch(() => null);
    if (Date.now() - lastLog > 30000) { lastLog = Date.now(); console.log(`  [battle] wait ${Math.round((Date.now() - t0) / 1000)}s ${JSON.stringify(s)}`); }
    if (s && s.enemies === 2) break;
    if (s && s.dlg) {
      await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      await sleep(150); continue;
    }
    if (s && s.practice) {
      await ev(() => {
        for (const sel of ['#btn-normal-atk', '#btn-skill', '#btn-item', '#btn-defend']) {
          const b = document.querySelector(sel);
          if (b && !b.disabled && b.offsetParent !== null) { b.click(); return; }
        }
      }).catch(() => {});
      await sleep(800); continue;
    }
    await sleep(500);
  }
  // バフ・デバフ状態を注入して表示を更新する
  const injected = await ev(() => {
    if (typeof battleState === 'undefined' || !battleState || battleState.enemies.length !== 2) return { ok: false, why: 'battleState' };
    const fs = window.getAllFighters();
    fs.forEach((f) => { f.hp = f.maxHp = 9999; f.atk = 5; f.spd = 5; });
    // 味方1: バフ3種＋ぼうぎょ中
    const f0 = fs[0];
    f0.atkBuffTurns = 2; f0.atkBuffMult = 1.3;
    f0.defBuffTurns = 3; f0.defBuffMult = 0.7;
    f0.critBuffTurns = 2; f0.critBuffPct = 0.18;
    f0.defending = true;
    // 味方2: デバフ＋どく＋こんらん
    const f1 = fs[1] || fs[0];
    f1.atkDebuffTurns = 2; f1.atkDebuffMult = 0.6;
    f1.spdBuffTurns = 2; f1.spdBuffMult = 0.7;
    f1.dotTurns = 2; f1.dotLabel = 'どく'; f1.dotPct = 0.06;
    f1.confuseTurns = 1;
    // 敵1: 攻撃ダウン＋ぼうぎょダウン＋きぜつ
    const e0 = battleState.enemies[0];
    e0.hp = e0.maxHp = 99999; e0.atk = 1; e0.spd = 1;
    e0.atkDebuffTurns = 3; e0.atkDebuffMult = 0.6;
    e0.defBuffTurns = 2; e0.defBuffMult = 1.3;
    e0.stunTurns = 1;
    // 敵2: すばやさアップ＋挑発中
    const e1 = battleState.enemies[1];
    e1.hp = e1.maxHp = 99999; e1.atk = 1; e1.spd = 1;
    e1.spdBuffTurns = 2; e1.spdBuffMult = 1.3;
    e1.tauntTurns = 2;
    if (typeof updateAllyHpList === 'function') updateAllyHpList();
    if (typeof updateHpBar === 'function') updateHpBar();
    if (typeof updateEnemyTargetRow === 'function') updateEnemyTargetRow();
    return { ok: true, fighters: fs.length };
  });
  if (!injected.ok) throw new Error('状態注入に失敗: ' + JSON.stringify(injected));
  // 戦闘開始の会話が味方カードを隠すため、会話を閉じてから撮る
  {
    const tD = Date.now();
    while (Date.now() - tD < 180000) {
      const dlg = await ev(() => (typeof dialogueOpen !== 'undefined' ? dialogueOpen : false)).catch(() => false);
      if (!dlg) break;
      await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      await sleep(200);
    }
  }
  await sleep(800);
  // 再描画で上書きされないよう、もう一度注入してから撮る
  await ev(() => {
    const fs = window.getAllFighters();
    const f0 = fs[0]; const f1 = fs[1] || fs[0];
    f0.atkBuffTurns = 2; f0.defBuffTurns = 3; f0.defBuffMult = 0.7; f0.critBuffTurns = 2; f0.defending = true;
    f1.atkDebuffTurns = 2; f1.spdBuffTurns = 2; f1.spdBuffMult = 0.7; f1.dotTurns = 2; f1.dotLabel = 'どく'; f1.confuseTurns = 1;
    const e0 = battleState.enemies[0]; const e1 = battleState.enemies[1];
    e0.atkDebuffTurns = 3; e0.defBuffTurns = 2; e0.defBuffMult = 1.3; e0.stunTurns = 1;
    e1.spdBuffTurns = 2; e1.spdBuffMult = 1.3; e1.tauntTurns = 2;
    if (typeof updateAllyHpList === 'function') updateAllyHpList();
    if (typeof updateHpBar === 'function') updateHpBar();
    if (typeof updateEnemyTargetRow === 'function') updateEnemyTargetRow();
  });
  await sleep(500);
}

async function measure(page, vp) {
  return evT(page, (vpArg) => {
    const badges = [...document.querySelectorAll('.status-badge')];
    const rows = badges.map((b) => {
      const r = b.getBoundingClientRect();
      const cs = getComputedStyle(b);
      const turns = b.querySelector('.status-badge-turns');
      return {
        text: b.textContent.trim(),
        kind: b.dataset.kind || null,
        className: b.className,
        borderRadius: cs.borderRadius,
        clipPath: cs.clipPath,
        borderColor: cs.borderColor,
        backgroundColor: cs.backgroundColor,
        turnsText: turns ? turns.textContent.trim() : null,
        rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
        inViewport: r.left >= 0 && r.top >= 0 && r.right <= vpArg.width + 0.5 && r.bottom <= vpArg.height + 0.5,
        clipped: b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1,
        clipDiff: { w: b.scrollWidth - b.clientWidth, h: b.scrollHeight - b.clientHeight },
        visible: r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden',
      };
    });
    const visible = rows.filter((x) => x.visible);
    return {
      badgeCount: rows.length,
      visibleCount: visible.length,
      outOfViewport: visible.filter((x) => !x.inViewport).length,
      clippedCount: visible.filter((x) => x.clipped).length,
      badges: rows,
    };
  }, vp);
}

const ONLY = process.env.BDB_ONLY ? process.env.BDB_ONLY.split(',') : null;
for (const vp of VIEWPORTS.filter((v) => !ONLY || ONLY.includes(v.name))) {
  console.log(`[run] ${vp.name} ${vp.width}x${vp.height}`);
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.mobile, hasTouch: vp.mobile, deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  try {
    await bootToIsland(page);
    await startBattleAndInject(page);
    await page.screenshot({ timeout: 240000, path: path.join(OUT, `${vp.name}-battle.png`) });
    const m = await measure(page, vp);
    // 味方カードと敵チップの拡大撮影
    const allyBox = await evT(page, () => {
      const el = document.querySelector('.ally-card .status-badges') || document.querySelector('.ally-card');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x - 6), y: Math.max(0, r.y - 6), width: Math.min(innerWidth, r.width + 12), height: Math.min(innerHeight, r.height + 12) };
    }).catch(() => null);
    if (allyBox) await page.screenshot({ timeout: 240000, path: path.join(OUT, `${vp.name}-ally-badges.png`), clip: allyBox });
    const enemyBox = await evT(page, () => {
      const el = document.getElementById('enemy-target-row') || document.getElementById('enemy-status-badges');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.max(0, r.x - 6), y: Math.max(0, r.y - 6), width: Math.min(innerWidth, r.width + 12), height: Math.min(innerHeight, r.height + 12) };
    }).catch(() => null);
    if (enemyBox) await page.screenshot({ timeout: 240000, path: path.join(OUT, `${vp.name}-enemy-badges.png`), clip: enemyBox });
    metrics.runs.push({ viewport: vp.name, ...m });
    console.log(`  badges=${m.badgeCount} visible=${m.visibleCount} outOfViewport=${m.outOfViewport} clipped=${m.clippedCount}`);
  } catch (e) {
    console.error(`  [fail] ${vp.name}: ${String(e.message || e).slice(0, 300)}`);
    metrics.runs.push({ viewport: vp.name, error: String(e.message || e).slice(0, 300) });
  } finally {
    await ctx.close().catch(() => {});
  }
}

await writeFile(path.join(OUT, 'metrics.json'), JSON.stringify(metrics, null, 2));
await browser.close().catch(() => {});
server.close();
console.log(`[done] phase=${PHASE} out=${OUT}`);
