// 会話選択肢の会話ボックス内表示 (2026/12/07) のレイアウト確認(軽量ハーネス)
//   フルゲーム起動の E2E (e2e-dialogue-choices-check.mjs) は高負荷環境では
//   evaluate が飢餓して完走できないことがある。こちらは dist の実HTML+実CSSを
//   読み込み、ゲームのJSバンドルだけ止めて、openDialogueChoice と同じDOM操作で
//   選択肢表示状態を再現し、実レイアウト(ボタン高さ44px・画面内収まり・
//   セリフの下に積む・▼非表示・実クリック到達)を測る。
//   会話ロジック(分岐・ボイス・送り競合)は test/test_dialogue_choices.js が
//   本物の story.ts で検証している。本ハーネスはレイアウト専用。
// 使い方: npm run build のあと node scripts/e2e-dialogue-choices-layout.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'dialogue-choices');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8995;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-c',
  `import http.server, functools, sys\n` +
  `handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=sys.argv[1])\n` +
  `http.server.ThreadingHTTPServer(('127.0.0.1', ${PORT}), handler).serve_forever()`,
  path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log('  [PASS] ' + name); }
  else { failed++; console.log('  [FAIL] ' + name + (detail ? ' — ' + detail : '')); }
}

// story.ts の実データ(stage1BossIntro / STAGE_VILLAGE_DIALOGUES[1] / weaknessExplainerQuiz)
const CASES = [
  {
    tag: 'cake-pc', file: '01-cake-pc.png', viewport: { width: 1280, height: 720 },
    name: 'あなた', prevText: 'つ、つい かぶりつきそうに……。だって すっごく美味しそうで……！',
    title: 'バースデーケーキ王への へんじ', prompt: 'なんて返事する？',
    labels: ['ごちそうは もらっていくよ！', '船の食料を 分けてください', '……いただきます！'],
    clickIdx: 1,
  },
  {
    tag: 'village-phone', file: '02-village-phone.png', viewport: { width: 844, height: 390 },
    name: '村の老人', prevText: 'すまんが、若いの。奥を見てきてくれんか。',
    title: '村の老人への へんじ', prompt: 'なんて返事する？',
    labels: ['まかせてください！ 必ず何とかします', '分かりました。見てきます', '帰りにケーキ、もらえますか？'],
    clickIdx: 2,
  },
  {
    tag: 'quiz-phone', file: '03-quiz-phone.png', viewport: { width: 740, height: 360 },
    name: 'タケオ', prevText: '甘いものは タンパク質が不足しがちだ。胃袋にためた栄養で「特殊必殺技」を押すと、弱点に刺さって よく効くぞ。',
    title: 'タケオの かくにんクイズ', prompt: 'お菓子（甘いもの）の化け物の弱点になる栄養は、どっちだと思う？',
    labels: ['タンパク質', '炭水化物'],
    clickIdx: 0,
  },
  {
    tag: 'cake-phone', file: '04-cake-phone.png', viewport: { width: 844, height: 390 },
    name: 'あなた', prevText: 'つ、つい かぶりつきそうに……。だって すっごく美味しそうで……！',
    title: 'バースデーケーキ王への へんじ', prompt: 'なんて返事する？',
    labels: ['ごちそうは もらっていくよ！', '船の食料を 分けてください', '……いただきます！'],
    clickIdx: 0,
  },
];

