/**
 * js/boss-rush.ts — ボスラッシュ（第17弾・大、2026/12/03 追加）
 *
 * 島メニューから入る、クリア済みボスとの連戦モード。
 * 土台: ボスは迷宮に入り直すたびに再戦できる(startBattleに敵オブジェクトを渡すだけ)。
 * ラッシュでは迷宮を歩かず、ボスを直接生成して actuallyStartBattle へ渡す
 * (ムキムキマン挑戦と同じ経路。導入会話は通らないので連戦が速い)。
 *
 * 決めた仕様（既製品の慣例に沿って実装者が決定・親へ報告済み）:
 * ・顔ぶれ: 通常ラッシュ＝メイン16体＋イベント4体のうちクリア済みのもの（ステージ順）。
 *   (2026/12/05 監査で修正: 実装当初はメイン15体＋イベント3体だったが、ステージ17追加と
 *   イベント103・104の専用ボス化(2026/12/04)に追随できておらず、104に旧流用の
 *   うに大王(idx23)が出て、103の元帥が欠けていた。現在の本編ボスにそろえた。)
 *   ランダムラッシュ＝同じ顔ぶれをシャッフル。EXラッシュ＝EXボス9体すべて（ステージ順）。
 * ・解放: 通常・ランダム＝クリア済みボスが1体以上。EX＝ステージ17(最終決戦)をクリアすること
 *   (EXボス撃破の記録がある場合も解放される。下記の isBossRushExUnlocked の注記参照)。
 * ・合間の回復: 「回復してつぎへ」でHP・MPを50%回復。1回のラッシュで3回まで。
 *   ポーションは戦闘中のアイテムコマンドで普通に使える。
 * ・全滅: コイン-20%（既存の全滅処理そのまま）＋ラッシュ終了。記録は残る。
 * ・リタイア: ラッシュ終了、記録は残る、コインペナルティなし。
 * ・胃袋: 入場1回で1つ（ステージ出発と同じ）。0なら入れない。
 * ・スコア: 1戦ごと＝1000＋残りHP%×500−ターン数×20（最低100）。合計がスコア。
 * ・マイルストーン（1回のラッシュの連勝数。一度きり）:
 *   3連勝＝コイン500＋称号「ラッシュ見習い」、5連勝＝家具「トロフィー」×1＋称号「ラッシュ挑戦者」
 *   10連勝＝ダイヤ2＋称号「ラッシュの達人」、15連勝＝ダイヤ5＋称号「ボスラッシュ王者」
 *   EX9連勝＝ダイヤ5＋称号「EXラッシュ王者」＋トロフィー×1。
 * ・称号は表示だけのもの。トロフィーはラッシュモーダルに一覧で表示する。
 * ・クロスプレイヤーのランキングはなし（バックエンドはPvP専用）。
 *
 * 勝利の流れ（ステージクリアと切り離す）:
 * ・handleEnemyDefeated / 捕獲成功の分岐に、isBossRush の分岐を足した
 *   (ムキムキマン挑戦・トレーナー戦・EXボスと同じ形)。
 *   ラッシュでは runBossVictorySequence を呼ばないので、金の宝箱・次ステージ解放・
 *   島への自動帰還・勝利会話・ステージ16の連戦は起きない。
 * ・ラッシュのボスを倒す（つかまえる）と、残りの敵（召喚された雑魚）も分身と同じく
 *   消える。ボスを先に倒したときに雑魚が残って勝利処理が走らない不具合
 *   （バグ調査の大1と同じ根）を、ラッシュの中だけ先に塞いだもの。
 *   通常のボス戦は今まで通り（大1の全体修正はバグ修正の弾でやる）。
 * ・全滅・リタイアのときは、既存の流れ（ゲームオーバー／リタイア確認）のフックで
 *   記録だけ確定させる。コインペナルティは全滅の既存処理そのまま。
 *
 * 注意: ラッシュの途中経過（何連勝目か）はセーブしない。セーブして読み直すと
 * ラッシュは無かったことになる（記録のベスト・称号・マイルストーンだけ残る）。
 */

type BossRushMode = 'normal' | 'random' | 'ex';

interface BossRushEntry {
  stageNo: number;
  bossTypeIdx: number;
  name: string;
  isEx: boolean;
  exIdx?: number;
}

interface BossRushSave {
  bestStreak: number;
  bestScore: number;
  totalRuns: number;
  totalWins: number;
  titles: string[];
  claimedMilestones: string[];
}

/** メインのボスがいるステージ（ステージ10はボスなし・試練の祭壇） */
const BOSS_RUSH_MAIN_STAGES: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17];

/** 合間の回復の回数（1回のラッシュで使える回数） */
const BOSS_RUSH_HEAL_USES = 3;
/** 合間の回復の割合（HP・MPとも50%） */
const BOSS_RUSH_HEAL_PCT = 0.5;

