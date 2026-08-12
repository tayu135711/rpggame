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

   ラスボス: ステージ9「カニロード」。深い海の底に長く孤立し、
             飢えと孤独から島々の"おいしさ"を吸い上げていた大ボス、という想定。
             倒す/なかよくなることで、島々の異変が収まる…というのが大筋の着地案。
             (2026/07/28 確定: 当初ステージ10想定だったが、ステージ9ボスに変更)

   ステージ3〜9のプロットは未定。今回は土台(会話エンジン)とステージ1・2分の
   会話、オープニングだけ実装し、以降は同じ形式でSTORYオブジェクトに追記していけば良い。
========================================================= */

/* ---------------------------------------------------------
   会話エンジン
--------------------------------------------------------- */
let dialogueQueue      = [];
let dialogueOnComplete = null;
let dialogueOpen       = false;
let dialogueTypingTimer = null;
let dialogueTypingActive = false;
let dialogueCurrentLineText = '';
let dialogueCurrentVisibleLength = 0;
let dialogueSpeechUtterance = null;

const dialogueBoxEl  = document.getElementById('dialogue-box');
const dialogueNameEl = document.getElementById('dialogue-name');
const dialogueTextEl = document.getElementById('dialogue-text');

function isProtagonistSpeaker(speaker) {
  return ['あなた', '主人公', 'あなた（主人公）'].includes(speaker);
}

function getDialogueTypingDelay(char, prevChar) {
  if (!char) return 0;
  // 2026/08/03 修正、2026/08/04 再復元: 音声を速く・はきはきにしたのに合わせて、文字送りも少し速める
  if (/[。．！？…]/.test(char)) return 90; // 元: 110
  if (prevChar && /[、，]/.test(prevChar)) return 20; // 元: 28
  return 17; // 元: 24
}

function stopDialogueTyping() {
  if (dialogueTypingTimer !== null) {
    clearTimeout(dialogueTypingTimer);
    dialogueTypingTimer = null;
  }
  dialogueTypingActive = false;
}

function stopDialogueSpeech() {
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
let dialogueVoiceCache = null;
function pickDialogueVoice() {
  if (dialogueVoiceCache) return dialogueVoiceCache;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;
  const jaVoices = voices.filter(v => v.lang && v.lang.toLowerCase().startsWith('ja'));
  if (jaVoices.length === 0) return null;
  const preferred = jaVoices.find(v => !/male|男性/i.test(v.name)) || jaVoices[0];
  dialogueVoiceCache = preferred;
  return preferred;
}
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  window.speechSynthesis.addEventListener?.('voiceschanged', () => { dialogueVoiceCache = null; });
}

function speakDialogueLine(text, speaker) {
  if (!text || !isProtagonistSpeaker(speaker)) return;
  if (typeof audioMuted !== 'undefined' && audioMuted) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  stopDialogueSpeech();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang   = 'ja-JP';
  utterance.rate   = 1.45; // 2026/08/03修正、2026/08/04再復元: 1.2→1.45(はきはき感アップ)
  utterance.pitch  = 1.25; // 2026/08/03修正、2026/08/04再復元: 1.08→1.25(声のトーンを明るく)
  utterance.volume = 0.9;
  const voice = pickDialogueVoice();
  if (voice) utterance.voice = voice;
  dialogueSpeechUtterance = utterance;
  window.speechSynthesis.speak(utterance);
}

function finishDialogueLine() {
  stopDialogueTyping();
  stopDialogueSpeech();
  if (dialogueTextEl) dialogueTextEl.textContent = dialogueCurrentLineText;
}

function renderDialogueLineText(text, speaker) {
  if (!dialogueTextEl) return;
  const shouldType = isProtagonistSpeaker(speaker) && !!text;
  stopDialogueTyping();
  dialogueCurrentLineText = text || '';
  dialogueCurrentVisibleLength = 0;
  if (!shouldType) {
    stopDialogueSpeech();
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
    const nextChar = dialogueCurrentLineText[dialogueCurrentVisibleLength];
    dialogueCurrentVisibleLength += 1;
    dialogueTextEl.textContent = dialogueCurrentLineText.slice(0, dialogueCurrentVisibleLength);
    const prevChar = dialogueCurrentLineText[dialogueCurrentVisibleLength - 2] || '';
    const delay = getDialogueTypingDelay(nextChar, prevChar);
    dialogueTypingTimer = window.setTimeout(revealNextChar, delay);
  };
  revealNextChar();
}

