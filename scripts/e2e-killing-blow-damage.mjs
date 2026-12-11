#!/usr/bin/env node
/* =========================================================
   とどめのダメージ数字の実ブラウザ確認 (2026/12/11)
   1. 連携攻撃(栄養総攻撃)の乱舞途中で倒したとき、倒れる瞬間に
      とどめの数字が読めるか(修正前は1〜3秒前に消えていた)
   2. 通常攻撃のとどめで、数字が1.5秒後も読めるか(修正前は1.2秒で消えた)
   使い方:
     npm run build
     E2E_PHASE=before E2E_DIST=<修正前dist> node scripts/e2e-killing-blow-damage.mjs
     E2E_PHASE=after  node scripts/e2e-killing-blow-damage.mjs
   出力: e2e-report/killing-blow-damage/<phase>/ (フレームPNG + results.json)
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const PHASE = process.env.E2E_PHASE || 'after';
const OUT = path.join(ROOT, 'e2e-report', 'killing-blow-damage', PHASE);

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp' };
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
const results = [];
function record(id, ok, detail) {
  results.push({ id, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? '  [OK]  ' : '  [NG]  '} ${id}: ${detail}`);
}

const fullChrome = `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || (existsSync(fullChrome) ? fullChrome : undefined),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const VW = 640, VH = 360;
const context = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1, serviceWorkers: 'block' });
const page = await context.newPage();
page.on('pageerror', e => console.log('  [pageerror]', String(e).slice(0, 220)));
page.on('crash', () => console.log('  [crash] page crashed'));
page.on('console', m => { if (m.type() === 'error') console.log('  [console.error]', m.text().slice(0, 200)); });
const evRaw = (fn, arg) => page.evaluate(fn, arg);
/* evaluateが返らない場合に備え、15秒で打ち切って再試行できるようにする */
const ev = async (fn, arg) => {
  let lastErr;
  for (let i = 0; i < 5; i++) {
    try {
      return await Promise.race([
        evRaw(fn, arg),
        sleep(30000).then(() => { throw new Error('evaluate timeout'); }),
      ]);
    } catch (e) { lastErr = e; await sleep(500); }
  }
  throw lastErr;
};
/* メインスレッドが重い場面でも進めるよう、evaluateを繰り返し試す */
const evRetry = async (fn, arg, tries = 20) => {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try { return await ev(fn, arg); } catch (e) { lastErr = e; await sleep(1000); }
  }
  throw lastErr;
};

async function closeLoginBonusIfOpen() {
  for (let i = 0; i < 12; i++) {
    const target = await ev(() => {
      const visible = (id) => {
        const m = document.getElementById(id);
        return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
      };
      if (visible('login-bonus-modal')) return 'btn-login-bonus-close';
      if (visible('daily-notice-modal')) return 'btn-daily-notice-ok';
      return null;
    }).catch(() => null);
    if (!target) break;
    await evRetry((id) => document.getElementById(id)?.click(), target).catch(() => {});
    await sleep(600);
  }
}

