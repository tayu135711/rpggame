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
function readStoredAudioVolume(key: string, fallback: number): number {
  try {
    const raw = localStorage.getItem(key);
    // 2026/10/16 修正: 保存値が無い(初回起動)時、Number(null) が 0 になって「有効な値」と扱われ、
    // 音楽も効果音も 0% で始まっていた(既定値の 0.4 / 0.5 に戻らなかった)。保存値が無い/空の時は既定値を使う。
    // (本人が「0%」にした場合は '0' が保存されるので、そちらは0のまま尊重される)
    if (raw === null || raw.trim() === '') return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
  } catch { return fallback; }
}
let sfxVolume: number  = readStoredAudioVolume('capture-rpg-sfx-volume', 0.5);
let bgmVolume: number  = readStoredAudioVolume('capture-rpg-bgm-volume', 0.4);
// 2026/12/10 修正(設定の効き点検): ミュートも音量と同じく端末に保存する。
// 今までは再読み込みのたびにミュートが外れ、「オフにしたのに鳴る」状態になっていた。
let audioMuted: boolean = (() => {
  try { return localStorage.getItem('capture-rpg-audio-muted') === '1'; } catch { return false; }
})();

function ensureAudioCtx(): AudioContext | null {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  // 2026/12/11 修正(離席復帰): iOS等では離席・割り込みで 'interrupted' になる。
  // suspended だけ見ていると再開できず、SEもボイスも無音のままになるため両方再開する。
  if (audioCtx.state === 'suspended' || (audioCtx.state as string) === 'interrupted') {
    try {
      const p = audioCtx.resume() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* 再開できなくても次の操作で再試行する */ }
  }
  return audioCtx;
}

// 初回のユーザー操作でAudioContextを起動する (iOS Safariなどはユーザー操作なしで音を鳴らせないため)
(['click', 'touchstart', 'keydown'] as const).forEach(evt => {
  window.addEventListener(evt, () => { ensureAudioCtx(); preloadSeSamples(); }, { once: true, passive: true });
});

/* ---------------------------------------------------------
   実音源SE (2026/12/08 追加): KenneyのCC0効果音パックから選んだ音を
   audio/se/*.mp3 として同梱し、Web Audioで再生する。出どころは
   docs/se-credits.md の台帳に記録する。読み込みが終わるまでは
   従来の合成音にフォールバックするので、無音にはならない。
--------------------------------------------------------- */
const SE_SAMPLE_PATHS: Record<string, string> = {
  cursor: 'audio/se/cursor.mp3',
  select: 'audio/se/select.mp3',
  confirm: 'audio/se/confirm.mp3',
  confirm2: 'audio/se/confirm2.mp3',
  back: 'audio/se/back.mp3',
  denied: 'audio/se/denied.mp3',
  latch: 'audio/se/latch.mp3',
  metalClick: 'audio/se/metal_click.mp3',
  coins1: 'audio/se/coins1.mp3',
  coins2: 'audio/se/coins2.mp3',
  pickup: 'audio/se/pickup.mp3',
  drop: 'audio/se/drop.mp3',
  creak: 'audio/se/creak.mp3',
  // 効果音ラボ分 (2026/12/08、.binはXORエンコード済みmp3。台帳 docs/se-credits.md)
  katanaSwing: 'audio/se/katana_swing.bin',
  iai: 'audio/se/iai.bin',
  katanaMulti: 'audio/se/katana_multi.bin',
  punchLight1: 'audio/se/punch_light1.bin',
  punchLight2: 'audio/se/punch_light2.bin',
  punchHeavy1: 'audio/se/punch_heavy1.bin',
  punchHeavy2: 'audio/se/punch_heavy2.bin',
  punchHeavy3: 'audio/se/punch_heavy3.bin',
  punchRobot: 'audio/se/punch_robot.bin',
  shield: 'audio/se/shield.bin',
  healMagic: 'audio/se/heal_magic.bin',
  gaugeHeal: 'audio/se/gauge_heal.bin',
  cure: 'audio/se/cure.bin',
  eat: 'audio/se/eat.bin',
  shipWhistle: 'audio/se/ship_whistle.bin',
  shipCrash: 'audio/se/ship_crash.bin',
  // 2026/12/10 追加(敵船の気づき表示): 効果音ラボ「警告音1」
  enemyNotice: 'audio/se/enemy_notice.bin',
  warpSe: 'audio/se/warp.bin',
  // 2026/12/09 効果音見直し: 属性技の質感を属性に合った実音源へ差し替え
  fireMagic: 'audio/se/fire_magic.bin',
  waterSplash: 'audio/se/water_splash.bin',
  leafRustle: 'audio/se/leaf_rustle.bin',
  fleeSe: 'audio/se/flee.bin',
  fall: 'audio/se/fall.bin',
  paper: 'audio/se/paper.bin',
  collapse: 'audio/se/collapse.bin',
  birdsMorning: 'audio/se/birds_morning.bin',
  crowEvening: 'audio/se/crow_evening.bin',
  vSummon: 'audio/se/v_summon.bin',
  vOldmanTaunt: 'audio/se/v_oldman_taunt.bin',
  vCookTaunt: 'audio/se/v_cook_taunt.bin',
  vTroublesome: 'audio/se/v_troublesome.bin',
  vOldmanDefeat: 'audio/se/v_oldman_defeat.bin',
  vVillain: 'audio/se/v_villain.bin',
  vDodge: 'audio/se/v_dodge.bin',
  // 2026/12/10 追加(音): 菌王のセリフと声の一致。ため時は「食らい尽くせ！」、
  // 覚醒復活は「ぐおっ！」「手加減せんかい！」をセリフの場面に合わせて追加した。
  vDevour: 'audio/se/v_devour.bin',
  vRoar: 'audio/se/v_roar.bin',
  vNoMercy: 'audio/se/v_no_mercy.bin',
  // 2026/12/10 変更(音): トレーナーの声を性別と一致させる付け替え。
  // 元素材のキャラ帰属(効果音ラボ公式)で判定し、名前も実態に合わせた。
  vGirlDefeat: 'audio/se/v_girl_defeat.bin',
  vBoyDefeat1: 'audio/se/v_boy_defeat1.bin',
  vBoyDefeat2: 'audio/se/v_boy_defeat2.bin',
  vFrustrated: 'audio/se/v_frustrated.bin',
  vLadyDefeat: 'audio/se/v_lady_defeat.bin',
  vGirlWin: 'audio/se/v_girl_win.bin',
  vBoyWin1: 'audio/se/v_boy_win1.bin',
  vBoyWin2: 'audio/se/v_boy_win2.bin',
  vGreetBoy: 'audio/se/v_greet_boy.bin',
  vGreetBoy2: 'audio/se/v_greet_boy2.bin',
  vGreetGirl: 'audio/se/v_greet_girl.bin',
  vGreetGirl2: 'audio/se/v_greet_girl2.bin',
  vNotYet: 'audio/se/v_notyet.bin',
  // 2026/12/16 追加(効果音補完): コード合成で分かりにくかった主音を Kenney CC0 実音源へ代替。
  // 未使用だった在庫パックから選び、出どころは docs/se-credits.md に追記した。
  confirm3: 'audio/se/confirm3.mp3',
  confirm4: 'audio/se/confirm4.mp3',
  rise: 'audio/se/rise.mp3',
  fallTone: 'audio/se/fall_tone.mp3',
  bong: 'audio/se/bong.mp3',
  glass: 'audio/se/glass.mp3',
  sparkle: 'audio/se/sparkle.mp3',
  question: 'audio/se/question.mp3',
  errorLow: 'audio/se/error_low.mp3',
  tick: 'audio/se/tick.mp3',
  cloth1: 'audio/se/cloth1.mp3',
  cloth2: 'audio/se/cloth2.mp3',
  chop: 'audio/se/chop.mp3',
  knifeSlice: 'audio/se/knife_slice.mp3',
  creak2: 'audio/se/creak2.mp3',
  pot: 'audio/se/pot.mp3',
  pluck1: 'audio/se/pluck1.mp3',
  pluck2: 'audio/se/pluck2.mp3',
  step0: 'audio/se/step0.mp3', step1: 'audio/se/step1.mp3', step2: 'audio/se/step2.mp3',
  step3: 'audio/se/step3.mp3', step4: 'audio/se/step4.mp3', step5: 'audio/se/step5.mp3',
  step6: 'audio/se/step6.mp3', step7: 'audio/se/step7.mp3', step8: 'audio/se/step8.mp3',
  step9: 'audio/se/step9.mp3',
};
const seSampleBuffers = new Map<string, AudioBuffer>();
const seSampleLoading = new Map<string, Promise<void>>();

function loadSeSample(name: string): void {
  const path = SE_SAMPLE_PATHS[name];
  if (!path || seSampleBuffers.has(name) || seSampleLoading.has(name)) return;
  const ctx = ensureAudioCtx();
  if (!ctx || typeof fetch !== 'function') return;
  const p = fetch(path)
    .then(r => { if (!r.ok) throw new Error('se fetch ' + r.status); return r.arrayBuffer(); })
    .then(buf => {
      // 2026/12/08: 効果音ラボ分はBGMと同じXORエンコード(.bin)で同梱し、ここで復号する
      if (path.endsWith('.bin')) {
        const bytes = new Uint8Array(buf);
        for (let i = 0; i < bytes.length; i++) bytes[i] = (bytes[i] ?? 0) ^ ENCODED_BGM_KEY.charCodeAt(i % ENCODED_BGM_KEY.length);
        return ctx.decodeAudioData(bytes.buffer as ArrayBuffer);
      }
      return ctx.decodeAudioData(buf);
    })
    .then(decoded => { seSampleBuffers.set(name, decoded); })
    .catch(() => { /* 読めなければ合成音フォールバックのまま */ })
    .finally(() => { seSampleLoading.delete(name); });
  seSampleLoading.set(name, p);
}

function preloadSeSamples(): void {
  Object.keys(SE_SAMPLE_PATHS).forEach(loadSeSample);
}

// 2026/12/11 追加(音の仕上げ): 同じ実音源が鳴っている最中に再び鳴らすと、
// 前の音が残ったまま重なって濁る(多段ヒット表示・全体攻撃の連続着弾など)。
// 同名の音は前の再生を短くフェードして止めてから鳴らし直す(音の奪い合い)。
// 声素材(v〜)は onEnded でダッキングを戻すため、止めた側の onEnded は呼ばない
// (呼び出し側の世代トークンでも二重に守っている)。
const activeSampleVoices = new Map<string, { src: AudioBufferSourceNode; gain: GainNode }>();
// 2026/12/25 修正(周Z): 重ね再生(overlap)・遅延予約分も含め、再生中・予約中の
// 実音源を全て追跡する。ミュートで止める・音量スライダーを再生中にも効かせるため。
// absoluteBase はボスの声のように効果音音量でなくボイス音量に連動する音の基準値。
interface ActiveSampleVoice { src: AudioBufferSourceNode; gain: GainNode; gainScale: number; absoluteBase: number | null }
const allActiveSampleVoices = new Set<ActiveSampleVoice>();
function stealSampleVoice(name: string): void {
  const prev = activeSampleVoices.get(name);
  if (!prev) return;
  activeSampleVoices.delete(name);
  allActiveSampleVoices.delete(prev as ActiveSampleVoice);
  try {
    const ctx = ensureAudioCtx();
    if (ctx) {
      const now = ctx.currentTime;
      prev.gain.gain.cancelScheduledValues(now);
      prev.gain.gain.setValueAtTime(prev.gain.gain.value, now);
      prev.gain.gain.linearRampToValueAtTime(0.0001, now + 0.015);
      prev.src.stop(now + 0.02);
    } else {
      prev.src.stop();
    }
  } catch { /* 止められなくても再生は続ける */ }
}

