// test_audit_bs_audio_1225.js — リリース前チェック周BS(2026/12/25)
// 音・BGM・効果音・声の状態遷移(2巡目)。周Zで直した残留は回帰確認に留め、
// 今回は次の確実な不具合を直す:
//  1. BGM復号(.bin取得)失敗時、代替の島の曲まで失敗すると前の場面の曲が
//     鳴り続け、論理上の現在曲(getCurrentBgmSrc)とも食い違っていた。
//     最終失敗では両要素を止め、次の操作(復帰きっかけ)で再試行する。
//     stopBgm の意図的な静寂では再試行しない。
//  2. 会話終了・選択肢表示でタケオの声は止まるのに、主人公の読み上げ(TTS)
//     だけが次の場面まで残っていた。
//  3. ボイス音量を0にしても、再生中の読み上げ(TTS)が旧音量で鳴り続けていた
//     (utteranceの音量は再生後に変えられないため0では止める)。
// あわせて台帳(docs/music-credits.md / docs/se-credits.md)と実ファイル・
// スタッフロール・README・あそびかたの表記、ムキムキマン無音配線52行
// (未配線16行・録音未着のため変更しない)、takeo_052無音を機械照合する。
// 数値・判定・報酬・解放条件・セーブ形式・曲の割り当ては変えない。
// 協力ボスBGMの曲重複(easy/normalとも punipuni)は判断待ちのため変更しない。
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
const storySrc = read('js/story.ts');

console.log('\n[台帳・表記の機械照合(周AG回帰)]');
{
  const cfg = read('js/config.ts');
  const bgmBlock = cfg.match(/const BGM_PATHS[\s\S]*?\n\};/)[0];
  const bgmPaths = [...bgmBlock.matchAll(/(\w+):\s*'audio\/([\w.]+\.bin)'/g)].map((m) => [m[1], m[2]]);
  const bgmFiles = new Set(bgmPaths.map(([, f]) => f));
  const diskBgm = new Set(fs.readdirSync(path.join(root, 'audio')).filter((f) => f.endsWith('.bin')));
  const ledger = read('docs/music-credits.md');
  const ledgerFiles = new Set([...ledger.matchAll(/^\| ([\w.]+\.bin) \|/gm)].map((m) => m[1]));
  check('BGM実ファイル=BGM_PATHS=台帳(47曲)',
    diskBgm.size === 47 && bgmFiles.size === 47 && ledgerFiles.size === 47 &&
    [...diskBgm].every((f) => bgmFiles.has(f) && ledgerFiles.has(f)),
    `disk=${diskBgm.size} paths=${bgmFiles.size} ledger=${ledgerFiles.size}`);

  const seBlock = audioSrc.match(/SE_SAMPLE_PATHS[\s\S]*?\n\};/)[0];
  const seFiles = new Set([...seBlock.matchAll(/'(?:audio\/se\/)([\w.]+\.(?:mp3|bin))'/g)].map((m) => m[1]));
  const diskSe = new Set(fs.readdirSync(path.join(root, 'audio/se')));
  const seLedger = read('docs/se-credits.md');
  const mentioned = new Set([...seLedger.matchAll(/([\w.]+\.(?:mp3|bin))/g)].map((m) => m[1]));
  for (let i = 0; i < 10; i++) mentioned.add(`step${i}.mp3`); // 台帳は step0〜step9 の範囲表記
  check('SE実ファイル=SE_SAMPLE_PATHS=台帳記載(91件)',
    diskSe.size === 91 && seFiles.size === 91 &&
    [...diskSe].every((f) => seFiles.has(f) && mentioned.has(f)),
    `disk=${diskSe.size} paths=${seFiles.size} missingInLedger=${[...diskSe].filter((f) => !mentioned.has(f))}`);

  const sources = ['MusMus（https://musmus.main.jp）', '創作堂さくら紅葉（https://yukizakura.net/）',
    'PeriTune（https://peritune.com/）', '音楽の卵（https://ontama-m.com/）'];
  const ending = read('js/ending.ts');
  const readme = read('public/README.md');
  const howto = read('index.html');
  // 台帳は配布元名とURLが別列のため、名前とURLの両方があることで照合する
  check('BGM配布元4件が台帳・スタッフロール・README・あそびかたで一致',
    sources.every((s) => {
      const name = s.split('（')[0];
      const url = s.match(/https:\/\/[^）]+/)[0];
      return ledger.includes(name) && ledger.includes(url) &&
        ending.includes(s) && readme.includes(s) && howto.includes(s);
    }));
  check('SE配布元(Kenney/効果音ラボ)がスタッフロール・README・あそびかたで一致',
    ['効果音・声素材：効果音ラボ（https://soundeffect-lab.info/）', '効果音：Kenney（https://www.kenney.nl/）']
      .every((s) => ending.includes(s) && readme.includes(s) && howto.includes(s)));
}

