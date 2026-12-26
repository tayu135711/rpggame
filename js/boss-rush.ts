/* =========================================================
   boss-rush.ts — ボスラッシュ20連戦 (2026/12/09 新規追加)
   依存: config.ts(STAGE_BOSS_TYPE_IDX/KIN_KING_*), maze-generate.ts(spawnBoss),
         maze-render.ts(clearStageObjects/setupMazeFloor), battle-ui.ts(startBattle/endBattle),
         sailing.ts(ゲート近接・遷移), ship-parts.ts(grantShipPart),
         island-shop.ts(createEffectEquipItem), story.ts(showDialogue)

   ステージ17(菌王)クリア後、しんかい・封印海域(第4海域)に現れる謎のゲートから
   歴代ボス20連戦に挑む。HP/MPは持ち越し、小休止の回復なし、にげる・捕獲不可。
   強さは一律倍率ではなく戦いごとの目標HP・目標攻撃へ寄せる正規化カーブ
   (目標HP=4000×1.06^i、目標攻撃=58×1.045^i。シミュレーションで確定済み)。
   5連勝ごとに節目コイン(生涯一度だけ)、制覇で船首像「しんかいの門の船首像」・
   装備「おうごんのゲートマント」・だいじなもの「ありがとうの手紙」と感謝の一幕。
   記録はセーブ任意項目 bossRushGate(旧ボスラッシュ bossRush とは別項目)。
========================================================= */

// ---------------------------------------------------------
// 対戦表と目標カーブ
// ---------------------------------------------------------
const BOSS_RUSH_GATE = { areaId: 4, x: 3000, z: 155 };
const BOSS_RUSH_GATE_NEAR_RADIUS = 16;
const BOSS_RUSH_GATE_TOUCH_RADIUS = 5.5;
const BOSS_RUSH_TOTAL_FIGHTS = 20;

/** 20連戦の相手。typeIdx は ENEMY_TYPES の添字、originStage は登場演出・BGM・複数回攻撃の帯に使う出身ステージ */
const BOSS_RUSH_LINEUP: Array<{ typeIdx: number; originStage: number }> = [
  { typeIdx: 1,  originStage: 1 },   // 1: バースデーケーキ王
  { typeIdx: 90, originStage: 2 },   // 2: ジンジャーブレッド将軍
  { typeIdx: 13, originStage: 3 },   // 3: ココナッツ大将軍
  { typeIdx: 15, originStage: 4 },   // 4: ケガ二マン
  { typeIdx: 91, originStage: 5 },   // 5: ぷかぷかいか
  { typeIdx: 92, originStage: 6 },   // 6: クラーケン大王
  { typeIdx: 93, originStage: 7 },   // 7: ブリトーファイター
  { typeIdx: 94, originStage: 8 },   // 8: まるパンファイター
  { typeIdx: 36, originStage: 9 },   // 9: カニ衛兵隊長・壱
  { typeIdx: 37, originStage: 9 },   // 10: カニ衛兵隊長・弐
  { typeIdx: 38, originStage: 9 },   // 11: カニ衛兵隊長・参
  { typeIdx: 39, originStage: 9 },   // 12: カニロード
  { typeIdx: 95, originStage: 11 },  // 13: バーガーファイター(直接指定を目標値へ差し替え)
  { typeIdx: 41, originStage: 12 },  // 14: マロンライダー
  { typeIdx: 42, originStage: 13 },  // 15: ダークモンブラン
  { typeIdx: 45, originStage: 14 },  // 16: キーンとひめ
  { typeIdx: 96, originStage: 15 },  // 17: パンプキンナイト
  { typeIdx: 97, originStage: 16 },  // 18: わたあめおばけ
  { typeIdx: 66, originStage: 3 },   // 19: ムキムキマン
  { typeIdx: 68, originStage: 17 },  // 20: 菌王(仮の姿から3形態変化を1戦として扱う)
];

/** 目標HPカーブ。1戦目4000はステージ17ボス第3形態(3927)と同級 */
function bossRushTargetHp(fightIndex: number): number {
  return Math.round(4000 * Math.pow(1.06, fightIndex));
}
/** 目標攻撃カーブ。菌王は第3形態(のこりび)の攻撃をこの値へ寄せる */
function bossRushTargetAtk(fightIndex: number): number {
  return Math.round(58 * Math.pow(1.045, fightIndex));
}

/** 5連勝ごとの節目コイン(生涯一度だけ。回復アイテムは入れない) */
const BOSS_RUSH_MILESTONES: Array<{ wins: number; coins: number }> = [
  { wins: 5, coins: 3000 },
  { wins: 10, coins: 5000 },
  { wins: 15, coins: 8000 },
  { wins: 20, coins: 12000 },
];

