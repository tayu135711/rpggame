/* =========================================================
   story.js — 会話システム & ストーリーテキスト (2026/07/26 追加)
   依存: config.js, audio.js (SFX)
   読み込み順: config.js → audio.js → story.js → models-*.js(旧models.js。2026/08/11分割: common→trainer→scenery→stage1→stage2-3→stage4-5→stage6〜9→enemy-types) → ...

   ------------------------------------------------------------
   物語のたたき台 (2026/07/26 時点。まだ考え中とのことなので下書き)
   ------------------------------------------------------------
   主人公: 嵐で船が難破し、海をただよって「おかしの島々」に流れ着いた
           食いしんぼうな旅人。最初はただ、お腹を満たす食べ物を探していただけ。

   世界観: 島々はそれぞれ違うお菓子/和菓子をモチーフにしていて、
           各島には「その島のあるじ」たる主(ぬし)のようなボスがいる。
           本来は島を見守る穏やかな存在だったはずなのに、なぜか気が立っていて
           よそ者を襲ってくる。

   謎: 実は島々の「おいしさ・風味」が、何か大きな存在に少しずつ
       吸い取られている。主たちはそれに気づき、身を守るためピリピリしている。
       ボスを倒す(なかよくなる)たびに、その手がかりが少しずつ明かされていく。

   大きな本筋の一区切り: ステージ9「カニロード」。深い海の底に長く孤立し、
             食材を独占していた王。さらに奥の黒幕は、後のステージで描く。
             (2026/07/28 確定: 当初ステージ10想定だったが、ステージ9ボスに変更)

   ステージ3〜9のプロットは未定。今回は土台(会話エンジン)とステージ1・2分の
   会話、オープニングだけ実装し、以降は同じ形式でSTORYオブジェクトに追記していけば良い。
========================================================= */

/* ---------------------------------------------------------
   会話エンジン
--------------------------------------------------------- */
/** 会話の選択肢1つ分 (2026/12/05 追加: 会話選択肢パイロット)
 *  label: ボタンに出す文(主人公の返事なら、そのまま主人公のセリフとして lines の先頭にも置く)
 *  lines: 選んだあとにキューの先頭へ差し込まれる行。選択肢行は入れない(深さ1段まで)
 *  tone:  'serious' | 'normal' | 'funny'。返事系の選択肢は常にこの3トーン・この順で出す
 *  correct: クイズ型の選択肢で、正解の選択肢にだけ付ける(テスト・将来の集計用)
 *  onChoose: 選んだ瞬間に1回だけ呼ばれる効果フック(中段階の小さな結果用)。
 *            セーブされるデータには含めない(実行時の関数なので、静的データでは使わない) */
interface DialogueChoiceOption {
  label: string;
  lines?: DialogueLine[];
  tone?: string;
  correct?: boolean;
  onChoose?: () => void;
}

type DialogueLine = string | {
  name?: string;
  text?: string;
  // 2026/12/06 追加(タケオのボイス): 台本ID(takeo_NNN)。この行が表示されたら
  // voice.ts が対応する録音を再生する。音声が無い行(除外4行)もIDだけ付けておき、
  // 撮り直しが届いたら voice.ts の表の差し替えだけで有効化できるようにする
  voice?: string;
  // 2026/12/05 追加: 選択肢行。choice がある行は本文を持たず、選ぶまで会話が止まる
  choice?: DialogueChoiceOption[];
  choiceTitle?: string;
  choicePrompt?: string;
  // 2026/12/14 追加: 表情名(normal/joy/angry/sad/surprised/shy/troubled)。
  // 桜餅の行に付けると、会話の顔と店・島のモデルがその表情になる
  expression?: string;
  tutorialTarget?: string;
  tutorialCursorLabel?: string;
  [key: string]: any;
};

let dialogueQueue: DialogueLine[] = [];
let dialogueOnComplete: (() => void) | null = null;
let dialogueOpen: boolean = false;
let dialogueStartPendingCount: number = 0; // 2026/12/07 追加: 結果画面待ちで開始を遅らせている会話の数(「会話なし」と誤判定させないため)
let dialogueChoiceOpen: boolean = false; // 2026/12/05 追加: 選択肢表示中(選ぶまで会話を送らない。2026/12/07に会話ボックス内表示へ)
let dialogueChoiceGeneration: number = 0; // 2026/12/26追加(周CW): セーブ置き換えで進める世代。置き換え前の選択肢の残留クリックで onChoose を成立させない
let dialogueOnChooseGeneration: number = -1; // 2026/12/26追加(周CW): onChoose 付き選択肢を選んだ世代。反応中に置き換わったら終了処理(実行予約)も畳む
let dialogueStartGeneration: number = 0; // 2026/12/26追加(周DW): セーブ置き換えで進める世代。結果画面待ちで開始が遅れている会話が、置き換え後の冒険で開いて旧セリフ・選択肢・終了処理を持ち込まないようにする
let dialogueTypingTimer: number | null = null;
let dialogueTypingActive: boolean = false;
let dialogueCurrentLineText: string = '';
let dialogueCurrentVisibleLength: number = 0;
let dialogueCurrentVoiceId: string = ''; // 2026/12/06 追加(タケオのボイス): 表示中の行の台本ID(無ければ空)
let dialogueSpeechUtterance: SpeechSynthesisUtterance | null = null;
let dialogueBlipLastAt = 0;
let dialogueSpeakerModel: any = null;

// 2026/12/15 夜間点検: トークアニメ終了時に姿勢を戻さず、浮きが累積していた
// 終了・話者交代で基準姿勢へ即座に戻すと跳ぶため、現在のずれを控えて
// 短時間(160ms)で振幅を落としながら戻す。更新は updateDialogueSpeakerAnimation が
// 会話終了後もフェード中モデルだけ進める。
const dialogueTalkFadeOuts: any[] = [];
const DIALOGUE_TALK_FADE_MS = 160;
function dialogueTalkOffsets(model: any, u: any): { dy: number; drz: number; dHead: number; dArm: number } {
  return {
    dy: model.position.y - u.baseY,
    drz: model.rotation.z - u.baseRotZ,
    dHead: model.userData.headGroup ? model.userData.headGroup.rotation.y - (u.baseHeadRotY || 0) : 0,
    dArm: model.userData.armR ? model.userData.armR.rotation.x - (u.baseArmRRotX || 0) : 0,
  };
}
function restoreDialogueSpeakerPose(model: any): void {
  const u = model?.userData?.dialogueTalkAnim;
  if (!u || u.fadeOutStartedAt) return; // 既にフェード中なら開始時刻を延ばさない
  const off = dialogueTalkOffsets(model, u);
  u.fadeOutStartedAt = performance.now();
  u.fadeDy = off.dy; u.fadeDrz = off.drz; u.fadeDHead = off.dHead; u.fadeDArm = off.dArm;
  if (!dialogueTalkFadeOuts.includes(model)) dialogueTalkFadeOuts.push(model);
}
/** フェード完了時の最終復元(基準姿勢へ確定させて状態を消す) */
function finishDialogueTalkFadeOut(model: any): void {
  const u = model?.userData?.dialogueTalkAnim;
  const idx = dialogueTalkFadeOuts.indexOf(model);
  if (idx >= 0) dialogueTalkFadeOuts.splice(idx, 1);
  if (!u) return;
  model.position.y = u.baseY;
  model.rotation.z = u.baseRotZ;
  if (model.userData.headGroup && typeof u.baseHeadRotY === 'number') model.userData.headGroup.rotation.y = u.baseHeadRotY;
  if (model.userData.armR && typeof u.baseArmRRotX === 'number') model.userData.armR.rotation.x = u.baseArmRRotX;
  delete model.userData.dialogueTalkAnim;
}
(window as any).restoreDialogueSpeakerPose = restoreDialogueSpeakerPose;
function setDialogueSpeakerModel(speaker: string): void {
  restoreDialogueSpeakerPose(dialogueSpeakerModel);
  dialogueSpeakerModel = null;
  const resolver = (window as any).getDialogueSpeakerModel;
  if (!isProtagonistSpeaker(speaker) && typeof resolver === 'function') {
    try { dialogueSpeakerModel = resolver(speaker) || null; } catch { dialogueSpeakerModel = null; }
  }
  // 2026/12/26修正(周CQ): 主人公の行はレジストリでも引かない。登録側は
  // 会話の全話者名を1つのモデルに付けている経路があり(ボス会話・村人)、
  // 主人公の返事でボスや村人が喋る姿勢のまま跳ね続けていた。
  if (!dialogueSpeakerModel && !isProtagonistSpeaker(speaker)) {
    const registry = (window as any).dialogueSpeakerRegistry;
    if (Array.isArray(registry)) {
      const entry = registry.find((item: any) => Array.isArray(item.names) && item.names.includes(speaker));
      dialogueSpeakerModel = entry?.mesh || null;
    }
  }
  (window as any).dialogueSpeakerModel = dialogueSpeakerModel;
  if (dialogueSpeakerModel?.userData) {
    // 同じモデルが続けて話す/フェード中に戻ってきた場合は、ずれ込みの現在姿勢を
    // 基準として控え直さない(浮きが累積する)。既存の基準と現在のずれを引き継ぎ、
    // 開始振幅フェードでずれからトーク姿勢へ寄せる。
    const prevAnim = dialogueSpeakerModel.userData.dialogueTalkAnim;
    const from = prevAnim ? dialogueTalkOffsets(dialogueSpeakerModel, prevAnim)
      : { dy: 0, drz: 0, dHead: 0, dArm: 0 };
    const fadeIdx = dialogueTalkFadeOuts.indexOf(dialogueSpeakerModel);
    if (fadeIdx >= 0) dialogueTalkFadeOuts.splice(fadeIdx, 1);
    dialogueSpeakerModel.userData.dialogueTalkAnim = {
      baseY: prevAnim ? prevAnim.baseY : dialogueSpeakerModel.position.y,
      baseRotZ: prevAnim ? prevAnim.baseRotZ : dialogueSpeakerModel.rotation.z,
      baseHeadRotY: prevAnim ? prevAnim.baseHeadRotY : (dialogueSpeakerModel.userData.headGroup?.rotation?.y ?? 0),
      baseArmRRotX: prevAnim ? prevAnim.baseArmRRotX : (dialogueSpeakerModel.userData.armR?.rotation?.x ?? 0),
      phase: (dialogueSpeakerModel.id % 37) * 0.12,
      // 位相は絶対時刻でなく話者設定時刻から数える(開始・交代で跳ばない)
      startedAt: performance.now(),
      fromDy: from.dy, fromDrz: from.drz, fromDHead: from.dHead, fromDArm: from.dArm,
    };
  }
}

function playDialogueBlip(speaker: string, char: string): void {
  if (!speaker || isProtagonistSpeaker(speaker) || !char || /\s|[。、！？…「」『』（）()]/.test(char)) return;
  const now = performance.now();
  if (now - dialogueBlipLastAt < 58) return;
  dialogueBlipLastAt = now;
  const pitch = ((speaker.length * 31 + dialogueCurrentVisibleLength * 17) % 90) - 35;
  if (typeof window.SFX !== 'undefined' && typeof window.SFX.dialogueBlip === 'function') window.SFX.dialogueBlip(pitch);
}

const dialogueBoxEl      = document.getElementById('dialogue-box') as HTMLElement | null;
const dialogueNameEl     = document.getElementById('dialogue-name') as HTMLElement | null;
const dialogueTextEl     = document.getElementById('dialogue-text') as HTMLElement | null;
const dialoguePortraitEl = document.getElementById('dialogue-portrait') as HTMLImageElement | null;
const dialogueNameRowEl  = document.getElementById('dialogue-name-row') as HTMLElement | null;

function isProtagonistSpeaker(speaker: string): boolean {
  return ['あなた', '主人公', 'あなた（主人公）'].includes(speaker);
}

/**
 * 【2026/08/13 追加】誰が喋っているか一目でわかるよう、会話ウィンドウの名前の横に
 * そのキャラの顔アイコンを出す。ENEMY_TYPESに載っているモンスター(ボスキャラ)は
 * 実際の3Dモデルからサムネイルを生成し、それ以外の主要NPC(タケオ/桜餅)は
 * 専用モデルから、村の名もなきNPC(村の老人・パン屋のおじいさん等、実体はどれも
 * 同じ buildVillagerNPC() 共通モデル)は共通の村人アイコンにフォールバックする。
 * 「システム」「そこ知れぬ飢え」「？？？」等、姿の無い/明かされていない話者には
 * 何も出さず、従来通り名前のみ表示する。
 */
function getDialoguePortraitUrl(speaker: string, expression?: string): string | null {
  if (!speaker) return null;
  if (typeof window.getPortraitIconUrl !== 'function') return null;

  if (isProtagonistSpeaker(speaker)) {
    const trainerObj = window.TRAINER;
    const clothed = !!(trainerObj && trainerObj.equips && trainerObj.equips['服']);
    const hatless = !!(trainerObj && trainerObj.equips && trainerObj.equips['頭']);
    const bootless = !!(trainerObj && trainerObj.equips && trainerObj.equips['足']);
    // 2026/10/19 修正: 選んだ見た目(かみ型・性別)が会話の顔に反映されていなかった。キャッシュのキーにも含める
    const appearance = trainerObj ? trainerObj.appearance : undefined;
    const gender = trainerObj ? trainerObj.gender : undefined;
    const blockyHeroForPortrait = (typeof window.isBlockyHeroEnabled === 'function' && window.isBlockyHeroEnabled()) ? 'blocky-' + (() => { const o = (typeof window.blockyOutfitParts === 'function') ? window.blockyOutfitParts(trainerObj) : null; return o ? o.head + o.body + o.legs : 'e'; })() + '-' : '';
    // 2026/12/05 追加: 体型(form)と体の色もキーに含める(スライム型に変えたら会話の顔も作り直す)
    const formKey = '-' + ((trainerObj && typeof trainerObj.form === 'string') ? trainerObj.form : 'human') + '-' + ((trainerObj && typeof trainerObj.formColor === 'number') ? trainerObj.formColor : 0);
    const key = blockyHeroForPortrait + 'trainer-' + (clothed ? 'clothed' : 'bare') + (hatless ? '-hatless' : '') + (bootless ? '-bootless' : '') + '-' + (appearance || 'short') + '-' + (gender === 'girl' ? 'girl' : 'boy') + formKey;
    return window.getPortraitIconUrl(key, () =>
      // 2026/12/05 変更: 生成は buildHeroModel(形態の生成入口)経由。無ければ従来式にフォールバック
      (typeof window.buildHeroModel === 'function' ? window.buildHeroModel(trainerObj) : null)
      ?? ((blockyHeroForPortrait && typeof window.buildBlockyHeroModel === 'function' ? window.buildBlockyHeroModel({ fighter: trainerObj }) : null)
      ?? window.buildTrainerModel({ clothed, hatless, bootless, appearance, gender })));
  }

  if (speaker === 'タケオ' && typeof window.buildTakeoNPC === 'function') {
    return window.getPortraitIconUrl('takeo', window.buildTakeoNPC);
  }
  if (speaker === '桜餅' && typeof window.buildSweetPotatoNPC === 'function') {
    const expr = ['normal', 'joy', 'angry', 'sad', 'surprised', 'shy', 'troubled']
      .includes(expression || '') ? expression : 'normal';
    return window.getPortraitIconUrl('sweetpotato-' + expr,
      () => (window.buildSweetPotatoNPC as any)({ expression: expr }));
  }
  if (speaker === 'ムキムキマン' && typeof window.buildMukimukiManNPC === 'function') {
    return window.getPortraitIconUrl('mukimukiman', window.buildMukimukiManNPC);
  }

  if (typeof window.ENEMY_TYPES !== 'undefined') {
    const type = window.ENEMY_TYPES.find((t: any) => t.name === speaker);
    if (type && typeof type.build === 'function') {
      return window.getPortraitIconUrl('enemy:' + speaker, () => type.build({ ally: true }));
    }
  }

  // 名もなき村人NPC群(村の老人・パン屋のおじいさん・南国のおばあ等)は
  // 実体がすべて同じモデルなので、共通の村人アイコンにフォールバックする
  const genericVillagers = [
    '村の老人', 'パン屋のおじいさん', '南国のおばあ', '年老いた漁師',
    '港のおかみさん', '炭焼き職人', 'わがし屋の女将', '先代の修行者',
    // 2026/12/25 周BF: 3軒目の民家(みんなの家)の住人も実体があるのに
    // 顔アイコンだけ出ていなかった(おばあさん・子どもと非対称)
    '村の人',
  ];
  // 2026/10/02 追加: 村の刷新(village-town.ts)の住人(おばあさん・子ども)も共通の村人アイコンにする
  const isTownResident = typeof window.isVillageTownSpeaker === 'function' && window.isVillageTownSpeaker(speaker);
  if ((genericVillagers.includes(speaker) || isTownResident) && typeof window.buildVillagerNPC === 'function') {
    // 2026/11/04 変更: 3Dの見た目が人ごとに違うので、顔アイコンも名前ごとに作る(同じ人は3Dと同じ顔)
    return window.getPortraitIconUrl('villager:' + speaker, () => window.buildVillagerNPC({ name: speaker }));
  }

  return null; // システム/そこ知れぬ飢え/？？？ 等は姿を出さない
}

function getDialogueTypingDelay(char: string, prevChar: string): number {
  if (!char) return 0;
  // 2026/08/03 修正、2026/08/04 再復元: 音声を速く・はきはきにしたのに合わせて、文字送りも少し速める
  if (/[。．！？…]/.test(char)) return 90; // 元: 110
  if (prevChar && /[、，]/.test(prevChar)) return 20; // 元: 28
  return 17; // 元: 24
}

/**
 * 縦持ちゲート・タブ非表示で会話の進行を保留すべきか
 * (2026/12/16 追加・モーション点検ループ37)。文字送り・遅延会話・
 * 会話の新規開始が実時間で進み、ゲート裏でセリフが表示し終わって
 * いた。抽出環境(vm)では window/document が無くても落ちない。
 */
function dialogueHeldForOrientation(): boolean {
  if (typeof window !== 'undefined' && (window as any).portraitOrientationBlocked) return true;
  if (typeof document !== 'undefined' && document.hidden) return true;
  return false;
}

function stopDialogueTyping(): void {
  if (dialogueTypingTimer !== null) {
    clearTimeout(dialogueTypingTimer);
    dialogueTypingTimer = null;
  }
  dialogueTypingActive = false;
}

function stopDialogueSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  dialogueSpeechUtterance = null;
}
// 2026/12/10 追加(設定の効き点検): ミュート/ボイスオフの瞬間に再生中の読み上げも止められるよう公開する
window.stopDialogueSpeech = stopDialogueSpeech;

/**
 * 2026/08/03 修正、2026/08/04 再復元: rate 1.2 / pitch 1.08 (標準からわずかにしか変えていない)だと、
 * ブラウザ標準の日本語音声がそのまま「ねっとり」聞こえてしまっていた。
 * はきはきした印象にするため、速度・高さをもっとはっきり上げる。
 */
let dialogueVoiceCache: SpeechSynthesisVoice | null = null;
function pickDialogueVoice(): SpeechSynthesisVoice | null {
  if (dialogueVoiceCache) return dialogueVoiceCache;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;
  const jaVoices = voices.filter(v => v.lang && v.lang.toLowerCase().startsWith('ja'));
  if (jaVoices.length === 0) return null;
  const preferred = jaVoices.find(v => !/male|男性/i.test(v.name)) || jaVoices[0]!;
  dialogueVoiceCache = preferred;
  return preferred;
}
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  window.speechSynthesis.addEventListener?.('voiceschanged', () => { dialogueVoiceCache = null; });
}

function speakDialogueLine(text: string, speaker: string): void {
  if (!text || !isProtagonistSpeaker(speaker)) return;
  if (typeof window.audioMuted !== 'undefined' && window.audioMuted) return;
  // 2026/12/10 修正(設定の効き点検): 主人公の読み上げも設定の「ボイス」(オン/オフ・音量)に
  // 連動させる。今まではボイスをオフにしても読み上げだけ鳴り続け、音量も固定だった。
  if (typeof window.isTakeoVoiceEnabled === 'function' && !window.isTakeoVoiceEnabled()) return;
  const voiceVolume = (typeof window.getVoiceVolume === 'function') ? window.getVoiceVolume() : 0.9;
  if (!(voiceVolume > 0)) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  stopDialogueSpeech();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang   = 'ja-JP';
  utterance.rate   = 1.05; // 2026/09/13修正: 1.45は環境によって「プルプルプルル」のような
                            // つぶれた音になるとの報告を受け、自然な速さに近い値へ調整
  utterance.pitch  = 1.05; // 2026/09/13修正: 1.25は同上の理由で、地声に近いトーンへ調整
  utterance.volume = Math.min(1, Math.max(0, voiceVolume));
  const voice = pickDialogueVoice();
  if (voice) utterance.voice = voice;
  dialogueSpeechUtterance = utterance;
  window.speechSynthesis.speak(utterance);
}

function finishDialogueLine(): void {
  stopDialogueTyping();
  stopDialogueSpeech();
  if (dialogueTextEl) dialogueTextEl.textContent = dialogueCurrentLineText;
}

function renderDialogueLineText(text: string, speaker: string): void {
  if (!dialogueTextEl) return;
  // 2026/10/16 追加: 設定の「文字の速さ」(はやい=0.45倍 / すぐ表示=0 / ふつう=1)
  const typingSpeedScale = (typeof window.getTextSpeedScale === 'function') ? window.getTextSpeedScale() : 1;
  const isProtagonistLine = isProtagonistSpeaker(speaker) && !!text;
  // 2026/12/06 追加(タケオのボイス): ボイスが鳴る行では文字送りのピコピコ音を止める(声と重なって聞き取りにくいため)
  const voiceWillPlay = !!dialogueCurrentVoiceId && typeof window.isTakeoVoiceEnabled === 'function' && window.isTakeoVoiceEnabled();
  const shouldType = !!text && typingSpeedScale > 0;
  stopDialogueTyping();
  dialogueCurrentLineText = text || '';
  dialogueCurrentVisibleLength = 0;
  if (!shouldType) {
    // 「すぐ表示」でも、主人公の声(読み上げ)は今までどおり流す。文字だけを1文字ずつ出さない
    if (isProtagonistLine) speakDialogueLine(dialogueCurrentLineText, speaker);
    else {
      stopDialogueSpeech();
      if (!voiceWillPlay) playDialogueBlip(speaker, dialogueCurrentLineText[0] || '');
    }
    dialogueTextEl.textContent = dialogueCurrentLineText;
    return;
  }
  dialogueTypingActive = true;
  speakDialogueLine(dialogueCurrentLineText, speaker);
  dialogueTextEl.textContent = '';
  const revealNextChar = () => {
    if (!dialogueTypingActive) return;
    // ループ37: 縦持ち・タブ非表示中は文字を進めず、戻ってから続きを
    // 出す(1文字ごとの間隔・音は不変。再確認は100msごと)。
    if (typeof dialogueHeldForOrientation === 'function' && dialogueHeldForOrientation()) {
      dialogueTypingTimer = window.setTimeout(revealNextChar, 100);
      return;
    }
    if (dialogueCurrentVisibleLength >= dialogueCurrentLineText.length) {
      dialogueTypingActive = false;
      dialogueTypingTimer = null;
      return;
    }
    const nextChar = dialogueCurrentLineText[dialogueCurrentVisibleLength]!;
    dialogueCurrentVisibleLength += 1;
    dialogueTextEl.textContent = dialogueCurrentLineText.slice(0, dialogueCurrentVisibleLength);
    if (!isProtagonistLine && !voiceWillPlay) playDialogueBlip(speaker, nextChar);
    const prevChar = dialogueCurrentLineText[dialogueCurrentVisibleLength - 2] || '';
    const baseDelay = getDialogueTypingDelay(nextChar, prevChar) * typingSpeedScale;
    const delay = isProtagonistLine ? baseDelay : baseDelay * 1.45;
    dialogueTypingTimer = window.setTimeout(revealNextChar, delay);
  };
  revealNextChar();
}

/**
 * 会話を表示する
 * @param lines - 会話行の配列または単一の会話行
 * @param onComplete - 全て表示し終えたら呼ばれるコールバック
 */
/** 結果画面待ちで開始を遅らせている会話があるか(開いてはいないが控えている状態) */
function isDialogueStartPending(): boolean {
  return dialogueStartPendingCount > 0;
}
if (typeof window !== 'undefined') (window as any).isDialogueStartPending = isDialogueStartPending;

/** 勝利リザルト(レベルアップのステータス)・進化演出・ステージクリア結果・金の宝箱の発表バナーを表示中か */
function isBattleResultUiOpen(): boolean {
  // 周S: 共有クイズ/結果モーダル表示中に来た会話も、裏に積んで消さず閉じてから出す
  return ['battle-victory-modal', 'evolution-modal', 'stage-clear-modal', 'stage-clear-celebration', 'golden-chest-fx', 'shrine-quiz-modal', 'shrine-result-modal'].some(id => {
    const el = document.getElementById(id);
    if (!el) return false;
    // どちらも JS が style.display を 'flex' にして表示する(class で開くものは .show)
    const inline = el.style ? el.style.display : '';
    return inline === 'flex' || inline === 'block' || !!(el.classList && el.classList.contains('show'));
  });
}

/** 2026/12/06 追加(タケオのボイス): 会話行(選択肢の先の行も含む)から台本IDを集める */
function collectDialogueVoiceIds(lines: DialogueLine[]): string[] {
  const ids: string[] = [];
  const visit = (line: DialogueLine) => {
    if (typeof line !== 'object' || line === null) return;
    if (typeof line.voice === 'string' && line.voice) ids.push(line.voice);
    if (Array.isArray(line.choice)) {
      for (const opt of line.choice) {
        if (opt && Array.isArray(opt.lines)) opt.lines.forEach(visit);
      }
    }
  };
  lines.forEach(visit);
  return ids;
}
function preloadDialogueVoices(lines: DialogueLine[]): void {
  if (typeof window.preloadTakeoVoices !== 'function') return;
  const ids = collectDialogueVoiceIds(lines);
  if (ids.length > 0) window.preloadTakeoVoices(ids);
}

function showDialogue(lines: DialogueLine[] | DialogueLine, onComplete?: () => void, startGeneration?: number): void {
  // 2026/12/26修正(周DW): 開始待ちに入った時点の世代を控える。待っている間に
  // セーブが置き換わったら(世代が進んだら)、置き換え前の会話は開かずに捨てる。
  // ペア返事の紹介・反応や会話選択肢付きの会話が遅延していた場合、置き換え後の
  // 冒険で旧セリフが表示されたり、選択肢の onChoose・終了処理が成立したり
  // していた(報酬側は周CWでガード済みだったが表示と選択は残っていた)。
  const generation = typeof startGeneration === 'number' ? startGeneration : dialogueStartGeneration;
  if (!lines) {
    if (onComplete) onComplete();
    return;
  }
  const linesArray = Array.isArray(lines) ? lines.slice() : [lines];
  if (linesArray.length === 0) {
    if (onComplete) onComplete();
    return;
  }
  // 2026/10/20 追加: レベルアップのステータス画面(勝利リザルト)や進化演出を表示している間は、会話を始めない。
  // 会話は結果画面より手前(z-index 90 > 46)に出るため、始まると結果が隠れて、読む前に流れてしまっていた。閉じるまで待つ。
  // 2026/12/07 追加(実機報告): ステージクリアの CLEAR!! 一幕と結果モーダルも同じ扱いにし、
  // 店紹介などの帰還会話が結果ボタンを覆わないよう、結果を閉じてから会話を始める。
  // 2026/12/07 追加(実機報告): 金の宝箱の発表バナーも同じ扱いにし、「宝箱をあけた！」の
  // 会話がバナーを覆わないよう、発表が終わってから会話を始める (発表はバナー1つに絞る)。
  // ループ37: 縦持ち・タブ非表示中も新規開始を控え、見える状態に
  // 戻ってから開く(既に開いている会話への継ぎ足しは下で従来どおり)。
  if (isBattleResultUiOpen() || (!dialogueOpen && typeof dialogueHeldForOrientation === 'function' && dialogueHeldForOrientation())) {
    // 開始待ちの間は「会話が控えている」状態として数える。待つ側(帰還処理や
    // テストの会話捌き)が「会話なし」と誤判定して先へ進まないようにするため
    dialogueStartPendingCount++;
    setTimeout(() => {
      dialogueStartPendingCount--;
      // 周DW: 待っている間に冒険が置き換わったら開かない(終了処理も呼ばない)
      if (generation !== dialogueStartGeneration) return;
      showDialogue(lines, onComplete, generation);
    }, 300);
    return;
  }
  // 2026/11/26 追加: 会話の表示中にもう一度呼ばれたら、上書きせず「いまの会話の続き」として後ろに足す。
  // 以前は dialogueQueue と dialogueOnComplete を丸ごと上書きしていたため、先の会話の残りの行と
  // onComplete(ステージ解放・戦闘開始などの進行処理)が消えて、進行が止まることがあった。
  // 結果画面待ちの再試行(上の300ms)が同時に2つ以上たまっていると、閉じた直後にこうなる。
  if (dialogueOpen) {
    const prevComplete = dialogueOnComplete;
    dialogueQueue.push(...linesArray);
    if (typeof preloadDialogueVoices === 'function') preloadDialogueVoices(linesArray); // 2026/12/06 追加(タケオのボイス): 続きの行の音声も先読みする
    dialogueOnComplete = (prevComplete || onComplete)
      ? () => { try { if (prevComplete) prevComplete(); } finally { if (onComplete) onComplete(); } }
      : null;
    return;
  }
  stopDialogueTyping();
  // 2026/12/07 追加: 前の会話の選択肢状態が残っていたら会話が送れなくなるため、
  // 新規開始時は選択肢領域を必ず閉じてから始める(通常は終了時に閉じている)
  closeDialogueChoiceArea();
  dialogueChoiceOpen = false;
  (window as any).dialogueChoiceOpen = false;
  dialogueQueue      = linesArray;
  if (typeof preloadDialogueVoices === 'function') preloadDialogueVoices(linesArray); // 2026/12/06 追加(タケオのボイス): この会話の音声を先読みする
  dialogueOnComplete = onComplete || null;
  dialogueOpen       = true;
  document.body.classList.add('dialogue-active'); // 2026/10/23 追加: 会話中は島の看板・メニュー等を隠す(css/style.css)
  window.dialogueOpen = true; // 2026/09/01 追加: window.dialogueOpenが初回読み込み時のfalseで
  // 固定されたまま更新されず、maze-generate.ts側の「会話中は他の操作をブロックする」ガードが
  // 常にすり抜けてしまっていたバグの修正(gateConfirmOpen等と同じ再同期パターンに揃える)
  if (dialogueBoxEl) dialogueBoxEl.style.display = 'block';
  // 2026/12/09 追加(実機指摘): 会話が開いたら、表示中のトーストを会話ボックスの上へ逃がす
  if (typeof window.repositionToast === 'function') window.repositionToast();
  advanceDialogue();
}

/**
 * 2026/12/05 追加(FTUE監査): 会話文中の決定キー表記をタッチ端末向けに読み替える。
 * STORY等の静的文面はPC前提の「Z・Enter・Space」で書かれているが、タッチ端末には
 * そのキーが無く、実際の決定操作は画面の「はなす」ボタンになる。config.ts の
 * interactKeyLabel と同じ読み替えを、表示直前のテキストにだけ施す(原文・セーブには触らない)。
 * 村の入口ヒントは端末で「Z：〜/タップ：〜」と出し分けている(village-town.ts の
 * vtKeyLabel)ため、「Zの表示」という言い回しもタッチ側の実表示に合わせておく。
 */
function localizeDialogueKeyText(text: string): string {
  if (!text) return text;
  if (typeof window === 'undefined' || typeof (window as any).isCoarsePointerDevice !== 'function' || !(window as any).isCoarsePointerDevice()) return text;
  const key = (typeof (window as any).interactKeyLabel === 'function') ? (window as any).interactKeyLabel() : '「はなす」ボタン';
  return text
    .split('Z・Enter・Space').join(key)
    .split('Z / Enter / Space').join(key)
    .split('出る「Z」の表示を押せば（スマホはタップ）').join('出る「タップ」の表示を押せば')
    .split('出る「Z」の表示を押せば(スマホはタップ)').join('出る「タップ」の表示を押せば')
    .split('Bキー（ShiftでもOK）か、マウスの左ボタンを押しながら移動').join('画面を押しながらスティックで移動');
}

function isShrineQuizModalOpen(): boolean {
  const modal = document.getElementById('shrine-quiz-modal');
  return !!modal && modal.style.display === 'flex';
}

