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
const PORT = 8991;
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
      if (Date.now() - t0 > 240000) throw new Error('配信サーバーが起動しない');
      await sleep(500);
    }
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    timeout: 900000,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=1', '--mute-audio'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) console.log('[navigated] ' + f.url()); });
  page.on('crash', () => console.log('[page-crash]'));
  const ev = (fn, arg) => Promise.race([
    page.evaluate(fn, arg).catch((e) => { console.log('[eval-error] ' + String(e).slice(0, 200)); return null; }),
    sleep(90000).then(() => null),
  ]);
  // 重い処理 (画面を開く等) 用: 長い上限で1回だけ待つ。
  // 短い上限で繰り返し呼ぶと、ページ側で実行中の処理の後ろに積み上がって詰まる。
  const evLong = (fn, arg, ms = 600000) => Promise.race([
    page.evaluate(fn, arg).catch((e) => { console.log('[eval-error] ' + String(e).slice(0, 200)); return null; }),
    sleep(ms).then(() => null),
  ]);
  const shot = async (name) => {
    try { await page.screenshot({ path: path.join(OUT, name + '.png'), timeout: 120000, animations: 'disabled' }); }
    catch (e) { console.log('  [shot-skip] ' + name + ': ' + String(e).slice(0, 120)); }
  };

  // ---- 起動して島まで ----
  // 高負荷環境では「はじめから」→見た目選択→オープニングの起動が時間切れになるため、
  // 検証用セーブ (scripts/e2e-seed-save.json。全ステージ解放・チュートリアル済み) を
  // localStorage へ入れて「つづきから」で島へ入る。
  await page.route('**/sw.js', (r) => r.abort()).catch(() => {});
  // SW の controllerchange で起きる自動リロードを止める (src/main.ts の更新検知)
  await page.addInitScript(() => { try { sessionStorage.setItem('app-update-reloaded', '1'); } catch (e) { /* noop */ } });
  await page.route('**/*.mp3', (r) => r.abort()).catch(() => {});
  await page.route('**/*.{png,jpg,jpeg,webp}', (r) => r.abort()).catch(() => {});
  const seedSave = fs.readFileSync(path.join(root, 'scripts', 'e2e-seed-save.json'), 'utf8');
  await page.addInitScript((save) => {
    try {
      localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
        renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 15,
        showFps: false, shake: 'off', flash: 'off', hitStop: 'off', cinema: 'off',
        textSpeed: 'instant', textSize: 'normal', cameraDistance: 'normal',
      }));
      localStorage.setItem('capture_rpg_save_v1', save);
      localStorage.setItem('capture_rpg_save_v1_savedAt', String(Date.now()));
    } catch (e) { /* noop */ }
  }, seedSave);
  await page.goto(BASE + 'index.html', { waitUntil: 'commit', timeout: 300000 });
  logLine('[boot] goto done');
  {
    const t0 = Date.now();
    let lastLog = 0;
    for (;;) {
      const st = await ev(() => {
        const p = typeof window.getGameScriptLoadProgress === 'function' ? window.getGameScriptLoadProgress() : null;
        return {
          ok: typeof window.isGameFullyLoaded !== 'function' || window.isGameFullyLoaded(),
          percent: p ? p.percent : null,
          settled: p ? p.settledCount : null,
          total: p ? p.totalCount : null,
        };
      });
      if (st?.ok) break;
      const el = Date.now() - t0;
      if (el - lastLog > 60000) { lastLog = el; logLine('[boot] waiting scripts ' + Math.round(el / 1000) + 's progress=' + JSON.stringify(st)); }
      if (el > 1800000) throw new Error('後読みスクリプトがそろわない');
      await sleep(1000);
    }
  }
  logLine('[boot] scripts ready');

  // ---- 島へ入る手順 (再読み込みが起きたときの復旧にも使う) ----
  async function waitTitleContinue() {
    const t0 = Date.now();
    let lastLog = 0;
    for (;;) {
      const st = await ev(() => {
        const b = document.getElementById('btn-title-continue');
        const r = b?.getBoundingClientRect();
        return { ready: !!b && !b.disabled && !!r && r.width > 0 && r.height > 0 && getComputedStyle(b).display !== 'none' };
      });
      if (st?.ready) break;
      const el = Date.now() - t0;
      if (el - lastLog > 60000) { lastLog = el; logLine('[boot] waiting title-continue ' + Math.round(el / 1000) + 's'); }
      if (el > 900000) throw new Error('#btn-title-continue が出ない');
      await page.mouse.click(640, 360).catch(() => {});
      await sleep(700);
    }
  }
  async function waitIslandReady() {
    const t0 = Date.now();
    let lastLog = 0;
    for (;;) {
      const el = Date.now() - t0;
      if (el > 1500000) throw new Error('島で動けるようにならない');
      if (el - lastLog > 60000) { lastLog = el; logLine('[boot] waiting island ' + Math.round(el / 1000) + 's'); }
      const s = await ev(() => ({
        cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        confirm: window.confirmDialogOpen === true,
        island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
        overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
      }));
      if (s?.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()); await sleep(300); continue; }
      if (s?.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(120); continue; }
      if (s && !s.cut && s.island && s.overlay) break;
      await sleep(400);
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
  }
  async function applyTestState() {
    await ev(() => {
      storyFlags.seenTakeoIslandTutorial = true;
      storyFlags.metTakeo = true;
      storyFlags.drawnFirstAlly = true;
      storyFlags.seenTakeoBattlePractice = true;
      storyFlags.seenTakeoFirstBattleAdvice = true;
      storyFlags.seenNutritionTutorial = true;
      storyFlags.seenTakeoAdviceAllOut = true;
      // 島チュートリアルツアーが進行中だと openStageSelectScreen が
      // guardTutorialPortDeparture で止まるため、ツアーを終了状態にする
      try { islandTutorialWaypoints = null; } catch (e) { /* noop */ }
      try { islandTutorialAwaitingDialogue = false; } catch (e) { /* noop */ }
      try { islandTutorialStepIndex = -1; } catch (e) { /* noop */ }
      if (typeof refreshIslandTutorialGuide === 'function') refreshIslandTutorialGuide();
      // 代入が効かない環境向けに、判定関数自体も「出発可」に倒す (テスト専用)
      window.isIslandTutorialReadyToDepart = () => true;
      // 試練ボタンはステージ10解放時に出る。セーブ読込で解放状態が組み直される
      // 場合に備え、全ステージ解放＋クリア記録＋発見済みにそろえる (テスト専用)
      if (typeof STAGES !== 'undefined') STAGES.forEach((s) => { s.unlocked = true; });
      if (typeof openedChestIds !== 'undefined') {
        for (let n = 1; n <= 17; n++) openedChestIds.add('stage-cleared:' + n);
      }
      window.isSailDiscoveryBlocked = () => false;
      if (typeof window.recruitTakeoPermanently === 'function') window.recruitTakeoPermanently();
    });
    await sleep(600);
  }
  async function enterFromTitle() {
    await waitTitleContinue();
    logLine('[boot] title continue ready');
    await ev(() => document.getElementById('btn-title-continue').click());
    await waitIslandReady();
    await applyTestState();
  }
  // ページ再読み込み (SW更新・レンダラ再起動) が起きていたら島まで入り直す
  async function recoverIfReloaded() {
    const st = await ev(() => {
      const scr = document.getElementById('stage-select-screen');
      return {
        stageOpen: !!scr && scr.style.display === 'block',
        island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
        // タイトル画面のボタンは島でもDOM上に残るため、bodyのクラスで判定する
        title: document.body.classList.contains('title-screen-active'),
      };
    });
    if (st?.stageOpen) return false;
    if (st?.title || !st?.island) {
      logLine('  [recover] 再読み込みを検知。島へ入り直す state=' + JSON.stringify(st));
      await enterFromTitle();
      return true;
    }
    await applyTestState();
    return true;
  }
  await enterFromTitle();
  logLine('[boot] island ready');

  const rectOf = async (sel) => {
    for (let i = 0; i < 3; i++) {
      const r = await ev((s) => {
        const el = document.querySelector(s);
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { top: b.top, left: b.left, right: b.right, bottom: b.bottom, w: b.width, h: b.height };
      }, sel);
      if (r) return r;
      await sleep(1500);
    }
    return null;
  };
  // 3D描画 (swiftshader) が測定用 evaluate を圧迫するため、測定中は描画ループを止める。
  // レイアウト計測とスクリーンショットには影響しない (pc-wide-ui の実績手順)。
  const freezeRaf = () => ev(() => {
    if (!window.__origRaf) window.__origRaf = window.requestAnimationFrame;
    window.requestAnimationFrame = () => 0;
  });
  const unfreezeRaf = () => ev(() => {
    if (window.__origRaf) window.requestAnimationFrame = window.__origRaf;
  });
  const overlap = (a, b) => {
    if (!a || !b) return null;
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return { w: Math.round(w), h: Math.round(h), area: Math.round(Math.max(0, w) * Math.max(0, h)) };
  };

  async function checkStageSelect(vp) {
    logLine(`\n== ステージ選択 ${vp.name} (${vp.width}×${vp.height}) ==`);
    await Promise.race([
      page.setViewportSize({ width: vp.width, height: vp.height }).catch(() => {}),
      sleep(30000),
    ]);
    logLine('  [step] viewport set');
    await sleep(800);
    await recoverIfReloaded();
    let m = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      m = await openAndMeasureStageSelect();
      if (m?.picked && m?.btn && m.btn.h > 0) break;
      logLine('  [retry] 測定が空のため復旧して測り直す attempt=' + attempt);
      await recoverIfReloaded();
    }
    const { picked, btn, desc, body, btnVisible, inFooter } = m || {};
    logLine('  picked=' + JSON.stringify(picked) + ' btn=' + JSON.stringify(btn) + ' desc=' + JSON.stringify(desc));
    check(`${vp.name} 試練ボタンが表示される`, btnVisible);
    // 説明文は本文のスクロール枠で切り取られるため、見えている範囲で重なりを見る
    const descVisible = desc && body ? {
      top: Math.max(desc.top, body.top), left: Math.max(desc.left, body.left),
      right: Math.min(desc.right, body.right), bottom: Math.min(desc.bottom, body.bottom),
    } : desc;
    const ovDesc = overlap(btn, descVisible);
    check(`${vp.name} 試練ボタンが説明文に重ならない`, ovDesc && ovDesc.area === 0, JSON.stringify(ovDesc));
    const ovBody = overlap(btn, body);
    check(`${vp.name} 試練ボタンが本文エリアに重ならない`, ovBody && ovBody.area === 0, JSON.stringify(ovBody));
    check(`${vp.name} 試練ボタンが画面内にある`, btn && btn.top >= 0 && btn.bottom <= vp.height && btn.left >= 0 && btn.right <= vp.width, JSON.stringify(btn));
    check(`${vp.name} 試練ボタンのタップ領域が44px以上`, btn && btn.h >= 44, JSON.stringify(btn));
    check(`${vp.name} 試練ボタンが下部アクションバー内にある`, inFooter);
    await unfreezeRaf();
    await sleep(1500);
    await shot(`${vp.name}-stage-select`);
    await unfreezeRaf();
    await ev(() => document.getElementById('btn-stage-select-exit')?.click());
    await sleep(800);
  }

  async function openAndMeasureStageSelect() {
    // rAF を再開すると島の描画が重くて evaluate が飢餓するため、開く間も凍結したまま。
    // 開く処理は重いので1回だけ長めに待つ (繰り返し呼ぶと詰まる)。
    await evLong(() => { if (typeof openStageSelectScreen === 'function') openStageSelectScreen(); });
    logLine('  [step] open called');
    // 画面が開くまで待つ (開く処理は1回だけ。再呼び出しはしない)
    {
      const t0 = Date.now();
      for (;;) {
        const st = await ev(() => {
          const f = document.getElementById('stage-preview-footer');
          const scr = document.getElementById('stage-select-screen');
          return {
            opened: !!f && f.getBoundingClientRect().height > 0,
            screenDisplay: scr ? scr.style.display : null,
            guard: typeof window.isIslandTutorialReadyToDepart === 'function' ? window.isIslandTutorialReadyToDepart() : null,
            fn: typeof openStageSelectScreen,
          };
        });
        if (st?.opened) break;
        if (Date.now() - t0 > 600000) { logLine('  [warn] ステージ選択が開かない state=' + JSON.stringify(st)); break; }
        await sleep(2000);
      }
    }
    logLine('  [step] opened');
    await freezeRaf();
    await sleep(1200);
    // 説明文が最も長いステージの選択と測定を1回の evaluate で行う
    // (評価を分けると、その間にページ再読み込み等が起きたときに測定が空になる)
    const m = await evLong(() => {
      const stages = (typeof STAGES !== 'undefined' ? STAGES : []).filter((s) => s.unlocked);
      let best = null;
      for (const s of stages) {
        const len = (s.desc || '').length;
        if (!best || len > best.len) best = { len, no: s.no, name: s.name };
      }
      if (best) {
        const items = [...document.querySelectorAll('.stage-list-item')];
        const item = items.find((el) => {
          const t = el.querySelector('.stage-item-text');
          return t && (t.textContent || '').trim().startsWith(best.no + '.');
        }) || items[0];
        if (item) item.click();
      }
      const R = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right), bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) };
      };
      const b = document.getElementById('btn-open-ex-stage-select');
      const f = document.getElementById('stage-preview-footer');
      const d = document.getElementById('stage-detail-desc');
      return {
        picked: best ? { ...best, shownLen: d ? d.textContent.length : 0 } : null,
        btn: R('#btn-open-ex-stage-select'),
        desc: R('#stage-detail-desc'),
        body: R('#stage-preview-body'),
        footer: R('#stage-preview-footer'),
        btnVisible: !!b && getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().height > 0,
        inFooter: !!b && !!f && f.contains(b),
      };
    });
    logLine('  [step] measured');
    return m;
  }

  async function startBattle() {
    await evLong(() => {
      if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
      reloadCurrentStage(1);
    });
    await sleep(2000);
    await evLong(() => {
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
    await Promise.race([
      page.setViewportSize({ width: vp.width, height: vp.height }).catch(() => {}),
      sleep(30000),
    ]);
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
    await unfreezeRaf();
    await sleep(1500);
    await shot(`${vp.name}-skill-panel`);
    await freezeRaf();
    await ev(() => document.getElementById('btn-skill-close')?.click());
    await sleep(500);
  }

  const VPS = [
    { name: 'pc1280', width: 1280, height: 720 },
    { name: 'phone844', width: 844, height: 390 },
    { name: 'phone740', width: 740, height: 360 },
  ];
  await freezeRaf();
  for (const vp of VPS) await checkStageSelect(vp);

  await unfreezeRaf();
  await recoverIfReloaded();
  await startBattle();
  logLine('[battle] command ready');
  await freezeRaf();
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