// 2026/12/25 修正(周Z): 合成音(beep/sweep/noiseBurst)も再生中・予約中を追跡し、
// ミュートで止められるようにする(ゲームオーバーの長い下降音等がミュート後も
// 鳴り続けていた)。終了時刻の stop 予約は従来どおりで、ミュート時は
// stop の呼び直しで終了時刻を前倒しする。
const activeSynthVoices = new Set<{ src: OscillatorNode | AudioBufferSourceNode; gain: GainNode }>();
function trackSynthVoice(src: OscillatorNode | AudioBufferSourceNode, gain: GainNode): void {
  const voice = { src, gain };
  activeSynthVoices.add(voice);
  src.onended = () => { activeSynthVoices.delete(voice); };
}

/** 実音源を鳴らす。鳴らせたら true、まだ読み込めていなければ false (呼び出し側が合成音へフォールバック) */
function playSample(name: string, gainScale: number = 0.6, rateJitter: number = 0, delay: number = 0,
  opts?: { absoluteGain?: number; absoluteBase?: number; onEnded?: () => void; rate?: number; overlap?: boolean }): boolean {
  if (audioMuted) return true; // ミュート時は合成音も鳴らさない
  const ctx = ensureAudioCtx();
  if (!ctx) return false;
  const buffer = seSampleBuffers.get(name);
  if (!buffer) { loadSeSample(name); return false; }
  if (!opts?.overlap) stealSampleVoice(name);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = (opts?.rate ?? 1) * (rateJitter > 0 ? 1 + (Math.random() * 2 - 1) * rateJitter : 1);
  const gain = ctx.createGain();
  gain.gain.value = Math.max(0.0001, opts && typeof opts.absoluteGain === 'number' ? opts.absoluteGain : gainScale * sfxVolume);
  src.connect(gain).connect(ctx.destination);
  const voice: ActiveSampleVoice = {
    src, gain, gainScale,
    absoluteBase: (opts && typeof opts.absoluteBase === 'number') ? opts.absoluteBase : null,
  };
  if (!opts?.overlap) activeSampleVoices.set(name, voice);
  allActiveSampleVoices.add(voice);
  src.onended = () => {
    if (activeSampleVoices.get(name) === voice) activeSampleVoices.delete(name);
    allActiveSampleVoices.delete(voice);
    if (opts && opts.onEnded) opts.onEnded();
  };
  src.start(ctx.currentTime + delay);
  return true;
}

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
  trackSynthVoice(osc, gain);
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
  trackSynthVoice(osc, gain);
  osc.start(t0);
  osc.stop(t0 + duration + 0.03);
}

/**
 * ノイズ(ザーッという音)を鳴らす。水しぶき・風切り音のように「音程のない音」用 (2026/10/13 追加: 釣りの効果音)。
 * フィルターの周波数を freqFrom→freqTo へなめらかに動かすと、水がはねる/吹き抜ける感じになる。
 * @param type 'lowpass'=こもった音(水しぶき) / 'bandpass'・'highpass'=シャッという風切り音
 */
function noiseBurst(duration: number, freqFrom: number, freqTo: number, type: BiquadFilterType = 'lowpass', startGain: number = 0.2, delay: number = 0): void {
  if (audioMuted) return;
  const ctx = ensureAudioCtx();
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(freqFrom, t0);
  filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqTo), t0 + duration);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(Math.max(0.0001, startGain * sfxVolume), t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  src.connect(filter).connect(gain).connect(ctx.destination);
  trackSynthVoice(src, gain);
  src.start(t0);
  src.stop(t0 + duration + 0.03);
}

/** 指定した周波数を、耳につかない範囲(既定±7%)でわずかにランダムにずらす。
 *  2026/09/11 追加: hit()等の高頻度SFXが毎回寸分違わず同じ音程で鳴ると、
 *  連打しているうちに機械的でチープに聞こえてくる(音のマンネリ化)。
 *  合成音源(発振器)ならではの利点として、freq自体を毎回わずかに揺らすだけで
 *  実音源のピッチベンドに相当する効果を安価に得られる。 */
function jitterFreq(freq: number, pct: number = 0.07): number {
  return freq * (1 + (Math.random() * 2 - 1) * pct);
}

/** 実音源の音程を変えて短い旋律として鳴らす。鳴らせたら true。
 *  同じ音源の連続再生で前の音を止めないよう overlap で鳴らす。 */
function playSampleNotes(name: string, rates: number[], gainScale: number, stepSec: number): boolean {
  let played = false;
  rates.forEach((rate, i) => {
    if (playSample(name, gainScale, 0, i * stepSec, { rate, overlap: true })) played = true;
  });
  return played;
}

/** 属性音の直近の発火時刻(属性ごと)。二重発火の抑制に使う */
const lastElementCastAt: Record<string, number> = {};

