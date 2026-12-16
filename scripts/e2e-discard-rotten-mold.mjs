// 「捨てる」表記(腐った仲間・カビ系だけ)の実測+撮影ハーネス
import { chromium } from 'playwright-core';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';

const ROOT = process.cwd();
const OUT = path.join(os.homedir(), 'workspace/discard-evidence');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8983;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(ROOT, 'dist')], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));

const saveRaw = fs.readFileSync(path.join(os.homedir(), 'workspace/playthrough-run/save-ending.json'), 'utf8');
const browser = await chromium.launch({
  executablePath: path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'),
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
const results = [];
function check(name, ok, extra = '') { results.push({ name, ok, extra }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`); }

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, name), timeout: 60000 });
}

async function runViewport(label, vp) {
  const ctx = await browser.newContext({ viewport: vp });
  await ctx.addInitScript((save) => {
    const obj = JSON.parse(save);
    for (const [k, v] of Object.entries(obj)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    localStorage.setItem('capture-rpg-graphics-v1', JSON.stringify({ renderScale: '0.5', shadow: 'off', bloom: 'off', look: 'off', fpsLimit: 0 }));
    if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('stub'));
  }, saveRaw);
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('pageerror:', String(e).slice(0, 200)));
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => typeof window.renderBoxRoster === 'function' && typeof window.canDiscardFighter === 'function', null, { timeout: 120000 });
  await page.evaluate(() => document.getElementById('title-tap-start')?.click());
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.getElementById('btn-title-continue')?.click());
  await page.waitForTimeout(6000);
  // 会話を閉じ切る
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < 240; i++) {
      const open = await page.evaluate(() => {
        const c = document.querySelector('.dialogue-choice-btn');
        if (c) { c.click(); return true; }
        if (window.dialogueOpen && typeof window.advanceDialogue === 'function') { window.advanceDialogue(); return true; }
        return false;
      });
      if (!open) break;
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(1200);
  }

  // 計測用の仲間を用意: ボックスに かびた仲間/カビ系/通常、パーティに かびた仲間
  const setup = await page.evaluate(() => {
    const base = (window.box && window.box[0]) || (window.party && window.party[0]);
    if (!base) return { ok: false, party: window.party?.length, box: window.box?.length };
    const clone = (name, extra) => {
      const f = JSON.parse(JSON.stringify({ ...base, typeRef: undefined }));
      f.name = name; f.typeRef = { name }; f.isTrainer = false; f.isGuestNPC = false;
      f.isTakeoAlly = false; f.isSweetPotatoAlly = false; f.molded = false; f.freshnessElapsedMs = 0;
      Object.assign(f, extra || {});
      return f;
    };
    const moldedBox = clone('おにぎり', { molded: true });
    const kabiBox = clone('カビパン海賊', {});
    const normalBox = clone('おにぎり', {});
    const moldedParty = clone('からあげ', { molded: true });
    window.box.length = 0; window.box.push(moldedBox, kabiBox, normalBox);
    window.party.length = 0; window.party.push(moldedParty);
    return {
      ok: true,
      can: [window.canDiscardFighter(moldedBox), window.canDiscardFighter(kabiBox),
            window.canDiscardFighter(normalBox), window.canDiscardFighter(moldedParty)],
    };
  });
  check(`${label} 判定: かびた/カビ系/パーティかびた=true, 通常=false`,
    setup.ok && JSON.stringify(setup.can) === '[true,true,false,true]', JSON.stringify(setup));

  await page.evaluate(() => document.getElementById('btn-open-party')?.click());
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.renderBoxRoster(true));
  await page.waitForTimeout(1500);

  const detailHasDiscard = () => page.evaluate(() =>
    [...document.querySelectorAll('.denpa-detail-actions button')].some(b => b.textContent.trim() === '捨てる'));

  // ボックス: かびた仲間を選択 (party1 + box0 = globalIdx 1)
  await page.evaluate(() => window.onDenpaSlotClick(1, new MouseEvent('click')));
  await page.waitForTimeout(800);
  check(`${label} ボックスのかびた仲間に「捨てる」が出る`, await detailHasDiscard());
  await shot(page, `discard-${label}-box-molded.png`);

  // カビ系を選択 (globalIdx 2)
  await page.evaluate(() => window.onDenpaSlotClick(2, new MouseEvent('click')));
  await page.waitForTimeout(800);
  check(`${label} カビ系に「捨てる」が出る`, await detailHasDiscard());
  await shot(page, `discard-${label}-box-kabi.png`);

  // 通常の仲間を選択 (globalIdx 3)
  await page.evaluate(() => window.onDenpaSlotClick(3, new MouseEvent('click')));
  await page.waitForTimeout(800);
  check(`${label} 通常の仲間に「捨てる」が出ない`, !(await detailHasDiscard()));
  await shot(page, `discard-${label}-box-normal.png`);

  // パーティのかびた仲間: パーティタブでカード選択。ボタンは出るが押しても捨てられない
  await page.evaluate(() => window.switchDenpaTab('party'));
  await page.waitForTimeout(1000);
  await page.evaluate(() => window.selectDenpaFighterByIndex(1));
  await page.waitForTimeout(800);
  check(`${label} パーティのかびた仲間にも「捨てる」が出る`, await detailHasDiscard());
  await page.evaluate(() => window.requestDiscardSelectedFighter());
  await page.waitForTimeout(600);
  const partyStill = await page.evaluate(() => window.party.length === 1 && !window.confirmDialogOpen);
  check(`${label} パーティ中は捨てられず確認も開かない(先に外す案内)`, partyStill);
  await shot(page, `discard-${label}-party-molded.png`);

  if (label === 'pc') {
    // 実際に捨てる: ボックスへ戻り、かびた仲間を選択→確認→捨てる
    await page.evaluate(() => window.renderBoxRoster(true));
    await page.waitForTimeout(1000);
    await page.evaluate(() => window.onDenpaSlotClick(1, new MouseEvent('click')));
    await page.waitForTimeout(600);
    await page.evaluate(() => window.requestDiscardSelectedFighter());
    await page.waitForTimeout(800);
    const confirmOpen = await page.evaluate(() => !!window.confirmDialogOpen);
    check('pc 確認ダイアログが開く', confirmOpen);
    await shot(page, 'discard-pc-confirm.png');
    await page.evaluate(() => document.getElementById('btn-generic-confirm-yes')?.click());
    await page.waitForTimeout(1000);
    const after = await page.evaluate(() => ({ box: window.box.map(f => f.name), party: window.party.length }));
    check('pc 捨てるとボックスから消える(他は残る)',
      after.box.length === 2 && after.party === 1, JSON.stringify(after));
    await shot(page, 'discard-pc-after.png');
  }
  await ctx.close();
}

if (process.env.ONLY !== 'phone') await runViewport('pc', { width: 1280, height: 720 });
if (process.env.ONLY !== 'pc') await runViewport('phone', { width: 740, height: 360 });
await browser.close();
server.kill();
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
