// test_golden_chest_fx.js — 金の宝箱の特別演出のテスト (node test/test_golden_chest_fx.js)
// 2026-12-03 追加: 金の宝箱を開けたときだけ、専用効果音「ピコーン」(SFX.goldChest)と、
// 中身のアイコンが画面中央に大きくポップする演出(showGoldenChestFx)が出る。
// 通常の宝箱・ミミックでは呼ばれないこと、演出の配線が変わっていないことを確認する。
// (中身の抽選方式は 2026/12/06 の宝箱見直し Phase 1 で「1品だけ」に変わった。
//  コインの金額レンジ自体は不変。抽選の検証は test_loot_chests.js 側で行う。)
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const audio = read('js/audio.ts');
const mazeGen = read('js/maze-generate.ts');
const story = read('js/story.ts');
const html = read('index.html');
const css = read('css/style.css');
const smoke = read('test/test_e2e_smoke.js');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

// ---------- (1) 効果音 SFX.goldChest の静的確認 ----------
check('SFX.goldChest が定義されている', /goldChest\(\)\s*\{/.test(audio));
check('goldChest は跳ね上がる主音(sweep 1568→3136)', audio.includes('sweep(1568, 3136, 0.16'));
check('goldChest は駆け上がるきらめき(2093/2637/3136)', audio.includes('[2093, 2637, 3136]'));
check('goldChest は高い余韻(beep 4186)', audio.includes('beep(4186, 0.3,'));
// 2026/12/08: chest() は実音源(留め金+コイン)へ差し替え。合成音フォールバックは従来の控えめな3音のまま残る
check('chest() は実音源で、フォールバックは従来の控えめな3音',
  audio.includes("if (playSample('latch', 0.5))") && audio.includes("[440, 587, 698].forEach((f, i) => beep(f, 0.1, 'sine', 0.075, i * 0.07))"));
check('goldChest は beep/sweep 経由(ミュート・音量が効く仕組みのまま)',
  /function beep\([\s\S]{0,200}if \(audioMuted\) return;/.test(audio));

// ---------- (2) openChest の配線(金の宝箱だけ・typeof ガード) ----------
check('showGoldenChestFx が定義されている', /function showGoldenChestFx\(icon: string, name: string, iconHtml: string = ''\)/.test(mazeGen));
check('showGoldenChestFx が window に出ている', mazeGen.includes('window.showGoldenChestFx = showGoldenChestFx;'));

const fxBlockStart = mazeGen.indexOf('if (sameScene && (chest.isGolden || chest.isBossReward))');
const fxBlock = fxBlockStart >= 0 ? mazeGen.slice(fxBlockStart, fxBlockStart + 700) : '';
check('特別演出は「金の宝箱 or ボス報酬」の条件の中にある', fxBlock.length > 0);
check('条件の中で SFX.goldChest を呼ぶ', fxBlock.includes('window.SFX.goldChest()'));
check('条件の中で showGoldenChestFx を呼ぶ', fxBlock.includes('window.showGoldenChestFx(showcaseIcon, showcaseName, showcaseIconHtml)'));
check('goldChest の呼び出しに typeof ガードがある',
  fxBlock.includes("typeof window.SFX !== 'undefined' && typeof window.SFX.goldChest === 'function'"));
check('showGoldenChestFx の呼び出しに typeof ガードがある',
  fxBlock.includes("typeof window.showGoldenChestFx === 'function'"));
check('SFX.goldChest() の呼び出しはファイル全体で1か所だけ',
  (mazeGen.match(/SFX\.goldChest\(\)/g) || []).length === 1);
check('showGoldenChestFx の呼び出しは openChest の中だけ(定義と window 公開を除く)',
  (mazeGen.match(/showGoldenChestFx\(/g) || []).length === 2); // 定義 + 呼び出し

// アイコンの iconHtml が金の演出にも渡る
check('showcaseIconHtml が用意されている(コインのSVG)', mazeGen.includes("let showcaseIconHtml = '<span class=\"icon-coin\"></span>';"));
check('showcaseIconHtml が装備で部位アイコンになる', mazeGen.includes('showcaseIconHtml = `<span>${partIcon}</span>`;'));
check('showcaseIconHtml が証で icon-proof になる', mazeGen.includes("showcaseIconHtml = '<span class=\"icon-proof\"></span>';"));
// 金の宝箱では会話前のコイン音を重ねない
check('金の演出が鳴った後はコイン音を重ねない', mazeGen.includes('if (!goldenFxPlayed && typeof window.SFX !== \'undefined\' && typeof window.SFX.coin === \'function\')'));

// ---------- (3) ミミックの流れが変わっていない ----------
// 2026/12/03 修正(小バグM7・テストだけ): 以前は `}, 420);` の最初の出現で切っていたが、
// あほなミミックの分岐(db)にも同じ `}, 420);` があるため、ふつうのミミックの
// SFX.hitBig() / window.spawnMimic( に届かなくなっていた。ゲームコードは正しい。
// かっこを数えてミミック分岐全体を切り取る。
const mimicStart = mazeGen.indexOf('if (chest.isMimic) {');
let mimicBlock = '';
if (mimicStart >= 0) {
  const mimicOpen = mazeGen.indexOf('{', mimicStart);
  let depth = 0;
  for (let i = mimicOpen; i < mazeGen.length; i++) {
    if (mazeGen[i] === '{') depth++;
    else if (mazeGen[i] === '}') { depth--; if (depth === 0) { mimicBlock = mazeGen.slice(mimicStart, i + 1); break; } }
  }
}
check('ミミック分岐が取り出せる', mimicBlock.length > 0);
check('ミミックは今まで通り hitBig + spawnMimic', mimicBlock.includes('SFX.hitBig()') && mimicBlock.includes('window.spawnMimic('));
check('ミミック分岐に金の演出は無い', !mimicBlock.includes('goldChest') && !mimicBlock.includes('showGoldenChestFx'));

// ---------- (4) 中身の金額レンジ・出現条件が変わっていない ----------
check('コイン量はレア度で段階化(金: 80〜140 / 銀: 40〜80 / ブロンズ: 10〜30)',
  mazeGen.includes("chestRarity === 'gold' || chestRarity === 'bossGold' ? 80 + Math.floor(Math.random() * 61)")
  && mazeGen.includes("chestRarity === 'silver' ? 40 + Math.floor(Math.random() * 41)")
  && mazeGen.includes('10 + Math.floor(Math.random() * 21)'));
check('抽選は「カテゴリ1つだけ」方式のまま(2026/12/06 宝箱レア度)',
  mazeGen.includes('rollChestLootCategory(chestRarity)') && !mazeGen.includes('CHEST_EQUIP_DROP_CHANCE'));
// ループ22追随: 途中出現のせり上がり用に末尾へ riseIn(既定false)を足した。
// 既存の引数・既定値と金の宝箱の出現条件は不変。
check('spawnChest の引数は不変',
  mazeGen.includes('function spawnChest(x: number, z: number, isGolden: boolean = false, id: string | null = null, isBossReward: boolean = false, riseIn: boolean = false)'));
check('金の宝箱の出現(spawnChest の呼び出し側)は触っていない',
  mazeGen.includes("spawnChest(secret.x, secret.z, false, secret.id, false, true);"));

// ---------- (5) HTML / CSS ----------
check('index.html に #golden-chest-fx がある', html.includes('id="golden-chest-fx"'));
check('index.html に #golden-chest-fx-icon がある', html.includes('id="golden-chest-fx-icon"'));
// 2026/12/07 変更(実機報告): 名前の帯はバナーの大きな文字と重複するため廃止し、発表はバナー1つに絞る
check('index.html に名前の帯 #golden-chest-fx-name が無い', !html.includes('id="golden-chest-fx-name"'));
check('showGoldenChestFx は名前の帯を触らない', !mazeGen.includes("getElementById('golden-chest-fx-name')"));
check('発表中は body.gold-chest-presenting で常時UIを薄くする',
  mazeGen.includes("document.body.classList.add('gold-chest-presenting')") &&
  mazeGen.includes("document.body.classList.remove('gold-chest-presenting')") &&
  css.includes('body.gold-chest-presenting #party-panel'));
check('宝箱の上の名前ラベルはバナー表示で消す (fadeChestShowcaseLabel)',
  /function fadeChestShowcaseLabel\(\)/.test(mazeGen) &&
  mazeGen.includes('fadeChestShowcaseLabel();') &&
  mazeGen.includes('labelFadeElapsedMs'));
check('会話は発表バナーが終わるまで待つ (story.ts のガードに golden-chest-fx)',
  story.includes("'golden-chest-fx'"));
check('開始待ちの会話は「控えている」状態として数えられる (isDialogueStartPending)',
  story.includes('let dialogueStartPendingCount: number = 0;') &&
  story.includes('dialogueStartPendingCount++;') &&
  story.includes('dialogueStartPendingCount--; showDialogue(lines, onComplete);') &&
  story.includes('function isDialogueStartPending(): boolean') &&
  story.includes('isDialogueStartPending = isDialogueStartPending'));
check('スモークテストの会話捌きは開始待ち・発表中を「静か」と判定しない',
  smoke.includes('isDialogueStartPending()') &&
  smoke.includes("getElementById('golden-chest-fx')"));
check('キラキラ(gcfx-sparkle)が6個以上ある', (html.match(/gcfx-sparkle/g) || []).length >= 6);
check('CSS に #golden-chest-fx のルールがある', css.includes('#golden-chest-fx {'));
check('CSS の演出は操作を止めない(pointer-events: none)',
  /#golden-chest-fx \{[^}]*pointer-events: none;/.test(css));
check('CSS にポップのキーフレームがある', css.includes('@keyframes goldenChestFxPop'));
check('CSS にキラキラのキーフレームがある', css.includes('@keyframes goldenChestFxSparkle'));
check('CSS に金の輪のキーフレームがある', css.includes('@keyframes goldenChestFxRing'));
check('アイコンは大きく出る(88px)', /#golden-chest-fx-icon \{[^}]*font-size: 88px;/.test(css));
check('SVGアイコンは 96px で出る', css.includes('#golden-chest-fx-icon .icon-coin, #golden-chest-fx-icon .icon-proof { width: 96px; height: 96px; }'));

// 追加した CSS のブロックに生の #hex が無いこと(バランスの取れた波かっこで切り出す)
function extractCssBlock(startIdx) {
  const open = css.indexOf('{', startIdx);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') { depth--; if (depth === 0) return css.slice(startIdx, i + 1); }
  }
  return '';
}
const goldenSelectors = [
  '#golden-chest-fx {', '#golden-chest-fx.show', '.golden-chest-fx-inner',
  '@keyframes goldenChestFxLife', '.golden-chest-fx-icon-wrap', '#golden-chest-fx-icon {',
  '@keyframes goldenChestFxPop', '.golden-chest-fx-ring', '@keyframes goldenChestFxRing',
  '.gcfx-sparkle', '@keyframes goldenChestFxSparkle',
  '@keyframes goldenChestFxNameIn',
];
let hexFound = [];
for (const sel of goldenSelectors) {
  const idx = css.indexOf(sel);
  if (idx === -1) { hexFound.push(sel + ' が見つからない'); continue; }
  const block = extractCssBlock(idx);
  const m = block.match(/#[0-9a-fA-F]{3,8}\b/);
  if (m) hexFound.push(sel + ' に ' + m[0]);
}
check('追加した金の演出CSSに生の #hex が無い(変数だけ)', hexFound.length === 0, hexFound.join(' / '));

// ---------- (6) 効果音を実際に鳴らす(偽の AudioContext) ----------
// test_sound_effects.js と同じ方法: audio.ts からヘルパーと SFX を抜き出して動かす。
function extractBalanced(src, startIdx) {
  const open = src.indexOf('{', startIdx);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(open, i + 1); }
  }
  return '';
}
const helpersStart = audio.indexOf('function beep(');
const helpersEnd = audio.indexOf('/** 効果音まとめ', helpersStart);
let helpers = audio.slice(helpersStart, helpersEnd);
const sfxStart = audio.indexOf('const SFX');
const sfxObj = extractBalanced(audio, sfxStart);
let sfxCode = helpers + '\n' + 'const SFX = ' + sfxObj + ';\n'
  + 'return { SFX, setMuted(v) { audioMuted = v; } };';
sfxCode = sfxCode
  .replace(/const SFX: Record<string, \(\.\.\.args: any\[\]\) => void> = \{/, 'const SFX = {')
  .replace(/: Record<string, number>/g, '')
  .replace(/: number/g, '')
  .replace(/: string/g, '')
  .replace(/: boolean/g, '')
  .replace(/: OscType/g, '')
  .replace(/: BiquadFilterType/g, '')
  .replace(/: void/g, '');

const oscCalls = [];
const fakeCtx = {
  currentTime: 10,
  sampleRate: 44100,
  destination: {},
  createOscillator() {
    const rec = { type: '', from: null, to: null, stopT: null };
    const osc = {
      set type(v) { rec.type = v; },
      frequency: {
        setValueAtTime(v) { rec.from = v; },
        exponentialRampToValueAtTime(v) { rec.to = v; },
      },
      connect(x) { return x; },
      start() {},
      stop(t) { rec.stopT = t; },
    };
    oscCalls.push(rec);
    return osc;
  },
  createGain() {
    return {
      gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect(x) { return x; },
    };
  },
  createBuffer(_ch, len) { return { getChannelData: () => new Float32Array(len) }; },
  createBufferSource() { return { connect(x) { return x; }, start() {}, stop() {}, buffer: null }; },
  createBiquadFilter() {
    return { type: '', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect(x) { return x; } };
  },
};
// 2026/12/08: 実音源SE追加に伴い、抜き出したSFXが呼ぶ playSample のスタブを足す (未読込=合成音フォールバック相当)
const prelude = 'let audioMuted = false;\nlet sfxVolume = 0.5;\nfunction ensureAudioCtx() { return fakeCtx; }\nfunction playSample() { return false; }\n';
let sfxMod = null;
try {
  sfxMod = new Function('fakeCtx', 'oscCalls', prelude + sfxCode)(fakeCtx, oscCalls);
  check('SFX オブジェクトを抜き出して動かせる', sfxMod && typeof sfxMod.SFX === 'object');
} catch (err) {
  check('SFX オブジェクトを抜き出して動かせる', false);
  console.log('  (eval error: ' + err.message + ')');
}
if (sfxMod) {
  const { SFX, setMuted } = sfxMod;
  check('SFX.goldChest が関数である', typeof SFX.goldChest === 'function');
  oscCalls.length = 0;
  SFX.goldChest();
  check('goldChest は5つの音を鳴らす(主音+きらめき3+余韻)', oscCalls.length === 5, '実際: ' + oscCalls.length);
  check('goldChest の主音は 1568→3136 に跳ね上がる',
    oscCalls.length > 0 && oscCalls[0].from === 1568 && oscCalls[0].to === 3136);
  check('goldChest の音は全部高い(開始周波数が全部1500Hz以上)',
    oscCalls.every((o) => o.from !== null && o.from >= 1500));
  const maxStop = Math.max(...oscCalls.map((o) => o.stopT || 0));
  check('goldChest は1秒以内に収まる', maxStop - 10 <= 1.0, '実際: ' + (maxStop - 10).toFixed(2) + '秒');
  check('goldChest は ふつうの宝箱(chest: 440〜698Hz)より高い音域',
    oscCalls.every((o) => o.from > 698));
  oscCalls.length = 0;
  setMuted(true);
  SFX.goldChest();
  check('ミュート中は goldChest が鳴らない', oscCalls.length === 0);
  setMuted(false);
}

// ---------- (7) showGoldenChestFx を実際に動かす(偽の DOM) ----------
function extractFn(srcText, name) {
  const lines = srcText.split('\n');
  const startIdx = lines.findIndex(l => l.startsWith('function ' + name + '('));
  if (startIdx === -1) return null;
  let endIdx = startIdx + 1;
  while (endIdx < lines.length && lines[endIdx] !== '}') endIdx++;
  if (endIdx >= lines.length) return null;
  return lines.slice(startIdx, endIdx + 1).join('\n');
}
function stripTypes(code) {
  return code
    .replace(/ as any/g, '')
    .replace(/: number\[\]/g, '')
    .replace(/: number/g, '')
    .replace(/: string/g, '')
    .replace(/: boolean/g, '')
    .replace(/: any\[\]/g, '')
    .replace(/: any/g, '')
    .replace(/: void/g, '');
}
const fxSrc = extractFn(mazeGen, 'showGoldenChestFx');
check('showGoldenChestFx を取り出せた', !!fxSrc);
if (fxSrc) {
  function makeEl() {
    const classes = new Set();
    return {
      innerHTML: '', textContent: '', offsetWidth: 100,
      classList: {
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
        contains(c) { return classes.has(c); },
      },
    };
  }
  const els = {
    'golden-chest-fx': makeEl(),
    'golden-chest-fx-icon': makeEl(),
    'golden-chest-fx-banner': makeEl(),
  };
  const timers = [];
  const bodyEl = makeEl();
  const fakeDocument = { getElementById: (id) => els[id] || null, body: bodyEl };
  const fakeWindow = {
    setTimeout(cb, ms) { timers.push({ cb, ms }); return timers.length; },
    clearTimeout() {},
    addEventListener() {},
    removeEventListener() {},
  };
  let showFx = null;
  try {
    showFx = new Function('document', 'window',
      'let goldenChestFxTimer = null; let goldenChestFxDismiss = null; function dismissGoldenChestShowcase() {}\n'
      // ループ13: 消去タイマーは縦持ち保留ヘルパー経由になったため、同じ待ち時間で
      // window.setTimeout へつなぐスタブを置く(1750msの確認はそのまま生きる)。
      + 'function schedulePortraitHeldTimeout(fn, waitMs) { const id = window.setTimeout(fn, waitMs); return { cancel() { window.clearTimeout(id); } }; }\n' + stripTypes(fxSrc) + '\nreturn showGoldenChestFx;'
    )(fakeDocument, fakeWindow);
    check('showGoldenChestFx を動かせる', typeof showFx === 'function');
  } catch (err) {
    check('showGoldenChestFx を動かせる', false);
    console.log('  (eval error: ' + err.message + ')');
  }
  if (showFx) {
    // iconHtml がある場合: SVG/装備アイコンがそのまま出る
    showFx('👑', '金の王冠', '<span>👑</span>');
    check('iconHtml があればアイコンにそのまま入る', els['golden-chest-fx-icon'].innerHTML === '<span>👑</span>');
    check('名前はバナーの大きな文字で出る', els['golden-chest-fx-banner'].textContent === '金の王冠 を手に入れた！');
    check('演出が表示状態(show)になる', els['golden-chest-fx'].classList.contains('show'));
    check('発表中は常時UIを薄くする印が付く', bodyEl.classList.contains('gold-chest-presenting'));
    check('消えるタイマーは1750ms', timers.length === 1 && timers[0].ms === 1750);
    timers[0].cb();
    check('タイマーで演出が消える', !els['golden-chest-fx'].classList.contains('show'));
    check('発表が終わると常時UIの印も外れる', !bodyEl.classList.contains('gold-chest-presenting'));

    // iconHtml が無い場合: 絵文字アイコンで出る
    showFx('🛡️', '金の盾', '');
    check('iconHtml が無ければ絵文字アイコンが出る', els['golden-chest-fx-icon'].textContent === '🛡️');

    // アイコンも名前も無い場合: 金の宝箱らしい汎用の見せ方に落ちる
    showFx('', '', '');
    check('アイコンが無い中身はコインのSVGに落ちる', els['golden-chest-fx-icon'].innerHTML.includes('icon-coin'));
    check('名前が無い中身は「おたから」と出る', els['golden-chest-fx-banner'].textContent === 'おたから を手に入れた！');

    // 要素が無い画面では何も起きない(落ちない)
    let noThrow = true;
    try {
      const emptyShow = new Function('document', 'window',
        'let goldenChestFxTimer = null; let goldenChestFxDismiss = null; function dismissGoldenChestShowcase() {}\n'
      // ループ13: 消去タイマーは縦持ち保留ヘルパー経由になったため、同じ待ち時間で
      // window.setTimeout へつなぐスタブを置く(1750msの確認はそのまま生きる)。
      + 'function schedulePortraitHeldTimeout(fn, waitMs) { const id = window.setTimeout(fn, waitMs); return { cancel() { window.clearTimeout(id); } }; }\n' + stripTypes(fxSrc) + '\nreturn showGoldenChestFx;'
      )({ getElementById: () => null }, fakeWindow);
      emptyShow('👑', 'x', '');
    } catch (err) { noThrow = false; }
    check('要素が無い画面でも落ちない', noThrow);
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
