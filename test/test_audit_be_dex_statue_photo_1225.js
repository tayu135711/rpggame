/**
 * test/test_audit_be_dex_statue_photo_1225.js — 周BE(図鑑・石像・アリーナ展示・記念撮影)
 * 1) 石像: 全読み限定会話の途中で再読み込み/中断しても、読み直しで再表示される
 *    (既読石像の onReveal が早期returnして限定会話が永久に失われない)。
 * 2) 図鑑: セルがキーボードで開け、詳細を開閉しても焦点・選択位置が戻る。
 *    桜餅は見ただけ(未加入)では押せない見た目にし、無反応クリックにしない。
 *    未発見セルの名前・姿・詳細導線は出ない(周E/K回帰)。
 * 3) 記念撮影: 奥行きの大きい個体でも後列が前列へ重ならず、段が前列へ突き出ない。
 * 4) アリーナ家具抽選: 隠し・無限・図鑑・未到達節目の家具が入らない(回帰)。
 * 実行方法: node test/test_audit_be_dex_statue_photo_1225.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let passed = 0;
let failed = 0;
function check(name, condition, detail) {
  if (condition) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(src, name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) return null;
  let depth = 0;
  for (let i = src.indexOf('{', start); i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  return null;
}

/* ---------- 1) 石像の全読み会話が中断で失われない ---------- */
console.log('[1] 石像: 全読み限定会話は中断・再読み込み後も読み直しで出る');
{
  const src = read('js/maze-stage14-16.ts');
  const fnSrc = extractFunction(src, 'spawnStage17StatueSecret');
  check('spawnStage17StatueSecret を抽出できる', !!fnSrc);
  const allReadSrc = extractFunction(src, 'stage17StatuesAllRead');
  check('stage17StatuesAllRead を抽出できる', !!allReadSrc);

  class StubObj {
    constructor() { this.children = []; this.userData = {}; this.position = { set() {}, y: 0 }; this.rotation = {}; this.material = { color: { setHex() {} }, emissive: { setHex() {} }, emissiveIntensity: 0 }; }
    add(c) { this.children.push(c); }
  }
  const flags = { stage17StatueRead1: true }; // 1体目は既読、2体目が最後の1体
  const toasts = [];
  let allReadShown = 0;
  const ctx = {
    console,
    THREE: {
      Group: StubObj, Mesh: StubObj,
      OctahedronGeometry: class {}, SphereGeometry: class {}, TorusGeometry: class {}, CylinderGeometry: class {},
      MeshBasicMaterial: class { constructor(o) { Object.assign(this, o); } },
      MeshStandardMaterial: class { constructor(o) { Object.assign(this, o); this.color = { setHex() {} }; this.emissive = { setHex() {} }; } },
    },
    stageDecorations: [],
    stageSecrets: [],
    stage17Ferment: { statueTotal: 2 },
    stage17StatueSaveEpoch: 0, // 周DJ: 石像会話の世代(置き換えなし=0)
    stage17StatueDialogue: () => ['lines'],
    saveGame: () => {},
    // 中断・再読み込みの再現: 会話完了フラグは立たないまま終わる
    showDialogueOnce: () => { allReadShown++; },
    STORY: { stage17StatueAllRead: ['all'] },
    window: { scene: { add() {} }, storyFlags: flags, showToast: (t) => toasts.push(t) },
  };
  vm.createContext(ctx);
  vm.runInContext(transformSync('maze-stage14-16.ts', `${allReadSrc}\n${fnSrc}`).code, ctx);
  vm.runInContext("spawnStage17StatueSecret(1, 0, 'ボスB', 1, 1)", ctx);
  const secret = ctx.stageSecrets[0];
  check('石像の調べ登録がある', !!secret && typeof secret.onReveal === 'function');
  secret.onReveal(); // 最後の1体を読了 → 全読み会話が出る(途中で中断した想定)
  check('最後の1体で全読み会話が出る', allReadShown === 1, `shown=${allReadShown}`);
  check('読了フラグが付く', flags.stage17StatueRead2 === true);
  secret.onReveal(); // 中断後に同じ石像を読み直す
  check('中断後の読み直しで全読み会話が再表示される', allReadShown === 2, `shown=${allReadShown}`);
  flags.stage17StatueAllRead = true; // 今度は最後まで見た
  secret.onReveal();
  check('見終わった後は再表示しない', allReadShown === 2, `shown=${allReadShown}`);
  check('既読の読み直しで件数トーストを重ねない', toasts.length === 0, JSON.stringify(toasts));
}
{
  // 通常の読了トーストは従来どおり(未読→読了で1回だけ)
  const src = read('js/maze-stage14-16.ts');
  const fnSrc = extractFunction(src, 'spawnStage17StatueSecret');
  const allReadSrc = extractFunction(src, 'stage17StatuesAllRead');
  class StubObj {
    constructor() { this.children = []; this.userData = {}; this.position = { set() {}, y: 0 }; this.rotation = {}; this.material = { color: { setHex() {} }, emissive: { setHex() {} }, emissiveIntensity: 0 }; }
    add(c) { this.children.push(c); }
  }
  const flags = {};
  const toasts = [];
  const ctx = {
    console,
    THREE: {
      Group: StubObj, Mesh: StubObj,
      OctahedronGeometry: class {}, SphereGeometry: class {}, TorusGeometry: class {}, CylinderGeometry: class {},
      MeshBasicMaterial: class { constructor(o) { Object.assign(this, o); } },
      MeshStandardMaterial: class { constructor(o) { Object.assign(this, o); this.color = { setHex() {} }; this.emissive = { setHex() {} }; } },
    },
    stageDecorations: [], stageSecrets: [],
    stage17Ferment: { statueTotal: 15 },
    stage17StatueSaveEpoch: 0, // 周DJ: 石像会話の世代(置き換えなし=0)
    stage17StatueDialogue: () => ['lines'],
    saveGame: () => {},
    showDialogueOnce: () => {},
    STORY: { stage17StatueAllRead: ['all'] },
    window: { scene: { add() {} }, storyFlags: flags, showToast: (t) => toasts.push(t) },
  };
  vm.createContext(ctx);
  vm.runInContext(transformSync('maze-stage14-16.ts', `${allReadSrc}\n${fnSrc}`).code, ctx);
  vm.runInContext("spawnStage17StatueSecret(-1, 0, 'ボスA', 0, 0)", ctx);
  ctx.stageSecrets[0].onReveal();
  check('未読→読了で件数トーストが出る', toasts.length === 1 && toasts[0].includes('1/15'), JSON.stringify(toasts));
  ctx.stageSecrets[0].onReveal();
  check('既読の読み直しではトーストを重ねない', toasts.length === 1, JSON.stringify(toasts));
}

