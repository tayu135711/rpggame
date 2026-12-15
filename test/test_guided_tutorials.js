const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { transformSync } = require('rolldown/experimental');

const repoRoot = path.join(__dirname, '..');
const htmlContent = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');

// src/main.ts から legacyScripts の一覧を抽出 (コメントを除去)
const mainTs = fs.readFileSync(path.join(repoRoot, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
if (!scriptListMatch) {
  console.error('legacyScripts not found in src/main.ts');
  process.exit(1);
}

const cleanedListStr = scriptListMatch[1].replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const legacyScripts = cleanedListStr
  .split(',')
  .map(s => s.trim().replace(/['"]/g, ''))
  .filter(Boolean);

console.log(`[guided-tutorials] ${legacyScripts.length}本のスクリプトを読み込んで、体験型ガイド(ボックス・学びの回廊)を確認します...\n`);

const dom = new JSDOM(htmlContent, {
  url: 'http://localhost:5173/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});

const { window } = dom;

// ブラウザ環境モック
window.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16); // 2026/12/16 追随: rAFは時刻引数を渡す
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.performance = performance;

// matchMedia モック
window.matchMedia = (query) => ({
  matches: false,
  media: query,
  onchange: null,
  addListener: () => {},
  removeListener: () => {},
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => false,
});

// AudioContext & HTMLMediaElement モック
const mockAudioParam = {
  value: 1,
  setValueAtTime: () => {},
  linearRampToValueAtTime: () => {},
  exponentialRampToValueAtTime: () => {},
};

window.AudioContext = class {
  createGain() { return { gain: mockAudioParam, connect: () => {} }; }
  createOscillator() { return { start: () => {}, stop: () => {}, connect: () => {}, frequency: mockAudioParam }; }
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: () => {} }; }
};
window.webkitAudioContext = window.AudioContext;

window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => {};
window.HTMLMediaElement.prototype.load = () => {};

// Image モック
window.Image = class {
  constructor() {
    this.src = '';
    setTimeout(() => { if (this.onload) this.onload(); }, 1);
  }
};

// Canvas 2D コンテキストの安全なスタブ
const originalGetContext = window.HTMLCanvasElement.prototype.getContext;
window.HTMLCanvasElement.prototype.getContext = function (type, ...args) {
  if (type === '2d') {
    return new Proxy({
      fillRect: () => {},
      clearRect: () => {},
      strokeRect: () => {},
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      putImageData: () => {},
      createImageData: () => [],
      setTransform: () => {},
      drawImage: () => {},
      save: () => {},
      fillText: () => {},
      restore: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      closePath: () => {},
      stroke: () => {},
      fill: () => {},
      arc: () => {},
      measureText: () => ({ width: 10 }),
      transform: () => {},
      rect: () => {},
      clip: () => {},
    }, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => ({ addColorStop: () => {} }) : undefined)), set: (t, k, v) => { t[k] = v; return true; } });
  }
  return null;
};

let loadedCount = 0;
let errors = [];

// jsdom内のエラーを捕捉
window.addEventListener('error', (event) => {
  errors.push({ script: 'window.onerror', error: event.error || event.message });
  console.error(`  [WINDOW ERROR] ${event.message}`);
});

for (const relPath of legacyScripts) {
  const fullPath = path.join(repoRoot, relPath);
  if (!fs.existsSync(fullPath)) {
    errors.push({ script: relPath, error: 'File does not exist' });
    console.error(`  [MISSING] ${relPath}`);
    continue;
  }

  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) {
    try {
      jsCode = transformSync(fullPath, rawCode).code;
    } catch (e) {
      errors.push({ script: relPath, error: `Transpile error: ${e.message}` });
      console.error(`  [TRANSPILE FAIL] ${relPath}: ${e.message}`);
      continue;
    }
  }

  try {
    const scriptEl = window.document.createElement('script');
    scriptEl.textContent = jsCode;
    window.document.head.appendChild(scriptEl);

    // Three.js 読み込み直後に WebGLRenderer を安全なモックに差し替える
    if (relPath.includes('three.min.js') && window.THREE) {
      window.THREE.WebGLRenderer = function(opts) {
        return {
          domElement: (opts && opts.canvas) || window.document.createElement('canvas'),
          setSize: () => {},
          setPixelRatio: () => {},
          getPixelRatio: () => 1,
          setClearColor: () => {},
          getClearColor: () => new window.THREE.Color(0),
          getClearAlpha: () => 1,
          render: () => {},
          dispose: () => {},
          shadowMap: { enabled: false },
          outputEncoding: 3001,
          capabilities: { isWebGL2: false },
          getSize: (target) => {
            if (target) { target.x = 800; target.y = 600; return target; }
            return { width: 800, height: 600 };
          },
          getDrawingBufferSize: (target) => {
            if (target) { target.x = 800; target.y = 600; return target; }
            return { width: 800, height: 600 };
          },
          setRenderTarget: () => {},
          getRenderTarget: () => null,
          clear: () => {},
          getContext: () => ({}),
        };
      };
    }

    loadedCount++;
  } catch (err) {
    errors.push({ script: relPath, error: err });
    console.error(`  [RUNTIME ERROR] ${relPath}`);
    console.error(`    ${err.stack || err.message}`);
  }
}