interface BossRushMilestone {
  key: string;
  streak: number;
  coins?: number;
  diamonds?: number;
  trophy?: number;
  title: string;
}
/** 通常・ランダムラッシュのマイルストーン（連勝数で一度だけもらえる） */
const BOSS_RUSH_MILESTONES: BossRushMilestone[] = [
  { key: 'm3',  streak: 3,  coins: 500, title: 'ラッシュ見習い' },
  { key: 'm5',  streak: 5,  trophy: 1,  title: 'ラッシュ挑戦者' },
  { key: 'm10', streak: 10, diamonds: 2, title: 'ラッシュの達人' },
  { key: 'm15', streak: 15, diamonds: 5, title: 'ボスラッシュ王者' },
];
/** EXラッシュ全制覇（9連勝）のマイルストーン */
const BOSS_RUSH_EX_MILESTONE: BossRushMilestone = { key: 'ex9', streak: 9, diamonds: 5, trophy: 1, title: '試練ラッシュ王者' };

/** ラッシュの進行状況（セーブしない。読み直すと無かったことになる） */
let bossRushState: {
  active: boolean;
  mode: BossRushMode;
  queue: BossRushEntry[];
  index: number;
  wins: number;
  score: number;
  healUsesLeft: number;
  prevStageNo: number | null;
  prevMapMode: string;
} | null = null;

/** 今の戦闘のターン数（startRound のたびに数える） */
let bossRushFightTurns = 0;

/** ベスト記録・称号・マイルストーン（セーブする） */
let bossRushSave: BossRushSave = {
  bestStreak: 0, bestScore: 0, totalRuns: 0, totalWins: 0, titles: [], claimedMilestones: [],
};

function getBossRushSaveState(): BossRushSave {
  return {
    bestStreak: bossRushSave.bestStreak,
    bestScore: bossRushSave.bestScore,
    totalRuns: bossRushSave.totalRuns,
    totalWins: bossRushSave.totalWins,
    titles: [...bossRushSave.titles],
    claimedMilestones: [...bossRushSave.claimedMilestones],
  };
}

function restoreBossRushSaveState(data: any): void {
  const d = (data && typeof data === 'object') ? data : {};
  bossRushSave = {
    bestStreak: (typeof d.bestStreak === 'number' && Number.isFinite(d.bestStreak)) ? Math.max(0, Math.floor(d.bestStreak)) : 0,
    bestScore: (typeof d.bestScore === 'number' && Number.isFinite(d.bestScore)) ? Math.max(0, Math.floor(d.bestScore)) : 0,
    totalRuns: (typeof d.totalRuns === 'number' && Number.isFinite(d.totalRuns)) ? Math.max(0, Math.floor(d.totalRuns)) : 0,
    totalWins: (typeof d.totalWins === 'number' && Number.isFinite(d.totalWins)) ? Math.max(0, Math.floor(d.totalWins)) : 0,
    // 2026/12/04 追加(テキスト監査): 称号は表示名を文字列で保存しているため、旧称「EXラッシュ王者」を持つセーブは新称へ寄せる
    titles: Array.isArray(d.titles) ? d.titles.filter((t: any) => typeof t === 'string').map((t: string) => (t === 'EXラッシュ王者' ? '試練ラッシュ王者' : t)) : [],
    claimedMilestones: Array.isArray(d.claimedMilestones) ? d.claimedMilestones.filter((t: any) => typeof t === 'string') : [],
  };
}

/** ラッシュ中かどうか（戦闘側のフックから見る） */
function isBossRushActive(): boolean {
  return !!(bossRushState && bossRushState.active);
}

/** ステージのボスをクリア済みか（openedChestIds の stage-cleared:N を見る） */
function isBossRushStageCleared(stageNo: number): boolean {
  return (typeof openedChestIds !== 'undefined') && openedChestIds.has(`stage-cleared:${stageNo}`);
}

/** イベントステージのクリア数（実りのオアシスの進行から見る） */
function getBossRushEventClears(): { wreck: number; warehouse: number; market: number; station: number } {
  const g = (typeof window.getEventGardenSaveState === 'function') ? window.getEventGardenSaveState() : null;
  return {
    wreck: (g && typeof g.wreckClears === 'number') ? g.wreckClears : 0,
    warehouse: (g && typeof g.warehouseClears === 'number') ? g.warehouseClears : 0,
    market: (g && typeof g.marketClears === 'number') ? g.marketClears : 0,
    station: (g && typeof g.stationClears === 'number') ? g.stationClears : 0,
  };
}

/**
 * EXラッシュの解放条件: ステージ17(最終決戦の間)をクリアしていること。
 * 2026/12/04 変更: もともとは「EXボスを1体以上倒していること」だけが条件だったが、
 * 試練ステージ(ステージ10)は FEATURE_FLAGS.exStages=false の間はステージ選択に
 * 出ず到達できないため、exStageState.cleared が立つ経路(runExBossVictorySequence)が
 * 事実上なく、誰もEXラッシュを解放できなかった。試練ステージの表示とは切り離し、
 * 物語の完結後コンテンツとしてステージ17クリアを主条件にする。ステージ17のクリアは
 * 通常ラッシュと同じ記録(openedChestIds の stage-cleared:17)で判定するので、
 * セーブ形式は変えない。EXボス撃破の記録がある場合(試練が表示されていた時期の
 * セーブなど)も、従来どおり解放される。
 */
function isBossRushExUnlocked(): boolean {
  if (isBossRushStageCleared(17)) return true;
  const states = (typeof exStageState !== 'undefined') ? exStageState : [];
  return Array.isArray(states) && states.some((s: any) => s && s.cleared);
}