/** spawnBoss と同じ出現倍率の決め方(ステージ1〜3だけ専用倍率) */
function bossRushSpawnMults(originStage: number): { hpMult: number; atkMult: number } {
  const hpMult = originStage === 1
    ? (typeof window.BOSS_HP_MULT_STAGE1 === 'number' ? window.BOSS_HP_MULT_STAGE1 : 3)
    : originStage === 2
      ? (typeof window.BOSS_HP_MULT_STAGE2 === 'number' ? window.BOSS_HP_MULT_STAGE2 : 4.5)
      : originStage === 3
        ? (typeof window.BOSS_HP_MULT_STAGE3 === 'number' ? window.BOSS_HP_MULT_STAGE3 : 5)
        : (typeof window.BOSS_HP_MULT === 'number' ? window.BOSS_HP_MULT : 8.5);
  const atkMult = originStage === 1
    ? (typeof window.BOSS_ATK_MULT_STAGE1 === 'number' ? window.BOSS_ATK_MULT_STAGE1 : 1.0)
    : 1.6;
  return { hpMult, atkMult };
}

/** 菌王の4形態ぶんのHP合計(boost=1のとき)。目標HPはこの合計へ寄せる */
function bossRushKinKingPoolHp(): number {
  const forms = (typeof window !== 'undefined' && Array.isArray((window as any).KIN_KING_FORM_TYPE_IDX))
    ? (window as any).KIN_KING_FORM_TYPE_IDX as number[] : [68, 52, 53, 54];
  const mults = (typeof window !== 'undefined' && (window as any).KIN_KING_FORM_HP_MULT)
    ? (window as any).KIN_KING_FORM_HP_MULT as Record<number, number> : { 68: 0.4, 52: 0.5, 53: 0.6, 54: 0.85 };
  const types = (typeof window !== 'undefined' && Array.isArray(window.ENEMY_TYPES)) ? window.ENEMY_TYPES : [];
  const { hpMult } = bossRushSpawnMults(17);
  let pool = 0;
  forms.forEach((idx, i) => {
    const t = types[idx];
    if (!t) return;
    let hp = (t.baseHp || 100) * hpMult * (typeof mults[idx] === 'number' ? mults[idx] : 1);
    // 正規化の基準は「覚醒で最大HPの50%ぶん復帰する」前提の合計(設計時の目標カーブ)。
    // 実際の覚醒回復は2026/12/10に100%・2026/12/24に70%となり、実総HPはこの
    // 基準合計より多い(70%現在で約7%上)。基準自体は目標カーブを保つため変えない。
    if (i === forms.length - 1) hp *= 1.5;
    pool += hp;
  });
  return Math.max(1, Math.round(pool));
}

/** 戦いごとの出現倍率。目標HP・目標攻撃へ寄せる */
function bossRushBoostFor(fightIndex: number): { hpMult: number; atkMult: number } {
  const entry = BOSS_RUSH_LINEUP[fightIndex];
  if (!entry) return { hpMult: 1, atkMult: 1 };
  const types = (typeof window !== 'undefined' && Array.isArray(window.ENEMY_TYPES)) ? window.ENEMY_TYPES : [];
  const baseType = types[entry.typeIdx];
  const targetHp = bossRushTargetHp(fightIndex);
  const targetAtk = bossRushTargetAtk(fightIndex);
  const mults = bossRushSpawnMults(entry.originStage);
  if (fightIndex === BOSS_RUSH_TOTAL_FIGHTS - 1) {
    // 菌王: HPは4形態合計、攻撃は第3形態(のこりび菌王 idx54)を目標値へ寄せる
    const finalType = types[54];
    return {
      hpMult: targetHp / bossRushKinKingPoolHp(),
      atkMult: finalType ? targetAtk / ((finalType.atk || 44) * mults.atkMult) : 1,
    };
  }
  if (!baseType) return { hpMult: 1, atkMult: 1 };
  return {
    hpMult: targetHp / ((baseType.baseHp || 100) * mults.hpMult),
    atkMult: targetAtk / ((baseType.atk || 10) * mults.atkMult),
  };
}

// ---------------------------------------------------------
// 記録(セーブ対象 bossRushGate)
// ---------------------------------------------------------
interface BossRushRecord {
  bestStreak: number;
  cleared: boolean;
  claimedMilestones: number[];
  letterOwned: boolean;
  thanksSeen: boolean;
  gateNoticeSeen: boolean;
}
let bossRushRecord: BossRushRecord = {
  bestStreak: 0, cleared: false, claimedMilestones: [], letterOwned: false, thanksSeen: false, gateNoticeSeen: false,
};