/* =========================================================
   体験型ガイド(ボックス/学びの回廊)の動作テスト (2026/10/07 追加)
   jsdomには画面の広さ(レイアウト)が無いので、見えている/大きさがある、は差し替えで再現する。
   指の描画(updateTakeoTutorialCursor)は呼び出しの記録だけ取り、中身は test_tutorial_cursor.js が見ている。
========================================================= */
let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${extra !== undefined ? ' => ' + extra : ''}`); }
}
const ev = (code) => window.eval(code);
const doc = window.document;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  ev('window.startOpeningSequence = function () {};');
  if (errors.length) { console.log('スクリプト読み込みエラーあり'); process.exit(1); }
  try {
    // ---- 共通の差し替え: 画面に出ている要素は「大きさがある・親がある」ことにする ----
    Object.defineProperty(window.HTMLElement.prototype, 'offsetParent', { configurable: true, get() { return this.isConnected ? doc.body : null; } });
    window.HTMLElement.prototype.getBoundingClientRect = function () { return { left: 10, top: 10, width: 100, height: 30, right: 110, bottom: 40 }; };
    window.HTMLElement.prototype.scrollIntoView = function () {};
    window.innerWidth = 360; window.innerHeight = 700;

    // 効果音は、テスト用の簡易な音の部品では鳴らせないので、何もしない関数に差し替える
    ev('Object.keys(SFX).forEach(k => { if (typeof SFX[k] === "function") SFX[k] = function () {}; });');

    // 指の呼び出しを記録する
    ev('window.__cur = []; window.__hide = 0; window.updateTakeoTutorialCursor = function (l) { window.__cur.push(l); }; window.hideTakeoTutorialCursor = function () { window.__hide++; };');
    const cur = () => ev('window.__cur');
    const last = () => { const c = cur(); return c[c.length - 1]; };
    const reset = () => ev('window.__cur.length = 0; window.__hide = 0;');
    ev('window.showToast = window.showToast || function () {}; window.__toasts = []; (function () { const o = window.showToast; window.showToast = function (m) { window.__toasts.push(m); }; showToast = window.showToast; })();');

    /* ============ 学びの回廊 ============ */
    console.log('\n--- 学びの回廊 ---');
    ev('storyFlags = {}; window.storyFlags = storyFlags;');
    reset();
    window.corridorGuideShow('enter');
    check('入場の確認: 「はい」ボタンを、押す場面で指す(1/3)', last() && last().tutorialTarget === '#btn-generic-confirm-yes' && last().tutorialCursorLabel === 'はい' && last().tutorialMode === 'press' && last().tutorialProgress === '1/3', JSON.stringify(last()));
    check('指す先(#btn-generic-confirm-yes)が、実際にindex.htmlにある', !!doc.getElementById('btn-generic-confirm-yes'));

    // クイズ画面の1問目
    ev('initShrineQuizzes(1);');
    check('クイズが3問そろっている', ev('shrineQuizzes.length') === 3, ev('shrineQuizzes.length'));
    reset(); ev('window.__toasts.length = 0;');
    ev('openShrineQuiz(0);');
    check('1問目: 「こたえ」の並びを指す(2/3)', last() && last().tutorialTarget === '#shrine-quiz-options' && last().tutorialCursorLabel === 'こたえ' && last().tutorialProgress === '2/3', JSON.stringify(last()));
    check('1問目: 報酬(コイン)の一言が出る', ev('window.__toasts.join("|")').includes('コイン'), ev('window.__toasts.join("|")'));
    check('指す先(#shrine-quiz-options)が、画面に出ている', doc.getElementById('shrine-quiz-modal').style.display === 'flex' && !!doc.querySelector('#shrine-quiz-options .quiz-option-btn'));
    doc.querySelector('#shrine-quiz-options .quiz-option-btn').click();
    check('こたえを押すと、「つぎへ」を指す(3/3)', last() && last().tutorialTarget === '#btn-shrine-quiz-next' && last().tutorialCursorLabel === 'つぎへ' && last().tutorialProgress === '3/3', JSON.stringify(last()));
    check('「つぎへ」を押す前は、まだ記録しない', ev('!storyFlags.seenCorridorTutorial'));
    const hideBefore = ev('window.__hide');
    doc.getElementById('btn-shrine-quiz-next').click();
    check('「つぎへ」を押すと、指が消える', ev('window.__hide') > hideBefore);
    check('「つぎへ」を押すと、見たことが記録される(seenCorridorTutorial)', ev('storyFlags.seenCorridorTutorial') === true);

    // 2問目以降・記録済みでは出ない
    reset();
    ev('openShrineQuiz(1);');
    check('2問目は指を出さない', cur().length === 0, JSON.stringify(cur()));
    doc.querySelector('#shrine-quiz-options .quiz-option-btn').click();
    check('2問目でこたえても指を出さない', cur().length === 0, JSON.stringify(cur()));
    doc.getElementById('btn-shrine-quiz-next').click();
    ev('initShrineQuizzes(1);'); reset();
    ev('openShrineQuiz(0);');
    check('記録済みなら、次に回廊に入っても1問目で指を出さない', cur().length === 0, JSON.stringify(cur()));
    window.corridorGuideShow('enter');
    check('記録済みなら、入場の確認でも指を出さない', cur().length === 0);
    ev('document.getElementById("shrine-quiz-modal").style.display = "none"; dialogueOpen = false; window.dialogueOpen = false;');

    // 「いいえ」: 記録しない(次はもう一度出る)
    ev('storyFlags = {}; window.storyFlags = storyFlags;'); reset();
    ev('showCorridorGateConfirm({ stageNo: 1, promptOpen: false, promptAnswered: false });');
    check('入場の確認が開くと、「はい」に指が出る', last() && last().tutorialTarget === '#btn-generic-confirm-yes', JSON.stringify(last()));
    const h2 = ev('window.__hide');
    doc.getElementById('btn-generic-confirm-no').click();
    check('「いいえ」を押すと、指が消える', ev('window.__hide') > h2);
    check('「いいえ」では記録しない(次に入るとき、もう一度案内する)', ev('!storyFlags.seenCorridorTutorial'));
    reset();
    ev('showCorridorGateConfirm({ stageNo: 1, promptOpen: false, promptAnswered: false });');
    check('もう一度確認が開くと、また指が出る', cur().length === 1);
    const h3 = ev('window.__hide');
    doc.getElementById('btn-generic-confirm-no').click();

    /* ============ ボックス(冷蔵庫) ============ */
    console.log('\n--- ボックス(冷蔵庫) ---');
    // 画面の部品の描画は重い(3Dアイコン)ので、アイコンだけ差し替える
    ev('getFighterIconUrl = function () { return ""; }; window.getFighterIconUrl = getFighterIconUrl;');
    ev(`
      window.__mk = (name) => ({ name, level: 3, exp: 0, hp: 20, maxHp: 20, atk: 5, mp: 10, maxMp: 10, element: 'nature',
        rarity: 2, isTrainer: false, equips: { 頭: null, 服: null, 足: null }, typeRef: { name }, freshness: 100 });
    `);
    const partyModal = doc.getElementById('party-modal');
    const sendBtn = () => doc.querySelector('#party-roster [data-box-guide="send"]');
    // 2026/12/03(dv): getBoxGuideState は削除済み。内部の変数を直接読む
    const state = () => ({ active: ev('boxGuideActive'), sentOnce: ev('boxGuideSentOnce') });
    const tick = () => ev('window.boxGuideTick()');
    const resetBoxWorld = () => {
      ev('party.length = 0; box.length = 0; partyModal.style.display = "none";');
      ev('islandOverlayOpen = true; dialogueOpen = false; window.dialogueOpen = false; window.confirmDialogOpen = false;');
      ev('document.getElementById("island-menu-dropdown-panel").classList.remove("open");');
      ev('storyFlags = {}; window.storyFlags = storyFlags; openedChestIds.clear();');
    };

    // 1) 始まらない条件
    resetBoxWorld(); ev('party.push(__mk("ことり"));'); reset();
    tick();
    check('村のチュートリアル前(tutorial:village1:doneが無い)は始まらない', !state().active && cur().length === 0);
    ev('openedChestIds.add("tutorial:village1:done");');
    ev('party.length = 0;'); tick();
    check('仲間が1体もいないときは始まらない', !state().active);
    ev('party.push(__mk("ことり")); islandOverlayOpen = false;'); tick();
    check('島の画面でないときは始まらない', !state().active);
    ev('islandOverlayOpen = true; window.dialogueOpen = true;'); tick();
    check('会話中は始まらない(他の案内を邪魔しない)', !state().active);
    ev('window.dialogueOpen = false; window.confirmDialogOpen = true;'); tick();
    check('確認ダイアログが開いている間は始まらない', !state().active);
    ev('window.confirmDialogOpen = false; storyFlags.seenBoxTutorial = true;'); tick();
    check('見終わっていれば始まらない', !state().active);

    // 2) 自分でボックスを使っている人には出さない
    resetBoxWorld(); ev('openedChestIds.add("tutorial:village1:done"); party.push(__mk("ことり")); box.push(__mk("もちこ"));'); reset();
    tick();
    check('すでにボックスに仲間がいる人には出さない', !state().active && cur().length === 0);
    check('その場合は見たことにして、二度と出さない', ev('storyFlags.seenBoxTutorial') === true);

    // 3) 通しの流れ
    resetBoxWorld(); ev('openedChestIds.add("tutorial:village1:done"); party.push(__mk("ことり"));'); reset();
    tick();
    check('条件がそろうと始まり、まず「メニュー」を指す(1/5)', state().active && last() && last().tutorialTarget === '#btn-island-menu-toggle' && last().tutorialCursorLabel === 'メニュー' && last().tutorialProgress === '1/5', JSON.stringify(last()));
    const nBefore = cur().length; tick(); tick();
    check('同じ場所を指している間は、描き直さない(チラつき防止)', cur().length === nBefore, `${nBefore} -> ${cur().length}`);

    ev('document.getElementById("island-menu-dropdown-panel").classList.add("open");'); tick();
    check('メニューが開くと「パーティ」を指す(2/5)', last().tutorialTarget === '#btn-open-party' && last().tutorialProgress === '2/5', JSON.stringify(last()));

    // 本物のボタンを押して、パーティ画面を開く
    doc.getElementById('btn-open-party').click();
    check('パーティ画面が開く(本物のボタン)', partyModal.style.display === 'flex');
    // 2026/11/17: パーティ画面は詳細パネルを閉じて始まるので、まず仲間のカードを指す
    tick();
    check('パーティ画面では、まず仲間のカードを指す(3/5)', last().tutorialTarget === '#party-roster [data-box-guide="pick"]' && last().tutorialProgress === '3/5', JSON.stringify(last()));
    const pickCard = doc.querySelector('#party-roster [data-box-guide="pick"]');
    check('仲間のカードが1枚だけ目印つきで出ている', !!pickCard && doc.querySelectorAll('#party-roster [data-box-guide="pick"]').length === 1);
    if (pickCard) pickCard.click();
    check('カードを選ぶと「ボックスへ」ボタンが出ている', !!sendBtn());
    tick();
    check('パーティ画面では「ボックスへ」を指す(3/5)', last().tutorialTarget === '#party-roster [data-box-guide="send"]' && last().tutorialCursorLabel === 'ボックスへ' && last().tutorialProgress === '3/5', JSON.stringify(last()));

    // 預ける
    sendBtn().click();
    check('「ボックスへ」で、仲間がボックスに移った', ev('box.length') === 1 && ev('party.length') === 0);
    tick();
    check('預けたあと、「ボックス」ボタンを指す(4/5)', state().sentOnce && last().tutorialTarget === '#btn-open-box' && last().tutorialCursorLabel === 'ボックス' && last().tutorialProgress === '4/5', JSON.stringify(last()));

    // ボックスを開く
    reset(); ev('window.__toasts.length = 0;');
    doc.getElementById('btn-open-box').click();
    check('ボックス画面が開く(本物のボタン)', !!doc.querySelector('#party-roster .denpa-roster-view.denpa-tab-box'));
    tick();
    check('ボックス画面では、カードの「パーティへ」を指す(5/5)', last().tutorialTarget === '#party-roster [data-box-guide="call"]' && last().tutorialCursorLabel === 'パーティへ' && last().tutorialProgress === '5/5', JSON.stringify(last()));
    check('ボックス画面を開いたとき、冷蔵庫の一言が出る', ev('window.__toasts.join("|")').includes('れいぞうこ'), ev('window.__toasts.join("|")'));
    const t1 = ev('window.__toasts.length'); tick(); tick();
    check('冷蔵庫の一言は一度だけ', ev('window.__toasts.length') === t1);

    // 呼び戻して完了
    ev('window.__toasts.length = 0;');
    doc.querySelector('#party-roster [data-box-guide="call"]').click();
    check('「パーティへ」で、仲間がパーティに戻った', ev('box.length') === 0 && ev('party.length') === 1);
    const hh = ev('window.__hide'); tick();
    check('呼び戻すと完了: 見たことが記録される(seenBoxTutorial)', ev('storyFlags.seenBoxTutorial') === true);
    check('完了で指が消える', ev('window.__hide') > hh);
    check('完了の一言が出る', ev('window.__toasts.join("|")').includes('れいぞうこ'), ev('window.__toasts.join("|")'));
    check('完了後は、ガイドが止まる', !state().active);
    reset(); tick(); tick();
    check('完了後は、もう二度と指を出さない', cur().length === 0);

    // 4) 途中の寄り道に強い
    //   4a) 預けないままボックス画面を開いた → パーティ画面へ戻す案内
    resetBoxWorld(); ev('openedChestIds.add("tutorial:village1:done"); party.push(__mk("ことり"));'); reset();
    tick();
    ev('partyModal.style.display = "flex"; renderBoxRoster();'); tick();
    check('預ける前にボックス画面を開いたら、「パーティへ」(戻るタブ)を指す', last().tutorialTarget === '#party-roster .denpa-roster-tab[data-tab="party"]' && last().tutorialCursorLabel === 'パーティへ', JSON.stringify(last()));
    //   4b) 預けたあとパーティ画面を閉じる → 次に島を開いたとき続きから(メニューを指す・進み具合は出さない)
    ev('renderPartyRoster({ locked: false });'); tick();
    doc.querySelector('#party-roster [data-box-guide="pick"]').click(); // 詳細パネルは閉じて始まるので、先にカードを選ぶ
    sendBtn().click(); tick();
    ev('partyModal.style.display = "none";'); tick();
    check('預けたあとに画面を閉じたら、メニューを指す(続きから)', state().active && state().sentOnce && last().tutorialTarget === '#btn-island-menu-toggle' && last().tutorialProgress === '', JSON.stringify(last()));
    //   4c) 島から出ている間は指を出さない
    reset(); ev('islandOverlayOpen = false;'); tick();
    check('島を出ている間は、指を出さず・触らない', cur().length === 0);
    ev('islandOverlayOpen = true;'); tick();
    check('島に戻ると、続きから指が出る', last() && last().tutorialTarget === '#btn-island-menu-toggle', JSON.stringify(last()));
    //   4d) 別のウィンドウ(ずかん等)が上にかぶさっている間は指さない
    reset(); ev('window.__top = null;');
    const origEFP = doc.elementFromPoint;
    doc.elementFromPoint = () => doc.body; // 指す先ではなく、body(=何か別のものがかぶさっている)を返す
    window.document.elementFromPoint = doc.elementFromPoint;
    ev('window.__cur.length = 0;'); 
    ev('document.getElementById("island-menu-dropdown-panel").classList.add("open");'); // 違う場所を指す状態にして、描き直しを起こす
    tick();
    check('指す先が別のウィンドウに隠れているときは、指を出さない', cur().length === 0, JSON.stringify(cur()));
    doc.elementFromPoint = () => doc.getElementById('btn-open-party');
    tick();
    check('隠れなくなったら指を出す', last() && last().tutorialTarget === '#btn-open-party', JSON.stringify(last()));
    doc.elementFromPoint = origEFP; delete window.document.elementFromPoint;
    // 後始末
    ev('document.getElementById("island-menu-dropdown-panel").classList.remove("open"); box.length = 0; party.length = 0;');

    /* ============ 村の会話 ============ */
    console.log('\n--- 村の会話 ---');
    const grannyText = ev('VILLAGE_STORY[1].granny.join("\\n")');
    check('おばあさんが「島に戻ったらパーティから実際に預けてみて」と誘う', grannyText.includes('島に戻ったら') && grannyText.includes('パーティ'), grannyText);
    check('セリフ表は、ステージ1の「ボックス」の説明の直後に誘いが入る', ev('VILLAGE_STORY[1].granny.findIndex(t => t.includes("島に戻ったら"))') === ev('VILLAGE_STORY[1].granny.findIndex(t => t.includes("冷蔵庫みたいなもの")) + 1'));

    console.log('\n--- 島チュートリアルのロック順 ---');
    const cssSrc = fs.readFileSync(path.join(repoRoot, 'css/style.css'), 'utf8').replace(/\r\n/g, '\n');
    const lockBlock = (cssSrc.match(/#takeo-tutorial-lock \{[^}]*\}/) || [''])[0];
    check('#takeo-tutorial-lock の z-index は会話ウィンドウ(--z-confirm)より小さく、タップで会話を進められる', /z-index:\s*calc\(var\(--z-confirm\)\s*-\s*1\)/.test(lockBlock), lockBlock);
  } catch (e) {
    failed++; console.log('  [ERROR] ' + (e && e.stack || e));
  }
  console.log(`\n体験型ガイドの動作テスト: ${passed}件 合格 / ${failed}件 不合格`);
  process.exit(failed ? 1 : 0);
})();