/** 次の行へ進む。もう無ければ会話を終了してコールバックを呼ぶ */
function advanceDialogue(): void {
  // 2026/12/24修正(周S): 共有クイズモーダル(ペア返事/掲示板/隠し部屋/
  // 荷物仕分け/回廊)は dialogueOpen を立てて開くが、会話キューは空のため
  // 決定キーで advanceDialogue が走ると会話終了扱いになり、モーダルが
  // 開いたままロックだけ解けてNPCの向き復帰などが裏で進んでいた。
  // モーダル表示中は会話送りをしない(選択は下のキーボード処理/クリック)。
  if (isShrineQuizModalOpen()) return;
  // 2026/12/05 追加: 選択肢の表示中は、クリックや決定キーで会話を送らない(選ぶまで止める)
  if (dialogueChoiceOpen) {
    // 2026/12/08 追加: 選択肢ボタンが消えているのに開いたままの状態では会話が永久に止まる。
    // ボタンが無いときは閉じたことにして進める (進行を止めない)
    const optsEl = document.getElementById('dialogue-choice-options');
    if (optsEl && optsEl.querySelector('.dialogue-choice-btn')) return;
    closeDialogueChoiceArea();
    dialogueChoiceOpen = false;
    (window as any).dialogueChoiceOpen = false;
  }
  if (dialogueQueue.length === 0) {
    stopDialogueTyping();
    // 2026/12/07 追加: 会話終了時に選択肢領域が残らないよう念のため閉じる
    closeDialogueChoiceArea();
    dialogueChoiceOpen = false;
    (window as any).dialogueChoiceOpen = false;
    // 2026/12/06 追加(タケオのボイス): 会話が終わったら再生中のボイスも止める
    // 2026/12/25 修正(周BS): 主人公の読み上げ(TTS)も同じく止める。
    // 文字送りが終わった後も読み上げが続くため、止めないと次の場面まで残っていた。
    dialogueCurrentVoiceId = '';
    if (typeof window.stopTakeoVoice === 'function') window.stopTakeoVoice();
    stopDialogueSpeech();
    if (dialogueBoxEl) dialogueBoxEl.style.display = 'none';
    // 2026/12/09 追加(実機指摘): 会話が閉じたらトーストを通常位置へ戻す
    if (typeof window.repositionToast === 'function') window.repositionToast();
    dialogueOpen = false;
    document.body.classList.remove('dialogue-active'); // 2026/10/23 追加
    window.dialogueOpen = false; // 2026/09/01 追加
    restoreDialogueSpeakerPose(dialogueSpeakerModel);
    dialogueSpeakerModel = null;
    (window as any).dialogueSpeakerModel = null;
    hideTakeoTutorialCursor();
    dialogueOnChooseGeneration = -1; // 周CW: 通常終了で実行予約の控えを消す
    const cb = dialogueOnComplete;
    dialogueOnComplete = null;
    if (cb) cb();
    return;
  }
  const line = dialogueQueue.shift()!;
  // 2026/12/05 追加: 選択肢行に当たったら選択肢を出し、選ぶまで止まる(2026/12/07に会話ボックス内表示へ変更)
  if (isDialogueChoiceLine(line)) {
    // 2026/12/06 追加(タケオのボイス): 選択肢が出る時点で前の行のボイスは止める
    // 2026/12/25 修正(周BS): 主人公の読み上げ(TTS)も同じく止める。
    dialogueCurrentVoiceId = '';
    if (typeof window.stopTakeoVoice === 'function') window.stopTakeoVoice();
    stopDialogueSpeech();
    openDialogueChoice(line as any);
    return;
  }
  // 2026/10/23 追加: チュートリアルで画面の部品(胃袋の残り等)を指している行は、その部品が見えていないと
  // 意味が無いので、その行の間だけ「会話中のHUD非表示」を解除する
  document.body.classList.toggle('dialogue-active', !(typeof line === 'object' && !!line.tutorialTarget));
  const speaker = typeof line === 'string' ? '' : (line.name || '');
  const text    = localizeDialogueKeyText(typeof line === 'string' ? line : (line.text || ''));
  setDialogueSpeakerModel(speaker);
  updateTakeoTutorialCursor(line);
  if (dialogueNameEl) {
    dialogueNameEl.textContent = speaker;
    dialogueNameEl.style.display = speaker ? 'block' : 'none';
  }
  // 桜餅の行は、店・島のモデルと話者モデルにも表情を反映する。
  // 表情名が無い行は通常へ戻す (前の行の表情を持ち越さない)。
  // 顔アイコンのDOMが無い環境でもモデル表情は反映する。
  const lineExpression = (typeof line === 'object' && line) ? line.expression : undefined;
  if (speaker === '桜餅') {
    const exprName = lineExpression || 'normal';
    if (typeof (window as any).setSakuramochiShopExpression === 'function') {
      (window as any).setSakuramochiShopExpression(exprName);
    }
    const sm = dialogueSpeakerModel;
    if (sm && sm.userData && sm.userData.isSakuramochi
      && typeof sm.userData.setExpressionFor === 'function') {
      sm.userData.setExpressionFor(exprName);
    }
  }
  if (dialoguePortraitEl && dialogueNameRowEl) {
    let portraitUrl: string | null = null;
    try { portraitUrl = getDialoguePortraitUrl(speaker, lineExpression); }
    catch (e) { portraitUrl = null; } // モデル生成に失敗しても会話自体は止めない
    if (portraitUrl) {
      dialoguePortraitEl.src = portraitUrl;
      dialoguePortraitEl.style.display = 'block';
    } else {
      dialoguePortraitEl.style.display = 'none';
    }
    dialogueNameRowEl.style.display = speaker ? 'flex' : 'none';
  }
  // 2026/12/06 追加(タケオのボイス): この行の台本IDを覚えてから表示し、表示と同時に再生する。
  // ボイスの無い行へ進んだら前の行のボイスを止める(セリフ送りで止まる)。音声の終了は待たない。
  dialogueCurrentVoiceId = (typeof line === 'object' && line !== null && typeof line.voice === 'string') ? line.voice : '';
  renderDialogueLineText(text, speaker);
  if (dialogueCurrentVoiceId && typeof window.playTakeoVoice === 'function') window.playTakeoVoice(dialogueCurrentVoiceId);
  else if (typeof window.stopTakeoVoice === 'function') window.stopTakeoVoice();
  // 2026/12/02 追加(ボス戦の会話演出): パーティの並びで話している人を光らせるためのフック。
  // 設定されているときだけ呼ぶ(他の会話には影響しない)。フックが壊れても会話自体は止めない。
  if (typeof (window as any).onDialogueLineShown === 'function') {
    try { (window as any).onDialogueLineShown(speaker, text); } catch (e) { /* 会話自体は止めない */ }
  }
  if (typeof window.SFX !== 'undefined') window.SFX.cursor();
}

/** 選択肢行かどうか (2026/12/05 追加) */
function isDialogueChoiceLine(line: DialogueLine): boolean {
  return typeof line === 'object' && line !== null
    && Array.isArray((line as any).choice) && (line as any).choice.length > 0;
}

/** 会話ボックス内の選択肢領域を閉じ、▼表示を戻す (2026/12/07 追加) */
function closeDialogueChoiceArea(): void {
  const areaEl = document.getElementById('dialogue-choice-area');
  if (areaEl) areaEl.style.display = 'none';
  const optsEl = document.getElementById('dialogue-choice-options');
  if (optsEl) optsEl.innerHTML = '';
  if (dialogueBoxEl) dialogueBoxEl.classList.remove('choice-open');
  const indicatorEl = document.getElementById('dialogue-next-indicator');
  if (indicatorEl) indicatorEl.style.display = '';
}

/**
 * 2026/12/26修正(周CW): セーブ競合控え復元・ファイル読み込みで冒険が
 * 置き換わったら、表示中の会話選択肢だけを畳む。開いたまま復元すると、
 * 置き換え前の選択肢の onChoose(ようじの実行予約など)が置き換え後の
 * 冒険で成立していた。会話の残りの行と終了処理は畳まない(トレーナー
 * 勝利会話の終了処理=戦闘終了のように、場面の後片付けを担うものが
 * あるため)。選択肢を閉じたあとは通常の会話送りで終わりまで進める。
 */
function resetDialogueChoiceForSaveRestore(): void {
  // 2026/12/26修正(周DW): 結果画面待ちで開始が遅れている会話も畳む。
  // 世代を進めると、置き換え前の遅延会話は開かずに捨てられる。
  dialogueStartGeneration += 1;
  // onChoose 付き選択肢を選んだあと反応行の途中で置き換わった場合は、
  // 終了処理に控えた実行予約(魚渡し・ようじ等)が置き換え後の冒険で
  // 成立してしまうため、会話ごと畳む。選択肢表示中・onChoose 無しの
  // 会話は従来どおり残りの行と終了処理を残す(場面の後片付けのため)。
  if (dialogueOpen && dialogueOnChooseGeneration === dialogueChoiceGeneration) {
    dialogueOnChooseGeneration = -1;
    closeDialogueForSaveRestore();
    return;
  }
  dialogueChoiceGeneration += 1;
  if (!dialogueChoiceOpen) return;
  closeDialogueChoiceArea();
  dialogueChoiceOpen = false;
  (window as any).dialogueChoiceOpen = false;
}
(window as any).resetDialogueChoiceForSaveRestore = resetDialogueChoiceForSaveRestore;

/**
 * 2026/12/26修正(周CW): 会話そのものを終了処理なしで閉じる。ペア返事の
 * ように、終了処理が報酬付与・選択肢表示を担う会話を、セーブ置き換え
 * 時に置き換え後の冒険へ持ち込まないための畳み。話者の姿勢は待機へ
 * 戻し、会話ロックも解く(向きの復帰は各NPC側の待機処理が行う)。
 */
function closeDialogueForSaveRestore(): void {
  dialogueStartGeneration += 1; // 周DW: 開始待ちの会話も一緒に畳む
  dialogueChoiceGeneration += 1;
  dialogueQueue = [];
  dialogueOnComplete = null;
  stopDialogueTyping();
  closeDialogueChoiceArea();
  dialogueChoiceOpen = false;
  (window as any).dialogueChoiceOpen = false;
  dialogueCurrentVoiceId = '';
  if (typeof window.stopTakeoVoice === 'function') window.stopTakeoVoice();
  stopDialogueSpeech();
  if (dialogueBoxEl) dialogueBoxEl.style.display = 'none';
  if (typeof window.repositionToast === 'function') window.repositionToast();
  dialogueOpen = false;
  document.body.classList.remove('dialogue-active');
  window.dialogueOpen = false;
  restoreDialogueSpeakerPose(dialogueSpeakerModel);
  dialogueSpeakerModel = null;
  (window as any).dialogueSpeakerModel = null;
  hideTakeoTutorialCursor();
}
(window as any).closeDialogueForSaveRestore = closeDialogueForSaveRestore;

/**
 * 会話の途中で選択肢を出す (2026/12/05 追加: 会話選択肢パイロット)。
 * 2026/12/07 変更(実機指摘): 中央のクイズモーダル流用をやめ、会話ボックス内の
 * #dialogue-choice-area に出す。直前のセリフを読み切った状態で見せたまま、その下に
 * 問いかけ(choicePrompt)と選択肢ボタンを積むので、誰への返事かが文脈で分かる。
 * クイズ形式の2か所(弱点確認・ムキムキマン)も会話の中で聞かれるものなので同じ形に寄せた
 * (弱点クイズは説明文を見ながら答えられる。回廊の神社クイズ等の別系統はモーダルのまま)。
 * 選んだ選択肢の lines をキューの先頭へ差し込んで会話を再開する。選択肢の中に
 * 選択肢行は入れない(深さ1段まで。混ざっていたら差し込み時に取り除き、進行を止めない)。
 * 選択肢領域が無い環境では選択肢を読み飛ばして会話を続ける(進行を止めない)。
 * 表示中は dialogueChoiceOpen を立て、advanceDialogue が素通りしないようにする。
 * フィールド時間の停止は dialogueOpen 側で担保されているため、モーダル流用を
 * やめても「見えているのに時間が進む」ことはない。
 */
function openDialogueChoice(line: any): void {
  const options = (Array.isArray(line.choice) ? line.choice : [])
    .filter((opt: any) => opt && typeof opt.label === 'string' && opt.label.length > 0);
  const areaEl   = document.getElementById('dialogue-choice-area');
  const titleEl  = document.getElementById('dialogue-choice-title');
  const promptEl = document.getElementById('dialogue-choice-prompt');
  const optsEl   = document.getElementById('dialogue-choice-options');
  if (!areaEl || !optsEl || options.length === 0) {
    advanceDialogue();
    return;
  }
  hideTakeoTutorialCursor();
  // 文脈として直前の行を全文見せる(文字送りの途中なら読み切った状態にする)
  if (dialogueTypingActive) finishDialogueLine();
  dialogueChoiceOpen = true;
  (window as any).dialogueChoiceOpen = true;
  // 2026/12/26修正(周CQ): 選択肢は主人公の返事を選ぶ場面。直前の話者
  // (ボス等)の喋る姿勢を待機へ戻し、話者フックにも主人公を伝える。
  // 従来は選択肢行が話者切替を通らず、戦闘中のボス会話ではカメラが
  // ボスに寄ったまま・ボスが跳ねたまま選ぶ形になっていた
  // (フィールド会話は選択肢で主人公視点になる形とそろえる)。
  setDialogueSpeakerModel('あなた');
  if (typeof (window as any).onDialogueLineShown === 'function') {
    try {
      (window as any).onDialogueLineShown('あなた',
        typeof line.choicePrompt === 'string' ? line.choicePrompt : '');
    } catch (e) { /* 会話自体は止めない */ }
  }
  const title = (typeof line.choiceTitle === 'string') ? line.choiceTitle : '';
  const prompt = (typeof line.choicePrompt === 'string') ? line.choicePrompt : '';
  if (titleEl) {
    titleEl.textContent = title;
    titleEl.style.display = title ? 'block' : 'none';
  }
  if (promptEl) {
    promptEl.textContent = prompt || (title ? '' : 'へんじを えらんでね');
    promptEl.style.display = promptEl.textContent ? 'block' : 'none';
  }
  // 2026/12/09 追加: 選択肢行に台本ID(voice)があれば、問いかけの表示と同時に再生する。
  // 音声ファイルがまだ無い行は無音のまま文字だけ出る(通常行と同じ扱い)。
  dialogueCurrentVoiceId = (typeof line.voice === 'string') ? line.voice : '';
  if (dialogueCurrentVoiceId && typeof window.playTakeoVoice === 'function') window.playTakeoVoice(dialogueCurrentVoiceId);
  // 選ぶまでは「タップで次へ」の▼を消す(送れないのに送れる表示にしない)
  const indicatorEl = document.getElementById('dialogue-next-indicator');
  if (indicatorEl) indicatorEl.style.display = 'none';
  optsEl.innerHTML = '';
  let resolved = false;
  const choiceGeneration = dialogueChoiceGeneration;
  options.forEach((opt: any, i: number) => {
    const btn = document.createElement('button');
    btn.className = 'btn dialogue-choice-btn';
    btn.dataset.idx = String(i);
    btn.textContent = opt.label;
    btn.addEventListener('click', (e: Event) => {
      // ボックス側のクリック送りへ伝播させない(反応行を飛ばさないため)
      e.stopPropagation();
      if (resolved) return;
      // 2026/12/26修正(周CW): セーブ置き換えで畳んだ選択肢の残留
      // クリックでは、置き換え前の onChoose・反応行を持ち込まない
      if (choiceGeneration !== dialogueChoiceGeneration) return;
      resolved = true;
      closeDialogueChoiceArea();
      dialogueChoiceOpen = false;
      (window as any).dialogueChoiceOpen = false;
      // 効果フック(中段階の小さな結果)は、失敗しても会話の進行を止めない
      // 2026/12/26追加(周CW): 実行予約型 onChoose の反応中にセーブが
      // 置き換わったら終了処理も畳めるよう、選んだ世代を控える
      if (typeof opt.onChoose === 'function') dialogueOnChooseGeneration = dialogueChoiceGeneration;
      try { if (typeof opt.onChoose === 'function') opt.onChoose(); } catch (_) { /* noop */ }
      const insertLines = (Array.isArray(opt.lines) ? opt.lines : [])
        .filter((l: DialogueLine) => !isDialogueChoiceLine(l));
      if (insertLines.length > 0) dialogueQueue.unshift(...insertLines.slice());
      advanceDialogue();
    });
    optsEl.appendChild(btn);
  });
  if (dialogueBoxEl) dialogueBoxEl.classList.add('choice-open');
  areaEl.style.display = 'block';
  if (typeof window.SFX !== 'undefined' && window.SFX && typeof window.SFX.cursor === 'function') window.SFX.cursor();
}

/** 会話中の話者を軽く跳ねさせ、頭や右手を小さく動かす。 */
function updateDialogueSpeakerAnimation(elapsedMs: number): void {
  // 終了・交代した話者の振幅フェードは会話が閉じたあとも進める
  // 2026/12/16 軽量化: フェードが無い間(戦闘中を含む大半)は毎フレームの
  // 配列コピーをしない
  const fadeOutSnapshot = dialogueTalkFadeOuts.length ? dialogueTalkFadeOuts.slice() : dialogueTalkFadeOuts;
  for (const fadeModel of fadeOutSnapshot) {
    const fu = fadeModel?.userData?.dialogueTalkAnim;
    if (!fu || !fu.fadeOutStartedAt) { finishDialogueTalkFadeOut(fadeModel); continue; }
    const fp = Math.min(1, Math.max(0, (elapsedMs - fu.fadeOutStartedAt) / DIALOGUE_TALK_FADE_MS));
    if (fp >= 1) { finishDialogueTalkFadeOut(fadeModel); continue; }
    const fk = 1 - fp * fp * (3 - 2 * fp);
    fadeModel.position.y = fu.baseY + (fu.fadeDy || 0) * fk;
    fadeModel.rotation.z = fu.baseRotZ + (fu.fadeDrz || 0) * fk;
    if (fadeModel.userData.headGroup) fadeModel.userData.headGroup.rotation.y = (fu.baseHeadRotY || 0) + (fu.fadeDHead || 0) * fk;
    if (fadeModel.userData.armR) fadeModel.userData.armR.rotation.x = (fu.baseArmRRotX || 0) + (fu.fadeDArm || 0) * fk;
  }
  const model = dialogueSpeakerModel || (window as any).dialogueSpeakerModel;
  if (!dialogueOpen || !model?.userData?.dialogueTalkAnim) return;
  const u = model.userData.dialogueTalkAnim;
  if (u.fadeOutStartedAt) return; // フェード側が書く
  // 位相は話者設定時刻から数え、開始180msは振幅を上げながら入る。
  // 設定直前のずれ(from*)は振幅の残りで減衰させるため、開始姿勢から跳ばない。
  const ageMs = Math.max(0, elapsedMs - (typeof u.startedAt === 'number' ? u.startedAt : elapsedMs));
  const inP = Math.min(1, ageMs / 180);
  const amp = inP * inP * (3 - 2 * inP);
  const t = ageMs * 0.001 + u.phase;
  model.position.y = u.baseY + Math.abs(Math.sin(t * 4.2)) * 0.035 * amp + (u.fromDy || 0) * (1 - amp);
  model.rotation.z = u.baseRotZ + Math.sin(t * 2.1) * 0.018 * amp + (u.fromDrz || 0) * (1 - amp);
  if (model.userData.headGroup) model.userData.headGroup.rotation.y = (u.baseHeadRotY || 0) + Math.sin(t * 2.4) * 0.04 * amp + (u.fromDHead || 0) * (1 - amp);
  if (model.userData.armR) model.userData.armR.rotation.x = (u.baseArmRRotX || 0) + Math.sin(t * 3.1) * 0.08 * amp + (u.fromDArm || 0) * (1 - amp);
}
window.updateDialogueSpeakerAnimation = updateDialogueSpeakerAnimation;

/** 直前に表示した行(画面サイズが変わったときに置き直すため)。 */
let lastTutorialCursorLine: any = null;

/** 操作の動詞。タッチ操作の端末は「タップ」、PCは「クリック」 */
function tutorialTapVerb(): string {
  try { return (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ? 'タップ' : 'クリック'; } catch (e) { return 'クリック'; }
}

/**
 * チュートリアル行に指定された操作対象へ、画面上の「光る枠+指+ラベル」を出す。
 * 2026/10/02 作り直し: 以前は黄色い丸に三角のアイコンが対象のふちに重なるだけで、
 * 向きも「押すのか見るのか」も分からなかった。
 *   tutorialMode: 'press' = 押してもらう場面(指あり・「タップ！「こうげき」」)
 *                 省略/'look' = 見るだけの場面(指なし・「見てね：胃袋の残り」)
 *   tutorialProgress: 「1/3」のような進み具合(押す場面で出す)
 * 対象が画面の下半分にあれば指を上に置いて下向きに、上半分なら下に置いて上向きにする。
 */
function updateTakeoTutorialCursor(line: any, isRemeasure = false): void {
  lastTutorialCursorLine = line;
  const cursor = document.getElementById('takeo-tutorial-cursor');
  const ring = document.getElementById('takeo-tutorial-ring');
  const label = document.getElementById('takeo-tutorial-cursor-label');
  const progress = document.getElementById('takeo-tutorial-cursor-progress');
  if (!cursor) return;
  const selector = (line && typeof line === 'object') ? line.tutorialTarget : null;
  const target = selector ? document.querySelector(selector) : null;
  if (!target || (target as HTMLElement).offsetParent === null) {
    cursor.classList.remove('active');
    if (ring) ring.classList.remove('active');
    return;
  }
  const rect = target.getBoundingClientRect();
  const press = line.tutorialMode === 'press';
  const name: string = line.tutorialCursorLabel || '';

  // 対象を囲む光る枠
  if (ring) {
    const pad = 5;
    ring.style.left = `${rect.left - pad}px`;
    ring.style.top = `${rect.top - pad}px`;
    ring.style.width = `${rect.width + pad * 2}px`;
    ring.style.height = `${rect.height + pad * 2}px`;
    ring.classList.add('active');
  }

  // ラベルと進み具合
  if (label) label.textContent = press ? `${tutorialTapVerb()}！${name ? `「${name}」` : ''}` : `見てね${name ? `：${name}` : ''}`;
  if (progress) {
    progress.textContent = line.tutorialProgress || '';
    progress.classList.toggle('show', !!line.tutorialProgress);
  }
  cursor.classList.toggle('look', !press);

  // 置く場所: 実際の大きさを測ってから、広いほう(下か上)に置く
  cursor.classList.remove('above');
  cursor.classList.add('active');
  const w = cursor.offsetWidth, h = cursor.offsetHeight;
  const gap = 10;
  const spaceBelow = window.innerHeight - rect.bottom - gap;
  const spaceAbove = rect.top - gap;
  const above = spaceBelow < h && spaceAbove > spaceBelow;
  cursor.classList.toggle('above', above);
  const centerX = rect.left + rect.width / 2;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, centerX - w / 2));
  const handX = Math.max(0, Math.min(Math.max(0, w - 40), centerX - left - 20));
  const top = above ? Math.max(8, rect.top - gap - h) : Math.max(8, Math.min(window.innerHeight - h - 8, rect.bottom + gap));
  cursor.style.setProperty('--hand-x', `${handX}px`);
  cursor.style.left = `${left}px`;
  cursor.style.top = `${top}px`;

  // 2026/12/04 追加: 置いた直後に対象が動くことがある。
  // モーダルを開いた同じタイミングで呼ばれると、箱のポップイン(0.2秒の拡大)の
  // 途中で測ることになり、終わったあとの位置と少しずれる(1/3・2/3のステップ)。
  // また、呼び出し側がこのあと本文を差し込むと対象が大きく動くこともある。
  // 次のフレームと、アニメーションが終わる頃にもう一度だけ測り直して追随させる。
  // 別の行に切り替わっていたり、既に消えていたら何もしない。
  if (!isRemeasure) {
    const scheduledLine = line;
    const remeasure = () => {
      if (lastTutorialCursorLine === scheduledLine) updateTakeoTutorialCursor(scheduledLine, true);
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(remeasure);
    setTimeout(remeasure, 280);
  }
}
window.updateTakeoTutorialCursor = updateTakeoTutorialCursor;

function hideTakeoTutorialCursor(): void {
  lastTutorialCursorLine = null;
  const cursor = document.getElementById('takeo-tutorial-cursor');
  const ring = document.getElementById('takeo-tutorial-ring');
  if (cursor) cursor.classList.remove('active');
  if (ring) ring.classList.remove('active');
}
window.hideTakeoTutorialCursor = hideTakeoTutorialCursor;

// 画面の向きや大きさが変わったら、指と枠を置き直す
window.addEventListener('resize', () => {
  const c = document.getElementById('takeo-tutorial-cursor');
  if (c && c.classList.contains('active') && lastTutorialCursorLine) updateTakeoTutorialCursor(lastTutorialCursorLine);
});

if (dialogueBoxEl) {
  dialogueBoxEl.addEventListener('click', () => {
    if (!dialogueOpen) return;
    // 2026/12/07 追加: 選択肢表示中はボックスのクリックで送らない(選択肢ボタン側で処理する)
    if (dialogueChoiceOpen) return;
    if (dialogueTypingActive) {
      finishDialogueLine();
      return;
    }
    advanceDialogue();
  });
}

// 2026/12/24修正(周S): 共有クイズモーダル表示中のキー操作。
// 表示中なら true を返し、会話送りへ進ませない。
function handleShrineQuizKey(e: KeyboardEvent): boolean {
  // 2026/12/24修正(周S): 共有クイズモーダル表示中は会話送りではなく
  // 選択肢の焦点移動/決定として扱う(会話ボックス内選択肢の周D対応と同系統)。
  // 以前はEnter/Space/Zが会話送りに食われ、キーボードでは選べなかった。
  if (isShrineQuizModalOpen()) {
    const modal = document.getElementById('shrine-quiz-modal')!;
    const btns = Array.from(modal.querySelectorAll<HTMLButtonElement>('button'))
      .filter((btn) => {
        if (btn.disabled) return false;
        let el: HTMLElement | null = btn;
        while (el && el !== modal) {
          if (el.style && el.style.display === 'none') return false;
          el = el.parentElement;
        }
        return true;
      });
    if (!btns.length) return true;
    const key = e.key.toLowerCase();
    if (key === 'arrowup' || key === 'arrowdown' || key === 'arrowleft' || key === 'arrowright' || key === 'tab') {
      e.preventDefault();
      e.stopPropagation();
      const idx = btns.indexOf(document.activeElement as HTMLButtonElement);
      const back = key === 'arrowup' || key === 'arrowleft' || (key === 'tab' && e.shiftKey);
      const next = idx < 0 ? (back ? btns[btns.length - 1] : btns[0])
        : btns[(idx + (back ? btns.length - 1 : 1)) % btns.length];
      next?.focus();
      if (typeof window.SFX !== 'undefined' && window.SFX && typeof window.SFX.cursor === 'function') window.SFX.cursor();
      return true;
    }
    if (['z', 'enter', ' '].includes(key)) {
      e.preventDefault();
      e.stopPropagation();
      const focused = document.activeElement as HTMLButtonElement | null;
      if (focused && btns.includes(focused)) focused.click();
      return true;
    }
    return true;
  }
  return false;
}

// 会話中は決定キーでも読み進められるようにする。初回のタケオ講座では
// キーボード/スマホの決定操作だけを許可し、移動やメニュー操作は受け付けない。
window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (!dialogueOpen) return;
  if (handleShrineQuizKey(e)) return;
  // 2026/12/24修正(周D): 選択肢表示中はキーボードでも選べるようにする。
  // 旧: Tabで選択肢へ焦点を当てても、この会話送りが preventDefault して
  // ボタンのクリックを潰し、矢印キーは後ろの画面のボタンを動かしていた。
  // 選択肢が出た直後は自動で焦点を当てない(決定キー連打の誤選択防止)。
  // 矢印/Tabで焦点を移し、決定キーで焦点の選択肢を選ぶ。
  if (dialogueChoiceOpen) {
    const key = e.key.toLowerCase();
    const btns = Array.from(document.querySelectorAll<HTMLButtonElement>('.dialogue-choice-btn'));
    if (!btns.length) return;
    if (key === 'arrowup' || key === 'arrowdown' || key === 'arrowleft' || key === 'arrowright' || key === 'tab') {
      e.preventDefault();
      e.stopPropagation();
      const idx = btns.indexOf(document.activeElement as HTMLButtonElement);
      const back = key === 'arrowup' || key === 'arrowleft' || (key === 'tab' && e.shiftKey);
      const next = idx < 0 ? (back ? btns[btns.length - 1] : btns[0])
        : btns[(idx + (back ? btns.length - 1 : 1)) % btns.length];
      next?.focus();
      if (typeof window.SFX !== 'undefined' && window.SFX && typeof window.SFX.cursor === 'function') window.SFX.cursor();
      return;
    }
    if (['z', 'enter', ' '].includes(key)) {
      e.preventDefault();
      e.stopPropagation();
      const focused = document.activeElement as HTMLButtonElement | null;
      if (focused && btns.includes(focused)) focused.click();
      return;
    }
    return;
  }
  if (!['z', 'enter', ' '].includes(e.key.toLowerCase())) return;
  // 2026/12/07 追加(ロード画面の見直し): ロード画面の最低表示中は会話を進めない
  // (見えていない会話がキー入力で進んでしまうのを防ぐ)。
  if (typeof (window as any).isTransitionLoadingVisible === 'function'
    && (window as any).isTransitionLoadingVisible()) return;
  e.preventDefault();
  if (dialogueTypingActive) finishDialogueLine();
  else advanceDialogue();
});

/* ---------------------------------------------------------
   ストーリーフラグ (見た会話を記録。セーブデータにも保存される)
--------------------------------------------------------- */
let storyFlags: Record<string, boolean> = {};

/**
 * 一度だけ見せる会話を表示する。既に見ていたら即座にonCompleteを呼ぶ。
 */
function showDialogueOnce(flagKey: string, lines: DialogueLine[] | DialogueLine, onComplete?: () => void): void {
  if (storyFlags[flagKey]) {
    if (onComplete) onComplete();
    return;
  }
  // 2026/12/26修正(周DB): 会話中にセーブ置き換え・はじめからで冒険が
  // 替わったら、既読は見せ始めた冒険にだけ付ける。loadGame は
  // storyFlags の実体を差し替えるため同一性で照合できる。替わっていたら
  // 新しい冒険へ既読を付けず保存もしない(案内が飛ばされない側へ倒す)。
  // onComplete は呼び出し側の後始末(進行中フラグ解除等)があるため従来どおり呼ぶ。
  const offeredStoryFlags = storyFlags;
  showDialogue(lines, () => {
    if (storyFlags === offeredStoryFlags) {
      storyFlags[flagKey] = true;
      const saveFn = typeof window !== 'undefined' ? window.saveGame : (globalThis as unknown as Window).saveGame;
      if (typeof saveFn === 'function') saveFn(false);
    }
    if (onComplete) onComplete();
  });
}

/**
 * setTimeout()でストーリー演出(showDialogue/showDialogueOnce等)を遅延実行するための
 * 安全なラッパー (2026/08/17 追加、バグ対策)。
 *
 * 2026/11/10 追加: 予約した時点では戦闘していなくても、待っている間に敵に触れて戦闘が始まることがある
 * (ステージ入口の導入セリフは0.35〜0.4秒後に出すため、すぐ戦闘に入ると戦闘ボタンの上にセリフが重なっていた)。
 * 戦闘中(battleStateがある間)は演出を出さずに待ち、戦闘が終わってから出す。見ていない演出なので捨てずに後で出す。
 * 戦闘の中の演出(ボスBGMの鳴らし直しなど)は options.duringBattle: true を渡すと待たずに実行する。
 */
function scopedStoryTimeout(callback: () => void, delay: number, options?: { duringBattle?: boolean }): number {
  const getGen = (): any => (typeof window !== 'undefined' ? window.mazeSceneGeneration : (globalThis as unknown as Window).mazeSceneGeneration);
  const isBattleActive = (): boolean => !!(typeof window !== 'undefined' ? window.battleState : (globalThis as unknown as Window).battleState);
  const isLoadingVisible = (): boolean => {
    const w = (typeof window !== 'undefined' ? window : globalThis) as any;
    return typeof w.isTransitionLoadingVisible === 'function' && w.isTransitionLoadingVisible();
  };
  const waitsForBattleEnd = !(options && options.duringBattle);
  const scopedGeneration = typeof getGen() === 'number' ? getGen() : null;
  const run = (): void => {
    const nextGen = getGen();
    const changed = (scopedGeneration !== null)
      && (typeof nextGen === 'number')
      && nextGen !== scopedGeneration;
    if (changed) return; // 予約後に場面が切り替わっていたので、演出を出さずにキャンセル
    // ループ37: 縦持ち・タブ非表示の裏で遅延会話・演出を出さない。
    // 戦闘待ち・ロード待ちと同じ再確認方式(遅延そのものは不変)。
    // 抽出環境(vm)では window/document が無くても落ちない形で見る。
    const heldForOrientation =
      (typeof window !== 'undefined' && !!(window as any).portraitOrientationBlocked)
      || (typeof document !== 'undefined' && !!document.hidden);
    if (heldForOrientation) {
      setTimeout(run, 200);
      return;
    }
    // 2026/12/07 追加(ロード画面の見直し): ロード画面の裏で会話を出さない。
    // 最低表示が終わって画面が見えてから出す(タイプ表示も最初から見える)。
    if (isLoadingVisible()) {
      setTimeout(run, 200);
      return;
    }
    if (waitsForBattleEnd && isBattleActive()) {
      setTimeout(run, 400); // 戦闘中は出さない。戦闘が終わるまで(場面が変わるまで)待つ
      return;
    }
    callback();
  };
  return setTimeout(run, delay) as unknown as number;
}

