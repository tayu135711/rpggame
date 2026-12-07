// 金の宝箱の発表演出の重なり解消の目視確認 (2026/12/07 実機報告)
// 「ここも被ってますね。どちらか一つに絞った方がいい」への対応を確認する:
//   ① 発表中はバナー1つだけ (会話ボックス「宝箱をあけた！」は発表後に始まる)
//   ② 発表中はパーティパネル等の常時UIが薄くなり、バナーと重ならない
//   ③ 名前の帯は無く、名前はバナーの大きな文字で読める。宝箱の上の名前ラベルは消える
//   ④ 発表が終わると会話が始まり、常時UIも戻る。タップ早送りでも同じ流れ
//   ⑤ 通常の宝箱 (ブロンズ) は従来どおり会話がすぐ出る
// PC横画面 (1280x720)・スマホ横持ち (844x390 / 740x360) で確認する。
// 使い方: npm run build のあと node scripts/e2e-gold-chest-overlap.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'gold-chest-overlap');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8981;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-c', `
import http.server, functools, sys
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=sys.argv[1])
http.server.ThreadingHTTPServer(('127.0.0.1', ${PORT}), handler).serve_forever()
`, path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const logPath = path.join(OUT, 'check-progress.log');
fs.appendFileSync(logPath, `\n--- run ${process.argv[2] || 'all'} ${new Date().toISOString()} ---\n`);
async function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  try { fs.appendFileSync(logPath, line + '\n'); } catch {}
}
let passed = 0, failed = 0;
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  if (ok) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' — ' + detail : ''}`); }
}
function waitServer() {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      const req = http.get(`http://127.0.0.1:${PORT}/`, (res) => { res.resume(); resolve(); });
      req.on('error', () => { if (Date.now() - t0 > 30000) reject(new Error('server timeout')); else setTimeout(tick, 300); });
    };
    tick();
  });
}

// 画面サイズを引数で選べる (例: node scripts/e2e-gold-chest-overlap.mjs pc)。
// 引数なしは全サイズ。環境負荷でブラウザが落ちる場合は1サイズずつ別プロセスで回す。
const VIEWPORTS = {
  pc: [{ label: 'pc', viewport: { width: 1280, height: 720 }, shotPrefix: 'pc' }],
  phone844: [{ label: 'phone844', viewport: { width: 844, height: 390 }, shotPrefix: 'phone844' }],
  phone740: [{ label: 'phone740', viewport: { width: 740, height: 360 }, shotPrefix: 'phone740' }],
};
const selected = VIEWPORTS[process.argv[2]] || [
  { label: 'pc', viewport: { width: 1280, height: 720 }, shotPrefix: 'pc' },
  { label: 'phone844', viewport: { width: 844, height: 390 }, shotPrefix: 'phone844' },
  { label: 'phone740', viewport: { width: 740, height: 360 }, shotPrefix: 'phone740' },
];
const reportName = process.argv[2] ? `report-${process.argv[2]}.json` : 'report.json';

