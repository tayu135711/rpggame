// test_stage17_gate_guide_1223.js — S17門前の回復薬案内 (2026/12/23)
// 菌王は4形態+覚醒回復の長丁場(sim: 薬6個48.8% / 12個53.0%)のため、
// ステージ17だけ回復薬1〜11個で「多めが安心」を1行追加する。
// 0個は既存行のみ(重複なし)、12個以上・他ステージでは出さない。
// 数値・判定・報酬・解放・セーブ形式は変えない案内だけの追加。
// 実行方法: node test/test_stage17_gate_guide_1223.js
const { loadActualFunction } = require('./actual_logic_loader');

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}

const NEW_LINE = '💊 菌王は長丁場。回復薬は多めが安心';

// showGateConfirm 実関数を、門前警告だけが決まる最小の状態で走らせる。
// 編成(ボス級+回復役)・Lv・かびは足りている状態に固定し、薬の数だけ変える。
function runGate({ stageNo = 17, consumables = {} } = {}) {
  const dialogs = [];
  const gate = {
    kind: 'boss',
    label: 'ボスの間へ すすみますか？',
    desc: 'この先に入ると、たおすまで もどれません',
    nextAction: () => {},
  };
  const strongHealer = {
    name: 'ボス級の仲間', level: 90, hp: 100,
    typeRef: { name: 'ボス級の仲間', bodySlam: true },
    skillProfile: { role: 'heal', name: '回復とくぎ' },
  };
  const fn = loadActualFunction('js/main.ts', 'showGateConfirm', {
    bossGate: gate,
    currentStageNo: stageNo,
    TRAINER: { name: '主人公', level: 90, hp: 100 },
    party: [strongHealer],
    storyFlags: {},
    takeoRecruited: false,
    isStageCleared: () => false,
    getStageLevelInfo: () => ({ recommended: 90 }),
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
  return dialogs;
}

function prepDialog(dialogs) {
  return dialogs.find((d) => d.id === 'boss-gate-prep-warning') || null;
}

console.log('--- S17: 回復薬1〜11個で案内が出る ---');
for (const n of [1, 6, 11]) {
  const d = prepDialog(runGate({ consumables: { potion: n, revive: 1 } }));
  check(`S17・回復薬${n}個で「菌王は長丁場」が出る`,
    !!d && d.message.includes(NEW_LINE), d ? d.message : '警告なし');
}
{
  // 回復薬は種類の合計で数える(きずぐすり6+上位5=11個でも出る)
  const d = prepDialog(runGate({ consumables: { potion: 6, potionM: 5, revive: 1 } }));
  check('S17・回復薬の合計11個(種類をまたいでも)で出る',
    !!d && d.message.includes(NEW_LINE), d ? d.message : '警告なし');
}
{
  const d = prepDialog(runGate({ consumables: { potion: 5, revive: 0 } }));
  check('S17・回復薬5個+ふっかつ0個では両方の行が出る(複数行でも1回にまとまる)',
    !!d && d.message.includes(NEW_LINE) && d.message.includes('✨ ふっかつのくすりが ない'),
    d ? d.message : '警告なし');
  check('初期選択は「引き返す」で決定キーも追従する',
    !!d && d.initialFocus === 'no' && d.keyboardFollowsFocus === true
      && d.yesLabel === 'すすむ' && d.noLabel === '引き返す');
}

console.log('--- S17: 0個は既存行のみ・12個以上は出ない ---');
{
  const d = prepDialog(runGate({ consumables: { potion: 0, revive: 1 } }));
  check('S17・回復薬0個は既存行だけで新行を重複させない',
    !!d && d.message.includes('💊 回復のくすりが ない') && !d.message.includes(NEW_LINE),
    d ? d.message : '警告なし');
}
{
  const d = prepDialog(runGate({ consumables: { potion: 0, revive: 0 } }));
  check('S17・回復もふっかつも0個は合体行だけで新行を重複させない',
    !!d && d.message.includes('💊 回復と ふっかつのくすりが ない') && !d.message.includes(NEW_LINE),
    d ? d.message : '警告なし');
}
for (const n of [12, 42]) {
  const dialogs = runGate({ consumables: { potion: n, revive: 1 } });
  check(`S17・回復薬${n}個では準備不足警告自体が出ない(通常の門確認へ)`,
    !prepDialog(dialogs) && dialogs.length === 1
      && dialogs[0].message.includes('ボスの間へ すすみますか？'),
    JSON.stringify(dialogs.map((d) => d.message)));
}
{
  const dialogs = runGate({ consumables: { potion: 6, potionM: 6, revive: 1 } });
  check('S17・回復薬の合計12個(種類をまたいでも)では出ない',
    !prepDialog(dialogs), JSON.stringify(dialogs.map((d) => d.message)));
}

console.log('--- 他ステージでは出ない ---');
for (const stageNo of [16, 12, 1]) {
  const dialogs = runGate({ stageNo, consumables: { potion: 1, revive: 1 } });
  check(`S${stageNo}・回復薬1個でも新行は出ない`,
    !dialogs.some((d) => d.message.includes(NEW_LINE)),
    JSON.stringify(dialogs.map((d) => d.message)));
}
{
  // 他ステージで薬0個の既存警告は従来どおり(横展開で壊していない)
  const d = prepDialog(runGate({ stageNo: 16, consumables: { potion: 0, revive: 1 } }));
  check('S16・回復薬0個の既存警告は従来どおり出る',
    !!d && d.message.includes('💊 回復のくすりが ない') && !d.message.includes(NEW_LINE),
    d ? d.message : '警告なし');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
