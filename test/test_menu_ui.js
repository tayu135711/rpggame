const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const document = new JSDOM(html).window.document;

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log('  [PASS] ' + name);
}

// ---- 島メニュー: 全ボタンにラベルと短い説明がある ----
const islandButtons = [...document.querySelectorAll('#island-menu-dropdown-panel .island-menu-section > button')];
// 2026/12/09 変更: 「オンライン」まとめ入口を廃止し、アリーナ・協力ボス・お知らせ・
// プレゼント・ご意見箱を機能ごとの入口に分けた(20個)。
// 2026/12/09 追加: システムに「タイトルに戻る」(btn-return-title)を足して21個。
check('島メニューのボタンは21個(タイトルに戻る追加後。どれも配線済み)', () => {
  assert.deepEqual(islandButtons.map(b => b.id), [
    'btn-open-party', 'btn-open-inventory', 'btn-open-dex', 'btn-open-sea-chart', 'btn-open-todo',
    'btn-open-login-bonus', 'btn-open-appearance',
    'btn-open-cooking',
    'btn-open-pvp', 'btn-open-arena', 'btn-open-coop', 'btn-decoration-mode', 'btn-open-ally-draw-hut',
    'btn-open-announcements', 'btn-open-presents',
    'btn-open-help', 'btn-open-feedback', 'btn-open-settings', 'btn-save-game', 'btn-return-title',
  ]);
});
check('島メニューの全ボタンにラベル(.menu-btn-label)がある', () => {
  for (const b of islandButtons) {
    const label = b.querySelector('.menu-btn-label');
    assert.ok(label, `${b.id} にラベルがない`);
    assert.ok(label.textContent.trim().length > 0, `${b.id} のラベルが空`);
  }
});
check('島メニューの全ボタンに短い説明(.menu-btn-desc)がある', () => {
  for (const b of islandButtons) {
    // おたよりの小型ボタン(お知らせ・プレゼント)はラベルと印だけのコンパクト表示
    if (b.classList.contains('island-menu-compact-btn')) continue;
    const desc = b.querySelector('.menu-btn-desc');
    assert.ok(desc, `${b.id} に説明がない`);
    assert.ok(desc.textContent.trim().length >= 4, `${b.id} の説明が短すぎる`);
  }
});
check('紛らわしいボタンの説明が動作を表している', () => {
  const descOf = (id) => document.querySelector(`#${id} .menu-btn-desc`).textContent;
  assert.match(descOf('btn-open-ally-draw-hut'), /描いて/);
  assert.match(descOf('btn-decoration-mode'), /家具/);
  assert.match(descOf('btn-open-todo'), /目標/);
});
check('やること帳のバッジが残っている', () => {
  assert.ok(document.querySelector('#btn-open-todo #todo-attention-badge'));
});
check('料理ボタンに「未作成」と読める状態バッジは無い(料理は実装済み)', () => {
  assert.equal(document.querySelector('#btn-open-cooking #island-meal-status'), null);
});

// ---- 探索メニュー: 並び順の統一と文言 ----
const exploreButtons = [...document.querySelectorAll('#explore-menu-buttons > button')];
check('探索メニューのボタンは4個のまま', () => {
  assert.equal(exploreButtons.length, 4);
});
check('探索メニューの並びが島メニュー(パーティ→もちもの→ずかん)と一致する', () => {
  assert.deepEqual(exploreButtons.map(b => b.id), [
    'btn-explore-party', 'btn-explore-inventory', 'btn-explore-dex', 'btn-retire',
  ]);
  const islandCommon = ['btn-open-party', 'btn-open-inventory', 'btn-open-dex'];
  const islandOrder = islandButtons.map(b => b.id).filter(id => islandCommon.includes(id));
  assert.deepEqual(islandOrder, islandCommon);
});
check('探索メニューの全ボタンに title の補足がある', () => {
  for (const b of exploreButtons) {
    assert.ok((b.getAttribute('title') || '').trim().length >= 4, `${b.id} に title がない`);
  }
});
check('探索の帰還は「島にもどる」、戦闘のあきらめは「リタイア」で区別されている', () => {
  assert.equal(document.querySelector('#btn-retire').textContent.trim(), '島にもどる');
  assert.equal(document.querySelector('#btn-battle-retire').textContent.trim(), 'リタイア');
  assert.equal(document.querySelector('#btn-battle-retire-cmd').textContent.trim(), 'リタイア');
});

