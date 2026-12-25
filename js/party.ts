/* =========================================================
   party.js — パーティ管理・フィールド追従・トースト通知
   依存: config.js, models-*.js(旧models.js。2026/08/11分割: common→trainer→scenery→stage1→stage2-3→stage4-5→stage6〜9→enemy-types) (buildTrainerModel, ENEMY_TYPES)
   読み込み順: config.js → models-*.js(旧models.js。2026/08/11分割: common→trainer→scenery→stage1→stage2-3→stage4-5→stage6〜9→enemy-types) → maze-*.js → party.js
========================================================= */

/**
 * 型定義 (2026/08/24 フェーズ2で追加)
 *
 * save.ts の FighterForSave / freshness.ts の FighterLike は、party.ts が
 * まだ型付けされていない間の暫定的な最小サブセットとして用意されていた
 * (両ファイルのコメントに「本格的な Fighter 型は party.ts を型付けする
 * タイミングでここへ合流させる想定」と明記済み)。ここで定義する Fighter が
 * その本格版で、TRAINER・捕獲した仲間・タケオ/桜餅のゲスト参戦
 * フォームをすべて1つの型で表す。バリエーションごとに存在有無が異なる
 * フィールドが多いためオプショナルを多用している。
 */

/** ENEMY_TYPES/typeRef が持つ、party.ts から見える最小限のフィールド。
 *  ENEMY_TYPES本体(models-enemy-types.ts)で実型定義済み(2026/08/25)。 */
interface FighterTypeRef {
  name?: string;
  evolvedName?: string;
  color?: number;
  element?: ElementKey;
  build?: (opts?: any) => any;
  evolvedBuild?: ((opts?: any) => any) | null;
  skillProfile?: SkillDef;
  [key: string]: unknown;
}

/** 装備スロット(頭/服/足) → 実際に装備しているアイテム(またはnull) */
type FighterEquipSlots = { [K in EquipPartKey]: EquipItemLike | null };

/** 雑魚専用装備の所持アイテム1個ぶん (2026/12/06 追加・宝箱見直し Phase 3)。
 * 固定定義 (SIGNATURE_EQUIP_DEFS) への参照 key だけを持ち、数値補正は持たない。
 * 同じ key のアイテムを複数持てる (種の個体ごとに1つずつ付けられる)。 */
interface SignatureEquipItem {
  id: number;
  key: string;
  speciesName: string;
  equippedTo: Fighter | null;
}

/** トレーナー本体・捕獲した仲間・タケオ/桜餅のゲスト参戦フォーム共通の形 */
interface Fighter {
  name: string;
  /** 新規開始時に選んだ主人公の見た目。旧セーブはショートへフォールバック。 */
  appearance?: 'short' | 'cap' | 'ribbon';
  /** 主人公の性別(2026/10/19 追加)。旧セーブ・未設定は男の子。 */
  gender?: 'boy' | 'girl';
  skin?: string; // 主人公の3Dモデルの見た目(a〜r。models-blocky-hero.ts)。既定は e
  /** 主人公のすがた (2026/12/05 追加)。'human' | 'slime' | 'golem' | 'ghost'。旧セーブ・未設定は人間 */
  form?: string;
  /** 体の色のインデックス (2026/12/05 追加)。2026/12/06 の作り直しでモンスター形態は本人の色(0)固定。旧セーブ・未設定は 0 */
  formColor?: number;
  typeName?: string;
  color?: number;
  hp: number;
  maxHp: number;
  atk: number;
  isTrainer?: boolean;
  isTakeoAlly?: boolean;
  isSweetPotatoAlly?: boolean;
  // 2026/12/03 追加(da): ムキムキマンの仲間化ルートで加入した仲間(タケオと同じく「人」なので鮮度は付かない)。
  isMukimukiAlly?: boolean;
  isGuestNPC?: boolean;
  /** 2026/12/10 追加: ゲストNPCが支援役(おべんとう回復+とくぎ)として動く印。ステージ12のタケオ用 */
  guestSupport?: boolean;
  // 2026/09/25 追加: タケオとのお絵かきイベント(character-draw.ts)で生まれた、
  // プレイヤー自身が描いたオリジナルの「はじめての仲間」であることを示すフラグ。
  // 捕獲モンスターと同じ扱い(装備不可・図鑑登録なし)の"普通の仲間"として振る舞うが、
  // 将来イベント分岐(例:再訪演出)を作る時の判定用に用意しておく。
  isDrawnAlly?: boolean;
  /** 2026/12/09 追加: お絵かき味方の性格(AI評価で付く)。セーブにも保存し、ステータス画面に出す */
  drawnPersonality?: string;
  element?: ElementKey;
  skillProfile?: SkillDef;
  typeRef?: FighterTypeRef | null;
  level: number;
  exp: number;
  spd?: number;
  rarity?: number;
  equips: FighterEquipSlots;
  /** 雑魚専用装備 (2026/12/06 追加)。その種の個体だけが付けられる専用枠1つ。旧セーブ・未所持は null */
  signatureEquip?: SignatureEquipItem | null;
  mp: number;
  maxMp: number;
  evolved?: boolean;
  freshnessElapsedMs?: number;
  freshnessDecayMult?: number;
  lastFreshnessTick?: number;
  /** 2026/12/09 追加: プレゼント育成の合計(最大HP+30・こうげき+10・最大MP+20が上限)。
   *  ステータス本体にも加算済みで、こちらは上限の判定と表示のための記録。旧セーブ・未育成は未設定 */
  presentBonusHp?: number;
  presentBonusAtk?: number;
  presentBonusMp?: number;
  /** 2026/12/03 追加(釣り大会): 期限切れでかびた仲間。かびたまま残り、プレゼントで元に戻る */
  molded?: boolean;
  /** かびる前の種族名(表示・記録用) */
  moldedFrom?: string;
  // 2026/12/18 追加(冷蔵庫仕様): 棚の配置(0上/1中/2下・マス0-5・ページ0始まり)。
  // 未配置は null。配置・感染・鮮度倍率は fridge.ts が担う。
  fridgeShelf?: number | null;
  fridgeSlot?: number | null;
  fridgePage?: number | null;
  /** 期限の印字場所(後ろ/下/側面)。個体ごとにランダム。未決定は null */
  expiryPrintPos?: 'back' | 'bottom' | 'side' | null;
  /** 期限の印字を見つけて確認したか */
  expiryChecked?: boolean;
  /** ラッピング判定(1キャラ1回)。null/'none'=未判定 */
  wrapResult?: 'none' | 'fail' | 'success' | 'great' | null;
  /** 現在ラップ中か(成功・大成功のときだけ true になり得る) */
  wrapped?: boolean;
  /** ラップ上乗せで maxHp/atk に反映済みの量(外すとき正確に戻すための記録) */
  wrapBonusHp?: number;
  wrapBonusAtk?: number;
  _iconUrl?: string | null;
  /** パーティ画面用の大型3Dポートレート(dataURL)キャッシュ。 */
  _portraitUrl?: string | null;
  _statusPreviewUrl?: string | null;
  // 戦闘中の一時的な状態(ターン内でセット/クリアされる)
  defending?: boolean;
  bound?: boolean;
  atkDebuffMult?: number;
  atkDebuffTurns?: number;
  atkBuffMult?: number;
  atkBuffTurns?: number;
  critBuffPct?: number;
  critBuffTurns?: number;
  /** 桜餅の全体バフ持続表示用。数値効果は atk/crit 側が持ち、こちらは見た目だけ。 */
  sakuramochiBuffTurns?: number;
  defBuffMult?: number;
  defBuffTurns?: number;
  spdBuffMult?: number;
  spdBuffTurns?: number;
  // 2026/09/10 追加: 仲間になったボスの「どく/やけど」必殺技で味方が受ける継続ダメージ状態
  // (敵側は battle-scene.ts の BattleEnemy に同名フィールドが既にあった)
  dotTurns?: number;
  dotPctPerTurn?: number;
  dotLabel?: string;
  dotColorVar?: string;
  // 2026/09/13 追加: 「挑発(ヘイト獲得)」役の盾役とくぎ用。0より大きい間、敵の通常攻撃の
  // ターゲットとして最優先で選ばれる(battle-ui.tsのperformEnemyAction参照)。
  tauntTurns?: number;
  // 2026/12/03 追加(da): 新しい状態異常。こんらん(味方や自分を攻撃する)、
  // おこり(指示できない代わりに攻撃力アップ。angerAtkMultは倍率、既定1.3)。
  confuseTurns?: number;
  angerTurns?: number;
  angerAtkMult?: number;
  // 2026/12/11 追加(キャラ強さ調整): 反撃の構え・かばう・ため攻撃の戦闘中状態。
  // いずれも戦闘中だけの状態で、セーブには残さない (resetFighterBattleStatus で消す)。
  boundTurns?: number;
  counterStanceTurns?: number;
  counterMult?: number;
  counterUsedThisRound?: boolean;
  coverCounterActionId?: number; // かばう反撃を出した攻撃行動の番号(多段ヒットで重ねない)
  coverTurns?: number;
  coverMult?: number;
  chargingSkill?: SkillDef | null;
  chargeTargetRef?: BattleEnemy | null;
}

/** レベルアップ演出画面向けの集計エントリ (キャラ1人につき1件) */
interface LevelUpResult {
  fighter: Fighter;
  startLevel: number;
  hpGrow: number;
  atkGrow: number;
  mpGrow: number; // 2026/10/08 追加: 最大MPの伸び(レベルで伸びる設計)
  evolved: boolean;
  rarityUp: boolean;
  newRarity: number | null;
  skillUnlocked: boolean;
  preEvoName?: string;
  preEvoIconUrl?: string | null;
  postEvoName?: string;
  postEvoIconUrl?: string | null;
  learnedSkill?: SkillDef | null;
  hpBoost?: number;
  atkBoost?: number;
  hpBefore?: number;
  hpAfter?: number;
  atkBefore?: number;
  atkAfter?: number;
  mpBefore?: number;
  mpAfter?: number;
}

/** getEvolutionInfo() の戻り値 */
interface EvolutionInfo {
  evolved: boolean;
  evolvedName: string;
  levelReq?: number;
  currentLv?: number;
  remainLv?: number;
}