function bossRushDefaultRecord(): BossRushRecord {
  return { bestStreak: 0, cleared: false, claimedMilestones: [], letterOwned: false, thanksSeen: false, gateNoticeSeen: false };
}

function getBossRushSaveState(): BossRushRecord {
  return {
    bestStreak: bossRushRecord.bestStreak,
    cleared: bossRushRecord.cleared,
    claimedMilestones: bossRushRecord.claimedMilestones.slice(),
    letterOwned: bossRushRecord.letterOwned,
    thanksSeen: bossRushRecord.thanksSeen,
    gateNoticeSeen: bossRushRecord.gateNoticeSeen,
  };
}

function restoreBossRushSaveState(raw: any): void {
  const rec = bossRushDefaultRecord();
  if (raw && typeof raw === 'object') {
    if (typeof raw.bestStreak === 'number' && Number.isFinite(raw.bestStreak)) {
      rec.bestStreak = Math.max(0, Math.min(BOSS_RUSH_TOTAL_FIGHTS, Math.floor(raw.bestStreak)));
    }
    rec.cleared = raw.cleared === true;
    if (Array.isArray(raw.claimedMilestones)) {
      // 2026/12/25修正(周AF): 重複した節目記録を除き、昇順にそろえる
      rec.claimedMilestones = Array.from(new Set(raw.claimedMilestones
        .filter((w: any) => typeof w === 'number' && BOSS_RUSH_MILESTONES.some(m => m.wins === w))))
        .sort((a: number, b: number) => a - b);
    }
    rec.letterOwned = raw.letterOwned === true;
    rec.thanksSeen = raw.thanksSeen === true;
    rec.gateNoticeSeen = raw.gateNoticeSeen === true;
  }
  bossRushRecord = rec;
  // 2026/12/25修正(周BB・無限の島と同系統): 記録の復元はセーブ置き換えの
  // 合図。置き換え前の連戦を残すと、旧連戦の勝利で新セーブへ節目・
  // 制覇報酬が入っていた。連戦と島シーンの待ちをここで落とす。
  bossRushRun = { active: false, fightIndex: 0, wins: 0 };
  bossRushRunGen++;
  bossRushScenePending = false;
  updateBossRushIndicator();
}

function getBossRushRecord(): BossRushRecord {
  return getBossRushSaveState();
}

function saveBossRushRecord(): void {
  if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
}

/** ステージ17(菌王)クリア後にゲートが開く */
function isBossRushUnlocked(): boolean {
  return typeof isStageCleared === 'function' && isStageCleared(17);
}

// ---------------------------------------------------------
// 挑戦の進行
// ---------------------------------------------------------
interface BossRushRunState {
  active: boolean;
  fightIndex: number;
  wins: number;
}
let bossRushRun: BossRushRunState = { active: false, fightIndex: 0, wins: 0 };
// 2026/12/26修正(周CC): 挑戦の世代。勝利後の結果表示・次戦出現の待ち中に
// 中断・セーブ置き換え・新しい挑戦が始まると、旧挑戦の処理が新しい場面へ
// 漏れていた(次戦が新挑戦へ出現・旧制覇の島帰還/獲得一覧)。待ち処理は
// 開始時の世代と一致するときだけ進める(周BB無限の島の横展開)。
let bossRushRunGen = 0;

function isBossRushBattleActive(): boolean {
  return bossRushRun.active;
}

function bossRushBossName(fightIndex: number): string {
  // 2026/12/24 修正(リリース前チェック3周目): 20戦目の菌王は形態変化で
  // 実際の敵名が変わるため、進行表示も現在の敵名を優先する
  // (対戦表の開始時名のままだと「寄生虫ビブリオ」で止まっていた)。
  const bs: any = (typeof battleState !== 'undefined') ? battleState : null;
  const cur = bs && Array.isArray(bs.enemies)
    ? bs.enemies.find((en: any) => en && en.hp > 0 && en.type && en.type.name) : null;
  if (cur) return cur.type.name;
  const entry = BOSS_RUSH_LINEUP[fightIndex];
  if (!entry) return '';
  const types = (typeof window !== 'undefined' && Array.isArray(window.ENEMY_TYPES)) ? window.ENEMY_TYPES : [];
  const t = types[entry.typeIdx];
  return t && t.name ? t.name : '';
}

