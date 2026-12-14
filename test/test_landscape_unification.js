const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const html = read('index.html');
const css = read('css/style.css');
const main = read('js/main.ts');
const modal = read('js/modal-manager.ts');
const manifest = JSON.parse(read('public/manifest.json'));
const islandStage = read('js/island-stage.ts');
const eventStage = read('js/event-stage.ts');
const mazeLate = read('js/maze-stage14-16.ts');

const portraitGate = (css.match(/\/\* 縦持ちゲート:[\s\S]*?@media \(orientation: portrait\) \{[\s\S]*?\n\}\n@keyframes orientationPhoneTurn/) || [''])[0];
const fieldBlockedRule = (css.match(/body\.field-ui-blocked #mobile-controls,[\s\S]*?\{[\s\S]*?\}/) || [''])[0];

const checks = [
  ['PWAの向き指定が横画面になっている', manifest.orientation === 'landscape'],
  ['縦持ち案内が全画面ダイアログになっている', html.includes('id="orientation-hint" role="dialog"') && html.includes('aria-modal="true"') && html.includes('横画面で遊んでね') && html.includes('続きからそのまま遊べます')],
  ['縦持ち案内に閉じる操作が残っていない', !html.includes('タップで閉じる') && !html.includes('orientation-hint-close') && !css.includes('orientation-hint-dismissed') && !main.includes('ORIENTATION_HINT_AUTO_DISMISS_MS')],
  ['縦持ちゲートが画面全体を覆ってタッチを受ける', portraitGate.includes('inset: 0') && portraitGate.includes('z-index: 10003') && portraitGate.includes('pointer-events: auto') && portraitGate.includes('touch-action: none')],
  ['縦持ちゲートがセーフエリアを避ける', portraitGate.includes('env(safe-area-inset-top)') && portraitGate.includes('env(safe-area-inset-right)') && portraitGate.includes('env(safe-area-inset-bottom)') && portraitGate.includes('env(safe-area-inset-left)')],
  ['モーダル表示中でも縦持ちゲートを隠さない', !!fieldBlockedRule && !fieldBlockedRule.includes('#orientation-hint')],
  ['縦持ち状態をbodyとwindowへ同期する', main.includes("window.matchMedia('(orientation: portrait)')") && main.includes("classList.toggle('portrait-orientation-blocked'") && main.includes('(window as any).portraitOrientationBlocked = blocked')],
  ['縦持ち中はキーボード入力をcaptureで止める', main.includes("window.addEventListener('keydown', blockKeyboardInput, true)") && main.includes("window.addEventListener('keyup', blockKeyboardInput, true)") && main.includes('stopImmediatePropagation()')],
  ['縦持ち中はメインループのゲーム更新を止める', main.includes('if (portraitOrientationBlocked)') && main.includes('clearStuckInputKeys();\n    settleInteractKeyLatch();\n    return;')],
  ['回転で縦持ちゲートが再評価される(横に戻すと再開できる)', main.includes("mq.addEventListener('change', syncPortraitOrientationGate)") && main.includes("window.addEventListener('orientationchange', syncPortraitOrientationGate)") && main.includes("window.addEventListener('resize', syncPortraitOrientationGate)")],
  /* PC広画面UIとの共存: PC向けは高さ521px以上に限られ、スマホ横持ち(高さ390/360)には効かない */
  ['PC広画面ブロックは高さ521px以上に限られる', css.includes('@media (min-width: 1024px) and (min-height: 521px)') && css.includes('@media (min-width: 1600px) and (min-height: 521px)')],
  ['スマホ横持ち向けの占有率ルールは高さ条件で分離されている', css.includes('@media (orientation: landscape) and (max-height: 520px) and (min-width: 701px)')],
  ['縦持ちゲートがオーバーレイ判定へ統合されている', modal.includes('function isPortraitOrientationBlocked()') && modal.includes('return isPortraitOrientationBlocked() || getOverlayScanElements()')],
  ['横持ちレイアウトのメディアクエリが残っている', css.includes('@media (orientation: landscape) and (max-height: 600px)')],
  /* スマホ横持ち鬼チェック(2026/12/06)で直した問題の回帰テスト */
  ['パーティのタブは高さ44px以上(34pxに戻っていない)', !/\.denpa-roster-tab \{ min-height: 34px/.test(css) && /#party-box:not\(\.equipment-mode\) \.denpa-roster-tab \{ min-height: 44px/.test(css)],
  ['ステージ選択タブは高さ44px以上', /\.stage-tab-btn \{ min-height: 44px/.test(css)],
  ['試練への近道ボタンは詳細ペインのアクションバー内にある', html.indexOf('id="btn-open-ex-stage-select"') > html.indexOf('id="stage-preview-footer"') && !/#btn-open-ex-stage-select \{\s*position: absolute/.test(css)],
  ['試練グリッドは行を潰さずスクロールする', css.includes('align-content: start') && css.includes('grid-auto-rows: max-content')],
  ['試練の解放状況は左上に配置される', /#ex-stage-select-progress \{\s*position: absolute/.test(css)],
  ['タイトルロゴはタップを奪わない', /#title-logo-wrap \{[^}]*pointer-events: none/.test(css)],
  /* 実機報告(2026/12/06): Android横持ちで左端に帯が出た問題の回帰テスト */
  ['bodyにセーフエリアpaddingを入れない(キャンバスのずれ防止)', !/html, body \{[^}]*padding-(left|right): env\(safe-area/.test(css)],
  ['フィールドキャンバスはブロック表示で全面を覆う', /#canvas-container canvas \{\s*display: block/.test(css)],
  /* 戦闘画面: .game-screen のセーフエリアpaddingが残ると3Dビューが内側に寄って
     ノッチ側に背景色の帯が出る(2026/12/07 実測: canvas-gap NG)。overlayはpadding 0で
     3Dビューを端まで広げ、HUDは各要素がセーフエリアを避ける */
  ['戦闘overlayはセーフエリアpaddingなしで3Dビューを端まで広げる', /#battle-overlay \{[^}]*padding: 0;/.test(css)],
  ['戦闘トップ行はセーフエリアを避ける', /#battle-top-row \{\s*position: absolute;\s*top: max\(10px, env\(safe-area-inset-top\)\);\s*left: max\(10px, env\(safe-area-inset-left\)\)/.test(css)],
  ['戦闘下部バーは左右のセーフエリアを避ける', /#battle-bottom-bar \{\s*padding: 7px max\(12px, env\(safe-area-inset-right\)\) max\(12px, env\(safe-area-inset-bottom\)\) max\(12px, env\(safe-area-inset-left\)\)/.test(css)],
  ['ステージ選択のダイヤチップが全画面ボタンと重ならない', /@media \(orientation: landscape\) and \(max-width: 1100px\) \{\s*#stage-select-status-hud \{\s*margin-right: calc\(56px/.test(css)],
  ['音量スライダーはタップできる高さ40px以上', /\.audio-setting-row input \{[^}]*min-height: 40px/.test(css)],
  /* 実りのオアシスは2026/12/07に完全削除済み。クエストHUDの要素・同期コード・CSSが残っていないこと */
  ['削除済みオアシスのクエストHUDが残っていない', !html.includes('event-garden-quest-hud') && !islandStage.includes('syncEventGardenQuestHudForStageSelect') && !css.includes('#event-garden-quest-hud')],
  ['試練出発時はステージ選択画面を閉じてから遷移する', islandStage.includes('closeExStageSelectScreen();\n      closeStageSelectScreen();') && islandStage.indexOf('closeStageSelectScreen();') < islandStage.indexOf('enterExArena(selectedExIdx)')],
  ['屋台モーダルはセーフエリアとdvhに収まってスクロールする', mazeLate.includes('env(safe-area-inset-top)') && mazeLate.includes('max-height:min(86dvh, calc(100dvh - 24px))') && mazeLate.includes('overscroll-behavior:contain')],
  ['ミニマップ拡大ボタンは高さ40px以上', /#btn-minimap-zoom \{[^}]*min-height: 40px/.test(css)],
  ['戦闘の味方カードは5人でも1行に収まる幅', /body \.ally-card \{ width: 100px; min-width: 100px; padding: 4px 5px; gap: 4px; box-sizing: border-box/.test(css)],
  ['ミニマップはtransform縮小でボタン実寸を40px未満にしない', css.includes('#minimap-wrap { width: 124px; padding: 6px; gap: 4px; transform: none; }')],
];

let failed = 0;
for (const [label, ok] of checks) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}`); failed++; }
}
console.log(`横画面統一テスト: ${checks.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;

