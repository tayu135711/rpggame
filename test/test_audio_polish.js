// 音の仕上げテスト (2026/12/11 P1「音の仕上げ」)
// - 攻撃の振り音はモーションの系統で選ぶ(刀音は斬撃系だけ。体を使う動き・ブレス・弾では鳴らさない)
// - 同じ実音源の再発火は前の音を止める(多段ヒット表示・全体攻撃で重ならない)
// - 属性音は同じ属性の400ms以内の再発火を止める(攻撃側と着弾側の二重発火防止)
// - 総攻撃の1撃で刀音・パンチ音を二重に鳴らさない
// - 音量の是正(実測LUFSで小さかったSEの持ち上げ)とBGMループ点の補完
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
const commands = read('js/battle-commands.ts');
const ui = read('js/battle-ui.ts');
const coop = read('js/battle-coop.ts');

/* ---------- 1. audio.ts 実物実行(記録モック) ---------- */
console.log('\n[1. SE再生ログの実測]');
(async () => {
  const starts = []; // {name, at, stopped}
  let nowMs = 0;
  const dummyNode = { connect: () => dummyNode };
  const sampleNames = [...audioSrc.matchAll(/^\s{2}(\w+): 'audio\/se\//gm)].map((m) => m[1]);
  class MockAudioContext {
    constructor() { this.currentTime = 0; this.sampleRate = 44100; this.state = 'running'; this.destination = dummyNode; }
    resume() { return Promise.resolve(); }
    createBuffer(ch, len) { return { __synth: true, getChannelData: () => new Float32Array(len) }; }
    createBufferSource() {
      const rec = { name: null, at: 0, stopped: false, onended: null };
      return {
        buffer: null, playbackRate: { value: 1 },
        connect: () => dummyNode,
        start: function (t) { rec.name = (this.buffer && this.buffer.__name) || 'synth'; rec.at = t || 0; starts.push(rec); this.__rec = rec; },
        stop: function () { rec.stopped = true; },
        set onended(fn) { rec.onended = fn; },
        get onended() { return rec.onended; },
      };
    }
    createGain() {
      return { gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {} }, connect: () => dummyNode };
    }
    createOscillator() {
      return { type: 'square', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: () => dummyNode, start() {}, stop() {} };
    }
    createBiquadFilter() {
      return { type: 'lowpass', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: () => dummyNode };
    }
    decodeAudioData(buf) {
      const idx = buf.byteLength - 1000;
      return Promise.resolve({ __name: sampleNames[idx] || 'unknown', duration: 0.5 });
    }
  }
  const listeners = {};
  const ctx = {
    console, Math, Number, Promise, Float32Array, Uint8Array, ArrayBuffer,
    performance: { now: () => nowMs },
    localStorage: { getItem: () => null, setItem: () => {} },
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    document: { getElementById: () => null, addEventListener: () => {} },
    AudioContext: MockAudioContext,
    fetch: (p) => {
      const idx = sampleNames.findIndex((n) => p.includes(n.replace(/([A-Z])/g, '_$1').toLowerCase()) || p.includes(n));
      return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(1000 + Math.max(0, idx))) });
    },
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  const code = transformSync('js/audio.ts', audioSrc).code + '\n;globalThis.__x = { SFX };';
  vm.runInContext(code, ctx, { filename: 'js/audio.ts' });
  const { SFX } = ctx.__x;
  if (listeners.click) listeners.click();
  await new Promise((r) => setTimeout(r, 30));

  const names = () => starts.map((s) => s.name);
  const reset = () => { starts.length = 0; };

  reset(); SFX.attack('normal');
  check('通常攻撃の振り音に刀音が入らない', !names().includes('katanaSwing') && !names().includes('iai'), names().join(','));
  reset(); SFX.attack('slap'); SFX.attack('claw'); SFX.attack('headbutt'); SFX.attack('bodyslam'); SFX.attack('roll');
  check('平手打ち・爪・頭突き・体当たり・転がりの振り音に刀音が入らない',
    !names().some((n) => n === 'katanaSwing' || n === 'iai' || n === 'katanaMulti'), names().join(','));
  reset(); SFX.attack('slash');
  check('斬撃の振り音は刀の素振り音', names().includes('katanaSwing'), names().join(','));
  reset(); SFX.attack('thrust');
  check('突きの振り音は居合音', names().includes('iai'), names().join(','));
  reset(); SFX.attack('breath'); SFX.attack('bolt');
  check('ブレス・弾では振り音を鳴らさない(属性音と重ならない)', starts.length === 0, names().join(','));

  reset(); SFX.hitBig(); SFX.hitBig(); SFX.hitBig();
  const heavy = starts.filter((s) => s.name === 'punchHeavy1');
  check('同じ打撃音の連続再生は前の音を止める(重なり防止)',
    heavy.length === 3 && heavy[0].stopped && heavy[1].stopped && !heavy[2].stopped,
    JSON.stringify(heavy.map((h) => h.stopped)));

  reset(); nowMs = 10000; SFX.elementCast('fire'); SFX.elementCast('fire');
  check('同じ属性音の400ms以内の再発火は1回だけ',
    starts.filter((s) => s.name === 'fireMagic').length === 1, names().join(','));
  nowMs += 500; SFX.elementCast('fire');
  check('400msを過ぎれば属性音は再び鳴る',
    starts.filter((s) => s.name === 'fireMagic').length === 2, names().join(','));

  reset(); SFX.allOutStrike(0);
  check('総攻撃の1撃で刀音・パンチ音を鳴らさない(モーション側と被弾演出が鳴らす)',
    !names().some((n) => n.startsWith('katana') || n.startsWith('punch') || n === 'iai'), names().join(','));

  reset(); SFX.critHit();
  check('会心音は打撃音1系統(居合音を重ねない)',
    names().includes('punchHeavy1') && !names().includes('iai'), names().join(','));

  reset(); SFX.attack('slash'); SFX.hitByDamage(30, false);
  check('斬撃の通常攻撃は振り音→打撃音の順で1回ずつ',
    names().filter((n) => n === 'katanaSwing').length === 1
    && names().filter((n) => n.startsWith('punchHeavy')).length === 1, names().join(','));

  /* ---------- 2. 経路側の重なり防止(静的検証) ---------- */
  console.log('\n[2. 経路側の重なり防止]');
  check('多段ヒット演出の分割表示は中間の打撃音を止める',
    /muteSplitPart/.test(commands) && /muteSe: planIdx > 0 \|\| muteSplitPart/.test(commands));
  check('味方必殺の一斉着弾は2体目以降の打撃音を止める(薙ぎ払いは除く)',
    /muteSe: ultIdx > 0 && !isAllyBreathUlt && !isAllyWeaponUlt/.test(commands));
  check('敵必殺の一斉着弾は2人目以降の打撃音を止める(薙ぎ払いは除く)',
    /muteSe: enemyUltIdx > 0 && !isBreathUlt && !ultimateMotion/.test(ui));
  check('敵必殺の追撃は打撃音を1人目だけ鳴らす', /muteSe: followIdx > 0/.test(ui));
  check('連携攻撃の突撃は刀音ではなく体の風切り音', /SFX\.attack\('normal'\)/.test(coop) && !/SFX\.attack\('thrust'\)/.test(coop));

  /* ---------- 3. 音量の是正とBGM ---------- */
  console.log('\n[3. 音量・BGM]');
  check('eatの音量を持ち上げた(実測-22.3 LUFS)', /playSample\('eat', 0\.95/.test(audioSrc));
  check('paperの音量を持ち上げた(実測-24.8 LUFS)', /playSample\('paper', 0\.9/.test(audioSrc));
  check('coins1の音量を持ち上げた(実測-23.1 LUFS)', /playSample\('coins1', 0\.8/.test(audioSrc));
  check('振り音は打撃音より控えめ(刀音0.48以下)', /playSample\('katanaSwing', 0\.48/.test(audioSrc) && /playSample\('iai', 0\.48/.test(audioSrc));
  const bgmFiles = fs.readdirSync(path.join(root, 'audio')).filter((f) => f.endsWith('.bin'));
  const gainBlock = audioSrc.slice(audioSrc.indexOf('BGM_TRACK_GAIN'), audioSrc.indexOf('};', audioSrc.indexOf('BGM_TRACK_GAIN')));
  check('BGM全曲に曲別ゲインがある', bgmFiles.every((f) => gainBlock.includes(`'${f}'`)),
    bgmFiles.filter((f) => !gainBlock.includes(`'${f}'`)).join(','));
  check('stage_clearのループ点が入っている', /'stage_clear\.bin': \{ start: 0\.104, end: 10\.570 \}/.test(audioSrc));

  console.log(`\n音の仕上げテスト: ${passed}件 合格 / ${failed}件 不合格`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