/** モードの顔ぶれを作る（通常・ランダム＝クリア済みのボス、EX＝EXボス9体） */
function getBossRushRoster(mode: BossRushMode): BossRushEntry[] {
  if (mode === 'ex') {
    const exStages = (typeof EX_STAGES !== 'undefined') ? EX_STAGES : [];
    return exStages.map((ex: any, i: number) => ({
      stageNo: 10, bossTypeIdx: ex.bossTypeIdx, name: ex.name, isEx: true, exIdx: i,
    }));
  }
  const types = (window as any).ENEMY_TYPES || [];
  const bossIdx = (typeof STAGE_BOSS_TYPE_IDX !== 'undefined') ? STAGE_BOSS_TYPE_IDX : {};
  const entries: BossRushEntry[] = [];
  for (const stageNo of BOSS_RUSH_MAIN_STAGES) {
    if (!isBossRushStageCleared(stageNo)) continue;
    // ステージ11のおにぎりロードは STAGE_BOSS_TYPE_IDX に載っていない（idx40で別管理）。
    const typeIdx = (stageNo === 11) ? 40 : bossIdx[stageNo];
    if (typeof typeIdx !== 'number') continue;
    const t = types[typeIdx];
    entries.push({ stageNo, bossTypeIdx: typeIdx, name: t ? t.name : `ステージ${stageNo}のボス`, isEx: false });
  }
  const clears = getBossRushEventClears();
  // 2026/12/05 修正(やり込み監査): 104は専用ボス化(2026/12/04)前の流用先だった
  // うに大王(idx23)が直書きのまま取り残されており、104をクリアしても別人と戦う
  // ことになっていた。さらに103(市場)は専用ボスがいるのに顔ぶれ自体から欠けて
  // いた。対応はメイン側と同じく STAGE_BOSS_TYPE_IDX から引き(単一の対応表に
  // そろえて再発を防ぐ)、103は marketClears で判定して加えた。
  const eventDefs = [
    { stageNo: 101, typeIdx: bossIdx[101], cleared: clears.wreck >= 1 },
    { stageNo: 102, typeIdx: bossIdx[102], cleared: clears.warehouse >= 1 },
    { stageNo: 103, typeIdx: bossIdx[103], cleared: clears.market >= 1 },
    { stageNo: 104, typeIdx: bossIdx[104], cleared: clears.station >= 1 },
  ].filter(ev => typeof ev.typeIdx === 'number');
  for (const ev of eventDefs) {
    if (!ev.cleared) continue;
    const t = types[ev.typeIdx];
    entries.push({ stageNo: ev.stageNo, bossTypeIdx: ev.typeIdx, name: t ? t.name : `イベント${ev.stageNo}のボス`, isEx: false });
  }
  if (mode === 'random') {
    for (let i = entries.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      // 2026/12/03 修正(E-03・型): インデックス読みは noUncheckedIndexedAccess で
      // undefined になりうるため、未定義なら交換しない(実行時は i/j とも範囲内のため通らない)。
      const swapA = entries[i]; const swapB = entries[j];
      if (swapA === undefined || swapB === undefined) continue;
      entries[i] = swapB; entries[j] = swapA;
    }
  }
  return entries;
}

/** 1戦のスコア。残りHPが多いほど高く、ターン数が多いほど低い（最低100） */
function calcBossRushFightScore(remainingHpPct: number, turns: number): number {
  const pct = Math.max(0, Math.min(1, remainingHpPct));
  return Math.max(100, 1000 + Math.round(pct * 500) - Math.max(0, turns) * 20);
}

/** パーティの残りHPの割合（生きている仲間も含めて全体で見る） */
function getBossRushRemainingHpPct(): number {
  const fighters = (typeof window.getPlayerFighters === 'function') ? window.getPlayerFighters() : [];
  let hp = 0, maxHp = 0;
  fighters.forEach((f: any) => {
    if (!f || typeof f.hp !== 'number' || typeof f.maxHp !== 'number' || f.maxHp <= 0) return;
    hp += Math.max(0, f.hp);
    maxHp += f.maxHp;
  });
  return (maxHp > 0) ? hp / maxHp : 0;
}

/**
 * ラッシュ用のボス敵を作る（迷宮に置かない）。
 * spawnBoss(maze-generate.ts) と同じ倍率で、EXは spawnExBoss(maze-stage10.ts) と同じ強化。
 * ステージ11のおにぎりロードだけは、本編の spawnStage11Boss と同じく倍率の後に
 * STAGE11_BOSS_HP/ATK へ上書きする（ENEMY_TYPES の baseHp/atk は仮置きのため）。
 * currentStageNo は startBossRushFight で entry のステージに合わせてある。
 */
