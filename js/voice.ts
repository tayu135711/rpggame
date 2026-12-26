/* =========================================================
   voice.ts — タケオのボイス再生 (2026/12/06 追加)

   タケオの会話行(DialogueLine の voice: 'takeo_NNN')が表示されたら、
   対応する録音(audio/voice/takeo/takeo_NNN.mp3)を再生する。
   音声は付加要素で、ファイルが無い・読み込み失敗・設定オフのときは
   文字表示だけで今までどおり進む。

   読み込みは遅延: 会話が始まるとき、その会話に出てくる行だけを先読みする
   (タイトル表示をブロックしない。sw.js のプリキャッシュにも入れていない)。

   再生中はBGMを少し下げる(ダッキング。audio.ts の setBgmDucking)。
   セリフ送り・会話終了・選択肢表示で止まる(story.ts 側から stopTakeoVoice)。
========================================================= */

// 台本ID → 再生するファイル列(audio/voice/takeo/ 配下)。null は音声なし(文字表示のみ)。
// takeo_075 / takeo_084 / takeo_110 / takeo_126 は録音に失敗している可能性があるため除外中。
// 撮り直しファイルが届いたら、audio/voice/takeo/ に置いて該当行を差し替えるだけで有効化できる。
// takeo_019 / takeo_038 / takeo_062 は名前などが入る行で、前半(_a)→短い間→後半(_b)の順に再生する。
const TAKEO_VOICE_FILES: Record<string, string[] | null> = {
  takeo_001: ['takeo_001.mp3'],
  takeo_002: ['takeo_002.mp3'],
  takeo_003: ['takeo_003.mp3'],
  takeo_004: ['takeo_004.mp3'],
  takeo_005: ['takeo_005.mp3'],
  takeo_006: ['takeo_006.mp3'],
  takeo_007: ['takeo_007.mp3'],
  takeo_008: ['takeo_008.mp3'],
  takeo_009: ['takeo_009.mp3'],
  takeo_010: ['takeo_010.mp3'],
  takeo_011: ['takeo_011.mp3'],
  takeo_012: ['takeo_012.mp3'],
  takeo_013: ['takeo_013.mp3'],
  takeo_014: ['takeo_014.mp3'],
  takeo_015: ['takeo_015.mp3'],
  takeo_016: ['takeo_016.mp3'],
  takeo_017: ['takeo_017.mp3'],
  takeo_018: ['takeo_018.mp3'],
  takeo_019: ['takeo_019_a.mp3', 'takeo_019_b.mp3'],
  takeo_020: ['takeo_020.mp3'],
  takeo_021: ['takeo_021.mp3'],
  takeo_022: ['takeo_022.mp3'],
  takeo_023: ['takeo_023.mp3'],
  takeo_024: ['takeo_024.mp3'],
  takeo_025: ['takeo_025.mp3'],
  takeo_026: ['takeo_026.mp3'],
  takeo_027: ['takeo_027.mp3'],
  takeo_028: ['takeo_028.mp3'],
  takeo_029: ['takeo_029.mp3'],
  takeo_030: ['takeo_030.mp3'],
  takeo_031: ['takeo_031.mp3'],
  takeo_032: ['takeo_032.mp3'],
  takeo_033: ['takeo_033.mp3'],
  takeo_034: ['takeo_034.mp3'],
  takeo_035: ['takeo_035.mp3'],
  takeo_036: ['takeo_036.mp3'],
  takeo_037: ['takeo_037.mp3'],
  takeo_038: ['takeo_038_a.mp3', 'takeo_038_b.mp3'],
  takeo_039: ['takeo_039.mp3'],
  takeo_040: ['takeo_040.mp3'],
  takeo_041: ['takeo_041.mp3'],
  takeo_042: ['takeo_042.mp3'],
  takeo_043: ['takeo_043.mp3'],
  takeo_044: ['takeo_044.mp3'],
  takeo_045: ['takeo_045.mp3'],
  takeo_046: ['takeo_046.mp3'],
  takeo_047: ['takeo_047.mp3'],
  takeo_048: ['takeo_048.mp3'],
  takeo_049: ['takeo_049.mp3'],
  takeo_050: ['takeo_050.mp3'],
  takeo_051: ['takeo_051.mp3'],
  takeo_052: ['takeo_052.mp3'],
  takeo_053: ['takeo_053.mp3'],
  takeo_054: ['takeo_054.mp3'],
  takeo_055: ['takeo_055.mp3'],
  takeo_056: ['takeo_056.mp3'],
  takeo_057: ['takeo_057.mp3'],
  takeo_058: ['takeo_058.mp3'],
  takeo_059: ['takeo_059.mp3'],
  takeo_060: ['takeo_060.mp3'],
  takeo_061: ['takeo_061.mp3'],
  takeo_062: ['takeo_062_a.mp3', 'takeo_062_b.mp3'],
  takeo_063: ['takeo_063.mp3'],
  takeo_064: ['takeo_064.mp3'],
  takeo_065: ['takeo_065.mp3'],
  takeo_066: ['takeo_066.mp3'],
  takeo_067: ['takeo_067.mp3'],
  takeo_068: ['takeo_068.mp3'],
  takeo_069: ['takeo_069.mp3'],
  takeo_070: ['takeo_070.mp3'],
  takeo_071: ['takeo_071.mp3'],
  takeo_072: ['takeo_072.mp3'],
  takeo_073: ['takeo_073.mp3'],
  takeo_074: ['takeo_074.mp3'],
  takeo_075: ['takeo_075.mp3'],
  takeo_076: ['takeo_076.mp3'],
  takeo_077: ['takeo_077.mp3'],
  takeo_078: ['takeo_078.mp3'],
  takeo_079: ['takeo_079.mp3'],
  takeo_080: ['takeo_080.mp3'],
  takeo_081: ['takeo_081.mp3'],
  takeo_082: ['takeo_082.mp3'],
  takeo_083: ['takeo_083.mp3'],
  takeo_084: null,
  takeo_085: ['takeo_085.mp3'],
  takeo_086: ['takeo_086.mp3'],
  takeo_087: ['takeo_087.mp3'],
  takeo_088: ['takeo_088.mp3'],
  takeo_089: ['takeo_089.mp3'],
  takeo_090: ['takeo_090.mp3'],
  takeo_091: ['takeo_091.mp3'],
  takeo_092: ['takeo_092.mp3'],
  takeo_093: ['takeo_093.mp3'],
  takeo_094: ['takeo_094.mp3'],
  takeo_095: ['takeo_095.mp3'],
  takeo_096: ['takeo_096.mp3'],
  takeo_097: ['takeo_097.mp3'],
  takeo_098: ['takeo_098.mp3'],
  takeo_099: ['takeo_099.mp3'],
  takeo_100: ['takeo_100.mp3'],
  takeo_101: ['takeo_101.mp3'],
  takeo_102: ['takeo_102.mp3'],
  takeo_103: ['takeo_103.mp3'],
  takeo_104: ['takeo_104.mp3'],
  takeo_105: ['takeo_105.mp3'],
  takeo_106: ['takeo_106.mp3'],
  takeo_107: ['takeo_107.mp3'],
  takeo_108: ['takeo_108.mp3'],
  takeo_109: ['takeo_109.mp3'],
  takeo_110: ['takeo_110.mp3'],
  takeo_111: ['takeo_111.mp3'],
  takeo_112: ['takeo_112.mp3'],
  takeo_113: ['takeo_113.mp3'],
  takeo_114: ['takeo_114.mp3'],
  takeo_115: ['takeo_115.mp3'],
  takeo_116: ['takeo_116.mp3'],
  takeo_117: ['takeo_117.mp3'],
  takeo_118: ['takeo_118.mp3'],
  takeo_119: ['takeo_119.mp3'],
  takeo_120: ['takeo_120.mp3'],
  takeo_121: ['takeo_121.mp3'],
  takeo_122: ['takeo_122.mp3'],
  takeo_123: ['takeo_123.mp3'],
  takeo_124: ['takeo_124.mp3'],
  takeo_125: ['takeo_125.mp3'],
  takeo_126: ['takeo_126.mp3'],
  takeo_127: ['takeo_127.mp3'],
  takeo_128: ['takeo_128.mp3'],
  takeo_129: ['takeo_129.mp3'],
  takeo_130: ['takeo_130.mp3'],
  takeo_131: ['takeo_131.mp3'],
  takeo_132: ['takeo_132.mp3'],
  takeo_133: ['takeo_133.mp3'],
  takeo_134: ['takeo_134.mp3'],
  takeo_135: ['takeo_135.mp3'],
  takeo_136: ['takeo_136.mp3'],
  takeo_137: ['takeo_137.mp3'],
  takeo_138: ['takeo_138.mp3'],
  takeo_139: ['takeo_139.mp3'],
  takeo_140: ['takeo_140.mp3'],
  takeo_141: ['takeo_141.mp3'],
  takeo_142: ['takeo_142.mp3'],
  takeo_143: ['takeo_143.mp3'],
  takeo_144: ['takeo_144.mp3'],
  takeo_145: ['takeo_145.mp3'],
  takeo_146: ['takeo_146.mp3'],
  // 台本抽出時に話者名「？？？」だったため台本(146行)に含まれていなかった
  // タケオのセリフ4行。2026/12/10 の追加録音で有効化した。
  takeo_147: ['takeo_147.mp3'], // オープニング「おぉ？ なんだなんだ？」
  takeo_148: ['takeo_148.mp3'], // オープニング「ここは おかしな島だが……」
  takeo_149: ['takeo_149.mp3'], // 初対面「そういえば あんたに 自己紹介してなかったな。おれは タケオ！」
  takeo_150: ['takeo_150.mp3'], // ステージ12再会「……よお。」
  takeo_151: ['takeo_151.mp3'], // 弱点確認クイズの問いかけ「甘いお菓子に不足しがちな栄養は、どっちだと思う？」(2026/12/09 追加)
  // 2026/12/10 追加: 会話拡大・つりざお・ボスラッシュの新規行25件。台本には載っていたが
  // 配線漏れだったため、各セリフへ voice を付けて表へ登録した。同日の追加録音で有効化した。
  takeo_152: ['takeo_152.mp3'], // さかなをあげたとき・真面目な返事への反応
  takeo_153: ['takeo_153.mp3'], // さかなをあげたとき・普通の返事への反応
  takeo_154: ['takeo_154.mp3'], // さかなをあげたとき・面白い返事への反応
  takeo_155: ['takeo_155.mp3'], // 用事の頼み・1行目
  takeo_156: ['takeo_156.mp3'], // 用事の頼み・2行目
  takeo_157: ['takeo_157.mp3'], // 用事の頼み・真面目な返事への反応
  takeo_158: ['takeo_158.mp3'], // 用事の頼み・普通の返事への反応
  takeo_159: ['takeo_159.mp3'], // 用事の頼み・面白い返事への反応
  takeo_160: ['takeo_160.mp3'], // ステージ4上陸・真面目な返事への反応
  takeo_161: ['takeo_161.mp3'], // ステージ4上陸・普通の返事への反応
  takeo_162: ['takeo_162.mp3'], // ステージ4上陸・面白い返事への反応
  takeo_163: ['takeo_163.mp3'], // 最後の食卓・真面目な返事への反応
  takeo_164: ['takeo_164.mp3'], // 最後の食卓・普通の返事への反応
  takeo_165: ['takeo_165.mp3'], // 最後の食卓・面白い返事への反応
  takeo_166: ['takeo_166.mp3'], // つりざおプレゼント・チュートリアル1行目
  takeo_167: ['takeo_167.mp3'], // つりざおプレゼント・チュートリアル2行目
  takeo_168: ['takeo_168.mp3'], // つりざおプレゼント・チュートリアル3行目
  takeo_169: ['takeo_169.mp3'], // つりざおプレゼント・追いつき1行目
  takeo_170: ['takeo_170.mp3'], // つりざおプレゼント・追いつき2行目
  takeo_171: ['takeo_171.mp3'], // ボスラッシュ・ゲートの連絡1行目
  takeo_172: ['takeo_172.mp3'], // ボスラッシュ・ゲートの連絡2行目
  takeo_173: ['takeo_173.mp3'], // ボスラッシュ・ゲートの連絡3行目
  takeo_174: ['takeo_174.mp3'], // ボスラッシュ・制覇の感謝シーン1行目
  takeo_175: ['takeo_175.mp3'], // ボスラッシュ・制覇の感謝シーン2行目
  takeo_176: ['takeo_176.mp3'], // ボスラッシュ・制覇の感謝シーン3行目
  takeo_177: null, // ステージ12ボス戦前・一緒に戦う宣言(録音待ち・無音)
  takeo_178: null, // ステージ12ボス撃破後・おべんとうの感想(録音待ち・無音)
};

