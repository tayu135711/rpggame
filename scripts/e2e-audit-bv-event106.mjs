// 周BV 確認: イベント106「証拠で解く栄養村」中断/再開/終了後復帰(2巡目)
//  - 画面遷移のたびに焦点が body へ落ち、Tab が「やめて島にもどる」から
//    始まらないか(決定キーの誤操作で胃袋を失わないか)
//  - タップ移動の行き先が家・集会所の中や画面端のとき、壁際で歩行ポーズの
//    まま止まらずに待機へ戻るか
//  - 証拠を調べたあと探索へ戻っても、向き・位置・集めた証拠が残るか
//  - 突きつけの誤答で同じ選択肢に焦点が残り、正答→解決→島復帰で
//    オーバーレイ・入力が残らないか(報酬の二重付与なし)
// 使い方: npm run build のあと node scripts/e2e-audit-bv-event106.mjs <出力先>
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || path.join(root, 'e2e-report', 'audit-bv');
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

const shot = async (pg, name) => { try { await pg.screenshot({ path: path.join(OUT, name), timeout: 180000 }); } catch (e) { console.log('[shot-error] ' + name + ' ' + String(e).slice(0, 120)); } };
let browser = null;
try {
  browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage', '--mute-audio'],
  });
  const saveDump = JSON.parse(fs.readFileSync(path.join(root, '..', '..', 'playthrough-run', 'save-ending.json'), 'utf8'));
  const openGame = async (viewport) => {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('[pageerror] ' + String(e).slice(0, 200)));
    await page.addInitScript((dump) => {
      for (const [k, v] of Object.entries(dump)) { try { localStorage.setItem(k, v); } catch (e) {} }
      try { localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 })); } catch (e) {}
      try { Element.prototype.requestFullscreen = () => Promise.resolve(); } catch (e) {}
      if (navigator.serviceWorker) {
        navigator.serviceWorker.register = () => Promise.resolve({ scope: location.href, addEventListener() {}, removeEventListener() {}, unregister: () => Promise.resolve(true), update: () => Promise.resolve() });
      }
    }, saveDump);
    await page.goto(BASE, { waitUntil: 'commit', timeout: 120000 }).catch((e) => console.log('[goto] ' + String(e).slice(0, 120)));
    const ev = (fn, arg) => page.evaluate(fn, arg).catch((e) => { console.log('[eval-error] ' + String(e).slice(0, 300)); return null; });
    for (let tries = 0; ; tries++) {
      if (await ev(() => typeof window.openNutritionTrialEvent === 'function' && !!document.getElementById('btn-title-continue'))) break;
      if (tries > 200) throw new Error('ゲームが読み込めない');
      await sleep(1500);
    }
    await sleep(2500);
    await ev(() => document.getElementById('btn-title-continue')?.click());
    await sleep(3500);
    return { ctx, page, ev };
  };


  // 歩行が止まるか、位置が変わらないまま歩行が残るまで待つ(swiftshaderは遅い)
  const waitWalkSettle = async (evFn) => {
    let lastPos = '', sameCount = 0, state = null;
    for (let i = 0; i < 90; i++) {
      await sleep(1000);
      state = await evFn(() => {
        const p = document.querySelector('[data-nt-player]');
        return { walking: p?.classList.contains('walking'), left: p?.style.left, top: p?.style.top };
      });
      if (!state || !state.walking) break;
      const pos = `${state.left}/${state.top}`;
      sameCount = pos === lastPos ? sameCount + 1 : 0;
      lastPos = pos;
      if (sameCount >= 3) break;
    }
    return state;
  };


  const tapField = async (evFn, fx, fy) => {
    await evFn(([x, y]) => {
      const f = document.querySelector('[data-nt-field]');
      if (!f) return;
      const r = f.getBoundingClientRect();
      f.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + r.width * x, clientY: r.top + r.height * y }));
    }, [fx, fy]);
  };

  const { ctx, page, ev } = await openGame({ width: 1280, height: 720 });
  // 短い形(2回目以降)で開く。クリア回数を固定して variant を決める
  const coinsBefore = await ev(() => {
    const g = window.getEventGardenSaveState ? window.getEventGardenSaveState() : null;
    if (g) { g.nutritionTrialClears = 1; window.restoreEventGardenSaveState(g); }
    window.openNutritionTrialEvent();
    return window.coins;
  });
  await sleep(800);
  check('イベント106が開く', await ev(() => !!document.getElementById('nutrition-trial-overlay')));
  await shot(page, 'bv-01-testimonies-pc.png');

  // 証言の詳細を開く(焦点が同じ行に残るか)
  const detailFocus = await ev(() => {
    const row = document.querySelector('[data-nt-action="detail"][data-nt-id="1"]');
    row?.focus(); row?.click();
    const a = document.activeElement;
    return a ? `${a.dataset?.ntAction || a.id || a.tagName}:${a.dataset?.ntId || ''}` : 'none';
  });
  check('証言をくわしく聞いても焦点が同じ行に残る', detailFocus === 'detail:1', `active=${detailFocus}`);

  // 証拠集めへ
  await ev(() => document.querySelector('[data-nt-action="to-evidence"]')?.click());
  await sleep(1200);
  check('証拠探索(3D)が出る', await ev(() => !!document.querySelector('[data-nt-field-canvas]')));
  await shot(page, 'bv-02-field-pc.png');

  // 集会所(建物の中)をタップ: 壁際で歩行ポーズが残らないか
  // (描画が遅い環境でも測れるよう、まず集会所の手前まで歩いてからタップ)
  await tapField(ev, 0.5, 0.32);
  await waitWalkSettle(ev);
  await tapField(ev, 0.5, 0.12);
  const stuck = await waitWalkSettle(ev);
  check('建物の中をタップしても壁際で歩行ポーズが残らない', stuck && !stuck.walking, JSON.stringify(stuck));
  await shot(page, 'bv-03-field-wall-pc.png');

  // 画面端の外側寄りをタップしても待機へ戻るか
  await tapField(ev, 0.08, 0.90);
  await waitWalkSettle(ev);
  await tapField(ev, 0.01, 0.98);
  const edgeState = await waitWalkSettle(ev);
  const edge = edgeState?.walking;
  check('画面端をタップしても歩行ポーズが残らない', edge === false, `walking=${edge}`);

  // 証拠スポットへ歩いて調べる→つづけるで位置と収集が残るか
  // スポットは (16,34)(84,34)(16,76)(84,76)。左下スポットへタップ移動
  await ev(() => {
    const f = document.querySelector('[data-nt-field]');
    const r = f.getBoundingClientRect();
    f.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + r.width * 0.16, clientY: r.top + r.height * 0.76 }));
  });
  let prompt = null;
  for (let i = 0; i < 90; i++) {
    await sleep(500);
    prompt = await ev(() => document.querySelector('[data-nt-prompt] [data-nt-action="collect"]')?.dataset.ntId || null);
    if (prompt) break;
  }
  check('証拠に近づくと調べるボタンが出る', !!prompt, `prompt=${prompt}`);
  const posBefore = await ev(() => {
    const p = document.querySelector('[data-nt-player]');
    return { left: p?.style.left, top: p?.style.top };
  });
  await ev(() => document.querySelector('[data-nt-prompt] [data-nt-action="collect"]')?.click());
  await sleep(600);
  const foundFocus = await ev(() => document.activeElement?.dataset?.ntAction || document.activeElement?.tagName);
  check('証拠を見つけた画面では「つづける」に焦点がある', foundFocus === 'to-evidence', `active=${foundFocus}`);
  await shot(page, 'bv-04-found-pc.png');
  await ev(() => document.querySelector('.nutrition-trial-foot [data-nt-action="to-evidence"]')?.click());
  await sleep(1000);
  const resumed = await ev(() => {
    const p = document.querySelector('[data-nt-player]');
    return {
      left: p?.style.left, top: p?.style.top,
      got: document.querySelectorAll('.nt-field-hud-item.got').length,
      lead: document.querySelector('.nutrition-trial-lead')?.textContent || '',
    };
  });
  check('探索へ戻っても位置と集めた証拠が残る',
    resumed && resumed.left === posBefore.left && resumed.top === posBefore.top && resumed.got === 1,
    JSON.stringify({ posBefore, resumed }));

  // 残りを集めて突きつけへ(スポットを順にタップ)
  for (const [fx, fy] of [[0.84, 0.76], [0.84, 0.34], [0.16, 0.34]]) {
    await ev(([x, y]) => {
      const f = document.querySelector('[data-nt-field]');
      if (!f) return;
      const r = f.getBoundingClientRect();
      f.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + r.width * x, clientY: r.top + r.height * y }));
    }, [fx, fy]);
    for (let i = 0; i < 120; i++) {
      await sleep(500);
      const id = await ev(() => document.querySelector('[data-nt-prompt] [data-nt-action="collect"]')?.dataset.ntId || null);
      if (id) {
        await ev(() => document.querySelector('[data-nt-prompt] [data-nt-action="collect"]')?.click());
        await sleep(500);
        await ev(() => document.querySelector('.nutrition-trial-foot [data-nt-action="to-evidence"]')?.click());
        await sleep(800);
        break;
      }
    }
  }
  const allGot = await ev(() => document.querySelectorAll('.nt-field-hud-item.got').length);
  check('証拠を全部集められる', allGot === 4, `got=${allGot}`);
  // 集会所へ戻る
  await ev(() => {
    const f = document.querySelector('[data-nt-field]');
    const r = f.getBoundingClientRect();
    f.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + r.width * 0.5, clientY: r.top + r.height * 0.24 }));
  });
  let confront = false;
  for (let i = 0; i < 120; i++) {
    await sleep(500);
    confront = await ev(() => !!document.querySelector('[data-nt-prompt] [data-nt-action="to-confront"]'));
    if (confront) break;
  }
  check('全部集めると議論の場へ戻れる', confront);
  await ev(() => document.querySelector('[data-nt-prompt] [data-nt-action="to-confront"]')?.click());
  await sleep(1500);
  check('突きつけ場面(全画面3D)が出る', await ev(() => !!document.querySelector('.nt-court-3d')));
  await shot(page, 'bv-05-confront-pc.png');

  // 誤答: clears=1 の variant 正解は fridge。label を突きつけて誤答
  const wrongFocus = await ev(() => {
    const b = document.querySelector('[data-nt-action="present"][data-nt-id="label"]');
    b?.focus(); b?.click();
    const a = document.activeElement;
    return a ? `${a.dataset?.ntAction || a.tagName}:${a.dataset?.ntId || ''}` : 'none';
  });
  await sleep(800);
  check('誤答しても同じ証拠の選択肢に焦点が残る', wrongFocus === 'present:label', `active=${wrongFocus}`);
  check('誤答では報酬が付かない', (await ev(() => window.coins)) === coinsBefore);

  // 正答 fridge → 解決・報酬1回だけ
  await ev(() => document.querySelector('[data-nt-action="present"][data-nt-id="fridge"]')?.click());
  await sleep(1200);
  const coinsAfter = await ev(() => window.coins);
  check('正答で報酬が1回付く', typeof coinsAfter === 'number' && coinsAfter > coinsBefore, `${coinsBefore} -> ${coinsAfter}`);
  await shot(page, 'bv-06-resolved-pc.png');
  // 解決画面で quit しても二重付与・台帳残留がない
  await ev(() => document.querySelector('[data-nt-action="quit"]')?.click());
  await sleep(800);
  const afterClose = await ev(() => ({
    overlay: !!document.getElementById('nutrition-trial-overlay'),
    coins: window.coins,
  }));
  check('終了後にオーバーレイが残らず報酬も二重に付かない',
    afterClose && !afterClose.overlay && afterClose.coins === coinsAfter, JSON.stringify(afterClose));
  await ctx.close();

  // スマホ横持ち 740x360: 探索と突きつけが収まるか撮影
  const m = await openGame({ width: 740, height: 360 });
  await m.ev(() => {
    const g = window.getEventGardenSaveState ? window.getEventGardenSaveState() : null;
    if (g) { g.nutritionTrialClears = 0; window.restoreEventGardenSaveState(g); }
    window.openNutritionTrialEvent();
  });
  await sleep(800);
  await shot(m.page, 'bv-07-intro-740.png');
  await m.ev(() => document.querySelector('[data-nt-action="to-testimonies"]')?.click());
  await sleep(600);
  await shot(m.page, 'bv-08-testimonies-740.png');
  await m.ev(() => document.querySelector('[data-nt-action="to-evidence"]')?.click());
  await sleep(1200);
  await shot(m.page, 'bv-09-field-740.png');
  const fit = await m.ev(() => {
    const box = document.querySelector('.nutrition-trial-box');
    if (!box) return null;
    const r = box.getBoundingClientRect();
    return { w: r.width, h: r.height, vw: innerWidth, vh: innerHeight };
  });
  check('740x360で探索画面が画面内に収まる', !!fit && fit.w <= fit.vw && fit.h <= fit.vh, JSON.stringify(fit));
  // 中断して再開できる(オーバーレイ残留で開けなくならない)
  await m.ev(() => document.querySelector('[data-nt-action="quit"]')?.click());
  await sleep(600);
  const reopened = await m.ev(() => {
    window.openNutritionTrialEvent();
    return !!document.getElementById('nutrition-trial-overlay');
  });
  check('中断後に再び開ける', reopened === true);
  await m.ctx.close();
} finally {
  if (browser) await browser.close();
  server.close();
}
console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
