// 周CQ 確認: ボス会話の選択肢表示と決定キー長押し
//  - 選択肢表示中に話者モデルが主人公側へ移る(前の話者の姿勢が戻る)
//  - 確認ダイアログ・登場カードが keydown repeat で勝手に進まない
// 使い方: npm run build のあと node scripts/e2e-audit-cq-boss-dialogue2.mjs <出力先>
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'audit-cq');
fs.mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME_PATH
  || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`;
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
  page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
  const ev = (fn, arg) => page.evaluate(fn, arg).catch((e) => { console.log('[eval-error] ' + String(e).slice(0, 200)); return null; });
  const saveDump = JSON.parse(fs.readFileSync(path.join(root, '..', '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
  await page.addInitScript((dump) => {
    for (const [k, v] of Object.entries(dump)) { try { localStorage.setItem(k, v); } catch (e) {} }
    try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 })); } catch (e) {}
    try { Element.prototype.requestFullscreen = () => Promise.resolve(); } catch (e) {}
    if (navigator.serviceWorker) {
      navigator.serviceWorker.register = () => Promise.resolve({ scope: location.href, addEventListener() {}, removeEventListener() {}, unregister: () => Promise.resolve(true), update: () => Promise.resolve() });
    }
  }, saveDump);
  await page.goto(BASE, { waitUntil: 'commit', timeout: 120000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
  for (let tries = 0; ; tries++) {
    if (await ev(() => typeof window.openConfirmDialog === 'function' && typeof window.showDialogue === 'function')) break;
    if (tries > 200) throw new Error('ゲームが読み込めない');
    await sleep(1500);
  }
  await sleep(3000);

  // A) 選択肢表示: 話者フックに主人公が伝わり、話者モデルが残らない
  await ev(() => {
    window.__cqHookSpeakers = [];
    window.onDialogueLineShown = (speaker) => { window.__cqHookSpeakers.push(speaker); };
    window.showDialogue([
      { name: 'テストボス', text: 'よく来たな。' },
      {
        choiceTitle: 'テストボスへの へんじ', choicePrompt: 'なんて返事する？',
        choice: [
          { label: '全力でいきます！', tone: 'serious', lines: [{ name: 'あなた', text: '全力でいきます！' }] },
          { label: 'よろしくお願いします', tone: 'normal', lines: [{ name: 'あなた', text: 'よろしくお願いします。' }] },
          { label: 'かっこいい！', tone: 'funny', lines: [{ name: 'あなた', text: 'かっこいい！' }] },
        ],
      },
    ], () => { window.__cqDialogueDone = true; });
  });
  await sleep(800);
  // 1行目を送って選択肢へ(文字送り完了→次へ、の2回)
  await page.keyboard.press('Enter');
  await sleep(400);
  await page.keyboard.press('Enter');
  await sleep(800);
  const choiceState = await ev(() => ({
    choiceOpen: window.dialogueChoiceOpen === true,
    speakers: window.__cqHookSpeakers,
    speakerModel: window.dialogueSpeakerModel ? 'set' : null,
    buttons: document.querySelectorAll('.dialogue-choice-btn').length,
  }));
  check('選択肢が3つ出る', choiceState && choiceState.choiceOpen && choiceState.buttons === 3, JSON.stringify(choiceState));
  check('選択肢表示で話者フックに主人公が伝わる',
    choiceState && choiceState.speakers[choiceState.speakers.length - 1] === 'あなた', JSON.stringify(choiceState));
  check('選択肢表示中に前の話者モデルが残らない',
    choiceState && choiceState.speakerModel === null, JSON.stringify(choiceState));
  await page.screenshot({ path: path.join(OUT, 'pc-1280x720-boss-choice.png'), timeout: 180000 });
  await page.setViewportSize({ width: 740, height: 360 });
  await sleep(1000);
  await page.screenshot({ path: path.join(OUT, 'phone-740x360-boss-choice.png'), timeout: 180000 });
  const phoneState = await ev(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    buttons: Array.from(document.querySelectorAll('.dialogue-choice-btn'))
      .map((b) => { const r = b.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; }),
  }));
  check('740x360で横スクロールが出ず選択肢が収まる',
    phoneState && phoneState.scrollWidth <= phoneState.innerWidth + 1
    && phoneState.buttons.every((b) => b.h >= 36), JSON.stringify(phoneState));
  await page.setViewportSize({ width: 1280, height: 720 });
  await sleep(600);
  // 選択して会話を終わらせる
  await ev(() => document.querySelector('.dialogue-choice-btn')?.click());
  await sleep(600);
  await page.keyboard.press('Enter');
  await sleep(400);
  await page.keyboard.press('Enter');
  await sleep(600);
  check('選択後は反応行を経て会話が終わる', await ev(() => window.__cqDialogueDone === true && window.dialogueOpen !== true));
  await ev(() => { window.onDialogueLineShown = undefined; });

  // B) 確認ダイアログ: repeat では実行されず、押し直しで実行される
  await ev(() => {
    window.__cqConfirmResult = null;
    window.openConfirmDialog({
      message: 'ボスの間へ すすみますか？',
      onYes: () => { window.__cqConfirmResult = 'yes'; },
      onNo: () => { window.__cqConfirmResult = 'no'; },
    });
  });
  await sleep(500);
  await ev(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true }));
  });
  await sleep(400);
  check('確認は長押しrepeatで実行されない',
    await ev(() => window.__cqConfirmResult === null && window.confirmDialogOpen === true));
  await page.keyboard.press('Enter');
  await sleep(500);
  check('確認は押し直しで実行される',
    await ev(() => window.__cqConfirmResult === 'yes' && window.confirmDialogOpen !== true));

  // C) 登場カード: repeat では飛ばず、押し直しで飛ぶ
  await ev(() => {
    window.__cqCardDone = false;
    window.showBossIntroCard(
      { name: 'テストボス', title: '周CQ確認の肩書き', quote: 'よく来たな。' },
      { short: false }, () => { window.__cqCardDone = true; });
  });
  await sleep(700); // スキップ猶予300msを過ぎてから
  await ev(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true }));
  });
  await sleep(400);
  check('登場カードは長押しrepeatで飛ばない',
    await ev(() => window.__cqCardDone === false && window.isBossIntroCardVisible() === true));
  await page.screenshot({ path: path.join(OUT, 'pc-1280x720-boss-card.png'), timeout: 180000 });
  await page.keyboard.press('Enter');
  await sleep(500);
  check('登場カードは押し直しで飛ぶ', await ev(() => window.__cqCardDone === true));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
}
console.log(`\n周CQ e2e: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
