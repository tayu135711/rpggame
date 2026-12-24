// test_audit_z_audio_1225.js — リリース前チェック周Z(2026/12/25)
// 音・BGM・SE・演出の開始/終了/場面遷移での残留と二重再生:
//  1. ミュートしても再生中の実音源SE(鳥の環境音8秒・ボスの声3秒超・汽笛等)と
//     合成音(ゲームオーバーの長い下降音)が止まらず鳴り続けていた。
//     setAudioMuted はタケオの声とTTSだけ止め、Web Audio側の再生中ノードを
//     追跡していなかった。
//  2. BGMダッキングがタケオの声とボスの声(SFX.voice)で1つの係数を共有し、
//     片方の終了・停止(stopTakeoVoiceは会話送りのたびに呼ばれる)が
//     もう片方の再生中でも音量を戻してしまっていた。
//  3. stopBgm がクロスフェードのrAFを打ち切らず、止めたはずの曲の音量が
//     裏で実効値まで上がり続けていた(次に同曲を再開したときの音量跳ね・
//     フェード途中状態の残留)。
//  4. クロスフェード中に同曲の playBgm や音量スライダーで音量を確定させても、
//     古いフェードループが毎フレーム上書きして音量が一度沈んでから戻っていた。
//  5. 効果音スライダー・ボイス音量を変えても、再生中の長いSE・ボスの声の
//     音量が変わらなかった(表示と実態の不一致)。
// 数値・判定・報酬・解放条件・セーブ形式・曲の割り当ては変えない。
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

console.log('\n[静的固定]');
check('voice.ts のダッキングは takeo 側として名乗る',
  /setBgmDucking\(false, 'takeo'\)/.test(voiceSrc) && /setBgmDucking\(true, 'takeo'\)/.test(voiceSrc));
check('SFX.voice のダッキングは bossVoice 側として名乗る',
  /setBgmDucking\(true, 'bossVoice'\)/.test(audioSrc) && /setBgmDucking\(false, 'bossVoice'\)/.test(audioSrc));
check('ボイス音量変更が再生中のボスの声へも届く配線がある',
  voiceSrc.includes('refreshBossVoiceVolume') && audioSrc.includes('refreshBossVoiceVolume'));

