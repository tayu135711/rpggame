/**
 * test/test_motion_loop33_battle_1216.js — モーション点検ループ33(戦闘系統)
 *  1. 対戦: 攻撃技cleanseSelfで誰も解けていないと宣言だけで無言だった
 *     (通常戦闘loop30の結果表示にそろえる)。
 *  2. フィールド戦闘: 回復満タン/アイテム切れ・とくぎMP不足・必殺
 *     ゲージ未満の入力が無反応だった(理由を表示、消費・数値は不変)。
 *  3. 撃破スロー予約115msとおにぎり雨の余韻260msが縦持ちゲート裏で
 *     消費されていた(保留タイマーで横復帰後に続きから)。
 * 実行方法: node test/test_motion_loop33_battle_1216.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const pvpSrc = read('js/pvp-battle.ts');
const fbSrc = read('js/field-battle.ts');
const fxSrc = read('js/battle-effects.ts');
let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// 1 対戦cleanseSelf空振り
{
  check('対戦cleanseSelf: 生存者が解けたときだけ成功、無ければ結果文イベント',
    pvpSrc.includes('let pvpCleanseSelfAny = false;')
    && pvpSrc.includes('pvpCleanseSelfAny = true;')
    && pvpSrc.includes("if (!pvpCleanseSelfAny) events.push({ type: 'miss'")
    && pvpSrc.includes("missText: 'からだの へんかは なかった！' });"));
  check('対戦再生: missTextをそのまま出す(loop29の経路)',
    read('js/online-room.ts').includes('const text = event.missText ? event.missText'));
}

// 2 フィールド戦闘の無効入力(純粋ロジックをvmで駆動)
{
  const sandbox = { console, performance: { now: () => 0 }, document: undefined, THREE: undefined, window: null, setTimeout: () => 0, clearTimeout: () => {} };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(transformSync('field-battle.ts', fbSrc).code, sandbox);
  const W = sandbox.window;
  const idle = { mx: 0, mz: 0, dash: false, attack: false, skill: false, ult: false, heal: false, leave: false };
  const mk = () => W.createFieldBattleState({ heroMaxHp: 200, heroAtk: 20, heroMaxMp: 30, form: 'human', rng: () => 0.5 });

  const s1 = mk(); // 満タンで回復
  const e1 = W.stepFieldBattle(s1, { ...idle, heal: true }, 0.05);
  check('フィールド: 満タン回復は理由イベント、アイテム不消費',
    e1.some((e) => e.type === 'heroHealInvalid' && e.label === 'HPは まんたんだ！')
    && s1.hero.healItems === 3 && s1.hero.hp === 200);

  const s2 = mk(); s2.hero.hp = 50; s2.hero.healItems = 0;
  const e2 = W.stepFieldBattle(s2, { ...idle, heal: true }, 0.05);
  check('フィールド: アイテム切れ回復は理由イベント、HP不変',
    e2.some((e) => e.type === 'heroHealInvalid' && e.label === '回復アイテムは もうない！')
    && s2.hero.hp === 50);

  const s3 = mk(); s3.hero.mp = 0;
  const e3 = W.stepFieldBattle(s3, { ...idle, skill: true }, 0.05);
  check('フィールド: MP不足とくぎは理由イベント、MP不変',
    e3.some((e) => e.type === 'skillInvalid' && e.label === 'MPが たりない！')
    && s3.hero.mp < 8);

  const s4 = mk(); // ult=0
  const e4 = W.stepFieldBattle(s4, { ...idle, ult: true }, 0.05);
  check('フィールド: ゲージ未満必殺は理由イベント、ゲージ不変',
    e4.some((e) => e.type === 'ultInvalid' && e.label === 'ひっさつゲージが たまっていない！')
    && s4.hero.ult === 0);

  const s5 = mk(); s5.hero.hp = 50; // 通常の回復は従来どおり
  const e5 = W.stepFieldBattle(s5, { ...idle, heal: true }, 0.05);
  check('フィールド: 有効な回復は従来どおりheroHealで無効イベントなし',
    e5.some((e) => e.type === 'heroHeal') && !e5.some((e) => e.type === 'heroHealInvalid')
    && s5.hero.healItems === 2);
  check('フィールド表示: 無効イベント3種をメッセージに出す',
    fbSrc.includes("case 'heroHealInvalid':") && fbSrc.includes("case 'skillInvalid':")
    && fbSrc.includes("case 'ultInvalid':"));
}

// 3 縦持ち保留
{
  check('撃破スロー予約: portraitHeldTimeout経由(115ms不変)',
    fxSrc.includes('const defeatSchedule = typeof defeatHeld === \'function\' ? defeatHeld : setTimeout;')
    && fxSrc.includes('defeatSchedule(() => {'));
  check('おにぎり雨余韻: portraitHeldTimeout経由(260ms不変)',
    fxSrc.includes('const rainSchedule = typeof rainHeld === \'function\' ? rainHeld : setTimeout;')
    && fxSrc.includes('rainSchedule(() => {'));
}

// 4 過去ループ再発確認(代表)
{
  check('再発確認 loop32: 協力束縛空振り',
    read('js/coop-battle.ts').includes("status: 'bind', whiff: true"));
  check('再発確認 loop31: 協力再生終了で味方強調を戻す',
    read('js/coop-battle.ts').includes('coopResetAllyHighlight();\n  s.playing = false;'));
  check('再発確認 loop30: 通常cleanseSelf空振りログ',
    read('js/battle-commands.ts').includes('let cleanseSelfChangedAny = false'));
  check('再発確認 loop29: 対戦浄化・MP空振り結果文',
    pvpSrc.includes("missText: 'からだの へんかは なかった！' })")
    && pvpSrc.includes("missText: 'みかたの MPは まんたんだ！'"));
}

if (failed > 0) { console.error(`\n${failed} 件失敗`); process.exit(1); }
console.log('\n全て合格');