/* ---------------------------------------------------------
   ストーリーテキスト本体 (たたき台。ステージ3以降は同じ形式で追記していく)
--------------------------------------------------------- */
const STORY: Record<string, any> = {
  // 2026/08/13 全面改訂: タケオが最初から一時的に同行し、ステージ1クリア後に離脱する構成に変更。
  opening: [
    '── うまいものを求めて 小さな船で海へ出た、旅の途中のことだった。',
    '── ゴォォォ……。あたりを 飲みこむような、荒れくるう 波の音。',
    '小さな船が、大きなうねりのたびに 木の軋む悲鳴をあげていた。',
    '（雨と しぶきで、前も見えない……甲板を つかむ手にも、力が入らない……）',
    'ひときわ大きな波が 船を のみこんだ瞬間、視界が 真っ暗になった。',
    '── しばらくして。あたりが 妙に静かになる──まるで海そのものが 息をひそめたように。',
    '暗闇の中、何かが 小さく 光ったような 気がした。',
    { name: 'あなた', text: 'いてて……。' },
    { name: '？？？', voice: 'takeo_147', text: 'おぉ？ なんだなんだ？' },
    '波打ちぎわに倒れていた あなたの周りだけ、砂が うっすらと 甘い香りに 包まれていた。',
    '（？？？は それに気づいていないようだった）',
    { name: 'あなた', text: 'ここは どこ……？ 船は……？' },
    { name: '？？？', voice: 'takeo_148', text: 'ここは おかしな島だが……まぁ よくこんな辺鄙な場所に来たな〜。まぁ ゆっくりしてな。' },
    'こうして、あなたの「おかしな島」でのぼうけんが はじまる。',
  ],

  // 2026/08/17 全面改訂: 「10行一気読み」で分かりにくいとの指摘を受け、
  // 「短い操作説明 → 施設を実際に歩いて回る実習ツアー(合成屋→どうぐや→釣り場→船)」の
  // 構成に変更。各施設の説明は、その場に到着した時だけ短く表示する。
  // 2026/08/18 改訂: 操作マニュアルの読み上げのような口調だったのを、
  // 目の前で困っている(記憶喪失の)主人公に、タケオが実際に語りかけている
  // 口調に書き直した(「他人事っぽい」との指摘への対応)。
  takeoIslandTutorial: [
    { name: 'タケオ', voice: 'takeo_007', text: 'さて……そんな行くあてもなさそうな顔してるし、まずは俺がこの島の歩き方を教えてやるよ。説明のあいだは大人しく話を聞いてろ。' },
    { name: 'タケオ', voice: 'takeo_008', text: '歩くのはWASDか矢印キー、スマホなら左のスティックだ。人や物に近づいてZ・Enter・Spaceを押せば、話したり調べたりできるぞ。難しく考えるな、すぐ慣れる。' },
    { name: 'システム', text: 'ダッシュは Bキー（ShiftでもOK）か、マウスの左ボタンを押しながら移動だよ。ダッシュ中はゲージが減るから、息切れに注意してね' },
    { name: 'タケオ', voice: 'takeo_009', text: 'どうぐやと食材合成屋も広場にあるにはあるが、あそこはまだ開いてない。今使える場所だけ、俺が案内してやるよ。' },
    { name: 'タケオ', voice: 'takeo_010', text: 'ほら、この黄色い道しるべについてこい。迷子になっても知らんぞ……なんてな、ちゃんと最後まで連れてってやるから安心しな。' },
  ],
  takeoWaypointFishing: [
    // 2026/12/09 変更: 魚は胃袋を回復しなくなったため文言を変えた(配線は残し、voice.ts の無音集合で再録音まで無音。撮り直し台本へ追加済み)
    { name: 'タケオ', voice: 'takeo_011', text: 'ここが つり場だ。つりざお・えさが揃えば、お前でも魚くらい釣れるようになる。釣った魚は、みんなの体力回復と栄養の補給になるぞ。' },
    { name: 'タケオ', voice: 'takeo_012', text: 'ステージへ出るたびに 胃袋を1つ使う。腹ペコで倒れる前に、冷蔵庫の仲間を食うか、桜餅の非常食で満たしとけよ。', tutorialTarget: '#island-currency', tutorialCursorLabel: '胃袋の残り' },
  ],
  // 2026/12/09 追加(ユーザー決定): 最初のつりざおはタケオのプレゼント。
  // チュートリアルのつり場ステップ完了時に流れる(island-scene.ts)。新規セリフのため無音配線(撮り直し候補)。
  takeoRodGift: [
    { name: 'タケオ', voice: 'takeo_166', text: '……そうだ。つり場に来たついでだ、これを持ってけ。俺の予備のつりざおだ。' },
    { name: 'タケオ', voice: 'takeo_167', text: 'えさも5こ付けとく。釣り方は簡単だ、魚影のところで投げて、輪っかが重なった瞬間に合わせるだけだ。' },
    { name: 'タケオ', voice: 'takeo_168', text: '島の先には、魚を釣らなきゃ進めない場所もある。なくすなよ……ま、なくせねぇけどな。' },
  ],
  // 2026/12/09 追加: 追いつき導線(チュートリアルを通らなかったセーブ向け、ステージ4解放後の島帰還で1回だけ)。
  takeoRodGiftCatchUp: [
    { name: 'タケオ', voice: 'takeo_169', text: 'おう、ちょうどいいところに来たな。お前、まだつりざおを持ってねぇだろ。' },
    { name: 'タケオ', voice: 'takeo_170', text: 'この先、魚を釣らなきゃ進めない場所がある。俺の予備をやるから、えさ5こと一緒に持ってけ。' },
  ],
  // 2026/12/09 追加: タケオ不在(ステージ4後日談後)の追いつき導線。桜餅が預かりを渡す。
  sweetPotatoRodGiftCatchUp: [
    { name: '桜餅', text: 'あ、ちょうどよかった！ タケオさんから預かってたの、つりざおとえさ5こ。「あいつに渡しといてくれ」って。' },
    { name: '桜餅', text: 'この先、魚を釣らないと進めない場所があるんだって。島のつり場で試してみてね！' },
  ],
  takeoTutorialPortReached: [
    { name: 'タケオ', voice: 'takeo_013', text: 'おう、ちゃんとついてこられたな。見どころあるじゃねぇか。ここがステージへ出発する船だ。' },
    { name: 'タケオ', voice: 'takeo_014', text: '船の前でZ・Enter・Spaceを押せば出発を聞かれる。戦い方は、最初の敵と会った時に俺が実際に見せてやる。まずは押してみな！' },
  ],

  // 2026/09/25 追加: 港に着いた直後(takeoTutorialPortReachedの直後)、まだ仲間が
  // 一匹もいない(パーティが空)ことにタケオが気づき、「自分だけの仲間を描いてみよう」と
  // 誘う専用イベント。この後character-draw.tsのお絵かきモーダルが開く。
  // 初回の一度きり(storyFlags.drawnFirstAllyで判定)。
  takeoDrawAllyIntro: [
    { name: 'タケオ', voice: 'takeo_015', text: 'って、おい待てよ。お前……よく考えたら、まだ仲間が一匹もいねぇじゃねぇか。' },
    { name: 'タケオ', voice: 'takeo_016', text: 'このまま送り出すのは さすがに心配だ。……よし、ちょっと待ってろ。' },
    { name: 'タケオ', voice: 'takeo_017', text: 'ほら、紙とクレヨンだ。頭に浮かんだやつを、適当でいいから描いてみな。' },
    { name: 'タケオ', voice: 'takeo_018', text: '下手でも気にすんな。お前が描いたぶんだけ、そいつの力になる。属性の色も選んでいいぞ。描けたら「できた！」を押しな。' },
  ],

  // 2026/08/17 追加: 島を出て初めてステージ1へ入った直後の実戦導入。
  // (胃袋の説明は島の実習ツアーで済んでいるため、ここでは繰り返さずステージ内容に絞る)
  // 2026/10/01 変更: 村の刷新(village-town.ts)に合わせて、ゲートへ向かう前に村で準備する流れに変更。
  // 初回だけ、どうぐや→おばあさんの家の宝箱を終えるまでゲートが開かない(village-town.tsのチュートリアル)。
  stage1VillageTutorial: [
    { name: 'タケオ', voice: 'takeo_079', text: 'ここが 最初の冒険の入口だ。ゲートへ向かう前に、まずは村で準備を整えよう。' },
    { name: 'タケオ', voice: 'takeo_080', text: 'どうぐやを のぞいて、おばあさんの家の宝箱も 開けてみな。建物の入口に近づくと出る「Z」の表示を押せば(スマホはタップ)、中に入れるぞ。' },
    { name: 'タケオ', voice: 'takeo_081', text: '準備ができたら奥のゲートだ。近づいて「はい」を選べば、ケーキのしまの探索が始まる。' },
    { name: 'タケオ', voice: 'takeo_082', text: '探索中は、敵の頭上の「！」が赤いときに近づくと戦闘になるから気をつけな。分からなくなったら、画面の目的地表示とミニマップを見れば大丈夫だ。' },
  ],

  /** タケオの話を聞かないまま船に向かおうとした時に割りこむ引き止め (2026/08/13 追加。2026/11/30: 記憶喪失設定の廃止に合わせて説明を変更) */
  takeoBoatBlock: [
    { name: 'あなた', text: '待って！ まだ あのおじさんに 話を聞いてないよ。まずは あの人の話を 聞こう！' },
  ],

  // 2026/08/14 追加、2026/08/18 全面改訂: 初めての通常戦闘に入る直前、タケオが
  // 操作方法をざっくり教えてくれる(初回のみ)。
  // 2026/08/18: 以前は全ボタンを1つずつ指しながら読ませる9行構成だったが、
  // 「めんどい」との声を受けて短い前置きだけに縮小。実際の操作説明は
  // このあとの実戦形式(startBattleTutorialPractice、battle-ui.js)で、
  // 1コマンドずつ実際に押しながら覚える形に置き換えた。
  takeoFirstBattleAdvice: [
    { name: 'タケオ', voice: 'takeo_088', text: 'おっと、さっそく敵だな！ 操作は難しくない、実際にボタンを押しながら覚えていこうぜ。' },
  ],

  // 2026/08/18 追加: つかまえる/総攻撃/にげる・もどるは実戦練習の対象外なので、
  // 各ボタンを初めて押したタイミングで一言だけトースト表示する(1回きり)。
  takeoAdviceCaptureToast: '「弁当につめる」は、弱らせたてきを弁当箱に入れて仲間にできるチャンスだ！',
  takeoAdviceAllOutToast: '「総攻撃」は、まだ行動していない仲間たちで一気に攻める技だ！',
  takeoAdviceRunToast: '「にげる」は戦闘から離れるコマンド。「もどる」は選び直しに使えるぞ！',
  // 2026/08/18 追加: とくぎは初回戦闘の実習には含めず、
  // 初めて押した瞬間にこちらを一言だけ表示する(2026/10/08: とくぎはLv.1から使える設計に変更)
  takeoAdviceSkillToast: '「とくぎ」は MPを使う強力なわざだ。使える技と効果を見てから選べるぞ！',

  // 島メニューの段階解放時に流す短い説明。機能を開いた瞬間に目的が分かるようにする。
  islandMenuUnlockDex: [
    { name: 'タケオ', voice: 'takeo_059', text: '仲間のことを詳しく見たくなったら、島メニューの「ずかん」を見てみよう。' },
  ],
  islandMenuUnlockFood: [
    { name: 'タケオ', voice: 'takeo_060', text: '島メニューに「もちもの」と「デコる」が増えたぞ。食べ物を確認したり、島のスポットを飾ったりできる！' },
  ],
  islandMenuUnlockCooking: [
    { name: 'タケオ', voice: 'takeo_061', text: '「料理・おべんとう」が使えるようになったぞ。食べ物を組み合わせて、探索の準備をしよう！' },
  ],

  // 2026/08/13 追加: ステージ1 1階/2階に入った直後の「甘い匂い」会話
  stage1FloorOneSmell: [
    { name: 'あなた', text: 'わあ、ケーキのお城の中って、甘い香りがするんだね！ 奥でスイーツパーティでもしているのかな？' },
    { name: 'あなた', text: 'おいしそうな香りだな〜。くんくん……あれ？ なにしにきたんだっけ？' },
    { name: 'タケオ', voice: 'takeo_089', text: 'めしを さがしにきたんだろ！ しっかりしろ！' },
    { name: 'あなた', text: 'あ、そうだった！ 船に乗せる食べ物を 探すんだった！' },
    { name: 'タケオ', voice: 'takeo_090', text: 'そうだ！ ……でも 確かに、奥から めちゃくちゃ甘くて おいしそうな匂いがするな。あの匂いの正体を 確かめに行こうぜ！' },
  ],

  // 2026/12/03 追加: 弱点の説明フェーズ(初回のみ)。ステージ1・1階の匂いの会話の
  // 直後に続けて流れ、最初の戦闘の前に「不足しがちな栄養 = 弱点」のルールを教える。
  // 弱点の決め方を「不足しがちな栄養」で統一した( stomach.ts の
  // ENEMY_WEAKNESS_BY_CATEGORY 等)ので、ここで教える内容と実際の判定は一致している。
  // 2026/12/04 変更(段階1・案4): 5行→2行に圧縮した。残りの説明(敵ごとの弱点の違い・
  // 「弱点」の札・ずかんの栄養メモ)は、初めて弱点を突いた瞬間に weaknessHitTip で出す。
  weaknessExplainer: [
    { name: 'タケオ', voice: 'takeo_091', text: '戦う前に、大事な話だ。食べ物には「弱点の栄養」がある。不足しがちな栄養が、そのまま弱点になるんだ。' },
    { name: 'タケオ', voice: 'takeo_092', text: '甘いものは タンパク質が不足しがちだ。胃袋にためた栄養で「特殊必殺技」を押すと、弱点に刺さって よく効くぞ。' },
  ],
  // 2026/12/05 追加(会話選択肢パイロット②): 弱点説明の直後に差し込む確認クイズ。
  // weaknessExplainer 本体は変えず、呼び出し側(maze-stage1)で続けて出す。
  // 答え自体はクイズのままにし、トーンの味付けは導入と反応の側で行う。
  weaknessExplainerQuiz: [
    {
      choiceTitle: 'タケオの かくにんクイズ',
      // 2026/12/09 追加: 問いかけ自体もタケオの声で聞けるよう台本IDを付けた
      // (takeo_151 は追加録音待ち。届くまでは無音で、文字表示は今まで通り)。
      voice: 'takeo_151',
      choicePrompt: '甘いお菓子に不足しがちな栄養は、どっちだと思う？',
      choice: [
        {
          label: 'たんぱく質', correct: true,
          lines: [
            { name: 'タケオ', voice: 'takeo_093', text: 'その通り！ 甘いものは タンパク質が不足しがちだ。胃袋の栄養で特殊必殺技を押せば、弱点に刺さるぞ。' },
          ],
        },
        {
          label: '炭水化物',
          lines: [
            { name: 'タケオ', voice: 'takeo_094', text: '逆だ逆だ。炭水化物は、ごはんやパンの栄養だ。甘いものに足りないのはタンパク質。からだを作る栄養の方だぞ。' },
          ],
        },
      ],
    },
  ],
  // 2026/12/04 追加(段階1・案4): 初めて弱点を突いた瞬間に一度だけ出す補足(トースト用)。
  // 旧5行版の残り(敵ごとの弱点の違い・弱点の札・ずかんの栄養メモ)をここへ移した。
  weaknessHitTip: '弱点ヒット！ てきによって弱点は変わるよ（魚は炭水化物、肉はビタミンが不足しがち）。戦闘中は「弱点」の札が目印。ついた弱点は、ずかんの栄養メモに理由つきで記録されるよ。',
  stage1FloorTwoSmell: [
    { name: 'あなた', text: 'くんくん！ いい香り、甘い匂いがしてくるよ！' },
    { name: 'タケオ', voice: 'takeo_095', text: 'お、おお……！ ほんとだ、鼻が曲がりそうなくらい 甘ぇ匂いがするな！' },
    { name: 'あなた', text: 'ケーキかな？ ドーナツかな？ おなか すいてきちゃったな〜！' },
    { name: 'タケオ', voice: 'takeo_096', text: 'おいおい、よだれ垂れてるぞ！ ……よし、匂いのする方に 気をつけながら 進んでみようぜ。どんな甘いやつが 潜んでるか 楽しみだな！' },
  ],

  // 2026/12/09 追加(迷宮再設計 Phase 1): 1階の最初の宝箱は空っぽで、チョコドロップが
  // 飛び出して会話→戦闘チュートリアルへつなぐ。返事は真面目/普通/面白の3トーン固定順序。
  // タケオの新規行は録音が無いため文字のみ(無音配線)。
  stage1EmptyChest: [
    '（宝箱を開けた。……中は からっぽだった）',
    { name: 'あなた', text: 'あれ？ 宝箱なのに、何も入ってない……？' },
    '（そのとき、宝箱の中から チョコドロップが ぴょん！と飛び出した）',
    { name: 'チョコドロップ', text: 'びっくりした？ ここは ぼくの かくれがだったんだ！' },
    {
      choiceTitle: 'チョコドロップへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '勝負だ！ 弁当につめてやる！', tone: 'serious', lines: [
          { name: 'あなた', text: '勝負だ！ 弁当につめてやる！' },
          { name: 'チョコドロップ', text: 'いい度胸だね！ じゃあ、本気でいくよ！' },
        ]},
        { label: '驚かせて ごめんね', tone: 'normal', lines: [
          { name: 'あなた', text: '驚かせて ごめんね。宝箱だと思って、つい開けちゃった' },
          { name: 'チョコドロップ', text: 'ふーん、素直だね。でも、かくれがを暴いたからには 勝負だよ！' },
        ]},
        { label: '宝箱の おなかも 空っぽ？', tone: 'funny', lines: [
          { name: 'あなた', text: '宝箱の おなかも 空っぽ？ おなか空っぽ同士だね！' },
          { name: 'チョコドロップ', text: 'ぷぷっ！ 面白いこと言うね。でも勝負は勝負だよ！' },
        ]},
      ],
    },
    { name: 'タケオ', text: '来るぞ！ 戦いの準備だ！ さっき教えた弱点の話、思い出せよ！' },
  ],

  // 2026/12/09 追加(迷宮再設計 Phase 1): 橋の前で一度だけ出すヒント
  stage1BridgeHint: [
    { name: 'あなた', text: 'チョコの川だ……流れが強くて、泳いでわたれそうにない' },
    { name: 'タケオ', text: '橋をかけられる仕掛けが どこかにあるはずだ。いちごの形の重しを探そうぜ' },
  ],

  // 2026/12/09 追加(迷宮再設計 Phase 1): ろうそくの近くで一度だけ出すヒント
  stage1CandleHint: [
    { name: 'あなた', text: 'ろうそくだ。全部消したら、何か起こるかも……' },
    { name: 'タケオ', text: '3本全部だな。チョコの壁は熱に弱い、ってのは どこかで聞いた気がするぜ' },
  ],

  // 2026/12/09 追加(迷宮再設計 Phase 1): 深い隠しの小部屋にある誕生日メモ(読み直せる)
  stage1BirthdayMemo: [
    '（チョコの壁の向こうの小部屋に、メモが残されていた）',
    '「今年の誕生日パーティは、ろうそく3本で控えめに。クリームのソファは客用。座るな。——バースデーケーキ王」',
    { name: 'あなた', text: '王様、自分の誕生日パーティの準備をしてたんだね……' },
    { name: 'タケオ', text: 'ソファは もらっていこうぜ。客用らしいからな！' },
  ],


  // 2026/08/13 全面改訂: ボス部屋に着くと自動でケーキに駆け寄り→かぶりつこうとした瞬間に王が起き上がってクリームを飛ばされる、の一幕を挟んでから本編の会話へ
  // 2026/12/03 変更: 登場の型が電波人間の最初のボス(おばけホール)に寄っていたため、踏みつぶしをやめて「ろうそくの炎とクリーム」の一幕に作り替えた
  stage1BossIntro: [
    'ボスの間に たどりつくと、ひときわ大きなケーキが 目に入った。',
    { name: 'あなた', text: 'わーーーーい！ 巨大なケーキだ！' },
    '（あなたは 迷わず ケーキへと 走りだした）',
    '（かぶりつこうとした その瞬間、ケーキの ろうそくが ぼっ！と 燃え上がった）',
    { name: 'バースデーケーキ王', text: '誰だ、余の眠りを妨げる奴はー！' },
    '（ケーキが むくっと 起き上がり、クリームが あなたの顔に 飛び散った）',
    { name: 'あなた', text: 'わぷっ！ ……あ、あまーい！' },
    { name: 'タケオ', voice: 'takeo_097', text: 'おい！！ 大丈夫か！？ ……って、顔中 クリームまみれじゃねぇか！' },
    { name: 'バースデーケーキ王', text: 'フフフッ♪ 余をただのお菓子だと思って近づいたな？ 甘いのは味だけじゃない、お前たちの考えだー！' },
    { name: 'あなた', text: 'つ、つい かぶりつきそうに……。だって すっごくおいしそうで……！' },
    // 2026/12/05 追加(会話選択肢パイロット③): 王への返事を3トーンで選ぶ。戦闘の流れは変えない。
    {
      choiceTitle: 'バースデーケーキ王への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: 'ごちそうは もらっていくよ！', tone: 'serious', lines: [
          { name: 'あなた', text: 'ごちそうは もらっていくよ！ みんなで食べる分も、ちゃんと分けてね！' },
          { name: 'バースデーケーキ王', text: 'フン、勇ましいことじゃ。ならば全力で かかってくるがよい！' },
        ]},
        { label: '船の食料を 分けてください', tone: 'normal', lines: [
          { name: 'あなた', text: '船に乗せる食料を 分けてください。お願いします！' },
          { name: 'バースデーケーキ王', text: '礼儀正しい客は歓迎するぞ。ただし、ごちそうは力ずくで守るのが余の役目！' },
        ]},
        { label: '……いただきます！', tone: 'funny', lines: [
          { name: 'あなた', text: '……いただきます！' },
          { name: 'バースデーケーキ王', text: 'な、なんじゃと！？ 余を食べる気か！ 無礼者がーっ！' },
        ]},
      ],
    },
    { name: 'タケオ', voice: 'takeo_098', text: '気をつけろ！ あいつをやっつけて、船に乗せる ごちそうを 手に入れるぞ！' },
  ],
  stage1BossVictory: [
    { name: 'バースデーケーキ王', text: '……くっ。まさか この余が……' },
    { name: 'バースデーケーキ王', text: '仕方ない……余の負けだ……甘いものを持っていくがよい' },
    'バースデーケーキ王は それ以上語らず、静かに座りこんだ。',
    'こうして、船に乗せる食料と、ボスからの手がかりを手に入れ、あなたたちは 島へ戻った。',
    { name: 'あなた', text: 'ふぅ〜！ 無事に島に戻ってきたね！ 船に食料もたくさん積めたぞ〜！' },
    { name: 'タケオ', voice: 'takeo_099', text: 'おう！ あのデカいケーキも食えたし、宝箱もゲットできたし、大成功だったな！' },
    { name: 'あなた', text: 'タケオさん、一緒についてきてくれてありがとう！ すっごく心強かったよ！' },
    { name: 'タケオ', voice: 'takeo_100', text: 'ヘヘッ、礼には及ばねぇよ。ガッツもあるし、戦い方も バッチリ覚えたみたいだな。' },
    { name: 'タケオ', voice: 'takeo_101', text: '……よし！ これだけの腕前があれば、あとは お前ひとりで 大丈夫だな。' },
    { name: 'あなた', text: 'ええっ！？ タケオさんは 一緒に行かないの！？' },
    { name: 'タケオ', voice: 'takeo_102', text: '俺は この島が 気楽で気に入ってんだよ。それに、世界を見るのは お前自身の 冒険だろ？ 気をつけて行ってこいよ！' },
    { name: 'あなた', text: 'タケオさん……うん！ 頑張るよ！ 本当にありがとう！' },
  ],

  stage2BossIntro: [
    '奥の広間には、香ばしく焼けたジンジャーブレッドの兵隊たちと、その中央に立つ将軍の姿があった。羊羹将軍は門番として、脇で静かに控えている。',
    { name: 'ジンジャーブレッド将軍', text: 'ふむ……そなたが うわさの旅人か。' },
    { name: 'あなた', text: 'うわさ？ もう知られてるの？' },
    { name: 'ジンジャーブレッド将軍', text: '風の噂でな。ケーキのしまの主を たおしたとか。' },
    { name: 'ジンジャーブレッド将軍', text: 'わがしのしまは、ジンジャーの辛みで守られておる。退くわけには いかぬ。' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'ジンジャーブレッド将軍への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '島の食べ物を守るため、退けません！', tone: 'serious', lines: [
          { name: 'あなた', text: '島の食べ物を守るため、退けません！' },
          { name: 'ジンジャーブレッド将軍', text: 'ほう、覚悟の言葉……ならば武士の礼で迎え撃とう。' },
        ]},
        { label: '食料を分けてください', tone: 'normal', lines: [
          { name: 'あなた', text: '船に乗せる食料を 分けてください。お願いします。' },
          { name: 'ジンジャーブレッド将軍', text: '礼を尽くす者には、礼で応える。だが、易々とは渡せぬ。' },
        ]},
        { label: 'ジンジャーブレッド、一切れだけ味見させて？', tone: 'funny', lines: [
          { name: 'あなた', text: 'ジンジャーブレッド、一切れだけ味見させて？' },
          { name: 'ジンジャーブレッド将軍', text: 'な、何を言うか！ 将軍は味見の品ではない！' },
        ]},
      ],
    },
  ],
  // 2026/08/14 追加: ステージ2 森1階に入った直後。タケオがもういないことに、ふとしたはずみで気づく一幕。
  stage2FloorOneMood: [
    { name: 'あなた', text: 'ふぅ〜 ちょっとは慣れてきたかな……？' },
    { name: 'あなた', text: '……タケオさんの分の食料ももっていこっと♪' },
    { name: 'あなた', text: 'よし……ひとりでも、ちゃんとやっていくぞ。' },
  ],
  // 2026/08/14 追加: ステージ2 森2階に入った直後。羊羹将軍配下の「もち兵隊」に足止めされる一幕。
  // 2026/12/07 変更(ユーザー指示): 2階に入ると もち兵隊が突進してくる強制戦闘イベントになった。
  // 会話の最後は「間を進んだ」ではなく、突進の合図に変える(maze-stage2.ts の突進イベントから再生)。
  stage2FloorTwoMood: [
    '行く手に、四角い体を直立させた「もち兵隊」が並んでいる。',
    { name: 'もち兵隊', text: 'そこ止まれー！ 将軍のお許しなくば、この先は通行禁止であーる！' },
    { name: 'あなた', text: 'でも、通してもらわないと……' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'もち兵隊への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '将軍に会わせてください！', tone: 'serious', lines: [
          { name: 'あなた', text: '将軍に会わせてください！' },
          { name: 'もち兵隊', text: '会わせるわけにはいかんのであーる！ 突進であーる！' },
        ]},
        { label: '通してください', tone: 'normal', lines: [
          { name: 'あなた', text: '通してください。お願いします。' },
          { name: 'もち兵隊', text: '礼儀は認めるが、通すわけにはいかんのであーる！' },
        ]},
        { label: 'もち、おいしそう', tone: 'funny', lines: [
          { name: 'あなた', text: 'もち、おいしそう。' },
          { name: 'もち兵隊', text: 'な、なにを言うのであーる！ われわれは兵隊であーる！' },
        ]},
      ],
    },
    { name: 'もち兵隊', text: '問答無用！ もち兵隊、突進であーる！' },
    'もち兵隊たちが いっせいに こちらへ 突進してきた！',
  ],

  stage2BossVictory: [
    { name: 'ジンジャーブレッド将軍', text: '見事……さくっと、割れた……' },
    { name: 'ジンジャーブレッド将軍', text: 'ほれ、食料だ' },
    { name: 'あなた', text: 'ありがとう、ジンジャーブレッド将軍！' },
    { name: 'ジンジャーブレッド将軍', text: '……この先の冒険を続ける君にアドバイスだ。カニには気をつけたまえ。' },
    'ジンジャーブレッド将軍の言葉に、あなたは静かに うなずいた。',
  ],

  stage4BossIntro: [
    { name: 'タケオ', voice: 'takeo_105', text: 'カニ軍団の 気配がする……ここは オレも 一緒に戦うよ。' },
    { name: 'あなた', text: 'タケオが 一緒だと 心強いよ！' },
    { name: 'ケガ二マン', text: 'ほう……島の案内人まで 連れてくるとはな。' },
    { name: 'ケガ二マン', text: 'だが 誰が来ようと、この波打ちぎわは 通さぬ！' },
    'ケガ二マンが 巨大なハサミを 打ち鳴らし、身構えた。',
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'ケガ二マンへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '食べ物を独り占めするのはやめて！', tone: 'serious', lines: [
          { name: 'あなた', text: '食べ物を独り占めするのはやめて！' },
          { name: 'ケガ二マン', text: '威勢がいいな、ガキ！ ハサミで黙らせてやる！' },
        ]},
        { label: '通してください', tone: 'normal', lines: [
          { name: 'あなた', text: '通してください。船の食料が必要です。' },
          { name: 'ケガ二マン', text: '通すわけねえだろ！ ここはカニ軍団の縄張りだ！' },
        ]},
        { label: 'ハサミ、大きくて強そう！', tone: 'funny', lines: [
          { name: 'あなた', text: 'ハサミ、大きくて強そう！' },
          { name: 'ケガ二マン', text: 'へっ、褒めりゃ通れると思ったか！ ……悪くはねえがな！' },
        ]},
      ],
    },
  ],
  stage4BossVictory: [
    { name: 'ケガ二マン', text: 'ば、ばかな……この オレが……' },
    { name: 'ケガ二マン', text: 'カニロードさま……おれは、命令を……' },
    'ケガ二マンの体が、黒いしぶきとなって ゆっくり崩れていく。',
    'しぶきの一部は消えず、波音の中で しばらく その場に漂っていた。',
    { name: 'タケオ', voice: 'takeo_106', text: '……なんだ、あれ。こっちへ 来るぞ……！' },
    '黒いしぶきが、タケオの足もとから じわりと のぼっていく。',
    { name: 'あなた', text: 'タケオ、大丈夫！？' },
    { name: 'タケオ', voice: 'takeo_107', text: 'う、動けない……体が、勝手に……！' },
    'タケオの声が、ほんの一瞬だけ 別の誰かの声と重なった。',
    { name: 'あなた', text: 'タケオ！ 声が聞こえる！？' },
    '返事はない。波の音だけが、長く ふたりの間を流れた。',
    'やがて黒いしぶきは、何事もなかったように タケオの体へ消えていった。',
    { name: 'タケオ', voice: 'takeo_108', text: '……あれ？ おれ、いま……' },
    { name: 'あなた', text: '黒いものに つかまってたんだ。覚えてないの？' },
    { name: 'タケオ', voice: 'takeo_109', text: '……いや、何も。心配かけて すまない。' },
    'タケオは笑った。けれど、その目は一度だけ 深い海のほうを見ていた。',
  ],

  // ステージ4の海へ入る前に、カニ軍団が食料を集めている理由を短く示す。
  stage4Intro: [
    { name: 'あなた', text: 'この島の海、あちこちに 食料の箱が 流されてる……。' },
    { name: 'タケオ', voice: 'takeo_103', text: 'カニ軍団が 近くの島から 食べ物を取り上げてるらしい。カニロードの城へ 運んでるんだと。' },
    { name: 'あなた', text: '食べ物を独り占めしてるなら、止めないと！' },
    { name: 'タケオ', voice: 'takeo_104', text: 'おう。ただし、相手は荒波とカニだ。おれも一緒に行くぞ。' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'タケオへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '一緒に戦おう、タケオ！', tone: 'serious', lines: [
          { name: 'あなた', text: '一緒に戦おう、タケオ！' },
          { name: 'タケオ', voice: 'takeo_160', text: 'おう！ 背中は任せろ。荒波もカニも、蹴散らしてやるぜ！' },
        ]},
        { label: 'よろしくね、タケオ', tone: 'normal', lines: [
          { name: 'あなた', text: 'よろしくね、タケオ。' },
          { name: 'タケオ', voice: 'takeo_161', text: 'おう。無理だけはすんなよ。' },
        ]},
        { label: 'カニ、おいしそうだね', tone: 'funny', lines: [
          { name: 'あなた', text: 'カニ、おいしそうだね。' },
          { name: 'タケオ', voice: 'takeo_162', text: 'はっはっは！ 倒してから言えってんだ。……まあ、うまそうなのは認めるけどな。' },
        ]},
      ],
    },
  ],

  stage5BossIntro: [
    '澄みきった水の底に足を踏み入れると、大きなイカの影が ゆらりと揺らめいた。海の精霊は試練の見届け役として、水の向こうで静かに見守っている。',
    { name: 'ぷかぷかいか', text: 'よく ここまで たどり着いたな。' },
    { name: 'あなた', text: 'えっと……？' },
    { name: 'あなた', text: '桜餅に 言われて 来ました。もっと 強くなりたくて……' },
    { name: 'ぷかぷかいか', text: 'ほう？ 彼女に言われてか……まぁいいだろう。ただし、力は 与えるものじゃない。' },
    { name: 'ぷかぷかいか', text: '自分で つかみとるものだ。さあ、ぷかぷか 浮いてるだけじゃないところ、見せてみせよ。' },
    'ぷかぷかいかの足が、ゆっくりと うずを巻きはじめた。',
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'ぷかぷかいかへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '本気でいきます！', tone: 'serious', lines: [
          { name: 'あなた', text: '本気でいきます！' },
          { name: 'ぷかぷかいか', text: 'いい返事だ。その本気、見せてみせよ。' },
        ]},
        { label: '力を試させてください', tone: 'normal', lines: [
          { name: 'あなた', text: '力を試させてください。お願いします。' },
          { name: 'ぷかぷかいか', text: 'うん、素直だな。じゃあ、始めようか。' },
        ]},
        { label: '足、たくさんあるね……', tone: 'funny', lines: [
          { name: 'あなた', text: '足、たくさんあるね……。' },
          { name: 'ぷかぷかいか', text: 'ふふ。足の数だけ、試練も増えるぞ。' },
        ]},
      ],
    },
  ],
  // 2026/09/14 修正: 「①幻の演出→②応援ビジョン→③カニロードの名前→④しずく→⑤フォーク」と
  // 短い行数に5つの話題が詰め込まれていて「話の流れが分からない」との指摘を受けて整理。
  // ・誰の幻だったか(4人の名前)を明記し、応援ビジョンの意味を地の文で直接説明する
  // ・「カニロード」はステージ4で既に名前が出ている相手なので、初出しではなく
  //   「この先に待っている、と確認する」形に言い換えて唐突感を減らす
  // ・2つの贈り物(しずく/フォーク)は、間に地の文の一拍を置いてから渡すことで
  //   「畳みかけ」で読みづらくなるのを防ぐ
  stage5BossVictory: [
    { name: 'ぷかぷかいか', text: 'ふふ……なかなか やるじゃないか。' },
    { name: 'ぷかぷかいか', text: 'その ひたむきさ、たしかに 見せてもらったぞ。' },
    'ぷかぷかいかは そう言うと、静かに うなずいた。',
    { name: 'あなた', text: 'ありがとう、ぷかぷかいか。……この先には、カニロードが 待ってるんですよね。' },
    { name: 'ぷかぷかいか', text: 'すぐには難しいだろう。だから、力の助けを授けよう。' },
    { name: 'ぷかぷかいか', text: 'これを 持っていきなさい。' },
    '魔法のフォークを受け取った。',
    // 2026/09/11 追加: 「魔法のフォーク」とどめミニゲームの入手経路。
    { name: 'ぷかぷかいか', text: 'この ふしぎな フォーク。ここぞという 決めどころで、その力を借りて とどめを刺せるはずだ。' },
    { name: 'あなた', text: 'ありがとうございます。大事に 使わせてもらいます。' },
    'ぷかぷかいかは 静かに 深い水の底へ 沈んでいった。',
  ],

  stage5Intro: [
    { name: 'あなた', text: 'タケオを 助けるためにも……もっと 強くならないと。' },
    { name: '海の精霊', text: 'ここは、海の大精霊へ続く試練の入り口。力を望むなら、自分の足でつかみなさい。' },
    { name: 'あなた', text: 'わかった。タケオも、島のみんなも守れる力がほしい！' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: '海の精霊への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '必ず力をつかみます！', tone: 'serious', lines: [
          { name: 'あなた', text: '必ず力をつかみます！' },
          { name: '海の精霊', text: 'ふふ、その意気だね。試練の入り口で、待っているよ。' },
        ]},
        { label: '分かりました', tone: 'normal', lines: [
          { name: 'あなた', text: '分かりました。自分の足で進みます。' },
          { name: '海の精霊', text: 'うん。焦らず、一歩ずつね。' },
        ]},
        { label: '泳ぎ、得意じゃないけど……', tone: 'funny', lines: [
          { name: 'あなた', text: '泳ぎ、得意じゃないけど……。' },
          { name: '海の精霊', text: '大丈夫。ここは泳ぎの試練じゃないからね。' },
        ]},
      ],
    },
  ],

  /**
   * ステージ5クリア後、島に戻ってきた時に一度だけ再生される演出 (2026/09/13 追加)。
   * 「タケオ不在のまま桜餅が案内役をしているのに、そのことに触れないまま
   * 話が進むのが唐突」との指摘を受けて追加。takeoCurseAftermathで仄めかしただけだった
   * 「あんない役の交代」を、ここではっきりセリフで確定させる。
   * ステージ6(次のステージ)が解放済み = ステージ5クリア済みの目印として使う。
   */
  stage5SweetPotatoGuideStart: [
    'しまに もどると、港で 桜餅が まっていた。',
    { name: '桜餅', text: '……おかえり。海の精霊の ちから、うけとれたみたいだね。' },
    { name: 'あなた', text: 'うん。……でも、タケオは まだ 見つからない。' },
    { name: '桜餅', expression: 'sad', text: 'そう……。あせらなくて いいよ。' },
    { name: '桜餅', text: 'タケオが もどってくるまでの あいだ、わたしが かわりに あんないする。' },
    { name: 'あなた', text: 'あなたが……？' },
    { name: '桜餅', text: 'うん。お店番より 得意ってわけじゃ ないけど……ひとりで 行かせるよりは、いいでしょ♪' },
    { name: '桜餅', text: 'つぎの しまも用心して 進んでね……' },
    { name: 'あなた', text: 'ありがとう、桜餅。' },
  ],

  /**
   * ステージ4クリア後、島でタケオが姿を消し、海の深淵の気配に圧倒される
   * 一連の演出 (2026/07/28 追加、2026/09/14 再編: 展開の唐突さを解消し丁寧な心理描写と動機付けを追加)。
   * showDialogueOnce('seenTakeoCurseAftermath', STORY.takeoCurseAftermath, ...) から呼ぶ。
   */
  takeoCurseAftermath: [
    'カニ軍団のしまを攻略し、しまへ 戻ってきた。',
    'だが、迎えに出てきたタケオのようすは、いつもと明らかに違っていた。',
    '胸元を強くおさえ、息を荒げながら、遠くの海をじっと見つめている。',
    { name: 'あなた', text: 'タケオ……？ だいじょうぶ？ どこかケガでもしたの？' },
    { name: 'タケオ', voice: 'takeo_110', text: 'ただ……カニ軍団のしまを越えたあたりから、胸の奥が 妙に疼きやがるんだ。' },
    { name: 'タケオ', voice: 'takeo_111', text: '……すまねぇ。ちょっと ひとりで 海を見てくる。心配すんな。' },
    'そう言い残すと、タケオは 呼びとめる声にも耳を貸さず、足早に 港の船へと向かってしまった。',
    '残されたのは、静まりかえった 島の中央広場だけだった。',
    { name: '桜餅', expression: 'surprised', text: '……どうしたの……？' },
    { name: 'あなた', text: '桜餅……！ タケオのことが心配なの……' },
    { name: '桜餅', text: '大丈夫！彼はこれでも漁師だったのよ。並大抵のことは問題ないと思うよ。' },
    { name: 'あなた', text: 'でも……やっぱり心配だ……' },
    { name: '桜餅', text: 'うーん……それじゃ……' },
    { name: '桜餅', text: 'この先の海に眠る「海の精霊」のしまへ 行ってみて。' },
    { name: 'あなた', text: '海の精霊？' },
    { name: '桜餅', text: '海の精霊の試練を受けることができる場所なの♪' },
    { name: '桜餅', text: '試練を乗り越えると見違えるほど強くなるなんて噂もね……' },
    { name: 'あなた', text: '海の精霊……！ わかった、すぐに行ってみる！' },
    { name: '桜餅', text: 'うん。タケオが 戻るまでは、わたしが お店の合間に 島を案内してあげるから。気をつけてね！' },
  ],

  // 2026/08/15 追加: ステージ6クリア(=ステージ7解放)直後、桜餅が一言だけ
  // 顔を出して次の島の注意点を予告する。「次は釣り竿がないとクリアできない」ことを
  // ネタバレしすぎない範囲でそれとなく伝える演出。
  // 2026/08/16 追加: ステージ6(魚介のしま) 1階、釣りゲートに気づく直前の一幕。
  stage6FloorOneMood: [
    { name: 'あなた', text: 'お、潮の香り！ さすが 魚介のしまって感じだ。' },
    '潮は90秒で満ち引きする。干潮で小部屋の道が開き、満潮で橋が使えるらしい。',
    { name: 'あなた', text: 'この先……あれ？ なんだか水路が 大きな網で ふさがれてるぞ。' },
    '網の向こうには、キラキラした魚の影が いくつも見える。',
    { name: 'あなた', text: 'なるほど……ここは 魚を釣らないと、先に進めないみたいだ。' },
    'えさ箱を確認すると、まだ 十分な量が残っていた。',
    { name: 'あなた', text: 'よし、つりざお、忘れずに持ってきてよかった！ さっそく やってみよう。' },
    { name: 'あなた', text: '釣りのコツは、タケオに 教わったんだ。……今ごろ どこにいるんだろう。無事だといいけど。' },
  ],
  // 2026/08/16 追加: ステージ6 2階、うに大王の気配を感じる一幕。
  stage6FloorTwoMood: [
    { name: 'あなた', text: 'ふぅ、なんとか 1かいは 突破できたぞ。……水が だんだん 深くなってきたな。' },
    '奥のほうから、低いうなり声のようなものが 響いてくる。',
    { name: 'あなた', text: 'うに大王……港のおかみさんが 言ってた、とにかく硬いってやつか。' },
    { name: 'あなた', text: '気を引きしめて、行こう。' },
  ],

  stage6BossIntro: [
    '広い水底のホールの中央に、無数の触手を持つ 巨大なクラーケンの姿があった。うに大王は門番として、殻を閉じて脇に控えている。',
    { name: 'クラーケン大王', text: 'ほう……このワシの間まで 迷いこんできたか、小さき客人よ。' },
    { name: 'あなた', text: 'クラーケン大王……船に積む食料を わけてほしくて 来たんだ。' },
    { name: 'クラーケン大王', text: 'フン。噂は 聞いておる。だが他は許してもわしは許さん！！！' },
    { name: 'クラーケン大王', text: '……この触手を 振りほどけるだけの覚悟が、お前にあるか？' },
    { name: 'あなた', text: 'やってみないと わからないよ！' },
    'クラーケン大王が 触手をうねらせ、ゆっくりと 身構えた。',
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'クラーケン大王への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '触手を振りほどく覚悟はあります！', tone: 'serious', lines: [
          { name: 'あなた', text: '触手を振りほどく覚悟はあります！' },
          { name: 'クラーケン大王', text: 'ほう……言葉だけじゃねえことを、見せてみろ！' },
        ]},
        { label: '食料を分けてください', tone: 'normal', lines: [
          { name: 'あなた', text: '食料を 分けてください。' },
          { name: 'クラーケン大王', text: '分け合うのは勝ってからだ！ まずはこの触手を振りほどいてみろ！' },
        ]},
        { label: '触手、すごく長そうですね', tone: 'funny', lines: [
          { name: 'あなた', text: '触手、すごく長そうですね。' },
          { name: 'クラーケン大王', text: '当たり前だ！ わしの触手は伊達じゃねえ！' },
        ]},
      ],
    },
  ],

  // 2026/08/16 修正: 従来は桜餅の一言カメオのみだったが、
  // その前に本来あるべき うに大王本人の決着会話を追加した。
  stage6BossVictory: [
    { name: 'クラーケン大王', text: '……ば、ばかな。この 触手が……振りほどかれるとはな。' },
    { name: 'クラーケン大王', text: 'フフ……見事だ。海の幸、しっかり持っていくといい。' },
    '大きな触手が ゆっくりとほどけ、奥から たっぷりの海の幸が あふれ出た。',
    'こうして、船に乗せる食料を また ひとつ 手に入れた。',
    { name: '桜餅', text: '……お疲れさま。クラーケン大王、ちゃんと 倒したみたいだね。' },
    { name: 'あなた', text: 'うん、なんとか。……タケオ、まだ 帰ってこないね。' },
    { name: '桜餅', text: 'そうだね。……ちょっと心配かも……' },
    { name: '桜餅', text: '次の島も気をつけて。' },
  ],


  // 2026/08/16 追加: ステージ7(焼肉のしま) 1階、熱気に面食らう一幕。
  stage7FloorOneMood: [
    { name: 'あなた', text: 'うわ、あつっ……！ なんだこの熱気……' },
    '肌が じりじりと 焼けるように熱い。',
    { name: 'あなた', text: '早く進まないと、荷物が傷んじゃうかも。' },
    'かばんの中の食材が、心なしか もう しんなりし始めている気がする。',
    { name: 'あなた', text: 'よし、なるべく寄り道せずに、まっすぐ 奥を目指そう！' },
  ],
  // 2026/08/16 追加: ステージ7 2階、溶岩ステーキ王の匂いに気づく一幕。
  stage7FloorTwoMood: [
    { name: 'あなた', text: 'これが……ブリトーファイターの匂い、なのかな。おなかが 鳴りそうだ。' },
    '地面がうっすらと熱を持ち、靴の裏が じわりと 温かい。',
    { name: 'あなた', text: 'それにしても……たまらなく お腹が すいてきたな。' },
    { name: 'あなた', text: '……タケオがいたら、目を 輝かせそうな匂いだ。早く 見つけて、一緒に 食べたいな。' },
    { name: 'あなた', text: '……気を引きしめて、いこう。長居は禁物だって言われてたし。' },
  ],

  stage7BossIntro: [
    '溶岩の照り返しがまばゆい、焼き場のようなホールの奥に、湯気を上げる 巨大なブリトーのファイターがいた。溶岩ステーキ王は中ボスとして、焼き場の脇で控えている。',
    { name: 'ブリトーファイター', text: 'バモス！ よく来たな、挑戦者！' },
    { name: 'あなた', text: 'わわ！すごい熱気だ……！' },
    { name: 'ブリトーファイター', text: 'なんだお前？ ちっこいな。' },
    { name: 'ブリトーファイター', text: '極上の一品であるこのブリトーファイターに、何の用だ？' },
    { name: 'ブリトーファイター', text: 'む……？ お前の顔、うまそうな匂いだな。' },
    { name: 'あなた', text: 'た、食べ物じゃ ないよ！？' },
    { name: 'ブリトーファイター', text: 'ふはは、冗談だ。……いや、半分は 本気だ。' },
    { name: 'ブリトーファイター', text: 'きめた！ 勝負だ、リングに上がれ！' },
    { name: 'あなた', text: 'こっちだって負けないぞ！' },
    'ブリトーファイターの体から、ゆらりと 陽炎のような熱気が 立ちのぼった。',
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'ブリトーファイターへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '負けないぞ！', tone: 'serious', lines: [
          { name: 'あなた', text: '負けないぞ！' },
          { name: 'ブリトーファイター', text: 'がはは！ いい目だ！ 辛さ全開でいくぞ！' },
        ]},
        { label: '食料を分けてください', tone: 'normal', lines: [
          { name: 'あなた', text: '食料を 分けてください。' },
          { name: 'ブリトーファイター', text: '分ける？ まずは俺を倒してから言え！' },
        ]},
        { label: 'いい匂い……お腹すいた', tone: 'funny', lines: [
          { name: 'あなた', text: 'いい匂い……お腹すいた。' },
          { name: 'ブリトーファイター', text: 'なにっ！？ 俺を食う気か！ ……まあ、うまそうなのは認める！' },
        ]},
      ],
    },
  ],
  stage7BossVictory: [
    { name: 'ブリトーファイター', text: '……ぐ、うう。この わしが……焼き負けるとは……。' },
    'ブリトーファイターの体から、香ばしい湯気とともに 具材の香りがあふれ出す。',
    { name: 'あなた', text: 'ふう……あっつい。でも、すっごく いい匂い……！' },
    { name: 'ブリトーファイター', text: 'そんなぁぁぁぁ！' },
    { name: 'あなた', text: '……。' },
    { name: 'あなた', text: 'いただきます……' },
    'こうして、船に乗せる食料を また ひとつ 手に入れた。',
    'あなたは 火照った体を冷ますように、涼しい風の吹く出口へと 急いだ。',
    { name: '桜餅', text: '……お疲れさま！ ブリトーファイター、倒したんだね。' },
    { name: 'あなた', text: 'うん。……ねえ、桜餅。タケオのこと、なにか 聞いてない？' },
    { name: '桜餅', text: 'ううん、こっちには まだ 何も。……でも、ムキムキマンが 気にかけてくれてるから、大丈夫だよ。' },
    { name: 'あなた', text: 'ムキムキマン……？' },
    { name: '桜餅', text: 'あ！そういえば紹介してなかったね！あなたが食料を運んでくれたおかげで島に新しくお店ができたの！' },
    { name: '桜餅', text: '「食材合成屋」っていうお店だよ。ムキムキマンが お店番をしてるの。' },
    { name: '桜餅', text: '食べ物を 2体かけあわせると、あたらしい 食べ物が うまれるの。ちょっと おもしろいでしょ？' },
    { name: '桜餅', text: '空いている時間に 寄ってみてね！' },
  ],

  // 2026/08/16 追加: ステージ8(パン屋さんの島) 1階、のんびりした空気に触れる一幕。
  stage8FloorOneMood: [
    { name: 'あなた', text: 'わあ、焼きたてパンの匂い……！ ふわっとして、優しい香りだ。' },
    { name: 'あなた', text: 'なんだか、ここは今までの島より のんびりした感じがするな。' },
    { name: 'あなた', text: 'タケオにも、この匂いを かがせてあげたかったな……。今ごろ、どこで 何を してるんだろう。' },
    { name: 'あなた', text: 'よし、気をつけながら 進もう。' },
  ],
  // 2026/08/16 追加: ステージ8 2階、寝息に気づく一幕。
  stage8FloorTwoMood: [
    { name: 'あなた', text: '……あれ、なんだか スゥ……スゥ……って、寝息みたいな音が聞こえる。' },
    '通路の奥から、規則正しい大きな寝息が 響いてくる。',
    { name: 'あなた', text: 'パン屋のおじいさんが言ってた「まるパンファイター」……もしかして、待ってるのかな？' },
    { name: 'あなた', text: '……まぁ行ってみるか！' },
  ],

  stage8BossIntro: [
    '広間の中央、こんもりとした パンの山の上で、大きなまるパンのファイターが 腕組みをして待っていた。大あくびフランスパン将軍は脇で すやすやと眠っている。',
    { name: 'あなた', text: '（おっきい……！ でも、すごく やる気まんまんみたいだ）' },
    'あなたは そっと ファイターに近づいた。',
    { name: 'まるパンファイター', text: 'おう、来たな！ トレーニングの時間だ！' },
    { name: 'まるパンファイター', text: '……あれ？ お前、さっきまで見てた夢に 出てきた気が するんだが……気のせいか。' },
    { name: 'あなた', text: 'ゆ、夢……？ 夢に出てきたって……？' },
    { name: 'まるパンファイター', text: '近ごろ、妙な夢ばかり 見るんだ。海の底から、何か にじみ出てくるような……まあ、気のせいだろう。' },
    { name: 'あなた', text: 'あ、ええと、船に乗せる食料を 分けてほしくて……' },
    { name: 'まるパンファイター', text: '食料が欲しけりゃ、まず勝負だ！ 汗をかいてから食べるパンはうまいぞ！' },
    { name: 'あなた', text: 'わ、わかった！ パンも欲しいんだ！' },
    'まるパンファイターは 拳を打ち鳴らすと、ゆっくりと 身構えた。',
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'まるパンファイターへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '全力で勝負してください！', tone: 'serious', lines: [
          { name: 'あなた', text: '全力で勝負してください！' },
          { name: 'まるパンファイター', text: 'おう、いい目だ！ じゃあ、本気でいくぞ！' },
        ]},
        { label: 'パンを分けてください', tone: 'normal', lines: [
          { name: 'あなた', text: 'パンを 分けてください。' },
          { name: 'まるパンファイター', text: '勝ったらな！' },
        ]},
        { label: '一緒にトレーニングしてもいいですか？', tone: 'funny', lines: [
          { name: 'あなた', text: '一緒にトレーニングしてもいいですか？' },
          { name: 'まるパンファイター', text: 'いいぞ！ ……って、それじゃ勝負にならないじゃん……。' },
        ]},
      ],
    },
  ],
  stage8BossVictory: [
    { name: 'まるパンファイター', text: 'まいった、まいった。こりゃ、俺の負けだな。' },
    { name: 'あなた', text: 'ふぅ……！ なんとか勝てた……。' },
    { name: 'まるパンファイター', text: '……それより、お前さんも 例の話、聞いておるか？' },
    { name: 'あなた', text: '例の話？' },
    { name: 'まるパンファイター', text: 'うろ覚えだが……' },
    { name: 'まるパンファイター', text: '謎の漁師が 食べ物を占領しているという噂だ' },
    { name: 'あなた', text: '謎の漁師……？ もしかしてタケオのこと！？' },
    { name: 'まるパンファイター', text: '俺は知らぬ。それよりも、トレーニングの続きだ' },
    { name: 'あなた', text: '分かった……' },
    { name: 'まるパンファイター', text: 'そうそう……船に乗せられる分は全部 持っていくといい。……気をつけて行くんだぞ。' },
    { name: 'あなた', text: 'ありがとう、まるパンファイター……' },
    'ファイターは また拳を打ち鳴らすと、パンの山の前で トレーニングを再開した。',
    'こうして、船に乗せる食料を また ひとつ 手に入れた。',
    { name: 'ムキムキマン', text: 'おう、お疲れさま！ まるパンファイターにも 勝ったんだってな！' },
    { name: 'ムキムキマン', text: 'いい戦いっぷりだったんじゃないか？ 筋肉が うずくぜ！' },
    { name: 'ムキムキマン', text: 'ダイヤのお店のほうも、相変わらず 営業中だ！' },
    { name: 'ムキムキマン', text: 'それじゃ、また お店で待ってるぞ！' },
  ],

  // ステージ5〜9のボス会話は実装済み。ここでは主人公の口調を全ステージで揃える。
  // 2026/07/27 以降: ボスだけでなく { name: 'あなた', text: '…' } で主人公(ぼく口調)のセリフも挟むようにした。

  /**
   * 2026/08/16 全面改訂: これまでプレースホルダーだったカニロード戦の会話を、正式に書き足した。
   * 直前のアリーナ(setupStage9Arena(4))で タケオを倒し、少し正気を取り戻したタケオが
   * ゲスト参戦してくれている状態で(stage9-takeo-joinの直後)この会話が流れる想定。
   */
  stage9BossIntro: [
    '玉座の間の奥、深い海の底とつながっているかのような 暗い水底に、カニロードが 静かに待っていた。',
    { name: 'カニロード', text: '……ここまで 来たか、ちいさき者よ。' },
    { name: 'タケオ', voice: 'takeo_116', text: '……カニロード。おれを 操っていたのは、お前で 間違いないな。' },
    { name: 'カニロード', text: 'ふ……お前が 正気を取り戻すとはな。この城の主として、少々 誤算だった。' },
    { name: 'あなた', text: 'タケオを 元に戻して！' },
    { name: 'カニロード', text: '……わしは ただ、深い海の底から 命じられるまま 動いていただけよ。' },
    { name: 'あなた', text: '（……あれ、カニロードの 甲羅の上で、黒い虫みたいなのが うごめいてる……？）' },
    { name: 'カニロード', text: '食べ物を独占すれば島一帯を支配できるしな……カッカ' },
    { name: 'タケオ', voice: 'takeo_117', text: '……行くぞ。今度こそ、おれとあんたの決着をつける。' },
    { name: 'カニロード', text: 'カッカッカ。' },
    'カニロードが 巨大なハサミを構え、静かな水底に 波紋が広がった。',
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'カニロードへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '食べ物の独占はやめろ！', tone: 'serious', lines: [
          { name: 'あなた', text: '食べ物の独占はやめろ！' },
          { name: 'カニロード', text: 'カッカッカ！ 小僧が何を言う！' },
        ]},
        { label: '島の食べ物を返してください', tone: 'normal', lines: [
          { name: 'あなた', text: '島の食べ物を 返してください。' },
          { name: 'カニロード', text: '返す？ 力なき者に、返す理由はない。カッカ。' },
        ]},
        { label: '笑い方が独特だね', tone: 'funny', lines: [
          { name: 'あなた', text: '笑い方が独特だね。' },
          { name: 'カニロード', text: 'カッカッカ！ ……褒め言葉として受け取っておこう。' },
        ]},
      ],
    },
  ],

  /**
   * 2026/08/16 更新: カニロード撃破直後、その場(ボスの間)で流れる決着の会話。
   * タケオがゲスト参戦している前提のため、彼のリアクションも挟む。
   * ここではまだ「島に帰ってきた」演出はしない(それは島に戻ってから
   * checkStage9EndingEvent() 経由で改めて再生する、ポストクレジット方式のため)。
   */
  stage9BossVictory: [
    'カニロードの 巨大な体が、ぐらりと かたむく。',
    { name: 'カニロード', text: '……ば、ばかな……この わしが……ちっぽけな 旅人ひとりに……' },
    { name: 'カニロード', text: 'ぐ、う……深い 海の底で、ずっと ひとりで まもってきた この城が……' },
    'その言葉を最後に、カニロードの体から 力が抜けていった。',
    { name: 'タケオ', voice: 'takeo_118', text: '……終わった、のか。' },
    { name: 'あなた', text: 'タケオ……！ 一緒に戦ってくれて、ありがとう。頭のほうは、もう大丈夫？' },
    { name: 'タケオ', voice: 'takeo_119', text: '……だいぶ 楽になった。だが、まだ 完全には……戻りきれてない気がする。' },
    { name: 'タケオ', voice: 'takeo_120', text: 'すまん……もう少しだけ、島には戻れそうにない。おれのことは 気にせず、先に進んでくれ。' },
    { name: 'あなた', text: 'そんな……！ でも……わかった。絶対に、また会おうね。' },
    'タケオの姿は、そう言い残すと 静かに 波間へ とけるように 消えていった。',
    { name: 'あなた', text: '（……深いところから、なにかの声。まだ何かが 終わってない気がする）' },
    { name: 'あなた', text: 'とにかく……これで、島々の危機は ひとまず 遠ざかったはずだ。' },
    'あなたは 静かに息をつくと、城の外へ足を向けた。',
  ],

  // 2026/08/14 追加: ステージ3(フルーツパーラーのしま) 1階に入った直後の一幕。
  // 「あまみ/みなもと」の世界の謎ではなく、島の食べ物を探す旅の、軽い一幕を置く(2026/11/30: 主人公の記憶探しの設定は廃止)。
  stage3FloorOneMood: [
    { name: 'あなた', text: 'うわ、南国っぽいところだ！' },
    { name: 'あなた', text: '……とりあえず 船に積む食べ物を探そう！' },
  ],
  stage3FloorTwoMood: [
    { name: 'あなた', text: 'よし、先に進もう。' },
  ],

  stage3BossIntro: [
    '広間には見たこともないほど大きなフルーツの山が積まれ、その頂に鎮座する将軍の姿があった。',
    { name: 'ココナッツ大将軍', text: 'ほう……そなたが、ジンジャーブレッド将軍を下したという 旅人か。' },
    { name: 'あなた', text: 'うん。今度は この島の食べ物を、船に積ませてもらいに来たんだ。' },
    { name: 'ココナッツ大将軍', text: 'フルーツパーラーのしまの誇り、そう容易くは渡せぬ。……だが、良い覚悟をした目を しておるな。' },
    { name: 'ココナッツ大将軍', text: 'よかろう。その腕前、確かめさせてもらう。' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'ココナッツ大将軍への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: 'フルーツ島の食べ物を守ります！', tone: 'serious', lines: [
          { name: 'あなた', text: 'フルーツ島の食べ物を守ります！' },
          { name: 'ココナッツ大将軍', text: 'その目、嘘はないな。ならば全力で試そう。' },
        ]},
        { label: '船の食料を分けてください', tone: 'normal', lines: [
          { name: 'あなた', text: '船に乗せる食料を 分けてください。' },
          { name: 'ココナッツ大将軍', text: '頼み方としては上等だ。だが、試練は試練だ。' },
        ]},
        { label: 'ココナッツ、殻がかっこいいですね！', tone: 'funny', lines: [
          { name: 'あなた', text: 'ココナッツ、殻がかっこいいですね！' },
          { name: 'ココナッツ大将軍', text: 'ふ……ふむ。硬い殻は誇りだ。……褒めても手加減はせぬぞ。' },
        ]},
      ],
    },
  ],
  stage3BossVictory: [
    { name: 'ココナッツ大将軍', text: '……参った。ジンジャーブレッド将軍が下されたというのも、うなずける強さだ。' },
    { name: 'ココナッツ大将軍', text: 'フルーツてんこ盛りだ！' },
    { name: 'ココナッツ大将軍', text: '……ひとつ忠告しておこう。近ごろ、海の底から 妙な気配が にじみ出ておる。カニどもの騒ぎも、あれと 無関係では あるまい。' },
    { name: 'あなた', text: '海の底の気配……ジンジャーブレッド将軍も、カニに気をつけろって 言ってた。' },
    'あなたは フルーツをたっぷり積んだ船を見送った。',
    { name: 'あなた', text: 'よし、次の島に行こう。' },
  ],

  /**
   * 2026/08/16 追加: ステージ9クリア後、島に戻ってきてから再生する「本編エンディング」。
   * checkStage9EndingEvent() (island.js) から一度きりで呼ばれる。
   * ここで「島に帰ってきた、めでたしめでたし」まできっちり完走させ、
   * エンディングとしての重みを削がないようにする(ポストクレジットへの前振り)。
   */
  stage9HomecomingEnding: [
    'カニロードとの 長い戦いを終え、あなたは 静かな島へと 帰ってきた。',
    { name: 'あなた', text: 'ただいま……！ やっと 帰ってこれた。' },
    { name: '桜餅', text: '……おかえり。カニロード、たおしたんだね。噂は もう届いてるよ。' },
    { name: '桜餅', text: '島のみんなも、これで やっと 安心して眠れるって。' },
    { name: 'あなた', text: 'うん。……タケオのことは、まだ 気がかりだけど。' },
    { name: '桜餅', text: '……そうね。でも、いまは この勝利を 喜びましょう！' },
    '島じゅうの人たちが、あなたの帰りを 祝ってくれた。',
    '甘い匂いが、島いっぱいに 広がっていく。',
    { name: 'あなた', text: 'ふぅ……。長い旅だったな。……でも、これで一段落だ。' },
    'こうして、あなたの ぼうけんは── ひとまず、めでたし めでたし。',
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: '桜餅への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: 'タケオのことも、必ず何とかする', tone: 'serious', lines: [
          { name: 'あなた', text: 'タケオのことも、必ず何とかする。' },
          { name: '桜餅', text: '……うん。あなたなら、きっと。今日はまず、ゆっくり休んでね。' },
        ]},
        { label: 'ありがとう。ただいま', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう。ただいま。' },
          { name: '桜餅', text: 'おかえりなさい。温かいごはん、用意してあるわよ。' },
        ]},
        { label: 'お腹すいた……', tone: 'funny', lines: [
          { name: 'あなた', text: 'お腹すいた……。' },
          { name: '桜餅', text: 'ふふっ、相変わらずね。はい、とっておきのごはんよ。' },
        ]},
      ],
    },
  ],

  /**
   * 2026/08/16 追加: 上のエンディング完走後、少し間を置いてから再生する
   * ポストクレジット演出。潮が急に引き、地鳴りとともに浜辺に祭壇(ステージ10)が
   * 浮かび上がる場面。runStage9PostCredits() (island.js) から呼ばれ、
   * 開始と同時に triggerFieldRumble() / triggerScreenFlashGlobal() を鳴らす。
   */
  stage9PostCredits: [
    '祝いの声も落ち着き、島に 静かな夜が おとずれた頃。',
    'ふと、浜辺のほうから 潮の匂いが 強くなった気がした。',
    '── ザザ……ザザザ……ザァァァ……',
    '波が、まるで 何かに 吸いこまれるように、沖へ沖へと 急に引いていく。',
    'つづいて、足の裏に にぶい 地鳴りが つたわってきた。',
    { name: 'あなた', text: 'な、なんだ……！？ 地面が……。' },
    '引いた波の跡、あらわになった砂の上に── 見たこともない 古い祭壇が、ゆっくりと 姿を現した。',
    { name: 'あなた', text: '……あれは、いったい……。' },
    '祭壇の奥、暗がりの向こうから、かすかに 何かの気配が こちらを見ている気がした。',
    '旅の終わりだと 思っていたのに── どうやら、まだ 続きが あるらしい。',
  ],

  // ステージ11(？？？) — おにぎりロードの挑戦(サブストーリー)
  // カニロード撃破の噂を聞いたおにぎりロードが、力試しを申し込んでくる章。
  // 本当の黒幕は菌王ビブリオ大王のみ。その「仮の姿」が寄生虫で、タケオへの
  // 黒いしぶきやカニロードへの寄生は、仮の姿の菌王のしわざだった。
  // 正体はステージ17の最終決戦まで明かさない。
  stage11BossIntro: [
    '暗い回廊の奥から、香ばしい焼けた肉の匂いが ただよってきた。おにぎりロードは中ボスとして、回廊の脇で控えている。',
    { name: 'バーガーファイター', text: 'カニロードが 食べ物の独占をやめたと聞いた。ならば、俺が独占だな。' },
    { name: 'あなた', text: 'そんなことはさせない！' },
    { name: 'バーガーファイター', text: '負けても、恨みはしない。そしてもっと食べて俺自身が強くなる' },
    { name: 'バーガーファイター', text: 'いざ、いただきます……ではなく、勝負といこう！' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'バーガーファイターへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '島の食べ物を守る！', tone: 'serious', lines: [
          { name: 'あなた', text: '島の食べ物を守る！' },
          { name: 'バーガーファイター', text: '良い心意気だ。ならば真っ向から勝負しよう！' },
        ]},
        { label: 'バーガー、分けてください', tone: 'normal', lines: [
          { name: 'あなた', text: 'バーガー、分けてください。' },
          { name: 'バーガーファイター', text: '分け合うのは勝負の後だ。まずは腕試しだ！' },
        ]},
        { label: '具はなんですか？', tone: 'funny', lines: [
          { name: 'あなた', text: '具はなんですか？' },
          { name: 'バーガーファイター', text: 'ふふ……勝てば教えてやろう。具は秘密の楽しみだ。' },
        ]},
      ],
    },
  ],
  stage11BossVictory: [
    { name: 'バーガーファイター', text: '……見事だ。カニロードを越えた者の力、しかと味わった。' },
    { name: 'あなた', text: 'これで、もう島の食べ物を奪う人はいなくなるね。' },
    { name: 'バーガーファイター', text: '……ふむ。しかし、独占は嘘で、ただ単にお前と戦いたかっただけなんだがな' },
    { name: 'あなた', text: 'えっ！？ それならそうと先に言ってよ！' },
    { name: 'バーガーファイター', text: '……すまぬすまぬ、本気のお前と戦いたくてな' },
  ],

  /**
   * 2026/08/16 追加: ステージ12(不気味な森)の入り口で流れる、タケオとの再会シーン。
   * stage9BossVictory「絶対に、また会おうね」/「まだ完全には……戻りきれてない気がする」
   * の伏線をここで回収する。単なる「財布を落とした」という導入だけだと、これまでの
   * タケオの物語(操られる→自力で抗う→島を離れる)と繋がりが無かったため、
   * 「まだ抜けきらない何かの気配を辿ってきた」という、彼自身の続きの物語として書き直した。
   * 財布のくだりは、タケオらしい締まらないオチとして軽い笑いに残してある。
   */
  // 2026/08/17 追加: ステージ13「桜餅の記憶」。
  // 無口な店員として振る舞っていた彼女が、自分の過去と向き合い、初めて前に出て戦う章。
  stage13Intro: [
    { name: '桜餅', text: '……ここから先、私のふるさとなの……' },
    { name: 'あなた', text: '桜餅の ふるさと……？ どうして今まで 話してくれなかったの？' },
    { name: '桜餅', text: '実はね……私、ここから逃げるために商人になったの。' },
    { name: '桜餅', text: '私ね、あなたみたいに冒険してたの。でも甘さ勝負で負けちゃって……' },
    { name: 'あなた', text: 'ごめん……そうだったんだ……' },
    { name: '桜餅', text: 'いいの……！ でも私もそろそろ向き合わなくちゃ！' },
    { name: '桜餅', text: '……じゃあ、行きましょう！ あの甘い匂いの奥に！！' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: '桜餅への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '一緒にいこう。ひとりじゃないよ', tone: 'serious', lines: [
          { name: 'あなた', text: '一緒にいこう。ひとりじゃないよ。' },
          { name: '桜餅', text: '……ありがとう。あなたがいてくれると、心強いわ。' },
        ]},
        { label: 'うん、行こう', tone: 'normal', lines: [
          { name: 'あなた', text: 'うん、行こう。' },
          { name: '桜餅', text: '……うん。甘い匂いの奥まで、付き合ってね。' },
        ]},
        { label: '甘い匂い、もうしてるよ', tone: 'funny', lines: [
          { name: 'あなた', text: '甘い匂い、もうしてるよ。' },
          { name: '桜餅', text: 'ふふ……鼻がいいのね。……よし、行きましょう！' },
        ]},
      ],
    },
  ],
  stage13FloorIntro: [
    // 2026/12/13 変更(ステージ13刷新): 主役ギミック「焼きいもの香りの回廊」に合わせて案内を香りの筋へ。
    { name: '桜餅', text: 'たしか……焼きいもの香りの筋をたどれば、祭壇に着くはず。' },
    { name: '桜餅', text: '枝にそれる香りの先には、私の記憶のかけらが眠ってるかも。てきが出たら、私も戦う。ピンチのときは私も頼ってね♪' },
  ],
  // 2026/12/13 追加(ステージ13刷新): 枝の香りの先にある記憶のかけら3つ。
  // 集めると祭壇前の記憶の扉が開く(任意要素。数値・解放条件は変えない)。
  stage13MemoryFragment1: [
    '甘い香りの奥で、小さな光のかけらが揺れていた。',
    { name: '桜餅', text: 'あ……これ、屋台の提灯の明かり。夕方になると、焼きいもの香りで村中が集まってきたの。' },
    {
      choiceTitle: '記憶のかけらへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: 'その明かり、まだ覚えてるんだね', tone: 'serious', lines: [
          { name: 'あなた', text: 'その明かり、まだ覚えてるんだね。' },
          { name: '桜餅', expression: 'troubled', text: 'うん……忘れたつもりでも、香りが思い出させちゃうの。' },
        ]},
        { label: 'いい匂いだね', tone: 'normal', lines: [
          { name: 'あなた', text: 'いい匂いだね。' },
          { name: '桜餅', text: 'ふふ、でしょ？ 私の焼きいもは村一番だったんだから。' },
        ]},
        { label: 'おなかすいてきた', tone: 'funny', lines: [
          { name: 'あなた', text: 'おなかすいてきた。' },
          { name: '桜餅', text: 'もう、食いしん坊ね。……帰ったら焼いてあげる。' },
        ]},
      ],
    },
  ],
  stage13MemoryFragment2: [
    '香りの筋が、少しだけ苦い煙の匂いに変わった。',
    { name: '桜餅', text: '……甘さ勝負の日。モンブランに負けて、私、屋台の裏で泣いてたの。' },
    {
      choiceTitle: '記憶のかけらへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '負けた日も、大事な記憶だよ', tone: 'serious', lines: [
          { name: 'あなた', text: '負けた日も、大事な記憶だよ。' },
          { name: '桜餅', text: '……そうね。あの日があったから、今の私がいるの。' },
        ]},
        { label: 'そっか……', tone: 'normal', lines: [
          { name: 'あなた', text: 'そっか……。' },
          { name: '桜餅', text: 'うん。でも、もう逃げないって決めたの。' },
        ]},
        { label: '焼きいもは負けてないよ', tone: 'funny', lines: [
          { name: 'あなた', text: '焼きいもは負けてないよ。香りで勝ってる。' },
          { name: '桜餅', expression: 'shy', text: 'ふふ……ありがとう。鼻のいい味方ね。' },
        ]},
      ],
    },
  ],
  stage13MemoryFragment3: [
    '香りの筋の先で、光のかけらが静かに瞬いていた。',
    { name: '桜餅', text: '村を出る朝、屋台に置き手紙だけ残したの。……「また焼きに来ます」って。' },
    {
      choiceTitle: '記憶のかけらへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '約束、果たしに来たんだね', tone: 'serious', lines: [
          { name: 'あなた', text: '約束、果たしに来たんだね。' },
          { name: '桜餅', text: '……うん。やっと、帰ってこられた。' },
        ]},
        { label: '置き手紙、残してたんだ', tone: 'normal', lines: [
          { name: 'あなた', text: '置き手紙、残してたんだ。' },
          { name: '桜餅', text: 'うん。言えなかったことが、いっぱいあったの。' },
        ]},
        { label: 'また焼いてね', tone: 'funny', lines: [
          { name: 'あなた', text: 'また焼いてね。約束だよ。' },
          { name: '桜餅', text: 'ふふ、任せて。とびきり甘いのを焼くから。' },
        ]},
      ],
    },
  ],
  // 2026/12/13 追加(ステージ13刷新): かけら3つで開く祭壇前の記憶の扉の限定会話。
  stage13MemoryDoorOpen: [
    '記憶のかけらがそろい、祭壇前の扉があたたかな香りとともに開いた。',
    { name: '桜餅', expression: 'joy', text: '……思い出を、全部つれてこられた。ありがとう。' },
    { name: '桜餅', text: '扉の向こうの宝物は、私の「また焼きに来ます」の証。受け取ってね♪' },
  ],
  stage13Midpoint: [
    { name: '桜餅', text: '……それにしても最初のころと比べてあなたって本当に強くなったのね……' },
    { name: 'あなた', text: 'ありがとう……！ いっぱい食べたからかな。ふふっ' },
  ],
  // 2026/12/02 置き換え: 旧「黒蜜の記憶喰らい」→「ダークモンブラン」(桜餅の対抗馬・地雷系)。
  stage13BossIntro: [
    '夕焼け色の祭壇に、黒とピンクのクリームをまとった影が立っていた。',
    { name: 'ダークモンブラン', text: 'やっと来たのね、桜餅♪' },
    { name: '桜餅', text: '久しぶりね、モンブラン' },
    { name: 'ダークモンブラン', text: '甘さ勝負の続きよ。あたしの方が甘いって、今度こそ証明してあげるんだから！' },
    { name: '桜餅', text: 'ふふ……そうね。あなたがやられるってことね！' },
    { name: 'ダークモンブラン', text: 'ほぅ〜？口も達者になったのね〜 まぁいいわ、ここで終わりにしてあげる♪' },
    { name: 'あなた', text: '桜餅、一緒に倒そう！ みんなもついてるから！' },
    'ダークなクリームが渦を巻き、甘い香りを苦い煙へと変えていく。',
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'ダークモンブランへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '桜餅は渡さない！', tone: 'serious', lines: [
          { name: 'あなた', text: '桜餅は渡さない！' },
          { name: 'ダークモンブラン', text: 'あらあら、守るつもり？ ふふ、かわいい♪' },
        ]},
        { label: '話し合いで解決できませんか', tone: 'normal', lines: [
          { name: 'あなた', text: '話し合いで解決できませんか。' },
          { name: 'ダークモンブラン', text: '話し合い？ 甘いわね。あたしは甘いもの専門だけど♪' },
        ]},
        { label: 'モンブラン、おいしそう', tone: 'funny', lines: [
          { name: 'あなた', text: 'モンブラン、おいしそう。' },
          { name: 'ダークモンブラン', text: 'あら、褒め言葉？ ……でも食べちゃダメよ♪' },
        ]},
      ],
    },
  ],
  stage13BossVictory: [
    '黒いクリームがほどけ、祭壇にあたたかな光が戻ってくる。',
    { name: 'ダークモンブラン', text: '……うぅ……あたしの方が甘いはずなのに！！' },
    { name: '桜餅', text: 'あら？ ここに引きこもって甘さが落ちたんじゃない？' },
    { name: 'ダークモンブラン', text: '……むきーっ！！ チクショー！！！' },
    'ダークなクリームが消えた。',
    { name: 'あなた', text: '桜餅、すごく強かったよ！' },
    { name: '桜餅', text: '……うん。怖かった。でも、ひとりじゃなかったから、最後まで立っていられたの。ありがとう♪' },
    { name: '桜餅', text: 'もしよかったら……これからも、あなたたちの旅に同行させて。お店も大事だけど、私の居場所は、もうここだけじゃないから。' },
  ],
  // 2026/12/03 追加: ダークモンブラン加入後の小さな締めシーン。
  // ステージ13クリア(桜餅正式加入)後、ダークモンブランを仲間にした状態で
  // ステージ13の村に戻ると、一度だけ流れる(maze-stage13.ts の setupStage13 から呼ぶ)。
  // 「甘さ勝負」の決着を、勝ち負けではなく「これからも並んで立つ」形で締める。
  stage13DarkMontBlancReunion: [
    '── 記憶の島の村。夕焼けの中で、桜餅とダークモンブランが並んで立っていた。',
    { name: 'ダークモンブラン', text: 'ねえ、桜餅。……言っておくけど、甘さ勝負はまだ終わってないんだから。' },
    { name: 'ダークモンブラン', text: 'あたしが負けたんじゃないの。今日は、たまたま譲ってあげただけよ。' },
    { name: '桜餅', text: 'ふふ……うん、知ってる。でも、来てくれて、うれしいよ。' },
    { name: '桜餅', text: '私ね……ひとりじゃなかったから、最後まで立っていられたの。今度は、あなたも一緒だよ。' },
    { name: 'ダークモンブラン', text: '……っ。そういうこと言うの、ずるいんだから……！' },
    { name: 'ダークモンブラン', text: '……まあ、いいわ。あんたに勝つその日まで、そばで見張っててあげる♪' },
    '夕焼け色の空の下、2人の影が、並んで伸びていった。',
  ],

  // 2026/11/20 追加: 最終章(ステージ14〜16)。食中毒予防の流れ(冷やす→干す→加熱)に重ねた物語。
  stage14Intro: [
    { name: '雪国の村人', text: 'ひえひえの国へようこそ……と言いたいが、近ごろは寒すぎてな。' },
    { name: '雪国の村人', text: '「冷やしておけば安心よ」と、キーンとひめが食べ物をぜんぶ氷づけにして回っておる。' },
    { name: 'あなた', text: '冷やせば、食べ物は長持ちするけど……？' },
    { name: '雪国の村人', text: 'うむ。じゃが、みんな眠ったまま目を覚まさんのだ。奥の宮殿を見てきてくれんか。' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: '雪国の村人への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '宮殿を見てきます！', tone: 'serious', lines: [
          { name: 'あなた', text: '宮殿を見てきます！' },
          { name: '雪国の村人', text: 'おお……！ 頼もしい。どうか、みんなを目覚めさせてやってくれ。' },
        ]},
        { label: '分かりました', tone: 'normal', lines: [
          { name: 'あなた', text: '分かりました。様子を見てきます。' },
          { name: '雪国の村人', text: 'うむ、頼んだぞ。寒さには気をつけてな。' },
        ]},
        { label: '雪、冷たいですね', tone: 'funny', lines: [
          { name: 'あなた', text: '雪、冷たいですね。' },
          { name: '雪国の村人', text: 'はは。冷たいのは雪だけにしておきたいもんだな。' },
        ]},
      ],
    },
  ],
  stage14FloorIntro: [
    '足元がキンキンに冷えている。吐く息が白い。',
    { name: 'あなた', text: '冷たいものを一気に食べると、あたまがキーンと痛くなるんだよね……。' },
    // 2026/12/13 追加(ステージ14刷新): 冷蔵庫の温度帯と凍った床の説明
    'この回廊は、大きな冷蔵庫みたいだ。奥へ進むほど冷たくなって、仲間の鮮度が進みにくくなる。',
    '凍った床は滑って止まれないけれど、雪の岸で止まれるよ。かき氷の山の下には、宝箱が眠っているかも。',
  ],
  stage14BossIntro: [
    '氷の宮殿の玉座に、かき氷のドレスをまとった姫が座っていた。',
    { name: 'キーンとひめ', text: 'あら、いらっしゃい。冷やしておけば、食べ物は安心でしょう？' },
    { name: 'あなた', text: '冷やしても、菌は死なないって聞いたよ。増えにくくなるだけで……！' },
    { name: 'キーンとひめ', text: '……よく知っているのね。でも、眠らせておけば、誰も困らないわ。' },
    { name: 'キーンとひめ', text: 'むかし、この国の食べ物が、ひと晩でぜんぶ傷んでしまったことがあるの。' },
    { name: 'キーンとひめ', text: 'もう二度と、誰のお腹も こわさせたくなかった。だから、凍らせたのよ。' },
    '宮殿じゅうに、キーンと冷たい空気が張りつめる。',
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'キーンとひめへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '凍らせるだけじゃ、食べ物は救えません', tone: 'serious', lines: [
          { name: 'あなた', text: '凍らせるだけじゃ、食べ物は救えません。' },
          { name: 'キーンとひめ', text: '……そうね。でも、怖かったの。もう一度、あんな思いはしたくなくて。' },
        ]},
        { label: '冷やすのは大事です。でも、食べることも大事です', tone: 'normal', lines: [
          { name: 'あなた', text: '冷やすのは大事です。でも、食べることも大事です。' },
          { name: 'キーンとひめ', text: '……うん。その言葉、少しだけ、心に届いたわ。' },
        ]},
        { label: 'ここ、ちょっと寒いね', tone: 'funny', lines: [
          { name: 'あなた', text: 'ここ、ちょっと寒いね。' },
          { name: 'キーンとひめ', text: 'ふふ……ごめんなさい。わたしの心みたいに、冷えきってるの。' },
        ]},
      ],
    },
  ],
  stage14BossVictory: [
    '氷のドレスにひびが入り、宮殿にやわらかな光がさしこむ。',
    { name: 'キーンとひめ', text: 'キーン……あたまが痛いわ……。冷やすだけじゃ、足りなかったのね……。' },
    { name: 'キーンとひめ', text: '守りたかっただけなのに……みんなを、眠らせてしまっていたなんて。' },
    { name: 'キーンとひめ', text: 'この先の砂漠で、高野豆腐将軍が封印の門を守っているわ。あの方が目を覚ましてしまう前に……。' },
    { name: 'あなた', text: 'あの方……？ 誰のこと？' },
    { name: 'キーンとひめ', text: '……海の底の……菌の王……。目覚めたら、この島々は……。' },
    '姫は答えず、氷のかけらになって溶けていった。',
  ],
  stage15Intro: [
    { name: '砂漠の旅人', text: 'からからの砂漠へようこそ。水は大事に飲むんだぞ。' },
    { name: '砂漠の旅人', text: 'ここでは、食べ物はみんな干して保存する。水気がなければ、傷みにくいからな。' },
    { name: 'あなた', text: 'たしかに、干し柿もするめも、日持ちするもんね。' },
    { name: '砂漠の旅人', text: 'ただ、奥の門の将軍だけは別だ。何かを閉じこめるように、ずっと水を拒んでいる……。' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: '砂漠の旅人への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '門の将軍に話を聞いてきます！', tone: 'serious', lines: [
          { name: 'あなた', text: '門の将軍に話を聞いてきます！' },
          { name: '砂漠の旅人', text: 'おお、勇気があるな。水は大事に持っていくんだぞ。' },
        ]},
        { label: '分かりました', tone: 'normal', lines: [
          { name: 'あなた', text: '分かりました。気をつけて行きます。' },
          { name: '砂漠の旅人', text: 'うむ。干した食べ物は、日持ちするから持っていきな。' },
        ]},
        { label: '暑いですね……', tone: 'funny', lines: [
          { name: 'あなた', text: '暑いですね……。' },
          { name: '砂漠の旅人', text: 'はは。砂漠の暑さは、水のありがたさを教えてくれるのさ。' },
        ]},
      ],
    },
  ],
  stage15FloorIntro: [
    '乾いた風が砂を巻き上げている。ひとつ息をするだけで、のどがからからになる。',
    { name: 'あなた', text: '水がないと、菌は増えられない……だから干すんだね。' },
    // 2026/12/13 追加(ステージ15刷新): 干し場の主役ギミックの説明(選択肢なし)
    '迷宮全体が干し場だ。干し柿と干物の棚が並び、日陰の足場は湿って沈んでいる。',
    { name: 'あなた', text: '日よけを開けて日光を当てれば、足場が干いて浮き上がるんだね。' },
  ],
  stage15BossIntro: [
    '砂の門のまえに、かぼちゃの騎士が仁王立ちしていた。高野豆腐将軍は門番として、脇で静かに控えている。',
    { name: 'パンプキンナイト', text: 'ここは通さぬ。乾かせば、菌は増えぬ。それが、わしの守りじゃ！' },
    { name: 'あなた', text: '増えないだけで、いなくなったわけじゃないよね？' },
    { name: 'パンプキンナイト', text: '……水さえ与えなければ、永遠に眠り続けるはずだったのだ！' },
    { name: 'パンプキンナイト', text: 'かつて、この門の向こうから 黒い霧が這い出してきた。仲間はみな 傷んで……残ったのは、わしだけだ。' },
    { name: 'パンプキンナイト', text: 'だから水を断った。二度と、あの霧を ふやさぬために！' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'パンプキンナイトへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '水を止めるだけでは、霧は消えません！', tone: 'serious', lines: [
          { name: 'あなた', text: '水を止めるだけでは、霧は消えません！' },
          { name: 'パンプキンナイト', text: '……若い者の言葉は、耳に痛いな。だが、門は守らねばならぬ！' },
        ]},
        { label: '水は命です。少しだけ、開けてください', tone: 'normal', lines: [
          { name: 'あなた', text: '水は命です。少しだけ、開けてください。' },
          { name: 'パンプキンナイト', text: '命か……。わしも、かつてはそう思っておった。' },
        ]},
        { label: 'かぼちゃ、煮るとおいしいよね', tone: 'funny', lines: [
          { name: 'あなた', text: 'かぼちゃ、煮るとおいしいよね。' },
          { name: 'パンプキンナイト', text: 'な……！ わしを煮る気か！ ……いや、うまいのは認めるが。' },
        ]},
      ],
    },
  ],
  stage15BossVictory: [
    '騎士のからだが、砂の門の向こうから吹く風に、ふわりとほどけていく。',
    { name: 'パンプキンナイト', text: 'ひからびたのは、わしのほうだったか……。' },
    { name: 'パンプキンナイト', text: '水が、こんなにあたたかいものだったとは……思い出したわい。' },
    { name: 'パンプキンナイト', text: '龍の谷の奥で、わたあめおばけが最後の封印を守っておる。' },
    { name: 'パンプキンナイト', text: '菌を本当にやっつけるには、熱が要る。……あとは、おまえたちに託そう。' },
    '砂の門が、ゆっくりと開いていく。',
  ],
  stage16Intro: [
    { name: '谷の見張り番', text: 'この谷は、ずっと熱い。あめ細工が溶けないのは、ここが特別な場所だからさ。' },
    { name: '谷の見張り番', text: '谷の奥には、大昔に「菌の王」を閉じこめた封印がある。熱で、ずっと押さえてきたんだ。' },
    { name: 'あなた', text: '熱で……。加熱すれば、菌はやっつけられるんだね。' },
    { name: '谷の見張り番', text: 'ああ。だが、封印は弱ってきている。最後の守り手が、おまえたちを待っているよ。' },
    { name: '谷の見張り番', text: '封印が弱るほど、菌の気配は海の底から にじみ出す。島の食べ物が傷みやすくなったのも、そのせいさ。' },
    { name: 'あなた', text: '海の底……。タケオが聞いたっていう声も、きっと……。' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: '谷の見張り番への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '守り手に会ってきます！', tone: 'serious', lines: [
          { name: 'あなた', text: '守り手に会ってきます！' },
          { name: '谷の見張り番', text: 'おお……！ 封印の行く末は、おまえたちにかかっている。頼んだぞ。' },
        ]},
        { label: '分かりました', tone: 'normal', lines: [
          { name: 'あなた', text: '分かりました。奥へ行ってきます。' },
          { name: '谷の見張り番', text: 'うむ。熱に気をつけてな。' },
        ]},
        { label: 'あめ、溶けないの不思議だね', tone: 'funny', lines: [
          { name: 'あなた', text: 'あめ、溶けないの不思議だね。' },
          { name: '谷の見張り番', text: 'はは。ここは特別な場所さ。……あめ細工、帰りに見ていきな。' },
        ]},
      ],
    },
  ],
  stage16FloorIntro: [
    '赤い灯りが回廊を照らし、金色のあめ細工がきらきらと光る。',
    { name: 'あなた', text: 'ここが最後だね。みんなで歩いた旅の、ぜんぶを見せよう！' },
    // 2026/12/13 追加(ステージ16刷新): 飴の線路のトロッコの説明(選択肢なし)
    '谷全体が龍のひげ飴の細工場だ。飴の糸を撚った線路が張り巡らされ、ホームにトロッコが待っている。',
    { name: 'あなた', text: '日陰の線路は固くて速くて、日向は柔らかくてゆっくりなんだね。分岐では進路を選ぼう。' },
    // 2026/12/14 変更(実機指摘): 移動はトロッコだけ。歩くのはホームの周りだけ
    'ここでの移動はトロッコだけだ。ホームで乗って、↑で加速・↓でブレーキ。分岐は←→で進路を選ぶ。歩けるのはホームの周りだけだよ。',
  ],
  stage16BossIntro: [
    '谷の最奥で、ふわふわした わたあめのおばけが待っていた。龍のひげ飴の精は封印の見届け役として、奥で静かに控えている。',
    { name: 'わたあめおばけ', text: 'ようこそ、龍の谷へ。ここの熱が、ずっと菌王を封じてきたんだ。' },
    { name: 'わたあめおばけ', text: '何代も、この谷で 熱を送りつづけてきた。……でも、ひとりきりじゃ、もう支えきれない。' },
    { name: 'わたあめおばけ', text: 'でも、封印はもう持たない……。おまえたちに任せられるか、試させてもらうよ！' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'わたあめおばけへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '封印は、引き継ぎます！', tone: 'serious', lines: [
          { name: 'あなた', text: '封印は、引き継ぎます！' },
          { name: 'わたあめおばけ', text: '……その言葉、待っていたよ。なら、試させてもらう！' },
        ]},
        { label: '力を貸してください', tone: 'normal', lines: [
          { name: 'あなた', text: '力を貸してください。' },
          { name: 'わたあめおばけ', text: '貸す力は、もう残りわずかだ。だからこそ、試すんだ。' },
        ]},
        { label: 'ふわふわ、すごいね', tone: 'funny', lines: [
          { name: 'あなた', text: 'ふわふわ、すごいね。' },
          { name: 'わたあめおばけ', text: 'はは……何代も紡いできた綿だよ。大事にしてるんだ。' },
        ]},
      ],
    },
  ],
  // 2026/12/13追加: 裏ボスおこげ龍(赤いゲートの先)の登場・勝利
  stage16DragonIntro: [
    '赤いゲートの先で、長い胴体が空中でうねっていた。',
    { name: 'おこげ龍', text: 'よくぞ ここまで来た。われはおこげ龍。この谷で いちばん強い者とだけ、本気でうねりたいのだ。' },
    {
      choiceTitle: 'おこげ龍への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '本気でいきます！', tone: 'serious', lines: [
          { name: 'あなた', text: '本気でいきます！' },
          { name: 'おこげ龍', text: 'よい目だ。ならば、うねりを見せよう！' },
        ]},
        { label: 'よろしくお願いします', tone: 'normal', lines: [
          { name: 'あなた', text: 'よろしくお願いします。' },
          { name: 'おこげ龍', text: 'うむ。礼儀正しい挑戦者は、歓迎するぞ。' },
        ]},
        { label: 'うねり、すごいね', tone: 'funny', lines: [
          { name: 'あなた', text: 'うねり、すごいね。' },
          { name: 'おこげ龍', text: 'ふふ……何百年も磨いたうねりだ。褒めても手加減はせんぞ。' },
        ]},
      ],
    },
  ],
  stage16DragonVictory: [
    '大龍のうねりが、ゆっくりと止まった。',
    { name: 'おこげ龍', text: '……見事だ。おまえたちのことは、ずっと覚えているぞ。' },
    '赤いゲートの光が、静かに消えていく。',
  ],
  stage16BossVictory: [
    'わたあめおばけの綿が、ふわりとほどけて、光になる。',
    { name: 'わたあめおばけ', text: '……合格だ。でも、遅かったかもしれない。' },
    '谷の奥から、ぶくぶくと、いやな泡の音が聞こえてくる。',
  ],
  stage16KinPhase1: [
    { name: 'ビブリオ大王', text: 'ようやく……封印が、とけた……。' },
    { name: 'ビブリオ大王', text: 'われは ビブリオ大王。塩気のある海から生まれ、あっというまに ふえる者……。' },
    '――ビブリオ大王。それが、ベタベタと広がる この菌の王、「ベタベタ菌王」の 本当の名だった。',
    { name: 'あなた', text: '食べ物を 食中毒の原因になんかさせない！ ここで止める！' },
    '菌の王が、ベタベタと音を立てて立ちはだかる！',
  ],
  stage16KinPhase2: [
    { name: 'ベタベタ菌王', text: 'ぐぐぐ……ならば、ふえてやる……！ 時間さえあれば、われは無限に……！' },
    'ベタベタ菌王は カビを まきちらしながら、谷の奥へ にげだした！',
  ],
  // 2026/12/02 追加: 追跡パート(mold-chase.ts)で菌王に追いついた時の会話
  stage16KinPhase2Caught: [
    '谷の奥で、ようやく 菌王に 追いついた！',
    '菌王の体が、ぷくぷくとふくらみ、泡をまといはじめた。',
  ],
  stage16KinPhase3: [
    { name: 'ぷくぷく菌王', text: 'まだだ……のこったぬくもりで……！ 熱が足りなければ、われは死なぬ！' },
    { name: 'あなた', text: 'だったら、しっかり熱を通すだけだよ！' },
    '菌王が、のこりびをまとい、怒りに燃えあがる！',
  ],
  stage16FinalVictory: [
    '菌王の体が、ぱきぱきとひび割れて、熱に溶けていく。',
    { name: 'のこりび菌王', text: '不覚をとったわい……ぐ……熱に……弱い、のだ……。' },
    { name: 'あなた', text: '食べ物は、きれいに洗って、冷やして、しっかり加熱すれば、ちゃんと安全に食べられるよ。' },
    '菌王は、さらさらと消えていった。あとには、白くてふわふわしたものが残っている。',
    { name: '麹の精', text: 'ぼくは、いい菌。食べ物をおいしく、ふっくらさせる「発酵」の仲間なんだ。' },
    { name: '麹の精', text: '悪い菌ばかりじゃないって、わかってくれて、ありがとう。……ぼくも、旅についていっていい？' },
    { name: 'あなた', text: 'もちろん！ 一緒に行こう！' },
    '── 遠く、島のほうで、海の底からにじんでいた気配が、すうっと消えていった。',
  ],

  // 2026/12/04 追加(eb): ステージ17「最終決戦の間」。ステージ16クリアで解放される最終ステージ。
  // 菌王の悪事の因果(カニロードを操ったこと、タケオへの黒いしぶき)は、ここで初めて明言する。
  stage17Intro: [
    { name: '封印の番人', text: 'ここが、最後の封印の間だ。龍の谷の熱で押さえていた菌王が、とうとう目覚めようとしている。' },
    { name: '封印の番人', text: '近ごろは、島の食べ物も傷みやすくなってな……。封印が弱るたび、菌の気配が海の底からにじみ出していたんだ。' },
    { name: '封印の番人', text: 'タケオに取りつき、カニロードに寄生して操っていた寄生虫……。あれこそ、菌王の仮の姿だったんだ。' },
    { name: 'あなた', text: '黒いしぶきも、カニロードへの命令も……。やっぱり、全部つながっていたんだね。' },
    { name: '封印の番人', text: '菌王を倒せるのは、熱だけだ。しっかり加熱して、やっつけてくれ。' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: '封印の番人への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '菌王を倒してきます！', tone: 'serious', lines: [
          { name: 'あなた', text: '菌王を倒してきます！' },
          { name: '封印の番人', text: '……頼もしい言葉だ。熱を忘れるな。しっかり加熱して、やっつけてくれ。' },
        ]},
        { label: '分かりました', tone: 'normal', lines: [
          { name: 'あなた', text: '分かりました。行ってきます。' },
          { name: '封印の番人', text: 'うむ。みんなの食べ物を、守ってやってくれ。' },
        ]},
        { label: '……ちょっと怖いけど、行くよ', tone: 'funny', lines: [
          { name: 'あなた', text: '……ちょっと怖いけど、行くよ。' },
          { name: '封印の番人', text: '怖いと思うのは、当たり前だ。それでも進むのが、勇気というものだ。' },
        ]},
      ],
    },
  ],
  stage17FloorIntro: [
    'カビの胞子が、静かに舞っている。壁も床も、緑色のカビに覆われていた。',
    { name: 'あなた', text: 'この奥に、菌王がいるんだね……。みんな、気をつけて。' },
    '封印の松明を灯していくと、腐敗の気配が少しずつ発酵の香りに変わっていくという。道の両脇には、歴代ボスの石像が並んでいた。',
  ],
  // 2026/12/13 追加(ステージ17刷新「発酵の参道」): 石像を全部読んだときの限定会話
  stage17StatueAllRead: [
    '歴代ボスの石像を、全部見て回った。参道の空気が、少しあたたかくなった気がする。',
    { name: '桜餅', text: '全部の思い出を、ここまでつれてこられたね。……最後の相手にも、きっと届くよ。' },
    { name: 'あなた', text: 'うん。みんなで、決戦の間へ行こう。' },
  ],
  stage17BossIntro: [
    '封印の間。熱で押さえられていたはずの場所に、あの寄生虫が うごめいていた。',
    { name: 'あなた', text: 'あの寄生虫……！ タケオに取りついて、カニロードを操っていた、あの寄生虫だ！' },
    { name: '寄生虫ビブリオ', text: 'よくぞ ここまで来た……。船乗りの男の体は、なかなか 心地よかったぞ……。' },
    { name: '寄生虫ビブリオ', text: 'カニの王に寄生して 操るのも、悪くなかった……。' },
    { name: '寄生虫ビブリオ', text: 'だが、勘違いするな。この姿は、われの仮の姿にすぎん……。' },
    { name: 'あなた', text: '仮の姿……？ どういうこと……？' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: '寄生虫ビブリオへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: 'みんなの食べ物を、これ以上傷ませない！', tone: 'serious', lines: [
          { name: 'あなた', text: 'みんなの食べ物を、これ以上傷ませない！' },
          { name: '寄生虫ビブリオ', text: '……面白い。ならば、われの本当の姿で相手をしよう。' },
        ]},
        { label: '菌王、話を聞いて', tone: 'normal', lines: [
          { name: 'あなた', text: '菌王、話を聞いて。' },
          { name: '寄生虫ビブリオ', text: '聞く耳は持たん。だが、力は認めてやろう。' },
        ]},
        { label: '……お腹、すいてない？', tone: 'funny', lines: [
          { name: 'あなた', text: '……お腹、すいてない？' },
          { name: '寄生虫ビブリオ', text: '……ふん。最後の晩餐のつもりか。小僧。' },
        ]},
      ],
    },
  ],
  // 2026/12/04 追加(eb): 形態変化のときの会話(戦闘中のログに流す。battle-effects.ts の maybeTransformKinKingForm)。
  stage17FormChange1: [
    '寄生虫の体が、ベタベタと広がりはじめた！',
    { name: 'ビブリオ大王', text: 'ようやく……封印が、とけた……。' },
    { name: 'ビブリオ大王', text: 'われは ビブリオ大王。塩気のある海から生まれ、あっというまに ふえる者……。' },
    { name: 'ビブリオ大王', text: '雪の国の食べ物を傷ませたのも、高野豆腐将軍の仲間を傷ませたのも、みな われの菌だ。' },
    '――ビブリオ大王。それが、ベタベタと広がる この菌の王、「ベタベタ菌王」の 本当の名だった。',
    { name: 'あなた', text: '食べ物を 食中毒の原因になんかさせない！ ここで止める！' },
  ],
  stage17FormChange2: [
    { name: 'ベタベタ菌王', text: 'ぐぐぐ……ならば、ふえてやる……！' },
    '菌王の体が、ぷくぷくとふくらみ、泡をまといはじめた！',
    { name: 'ぷくぷく菌王', text: 'どう料理してやろうかのう……時間さえあれば、われは無限にふえる……！ その姿が、これだ！' },
  ],
  stage17FormChange3: [
    { name: 'ぷくぷく菌王', text: 'まだだ……のこったぬくもりで……！ 熱が足りなければ、われは死なぬ！' },
    { name: 'あなた', text: 'だったら、しっかり熱を通すだけだよ！' },
    '菌王が、のこりびをまとい、怒りに燃えあがる！',
    { name: 'のこりび菌王', text: '年寄りだと甘く見たな？ のこりびとなって、燃えつきるまで 戦ってやる……！' },
  ],

  /* 2026/11/30 追加: 最後の食卓。ステージ16クリア後、エンディング(スタッフロール)の直前に1回だけ流す(ending.ts の playEndingIfPending)。
     ・旅の目的(うまいもの探し)を回収し、タケオの「胸の疼き」の決着と、4原則(洗う・冷やす・加熱・発酵)を会話で見せる。 */
  finalFeast: [
    '── 島の広場に、あたたかい湯気が立ちのぼっていた。',
    '長いテーブルには、焼きたてのパン、ほかほかのスープ、冷たいフルーツ……みんなが、席についている。',
    { name: 'タケオ', voice: 'takeo_143', text: 'よう、おかえり！ ……おっと、まずは 手を洗ってこい。ごはんは それからだ！' },
    { name: 'あなた', text: 'はーい！ ちゃんと洗ってきたよ。' },
    { name: '桜餅', text: 'お肉も お魚も、中まで しっかり 火を通したわ。安心して 食べてね。' },
    { name: '桜餅', text: 'デザートは、冷やしておいたわ。おそとに 置きっぱなしは、ダメだものね。' },
    { name: 'ダークモンブラン', text: 'あたしの渾身のモンブランも、並べておいたわ。……甘さなら、今日だけは みんなに分けてあげる♪' },
    { name: '麹の精', text: 'ぼくのは、じっくり発酵させた おみそのスープだよ。いい菌の ごちそうさ。' },
    { name: 'タケオ', voice: 'takeo_144', text: '……ところでよ。ずっと胸の奥が疼いてたのが、ぴたりと止んでるんだ。おまえらが、やってくれたんだな。' },
    { name: 'あなた', text: 'みんなが 力を貸してくれたからだよ。' },
    { name: 'タケオ', voice: 'takeo_145', text: '……へへっ。ほら、冷めないうちに 食え食え！' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'タケオへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: 'みんなで食べるごはんが、一番のごちそうだね', tone: 'serious', lines: [
          { name: 'あなた', text: 'みんなで食べるごはんが、一番のごちそうだね。' },
          { name: 'タケオ', voice: 'takeo_163', text: '……へへっ。お前さん、いいこと言うじゃねえか。ほら、食え食え！' },
        ]},
        { label: 'いただきます！', tone: 'normal', lines: [
          { name: 'あなた', text: 'いただきます！' },
          { name: 'タケオ', voice: 'takeo_164', text: 'おう！ 冷めないうちに、たんと食え！' },
        ]},
        { label: 'おかわり、ありますか？', tone: 'funny', lines: [
          { name: 'あなた', text: 'おかわり、ありますか？' },
          { name: 'タケオ', voice: 'takeo_165', text: 'はっはっは！ あるに決まってるだろ。今日は無礼講だ！' },
        ]},
      ],
    },
    '── みんなで、手を合わせて。「いただきます！」',
    { name: 'あなた', text: 'うまいものを探して来たけど……いちばんのごちそうは、みんなで食べる ごはんだったね。' },
    { name: 'タケオ', voice: 'takeo_146', text: '港の船は、食料も つんで、いつでも 出発できる。……まあ、もう少しだけ、ここで 食っていこうぜ。' },
    '湯気の向こうで、島の夕日が、ゆっくりと 海にとけていった。',
  ],

  /* 2026/12/08 追加(全図鑑達成報酬): つかまえられる種を全部集めて島へ戻ったときのお祝いシーン。
     報酬は強さではなく記念(黄金の図鑑台・称号)なので、その受け渡しを会話で見せる。 */
  dexCompleteCelebration: [
    '── 島に戻ると、桜餅がずかんをのぞきこんで、目を丸くしていた。',
    { name: '桜餅', text: 'ねえ、見て！ ずかんのページ、ぜんぶ埋まってるわ！ つかまえられる子は、みんな仲間になったのね！' },
    { name: 'タケオ', text: 'ほほう……海の向こうから山の奥まで、よくもまあ集めきったな。立派なもんだ。' },
    {
      choiceTitle: 'お祝いへの へんじ',
      choicePrompt: 'なんて答える？',
      choice: [
        { label: 'みんなのおかげです', tone: 'serious', lines: [
          { name: 'あなた', text: 'みんなが力を貸してくれたから、ここまで来られました。ありがとうございます。' },
          { name: 'タケオ', text: '……かたじけない。お前さんの旅は、みんなの旅でもあったんだな。' },
        ]},
        { label: 'やったー！', tone: 'normal', lines: [
          { name: 'あなた', text: 'やったー！ ぜんぶ集まったー！' },
          { name: '桜餅', text: 'ふふっ、いい笑顔！ 今日はお祝いに、とっておきのごはんにしましょうね。' },
        ]},
        { label: 'まだまだ集めます！', tone: 'funny', lines: [
          { name: 'あなた', text: 'まだまだ集めます！ ……あれ、もう全部でした。' },
          { name: 'タケオ', text: 'はっはっは！ その意気だ。集める楽しみは、まだまだ終わらんぞ。' },
        ]},
      ],
    },
    { name: '桜餅', text: '記念に、黄金の図鑑台を用意したの。島に飾って調べると、旅の曲が聴けるわよ。' },
    { name: 'タケオ', text: '今日からお前さんは「図鑑マスター」だ。……ほら、冷めないうちに食え食え！' },
    '── ずかんの表紙に、金色の星が きらりと光った。',
  ],
  // 2026/12/11 追加: タケオが島にもパーティにもいない状態で図鑑が完成した場合は、
  // いないタケオに祝わせず、島の案内役の桜餅だけでお祝いする。
  dexCompleteCelebrationTakeoAway: [
    '── 島に戻ると、桜餅がずかんをのぞきこんで、目を丸くしていた。',
    { name: '桜餅', text: 'ねえ、見て！ ずかんのページ、ぜんぶ埋まってるわ！ つかまえられる子は、みんな仲間になったのね！' },
    { name: '桜餅', text: '海の向こうから山の奥まで、よく集めきったね。ほんとうに立派だよ。' },
    {
      choiceTitle: 'お祝いへの へんじ',
      choicePrompt: 'なんて答える？',
      choice: [
        { label: 'みんなのおかげです', tone: 'serious', lines: [
          { name: 'あなた', text: 'みんなが力を貸してくれたから、ここまで来られました。ありがとうございます。' },
          { name: '桜餅', text: '……うん。この旅は、みんなの旅でもあったんだね。' },
        ]},
        { label: 'やったー！', tone: 'normal', lines: [
          { name: 'あなた', text: 'やったー！ ぜんぶ集まったー！' },
          { name: '桜餅', text: 'ふふっ、いい笑顔！ 今日はお祝いに、とっておきのごはんにしましょうね。' },
        ]},
        { label: 'まだまだ集めます！', tone: 'funny', lines: [
          { name: 'あなた', text: 'まだまだ集めます！ ……あれ、もう全部でした。' },
          { name: '桜餅', text: 'ふふ、その意気だね。集める楽しみは、まだまだ終わらないよ。' },
        ]},
      ],
    },
    { name: '桜餅', text: '記念に、黄金の図鑑台を用意したの。島に飾って調べると、旅の曲が聴けるわよ。' },
    { name: '桜餅', text: '今日からあなたは「図鑑マスター」だね。……ほら、冷めないうちに食べよう！' },
    '── ずかんの表紙に、金色の星が きらりと光った。',
  ],

  // 2026/11/21 追加: イベント第1章「カビた難破船」(ステージ番号101)。テーマは「もったいない」と食べ物のカビ。
  stage101FloorIntro: [
    '難破船の中は、ぬるくて湿っぽい。あちこちに青緑のカビがはえている。',
    { name: 'あなた', text: 'カビは、見える所だけじゃない。根っこが奥まで入りこんでるんだよね……。' },
    '食べ残されて、忘れられた食べ物たちが、じっとこちらを見ている気がする。',
  ],
  stage101BossIntro: [
    '船長室の扉を開けると、巨大なカビのかたまりが、椅子にふんぞり返っていた。',
    { name: 'カビカビ船長', text: 'ようこそ、ワシの船へ。……おまえも、食べ残して、忘れた口か？' },
    { name: 'あなた', text: 'ちがう！ 食べ物をムダにしたくなくて、ここまで来たんだ！' },
    { name: 'カビカビ船長', text: 'ワシらは、食べてもらえず、忘れられ、カビた者の船だ。今さら、遅いわ！' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'カビカビ船長への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '食べ残しを忘れたりしません！', tone: 'serious', lines: [
          { name: 'あなた', text: '食べ残しを忘れたりしません！' },
          { name: 'カビカビ船長', text: 'ほう……口だけじゃねえことを、見せてみろ！' },
        ]},
        { label: 'カビの生えた食べ物は、食べられません', tone: 'normal', lines: [
          { name: 'あなた', text: 'カビの生えた食べ物は、食べられません。' },
          { name: 'カビカビ船長', text: '知っておる！ だからこそ、忘れるなと言っておるのだ！' },
        ]},
        { label: '船、かっこいいですね', tone: 'funny', lines: [
          { name: 'あなた', text: '船、かっこいいですね。' },
          { name: 'カビカビ船長', text: 'ワシの船を褒めるとは……目が高い。だが勝負は勝負だ！' },
        ]},
      ],
    },
  ],
  stage101BossVictory: [
    { name: 'カビカビ船長', text: 'ぐ……ワシらも、食べてほしかっただけなのに……。' },
    { name: 'あなた', text: '傷む前に食べる。とっておくなら、冷やす・干す・ぴっちり包む。' },
    { name: 'あなた', text: 'それでもカビが見えたら、もったいなくても、食べるのはあきらめるんだ。根は奥まで入っているから。' },
    '船長の体から、青緑のカビが、さらさらと消えていく。',
  ],
  stage101FinalVictory: [
    '船のおくから、きれいな源泉の水が、こんこんとわき出した。',
    '水の中から、青い筋のはいった黄色いかたまりが、ぴょこんと顔を出した。',
    { name: 'ブルーチーズの精', text: 'ぼくもカビの仲間だけど、ブルーチーズは、ちゃんと育てた「いいカビ」なんだ。おいしいカビも、いるんだよ。' },
    { name: 'ブルーチーズの精', text: '食べ物をむだにしない、あなたと一緒に行きたいな。' },
    { name: 'あなた', text: 'もちろん！ よろしくね！' },
  ],

  // 2026/11/21 追加: イベント第2章「忘れられた倉庫」(ステージ番号102)。テーマは「賞味期限と消費期限のちがい」。
  stage102FloorIntro: [
    '倉庫の中は、ひんやり薄暗い。棚という棚に、期限の切れた食べ物がずらりと並んでいる。',
    { name: 'あなた', text: '「期限切れ」って、ぜんぶが食べられないわけじゃないんだよね？ でも、おべんとうみたいなのは、あぶない……。' },
  ],
  stage102BossIntro: [
    '事務室の机の奥で、ダンボール箱の大佐が、帳面を片手にふんぞり返っていた。',
    { name: 'たな卸し大佐', text: 'ようこそ、ワシの倉庫へ。ここの食べ物は、ぜんぶ「期限切れ」だ。……捨てるべきか、食べるべきか、おまえに見分けられるか？' },
    { name: 'あなた', text: '「賞味期限」は、おいしく食べられる目安。「消費期限」は、安全に食べられる期限だよ。' },
    { name: 'たな卸し大佐', text: 'ほう、よく知っておる。だが、知っているだけで、守れるかな！' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'たな卸し大佐への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '期限を見て、むだにしません！', tone: 'serious', lines: [
          { name: 'あなた', text: '期限を見て、むだにしません！' },
          { name: 'たな卸し大佐', text: 'よし、その心意気だ！ だが実践できるかな！' },
        ]},
        { label: '見分け方、教えてください', tone: 'normal', lines: [
          { name: 'あなた', text: '見分け方、教えてください。' },
          { name: 'たな卸し大佐', text: '教えるのは簡単だ。守るのが難しいのだ！' },
        ]},
        { label: 'スタンプ、かわいいですね', tone: 'funny', lines: [
          { name: 'あなた', text: 'スタンプ、かわいいですね。' },
          { name: 'たな卸し大佐', text: 'か、かわいいだと！？ これは威厳のスタンプだ！' },
        ]},
      ],
    },
  ],
  stage102BossVictory: [
    { name: 'たな卸し大佐', text: 'ワシは……期限を見ずに、しまいこんだだけだった……。' },
    { name: 'あなた', text: '缶づめや卵みたいな「賞味期限」のものは、きちんと保存していれば、期限が少しすぎても食べられることがあるんだ。見た目やにおいで、よく確かめてね。' },
    { name: 'あなた', text: 'でも、おべんとうみたいな「消費期限」のものは、過ぎたら食べない。それに、開けたものは、期限にかかわらず早めに食べるのがいちばん！' },
    '大佐の手から、赤い「期限切れ」のスタンプが、ころんと落ちた。',
  ],
  // 2026/12/09 追加(会話選択肢の拡大): イベント105ボスの登場会話を新設し、返事を3トーンで選ぶ
  stage105BossIntro: [
    '海溝の最奥で、大きな目が こちらを見ていた。',
    { name: 'あおカニ大王', text: '魚を食べる者が、ここまで来たか……' },
    { name: 'あなた', text: 'あおカニ大王……！' },
    { name: 'あおカニ大王', text: 'ワシら海の生き物は、食べられるために生きているのではない。むだにされるために、なおさらだ' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'あおカニ大王への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '魚を大切に食べます。むだにはしません！', tone: 'serious', lines: [
          { name: 'あなた', text: '魚を大切に食べます。むだにはしません！' },
          { name: 'あおカニ大王', text: '……その言葉、本当か試してやろう！' },
        ]},
        { label: 'タケオが魚を集めすぎました。ごめんなさい', tone: 'normal', lines: [
          { name: 'あなた', text: 'タケオが魚を集めすぎました。ごめんなさい。' },
          { name: 'あおカニ大王', text: '謝る心は認める。だが、うらみは力で鎮めてみせよ！' },
        ]},
        { label: '目、大きいですね', tone: 'funny', lines: [
          { name: 'あなた', text: '目、大きいですね。' },
          { name: 'あおカニ大王', text: 'ワシの目は、魚たちのうらみを見続けてきた目だ！ ……褒めても鎮まらんぞ' },
        ]},
      ],
    },
  ],

  // 2026/12/08 追加: イベント「魚のうらみ」(105)。タケオに魚をあげすぎると解放される
  stage105FinalVictory: [
    'あおカニ大王は、大きな目を 細めて 静かになった。魚たちの うらみも、波と一緒に 引いていく。',
    { name: 'あおカニ大王', text: '……魚を 大切に 食べるなら、うらみは しない。むだに しないでくれよ。' },
    { name: 'あなた', text: 'うん。いただきます、の気持ちを 忘れないよ。' },
  ],

  stage102FinalVictory: [
    '倉庫のおくから、赤くてしわしわの小さな精が、ころころと転がってきた。',
    { name: '梅干しの精', text: 'わたしは梅干し。塩と時間で、長持ちする。昔の人の、保存の知恵だよ。' },
    { name: '梅干しの精', text: '期限をちゃんと見て、むだにしないあなたと、一緒に行きたいな。' },
    { name: 'あなた', text: 'もちろん！ よろしくね！' },
  ],

  // 2026/12/03 追加: イベント第3章「おかし工房の市場」(ステージ番号103)。テーマは焼きたての香りと、作りたてのおいしさ。
  // 2026/12/04 変更(専用化): ボスをステージ8の将軍から専用の「ねむたげフランスパン元帥」へ差し替え、ボス登場会話を追加。
  stage103BossIntro: [
    '工房の大窯の前で、ひときわ大きなフランスパンが、勲章を光らせて寝そべっていた。',
    { name: 'ねむたげフランスパン元帥', text: 'ふぁぁ……市場の香りは、この元帥が守っている。焼きたての香りを、そう簡単には渡さんぞ……ねむいけど。' },
    { name: 'あなた', text: '将軍より偉い人なんだ！ でも、香りはみんなのものだよ！' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'ねむたげフランスパン元帥への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '市場の香りは、みんなのものです！', tone: 'serious', lines: [
          { name: 'あなた', text: '市場の香りは、みんなのものです！' },
          { name: 'ねむたげフランスパン元帥', text: 'ふぁ……威勢がいいねぇ。じゃあ、香りを守る力、見せてくれ……。' },
        ]},
        { label: '香りを分けてください', tone: 'normal', lines: [
          { name: 'あなた', text: '香りを 分けてください。' },
          { name: 'ねむたげフランスパン元帥', text: 'ん〜……勝ったら、分けてあげる……たぶん……。' },
        ]},
        { label: '元帥も眠そうですね', tone: 'funny', lines: [
          { name: 'あなた', text: '元帥も眠そうですね。' },
          { name: 'ねむたげフランスパン元帥', text: 'ふぁぁ……眠いのは、焼きたての香りのせいだよ……。' },
        ]},
      ],
    },
  ],
  stage103FinalVictory: [
    '大窯の火が静まり、工房いっぱいに甘い香りが広がった。',
    { name: 'ねむたげフランスパン元帥', text: 'ふぁぁ……よく焼けたな、君は。ボクの香りは、もう君のものだ。' },
    { name: 'マカロンの精', text: '元帥さまが認めた人なんて、初めて見た！ あたし、屋台のマカロンの精。あなたの旅に ついていきたいな！' },
    { name: 'あなた', text: 'ありがとう！ この香り、みんなにも届けるね！' },
  ],

  // 2026/11/25 追加: イベント第4章「星くず宇宙ステーション」。テーマは保存と温度管理。
  // 2026/12/04 変更(専用化): ボスをステージ6のうに大王から専用の「冷凍庫の番人」へ差し替え。
  stage104FloorIntro: [
    'ドッキングゲートを抜けると、青白い床に星の光が流れていた。',
    { name: 'あなた', text: 'ここは食べ物を宇宙まで運ぶステーションみたい。冷たくして、しっかり包んでいるんだね。' },
    '管制室の奥、冷凍庫の扉の前で、霜をまとった大きな番人がこちらを見つめている。',
  ],
  stage104BossIntro: [
    '中央管制室の冷凍庫の前では、霜の冠をかぶった番人が、扉を守るように立っていた。',
    { name: '冷凍庫の番人', text: 'この冷凍庫は、わたしが守る。凍らせれば、食べ物は永遠に新鮮なはず……開けることは許さん！' },
    { name: 'あなた', text: '冷やすと長持ちするけど、止まるのは「増えること」だけ。早く食べることも大事なんだよ！' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: '冷凍庫の番人への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '凍らせるだけでは、食べ物は救えません！', tone: 'serious', lines: [
          { name: 'あなた', text: '凍らせるだけでは、食べ物は救えません！' },
          { name: '冷凍庫の番人', text: '……何を言う。凍らせれば、永遠に新鮮なはずだ！' },
        ]},
        { label: '冷やすのは大事です。でも、食べることも', tone: 'normal', lines: [
          { name: 'あなた', text: '冷やすのは大事です。でも、食べることも。' },
          { name: '冷凍庫の番人', text: '食べる……。忘れていた言葉だ。だが、開けることは許さん！' },
        ]},
        { label: '冷凍庫、寒そう', tone: 'funny', lines: [
          { name: 'あなた', text: '冷凍庫、寒そう。' },
          { name: '冷凍庫の番人', text: '寒いのは、守る者の宿命だ。……震えてなどいない。' },
        ]},
      ],
    },
  ],
  stage104BossVictory: [
    { name: '冷凍庫の番人', text: '凍らせるだけでは、時間を止められぬのか……。' },
    { name: 'あなた', text: '保存するときは、表示を確認して、温度を守って、できるだけ早く食べようね。' },
    '宇宙ステーションの警告ランプが、やさしい青に変わった。',
  ],
  stage104FinalVictory: [
    '管制室の保管庫から、きらきら光る保存食のカプセルが転がってきた。',
    { name: 'シャーベットの精', text: '番人さんをとめた人、すごい！ あたし、冷凍庫生まれのシャーベットの精。冷たいお菓子のことなら任せて。ついていっていい？' },
    { name: 'あなた', text: 'うん、ついてきて！ 星の旅も楽しいけれど、食べ物は時間と温度を忘れないのがいちばんだね。' },
    'ステーションの窓いっぱいに、青い星くずが流れていった。',
  ],

  stage12TakeoReunion: [
    { name: '？？？', voice: 'takeo_150', text: '……よお。' },
    { name: 'タケオ', voice: 'takeo_127', text: 'ひさしぶりだな。……って、そんな驚いた顔すんなよ。' },
    { name: 'あなた', text: 'タケオ！？ ほ、ほんとに 戻ってきてくれたの！？' },
    { name: 'タケオ', voice: 'takeo_128', text: 'おう。「絶対 また会おう」って 言ったろ？ 約束は 守る主義でな。' },
    { name: 'タケオ', voice: 'takeo_129', text: '……つっても、まだ 本調子ってわけでも ないんだけどな。' },
    { name: 'タケオ', voice: 'takeo_130', text: '頭の奥に、まだ 何かひっかかってる感じが 抜けなくてよ。その気配を たどってきたら、この森に行き着いたんだ。' },
    { name: 'タケオ', voice: 'takeo_131', text: '気配の出どころは、海の底の……ずっと深いところだ。ここは、その通り道にすぎねぇ気がする。' },
    { name: 'あなた', text: 'じゃあ、この森の奥に……まだ タケオを 苦しめてるものが いるかもしれないってこと？' },
    { name: 'タケオ', voice: 'takeo_132', text: '……たぶんな。だから 今度は、ちゃんと 自分の足で 決着つけに来た。' },
    { name: 'タケオ', voice: 'takeo_133', text: 'あー……それと、締まらねぇ話だが、このへんで 財布も落としてる気がするんだよな。' },
    { name: 'あなた', text: 'もう……ふふっ、タケオさんらしいや。' },
    { name: 'あなた', text: '手伝うからね！ 今度は こっちが、タケオを 守る番だから。' },
    { name: 'タケオ', voice: 'takeo_134', text: 'ヘヘッ、頼もしくなったじゃねぇか。……よし、行くぞ。' },
    { name: 'あなた', text: '……あれ、いま 木の向こうで、黒いのが うごめいたような……' },
    '木々のすきまから、なにかの視線を感じる……',
  ],

  /**
   * 2026/08/16 追加: 部屋1(松明の間)の壁の古い文字を見た直後、タケオが反応する一言。
   * ここで「彼がこの森に呼ばれる理由がある」ことをもう一段はっきりさせる。
   */
  stage12Room1TakeoUnease: [
    { name: 'タケオ', voice: 'takeo_121', text: '……この文字、なんでか 見覚えがある気がするな。うまく 思い出せねぇけど。' },
  ],

  /**
   * 2026/08/16 追加: 部屋2(落ち葉の回廊)入口。既存の「なんだかいやな予感」に、
   * カニロード戦(stage9)の経験と結びつく一言を足し、恐怖の正体をぼんやり示唆する。
   */
  stage12Room2TakeoDread: [
    { name: 'タケオ', voice: 'takeo_122', text: '……って財布はどこだ？' },
  ],

  /**
   * 2026/08/16 追加: ステージ12ボス「マロンライダー」戦前。getBossIntroLines(12)経由で
   * enemy.isBoss===trueのタイミングに自動で呼ばれる(battle-ui.js側の既存の仕組みをそのまま利用)。
   * タケオを蝕んでいたものの正体(の一端)として位置づける。
   */
  stage12BossIntro: [
    '森の一番奥、木々さえも寄りつかない 暗い空き地に、けものに乗った 小さな影があった。',
    { name: 'タケオ', voice: 'takeo_135', text: '……こいつだ！財布を持っているのはこいつだ！' },
    { name: 'マロンライダー', text: '……なんだ！？このガマガエルのイカした財布は俺様のだ！！！' },
    { name: 'あなた', text: 'タケオの財布を返せ！' },
    { name: 'マロンライダー', text: 'うるせぇ！この財布は拾った俺様の戦利品だ！返してほしけりゃ、力ずくで奪ってみろ！！！' },
    { name: 'タケオ', voice: 'takeo_136', text: '悪いが力ずくでも返してもらうぞ！' },
    // 2026/12/10 追加: タケオが支援役として一緒に戦う流れに合わせた一言(無音配線・撮り直し台本へ追記済み)
    { name: 'タケオ', voice: 'takeo_177', text: '俺も一緒に戦う！ 傷ついたらおべんとうを出すから、遠慮すんな！' },
    'マロンライダーの乗った けものが、うなり声とともに 身がまえた。',
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'マロンライダーへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '財布を返せ！', tone: 'serious', lines: [
          { name: 'あなた', text: 'タケオの財布を返せ！' },
          { name: 'マロンライダー', text: 'へっ、言うじゃねえか。奪ってみろ！' },
        ]},
        { label: '拾ったものは返してください', tone: 'normal', lines: [
          { name: 'あなた', text: '拾ったものは 返してください。' },
          { name: 'マロンライダー', text: 'うるせぇ！ 拾ったもんは俺の戦利品だ！' },
        ]},
        { label: 'その財布、似合ってないよ', tone: 'funny', lines: [
          { name: 'あなた', text: 'その財布、似合ってないよ。' },
          { name: 'マロンライダー', text: 'な、なんだと！？ ガマガエルの財布は渋いだろ！' },
        ]},
      ],
    },
  ],

  /**
   * 2026/08/16 追加: ステージ12ボス撃破後。getBossVictoryLines(12)経由で自動再生。
   * タケオの「頭の奥のひっかかり」が晴れる=物語上の彼の一区切りとして着地させ、
   * ついでに「財布」のオチも回収する(マロンライダーの乗る けものの足元に落ちていた、という軽いギャグ)。
   */
  stage12BossVictory: [
    'マロンライダーの姿が、煙のように 薄れて 消えていく。',
    '足元の落ち葉をかき分けると、すっかり色あせた 古い財布が 転がっていた。',
    { name: 'タケオ', voice: 'takeo_137', text: 'お、おおっ！？ やっぱり俺の財布だったか……。' },
    { name: 'あなた', text: 'ふふっ' },
    { name: 'タケオ', voice: 'takeo_138', text: '……ただ、頭の奥の ひっかかりは、まだ 消えちゃいない。気配の 出どころは、この森じゃ なかったみたいだ。' },
    { name: 'あなた', text: 'そっか……。でも、今度は ひとりじゃ ないよ。決着は、みんなで つけよう。' },
    { name: 'タケオ', voice: 'takeo_139', text: '悪い、悪い。……よし！ これで 心置きなく、また 一緒に 旅ができるな。' },
    { name: 'あなた', text: 'うん！ また よろしくね、タケオ。' },
    { name: 'タケオ', voice: 'takeo_140', text: '……決めた。これからは お前たちの仲間として、最後まで ついていくぜ。' },
    // 2026/12/10 追加: 一緒に戦ったことへの一言(無音配線・撮り直し台本へ追記済み)
    { name: 'タケオ', voice: 'takeo_178', text: 'おべんとう、役に立ったか？ ……一緒に戦えて、よかったぜ。' },
    { name: 'システム', text: 'タケオが なかまに くわわった！' },
  ],

  // 2026/12/13追加: 裏ボス ロックゴーレム(赤いゲートの先)の登場・勝利
  stage12GolemIntro: [
    '赤いゲートの先で、岩の巨人が ゆっくりと 立ち上がった。',
    { name: 'ロックゴーレム', text: '……森の 番人は、眠りを じゃまされることを きらう。' },
    {
      choiceTitle: 'ロックゴーレムへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '全力でいきます！', tone: 'serious', lines: [
          { name: 'あなた', text: '全力でいきます！' },
          { name: 'ロックゴーレム', text: '……よい 覚悟だ。岩の 重さを 知るがいい。' },
        ]},
        { label: 'お手合わせお願いします', tone: 'normal', lines: [
          { name: 'あなた', text: 'お手合わせ お願いします。' },
          { name: 'ロックゴーレム', text: '……礼儀は わかる。だが、手加減は しない。' },
        ]},
        { label: 'でかい！かっこいい！', tone: 'funny', lines: [
          { name: 'あなた', text: 'でかい！ かっこいい！' },
          { name: 'ロックゴーレム', text: '……ほめても、岩は やわらかくならん。' },
        ]},
      ],
    },
  ],
  stage12GolemVictory: [
    '岩の巨人は 静かに ひざをつき、森の静けさに 戻っていった。',
    { name: 'ロックゴーレム', text: '……見事だ。森は、お前たちを 認めた。' },
  ],

  /* -------------------------------------------------------
     タケオさん (島の案内役NPC。2026/07/26 追加)
     見た目は気のいい漁師のおじさんだが、将来ボスになる予定なので
     ヒントの端々に「何か知っていそうな」含みを少しずつ混ぜてある。
  ------------------------------------------------------- */
  // 2026/08/13 全面改訂: オープニングの「？？？」と初対面する場面。船が出せない理由と、
  // ステージ1限定でタケオが一時的に同行することを、ここでまとめて説明する。
  takeoFirstMeeting: [
    { name: '？？？', voice: 'takeo_149', text: 'そういえば あんたに 自己紹介してなかったな。おれは タケオ！' },
    { name: 'あなた', text: 'はじめまして！ うまいものを探して旅してたんだけど、嵐で船が……流れ着いちゃって。' },
    { name: 'タケオ', voice: 'takeo_001', text: 'そりゃ災難だったな。……で、さっき 船に行こうとしてただろ？ あの船は ちゃんと動くんだが……いま 出発するのは ムリだ！' },
    { name: 'あなた', text: 'えっ！？ 動くのに、どうしてですか？' },
    { name: 'タケオ', voice: 'takeo_002', text: 'この島、食べ物がぜんぜん無いんだよ！ 腹がへっては 戦ができぬ、ってな。' },
    { name: 'あなた', text: 'そ、それは大変だ……！' },
    { name: 'タケオ', voice: 'takeo_003', text: '……ただ、この島に来たばかりの お前を 一人でいかせるのは 心配だな。' },
    { name: 'タケオ', voice: 'takeo_004', text: 'よし！ 最初は 俺もついていこう！' },
    { name: 'あなた', text: '本当ですか！？' },
    // 2026/12/06: 「弁当につめる」改名で文言変更。takeo_005/006 は再録音まで voice.ts 側で無音
    { name: 'タケオ', voice: 'takeo_005', text: 'おう！ 大丈夫だ！ 食べ物を 弁当につめて仲間にもできるからな！' },
    { name: 'タケオ', voice: 'takeo_006', text: 'まずは そこらの森か海で、食べ物になる生き物を 弁当につめてみようぜ！' },
  ],
  takeoHintsEarly: [
    [{ name: 'タケオ', voice: 'takeo_021', text: 'ケーキのしまの奥に、あまいもんがありそうだな' }],
    [{ name: 'タケオ', voice: 'takeo_022', text: '宝箱は奥の方に隠れとることが多い。よう探すんだぞ。' }],
    [{ name: 'タケオ', voice: 'takeo_023', text: '安心しな！最初は俺がついていくからな！' }],
    [{ name: 'タケオ', voice: 'takeo_024', text: 'なかまが増えたら、パーティの並び順も見直してみるといいぞ。' }],
  ],
  takeoHintsMid: [
    [{ name: 'タケオ', voice: 'takeo_025', text: 'わがしのしまにも 渡れるようになったか。気をつけて行くんだぞ。' }],
  ],
  takeoHintsLate: [
    [{ name: 'タケオ', voice: 'takeo_026', text: 'ここまで来るとは、たいしたもんだ。' }],
    [{ name: 'タケオ', voice: 'takeo_027', text: 'お前になら、話してもいいかもしれんな。いや……まだ早いか。まぁ話すことも特にないがな' }],
    [{ name: 'タケオ', voice: 'takeo_028', text: '海の底には、まだ誰も知らんことが 眠っておるものだ。' }],
  ],

  // 2026/12/03 追加: ムキムキマン(船の整備士)の会話。タケオが紹介する(初回のみ)。
  // mukimukiIntroTakeo: タケオが島にいるときの紹介。mukimukiIntroSelf: タケオが島を
  // 離れたあと(ステージ4の後日談のあと)の自己紹介。mukimukiBeforeTakeo: タケオに
  // まだ会っていないときに話しかけた場合(フラグは立てず、タケオの紹介は後日に残す)。
  mukimukiIntroTakeo: [
    { name: 'タケオ', voice: 'takeo_077', text: 'あ、紹介するよ。こいつが船の整備士、ムキムキマンだ！' },
    { name: 'ムキムキマン', voice: 'mukimuki_intro_01', text: 'おう！ 俺がムキムキマンだ！ この船の面倒は 俺にまかせな！' },
    { name: 'タケオ', voice: 'takeo_078', text: '船のことなら、あいつに聞けば間違いない。……筋肉のことは聞くなよ？' },
    { name: 'ムキムキマン', voice: 'mukimuki_intro_02', text: '筋肉のことも聞いていいぞ！ 船も筋肉も、磨けば光るんだ！' },
  ],
  mukimukiIntroSelf: [
    { name: 'ムキムキマン', voice: 'mukimuki_intro_03', text: 'おう、新入りか。俺はムキムキマン。船の整備士だ！' },
    { name: 'ムキムキマン', voice: 'mukimuki_intro_04', text: 'この船の面倒は俺が見てる。タケオは今いないが、船のことなら俺に聞け！' },
  ],
  mukimukiBeforeTakeo: [
    { name: 'ムキムキマン', text: 'おう、新入りか。俺はムキムキマン。船の整備士だ！' },
    { name: 'ムキムキマン', text: 'タケオにまだ会ってないのか？ まずはあいつに話を聞くんだな。船のことは、そのあと俺に聞け！' },
  ],
  mukimukiLines: [
    [{ name: 'ムキムキマン', voice: 'mukimuki_ship_02', text: '船の調子はバッチリだ！ ……たまに、きしむ音がするのが気になるがな。' }],
    [{ name: 'ムキムキマン', text: '筋肉は裏切らない。船も同じだ。毎日磨いてりゃ、嵐だってへっちゃらさ！' }],
    [{ name: 'ムキムキマン', voice: 'mukimuki_ship_03', text: 'この船、けっこう古いんだ。でもな、俺の手にかかれば まだまだ現役だぜ！' }],
    [{ name: 'ムキムキマン', voice: 'mukimuki_ship_04', text: '島が広がったら、もっといい船着き場を作ってやるよ。……そのうちな。' }],
    [{ name: 'ムキムキマン', text: 'タケオとは長い付き合いだ。あいつ、昔はもっとムキムキだったんだぜ？' }],
    // 2026/12/19 追加: 出迎え・見送り・クリア後の声かけ(桜餅の出迎えとは別に、
    // 話しかけたときの日常セリフとして出す。録音が届くまで無音)
    [{ name: 'ムキムキマン', voice: 'mukimuki_welcome_01', text: 'おう！ おかえり！ 待ってたぞ！' }],
    [{ name: 'ムキムキマン', voice: 'mukimuki_welcome_02', text: '無事でよかったぞ！ 顔色もいいな！' }],
    [{ name: 'ムキムキマン', voice: 'mukimuki_sendoff_01', text: '行ってこい！ 背中を押してやる！' }],
    [{ name: 'ムキムキマン', voice: 'mukimuki_sendoff_02', text: '深呼吸して、胸を張っていけ！' }],
    [{ name: 'ムキムキマン', voice: 'mukimuki_clear_01', text: 'やったな！ お祝いに腕立てだ！' }],
    [{ name: 'ムキムキマン', voice: 'mukimuki_clear_02', text: '見事だったぞ！ 島のみんなも喜んでる！' }],
    // 2026/12/19 追加: 録音台本の日常セリフ29〜38行目
    [{ name: 'ムキムキマン', voice: 'mukimuki_daily_01', text: 'おう！ 調子はどうだ？' }],
    [{ name: 'ムキムキマン', voice: 'mukimuki_daily_02', text: 'いい動きだ！ 軽やかだな！' }],
    [{ name: 'ムキムキマン', voice: 'mukimuki_daily_03', text: 'へこたれるなよ！ 俺がついてる！' }],
    [{ name: 'ムキムキマン', voice: 'mukimuki_daily_04', text: 'おお！ びっくりしたぞ！' }],
    [{ name: 'ムキムキマン', voice: 'mukimuki_daily_05', text: 'はっはっは！ 腹筋が痛い！' }],
    [{ name: 'ムキムキマン', voice: 'mukimuki_daily_06', text: '筋肉は裏切らない！ 毎日鍛えよう！' }],
    [{ name: 'ムキムキマン', voice: 'mukimuki_daily_07', text: 'よく食べ、よく動け！ それが一番だ！' }],
    [{ name: 'ムキムキマン', voice: 'mukimuki_daily_08', text: 'おなかすいたな！ 何か食べよう！' }],
    [{ name: 'ムキムキマン', voice: 'mukimuki_daily_09', text: 'たんぱく質は大事だぞ！ しっかり食べような！' }],
    [{ name: 'ムキムキマン', voice: 'mukimuki_daily_10', text: '今日も鍛えるぞ！ スクワットからだ！' }],
  ],

  // きなこNPCの会話は 2026/12/08 のNPC撤去で削除した(レシピはタケオ経由)。

  // 2026/12/03 追加: 島の拡張D(ムキムキマンに2000G払って島を広げる)。
  mukimukiExpansionOffer: [
    { name: 'ムキムキマン', text: 'おう！ ちょうどいいところに来たな。島をもっと広げたくないか？' },
    { name: 'ムキムキマン', text: '俺の腕にかかれば、島の外側を 2000コイン で広げてやれるぜ！ 新しいデコスポットも増えるぞ！' },
  ],
  mukimukiExpansionBuilding: [
    { name: 'ムキムキマン', voice: 'mukimuki_expansion_01', text: 'よーし、まかせとけ！ 今から工事を始めるぞ！' },
    { name: 'ムキムキマン', text: '（ガンガン！ ドンドン！）……おう、見てろよ。島が広がるぞ！' },
  ],
  mukimukiExpansionDone: [
    { name: 'ムキムキマン', text: '完成だ！ 島が広がったぞ！' },
    { name: 'ムキムキマン', text: '外側に新しいデコスポットが3か所できた。好きな家具を置いてみな！' },
    { name: 'ムキムキマン', text: 'ついでに船も整備しといたぜ。帆を大きくして、旗も立派なのに替えたからな！' },
  ],

  // 2026/12/03 追加(da): ムキムキマンの仲間化ルート。タンパク質の仲間10体を
  // 全員集めたら1対1のボス戦に挑戦でき、勝つと仲間になる。
  // %MISSING% は話しかけ側で未収集のタンパク質仲間の名前に置換する。
  mukimukiProteinHint: [
    { name: 'ムキムキマン', text: 'おう、聞いたか？ 俺はな、たんぱく質の仲間を10体そろえたヤツとだけ、勝負するんだ。' },
    { name: 'ムキムキマン', text: 'あと %MISSING% が足りねえな。そいつらを仲間にして、また来い！' },
    { name: 'ムキムキマン', text: 'たんぱく質の仲間ってのは、カニマンやハンバーグ小僧みたいな、筋肉のもとになるヤツらだぜ。' },
  ],
  mukimukiChallengeOffer: [
    { name: 'ムキムキマン', text: 'おお……！ たんぱく質の仲間10体、全部そろえたな！' },
    { name: 'ムキムキマン', text: '約束だ。俺と1対1で勝負だ！ 勝ったら、俺がお前の仲間になってやる！' },
    { name: 'ムキムキマン', text: 'ただし、仲間は連れて行けねえ。お前ひとりで来い。負けても、何度でも挑めるぜ！' },
  ],
  mukimukiChallengeStart: [
    { name: 'ムキムキマン', text: 'よーし、かかってこい！ 俺の筋肉、なめんなよ！' },
  ],
  mukimukiChallengeWin: [
    { name: 'ムキムキマン', text: '……ぐっ！ 負けた……！' },
    { name: 'ムキムキマン', text: '約束は約束だ。今日から俺も、お前の仲間だ！ 船の整備も、戦いも、まかせとけ！' },
  ],
  mukimukiJoinedLines: [
    [{ name: 'ムキムキマン', text: '仲間になったからには、手を抜かねえぞ！ 筋肉は裏切らないからな！' }],
    [{ name: 'ムキムキマン', text: '船の整備も戦いも、どっちも俺の仕事だ。どんどん頼ってくれ！' }],
    [{ name: 'ムキムキマン', text: 'たんぱく質をしっかり食って、筋肉を育てるんだぜ！' }],
  ],

  // 2026/12/03 追加: ログインボーナス7日目の紹介。7日目のダイヤ5はそのまま残し、
  // 受け取ったときにタケオがイベントステージを紹介する。
  loginBonusDay7Intro: [
    { name: 'タケオ', voice: 'takeo_064', text: '7日目だな！ 毎日来てくれて、ありがとうよ！' },
    // 2026/12/07: オアシス削除に伴い文面を変更。旧ボイス(takeo_065/066)は旧文面のため
    // 再録音まで無音の扱いにしている (配線自体は残す。voice.ts の無音集合を参照)
    { name: 'タケオ', voice: 'takeo_065', text: '実はな、いい知らせがある。海の向こうには「イベントステージ」って場所があるんだ。' },
    { name: 'タケオ', voice: 'takeo_066', text: 'カビ海賊の難破船とか、変わった場所ばかりらしい。クリアすると野いちごや木の実が手に入るそうだ。' },
    { name: 'タケオ', voice: 'takeo_067', text: 'ステージ選択の「イベント」タブから行けるから、気が向いたら寄ってみな！' },
  ],

  // 2026/08/02 追加、2026/08/03 復元: 釣った魚をタケオに渡した時の反応(好感度が上がるほどセリフが変わる)
  takeoFishGiftEarly: [
    { name: 'タケオ', voice: 'takeo_035', text: 'お、魚か！ありがとよ。……お前、なかなか見所あるな。' },
  ],
  takeoFishGiftMid: [
    { name: 'タケオ', voice: 'takeo_036', text: 'また持ってきてくれたのか。……おれも、もらい甲斐があるってもんよ。' },
  ],
  takeoFishGiftLate: [
    { name: 'タケオ', voice: 'takeo_037', text: '……何度も何度も、律儀なやつだ。悪い気はせんな。' },
  ],
  // 2026/10/13 追加: レア魚(ブリ・マグロなど)を渡した時の特別なセリフ。
  // %FISH% は getTakeoFishGiftLines() 内で実際の魚名に置換する。
  takeoFishGiftRare: [
    { name: 'タケオ', voice: 'takeo_038', text: '%FISH%だと……！？こいつは珍しい。……お前、相当やるな。' },
  ],
  // 2026/12/05 追加(会話選択肢パイロット④): 魚を贈ったとき、反応会話の前に差し込む選択肢。
  // どの返事でも好感度(takeoAffinity)の増え方は同じで、変わるのは会話だけ。
  // マイルストーン到達時は出さない(節目の会話をそのまま主役にする)。
  takeoFishGiftChoice: [
    { name: 'タケオ', voice: 'takeo_031', text: 'おっ、その魚……まさか、おれにくれるのか？' },
    {
      choiceTitle: 'タケオへの へんじ',
      choicePrompt: 'なんて言って渡す？',
      choice: [
        { label: 'いつものお礼です、どうぞ', tone: 'serious', lines: [
          { name: 'あなた', text: 'いつも助けてくれるお礼です。受け取ってください。' },
          { name: 'タケオ', voice: 'takeo_032', text: 'かたじけない……！ 旅の相棒に、そう言ってもらえるとはな。' },
        ]},
        { label: '食べきれないので、どうぞ', tone: 'normal', lines: [
          { name: 'あなた', text: 'たくさん釣れて、食べきれないんです。よかったら、どうぞ。' },
          { name: 'タケオ', voice: 'takeo_033', text: 'おお、ありがたい！ 今夜の味噌汁が楽しみじゃ。' },
        ]},
        { label: '特大サイズですよ！', tone: 'funny', lines: [
          { name: 'あなた', text: '見てください、この大きさ！ 特大サイズですよ！' },
          { name: 'タケオ', voice: 'takeo_034', text: 'ほほう、見事な大きさじゃ！ ありがたく頂くぞ。' },
        ]},
      ],
    },
  ],

  // 2026/08/19 追加: 好感度がTAKEO_RECRUIT_FISH_THRESHOLDに初めて到達した瞬間だけの特別な会話。
  // (正式加入とは別。あくまで「魚を渡し続けたご褒美」の一回きりイベント)
  takeoAffinityMilestone: [
    { name: 'タケオ', voice: 'takeo_039', text: 'お前……よくもまあ、これだけ魚を運んでくれたな。' },
    { name: 'タケオ', voice: 'takeo_040', text: '礼だ、受け取っとけ。……次会う時も、期待しとるぞ。' },
  ],
  // タケオが恒久的な仲間になる瞬間の会話
  takeoRecruited: [
    { name: 'タケオ', voice: 'takeo_141', text: '……決めた。お前についていくとするか。' },
    { name: 'タケオ', voice: 'takeo_142', text: '海のことなら おれに任せろ。荒れた海の読み方も、腐った魚の見分け方もな。' },
    { name: 'システム', text: 'タケオが なかまに くわわった！' },
  ],

  /* -------------------------------------------------------
     桜餅 ステージ2村での初登場 (2026/08/14 追加)
     どうぐや開店前、行商人として一度だけ挨拶し、きずぐすりを1つ渡す。
     2回目以降は短いヒント行をランダムに返す(タケオのヒント行と同じ形式)。
  ------------------------------------------------------- */
  stage2MeetSweetPotato: [
    { name: '桜餅', text: '……あなた、タケオの言ってた子だ。' },
    { name: 'あなた', text: 'え、タケオさんの知り合いですか？' },
    { name: '桜餅', text: '……うん。行商で島々まわってるの。今度、あなたの島に道具屋でも開こうかと思ってて。' },
    { name: '桜餅', text: '……はい、これ。おまけ。' },
    { name: 'システム', text: 'きずぐすりを 1つ もらった！' },
    '桜餅は そう言うと、道具箱を しまいなおして 立ち去っていった。',
  ],
  stage2SweetPotatoHints: [
    [{ name: '桜餅', text: '……この先の森、ジンジャーブレッド将軍の手下が うろついてるみたい。門番の羊羹将軍にも気をつけて。' }],
  ],
  sweetPotatoIslandAfterJoin: [
    { name: '桜餅', text: '……おかえり。今日は、お店番じゃなくて……仲間として、あなたを迎えたかったの。' },
    { name: 'あなた', text: 'お店も旅も、どっちも桜餅だよ。' },
    { name: '桜餅', text: '……ふふ。じゃあ、帰ってこられる場所を、ちゃんと守らなきゃね。' },
  ],
  takeoWithSweetPotato: [
    [{ name: 'タケオ', voice: 'takeo_029', text: '桜餅、無理して笑ってねぇか？' }, { name: '桜餅', text: '……少しだけ。でも、今は隣にいてくれるから大丈夫。' }],
    [{ name: '桜餅', text: 'タケオさん、魚の見分け方……今度、教えてください。' }, { name: 'タケオ', voice: 'takeo_030', text: 'おう。お前さんには特別に、いい魚の見分け方を教えてやるよ。' }],
  ],

  // 2026/08/14 追加: 食材合成屋が解放されて初めて近づいたときの説明会話
  fusionShopExplainTakeo: [
    { name: 'タケオ', voice: 'takeo_051', text: 'お前がここまで ずいぶん探検して回ったからな……その頑張りが、こんな新しい店まで 呼び込んだのかもな。' },
    { name: 'タケオ', voice: 'takeo_052', text: 'おっ、ここが新しくできた「食材合成屋」だ！ ムキムキマンが 仕切ってるお店だぜ。' },
    { name: 'タケオ', voice: 'takeo_053', text: 'なかまを 2体えらんで かけあわせると、あたらしいなかまが 1体うまれるんだと。' },
    { name: 'タケオ', voice: 'takeo_054', text: 'ただし、かけあわせた2体は そのまま いなくなっちまう。プレゼントで 育てた分も 引き継がれないから、よく考えて選べよ！' },
    { name: 'タケオ', voice: 'takeo_055', text: '運が良けりゃ レア度の高いやつも うまれてくるらしいぜ。一回 試してみるといい！' },
  ],
  fusionShopExplainSweetPotato: [
    { name: '桜餅', text: 'あなたが ここまで がんばって探検したから、こんな店まで できたのかもね。' },
    { name: '桜餅', text: '……ここが 新しくできた「食材合成屋」だよ。ムキムキマンが お店番をしてるみたい。' },
    { name: '桜餅', text: 'なかまを 2体えらんで かけあわせると、あたらしいなかまが うまれるんだって。' },
    { name: '桜餅', text: 'かけあわせた 2体は いなくなっちゃうから……よく考えて えらんでね。プレゼントで 育てた分も 引き継がれないんだって。' },
    { name: '桜餅', text: 'たまに、すごく強い子が うまれることも あるんだって。ふふ、たのしみだね。' },
  ],

  // 2026/08/14 追加: 食材合成屋に初めて入ったとき、店主ムキムキマンによるお店の説明
  // (コイン消費量はFUSION_COST_COINSを直接埋め込みたいので、実際の行はgetFusionShopMerchantIntroLines()で組み立てる)
  fusionShopMerchantIntro: [
    { name: 'ムキムキマン', text: 'おう！ いらっしゃい！ ここは食材合成のお店、店主は俺、ムキムキマンだ！' },
    { name: 'ムキムキマン', text: '食材を かきまぜて 新しいものを うみだすのが とくいなんだ。なかまだって、その通りだぞ！' },
    { name: 'ムキムキマン', text: 'カウンターで なかまを 2体えらんで かけあわせると、あたらしいなかまが 1体うまれるんだ。' },
    { name: 'ムキムキマン', text: '__FUSION_COST_LINE__' },
    { name: 'ムキムキマン', text: 'さあ、どんな子が うまれるか、いっしょに ためしてみようぜ！' },
  ],

  // 2026/08/14 追加: どうぐやに初めて入ったとき、桜餅本人による自己紹介+お店の説明
  itemShopMerchantIntro: [
    { name: '桜餅', text: '……いらっしゃい。ここの お店番をしてる、桜餅です。' },
    { name: '桜餅', text: 'きずぐすりや 蘇生アイテム、MPのくすり、つりざおなんかを 置いてるよ。' },
    { name: '桜餅', text: '装備してる頭防具や 服も、いらなくなったら ここで売れるからね。' },
    { name: '桜餅', text: '旅の途中で こまったことがあったら、いつでも のぞいてね。' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: '桜餅への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: 'よろしくお願いします！', tone: 'serious', lines: [
          { name: 'あなた', text: 'よろしくお願いします！' },
          { name: '桜餅', text: 'ふふ、元気ね。困ったらいつでも寄ってね。' },
        ]},
        { label: 'ありがとう', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとう。' },
          { name: '桜餅', text: 'どういたしまして。旅の無事を祈ってるわ。' },
        ]},
        { label: '試食、ありますか？', tone: 'funny', lines: [
          { name: 'あなた', text: '試食、ありますか？' },
          { name: '桜餅', text: 'あら、食いしん坊さん。……おまけに、飴をひとつどうぞ。' },
        ]},
      ],
    },
  ],

  // 2026/08/14 追加: ダイヤショップに初めて入ったとき、店主ムキムキマンによるお店の説明
  diamondShopMerchantIntro: [
    { name: 'ムキムキマン', text: 'おう！ いらっしゃい！ ここは ダイヤ専門の ちょっと特別なお店だ。店主は俺、ムキムキマン！' },
    { name: 'ムキムキマン', text: 'ここでは 「もういっかい！」っていう、弁当につめるのに しっぱいしたとき その場でもう一度 なげなおせる特別なアイテムを 売ってるんだ。' },
    { name: 'ムキムキマン', text: 'ダイヤは なかなか手に入らないから、ここぞという時に つかってくれ！' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'ムキムキマンへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '大事に使います！', tone: 'serious', lines: [
          { name: 'あなた', text: '大事に使います！' },
          { name: 'ムキムキマン', text: 'おう、その心意気だ！ ここぞという時に使ってくれ！' },
        ]},
        { label: '分かりました', tone: 'normal', lines: [
          { name: 'あなた', text: '分かりました。' },
          { name: 'ムキムキマン', text: 'よしよし。ダイヤは貴重だからな！' },
        ]},
        { label: '筋肉、すごいですね', tone: 'funny', lines: [
          { name: 'あなた', text: '筋肉、すごいですね。' },
          { name: 'ムキムキマン', text: 'はっはっは！ よく見てるな！ 筋肉は裏切らないぞ！' },
        ]},
      ],
    },
  ],
};