const TAKEO_VOICE_BASE_PATH = 'audio/voice/takeo/';

// 2026/12/19 追加: ムキムキマンのボイス配線。録音が届くまで全て無音(null)。
// 録音が届いたら audio/voice/mukimuki/ に置いて該当行を ['mukimuki_....mp3'] に
// 差し替えるだけで有効化できる。台本は録音お願いリスト(52行)の番号順に対応。
const MUKIMUKI_VOICE_BASE_PATH = 'audio/voice/mukimuki/';
const MUKIMUKI_VOICE_FILES: Record<string, string[] | null> = {
  mukimuki_shop_01: null, // おう！ いらっしゃい！ 今日もいい筋肉してるな！
  mukimuki_shop_02: null, // よう！ 腕まわり、太くなったんじゃないか？
  mukimuki_shop_03: null, // おう！ 朝から元気だな！ 俺も負けてられない！
  mukimuki_buy_01: null, // いい買い物だ！ きっと役に立つぞ！
  mukimuki_buy_02: null, // それを選ぶとは、なかなか通だな！
  mukimuki_buy_03: null, // さすがだな！ 見る目がある！
  mukimuki_keep_01: null, // ありがとな！ 大切に預かっておくぞ！
  mukimuki_keep_02: null, // 任せてくれ！ 棚のいい場所に置いておく！
  mukimuki_short_01: null, // おっと、足りないみたいだぞ。財布を確認してみよう！
  mukimuki_short_02: null, // あと少しだな！ 集まったらまた来てくれ！
  mukimuki_bye_01: null, // また来いよ！ いつでも待ってる！
  mukimuki_bye_02: null, // 気をつけてな！ 転ばないように帰れよ！
  mukimuki_diamond_01: null, // ダイヤはピカピカだぞ！ 筋肉みたいに輝いてる！
  mukimuki_diamond_02: null, // いい輝きだ！ 袋の中で光ってるぞ！
  mukimuki_fusion_01: null, // 食材を合わせるぞ！ どんな子が生まれるかな！
  mukimuki_fusion_02: null, // できたぞ！ 元気いっぱいだ！ 大切に育ててくれ！
  mukimuki_janken_01: null, // ジャンケン勝負だ！ 本気でいくぞ！
  mukimuki_janken_win: null, // やるな！ 負けた！ 次はリベンジだ！
  mukimuki_janken_lose: null, // 俺の勝ちだ！ 筋肉の読みが当たった！
  mukimuki_janken_draw: null, // あいこだ！ もう一回いこう！
  mukimuki_welcome_01: null, // おう！ おかえり！ 待ってたぞ！
  mukimuki_welcome_02: null, // 無事でよかったぞ！ 顔色もいいな！
  mukimuki_sendoff_01: null, // 行ってこい！ 背中を押してやる！
  mukimuki_sendoff_02: null, // 深呼吸して、胸を張っていけ！
  mukimuki_clear_01: null, // やったな！ お祝いに腕立てだ！
  mukimuki_clear_02: null, // 見事だったぞ！ 島のみんなも喜んでる！
  mukimuki_ship_01: null, // 船の整備なら任せろ！ ピカピカにしておくぞ！
  mukimuki_island_01: null, // 島を広げる話だな！ ワクワクするな！
  // 2026/12/19 追加: 録音台本29〜52行目(日常・自己紹介・ようじ・船・工事・操船)
  mukimuki_daily_01: null, // おう！ 調子はどうだ？
  mukimuki_daily_02: null, // いい動きだ！ 軽やかだな！
  mukimuki_daily_03: null, // へこたれるなよ！ 俺がついてる！
  mukimuki_daily_04: null, // おお！ びっくりしたぞ！
  mukimuki_daily_05: null, // はっはっは！ 腹筋が痛い！
  mukimuki_daily_06: null, // 筋肉は裏切らない！ 毎日鍛えよう！
  mukimuki_daily_07: null, // よく食べ、よく動け！ それが一番だ！
  mukimuki_daily_08: null, // おなかすいたな！ 何か食べよう！
  mukimuki_daily_09: null, // たんぱく質は大事だぞ！ しっかり食べような！
  mukimuki_daily_10: null, // 今日も鍛えるぞ！ スクワットからだ！
  mukimuki_intro_01: null, // おう！ 俺がムキムキマンだ！ この船の面倒は俺にまかせな！
  mukimuki_intro_02: null, // 筋肉のことも聞いていいぞ！ 船も筋肉も、磨けば光るんだ！
  mukimuki_intro_03: null, // おう、新入りか。俺はムキムキマン。船の整備士だ！
  mukimuki_intro_04: null, // この船の面倒は俺が見てる。船のことなら俺に聞け！
  mukimuki_errand_01: null, // おう！ どうした？
  mukimuki_errand_02: null, // ほう、挑戦か！ いいぜ！
  mukimuki_errand_03: null, // おう、また声をかけてくれ。
  mukimuki_ship_02: null, // 船の調子はバッチリだ！ たまにきしむ音がするのが気になるがな。
  mukimuki_ship_03: null, // この船、けっこう古いんだ。でも俺の手にかかれば、まだまだ現役だぜ！
  mukimuki_ship_04: null, // 島が広がったら、もっといい船着き場を作ってやるよ。そのうちな。
  mukimuki_expansion_01: null, // よーし、まかせとけ！ 今から工事を始めるぞ！
  mukimuki_expansion_02: null, // 完成だ！ 南の浜辺ができたぞ！
  mukimuki_expansion_03: null, // 完成だ！ これで島は最大だ！
  mukimuki_sail_01: null, // おう、来たな！ 船の操船を教える時が来たようだ！
};
const TAKEO_VOICE_SPLIT_GAP_MS = 300; // 分割行(_a→_b)の間。名前などが入る部分の「間」

