// test_motion_loop42_island_1216.js — モーション点検ループ42 島系統(2026/12/16)の回帰固定
// 1. 見た目選択・音声設定モーダルの入りは animation: modal-fade-in だが
//    そのキーフレームが未定義で、二値で出ていた(全アニメーション名の
//    定義有無を走査して未定義はこの1件だけだった)。既存モーダルと同じ
//    dexRegistrationFadeIn(.18秒)へ寄せる。両モーダルとも .modal-overlay
//    のため reduced の animation:none !important と縦持ち paused は既存で効く。
// 2. エンディング前の記念撮影(feast-photo)は入りが無く二値で出ていた。
//    他モーダルと同じフェード.18秒+箱ポップ.2秒にし、reduced は静止、
//    縦持ちは paused で横復帰に続きから再生する。
// 3. reduced のボタン transition 即時化(:where(...) .01ms)は :where() の
//    特異度0がクラス側 transition(.12〜.18秒)に負け、タイトルボタン・
//    ステージタブ・編成スロット等で動いたままだった。重要度で勝たせる。
//    あわせてボタンでない島系セル(div/span)の transition 残りも止める。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}
const css = read('css/style.css');
// :where() の中身は特異度に数えない
const spec = (sel) => { const t = sel.replace(/:where\([^)]*\)/g, ''); return [(t.match(/#/g) || []).length, (t.match(/\./g) || []).length]; };
const beats = (a, b) => { const x = spec(a), y = spec(b); return x[0] !== y[0] ? x[0] > y[0] : x[1] > y[1]; };

// 1. 未定義キーフレームの再発防止(数値プローブ: 使用名すべてに定義がある)
{
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const defined = new Set([...noComments.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));
  const used = new Set();
  for (const m of noComments.matchAll(/animation\s*:\s*([^;]+);/g)) {
    // cubic-bezier(...) 内のカンマで割らないよう括弧内を潰してから分割する
    const decl = m[1].replace(/\([^)]*\)/g, '()');
    for (const part of decl.split(',')) {
      const name = part.trim().split(/\s+/)[0];
      if (name && name !== 'none' && /^[a-zA-Z][\w-]*$/.test(name)) used.add(name);
    }
  }
  for (const m of noComments.matchAll(/animation-name\s*:\s*([\w-]+)/g)) used.add(m[1]);
  const undefinedNames = [...used].filter((n) => !defined.has(n));
  check('1 使用中のアニメーション名は全て定義済み', undefinedNames.length === 0,
    undefinedNames.join(','));
  check('1 見た目選択・音声設定は既存フェード.18秒(演出長は不変)',
    css.includes('#appearance-modal.show, #audio-settings-modal.show { display: flex; animation: dexRegistrationFadeIn .18s ease-out; }'));
  check('1 根拠: dexRegistrationFadeIn は不透明度0→1の定義がある',
    /@keyframes dexRegistrationFadeIn \{\s*from \{ opacity: 0; \}\s*to\s*\{ opacity: 1; \}/.test(css));
  // 到達経路: 両モーダルとも modal-overlay なので reduced/縦持ちは既存規則で覆われる
  const html = read('index.html');
  check('1 到達: 両モーダルは modal-overlay(reduced/縦持ちの既存停止対象)',
    html.includes('<div id="appearance-modal" class="modal-overlay"')
    && html.includes('<div id="audio-settings-modal" class="modal-overlay"')
    && css.includes('.modal-overlay, .modal-box { animation: none !important; }')
    && css.includes('body.portrait-orientation-blocked .modal-overlay,'));
}

// 2. 記念撮影の入り
{
  check('2 記念撮影オーバーレイはフェード.18秒',
    css.includes('animation: dexRegistrationFadeIn 0.18s ease;'));
  const cardAt = css.indexOf('.feast-photo-card {');
  check('2 記念撮影カードはポップ.2秒',
    css.slice(cardAt, cardAt + 220).includes('animation: modal-box-pop-in 0.2s ease-out;'));
  const stopAt = css.indexOf('/* loop42島: 記念撮影の入りと');
  const stopBlock = stopAt > 0 ? css.slice(stopAt, stopAt + 900) : '';
  check('2 reducedで記念撮影の入りを止める(素の姿勢は見える形)',
    stopBlock.includes('#feast-photo-overlay, .feast-photo-card { animation: none; }'));
  check('2 数値: reduced停止は元の指定より後ろ(同特異度で後勝ち)',
    stopAt > cardAt && stopAt > css.indexOf('#feast-photo-overlay {'));
  check('2 縦持ちpausedに記念撮影が入っている',
    css.includes('body.portrait-orientation-blocked #feast-photo-overlay,')
    && css.includes('body.portrait-orientation-blocked .feast-photo-card,'));
  // 表示条件・閉じ方は不変(ending.ts は触っていない)
  const ending = read('js/ending.ts');
  check('2 到達: 記念撮影の表示・閉じ方は不変',
    ending.includes("overlay.id = 'feast-photo-overlay';")
    && ending.includes('closeBtn.addEventListener(\'click\', close);'));
}

// 3. reduced transition の特異度負け
{
  check('3 ボタン用.01ms規則に重要度が付いている',
    css.includes(':where(button, .btn, .stage-tab-btn, .party-portrait-card, .denpa-slot) { transition-duration: .01ms !important; }'));
  // 数値プローブ: :where() は特異度0でクラス指定に負ける(重要度が要る根拠)
  check('3 数値: :where()単独ではクラスtransitionに特異度で負ける',
    beats('.title-btn', ':where(button)') && beats('.denpa-slot', ':where(.denpa-slot)'));
  check('3 根拠: クラス側transitionが実在する(.12〜.18秒)',
    css.includes('transition: transform 0.12s ease, box-shadow 0.12s ease;')
    && css.includes('transition: all 0.15s ease;'));
  const stopAt = css.indexOf('/* loop42島: 記念撮影の入りと');
  const stopBlock = stopAt > 0 ? css.slice(stopAt, stopAt + 900) : '';
  for (const sel of ['.stage-list-item', '.dex-cell', '.fusion-cell',
    '.denpa-slot-add', '.denpa-tray-slot', '.denpa-equip-item-card',
    '#title-screen .title-btn::before']) {
    check('3 非ボタンセルのtransition停止: ' + sel, stopBlock.includes(sel));
  }
  check('3 停止はtransition:none', stopBlock.includes('transition: none;'));
  // 横展開確認: ループ37〜41の島系統修正は維持(再発なし)
  check('3 横展開: 合成結果の終端姿勢・テクスチャ破棄ヘルパーは維持',
    css.includes('#fusion-reveal-result-box.show {\n    animation: none; opacity: 1; transform: none;')
    && read('js/party.ts').includes('function disposePartyModelObject')
    && read('js/island-dex.ts').includes('function disposeDexModelObject'));
}

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