function buildBossRushEnemy(entry: BossRushEntry): any | null {
  const enemyTypes = (window as any).ENEMY_TYPES || [];
  const baseType = enemyTypes[entry.bossTypeIdx];
  if (!baseType) return null;
  const stageNo = entry.isEx ? 10 : entry.stageNo;
  // spawnBoss(maze-generate.ts) と同じ倍率。裸の定数を typeof ガード付きで読む
  // (config.ts の const。window にも公開されているが、spawnBoss と同じ読み方にする)。
  const hpMult = stageNo === 1 ? (typeof BOSS_HP_MULT_STAGE1 !== 'undefined' ? BOSS_HP_MULT_STAGE1 : 3)
    : stageNo === 2 ? (typeof BOSS_HP_MULT_STAGE2 !== 'undefined' ? BOSS_HP_MULT_STAGE2 : 4.5)
    : stageNo === 3 ? (typeof BOSS_HP_MULT_STAGE3 !== 'undefined' ? BOSS_HP_MULT_STAGE3 : 5)
    : (typeof BOSS_HP_MULT !== 'undefined' ? BOSS_HP_MULT : 8.5);
  const atkMult = (stageNo === 1) ? (typeof BOSS_ATK_MULT_STAGE1 !== 'undefined' ? BOSS_ATK_MULT_STAGE1 : 1.0) : 1.6;
  const bossScale = (typeof BOSS_SCALE_MULT !== 'undefined') ? BOSS_SCALE_MULT : 1.6;
  const bossType = Object.assign({}, baseType, {
    baseHp: Math.round(baseType.baseHp * hpMult),
    atk: Math.round(baseType.atk * atkMult),
    battleScale: bossScale,
  });
  // ステージ11のおにぎりロード(idx40)は ENEMY_TYPES の baseHp/atk が仮値で、本編では
  // spawnStage11Boss(maze-stage11.ts) が倍率の後に STAGE11_BOSS_HP/ATK へ上書きして
  // 出現させる。ラッシュでも最終数値が本編と一致するよう、ここでも同じ上書きをする
  // (第2形態の復活量は maxHp 基準なので連動する。捕獲の基準値も本編と同じ 420 にする)。
  if (stageNo === 11 && entry.bossTypeIdx === 40) {
    bossType.baseHp = (typeof STAGE11_BOSS_HP !== 'undefined') ? STAGE11_BOSS_HP : 7150;
    bossType.atk = (typeof STAGE11_BOSS_ATK !== 'undefined') ? STAGE11_BOSS_ATK : 58;
    bossType.captureBaseHp = 420;
  }
  const enemy: any = {
    type: bossType,
    hp: bossType.baseHp, maxHp: bossType.baseHp,
    alive: true, isBoss: true, isGuardBoss: false,
    enemyTypeIdx: entry.bossTypeIdx, isBossRush: true, mesh: null,
    atkDebuffMult: 1, atkDebuffTurns: 0, bound: false,
  };
  if (entry.isEx) {
    const exMaxHp = Math.round(enemy.maxHp * 1.4);
    enemy.maxHp = exMaxHp;
    enemy.hp = exMaxHp;
    enemy.type = Object.assign({}, enemy.type, { name: entry.name, baseHp: exMaxHp });
    enemy.isExBoss = true;
    enemy.exIdx = entry.exIdx ?? 0;
    const themes = (typeof EX_STAGE_COLOR_THEMES !== 'undefined') ? EX_STAGE_COLOR_THEMES : null;
    const pickedTheme = (themes && themes[entry.exIdx ?? 0]) || null;
    const theme: number[] = pickedTheme ? pickedTheme : [0x9b1fd6, 0xff2d6b];
    const intensity = (typeof EX_COLOR_VARIANT_INTENSITY !== 'undefined') ? EX_COLOR_VARIANT_INTENSITY : 0.62;
    enemy.colorVariant = { colorHex: theme[0] ?? 0x9b1fd6, emissiveHex: theme[1] ?? 0xff2d6b, intensity };
  }
  return enemy;
}

/** ラッシュの記録を確定する（ベスト・挑戦回数・セーブ）。モーダルは出さない */
function finalizeBossRushRecord(st: NonNullable<typeof bossRushState>): { wins: number; score: number; isBestStreak: boolean; isBestScore: boolean } {
  const isBestStreak = st.wins > bossRushSave.bestStreak;
  const isBestScore = st.score > bossRushSave.bestScore;
  if (isBestStreak) bossRushSave.bestStreak = st.wins;
  if (isBestScore) bossRushSave.bestScore = st.score;
  bossRushSave.totalRuns += 1;
  if (typeof window.saveGame === 'function') window.saveGame(false);
  return { wins: st.wins, score: st.score, isBestStreak, isBestScore };
}

/** ラッシュの状態を片付けて、戦闘前のステージ・マップモードに戻す */
function clearBossRushState(): void {
  const st = bossRushState;
  bossRushState = null;
  if (!st) return;
  if (typeof currentStageNo !== 'undefined' && st.prevStageNo !== null) currentStageNo = st.prevStageNo;
  if (typeof currentMapMode !== 'undefined') currentMapMode = st.prevMapMode;
}

