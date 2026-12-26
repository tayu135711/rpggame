// test_audit_cy_audio_restore_1226.js — リリース前チェック周CY(2026/12/26)
// 音・BGM・効果音・声の状態遷移(3巡目)+セーブ置き換え境界:
//  1. セーブ置き換え(競合控え復元・ファイル読み込み)成功時に音の後始末が
//     無く、置き換え前の場面の効果音(遅延予約含む)・合成音・ボスの声・
//     タケオの声・主人公TTS・ダッキングが置き換え後の冒険で鳴り続けて
//     いた。場面自体は変わらないためBGMの曲はそのまま、声とSEだけ畳む。
//  2. ボイス設定をオフにしても再生中のボスの声(SFX.voice)だけ止まらず、
//     ダッキングも残っていた(タケオの声とTTSは止まっていた)。
//     ボイス音量0でも同じく、無音のボスの声でBGMが下がったままだった。
// 数値・判定・報酬・解放条件・セーブ形式・曲の割り当て・音量初期値は変えない。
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
const voiceSrc = read('js/voice.ts');
const saveSrc = read('js/save.ts');

console.log('\n[静的固定: 配線]');
check('save.ts の復元成功経路が音の後始末を呼ぶ',
  saveSrc.includes('resetAudioForSaveRestore'));
check('audio.ts が resetAudioForSaveRestore / stopBossVoice を公開する',
  audioSrc.includes('window.resetAudioForSaveRestore') && audioSrc.includes('window.stopBossVoice'));
{
  const setVoice = voiceSrc.match(/function setVoiceSettings[\s\S]*?\n\}/);
  check('ボイスオフでボスの声も止める配線がある',
    !!setVoice && /!voiceEnabled[\s\S]*?stopBossVoice/.test(setVoice[0]));
  check('ボイス音量0でボスの声も止める配線がある',
    !!setVoice && /voiceVolume === 0[\s\S]*?stopBossVoice/.test(setVoice[0]));
}

console.log('\n[台帳の差分確認(周BS回帰)]');
{
  const cfg = read('js/config.ts');
  const bgmBlock = cfg.match(/const BGM_PATHS[\s\S]*?\n\};/)[0];
  const bgmFiles = new Set([...bgmBlock.matchAll(/(\w+):\s*'audio\/([\w.]+\.bin)'/g)].map((m) => m[2]));
  const diskBgm = new Set(fs.readdirSync(path.join(root, 'audio')).filter((f) => f.endsWith('.bin')));
  const ledgerFiles = new Set([...read('docs/music-credits.md').matchAll(/^\| ([\w.]+\.bin) \|/gm)].map((m) => m[1]));
  check('BGM実ファイル=BGM_PATHS=台帳(47曲)',
    diskBgm.size === 47 && bgmFiles.size === 47 && ledgerFiles.size === 47 &&
    [...diskBgm].every((f) => bgmFiles.has(f) && ledgerFiles.has(f)),
    `disk=${diskBgm.size} paths=${bgmFiles.size} ledger=${ledgerFiles.size}`);
  const seBlock = audioSrc.match(/SE_SAMPLE_PATHS[\s\S]*?\n\};/)[0];
  const seFiles = new Set([...seBlock.matchAll(/'(?:audio\/se\/)([\w.]+\.(?:mp3|bin))'/g)].map((m) => m[1]));
  const diskSe = new Set(fs.readdirSync(path.join(root, 'audio/se')));
  const mentioned = new Set([...read('docs/se-credits.md').matchAll(/([\w.]+\.(?:mp3|bin))/g)].map((m) => m[1]));
  for (let i = 0; i < 10; i++) mentioned.add(`step${i}.mp3`);
  check('SE実ファイル=SE_SAMPLE_PATHS=台帳記載(91件)',
    diskSe.size === 91 && seFiles.size === 91 &&
    [...diskSe].every((f) => seFiles.has(f) && mentioned.has(f)),
    `disk=${diskSe.size} paths=${seFiles.size}`);
}