// 文言が変わって再録音が必要な行。再録音が届くまで再生も先読みもしない(文字表示のみ)。
// 撮り直したらこの集合から外すだけで有効化できる。
// 2026/12/10 の追加録音で takeo_006/048/072/065/066/011/012/054 は有効化した。
// takeo_005 は録音が「仲間につめて」と読んでいたため撮り直し、2026/12/10 に有効化した。
const TAKEO_VOICE_RENAMED_SILENT_IDS = new Set<string>(['takeo_126', 'takeo_012', 'takeo_029', 'takeo_052']); // 2026/12/13 口調変更・桜餅への改名、2026/12/20 食材合成屋の店主変更で文言変更、撮り直し待ち

function readStoredVoiceEnabled(): boolean {
  try {
    const raw = localStorage.getItem('capture-rpg-voice-enabled');
    if (raw === null || raw.trim() === '') return true;
    return raw !== '0';
  } catch { return true; }
}
function readStoredVoiceVolume(): number {
  try {
    const raw = localStorage.getItem('capture-rpg-voice-volume');
    if (raw === null || raw.trim() === '') return 0.9;
    const value = Number(raw);
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0.9;
  } catch { return 0.9; }
}
let voiceEnabled: boolean = readStoredVoiceEnabled();
let voiceVolume: number = readStoredVoiceVolume();

