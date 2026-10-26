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
type DialogueLine = string | {
  name?: string;
  text: string;
  tutorialTarget?: string;
  tutorialCursorLabel?: string;
  [key: string]: any;
};

let dialogueQueue: DialogueLine[] = [];
let dialogueOnComplete: (() => void) | null = null;
let dialogueOpen: boolean = false;
let dialogueTypingTimer: number | null = null;
let dialogueTypingActive: boolean = false;
let dialogueCurrentLineText: string = '';
let dialogueCurrentVisibleLength: number = 0;
let dialogueSpeechUtterance: SpeechSynthesisUtterance | null = null;
let dialogueBlipLastAt = 0;
let dialogueSpeakerModel: any = null;

function setDialogueSpeakerModel(speaker: string): void {
  if (dialogueSpeakerModel?.userData) delete dialogueSpeakerModel.userData.dialogueTalkAnim;
  dialogueSpeakerModel = null;
  const resolver = (window as any).getDialogueSpeakerModel;
  if (!isProtagonistSpeaker(speaker) && typeof resolver === 'function') {
    try { dialogueSpeakerModel = resolver(speaker) || null; } catch { dialogueSpeakerModel = null; }
  }
  if (!dialogueSpeakerModel) {
    const registry = (window as any).dialogueSpeakerRegistry;
    if (Array.isArray(registry)) {
      const entry = registry.find((item: any) => Array.isArray(item.names) && item.names.includes(speaker));
      dialogueSpeakerModel = entry?.mesh || null;
    }
  }
  (window as any).dialogueSpeakerModel = dialogueSpeakerModel;
  if (dialogueSpeakerModel?.userData) {
    dialogueSpeakerModel.userData.dialogueTalkAnim = {
      baseY: dialogueSpeakerModel.position.y,
      baseRotZ: dialogueSpeakerModel.rotation.z,
      phase: (dialogueSpeakerModel.id % 37) * 0.12,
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
 * 実際の3Dモデルからサムネイルを生成し、それ以外の主要NPC(タケオ/スイートポテト)は
 * 専用モデルから、村の名もなきNPC(村の老人・パン屋のおじいさん等、実体はどれも
 * 同じ buildVillagerNPC() 共通モデル)は共通の村人アイコンにフォールバックする。
 * 「システム」「そこ知れぬ飢え」「？？？」等、姿の無い/明かされていない話者には
 * 何も出さず、従来通り名前のみ表示する。
 */
function getDialoguePortraitUrl(speaker: string): string | null {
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
    const key = 'trainer-' + (clothed ? 'clothed' : 'bare') + (hatless ? '-hatless' : '') + (bootless ? '-bootless' : '') + '-' + (appearance || 'short') + '-' + (gender === 'girl' ? 'girl' : 'boy');
    return window.getPortraitIconUrl(key, () =>
      window.buildTrainerModel({ clothed, hatless, bootless, appearance, gender }));
  }

  if (speaker === 'タケオ' && typeof window.buildTakeoNPC === 'function') {
    return window.getPortraitIconUrl('takeo', window.buildTakeoNPC);
  }
  if (speaker === 'スイートポテト' && typeof window.buildSweetPotatoNPC === 'function') {
    return window.getPortraitIconUrl('sweetpotato', window.buildSweetPotatoNPC);
  }
  if (speaker === 'イカ商人' && typeof window.buildSquidMerchantNPC === 'function') {
    return window.getPortraitIconUrl('squidmerchant', window.buildSquidMerchantNPC);
  }
  if (speaker === 'シャッフルさん' && typeof window.buildFusionMerchantNPC === 'function') {
    return window.getPortraitIconUrl('fusionmerchant', window.buildFusionMerchantNPC);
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
  ];
  // 2026/10/02 追加: 村の刷新(village-town.ts)の住人(おばあさん・子ども)も共通の村人アイコンにする
  const isTownResident = typeof window.isVillageTownSpeaker === 'function' && window.isVillageTownSpeaker(speaker);
  if ((genericVillagers.includes(speaker) || isTownResident) && typeof window.buildVillagerNPC === 'function') {
    return window.getPortraitIconUrl('villager', window.buildVillagerNPC);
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
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  stopDialogueSpeech();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang   = 'ja-JP';
  utterance.rate   = 1.05; // 2026/09/13修正: 1.45は環境によって「プルプルプルル」のような
                            // つぶれた音になるとの報告を受け、自然な速さに近い値へ調整
  utterance.pitch  = 1.05; // 2026/09/13修正: 1.25は同上の理由で、地声に近いトーンへ調整
  utterance.volume = 0.9;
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
  const shouldType = !!text && typingSpeedScale > 0;
  stopDialogueTyping();
  dialogueCurrentLineText = text || '';
  dialogueCurrentVisibleLength = 0;
  if (!shouldType) {
    // 「すぐ表示」でも、主人公の声(読み上げ)は今までどおり流す。文字だけを1文字ずつ出さない
    if (isProtagonistLine) speakDialogueLine(dialogueCurrentLineText, speaker);
    else {
      stopDialogueSpeech();
      playDialogueBlip(speaker, dialogueCurrentLineText[0] || '');
    }
    dialogueTextEl.textContent = dialogueCurrentLineText;
    return;
  }
  dialogueTypingActive = true;
  speakDialogueLine(dialogueCurrentLineText, speaker);
  dialogueTextEl.textContent = '';
  const revealNextChar = () => {
    if (!dialogueTypingActive) return;
    if (dialogueCurrentVisibleLength >= dialogueCurrentLineText.length) {
      dialogueTypingActive = false;
      dialogueTypingTimer = null;
      return;
    }
    const nextChar = dialogueCurrentLineText[dialogueCurrentVisibleLength]!;
    dialogueCurrentVisibleLength += 1;
    dialogueTextEl.textContent = dialogueCurrentLineText.slice(0, dialogueCurrentVisibleLength);
    if (!isProtagonistLine) playDialogueBlip(speaker, nextChar);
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
/** 勝利リザルト(レベルアップのステータス)や進化演出を表示中か */
function isBattleResultUiOpen(): boolean {
  return ['battle-victory-modal', 'evolution-modal'].some(id => {
    const el = document.getElementById(id);
    if (!el) return false;
    // どちらも JS が style.display を 'flex' にして表示する(class で開くものは .show)
    const inline = el.style ? el.style.display : '';
    return inline === 'flex' || inline === 'block' || !!(el.classList && el.classList.contains('show'));
  });
}

function showDialogue(lines: DialogueLine[] | DialogueLine, onComplete?: () => void): void {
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
  if (isBattleResultUiOpen()) {
    setTimeout(() => showDialogue(lines, onComplete), 300);
    return;
  }
  stopDialogueTyping();
  dialogueQueue      = linesArray;
  dialogueOnComplete = onComplete || null;
  dialogueOpen       = true;
  document.body.classList.add('dialogue-active'); // 2026/10/23 追加: 会話中は島の看板・メニュー等を隠す(css/style.css)
  window.dialogueOpen = true; // 2026/09/01 追加: window.dialogueOpenが初回読み込み時のfalseで
  // 固定されたまま更新されず、maze-generate.ts側の「会話中は他の操作をブロックする」ガードが
  // 常にすり抜けてしまっていたバグの修正(gateConfirmOpen等と同じ再同期パターンに揃える)
  if (dialogueBoxEl) dialogueBoxEl.style.display = 'block';
  advanceDialogue();
}

/** 次の行へ進む。もう無ければ会話を終了してコールバックを呼ぶ */
function advanceDialogue(): void {
  if (dialogueQueue.length === 0) {
    stopDialogueTyping();
    if (dialogueBoxEl) dialogueBoxEl.style.display = 'none';
    dialogueOpen = false;
    document.body.classList.remove('dialogue-active'); // 2026/10/23 追加
    window.dialogueOpen = false; // 2026/09/01 追加
    if (dialogueSpeakerModel?.userData) delete dialogueSpeakerModel.userData.dialogueTalkAnim;
    dialogueSpeakerModel = null;
    (window as any).dialogueSpeakerModel = null;
    hideTakeoTutorialCursor();
    const cb = dialogueOnComplete;
    dialogueOnComplete = null;
    if (cb) cb();
    return;
  }
  const line = dialogueQueue.shift()!;
  // 2026/10/23 追加: チュートリアルで画面の部品(胃袋の残り等)を指している行は、その部品が見えていないと
  // 意味が無いので、その行の間だけ「会話中のHUD非表示」を解除する
  document.body.classList.toggle('dialogue-active', !(typeof line === 'object' && !!line.tutorialTarget));
  const speaker = typeof line === 'string' ? '' : (line.name || '');
  const text    = typeof line === 'string' ? line : (line.text || '');
  setDialogueSpeakerModel(speaker);
  updateTakeoTutorialCursor(line);
  if (dialogueNameEl) {
    dialogueNameEl.textContent = speaker;
    dialogueNameEl.style.display = speaker ? 'block' : 'none';
  }
  if (dialoguePortraitEl && dialogueNameRowEl) {
    let portraitUrl: string | null = null;
    try { portraitUrl = getDialoguePortraitUrl(speaker); }
    catch (e) { portraitUrl = null; } // モデル生成に失敗しても会話自体は止めない
    if (portraitUrl) {
      dialoguePortraitEl.src = portraitUrl;
      dialoguePortraitEl.style.display = 'block';
    } else {
      dialoguePortraitEl.style.display = 'none';
    }
    dialogueNameRowEl.style.display = speaker ? 'flex' : 'none';
  }
  renderDialogueLineText(text, speaker);
  if (typeof window.SFX !== 'undefined') window.SFX.cursor();
}

/** 会話中の話者を軽く跳ねさせ、頭や右手を小さく動かす。 */
function updateDialogueSpeakerAnimation(elapsedMs: number): void {
  const model = dialogueSpeakerModel || (window as any).dialogueSpeakerModel;
  if (!dialogueOpen || !model?.userData?.dialogueTalkAnim) return;
  const u = model.userData.dialogueTalkAnim;
  const t = elapsedMs * 0.001 + u.phase;
  model.position.y = u.baseY + Math.abs(Math.sin(t * 4.2)) * 0.035;
  model.rotation.z = u.baseRotZ + Math.sin(t * 2.1) * 0.018;
  if (model.userData.headGroup) model.userData.headGroup.rotation.y = Math.sin(t * 2.4) * 0.04;
  if (model.userData.armR) model.userData.armR.rotation.x = Math.sin(t * 3.1) * 0.08;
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
function updateTakeoTutorialCursor(line: any): void {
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
    if (dialogueTypingActive) {
      finishDialogueLine();
      return;
    }
    advanceDialogue();
  });
}

// 会話中は決定キーでも読み進められるようにする。初回のタケオ講座では
// キーボード/スマホの決定操作だけを許可し、移動やメニュー操作は受け付けない。
window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (!dialogueOpen || !['z', 'enter', ' '].includes(e.key.toLowerCase())) return;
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
  showDialogue(lines, () => {
    storyFlags[flagKey] = true;
    const saveFn = typeof window !== 'undefined' ? window.saveGame : (globalThis as unknown as Window).saveGame;
    if (typeof saveFn === 'function') saveFn(false);
    if (onComplete) onComplete();
  });
}

/**
 * setTimeout()でストーリー演出(showDialogue/showDialogueOnce等)を遅延実行するための
 * 安全なラッパー (2026/08/17 追加、バグ対策)。
 */
function scopedStoryTimeout(callback: () => void, delay: number): number {
  const getGen = (): any => (typeof window !== 'undefined' ? window.mazeSceneGeneration : (globalThis as unknown as Window).mazeSceneGeneration);
  const scopedGeneration = typeof getGen() === 'number' ? getGen() : null;
  return setTimeout(() => {
    const nextGen = getGen();
    const changed = (scopedGeneration !== null)
      && (typeof nextGen === 'number')
      && nextGen !== scopedGeneration;
    if (changed) return; // 予約後に場面が切り替わっていたので、演出を出さずにキャンセル
    callback();
  }, delay) as unknown as number;
}

/* ---------------------------------------------------------
   ストーリーテキスト本体 (たたき台。ステージ3以降は同じ形式で追記していく)
--------------------------------------------------------- */
const STORY: Record<string, any> = {
  // 2026/08/13 全面改訂: タケオが最初から一時的に同行し、ステージ1クリア後に離脱する構成に変更。
  opening: [
    '── ゴォォォ……。あたりを 飲みこむような、荒れくるう 波の音。',
    '小さな船が、大きなうねりのたびに 木の軋む悲鳴をあげていた。',
    '（雨と しぶきで、前も見えない……甲板を つかむ手にも、力が入らない……）',
    'ひときわ大きな波が 船を のみこんだ瞬間、視界が 真っ暗になった。',
    '── しばらくして。あたりが 妙に静かになる──まるで海そのものが 息をひそめたように。',
    '暗闇の中、何かが 小さく 光ったような 気がした。',
    { name: 'あなた', text: 'いてて……。' },
    { name: '？？？', text: 'おぉ？ なんだなんだ？' },
    '波打ちぎわに倒れていた あなたの周りだけ、砂が うっすらと 甘い香りに 包まれていた。',
    '（？？？は それに気づいていないようだった）',
    { name: 'あなた', text: 'ここは どこ……？ ぼくは……だれ……？' },
    { name: '？？？', text: 'ここは おかしな島だが……まぁ よくこんな辺鄙な場所に来たな〜。まぁ ゆっくりしてな。' },
    'こうして、あなたの「おかしな島」でのぼうけんが はじまる。',
  ],

  // 2026/08/17 全面改訂: 「10行一気読み」で分かりにくいとの指摘を受け、
  // 「短い操作説明 → 施設を実際に歩いて回る実習ツアー(合成屋→どうぐや→釣り場→船)」の
  // 構成に変更。各施設の説明は、その場に到着した時だけ短く表示する。
  // 2026/08/18 改訂: 操作マニュアルの読み上げのような口調だったのを、
  // 目の前で困っている(記憶喪失の)主人公に、タケオが実際に語りかけている
  // 口調に書き直した(「他人事っぽい」との指摘への対応)。
  takeoIslandTutorial: [
    { name: 'タケオ', text: 'さて……そんな行くあてもなさそうな顔してるし、まずは俺がこの島の歩き方を教えてやるよ。説明のあいだは大人しく話を聞いてろ。' },
    { name: 'タケオ', text: '歩くのはWASDか矢印キー、スマホなら左のスティックだ。人や物に近づいてZ・Enter・Spaceを押せば、話したり調べたりできるぞ。難しく考えるな、すぐ慣れる。' },
    { name: 'タケオ', text: 'どうぐやと食材合成屋も広場にあるにはあるが、あそこはまだ開いてない。今使える場所だけ、俺が案内してやるよ。' },
    { name: 'タケオ', text: 'ほら、この黄色い道しるべについてこい。迷子になっても知らんぞ……なんてな、ちゃんと最後まで連れてってやるから安心しな。' },
  ],
  takeoWaypointFishing: [
    { name: 'タケオ', text: 'ここが つり場だ。つりざお・えさが揃えば、お前でも魚くらい釣れるようになる。釣った魚は食って腹の足しにしろ。' },
    { name: 'タケオ', text: 'ステージへ出るたびに 胃袋を1つ使う。腹ペコで倒れる前に、魚を食うか、島のパーティ画面で出発前に回復しとけよ。', tutorialTarget: '#island-currency', tutorialCursorLabel: '胃袋の残り' },
  ],
  takeoTutorialPortReached: [
    { name: 'タケオ', text: 'おう、ちゃんとついてこられたな。見どころあるじゃねぇか。ここがステージへ出発する船だ。' },
    { name: 'タケオ', text: '船の前でZ・Enter・Spaceを押せば出発を聞かれる。戦い方は、最初の敵と会った時に俺が実際に見せてやる。まずは押してみな！' },
  ],

  // 2026/09/25 追加: 港に着いた直後(takeoTutorialPortReachedの直後)、まだ仲間が
  // 一匹もいない(パーティが空)ことにタケオが気づき、「自分だけの仲間を描いてみよう」と
  // 誘う専用イベント。この後character-draw.tsのお絵かきモーダルが開く。
  // 初回の一度きり(storyFlags.drawnFirstAllyで判定)。
  takeoDrawAllyIntro: [
    { name: 'タケオ', text: 'って、おい待てよ。お前……よく考えたら、まだ仲間が一匹もいねぇじゃねぇか。' },
    { name: 'タケオ', text: 'このまま送り出すのは さすがに心配だ。……よし、ちょっと待ってろ。' },
    { name: 'タケオ', text: 'ほら、紙とクレヨンだ。頭に浮かんだやつを、適当でいいから描いてみな。' },
    { name: 'タケオ', text: '下手でも気にすんな。お前が描いたぶんだけ、そいつの力になる。属性の色も選んでいいぞ。描けたら「できた！」を押しな。' },
  ],

  // 2026/08/17 追加: 島を出て初めてステージ1へ入った直後の実戦導入。
  // (胃袋の説明は島の実習ツアーで済んでいるため、ここでは繰り返さずステージ内容に絞る)
  // 2026/10/01 変更: 村の刷新(village-town.ts)に合わせて、ゲートへ向かう前に村で準備する流れに変更。
  // 初回だけ、どうぐや→おばあさんの家の宝箱を終えるまでゲートが開かない(village-town.tsのチュートリアル)。
  stage1VillageTutorial: [
    { name: 'タケオ', text: 'ここが 最初の冒険の入口だ。ゲートへ向かう前に、まずは村で準備を整えよう。' },
    { name: 'タケオ', text: 'どうぐやを のぞいて、おばあさんの家の宝箱も 開けてみな。建物の入口に近づくと出る「Z」の表示を押せば(スマホはタップ)、中に入れるぞ。' },
    { name: 'タケオ', text: '準備ができたら奥のゲートだ。近づいて「はい」を選べば、ケーキのしまの探索が始まる。' },
    { name: 'タケオ', text: '探索中は、敵の頭上の「！」が赤いときに近づくと戦闘になるから気をつけな。分からなくなったら、画面の目的地表示とミニマップを見れば大丈夫だ。' },
  ],

  /** 記憶がないまま船に向かおうとした時に割りこむ引き止め (2026/08/13 追加) */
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
    { name: 'タケオ', text: 'おっと、さっそく敵さんだ！ 操作は難しくない、実際にボタンを押しながら覚えていこうぜ。' },
  ],

  // 2026/08/18 追加: つかまえる/総攻撃/にげる・もどるは実戦練習の対象外なので、
  // 各ボタンを初めて押したタイミングで一言だけトースト表示する(1回きり)。
  takeoAdviceCaptureToast: '「つかまえる」は、弱らせた敵を仲間にできるチャンスだ！',
  takeoAdviceAllOutToast: '「総攻撃」は、まだ行動していない仲間たちで一気に攻める技だ！',
  takeoAdviceRunToast: '「にげる」は戦闘から離れるコマンド。「もどる」は選び直しに使えるぞ！',
  // 2026/08/18 追加: とくぎは初回戦闘の実習には含めず、
  // 初めて押した瞬間にこちらを一言だけ表示する(2026/10/08: とくぎはLv.1から使える設計に変更)
  takeoAdviceSkillToast: '「とくぎ」は MPを使う強力なわざだ。使える技と効果を見てから選べるぞ！',

  // 島メニューの段階解放時に流す短い説明。機能を開いた瞬間に目的が分かるようにする。
  islandMenuUnlockDex: [
    { name: 'タケオ', text: '仲間のことを詳しく見たくなったら、島メニューの「ずかん」を見てみよう。' },
  ],
  islandMenuUnlockFood: [
    { name: 'タケオ', text: '島メニューに「もちもの」と「島をデコる」が増えたぞ。食べ物を確認したり、島のスポットを飾ったりできる！' },
  ],
  islandMenuUnlockCooking: [
    { name: 'タケオ', text: '「料理・おべんとう」が使えるようになったぞ。食べ物を組み合わせて、探索の準備をしよう！' },
  ],

  // 2026/08/13 追加: ステージ1 1階/2階に入った直後の「甘い匂い」会話
  stage1FloorOneSmell: [
    { name: 'あなた', text: 'わあ、この洞窟、甘い香りがする！ 奥でスイーツパーティでもしているのかな？' },
    { name: 'あなた', text: 'おいしそうな香りだな〜。くんくん……あれ？ なにしにきたんだっけ？' },
    { name: 'タケオ', text: 'めしを さがしにきたんだろ！ しっかりしろ！' },
    { name: 'あなた', text: 'あ、そうだった！ 船に乗せる食べ物を 探すんだった！' },
    { name: 'タケオ', text: 'そうだ！ ……でも 確かに、奥から めちゃくちゃ甘くて おいしそうな匂いがするな。あの匂いの正体を 確かめに行こうぜ！' },
  ],
  stage1FloorTwoSmell: [
    { name: 'あなた', text: 'くんくん！ いい香り、甘い匂いがしてくるよ！' },
    { name: 'タケオ', text: 'お、おお……！ ほんとだ、鼻が曲がりそうなくらい 甘ぇ匂いがするな！' },
    { name: 'あなた', text: 'ケーキかな？ ドーナツかな？ おなか すいてきちゃったな〜！' },
    { name: 'タケオ', text: 'おいおい、よだれ垂れてるぞ！ ……よし、匂いのする方に 気をつけながら 進んでみようぜ。どんな甘いやつが 潜んでるか 楽しみだな！' },
  ],

  // 2026/08/13 全面改訂: ボス部屋に着くと自動でケーキに駆け寄り→踏みつぶされる、の一幕を挟んでから本編の会話へ
  stage1BossIntro: [
    'ボスの間に たどりつくと、大きなお宝が目に入った。',
    { name: 'あなた', text: 'わーーーーい！ 巨大なケーキだ！' },
    '(あなたは 迷わず ケーキへと 走りだした)',
    { name: 'ホールケーキ王', text: '誰だ、余の眠りを妨げる奴はー！' },
    { name: 'あなた', text: 'ぎゃん！' },
    '(あなたは ホールケーキ王に 踏みつぶされた)',
    { name: 'タケオ', text: 'おい！！ 大丈夫か！？' },
    { name: 'ホールケーキ王', text: 'フフフッ♪ 余をただのお菓子だと思って近づいたな？ 甘いのは味だけじゃない、お前たちの考えだー！' },
    { name: 'あなた', text: 'ふ、踏まれた……。でも 小悪魔みたいで生意気だけど、すっごく美味しそう……！' },
    { name: 'タケオ', text: '気をつけろ！ あいつをやっつけて、船に乗せる ごちそうを 手に入れるぞ！' },
  ],
  stage1BossVictory: [
    { name: 'ホールケーキ王', text: '……くっ。まさか この余が……' },
    { name: 'ホールケーキ王', text: '待て……お前に 伝えねばならぬ ことがある。この島の「あまみ」が…… どこかへ 吸い取られておるのだ……' },
    { name: 'あなた', text: '吸い取られてる……？ 誰かに？' },
    { name: 'ホールケーキ王', text: '……分からぬ。だが 深い海の底から、そんな 気配がする。' },
    'ホールケーキ王は それ以上語らず、静かに座りこんだ。',
    'こうして、船に乗せる食料と、ボスからの手がかりを手に入れ、あなたたちは 島へ戻った。',
    { name: 'あなた', text: 'ふぅ〜！ 無事に島に戻ってきたね！ 船に食料もたくさん積めたぞ〜！' },
    { name: 'タケオ', text: 'おう！ 洞窟のデカいケーキも食えたし、宝箱もゲットできたし、大成功だったな！' },
    { name: 'あなた', text: 'タケオさん、一緒についてきてくれてありがとう！ すっごく心強かったよ！' },
    { name: 'タケオ', text: 'ヘヘッ、礼には及ばねぇよ。ガッツもあるし、戦い方も バッチリ覚えたみたいだな。' },
    { name: 'タケオ', text: '……よし！ これだけの食料と腕前があれば、あとは お前ひとりで 大丈夫だな。' },
    { name: 'あなた', text: 'ええっ！？ タケオさんは 一緒に行かないの！？' },
    { name: 'タケオ', text: '俺は この島が 気楽で気に入ってんだよ。それに、世界を見るのは お前自身の 冒険だろ？ 記憶を探す旅、気をつけて行ってこいよ！' },
    { name: 'あなた', text: 'タケオさん……うん！ ぼく、頑張って 自分の記憶を探してくるよ！ 本当にありがとう！' },
  ],

  stage2BossIntro: [
    '奥の広間には、几帳面に積まれた羊羹の山と、その頂に座す将軍の姿があった。',
    { name: '羊羹将軍', text: 'ふむ……そなたが うわさの旅人か。' },
    { name: 'あなた', text: 'うわさ？ ぼくの こと知ってるの？' },
    { name: '羊羹将軍', text: '風の噂でな。ケーキのしまの主を たおしたとか。' },
    { name: '羊羹将軍', text: 'わがしのしまの ほこりにかけて、退くわけには いかぬ。' },
  ],
  // 2026/08/14 追加: ステージ2 森1階に入った直後。タケオがもういないことに、ふとしたはずみで気づく一幕。
  stage2FloorOneMood: [
    { name: 'あなた', text: 'あ、タケオさん、この森けっこう蒸し暑くな……' },
    { name: 'あなた', text: '……あ、そうだった。タケオさんはもう、島に残ったんだった。' },
    'くせで、つい話しかけてしまった。',
    { name: 'あなた', text: 'よし……ひとりでも、ちゃんとやっていくぞ。' },
  ],
  // 2026/08/14 追加: ステージ2 森2階に入った直後。羊羹将軍配下の「もち兵隊」に足止めされる一幕。
  stage2FloorTwoMood: [
    '行く手に、四角い体を直立させた「もち兵隊」が並んでいる。',
    { name: 'もち兵隊', text: 'そこ止まれー！ 将軍のお許しなくば、この先は通行禁止であーる！' },
    { name: 'あなた', text: 'でも、通してもらわないと……' },
    '気合いを入れなおして、あなたは もち兵隊たちの間を 進んだ。',
  ],

  stage2BossVictory: [
    { name: '羊羹将軍', text: '見事……しかし これで わかったであろう。' },
    { name: '羊羹将軍', text: 'この島々の 味が、何かに 奪われておる…… 深い海の底から……' },
    { name: 'あなた', text: 'ホールケーキ王も 同じことを言ってた。' },
    { name: '羊羹将軍', text: '……やはりな。この先の島々でも、同じ話を聞くことになろう。' },
    '羊羹将軍の言葉に、あなたは静かに うなずいた。',
  ],

  stage4BossIntro: [
    { name: 'タケオ', text: 'カニ軍団の 気配がする……ここは オレも 一緒に戦うよ。' },
    { name: 'あなた', text: 'タケオが 一緒だと 心強いよ！' },
    { name: 'ケガ二マン', text: 'ほう……島の案内人まで 連れてくるとはな。' },
    { name: 'ケガ二マン', text: 'だが 誰が来ようと、この波打ちぎわは 通さぬ！' },
    'ケガ二マンが 巨大なハサミを 打ち鳴らし、身構えた。',
  ],
  stage4BossVictory: [
    { name: 'ケガ二マン', text: 'ば、ばかな……この オレが……' },
    { name: 'ケガ二マン', text: 'カニロードさま……おれは、命令を……' },
    'ケガ二マンの体が、黒いしぶきとなって ゆっくり崩れていく。',
    'しぶきの一部は消えず、波音の中で しばらく その場に漂っていた。',
    { name: 'タケオ', text: '……なんだ、あれ。こっちへ 来るぞ……！' },
    '黒いしぶきが、タケオの足もとから じわりと のぼっていく。',
    { name: 'あなた', text: 'タケオ、離れて！ そいつから 離れるんだ！' },
    { name: 'タケオ', text: 'う、動けない……体が、勝手に……！' },
    'タケオの声が、ほんの一瞬だけ 別の誰かの声と重なった。',
    { name: 'あなた', text: 'タケオ！ おれの声が聞こえる！？' },
    '返事はない。波の音だけが、長く ふたりの間を流れた。',
    'やがて黒いしぶきは、何事もなかったように タケオの体へ消えていった。',
    { name: 'タケオ', text: '……あれ？ おれ、いま……' },
    { name: 'あなた', text: '黒いものに つかまってたんだ。覚えてないの？' },
    { name: 'タケオ', text: '……いや、何も。心配かけて すまない。' },
    'タケオは笑った。けれど、その目は一度だけ 深い海のほうを見ていた。',
  ],

  // ステージ4の海へ入る前に、カニ軍団が食料を集めている理由を短く示す。
  stage4Intro: [
    { name: 'あなた', text: 'この島の海、あちこちに 食料の箱が 流されてる……。' },
    { name: 'タケオ', text: 'カニ軍団が 近くの島から 食べ物を取り上げてるらしい。カニロードの城へ 運んでるんだと。' },
    { name: 'あなた', text: '食べ物を独り占めしてるなら、止めないと！' },
    { name: 'タケオ', text: 'おう。ただし、相手は荒波とカニだ。おれも一緒に行くぞ。' },
  ],

  stage5BossIntro: [
    '澄みきった水の底に足を踏み入れると、見覚えのある影が ゆらりと揺らめいた。',
    { name: 'ホールケーキ王(のようなもの)', text: '誰だ、余の眠りを妨げるとは……。' },
    '(え……? この声、たしかに聞いたことが……)',
    'まばたきをした瞬間、その姿は 羊羹将軍に、マスクメロン将軍に、ケガ二マンに、つぎつぎと 移り変わっていく。',
    'すべての影が とけあうように ひとつになり、最後に残ったのは 静かにたたずむ人影だった。',
    { name: '海の精霊', text: 'よく ここまで たどり着いたね。' },
    { name: 'あなた', text: '今の……みんな、幻だったの……？' },
    { name: '海の精霊', text: 'ええ。わたしは、あなたが これまで戦ってきた 相手たちの すがたを 借りて、力試しを していただけ。' },
    { name: '海の精霊', text: '本当のわたしは、この海の底に住む 精霊。あなたが 本物の力を つかんだか、この目で たしかめたくてね。' },
    { name: 'あなた', text: 'スイートポテトに 言われて 来ました。もっと 強くなりたくて……' },
    { name: '海の精霊', text: 'いいだろう。ただし、力は 与えるものじゃない。' },
    { name: '海の精霊', text: '自分で つかみとるものだ。さあ、わたしを 本気にさせてごらん。' },
    '海の精霊が まとう水が、ゆっくりと うずを巻きはじめた。',
  ],
  // 2026/09/14 修正: 「①幻の演出→②応援ビジョン→③カニロードの名前→④しずく→⑤フォーク」と
  // 短い行数に5つの話題が詰め込まれていて「話の流れが分からない」との指摘を受けて整理。
  // ・誰の幻だったか(4人の名前)を明記し、応援ビジョンの意味を地の文で直接説明する
  // ・「カニロード」はステージ4で既に名前が出ている相手なので、初出しではなく
  //   「この先に待っている、と確認する」形に言い換えて唐突感を減らす
  // ・2つの贈り物(しずく/フォーク)は、間に地の文の一拍を置いてから渡すことで
  //   「畳みかけ」で読みづらくなるのを防ぐ
  stage5BossVictory: [
    { name: '海の精霊', text: 'ふふ……なかなか やるじゃないか。' },
    { name: '海の精霊', text: 'その ひたむきさ、たしかに 見せてもらったよ。' },
    '一瞬、水の中に ホールケーキ王・羊羹将軍・マスクメロン将軍・ケガ二マンの姿が 重なって見えた気がした。まるで、みんなが 応援してくれていたかのように。',
    { name: 'あなた', text: '今の……もしかして、みんなが 力を貸してくれてたのかな。' },
    { name: '海の精霊', text: 'さあ、どうだろうね。ここで出会うものは みな幻——でも、あなたの中に育った力は、本物だ。' },
    '海の精霊は そう言うと、静かに うなずいた。',
    { name: 'あなた', text: 'ありがとう、海の精霊。……この先には、カニロードが 待ってるんですよね。' },
    { name: '海の精霊', text: 'すぐには むずかしいだろうね。だが、たしかに 強くなった。' },
    { name: '海の精霊', text: 'これを 持っていきなさい。「海の精霊の しずく」。あなたの 歩みを、これからも 見守っている。' },
    // 2026/09/11 追加: 「魔法のフォーク」とどめミニゲームの入手経路。
    { name: '海の精霊', text: 'それと……もうひとつ、渡したいものが あるんだ。' },
    { name: '海の精霊', text: 'この ふしぎな フォーク。ここぞという 決めどころで、その力を借りて とどめを刺せるはずだ。' },
    { name: 'あなた', text: 'しずくに、フォーク……。二つも、ありがとうございます。大事に 使わせてもらいます。' },
    '海の精霊は そう言うと、静かに 波間へ とけていった。',
  ],

  stage5Intro: [
    { name: 'あなた', text: 'タケオを 助けるためにも……もっと 強くならないと。' },
    { name: '海の精霊', text: 'ここは、海の大精霊へ続く試練の入り口。力を望むなら、自分の足でつかみなさい。' },
    { name: 'あなた', text: 'わかった。タケオも、島のみんなも守れる力がほしい！' },
  ],

  /**
   * ステージ5クリア後、島に戻ってきた時に一度だけ再生される演出 (2026/09/13 追加)。
   * 「タケオ不在のままスイートポテトが案内役をしているのに、そのことに触れないまま
   * 話が進むのが唐突」との指摘を受けて追加。takeoCurseAftermathで仄めかしただけだった
   * 「あんない役の交代」を、ここではっきりセリフで確定させる。
   * ステージ6(次のステージ)が解放済み = ステージ5クリア済みの目印として使う。
   */
  stage5SweetPotatoGuideStart: [
    'しまに もどると、港で スイートポテトが まっていた。',
    { name: 'スイートポテト', text: '……おかえり。海の精霊の ちから、うけとれたみたいだね。' },
    { name: 'あなた', text: 'うん。……でも、タケオは まだ 見つからない。' },
    { name: 'スイートポテト', text: 'そう……。あせらなくて いいよ。' },
    { name: 'スイートポテト', text: 'タケオが もどってくるまでの あいだ、わたしが かわりに あんないする。' },
    { name: 'あなた', text: 'スイートポテトが……?' },
    { name: 'スイートポテト', text: 'うん。お店番より 得意ってわけじゃ ないけど……ひとりで 行かせるよりは、ましでしょ。' },
    { name: 'スイートポテト', text: 'つぎの しまには、あたらしい 気配がする。用心して 進んでね。' },
    { name: 'あなた', text: 'ありがとう、スイートポテト。……いっしょに いこう。' },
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
    { name: 'タケオ', text: '……あ、ああ。おかえり。……なんでも、ねえよ。' },
    { name: 'タケオ', text: 'ただ……カニ軍団のしまを越えたあたりから、胸の奥が 妙に疼きやがるんだ。' },
    { name: 'タケオ', text: '……あいつの気配が、近くなってる。俺がここで のんびりしてる暇は ねぇみたいだ。' },
    { name: 'あなた', text: 'あいつ……？ タケオ、一体だれのこと――' },
    { name: 'タケオ', text: '……すまねぇ。ちょっと ひとりで 海を見てくる。心配すんな。' },
    'そう言い残すと、タケオは 呼びとめる声にも耳を貸さず、足早に 港の船へと向かってしまった。',
    '残されたのは、静まりかえった 島の中央広場だけだった。',
    '── 数刻後。',
    'どうしても タケオのことが心配になった あなたは、船を出し、彼の向かった海の奥へと 追跡を試みた。',
    'だが、霧が立ち込める 海域の深部へ 踏み込んだ瞬間――',
    '全身の毛穴が 粟立つような、圧倒的で 凍てつく「冷たい気配」が あたり一面を 支配した。',
    '霧の向こうから、巨大なハサミが 水面を裂くような 鈍い重低音が 響きわたる。',
    '声すら出ない。手足が 鉛のように重く固まり、一歩も 前に踏み出せない。',
    'いまの自分たちの力では、決して 届かない「深淵の怪物」の存在を、骨の髄まで 思い知らされた。',
    '命からがら しまへ 逃げ戻った あなたは、港の砂浜に へたりこんでしまう。',
    { name: 'スイートポテト', text: '……ひどい顔してるね。深くまで 追いかけちゃったんでしょ。' },
    { name: 'あなた', text: 'スイートポテト……！ あの海の奥に、とんでもない化け物が……タケオは、あんな場所に……！' },
    { name: 'スイートポテト', text: 'タケオはね、昔 あの「カニロード」と戦って、深い呪いを受けちゃったんだ。' },
    { name: 'スイートポテト', text: 'あいつ、ひとりでケリをつけようとしてるけど……今のままじゃ、タケオも あなたも ひとたまりもないよ。' },
    { name: 'あなた', text: 'そんな……！ どうにかして、タケオを 助ける方法はないの！？' },
    { name: 'スイートポテト', text: '……ひとつだけ、心当たりがある。' },
    { name: 'スイートポテト', text: 'この先の海に眠る「海の精霊」のしまへ 行ってみて。精霊の 力を借りられれば、あの気配にも 抗えるはず。' },
    { name: 'あなた', text: '海の精霊……！ わかった、すぐに行ってみる！ タケオを、絶対に連れ戻す！' },
    { name: 'スイートポテト', text: 'うん。タケオが 戻るまでは、わたしが お店の合間に 島を案内してあげるから。気をつけてね！' },
  ],

  // 2026/08/15 追加: ステージ6クリア(=ステージ7解放)直後、スイートポテトが一言だけ
  // 顔を出して次の島の注意点を予告する。「次は釣り竿がないとクリアできない」ことを
  // ネタバレしすぎない範囲でそれとなく伝える演出。
  // 2026/08/16 追加: ステージ6(魚介のしま) 1階、釣りゲートに気づく直前の一幕。
  stage6FloorOneMood: [
    { name: 'あなた', text: 'お、潮の香り！ さすが 魚介のしまってかんじだ。' },
    { name: 'あなた', text: 'この先……あれ？ なんだか水路が 大きな網で ふさがれてるぞ。' },
    '網の向こうには、キラキラした魚の影が いくつも見える。',
    { name: 'あなた', text: 'なるほど……ここは 魚を釣らないと、先に進めないみたいだ。' },
    'えさ箱を確認すると、まだ 十分な量が残っていた。',
    { name: 'あなた', text: 'よし、つりざお、忘れずに持ってきてよかった！ さっそく やってみよう。' },
  ],
  // 2026/08/16 追加: ステージ6 2階、うに大王の気配を感じる一幕。
  stage6FloorTwoMood: [
    { name: 'あなた', text: 'ふぅ、なんとか 1階は 突破できたぞ。……水が だんだん 深くなってきたな。' },
    '奥のほうから、低いうなり声のようなものが 響いてくる。',
    { name: 'あなた', text: 'うに大王……港のおかみさんが 言ってた、とにかく硬いってやつか。' },
    '足元の砂の上に、大きなトゲの抜け殻が いくつも転がっていた。',
    { name: 'あなた', text: '……これ、うに大王が 暴れた跡なのかな。相当な相手みたいだ。' },
    'つりざおを 握りなおし、あなたは 深呼吸をひとつした。',
    { name: 'あなた', text: '気を引きしめて、行こう。' },
  ],

  stage6BossIntro: [
    '広い水底のホールの中央に、無数のトゲを持つ 巨大なうにの姿があった。',
    { name: 'うに大王', text: 'ほう……このワシの間まで 迷いこんできたか、小さき客人よ。' },
    { name: 'あなた', text: 'うに大王……船に積む食料を わけてほしくて 来たんだ。' },
    { name: 'うに大王', text: 'フン。噂は 聞いておる。ケーキの王も、わがしの将軍も 下したそうだな。' },
    { name: 'うに大王', text: 'だが このワシは、殻も 中身も 一筋縄ではいかんぞ。' },
    { name: 'うに大王', text: '……ん? お前、どこかで 会ったこと あったか……？' },
    { name: 'あなた', text: 'え……？ ぼくは 初めて 来たと 思うけど……' },
    { name: 'うに大王', text: 'フン、気のせいか。トゲが 鈍って、目まで おかしくなったかな。' },
    { name: 'うに大王', text: '……この殻を 割れるだけの覚悟が、お前にあるか？' },
    { name: 'あなた', text: 'やってみないと わからないよ！ 覚悟なら、とっくに決めてる！' },
    'うに大王が トゲを逆立て、ゆっくりと 身構えた。',
  ],

  // 2026/08/16 修正: 従来はスイートポテトの一言カメオのみだったが、
  // その前に本来あるべき うに大王本人の決着会話を追加した。
  stage6BossVictory: [
    { name: 'うに大王', text: '……ば、ばかな。この 硬い殻が……破られるとはな。' },
    { name: 'うに大王', text: 'フフ……見事だ。中身まで しっかり味わっていくといい。' },
    '大きな殻が ゆっくりと開き、中から たっぷりの海の幸が あふれ出た。',
    { name: 'あなた', text: 'わあ……! こんなに たくさん……ありがとう、うに大王。' },
    { name: 'うに大王', text: '……礼には及ばぬ。ただ、気をつけよ。この先の島でも、味が 薄まっておるという噂は 耳にする。' },
    { name: 'あなた', text: '……うん。深いところの、あの声のことだよね。ちゃんと 確かめてくる。' },
    'こうして、船に乗せる食料を また ひとつ 手に入れた。',
    { name: 'スイートポテト', text: '……お疲れさま。うに大王、ちゃんと 倒したみたいだね。' },
    { name: 'あなた', text: 'うん、なんとか。……タケオ、まだ 帰ってこないね。' },
    { name: 'スイートポテト', text: 'そうだね。……あの「気配」、まだ どこかに いる気がする。' },
    { name: 'スイートポテト', text: 'だから、あなたが 無事に帰ってくるまでが、わたしの仕事。ちゃんと 案内するから。' },
    { name: 'スイートポテト', text: 'あ、そうそう。次の島に行くなら、つりざお 忘れずに持っていきなよ。' },
    { name: 'スイートポテト', text: '……今度は、釣らないと 先に すすめないから。' },
    { name: 'スイートポテト', text: 'えさも 切らさないようにね。それじゃ、気をつけて。' },
  ],


  // 2026/08/16 追加: ステージ7(焼肉のしま) 1階、熱気に面食らう一幕。
  stage7FloorOneMood: [
    { name: 'あなた', text: 'うわ、あつっ……! なんだこの熱気、サウナみたいだ。' },
    '肌が じりじりと 焼けるように熱い。',
    { name: 'あなた', text: '炭焼き職人さんが言ってた通りだ……早く進まないと、荷物が傷んじゃうかも。' },
    '額の汗をぬぐいながら、あなたは足を速めた。',
    'かばんの中の食材が、心なしか もう しんなりし始めている気がする。',
    { name: 'あなた', text: 'よし、なるべく寄り道せずに、まっすぐ 奥を目指そう！' },
  ],
  // 2026/08/16 追加: ステージ7 2階、溶岩ステーキ王の匂いに気づく一幕。
  stage7FloorTwoMood: [
    { name: 'あなた', text: 'ここまで来ると、熱気が もう 洒落にならないな……。汗が止まらない。' },
    '奥の方から、じゅうじゅうと 何かが焼ける音と、香ばしい匂いが 漂ってくる。',
    { name: 'あなた', text: 'これが……溶岩ステーキ王の匂い、なのかな。おなかが 鳴りそうだ。' },
    '地面がうっすらと熱を持ち、靴の裏が じわりと 温かい。',
    { name: 'あなた', text: 'それにしても……たまらなく お腹が すいてきたな。' },
    '目の前で ぱちぱちと 何かが弾ける音がした。溶岩が すぐそこまで来ているのかもしれない。',
    { name: 'あなた', text: '……気を引きしめて、いこう。長居は禁物だって言われてたし。' },
  ],

  stage7BossIntro: [
    '溶岩の照り返しがまばゆい、焼き場のようなホールの奥に、湯気を上げる 巨大な肉の王がいた。',
    { name: '溶岩ステーキ王', text: 'ほほう……この熱気の中、よくぞ たどり着いたな、若造。' },
    { name: 'あなた', text: 'すごい熱気だ……! でも、船に乗せる食料が 必要なんだ。分けてほしい。' },
    { name: '溶岩ステーキ王', text: 'フン。噂は聞いておるぞ。ケーキの王も、わがしの将軍も 下したそうだな。' },
    { name: '溶岩ステーキ王', text: 'だが この身は、生半可な覚悟では 一口も渡せぬ 極上の一品よ。' },
    { name: '溶岩ステーキ王', text: 'む……？ お前の顔、どこかで 見た気が……いや、うまそうな匂いに 見覚えがあるだけか。' },
    { name: 'あなた', text: 'ぼ、ぼくは 食べ物じゃ ないよ！？' },
    { name: '溶岩ステーキ王', text: 'ふはは、冗談だ。……いや、半分は 本気だがな。' },
    { name: '溶岩ステーキ王', text: '焼かれる覚悟は あるか？ わしを 倒せたなら、認めてやろう。' },
    { name: 'あなた', text: '望むところだ! 負けないぞ！' },
    '溶岩ステーキ王の体から、ゆらりと 陽炎のような熱気が 立ちのぼった。',
  ],
  stage7BossVictory: [
    { name: '溶岩ステーキ王', text: '……ぐ、うう。この わしが……焼き負けるとは……。' },
    { name: '溶岩ステーキ王', text: 'フフ……いい根性だ。これだけの熱の中で 最後まで立っておったとはな。' },
    '溶岩ステーキ王の体から、香ばしい湯気とともに 肉汁があふれ出す。',
    { name: 'あなた', text: 'ふう……あっつい。でも、すっごく いい匂い……!' },
    { name: '溶岩ステーキ王', text: '持っていけ。ただし……この先の島でも、味が薄まっているという話は 聞くと思うぞ。' },
    { name: '溶岩ステーキ王', text: '深いところで 何かが起きておる。……お前になら、突き止められるやもしれぬな。' },
    { name: 'あなた', text: 'ホールケーキ王も、羊羹将軍も、同じことを言ってた。……ちゃんと 確かめてくる。' },
    { name: '溶岩ステーキ王', text: 'ふ……頼もしいことだ。焼け跡くらい、気にせず 進むといい。' },
    { name: 'あなた', text: 'ありがとう、溶岩ステーキ王。おいしそうな匂い、忘れないでおくね。' },
    'こうして、船に乗せる食料と、また一つ 手がかりを 手に入れた。',
    'あなたは 火照った体を冷ますように、涼しい風の吹く出口へと 急いだ。',
    { name: 'シャッフルさん', text: '……お疲れさま！ 溶岩ステーキ王、ちゃんと 倒したんだね。' },
    { name: 'あなた', text: 'うん。……ねえ、シャッフルさん。タケオのこと、なにか 聞いてない？' },
    { name: 'シャッフルさん', text: 'ううん、こっちには まだ 何も。……でも、スイートポテトが 気にかけてくれてるから、大丈夫だよ。' },
    { name: 'シャッフルさん', text: 'じつはね、島に新しいお店を 開けることになったの。「食材合成屋」っていうお店だよ。' },
    { name: 'シャッフルさん', text: 'なかまを 2体かけあわせると、あたらしい なかまが うまれるの。ちょっと おもしろいでしょ？' },
    { name: 'シャッフルさん', text: '準備ができたら お店を開けるから、島に戻ったら 寄ってみてね！' },
  ],

  // 2026/08/16 追加: ステージ8(パン屋さんの島) 1階、のんびりした空気に触れる一幕。
  stage8FloorOneMood: [
    { name: 'あなた', text: 'わあ、焼きたてパンの匂い……! ふわっとして、優しい香りだ。' },
    '通路の壁には、丸いパンのような装飾が並んでいる。',
    { name: 'あなた', text: 'なんだか、ここは今までの島より のんびりした感じがするな。' },
    '棚には、粉をかぶった丸パンが ずらりと並んでいる。',
    'それでも、油断だけはしないようにと、あなたは気を引きしめなおした。',
    { name: 'あなた', text: 'よし、気をつけながら 進もう。' },
  ],
  // 2026/08/16 追加: ステージ8 2階、寝息に気づく一幕。
  stage8FloorTwoMood: [
    { name: 'あなた', text: '……あれ、なんだか スゥ……スゥ……って、寝息みたいな音が聞こえる。' },
    '通路の奥から、規則正しい大きな寝息が 響いてくる。',
    { name: 'あなた', text: 'パン屋のおじいさんが言ってた「大あくびフランスパン将軍」……もしかして、寝てるのかな？' },
    '起こすのは 気が引けたが、船の食料のことを思うと 立ち止まってはいられない。',
    'そっと近づくと、大きなパンの山が ゆっくりと 上下しているのが見えた。',
    { name: 'あなた', text: 'おっきい……あれが「大あくびフランスパン将軍」なのかな。' },
    { name: 'あなた', text: '……よし、行くしかない！' },
  ],

  stage8BossIntro: [
    '広間の中央、こんもりとした フランスパンの山の上で、大きな将軍が すやすやと 眠っていた。',
    { name: 'あなた', text: '(おっきい……! でも、本当に 寝てるだけみたいだ)' },
    'あなたは そっと 将軍に近づいた。',
    { name: '大あくびフランスパン将軍', text: 'ふわぁぁぁ……あ？ ……ん? 誰かおるのか?' },
    { name: '大あくびフランスパン将軍', text: '……あれ？ お前、さっきまで見てた夢に 出てきた気が するんだが……気のせいか。' },
    { name: 'あなた', text: 'ゆ、夢……？ ぼくが……？' },
    { name: '大あくびフランスパン将軍', text: 'ふわぁ……まあいい。寝ぼけてるだけだろう。' },
    { name: 'あなた', text: 'あ、起こしちゃった……! ええと、船に乗せる食料を 分けてほしくて……' },
    { name: '大あくびフランスパン将軍', text: 'ふわぁ……眠りを 妨げるとは いい度胸だ。目が覚めたついでに、相手をしてやろう。' },
    { name: 'あなた', text: 'ご、ごめんね! でも、負けられないんだ！' },
    '大あくびフランスパン将軍は 大きくあくびをすると、ゆっくりと 立ち上がった。',
  ],
  stage8BossVictory: [
    { name: '大あくびフランスパン将軍', text: 'ふわぁ……まいった、まいった。こりゃ、ワシの負けだな。' },
    { name: 'あなた', text: 'ふぅ……! なんとか勝てた……。ごめんね、寝てたのに起こしちゃって。' },
    { name: '大あくびフランスパン将軍', text: '気にするな。……それより、お前さんも 例の話、聞いておるか?' },
    { name: 'あなた', text: '「あまみが 吸い取られてる」って話? うん、ほかの島でも 聞いたよ。' },
    { name: '大あくびフランスパン将軍', text: 'ふわぁ……ワシも 眠りが浅くてな。深い海の底から、何かに呼ばれてる気がして 落ち着かんのだ。' },
    { name: '大あくびフランスパン将軍', text: '船に乗せる分は 持っていくといい。……気をつけて行くんだぞ。' },
    { name: 'あなた', text: 'うん、ちゃんと 突き止めてくるよ。この島の あまみも、ちゃんと 守るから。' },
    { name: 'あなた', text: 'ありがとう、フランスパン将軍。ゆっくり 休んでね。' },
    '将軍は また大きなあくびをすると、パンの山に もたれて 目を閉じた。',
    'こうして、船に乗せる食料を また ひとつ 手に入れた。',
    { name: 'イカ商人', text: '……いよっ、お疲れさま！ 大あくびフランスパン将軍にも 勝ったんだって？' },
    { name: 'イカ商人', text: 'さすが、なかなか いいところ 突いてくるじゃない。イカした 戦いっぷりだったんじゃない？' },
    { name: 'あなた', text: 'ねえ、イカ商人。……次で、たぶん 最後の島だと思う。タケオも、そこにいる 気がするんだ。' },
    { name: 'イカ商人', text: '……そっか。なら、ちゃんと 連れて帰ってきなよ。スイートポテトも、ずっと 待ってるんだから。' },
    { name: 'イカ商人', text: 'ダイヤショップのほうも、相変わらず 営業中だから。暇なときは 豆知識クイズにも 寄っていってよ。' },
    { name: 'イカ商人', text: 'それじゃ、また お店で待ってるよ〜！' },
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
    { name: 'タケオ', text: '……カニロード。おれを 操っていたのは、お前で 間違いないな。' },
    { name: 'カニロード', text: 'ふ……お前が 正気を取り戻すとはな。この城の主として、少々 誤算だった。' },
    { name: 'あなた', text: 'タケオを 元に戻して! それと、島々の「あまみ」を 吸い取ってるのも、お前なのか？' },
    { name: 'カニロード', text: '……わしは ただ、深い海の底から 命じられるまま 動いていただけよ。' },
    { name: 'カニロード', text: '食べ物を独占すれば、誰も わしから離れぬと思った。だが、それでは 島のみんなを 苦しめるだけだったな。' },
    { name: 'カニロード', text: 'その正体を知りたくば……この わしを、まず 越えてみせよ。' },
    { name: 'タケオ', text: '……行くぞ。今度こそ、おれの目で ちゃんと 決着をつける。' },
    'カニロードが 巨大なハサミを構え、静かな水底に 波紋が広がった。',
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
    { name: 'あなた', text: 'カニロード……あなたも、なにかに 追いたてられてるみたいだった。' },
    { name: 'カニロード', text: '……わしにも わからぬ。ただ、深いところから「よこせ」と ささやく声が……ずっと……。' },
    { name: 'あなた', text: 'もう食べ物を独り占めしないで。島のみんなと 分け合おう。' },
    { name: 'カニロード', text: '……ああ。わしの城に集めた食べ物は、すべて 島へ返そう。' },
    'その言葉を最後に、カニロードの体から 力が抜けていった。',
    { name: 'タケオ', text: '……終わった、のか。' },
    { name: 'あなた', text: 'タケオ……! 一緒に戦ってくれて、ありがとう。頭のほうは、もう大丈夫？' },
    { name: 'タケオ', text: '……だいぶ 楽になった。だが、まだ 完全には……戻りきれてない気がする。' },
    { name: 'タケオ', text: 'すまん……もう少しだけ、島には戻れそうにない。おれのことは 気にせず、先に進んでくれ。' },
    { name: 'あなた', text: 'そんな……! でも……わかった。絶対に、また会おうね。' },
    'タケオの姿は、そう言い残すと 静かに 波間へ とけるように 消えていった。',
    { name: 'あなた', text: '（……深いところから、なにかの声。まだ何かが 終わってない気がする）' },
    { name: 'あなた', text: 'とにかく……これで、島々の危機は ひとまず 遠ざかったはずだ。' },
    'あなたは 静かに息をつくと、城の外へ足を向けた。',
  ],

  // 2026/08/14 追加: ステージ3(フルーツパーラーのしま) 1階に入った直後の一幕。
  // 「あまみ/みなもと」の世界の謎ではなく、主人公自身の記憶探しの縦糸に寄せた小さな違和感を置く。
  stage3FloorOneMood: [
    { name: 'あなた', text: 'うわ、南国っぽいところだ！ このフルーツの匂い……なんだか、どこかで嗅いだことある気がするような……' },
    '(気のせいかな。上手く思い出せない)',
    { name: 'あなた', text: '……まあ、いっか！ とりあえず 船に積む食べ物を探そう！' },
  ],
  stage3FloorTwoMood: [
    { name: 'あなた', text: 'あれ……この先、なんとなく 行ったことがある気がする。' },
    '(でも このしまに来たのは 今日が初めてのはず。変な感じだ)',
    { name: 'あなた', text: '……気にしすぎかな。よし、先に進もう。' },
  ],

  stage3BossIntro: [
    '広間には見たこともないほど大きなフルーツの山が積まれ、その頂に鎮座する将軍の姿があった。',
    { name: 'マスクメロン将軍', text: 'ほう……そなたが、羊羹将軍を下したという 旅人か。' },
    { name: 'あなた', text: 'うん。今度は この島の食べ物を、船に積ませてもらいに来たんだ。' },
    { name: 'マスクメロン将軍', text: 'フルーツパーラーのしまの誇り、そう容易くは渡せぬ。……だが、良い覚悟をした目を しておるな。' },
    { name: 'マスクメロン将軍', text: 'よかろう。その腕前、確かめさせてもらう。' },
  ],
  stage3BossVictory: [
    { name: 'マスクメロン将軍', text: '……参った。羊羹将軍が下されたというのも、うなずける強さだ。' },
    '(将軍が静かに頭を下げた、その瞬間——)',
    '頭の奥で、何かが小さく光った気がした。',
    { name: 'あなた', text: '……あれ、今の……。' },
    '(誰かに 名前を呼ばれたような、そんな気がしたけれど、思い出せない)',
    { name: 'マスクメロン将軍', text: 'どうした？ 顔色が すぐれぬようだが。' },
    { name: 'あなた', text: 'う、ううん！ なんでもない。ちょっと目が回っただけ！' },
    'あなたは 首を振って、フルーツをたっぷり積んだ船を見送った。',
    { name: 'あなた', text: 'よし、次の島に行こう。……この胸のざわざわは、なんなんだろう。' },
  ],

  /**
   * 2026/08/16 追加: ステージ9クリア後、島に戻ってきてから再生する「本編エンディング」。
   * checkStage9EndingEvent() (island.js) から一度きりで呼ばれる。
   * ここで「島に帰ってきた、めでたしめでたし」まできっちり完走させ、
   * エンディングとしての重みを削がないようにする(ポストクレジットへの前振り)。
   */
  stage9HomecomingEnding: [
    'カニロードとの 長い戦いを終え、あなたは 静かな島へと 帰ってきた。',
    { name: 'あなた', text: 'ただいま……! やっと 帰ってこれた。' },
    { name: 'スイートポテト', text: '……おかえり。カニロード、たおしたんだね。噂は もう届いてるよ。' },
    { name: 'スイートポテト', text: '島のみんなも、これで やっと 安心して眠れるって。' },
    { name: 'あなた', text: 'うん。……タケオのことは、まだ 気がかりだけど。' },
    { name: 'スイートポテト', text: '……そうだね。でも、いまは この勝利を 喜んでもいいんじゃない？' },
    '島じゅうの人たちが、あなたの帰りを 祝ってくれた。',
    '甘い匂いが、島いっぱいに 広がっていく。',
    { name: 'あなた', text: 'ふぅ……。長い旅だったな。……でも、これで一段落だ。' },
    'こうして、あなたの ぼうけんは── ひとまず、めでたし めでたし。',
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
  // 寄生虫を含む本当の黒幕はステージ16前後まで明かさない。
  stage11BossIntro: [
    '暗い回廊の奥から、香ばしい海苔の匂いが ただよってきた。',
    { name: 'おにぎりロード', text: 'カニロードが 食べ物の独占をやめたと聞いた。ならば、次に その力を試すのは この私だ。' },
    { name: 'あなた', text: '食べ物を独占するためじゃないなら、どうして戦うの？' },
    { name: 'おにぎりロード', text: '私は、強者が どこまで強くなれるかを 確かめたいだけだ。これは挑戦状。負けても、恨みはしない。' },
    { name: 'おにぎりロード', text: 'いざ、いただきます……ではなく、勝負といこう！' },
  ],
  stage11BossVictory: [
    { name: 'おにぎりロード', text: '……見事だ。カニロードを越えた者の力、しかと味わった。' },
    { name: 'あなた', text: 'これで、もう島の食べ物を奪う人はいなくなるね。' },
    { name: 'おにぎりロード', text: '私は最初から奪うつもりはない。強くなった お前たちに、いつか また挑む。それまで、旅を続けるがいい。' },
    'おにぎりロードは、香ばしい匂いだけを残して 闇の奥へ消えていった。',
    'これは本筋の終わりではない。だが、次の旅へ進むための 新たな挑戦状だった。',
  ],

  /**
   * 2026/08/16 追加: ステージ12(不気味な森)の入り口で流れる、タケオとの再会シーン。
   * stage9BossVictory「絶対に、また会おうね」/「まだ完全には……戻りきれてない気がする」
   * の伏線をここで回収する。単なる「財布を落とした」という導入だけだと、これまでの
   * タケオの物語(操られる→自力で抗う→島を離れる)と繋がりが無かったため、
   * 「まだ抜けきらない何かの気配を辿ってきた」という、彼自身の続きの物語として書き直した。
   * 財布のくだりは、タケオらしい締まらないオチとして軽い笑いに残してある。
   */
  // 2026/08/17 追加: ステージ13「スイートポテトの記憶」。
  // 無口な店員として振る舞っていた彼女が、自分の過去と向き合い、初めて前に出て戦う章。
  stage13Intro: [
    { name: 'スイートポテト', text: '……ここから先は、私のふるさと。ずっと、見ないふりをしてた場所。' },
    { name: 'あなた', text: 'スイートポテトの ふるさと……？ どうして今まで 話してくれなかったの？' },
    { name: 'スイートポテト', text: '話したら、あなたたちまで巻きこむから。ここには、私が置いてきた「記憶」を食べて育ったものがいるの。' },
    { name: 'スイートポテト', text: '私ね、ここから逃げるときに……大切な人との約束まで、置いてきちゃったの。' },
    { name: 'あなた', text: '置いてきたんじゃないよ。取りに戻るんだ。ぼくたちも一緒に行く。' },
    { name: 'スイートポテト', text: 'でも、もう逃げない。あなたの隣で、ちゃんと戦う。……だから、力を貸して。' },
    { name: 'あなた', text: 'もちろん！ 今度はぼくたちが、スイートポテトを守る番だよ。' },
    { name: 'スイートポテト', text: '……ありがとう。じゃあ、行こう。あの甘い匂いの奥に、私の答えがある。' },
  ],
  stage13FloorIntro: [
    { name: 'スイートポテト', text: 'この道……昔、家に帰るときに通ってた。足元の光をたどれば、祭壇に着くはず。' },
    { name: 'スイートポテト', text: '敵が出たら、私も戦う。水の力で傷をいやすことができるから、ピンチのときは私の番を待ってね。' },
    { name: 'スイートポテト', text: '……あの頃の私は、誰かに「大丈夫」って言ってほしかった。今は、私が言う番だね。' },
  ],
  stage13Midpoint: [
    { name: 'スイートポテト', text: '……また、あの声がする。忘れれば楽になれるって、ずっと囁いてくる。' },
    { name: 'あなた', text: '忘れなくていいよ。つらい記憶も、スイートポテトが歩いてきた証だから。' },
    { name: 'スイートポテト', text: '……うん。じゃあ、怖いままでも進む。みんなの声を、ちゃんと聞いていたいから。' },
    { name: 'タケオ', text: 'そうそう。怖ぇときに隣に誰かいるってのは、けっこう強ぇもんだぜ。' },
  ],
  stage13BossIntro: [
    '夕焼け色の祭壇に、黒い蜜をまとった影が立っていた。',
    { name: '黒蜜の記憶喰らい', text: '……まだ、忘れられぬか。お前が捨てた悲しみも、寂しさも、すべて我が喰らってやった。' },
    { name: 'スイートポテト', text: '違う。悲しみを消したからって、前に進めるわけじゃない。私は、私の記憶を取り戻す。' },
    { name: 'あなた', text: 'スイートポテト、一緒にいこう！ ぼくたちがついてる！' },
    { name: 'スイートポテト', text: 'うん。今日だけは、お店番じゃない。スイートポテトとして戦うよ！' },
    '黒い影が剣を抜き、甘い香りを苦い煙へと変えていく。',
  ],
  stage13BossVictory: [
    '黒蜜の影が崩れ、祭壇にあたたかな光が戻ってくる。',
    { name: '黒蜜の記憶喰らい', text: '……記憶は、消えぬ。ならば、なぜ我を拒む……。' },
    { name: 'スイートポテト', text: '消さなくていいから。つらいことも、寂しかったことも、私が私でいるための一部だから。' },
    { name: 'あなた', text: 'スイートポテト、すごく強かったよ！' },
    { name: 'スイートポテト', text: '……うん。怖かった。でも、ひとりじゃなかったから、最後まで立っていられた。' },
    { name: 'スイートポテト', text: '私、もう「お店番の私」だけでいなくていいんだね。笑っても、泣いても、戦っても……私のままで。' },
    { name: 'スイートポテト', text: 'もしよかったら……これからも、あなたたちの旅に同行させて。お店も大事だけど、私の居場所は、もうここだけじゃないから。' },
  ],

  stage12TakeoReunion: [
    { name: '？？？', text: '……よお。' },
    { name: 'タケオ', text: 'ひさしぶりだな。……って、そんな驚いた顔すんなよ。' },
    { name: 'あなた', text: 'タケオ！？ ほ、ほんとに 戻ってきてくれたの！？' },
    { name: 'タケオ', text: 'おう。「絶対 また会おう」って 言ったろ？ 約束は 守る主義でな。' },
    { name: 'タケオ', text: '……つっても、まだ 本調子ってわけでも ないんだけどな。' },
    { name: 'タケオ', text: '頭の奥に、まだ 何かひっかかってる感じが 抜けなくてよ。その気配を たどってきたら、この森に行き着いたんだ。' },
    { name: 'あなた', text: 'じゃあ、この森の奥に……まだ タケオを 苦しめてるものが いるかもしれないってこと？' },
    { name: 'タケオ', text: '……たぶんな。だから 今度は、ちゃんと 自分の足で 決着つけに来た。' },
    { name: 'タケオ', text: 'あー……それと、我ながら締まらねぇ話だが、このへんで 財布も落としてる気がするんだよな。' },
    { name: 'あなた', text: 'もう……タケオさんらしいよ、それ。' },
    { name: 'あなた', text: 'うん、手伝うよ！ 今度は ぼくが、タケオを 守る番だから。' },
    { name: 'タケオ', text: 'ヘヘッ、頼もしくなったじゃねぇか。……よし、行くぞ。' },
    '木々のすきまから、なにかの視線を感じる……',
  ],

  /**
   * 2026/08/16 追加: 部屋1(松明の間)の壁の古い文字を見た直後、タケオが反応する一言。
   * ここで「彼がこの森に呼ばれる理由がある」ことをもう一段はっきりさせる。
   */
  stage12Room1TakeoUnease: [
    { name: 'タケオ', text: '……この文字、なんでか 見覚えがある気がするな。うまく 思い出せねぇけど。' },
  ],

  /**
   * 2026/08/16 追加: 部屋2(落ち葉の回廊)入口。既存の「なんだかいやな予感」に、
   * カニロード戦(stage9)の経験と結びつく一言を足し、恐怖の正体をぼんやり示唆する。
   */
  stage12Room2TakeoDread: [
    { name: 'タケオ', text: '……この感じ、前に カニロードに 操られてた時と、ちょっと 似てる気がする。' },
  ],

  /**
   * 2026/08/16 追加: ステージ12ボス「マロンライダー」戦前。getBossIntroLines(12)経由で
   * enemy.isBoss===trueのタイミングに自動で呼ばれる(battle-ui.js側の既存の仕組みをそのまま利用)。
   * タケオを蝕んでいたものの正体(の一端)として位置づける。
   */
  stage12BossIntro: [
    '森の一番奥、木々さえも寄りつかない 暗い空き地に、けものに乗った 小さな影があった。',
    { name: 'タケオ', text: '……これだ。おれの頭に 巣食ってた 気配の正体は、こいつだ。' },
    { name: 'マロンライダー', text: '……ぬしを 喰らいそこねた 忌々しい 人間が……のこのこと。' },
    { name: 'あなた', text: 'タケオを 苦しめてたのは、お前だったんだね……もう 離れてもらうよ！' },
    { name: 'タケオ', text: '悪いが、そろそろ おれの頭ん中から 出て行ってもらうぜ。今度こそ、自分の足で 決着をつける。' },
    'マロンライダーの乗った けものが、うなり声とともに 身がまえた。',
  ],

  /**
   * 2026/08/16 追加: ステージ12ボス撃破後。getBossVictoryLines(12)経由で自動再生。
   * タケオの「頭の奥のひっかかり」が晴れる=物語上の彼の一区切りとして着地させ、
   * ついでに「財布」のオチも回収する(マロンライダーの乗る けものの足元に落ちていた、という軽いギャグ)。
   */
  stage12BossVictory: [
    'マロンライダーの姿が、煙のように 薄れて 消えていく。',
    { name: 'タケオ', text: '……あ。頭の中の モヤが、すっと 晴れてくみたいだ。' },
    { name: 'タケオ', text: 'これで、ほんとの意味で 本調子だ。……悪かったな、ずっと 気をつかわせて。' },
    { name: 'あなた', text: 'ううん！ 今度は ぼくが 力になれて、うれしいよ。' },
    '足元の落ち葉をかき分けると、すっかり色あせた 古い財布が 転がっていた。',
    { name: 'タケオ', text: 'お、おおっ！？ ま、まじで 出てくるとは……。' },
    { name: 'あなた', text: 'ふふっ、ほんとに 落としてたんだ。' },
    { name: 'タケオ', text: '悪い、悪い。……よし！ これで 心置きなく、また 一緒に 旅ができるな。' },
    { name: 'あなた', text: 'うん！ また よろしくね、タケオ。' },
    { name: 'タケオ', text: '……決めた。これからは お前たちの仲間として、最後まで ついていくぜ。' },
    { name: 'システム', text: 'タケオが なかまに くわわった！' },
  ],

  /* -------------------------------------------------------
     タケオさん (島の案内役NPC。2026/07/26 追加)
     見た目は気のいい漁師のおじさんだが、将来ボスになる予定なので
     ヒントの端々に「何か知っていそうな」含みを少しずつ混ぜてある。
  ------------------------------------------------------- */
  // 2026/08/13 全面改訂: オープニングの「？？？」と初対面する場面。船が出せない理由と、
  // ステージ1限定でタケオが一時的に同行することを、ここでまとめて説明する。
  takeoFirstMeeting: [
    { name: '？？？', text: 'そういえば あんたに 自己紹介してなかったな。おれは タケオ！' },
    { name: 'あなた', text: 'はじめまして！ ぼくは……えっと……名前、思い出せないや。' },
    { name: 'タケオ', text: 'ま、いいさ。……で、さっき 船に行こうとしてただろ？ あの船は ちゃんと動くんだが……いま 出発するのは ムリだ！' },
    { name: 'あなた', text: 'えっ！？ 動くのに、どうしてですか？' },
    { name: 'タケオ', text: 'この島、食べ物がぜんぜん無いんだよ！ 腹がへっては 戦ができぬ、ってな。' },
    { name: 'あなた', text: 'そ、それは大変だ……！' },
    { name: 'タケオ', text: '……ただ、記憶のない お前を 一人でいかせるのは 心配だな。' },
    { name: 'タケオ', text: 'よし！ 最初は 俺もついていこう！' },
    { name: 'あなた', text: '本当ですか！？' },
    { name: 'タケオ', text: 'おう！ 大丈夫だ！ 食べ物を つかまえて仲間にもできるからな！' },
    { name: 'タケオ', text: 'まずは そこらの森か海で、食べ物になる生き物を つかまえてみようぜ！' },
  ],
  takeoHintsEarly: [
    [{ name: 'タケオ', text: 'ケーキのしまの奥に、なにやら気の立った主(ぬし)がおるらしいのう。' }],
    [{ name: 'タケオ', text: '宝箱は奥の方に隠れとることが多い。よう探すんだぞ。' }],
    [{ name: 'タケオ', text: 'ぼうぎょを使えば、こうげきをやわらげられる。ピンチのときは思い出すといい。' }],
    [{ name: 'タケオ', text: 'なかまが増えたら、パーティの並び順も見直してみるといいぞ。' }],
  ],
  takeoHintsMid: [
    [{ name: 'タケオ', text: 'わがしのしまにも 渡れるようになったか。気をつけて行くんだぞ。' }],
    [{ name: 'タケオ', text: '……最近、島の空気が どこかおかしい気がしてな。気のせいだといいんだが。' }],
    [{ name: 'タケオ', text: 'どうぐやは たしか、ステージ2をクリアすると開くと聞いたぞ。' }],
  ],
  takeoHintsLate: [
    [{ name: 'タケオ', text: 'ここまで来るとは、たいしたもんだ。' }],
    [{ name: 'タケオ', text: '……お前になら、話してもいいかもしれんな。いや……まだ早いか。' }],
    [{ name: 'タケオ', text: '海の底には、まだ誰も知らんことが 眠っておるものだ。' }],
  ],

  // 2026/08/02 追加、2026/08/03 復元: 釣った魚をタケオに渡した時の反応(好感度が上がるほどセリフが変わる)
  takeoFishGiftEarly: [
    { name: 'タケオ', text: 'お、魚か！ありがとよ。……お前、なかなか見所あるな。' },
  ],
  takeoFishGiftMid: [
    { name: 'タケオ', text: 'また持ってきてくれたのか。……わしも、あげ甲斐があるってもんよ。' },
  ],
  takeoFishGiftLate: [
    { name: 'タケオ', text: '……何度も何度も、律儀なやつだ。悪い気はせんな。' },
  ],
  // 2026/10/13 追加: レア魚(ブリ・マグロなど)を渡した時の特別なセリフ。
  // %FISH% は getTakeoFishGiftLines() 内で実際の魚名に置換する。
  takeoFishGiftRare: [
    { name: 'タケオ', text: '%FISH%だと……！？こいつは珍しい。……お前、相当やるな。' },
  ],

  // 2026/08/19 追加: 好感度がTAKEO_RECRUIT_FISH_THRESHOLDに初めて到達した瞬間だけの特別な会話。
  // (正式加入とは別。あくまで「魚を渡し続けたご褒美」の一回きりイベント)
  takeoAffinityMilestone: [
    { name: 'タケオ', text: 'お前……よくもまあ、これだけ魚を運んでくれたな。' },
    { name: 'タケオ', text: '礼だ、受け取っとけ。……次会う時も、期待しとるぞ。' },
  ],
  // タケオが恒久的な仲間になる瞬間の会話
  takeoRecruited: [
    { name: 'タケオ', text: '……決めた。お前についていくとするか。' },
    { name: 'タケオ', text: '海のことなら わしに任せろ。荒れた海の読み方も、腐った魚の見分け方もな。' },
    { name: 'システム', text: 'タケオが なかまに くわわった！' },
  ],

  /* -------------------------------------------------------
     スイートポテト ステージ2村での初登場 (2026/08/14 追加)
     どうぐや開店前、行商人として一度だけ挨拶し、きずぐすりを1つ渡す。
     2回目以降は短いヒント行をランダムに返す(タケオのヒント行と同じ形式)。
  ------------------------------------------------------- */
  stage2MeetSweetPotato: [
    { name: 'スイートポテト', text: '……あなた、タケオの言ってた子だ。' },
    { name: 'あなた', text: 'え、タケオさんの知り合いですか？' },
    { name: 'スイートポテト', text: '……うん。行商で島々まわってるの。今度、道具屋でも開こうかと思ってて。' },
    { name: 'スイートポテト', text: '……はい、これ。おまけ。' },
    { name: 'システム', text: 'きずぐすりを 1つ もらった！' },
    'スイートポテトは そう言うと、道具箱を しまいなおして 立ち去っていった。',
  ],
  stage2SweetPotatoHints: [
    [{ name: 'スイートポテト', text: '……この先の森、羊羹将軍の手下が うろついてるみたい。気をつけて。' }],
    [{ name: 'スイートポテト', text: '……道具屋、ここに開けたら いいなって、ちょっと思ってる。' }],
    [{ name: 'スイートポテト', text: '……タケオ、元気にしてる？ ……なんでもない。' }],
  ],
  sweetPotatoIslandAfterJoin: [
    { name: 'スイートポテト', text: '……おかえり。今日は、お店番じゃなくて……仲間として、あなたを迎えたかったの。' },
    { name: 'あなた', text: 'お店も旅も、どっちもスイートポテトだよ。' },
    { name: 'スイートポテト', text: '……ふふ。じゃあ、帰ってこられる場所を、ちゃんと守らなきゃね。' },
  ],
  takeoWithSweetPotato: [
    [{ name: 'タケオ', text: 'スイートポテト、無理して笑ってねぇか？' }, { name: 'スイートポテト', text: '……少しだけ。でも、今は隣にいてくれるから大丈夫。' }],
    [{ name: 'スイートポテト', text: 'タケオさん、魚の見分け方……今度、教えてください。' }, { name: 'タケオ', text: 'おう。お前さんには特別に、いい魚の見分け方を教えてやるよ。' }],
  ],

  // 2026/08/14 追加: 食材合成屋が解放されて初めて近づいたときの説明会話
  fusionShopExplainTakeo: [
    { name: 'タケオ', text: 'お前がここまで ずいぶん探検して回ったからな……その頑張りが、こんな新しい店まで 呼び込んだのかもな。' },
    { name: 'タケオ', text: 'おっ、ここが新しくできた「食材合成屋」だ！ シャッフルさんって子が 仕切ってるお店だぜ。' },
    { name: 'タケオ', text: 'なかまを 2体えらんで かけあわせると、あたらしいなかまが 1体うまれるんだと。' },
    { name: 'タケオ', text: 'ただし、かけあわせた2体は そのまま いなくなっちまう。よく考えて選べよ！' },
    { name: 'タケオ', text: '運が良けりゃ レア度の高いやつも うまれてくるらしいぜ。一回 試してみるといい！' },
  ],
  fusionShopExplainSweetPotato: [
    { name: 'スイートポテト', text: 'お前……じゃなくて、あなたが ここまで がんばって探検したから、こんな店まで できたのかもね。' },
    { name: 'スイートポテト', text: '……ここが 新しくできた「食材合成屋」だよ。シャッフルさんが お店番をしてるみたい。' },
    { name: 'スイートポテト', text: 'なかまを 2体えらんで かけあわせると、あたらしいなかまが うまれるんだって。' },
    { name: 'スイートポテト', text: 'かけあわせた 2体は いなくなっちゃうから……よく考えて えらんでね。' },
    { name: 'スイートポテト', text: 'たまに、すごく強い子が うまれることも あるんだって。ふふ、たのしみだね。' },
  ],

  // 2026/08/14 追加: 食材合成屋に初めて入ったとき、シャッフルさん本人による自己紹介+お店の説明
  // (コイン消費量はFUSION_COST_COINSを直接埋め込みたいので、実際の行はgetFusionShopMerchantIntroLines()で組み立てる)
  fusionShopMerchantIntro: [
    { name: 'シャッフルさん', text: 'いらっしゃい〜！ わたし この食材合成屋の店番、シャッフルさんだよ！' },
    { name: 'シャッフルさん', text: 'なんでも かきまぜて 新しいものを うみだすのが とくいなの。なかまだって、その通り！' },
    { name: 'シャッフルさん', text: 'カウンターで なかまを 2体えらんで かけあわせると、あたらしいなかまが 1体うまれるんだ。' },
    { name: 'シャッフルさん', text: '__FUSION_COST_LINE__' },
    { name: 'シャッフルさん', text: 'さあさあ、どんな子が うまれるか、いっしょに ためしてみよっか！' },
  ],

  // 2026/08/14 追加: どうぐやに初めて入ったとき、スイートポテト本人による自己紹介+お店の説明
  itemShopMerchantIntro: [
    { name: 'スイートポテト', text: '……いらっしゃい。ここの お店番をしてる、スイートポテトです。' },
    { name: 'スイートポテト', text: 'きずぐすりや 蘇生アイテム、MPのポーション、つりざおなんかを 置いてるよ。' },
    { name: 'スイートポテト', text: '装備してる頭防具や 服も、いらなくなったら ここで売れるからね。' },
    { name: 'スイートポテト', text: '旅の途中で こまったことがあったら、いつでも のぞいてね。' },
  ],

  // 2026/08/14 追加: ダイヤショップに初めて入ったとき、イカ商人本人による自己紹介+お店の説明
  diamondShopMerchantIntro: [
    { name: 'イカ商人', text: 'いらっしゃい〜！ ここは ダイヤ専門の ちょっと特別なお店、イカ商人だよ！' },
    { name: 'イカ商人', text: 'ここでは 「もういっかい！」っていう、捕獲を その場で成功あつかいにできる特別なアイテムを 売ってるんだ。' },
    { name: 'イカ商人', text: 'ダイヤは なかなか手に入らないから、ここぞという時に つかってね。' },
    { name: 'イカ商人', text: '暇な時は 豆知識クイズにも 挑戦してってね、イカした 雑学ばっかり 仕入れてあるよ〜！' },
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
  const stagesList = window.STAGES;
  const stage2Unlocked = typeof stagesList !== 'undefined' && !!stagesList.find((s: any) => s.no === 2 && s.unlocked);
  if (!stage2Unlocked) return pickRandomStoryLine(STORY.takeoHintsEarly);

  const stage3Unlocked = typeof stagesList !== 'undefined' && !!stagesList.find((s: any) => s.no === 3 && s.unlocked);
  if (!stage3Unlocked) return pickRandomStoryLine(STORY.takeoHintsMid);

  return pickRandomStoryLine(STORY.takeoHintsLate);
}

/** 初回だけ島・戦闘のチュートリアルを表示する。 */
let takeoIslandTutorialInProgress: boolean = false;
function showTakeoIslandTutorial(): boolean {
  if (typeof storyFlags === 'undefined' || storyFlags.seenTakeoIslandTutorial || takeoIslandTutorialInProgress) return false;
  takeoIslandTutorialInProgress = true;
  const lockEl = document.getElementById('takeo-tutorial-lock');
  if (lockEl) lockEl.classList.add('active');
  if (typeof window.saveGame === 'function') window.saveGame(false);
  showDialogue(STORY.takeoIslandTutorial, () => {
    storyFlags.seenTakeoIslandTutorial = true;
    takeoIslandTutorialInProgress = false;
    if (lockEl) lockEl.classList.remove('active');
    if (typeof window.saveGame === 'function') window.saveGame(false);
    // 2026/08/17 変更: 短い操作説明の後は、施設を実際に歩いて回る実習ツアーへつなげる
    // (旧仕様: 港だけへの単発誘導)
    if (typeof window.startIslandTutorialTour === 'function') window.startIslandTutorialTour();
  });
  return true;
}

/**
 * ステージ2村でスイートポテトに話しかけたときの会話行を返す (2026/08/14 追加)。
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
 * スイートポテト。ステージ4クリア直後に開くダイヤショップは、ちょうどこの切り替わりの時期にあたる。
 * 方角は、島の広場を手前(主人公の後ろのカメラ)から見たもの: どうぐや=右手 / 食材合成屋=左手 / ダイヤショップ=奥。
 */
const SHOP_REVEAL_TEXT: Record<string, { takeo: string[]; sweet: string[] }> = {
  itemShop: {
    takeo: [
      'おっ、広場の右手に 新しい店が できてるぞ！ 光の柱が 立ってるだろ？',
      'あれが「どうぐや」だ。回復薬や 釣りの道具、島のかざりを コインで 買えるらしい。',
      'いらなくなった 装備は 売ることも できるみたいだぜ。さっそく のぞいてみろよ！',
    ],
    sweet: [
      '……広場の右手に、新しいお店が できてるよ。光の柱が 立ってるところ。',
      'あれが「どうぐや」。回復薬や 釣りの道具、島のかざりが コインで 買えるんだって。',
      'いらなくなった 装備は 売ることも できるみたい。ちょっと のぞいてみよっか。',
    ],
  },
  diamondShop: {
    takeo: [
      'お、見ろよ。広場の奥に 見なれない店が できてるぞ！ 光の柱の ところだ。',
      'あれは「ダイヤショップ」。ダイヤを使って 買い物する、ちょっと特別な店らしい。',
      '捕獲を その場で成功あつかいにする「もういっかい！」が 売ってるんだと。ダイヤは貴重だから、ここぞという時に 使えよ！',
    ],
    sweet: [
      '……広場の奥に、見なれないお店が できてるよ。光の柱の ところ。',
      'あれが「ダイヤショップ」。ダイヤで 買い物をする、ちょっと特別なお店なんだって。',
      '捕獲を その場で成功にできる「もういっかい！」が 売ってるみたい。ダイヤは貴重だから、ここぞという時に ね。',
    ],
  },
  fusionShop: {
    takeo: [
      '広場の左手に 新しい店が できてるぞ！ 光の柱が 立ってる所だ。',
      'あれは「食材合成屋」。近づいたら、くわしく 教えてやるよ。',
    ],
    sweet: [
      '……広場の左手に、新しいお店が できてるよ。光の柱の ところ。',
      'あれは「食材合成屋」。近づいたら、わたしが くわしく 説明するね。',
    ],
  },
};

/** 店の紹介会話を返す。タケオがまだ島にいればタケオ、いなければスイートポテトが話す */
function getShopRevealLines(shopId: string): DialogueLine[] {
  const t = SHOP_REVEAL_TEXT[shopId];
  if (!t) return [];
  const takeoAway = typeof storyFlags !== 'undefined' && !!storyFlags.seenTakeoCurseAftermath;
  const name = takeoAway ? 'スイートポテト' : 'タケオ';
  return (takeoAway ? t.sweet : t.takeo).map(text => ({ name, text }));
}

/**
 * 食材合成屋が解放されたとき、初めて近づいたタイミングで1度だけ表示する説明会話。
 * (2026/08/14 追加) 基本はタケオが説明するが、タケオがすでに島を離れている
 * (storyFlags.seenTakeoCurseAftermath === true) 場合は、代わりにスイートポテトが説明する。
 */
function getFusionShopExplainLines(): DialogueLine[] {
  const takeoAway = typeof storyFlags !== 'undefined' && storyFlags.seenTakeoCurseAftermath;
  if (takeoAway) {
    return STORY.fusionShopExplainSweetPotato;
  }
  return STORY.fusionShopExplainTakeo;
}

/**
 * 食材合成屋に初めて入ったときの、シャッフルさんの自己紹介+お店の説明会話を返す。
 * (2026/08/14 追加) コイン消費量(FUSION_COST_COINS)を実際の値に差し込んで返す。
 */
function getFusionShopMerchantIntroLines(): DialogueLine[] {
  const cost = (typeof window.FUSION_COST_COINS !== 'undefined') ? window.FUSION_COST_COINS : 80;
  return STORY.fusionShopMerchantIntro.map((line: any) => {
    if (line.text === '__FUSION_COST_LINE__') {
      return { name: line.name, text: `コインを ${cost}枚もらうかわりに、かけあわせた2体は いなくなっちゃうから……そこだけ 注意してね！` };
    }
    return line;
  });
}

/** ステージ番号からボス戦前の会話行を取得する。無ければnull */
function getBossIntroLines(stageNo: number): DialogueLine[] | null {
  return STORY[`stage${stageNo}BossIntro`] || null;
}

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
    { name: '村の老人', text: 'ああ……よそから来たお客さんかい。すまんが、あまり良い時に来てしまったな。' },
    { name: '村の老人', text: '島の奥で、ホールケーキ王とかいう大きなケーキの怪物が幅を利かせておってな。' },
    { name: '村の老人', text: '甘いものを片っ端から独り占めしてしまって、わしらの分がまるで残らんのじゃ。' },
    { name: '村の老人', text: 'すまんが、若いの。奥を見てきてくれんか。……くれぐれも、気をつけてな。' },
  ],
  2: [
    { name: 'わがし屋の女将', text: 'あら、旅の人かい。この先の和菓子の森には近づかないほうがいいよ。' },
    { name: 'わがし屋の女将', text: '羊羹将軍とかいう偉そうな武将気取りの子がね、森の奥にどっしり構えてるのさ。' },
    { name: 'わがし屋の女将', text: '見た目は地味だけど、あれで結構しぶといよ。だてに「将軍」を名乗っちゃいない。' },
    { name: 'わがし屋の女将', text: 'まあ、行くなとは言わないさ。気をつけて行っといで。' },
  ],
  3: [
    { name: '南国のおばあ', text: 'ようこそ、フルーツパーラーの島へ。甘酸っぱい匂い、いいだろう?' },
    { name: '南国のおばあ', text: 'でもね、奥の果樹園にはマスクメロン将軍が居座っていてね。あれは大物だよ。' },
    { name: '南国のおばあ', text: '皮の下でじっくり甘さを溜め込んでるような、老獪な奴さ。侮らないほうがいい。' },
    { name: '南国のおばあ', text: '気をつけて行っておいで。……お土産、期待してるよ。' },
  ],
  4: [
    { name: '年老いた漁師', text: 'この先は荒波の海だ。カニ軍団の縄張りに入ることになる。' },
    { name: '年老いた漁師', text: '奴らの親玉、ケガ二マンってのがいてな。あれだけはまともにやり合うと痛い目を見る。' },
    { name: '年老いた漁師', text: 'イカダで進むしかないが……浮き岩には気をつけてくれよ。' },
    { name: '年老いた漁師', text: 'ここいらの海は、俺も長年見てきたが……近頃、なんだか妙な気配がすることがあるんだ。気のせいならいいがな。' },
  ],
  5: [
    { name: '先代の修行者', text: 'よく来たね。ここは海の精霊の修行場、いわば試練の場だよ。' },
    { name: '先代の修行者', text: 'ここに出るものは、みんな幻。捕まえることはできない……ただの力試しの相手さ。' },
    { name: '先代の修行者', text: '精霊自身と向き合う頃には、きっと今の自分より少し強くなっているはずだ。' },
    { name: '先代の修行者', text: '気負わず、行っておいで。ここでの経験は、この先もきっと役に立つ。' },
  ],
  6: [
    { name: '港のおかみさん', text: 'いらっしゃい。この島は魚介がうまいけど、まずは腕試しさせてもらうよ。' },
    { name: '港のおかみさん', text: 'つりざお、ちゃんと持ってるかい? 持ってないと先には進めないからね。' },
    { name: '港のおかみさん', text: '奥にはうに大王が構えてる。あれはとにかく硬い、じっくり腰を据えてかかりな。' },
    { name: '港のおかみさん', text: 'まずは一匹、しっかり釣ってから行きな。' },
  ],
  7: [
    { name: '炭焼き職人', text: 'おお、旅の人か。この先は熱気がすごいから、覚悟しときな。' },
    { name: '炭焼き職人', text: '溶岩グリルの熱でな、持ち物の傷みも普段よりずっと早くなる。長居は禁物だ。' },
    { name: '炭焼き職人', text: '奥には溶岩ステーキ王がどっしり構えてる。あれの一撃は洒落にならんぞ。' },
    { name: '炭焼き職人', text: '手早く決めて、さっさと島に戻ってくるのが賢いやり方だ。気をつけてな。' },
  ],
  8: [
    { name: 'パン屋のおじいさん', text: 'やあ、いらっしゃい。焼きたての匂い、たまらんだろう?' },
    { name: 'パン屋のおじいさん', text: 'この島の奥にはな、大あくびフランスパン将軍ってのが寝そべっとる。' },
    { name: 'パン屋のおじいさん', text: '普段はのんびりしとるが、起こすと途端に手強くなるから気をつけてな。' },
    { name: 'パン屋のおじいさん', text: 'まあ、腹ごしらえはできとるかい? しっかり準備して行くんだぞ。' },
  ],
};

/** そのステージの村人セリフを返す。無ければnull */
function getVillageDialogueLines(stageNo: number): DialogueLine[] | null {
  return STAGE_VILLAGE_DIALOGUES[stageNo] || null;
}

window.dialogueQueue = dialogueQueue;
window.dialogueOpen = dialogueOpen;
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
window.getFusionShopMerchantIntroLines = getFusionShopMerchantIntroLines;
window.getBossIntroLines = getBossIntroLines;
window.getBossVictoryLines = getBossVictoryLines;
window.STAGE_VILLAGE_DIALOGUES = STAGE_VILLAGE_DIALOGUES;
window.getVillageDialogueLines = getVillageDialogueLines;