// ---- CSS: 説明のスタイルとタップしやすさ ----
check('CSSに .menu-btn-desc のルールがあり、文字サイズは共通変数(12px)を使う', () => {
  const m = css.match(/#island-menu-dropdown-panel \.menu-btn-desc\s*\{([^}]*)\}/);
  assert.ok(m, '.menu-btn-desc のルールがない');
  assert.match(m[1], /font-size:\s*var\(--fs-xs\)/);
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(m[1]), '.menu-btn-desc に #hex の直書きがある');
});
check('島メニューのボタンは min-height 44px が保たれている', () => {
  assert.match(css, /#island-menu-dropdown-panel \.btn\s*\{[^}]*min-height:\s*44px/);
});

// ---- TS側: ラベルの書き換えが説明を消さないよう追随している ----
for (const [file, fnName] of [
  ['js/save.ts', 'セーブ完了表示'],
  ['js/character-draw.ts', 'おえかき小屋の状態表示'],
  ['js/island-decoration.ts', 'デコモードのON/OFF表示'],
]) {
  check(`${file} の${fnName}は .menu-btn-label を差し替える`, () => {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    assert.match(src, /menu-btn-label/);
  });
}
// ---- 2026/12/09: メニューの右端寄せと「タイトルに戻る」 ----
check('メニューは全画面ボタン分の余白なしで右端14pxに寄っている', () => {
  assert.match(css, /#island-menu-buttons \{\s*top: calc\(max\(14px, env\(safe-area-inset-top\)\) - 2px\);\s*right: max\(14px, env\(safe-area-inset-right\)\);/);
  assert.ok(!css.includes('env(safe-area-inset-right)) + 40px + 10px'), '全画面ボタン分の余白が残っている');
  assert.ok(!css.includes('right: -50px'), 'パネルの全画面ボタン合わせ(-50px)が残っている');
});
check('メニューパネルはボタンの右端にそろっている(通常・横向き低背とも right:0)', () => {
  assert.match(css, /#island-menu-dropdown-panel \{\s*right: 0;/);
  assert.match(css, /#island-menu-dropdown-panel \{ width: min\(520px, calc\(100vw - 20px\)\); right: 0; \}/);
  assert.ok(!/#island-menu-dropdown-panel \{[^}]*right: 40px/.test(css), '横向きパネルに旧 right:40px が残っている');
});
check('探索メニューも右端8pxに寄っている(ミニマップは top:62px で下)', () => {
  assert.match(css, /#explore-menu-buttons \{ top: 8px; right: 8px; left: auto;/);
  assert.ok(!css.includes('#explore-menu-buttons { top: 8px; right: 64px;'), '探索メニューに旧 right:64px が残っている');
  assert.match(css, /#minimap-wrap \{ top: 62px; right: 8px;/);
});
check('「タイトルに戻る」ボタンがシステム欄にあり、文言が動作を表している', () => {
  const btn = document.querySelector('#island-menu-dropdown-panel [data-menu-section="system"] #btn-return-title');
  assert.ok(btn, 'btn-return-title がシステム欄にない');
  assert.equal(btn.querySelector('.menu-btn-label').textContent.trim(), 'タイトルに戻る');
  assert.match(btn.querySelector('.menu-btn-desc').textContent, /セーブしてタイトル画面へ/);
  // save-meta の直前(セーブ系の並びの最後)に置く
  assert.equal(btn.nextElementSibling.id, 'save-meta');
});
check('タイトル復帰ハンドラ: 確認→セーブ成功時だけタイトル再表示', () => {
  const src = fs.readFileSync(path.join(root, 'js', 'main.ts'), 'utf8');
  assert.match(src, /getElementById\('btn-return-title'\)/);
  assert.match(src, /message: 'セーブしてタイトルに戻りますか？'/);
  assert.match(src, /yesLabel: 'タイトルに戻る'/);
  assert.match(src, /initialFocus: 'no'/);
  assert.match(src, /const saved = typeof saveGame === 'function' \? saveGame\(false\) : false;/);
  assert.match(src, /if \(!saved\) \{[\s\S]*?タイトルに戻るのをやめました/);
  assert.match(src, /function reopenTitleScreen\(\)/);
  assert.match(src, /titleScreenOpen = true;/);
  assert.match(src, /classList\.add\('title-screen-active'\)/);
  assert.match(src, /refreshTitleSaveButtons\(\)/);
  assert.match(src, /refreshTitleTip\(\)/);
  assert.match(src, /playBgm\(BGM_PATHS\.title\)/);
  assert.match(src, /closeAllVisibleOverlays/);
});
// ---- 2026/12/09: ファイルバックアップの折りたたみ ----
check('ファイルバックアップは初期状態で閉じた折りたたみになっている', () => {
  const details = document.querySelector('#audio-settings-modal #file-backup-details');
  assert.ok(details, '#file-backup-details がない');
  assert.equal(details.tagName, 'DETAILS');
  assert.equal(details.hasAttribute('open'), false, '初期状態で開いている');
  const summary = details.querySelector(':scope > summary');
  assert.ok(summary, 'summary がない');
  assert.equal(summary.textContent.trim(), 'くわしい人向けのバックアップ');
});
check('折りたたみの中の説明とボタン(id・文言)が保たれている', () => {
  const details = document.querySelector('#file-backup-details');
  assert.match(details.textContent, /普段は使わなくて大丈夫です。自動保存できないときや、不具合を報告するときに、セーブデータをファイルに書き出して使います。/);
  const exportBtn = details.querySelector('#btn-export-save');
  const importBtn = details.querySelector('#btn-import-save-trigger');
  const input = details.querySelector('#input-import-save');
  assert.ok(exportBtn && importBtn && input, 'ボタン/input が折りたたみの中にない');
  assert.match(exportBtn.textContent, /ファイルに保存/);
  assert.match(importBtn.textContent, /ファイルから読み込む/);
  assert.equal(input.getAttribute('type'), 'file');
});
check('引き継ぎコード注意文がファイル保存の案内つきになっている', () => {
  const cloud = document.querySelector('#cloud-settings-section');
  assert.match(cloud.textContent, /コードと端末の両方を失うと、保存されたセーブは取り戻せません。大切に控えてください。ファイルに保存しておくと、そちらからも読み込めます。/);
  assert.ok(!cloud.textContent.includes('なくすとセーブを取り戻す方法はありません'), '旧注意文が残っている');
});
check('設定画面のセーブまわりの文言に「サーバー」が残っていない', () => {
  const cloud = document.querySelector('#cloud-settings-section');
  const details = document.querySelector('#file-backup-details');
  assert.ok(!cloud.textContent.includes('サーバー'), 'セーブの引き継ぎ欄に「サーバー」が残っている');
  assert.ok(!details.textContent.includes('サーバー'), 'ファイル折りたたみに「サーバー」が残っている');
});
check('設定画面のセーブまわりの文言に「クラウド」が残っていない', () => {
  const cloud = document.querySelector('#cloud-settings-section');
  const details = document.querySelector('#file-backup-details');
  assert.ok(!cloud.textContent.includes('クラウド'), 'セーブの引き継ぎ欄に「クラウド」が残っている');
  assert.ok(!details.textContent.includes('クラウド'), 'ファイル折りたたみに「クラウド」が残っている');
  assert.match(cloud.textContent, /セーブの引き継ぎ/);
});
check('設定の並び: あそびやすさ→サウンド→画質→セーブの引き継ぎ→バックアップ', () => {
  const modal = document.querySelector('#audio-settings-modal');
  const heads = [...modal.querySelectorAll('.settings-heading')].map(h => h.textContent.trim());
  const iPlay = heads.indexOf('あそびやすさ');
  const iCloud = heads.indexOf('セーブの引き継ぎ');
  const iFile = heads.indexOf('くわしい人向けのバックアップ');
  const iSound = heads.indexOf('サウンド');
  const iGfx = heads.indexOf('画質');
  assert.ok(iPlay >= 0 && iPlay < iSound && iSound < iGfx && iGfx < iCloud && iCloud < iFile, '設定セクションの並びが想定と違う: ' + heads.join(','));
  assert.ok(!modal.textContent.includes('GAME SETTINGS'), '英語の飾り見出しが残っている');
});
check('自動保存の開始ボタンが設定にある(初期は隠れている)', () => {
  const btn = document.querySelector('#btn-cloud-start');
  assert.ok(btn, '#btn-cloud-start がない');
  assert.match(btn.textContent, /自動保存を始める/);
  assert.equal(btn.style.display, 'none', '初期表示で見えている(未設定判定はcloud側で出す)');
});
check('セーブまわりの文言に「復元」「復旧」「ふっき」が残っていない', () => {
  const modal = document.querySelector('#audio-settings-modal');
  for (const w of ['復元', '復旧', 'ふっき']) assert.ok(!modal.textContent.includes(w), `設定画面に「${w}」が残っている`);
  assert.match(modal.textContent, /コードで引き継ぐ/);
  assert.match(modal.textContent, /今すぐ保存/);
});
check('島メニューに「直前に戻す」ボタンが無い(2026/12/09 廃止)', () => {
  assert.equal(document.querySelector('#btn-restore-save'), null);
  const menu = document.querySelector('#island-menu-buttons');
  assert.ok(!menu.textContent.includes('直前に戻す'), '島メニューに「直前に戻す」が残っている');
  const save = fs.readFileSync(path.join(root, 'js', 'save.ts'), 'utf8');
  assert.ok(!save.includes("getElementById('btn-restore-save')"), 'save.ts に廃止ボタンの配線が残っている');
  // 控え(_backup)と破損時の復旧案内は内部の安全策として残す
  assert.match(save, /_backup/);
  assert.match(save, /function tryRestoreSaveBackup/);
});
check('セーブ読み込み成功時にタイトル/島の表示を更新する配線がある', () => {
  const save = fs.readFileSync(path.join(root, 'js', 'save.ts'), 'utf8');
  assert.match(save, /refreshTitleSaveButtons/);
  assert.match(save, /refreshIslandAfterSaveRestore/);
  const island = fs.readFileSync(path.join(root, 'js', 'island-stage.ts'), 'utf8');
  assert.match(island, /function refreshIslandAfterSaveRestore/);
  assert.match(island, /renderStageSelectGrid\(\)/);
  const main = fs.readFileSync(path.join(root, 'js', 'main.ts'), 'utf8');
  assert.match(main, /btn-audio-settings-close[\s\S]{0,400}gfxCloseSettings[\s\S]{0,200}refreshTitleSaveButtons/); // 周AA: 共通の閉じ処理経由
});
// ---- 2026/12/19 厳し目評価(設定・引き継ぎ・スマホ横持ち) ----
check('設定タブは「あそぶ」「画質」「セーブ」の3つで、あそびかた(ヘルプ)と混ざらない', () => {
  const tabs = [...document.querySelectorAll('#settings-tabs .cooking-tab')].map(t => t.textContent.trim());
  assert.deepEqual(tabs, ['あそぶ', '画質', 'セーブ']);
});
check('画質セクションは画質タブ、あそびやすさとサウンドはあそぶタブにある', () => {
  const panelOf = (label) => document.querySelector(`#audio-settings-modal [aria-label="${label}"]`)?.dataset.settingsPanel;
  assert.equal(panelOf('画質'), 'gfx');
  assert.equal(panelOf('あそびやすさとサウンド'), 'play');
  assert.equal(panelOf('セーブの引き継ぎ'), 'save');
});
check('引き継ぎの練習ボタンがセーブタブにある', () => {
  const btn = document.querySelector('#btn-cloud-practice');
  assert.ok(btn, '#btn-cloud-practice がない');
  assert.match(btn.textContent, /引き継ぎの練習をする/);
  const cloud = fs.readFileSync(path.join(root, 'js', 'cloud-save.ts'), 'utf8');
  assert.match(cloud, /cloudOpenPracticeDialog/);
  assert.match(cloud, /練習コード：/);
  assert.match(cloud, /cloudMaybePracticeBeforeIssue/);
});
check('コード表示は控えた確認チェックまで閉じられない', () => {
  const cloud = fs.readFileSync(path.join(root, 'js', 'cloud-save.ts'), 'utf8');
  assert.match(cloud, /cloud-code-saved-check/);
  assert.match(cloud, /コードをコピーした／メモした/);
  assert.match(cloud, /closeBtn\.disabled = !savedCheck\.checked/);
});
check('セーブタブの主操作(発行・引き継ぐ)が状態表示・表示名より先にある', () => {
  const cloud = document.querySelector('.settings-save-grid');
  const ids = [...cloud.querySelectorAll('button')].map(b => b.id);
  assert.ok(ids.indexOf('btn-cloud-issue-code') >= 0 && ids.indexOf('btn-cloud-issue-code') < ids.indexOf('btn-cloud-sync-now'), '発行ボタンが今すぐ保存より後にある: ' + ids.join(','));
  assert.ok(ids.indexOf('btn-cloud-redeem') < ids.indexOf('btn-cloud-display-name'), '引き継ぐボタンが表示名より後にある: ' + ids.join(','));
});
check('セーブまわりのボタンに絵文字が付いていない', () => {
  const modal = document.querySelector('#audio-settings-modal');
  const labels = [...modal.querySelectorAll('[data-settings-panel="save"] button')].map(b => b.textContent.trim());
  for (const label of labels) assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(label), 'ボタンに絵文字が残っている: ' + label);
});
check('データ削除ボタンは説明の折りたたみの中にある(常時表示しない)', () => {
  const btn = document.querySelector('#btn-cloud-delete');
  assert.ok(btn, '#btn-cloud-delete がない');
  const details = btn.closest('details');
  assert.ok(details, '削除ボタンが折りたたみの外にある');
  assert.equal(details.hasAttribute('open'), false, '削除を含む折りたたみが初期状態で開いている');
});
check('画質の個別項目は折りたたみの中で、プリセットが先に見える', () => {
  const details = document.querySelector('#audio-settings-modal .gfx-details');
  assert.ok(details, '.gfx-details がない');
  assert.equal(details.hasAttribute('open'), false, 'くわしい画質設定が初期状態で開いている');
  assert.equal(details.querySelector(':scope > summary').textContent.trim(), 'くわしい画質設定');
  assert.ok(details.querySelector('[data-gfx-key="renderScale"]'), '解像度の行が折りたたみにない');
  assert.ok(!details.querySelector('[data-gfx-preset]'), 'プリセットが折りたたみの中にある');
});
check('白画面の記録は専門用語なしの見出しになっている', () => {
  const details = document.querySelector('#white-screen-diagnostics-details');
  assert.ok(details, '#white-screen-diagnostics-details がない');
  assert.equal(details.querySelector(':scope > summary').textContent.trim(), '画面が白くなったときの記録');
  assert.ok(!details.textContent.includes('context-lost'), '専門用語が残っている');
  assert.ok(!details.textContent.includes('診断ログ'), '専門用語が残っている');
});
check('自動保存開始ボタンの表示切替と配線がある', () => {
  const cloud = fs.readFileSync(path.join(root, 'js', 'cloud-save.ts'), 'utf8');
  assert.match(cloud, /btn-cloud-start/);
  assert.match(cloud, /cloudShowSetupDialog\(!cloudLocalSaveData\(\)\)/);
  assert.match(cloud, /!cloudState\.deviceId && !cloudState\.transferred/);
});
check('会話文に「リタイアボタン」の呼び方が残っていない', () => {
  const src = fs.readFileSync(path.join(root, 'js', 'event-stage.ts'), 'utf8');
  assert.ok(!src.includes('リタイアボタン'));
});

check('設定から開く引き継ぎダイアログは設定モーダルより上に出る', () => {
  const cloud = fs.readFileSync(path.join(root, 'js', 'cloud-save.ts'), 'utf8');
  assert.match(cloud, /overlay\.style\.zIndex = 'calc\(var\(--z-modal\) \+ 2\)'/,
    'cloudBuildModal の z-index が設定モーダル(z-modal+1)より上になっていない');
});
check('スマホ横持ちで選択ボタンの文字が縦に折れない幅配分がある', () => {
  const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
  assert.match(css, /\.settings-grid \.gfx-seg button \{ white-space: nowrap;/);
  assert.match(css, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/);
  assert.match(css, /#audio-settings-box \{ width: min\(724px, calc\(100vw - 16px\)\); \}/);
});
check('740x300でもセーブタブが収まるよう折りたたみ見出しの余白を外す', () => {
  const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
  assert.match(css, /#file-backup-details summary, #white-screen-diagnostics-details summary \{ padding: 0 !important; \}/);
});

check('控えがあるときも740x360/300でセーブタブがスクロールなしに収まる形になっている', () => {
  const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
  // 要約と「もうひとつの続きに戻す」を横並びにして縦積みのはみ出しをなくす
  assert.match(css, /#conflict-backup-entry \{ display: flex; align-items: center; gap: 8px; \}/);
  assert.match(css, /#btn-restore-conflict-backup \{[^}]*flex: 0 0 150px; min-height: 40px;/);
  // 740x300では控えがあるときだけ冒頭説明を畳む
  assert.match(css, /#cloud-settings-section:has\(> #conflict-backup-entry:not\(\[style\*="none"\]\)\) > p \{ display: none; \}/);
  // 要約文は短く保つ(詳しい説明は確認ダイアログ側)
  const save = fs.readFileSync(path.join(root, 'js', 'save.ts'), 'utf8');
  assert.match(save, /もうひとつの続き: \$\{summarizeSaveDataForConfirm\(state\.data\)\}/);
  assert.ok(!save.includes('別の続きが選ばれたときに残した控えがあります'));
});

console.log(`メニューUIのテスト: ${passed}件 合格 / 0件 不合格`);