async function bootToIsland() {
  await page.route('**/sw.js', (r) => r.abort()).catch(() => {});
  await page.addInitScript(() => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30,
        showFps: false, shake: 'off', flash: 'off', hitStop: 'off', cinema: 'off',
        textSpeed: 'instant', textSize: 'normal', cameraDistance: 'normal',
      }));
    } catch (e) { /* noop */ }
  });
  console.log('  [boot] goto title');
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 180000 });
  {
    const t0 = Date.now();
    let lastLog = 0;
    for (;;) {
      const st = await ev(() => ({
        ok: typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded(),
        progress: typeof window.getGameScriptLoadProgress === 'function' ? window.getGameScriptLoadProgress() : null,
        err: typeof window.getGameScriptLoadError === 'function' ? String(window.getGameScriptLoadError() || '') : '',
      })).catch((e) => ({ ok: false, progress: null, err: String(e).slice(0, 100) }));
      if (st.ok) break;
      if (Date.now() - lastLog > 30000) {
        lastLog = Date.now();
        console.log('  [boot] load-progress ' + JSON.stringify(st));
      }
      if (Date.now() - t0 > 1500000) throw new Error('後読みスクリプトがそろわない: ' + JSON.stringify(st));
      await sleep(1000);
    }
  }
  console.log('  [boot] fully loaded');
  {
    const t0 = Date.now();
    let lastLog = 0;
    for (;;) {
      const st = await ev(() => {
        const b = document.getElementById('btn-title-new');
        const r = b?.getBoundingClientRect();
        return {
          ready: !!b && !!r && r.width > 0 && r.height > 0 && getComputedStyle(b).display !== 'none' && getComputedStyle(b).visibility !== 'hidden',
          hasBtn: !!b, w: r ? Math.round(r.width) : -1,
          titleShown: typeof window.titleScreenShown !== 'undefined' ? window.titleScreenShown : null,
          tapStart: !!document.querySelector('.title-tap-start, #title-tap-start'),
        };
      }).catch((e) => ({ ready: false, err: String(e).slice(0, 120) }));
      if (st.ready) break;
      if (Date.now() - lastLog > 15000) {
        lastLog = Date.now();
        console.log('  [boot] title-wait ' + JSON.stringify(st));
        await Promise.race([page.screenshot({ path: path.join(OUT, 'title-wait.png') }), sleep(10000)]).catch(() => {});
      }
      if (Date.now() - t0 > 600000) throw new Error('#btn-title-new が出ない: ' + JSON.stringify(st));
      await Promise.race([page.mouse.click(VW / 2, VH / 2), sleep(5000)]).catch(() => {});
      await sleep(700);
    }
  }
  console.log('  [boot] title menu ready, click new');
  await ev(() => document.getElementById('btn-title-new').click()).catch((e) => console.log('  [boot] title click ev: ' + String(e).slice(0, 80)));
  console.log('  [boot] title clicked');
  for (let i = 0; i < 720; i++) {
    const st = await ev(() => {
      const start = document.getElementById('btn-appearance-start');
      const rect = start?.getBoundingClientRect();
      return {
        confirm: window.confirmDialogOpen === true,
        startReady: !!start && !!rect && rect.width > 0 && rect.height > 0 && getComputedStyle(start).display !== 'none',
      };
    }).catch(() => ({ confirm: false, startReady: false }));
    if (i % 10 === 0) {
      console.log('  [boot] appearance-wait ' + JSON.stringify(st));
      await Promise.race([page.screenshot({ path: path.join(OUT, 'appearance-wait.png') }), sleep(10000)]).catch(() => {});
    }
    if (st.startReady) break;
    if (st.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
    await sleep(500);
  }
  console.log('  [boot] appearance ready, click start');
  await ev(() => document.getElementById('btn-appearance-start').click()).catch((e) => console.log('  [boot] appearance click ev: ' + String(e).slice(0, 80)));
  console.log('  [boot] appearance clicked');
  const t0 = Date.now();
  let lastIslandLog = 0;
  for (;;) {
    if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
    const s = await ev(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    })).catch(() => ({ cut: true, dlg: false, island: false, overlay: false }));
    if (Date.now() - lastIslandLog > 20000) {
      lastIslandLog = Date.now();
      console.log('  [boot] island-wait ' + JSON.stringify(s));
      await Promise.race([page.screenshot({ path: path.join(OUT, 'island-wait.png') }), sleep(10000)]).catch(() => {});
    }
    if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(120); continue; }
    if (!s.cut && s.island && s.overlay) break;
    await sleep(400);
  }
  await sleep(900);
  await closeLoginBonusIfOpen();
  await evRetry(() => {
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.seenTakeoBattlePractice = true;
    storyFlags.seenTakeoFirstBattleAdvice = true;
    storyFlags.seenNutritionTutorial = true;
    storyFlags.seenTakeoAdviceAllOut = true;
    if (typeof window.recruitTakeoPermanently === 'function') window.recruitTakeoPermanently();
  });
  await sleep(600);
  await closeLoginBonusIfOpen();
}