/* ---- トレーナー (プレイヤー本体のステータス) ---- */
// 2026/09/09 修正: 「主人公・なかま側を強くしてやさしめに」との方針を受け、
// 初期HP40→50(+25%)、初期ATK7→9(+約28%)に引き上げ。ステージ1ボス戦の
// 事故率をさらに下げる狙い(ボス側の調整と合わせて両面から緩和)。
const TRAINER: Fighter = {
  name: 'あなた',
  appearance: 'short',
  gender: 'boy',
  skin: 'd',
  form: 'human',
  formColor: 0,
  color: 0x2f6fd0,
  hp: 50, maxHp: 50,
  atk: 9,
  isTrainer: true,
  element: 'light', // 主人公は光属性
  skillProfile: {
    role: 'attack', name: 'ゆうきの一撃', dmgMult: 1.3, mpCost: 8,
    effectElement: 'light', motion: 'slash', desc: 'てき1体に 光のこうげき',
  },
  level: 1,
  exp: 0,
  rarity: 1, // レア度成長
  equips: { 頭: null, 服: null, 足: null },
  // MP (2026/07/27 追加: とくぎ使用に必要)
  mp: (typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30,
  maxMp: (typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30,
};

/**
 * タケオを恒久的な仲間として party に加える (2026/08/02 追加、2026/08/03 復元)
 * buildTakeoGuestFighter()(ステージ4ゲスト参戦用の一時メンバー)と同じ、パーティ平均に
 * 合わせたステータス計算を流用するが、isGuestNPCは付けない(自動攻撃ではなく普通に操作できるように)。
 * タケオはFRESHNESS_TABLEに登録されていないため、この時点でも鮮度・食中毒システムの対象外のまま
 * = 「腐らない」がそのまま彼の個性として活きる。
 */
function recruitTakeoPermanently(): Fighter {
  // 2026/12/24修正(周M・報酬経路): 加入フラグ(takeoRecruited)だけが欠けた
  // 旧セーブでステージ12を再クリアすると、パーティ/ボックスにいるタケオと
  // 別に2体目が加入し得た。桜餅(recruitSweetPotatoPermanently)と同じく
  // 実在を確認して、既にいればその個体を返す(二重加入防止)。
  const existingTakeo = party.find(f => f.isTakeoAlly)
    || (typeof box !== 'undefined' && Array.isArray(box) ? box.find(f => f.isTakeoAlly) : undefined);
  if (existingTakeo) return existingTakeo;
  const fighters: Fighter[] = [TRAINER, ...party];
  const avgLevel = Math.max(1, Math.round(fighters.reduce((s, f) => s + (f.level || 1), 0) / fighters.length));
  const avgMaxHp = Math.max(20, Math.round(fighters.reduce((s, f) => s + f.maxHp, 0) / fighters.length));
  const avgAtk   = Math.max(3, Math.round(fighters.reduce((s, f) => s + f.atk, 0) / fighters.length));
  const fighter: Fighter = {
    name: 'タケオ',
    isTrainer: false,
    isTakeoAlly: true, // 識別用フラグ(セーブ/表示などで区別したい時のため)
    element: 'light',
    // 2026/12/17 修正: 基本技も大物一本釣りと同じ竿・糸・針の釣りモーション。
    // slash と同じ1500ms・当たる瞬間0.5なので、数値とダメージ時刻は不変。
    skillProfile: {
      role: 'attack', name: '一本釣りスラッシュ', dmgMult: 1.35, mpCost: 9,
      effectElement: 'light', motion: 'fishing', desc: '釣り竿でてき1体を ひきよせて 斬りつける',
    },
    typeRef: { name: 'タケオ', build: (typeof buildTakeoNPC === 'function') ? buildTakeoNPC : buildTrainerModel },
    level: avgLevel,
    exp: 0,
    hp: avgMaxHp, maxHp: avgMaxHp,
    atk: avgAtk,
    // 2026/09/03 仕様決定: 「島の仲間たち」(タケオ/桜餅)はレア度★4固定。
    // ENEMY_TYPES側のcaptureRarityTier:'ally'は捕獲モンスター専用の経路で、
    // タケオ/桜餅はストーリー加入(この関数)なので対象外。ここで直接指定する。
    rarity: 4,
    equips: { 頭: null, 服: null, 足: null },
    mp: mpMaxForLevel(avgLevel),
    maxMp: mpMaxForLevel(avgLevel),
  };
  if (party.length < MAX_PARTY) {
    party.push(fighter);
  } else if (typeof box !== 'undefined') {
    // パーティが満員なら、いったんボックス(冷蔵庫)へ。タケオは腐らないので保管しておいても問題ない
    box.push(fighter);
  }
  return fighter;
}
window.recruitTakeoPermanently = recruitTakeoPermanently;

/* ---------------------------------------------------------
   桜餅 (ステージ13の操作可能ゲスト → クリア後に正式加入)
--------------------------------------------------------- */
let sweetPotatoGuestActive = false;
let sweetPotatoFighter: Fighter | null = null;

function buildSweetPotatoGuestFighter(): Fighter {
  const fighters: Fighter[] = [TRAINER, ...party];
  const avgLevel = Math.max(1, Math.round(fighters.reduce((s, f) => s + (f.level || 1), 0) / fighters.length));
  const avgMaxHp = Math.max(28, Math.round(fighters.reduce((s, f) => s + f.maxHp, 0) / fighters.length));
  const avgAtk = Math.max(5, Math.round(fighters.reduce((s, f) => s + f.atk, 0) / fighters.length));
  return {
    name: '桜餅', isTrainer: false, isSweetPotatoAlly: true,
    element: 'water', typeRef: {
      name: '桜餅', build: buildSweetPotatoNPC,
      skillProfile: {
        role: 'buff', name: 'みんな応援！', effectElement: 'light', // 2026/12/16 委任判断: 持続は依頼どおり2ターン(倍率・会心・MPは不変)
        atkBuffMult: 1.25, critBuffPct: 0.15, buffTurns: 2, mpCost: 10,
        desc: 'みかた全員の こうげきりょくと 会心率を 2ターン上げる',
      },
    },
    level: avgLevel, exp: 0, hp: avgMaxHp + 8, maxHp: avgMaxHp + 8,
    // 2026/09/03 仕様決定: タケオと同じ「島の仲間たち」扱いでレア度★4固定(旧★2から変更)
    atk: avgAtk + 2, rarity: 4,
    mp: mpMaxForLevel(avgLevel),
    maxMp: mpMaxForLevel(avgLevel),
    equips: { 頭: null, 服: null, 足: null },
  };
}

function recruitSweetPotatoPermanently(): Fighter | undefined {
  // 2026/12/24修正(周F境界値): パーティ満員でボックスに入った桜餅を見落とし、
  // ステージ13再クリアで2体目が加入し得た。ボックス側も確認する。
  if (party.some(f => f.isSweetPotatoAlly)) return party.find(f => f.isSweetPotatoAlly);
  if (typeof box !== 'undefined' && Array.isArray(box) && box.some(f => f.isSweetPotatoAlly)) {
    return box.find(f => f.isSweetPotatoAlly);
  }
  const guest = sweetPotatoFighter;
  const fighter: Fighter = guest ? { ...guest, isSweetPotatoAlly: true } : buildSweetPotatoGuestFighter();
  delete fighter.isGuestNPC;
  fighter.hp = fighter.maxHp;
  fighter.mp = fighter.maxMp;
  if (party.length < MAX_PARTY) {
    party.push(fighter);
    if (fighter.typeRef) addFieldFollower(fighter.typeRef, fighter);
  } else if (typeof box !== 'undefined') {
    box.push(fighter);
  }
  if (typeof updatePartyPanel === 'function') updatePartyPanel();
  if (typeof saveGame === 'function') saveGame(false);
  return fighter;
}
window.recruitSweetPotatoPermanently = recruitSweetPotatoPermanently;

/**
 * お絵かきイベント(character-draw.ts、タケオが港でプレイヤーに「はじめての仲間」を
 * 描かせるイベント)で完成したFighterを、正式にパーティへ加入させる。(2026/09/25 追加)
 * ステータス・typeRef(3Dモデル)の組み立てはcharacter-draw.ts側で完了させた状態の
 * Fighterを受け取り、ここでは他のstory加入系(recruitTakeoPermanently等)と同じ
 * 「パーティ/ボックスへの反映」だけを担当する。
 */
function recruitDrawnAllyPermanently(fighter: Fighter): void {
  if (party.length < MAX_PARTY) {
    party.push(fighter);
    if (fighter.typeRef) addFieldFollower(fighter.typeRef, fighter);
  } else if (typeof box !== 'undefined') {
    // 通常は起こらない(お絵かきイベントは港到着直後=パーティが空の状態でしか発生しない)が、
    // 念のため満員時はボックスへ。
    box.push(fighter);
  }
  if (typeof updatePartyPanel === 'function') updatePartyPanel();
  if (typeof saveGame === 'function') saveGame(false);
}
window.recruitDrawnAllyPermanently = recruitDrawnAllyPermanently;

/** 捕獲した仲間のリスト (最大 MAX_PARTY 体) */
const party: Fighter[] = [];

/**
 * ステージ4のボス戦限定で、タケオが一時的にゲスト参戦する (2026/07/28 追加)
 * プレイヤーは操作せず、毎ターン自動で通常こうげきを行う。
 * 強さは戦闘開始時点のパーティ平均に合わせて都度計算するため、
 * 「タケオ=主人公パーティと同等」の力関係がどのタイミングでも保たれる。
 */
let takeoGuestActive = false;
let takeoFighter: Fighter | null = null;

function buildTakeoGuestFighter(opts: { support?: boolean } = {}): Fighter {
  const fighters: Fighter[] = [TRAINER, ...party];
  const avgLevel = Math.max(1, Math.round(fighters.reduce((s, f) => s + (f.level || 1), 0) / fighters.length));
  const avgMaxHp = Math.max(20, Math.round(fighters.reduce((s, f) => s + f.maxHp, 0) / fighters.length));
  const avgAtk   = Math.max(3, Math.round(fighters.reduce((s, f) => s + f.atk, 0) / fighters.length));
  return {
    name: 'タケオ',
    isTrainer: false,
    isGuestNPC: true, // このフラグが立っているとバトル中はAIが自動で通常こうげきを選ぶ
    // 2026/12/10 追加(ステージ12): 支援役のときはおべんとう回復ととくぎも使う。
    // とくぎは恒久仲間のタケオと同じ「一本釣りスラッシュ」。
    guestSupport: !!opts.support,
    skillProfile: opts.support ? {
      role: 'attack', name: '一本釣りスラッシュ', dmgMult: 1.35, mpCost: 9,
      effectElement: 'light', motion: 'fishing', desc: '釣り竿でてき1体を ひきよせて 斬りつける',
    } : undefined,
    element: 'light',
    typeRef: { name: 'タケオ', build: (typeof buildTakeoNPC === 'function') ? buildTakeoNPC : buildTrainerModel },
    level: avgLevel,
    exp: 0,
    hp: avgMaxHp, maxHp: avgMaxHp,
    atk: avgAtk,
    mp: mpMaxForLevel(avgLevel),
    maxMp: mpMaxForLevel(avgLevel),
    equips: { 頭: null, 服: null, 足: null },
  };
}

/**
 * ボックス (2026/07/24 追加)
 * パーティ上限(MAX_PARTY)を超えて捕獲した仲間や、任意に预けた仲間を保管する場所。
 * ボックス内の仲間はフィールド追従モデルを持たず、経験値も獲得しない。
 * 2026/08/09 修正: 「冷蔵庫だから完全に劣化しない」ではなく、FRIDGE_DECAY_MULT倍の
 * スロー劣化が進む(freshness.jsのtickFreshness参照)。完全停止ではない点に注意。
 */
const box: Fighter[] = [];

// 2026/12/16 修正(モーション点検ループ41): material.dispose() は
// テクスチャを解放しない。アイコン・ポートレート・集合写真の撮影用
// モデルとフィールド追従モデルは呼ぶたび build() で新規生成され、
// お絵かき仲間の絵(map/emissiveMap)・桜餅の粒感(bumpMap)・素材
// モデルのテクスチャもそのたび作られるのに、形状と素材しか破棄して
// おらず撮影用/常駐レンダラーにGPUテクスチャが残っていた(ループ40
// 島住民・冷蔵庫・図鑑の横展開)。対象はすべてこのファイルが生成して
// 専有するモデルで、既に形状・素材を破棄していた。共有テクスチャは
// 画像が残るため次回描画で再アップロードされる。同一モデル内の共有は
// 二重破棄しない。
function disposePartyModelObject(root: any): void {
  if (!root || typeof root.traverse !== 'function') return;
  const geometries = new Set<any>();
  const materials = new Set<any>();
  const textures = new Set<any>();
  root.traverse((o: any) => {
    if (o.geometry) geometries.add(o.geometry);
    if (!o.material) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => {
      if (!m) return;
      materials.add(m);
      Object.values(m).forEach((value: any) => {
        if (value && value.isTexture) textures.add(value);
      });
      if (m.uniforms) {
        Object.values(m.uniforms).forEach((uniform: any) => {
          const value = uniform && uniform.value;
          if (value && value.isTexture) textures.add(value);
          if (Array.isArray(value)) value.forEach((texture: any) => {
            if (texture && texture.isTexture) textures.add(texture);
          });
        });
      }
    });
  });
  geometries.forEach((geometry: any) => geometry.dispose?.());
  textures.forEach((texture: any) => texture.dispose?.());
  materials.forEach((material: any) => material.dispose?.());
}

/**
 * 仲間をパーティからボックスへ移動する(トレーナー本体は対象外)
 * @param fighter - party配列内の要素
 * @returns 成功したらtrue
 */
function moveToBox(fighter: Fighter): boolean {
  const idx = party.indexOf(fighter);
  if (idx === -1 || fighter.isTrainer) return false;

  // 冷蔵庫(ボックス)に预ける瞬間までのパーティ内劣化ぶんを確定させる。
  // 2026/08/09 修正: 预けた後も止まるわけではなく、以後はFRIDGE_DECAY_MULT倍のスロー劣化に切り替わる
  if (typeof tickFreshness === 'function') tickFreshness(fighter);

  party.splice(idx, 1);
  box.push(fighter);

  const model = fieldPartyModels[idx];
  if (model) {
    scene.remove(model);
    disposePartyModelObject(model);
  }
  fieldPartyModels.splice(idx, 1);

  updatePartyPanel();
  return true;
}

/**
 * 仲間をボックスからパーティへ呼び出す
 * @param fighter - box配列内の要素
 * @returns 成功したらtrue(パーティが上限のときはfalse)
 */
function moveToParty(fighter: Fighter): boolean {
  if (party.length >= MAX_PARTY) return false;
  const idx = box.indexOf(fighter);
  if (idx === -1) return false;

  // 冷蔵庫内でのスロー劣化ぶんを、パーティへ戻す直前に確定させる (2026/08/09 修正)
  if (typeof tickFreshness === 'function') tickFreshness(fighter);

  box.splice(idx, 1);
  party.push(fighter);
  // パーティに戻した瞬間から通常速度(ステージ7ならさらに加速)の劣化が始まる
  if (typeof fighter.freshnessElapsedMs === 'number') fighter.lastFreshnessTick = Date.now();
  if (fighter.typeRef) addFieldFollower(fighter.typeRef, fighter);

  updatePartyPanel();
  return true;
}

/**
 * フィールドでプレイヤーの後ろを追従する仲間の3Dモデルリスト
 * party と同じ順番で対応している
 */
const fieldPartyModels: any[] = [];

/** トレーナー + パーティ全員をまとめて返す */
function getAllFighters(): Fighter[] {
  // 2026/12/08 追加(協力戦闘統合): 協力ボス戦のあいだだけ、協力戦闘用の
  // Fighter配列(実パーティのクローン＋他プレイヤーの再現)を返す。
  // 実パーティのHP/MP/アイテムには一切触れない。戦闘終了で必ず外れる
  // (coop-battle.ts が window.coopBattleFighters を設定・解除する)。
  const coopFighters = (typeof window !== 'undefined') ? (window as any).coopBattleFighters : null;
  if (Array.isArray(coopFighters) && coopFighters.length > 0) {
    return coopFighters.slice();
  }
  // 2026/12/09 追加(アリーナ対称化): みんなと対戦では、相手の登録編成に
  // 主人公がいれば主人公入り4対4、いない旧登録とは仲間だけの3対3で戦う。
  // online-hub が戦闘開始時に編成を設定し、終了時に必ず外す。
  const arenaFighters = (typeof window !== 'undefined') ? (window as any).arenaBattleFighters : null;
  if (Array.isArray(arenaFighters) && arenaFighters.length > 0) {
    return arenaFighters.slice();
  }
  const fighters: Fighter[] = [TRAINER, ...party];
  if (typeof takeoGuestActive !== 'undefined' && takeoGuestActive && takeoFighter) {
    fighters.push(takeoFighter);
  }
  if (typeof sweetPotatoGuestActive !== 'undefined' && sweetPotatoGuestActive && sweetPotatoFighter) {
    fighters.push(sweetPotatoFighter);
  }
  return fighters;
}

/**
 * 全滅判定に使う「本来のパーティ」だけを返す (2026/07/28 追加)
 * タケオのようなゲストNPCは、本人が生きているだけでは全滅を防げないようにするため、
 * getAllFighters()とは別に用意している。
 */
function getPlayerFighters(): Fighter[] {
  // アリーナ戦闘中は実際の戦闘編成(4対4なら主人公入り、旧登録相手なら仲間だけ)が全滅判定の対象
  const arenaFighters = (typeof window !== 'undefined') ? (window as any).arenaBattleFighters : null;
  if (Array.isArray(arenaFighters) && arenaFighters.length > 0) {
    return arenaFighters.slice();
  }
  return [TRAINER, ...party];
}

/**
 * 戦闘中のレベルアップ演出用: このバトル中に発生したレベルアップをキャラごとに
 * 集計しておくキュー (2026/08/03 追加)。同じキャラが1戦闘中に複数回レベルアップ・
 * 経験値を得ても、キャラ1人につき1枚のカードにまとめて表示するための下準備。
 * actuallyStartBattle() でバトル開始のたびにリセットする。
 */
let levelUpResultsQueue: LevelUpResult[] = [];

/**
 * 捕獲で「はじめて捕まえた」種族が出たときの図鑑新規登録演出キュー (2026/08/06 追加)。
 * 以前は捕獲直後に即タイマーでポップアップしていたため、同じタイミングで
 * レベルアップ演出画面とかぶって同時に表示されてしまうことがあった。
 * いったんここに溜めておき、バトル終了シーケンスで「図鑑登録→レベルアップ」の
 * 順に1つずつ出すようにする (showPostBattlePopups 参照)。
 */
let pendingDexNewRegistrations: any[] = [];


/**
 * 2026/10/08 追加: そのレベルでの最大MP(config.tsのcalcMaxMpのラッパー。
 * テストなどconfig.tsを読み込まない環境でも落ちないよう、無ければ基準値にフォールバックする)
 */
function mpMaxForLevel(level: number): number {
  if (typeof calcMaxMp === 'function') return calcMaxMp(level);
  return (typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30;
}

/**
 * 2026/10/08 追加: セーブデータからMPを復元する。旧セーブ(最大MPが固定30のまま)でも、
 * 現在のレベルに見合った最大MPまで引き上げ、増えたぶんは現在MPにも足す(読み込みで損をしない)。
 */
function resolveMpForLevel(savedMp: unknown, savedMaxMp: unknown, level: number): { mp: number; maxMp: number } {
  // 2026/12/03 修正(第1周B): NaN の最大MP・現在MPがそのまま通ると、Math.max/Math.min が
  // NaN を返して MP が NaN になる(表示・とくぎ使用が壊れる)。有限な数値だけを使い、
  // 現在MPは 0〜最大MP に収める。レベルも 1〜MAX_LEVEL に収める。
  const safeLevel = Math.max(1, Math.min((typeof MAX_LEVEL === 'number' && Number.isFinite(MAX_LEVEL)) ? MAX_LEVEL : 100, Math.floor(Number(level) || 1)));
  const target = mpMaxForLevel(safeLevel);
  const baseMax = (typeof savedMaxMp === 'number' && Number.isFinite(savedMaxMp)) ? Math.max(1, Math.floor(savedMaxMp)) : target;
  const maxMp = Math.max(baseMax, target);
  const baseMp = (typeof savedMp === 'number' && Number.isFinite(savedMp)) ? savedMp : baseMax;
  return { mp: Math.max(0, Math.min(maxMp, baseMp + (maxMp - baseMax))), maxMp };
}

/** 経験値獲得とレベルアップ処理 */
function gainExp(fighter: Fighter, amount: number): void {
  if (!fighter.level || fighter.level >= MAX_LEVEL) return;
  // 食中毒システム (2026/08/01 追加): 発動中のステージはコイン・経験値が減る
  if (typeof window.foodPoisonRewardMult === 'number') amount = Math.round(amount * window.foodPoisonRewardMult);
  fighter.exp += amount;

  const startLevel = fighter.level;
  const hpBeforeLevel = fighter.maxHp;
  const atkBeforeLevel = fighter.atk;
  const mpBeforeLevel = fighter.maxMp;
  let hpGrowTotal = 0, atkGrowTotal = 0;
  let leveledUp = false;
  const maxMpBefore = fighter.maxMp;
  while (fighter.exp >= calcNextExp(fighter.level) && fighter.level < MAX_LEVEL) {
    fighter.exp -= calcNextExp(fighter.level);
    fighter.level++;
    leveledUp = true;
    
    // ステータス上昇
    const hpGrow = Math.floor(Math.random() * 3) + 3; // +3〜5
    const atkGrow = Math.floor(Math.random() * 2) + 1; // +1〜2
    fighter.maxHp += hpGrow;
    fighter.atk += atkGrow;
    fighter.hp = fighter.maxHp; // レベルアップで全回復
    hpGrowTotal += hpGrow;
    atkGrowTotal += atkGrow;
  }
  
  // 2026/10/08 追加: 最大MPもレベルで伸ばす。増えたぶんは現在MPにも足す(全回復はしない:
  // MPは「使うたびに減り、回復地点でしか戻らない」資源という設計を保つため)。
  let mpGrowTotal = 0;
  if (leveledUp && typeof maxMpBefore === 'number') {
    // 2026/10/15 追加: 主人公は、食べた仲間で増えたMP(eatenBonus.mp)を土台に足したまま伸ばす
    const eatenMp = (fighter.isTrainer && typeof eatenBonus !== 'undefined') ? eatenBonus.mp : 0;
    // 2026/12/09 修正(プレゼント育成の横展開): 新鮮な魚で育てた最大MP(presentBonusMp)も
    // 土台に足したまま伸ばす。足さないと、レベルの土台が育成分を超えた時点で
    // 育てたMPがレベルアップの再計算で消えてしまう(eatenMp と同じ扱い)。
    const presentMp = (typeof fighter.presentBonusMp === 'number' && Number.isFinite(fighter.presentBonusMp)) ? Math.max(0, fighter.presentBonusMp) : 0;
    const newMaxMp = mpMaxForLevel(fighter.level) + eatenMp + presentMp;
    if (newMaxMp > maxMpBefore) {
      mpGrowTotal = newMaxMp - maxMpBefore;
      fighter.maxMp = newMaxMp;
      fighter.mp = Math.min(newMaxMp, (fighter.mp || 0) + mpGrowTotal);
    }
  }

  if (leveledUp) {
    // 2026/12/06 追加: 図鑑「設定」の解放導出用に、種族別の最高到達レベルを残す
    // (育てた個体を手放しても解放が閉じ直さないようにするため。対象外の名前は無視される)
    if (typeof recordLoreMaxLevel === 'function') {
      recordLoreMaxLevel(fighter.typeRef ? fighter.typeRef.name : null, fighter.level);
    }
    showToast(`${escapeHtml(fighter.name)} は レベル ${fighter.level} にあがった！`);
    if (typeof SFX !== 'undefined') SFX.levelUp?.();
    if (typeof log === 'function' && document.getElementById('battle-overlay')?.style.display === 'flex') {
      log(`<span style="color:var(--gold); font-weight:bold;">${escapeHtml(fighter.name)} は レベル ${fighter.level} にあがった！</span>`); // 2026/12/04 B-1追加確認: ログは innerHTML なので名前をエスケープする
    }
    // レベルアップ演出画面に載せる集計エントリ (キャラ1人につき1件、無ければ新規作成)
    let luEntry = levelUpResultsQueue.find(r => r.fighter === fighter);
    if (!luEntry) {
      luEntry = { fighter, startLevel, hpGrow: 0, atkGrow: 0, mpGrow: 0, evolved: false, rarityUp: false, newRarity: null, skillUnlocked: false,
        hpBefore: hpBeforeLevel, hpAfter: fighter.maxHp, atkBefore: atkBeforeLevel, atkAfter: fighter.atk,
        mpBefore: mpBeforeLevel, mpAfter: fighter.maxMp };
      levelUpResultsQueue.push(luEntry);
    }
    luEntry.hpGrow += hpGrowTotal;
    luEntry.atkGrow += atkGrowTotal;
    luEntry.mpGrow += mpGrowTotal;
    luEntry.hpAfter = fighter.maxHp;
    luEntry.atkAfter = fighter.atk;
    luEntry.mpAfter = fighter.maxMp;
    // 2026/12/04 修正(実機報告・表示バグ): 以前は before に luEntry(戦闘全体の累計エントリ)の
    // 「この戦闘で最初にレベルアップした時点」の値を使い、gain には今回の gainExp 呼び出しで
    // 増えた分だけを渡していたため、1戦闘中に2回以上に分かれてレベルアップすると
    // 「67 → 76 +3」のように、矢印前後の差(+9)と +表示(+3)が食い違って見えた。
    // この演出は「いま起きたレベルアップ」を見せるものなので、今回の呼び出しの前後値と
    // 今回の増加分でそろえる(戦闘全体の累計は、リザルト画面が luEntry で別途表示する)。
    const defOfLevel = (maxHp: number, atk: number) => (typeof window.getDefenseStat === 'function')
      ? window.getDefenseStat({ maxHp, atk }) : Math.round(maxHp * 0.2 + atk * 0.45);
    const defBeforeLevel = defOfLevel(hpBeforeLevel, atkBeforeLevel);
    const defAfterLevel = defOfLevel(fighter.maxHp, fighter.atk);
    showStatChangeOverlay(`${escapeHtml(fighter.name)} が レベルアップ！`, [
      { label: '最大HP', before: hpBeforeLevel, after: fighter.maxHp, gain: hpGrowTotal },
      { label: 'こうげき', before: atkBeforeLevel, after: fighter.atk, gain: atkGrowTotal },
      ...(defAfterLevel > defBeforeLevel ? [{ label: 'ぼうぎょ', before: defBeforeLevel, after: defAfterLevel, gain: defAfterLevel - defBeforeLevel }] : []),
      ...(mpGrowTotal > 0 ? [{ label: '最大MP', before: mpBeforeLevel, after: fighter.maxMp, gain: mpGrowTotal }] : []),
    ], 'level');

    // 2026/08/03 追加(2026/08/04 再復元): とくぎ解放(Lv到達)の検出。レベルアップ演出画面に専用バッジを出す
    if (typeof SKILL_UNLOCK_LEVEL === 'number' && startLevel < SKILL_UNLOCK_LEVEL && fighter.level >= SKILL_UNLOCK_LEVEL) {
      luEntry.skillUnlocked = true;
    }

    // 主人公のレアリティ成長
    if (fighter.isTrainer) {
      const targetRarity = Math.min(5, Math.floor(fighter.level / 20) + 1);
      if (targetRarity > (fighter.rarity ?? 0)) {
        fighter.rarity = targetRarity;
        luEntry.rarityUp = true;
        luEntry.newRarity = fighter.rarity;
        showToast(`主人公のレアリティが星 ${fighter.rarity} にあがった！`);
      }
    }

    // モンスターのしんか (仲間のみ・Lv.30到達で見た目とステータスが強化される)
    const canEvolve = typeof EVOLUTION_ALLOWED_NAMES === 'undefined'
      ? !!(fighter.typeRef && fighter.typeRef.evolvedBuild)
      : !!(fighter.typeRef && EVOLUTION_ALLOWED_NAMES.has(fighter.typeRef.name ?? ''));
    if (!fighter.isTrainer && !fighter.evolved && fighter.level >= EVOLVE_LEVEL && canEvolve &&
        fighter.typeRef && fighter.typeRef.evolvedBuild) {
      const preEvoName = fighter.name;
      const preEvoIconUrl = getFighterIconUrl(fighter);
      fighter.evolved = true;
      fighter.name    = fighter.typeRef.evolvedName ?? fighter.name;
      const hpBoost  = Math.round(fighter.maxHp * 0.3);
      const atkBoost = Math.round(fighter.atk * 0.3);
      fighter.maxHp += hpBoost;
      fighter.atk   += atkBoost;
      fighter.hp     = fighter.maxHp;
      fighter._iconUrl = null; fighter._statusPreviewUrl = null; fighter._portraitUrl = null; // 進化後の見た目でアイコン・ポートレートを作り直す

      // 進化後専用技(EVOLVED_SKILL_PROFILES)の習得 (2026/08/17 追加)
      let learnedSkill = null;
      if (typeof EVOLVED_SKILL_PROFILES !== 'undefined' && EVOLVED_SKILL_PROFILES[fighter.name]) {
        fighter.skillProfile = Object.assign({}, EVOLVED_SKILL_PROFILES[fighter.name]);
        learnedSkill = fighter.skillProfile;
      }

      // 2026/08/04 追加: 進化後の姿を見たら図鑑の進化後タブが解放される(17シート No.3)
      if (typeof seenEvolvedMonsters !== 'undefined' && fighter.typeRef) {
        seenEvolvedMonsters.add(fighter.typeRef.name ?? '');
      }
      refreshFieldFollowerModel(fighter);
      luEntry.hpGrow  += hpBoost;
      luEntry.atkGrow += atkBoost;
      // 2026/12/09 夜間点検で修正: 変化後値(hpAfter/atkAfter)は進化前に確定していたため、
      // 勝利リザルトで「100 → 103 +34」のように差と増加分が食い違って見えた。
      luEntry.hpAfter = fighter.maxHp;
      luEntry.atkAfter = fighter.atk;
      luEntry.evolved  = true;
      if (typeof window !== 'undefined' && typeof (window as any).recordStageRunEvolution === 'function') (window as any).recordStageRunEvolution(preEvoName, fighter.name);
      luEntry.preEvoName = preEvoName;
      luEntry.preEvoIconUrl = preEvoIconUrl;
      luEntry.postEvoName = fighter.name;
      luEntry.postEvoIconUrl = getFighterIconUrl(fighter);
      luEntry.learnedSkill = learnedSkill;
      luEntry.hpBoost = hpBoost;
      luEntry.atkBoost = atkBoost;

      // 進化演出はモーダル側でもドラマチックに再生する
      if (typeof triggerScreenFlashGlobal === 'function') triggerScreenFlashGlobal('#fff3a6', 0.7);
      if (typeof triggerCameraShake === 'function') triggerCameraShake(0.14);
      showToast(`${escapeHtml(fighter.name)} の すがたが かわった！`);
      if (typeof SFX !== 'undefined') SFX.evolve?.();
      if (typeof log === 'function' && document.getElementById('battle-overlay')?.style.display === 'flex') {
        log(`<span style="color:var(--gold); font-weight:bold;">${escapeHtml(fighter.name)} に しんかした！</span>`); // 2026/12/04 B-1追加確認: 同上
      }
    }
  }
}

/**
 * 仲間の進化情報を取得する (2026/08/17 追加)。
 * パーティ画面やステータス画面で「あと何Lvで進化するか」を表示するのに使用。
 */
function getEvolutionInfo(fighter: Fighter | null | undefined): EvolutionInfo | null {
  // 2026/09/25 追加: お絵かきの「はじめての仲間」も進化対象外に統一
  // (実際にはEVOLUTION_ALLOWED_NAMESにプレイヤーが付けた名前が一致することはまず無いが、
  //  タケオ/桜餅と同じ「特別枠の仲間」として明示的に除外しておく)
  if (!fighter || fighter.isTrainer || fighter.isTakeoAlly || fighter.isSweetPotatoAlly || fighter.isDrawnAlly) return null;
  const rawName = fighter.typeRef?.name || fighter.name;
  if (typeof EVOLUTION_ALLOWED_NAMES === 'undefined' || !EVOLUTION_ALLOWED_NAMES.has(rawName)) return null;
  if (fighter.evolved) {
    return { evolved: true, evolvedName: fighter.typeRef?.evolvedName || fighter.name };
  }
  const levelReq = (typeof EVOLVE_LEVEL !== 'undefined') ? EVOLVE_LEVEL : 30;
  const currentLv = fighter.level || 1;
  const remainLv = Math.max(0, levelReq - currentLv);
  return {
    evolved: false,
    levelReq,
    currentLv,
    remainLv,
    evolvedName: fighter.typeRef?.evolvedName || (rawName + '（進化後）'),
  };
}
window.getEvolutionInfo = getEvolutionInfo;

/* ---------------------------------------------------------
   パーティアイコン (3Dモデルのサムネイル画像) 生成
   各キャラの見た目がひと目でわかるよう、実際の3Dモデルを
   正面からレンダリングした画像をアイコンとして使う。
   一度生成した画像は fighter._iconUrl にキャッシュする。
--------------------------------------------------------- */
/* ---------------------------------------------------------
   撮影用レンダラー (2026/12/03 統合 cu)
   アイコン(128x128)とポートレート(192x320)は、どちらも offscreen canvas に
   1回描いて dataURL にするだけの同じ用途。レンダラーは1つにまとめ、描くときに
   setSize() で大きさを切り替える(シーン・ライト・カメラは別々に持つ)。
   2つあった WebGL コンテキストが1つになる。
--------------------------------------------------------- */
const _captureCanvas = document.createElement('canvas');
// 2026/12/04 変更: 撮影用レンダラーは遅延生成にする。読み込み直後は作らず、
// 最初の撮影(アイコン/ポートレート/集合写真)のときに ensureCaptureRenderer()
// で作る。同時に生きる WebGL コンテキストを読み込み直後の段階で減らし、
// 白い画面(コンテキストロスト)を予防するため。作ったあとは今までどおり
// 1個を使い回す(撮影のたびの作り直しはしない)。
let _captureRenderer: any = null;
function ensureCaptureRenderer(): any {
  if (_captureRenderer) return _captureRenderer;
  _captureRenderer = new THREE.WebGLRenderer({ canvas: _captureCanvas, antialias: true, alpha: true });
  // 2026/12/24: 集合写真の影用。アイコン/ポートレート側は影を出す光が無いため影響しない。
  _captureRenderer.shadowMap.enabled = true;
  _captureRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (typeof (window as any).gameRuntime?.registerWebglContext === 'function') (window as any).gameRuntime.registerWebglContext('撮影', _captureCanvas);
  return _captureRenderer;
}
const _iconScene = new THREE.Scene();
_iconScene.add(new THREE.HemisphereLight(0xffffff, 0xffd9ec, 1.15));
const _iconSun = new THREE.DirectionalLight(0xffffff, 0.75);
_iconSun.position.set(2, 4, 3);
_iconScene.add(_iconSun);
// 2026/12/15 修正: 遠面20では大きなモデル(正規化前の龍など)の撮影距離が
// 遠面を超えて写らなかった。フレーミング距離に合わせて遠面を60へ。
const _iconCamera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);

/**
 * 2026/12/09 追加(レベルアップカード統一): アイコン撮影の共通フレーミング。
 * 以前は「最大寸法×0.7×2.3」の距離で撮っていたため、縦画角32°では
 * 最大寸法が枠の約108%になり、横に広いキャラは左右が、背の高いキャラは
 * 上下が見切れ、見かけの大きさもキャラごとにばらついていた。
 * バウンディングボックスの縦・横それぞれが必ず収まる距離を画角から計算し、
 * 中心をボックス中心にそろえることで、全キャラが同じ見かけの大きさ
 * (制限側の軸が枠の約89%を占める)で切れずに写るようにする。
 */
function frameIconCamera(model: any): { center: any; dist: number } {
  // loop20: 本体だけの箱で測る(装備・影・輪郭で画角がずれない)
  const box = (typeof equipmentBodyLocalBox === 'function') ? equipmentBodyLocalBox(model) : new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3(); box.getSize(size);
  const center = new THREE.Vector3(); box.getCenter(center);
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(_iconCamera.fov / 2));
  const halfW = Math.max(size.x, size.z, 0.4) / 2;
  const halfH = Math.max(size.y, 0.4) / 2;
  // 奥行きぶん(size.z/2)を足し、手前の面が近づいて大きく見える分も収める
  const dist = Math.max(halfW, halfH) / tanHalf * 1.12 + size.z / 2;
  _iconCamera.position.set(center.x, center.y, center.z + dist);
  _iconCamera.lookAt(center.x, center.y, center.z);
  _iconCamera.updateProjectionMatrix();
  return { center, dist };
}

/**
 * 2026/12/09 追加(レベルアップカード統一): 撮影結果そのものを測って寄せ直す2段撮影。
 * バウンディングボックスだけでは、丸いキャラ(輪郭が中心面にある)と
 * 平らなキャラ(輪郭が手前にある)で見かけの大きさがずれるため、
 * 1回撮って不透明ピクセルの範囲を測り、枠の90%を占める距離と中心へ寄せ直して撮り直す。
 * これで全キャラの見かけの大きさと位置がそろう。
 */
let _measureCanvas: HTMLCanvasElement | null = null;
function renderFramedCapture(model: any, px: number): string {
  ensureCaptureRenderer();
  _captureRenderer.setSize(px, px, false);
  _captureRenderer.setClearColor(0x000000, 0);
  const { center, dist } = frameIconCamera(model);
  _captureRenderer.clear();
  _captureRenderer.render(_iconScene, _iconCamera);

  if (!_measureCanvas) _measureCanvas = document.createElement('canvas');
  const bw = _captureCanvas.width, bh = _captureCanvas.height;
  _measureCanvas.width = bw; _measureCanvas.height = bh;
  const g = _measureCanvas.getContext('2d');
  if (g && bw > 0 && bh > 0) {
    g.clearRect(0, 0, bw, bh);
    g.drawImage(_captureCanvas, 0, 0);
    const data = g.getImageData(0, 0, bw, bh).data;
    let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const alpha = data[(y * bw + x) * 4 + 3];
        if (alpha !== undefined && alpha > 16) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX >= 0) {
      const cw = maxX - minX + 1, ch = maxY - minY + 1;
      const fill = Math.max(cw / bw, ch / bh);
      const targetFill = 0.9;
      const newDist = dist * (fill / targetFill);
      const tanHalf = Math.tan(THREE.MathUtils.degToRad(_iconCamera.fov / 2));
      const worldPerPx = 2 * tanHalf * newDist / bw;
      const offsetX = ((minX + maxX) / 2 - bw / 2) * worldPerPx;
      const offsetY = ((minY + maxY) / 2 - bh / 2) * worldPerPx;
      _iconCamera.position.set(center.x + offsetX, center.y - offsetY, center.z + newDist);
      _iconCamera.lookAt(center.x + offsetX, center.y - offsetY, center.z);
      _iconCamera.updateProjectionMatrix();
      _captureRenderer.clear();
      _captureRenderer.render(_iconScene, _iconCamera);
    }
  }
  return _captureCanvas.toDataURL('image/png');
}

/**
 * 【2026/08/13 追加】会話ウィンドウの顔アイコン用。fighter(捕獲対象)に紐づかない
 * 任意のモデル(村人NPC・タケオ・桜餅等)も同じレンダリングパイプラインで
 * サムネイル化できるよう、cacheKeyで結果を使い回す汎用版。
 * @param {string} cacheKey - 同じ見た目なら同じキーを渡すことでキャッシュを効かせる
 * @param {function} buildModelFn - 呼ぶと THREE.Group 等のモデルを返す関数
 * @returns {string} dataURL
 */
const _portraitIconCache: Record<string, string> = {};
function getPortraitIconUrl(cacheKey: string, buildModelFn: (() => any) | null | undefined): string | null {
  if (_portraitIconCache[cacheKey]) return _portraitIconCache[cacheKey];
  if (typeof buildModelFn !== 'function') return null;

  const model = buildModelFn();
  if (!model) return null;
  _iconScene.add(model);

  const url = renderFramedCapture(model, 128);
  if (!isAssetFallbackCapture(model)) _portraitIconCache[cacheKey] = url;

  _iconScene.remove(model);
  disposePartyModelObject(model);

  return url;
}
window.getPortraitIconUrl = getPortraitIconUrl;

/**
 * 主人公の見た目モデルを作る (2026/12/05 変更: 形態の生成入口に集約)。
 * 生成そのものは models-trainer.ts の buildHeroModel が担う(人間型/スライム型などの
 * 形態分岐はそちら)。buildHeroModel が無い環境(テスト等)では従来の生成式に落とす。
 */
