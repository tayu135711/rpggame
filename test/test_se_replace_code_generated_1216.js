// 効果音補完 (2026/12/16): コード合成で分かりにくかった主音を Kenney CC0 実音源へ代替。
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let passed = 0, failed = 0;
function check(name, ok) { console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${name}`); ok ? passed++ : failed++; }
console.log('=== 効果音補完・合成音代替 ===');
const audio = read('js/audio.ts');
const ledger = read('docs/se-credits.md');
const fx = read('js/battle-effects.ts');
const NEW = ['confirm3','confirm4','rise','fall_tone','bong','glass','sparkle','question','error_low','tick','cloth1','cloth2','chop','knife_slice','creak2','pot'];
check('新規実音源16件が登録・存在・台帳記載', NEW.every(n =>
  audio.includes(`audio/se/${n}.mp3`) && fs.existsSync(path.join(__dirname, '..', 'audio/se', n + '.mp3')) && ledger.includes(`audio/se/${n}.mp3`)));
check('台帳に代替の記録とCC0がある', ledger.includes('2026-12-16') && ledger.includes('CC0'));
check('音程違い連続再生は前の音を止めない(overlap)', audio.includes('overlap?: boolean') && audio.includes('if (!opts?.overlap) stealSampleVoice(name);'));
check('実音源旋律ヘルパーがある', audio.includes('function playSampleNotes'));
for (const [label, needle] of [
  ['レベルアップ', "playSampleNotes('pluck1', [1, 1.26, 1.5, 2]"],
  ['勝利', "playSampleNotes('pluck1', [1, 1.26, 1.5, 2, 2.52]"],
  ['ボス登場', "playSample('bong', 0.65"],
  ['捕獲成功', "playSample('confirm4', 0.85)"],
  ['クイズ正解', "playSample('confirm3', 0.55)"],
  ['クイズ不正解', "playSample('errorLow', 0.55)"],
  ['体を使う攻撃', "'cloth1' : 'cloth2'"],
  ['光属性', "playSample('sparkle', 0.45)"],
  ['闇属性', "playSample('creak2', 0.55)"],
  ['釣り水音', "playSample('waterSplash', Math.min"],
  ['バフ', 'buffUp()'],
  ['デバフ', 'debuffDown()'],
]) check(label + 'が実音源主音', audio.includes(needle));
check('属性音に合成オーバーレイが残っていない', !audio.includes("noiseBurst(0.34, 500, 2400"));
check('バフ/デバフ音が受け側反応に配線', fx.includes('SFX.buffUp') && fx.includes('SFX.debuffDown'));
check('音量・ミュート連動の既存経路を使う', audio.includes('gainScale * sfxVolume') && audio.includes('if (audioMuted) return true;'));
console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
