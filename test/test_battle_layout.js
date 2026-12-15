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

console.log(`[battle-layout] ${legacyScripts.length}本のスクリプトを読み込んで、戦闘画面の整理(重なり・ボーナス表示・ログ)を確認します...\n`);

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
  constructor() {
    this.currentTime = 0;
    this.destination = {};
    this.state = 'running';
  }
  resume() {}
  createGain() { return { gain: mockAudioParam, connect: (node) => node }; }
  createOscillator() { return { start: () => {}, stop: () => {}, connect: (node) => node, frequency: mockAudioParam }; }
  createBufferSource() { return { start: () => {}, stop: () => {}, connect: (node) => node }; }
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
   戦闘画面の整理(重なり・ボーナス表示・ログ・味方の立ち位置)のテスト (2026/10/07 追加)
   jsdomには画面の広さ(レイアウト)が無いので、重なりは「部品の入れ方」と「CSSの書き方」で確かめる。
========================================================= */
let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${extra !== undefined ? ' => ' + extra : ''}`); }
}
const ev = (code) => window.eval(code);
const doc = window.document;
const css = fs.readFileSync(path.join(repoRoot, 'css/style.css'), 'utf8');

(async () => {
  ev('window.startOpeningSequence = function () {};');
  if (errors.length) { console.log('スクリプト読み込みエラーあり'); process.exit(1); }
  try {
    console.log('\n--- 敵カードの並び(「候補」札=敵の行動予告は2026/10/07に撤去済み) ---');
    const stack = doc.getElementById('enemy-target-stack');
    // 2026/10/08 更新: 以前は「ターゲット行と候補札が1つの縦枠に入る」ことを確かめていたが、候補札は撤去されたので
    // 「ターゲット行が枠に入っている」「候補札がHTMLに残っていない(復活して重なりが再発しない)」に変えた
    check('ターゲット行が、縦並びの枠(#enemy-target-stack)に入っている', !!stack && stack.contains(doc.getElementById('enemy-target-row')));
    check('撤去済みの「候補」札(#enemy-intent-row)が、index.htmlに残っていない', !doc.getElementById('enemy-intent-row'));
    const ruleOf = (sel) => { const m = css.match(new RegExp('(^|\\n)' + sel.replace(/[#.]/g, '\\$&') + '\\s*\\{[^}]*\\}')); return m ? m[0] : ''; };
    // 2026/12/03 更新: 候補札のCSSは完全に削除済み。「ルールが無い」か「display:none」のどちらかなら、画面には出ない。
    // (表示するルールだけが復活したときに失敗する)
    check('撤去済みの「候補」札のCSSは、残っていないか、表示されない(display:none)ままになっている', ruleOf('#enemy-intent-row') === '' || /display\s*:\s*none/.test(ruleOf('#enemy-intent-row')), ruleOf('#enemy-intent-row'));
    check('ターゲット行も固定位置ではない', !/position\s*:\s*absolute/.test(ruleOf('#enemy-target-row')), ruleOf('#enemy-target-row'));
    check('枠が縦並び(flex-direction:column)で、間にすき間(gap)がある', /flex-direction\s*:\s*column/.test(ruleOf('#enemy-target-stack')) && /gap\s*:\s*\d+px/.test(ruleOf('#enemy-target-stack')));
    check('「候補」札の位置を個別に指定する古い top 指定が、どこにも残っていない', !/#enemy-intent-row\s*\{[^}]*\btop\s*:/.test(css));

    // 複数の敵: 本物の関数で行を作って、枠の中に出ること
    ev(`window.battleState = { enemies: [
        { type: { name: 'ドーナツリング' }, hp: 10, maxHp: 20 },
        { type: { name: '毒きのこ', bodySlam: true }, hp: 30, maxHp: 30 } ], targetIdx: 0 };
        battleState = window.battleState;`);
    // 2026/12/03 更新: updateEnemyIntentPreview() は候補札と一緒に削除済みなので、呼ばない(復活もしていないことを確認する)。
    ev('updateEnemyTargetRow();');
    check('撤去済みの updateEnemyIntentPreview() が、復活していない', ev('typeof updateEnemyIntentPreview') === 'undefined');
    check('敵が複数のとき、ターゲット行に敵の数ぶんのカードが出る', stack.querySelectorAll('#enemy-target-row .enemy-target-chip').length === 2);
    check('撤去済みの「候補」札は、敵が複数いても出てこない', doc.querySelectorAll('.enemy-intent-chip').length === 0);
    ev('battleState = null; window.battleState = null;');

    console.log('\n--- 右上のボタン ---');
    const html = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
    const ctl = html.match(/<div id="battle-speed-controls"[^>]*>/)[0];
    check('オート/倍速は、右上の余白(右14px+幅40px相当)より左に置かれている(right が 54px 以上)', /right:\s*calc\(max\(14px,[^)]*\)\)\s*\+\s*(\d+)px/.test(ctl) && Number(ctl.match(/\+\s*(\d+)px/)[1]) >= 40, ctl);
    // 2026/12/08 常時全画面: 全画面切替ボタンは廃止。右上の余白はセーフエリア回避として残す
    check('全画面切替ボタンは廃止されている', !html.includes('id="btn-fullscreen-toggle"') && !/#btn-fullscreen-toggle\s*\{/.test(css));

    console.log('\n--- ボーナス表示(+0%) ---');
    check('index.htmlに、中身の無い「+0%」の固定表示が残っていない', !/battle-bonus-chip">[^<]*\+0%/.test(html));
    ev('currentStageNo = 1;');
    const chips = () => Array.from(doc.querySelectorAll('#battle-top-bonus .battle-bonus-chip')).map(e => e.textContent);
    ev('dexExpBonusMult = 1;'); ev('updateBattleHeader();');
    check('ボーナスが無いときは、ステージ名だけ(「+0%」を出さない)', chips().length === 1 && !chips().join('').includes('+0%'), JSON.stringify(chips()));
    ev('dexExpBonusMult = 1.2;'); ev('updateBattleHeader();');
    check('図鑑ボーナスで経験値1.2倍のときは、「けいけんち +20%」が出る', chips().includes('けいけんち +20%'), JSON.stringify(chips()));
    check('ゴールド/ドロップは(効果が無いので)出さない', !chips().join('').includes('ゴールド') && !chips().join('').includes('ドロップ'));
    ev('dexExpBonusMult = 1;');

    console.log('\n--- 行動ステータス ---');
    const status = doc.getElementById('battle-action-status');
    check('行動ステータスが下部バーにあり、スクロール履歴が残っていない', !!status && !doc.getElementById('battle-log-history'));
    ev('setBattleActionStatus("あなた：こうげき中");');
    check('通常行動は1つのステータス欄だけを更新する', status.textContent === 'あなた：こうげき中' && status.children.length === 0, status && status.textContent);
    ev('setBattleActionStatus("なかまみんなで攻撃！：合計 123 ダメージ", "result");');
    check('総攻撃後は合計ダメージの一行へ切り替わる', status.textContent.includes('合計 123 ダメージ') && status.dataset.tone === 'result', status && status.textContent);
    check('戦闘ログ履歴の表示レイヤーは廃止されている', !doc.getElementById('battle-log-history'));

    console.log('\n--- 味方の立ち位置 ---');
    check('立ち位置の定数 ALLY_BATTLE_Z があり、手前すぎない(0.5以下)', ev('ALLY_BATTLE_Z') <= 0.5, ev('ALLY_BATTLE_Z'));
    check('window.ALLY_BATTLE_Z にも同じ値が出ている(他ファイルが使う)', ev('window.ALLY_BATTLE_Z') === ev('ALLY_BATTLE_Z'));
    const sceneSrc = fs.readFileSync(path.join(repoRoot, 'js/battle-scene.ts'), 'utf8');
    check('味方の配置は定数を使っている(1.4直書きが残っていない)', /(?:const|let) pz = ALLY_BATTLE_Z;/.test(sceneSrc) && !/const pz = 1\.4/.test(sceneSrc));
    // 2026/12/10 追加(協力16体): 2列配置の奥行きずらしも定数基準であること
    check('2列配置の奥行きも定数基準', sceneSrc.includes('pz = ALLY_BATTLE_Z + (row === 0 ? -0.9 : 0.5);'));
    const fxSrc = fs.readFileSync(path.join(repoRoot, 'js/battle-effects.ts'), 'utf8');
    // ブレスの薙ぎ払いは対象モデルの実位置をなぞる (味方は ALLY_BATTLE_Z に配置されるため、狙いも定数位置に合う)
    check('敵の遠距離攻撃の狙い位置も、定数を使っている(味方へ向かうとき)',
      /function spawnBreathSweepFX/.test(fxSrc) && fxSrc.includes('z: m.position.z') && !fxSrc.includes('spawnBreathBeamFX'));

    // 2026/11/27 追加: 左上の重なり・ダッシュゲージ・戦闘テンポ
    console.log('\n--- ダッシュゲージ / 戦闘テンポ ---');
    const cssSrc = fs.readFileSync(path.join(repoRoot, 'css/style.css'), 'utf8').replace(/\r\n/g, '\n');
    // 2026/12/09: 行動順表示は常時非表示として廃止(ユーザー決定)
    check('行動順の表示要素とCSSが残っていない', !cssSrc.includes('#battle-turn-order') && !cssSrc.includes('.turn-order-item'));
    const uiTurnSrc = fs.readFileSync(path.join(repoRoot, 'js/battle-ui.ts'), 'utf8');
    check('行動順タイムラインの更新コードが残っていない', !uiTurnSrc.includes('updateTurnOrderTimeline') && !uiTurnSrc.includes('clearTurnOrderTimeline'));
    check('ダッシュゲージの目盛りは、自分の中心で回す(輪が「B」の丸とずれず、半径が広がりすぎない)', /#dash-stamina-ring span \{[^}]*transform-origin: 50% 50%;/.test(cssSrc));
    const dashScale = cssSrc.match(/#dash-stamina-badge \{[\s\S]*?transform: translate\(-50%, -50%\) scale\(([\d.]+)\);/);
    check('ダッシュゲージは縮小されている(scale 0.9以下)', !!dashScale && Number(dashScale[1]) <= 0.9, dashScale && dashScale[1]);
    const lockTag = cssSrc.match(/\.enemy-target-lock \{[^}]*\}/);
    check('「ロック中」タグは敵の名前の上に被らず、枠の外(真上)に出る', !!lockTag && /bottom: calc\(100% - 2px\)/.test(lockTag[0]) && /top: auto/.test(lockTag[0]), lockTag && lockTag[0]);
    const uiSrc2 = fs.readFileSync(path.join(repoRoot, 'js/battle-ui.ts'), 'utf8');
    const base = Number((sceneSrc.match(/const BATTLE_ANIMATION_BASE_SCALE = ([\d.]+);/) || [])[1]);
    const paceExpr = (uiSrc2.match(/const BATTLE_PACE_MULT: number = ([\d.]+) \/ ([\d.]+);/) || []);
    check('戦闘モーションの基準速度は、以前(1.0)より遅い', base > 0 && base < 1, base);
    check('待ち時間の倍率は、モーションの遅れと同じ比率で伸ばしてある(ズレ防止)', paceExpr.length === 3 && Math.abs(Number(paceExpr[2]) - base) < 1e-9, paceExpr.slice(1).join(' / '));
    check('速度ボタンは 1.0 → 1.5 → 2.0 → 1.0 の順に切り替わる', /cur < 1\.25 \? 1\.5 : \(cur < 1\.75 \? 2\.0 : 1\.0\)/.test(uiSrc2));

    // 2026/12/06 追加: ラウンド演出中は栄養パネルをフェードアウトして3Dシーンを見せる
    console.log('\n--- 演出中フェードアウト(栄養パネル) ---');
    check('演出中は栄養パネルが opacity:0 になるCSSがある', /#battle-overlay\.battle-performing #battle-nutrition-feedback \{\s*\n  opacity: 0;/.test(cssSrc));
    check('フェードアウト中はパネルがタップを受けない(pointer-events: none)', /#battle-overlay\.battle-performing #battle-nutrition-feedback \{\s*\n  opacity: 0;\s*\n  pointer-events: none;/.test(cssSrc));
    check('resolveRound は isBattleResolving と同じ場所でフェードアウトを付け、外し忘れがない', (uiSrc2.match(/setBattlePerforming\(true\)/g) || []).length === 1 && (uiSrc2.match(/setBattlePerforming\(false\)/g) || []).length >= 4, `true=${(uiSrc2.match(/setBattlePerforming\(true\)/g) || []).length} false=${(uiSrc2.match(/setBattlePerforming\(false\)/g) || []).length}`);
    check('setBattlePerforming が window に公開されている', ev('typeof window.setBattlePerforming') === 'function');
    ev('window.setBattlePerforming(true);');
    check('実行確認: 付けると #battle-overlay に battle-performing が付く', doc.getElementById('battle-overlay').classList.contains('battle-performing'));
    ev('window.setBattlePerforming(false);');
    check('実行確認: 外すと battle-performing が消える', !doc.getElementById('battle-overlay').classList.contains('battle-performing'));
    check('縦持ち(幅600px以下)の栄養パネルは幅を詰めてある(188px/48vw)', /#battle-nutrition-feedback \{ top: 62px; right: 8px; width: min\(188px, 48vw\);/.test(cssSrc));

    // 2026/11/27 追加: スマホ横画面(高さが低い画面)で、栄養パネルがコマンドボタンに被らない
    console.log('\n--- スマホ横画面: 栄養パネルとコマンドボタン ---');
    const mobileBlock = (cssSrc.match(/@media \(orientation: landscape\) and \(max-height: 520px\) \{\n  body #battle-actions \{[\s\S]*?\n\}\n/) || [''])[0];
    check('高さ520px以下の横画面専用のブロックがある', mobileBlock.length > 200);
    check('コマンドボタン群は、画面の下の端まで下げてある(右下の空きを使う)', /body #battle-actions \{\s*bottom: max\(10px,/.test(mobileBlock));
    check('栄養パネルは、右上の速度ボタン(〜56px)の直下から始まり、大きくまとめてある(top 58〜64px)', (() => { const m = mobileBlock.match(/body #battle-nutrition-feedback \{\s*top: (\d+)px;/); return !!m && Number(m[1]) >= 56 && Number(m[1]) <= 64; })());
    check('補足の文章(倍率・説明・弱点ヒント)は、狭い画面では隠す', /\.battle-nutrition-plan,[\s\S]*?\.battle-nutrition-next,[\s\S]*?\.battle-nutrition-weak-hint[\s\S]*?display: none;/.test(mobileBlock));
    check('「弱点」の札は、ボタンの中でなく右上に重ねる(ボタンが3段で高くならない)', /\.nutrition-all-out-trigger \.btn-weak \{\s*position: absolute;/.test(mobileBlock));
    const tinyBlock = (cssSrc.match(/@media \(orientation: landscape\) and \(max-height: 370px\) \{[\s\S]*?\n\}\n/) || [''])[0];
    check('さらに低い横画面(370px以下)では、見出しも隠してパネルを小さくする', /\.battle-nutrition-title \{ display: none; \}/.test(tinyBlock));
    const microBlock = (cssSrc.match(/@media \(orientation: landscape\) and \(max-height: 330px\) \{[\s\S]*?\n\}\n/) || [''])[0];
    check('極小の横画面(330px以下)では、使われていない「もどる」の行を隠して、ボタン群の高さを減らす', /#btn-cmd-back:disabled \{ display: none; \}/.test(microBlock));
    // 2026/11/27 追加: 狭いスマホ横画面で、敵のHPバー・選択チップを、行動順と栄養パネル/ボタンの「あいだ」の空きに置く
    console.log('\n--- 敵のHPバー・選択チップの位置(狭い横画面) ---');
    const centerBlock = (cssSrc.match(/@media \(orientation: landscape\) and \(max-height: 520px\) and \(max-width: 960px\) \{[\s\S]*?\n\}\n/) || [''])[0];
    check('横画面(高さ520px以下・幅960px以下)専用のブロックがある', centerBlock.length > 150);
    check('HPバーは、枠線・余白込みの幅(border-box)で、左右の部品を避けた空きに置く', /body #enemy-hp-float \{[^}]*box-sizing: border-box;[^}]*left: calc\(168px \+ \(100vw - 462px\) \/ 2\);[^}]*width: min\(380px, max\(200px, calc\(100vw - 462px\)\)\);/.test(centerBlock));
    check('選択チップの並びも、同じ空きの中心に置き、幅をその空きに収める', /body #enemy-target-stack \{[^}]*left: calc\(168px \+ \(100vw - 462px\) \/ 2\);[^}]*max-width: max\(200px, calc\(100vw - 462px\)\);/.test(centerBlock));
    check('選択チップは、入りきらないときは折り返す', /body #enemy-target-row \{[^}]*flex-wrap: wrap;/.test(centerBlock));
    const centerBlock700 = (cssSrc.match(/@media \(orientation: landscape\) and \(max-height: 520px\) and \(max-width: 700px\) \{[\s\S]*?\n\}\n/) || [''])[0];
    check('幅700px以下では、行動順が細いので、空きの左端を150pxまで広げる', /left: calc\(138px \+ \(100vw - 432px\) \/ 2\);/.test(centerBlock700) && /width: min\(330px, max\(200px, calc\(100vw - 432px\)\)\);/.test(centerBlock700));
    const portraitBlock = (cssSrc.match(/@media \(max-width: 420px\) and \(orientation: portrait\) \{\n  body #battle-top-bonus[\s\S]*?\n\}\n/) || [''])[0];
    check('縦画面の細い幅では、ステージ名の表示を栄養パネルに被らない幅に収め、長い名前は「…」にする', /#battle-top-bonus \{ max-width: calc\(100vw - 76px - min\(188px, 48vw\)\); \}/.test(portraitBlock) && /text-overflow: ellipsis/.test(portraitBlock));
    check('縦画面: 栄養パネルの補足文を隠して高さを縮め、HPバーと選択チップを栄養パネルの下へ移している',
      /\.battle-nutrition-plan,[\s\S]*?display: none;/.test(portraitBlock) &&
      /body #enemy-hp-float\s*\{ top: \d+px; \}/.test(portraitBlock) &&
      /body #enemy-target-stack\s*\{ top: \d+px; \}/.test(portraitBlock));

    // 2026/12/04 追加: スマホ縦持ち(縦画面・幅700px以下)で、コマンド群が味方カードに重ならない
    console.log('\n--- 縦画面(幅700px以下): コマンド群と味方カードの重なり ---');
    const portraitNarrow = (cssSrc.match(/@media \(orientation: portrait\) and \(max-width: 700px\) \{[\s\S]*?\n\}\n/) || [''])[0];
    check('縦画面(幅700px以下)専用のブロックがある', portraitNarrow.length > 400);
    check('コマンド群は通常フローに戻し、下部バーの中でステータス→コマンド→カードの順に置く(position:static)', /#battle-overlay #battle-actions \{\s*position: static;/.test(portraitNarrow));
    check('コマンド群は3列にして縦の占有を減らす', /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/.test(portraitNarrow));
    check('味方カードは横2枚の2段組み(flex-basis 50%)で、固定幅を外す', /body \.ally-card \{\s*flex: 1 1 calc\(50% - 5px\);[\s\S]*?min-width: 0;/.test(portraitNarrow));
    check('ボスゲージは行動順・栄養パネルの下(235px)に置き、幅も画面に収める', /body #enemy-hp-float\.boss-gauge \{ top: 235px; width: min\(430px, 92vw\); \}/.test(portraitNarrow));
    check('ボスゲージ以外の敵HPバーも、縦画面では235pxに置く(tier-boss-frameの86px指定より優先)', /body #enemy-hp-float, body #enemy-hp-float\.tier-boss-frame \{ top: 235px; \}/.test(portraitNarrow));
    check('選択チップはボスゲージの下(332px)に置き、入りきらなければ折り返す', /body #enemy-target-stack \{ top: 332px; \}/.test(portraitNarrow) && /body #enemy-target-row \{ flex-wrap: wrap;/.test(portraitNarrow));
    check('チュートリアルのヒント吹き出しは画面幅に収める', /body #battle-tutorial-hint \{\s*max-width: calc\(100vw - 24px\);/.test(portraitNarrow));
    check('横画面の見た目は変えない(コマンド群の絶対配置は基本ルールに残っている)', /#battle-actions \{\s*position: absolute;\s*right: 14px;\s*bottom: 84px;/.test(cssSrc));

    // 2026/12/04 追加: 横画面4人編成でもカードがコマンド群に潜らない / ボスゲージが栄養パネルに被らない(実機報告)
    console.log('\n--- 横画面4人編成: カードの逃げ場とボスゲージの空き ---');
    check('下部バーの右の逃げ場(302px)は、通常戦闘の枠つき指定で常時確保されている', /#battle-overlay #battle-bottom-bar \{ padding-right: 302px; \}/.test(cssSrc));
    check('逃げ場の常時確保は縦画面ブロックより前にある(縦画面では後ろの打ち消しが勝つ)',
      cssSrc.indexOf('#battle-overlay #battle-bottom-bar { padding-right: 302px; }') > -1 &&
      cssSrc.indexOf('#battle-overlay #battle-bottom-bar { padding-right: 302px; }') < cssSrc.indexOf('@media (orientation: portrait) and (max-width: 700px)'));
    check('縦画面では逃げ場を打ち消して余白を詰める(同じ詳細度・後ろの指定)', /#battle-overlay #battle-bottom-bar \{ padding: 4px 6px 8px; \}/.test(portraitNarrow));
    check('縦画面では栄養パネルの補足文も隠し、パネル下端が敵HPバー(235px)に届かないようにする', /\.battle-nutrition-plan,[\s\S]*?display: none;/.test(portraitNarrow));
    const gapBlockA = (cssSrc.match(/@media \(min-width: 701px\) and \(max-width: 1100px\) \{[\s\S]*?\n\}\n/) || [''])[0];
    check('幅701〜1100px(向き不問)では、敵HPバーを行動順と栄養パネルのあいだの空きに収める',
      /body #enemy-hp-float \{[^}]*left: calc\(168px \+ \(100vw - 462px\) \/ 2\);/.test(gapBlockA) &&
      /body #enemy-hp-float\.boss-gauge \{[^}]*width: min\(520px, max\(240px, calc\(100vw - 462px\)\)\);/.test(gapBlockA));
    const gapBlockB = (cssSrc.match(/@media \(orientation: landscape\) and \(max-width: 700px\) \{\n  body #enemy-hp-float \{[\s\S]*?\n\}\n/) || [''])[0];
    check('幅700px以下の横画面でも、高さに関係なく同じ空きに収める(432px版)',
      /left: calc\(138px \+ \(100vw - 432px\) \/ 2\);/.test(gapBlockB) &&
      /body #enemy-hp-float\.boss-gauge \{[^}]*width: min\(520px, max\(240px, calc\(100vw - 432px\)\)\);/.test(gapBlockB));
    check('数値確認: 横画面914px幅・4人編成で、カード4枚(各129px+間隔6px)が逃げ場(302px)の左に1列で収まる', 4 * 129 + 3 * 6 <= 914 - 302 - 8, String(4 * 129 + 3 * 6) + ' <= ' + (914 - 302 - 8));
    check('数値確認: 逃げ場302pxはコマンド群の占有(幅280px+右16px)以上ある', 302 >= 280 + 16);
    const gaugeRight = (vw) => { const w = Math.min(520, Math.max(240, vw - 462)); return 168 + (vw - 462) / 2 + w / 2; };
    check('数値確認: ボスゲージの右端が栄養パネル(右12px・幅230px)の左端に届かない(幅914/1024/1100px)',
      [914, 1024, 1100].every(vw => gaugeRight(vw) < vw - 12 - 230),
      [914, 1024, 1100].map(vw => Math.round(gaugeRight(vw)) + '<' + (vw - 242)).join(', '));
    check('数値確認: 幅1150pxなら中央寄せでも被らない(空き方式を1100pxで区切る根拠)', (1150 + 520) / 2 < 1150 - 12 - 230);
    check('数値確認: 縦画面768px幅では、カード列の上限(768-302=466px)がコマンド群の左端(768-16-280=472px)より左', 768 - 302 < 768 - 16 - 280);

    // 2026/12/09 追加: ボス登場の表示とHPゲージの重なり(実機報告)
    console.log('\n--- ボス登場とHPゲージの重なり ---');
    check('登場シネマティック中は敵HPゲージを隠す', /#battle-stage-wrap:has\(#boss-entrance-cinematic\.active\) #enemy-hp-float \{ opacity: 0; pointer-events: none; \}/.test(cssSrc));
    check('ボスゲージ表示中は戦闘タイトルをゲージの下(112px)へ下げる', /#battle-stage-wrap:has\(#enemy-hp-float\.tier-boss-frame\) #battle-title \{ top: 112px; \}/.test(cssSrc));
    check('幅700px以下では戦闘タイトルを160pxへ下げる(ゲージ86〜153pxの下)', /@media \(max-width: 700px\) \{\s*#battle-stage-wrap:has\(#enemy-hp-float\.tier-boss-frame\) #battle-title \{ top: 160px; \}/.test(cssSrc));
    check('数値確認: デスクトップのボスゲージ下端(38+67=105px)よりタイトル(112px)が下', 112 > 38 + 67);
    check('数値確認: スマホのボスゲージ下端(86+67=153px)よりタイトル(160px)が下', 160 > 86 + 67);

    // 2026/12/04 追加: レベルアップ演出の「前 → 後 +増分」が食い違わないこと(実機報告: 67 → 76 +3 と出た)
    console.log('\n--- レベルアップ演出の数値(前→後と+表示の一致) ---');
    ev(`window.__lvFighter = { name: 'テストモンスター', level: 1, exp: 0, hp: 20, maxHp: 20, atk: 5, mp: 30, maxMp: 30, typeRef: { name: 'テストモンスター' } };`);
    ev('gainExp(window.__lvFighter, 400);');
    const lvBefore2nd = ev('({ hp: window.__lvFighter.maxHp, atk: window.__lvFighter.atk, mp: window.__lvFighter.maxMp })');
    ev('window.__lvFighter.exp = 0; gainExp(window.__lvFighter, 400);');
    const overlayEl = doc.getElementById('stat-change-overlay');
    const overlayHtml = overlayEl ? overlayEl.innerHTML : '';
    const lvRows = [...overlayHtml.matchAll(/<b>(\d+)<\/b><i>→<\/i><strong>(\d+)<\/strong><em>\+(\d+)<\/em>/g)]
      .map(m => ({ before: Number(m[1]), after: Number(m[2]), gain: Number(m[3]) }));
    check('1戦闘で2回に分かれてレベルアップしても、演出パネルが出る', lvRows.length >= 2, overlayHtml.slice(0, 200));
    check('全行で「後 − 前 = +表示」が一致する', lvRows.length >= 2 && lvRows.every(r => r.after - r.before === r.gain), JSON.stringify(lvRows));
    check('「前」は2回目のレベルアップ直前の値(戦闘で最初の値に引きずられない)', lvRows.length >= 2 && lvRows[0].before === lvBefore2nd.hp && lvRows[1].before === lvBefore2nd.atk, JSON.stringify({ rows: lvRows, before2nd: lvBefore2nd }));
  } catch (e) {
    failed++; console.log('  [ERROR] ' + (e && e.stack || e));
  }
  console.log(`\n戦闘画面の整理テスト: ${passed}件 合格 / ${failed}件 不合格`);
  process.exit(failed ? 1 : 0);
})();
