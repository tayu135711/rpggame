// UI重なり2件 (2026/12/07 実機報告) の再現・修正確認
//   1. ステージ選択: 「試練ステージに いどむ」ボタンがステージ説明文に重なる
//   2. 戦闘のとくぎパネル: 下部ボタン列がパネル下端で切れ、ターン表示に重なる
// PC 1280×720 / スマホ横持ち 844×390 / 740×360 で実ブラウザ確認する。
// 使い方: npm run build のあと node scripts/e2e-ui-overlap2-check.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'ui-overlap2');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8981;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
const PROGRESS = path.join(OUT, 'progress.log');
fs.writeFileSync(PROGRESS, '');
function logLine(s) { try { fs.appendFileSync(PROGRESS, s + '\n'); } catch (e) { /* noop */ } console.log(s); }
function check(name, ok, detail) {
  if (ok) { passed++; logLine('  [PASS] ' + name); }
  else { failed++; logLine('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

let browser = null;
try {
  {
    const probe = () => new Promise((resolve) => {
      const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
      req.on('error', () => resolve(false));
      req.setTimeout(3000, () => { req.destroy(); resolve(false); });
    });
    const t0 = Date.now();
    for (;;) {
      if (await probe()) break;
      if (Date.now() - t0 > 60000) throw new Error('配信サーバーが起動しない');
      await sleep(500);
    }
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  const ev = (fn, arg) => Promise.race([
    page.evaluate(fn, arg).catch((e) => { console.log('[eval-error] ' + String(e).slice(0, 200)); return null; }),
    sleep(60000).then(() => null),
  ]);
  const shot = async (name) => {
    try { await page.screenshot({ path: path.join(OUT, name + '.png'), timeout: 120000, animations: 'disabled' }); }
    catch (e) { console.log('  [shot-skip] ' + name + ': ' + String(e).slice(0, 120)); }
  };

  // ---- 起動して島まで (e2e-allout-scope-ui と同じ実績手順) ----
  await page.route('**/sw.js', (r) => r.abort()).catch(() => {});
  await page.route('**/*.mp3', (r) => r.abort()).catch(() => {});
  await page.route('**/*.{png,jpg,jpeg,webp}', (r) => r.abort()).catch(() => {});
  await page.addInitScript(() => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 30,
        showFps: false, shake: 'off', flash: 'off', hitStop: 'off', cinema: 'off',
        textSpeed: 'instant', textSize: 'normal', cameraDistance: 'normal',
      }));
    } catch (e) { /* noop */ }
  });
  await page.goto(BASE + 'index.html', { waitUntil: 'domcontentloaded', timeout: 180000 });
  {
    const t0 = Date.now();
    for (;;) {
      const ok = await ev(() => typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded());
      if (ok) break;
      if (Date.now() - t0 > 600000) throw new Error('後読みスクリプトがそろわない');
      await sleep(1000);
    }
  }
  {
    const t0 = Date.now();
    for (;;) {
      const st = await ev(() => {
        const b = document.getElementById('btn-title-new');
        const r = b?.getBoundingClientRect();
        return { ready: !!b && !!r && r.width > 0 && r.height > 0 && getComputedStyle(b).display !== 'none' };
      });
      if (st?.ready) break;
      if (Date.now() - t0 > 300000) throw new Error('#btn-title-new が出ない');
      await page.mouse.click(640, 360).catch(() => {});
      await sleep(700);
    }
  }
  await ev(() => document.getElementById('btn-title-new').click());
  for (let i = 0; i < 720; i++) {
    const st = await ev(() => {
      const start = document.getElementById('btn-appearance-start');
      const rect = start?.getBoundingClientRect();
      return {
        confirm: window.confirmDialogOpen === true,
        startReady: !!start && !!rect && rect.width > 0 && rect.height > 0 && getComputedStyle(start).display !== 'none',
      };
    });
    if (st?.startReady) break;
    if (st?.confirm) await ev(() => document.getElementById('btn-generic-confirm-yes')?.click());
    await sleep(500);
  }
  await ev(() => document.getElementById('btn-appearance-start').click());
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
      const s = await ev(() => ({
        cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
        overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      }));
      if (s?.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(120); continue; }
      if (s && !s.cut && s.island && s.overlay) break;
      await sleep(400);
    }
  }
  await sleep(900);
  for (let i = 0; i < 12; i++) {
    const target = await ev(() => {
      const visible = (id) => {
        const m = document.getElementById(id);
        return !!m && (m.classList.contains('show') || getComputedStyle(m).display !== 'none');
      };
      if (visible('login-bonus-modal')) return 'btn-login-bonus-close';
      if (visible('daily-notice-modal')) return 'btn-daily-notice-ok';
      return null;
    });
    if (!target) break;
    await ev((id) => document.getElementById(id)?.click(), target);
    await sleep(600);
  }
  await ev(() => {
    storyFlags.seenTakeoIslandTutorial = true;
    storyFlags.metTakeo = true;
    storyFlags.drawnFirstAlly = true;
    storyFlags.seenTakeoBattlePractice = true;
    storyFlags.seenTakeoFirstBattleAdvice = true;
    storyFlags.seenNutritionTutorial = true;
    storyFlags.seenTakeoAdviceAllOut = true;
    if (typeof window.recruitTakeoPermanently === 'function') window.recruitTakeoPermanently();
    // 試練ステージへの近道ボタンを出す条件 (ステージ10解放) を満たす
    const st10 = STAGES.find((s) => s.no === 10);
    if (st10) st10.unlocked = true;
    // 説明文が長いステージも選べるよう全ステージ解放しておく
    STAGES.forEach((s) => { s.unlocked = true; });
  });
  await sleep(600);
  logLine('[boot] island ready');

  const rectOf = (sel) => ev((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
  }, sel);
  const overlap = (a, b) => {
    if (!a || !b) return null;
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return { w: Math.round(w), h: Math.round(h), area: Math.round(Math.max(0, w) * Math.max(0, h)) };
  };

  async function checkStageSelect(vp) {
    logLine(`\n== ステージ選択 ${vp.name} (${vp.width}×${vp.height}) ==`);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await sleep(800);
    await ev(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
    await sleep(1200);
    // 説明文が最も長いステージを選んで測る
    const picked = await ev(() => {
      const items = [...document.querySelectorAll('.stage-list-item')];
      let best = null;
      for (const it of items) {
        it.click();
        const d = document.getElementById('stage-detail-desc');
        const len = d ? d.textContent.length : 0;
        if (!best || len > best.len) best = { len, name: (document.getElementById('stage-detail-name')?.textContent || '').slice(0, 20) };
      }
      return best;
    });
    await sleep(600);
    const btn = await rectOf('#btn-open-ex-stage-select');
    const desc = await rectOf('#stage-detail-desc');
    const body = await rectOf('#stage-preview-body');
    const footer = await rectOf('#stage-preview-footer');
    const btnVisible = await ev(() => {
      const b = document.getElementById('btn-open-ex-stage-select');
      return !!b && getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().height > 0;
    });
    logLine('  picked=' + JSON.stringify(picked) + ' btn=' + JSON.stringify(btn) + ' desc=' + JSON.stringify(desc));
    check(`${vp.name} 試練ボタンが表示される`, btnVisible);
    const ovDesc = overlap(btn, desc);
    check(`${vp.name} 試練ボタンが説明文に重ならない`, ovDesc && ovDesc.area === 0, JSON.stringify(ovDesc));
    const ovBody = overlap(btn, body);
    check(`${vp.name} 試練ボタンが本文エリアに重ならない`, ovBody && ovBody.area === 0, JSON.stringify(ovBody));
    check(`${vp.name} 試練ボタンが画面内にある`, btn && btn.top >= 0 && btn.bottom <= vp.height && btn.left >= 0 && btn.right <= vp.width, JSON.stringify(btn));
    check(`${vp.name} 試練ボタンのタップ領域が44px以上`, btn && btn.h >= 44, JSON.stringify(btn));
    const inFooter = await ev(() => {
      const b = document.getElementById('btn-open-ex-stage-select');
      const f = document.getElementById('stage-preview-footer');
      return !!b && !!f && f.contains(b);
    });
    check(`${vp.name} 試練ボタンが下部アクションバー内にある`, inFooter);
    await shot(`${vp.name}-stage-select`);
    await ev(() => document.getElementById('btn-stage-select-exit')?.click());
    await sleep(800);
  }

  async function startBattle() {
    await ev(() => {
      if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
      reloadCurrentStage(1);
    });
    await sleep(2000);
    await ev(() => {
      spawnEnemy(player.position.x + 2.5, player.position.z, [0, 1, 2, 3, 4]);
      const seed = enemies.find((x) => x.alive);
      seed.eventGroupSize = 3;
      startBattle(seed);
    });
    const t0 = Date.now();
    for (;;) {
      const s = await ev(() => {
        const b = document.getElementById('btn-normal-atk');
        return {
          dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
          inBattle: typeof battleState !== 'undefined' && !!battleState,
          ready: !!b && b.offsetParent !== null && !b.disabled,
          practice: typeof battleTutorialPracticeActive !== 'undefined' ? battleTutorialPracticeActive : null,
        };
      });
      if (s?.inBattle && s?.ready) return;
      if (Date.now() - t0 > 300000) throw new Error('コマンド選択にならない: ' + JSON.stringify(s));
      if (s?.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
      if (s?.practice) {
        await ev(() => {
          for (const sel of ['#btn-normal-atk', '#btn-skill', '#btn-item', '#btn-defend']) {
            const b = document.querySelector(sel);
            if (b && !b.disabled && b.offsetParent !== null) { b.click(); return; }
          }
        });
        await sleep(800);
        continue;
      }
      await sleep(500);
    }
  }

  async function checkSkillPanel(vp) {
    logLine(`\n== とくぎパネル ${vp.name} (${vp.width}×${vp.height}) ==`);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await sleep(800);
    // 技が2つある仲間 (ボス級) のパネルを実描画経路で再現する:
    // 第2の技を返し、説明文の長い技にする
    await ev(() => {
      window.getFighterSecondSkillInfo = () => ({
        id: 'e2e-second', name: 'あんこスプラッシュ', mpCost: 12,
        desc: 'あんこを まとめて ぶつけて てき全体に ダメージを あたえる。',
      });
      if (!window.__origGetFighterSkillInfo) window.__origGetFighterSkillInfo = getFighterSkillInfo;
      window.getFighterSkillInfo = (f) => ({
        id: 'e2e-primary', name: 'あんこバースト', mpCost: 18, role: 'attack',
        desc: 'あんこの 力で てき1体に 大きな ダメージを あたえる とくぎ。あまさで 力を ためてから 一気に 放つので、ためている あいだは ぼうぎょが 下がる。つかった ターンも 数えるよ。',
      });
    });
    await ev(() => document.getElementById('btn-skill')?.click());
    await sleep(900);
    const panel = await rectOf('#skill-panel');
    const buttons = await rectOf('#skill-panel-buttons');
    const useBtn = await rectOf('#btn-skill-use');
    const status = await rectOf('#battle-action-status');
    const info = await ev(() => {
      const p = document.getElementById('skill-panel');
      const b = document.getElementById('skill-panel-buttons');
      if (!p || !b) return null;
      const pr = p.getBoundingClientRect();
      const br = b.getBoundingClientRect();
      return {
        display: getComputedStyle(p).display,
        buttonsInsidePanel: br.top >= pr.top && br.bottom <= pr.bottom + 1,
        buttonsFullyVisibleNoScroll: br.bottom <= pr.bottom + 1 && p.scrollTop === 0,
        scrollH: p.scrollHeight, clientH: p.clientHeight,
        listVisible: (() => { const l = document.getElementById('skill-panel-list'); return !!l && getComputedStyle(l).display !== 'none' && l.children.length === 2; })(),
      };
    });
    logLine('  panel=' + JSON.stringify(panel) + ' buttons=' + JSON.stringify(buttons) + ' status=' + JSON.stringify(status) + ' info=' + JSON.stringify(info));
    check(`${vp.name} 技2つの選択リストが出る`, info?.listVisible);
    check(`${vp.name} パネルが画面内に収まる`, panel && panel.top >= 0 && panel.bottom <= vp.height && panel.left >= 0 && panel.right <= vp.width, JSON.stringify(panel));
    check(`${vp.name} ボタン列がパネル内に全部見える`, info?.buttonsInsidePanel && info?.buttonsFullyVisibleNoScroll, JSON.stringify(info));
    const ovStatus = overlap(panel, status);
    check(`${vp.name} パネルがターン表示に重ならない`, ovStatus && ovStatus.area === 0, JSON.stringify(ovStatus));
    check(`${vp.name} つかうボタンのタップ領域が44px以上`, useBtn && useBtn.h >= 44, JSON.stringify(useBtn));
    await shot(`${vp.name}-skill-panel`);
    await ev(() => document.getElementById('btn-skill-close')?.click());
    await sleep(500);
  }

  const VPS = [
    { name: 'pc1280', width: 1280, height: 720 },
    { name: 'phone844', width: 844, height: 390 },
    { name: 'phone740', width: 740, height: 360 },
  ];
  for (const vp of VPS) await checkStageSelect(vp);

  await startBattle();
  logLine('[battle] command ready');
  for (const vp of VPS) await checkSkillPanel(vp);
} catch (e) {
  logLine('[fatal] ' + String(e && e.stack || e).slice(0, 600));
  failed++;
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
  logLine(`\n結果: PASS ${passed} / FAIL ${failed}`);
  process.exit(failed > 0 ? 1 : 0);
}
