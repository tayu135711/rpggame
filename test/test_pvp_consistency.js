/**
 * test_pvp_consistency.js — 対戦 (PvP) の整合性修正の検証 (2026/12/05 追加)
 *
 * 対象: 2026/12/05 の対戦監査 (~/workspace/pvp-audit.md) で見つかった不整合・粗さの修正。
 *  - 受信チーム情報の上限チェック (pvpReadRemoteTeam を実物ソースで実行して検証)
 *  - ボス級の第2のとくぎ (属性とくぎ) の持ち込みと、とくぎパネルの流用 (ソース照合)
 *  - 「left」を伴わない切断で中断の結果画面まで進むこと (ソース照合)
 *  - 部屋コードのコピーボタン (index.html / ソース照合)
 * ラウンド上限の決着ルールと とくぎ倍率の共通定数は test_pvp_battle.js 側で検証する。
 *
 * 実行: node test/test_pvp_consistency.js
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('rolldown/experimental');

const ROOT = path.join(__dirname, '..');
const pvpBattleSource = fs.readFileSync(path.join(ROOT, 'js', 'pvp-battle.ts'), 'utf8');
const onlineRoomSource = fs.readFileSync(path.join(ROOT, 'js', 'online-room.ts'), 'utf8');
const indexSource = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

/* ---------- online-room.ts を最小の DOM スタブで読み込み、検証関数を取り出す ---------- */
const documentStub = {
  getElementById: () => null,
  createComment: (text) => ({ text }),
  createElement: () => { throw new Error('not used in this test'); },
};
const context = {
  document: documentStub,
  window: {},
  console,
  ELEMENT_AFFINITY: {
    fire: { nature: 1.5, water: 0.5 },
    water: { fire: 1.5, nature: 0.5 },
    nature: { water: 1.5, fire: 0.5 },
    light: { dark: 1.5 },
    dark: { light: 1.5 },
  },
  ELEMENT_ATK_STAB: 1.25,
  DEFEND_DAMAGE_REDUCTION: 0.5,
  SKILL_ATTACK_POWER_BONUS: 1.3,
};
vm.createContext(context);
vm.runInContext(
  `${transformSync('pvp-battle.ts', pvpBattleSource).code}\n`
  + `${transformSync('online-room.ts', onlineRoomSource).code}\n`
  + 'this.api = { pvpReadRemoteTeam };',
  context,
);
const { pvpReadRemoteTeam } = context.api;
assert.equal(typeof pvpReadRemoteTeam, 'function', 'pvpReadRemoteTeam を実物から読み込めた');

/* ---------- 受信チーム情報の上限チェック ---------- */
function remoteFighter(overrides = {}) {
  return {
    name: 'あいてキャラ',
    element: 'fire',
    hp: 100,
    maxHp: 100,
    mp: 30,
    maxMp: 30,
    atk: 50,
    spd: 10,
    critChance: 0,
    skills: [],
    model: { kind: 'generic', color: 0x123456 },
    ...overrides,
  };
}
function remoteTeam(fighters) {
  return { name: 'あいて', fighters };
}

// 正規編成の実測最大 (2026/12/05 実測) はすべて通る
{
  const legitMax = remoteTeam([
    remoteFighter({ hp: 845, maxHp: 845, atk: 298, mp: 208, maxMp: 208, skills: [
      { id: 'ひっさつ', name: 'ひっさつ', element: 'fire', dmgMult: 1, critChance: 0, mpCost: 12, role: 'attack', targetMode: 'enemy' },
      { id: 'だいばくはつ', name: 'だいばくはつ', element: 'fire', dmgMult: 1.15, critChance: 0, mpCost: 12, role: 'attack', targetMode: 'enemy' },
    ] }),
    remoteFighter({ hp: 700, maxHp: 700, atk: 250, skills: [
      { id: '進化技', name: '進化技', element: 'nature', dmgMult: 2.2, critChance: 0.5, mpCost: 15, role: 'attack', targetMode: 'enemy' },
    ] }),
    remoteFighter(),
    remoteFighter(),
  ]);
  const team = pvpReadRemoteTeam(legitMax);
  assert.equal(team.fighters.length, 4, '正規の最大編成 (4体) は通る');
  assert.equal(team.fighters[0].skills.length, 2, '技2つ (ひっさつ+属性とくぎ) は通る');
}

