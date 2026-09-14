/* =========================================================
   audio.js — 効果音 & BGM (2026/07/26 追加)
   依存: なし (どのファイルよりも先に読み込んでOK)

   効果音はWeb Audio APIでその場で合成する簡易チップチューン風SEにしている。
   外部の音声ファイルを用意しなくても鳴らせるので、素材探しに依存しない。

   BGMは別途ユーザーが用意する音源ファイルを鳴らすための土台。
   audio/ フォルダなどにmp3等を置いて、playBgm('audio/island.mp3') のように呼べば良い。
========================================================= */

type OscType = OscillatorType; // 'sine' | 'square' | 'sawtooth' | 'triangle' (lib.dom.d.tsの標準型を再利用)

let audioCtx: AudioContext | null = null;
let sfxVolume: number  = 0.5;
let bgmVolume: number  = 0.4;
let audioMuted: boolean = false;

function ensureAudioCtx(): AudioContext | null {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

// 初回のユーザー操作でAudioContextを起動する (iOS Safariなどはユーザー操作なしで音を鳴らせないため)
(['click', 'touchstart', 'keydown'] as const).forEach(evt => {
  window.addEventListener(evt, () => { ensureAudioCtx(); }, { once: true, passive: true });
});

/**
 * 単発の音を鳴らす
 * @param freq     周波数(Hz)
 * @param duration 長さ(秒)
 * @param type     波形 'sine'|'square'|'triangle'|'sawtooth'
 * @param startGain 音量(0〜1程度)
 * @param delay    再生開始までの遅延(秒)
 */
function beep(freq: number, duration: number, type: OscType = 'square', startGain: number = 0.2, delay: number = 0): void {
  if (audioMuted) return;
  const ctx = ensureAudioCtx();
  if (!ctx) return;
  const t0   = ctx.currentTime + delay;
  const osc  = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(Math.max(0.0001, startGain * sfxVolume), t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.03);
}

/** 周波数がなめらかに変化する音 (「にげる」等のスイープ音に使う) */
function sweep(freqFrom: number, freqTo: number, duration: number, type: OscType = 'square', startGain: number = 0.2, delay: number = 0): void {
  if (audioMuted) return;
  const ctx = ensureAudioCtx();
  if (!ctx) return;
  const t0   = ctx.currentTime + delay;
  const osc  = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqFrom, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), t0 + duration);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(Math.max(0.0001, startGain * sfxVolume), t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.03);
}

/** 指定した周波数を、耳につかない範囲(既定±7%)でわずかにランダムにずらす。
 *  2026/09/11 追加: hit()等の高頻度SFXが毎回寸分違わず同じ音程で鳴ると、
 *  連打しているうちに機械的でチープに聞こえてくる(音のマンネリ化)。
 *  合成音源(発振器)ならではの利点として、freq自体を毎回わずかに揺らすだけで
 *  実音源のピッチベンドに相当する効果を安価に得られる。 */
function jitterFreq(freq: number, pct: number = 0.07): number {
  return freq * (1 + (Math.random() * 2 - 1) * pct);
}