/**
 * 会話を表示する
 * @param {Array<string|{name?:string, text:string}>} lines - 会話行の配列
 * @param {function} [onComplete] - 全て表示し終えたら呼ばれるコールバック
 */
function showDialogue(lines, onComplete) {
  if (!lines || lines.length === 0) {
    if (onComplete) onComplete();
    return;
  }
  stopDialogueTyping();
  dialogueQueue      = lines.slice();
  dialogueOnComplete = onComplete || null;
  dialogueOpen       = true;
  if (dialogueBoxEl) dialogueBoxEl.style.display = 'block';
  advanceDialogue();
}

/** 次の行へ進む。もう無ければ会話を終了してコールバックを呼ぶ */
function advanceDialogue() {
  if (dialogueQueue.length === 0) {
    stopDialogueTyping();
    if (dialogueBoxEl) dialogueBoxEl.style.display = 'none';
    dialogueOpen = false;
    const cb = dialogueOnComplete;
    dialogueOnComplete = null;
    if (cb) cb();
    return;
  }
  const line = dialogueQueue.shift();
  const speaker = typeof line === 'string' ? '' : (line.name || '');
  const text    = typeof line === 'string' ? line : (line.text || '');
  if (dialogueNameEl) {
    dialogueNameEl.textContent = speaker;
    dialogueNameEl.style.display = speaker ? 'block' : 'none';
  }
  renderDialogueLineText(text, speaker);
  if (typeof SFX !== 'undefined') SFX.cursor();
}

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

/* ---------------------------------------------------------
   ストーリーフラグ (見た会話を記録。セーブデータにも保存される)
--------------------------------------------------------- */
let storyFlags = {};

/** 一度だけ見せる会話を表示する。既に見ていたら即座にonCompleteを呼ぶ */
function showDialogueOnce(flagKey, lines, onComplete) {
  if (storyFlags[flagKey]) {
    if (onComplete) onComplete();
    return;
  }
  storyFlags[flagKey] = true;
  showDialogue(lines, onComplete);
  if (typeof saveGame === 'function') saveGame(false);
}