/** 効果音まとめ。SFX.hit() のように呼ぶ */
const SFX: Record<string, (...args: any[]) => void> = {
  cursor()      { if (!playSample('cursor', 0.35)) beep(jitterFreq(440, 0.03), 0.035, 'square', 0.09); },
  /** 主人公以外の会話用。意味のある音声ではなく、短い「ほにゃ」系の声チップ。 */
  dialogueBlip(pitch: number = 0) {
    const base = 245 + Math.max(-55, Math.min(80, pitch));
    beep(jitterFreq(base, 0.035), 0.055, 'triangle', 0.075);
    beep(jitterFreq(base * 1.28, 0.04), 0.045, 'sine', 0.045, 0.035);
  },
  // 2026/09/14 修正: 「はい/いいえ」確認ダイアログ(港の乗船確認・どうぐや入店確認など、
  // ゲーム中いちばん頻繁に開く確認ダイアログ)のたびにこのmenu()が鳴るが、square波の
  // 鋭いbeepがスマホのスピーカーだと「プルプルプルル」という電話の呼び出し音のように
  // 聞こえるという報告を受けて調整。前回(09-13)はTTSのrate/pitchを疑って直したが、
  // 確認ダイアログの文言はTTS(speakDialogueLine)を通していないため無関係だった。
  // 本命はこちらの単発square波beepと判断し、triangle波の2音チャイムに差し替えて
  // 電子ブザーっぽさを削った(実機未検証、変わらなければ引き続き要調査)。
  menu()        { if (!playSample('confirm', 0.45)) { beep(660, 0.05, 'triangle', 0.13); beep(880, 0.06, 'triangle', 0.1, 0.045); } },
  cancel()      { if (!playSample('back', 0.45)) beep(320, 0.06,  'square', 0.12); },
  /** 押せないボタン・選べない項目の「禁止」音 (2026/12/08 追加) */
  denied()      { if (!playSample('denied', 0.5)) { beep(185, 0.09, 'square', 0.14); beep(185, 0.09, 'square', 0.12, 0.1); } },

  // 2026/10/22 更新: 命中音は戦闘中もっとも頻繁に鳴るため、ダメージ量で
  // 軽い/中くらい/重いを聞き分けられるようにする。会心時は呼び出し側の
  // critHit()を優先し、通常hitを重ねない。
  // 引数なしの既存呼び出しと静的検査との互換性を保つ基本音。
  hit() { if (!playSample(Math.random() < 0.5 ? 'punchLight1' : 'punchLight2', 0.55, 0.06)) beep(jitterFreq(150), 0.09, 'square', 0.22); },
  hitByDamage(damage: number = 0, critical: boolean = false) {
    if (critical) return;
    const tier = damage >= 24 ? 'heavy' : damage >= 11 ? 'medium' : 'light';
    // 2026/12/08: 効果音ラボのパンチ音へ差し替え (軽い/中/重いの3段階、重いは2種を回す)。
    // 読み込めていない間は従来の合成音で鳴らす。
    if (tier === 'heavy') {
      if (!playSample(Math.random() < 0.5 ? 'punchHeavy1' : 'punchHeavy3', 0.7, 0.05)) {
        sweep(jitterFreq(310, 0.06), 105, 0.2, 'square', 0.3);
        noiseBurst(0.13, 1800, 500, 'lowpass', 0.12);
      }
    } else if (tier === 'medium') {
      if (!playSample('punchHeavy2', 0.6, 0.06)) {
        sweep(jitterFreq(225, 0.07), 125, 0.15, 'square', 0.24);
        beep(jitterFreq(520, 0.06), 0.055, 'triangle', 0.1, 0.025);
      }
    } else {
      if (!playSample(Math.random() < 0.5 ? 'punchLight1' : 'punchLight2', 0.5, 0.07)) {
        beep(jitterFreq(175, 0.09), 0.075, 'square', 0.2);
        beep(jitterFreq(350, 0.045), 0.04, 'triangle', 0.08, 0.025);
      }
    }
  },
  hitBig()      { if (!playSample('punchHeavy1', 0.8, 0.04)) sweep(jitterFreq(280, 0.05), jitterFreq(90, 0.1), 0.18, 'square', 0.28); },
  // 2026/12/08 追加(音の点検): 缶づめ兵など金属っぽい敵への打撃はロボットパンチ音
  hitMetal()    { if (!playSample('punchRobot', 0.6, 0.05)) beep(jitterFreq(190), 0.09, 'square', 0.2); },
  defend()      { if (!playSample('shield', 0.6, 0.03)) beep(jitterFreq(220, 0.04), 0.1, 'triangle', 0.18); },

  // 2026/10/20 追加: 「アクション(攻撃・技)の効果音が出ていない」との指摘で調査。
  //   attack / critHit / pickup / select / warp は、呼び出す側(戦闘のカメラ・図鑑・迷路)には書いてあったのに、
  //   このファイルに本体が無く、`typeof SFX.attack === 'function'` の確認で毎回すり抜けて無音になっていた(呼び出しだけ残った死んだコード)。
  //   本体を足して鳴るようにした。あわせて、技の属性ごとの音(elementCast)と、魔法のフォーク用の音も追加。
  /** 攻撃の振り(風切り音)。モーションの系統で音を選ぶ。
   *  2026/12/11 修正(音の仕上げ): 以前は全モーションで刀音が鳴り、平手打ち・爪・
   *  体当たり等の攻撃でも「剣の音+パンチ音」が重なって聞こえていた。
   *  刀音は斬撃系(slash/thrust/smash)だけにし、体を使う動きは風切り音の合成音、
   *  ブレス・弾は属性音/発射音が別にあるので振り音を鳴らさない。 */
  attack(type: string = 'normal') {
    if (type === 'breath' || type === 'bolt') return;
    if (type === 'slash') {
      if (!playSample('katanaSwing', 0.48, 0.05)) noiseBurst(0.14, jitterFreq(2400, 0.08), 700, 'bandpass', 0.15);
    } else if (type === 'thrust') {
      if (!playSample('iai', 0.48, 0.04)) noiseBurst(0.11, 3400, 900, 'bandpass', 0.14);
    } else if (type === 'smash') {
      if (!playSample('katanaMulti', 0.42, 0.04)) {
        noiseBurst(0.2, 520, 150, 'lowpass', 0.2);
        sweep(jitterFreq(150, 0.06), 70, 0.17, 'triangle', 0.2);
      }
    } else if (type === 'clamp') {
      if (!playSample('metalClick', 0.5, 0.06)) noiseBurst(0.08, 3600, 1200, 'highpass', 0.12);
    } else if (type === 'bodyslam' || type === 'roll' || type === 'headbutt') {
      if (!playSample('cloth2', 0.55, 0.05, 0, { rate: 0.8 })) noiseBurst(0.22, 700, 180, 'lowpass', 0.16);
    } else {
      // normal / spin / jump / wobble / slap / claw / doubleSlap など体を使う動き。
      // 2026/12/16: ノイズ合成の風切り音は攻撃と分かりにくかったため布の振り音へ代替
      if (!playSample(Math.random() < 0.5 ? 'cloth1' : 'cloth2', 0.5, 0.06)) noiseBurst(0.2, jitterFreq(2300, 0.08), 650, 'bandpass', 0.13);
    }
  },
  /** 会心の一撃: 重い打撃音+高い金属音 (2026/12/11: 居合音の重ねをやめ、打撃音1系統にそろえた) */
  critHit() {
    if (playSample('punchHeavy1', 0.65, 0.03)) {
      playSample('glass', 0.4, 0, 0.09, { rate: 1.25, overlap: true });
    } else {
      sweep(900, 180, 0.13, 'square', 0.26);
      noiseBurst(0.1, 4200, 1500, 'highpass', 0.15);
      beep(1320, 0.1, 'triangle', 0.18, 0.03);
      beep(1760, 0.14, 'triangle', 0.14, 0.09);
    }
  },
  /** 技を放つ音。属性ごとに違う: 炎=燃え上がる / 水=しぶき / 自然=葉ずれ / 光=きらめき / 闇=低い唸り */
  elementCast(element: string = 'fire') {
    // 2026/12/11 追加(音の仕上げ): 属性演出は攻撃側と着弾側の両方から呼ばれる経路があり、
    // 同じ属性音が約250ms差で二重に鳴っていた。同じ属性は400ms以内の再発火を止める。
    const nowMs = performance.now();
    if (nowMs - (lastElementCastAt[element] ?? -1000) < 400) return;
    lastElementCastAt[element] = nowMs;
    // 2026/12/08: 属性ごとの質感を実音源で重ねる (炎=斬撃の風 / 水=ガラスのしぶき /
    // 自然=葉ずれ代わりのページめくり / 光=弦のはじき / 闇=低いきしみ)
    // 2026/12/09 効果音見直し: 炎=火炎魔法 / 水=水しぶき / 自然=葉ずれ の実音源へ差し替え
    // 2026/12/16: 実音源の上に重ねていた合成音が属性を分かりにくくしていたため外し、
    // 属性ごとの実音源だけを主音にした。読み込み前だけ従来の短い合成音で知らせる。
    const played =
      element === 'water' ? playSample('waterSplash', 0.55) :
      element === 'nature' ? playSample('leafRustle', 0.55) :
      element === 'light' ? playSample('sparkle', 0.45) :
      element === 'dark' ? playSample('creak2', 0.55) :
      playSample('fireMagic', 0.55);
    if (!played) sweep(element === 'dark' ? 280 : 480, element === 'dark' ? 90 : 900, 0.22, 'sine', 0.12);
  },
  // 魔法のフォーク: ため(きらめきが駆け上がる) → 投げる(風を切る) → 命中(重い一撃+澄んだ音)
  forkCharge() {
    if (!playSample('rise', 0.5)) sweep(420, 1500, 0.65, 'triangle', 0.12);
  },
  forkThrow() {
    if (!playSample('knifeSlice', 0.5, 0.04)) noiseBurst(0.32, 3600, 900, 'bandpass', 0.17);
  },
  forkHit() {
    if (!playSample('chop', 0.65, 0.04)) sweep(jitterFreq(300, 0.05), 80, 0.2, 'square', 0.3);
    playSample('glass', 0.35, 0, 0.05, { rate: 1.15, overlap: true });
  },
  // 迷路・図鑑で呼ばれていたが本体が無かったもの
  pickup() { if (!playSample('pickup', 0.5, 0.04)) { beep(jitterFreq(880, 0.03), 0.06, 'triangle', 0.13); beep(jitterFreq(1175, 0.03), 0.09, 'triangle', 0.12, 0.05); } },
  select() { if (!playSample('select', 0.4)) beep(jitterFreq(520, 0.03), 0.06, 'triangle', 0.12); },
  warp()   { if (!playSample('warpSe', 0.55)) { sweep(300, 1400, 0.35, 'sine', 0.14); sweep(1400, 300, 0.3, 'triangle', 0.1, 0.3); } },
  // 2026/09/16 追加: 「足音が無い」との指摘を受けて追加。移動中に一定間隔で鳴らす、
  // ごく短く控えめな「コッ」という低めの音。毎回わずかにピッチを揺らして単調さを消す。
  footstep()    { if (!playSample('step' + Math.floor(Math.random() * 10), 0.3, 0.05)) beep(jitterFreq(110, 0.12), 0.045, 'square', 0.07); },
  heal()        { if (!playSample('healMagic', 0.5)) { playSample('pluck1', 0.45); [523, 659, 784].forEach((f, i) => beep(f, 0.14, 'sine', 0.12, i * 0.07)); } },
  /** MP回復 (2026/12/08 追加、効果音ラボ「ゲージ回復」) */
  mpHeal()      { if (!playSample('gaugeHeal', 0.5)) { playSample('pluck1', 0.4); beep(784, 0.12, 'sine', 0.1); beep(1047, 0.14, 'sine', 0.1, 0.07); } },
  /** 状態治療・復活のくすり (2026/12/08 追加、効果音ラボ「ステータス治療」) */
  cure()        { if (!playSample('cure', 0.5)) { playSample('pluck1', 0.4); [659, 784, 988].forEach((f, i) => beep(f, 0.12, 'sine', 0.1, i * 0.06)); } },
  /** 船の出航 (2026/12/08 追加、効果音ラボ「大型船の汽笛」) */
  shipWhistle() { if (!playSample('shipWhistle', 0.45)) { sweep(220, 330, 0.4, 'triangle', 0.12); } },
  /** 敵船との接触 (2026/12/08 追加、効果音ラボ「船が岩に衝突」) */
  shipCrash()   { if (!playSample('shipCrash', 0.6)) { noiseBurst(0.25, 900, 200, 'lowpass', 0.2); } },
  /** 敵船がこちらに気づいたときの発見音 (2026/12/10 追加) */
  enemyNotice() { if (!playSample('enemyNotice', 0.55)) { beep(1320, 0.07, 'square', 0.12); beep(1320, 0.07, 'square', 0.12, 0.11); beep(1760, 0.09, 'square', 0.12, 0.22); } },
  /** 崩れる音 (最終ボス撃破など) */
  collapse()    { if (!playSample('collapse', 0.5)) { noiseBurst(0.4, 600, 150, 'lowpass', 0.16); } },
  /** 海図・図鑑を開く紙の音 (2026/12/11: 実測-24.8 LUFSと小さかったため持ち上げた) */
  page()        { if (!playSample('paper', 0.9, 0.03)) { noiseBurst(0.12, 3000, 1500, 'highpass', 0.08); } },
  /** 敵・ボス・トレーナーの声 (2026/12/08 追加、効果音ラボ声素材。nameはSE_SAMPLE_PATHSのv〜) */
  // 2026/12/08 変更: ボス・トレーナーの声もタケオのボイスと同じ仕組みに乗せる。
  // ボイス設定(オン/オフ・音量)に連動し、再生中はBGMを下げる(ダッキング)。
  voice(name: string) {
    if (typeof window.isTakeoVoiceEnabled === 'function' && !window.isTakeoVoiceEnabled()) return;
    const vol = typeof window.getVoiceVolume === 'function' ? window.getVoiceVolume() : 0.9;
    const token = ++voiceDuckToken;
    const played = playSample(name, 0.85, 0, 0, {
      absoluteGain: 0.85 * vol,
      absoluteBase: 0.85,
      onEnded: () => { if (token === voiceDuckToken) setBgmDucking(false, 'bossVoice'); },
    });
    if (played) setBgmDucking(true, 'bossVoice');
  },

  captureThrow(){ if (!playSample('cloth1', 0.5, 0.04, 0, { rate: 1.15 })) sweep(260, 700, 0.25, 'sine', 0.15); },
  // 2026-12-02 追加(お弁当箱の捕獲演出): 箱がゆれるたびの短い「カタッ」という音。
  captureTick() { if (!playSample('metalClick', 0.7)) beep(1250, 0.05, 'square', 0.12); },
  captureSuccess() { if (!playSample('confirm4', 0.85)) [392, 494, 659, 784].forEach((f, i) => beep(f, 0.12, 'triangle', 0.2, i * 0.09)); playSample('coins1', 0.4, 0, 0.18, { overlap: true }); },
  captureFail() { if (!playSample('fallTone', 0.55)) sweep(320, 120, 0.28, 'sawtooth', 0.2); },

  levelUp()     { if (!playSampleNotes('pluck1', [1, 1.26, 1.5, 2], 0.55, 0.09)) [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.13, 'square', 0.2, i * 0.08)); },
  skillReady()  { if (!playSample('rise', 0.5, 0, 0, { rate: 1.2 })) sweep(220, 880, 0.32, 'sawtooth', 0.16); },
  // 2026/12/02 追加(戦闘の刷新E・音): ボスの必殺技の前の「ため」の音。低い音から高い音へ
  // 上がっていく溜めの音(約0.8秒)。forkCharge は捕獲の音、skillReady は技名バナーの音で
  // 流用すると混乱するため、ボス必殺技の溜め専用に新しく作った。1050msの待ちの間に収まる。
  bossChargeUp() {
    if (!playSample('rise', 0.55, 0, 0, { rate: 0.62 })) sweep(180, 900, 0.8, 'sine', 0.14);
    playSample('bong', 0.45, 0, 0.72, { rate: 0.8, overlap: true });
  },
  // 2026/12/11 追加: ため攻撃の音。chargeGather=ため開始(光が集まる上昇音)、
  // chargePulse=ため中の小さな脈動音(少しずつ上がる)、chargeRelease=解放の閃光音、
  // counterSlash=反撃の切り返し音。ボス必殺の溜め音とは分けて作った
  chargeGather() {
    if (!playSample('rise', 0.5, 0, 0, { rate: 0.85 })) sweep(240, 760, 0.65, 'sine', 0.12);
  },
  chargePulse(step: number = 0) {
    const rate = 0.9 + Math.min(6, Math.max(0, step)) * 0.09;
    if (!playSample('tick', 0.4, 0, 0, { rate, overlap: true })) beep(520 + Math.min(6, Math.max(0, step)) * 45, 0.07, 'triangle', 0.05);
  },
  chargeRelease() {
    if (!playSample('sparkle', 0.5)) sweep(900, 1800, 0.12, 'triangle', 0.14);
    playSample('cloth1', 0.4, 0, 0, { rate: 1.3, overlap: true });
  },
  counterSlash() {
    if (!playSample('knifeSlice', 0.55, 0.03, 0, { rate: 1.2 })) sweep(1400, 500, 0.09, 'sawtooth', 0.1);
  },
  // 2026/12/11 追加: まねるの合図音(短い2音)と背水の一撃の着弾音(HPが低いほど強い)
  mimicCopy() {
    if (!playSample('question', 0.7)) { beep(784, 0.07, 'triangle', 0.09); beep(1175, 0.09, 'triangle', 0.1, 0.08); }
  },
  desperateStrike(intensity: number = 0) {
    const inten = Math.max(0, Math.min(1, intensity));
    if (!playSample('chop', 0.45 + inten * 0.35, 0.03, 0, { rate: 0.9 + inten * 0.35 })) {
      sweep(300 + inten * 300, 900 + inten * 700, 0.1, 'sawtooth', 0.08 + inten * 0.07);
    }
  },
  evolve()      { if (!playSample('rise', 0.55, 0, 0, { rate: 0.8 })) [330, 415, 523, 659, 880].forEach((f, i) => beep(f, 0.15, 'triangle', 0.2, i * 0.09)); playSample('sparkle', 0.4, 0, 0.3, { overlap: true }); },

  // 2026/12/16 追加(効果音補完): バフ/デバフ/状態異常/回避は専用音が無く、
  // 技名表示だけでは何が起きたか音で分からなかった。上昇・下降・不穏・風切りで分ける。
  buffUp()      { if (!playSample('rise', 0.45, 0, 0, { rate: 1.1 })) sweep(400, 900, 0.3, 'sine', 0.12); },
  debuffDown()  { if (!playSample('fallTone', 0.45, 0, 0, { rate: 0.9 })) sweep(700, 250, 0.3, 'sine', 0.12); },

  // 2026/12/11 調整(音の仕上げ): coins1は実測-23.1 LUFSで他のSE(-16.4前後)より約7dB小さかったため持ち上げた
  coin()        { if (!playSample('coins1', 0.8, 0.03)) { beep(jitterFreq(988, 0.03), 0.06, 'square', 0.16); beep(jitterFreq(1318, 0.03), 0.08, 'square', 0.14, 0.05); } },
  chest()       { if (playSample('latch', 0.5)) { playSample('coins1', 0.55, 0, 0.12); } else { [440, 587, 698].forEach((f, i) => beep(f, 0.1, 'sine', 0.075, i * 0.07)); } },
  // 2026/12/03 追加: 金の宝箱専用の「ピコーン」。ふつうの宝箱(chest: 440〜698Hzの控えめな3音)とは
  // はっきり差をつけるため、高い音が一気に跳ね上がる主音(1568→3136Hzのsineスイープ)に、
  // 駆け上がるきらめき(2093/2637/3136Hz)と最後に残る高い余韻(4186Hz)を重ねた。
  // 全体で約0.6秒。beep/sweep 経由なので、ミュート・音量設定は他の効果音と同じに効く。
  goldChest() {
    playSample('coins2', 0.75);
    playSample('sparkle', 0.45, 0, 0.08, { overlap: true });
  },
  // 2026/12/03 追加(dh): 動くチョコ壁の音。rumble=壁が上がる前の「ゴゴゴ」という地鳴り(警告用)。
  // thud=壁がせり上がりきった瞬間の「ドンッ」。どちらも低い音だけにして、戦闘の音と区別する。
  chocoRumble() {
    if (!playSample('collapse', 0.4, 0.03, 0, { rate: 0.75 })) noiseBurst(0.55, 320, 70, 'lowpass', 0.16);
  },
  chocoThud() {
    if (!playSample('pot', 0.7, 0.03, 0, { rate: 0.7 })) noiseBurst(0.16, 700, 180, 'lowpass', 0.22);
  },
  // 2026/12/03 追加(dj): 驚き要素5つの音。surprisePop=壁が剥がれる・大群が現れる・
  // 偽の出口が消えるときの「ポンッ」。pitfallFall=落とし穴に落ちるときの「ヒュ〜ッ」。
  surprisePop() {
    if (!playSample('question', 0.75, 0, 0, { rate: 1.25 })) sweep(320, 980, 0.12, 'sine', 0.15);
  },
  pitfallFall() {
    if (!playSample('fallTone', 0.55, 0, 0, { rate: 0.75 })) sweep(920, 170, 0.55, 'sine', 0.14);
    playSample('drop', 0.45, 0, 0.5, { overlap: true });
  },
  // 2026/12/10 追加: ステージ7の鉄板を踏んだときの「ジューッ」(自前合成のみ)
  grillSizzle() {
    // 焼ける音そのものはノイズが最も近いため、炎の実音源を薄く重ねて場面を分かるようにする
    playSample('fireMagic', 0.22);
    noiseBurst(0.45, 5200, 2400, 'highpass', 0.12);
  },
  // ごほうびのファンファーレ(旧ガチャ音を汎用ジングルとして改名。2026/12/06 ガチャ削除)
  fanfare()     { if (!playSampleNotes('pluck2', [1, 1.26, 1.5, 2], 0.5, 0.07)) [300, 500, 700, 900, 1200].forEach((f, i) => beep(f, 0.08, 'square', 0.13, i * 0.05)); },
  // ピエロのルーレット演出 (2026/12/09 追加: ダブルアップ大刷新)。自前合成のみで外部音源は使わない。
  // drumroll=近づいたときの短い太鼓の連打、rouletteTick=ルーレットが回る間のカチカチ音。
  drumroll()    { let played = false; for (let i = 0; i < 14; i++) if (playSample('tick', 0.45, 0, i * 0.045, { rate: 0.8, overlap: true })) played = true; if (!played) for (let i = 0; i < 14; i++) noiseBurst(0.03, 900, 500, 'bandpass', 0.12, i * 0.045); playSample('bong', 0.5, 0, 0.63, { overlap: true }); },
  rouletteTick() { if (!playSample('tick', 0.4, 0, 0, { overlap: true })) beep(1100, 0.03, 'square', 0.07); },
  // クイズ専用の正解/不正解音 (2026/12/09 効果音見直し: レベルアップ音・捕獲失敗音の流用をやめた)
  quizCorrect() { if (!playSample('confirm3', 0.55)) [784, 988, 1319].forEach((f, i) => beep(f, 0.11, 'triangle', 0.16, i * 0.07)); },
  quizWrong()   { if (!playSample('errorLow', 0.55)) { beep(220, 0.14, 'triangle', 0.14); beep(185, 0.2, 'triangle', 0.12, 0.13); } },
  // 「タメ」演出用(2026/08/15追加・仕様会議⑩。2026/12/06 ガチャ削除で改名): 段階が多いほど
  // 駆け上がる音のステップ数と最終到達音の高さが上がり、盛り上がりが伝わるようにしている
  chargeUp(rarity: number = 1) {
    if (!playSample('rise', 0.45, 0, 0, { rate: 0.8 + Math.min(5, Math.max(1, rarity)) * 0.12 })) {
      const steps = 4 + rarity * 2;
      for (let i = 0; i < steps; i++) beep(260 + i * 40, 0.09, 'sine', 0.09, i * (0.32 / steps));
    }
  },
  save()        { if (!playSample('confirm2', 0.45)) { beep(700, 0.05, 'sine', 0.14); beep(900, 0.08, 'sine', 0.14, 0.06); } },

  bossAppear()  { let played = false; [0.75, 0.75, 1, 0.75].forEach((rate, i) => { if (playSample('bong', 0.65, 0, i * 0.24, { rate, overlap: true })) played = true; }); if (!played) [110, 110, 146, 110].forEach((f, i) => beep(f, 0.22, 'sawtooth', 0.24, i * 0.24)); },
  // 2026/12/02 追加(ボス戦の会話演出): ボス登場の短い叫び。低い唸り声のような音。
  // bossAppear(登場の合図のフレーズ)とは別で、登場演出の着地の瞬間に鳴らす。
  bossRoar()    {
    if (!playSample('creak2', 0.6, 0.03, 0, { rate: 0.65 })) sweep(180, 55, 0.7, 'sawtooth', 0.28);
    playSample('bong', 0.5, 0, 0.05, { rate: 0.6, overlap: true });
  },
  victory()     { if (!playSampleNotes('pluck1', [1, 1.26, 1.5, 2, 2.52], 0.55, 0.1)) [523, 659, 784, 1047, 1319].forEach((f, i) => beep(f, 0.16, 'square', 0.18, i * 0.1)); },
  wipe()        { if (!playSampleNotes('pluck1', [1.5, 1.26, 1, 0.84], 0.45, 0.18)) [400, 340, 280, 220].forEach((f, i) => beep(f, 0.22, 'sawtooth', 0.18, i * 0.18)); },
  flee()        { if (!playSample('fleeSe', 0.5)) sweep(440, 900, 0.2, 'sine', 0.14); },
  fleeSuccess() {
    if (!playSample('confirm3', 0.5, 0, 0, { rate: 1.1 })) sweep(360, 980, 0.28, 'triangle', 0.16);
  },
  allOutStart() {
    if (!playSample('cloth1', 0.55, 0.04, 0, { rate: 0.85 })) noiseBurst(0.22, 900, 180, 'lowpass', 0.16);
    playSample('bong', 0.45, 0, 0.06, { rate: 0.9, overlap: true });
  },
  allOutStrike(index: number = 0) {
    const rates = [1, 1.12, 1.26, 1.5, 1.68, 2];
    const rate = rates[Math.abs(index) % rates.length] ?? 1;
    if (!playSample('pluck2', 0.4, 0, 0, { rate, overlap: true })) sweep(330 * rate, 594 * rate, 0.12, 'triangle', 0.11);
  },
  allOutFinish() {
    playSample('iai', 0.6, 0.02);
    playSample('punchHeavy1', 0.65, 0.03, 0.08);
    playSample('collapse', 0.3, 0.02, 0.1);
    playSampleNotes('pluck1', [1, 1.26, 1.5, 2], 0.45, 0.07);
  },
  enemyDefeat() {
    if (!playSample('fall', 0.55, 0.04)) sweep(260, 90, 0.3, 'sawtooth', 0.16);
    playSample('drop', 0.4, 0.04, 0.05);
  },
  allyFaint() {
    if (!playSample('fallTone', 0.5, 0, 0, { rate: 0.8 })) sweep(420, 150, 0.32, 'sine', 0.16);
    playSample('drop', 0.4, 0.04, 0.08, { overlap: true });
  },

  // 2026/10/07 追加: 拠点(島)帰還時の「全快ジングル」 (テテテテッ・テッ・テー♪)
  inn() {
    if (!playSampleNotes('pluck1', [1, 1.12, 1.26, 1.5, 2], 0.55, 0.105)) {
      [523.25, 587.33, 659.25, 698.46, 783.99, 1046.50].forEach((f, i) => beep(f, i === 5 ? 0.45 : 0.11, 'triangle', 0.22, i * 0.105));
    }
  },

  stageClearFanfare() {
    if (!playSampleNotes('pluck2', [1, 1.26, 1.5, 2, 1.68, 2], 0.55, 0.11)) {
      [523.25, 659.25, 783.99, 1046.50, 880.00, 1046.50].forEach((f, i) => beep(f, i >= 4 ? 0.35 : 0.12, 'square', 0.22, i * 0.11));
    }
    playSample('confirm4', 0.65, 0, 0.55, { overlap: true });
  },

  // 2026/10/07 追加: 全滅時のゲームオーバーシネマティックSE
  // 2026/12/16 変更(絶望度): 下降5音だけでは軽かったため、暗転と同時に
  // 重い地響き(低音スイープ+崩れる実音源+こもったノイズ)を落とし、一拍の
  // 静寂のあと下降音を遅く・低く重ね、最後は短調の和音を長く残す。
  // 全て既存の合成方式と既存実音源(collapse)の範囲で、新規音源は足さない。
  // 音量は beep/sweep/noiseBurst/playSample が sfxVolume とミュートに連動する。
  gameOver() {
    // 0.00秒: 暗転の地響き。画面のゆれ設定は呼び出し側のカメラゆれが担う
    sweep(96, 30, 1.15, 'sine', 0.42);
    noiseBurst(0.95, 520, 70, 'lowpass', 0.26);
    playSample('collapse', 0.5, 0, 0.04);
    // 0.50秒: 低い持続音(静寂の中で沈む)。下降音の下支え
    beep(65.41, 2.7, 'sine', 0.16, 0.5);   // C2
    beep(98.00, 2.7, 'triangle', 0.07, 0.5); // G2
    // 0.55秒〜: 下降音。間隔を広げ(0.28→0.42秒)、各音に半音下のうなりを重ねる
    const notes = [392.00, 369.99, 349.23, 311.13, 261.63]; // G4 -> F#4 -> F4 -> Eb4 -> C4
    notes.forEach((f, i) => {
      const t = 0.55 + i * 0.42;
      beep(f, 0.68, 'sawtooth', 0.13, t);
      beep(f * 0.5, 0.74, 'sine', 0.2, t);
      beep(f * 0.25, 0.8, 'sine', 0.12, t);
    });
    // 2.65秒: 締めの短調和音(C-Eb-G)を長く残して余韻で終わる
    [130.81, 155.56, 196.00].forEach(f => {
      beep(f, 1.35, 'triangle', 0.14, 2.65);
      beep(f * 0.5, 1.45, 'sine', 0.12, 2.65);
    });
    sweep(72, 28, 1.3, 'sine', 0.2, 2.65);
  },

  // エンカウント演出 (2026/08/15追加・仕様会議④): 「てれてれてれ…ジャジャーン」
  encounterJingle() {
    let played = false;
    for (let i = 0; i < 5; i++) if (playSample('tick', 0.45, 0, i * 0.075, { rate: 1 + i * 0.08, overlap: true })) played = true;
    if (!played) [700, 740, 700, 760, 820].forEach((f, i) => beep(f, 0.05, 'square', 0.13, i * 0.075));
    playSample('bong', 0.65, 0, 0.44, { rate: 0.85, overlap: true });
  },

  // 胃袋・食中毒システム (2026/08/01 追加)
  // 2026/12/08 変更: 効果音ラボ「お菓子を食べる」へ差し替え (読み込めていない間は従来のもぐもぐ合成音)
  // 2026/12/11 調整(音の仕上げ): eatは実測-22.3 LUFSで他のSEより約6dB小さかったため持ち上げた
  eat()         { if (!playSample('eat', 0.95, 0.03)) [260, 300, 260, 320].forEach((f, i) => beep(f, 0.07, 'triangle', 0.15, i * 0.09)); },
  // 2026/10/13 追加: 釣りの効果音(島の釣り場)。水の音はノイズ、アタリ・ピチピチは短いビープで合成する。
  fishCast()    { if (!playSample('cloth1', 0.45, 0.04, 0, { rate: 1.25 })) noiseBurst(0.22, 1800, 5000, 'bandpass', 0.12); },
  fishSplash(power: number = 1) {
    const p = Math.max(0.4, Math.min(2, power));
    if (!playSample('waterSplash', Math.min(0.8, 0.35 * p), 0.05, 0, { rate: 1.15 })) noiseBurst(0.18 + 0.12 * p, 2600, 450, 'lowpass', 0.14 * p);
  },
  fishBite()    { if (!playSample('tick', 0.55, 0, 0, { rate: 1.4, overlap: true })) beep(988, 0.07, 'triangle', 0.2); playSample('pluck2', 0.4, 0, 0.08, { rate: 1.5, overlap: true }); },
  rowing()      { playSample('waterSplash', 0.22, 0.05, 0, { rate: 0.9, overlap: true }); },
  whirlBoost()  { if (!playSample('warpSe', 0.4)) sweep(300, 1400, 0.35, 'sine', 0.1); },
  fishJump()    { if (!playSample('waterSplash', 0.45, 0.05, 0, { rate: 1.35 })) sweep(320, 900, 0.22, 'sine', 0.13); },
  fishFlop()    { let played = false; [0, 0.17, 0.33, 0.46, 0.57].forEach((d, i) => { if (playSample('drop', 0.4, 0.08, d, { rate: 1.2 - i * 0.06, overlap: true })) played = true; }); if (!played) [0, 0.17, 0.33, 0.46, 0.57].forEach((d, i) => beep(jitterFreq(220 - i * 18, 0.08), 0.045, 'triangle', 0.15, d)); },
  fishFail()    { if (!playSample('fallTone', 0.45, 0, 0, { rate: 1.1 })) sweep(520, 190, 0.25, 'sine', 0.12); },
  poisonHit()   { if (!playSample('errorLow', 0.6, 0, 0, { rate: 0.8 })) sweep(180, 70, 0.3, 'sawtooth', 0.22); },

  sweetPotatoChirp() {
    if (!playSampleNotes('pluck2', [1.5, 2], 0.4, 0.08)) sweep(784, 1174, 0.12, 'sine', 0.16);
  },
  sweetPotatoHappy() {
    if (!playSampleNotes('pluck2', [1.26, 1.5, 2, 2.52], 0.4, 0.055)) [880, 1046, 1318, 1760].forEach((f, i) => beep(f, 0.1, 'sine', 0.15, i * 0.055));
  },
  sweetPotatoSad() {
    if (!playSampleNotes('pluck1', [1, 0.84, 0.75], 0.4, 0.1)) [659, 523, 440].forEach((f, i) => beep(f, 0.16, 'sine', 0.12, i * 0.1));
  },
};