function buildTrainerVisualModel(fighter: Fighter): any {
  if (typeof window !== 'undefined' && typeof (window as any).buildHeroModel === 'function') {
    const m = (window as any).buildHeroModel(fighter);
    if (m) return m;
  }
  return ((typeof window.buildBlockyHeroModel === 'function' ? window.buildBlockyHeroModel({ fighter }) : null) ?? buildTrainerModel({ clothed: !!fighter.equips['服'], hatless: !!fighter.equips['頭'], bootless: !!fighter.equips['足'], appearance: fighter.appearance, gender: fighter.gender }));
}

/* ---------------------------------------------------------
   ポートレート撮影 (パーティ画面の大型カード用)
   アイコンより大きいcanvas(192x320)で、少し下からの
   ヒロイックアングルで撮影し、キャラの存在感を出す。
--------------------------------------------------------- */
const _portraitScene = new THREE.Scene();
_portraitScene.add(new THREE.HemisphereLight(0xffffff, 0xffd9ec, 1.3));
const _portraitSun = new THREE.DirectionalLight(0xfff5e0, 0.9);
_portraitSun.position.set(1.5, 5, 4);
_portraitScene.add(_portraitSun);
const _portraitRim = new THREE.DirectionalLight(0x88c8ff, 0.5);
_portraitRim.position.set(-3, 2, -2);
_portraitScene.add(_portraitRim);
const _portraitCamera = new THREE.PerspectiveCamera(28, 192 / 320, 0.1, 60); // 遠面はアイコン撮影と同じく60(2026/12/15)

/**
 * パーティ画面の大型ポートレートカード用の画像(dataURL)を返す。
 * アイコンより大きく、ヒロイックアングルで撮影する。
 */
/**
 * 2026/12/15 追加: おこげ龍のGLB読み込み前に手組みモデルで撮影した画像は
 * キャッシュに残さない。残すと、読み込み後もレベルアップ/図鑑/編成で
 * 手組みの姿のまま固定されてしまう。読み込みが終われば次回撮影で龍になる。
 * 2026/12/16 横展開(実機指摘「見た目と違う可能性」): 期限切れ卵兵など
 * Mint/Food素材置換キャラとロックゴーレムも同じ穴があり、カードだけ
 * 手組み姿(卵兵なら盾とヘルメット付き)・島や戦闘は素材姿、と食い違っていた。
 * 素材読み込み前の手組み姿は全素材キャラでキャッシュに残さない。
 */
function isAssetFallbackCapture(model: any): boolean {
  const ud = model && model.userData;
  if (!ud) return false;
  return !!((ud.isDragonKing && ud.dragonFallback) || ud.isStoneGolemFallback || ud.assetFallbackPending || ud.blockyTexturePending); // loop12: ブロック絵未到着の撮影も固定しない
}

/**
 * 2026/12/16 修正(実機指摘「この卵と島の卵が違う」): カード画像は
 * 読み込み前の手組み姿をキャッシュしなくなったが、島住民・フィールド
 * 追従など「作ったモデルを使い続ける」常駐表示は、素材が届いた後も
 * 手組み姿(期限切れ卵兵なら盾とヘルメット付き単体卵)のまま残り、
 * カード・図鑑・戦闘の素材姿(ゆで卵2つ並び)と食い違っていた。
 * 常駐側が素材到着を検知して作り直せるよう、待っていた素材が
 * 読み込み済みかを見る。龍は中身差し替え(flushDragonPendingModels)が
 * 既にあるため対象外。読み込み失敗時は false のままで、手組み姿で続ける。
 */
function assetFallbackNowReady(model: any): boolean {
  // loop11: 龍は中身差し替えで姿は替わるが、生成時に手組み寸法で決めた
  // 倍率・半径・ビューア距離が古いまま残っていた。素材到着後に常駐側が
  // 作り直せるよう、龍も到着判定に含める(戦闘中は呼び出し側が待つ)。
  const ud0 = model && model.userData;
  if (ud0 && ud0.isDragonKing && ud0.dragonDimensionsStale) return true;
  if (ud0 && ud0.isDragonKing && ud0.dragonFallback) {
    const w0: any = (typeof window !== 'undefined') ? window : {};
    return typeof w0.isDragonAssetReady === 'function' && !!w0.isDragonAssetReady();
  }
  const pending = model && model.userData && model.userData.assetFallbackPending;
  if (typeof pending !== 'string' || !pending) return false;
  const w: any = (typeof window !== 'undefined') ? window : {};
  if (pending === 'behemoth') {
    return typeof w.isBehemothAssetReady === 'function' && !!w.isBehemothAssetReady();
  }
  if (pending === 'golem') {
    return typeof w.isStoneGolemAssetReady === 'function' && !!w.isStoneGolemAssetReady();
  }
  if (pending === 'blocky') {
    return typeof w.isBlockyHeroAssetReady === 'function' && !!w.isBlockyHeroAssetReady();
  }
  const sep = pending.indexOf(':');
  if (sep < 0) return false;
  const kind = pending.slice(0, sep);
  const key = pending.slice(sep + 1);
  if (kind === 'mint') return typeof w.isMintMonsterAssetReady === 'function' && !!w.isMintMonsterAssetReady(key);
  if (kind === 'food') return typeof w.isFoodMonsterAssetReady === 'function' && !!w.isFoodMonsterAssetReady(key);
  // 2026/12/17 修正(夜間点検・図鑑): 新GLB6種(foodGlb)の判定が無く、素材到着後も
  // 図鑑ビューア・常駐表示が手組み姿のまま残っていた
  if (kind === 'foodGlb') return typeof w.isFoodGlbAssetReady === 'function' && !!w.isFoodGlbAssetReady(key);
  if (kind === 'kenney-mini') return typeof w.isKenneyMiniAssetReady === 'function' && !!w.isKenneyMiniAssetReady(key);
  return false;
}
(window as any).assetFallbackNowReady = assetFallbackNowReady;
(window as any).isAssetFallbackCapture = isAssetFallbackCapture;

/**
 * 2026/12/16 横展開(実機指摘「ライブラリ使っているキャラは他にもある」):
 * 会話NPC・祭壇のEXボス・歴代ボス石像・村人/店主のように、敵リストや
 * 島住民・追従の作り直し経路に乗らない常駐表示も、素材読み込み前に
 * 作られると手組み姿のまま残っていた。外側の入れ物(位置・向き・
 * 会話登録の参照)を保ったまま中身だけ素材姿へ替える登録制にする。
 * 戦闘中は差し替えない。素材が届かない/失敗したら手組み姿で続ける。
 */
const assetPendingModelRefreshers: { model: any; rebuild: (model: any) => any }[] = [];
function registerAssetPendingModel(model: any, rebuild: (model: any) => any): void {
  if (!model || !model.userData || !model.userData.assetFallbackPending) return;
  if (assetPendingModelRefreshers.some(e => e.model === model)) return;
  assetPendingModelRefreshers.push({ model, rebuild });
}
function refreshAssetPendingModels(): void {
  if ((window as any).battleState) return;
  for (let i = assetPendingModelRefreshers.length - 1; i >= 0; i--) {
    const entry = assetPendingModelRefreshers[i]!;
    const model = entry.model;
    if (!model || !model.parent) { assetPendingModelRefreshers.splice(i, 1); continue; }
    if (!assetFallbackNowReady(model)) continue;
    let fresh: any = null;
    try { fresh = entry.rebuild(model); } catch (_e) { fresh = null; }
    if (!fresh || (fresh.userData && fresh.userData.assetFallbackPending)) continue;
    const oldChildren = model.children.slice();
    oldChildren.forEach((c: any) => model.remove(c));
    model.add(fresh);
    // 会話登録などが持つ外側の参照は保ち、素材側の目印・まばたき・
    // ミキサー等は新しい姿のものへ替える
    const preserved: any = {};
    // 2026/12/24修正(周L): 素材到着で姿を作り替えても、会話後に戻る
    // 向き(村人・仲良し2人組・トレーナー)を失わない
    ['dialogueSpeakerNames', 'friendlyPairPartner', 'isFriendlyPairPartner',
      'friendlyPairStageNo', 'friendlyPairIdx', 'villagerIdlePhaseOffset',
      'villagerHomeYaw', 'friendlyPairHomeYaw', 'trainerHomeYaw',
      // 2026/12/25 周BF: 会話中に素材が届いて姿が替わると、話しかけた
      // 向きへの補間とトークアニメの基準姿勢が消え、浮き・傾きが残った
      // まま待機へ戻らなかった。向き・姿勢の状態も外側へ引き継ぐ
      'faceTargetYaw', 'dialogueTalkAnim', 'villagerWasTalking',
      'villagerTiltBlendFrom', 'villagerTiltBlendElapsed'].forEach(k => {
      if (k in model.userData) preserved[k] = model.userData[k];
    });
    Object.assign(model.userData, fresh.userData, preserved);
    delete model.userData.assetFallbackPending;
    if (typeof (window as any).disposeStageGeometry === 'function') {
      oldChildren.forEach((c: any) => { try { (window as any).disposeStageGeometry(c); } catch (_e) { /* noop */ } });
    }
    assetPendingModelRefreshers.splice(i, 1);
  }
}
(window as any).registerAssetPendingModel = registerAssetPendingModel;
(window as any).refreshAssetPendingModels = refreshAssetPendingModels;

function getPartyPortraitUrl(fighter: Fighter): string {
  if (fighter._portraitUrl) return fighter._portraitUrl;

  // お絵かきの仲間はアイコン画像をそのまま使う
  const drawnVisual = (fighter.isDrawnAlly && fighter.typeRef) ? (fighter.typeRef.drawnVisual as DrawnAllyVisual | undefined) : undefined;
  if (drawnVisual?.iconUrl) { fighter._portraitUrl = drawnVisual.iconUrl; return drawnVisual.iconUrl; }

  const model = fighter.isTrainer
    ? buildTrainerVisualModel(fighter)
    : (fighter.evolved && fighter.typeRef?.evolvedBuild ? fighter.typeRef.evolvedBuild({ ally: true }) : fighter.typeRef?.build?.({ ally: true }));
  if (!model) return getFighterIconUrl(fighter); // フォールバック
  if (typeof attachEquipmentVisuals === 'function') attachEquipmentVisuals(model, fighter);
  _portraitScene.add(model);

  // loop20: 本体だけの箱で測る
  const box    = (typeof equipmentBodyLocalBox === 'function') ? equipmentBodyLocalBox(model) : new THREE.Box3().setFromObject(model);
  const size   = new THREE.Vector3(); box.getSize(size);
  const center = new THREE.Vector3(); box.getCenter(center);
  // 2026/11/18 修正: 以前はモデル最大寸法の0.7倍×2の距離から撮っていたため、縦画角28°・縦長(192x320)の枠では
  // モデルの約4割しか写らず、横に広い仲間(毒きのこ・大福おばけ等)が見切れていた。
  // 縦・横それぞれの画角から「全身が必ず収まる距離」を計算して撮影する。
  const fitMargin = 1.14;
  const tanV = Math.tan(THREE.MathUtils.degToRad(_portraitCamera.fov / 2));
  const tanH = tanV * _portraitCamera.aspect;
  const halfH = Math.max(size.y, 0.4) / 2 + size.y * 0.08;
  const halfW = Math.max(size.x, size.z, 0.4) / 2;
  const fitDist = Math.max(halfH / tanV, halfW / tanH) * fitMargin + size.z / 2;
  const radius = fitDist / 2;

  // ヒロイックアングル: 少し下から見上げ、やや斜め
  _portraitCamera.position.set(
    center.x + radius * 0.3,
    center.y - size.y * 0.05,
    center.z + radius * 2.0
  );
  _portraitCamera.lookAt(center.x, center.y + size.y * 0.08, center.z);
  _portraitCamera.updateProjectionMatrix();

  ensureCaptureRenderer();
  _captureRenderer.setSize(192, 320, false);
  _captureRenderer.setClearColor(0x000000, 0);
  _captureRenderer.clear();
  _captureRenderer.render(_portraitScene, _portraitCamera);

  // 2026/12/09 追加(レベルアップカード統一の横展開): パーティ画面の大型ポートレートも
  // アイコンと同じ2段撮影で見かけの大きさをそろえる。バウンディングボックスだけでは
  // 丸いキャラと平らなキャラで見かけがずれるため、撮影結果の不透明ピクセル範囲を測り、
  // 制限側の軸が枠の88%を占める距離と中心へ寄せ直して撮り直す(カメラの向きは維持)。
  if (!_measureCanvas) _measureCanvas = document.createElement('canvas');
  const bw = _captureCanvas.width, bh = _captureCanvas.height;
  _measureCanvas.width = bw; _measureCanvas.height = bh;
  const g = _measureCanvas.getContext('2d');
  if (g && bw > 0 && bh > 0) {
    g.clearRect(0, 0, bw, bh);
    g.drawImage(_captureCanvas, 0, 0);
    const data = g.getImageData(0, 0, bw, bh).data;
    let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const alpha = data[(y * bw + x) * 4 + 3];
        if (alpha !== undefined && alpha > 16) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX >= 0) {
      const cw = maxX - minX + 1, ch = maxY - minY + 1;
      const fill = Math.max(cw / bw, ch / bh);
      const targetFill = 0.88;
      const scale = Math.min(2, Math.max(0.5, fill / targetFill));
      const lookAt = new THREE.Vector3(center.x, center.y + size.y * 0.08, center.z);
      const dir = _portraitCamera.position.clone().sub(lookAt);
      const dist = dir.length();
      const newDist = dist * scale;
      _portraitCamera.updateMatrixWorld();
      const right = new THREE.Vector3().setFromMatrixColumn(_portraitCamera.matrixWorld, 0);
      const up = new THREE.Vector3().setFromMatrixColumn(_portraitCamera.matrixWorld, 1);
      const worldPerPx = 2 * tanV * newDist / bh;
      const dx = ((minX + maxX) / 2 - bw / 2) * worldPerPx;
      const dy = ((minY + maxY) / 2 - bh / 2) * worldPerPx;
      const shift = right.multiplyScalar(dx).add(up.multiplyScalar(-dy));
      const newLookAt = lookAt.clone().add(shift);
      _portraitCamera.position.copy(newLookAt).add(dir.normalize().multiplyScalar(newDist));
      _portraitCamera.lookAt(newLookAt);
      _portraitCamera.updateProjectionMatrix();
      _captureRenderer.clear();
      _captureRenderer.render(_portraitScene, _portraitCamera);
    }
  }
  const portraitUrl = _captureCanvas.toDataURL('image/png');
  if (!isAssetFallbackCapture(model)) fighter._portraitUrl = portraitUrl;

  _portraitScene.remove(model);
  disposePartyModelObject(model);

  return portraitUrl;
}
window.getPartyPortraitUrl = getPartyPortraitUrl;

/* ---------------------------------------------------------
   集合写真 (2026/12/04 追加・ed: 宴での記念撮影)
   主人公+パーティ仲間を横に並べて1枚に撮る。レンダラーは撮影用の
   _captureRenderer をそのまま使う(新しい WebGL コンテキストは作らない)。
   シーンとカメラだけ集合写真専用のものを用意する。
--------------------------------------------------------- */
const _groupPhotoScene = new THREE.Scene();
_groupPhotoScene.background = new THREE.Color(0x87a8c8); // 昼の空の色
_groupPhotoScene.add(new THREE.HemisphereLight(0xffffff, 0xffd9ec, 1.2));
const _groupPhotoSun = new THREE.DirectionalLight(0xfff5e0, 0.9);
_groupPhotoSun.position.set(2, 6, 5);
// 2026/12/24 修正: 集合写真だけ影が無く浮いて見えた。写真用光に影を持たせる。
_groupPhotoSun.castShadow = true;
_groupPhotoSun.shadow.mapSize.set(1024, 1024);
_groupPhotoSun.shadow.camera.near = 0.5;
_groupPhotoSun.shadow.camera.far = 25;
_groupPhotoScene.add(_groupPhotoSun);
_groupPhotoScene.add(_groupPhotoSun.target);
const _groupPhotoGround = new THREE.Mesh(
  new THREE.CircleGeometry(30, 32),
  new THREE.MeshStandardMaterial({ color: 0x7fae5a, roughness: 1 })
);
_groupPhotoGround.rotation.x = -Math.PI / 2;
_groupPhotoGround.position.y = -0.01;
_groupPhotoGround.receiveShadow = true;
_groupPhotoScene.add(_groupPhotoGround);
// 後列用の段差 (使うときだけ大きさを合わせて見せる)
const _groupPhotoStep = new THREE.Mesh(
  new THREE.BoxGeometry(1, 0.5, 1.4),
  new THREE.MeshStandardMaterial({ color: 0x9a8a76, roughness: 1 })
);
_groupPhotoStep.visible = false;
_groupPhotoStep.receiveShadow = true;
_groupPhotoScene.add(_groupPhotoStep);
const _groupPhotoCamera = new THREE.PerspectiveCamera(30, 960 / 540, 0.1, 60);

/** 集合写真用に fighter の見た目モデルを作る (アイコン/ポートレートと同じ作り方) */
function buildFighterPhotoModel(fighter: Fighter): any | null {
  const drawnVisual = (fighter.isDrawnAlly && fighter.typeRef) ? (fighter.typeRef.drawnVisual as DrawnAllyVisual | undefined) : undefined;
  if (drawnVisual?.iconUrl) return null; // お絵かきの仲間は3Dモデルが無いので写真には写らない
  const model = fighter.isTrainer
    ? buildTrainerVisualModel(fighter)
    : (fighter.evolved && fighter.typeRef?.evolvedBuild ? fighter.typeRef.evolvedBuild({ ally: true }) : fighter.typeRef?.build?.({ ally: true }));
  if (!model) return null;
  if (typeof attachEquipmentVisuals === 'function') attachEquipmentVisuals(model, fighter);
  return model;
}

/**
 * 2026/12/25追加(周BE): 集合写真の後列位置と段の奥行き(純粋関数)。
 * 旧式 backZ=-(maxDepth*0.75+0.35) は奥行き1.4超の個体(カニ等)で
 * 前列と後列が重なり、段も前列へ突き出ていた。列中心の距離は
 * 最大奥行き+隙間0.35とし、段は後列が収まる奥行きにする。
 * 通常の奥行き(0.8以下)では従来の1.15間隔を下回らない。
 */
function groupPhotoBackRowZ(maxDepth: number): number {
  return -(Math.max(1.15, maxDepth + 0.35));
}
function groupPhotoStepDepth(maxDepth: number): number {
  return Math.max(1.4, maxDepth + 0.5);
}

/**
 * 主人公+パーティ仲間を並べた集合写真を撮り、PNG の dataURL を返す。
 * 並びは主人公が前列中央、その両側に仲間。7人を超えたら後列も使う。
 * 失敗したときは空文字を返す(呼び出し側は写真なしで進める)。
 */
function captureGroupPhotoUrl(fighters: Fighter[]): string {
  const list = (fighters || []).filter(f => !!f);
  if (list.length === 0) return '';
  const placed: Array<{ model: any; w: number; h: number; d: number; isTrainer: boolean; cx: number; cz: number }> = [];
  try {
    for (const fighter of list) {
      const model = buildFighterPhotoModel(fighter);
      if (!model) continue;
      // loop20: 本体だけの箱で測る(実測・手組みで基準をそろえる)
      const box = (typeof equipmentBodyLocalBox === 'function') ? equipmentBodyLocalBox(model) : new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3(); box.getSize(size);
      const measuredPhoto = model.userData && model.userData.measuredSize;
      const targetH = fighter.isTrainer ? 1.75 : 1.55;
      const s = size.y > 0.01 ? targetH / size.y : 1;
      model.scale.set(s, s, s);
      // 地面に足をつける (拡縮後の min.y を 0 に合わせる。実測は bottom 基準)
      model.position.y = -(measuredPhoto ? measuredPhoto.bottom : box.min.y) * s;
      // 2026/12/24 修正: 本体の中心ずれ(centerX/Z)を並び位置へ補正する
      // (大きさは不変。中心がずれた素材だけ列から外れて見えていた)。
      const cx = (measuredPhoto ? (measuredPhoto.centerX || 0) : (box.min.x + box.max.x) / 2) * s;
      const cz = (measuredPhoto ? (measuredPhoto.centerZ || 0) : (box.min.z + box.max.z) / 2) * s;
      model.traverse((o: any) => { if (o && o.isMesh) o.castShadow = true; });
      placed.push({ model, w: Math.max(size.x * s, 0.5), h: size.y * s, d: Math.max(size.z * s, 0.5), isTrainer: !!fighter.isTrainer, cx, cz }); // loop13: 奥行きも配置に使う
      _groupPhotoScene.add(model);
    }
    if (placed.length === 0) return '';

    // 主人公を中央に、その他を左右交互に。前列は最大7人、それ以上は後列へ。
    const trainerIdx = placed.findIndex(p => p.isTrainer);
    const order = placed.map((_, i) => i);
    if (trainerIdx > 0) { order.splice(trainerIdx, 1); order.unshift(trainerIdx); }
    const front = order.slice(0, 7);
    const back = order.slice(7);
    const layoutRow = (idxs: number[], z: number, y: number): number => {
      // 先頭(前列なら主人公)が中央に来る並びへ組み替える: 残りを左右交互に振り分ける
      const arranged: number[] = [];
      if (idxs.length > 0) {
        const [first, ...rest] = idxs as [number, ...number[]];
        const left: number[] = [];
        const right: number[] = [];
        rest.forEach((v, k) => { (k % 2 === 0 ? left : right).push(v); });
        arranged.push(...left.reverse(), first, ...right);
      }
      const gap = 0.28;
      const totalW = arranged.reduce((sum, i) => sum + placed[i]!.w, 0) + gap * Math.max(0, arranged.length - 1);
      let cursor = -totalW / 2;
      arranged.forEach(i => {
        const m = placed[i]!.model;
        m.position.x = cursor + placed[i]!.w / 2 - placed[i]!.cx;
        cursor += placed[i]!.w + gap;
        m.position.z = z - placed[i]!.cz;
        m.position.y += y;
      });
      return totalW;
    };
    const frontW = layoutRow(front, 0, 0);
    // loop13: 奥行きの大きい仲間(カニ等)が段差からはみ出し前列へ届いていた。
    // 列間隔と段差奥行きを最大表示奥行きに合わせる。
    // 周BE: 旧式は奥行き1.4超で列同士が重なっていたため純粋関数へ寄せた。
    const maxDepth = Math.max(...placed.map(p => p.d));
    const backZ = groupPhotoBackRowZ(maxDepth);
    const backW = back.length ? layoutRow(back, backZ, 0.5) : 0;
    _groupPhotoStep.visible = back.length > 0;
    if (back.length > 0) {
      _groupPhotoStep.scale.set(backW + 0.8, 1, groupPhotoStepDepth(maxDepth) / 1.4);
      _groupPhotoStep.position.set(0, 0.25, backZ);
    }
    const totalW = Math.max(frontW, backW);
    // 影カメラを列の幅に合わせる(端の人の影が切れないように)
    const shadowHalf = totalW / 2 + 2;
    _groupPhotoSun.shadow.camera.left = -shadowHalf;
    _groupPhotoSun.shadow.camera.right = shadowHalf;
    _groupPhotoSun.shadow.camera.top = shadowHalf;
    _groupPhotoSun.shadow.camera.bottom = -shadowHalf;
    _groupPhotoSun.shadow.camera.updateProjectionMatrix();
    const maxH = Math.max(...placed.map(p => p.h)) + (back.length ? 0.5 : 0);

    const tanV = Math.tan(THREE.MathUtils.degToRad(_groupPhotoCamera.fov / 2));
    const tanH = tanV * _groupPhotoCamera.aspect;
    const fitDist = Math.max((maxH / 2 + 0.25) / tanV, (totalW / 2 + 0.3) / tanH) + 1.2;
    _groupPhotoCamera.position.set(0, maxH * 0.55, fitDist);
    _groupPhotoCamera.lookAt(0, maxH * 0.45, 0);
    _groupPhotoCamera.updateProjectionMatrix();

    ensureCaptureRenderer();
    _captureRenderer.setSize(960, 540, false);
    _captureRenderer.setClearColor(0x000000, 1);
    _captureRenderer.clear();
    _captureRenderer.render(_groupPhotoScene, _groupPhotoCamera);
    return _captureCanvas.toDataURL('image/png');
  } catch (e) {
    return '';
  } finally {
    _groupPhotoStep.visible = false;
    placed.forEach(p => {
      _groupPhotoScene.remove(p.model);
      disposePartyModelObject(p.model);
    });
  }
}
window.captureGroupPhotoUrl = captureGroupPhotoUrl;

/**
 * fighter (TRAINER または party の要素) の顔アイコン画像(dataURL)を返す。
 * @param fighter
 * @returns dataURL
 */
function getFighterIconUrl(fighter: Fighter): string {
  if (fighter._iconUrl) return fighter._iconUrl;

  // 2026/09/28 追加: お絵かきの仲間は、3Dモデルをオフスクリーン撮影するのではなく、
  // 描いた絵そのものを正方形に収めた完成済みアイコン(DrawnAllyVisual.iconUrl)をそのまま使う。
  // 無い(=見た目を切り抜けなかった/旧セーブ)場合だけ、このあと従来通り3D撮影にフォールバックする。
  const drawnVisual = (fighter.isDrawnAlly && fighter.typeRef) ? (fighter.typeRef.drawnVisual as DrawnAllyVisual | undefined) : undefined;
  if (drawnVisual?.iconUrl) { fighter._iconUrl = drawnVisual.iconUrl; return drawnVisual.iconUrl; }

  const model = fighter.isTrainer
    ? buildTrainerVisualModel(fighter)
    : (fighter.evolved && fighter.typeRef?.evolvedBuild ? fighter.typeRef.evolvedBuild({ ally: true }) : fighter.typeRef?.build?.({ ally: true }));
  if (!model) return '';
  if (typeof attachEquipmentVisuals === 'function') attachEquipmentVisuals(model, fighter); // 2026/08/04追加: 頭・服の見た目反映
  _iconScene.add(model);

  // モデル全体のバウンディングボックスに合わせてカメラを自動フレーミング
  const iconUrl = renderFramedCapture(model, 128);
  if (!isAssetFallbackCapture(model)) fighter._iconUrl = iconUrl;

  // 使い終わったモデルは破棄してメモリリークを防ぐ
  _iconScene.remove(model);
  disposePartyModelObject(model);

  return iconUrl;
}