// 上限ちょうどの値は通る
{
  const atCap = remoteTeam([remoteFighter({
    hp: 3000, maxHp: 3000, atk: 1000, spd: 1000, mp: 400, maxMp: 400,
    skills: [{ id: 's', name: 's', element: 'fire', dmgMult: 5, critChance: 1, mpCost: 100, role: 'attack', targetMode: 'enemy' }],
  })]);
  assert.equal(pvpReadRemoteTeam(atCap).fighters.length, 1, '上限ちょうどの値は通る');
}

// 上限を超える値はすべて弾く
const overCases = [
  ['体数 5', remoteTeam([remoteFighter(), remoteFighter(), remoteFighter(), remoteFighter(), remoteFighter()])],
  ['最大HP 3001', remoteTeam([remoteFighter({ hp: 3001, maxHp: 3001 })])],
  ['攻撃力 1001', remoteTeam([remoteFighter({ atk: 1001 })])],
  ['すばやさ 1001', remoteTeam([remoteFighter({ spd: 1001 })])],
  ['最大MP 401', remoteTeam([remoteFighter({ mp: 401, maxMp: 401 })])],
  ['技 5つ', remoteTeam([remoteFighter({
    skills: [0, 1, 2, 3, 4].map((i) => ({ id: `s${i}`, name: `s${i}`, element: 'fire', dmgMult: 1, critChance: 0, mpCost: 1 })),
  })])],
  ['技倍率 5.01', remoteTeam([remoteFighter({
    skills: [{ id: 's', name: 's', element: 'fire', dmgMult: 5.01, critChance: 0, mpCost: 1 }],
  })])],
  ['技MPコスト 101', remoteTeam([remoteFighter({
    skills: [{ id: 's', name: 's', element: 'fire', dmgMult: 1, critChance: 0, mpCost: 101 }],
  })])],
];
for (const [label, data] of overCases) {
  assert.throws(() => pvpReadRemoteTeam(data), /正しくありません/, `上限超過を弾く: ${label}`);
}

/* ---------- ソース照合: 第2のとくぎ・パネル・切断・コピーボタン ---------- */
assert.match(onlineRoomSource, /getFighterSecondSkillInfo/,
  'ボス級の第2のとくぎ (属性とくぎ) を対戦チームに読み込む');
assert.match(onlineRoomSource, /getElementById\('skill-panel'\)/,
  '通常戦闘のとくぎパネルを対戦でも使う');