/** 戦闘画面の「○戦目 / 20」表示。戦闘中だけ出す */
function updateBossRushIndicator(): void {
  const el = document.getElementById('boss-rush-indicator');
  if (!el) return;
  // window.battleState は戦闘開始直後の再同期より前に呼ばれるため、実体の battleState を見る
  const inBattle = typeof battleState !== 'undefined' && !!battleState;
  if (bossRushRun.active && inBattle) {
    el.textContent = `⚔️ ${bossRushRun.fightIndex + 1}戦目 / ${BOSS_RUSH_TOTAL_FIGHTS} ${bossRushBossName(bossRushRun.fightIndex)}`;
    el.style.display = 'block';
    el.style.opacity = '1';
    el.style.visibility = 'visible';
  } else if (el.style.display !== 'none') {
    // loop34島: 消える側も二値にしない(無限の島の進行表示と同作法)。
    // displayは残し、遷移(0.25秒)後にvisibilityで畳む
    el.style.opacity = '0';
    el.style.visibility = 'hidden';
  }
}

/** 決戦アリーナを作る(試練の祭壇 enterExArena と同じ作法) */
function setupBossRushArena(): void {
  clearStageObjects();
  setupMazeFloor();
  // 金色の門にふさわしい、暗く金に光る雰囲気
  scene.fog.color.setHex(0x1a1426);
  scene.fog.near = 8;
  scene.fog.far = 26;
  scene.background.setHex(0x0d0a18);
  hemi.intensity = 0.85;
  sun.intensity = 0.4;
  wallMat.color.setHex(0x4a3f2a);
  mazeFloorMat.color.setHex(0x2a2138);
  const half = 10;
  addWallSegment(0, -half, half * 2, WALL_THICKNESS);
  addWallSegment(0, half, half * 2, WALL_THICKNESS);
  addWallSegment(-half, 0, WALL_THICKNESS, half * 2);
  addWallSegment(half, 0, WALL_THICKNESS, half * 2);
  spawnTorch(-6, -8); spawnTorch(6, -8); spawnTorch(-6, 6); spawnTorch(6, 6);
  // 奥に金色の門(輪+柱+光の玉)。既存の3D部品の組み合わせのみ
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, emissive: 0xff9a2a, emissiveIntensity: 0.5, flatShading: true, roughness: 0.45 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.16, 8, 28), goldMat);
  ring.position.set(0, 2.6, -9.2);
  scene.add(ring);
  stageDecorations.push(ring);
  [-2.6, 2.6].forEach(px => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.6, 0.35), goldMat);
    post.position.set(px, 2.3, -9.2);
    scene.add(post);
    stageDecorations.push(post);
  });
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.95 }));
  orb.position.set(0, 5.4, -9.2);
  scene.add(orb);
  stageDecorations.push(orb);
  player.position.set(0, 0, 4);
  player.rotation.y = Math.PI;
  fieldPartyModels.forEach((m: any, i: number) => { m.position.set(0, 0, Math.min(4 + 1.3 * (i + 1), half - 0.9)); });
}

/**
 * ボス出現に失敗したときの締め(2026/12/25 周AF)。
 * 挑戦中なのに戦う相手がいないアリーナへ残さず、連勝記録を締めて島へ戻す。
 */
function failBossRushSpawn(): void {
  if (!bossRushRun.active) return;
  finishBossRushRun('interrupt');
  if (typeof showToast === 'function') showToast('……何かが おかしい。安全な場所まで もどります。');
  if (typeof openIslandOverlay === 'function') openIslandOverlay();
}

/** 次のボスを出現させて戦闘を始める */
function spawnBossRushFight(fightIndex: number): void {
  const entry = BOSS_RUSH_LINEUP[fightIndex];
  if (!entry) { failBossRushSpawn(); return; }
  bossRushRun.fightIndex = fightIndex;
  currentStageNo = entry.originStage;
  currentMapMode = 'bossArena';
  // loop18: 探索曲の頭が混ざらないよう、導入でボス曲へ切り替えるまで流さない
  const boost = bossRushBoostFor(fightIndex);
  spawnBoss(0, -6, entry.typeIdx, boost);
  const enemy = enemies[enemies.length - 1];
  if (!enemy || enemy.enemyTypeIdx !== entry.typeIdx) { failBossRushSpawn(); return; }
  (enemy as any).isBossRush = true;
  (enemy as any).bossRushFight = fightIndex + 1;
  (enemy as any).bossRushHpBoost = boost.hpMult;
  (enemy as any).bossRushAtkBoost = boost.atkMult;
  if (entry.typeIdx === 95) {
    // バーガーファイター: ステージ11の直接指定(HP6000/攻撃52)ではなく目標値へ寄せる
    const targetHp = bossRushTargetHp(fightIndex);
    const targetAtk = bossRushTargetAtk(fightIndex);
    enemy.type = Object.assign({}, enemy.type, { baseHp: targetHp, atk: targetAtk });
    enemy.hp = targetHp;
    enemy.maxHp = targetHp;
  }
  if (entry.typeIdx === 68 && typeof (window as any).scaleKinKingForm1Hp === 'function') {
    // 仮の姿ぶんのHP配分(ステージ17と同じ)。ブーストは最大HPに乗っているのでそのまま効く
    (window as any).scaleKinKingForm1Hp();
  }
  updateBossRushIndicator();
  startBattle(enemy);
}