/**
 * 2026/12/09 追加(レベルアップカード統一): ステータス画面の大きなプレビュー用画像。
 * アイコン(128px)を拡大表示すると粗く、見かけの大きさもばらついていたため、
 * 384pxで撮り直し、frameIconCamera で全キャラ同じ見かけの大きさにそろえる。
 * お絵かきの仲間は完成済みアイコン(正方形に収めた絵)をそのまま使う。
 */
function getStatusPreviewUrl(fighter: Fighter): string {
  if (fighter._statusPreviewUrl) return fighter._statusPreviewUrl;

  const drawnVisual = (fighter.isDrawnAlly && fighter.typeRef) ? (fighter.typeRef.drawnVisual as DrawnAllyVisual | undefined) : undefined;
  if (drawnVisual?.iconUrl) { fighter._statusPreviewUrl = drawnVisual.iconUrl; return drawnVisual.iconUrl; }

  const model = fighter.isTrainer
    ? buildTrainerVisualModel(fighter)
    : (fighter.evolved && fighter.typeRef?.evolvedBuild ? fighter.typeRef.evolvedBuild({ ally: true }) : fighter.typeRef?.build?.({ ally: true }));
  if (!model) return getFighterIconUrl(fighter);
  if (typeof attachEquipmentVisuals === 'function') attachEquipmentVisuals(model, fighter);
  _iconScene.add(model);

  const statusPreviewUrl = renderFramedCapture(model, 384);
  if (!isAssetFallbackCapture(model)) fighter._statusPreviewUrl = statusPreviewUrl;

  _iconScene.remove(model);
  disposePartyModelObject(model);

  return statusPreviewUrl;
}
window.getStatusPreviewUrl = getStatusPreviewUrl;

/**
 * ENEMY_TYPESの要素(type)から直接アイコン画像(dataURL)を作る。図鑑用。
 * getFighterIconUrl()はfighterインスタンス(捕獲後のステータス持ち)が必要だが、
 * 図鑑は「まだ捕まえていない種族」も表示するため、typeだけから作れるようにする。
 * @param type - ENEMY_TYPESの要素
 * @param evolved - 進化後の見た目を使うか
 * @returns dataURL
 */
// 2026/12/18 修正(図鑑アイコンの再生成): タケオ/桜餅はプロフィールを
// スプレッドした新しいオブジェクト({ ...profile, build })で呼ばれるため、
// オブジェクト自身に付けるキャッシュが毎回捨てられ、図鑑を開くたび
// モデル生成+撮影をやり直していた。生成関数+名前+進化有無でも引ける
// キャッシュを併用し、呼び出し側のオブジェクトが毎回新しくても効かせる。
// 素材読み込み前の手組み姿は従来どおりキャッシュしない。
const _dexIconUrlByBuild = new WeakMap<Function, Map<string, string>>();
function getMonsterTypeIconUrl(
  type: EnemyTypeLike & { build: (opts?: { ally?: boolean }) => any; evolvedBuild?: ((opts?: { ally?: boolean }) => any) | null },
  evolved: boolean = false
): string {
  const cacheKey = evolved ? '_dexIconUrlEvolved' : '_dexIconUrl';
  if (type[cacheKey]) return type[cacheKey] as string;

  const buildFn = (evolved && type.evolvedBuild) ? type.evolvedBuild : type.build;
  const byNameKey = `${type.name ?? ''}|${evolved ? 'evolved' : 'base'}`;
  const byName = (typeof buildFn === 'function') ? _dexIconUrlByBuild.get(buildFn) : undefined;
  const cachedByName = byName?.get(byNameKey);
  if (cachedByName) { type[cacheKey] = cachedByName; return cachedByName; }

  const model = buildFn ? buildFn({ ally: true }) : null;
  if (!model) return '';
  _iconScene.add(model);

  const dexIconUrl = renderFramedCapture(model, 128);
  if (!isAssetFallbackCapture(model)) {
    type[cacheKey] = dexIconUrl;
    if (typeof buildFn === 'function') {
      const map = byName ?? new Map<string, string>();
      map.set(byNameKey, dexIconUrl);
      _dexIconUrlByBuild.set(buildFn, map);
    }
  }

  _iconScene.remove(model);
  disposePartyModelObject(model);

  return dexIconUrl;
}

/* ---------------------------------------------------------
   パーティパネル UI 更新
--------------------------------------------------------- */
function updatePartyPanel(): void {
  document.getElementById('party-count')!.textContent = String(party.length);
  const list = document.getElementById('party-list')!;
  const rows = getAllFighters().map(p => {
    const elemBadge = p.element ? `<span style="background:${ELEMENT_COLORS[p.element]}; color:#fff; font-size:var(--fs-xs); padding:1px 3px; border:1.5px solid var(--ink); margin-left:4px; font-weight:800; border-radius:2px;">${ELEMENT_NAMES[p.element]}</span>` : '';
    const lvText = p.level ? `Lv.${p.level}` : '';
    const stars = p.rarity ? '★'.repeat(p.rarity) : '';
    const freshDot = (typeof getFreshnessDotHtml === 'function') ? getFreshnessDotHtml(p) : '';
    return `
      <div class="party-member">
        <span class="party-member-icon-wrap">
          <img class="party-icon" src="${getFighterIconUrl(p)}" alt="${p.name}">
          ${freshDot}
        </span>
        <div class="party-member-body">
          <div class="party-member-nameline">
            <span class="party-member-name">${p.name}</span>
          </div>
          <div class="party-member-level">${lvText}</div>
          <div class="party-member-badges">${elemBadge}</div>
          <div class="party-member-stars">${stars}</div>
          <div class="party-member-hp">HP ${Math.max(0, Math.ceil(p.hp))}/${p.maxHp}</div>
        </div>
      </div>
    `;
  }).join('');
  list.innerHTML = rows || '<span style="color:#999;">まだ誰もいない……</span>';
}

/* ---------------------------------------------------------
   フィールド追従モデルの追加
--------------------------------------------------------- */
/**
 * 新しい仲間のフィールド追従モデルを生成してシーンに追加する
 * @param {object} type - ENEMY_TYPES の要素 (または { build, color } を持つオブジェクト)
 */
function addFieldFollower(type: FighterTypeRef, fighter?: Fighter): void {
  const build = (fighter?.evolved && type.evolvedBuild) ? type.evolvedBuild : type.build;
  if (!build) return;
  const m         = build({ ally: true }); // 進化後は進化後の姿
  const angle      = player.rotation.y;
  // 2026/11/04 変更: 一律0.65倍をやめ、素の高さに応じてゆるくそろえる(config.ts companionScaleFor)。装備の見た目を付ける前に測る
  const followScale = typeof companionScaleFor === 'function' ? companionScaleFor(m, 'field') : 0.65;
  m.scale.set(followScale, followScale, followScale);
  m.userData.baseScale = followScale;
  if (fighter && typeof attachEquipmentVisuals === 'function') attachEquipmentVisuals(m, fighter);
  // 2026/12/15 変更(追従配置): 体の大きさで間隔を決めるため、見た目の半径を測る。
  // 小さい桜餅は近く、大きいゴーレム・龍は離れて並び、主人公に重ならない。
  measureFollowerRadius(m);
  const leaderModel = fieldPartyModels[fieldPartyModels.length - 1] || null;
  const behindDist = fieldPartyModels.reduce(
    (sum: number, other: any, i: number) => sum + followerGapFor(i === 0 ? null : fieldPartyModels[i - 1], other),
    0,
  ) + followerGapFor(leaderModel, m);
  // 2026/12/24修正(周Eセーブ復元): 生成直後の向きを主人公にそろえる。
  // 位置だけ後ろに置いて向きが0のままだと、復元直後に真逆を向いて見えた。
  m.rotation.y = angle;
  m.position.set(
    player.position.x - Math.sin(angle) * behindDist,
    0,
    player.position.z - Math.cos(angle) * behindDist
  );
  scene.add(m);
  fieldPartyModels.push(m);
}

/**
 * 仲間がしんかしたときに、フィールド追従モデルを進化後の見た目に差し替える
 * @param {object} fighter - party 配列内のしんかした仲間
 */
function refreshFieldFollowerModel(fighter: Fighter): void {
  const idx = party.indexOf(fighter);
  if (idx === -1) return;
  const oldModel = fieldPartyModels[idx];
  if (!oldModel || !fighter.typeRef) return;

  const build = fighter.evolved && fighter.typeRef.evolvedBuild ? fighter.typeRef.evolvedBuild : fighter.typeRef.build;
  if (!build) return;
  const newModel = build({ ally: true });
  const followScale = typeof companionScaleFor === 'function' ? companionScaleFor(newModel, 'field') : 0.65;
  newModel.scale.set(followScale, followScale, followScale);
  newModel.userData.baseScale = followScale;
  measureFollowerRadius(newModel);
  newModel.position.copy(oldModel.position);
  newModel.rotation.y = oldModel.rotation.y;
  // 素材到着で作り直す場合も歩行位相・階段高さを跳ばさない
  const oud = oldModel.userData || {};
  const nud = newModel.userData || (newModel.userData = {});
  if (typeof oud.walkPhase === 'number') nud.walkPhase = oud.walkPhase;
  if (typeof oud._followWalkStrength === 'number') nud._followWalkStrength = oud._followWalkStrength;
  if (typeof oud._followSpeedSmooth === 'number') nud._followSpeedSmooth = oud._followSpeedSmooth;
  if (typeof oud._followRunning === 'boolean') nud._followRunning = oud._followRunning;
  if (typeof oud._stairY === 'number') nud._stairY = oud._stairY;
  if (typeof attachEquipmentVisuals === 'function') attachEquipmentVisuals(newModel, fighter);

  scene.remove(oldModel);
  disposePartyModelObject(oldModel);

  scene.add(newModel);
  fieldPartyModels[idx] = newModel;
}

/* ---------------------------------------------------------
   フィールド追従アニメーション (毎フレーム呼び出す)
--------------------------------------------------------- */
// 2026/12/15 変更(味方の歩行と追従配置): 追従の間隔・歩行モーションの設定。
// 数値(移動速度・当たり判定・接触・宝箱/出口判定)は変えず、見た目だけを直す。
const FIELD_FOLLOW_MOTION = {
  playerRadius: 0.42,       // 主人公の見た目の半径
  gapMargin: 0.38,          // 体同士のあいだに空ける余白
  minGap: 1.05,             // 小さいキャラ同士でもこれ以上は離す
  radiusMin: 0.32,          // 測った半径の下限
  radiusMax: 1.15,          // 上限(龍の翼・長い胴体で離れすぎないよう抑える)
  wallRadiusMax: 0.45,      // 壁判定に使う半径の上限(狭い通路で詰まらない)
  turnRate: 7.5,            // 向きを寄せる速さ(1/s)
  walkPhasePerMeter: 3.4,   // 歩行の位相: 1m進むごとに進む量
  bobAmp: 0.055,            // 歩行中の上下の弾み
  squashAmp: 0.045,         // 歩行中のぷるんとした伸び縮み
  swayAmp: 0.055,           // 歩行中の左右の傾き(rad)
  limbSwing: 0.55,          // 手足があるキャラの腕・脚の振り(rad)
  lagSway: 0.09,            // 葉・巾着・花・竿など遅れて揺れる部品の振り(rad)
  lagPhase: 0.9,            // 部品の遅れ(位相)
  speedSmooth: 10,          // 歩行の強さのなめらかさ(1/s)
  // 2026/12/16 追加(ユーザー決定): ロックゴーレムの Run 切り替え。
  // 主人公の通常速度 PLAYER_SPEED(4.8)で追従する間は Walk、ダッシュ
  // (×1.45)や離れて追いつく間(追従上限 FOLLOW_SPEED=PLAYER_SPEED×1.15)
  // は実速度が通常速度を超えるため Run にする。移動速度そのものは不変で
  // 見た目だけ。しきい値付近でちらつかないよう入り/出で差(ヒステリシス)
  // を付け、判定は平滑化した実速度で行う。
  runEnterSpeedRatio: 1.08, // PLAYER_SPEED に対する比。これを超えたら Run
  runExitSpeedRatio: 1.02,  // これを下回ったら Walk へ戻る
  // 2026/12/16 修正(実機報告「ダッシュすると味方が追い付いけない」):
  // 主人公ダッシュは通常の1.45倍(6.96m/s)なのに追従上限が通常速度の
  // 1.15倍(5.52m/s)固定で、ダッシュ中ずっと間隔が開き続けていた。
  leaderSpeedMargin: 0.9,   // 主人公が追従上限より速いとき、主人公速度へ足す余裕
  catchUpDeadZone: 0.6,     // 間隔からこれ以上離れた分だけ追いつき加速する(通常歩行は不変)
  catchUpPerMeter: 0.7,     // 離れた距離1mごとの追いつき加速
  catchUpMaxBoost: 3.2,     // 追いつき加速の上限
  maxFollowSpeed: 11.5,     // 追従速度の絶対上限(壁抜け・隊形崩れ防止)
  moveSubStep: 0.09,        // 1回の壁判定で進む最大距離(高速でも壁・宝箱を飛び越えない)
};
(window as any).FIELD_FOLLOW_MOTION = FIELD_FOLLOW_MOTION;

/**
 * 追従歩行の弾みの接地尖点を丸める (2026/12/16 追加・モーション
 * 点検ループ58)。|sin| は接地で速度が跳ぶ(loop57の謎の老人と
 * 同系統)。|sin| 0.25未満だけ包絡を掛け、山・周期は不変。
 */
function followerSoftAbsSin01(phase: number): number {
  const v = Math.abs(Math.sin(phase));
  if (v >= 0.25) return v;
  const e = v / 0.25;
  return v * (e * e * (3 - 2 * e));
}
if (typeof window !== 'undefined') (window as any).followerSoftAbsSin01 = followerSoftAbsSin01;

/**
 * 追従の寄せ係数 (2026/12/16 修正・モーション点検ループ49)。
 * 従来の min(1, dt*rate) は収束の速さがフレームレートで変わっていた
 * (rate10で0.3秒後の残りが30fps 0.026/60fps 0.038/120fps 0.044)。
 * 60fps時の係数(rate/60)に一致する指数係数へ替える
 * (fieldFrameRateLerpK と同じ作法。速さ・間隔・判定は不変)。
 */
function followerDampK(rate: number, dt: number): number {
  const step = Math.max(0, dt || 0);
  if (step <= 0 || !(rate > 0)) return 0;
  const effRate = -60 * Math.log(1 - Math.min(rate, 59) / 60);
  return 1 - Math.exp(-effRate * step);
}
if (typeof window !== 'undefined') (window as any).followerDampK = followerDampK;

/**
 * 追従速度 (2026/12/16 修正・ダッシュで置いていかれる実機報告)。
 * 通常歩行(主人公が追従上限以下・間隔の超過が小さい)は従来の
 * FOLLOW_SPEED のままで手触りを変えない。主人公がダッシュ等で
 * 追従上限より速い間は主人公速度+余裕まで上げ、間隔から大きく
 * 離れるほど追いつき加速を足す(上限あり)。
 * excess は「リーダーとの距離 - 空ける間隔」。
 */
function followerFollowSpeed(leaderSpeed: number, excess: number): number {
  const c = FIELD_FOLLOW_MOTION;
  let speed = FOLLOW_SPEED;
  if (leaderSpeed > FOLLOW_SPEED) {
    speed = Math.max(speed, leaderSpeed + c.leaderSpeedMargin);
  }
  // 2026/12/16: 開始直後に離れているだけではダッシュしない(主人公が動いている間だけ追いつく)
  if (leaderSpeed > 0.5) {
    const over = Math.max(0, excess - c.catchUpDeadZone);
    speed += Math.min(c.catchUpMaxBoost, over * c.catchUpPerMeter);
  }
  return Math.min(speed, c.maxFollowSpeed);
}
if (typeof window !== 'undefined') (window as any).followerFollowSpeed = followerFollowSpeed;

/** 見た目の半径を測って userData.followRadius に入れる(追従間隔の基準)。 */
function measureFollowerRadius(model: any): number {
  let radius = 0.45;
  try {
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    // 2026/12/20: 素材ボスは実測寸法×現在の倍率で追従半径を決める
    const measuredFollow = model.userData && model.userData.measuredSize;
    if (measuredFollow) {
      const sx = Math.abs(model.scale && model.scale.x) || 1;
      const sz = Math.abs(model.scale && model.scale.z) || 1;
      const size = { x: measuredFollow.width * sx, z: measuredFollow.depth * sz };
      radius = Math.max(size.x, size.z) / 2 * 0.82 + Math.min(size.x, size.z) / 2 * 0.18;
    } else if (!box.isEmpty()) {
      const size = box.getSize(new THREE.Vector3());
      // 釣り竿のような細長い飾りで半径が膨らまないよう、横と奥行きの
      // 小さいほうも混ぜる。龍のように長い体は上限で抑える。
      radius = Math.max(size.x, size.z) / 2 * 0.82 + Math.min(size.x, size.z) / 2 * 0.18;
    }
  } catch (e) { /* 測れなければ既定値で続ける */ }
  radius = Math.max(FIELD_FOLLOW_MOTION.radiusMin, Math.min(FIELD_FOLLOW_MOTION.radiusMax, radius));
  model.userData.followRadius = radius;
  return radius;
}
(window as any).measureFollowerRadius = measureFollowerRadius;

/** リーダー(主人公 or 前の仲間)とこの仲間のあいだに空ける距離。 */
function followerGapFor(leaderModel: any, model: any): number {
  const leaderRadius = leaderModel
    ? (typeof leaderModel.userData?.followRadius === 'number' ? leaderModel.userData.followRadius : 0.45)
    : FIELD_FOLLOW_MOTION.playerRadius;
  const ownRadius = typeof model?.userData?.followRadius === 'number' ? model.userData.followRadius : 0.45;
  return Math.max(FIELD_FOLLOW_MOTION.minGap, leaderRadius + ownRadius + FIELD_FOLLOW_MOTION.gapMargin);
}
(window as any).followerGapFor = followerGapFor;

/** その位置に立てるか(壁・丸障害物・ステージ4の安全判定)。見た目だけの判定。 */
function followerPositionFree(model: any, x: number, z: number, fromX: number, fromZ: number): boolean {
  const isStage4Safe = (window as any).isStage4SafePosition;
  if (currentStageNo === 4 && currentMapMode === 'stage'
      && typeof isStage4Safe === 'function' && !isStage4Safe(x, z)) return false;
  const r = Math.min(FIELD_FOLLOW_MOTION.wallRadiusMax,
    typeof model?.userData?.followRadius === 'number' ? model.userData.followRadius : 0.4);
  if (typeof collidesWithWalls === 'function' && collidesWithWalls(x, z, r, fromX, fromZ)) return false;
  if (typeof checkCollision === 'function' && checkCollision(x, z, r + 0.08, fromX, fromZ)) return false;
  return true;
}

/** 壁に沿って滑れるよう、斜め→横→縦の順に試して移動する。実際に動いた距離を返す。 */
function moveFollowerToward(model: any, targetX: number, targetZ: number, maxMove: number): number {
  if (maxMove <= 0) return 0;
  // 2026/12/16 修正(ダッシュ追いつき): 追従速度が上がっても壁・宝箱を
  // 飛び越えないよう、主人公移動と同じく小さい刻みで壁判定しながら進む。
  // 刻みごとに目標へ向き直すので、角では壁に沿って滑り続ける。
  let movedTotal = 0;
  let remaining = maxMove;
  while (remaining > 0.0005) {
    const fromX = model.position.x;
    const fromZ = model.position.z;
    const dx = targetX - fromX;
    const dz = targetZ - fromZ;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.001) break;
    const step = Math.min(remaining, dist, FIELD_FOLLOW_MOTION.moveSubStep);
    const candidates: Array<[number, number]> = [
      [fromX + (dx / dist) * step, fromZ + (dz / dist) * step],
      [fromX + (dx / dist) * step, fromZ],
      [fromX, fromZ + (dz / dist) * step],
    ];
    let stepped = 0;
    for (const [nx, nz] of candidates) {
      if (Math.hypot(nx - fromX, nz - fromZ) < 0.0005) continue;
      if (!followerPositionFree(model, nx, nz, fromX, fromZ)) continue;
      model.position.x = nx;
      model.position.z = nz;
      stepped = Math.hypot(nx - fromX, nz - fromZ);
      break;
    }
    if (stepped <= 0) break;
    movedTotal += stepped;
    remaining -= stepped;
  }
  return movedTotal;
}

