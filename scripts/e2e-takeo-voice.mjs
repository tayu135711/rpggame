#!/usr/bin/env node
/* =========================================================
   タケオのボイス 実ブラウザ通し確認 (2026/12/06 追加)

   確認すること:
     - タイトルで voice.js が読み込まれ、設定(オン/オフ・音量)が効く
     - 島到着〜タケオの会話で正しい台本IDの音声が再生開始する
       (音声リクエストと __takeoVoiceState で確認)
     - セリフ送りで前の音声が止まり、次の行の音声に切り替わる
     - ボイス再生中はBGMが下がる(ダッキング)
     - ステージ1の村チュートリアル(takeo_080)とゲート案内(083/084/085。
       084は除外行で無音)
     - 魚の贈り物(レア魚=takeo_038 の分割再生 _a→_b)
     - ログインボーナス(1日目=takeo_069 再生 / 7日目=takeo_075 無音 /
       受け取り済み=takeo_076 再生 / 閉じると止まる)
     - スマホ横持ち(844x390)でも再生が始まる
   使い方:
     npm run build
     node scripts/e2e-takeo-voice.mjs
   出力: e2e-report/takeo-voice/ に report.json とスクリーンショット。
   npm test には含めない (ブラウザが必要なため、他の e2e と同じ扱い)。
   ※実際に「聞こえる」ことと演技の良し悪しは自動確認できない。
   ========================================================= */
import { createServer } from 'node:http';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = process.env.E2E_DIST ? path.resolve(process.env.E2E_DIST) : path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'e2e-report', 'takeo-voice');

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { console.error('playwright-core が見つかりません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'index.html'))) { console.error('dist/ がありません。先に npm run build を実行してください。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'js', 'voice.js'))) { console.error('dist/js/voice.js がありません。'); process.exit(2); }
if (!existsSync(path.join(DIST, 'audio', 'voice', 'takeo', 'takeo_001.mp3'))) { console.error('dist にボイス音声がありません。'); process.exit(2); }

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

const voiceRequests = [];
async function makePage(viewport) {
  const page = await browser.newPage({ viewport });
  page.on('request', (req) => {
    const u = req.url();
    if (u.includes('audio/voice/takeo/')) voiceRequests.push(u.split('/').pop());
  });
  page.on('pageerror', (e) => console.log('  [pageerror]', String(e).slice(0, 200)));
  return page;
}
async function shot(page, name) {
  try { await page.screenshot({ path: path.join(OUT, name), timeout: 15000 }); }
  catch { console.log('  [info] screenshot skipped:', name); }
}

async function voiceState(page) {
  return page.evaluate(() => {
    const s = window.__takeoVoiceState || {};
    const bgmVols = ['bgm-player', 'bgm-player-2'].map((id) => {
      const el = document.getElementById(id);
      return el && !el.paused ? el.volume : null;
    }).filter((v) => v !== null);
    return {
      currentId: s.currentId ?? null,
      playing: !!s.playing,
      lastStartedId: s.lastStartedId ?? null,
      startedCount: s.startedCount ?? 0,
      lastFile: s.lastFile ?? null,
      bgmVolume: bgmVols.length ? Math.max(...bgmVols) : null,
      speaker: document.getElementById('dialogue-name')?.textContent || '',
      text: (document.getElementById('dialogue-text')?.textContent || '').slice(0, 40),
      dialogueOpen: typeof dialogueOpen !== 'undefined' ? !!dialogueOpen : false,
    };
  }).catch(() => ({ currentId: null, playing: false, lastStartedId: null, startedCount: 0, lastFile: null, bgmVolume: null, speaker: '', text: '', dialogueOpen: false }));
}