/* ---------------------------------------------------------
   BGM (音源ファイルはユーザー側で用意する想定)
--------------------------------------------------------- */
// 2026/09/16 修正: 「BGM切り替えがel.src差し替え→即playのハードカットで味気ない」との
// 指摘を受け、クロスフェード対応に変更。#bgm-player と #bgm-player-2 の2つを交互に使い、
// 再生中の側をフェードアウトしながら、もう片方に新しい曲をフェードインで重ねる。
let bgmActiveSlot: 1 | 2 = 1;
let bgmFadeToken = 0; // 短時間に連続で曲が切り替わった場合、古いフェードループを打ち切るための世代カウンタ
// 2026/12/11 追加(離席復帰): 「今はBGMが鳴っているべきか」の再生意図。
// playBgm で立て、stopBgm(意図的な静寂演出)で下ろす。離席中にブラウザ/OSが
// 再生を止めても、復帰時に意図が立っていれば再開できるようにするため。
let bgmIntentPlaying = false;

// HTMLMediaElement.volume は 0〜1 以外を受け付けない。
// フェードの割り込みやブラウザ側の丸めで一時的に範囲外になっても、
// その値をそのまま代入して IndexSizeError を起こさないようにする。
function clampAudioVolume(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

function getBgmEl(slot: 1 | 2 = bgmActiveSlot): HTMLAudioElement | null {
  return document.getElementById(slot === 1 ? 'bgm-player' : 'bgm-player-2') as HTMLAudioElement | null;
}

// 2026/12/06 追加(タケオのボイス): ボイス再生中はBGMを少し下げる(ダッキング)。
// 実効音量は常にこの係数を掛けた値にし、曲切り替え・音量変更・ミュートの
// どの経路でもダッキングが外れないようにする。
let bgmDuckFactor = 1;
let voiceDuckToken = 0; // ボイスのダッキング世代 (重なった声の後始末用)
// 2026/12/25 修正(周Z): ダッキングは声の系統(タケオ/ボスの声)ごとに数える。
// 1つの係数を共有していたため、会話送りの stopTakeoVoice がボスの声の
// 再生中でも音量を戻し、逆にボスの声の終了がタケオ再生中の音量を戻していた。
const bgmDuckSources = new Set<string>();
// 2026/12/08 追加(監視監査): BGMのラウドネスが曲ごとに最大10.45dBばらついていたため、
// 実測LUFSから -16 LUFS 基準の曲別ゲインを掛ける(音源ファイル自体は変更しない)。
// HTMLAudioElementのvolumeは1.0が上限のため、基準より小さい曲はそのまま(下げ方向のみ補正)。
const BGM_TRACK_GAIN: Record<string, number> = {
  'autumn_forest.bin': 0.508, // -10.12 LUFS
  'battle.bin': 0.372, // -7.42 LUFS
  'boss1.bin': 0.601, // -11.58 LUFS
  'boss_alt2.bin': 0.761, // -13.63 LUFS
  'boss_alt3.bin': 0.496, // -9.91 LUFS
  'box.bin': 0.598, // -11.53 LUFS
  'desert.bin': 0.580, // -11.27 LUFS
  'dragon_stage.bin': 0.820, // -14.28 LUFS
  'final_battle.bin': 1.000, // -16.25 LUFS
  'forest_plain.bin': 0.543, // -10.69 LUFS
  'haunted_house.bin': 1.000, // -17.87 LUFS
  'island.bin': 1.000, // -16.29 LUFS
  'mysterious_forest.bin': 0.571, // -11.13 LUFS
  'peaceful_beach.bin': 0.649, // -12.24 LUFS
  'peaceful_stage.bin': 0.914, // -15.22 LUFS
  'sail_area1.bin': 1.000, // -16.25 LUFS
  'sail_area3.bin': 1.000, // -16.63 LUFS
  'sail_area4.bin': 0.501, // -9.99 LUFS (2026/12/13 PeriTune「Dim2」、しんかい封印海域)
  'sea.bin': 0.462, // -9.29 LUFS
  'shop.bin': 0.606, // -11.65 LUFS
  'snow_stage.bin': 0.732, // -13.29 LUFS
  'stage1.bin': 0.405, // -8.14 LUFS
  'stage_clear.bin': 0.535, // -10.57 LUFS
  'stage_generic1.bin': 0.609, // -11.69 LUFS
  'title.bin': 0.648, // -12.23 LUFS
  'upbeat_area.bin': 0.481, // -9.64 LUFS
  // 2026/12/09 BGM割り当て修正分: ファイル自体を -9.9 (ボス) / -9.3 (探索) LUFS に
  // そろえてあるため、-16 LUFS 基準への換算ゲインを足す (足さないと約6dB大きい)
  'boss6.bin': 0.496, // -9.9 LUFS
  'boss14.bin': 0.496, // -9.9 LUFS
  'boss15.bin': 0.496, // -9.9 LUFS
  'boss103.bin': 0.496, // -9.9 LUFS
  'boss104.bin': 0.496, // -9.9 LUFS
  'boss105.bin': 0.496, // -9.9 LUFS
  'stage7.bin': 0.462, // -9.3 LUFS
  'stage10.bin': 0.462, // -9.3 LUFS
  'stage105.bin': 0.462, // -9.3 LUFS
  'strong_enemy.bin': 0.496, // -9.9 LUFS (2026/12/10 PeriTune「Fight2」)
  'ending.bin': 0.510, // -10.16 LUFS (2026/12/10 PeriTune「PV_Emotional」)
  'village.bin': 0.496, // -9.91 LUFS (2026/12/10 PeriTune「Village_Fete」)
  'stage9.bin': 0.505, // -10.08 LUFS (2026/12/10 PeriTune「Limpid_Water」)
  // 2026/12/16 BGM8曲: ループ版音源をmp3化した実測LUFSから -16 LUFS 基準へ換算
  'conjurer.bin': 0.391, // -7.85 LUFS (PeriTune「Conjurer」)
  'punipuni.bin': 0.695, // -12.84 LUFS (音楽の卵「ぷにぷに警報」)
  'tatami.bin': 0.614, // -11.77 LUFS (音楽の卵「畳の上の死闘」)
  'warning.bin': 0.483, // -9.68 LUFS (音楽の卵「わーにんぐ！」)
  'goshin.bin': 0.539, // -10.63 LUFS (音楽の卵「護身」)
  'encount.bin': 0.568, // -11.08 LUFS (音楽の卵「えんかうんとっ」)
  'shinrisen.bin': 0.487, // -9.75 LUFS (音楽の卵「心理戦」)
  'fight.bin': 0.671, // -12.53 LUFS (音楽の卵「ファイッ」)
};
let bgmTrackGainFactor = 1;
function setBgmTrackGainForSrc(src?: string): void {
  if (!src || src.startsWith('blob:')) return;
  const file = src.split('/').pop() || '';
  bgmTrackGainFactor = BGM_TRACK_GAIN[file] ?? 1;
}

// 2026/12/09 追加(監視監査): BGMのループ継ぎ目の無音ギャップ対策。
// 曲の頭と末尾にある無音(-50dB以下)を実測し、ループ時は無音区間を飛ばして
// 継ぎ目なく回す。音源ファイル自体は変更しない(再生位置の制御だけ)。
// 値は ffmpeg silencedetect(noise=-50dB) の実測。start=最初の音、end=最後の音の終わり。
const BGM_LOOP_POINTS: Record<string, { start: number; end: number }> = {
  'autumn_forest.bin': { start: 0.153, end: 106.231 },
  'battle.bin': { start: 0.297, end: 211.267 },
  'boss1.bin': { start: 0, end: 110.387 },
  'boss_alt2.bin': { start: 0, end: 126.118 },
  'boss_alt3.bin': { start: 0, end: 91.969 },
  'desert.bin': { start: 0.161, end: 107.987 },
  'dragon_stage.bin': { start: 0, end: 108.406 },
  'forest_plain.bin': { start: 0.173, end: 150.698 },
  'haunted_house.bin': { start: 0, end: 222.967 },
  'island.bin': { start: 0.114, end: 81.786 },
  'mysterious_forest.bin': { start: 0.431, end: 84.779 },
  'peaceful_beach.bin': { start: 0.662, end: 87.414 },
  'sea.bin': { start: 0.336, end: 176.520 },
  'snow_stage.bin': { start: 0.428, end: 94.678 },
  'strong_enemy.bin': { start: 0, end: 156.300 },
  'stage1.bin': { start: 0.566, end: 180.982 },
  'title.bin': { start: 0.321, end: 175.796 },
  'ending.bin': { start: 0, end: 120.702 },
  'village.bin': { start: 0.165, end: 100.064 },
  'stage9.bin': { start: 0.404, end: 317.456 },
  'upbeat_area.bin': { start: 0.127, end: 203.985 },
  // 2026/12/11 実測(音の仕上げ): ループ点の無い17曲を silencedetect(-50dB) で再測し、
  // stage_clear だけ頭0.104秒・末尾0.380秒の無音があったため追加した(他は無音なし)
  'stage_clear.bin': { start: 0.104, end: 10.570 },
  // 2026/12/13 実測(しんかい封印海域BGM): Dim2 は頭0.331秒・末尾299.659〜301.360秒の無音。
  'sail_area4.bin': { start: 0.331, end: 299.659 },
  // 2026/12/16 実測(BGM8曲): silencedetect(-50dB)で頭・末尾の無音があったのは
  // fight.bin の頭0.109秒だけ。他7曲は無音なし(ループ版音源のため継ぎ目そのまま)。
  'fight.bin': { start: 0.109, end: 63.551 },
};
let bgmLoopWatcherStarted = false;
function bgmLoopPointFor(file: string): { start: number; end: number } | null {
  return BGM_LOOP_POINTS[file] || null;
}
function applyBgmLoopPoint(el: HTMLAudioElement, file: string, loop: boolean): void {
  const point = loop ? bgmLoopPointFor(file) : null;
  if (point) {
    el.loop = false; // 継ぎ目は watcher / ended ハンドラで制御する
    el.dataset.loopStart = String(point.start);
    el.dataset.loopEnd = String(point.end);
  } else {
    el.loop = loop;
    delete el.dataset.loopStart;
    delete el.dataset.loopEnd;
  }
  if (!el.dataset.loopHandlerBound) {
    el.dataset.loopHandlerBound = '1';
    // タブ非表示中は rAF が止まるため、曲が終わった場合の受け皿
    el.addEventListener('ended', () => {
      const end = Number(el.dataset.loopEnd || 0);
      if (!end) return;
      // 2026/12/11 修正(離席復帰): stopBgm の意図的な静寂中はループ再開しない。
      // 非表示中に play() が失敗しても、復帰時の resumeBgmAfterAway が拾う。
      if (!bgmIntentPlaying) return;
      el.currentTime = Number(el.dataset.loopStart || 0);
      el.play().catch(() => {});
    });
  }
  if (!bgmLoopWatcherStarted) {
    bgmLoopWatcherStarted = true;
    const tick = () => {
      const active = getBgmEl();
      if (active && !active.paused) {
        const end = Number(active.dataset.loopEnd || 0);
        if (end > 0 && active.currentTime >= end) {
          active.currentTime = Number(active.dataset.loopStart || 0);
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}
function effectiveBgmVolume(): number {
  return clampAudioVolume(audioMuted ? 0 : bgmVolume * bgmDuckFactor * bgmTrackGainFactor);
}
function setBgmDucking(on: boolean, source: string = 'takeo'): void {
  if (on) bgmDuckSources.add(source); else bgmDuckSources.delete(source);
  const next = bgmDuckSources.size > 0 ? 0.35 : 1;
  if (next === bgmDuckFactor) return;
  bgmDuckFactor = next;
  const el = getBgmEl();
  if (el) fadeBgmVolume(el, effectiveBgmVolume(), on ? 120 : 250, bgmFadeToken, undefined, true);
}
window.setBgmDucking = setBgmDucking;

// 再生中・予約中の音源1件を短くフェードして止める(周Zのミュート後始末と共用)。
function stopTrackedVoice(src: AudioBufferSourceNode | OscillatorNode, gain: GainNode): void {
  try {
    if (audioCtx) {
      const now = audioCtx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0.0001, now + 0.015);
      src.stop(now + 0.02);
    } else {
      src.stop();
    }
  } catch { /* 止められなくても後始末自体は続ける */ }
}

// 2026/12/25 追加(周Z): 再生中・予約中のSE(実音源+合成音)を全部止める。
// ミュート時に呼び、長い環境音・ボスの声・ゲームオーバー音が
// ミュート後も鳴り続けないようにする。ダッキングも残さない。
function stopAllSeVoices(): void {
  voiceDuckToken++; // 止めた声の onEnded でダッキングを戻し直さない
  allActiveSampleVoices.forEach((v) => stopTrackedVoice(v.src, v.gain));
  allActiveSampleVoices.clear();
  activeSampleVoices.clear();
  activeSynthVoices.forEach((v) => stopTrackedVoice(v.src, v.gain));
  activeSynthVoices.clear();
  bgmDuckSources.clear();
  bgmDuckFactor = 1;
}

// 2026/12/26 追加(周CY): ボスの声(SFX.voice)だけを止める。ボイス設定を
// オフ/音量0にしても、再生中のボスの声だけ止まらずダッキングも残っていた
// (タケオの声と主人公TTSは止まっていた)。通常SEとタケオ側のダッキングは
// 残す。ボスの声は absoluteBase を持つ実音源だけが該当する。
function stopBossVoice(): void {
  voiceDuckToken++; // 止めた声の onEnded でダッキングを戻し直さない
  allActiveSampleVoices.forEach((v) => {
    if (v.absoluteBase === null) return;
    stopTrackedVoice(v.src, v.gain);
    allActiveSampleVoices.delete(v);
  });
  activeSampleVoices.forEach((v, name) => {
    if ((v as ActiveSampleVoice).absoluteBase !== null) activeSampleVoices.delete(name);
  });
  setBgmDucking(false, 'bossVoice');
}
window.stopBossVoice = stopBossVoice;

// 2026/12/26 追加(周CY): セーブ置き換え(競合控え復元・ファイル読み込み)
// 成功時の音の後始末。置き換え前の場面の効果音(遅延予約含む)・合成音・
// ボスの声・タケオの声・主人公TTS・ダッキングが、置き換え後の冒険で
// 鳴り続けていた。場面自体は変わらないためBGMの曲はそのまま鳴らし続け、
// ダッキング解除を実音量へ反映する。クロスフェード途中なら前の曲も畳む。
function resetAudioForSaveRestore(): void {
  if (typeof window.stopTakeoVoice === 'function') window.stopTakeoVoice();
  if (typeof window.stopDialogueSpeech === 'function') window.stopDialogueSpeech();
  stopAllSeVoices();
  const el = getBgmEl();
  if (el) {
    cancelBgmFade(el);
    el.volume = effectiveBgmVolume();
  }
  const inactiveEl = getBgmEl(bgmActiveSlot === 1 ? 2 : 1);
  if (inactiveEl) { inactiveEl.volume = 0; inactiveEl.pause(); }
}
window.resetAudioForSaveRestore = resetAudioForSaveRestore;

// 2026/12/25 追加(周Z): 音量スライダーを再生中のSE・ボスの声へ即時反映する
// (表示と実態を一致させる。合成音は音量包絡を予約済みのため対象外で、
// 従来どおり次の音から効く。ミュートは合成音も止める)。
function refreshActiveSampleGains(): void {
  allActiveSampleVoices.forEach((v) => {
    if (v.absoluteBase === null) v.gain.gain.value = Math.max(0.0001, v.gainScale * sfxVolume);
  });
}
window.refreshBossVoiceVolume = (vol: number): void => {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(vol) ? vol : 0));
  allActiveSampleVoices.forEach((v) => {
    if (v.absoluteBase !== null) v.gain.gain.value = Math.max(0.0001, v.absoluteBase * clamped);
  });
};

// 2026/12/06 追加(タケオのボイス): ファイル再生用の Audio 要素はここで作る。
// 音の生成を audio.ts に集約し、ミュート・音量の扱いを一か所で見られるようにする
// (test_se_audit が audio.ts 以外の new Audio を禁止している)。
function createFileAudio(src: string): HTMLAudioElement {
  const el = new Audio(src);
  el.preload = 'auto';
  return el;
}
window.createFileAudio = createFileAudio;

/**
 * 指定した要素のvolumeを、指定ミリ秒かけて目標値へなめらかに変化させる。
 * followEffective=true のときは、目標値を毎フレーム effectiveBgmVolume() で取り直す。
 * 2026/12/10 修正(設定の効き点検): フェード中に音量スライダーを動かすと、開始時点の
 * 目標値で上書きされ続けて変更が消えていた(次の曲切り替えまで古い音量のまま)。
 */
// 2026/12/25 修正(周Z): フェードは要素ごとに世代を持つ。同じ要素へ新しい
// フェードや音量確定(同曲再指定・スライダー・ダッキング)が来たら、古い
// フェードループが毎フレーム上書きして音量を沈め直さないようにする。
const bgmFadeGenByEl = new WeakMap<object, number>();
function cancelBgmFade(el: HTMLAudioElement): void {
  bgmFadeGenByEl.set(el, (bgmFadeGenByEl.get(el) || 0) + 1);
}
function fadeBgmVolume(el: HTMLAudioElement, to: number, duration: number, token: number, onDone?: () => void, followEffective: boolean = false): void {
  const from = clampAudioVolume(el.volume);
  const safeDuration = Math.max(1, duration);
  const start = performance.now();
  const gen = (bgmFadeGenByEl.get(el) || 0) + 1;
  bgmFadeGenByEl.set(el, gen);
  const step = (now: number) => {
    if (token !== bgmFadeToken) return; // 途中で別の曲切り替えが割り込んだら打ち切る
    if (gen !== bgmFadeGenByEl.get(el)) return; // 同じ要素への新しい指示が優先
    const t = Math.min(1, Math.max(0, (now - start) / safeDuration));
    const target = followEffective ? effectiveBgmVolume() : clampAudioVolume(to);
    el.volume = clampAudioVolume(from + (target - from) * t);
    if (t < 1) {
      requestAnimationFrame(step);
    } else if (onDone) {
      onDone();
    }
  };
  requestAnimationFrame(step);
}

/* ==========================================================
   エンコード済みBGMの復号再生 (2026/12/08 追加)
   PeriTune の楽曲は利用規約に沿い、音源ファイルそのものを配布しない形で
   同梱する。audio/*.bin は mp3 を鍵 'kuutabi-sail-bgm' で XOR エンコードした
   もので、再生時に fetch → 復号 → Blob URL で鳴らす。
   .bin の作り直し: mp3 の各バイトを鍵の繰り返しで XOR するだけ。
========================================================== */
const ENCODED_BGM_KEY = 'kuutabi-sail-bgm';
const encodedBgmBlobCache = new Map<string, string>();
let encodedBgmToken = 0;
// 2026/12/16 修正(loop6): 現在曲の論理パス(audio/*.bin等)。復号再生では要素の
// data-src が Blob URL になるため、それを記録して playBgm(Blob URL) で戻すと
// 曲別ゲイン(setBgmTrackGainForSrc は blob: で何もしない)とループ点が失われていた
// (パーティ画面・図鑑台の開閉)。getCurrentBgmSrc はこの論理パスを返す。
let currentBgmLogicalSrc: string | null = null;
// 2026/12/25 修正(周BS): 復号(.bin取得)に最終的に失敗した曲。代替の島の曲まで
// 失敗したとき、前の場面の曲が鳴り続けて論理上の現在曲と食い違っていたため、
// 最終失敗では両要素を止めてここに覚え、次の操作(resumeBgmAfterAway)で
// 再試行する。stopBgm の意図的な静寂では消して再試行しない。
let bgmDecodeFailed: { path: string; loop: boolean; fadeMs: number } | null = null;

async function resolveEncodedBgm(path: string): Promise<string> {
  const cached = encodedBgmBlobCache.get(path);
  if (cached) return cached;
  const res = await fetch(path);
  if (!res.ok) throw new Error('encoded bgm fetch failed: ' + res.status);
  const buf = new Uint8Array(await res.arrayBuffer());
  const keyBytes = new TextEncoder().encode(ENCODED_BGM_KEY);
  for (let i = 0; i < buf.length; i++) {
    buf[i] = buf[i]! ^ keyBytes[i % keyBytes.length]!;
  }
  const url = URL.createObjectURL(new Blob([buf], { type: 'audio/mpeg' }));
  encodedBgmBlobCache.set(path, url);
  return url;
}

/** .bin 形式のBGMを復号して再生する。失敗したら島の曲で代用する。 */
function playEncodedBgm(path: string, loop: boolean = true, fadeMs: number = 500): void {
  bgmIntentPlaying = true; // 2026/12/11 追加(離席復帰): 復号待ちの間も再生意図を立てる
  bgmDecodeFailed = null; // 新しい試行が始まったら前回の失敗記録は消す
  currentBgmLogicalSrc = path;
  setBgmTrackGainForSrc(path);
  const token = ++encodedBgmToken;
  resolveEncodedBgm(path).then((url) => {
    if (token !== encodedBgmToken) return; // 後から別の曲が指定されていたら捨てる
    playBgm(url, loop, fadeMs, path.split('/').pop() || '');
  }).catch(() => {
    if (token !== encodedBgmToken) return;
    // 復号に失敗したら島の曲へ逃がす。ただし島の曲自体が失敗した場合は
    // 同じ失敗を繰り返す無限ループになるため、そこで諦める。
    if (typeof BGM_PATHS !== 'undefined' && BGM_PATHS.island && path !== BGM_PATHS.island) {
      playBgm(BGM_PATHS.island, loop, fadeMs);
      return;
    }
    // 2026/12/25 修正(周BS): 最終失敗では前の場面の曲を残さない。両要素を
    // 止め、進行中フェードも打ち切り、失敗した曲を覚えて次の操作で再試行する
    // (再生意図は立てたまま。論理上の現在曲はこの曲のまま一致させる)。
    bgmDecodeFailed = { path, loop, fadeMs };
    bgmFadeToken++;
    const a = getBgmEl(1);
    const b = getBgmEl(2);
    if (a) { a.pause(); }
    if (b) { b.pause(); }
  });
}
window.playEncodedBgm = playEncodedBgm;

/**
 * BGMを再生する。
 * @param src   - 音源ファイルのパス (例: 'audio/island.mp3')。省略時は現在の曲を再開するだけ。
 * @param loop - ループ再生するか (既定true。ステージクリア曲など1回だけ鳴らす場合はfalseを渡す)
 * @param fadeMs - クロスフェードの長さ(ミリ秒)。0を渡すと従来通り即時切り替え。
 */
// 2026/12/08 追加: 島の環境音 (朝=スズメ / 夕方〜夜=カラス)。島の曲に切り替わったとき、
// 10分に1回まで、控えめな音量で一度だけ鳴らす (効果音ラボ素材)。
let islandAmbienceAt = 0;
function maybePlayIslandAmbience(src?: string): void {
  try {
    if (!src || typeof BGM_PATHS === 'undefined' || src !== BGM_PATHS.island) return;
    const now = Date.now();
    if (now - islandAmbienceAt < 10 * 60 * 1000) return;
    const slot = (typeof window !== 'undefined' && typeof (window as any).getGameTimeSlot === 'function')
      ? (window as any).getGameTimeSlot() : '';
    if (slot === 'morning') { islandAmbienceAt = now; playSample('birdsMorning', 0.22); }
    else if (slot === 'evening') { islandAmbienceAt = now; playSample('crowEvening', 0.2); }
  } catch (e) { /* 環境音は失敗しても無視 */ }
}

function playBgm(src?: string, loop: boolean = true, fadeMs: number = 500, loopKey: string = ''): void {
  bgmIntentPlaying = true; // 2026/12/11 追加(離席復帰): 再生意図を立てる
  // 周BS: 曲指定なしの再開要求でも、復号失敗で止まっている曲があれば
  // 前曲の要素を鳴らさず、その曲の復号からやり直す。
  if (!src && bgmDecodeFailed) {
    const failed = bgmDecodeFailed;
    playEncodedBgm(failed.path, failed.loop, failed.fadeMs);
    return;
  }
  // 2026/12/16 修正(loop6): 論理パスを保持し、ゲイン・ループ点は論理パスで決める。
  // Blob URL を直接渡された場合も復号キャッシュから論理パスを引く。
  if (src && src.startsWith('blob:')) {
    for (const [logicalPath, blobUrl] of encodedBgmBlobCache) {
      if (blobUrl === src) {
        currentBgmLogicalSrc = logicalPath;
        if (!loopKey) loopKey = logicalPath.split('/').pop() || '';
        break;
      }
    }
  } else if (src) {
    currentBgmLogicalSrc = src;
  }
  setBgmTrackGainForSrc(currentBgmLogicalSrc ?? src);
  maybePlayIslandAmbience(src ? (currentBgmLogicalSrc ?? src) : undefined);
  // .bin(エンコード済み音源)は復号してから鳴らす。呼び出し側は通常のパスと同じ扱いでよい。
  if (src && src.endsWith('.bin')) {
    playEncodedBgm(src, loop, fadeMs);
    return;
  }
  encodedBgmToken++; // 通常曲の指定が来たら、復号待ちの指定は破棄する
  bgmDecodeFailed = null; // 周BS: 別の曲が指定されたら失敗曲の再試行はしない
  const currentEl = getBgmEl();
  if (!currentEl) return;
  const sourceChanged = !!src && currentEl.getAttribute('data-src') !== src;

  if (!sourceChanged) {
    // 2026/09/24 修正: BGMの切り替えがおかしい(同じ曲を再開するたびに最初からになる)問題を修正
    applyBgmLoopPoint(currentEl, loopKey || (src ? (src.split('/').pop() || '') : ''), loop);
    cancelBgmFade(currentEl); // 周Z: クロスフェード途中の同曲再指定で音量を沈め直さない
    currentEl.volume = effectiveBgmVolume();
    // if (src) currentEl.currentTime = 0; // ← 同じ曲の場合に最初から再生し直すのをやめる
    currentEl.play().catch(() => {});
    return;
  }

  bgmFadeToken++;
  const token = bgmFadeToken;
  const nextSlot: 1 | 2 = bgmActiveSlot === 1 ? 2 : 1;
  const nextEl = getBgmEl(nextSlot)!;
  const prevEl = currentEl;

  const loopFile = loopKey || (src!.split('/').pop() || '');
  applyBgmLoopPoint(nextEl, loopFile, loop);
  nextEl.setAttribute('data-src', src!);
  nextEl.src = src!;
  const loopPoint = loop ? bgmLoopPointFor(loopFile) : null;
  if (loopPoint && loopPoint.start > 0) {
    const seekToStart = () => { try { nextEl.currentTime = loopPoint.start; } catch (e) { /* 読み込み前は無視 */ } };
    nextEl.addEventListener('loadedmetadata', seekToStart, { once: true });
    seekToStart();
  } else {
    nextEl.currentTime = 0;
  }
  nextEl.volume = 0;
  nextEl.play().catch(() => {});

  const targetVol = effectiveBgmVolume();
  if (fadeMs > 0 && !audioMuted) {
    fadeBgmVolume(nextEl, targetVol, fadeMs, token, undefined, true);
    fadeBgmVolume(prevEl, 0, fadeMs, token, () => { prevEl.pause(); });
  } else {
    nextEl.volume = targetVol;
    prevEl.pause();
  }
  bgmActiveSlot = nextSlot;
}

/** 現在鳴っているBGMのパスを返す(無ければnull)。画面の開閉でBGMを元に戻すために使う */
function getCurrentBgmSrc(): string | null {
  if (currentBgmLogicalSrc) return currentBgmLogicalSrc;
  const el = getBgmEl();
  const dataSrc = el ? el.getAttribute('data-src') : null;
  // 論理パス不明の Blob URL は返さない(戻すとゲイン・ループ点が失われるため、
  // 呼び出し側の場面判定フォールバックに任せる)
  return dataSrc && !dataSrc.startsWith('blob:') ? dataSrc : null;
}
if (typeof window !== 'undefined') (window as any).getCurrentBgmSrc = getCurrentBgmSrc;

function stopBgm(): void {
  // 2026/12/11 追加(離席復帰): 意図的な静寂として再生意図を下ろし、復号待ちの
  // 曲も破棄する(止めた後に復号が終わって鳴り出すのを防ぐ)。
  bgmIntentPlaying = false;
  bgmDecodeFailed = null; // 周BS: 意図的な静寂では失敗曲を再試行しない
  encodedBgmToken++;
  bgmFadeToken++; // 周Z: クロスフェード途中でも止めた曲の音量が裏で上がり続けない
  const a = getBgmEl(1);
  const b = getBgmEl(2);
  if (a) a.pause();
  if (b) b.pause();
}

/**
 * 離席・タブ切り替え・長時間放置からの復帰時にBGMを再開する (2026/12/11 追加)。
 * 離席中はブラウザ/OSがメディア再生を止めたり、rAF停止でクロスフェードが
 * 途中で止まったりするため、場面側が playBgm を呼び直さない限り無音のままになる
 * (ステージ8ボス戦で離席→復帰後にBGMが無くなっていた実機報告)。
 * 再生意図(bgmIntentPlaying)が立っているときだけ再開し、stopBgm の静寂演出や
 * 1回だけの曲の終了後は鳴らさない。音量は常に effectiveBgmVolume()
 * (ミュート・音量設定・ダッキング・曲別ゲイン込み)へそろえる。
 * 曲は途中から再開する(頭に戻さない現行方針)。終わっていたループ曲は
 * ループ開始位置へ戻して再開する。BGM管理は playBgm に集約されているため、
 * 探索・船・村・島・通常戦闘・協力・アリーナ・タイトルの全場面に効く。
 */
function resumeBgmAfterAway(): void {
  ensureAudioCtx(); // SE/ボイス側の AudioContext も suspended/interrupted から戻す
  if (!bgmIntentPlaying) return;
  // 2026/12/25 修正(周BS): 復号に最終失敗して止まっている曲は、復帰・操作の
  // きっかけで再試行する(前曲の要素を再開して場面と食い違わせない)。
  if (bgmDecodeFailed) {
    const failed = bgmDecodeFailed;
    playEncodedBgm(failed.path, failed.loop, failed.fadeMs);
    return;
  }
  const el = getBgmEl();
  if (!el || !el.getAttribute('data-src')) return;
  const loopEnd = Number(el.dataset.loopEnd || 0);
  const looping = el.loop || loopEnd > 0;
  if (el.ended) {
    if (!looping) { bgmIntentPlaying = false; return; } // 1回だけの曲は終わったら再開しない
    el.currentTime = Number(el.dataset.loopStart || 0);
  } else if (loopEnd > 0 && el.currentTime >= loopEnd) {
    el.currentTime = Number(el.dataset.loopStart || 0);
  }
  if (el.paused) {
    // 離席中に止められた状態: 古いフェードを打ち切り、非アクティブ側を止め、
    // 音量を実効値へ確定させてから再開する(フェード途中の音量0のままにしない)。
    bgmFadeToken++;
    const inactive = getBgmEl(bgmActiveSlot === 1 ? 2 : 1);
    if (inactive) { inactive.volume = 0; inactive.pause(); }
    el.volume = effectiveBgmVolume();
    el.play().catch(() => {}); // 自動再生ポリシーで弾かれたら次の操作(pointerdown等)で再試行する
  } else if (Math.abs(el.volume - effectiveBgmVolume()) > 0.02) {
    // 鳴ってはいるが音量が実効値からずれている場合(rAF停止でフェードが止まった等)は
    // 実効値へそろえる。二重再生はしない。
    cancelBgmFade(el); // 周Z: 残ったフェードが確定した音量を沈め直さない
    el.volume = effectiveBgmVolume();
  }
}
window.resumeBgmAfterAway = resumeBgmAfterAway;

// 復帰のきっかけ: 画面表示・フォーカス復帰・bfcache復帰・操作再開。
// どれも「止まっていたら再開する」だけなので、通常時に何度呼ばれても害はない。
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') resumeBgmAfterAway();
});
window.addEventListener('focus', resumeBgmAfterAway);
window.addEventListener('pageshow', resumeBgmAfterAway);
window.addEventListener('pointerdown', resumeBgmAfterAway, { passive: true });
window.addEventListener('keydown', resumeBgmAfterAway);

