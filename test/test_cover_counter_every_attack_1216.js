/*
  かばう反撃の頻度・モーション(2026/12/16 ユーザー最新指示)の回帰テスト
  ・反撃できるかばうは敵が攻撃してくるごとに反撃する
  ・1回の攻撃行動につき1回まで(多段ヒット・全体集約・追撃込みで重ねない)
  ・反撃が反撃を呼ばない
  ・反撃できないかばうは反撃なし。かばう無しの反撃は従来どおり1ラウンド1回
  ・かばう反撃モーションはそのキャラの通常攻撃モーション
  ・協力・対戦でも同じ頻度(全体集約で人数分重ねない)
  ダメージ・反撃威力/条件(頻度以外)・攻撃時間・当たる瞬間は不変。
  実行方法: node test/test_cover_counter_every_attack_1216.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const strip = (p) => transformSync(p, read(p)).code;
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
function extractFunction(source, name) {
  const m = new RegExp(`function\\s+${name}\\s*\\(`).exec(source);
  if (!m) throw new Error(`function ${name} が見つからない`);
  let i = source.indexOf('{', m.index);
  let depth = 0, quote = null, esc = false, lineC = false, blockC = false;
  for (; i < source.length; i++) {
    const ch = source[i], nx = source[i + 1];
    if (lineC) { if (ch === '\n') lineC = false; continue; }
    if (blockC) { if (ch === '*' && nx === '/') { blockC = false; i++; } continue; }
    if (quote) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === quote) quote = null; continue; }
    if (ch === '/' && nx === '/') { lineC = true; i++; continue; }
    if (ch === '/' && nx === '*') { blockC = true; i++; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth++;
    if (ch === '}') { depth--; if (depth === 0) return source.slice(m.index, i + 1); }
  }
  throw new Error(`function ${name} の終端が見つからない`);
}

const partySrc = strip('js/party.ts');
const fxSrc = read('js/battle-effects.ts');
const uiSrc = read('js/battle-ui.ts');
const cmdSrc = read('js/battle-commands.ts');
const coopSrc = read('js/coop-battle.ts');
const pvpSrc = read('js/pvp-battle.ts');
const onlineSrc = read('js/online-room.ts');
const configSrc = read('js/config.ts');

const motionCalls = [];
const ctx = {
  window: {
    enemyMeshFor: () => null,
    updateHpBar: () => {}, updateAllyHpList: () => {},
    handleEnemyDefeated: () => {}, triggerFaintEffect: () => {},
    playCounterMotion: (mesh, target, opts) => { motionCalls.push(opts); return 1150; },
    showCounterDamagePopup: () => {},
  },
  log: () => {}, escapeHtml: (s) => s, findModelFor: () => null, console,
};
vm.createContext(ctx);
vm.runInContext([
  'let coverCounterActionSeq = 0;',
  extractFunction(partySrc, 'beginCoverCounterAction'),
  extractFunction(partySrc, 'claimCoverCounter'),
  extractFunction(partySrc, 'maybeCounterStanceAttack'),
  extractFunction(partySrc, 'maybeEnemyCounterStanceAttack'),
  'globalThis.__api = { beginCoverCounterAction, maybeCounterStanceAttack, maybeEnemyCounterStanceAttack };',
].join('\n'), ctx);
const api = ctx.__api;

// ---- 味方かばう+反撃: 攻撃行動ごとに1回、多段では重ねない ----
{
  motionCalls.length = 0;
  const ally = { name: 'ビッグクロー・カニマン', hp: 500, maxHp: 500, atk: 100, coverTurns: 3, counterStanceTurns: 3, counterMult: 0.7 };
  const enemy = { hp: 1000, maxHp: 1000, type: { name: 'てき' } };
  const action1 = api.beginCoverCounterAction();
  api.maybeCounterStanceAttack(ally, enemy, action1); // 1段目
  api.maybeCounterStanceAttack(ally, enemy, action1); // 多段2段目(同じ行動)
  api.maybeCounterStanceAttack(ally, enemy, action1); // 全体集約の残り分
  check('かばう反撃: 同じ攻撃行動では1回だけ(威力は従来どおり攻撃×0.7)',
    enemy.hp === 1000 - 70, `hp=${enemy.hp}`);
  const action2 = api.beginCoverCounterAction();
  api.maybeCounterStanceAttack(ally, enemy, action2); // 次の敵の攻撃
  check('かばう反撃: 次の攻撃でも反撃する(1ラウンド1回ではない)',
    enemy.hp === 1000 - 140, `hp=${enemy.hp}`);
  api.maybeCounterStanceAttack(ally, enemy); // 番号なし=新しい攻撃行動
  check('かばう反撃: 番号なしの判定は新しい攻撃として反撃する',
    enemy.hp === 1000 - 210, `hp=${enemy.hp}`);
  check('かばう反撃: モーションへ coverCounter が渡る',
    motionCalls.length === 3 && motionCalls.every(o => o && o.coverCounter === true),
    JSON.stringify(motionCalls));
}

// ---- かばう無しの反撃: 従来どおり1ラウンド1回 ----
{
  const ally = { name: 'パイナップル鎧武者', hp: 500, maxHp: 500, atk: 100, coverTurns: 0, counterStanceTurns: 3, counterMult: 0.7 };
  const enemy = { hp: 1000, maxHp: 1000, type: { name: 'てき' } };
  api.maybeCounterStanceAttack(ally, enemy, api.beginCoverCounterAction());
  api.maybeCounterStanceAttack(ally, enemy, api.beginCoverCounterAction());
  check('かばう無しの反撃: 1ラウンド1回のまま', enemy.hp === 1000 - 70, `hp=${enemy.hp}`);
}

// ---- 反撃できないかばう: 反撃なし ----
{
  const ally = { name: 'カニマン', hp: 500, maxHp: 500, atk: 100, coverTurns: 2, counterStanceTurns: 0, counterMult: 0.7 };
  const enemy = { hp: 1000, maxHp: 1000, type: { name: 'てき' } };
  api.maybeCounterStanceAttack(ally, enemy, api.beginCoverCounterAction());
  check('反撃できないかばう: 反撃なしのまま', enemy.hp === 1000, `hp=${enemy.hp}`);
}

// ---- 敵側かばう+反撃(アリーナ): 攻撃行動ごとに1回 ----
{
  const enemy = { hp: 500, maxHp: 500, type: { name: 'ビッグクロー・カニマン', atk: 100 }, coverTurns: 3, counterStanceTurns: 3, counterMult: 0.7 };
  const fighter = { name: '主人公', hp: 1000, maxHp: 1000, atk: 10 };
  const a1 = api.beginCoverCounterAction();
  api.maybeEnemyCounterStanceAttack(enemy, fighter, a1);
  api.maybeEnemyCounterStanceAttack(enemy, fighter, a1); // 王冠追撃込みの同じ行動
  check('敵かばう反撃: 同じ攻撃行動では1回だけ', fighter.hp === 1000 - 70, `hp=${fighter.hp}`);
  api.maybeEnemyCounterStanceAttack(enemy, fighter, api.beginCoverCounterAction());
  check('敵かばう反撃: 次の味方の攻撃でも反撃する', fighter.hp === 1000 - 140, `hp=${fighter.hp}`);
}

// ---- ゴーレム第2形態(かばう無し): 従来どおり1ラウンド1回 ----
{
  const golem = { hp: 500, maxHp: 500, type: { name: 'ロックチョコゴーレム', atk: 100 }, isPhase2: true, coverTurns: 0, counterStanceTurns: 0, counterMult: 0.7 };
  const fighter = { name: '主人公', hp: 1000, maxHp: 1000, atk: 10 };
  api.maybeEnemyCounterStanceAttack(golem, fighter, api.beginCoverCounterAction());
  api.maybeEnemyCounterStanceAttack(golem, fighter, api.beginCoverCounterAction());
  check('ゴーレム第2形態の反撃: かばう無しは1ラウンド1回のまま',
    fighter.hp === 1000 - 70, `hp=${fighter.hp}`);
}

// ---- 反撃が反撃を呼ばない(判定関数の相互呼び出しが無い) ----
{
  const allyFn = extractFunction(partySrc, 'maybeCounterStanceAttack');
  const enemyFn = extractFunction(partySrc, 'maybeEnemyCounterStanceAttack');
  check('反撃が反撃を呼ばない',
    !allyFn.includes('maybeEnemyCounterStanceAttack') && !enemyFn.includes('maybeCounterStanceAttack(')
    && !allyFn.includes('maybeEquipCounterAttack'));
}

// ---- 同じ行動で複数回判定が走る経路に行動番号が配線されている ----
check('アリーナ多段・全体集約は同じ行動番号で判定する',
  uiSrc.includes('arenaCounterActionId') && uiSrc.includes('maybeCounterStanceAttack(target, e, arenaCounterActionId)'));
check('ボス必殺+追撃は同じ行動番号で判定する',
  (uiSrc.match(/ultCounterActionId\)/g) || []).length >= 3);
check('龍ブレス・まねる返しは行動ごとに判定する',
  uiSrc.includes('dragonCounterActionId'));
check('通常攻撃+王冠追撃は同じ行動番号で判定する',
  (cmdSrc.match(/singleCounterActionId\)/g) || []).length >= 2);

// ---- 協力・対戦の頻度 ----
check('協力: かばう中は攻撃行動ごとに反撃し、全体集約で重ねない',
  coopSrc.includes('coopCoverCounter') && coopSrc.includes("counterActionId: `boss-big-${state.turn}`")
  && coopSrc.includes('r.coverCounterActionId !== coopCounterActionId'));
check('協力: かばう無しは1ターン1回のまま',
  coopSrc.includes(': !r.counterUsedThisTurn'));
check('対戦: かばう中は攻撃ごとに反撃し、かばう無しは1ラウンド1回',
  pvpSrc.includes('(target.coverTurns || 0) > 0 || !target.counterUsedThisRound'));

// ---- モーション: かばう反撃は通常攻撃、それ以外は従来の専用 ----
check('かばう反撃モーションは通常攻撃モーション(signatureMotion)',
  fxSrc.includes('resolveCharacterNormalMotion(entity || mesh)')
  && fxSrc.includes('triggerAttackMotion(mesh, { x: 0, z: isEnemy ? 1 : -1 }, motionType'));
check('かばう反撃でもカメラ基本構図を変えない',
  fxSrc.includes('keepCameraVariant: true') && fxSrc.includes('meta.keepCameraVariant'));
check('かばう反撃の踏み込みは真ん中から計算する(着弾位置が合う)',
  fxSrc.includes('approachBaseX: coverAnim') && fxSrc.includes('meta.approachBaseX'));
check('数字は反撃モーションの当たる瞬間に出す',
  fxSrc.includes('getCounterStrikeDelayMs') && fxSrc.includes('const strikeMs = getCounterStrikeDelayMs()'));
check('協力・対戦の再生も当たる瞬間と余韻まで待つ',
  coopSrc.includes('getCounterStrikeDelayMs') && onlineSrc.includes('getCounterStrikeDelayMs')
  && coopSrc.includes('coverCounter: (fighter.coverTurns || 0) > 0')
  && onlineSrc.includes('coverCounter: pvpCoverCounter'));
check('装備反撃は従来の専用モーションのまま',
  read('js/party.ts').includes('coverCounter: false'));

// ---- 説明文が頻度と合っている ----
check('かばう+反撃の技説明は「攻撃のたび反撃」',
  (configSrc.match(/攻撃のたび反撃する/g) || []).length === 3,
  `count=${(configSrc.match(/攻撃のたび反撃する/g) || []).length}`);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
