#!/usr/bin/env node
/* =========================================================
   「つかまえる」→「弁当につめる」改名の確認 (2026/12/06 追加)
   - 戦闘コマンドのボタン表示が「弁当につめる×N」で、ボタン幅に収まること
     (PC横 1280x720 / スマホ横 844x390 / 740x360)
   - つめられない相手では「弁当につめられない」と出て、幅に収まること
   - せんとうメニューの説明文が新しい言葉になっていること
   - 失敗メッセージ「弁当につめられなかった…お弁当箱から でてしまった！」と
     成功メッセージ「○○ を弁当につめた！」が実際にログへ出ること
     (成功率は変えず、乱数だけ固定して両方を起こす)
   実ブラウザ (playwright-core + swiftshader) で確認し、
   スクリーンショットを e2e-report/bento-rename/ に残す。
   使い方: npm run build && node scripts/e2e-bento-rename-check.mjs
   npm test には含めない (他の e2e と同じ扱い)。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'bento-rename');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }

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

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const results = [];
function record(id, ok, detail) {
  results.push({ id, ok, detail });
  console.log(`${ok ? '  [OK]  ' : '  [NG]  '} ${id}: ${detail}`);
}

const browser = await chromium.launch({
  headless: !process.env.E2E_HEADED,
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
  args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

async function runViewport(vp, full) {
  const dir = path.join(OUT, vp.name);
  await mkdir(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: !!vp.mobile, hasTouch: !!vp.mobile, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const shot = async (name) => { try { await page.screenshot({ path: path.join(dir, name + '.png'), timeout: 120000 }); } catch { /* 撮れなくても続行 */ } };

  async function advanceDialogues(timeoutMs = 300000) {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > timeoutMs) throw new Error('会話が閉じない');
      const s = await ev(() => ({
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        choice: !!document.querySelector('.quiz-option-btn')?.getClientRects().length,
        confirm: window.confirmDialogOpen === true,
      }));
      if (!s.dlg && !s.choice && !s.confirm) return;
      if (s.choice) await ev(() => document.querySelector('.quiz-option-btn')?.click());
      else if (s.dlg) await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); });
      await sleep(150);
    }
  }

  // 起動 → 見た目選択 → 島
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 240000 });
  // タイトル/見た目選択が出るまで待つ (Playwright の visible 判定はアニメーションで外れることがある)
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 300000) throw new Error('タイトル/見た目選択が出ない');
      const ready = await ev(() => ['btn-title-new', 'btn-appearance-start'].some(id => {
        const b = document.getElementById(id);
        if (!b) return false;
        const r = b.getBoundingClientRect();
        const cs = getComputedStyle(b);
        return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
      })).catch(() => false);
      if (ready) break;
      await sleep(500);
    }
  }
  if (await page.isVisible('#btn-title-new') && !(await page.isVisible('#btn-appearance-start'))) {
    // タイトルのボタンはアニメーションで「安定」判定を通らないことがあるので DOM クリックで押す
    await ev(() => document.getElementById('btn-title-new')?.click());
    await page.waitForSelector('#btn-appearance-start', { state: 'visible', timeout: 120000 });
  }
  await ev(() => document.getElementById('btn-appearance-start')?.click());
  {
    const t0 = Date.now();
    for (;;) {
      if (Date.now() - t0 > 360000) throw new Error('導入が終わらない');
      const s = await ev(() => ({
        cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
        dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
        island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      }));
      if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
      if (!s.cut && s.island && Date.now() - t0 > 6000) break;
      await sleep(400);
    }
  }
  await advanceDialogues().catch(() => {});
  await ev(() => { const b = document.getElementById('btn-login-bonus-close'); if (b) b.click(); });
  await sleep(400);

  // ステージ1 → 戦闘開始 (戦闘実習は済んだことにして、コマンド選択まで進める)
  await ev(() => { closeIslandOverlay(); reloadCurrentStage(1); });
  await sleep(2000);
  const stageOk = await ev(() => typeof currentStageNo === 'number' && currentStageNo === 1 && !!player);
  if (!stageOk) throw new Error('ステージ1が立ち上がらない');
  await ev(() => {
    // 戦闘実習と栄養チュートリアルは済んだことにして、通常のコマンド選択にする
    if (window.storyFlags) {
      window.storyFlags.seenTakeoBattlePractice = true;
      window.storyFlags.seenTakeoFirstBattleAdvice = true;
      window.storyFlags.seenNutritionTutorial = true;
    }
    if (typeof storyFlags !== 'undefined') {
      storyFlags.seenTakeoBattlePractice = true;
      storyFlags.seenTakeoFirstBattleAdvice = true;
      storyFlags.seenNutritionTutorial = true;
    }
    spawnEnemy(player.position.x + 2.5, player.position.z, [0]);
    startBattle(enemies.find(x => x.alive));
  });
  {
    const t0 = Date.now();
    for (;;) {
      const s = await ev(() => {
        const b = document.getElementById('btn-capture');
        return {
          dlg: typeof dialogueOpen !== 'undefined' ? dialogueOpen : false,
          ready: !!b && b.offsetParent !== null && !b.disabled && typeof battleState !== 'undefined' && !!battleState,
          practice: typeof battleTutorialPracticeActive !== 'undefined' ? battleTutorialPracticeActive : null,
          step: typeof battleTutorialStepIndex !== 'undefined' ? battleTutorialStepIndex : null,
          captureDisabled: b ? b.disabled : null,
          captureUses: typeof captureUsesLeft !== 'undefined' ? captureUsesLeft : null,
          inBattle: typeof battleState !== 'undefined' && !!battleState,
        };
      });
      if (s.ready) break;
      if (Date.now() - t0 > 300000) throw new Error('「弁当につめる」が有効にならない: ' + JSON.stringify(s));
      if (s.dlg) { await ev(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }); await sleep(150); continue; }
      if (s.practice) {
        // 実習が始まってしまった場合は、対象ボタンを押して進める
        await ev(() => {
          for (const sel of ['#btn-normal-atk', '#btn-skill', '#btn-item', '#btn-defend']) {
            const b = document.querySelector(sel);
            if (b && !b.disabled && b.offsetParent !== null) { b.click(); return; }
          }
        });
        await sleep(800);
        continue;
      }
      await sleep(500);
    }
  }
  await sleep(600);

  const measureCapture = () => ev(() => {
    const btn = document.getElementById('btn-capture');
    const span = document.getElementById('capture-text');
    if (!btn || !span) return null;
    const br = btn.getBoundingClientRect();
    const sr = span.getBoundingClientRect();
    return {
      text: span.textContent.trim(),
      disabled: btn.disabled,
      title: btn.title || '',
      btnW: Math.round(br.width), btnH: Math.round(br.height),
      spanW: Math.round(sr.width),
      inside: sr.left >= br.left - 1 && sr.right <= br.right + 1 && sr.top >= br.top - 1 && sr.bottom <= br.bottom + 1,
      clipped: span.scrollWidth > span.clientWidth + 1 || span.scrollHeight > span.clientHeight + 1,
      fontSize: getComputedStyle(span).fontSize,
      vw: innerWidth, vh: innerHeight,
      btnInView: br.left >= -1 && br.top >= -1 && br.right <= innerWidth + 1 && br.bottom <= innerHeight + 1,
    };
  });

  const m1 = await measureCapture();
  record(`${vp.name}/ボタン表示`, !!m1 && /^弁当につめる(×\d+)?$/.test(m1.text) && !m1.disabled,
    m1 ? `「${m1.text}」 ボタン${m1.btnW}x${m1.btnH} 文字${m1.fontSize} title=「${m1.title}」` : 'ボタンが無い');
  record(`${vp.name}/ボタンに収まる`, !!m1 && m1.inside && !m1.clipped && m1.btnInView,
    m1 ? `文字幅${m1.spanW} inside=${m1.inside} clipped=${m1.clipped} inView=${m1.btnInView}` : '測れない');
  await shot('battle-capture-button');

  // せんとうメニューの説明文
  await ev(() => { if (typeof openBattleMenu === 'function') openBattleMenu(); });
  await sleep(400);
  const menuText = await ev(() => (document.getElementById('battle-menu-panel') || {}).innerText || '');
  record(`${vp.name}/せんとうメニュー説明`,
    menuText.includes('弁当につめる・にげる') && menuText.includes('弁当箱に入れて仲間にする') && !/つかまえ|捕獲/.test(menuText),
    menuText.replace(/\s+/g, ' ').slice(0, 140));
  await shot('battle-menu');
  await ev(() => { const b = document.getElementById('btn-battle-menu-close'); if (b) b.click(); });
  await sleep(300);

  // つめられない相手の表示
  await ev(() => {
    const e = currentEnemy();
    window.__bentoOrigType = e.type;
    e.type = Object.assign({}, e.type, { uncatchable: true });
    updateCommandUI();
  });
  await sleep(300);
  const m2 = await measureCapture();
  record(`${vp.name}/つめられない表示`, !!m2 && m2.text === '弁当につめられない' && m2.disabled && m2.inside && !m2.clipped,
    m2 ? `「${m2.text}」 disabled=${m2.disabled} 文字幅${m2.spanW} inside=${m2.inside} clipped=${m2.clipped} title=「${m2.title}」` : '測れない');
  await shot('battle-capture-uncatchable');
  await ev(() => { const e = currentEnemy(); e.type = window.__bentoOrigType; delete window.__bentoOrigType; updateCommandUI(); });
  await sleep(300);

  if (!full) { await ctx.close(); return; }

  // 成功・失敗メッセージ (乱数だけ固定し、成功率の式はそのまま)
  await ev(() => {
    window.__bentoLogs = [];
    window.__battleStatusSink = (msg) => { window.__bentoLogs.push(String(msg).replace(/<[^>]*>/g, '')); };
  });

  await ev(async () => {
    const orig = Math.random;
    Math.random = () => 0.9999;
    try { await executeCapture(); } finally { Math.random = orig; }
  });
  const failLogs = await ev(() => window.__bentoLogs.slice());
  const failText = failLogs.join('\n');
  record(`${vp.name}/失敗メッセージ`,
    failText.includes('つめる成功率') && failText.includes('弁当につめられなかった') && failText.includes('お弁当箱から でてしまった') && !/つかまえ|捕獲/.test(failText),
    failLogs.filter(l => /成功率|つめられなかった/.test(l)).join(' / ').slice(0, 200));
  await shot('battle-capture-failure');

  await ev(async () => {
    const e = currentEnemy();
    if (e) { e.hp = 1; if (typeof updateEnemyChips === 'function') updateEnemyChips(); }
    const orig = Math.random;
    Math.random = () => 0;
    try { await executeCapture(); } finally { Math.random = orig; }
  });
  const okLogs = await ev(() => window.__bentoLogs.slice());
  const okText = okLogs.join('\n');
  record(`${vp.name}/成功メッセージ`,
    /を弁当につめた！/.test(okText) && okText.includes('バトルがおわると なかまになるよ') && !/つかまえ|捕獲/.test(okText),
    okLogs.filter(l => /弁当につめた/.test(l)).join(' / ').slice(0, 200));
  await sleep(1500);
  await shot('battle-capture-success');

  // 図鑑の記録まわり (つめた個体は戦闘終了時に保留から仲間/図鑑へ移る)
  let dex = { caught: [], pending: 0 };
  {
    const t0 = Date.now();
    for (;;) {
      dex = await ev(() => ({
        caught: typeof caughtMonsters !== 'undefined' ? Object.keys(caughtMonsters) : [],
        pending: typeof pendingRecruits !== 'undefined' ? pendingRecruits.length : 0,
      }));
      if (dex.caught.length > 0 || dex.pending > 0) break;
      if (Date.now() - t0 > 120000) break;
      await ev(() => { const b = document.getElementById('btn-battle-victory-close'); if (b && b.offsetParent !== null) b.click(); });
      await sleep(700);
    }
  }
  record(`${vp.name}/成功後の記録`, dex.caught.length > 0 || dex.pending > 0,
    `caughtMonsters=${JSON.stringify(dex.caught)} pendingRecruits=${dex.pending}`);

  await ctx.close();
}

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 720, mobile: false, full: true },
  { name: 'phone-landscape', width: 844, height: 390, mobile: true, full: true },
  { name: 'phone-landscape-small', width: 740, height: 360, mobile: true, full: false },
];
const ONLY = (process.env.BENTO_ONLY || '').split(',').map(s => s.trim()).filter(Boolean);
for (const vp of VIEWPORTS.filter(v => !ONLY.length || ONLY.includes(v.name))) {
  console.log(`\n=== ${vp.name} (${vp.width}x${vp.height}) ===`);
  try { await runViewport(vp, vp.full); }
  catch (e) { record(`${vp.name}/実行`, false, String(e.message || e).slice(0, 300)); }
}

await browser.close();
server.close();
const ng = results.filter(r => !r.ok);
console.log(`\n[bento-rename] ${results.length - ng.length} passed / ${ng.length} failed`);
process.exit(ng.length ? 1 : 0);
