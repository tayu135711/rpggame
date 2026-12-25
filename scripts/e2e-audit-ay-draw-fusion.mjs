// 周AY 確認: お絵かきAI待ち中の編集ロック・上限429表示・食材合成屋
//  PC 1280x720 / スマホ横持ち 740x360。Gemini実呼び出しはしない
//  (CloudSave.api をページ内でモックし、429を遅れて返す)。
// 使い方: npm run build のあと node scripts/e2e-audit-ay-draw-fusion.mjs <出力先>
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'audit-ay');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  fs.readFile(path.join(root, 'dist', p), (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${server.address().port}/`;
let passed = 0, failed = 0;
const check = (name, ok, detail) => {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
};

let browser = null;
try {
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'],
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 160)));
  const ev = (fn, arg) => page.evaluate(fn, arg).catch((e) => { console.log('[eval-error] ' + String(e).slice(0, 200)); return null; });
  const cdp = await ctx.newCDPSession(page);
  const shot = async (name) => {
    try {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(OUT, name), Buffer.from(data, 'base64'));
    } catch (e) { console.log('[shot-error] ' + name + ' ' + String(e).slice(0, 120)); }
  };
  const saveDump = JSON.parse(fs.readFileSync(path.join(root, '..', '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
  await page.addInitScript((dump) => {
    for (const [k, v] of Object.entries(dump)) { try { localStorage.setItem(k, v); } catch (e) {} }
    try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 })); } catch (e) {}
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = () => Promise.resolve({ scope: location.href, addEventListener() {}, removeEventListener() {}, unregister: () => Promise.resolve(true), update: () => Promise.resolve() });
    }
  }, saveDump);
  await page.goto(BASE, { waitUntil: 'commit', timeout: 120000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
  for (let tries = 0; ; tries++) {
    if (await ev(() => typeof window.startCharacterDrawEvent === 'function' && typeof openFusionShop === 'function')) break;
    if (tries > 200) throw new Error('ゲームが読み込めない');
    await sleep(1500);
  }
  await ev(() => {
    const t = document.getElementById('title-screen'); if (t) t.style.display = 'none';
    document.body.classList.remove('title-screen-active');
    const b = document.getElementById('boot-loading-screen'); if (b) b.style.display = 'none';
    // AIはモック: 1.8秒待って上限429を返す(実APIは呼ばない)
    window.__ayApiCalls = 0;
    window.CloudSave = {
      isReady: () => true,
      deviceId: () => 'e2e-mock',
      api: async () => { window.__ayApiCalls++; await new Promise((r) => setTimeout(r, 1800)); return { status: 429, body: {} }; },
    };
  });
  await sleep(800);

  for (const vp of [{ name: 'pc', width: 1280, height: 720 }, { name: 'phone', width: 740, height: 360 }]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await sleep(500);
    // --- お絵かき: 描いて「できた！」→ AI待ち中ロック → 上限表示のリビール ---
    await ev(() => { window.__ayDone = 0; window.startCharacterDrawEvent(() => { window.__ayDone++; }); });
    await sleep(600);
    const box = await ev(() => {
      const c = document.getElementById('ally-draw-canvas');
      const r = c.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    check(`${vp.name}: お絵かきキャンバスが見える`, !!box && box.w > 50, JSON.stringify(box));
    if (box) {
      // マウス操作は描画負荷で詰まるため、PointerEventを直接送る
      await ev((b) => {
        const c = document.getElementById('ally-draw-canvas');
        const fire = (type, fx, fy, target) => (target || c).dispatchEvent(new PointerEvent(type, {
          clientX: b.x + b.w * fx, clientY: b.y + b.h * fy, bubbles: true, pointerId: 1,
        }));
        fire('pointerdown', 0.3, 0.7);
        for (let i = 1; i <= 10; i++) fire('pointermove', 0.3 + 0.02 * i, 0.7 - 0.04 * i);
        for (let i = 1; i <= 10; i++) fire('pointermove', 0.5 + 0.02 * i, 0.3 + 0.04 * i);
        fire('pointerup', 0.7, 0.7, window);
        fire('pointerdown', 0.3, 0.7);
        for (let i = 1; i <= 10; i++) fire('pointermove', 0.3 + 0.04 * i, 0.7);
        fire('pointerup', 0.7, 0.7, window);
      }, box);
    }
    await sleep(300);
    await shot(`${vp.name}-draw.png`);
    const partyBefore = await ev(() => party.length + box.length);
    await ev(() => document.getElementById('btn-ally-draw-done').click());
    await sleep(700); // AI待ち中
    const locked = await ev(() => ({
      doneLabel: document.getElementById('btn-ally-draw-done').textContent,
      nameDisabled: document.getElementById('ally-draw-name-input').disabled,
      clearDisabled: document.getElementById('btn-ally-draw-clear').disabled,
      closeDisabled: document.getElementById('btn-ally-draw-close').disabled,
    }));
    check(`${vp.name}: AI待ち中は名前・消去・とじるが止まる`,
      locked && locked.nameDisabled && locked.clearDisabled && locked.closeDisabled
      && locked.doneLabel.includes('AIが絵をみてるよ'), JSON.stringify(locked));
    // 待ち中に描き足しても確定した絵は変わらない(ロック確認は上のdisabled+単体テスト)
    await shot(`${vp.name}-draw-waiting.png`);
    await sleep(2200); // 429応答→リビール
    const reveal = await ev(() => ({
      shown: document.getElementById('ally-draw-reveal').classList.contains('show'),
      features: document.getElementById('ally-draw-reveal-features').textContent,
      name: document.getElementById('ally-draw-reveal-name').textContent,
      apiCalls: window.__ayApiCalls,
      partyAfter: party.length + box.length,
    }));
    // 負荷が高いとリビールは自動送りで閉じた後に読むため、表示文と加入数で判定する
    check(`${vp.name}: 上限429でもルール方式で加入し上限と表示する`,
      reveal && reveal.features.includes('上限（1日5回）')
      && reveal.partyAfter === partyBefore + 1, JSON.stringify(reveal));
    await shot(`${vp.name}-draw-reveal-limit.png`);
    // リビールをタップで進め、会話を送って完了させる
    await ev(() => document.getElementById('ally-draw-reveal').click());
    await sleep(600);
    for (let i = 0; i < 6; i++) {
      const done = await ev(() => window.__ayDone);
      if (done > 0) break;
      await ev(() => { const d = document.getElementById('dialogue-box'); if (d) d.click(); });
      await sleep(500);
    }
    const doneCount = await ev(() => window.__ayDone);
    check(`${vp.name}: 完了コールバックは1回だけ`, doneCount === 1, String(doneCount));

    // --- 食材合成屋: 開いて候補とボタンを確認、閉店で残留なし ---
    await ev(() => {
      try { storyFlags.seenFusionShopMerchantIntro = true; } catch (e) {}
      coins = 1000;
      // 候補確認用に通常仲間を2体仕込む(お絵かき仲間は候補に出ないことも見る)
      const mk = (name, i) => ({ name, level: 5, rarity: 2, hp: 30, maxHp: 30, atk: 8,
        typeRef: ENEMY_TYPES[i], element: ENEMY_TYPES[i].element, equips: { 頭: null, 服: null, 足: null } });
      if (!party.some((f) => f.name === '候補テストA')) party.push(mk('候補テストA', 0));
      if (!box.some((f) => f.name === '候補テストB')) box.push(mk('候補テストB', 1));
      openFusionShop();
    });
    await sleep(900);
    const fusionState = await ev(() => ({
      shown: document.getElementById('fusion-shop-screen').style.display,
      cells: document.querySelectorAll('.fusion-cell').length,
      execLabel: (document.getElementById('btn-fusion-execute') || {}).textContent || '',
      hasTrainerCell: Array.from(document.querySelectorAll('.fusion-cell-name')).some((e) => e.textContent === 'あなた'),
    }));
    check(`${vp.name}: 合成屋が開き候補に主人公がいない`,
      fusionState && fusionState.shown === 'block' && fusionState.cells > 0 && !fusionState.hasTrainerCell,
      JSON.stringify(fusionState));
    await shot(`${vp.name}-fusion.png`);
    await ev(() => document.getElementById('btn-fusion-shop-exit').click());
    await sleep(600);
    const afterClose = await ev(() => ({
      shown: document.getElementById('fusion-shop-screen').style.display,
      confirmOpen: !!window.confirmDialogOpen,
    }));
    check(`${vp.name}: 閉店後に画面・確認が残らない`,
      afterClose && afterClose.shown === 'none' && !afterClose.confirmOpen, JSON.stringify(afterClose));
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
}
console.log(`\n周AY e2e: ${passed} passed, ${failed} failed (screenshots: ${OUT})`);
if (failed > 0) process.exit(1);
