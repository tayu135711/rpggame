/* =========================================================
   e2e-first-five-minutes.mjs — 新規起動と画面遷移の実ブラウザ確認 (2026/10/19 追加)

   何ができるか:
     新規開始(保存データなし) → 見た目選択 → 漂着の導入 → 島 → 設定画面 → ステージ1 → 最初の戦闘で「こうげき」を押す
     までを実際のChromiumで通し、釣り中の離脱・セーブ/ロード・キー解除・宝箱演出の持ち越しも確認する。
     各場面のスクリーンショットと結果表(report.md)を e2e-report/ に出す。
     これで見つかるもの(2026/10/16に手作業の確認で実際に見つかった種類):
       ・JSエラー / 同じサーバーのファイルの読み込み失敗(404)
       ・音量が0%で始まる(保存値が無い初回起動)
       ・押せない/他の要素に覆われているボタン(例: タイトルの「設定」が豆知識パネルに覆われていた)
       ・モーダルが画面からはみ出す
       ・戦闘画面の白飛び(ほぼ真っ白のピクセルの割合)
       ・「こうげき」が押せない / 押しても戦闘が進まない

   準備(初回だけ):
     npm i -D playwright-core
     npx playwright-core install chromium

   使い方:
     npm run build
     npm run test:e2e                      (デスクトップ1280x720とスマホ縦390x844の2サイズ)
     E2E_ONLY=desktop npm run test:e2e     (1サイズだけ)
     E2E_HEADED=1 npm run test:e2e         (ブラウザを表示して見ながら)
     E2E_CHROMIUM_PATH=/path/to/chrome ... (自分で用意したChromeを使う場合)

   注意: 島からステージ1への移動は、実際の出発演出ではなく、ゲーム内の関数(reloadCurrentStage)で行う。
         戦闘は敵を1体出して始める。それ以外(タイトル/見た目選択/導入/島/設定/戦闘のボタン操作)は実際の画面操作。
========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。\n  npm i -D playwright-core\n  npx playwright-core install chromium\nを実行してください。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

/* ---------- dist を配信する小さな静的サーバー ---------- */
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

/* ---------- ブラウザ ---------- */
const ALL_VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 720, mobile: false },
  { name: 'mobile', width: 390, height: 844, mobile: true },
];
const VIEWPORTS = ALL_VIEWPORTS.filter(v => !process.env.E2E_ONLY || v.name === process.env.E2E_ONLY);
const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const rows = []; // { viewport, step, ok, detail }
let failures = 0;