let browser;
try {
  await waitServer();
  browser = await chromium.launch({
    executablePath: CHROME,
    args: [
      '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
      '--disable-dev-shm-usage', '--no-sandbox', '--disable-extensions', '--mute-audio',
      '--js-flags=--max-old-space-size=768',
    ],
  });

  // evaluate が環境負荷で返ってこない場合に備え、制限時間付きで呼ぶ
  function evT(page, fn, arg, ms = 90000) {
    return Promise.race([
      page.evaluate(fn, arg),
      sleep(ms).then(() => { throw new Error(`evaluate timeout (${ms}ms)`); }),
    ]);
  }

  async function bootToStage1(page) {
    const ev = (fn, arg) => evT(page, fn, arg);
    await page.route('https://fonts.googleapis.com/**', (r) => r.abort());
    await page.route('https://fonts.gstatic.com/**', (r) => r.abort());
    // タイトルの3Dプレビューを軽くする (SwiftShader+高負荷環境での起動詰まり対策)。
    // addInitScript は reload のたびに走るので localStorage.clear() の後も効く
    await page.addInitScript(() => {
      try {
        localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({
          renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0,
        }));
      } catch (e) { /* noop */ }
    });
    page.on('pageerror', (e) => log('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') log('console.error: ' + m.text().slice(0, 300)); });
    // タイトルが操作可能になるまで evaluate で様子を見ながら待つ
    // (waitForSelector の visible 判定は高負荷時に長く詰まるため、進捗を記録する)
    async function waitTitleReady() {
      const t0 = Date.now();
      let lastLog = 0;
      for (;;) {
        if (Date.now() - t0 > 900000) throw new Error('タイトルが操作可能にならない');
        const s = await ev(() => {
          const btn = document.getElementById('btn-title-new');
          const title = document.getElementById('title-screen');
          return {
            btn: !!btn,
            btnBox: !!btn && btn.getBoundingClientRect().width > 0,
            titleDisplay: title ? getComputedStyle(title).display : null,
            scripts: typeof showDialogue === 'function',
          };
        }).catch(() => null);
        if (s && s.btn && s.scripts) break;
        if (Date.now() - lastLog > 60000) {
          lastLog = Date.now();
          await log(`タイトル待ち: ${JSON.stringify(s)} (${Math.round((Date.now() - t0) / 1000)}s)`);
        }
        await sleep(2000);
      }
    }
    await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 600000 });
    await waitTitleReady();
    await sleep(4000);
    for (let i = 0; i < 10; i++) {
      try { await ev(() => { localStorage.clear(); sessionStorage.clear(); }); break; }
      catch (e) { await sleep(2000); await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 180000 }).catch(() => {}); }
    }
    for (let i = 0; i < 5; i++) {
      try { await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 }); break; }
      catch (e) { await log('reload再試行: ' + e.message); await sleep(3000); }
    }
    await waitTitleReady();
    await ev(() => document.getElementById('btn-title-new').click());
    for (let i = 0; i < 160; i++) {
      const st = await ev(() => ({
        confirm: window.confirmDialogOpen === true,
        appearance: document.getElementById('appearance-modal')?.classList.contains('show'),
      })).catch(() => ({}));
      if (st.appearance) break;
      if (st.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes').click()); break; }
      await sleep(500);
    }
    {
      const t0 = Date.now();
      for (;;) {
        if (Date.now() - t0 > 600000) throw new Error('見た目選択が出ない');
        const ok = await ev(() => {
          const b = document.getElementById('btn-appearance-start');
          return !!b && b.getBoundingClientRect().width > 0;
        }).catch(() => false);
        if (ok) break;
        await sleep(2000);
      }
    }
    await ev(() => document.getElementById('btn-appearance-start').click());
    {
      const t0 = Date.now();
      let lastLog = 0;
      for (;;) {
        if (Date.now() - t0 > 900000) throw new Error('島で動けるようにならない');
        if (Date.now() - lastLog > 60000) { lastLog = Date.now(); await log(`島到達待ち ${Math.round((Date.now() - t0) / 1000)}秒`); }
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
        if (s.confirm) { await ev(() => document.getElementById('btn-generic-confirm-yes')?.click()); await sleep(400); continue; }
        if (s.quiz) {
          await ev(() => {
            const next = document.getElementById('btn-shrine-quiz-next');
            if (next && next.style.display !== 'none') { next.click(); return; }
            document.querySelector('#shrine-quiz-options button')?.click();
          });
          await sleep(400); continue;
        }
        if (s.nameModal) {
          await ev(() => { const i = document.getElementById('player-name-input'); if (i) i.value = 'てすと'; document.getElementById('name-confirm-btn')?.click(); });
          await sleep(400); continue;
        }
        if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
        if (!s.cut && s.island && s.overlay) break;
        await sleep(400);
      }
    }
    await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
    await drainDialogues(page, 60000);
    await ev(() => { if (typeof closeIslandOverlay === 'function') closeIslandOverlay(); window.reloadCurrentStage(1); });
    {
      const t0 = Date.now();
      let entered = false;
      while (Date.now() - t0 < 240000) {
        const s = await ev(() => ({
          stageNo: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
          player: typeof player !== 'undefined' && !!player,
          dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        })).catch(() => null);
        if (s && s.stageNo === 1 && s.player) { entered = true; break; }
        if (s && s.dlg) await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
        await sleep(800);
      }
      if (!entered) throw new Error('ステージ1に入れない');
    }
    await ev(() => {
      try { gfxChangeSettings({ renderScale: '0.75', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 }); } catch (e) { /* noop */ }
      try { renderer.setPixelRatio(0.3); window.dispatchEvent(new Event('resize')); } catch (e) { /* noop */ }
    });
    await drainDialogues(page, 120000);
  }

  async function drainDialogues(page, timeoutMs) {
    const ev = (fn, arg) => evT(page, fn, arg);
    const t0 = Date.now();
    let stable = 0;
    while (Date.now() - t0 < timeoutMs) {
      const state = await ev(() => {
        const quiz = document.getElementById('shrine-quiz-modal');
        const quizOpen = !!quiz && getComputedStyle(quiz).display !== 'none';
        if (quizOpen) {
          const next = document.getElementById('btn-shrine-quiz-next');
          if (next && next.style.display !== 'none') { next.click(); return 'quiz-next'; }
          const opt = document.querySelector('#shrine-quiz-options button');
          if (opt) { opt.click(); return 'quiz-opt'; }
          return 'quiz-wait';
        }
        if (typeof dialogueOpen !== 'undefined' && dialogueOpen) {
          if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
          return 'dialogue';
        }
        if (typeof dialogueChoiceOpen !== 'undefined' && dialogueChoiceOpen) return 'choice-wait';
        return 'clear';
      }).catch(() => 'error');
      if (state === 'clear') { stable++; if (stable >= 3) return true; }
      else stable = 0;
      await sleep(600);
    }
    return false;
  }

  // 発表中の状態を1回読む
  function readState(page) {
    return evT(page, () => {
      const fx = document.getElementById('golden-chest-fx');
      const bannerEl = document.getElementById('golden-chest-fx-banner');
      const party = document.getElementById('party-panel');
      const dlgBox = document.getElementById('dialogue-box');
      const rect = bannerEl ? bannerEl.getBoundingClientRect() : null;
      const partyRect = party ? party.getBoundingClientRect() : null;
      const intersects = !!(rect && partyRect && rect.width > 0 && partyRect.width > 0
        && rect.left < partyRect.right && rect.right > partyRect.left
        && rect.top < partyRect.bottom && rect.bottom > partyRect.top);
      // 3D名前ラベル (お宝スプライトの子) の不透明度
      let labelOpacity = null;
      try {
        let light = null;
        scene.traverse((o) => { if (o.isPointLight && o.color.getHex() === 0xffc860) light = o; });
        const group = light ? light.parent : null;
        const gem = group ? group.children.find((o) => o.geometry && o.geometry.type === 'OctahedronGeometry') : null;
        if (gem) {
          const label = gem.children.find((o) => o.isSprite && o.scale.x > 1.2);
          if (label) labelOpacity = label.visible ? label.material.opacity : 0;
        }
      } catch (e) { /* noop */ }
      return {
        fxShown: !!(fx && fx.classList.contains('show')),
        bodyClass: document.body.classList.contains('gold-chest-presenting'),
        banner: bannerEl?.textContent || '',
        bannerInView: !!rect && rect.width > 0 && rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight,
        bannerPartyIntersect: intersects,
        partyOpacity: party ? parseFloat(getComputedStyle(party).opacity) : null,
        partyVisible: !!party && getComputedStyle(party).display !== 'none',
        dialogueVisible: !!(typeof dialogueOpen !== 'undefined' && dialogueOpen && dlgBox && getComputedStyle(dlgBox).display !== 'none'),
        dialogueText: document.getElementById('dialogue-text')?.textContent || '',
        namePillExists: !!document.getElementById('golden-chest-fx-name'),
        labelOpacity,
      };
    }).catch(() => null);
  }

  async function openChest(page, tag, golden) {
    return evT(page, ({ tag, golden }) => {
      const px = player.position.x, pz = player.position.z;
      spawnChest(px, pz - 1.6, golden, tag, false);
      const c = chests.find((x) => x.id === tag);
      player.position.set(px, 0, pz + 0.4);
      player.rotation.y = Math.atan2(px - player.position.x, (pz - 1.6) - player.position.z);
      openChest(c);
      return { opened: !!c.opened };
    }, { tag, golden });
  }

  async function runViewport(label, viewport, shotPrefix) {
    let page = await browser.newPage({ viewport });
    // 起動が環境負荷で詰まったりページが落ちたりしたら、新しいページでやり直す (最大3回)
    for (let attempt = 1; ; attempt++) {
      try {
        await bootToStage1(page);
        break;
      } catch (e) {
        if (attempt >= 3) throw e;
        await log(`${label}: 起動失敗 (${attempt}回目)、新しいページで再試行: ${e.message}`);
        await page.close().catch(() => {});
        await sleep(5000);
        page = await browser.newPage({ viewport });
      }
    }
    await log(`${label}: ステージ1到達`);
    check(`${label}: ステージ1に入った`, true);

    // 温め (シェーダー初回コンパイルでフレームが止まらないように)。
    // 発表バナーが終わって会話が実際に開くまで待ち、開いてから読み流す。
    // (開く前に drain すると「会話なし」で即座に返り、温めの会話が
    //  計測用の宝箱の発表中に割り込んで見えてしまう)
    await openChest(page, `e2e-overlap-warmup-${label}`, true);
    {
      const wt0 = Date.now();
      let warmupDialogueSeen = false;
      while (Date.now() - wt0 < 180000) {
        const s = await readState(page);
        if (s && s.dialogueVisible) { warmupDialogueSeen = true; break; }
        await sleep(300);
      }
      if (!warmupDialogueSeen) throw new Error('温めの宝箱の会話が開かない');
    }
    await drainDialogues(page, 120000);
    // 計測開始前に、発表も会話も残っていないことを確かめる
    {
      const ct0 = Date.now();
      let clean = false;
      while (Date.now() - ct0 < 60000) {
        const s = await readState(page);
        if (s && !s.fxShown && !s.dialogueVisible && !s.bodyClass) { clean = true; break; }
        await sleep(300);
      }
      if (!clean) throw new Error('計測開始前に発表・会話が残っている');
    }

    // ---- 金の宝箱: 発表中の重なり確認 ----
    const opened = await openChest(page, `e2e-overlap-gold-${label}`, true);
    check(`${label}: 金の宝箱を開けた`, opened.opened === true);
    const samples = [];
    let shotTaken = false;
    let dialogueAfterAt = null;
    let fxFirstAt = null;
    const t0 = Date.now();
    while (Date.now() - t0 < 90000) {
      const s = await readState(page);
      if (s) {
        const t = Date.now() - t0;
        samples.push({ t, ...s });
        if (s.fxShown && fxFirstAt === null) fxFirstAt = t;
        if (s.fxShown && !shotTaken) {
          await page.screenshot({ path: path.join(OUT, `${shotPrefix}-presenting.png`) }).catch(() => {});
          shotTaken = true;
        }
        if (fxFirstAt !== null && !s.fxShown && s.dialogueVisible) { dialogueAfterAt = t; break; }
      }
      await sleep(100);
    }
    const during = samples.filter((s) => s.fxShown);
    check(`${label}: 発表バナーが出た`, during.length > 0, `samples=${samples.length}`);
    check(`${label}: バナーは「○○を手に入れた！」`, during.some((s) => /を手に入れた！$/.test(s.banner)), during[0]?.banner || '');
    check(`${label}: 発表中は会話ボックスが出ていない`, during.every((s) => !s.dialogueVisible),
      JSON.stringify(during.filter((s) => s.dialogueVisible).slice(0, 2)));
    check(`${label}: 発表中は常時UIを薄くする印が付く`, during.every((s) => s.bodyClass));
    // フェード (0.25秒) の途中は中間の不透明度になるので、発表開始から
    // 400ms 経ったサンプルだけ「opacity 0」を要求する
    const partyLate = during.filter((s) => fxFirstAt !== null && s.t - fxFirstAt >= 400);
    check(`${label}: 発表中はパーティパネルが薄い (opacity 0)`,
      partyLate.length > 0 && partyLate.every((s) => s.partyOpacity === 0 || s.partyVisible === false),
      JSON.stringify(partyLate.map((s) => s.partyOpacity).slice(0, 5)));
    check(`${label}: バナーは画面内に収まる`, during.every((s) => s.bannerInView));
    check(`${label}: 名前の帯は無い`, samples.every((s) => !s.namePillExists));
    const labelLate = during.filter((s) => fxFirstAt !== null && s.t - fxFirstAt >= 400 && s.labelOpacity !== null);
    check(`${label}: 宝箱の上の名前ラベルはバナー表示で消える`,
      labelLate.length === 0 || labelLate.every((s) => s.labelOpacity < 0.1),
      JSON.stringify(labelLate.map((s) => s.labelOpacity).slice(0, 5)));
    check(`${label}: 発表が終わると会話が始まる`, dialogueAfterAt !== null);
    const afterState = await readState(page);
    check(`${label}: 会話開始後は常時UIの印が外れる`, !!afterState && !afterState.bodyClass);
    check(`${label}: 会話は「宝箱をあけた！」から始まる`, !!afterState && /宝箱をあけた/.test(afterState.dialogueText), afterState?.dialogueText || '');
    await page.screenshot({ path: path.join(OUT, `${shotPrefix}-dialogue-after.png`) }).catch(() => {});
    await drainDialogues(page, 60000);

    // ---- タップ早送り: バナーをタップで消すと会話が始まる ----
    await openChest(page, `e2e-overlap-gold-tap-${label}`, true);
    let tapFxSeen = false;
    let tapDialogueAt = null;
    const tt0 = Date.now();
    while (Date.now() - tt0 < 60000) {
      const s = await readState(page);
      if (s && s.fxShown && !tapFxSeen) {
        tapFxSeen = true;
        await page.mouse.click(viewport.width / 2, viewport.height / 2).catch(() => {});
      }
      if (tapFxSeen && s && !s.fxShown && s.dialogueVisible) { tapDialogueAt = Date.now() - tt0; break; }
      await sleep(100);
    }
    check(`${label}: タップ早送りでも発表後に会話が始まる`, tapFxSeen && tapDialogueAt !== null, `tapDialogueAt=${tapDialogueAt}`);
    await drainDialogues(page, 60000);

    // ---- 通常の宝箱: 従来どおり会話がすぐ出て、発表の印は付かない ----
    await openChest(page, `e2e-overlap-bronze-${label}`, false);
    let bronzeDialogue = false;
    let bronzeClassSeen = false;
    const bt0 = Date.now();
    while (Date.now() - bt0 < 45000) {
      const s = await readState(page);
      if (s) {
        if (s.bodyClass) bronzeClassSeen = true;
        if (s.dialogueVisible) { bronzeDialogue = true; break; }
      }
      await sleep(100);
    }
    check(`${label}: 通常の宝箱は会話がすぐ出る`, bronzeDialogue);
    check(`${label}: 通常の宝箱では発表の印が付かない`, !bronzeClassSeen);
    await page.screenshot({ path: path.join(OUT, `${shotPrefix}-bronze.png`) }).catch(() => {});
    await drainDialogues(page, 60000);
    await page.close();
  }

  for (const v of selected) {
    await runViewport(v.label, v.viewport, v.shotPrefix);
  }
} catch (err) {
  failed++;
  await log('FATAL: ' + (err && err.stack ? err.stack : err));
  results.push({ name: 'fatal', ok: false, detail: String(err && err.message ? err.message : err) });
} finally {
  fs.writeFileSync(path.join(OUT, reportName), JSON.stringify({ passed, failed, results }, null, 2));
  console.log(`\n${passed} passed, ${failed} failed`);
  if (browser) await browser.close().catch(() => {});
  server.kill();
  process.exit(failed ? 1 : 0);
}