/** 挑戦開始(航行側の遷移が終わったあとに呼ばれる) */
function beginBossRushRun(): void {
  // 2026/12/25修正(周AF): 挑戦中の再開始で連勝・獲得台帳を初期化しない
  if (!isBossRushUnlocked() || bossRushRun.active) return;
  bossRushRunGen++;
  bossRushRun = { active: true, fightIndex: 0, wins: 0 };
  // 2026/12/11 追加(獲得台帳): 20連戦中の獲得も制覇時に一覧で出す
  if (typeof window !== 'undefined' && typeof (window as any).beginStageRunLedger === 'function') (window as any).beginStageRunLedger({ kind: 'bossRush', stageNo: null, label: 'ボスラッシュ20連戦' });
  currentMapMode = 'bossArena';
  setupBossRushArena();
  if (typeof closeIslandOverlay === 'function') closeIslandOverlay();
  if (typeof showToast === 'function') showToast('⚔️ 20連戦 開始！ HPとMPは持ち越しだよ');
  spawnBossRushFight(0);
}

/** 節目コインの付与(生涯一度だけ)。付与した額を返す */
function bossRushGrantMilestone(wins: number): number {
  const milestone = BOSS_RUSH_MILESTONES.find(m => m.wins === wins);
  if (!milestone) return 0;
  if (bossRushRecord.claimedMilestones.includes(wins)) return 0;
  bossRushRecord.claimedMilestones.push(wins);
  if (typeof window.coins === 'number') window.coins += milestone.coins;
  if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(milestone.coins);
  // 2026/12/10 修正(設定の効き点検): 節目コインが島の通貨表示に反映されていなかった
  if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  return milestone.coins;
}

/** 制覇報酬の付与(二重付与防止つき)。初めて制覇したときだけ true */
function bossRushGrantClearRewards(): boolean {
  const firstClear = !bossRushRecord.cleared;
  bossRushRecord.cleared = true;
  if (typeof grantShipPart === 'function') grantShipPart('figurehead_gate');
  if (firstClear && typeof createEffectEquipItem === 'function'
    && Array.isArray((window as any).playerEquipInventory)) {
    const mantle = createEffectEquipItem('gateMantle');
    if (mantle) (window as any).playerEquipInventory.push(mantle);
  }
  return firstClear;
}

/** 挑戦を終えて島へ戻る(制覇・全滅・中断の共通の締め) */
function finishBossRushRun(reason: 'clear' | 'wipe' | 'interrupt'): void {
  // 2026/12/25修正(周AF): 終了済みの挑戦を制覇として締め直さない
  if (!bossRushRun.active) return;
  const wins = bossRushRun.wins;
  if (wins > bossRushRecord.bestStreak) bossRushRecord.bestStreak = wins;
  bossRushRun = { active: false, fightIndex: 0, wins: 0 };
  bossRushRunGen++;
  // 制覇以外では獲得一覧を出さない
  if (reason !== 'clear' && typeof window !== 'undefined' && typeof (window as any).discardStageRunLedger === 'function') (window as any).discardStageRunLedger();
  updateBossRushIndicator();
  saveBossRushRecord();
  if (reason === 'clear') {
    if (typeof showToast === 'function') showToast('🏆 20連戦 制覇！ 島へ戻ろう');
  } else if (reason === 'wipe') {
    if (typeof showToast === 'function') showToast(`20連戦は ${wins}連勝で終わった。最高記録は ${bossRushRecord.bestStreak}連勝`);
  } else {
    if (typeof showToast === 'function') showToast(`20連戦の挑戦を終えた（${wins}連勝）。最高記録は ${bossRushRecord.bestStreak}連勝`);
  }
}

/**
 * ボスラッシュの勝利処理(battle-commands.ts の勝利分岐から呼ばれる)。
 * 経験値・コイン・図鑑記録は通常のボス戦と同じに付与済みの状態で来る。
 * フィールドへ戻らず、結果表示のあと次のボス戦を始める。
 */