console.log('\n[実物実行]');
(async () => {
  let nowMs = 0;
  const rafQueue = [];
  const dummyNode = { connect: () => dummyNode };
  const sampleSources = [];
  const synthOscs = [];
  const gainNodes = [];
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
      const g = { gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} },
        connect: () => dummyNode };
      gainNodes.push(g); return g;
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
  const winListeners = {}; const docListeners = {};
  const store = {};
  const ctx = {
    console, Math, Number, Promise, Float32Array, Uint8Array, ArrayBuffer, URL, Blob, TextEncoder, Set, Map, WeakMap,
    performance: { now: () => nowMs },
    requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length; },
    cancelAnimationFrame: () => {},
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
    '\n;globalThis.__x = { playBgm, stopBgm, setAudioMuted, setAudioVolumes, setBgmDucking, effectiveBgmVolume, getBgmEl, playSample, beep, SFX, seSampleBuffers, getDuck: () => bgmDuckFactor };';
  vm.runInContext(code, ctx, { filename: 'js/audio.ts' });
  const X = ctx.__x;
  const flushRaf = (advanceMs) => {
    nowMs += advanceMs;
    const q = rafQueue.splice(0, rafQueue.length);
    q.forEach((fn) => fn(nowMs));
  };
  // 実音源バッファを直接注入(読み込み済み状態にする)
  X.seSampleBuffers.set('birdsMorning', { duration: 8 });
  X.seSampleBuffers.set('vVillain', { duration: 2.81 });
  X.seSampleBuffers.set('shipWhistle', { duration: 2.6 });

  // 1. ミュートで再生中の実音源SEが止まる(重ね再生・遅延予約分も)
  X.playBgm('audio/island-test.mp3', true, 0);
  const before1 = sampleSources.length;
  X.playSample('birdsMorning', 0.22);                       // 8秒の環境音
  X.playSample('shipWhistle', 0.45, 0, 0.5, { overlap: true }); // 遅延予約+重ね
  const playing1 = sampleSources.slice(before1);
  check('実音源SEが再生開始している', playing1.length === 2 && playing1.every((s) => s.startCalls === 1));
  X.setAudioMuted(true);
  check('ミュートで再生中・予約中の実音源SEが止まる',
    playing1.every((s) => s.stopCalls >= 1),
    JSON.stringify(playing1.map((s) => s.stopCalls)));
  X.setAudioMuted(false);

  // 2. ミュートで再生中の合成音(長い下降音)も止まる
  const before2 = synthOscs.length;
  X.beep(65.41, 2.7, 'sine', 0.16, 0.5);
  const synth1 = synthOscs.slice(before2);
  // beep 自身が終了時刻の stop を1回予約するので、ミュートで追加の stop が来るかを見る
  const stopsBeforeMute = synth1.map((o) => o.stopCalls);
  X.setAudioMuted(true);
  check('ミュートで再生中・予約中の合成音が止まる',
    synth1.length === 1 && synth1[0].stopCalls > stopsBeforeMute[0],
    `stopCalls ${stopsBeforeMute[0]} -> ${synth1[0] && synth1[0].stopCalls}`);
  X.setAudioMuted(false);

  // 3. ダッキングは声の系統ごとに独立する
  const effNormal = X.effectiveBgmVolume();
  X.setBgmDucking(true, 'bossVoice');
  check('ボスの声でBGMが下がる', X.effectiveBgmVolume() < effNormal * 0.5,
    `eff=${X.effectiveBgmVolume()} normal=${effNormal}`);
  X.setBgmDucking(false, 'takeo'); // 会話送りの stopTakeoVoice 相当
  check('タケオ側の停止でボスの声のダッキングが外れない',
    X.effectiveBgmVolume() < effNormal * 0.5, `eff=${X.effectiveBgmVolume()}`);
  X.setBgmDucking(true, 'takeo');
  X.setBgmDucking(false, 'bossVoice');
  check('ボスの声が終わってもタケオ再生中は下がったまま',
    X.effectiveBgmVolume() < effNormal * 0.5, `eff=${X.effectiveBgmVolume()}`);
  X.setBgmDucking(false, 'takeo');
  check('両方終われば元の音量へ戻る',
    Math.abs(X.effectiveBgmVolume() - effNormal) < 0.001, `eff=${X.effectiveBgmVolume()}`);
  flushRaf(1000);

  // 4. ミュートでボスの声が止まり、ダッキングも残らない
  ctx.isTakeoVoiceEnabled = () => true;
  ctx.getVoiceVolume = () => 0.9;
  const before4 = sampleSources.length;
  X.SFX.voice('vVillain');
  const voiceSrcNode = sampleSources[before4];
  check('ボスの声が再生されBGMが下がる', !!voiceSrcNode && X.effectiveBgmVolume() < effNormal * 0.5);
  X.setAudioMuted(true);
  check('ミュートでボスの声が止まる', voiceSrcNode.stopCalls >= 1, `stopCalls=${voiceSrcNode.stopCalls}`);
  X.setAudioMuted(false);
  check('ミュート解除後にダッキングが残らない',
    Math.abs(X.effectiveBgmVolume() - effNormal) < 0.001, `eff=${X.effectiveBgmVolume()} normal=${effNormal}`);
  flushRaf(1000);

  // 5. 効果音スライダーが再生中のSE音量へ即時反映される
  X.setAudioVolumes({ sfx: 0.5 });
  const gainsBefore5 = gainNodes.length;
  X.playSample('birdsMorning', 0.22);
  const seGain = gainNodes[gainsBefore5];
  check('再生開始時のSE音量はスライダー値どおり', Math.abs(seGain.gain.value - 0.22 * 0.5) < 0.001,
    `gain=${seGain.gain.value}`);
  X.setAudioVolumes({ sfx: 1 });
  check('スライダーを上げると再生中のSEも大きくなる', Math.abs(seGain.gain.value - 0.22) < 0.001,
    `gain=${seGain.gain.value}`);
  X.setAudioVolumes({ sfx: 0 });
  check('スライダーを0にすると再生中のSEも無音になる', seGain.gain.value <= 0.001,
    `gain=${seGain.gain.value}`);
  X.setAudioVolumes({ sfx: 0.5 });
  check('再生中SEの音量追随の受け皿がある', typeof ctx.refreshBossVoiceVolume === 'function');
  X.setAudioMuted(true); X.setAudioMuted(false); // 後始末

  // 6. stopBgm はクロスフェードを打ち切り、止めた曲の音量が裏で上がらない
  X.playBgm('audio/first-z.mp3', true, 0);
  const first = X.getBgmEl();
  X.playBgm('audio/second-z.mp3', true, 500);
  const second = X.getBgmEl();
  flushRaf(100); // フェード途中
  X.stopBgm();
  const volAtStop = second.volume;
  flushRaf(1000); flushRaf(1000);
  check('stopBgm 後は両方止まったまま', first.paused && second.paused);
  check('stopBgm 後にフェードが音量を上げ続けない',
    second.volume <= volAtStop + 0.001, `volAtStop=${volAtStop} after=${second.volume}`);

  // 7. クロスフェード中の同曲 playBgm で音量が沈まない
  X.playBgm('audio/third-z.mp3', true, 0);
  X.playBgm('audio/fourth-z.mp3', true, 500);
  const fourth = X.getBgmEl();
  flushRaf(100);
  X.playBgm('audio/fourth-z.mp3', true, 500); // 同曲の再指定(場面側の呼び直し)
  const eff7 = X.effectiveBgmVolume();
  check('同曲再指定で音量が実効値に確定する', Math.abs(fourth.volume - eff7) < 0.001,
    `volume=${fourth.volume} eff=${eff7}`);
  flushRaf(100); flushRaf(100);
  check('古いフェードが音量を沈め直さない', Math.abs(fourth.volume - eff7) < 0.001,
    `volume=${fourth.volume} eff=${eff7}`);

  // 8. クロスフェード中の音量スライダーが即時効き、古いフェードに上書きされない
  X.playBgm('audio/fifth-z.mp3', true, 500);
  const fifth = X.getBgmEl();
  flushRaf(100);
  X.setAudioVolumes({ bgm: 0.2 });
  const eff8 = X.effectiveBgmVolume();
  check('スライダー変更が即時反映される', Math.abs(fifth.volume - eff8) < 0.001,
    `volume=${fifth.volume} eff=${eff8}`);
  flushRaf(100); flushRaf(100);
  check('古いフェードがスライダー値を上書きしない', Math.abs(fifth.volume - eff8) < 0.001,
    `volume=${fifth.volume} eff=${eff8}`);
  X.setAudioVolumes({ bgm: 0.4 });

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})().catch((e) => { console.log('  [FAIL] 例外: ' + (e && e.stack || e)); process.exit(1); });