let browser = null;
try {
  for (;;) {
    const ok = await new Promise((resolve) => {
      const req = http.get(BASE, (res) => { res.resume(); resolve(res.statusCode === 200); });
      req.on('error', () => resolve(false));
      req.setTimeout(3000, () => { req.destroy(); resolve(false); });
    });
    if (ok) break;
    await sleep(500);
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    timeout: 300000,
  });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  // ゲームのJSバンドルと重い素材は止める(実HTML+実CSSのレイアウトだけ測る)
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.route('**/*.mp3', (route) => route.abort());
  await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
  await page.goto(BASE, { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#dialogue-choice-area', { state: 'attached', timeout: 60000 });
  await page.evaluate(() => {
    const t = document.getElementById('title-screen'); if (t) t.style.display = 'none';
    document.body.classList.remove('title-screen-active');
    document.body.style.background = '#1d2b3a';
    // 撮影の邪魔になる常時表示UIは隠す(会話ボックスのレイアウトには影響しない)
    document.querySelectorAll('#hud, #island-menu, #minimap-wrap').forEach((el) => { el.style.display = 'none'; });
    // ゲームJSを止めているため起動オーバーレイが消えない。クリックを塞ぐので隠す
    document.querySelectorAll('#boot-loading, .effect-overlay').forEach((el) => { el.style.display = 'none'; });
  });

  for (const c of CASES) {
    await page.setViewportSize(c.viewport);
    await sleep(300);
    // openDialogueChoice と同じDOM操作で選択肢表示状態を再現する
    await page.evaluate((c) => {
      const box = document.getElementById('dialogue-box');
      document.body.classList.add('dialogue-active');
      box.style.display = 'block';
      // story.ts の行表示と同じく、話者名の行を flex で出す(顔アイコンは素材なしのため非表示のまま)
      const nameEl = document.getElementById('dialogue-name');
      nameEl.textContent = c.name; nameEl.style.display = 'block';
      document.getElementById('dialogue-name-row').style.display = 'flex';
      document.getElementById('dialogue-text').textContent = c.prevText;
      const titleEl = document.getElementById('dialogue-choice-title');
      titleEl.textContent = c.title; titleEl.style.display = 'block';
      const promptEl = document.getElementById('dialogue-choice-prompt');
      promptEl.textContent = c.prompt; promptEl.style.display = 'block';
      const indicatorEl = document.getElementById('dialogue-next-indicator');
      if (indicatorEl) indicatorEl.style.display = 'none';
      const optsEl = document.getElementById('dialogue-choice-options');
      optsEl.innerHTML = '';
      window.__clickedIdx = -1;
      c.labels.forEach((label, i) => {
        const btn = document.createElement('button');
        btn.className = 'btn dialogue-choice-btn';
        btn.dataset.idx = String(i);
        btn.textContent = label;
        btn.addEventListener('click', (e) => { e.stopPropagation(); window.__clickedIdx = i; });
        optsEl.appendChild(btn);
      });
      box.classList.add('choice-open');
      document.getElementById('dialogue-choice-area').style.display = 'block';
      box.getAnimations().forEach((a) => { try { a.finish(); } catch (e) { /* noop */ } });
    }, c);
    await sleep(300);
    const m = await page.evaluate(() => {
      const box = document.getElementById('dialogue-box');
      const area = document.getElementById('dialogue-choice-area');
      const text = document.getElementById('dialogue-text');
      const indicator = document.getElementById('dialogue-next-indicator');
      const quiz = document.getElementById('shrine-quiz-modal');
      const btns = [...document.querySelectorAll('#dialogue-choice-options button')];
      const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, height: b.height, width: b.width }; };
      return {
        vw: window.innerWidth, vh: window.innerHeight,
        box: r(box), area: r(area), text: r(text),
        textContent: text ? text.textContent : '',
        title: (document.getElementById('dialogue-choice-title') || {}).textContent || '',
        prompt: (document.getElementById('dialogue-choice-prompt') || {}).textContent || '',
        labels: btns.map(b => b.textContent),
        btnHeights: btns.map(b => b.getBoundingClientRect().height),
        btnWidths: btns.map(b => b.getBoundingClientRect().width),
        indicatorDisplay: indicator ? getComputedStyle(indicator).display : '(none)',
        quizDisplay: quiz ? getComputedStyle(quiz).display : '(none)',
        areaDisplay: area ? getComputedStyle(area).display : '(none)',
        boxScrollH: box ? box.scrollHeight : 0, boxClientH: box ? box.clientHeight : 0,
      };
    });
    check(`${c.tag}: 選択肢領域が出ている`, m.areaDisplay !== 'none' && m.labels.length === c.labels.length, JSON.stringify(m.labels));
    check(`${c.tag}: 中央のクイズモーダルは出ていない`, m.quizDisplay === 'none', m.quizDisplay);
    check(`${c.tag}: 直前のセリフが見えている`, m.textContent === c.prevText, m.textContent.slice(0, 40));
    check(`${c.tag}: 問いかけと題が出る`, m.title === c.title && m.prompt === c.prompt, `${m.title} / ${m.prompt}`);
    check(`${c.tag}: 選択肢の順序`, JSON.stringify(m.labels) === JSON.stringify(c.labels), JSON.stringify(m.labels));
    check(`${c.tag}: 選択肢はセリフの下にある(隠していない)`, m.area.top >= m.text.bottom - 2, `text.bottom=${m.text.bottom} area.top=${m.area.top}`);
    check(`${c.tag}: ボタン高さが全て44px以上`, m.btnHeights.every(h => h >= 44), JSON.stringify(m.btnHeights.map(h => Math.round(h))));
    check(`${c.tag}: 会話ボックスが画面内に収まる`, m.box.top >= 0 && m.box.bottom <= m.vh + 1 && m.box.left >= 0 && m.box.right <= m.vw + 1,
      `box=${JSON.stringify({ top: Math.round(m.box.top), bottom: Math.round(m.box.bottom), left: Math.round(m.box.left), right: Math.round(m.box.right) })} vh=${m.vh} vw=${m.vw}`);
    check(`${c.tag}: ▼は選択中だけ消えている`, m.indicatorDisplay === 'none', m.indicatorDisplay);
    console.log(`  [info] ${c.tag}: box ${Math.round(m.box.width)}x${Math.round(m.box.height)} / viewport ${m.vw}x${m.vh}, 占有率(高さ) ${(100 * m.box.height / m.vh).toFixed(1)}%, scroll ${m.boxScrollH}/${m.boxClientH}`);
    await page.screenshot({ path: path.join(OUT, c.file) });
    // 実クリックがボタンに届く
    await page.click(`#dialogue-choice-options button[data-idx="${c.clickIdx}"]`, { timeout: 30000 });
    await sleep(200);
    const clicked = await page.evaluate(() => window.__clickedIdx);
    check(`${c.tag}: 実クリックが選択肢ボタンに届く`, clicked === c.clickIdx, `clicked=${clicked}`);
  }
} catch (e) {
  failed++;
  console.log('  [FAIL] 実行エラー: ' + String(e && e.message || e).slice(0, 500));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