/** 大きく離れたとき、リーダーの後ろの立てる場所へ寄せる(重ねて置かない)。 */
function placeFollowerBehindLeader(model: any, leaderPos: any, leaderAngle: number, gap: number): void {
  for (let k = 0; k < 12; k++) {
    // 後ろを優先し、塞がっていたら少しずつ角度をずらして探す
    const ang = leaderAngle + Math.PI + (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * 0.45;
    const cx = leaderPos.x + Math.sin(ang) * gap;
    const cz = leaderPos.z + Math.cos(ang) * gap;
    if (!followerPositionFree(model, cx, cz, leaderPos.x, leaderPos.z)) continue;
    model.position.x = cx;
    model.position.z = cz;
    model.rotation.y = leaderAngle;
    return;
  }
  // どこも塞がっていたら従来どおりリーダーの位置へ(置き去り防止を優先)
  model.position.x = leaderPos.x;
  model.position.z = leaderPos.z;
}

/** 歩行で遅れて揺らす部品を集める(葉スカート・巾着・塩漬けの花・釣り竿など)。 */
function followerLagParts(model: any): any[] {
  if (Array.isArray(model.userData._followLagParts)) return model.userData._followLagParts;
  const parts: any[] = [];
  const add = (node: any) => {
    if (!node || parts.some((p) => p.node === node)) return;
    parts.push({ node, baseX: node.rotation.x, baseZ: node.rotation.z });
  };
  if (Array.isArray(model.userData.followLagParts)) model.userData.followLagParts.forEach(add);
  add(model.userData.fishingRod);
  add(model.userData.sakuramochiPouch);
  add(model.userData.pouch);
  add(model.userData.leafSkirt);
  if (typeof model.traverse === 'function') {
    model.traverse((o: any) => {
      if (!o.userData) return;
      if (o.userData.isSakuramochiSaltedFlower || o.userData.followLagPart) add(o);
    });
  }
  model.userData._followLagParts = parts;
  return parts;
}

/**
 * 歩行モーション。手足があるキャラは腕・脚を振り、手足のないキャラは
 * 体の上下の弾み・傾き・ぷるんとした伸び縮みで歩いている感じを出す。
 * 素材モデルは歩行クリップがあればそれを使い、なければ体の動きで表す。
 * 止まっているときは基準姿勢へなめらかに戻る。
 */
function updateFollowerWalkMotion(model: any, dt: number, movedDist: number): void {
  const ud = model.userData;
  const c = FIELD_FOLLOW_MOTION;
  const speed = dt > 0 ? movedDist / dt : 0;
  const targetStrength = Math.max(0, Math.min(1, speed / (PLAYER_SPEED * 0.55)));
  const prevStrength = typeof ud._followWalkStrength === 'number' ? ud._followWalkStrength : 0;
  const strength = prevStrength + (targetStrength - prevStrength) * followerDampK(c.speedSmooth, dt);
  ud._followWalkStrength = strength;
  if (typeof ud.walkPhase !== 'number') ud.walkPhase = 0;
  ud.walkPhase += movedDist * c.walkPhasePerMeter;
  const phase = ud.walkPhase;
  const walking = strength > 0.04;

  // 実速度の平滑化(ゴーレム Run 判定用)。1フレームの実変位は重なり
  // 押し出し等で跳ねるため、そのまましきい値に使うとちらつく。
  const prevSpeedSmooth = typeof ud._followSpeedSmooth === 'number' ? ud._followSpeedSmooth : 0;
  const speedSmooth = prevSpeedSmooth + (speed - prevSpeedSmooth) * followerDampK(c.speedSmooth, dt);
  ud._followSpeedSmooth = speedSmooth;
  // Run 状態はヒステリシス付きで保持する(入り1.08倍/出1.02倍)。
  // 止まったら必ず解除し、再び歩き出すときは Walk から始める。
  if (!walking) ud._followRunning = false;
  else if (ud._followRunning) {
    if (speedSmooth < PLAYER_SPEED * c.runExitSpeedRatio) ud._followRunning = false;
  } else if (speedSmooth > PLAYER_SPEED * c.runEnterSpeedRatio) {
    ud._followRunning = true;
  }

  // 素材モデルの歩行クリップ(あるものだけ)。状態が変わったときだけ切り替える。
  // Run クリップを持つのはゴーレムだけなので、他素材は従来どおり walk/idle。
  const clipState = !walking ? 'idle'
    : (ud.golemMixer && ud._followRunning) ? 'run' : 'walk';
  if (ud._followClipState !== clipState) {
    ud._followClipState = clipState;
    if (ud.golemMixer && typeof (window as any).playStoneGolemClip === 'function') {
      (window as any).playStoneGolemClip(model, clipState);
    } else if (ud.dragonMixer && typeof (window as any).playDragonClip === 'function') {
      // 龍は歩くときは歩行クリップ、止まっているときは空中でうねる待機
      (window as any).playDragonClip(model, walking ? 'Walk_menacing_loop' : 'Flying_loop', true, walking ? 1.15 : 1);
    } else if (ud.foodMixer && typeof (window as any).playFoodMonsterClip === 'function') {
      (window as any).playFoodMonsterClip(model, clipState);
    }
  }
  const hasAssetClip = !!(ud.golemMixer || ud.dragonMixer || ud.foodMixer);

  // 体の弾み・傾き・伸び縮み(手足のないキャラの歩行はこれが主役)
  const bob = followerSoftAbsSin01(phase) * c.bobAmp * strength; // loop58: 接地の速度跳びを消す
  ud._followWalkBob = bob;
  const squash = Math.sin(phase * 2) * c.squashAmp * strength;
  const baseScale = typeof ud.baseScale === 'number' ? ud.baseScale
    : (typeof model.scale?.y === 'number' ? model.scale.y : 1);
  // 素材クリップがあるキャラは体の伸び縮みを弱め、クリップの動きを邪魔しない
  const bodyAmp = hasAssetClip ? 0.35 : 1;
  if (typeof model.scale?.set === 'function') {
    model.scale.set(
      baseScale * (1 - squash * 0.6 * bodyAmp),
      baseScale * (1 + squash * bodyAmp),
      baseScale * (1 - squash * 0.6 * bodyAmp),
    );
  }
  if (typeof ud._followBaseRotZ !== 'number') {
    ud._followBaseRotZ = typeof model.rotation?.z === 'number' ? model.rotation.z : 0;
  }
  model.rotation.z = ud._followBaseRotZ + Math.sin(phase) * c.swayAmp * strength * bodyAmp;

  // 手足があるキャラは腕・脚を交互に振る。基準姿勢からの差分で動かすため、
  // 桜餅・タケオなど基準が0でない形でも崩れない。竿は下の遅れ揺れで持ったまま揺れる
  const swing = Math.sin(phase) * c.limbSwing * strength;
  const limb = (node: any, key: string, amount: number) => {
    if (!node) return;
    if (typeof ud[key] !== 'number') ud[key] = node.rotation.x;
    node.rotation.x = ud[key] + amount;
  };
  // 素材クリップの骨はミキサーが決める。ここで上書きすると素材の腕・足の動きが消える
  if (!hasAssetClip) {
    limb(ud.legL, '_followLegLBaseX', swing);
    limb(ud.legR, '_followLegRBaseX', -swing);
    limb(ud.armL, '_followArmLBaseX', -swing * 0.8);
    limb(ud.armR, '_followArmRBaseX', swing * 0.8);
  }

  // 葉スカート・巾着・塩漬けの花・釣り竿は少し遅れて揺れる
  const lagSwing = Math.sin(phase - c.lagPhase) * c.lagSway * strength;
  for (const part of followerLagParts(model)) {
    part.node.rotation.z = part.baseZ + lagSwing;
    part.node.rotation.x = part.baseX + lagSwing * 0.5;
  }
}
(window as any).updateFollowerWalkMotion = updateFollowerWalkMotion;

/** ワープ直後に追従仲間を主人公の後ろへ横並び(鎖状)に寄せる。落とし穴・はしご・滝裏などから呼ぶ。 */
function snapFieldFollowersBehindPlayer(): void {
  const leader = (typeof player !== 'undefined' && player) ? player : (window as any).player;
  if (!leader || !leader.position) return;
  let leaderPos = leader.position;
  let leaderModel: any = null;
  let leaderAngle = leader.rotation?.y ?? 0;
  for (const model of fieldPartyModels) {
    if (typeof model.userData.followRadius !== 'number') measureFollowerRadius(model);
    placeFollowerBehindLeader(model, leaderPos, leaderAngle, followerGapFor(leaderModel, model));
    model.rotation.y = leaderAngle;
    model.userData._stairY = (typeof (window as any).stairsHeightAt === 'function')
      ? (window as any).stairsHeightAt(model.position.x, model.position.z) : 0;
    model.position.y = model.userData._stairY;
    leaderPos = model.position;
    leaderModel = model;
    leaderAngle = model.rotation.y;
  }
  followerPrevPlayerX = leader.position.x;
  followerPrevPlayerZ = leader.position.z;
  followerLeaderSpeed = 0;
}
(window as any).snapFieldFollowersBehindPlayer = snapFieldFollowersBehindPlayer;

/**
 * 会話・確認・メニューで操作が止まっている間の追従仲間の待機復帰
 * (2026/12/24修正・周I終了後状態)。位置と判定は動かさず、歩行姿勢を
 * 基準へ戻し、呼吸・まばたき・素材クリップと向きの寄せだけ進める。
 * 以前は主人公・村人・トレーナーだけ動いて仲間が歩行姿勢のまま
 * 静止し、入場直後の会話では前の向きのまま固まっていた。
 */
function updateFieldFollowersIdle(dt: number): void {
  const leader = (typeof player !== 'undefined' && player) ? player : (window as any).player;
  // 宝箱の喜びで主人公だけカメラを向いている間、仲間まで回らないよう
  // 基準の向き(playerAngle)を優先する。入場直後は main 側が先に同期する。
  let leaderAngle = typeof (window as any).playerAngle === 'number'
    ? (window as any).playerAngle : (leader?.rotation?.y ?? 0);
  for (const model of fieldPartyModels) {
    if (!model || model.visible === false) continue;
    let angleDelta = leaderAngle - model.rotation.y;
    angleDelta = Math.atan2(Math.sin(angleDelta), Math.cos(angleDelta));
    model.rotation.y += angleDelta * followerDampK(FIELD_FOLLOW_MOTION.turnRate, dt);
    if (typeof window.updateCharacterPresentation === 'function') {
      window.updateCharacterPresentation(model, performance.now());
    }
    updateFollowerWalkMotion(model, dt || 0.016, 0);
    const stairY = typeof model.userData._stairY === 'number' ? model.userData._stairY : 0;
    const followerEnvSec = (typeof (window as any).fieldEnvTimeSec === 'function')
      ? (window as any).fieldEnvTimeSec() : performance.now() / 1000;
    model.position.y = stairY + (model.userData._followWalkBob || 0)
      + (0.5 + 0.5 * Math.sin(followerEnvSec * 2.5 + model.id)) * 0.02;
    leaderAngle = model.rotation.y;
  }
}
(window as any).updateFieldFollowersIdle = updateFieldFollowersIdle;

let followerPrevPlayerX = NaN;
let followerPrevPlayerZ = NaN;
let followerLeaderSpeed = 0;

function updateFieldFollowers(dt: number): void {
  // 素材読み込み前に作られた追従モデルは、素材が届いたら素材姿へ作り直す
  // (カード・島・戦闘と姿をそろえる)。戦闘中は差し替えない既存方針どおり待つ。
  if (!(window as any).battleState && typeof party !== 'undefined') {
    for (let i = 0; i < fieldPartyModels.length; i++) {
      const fighter = party[i];
      if (fighter && assetFallbackNowReady(fieldPartyModels[i])) refreshFieldFollowerModel(fighter);
    }
  }
  let leaderPos = player.position;
  let leaderModel: any = null;
  // 実物の player は3Dモデルで rotation を必ず持つが、未初期化の場面でも落ちないよう守る
  let leaderAngle = player.rotation?.y ?? 0;
  const placed: Array<{ pos: any; radius: number }> = [
    { pos: player.position, radius: FIELD_FOLLOW_MOTION.playerRadius },
  ];
  // 主人公だけがワープで跳んだら(落とし穴・はしご・滝裏・押し戻し等)、
  // 距離が14未満でも壁越しに置いていかれないよう全員を即寄せる。
  const playerStep = Number.isNaN(followerPrevPlayerX) ? 0
    : Math.hypot(player.position.x - followerPrevPlayerX, player.position.z - followerPrevPlayerZ);
  const playerTeleported = !Number.isNaN(followerPrevPlayerX) && playerStep > 2;
  followerPrevPlayerX = player.position.x;
  followerPrevPlayerZ = player.position.z;
  // 2026/12/16 修正(ダッシュ追いつき): 主人公の実速度を測って追従速度へ
  // 反映する。ダッシュ倍率・天気・図鑑ボーナス等の内訳によらず、
  // 実際に速く動いている間だけ味方も速くなる。ワープとトロッコ乗車は
  // 歩行速度ではないため除く。1フレームの壁当たり等で跳ねないよう均す。
  const rawLeaderSpeed = (!playerTeleported && dt > 0 && !(window as any).stage16TrolleyRiding)
    ? Math.min(playerStep / dt, FIELD_FOLLOW_MOTION.maxFollowSpeed) : 0;
  followerLeaderSpeed += (rawLeaderSpeed - followerLeaderSpeed) * followerDampK(12, dt);
  for (const model of fieldPartyModels) {
    if (typeof model.userData.followRadius !== 'number') measureFollowerRadius(model);
    const gap = followerGapFor(leaderModel, model);
    const dx = leaderPos.x - model.position.x;
    const dz = leaderPos.z - model.position.z;
    const dist = Math.hypot(dx, dz);
    let moved = 0;
    const startX = model.position.x;
    const startZ = model.position.z;
    let warped = false;
    // 落とし穴・はしご・ワープなどで大きく離れたら、リーダーの後ろへ寄せる。
    // 以前はリーダーとまったく同じ位置に置いていたため、主人公に重なって見えた
    if (playerTeleported || dist > 14) {
      warped = true;
      placeFollowerBehindLeader(model, leaderPos, leaderAngle, gap);
      model.userData._stairY = (typeof (window as any).stairsHeightAt === 'function')
        ? (window as any).stairsHeightAt(model.position.x, model.position.z) : 0;
    } else if (dist > gap) {
      // 間隔ぶん手前まで近づく。壁に沿って滑れるよう軸ごとに試す
      const targetX = leaderPos.x - (dx / dist) * gap;
      const targetZ = leaderPos.z - (dz / dist) * gap;
      moved = moveFollowerToward(model, targetX, targetZ,
        followerFollowSpeed(followerLeaderSpeed, dist - gap) * dt);
      if (moved <= 0.0005 && dist > 6) {
        // 壁で進めないまま大きく離れたら、リーダーの後ろへ寄せる(置き去り防止)
        warped = true;
        placeFollowerBehindLeader(model, leaderPos, leaderAngle, gap);
      }
    }
    // 主人公・前の仲間と重なっていたら、体の大きさに応じた間隔まで離れる。
    // 押し出し先が壁なら軸ごとに逃がし、それでもだめなら後ろの空きを探す
    for (const other of placed) {
      const minDist = other.radius + model.userData.followRadius + FIELD_FOLLOW_MOTION.gapMargin * 0.7;
      const sepX = model.position.x - other.pos.x;
      const sepZ = model.position.z - other.pos.z;
      const sepDist = Math.hypot(sepX, sepZ);
      if (sepDist >= minDist) continue;
      if (sepDist > 0.001) {
        const push = minDist - sepDist;
        const px = model.position.x + (sepX / sepDist) * push;
        const pz = model.position.z + (sepZ / sepDist) * push;
        if (followerPositionFree(model, px, pz, model.position.x, model.position.z)) {
          model.position.x = px;
          model.position.z = pz;
        } else if (followerPositionFree(model, px, model.position.z, model.position.x, model.position.z)) {
          model.position.x = px;
        } else if (followerPositionFree(model, model.position.x, pz, model.position.x, model.position.z)) {
          model.position.z = pz;
        }
      }
      if (Math.hypot(model.position.x - other.pos.x, model.position.z - other.pos.z) < minDist * 0.72) {
        warped = true;
        placeFollowerBehindLeader(model, leaderPos, leaderAngle, gap);
      }
    }
    // 2026/12/15 夜間点検: 重なり押し出しも実移動として数え、向きは実変位方向へ。
    // ワープ配置だけは歩行扱いせず、向きを即合わせる。
    const actualDx = model.position.x - startX;
    const actualDz = model.position.z - startZ;
    const actualMoved = Math.hypot(actualDx, actualDz);
    if (!warped) moved = Math.max(moved, actualMoved);
    // トロッコで運ばれた移動を歩行として数えない(台車の上で脚を振り続けていた)
    if ((window as any).stage16TrolleyRiding) moved = 0;
    // 向き: 歩いているときは進行方向、止まっているときはリーダーの向きへ寄せる。
    // 以前は止まると最後の接近方向のまま残り、龍などが横向きで止まって見えた
    const desiredAngle = warped ? leaderAngle
      : (moved > 0.0005 && actualMoved > 0.0005) ? Math.atan2(actualDx, actualDz)
      : leaderAngle;
    let angleDelta = desiredAngle - model.rotation.y;
    angleDelta = Math.atan2(Math.sin(angleDelta), Math.cos(angleDelta));
    model.rotation.y += angleDelta * (warped ? 1 : followerDampK(FIELD_FOLLOW_MOTION.turnRate, dt));
    // 階段の上では段の高さに乗せる(段に埋まって見えた実機報告への対処)
    const stairY = (typeof (window as any).stairsHeightAt === 'function')
      ? (window as any).stairsHeightAt(model.position.x, model.position.z) : 0;
    const prevStairY = typeof model.userData._stairY === 'number' ? model.userData._stairY : 0;
    const smoothStairY = prevStairY + (stairY - prevStairY) * followerDampK(10, dt || 0.016);
    model.userData._stairY = smoothStairY;
    if (typeof window.updateCharacterPresentation === 'function') window.updateCharacterPresentation(model, performance.now());
    // 歩行モーション(上下の弾みは位置へ、伸び縮み・手足・部品の揺れは姿勢へ)
    updateFollowerWalkMotion(model, dt || 0.016, moved);
    // 2026/12/16 修正(モーション点検ループ12): 待機の上下動は実時間位相
    // だと停止復帰で跳ぶため、フィールド環境時計(dt積算)で見る(周期不変)。
    const followerEnvSec = (typeof (window as any).fieldEnvTimeSec === 'function')
      ? (window as any).fieldEnvTimeSec() : performance.now() / 1000;
    model.position.y = smoothStairY + (model.userData._followWalkBob || 0)
      + (0.5 + 0.5 * Math.sin(followerEnvSec * 2.5 + model.id)) * 0.02; // 地面へ沈まない
    placed.push({ pos: model.position, radius: model.userData.followRadius });
    leaderPos = model.position;
    leaderModel = model;
    leaderAngle = model.rotation.y;
  }
}

/* ---------------------------------------------------------
   パーティ全回復 (出発前のパーティ画面・いやしのいずみ等から呼び出し)
--------------------------------------------------------- */
function healPartyFully(): boolean {
  const fighters  = getAllFighters();
  const needsHeal = fighters.some(f => f.hp < f.maxHp || (typeof f.mp === 'number' && f.mp < f.maxMp));
  fighters.forEach(f => {
    f.hp = f.maxHp;
    // MPも一緒に全回復する (2026/07/27 追加)
    if (typeof f.mp === 'number') f.mp = f.maxMp;
  });
  updatePartyPanel();
  if (needsHeal && typeof window.spawnWhiteHealRing === 'function') {
    [window.player, ...fieldPartyModels].filter(Boolean).forEach((model: any) => {
      window.spawnWhiteHealRing(model);
    });
  }
  return needsHeal;
}

/* ---------------------------------------------------------
   トースト通知
--------------------------------------------------------- */
// 2026/08/02 拡張: 「食べる」ガチャ演出用に、色付きHTML表示と「溜め」中の見た目(pulse)に対応。
// 第2引数は省略可能なので、既存の呼び出し元(プレーンテキストのみ)は今まで通り動く。
interface ToastOptions {
  suspense?: boolean;
  duration?: number;
}

/**
 * 2026/12/09 追加(実機指摘): トーストの位置を、今出ている画面部品に合わせて決める。
 * 会話ボックスが出ている間はその上へ逃がし、会話文に重ならないようにする。
 * 戦闘中は従来どおり下部バーの上。会話の開閉時にも呼び直す (story.ts)。
 */
function repositionToast(): void {
  const t = document.getElementById('toast');
  if (!t) return;
  const battleOverlayEl = document.getElementById('battle-overlay');
  const battleBarEl = document.getElementById('battle-bottom-bar');
  if (battleOverlayEl && battleBarEl && getComputedStyle(battleOverlayEl).display !== 'none') {
    t.style.bottom = `${Math.round(window.innerHeight - battleBarEl.getBoundingClientRect().top + 12)}px`;
    // 2026/12/04 修正(バグ): 戦闘中はCSS側の body:has(#battle-overlay[style*="flex"]) ルールで
    // #toast に top も指定される。top と bottom が両方効くと fixed 要素は縦に引き伸ばされ、
    // 1行のトーストが「上部に1行だけ＋残り全部空白の巨大な箱」になっていた
    // (ステージ1のチュートリアル戦闘で「いいぞ！それが弱点を突く総攻撃だ！」がそう見えた)。
    // bottom で位置決めしている間は top を無効化し、戦闘外では両方とも初期値に戻す。
    t.style.top = 'auto';
    return;
  }
  const dialogueBoxEl = document.getElementById('dialogue-box');
  if (dialogueBoxEl && getComputedStyle(dialogueBoxEl).display !== 'none') {
    const rect = dialogueBoxEl.getBoundingClientRect();
    if (rect.height > 0) {
      t.style.bottom = `${Math.round(window.innerHeight - rect.top + 12)}px`;
      t.style.top = 'auto';
      return;
    }
  }
  t.style.bottom = '';
  t.style.top = '';
}
window.repositionToast = repositionToast;

/**
 * 案内表示の消去タイマー(2026/12/16 追加・モーション点検ループ23)。
 * トーストとステータスカードは実時間setTimeoutだったため、縦持ち
 * ゲート・タブ非表示の裏で表示時間が消費され、横に戻すと案内が
 * 消えていた。共通の保留タイマー(scheduleHeldTimeout)で残り時間を
 * 保持する。表示時間そのものは従来どおり。戻り値はキャンセル関数。
 */
function scheduleNoticeHide(fn: () => void, waitMs: number): () => void {
  const held = (typeof window !== 'undefined')
    ? (window as any).scheduleHeldTimeout : null;
  if (typeof held === 'function') {
    const handle = held(fn, waitMs);
    return () => { if (handle && typeof handle.cancel === 'function') handle.cancel(); };
  }
  const id = setTimeout(fn, waitMs);
  return () => clearTimeout(id);
}

// loop23: 同時発火した案内を順送りにする(解放・節目・入手が上書きで消えない)
function showToast(msg: string, opts: ToastOptions = {}): void {
  const nowMs = Date.now();
  const toastState = ((window as any)._toastQueueState = (window as any)._toastQueueState || { queue: [], shownAt: 0 });
  if (!opts.suspense && /(解放|節目|手に入れた|コンプリート|新しい道|描けるようになった|宝箱が出現|ダイヤ)/.test(msg) && toastState.shownAt && nowMs - toastState.shownAt < 900 && toastState.queue.length < 5) {
    toastState.queue.push({ msg, opts });
    return;
  }
  toastState.shownAt = nowMs;
  const t = document.getElementById('toast')!;
  t.innerHTML = msg; // 呼び出し元はすべてゲーム内固定文言のみなので、HTML化してもインジェクションの心配はない
  // 2026/10/22: 戦闘中は画面下に味方のHPカードが並んでいるため、通常位置(下から24px)だと
  // 「せんせいこうげき チャンス！」などのトーストがカードの名前やHPを隠していた。
  // 戦闘中だけ、下部バー(味方カード+コマンド状況)の上端より少し上に出す。
  // 2026/12/09: 会話中は会話ボックスの上へ逃がす (repositionToast)。
  repositionToast();
  t.style.opacity = '1';
  t.classList.toggle('suspense', !!opts.suspense);
  const toastWithTimer = showToast as typeof showToast & { _timer?: () => void };
  if (toastWithTimer._timer) toastWithTimer._timer();
  toastWithTimer._timer = scheduleNoticeHide(() => {
    const next = toastState.queue.shift();
    if (next) { toastState.shownAt = 0; showToast(next.msg, next.opts); return; }
    toastState.shownAt = 0;
    t.style.opacity = '0';
    t.classList.remove('suspense');
  }, toastState.queue.length ? Math.min(opts.duration || 2200, 1600) : (opts.duration || 2200));
}

interface StatChangeRow { label: string; before: number; after: number; gain: number; }
/** 数値の変化を一瞬のトーストではなく、現在値つきのカードで見せる共通演出。 */
function showStatChangeOverlay(title: string, rows: StatChangeRow[], theme: 'level' | 'eat' = 'level'): void {
  const valid = rows.filter(r => r.gain !== 0);
  if (!valid.length) return;
  let el = document.getElementById('stat-change-overlay') as HTMLElement | null;
  if (!el) {
    el = document.createElement('div');
    el.id = 'stat-change-overlay';
    document.body.appendChild(el);
  }
  el.className = `stat-change-overlay ${theme}`;
  el.innerHTML = `<div class="stat-change-title">${title}</div>${valid.map(r => `
    <div class="stat-change-row"><span>${r.label}</span><b>${r.before}</b><i>→</i><strong>${r.after}</strong><em>+${r.gain}</em></div>`).join('')}`;
  // 2026/10/23 追加: 島では画面上の看板・操作ヒント・「つぎの目的地」の下に出して、重ならないようにする。
  // 以前は画面の上から18%固定で、ウィンドウの大きさによっては「つぎの目的地」に重なっていた。
  // 島以外(戦闘のレベルアップ等)はCSSの初期位置のまま。
  // 2026/12/09 修正(実機指摘): 上部カードが画面上端で切れることがあったため、
  // 位置は常にJSで決め、上端から84px以上は必ず空ける (島HUDの下にも逃がす)。
  let hudBottom = 0;
  const islandEl = document.getElementById('island-overlay');
  if (islandEl && islandEl.style.display !== 'none' && typeof islandOverlayOpen !== 'undefined' && islandOverlayOpen) {
    ['island-title', 'island-hint', 'island-guide-hint'].forEach(id => {
      const hud = document.getElementById(id);
      if (!hud) return;
      const cs = getComputedStyle(hud);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      hudBottom = Math.max(hudBottom, hud.getBoundingClientRect().bottom);
    });
  }
  el.style.top = `${Math.round(Math.max(84, window.innerHeight * 0.18, hudBottom + 14))}px`;
  const withTimer = showStatChangeOverlay as typeof showStatChangeOverlay
    & { timer?: () => void; hideTimer?: () => void };
  // ループ30: 消え側の片付け(320ms)やクリックで消した後の本タイマーが
  // 残っていると、その間に再表示したカードを古い予約が二値で消していた。
  // 再表示・消去のたびに両方の予約を取り消してから張り直す(長さは不変)
  if (withTimer.timer) { withTimer.timer(); withTimer.timer = undefined; }
  if (withTimer.hideTimer) { withTimer.hideTimer(); withTimer.hideTimer = undefined; }
  el.classList.remove('hide');
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  const hideOverlay = () => {
    if (!el) return;
    if (withTimer.timer) { withTimer.timer(); withTimer.timer = undefined; }
    if (withTimer.hideTimer) withTimer.hideTimer();
    el.classList.add('hide');
    withTimer.hideTimer = scheduleNoticeHide(() => {
      withTimer.hideTimer = undefined;
      el?.classList.remove('show', 'hide');
    }, 320);
  };
  el.onclick = () => {
    hideOverlay();
  };
  withTimer.timer = scheduleNoticeHide(hideOverlay, 3500);
}
window.showStatChangeOverlay = showStatChangeOverlay;

/**
 * 2026/12/05 追加(実機報告): レベルアップ表示(#stat-change-overlay)が戦闘終了後も
 * 島に残って見えることがあった。この表示は場面遷移時の掃除(closeAllVisibleOverlays)
 * の対象セレクタ(.modal-overlay等)に含まれず、消すのは3.5秒タイマーだけだったため、
 * 遷移と表示が重なると次の場面に持ち越され得た。遷移時に即座に消せるよう公開する
 * (消し方はクラスを外すだけで副作用はない。タイマーも止める)。
 */
function hideStatChangeOverlay(): void {
  const withTimer = showStatChangeOverlay as typeof showStatChangeOverlay
    & { timer?: () => void; hideTimer?: () => void };
  if (withTimer.timer) { withTimer.timer(); withTimer.timer = undefined; }
  if (withTimer.hideTimer) { withTimer.hideTimer(); withTimer.hideTimer = undefined; }
  const el = document.getElementById('stat-change-overlay');
  if (el) el.classList.remove('show', 'hide');
}
window.hideStatChangeOverlay = hideStatChangeOverlay;

/* ---------------------------------------------------------
   装備の装着・解除処理
--------------------------------------------------------- */
function canUseEquipment(fighter: Fighter | null | undefined): boolean {
  // 2026/12/25修正(周AO): ゲスト参戦中は装備対象にしない。以前は
  // isGuestNPC を見ない typeRef 名の条件が後ろにあり、ゲストのタケオが
  // 素通りしていた。桜餅ゲストは操作可能にするため isGuestNPC を付けない
  // ので、ゲスト個体そのものかどうかで分ける(正式加入後は別個体になる)。
  if (!fighter || fighter.isGuestNPC) return false;
  if (typeof sweetPotatoGuestActive !== 'undefined' && sweetPotatoGuestActive
    && typeof sweetPotatoFighter !== 'undefined' && fighter === sweetPotatoFighter) return false;
  return !!(
    fighter.isTrainer
    || fighter.isTakeoAlly
    || fighter.isSweetPotatoAlly
    || fighter.typeRef?.name === 'タケオ'
    || fighter.typeRef?.name === '桜餅'
  );
}
window.canUseEquipment = canUseEquipment;

function normalizeEquipmentOwners(): void {
  if (typeof playerEquipInventory === 'undefined') return;
  const fighters: Fighter[] = ([typeof TRAINER !== 'undefined' ? TRAINER : null] as (Fighter | null)[])
    .concat(typeof party !== 'undefined' ? party : [], typeof box !== 'undefined' ? box : [])
    .filter((f): f is Fighter => !!f);
  fighters.forEach(fighter => {
    if (canUseEquipment(fighter)) return;
    fighter.equips = fighter.equips || { 頭: null, 服: null, 足: null };
    (['頭', '服', '足'] as EquipPartKey[]).forEach(part => {
      const item = fighter.equips[part];
      if (!item) return;
      fighter.maxHp = Math.max(1, fighter.maxHp - (item.hpBonus || 0));
      fighter.atk = Math.max(1, fighter.atk - (item.atkBonus || 0));
      // 周AO: 外すときは装備で増えた現在HPぶんも戻す(unequipItemと同じ)。
      // ひんしは0のまま、生きていれば最低1残す。
      fighter.hp = fighter.hp > 0
        ? Math.max(1, Math.min(fighter.maxHp, fighter.hp - (item.hpBonus || 0)))
        : Math.min(fighter.maxHp, fighter.hp);
      item.equippedTo = null;
      if (!playerEquipInventory.includes(item)) playerEquipInventory.push(item);
      fighter.equips[part] = null;
    });
    fighter._iconUrl = null; fighter._statusPreviewUrl = null; fighter._portraitUrl = null; // loop8: 編成画像も作り直す
  });
}
window.normalizeEquipmentOwners = normalizeEquipmentOwners;

/* ---------------------------------------------------------
   雑魚専用装備 (2026/12/06 追加・宝箱と装備の見直し Phase 3)
   定義は config.ts の SIGNATURE_EQUIP_DEFS。ここでは所持・付け替え・
   効果の適用ヘルパーを担う。汎用装備 (playerEquipInventory) とは別の
   所持リストにし、売却・ガチャ・自動装備の対象にはしない (経済を壊さない)。
--------------------------------------------------------- */
/** 専用装備の所持リスト (誰にも付けていないものも、付けているものも全部ここに載る) */
const signatureEquipInventory: SignatureEquipItem[] = [];
window.signatureEquipInventory = signatureEquipInventory;

/** その種族の名前 (進化後も土台の種族名。typeRef.name が基本で、無ければ fighter.name) */
function getFighterSpeciesName(fighter: Fighter | null | undefined): string | null {
  if (!fighter) return null;
  return (fighter.typeRef && fighter.typeRef.name) || fighter.typeName || fighter.name || null;
}

/** その個体が専用装備を付けられる種族かどうか (定義がある種だけ) */
function getSignatureEquipDefOf(fighter: Fighter | null | undefined): SignatureEquipDef | null {
  if (typeof getSignatureEquipDefForSpecies !== 'function') return null;
  return getSignatureEquipDefForSpecies(getFighterSpeciesName(fighter));
}

/** 専用装備のアイテムを1個作る (所持リストへの追加はしない) */
function createSignatureEquipInstance(key: string): SignatureEquipItem | null {
  const def = (typeof getSignatureEquipDef === 'function') ? getSignatureEquipDef(key) : null;
  if (!def) return null;
  return { id: performance.now() + Math.random(), key: def.key, speciesName: def.speciesName, equippedTo: null };
}

/**
 * 専用装備を1個入手する (ドロップ・捕獲時の所持の共通入口)。
 * 所持リストへ追加し、図鑑の記録 (signatureEquipObtained) も付ける。
 * @returns { item, isFirstForSpecies } 失敗時は null
 */
function grantSignatureEquip(key: string): { item: SignatureEquipItem; isFirstForSpecies: boolean } | null {
  const item = createSignatureEquipInstance(key);
  if (!item) return null;
  signatureEquipInventory.push(item);
  const isFirstForSpecies = (typeof markSignatureEquipObtained === 'function')
    ? markSignatureEquipObtained(item.speciesName) : false;
  return { item, isFirstForSpecies };
}
window.grantSignatureEquip = grantSignatureEquip;

/** その個体が今付けている専用装備 (定義つきで返す)。付けていなければ null */
function getEquippedSignature(fighter: Fighter | null | undefined): { item: SignatureEquipItem; def: SignatureEquipDef } | null {
  if (!fighter || !fighter.signatureEquip) return null;
  const def = (typeof getSignatureEquipDef === 'function') ? getSignatureEquipDef(fighter.signatureEquip.key) : null;
  if (!def) return null;
  return { item: fighter.signatureEquip, def };
}

/** その個体が effectId の専用装備を付けているか */
function hasSignatureEffect(fighter: Fighter | null | undefined, effectId: string): boolean {
  const equipped = getEquippedSignature(fighter);
  return !!equipped && equipped.def.effectId === effectId;
}

/* ---- 特技変更装備 (2026/12/06 追加・宝箱見直し Phase 4) ---- */

/** 装備できる3人の識別キー。それ以外のキャラ (捕獲モンスター等) は null */
function getSkillChangeCharaKey(fighter: Fighter | null | undefined): 'trainer' | 'takeo' | 'sweetPotato' | null {
  if (!fighter) return null;
  if (fighter.isTrainer) return 'trainer';
  if (fighter.isTakeoAlly) return 'takeo';
  if (fighter.isSweetPotatoAlly) return 'sweetPotato';
  return null;
}

/**
 * その個体が付けている特技変更装備の差し替え技を返す (コピーを返す)。
 * 対象キャラ本人が、自分の専用装備を付けているときだけ発動する。
 * 他人の専用装備を付けても何も起きない (ステータス補正だけが効く)。
 * 付けていなければ null = getFighterSkillInfo は通常の解決に進む。
 */
function getEquippedSkillChangeSkill(fighter: Fighter | null | undefined): SkillDef | null {
  const chara = getSkillChangeCharaKey(fighter);
  if (!chara || !fighter || !fighter.equips) return null;
  for (const part of ['頭', '服', '足'] as const) {
    const item = fighter.equips[part];
    if (!item || typeof item.skillChangeKey !== 'string') continue;
    const def = (typeof getSkillChangeEquipDef === 'function') ? getSkillChangeEquipDef(item.skillChangeKey) : null;
    if (def && def.forChara === chara) return { ...def.skill };
  }
  return null;
}
window.getEquippedSkillChangeSkill = getEquippedSkillChangeSkill;

/* ---- 効果つき装備 (2026/12/06 追加・装備拡充) ---- */

/** その個体が付けている効果つき装備の定義一覧 (頭→服→足の順) */
function getEquippedEffectEquips(fighter: Fighter | null | undefined): Array<{ item: EquipItemLike; def: EffectEquipDef }> {
  const out: Array<{ item: EquipItemLike; def: EffectEquipDef }> = [];
  if (!fighter || !fighter.equips) return out;
  for (const part of ['頭', '服', '足'] as const) {
    const item = fighter.equips[part];
    if (!item || typeof item.effectEquipKey !== 'string') continue;
    const def = (typeof getEffectEquipDef === 'function') ? getEffectEquipDef(item.effectEquipKey) : null;
    if (def) out.push({ item, def });
  }
  return out;
}
window.getEquippedEffectEquips = getEquippedEffectEquips;

/**
 * 2026/12/09 追加(装備レア度の段階分け): 装備効果の統一ビュー。
 * 効果つき装備 (EFFECT_EQUIP_DEFS) と星4・星5通常装備の固有効果
 * (getPlainEquipEffects) を同じ形にそろえて返す。戦闘側の適用は
 * この一覧だけを見る (効果の定義は config.ts 側に集約)。
 */
interface FighterEquipEffect {
  item: EquipItemLike;
  effectId: string;
  buffMult?: number;
  buffTurns?: number;
  regenPct?: number;
  mpRegen?: number;
  nutrientCount?: number;
  weaknessMult?: number;
  revivePct?: number;
  counterChance?: number;
  counterMult?: number;
  debuffChance?: number;
  debuffMult?: number;
  debuffTurns?: number;
}
function getFighterEquipEffects(fighter: Fighter | null | undefined): FighterEquipEffect[] {
  const out: FighterEquipEffect[] = [];
  if (!fighter || !fighter.equips) return out;
  getEquippedEffectEquips(fighter).forEach(({ item, def }) => {
    out.push({
      item, effectId: def.effectId,
      buffMult: def.buffMult, buffTurns: def.buffTurns,
      regenPct: def.regenPct, mpRegen: def.mpRegen, nutrientCount: def.nutrientCount,
      debuffChance: def.debuffChance, debuffMult: def.debuffMult, debuffTurns: def.debuffTurns,
    });
  });
  if (typeof getPlainEquipEffects === 'function') {
    (['頭', '服', '足'] as const).forEach(part => {
      const item = fighter.equips![part];
      if (!item) return;
      getPlainEquipEffects(item).forEach(eff => {
        out.push({
          item, effectId: eff.effectId,
          buffMult: eff.buffMult, buffTurns: eff.buffTurns,
          regenPct: eff.regenPct, mpRegen: eff.mpRegen,
          weaknessMult: eff.weaknessMult, revivePct: eff.revivePct,
          counterChance: eff.counterChance, counterMult: eff.counterMult,
        });
      });
    });
  }
  return out;
}
window.getFighterEquipEffects = getFighterEquipEffects;

/** 弱点ダメージ倍率 (星4頭=1.15 / 星5頭=1.70)。弱点に当たったときだけ掛ける */
function getEquipWeaknessDamageMult(fighter: Fighter | null | undefined): number {
  let mult = 1;
  getFighterEquipEffects(fighter).forEach(eff => {
    if (eff.weaknessMult && eff.weaknessMult > mult) mult = eff.weaknessMult;
  });
  return mult;
}
window.getEquipWeaknessDamageMult = getEquipWeaknessDamageMult;

/** 状態異常無効+反撃 (星5) を持つ装備。無ければ null */
function getEquipStatusGuardItem(fighter: Fighter | null | undefined): EquipItemLike | null {
  const found = getFighterEquipEffects(fighter).find(eff => eff.effectId === 'statusGuardCounter');
  return found ? found.item : null;
}
window.getEquipStatusGuardItem = getEquipStatusGuardItem;

/** 状態異常をはね返したときのログ (呼び出し側が付与を止めたうえで出す) */
function equipStatusGuardLog(fighter: Fighter): void {
  const item = getEquipStatusGuardItem(fighter);
  if (item) equipEffectLog(fighter, item.name, '状態異常を はね返した！');
}
window.equipStatusGuardLog = equipStatusGuardLog;

/** 2026/12/16 追加(判断待ち対応): 状態異常無効装備の判定を1か所に寄せる。
 *  true なら付与側は付与を止め、はね返しログを出す。おこり(攻撃力上昇)と
 *  強化打ち消しは、終盤ボスのデバフ無効と同じ線引きで対象外。 */
function isEquipStatusGuarded(fighter: Fighter | null | undefined): boolean {
  return !!getEquipStatusGuardItem(fighter);
}
window.isEquipStatusGuarded = isEquipStatusGuarded;
function noteEquipStatusGuard(fighter: Fighter): boolean {
  if (!isEquipStatusGuarded(fighter)) return false;
  equipStatusGuardLog(fighter);
  return true;
}
window.noteEquipStatusGuard = noteEquipStatusGuard;

/** 装備効果のログ表示名 (装備名 + 効果)。log が無い環境 (検証) では何もしない */
function equipEffectLog(fighter: Fighter, itemName: string, text: string): void {
  if (typeof log !== 'function') return;
  const name = (typeof escapeHtml === 'function') ? escapeHtml(fighter.name) : fighter.name;
  log(`<span style="color:var(--gold); font-weight:bold;">✦ ${name}の ${itemName}！</span> ${text}`);
}

/**
 * 戦闘開始時の装備効果 (栄養素+1・攻撃/すばやさバフ) を適用する。
 * actuallyStartBattle (battle-ui.ts) のステータスリセット直後に呼ばれる。
 * バフは既存のバフ欄へ「強い方を残す」形で書き、戦闘ログと技ログに残す。
 * 栄養素はパーティ共有の胃袋に入るため、戦闘ごとに1回だけ増やす。
 * 胃袋が満杯 (3つ) のときは、計画した組み合わせを押し出さないよう増やさない。
 * 対戦 (PvP) は別エンジンのため、この関数は呼ばれない (効果は持ち込まれない)。
 */
function applyBattleStartEquipEffects(): void {
  const fighters: Fighter[] = (typeof getAllFighters === 'function') ? getAllFighters() : [];
  let nutrientDone = false;
  // 2026/12/09 追加(星5は最強格): 復活効果の使用済みフラグは戦闘ごとにリセットする
  fighters.forEach(fighter => { if (fighter) (fighter as any)._equipReviveUsed = false; });
  fighters.forEach(fighter => {
    if (!fighter || fighter.hp <= 0) return;
    getFighterEquipEffects(fighter).forEach(eff => {
      const item = eff.item;
      if (eff.effectId === 'startAtkBuff' && eff.buffMult) {
        const before = fighter.atkBuffMult || 1;
        fighter.atkBuffMult = Math.max(before, eff.buffMult);
        fighter.atkBuffTurns = Math.max(fighter.atkBuffTurns || 0, eff.buffTurns || 2);
        if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') {
          window.skillLogBuffApplied(fighter.name, item.name, 'atk', before, fighter.atkBuffMult, fighter.atkBuffTurns);
        }
        equipEffectLog(fighter, item.name, 'こうげきりょくが 上がった！');
      } else if (eff.effectId === 'startSpdBuff' && eff.buffMult) {
        const before = fighter.spdBuffMult || 1;
        fighter.spdBuffMult = Math.max(before, eff.buffMult);
        fighter.spdBuffTurns = Math.max(fighter.spdBuffTurns || 0, eff.buffTurns || 3);
        if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') {
          window.skillLogBuffApplied(fighter.name, item.name, 'spd', before, fighter.spdBuffMult, fighter.spdBuffTurns);
        }
        equipEffectLog(fighter, item.name, 'すばやくなった！');
      } else if (eff.effectId === 'partyStartBuff' && eff.buffMult) {
        // 星5固有: みかた全員のこうげき力を上げる (強い方を残す)
        fighters.filter(f => f && f.hp > 0).forEach(f => {
          const before = f.atkBuffMult || 1;
          f.atkBuffMult = Math.max(before, eff.buffMult!);
          f.atkBuffTurns = Math.max(f.atkBuffTurns || 0, eff.buffTurns || 3);
          if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') {
            window.skillLogBuffApplied(f.name, item.name, 'atk', before, f.atkBuffMult, f.atkBuffTurns);
          }
        });
        equipEffectLog(fighter, item.name, 'みかた全員の こうげきりょくが 上がった！');
      } else if (eff.effectId === 'nutrientBoost' && !nutrientDone) {
        nutrientDone = true;
        const ids = ['protein', 'carb', 'fat', 'vitamin', 'mineral'];
        const names: Record<string, string> = {
          protein: 'たんぱく質', carb: '炭水化物', fat: '脂質', vitamin: 'ビタミン', mineral: 'ミネラル',
        };
        const want = Math.max(1, eff.nutrientCount || 1);
        const added: string[] = [];
        for (let i = 0; i < want; i++) {
          const buffer: string[] = (typeof window !== 'undefined' && typeof window.getNutritionBuffer === 'function')
            ? window.getNutritionBuffer() : [];
          if (buffer.length >= 3) break;
          const picked = ids[Math.floor(Math.random() * ids.length)]!;
          if (typeof addNutrient === 'function') addNutrient(picked as Nutrient);
          added.push(names[picked] || picked);
        }
        if (added.length === 0) {
          equipEffectLog(fighter, item.name, '胃袋の栄養が いっぱいで 増えなかった。');
          return;
        }
        equipEffectLog(fighter, item.name, `胃袋に ${added.join('と')}が 増えた！`);
        if (typeof window !== 'undefined' && typeof window.updateNutritionBattleUI === 'function') window.updateNutritionBattleUI();
      }
    });
  });
}
window.applyBattleStartEquipEffects = applyBattleStartEquipEffects;