/** ミュート状態を切り替える。効果音・BGM両方に反映される */
function setAudioMuted(v: boolean): void {
  audioMuted = v;
  window.audioMuted = v; // 2026/08/28 追加: 再代入のたびwindow側も更新(primitiveのため)
  try { localStorage.setItem('capture-rpg-audio-muted', v ? '1' : '0'); } catch { /* 保存できなくても今回は反映する */ }
  // 2026/12/06 追加(タケオのボイス): ミュートしたら再生中のボイスも止める
  if (v && typeof window.stopTakeoVoice === 'function') window.stopTakeoVoice();
  // 2026/12/10 追加(設定の効き点検): 主人公の読み上げ(TTS)もミュートで止める
  if (v && typeof window.stopDialogueSpeech === 'function') window.stopDialogueSpeech();
  // 2026/12/25 修正(周Z): 再生中・予約中のSE(環境音・ボスの声・合成音)も止める。
  // 以前はタケオの声とTTSだけ止まり、長いSEがミュート後も鳴り続けていた。
  if (v) stopAllSeVoices();
  bgmFadeToken++; // 進行中のフェードがあれば打ち切り、ミュート状態を確実に反映する
  // 2026/09/17 修正(バグ): 打ち切るだけだと、クロスフェードの最中にミュート操作が割り込んだ場合、
  // フェードアウト中だった非アクティブ側の<audio>要素がpause()も音量確定もされないまま
  // 取り残されてしまい、「ミュートしたのに古い曲が鳴り続ける」ことがあった
  // (fadeBgmVolume側はtoken不一致を検知してループを止めるだけで、後始末はしていなかったため)。
  // アクティブ側は従来どおり音量を確定させ、非アクティブ側(=本来鳴っていてはいけない側)は
  // ここで無条件にpauseして音量も0に確定させ、確実に片付ける。
  const activeEl = getBgmEl();
  if (activeEl) activeEl.volume = effectiveBgmVolume();
  const inactiveEl = getBgmEl(bgmActiveSlot === 1 ? 2 : 1);
  if (inactiveEl) { inactiveEl.volume = 0; inactiveEl.pause(); }
}