/* ---------- 2) 図鑑セルのキーボード操作と焦点復帰 ---------- */
console.log('[2] 図鑑: セルのキーボード操作・焦点復帰・桜餅の無反応クリックなし');
{
  const dex = read('js/island-dex.ts');
  check('発見済みセルが role=button / tabindex / focus-key を持つ',
    dex.includes('data-focus-key="dex-cell-${idx}"') && dex.includes('role="button" tabindex="0"'));
  check('セルは Enter/Space で詳細を開く(キーボード印付き)',
    /onkeydown="if\(event\.key==='Enter'\|\|event\.key===' '\)\{event\.preventDefault\(\);openDexDetail\(\$\{idx\}, false, true\)\}"/.test(dex));
  check('タケオ・桜餅セルにも focus-key がある',
    dex.includes('data-focus-key="dex-cell-takeo"') && dex.includes('data-focus-key="dex-cell-sweet"'));
  check('詳細を開くときに開いたセルの焦点キーを控える', dex.includes('dexLastFocusKey'));
  check('一覧へ戻るときに元のセルへ焦点を戻す',
    /dexDetailBackBtn[\s\S]{0,600}restoreRosterFocus\(dexBoxEl, dexLastFocusKey\)/.test(dex));
  check('ページ送りボタンにも focus-key があり再描画で焦点が戻る',
    dex.includes('data-focus-key="dex-page-prev"') && dex.includes('data-focus-key="dex-page-next"')
    && /renderDexGrid[\s\S]{0,400}captureRosterFocusKey\(dexBoxEl\)/.test(dex));
  check('進化前/後タブは button でキーボード操作できる',
    dex.includes('<button type="button" class="dex-detail-tab'));
  // 桜餅: 見ただけ(未加入)では onclick を付けない
  const sweetCell = dex.slice(dex.indexOf('if (sweetProfile)'), dex.indexOf('const filteredEnemyCells'));
  check('桜餅セルは加入済みのときだけ onclick を付ける',
    /sweetPotatoJoined \? '[^']*onclick="openSweetPotatoDexDetail\(\)"/.test(sweetCell)
    && !sweetCell.includes("sweetPotatoSeen ? 'onclick="), sweetCell.slice(0, 400));
  check('桜餅セルは見ただけのとき seen-only 表示になる', sweetCell.includes('dex-seen-only'));
  // 未発見の漏れ回帰(周E/K)
  check('未発見セルは名前を伏せ詳細導線を付けない',
    dex.includes('<div class="dex-cell dex-unknown">') && dex.includes('<div class="dex-cell-name">？？？</div>'));
  check('未発見の詳細は開けない', dex.includes('if (!discovered.has(type.name)) return; // 未発見は開けない'));
  check('絞り込み選択肢は解放済みステージだけ', dex.includes('.filter((stage: any) => dexStageUnlocked(stage as number))'));
}