const takeoVoiceAudioCache = new Map<string, HTMLAudioElement>();
let takeoVoiceCurrentAudio: HTMLAudioElement | null = null;
let takeoVoiceSplitTimer: number | null = null;
let takeoVoiceToken = 0; // 再生の世代。送り・停止で進めて、古い継続処理(_b再生等)を無効化する

// 自動確認(E2E)用に再生状態を外へ見せる。ゲームの進行には使わない。
const takeoVoiceState = {
  currentId: null as string | null,
  playing: false,
  lastStartedId: null as string | null,
  startedCount: 0,
  lastFile: null as string | null,
};
(window as any).__takeoVoiceState = takeoVoiceState;

function isTakeoVoiceEnabled(): boolean {
  return voiceEnabled && !(typeof window !== 'undefined' && window.audioMuted);
}

function getTakeoVoiceAudio(file: string, basePath: string = TAKEO_VOICE_BASE_PATH): HTMLAudioElement {
  const cacheKey = basePath + file;
  let el = takeoVoiceAudioCache.get(cacheKey);
  if (!el) {
    // Audio 要素の生成は audio.ts に集約する(createFileAudio)
    el = window.createFileAudio(basePath + file);
    takeoVoiceAudioCache.set(cacheKey, el);
  }
  return el;
}