async function waitCommandReady(timeoutMs = 300000) {
  const t0 = Date.now();
  for (;;) {
    const s = await ev(() => {
      const b = document.getElementById('btn-normal-atk');
      return {
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        inBattle: typeof battleState !== 'undefined' && !!battleState,
        enemies: (typeof battleState !== 'undefined' && battleState) ? battleState.enemies.length : 0,
        ready: !!b && b.offsetParent !== null && !b.disabled,
        practice: typeof battleTutorialPracticeActive !== 'undefined' ? battleTutorialPracticeActive : null,
      };
    }).catch(() => ({ dlg: false, inBattle: false, enemies: 0, ready: false, practice: null }));
    if (s.inBattle && s.ready) return s;
    if (Date.now() - t0 > timeoutMs) throw new Error('コマンド選択にならない: ' + JSON.stringify(s));
    if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {}); await sleep(150); continue; }
    if (s.practice) {
      await ev(() => {
        for (const sel of ['#btn-normal-atk', '#btn-skill', '#btn-item', '#btn-defend']) {
          const b = document.querySelector(sel);
          if (b && !b.disabled && b.offsetParent !== null) { b.click(); return; }
        }
      }).catch(() => {});
      await sleep(800);
      continue;
    }
    await sleep(500);
  }
}

async function startBattleWithGroup(minEnemies) {
  for (let attempt = 0; attempt < 10; attempt++) {
    await evRetry(() => {
      if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
      reloadCurrentStage(1);
    });
    await sleep(2000);
    await evRetry(() => {
      spawnEnemy(player.position.x + 2.5, player.position.z, [0, 1, 2, 3, 4]);
      const seed = enemies.find(x => x.alive);
      seed.eventGroupSize = 3;
      startBattle(seed);
    });
    const s = await waitCommandReady();
    if (s.enemies >= minEnemies) return s.enemies;
    await evRetry(() => { const b = document.getElementById('btn-run'); if (b && !b.disabled) b.click(); }).catch(() => {});
    const t0 = Date.now();
    for (;;) {
      const done = await ev(() => typeof battleState === 'undefined' || !battleState).catch(() => false);
      if (done) break;
      if (Date.now() - t0 > 60000) {
        await evRetry(() => { if (battleState) battleState.enemies.forEach(e => { e.hp = 0; }); }).catch(() => {});
        await sleep(3000);
        break;
      }
      await sleep(500);
    }
    await sleep(1500);
  }
  throw new Error('敵3体以上の戦闘を作れない');
}

/* ポップアップと敵HPの推移を100ms間隔で記録する */
async function startRecorder() {
  await evRetry(() => {
    window.__kbLog = [];
    window.__kbT0 = performance.now();
    if (window.__kbTimer) clearInterval(window.__kbTimer);
    window.__kbTimer = setInterval(() => {
      const pops = [...document.querySelectorAll('#damage-popup-container .damage-popup')].map((el) => ({
        text: el.textContent, cls: el.className,
        opacity: Number(getComputedStyle(el).opacity),
      }));
      const enemies = (typeof battleState !== 'undefined' && battleState)
        ? battleState.enemies.map((e) => ({ name: e.type.name, hp: e.hp, handled: !!e.defeatHandled }))
        : [];
      window.__kbLog.push({ t: Math.round(performance.now() - window.__kbT0), pops, enemies, inBattle: !!battleState });
    }, 100);
  });
}
async function shot(name) {
  const ok = await Promise.race([
    page.screenshot({ path: path.join(OUT, name), timeout: 180000 }).then(() => true).catch((e) => { console.log('  [shot] ' + name + ' failed: ' + String(e).slice(0, 100)); return false; }),
    sleep(200000).then(() => false),
  ]);
  console.log('  [shot] ' + name + ' ' + (ok ? 'ok' : 'timeout'));
  return ok;
}
async function stopRecorder() {
  return evRetry(() => {
    if (window.__kbTimer) clearInterval(window.__kbTimer);
    return window.__kbLog || [];
  });
}

