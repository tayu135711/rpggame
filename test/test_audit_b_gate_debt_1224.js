// test_audit_b_gate_debt_1224.js — 規律全体チェック周B(2026/12/24)
// 「終わったあと」の表示・入力の食い違い:
// 1) 試練挑戦(鳥居・島EX選択)に準備不足警告が無かった
// 2) EX7体目でステージ11が開いても解放演出の見張りが始まらなかった
// 3) 村・屋台でツケ上限到達後の残り表示が消え、99こ上限も超えて買えた
// 4) 警告ダイアログでフォーカスが外れると決定キーが「すすむ」になっていた
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}

function runGate({ gate, stageNo = 10, consumables = {}, partyMembers, trainerLv = 5 }) {
  const dialogs = [];
  let actionRan = false;
  gate.nextAction = () => { actionRan = true; };
  const fn = loadActualFunction('js/main.ts', 'showGateConfirm', {
    bossGate: gate,
    currentStageNo: stageNo,
    TRAINER: { name: '主人公', level: trainerLv, hp: 100 },
    party: partyMembers || [{ name: '仲間', level: 5, hp: 100, molded: true }],
    storyFlags: {},
    takeoRecruited: false,
    isStageCleared: () => false,
    getStageLevelInfo: (n) => ({ recommended: n === 9 ? 45 : n === 17 ? 90 : 10 }),
    openConfirmDialog: (opts) => { dialogs.push(opts); return true; },
    window: {
      consumables,
      isFoodPoisonActive: () => false,
      getFreshnessStatus: () => 'FRESH',
      isBossSpeciesForCapture: () => false,
      getFighterSkillInfo: (f) => f.skillProfile || null,
      getFighterSecondSkillInfo: () => null,
      isStage12TakeoGuestAllowed: () => false,
    },
  }).invoke;
  fn();
  return { dialogs, actionRan: () => actionRan };
}
const prep = (d) => d.find((x) => x.id === 'boss-gate-prep-warning') || null;

console.log('--- 試練挑戦の門前警告 ---');
{
  const { dialogs } = runGate({
    gate: { kind: 'altar', altarAction: 'challenge', altarBaseStage: 9, label: 'いどみますか？', desc: 'x' },
    consumables: { potion: 0, revive: 0 },
  });
  const d = prep(dialogs);
  check('鳥居の挑戦で準備不足警告が出る', !!d, JSON.stringify(dialogs.map((x) => x.id)));
  check('推奨Lvは素のステージ9基準(45)', !!d && d.message.includes('推奨Lv.45'), d && d.message);
  check('回復・ふっかつ・かびがまとめて出る',
    !!d && d.message.includes('回復と ふっかつのくすりが ない') && d.message.includes('かびて弱い'));
  check('初期選択は引き返す+決定キー追従', !!d && d.initialFocus === 'no' && d.keyboardFollowsFocus === true);
}
{
  // 解放だけ(戦闘なし)は従来どおり警告なしで最終確認へ
  const { dialogs } = runGate({
    gate: { kind: 'altar', altarAction: 'unlock', altarBaseStage: 9, label: 'かいほうしますか？', desc: 'x' },
    consumables: { potion: 0, revive: 0 },
  });
  check('解放だけでは準備不足警告を出さない', !prep(dialogs) && dialogs.length === 1);
}
{
  // 島EX選択(skipFinalConfirm): 足りていれば警告も最終確認もなく即挑戦
  const strong = { name: '仲間', level: 50, hp: 100 };
  const r = runGate({
    gate: { kind: 'altar', altarAction: 'challenge', altarBaseStage: 9, skipFinalConfirm: true, label: '', desc: '' },
    consumables: { potion: 3, revive: 1 }, partyMembers: [strong], trainerLv: 50,
  });
  check('島EX選択・準備OKなら即挑戦(ダイアログなし)', r.dialogs.length === 0 && r.actionRan());
}
{
  // 島EX選択: 警告で引き返したら挑戦しない(選択画面が残る前提)
  const r = runGate({
    gate: { kind: 'altar', altarAction: 'challenge', altarBaseStage: 9, skipFinalConfirm: true, label: '', desc: '' },
    consumables: { potion: 0, revive: 0 },
  });
  const d = prep(r.dialogs);
  if (d) d.onNo();
  check('島EX選択・警告で引き返すと挑戦しない', !!d && !r.actionRan());
}
{
  // 直前ステージが17でも、EX挑戦で菌王の長丁場案内を誤って出さない
  const { dialogs } = runGate({
    gate: { kind: 'altar', altarAction: 'challenge', altarBaseStage: 9, label: 'いどみますか？', desc: 'x' },
    stageNo: 17, consumables: { potion: 3, revive: 0 },
  });
  const d = prep(dialogs);
  check('EX挑戦で菌王案内を出さない', !d || !d.message.includes('菌王は長丁場'), d && d.message);
}
{
  // 通常ボス門の回帰: S17長丁場案内は従来どおり
  const strongHealer = {
    name: 'ボス級の仲間', level: 90, hp: 100,
    typeRef: { name: 'ボス級の仲間', bodySlam: true },
    skillProfile: { role: 'heal', name: '回復とくぎ' },
  };
  const { dialogs } = runGate({
    gate: { kind: 'boss', label: 'ボスの間へ', desc: 'x' },
    stageNo: 17, consumables: { potion: 5, revive: 1 },
    partyMembers: [strongHealer], trainerLv: 90,
  });
  const d = prep(dialogs);
  check('通常門S17の長丁場案内は従来どおり', !!d && d.message.includes('菌王は長丁場'));
}