/** 会話を1行ずつ送りながら、各行のボイス状態を記録する。maxLines 行まで。 */
async function walkDialogue(page, label, maxLines = 60) {
  const seen = [];
  let duckObserved = false;
  for (let i = 0; i < maxLines; i++) {
    const st = await voiceState(page);
    if (!st.dialogueOpen) break;
    seen.push({ speaker: st.speaker, voiceId: st.currentId, lastStartedId: st.lastStartedId, playing: st.playing });
    if (st.playing && st.bgmVolume !== null && st.bgmVolume < 0.39) duckObserved = true;
    await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
    await sleep(450);
  }
  console.log(`  [info] ${label}: ` + seen.map((s) => `${s.speaker || '?'}:${s.voiceId || '-'}`).join(' / '));
  return { seen, duckObserved };
}

async function waitFor(page, fn, timeoutMs, label) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await page.evaluate(fn).catch(() => false)) return true;
    await sleep(500);
  }
  console.log('  [timeout]', label);
  return false;
}

/** 会話が開くたびに送りながら観測する。操作可能で会話が4秒開かなければ終わる。 */
async function observeDialogues(page, timeoutMs = 300000) {
  const seen = [];
  let duckObserved = false;
  const t0 = Date.now();
  let quietSince = null;
  while (Date.now() - t0 < timeoutMs) {
    const st = await voiceState(page);
    if (st.dialogueOpen) {
      quietSince = null;
      seen.push({ speaker: st.speaker, voiceId: st.currentId, lastStartedId: st.lastStartedId });
      if (st.playing && st.bgmVolume !== null && st.bgmVolume < 0.39) duckObserved = true;
      await page.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      await sleep(450);
      continue;
    }
    const s = await page.evaluate(() => ({
      cut: typeof openingCutscenePlaying !== 'undefined' ? openingCutscenePlaying : null,
      island: typeof islandPlayer !== 'undefined' && !!islandPlayer,
      overlay: (() => { const o = document.getElementById('island-overlay'); return !!o && o.style.display !== 'none'; })(),
    })).catch(() => ({ cut: null, island: false, overlay: false }));
    if (!s.cut && s.island && s.overlay) {
      if (quietSince === null) quietSince = Date.now();
      if (Date.now() - quietSince > 4000) break;
    } else {
      quietSince = null;
    }
    await sleep(500);
  }
  return { seen, duckObserved };
}

/** タケオのそばへ移動して話しかける(初対面→島チュートリアルが始まる)。 */
async function talkToTakeo(page) {
  await page.evaluate(() => {
    if (typeof islandPlayer !== 'undefined' && islandPlayer) islandPlayer.position.set(-3.6, 0, 8.2);
  }).catch(() => {});
  await sleep(600);
  await page.keyboard.down('z');
  await sleep(200);
  await page.keyboard.up('z');
  await sleep(600);
}

async function startNewGameToIsland(page) {
  await page.goto(BASE + 'index.html', { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 180000 });
  await page.evaluate(() => document.getElementById('btn-title-new').click());
  let appearanceShown = false;
  for (let i = 0; i < 160 && !appearanceShown; i++) {
    const st = await page.evaluate(() => ({
      confirm: window.confirmDialogOpen === true,
      appearance: !!document.getElementById('appearance-modal')?.classList.contains('show'),
    })).catch(() => ({ confirm: false, appearance: false }));
    if (st.appearance) { appearanceShown = true; break; }
    if (st.confirm) await page.evaluate(() => document.getElementById('btn-generic-confirm-yes')?.click()).catch(() => {});
    await sleep(500);
  }
  if (!appearanceShown) return false;
  await page.evaluate(() => document.getElementById('btn-appearance-start').click());
  return waitFor(page, () => typeof islandPlayer !== 'undefined' && !!islandPlayer, 180000, 'island');
}