/** マイルストーンの報酬を渡す（連勝数で一度だけ）。新しくもらった称号を返す */
function checkBossRushMilestones(st: NonNullable<typeof bossRushState>): string[] {
  const newTitles: string[] = [];
  const claimed = bossRushSave.claimedMilestones;
  const targets: BossRushMilestone[] = (st.mode === 'ex')
    ? [BOSS_RUSH_EX_MILESTONE]
    : BOSS_RUSH_MILESTONES;
  for (const m of targets) {
    if (st.wins < m.streak) continue;
    if (claimed.includes(m.key)) continue;
    claimed.push(m.key);
    if (typeof m.coins === 'number' && typeof window.coins === 'number') window.coins += m.coins;
    if (typeof m.diamonds === 'number' && typeof window.diamonds === 'number') window.diamonds += m.diamonds;
    if (typeof m.trophy === 'number' && typeof window.grantDecorationItem === 'function') window.grantDecorationItem('trophy', m.trophy);
    if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
    if (!bossRushSave.titles.includes(m.title)) bossRushSave.titles.push(m.title);
    newTitles.push(m.title);
    const rewardText = [
      (typeof m.coins === 'number') ? `コイン+${m.coins}` : '',
      (typeof m.diamonds === 'number') ? `ダイヤ+${m.diamonds}` : '',
      (typeof m.trophy === 'number') ? `家具「トロフィー」+${m.trophy}` : '',
      `称号「${m.title}」`,
    ].filter(Boolean).join('・');
    if (typeof window.showToast === 'function') window.showToast(`マイルストーン達成！ ${rewardText}を手に入れた！`);
  }
  // 2026/12/04 追加(SE監査): 報酬付与は他の報酬場面(目標の報酬など)では音が鳴るのに
  // ここだけ無音だったため、新しく達成したマイルストーンがあるときだけ victory() を1回鳴らす。
  if (newTitles.length > 0 && typeof window.SFX !== 'undefined' && typeof window.SFX.victory === 'function') window.SFX.victory();
  return newTitles;
}

/**
 * ラッシュのボスを倒した（つかまえた）ときの勝利処理。
 * handleEnemyDefeated / 捕獲成功の分岐から呼ばれる。ステージクリアの流れには進まない。
 */
function runBossRushVictory(e: any, captured: boolean): void {
  const st = bossRushState;
  if (!st || !st.active) return;
  // 2026/12/06 追加: 図鑑「設定」(捕獲できない種族)の解放導出用に、ラッシュで
  // 倒した種族を記録する。EXの「怒りの〜」は recordBossRushDefeat 側で素の名前に寄せる。
  const rushFoeName = (e && e.type && e.type.name) || (e && e.typeRef && e.typeRef.name) || (e && e.name) || '';
  if (typeof recordBossRushDefeat === 'function') recordBossRushDefeat(rushFoeName);
  const hpPct = getBossRushRemainingHpPct();
  const turns = bossRushFightTurns;
  const fightScore = calcBossRushFightScore(hpPct, turns);
  st.score += fightScore;
  st.wins += 1;
  st.index += 1;
  bossRushSave.totalWins += 1;
  checkBossRushMilestones(st);
  if (typeof window.saveGame === 'function') window.saveGame(false);
  const lastFight = st.index >= st.queue.length;
  const afterPopups = () => {
    if (typeof window.endBattle === 'function') window.endBattle();
    if (lastFight) finishBossRush(true);
    else showBossRushBetween();
  };
  if (typeof window.showPostBattlePopups === 'function') {
    if (typeof battleScopedTimeout === 'function') battleScopedTimeout(() => window.showPostBattlePopups(afterPopups), 900);
    else setTimeout(() => window.showPostBattlePopups(afterPopups), 900);
  } else {
    afterPopups();
  }
}

/** 1回のラッシュを終える（全制覇・やめる・リタイア・全滅の共通の片付け） */
function finishBossRush(completed: boolean): void {
  const st = bossRushState;
  if (!st) return;
  const result = finalizeBossRushRecord(st);
  clearBossRushState();
  // 2026/12/04 追加(BGM監査): 制覇・「やめる」でラッシュを終えると島の3D画面へ戻るが、
  // 島画面を開き直す処理は走らないため、最後に戦ったボスの曲が島で流れ続けてしまっていた。
  // ここで島の曲へ戻す(全滅・リタイアは対象外で、そちらは島を開く側の処理で島の曲が鳴る)。
  const bgmPaths = (typeof window !== 'undefined') ? (window as any).BGM_PATHS : null;
  if (typeof window !== 'undefined' && typeof (window as any).playBgm === 'function' && bgmPaths && bgmPaths.island) {
    (window as any).playBgm(bgmPaths.island);
  }
  showBossRushResult(result.wins, result.score, st.mode, completed, result.isBestStreak, result.isBestScore);
}

/** 全滅したときのフック（ゲームオーバーのタイマーから、endBattle の前に呼ばれる） */
function onBossRushWipe(): void {
  const st = bossRushState;
  if (!st || !st.active) return;
  const result = finalizeBossRushRecord(st);
  const wins = result.wins, score = result.score, mode = st.mode;
  const isBestStreak = result.isBestStreak, isBestScore = result.isBestScore;
  clearBossRushState();
  // ゲームオーバーの演出（2.4秒）＋「島のベッドで〜」のトーストが終わってから結果を出す。
  setTimeout(() => { showBossRushResult(wins, score, mode, false, isBestStreak, isBestScore); }, 3000);
}

/** リタイアしたときのフック（リタイア確認の onYes から、endBattle の前に呼ばれる） */
function onBossRushRetire(): void {
  const st = bossRushState;
  if (!st || !st.active) return;
  const result = finalizeBossRushRecord(st);
  const wins = result.wins, score = result.score, mode = st.mode;
  const isBestStreak = result.isBestStreak, isBestScore = result.isBestScore;
  clearBossRushState();
  // リタイア確認のあと島へ戻る処理が走るので、少し待ってから結果を出す。
  setTimeout(() => { showBossRushResult(wins, score, mode, false, isBestStreak, isBestScore); }, 600);
}