console.log('--- 解放演出の見張り ---');
{
  const ex = read('js/maze-stage10.ts');
  const seg = ex.slice(ex.indexOf('function runExBossVictorySequence'), ex.indexOf('window.setupStage10'));
  check('EX7体目の解放で見張りを始める', seg.includes('sailOnStageUnlocked'));
  check('鳥居が素のステージ番号を渡す', ex.includes('altarBaseStage: ex.baseStage'));
  const isl = read('js/island-stage.ts');
  check('島EX選択が門前警告を通す', isl.includes('skipFinalConfirm: true') && isl.includes('altarBaseStage: exDef ? exDef.baseStage'));
  check('補い解放(後半・試練・付け替え)でも見張りを始める',
    (isl.match(/sailOnStageUnlocked/g) || []).length >= 3);
  check('警告中のEscapeで選択画面を閉じない',
    isl.includes('if (isSelectScreenActionBlocked()) return;')
    && isl.includes("typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen")); // 周CN: 共通ガード化(会話中も含む)
}

console.log('--- ツケ上限・99こ上限(村・屋台) ---');
{
  const vt = read('js/village-town.ts');
  check('村: ツケ上限の表示がある', vt.includes('（ツケ上限）') && vt.includes('ツケの上限に 達しているよ'));
  check('村: 99こ上限で買えない(5こセット含む)', vt.includes('stock.current + stock.gain > 99')
    && vt.includes("w.key === 'potion5'"));
  const mk = read('js/maze-stage14-16.ts');
  const render = mk.slice(mk.indexOf('function renderMarketStallModal'), mk.indexOf('function marketStallReducedMotion'));
  check('屋台: ツケ上限の表示がある', render.includes('（ツケ上限）'));
  check('屋台: 99こ上限で買えない', render.includes('stockNow >= 99') && mk.includes('stockBuy >= 99'));
}

console.log('--- 警告ダイアログの決定キー ---');
{
  const cd = read('js/confirm-dialog.ts');
  const seg = cd.slice(cd.indexOf("if (key === 'arrowleft'")); // 周Dで通常確認と統一
  check('フォーカス喪失時の決定は安全側(no)', seg.includes('document.activeElement === btnConfirmDialogYes ? confirmDialogYesCallback')
    && seg.includes('confirmDialogKeyboardFollowsFocus ? confirmDialogNoCallback')) ;
  check('矢印キーは引き返す位置から数える', seg.includes('confirmDialogKeyboardFollowsFocus ? btnConfirmDialogNo : btnConfirmDialogYes'));
}

check('npm test チェーンに登録されている', read('package.json').includes('node test/test_audit_b_gate_debt_1224.js'));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
