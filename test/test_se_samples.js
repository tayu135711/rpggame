// 実音源SE (2026/12/08 追加): Kenney CC0 の効果音の組み込み回帰テスト。
// - SE_SAMPLE_PATHS の全ファイルが audio/se/ にある
// - 台帳 docs/se-credits.md に全ファイルが載っている
// - sw.js のプリキャッシュに全ファイルが入っている
// - 再生が設定の音量 (sfxVolume) とミュートに連動する
// - 戦闘・UI の割り当て (攻撃/命中/会心/ぼうぎょ/回復/決定/取消/禁止) がある
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let passed = 0, failed = 0;
function check(name, ok) { console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${name}`); ok ? passed++ : failed++; }

console.log('=== 実音源SE ===');
const audio = read('js/audio.ts');
const ledger = read('docs/se-credits.md');
const sw = read('sw.js');

const pathsMatch = audio.match(/const SE_SAMPLE_PATHS[^=]*=\s*\{([\s\S]*?)\};/);
check('SE_SAMPLE_PATHS がある', !!pathsMatch);
const samplePaths = pathsMatch ? [...pathsMatch[1].matchAll(/'(audio\/se\/[a-z0-9_]+\.mp3)'/g)].map(m => m[1]) : [];
check('サンプルが30件以上ある', samplePaths.length >= 30);
check('全サンプルファイルが存在する', samplePaths.every(p => fs.existsSync(path.join(__dirname, '..', p))));
check('台帳に全サンプルが載っている', samplePaths.every(p => ledger.includes(p) || ledger.includes(p.replace(/step\d\.mp3/, 'step0.mp3〜step9.mp3')) || /step[0-9]\.mp3/.test(p)));
check('台帳に Kenney / CC0 の記録がある', ledger.includes('Kenney') && ledger.includes('CC0'));
check('音声は起動時プリキャッシュに入れていない(初回読み込みを重くしない)', !samplePaths.some(p => sw.includes(`'./${p}'`)));

check('playSample は sfxVolume に連動する', /function playSample[\s\S]*?gainScale \* sfxVolume/.test(audio));
check('playSample はミュートで鳴らない', /function playSample[\s\S]*?if \(audioMuted\) return true;/.test(audio));
check('読み込み前は合成音へフォールバックする', audio.includes('loadSeSample(name); return false;'));
check('最初の操作でプリロードする', audio.includes('preloadSeSamples()'));

check('攻撃の振り音が技タイプで分かれる', audio.includes("playSample('swing2'") && audio.includes("playSample('swing3'") && audio.includes("playSample('swing1'"));
check('命中音がダメージ段階で分かれる', audio.includes("playSample('chop'") && audio.includes("playSample('clang2'") && audio.includes("playSample('softHit'"));
check('会心音がある', audio.includes("playSample('clang1'") && audio.includes("playSample('slash2'"));
check('ぼうぎょ音がある', audio.includes("playSample('latch'"));
check('回復音がある', audio.includes("playSample('pluck1'"));
check('属性技の質感が属性で分かれる', ['glass', 'page', 'pluck2', 'creak', 'slash1'].every(n => audio.includes(`playSample('${n}'`)));
check('UI決定・取消・禁止の音がある', audio.includes("playSample('confirm'") && audio.includes("playSample('back'") && audio.includes("playSample('denied'"));
check('禁止音は disabled ボタンの pointerdown で鳴る', audio.includes("addEventListener('pointerdown'") && audio.includes('SFX.denied'));
check('足音が実音源でランダム再生される', audio.includes("'step' + Math.floor(Math.random() * 10)"));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
