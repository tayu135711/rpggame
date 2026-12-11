// test_bgm_resume.js — 離席復帰でBGMが消える問題の回帰テスト (2026/12/11 実機報告)
// ステージ8ボス戦中に離席し、戻って再開したらBGMが無くなっていた。
// 原因: 復帰時の再開処理が無く、ブラウザ/OSが止めた再生や rAF 停止で
// 途中で止まったクロスフェード(音量0付近)がそのまま残っていた。
// 修正: 再生意図(bgmIntentPlaying)を保持し、表示・フォーカス・操作再開で
// resumeBgmAfterAway() が再開する。stopBgm の静寂とミュートは尊重する。
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

const audioSrc = read('js/audio.ts');

/* ---------- 静的固定 ---------- */
console.log('\n[静的固定]');
check('ensureAudioCtx が interrupted でも再開する',
  audioSrc.includes("(audioCtx.state as string) === 'interrupted'"));
check('再生意図 bgmIntentPlaying がある',
  audioSrc.includes('let bgmIntentPlaying = false;'));
check('playBgm が再生意図を立てる',
  /function playBgm\([^)]*\): void \{\n\s+bgmIntentPlaying = true;/.test(audioSrc));
check('stopBgm が再生意図を下ろす',
  /function stopBgm\(\): void \{[\s\S]*?bgmIntentPlaying = false;/.test(audioSrc));
check('resumeBgmAfterAway が再生意図で判定する',
  /function resumeBgmAfterAway\(\): void \{[\s\S]*?if \(!bgmIntentPlaying\) return;/.test(audioSrc));
check('復帰イベント(表示/フォーカス/pageshow/操作)が再開に配線されている',
  audioSrc.includes("document.addEventListener('visibilitychange'") &&
  audioSrc.includes("window.addEventListener('focus', resumeBgmAfterAway)") &&
  audioSrc.includes("window.addEventListener('pageshow', resumeBgmAfterAway)") &&
  audioSrc.includes("window.addEventListener('pointerdown', resumeBgmAfterAway") &&
  audioSrc.includes("window.addEventListener('keydown', resumeBgmAfterAway)"));
check('ループの ended 受け皿が再生意図を尊重する',
  /addEventListener\('ended', \(\) => \{[\s\S]*?if \(!bgmIntentPlaying\) return;/.test(audioSrc));

/* ---------- 実物実行(記録モック) ---------- */
console.log('\n[実物実行]');
(async () => {
  let nowMs = 0;
  const rafQueue = [];
  const dummyNode = { connect: () => dummyNode };
  class MockAudioContext {
    constructor() { this.currentTime = 0; this.sampleRate = 44100; this.state = 'running'; this.destination = dummyNode; this.resumeCalls = 0; }
    resume() { this.resumeCalls++; this.state = 'running'; return Promise.resolve(); }
    createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
    createBufferSource() { return { buffer: null, playbackRate: { value: 1 }, connect: () => dummyNode, start() {}, stop() {} }; }
    createGain() { return { gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} }, connect: () => dummyNode }; }
    createOscillator() { return { type: 'square', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: () => dummyNode, start() {}, stop() {} }; }
    createBiquadFilter() { return { type: 'lowpass', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: () => dummyNode }; }
    decodeAudioData() { return Promise.resolve({ duration: 0.5 }); }
  }
  class MockAudioEl {
    constructor() {
      this.paused = true; this.ended = false; this.volume = 1; this.currentTime = 0;
      this.duration = 120; this.loop = false; this.src = ''; this.dataset = {};
      this.attrs = {}; this.playCalls = 0; this.pauseCalls = 0; this.listeners = {};
    }
    setAttribute(k, v) { this.attrs[k] = v; }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
    fire(ev) { (this.listeners[ev] || []).forEach((fn) => fn()); }
    play() { this.playCalls++; this.paused = false; this.ended = false; return Promise.resolve(); }
    pause() { this.pauseCalls++; this.paused = true; }
  }
  const els = { 'bgm-player': new MockAudioEl(), 'bgm-player-2': new MockAudioEl() };
  const winListeners = {}; const docListeners = {};
  const store = {};
  const ctx = {
    console, Math, Number, Promise, Float32Array, Uint8Array, ArrayBuffer, URL, Blob, TextEncoder,
    performance: { now: () => nowMs },
    requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length; },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    addEventListener: (ev, fn) => { (winListeners[ev] = winListeners[ev] || []).push(fn); },
    document: {
      visibilityState: 'visible',
      getElementById: (id) => els[id] || null,
      addEventListener: (ev, fn) => { (docListeners[ev] = docListeners[ev] || []).push(fn); },
    },
    AudioContext: MockAudioContext,
    fetch: () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(16)) }),
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  const code = transformSync('js/audio.ts', audioSrc).code +
    '\n;globalThis.__x = { playBgm, stopBgm, resumeBgmAfterAway, setAudioMuted, effectiveBgmVolume, ensureAudioCtx, getBgmEl, getIntent: () => bgmIntentPlaying };';
  vm.runInContext(code, ctx, { filename: 'js/audio.ts' });
  const X = ctx.__x;
  const flushRaf = (advanceMs) => {
    nowMs += advanceMs;
    const q = rafQueue.splice(0, rafQueue.length);
    q.forEach((fn) => fn(nowMs));
  };
  const fireDoc = (ev) => (docListeners[ev] || []).forEach((fn) => fn());
  const fireWin = (ev) => (winListeners[ev] || []).forEach((fn) => fn());

  // 1. 再生開始 → 離席(外部pause+音量0) → 表示復帰で再開
  X.playBgm('audio/boss-test.mp3', true, 0);
  const el = X.getBgmEl();
  check('再生開始でアクティブ要素が鳴る', el && !el.paused && el.volume > 0, JSON.stringify(el && { paused: el.paused, volume: el.volume }));
  el.currentTime = 42;
  const playsBefore = el.playCalls;
  el.paused = true; el.volume = 0; // ブラウザ/OSが止め、フェード途中停止で音量0になった状態
  ctx.document.visibilityState = 'visible';
  fireDoc('visibilitychange');
  check('復帰で止まっていたBGMが再開する', !el.paused && el.playCalls === playsBefore + 1,
    `paused=${el.paused} playCalls ${playsBefore}->${el.playCalls}`);
  check('復帰で音量が実効値へ戻る', Math.abs(el.volume - X.effectiveBgmVolume()) < 0.001 && el.volume > 0,
    `volume=${el.volume} effective=${X.effectiveBgmVolume()}`);
  check('曲は頭に戻らず途中(42秒)から再開する', el.currentTime === 42, `currentTime=${el.currentTime}`);

  // 2. 再生中は二重再生しない
  const plays2 = el.playCalls;
  fireWin('focus'); fireWin('pageshow'); fireDoc('visibilitychange');
  check('再生中は二重再生しない', el.playCalls === plays2, `playCalls ${plays2}->${el.playCalls}`);

  // 3. 鳴っているが音量だけずれている場合は実効値へそろえる(playは呼ばない)
  el.volume = 0.01;
  fireWin('focus');
  check('音量だけずれている場合は実効値へそろえる', Math.abs(el.volume - X.effectiveBgmVolume()) < 0.001 && el.playCalls === plays2,
    `volume=${el.volume} playCalls=${el.playCalls}`);

  // 4. stopBgm 後は復帰しても鳴らない(意図的な静寂)
  X.stopBgm();
  const plays3 = el.playCalls;
  fireDoc('visibilitychange'); fireWin('focus'); fireWin('pointerdown');
  check('stopBgm 後は復帰イベントで鳴らない', el.paused && el.playCalls === plays3 && X.getIntent() === false,
    `paused=${el.paused} playCalls ${plays3}->${el.playCalls} intent=${X.getIntent()}`);

  // 5. ミュート中は復帰しても聞こえない(音量0)。解除で音量が戻り再生が続く
  X.setAudioMuted(true);
  X.playBgm('audio/boss-test.mp3', true, 0);
  check('ミュート中の再生は音量0', el.volume === 0, `volume=${el.volume}`);
  el.paused = true; // 離席で止められた
  fireDoc('visibilitychange');
  check('ミュート中は復帰しても音量0のまま', el.volume === 0, `volume=${el.volume}`);
  X.setAudioMuted(false);
  check('ミュート解除で音量が戻り再生が続く', el.volume > 0 && !el.paused, `volume=${el.volume} paused=${el.paused}`);

  // 6. 1回だけの曲(loop=false)は終わったら再開しない
  X.playBgm('audio/clear-test.mp3', false, 0);
  const el2 = X.getBgmEl();
  el2.ended = true; el2.paused = true;
  const plays6 = el2.playCalls;
  fireDoc('visibilitychange');
  check('1回だけの曲は終了後に再開しない', el2.paused && el2.playCalls === plays6 && X.getIntent() === false,
    `paused=${el2.paused} playCalls ${plays6}->${el2.playCalls} intent=${X.getIntent()}`);

  // 7. ループ点の曲は終わっていたらループ開始位置へ戻して再開する
  X.playBgm('audio/loop-test.mp3', true, 0, 'island.bin'); // island.bin: start 0.114 / end 81.786
  const el3 = X.getBgmEl();
  check('ループ点が設定される', Number(el3.dataset.loopEnd) === 81.786, JSON.stringify(el3.dataset));
  el3.ended = true; el3.paused = true; el3.currentTime = 90;
  fireDoc('visibilitychange');
  check('ループ曲は終わっていたら開始位置へ戻して再開する', !el3.paused && Math.abs(el3.currentTime - 0.114) < 0.001,
    `paused=${el3.paused} currentTime=${el3.currentTime}`);

  // 8. ループの ended 受け皿: 再生意図があるときだけ回す
  el3.ended = true; el3.paused = true; el3.currentTime = 90;
  el3.fire('ended');
  check('ended 受け皿がループ開始位置へ戻して再生する', !el3.paused && Math.abs(el3.currentTime - 0.114) < 0.001,
    `paused=${el3.paused} currentTime=${el3.currentTime}`);
  X.stopBgm();
  el3.ended = true; el3.paused = true;
  const plays8 = el3.playCalls;
  el3.fire('ended');
  check('stopBgm 後は ended でもループ再開しない', el3.paused && el3.playCalls === plays8,
    `paused=${el3.paused} playCalls ${plays8}->${el3.playCalls}`);

  // 9. AudioContext が interrupted でも resume する
  const actx = X.ensureAudioCtx();
  actx.state = 'interrupted';
  const resumes = actx.resumeCalls;
  X.ensureAudioCtx();
  check('AudioContext interrupted で resume する', actx.resumeCalls === resumes + 1 && actx.state === 'running',
    `resumeCalls ${resumes}->${actx.resumeCalls} state=${actx.state}`);

  // 10. クロスフェード途中で離席 → 復帰で新曲側が実効音量で鳴り、旧曲側は止まる
  X.playBgm('audio/first-test.mp3', true, 0);
  const first = X.getBgmEl();
  X.playBgm('audio/second-test.mp3', true, 500); // フェード開始(rAF未実行=離席で止まった状態)
  const second = X.getBgmEl();
  check('曲切り替えでアクティブ側が入れ替わる', second !== first && second.getAttribute('data-src') === 'audio/second-test.mp3');
  second.paused = true; second.volume = 0; // 離席: 新曲側が止められ音量0、旧曲側はフェード途中で鳴ったまま
  fireDoc('visibilitychange');
  check('フェード途中の離席でも復帰で新曲が実効音量で再開する',
    !second.paused && Math.abs(second.volume - X.effectiveBgmVolume()) < 0.001,
    `paused=${second.paused} volume=${second.volume}`);
  check('復帰で旧曲側(非アクティブ)は止まる', first.paused && first.volume === 0,
    `paused=${first.paused} volume=${first.volume}`);
  flushRaf(1000); // 残ったrAFがあっても状態が壊れないこと
  check('復帰後のrAFでも新曲が鳴り続ける', !second.paused && second.volume > 0,
    `paused=${second.paused} volume=${second.volume}`);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})().catch((e) => { console.log('  [FAIL] 例外: ' + (e && e.stack || e)); process.exit(1); });