/** 台本IDの置き場所とファイル列を返す(タケオ/ムキムキマン共通の入口) */
function voiceFilesFor(id: string): { basePath: string; files: string[] | null } {
  if (id.startsWith('mukimuki_')) return { basePath: MUKIMUKI_VOICE_BASE_PATH, files: MUKIMUKI_VOICE_FILES[id] ?? null };
  return { basePath: TAKEO_VOICE_BASE_PATH, files: TAKEO_VOICE_FILES[id] ?? null };
}

/** 会話に出てくる行の音声を先読みする(タイトル表示はブロックしない)。 */
function preloadTakeoVoices(ids: string[]): void {
  if (!voiceEnabled) return;
  for (const id of ids) {
    if (TAKEO_VOICE_RENAMED_SILENT_IDS.has(id)) continue;
    const { basePath, files } = voiceFilesFor(id);
    if (!files) continue;
    for (const file of files) {
      const el = getTakeoVoiceAudio(file, basePath);
      if (el.readyState === 0) { try { el.load(); } catch { /* 先読み失敗は無視(再生時に再試行される) */ } }
    }
  }
}

function finishTakeoVoicePlayback(): void {
  takeoVoiceCurrentAudio = null;
  takeoVoiceState.currentId = null;
  takeoVoiceState.playing = false;
  if (typeof window.setBgmDucking === 'function') window.setBgmDucking(false, 'takeo');
}