/** 魚をタケオに渡した時の会話行を、好感度(渡した回数)に応じて返す (2026/08/02 追加、2026/08/03 復元) */
function getTakeoFishGiftLines(affinity: number, rareFishName?: string): DialogueLine[] {
  // 2026/10/13 追加: レア魚(ブリ・マグロなど)が渡された時は専用セリフを優先する
  if (rareFishName && STORY.takeoFishGiftRare) {
    return (STORY.takeoFishGiftRare as { name: string; text: string }[]).map(line => ({
      ...line,
      text: line.text.replace('%FISH%', rareFishName),
    }));
  }
  if (affinity <= 2) return STORY.takeoFishGiftEarly;
  if (affinity <= 4) return STORY.takeoFishGiftMid;
  return STORY.takeoFishGiftLate;
}

/** 配列からランダムに1つ選ぶ */
function pickRandomStoryLine(arr: DialogueLine[]): DialogueLine {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

/** タケオさんに話しかけたときの会話行を返す (初対面/進行度に応じて変わる) */
function getTakeoLines(): DialogueLine[] | DialogueLine {
  if (typeof storyFlags !== 'undefined' && storyFlags.sweetPotatoJoined && STORY.takeoWithSweetPotato) {
    return pickRandomStoryLine(STORY.takeoWithSweetPotato);
  }
  if (!storyFlags.metTakeo) {
    storyFlags.metTakeo = true;
    if (typeof window.saveGame === 'function') window.saveGame(false);
    return STORY.takeoFirstMeeting;
  }
  // 2026/12/08 付け替え: きなこNPC撤去に伴い、レシピ「きなこだんご」は
  // タケオに話しかけたときに一度だけ教わる形にした(metKinako を「贈り物済み」印に流用)。
  if (!storyFlags.metKinako) {
    storyFlags.metKinako = true;
    if (typeof window.unlockRecipe === 'function') window.unlockRecipe('きなこだんご', 'タケオに教わった');
    if (typeof window.saveGame === 'function') window.saveGame(false);
  }
  const stagesList = window.STAGES;
  const stage2Unlocked = typeof stagesList !== 'undefined' && !!stagesList.find((s: any) => s.no === 2 && s.unlocked);
  if (!stage2Unlocked) return pickRandomStoryLine(STORY.takeoHintsEarly);

  const stage3Unlocked = typeof stagesList !== 'undefined' && !!stagesList.find((s: any) => s.no === 3 && s.unlocked);
  if (!stage3Unlocked) return pickRandomStoryLine(STORY.takeoHintsMid);

  return pickRandomStoryLine(STORY.takeoHintsLate);
}

/** ムキムキマンに話しかけたときの会話行を返す (ランダムに1行) */
function getMukimukiLines(): DialogueLine[] | DialogueLine {
  return pickRandomStoryLine(STORY.mukimukiLines);
}

/** 2026/12/03 追加(da): 仲間になった後のムキムキマンの会話行を返す (ランダムに1行) */
function getMukimukiJoinedLines(): DialogueLine[] | DialogueLine {
  return pickRandomStoryLine(STORY.mukimukiJoinedLines);
}

/**
 * ムキムキマンへの初回の話しかけで出す紹介会話を決める (2026/12/03 追加)。
 * @returns null なら紹介は済みで通常会話へ。once=false のときはフラグを立てずに
 *          その場の会話だけ流す(タケオにまだ会っていない場合。タケオの紹介は後日に残す)。
 */
function getMukimukiIntroLines(flags: Record<string, boolean>): { lines: DialogueLine[]; once: boolean } | null {
  if (!flags || flags.seenMukimukiIntro) return null;
  // 2026/12/03 修正(小バグ): タケオに会う前の自己紹介も一度だけにする。
  // 以前は once:false でフラグが立たず、タケオに会うまで毎回同じ紹介が流れた。
  // タケオに会ったあとの紹介(seenMukimukiIntro)は別フラグなので、そちらは今まで通り流れる。
  if (!flags.metTakeo) return flags.seenMukimukiBeforeTakeo ? null : { lines: STORY.mukimukiBeforeTakeo, once: false };
  if (!flags.seenTakeoCurseAftermath) return { lines: STORY.mukimukiIntroTakeo, once: true };
  return { lines: STORY.mukimukiIntroSelf, once: true };
}

/** 初回だけ島・戦闘のチュートリアルを表示する。 */
let takeoIslandTutorialInProgress: boolean = false;
function showTakeoIslandTutorial(): boolean {
  if (typeof storyFlags === 'undefined' || storyFlags.seenTakeoIslandTutorial || takeoIslandTutorialInProgress) return false;
  takeoIslandTutorialInProgress = true;
  const lockEl = document.getElementById('takeo-tutorial-lock');
  if (lockEl) lockEl.classList.add('active');
  if (typeof window.saveGame === 'function') window.saveGame(false);
  // 2026/12/26修正(周DB): 会話中にセーブ置き換え・はじめからで冒険が
  // 替わったら、置き換え後の冒険へ済みフラグ・実習ツアー開始を持ち込まない
  // (進行中フラグとロックだけは必ず解く)。
  const tutorialStoryFlags = storyFlags;
  showDialogue(STORY.takeoIslandTutorial, () => {
    takeoIslandTutorialInProgress = false;
    if (lockEl) lockEl.classList.remove('active');
    if (typeof storyFlags === 'undefined' || storyFlags !== tutorialStoryFlags) return;
    storyFlags.seenTakeoIslandTutorial = true;
    if (typeof window.saveGame === 'function') window.saveGame(false);
    // 2026/08/17 変更: 短い操作説明の後は、施設を実際に歩いて回る実習ツアーへつなげる
    // (旧仕様: 港だけへの単発誘導)
    if (typeof window.startIslandTutorialTour === 'function') window.startIslandTutorialTour();
  });
  return true;
}

/**
 * ステージ2村で桜餅に話しかけたときの会話行を返す (2026/08/14 追加)。
 * 初対面時のみ自己紹介+きずぐすり贈呈、2回目以降はランダムなヒント行を返す。
 */
function getStage2SweetPotatoLines(): DialogueLine[] | DialogueLine {
  if (!storyFlags.metSweetPotatoStage2) {
    storyFlags.metSweetPotatoStage2 = true;
    if (typeof window.consumables !== 'undefined') window.consumables.potion++;
    if (typeof window.updateInventoryUI === 'function') window.updateInventoryUI();
    if (typeof window.saveGame === 'function') window.saveGame(false);
    return STORY.stage2MeetSweetPotato;
  }
  return pickRandomStoryLine(STORY.stage2SweetPotatoHints);
}

/**
 * 店が解放されたあと、島に戻って最初に流れる紹介会話 (2026/10/23 追加)。
 * 以前は解放を小さなトースト(クリア画面の最中)で知らせるだけで、島に戻ると建物が黙って増えていた。
 * 話し手は、タケオが島にいる間はタケオ、ステージ4の「呪いの後日談」で島を離れたあとは(食材合成屋の説明と同じく)
 * 桜餅。ステージ4クリア直後に開くダイヤショップは、ちょうどこの切り替わりの時期にあたる。
 * 方角は、島の広場を手前(主人公の後ろのカメラ)から見たもの: どうぐや=右手 / 食材合成屋=左手 / ダイヤショップ=奥。
 */
// 2026/12/06 変更(タケオのボイス): takeo側の各行に台本ID(voice)を付けた
const SHOP_REVEAL_TEXT: Record<string, { takeo: { text: string; voice: string }[]; sweet: string[] }> = {
  itemShop: {
    takeo: [
      { text: 'おっ、広場の右手に 新しい店が できてるぞ！ 光の柱が 立ってるだろ？', voice: 'takeo_043' },
      { text: 'あれが「どうぐや」だ。回復薬や 釣りの道具、島のかざりを コインで 買えるらしい。', voice: 'takeo_044' },
      { text: 'いらなくなった 装備は 売ることも できるみたいだぜ。さっそく のぞいてみろよ！', voice: 'takeo_045' },
    ],
    sweet: [
      '……広場の右手に、新しいお店が できてるよ。光の柱が 立ってるところ。',
      'あれが「どうぐや」。回復薬や 釣りの道具、島のかざりが コインで 買えるんだって。',
      'いらなくなった 装備は 売ることも できるみたい。ちょっと のぞいてみよっか。',
    ],
  },
  diamondShop: {
    takeo: [
      { text: 'お、見ろよ。広場の奥に 見なれない店が できてるぞ！ 光の柱の ところだ。', voice: 'takeo_046' },
      { text: 'あれは「ダイヤショップ」。ダイヤを使って 買い物する、ちょっと特別な店らしい。', voice: 'takeo_047' },
      // 2026/12/06: 「弁当につめる」改名で文言変更。takeo_048 は再録音まで voice.ts 側で無音
      { text: '弁当につめるのに しっぱいしても その場でもう一度 なげなおせる「もういっかい！」が 売ってるんだと。ダイヤは貴重だから、ここぞという時に 使えよ！', voice: 'takeo_048' },
    ],
    sweet: [
      '……広場の奥に、見なれないお店が できてるよ。光の柱の ところ。',
      'あれが「ダイヤショップ」。ダイヤで 買い物をする、ちょっと特別なお店なんだって。',
      '弁当につめるのに しっぱいしても その場でもう一度 なげなおせる「もういっかい！」が 売ってるみたい。ダイヤは貴重だから、ここぞという時に ね。',
    ],
  },
  fusionShop: {
    takeo: [
      { text: '広場の左手に 新しい店が できてるぞ！ 光の柱が 立ってる所だ。', voice: 'takeo_049' },
      { text: 'あれは「食材合成屋」。近づいたら、くわしく 教えてやるよ。', voice: 'takeo_050' },
    ],
    sweet: [
      '……広場の左手に、新しいお店が できてるよ。光の柱の ところ。',
      'あれは「食材合成屋」。近づいたら、わたしが くわしく 説明するね。',
    ],
  },
};


/** 店の紹介会話を返す。タケオがまだ島にいればタケオ、いなければ桜餅が話す */
function getShopRevealLines(shopId: string): DialogueLine[] {
  const t = SHOP_REVEAL_TEXT[shopId];
  if (!t) return [];
  const takeoAway = typeof storyFlags !== 'undefined' && !!storyFlags.seenTakeoCurseAftermath;
  const name = takeoAway ? '桜餅' : 'タケオ';
  if (takeoAway) return t.sweet.map(text => ({ name, text }));
  return t.takeo.map(e => ({ name, text: e.text, voice: e.voice }));
}

/**
 * 食材合成屋が解放されたとき、初めて近づいたタイミングで1度だけ表示する説明会話。
 * (2026/08/14 追加) 基本はタケオが説明するが、タケオがすでに島を離れている
 * (storyFlags.seenTakeoCurseAftermath === true) 場合は、代わりに桜餅が説明する。
 */
function getFusionShopExplainLines(): DialogueLine[] {
  const takeoAway = typeof storyFlags !== 'undefined' && storyFlags.seenTakeoCurseAftermath;
  if (takeoAway) {
    return STORY.fusionShopExplainSweetPotato;
  }
  return STORY.fusionShopExplainTakeo;
}

/**
 * 食材合成屋に初めて入ったときの、店主ムキムキマンのお店の説明会話を返す。
 * (2026/08/14 追加) コイン消費量(FUSION_COST_COINS)を実際の値に差し込んで返す。
 */
function getFusionShopMerchantIntroLines(): DialogueLine[] {
  const cost = (typeof window.FUSION_COST_COINS !== 'undefined') ? window.FUSION_COST_COINS : 80;
  return STORY.fusionShopMerchantIntro.map((line: any) => {
    if (line.text === '__FUSION_COST_LINE__') {
      return { name: line.name, text: `コインを ${cost}枚もらうかわりに、かけあわせた2体は いなくなっちゃうから……そこだけ 注意してくれ！ プレゼントで 育てた分も 引き継がれないからな！` };
    }
    return line;
  });
}

/** ステージ番号からボス戦前の会話行を取得する。無ければnull */
function getBossIntroLines(stageNo: number): DialogueLine[] | null {
  return STORY[`stage${stageNo}BossIntro`] || null;
}

/** 2026/12/13追加: 裏ボスおこげ龍の登場・勝利セリフ(ステージ16ボスとは別) */
function getDragonIntroLines(): DialogueLine[] | null {
  return STORY.stage16DragonIntro || null;
}
function getDragonVictoryLines(): DialogueLine[] | null {
  return STORY.stage16DragonVictory || null;
}
window.getDragonIntroLines = getDragonIntroLines;
window.getDragonVictoryLines = getDragonVictoryLines;
/** 2026/12/13追加: 裏ボス ロックゴーレムの登場・勝利セリフ(ステージ12ボスとは別) */
function getGolemIntroLines(): DialogueLine[] | null {
  return STORY.stage12GolemIntro || null;
}
function getGolemVictoryLines(): DialogueLine[] | null {
  return STORY.stage12GolemVictory || null;
}
window.getGolemIntroLines = getGolemIntroLines;
window.getGolemVictoryLines = getGolemVictoryLines;

/**
 * ステージ10のEXボス用の短い導入(2026/12/03 追加)。
 * EXボスは繰り返し戦う相手なので、登場演出＋ボスの一行だけにする。
 * 会話はEXボスごとに初回のみ(showDialogueOnce のフラグは battle-ui.ts 側で exIdx ごとに分ける)。
 */
function getExBossIntroLines(exIdx: number): DialogueLine[] {
  const ex = (typeof EX_STAGES !== 'undefined') ? EX_STAGES[exIdx] : null;
  if (!ex) return [];
  // 2026/12/09 追加(会話選択肢の拡大): 試練ボスの登場時も3トーンで返事を選ぶ
  return [
    { name: ex.name, text: '怒りの姿で、もう一度 戦わせてもらうぞ！' },
    {
      choiceTitle: ex.name + 'への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '全力でいきます！', tone: 'serious', lines: [
          { name: 'あなた', text: '全力でいきます！' },
          { name: ex.name, text: 'ほう……その覚悟、試してやろう！' },
        ]},
        { label: 'よろしくお願いします', tone: 'normal', lines: [
          { name: 'あなた', text: 'よろしくお願いします。' },
          { name: ex.name, text: 'うむ。礼儀正しい挑戦者は、歓迎するぞ。' },
        ]},
        { label: '怒りの姿、かっこいい！', tone: 'funny', lines: [
          { name: 'あなた', text: '怒りの姿、かっこいい！' },
          { name: ex.name, text: 'な……！ 褒めても、手加減はせんぞ！' },
        ]},
      ],
    },
  ];
}
window.getExBossIntroLines = getExBossIntroLines;

