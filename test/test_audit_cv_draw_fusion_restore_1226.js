/*
  周CV: お絵かき味方・AI生成・食材合成の状態遷移 2巡目
  (セーブ置き換え境界の横展開。周AY/CP/CR/CTの続き)
  - お絵かき中・AI生成待ち中・誕生リビール/紹介会話中にセーブ競合控え
    復元・ファイル読み込みで冒険が置き換わったら、置き換え前の絵で
    置き換え後の冒険へ味方加入・使用済みフラグ・完了処理が成立しないか。
    AI生成の遅延応答が置き換え後に届いて加入・表示を起こさないか
  - 合成の選択・確認・演出中に置き換わったら、置き換え前の選択・確認・
    演出確定で置き換え後の冒険の素材消費・結果発表・保存が成立しないか。
    未解放の冒険へ替わったあと開いたままの合成屋で合成できないか
  - AI上限(1日5回)・合成の消費/結果・解放条件・セーブ形式は不変。
    実Gemini APIは呼ばない(モック・コード読みのみ)
  実行方法: node test/test_audit_cv_draw_fusion_restore_1226.js
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const draw = read('js/character-draw.ts');
const fusion = read('js/island-fusion.ts');
const save = read('js/save.ts');
const pkg = JSON.parse(read('package.json'));

let passed = 0, failed = 0;
function check(label, ok, detail = '') {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? ` (${detail})` : ''}`); }
}
const makeEl = () => {
  const classes = new Set();
  return {
    style: { display: '', setProperty() {}, removeProperty() {} },
    textContent: '', innerHTML: '', dataset: {}, disabled: false,
    classList: {
      add: (...n) => n.forEach(x => classes.add(x)),
      remove: (...n) => n.forEach(x => classes.delete(x)),
      contains: (n) => classes.has(n),
      toggle: (n, force) => { if (force) classes.add(n); else classes.delete(n); },
    },
    setAttribute(k, v) { this[k] = v; },
  };
};

console.log('\n[お絵かき: 置き換えで畳み、コールバックを持ち込まない]');
function drawCtx() {
  const elements = new Map();
  const state = { complete: 0, recruit: 0, cancel: 0, closedConfirms: [] };
  const ctx = {
    window: {},
    document: { getElementById(id) { if (!elements.has(id)) elements.set(id, makeEl()); return elements.get(id); } },
    allyDrawEventGeneration: 3,
    allyDrawRecruitedThisEvent: false,
    allyDrawState: { drawing: true },
    allyDrawOnComplete: () => { state.complete++; },
    allyDrawOnRecruit: () => { state.recruit++; },
    allyDrawOnCancel: () => { state.cancel++; },
    closeConfirmDialog(id) { state.closedConfirms.push(id); },
  };
  ctx.document.getElementById('ally-draw-modal').classList.add('show');
  ctx.document.getElementById('ally-draw-reveal').classList.add('show');
  ctx.document.getElementById('ally-draw-form').style.display = 'none';
  const loaded = loadActualFunction('js/character-draw.ts', 'resetDrawAllyStateForSaveRestore', ctx);
  return { fn: loaded.invoke, state, ctx: loaded.context, elements };
}
try {
  const c = drawCtx();
  c.fn();
  check('置き換え前のモーダル・リビールは閉じ、フォーム表示は戻る',
    !c.elements.get('ally-draw-modal').classList.contains('show')
    && !c.elements.get('ally-draw-reveal').classList.contains('show')
    && c.elements.get('ally-draw-form').style.display === '');
  check('世代が進み、描画中状態は止まる(AI遅延応答・リビール確定を無効化する前提)',
    c.ctx.allyDrawEventGeneration === 4 && c.ctx.allyDrawState.drawing === false);
  check('完了・加入・キャンセルのコールバックは呼ばずに捨てる(使用済みフラグ・加入を持ち込まない)',
    c.state.complete === 0 && c.state.recruit === 0 && c.state.cancel === 0
    && c.ctx.allyDrawOnComplete === null && c.ctx.allyDrawOnRecruit === null
    && c.ctx.allyDrawOnCancel === null);
  check('消去・とじるの確認も畳む',
    c.state.closedConfirms.includes('ally-draw-clear-confirm')
    && c.state.closedConfirms.includes('ally-draw-close-confirm'));
} catch (e) {
  check('resetDrawAllyStateForSaveRestore が存在する', false, String(e && e.message || e));
}
check('復元処理がお絵かきの畳みを呼ぶ',
  save.includes('resetDrawAllyStateForSaveRestore'));
check('AI応答待ちのあと、世代が替わっていたら加入前に戻る',
  /await fetchDrawnAllyAiDescription[\s\S]{0,400}allyDrawEventGeneration/.test(draw));
check('誕生リビールの確定は世代が替わっていたら完了処理を呼ばない',
  draw.includes('revealGeneration !== allyDrawEventGeneration'));
check('紹介会話のあとの完了処理も世代で守る',
  /showDialogue\(outroLines[\s\S]{0,200}allyDrawEventGeneration/.test(draw));
check('AI待ち中の編集ロックが筆・太さにも効く',
  (draw.match(/isAllyDrawFinishing\(\)/g) || []).length >= 8
  && !draw.includes("if (isAllyDrawFinishing()) return;\n      if (isAllyDrawFinishing()) return;"));

console.log('\n[合成: 置き換えで畳み、確認・演出確定を持ち込まない]');
function fusionCtx() {
  const elements = new Map();
  const state = { closedConfirms: [], closedShop: 0, burstCancelled: 0, revealCancelled: 0, finalized: 0 };
  const ctx = {
    window: {},
    document: { getElementById(id) { if (!elements.has(id)) elements.set(id, makeEl()); return elements.get(id); } },
    fusionStateGeneration: 5,
    fusionCandidates: [{ name: '旧A' }],
    fusionSelectedA: { name: '旧A' },
    fusionSelectedB: { name: '旧B' },
    fusionShopUiReady: true,
    fusionShopScreenEl: makeEl(),
    showFusionRevealAnimation: Object.assign(function () {}, {
      _burstTimer: { cancel() { state.burstCancelled++; } },
      _revealTimer: { cancel() { state.revealCancelled++; } },
    }),
    closeConfirmDialog(id) { state.closedConfirms.push(id); },
    closeFusionShop() { state.closedShop++; },
  };
  ctx.fusionShopScreenEl.style.display = 'block';
  const revealModal = ctx.document.getElementById('fusion-reveal-modal');
  revealModal.classList.add('show');
  const closeBtn = ctx.document.getElementById('btn-fusion-reveal-close');
  closeBtn._onFusionRevealClose = () => { state.finalized++; };
  const loaded = loadActualFunction('js/island-fusion.ts', 'resetFusionShopForSaveRestore', ctx);
  return { fn: loaded.invoke, state, ctx: loaded.context, elements, closeBtn };
}
try {
  const c = fusionCtx();
  c.fn();
  check('世代が進み、選択・候補は捨てる(置き換え前の2体を消費しない前提)',
    c.ctx.fusionStateGeneration === 6 && c.ctx.fusionSelectedA === null
    && c.ctx.fusionSelectedB === null && c.ctx.fusionCandidates.length === 0);
  check('合成屋は閉じ、入店・実行の確認も畳む',
    c.state.closedShop === 1
    && c.state.closedConfirms.includes('fusion-shop')
    && c.state.closedConfirms.includes('fusion-execute'));
  check('演出モーダルは閉じ、タイマーと確定処理は捨てる(結果発表・保存を持ち込まない)',
    !c.elements.get('fusion-reveal-modal').classList.contains('show')
    && c.state.burstCancelled === 1 && c.state.revealCancelled === 1
    && c.closeBtn._onFusionRevealClose === undefined && c.state.finalized === 0);
} catch (e) {
  check('resetFusionShopForSaveRestore が存在する', false, String(e && e.message || e));
}
check('復元処理が合成屋の畳みを呼ぶ',
  save.includes('resetFusionShopForSaveRestore'));
check('合成の実行・確認確定は解放済みで開いている間だけ成立する',
  (fusion.match(/isFusionShopUnlocked\(\)/g) || []).length >= 3);
check('演出タイマー・確定処理は世代が替わっていたら表示・保存を持ち込まない',
  fusion.includes('fusionStateGeneration')
  && /finalizeFusionResult[\s\S]{0,600}fusionStateGeneration/.test(fusion));

console.log('\n[不変条件: AI上限・送信範囲・合成消費]');
check('AIへ送る絵は256px上限で、名前などの個人情報は送らない',
  draw.includes('const maxSide = 256')
  && draw.includes("{ imageBase64: base64 }")
  && !draw.includes('imageBase64: base64, name'));
check('429は1日5回上限として分けて表示し、ルール方式へ戻る',
  draw.includes('result.status === 429') && draw.includes('今日のAI評価は上限（1日5回）'));
check('強さはルール計算(calcRecruitStats)のまま',
  draw.includes('calcRecruitStats(effectiveBaseHp, false)'));
check('合成候補は主人公・タケオ・桜餅・ムキムキマン・お絵かき味方を除く(周DMでムキムキマン追加)',
  fusion.includes('!f.isTrainer && !f.isTakeoAlly && !f.isSweetPotatoAlly && !f.isMukimukiAlly && !f.isDrawnAlly'));
check('合成結果は解放済みステージの種族から選ぶ',
  fusion.includes('STAGES.filter(s => s.unlocked)'));
check('このテストがpackage.jsonのtestに登録されている',
  (pkg.scripts.test || '').includes('test_audit_cv_draw_fusion_restore_1226.js'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