/** 再生中のボイスを止める(セリフ送り・会話終了・設定オフ・ミュート時)。 */
function stopTakeoVoice(): void {
  takeoVoiceToken++;
  if (takeoVoiceSplitTimer !== null) { clearTimeout(takeoVoiceSplitTimer); takeoVoiceSplitTimer = null; }
  if (takeoVoiceCurrentAudio) {
    try { takeoVoiceCurrentAudio.pause(); takeoVoiceCurrentAudio.currentTime = 0; } catch { /* 止められなくても会話は止めない */ }
    takeoVoiceCurrentAudio = null;
  }
  if (takeoVoiceState.playing || takeoVoiceState.currentId) finishTakeoVoicePlayback();
  else if (typeof window.setBgmDucking === 'function') window.setBgmDucking(false, 'takeo');
}

function playTakeoVoiceFile(file: string, token: number, onEnded: () => void, basePath: string = TAKEO_VOICE_BASE_PATH): void {
  const el = getTakeoVoiceAudio(file, basePath);
  takeoVoiceCurrentAudio = el;
  takeoVoiceState.lastFile = file;
  el.volume = Math.min(1, Math.max(0, voiceVolume));
  try { el.currentTime = 0; } catch { /* 読み込み前でも再生自体は試みる */ }
  const cleanup = () => {
    el.removeEventListener('ended', handleEnded);
    el.removeEventListener('error', handleError);
  };
  const handleEnded = () => { cleanup(); if (token === takeoVoiceToken) onEnded(); };
  const handleError = () => { cleanup(); if (token === takeoVoiceToken) finishTakeoVoicePlayback(); };
  el.addEventListener('ended', handleEnded);
  el.addEventListener('error', handleError);
  const p = el.play();
  if (p && typeof p.catch === 'function') {
    p.catch(() => { cleanup(); if (token === takeoVoiceToken) finishTakeoVoicePlayback(); });
  }
}

/** 台本IDのボイスを再生する。音声なし・設定オフ・ミュート時は無音で戻る。 */
function playTakeoVoice(id: string): void {
  stopTakeoVoice();
  if (TAKEO_VOICE_RENAMED_SILENT_IDS.has(id)) return;
  if (!isTakeoVoiceEnabled()) return;
  const { basePath, files } = voiceFilesFor(id);
  if (!files || files.length === 0) return;
  const token = takeoVoiceToken;
  takeoVoiceState.currentId = id;
  takeoVoiceState.playing = true;
  takeoVoiceState.lastStartedId = id;
  takeoVoiceState.startedCount++;
  if (typeof window.setBgmDucking === 'function') window.setBgmDucking(true, 'takeo');
  const playAt = (index: number) => {
    if (token !== takeoVoiceToken) return;
    if (index >= files.length) { finishTakeoVoicePlayback(); return; }
    playTakeoVoiceFile(files[index]!, token, () => {
      if (index + 1 < files.length) {
        takeoVoiceSplitTimer = window.setTimeout(() => { takeoVoiceSplitTimer = null; playAt(index + 1); }, TAKEO_VOICE_SPLIT_GAP_MS);
      } else {
        finishTakeoVoicePlayback();
      }
    }, basePath);
  };
  playAt(0);
}