/**
 * ボス再戦時の短いセリフ(2026/12/17 追加、ユーザー要望)。
 * 一度倒したボスにもう一度挑むとき、初回会話は繰り返さず、
 * 「またおまえはここにきたのか」系の一言を各ボスの性格で返す。
 * 出す条件(撃破記録があること)は battle-ui.ts 側で判定する。
 */
const BOSS_REMATCH_LINES: Record<number, DialogueLine[]> = {
  1: [
    { name: 'バースデーケーキ王', text: 'また来たのか！ 余の眠りを、何度も妨げるでない！' },
    { name: 'あなた', text: 'もう一度、勝負をお願いします！' },
  ],
  2: [
    { name: 'ジンジャーブレッド将軍', text: 'ふむ……また参ったか、旅人。よかろう、相手をしよう。' },
    { name: 'あなた', text: 'よろしくお願いします！' },
  ],
  3: [
    { name: 'ココナッツ大将軍', text: 'ほう……また来たか。殻の硬さは、伊達ではないぞ。' },
    { name: 'あなた', text: 'その硬さ、確かめに来ました！' },
  ],
  4: [
    { name: 'ケガ二マン', text: 'また来たのか。カニ軍団の縄張りは、そう簡単には通さんぞ。' },
    { name: 'あなた', text: 'もう一度、通してもらいます！' },
  ],
  5: [
    { name: 'ぷかぷかいか', text: 'また来てくれたんだな。力試しは、何度でも歓迎するぞ。' },
    { name: 'あなた', text: '修行の成果、見てください！' },
  ],
  6: [
    { name: 'クラーケン大王', text: 'ほう……また迷いこんできたか、小さき客人よ。' },
    { name: 'あなた', text: '今度も、腰を据えていきます！' },
  ],
  7: [
    { name: 'ブリトーファイター', text: 'バモス！ また来たな、挑戦者！' },
    { name: 'あなた', text: '熱い勝負、もう一度お願いします！' },
  ],
  8: [
    { name: 'まるパンファイター', text: 'おう、また来たな！ トレーニングの続きだ！' },
    { name: 'あなた', text: 'よろしくお願いします！' },
  ],
  9: [
    { name: 'カニロード', text: '……また来たか、ちいさき者よ。覚悟は、できているか。' },
    { name: 'あなた', text: 'できています。いきます！' },
  ],
  11: [
    { name: 'バーガーファイター', text: 'また来たか。独占をやめたわけではないぞ。' },
    { name: 'あなた', text: '分け合う心、思い出してください！' },
  ],
  12: [
    { name: 'マロンライダー', text: 'また来たのか！ 俺様の財布は、誰にも渡さんぞ！！！' },
    { name: 'あなた', text: '財布は取りません。勝負です！' },
  ],
  13: [
    { name: 'ダークモンブラン', text: 'あら、また来たのね♪ 甘い勝負、もう一度しましょう。' },
    { name: 'あなた', text: '負けません！' },
  ],
  14: [
    { name: 'キーンとひめ', text: 'あら、またいらっしゃい。冷やしておいた勝負、始めましょう？' },
    { name: 'あなた', text: 'お願いします！' },
  ],
  15: [
    { name: 'パンプキンナイト', text: 'また来たか。ここは通さぬ、と言ったはずじゃ！' },
    { name: 'あなた', text: 'もう一度、挑ませてください！' },
  ],
  16: [
    { name: 'わたあめおばけ', text: 'ようこそ、また龍の谷へ。熱い歓迎を用意しているよ。' },
    { name: 'あなた', text: 'ありがとうございます。いきます！' },
  ],
  17: [
    { name: '寄生虫ビブリオ', text: 'また来たか……。何度でも、相手をしてやろう……。' },
    { name: 'あなた', text: '今度も、止めてみせます！' },
  ],
  101: [
    { name: 'カビカビ船長', text: 'また来たのか。ワシの船は、食べ残しの山だぞ？' },
    { name: 'あなた', text: '忘れものを、片付けに来ました！' },
  ],
  102: [
    { name: 'たな卸し大佐', text: 'また来たか。期限の見分け、もう一度試してやろう。' },
    { name: 'あなた', text: '見分けてみせます！' },
  ],
  103: [
    { name: 'ねむたげフランスパン元帥', text: 'ふぁぁ……また来たのか。焼きたての香りは渡さんぞ……ねむいけど。' },
    { name: 'あなた', text: '香り、確かめに来ました！' },
  ],
  104: [
    { name: '冷凍庫の番人', text: 'また来たのね。この冷凍庫は、わたしが守る！' },
    { name: 'あなた', text: '開ける前に、勝負をお願いします！' },
  ],
  105: [
    { name: 'あおカニ大王', text: 'また来たか……魚を食べる者よ。覚悟はいいか。' },
    { name: 'あなた', text: 'いただきます、の心でいきます！' },
  ],
};