/**
 * ラウンド終了時の装備効果 (継続回復) を適用する。
 * finishRoundBookkeeping (battle-ui.ts) の継続ダメージ処理の隣で呼ばれる。
 * 回復量は最大HPの割合で、実際に回復したときだけログを出す。
 */
function applyEquipRegenTick(): void {
  const fighters: Fighter[] = (typeof getAllFighters === 'function') ? getAllFighters() : [];
  let healedAny = false;
  fighters.forEach(fighter => {
    if (!fighter || fighter.hp <= 0) return;
    if ((fighter as any).rotting) return; // 腐敗(仮死状態)の間は回復もしない
    // 2026/12/09 変更(装備レア度の段階分け): 効果つき装備と星4・星5固有効果の
    // 回復を合算する (重ね掛けの上限: HP15% / MP8。倒れた味方は回復しない)
    // 2026/12/14 変更(星5異次元強化): 星5の回復引き上げ (通常15%・のこりび20%)
    // に合わせ、合算上限を HP25% / MP12 へ上げた (単品の表示値がそのまま効く)。
    let regenPct = 0;
    let mpRegen = 0;
    let regenItem: EquipItemLike | null = null;
    let mpItem: EquipItemLike | null = null;
    getFighterEquipEffects(fighter).forEach(eff => {
      if (eff.regenPct && eff.regenPct > 0) { regenPct += eff.regenPct; regenItem = eff.item; }
      if (eff.mpRegen && eff.mpRegen > 0) { mpRegen += eff.mpRegen; mpItem = eff.item; }
    });
    regenPct = Math.min(0.25, regenPct);
    mpRegen = Math.min(12, mpRegen);
    const regenItemNow = regenItem as EquipItemLike | null;
    const mpItemNow = mpItem as EquipItemLike | null;
    if (regenPct > 0 && regenItemNow && fighter.hp < fighter.maxHp) {
      const amount = Math.max(1, Math.round(fighter.maxHp * regenPct));
      const before = fighter.hp;
      fighter.hp = Math.min(fighter.maxHp, fighter.hp + amount);
      if (fighter.hp > before) {
        healedAny = true;
        equipEffectLog(fighter, regenItemNow.name, `HPが ${fighter.hp - before} 回復した！`);
        const mesh = (typeof findModelFor === 'function') ? findModelFor(fighter) : null;
        if (mesh && typeof window !== 'undefined' && typeof window.spawnHealEffect === 'function') {
          window.spawnHealEffect(mesh, { color: 0x5be0ff });
        }
      }
    }
    if (mpRegen > 0 && mpItemNow && typeof fighter.mp === 'number' && typeof fighter.maxMp === 'number' && fighter.mp < fighter.maxMp) {
      const beforeMp = fighter.mp;
      fighter.mp = Math.min(fighter.maxMp, fighter.mp + mpRegen);
      if (fighter.mp > beforeMp) {
        healedAny = true;
        equipEffectLog(fighter, mpItemNow.name, `MPが ${fighter.mp - beforeMp} 回復した！`);
      }
    }
  });
  if (healedAny && typeof window !== 'undefined' && typeof window.updateAllyHpList === 'function') window.updateAllyHpList();
}
window.applyEquipRegenTick = applyEquipRegenTick;

/**
 * 攻撃が当たったときの装備効果 (確率で敵のこうげき力を下げる) を判定する。
 * 通常攻撃 (executeSingleAttackCore) と攻撃とくぎ (executeSkillAttackCore) の
 * 着弾後に呼ばれる。倒れた敵には付けない。既存のデバフより弱い場合は上書きしない。
 */
function maybeApplyEquipDebuffOnHit(fighter: Fighter | null | undefined, enemy: BattleEnemy | null | undefined): void {
  if (!fighter || !enemy || enemy.hp <= 0) return;
  getFighterEquipEffects(fighter).forEach(eff => {
    if (eff.effectId !== 'atkDownOnHit' || !eff.debuffMult) return;
    // 2026/12/13 追加(終盤ボスのデバフ無効): 装備の攻撃時デバフも効かない
    if (typeof (window as any).isDebuffImmuneTarget === 'function' && (window as any).isDebuffImmuneTarget(enemy)) return;
    if (Math.random() >= (eff.debuffChance || 0)) return;
    const before = enemy.atkDebuffMult || 1;
    if (eff.debuffMult >= before) return; // 既により強いデバフが付いている
    enemy.atkDebuffMult = eff.debuffMult;
    enemy.atkDebuffTurns = Math.max(enemy.atkDebuffTurns || 0, eff.debuffTurns || 3);
    if (typeof window !== 'undefined' && typeof window.skillLogBuffApplied === 'function') {
      window.skillLogBuffApplied(enemy.type ? enemy.type.name : 'てき', eff.item.name, 'atkDown', before, eff.debuffMult, enemy.atkDebuffTurns);
    }
    equipEffectLog(fighter, eff.item.name, `<b>${(typeof escapeHtml === 'function' && enemy.type) ? escapeHtml(enemy.type.name) : (enemy.type ? enemy.type.name : 'てき')}</b> の こうげきりょくが さがった！`);
    if (typeof window !== 'undefined' && typeof window.updateHpBar === 'function') window.updateHpBar();
  });
}
window.maybeApplyEquipDebuffOnHit = maybeApplyEquipDebuffOnHit;

/**
 * 2026/12/09 追加(星5は最強格): 反撃 (状態異常無効+反撃の星5装備)。
 * 敵の攻撃でダメージを受けた直後に呼ばれ、定義の確率 (星5は40%) で
 * 攻撃してきた敵へ自分のこうげき力ぶん (100%) のダメージを返す。
 * 倒れた味方・倒れた敵には出ない。
 */
function maybeEquipCounterAttack(target: Fighter | null | undefined, attacker: BattleEnemy | null | undefined): void {
  if (!target || !attacker || target.hp <= 0 || attacker.hp <= 0) return;
  const eff = getFighterEquipEffects(target).find(e => e.effectId === 'statusGuardCounter');
  if (!eff) return;
  if (Math.random() >= (eff.counterChance || 0)) return;
  let dmg = Math.max(1, Math.round((target.atk || 1) * (eff.counterMult || 0.5)));
  if ((target.atkBuffTurns || 0) > 0) dmg = Math.round(dmg * (target.atkBuffMult ?? 1));
  if ((target.atkDebuffTurns || 0) > 0) dmg = Math.round(dmg * (target.atkDebuffMult ?? 1));
  if ((attacker.defBuffTurns || 0) > 0) dmg = Math.max(1, Math.round(dmg * (attacker.defBuffMult ?? 1)));
  attacker.hp = Math.max(0, attacker.hp - dmg);
  equipEffectLog(target, eff.item.name, `反撃！ <b>${(typeof escapeHtml === 'function' && attacker.type) ? escapeHtml(attacker.type.name) : (attacker.type ? attacker.type.name : 'てき')}</b> に ${dmg} のダメージ！`);
  const mesh = (typeof window !== 'undefined' && typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(attacker) : (attacker as any).mesh;
  // 2026/12/11 追加: 反撃した瞬間が分かる短い動き(受け止めて返す)
  if (typeof window !== 'undefined' && typeof (window as any).playCounterMotion === 'function' && typeof findModelFor === 'function') {
    (window as any).playCounterMotion(findModelFor(target), mesh, { coverCounter: false }); // 装備反撃は従来の専用モーション
  }
  // 数字は反撃が当たって見える瞬間に出す(とどめは即時・保持表示)
  if (typeof window !== 'undefined' && typeof (window as any).showCounterDamagePopup === 'function') {
    (window as any).showCounterDamagePopup(dmg, 'enemy', mesh, attacker.hp <= 0);
  } else if (typeof window !== 'undefined' && typeof window.showDamagePopup === 'function') {
    window.showDamagePopup(dmg, false, false, 'enemy', false, mesh, false, '', '', attacker.hp <= 0);
  }
  if (typeof window !== 'undefined' && typeof window.updateHpBar === 'function') window.updateHpBar();
  if (attacker.hp <= 0 && typeof window !== 'undefined' && typeof (window as any).handleEnemyDefeated === 'function') {
    (window as any).handleEnemyDefeated(attacker);
  }
}
window.maybeEquipCounterAttack = maybeEquipCounterAttack;

/**
 * 2026/12/16 変更(ユーザー最新指示): 反撃できるかばう(かばう+反撃の構え)は、
 * 敵が攻撃してくるごとに反撃する。ただし1回の攻撃行動につき1回までで、
 * 多段ヒット・全体集約・追撃込みの同じ行動では重ねない。反撃自体は
 * 反撃判定を通らないため、反撃が反撃を呼ぶこともない。
 * かばう無しの反撃の構え(挑発+反撃・装備反撃・ゴーレム第2形態)は
 * 従来どおり1ラウンド1回まで(頻度以外は不変)。
 * 攻撃行動の番号は、同じ行動の中で複数回判定が走る経路(アリーナの
 * 多段ヒット、ボス必殺+追撃、通常攻撃+王冠追撃など)が
 * beginCoverCounterAction() で1つ作って渡す。渡されない経路は
 * 判定1回=攻撃行動1回として扱う。
 */
let coverCounterActionSeq = 0;
function beginCoverCounterAction(): number {
  coverCounterActionSeq += 1;
  return coverCounterActionSeq;
}
window.beginCoverCounterAction = beginCoverCounterAction;

/** かばう反撃をこの攻撃行動で出してよいか。出す場合は行動番号を控える。 */
function claimCoverCounter(entity: any, actionId?: number): boolean {
  if (!entity || (entity.coverTurns || 0) <= 0) return false;
  const id = (typeof actionId === 'number' && actionId > 0) ? actionId : beginCoverCounterAction();
  if (entity.coverCounterActionId === id) return false;
  entity.coverCounterActionId = id;
  return true;
}
window.claimCoverCounter = claimCoverCounter;

/**
 * 2026/12/11 追加(キャラ強さ調整): 反撃の構え (パイナップル鎧武者・カニ衛兵隊長・壱)。
 * 構え中 (counterStanceTurns>0) に直接攻撃を受けて生き残ったら、攻撃してきた敵へ
 * 自分のこうげき力×counterMult (既定0.7) のダメージを返す。
 * かばう中は攻撃行動ごとに1回、かばう無しは1ラウンドに1回まで。
 * 継続ダメージ・こんらん攻撃・反撃同士では発動しない (呼び出し側が直接攻撃の
 * 着弾後にだけ呼ぶ)。倒れた味方・倒れた敵には出ない。ぼうぎょ中でも発動する。
 * ダメージには自分の攻撃バフ・攻撃デバフと敵の防御バフを反映する (装備反撃と同方式)。
 */
function maybeCounterStanceAttack(target: Fighter | null | undefined, attacker: BattleEnemy | null | undefined, actionId?: number): void {
  if (!target || !attacker || target.hp <= 0 || attacker.hp <= 0) return;
  if ((target.counterStanceTurns || 0) <= 0) return;
  const coverCounter = (target.coverTurns || 0) > 0;
  if (coverCounter) {
    if (!claimCoverCounter(target, actionId)) return;
  } else if (target.counterUsedThisRound) return;
  target.counterUsedThisRound = true;
  let dmg = Math.max(1, Math.round((target.atk || 1) * (target.counterMult ?? 0.7)));
  if ((target.atkBuffTurns || 0) > 0) dmg = Math.round(dmg * (target.atkBuffMult ?? 1));
  if ((target.atkDebuffTurns || 0) > 0) dmg = Math.round(dmg * (target.atkDebuffMult ?? 1));
  if ((target.angerTurns || 0) > 0) dmg = Math.round(dmg * (target.angerAtkMult ?? 1.3));
  if ((attacker.defBuffTurns || 0) > 0) dmg = Math.max(1, Math.round(dmg * (attacker.defBuffMult ?? 1)));
  attacker.hp = Math.max(0, attacker.hp - dmg);
  const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s: string) => s;
  const enemyName = attacker.type ? attacker.type.name : 'てき';
  log(`<span style="color:var(--gold); font-weight:bold;">${esc(target.name)}の 反撃！ <b>${esc(enemyName)}</b> に ${dmg} のダメージ！</span>`);
  if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') {
    window.skillLogRecordHit(target.name, enemyName, dmg, { skill: '反撃の構え' });
  }
  const mesh = (typeof window !== 'undefined' && typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(attacker) : (attacker as any).mesh;
  // 2026/12/11 追加: 反撃した瞬間が分かる短い動き(受け止めて返す)
  if (typeof window !== 'undefined' && typeof (window as any).playCounterMotion === 'function' && typeof findModelFor === 'function') {
    (window as any).playCounterMotion(findModelFor(target), mesh, { coverCounter });
  }
  // 数字は反撃が当たって見える瞬間に出す。とどめは即時・保持表示
  // (2026/12/11 修正(夜間点検)の約束を守る)
  if (typeof window !== 'undefined' && typeof (window as any).showCounterDamagePopup === 'function') {
    (window as any).showCounterDamagePopup(dmg, 'enemy', mesh, attacker.hp <= 0);
  } else if (typeof window !== 'undefined' && typeof window.showDamagePopup === 'function') {
    window.showDamagePopup(dmg, false, false, 'enemy', false, mesh, false, '', '', attacker.hp <= 0);
  }
  if (typeof window !== 'undefined' && typeof window.updateHpBar === 'function') window.updateHpBar();
  if (attacker.hp <= 0 && typeof window !== 'undefined' && typeof (window as any).handleEnemyDefeated === 'function') {
    (window as any).handleEnemyDefeated(attacker);
  }
}
window.maybeCounterStanceAttack = maybeCounterStanceAttack;