/** ラウンドが始まるたびのフック（startRound から呼ばれる）。ターン数を数える */
function onBossRushRoundStart(): void {
  if (bossRushState && bossRushState.active) bossRushFightTurns += 1;
}

/** パーティのHP・MPを割合で回復する（合間の「回復してつぎへ」用）。
 * 2026/12/03 修正(第1周QA): 戦闘不能(HP<=0)の仲間は回復しない。
 * 他の回復(healPartyOnEat・回復とくぎ)と同じ決まりで、合間の回復で蘇生して
 * 全滅の意味がなくなるのを防ぐ。生きている仲間だけ回復する。 */
function healBossRushParty(pct: number): void {
  const fighters = (typeof window.getPlayerFighters === 'function') ? window.getPlayerFighters() : [];
  fighters.forEach((f: any) => {
    if (!f || typeof f.hp !== 'number' || typeof f.maxHp !== 'number' || f.hp <= 0) return;
    f.hp = Math.min(f.maxHp, f.hp + Math.ceil(f.maxHp * pct));
    if (typeof f.mp === 'number' && typeof f.maxMp === 'number') {
      f.mp = Math.min(f.maxMp, f.mp + Math.ceil(f.maxMp * pct));
    }
  });
  if (typeof window.updateBattleUI === 'function') window.updateBattleUI();
  if (typeof window.updatePartyPanel === 'function') window.updatePartyPanel();
}

/* ---------------------------------------------------------
   モーダル（入口・合間・結果は同じ #boss-rush-modal を使う）
--------------------------------------------------------- */

function openBossRushModal(): void {
  const modal = document.getElementById('boss-rush-modal');
  const body = document.getElementById('boss-rush-body');
  if (!modal || !body) return;
  // ラッシュの途中でモーダルを閉じてしまった場合は、合間の画面に戻す。
  if (bossRushState && bossRushState.active) { showBossRushBetween(); return; }
  const roster = getBossRushRoster('normal');
  const exUnlocked = isBossRushExUnlocked();
  const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s: string) => s;
  const milestoneRows = [...BOSS_RUSH_MILESTONES.map(m => ({ ...m, mode: 'normal' as const })), { ...BOSS_RUSH_EX_MILESTONE, mode: 'ex' as const }]
    .map(m => {
      const got = bossRushSave.claimedMilestones.includes(m.key);
      const reward = [
        (typeof m.coins === 'number') ? `コイン${m.coins}` : '',
        (typeof m.diamonds === 'number') ? `ダイヤ${m.diamonds}` : '',
        (typeof m.trophy === 'number') ? `トロフィー×${m.trophy}` : '',
        `称号「${m.title}」`,
      ].filter(Boolean).join('・');
      const label = m.mode === 'ex' ? `EX制覇（9連勝）` : `${m.streak}連勝`;
      return `<div class="boss-rush-trophy${got ? ' got' : ''}"><span>${got ? '★' : '☆'} ${label}</span><span>${esc(reward)}</span></div>`;
    }).join('');
  const titlesHtml = bossRushSave.titles.length
    ? bossRushSave.titles.map(t => `<span class="boss-rush-title-chip">${esc(t)}</span>`).join('')
    : '<span class="boss-rush-note">まだ称号はないよ。連勝して手に入れよう！</span>';
  const rosterHtml = roster.length
    ? roster.map(e => `<span class="boss-rush-roster-chip">${esc(e.name)}</span>`).join('')
    : '<span class="boss-rush-note">まだクリアしたボスがいないよ。ステージをクリアすると、ここに並ぶよ。</span>';
  body.innerHTML = `
    <div class="boss-rush-records">
      <div>ベスト連勝: <b>${bossRushSave.bestStreak}連勝</b></div>
      <div>ベストスコア: <b>${bossRushSave.bestScore}</b></div>
      <div>挑戦回数: <b>${bossRushSave.totalRuns}回</b>・合計勝利: <b>${bossRushSave.totalWins}勝</b></div>
    </div>
    <div class="boss-rush-section-title">モード</div>
    <div class="boss-rush-modes">
      <button class="btn boss-rush-mode-btn" id="btn-boss-rush-normal" ${roster.length === 0 ? 'disabled' : ''}>通常ラッシュ<span class="menu-btn-desc">クリアしたボスとステージ順に戦う（${roster.length}体）</span></button>
      <button class="btn boss-rush-mode-btn" id="btn-boss-rush-random" ${roster.length === 0 ? 'disabled' : ''}>ランダムラッシュ<span class="menu-btn-desc">同じ顔ぶれをシャッフルして戦う</span></button>
      <button class="btn boss-rush-mode-btn" id="btn-boss-rush-ex" ${exUnlocked ? '' : 'disabled'}>試練ラッシュ<span class="menu-btn-desc">${exUnlocked ? '怒りのボス9体と戦う' : 'ステージ17をクリアすると解放されるよ'}</span></button>
    </div>
    <div class="boss-rush-note">入場で胃袋を1つ使うよ。ボス戦の経験値・コインは普通にもらえるよ。合間では3回までHP・MPを50%回復できるよ（ポーションは戦闘中に使えるよ）。全滅するとコイン-20%で終了するよ。途中でやめても記録は残るけど、ラッシュの途中経過はセーブされないよ。</div>
    <div class="boss-rush-section-title">トロフィー（マイルストーン）</div>
    <div class="boss-rush-trophies">${milestoneRows}</div>
    <div class="boss-rush-section-title">称号</div>
    <div class="boss-rush-titles">${titlesHtml}</div>
    <div class="boss-rush-section-title">戦えるボス</div>
    <div class="boss-rush-roster">${rosterHtml}</div>`;
  const closeBtn = document.getElementById('btn-boss-rush-close');
  if (closeBtn) closeBtn.style.display = '';
  wireBossRushModeButtons();
  if (typeof openModal === 'function') openModal('boss-rush-modal');
  else modal.style.display = 'flex';
}