console.log('\n[無音配線の現状確認(変更しない)]');
{
  const block = voiceSrc.match(/MUKIMUKI_VOICE_FILES[\s\S]*?\n\};/)[0];
  const ids = [...block.matchAll(/^\s+(mukimuki_\w+):\s*null/gm)].map((m) => m[1]);
  const refs = new Set();
  for (const f of fs.readdirSync(path.join(root, 'js'))) {
    if (!f.endsWith('.ts') || f === 'voice.ts') continue;
    for (const m of read('js/' + f).matchAll(/'(mukimuki_\w+)'/g)) refs.add(m[1]);
  }
  check('ムキムキマン52行すべて無音(null)・配線36行・未配線16行',
    ids.length === 52 && refs.size === 36 && ids.filter((id) => !refs.has(id)).length === 16,
    `table=${ids.length} refs=${refs.size}`);
  check('takeo_052は撮り直し待ち無音のまま',
    /TAKEO_VOICE_RENAMED_SILENT_IDS = new Set<string>\(\[[^\]]*'takeo_052'/.test(voiceSrc));
  const coop = read('js/coop-battle.ts');
  check('協力ボスBGM割り当ては現状のまま(重複は判断待ち)',
    /COOP_BGM_KEYS[^}]*easy: 'boss1', normal: 'boss3', hard: 'boss5', strongest: 'finalBattle'/.test(coop));
}

console.log('\n[会話終了・選択肢・ボイス音量0でTTSが残らない]');
{
  const endBranch = storySrc.match(/if \(dialogueQueue\.length === 0\) \{([\s\S]*?)\n    return;\n  \}/);
  check('会話終了時に主人公の読み上げ(TTS)も止める',
    !!endBranch && endBranch[1].includes('stopDialogueSpeech()') && endBranch[1].includes('stopTakeoVoice'));
  const choiceBranch = storySrc.match(/if \(isDialogueChoiceLine\(line\)\) \{([\s\S]*?)\n    return;\n  \}/);
  check('選択肢表示時に主人公の読み上げ(TTS)も止める',
    !!choiceBranch && choiceBranch[1].includes('stopDialogueSpeech()') && choiceBranch[1].includes('stopTakeoVoice'));
  const setVoice = voiceSrc.match(/function setVoiceSettings[\s\S]*?\n\}/);
  check('ボイス音量0で再生中の読み上げ(TTS)を止める',
    !!setVoice && /voiceVolume === 0[\s\S]*?stopDialogueSpeech/.test(setVoice[0]));
}