/** ステージ番号からボス再戦時の短いセリフを取得する。無ければnull */
const BOSS_REMATCH_ALT_LINES: Record<number, string> = {
  1: 'また来たのか！ 余のろうそくは、何度でも燃えるぞ！',
  2: '何度目だ、旅人。焼きたての勝負、始めようか。',
  3: 'また来たか。硬い殻の向こうで、甘い汁が待っているぞ。',
  4: 'また来たのか。カニ軍団は、今日も縄張りを守るぞ。',
  5: 'また来てくれたんだな。海の修行は、終わりがないぞ。',
  6: 'また迷いこんできたか。深海の歓迎は、今日も重いぞ。',
  7: 'バモス！ 何度来ても、熱さは変わらないぜ！',
  8: 'おう、また来たな！ 今日も焼き加減は完璧だ！',
  9: '……また来たか。深海の王は、逃げも隠れもしない。',
  11: 'また来たか。積み重ねた味は、そう崩れないぞ。',
  12: 'また来たのか！ 俺様の財布は、今日も固いぞ！！！',
  13: 'あら、また来たのね♪ 甘い勝負は、何度でもいいのよ。',
  14: 'あら、またいらっしゃい。冷やしておいたよ、今日もね。',
  15: 'また来たか。かぼちゃの騎士は、門を譲らぬ！',
  16: 'ようこそ、また龍の谷へ。雲の向こうで待っていたよ。',
  17: 'また来たか……。何度止められても、相手をしてやろう……。',
  101: 'また来たのか。食べ残しの山は、今日も高いぞ？',
  102: 'また来たか。期限の見分け、今日も試してやろう。',
  103: 'ふぁぁ……また来たのか。焼きたての香りは……ねむいけど渡さんぞ。',
  104: 'また来たのね。この冷凍庫は、今日もわたしが守る！',
  105: 'また来たか……魚を食べる者よ。今日も覚悟はいいか。',
};
function getBossRematchLines(stageNo: number, defeatCount: number = 1): DialogueLine[] | null {
  const base = BOSS_REMATCH_LINES[stageNo];
  if (!base) return null;
  if (defeatCount >= 2 && BOSS_REMATCH_ALT_LINES[stageNo]) {
    return [{ name: (base[0] as any).name, text: BOSS_REMATCH_ALT_LINES[stageNo]! }, base[1]!];
  }
  return base;
}
window.getBossRematchLines = getBossRematchLines;

