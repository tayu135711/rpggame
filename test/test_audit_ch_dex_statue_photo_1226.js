/**
 * test/test_audit_ch_dex_statue_photo_1226.js — 周CH(図鑑・石像・アリーナ展示・記念撮影 2巡目)
 * 1) Escapeは一番手前の画面から閉じる: 3Dビューア(図鑑より手前)表示中に
 *    Escapeで背後の図鑑だけ閉じてビューアが残らない。黄金の図鑑台も
 *    Escapeで閉じられ、閉じ経路(BGM復帰)を通る。
 * 2) 3Dビューア入口のガードが詳細側と一致: 未捕獲・進化未見・桜餅未加入では
 *    実名・進化形・姿を出さない。
 * 3) 回帰: 石像全読み判定・記念撮影の列間隔・図鑑分母(発見107/弁当90)・
 *    未発見セルの伏せ表示。
 * 実行方法: node test/test_audit_ch_dex_statue_photo_1226.js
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

/* ---------- 1) Escapeは手前から閉じる ---------- */
console.log('[1] Escape: 3Dビューア表示中はビューアが先に閉じ、図鑑台も閉じられる');
{
  const main = read('src/main.ts');
  const listStart = main.indexOf('const closeButtonIds');
  const listEnd = main.indexOf('];', listStart);
  const listSrc = main.slice(listStart, listEnd);
  const pairs = [...listSrc.matchAll(/\['([^']+)',\s*'([^']+)'\]/g)].map((m) => [m[1], m[2]]);
  check('Escape対象一覧を抽出できる', pairs.length >= 8, JSON.stringify(pairs));
  // 一覧順に「見えている最初のパネル」を閉じる実処理を再現する
  const pick = (visible) => {
    for (const [panel, btn] of pairs) if (visible.includes(panel)) return btn;
    return null;
  };
  check('図鑑+ビューア表示中のEscapeはビューアを閉じる(背後の図鑑を閉じない)',
    pick(['dex-modal', 'dex-viewer-modal']) === 'btn-dex-viewer-close',
    `picked=${pick(['dex-modal', 'dex-viewer-modal'])}`);
  check('図鑑だけ表示中のEscapeは従来どおり図鑑を閉じる',
    pick(['dex-modal']) === 'btn-dex-close');
  check('ビューアだけ(期限探し等)表示中のEscapeはビューアを閉じる',
    pick(['dex-viewer-modal']) === 'btn-dex-viewer-close');
  check('黄金の図鑑台もEscapeで閉じ経路(BGM復帰)を通る',
    pick(['dexstand-modal']) === 'btn-dexstand-close',
    `picked=${pick(['dexstand-modal'])}`);
  const css = read('css/style.css');
  check('ビューアは図鑑より手前(z-modal+1)という前提が保たれている',
    /#dex-viewer-modal \{[^}]*z-index: calc\(var\(--z-modal\) \+ 1\)/.test(css));
}

/* ---------- 2) 3Dビューア入口のガード ---------- */
console.log('[2] 3Dビューア入口: 未捕獲・進化未見・桜餅未加入では開かない');
{
  const dex = read('js/island-dex.ts');
  const segStart = dex.indexOf('window.openMonster3DViewer');
  const segEnd = dex.indexOf('// ビューアコントロールボタン', segStart);
  check('ビューア入口3件を抽出できる', segStart >= 0 && segEnd > segStart);
  const seg = dex.slice(segStart, segEnd);
  const opened = [];
  const ctx = {
    console,
    window: {},
    ENEMY_TYPES: [
      { name: 'つかまえた子', element: 'fire', build: 'baseBuild', evolvedName: '進化した子', evolvedBuild: 'evoBuild' },
      { name: 'まだの子', element: 'water', build: 'baseBuild2', evolvedName: '進化まだ', evolvedBuild: 'evoBuild2' },
    ],
    ALLY_DEX_PROFILES: { 'タケオ': { name: 'タケオ', element: 'light' }, '桜餅': { name: '桜餅', element: 'water' } },
    buildTakeoNPC: 'takeoBuild',
    buildSweetPotatoNPC: 'sweetBuild',
    caughtMonsters: new Set(['つかまえた子']),
    seenEvolvedMonsters: new Set(),
    storyFlags: {},
    openDex3DViewer: (cfg) => opened.push(cfg),
  };
  vm.createContext(ctx);
  vm.runInContext(transformSync('island-dex.ts', seg).code, ctx);
  ctx.window.openMonster3DViewer(1, false); // 未捕獲
  check('未捕獲の3Dビューアは開かない(実名・姿を出さない)', opened.length === 0, JSON.stringify(opened));
  ctx.window.openMonster3DViewer(0, true); // 捕獲済みだが進化未見
  check('進化未見では進化形を出さず通常の姿で開く',
    opened.length === 1 && opened[0].name === 'つかまえた子' && opened[0].buildFn === 'baseBuild',
    JSON.stringify(opened));
  ctx.seenEvolvedMonsters.add('つかまえた子');
  ctx.window.openMonster3DViewer(0, true);
  check('捕獲済み+進化見済みでは進化形で開く(従来どおり)',
    opened.length === 2 && opened[1].name === '進化した子' && opened[1].buildFn === 'evoBuild',
    JSON.stringify(opened));
  ctx.window.openSweetPotato3DViewer(); // 桜餅未加入
  check('桜餅未加入の3Dビューアは開かない', opened.length === 2, JSON.stringify(opened));
  ctx.storyFlags.sweetPotatoJoined = true;
  ctx.window.openSweetPotato3DViewer();
  check('桜餅加入後は開く(従来どおり)', opened.length === 3 && opened[2].name === '桜餅');
  ctx.window.openTakeo3DViewer();
  check('タケオは常時開く(従来どおり)', opened.length === 4 && opened[3].name === 'タケオ');
}

/* ---------- 3) 回帰: 石像・記念撮影・図鑑分母・伏せ表示 ---------- */
console.log('[3] 回帰: 石像全読み・記念撮影間隔・図鑑分母・未発見の伏せ');
{
  const maze = read('js/maze-stage14-16.ts');
  const allReadSrc = extractFunction(maze, 'stage17StatuesAllRead');
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(transformSync('maze-stage14-16.ts', allReadSrc).code, ctx);
  check('石像15体全読み判定(14/15は未完・15/15で完了・総数0は未完)',
    vm.runInContext('stage17StatuesAllRead(14,15)===false && stage17StatuesAllRead(15,15)===true && stage17StatuesAllRead(0,0)===false', ctx));
  check('石像は15体・既読フラグ番号は従来維持(ステージ11は末尾15番)',
    maze.includes('const bossStages = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16];')
    && maze.includes('stageNo === 11 ? bossStages.length - 1'));
  check('全読み限定会話は見終わるまで読み直しで再表示(周BE回帰)',
    maze.includes('&& !flags.stage17StatueAllRead') && maze.includes("showDialogueOnce('stage17StatueAllRead'"));

  const party = read('js/party.ts');
  const zSrc = extractFunction(party, 'groupPhotoBackRowZ');
  const stepSrc = extractFunction(party, 'groupPhotoStepDepth');
  const pctx = {};
  vm.createContext(pctx);
  vm.runInContext(transformSync('party.ts', `${zSrc}\n${stepSrc}`).code, pctx);
  let photoOk = true;
  for (const d of [0.5, 1.0, 2.0, 3.0]) {
    const backZ = vm.runInContext(`groupPhotoBackRowZ(${d})`, pctx);
    const stepDepth = vm.runInContext(`groupPhotoStepDepth(${d})`, pctx);
    if (!(Math.abs(backZ) - d >= 0.3 - 1e-9 && backZ + stepDepth / 2 <= -d / 2 + 1e-9 && stepDepth >= d)) photoOk = false;
  }
  check('記念撮影: 奥行きの大きい個体でも列・段が重ならない(周BE回帰)', photoOk);
  check('記念撮影は失敗しても空文字で進み、モデルを必ず片付ける',
    party.includes("catch (e) {\n    return '';\n  } finally {") && party.includes('disposePartyModelObject(p.model)'));

  // 図鑑分母: 実ENEMY_TYPESから数える(発見107=106-出現停止1+味方2 / 弁当90=捕獲可能)
  const enemySrc = read('js/models-enemy-types.ts');
  const types = [];
  let cur = null;
  for (const ln of enemySrc.split('\n')) {
    const m = ln.match(/name:\s*'([^']+)'/);
    if (m && ln.includes('{')) { cur = { name: m[1], uncatchable: /uncatchable:\s*true/.test(ln), dexRetired: /dexRetired:\s*true/.test(ln) }; types.push(cur); }
    else if (cur && /uncatchable:\s*true/.test(ln)) cur.uncatchable = true;
    else if (cur && /dexRetired:\s*true/.test(ln)) cur.dexRetired = true;
  }
  const retired = types.filter((t) => t.dexRetired).length;
  const capturable = types.filter((t) => !t.uncatchable).length;
  check(`図鑑分母: 新規セーブ発見${types.length - retired + 2}(=107)・弁当${capturable}(=90)`,
    types.length - retired + 2 === 107 && capturable === 90,
    `types=${types.length} retired=${retired} capturable=${capturable}`);
  const dex = read('js/island-dex.ts');
  check('未発見セルは名前を伏せ詳細導線を付けない(周E回帰)',
    dex.includes('<div class="dex-cell dex-unknown">') && dex.includes('<div class="dex-cell-name">？？？</div>')
    && dex.includes('if (!discovered.has(type.name)) return; // 未発見は開けない'));
  check('絞り込み選択肢は解放済みステージだけ(周E回帰)',
    dex.includes('.filter((stage: any) => dexStageUnlocked(stage as number))'));
  check('進化タブは捕獲済み+進化見済みのときだけ(進化形漏れなし)',
    dex.includes('const canShowEvolved = isCaught && evolvedSeen.has(type.name) && !!type.evolvedBuild;'));
}

const pkg = JSON.parse(read('package.json'));
check('package.jsonのtestに登録', (pkg.scripts.test || '').includes('test_audit_ch_dex_statue_photo_1226.js'));

console.log(`\n周CH図鑑・石像・記念撮影: ${passed} PASS / ${failed} FAIL`);
process.exit(failed ? 1 : 0);