console.log('\n[実物実行]');
(async () => {
  let nowMs = 0;
  const rafQueue = [];
  const dummyNode = { connect: () => dummyNode };
  const sampleSources = [];
  const synthOscs = [];
  class MockAudioContext {
    constructor() { this.currentTime = 0; this.sampleRate = 44100; this.state = 'running'; this.destination = dummyNode; }
    resume() { this.state = 'running'; return Promise.resolve(); }
    createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
    createBufferSource() {
      const src = { buffer: null, playbackRate: { value: 1 }, onended: null, startCalls: 0, stopCalls: 0,
        connect: () => dummyNode, start() { this.startCalls++; }, stop() { this.stopCalls++; } };
      sampleSources.push(src); return src;
    }
    createGain() {
      return { gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} },
        connect: () => dummyNode };
    }
    createOscillator() {
      const osc = { type: 'square', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        onended: null, startCalls: 0, stopCalls: 0,
        connect: () => dummyNode, start() { this.startCalls++; }, stop() { this.stopCalls++; } };
      synthOscs.push(osc); return osc;
    }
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
    play() { this.playCalls++; this.paused = false; this.ended = false; return Promise.resolve(); }
    pause() { this.pauseCalls++; this.paused = true; }
  }
  const els = { 'bgm-player': new MockAudioEl(), 'bgm-player-2': new MockAudioEl() };
  const store = {};
  let stopTakeoCalls = 0, stopTtsCalls = 0;
  const ctx = {
    console, Math, Number, Promise, Float32Array, Uint8Array, ArrayBuffer, URL, Blob, TextEncoder, Set, Map, WeakMap,
    performance: { now: () => nowMs },
    requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length; },
    cancelAnimationFrame: () => {},
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    addEventListener: () => {},
    document: {
      visibilityState: 'visible',
      getElementById: (id) => els[id] || null,
      addEventListener: () => {},
    },
    AudioContext: MockAudioContext,
    fetch: () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(16)) }),
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  const code = transformSync('js/audio.ts', audioSrc).code +
    '\n;globalThis.__x = { playBgm, setAudioMuted, setBgmDucking, effectiveBgmVolume, getBgmEl, playSample, beep, SFX, seSampleBuffers, getDuck: () => bgmDuckFactor, resetAudioForSaveRestore: (typeof resetAudioForSaveRestore === "function" ? resetAudioForSaveRestore : null), stopBossVoice: (typeof stopBossVoice === "function" ? stopBossVoice : null) };';
  vm.runInContext(code, ctx, { filename: 'js/audio.ts' });
  const X = ctx.__x;
  const flushRaf = (advanceMs) => {
    nowMs += advanceMs;
    rafQueue.splice(0, rafQueue.length).forEach((fn) => fn(nowMs));
  };
  ctx.stopTakeoVoice = () => { stopTakeoCalls++; X.setBgmDucking(false, 'takeo'); };
  ctx.stopDialogueSpeech = () => { stopTtsCalls++; };
  ctx.isTakeoVoiceEnabled = () => true;
  ctx.getVoiceVolume = () => 0.9;
  X.seSampleBuffers.set('birdsMorning', { duration: 8 });
  X.seSampleBuffers.set('shipWhistle', { duration: 2.6 });
  X.seSampleBuffers.set('vVillain', { duration: 2.81 });

  // 1. セーブ置き換え: 前の冒険のSE・合成音・ボスの声・タケオ・TTS・
  //    ダッキングが畳まれ、BGMの曲(場面は不変)は鳴り続ける
  X.playBgm('audio/island-test.mp3', true, 0);
  const bgmEl = X.getBgmEl();
  const effNormal = X.effectiveBgmVolume();
  const beforeSamples = sampleSources.length;
  X.playSample('birdsMorning', 0.22);                        // 長い環境音
  X.playSample('shipWhistle', 0.45, 0, 0.5, { overlap: true }); // 遅延予約
  X.SFX.voice('vVillain');                                   // ボスの声+ダッキング
  X.setBgmDucking(true, 'takeo');                            // タケオの声のダッキング
  const beforeSynth = synthOscs.length;
  X.beep(65.41, 2.7, 'sine', 0.16, 0.5);                     // 遅延合成音
  const playing = sampleSources.slice(beforeSamples);
  const synth = synthOscs.slice(beforeSynth);
  const synthStops = synth.map((o) => o.stopCalls);
  check('置き換え前: SE3件・合成音1件が再生/予約中、BGMダッキング中',
    playing.length === 3 && synth.length === 1 && X.getDuck() < 1 && !bgmEl.paused,
    `samples=${playing.length} synth=${synth.length} duck=${X.getDuck()}`);
  check('resetAudioForSaveRestore が存在する', typeof X.resetAudioForSaveRestore === 'function');
  if (typeof X.resetAudioForSaveRestore === 'function') X.resetAudioForSaveRestore();
  flushRaf(1000);
  check('置き換えで再生中・予約中のSEとボスの声が止まる',
    playing.every((s) => s.stopCalls >= 1),
    JSON.stringify(playing.map((s) => s.stopCalls)));
  check('置き換えで遅延合成音も止まる',
    synth[0].stopCalls > synthStops[0], `stopCalls ${synthStops[0]} -> ${synth[0].stopCalls}`);
  check('置き換えでタケオの声とTTSも止める',
    stopTakeoCalls >= 1 && stopTtsCalls >= 1,
    `takeo=${stopTakeoCalls} tts=${stopTtsCalls}`);
  check('置き換えでダッキングが残らずBGM音量が実効値へ戻る',
    X.getDuck() === 1 && Math.abs(bgmEl.volume - effNormal) < 0.001,
    `duck=${X.getDuck()} vol=${bgmEl.volume} eff=${effNormal}`);
  check('置き換えでも場面のBGMは鳴り続ける(曲は変えない)',
    !bgmEl.paused && bgmEl.getAttribute('data-src') === 'audio/island-test.mp3');

  // 2. ボイスオフ相当(stopBossVoice): ボスの声だけ止まり、通常SEと
  //    タケオ側ダッキングは残る
  const before2 = sampleSources.length;
  X.playSample('birdsMorning', 0.22);
  X.SFX.voice('vVillain');
  X.setBgmDucking(true, 'takeo');
  const playing2 = sampleSources.slice(before2);
  check('stopBossVoice が存在する', typeof X.stopBossVoice === 'function');
  if (typeof X.stopBossVoice === 'function') X.stopBossVoice();
  flushRaf(1000);
  check('ボイスオフでボスの声だけ止まり通常SEは残る',
    playing2.length === 2 && playing2[0].stopCalls === 0 && playing2[1].stopCalls >= 1,
    JSON.stringify(playing2.map((s) => s.stopCalls)));
  check('ボイスオフでbossVoice側だけ解除されtakeo側ダッキングは残る',
    X.getDuck() < 1, `duck=${X.getDuck()}`);
  X.setBgmDucking(false, 'takeo');
  flushRaf(1000);
  check('takeo側も解除すればダッキングが完全に外れる', X.getDuck() === 1);

  // 3. 回帰: ミュート中遷移と解除後の復帰(周Z/BS)
  X.playBgm('audio/other-test.mp3', true, 0);
  X.setAudioMuted(true);
  X.playBgm('audio/third-test.mp3', true, 500);
  flushRaf(1000);
  const mutedEl = X.getBgmEl();
  check('ミュート中の曲遷移では実効音量0のまま',
    X.effectiveBgmVolume() === 0 && mutedEl.volume === 0,
    `vol=${mutedEl.volume}`);
  X.setAudioMuted(false);
  flushRaf(1000);
  check('ミュート解除で遷移先の曲の音量が戻る',
    Math.abs(mutedEl.volume - X.effectiveBgmVolume()) < 0.001 && !mutedEl.paused,
    `vol=${mutedEl.volume} eff=${X.effectiveBgmVolume()}`);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})().catch((e) => { console.log('  [FAIL] 例外: ' + (e && e.stack || e)); process.exit(1); });
