/*
  ボス第2形態まわりの追加・変更テスト (2026/12/10)
  ・のこりび菌王の覚醒復活HPが最大HPの100%になったこと(復活率上限0.9→1.0)
  ・マロンライダー(ステージ12ボス)の第2形態「剥けた姿」
    - 復活100%・攻撃×1.1・専用必殺「むきぐり閃光ブレス」・モデル作り直し
    - ステージ12の本戦のみ(ボスラッシュ・EX・他ステージでは出ない)
    - 捕獲可否は従来どおり(捕獲ゲートに第2形態の追加条件なし)
  ・ステージ12ボス戦へのタケオ支援参戦
    - 初回(ステージ12未クリア)の戦いだけ参戦し、クリア後の再戦では参戦しない(2026/12/11 ユーザー決定)
    - ボスラッシュ・協力・アリーナ・無限の島では出ない。正式加入済みは二重に出ない
    - 支援行動: 傷ついた味方(55%以下)へ45%でおべんとう回復(30%)、35%でとくぎ、残り通常攻撃
    - 全滅判定は従来どおり本来のパーティだけ(getPlayerFighters)で、タケオが倒れても敗北にならない
  ・戦闘前後の会話にタケオの新規行(takeo_177/178)が無音配線されていること
  ゲーム本体は起動せず、必要な関数だけ抜き出して作り物(モック)の上で動かす。
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let depth = 0, end = start;
  for (let i = start; i < lines.length; i++) {
    for (const ch of lines[i]) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
    }
    if (i > start && depth <= 0) { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}
function loadFns(srcText, signatures, ctxExtra, fileLabel) {
  const parts = [];
  for (const sig of signatures) {
    const code = extractFunction(srcText, sig);
    if (!code) throw new Error(`${fileLabel}: ${sig} が見つからない`);
    parts.push(transformSync(fileLabel, code).code);
  }
  const ctx = Object.assign({ console, Math, Array, Object, Number, Set, setTimeout }, ctxExtra);
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(parts.join('\n'), ctx, { filename: fileLabel });
  return ctx;
}

const config = read('js/config.ts');
const effects = read('js/battle-effects.ts');
const battleUi = read('js/battle-ui.ts');
const partySrc = read('js/party.ts');
const models12 = read('js/models-stage12.ts');
const story = read('js/story.ts');
const voice = read('js/voice.ts');

/* ---------- 1. 設定と上限 ---------- */
console.log('\n[1. 第2形態の設定]');
{
  const p2start = config.indexOf('const BOSS_PHASE2_CONFIGS');
  const p2block = config.slice(p2start, config.indexOf('\n};', p2start));
  check('BOSS_PHASE2_CONFIGS に 41(マロンライダー)と54(のこりび菌王)がある',
    /^  41: \{/m.test(p2block) && /^  54: \{/m.test(p2block));
  check('菌王の覚醒回復は70%(reviveHpPct: 0.7、2026/12/24 推奨案)・攻撃×1.35維持',
    /54: \{[\s\S]*?atkMult: 1\.35,[\s\S]*?reviveHpPct: 0\.7/.test(p2block));
  check('マロンライダーは復活100%・攻撃×1.1・本戦限定(ステージ12)・専用モデル',
    /41: \{[\s\S]*?atkMult: 1\.1,[\s\S]*?reviveHpPct: 1\.0,[\s\S]*?mainStageOnly: 12,[\s\S]*?phase2BuildName: 'buildChestnutRiderBossPeeled'/.test(p2block));
  check('マロンライダーの専用必殺名とセリフがある',
    p2block.includes("phase2MoveName: 'むきぐり閃光ブレス'") && p2block.includes('殻が剥けた栗は、ここからが本番だ'));
  check('BossPhase2Config に reviveHpPct / mainStageOnly / phase2BuildName がある',
    /interface BossPhase2Config \{[\s\S]*?reviveHpPct\?: number;[\s\S]*?mainStageOnly\?: number;[\s\S]*?phase2BuildName\?: string;/.test(config));
  check('復活率の上限が1.0になっている(0.9で丸めない)',
    effects.includes('Math.max(0.1, Math.min(1.0, reviveHpPct))') && !effects.includes('Math.min(0.9, reviveHpPct)'));
  check('本戦限定ゲート(ステージ一致+ボスラッシュ除外)がある',
    effects.includes('cfg.mainStageOnly') && effects.includes('(e as any).isBossRush) return;'));
  check('専用モデルの作り直し(placeBattleModels)経路がある',
    effects.includes('cfg.phase2BuildName') && effects.includes('window.placeBattleModels()'));
  check('第2形態の発動はボスのみ(協力・アリーナの敵には付かない)',
    effects.includes('if (!e || !e.isBoss || e.isPhase2 || e.hp > 0) return;'));
  check('捕獲ゲートに第2形態の追加条件はない(捕獲可否は従来どおり)',
    !/isCurrentEnemyUncatchable[\s\S]{0,900}isPhase2/.test(battleUi));
}

/* ---------- 2. 第2形態の発動(実関数) ---------- */
console.log('\n[2. 第2形態の発動]');
{
  const logs = [];
  let rebuilds = 0;
  const peeledBuild = () => ({ peeled: true });
  const makeCtx = (stageNo) => loadFns(effects, ['function maybeTriggerBossPhase2'], {
    currentStageNo: stageNo,
    battleState: null,
    BOSS_PHASE2_CONFIGS: {
      54: { colorHex: 0x1a0a08, emissiveHex: 0xff5a1a, colorIntensity: 0.5, scaleMult: 1.22, atkMult: 1.35, reviveHpPct: 0.7, bannerText: 'のこりび菌王 完全体！', logText: '覚醒', phase2MoveName: '業火のこりび・大噴火', phase2Line: 'まだだ' },
      41: { colorHex: 0x8a5a1e, emissiveHex: 0xffb84d, colorIntensity: 0.35, scaleMult: 1.1, atkMult: 1.1, reviveHpPct: 1.0, mainStageOnly: 12, phase2BuildName: 'buildChestnutRiderBossPeeled', bannerText: 'マロンライダー、殻が剥けた！', logText: '剥けた', phase2MoveName: 'むきぐり閃光ブレス', phase2Line: 'まだまだ' },
    },
    buildChestnutRiderBossPeeled: peeledBuild,
    placeBattleModels: () => { rebuilds++; },
    enemyMeshFor: () => ({ userData: { baseScale: 1 }, scale: { set() {} } }),
    applyColorVariantToMesh: () => {},
    animateBossPhase2Scale: () => {},
    log: (m) => logs.push(m),
    SFX: { bossAppear: () => {}, dialogueBlip: () => {}, voice: () => {} },
  }, 'battle-effects.ts');
  const boss = (idx, extra = {}) => Object.assign({
    isBoss: true, isPhase2: false, hp: 0, maxHp: 3234, alive: true,
    enemyTypeIdx: idx, type: { name: idx === 41 ? 'マロンライダー' : 'のこりび菌王', atk: idx === 41 ? 58 : 70, build: () => ({}) },
  }, extra);

  const ctx12 = makeCtx(12);
  const marron = boss(41);
  ctx12.battleState = { enemies: [marron] };
  ctx12.window.battleState = ctx12.battleState;
  rebuilds = 0;
  ctx12.maybeTriggerBossPhase2(marron);
  check('ステージ12本戦: マロンライダーが最大HPの100%で復活する', marron.hp === 3234 && marron.isPhase2 === true, `hp=${marron.hp}`);
  check('攻撃力は×1.1になる(58→64)', marron.type.atk === 64, `atk=${marron.type.atk}`);
  check('専用必殺名が付く', marron.type.phase2MoveName === 'むきぐり閃光ブレス');
  check('モデルが剥けた姿へ作り直される', marron.type.build === peeledBuild && rebuilds === 1, `rebuilds=${rebuilds}`);

  const ctxRush = makeCtx(12);
  const rushMarron = boss(41, { isBossRush: true });
  ctxRush.battleState = { enemies: [rushMarron] };
  ctxRush.window.battleState = ctxRush.battleState;
  ctxRush.maybeTriggerBossPhase2(rushMarron);
  check('ボスラッシュでは第2形態が出ない', rushMarron.isPhase2 === false && rushMarron.hp === 0);

  const ctx16 = makeCtx(16);
  const s16Marron = boss(41);
  ctx16.battleState = { enemies: [s16Marron] };
  ctx16.window.battleState = ctx16.battleState;
  ctx16.maybeTriggerBossPhase2(s16Marron);
  check('ステージ12以外では第2形態が出ない', s16Marron.isPhase2 === false);

  const ctxEx = makeCtx(12);
  const exMarron = boss(41, { isExBoss: true });
  ctxEx.battleState = { enemies: [exMarron] };
  ctxEx.window.battleState = ctxEx.battleState;
  ctxEx.maybeTriggerBossPhase2(exMarron);
  check('EXボスでは第2形態が出ない', exMarron.isPhase2 === false);

  const ctx17 = makeCtx(17);
  const kinou = boss(54); kinou.maxHp = 3711; // 2026/12/24: HP-10%後の第3形態HP
  kinou.type.rewardBaseHp = 9440; kinou.kinKingRewardRevivePending = true;
  ctx17.battleState = { enemies: [kinou] };
  ctx17.window.battleState = ctx17.battleState;
  ctx17.window.getEnemyStageScale = (s) => (s === 17 ? { hp: 3.4, atk: 2.65, bossHp: 0.945, bossAtk: 1.15 } : { hp: 1, atk: 1, bossHp: 1, bossAtk: 1 });
  ctx17.maybeTriggerBossPhase2(kinou);
  check('菌王は覚醒で最大HPの70%で復活し攻撃×1.35(70→95)', kinou.hp === 2598 && kinou.type.atk === 95, `hp=${kinou.hp} atk=${kinou.type.atk}`);
  check('報酬基準HPはやさしくしても変更前の13367のまま(9440+3927)',
    kinou.type.rewardBaseHp === 13367, `rewardBaseHp=${kinou.type.rewardBaseHp}`);

  const ctxAlive = makeCtx(12);
  const aliveBoss = boss(41, { hp: 100 });
  ctxAlive.battleState = { enemies: [aliveBoss] };
  ctxAlive.window.battleState = ctxAlive.battleState;
  ctxAlive.maybeTriggerBossPhase2(aliveBoss);
  check('HPが残っている間は発動しない', aliveBoss.isPhase2 === false && aliveBoss.hp === 100);
}

/* ---------- 3. 剥けた姿のモデル ---------- */
console.log('\n[3. 剥けた姿のモデル]');
{
  check('buildChestnutRiderBossPeeled があり window へ公開されている',
    models12.includes('function buildChestnutRiderBossPeeled()') && models12.includes('buildChestnutRiderBoss({ phase2: true })')
    && models12.includes('(window as any).buildChestnutRiderBossPeeled = buildChestnutRiderBossPeeled;'));
  check('第2形態では殻が左右に開き中の栗が見える',
    models12.includes('half.rotation.z = side * 0.95') && models12.includes('kernelMat'));
  check('通常形態のモデルは従来どおり(殻+お腹)',
    models12.includes('if (!phase2)') && models12.includes('Math.PI * 0.72), shellMat'));
}

/* ---------- 4. タケオ支援参戦 ---------- */
console.log('\n[4. タケオ支援参戦]');
{
  const ctx = loadFns(battleUi, ['function isTakeoStoryGuestAllowed', 'function isStage12TakeoGuestAllowed'], {}, 'battle-ui.ts');
  check('ステージ12は撃破前だけゲスト参戦できる',
    ctx.isTakeoStoryGuestAllowed(12, {}) === true && ctx.isTakeoStoryGuestAllowed(12, { seenBossVictory_stage12: true }) === false);
  check('ステージ4・9の条件は従来どおり',
    ctx.isTakeoStoryGuestAllowed(4, { seenTakeoCurseAftermath: true }) === false
    && ctx.isTakeoStoryGuestAllowed(9, { seenBossVictory_stage9: true }) === false
    && ctx.isTakeoStoryGuestAllowed(4, {}) === true);
  // 2026/12/11 ユーザー決定: ステージ12のタケオ参戦は初回(未クリア)だけ。クリア後の再戦では参戦しない
  const boss12 = { isBoss: true };
  check('ステージ12ボス・未クリア(初回)はタケオが参戦する',
    ctx.isStage12TakeoGuestAllowed(boss12, 12, {}, false, false) === true);
  check('ステージ12ボス・クリア後の再戦はタケオが参戦しない',
    ctx.isStage12TakeoGuestAllowed(boss12, 12, {}, true, false) === false);
  check('旧セーブ想定: 勝利フラグが無くてもクリア済みなら再戦扱いで参戦しない',
    ctx.isStage12TakeoGuestAllowed(boss12, 12, { seenBossVictory_stage12: false }, true, false) === false);
  check('未クリアで敗北して再挑戦する場合は参戦する(初回扱い)',
    ctx.isStage12TakeoGuestAllowed(boss12, 12, { seenBossIntro_stage12: true }, false, false) === true);
  check('加入済み(正式な仲間)ならゲスト参戦しない',
    ctx.isStage12TakeoGuestAllowed(boss12, 12, {}, false, true) === false);
  check('ボスラッシュ・協力・アリーナ・無限の島のボス戦には参戦しない',
    ctx.isStage12TakeoGuestAllowed({ isBoss: true, isBossRush: true }, 12, {}, false, false) === false
    && ctx.isStage12TakeoGuestAllowed({ isBoss: true, isCoopBattle: true }, 12, {}, false, false) === false
    && ctx.isStage12TakeoGuestAllowed({ isBoss: true, isArenaBattle: true }, 12, {}, false, false) === false
    && ctx.isStage12TakeoGuestAllowed({ isBoss: true, isInfiniteBoss: true }, 12, {}, false, false) === false);
  check('他のステージのボス戦・通常戦闘にはステージ12の参戦判定が漏れない',
    ctx.isStage12TakeoGuestAllowed(boss12, 11, {}, false, false) === false
    && ctx.isStage12TakeoGuestAllowed(boss12, 13, {}, false, false) === false
    && ctx.isStage12TakeoGuestAllowed({ isBoss: false }, 12, {}, false, false) === false);
  check('ステージ12の参戦条件(クリア判定・支援役配線)がある',
    battleUi.includes('const isStage12BossWithTakeo = isStage12TakeoGuestAllowed(')
    && battleUi.includes('isStageCleared(12)')
    && battleUi.includes('support: isStage12BossWithTakeo'));
  check('ステージ4・9のボス戦でもラッシュ・協力・アリーナ・無限ではゲスト参戦しない',
    battleUi.includes('const guestExcludedBattle') && battleUi.includes('!guestExcludedBattle'));
  check('ボス導入・勝利の会話は一度きり(再戦で参戦セリフが出ない)',
    battleUi.includes('showDialogueOnce(introFlag, lines') && battleUi.includes('seenBossIntro_stage')
    && read('js/battle-commands.ts').includes('seenBossVictory_stage${currentStageNo}') && read('js/battle-commands.ts').includes('showDialogueOnce(victoryFlag, lines'));
  check('全滅判定は本来のパーティだけ(タケオが倒れても敗北にならない既存の仕組み)',
    partySrc.includes('function getPlayerFighters()') && partySrc.includes('ゲストNPCは、本人が生きているだけでは全滅を防げない'));

  const guestCtx = loadFns(partySrc, ['function buildTakeoGuestFighter'], {
    TRAINER: { level: 58, maxHp: 300, atk: 60 },
    party: [{ level: 58, maxHp: 280, atk: 55 }, { level: 57, maxHp: 260, atk: 50 }],
    mpMaxForLevel: () => 45,
    buildTakeoNPC: () => ({}),
    buildTrainerModel: () => ({}),
  }, 'party.ts');
  const support = guestCtx.buildTakeoGuestFighter({ support: true });
  check('支援役のタケオは guestSupport ととくぎ(一本釣りスラッシュ)を持つ',
    support.guestSupport === true && support.skillProfile && support.skillProfile.name === '一本釣りスラッシュ' && support.isGuestNPC === true);
  const plain = guestCtx.buildTakeoGuestFighter();
  check('従来のゲスト(ステージ4・9)は支援役にならない',
    plain.guestSupport === false && !plain.skillProfile);
  check('ステータスはパーティ平均に合う', support.maxHp === Math.round((300 + 280 + 260) / 3) && support.atk === Math.round((60 + 55 + 50) / 3),
    `maxHp=${support.maxHp} atk=${support.atk}`);
}

/* ---------- 5. 支援行動の決定 ---------- */
console.log('\n[5. 支援行動の決定]');
{
  const logs = [];
  const calls = [];
  let rand = 0;
  const fighters = [
    { name: '主人公', hp: 100, maxHp: 300 },
    { name: 'なかま', hp: 280, maxHp: 300 },
    { name: 'タケオ', hp: 290, maxHp: 300, mp: 45, guestSupport: true, isGuestNPC: true },
  ];
  const ctx = loadFns(battleUi, ['function decideGuestSupportRun', 'async function performGuestBentoHeal'], {
    Math: { random: () => rand, floor: Math.floor, max: Math.max, min: Math.min, round: Math.round },
    battleState: { enemies: [] },
    getAllFighters: () => fighters,
    snapshotCommandTarget: () => ({ name: 'マロンライダー' }),
    getFighterSkillInfo: () => ({ role: 'attack', name: '一本釣りスラッシュ', mpCost: 9 }),
    executeSkillAttack: () => { calls.push('skill'); },
    executeSingleAttack: () => { calls.push('attack'); },
    log: (m) => logs.push(m),
    logHeal: (t, a) => logs.push(`heal:${t}:${a}`),
    escapeHtml: (s) => s,
    updateAllyHpList: () => {},
    wait: async () => {},
  }, 'battle-ui.ts');
  const takeo = fighters[2];

  rand = 0.1; // 傷ついた味方(主人公33%)がいて45%に当たる → おべんとう回復
  calls.length = 0; logs.length = 0;
  const healRun = ctx.decideGuestSupportRun(takeo);
  return Promise.resolve(healRun()).then(() => {
    check('傷ついた味方がいたらおべんとうで回復する(最大HPの30%=90)', fighters[0].hp === 190 && logs.some(l => l.includes('おべんとう')), `hp=${fighters[0].hp} logs=${JSON.stringify(logs)}`);
    fighters[0].hp = 300;
    rand = 0.2; // 回復対象なし・35%に当たる → とくぎ
    calls.length = 0;
    ctx.decideGuestSupportRun(takeo)();
    check('回復が要らなければとくぎを使うことがある', calls.includes('skill'), JSON.stringify(calls));
    rand = 0.9; // どちらにも当たらない → 通常攻撃
    calls.length = 0;
    ctx.decideGuestSupportRun(takeo)();
    check('それ以外は通常攻撃', calls.includes('attack') && !calls.includes('skill'), JSON.stringify(calls));
    takeo.mp = 0;
    rand = 0.2; // MP不足 → 通常攻撃
    calls.length = 0;
    ctx.decideGuestSupportRun(takeo)();
    check('MPが足りなければ通常攻撃', calls.includes('attack') && !calls.includes('skill'), JSON.stringify(calls));
    check('コマンド選択と時間切れの両経路が支援行動を使う',
      battleUi.includes('queueGuestSupportAction(f)') && battleUi.includes('decideGuestSupportRun(f)'));
    check('とくぎ実行が window へ公開されている', read('js/battle-commands.ts').includes('window.executeSkillAttack = executeSkillAttack;'));

    /* ---------- 6. 会話とボイス配線 ---------- */
    console.log('\n[6. 会話とボイス配線]');
    check('戦闘前にタケオの一緒に戦う宣言(takeo_177)がある',
      story.includes("voice: 'takeo_177'") && story.includes('傷ついたらおべんとうを出すから'));
    check('撃破後にタケオの一言(takeo_178)がある',
      story.includes("voice: 'takeo_178'") && story.includes('一緒に戦えて、よかったぜ'));
    check('takeo_177/178 は無音配線(null)になっている',
      voice.includes('takeo_177: null') && voice.includes('takeo_178: null'));
    check('主人公のセリフに一人称(ぼく/わたし)が入っていない(既存ルール)',
      !/name: 'あなた', text: '[^']*(ぼく|わたし)/.test(story.slice(story.indexOf('stage12BossIntro'), story.indexOf('stage12BossVictory'))));

    console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
    process.exit(failed ? 1 : 0);
  });
}
