/*
  SE監査(2026/12/04)の回帰テスト
  ・SFX の定義と呼び出しの全数突き合わせ(未定義の呼び出し・呼ばれない定義が無いこと)
  ・audio.ts を実物実行し、ミュート/効果音量が合成音に効くこと、全SEが例外なく鳴らせること
  ・会話TTSがミュートを見ること、原始関数(beep/sweep/noiseBurst)がミュートと音量を見ること
  ・SE監査で直した配線(店の売買・島拡張・ログインボーナス・ボスラッシュ・釣り大会・対戦・ゲート)
  ゲーム本体は起動せず、必要な関数だけ抜き出すか、モック環境で audio.ts を丸ごと実行する。
*/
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

/** ソースから関数を1つ抜き出す(波かっこの対応で終端を探す) */
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let depth = 0, end = start;
  for (let i = start; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    if (i > start && depth <= 0) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

const audioSrc = read('js/audio.ts');

/* ---------- 1. SFX 定義と呼び出しの全数突き合わせ ---------- */
console.log('\n[1. SE参照の全数検証]');
{
  const start = audioSrc.indexOf('const SFX');
  const block = audioSrc.slice(start, audioSrc.indexOf('\n};', start));
  const defined = new Set([...block.matchAll(/^\s{2}([a-zA-Z]+)\s*\(/gm)].map((m) => m[1]));
  check('SFX に60件以上の定義がある', defined.size >= 60, `defined=${defined.size}`);

  const called = new Set();
  const patterns = [
    /(?:window\.)?SFX\.([a-zA-Z]+)/g,
    /\(SFX as any\)\.([a-zA-Z]+)/g,
    /\bsfx\('([a-zA-Z]+)'\)/g,
    /\bcoopSfx\('([a-zA-Z]+)'\)/g,
    /\bcoopElementSfx\('([a-zA-Z]+)'/g,
    /playFishSfx\('([a-zA-Z]+)'/g,
  ];
  const scanFile = (p) => {
    const text = read(p);
    for (const re of patterns) for (const m of text.matchAll(re)) called.add(m[1]);
  };
  for (const f of fs.readdirSync(path.join(root, 'js'))) if (f.endsWith('.ts')) scanFile(`js/${f}`);
  for (const f of fs.readdirSync(path.join(root, 'src'))) if (f.endsWith('.ts')) scanFile(`src/${f}`);
  scanFile('index.html');

  const undef = [...called].filter((n) => !defined.has(n));
  check('呼ばれているSEはすべて定義がある(無音バグなし)', undef.length === 0, undef.join(', '));
  const dead = [...defined].filter((n) => !called.has(n));
  check('定義だけのSE(一度も鳴らない)が無い', dead.length === 0, dead.join(', '));
}

/* ---------- 2. audio.ts の実物実行: ミュートと音量が効くか ---------- */
console.log('\n[2. audio.ts 実物実行(モックAudioContext)]');
{
  let oscStarted = 0;
  const gainTargets = [];
  const dummyNode = { connect: () => dummyNode };
  const makeGain = () => ({
    gain: {
      setValueAtTime: () => {},
      linearRampToValueAtTime: (v) => { gainTargets.push(v); },
      exponentialRampToValueAtTime: () => {},
    },
    connect: () => dummyNode,
  });
  class MockAudioContext {
    constructor() { this.currentTime = 0; this.sampleRate = 44100; this.state = 'running'; this.destination = dummyNode; }
    resume() { this.state = 'running'; return Promise.resolve(); }
    createOscillator() {
      return {
        type: 'square',
        frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        connect: () => dummyNode,
        start: () => { oscStarted++; },
        stop: () => {},
      };
    }
    createGain() { return makeGain(); }
    createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
    createBufferSource() { return { buffer: null, connect: () => dummyNode, start: () => {}, stop: () => {} }; }
    createBiquadFilter() {
      return { type: 'lowpass', frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} }, connect: () => dummyNode };
    }
  }
  const ctx = {
    console, Math, Number, Promise, Float32Array,
    performance: { now: () => 0 },
    localStorage: { getItem: () => null, setItem: () => {} },
    addEventListener: () => {},
    document: { getElementById: () => null, addEventListener: () => {} },
    AudioContext: MockAudioContext,
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  const code = transformSync('js/audio.ts', audioSrc).code
    + '\n;globalThis.__x = { SFX, setAudioMuted, setAudioVolumes };';
  vm.runInContext(code, ctx, { filename: 'js/audio.ts' });
  const { SFX, setAudioMuted, setAudioVolumes } = ctx.__x;

  check('SFX がオブジェクトとして読み込める', !!SFX && typeof SFX === 'object');
  const names = Object.keys(SFX).filter((k) => typeof SFX[k] === 'function');
  check('SFX の全メソッドが関数', names.length >= 60, `methods=${names.length}`);

  let threw = [];
  for (const n of names) { try { SFX[n](); } catch (e) { threw.push(`${n}: ${e.message}`); } }
  check('全SEを引数なしで鳴らしても例外が出ない', threw.length === 0, threw.slice(0, 3).join(' / '));
  check('SEを鳴らすと発振器が起動する', oscStarted > 0, `oscStarted=${oscStarted}`);

  const before = oscStarted;
  setAudioMuted(true);
  SFX.coin(); SFX.hit(); SFX.victory();
  check('ミュート中はSEが一切鳴らない', oscStarted === before, `before=${before} after=${oscStarted}`);
  setAudioMuted(false);

  gainTargets.length = 0;
  setAudioVolumes({ sfx: 0 });
  SFX.coin();
  check('効果音量0%ではゲインがほぼ0になる', gainTargets.length > 0 && Math.max(...gainTargets) <= 0.001,
    `targets=${gainTargets.slice(0, 4).join(',')}`);
  gainTargets.length = 0;
  setAudioVolumes({ sfx: 0.5 });
  SFX.coin();
  check('効果音量50%ではゲインが上がる', gainTargets.length > 0 && Math.max(...gainTargets) > 0.05,
    `targets=${gainTargets.slice(0, 4).join(',')}`);
}

/* ---------- 3. 設定連動の静的検証 ---------- */
console.log('\n[3. 設定連動]');
{
  for (const fn of ['function beep(', 'function sweep(', 'function noiseBurst(']) {
    const body = extractFunction(audioSrc, fn) || '';
    check(`${fn.slice(9, -1)} はミュートと効果音量を見る`, body.includes('audioMuted') && body.includes('sfxVolume'));
  }
  const story = read('js/story.ts');
  const speak = extractFunction(story, 'function speakDialogueLine(') || '';
  check('会話TTS(speakDialogueLine)はミュートを見る', speak.includes('audioMuted'));
  check('audio.ts 以外に AudioContext / new Audio の直接利用が無い', (() => {
    const hits = [];
    for (const f of fs.readdirSync(path.join(root, 'js'))) {
      if (!f.endsWith('.ts') || f === 'audio.ts') continue;
      const t = read(`js/${f}`);
      if (/new Audio\(|AudioContext|createOscillator/.test(t)) hits.push(f);
    }
    return hits.length === 0;
  })());
}

/* ---------- 4. SE監査で直した配線の回帰チェック ---------- */
console.log('\n[4. 割り当て漏れ修正の配線]');
{
  const shop = read('js/island-shop.ts');
  // 2026/12/06 宝箱レア度+ガチャ削除: buyWillOWispDecoration と buyRareFoodGacha は廃止
  const shopFns = ['buyTierItem', 'buyDecorationItem', 'sellEquipItem', 'buyFishingRod', 'buyBait', 'buyPotion', 'buyRevive', 'buyMpPotion', 'buyCatchInsurance', 'buyExpBoost', 'buySweetScent', 'buyNutritionEquip'];
  const shopMissing = shopFns.filter((fn) => !(extractFunction(shop, `function ${fn}(`) || '').includes('SFX.coin'));
  check('店の全購入・売却で成立音(coin)が鳴る', shopMissing.length === 0, shopMissing.join(', '));

  const scene = read('js/island-scene.ts');
  const expMissing = ['buyIslandExpansionD', 'buyIslandExpansionE', 'buyIslandExpansionF']
    .filter((fn) => !(extractFunction(scene, `function ${fn}(`) || '').includes('SFX.coin'));
  check('島の拡張D/E/Fの購入で coin が鳴る', expMissing.length === 0, expMissing.join(', '));

  const login = read('js/login-bonus.ts');
  check('ログインボーナス受け取りで coin が鳴る',
    (extractFunction(login, 'function claimLoginBonus(') || '').includes('SFX.coin'));

  const rush = read('js/boss-rush.ts');
  check('ボスラッシュのマイルストーン報酬で victory が鳴る',
    (extractFunction(rush, 'function checkBossRushMilestones(') || '').includes('SFX.victory'));

  const fish = read('js/fishing-tournament.ts');
  check('釣り大会のトロフィー獲得で victory が鳴る',
    (extractFunction(fish, 'function awardTournamentTrophy(') || '').includes('SFX.victory'));

  const room = read('js/online-room.ts');
  check('対戦のぼうぎょで defend が鳴る',
    (extractFunction(room, 'async function pvpAnimateRound(') || '').includes('SFX.defend'));
  const finish = extractFunction(room, 'function pvpFinish(') || '';
  check('対戦の決着で victory / wipe が鳴る', finish.includes('SFX.victory') && finish.includes('SFX.wipe'));

  const maze = read('js/maze-generate.ts');
  check('スイッチでゲートが開くとき chocoRumble が鳴る',
    (extractFunction(maze, 'function pressSwitchButton(') || '').includes('chocoRumble'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