function wireBossRushModeButtons(): void {
  const wire = (id: string, mode: BossRushMode) => {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.addEventListener('click', () => { startBossRush(mode); });
  };
  wire('btn-boss-rush-normal', 'normal');
  wire('btn-boss-rush-random', 'random');
  wire('btn-boss-rush-ex', 'ex');
}

function closeBossRushModal(): void {
  if (typeof closeModal === 'function') closeModal('boss-rush-modal');
  else {
    const modal = document.getElementById('boss-rush-modal');
    if (modal) modal.style.display = 'none';
  }
}

/** ラッシュを開始する（胃袋を1つ使って、最初のボスへ） */
function startBossRush(mode: BossRushMode): void {
  const queue = getBossRushRoster(mode);
  if (queue.length === 0) {
    if (typeof window.showToast === 'function') window.showToast('戦えるボスがいないよ。ステージをクリアしてこよう！');
    return;
  }
  if (mode === 'ex' && !isBossRushExUnlocked()) {
    if (typeof window.showToast === 'function') window.showToast('ステージ17をクリアすると解放されるよ');
    return;
  }
  if (typeof regenStamina === 'function') regenStamina();
  if (typeof stamina !== 'undefined' && stamina <= 0) {
    // 2026/12/05 修正(横断点検): 旧称「スタミナ」と「待てば回復する」案内が残っていた。
    // 胃袋は待っても回復しない(食べ物でのみ回復)ため、ステージ出発と同じ案内文を使う。
    const helpMsg = (typeof getStomachDepletedHelpMessage === 'function')
      ? getStomachDepletedHelpMessage()
      : '胃袋が空っぽ…ボックスの子を食べるか、非常食で満たそう';
    if (typeof window.showToast === 'function') window.showToast(helpMsg);
    if (typeof SFX !== 'undefined' && typeof SFX.cancel === 'function') SFX.cancel();
    return;
  }
  if (typeof consumeStamina === 'function') consumeStamina((typeof STAMINA_COST_STAGE !== 'undefined') ? STAMINA_COST_STAGE : 1);
  bossRushState = {
    active: true, mode, queue, index: 0, wins: 0, score: 0,
    healUsesLeft: BOSS_RUSH_HEAL_USES,
    prevStageNo: (typeof currentStageNo !== 'undefined') ? currentStageNo : null,
    prevMapMode: (typeof currentMapMode !== 'undefined') ? currentMapMode : 'stage',
  };
  closeBossRushModal();
  startBossRushFight();
}

/** キューの次のボスと戦う */
function startBossRushFight(): void {
  const st = bossRushState;
  if (!st || !st.active) return;
  const entry = st.queue[st.index];
  if (!entry) { finishBossRush(true); return; }
  // 戦闘の文脈をボスのステージに合わせる（BGM・倍率が通常のボス戦と同じになる）。
  if (typeof currentStageNo !== 'undefined') currentStageNo = entry.isEx ? 10 : entry.stageNo;
  if (typeof currentMapMode !== 'undefined') currentMapMode = 'bossArena';
  const enemy = buildBossRushEnemy(entry);
  if (!enemy) {
    if (typeof window.showToast === 'function') window.showToast('ボスが出てこなかったよ');
    finishBossRush(false);
    return;
  }
  bossRushFightTurns = 0;
  const stageNoForBgm = entry.isEx ? 10 : entry.stageNo;
  const start = () => {
    if (typeof window.actuallyStartBattle === 'function') window.actuallyStartBattle(enemy);
    // startBattle の導入演出を通らないため、ボスBGMはここで流す。
    if (typeof window.playBgm === 'function' && typeof window.getBossBgm === 'function') {
      window.playBgm(window.getBossBgm(stageNoForBgm));
    }
  };
  if (typeof window.beginBattleWithLoading === 'function') window.beginBattleWithLoading(start);
  else start();
}