/**
 * ボス登場カードの肩書きと一言(2026/12/18 追加、ユーザー要望)。
 * 会話が終わって戦闘が始まる直前に、名前を大きく叩きつけたあと
 * 肩書き→一言の順に出す魅せる画面(battle-ui.ts の showBossIntroCard)。
 * 一言は各ボスの導入会話にある既存のセリフから短いものを選んだ。
 * 肩書きは図鑑「設定」(monster-lore.ts)と登場キャプション
 * (battle-effects.ts の BOSS_ENTRANCE_PROFILES)の既存文言から作った短い二つ名で、
 * 新しい設定は増やしていない。名前は敵データ側の名前をそのまま使う。
 */
interface BossIntroCardText { title: string; quote: string; }
const BOSS_INTRO_CARDS: Record<number, BossIntroCardText> = {
  1: { title: '祝われなかった誕生日の主役', quote: '誰だ、余の眠りを妨げる奴はー！' },
  2: { title: 'わがしのしまを辛みで守る将軍', quote: 'わがしのしまは、ジンジャーの辛みで守られておる。退くわけには いかぬ。' },
  3: { title: 'フルーツの山の頂に立つ将軍', quote: 'フルーツパーラーのしまの誇り、そう容易くは渡せぬ。' },
  4: { title: '荒波を割るカニ軍団の長', quote: 'だが 誰が来ようと、この波打ちぎわは 通さぬ！' },
  5: { title: '幻の水面に立つ試練の大将', quote: 'よく ここまで たどり着いたな。' },
  6: { title: '深い潮の底から迫る触手の大王', quote: '……この触手を 振りほどけるだけの覚悟が、お前にあるか？' },
  7: { title: '灼熱のリングに立つブリトーのファイター', quote: 'バモス！ よく来たな、挑戦者！' },
  8: { title: '焼きたての香りの中で拳を構えるファイター', quote: '食料が欲しけりゃ、まず勝負だ！' },
  9: { title: '深海の玉座に座る城の主', quote: '……ここまで 来たか、ちいさき者よ。' },
  11: { title: '闇の奥で目覚める独占のファイター', quote: 'いざ、いただきます……ではなく、勝負といこう！' },
  12: { title: '森の奥から現れるライダー', quote: '……なんだ！？このガマガエルのイカした財布は俺様のだ！！！' },
  13: { title: '記憶の夕焼けに立つ甘い影', quote: '甘さ勝負の続きよ。あたしの方が甘いって、今度こそ証明してあげるんだから！' },
  14: { title: '冷たい光の中に現れるひめ', quote: 'あら、いらっしゃい。冷やしておけば、食べ物は安心でしょう？' },
  15: { title: '乾いた風の中に立つ門の騎士', quote: 'ここは通さぬ。乾かせば、菌は増えぬ。それが、わしの守りじゃ！' },
  16: { title: '龍の谷の熱を送り続けたおばけ', quote: 'ようこそ、龍の谷へ。ここの熱が、ずっと菌王を封じてきたんだ。' },
  17: { title: '船乗りの体に巣くった寄生虫', quote: 'よくぞ ここまで来た……。' },
  101: { title: 'カビた難破船の船長', quote: 'ワシらは、食べてもらえず、忘れられ、カビた者の船だ。今さら、遅いわ！' },
  102: { title: '忘れられた倉庫の大佐', quote: '教えるのは簡単だ。守るのが難しいのだ！' },
  103: { title: '焼きたての香りを守る元帥', quote: 'ふぁ……威勢がいいねぇ。じゃあ、香りを守る力、見せてくれ……。' },
  104: { title: '星くずの宇宙で冷凍庫を守る番人', quote: '……何を言う。凍らせれば、永遠に新鮮なはずだ！' },
  105: { title: 'うらみの海溝から迫る大王', quote: 'ワシら海の生き物は、食べられるために生きているのではない。むだにされるために、なおさらだ' },
};

