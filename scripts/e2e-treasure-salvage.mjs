// お宝引き上げミニゲームの実画面確認 (2026/12/09 追加)
// ローカル配信した実ゲームでミニゲームを開く。描画ループの負荷で実時間が
// 伸びる環境のため、進行はシミュレーション関数を直接刻んで確認し、
// 長押し入力の配線はポインタ操作で別途確認する。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const outDir = path.join(root, 'e2e-report', 'treasure-salvage');
fs.mkdirSync(outDir, { recursive: true });

const PORT = 8993;
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.join(dist, p);
  if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(PORT, r));

const sailingJs = fs.readFileSync(path.join(dist, 'js', 'sailing.js'), 'utf8');
if (!sailingJs.includes('sailStartSalvage')) throw new Error('配信JSに引き上げミニゲームがありません (別作業の配信の可能性)');

let passed = 0, failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
};

const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });


async function ev(page, fn, arg) {
  for (let i = 0; i < 6; i++) {
    try { return await page.evaluate(fn, arg); } catch (e) {
      if (!String(e).includes('Execution context was destroyed') && !String(e).includes('Target closed')) throw e;
      await page.waitForTimeout(3000);
      for (let j = 0; j < 30; j++) {
        const ok = await page.evaluate(() => typeof window.sailStartSalvage === 'function').catch(() => false);
        if (ok) break;
        await page.waitForTimeout(2000);
      }
      await page.evaluate(() => { const b = document.getElementById('boot-loading-screen'); if (b) b.style.display = 'none'; }).catch(() => {});
      const open = await page.evaluate(() => { const o = document.getElementById('sail-salvage-overlay'); return !!o && o.style.display === 'flex'; }).catch(() => false);
      if (!open) await page.evaluate(() => window.sailStartSalvage('t1a')).catch(() => {});
    }
  }
  throw new Error('evaluate retry exhausted');
}

for (const vp of [{ name: 'pc1280', width: 1280, height: 720 }, { name: 'phone740', width: 740, height: 360 }]) {
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
  page.on('pageerror', e => console.log('  [pageerror]', String(e).slice(0, 160)));
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  let ready = false;
  for (let i = 0; i < 45 && !ready; i++) {
    ready = await ev(page, () => typeof window.sailStartSalvage === 'function').catch(() => false);
    if (!ready) await page.waitForTimeout(2000);
  }
  if (!ready) throw new Error('sailStartSalvage が読み込まれませんでした');
  await ev(page, () => { const b = document.getElementById('boot-loading-screen'); if (b) b.style.display = 'none'; });
  await page.waitForTimeout(6000);

  await ev(page, () => window.sailStartSalvage('t1a'));
  await page.waitForTimeout(500);
  const opened = await ev(page, () => document.getElementById('sail-salvage-overlay').style.display === 'flex');
  check(`${vp.name}: ミニゲームが開く`, opened);

  // 長押し入力の配線: ポインタで押している間、張りが増える
  const box = await ev(page, () => { const el = document.getElementById('sail-salvage-hold'); el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1200);
  const holdingNow = await ev(page, () => window.sailSalvageDebug().holding);
  // ヘッドレス環境では rAF がほぼ止まるため、張りの増加は刻みで確認する
  const tensionStepped = await ev(page, () => { const d = window.sailSalvageDebug(); d.step(d.state, 1, d.holding, Math.random); return d.state.tension; });
  await page.mouse.up();
  const holdingAfter = await ev(page, () => window.sailSalvageDebug().holding);
  check(`${vp.name}: 長押しで巻き状態になり張りが増える`, holdingNow === true && tensionStepped > 1 && holdingAfter === false, `holding=${holdingNow} tension=${tensionStepped} after=${holdingAfter}`);

  // 押しっぱなし相当の刻みでロープ切断→再挑戦表示
  await ev(page, () => {
    window.sailSalvageDebug().state.tension = 95;
    sailSalvageState.waveTimer = 999;
    sailSalvageStep(sailSalvageState, 1, true, Math.random);
    sailSalvageRender();
  });
  await page.waitForTimeout(300);
  const failedShown = await ev(page, () => document.getElementById('sail-salvage-status').textContent.includes('ロープが切れた')
    && document.getElementById('sail-salvage-retry').style.display !== 'none');
  check(`${vp.name}: 張りすぎでロープが切れて再挑戦が出る`, failedShown);
  const flagAfterFail = await ev(page, () => !!(window.storyFlags && window.storyFlags.treasure_t1a));
  check(`${vp.name}: 失敗しても取得フラグは立たない`, !flagAfterFail);
  await page.screenshot({ timeout: 60000, path: `${outDir}/${vp.name}-failed.png` }).catch(() => {});

  // 再挑戦→張りを見て緩める刻みで成功
  await ev(page, () => document.getElementById('sail-salvage-retry').click());
  await page.waitForTimeout(300);
  const success = await ev(page, () => {
    let t = 0;
    while (sailSalvageState && sailSalvageState.status === 'playing' && t < 300) {
      const holding = window.sailSalvageDebug().state.tension < 70 && !sailSalvageState.waveWarning;
      sailSalvageStep(sailSalvageState, 0.05, holding, Math.random);
      t += 0.05;
    }
    return sailSalvageState ? sailSalvageState.status : 'none';
  });
  check(`${vp.name}: 張りを見て緩めれば成功する`, success === 'success', `status=${success}`);
  // 成功後の閉じ→回収は実ループ側の setTimeout で進む。状態を成功に保ったまま待つ
  await ev(page, () => { window.sailSalvageDebug().render(); });
  // 成功後の閉じ→回収は描画ループ経由のため、環境が遅い場合は待ってから見る
  let flagAfterSuccess = false;
  for (let i = 0; i < 20 && !flagAfterSuccess; i++) {
    await page.waitForTimeout(1500);
    flagAfterSuccess = await ev(page, () => !!(window.storyFlags && window.storyFlags.treasure_t1a));
  }
  check(`${vp.name}: 成功で取得フラグが立つ`, flagAfterSuccess);
  await page.screenshot({ timeout: 60000, path: `${outDir}/${vp.name}-success.png` }).catch(() => {});

  // レイアウト確認
  await ev(page, () => { if (window.storyFlags) window.storyFlags.treasure_t1a = false; window.sailStartSalvage('t1a'); });
  await page.waitForTimeout(500);
  const layout = await ev(page, () => {
    const panel = document.querySelector('.sail-salvage-panel').getBoundingClientRect();
    const hold = document.getElementById('sail-salvage-hold').getBoundingClientRect();
    return { panelBottom: panel.bottom, panelRight: panel.right, holdHeight: hold.height, vh: innerHeight, vw: innerWidth };
  });
  check(`${vp.name}: パネルが画面内に収まる`, layout.panelBottom <= layout.vh + 1 && layout.panelRight <= layout.vw + 1, JSON.stringify(layout));
  check(`${vp.name}: 長押しボタンが押しやすい高さ`, layout.holdHeight >= 44, `h=${layout.holdHeight}`);
  await page.screenshot({ timeout: 60000, path: `${outDir}/${vp.name}-playing.png` }).catch(() => {});
  await ev(page, () => document.getElementById('sail-salvage-cancel').click());
  await page.close();
}

await browser.close();
server.close();
console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