/** タイトル画面の設定からBGM/効果音を個別変更する。 */
function setAudioVolumes(next: { bgm?: number; sfx?: number }): void {
  if (typeof next.bgm === 'number') bgmVolume = Math.min(1, Math.max(0, next.bgm));
  if (typeof next.sfx === 'number') sfxVolume = Math.min(1, Math.max(0, next.sfx));
  try {
    localStorage.setItem('capture-rpg-bgm-volume', String(bgmVolume));
    localStorage.setItem('capture-rpg-sfx-volume', String(sfxVolume));
  } catch { /* localStorage不可環境でもゲーム音は使える */ }
  const activeEl = getBgmEl();
  if (activeEl) {
    cancelBgmFade(activeEl); // 周Z: クロスフェード中でもスライダー値を古いフェードで上書きしない
    activeEl.volume = effectiveBgmVolume();
  }
  if (typeof next.sfx === 'number') refreshActiveSampleGains(); // 周Z: 再生中のSEへも即時反映
}
window.setAudioVolumes = setAudioVolumes;


// 2026/09/16 追加: 「ハプティクス(振動)が一切無い」との指摣を受けて追加。
// スマホでのプレイを想定し、ヒット/捕獲成功/レベルアップ等の節目で軽く振動させる。
// SFXのミュート設定とは独立させている(振動はサウンドではないため、ミュート中でも鳴らす)。
// iOS Safariはnavigator.vibrate未対応だが、featureテストで自動的に何もしないだけなので安全。
function vibrate(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch { /* 対応していない環境では何もしない */ }
}
window.vibrate = vibrate;

