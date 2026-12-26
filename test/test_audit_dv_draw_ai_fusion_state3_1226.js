/*
  周DV: お絵かき味方・AI生成・食材合成の状態遷移 3巡目
  (セーブ置き換え境界＋終了後復帰。周CV/DM/AYの続き)
  - AI待ち中にセーブが置き換わったら、編集ロック(できた！/名前/消去/
    とじる/undo/redo)が置き換え後の冒険へ残らないか。置き換え前の
    完成処理の finally が、置き換え後に始めた新しいお絵かきの
    AI待ちロックを途中で外さないか
  - AIが付けた名前にも、手入力と同じ予約名(タケオ/桜餅/スイートポテト)
    ガードが効くか(本物と表示上ごっちゃにしない)
  - 合成・AI上限・送信範囲・解放条件・セーブ形式は不変。実Geminiは
    呼ばない(モック・コード読みのみ)
  実行方法: node test/test_audit_dv_draw_ai_fusion_state3_1226.js
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const draw = read('js/character-draw.ts');
const fusion = read('js/island-fusion.ts');
const save = read('js/save.ts');
const party = read('js/party.ts');
const shop = read('js/island-shop.ts');
const story = read('js/story.ts');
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
    textContent: '', innerHTML: '', dataset: {}, disabled: false, value: '',
    classList: {
      add: (...n) => n.forEach(x => classes.add(x)),
      remove: (...n) => n.forEach(x => classes.delete(x)),
      contains: (n) => classes.has(n),
      toggle: (n, force) => { if (force) classes.add(n); else classes.delete(n); },
    },
    setAttribute(k, v) { this[k] = v; },
  };
};
function slice(src, from, to) {
  const a = src.indexOf(from); const b = src.indexOf(to, a + 1);
  return a >= 0 && b > a ? src.slice(a, b) : '';
}

console.log('\n[お絵かき: AI待ち中の置き換えで編集ロックを持ち込まない]');
function drawCtx() {
  const elements = new Map();
  const el = (id) => {
    if (!elements.has(id)) elements.set(id, makeEl());
    return elements.get(id);
  };
  // AI待ち中(doneBtnクリック直後)の状態を再現する
  const doneBtn = el('btn-ally-draw-done');
  doneBtn.dataset.finishing = '1';
  doneBtn.disabled = true;
  doneBtn.textContent = 'AIが絵をみてるよ……';
  el('ally-draw-name-input').disabled = true;
  el('ally-draw-name-input').value = 'まえのなまえ';
  el('btn-ally-draw-clear').disabled = true;
  el('btn-ally-draw-close').disabled = true;
  el('btn-ally-draw-undo').disabled = true;
  el('btn-ally-draw-redo').disabled = true;
  el('ally-draw-modal').classList.add('show');
  const ctx = {
    window: {},
    document: { getElementById: el },
    allyDrawEventGeneration: 3,
    allyDrawRecruitedThisEvent: false,
    allyDrawState: { drawing: false, drawnLength: 500, strokeCount: 4 },
    allyDrawUndoStack: [{ drawnLength: 100 }],
    allyDrawRedoStack: [{ drawnLength: 200 }],
    allyDrawOnComplete: () => {},
    allyDrawOnRecruit: () => {},
    allyDrawOnCancel: () => {},
    closeConfirmDialog() {},
  };
  const loaded = loadActualFunction('js/character-draw.ts', 'resetDrawAllyStateForSaveRestore', ctx);
  return { fn: loaded.invoke, ctx: loaded.context, elements };
}
try {
  const c = drawCtx();
  c.fn();
  const doneBtn = c.elements.get('btn-ally-draw-done');
  check('置き換えで「できた！」のAI待ちロックと表示が戻る',
    doneBtn.dataset.finishing !== '1' && doneBtn.disabled === false
    && doneBtn.textContent === 'できた！',
    `finishing=${doneBtn.dataset.finishing} disabled=${doneBtn.disabled} label=${doneBtn.textContent}`);
  check('名前・消去・とじるのロックが戻り、前の名前は残らない',
    c.elements.get('ally-draw-name-input').disabled === false
    && c.elements.get('ally-draw-name-input').value === ''
    && c.elements.get('btn-ally-draw-clear').disabled === false
    && c.elements.get('btn-ally-draw-close').disabled === false);
  check('前の描画履歴(undo/redo・長さ・ストローク)は捨て、ボタンは無効に戻る',
    c.ctx.allyDrawUndoStack.length === 0 && c.ctx.allyDrawRedoStack.length === 0
    && c.ctx.allyDrawState.drawnLength === 0 && c.ctx.allyDrawState.strokeCount === 0
    && c.elements.get('btn-ally-draw-undo').disabled === true
    && c.elements.get('btn-ally-draw-redo').disabled === true);
} catch (e) {
  check('resetDrawAllyStateForSaveRestore が存在する', false, String(e && e.message || e));
}
check('置き換え前の完成処理 finally は世代が替わっていたら新しいロックを外さない',
  /finishingGeneration\s*!==\s*allyDrawEventGeneration/.test(
    slice(draw, 'void finishCharacterDraw().finally', '})();')));
check('共通入口にお絵かき・合成の畳みが登録されている',
  save.includes('resetDrawAllyStateForSaveRestore')
  && save.includes('resetFusionShopForSaveRestore'));

console.log('\n[AI生成: 予約名・送信範囲・上限]');
try {
  const loaded = loadActualFunction('js/character-draw.ts', 'isReservedDrawnAllyName', {});
  check('予約名(タケオ/桜餅/スイートポテト)を判定する',
    loaded.invoke('タケオ') === true && loaded.invoke('桜餅') === true
    && loaded.invoke('スイートポテト') === true);
  check('通常の名前は予約名にしない',
    loaded.invoke('ぷにあくあ') === false && loaded.invoke('') === false);
} catch (e) {
  check('isReservedDrawnAllyName が存在する', false, String(e && e.message || e));
}
check('手入力とAI名の両方に予約名ガードが効く',
  (draw.match(/isReservedDrawnAllyName\(/g) || []).length >= 2);
check('AIへ送る絵は256px上限で、名前などの個人情報は送らない',
  draw.includes('const maxSide = 256')
  && draw.includes('{ imageBase64: base64 }')
  && !draw.includes('imageBase64: base64, name'));
check('クライアントはAIデザイン生成(design API)を呼ばない(互換残置のまま)',
  !draw.includes('/design'));
check('429は1日5回上限として分け、失敗時はルール方式へ戻る',
  draw.includes('result.status === 429') && draw.includes('今日のAI評価は上限（1日5回）'));
check('強さはルール計算(calcRecruitStats)のまま',
  draw.includes('calcRecruitStats(effectiveBaseHp, false)'));

console.log('\n[合成・終了後復帰の不変条件]');
check('合成候補は主人公・タケオ・桜餅・ムキムキマン・お絵かき味方を除く(周DMのまま)',
  fusion.includes('!f.isTrainer && !f.isTakeoAlly && !f.isSweetPotatoAlly && !f.isMukimukiAlly && !f.isDrawnAlly'));
check('合成結果は解放済みステージの種族から選ぶ(プール空フォールバックは判断待ちのまま)',
  fusion.includes('STAGES.filter(s => s.unlocked)'));
check('加入した味方の追従モデルは主人公の向きにそろえて置く',
  slice(party, 'function addFieldFollower', 'function refreshFieldFollowerModel')
    .includes('m.rotation.y = angle'));
check('店主ムキムキマンの待機は腕・頭・上下動を毎フレーム基準へ戻す',
  slice(shop, 'function updateMukimukiShopIdle', 'function resizeDiamondShopCanvas')
    .includes('npc.userData.armR.rotation.x')
  && slice(shop, 'function updateMukimukiShopIdle', 'function resizeDiamondShopCanvas')
    .includes('mukimukiHead.rotation.x'));
check('紹介会話の終了で話者の姿勢を待機へ戻す',
  story.includes('restoreDialogueSpeakerPose(dialogueSpeakerModel)'));
check('このテストがpackage.jsonのtestに登録されている',
  (pkg.scripts.test || '').includes('test_audit_dv_draw_ai_fusion_state3_1226.js'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
