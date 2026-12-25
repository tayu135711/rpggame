/*
  周AT(2026/12/25): タイトル・新規開始・主人公選択・島チュートリアルの状態遷移
   ・タイトル遷移(つづきから読み込み中/はじめから確認・見た目選択中)に
     後ろのもう一方を押せない。読み込み失敗でタイトルに留まれば選び直せる
   ・「はじめから」の消える進行は、本体が壊れていても控えから読んで警告する
   ・主人公選択は全経路(従来/3D/モンスター)で初期表示から「選択中」を出す
   ・前の冒険の実習ツアーが「はじめから」/セーブ置き換えへ漏れない
   ・実習完了直後の「船の前で押してみよう」が目的地案内に上書きされない
   ・設定の閉じ経路(Esc・外側タップ含む)でタイトルの出し分けを合わせ直す
   ・漂着演出中は見えない島UI(メニュー・案内・スマホ操作)が押せない
  数値・解放条件・セーブ形式は不変。
*/
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const main = read('js/main.ts');
const appearance = read('js/appearance-chooser.ts');
const islandScene = read('js/island-scene.ts');
const islandStage = read('js/island-stage.ts');
const save = read('js/save.ts');
const gfx = read('js/graphics-settings.ts');

console.log('[タイトル遷移の再入防止]');
check('遷移中判定が両ボタン共通にある',
  main.includes('function titleTransitionBlocked()')
  && main.includes('if (titleTransitionBlocked()) return; // 周AT: 遷移・確認・見た目選択中は受け付けない')
  && main.includes('if (btnTitleContinue.disabled || titleTransitionBlocked()) return;'));
check('はじめから確定は二重実行しない',
  main.includes('if (titleTransitionStarted) return; // 周AT: 二重確定で見た目選択を作り直さない'));
check('つづきから読み込み失敗では選び直せる',
  main.includes('titleTransitionStarted = false; // 周AT: タイトルに留まる場合は選び直せるようにする'));
check('タイトルへ戻ると遷移防止を解く',
  main.includes('titleTransitionStarted = false; // 周AT: タイトルへ戻ったら遷移の再入防止を解く'));
check('後読み待ち中ももう一方を受け付けない',
  /function titleTransitionBlocked\(\)[\s\S]{0,300}fullGameScriptsWaitPending/.test(main)
  && /function titleTransitionBlocked\(\)[\s\S]{0,300}appearance-modal/.test(main));

console.log('[消える進行の警告: 本体破損時は控えから読む]');
{
  // describeCurrentSaveProgress 本体を抜き出して実際に評価する
  const start = main.indexOf('function describeCurrentSaveProgress(): string {');
  const end = main.indexOf('\n}\n', start) + 3;
  const fnSrc = transformSync('main.ts', main.slice(start, end)).code;
  const store = {};
  const ctx = {
    SAVE_KEY: 'kuutabi_save',
    localStorage: { getItem: (k) => (k in store ? store[k] : null) },
    window: { STAGES: [{ no: 5, name: 'テストのしま' }] },
  };
  const describe = new Function('SAVE_KEY', 'localStorage', 'window',
    `${fnSrc}; return describeCurrentSaveProgress;`)(ctx.SAVE_KEY, ctx.localStorage, ctx.window);
  const progressSave = JSON.stringify({
    stages: [{ no: 1, unlocked: true }, { no: 5, unlocked: true }],
    party: [{}, {}], box: [{}],
  });
  store.kuutabi_save = progressSave;
  check('本体が読めれば本体の進行を出す',
    describe().includes('ステージ5') && describe().includes('仲間3人'), describe());
  store.kuutabi_save = '{broken json';
  store.kuutabi_save_backup = progressSave;
  check('本体が壊れていれば控えの進行を警告に出す',
    describe().includes('ステージ5') && describe().includes('仲間3人'), describe());
  delete store.kuutabi_save;
  delete store.kuutabi_save_backup;
  store.kuutabi_save_conflictBackup = progressSave;
  check('もうひとつの続きだけでも進行を警告に出す',
    describe().includes('ステージ5'), describe());
  store.kuutabi_save = '{broken';
  store.kuutabi_save_backup = '{also broken';
  delete store.kuutabi_save_conflictBackup;
  check('全部読めなければ汎用警告用に空文字', describe() === '', describe());
  delete store.kuutabi_save; delete store.kuutabi_save_backup;
  check('セーブ無しは空文字', describe() === '');
}

console.log('[主人公選択の選択中表示]');
check('従来画面も選択中を更新する',
  appearance.includes('if (currentEl) currentEl.textContent = `選択中：${appearancePreviewName(gender, appearance)}`;'));
check('従来画面は初期表示でも選択中を出す',
  appearance.includes('updatePreview(); // 周AT: 初期表示でも選択中・プレビュー名を出す'));