/**
 * 2026/12/11 追加(キャラ強さ調整): アリーナ敵の反撃の構え。
 * 味方の直接攻撃を受けて生き残った敵が、攻撃×counterMult で反撃する
 * (かばう中は攻撃行動ごとに1回、かばう無しは1ラウンド1回まで)。
 * ダメージには敵の攻撃バフ・攻撃デバフ・おこりと
 * 味方の防御バフを反映する (味方側の反撃の構えと同方式)。
 */
function maybeEnemyCounterStanceAttack(enemy: BattleEnemy | null | undefined, fighter: Fighter | null | undefined, actionId?: number): void {
  if (!enemy || !fighter || enemy.hp <= 0 || fighter.hp <= 0) return;
  // 2026/12/13 追加: ロックゴーレムは第2形態(岩盤の構え)から反撃を始める
  // (1ラウンド1回、攻撃×0.7)。第1形態は反撃なし。第2形態は防御も上がる。
  const golemCounter = !!(enemy.type && enemy.type.name === 'ロックゴーレム' && (enemy as any).isPhase2);
  if (!golemCounter && ((enemy as any).counterStanceTurns || 0) <= 0) return;
  const coverCounter = ((enemy as any).coverTurns || 0) > 0
    && ((enemy as any).counterStanceTurns || 0) > 0;
  if (coverCounter) {
    if (!claimCoverCounter(enemy, actionId)) return;
  } else if ((enemy as any).counterUsedThisRound) return;
  (enemy as any).counterUsedThisRound = true;
  let dmg = Math.max(1, Math.round(((enemy.type && enemy.type.atk) || 1) * ((enemy as any).counterMult ?? 0.7)));
  if ((enemy.atkBuffTurns || 0) > 0) dmg = Math.round(dmg * (enemy.atkBuffMult ?? 1));
  if ((enemy.atkDebuffTurns || 0) > 0) dmg = Math.round(dmg * (enemy.atkDebuffMult ?? 1));
  if ((enemy.angerTurns || 0) > 0) dmg = Math.round(dmg * (enemy.angerAtkMult ?? 1.3));
  if ((fighter.defBuffTurns || 0) > 0) dmg = Math.max(1, Math.round(dmg * (fighter.defBuffMult ?? 1)));
  fighter.hp = Math.max(0, fighter.hp - dmg);
  const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s: string) => s;
  const enemyName = enemy.type ? enemy.type.name : 'てき';
  log(`<span style="color:var(--gold); font-weight:bold;">${esc(enemyName)}の 反撃！ <b>${esc(fighter.name)}</b> に ${dmg} のダメージ！</span>`);
  if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') {
    window.skillLogRecordHit(enemyName, fighter.name, dmg, { skill: '反撃の構え' });
  }
  const mesh = (typeof findModelFor === 'function') ? findModelFor(fighter) : null;
  // 2026/12/11 追加: 反撃した瞬間が分かる短い動き(受け止めて返す)
  if (typeof window !== 'undefined' && typeof (window as any).playCounterMotion === 'function') {
    const counterMesh = (typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(enemy) : (enemy as any).mesh;
    if (counterMesh) (window as any).playCounterMotion(counterMesh, mesh, { coverCounter });
  }
  // 数字は反撃が当たって見える瞬間に出す。とどめは即時・保持表示
  // (2026/12/11 修正(夜間点検)の約束を守る)
  if (typeof window !== 'undefined' && typeof (window as any).showCounterDamagePopup === 'function') {
    (window as any).showCounterDamagePopup(dmg, 'ally', mesh, fighter.hp <= 0);
  } else if (typeof window !== 'undefined' && typeof window.showDamagePopup === 'function') {
    window.showDamagePopup(dmg, false, false, 'ally', false, mesh, false, '', '', fighter.hp <= 0);
  }
  if (typeof window !== 'undefined' && typeof window.updateAllyHpList === 'function') window.updateAllyHpList();
  if (fighter.hp <= 0) {
    log(`${esc(fighter.name)} は たおれた！`);
    if (typeof window !== 'undefined' && typeof window.triggerFaintEffect === 'function') window.triggerFaintEffect(mesh);
  }
}
window.maybeEnemyCounterStanceAttack = maybeEnemyCounterStanceAttack;

/**
 * 2026/12/11 追加(キャラ強さ調整): アリーナ敵のかばう(全員型)。
 * 挑発中の敵がいないときだけ、味方の単体直接攻撃の対象をかばう側の敵へ寄せる。
 * 通常の敵はかばう状態を持たないため、通常戦闘では何も起きない。
 */
function resolveEnemyCoverTarget(e: BattleEnemy | null | undefined, opts?: { deferVisual?: boolean }): { target: BattleEnemy | null; covered: boolean; coverer?: BattleEnemy; coveredFrom?: BattleEnemy } {
  if (!e || e.hp <= 0) return { target: e ?? null, covered: false };
  const bs = (typeof window !== 'undefined') ? (window as any).battleState : null;
  const enemies: BattleEnemy[] = (bs && Array.isArray(bs.enemies)) ? bs.enemies : [];
  const living = enemies.filter((x: BattleEnemy) => x.hp > 0 && (x as any).alive !== false);
  if (living.some((x: BattleEnemy) => ((x as any).tauntTurns || 0) > 0)) return { target: e, covered: false };
  const coverer = living.find((x: BattleEnemy) => x !== e && ((x as any).coverTurns || 0) > 0);
  if (!coverer) return { target: e, covered: false };
  const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s: string) => s;
  log(`<span style="color:var(--blue); font-weight:bold;">${esc(coverer.type.name)} が ${esc(e.type.name)} を かばった！</span>`);
  if (!opts?.deferVisual) {
    const coverMesh = (typeof (window as any).enemyMeshFor === 'function') ? (window as any).enemyMeshFor(coverer) : coverer.mesh;
    if (coverMesh && typeof (window as any).flashStanceShield === 'function') (window as any).flashStanceShield(coverMesh);
    const coveredMesh = (typeof (window as any).enemyMeshFor === 'function') ? (window as any).enemyMeshFor(e) : e.mesh;
    if (coverMesh && typeof (window as any).playCoverStepMotion === 'function') (window as any).playCoverStepMotion(coverMesh, coveredMesh);
  }
  return { target: coverer, covered: true, coverer, coveredFrom: e };
}
window.resolveEnemyCoverTarget = resolveEnemyCoverTarget;

/**
 * 2026/12/10 追加(ユーザー提案): うに大王の「とげの反撃」。
 * 攻撃を受けて生き残ったとき、攻撃してきた相手にその相手の最大HPの2%の
 * ダメージを与える。割合ダメージなので属性相性・防御・バフは乗らない。
 * 発動するのは直接の攻撃(通常攻撃・とくぎ・必殺技・総攻撃・連携攻撃・
 * 魔法のフォーク・追撃)が当たったときだけで、どく等の継続ダメージ・
 * こんらん攻撃・反撃(装備反撃・とげ同士)では発動しない(連鎖防止)。
 * 倒れる一撃を受けたときは発動しない(生き残ったときだけ)。
 * 敵のうに大王・仲間のうに大王(進化形「深海のうに大王」を含む)の両方に付く。
 */
const URCHIN_THORN_PCT = 0.02;
const URCHIN_THORN_DESC = 'とくせい「とげの反撃」：こうげきを うけると、こうげきした相手に 相手の最大HPの2%のダメージを あたえる（部屋コード対戦では効かない）';

function urchinThornDamage(maxHp: number | null | undefined): number {
  return Math.max(1, Math.round((maxHp || 1) * URCHIN_THORN_PCT));
}

function fighterHasUrchinThorns(fighter: Fighter | null | undefined): boolean {
  return !!(fighter && fighter.typeRef && (fighter.typeRef as any).thornCounter);
}

function enemyHasUrchinThorns(enemy: BattleEnemy | null | undefined): boolean {
  return !!(enemy && enemy.type && (enemy.type as any).thornCounter);
}

/** 敵のうに大王が味方の攻撃を受けた直後に呼ぶ。攻撃した味方へとげのダメージを返す。 */
function maybeUrchinThornCounterOnEnemyHit(enemy: BattleEnemy | null | undefined, fighter: Fighter | null | undefined): void {
  if (!enemy || !fighter || enemy.hp <= 0 || fighter.hp <= 0) return;
  if (!enemyHasUrchinThorns(enemy)) return;
  const dmg = urchinThornDamage(fighter.maxHp);
  fighter.hp = Math.max(0, fighter.hp - dmg);
  const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s: string) => s;
  log(`<span style="color:var(--dark);">${esc(enemy.type.name)}の とげが 刺さった！ ${esc(fighter.name)}に ${dmg} のダメージ！</span>`);
  if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') {
    window.skillLogRecordHit(enemy.type.name, fighter.name, dmg, { skill: 'とげの反撃' });
  }
  const mesh = (typeof findModelFor === 'function') ? findModelFor(fighter) : null;
  if (typeof window !== 'undefined' && typeof window.showDamagePopup === 'function') {
    window.showDamagePopup(dmg, false, false, 'ally', false, mesh, false, '', '', fighter.hp <= 0);
  }
  if (typeof window !== 'undefined' && typeof window.updateAllyHpList === 'function') window.updateAllyHpList();
  if (fighter.hp <= 0) {
    log(`${esc(fighter.name)} は たおれた！`);
    if (typeof window !== 'undefined' && typeof window.triggerFaintEffect === 'function') window.triggerFaintEffect(mesh);
  }
}
window.maybeUrchinThornCounterOnEnemyHit = maybeUrchinThornCounterOnEnemyHit;

/** 味方のうに大王が敵の攻撃を受けた直後に呼ぶ。攻撃した敵へとげのダメージを返す。 */
function maybeUrchinThornCounterOnAllyHit(fighter: Fighter | null | undefined, enemy: BattleEnemy | null | undefined): void {
  if (!fighter || !enemy || fighter.hp <= 0 || enemy.hp <= 0) return;
  if (!fighterHasUrchinThorns(fighter)) return;
  const dmg = urchinThornDamage(enemy.maxHp);
  enemy.hp = Math.max(0, enemy.hp - dmg);
  const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s: string) => s;
  const enemyName = enemy.type ? enemy.type.name : 'てき';
  log(`<span style="color:var(--dark);">${esc(fighter.name)}の とげが 刺さった！ ${esc(enemyName)}に ${dmg} のダメージ！</span>`);
  if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') {
    window.skillLogRecordHit(fighter.name, enemyName, dmg, { skill: 'とげの反撃' });
  }
  const mesh = (typeof window !== 'undefined' && typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(enemy) : (enemy as any).mesh;
  if (typeof window !== 'undefined' && typeof window.showDamagePopup === 'function') {
    window.showDamagePopup(dmg, false, false, 'enemy', false, mesh, false, '', '', enemy.hp <= 0);
  }
  if (typeof window !== 'undefined' && typeof window.updateHpBar === 'function') window.updateHpBar();
  if (enemy.hp <= 0 && typeof window !== 'undefined' && typeof (window as any).handleEnemyDefeated === 'function') {
    (window as any).handleEnemyDefeated(enemy);
  }
}
window.maybeUrchinThornCounterOnAllyHit = maybeUrchinThornCounterOnAllyHit;
window.URCHIN_THORN_DESC = URCHIN_THORN_DESC;

/**
 * 2026/12/11 追加(ユーザー決定): 爆発系の技の自傷ダメージ。
 * 使用者の最大HPの割合 (config.ts の EXPLOSION_SELF_DAMAGE_PCT) を、
 * 技の使用1回につき1回だけ受ける。自傷では倒れずHP1で残る。
 * 自傷は反撃の発動経路 (装備反撃・とげの反撃) を通らないため、
 * 自傷に対して反撃は発動しない。割合ダメージのため防御・バフは乗らない。
 */
/** 爆発系のとくぎを使った味方へ自傷を適用する (通常戦闘・アリーナ)。 */
function applyExplosionSelfDamageToFighter(fighter: Fighter | null | undefined, skill: SkillDef | null | undefined): void {
  if (!fighter || !skill || fighter.hp <= 0) return;
  const pct = (typeof skill.selfDamagePct === 'number') ? skill.selfDamagePct : 0;
  if (pct <= 0) return;
  const dmg = (typeof window !== 'undefined' && typeof window.explosionSelfDamageAmount === 'function')
    ? window.explosionSelfDamageAmount(fighter.hp, fighter.maxHp, pct) : 0;
  if (dmg <= 0) return;
  fighter.hp = Math.max(1, fighter.hp - dmg);
  const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s: string) => s;
  log(`<span style="color:var(--dark);">${esc(fighter.name)} は ばくはつの はんどうで ${dmg} のダメージを うけた！</span>`);
  if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') {
    window.skillLogRecordHit(fighter.name, fighter.name, dmg, { skill: 'ばくはつの反動' });
  }
  const mesh = (typeof findModelFor === 'function') ? findModelFor(fighter) : null;
  if (typeof window !== 'undefined' && typeof window.showDamagePopup === 'function') {
    window.showDamagePopup(dmg, false, false, 'ally', false, mesh);
  }
  if (typeof window !== 'undefined' && typeof window.updateAllyHpList === 'function') window.updateAllyHpList();
}
window.applyExplosionSelfDamageToFighter = applyExplosionSelfDamageToFighter;

/** 爆発系の攻撃をした敵へ自傷を適用する (通常戦闘・アリーナ)。敵も自傷では倒れない。 */
function applyExplosionSelfDamageToEnemy(enemy: BattleEnemy | null | undefined, pct: number): void {
  if (!enemy || enemy.hp <= 0 || pct <= 0) return;
  const dmg = (typeof window !== 'undefined' && typeof window.explosionSelfDamageAmount === 'function')
    ? window.explosionSelfDamageAmount(enemy.hp, enemy.maxHp, pct) : 0;
  if (dmg <= 0) return;
  enemy.hp = Math.max(1, enemy.hp - dmg);
  const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s: string) => s;
  const enemyName = enemy.type ? enemy.type.name : 'てき';
  log(`<span style="color:var(--dark);">${esc(enemyName)} は ばくはつの はんどうで ${dmg} のダメージを うけた！</span>`);
  if (typeof window !== 'undefined' && typeof window.skillLogRecordHit === 'function') {
    window.skillLogRecordHit(enemyName, enemyName, dmg, { skill: 'ばくはつの反動' });
  }
  const mesh = (typeof window !== 'undefined' && typeof window.enemyMeshFor === 'function') ? window.enemyMeshFor(enemy) : (enemy as any).mesh;
  if (typeof window !== 'undefined' && typeof window.showDamagePopup === 'function') {
    window.showDamagePopup(dmg, false, false, 'enemy', false, mesh);
  }
  if (typeof window !== 'undefined' && typeof window.updateHpBar === 'function') window.updateHpBar();
}
window.applyExplosionSelfDamageToEnemy = applyExplosionSelfDamageToEnemy;

/**
 * 2026/12/09 追加(星5は最強格): 復活効果 (再生のマント)。
 * ラウンド終了処理の全滅判定の前に呼ばれ、倒れた味方を戦闘中1回だけ
 * 最大HPの30%で復活させる。復活した人数を返す。
 */
function applyEquipReviveOnce(): number {
  const fighters: Fighter[] = (typeof getAllFighters === 'function') ? getAllFighters() : [];
  let revived = 0;
  fighters.forEach(fighter => {
    if (!fighter || fighter.hp > 0) return;
    if ((fighter as any)._equipReviveUsed) return;
    const eff = getFighterEquipEffects(fighter).find(e => e.effectId === 'reviveOnce');
    if (!eff) return;
    (fighter as any)._equipReviveUsed = true;
    fighter.chargingSkill = null; fighter.chargeTargetRef = null; // ためは復活で戻らない
    fighter.hp = Math.max(1, Math.round(fighter.maxHp * (eff.revivePct || 0.3)));
    revived++;
    equipEffectLog(fighter, eff.item.name, `${(typeof escapeHtml === 'function') ? escapeHtml(fighter.name) : fighter.name} は ふっかつした！`);
    const mesh = (typeof findModelFor === 'function') ? findModelFor(fighter) : null;
    if (mesh && typeof window !== 'undefined') {
      if (typeof window.triggerReviveVisual === 'function') window.triggerReviveVisual(mesh);
      if (typeof window.triggerSupportTargetReaction === 'function') window.triggerSupportTargetReaction(mesh, 'revive');
      if (typeof window.spawnHealEffect === 'function') window.spawnHealEffect(mesh, { color: 0x5be0ff });
    }
  });
  if (revived > 0 && typeof window !== 'undefined' && typeof window.updateAllyHpList === 'function') window.updateAllyHpList();
  return revived;
}
window.applyEquipReviveOnce = applyEquipReviveOnce;

/**
 * 2026/12/09 追加(星5は破格): 星4以上の装備のステータス補正を現在の表で
 * 再計算する。星5の性能引き上げと効果品の statRarity 変更を、所持済みの
 * 装備にも反映するため。装備中の個体は差分だけ最大HP・こうげき力を調整し、
 * 生存中なら増えたぶんHPも足す (装備し直したときと同じ扱い)。
 * 星3以下は従来どおり所持時の数値を保持する。読み込み時に1回だけ呼ぶ。
 */
function refreshHighRarityEquipStats(): void {
  if (typeof playerEquipInventory === 'undefined' || !Array.isArray(playerEquipInventory)) return;
  if (typeof getEquipStat !== 'function') return;
  const ownerByItemId = new Map<number, Fighter>();
  const fighters: Fighter[] = ([typeof TRAINER !== 'undefined' ? TRAINER : null] as (Fighter | null)[])
    .concat(typeof party !== 'undefined' ? party : [], typeof box !== 'undefined' ? box : [])
    .filter((f): f is Fighter => !!f);
  fighters.forEach(fighter => {
    if (!fighter.equips) return;
    (['頭', '服', '足'] as EquipPartKey[]).forEach(part => {
      const item = fighter.equips![part];
      if (item && typeof item.id === 'number') ownerByItemId.set(item.id, fighter);
    });
  });
  playerEquipInventory.forEach(item => {
    if (!item || (item.rarity || 0) < 4) return;
    const statRarity = item.effectEquipKey
      ? ((typeof getEffectEquipDef === 'function' && getEffectEquipDef(item.effectEquipKey)) ? getEffectEquipDef(item.effectEquipKey)!.statRarity : item.rarity)
      : item.rarity;
    const bonus = getEquipStat(item.part, statRarity as Rarity);
    const dHp = bonus.hp - (item.hpBonus || 0);
    const dAtk = bonus.atk - (item.atkBonus || 0);
    if (dHp === 0 && dAtk === 0) return;
    item.hpBonus = bonus.hp;
    item.atkBonus = bonus.atk;
    const owner = (typeof item.id === 'number') ? ownerByItemId.get(item.id) : undefined;
    if (owner) {
      owner.maxHp = Math.max(1, owner.maxHp + dHp);
      owner.atk = Math.max(1, owner.atk + dAtk);
      if (owner.hp > 0) owner.hp = Math.min(owner.maxHp, owner.hp + Math.max(0, dHp));
      else owner.hp = Math.min(owner.maxHp, owner.hp);
    }
  });
}
window.refreshHighRarityEquipStats = refreshHighRarityEquipStats;

/** 専用装備を付ける。種族が合わない・既に他の個体が付けているアイテムは不可。
 *  既に付けているものがあれば先に外す (付け替え)。ステータス補正は無いので数値は触らない。 */
function equipSignatureItem(fighter: Fighter, item: SignatureEquipItem | null | undefined): boolean {
  if (!fighter || !item) return false;
  const def = getSignatureEquipDefOf(fighter);
  if (!def || item.key !== def.key) return false;
  if (item.equippedTo && item.equippedTo !== fighter) return false;
  if (!signatureEquipInventory.includes(item)) return false;
  if (fighter.signatureEquip === item) return true;
  unequipSignatureItem(fighter);
  fighter.signatureEquip = item;
  item.equippedTo = fighter;
  fighter._iconUrl = null; fighter._statusPreviewUrl = null; fighter._portraitUrl = null; // loop8: 編成画像も作り直す
  return true;
}

/** 専用装備を外す (アイテムは所持リストに残る)。外せたら true */
function unequipSignatureItem(fighter: Fighter | null | undefined): boolean {
  if (!fighter || !fighter.signatureEquip) return false;
  fighter.signatureEquip.equippedTo = null;
  fighter.signatureEquip = null;
  fighter._iconUrl = null; fighter._statusPreviewUrl = null; fighter._portraitUrl = null; // loop8: 編成画像も作り直す
  return true;
}

/**
 * 個体が消えるとき (食べる・合成) の後始末。
 * 付けていた専用装備は所持リストに戻す (アイテム自体は消えない)。
 */
function detachSignatureEquip(fighter: Fighter | null | undefined): void {
  if (!fighter || !fighter.signatureEquip) return;
  fighter.signatureEquip.equippedTo = null;
  fighter.signatureEquip = null;
}
window.detachSignatureEquip = detachSignatureEquip;

/**
 * ロード後の整合性チェック (normalizeEquipmentOwners の専用装備版)。
 * 種族が合わない装備・所持リストに無い装備・二重リンクを外して所持に戻す。
 */
function normalizeSignatureEquips(): void {
  const fighters: Fighter[] = ([typeof TRAINER !== 'undefined' ? TRAINER : null] as (Fighter | null)[])
    .concat(typeof party !== 'undefined' ? party : [], typeof box !== 'undefined' ? box : [])
    .filter((f): f is Fighter => !!f);
  const claimed = new Set<SignatureEquipItem>();
  fighters.forEach(fighter => {
    const item = fighter.signatureEquip;
    if (!item) return;
    const def = getSignatureEquipDefOf(fighter);
    const valid = !!def && item.key === def.key
      && signatureEquipInventory.includes(item) && !claimed.has(item);
    if (valid) {
      claimed.add(item);
      item.equippedTo = fighter;
    } else {
      // 外すだけ (アイテムは所持リスト側に残る。リストに無いものはリンクを切る)
      if (item.equippedTo === fighter) item.equippedTo = null;
      fighter.signatureEquip = null;
    }
  });
  // 誰も付けていないのに equippedTo が残っているアイテムはリンクを切る
  signatureEquipInventory.forEach(item => {
    if (item.equippedTo && item.equippedTo.signatureEquip !== item) item.equippedTo = null;
  });
}
window.normalizeSignatureEquips = normalizeSignatureEquips;

