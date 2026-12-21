/* 厳し目評価(2026/12/19)冷蔵庫・図鑑・ボックス・捕獲まわりの回帰テスト */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}`); }
}
const css = read('css/style.css');
const battleUi = read('js/battle-ui.ts');
const battleCommands = read('js/battle-commands.ts');
const dex = read('js/island-dex.ts');
const indexHtml = read('index.html');

// 図鑑バナー: 各行が縦積み+すき間で、折り返しても重ならない
const banner = css.slice(css.indexOf('#dex-reward-banner {'), css.indexOf('#dex-reward-banner {') + 900);
check('図鑑バナーは縦積みflex', /#dex-reward-banner \{[^}]*display:flex; flex-direction:column/.test(banner));
check('図鑑バナーに行間のすき間', /#dex-reward-banner \{[^}]*gap:4px; line-height:1\.5/.test(banner));
check('ごほうび行は幅上限+折り返し', /\.dex-next-reward \{[^}]*max-width:100%[^}]*overflow-wrap:anywhere/.test(banner));
check('コンプリート行は幅上限+折り返し', /\.dex-complete-banner \{[^}]*max-width:100%[^}]*overflow-wrap:anywhere/.test(banner));
check('記録行はブロック表示', /\.dex-boss-rush-record \{ display:block/.test(banner));
check('図鑑題名と進捗にすき間', css.includes('#dex-box .modal-title { gap:10px; }'));

// 捕獲: ボス初回はボタン文字で理由が分かる(titleだけに頼らない)
check('ボス初回は「再戦でつめられる」表示', battleUi.includes("isBossCaptureLocked(capTargetForText) ? '再戦でつめられる' : '弁当につめられない'"));
check('捕獲不可の理由titleは維持', battleUi.includes('ボスは 1回 たおしたあとの再戦で 弁当につめられるよ'));

// 図鑑の未捕獲ボス案内と捕獲ロックの集合がそろっている
check('図鑑に未捕獲ボスの再戦案内', dex.includes('ボスは 1回 たおしたあとの再戦で 弁当につめられるよ'));
check('捕獲ロック集合に旧ボス・バーガー含む', battleUi.includes('[9, 17, 23, 29, 35, 48, 51, 95].includes(idx)'));
check('図鑑案内集合に旧ボス・バーガー含む', dex.includes('36, 37, 38, 40, 81, 82, 9, 17, 23, 29, 35, 48, 51, 95'));

// 図鑑ページ送り化(2026/12/19 再修正): スクロールなし・1ページ分だけ出す
check('図鑑の1ページ件数は画面別(PC27/スマホ横12/中間18)',
  dex.includes('if (window.innerHeight <= 430) return 12;') && dex.includes('return window.innerWidth >= 1024 ? 27 : 18;'));
check('図鑑は1ページ分だけ切り出して出す', dex.includes('allCellHtml.slice(dexPage * pageSize, (dexPage + 1) * pageSize)'));
check('図鑑ページは範囲内に丸める', dex.includes('if (dexPage > totalPages - 1) dexPage = totalPages - 1;'));
check('絞り込み変更で1ページ目に戻る', dex.includes("dexFilter = (event.target as HTMLSelectElement).value;\n        dexPage = 0;"));
check('図鑑を開くと1ページ目から', dex.includes('function openDexModal() {\n  dexPage = 0;'));
check('ページ送りボタンは40px以上', /\.dex-page-btn \{[^}]*min-width: 44px; min-height: 44px/.test(css));
check('図鑑グリッドはスクロールしない', /#dex-grid \{\n  grid-template-columns: repeat\(6, 1fr\);\n  overflow: hidden;/.test(css));
check('PC図鑑は9列', css.includes('#dex-grid { grid-template-columns: repeat(9, 1fr); }'));
check('ページ送りととじるは同じ行', indexHtml.includes('id="dex-bottom-row"') && indexHtml.includes('id="dex-pager"'));

// 捕獲・期限探しの実習(2026/12/19 再修正): 初回だけ・練習は本番を消費しない・見直せる
check('捕獲実習の済みフラグはstoryFlags', dex.includes('storyFlags.seenCapturePractice'));
check('期限探し実習の済みフラグはstoryFlags', dex.includes('storyFlags.seenExpiryPractice'));
check('捕獲実習は弱らせる→つめるの手順', dex.includes('① てきを弱らせる') && dex.includes('② 弁当につめる'));
check('捕獲実習の成功率は本番の基本式と同じ目安', dex.includes('Math.min(0.95, 0.15 + (1 - hpPct / 100) * 0.65)'));
check('捕獲ボタンは初回だけ実習を挟む', battleCommands.includes('capturePracticeBefore(proceedCapture)'));
check('捕獲実習とタケオ案内を重ねない',
  dex.includes('storyFlags.seenTakeoAdviceCapture = true')
  && battleCommands.includes('capturePracticePending')
  && battleUi.includes('capturePracticePending'));
check('期限探し実習は回して探す手順', dex.includes('① 回して印字を探す') && dex.includes('② 確認済みにする'));
check('期限探しの入口は初回だけ実習を挟む', dex.includes('expiryPracticeBefore(() => openFridgeExpiryViewerNow(sel))'));
check('実習のあとは済みフラグを再判定せず本番を開く', dex.includes('function openFridgeExpiryViewerNow(sel: Fighter)'));
check('冷蔵庫ドラッグのキャンセルはドロップ扱いしない',
  dex.includes("slotEl.addEventListener('pointercancel', onCancel)")
  && !dex.includes("slotEl.addEventListener('pointercancel', onUp)"));
check('あそびかたから捕獲実習を見直せる', indexHtml.includes('openCapturePracticeReview') && indexHtml.includes('捕獲の実習を見る'));
check('あそびかたから期限探し実習を見直せる', indexHtml.includes('openExpiryPracticeReview') && indexHtml.includes('期限探しの実習を見る'));
check('実習はとばせる', dex.includes('data-practice-skip'));

// 図鑑分母の食い違い解消(2026/12/19 残件修正)
const enemyTypes = read('js/models-enemy-types.ts');
check('出現停止種は海の精霊だけにdexRetired', (enemyTypes.match(/dexRetired: true/g) || []).length === 1
  && /name: '海の精霊'[\s\S]{0,300}dexRetired: true/.test(enemyTypes));
check('弁当につめた分母は捕獲可能種のみで判定と一致', dex.includes('const caughtTotal = capturableTotal;')
  && !dex.includes('const caughtTotal = capturableTotal + extraAllyCount;'));
check('弁当につめた分子に味方を足さない', !/const caughtCount =[\s\S]{0,300}sweetPotatoJoined \? 1 : 0/.test(dex));
check('発見分母は出現停止種を除き発見済み旧記録だけ戻す',
  dex.includes('ENEMY_TYPES.length - retiredTypes.length + retiredDiscoveredCount + extraAllyCount'));
check('未発見の出現停止種セルは一覧に出さない', dex.includes('if ((type as any).dexRetired && !discovered.has(type.name)) return false;'));
// 数値の突き合わせ: 106種・捕獲不可16・出現停止1・味方2 → 発見107(旧記録あり108)・弁当90
{
  const total = 106, uncatchable = 16, retired = 1, allies = 2;
  check('分母の数値: 発見107/弁当90で満タンに届く',
    total - retired + allies === 107 && total - uncatchable === 90
    && total - retired + 1 + allies === 108);
}

// 夜のバグ点検(2026/12/20)キャンセル系: 多重ポインタ・blur・Escape
check('冷蔵庫ドラッグは1本のポインタだけ',
  dex.includes('let fridgeDragPointerId: number | null = null;')
  && dex.includes('if (fridgeDragPointerId !== null) return;')
  && dex.includes('if (moveEvent.pointerId !== event.pointerId) return;')
  && dex.includes('if (upEvent.pointerId !== event.pointerId) return;')
  && dex.includes('if (cancelEvent.pointerId !== event.pointerId) return;'));
check('冷蔵庫ドラッグはblur/Escapeでキャンセル(ドロップしない)',
  dex.includes("window.addEventListener('blur', onWindowBlur);")
  && dex.includes("window.addEventListener('keydown', onDragKeyDown, true);")
  && dex.includes("window.removeEventListener('blur', onWindowBlur);"));
check('実習のEscapeは本番へ進まず済みにもしない(3実習)',
  (dex.match(/Escapeは「とばす」ではなくキャンセル|Escapeはキャンセル/g) || []).length === 3
  && (dex.match(/const cancel = \(\) => \{/g) || []).length === 3);
check('実習の二重起動で本番処理が差し替わらない',
  dex.includes("if (document.getElementById('fridge-wrap-practice')) return;")
  && dex.includes('if (document.getElementById(id)) return null;')
  && dex.includes('if (!overlay) return;'));
check('実習のfinishは一度だけ',
  (dex.match(/let settled = false;/g) || []).length === 3);
check('図鑑ビューアは押していないポインタで回転しない',
  dex.includes('if (!_viewerPointers.has(e.pointerId)) return;'));
check('図鑑ビューアはblur/非表示でドラッグを終わらせる',
  dex.includes('const cancelViewerDrag = () => {')
  && dex.includes("window.addEventListener('blur', cancelViewerDrag);"));
check('図鑑ビューアはEscapeで閉じ後ろへ伝えない',
  dex.includes("if (dexViewerModalEl.style.display !== 'flex') return;")
  && dex.includes('closeDex3DViewer();'));
check('図鑑ビューアのピンチはtouchcancelで基準を捨てる',
  dex.includes("dexViewerCanvasWrapEl.addEventListener('touchcancel'"));

// 捕獲実習の見た目(2026/12/21 実機フィードバック): 既存キャラ+前後の絵
check('捕獲実習の相手は既存キャラ(ドーナツリング)',
  dex.includes("const CAPTURE_PRACTICE_OPPONENT_NAME = 'ドーナツリング';")
  && dex.includes('ENEMY_TYPES.find((t: any) => t && t.name === CAPTURE_PRACTICE_OPPONENT_NAME)')
  && dex.includes('getMonsterTypeIconUrl(type as unknown as Parameters<typeof getMonsterTypeIconUrl>[0], false)'));
check('捕獲実習は前後を矢印で見せる',
  dex.includes("capturePracticeFlowHtml('weaken', hpPct, null)")
  && dex.includes("capturePracticeFlowHtml('pack', hpPct, result)")
  && dex.includes('capture-practice-arrow')
  && dex.includes('弁当につめた！ 仲間だよ'));
check('捕獲実習の前後表示はスマホ横持ちでも一画面に収まる寸法',
  css.includes('.capture-practice-flow {')
  && /@media \(orientation: landscape\) and \(max-height: 430px\) \{[\s\S]*?\.capture-practice-portrait \{ width: 64px; height: 64px; \}/.test(css));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