const HAPTICS = {
  hit:      () => vibrate(12),
  bigHit:   () => vibrate([18, 24, 30]),
  capture:  () => vibrate([14, 50, 14, 50, 70]),
  levelUp:  () => vibrate([12, 30, 12, 30, 40]),
  faint:    () => vibrate([30, 40, 60]),
};
window.HAPTICS = HAPTICS;

/* ミュートボタン */
const btnMuteToggle = document.getElementById('btn-mute-toggle');
if (btnMuteToggle) {
  // 2026/12/10 追加(設定の効き点検): 保存されたミュート状態にボタンの表示を最初から合わせる
  btnMuteToggle.textContent = audioMuted ? 'オフ' : 'オン';
  btnMuteToggle.addEventListener('click', () => {
    setAudioMuted(!audioMuted);
    btnMuteToggle.textContent = audioMuted ? 'オフ' : 'オン';
  if (!audioMuted && typeof SFX.cursor === 'function') SFX.cursor();
  });
}

const bgmRange = document.getElementById('bgm-volume-range') as HTMLInputElement | null;
const sfxRange = document.getElementById('sfx-volume-range') as HTMLInputElement | null;
const bgmValue = document.getElementById('bgm-volume-value');
const sfxValue = document.getElementById('sfx-volume-value');
function syncVolumeSettingLabels(): void {
  if (bgmRange) { bgmRange.value = String(Math.round(bgmVolume * 100)); if (bgmValue) bgmValue.textContent = `${bgmRange.value}%`; }
  if (sfxRange) { sfxRange.value = String(Math.round(sfxVolume * 100)); if (sfxValue) sfxValue.textContent = `${sfxRange.value}%`; }
}
syncVolumeSettingLabels();
bgmRange?.addEventListener('input', () => { setAudioVolumes({ bgm: Number(bgmRange.value) / 100 }); syncVolumeSettingLabels(); });
sfxRange?.addEventListener('input', () => { setAudioVolumes({ sfx: Number(sfxRange.value) / 100 }); syncVolumeSettingLabels(); });