function onBossRushVictory(e: any): void {
  if (!bossRushRun.active) return;
  // 2026/12/24修正(周P): 同じ戦いの勝利が重なって届いても、連勝・節目・
  // 制覇報酬を二度数えない。次の戦いが出現すると wins と fightIndex がそろう。
  if (bossRushRun.wins !== bossRushRun.fightIndex) return;
  if (e && typeof e.bossRushFight === 'number'
    && e.bossRushFight !== bossRushRun.fightIndex + 1) return;
  bossRushRun.wins += 1;
  const wins = bossRushRun.wins;
  if (wins > bossRushRecord.bestStreak) bossRushRecord.bestStreak = wins;
  const milestoneCoins = bossRushGrantMilestone(wins);
  const clearedNow = wins >= BOSS_RUSH_TOTAL_FIGHTS;
  const firstClear = clearedNow ? bossRushGrantClearRewards() : false;
  saveBossRushRecord();
  const runGen = bossRushRunGen;

  showPostBattlePopups(() => {
    endBattle();
    // 2026/12/26修正(周CC): 結果表示中に挑戦が終わっていたら(島帰還・
    // セーブ置き換え・新しい挑戦)、旧挑戦の節目/制覇案内・島帰還・
    // 獲得一覧を新しい場面へ出さない。報酬は勝利時点で付与済み。
    if (runGen !== bossRushRunGen) return;
    if (!clearedNow && milestoneCoins > 0 && typeof showToast === 'function') {
      showToast(`🎉 ${wins}連勝！ 節目ボーナス ${milestoneCoins}コイン`);
    }
    if (clearedNow) {
      finishBossRushRun('clear');
      // loop21: 制覇・節目・初回報酬を1本に統合(上書きで消えない)
      if (typeof showToast === 'function') {
        showToast(`🏆 20連戦 制覇！${milestoneCoins > 0 ? ` 節目ボーナス ${milestoneCoins}コイン` : ''}${firstClear ? ' 船首像とマントを手に入れた！' : ''} 島へ戻ろう`);
      }
      if (typeof openIslandOverlay === 'function') openIslandOverlay();
      // 2026/12/11 追加(獲得台帳): 制覇時は20連戦中の獲得をステージクリアと同じ一覧で出す
      if (typeof window !== 'undefined' && typeof (window as any).finishStageRunLedger === 'function' && typeof (window as any).showStageClearResultModal === 'function') {
        const loot = (window as any).finishStageRunLedger();
        // 2026/12/16 修正(モーション点検ループ37島): 700msの待ちが実時間で、
        // 制覇直後に縦持ち・タブ非表示にすると獲得一覧がゲート裏で開いていた
        // (無限の島の同型はループ26で保留化済みの横展開漏れ)。共通の保留
        // タイマーで残り時間を保持する(待ち時間・一覧の中身は不変)。
        const genAfterFinish = bossRushRunGen;
        const showLoot = () => {
          // 周CC: 待ち中に新しい挑戦・セーブ置き換えが始まっていたら出さない
          if (genAfterFinish !== bossRushRunGen || bossRushRun.active) return;
          // loop21: 感謝会話中は獲得一覧を保留する
          if ((window as any).dialogueOpen) { const retry = (window as any).scheduleHeldTimeout; if (typeof retry === 'function') retry(showLoot, 500); else showLoot(); return; }
          (window as any).showStageClearResultModal(loot, 'ボスラッシュ20連戦', undefined, 'とじる');
        };
        const scheduleLoot = (window as any).scheduleHeldTimeout as
          ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
        if (typeof scheduleLoot === 'function') scheduleLoot(showLoot, 700);
        else setTimeout(showLoot, 700);
      }
      return;
    }
    // 次の戦いへ。少し間を置いてから出現させる(結果表示と重ならないように)
    // 2026/12/16 修正(モーション点検ループ37島): この700msも実時間で、
    // 縦持ち・タブ非表示の裏で次の戦いが始まり案内トーストが消費されて
    // いた。共通の保留タイマーで待つ(待ち時間・出現内容は不変)。
    const spawnNext = () => {
      if (!bossRushRun.active || runGen !== bossRushRunGen) return;
      if (typeof showToast === 'function') showToast(`⚔️ ${wins + 1}戦目 / ${BOSS_RUSH_TOTAL_FIGHTS}`);
      spawnBossRushFight(wins);
    };
    const scheduleNext = (window as any).scheduleHeldTimeout as
      ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
    if (typeof scheduleNext === 'function') scheduleNext(spawnNext, 700);
    else setTimeout(spawnNext, 700);
  });
}

/** 全滅時の締め(battle-ui.ts のゲームオーバー処理から呼ばれる。島への帰還は通常の全滅処理が行う) */
function onBossRushWipe(): void {
  if (!bossRushRun.active) return;
  finishBossRushRun('wipe');
}

/** 島へ戻る経路で挑戦が中断されたときの締め(openIslandOverlay から呼ばれる) */
function onBossRushRunInterrupted(): void {
  if (!bossRushRun.active) return;
  finishBossRushRun('interrupt');
}