try {
  await bootToIsland();
  const nEnemies = await startBattleWithGroup(3);
  record('battle-group', nEnemies >= 3, `敵${nEnemies}体の戦闘を開始`);

  /* ---- シナリオ1: 連携攻撃の乱舞途中で倒す ---- */
  await evRetry(() => {
    battleState.enemies.forEach((e, i) => { e.hp = i === 0 ? 20 : 99999; e.maxHp = i === 0 ? 20 : 99999; });
    const fighters = (typeof getPartyFighters === 'function') ? getPartyFighters() : [];
    fighters.forEach(f => { f.atk = 60; f.hp = f.maxHp = 9999; });
    if (typeof addNutrient === 'function') addNutrient('protein');
    battleState.targetIdx = 0;
    battleState.isLockedOn = true;
    if (typeof updateHpBar === 'function') updateHpBar();
    if (typeof updateAllyHpList === 'function') updateAllyHpList();
    if (typeof updateNutritionBattleUI === 'function') updateNutritionBattleUI();
  });
  await sleep(500);
  const targetName = await evRetry(() => battleState.enemies[0].type.name);
  await startRecorder();
  await evRetry(() => { const b = document.querySelector('.nutrition-all-out-trigger'); if (b) b.click(); });
  // 状態駆動でフレームを撮る(低fpsでも瞬間を外さない)
  {
    const t0 = Date.now();
    let shotStrike = false, shotGather = false, shotDefeat = false, hp0At = 0, burst = 0;
    for (;;) {
      const st = await ev(() => ({
        done: !window.isAllOutAttackInProgress,
        hp0: !!(typeof battleState !== 'undefined' && battleState && battleState.enemies.some((e) => e.hp <= 0)),
        count: (typeof battleState !== 'undefined' && battleState) ? battleState.enemies.length : 0,
        inBattle: !!battleState,
      })).catch(() => ({ done: false, hp0: false, count: 3, inBattle: true }));
      if (st.hp0 && !shotStrike) { shotStrike = true; hp0At = Date.now(); await shot('coop-1-killing-strike.png'); }
      if (st.hp0 && burst < 14) { burst++; await shot(`coop-burst-${String(burst).padStart(2, '0')}.png`); }
      if (st.hp0 && shotStrike && !shotGather && Date.now() - hp0At > 8000 && st.count >= 3) { shotGather = true; await shot('coop-2-gather-after-kill.png'); }
      if (st.count < 3 && !shotDefeat) { shotDefeat = true; await shot('coop-3-defeat-moment.png'); }
      if (st.done && shotDefeat) break;
      if (st.done && !st.inBattle) break;
      if (Date.now() - t0 > 900000) throw new Error('連携攻撃が終わらない');
      await sleep(400);
    }
    await shot('coop-4-after-defeat.png');
  }
  await sleep(600);
  const coopLog = await stopRecorder();
  await writeFile(path.join(OUT, 'coop-log.json'), JSON.stringify(coopLog, null, 1));
  // 撃破の瞬間(敵数が減った最初のサンプル。同名の敵が複数いても数で判定する)
  const initialCount = coopLog.length > 0 ? coopLog[0].enemies.length : 3;
  const defeatIdx = coopLog.findIndex((s) => s.enemies.length < initialCount);
  const defeatSample = defeatIdx >= 0 ? coopLog[defeatIdx] : null;
  const killSample = coopLog.find((s) => s.enemies.some((e) => e.hp <= 0));
  record('coop-killing-blow-happened', !!killSample, killSample ? `HP0になった時刻 t=${killSample.t}ms` : 'HP0のサンプルが無い');
  record('coop-defeat-happened', !!defeatSample, defeatSample ? `撃破処理の時刻 t=${defeatSample.t}ms` : '撃破サンプルが無い');
  if (defeatSample) {
    const near = coopLog.slice(Math.max(0, defeatIdx - 5), defeatIdx + 6);
    const visibleKb = near.flatMap((s) => s.pops).filter((p) => p.opacity >= 0.5 && /^\d+$/.test(p.text.trim()));
    const kbClass = near.flatMap((s) => s.pops).filter((p) => p.cls.includes('killing-blow'));
    if (PHASE === 'after') {
      record('coop-killing-number-readable-at-defeat', visibleKb.length > 0 && kbClass.length > 0,
        `撃破前後±500msで読める数字: ${visibleKb.map(p => p.text).join(',') || 'なし'} / killing-blowクラス: ${kbClass.length}件`);
    } else {
      record('coop-killing-number-gone-at-defeat(before)', visibleKb.length === 0,
        `撃破前後±500msで読める数字: ${visibleKb.map(p => p.text).join(',') || 'なし'}`);
    }
  }

  /* ---- シナリオ2: 通常攻撃のとどめ ---- */
  await waitCommandReady(240000);
  await evRetry(() => {
    battleState.enemies.forEach((e, i) => { e.hp = i === 0 ? 10 : 99999; e.maxHp = i === 0 ? 10 : 99999; });
    const fighters = (typeof getPartyFighters === 'function') ? getPartyFighters() : [];
    fighters.forEach(f => { f.atk = 60; f.hp = f.maxHp = 9999; });
    battleState.targetIdx = 0;
    battleState.isLockedOn = true;
    if (typeof updateHpBar === 'function') updateHpBar();
    if (typeof updateAllyHpList === 'function') updateAllyHpList();
  });
  await sleep(400);
  const countBeforeNormal = await evRetry(() => battleState.enemies.length);
  await startRecorder();
  // 全員の通常攻撃を選んでラウンドを実行する
  {
    const t0 = Date.now();
    let normalBurst = 0;
    for (;;) {
      const s = await ev(() => {
        const b = document.getElementById('btn-normal-atk');
        const targetAlive = !!(typeof battleState !== 'undefined' && battleState && battleState.enemies.some((e) => e.hp > 0));
        const pops = [...document.querySelectorAll('#damage-popup-container .damage-popup')].map((el) => el.textContent);
        return { ready: !!b && b.offsetParent !== null && !b.disabled, targetAlive, inBattle: !!battleState, pops };
      }).catch(() => ({ ready: false, targetAlive: true, inBattle: true, pops: [] }));
      if (!s.inBattle) break;
      if (s.pops && s.pops.some((t) => /^\d+$/.test(t.trim())) && normalBurst < 10) { normalBurst++; await shot(`normal-burst-${String(normalBurst).padStart(2, '0')}.png`); }
      const killed = await ev((n) => !(typeof battleState !== 'undefined' && battleState && battleState.enemies.length >= n), countBeforeNormal).catch(() => false);
      if (killed) break;
      if (s.ready) await ev(() => document.getElementById('btn-normal-atk')?.click()).catch(() => {});
      if (Date.now() - t0 > 900000) throw new Error('通常攻撃で倒せない');
      await sleep(400);
    }
  }
  // とどめの直後と1.6秒後のフレームを撮る(記録は継続中)
  await shot('normal-1-after-kill.png');
  await sleep(1600);
  await shot('normal-2-plus1600ms.png');
  const normalLog = await stopRecorder();
  await writeFile(path.join(OUT, 'normal-log.json'), JSON.stringify(normalLog, null, 1));
  const hitIdx = normalLog.findIndex((s, i) => i > 0 && s.enemies.length < normalLog[i - 1].enemies.length && s.pops.some((p) => /^\d+$/.test(p.text.trim())));
  const hitSample = hitIdx >= 0 ? normalLog[hitIdx] : null;
  record('normal-killing-blow-happened', !!hitSample, hitSample ? `数字が出た時刻 t=${hitSample.t}ms` : '数字のサンプルが無い');
  if (hitSample) {
    const at1500 = normalLog.find((s) => s.t >= hitSample.t + 1500);
    const pops1500 = at1500 ? at1500.pops.filter((p) => /^\d+$/.test(p.text.trim())) : [];
    const kb1500 = pops1500.filter((p) => p.cls.includes('killing-blow') && p.opacity >= 0.5);
    if (PHASE === 'after') {
      record('normal-killing-number-readable-at-1500ms', kb1500.length > 0,
        `着弾+1500msの数字: ${pops1500.map(p => `${p.text}(opacity ${p.opacity.toFixed(2)})`).join(',') || 'なし'}`);
    } else {
      record('normal-killing-number-gone-at-1500ms(before)', pops1500.length === 0,
        `着弾+1500msの数字: ${pops1500.map(p => `${p.text}(opacity ${p.opacity.toFixed(2)})`).join(',') || 'なし'}`);
    }
  }
} catch (e) {
  record('fatal', false, e && e.message ? e.message : String(e));
  await page.screenshot({ path: path.join(OUT, 'fatal.png') }).catch(() => {});
} finally {
  await writeFile(path.join(OUT, 'results.json'), JSON.stringify({ phase: PHASE, results }, null, 1));
  await browser.close().catch(() => {});
  server.close();
}
const failed = results.filter(r => !r.ok);
console.log(`\n${PHASE}: ${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length > 0 ? 1 : 0);
