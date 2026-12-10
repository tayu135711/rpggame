// 島オーバーレイ残留の根治 (2026/12/10) の実画面確認
// ローカル配信した実ゲームで、ステージセットアップの例外・古い閉じ処理・
// 出迎えタイマーの誤発火が島表示を残さないことを確認する。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const outDir = path.join(root, 'e2e-report', 'island-overlay-residue');
fs.mkdirSync(outDir, { recursive: true });

const PORT = 8992;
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

const islandJs = fs.readFileSync(path.join(dist, 'js', 'island-stage.js'), 'utf8');
if (!islandJs.includes('ステージへ行けなかった')) throw new Error('配信JSに島オーバーレイ残留の修正がありません (別作業の配信の可能性)');

let passed = 0, failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
};

const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });

const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', e => console.log('  [pageerror]', String(e).slice(0, 160)));
await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
async function ev(fn, arg) {
  for (let i = 0; i < 8; i++) {
    try { return await page.evaluate(fn, arg); } catch (e) {
      if (!String(e).includes('Execution context was destroyed') && !String(e).includes('Target closed')) throw e;
      await page.waitForTimeout(3000);
      // 遷移後の再読み込みが終わるまで待つ
      for (let j = 0; j < 30; j++) {
        const ok = await page.evaluate(() => typeof window.openIslandOverlay === 'function').catch(() => false);
        if (ok) break;
        await page.waitForTimeout(2000);
      }
      await page.evaluate(() => { const b = document.getElementById('boot-loading-screen'); if (b) b.style.display = 'none'; }).catch(() => {});
    }
  }
  throw new Error('evaluate retry exhausted');
}
let ready = false;
for (let i = 0; i < 45 && !ready; i++) {
  ready = await ev(() => typeof window.openIslandOverlay === 'function' && typeof window.playDepartureCutscene === 'function').catch(() => false);
  if (!ready) await page.waitForTimeout(2000);
}
if (!ready) throw new Error('ゲームが読み込まれませんでした');
await ev(() => { const b = document.getElementById('boot-loading-screen'); if (b) b.style.display = 'none'; });
await page.waitForTimeout(4000);
// 起動直後の再読み込みが済んだことをもう一度確かめる
for (let i = 0; i < 30; i++) {
  const ok = await ev(() => typeof window.playDepartureCutscene === 'function').catch(() => false);
  if (ok) break;
  await page.waitForTimeout(2000);
}

// 島にいる状態を作る(出発カットシーンはスキップ可能にしておく)
await ev(() => {
  if (typeof storyFlags !== 'undefined') { storyFlags.departureCutsceneSeen = true; storyFlags.sendoff_stage1 = true; }
  window.openIslandOverlay();
});
await page.waitForTimeout(1500);
const onIsland = await ev(() => document.getElementById('island-overlay').style.display !== 'none');
check('島が表示されている', onIsland);

// --- A: セットアップ例外で島へ戻る ---
await ev(() => {
  window.__origSetupStage1 = window.setupStage1;
  window.setupStage1 = () => { throw new Error('e2e simulated setup failure'); };
  window.playDepartureCutscene(window.setupStage1, 1);
});
await page.waitForTimeout(800);
await page.mouse.down(); await page.mouse.up(); // スキップ
await page.waitForTimeout(2500);
const afterFail = await ev(() => ({
  island: document.getElementById('island-overlay').style.display,
  cutscene: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
  toast: (document.getElementById('toast')?.textContent || ''),
}));
check('セットアップ失敗で島に戻る', afterFail.island !== 'none', JSON.stringify(afterFail));
check('セットアップ失敗で操作ロックが解ける', afterFail.cutscene === false, JSON.stringify(afterFail));
check('セットアップ失敗がトーストで分かる', afterFail.toast.includes('ステージへ行けなかった'), JSON.stringify(afterFail));
await page.screenshot({ path: path.join(outDir, 'setup-failure-recovery.png') }).catch(() => {});

// --- B: 復旧後に通常出発できる ---
await ev(() => {
  window.setupStage1 = window.__origSetupStage1;
  window.playDepartureCutscene(window.setupStage1, 1);
});
await page.waitForTimeout(800);
await page.mouse.down(); await page.mouse.up(); // スキップ
await page.waitForTimeout(3500);
const inStage = await ev(() => ({
  island: document.getElementById('island-overlay').style.display,
  stageNo: typeof currentStageNo !== 'undefined' ? currentStageNo : null,
}));
check('復旧後に通常出発できる(島が隠れる)', inStage.island === 'none', JSON.stringify(inStage));
check('ステージ1に入っている', inStage.stageNo === 1, JSON.stringify(inStage));

// --- C: ステージ中に店の閉じ処理が走っても島は再表示されない ---
await ev(() => { if (typeof closeItemShop === 'function') closeItemShop(); });
await page.waitForTimeout(600);
const afterShopClose = await ev(() => document.getElementById('island-overlay').style.display);
check('店の閉じ処理で島が再表示されない', afterShopClose === 'none', afterShopClose);

// --- D: 出迎えタイマーは島を出ていたら会話を出さない ---
await ev(() => {
  if (typeof storyFlags !== 'undefined') delete storyFlags.welcomed_stage1;
  if (typeof openedChestIds !== 'undefined') openedChestIds.add('stage-cleared:1');
  window.openIslandOverlay();
  if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
});
await page.waitForTimeout(1800);
const welcome = await ev(() => ({
  dialogue: typeof dialogueOpen !== 'undefined' ? dialogueOpen : null,
  welcomed: typeof storyFlags !== 'undefined' ? !!storyFlags.welcomed_stage1 : null,
  text: (document.getElementById('dialogue-text')?.textContent || ''),
}));
// 他の島イベント(店紹介など)の会話は対象外。出迎えの文言が出ていないことで判定する
check('島を出たら出迎え会話は出ない', !welcome.text.includes('おかえりなさい'), JSON.stringify(welcome));
check('出迎えの既読フラグも立たない', welcome.welcomed === false, JSON.stringify(welcome));

await browser.close();
server.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