// ---------------------------------------------------------
// ゲートへの近接(航行側から呼ばれる)
// ---------------------------------------------------------
let bossRushGateNearToastAt = 0;
let bossRushGateConfirmCooldownUntil = 0;
let bossRushGateInside = false;
// 島での連絡・感謝シーンの表示中(既読化は会話完了後。二重開始防止用)
let bossRushScenePending = false;

/**
 * 航行更新から毎フレーム呼ばれる。近づくと案内、触れると確認ダイアログ。
 * blocked は航行側の遷移中・海図表示中などの抑止状態。
 */
function bossRushGateUpdate(boatX: number, boatZ: number, areaId: number, blocked: boolean): void {
  if (areaId !== BOSS_RUSH_GATE.areaId || blocked) return;
  if (!isBossRushUnlocked()) return;
  if (bossRushRun.active) return;
  const dist = Math.hypot(boatX - BOSS_RUSH_GATE.x, boatZ - BOSS_RUSH_GATE.z);
  const now = performance.now();
  // 触れた瞬間だけ聞く。輪の中に留まっている間は聞き直さない(離れたら再び聞く)
  if (dist > BOSS_RUSH_GATE_TOUCH_RADIUS + 3) bossRushGateInside = false;
  if (dist <= BOSS_RUSH_GATE_TOUCH_RADIUS) {
    if (bossRushGateInside) return;
    bossRushGateInside = true;
    if (now < bossRushGateConfirmCooldownUntil) return;
    if (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen) return;
    if (typeof dialogueOpen !== 'undefined' && dialogueOpen) return;
    bossRushGateConfirmCooldownUntil = now + 1500;
    const bestLine = bossRushRecord.cleared
      ? '制覇済み。もう一度挑めるよ。'
      : (bossRushRecord.bestStreak > 0 ? `最高記録は ${bossRushRecord.bestStreak}連勝。` : '');
    openConfirmDialog({
      id: 'boss-rush-gate',
      message: `謎のゲートが 金色に光っている……！\n歴代ボス20連戦に 挑みますか？\n・HPとMPは持ち越し。休憩での回復はありません\n・回復は 戦闘中の道具と技だけ\n・にげたり、つかまえたりはできません\n・途中でやめると 挑戦は終わります${bestLine ? `\n${bestLine}` : ''}`,
      yesLabel: '挑む',
      noLabel: 'やめる',
      initialFocus: 'no',
      keyboardFollowsFocus: true, // 2026/12/10 誤タップ点検: 近づくと出る確認のため決定キーの誤爆を防ぐ
      onYes: () => {
        if (typeof (window as any).sailEnterBossRushGate === 'function') (window as any).sailEnterBossRushGate();
      },
      onNo: () => { bossRushGateConfirmCooldownUntil = performance.now() + 2500; },
    });
    return;
  }
  if (dist <= BOSS_RUSH_GATE_NEAR_RADIUS && now - bossRushGateNearToastAt > 8000) {
    bossRushGateNearToastAt = now;
    if (typeof showToast === 'function') showToast('✨ 謎のゲートが光っている……近づくと20連戦に挑める');
  }
}

// ---------------------------------------------------------
// 島での一幕(タケオの連絡と感謝のシーン)
// ---------------------------------------------------------
/**
 * 島を開くときに呼ばれる。感謝シーンかゲートの連絡を流す場合は true を返し、
 * 会話のあと reopen() で島を開き直す(openIslandOverlay のエンディングと同じ作法)。
 * タケオの新規行は無音配線(voice なし)。録音候補は完了報告に一覧する。
 */