// 2026/08/28 追加: const/letがwindowに自動で乗らないバグの一括修正(詳細はconfig.ts参照)
window.SFX = SFX;
window.audioMuted = audioMuted;

// [ui-click-sfx:start]
// 2026/12/02 追加: ボタンのタップ音（既製品らしく、押すたびに短い音を鳴らす）。
// 画面全体のクリックを1か所で拾い、ボタン系の要素なら SFX.cursor() を鳴らす。
// すでに自分の音（menu/select/cursor/cancel）を鳴らしているボタンは、
// 直前に鳴った音の時刻を見て二重鳴りを防ぐ。ミュート中は beep() 側で鳴らない。
let lastUiSfxAt = 0;
(['menu', 'select', 'cursor', 'cancel'] as const).forEach((name) => {
  const orig = SFX[name];
  if (typeof orig !== 'function') return;
  SFX[name] = (...args: any[]) => {
    lastUiSfxAt = performance.now();
    orig(...args);
  };
});
document.addEventListener('click', (ev) => {
  const target = ev.target as HTMLElement | null;
  const btn = target?.closest?.('button, [role="button"], .btn, input[type="button"], input[type="submit"]');
  if (!btn) return;
  if (performance.now() - lastUiSfxAt < 100) return;
  if (typeof SFX.cursor === 'function') SFX.cursor();
});
// 2026/12/08 追加: 押せないボタン(disabled等)はclickが発火しないため、
// pointerdownで拾って「禁止」音を鳴らす。押せるボタンには影響しない。
document.addEventListener('pointerdown', (ev) => {
  const target = ev.target as HTMLElement | null;
  const btn = target?.closest?.('button, [role="button"], .btn, input[type="button"], input[type="submit"]') as (HTMLElement & { disabled?: boolean }) | null;
  if (!btn) return;
  const disabled = btn.disabled === true || btn.getAttribute('aria-disabled') === 'true' || btn.classList.contains('disabled');
  if (!disabled) return;
  if (performance.now() - lastUiSfxAt < 100) return;
  lastUiSfxAt = performance.now();
  if (typeof SFX.denied === 'function') SFX.denied();
});
// [ui-click-sfx:end]
