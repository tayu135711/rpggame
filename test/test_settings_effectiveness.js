/*
  設定・表示の「静かに効いていない」点検の回帰テスト (2026/12/10 追加)

  点検で見つけた欠陥を固定する:
  - 主人公の読み上げ(TTS)が設定の「ボイス」(オン/オフ・音量)に未連動だった
  - ミュート/ボイスオフの瞬間に再生中の読み上げが止まらなかった
  - ミュートが再読み込みで外れていた(音量は保存されるのにミュートだけ保存されなかった)
  - BGMフェード中に音量スライダーを動かすと変更が上書きで消えていた
  - フィールドの地鳴りが「ゆれ=よわい」でも最大振幅のままだった
  - アリーナ節目報酬・ボスラッシュ節目コインが島の通貨表示に反映されなかった
  - 食中毒で減ったHPがパーティ表示に反映されなかった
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

console.log('\n[設定の効き点検] 主人公の読み上げとボイス設定の連動');
const storySrc = read('js/story.ts');
const speakStart = storySrc.indexOf('function speakDialogueLine');
check('story.ts に speakDialogueLine がある', speakStart >= 0);
const speakBody = storySrc.slice(speakStart, storySrc.indexOf('\n}\n', speakStart) + 3);
check('読み上げはボイス設定のオン/オフを見る', /isTakeoVoiceEnabled/.test(speakBody));
check('読み上げの音量はボイス音量設定を使う(固定値でない)', /getVoiceVolume/.test(speakBody) && !/utterance\.volume = 0\.9/.test(speakBody));
check('読み上げ停止を window へ公開している(ミュート側から止められる)', /window\.stopDialogueSpeech = stopDialogueSpeech/.test(storySrc));

// 読み上げの挙動を実際に動かして確認する
{
  const code = transformSync('speak.ts', speakBody).code;
  function runSpeak(opts) {
    const spoken = [];
    const ctx = {
      window: {
        audioMuted: !!opts.muted,
        isTakeoVoiceEnabled: () => opts.voiceEnabled !== false,
        getVoiceVolume: () => opts.voiceVolume,
        speechSynthesis: { speak: (u) => spoken.push(u), cancel: () => {} },
      },
      isProtagonistSpeaker: () => true,
      stopDialogueSpeech: () => {},
      pickDialogueVoice: () => null,
      SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
      dialogueSpeechUtterance: null,
    };
    ctx.window.speechSynthesis.speak = (u) => spoken.push(u);
    vm.createContext(ctx);
    vm.runInContext(code + '\nthis.speak = speakDialogueLine;', ctx);
    ctx.speak('テストのセリフ', '主人公');
    return spoken;
  }
  check('ボイスオン・音量0.2では、音量0.2で読み上げる', (() => {
    const s = runSpeak({ voiceEnabled: true, voiceVolume: 0.2 });
    return s.length === 1 && Math.abs(s[0].volume - 0.2) < 1e-9;
  })());
  check('ボイスオフでは読み上げない', runSpeak({ voiceEnabled: false, voiceVolume: 0.9 }).length === 0);
  check('ボイス音量0では読み上げない', runSpeak({ voiceEnabled: true, voiceVolume: 0 }).length === 0);
  check('ミュート中は読み上げない', runSpeak({ muted: true, voiceEnabled: true, voiceVolume: 0.9 }).length === 0);
}

console.log('\n[設定の効き点検] ミュート/ボイスオフで再生中の音が止まる・ミュートの保存');
const audioSrc = read('js/audio.ts');
const muteBody = audioSrc.slice(audioSrc.indexOf('function setAudioMuted'), audioSrc.indexOf('\n}\n', audioSrc.indexOf('function setAudioMuted')));
check('ミュートでタケオのボイスが止まる', /stopTakeoVoice/.test(muteBody));
check('ミュートで主人公の読み上げも止まる', /stopDialogueSpeech/.test(muteBody));
check('ミュート状態を localStorage へ保存する', /capture-rpg-audio-muted/.test(muteBody));
check('起動時に保存されたミュート状態を読み込む', /let audioMuted: boolean = \(\(\) => \{\s*try \{ return localStorage\.getItem\('capture-rpg-audio-muted'\)/.test(audioSrc));
check('ミュートボタンの表示を起動時に保存状態へ合わせる', /btnMuteToggle\.textContent = audioMuted \? 'オフ' : 'オン';\s*\n\s*btnMuteToggle\.addEventListener/.test(audioSrc));

const voiceSrc = read('js/voice.ts');
const voiceSettingsBody = voiceSrc.slice(voiceSrc.indexOf('function setVoiceSettings'), voiceSrc.indexOf('\n}\n', voiceSrc.indexOf('function setVoiceSettings')));
check('ボイスオフで主人公の読み上げも止まる', /stopDialogueSpeech/.test(voiceSettingsBody));

console.log('\n[設定の効き点検] BGMフェード中の音量変更が消えない');
check('fadeBgmVolume に followEffective がある', /followEffective/.test(audioSrc));
check('ダッキングのフェードは目標値を取り直す', /fadeBgmVolume\(el, effectiveBgmVolume\(\), on \? 120 : 250, bgmFadeToken, undefined, true\)/.test(audioSrc));
check('クロスフェードのフェードインは目標値を取り直す', /fadeBgmVolume\(nextEl, targetVol, fadeMs, token, undefined, true\)/.test(audioSrc));
check('フェードアウト(目標0)は取り直さない', /fadeBgmVolume\(prevEl, 0, fadeMs, token, \(\) => \{ prevEl\.pause\(\); \}\)/.test(audioSrc));

// フェードの挙動を実際に動かして確認する(途中で音量設定が変わったら最終音量が追従する)
{
  const fadeStart = audioSrc.indexOf('function fadeBgmVolume');
  const fadeBody = audioSrc.slice(fadeStart, audioSrc.indexOf('\n}\n', fadeStart) + 3);
  const code = transformSync('fade.ts', fadeBody).code;
  let effective = 0.8;
  let nowMs = 0;
  const rafQueue = [];
  const ctx = {
    clampAudioVolume: (v) => Math.min(1, Math.max(0, v)),
    effectiveBgmVolume: () => effective,
    bgmFadeToken: 7,
    bgmFadeGenByEl: new WeakMap(), // 周Z: フェードの要素別世代
    performance: { now: () => nowMs },
    requestAnimationFrame: (cb) => { rafQueue.push(cb); },
  };
  vm.createContext(ctx);
  vm.runInContext(code + '\nthis.fade = fadeBgmVolume;', ctx);
  const el = { volume: 0 };
  ctx.fade(el, 0.8, 100, 7, undefined, true);
  // 50ms時点まで進める
  nowMs = 50; rafQueue.splice(0).forEach(cb => cb(nowMs));
  // フェードの途中でユーザーが音量を下げた
  effective = 0.2;
  nowMs = 100; rafQueue.splice(0).forEach(cb => cb(nowMs));
  check('フェード途中の音量変更に最終音量が追従する', Math.abs(el.volume - 0.2) < 1e-9, `volume=${el.volume}`);
}

console.log('\n[設定の効き点検] 地鳴りの振幅と「画面のゆれ」設定');
const mainSrc = read('js/main.ts');
const rumbleBody = mainSrc.slice(mainSrc.indexOf('function triggerFieldRumble'), mainSrc.indexOf('\n}\n', mainSrc.indexOf('function triggerFieldRumble')));
check('地鳴りは「ゆれ」倍率をCSS変数へ渡す', /--rumble-scale/.test(rumbleBody) && /getScreenShakeScale/.test(rumbleBody));
const css = read('css/style.css');
const keyframes = css.slice(css.indexOf('@keyframes field-rumble'), css.indexOf('#canvas-container.field-rumble'));
check('地鳴りのキーフレームが倍率変数を使う', /var\(--rumble-scale, 1\)/.test(keyframes));

console.log('\n[設定の効き点検] 通貨・HP表示の更新漏れ');
const onlineSrc = read('js/online-hub.ts');
const arenaRewardBody = onlineSrc.slice(onlineSrc.indexOf('function onlineApplyArenaReward'), onlineSrc.indexOf('function onlineApplyArenaReward') + 2500);
check('アリーナ節目報酬の付与で通貨表示を更新する', /updateCurrencyUI/.test(arenaRewardBody));
const bossRushSrc = read('js/boss-rush.ts');
const milestoneBody = bossRushSrc.slice(bossRushSrc.indexOf('function bossRushGrantMilestone'), bossRushSrc.indexOf('\n}\n', bossRushSrc.indexOf('function bossRushGrantMilestone')));
check('ボスラッシュ節目コインの付与で通貨表示を更新する', /updateCurrencyUI/.test(milestoneBody));
const islandStageSrc = read('js/island-stage.ts');
const openIslandBody = islandStageSrc.slice(islandStageSrc.indexOf('function openIslandOverlay'), islandStageSrc.indexOf('function openIslandOverlay') + 1200);
check('島へ戻るたびに通貨・胃袋の表示を合わせ直す', /updateCurrencyUI\(\)/.test(openIslandBody) && /updateStaminaUI\(\)/.test(openIslandBody));
const stomachSrc = read('js/stomach.ts');
const poisonBody = stomachSrc.slice(stomachSrc.indexOf('function tickFoodPoisonEffect'), stomachSrc.indexOf('\n}\n', stomachSrc.indexOf('function tickFoodPoisonEffect')));
check('食中毒のHP減少でパーティ表示を更新する', /updatePartyPanel/.test(poisonBody));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