try {
  // ===== Phase A: PC横画面 1280x800 =====
  const page = await makePage({ width: 1280, height: 800 });
  await page.goto(BASE + 'index.html', { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#btn-title-new', { state: 'visible', timeout: 180000 });
  const titleInfo = await page.evaluate(() => ({
    hasVoiceState: !!window.__takeoVoiceState,
    versionText: (document.body.innerText.match(/v\d+\.\d+\.\d+/) || [''])[0],
  }));
  record('title-voice-loaded', titleInfo.hasVoiceState, `タイトルで voice.js 読み込み済み (表示バージョン: ${titleInfo.versionText || '不明'})`);
  await shot(page, '01-title.png');

  // 設定: オン/オフと音量
  await page.evaluate(() => document.getElementById('btn-title-settings')?.click());
  await sleep(600);
  const segState = await page.evaluate(() => {
    const seg = document.getElementById('voice-enabled-seg');
    const on = seg?.querySelector('button[data-value="true"]');
    return { modalShown: document.getElementById('audio-settings-modal')?.classList.contains('show'), onSelected: !!on?.classList.contains('selected') };
  });
  record('settings-default-on', segState.modalShown && segState.onSelected, '設定画面でボイスが既定オン');
  await page.evaluate(() => document.querySelector('#voice-enabled-seg button[data-value="false"]')?.click());
  await sleep(300);
  const offState = await page.evaluate(() => ({
    stored: localStorage.getItem('capture-rpg-voice-enabled'),
    enabled: typeof window.isTakeoVoiceEnabled === 'function' ? window.isTakeoVoiceEnabled() : null,
  }));
  record('settings-off', offState.stored === '0' && offState.enabled === false, 'オフにすると保存され無効化される');
  await page.evaluate(() => {
    const r = document.getElementById('voice-volume-range');
    if (r) { r.value = '50'; r.dispatchEvent(new Event('input', { bubbles: true })); }
    document.querySelector('#voice-enabled-seg button[data-value="true"]')?.click();
  });
  await sleep(300);
  const onState = await page.evaluate(() => ({
    storedEnabled: localStorage.getItem('capture-rpg-voice-enabled'),
    storedVolume: localStorage.getItem('capture-rpg-voice-volume'),
    label: document.getElementById('voice-volume-value')?.textContent || '',
  }));
  record('settings-on-volume', onState.storedEnabled === '1' && onState.storedVolume === '0.5' && onState.label === '50%', `オンに戻し音量50%が保存される (label=${onState.label})`);
  await page.evaluate(() => {
    const r = document.getElementById('voice-volume-range');
    if (r) { r.value = '90'; r.dispatchEvent(new Event('input', { bubbles: true })); }
    document.getElementById('btn-audio-settings-close')?.click();
  });
  await shot(page, '02-settings.png');

  // 新規開始 → 島。導入の会話を歩く
  const onIsland = await startNewGameToIsland(page);
  record('boot-island', onIsland, 'タイトル→見た目選択→島へ到達');
  // 導入会話(オープニング)を送りながら観測し、操作可能になったら
  // タケオに話しかけて初対面→島チュートリアルを観測する。
  const opening = await observeDialogues(page);
  await talkToTakeo(page);
  const takeoTalk = await observeDialogues(page);
  const islandSeen = [...opening.seen, ...takeoTalk.seen];
  const duckObserved = opening.duckObserved || takeoTalk.duckObserved;
  console.log('  [info] 島の導入: ' + islandSeen.map((s) => `${s.speaker || '?'}:${s.voiceId || '-'}`).join(' / '));
  const islandVoiceIds = [...new Set(islandSeen.map((s) => s.voiceId).filter(Boolean))];
  record('island-dialogue-voice', islandVoiceIds.includes('takeo_001') && islandVoiceIds.includes('takeo_007'),
    `島の導入会話で初対面001とチュートリアル007が再生 (ids=${islandVoiceIds.join(', ') || 'なし'})`);
  await shot(page, '03-island.png');

  // タケオ初対面(001〜004)を確実に流す。会話が閉じている状態から始める。
  await page.evaluate(() => {
    const m = document.getElementById('login-bonus-modal');
    if (m && getComputedStyle(m).display !== 'none') document.getElementById('btn-login-bonus-close')?.click();
  }).catch(() => {});
  await waitFor(page, () => typeof dialogueOpen === 'undefined' || !dialogueOpen, 60000, 'dialogue-closed');
  const countBeforeFm = (await voiceState(page)).startedCount;
  await page.evaluate(() => {
    if (typeof storyFlags !== 'undefined') { storyFlags.metTakeo = false; storyFlags.sweetPotatoJoined = false; }
    if (typeof window.showDialogue === 'function' && typeof getTakeoLines === 'function') window.showDialogue(getTakeoLines());
  });
  await sleep(700);
  // 1行目は「？？？」名義の予約行(takeo_147)で無音、2行目は主人公、3行目で takeo_001
  const fmLine1 = await voiceState(page);
  record('reserved-147-silent', fmLine1.speaker === '？？？' && fmLine1.currentId === null && fmLine1.startedCount === countBeforeFm,
    `予約行(？？？)は無音で進む (speaker=${fmLine1.speaker}, started=${fmLine1.startedCount})`);
  const advanceUntil = async (pred, label) => {
    const t0 = Date.now();
    let st = await voiceState(page);
    while (!pred(st) && Date.now() - t0 < 30000) {
      await page.evaluate(() => window.advanceDialogue()).catch(() => {});
      await sleep(400);
      st = await voiceState(page);
    }
    console.log(`  [info] advanceUntil ${label}: current=${st.currentId} speaker=${st.speaker} playing=${st.playing}`);
    return st;
  };
  const beforeFirst = await advanceUntil((st) => st.currentId === 'takeo_001', 'takeo_001');
  record('first-meeting-001', beforeFirst.currentId === 'takeo_001' && beforeFirst.playing, `初対面で takeo_001 再生 (current=${beforeFirst.currentId})`);
  // ダッキング: 再生中にBGM音量が下がるまで少し待って観測する(フェード120ms)
  let duckNow = false;
  let duckVal = beforeFirst.bgmVolume;
  for (let i = 0; i < 20 && !duckNow; i++) {
    const st = await voiceState(page);
    duckVal = st.bgmVolume;
    if (st.playing && st.bgmVolume !== null && st.bgmVolume < 0.39) duckNow = true;
    else await sleep(300);
  }
  record('bgm-ducking', duckObserved || duckNow, `ボイス再生中のBGM音量低下 (観測値=${duckVal})`);
  // 送ると前の音声が止まり(主人公の行では無音)、次のタケオの行で切り替わる
  const afterAdvance = await advanceUntil((st) => st.currentId === 'takeo_002', 'takeo_002');
  record('advance-switches', afterAdvance.currentId === 'takeo_002' && afterAdvance.startedCount > beforeFirst.startedCount,
    `セリフ送りで takeo_002 に切り替わる (current=${afterAdvance.currentId})`);
  const fm = await walkDialogue(page, '初対面', 20);
  const fmIds = fm.seen.map((s) => s.voiceId).filter(Boolean);
  record('first-meeting-sequence', fmIds.includes('takeo_003') && fmIds.includes('takeo_004'), `初対面の続きも再生 (ids=${fmIds.join(',')})`);
  record('requests-001', voiceRequests.includes('takeo_001.mp3'), 'takeo_001.mp3 が取得されている');

  // ステージ1の村チュートリアル
  await page.evaluate(() => {
    if (typeof window.FEATURE_FLAGS !== 'undefined') window.FEATURE_FLAGS.sailing = false;
    if (typeof storyFlags !== 'undefined') { storyFlags.seenTakeoIslandTutorial = true; storyFlags.metTakeo = true; storyFlags.drawnFirstAlly = true; }
    // 実習ツアー完了状態にする(ツアー中は出発がガードされるため)
    if (typeof islandTutorialWaypoints !== 'undefined') islandTutorialWaypoints = null;
    if (typeof islandTutorialAwaitingDialogue !== 'undefined') islandTutorialAwaitingDialogue = false;
    if (typeof openStageSelectScreen === 'function') openStageSelectScreen();
  });
  await sleep(1000);
  await page.evaluate(() => document.getElementById('btn-depart')?.click());
  const inStage1 = await waitFor(page, () => typeof currentStageNo !== 'undefined' && currentStageNo === 1, 90000, 'stage1');
  record('stage1-enter', inStage1, 'ステージ1へ入場');
  await sleep(1500);
  const v1 = await walkDialogue(page, 'ステージ1村', 40);
  const v1Ids = v1.seen.map((s) => s.voiceId).filter(Boolean);
  record('stage1-village-voice', v1Ids.includes('takeo_080'), `村チュートリアルで takeo_080 再生 (ids=${v1Ids.join(',') || 'なし'})`);
  await shot(page, '04-stage1-village.png');

  // ゲート案内(083再生 / 084無音 / 085再生)
  await page.evaluate(() => { if (typeof villageGateBlocked === 'function') villageGateBlocked(); });
  await sleep(700);
  const g1 = await voiceState(page);
  record('gate-083', g1.currentId === 'takeo_083' && g1.playing, `ゲート案内1行目 takeo_083 (current=${g1.currentId})`);
  const startedBefore084 = g1.startedCount;
  await page.evaluate(() => window.advanceDialogue());
  await sleep(600);
  const g2 = await voiceState(page);
  record('gate-084-silent', g2.currentId === null && !g2.playing && g2.startedCount === startedBefore084,
    `除外行 takeo_084 は無音 (current=${g2.currentId}, started=${g2.startedCount})`);
  await page.evaluate(() => window.advanceDialogue());
  await sleep(600);
  const g3 = await voiceState(page);
  record('gate-085', g3.currentId === 'takeo_085' && g3.playing, `ゲート案内3行目 takeo_085 (current=${g3.currentId})`);
  await walkDialogue(page, 'ゲート案内終了', 10);

  // 魚の贈り物(レア魚=takeo_038 分割再生)
  await page.evaluate(() => {
    if (typeof window.showDialogue === 'function' && typeof getTakeoFishGiftLines === 'function') window.showDialogue(getTakeoFishGiftLines(1, 'ブリ'));
  });
  await sleep(700);
  const f1 = await voiceState(page);
  record('fish-038-a', f1.currentId === 'takeo_038' && f1.lastFile === 'takeo_038_a.mp3', `レア魚で takeo_038_a 再生 (file=${f1.lastFile})`);
  // _a(0.65秒)の終了イベント→300ms→_b。ダンジョン描画でメインスレッドが
  // 詰まると遅れることがあるため長めに待つ。来なければ直接再生で切り分ける。
  let gotB = await waitFor(page, () => (window.__takeoVoiceState || {}).lastFile === 'takeo_038_b.mp3', 45000, 'fish-038-b');
  let bNote = '会話経由';
  if (!gotB) {
    await walkDialogue(page, '魚の贈り物終了(先行)', 10);
    await page.evaluate(() => { if (typeof window.playTakeoVoice === 'function') window.playTakeoVoice('takeo_038'); });
    gotB = await waitFor(page, () => (window.__takeoVoiceState || {}).lastFile === 'takeo_038_b.mp3', 45000, 'fish-038-b-direct');
    bNote = '直接再生で確認(会話経由では時間内に来なかった)';
    await page.evaluate(() => { if (typeof window.stopTakeoVoice === 'function') window.stopTakeoVoice(); });
  }
  record('fish-038-b', gotB && voiceRequests.includes('takeo_038_b.mp3'), `分割行の _b が続けて再生される (${bNote})`);
  await shot(page, '05-fish-gift.png');
  await walkDialogue(page, '魚の贈り物終了', 10);

  // ログインボーナス
  await page.evaluate(() => {
    if (typeof storyFlags !== 'undefined') storyFlags.seenTakeoIslandTutorial = true;
    loginBonusLastDate = '';
    loginBonusDismissedDate = '';
    loginBonusClaimedDays = 0;
    loginBonusCyclesCompleted = 0;
    if (typeof window.checkLoginBonus === 'function') window.checkLoginBonus();
  });
  await sleep(900);
  const lb1 = await page.evaluate(() => ({
    modal: getComputedStyle(document.getElementById('login-bonus-modal')).display !== 'none',
    line: document.getElementById('login-bonus-takeo-line')?.textContent || '',
  }));
  const lbState1 = await voiceState(page);
  record('login-day1', lb1.modal && lbState1.currentId === 'takeo_069' && lbState1.playing, `1日目で takeo_069 再生 (line=${lb1.line.slice(0, 20)}…)`);
  await shot(page, '06-login-bonus.png');
  await page.evaluate(() => document.getElementById('btn-login-bonus-close')?.click());
  await sleep(500);
  const lbClosed = await voiceState(page);
  record('login-close-stops', !lbClosed.playing && lbClosed.currentId === null, '閉じるとボイスが止まる');

  await page.evaluate(() => {
    loginBonusLastDate = '';
    loginBonusDismissedDate = '';
    loginBonusClaimedDays = 6;
    if (typeof openLoginBonus === 'function') openLoginBonus();
  });
  await sleep(900);
  const lb7 = await voiceState(page);
  record('login-day7-silent', lb7.currentId === null && !lb7.playing, `7日目(除外行 takeo_075)は無音 (current=${lb7.currentId})`);
  await page.evaluate(() => document.getElementById('btn-login-bonus-close')?.click());
  await sleep(400);
  await page.evaluate(() => { if (typeof setupLoginBonusModal === 'function') setupLoginBonusModal(true); });
  await sleep(800);
  const lbView = await voiceState(page);
  record('login-viewonly', lbView.currentId === 'takeo_076' && lbView.playing, `受け取り済み表示で takeo_076 再生 (current=${lbView.currentId})`);
  await page.evaluate(() => document.getElementById('btn-login-bonus-close')?.click());

  // 設定オフで鳴らない(実機確認)
  await page.evaluate(() => { if (typeof window.setVoiceSettings === 'function') window.setVoiceSettings({ enabled: false }); });
  const offBefore = await voiceState(page);
  await page.evaluate(() => { if (typeof window.playTakeoVoice === 'function') window.playTakeoVoice('takeo_001'); });
  await sleep(500);
  const offAfter = await voiceState(page);
  record('voice-off-no-play', offAfter.startedCount === offBefore.startedCount && !offAfter.playing, 'ボイスオフでは再生されない');
  await page.evaluate(() => { if (typeof window.setVoiceSettings === 'function') window.setVoiceSettings({ enabled: true }); });

  await page.close();

  // ===== Phase B: スマホ横持ち 844x390 =====
  const phone = await makePage({ width: 844, height: 390 });
  const phoneIsland = await startNewGameToIsland(phone);
  record('phone-boot', phoneIsland, 'スマホ横持ち(844x390)で島へ到達');
  await observeDialogues(phone);
  await talkToTakeo(phone);
  let phoneVoice = null;
  {
    const t0 = Date.now();
    while (!phoneVoice && Date.now() - t0 < 180000) {
      const st = await voiceState(phone);
      if (st.playing && st.currentId) { phoneVoice = st.currentId; break; }
      if (st.dialogueOpen) {
        await phone.evaluate(() => { if (typeof window.advanceDialogue === 'function') window.advanceDialogue(); }).catch(() => {});
      }
      await sleep(450);
    }
  }
  record('phone-voice', !!phoneVoice, `スマホ横持ちでもボイス再生開始 (id=${phoneVoice || 'なし'})`);
  await shot(phone, '07-phone-landscape.png');
  await phone.close();
} catch (e) {
  record('fatal', false, `例外: ${e && e.message}`);
}

await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results, voiceRequests }, null, 2));
await browser.close();
server.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n結果: ${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length > 0 ? 1 : 0);
