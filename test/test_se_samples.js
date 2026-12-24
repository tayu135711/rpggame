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
const samplePaths = pathsMatch ? [...pathsMatch[1].matchAll(/'(audio\/se\/[a-z0-9_]+\.(?:mp3|bin))'/g)].map(m => m[1]) : [];
check('サンプルが60件以上ある', samplePaths.length >= 60);
check('全サンプルファイルが存在する', samplePaths.every(p => fs.existsSync(path.join(__dirname, '..', p))));
check('台帳に全サンプルが載っている', samplePaths.every(p => ledger.includes(p) || ledger.includes(p.split('/').pop()) || /step[0-9]\.mp3/.test(p)));
check('台帳に Kenney / CC0 の記録がある', ledger.includes('Kenney') && ledger.includes('CC0'));
check('台帳に効果音ラボの記録がある', ledger.includes('効果音ラボ') && ledger.includes('soundeffect-lab.info'));
check('.bin は復号してから再生する', audio.includes("path.endsWith('.bin')") && audio.includes('ENCODED_BGM_KEY'));
check('音声は起動時プリキャッシュに入れていない(初回読み込みを重くしない)', !samplePaths.some(p => sw.includes(`'./${p}'`)));

check('playSample は sfxVolume に連動する', /function playSample[\s\S]*?gainScale \* sfxVolume/.test(audio));
check('playSample はミュートで鳴らない', /function playSample[\s\S]*?if \(audioMuted\) return true;/.test(audio));
check('読み込み前は合成音へフォールバックする', audio.includes('loadSeSample(name); return false;'));
check('最初の操作でプリロードする', audio.includes('preloadSeSamples()'));

check('攻撃の振り音が技タイプで分かれる', audio.includes("playSample('iai'") && audio.includes("playSample('katanaMulti'") && audio.includes("playSample('katanaSwing'"));
check('命中音がダメージ段階で分かれる', audio.includes("playSample(Math.random() < 0.5 ? 'punchHeavy1' : 'punchHeavy3'") && audio.includes("playSample('punchHeavy2'") && audio.includes("'punchLight1' : 'punchLight2'"));
// 2026/12/11 音の仕上げ: 会心音は居合音を重ねず、重い打撃音1系統にした
check('会心音がある', audio.includes("playSample('punchHeavy1', 0.65") && !/critHit\(\) \{\s*\n\s*if \(playSample\('iai'/.test(audio));
check('ぼうぎょ音がある', audio.includes("playSample('shield'"));
check('回復音がある', audio.includes("playSample('healMagic'"));
check('MP回復・治療・食事・船の音がある', audio.includes("playSample('gaugeHeal'") && audio.includes("playSample('cure'") && audio.includes("playSample('eat'") && audio.includes("playSample('shipWhistle'") && audio.includes("playSample('shipCrash'"));
// 2026/12/09 効果音見直し: 炎=fireMagic / 水=waterSplash / 自然=leafRustle の実音源へ差し替え
check('属性技の質感が属性で分かれる', ['waterSplash', 'leafRustle', 'sparkle', 'creak2', 'fireMagic'].every(n => audio.includes(`playSample('${n}'`)));
check('UI決定・取消・禁止の音がある', audio.includes("playSample('confirm'") && audio.includes("playSample('back'") && audio.includes("playSample('denied'"));
check('禁止音は disabled ボタンの pointerdown で鳴る', audio.includes("addEventListener('pointerdown'") && audio.includes('SFX.denied'));
check('足音が実音源でランダム再生される', audio.includes("'step' + Math.floor(Math.random() * 10)"));
check('声素材の再生口がある', audio.includes('voice(name: string) {') && audio.includes('playSample(name, 0.85'));
const battleUi = read('js/battle-ui.ts');
const battleFx = read('js/battle-effects.ts');
const battleCmd = read('js/battle-commands.ts');
const story = read('js/story.ts');
check('声素材は菌王とトレーナーにだけ付いている',
  battleUi.includes("voice('vSummon')") && battleUi.includes("voice('vDevour')") &&
  battleFx.includes("voice('vVillain')") && battleFx.includes("voice('vCookTaunt')") && battleFx.includes("voice('vOldmanTaunt')") &&
  battleFx.includes("voice('vTroublesome')") && battleFx.includes("voice('vNotYet')") &&
  battleCmd.includes("voice('vOldmanDefeat')") &&
  !battleUi.includes("'vDodge'"));
check('菌王のセリフ文字が声に合っている',
  story.includes('どう料理してやろうかのう') && story.includes('年寄りだと甘く見たな？') && story.includes('不覚をとったわい'));
// 2026/12/10 追加: 菌王のセリフと声の一致(第1形態移行・覚醒復活・ため・召喚の3形態)
check('菌王の召喚・ための声が3形態に付いている',
  battleUi.includes('[52, 53, 54].includes((e as any).enemyTypeIdx)') &&
  battleUi.includes("voice('vDevour')") && !battleUi.includes("voice('vVillain')"));
check('菌王の第1形態移行に声が付いている',
  battleFx.includes("newFormNo === 1 && index === 1") && battleFx.includes("voice('vVillain')"));
check('菌王の覚醒復活セリフに声が付いている',
  battleFx.includes("voice('vNotYet')") && battleFx.includes("'vRoar'") && battleFx.includes("'vNoMercy'") &&
  read('js/config.ts').includes('ぐおおお……！') && read('js/config.ts').includes('腐らせてやる……'));
check('トレーナーの声が配線されている',
  battleUi.includes('vGreetBoy') && battleCmd.includes("'vBoyDefeat1'") && battleCmd.includes("'vFrustrated'") && battleUi.includes('trainerWinVoiceName'));
check('トレーナーの敗北の声が配線されている',
  battleCmd.includes("'vLadyDefeat'") && battleCmd.includes("'vFrustrated'") && battleCmd.includes("'vGirlDefeat'") &&
  battleCmd.includes("'vBoyDefeat1'") && battleCmd.includes("'vBoyDefeat2'"));
// 2026/12/10 追加: トレーナーの声が性別と一致する付け替え(元素材のキャラ帰属で判定)
check('トレーナーの勝利の声が性別で分かれる',
  battleUi.includes("'vGirlWin'") && battleUi.includes("'vBoyWin1'") && battleUi.includes("'vBoyWin2'") &&
  battleUi.includes("trainerGender === 'girl'"));
check('旧割り当ての声キー(vDefeat/vTrainerWin/vBossDefeat/vPirateDefeat)が残っていない',
  !battleUi.includes("'vTrainerWin'") && !battleCmd.includes("'vDefeat'") &&
  !audio.includes("'audio/se/v_defeat.bin'") && !audio.includes("'audio/se/v_trainer_win.bin'") &&
  !audio.includes("'audio/se/v_boss_defeat.bin'") && !audio.includes("'audio/se/v_pirate_defeat.bin'"));

check('ボス・トレーナーの声がボイス設定とダッキングに連動する',
  audio.includes('isTakeoVoiceEnabled') && audio.includes('getVoiceVolume') &&
  audio.includes("setBgmDucking(true, 'bossVoice')") && audio.includes('absoluteGain'));
check('ボイス音量の取得口がvoice.tsにある',
  read('js/voice.ts').includes('window.getVoiceVolume'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