/** 合間の画面（つぎのボスへ／回復してつぎへ／やめる） */
function showBossRushBetween(): void {
  const st = bossRushState;
  if (!st || !st.active) return;
  const modal = document.getElementById('boss-rush-modal');
  const body = document.getElementById('boss-rush-body');
  if (!modal || !body) return;
  const next = st.queue[st.index];
  if (!next) { finishBossRush(true); return; }
  const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s: string) => s;
  const modeLabel = st.mode === 'ex' ? '試練ラッシュ' : (st.mode === 'random' ? 'ランダムラッシュ' : '通常ラッシュ');
  body.innerHTML = `
    <div class="boss-rush-between">
      <div class="boss-rush-between-title">${st.wins}連勝！ スコア ${st.score}</div>
      <div class="boss-rush-next">つぎは「${esc(next.name)}」（${modeLabel} ${st.index + 1}/${st.queue.length}体目）</div>
      <div class="boss-rush-note">回復はあと${st.healUsesLeft}回使えるよ（HP・MPを50%回復）。ポーションは戦闘中に使えるよ。</div>
    </div>
    <div class="boss-rush-modes">
      <button class="btn boss-rush-mode-btn" id="btn-boss-rush-next">つぎのボスへ</button>
      <button class="btn boss-rush-mode-btn" id="btn-boss-rush-heal" ${st.healUsesLeft <= 0 ? 'disabled' : ''}>回復してつぎへ（のこり${st.healUsesLeft}回）</button>
      <button class="btn boss-rush-mode-btn" id="btn-boss-rush-quit">やめる</button>
    </div>`;
  const closeBtn = document.getElementById('btn-boss-rush-close');
  if (closeBtn) closeBtn.style.display = 'none';
  const nextBtn = document.getElementById('btn-boss-rush-next');
  if (nextBtn) nextBtn.addEventListener('click', () => { closeBossRushModal(); startBossRushFight(); });
  const healBtn = document.getElementById('btn-boss-rush-heal');
  if (healBtn) healBtn.addEventListener('click', () => {
    if (!bossRushState || !bossRushState.active || bossRushState.healUsesLeft <= 0) return;
    bossRushState.healUsesLeft -= 1;
    healBossRushParty(BOSS_RUSH_HEAL_PCT);
    if (typeof window.showToast === 'function') window.showToast('HP・MPを50%回復した！');
    closeBossRushModal();
    startBossRushFight();
  });
  const quitBtn = document.getElementById('btn-boss-rush-quit');
  if (quitBtn) quitBtn.addEventListener('click', () => { finishBossRush(false); });
  if (typeof openModal === 'function') openModal('boss-rush-modal');
  else modal.style.display = 'flex';
}

/** 結果の画面（連勝数・スコア・ベスト・新しくもらった称号） */
function showBossRushResult(wins: number, score: number, mode: BossRushMode, completed: boolean, isBestStreak: boolean, isBestScore: boolean): void {
  const modal = document.getElementById('boss-rush-modal');
  const body = document.getElementById('boss-rush-body');
  if (!modal || !body) return;
  const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s: string) => s;
  const modeLabel = mode === 'ex' ? '試練ラッシュ' : (mode === 'random' ? 'ランダムラッシュ' : '通常ラッシュ');
  const title = completed ? 'ボスラッシュ制覇！' : 'ボスラッシュ終了！';
  const bestMarks = [
    isBestStreak ? 'ベスト連勝を更新！' : '',
    isBestScore ? 'ベストスコアを更新！' : '',
  ].filter(Boolean).join('　');
  const titlesHtml = bossRushSave.titles.length
    ? bossRushSave.titles.map(t => `<span class="boss-rush-title-chip">${esc(t)}</span>`).join('')
    : '<span class="boss-rush-note">まだ称号はないよ</span>';
  body.innerHTML = `
    <div class="boss-rush-between">
      <div class="boss-rush-between-title">${title}</div>
      <div class="boss-rush-next">${modeLabel}：${wins}連勝・スコア ${score}</div>
      ${bestMarks ? `<div class="boss-rush-best">${esc(bestMarks)}</div>` : ''}
      <div class="boss-rush-records">
        <div>ベスト連勝: <b>${bossRushSave.bestStreak}連勝</b></div>
        <div>ベストスコア: <b>${bossRushSave.bestScore}</b></div>
      </div>
    </div>
    <div class="boss-rush-section-title">称号</div>
    <div class="boss-rush-titles">${titlesHtml}</div>`;
  const closeBtn = document.getElementById('btn-boss-rush-close');
  if (closeBtn) closeBtn.style.display = '';
  if (typeof openModal === 'function') openModal('boss-rush-modal');
  else modal.style.display = 'flex';
}

document.getElementById('btn-open-boss-rush')?.addEventListener('click', openBossRushModal);
document.getElementById('btn-boss-rush-close')?.addEventListener('click', closeBossRushModal);

(window as any).isBossRushActive = isBossRushActive;
(window as any).getBossRushRoster = getBossRushRoster;
(window as any).getBossRushSaveState = getBossRushSaveState;
(window as any).restoreBossRushSaveState = restoreBossRushSaveState;
(window as any).openBossRushModal = openBossRushModal;
(window as any).closeBossRushModal = closeBossRushModal;
(window as any).startBossRush = startBossRush;
(window as any).runBossRushVictory = runBossRushVictory;
(window as any).onBossRushWipe = onBossRushWipe;
(window as any).onBossRushRetire = onBossRushRetire;
(window as any).onBossRushRoundStart = onBossRushRoundStart;
(window as any).calcBossRushFightScore = calcBossRushFightScore;
(window as any).isBossRushExUnlocked = isBossRushExUnlocked;
(window as any).buildBossRushEnemy = buildBossRushEnemy;
(window as any).healBossRushParty = healBossRushParty;