function maybeBossRushIslandScene(reopen: () => void): boolean {
  if (!isBossRushUnlocked()) return false;
  if (bossRushScenePending) return false;
  // 2026/12/25修正(周BB・無限の島と同系統): 既読化は会話完了後にする。
  // 開始時点で既読にすると、会話中の再読み込みでシーンが消えてしまう。
  // 手紙だけは先に渡して保存し、再読み込みでも失わないようにする。
  if (bossRushRecord.cleared && !bossRushRecord.thanksSeen) {
    bossRushScenePending = true;
    const sceneGen = bossRushRunGen;
    bossRushRecord.letterOwned = true;
    saveBossRushRecord();
    showDialogue([
      { name: 'タケオ', voice: 'takeo_174', text: '……やったな。20連戦、制覇だ' },
      { name: '桜餅', expression: 'joy', text: 'すごいです！ 歴代のボスみんなに勝つなんて！' },
      { name: 'タケオ', voice: 'takeo_175', text: '……ここまで遊んでくれて、ありがとう' },
      { name: '桜餅', text: 'これからも、くうたびをよろしくね！' },
      { name: 'タケオ', voice: 'takeo_176', text: 'ほら、手紙だ。もちものから いつでも読み返せる' },
    ], () => {
      bossRushScenePending = false;
      // 周DE: 会話中にセーブが置き換わっていたら、置き換え後の記録へ
      // 既読・手紙取得を書かず島も開き直さない(世代は復元で進む)
      if (sceneGen !== bossRushRunGen) return;
      bossRushRecord.thanksSeen = true;
      saveBossRushRecord();
      if (typeof showToast === 'function') showToast('💌 だいじなもの「ありがとうの手紙」を手に入れた！');
      reopen();
    });
    return true;
  }
  if (!bossRushRecord.gateNoticeSeen) {
    bossRushScenePending = true;
    const sceneGen = bossRushRunGen;
    showDialogue([
      { name: 'タケオ', voice: 'takeo_171', text: '……おい。しんかいの海で、おかしなものを見た' },
      { name: 'タケオ', voice: 'takeo_172', text: '金色に光る門が、海の上に浮かんでる。あれは……歴代のボスたちの気配だ' },
      { name: 'タケオ', voice: 'takeo_173', text: '20連戦を勝ち抜いた者だけが通れる、試練の門らしい。覚悟ができたら、海図を頼りに行ってみな' },
    ], () => {
      bossRushScenePending = false;
      if (sceneGen !== bossRushRunGen) return;
      bossRushRecord.gateNoticeSeen = true;
      saveBossRushRecord();
      reopen();
    });
    return true;
  }
  return false;
}

/** だいじなもの「ありがとうの手紙」を読む(もちもの画面から呼ばれる) */
function readBossRushLetter(): void {
  if (!bossRushRecord.letterOwned) return;
  const invModal = document.getElementById('inventory-modal');
  if (invModal) invModal.style.display = 'none';
  showDialogue([
    { name: 'ありがとうの手紙', text: '20連戦を勝ち抜いたあなたへ。' },
    { name: 'ありがとうの手紙', text: 'ここまで遊んでくれて、本当にありがとう。' },
    { name: 'ありがとうの手紙', text: '歴代のボスたちも、きっと驚いています。' },
    { name: 'ありがとうの手紙', text: 'これからも、くうたびの世界を楽しんでください。' },
    { name: 'ありがとうの手紙', text: '―― タケオと桜餅、仲間たちより' },
  ]);
}

/** 図鑑に出す20連戦の記録行(記録がなければ空文字) */
function bossRushDexRecordLine(): string {
  if (bossRushRecord.cleared) return '🏆 20連戦 制覇！';
  if (bossRushRecord.bestStreak > 0) return `⚔️ 20連戦 最高 ${bossRushRecord.bestStreak}連勝`;
  return '';
}

// ---------------------------------------------------------
// window 公開(他ファイル・テスト用)
// ---------------------------------------------------------
(window as any).BOSS_RUSH_GATE = BOSS_RUSH_GATE;
(window as any).BOSS_RUSH_LINEUP = BOSS_RUSH_LINEUP;
(window as any).BOSS_RUSH_MILESTONES = BOSS_RUSH_MILESTONES;
(window as any).bossRushTargetHp = bossRushTargetHp;
(window as any).bossRushTargetAtk = bossRushTargetAtk;
(window as any).bossRushBoostFor = bossRushBoostFor;
(window as any).bossRushKinKingPoolHp = bossRushKinKingPoolHp;
(window as any).isBossRushUnlocked = isBossRushUnlocked;
(window as any).isBossRushBattleActive = isBossRushBattleActive;
(window as any).getBossRushSaveState = getBossRushSaveState;
(window as any).restoreBossRushSaveState = restoreBossRushSaveState;
(window as any).getBossRushRecord = getBossRushRecord;
(window as any).bossRushGrantMilestone = bossRushGrantMilestone;
(window as any).bossRushGrantClearRewards = bossRushGrantClearRewards;
(window as any).beginBossRushRun = beginBossRushRun;
(window as any).onBossRushVictory = onBossRushVictory;
(window as any).onBossRushWipe = onBossRushWipe;
(window as any).onBossRushRunInterrupted = onBossRushRunInterrupted;
(window as any).bossRushGateUpdate = bossRushGateUpdate;
(window as any).maybeBossRushIslandScene = maybeBossRushIslandScene;
(window as any).readBossRushLetter = readBossRushLetter;
(window as any).bossRushDexRecordLine = bossRushDexRecordLine;
(window as any).updateBossRushIndicator = updateBossRushIndicator;
