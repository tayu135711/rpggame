/*
  タケオのボイス配線チェック (2026/12/06 追加)

  台本146行(takeo_001〜takeo_146)について、以下を固定する:
  - voice.ts の表(TAKEO_VOICE_FILES)が146行すべてを持つ
  - 除外1行(takeo_084)は無音(null)、分割3行(019/038/062)は _a→_b
  - 台本抽出時に話者名「？？？」だったタケオのセリフ4行(takeo_147〜150)は
    録音待ちとして無音で登録され、配線だけ先に済んでいる
  - 表のファイルが audio/voice/takeo/ に実在し、余分なファイルが無い
  - コード側の配線(voice: 'takeo_NNN' 等)が146行すべてにちょうど1か所ずつある
  - story.ts / audio.ts / index.html / sw.js の接続点が揃っている
  - voice.ts の再生挙動(再生・停止・分割・設定・ダッキング)を実際に動かして確認する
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

console.log('\n[タケオのボイス配線チェック]');

const CANONICAL_IDS = ['takeo_001', 'takeo_002', 'takeo_003', 'takeo_004', 'takeo_005', 'takeo_006', 'takeo_007', 'takeo_008', 'takeo_009', 'takeo_010', 'takeo_011', 'takeo_012', 'takeo_013', 'takeo_014', 'takeo_015', 'takeo_016', 'takeo_017', 'takeo_018', 'takeo_019', 'takeo_020', 'takeo_021', 'takeo_022', 'takeo_023', 'takeo_024', 'takeo_025', 'takeo_026', 'takeo_027', 'takeo_028', 'takeo_029', 'takeo_030', 'takeo_031', 'takeo_032', 'takeo_033', 'takeo_034', 'takeo_035', 'takeo_036', 'takeo_037', 'takeo_038', 'takeo_039', 'takeo_040', 'takeo_041', 'takeo_042', 'takeo_043', 'takeo_044', 'takeo_045', 'takeo_046', 'takeo_047', 'takeo_048', 'takeo_049', 'takeo_050', 'takeo_051', 'takeo_052', 'takeo_053', 'takeo_054', 'takeo_055', 'takeo_056', 'takeo_057', 'takeo_058', 'takeo_059', 'takeo_060', 'takeo_061', 'takeo_062', 'takeo_063', 'takeo_064', 'takeo_065', 'takeo_066', 'takeo_067', 'takeo_068', 'takeo_069', 'takeo_070', 'takeo_071', 'takeo_072', 'takeo_073', 'takeo_074', 'takeo_075', 'takeo_076', 'takeo_077', 'takeo_078', 'takeo_079', 'takeo_080', 'takeo_081', 'takeo_082', 'takeo_083', 'takeo_084', 'takeo_085', 'takeo_086', 'takeo_087', 'takeo_088', 'takeo_089', 'takeo_090', 'takeo_091', 'takeo_092', 'takeo_093', 'takeo_094', 'takeo_095', 'takeo_096', 'takeo_097', 'takeo_098', 'takeo_099', 'takeo_100', 'takeo_101', 'takeo_102', 'takeo_103', 'takeo_104', 'takeo_105', 'takeo_106', 'takeo_107', 'takeo_108', 'takeo_109', 'takeo_110', 'takeo_111', 'takeo_112', 'takeo_113', 'takeo_114', 'takeo_115', 'takeo_116', 'takeo_117', 'takeo_118', 'takeo_119', 'takeo_120', 'takeo_121', 'takeo_122', 'takeo_123', 'takeo_124', 'takeo_125', 'takeo_126', 'takeo_127', 'takeo_128', 'takeo_129', 'takeo_130', 'takeo_131', 'takeo_132', 'takeo_133', 'takeo_134', 'takeo_135', 'takeo_136', 'takeo_137', 'takeo_138', 'takeo_139', 'takeo_140', 'takeo_141', 'takeo_142', 'takeo_143', 'takeo_144', 'takeo_145', 'takeo_146'];
const EXCLUDED_IDS = ['takeo_084']; // 075/110/126 は 2026/12/10 の追加録音で有効化した
// 2026/12/06: 「弁当につめる」改名で文言が変わった行。録音は旧文言のため再録音まで無音
// 2026/12/07: オアシス削除で文面が変わった takeo_065/066 も追加
// 2026/12/09: 魚の胃袋回復廃止で文言が変わった takeo_011/012 も追加
// 2026/12/09: 合体の説明に「育てた分は引き継がれない」を足して文言が変わった takeo_054 も追加
const RENAME_PENDING_IDS = ['takeo_126']; // 2026/12/13 文言変更(タケオらしい口調+火の玉)で撮り直し待ち。それ以前の9行は 2026/12/10 の追加録音と撮り直しで有効化した
const RESERVED_IDS = ['takeo_147', 'takeo_148', 'takeo_149', 'takeo_150'];
const SPLIT_IDS = ['takeo_019', 'takeo_038', 'takeo_062'];

// ---- voice.ts の表を取り出す ----
const voiceSrc = read('js/voice.ts');
const tableMatch = voiceSrc.match(/const TAKEO_VOICE_FILES[^=]*= \{([\s\S]*?)\n\};/);
check('voice.ts から TAKEO_VOICE_FILES を取り出せる', !!tableMatch);
const table = {};
if (tableMatch) {
  for (const m of tableMatch[1].matchAll(/(takeo_\d+):\s*(null|\[[^\]]*\])/g)) {
    table[m[1]] = m[2] === 'null' ? null : [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  }
}
check('表は台本146行と追加行すべてを持つ(178件)', CANONICAL_IDS.every((id) => id in table) && Object.keys(table).length === 178,
  `表=${Object.keys(table).length}件`);
check('除外1行(takeo_084)は無音(null)', EXCLUDED_IDS.every((id) => table[id] === null));
check('文言が変わった行は再録音まで無音の集合に入っている',
  /TAKEO_VOICE_RENAMED_SILENT_IDS/.test(voiceSrc)
  && RENAME_PENDING_IDS.every((id) => new RegExp(`TAKEO_VOICE_RENAMED_SILENT_IDS[^;]*'${id}'`).test(voiceSrc)));
check('？？？名義の4行(takeo_147〜150)は録音済みでファイル参照', RESERVED_IDS.every((id) => JSON.stringify(table[id]) === JSON.stringify([id + '.mp3'])));
check('クイズ問いかけの1行(takeo_151)は録音済みでファイル参照', JSON.stringify(table['takeo_151']) === JSON.stringify(['takeo_151.mp3']));
// 2026/12/10: 会話拡大・つりざお・ボスラッシュの新規25行。台本には載っていたが配線漏れだったため配線した
const NEW_LINE_IDS = Array.from({ length: 25 }, (_, i) => `takeo_${152 + i}`);
check('新規25行(takeo_152〜176)は録音済みでファイル参照', NEW_LINE_IDS.every((id) => JSON.stringify(table[id]) === JSON.stringify([id + '.mp3'])));
// 2026/12/10: ステージ12ボス戦のタケオ支援参戦で追加した2行
const STAGE12_LINE_IDS = ['takeo_177', 'takeo_178'];
check('ステージ12追加2行(takeo_177〜178)は録音待ちで無音(null)', STAGE12_LINE_IDS.every((id) => table[id] === null));
check('分割3行は _a→_b の2ファイル',
  SPLIT_IDS.every((id) => JSON.stringify(table[id]) === JSON.stringify([`${id}_a.mp3`, `${id}_b.mp3`])));
check('通常行は自分のIDのファイル1つ',
  CANONICAL_IDS.filter((id) => !EXCLUDED_IDS.includes(id) && !SPLIT_IDS.includes(id))
    .every((id) => JSON.stringify(table[id]) === JSON.stringify([`${id}.mp3`])));

// ---- 音声ファイルの実在 ----
const voiceDir = path.join(root, 'audio/voice/takeo');
const onDisk = fs.existsSync(voiceDir) ? fs.readdirSync(voiceDir).filter((f) => f.endsWith('.mp3')).sort() : [];
const expectedFiles = Object.keys(table).flatMap((id) => table[id] || []).sort();
check('表のファイルが全部ディスクにある', expectedFiles.every((f) => onDisk.includes(f)),
  `無い: ${expectedFiles.filter((f) => !onDisk.includes(f)).join(', ')}`);
check('余分な音声ファイルが無い', JSON.stringify(onDisk) === JSON.stringify(expectedFiles),
  `余分: ${onDisk.filter((f) => !expectedFiles.includes(f)).join(', ')}`);
const totalBytes = onDisk.reduce((sum, f) => sum + fs.statSync(path.join(voiceDir, f)).size, 0);
check('音声の合計容量が10MB以下', totalBytes <= 10 * 1024 * 1024, `${(totalBytes / 1048576).toFixed(2)} MiB`);

// ---- コード側の配線(台本IDがちょうど1か所ずつ) ----
const jsFiles = fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.ts'));
const tagCounts = {};
for (const f of jsFiles) {
  // 無音集合の定義(voice.ts)は「配線」ではないので数えない
  const src = read(path.join('js', f)).replace(/TAKEO_VOICE_RENAMED_SILENT_IDS[^;]*;/, '');
  for (const m of src.matchAll(/'(takeo_\d+)'/g)) {
    tagCounts[m[1]] = (tagCounts[m[1]] || 0) + 1;
  }
}
const badTags = [...CANONICAL_IDS, ...RESERVED_IDS, 'takeo_151', ...NEW_LINE_IDS, ...STAGE12_LINE_IDS].filter((id) => tagCounts[id] !== 1);
check('178行すべてがコードにちょうど1か所ずつ配線されている', badTags.length === 0,
  badTags.map((id) => `${id}=${tagCounts[id] || 0}`).join(', '));

// ---- 接続点 ----
const storySrc = read('js/story.ts');
check('story.ts: 行表示で playTakeoVoice を呼ぶ', /window\.playTakeoVoice\(dialogueCurrentVoiceId\)/.test(storySrc));
check('story.ts: 送り・終了・選択肢で stopTakeoVoice を呼ぶ', (storySrc.match(/stopTakeoVoice\(\)/g) || []).length >= 3);
check('story.ts: 会話開始時に preloadDialogueVoices する', /preloadDialogueVoices\(linesArray\)/.test(storySrc));
check('story.ts: ボイス行では文字送り音を止める', /voiceWillPlay/.test(storySrc));
const audioSrc = read('js/audio.ts');
check('audio.ts: setBgmDucking と effectiveBgmVolume がある', /function setBgmDucking/.test(audioSrc) && /function effectiveBgmVolume/.test(audioSrc));
check('audio.ts: ミュートでボイスも止める', /stopTakeoVoice/.test(audioSrc));
const html = read('index.html');
check('index.html: ボイス設定UIがある', html.includes('id="voice-volume-range"') && html.includes('id="voice-enabled-seg"'));
const swSrc = read('sw.js');
const precacheMatch = swSrc.match(/const PRECACHE_URLS = \[([\s\S]*?)\];/);
check('sw.js: ボイス音声はプリキャッシュに入っていない', !!precacheMatch && !precacheMatch[1].includes('audio/voice'));
const loginSrc = read('js/login-bonus.ts');
check('login-bonus.ts: 表示時に再生・閉じるときに停止する',
  /playTakeoVoice\(takeoVoiceId\)/.test(loginSrc) && /stopTakeoVoice\(\)/.test(loginSrc));

// ---- voice.ts の再生挙動を実際に動かす ----
async function runtimeChecks() {
  const stripped = transformSync('voice.ts', voiceSrc);
  if (stripped.errors.length > 0) throw new Error(stripped.errors.map((e) => e.message).join('\n'));
  const duckCalls = [];
  const storage = new Map();
  class FakeAudio {
    constructor(src) {
      this.src = src; this.volume = 1; this.currentTime = 0; this.readyState = 4;
      this.preload = ''; this.playing = false; this.listeners = {};
      FakeAudio.instances.push(this);
    }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn); }
    emit(type) { (this.listeners[type] || []).slice().forEach((f) => f()); }
    play() { this.playing = true; return Promise.resolve(); }
    pause() { this.playing = false; }
    load() {}
  }
  FakeAudio.instances = [];
  const fakeEl = () => ({ value: '0', textContent: '', dataset: {}, classList: { toggle() {} }, addEventListener() {}, querySelectorAll: () => [] });
  const windowObj = {
    audioMuted: false,
    setBgmDucking: (on) => duckCalls.push(on),
    createFileAudio: (src) => new FakeAudio(src),
    setTimeout: (fn, ms) => setTimeout(fn, 0),
  };
  const context = vm.createContext({
    window: windowObj,
    document: { getElementById: () => fakeEl() },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
    },
    Audio: FakeAudio,
    console,
    setTimeout: (fn, ms) => setTimeout(fn, 0),
    clearTimeout,
  });
  windowObj.window = windowObj;
  vm.runInContext(stripped.code, context);
  const state = windowObj.__takeoVoiceState;
  check('実行: 再生APIが公開されている', typeof windowObj.playTakeoVoice === 'function' && typeof windowObj.stopTakeoVoice === 'function');

  windowObj.playTakeoVoice('takeo_001');
  const a1 = FakeAudio.instances.find((a) => a.src.endsWith('takeo_001.mp3'));
  check('実行: takeo_001 が再生開始する', !!a1 && a1.playing && state.currentId === 'takeo_001' && state.playing);
  check('実行: 再生中はBGMダッキングが入る', duckCalls[duckCalls.length - 1] === true);
  check('実行: 音量が設定値(既定0.9)で鳴る', Math.abs(a1.volume - 0.9) < 1e-9);

  windowObj.playTakeoVoice('takeo_002');
  check('実行: 次の行で前の音声が止まる(重ならない)', !a1.playing && state.currentId === 'takeo_002');

  windowObj.stopTakeoVoice();
  check('実行: stopTakeoVoice で止まりダッキングも戻る', !state.playing && state.currentId === null && duckCalls[duckCalls.length - 1] === false);

  windowObj.playTakeoVoice('takeo_084');
  check('実行: 除外行(takeo_084)は無音でエラーにならない', !state.playing && state.currentId === null);

  windowObj.playTakeoVoice('takeo_005');
  check('実行: 撮り直した行(takeo_005)が再生される', state.playing && state.currentId === 'takeo_005');
  windowObj.stopTakeoVoice();

  windowObj.playTakeoVoice('takeo_019');
  const a19 = FakeAudio.instances.find((a) => a.src.endsWith('takeo_019_a.mp3'));
  check('実行: 分割行は _a から再生する', !!a19 && a19.playing && state.currentId === 'takeo_019');
  a19.emit('ended');
  await new Promise((r) => setTimeout(r, 10));
  const b19 = FakeAudio.instances.find((a) => a.src.endsWith('takeo_019_b.mp3'));
  check('実行: _a の後に _b が再生される', !!b19 && b19.playing);
  b19.emit('ended');
  check('実行: _b 終了で再生状態が終わる', !state.playing && duckCalls[duckCalls.length - 1] === false);

  windowObj.playTakeoVoice('takeo_003');
  const a3 = FakeAudio.instances.find((a) => a.src.endsWith('takeo_003.mp3'));
  a3.emit('error');
  check('実行: 読み込み失敗でも状態が壊れない', !state.playing && state.currentId === null);

  windowObj.setVoiceSettings({ enabled: false });
  const startedBefore = state.startedCount;
  windowObj.playTakeoVoice('takeo_004');
  check('実行: 設定オフでは鳴らない', state.startedCount === startedBefore && !state.playing);
  check('実行: 設定が保存される', storage.get('capture-rpg-voice-enabled') === '0');

  windowObj.setVoiceSettings({ enabled: true, volume: 0.5 });
  windowObj.playTakeoVoice('takeo_004');
  const a4 = FakeAudio.instances.find((a) => a.src.endsWith('takeo_004.mp3'));
  check('実行: 音量設定が再生に反映される', !!a4 && Math.abs(a4.volume - 0.5) < 1e-9);
  windowObj.stopTakeoVoice();

  windowObj.preloadTakeoVoices(['takeo_007', 'takeo_075', 'takeo_062', 'takeo_084', 'takeo_005']);
  check('実行: 先読みでキャッシュが作られる(除外行・改名無音行は作らない)',
    FakeAudio.instances.some((a) => a.src.endsWith('takeo_007.mp3'))
    && FakeAudio.instances.some((a) => a.src.endsWith('takeo_075.mp3'))
    && FakeAudio.instances.some((a) => a.src.endsWith('takeo_062_a.mp3'))
    && FakeAudio.instances.some((a) => a.src.endsWith('takeo_005.mp3'))
    && !FakeAudio.instances.some((a) => a.src.endsWith('takeo_084.mp3')));
}

runtimeChecks()
  .then(() => {
    console.log(`\n結果: ${passed} passed / ${failed} failed`);
    process.exit(failed > 0 ? 1 : 0);
  })
  .catch((e) => {
    console.log(`  [FAIL] 実行チェックで例外: ${e && e.message}`);
    console.log(`\n結果: ${passed} passed / ${failed + 1} failed`);
    process.exit(1);
  });