function setVoiceSettings(next: { enabled?: boolean; volume?: number }): void {
  if (typeof next.enabled === 'boolean') voiceEnabled = next.enabled;
  if (typeof next.volume === 'number') voiceVolume = Math.min(1, Math.max(0, next.volume));
  try {
    localStorage.setItem('capture-rpg-voice-enabled', voiceEnabled ? '1' : '0');
    localStorage.setItem('capture-rpg-voice-volume', String(voiceVolume));
  } catch { /* localStorage不可環境でも音は使える */ }
  if (!voiceEnabled) stopTakeoVoice();
  // 2026/12/10 追加(設定の効き点検): ボイスをオフにしたら主人公の読み上げ(TTS)も止める
  if (!voiceEnabled && typeof window.stopDialogueSpeech === 'function') window.stopDialogueSpeech();
  // 2026/12/26 修正(周CY): ボイスをオフにしたら再生中のボスの声も止める。
  // タケオの声とTTSだけ止まり、ボスの声とそのダッキングが残っていた。
  if (!voiceEnabled && typeof (window as any).stopBossVoice === 'function') (window as any).stopBossVoice();
  // 2026/12/25 修正(周BS): ボイス音量を0にしたら再生中の読み上げ(TTS)も止める。
  // utterance の音量は再生開始後に変えられないため、0では旧音量で鳴り続けていた。
  if (voiceVolume === 0 && typeof window.stopDialogueSpeech === 'function') window.stopDialogueSpeech();
  // 2026/12/26 修正(周CY): ボイス音量0では無音のボスの声でBGMが下がった
  // ままになるため止める。タケオの声は音量を上げ直せば聞こえるよう再生は
  // 続けるが、無音の間はダッキングだけ外し、上げ直したら戻す。
  if (voiceVolume === 0) {
    if (typeof (window as any).stopBossVoice === 'function') (window as any).stopBossVoice();
    if (typeof window.setBgmDucking === 'function') window.setBgmDucking(false, 'takeo');
  } else if (voiceEnabled && takeoVoiceState.playing && isTakeoVoiceEnabled()
    && typeof window.setBgmDucking === 'function') {
    window.setBgmDucking(true, 'takeo');
  }
  if (takeoVoiceCurrentAudio) takeoVoiceCurrentAudio.volume = Math.min(1, Math.max(0, voiceVolume));
  // 2026/12/25 修正(周Z): 再生中のボスの声(SFX.voice)へもボイス音量を即時反映する
  if (typeof (window as any).refreshBossVoiceVolume === 'function') (window as any).refreshBossVoiceVolume(voiceVolume);
  syncVoiceSettingUi();
}

/* 設定画面(サウンド)のボイス行の配線 */
const voiceRange = document.getElementById('voice-volume-range') as HTMLInputElement | null;
const voiceValue = document.getElementById('voice-volume-value');
const voiceEnabledSeg = document.getElementById('voice-enabled-seg');
function syncVoiceSettingUi(): void {
  if (voiceRange) { voiceRange.value = String(Math.round(voiceVolume * 100)); if (voiceValue) voiceValue.textContent = `${voiceRange.value}%`; }
  if (voiceEnabledSeg) {
    voiceEnabledSeg.querySelectorAll('button').forEach((btn) => {
      btn.classList.toggle('selected', (btn as HTMLElement).dataset.value === String(voiceEnabled));
    });
  }
}
syncVoiceSettingUi();
voiceRange?.addEventListener('input', () => { setVoiceSettings({ volume: Number(voiceRange.value) / 100 }); });
voiceEnabledSeg?.querySelectorAll('button').forEach((btn) => {
  btn.addEventListener('click', () => { setVoiceSettings({ enabled: (btn as HTMLElement).dataset.value === 'true' }); });
});

window.playTakeoVoice = playTakeoVoice;
window.stopTakeoVoice = stopTakeoVoice;
window.preloadTakeoVoices = preloadTakeoVoices;
window.isTakeoVoiceEnabled = isTakeoVoiceEnabled;
// 2026/12/08 追加: ボス・トレーナーの声(SFX.voice)もボイス音量設定に連動させる
window.getVoiceVolume = () => voiceVolume;
window.setVoiceSettings = setVoiceSettings;