check('3D画面はプレビュー開始を待たず選択中を出す',
  appearance.includes('updatePreview(); // 周AT: プレビュー開始(rAF)を待たず初期の選択中を出す'));
check('モンスター画面はプレビュー開始を待たず選択中を出す',
  appearance.includes('// 周AT: プレビュー開始(rAF)を待たず初期の選択中を出す\n  if (nameEl)'));
check('名前が空では始められない(既存仕様の維持)',
  appearance.includes("showToast('名前を入れてね')")
  && appearance.includes('const name = input.value.trim();'));

console.log('[実習ツアーの漏れ防止と案内]');
check('ツアー状態を捨てる入口がある',
  islandScene.includes('function resetIslandTutorialTour()')
  && islandScene.includes('window.resetIslandTutorialTour = resetIslandTutorialTour;'));
check('はじめからで前のツアーを捨てる',
  main.includes('resetIslandTutorialTour'));
check('セーブ置き換えでも前のツアーを捨てる',
  save.includes('resetIslandTutorialTour'));
check('船のそばでは押し方を出し、離れたら目的地へ戻す',
  islandScene.includes('nearPort && !departedOnce')
  && islandScene.includes('を押してみよう`'));
check('ツアー再開条件は従来どおり(説明済み・未お絵かき・仲間なし)',
  islandScene.includes('if (!storyFlags.seenTakeoIslandTutorial || storyFlags.drawnFirstAlly) return;'));

console.log('[設定を閉じる全経路と漂着演出]');
check('設定の共通閉じ処理でタイトル出し分けを合わせ直す',
  /function gfxCloseSettings\(\)[\s\S]{0,600}refreshTitleSaveButtons/.test(gfx));
check('漂着演出中は島UIを押せなくし、明転で戻す',
  islandStage.includes("el.style.pointerEvents = 'none';")
  && islandStage.includes("el.style.pointerEvents = ''; // 周AT: 明転で操作も戻す"));
check('漂着演出の非表示対象に案内とスマホ操作を含む',
  islandStage.includes("document.getElementById('island-guide-hint')")
  && islandStage.includes("document.getElementById('mobile-controls')")
  && islandStage.includes("document.getElementById('mobile-action')"));
check('漂着終了で向き・姿勢を待機へ戻す(既存)',
  islandStage.includes('islandPlayer.rotation.x = 0;')
  && islandStage.includes('islandPlayer.rotation.z = 0;'));

console.log('[従来画面の実評価: 初期表示で選択中が出る]');
{
  const html = `<!doctype html><html><body>
    <div id="appearance-modal" class="modal-overlay" aria-hidden="true">
      <div id="appearance-kicker"></div>
      <canvas id="appearance-preview-canvas"></canvas>
      <img id="appearance-preview-fallback" hidden>
      <div id="appearance-preview-name"></div>
      <div id="appearance-form-label"></div>
      <div id="appearance-form-options"></div>
      <div id="appearance-name-group"><input id="appearance-name-input" type="text"></div>
      <div id="appearance-gender-label"></div>
      <div id="appearance-gender-options"></div>
      <div id="appearance-style-label"></div>
      <div id="appearance-current-selection">選択中：前の形態</div>
      <div id="appearance-options"></div>
      <button id="btn-appearance-start" type="button">はじめる</button>
    </div></body></html>`;
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://example.invalid/' });
  const win = dom.window;
  win.TRAINER = { gender: 'girl', appearance: 'ribbon', form: 'human', formColor: 0, skin: 'd' };
  win.HERO_FORMS = [{ id: 'human', label: '主人公', implemented: true, unlockTypeName: null }];
  win.sanitizeHeroForm = (f) => f || 'human';
  win.sanitizeHeroFormColor = () => 0;
  win.isHeroFormUnlocked = () => true;
  win.isBlockyHeroEnabled = () => false; // 従来画面へ
  win.getPortraitIconUrl = () => '';
  win.buildTrainerModel = () => null;
  win.showToast = () => {};
  win.CloudSave = { displayName: () => 'たびびと', setDisplayName: () => {} };
  const code = transformSync('appearance-chooser.ts', appearance).code;
  win.eval(code);
  let done = 0;
  win.openAppearanceChooser(() => { done++; });
  const current = win.document.getElementById('appearance-current-selection').textContent;
  check('初期表示で今の選択中が出る(前の形態が残らない)',
    current === '選択中：おんなのこ / パープルリボン', current);
  // 名前が空のままでは始まらない
  win.document.getElementById('btn-appearance-start').click();
  check('名前が空では始まらない', done === 0
    && win.document.getElementById('appearance-modal').classList.contains('show'));
  win.document.getElementById('appearance-name-input').value = '  テスト  ';
  win.document.getElementById('btn-appearance-start').click();
  check('名前を入れれば始まる', done === 1);
  dom.window.close();
}

console.log(`\n周AT: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