/* ---------- 3) 記念撮影の奥行き ---------- */
console.log('[3] 記念撮影: 深い個体でも後列・段が前列へ重ならない');
{
  const party = read('js/party.ts');
  const zSrc = extractFunction(party, 'groupPhotoBackRowZ');
  const stepSrc = extractFunction(party, 'groupPhotoStepDepth');
  check('列間隔・段奥行きの純粋関数がある', !!zSrc && !!stepSrc);
  if (zSrc && stepSrc) {
    const ctx = {};
    vm.createContext(ctx);
    vm.runInContext(transformSync('party.ts', `${zSrc}\n${stepSrc}`).code, ctx);
    for (const d of [0.5, 0.8, 1.0, 1.5, 2.0, 3.0]) {
      const backZ = vm.runInContext(`groupPhotoBackRowZ(${d})`, ctx);
      const stepDepth = vm.runInContext(`groupPhotoStepDepth(${d})`, ctx);
      // 前列・後列とも奥行き d のとき、列同士の隙間が0.3以上ある
      check(`奥行き${d}: 列の隙間が確保される`, Math.abs(backZ) - d >= 0.3 - 1e-9, `backZ=${backZ}`);
      // 段の前端が前列の後端より後ろにある(段が前列へ突き出ない)
      check(`奥行き${d}: 段が前列へ突き出ない`, backZ + stepDepth / 2 <= -d / 2 + 1e-9,
        `stepFront=${backZ + stepDepth / 2} frontBack=${-d / 2}`);
      // 後列の個体が段の奥行きに収まる
      check(`奥行き${d}: 後列が段に収まる`, stepDepth >= d, `step=${stepDepth}`);
    }
    check('通常の奥行きでは従来の列間隔(1.15)を下回らない',
      Math.abs(vm.runInContext('groupPhotoBackRowZ(0.5)', ctx)) >= 1.15);
  }
  check('captureGroupPhotoUrl が純粋関数を使う',
    party.includes('groupPhotoBackRowZ(maxDepth)') && party.includes('groupPhotoStepDepth(maxDepth)'));
}

/* ---------- 4) アリーナ家具抽選の回帰 ---------- */
console.log('[4] アリーナ家具抽選: 到達・解放済みだけが対象');
{
  const hub = read('js/online-hub.ts');
  const fn = extractFunction(hub, 'onlineGrantArenaFurniture');
  check('onlineGrantArenaFurniture を抽出できる', !!fn);
  check('隠し・無限・図鑑家具を除外する',
    !!fn && fn.includes("d.source !== 'dex'") && fn.includes("d.source !== 'infinite'") && fn.includes("d.source !== 'hidden'"));
  check('未到達の節目家具を除外する', !!fn && fn.includes('!d.unlockStage || stageReached(d.unlockStage)'));
}

const pkg = JSON.parse(read('package.json'));
check('package.jsonのtestに登録', (pkg.scripts.test || '').includes('test_audit_be_dex_statue_photo_1225.js'));

console.log(`\n周BE図鑑・石像・記念撮影: ${passed} PASS / ${failed} FAIL`);
process.exit(failed ? 1 : 0);