/* ---------------------------------------------------------
   ストーリーテキスト本体 (たたき台。ステージ3以降は同じ形式で追記していく)
--------------------------------------------------------- */
const STORY = {
  opening: [
    { name: 'あなた', text: '……ここは、どこだろう……。' },
    { name: 'あなた', text: '波に さらわれ、海の上を ただよっていたはずなのに……浜辺に ひきずり上げられている。' },
    { name: 'あなた', text: '頭が くらくらする……。海の匂いが、まだ 体に しみている……。' },
    { name: 'あなた', text: 'おなかが すいた……なにか 食べるものは ないだろうか……。' },
    { name: 'あなた', text: '……甘い香りが、風に乗って ただよってくる。' },
    { name: '？？？', text: '……ようこそ。おかしの島へ。' },
    { name: 'あなた', text: '……誰だ……？' },
    { name: 'あなた', text: 'でも、今は その香りのほうが ずっと 気になる……。' },
    { name: 'あなた', text: 'こうして、あなたの「おかしの島」でのぼうけんが はじまる。' },
  ],

  stage1BossIntro: [
    { name: 'ホールケーキ王', text: 'この島に まよいこんだ よそ者よ。' },
    { name: 'ホールケーキ王', text: 'わが島の あまさを うばいに来たのか。' },
    { name: 'あなた', text: 'ちがう……ただ、おなかが すいてただけだよ。' },
    { name: 'ホールケーキ王', text: 'たわごとを……もう 話は終わりだ！' },
    'ホールケーキ王の目には、怒りと— わずかな怯えが うかんでいた。',
  ],
  stage1BossVictory: [
    { name: 'ホールケーキ王', text: '……くっ。まさか この我が……' },
    { name: 'ホールケーキ王', text: '待て……お前に 伝えねばならぬ ことがある。' },
    { name: 'ホールケーキ王', text: 'この島の「あまみ」が…… どこかへ 吸い取られておるのだ……' },
    { name: 'あなた', text: '吸い取られてる……？ 誰かに？' },
    { name: 'ホールケーキ王', text: '……分からぬ。だが 深い海の底から、そんな 気配がする。' },
    'ホールケーキ王は それ以上語らず、静かに座りこんだ。',
  ],

  stage2BossIntro: [
    { name: '羊羹将軍', text: 'ふむ……そなたが うわさの旅人か。' },
    { name: 'あなた', text: 'うわさ？ ぼくの こと知ってるの？' },
    { name: '羊羹将軍', text: '風の噂でな。ケーキのしまの主を たおしたとか。' },
    { name: '羊羹将軍', text: 'わがしのしまの ほこりにかけて、退くわけには いかぬ。' },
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
    { name: 'ケガ二マン', text: 'カニロードさまに 勝てるわけが ないわ……' },
    'そう言い残すと、ケガ二マンの体は 黒いしぶきとなって 崩れていった。',
    'その一部が、まるで 意思を持つように──タケオへと まとわりついた。',
    { name: 'タケオ', text: '……っ、な、なんだ 今の……' },
    { name: 'あなた', text: 'タケオ！？ だいじょうぶ！？' },
    { name: 'タケオ', text: '……ああ、大丈夫。なんでも ないよ。' },
    'タケオは そう言って笑ったが、その笑顔は どこか いつもと 違って見えた。',
  ],

  stage5BossIntro: [
    { name: '海の精霊', text: 'よく ここまで たどり着いたね。' },
    { name: 'あなた', text: 'スイートポテトに 言われて 来ました。力を 貸してほしくて……' },
    { name: '海の精霊', text: 'いいだろう。ただし、力は 与えるものじゃない。' },
    { name: '海の精霊', text: '自分で つかみとるものだ。さあ、わたしを 本気にさせてごらん。' },
    '海の精霊が まとう水が、ゆっくりと うずを巻きはじめた。',
  ],
  stage5BossVictory: [
    { name: '海の精霊', text: 'ふふ……なかなか やるじゃないか。' },
    { name: '海の精霊', text: 'その ひたむきさ、たしかに 見せてもらったよ。' },
    { name: 'あなた', text: 'これで……カニロードにも 立ち向かえますか？' },
    { name: '海の精霊', text: 'すぐには むずかしいだろうね。だが、たしかに 強くなった。' },
    { name: '海の精霊', text: 'この しずくを持っていくといい。あなたの 歩みを 見守っている。' },
    '海の精霊は そう言うと、静かに 波間へ とけていった。',
  ],

  /**
   * ステージ4クリア後、島でタケオが姿を消し、残影のカニロードに手も足も出ず惨敗する
   * 一連の演出 (2026/07/28 追加)。実際の戦闘は行わず、テキストと会話だけで語る形式。
   * showDialogueOnce('seenTakeoCurseAftermath', STORY.takeoCurseAftermath, ...) から呼ぶ。
   */
  takeoCurseAftermath: [
    'しまに もどると、タケオの ようすが おかしいことに 気づいた。',
    { name: 'タケオ', text: '……あ、ああ。おかえり。' },
    { name: 'あなた', text: 'タケオ？ だいじょうぶ？ なんだか いつもと ちがう……' },
    { name: 'タケオ', text: 'なんでもない。ただ……ちょっと、でかけてくる。' },
    'そう言うと、タケオは ふらつく足どりで、しまを あとにした。',
    'ひきとめる ひまも なく、あんない役は いなくなってしまった。',
    '── しばらくして。',
    'なにかに ひきよせられるように、あなたは 海の深くで「残影」と ぶつかった。',
    'それは、まぎれもなく── カニロードの すがただった。',
    'てもあしも でないまま、あなたは あっけなく はじき飛ばされた。',
    '自分の ちからのなさを、いやというほど 思いしらされた。',
    { name: 'スイートポテト', text: '……ずいぶん こわい かお してるね。' },
    { name: 'あなた', text: 'スイートポテト……見てたの？' },
    { name: 'スイートポテト', text: 'うん。あれに 立ち向かうには、いまのままじゃ たりない。' },
    { name: 'スイートポテト', text: '海の おくに、精霊が いる。あそこで 力を かしてもらうと いい。' },
    { name: 'あなた', text: 'たのんでみる。……タケオも、はやく 見つけないと。' },
    { name: 'スイートポテト', text: 'その気持ち、忘れずにね。' },
  ],

  // ステージ5〜9: 未実装。プロット確定後、同じ形式(○○BossIntro / ○○BossVictory)で追加する。
  // 2026/07/27 以降: ボスだけでなく { name: 'あなた', text: '…' } で主人公(ぼく口調)のセリフも挟むようにした。

  stage9BossIntro: [
    { name: 'カニロード', text: '……ここまで 来たか、ちいさき者よ。' },
    { name: 'あなた', text: '（このセリフも まだ考え中。ステージ9実装時に書き足す）' },
    { name: 'カニロード', text: '（このセリフは まだ考え中。ステージ9実装時に書き足す）' },
  ],

  stage3BossIntro: [
    { name: 'マスクメロン将軍', text: 'ほう……ここまで来るとはな、南の楽園に。' },
    { name: 'あなた', text: 'あなたも「あまみが奪われてる」って 知ってるの？' },
    { name: 'マスクメロン将軍', text: '……その話、私の口からは まだ話せぬ。' },
    { name: 'マスクメロン将軍', text: 'だが 力を示すというなら、受けて立とう。' },
    'マスクメロン将軍は 網目模様の体を きしませながら、静かに構えた。',
  ],
  stage3BossVictory: [
    { name: 'マスクメロン将軍', text: '……参った。噂に違わぬ 力だな。' },
    { name: 'マスクメロン将軍', text: '深い海の底に、古い古い 「みなもと」がある。' },
    { name: 'マスクメロン将軍', text: 'この島々の あまみは、そこから 少しずつ 吸われておるのだ。' },
    { name: 'あなた', text: 'みなもと……ぼく、そこまで 行かなきゃ。' },
    { name: 'マスクメロン将軍', text: '気をつけて行け、旅人よ。次の島でも 手がかりが待っていよう。' },
    'マスクメロン将軍の言葉を胸に、あなたは 海のかなたを見つめた。',
  ],

  stage9BossVictory: [
    { name: 'カニロード', text: '（エンディングにつながる会話。まだ考え中）' },
  ],

  // ステージ11(？？？) — 真の最終決戦 (2026/08/12 追加)
  // これまでの各ステージのボスが口にしていた「あまみが深い海の底から吸い取られている」
  // という伏線を、ここでようやく回収する。
  stage11BossIntro: [
    { name: '？？？', text: '……よく ここまで たどりついたな。' },
    { name: 'あなた', text: 'お前が……ずっと あまみを 吸い取ってたのか。' },
    { name: 'そこ知れぬ飢え', text: 'ちがう。わたしは ただ、飢えていただけだ。' },
    { name: 'そこ知れぬ飢え', text: '光も、あまみも……すべては いずれ わたしに もどってくる。' },
    { name: 'あなた', text: 'そんなの……島のみんなが 悲しむだけだ。' },
    'とうとう、旅の終わりが 見えてきた。',
  ],
  stage11BossVictory: [
    { name: 'そこ知れぬ飢え', text: '……ぐ、う……こんな はずでは……。' },
    { name: 'そこ知れぬ飢え', text: 'わたしは ただ、誰にも見向きもされない 深い海の底で……ずっと ひとりで……。' },
    { name: 'あなた', text: '……ひとりで、さみしかったんだね。' },
    { name: 'そこ知れぬ飢え', text: '……あまみと 一緒なら、誰かが そばにいてくれる気が したんだ。' },
    { name: 'あなた', text: 'それなら、もう 一人にしないよ。みんなで 分け合えばいい。' },
    '飢えは 静かに、しかし たしかに ちいさくなっていった。',
    '島々の あまい香りが、少しずつ もどってくる。',
    'あなたの ぼうけんは、こうして ひとつの 終わりを むかえた。',
  ],

  /* -------------------------------------------------------
     タケオさん (島の案内役NPC。2026/07/26 追加)
     見た目は気のいい漁師のおじさんだが、将来ボスになる予定なので
     ヒントの端々に「何か知っていそうな」含みを少しずつ混ぜてある。
  ------------------------------------------------------- */
  takeoFirstMeeting: [
    { name: 'タケオ', text: 'おお、めずらしい顔だな。難破船の生き残りか？' },
    { name: 'タケオ', text: 'わしはタケオ。この島で長いこと漁をしとる者だ。' },
    { name: 'タケオ', text: 'ここらのモンスターは 見た目に反して 気性が荒い。気をつけるんだぞ。' },
    { name: 'タケオ', text: '困ったことがあれば、いつでも ここに来るといい。' },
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
  // タケオが恒久的な仲間になる瞬間の会話
  takeoRecruited: [
    { name: 'タケオ', text: '……決めた。お前についていくとするか。' },
    { name: 'タケオ', text: '海のことなら わしに任せろ。荒れた海の読み方も、腐った魚の見分け方もな。' },
    { name: 'システム', text: 'タケオが なかまに くわわった！' },
  ],
};

/** 魚をタケオに渡した時の会話行を、好感度(渡した回数)に応じて返す (2026/08/02 追加、2026/08/03 復元) */
function getTakeoFishGiftLines(affinity) {
  if (affinity <= 2) return STORY.takeoFishGiftEarly;
  if (affinity <= 4) return STORY.takeoFishGiftMid;
  return STORY.takeoFishGiftLate;
}

/** 配列からランダムに1つ選ぶ */
function pickRandomStoryLine(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** タケオさんに話しかけたときの会話行を返す (初対面/進行度に応じて変わる) */
function getTakeoLines() {
  if (!storyFlags.metTakeo) {
    storyFlags.metTakeo = true;
    if (typeof saveGame === 'function') saveGame(false);
    return STORY.takeoFirstMeeting;
  }
  const stage2Unlocked = typeof STAGES !== 'undefined' && !!STAGES.find(s => s.no === 2 && s.unlocked);
  if (!stage2Unlocked) return pickRandomStoryLine(STORY.takeoHintsEarly);

  const stage3Unlocked = typeof STAGES !== 'undefined' && !!STAGES.find(s => s.no === 3 && s.unlocked);
  if (!stage3Unlocked) return pickRandomStoryLine(STORY.takeoHintsMid);

  return pickRandomStoryLine(STORY.takeoHintsLate);
}

/** ステージ番号からボス戦前の会話行を取得する。無ければnull */
function getBossIntroLines(stageNo) {
  return STORY[`stage${stageNo}BossIntro`] || null;
}

/** ステージ番号からボス撃破後の会話行を取得する。無ければnull */
function getBossVictoryLines(stageNo) {
  return STORY[`stage${stageNo}BossVictory`] || null;
}

/**
 * 各ステージの村人セリフ (2026/08/05 ステージ1試作 → 2026/08/10 ステージ2〜8へ展開)
 * ステージ入口付近に立つ村人が、そのステージの背景ストーリーを語る。
 * ステージ9(カニロードの城)はボスラッシュ構成で「村」に相当する場所がないため対象外。
 * ステージ10・11は未実装のため未着手。
 */
const STAGE_VILLAGE_DIALOGUES = {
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
function getVillageDialogueLines(stageNo) {
  return STAGE_VILLAGE_DIALOGUES[stageNo] || null;
}