assert.match(onlineRoomSource, /function pvpToggleSkillPanel/, 'とくぎボタンでパネルを開く');
assert.match(onlineRoomSource, /function pvpUseSelectedSkill/, 'パネルの「つかう」で技を確定する');
assert.match(onlineRoomSource, /対戦では単体扱いが仕様|対戦では てき1体が 対象/,
  '全体攻撃が対戦では単体仕様である旨が明記されている');
{
  const closeStart = onlineRoomSource.indexOf("addEventListener('close'");
  assert.ok(closeStart >= 0, 'ソケット close ハンドラがある');
  const closeBlock = onlineRoomSource.slice(closeStart, closeStart + 1600);
  assert.match(closeBlock, /if \(pvpBattleState\) \{\s*pvpFinish\('通信が切れました。対戦を中止しました。'\)/,
    '「left」を伴わない切断でも、対戦中なら中断の結果画面まで進む');
}
assert.match(indexSource, /id="pvp-copy-code"/, '部屋コードのコピーボタンが画面にある');
assert.match(onlineRoomSource, /function pvpCopyRoomCode/, 'コピーボタンの処理がある');
assert.match(onlineRoomSource, /navigator\.clipboard\.writeText/, 'Clipboard API でコピーする');
assert.match(onlineRoomSource, /roundLimit/, 'ラウンド上限決着の結果表示がある');
assert.match(onlineRoomSource, /ラウンド上限！/, '結果表示にラウンド上限の旨が出る');

/* ---------- 補助技の受信検証 (2026/12/07) ---------- */
{
  // 補助技 (全体回復・蘇生・バフ・デバフ・挑発) は上限内であれば通る
  const supportTeam = remoteTeam([remoteFighter({
    skills: [
      { id: 'いやしのしずく', name: 'いやしのしずく', element: 'water', dmgMult: 0, critChance: 0, mpCost: 9, role: 'heal', targetMode: 'allyAll', healPct: 0.32 },
      { id: 'せいなるひかり', name: 'せいなるひかり', element: 'light', dmgMult: 0, critChance: 0, mpCost: 13, role: 'revive', targetMode: 'faintedAll', revivePct: 0.55 },
      { id: 'のろいのことば', name: 'のろいのことば', element: 'dark', dmgMult: 0, critChance: 0, mpCost: 9, role: 'debuff', targetMode: 'enemy', atkDebuffMult: 0.6, debuffTurns: 2, hitRate: 0.85 },
      { id: '挑発', name: '挑発', element: 'nature', dmgMult: 0, critChance: 0, mpCost: 6, role: 'taunt', targetMode: 'self', tauntTurns: 2, selfDefBuffMult: 0.7 },
    ],
  })]);
  const team = pvpReadRemoteTeam(supportTeam);
  assert.equal(team.fighters[0].skills.length, 4, '補助技4つは通る');
  assert.equal(team.fighters[0].skills[0].healPct, 0.32, '回復割合がそのまま届く');
  assert.equal(team.fighters[0].skills[2].targetMode, 'enemy', '対象の種類がそのまま届く');
}
const supportOverCases = [
  ['回復割合 1.01', { role: 'heal', targetMode: 'allyAll', healPct: 1.01 }],
  ['蘇生割合 -0.1', { role: 'revive', targetMode: 'fainted', revivePct: -0.1 }],
  ['攻撃バフ 3.01', { role: 'buff', targetMode: 'allyAll', atkBuffMult: 3.01, buffTurns: 3 }],
  ['防御バフ 2.01', { role: 'buff', targetMode: 'ally', defBuffMult: 2.01, buffTurns: 3 }],
  ['バフターン 11', { role: 'buff', targetMode: 'allyAll', atkBuffMult: 1.4, buffTurns: 11 }],
  ['攻撃デバフ 1.2', { role: 'debuff', targetMode: 'enemy', atkDebuffMult: 1.2, debuffTurns: 2 }],
  ['命中率 1.01', { role: 'debuff', targetMode: 'enemy', atkDebuffMult: 0.6, hitRate: 1.01 }],
  ['毒割合 0.51', { role: 'debuff', targetMode: 'enemy', poisonChance: 0.5, poisonPct: 0.51 }],
  ['役割と対象の不整合 (回復なのに敵対象)', { role: 'heal', targetMode: 'enemy', healPct: 0.3 }],
  ['役割と対象の不整合 (蘇生なのに味方対象)', { role: 'revive', targetMode: 'ally', revivePct: 0.5 }],
  ['役割なし', { targetMode: 'enemy' }],
  ['対象の種類なし', { role: 'attack' }],
  ['数値でない回復割合', { role: 'heal', targetMode: 'ally', healPct: '0.3' }],
];
for (const [label, extra] of supportOverCases) {
  const data = remoteTeam([remoteFighter({
    skills: [{ id: 's', name: 's', element: 'water', dmgMult: 0, critChance: 0, mpCost: 5, ...extra }],
  })]);
  assert.throws(() => pvpReadRemoteTeam(data), /正しくありません/, `補助技の不正値を弾く: ${label}`);
}
assert.match(onlineRoomSource, /const PVP_VERSION = 2;/, '補助技対応で通信バージョンが上がっている');
assert.match(onlineRoomSource, /function pvpSkillTargetMode/, '技の役割から対象の種類を決める処理がある');
assert.doesNotMatch(onlineRoomSource, /candidate\.role !== 'attack'/, '攻撃技だけに絞る旧制限が残っていない');
assert.match(onlineRoomSource, /function pvpPickAllyTarget/, '味方対象の技の対象選択がある');
assert.match(onlineRoomSource, /function pvpAutoPickForced/, '行動できない味方の自動処理がある');

console.log('PvP consistency tests passed');