/** 裏ボス・EXボスの登場カード(肩書き・一言は各自の導入セリフから) */
const BOSS_INTRO_CARD_SPECIAL: Record<string, BossIntroCardText> = {
  dragon: { title: '龍の谷でいちばん強い者', quote: 'よい目だ。ならば、うねりを見せよう！' },
  golem: { title: '森の番人', quote: '……森の 番人は、眠りを じゃまされることを きらう。' },
  ex: { title: '怒りの姿', quote: '怒りの姿で、もう一度 戦わせてもらうぞ！' },
};

/** ステージ番号からボス登場カードの肩書き・一言を取得する。無ければnull */
function getBossIntroCard(stageNo: number): BossIntroCardText | null {
  return BOSS_INTRO_CARDS[stageNo] || null;
}
window.getBossIntroCard = getBossIntroCard;
window.BOSS_INTRO_CARD_SPECIAL = BOSS_INTRO_CARD_SPECIAL;

/** EXボス再戦時の短いセリフ(2026/12/17 追加) */
function getExBossRematchLines(exIdx: number): DialogueLine[] {
  const ex = (typeof EX_STAGES !== 'undefined') ? EX_STAGES[exIdx] : null;
  if (!ex) return [];
  return [
    { name: ex.name, text: 'また来たか。怒りの姿で、迎え撃つぞ！' },
    { name: 'あなた', text: '全力でいきます！' },
  ];
}
window.getExBossRematchLines = getExBossRematchLines;

/**
 * 裏ボス再戦時の短いセリフ(2026/12/25 周AF)。
 * おこげ龍・ロックゴーレムはステージ番号で引くと通常ボスのセリフに
 * なってしまうため、専用の2行を持つ。初回会話は繰り返さない。
 */
const HIDDEN_BOSS_REMATCH_LINES: Record<string, DialogueLine[]> = {
  dragon: [
    { name: 'おこげ龍', text: 'また来たか。われとのうねり、忘れられなかったようだな。' },
    { name: 'あなた', text: 'もう一度、本気でいきます！' },
  ],
  golem: [
    { name: 'ロックゴーレム', text: '……また来たのか。森の番人は、今日も眠らない。' },
    { name: 'あなた', text: 'お手合わせ、お願いします！' },
  ],
};
const HIDDEN_BOSS_REMATCH_ALT_LINES: Record<string, string> = {
  dragon: '何度でも来い。谷でいちばん強い者と、うねり続けよう。',
  golem: '……何度目だ。岩の重さは、変わらぬ。',
};
function getHiddenBossRematchLines(kind: string, defeatCount: number = 1): DialogueLine[] | null {
  const base = HIDDEN_BOSS_REMATCH_LINES[kind];
  if (!base) return null;
  if (defeatCount >= 2 && HIDDEN_BOSS_REMATCH_ALT_LINES[kind]) {
    return [{ name: (base[0] as any).name, text: HIDDEN_BOSS_REMATCH_ALT_LINES[kind]! }, base[1]!];
  }
  return base;
}
window.getHiddenBossRematchLines = getHiddenBossRematchLines;

/** ステージ番号からボス撃破後の会話行を取得する。無ければnull */
function getBossVictoryLines(stageNo: number): DialogueLine[] | null {
  return STORY[`stage${stageNo}BossVictory`] || null;
}

/**
 * 各ステージの村人セリフ (2026/08/05 ステージ1試作 → 2026/08/10 ステージ2〜8へ展開)
 * ステージ入口付近に立つ村人が、そのステージの背景ストーリーを語る。
 * ステージ9(カニロードの城)はボスラッシュ構成で「村」に相当する場所がないため対象外。
 * ステージ10・11は入口用の村会話を持たないため、この表の対象外。
 */
const STAGE_VILLAGE_DIALOGUES: Record<number, DialogueLine[]> = {
  1: [
    { name: '村の老人', text: 'ああ……よそから来たお客さんかい。最近ここでは……' },
    { name: '村の老人', text: '島の奥で、バースデーケーキ王とかいう大きなケーキの怪物が幅を利かせておってな。' },
    { name: '村の老人', text: '甘いものを片っ端から独り占めしてしまって、わしらの分がまるで残らんのじゃ。' },
    { name: '村の老人', text: 'すまんが、若いの。奥を見てきてくれんか。' },
    // 2026/12/05 追加(会話選択肢パイロット①): 頼みへの返事を3トーンで選ぶ。村の流れは変えない。
    {
      choiceTitle: '村の老人への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: 'まかせてください！ 必ず何とかします', tone: 'serious', lines: [
          { name: 'あなた', text: 'まかせてください！ 必ず何とかします。' },
          { name: '村の老人', text: 'おお……！ 力強い言葉じゃ。村のみんなも安心するじゃろう。' },
        ]},
        { label: '分かりました。見てきます', tone: 'normal', lines: [
          { name: 'あなた', text: '分かりました。奥を見てきます。' },
          { name: '村の老人', text: 'うむ、頼んだぞ。無理だけはするなよ。' },
        ]},
        { label: '帰りにケーキ、もらえますか？', tone: 'funny', lines: [
          { name: 'あなた', text: '分かりました！ ……帰りにケーキ、もらえますか？' },
          { name: '村の老人', text: 'はっはっは！ 元気な若者じゃ。無事に帰ってきたら、村の自慢のケーキをごちそうしよう。' },
        ]},
      ],
    },
  ],
  2: [
    { name: 'わがし屋の女将', text: 'あら、旅の人かい。この先の和菓子の森には近づかないほうがいいよ。' },
    { name: 'わがし屋の女将', text: '森の奥にはジンジャーブレッド将軍がどっしり構えてるのさ。羊羹将軍はその門番でね、困った困った。' },
    { name: 'わがし屋の女将', text: 'ジンジャーブレッド将軍は見た目は地味だけど、あれで結構しぶといよ。' },
    { name: 'わがし屋の女将', text: 'まあ、行くなとは言わないさ。気をつけて行っといで。' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'わがし屋の女将への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '気をつけて行ってきます！', tone: 'serious', lines: [
          { name: 'あなた', text: '気をつけて行ってきます！' },
          { name: 'わがし屋の女将', text: 'いい返事だね。無事に帰ったら、お茶でも淹れてあげるよ。' },
        ]},
        { label: 'ありがとうございます', tone: 'normal', lines: [
          { name: 'あなた', text: 'ありがとうございます。' },
          { name: 'わがし屋の女将', text: 'うんうん。無理はしないでおいで。' },
        ]},
        { label: 'ジンジャーブレッド、一切れください！', tone: 'funny', lines: [
          { name: 'あなた', text: 'ジンジャーブレッド、一切れください！' },
          { name: 'わがし屋の女将', text: 'はっはっは！ 帰ってきたら、とびきりのを切ってあげるよ。' },
        ]},
      ],
    },
  ],
  3: [
    { name: '南国のおばあ', text: 'おや？ちっこいのがやってきたね。' },
    { name: '南国のおばあ', text: '奥にココナッツ大将軍が居座っていてね。あれは大物だよ。' },
    { name: '南国のおばあ', text: '皮の下でじっくり甘さを溜め込んでるような、老獪な奴さ。侮らないほうがいい。' },
    { name: '南国のおばあ', text: '気をつけて行っておいで。……ついでにお土産、期待してるよ。' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: '南国のおばあへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: 'お土産、持って帰ります！', tone: 'serious', lines: [
          { name: 'あなた', text: 'お土産、持って帰ります！' },
          { name: '南国のおばあ', text: '頼もしいねぇ。待ってるよ。' },
        ]},
        { label: '気をつけます', tone: 'normal', lines: [
          { name: 'あなた', text: '気をつけます。' },
          { name: '南国のおばあ', text: 'うん、それでいい。ゆっくりおいで。' },
        ]},
        { label: 'ココナッツ、甘そうですね', tone: 'funny', lines: [
          { name: 'あなた', text: 'ココナッツ、甘そうですね。' },
          { name: '南国のおばあ', text: '甘いよぉ。でも大将軍の実は、そう簡単には割れないよ。' },
        ]},
      ],
    },
  ],
  4: [
    { name: '年老いた漁師', text: 'この先は荒波の海だ。カニ軍団の縄張りに入ることになる。' },
    { name: '年老いた漁師', text: '奴らの親玉、ケガ二マンってのがいてな。あれだけはまともにやり合うと痛い目を見る。' },
    { name: '年老いた漁師', text: '綱橋で進むしかないが……' },
    { name: '年老いた漁師', text: 'ここいらの海は、俺も長年見てきたが……近頃、なんだか妙な気配がすることがあるんだ。気のせいならいいがな。' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: '年老いた漁師への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: 'カニ軍団を止めてきます！', tone: 'serious', lines: [
          { name: 'あなた', text: 'カニ軍団を止めてきます！' },
          { name: '年老いた漁師', text: '……若い者は強いな。海が荒れたら、無理するなよ。' },
        ]},
        { label: '気をつけて行きます', tone: 'normal', lines: [
          { name: 'あなた', text: '気をつけて行きます。' },
          { name: '年老いた漁師', text: 'うむ。妙な気配には、くれぐれも注意しろ。' },
        ]},
        { label: '魚、釣れましたか？', tone: 'funny', lines: [
          { name: 'あなた', text: '魚、釣れましたか？' },
          { name: '年老いた漁師', text: 'はは、今日は坊主だ。お前さんが帰る頃には釣っておくよ。' },
        ]},
      ],
    },
  ],
  5: [
    { name: '先代の修行者', text: 'よく来たね。ここは海の精霊の修行場、いわば試練の場だよ。' },
    { name: '先代の修行者', text: '奥で待ち構えているのは、ぷかぷかいかだよ。あれがこの島の主さ。' },
    { name: '先代の修行者', text: 'ボスは、初めての戦いでは弁当につめられないんだ。一度倒して、もう一度挑んだときに初めてつめられるよ。' },
    { name: '先代の修行者', text: '気負わず、行っておいで。ここでの経験は、この先もきっと役に立つ。' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: '先代の修行者への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: 'ぷかぷかいかに認められるよう頑張ります！', tone: 'serious', lines: [
          { name: 'あなた', text: 'ぷかぷかいかに認められるよう頑張ります！' },
          { name: '先代の修行者', text: 'その意気だ。心を整えて行くんだよ。' },
        ]},
        { label: '行ってきます', tone: 'normal', lines: [
          { name: 'あなた', text: '行ってきます。' },
          { name: '先代の修行者', text: 'うん。焦らず、自分のペースでね。' },
        ]},
        { label: '修行、きつそうですね', tone: 'funny', lines: [
          { name: 'あなた', text: '修行、きつそうですね。' },
          { name: '先代の修行者', text: 'はは。きつい分だけ、強くなるよ。' },
        ]},
      ],
    },
  ],
  6: [
    { name: '港のおかみさん', text: 'いらっしゃい。この島は魚がうまいけど、まずは腕試しさせてもらうよ。' },
    { name: '港のおかみさん', text: 'つりざお、ちゃんと持ってるかい？ 持ってないと先には進めないからね。' },
    { name: '港のおかみさん', text: '奥にはクラーケン大王が構えてる。門番のうに大王もとにかく硬いから、じっくり腰を据えてかかりな。' },
    { name: '港のおかみさん', text: 'まずは一匹、しっかり釣ってから行きな。' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: '港のおかみさんへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '一匹釣って、クラーケン大王に挑みます！', tone: 'serious', lines: [
          { name: 'あなた', text: '一匹釣って、クラーケン大王に挑みます！' },
          { name: '港のおかみさん', text: 'いいねぇ、その意気だ！ 腰を据えてかかりな。' },
        ]},
        { label: 'つりざお、持ってます', tone: 'normal', lines: [
          { name: 'あなた', text: 'つりざお、持ってます。' },
          { name: '港のおかみさん', text: 'よしよし。まずは一匹、しっかり釣っておいで。' },
        ]},
        { label: '魚、ください！', tone: 'funny', lines: [
          { name: 'あなた', text: '魚、ください！' },
          { name: '港のおかみさん', text: 'あはは、自分で釣るのが一番うまいんだよ。' },
        ]},
      ],
    },
  ],
  7: [
    { name: '炭焼き職人', text: 'おお、旅の人か。この先は熱気がすごいから、覚悟しときな。' },
    { name: '炭焼き職人', text: '溶岩グリルの熱でな、持ち物の傷みも普段よりずっと早くなる。長居は禁物だ。' },
    { name: '炭焼き職人', text: '奥にはブリトーファイターがどっしり構えてる。あれの一撃は洒落にならんぞ。' },
    { name: '炭焼き職人', text: '手早く決めて、さっさと島に戻ってくるのが賢いやり方だ。気をつけてな。' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: '炭焼き職人への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: '手早く決めて帰ります！', tone: 'serious', lines: [
          { name: 'あなた', text: '手早く決めて帰ります！' },
          { name: '炭焼き職人', text: 'そうだ、その調子だ。長居は禁物だぞ。' },
        ]},
        { label: '気をつけます', tone: 'normal', lines: [
          { name: 'あなた', text: '気をつけます。' },
          { name: '炭焼き職人', text: 'うむ。熱にやられたら、すぐ戻るんだぞ。' },
        ]},
        { label: 'ステーキ、焼けますか？', tone: 'funny', lines: [
          { name: 'あなた', text: 'ステーキ、焼けますか？' },
          { name: '炭焼き職人', text: 'はは！ 王様のステーキは、そう簡単には焼けないぞ。' },
        ]},
      ],
    },
  ],
  8: [
    { name: 'パン屋のおじいさん', text: 'やあ、いらっしゃい。焼きたての匂い、たまらんだろう？' },
    { name: 'パン屋のおじいさん', text: 'この島の奥にはな、まるパンファイターってのが構えとる。' },
    { name: 'パン屋のおじいさん', text: '焼きたての熱さのまま、武器も持たず拳ひとつで殴ってくる熱い奴じゃ。気をつけてな。' },
    { name: 'パン屋のおじいさん', text: 'まあ、腹ごしらえはできとるかい？ しっかり準備して行くんだぞ。' },
    // 2026/12/09 追加(会話選択肢の拡大): 返事を3トーンで選ぶ。戦闘・数値・解放には影響しない。
    {
      choiceTitle: 'パン屋のおじいさんへの へんじ',
      choicePrompt: 'なんて返事する？',
      choice: [
        { label: 'しっかり準備して行きます！', tone: 'serious', lines: [
          { name: 'あなた', text: 'しっかり準備して行きます！' },
          { name: 'パン屋のおじいさん', text: 'うむ、頼もしい。腹ごしらえも忘れるなよ。' },
        ]},
        { label: '行ってきます', tone: 'normal', lines: [
          { name: 'あなた', text: '行ってきます。' },
          { name: 'パン屋のおじいさん', text: '気をつけてな。焼きたてを用意して待っとるよ。' },
        ]},
        { label: 'パン、ください！', tone: 'funny', lines: [
          { name: 'あなた', text: 'パン、ください！' },
          { name: 'パン屋のおじいさん', text: 'はっはっは！ 帰ってきたら、焼きたてをごちそうしよう。' },
        ]},
      ],
    },
  ],
};

/**
 * ステージ入口の村人の、ボス撃破後のセリフ (2026/12/25 周BF)。
 * 村の住人(village-town.ts の granny/child/keeper/board)はクリア後に
 * セリフが変わっていたが、入口の村人だけは倒したあとも「奥を見てきて
 * くれんか」「ボスが構えておる」と未撃破の前提で話し続けていた。
 * 未来のステージ・ボス名は出さず、再戦で弁当につめられる案内だけ添える
 * (常時捕獲不可の例外は全村の子供NPCのセリフで知らせる従来どおり)。
 */
const STAGE_VILLAGE_DIALOGUES_CLEAR: Record<number, DialogueLine[]> = {
  1: [
    { name: '村の老人', text: 'おお、若いの！ バースデーケーキ王を倒してくれたんじゃな。村に甘い香りが戻ってきたぞ。' },
    { name: '村の老人', text: 'ありがとう。広場の宝箱は村からのお礼じゃ、遠慮なく持っていってくれ。' },
    { name: '村の老人', text: 'もう一度あの王に挑めば、今度は弁当につめられるかもしれんぞ。' },
  ],
  2: [
    { name: 'わがし屋の女将', text: 'あら、旅の人。ジンジャーブレッド将軍を倒したんだってね、森が静かになったよ。' },
    { name: 'わがし屋の女将', text: 'ありがとうね。ゆっくりお茶でも飲んでいきな。' },
  ],
  3: [
    { name: '南国のおばあ', text: 'おや、ちっこいの。ココナッツ大将軍を倒したんだってねぇ、大したもんだよ。' },
    { name: '南国のおばあ', text: 'お土産話、聞かせておくれ。ゆっくりしていきな。' },
  ],
  4: [
    { name: '年老いた漁師', text: 'ケガ二マンを退けたそうだな。海が少し静かになった気がするよ。' },
    { name: '年老いた漁師', text: 'ありがとう。綱橋を渡るときは、足元に気をつけな。' },
  ],
  5: [
    { name: '先代の修行者', text: '試練を終えたんだね。ぷかぷかいかにも認められたようだ。' },
    { name: '先代の修行者', text: 'もう一度挑めば、今度は弁当につめられるよ。ここでの経験は、この先もきっと役に立つ。' },
  ],
  6: [
    { name: '港のおかみさん', text: 'クラーケン大王を倒したんだって！？ 大した腕前だねぇ、ありがとう。' },
    { name: '港のおかみさん', text: 'この島の魚はうまいよ。また一匹、釣ってから行きな。' },
  ],
  7: [
    { name: '炭焼き職人', text: 'ブリトーファイターを倒したそうだな。ありがとう、よくやった旅の人。' },
    { name: '炭焼き職人', text: '溶岩グリルの熱で持ち物の傷みは今も早い。長居は禁物だぞ。' },
  ],
  8: [
    { name: 'パン屋のおじいさん', text: 'まるパンファイターを倒したんじゃな。焼きたての匂いが村に戻ってきたぞ。' },
    { name: 'パン屋のおじいさん', text: 'ありがとう。しっかり腹ごしらえして行くんだぞ。' },
  ],
};

/** そのステージの村人セリフを返す。無ければnull。ボス撃破後はお礼のセリフに切り替える */
function getVillageDialogueLines(stageNo: number): DialogueLine[] | null {
  const clearLines = STAGE_VILLAGE_DIALOGUES_CLEAR[stageNo];
  if (clearLines) {
    const w = window as any;
    let cleared = false;
    if (typeof w.isStageCleared === 'function') {
      try { cleared = !!w.isStageCleared(stageNo); } catch (e) { cleared = false; }
    } else if (typeof openedChestIds !== 'undefined') {
      cleared = openedChestIds.has(`stage-cleared:${stageNo}`);
    }
    if (cleared) return clearLines;
  }
  return STAGE_VILLAGE_DIALOGUES[stageNo] || null;
}

window.dialogueQueue = dialogueQueue;
window.dialogueOpen = dialogueOpen;
window.dialogueChoiceOpen = false; // 2026/12/05 追加: 選択肢の表示状態(テスト・E2E用)
window.isDialogueChoiceLine = isDialogueChoiceLine; // 2026/12/05 追加: テスト用
window.openDialogueChoice = openDialogueChoice;     // 2026/12/05 追加: テスト用
window.showDialogue = showDialogue;
window.advanceDialogue = advanceDialogue;
window.storyFlags = storyFlags;
window.showDialogueOnce = showDialogueOnce;
window.scopedStoryTimeout = scopedStoryTimeout;
window.STORY = STORY;
window.getTakeoFishGiftLines = getTakeoFishGiftLines;
window.pickRandomStoryLine = pickRandomStoryLine;
window.getTakeoLines = getTakeoLines;
window.showTakeoIslandTutorial = showTakeoIslandTutorial;
window.getStage2SweetPotatoLines = getStage2SweetPotatoLines;
window.getFusionShopExplainLines = getFusionShopExplainLines;
window.getShopRevealLines = getShopRevealLines;

/**
 * 初めて装備を手に入れたときの案内 (2026/12/03 zip cn 追加)。
 * 主人公は頭・服・足の3つを装備できること、パーティ画面の「そうび変更」から
 * 装備できることを、2〜3行で教える。店の紹介と同じく、タケオがすでに島を
 * 離れている(ステージ4の後日談)場合は、代わりに桜餅が話す。
 */
// 2026/12/06 変更(タケオのボイス): takeo側の各行に台本ID(voice)を付けた
const EQUIP_GUIDE_TEXT: Record<string, { takeo: { text: string; voice: string }[]; sweet: string[] }> = {
  equip: {
    takeo: [
      { text: 'おっ、そうびを 手に入れたな！', voice: 'takeo_056' },
      { text: '主人公は 頭・服・足の 3つを 装備できるんだ。強い装備ほど 攻撃力や HP が 上がるぞ。', voice: 'takeo_057' },
      { text: 'パーティ画面で 主人公をえらんで、「そうび変更」を 押してみろよ。', voice: 'takeo_058' },
    ],
    sweet: [
      '……そうびを 手に入れたね。',
      '主人公は あたま・からだ・あしの 3つを 装備できるよ。強い装備ほど こうげきりょくや HP が 上がるんだ。',
      'パーティ画面で 主人公をえらんで、「そうび変更」を 押してみて。',
    ],
  },
};

/** 装備の案内の会話行を返す。タケオがまだ島にいればタケオ、いなければ桜餅が話す */
function getEquipGuideLines(): DialogueLine[] {
  const takeoAway = typeof storyFlags !== 'undefined' && !!storyFlags.seenTakeoCurseAftermath;
  const name = takeoAway ? '桜餅' : 'タケオ';
  if (takeoAway) return EQUIP_GUIDE_TEXT.equip.sweet.map(text => ({ name, text }));
  return EQUIP_GUIDE_TEXT.equip.takeo.map(e => ({ name, text: e.text, voice: e.voice }));
}

/**
 * 初めて装備を手に入れたとき、一度だけ案内の会話を出す (2026/12/03 zip cn 追加)。
 * 判定は「装備を1つ以上持っている」ことだけなので、宝箱・店・合成・イベントの
 * どの入手経路でも出る。新しい storyFlags のキー(見たことが無ければ未定義=偽)なので、
 * 既存のセーブでも、装備を持っていて案内をまだ見ていなければ出る。
 * 戦闘中は出さない。会話が終わるまで showDialogueOnce がフラグを立てるので、
 * 2回目以降は出ない。会話中の二重呼び出しは equipGuideInProgress で防ぐ。
 */
let equipGuideInProgress: boolean = false;
function maybeShowEquipGuide(): boolean {
  if (typeof storyFlags === 'undefined' || storyFlags.seenTakeoEquipGuide || equipGuideInProgress) return false;
  if (typeof playerEquipInventory === 'undefined' || !Array.isArray(playerEquipInventory) || playerEquipInventory.length === 0) return false;
  if (typeof window !== 'undefined' && (window as any).battleState) return false;
  if (typeof showDialogueOnce !== 'function') return false;
  equipGuideInProgress = true;
  showDialogueOnce('seenTakeoEquipGuide', getEquipGuideLines(), () => { equipGuideInProgress = false; });
  return true;
}
window.maybeShowEquipGuide = maybeShowEquipGuide;
window.getFusionShopMerchantIntroLines = getFusionShopMerchantIntroLines;
window.getBossIntroLines = getBossIntroLines;
window.getBossVictoryLines = getBossVictoryLines;
window.STAGE_VILLAGE_DIALOGUES = STAGE_VILLAGE_DIALOGUES;
window.STAGE_VILLAGE_DIALOGUES_CLEAR = STAGE_VILLAGE_DIALOGUES_CLEAR;
window.getVillageDialogueLines = getVillageDialogueLines;

