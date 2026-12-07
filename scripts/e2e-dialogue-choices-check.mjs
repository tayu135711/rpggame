// 会話選択肢の会話ボックス内表示 (2026/12/07) の実ブラウザ確認
//   ① バースデーケーキ王への返事: 直前のセリフを見せたままボックス内に選択肢が出る
//   ② 村の老人の聞き返し: 同じ形で出る
//   ③ 弱点確認クイズ: 説明文を見ながら答えられる形で出る
//   ④ 中央のクイズモーダル(#shrine-quiz-modal)は出ない。▼は選択中だけ消える
//   ⑤ ボタン高さ44px以上・ボックスが画面内に収まる (PC 1280x720 / 844x390 / 740x360)
//   ⑥ 実クリックで選ぶとそのトーンの反応行が出る(反応行を飛ばさない)。選択中のボックスクリック/Zキーでは進まない
// 使い方: npm run build のあと node scripts/e2e-dialogue-choices-check.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'e2e-report', 'dialogue-choices');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8993;
const CHROME = process.env.CHROME_PATH || `${process.env.HOME}/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`;
const server = spawn('python3', ['-c',
  `import http.server, functools, sys\n` +
  `handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=sys.argv[1])\n` +
  `http.server.ThreadingHTTPServer(('127.0.0.1', ${PORT}), handler).serve_forever()`,
  path.join(root, 'dist')], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = `http://127.0.0.1:${PORT}/`;

let passed = 0, failed = 0;
const LOG_FILE = path.join(OUT, 'check-progress.log');
fs.writeFileSync(LOG_FILE, '');
function logLine(s) { console.log(s); try { fs.appendFileSync(LOG_FILE, s + '\n'); } catch (e) {} }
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
    // 自分の dist が配信されているか確認(ポート競合で別ワークツリーを掴まないため)
    const marker = await new Promise((resolve) => {
      http.get(BASE, (res) => { let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => resolve(d.includes('dialogue-choice-area'))); }).on('error', () => resolve(false));
    });
    if (!marker) throw new Error('配信内容が自分の dist ではない(ポート競合の疑い)');
  }
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
  const page = await ctx.newPage();
  await page.route('**/*.mp3', (route) => route.abort());
  await page.route('**/*.{png,jpg,jpeg,webp}', (route) => route.abort());
  page.on('pageerror', (e) => logLine('[pageerror] ' + String(e).slice(0, 300)));
  page.on('crash', () => logLine('[crash] renderer crashed'));
  // 会話ボックスの検証に3Dは不要。WebGLを止めて描画ループの負荷を消す
  // (jsdomテストでもWebGL無しで会話は動く。タイトル3Dプレビューは出なくなるだけ)
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') return null;
      return orig.call(this, type, ...rest);
    };
  });
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const evT = (fn, arg, ms = 40000) => Promise.race([
    page.evaluate(fn, arg).catch(() => null),
    sleep(ms).then(() => null),
  ]);
  // スクリーンショットはCDP直撮り(page.screenshotの安定待ちはゲームの常時rAFループと
  // 相性が悪く、高負荷時にフォント読み込み後で止まるため)
  const cdp = await ctx.newCDPSession(page);
  async function shot(file) {
    // フレーム生成を促してから撮る(fromSurface:false でコンポジタ待ちを避ける)。
    // 撮れないまま固まらないようタイムアウトで打ち切り、失敗として記録して進む。
    await evT(() => new Promise((r) => {
      requestAnimationFrame(() => requestAnimationFrame(r));
      setTimeout(r, 3000);
    }), null, 15000);
    const res = await Promise.race([
      cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: false }).catch((e) => ({ error: String(e && e.message || e).slice(0, 160) })),
      sleep(120000).then(() => ({ error: 'captureScreenshot timeout' })),
    ]);
    if (res && res.data) fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
    else logLine('  [FAIL] スクリーンショット取得: ' + path.basename(file) + ' — ' + (res && res.error));
  }

  async function waitFor(condFn, desc, timeoutMs = 120000) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      if (await condFn()) return true;
      await sleep(300);
    }
    throw new Error('タイムアウト: ' + desc);
  }

  // 起動: 会話ボックスはシーン非依存の固定UIなので、スクリプト読み込み後に
  // 実データ(STORY等)で showDialogue を駆動して検証する(3Dシーン起動は不要)。
  // タイトル画面はボックス(z70)より下(z20)だが、クリックの重なりを避けるため隠す。
  // 高負荷環境では domcontentloaded が10分以上来ないことがあるため commit で受け、
  // 読み込み完了は下の evaluate ポーリング(waitFor)で判定する
  await page.goto(BASE, { waitUntil: 'commit', timeout: 600000 });
  await waitFor(async () => await evT(() => (
    typeof showDialogue === 'function'
    && typeof window.advanceDialogue === 'function'
    && !!window.STORY && !!window.STAGE_VILLAGE_DIALOGUES
    && !!document.getElementById('dialogue-box')
    && !!document.getElementById('dialogue-choice-area')
  )), '会話まわりの読み込み', 600000);
  await ev(() => {
    const t = document.getElementById('title-screen'); if (t) t.style.display = 'none';
    document.body.classList.remove('title-screen-active');
    document.body.style.background = '#1d2b3a';
    // rAF は止めない: 止めると会話ボックスのポップインアニメーション(scale .96→1)が
    // 進まずボタン高さが42pxに見え、スクリーンショットの安定待ちも永遠に終わらない。
    // 3D負荷は WebGL 無効化と画像/音声ブロックで既に落としてある。
  });
  await sleep(500);
  await page.setViewportSize({ width: 1280, height: 720 });
  await sleep(500);
  logLine('会話UIの駆動準備ができた');

  // 会話を開始し、選択肢が出るまで読み進める(往復を減らすためページ内ループで進める)
  async function openChoice(linesExpr) {
    const r = await evT((expr) => {
      try {
        window.__cbCount = 0;
        showDialogue(eval(expr), () => { window.__cbCount++; });
        let n = 0;
        while (n++ < 200) {
          if (typeof dialogueChoiceOpen !== 'undefined' && dialogueChoiceOpen) return 'choice';
          if (!(typeof dialogueOpen !== 'undefined' && dialogueOpen)) return 'ended';
          window.advanceDialogue();
        }
        return 'stuck';
      } catch (e) { return 'error: ' + String(e && e.message || e).slice(0, 200); }
    }, linesExpr, 300000);
    if (r !== 'choice') {
      // 駆動evaluateの戻りが遅れても、状態プローブで選択肢表示を確認できれば到達とみなす
      const probe = await evT(() => ({
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : '(undef)',
        choice: typeof dialogueChoiceOpen !== 'undefined' ? dialogueChoiceOpen : '(undef)',
        boxDisplay: (document.getElementById('dialogue-box') || {}).style?.display,
        areaDisplay: (document.getElementById('dialogue-choice-area') || {}).style?.display,
        btns: document.querySelectorAll('#dialogue-choice-options button').length,
        text: ((document.getElementById('dialogue-text') || {}).textContent || '').slice(0, 40),
      }), null, 120000);
      logLine('  [diag] openChoice=' + r + ' state=' + JSON.stringify(probe));
      if (probe && probe.choice === true && probe.btns >= 2) return true;
    }
    return r === 'choice';
  }
  async function drainDialogue() {
    const r = await evT(() => {
      let n = 0;
      while (n++ < 400) {
        if (!(typeof dialogueOpen !== 'undefined' && dialogueOpen)) return 'done';
        if (typeof dialogueChoiceOpen !== 'undefined' && dialogueChoiceOpen) {
          document.querySelector('#dialogue-choice-options button')?.click();
        } else {
          window.advanceDialogue();
        }
      }
      return 'stuck';
    }, null, 120000);
    return r === 'done';
  }
  const measureChoice = () => evT(() => {
    const box = document.getElementById('dialogue-box');
    // ポップイン(scale .96→1)の途中を測らないよう、計測前にアニメーションを完了させる
    if (box) box.getAnimations().forEach((a) => { try { a.finish(); } catch (e) { /* noop */ } });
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
      indicatorDisplay: indicator ? getComputedStyle(indicator).display : '(none)',
      quizDisplay: quiz ? getComputedStyle(quiz).display : '(none)',
      areaDisplay: area ? getComputedStyle(area).display : '(none)',
    };
  });
  function checkLayout(tag, m, expectPrevText) {
    check(`${tag}: 選択肢領域が出ている`, !!m && m.areaDisplay !== 'none' && m.labels.length >= 2, JSON.stringify(m && m.labels));
    if (!m) return;
    check(`${tag}: 中央のクイズモーダルは出ていない`, m.quizDisplay === 'none', m.quizDisplay);
    check(`${tag}: 直前のセリフが見えている`, m.textContent.includes(expectPrevText), m.textContent.slice(0, 60));
    check(`${tag}: 選択肢はセリフの下にある(隠していない)`, m.area.top >= m.text.bottom - 2, `text.bottom=${m.text.bottom} area.top=${m.area.top}`);
    check(`${tag}: ボタン高さが全て44px以上`, m.btnHeights.every(h => h >= 44), JSON.stringify(m.btnHeights.map(h => Math.round(h))));
    check(`${tag}: 会話ボックスが画面内に収まる`, m.box.top >= 0 && m.box.bottom <= m.vh + 1 && m.box.left >= 0 && m.box.right <= m.vw + 1,
      `box=${JSON.stringify({ top: Math.round(m.box.top), bottom: Math.round(m.box.bottom), left: Math.round(m.box.left), right: Math.round(m.box.right) })} vh=${m.vh} vw=${m.vw}`);
    check(`${tag}: ▼は選択中だけ消えている`, m.indicatorDisplay === 'none', m.indicatorDisplay);
  }

  // ① バースデーケーキ王への返事 (PC 1280x720)
  check('①: ケーキ王の選択肢にたどり着く', await openChoice('window.STORY.stage1BossIntro'));
  let m = await measureChoice();
  checkLayout('①PC', m, 'かぶりつきそうに');
  check('①PC: 問いかけが出る', !!m && m.prompt.includes('なんて返事する？') && m.title.includes('バースデーケーキ王'), `${m && m.title} / ${m && m.prompt}`);
  check('①PC: 3トーンの順序', !!m && JSON.stringify(m.labels) === JSON.stringify(['ごちそうは もらっていくよ！', '船の食料を 分けてください', '……いただきます！']), JSON.stringify(m && m.labels));
  await shot(path.join(OUT, '01-cake-pc.png'));
  // 選択中にボックスをクリックしても・Zキーを押しても進まない
  // (force: 高負荷時の安定性チェック回避。実ポインターイベントは通常どおり飛ぶ)
  await page.click('#dialogue-text', { force: true, timeout: 180000 });
  await sleep(300);
  check('①PC: 選択中のボックスクリックで進まない', await evT(() => dialogueChoiceOpen === true));
  await page.keyboard.press('z');
  await sleep(300);
  check('①PC: 選択中のZキーで進まない', await evT(() => dialogueChoiceOpen === true));
  // 実クリックで普通トーン(2番目)を選ぶ → 反応行が出て飛ばされない
  await page.click('#dialogue-choice-options button[data-idx="1"]', { force: true, timeout: 180000 });
  await sleep(400);
  const afterText = await evT(() => (document.getElementById('dialogue-text') || {}).textContent || '');
  check('①PC: 選んだ反応行が出る(飛ばされない)', afterText.includes('船に乗せる食料を 分けてください'), afterText.slice(0, 60));
  check('①PC: 選択後に選択肢領域が閉じる', await evT(() => dialogueChoiceOpen === false && document.getElementById('dialogue-choice-area').style.display === 'none'));
  check('①PC: 最後まで進んで onComplete が1回', await drainDialogue() && (await evT(() => window.__cbCount)) === 1);

  // ② 村の老人 (スマホ横持ち 844x390)
  await page.setViewportSize({ width: 844, height: 390 });
  await sleep(500);
  check('②: 村の老人の選択肢にたどり着く', await openChoice('window.STAGE_VILLAGE_DIALOGUES[1]'));
  m = await measureChoice();
  checkLayout('②844x390', m, '');
  await shot(path.join(OUT, '02-village-phone.png'));
  await page.click('#dialogue-choice-options button[data-idx="2"]', { force: true, timeout: 180000 });
  await sleep(400);
  check('②844x390: 面白トーンの反応が出る', (await evT(() => (document.getElementById('dialogue-text') || {}).textContent || '')).length > 0);
  check('②844x390: 最後まで進んで onComplete が1回', await drainDialogue() && (await evT(() => window.__cbCount)) === 1);

  // ③ 弱点確認クイズ (スマホ横持ち 740x360): 説明文を見ながら答えられる
  await page.setViewportSize({ width: 740, height: 360 });
  await sleep(500);
  check('③: 弱点クイズにたどり着く', await openChoice('window.STORY.weaknessExplainer.concat(window.STORY.weaknessExplainerQuiz)'));
  m = await measureChoice();
  checkLayout('③740x360', m, '特殊必殺技');
  check('③740x360: クイズの問いかけが出る', !!m && m.prompt.includes('弱点になる栄養') && m.title.includes('かくにんクイズ'), `${m && m.title} / ${m && m.prompt}`);
  check('③740x360: 答えの選択肢は2つ', !!m && JSON.stringify(m.labels) === JSON.stringify(['タンパク質', '炭水化物']), JSON.stringify(m && m.labels));
  await shot(path.join(OUT, '03-quiz-phone.png'));
  await page.click('#dialogue-choice-options button[data-idx="0"]', { force: true, timeout: 180000 });
  await sleep(400);
  check('③740x360: 正解の反応が出る', (await evT(() => (document.getElementById('dialogue-text') || {}).textContent || '')).includes('その通り'));
  check('③740x360: 最後まで進んで onComplete が1回', await drainDialogue() && (await evT(() => window.__cbCount)) === 1);

  // ④ ケーキ王をスマホ横持ち 844x390 でも確認(実機スクショと同じ場面)
  await page.setViewportSize({ width: 844, height: 390 });
  await sleep(500);
  check('④: ケーキ王の選択肢にたどり着く', await openChoice('window.STORY.stage1BossIntro'));
  m = await measureChoice();
  checkLayout('④844x390', m, 'かぶりつきそうに');
  await shot(path.join(OUT, '04-cake-phone.png'));
  check('④844x390: 最後まで進んで onComplete が1回', await drainDialogue() && (await evT(() => window.__cbCount)) === 1);
} catch (e) {
  failed++;
  logLine('  [FAIL] 実行エラー: ' + String(e && e.message || e).slice(0, 500));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
logLine(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