/* ---- 戦闘での効果適用ヘルパー (倍率は config.ts の SIGNATURE_EFFECT_VALUES) ---- */
function signatureEffectValues(): typeof SIGNATURE_EFFECT_VALUES {
  return (typeof SIGNATURE_EFFECT_VALUES !== 'undefined') ? SIGNATURE_EFFECT_VALUES
    : { darkSkillMult: 1.15, aoeSkillMult: 1.10, healMult: 1.15, confuseBonus: 0.10, tauntDamageMult: 0.85, bindStickyChance: 0.35 };
}

/** 攻撃技の威力への専用装備倍率。闇技 (カカオのかけら) と全体攻撃 (ソースの極意書) */
function getSignatureSkillDamageMult(fighter: Fighter | null | undefined, skill: SkillDef | null | undefined, skillElement: string | null | undefined): number {
  if (!fighter || !skill) return 1;
  const v = signatureEffectValues();
  let mult = 1;
  if (skillElement === 'dark' && hasSignatureEffect(fighter, 'darkSkillUp')) mult *= v.darkSkillMult;
  if (skill.aoe && hasSignatureEffect(fighter, 'aoeSkillUp')) mult *= v.aoeSkillMult;
  return mult;
}
window.getSignatureSkillDamageMult = getSignatureSkillDamageMult;

/** 回復技の回復量への専用装備倍率 (ベリーのティアラ) */
function getSignatureHealMult(fighter: Fighter | null | undefined): number {
  return hasSignatureEffect(fighter, 'healUp') ? signatureEffectValues().healMult : 1;
}
window.getSignatureHealMult = getSignatureHealMult;

/** 挑発中の被ダメージへの専用装備倍率 (ハサミの勲章)。挑発していなければ 1 */
function getSignatureTauntDamageMult(fighter: Fighter | null | undefined): number {
  if (!fighter || (fighter.tauntTurns || 0) <= 0) return 1;
  return hasSignatureEffect(fighter, 'tauntGuard') ? signatureEffectValues().tauntDamageMult : 1;
}
window.getSignatureTauntDamageMult = getSignatureTauntDamageMult;

/**
 * デバフ系の技への専用装備の上乗せを反映した技のコピーを返す。
 * - あんこの手裏剣: こんらん付与率 +confuseBonus (上限 0.95)
 * - もちもちお守り: デバフ命中率 +0.25 (上限 1)。もちもちバインドは85%
 *   (2026/12/13 確率標準B) なのでお守りで必中まで届く。「ねばり」35%も併せ持つ。
 * 上乗せが無い場合は元の skill をそのまま返す (コピーを作らない)。
 */
function applySignatureSkillAdjust(fighter: Fighter | null | undefined, skill: SkillDef): SkillDef {
  if (!fighter || !skill) return skill;
  let adjusted: SkillDef | null = null;
  if ((skill.confuseChance || 0) > 0 && hasSignatureEffect(fighter, 'confuseUp')) {
    adjusted = Object.assign({}, skill);
    adjusted.confuseChance = Math.min(0.95, (skill.confuseChance || 0) + signatureEffectValues().confuseBonus);
  }
  if (hasSignatureEffect(fighter, 'bindSticky') && (skill.bindTarget || skill.atkDebuffMult)) {
    adjusted = adjusted || Object.assign({}, skill);
    adjusted.hitRate = Math.min(1, (typeof skill.hitRate === 'number' ? skill.hitRate : 1) + 0.25);
  }
  return adjusted || skill;
}
window.applySignatureSkillAdjust = applySignatureSkillAdjust;

/** もちもちお守りの「ねばり」抽選: 足止めがもう1行動ぶん長引くか */
function rollSignatureBindSticky(fighter: Fighter | null | undefined): boolean {
  if (!hasSignatureEffect(fighter, 'bindSticky')) return false;
  return Math.random() < signatureEffectValues().bindStickyChance;
}
window.rollSignatureBindSticky = rollSignatureBindSticky;

function equipItem(fighter: Fighter, item: EquipItemLike | null | undefined): boolean {
  if (!canUseEquipment(fighter)) return false;
  if (!item) return false;
  // 2026/12/25修正(周AO): 誰かが付けている装備を別のキャラへ重ねて
  // 付けられていた(両方の枠に残り、数値も二重に増える)。同じ装備の
  // 付け直しも、付け外しの繰り返しでHPが増える入口になるので無効にする。
  if (item.equippedTo) return false;
  fighter.equips = fighter.equips || { 頭: null, 服: null, 足: null };
  const part = item.part;
  if (part !== '頭' && part !== '服' && part !== '足') return false;

  // 付け替えは現在HPをボーナスの差分だけ動かす。外す→付けるの順に
  // 計算すると、低HPのときに最低1へ丸めるぶんだけ余分に回復してしまう。
  const hpBefore = fighter.hp;
  const oldItem = fighter.equips[part];
  if (oldItem) {
    unequipItem(fighter, part);
  }

  fighter.equips[part] = item;
  item.equippedTo = fighter;

  fighter.maxHp += item.hpBonus;
  fighter.atk += item.atkBonus;
  // ひんしは装備で復活させない。生きていれば差分ぶんだけ増減する。
  fighter.hp = hpBefore > 0
    ? Math.max(1, Math.min(fighter.maxHp, hpBefore + item.hpBonus - (oldItem ? oldItem.hpBonus : 0)))
    : Math.min(fighter.maxHp, hpBefore);

  // 2026/08/04 追加: 頭・服は見た目に反映されるため、装備し直したらアイコンを作り直す
  // 2026/10/08 修正: 足(ブーツ)も見た目に反映される(外す側は元から対象だった)ので、装備側も対象にする
  if (part === '頭' || part === '服' || part === '足') { fighter._iconUrl = null; fighter._portraitUrl = null; } // 2026/12/15 修正: 大きな編成画像も作り直す
  // 2026/08/06 追加: プレイヤー本人の「服」なら、フィールド上の見た目(裸⇔着用)も即反映する
  // 2026/10/08 修正: 頭・足も同様に即反映する。以前は「服」だけ作り直していたため、ぼうしやブーツを
  // 付けても島の主人公に出ず(標準の帽子のまま)、外しても残り、次に服を着替えた瞬間に突然切り替わっていた
  if (part === '頭' || part === '服' || part === '足') {
    fighter._statusPreviewUrl = null; // ステータス画面のプレビューも作り直す
    if (fighter.isTrainer && typeof window.refreshPlayerFieldModel === 'function') window.refreshPlayerFieldModel();
    else if (typeof refreshFieldFollowerModel === 'function') refreshFieldFollowerModel(fighter);
  }

  updatePartyPanel();
  if (typeof updateAllyHpList === 'function' && document.getElementById('battle-overlay')!.style.display === 'flex') {
    updateAllyHpList();
  }
  return true;
}

function unequipItem(fighter: Fighter, part: EquipPartKey): boolean {
  if (!canUseEquipment(fighter)) return false;
  fighter.equips = fighter.equips || { 頭: null, 服: null, 足: null };
  const item = fighter.equips[part];
  if (!item) return false;
  
  fighter.maxHp = Math.max(1, fighter.maxHp - item.hpBonus);
  fighter.atk = Math.max(1, fighter.atk - item.atkBonus);
  // 2026/12/25修正(周AO): 装備で増えた現在HPぶんも戻す。以前は上限で
  // 切るだけだったため、付け外しを繰り返すだけで全回復できた。
  // ひんしは0のまま、生きていれば最低1残す(ラップを外すときと同じ)。
  fighter.hp = fighter.hp > 0
    ? Math.max(1, Math.min(fighter.maxHp, fighter.hp - item.hpBonus))
    : Math.min(fighter.maxHp, fighter.hp);

  item.equippedTo = null;
  fighter.equips[part] = null;

  // すべての部位が見た目に反映されるため、外したらアイコンを作り直す
  if (part === '頭' || part === '服' || part === '足') { fighter._iconUrl = null; fighter._portraitUrl = null; } // 2026/12/15 修正: 大きな編成画像も作り直す
  // 2026/08/06 追加: プレイヤー本人の「服」なら、フィールド上の見た目(裸⇔着用)も即反映する
  // 2026/10/08 修正: 頭・足も即反映する(装備側と同じ理由)
  if (part === '頭' || part === '服' || part === '足') {
    fighter._statusPreviewUrl = null; // ステータス画面のプレビューも作り直す
    if (fighter.isTrainer && typeof window.refreshPlayerFieldModel === 'function') window.refreshPlayerFieldModel();
    else if (typeof refreshFieldFollowerModel === 'function') refreshFieldFollowerModel(fighter);
  }

  updatePartyPanel();
  if (typeof updateAllyHpList === 'function' && document.getElementById('battle-overlay')!.style.display === 'flex') {
    updateAllyHpList();
  }
  return true;
}

/**
 * 装備の自動装着 (2026/08/03 追加)
 * 装備可能な主人公・タケオについて、各部位(頭/服/足)ごとに
 * 持っている中で一番強い(HP+ATKボーナス合計が高い)未装備のそうびを付ける。
 * すでに何か装備していても、より強いものがあれば付け替える。
 * @returns 実際に装着(付け替え含む)した回数
 */
function autoEquipAll(): number {
  if (typeof playerEquipInventory === 'undefined') return 0;
  const score = (it: EquipItemLike) => (it.hpBonus || 0) + (it.atkBonus || 0);
  const parts: EquipPartKey[] = ['頭', '服', '足'];
  const fighters = getAllFighters().filter(canUseEquipment);
  let changedCount = 0;

  // 対象キャラがパーティにいるのに、特技変更装備が別のキャラに付いて
  // いる場合は先に外し、下の割り当てで本人へ回せるようにする。
  // 本人がいない場合は、ステータス補正として付けたままにする。
  const presentCharaKeys = new Set(fighters.map(f => getSkillChangeCharaKey(f)));
  fighters.forEach(fighter => {
    fighter.equips = fighter.equips || { 頭: null, 服: null, 足: null };
    parts.forEach(part => {
      const item = fighter.equips[part];
      if (!item || !item.skillChangeKey) return;
      const def = (typeof getSkillChangeEquipDef === 'function')
        ? getSkillChangeEquipDef(item.skillChangeKey) : null;
      if (def && def.forChara !== getSkillChangeCharaKey(fighter)
        && presentCharaKeys.has(def.forChara)) {
        if (unequipItem(fighter, part)) changedCount++;
      }
    });
  });

  parts.forEach(part => {
    fighters.forEach(fighter => {
      fighter.equips = fighter.equips || { 頭: null, 服: null, 足: null };
      const current = fighter.equips[part];
      const currentScore = current ? score(current) : -1;

      // まだ誰にも装備されていない、この部位のそうびの中で一番強いものを探す
      // 2026/12/22 修正(全体バグ点検): 特技変更装備は対象キャラ専用で、
      // 他のキャラに付けても技が変わらない。自動そうびでは対象外の
      // キャラに付けず、本人のために残す(手動装備の可否は従来どおり)。
      const charaKey = getSkillChangeCharaKey(fighter);
      // 2026/12/26修正(周CI): 本人が自分の特技変更装備を付けている部位は
      // 自動そうびで付け替えない。数値(HP+攻撃)だけの評価で強い通常装備に
      // 替えてしまうと、選んだとくぎが勝手に戻ってしまうため。
      // 誤装備(他人の特技変更装備)は上の処理で本人へ回す従来どおり。
      if (current && current.skillChangeKey) {
        const currentDef = (typeof getSkillChangeEquipDef === 'function')
          ? getSkillChangeEquipDef(current.skillChangeKey) : null;
        if (currentDef && currentDef.forChara === charaKey) return;
      }
      const usableByFighter = (it: EquipItemLike): boolean => {
        if (!it.skillChangeKey) return true;
        const def = (typeof getSkillChangeEquipDef === 'function')
          ? getSkillChangeEquipDef(it.skillChangeKey) : null;
        return !def || def.forChara === charaKey;
      };
      const best: EquipItemLike | undefined = (playerEquipInventory as EquipItemLike[])
        .filter((it: EquipItemLike) => it.part === part && !it.equippedTo && usableByFighter(it))
        .sort((a: EquipItemLike, b: EquipItemLike) => score(b) - score(a))[0];

      if (best && score(best) > currentScore) {
        equipItem(fighter, best); // 内部で現在の装備は自動的に外れる
        changedCount++;
      }
    });
  });

  return changedCount;
}
window.autoEquipAll = autoEquipAll;

// 2026/08/28 追加: const宣言がwindowに自動で乗らないバグの一括修正(詳細はconfig.ts参照)
window.TRAINER = TRAINER;
window.party = party;
window.box = box;
window.fieldPartyModels = fieldPartyModels;

/* =========================================================
   ムキムキマンの仲間化ルート (2026/12/03 追加 da)
   タンパク質の仲間10体を全員集めたら、ムキムキマンとの1対1の
   ボス戦に挑戦できる。勝てば仲間になる(捕獲ではなく勝利で加入)。
   判定は「今までに捕獲したことがある」(caughtMonsters)に、
   パーティ・ボックスにいる仲間を足したものを使う。
   たべられたり期限切れになったりして今いなくても、挑戦権は残る。
   ========================================================= */
/** タンパク質の仲間10体(js/stomach.ts のタンパク質表と同じ顔ぶれ) */
const PROTEIN_COMPANION_NAMES: string[] = [
  'カニマン', 'さけにぎり坊や', 'たこやき一舟ボンバー', 'まぐろ一太刀', 'ハンバーグ小僧',
  'ぎょうざ忍者', 'ニワトリ番長', 'うでぐるぐるソーセージ', 'しゃぶしゃぶゆらり', '溶岩ステーキ王',
];

/** 今までに捕獲したことがある仲間・今パーティ/ボックスにいる仲間の名前一覧 */
function getOwnedCompanionNames(): Set<string> {
  const owned = new Set<string>();
  // 捕獲済み図鑑(今までに捕獲したことがあるもの)
  try {
    const caught = (typeof caughtMonsters !== 'undefined' && caughtMonsters) ? caughtMonsters : null;
    if (caught && typeof caught.forEach === 'function') caught.forEach((n: string) => owned.add(n));
  } catch (e) { /* noop */ }
  // 今パーティ/ボックスにいる仲間(捕獲済み図鑑が読めない環境のフォールバックにもなる)
  try {
    (party || []).forEach((f: Fighter) => { if (f && f.typeRef && f.typeRef.name) owned.add(f.typeRef.name); });
    (box || []).forEach((f: Fighter) => { if (f && f.typeRef && f.typeRef.name) owned.add(f.typeRef.name); });
  } catch (e) { /* noop */ }
  return owned;
}

/** タンパク質の仲間10体を全員集めたか(ムキムキマンへの挑戦権) */
function hasAllProteinCompanions(): boolean {
  const owned = getOwnedCompanionNames();
  return PROTEIN_COMPANION_NAMES.every((n) => owned.has(n));
}

/** まだ集めていないタンパク質の仲間の名前一覧(ヒント表示用) */
function getMissingProteinCompanions(): string[] {
  const owned = getOwnedCompanionNames();
  return PROTEIN_COMPANION_NAMES.filter((n) => !owned.has(n));
}

/** ムキムキマンが仲間になっているか(加入フラグ or パーティ/ボックスにいる) */
function hasMukimukimanCompanion(): boolean {
  try {
    if (typeof storyFlags !== 'undefined' && storyFlags && storyFlags.mukimukiJoined) return true;
  } catch (e) { /* noop */ }
  return getOwnedCompanionNames().has('ムキムキマン');
}

/** ムキムキマン挑戦中かどうかのフラグ。1対1のボス戦の間だけ true。 */
let mukimukiChallengeActive = false;
function isMukimukimanChallengeActive(): boolean { return mukimukiChallengeActive; }

/**
 * 2026/12/24追加(周J): 勝利が確定したか。勝利会話・リザルトの間に
 * タブを閉じても加入が消えないよう、確定後は保存を許可する
 * (save.ts が退避パーティ+加入保留を合成して書く)。
 * 挑戦の開始・終了で必ず false に戻す。
 */
let mukimukiChallengeVictoryConfirmed = false;
function confirmMukimukiChallengeVictory(): void {
  if (mukimukiChallengeActive) mukimukiChallengeVictoryConfirmed = true;
}
function isMukimukiChallengeVictoryConfirmed(): boolean { return mukimukiChallengeVictoryConfirmed; }

/**
 * 挑戦開始時のパーティ入れ替え。1対1(主人公だけ)にするため、
 * 仲間をいったん退避して party を空にする。戦闘終了時に
 * endMukimukiChallengeParty() で必ず元に戻す。
 * (勝利確定前の保存は save.ts が止めるので、途中でリロードしても
 *  退避した仲間が消えたセーブにはならない)
 */
let savedChallengeParty: Fighter[] | null = null;
/** 保存用に退避パーティを取り出す(挑戦中でなければ null)。 */
function getMukimukiChallengeSavedParty(): Fighter[] | null {
  return savedChallengeParty ? savedChallengeParty.slice() : null;
}
function beginMukimukiChallengeParty(): void {
  if (mukimukiChallengeActive) return;
  mukimukiChallengeActive = true;
  mukimukiChallengeVictoryConfirmed = false;
  savedChallengeParty = party.slice();
  party.length = 0;
  if (typeof window !== 'undefined') window.party = party;
}
function endMukimukiChallengeParty(): void {
  if (!mukimukiChallengeActive && !savedChallengeParty) return;
  mukimukiChallengeActive = false;
  mukimukiChallengeVictoryConfirmed = false;
  if (savedChallengeParty) {
    party.length = 0;
    savedChallengeParty.forEach((f) => party.push(f));
    savedChallengeParty = null;
  }
  if (typeof window !== 'undefined') window.party = party;
}
window.PROTEIN_COMPANION_NAMES = PROTEIN_COMPANION_NAMES;
window.getOwnedCompanionNames = getOwnedCompanionNames;
window.hasAllProteinCompanions = hasAllProteinCompanions;
window.getMissingProteinCompanions = getMissingProteinCompanions;
window.hasMukimukimanCompanion = hasMukimukimanCompanion;
window.isMukimukimanChallengeActive = isMukimukimanChallengeActive;
window.beginMukimukiChallengeParty = beginMukimukiChallengeParty;
window.endMukimukiChallengeParty = endMukimukiChallengeParty;
window.confirmMukimukiChallengeVictory = confirmMukimukiChallengeVictory;
window.isMukimukiChallengeVictoryConfirmed = isMukimukiChallengeVictoryConfirmed;
window.getMukimukiChallengeSavedParty = getMukimukiChallengeSavedParty;

/* =========================================================
   編成ボーナス (2026/12/03 追加: 栄養を学べる要素)
   パーティ編成(主人公+仲間)の「主な栄養」の種類がそろうほど、
   戦闘で味方の与ダメージが少しだけ上がる上乗せボーナス。
   狙い: 「いろいろな食べ物を組み合わせると強くなる」を、戦闘中に
   食べる栄養(胃袋)だけでなく、仲間の顔ぶれ(編成)でも学べるようにする。

   胃袋側の「連携ボーナス」(stomach.ts のバランスボーナス。連携攻撃に
   最大+10%)とは別の仕組み。あちらは戦闘中に食べた栄養、こちらは
   編成した仲間の顔ぶれで決まる。名前も表示も分けてある。

   設計:
   - 判定は編成(主人公+パーティの仲間。ゲスト参戦は含めない)から都度計算する。
     セーブには保存しない(編成からいつでも再計算できる)。
   - 主人公を含む各メンバーの栄養は、食べたときと同じ割り当て
     (stomach.ts の getNutrientOfFighter)で引く。主人公もその既存の
     割り当てに従う(個別指定が無いので炭水化物になる)。
   - 数値は控えめ: 種類が 2つで+2%、3つで+4%、4つ以上で+6%(上限)。
     下げる調整は一切なし(そろわない編成は今まで通り)。
   - 適用は戦闘中だけ。戦闘開始時(actuallyStartBattle)に確定させて持ち、
     戦闘終了時(endBattle)に手放す「戦闘中の実効倍率」として扱う。
     基礎ステータス(fighter.atk)は書き換えない。
   - ダメージへの掛け方は、鮮度倍率(getFreshnessAtkMult)と同じ場所に
     並べて掛ける(battle-commands.ts / battle-coop.ts の味方ダメージ式)。
     連携攻撃では連携倍率(上限2.50で丸め済み)とは別枠で、1人ぶんの
     ダメージに鮮度と同じ並びで掛かるため、上限と喧嘩しない。
   - 対戦(PvP)はダメージ計算自体が別(pvp-battle.ts の resolvePvpRound)
     で、上の式を通らない。さらに開始フックも通常戦闘専用なので、
     対戦にこのボーナスが入る経路は無い。
========================================================= */

/** 編成ボーナスの上限 (+6%)。これ以上には絶対にならない。 */
const PARTY_FORMATION_BONUS_MAX = 0.06;

/** 編成の顔ぶれ1人ぶんの栄養情報 (編成画面の表示用) */
interface PartyFormationNutrientEntry {
  memberName: string;
  nutrient: Nutrient | null;
  nutrientName: string;
  icon: string;
}

/** 編成ボーナスの内訳 (編成画面・戦闘ヘッダーの表示とテスト用) */
interface PartyFormationBonusInfo {
  /** ボーナス率 (0 / 0.02 / 0.04 / 0.06) */
  rate: number;
  /** そろっている栄養の種類数 */
  distinctCount: number;
  /** メンバーごとの栄養 (主人公→仲間の順) */
  entries: PartyFormationNutrientEntry[];
}

/** 栄養の種類数 → 編成ボーナス率。種類が増えるほど少しずつ上がり、+6%で頭打ち。 */
function partyFormationBonusRateForCount(distinctCount: number): number {
  if (distinctCount >= 4) return 0.06;
  if (distinctCount === 3) return 0.04;
  if (distinctCount === 2) return 0.02;
  return 0;
}

/** 編成ボーナスの対象メンバー (主人公+パーティの仲間。ゲスト参戦は編成ではないので含めない) */
function getPartyFormationMembers(): Fighter[] {
  return [TRAINER, ...party];
}

/** メンバーの主な栄養を、食べたときと同じ割り当てで引く。stomach.ts 未読込なら null。 */
function partyFormationNutrientOf(fighter: Fighter): Nutrient | null {
  if (typeof window.getNutrientOfFighter === 'function') {
    const n = window.getNutrientOfFighter(fighter);
    return (typeof n === 'string' && n) ? (n as Nutrient) : null;
  }
  return null;
}

/** 今の編成の栄養の顔ぶれとボーナス率を計算する (編成画面の表示はこちらを使う)。 */
function getPartyFormationBonusInfo(): PartyFormationBonusInfo {
  const icons: Record<string, string> = (typeof window.NUTRIENT_ICONS !== 'undefined' && window.NUTRIENT_ICONS) ? window.NUTRIENT_ICONS : {};
  const entries: PartyFormationNutrientEntry[] = getPartyFormationMembers().map((f) => {
    const nutrient = partyFormationNutrientOf(f);
    return {
      memberName: f.name || '',
      nutrient,
      nutrientName: nutrient
        ? ((typeof window.getNutritionDisplayName === 'function') ? window.getNutritionDisplayName(nutrient) : nutrient)
        : '',
      icon: nutrient ? (icons[nutrient] || '') : '',
    };
  });
  const distinct = new Set(entries.map(e => e.nutrient).filter((n): n is Nutrient => !!n));
  const rate = Math.min(PARTY_FORMATION_BONUS_MAX, partyFormationBonusRateForCount(distinct.size));
  return { rate, distinctCount: distinct.size, entries };
}

/** 今の編成の編成ボーナス率 (0〜0.06)。 */
function getPartyFormationBonusRate(): number {
  return getPartyFormationBonusInfo().rate;
}

/** いま戦闘に適用中の編成ボーナス率。戦闘の外では 0。 */
let activePartyFormationBonusRate = 0;

/** 戦闘開始時に、今の編成からボーナスを確定させる。通常戦闘の開始時だけ呼ぶ。 */
function beginPartyFormationBonus(): number {
  activePartyFormationBonusRate = getPartyFormationBonusRate();
  return activePartyFormationBonusRate;
}

/** 戦闘終了時に、適用中のボーナスを手放す。 */
function endPartyFormationBonus(): void {
  activePartyFormationBonusRate = 0;
}

/** いま戦闘に適用中の編成ボーナス率 (表示用)。 */
function getActivePartyFormationBonusRate(): number {
  return activePartyFormationBonusRate;
}

/**
 * 戦闘中の味方の与ダメージ倍率 (編成ボーナスぶん)。
 * 鮮度倍率(getFreshnessAtkMult)と同じ並びで、味方のダメージ式に掛ける。
 * 戦闘の外・対戦では beginPartyFormationBonus が呼ばれないため、常に 1。
 */
function getPartyFormationBonusMult(_fighter?: Fighter): number {
  return 1 + activePartyFormationBonusRate;
}

window.getPartyFormationBonusInfo = getPartyFormationBonusInfo;
window.getPartyFormationBonusRate = getPartyFormationBonusRate;
window.beginPartyFormationBonus = beginPartyFormationBonus;
window.endPartyFormationBonus = endPartyFormationBonus;
window.getActivePartyFormationBonusRate = getActivePartyFormationBonusRate;
window.getPartyFormationBonusMult = getPartyFormationBonusMult;
window.PARTY_FORMATION_BONUS_MAX = PARTY_FORMATION_BONUS_MAX;