/** 効果音まとめ。SFX.hit() のように呼ぶ */
const SFX: Record<string, (...args: any[]) => void> = {
  cursor()      { beep(jitterFreq(440, 0.03), 0.035, 'square', 0.09); },
  // 2026/09/14 修正: 「はい/いいえ」確認ダイアログ(港の乗船確認・どうぐや入店確認など、
  // ゲーム中いちばん頻繁に開く確認ダイアログ)のたびにこのmenu()が鳴るが、square波の
  // 鋭いbeepがスマホのスピーカーだと「プルプルプルル」という電話の呼び出し音のように
  // 聞こえるという報告を受けて調整。前回(09-13)はTTSのrate/pitchを疑って直したが、
  // 確認ダイアログの文言はTTS(speakDialogueLine)を通していないため無関係だった。
  // 本命はこちらの単発square波beepと判断し、triangle波の2音チャイムに差し替えて
  // 電子ブザーっぽさを削った(実機未検証、変わらなければ引き続き要調査)。
  menu()        { beep(660, 0.05, 'triangle', 0.13); beep(880, 0.06, 'triangle', 0.1, 0.045); },
  cancel()      { beep(320, 0.06,  'square', 0.12); },

  // 2026/09/11 修正: 戦闘中いちばん頻繁に鳴るhit/hitBigにピッチのゆらぎを追加。
  hit()         { beep(jitterFreq(150), 0.09, 'square', 0.22); },
  hitBig()      { sweep(jitterFreq(280, 0.05), jitterFreq(90, 0.1), 0.18, 'square', 0.28); },
  defend()      { beep(jitterFreq(220, 0.04), 0.1, 'triangle', 0.18); },
  heal()        { [523, 659, 784].forEach((f, i) => beep(f, 0.14, 'sine', 0.16, i * 0.07)); },

  captureThrow(){ sweep(260, 700, 0.25, 'sine', 0.15); },
  captureSuccess() { [392, 494, 659, 784].forEach((f, i) => beep(f, 0.12, 'triangle', 0.2, i * 0.09)); },
  captureFail() { sweep(320, 120, 0.28, 'sawtooth', 0.2); },

  levelUp()     { [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.13, 'square', 0.2, i * 0.08)); },
  skillReady()  { sweep(220, 880, 0.32, 'sawtooth', 0.16); },
  evolve()      { [330, 415, 523, 659, 880].forEach((f, i) => beep(f, 0.15, 'triangle', 0.2, i * 0.09)); },

  coin()        { beep(jitterFreq(988, 0.03), 0.06, 'square', 0.16); beep(jitterFreq(1318, 0.03), 0.08, 'square', 0.14, 0.05); },
  chest()       { [523, 784, 1047].forEach((f, i) => beep(f, 0.12, 'triangle', 0.18, i * 0.08)); },
  gacha()       { [300, 500, 700, 900, 1200].forEach((f, i) => beep(f, 0.08, 'square', 0.13, i * 0.05)); },
  // ガチャの「タメ」演出用(2026/08/15追加・仕様会議⑩): ★の数が多いほど、駆け上がる音の
  // ステップ数と最終到達音の高さが上がり、盛り上がりが伝わるようにしている
  gachaCharge(rarity: number = 1) {
    const steps = 4 + rarity * 2;
    const topFreq = 300 + rarity * 140;
    for (let i = 0; i < steps; i++) {
      const f = 260 + (topFreq - 260) * (i / (steps - 1));
      beep(f, 0.09, 'sine', 0.09, i * (0.32 / steps));
    }
  },
  save()        { beep(700, 0.05, 'sine', 0.14); beep(900, 0.08, 'sine', 0.14, 0.06); },

  bossAppear()  { [110, 110, 146, 110].forEach((f, i) => beep(f, 0.22, 'sawtooth', 0.24, i * 0.24)); },
  victory()     { [523, 659, 784, 1047, 1319].forEach((f, i) => beep(f, 0.16, 'square', 0.18, i * 0.1)); },
  wipe()        { [400, 340, 280, 220].forEach((f, i) => beep(f, 0.22, 'sawtooth', 0.18, i * 0.18)); },
  flee()        { sweep(440, 900, 0.2, 'sine', 0.14); },

  // エンカウント演出 (2026/08/15追加・仕様会議④): 「てれてれてれ…ジャジャーン」
  encounterJingle() {
    // てれてれてれ: 軽快な連続ブリップ
    [700, 740, 700, 760, 820].forEach((f, i) => beep(f, 0.05, 'square', 0.13, i * 0.075));
    // ジャジャーン: ブリップの後に低めの和音でズドンと締める
    const stab = 5 * 0.075 + 0.06;
    [130, 164, 196].forEach(f => beep(f, 0.4, 'sawtooth', 0.22, stab));
  },

  // 胃袋・食中毒システム (2026/08/01 追加)
  eat()         { [260, 300, 260, 320].forEach((f, i) => beep(f, 0.07, 'triangle', 0.15, i * 0.09)); }, // もぐもぐ
  poisonHit()   { sweep(180, 70, 0.3, 'sawtooth', 0.22); }, // 食中毒が発動した瞬間の不穏な音

  // スイートポテト専用ボイス・SE
  sweetPotatoChirp() {
    sweep(784, 1174, 0.12, 'sine', 0.16);
    beep(1318, 0.08, 'sine', 0.12, 0.08);
  },
  sweetPotatoHappy() {
    [880, 1046, 1318, 1760].forEach((f, i) => beep(f, 0.1, 'sine', 0.15, i * 0.055));
  },
  sweetPotatoSad() {
    [659, 523, 440].forEach((f, i) => beep(f, 0.16, 'sine', 0.12, i * 0.1));
  },
};


/* ---------------------------------------------------------
   BGM (音源ファイルはユーザー側で用意する想定)
--------------------------------------------------------- */
function getBgmEl(): HTMLAudioElement | null {
  return document.getElementById('bgm-player') as HTMLAudioElement | null;
}

/**
 * BGMを再生する。
 * @param src   - 音源ファイルのパス (例: 'audio/island.mp3')。省略時は現在の曲を再開するだけ。
 * @param loop - ループ再生するか (既定true。ステージクリア曲など1回だけ鳴らす場合はfalseを渡す)
 */
function playBgm(src?: string, loop: boolean = true): void {
  const el = getBgmEl();
  if (!el) return;
  const sourceChanged = !!src && el.getAttribute('data-src') !== src;
  if (sourceChanged) {
    el.src = src;
    el.setAttribute('data-src', src);
  }
  el.loop = loop;
  el.volume = audioMuted ? 0 : bgmVolume;
  // 引数なしは現在の曲の再開なので、再生位置を先頭へ戻さない。
  // 新しい曲、または同じ曲を明示指定した場合は従来どおり先頭から再生する。
  if (src) el.currentTime = 0;
  el.play().catch(() => { /* ユーザー操作前は再生をブロックされることがあるので無視 */ });
}

function stopBgm(): void {
  const el = getBgmEl();
  if (el) el.pause();
}

/** ミュート状態を切り替える。効果音・BGM両方に反映される */
function setAudioMuted(v: boolean): void {
  audioMuted = v;
  window.audioMuted = v; // 2026/08/28 追加: 再代入のたびwindow側も更新(primitiveのため)
  const el = getBgmEl();
  if (el) el.volume = audioMuted ? 0 : bgmVolume;
}

/* ミュートボタン */
const btnMuteToggle = document.getElementById('btn-mute-toggle');
if (btnMuteToggle) {
  btnMuteToggle.addEventListener('click', () => {
    setAudioMuted(!audioMuted);
    btnMuteToggle.textContent = audioMuted ? 'OFF' : 'ON';
  if (!audioMuted && typeof SFX.cursor === 'function') SFX.cursor();
  });
}

// 2026/08/28 追加: const/letがwindowに自動で乗らないバグの一括修正(詳細はconfig.ts参照)
window.SFX = SFX;
window.audioMuted = audioMuted;