console.log('\n[実物実行: BGM復号失敗]');
(async () => {
  let nowMs = 0;
  const rafQueue = [];
  const dummyNode = { connect: () => dummyNode };
  class MockAudioContext {
    constructor() { this.currentTime = 0; this.sampleRate = 44100; this.state = 'running'; this.destination = dummyNode; }
    resume() { return Promise.resolve(); }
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
    play() { this.playCalls++; this.paused = false; this.ended = false; return Promise.resolve(); }
    pause() { this.pauseCalls++; this.paused = true; }
  }
  const els = { 'bgm-player': new MockAudioEl(), 'bgm-player-2': new MockAudioEl() };
  const store = {};
  let fetchFails = true;
  let fetchCalls = 0;
  const ctx = {
    console, Math, Number, Promise, Float32Array, Uint8Array, ArrayBuffer, Blob, TextEncoder, Set, Map, WeakMap,
    URL: { createObjectURL: () => 'blob:mock-bgm' },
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
    BGM_PATHS: { island: 'audio/island.bin' },
    fetch: () => {
      fetchCalls++;
      return fetchFails
        ? Promise.resolve({ ok: false, status: 503, arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) })
        : Promise.resolve({ ok: true, status: 200, arrayBuffer: () => Promise.resolve(new ArrayBuffer(16)) });
    },
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  const code = transformSync('js/audio.ts', audioSrc).code +
    '\n;globalThis.__x = { playBgm, stopBgm, setAudioMuted, setAudioVolumes, setBgmDucking, effectiveBgmVolume, getBgmEl, getCurrentBgmSrc, resumeBgmAfterAway };';
  vm.runInContext(code, ctx, { filename: 'js/audio.ts' });
  const X = ctx.__x;
  const tick = async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); };
  const flushRaf = (advanceMs) => {
    nowMs += advanceMs;
    rafQueue.splice(0, rafQueue.length).forEach((fn) => fn(nowMs));
  };

  // 前の場面の曲が鳴っている状態から、ボス曲(.bin)へ切り替えて取得に失敗する。
  // 代替の島の曲(.bin)も失敗したら、前曲が残らず両方止まること。
  X.playBgm('audio/prev-scene.mp3', true, 0);
  const prevEl = X.getBgmEl();
  check('前曲が再生中', !prevEl.paused);
  X.playBgm('audio/boss-test.bin', true, 0);
  await tick();
  check('復号失敗(代替も失敗)で前曲が残らない',
    prevEl.paused && els['bgm-player'].paused && els['bgm-player-2'].paused,
    `prevPaused=${prevEl.paused} logical=${X.getCurrentBgmSrc()}`);
  check('論理上の現在曲は代替の島の曲', X.getCurrentBgmSrc() === 'audio/island.bin',
    `logical=${X.getCurrentBgmSrc()}`);

  // 次の操作(復帰きっかけ)で再試行し、取得できれば鳴り出す。前曲は復活しない。
  fetchFails = false;
  const callsBeforeRetry = fetchCalls;
  X.resumeBgmAfterAway();
  await tick(); flushRaf(600);
  const activeEl = X.getBgmEl();
  check('次の操作で復号を再試行して再生する',
    fetchCalls > callsBeforeRetry && !activeEl.paused && activeEl.getAttribute('data-src') === 'blob:mock-bgm',
    `fetchCalls=${fetchCalls} paused=${activeEl.paused} dataSrc=${activeEl.getAttribute('data-src')}`);
  check('再試行で前曲の要素は鳴っていない',
    activeEl === prevEl || prevEl.paused);

  // stopBgm の意図的な静寂では、失敗状態から再試行しない。
  fetchFails = true;
  X.playBgm('audio/boss-test2.bin', true, 0);
  await tick();
  X.stopBgm();
  const callsBeforeStop = fetchCalls;
  fetchFails = false;
  X.resumeBgmAfterAway();
  await tick();
  check('stopBgm後は復号再試行も再生もしない',
    fetchCalls === callsBeforeStop && els['bgm-player'].paused && els['bgm-player-2'].paused,
    `fetchCalls ${callsBeforeStop} -> ${fetchCalls}`);

  // 回帰: 通常の復号成功・ミュート・スライダー・ダッキング(周Z)
  X.playBgm('audio/island.bin', true, 0);
  await tick(); flushRaf(600);
  check('通常の.bin復号再生が鳴る', !X.getBgmEl().paused && X.getCurrentBgmSrc() === 'audio/island.bin');
  const eff = X.effectiveBgmVolume();
  X.setBgmDucking(true, 'takeo');
  X.setBgmDucking(false, 'bossVoice');
  check('ダッキングは系統ごとに独立(周Z回帰)', X.effectiveBgmVolume() < eff * 0.5);
  X.setBgmDucking(false, 'takeo'); flushRaf(1000);
  check('ダッキング解除で音量が戻る', Math.abs(X.effectiveBgmVolume() - eff) < 0.001);
  X.setAudioVolumes({ bgm: 0.2 });
  check('BGMスライダーが即時効く', Math.abs(X.getBgmEl().volume - X.effectiveBgmVolume()) < 0.001);
  X.setAudioMuted(true);
  check('ミュートで実効音量0・非アクティブ側停止',
    X.effectiveBgmVolume() === 0 && els[X.getBgmEl() === els['bgm-player'] ? 'bgm-player-2' : 'bgm-player'].paused);
  X.setAudioMuted(false);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})().catch((e) => { console.log('  [FAIL] 例外: ' + (e && e.stack || e)); process.exit(1); });
