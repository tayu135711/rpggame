// Focused verify: buy / catch-up x2 / tutorial / rod visual / legendary / catch order.
import { chromium } from 'playwright-core';
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'e2e-report', 'fishing-rod-gift');
fs.mkdirSync(outDir, { recursive: true });
const logFile = path.join(outDir, 'verify-focus.log');
fs.writeFileSync(logFile, '');
const log = (s) => { fs.appendFileSync(logFile, s + '\n'); console.log(s); };
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) { pass++; log(`  [PASS] ${name}`); } else { fail++; log(`  [FAIL] ${name} — ${detail}`); } };

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.bin': 'application/octet-stream', '.wasm': 'application/wasm' };
const distDir = path.join(root, 'dist');
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const file = path.join(distDir, p);
  if (!file.startsWith(distDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(8975, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:8975/';
const stage5Save = fs.readFileSync(path.join(root, '..', 'stage5-save.json'), 'utf8');

let browser = null, page = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function launchPage() {
  if (browser) { try { await browser.close(); } catch {} }
  browser = await chromium.launch({ headless: true, executablePath: CHROME, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
  page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  page.on('pageerror', (e) => log(`  [pageerror] ${String(e).slice(0, 160)}`));
}
async function ev(fn, arg) {
  for (let i = 0; i < 3; i++) {
    try {
      const v = await Promise.race([page.evaluate(fn, arg), sleep(60000).then(() => '__timeout__')]);
      if (v !== '__timeout__') return v;
      log('  [ev timeout, retry]');
    } catch (e) {
      log(`  [ev error] ${String(e).slice(0, 120)}`);
      if (String(e).includes('closed') || String(e).includes('Target')) { await launchPage(); await bootIsland(); }
    }
    await sleep(2000);
  }
  return null;
}
async function waitFor(fn, arg, timeoutMs = 120000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) { const v = await ev(fn, arg); if (v) return v; await sleep(1500); }
  return null;
}
async function shot(name) {
  const ok = await Promise.race([page.screenshot({ path: path.join(outDir, name) }).then(() => true).catch(() => false), sleep(25000).then(() => false)]);
  log(`  [shot] ${name} ${ok && fs.existsSync(path.join(outDir, name)) ? 'saved' : 'FAILED'}`);
}
async function bootIsland() {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
  await waitFor(() => !!document.querySelector('#title-start-btn'), null, 120000);
  await ev(() => { const b = document.querySelector('#title-start-btn'); if (b) b.click(); });
  await waitFor(() => typeof window.openIslandOverlay === 'function', null, 120000);
  await ev(() => window.openIslandOverlay());
  await waitFor(() => { try { return eval('islandOverlayOpen') === true; } catch { return false; } }, null, 120000);
  await ev(() => { const m = document.querySelector('#login-bonus-modal'); if (m && m.style.display !== 'none') { const c = m.querySelector('button'); if (c) c.click(); } });
  await sleep(2500);
}
async function ensureIsland() {
  const ok = await ev(() => { try { return eval('islandOverlayOpen') === true && typeof window.grantTakeoRodGift === 'function'; } catch { return false; } });
  if (!ok) { await bootIsland(); }
}
const diagState = () => ev(() => {
  const G = (name) => { try { return eval(name); } catch (e) { return 'ERR:' + String(e).slice(0, 60); } };
  const lb = document.getElementById('login-bonus-modal');
  return {
    tier: G('fishingRodTier'), bait: G('baitCount'),
    gifted: !!(G('storyFlags') && G('storyFlags').takeoRodGifted),
    ready: typeof window.isTakeoRodGiftCatchUpReady === 'function' ? window.isTakeoRodGiftCatchUpReady() : 'nofn',
    dlg: G('dialogueOpen'), dlgName: document.getElementById('dialogue-name')?.textContent || '',
    dlgText: (document.getElementById('dialogue-text')?.textContent || '').slice(0, 40),
    cut: G('openingCutscenePlaying'),
    overlay: G('islandOverlayOpen'),
    lbFlex: !!lb && lb.style.display === 'flex',
    pending: G('dialogueStartPendingCount'),
  };
});
async function runCatchUp(label, timeoutMs = 150000) {
  const t0 = Date.now();
  let sawDialogue = false, sawName = '';
  while (Date.now() - t0 < timeoutMs) {
    const d = await diagState();
    log(`  [diag:${label}] ` + JSON.stringify(d));
    if (d && d.gifted && d.tier === 1) return { sawDialogue, sawName, done: true, d };
    if (d && d.dlg) {
      sawDialogue = true; if (d.dlgName) sawName = d.dlgName;
      await ev(() => {
        const b = document.querySelector('.quiz-option-btn');
        if (b) { b.click(); return; }
        if (typeof window.advanceDialogue === 'function') window.advanceDialogue();
      });
    }
    await sleep(1200);
  }
  return { sawDialogue, sawName, done: false, d: await diagState() };
}

await launchPage();
await ev((s) => localStorage.setItem('capture_rpg_save_v1', s), stage5Save).catch(() => {});
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
await ev((s) => localStorage.setItem('capture_rpg_save_v1', s), stage5Save);
await bootIsland();
log('[boot] island ready');

/* ===== A. buy tier2 ===== */
log('== A. 店で2段階目を買う（ランクアップ演出） ==');
await ensureIsland();
const rowsUnlocked = await ev(() => {
  const G = (name) => eval(name);
  G('fishingRodTier = 1'); window.fishingRodTier = 1;
  G('baitCount = 5'); window.baitCount = 5;
  G('coins = 5000');
  if (typeof openedChestIds !== 'undefined') openedChestIds.add('stage-cleared:9');
  return renderFishingGearShopRows();
});
check('ステージ9クリア後: 600コインで買える行が出る', !!rowsUnlocked && rowsUnlocked.includes('600コインで買う'), String(rowsUnlocked).slice(0, 200));
await ev((html) => {
  let box = document.getElementById('rod-verify-box');
  if (!box) {
    box = document.createElement('div');
    box.id = 'rod-verify-box';
    box.style.cssText = 'position:fixed;left:50%;top:40%;transform:translate(-50%,-50%);z-index:99999;background:#fff8ea;color:#222;padding:16px;border:2px solid #b08968;border-radius:10px;width:460px;';
    document.body.appendChild(box);
  }
  box.innerHTML = '<div style="font-weight:bold;margin-bottom:8px;">つりざお購入欄（ステージ9クリア後）</div>' + html;
}, rowsUnlocked);
await sleep(500);
await shot('rod-shop-row.png');
await ev(() => { document.getElementById('rod-verify-box')?.remove(); });
await ev(() => {
  window.__fanfareCount = 0;
  if (typeof SFX !== 'undefined') { const orig = SFX.fanfare; SFX.fanfare = () => { window.__fanfareCount++; if (orig) orig(); }; }
  buyFishingRod();
});
const buyState = await waitFor(() => {
  const G = (name) => { try { return eval(name); } catch { return undefined; } };
  return G('fishingRodTier') === 2 ? { tier: 2, coins: G('coins'), bait: G('baitCount'), fanfare: window.__fanfareCount || 0 } : null;
}, null, 90000);
check('購入で tier=2・600コイン減・えさ+5', !!buyState && buyState.coins === 4400 && buyState.bait === 10, JSON.stringify(buyState));
check('購入成功でファンファーレが鳴る', !!buyState && buyState.fanfare >= 1, JSON.stringify(buyState));
await shot('rod-rankup.png');

/* ===== B. catch-up Takeo ===== */
log('== B. 追いつき導線（タケオ） ==');
await ensureIsland();
await ev(() => {
  const G = (name) => eval(name);
  G('fishingRodTier = 0'); window.fishingRodTier = 0;
  G('baitCount = 0'); window.baitCount = 0;
  storyFlags.takeoRodGifted = false;
  storyFlags.seenTakeoCurseAftermath = false;
  const s4 = STAGES.find(s => s.no === 4); if (s4) s4.unlocked = true;
  window.checkTakeoRodGiftCatchUp();
});
{
  const r = await runCatchUp('takeo');
  check('追いつき会話が出る（タケオ）', r.sawDialogue, JSON.stringify(r.d));
  check('会話後に竿とえさを受け取る', r.done && r.d.bait === 5, JSON.stringify(r.d));
}

/* ===== C. catch-up SweetPotato ===== */
log('== C. 追いつき導線（タケオ不在→スイートポテト） ==');
await ensureIsland();
await ev(() => {
  const G = (name) => eval(name);
  G('fishingRodTier = 0'); window.fishingRodTier = 0;
  G('baitCount = 0'); window.baitCount = 0;
  storyFlags.takeoRodGifted = false;
  storyFlags.seenTakeoCurseAftermath = true;
  window.checkTakeoRodGiftCatchUp();
});
{
  const r = await runCatchUp('sweet');
  check('タケオ不在時はスイートポテトの会話が出る', r.sawDialogue && (r.sawName.includes('スイートポテト') || r.sawName === ''), `name=${r.sawName} ` + JSON.stringify(r.d));
  check('スイートポテト経由でも受け取れる', r.done && r.d.bait === 5, JSON.stringify(r.d));
}

/* ===== D. tutorial gift dialogue ===== */
log('== D. プレゼント会話→付与（チュートリアル相当） ==');
await ensureIsland();
const tut = await ev(() => {
  const G = (name) => eval(name);
  G('fishingRodTier = 0'); window.fishingRodTier = 0;
  G('baitCount = 0'); window.baitCount = 0;
  storyFlags.takeoRodGifted = false;
  const lines = window.getTakeoRodGiftLines();
  showDialogue(lines, () => { window.grantTakeoRodGift(); });
  return { lineCount: Array.isArray(lines) ? lines.length : -1, firstName: lines && lines[0] ? lines[0].name : null };
});
check('プレゼント会話はタケオの3行', !!tut && tut.lineCount === 3 && tut.firstName === 'タケオ', JSON.stringify(tut));
{
  const r = await runCatchUp('tut', 90000);
  check('プレゼント会話のあと竿とえさを受け取る', r.done && r.d.bait === 5, JSON.stringify(r.d));
}

/* ===== E. rod visual + legendary double catch ===== */
log('== E. 竿の見た目・連釣・虹色カットイン ==');
await ensureIsland();
const rodFx = await ev(() => {
  const G = (name) => eval(name);
  G('fishingRodTier = 3'); window.fishingRodTier = 3;
  if (typeof window.updateFishUI === 'function') window.updateFishUI();
  const modal = document.getElementById('fishing-ring-modal');
  if (modal) modal.style.display = 'flex';
  const el = document.getElementById('fishing-rod-effect');
  let colors = null;
  try {
    window.applyFishingRodTierVisual(3);
    colors = {
      shaft: fishingRod.userData.shaftMat.color.getHexString(),
      reel: fishingRod.userData.reelMat.color.getHexString(),
      line: fishingLine.material.color.getHexString(),
    };
    window.applyFishingRodTierVisual(2);
    colors.shaft2 = fishingRod.userData.shaftMat.color.getHexString();
    colors.reel2 = fishingRod.userData.reelMat.color.getHexString();
    window.applyFishingRodTierVisual(3);
  } catch (e) { colors = 'ERR:' + String(e).slice(0, 120); }
  return { text: el ? el.textContent : null, colors };
});
check('釣り画面に竿の効果が数値で出る', !!rodFx && !!rodFx.text && rodFx.text.includes('レア魚（ブリ・マグロ）2.5倍') && rodFx.text.includes('10%で2匹連釣'), JSON.stringify(rodFx));
check('竿の見た目: 3段階目は金色・2段階目は青＋銀リール', !!rodFx && rodFx.colors && rodFx.colors.shaft === 'f2c230' && rodFx.colors.shaft2 === '3a7bd5' && rodFx.colors.reel2 === 'dfe6ee' && rodFx.colors.line === 'ffe98a', JSON.stringify(rodFx && rodFx.colors));
await sleep(500);
await shot('rod-fishing-screen.png');
await ev(() => { const m = document.getElementById('fishing-ring-modal'); if (m) m.style.display = 'none'; });
const dbl = await ev(() => {
  const origRandom = Math.random;
  Math.random = () => 0.05;
  const before = (typeof fishStock !== 'undefined') ? fishStock.length : -1;
  window.addCaughtFishToStock({ name: 'タイ', sizeCm: 30 });
  Math.random = origRandom;
  window.showFishCatchCutin({ name: 'タイ', sizeCm: 30 });
  const box = document.getElementById('fish-catch-box');
  const count = document.getElementById('fish-catch-food-count');
  return {
    added: (typeof fishStock !== 'undefined') ? fishStock.length - before : -1,
    countText: count ? count.textContent : null,
    legendary: box ? box.classList.contains('fish-legendary-rod') : false,
  };
});
check('連釣で魚が2匹増える', !!dbl && dbl.added === 2, JSON.stringify(dbl));
check('カットインに連釣表示が出る', !!dbl && !!dbl.countText && dbl.countText.includes('2匹連釣'), JSON.stringify(dbl));
check('カットインに虹色の光が付く', !!dbl && dbl.legendary === true, JSON.stringify(dbl));
await sleep(500);
await shot('rod-legendary-cutin.png');
await ev(() => { const m = document.getElementById('fish-catch-modal'); if (m) m.style.display = 'none'; });

/* ===== F. catch order (video bugs) ===== */
log('== F. 実機動画バグ: 釣果の順序・あたり表示・竿名 ==');
await ensureIsland();
const orderSetup = await ev(() => {
  const G = (name) => eval(name);
  G('fishingRodTier = 3'); window.fishingRodTier = 3;
  window.__recipeCalls = [];
  window.onFishCaughtForRecipes = (name, size) => { window.__recipeCalls.push([name, size, performance.now()]); };
  if (typeof window.updateFishUI === 'function') window.updateFishUI();
  const rodStatus = document.getElementById('fishing-rod-status')?.textContent || '';
  G('landFish')(true, { name: 'タイ', sizeCm: 48 });
  return { rodStatus };
});
check('確認パネルの竿名が段階名で分かる', !!orderSetup && orderSetup.rodStatus === 'つりざお（でんせつの）', JSON.stringify(orderSetup));
{
  let sawCutin = false, recipeBeforeClose = null, hintDuring = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    const s = await ev(() => ({
      cutin: document.getElementById('fish-catch-modal')?.style.display === 'flex',
      recipes: (window.__recipeCalls || []).length,
      hint: document.getElementById('fishing-talk-hint')?.style.display || '',
    }));
    if (s && s.cutin) { sawCutin = true; recipeBeforeClose = s.recipes; hintDuring = s.hint; break; }
    if (s && s.hint === 'block') hintDuring = 'block';
    await sleep(500);
  }
  check('結果ダイアログが出る', sawCutin);
  check('ダイアログ表示中はレシピ通知がまだ出ていない', recipeBeforeClose === 0, `recipes=${recipeBeforeClose}`);
  check('演出中は待機プロンプトが出ていない', hintDuring !== 'block', `hint=${hintDuring}`);
  await shot('rod-catch-order.png');
  await ev(() => { document.getElementById('btn-fish-catch-close')?.click(); });
  await sleep(1500);
  const after = await ev(() => ({ recipes: (window.__recipeCalls || []).length, first: (window.__recipeCalls || [])[0] || null }));
  check('ダイアログを閉じた後にレシピ通知が出る', !!after && after.recipes >= 1 && after.first && after.first[0] === 'タイ', JSON.stringify(after));
}
const biteToast = await ev(() => {
  showToast('つりざおを なげた……');
  const before = document.getElementById('toast')?.style.opacity;
  const rod = FISHING_ROD_TIERS[3];
  openFishingRingUI(rod, () => {}, { name: 'アジ', sizeCm: 20 });
  const after = document.getElementById('toast')?.style.opacity;
  const ringVisible = document.getElementById('fishing-ring-modal')?.style.display;
  if (typeof cancelFishing === 'function') cancelFishing();
  return { before, after, ringVisible };
});
check('あたりのゲージ表示で古いトーストが消える', !!biteToast && biteToast.before === '1' && biteToast.after === '0', JSON.stringify(biteToast));

log(`\nRESULT: PASS ${pass} / FAIL ${fail}`);
try { await browser.close(); } catch {}
server.close();
process.exit(fail > 0 ? 1 : 0);