async function runViewport(vp) {
  const dir = path.join(OUT, vp.name);
  await mkdir(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.mobile, hasTouch: vp.mobile, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const problems = { pageErrors: [], consoleErrors: [], failedRequests: [], externalWarnings: [] };
  page.on('pageerror', e => problems.pageErrors.push(String(e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error') { const t = m.text(); if (/Failed to load resource/.test(t)) problems.externalWarnings.push(t.slice(0, 160)); else problems.consoleErrors.push(t.slice(0, 300)); } });
  page.on('response', r => { if (r.status() >= 400 && r.url().startsWith(BASE)) problems.failedRequests.push(`${r.status()} ${r.url().replace(BASE, '')}`); });
  page.on('requestfailed', r => {
    if (!r.url().startsWith(BASE)) return;
    const failed = r.failure()?.errorText || '';
    // BGM切替時に、再生中の音声をブラウザがERR_ABORTEDで中断することがある。
    // 404はresponse側で検出できるため、実際の欠落と混同しないよう正常な音声中断だけ除外する。
    if (/\.(mp3|wav)(\?|$)/i.test(r.url()) && failed === 'net::ERR_ABORTED') return;
    problems.failedRequests.push(`FAILED ${r.url().replace(BASE, '')}${failed ? ` (${failed})` : ''}`);
  });

  let n = 0;
  const shot = async (name) => { try { await page.screenshot({ path: path.join(dir, `${String(++n).padStart(2, '0')}-${name}.png`), timeout: 120000 }); } catch { /* 撮れなくても続行 */ } };
  async function step(name, fn) {
    const t0 = Date.now();
    try {
      const detail = await fn();
      rows.push({ viewport: vp.name, step: name, ok: true, detail: detail || '', sec: Math.round((Date.now() - t0) / 1000) });
    } catch (e) {
      failures++;
      rows.push({ viewport: vp.name, step: name, ok: false, detail: String(e.message || e).slice(0, 400), sec: Math.round((Date.now() - t0) / 1000) });
      await shot(`FAIL-${name.replace(/\W+/g, '_')}`);
    }
  }
  const ev = (fn, arg) => page.evaluate(fn, arg);
  /** 画面内のボタンのうち、見えているのに別の要素に覆われているものを探す */
  const coveredButtons = (scope) => ev((sel) => {
    const root = document.querySelector(sel) || document.body; const out = [];
    root.querySelectorAll('button, a[href], [role=button]').forEach(b => {
      const r = b.getBoundingClientRect(); const cs = getComputedStyle(b);
      if (r.width < 4 || r.height < 4 || cs.visibility === 'hidden' || cs.display === 'none' || b.disabled) return;
      if (r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) return;
      const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
      const top = document.elementFromPoint(x, y);
      if (top && top !== b && !b.contains(top) && !top.contains(b)) out.push(`${b.id || b.textContent.trim().slice(0, 12)} ← ${top.id || top.className || top.tagName}`);
    });
    return out;
  }, scope);
  /**
   * 人が押すのと同じように、ボタンの中心を実際にクリックする。
   * Playwright の page.click は「要素が止まっている(stable)」まで待つため、実習の強調演出などで動き続けるボタンだと、
   * 人なら押せるのにタイムアウトする。ここでは「他の要素に覆われていないか」だけを確かめて、実際のマウスクリックを送る。
   */
  async function realClick(selector) {
    const info = await ev((sel) => {
      const b = document.querySelector(sel); if (!b) return { error: '見つからない' };
      const r = b.getBoundingClientRect(); if (b.disabled) return { error: '無効(disabled)' };
      const x = r.left + r.width / 2, y = r.top + r.height / 2; const top = document.elementFromPoint(x, y);
      if (!top || (top !== b && !b.contains(top))) return { error: '別の要素に覆われている: ' + (top ? (top.id || top.className || top.tagName) : 'なし') };
      return { x, y };
    }, selector);
    if (info.error) throw new Error(`${selector}: ${info.error}`);
    await page.mouse.click(info.x, info.y);
  }
  const insideViewport = (selector) => ev((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { top: Math.round(r.top), left: Math.round(r.left), bottom: Math.round(r.bottom), right: Math.round(r.right), vw: innerWidth, vh: innerHeight }; }, selector);

  await page.goto(BASE, { waitUntil: 'load' });

  await step('起動: 見た目選択(初回)かタイトルが出る', async () => {
    await page.waitForSelector('#btn-appearance-start, #btn-title-new', { state: 'visible', timeout: 60000 });
    await shot('first-screen');
    if (await page.isVisible('#btn-title-new') && !(await page.isVisible('#btn-appearance-start'))) {
      // 2026/12/06 変更(タイトル作り込み): 「タップしてスタート」でメニューを開いてから押す
      await page.click('#title-tap-start');
      await page.click('#btn-title-new'); await page.waitForSelector('#btn-appearance-start', { state: 'visible', timeout: 30000 });
    }
    return '見た目選択が表示された';
  });

  await step('音量: 保存値が無い初回起動でも0%で始まらない', async () => {
    const v = await ev(() => ({ bgm: bgmVolume, sfx: sfxVolume }));
    if (!(v.bgm > 0 && v.sfx > 0)) throw new Error(`音量が0です: 音楽 ${v.bgm} / 効果音 ${v.sfx}`);
    return `音楽 ${Math.round(v.bgm * 100)}% / 効果音 ${Math.round(v.sfx * 100)}%`;
  });

  await step('見た目選択: 画面に収まり、ボタンが押せる状態', async () => {
    const box = await insideViewport('#appearance-box');
    if (!box) throw new Error('#appearance-box が見つからない');
    if (box.top < 0 || box.bottom > box.vh + 1 || box.left < 0 || box.right > box.vw + 1) throw new Error(`画面からはみ出している ${JSON.stringify(box)}`);
    const covered = await coveredButtons('#appearance-box');
    if (covered.length) throw new Error('覆われているボタン: ' + covered.join(', '));
    return `箱 ${box.right - box.left}x${box.bottom - box.top}`;
  });

  await step('見た目選択 → 漂着の導入 → 島に着く', async () => {
    await page.click('#btn-appearance-start', { timeout: 15000 });
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 360000) throw new Error('導入が6分たっても終わらない');
      const s = await ev(() => ({ cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null, dlg: dialogueOpen, island: typeof islandPlayer !== 'undefined' && !!islandPlayer }));
      if (s.dlg) { await page.keyboard.press('Enter'); await sleep(250); continue; }
      if (!s.cut && s.island && Date.now() - t0 > 6000) break;
      await sleep(500);
    }
    await shot('island');
    const c = await ev(() => { const cv = document.getElementById('island-canvas'); return cv ? [cv.width, cv.height] : null; });
    if (!c || c[0] < 10 || c[1] < 10) throw new Error('島の描画領域が空');
    return `島の描画 ${c[0]}x${c[1]}`;
  });

  await step('島: 見えているボタンが他の要素に覆われていない', async () => {
    const covered = await coveredButtons('#island-overlay');
    if (covered.length) throw new Error('覆われているボタン: ' + covered.join(', '));
    return 'OK';
  });

  await step('島のメニューから「設定」を開く(画面に収まり、閉じられる)', async () => {
    await page.click('#btn-island-menu-toggle', { timeout: 15000 });
    await page.click('#btn-open-settings', { timeout: 15000 });
    await page.waitForSelector('#audio-settings-modal.show', { timeout: 10000 });
    const box = await insideViewport('#audio-settings-box');
    if (box.top < 0 || box.bottom > box.vh + 1) throw new Error(`設定の箱が画面の上下からはみ出す ${JSON.stringify(box)}`);
    await shot('settings');
    const blocksWalking = await ev(() => isIslandMenuOpen());
    if (!blocksWalking) throw new Error('設定を開いている間も島を歩けてしまう');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#audio-settings-modal.show', { state: 'detached', timeout: 5000 }).catch(() => {});
    const closed = await ev(() => !document.getElementById('audio-settings-modal').classList.contains('show'));
    if (!closed) throw new Error('Escで閉じない');
    return `箱 ${box.right - box.left}x${box.bottom - box.top}`;
  });

  await step('釣り中に島を出ても、釣りの遅延演出が残らない', async () => {
    const started = await ev(() => {
      if (typeof startFishing !== 'function') return false;
      fishingRodTier = Math.max(1, fishingRodTier || 0);
      baitCount = Math.max(1, baitCount || 0);
      startFishing();
      closeIslandOverlay();
      return true;
    });
    if (!started) throw new Error('startFishing が見つからない');
    await sleep(2200);
    const state = await ev(() => ({
      fishingState,
      island: islandOverlayOpen,
      ring: document.getElementById('fishing-ring-modal')?.style.display || 'none',
    }));
    if (state.fishingState !== 'idle' || state.island || state.ring !== 'none') {
      throw new Error(`釣り状態が残っている: ${JSON.stringify(state)}`);
    }
    return '島を出た後に釣り状態・リングUIが残らない';
  });

  if (!process.env.E2E_SKIP_BATTLE) {
    await step('ステージ1へ(関数で出発)', async () => {
      await ev(() => { closeIslandOverlay(); reloadCurrentStage(1); });
      await sleep(2000);
      const ok = await ev(() => typeof currentStageNo === 'number' && currentStageNo === 1 && !!player);
      if (!ok) throw new Error('ステージ1が立ち上がらない');
      await shot('stage1');
      return 'ステージ1';
    });

    await step('セーブ/ロード: 変更したコインが保存状態へ戻る', async () => {
      const result = await ev(() => {
        if (typeof saveGame !== 'function' || typeof loadGame !== 'function') return null;
        const savedCoins = coins;
        coins = savedCoins + 17;
        saveGame(false);
        coins = 0;
        loadGame(false);
        return { expected: savedCoins + 17, actual: coins };
      });
      if (!result) throw new Error('saveGame/loadGame が見つからない');
      if (result.actual !== result.expected) throw new Error(`ロード結果が不一致: ${JSON.stringify(result)}`);
      return `コイン ${result.actual}`;
    });

    await step('入力: blur時に押しっぱなしキーが解除される', async () => {
      await page.keyboard.down('Shift');
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      const stuck = await ev(() => Object.values(keys).some(Boolean));
      await page.keyboard.up('Shift');
      if (stuck) throw new Error('blur後もキー入力が残っている');
      return 'blurで入力状態をクリア';
    });

    await step('宝箱: ステージ遷移後にミミック演出を持ち越さない', async () => {
      const available = await ev(() => typeof openChest === 'function' && typeof THREE !== 'undefined');
      if (!available) throw new Error('openChest が見つからない');
      await ev(() => {
        const oldGeneration = mazeSceneGeneration;
        const oldMode = currentMapMode;
        const oldSpawn = window.spawnMimic;
        window.__e2eMimicCalls = 0;
        window.spawnMimic = () => { window.__e2eMimicCalls += 1; };
        const mesh = new THREE.Group();
        mesh.position.set(0, 0, 0);
        const chest = { id: null, opened: false, isMimic: true, mesh };
        if (window.scene) window.scene.add(mesh);
        openChest(chest);
        mazeSceneGeneration = oldGeneration + 1;
        window.mazeSceneGeneration = mazeSceneGeneration;
        currentMapMode = 'corridor';
        window.__e2eChestRestore = () => {
          mazeSceneGeneration = oldGeneration;
          window.mazeSceneGeneration = oldGeneration;
          currentMapMode = oldMode;
          window.spawnMimic = oldSpawn;
        };
      });
      await sleep(700);
      const calls = await ev(() => window.__e2eMimicCalls || 0);
      await ev(() => { window.__e2eChestRestore?.(); delete window.__e2eChestRestore; delete window.__e2eMimicCalls; });
      if (calls !== 0) throw new Error(`古い画面のミミックが生成された: ${calls}回`);
      return '画面遷移後のミミック生成なし';
    });

    await step('最初の戦闘: タケオの説明のあと「こうげき」が押せる', async () => {
      await ev(() => { spawnEnemy(player.position.x + 2.5, player.position.z, [0]); startBattle(enemies.find(x => x.alive)); });
      const t0 = Date.now();
      for (;;) {
        if (Date.now() - t0 > 180000) throw new Error('3分たっても「こうげき」が有効にならない');
        const s = await ev(() => { const b = document.getElementById('btn-normal-atk'); return { dlg: dialogueOpen, ready: !!b && b.offsetParent !== null && !b.disabled }; });
        if (s.dlg) { await page.keyboard.press('Enter'); await sleep(300); continue; }
        if (s.ready) break;
        await sleep(700);
      }
      await shot('battle-ready');
      const covered = await coveredButtons('#battle-ui, #command-panel, body');
      const attackCovered = covered.filter(c => c.startsWith('btn-normal-atk'));
      if (attackCovered.length) throw new Error('「こうげき」が覆われている: ' + attackCovered.join(', '));
      return '「こうげき」が有効';
    });

    await step('最初の戦闘: 画面が白飛びしていない', async () => {
      const m = await ev(() => {
        battleComposer.render(); const gl = battleRenderer.getContext(); const cv = battleRenderer.domElement; const W = cv.width, H = cv.height;
        const buf = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        let nw = 0, n = 0, sum = 0;
        for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) { const k = (y * W + x) * 4; n++; sum += 0.2126 * buf[k] + 0.7152 * buf[k + 1] + 0.0722 * buf[k + 2]; if (Math.min(buf[k], buf[k + 1], buf[k + 2]) >= 245) nw++; }
        return { nearWhitePct: +(100 * nw / n).toFixed(1), meanLum: Math.round(sum / n) };
      });
      if (m.nearWhitePct > 2) throw new Error(`ほぼ真っ白のピクセルが ${m.nearWhitePct}%(上限2%)`);
      return `ほぼ白 ${m.nearWhitePct}% / 平均の明るさ ${m.meanLum}`;
    });

    await step('最初の戦闘: 「こうげき」を押すと、ダメージが出て戦闘が進む', async () => {
      const before = await ev(() => window.getAllFighters().length);
      await realClick('#btn-normal-atk');
      const t0 = Date.now(); let log = '';
      for (;;) {
        if (Date.now() - t0 > 180000) throw new Error('3分たってもダメージの表示が出ない');
        log = await ev(() => document.body.innerText);
        if (/\d+\s*ダメージ/.test(log)) break;
        const dlg = await ev(() => dialogueOpen); if (dlg) await page.keyboard.press('Enter');
        await sleep(700);
      }
      await shot('battle-attack');
      return `味方${before}人で攻撃 → ダメージ表示あり`;
    });

    await step('戦闘制御: 総攻撃ボタンとボス帰還タイマーが接続されている', async () => {
      const state = await ev(() => ({
        allOutButton: !!document.getElementById('btn-all-out'),
        allOutHandler: typeof executeAllOutAttack === 'function',
        bossReturnHandler: typeof scheduleBossReturn === 'function',
        islandReturnHandler: typeof window.openIslandOverlay === 'function',
      }));
      if (!state.allOutButton || !state.allOutHandler || !state.bossReturnHandler || !state.islandReturnHandler) {
        throw new Error(`戦闘制御の接続不足: ${JSON.stringify(state)}`);
      }
      return '総攻撃・ボス帰還の実装接続を確認';
    });
  }

  await step('通しで、JSエラー・同じサーバーの読み込み失敗が無い', async () => {
    const errs = [...problems.pageErrors.map(e => 'JS: ' + e), ...problems.consoleErrors.map(e => 'console: ' + e), ...problems.failedRequests.map(e => '読み込み失敗: ' + e)];
    if (errs.length) throw new Error(errs.slice(0, 6).join(' | '));
    return problems.externalWarnings.length ? `外部ファイルの読み込み失敗 ${problems.externalWarnings.length}件は無視(ネットワーク依存)` : 'エラーなし';
  });

  await ctx.close();
}

for (const vp of VIEWPORTS) {
  console.log(`\n=== ${vp.name} (${vp.width}x${vp.height}) ===`);
  const start = rows.length;
  await runViewport(vp);
  rows.slice(start).forEach(r => console.log(`  ${r.ok ? '[PASS]' : '[FAIL]'} ${r.step}  ${r.detail}  (${r.sec}s)`));
}
await browser.close();
server.close();

const md = ['# 新規プレイヤーの最初の5分 — 自動確認の結果', '', `実行: ${new Date().toISOString()}`, '', '| 画面 | 確認 | 結果 | 内容 | 秒 |', '|---|---|---|---|---|',
  ...rows.map(r => `| ${r.viewport} | ${r.step} | ${r.ok ? 'OK' : '**NG**'} | ${r.detail.replace(/\|/g, '/')} | ${r.sec} |`), '', `失敗: ${failures}件 / 全${rows.length}件`, '', 'スクリーンショットは、このフォルダの desktop/ と mobile/ にあります。'].join('\n');
await writeFile(path.join(OUT, 'report.md'), md, 'utf8');
console.log(`\n${failures ? '失敗あり' : 'すべて成功'}: ${failures}件の失敗 / 全${rows.length}件。結果: e2e-report/report.md`);
process.exit(failures ? 1 : 0);
