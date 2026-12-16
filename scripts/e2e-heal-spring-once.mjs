// いやしのいずみ: 使ったらその挑戦中は消え、次の挑戦で復活することの確認 (2026/12/16)
// 使い方: npm run build のあと node scripts/e2e-heal-spring-once.mjs
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.env.EVIDENCE_DIR || path.join(process.env.HOME, 'workspace', 'heal-spring-evidence');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME_PATH
  || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell`;
// python http.server は単一スレッドでモジュール読み込みが直列化するため node で配信する
const DIST = path.join(root, 'dist');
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
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${server.address().port}/`;
const log = [];
const say = (s) => { console.log(s); log.push(s); };
let failures = 0;
const check = (name, ok, extra = '') => { say(`${ok ? 'PASS' : 'FAIL'}: ${name} ${extra}`); if (!ok) failures++; };

let browser = null;
try {
  for (let i = 0; i < 60; i++) {
    const ok = await fetch(BASE).then((r) => r.status < 500).catch(() => false);
    if (ok) break;
    await sleep(500);
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => say('[pageerror] ' + String(e).slice(0, 300)));
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const waitFor = async (label, fn, timeoutMs = 180000) => {
    const t0 = Date.now();
    for (;;) {
      const v = await ev(fn).catch(() => null);
      if (v) return v;
      if (Date.now() - t0 > timeoutMs) throw new Error('timeout: ' + label);
      await sleep(400);
    }
  };

  await page.goto(BASE, { waitUntil: 'commit', timeout: 240000 });
  say('[ok] ページ遷移');
  // タイトル→見た目選択(名前必須)→島までを状態を見ながら進める
  {
    const t0 = Date.now();
    let lastLog = 0;
    for (;;) {
      if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
      const s = await ev(() => ({
        menuOpen: !!document.getElementById('title-screen')?.classList.contains('title-menu-open'),
        tapShown: (() => { const t = document.getElementById('title-tap-start'); return !!t && getComputedStyle(t).display !== 'none'; })(),
        title: typeof titleScreenOpen !== 'undefined' ? titleScreenOpen : false,
        appearance: !!document.getElementById('appearance-modal')?.classList.contains('show'),
        confirm: window.confirmDialogOpen === true,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        choice: [...document.querySelectorAll('.quiz-option-btn, .dialogue-choice-btn')].some((b) => b.getClientRects().length > 0),
        cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
        island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
        overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      })).catch(() => null);
      if (!s) { await sleep(800); continue; }
      if (Date.now() - lastLog > 30000) { lastLog = Date.now(); say('[waitIsland] ' + JSON.stringify(s)); }
      if (s.appearance) {
        await ev(() => {
          const input = document.getElementById('appearance-name-input');
          if (input && !input.value) { input.value = 'てすと'; input.dispatchEvent(new Event('input', { bubbles: true })); }
          document.getElementById('btn-appearance-start')?.click();
        });
        await sleep(800); continue;
      }
      if (s.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()); await sleep(500); continue; }
      if (!s.menuOpen && s.tapShown && !s.island) { await ev(() => document.getElementById('title-tap-start')?.click()); await sleep(600); continue; }
      if (s.menuOpen && !s.island) { await ev(() => document.getElementById('btn-title-new')?.click()); await sleep(800); continue; }
      if (s.choice) {
        await ev(() => [...document.querySelectorAll('.quiz-option-btn, .dialogue-choice-btn')].find((b) => b.getClientRects().length > 0)?.click());
        await sleep(300); continue;
      }
      if (s.dlg) { await ev(() => window.advanceDialogue?.()); await sleep(200); continue; }
      if (!s.cut && s.island && s.overlay && !s.menuOpen) break;
      await sleep(500);
    }
  }
  await ev(() => {
    document.getElementById('btn-login-bonus-close')?.click();
    document.getElementById('btn-daily-notice-close')?.click();
  });
  say('[ok] 島に到着');

  const enterStage1Floor2 = async () => {
    await ev(() => { closeIslandOverlay(); reloadCurrentStage(1); });
    await sleep(2500);
    await ev(() => { setupStage1Floor2(); });
    await sleep(1500);
    // 導入会話があれば送り切る
    for (let i = 0; i < 60; i++) {
      const s = await ev(() => ({
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        choice: typeof dialogueChoiceOpen !== 'undefined' ? dialogueChoiceOpen : false,
      }));
      if (!s.dlg) break;
      if (s.choice) { await ev(() => document.querySelector('#dialogue-choice-options button')?.click()); await sleep(300); continue; }
      await ev(() => window.advanceDialogue?.());
      await sleep(150);
    }
    await sleep(1000);
  };


  const approachSpring = async (label) => {
    const t0 = Date.now();
    for (;;) {
      const st = await ev(() => {
        const s = healSpots[0];
        if (s) {
          window.__spotPos = [s.mesh.position.x, s.mesh.position.z];
          s.promptAnswered = false;
          window.player.position.set(s.mesh.position.x + 1.3, 0, s.mesh.position.z);
          clearFieldMobsDebug?.(false);
        }
        document.getElementById('btn-login-bonus-close')?.click();
        document.getElementById('btn-daily-notice-close')?.click();
        // 場面を直接作った確認ではメインループの分岐に入らないことがあるため、
        // 実物の発動判定も直接呼ぶ(判定そのものは本番コード)
        if (typeof updateHealSpotTrigger === 'function') updateHealSpotTrigger();
        return {
          confirm: window.confirmDialogOpen === true,
          dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
          spots: healSpots.length,
          player: [window.player.position.x, window.player.position.z],
          battle: !!window.battleState,
        };
      }).catch(() => null);
      if (st && st.confirm) return st;
      if (st && st.dlg) await ev(() => window.advanceDialogue?.()).catch(() => {});
      if (Date.now() - t0 > 240000) throw new Error('timeout: ' + label + ' ' + JSON.stringify(st));
      await sleep(700);
    }
  };

  await enterStage1Floor2();
  const before = await ev(() => ({
    spots: healSpots.length,
    gone: healSpots.map((s) => !!s.gone),
    pos: healSpots.map((s) => [s.mesh.position.x, s.mesh.position.z]),
    obstaclesNear: healSpots.map((s) => obstacles.some((o) => Math.hypot(o.x - s.mesh.position.x, o.z - s.mesh.position.z) < 0.01)),
  }));
  say('[before] ' + JSON.stringify(before));
  check('ステージ1・2階に泉がある', before.spots >= 1 && before.gone.every((g) => !g));

  await approachSpring('回復確認ダイアログ');
  await sleep(800);
  await page.screenshot({ timeout: 120000, path: path.join(OUT, '01-before-use.png') });
  check('近づくと回復確認が出る', true);

  await ev(() => document.getElementById('btn-generic-confirm-yes').click());
  const used = await waitFor('泉が片付く', () => {
    if (typeof updateHealSpots === 'function') updateHealSpots(0.1);
    return healSpots.length === 0 ? { spots: 0 } : false;
  }, 120000);
  say('[used] ' + JSON.stringify(used));
  const after = await ev(() => ({
    spots: healSpots.length,
    obstaclesNear: obstacles.some((o) => Math.hypot(o.x - window.__spotPos[0], o.z - window.__spotPos[1]) < 0.01),
    debug: window.getFieldObjectsDebug().healSpots,
  }));
  say('[after] ' + JSON.stringify(after));
  check('使ったら泉そのものが消える', after.spots === 0 && after.debug.length === 0);
  check('当たり判定も残らない', after.obstaclesNear === false);
  await sleep(1200);
  await page.screenshot({ timeout: 120000, path: path.join(OUT, '02-after-use-gone.png') });

  // 消えた場所に立っても確認・案内は出ない
  await ev(() => { window.player.position.set(window.__spotPos[0], 0, window.__spotPos[1]); });
  await sleep(2500);
  const standing = await ev(() => ({ confirm: window.confirmDialogOpen === true }));
  check('消えた場所に立っても確認は出ない', standing.confirm === false);

  // 次の挑戦(入り直し)で復活する
  await enterStage1Floor2();
  const revived = await ev(() => ({
    spots: healSpots.length,
    gone: healSpots.map((s) => !!s.gone),
    visible: healSpots.map((s) => !!s.mesh.visible),
  }));
  say('[revived] ' + JSON.stringify(revived));
  check('入り直すと泉が復活する', revived.spots >= 1 && revived.gone.every((g) => !g) && revived.visible.every(Boolean));
  await approachSpring('復活後の回復確認');
  await sleep(800);
  await page.screenshot({ timeout: 120000, path: path.join(OUT, '03-revived.png') });
  check('復活した泉はまた使える(確認が出る)', true);
} catch (e) {
  failures++;
  say('[error] ' + String(e && e.stack || e).slice(0, 800));
} finally {
  fs.writeFileSync(path.join(OUT, 'check-progress.log'), log.join('\n') + '\n');
  if (browser) await browser.close().catch(() => {});
  server.close();
}
say(failures ? `FAILED ${failures}` : 'ALL PASS');
process.exit(failures ? 1 : 0);
