/* =========================================================
   config.js — ゲーム定数・ステージ定義
   他の全JSファイルより先に読み込む
========================================================= */

/* ---------------------------------------------------------
   決定キーの表示名 (2026/12/05 追加・横断点検)
   タッチ端末にはキーボードが無いので、案内文のキー表記を
   端末に合わせて切り替える。実際の決定操作は、タッチ端末では
   画面の「はなす」ボタン(data-key="z")が同じ役割をする。
--------------------------------------------------------- */
/** タッチ操作が主の端末かどうか (village-town.ts の vtKeyLabel と同じ判定) */
function isCoarsePointerDevice(): boolean {
  try { return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); } catch (e) { return false; }
}
/** 決定キーの表示名 (長い形)。PC: 'Z / Enter / Space' / タッチ: '「はなす」ボタン' */
function interactKeyLabel(): string {
  return isCoarsePointerDevice() ? '「はなす」ボタン' : 'Z / Enter / Space';
}
/** 「Zをおして ○○」の形で使う決定操作の表示。PC: 'Zをおして' / タッチ: '「はなす」ボタンをおして' */
function interactPressLabel(): string {
  return isCoarsePointerDevice() ? '「はなす」ボタンをおして' : 'Zをおして';
}
/** 「Zで ○○」の形で使う決定操作の表示。PC: 'Zで' / タッチ: '「はなす」ボタンで' */
function interactKeyDeLabel(): string {
  return isCoarsePointerDevice() ? '「はなす」ボタンで' : 'Zで';
}
window.isCoarsePointerDevice = isCoarsePointerDevice;
window.interactKeyLabel = interactKeyLabel;
window.interactPressLabel = interactPressLabel;
window.interactKeyDeLabel = interactKeyDeLabel;

/* ---------------------------------------------------------
   決定/キャンセルキーの押しっぱなし連射ガード (2026/12/25 周AA)
   Enter/Z/Space/Escape/X/Tab を押しっぱなしにするとOSの自動連射で
   keydown が繰り返し届く。従来は各画面(確認・会話・クイズ・メニュー・
   設定・戦闘コマンド・ステージ選択)が連射をそのまま受けていたため、
   確認を閉じた直後の連射が次の確認を勝手に決定したり、会話が一気に
   進んだり、Escape連射が後ろのメニュー/設定まで閉じたりしていた。
   決定とキャンセルは「1回の押下で1回だけ」とし、連射分はここで止める
   (config は全画面より先に読み込まれるため capture の先頭で効く)。
   対象外: 入力欄(文字入力・音量スライダー等の連射は従来どおり)、
   矢印/WASD(移動とメニュー選択の連射は従来どおり)。
   Spaceだけは preventDefault しない: ボタンの決定は keyup で1回だけ
   起きるため、連射分の伝播だけ止めれば押しっぱなしでも決定は1回で、
   離したときの決定も潰れない。
--------------------------------------------------------- */
// [input-repeat-guard:start]
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  const REPEAT_GUARD_KEYS = ['enter', 'z', ' ', 'escape', 'x', 'tab'];
  window.addEventListener('keydown', (event: KeyboardEvent) => {
    if (!event.repeat) return;
    const key = event.key.toLowerCase();
    if (REPEAT_GUARD_KEYS.indexOf(key) < 0) return;
    const target = event.target as HTMLElement | null;
    const tag = target && target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
      || (target && target.isContentEditable)) return;
    if (key !== ' ') event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
}
// [input-repeat-guard:end]

/* ---------------------------------------------------------
   縦持ちゲート中のキーボード遮断 (2026/12/26 周BR)
   縦持ち案内中は入力を止める遮断は main.ts にあったが、main.ts は
   コア集合の最後に読み込まれるため、それより前に capture で登録された
   確認ダイアログ・モーダルのTab循環・引き継ぎダイアログ・あそびかた・
   図鑑実習・カビ追跡へキー入力が先に届いていた。実測では縦持ち中に
   Enter を押すと確認ダイアログ(安全側)がそのまま実行され、横に戻した
   ときには確認が消えていた。遮断は全画面より先に読み込まれる config で
   登録し、後ろの全リスナーへ届かないようにする(main.ts 側の遮断と
   焦点の控え/復帰は従来どおり)。判定は main.ts と同じ
   (orientation: portrait) と、同期済みの body クラス/フラグを見る。
--------------------------------------------------------- */
// [portrait-keyboard-block:start]
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  const isPortraitGateActive = (): boolean => {
    if ((window as any).portraitOrientationBlocked === true) return true;
    if (typeof document !== 'undefined' && document.body
      && document.body.classList.contains('portrait-orientation-blocked')) return true;
    try {
      return !!(window.matchMedia && window.matchMedia('(orientation: portrait)').matches);
    } catch (e) { return false; }
  };
  const blockPortraitKeyboard = (event: KeyboardEvent) => {
    if (!isPortraitGateActive()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  window.addEventListener('keydown', blockPortraitKeyboard, true);
  window.addEventListener('keyup', blockPortraitKeyboard, true);
}
// [portrait-keyboard-block:end]

/* ---------------------------------------------------------
   型定義 (2026/08/24 フェーズ2で追加)
   このファイルはクラシックスクリプトのまま(import/export無し)なので、
   ここで定義した interface/type は他ファイルからは暗黙のグローバルとしては
   見えない(TypeScriptの型はモジュール外に漏れない)。他ファイルから
   参照する必要が出てきたら、その時点で src/types/globals.d.ts 側に
   同名の型を書くか、この段階的移行が進んだ後にモジュール化して
   import する形に切り替える。
   まずは「このファイル自身の中身」を正しく言い表すことを優先する。
--------------------------------------------------------- */

/** 基本5属性のキー (仕様書5-1確定) */
type ElementKey = 'fire' | 'water' | 'nature' | 'dark' | 'light';

/** レアリティ(星の数) */
type Rarity = 1 | 2 | 3 | 4 | 5;

/** モンスター捕獲時のレアリティ区分 (仕様会議⑥) */
type CaptureRarityTier = 'miniboss' | 'ally' | 'apex';

/** rollMonsterCaptureRarity/getRecommendedLevelForMonster が参照するENEMY_TYPES要素の最小形。
 *  ENEMY_TYPES本体(models-enemy-types.ts)で実型定義済み(2026/08/25)。 */
interface EnemyTypeLike {
  captureRarityTier?: CaptureRarityTier;
  bodySlam?: boolean;
  baseHp?: number;
  element?: ElementKey;
  name?: string;
  evolvedName?: string;
  color?: number;
  [key: string]: unknown;
}

/** ステージ選択に使う1ステージぶんの定義 */
interface StageDef {
  no: number;
  name: string;
  letter: string;
  unlocked: boolean;
  desc: string;
}

// 2026/09/13 追加: 「挑発(ヘイト獲得)の盾役がほしい」との要望を受けtauntを追加。
// 自分自身に「敵の通常攻撃を引き受ける」状態を付与する役割。
type SkillRole = 'attack' | 'heal' | 'buff' | 'debuff' | 'revive' | 'taunt';
type SkillTarget = 'single' | 'all';
type SkillTargetKind = 'alive' | 'fainted';
type SkillMotion = 'spin' | 'heal' | 'buff' | 'jump' | 'slash' | 'debuff' | 'smash' | 'revive' | 'guard' | 'fishing';

/** ELEMENT_SKILLS / ALLY_SKILL_PROFILES / EVOLVED_SKILL_PROFILES 共通の「とくぎ」定義。
 *  役割(role)ごとに使うフィールドが異なるため、あえて全項目オプショナルにしている。 */
interface SkillDef {
  role: SkillRole;
  name: string;
  desc: string;
  mpCost: number;
  dmgMult?: number;
  // 2026/12/06 追加(宝箱見直し Phase 4): 多段ヒット。2以上で、その回数だけ
  // ダメージを個別に抽選して当てる (ゆうきの連撃)。dmgMult は合計の倍率で、
  // 1ヒットごとに dmgMult/hits で計算する。未設定なら従来どおり1ヒット。
  hits?: number;
  aoe?: boolean;
  healPct?: number;
  bindTarget?: boolean;
  atkDebuffMult?: number;
  debuffTurns?: number;
  // 2026/12/02 追加(タスクC): デバフ技の命中率(0〜1)。未設定なら1(必ず当たる)。
  // 強い効果ほど低くしてある(全体・長期ほど外れやすい)。技ごとに変えられる。
  hitRate?: number;
  cleanseSelf?: boolean;
  reviveAll?: boolean;
  revivePct?: number;
  atkBuffMult?: number;
  defBuffMult?: number;
  spdBuffMult?: number;
  critBuffPct?: number;
  // 2026/10/08 メモ: buffTurns / debuffTurns / tauntTurns の「◯ターン」は、そのとくぎを使ったラウンドも
  // 1ターンに数える(ラウンド終了のたびに1減る)。そのため使う側が敵より遅いと、実際に効く回数は
  // 説明より1回少ない。とくぎパネルには「※つかったターンも 数えるよ」と注記を出している。
  // 足止め(bindTarget)の1ターンは「敵の次の行動を1回飛ばす」意味で、この数え方とは別。
  // 2026/10/08 追加(attack役専用): この技を使った時だけ上乗せされる会心率(0〜1)。
  // 「会心を狙う」と説明されていたまぐろ系の技に、実際には会心率の仕組みが無かったため追加
  critChance?: number;
  // 2026/12/03 追加(da): 新しい状態異常の付与(確率・持続ターン・毒の割合)。
  // こんらん: 敵のターンに味方や自分を攻撃する。おこり: 指示できなくなる代わりに攻撃力アップ。
  // にらみ: 敵を行動不能にする(低確率)。どく: ラウンド終了時に最大HPの割合ダメージ。
  confuseChance?: number;
  confuseTurns?: number;
  angerChance?: number;
  angerTurns?: number;
  glareChance?: number;
  glareTurns?: number;
  poisonChance?: number;
  poisonTurns?: number;
  poisonPct?: number;
  buffTurns?: number;
  target?: SkillTarget;
  targetKind?: SkillTargetKind;
  effectElement?: ElementKey;
  motion?: SkillMotion;
  // 2026/12/24 追加(リリース前チェック3周目): 仲間ボスの必殺技の印。協力・アリーナでも
  // 通常戦闘と同じ必殺モーション+武器召喚(必殺だけ)で再生するための表示用。数値は変えない。
  ultimateMotion?: string;
  // 2026/12/11 追加: 爆発系の技の目印。モーション側が「溜め→爆発→反動」の
  // 見せ方を重ねるためのもので、数値・攻撃時間・当たる瞬間は変えない。
  explosion?: boolean;
  // 2026/12/11 追加(ユーザー決定): 爆発系の技の自傷ダメージ。使用者の最大HPの
  // 割合で、技の使用1回につき1回だけ受ける。自傷では倒れずHP1で残る。
  selfDamagePct?: number;
  // 2026/09/13 追加(taunt役専用): 自分自身が何ターン敵の通常攻撃を引きつけるか。
  tauntTurns?: number;
  // taunt役が挑発と同時に受けるダメージを減らすための、自分専用の防御バフ倍率
  // (全体防御バフのdefBuffMultとは別に、対象を自分1人だけに絞るためのフィールド)
  selfDefBuffMult?: number;
  // 2026/12/11 追加(キャラ強さ調整): 新とくぎ用のフィールド群。
  // bindTurns: 足止め(bindTarget)の持続ターン。未設定なら1ターン(従来どおり)。
  bindTurns?: number;
  // defDebuffMult: ぼうぎょダウン(対象が受けるダメージの倍率。1.4なら×1.4)。
  // spdDebuffMult: すばやさダウン(対象のすばやさ倍率。0.7なら×0.7)。
  defDebuffMult?: number;
  spdDebuffMult?: number;
  // burnChance/burnTurns/burnPct: やけど付与(どくと同系統の継続ダメージ)。
  burnChance?: number;
  burnTurns?: number;
  burnPct?: number;
  // lifestealPct: 吸収。攻撃技は与えたダメージの割合、デバフ技は自分の最大HPの割合を回復する。
  lifestealPct?: number;
  // cleanse: 状態異常解除。'target'=選んだ味方1体、'all'=味方全員。
  cleanse?: 'target' | 'all';
  // mpRestore: 対象(単体技は選んだ味方、全体技は味方全員)のMPをこの量だけ回復する。
  mpRestore?: number;
  // counterTurns/counterMult: 反撃の構え。構え中に直接の攻撃を受けたら攻撃×counterMultで反撃する(かばうと同時なら攻撃行動ごとに1回、かばう無しは1ターン1回まで)。
  counterTurns?: number;
  counterMult?: number;
  // coverTurns/coverMult: かばう(全員型)。味方全員への攻撃(全体攻撃を含む)を代わりに受ける。
  // かばって受けたダメージは coverMult 倍に軽減される(未設定なら0.7)。
  coverTurns?: number;
  coverMult?: number;
  // chargeMult: ため攻撃の倍率。設定がある技は1ターンためて次ターンに発動する。
  chargeMult?: number;
  // mimic: まねる。味方が直前に使ったとくぎをもう一度使う。
  mimic?: boolean;
  // desperate: 背水の一撃。倍率は自分のHP割合で決まる(1.2 + (1-HP割合)×1.8)。
  desperate?: boolean;
  // nutritionGain: 栄養バッファをこの数だけ増やす(上限3)。
  nutritionGain?: number;
}

/** 物語加入キャラ(桜餅等)の図鑑プロフィール */
interface AllyDexProfile {
  name: string;
  element: ElementKey;
  role: string;
  roleName: string;
  title: string;
  description: string;
  skillName: string;
  skillDesc: string;
}

/** 鮮度システムの1食材ぶんの賞味期限/消費期限(ms) */
/**
 * 期限の種類 (2026/10/13 追加。本物の食品表示の制度に合わせた)。
 *   'use'  = 消費期限型。弁当・生菓子・生の魚介や肉など傷みやすい食べ物につく「安全に食べられる期限」。
 *            新鮮 → もうすぐ期限(まだ安全) → 消費期限切れ(危険)
 *   'best' = 賞味期限型。羊羹・チョコ・焼き菓子など傷みにくい食べ物につく「おいしく食べられる期限」。
 *            新鮮 → 賞味期限切れ(安全・味が落ちるだけ) → 傷んでいる(ずっと後。危険)
 * 現実の目安は「おおむね5日以内に傷む食べ物は消費期限」。FRESHNESS_TABLEの元の数値(現実換算)で、
 * 消費期限が3日以内のものを'use'、10日以上のものを'best'にしている。
 */
type DeadlineType = 'use' | 'best';

interface FreshnessEntry {
  /** 期限の種類。'use'=消費期限型 / 'best'=賞味期限型 */
  deadlineType: DeadlineType;
  /** 'use': 「もうすぐ期限」の警告が出るまで / 'best': 賞味期限(これを過ぎると味が落ちる) */
  bestBeforeMs: number;
  /** 'use': 消費期限(これを過ぎると危険) / 'best': 傷んで危険になるまで */
  useByMs: number;
}

/** 食中毒システムの1ティア(EXPIRED/SPOILED)ぶんの設定 */
interface FoodPoisonTierConfig {
  chance: number;
  slowOnset: boolean;
  hpDamagePercentPerTick: number;
  tickCount: number;
  tickIntervalMs: number;
  screenShake: boolean;
  rewardMult: number;
  label: string;
}

/** EXステージ1つぶんの定義 */
interface ExStageDef {
  baseStage: number;
  bossTypeIdx: number;
  name: string;
}

/** ボス第2形態(フォームチェンジ)の設定 */
interface BossPhase2Config {
  colorHex: number;
  emissiveHex: number;
  colorIntensity: number;
  scaleMult: number;
  atkMult: number;
  displaySuffix: string;
  bannerText: string;
  logText: string;
  phase2MoveName?: string;
  phase2UltimateDesc?: string;
  phase2Dialogue?: string[];
  /** 変身の瞬間に画面中央へ大きく出す「まだ終わっていない」という負けん気のセリフ(名前と「」は表示側で付ける) */
  phase2Line?: string;
  /** 復活時のHP割合(最大HP比)。未設定は0.5。1.0で全回復復活 (2026/12/10 追加) */
  reviveHpPct?: number;
  /** このステージの本戦でだけ第2形態を出す(ボスラッシュ・EXでは出さない) (2026/12/10 追加) */
  mainStageOnly?: number;
  /** 第2形態のモデルを作り直すビルダー関数の名前(window経由)。未設定は再着色+拡大のみ (2026/12/10 追加) */
  phase2BuildName?: string;
  /** 第2形態の防御倍率(受けるダメージ×この値)。未設定は防御変化なし (2026/12/13 追加) */
  defMult?: number;
  /** 第1形態の開始HP割合(最大HP比)。未設定は満タン (2026/12/24 ココナッツ大将軍) */
  phase1HpPct?: number;
}

/* ---- 迷路パラメータ ---- */
const MAZE_COLS      = 9;
const MAZE_ROWS      = 9;
const CELL           = 5;
const WALL_HEIGHT    = 3.2;
const WALL_THICKNESS = 0.5;

/**
 * 迷路の「ブレイド化」確率 (2026/08/13 追加)。
 * generateMaze()の再帰バックトラッカーは行き止まりだらけの一本道ツリーになるため、
 * 全ステージが同じ手触りに感じられていた問題への対策。
 * 各行き止まりセルについてこの確率で追加の壁を1枚壊し、ループ(周回可能な経路)を作る。
 * 0なら従来通りの一本道迷路、1に近いほど開けた迷路になる。braidMaze()参照。
 */
const MAZE_BRAID_CHANCE = 0.18;

/**
 * 2026/09/09 追加(ダンジョン探索刷新 Phase2): 全ステージ一律9x9だった迷路サイズを
 * ステージごとに変えられるようにする設定テーブル。仕様書 docs/dungeon-exploration-spec.md
 * の「Phase 2: ステージごとのマップ形状・サイズの多様化」に対応。
 * 未登録のステージは従来どおり MAZE_COLS/MAZE_ROWS (9x9) のまま。
 * roomCountを省略した場合はgenerateMaze()側のサイズ基準デフォルト(7x7以上で2〜3部屋)に従う。
 * タイマー制のステージ11(最終決戦)は難易度バランスに直結するため、この刷新では対象外としている。
 */
interface StageMazeSize {
  cols: number;
  rows: number;
  roomCount?: number;
}
const STAGE_MAZE_SIZES: Record<number, StageMazeSize> = {
  1: { cols: 9, rows: 9 },  // ケーキのしま: 同心円の層(外側のリング・中のリング・中心)
  2: { cols: 9, rows: 9 },  // わがしのしま: 日本庭園(茶室4つ＋中央の池3x3＋橋)
  3: { cols: 11, rows: 11 }, // フルーツパーラーのしま: メロンの木の間4x4＋棚の間7つ＋廊下(ボリューム重視)
  5: { cols: 9, rows: 9 }, // 海の精霊の修行の場: 実寸9x9(2026/12/14 全ステージ点検で設定11x11と実寸の食い違いを実寸へ合わせた。レイアウトは不変)
  6: { cols: 15, rows: 7, roomCount: 0 }, // 魚介の渓谷: 川のように曲がりくねった一本道＋横穴3つ(ボリューム重視)
  7: { cols: 9, rows: 9 }, // 焼肉のしま: 実寸9x9(2026/12/14 全ステージ点検で設定11x11と実寸の食い違いを実寸へ合わせた。レイアウトは不変)
  8: { cols: 11, rows: 11 }, // パン屋さんの島: 窯の間4x4＋棚の間6つ＋廊下(ボリューム重視)
  13: { cols: 11, rows: 11 }, // 桜餅の記憶: 思い出の間6つ＋祭壇の間4x4＋縦に蛇行する回廊(ボリューム重視)
  14: { cols: 11, rows: 11 }, // ひえひえの雪国: 雪の間6つ＋こおりの宮殿の間4x4＋蛇行する回廊(ボリューム重視)
  15: { cols: 11, rows: 11 }, // ほしがきの砂漠: 砂の間6つ＋封印の門の間4x4(中央)＋渦巻きの廊下(ボリューム重視)
  16: { cols: 11, rows: 11 }, // 龍のひげ飴の谷: あめ細工の間7つ＋龍の巣の間4x4＋うねる回廊(ボリューム重視)
  // 2026/12/04 追加(eb): ステージ17「最終決戦の間」。迷路ではなく縦長の決戦ロード(一本道)。
  // 床の広さだけ rows=15 で確保し、地形は maze-stage14-16.ts の setupStage17Road が手作りする。
  17: { cols: 7, rows: 15 },
  101: { cols: 7, rows: 13 }, // 難破船: 縦に長い船内(細長い通路＋船室)
  102: { cols: 9, rows: 11 }, // 忘れられた倉庫: 横の通路5本＋棚ブロック3つ(7列×2行)
  // 2026/12/06 変更(曜日イベント Phase 4): 日曜枠「星くずステーション」はカプセル集めが
  // 主役になったため、迷路は 9x11 → 9x9 に短縮した(セーブには地形を残さないので互換に影響なし)。
  104: { cols: 9, rows: 9 }, // 星くず宇宙ステーション: 足場3つ＋橋(4列×3行の足場×3)
};
// 2026/12/09 追加(迷宮再設計 Phase 1): 階ごとに迷路サイズを変えるステージの上書き表。
// 階を指定して applyStageMazeSize を呼んだときだけ効く(指定なしの既存呼び出しは不変)。
const STAGE_MAZE_FLOOR_SIZES: Record<number, Record<number, StageMazeSize>> = {
  1: { 1: { cols: 11, rows: 7 } }, // ケーキのしま1階「スポンジの回廊」: 横型11x7(2階は同心円9x9のまま)
  3: { 2: { cols: 7, rows: 13 } }, // フルーツパーラー2階「縦型果樹園」: 縦型7x13(1階は11x11のまま)
  // 2026/12/09 追加(迷宮再設計 Phase 3): パンのしま1階は現行の9x9のまま、2階「窯の中」は9x11
  8: { 1: { cols: 9, rows: 9 }, 2: { cols: 9, rows: 11 } },
  6: { 2: { cols: 11, rows: 11 } }, // 魚介のしま2階「回転寿司の迷宮」: 円形11x11(1階は渓谷15x7のまま)
};

/** 指定ステージの迷路サイズをwindow.MAZE_COLS/MAZE_ROWSへ反映し、設定値を返す */
function applyStageMazeSize(stageNo: number, floor?: number): StageMazeSize {
  const floorOverride = (typeof floor === 'number' && STAGE_MAZE_FLOOR_SIZES[stageNo])
    ? STAGE_MAZE_FLOOR_SIZES[stageNo]![floor]
    : undefined;
  const size = floorOverride || STAGE_MAZE_SIZES[stageNo] || { cols: MAZE_COLS, rows: MAZE_ROWS };
  window.MAZE_COLS = size.cols;
  window.MAZE_ROWS = size.rows;
  return size;
}
window.applyStageMazeSize = applyStageMazeSize;

/* ---- プレイヤー / フィールド ---- */
// 2026/10/13 変更: 主人公の移動が速すぎるとの指摘で 6.5 → 4.8(約25%ダウン)。ダッシュ(×1.45)・仲間の追従(FOLLOW_SPEED)も連動して遅くなる
const PLAYER_SPEED   = 4.8;
const ENCOUNTER_DIST = 1.6;

// 2026/11/25: B/Shiftダッシュを無限使用から共通ゲージ制へ変更。
// 島と迷路で同じ残量を使うため、場所を移動しても「走り続けられる」状態にならない。
const DASH_STAMINA_MAX = 100;
const DASH_STAMINA_DRAIN_PER_SEC = 34;
const DASH_STAMINA_RECOVER_PER_SEC = 24;
// 2026/11/27 修正: スタミナが切れたあとにBを押し続けると、1フレーム回復するたびに「ダッシュ成立」に戻り、
// すぐまた切れる、を毎フレーム繰り返していた(8秒間で約250回の切り替わり。移動速度が1.0倍と1.45倍で
// ちらつき、ゲージも点滅し、息切れ演出も約50回やり直されていた)。
// 息切れしたら、この値まで回復するまではダッシュできない(Bを押し続けていても歩きになる)。
const DASH_STAMINA_RESUME = 25;
let dashStamina = DASH_STAMINA_MAX;
let dashExhausted = false; // 息切れ中(DASH_STAMINA_RESUME まで回復するまでダッシュ不可)
// 2026/12/17 修正(実機報告「ダッシュすると少しかくかくします」):
// ダッシュ倍率が1.0↔1.45へ1フレームで切り替わり、主人公と追従仲間の
// 速度が跳ねて見えた。定常倍率1.45とスタミナ判定は変えず、倍率だけを
// 目標へなめらかに寄せる。画面のゆれを弱くしている人と
// reduced-motion の人は、さらにゆっくり寄せて急な加速感を抑える。
const DASH_SPEED_MULT = 1.45;
let dashSpeedMultSmooth = 1;
function dashSpeedMultiplier(dt: number, isDashing: boolean): number {
  const target = isDashing ? DASH_SPEED_MULT : 1;
  const step = Math.max(0, Math.min(0.05, dt || 0));
  if (step > 0 && dashSpeedMultSmooth !== target) {
    const reduced = typeof matchMedia !== 'undefined'
      && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shakeScale = (typeof window !== 'undefined'
      && typeof (window as any).getScreenShakeScale === 'function')
      ? (window as any).getScreenShakeScale() : 1;
    const rate = reduced ? 7 : (shakeScale < 1 ? 10 : 14);
    dashSpeedMultSmooth += (target - dashSpeedMultSmooth) * (1 - Math.exp(-rate * step));
    if (Math.abs(target - dashSpeedMultSmooth) < 0.002) dashSpeedMultSmooth = target;
  }
  return dashSpeedMultSmooth;
}
window.dashSpeedMultiplier = dashSpeedMultiplier;
function updateDashStamina(dt: number, wantsDash: boolean, isMoving: boolean, target?: any): boolean {
  if (dashExhausted && dashStamina >= DASH_STAMINA_RESUME) dashExhausted = false;
  const canDash = wantsDash && isMoving && !dashExhausted && dashStamina > 0.5;
  if (canDash) {
    dashStamina = Math.max(0, dashStamina - DASH_STAMINA_DRAIN_PER_SEC * Math.max(0, dt));
    if (dashStamina <= 0.5) {
      // 息切れ: ロックがかかった瞬間に1回だけ息切れ演出を出す(「完全に0」を待つと、0.5以下で止まって出ないことがある)
      dashExhausted = true;
      if (target !== null && typeof window.triggerDashExhaustion === 'function') window.triggerDashExhaustion(target); // 島では島主人公、船ではnull(主人公に付けない)
    }
  } else {
    dashStamina = Math.min(DASH_STAMINA_MAX, dashStamina + DASH_STAMINA_RECOVER_PER_SEC * Math.max(0, dt));
  }
  const badge = document.getElementById('dash-stamina-badge');
  const count = document.getElementById('dash-stamina-count');
  const ratio = dashStamina / DASH_STAMINA_MAX;
  const segments = document.querySelectorAll<HTMLElement>('[data-dash-segment]');
  const activeSegments = Math.ceil(ratio * segments.length);
  segments.forEach((segment, index) => segment.classList.toggle('spent', index >= activeSegments));
  if (count) count.textContent = 'B';
  // ゲージは常時表示せず、実際にBダッシュが成立している間だけ出す。
  // キーを押していても停止中・残量切れなら「ダッシュ中」ではないため隠す。
  const showDashBadge = canDash && wantsDash && isMoving;
  if (badge) {
    badge.dataset.dashing = showDashBadge ? 'true' : 'false';
    badge.style.display = showDashBadge ? 'grid' : 'none';
  }
  badge?.classList.toggle('low', ratio < 0.25);
  badge?.classList.toggle('empty', ratio <= 0.001);
  return canDash;
}
window.updateDashStamina = updateDashStamina;

// 2026/12/08 追加: マウス左ボタン(タッチは画面押しっぱなし)でもダッシュできるようにする。
// ボタン・会話・モーダル・スティックの上での押下はダッシュにしない。
// 2026/12/25修正(周AA): 指ごとに数える。従来は真偽値1つだったため、
// スティックの指を離しただけで画面押しっぱなしのダッシュまで消えたり、
// 非表示(タブ切替)の間に離すと戻ったあともダッシュが残ったりしていた。
const pointerDashPointerIds = new Set<number>();
function isPointerDashHeld(): boolean { return pointerDashPointerIds.size > 0; }
(window as any).isPointerDashHeld = isPointerDashHeld;
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('pointerdown', (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // 2026/12/26修正(周DP): 除外セレクタが古いまま(.modal / #virtual-stick)で
    // 実在する .modal-overlay と #joystick-base に当たらず、スティックで
    // 歩くだけでダッシュ扱い(スタミナ消費)になり、モーダル背景の
    // 押しっぱなしも閉じた直後にダッシュとして残っていた。実在する
    // 画面・パネルへそろえ、オーバーレイ・確認・会話の表示中は対象が
    // 素の画面でも登録しない(表示中に押して閉じた後に残るのを防ぐ)。
    const w = window as any;
    if (typeof w.isAnyOverlayVisible === 'function' && w.isAnyOverlayVisible()) return;
    if (w.confirmDialogOpen || w.dialogueOpen) return;
    const t = e.target as HTMLElement | null;
    if (t && t.closest && t.closest(
      'button, a, input, select, textarea, [data-no-dash]'
      + ', .modal-overlay, .pvp-overlay, .confirm-panel, #dialogue-box'
      + ', #joystick-base, #mobile-controls, #mobile-action'
      + ', #title-screen, #battle-overlay, #shop-screen, #diamond-shop-screen'
      + ', #fusion-shop-screen, #stage-select-screen, #ex-stage-select-screen'
      + ', #island-menu-dropdown-panel, .decoration-picker-panel'
      + ', .decoration-placement-panel, .decoration-editor-toolbar'
      + ', #fishing-ring-modal, #field-battle-overlay, #mold-chase-overlay'
      + ', #app-update-hint, #dex-new-registration, .fridge-practice-overlay'
      + ', #orientation-hint, #scene-transition-screen, #boot-loading-screen'
      + ', #loading-overlay, #market-stall-modal, #village-shop-modal'
      + ', #nutrition-trial-overlay, #battle-menu-panel, #sail-salvage-overlay'
      + ', #ending-overlay, #feast-photo-overlay, #coop-result-panel'
      + ', #coop-disconnect-panel, #error-recovery-overlay'
      + ', #webgl-context-lost-overlay, #cloud-maintenance-overlay',
    )) return;
    pointerDashPointerIds.add(e.pointerId);
  }, { passive: true });
  const releasePointerDash = (e: PointerEvent) => { pointerDashPointerIds.delete(e.pointerId); };
  const clearPointerDash = () => { pointerDashPointerIds.clear(); };
  // 2026/12/26修正(周BR): マウスを窓の外で離して戻ると pointerup を
  // 取りこぼし、押していないのにダッシュが残っていた(ジョイスティックの
  // 周AA修正と同系統)。ボタンが離れている移動を見たらその指を落とす。
  document.addEventListener('pointermove', (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) releasePointerDash(e);
  }, { passive: true });
  document.addEventListener('pointerup', releasePointerDash, { passive: true });
  document.addEventListener('pointercancel', releasePointerDash, { passive: true });
  window.addEventListener('blur', clearPointerDash);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') clearPointerDash();
  });
}

// ダッシュゲージを3Dプレイヤーの頭上へ投影する。カメラが無い画面では現在位置を維持する。
// yOffset は対象の基準点からどれだけ上を指すか (船は帆柱がある分だけ高くする)。
window.updateDashGaugeAnchor = (target: any, camera: any, yOffset: number = 1.25) => {
  const badge = document.getElementById('dash-stamina-badge');
  if (!badge || !target || !camera || typeof target.getWorldPosition !== 'function') return;
  const point = target.getWorldPosition(new THREE.Vector3());
  point.y += yOffset;
  point.project(camera);
  const visible = point.z > -1 && point.z < 1 && Math.abs(point.x) < 1.15 && Math.abs(point.y) < 1.15;
  if (badge.dataset.dashing !== 'true' || !visible) {
    badge.style.display = 'none';
    return;
  }
  badge.style.display = 'grid';
  // キャラクターの頭上中央ではなく、右上に小さく出す(Bダッシュ中の目印)。
  // 2026/11/27: ゲージを小さくしたので(輪の直径 約100px → 約55px)、キャラからのずらし量も約28px → 22pxにする
  badge.style.left = `${(point.x * 0.5 + 0.5) * window.innerWidth + 22}px`;
  badge.style.top = `${(-point.y * 0.5 + 0.5) * window.innerHeight - 22}px`;
};

// 2026/10/30 定数集約: 主人公の表示サイズを1か所で統一管理する
// 2026/11/09 調整: 探索時の視認性向上のため、主人公・NPC・仲間を一括で約30%拡大
const PLAYER_FIELD_SCALE  = 0.72; // フィールド(迷路)の主人公サイズ (0.55→0.72)
const PLAYER_ISLAND_SCALE = 0.66; // 島(拠点)・島導入演出の主人公サイズ (2026/12/08 実機の指摘で0.78→0.66。タケオ・ムキムキマン・島の仲間も追従して小さくなる)
const PLAYER_BATTLE_SCALE = 0.45; // 戦闘の主人公サイズ
window.PLAYER_FIELD_SCALE  = PLAYER_FIELD_SCALE;
window.PLAYER_ISLAND_SCALE = PLAYER_ISLAND_SCALE;
window.PLAYER_BATTLE_SCALE = PLAYER_BATTLE_SCALE;

// 2026/11/04 追加: 島の「周りのキャラ」のサイズも1か所で管理する。
// 以前は主人公0.28・タケオ0.28・島の仲間0.48・旅のひろい屋は縮尺なし(=主人公の約3倍)とバラバラだった。
// 実測(モデル素の高さ): 主人公1.69 / タケオ2.04(釣り竿込み) / 旅のひろい屋1.50。
// 目安の「見た目の高さ」= 素の高さ × 倍率 → 主人公1.05 / タケオ1.26 / 旅のひろい屋1.05。
// 島の画面で主人公が小さく他人に見えるとの指摘を受け、主人公とNPCを見分けやすい大きさへ調整。
const ISLAND_TAKEO_SCALE        = PLAYER_ISLAND_SCALE; // タケオ: 主人公と同じ倍率(素の背が約1.2倍なので大人らしく少し大きく見える)
const ISLAND_RESIDENT_SCALE     = 0.51;                // 島で暮らす仲間モンスター (2026/12/08 0.60→0.51)

// 2026/11/04 追加: 村人NPC(迷路・村・村の家の中)の見た目の高さ。主人公のフィールドの高さ(素の高さ1.69 × PLAYER_FIELD_SCALE)に対する比で決める。
// 以前の村人は縮尺なしで高さ1.85 = 主人公(0.93)の約2倍だった。大人は主人公より少し大きく、子どもは小さく。
// 主人公のサイズ(PLAYER_FIELD_SCALE)を変えれば村人も一緒に追従する。(NPCの存在感を少し引き上げ)
const VILLAGER_HEIGHT_BY_KIND = {
  man:    +(1.69 * PLAYER_FIELD_SCALE * 1.24).toFixed(3),
  woman:  +(1.69 * PLAYER_FIELD_SCALE * 1.18).toFixed(3),
  elder:  +(1.69 * PLAYER_FIELD_SCALE * 1.15).toFixed(3),
  granny: +(1.69 * PLAYER_FIELD_SCALE * 1.04).toFixed(3),
  child:  +(1.69 * PLAYER_FIELD_SCALE * 0.88).toFixed(3),
};
window.VILLAGER_HEIGHT_BY_KIND = VILLAGER_HEIGHT_BY_KIND;

// 2026/11/04 追加: 仲間モンスターの大きさを「素の高さ」からゆるくそろえる(フィールドの追従・島の仲間用)。
// 以前は全員一律の倍率(フィールド0.65 / 島0.48)だったため、おにぎりロード(素の高さ2.83)を仲間にすると
// 主人公の約2倍、くるくるクロワッサン(0.59)は主人公の半分以下になっていた。
// 見た目の高さ = 中央値 × √(素の高さ ÷ 全モンスター中央値1.09) を min〜max に収める(大小差を半分の強さで残す)。
// 高さは「主人公の高さ」に対する比で決めるので、主人公のサイズを変えれば仲間も一緒に追従する。戦闘中は battle-scene.ts 側で別に補正している。
const COMPANION_HEIGHT_RATIO = {
  field:  { median: 0.76, min: 0.45, max: 1.23 }, // 主人公(フィールド)の高さ0.93に対して
  island: { median: 0.80, min: 0.52, max: 1.30 }, // 主人公(島)の高さに対して
};
const COMPANION_REF_RAW_HEIGHT = 1.09; // 全モンスター(43種)の素の高さの中央値(実測)
function companionScaleFor(model: any, where: 'field' | 'island'): number {
  const fallback = where === 'field' ? 0.65 : 0.48;
  const ref = 1.69 * (where === 'field' ? PLAYER_FIELD_SCALE : PLAYER_ISLAND_SCALE);
  const r = COMPANION_HEIGHT_RATIO[where];
  // 2026/12/20 夜点検: 素材モデルはbind箱と実寸がずれ、パンプキン味方が
  // 約14%大きかった。実測寸法があれば優先する。
  const measured = model && model.userData && model.userData.measuredSize;
  const box = measured ? null : new THREE.Box3().setFromObject(model);
  const rawH = measured ? measured.height : (box.max.y - Math.min(0, box.min.y));
  if (!Number.isFinite(rawH) || rawH < 0.1) return fallback;
  const h = Math.max(r.min * ref, Math.min(r.max * ref, r.median * ref * Math.sqrt(rawH / COMPANION_REF_RAW_HEIGHT)));
  return h / rawH;
}
window.companionScaleFor = companionScaleFor;
window.ISLAND_TAKEO_SCALE      = ISLAND_TAKEO_SCALE;
window.ISLAND_RESIDENT_SCALE   = ISLAND_RESIDENT_SCALE;

/**
 * 戦闘離脱後のエンカウント猶予 (2026/07/24 追加)
 * 「にげる」成功直後にすぐ同じ敵とまたエンカウントしてしまう問題への対応。
 * 戦闘終了直後は一定時間、新規エンカウントを起こさない。
 */
const ENCOUNTER_GRACE_MS   = 1400; // 戦闘終了後、このミリ秒だけ新規エンカウント無効
const FLEE_PUSHBACK_DIST   = 3.5;  // にげる成功時、その敵をプレイヤーから引き離す距離
let   encounterGraceUntil  = 0;    // performance.now()がこの値を超えるまでエンカウント無効

/* ---- 島 ---- */
// 2026/08/15 修正: 「島が広すぎる」との要望を受けて11.0→8.5に縮小。
// 建物の最遠距離(ダイヤショップ-6.6/どうぐや・宿-7.0)より外側の余白は保ったまま、
// 何もない移動距離だけを詰めている(釣り桟橋はisOnFishingDock()で別途許可されるため影響なし)。
//
// 2026/09/01 追加: 上記の8.5は固定値だったが、草地・砂浜の見た目上の半径は
// もともと13.4〜13.7まである(=モデル上はすでに存在する「空き地」)。この空き地を
// ステージ進行に応じた段階解放先として使う、3フェーズ制に変更した。
//
// 2026/09/02 修正(仕様変更): 「ステージ進むごとに島も広くなってほしい」との要望を受けて、
// フェーズA→B→Cの3段階(=大きな踊り場が続く)から、クリアしたステージ数に応じて
// 毎回すこしずつ広がる方式に変更した。ISLAND_RADIUS_PHASE_B/C という数値そのものと、
// 「食材合成屋解放(=ステージ7クリア)でB相当」「ステージ12クリアでC相当」という
// マイルストーンの位置は変えていない。変わったのは、その間を一足飛びに固定値のままに
// するのではなく、クリア数に応じて線形補間するようになった点。
// 2026/09/19 修正: 以前はデコレーション報酬もこのB/Cマイルストーンを基準に動いていたが、
// 「デコレーションだけもっと早く出したい」との要望を受けて分離した
// (DECORATION_UNLOCK_MILESTONE_B/C側を参照)。ここのB/Cは島の可動範囲(半径)専用。
const ISLAND_RADIUS_PHASE_A = 8.5;
const ISLAND_RADIUS_PHASE_B = 11.0;
const ISLAND_RADIUS_PHASE_C = 13.4;
const ISLAND_PLAYER_SPEED   = 3.8; // 2026/10/13 変更: 5.0 → 3.8(迷路側と同じ割合で遅く)

// 2026/09/02 追加: 「クリア済みステージ数」がいくつになったらB相当/C相当の広さに到達するか。
// 旧実装の「FUSION_SHOP_UNLOCK_STAGE(=7)クリアでB」「ステージ12クリアでC」という
// マイルストーンをそのまま踏襲している(値だけをここに集約した)。
// 注意: 7という数値はFUSION_SHOP_UNLOCK_STAGEと同じ値だが、宣言順の都合(この定数は
// FUSION_SHOP_UNLOCK_STAGEより前で使う必要がある)でリテラル指定にしてある。
// FUSION_SHOP_UNLOCK_STAGEを変更する場合はこちらも合わせて直すこと。
const ISLAND_GROWTH_MILESTONE_B = 7;
const ISLAND_GROWTH_MILESTONE_C = 12;

// 2026/09/19 追加(要望対応): 「デコレーションをもっと早く(ステージ2から)出してほしい」との
// 要望を受け、デコレーション解放のタイミングを島の可動範囲フェーズ(ISLAND_GROWTH_MILESTONE_B/C、
// 元は食材合成屋解放と同じステージ7クリア)から切り離し、専用のマイルストーンに変更した。
// 島の可動範囲(半径)そのものの成長ペースは変えたくない(=デコレーションだけを早めたい)ため、
// 別定数として独立させてある。全種開放(外周スポット)のタイミングは従来どおり据え置き。
const DECORATION_UNLOCK_MILESTONE_B = 1;  // ステージ1クリア(=ステージ2解放)でデコレーション解放
const DECORATION_UNLOCK_MILESTONE_C = ISLAND_GROWTH_MILESTONE_C;

// 2026/12/03 追加(島の拡張D): 有料の島拡張。ステージ進行の半径とは別に、
// ゴールドをムキムキマンに払って買う拡張レベル(0〜3)。
// 拡張D: 2000G、ステージ3クリア後(2026/12/03変更: ステージ8→3に早めた)、半径+1.1(最終13.4→14.5)。
// 2026/12/03 追加(島の拡張E・F): Dのあとに順番に買える。Eはステージ12クリア後、
// Fはステージ16クリア後。最終半径は 13.4+1.1+1.1+1.2=16.8。
const ISLAND_EXPANSION_D_PRICE = 2000;           // 拡張Dの値段(ゴールド)
const ISLAND_EXPANSION_D_UNLOCK_CLEARED = 3;     // ステージ3クリア後に解放(2026/12/03変更: 8→3)
const ISLAND_EXPANSION_RADIUS_BONUS_D = 1.1;     // 拡張Dの半径ボーナス(13.4+1.1=14.5)
const FREE_DECORATION_MAX_EXPANSION_D_BONUS = 5; // 拡張Dで増えるじゆう配置の上限
const ISLAND_EXPANSION_E_PRICE = 5000;           // 拡張Eの値段(ゴールド)
const ISLAND_EXPANSION_E_UNLOCK_CLEARED = 12;    // ステージ12クリア後に解放
const ISLAND_EXPANSION_RADIUS_BONUS_E = 1.1;     // 拡張Eの半径ボーナス(14.5+1.1=15.6)
const FREE_DECORATION_MAX_EXPANSION_E_BONUS = 5; // 拡張Eで増えるじゆう配置の上限
const ISLAND_EXPANSION_F_PRICE = 10000;          // 拡張Fの値段(ゴールド)
const ISLAND_EXPANSION_F_UNLOCK_CLEARED = 16;    // ステージ16クリア後に解放(判定は下の関数参照)
const ISLAND_EXPANSION_RADIUS_BONUS_F = 1.2;     // 拡張Fの半径ボーナス(15.6+1.2=16.8)
const FREE_DECORATION_MAX_EXPANSION_F_BONUS = 5; // 拡張Fで増えるじゆう配置の上限
// 拡張レベル(varなのでwindowへ自動で乗る。セーブ/ロード対象。旧セーブには無いので0から始まる)
var islandExpansionLevel = 0;
function getIslandExpansionLevel(): number {
  return (typeof islandExpansionLevel === 'number') ? islandExpansionLevel : 0;
}
function setIslandExpansionLevel(level: number): void {
  islandExpansionLevel = Math.max(0, Math.min(3, Math.floor(level) || 0));
}
function getIslandExpansionRadiusBonus(): number {
  const level = getIslandExpansionLevel();
  let bonus = 0;
  if (level >= 1) bonus += ISLAND_EXPANSION_RADIUS_BONUS_D;
  if (level >= 2) bonus += ISLAND_EXPANSION_RADIUS_BONUS_E;
  if (level >= 3) bonus += ISLAND_EXPANSION_RADIUS_BONUS_F;
  return bonus;
}
function isIslandExpansionDAvailable(): boolean {
  return getIslandGrowthStageCount() >= ISLAND_EXPANSION_D_UNLOCK_CLEARED;
}
function isIslandExpansionDPurchased(): boolean {
  return getIslandExpansionLevel() >= 1;
}
function isIslandExpansionEAvailable(): boolean {
  return getIslandGrowthStageCount() >= ISLAND_EXPANSION_E_UNLOCK_CLEARED;
}
function isIslandExpansionEPurchased(): boolean {
  return getIslandExpansionLevel() >= 2;
}
function isIslandExpansionFAvailable(): boolean {
  // ステージ16クリアは「次のステージの解放」では判定できない(STAGESは16までで、
  // ステージ16をクリアしても新たに解放されるステージがないためクリア数は15のまま)。
  // クリア記録 stage-cleared:16 を見る(将来ステージ17ができたらクリア数でも判定できる)。
  if (getIslandGrowthStageCount() >= ISLAND_EXPANSION_F_UNLOCK_CLEARED) return true;
  return (typeof openedChestIds !== 'undefined') && openedChestIds.has('stage-cleared:16');
}
function isIslandExpansionFPurchased(): boolean {
  return getIslandExpansionLevel() >= 3;
}
window.getIslandExpansionLevel = getIslandExpansionLevel;
window.setIslandExpansionLevel = setIslandExpansionLevel;
window.getIslandExpansionRadiusBonus = getIslandExpansionRadiusBonus;
window.isIslandExpansionDAvailable = isIslandExpansionDAvailable;
window.isIslandExpansionDPurchased = isIslandExpansionDPurchased;
window.isIslandExpansionEAvailable = isIslandExpansionEAvailable;
window.isIslandExpansionEPurchased = isIslandExpansionEPurchased;
window.isIslandExpansionFAvailable = isIslandExpansionFAvailable;
window.isIslandExpansionFPurchased = isIslandExpansionFPurchased;

/**
 * 現在までにクリアしたステージ数を返す。
 * STAGES[].unlocked は「そのステージに挑戦できる」フラグであり、ステージ1は最初から
 * unlocked=true なので、そのぶんを差し引く(=unlocked件数-1がクリア済み数になる)。
 * このプロジェクトの複数箇所で「次のステージのunlockedを見てクリア済み判定する」
 * バグが見つかった経緯があるため(isItemShopUnlocked等)、その正しい考え方をここに集約する。
 */
function getIslandGrowthStageCount(): number {
  const stages: any[] = (typeof STAGES !== 'undefined' && STAGES) ? STAGES : (window.STAGES || []);
  const unlockedCount = stages.filter((s: any) => s.unlocked).length;
  return Math.max(0, unlockedCount - 1);
}
window.getIslandGrowthStageCount = getIslandGrowthStageCount;

/* ---------------------------------------------------------
   対戦系の解放ゲート (2026/12/08 ユーザー決定)
   部屋コード対戦・アリーナ・協力ボスは、ステージ5が解放されたら遊べる。
   判定はここ1か所に置き、島メニュー・各専用画面・各開始処理で共通に使う。
   お知らせ・プレゼントボックス・ご意見箱・クラウドセーブは対象外。
--------------------------------------------------------- */
const VERSUS_UNLOCK_STAGE_NO = 5;
const VERSUS_LOCKED_MESSAGE = 'ステージ5が開くと遊べるよ（ステージ4をクリアしよう）';

/** 対戦系(部屋コード対戦・アリーナ・協力ボス)が解放されているか。 */
function isVersusUnlocked(): boolean {
  const stages: any[] = (typeof STAGES !== 'undefined' && STAGES) ? STAGES : (window.STAGES || []);
  if (!stages.length) return true; // ステージ定義が無い環境では判定できないため止めない
  const stage5 = stages.find((s: any) => s.no === VERSUS_UNLOCK_STAGE_NO);
  return !!stage5 && !!stage5.unlocked;
}
window.isVersusUnlocked = isVersusUnlocked;

/** 解放されていれば true。未解放なら条件を伝えて false(開始処理の入口で使う)。 */
function requireVersusUnlocked(): boolean {
  if (isVersusUnlocked()) return true;
  if (typeof window.showToast === 'function') window.showToast(VERSUS_LOCKED_MESSAGE);
  return false;
}
window.requireVersusUnlocked = requireVersusUnlocked;
window.VERSUS_LOCKED_MESSAGE = VERSUS_LOCKED_MESSAGE;

/**
 * 対戦系の解放通知を一度だけ出すための記録。
 * 初めて記録したときだけ true を返し、呼び出し側が通知を出す。
 * (ステージ5解放の瞬間に unlockNextStageAndSave から呼ばれる)
 */
function markVersusUnlockNotified(): boolean {
  const flags: Record<string, boolean> | null =
    (typeof storyFlags !== 'undefined' && storyFlags) ? storyFlags
    : ((window as any).storyFlags && typeof (window as any).storyFlags === 'object' ? (window as any).storyFlags : null);
  if (!flags) return false;
  if (flags.versusUnlockNotified) return false;
  flags.versusUnlockNotified = true;
  return true;
}
window.markVersusUnlockNotified = markVersusUnlockNotified;

/**
 * 現在の島の可動範囲(半径)を、クリア済みステージ数から動的に算出する。
 * ISLAND_RADIUSという固定値の代わりに、島の境界に関わる箇所(island-stage.ts の
 * 移動クランプ、island-fishing.ts の桟橋食い込み計算、island-scene.ts の境界岩リング)は
 * すべてこの関数の戻り値を参照する形に統一する。
 *
 * 注意: デコレーション報酬やショップ解放など「フェーズB/C到達」を判定したい箇所は、
 * この関数の戻り値(小数)を直接比較するのではなく、getIslandGrowthStageCount()と
 * ISLAND_GROWTH_MILESTONE_B/Cを比較すること。浮動小数点の線形補間結果を
 * === で比較するのは丸め誤差で一致しないことがあり危険なため。
 */
function getCurrentIslandRadius(): number {
  const cleared = getIslandGrowthStageCount();
  let base: number;
  if (cleared >= ISLAND_GROWTH_MILESTONE_C) base = ISLAND_RADIUS_PHASE_C;
  else if (cleared >= ISLAND_GROWTH_MILESTONE_B) {
    const t = (cleared - ISLAND_GROWTH_MILESTONE_B) / (ISLAND_GROWTH_MILESTONE_C - ISLAND_GROWTH_MILESTONE_B);
    base = ISLAND_RADIUS_PHASE_B + (ISLAND_RADIUS_PHASE_C - ISLAND_RADIUS_PHASE_B) * t;
  } else {
    const t = cleared / ISLAND_GROWTH_MILESTONE_B;
    base = ISLAND_RADIUS_PHASE_A + (ISLAND_RADIUS_PHASE_B - ISLAND_RADIUS_PHASE_A) * t;
  }
  // 2026/12/03 追加(島の拡張D): 有料ボーナスを別加算。ステージ進行の半径と
  // 競合しないよう、有料分は分けて足す(最終: 13.4+1.1=14.5)。
  return base + getIslandExpansionRadiusBonus();
}
window.getCurrentIslandRadius = getCurrentIslandRadius;

/* ---- パーティ ---- */
// 主人公を除く仲間のパーティ上限。超過分はボックスへ送る。
const MAX_PARTY    = 3;
const FOLLOW_GAP   = 1.3;
const FOLLOW_SPEED = PLAYER_SPEED * 1.15;

/* ---- ダイヤショップの価格 ---- */
// 2026/12/06 変更(ガチャ削除): ガチャはすべて廃止した(kani決定)。栄養の余韻つき
// 星4装備はダイヤショップの直接購入(部位選択・確定)に置き換えた。価格は旧
// プレミアムそうびガチャと同じ20ダイヤで、ダイヤの目玉の使い道を保つ。
// 収入はステージ初クリア+1・24時間ぶりの再開+1・クエスト報酬が少しだけなので、
// 20ダイヤは貯めて買う目玉商品という位置づけはそのまま。
const DIAMOND_NUTRITION_EQUIP_PRICE = 20;  // 栄養の余韻つき星4装備(部位選択・確定購入)
// 2026/12/02 追加(ダイヤショップ刷新): 新商品の価格と効果。
const DIAMOND_EXP_BOOST_PRICE       = 5;   // けいけんブースト(次の3戦けいけんち2倍)
const DIAMOND_SWEET_SCENT_PRICE    = 5;   // あまい香り(次の1回の捕獲だけ成功率アップ)
const EXP_BOOST_MULT = 2;     // けいけんブーストの倍率
const EXP_BOOST_BATTLES = 3;  // けいけんブースト1個ぶんの戦数
const SWEET_SCENT_CATCH_MULT = 1.5; // あまい香りの捕獲率アップ倍率
// 2026/12/09 追加(店の品揃えパワーアップ): ステージの節目でどうぐや・ダイヤショップの
// 品揃えを段階的に増やす。節目はステージ5・9・13・16(ユーザー承認済み)。
// 星5装備は店に置かない既存方針はそのまま。
const SHOP_ASSORTMENT_TIERS = [5, 9, 13, 16];
// ステージ9〜: とくせいえさ(レア魚が出やすくなる上位のえさ)。通常のえさは5こ10コイン(1こ2コイン)。
// とくせいは1こ6コイン相当(5こ30コイン)で、レア魚の重みが1.8倍になる。
const PREMIUM_BAIT_REFILL_PRICE = 30;
const PREMIUM_BAIT_REFILL_AMOUNT = 5;
const PREMIUM_BAIT_RARE_MULT = 1.8;
// ステージ13〜: けいけんブースト・ゴールド(次の5戦けいけんち3倍)。
// 通常版(5ダイヤで3戦2倍=1戦あたり約1.67ダイヤ)に対し、ゴールドは8ダイヤで5戦3倍(1戦あたり1.6ダイヤ)。
const DIAMOND_EXP_BOOST_GOLD_PRICE = 8;
const EXP_BOOST_GOLD_MULT = 3;
const EXP_BOOST_GOLD_BATTLES = 5;
// ステージ13〜: もういっかい！ゴールド(投げなおしの成功率が15ポイント上がる)。通常版は3ダイヤ。
const DIAMOND_CATCH_INSURANCE_GOLD_PRICE = 5;
const CATCH_INSURANCE_GOLD_BONUS = 0.15;
const SPECIAL_EQUIP_EFFECT_LABELS: Record<string, string> = {
  nutritionEcho: '栄養の余韻：最初の1回は栄養が減らない（協力・みんなと対戦・部屋コード対戦では効かない）', // 2026/12/24修正(周K): 栄養総攻撃が使えない協力・みんなと対戦・部屋コード対戦では発動しない
  // 2026/12/06 追加(装備拡充): 効果つき装備 (EFFECT_EQUIP_DEFS) の効果文。
  // 装備画面・宝箱の表示はこの表を引くので、効果の説明はここに書く。
  // 2026/12/09 変更(星5は最強格): 星5効果品の数値に合わせて文言を更新。
  nutrientBoost: '戦闘開始時、ランダムで栄養素が3つ増える（協力・みんなと対戦・部屋コード対戦では効かない）',
  startAtkBuff: '戦闘開始時、こうげきりょくが2ターン15%上がる（協力・みんなと対戦・部屋コード対戦では効かない）',
  startSpdBuff: '戦闘開始時、すばやさが3ターン20%上がる（協力・みんなと対戦・部屋コード対戦では効かない）',
  regen: 'ラウンド終了時、最大HPの15%とMP8を回復する（協力・部屋コード対戦では効かない）',
  // 2026/12/09 追加(ボスラッシュ20連戦): 制覇報酬マントの継続回復
  // (2026/12/14 星5異次元強化: 星5服の固有回復15%+MP6より一段上のHP18%+MP6。
  //  名前つき星5「のこりびのマント」(20%+MP10)よりは下。合算上限HP25%/MP12の内側)
  gateRegen: 'ラウンド終了時、最大HPの18%とMP6を回復する（協力・部屋コード対戦では効かない）',
  atkDownOnHit: 'こうげき時65%で、てきのこうげきりょくを3ターン50%下げる（協力・部屋コード対戦では効かない）',
};
function getEquipSpecialEffectLabel(effectId: string | undefined | null): string {
  return effectId ? (SPECIAL_EQUIP_EFFECT_LABELS[effectId] || '特別な効果') : '';
}
window.getEquipSpecialEffectLabel = getEquipSpecialEffectLabel;

/* ---------------------------------------------------------
   特技変更装備 (2026/12/06 追加・宝箱と装備の見直し Phase 4)
   装備できる3人 (主人公・タケオ・桜餅) それぞれに1品ずつ、
   「付けている間だけ第1のとくぎが差し替わる」固定装備を用意する。
   ランダム生成には混ぜず、入手は金の宝箱の目玉プール (CHEST_SPECIAL_POOL) と
   試練 (EX) のボス報酬箱だけ。ガチャには入れない。
   解決は getFighterSkillInfo の最優先 (battle-commands.ts)。外せば元の技に戻る。
   対戦 (PvP) には持ち込まない: チーム構築は getFighterSkillInfoForPvp を使う。
   数値の制約: 新技の期待値は元の技の ±15% 以内 (戦闘ログ検証で確認済み)。
   アイテム側は skillChangeKey だけを持ち、技の実体はこの表を参照する
   (セーブに技定義を持たせないので、調整はこの表だけで完結する)。
--------------------------------------------------------- */
interface SkillChangeEquipDef {
  /** セーブ・内部参照用の固定キー (アイテムの skillChangeKey と対応) */
  key: string;
  /** 装備の名前 */
  name: string;
  /** 部位 (頭/服/足) */
  part: EquipPartKey;
  /** レア度 (ステータス補正は getEquipStat の部位スケールから出す) */
  rarity: Rarity;
  /** 効果が発動するキャラ */
  forChara: 'trainer' | 'takeo' | 'sweetPotato';
  /** 表示用のキャラ名 */
  charaName: string;
  /** 金の宝箱の目玉プールに入る最低ステージ (そのキャラ加入後のステージ以降) */
  minStage: number;
  /** 差し替え後の技 */
  skill: SkillDef;
}
const SKILL_CHANGE_EQUIP_DEFS: SkillChangeEquipDef[] = [
  {
    key: 'bravePendant', name: 'ゆうきのペンダント', part: '頭', rarity: 4,
    // 2026/12/09 変更(装備レア度の段階分け): 目玉プールの解禁を 3→5 にした
    forChara: 'trainer', charaName: '主人公', minStage: 5,
    // ゆうきの一撃 (1.3倍/MP8) → 2段攻撃。合計倍率は同じ1.3で、会心率+7%ぶんだけ
    // (2026/12/13 確率標準B: 会心上乗せ 10%→7%)。MP9 で割に合わせる。検証: test_loot_skillgear.js
    skill: {
      role: 'attack', name: 'ゆうきの連撃', dmgMult: 1.3, hits: 2, critChance: 0.07, mpCost: 9,
      effectElement: 'light', motion: 'slash',
      desc: 'てき1体に 光の2段こうげき。会心が 出やすい',
    },
  },
  {
    key: 'bigGameHook', name: '大物の釣り針', part: '服', rarity: 4,
    // 2026/12/09 変更(装備レア度の段階分け): 目玉プールの解禁を 5→7 にした
    forChara: 'takeo', charaName: 'タケオ', minStage: 7,
    // 一本釣りスラッシュ (1.35倍/MP9) → 単体高威力+低確率の足止め。
    // ダメージ期待値は 1.5/1.35 = +11.1% (制約の±15%以内)。足止め 25% は
    // hitRate で判定し、外れてもダメージは当たる。MP12 が追加効果の対価。
    skill: {
      role: 'attack', name: '大物一本釣り', dmgMult: 1.5, mpCost: 12,
      bindTarget: true, hitRate: 0.25,
      effectElement: 'light', motion: 'fishing',
      desc: 'てき1体に 大ダメージ。足止め',
    },
  },
  {
    key: 'matchingRibbon', name: 'おそろいのリボン', part: '頭', rarity: 4,
    // 2026/12/11 変更(入手経路監査): 目玉枠を出せる金の宝箱は村のお礼金箱
    // (実効ステージ最大13) しか無く、minStage14 では入手不能だったため13へ下げた
    forChara: 'sweetPotato', charaName: '桜餅', minStage: 13,
    // みんな応援！ (全体バフ/MP10) → 全体回復への役割転換。
    // 回復量は既存の全体回復 いやしのしずく (最大HPの32%/MP9) の 0.94倍に収め、
    // 「バフを失う代わりに回復できる」選択肢として位置づける。
    skill: {
      role: 'heal', name: 'やさしいお茶会', healPct: 0.30, mpCost: 11,
      effectElement: 'water', motion: 'heal',
      desc: 'みかた全員の HPを 回復する お茶会',
    },
  },
  // 2026/12/06 追加(装備拡充): 各キャラ2品目。いずれも星5で、入手は金の宝箱の
  // 目玉プールのみ (minStage 以降)。
  // 2026/12/09 変更(星5は最強格): 元の技と同等 (±15%) の設計から、星5らしく
  // 一段強い技へ引き上げた。期待値は元の技の約1.25〜1.35倍
  // (検証: test_loot_star5_effects.js / test_equip_rarity_bands.js)。
  {
    key: 'windBandana', name: 'かぜのバンダナ', part: '頭', rarity: 5,
    forChara: 'trainer', charaName: '主人公', minStage: 10,
    // ゆうきの一撃 (1.3倍/MP8) → 威力もデバフも上回る最強格の技。
    // 2026/12/14 変更(星5異次元強化): 1.55倍→2.2倍、デバフ40%・30%減→60%・40%減。
    // ダメージ1.55倍 + 40%で2ターン攻撃力30%ダウン。MP11 が対価。
    // 2026/12/10 変更(阻害の確率化): 攻撃+阻害は付与確率を低めにする方針で 75%→40%。
    skill: {
      role: 'attack', name: 'かぜきり', dmgMult: 2.2, mpCost: 11,
      atkDebuffMult: 0.60, debuffTurns: 2, hitRate: 0.6,
      effectElement: 'nature', motion: 'slash',
      desc: 'てき1体に かぜの こうげき。てきのこうげきりょくを 大きく下げる',
    },
  },
  {
    key: 'danceHappi', name: 'おどるはっぴ', part: '服', rarity: 5,
    forChara: 'takeo', charaName: 'タケオ', minStage: 12,
    // 一本釣りスラッシュ (1.35倍/MP9) → 威力もこんらん率も上回る最強格の技。
    // 2026/12/14 変更(星5異次元強化): 1.5倍→2.1倍、こんらん25%→40%。
    // ダメージ1.5倍 + こんらん25%・2ターン (2026/12/13 確率標準B: 40%→25%)。MP12 が対価。
    skill: {
      role: 'attack', name: 'さかなダンス', dmgMult: 2.1, mpCost: 12,
      confuseChance: 0.40, confuseTurns: 2,
      effectElement: 'water', motion: 'spin',
      desc: 'てき1体に おどりの こうげき。こんらんさせる',
    },
  },
  {
    key: 'hokuhokuHat', name: 'ほくほくの帽子', part: '頭', rarity: 5,
    forChara: 'sweetPotato', charaName: '桜餅', minStage: 15,
    // みんな応援！ (こうげき+25%・会心+15%/2ターン/MP10) → 回復35%+
    // 2026/12/14 変更(星5異次元強化): 回復35%→60%、攻撃+35%→+60%、会心+12%→+20%。
    // 攻撃+35%+会心+12%の最強格の複合技 (2026/12/13 確率標準B)。MP13 が対価。
    skill: {
      role: 'buff', name: 'ほくほくガード', healPct: 0.60, atkBuffMult: 1.60, critBuffPct: 0.20, buffTurns: 3, mpCost: 13,
      effectElement: 'fire', motion: 'buff',
      desc: 'みかた全員の HPを 大きく回復し、こうげきりょくと会心率を 上げる',
    },
  },
];
function getSkillChangeEquipDef(key: string | null | undefined): SkillChangeEquipDef | null {
  if (!key) return null;
  return SKILL_CHANGE_EQUIP_DEFS.find(d => d.key === key) || null;
}
window.getSkillChangeEquipDef = getSkillChangeEquipDef;
window.SKILL_CHANGE_EQUIP_DEFS = SKILL_CHANGE_EQUIP_DEFS;

/** 装備アイテムの「とくぎ変更」ラベル (装備画面などの特殊効果ラベルと同じ枠に出す) */
function getEquipSkillChangeLabel(item: { skillChangeKey?: string } | null | undefined): string {
  const def = getSkillChangeEquipDef(item ? item.skillChangeKey : undefined);
  return def ? `とくぎ変更：${def.skill.name}（${def.charaName}専用・部屋コード対戦では効かない）` : ''; // 2026/12/24修正(周K): 協力スナップショット技・アリーナ自編成では効くため例外は部屋コード対戦だけ
}
window.getEquipSkillChangeLabel = getEquipSkillChangeLabel;

/* ---------------------------------------------------------
   効果つき装備 (2026/12/06 追加・装備拡充)
   ステータス補正だけでなく、戦闘中に効果が発動する固定装備。
   アイテムは effectEquipKey (この表への参照) と specialEffect (効果ID) を持ち、
   効果の実体はこの表の数値で決まる (セーブに効果定義を持たせない)。
   ステータス補正は「効果の価値ぶん」を差し引くため statRarity (星−1) の
   部位スケールで出す。同格のステータス装備と比べて合計の期待値が
   ±15%程度に収まるよう調整済み (検証: test_loot_star5_effects.js)。
   効果の適用は party.ts の EquipEffect 系ヘルパーが行い、本編の戦闘経路
   (battle-ui.ts / battle-commands.ts) からだけ呼ばれる。対戦 (PvP) は
   別エンジンのため効果は持ち込まれない (特技変更装備 Phase 4 と同じ扱い)。
   入手は金の宝箱の目玉プール・ボス再戦宝箱 (BOSS_STAR5_DROP_TABLE)・
   試練 (EX) のボス報酬箱。店とガチャには入れない。
--------------------------------------------------------- */
interface EffectEquipDef {
  /** セーブ・内部参照用の固定キー (アイテムの effectEquipKey と対応) */
  key: string;
  /** 装備の名前 */
  name: string;
  /** 部位 (頭/服/足) */
  part: EquipPartKey;
  /** レア度 (表示と売却価格に使う) */
  rarity: Rarity;
  /** ステータス補正を引く星 (効果の価値ぶんを差し引いた値) */
  statRarity: Rarity;
  /** 効果の識別子 (SPECIAL_EQUIP_EFFECT_LABELS のキーと対応) */
  effectId: 'nutrientBoost' | 'startAtkBuff' | 'startSpdBuff' | 'regen' | 'atkDownOnHit' | 'gateRegen';
  /** 金の宝箱の目玉プールに入る最低ステージ */
  minStage: number;
  /** バフ系: 倍率と持続ターン */
  buffMult?: number;
  buffTurns?: number;
  /** 継続回復: ラウンド終了時に回復する最大HPの割合 */
  regenPct?: number;
  /** 継続回復と一緒に回復するMP (ラウンド終了時) */
  mpRegen?: number;
  /** 栄養素ブースト: 戦闘開始時に増やす栄養素の個数 (既定1) */
  nutrientCount?: number;
  /** 攻撃時デバフ: 発動率・敵の攻撃力倍率・持続ターン */
  debuffChance?: number;
  debuffMult?: number;
  debuffTurns?: number;
}
// 2026/12/09 変更(装備レア度の段階分け・星5は最強格): 星4以上の装備は
// ステータスを差し引かず (statRarity=rarity)、効果はその上に乗せる。
// 2026/12/14 変更(星5異次元強化): 星5効果品をさらに引き上げた
// (回復15%+MP8、攻撃低下65%・50%減、栄養素3個、しんかいのくつ すばやさ2倍)。
// 星4の効果品は目玉プールの解禁ステージを段階分けに合わせた (5→8 / 6→9)。
const EFFECT_EQUIP_DEFS: EffectEquipDef[] = [
  {
    key: 'manpukuHat', name: 'まんぷくの帽子', part: '頭', rarity: 5, statRarity: 5,
    effectId: 'nutrientBoost', minStage: 9, nutrientCount: 3,
  },
  {
    key: 'cheerMantle', name: 'はげましのマント', part: '服', rarity: 4, statRarity: 4,
    effectId: 'startAtkBuff', minStage: 8, buffMult: 1.15, buffTurns: 2,
  },
  {
    key: 'windSocks', name: 'はやてのくつした', part: '足', rarity: 4, statRarity: 4,
    effectId: 'startSpdBuff', minStage: 9, buffMult: 1.2, buffTurns: 3,
  },
  {
    key: 'moistNecklace', name: 'うるおいの首飾り', part: '頭', rarity: 5, statRarity: 5,
    effectId: 'regen', minStage: 11, regenPct: 0.15, mpRegen: 8,
  },
  {
    key: 'stickyApron', name: 'ねばねばエプロン', part: '服', rarity: 5, statRarity: 5,
    effectId: 'atkDownOnHit', minStage: 12, debuffChance: 0.65, debuffMult: 0.50, debuffTurns: 3,
  },
  {
    // 2026/12/10 追加(無限の島): 制覇限定。★5の数値そのまま(statRarity5)+
    // 戦闘開始時のすばやさ大幅アップ(はやてのくつした★4の1.2倍より一段上)。
    // CHEST_SPECIAL_POOL には入れない(店・宝箱・試練では手に入らない)。
    key: 'abyssShoes', name: 'しんかいのくつ', part: '足', rarity: 5, statRarity: 5,
    effectId: 'startSpdBuff', minStage: 17, buffMult: 2.0, buffTurns: 5,
  },
  {
    // 2026/12/09 追加(ボスラッシュ20連戦): 制覇限定。★5の数値そのまま(statRarity5)+継続回復。
    // 2026/12/10 調整: 星5服の固有回復(8%+MP3)が入ったため、制覇限定として
    // 一段上の HP10%+MP3 にした(名前つき星5「のこりびのマント」10%+MP5 よりは下。
    // 合算上限 HP15%/MP8 の内側。期待値検証 test_loot_star5_effects の星5帯 1.15〜2.05 内)。
    // CHEST_SPECIAL_POOL には入れない(店・宝箱・試練では手に入らない)。
    key: 'gateMantle', name: 'おうごんのゲートマント', part: '服', rarity: 5, statRarity: 5,
    effectId: 'gateRegen', minStage: 17, regenPct: 0.18, mpRegen: 6,
  },
];
function getEffectEquipDef(key: string | null | undefined): EffectEquipDef | null {
  if (!key) return null;
  return EFFECT_EQUIP_DEFS.find(d => d.key === key) || null;
}
window.getEffectEquipDef = getEffectEquipDef;
window.EFFECT_EQUIP_DEFS = EFFECT_EQUIP_DEFS;

/* ---------------------------------------------------------
   星4以上の通常装備の固有効果 (2026/12/09 追加・装備レア度の段階分け)
   効果つき装備 (EFFECT_EQUIP_DEFS) と特技変更装備以外の星4・星5装備にも
   部位ごとの固有効果を持たせる。効果はアイテムに保存せず、レア度・部位・
   名前から毎回引く (所持済みの装備にもそのまま付く)。
   星4: 頭=弱点ダメージ+15% / 服=毎ターンHP5%回復 / 足=毎ターンMP+4回復。
   星5: 異次元の強さ (2026/12/14 強化)。頭=弱点ダメージ+70% / 服=HP15%+MP6回復
   (星5の服の「35%でダメージ半減」) / 足=状態異常無効+反撃40%・こうげき力100%ぶん。
   名前つきも同水準 (復活60% / のこりび回復20%+MP10 / 全体攻撃+40%・4ターン)。
   名前つきの星5 (ボス再戦の星5表など) は品目ごとに固有の効果を持つ。
   適用は party.ts の EquipEffect 系ヘルパー (本編の戦闘経路のみ)。
--------------------------------------------------------- */
interface PlainEquipEffect {
  effectId: 'weaknessUp' | 'weaknessUpStrong' | 'regenPlain' | 'regenStrong' | 'mpRegen'
    | 'reviveOnce' | 'statusGuardCounter' | 'partyStartBuff';
  /** 弱点ダメージ倍率 (弱点に当たったときだけ掛ける) */
  weaknessMult?: number;
  /** ラウンド終了時のHP回復割合 (最大HP比) */
  regenPct?: number;
  /** ラウンド終了時のMP回復量 */
  mpRegen?: number;
  /** 復活時のHP割合 (最大HP比) */
  revivePct?: number;
  /** 反撃率と反撃ダメージ倍率 (自分のこうげき力比) */
  counterChance?: number;
  counterMult?: number;
  /** 戦闘開始時の全体バフ */
  buffMult?: number;
  buffTurns?: number;
}
const STAR4_PLAIN_EFFECTS: Record<EquipPartKey, PlainEquipEffect> = {
  '頭': { effectId: 'weaknessUp', weaknessMult: 1.15 },
  '服': { effectId: 'regenPlain', regenPct: 0.05 },
  '足': { effectId: 'mpRegen', mpRegen: 4 },
};
/** 星5部位効果 (頭=追撃・服=ダメージ半減・足=先制) の発動確率。2026/12/14 星5異次元強化で15%→35% (星5だけは確率標準Bの対象外)。表示 (getEquipEffectLabels) と判定 (battle-commands.ts / battle-ui.ts) が同じ定数を使う */
const STAR5_PART_PROC_CHANCE = 0.35;
window.STAR5_PART_PROC_CHANCE = STAR5_PART_PROC_CHANCE;
const STAR5_PLAIN_EFFECTS_BY_PART: Record<EquipPartKey, PlainEquipEffect> = {
  '頭': { effectId: 'weaknessUpStrong', weaknessMult: 1.70 },
  '服': { effectId: 'regenStrong', regenPct: 0.15, mpRegen: 6 },
  '足': { effectId: 'statusGuardCounter', counterChance: 0.4, counterMult: 1.0 },
};
/** 名前つき星5の固有効果 (BOSS_STAR5_DROP_TABLE の品目と振り替え先) */
const STAR5_NAMED_EFFECTS: Record<string, PlainEquipEffect[]> = {
  '再生のマント': [{ effectId: 'reviveOnce', revivePct: 0.6 }],
  'のこりびのマント': [{ effectId: 'regenStrong', regenPct: 0.20, mpRegen: 10 }],
  '船長の黄金帽': [{ effectId: 'partyStartBuff', buffMult: 1.4, buffTurns: 4 }],
  '元帥の黄金肩章': [{ effectId: 'partyStartBuff', buffMult: 1.4, buffTurns: 4 }],
  '氷結のティアラ': [
    { effectId: 'statusGuardCounter', counterChance: 0.4, counterMult: 1.0 },
    { effectId: 'weaknessUpStrong', weaknessMult: 1.70 },
  ],
  '黒フリルのケープ': [{ effectId: 'statusGuardCounter', counterChance: 0.4, counterMult: 1.0 }],
  '番人の氷結マント': [{ effectId: 'statusGuardCounter', counterChance: 0.4, counterMult: 1.0 }],
  'カニの甲羅マント': [{ effectId: 'statusGuardCounter', counterChance: 0.4, counterMult: 1.0 }],
};
/**
 * 通常装備 (効果つき装備・特技変更装備以外) の星4・星5固有効果を引く。
 * 栄養の余韻 (specialEffect) つきの装備も対象 (余韻と併せて付く)。
 */
function getPlainEquipEffects(item: { rarity?: number; part?: string; name?: string; effectEquipKey?: string; skillChangeKey?: string } | null | undefined): PlainEquipEffect[] {
  if (!item || item.effectEquipKey || item.skillChangeKey) return [];
  const part = item.part as EquipPartKey;
  if (item.rarity === 4) {
    const eff = STAR4_PLAIN_EFFECTS[part];
    return eff ? [eff] : [];
  }
  if (item.rarity === 5) {
    const named = item.name ? STAR5_NAMED_EFFECTS[item.name] : undefined;
    if (named) return named;
    const eff = STAR5_PLAIN_EFFECTS_BY_PART[part];
    return eff ? [eff] : [];
  }
  return [];
}
window.getPlainEquipEffects = getPlainEquipEffects;

/** 固有効果1つ分の表示文 (数値入り)。装備画面・宝箱表示が使う */
function plainEquipEffectLabel(eff: PlainEquipEffect): string {
  switch (eff.effectId) {
    case 'weaknessUp': return '弱点ダメージが15%上がる（協力・部屋コード対戦では効かない）'; // 2026/12/24修正(周K): みんなと対戦の自編成では効くため例外は協力・部屋コード対戦
    case 'weaknessUpStrong': return `弱点ダメージが${Math.round(((eff.weaknessMult || 1) - 1) * 100)}%上がる（協力・部屋コード対戦では効かない）`;
    case 'regenPlain': return 'ラウンド終了時、最大HPの5%回復する（協力・部屋コード対戦では効かない）';
    case 'regenStrong': return `ラウンド終了時、最大HPの${Math.round((eff.regenPct || 0) * 100)}%とMP${eff.mpRegen || 0}を回復する（協力・部屋コード対戦では効かない）`;
    case 'mpRegen': return `ラウンド終了時、MPが${eff.mpRegen || 0}回復する（協力・部屋コード対戦では効かない）`;
    case 'reviveOnce': return `戦闘中1回だけ、倒れたときに最大HPの${Math.round((eff.revivePct || 0) * 100)}%で復活する（協力・部屋コード対戦では効かない）`;
    case 'statusGuardCounter': return `状態異常を受けず、攻撃されたとき${Math.round((eff.counterChance || 0) * 100)}%でこうげきりょく${Math.round((eff.counterMult || 0) * 100)}%ぶん反撃する（協力・部屋コード対戦では効かない）`; // 2026/12/24修正(周K): みんなと対戦の自編成では効くため、周Hの「対戦」を部屋コード対戦に特定
    case 'partyStartBuff': return `戦闘開始時、みかた全員のこうげきりょくが${eff.buffTurns || 3}ターン${Math.round(((eff.buffMult || 1) - 1) * 100)}%上がる（協力・みんなと対戦・部屋コード対戦では効かない）`; // 戦闘開始効果は協力・アリーナで適用されない(battle-ui)
    default: return '特別な効果';
  }
}
window.plainEquipEffectLabel = plainEquipEffectLabel;

/** 効果つき装備1品の表示文 (定義の数値から作る。表示と実効果を一致させる) */
function effectEquipDefLabel(def: EffectEquipDef): string {
  switch (def.effectId) {
    case 'nutrientBoost':
      return `戦闘開始時、ランダムで栄養素が${def.nutrientCount || 1}つ増える（協力・みんなと対戦・部屋コード対戦では効かない）`;
    case 'startAtkBuff':
      return `戦闘開始時、こうげきりょくが${def.buffTurns || 2}ターン${Math.round(((def.buffMult || 1) - 1) * 100)}%上がる（協力・みんなと対戦・部屋コード対戦では効かない）`;
    case 'startSpdBuff':
      return `戦闘開始時、すばやさが${def.buffTurns || 3}ターン${Math.round(((def.buffMult || 1) - 1) * 100)}%上がる（協力・みんなと対戦・部屋コード対戦では効かない）`;
    case 'regen':
    case 'gateRegen':
      return `ラウンド終了時、最大HPの${Math.round((def.regenPct || 0) * 100)}%とMP${def.mpRegen || 0}を回復する（協力・部屋コード対戦では効かない）`;
    case 'atkDownOnHit':
      return `こうげき時${Math.round((def.debuffChance || 0) * 100)}%で、てきのこうげきりょくを${def.debuffTurns || 3}ターン${Math.round((1 - (def.debuffMult || 1)) * 100)}%下げる（協力・部屋コード対戦では効かない）`;
    default:
      return getEquipSpecialEffectLabel(def.effectId);
  }
}
window.effectEquipDefLabel = effectEquipDefLabel;

/**
 * 装備1品の効果表示文の一覧 (栄養の余韻・効果つき装備・星4/星5固有効果)。
 * 特技変更装備の「とくぎ変更：…」は getEquipSkillChangeLabel 側で出す。
 */
function getEquipEffectLabels(item: { rarity?: number; part?: string; name?: string; specialEffect?: string; effectEquipKey?: string; skillChangeKey?: string } | null | undefined): string[] {
  if (!item) return [];
  const labels: string[] = [];
  if (item.effectEquipKey) {
    const def = getEffectEquipDef(item.effectEquipKey);
    // 2026/12/14 変更(星5異次元強化・表示の真実): 同じ effectId でも品目ごとに
    // 数値が違う (はやてのくつした★4 と しんかいのくつ★5 等) ため、表示文は
    // 定義の数値から作る。数値を持たない効果は従来の固定文を使う。
    if (def) labels.push(effectEquipDefLabel(def));
  } else if (item.specialEffect) {
    labels.push(getEquipSpecialEffectLabel(item.specialEffect));
  }
  getPlainEquipEffects(item).forEach(eff => labels.push(plainEquipEffectLabel(eff)));
  // 2026/12/09 追加(星5は最強格): 星5の部位ごとの既存効果も表示する
  // 2026/12/13 変更(確率標準B): 各25%→15%。判定側 (battle-commands.ts /
  // battle-ui.ts) と同じ定数 STAR5_PART_PROC_CHANCE から作る
  if (item.rarity === 5 && item.part === '頭') labels.push(`通常攻撃時${Math.round(STAR5_PART_PROC_CHANCE * 100)}%でもう1回こうげきする（協力・部屋コード対戦では効かない）`);
  if (item.rarity === 5 && item.part === '服') labels.push(`攻撃されたとき${Math.round(STAR5_PART_PROC_CHANCE * 100)}%でダメージが半分になる（協力・部屋コード対戦では効かない）`);
  if (item.rarity === 5 && item.part === '足') labels.push(`${Math.round(STAR5_PART_PROC_CHANCE * 100)}%で先制こうどうになる（協力・部屋コード対戦では効かない）`);
  return labels;
}
window.getEquipEffectLabels = getEquipEffectLabels;

/* ---------------------------------------------------------
   雑魚専用装備 (2026/12/06 追加・宝箱と装備の見直し Phase 3)
   種族ごとに1枠だけ開放する「その種の個体だけが付けられる専用装備」。
   汎用の頭/服/足(主人公・タケオ・桜餅専用)とは別枠で、
   ステータス補正は持たず「その種の役割を伸ばす効果」だけを持つ。
   入手は2経路: その種を倒したときのドロップ / 捕獲した個体が持っていることがある。
   実装(所持・付け替え・効果の適用)は party.ts の SignatureEquip 系関数。
   効果量は既存の技・ステータスの ±10〜15% 相当を上限の目安にしている。
--------------------------------------------------------- */
interface SignatureEquipDef {
  /** セーブ・内部参照用の固定キー */
  key: string;
  /** 付けられる種族(ENEMY_TYPES の name。進化後も土台の種族名で判定する) */
  speciesName: string;
  /** 装備の名前 */
  name: string;
  /** 表示アイコン */
  icon: string;
  /** 効果の識別子 (party.ts / battle 系の適用側が参照する) */
  effectId: 'darkSkillUp' | 'bindSticky' | 'healUp' | 'tauntGuard' | 'aoeSkillUp' | 'confuseUp';
  /** プレイヤー向けの効果説明 */
  effectDesc: string;
  /** その種を倒したときのドロップ率 (設計範囲 10〜15%) */
  dropRate: number;
  /** 捕獲した個体が最初から持っている確率 */
  captureHoldRate: number;
}
const SIGNATURE_EQUIP_DEFS: SignatureEquipDef[] = [
  { key: 'cacaoFragment', speciesName: 'チョコドロップ',   name: 'カカオのかけら',   icon: '🍫', effectId: 'darkSkillUp', effectDesc: '闇のとくぎの威力が 少し上がる（協力・部屋コード対戦では効かない）',           dropRate: 0.12, captureHoldRate: 0.15 },
  { key: 'mochiCharm',    speciesName: '大福おばけ',       name: 'もちもちお守り',   icon: '🍡', effectId: 'bindSticky',  effectDesc: '足止め・こうげきダウンの命中率+25%。足止めが長く効くことも（協力・部屋コード対戦では効かない）',       dropRate: 0.12, captureHoldRate: 0.15 },
  { key: 'berryTiara',    speciesName: 'いちごタルト姫',   name: 'ベリーのティアラ', icon: '👑', effectId: 'healUp',      effectDesc: '回復のとくぎの回復量が 少し上がる（協力・部屋コード対戦では効かない）',         dropRate: 0.12, captureHoldRate: 0.15 },
  { key: 'crabMedal',     speciesName: 'カニマン',         name: 'ハサミの勲章',     icon: '🏅', effectId: 'tauntGuard',  effectDesc: '挑発している間、受けるダメージが 少し減る（協力・部屋コード対戦では効かない）', dropRate: 0.12, captureHoldRate: 0.15 },
  { key: 'sauceManual',   speciesName: 'たこやき一舟ボンバー', name: 'ソースの極意書',   icon: '📖', effectId: 'aoeSkillUp',  effectDesc: '全体攻撃のとくぎの威力が 少し上がる（協力・部屋コード対戦では効かない）',       dropRate: 0.12, captureHoldRate: 0.15 },
  { key: 'ankoShuriken',  speciesName: 'たい焼き忍者',     name: 'あんこの手裏剣',   icon: '🥷', effectId: 'confuseUp',   effectDesc: 'こんらんを付ける確率が 少し上がる（協力・部屋コード対戦では効かない）',         dropRate: 0.12, captureHoldRate: 0.15 },
];
function getSignatureEquipDef(key: string | null | undefined): SignatureEquipDef | null {
  if (!key) return null;
  return SIGNATURE_EQUIP_DEFS.find(d => d.key === key) || null;
}
function getSignatureEquipDefForSpecies(speciesName: string | null | undefined): SignatureEquipDef | null {
  if (!speciesName) return null;
  return SIGNATURE_EQUIP_DEFS.find(d => d.speciesName === speciesName) || null;
}
window.getSignatureEquipDef = getSignatureEquipDef;
window.getSignatureEquipDefForSpecies = getSignatureEquipDefForSpecies;
window.SIGNATURE_EQUIP_DEFS = SIGNATURE_EQUIP_DEFS;

/** 専用装備の効果の倍率・加算量 (party.ts の適用ヘルパーが参照する) */
const SIGNATURE_EFFECT_VALUES = {
  darkSkillMult: 1.15,   // 闇技の威力
  aoeSkillMult: 1.10,    // 全体攻撃技の威力
  healMult: 1.15,        // 回復量
  confuseBonus: 0.10,    // こんらん付与率の加算 (上限 0.95。2026/12/13 確率標準B: +15pt→+10pt)
  tauntDamageMult: 0.85, // 挑発中の被ダメージ
  bindStickyChance: 0.35, // 足止めがもう1行動ぶん長引く確率 (2026/12/13 確率標準B: 50%→35%)
};
window.SIGNATURE_EFFECT_VALUES = SIGNATURE_EFFECT_VALUES;

/* ---------------------------------------------------------
   ダイヤの希少化 & ダイヤショップ (2026/08/02 追加・同日改訂。仕様書15シート)
   改訂: 「もういちど!」(敗北救済)は不要とのことで廃止。ダイヤの入手経路も
   宝箱ドロップから「ステージ初回クリア時に1個だけ」に変更(unlockNextStageAndSaveで付与)
--------------------------------------------------------- */
const DIAMOND_SHOP_UNLOCK_STAGE   = 4;    // ステージ4クリアで解放

/**
 * 食材合成屋の解放条件・コスト (2026/08/13 追加)
 * 島の「ガチャの建物」に誰も入れなかった問題への対応として新設。
 * 手持ちの仲間2体を掛け合わせて、ランダムな新しい仲間1体を生み出すミニゲーム。
 * 「ステージ後半くらいに登場させたい」との方針で、9ステージ中7(焼肉のしま)クリアを解放条件にした。
 */
const FUSION_SHOP_UNLOCK_STAGE = 7;   // このステージをクリアすると解放
// 2026/09/02 追加: ISLAND_GROWTH_MILESTONE_B(config.ts上部)は宣言順の都合でこの値を
// リテラル複製している。ズレたまま気づかないと島の広がり方が食材合成屋の解放と
// ずれてしまうため、起動時に一度だけ整合性をチェックしておく。
if (typeof ISLAND_GROWTH_MILESTONE_B !== 'undefined' && ISLAND_GROWTH_MILESTONE_B !== FUSION_SHOP_UNLOCK_STAGE) {
  console.warn(`[config] ISLAND_GROWTH_MILESTONE_B(${ISLAND_GROWTH_MILESTONE_B}) と FUSION_SHOP_UNLOCK_STAGE(${FUSION_SHOP_UNLOCK_STAGE}) がズレています。config.ts内の両方の値を揃えてください。`);
}
const FUSION_COST_COINS        = 80;  // 合成1回あたりのコイン消費
const DIAMOND_CATCH_INSURANCE_PRICE  = 3; // 「もういっかい!」(捕獲保険)の価格(ダイヤ) 2026/12/02刷新: 2→3
// 2026/12/06 削除(ガチャ削除): プレミアムそうびガチャは廃止し、栄養の余韻つき
// 星4装備はダイヤショップの直接購入に置き換えた。星5は店に置かず宝箱側で出す
// 方針(装備拡充)はそのまま。既に所持しているガチャ産の装備はそのまま使える。

/* =========================================================
   レアリティ共通テーブル
   星1:40% / 星2:30% / 星3:18% / 星4:9% / 星5:3%
   (でんぱガチャ・装備ガチャ共通の基準 — 仕様書5-7確定)
========================================================= */
const RARITY_WEIGHTS = [40, 30, 18, 9, 3];
const RARITY_TOTAL   = RARITY_WEIGHTS.reduce((a, b) => a + b, 0); // = 100

/**
 * 重み付きランダムでレアリティ(1〜5)を返す
 * @returns {number} 1〜5
 */
/**
 * 値引きシール個体 (2026/08/02 追加、2026/12/03 半額を追加)
 * フィールドの雑魚敵の一部に、スーパーの値引きシールのような目印がついていることがある。
 * 現実だと「安いけど売れ残り」なのに、このゲームでは逆に「掘り出し物のレア個体」という
 * ひねりのある仕様。捕獲成功時に星5(最高レアリティ)が確定する。
 * 3割引きは経験値3000%、半額はさらにレアで経験値5000%。
 */
const DISCOUNT_STICKER_CHANCE = 0.08; // 雑魚敵の8%につく(ボスにはつけない)
const DISCOUNT_STICKER_EXP_MULT = 30; // 3割引き個体は通常の3000%の経験値
const HALF_PRICE_STICKER_CHANCE = 0.02; // 半額シール個体は雑魚敵の2%につく(ボスにはつけない)
const HALF_PRICE_STICKER_EXP_MULT = 50; // 半額個体は通常の5000%の経験値
/** 値引きシールの種類から経験値倍率を返す(3割引き=30倍、半額=50倍、シール無し=1倍)。2026/12/03 追加。 */
function getDiscountStickerExpMult(e: { isDiscountSticker?: boolean; discountTier?: string } | null | undefined): number {
  if (!e || !e.isDiscountSticker) return 1;
  return e.discountTier === '50' ? HALF_PRICE_STICKER_EXP_MULT : DISCOUNT_STICKER_EXP_MULT;
}
window.getDiscountStickerExpMult = getDiscountStickerExpMult;

function rollRarity(): Rarity {
  let r = Math.random() * RARITY_TOTAL;
  for (let i = 0; i < RARITY_WEIGHTS.length; i++) {
    r -= RARITY_WEIGHTS[i] ?? 0;
    if (r <= 0) return (i + 1) as Rarity;
  }
  return 1;
}

/**
 * 最低保証つきの重み付きランダムでレアリティを返す(値引きシール個体の捕獲など)
 * @param {number} minRarity - このレアリティ以上が確定で出る(1〜5)
 * @returns {number} minRarity〜5
 */
function rollRarityWithFloor(minRarity: Rarity): Rarity {
  const weights = RARITY_WEIGHTS.slice(minRarity - 1);
  const total   = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i] ?? 0;
    if (r <= 0) return (minRarity + i) as Rarity;
  }
  return minRarity;
}

/**
 * 上限つきの重み付きランダムでレアリティを返す (2026/08/04 追加。通常の宝箱用)
 * rollRarityWithFloor()の逆で、maxRarity以下だけの範囲から抽選する。
 * 通常の宝箱=星1・2のみ、黄金の宝箱=フルレンジ、と役割を分けるために追加した。
 * @param {number} maxRarity - この値以下のレアリティのみ出る(1〜5)
 * @returns {number} 1〜maxRarity
 */
function rollRarityCapped(maxRarity: Rarity): Rarity {
  const weights = RARITY_WEIGHTS.slice(0, maxRarity);
  const total   = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i] ?? 0;
    if (r <= 0) return (i + 1) as Rarity;
  }
  return maxRarity;
}

/* =========================================================
   金の宝箱のレア度をステージ進行で段階的にする (2026/12/03 追加・cz デコレ刷新)
   従来は金の宝箱=rollRarity()のフルレンジ(☆1:40%/☆2:30%/☆3:18%/☆4:9%/☆5:3%)で、
   最初のステージでも☆4・☆5が出ていた。ステージが進むほど高いレア度が出やすくする。
   ふつうの宝箱(☆2まで)はそのまま。
   イベントステージ(101・102・104)は13〜16段と同じ扱いにする。
========================================================= */
// 2026/12/09 変更(星5を本当にレアに): ☆5の重みを S5-8:2→1 / S9-12:5→2 /
// S13-16:10→4 に絞った。金の宝箱で装備が出る確率は25%なので、宝箱1個あたりの
// ☆5率は S5-8:0.25% / S9-12:0.5% / S13-16:1.0% になる。
// 2026/12/09 変更(装備レア度の段階分け): 「序盤は☆1〜2がメイン、中盤で☆3、
// ステージ10ぐらいから☆4」に合わせ、☆3・☆4の重みを段階化した。
// ☆5の重み (0/1/2/4) は「星5を本当にレアに」の方針どおり変えていない。
const GOLDEN_CHEST_RARITY_TIERS: Array<{ minStage: number; weights: number[] }> = [
  { minStage: 1, weights: [62, 32, 6, 0, 0] },     // ステージ1〜4: ☆1〜2がメイン、☆3はまれ、☆4は出ない
  { minStage: 5, weights: [34, 34, 31, 0, 1] },    // ステージ5〜8: ☆3がメイン級に、☆4はまだ出ない
  { minStage: 9, weights: [24, 28, 32, 14, 2] },   // ステージ9〜12: ☆3がメイン、☆4が出始める
  { minStage: 13, weights: [14, 22, 28, 32, 4] },  // ステージ13〜16: ☆4がメイン級、☆5はまれ
];
// 2026/12/09 追加(星5を本当にレアに): ボス再戦宝箱の装備1品が星5へ格上げされる確率。
// 従来は2回目の再戦で星5が確定していたため、21ボス×2回で星5が集まってしまっていた。
// 2026/12/09 調整(監査で確定): 15%では再戦7回に1回星5が出て、丁寧な通しプレイで
// 星5が15個以上集まり「ごくまれ」とは言えなかった。また特技変更の星5 3品は金の宝箱
// の目玉だけが経路で、目玉抽選の期待値が約4〜5回のため実質集め切れなかった。
// そこで再戦の抽選プールに特技変更の星5も入れ (maze-generate.ts の
// getBossRematchStar5Pool)、確率は5%にした。名前つき星5は全31品、抽選対象は
// 固定星5の4品を除く27品。プールは所持済みを除くため当たりは常に新規で、
// 全種収集の期待再戦は 27/0.05=540回 (90%点約670回)。天井保証は付けない。
// 調整はこの定数1か所で完結する。
const BOSS_REMATCH_STAR5_CHANCE = 0.05;
function rollGoldenChestRarity(stageNo: number | null | undefined): Rarity {
  const stage = (typeof stageNo === 'number' && Number.isFinite(stageNo)) ? stageNo : 1;
  const effective = stage >= 100 ? 13 : Math.max(1, Math.min(16, stage));
  let tier = GOLDEN_CHEST_RARITY_TIERS[0]!;
  for (const t of GOLDEN_CHEST_RARITY_TIERS) {
    if (effective >= t.minStage) tier = t;
  }
  const weights = tier.weights;
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i] ?? 0;
    if (r <= 0) return (i + 1) as Rarity;
  }
  return 1;
}
window.rollGoldenChestRarity = rollGoldenChestRarity;

/**
 * 宝箱の報酬カテゴリ抽選の重み (2026/12/06 変更・宝箱レア度)
 * 宝箱は「カテゴリを1つだけ引いて、1品だけ出す」方式 (一宝箱には一景品)。
 * レア度はブロンズ/銀/金/ボスの金の4種:
 *  ブロンズ: コイン40 / 消耗アイテム35 / 装備(★2まで)25 (従来のふつうの宝箱)。
 *  銀: 回復薬寄りの消耗アイテム45 / コイン(多め)35 / 装備(★3まで)20。
 *  金: 家具55 / 装備(進行ティア)25 / 目玉(特技変更装備・船パーツ)15 / コイン大5。
 *  ボスの金: 抽選なし。初回クリアは証だけ、再戦時は装備1品 (openChest 側で扱う)。
 * 目玉プールが空の期間は、目玉を引いても装備に合流する。
 * 家具は金の宝箱から出る (全18種・未所持優先。island-decoration.ts の
 * rollChestFurnitureKey)。どうぐやの家具販売はそのまま残す (価格不変)。

 */
const CHEST_LOOT_WEIGHTS = { coin: 40, item: 35, equip: 25 };
const SILVER_CHEST_LOOT_WEIGHTS = { item: 45, coin: 35, equip: 20 };
const GOLDEN_CHEST_LOOT_WEIGHTS = { furniture: 55, equip: 25, special: 15, coin: 5 };
window.CHEST_LOOT_WEIGHTS = CHEST_LOOT_WEIGHTS;
window.SILVER_CHEST_LOOT_WEIGHTS = SILVER_CHEST_LOOT_WEIGHTS;
window.GOLDEN_CHEST_LOOT_WEIGHTS = GOLDEN_CHEST_LOOT_WEIGHTS;

/* =========================================================
   モンスター捕獲時のレアリティ再設計 (2026/08/15 仕様会議⑥)
   旧仕様: rollRarity()による、敵の強さ・種類と完全に無関係な確率抽選
   (★1:40%/★2:30%/★3:18%/★4:9%/★5:3%)。捕獲した個体がボスかどうかも
   一切見ていなかった。
   新仕様: 敵ごとにENEMY_TYPES側で持たせた captureRarityTier に応じて
   レアリティを決める、完全な対応表方式に変更。
     雑魚敵(tierなし/'zako')        → ★1〜2 のランダム
     中ボス/ステージボス('miniboss') → ★3 固定
     島の仲間たち('ally')           → ★4 固定
     おにぎりロード級/最強格('apex') → ★5 固定
   2026/09/03 追記: 「島の仲間たち」はタケオ・桜餅に決定。ただしこの2体は
   ENEMY_TYPES経由の「捕獲」ではなく party.ts 側のストーリー加入関数
   (recruitTakeoPermanently / buildSweetPotatoGuestFighter)で直接パーティに
   加わるため、captureRarityTier: 'ally' の対応表(この仕組み)は経由しない。
   代わりに party.ts 側で rarity: 4 を直接指定して★4を実現している。
   そのため captureRarityTier: 'ally' はENEMY_TYPES内では今も未使用(該当ゼロ)
   のまま — 将来「捕獲」で仲間になる★4モンスターを追加する時のための仕組みとして残す。
   なお宝箱のレア度抽選(rollRarity/rollRarityWithFloor/rollRarityCapped)・値引き
   シール個体(捕獲時★5確定)はこの再設計の対象外で、従来通り。
========================================================= */
function rollMonsterCaptureRarity(enemyType: EnemyTypeLike | null | undefined): Rarity {
  const tier = enemyType && enemyType.captureRarityTier;
  if (tier === 'apex')     return 5;
  if (tier === 'ally')     return 4;
  if (tier === 'miniboss') return 3;
  // 雑魚敵: ★1〜2のランダム(重み付けの指定が無かったため単純な五分五分)
  return Math.random() < 0.5 ? 1 : 2;
}

/* =========================================================
   属性システム (仕様書5-1確定)
   炎・水・自然・闇・光 の基本5属性
========================================================= */

/** 属性キー → 表示名 */
const ELEMENT_NAMES: Record<ElementKey, string> = {
  fire:   '炎',
  water:  '水',
  nature: '自然',
  dark:   '闇',
  light:  '光',
};

/** 属性キー → ボタン背景色 */
const ELEMENT_COLORS: Record<ElementKey, string> = {
  fire:   '#c8361a',
  water:  '#1460b0',
  nature: '#246e2e',
  dark:   '#5a24a0',
  light:  '#b07800',
};

/**
 * 属性相性テーブル (仕様書5-8確定方針)
 * 攻撃側 → { 守備側: ダメージ倍率 }
 *   ×1.5 = こうかはばつぐんだ！
 *   ×0.5 = こうかはいまひとつ…
 *   記載なし = ×1.0 (等倍)
 */
const ELEMENT_AFFINITY: Record<ElementKey, Partial<Record<ElementKey, number>>> = {
  fire:   { nature: 1.5, water:  0.5 },
  water:  { fire:   1.5, nature: 0.5 },
  nature: { water:  1.5, fire:   0.5 },
  dark:   { light:  1.5 },
  light:  { dark:   1.5 },
};

/**
 * 属性こうげき 自属性ボーナス (STAB, 2026/07/24 追加)
 * 「相性不明な相手には通常こうげきが常に安定・無リスクな最適解になる」
 * という問題への対応として、属性こうげきには相性倍率とは別に
 * 固定の自属性ボーナスをかける。
 *   等倍(1.0倍)の相手 → 1.0 × 1.25 = 1.25倍 (通常こうげきより有利)
 *   苦手(0.5倍)の相手 → 0.5 × 1.25 = 0.625倍 (通常こうげきより不利)
 *   得意(1.5倍)の相手 → 1.5 × 1.25 = 1.875倍 (大きく有利)
 * これにより「相性がわからない相手には基本は属性こうげき、
 * 苦手だと分かっている/疑っているときだけ通常こうげきに切り替える」
 * という駆け引きが生まれる。通常こうげきは常に1.0倍のまま(ボーナス無し)。
 */
const ELEMENT_ATK_STAB = 1.25;

/**
 * とくぎ(攻撃系)の基礎威力の底上げ倍率。通常戦闘・対戦で共通の定数。
 * 2026/12/05 変更: 以前は battle-commands.ts の executeSkillAttackCore 内の
 * ローカル定数で、対戦側 (pvp-battle.ts) は 1.3 を複写していた。片方だけ
 * 変わる事故を防ぐため、ここに一本化した。値そのもの (1.3) は変えていない。
 * なお対戦では、この倍率に加えて ELEMENT_ATK_STAB も掛ける (対戦のとくぎは
 * 属性こうげきを兼ねるため。通常戦闘で STAB が付くのは属性こうげき側の式だけ)。
 */
const SKILL_ATTACK_POWER_BONUS = 1.3;

/**
 * 2026/12/21 追加(ユーザー決定): クラーケン大王は通常攻撃・とくぎ・必殺の
 * すべてが全体攻撃。MPなしの通常攻撃まで全体になるため、1体あたりの
 * 威力は単体攻撃より落とす(全体化の代償)。とくぎはMPを使うぶん
 * 通常攻撃より高くする。敵側のとくぎ式には SKILL_ATTACK_POWER_BONUS が
 * 乗らないため、同じ 0.8 でも敵と仲間で実効倍率は異なる。
 * 進化形「深海のクラーケン大王」とEX「怒りのクラーケン大王」は
 * 同じ種族定義(typeRef)を使うため同じ扱いになる。名前での判定は、
 * フラグを持たない旧アリーナ登録スナップショットでも効かせるためのもの。
 */
const ALL_ATTACKS_AOE_NORMAL_MULT = 0.55;
const ALL_ATTACKS_AOE_SKILL_MULT = 0.8;
const ALL_ATTACKS_AOE_DESC = 'とくせい「全攻撃全体」：こうげき・とくぎ・必殺のすべてが全体こうげき（部屋コード対戦では単体）'; // 2026/12/24修正(周K): 協力・みんなと対戦でも全体のため例外を特定
function isAllAttacksAoeType(type: any, typeName?: string): boolean {
  if (type && type.allAttacksAoe) return true;
  const name = typeName || (type && type.name);
  return name === 'クラーケン大王' || name === '深海のクラーケン大王' || name === '怒りのクラーケン大王';
}

/* =========================================================
   バトルコマンド仕様 (2026/07/23 仕様変更)
   旧: ターン属性ローテーション方式(炎→水→自然→闇→光→つかまえる循環)は廃止。
   新: 属性は各キャラ固有のプロパティとして扱う。
       - プレイヤー(主人公): 「つうじょうこうげき」「つかまえる」の2コマンド
       - 仲間(捕獲済み):     「つうじょうこうげき」「[固有属性]こうげき」の2コマンド
       行動は1体ずつキャラを選んで個別に実行するターン制(battle-commands.js参照)
========================================================= */

/* =========================================================
   とくぎ・しんか システム (2026/07/25 修正)
   全キャラ共通の固定レベルで、3つ目のコマンド「とくぎ」が解放される。
   仲間(捕獲したモンスター)は別途しんかレベルで見た目とステータスが強化される。
   (2026/10/08: とくぎ解放はLv.1に変更。しんか(Lv30)の前から手札が増えている状態になる)
   「とくぎで手札が増える → その後しんかでさらに強くなる」という
   段階的な伸びを感じられるようにしている。
   数値はすべて暫定値(たたき台) — バランス調整の余地あり
========================================================= */
// 2026/10/08 設計変更: とくぎは最初(Lv.1)から全キャラが使える。以前はLv.10解放で、序盤の戦闘が
// 「こうげき」「ぼうぎょ」だけの単調な内容になりがちだった。MP(最大30)とMPコストで使いすぎを
// 防ぐ設計なので、Lv.1から使えても強すぎにはならない。
// 値を1にしておけば、レベルアップ時の「とくぎ解放」バッジやUIのロック表示は自然に出なくなる
// (startLevel < 解放Lv が成立しないため)。将来また解放Lvを設ける場合はここだけ変えればよい。
const SKILL_UNLOCK_LEVEL = 1; // とくぎ解放レベル(全キャラ共通)
const EVOLVE_LEVEL       = 30; // モンスターしんかレベル(仲間のみ。プレイヤーはレアリティ成長で対応)

// 進化は「特別な10体」に絞る。ボス・イベント限定キャラは進化対象にしない。
// 既存セーブで既に進化済みの仲間は、fighter.evolved を維持してその姿を表示する。
const EVOLUTION_ALLOWED_NAMES = new Set([
  'チョコドロップ', 'いちごタルト姫', 'たい焼き忍者', 'カニマン', 'まぐろ一太刀',
  'えびフライ兵士', 'ぎょうざ忍者', 'ニワトリ番長', 'プレッツェルの騎士', 'くいしんぼうバゲット',
]);

/**
 * とくぎのMP制 (2026/07/27 追加)
 * 「何度でも技が打てると通常こうげきの意味が薄れる」との要望を受けて追加。
 * MPは戦闘中の通常こうげき/ぼうぎょのたびに少しずつ回復し、とくぎを使うとまとめて消費する。
 * いやしのいずみ(回復地点)でHPと一緒にMPも全回復する。
 */
const SKILL_MP_MAX          = 30; // Lv.1時点の最大MP(基準値)
// 2026/10/08 追加: 最大MPはレベルで伸びる。とくぎをLv.1から使えるようにしたため、レベルが上がっても
// 「とくぎの回数が増えない」と成長を感じにくくなる問題への対応。
// 1レベルあたり +1.5(小数切り捨て): Lv1=30 / Lv10=43 / Lv30=73 / Lv50=103 / Lv100=178。
// とくぎのMPコストは7〜15なので、おおむね「7〜8レベルごとにとくぎ1回ぶん」増える計算。
// HPは1レベル+3〜5、ATKは+1〜2伸びるので、それらと並んで伸びる3つめの成長軸という位置づけ。
const SKILL_MP_PER_LEVEL    = 1.5;
function calcMaxMp(level: number): number {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  // 2026/12/09 追加(家具の効果): 島に置いた家具の最大MPボーナスを土台に足す。
  // レベルアップ時の再計算でも消えず、新規なかまにも最初から乗る。
  const decoMp = (typeof window !== 'undefined' && typeof (window as any).getDecorationBonusApplied === 'function') ? (window as any).getDecorationBonusApplied().mp : 0;
  return SKILL_MP_MAX + Math.floor((lv - 1) * SKILL_MP_PER_LEVEL) + decoMp;
}
// 2026/07/28 変更: こうげき/ぼうぎょでのMP自動回復は廃止。MPは使うたびに減る一方で、
// 回復地点(ボス直前に1箇所だけ)で全回復する以外は戻らない、消費リソースとしての性格を強めた。
// 2026/12/09 変更: 島に戻るとHP・MPが全回復するようになった(openIslandOverlay)。
// MPの消費リソースとしての性格は「1回の探索の中」での駆け引きとして残る。
//
// 2026/12/13 追加(ユーザー指示): とくぎの消費MPもレベル帯に合わせて増やす。
// 最大MPだけがレベルで伸びると、後半はとくぎを何度でも打てて消費リソースの
// 駆け引きが消えるため。10レベルを1帯とし、帯ごとに基礎コストへ +20% ずつ
// 上乗せする (上限 ×3.0)。Lv1〜10 は従来どおり (×1.0) で、Lv11〜20 ×1.2 /
// Lv21〜30 ×1.4 / Lv31〜40 ×1.6 / Lv41〜50 ×1.8 / Lv51〜60 ×2.0 /
// Lv61〜70 ×2.2 / Lv71〜80 ×2.4 / Lv81〜90 ×2.6 / Lv91〜100 ×2.8。
// シミュレーション (基礎コスト9・最大MP=calcMaxMp): 使用回数の目安は
// Lv10 で約4.8回 → Lv30 約5.6回 → Lv56 約6.2回 → Lv90 約7.1回と、
// 序盤は現行に近く、後半でも使えなくならない範囲に収まる
// (変更前は Lv56 約12.4回・Lv90 約18.1回まで増えていた)。
// 協力のMP回復 (毎ターン+6) に対しても、Lv56 の基礎コスト9の技 (消費18) は
// 空から約3ターンで1回打てる水準で、開始時の満タンぶんと合わせて枯渇しない。
// 表示 (とくぎパネル・選択リスト・説明) と判定 (消費・使用可否・協力/対戦/
// アリーナのスナップショット) は、すべてこの定義を通した値だけを使う。
// 技定義側の mpCost は「基礎コスト」として不変で、まねるは記録された技の基礎コストを、使用者のレベル帯で再計算して払う。
const SKILL_MP_COST_BAND_STEP = 0.2; // 10レベル帯ごとの上乗せ率
const SKILL_MP_COST_MAX_MULT  = 3.0; // 倍率の上限 (高レベル帯でも使えなくならないため)
/** 使用者のレベル帯に応じた消費MP倍率 (Lv1〜10 は 1.0) */
function skillMpCostMultForLevel(level: number): number {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  const band = Math.floor((lv - 1) / 10);
  return Math.min(SKILL_MP_COST_MAX_MULT, 1 + band * SKILL_MP_COST_BAND_STEP);
}
/** 基礎コストと使用者のレベルから実際の消費MPを決める (表示と判定の共通定義) */
function skillMpCostForLevel(baseMpCost: number, level: number): number {
  const base = Math.max(0, Math.round(Number(baseMpCost) || 0));
  if (base <= 0) return 0;
  return Math.max(1, Math.round(base * skillMpCostMultForLevel(level)));
}
/**
 * 技定義のコピーにレベル帯の消費MPを反映して返す。
 * 消費量が変わらない帯 (Lv1〜10・基礎コスト0) では元の定義をそのまま返す
 * (ため攻撃の同一性チェック等、既存の参照の扱いを変えないため)。
 */
function withSkillMpCostForLevel<T extends { mpCost: number }>(skill: T | null | undefined, level: number): T | null {
  if (!skill) return null;
  const cost = skillMpCostForLevel(skill.mpCost, level);
  if (cost === skill.mpCost) return skill;
  return { ...skill, mpCost: cost, baseMpCost: (skill as any).baseMpCost ?? skill.mpCost } as T;
}

/**
 * 属性ごとの「とくぎ」定義。
 * プレイヤー側が使うときは「相手(敵)」に、敵側が使うときは「対象(味方1体)」に効果が向く。
 *   dmgMult      : 通常こうげきに対するダメージ倍率
 *   mpCost       : とくぎ使用に必要なMP (2026/07/27 追加)
 *   role         : 技の役割。attack/heal/buff/debuff/revive のいずれか
 *   healPct      : 自分の陣営を最大HPの割合で回復する(水属性)
 *   bindTarget   : 相手を1ターン行動不能にする(自然属性)
 *   atkDebuffMult / debuffTurns : 相手の攻撃力を一定ターン下げる(闇属性)
 *   cleanseSelf  : 自分の陣営にかかった状態変化(束縛・攻撃力低下)をすべて解除する(光属性)
 *   reviveAll / revivePct : たおれた みかた「全員」を最大HPの割合で復活させる(光属性)
 *   atkBuffMult / buffTurns  : みかた全員の こうげき力を一定ターン上げる(火属性)
 *   defBuffMult / buffTurns  : みかた全員の 被ダメージを一定ターン下げる(自然属性)
 *   spdBuffMult / buffTurns  : みかた全員の すばやさを一定ターン上げる(闇属性)
 */
/**
 * 2026/12/11 追加(ユーザー決定): 爆発系の技の自傷ダメージ。
 * だいばくはつ・アツアツ大爆発と、敵の爆発系の通常攻撃
 * (アツアツばくはつ・だいばくはつあくび・あつあつスープばくだん) が対象。
 * 自傷量は使用者の最大HPの割合で、技の使用1回につき1回だけ受ける。
 * 自傷では倒れずHP1で残る (HP1のときは自傷ダメージ0)。
 * 割合ダメージのため属性相性・防御・バフは乗らず、装備反撃・とげの反撃も
 * 発動しない (自傷は反撃の発動経路を通らない)。乱数を使わないため
 * 対戦(PvP)でも両クライアントで結果が一致する。
 * 量はシミュレーションで決めた (scripts/sim-explosion-self-damage.mjs)。
 */
const EXPLOSION_SELF_DAMAGE_PCT = 0.10;
/** 敵の爆発系の通常攻撃名 (moveName)。この攻撃をした敵は自傷を受ける。 */
const EXPLOSION_ENEMY_MOVES: ReadonlySet<string> = new Set([
  'アツアツばくはつ',
  'だいばくはつあくび',
  'あつあつスープばくだん',
]);

/** 爆発の自傷ダメージ量 (最大HPの割合、最低1)。HP1残りの上限は呼び出し側で掛ける。 */
function calcExplosionSelfDamage(maxHp: number | null | undefined, pct: number | null | undefined): number {
  const p = (typeof pct === 'number' && pct > 0) ? pct : 0;
  if (p <= 0) return 0;
  return Math.max(1, Math.round((maxHp || 1) * p));
}

/** 現在HPに対して実際に受ける自傷量。自傷では倒れない (HP1で残る)。 */
function explosionSelfDamageAmount(hp: number, maxHp: number | null | undefined, pct: number | null | undefined): number {
  if (hp <= 1) return 0;
  return Math.min(calcExplosionSelfDamage(maxHp, pct), hp - 1);
}

/** 敵の行動が爆発系かどうかで自傷の割合を返す (技の selfDamagePct が優先)。 */
function enemyExplosionSelfDamagePct(skill: SkillDef | null | undefined, moveName: string | null | undefined): number {
  if (skill && typeof skill.selfDamagePct === 'number' && skill.selfDamagePct > 0) return skill.selfDamagePct;
  if (moveName && EXPLOSION_ENEMY_MOVES.has(moveName)) return EXPLOSION_SELF_DAMAGE_PCT;
  return 0;
}

const ELEMENT_SKILLS: Record<ElementKey, SkillDef> = {
  // 2026/08/03 修正: 「全体攻撃を持つキャラもほしい」という要望を受け、だいばくはつを
  // 全体攻撃(aoe)にした。全員に当たる分、単体特化だった頃よりdmgMultは少し抑えている
  // 2026/08/12 追加: desc = とくぎ選択パネルに表示する効果説明(初見でも何をする技か分かるように)
  // 2026/08/13 調整: 「特技消費量を減らしてほしい」との要望を受け、mpCostを全体的に引き下げ
  // (最大MP30に対し、回復地点を経ずとも2回前後は使える水準まで、おおむね40〜45%減)
  // 2026/08/14 追加: 「とくぎでみんなふっかつ/バフ/はやくなる/かたくなるもほしい」との要望を
  // 受け、既存の5とくぎそれぞれに全体バフ系の効果を1つずつ追加(こうげき力アップ=火,
  // 防御アップ=自然, すばやさアップ=闇, 復活を全員に拡張=光, 全体回復は水のまま強化)。
  // それに伴い、より多機能になった分も含めてmpCostをさらに引き下げた。
  // 2026/08/17: 複数効果を1つの技へ詰め込む方式を廃止し、属性ごとに役割を分担する。
  fire:   { role: 'attack', name: 'だいばくはつ', dmgMult: 1.15, aoe: true, mpCost: 12, explosion: true, selfDamagePct: 0.10, // EXPLOSION_SELF_DAMAGE_PCT と同値 (テストで一致を固定)
            desc: 'てき全員に ばくはつこうげき！ 自分も最大HPの10%のダメージを受ける' },
  // 2026/09/15 修正: 「復活もち・回復もちを増やしたい/特技を全体的にはっきり強くしたい」
  // との要望を受け、基本の回復/復活の数値を底上げ(0.28→0.32 / 0.5→0.55)。
  water:  { role: 'heal', name: 'いやしのしずく', healPct: 0.32, mpCost: 9,
            desc: 'みかた全員のHPを 回復する' },
  nature: { role: 'buff', name: 'みどりのまもり', defBuffMult: 0.7, buffTurns: 3, mpCost: 9,
            desc: 'みかた全員の うけるダメージを 3ターンへらす' },
  dark:   { role: 'debuff', name: 'のろいのことば', atkDebuffMult: 0.6, debuffTurns: 2, hitRate: 0.85, mpCost: 9,
            desc: 'てきの こうげきりょくを 2ターン下げる' },
  // 2026/08/03 修正: 「特技で復活できるキャラもほしい」という要望を受け、
  // せいなるひかりに復活効果(revivePct)を追加。
  // 2026/08/14 修正: 「みんなふっかつがほしい」との要望を受け、たおれている1人だけでなく
  // 全員をまとめて復活させる(reviveAll)ように拡張した。
  light:  { role: 'revive', name: 'せいなるひかり', revivePct: 0.55, reviveAll: true, mpCost: 13,
            desc: 'たおれた みかた全員を HP55%で復活させる' },
};

/* 仲間になったキャラ専用の技台帳。属性ではなく、種族名ごとに役割を決める。 */
const ALLY_SKILL_PROFILES: Record<string, SkillDef> = {
  // ステージ1〜3は、初めて仲間にした人でも役割を理解しやすいよう単体中心にする。
  'チョコドロップ':       { role: 'attack', name: 'チョコショット', dmgMult: 1.15, mpCost: 7, effectElement: 'dark', motion: 'spin', desc: 'てき1体に 闇のこうげき' },
  // 2026/12/03 追加(dq): 板チョコ。かたいチョコの板でたたく(敵側の通常攻撃名は「チョコパンチ」)。
  // 2026/12/11 変更(キャラ強さ調整): 背水の一撃に差し替え。HPが低いほど威力が上がる。
  '板チョコ':           { role: 'attack', name: '背水チョコレートパンチ', desperate: true, mpCost: 7, effectElement: 'dark', motion: 'smash', desc: '自分のHPが 低いほど 威力が上がる一撃' },
  // 2026/09/13 修正: 「支援役を増やしたい」との要望で攻撃役→回復役に変更
  // (序盤唯一の回復役だったいちごタルト姫より前、ステージ1から回復技を使えるように)
  // 2026/12/11 変更(キャラ強さ調整): 単体回復の最大級(45%)に引き上げ、単体回復系の重なりを解消。
  'ドーナツリング':     { role: 'heal', name: 'ドーナツヒール', healPct: 0.45, target: 'single', targetKind: 'alive', mpCost: 7, effectElement: 'water', motion: 'heal', desc: '選んだ みかた1人のHPを 大きく回復' },
  // 2026/12/11 変更(キャラ強さ調整): 回復+会心率アップで単体回復系と差別化。
  'いちごタルト姫':     { role: 'heal', name: 'いちごケア', healPct: 0.4, critBuffPct: 0.09, buffTurns: 2, target: 'single', targetKind: 'alive', mpCost: 8, effectElement: 'water', motion: 'heal', desc: '選んだ みかた1人のHPを 回復し、2ターン会心率も少し上げる' },
  // 2026/12/11 変更(キャラ強さ調整): 単体防御バフを軽い全体ガードへ変更(役割の穴を埋める)。
  '抹茶ロール':         { role: 'buff', name: 'おちゃのまもり', defBuffMult: 0.85, buffTurns: 3, target: 'all', mpCost: 8, effectElement: 'nature', motion: 'buff', desc: 'みかた全員の うけるダメージを 3ターンへらす' },
  // 2026/09/15 修正: 「攻撃技を減らして、デバッファ/ヒーラー/アタッカーを均等くらいに
  // したい」との要望を受け、攻撃役(全体的に多かった)からデバッフ役へ変更。
  // 2026/09/15 追加修正: 3体とも「単体・こうげき力ダウン・2ターン」で中身が同じに
  // なっていた(「バリエーションがほしい」との指摘)ため、既存のbindTarget(1ターン
  // 行動不能。敵側の技では前から使われていたが、みかたの技では未使用だった)を使い、
  // 3体それぞれ役割がはっきり違う「純粋な足止め/バースト型/持続型」に描き分けた。
  // 純粋な足止め型: こうげき力は下げず、1ターン確実に動きを止める(もちもちして絡みつく)。
  // 2026/12/11 変更(キャラ強さ調整): 拘束を2ターンへ。2026/12/13 確率標準Bで必中→85%。
  '大福おばけ':         { role: 'debuff', name: 'もちもちバインド', bindTarget: true, bindTurns: 2, hitRate: 0.85, target: 'single', mpCost: 7, effectElement: 'dark', motion: 'debuff', desc: 'てき1体を 2ターン うごけなくする' },
  // バースト型: 足止め(1ターン)+ こうげき力ダウンを同時にかける、短時間で強く出る型。
  // 忍者らしい幻惑・撹乱のイメージ。
  // 2026/10/13 修正: こうげきダウンを1→2ターンに。「使ったターンも数える」ため1だと、敵が先に動く場面で空振りしていた(足止めは1ターンのまま)
  // 2026/12/11 変更(キャラ強さ調整): 背水の一撃に差し替え(進化後は奥義・極上小倉乱舞のまま)。
  'たい焼き忍者':       { role: 'attack', name: '背水の一閃', desperate: true, mpCost: 8, effectElement: 'fire', motion: 'slash', desc: '自分のHPが 低いほど 威力が上がる一撃' },
  // 持続型: 足止めはせず、こうげき力ダウンをじっくり長く効かせる型。
  // デミグラスソースが目にしみるイメージで、なみだ目状態を長引かせる。
  'ハンバーグ小僧':     { role: 'debuff', name: 'なみだのオニオンソース', atkDebuffMult: 0.75, debuffTurns: 4, hitRate: 0.85, target: 'single', mpCost: 8, effectElement: 'fire', motion: 'debuff', angerChance: 0.25, angerTurns: 2, desc: 'てき1体の こうげきりょくを 長く下げる。おこらせる' },
  'はなみ団子三兄弟': { role: 'buff', name: 'だんごステップ', spdBuffMult: 1.3, buffTurns: 2, target: 'single', targetKind: 'alive', mpCost: 7, effectElement: 'nature', motion: 'buff', desc: '選んだ みかた1人を 2ターン速くする' },
  // 2026/12/11 変更(キャラ強さ調整): 回復40%+状態異常解除で単体回復系と差別化(状態異常解除は役割の穴)。
  'いちごスライム':     { role: 'heal', name: 'ベリーしずく', healPct: 0.4, cleanse: 'target', target: 'single', targetKind: 'alive', mpCost: 8, effectElement: 'water', motion: 'heal', desc: '選んだ みかた1人のHPを 回復し、状態異常も治す' },
  // 2026/09/13 修正: 名前どおりの「鎧武者」らしい盾役に変更(攻撃役→挑発役)
  // 2026/12/11 変更(キャラ強さ調整): 挑発+反撃の構えに強化(カニマンのかばうと役割を分ける)。
  'パイナップル鎧武者': { role: 'taunt', name: 'とげとげのかまえ', tauntTurns: 3, selfDefBuffMult: 0.55, counterTurns: 3, counterMult: 0.7, mpCost: 9, effectElement: 'nature', motion: 'guard', desc: '3ターン てきの こうげきを ひきつけ、守りも上がり、反撃する' },
  // 2026/12/11 変更(キャラ強さ調整): まねるに差し替え(妖精のまねっこ)。
  'ぶどう妖精トリオ':   { role: 'attack', name: '妖精のまねっこ', mimic: true, mpCost: 0, effectElement: 'dark', motion: 'spin', desc: '一番おそく、敵のとくぎをまねる（MPはその技の分）' },
  // 2026/09/13 修正: 「挑発(ヘイト獲得)の盾役がほしい」との要望で攻撃役→盾役に変更
  // 2026/12/11 変更(キャラ強さ調整): かばう(全員型)に差し替え。挑発はパイナップル鎧武者が担う。
  // 2026/12/14 仕様変更: 進化前のかばうは反撃なし(進化後のビッグクローで反撃が付く)。
  'カニマン':           { role: 'buff', name: 'ハサミの盾', coverTurns: 2, coverMult: 0.7, mpCost: 9, effectElement: 'water', motion: 'guard', desc: '2ターン、みかた全員をかばう（全体も自分に集まる）' },
  // 2026/12/11 変更(キャラ強さ調整): 回復40%+MP回復小で単体回復系と差別化(MP補給は役割の穴)。
  'さけにぎり坊や':     { role: 'heal', name: 'あぶりサーモンケア', healPct: 0.4, mpRestore: 6, target: 'single', targetKind: 'alive', mpCost: 8, effectElement: 'water', motion: 'heal', desc: '選んだ みかた1人のHPとMP6を 回復' },
  // 2026/09/15 修正: 「復活もち・回復もちを増やしたい」との要望。進化後(岩塩の聖騎士
  // プレッツェル)が単体たかい確率で復活させる専用アタッカーだったのに対し、
  // 進化前はデフォルト(水属性→全体回復)任せで無名の技だった。進化後の“復活役”という
  // アイデンティティを進化前から一貫させるため、進化前から単体復活の専用技を持たせる。
  // (0.35→進化後0.85で、育てるほど復活率が上がる分かりやすい成長曲線にもなる)
  'プレッツェルの騎士': { role: 'revive', name: 'ソルティレスキュー', revivePct: 0.35, target: 'single', targetKind: 'fainted', mpCost: 10, effectElement: 'water', motion: 'revive', desc: 'たおれた みかた1人を HP35%で復活' },
  // 2026/12/11 変更(キャラ強さ調整+自傷): 倍率1.1+やけど付与で差別化し、爆発の反動(最大HPの10%)も受ける。
  'たこやき一舟ボンバー':   { role: 'attack', name: 'アツアツ大爆発', dmgMult: 1.1, aoe: true, mpCost: 11, effectElement: 'fire', motion: 'smash', explosion: true, burnChance: 0.18, burnTurns: 2, burnPct: 0.05, selfDamagePct: 0.10, desc: 'てき全員に大爆発。自分も最大HP10%のダメージ。やけどさせる' },
  // 2026/10/08 修正: 説明は「会心を狙う一撃」なのに会心率が一切かからない普通の高威力技だった。
  // 会心率+30%を実装し、そのぶん基礎威力を1.65→1.4に下げた(期待ダメージはほぼ同じ=1.69。
  // 「安定して強い」から「当たれば大きい賭け」の性格に変えた)
  'まぐろ一太刀':       { role: 'attack', name: '大トロいっせん', dmgMult: 1.4, critChance: 0.2, mpCost: 11, effectElement: 'dark', motion: 'slash', glareChance: 0.15, glareTurns: 1, desc: '単体に 会心を狙う一撃。にらんで うごけなくする' },
  // 2026/12/11 変更(キャラ強さ調整): すばやさアップを併せ、さくさく大応援との上位互換関係を解消。
  'えびフライ兵士':     { role: 'buff', name: 'えびフライ号令', atkBuffMult: 1.3, spdBuffMult: 1.15, buffTurns: 3, target: 'all', mpCost: 11, effectElement: 'fire', motion: 'buff', desc: 'みかた全員の こうげきりょくと すばやさを 3ターン上げる' },
  'いくらの大群':       { role: 'buff', name: 'つぶつぶきらめき', critBuffPct: 0.11, buffTurns: 3, target: 'all', mpCost: 9, effectElement: 'nature', motion: 'buff', desc: 'みかた全員の 会心率を 3ターン上げる' },
  // ステージ7以降は、範囲・威力・持続ターンを伸ばして戦術の幅を広げる。
  // 2026/12/11 変更(キャラ強さ調整): すばやさダウンを併せ、静かな大祈り(長期・強力)と差別化。
  'ぎょうざ忍者':       { role: 'debuff', name: 'にんにく煙幕・大', atkDebuffMult: 0.6, spdDebuffMult: 0.75, debuffTurns: 3, hitRate: 0.75, target: 'all', mpCost: 10, effectElement: 'fire', motion: 'debuff', poisonChance: 0.25, poisonTurns: 3, poisonPct: 0.06, desc: 'てき全員の こうげきりょくと すばやさを 3ターン下げる。どくにする' },
  'ニワトリ番長':       { role: 'attack', name: 'ニワトリ大旋回', dmgMult: 1.18, aoe: true, mpCost: 12, effectElement: 'fire', motion: 'smash', angerChance: 0.22, angerTurns: 2, desc: 'てき全員に 強烈なこうげき。おこらせる' },
  'うでぐるぐるソーセージ': { role: 'buff', name: 'ぐるぐるガード・極', defBuffMult: 0.65, buffTurns: 5, target: 'all', mpCost: 11, effectElement: 'fire', motion: 'buff', desc: 'みかた全員を 5ターン守る' },
  'しゃぶしゃぶゆらり': { role: 'heal', name: 'ゆらゆら大回復', healPct: 0.62, target: 'single', targetKind: 'alive', mpCost: 11, effectElement: 'water', motion: 'heal', desc: '選んだ みかた1人を 大回復' },
  // 2026/09/15 修正: 「回復もちを増やしたい」との要望で攻撃役(全体攻撃)→回復役に変更。
  // バターのやわらかいイメージを活かし、全体こうげきの数はたこやき/ニワトリ番長で
  // まだ確保できているため、こちらを支援側へ回す。
  // 2026/12/11 変更(キャラ強さ調整): 回復40%+ぼうぎょアップ小で単体回復系と差別化。
  'くるくるクロワッサン': { role: 'heal', name: 'バターのぬくもり', healPct: 0.4, defBuffMult: 0.85, buffTurns: 2, target: 'single', targetKind: 'alive', mpCost: 8, effectElement: 'fire', motion: 'heal', desc: '選んだ みかた1人のHPを 回復し、2ターン守る' },
  'メロンパンぼうや':   { role: 'buff', name: 'さくさく大応援', atkBuffMult: 1.32, buffTurns: 4, target: 'all', mpCost: 11, effectElement: 'light', motion: 'buff', desc: 'みかた全員の こうげきりょくを 4ターン上げる' },
  'あんぱん地蔵':       { role: 'debuff', name: '静かな大祈り', atkDebuffMult: 0.5, debuffTurns: 4, hitRate: 0.75, target: 'all', mpCost: 12, effectElement: 'dark', motion: 'debuff', poisonChance: 0.2, poisonTurns: 3, poisonPct: 0.06, desc: 'てき全員の こうげきりょくを 4ターン下げる。どくにする' },
  'くいしんぼうバゲット': { role: 'attack', name: 'ばくばく大行進', dmgMult: 1.65, mpCost: 12, effectElement: 'nature', motion: 'jump', desc: '単体に とても強いこうげき' },
  // 2026/12/11 追加(キャラ強さ調整): 属性技共有の通常種への専用とくぎ(付随効果・MP・倍率で差別化)。
  'シャーベットの精':   { role: 'heal', name: 'シャーベットシャワー', healPct: 0.35, target: 'all', targetKind: 'alive', mpCost: 9, effectElement: 'water', motion: 'heal', desc: 'みかた全員のHPを 回復する' },
  'ブルーチーズの精':   { role: 'heal', name: 'ブルーチーズの香り', healPct: 0.3, cleanse: 'all', target: 'all', targetKind: 'alive', mpCost: 10, effectElement: 'water', motion: 'heal', desc: 'みかた全員のHPを 回復し、状態異常も治す' },
  '杏仁豆腐の精':       { role: 'heal', name: '杏仁の甘い香り', healPct: 0.3, mpRestore: 3, target: 'all', targetKind: 'alive', mpCost: 10, effectElement: 'water', motion: 'heal', desc: 'みかた全員のHPとMP3を 回復する' },
  'するめん':           { role: 'heal', name: 'するめんのうまみ', healPct: 0.28, defBuffMult: 0.9, buffTurns: 2, target: 'all', targetKind: 'alive', mpCost: 9, effectElement: 'water', motion: 'heal', desc: 'みかた全員のHPを 回復し、2ターン守る' },
  'ソフトクリームの精': { role: 'heal', name: 'ソフトクリームシャワー', healPct: 0.3, target: 'all', targetKind: 'alive', mpCost: 8, effectElement: 'water', motion: 'heal', desc: 'みかた全員のHPを 回復する' },
  'いちごかき氷の精':   { role: 'heal', name: 'いちごかき氷シャワー', healPct: 0.26, spdBuffMult: 1.15, buffTurns: 2, target: 'all', targetKind: 'alive', mpCost: 9, effectElement: 'water', motion: 'heal', desc: 'みかた全員のHPを 回復し、2ターン速くする' },
  '梅干しの精':         { role: 'attack', name: '梅干しボム', dmgMult: 1.15, aoe: true, mpCost: 12, effectElement: 'fire', motion: 'smash', angerChance: 0.2, angerTurns: 2, desc: 'てき全員に こうげき。おこらせる' },
  '小籠包ボム':         { role: 'attack', name: '小籠包ボム・大', dmgMult: 1.25, aoe: true, mpCost: 13, effectElement: 'fire', motion: 'smash', explosion: true, desc: 'てき全員に 強烈なこうげき' },
  '期限切れ缶づめ兵':   { role: 'attack', name: '期限切れスープ缶', dmgMult: 1.1, aoe: true, mpCost: 11, effectElement: 'fire', motion: 'smash', poisonChance: 0.2, poisonTurns: 3, poisonPct: 0.06, desc: 'てき全員に こうげき。どくにする' },
  'キャンディツイスト': { role: 'attack', name: 'キャンディツイスト', dmgMult: 1.15, aoe: true, mpCost: 12, effectElement: 'fire', motion: 'spin', confuseChance: 0.15, confuseTurns: 2, desc: 'てき全員に こうげき。こんらんさせる' },
  '干し柿ゴーレム':     { role: 'buff', name: '干し柿の守り', defBuffMult: 0.65, buffTurns: 3, target: 'all', mpCost: 10, effectElement: 'nature', motion: 'buff', desc: 'みかた全員の うけるダメージを 3ターンへらす' },
  '期限切れ卵兵':       { role: 'buff', name: '卵兵の号令', defBuffMult: 0.7, atkBuffMult: 1.1, buffTurns: 3, target: 'all', mpCost: 10, effectElement: 'nature', motion: 'buff', desc: 'みかた全員を 3ターン守り、こうげきりょくも少し上げる' },
  '期限切れおべんとう兵': { role: 'debuff', name: '期限切れのにおい', spdDebuffMult: 0.7, debuffTurns: 3, hitRate: 0.75, target: 'all', mpCost: 10, effectElement: 'dark', motion: 'debuff', confuseChance: 0.15, confuseTurns: 2, desc: 'てき全員の すばやさを 3ターン下げる。こんらんさせる' },
  // 2026/12/11 追加(キャラ強さ調整): 栄養を増やすとくぎ(ユーザー案)。1戦闘にパーティ全体で1回まで。
  '麹の精':             { role: 'buff', name: '発酵のめぐみ', nutritionGain: 1, mpCost: 14, effectElement: 'nature', motion: 'buff', desc: '栄養を 1つ増やす（1戦闘に 1回まで）' },
  // 2026/12/11 追加(キャラ強さ調整): 全員復活の絞り込み(マカロンの精は軽い全員復活へ)。
  'マカロンの精':       { role: 'revive', name: 'マカロンの祈り', revivePct: 0.2, reviveAll: true, mpCost: 11, effectElement: 'light', motion: 'revive', desc: 'たおれた みかた全員を HP20%で復活させる' },
  'シュークリームぼうず': { role: 'revive', name: 'シュークリームレスキュー', revivePct: 0.5, healPct: 0.2, target: 'single', targetKind: 'fainted', mpCost: 10, effectElement: 'light', motion: 'revive', desc: 'たおれたみかた1人をHP50%で復活＋傷ついたみかた1人を少し回復' },
  // 2026/12/11 追加(キャラ強さ調整): ボス級の第2のとくぎ(属性技の共有を解消し専用化)。
  'ダークモンブラン':   { role: 'debuff', name: '闇のモンブラン・ヴェール', atkDebuffMult: 0.6, debuffTurns: 3, hitRate: 0.75, target: 'all', lifestealPct: 0.08, mpCost: 11, effectElement: 'dark', motion: 'debuff', desc: 'てき全員の こうげきりょくを 3ターン下げる。自分のHPも少し回復する' },
  'マロンライダー':     { role: 'debuff', name: 'むきぐり旋風', atkDebuffMult: 0.6, spdDebuffMult: 0.8, debuffTurns: 3, hitRate: 0.75, target: 'all', mpCost: 11, effectElement: 'dark', motion: 'debuff', desc: 'てき全員の こうげきりょくと すばやさを 3ターン下げる' },
  'カニロード':         { role: 'debuff', name: '深海の威圧', defDebuffMult: 1.4, debuffTurns: 3, hitRate: 0.75, target: 'all', mpCost: 11, effectElement: 'dark', motion: 'debuff', desc: 'てき全員の ぼうぎょりょくを 3ターン下げる' },
  'カニ衛兵隊長・壱':   { role: 'buff', name: '衛兵の盾号令', coverTurns: 2, coverMult: 0.7, counterTurns: 2, counterMult: 0.7, selfDefBuffMult: 0.65, mpCost: 10, effectElement: 'dark', motion: 'guard', desc: '2ターン、みかた全員をかばう（全体も自分に集まる）。守りが上がり攻撃のたび反撃する' },
  '羊羹将軍':           { role: 'debuff', name: '羊羹の重圧', atkDebuffMult: 0.6, defDebuffMult: 1.3, debuffTurns: 3, hitRate: 0.85, target: 'single', mpCost: 10, effectElement: 'dark', motion: 'debuff', desc: 'てき1体の こうげきりょくと ぼうぎょりょくを 3ターン下げる' },
  'おにぎりロード':     { role: 'attack', name: 'おにぎり大行進', dmgMult: 1.3, aoe: true, mpCost: 12, effectElement: 'dark', motion: 'smash', angerChance: 0.2, angerTurns: 2, desc: 'てき全員に おにぎりの大行進。おこらせる' },
  '溶岩ステーキ王':     { role: 'attack', name: '溶岩ステーキ・グリル', dmgMult: 1.2, aoe: true, mpCost: 12, effectElement: 'fire', motion: 'smash', burnChance: 0.25, burnTurns: 3, burnPct: 0.06, desc: 'てき全員に 灼熱のこうげき。やけどさせる' },
  'ココナッツ大将軍':   { role: 'buff', name: 'ココナッツの王命', defBuffMult: 0.75, atkBuffMult: 1.15, buffTurns: 3, target: 'all', mpCost: 10, effectElement: 'nature', motion: 'buff', desc: 'みかた全員を 3ターン守り、こうげきりょくも少し上げる' },
  // 2026/12/11 追加(キャラ強さ調整): ムキムキマンの専用とくぎ(第2のとくぎ)。筋肉で全員を鼓舞する。
  'ムキムキマン': { role: 'buff', name: 'ムキムキ筋肉増強', atkBuffMult: 1.3, buffTurns: 3, target: 'all', mpCost: 11, effectElement: 'fire', motion: 'buff', desc: 'みかた全員の こうげきりょくを 3ターン あげる。筋肉は裏切らない' },
  'カニ衛兵隊長・参':   { role: 'buff', name: '衛兵の進軍号令', defBuffMult: 0.7, spdBuffMult: 1.15, buffTurns: 3, target: 'all', mpCost: 10, effectElement: 'nature', motion: 'buff', desc: 'みかた全員を 3ターン守り、すばやさも少し上げる' },
  '毒きのこ':         { role: 'buff', name: '毒きのこの加護', defBuffMult: 0.65, buffTurns: 4, target: 'all', mpCost: 11, effectElement: 'nature', motion: 'buff', desc: 'みかた全員の うけるダメージを 4ターンへらす' },
  'ケガ二マン':         { role: 'heal', name: 'ケガ二マンの手当て', healPct: 0.38, target: 'all', targetKind: 'alive', mpCost: 10, effectElement: 'water', motion: 'heal', desc: 'みかた全員のHPを 大きく回復する' },
  'うに大王':           { role: 'heal', name: 'うに大王の恵み', healPct: 0.35, target: 'all', targetKind: 'alive', mpCost: 9, effectElement: 'water', motion: 'heal', desc: 'みかた全員のHPを 回復する' },
  '冷凍庫の番人':       { role: 'heal', name: '冷凍庫の恵み', healPct: 0.38, target: 'all', targetKind: 'alive', mpCost: 10, effectElement: 'water', motion: 'heal', desc: 'みかた全員のHPを 大きく回復する' },
  // 2026/12/13 変更(ユーザー指示): 捕獲できるボスにもう1体まねる。回復系ボス
  // (うに大王・冷凍庫の番人等)と重なっていたあおカニ大王をまねる役に差し替え。
  'あおカニ大王':       { role: 'attack', name: 'うらみのまねっこ', mimic: true, mpCost: 0, effectElement: 'water', motion: 'spin', desc: '一番おそく、敵のとくぎをまねる（MPはその技の分）' },
  'カニ衛兵隊長・弐':   { role: 'heal', name: '衛兵の手当て', healPct: 0.36, target: 'all', targetKind: 'alive', mpCost: 9, effectElement: 'water', motion: 'heal', desc: 'みかた全員のHPを 回復する' },
  '大あくびフランスパン将軍': { role: 'attack', name: '大あくびの大爆発', dmgMult: 1.2, aoe: true, mpCost: 12, effectElement: 'fire', motion: 'smash', explosion: true, confuseChance: 0.18, confuseTurns: 2, desc: 'てき全員に 大爆発。こんらんさせる' },
  '龍のひげ飴の精':     { role: 'attack', name: '龍のひげ飴・大渦', chargeMult: 1.8, aoe: true, mpCost: 13, effectElement: 'fire', motion: 'spin', desc: '1ターンためて、てき全員に 大ダメージ' },
  'バースデーケーキ王': { role: 'revive', name: 'バースデーリザレクト', revivePct: 0.7, target: 'single', targetKind: 'fainted', mpCost: 11, effectElement: 'light', motion: 'revive', desc: 'たおれた みかた1人を HP70%で復活させる' },
  'カビカビ船長':       { role: 'attack', name: 'カビ砲弾', dmgMult: 1.25, aoe: true, mpCost: 12, effectElement: 'fire', motion: 'smash', explosion: true, poisonChance: 0.22, poisonTurns: 3, poisonPct: 0.06, desc: 'てき全員に カビ砲弾。どくにする' },
  '海の精霊':           { role: 'attack', name: 'うつし身の波', mimic: true, mpCost: 0, effectElement: 'water', motion: 'spin', desc: '一番おそく、敵のとくぎをまねる（MPはその技の分）' },
  // 2026/12/14 追加(仲間化): 裏ボス2体の第2のとくぎと、Mint新種4体の専用とくぎ。
  'おこげ龍':           { role: 'attack', name: 'うねる飴の爪', dmgMult: 1.45, critChance: 0.15, mpCost: 12, effectElement: 'fire', motion: 'slash', burnChance: 0.2, burnTurns: 2, burnPct: 0.06, desc: '単体に 会心を狙う一撃。やけどさせる' },
  'ロックゴーレム':     { role: 'buff', name: '岩盤のかばい手', coverTurns: 2, coverMult: 0.6, counterTurns: 2, counterMult: 0.7, selfDefBuffMult: 0.6, mpCost: 11, effectElement: 'nature', motion: 'guard', desc: '2ターン、みかた全員をかばう（全体も自分に集まる）。守りが上がり攻撃のたび反撃する' },
  'ゆでたまご兄弟':     { role: 'heal', name: 'ぷりぷりエッグケア', healPct: 0.48, target: 'single', targetKind: 'alive', mpCost: 8, effectElement: 'light', motion: 'heal', desc: '選んだ みかた1人のHPを 大きく回復' },
  'チーズケーキの精':     { role: 'heal', name: 'とろけるチーズの香り', healPct: 0.3, cleanse: 'all', target: 'all', targetKind: 'alive', mpCost: 10, effectElement: 'light', motion: 'heal', desc: 'みかた全員のHPを 回復し、状態異常も治す' },
  'バタークロワッサンぼうや': { role: 'buff', name: 'バターの香り号令', atkBuffMult: 1.28, spdBuffMult: 1.12, buffTurns: 3, target: 'all', mpCost: 10, effectElement: 'fire', motion: 'buff', desc: 'みかた全員の こうげきりょくと すばやさを 3ターン上げる' },
  'アボカドの精':         { role: 'buff', name: 'もりもりグリーンガード', defBuffMult: 0.72, buffTurns: 3, target: 'all', mpCost: 9, effectElement: 'nature', motion: 'buff', desc: 'みかた全員の うけるダメージを 3ターンへらす' },
  // 2026/12/17 追加: GLB素材6点の新種3体の専用とくぎ。
  'かがみもちさま':       { role: 'buff', name: '新年のめでたい号令', atkBuffMult: 1.25, defBuffMult: 0.85, buffTurns: 3, target: 'all', mpCost: 9, effectElement: 'light', motion: 'buff', desc: 'みかた全員の こうげきりょくを上げ、うけるダメージを 3ターンへらす' },
  'えびにぎり坊や':       { role: 'attack', name: 'ぷりぷりえびラッシュ', dmgMult: 1.35, mpCost: 10, effectElement: 'water', motion: 'jump', desc: '単体に ぷりぷりの連続こうげき' },
  'たまごにぎり坊や':     { role: 'heal', name: 'ふんわり玉子ケア', healPct: 0.5, target: 'single', targetKind: 'alive', mpCost: 9, effectElement: 'light', motion: 'heal', desc: '選んだ みかた1人のHPを 大きく回復' },
  // 2026/12/19 追加: Sketchfab素材の新種4体の専用とくぎ。
  'しゃりしゃりスイカバー':       { role: 'attack', name: 'しゃりしゃりスイカ割り', dmgMult: 1.35, mpCost: 10, effectElement: 'water', motion: 'jump', desc: '単体に しゃりしゃりの冷たい一撃' },
  '抹茶アイス侍':       { role: 'heal', name: 'ほろにが抹茶ケア', healPct: 0.42, target: 'single', targetKind: 'alive', mpCost: 6, effectElement: 'nature', motion: 'heal', desc: '選んだ みかた1人のHPを 大きく回復' },
  'どら焼き職人':       { role: 'buff', name: 'あんこの応援', atkBuffMult: 1.2, buffTurns: 3, target: 'all', mpCost: 8, effectElement: 'fire', motion: 'buff', desc: 'みかた全員の こうげきりょくを 3ターン上げる' },
  'ふわふわカステラ':       { role: 'heal', name: 'ふわふわカステラケア', healPct: 0.35, target: 'single', targetKind: 'alive', mpCost: 5, effectElement: 'light', motion: 'heal', desc: '選んだ みかた1人のHPを 回復' },
  // 2026/12/19 追加: Sketchfab素材の新種4体の専用とくぎ。
  'ぷちぷちとうもろこし':   { role: 'attack', name: 'ぷちぷちポップコーン', dmgMult: 1.25, aoe: true, mpCost: 13, effectElement: 'fire', motion: 'jump', burnChance: 0.2, burnTurns: 2, burnPct: 0.05, desc: 'てき全員に はじける粒のこうげき。やけどさせることも' },
  'もりもりブロッコリー':   { role: 'buff', name: 'もりもりグリーンスワッグ', defBuffMult: 0.75, atkBuffMult: 1.15, buffTurns: 3, target: 'all', mpCost: 10, effectElement: 'nature', motion: 'buff', desc: 'みかた全員を 3ターン守り、こうげきりょくも少し上げる' },
  'ねこバナナ':             { role: 'heal', name: 'ねこバナナのおやつ', healPct: 0.34, spdBuffMult: 1.15, buffTurns: 2, target: 'all', targetKind: 'alive', mpCost: 10, effectElement: 'nature', motion: 'heal', desc: 'みかた全員のHPを 回復し、2ターン速くする' },
  'にんじんナイト':         { role: 'attack', name: 'にんじんランス突撃', dmgMult: 1.7, mpCost: 13, effectElement: 'nature', motion: 'slash', desc: '単体に 槍の突撃で 大きな一撃' },
  // 2026/12/19 追加: ライブラリ素材ボス8体の専用とくぎ(旧ボスと同じ数値・役割)。
  'ジンジャーブレッド将軍': { role: 'debuff', name: 'ジンジャーの重圧', atkDebuffMult: 0.6, defDebuffMult: 1.3, debuffTurns: 3, hitRate: 0.85, target: 'single', mpCost: 10, effectElement: 'dark', motion: 'debuff', desc: 'てき1体の こうげきりょくと ぼうぎょりょくを 3ターン下げる' },
  'ぷかぷかいか':           { role: 'attack', name: 'うつし身のいかすみ', mimic: true, mpCost: 0, effectElement: 'water', motion: 'spin', desc: '一番おそく、敵のとくぎをまねる（MPはその技の分）' },
  // 2026/12/21 変更(ユーザー決定): 全攻撃全体化のため全体回復から全体攻撃へ。
  // dmgMult は ALL_ATTACKS_AOE_SKILL_MULT と同値(定義だけ抜き出すテストでも
  // 読めるよう数値で書き、一致は test_kraken_all_aoe_1221 で固定する)。
  'クラーケン大王':     { role: 'attack', name: '触手の大波', dmgMult: 0.8, aoe: true, mpCost: 9, effectElement: 'water', motion: 'smash', desc: 'てき全員に 触手の大波で こうげきする' },
  'ブリトーファイター':   { role: 'attack', name: 'サルサグリル', dmgMult: 1.2, aoe: true, mpCost: 12, effectElement: 'fire', motion: 'smash', burnChance: 0.25, burnTurns: 3, burnPct: 0.06, desc: 'てき全員に 灼熱のこうげき。やけどさせる' },
  'まるパンファイター':   { role: 'attack', name: 'まるパン大爆発', dmgMult: 1.2, aoe: true, mpCost: 12, effectElement: 'fire', motion: 'smash', explosion: true, confuseChance: 0.18, confuseTurns: 2, desc: 'てき全員に 大爆発。こんらんさせる' },
  'バーガーファイター': { role: 'attack', name: 'バーガー大行進', dmgMult: 1.3, aoe: true, mpCost: 12, effectElement: 'dark', motion: 'smash', angerChance: 0.2, angerTurns: 2, desc: 'てき全員に バーガーの大行進。おこらせる' },
  'パンプキンナイト':   { role: 'buff', name: 'パンプキンの騎士号令', defBuffMult: 0.75, atkBuffMult: 1.15, buffTurns: 3, target: 'all', mpCost: 10, effectElement: 'light', motion: 'buff', desc: 'みかた全員を 3ターン守り、こうげきりょくも少し上げる' },
  'わたあめおばけ':     { role: 'attack', name: 'わたあめ大渦', chargeMult: 1.8, aoe: true, mpCost: 13, effectElement: 'fire', motion: 'spin', desc: '1ターンためて、てき全員に 大ダメージ' },
};

/* 進化後モンスター専用の強化とくぎ台帳 (Lv.30到達の進化10体専用) */
const EVOLVED_SKILL_PROFILES: Record<string, SkillDef> = {
  'ビターチョコドロップ':       { role: 'attack', name: 'ダークカカオストーム', dmgMult: 1.45, aoe: true, mpCost: 12, effectElement: 'dark', motion: 'spin', desc: 'てき全員に 強烈な闇のカカオ嵐' },
  'ダブルいちごタルト姫':     { role: 'heal', name: 'ロイヤルベリーヒール', healPct: 0.55, target: 'all', targetKind: 'alive', mpCost: 12, effectElement: 'light', motion: 'heal', desc: 'みかた全員のHPを 大きく回復' },
  '特上たい焼き忍者':         { role: 'attack', name: '奥義・極上小倉乱舞', dmgMult: 1.85, mpCost: 13, effectElement: 'fire', motion: 'spin', desc: '単体に 怒涛の連続しゅりけん攻撃' },
  // 2026/09/13 修正: 進化前(カニマン)を盾役に変更したことに合わせ、進化後も盾役として強化
  // 2026/12/11 変更(キャラ強さ調整): 進化後もかばう(全員型)の強化版に統一。
  // 2026/12/14 仕様変更: かばうは進化前は反撃なしでかばうだけ、進化後はかばう+反撃。
  // 進化しないボス級(カニ衛兵隊長・壱/ロックゴーレム)は完成形として反撃付きのまま。
  'ビッグクロー・カニマン':   { role: 'buff', name: '鋼のハサミの盾', coverTurns: 3, coverMult: 0.65, counterTurns: 3, counterMult: 0.7, selfDefBuffMult: 0.55, mpCost: 12, effectElement: 'water', motion: 'guard', desc: '3ターン、みかた全員をかばう（全体も自分に集まる）。ぼうぎょも上がり、攻撃のたび反撃する' },
  // 2026/10/08 修正: 説明は「会心率特大」だが会心率の仕組みが無かった。会心率+50%を実装し、基礎威力を2.1→1.65に調整(期待ダメージ2.23で従来比+6%)
  '本まぐろ一太刀':           { role: 'attack', name: '秘剣・極上赤身斬り', dmgMult: 1.65, critChance: 0.35, mpCost: 14, effectElement: 'water', motion: 'slash', desc: '単体に 会心率特大の必殺一閃' },
  'ジャンボえびフライ兵士':   { role: 'buff', name: 'サクサク・タルタル号令', atkBuffMult: 1.45, critBuffPct: 0.12, buffTurns: 4, target: 'all', mpCost: 13, effectElement: 'fire', motion: 'buff', desc: 'みかた全員のこうげきりょくと会心率を4ターン大アップ' },
  '一口サイズぎょうざ忍者':   { role: 'debuff', name: '極上パリッと煙幕', atkDebuffMult: 0.45, debuffTurns: 4, hitRate: 0.7, target: 'all', mpCost: 13, effectElement: 'fire', motion: 'debuff', desc: 'てき全員のこうげきりょくを 4ターン大ダウン' },
  '骨付きニワトリ番長':       { role: 'attack', name: '灼熱ジューシーナックル', dmgMult: 1.6, aoe: true, mpCost: 14, effectElement: 'fire', motion: 'smash', desc: 'てき全員を 吹き飛ばす灼熱の拳' },
  '岩塩の聖騎士プレッツェル': { role: 'revive', name: '聖なる岩塩リザレクト', revivePct: 0.85, target: 'single', targetKind: 'fainted', mpCost: 15, effectElement: 'light', motion: 'revive', desc: 'たおれた味方1人を HP85%で復活' },
  // 2026/12/11 変更(キャラ強さ調整): ため攻撃に差し替え(1ターンためて×2.8)。
  '大食いくいしんぼうバゲット': { role: 'attack', name: 'ため込みクープスマッシュ', chargeMult: 2.8, mpCost: 14, effectElement: 'nature', motion: 'jump', desc: '1ターンためて、単体に 超ド級の粉砕こうげき' },
};

// 物語加入キャラ用のプロフィール。通常モンスター図鑑とは別枠で表示する。
const ALLY_DEX_PROFILES: Record<string, AllyDexProfile> = {
  'タケオ': {
    name: 'タケオ', element: 'water', role: 'attack', roleName: '攻撃役',
    title: '島を導く豪快なベテラン漁師',
    description: '島の港で主人公を迎え、釣りの技と生き抜く知恵を授けてくれた師匠。\n麦わら帽子と愛用の釣り竿を背負い、かつて海を荒らした大物にも怯まない。\n豪快な笑い声の裏に、ある決意を秘めて旅を見守っている。',
    skillName: '一本釣りスラッシュ',
    skillDesc: '愛用の釣り竿でてき単体を豪快に引き寄せて斬りつける。',
  },
  '桜餅': {
    name: '桜餅', element: 'water', role: 'buff', roleName: '応援役',
    title: '記憶を抱いて歩く、やさしい行商人',
    description: '道具屋の奥で、いつも静かに笑っていた女の子。\n忘れたい記憶を封じても、仲間と出会った時間だけは手放さなかった。\n戦場では「みんな応援！」で仲間の背中を押し、怖くても一歩前へ進む。',
    skillName: 'みんな応援！',
    skillDesc: 'みかた全員の こうげきりょくと 会心率を 2ターン上げる（使ったターンも数える）。',
  },
};

/* =========================================================
   装備システム (仕様書7-1,7-3確定)
   頭・服・足の3部位、レア度は星1〜5
========================================================= */
const EQUIP_PARTS: EquipPartKey[] = ['頭', '服', '足'];

/** 装備名のフォールバック部位名。古いセーブの読み込みにも使う。 */
const EQUIP_PART_NAMES: Record<string, string> = { '頭': 'ヘッドギア', '服': 'ブルージャケット', '足': 'ブーツ' };

/** レア度ごとの実モデル名。生成される名前を3Dモデルの形状と一致させる。 */
const EQUIP_PART_DISPLAY_NAMES: Record<EquipPartKey, Record<Rarity, string>> = {
  '頭': { 1: 'アドベンチャーバンダナ', 2: 'フェザーハット', 3: 'シルバーバイザーヘルム', 4: '星月ウィザードハット', 5: 'ルミナスクラウン' },
  '服': { 1: 'アドベンチャースカーフ', 2: 'ショートケープ', 3: 'ロングマント', 4: 'ロイヤルマント', 5: 'セラフィムウィングマント' },
  '足': { 1: 'レザースニーカー', 2: 'バックルショートブーツ', 3: 'アイアングリーブ', 4: 'ゴールドトリムロングブーツ', 5: 'ウイングブーツ' },
};

function getEquipPartDisplayName(part: EquipPartKey, rarity: Rarity): string {
  return EQUIP_PART_DISPLAY_NAMES[part]?.[rarity] ?? EQUIP_PART_NAMES[part];
}
/** 旧名(〜2026/10/12)の末尾。セーブ読み込み時に新名へ直す */
const LEGACY_BODY_EQUIP_SUFFIX = 'ウェア';

/**
 * 装備名の増殖バグ(2026/10/22)で壊れた名前を元に戻す。
 * 原因: 足の新しい名前(バックルショートブーツ/ゴールドトリムロングブーツ/ウイングブーツ)が
 * 旧名の末尾「ブーツ」で終わるため、読み込みのたびに「ブーツ」を新名へ置き換えてしまい、
 * 「〜バックルショート」の部分が1回ずつ増えていた(例: ブロンズバックルショートバックルショートブーツ)。
 * 直し方: 末尾の旧名(ブーツ)を外した残りの末尾で、新名の頭の部分(unit)が2回以上続いていたら1回にまとめる。
 * 接頭語が新名の頭と同じ名前(ゴールド+ゴールドトリムロングブーツ等)は、正規の名前なので変えない。
 */
function repairEquipNameRepeat(name: string, part: EquipPartKey, rarity: Rarity): string {
  const legacy = EQUIP_PART_NAMES[part];
  const current = getEquipPartDisplayName(part, rarity);
  if (!legacy || !current || current === legacy || !current.endsWith(legacy) || !name.endsWith(legacy)) return name;
  const unit = current.slice(0, -legacy.length);
  if (!unit) return name;
  let head = name.slice(0, -legacy.length);
  while (head.endsWith(unit + unit)) head = head.slice(0, -unit.length);
  return head + legacy;
}

/**
 * (2026/12/06 廃止・宝箱見直し Phase 1) 旧: 宝箱から装備がドロップする確率 CHEST_EQUIP_DROP_CHANCE。
 * 1宝箱=1品のカテゴリ抽選(CHEST_LOOT_WEIGHTS / GOLDEN_CHEST_LOOT_WEIGHTS)に置き換えた。
 */

/**
 * 回復地点 (いやしのいずみ, 2026/07/24 追加)
 * ステージ(迷路)内に設置し、近づくとパーティ全員のHPを全回復する。
 * 一度使うと少し離れるまで再発動しない(その場に立ち止まり続けての連発回復を防ぐ)
 */
const HEAL_SPOT_TRIGGER_DIST = 1.3; // これより近づくと発動
const HEAL_SPOT_RESET_DIST   = 2.6; // これより離れると再度発動可能になる

/**
 * 全滅(戦闘離脱)時のペナルティ (2026/07/24 追加)
 * 手持ちのコインの一定割合を失った状態でしまに送還される
 */
const WIPE_PENALTY_COIN_RATIO = 0.3;

/**
 * 2026/12/02 追加: コイン獲得量の全体倍率(1.0で従来どおり)。
 * 敵を倒した報酬・宝箱・イベント島の報酬に、この倍率をかける。コインを増やしすぎないための調整用で、
 * 数字を1つ変えるだけで全部の報酬がいっしょに増減する。
 */
const COIN_REWARD_MULT = 0.6;
function scaleCoinReward(amount: number): number {
  if (!(amount > 0)) return 0;
  return Math.max(1, Math.round(amount * COIN_REWARD_MULT));
}

/**
 * 2026/12/02 追加(タスクC: バランス調整)。ここだけ変えれば全体に効く倍率。
 * ねらい: 戦闘が短すぎず長すぎず、敵が少しだけ長く生きて、こちらの受ける痛みは少し減る。
 *   ENEMY_HP_MULT  … 雑魚のHP倍率。ボスは BOSS_HP_MULT(7など)が別に調整済みなので対象外。
 *   ENEMY_ATK_MULT … 敵の攻撃力倍率。通常攻撃・必殺技・追撃ぜんぶに同じ倍率をかける。
 * コインは COIN_REWARD_MULT=0.6 ですでに6割に減らしてあるので、ここでは変えない。
 */
// 2026/12/08 調整: 「敵の攻撃力を下げるかわりにHPを上げてほしい」という要望に合わせ、
// HP 1.3→1.5 / 攻撃 0.85→0.75 にした。1撃の痛みは減り、戦闘は少し長くなる。
const ENEMY_HP_MULT = 1.5;
const ENEMY_ATK_MULT = 0.75;
/**
 * 2026/12/12 追加(敵バランス調整): メインステージ中盤以降の敵の強さ倍率。
 * 実機感想「ステージが進むにつれて味方の強さに敵が追いついていない。ステージ12の
 * 敵がすぐ倒れて弱い」を受け、シミュレーション(verify-scripts/enemy-balance-sim.cjs、
 * ユーザー編成相当と通常編成の2条件)で測って決めた。
 * 測った実態: 雑魚プールの平均baseHpはステージ8で130まで伸びたあと、9〜12は
 * 107〜116へ落ち込み、13でも130、14〜16で153〜173と、味方の攻撃力の伸び
 * (主人公の攻撃力はLv36で65→Lv56で95→Lv76で125)に対して敵HPの伸びが鈍かった。
 * 通常編成・推奨Lvの雑魚戦は序盤2.6〜3.3ターンだったのが、ステージ11以降は
 * 1.7〜2.2ターン・被ダメージほぼ0まで落ちていた。
 * 対策は種族の定義(baseHp/atk)を変えず、メインステージの出現時にだけ倍率を掛ける形。
 * 種族定義を変えないので、捕獲した仲間の強さ(captureBaseHp)・経験値・コイン
 * (baseHp連動)・図鑑表示は不変。序盤(ステージ1〜5)は現行維持で倍率1。
 * ステージ10(試練の祭壇・EXボス)とイベント(101〜105)・無限の島(18)・
 * ボスラッシュ・協力・アリーナ・PvP・海上の敵船には掛けない(表に無い=1倍)。
 * ステージ11のボス(おにぎりロード HP6000・攻撃52)は水準を壊さないため boss倍率1。
 * hp/atk=雑魚(守り配置・トレーナー戦・ミミック等の帯連動も含む)、
 * bossHp/bossAtk=ステージボス(spawnBoss経由。菌王の形態変化後も同じ倍率)。
 *
 * 2026/12/13 再調整(敵バランス再調整): 実機感想「マロンライダー戦が簡単すぎる。
 * 味方Lv53〜58・HP279〜504でボスの必殺でも各51〜64ダメージ、全員生存」を受け、
 * 中盤以降のボス全体と雑魚を一段上げた。測定は scripts/sim-enemy-balance.cjs
 * (必殺のため予告→ぼうぎょ対処、ボス複数回攻撃、のしかかり・召喚・分身、
 * マロンライダー第2形態とタケオ支援、菌王4形態まで入れたモデル)。
 * 前回シミュレーションは必殺を3ターンごとに確定させていたため、ステージ7・8の
 * ボス勝率を低く見積もり倍率を最小限に留めていた。実式(ため確率18%/25%)で
 * 測り直すと両ボスとも勝率100%・残HP71〜78%で、上げる余地があった。
 * 調整前(推奨Lv・中間編成・対処あり): ボス勝率は全帯100%、残HP79〜85%、
 * マロンライダーはユーザー実編成相当で勝率100%・9.7ターン・必殺平均73・全員生存。
 * 調整後: 中間編成・対処ありで勝率94〜100%(S12が94%で最も厳しい)、
 * 素朴な戦い方ではS12勝率80%まで下がり、ため予告へのぼうぎょ・回復アイテムの
 * 対処が効く水準。ユーザー実編成相当のマロンライダー戦は勝率99%・13.1ターン・
 * 必殺平均93(第1形態の素の必殺は平均約89、第2形態は約123)・残HP77%。
 * ステージ11ボスは従来どおり不変、ステージ17ボスは弱い編成ではすでに厳しいため
 * bossAtkのみ1.00→1.10の小幅な引き上げに留めた。推奨Lv表示は、調整後も
 * 中間編成・対処ありで推奨Lvの勝率94〜100%のため現行表示のまま(真実に一致)。
 * ステージ13以降の道中の敵はユーザー指示でさらに上げた(雑魚HP×2.90〜3.20・
 * こうげき×2.00〜2.20)。通常編成・推奨Lvの雑魚戦は2.7〜3.6ターン・残HP89〜93%
 * から3.0〜4.2ターン・残HP88〜91%になり、勝率は100%のまま。
 * 2026/12/13 追加(ボス攻撃力引き上げ): ユーザー指示「HP500で200ぐらい
 * 削れる攻撃の水準」で bossAtk を中盤以降さらに上げ(S6 1.30→1.35、
 * S7・8 1.35→1.40、S9 1.45→1.50、S12 1.50→1.55、S13 1.55→1.60、
 * S14〜16 1.50→1.55、S17 1.10→1.20)、必殺倍率は下の
 * bossUltimateDmgMultForStage で帯ごとに上げる。序盤(S1〜5)と
 * S11おにぎりロードは不変。測定は scripts/sim-enemy-balance.cjs。
 * 2026/12/14 追加(終盤ボス威力引き上げ): ユーザー要望「ステージ12からの
 * ボスの威力を、回復しないと追い付けないレベルに」で、S12〜17の
 * bossAtk をさらに上げた(S12 1.55→1.60、S13 1.60→2.00、S14 1.55→1.94、
 * S15 1.55→1.86、S16 1.55→1.94、S17 1.20→1.26)。S12・S17は変更前から
 * 回復なし条件(対処あり・回復とくぎ/きずぐすりなし)の中間編成勝率が
 * 8%/6%と回復必須だったため小幅にし、回復なしでも91%/72%/48%/91%勝てていた
 * S13〜16を中心に上げた。必殺倍率も終盤2.2→2.35(下記)。シミュレーション
 * (中間編成・推奨Lv・対処あり、回復あり/なし。硬さ調整のボスHP引き上げ込み):
 * S12 76%/9%(推奨Lv65)、S13 100%/50%(推奨Lv66)、S14 98%/34%、
 * S15 93%/22%、S16 100%/36%、S17 95%/4%で、回復なしでは大きく落ち、
 * 回復を挟めば勝てる水準。序盤・中盤・S11と
 * 裏ボス(全体2000・かばう必須)は不変。
 * 2026/12/14 追加(硬さ調整): ユーザー要望「中盤から終盤までの敵の硬さを
 * 上げて」。このゲームにぼうぎょ力のステータスは無い(被ダメージは
 * defBuffMult の一時倍率のみ)ため、硬さ=HP(耐久)で表す従来方式で上げる。
 * 雑魚HPは中盤〜終盤で +0.20〜0.25(約8〜16%)、ボスHPは余地のある帯だけ
 * +0.05〜0.10。S12マロンライダー(中間編成・対処あり勝率81%)と
 * S17菌王(通常編成ではすでに厳しい)はボスHP据え置き、S11ボスも不変。
 * 測定(scripts/sim-enemy-balance.cjs、推奨Lv): 雑魚戦は全帯勝率100%のまま
 * 1.7〜3.8ターン→1.9〜4.0ターン、ボスは中間編成・対処ありで
 * S12の80%を除き97〜100%(調整前とほぼ同じ)。こうげき倍率は不変で、
 * 経験値・コインの基準(rewardBaseHp)も従来どおり倍率適用前で固定。
 * 序盤(S1〜5)は不変。板チョコだけは逆に柔らかくする
 * (CHOCO_BAR_HP_RATIO、下の getChocoBarStatsForStage)。
 * 2026/12/16 追加(序盤のやわらかさ調整): ユーザー要望「ステージ1〜3の
 * 敵をもう少しやわらかくしてほしい」。種族定義は変えず、S1〜3だけ
 * 雑魚HP・こうげき×0.85、ボスHP・こうげき×0.90にする(ボスは専用HP倍率
 * S1=3.3・S2=5.0・S3=5.5への上乗せ。例: ケーキ王231→208、
 * 羊羹将軍475→428、ココナッツ大将軍633→569)。S4・5は現行維持で、
 * S3→S4の段差は従来どおり橋渡し倍率(6.5)の範囲に収まる。
 * 経験値・コインの基準は倍率適用前で固定する(ボスはspawnBossの
 * rewardBaseHp、ミミック・板チョコ・悪夢ピエロは下の各statsの
 * rewardHp/rewardBaseHpで、やわらかくした分だけ報酬が減らない)。
 * 捕獲確率・ボス捕獲ルール・解放条件・推奨Lv表示は不変(推奨Lvは
 * 目安のままで、やわらかくなった分だけ余裕が増える方向のため表示は
 * 実態と矛盾しない)。シミュレーション(序盤編成・2000試行):
 * 雑魚戦は全帯勝率100%のまま1.5〜1.8T→1.3〜1.7T・被ダメージ約4割減、
 * ボス戦(素朴)も勝率100%のまま3.1〜3.8T→2.9〜3.4T・残HP+2〜3pt。
 * 2026/12/19 追加(迷宮厳し目点検・ボス攻撃の是正): 上の調整の根拠だった
 * scripts/sim-enemy-balance.cjs が、装備不可の仲間モンスター全員へ装備合計を
 * 足してパーティを過大評価していたことが判明(★3でHP+63/攻撃+27、★4で
 * HP+108/攻撃+48+弱点/回復効果まで全員分)。simを直して測り直すと、推奨Lv・
 * 中間編成・対処あり(薬6/復活2/料理/ぼうぎょ)でも S6通常61%・S8通常52%・
 * S9通常54%・S12中間61%・S14中間74%・S15中間45%・S17中間68%しかなく、
 * 新規セーブ通しプレイの全滅連発(S6推奨28→突破38、S12推奨65→75、
 * S13推奨66→79で捕獲勝利)と一致した。意図した水準(準備すれば勝てる・
 * 回復なしでは勝てない)へ戻すため、該当帯の bossAtk だけを下げた
 * (S6 1.35→1.20、S8 1.40→1.28、S9 1.50→1.38、S12 1.60→1.45、
 * S14 1.94→1.70、S15 1.86→1.60、S17 1.26→1.15)。調整後(同条件):
 * S6通常81%・S8通常68%・S9通常67%・S12中間77%・S14中間91%・
 * S15中間73%・S17中間78%で、回復なし条件は終盤0〜10%のまま
 * (「回復しないと追い付けない」は維持)。雑魚倍率・ボスHP・経験値・コイン・
 * 捕獲・解放条件・推奨Lv表示は不変。S7・S11・S13・S16は中間編成で
 * 88〜100%のため据え置き。
 * 2026/12/20 追加(S16通常編成0%の掘り下げ): 据え置きの根拠だったsimが
 * わたあめおばけの必殺追撃(doubleStrike、追撃0.45倍)を再現しておらず、
 * 追撃込みで測り直すと推奨Lv76・中間編成・対処ありは89%ではなく75%で、
 * 通常編成は0%・ボス残HP平均74%だった。通常編成の崖は仲間攻撃力
 * (直近帯捕獲は攻24〜37)とボスHP6922が主因で、bossAtkを1.30まで下げても
 * 通常18%に対して中間100%と門番が消えるため、編成門番自体は維持し、
 * S16だけ突出していたbossAtk 1.94→1.75へ寄せた(隣接帯S14=1.70・S15=1.60)。
 * 調整後(追撃込み・4000試行): 通常0%・中間91%・ボス級100%・
 * 中間回復なし4%で、回復必須と門前警告の案内はそのまま効く。
 * sim側にもdoubleStrike追撃を入れて今後の測定が実コードとずれないようにした。
 * 雑魚倍率・ボスHP・経験値・コイン・捕獲・解放条件・推奨Lv表示は不変。
 * 2026/12/24 追加(ステージ17を少しやさしく・ユーザー決定の推奨案):
 * 実コード照合済みsim(推奨Lv90・中間編成・対策あり4000回)で現行勝率48.8%と
 * 分かり、菌王HP-10%(bossHp 1.05→0.945)・覚醒回復100%→70%
 * (第2形態設定の菌王)・必殺倍率2.35→2.0(S17のみ)の3点を分散して下げた。調整後simは
 * 中間72.4%・通常1.9%・強98.2%。雑魚倍率・bossAtk・報酬・捕獲・解放条件・
 * 推奨Lv表示(90)は不変。ボスラッシュの菌王はbossHp倍率の対象外
 * (目標HPへ正規化)だが、覚醒70%と必殺2.0は同じ菌王の性質として波及する。
 */
const ENEMY_STAGE_SCALE: Record<number, { hp: number; atk: number; bossHp: number; bossAtk: number }> = {
  1:  { hp: 0.85, atk: 0.85, bossHp: 0.90, bossAtk: 0.90 },
  2:  { hp: 0.85, atk: 0.85, bossHp: 0.90, bossAtk: 0.90 },
  3:  { hp: 0.85, atk: 0.85, bossHp: 0.90, bossAtk: 0.90 },
  6:  { hp: 1.45, atk: 1.20, bossHp: 1.35, bossAtk: 1.20 },
  7:  { hp: 1.65, atk: 1.45, bossHp: 1.40, bossAtk: 1.40 },
  8:  { hp: 1.85, atk: 1.55, bossHp: 1.40, bossAtk: 1.28 },
  9:  { hp: 2.35, atk: 1.75, bossHp: 1.45, bossAtk: 1.38 },
  11: { hp: 2.75, atk: 1.90, bossHp: 1.00, bossAtk: 1.00 },
  12: { hp: 3.00, atk: 2.00, bossHp: 1.40, bossAtk: 1.45 },
  13: { hp: 3.35, atk: 2.35, bossHp: 1.65, bossAtk: 2.00 },
  14: { hp: 3.15, atk: 2.40, bossHp: 1.60, bossAtk: 1.70 },
  15: { hp: 3.25, atk: 2.45, bossHp: 1.60, bossAtk: 1.60 },
  16: { hp: 3.45, atk: 2.55, bossHp: 1.55, bossAtk: 1.75 },
  17: { hp: 3.40, atk: 2.65, bossHp: 0.945, bossAtk: 1.15 }, // 2026/12/24: 菌王HP-10%(1.05→0.945)
};
function getEnemyStageScale(stageNo: number | null | undefined): { hp: number; atk: number; bossHp: number; bossAtk: number } {
  if (typeof stageNo === 'number' && ENEMY_STAGE_SCALE[stageNo]) return ENEMY_STAGE_SCALE[stageNo];
  return { hp: 1, atk: 1, bossHp: 1, bossAtk: 1 };
}
/**
 * 2026/12/10 追加(総攻撃の強さ調整): 総攻撃・連携攻撃の1人ぶんダメージに掛ける倍率。
 * 実測(scripts/measure-allout-damage.mjs): 従来は1人ぶん=通常攻撃そのままで、
 * 育てたパーティ4体の合計は同帯の雑魚HPの118〜202%(帯中央147〜184%)あり、
 * 対象が倒れると次の敵へ乗り換える仕様と合わせて複数体が一瞬で溶けていた。
 * 0.42 を掛けると合計は帯中央で62〜69%(S17のみ77%)に収まり、
 * 「とどめ用」の水準になる。連携攻撃はこの倍率の上に属性相性・自属性・コンボ倍率と
 * フィニッシュ(合計の75%)が乗るため、栄養を使うぶん通常総攻撃より明確に強いまま。
 * 通常攻撃・とくぎの倍率は変えていない。
 *
 * 2026/12/11 変更(ユーザー要望「普通総攻撃の威力を普通の攻撃並みに」):
 * 対象が倒れたら終了する仕様(乗り換えなし)が入ったことで、1.0倍でも
 * 「複数体が一瞬で溶ける」問題は起きなくなった。実測(scripts/measure-allout-power.mjs):
 * 0.42倍の総攻撃は通常攻撃だけの戦いより常に弱く(ボス戦の勝率0〜9%・平均ターン約2倍)、
 * 押す理由の無いボタンになっていた。1.0倍では1撃が通常攻撃と同水準になり、
 * 合計は雑魚HP中央の119〜202%・ボスHPの4〜31%で、ボスを1回で倒し切ることはない。
 * 対象が倒れたら終了するため、余った味方の行動が無駄になる分が通常攻撃との差になる。
 * 連携攻撃は基礎倍率を COOP_ALL_OUT_BASE_MULT(0.5)へ分けた。共通のまま1.0にすると
 * フルコース弱点が序盤ボス(S2・S6)を1回で倒し切る水準になるためで、0.5では
 * 標準ケースで通常総攻撃の1.75倍、フルコース弱点でもボスHPの15〜88%に収まる。
 */
const ALL_OUT_DAMAGE_MULT = 1.0;
/**
 * 連携攻撃(栄養総攻撃)の1人ぶんの基礎倍率。通常総攻撃とは分けて持つ。
 * 連携攻撃はこの上に属性相性(0.5/1.0/1.5)・自属性1.6・コンボ倍率(最大2.5)と
 * フィニッシュ(合計の75%)が乗るため、0.5でも標準ケース(単発1.25・等倍)で
 * 通常総攻撃の約1.75倍になる。1.0にするとフルコース弱点が序盤ボスを
 * 1回で倒し切る(実測177%/123%)ため、0.5に抑える(同88%/61%)。
 */
const COOP_ALL_OUT_BASE_MULT = 0.5;
/**
 * 2026/12/03 追加(dw): 敵ボスの必殺技の1人あたりのダメージ倍率。
 * performBossUltimateCore のメインの1撃だけに掛ける(doubleStrike の追撃には掛けない)。
 * おにぎりロードは別途 ultimateDmgMult 1.7(親が models-enemy-types.ts で設定)があり、
 * 合計 1.3 × 1.7 = 2.21 になる設計。
 */
const BOSS_ULTIMATE_DMG_MULT = 1.3;
/**
 * 2026/12/13 追加(ボス攻撃力引き上げ): ボス必殺のダメージ倍率をステージ帯で分ける。
 * 従来は全ボス一律1.3で、S12マロンライダーの必殺はユーザー実編成相当
 * (HP279〜504)でも平均約95〜111しか削れなかった。ユーザー指示
 * 「HP500で200ぐらい削れる攻撃の水準」に合わせ、中盤(S6〜9)は1.8、
 * 終盤(S12〜17)は2.2にする(bossAtk引き上げと合わせて必殺は従来の約1.7倍、
 * S12で素の必殺平均約180・第2形態約230・ぼうぎょで約90〜115)。
 * 2.4まで上げると中間編成・対処ありでもS12勝率58%まで落ちたため2.2に留めた。
 * 2026/12/14 終盤ボス威力引き上げで終盤だけ2.2→2.35にした(bossAtk引き上げと
 * 合わせ、S12素の必殺は約162・第2形態約203)。
 * 2026/12/24 変更(ステージ17を少しやさしく・ユーザー決定の推奨案):
 * S17菌王だけ2.35→2.0。S12〜16は2.35のまま。ボスラッシュ20戦目の菌王も
 * 出身ステージ17として2.0になる(同じ菌王の必殺として波及させる)。
 * 序盤(S1〜5)・S11おにぎりロード(専用 ultimateDmgMult 1.7 との積2.21を維持)・
 * イベント/試練等のメイン外は従来どおり1.3。ボスラッシュは出身ステージ番号で
 * 引くため帯別倍率がそのまま効く(既存挙動)。
 * 種族ごとの ultimateMult(冷凍庫の番人2.0等)は従来どおり総倍率として優先する。
 */
function bossUltimateDmgMultForStage(stageNo: number | null | undefined): number {
  if (typeof stageNo !== 'number') return BOSS_ULTIMATE_DMG_MULT;
  if (stageNo === 17) return 2.0; // 2026/12/24: 菌王だけ少しやさしく(推奨案)
  if (stageNo >= 12 && stageNo <= 16) return 2.35;
  if (stageNo >= 6 && stageNo <= 9) return 1.8;
  return BOSS_ULTIMATE_DMG_MULT;
}
/**
 * 2026/12/13 追加(裏ボス必殺2000): ロックゴーレム(ステージ12裏ボス)と
 * おこげ龍(ステージ16裏ボス)だけ、必殺技は味方全員に固定2000ダメージ。
 * その他のボスには掛けない。ため予告→次ターン確定の既存経路のままなので、
 * 対処は「ため中に倒し切る」「ぼうぎょで半減(1000)」「かばうで1人に集める」。
 * ぼうぎょ・防御バフ・かばう軽減は通常どおり効く(表示と判定を一致させる)。
 */
const HIDDEN_BOSS_ULTIMATE_DAMAGE = 2000;
function isHiddenBossUltimate(e: any): boolean {
  const name = e && e.type && e.type.name;
  return name === 'ロックゴーレム' || name === 'おこげ龍';
}
/**
 * 2026/12/13 追加(必殺頻度): ボス必殺のため抽選は、序盤15%(HP50%以下20%)の
 * まま、中盤以降(S6〜9・S12〜17)は25%(HP50%以下35%)に上げる。
 * S11おにぎりロードは水準を壊さないため従来どおり。メイン外も従来どおり。
 */
function bossUltimateChargeChanceForStage(stageNo: number | null | undefined, lowHp: boolean): number {
  const midOrLate = typeof stageNo === 'number'
    && ((stageNo >= 6 && stageNo <= 9) || (stageNo >= 12 && stageNo <= 17));
  if (midOrLate) return lowHp ? 0.35 : 0.25;
  return lowHp ? 0.2 : 0.15;
}
/**
 * 2026/12/13 追加(終盤ボスのデバフ無効): ステージ12以降のメインステージボスは
 * 能力低下(こうげき/ぼうぎょ/すばやさダウン)と阻害(足止め・こんらん・
 * にらみ・どく・やけど・ねむけ)が効かない。おこり(攻撃力は上がる)と
 * 強化打ち消しは対象外。協力・アリーナ・PvP・ボスラッシュ・無限の島・
 * イベントのボスには掛けない(メインステージの終盤ボスだけ)。
 * 表示は敵HPバーの「デバフ無効」バッジと、効かなかったときのログで知らせる。
 */
const LATE_BOSS_DEBUFF_IMMUNE_STAGE = 12;
function isDebuffImmuneBoss(e: any, stageNo: number | null | undefined): boolean {
  if (!e || typeof stageNo !== 'number') return false;
  if (stageNo < LATE_BOSS_DEBUFF_IMMUNE_STAGE || stageNo > 17) return false;
  if (e.isArenaBattle || e.isCoopBattle || e.isBossRush || e.isInfiniteEnemy || e.isSeaEncounter) return false;
  return !!(e.isBoss || e.isGuardBoss || e.isExBoss);
}
/**
 * 2026/12/03 追加(dw): 水属性ボスの自己回復の割合。
 * ELEMENT_SKILLS.water の healPct 0.32 は仲間の回復のまま。ボスだけ 0.20 に弱める。
 */
// 2026/12/08 調整: ボスHPアップで回復量も比例して増え、水ボス(特にうに大王)が
// 削り切れない壁になるため 0.20→0.15 に下げた(回復は最大HP比例のため)
const BOSS_WATER_HEAL_PCT = 0.15;
/**
 * 2026/12/04 追加(eb): 敵の光属性スキル(せいなるひかり)で たおれたザコが復活する割合。
 * 味方側の復活は ELEMENT_SKILLS.light の revivePct 0.55 のまま。敵側だけ 0.30 にする。
 * 対象はザコのみ(ボス・分身・召喚した仲間は対象外)、1体の敵は1戦闘で1回まで。
 * 復活した敵は再撃破しても報酬なし・捕獲不可(詳しくは battle-ui.ts / battle-commands.ts)。
 */
const ENEMY_LIGHT_REVIVE_PCT = 0.30;
/**
 * 2026/12/04 追加(eb): 菌王ビブリオ大王の形態変化(ステージ17の最終戦は1回の戦闘)。
 * 寄生虫ビブリオ(仮の姿 idx68)→ベタベタ菌王(第1形態 idx52)→ぷくぷく菌王(第2形態 idx53)
 * →のこりび菌王(第3形態 idx54)。タケオに取りついた黒いしぶきと、カニロードを操っていた
 * 寄生虫は、菌王の仮の姿だった。
 * 1回の戦闘として成立させるため、各形態のHPは出現時の満タンHP(baseHp×BOSS_HP_MULT)に
 * この割合を掛けたものにする。全形態フルHPだと長すぎるための配分。
 *   仮の姿: 380×7.7×0.40 = 1170 / 第1形態: 480×7.7×0.50 = 1848
 *   第2形態: 540×7.7×0.60 = 2495 / 第3形態: 600×7.7×0.85 = 3927
 *   第3形態には覚醒(第2形態システム)もあり、3927の50%(1964)で復活する。合計は11404。
 * 2026/12/10 追加(最終ボスの報酬調整): 報酬(EXP・コイン)はこの合計HPを基準にする
 * (battle-effects.ts が最終形態への変化時に rewardBaseHp へ合計を入れ、覚醒の復活HPを足す)。
 * 合計基準では EXP5702・コイン3423(コイン全体倍率0.6適用後は2054)。
 * 2026/12/24 現在の実HP(bossHp倍率0.945込み): 仮の姿1106・第1形態1746・
 * 第2形態2358・第3形態3711、覚醒は最大HPの70%(2598)で復活し総HP11519
 * (変更前は1229/1940/2620/4123+覚醒4123=14035)。報酬の基準HPは
 * やさしくした分だけ下げず、変更前の13367のまま(battle-effects.ts)。
 */
const KIN_KING_FORM_TYPE_IDX: number[] = [68, 52, 53, 54];
const KIN_KING_FORM_HP_MULT: Record<number, number> = { 68: 0.4, 52: 0.5, 53: 0.6, 54: 0.85 };
function scaleEnemyHp(baseHp: number, stageNo?: number | null): number {
  if (!(baseHp > 0)) return 1;
  // 2026/12/12 追加(敵バランス調整): メインステージ中盤以降は ENEMY_STAGE_SCALE の
  // 雑魚HP倍率も掛ける。stageNo を渡さない呼び出し(海上・イベント等)は従来どおり。
  const stageHpMult = (typeof getEnemyStageScale === 'function') ? getEnemyStageScale(stageNo).hp : 1;
  return Math.max(1, Math.round(baseHp * ENEMY_HP_MULT * stageHpMult));
}

/**
 * 2026/12/10 追加(数値監査・バフの上書き): バフ/デバフの重ねがけは「強い方を残す」。
 * 従来は単純上書きで、弱いバフ(攻撃1.25)が強いバフ(1.45)を下げたり、挑発の自己防御
 * (0.45)が防御バフ(0.78)で上書きされて被ダメージが増えたりしていた。協力戦闘の
 * デバフ側(battle-coop.ts)だけが「既存より強い方だけ残す」実装だったため、全経路を
 * その意味にそろえる。持続ターンは長い方を取る(協力側のデバフと同じ)。
 * strongerWhen: 'higher'=大きいほど強い(攻撃バフ・会心バフ)、'lower'=小さいほど強い(攻撃デバフ)。
 */
function mergeBuffMultState(
  curMult: number | undefined, curTurns: number | undefined,
  newMult: number | undefined, newTurns: number | undefined,
  strongerWhen: 'higher' | 'lower',
): { mult: number; turns: number } {
  const turns = newTurns || 0;
  if (typeof newMult !== 'number') return { mult: typeof curMult === 'number' ? curMult : 1, turns: curTurns || 0 };
  if (!((curTurns || 0) > 0) || typeof curMult !== 'number') return { mult: newMult, turns };
  const mult = strongerWhen === 'higher' ? Math.max(curMult, newMult) : Math.min(curMult, newMult);
  return { mult, turns: Math.max(curTurns || 0, turns) };
}

/**
 * 2026/12/10 追加(数値監査・バフの上書き): 防御・すばやさはバフとデバフが同じ枠を
 * 共有する(防御: 1未満=かたい/1超=やわらかい、すばやさ: 1超=速い/1未満=遅い)。
 * 同じ向き同士は強い方(1から遠い方)を残し、逆向き同士は従来どおり後勝ちにする
 * (防御バフで防御デバフを打ち消す・その逆、という駆け引きは現行のまま)。
 */
function mergeSharedBuffMultState(
  curMult: number | undefined, curTurns: number | undefined,
  newMult: number | undefined, newTurns: number | undefined,
): { mult: number; turns: number } {
  const turns = newTurns || 0;
  if (typeof newMult !== 'number') return { mult: typeof curMult === 'number' ? curMult : 1, turns: curTurns || 0 };
  if (!((curTurns || 0) > 0) || typeof curMult !== 'number' || curMult === 1 || newMult === 1) {
    return { mult: newMult, turns };
  }
  const sameSide = (curMult < 1 && newMult < 1) || (curMult > 1 && newMult > 1);
  if (!sameSide) return { mult: newMult, turns };
  const mult = curMult < 1 ? Math.min(curMult, newMult) : Math.max(curMult, newMult);
  return { mult, turns: Math.max(curTurns || 0, turns) };
}

/**
 * 2026/12/02 追加(タスクC): デバフ技の命中判定。hitRate は 0〜1(未設定なら1=必ず当たる)。
 * 通常戦闘は Math.random、対戦は両画面で同じ種の乱数を渡すので、同じ判定になる。
 * randomFn を渡すとその乱数を使う(対戦用)。
 */
function rollDebuffHit(skill: { hitRate?: number }, randomFn?: () => number): boolean {
  const rate = (typeof skill.hitRate === 'number') ? skill.hitRate : 1;
  const roll = (typeof randomFn === 'function') ? randomFn() : Math.random();
  return roll < rate;
}

/**
 * 2026/12/10 追加(阻害の確率化・ユーザー決定): 阻害系の付与確率の方針。
 * 2026/12/13 変更(確率標準B・技系のみ): 全体的に一段下げる。捕獲・逃走・
 * 宝箱・協力星5・釣りは変えない。
 * - 攻撃もできる阻害系 (ダメージ+状態異常・拘束・デバフ) は付与確率を低めにする
 *   (足止め25%・攻撃低下40%・状態異常15〜25%。必殺は通常とくぎより少し高くてよい)。
 * - デバフ付与だけの技 (ダメージなし) は単体85%・全体70〜75%・足止め85%。
 * - 敵側の技も同じ SkillDef / 同じ判定を使うため、味方だけ弱くならない。
 * 必殺の阻害 (全体ダメージ+デバフ) は対象ごとに判定する。以前は全員に確定で付いていた。
 */
const ULTIMATE_DEBUFF_CHANCE = 0.35; // 必殺の攻撃/防御/すばやさ低下・どく・やけど・強化打ち消し (対象ごと)
const ULTIMATE_BIND_CHANCE = 0.4;   // 必殺の拘束 (選ばれた1体への判定)
function rollUltimateDebuff(randomFn?: () => number): boolean {
  const roll = (typeof randomFn === 'function') ? randomFn() : Math.random();
  return roll < ULTIMATE_DEBUFF_CHANCE;
}
function rollUltimateBind(randomFn?: () => number): boolean {
  const roll = (typeof randomFn === 'function') ? randomFn() : Math.random();
  return roll < ULTIMATE_BIND_CHANCE;
}

/**
 * 2026/12/11 追加(確率表示・ユーザー要望): 確率で効く技の「付与確率」を
 * とくぎ選択画面で選ぶ前に分かるよう、判定と同じ定義から表示用の
 * 一覧を作る。表示と実際の判定が食い違わないよう、ここが唯一の
 * 変換元で、パネル側は数字を自前で持たない。
 * - main: 足止め・攻撃力ダウンの付与 (hitRate)。100% は「必中」と出す
 *   (95% の技と一目で見分けられるため)。
 * - 状態異常 (こんらん・おこり・にらみ・どく) は、命中判定 (hitRate) を
 *   通ってから付与抽選になるため、実効確率 (hitRate × 付与確率) を出す
 *   (2026/12/13 修正・実機指摘: 別々に出すと合計が分からなかった)。
 * - 会心 (critChance) は上乗せぶんだけではなく、通常分 (会心バフ・料理
 *   ボーナス等。opts.critBaseRate で渡す) と合わせた合計を
 *   「会心率 45%（通常15%＋30%）」と出す (2026/12/13 修正・実機指摘:
 *   「会心+30%」だけでは合計で何%になるか分からなかった)。上限は判定と
 *   同じ calcCritRateTotal で切り、上限にかかったらその旨も出す。
 * - 全体技で対象ごとに判定するものは perTarget=true (「対象ごとに」)。
 * opts で対象ごとの判定かどうかを上書きできる (対戦は targetMode で決まるため)。
 */

/**
 * 会心率の上限と合計の計算 (2026/12/13 追加・確率表示の合計表示)。
 * 通常戦闘・アリーナの判定 (fighterCritChance 等) と表示の両方がここを
 * 使うため、上限や足し算が表示と判定で食い違わない。2026/12/13 確率標準Bで
 * 上限は通常・協力・PvPとも65% (対戦・協力も同じ上限を使う)。
 * 通常分 (baseRate) は会心バフ・料理ボーナス・素の会心率の合計で、
 * 技による上乗せ (skillRate) を足して上限で切る。
 */
const CRIT_RATE_CAP = 0.65;
function calcCritRateTotal(baseRate: number, skillRate: number, capRate?: number): number {
  const cap = (typeof capRate === 'number') ? capRate : CRIT_RATE_CAP;
  return Math.max(0, Math.min(cap, (baseRate || 0) + (skillRate || 0)));
}

/**
 * 「にげる」成功率 (2026/12/13 変更・レベル帯化、ユーザー指示)。
 * 自分のレベルが相手より高いほど逃げやすく、低いほど逃げにくい形にする。
 * 表示 (ボタンの説明・戦闘ログの「成功率：約○%」) と判定は、どちらも
 * ここ calcFleeChance / calcBattleFleeChance の結果だけを使う。
 *
 * 基準の決め方:
 * - 味方レベル: 主人公＋パーティの平均Lv (battle-ui.ts の
 *   currentBattleFleeChance が集める。ゲストNPCは含めない)。
 *   フィールドの敵Lvラベルの色分け (パーティ平均Lvとの比較) と同じ考え方。
 * - 敵レベル: 敵の表示Lv (displayLevel。出現時にステージ基準
 *   「1+5×(ステージ-1)」±15%で決まり、ボス級は+11、無限の島は階層Lv、
 *   海上は海域の代表ステージ帯)。表示Lvが無い敵 (戦闘中の増援など) は
 *   そのステージの基準Lv (calcCaptureLevel) を使う。
 * - 複数敵: 敵ごとに成功率を計算し、一番低いもの (一番逃げにくい相手) を
 *   採用する。全員から逃げる必要があるため。ねらっている敵を変えても
 *   成功率は変わらない。
 * - 敵ごとの逃走耐性 (fleeResistance) は従来どおり合成する
 *   (耐性が高い種ほど逃げにくい)。耐性1以上は完全耐性で成功率0のまま
 *   (ミミック等。ただしボス・トレーナー・イベント・アリーナ・協力・
 *   ボスラッシュは従来どおり battleFleeBlocked でボタン自体が無効)。
 *
 * 数値: 同レベル・既定耐性0.35で従来どおり54.7%。
 * レベル差1につき±3ポイント (1ステージ分の5Lv差で±15ポイント)。
 * 上限は従来どおり88% (格下でも確実ではない)、下限は4%→10%に上げた
 * (大きく格上でも逃げられる余地を残す。期待試行回数は下限で10回)。
 * 旧式は敵レベルを最大HPから作っていたため、敵HP倍率
 * (ENEMY_HP_MULT・ENEMY_STAGE_SCALE) が掛かる中盤以降は疑似レベルが
 * 100を超えて成功率が常に下限4%に張り付いていた。表示Lvを基準に
 * することで、推奨Lv帯では同レベル付近の成功率になる。
 */
const FLEE_CHANCE_BASE = 0.82;          // 耐性0・同レベルの成功率
const FLEE_RESISTANCE_WEIGHT = 0.78;    // 逃走耐性1あたりの下げ幅
const FLEE_DEFAULT_RESISTANCE = 0.35;   // fleeResistance 未設定の敵の既定耐性
const FLEE_LEVEL_DIFF_RATE = 0.03;      // レベル差1あたりの増減 (3ポイント)
const FLEE_CHANCE_MIN = 0.10;           // 下限 (完全耐性の0は除く)
const FLEE_CHANCE_MAX = 0.88;           // 上限
function calcFleeChance(partyLevel: number, enemyLevel: number, fleeResistance?: number): number {
  const rawResistance = (typeof fleeResistance === 'number' && isFinite(fleeResistance))
    ? fleeResistance : FLEE_DEFAULT_RESISTANCE;
  // 完全耐性 (タケオ・ミミック等) は下限クランプせず成功率0 (従来どおり)
  if (rawResistance >= 1) return 0;
  const resistance = Math.max(0, Math.min(0.95, rawResistance));
  const partyLv = (typeof partyLevel === 'number' && isFinite(partyLevel) && partyLevel > 0) ? partyLevel : 1;
  const enemyLv = (typeof enemyLevel === 'number' && isFinite(enemyLevel) && enemyLevel > 0) ? enemyLevel : 1;
  const chance = FLEE_CHANCE_BASE - resistance * FLEE_RESISTANCE_WEIGHT
    + (partyLv - enemyLv) * FLEE_LEVEL_DIFF_RATE;
  return Math.max(FLEE_CHANCE_MIN, Math.min(FLEE_CHANCE_MAX, chance));
}
/** 表示用の成功率% (判定と同じ calcFleeChance の結果を丸めるだけ) */
function fleeChancePct(chance: number): number {
  return Math.round(chance * 100 + 1e-9);
}
interface FleeEnemyLike {
  hp?: number;
  displayLevel?: number;
  type?: { fleeResistance?: number } | null;
}
interface BattleFleeChance {
  chance: number;       // 採用する成功率 (0〜1)
  partyLevel: number;   // 味方の平均Lv
  enemyLevel: number;   // 一番逃げにくい相手のLv
  resistance: number;   // その相手の逃走耐性
}
/**
 * 戦闘全体の逃走成功率。味方は平均Lv、敵は生存中の全員について
 * calcFleeChance を計算し、一番低い成功率を採用する。
 * fallbackEnemyLevel は表示Lvが無い敵に使うステージ基準Lv。
 */
function calcBattleFleeChance(
  partyLevels: number[],
  enemies: FleeEnemyLike[],
  fallbackEnemyLevel?: number,
): BattleFleeChance {
  const levels = (Array.isArray(partyLevels) ? partyLevels : [])
    .filter((lv) => typeof lv === 'number' && isFinite(lv) && lv > 0);
  const partyLevel = levels.length > 0
    ? levels.reduce((sum, lv) => sum + lv, 0) / levels.length : 1;
  const fallbackLv = (typeof fallbackEnemyLevel === 'number' && isFinite(fallbackEnemyLevel) && fallbackEnemyLevel > 0)
    ? fallbackEnemyLevel : 1;
  const alive = (Array.isArray(enemies) ? enemies : [])
    .filter((en) => en && (typeof en.hp !== 'number' || en.hp > 0));
  if (alive.length === 0) {
    return {
      chance: calcFleeChance(partyLevel, fallbackLv),
      partyLevel, enemyLevel: fallbackLv, resistance: FLEE_DEFAULT_RESISTANCE,
    };
  }
  let hardest: BattleFleeChance | null = null;
  for (const en of alive) {
    const enemyLevel = (typeof en.displayLevel === 'number' && isFinite(en.displayLevel) && en.displayLevel > 0)
      ? en.displayLevel : fallbackLv;
    const resistance = (en.type && typeof en.type.fleeResistance === 'number')
      ? en.type.fleeResistance : FLEE_DEFAULT_RESISTANCE;
    const chance = calcFleeChance(partyLevel, enemyLevel, resistance);
    if (!hardest || chance < hardest.chance) {
      hardest = { chance, partyLevel, enemyLevel, resistance };
    }
  }
  // alive が1体以上あるので hardest は必ず入っている
  return hardest as BattleFleeChance;
}
interface SkillProcEntry {
  kind: 'main' | 'confuse' | 'anger' | 'glare' | 'poison' | 'crit' | 'bind' | 'sleep';
  label: string;
  pct: number | null; // null は必中 (100%)
  perTarget: boolean;
}

function skillProcPct(rate: number): number {
  // 0.95×0.3=28.5% のような実効確率が浮動小数点の誤差で28%に
  // ならないよう、ごく小さい値を足してから丸める
  return Math.round(rate * 100 + 1e-9);
}

interface SkillProcOpts {
  mainPerTarget?: boolean;
  statusPerTarget?: boolean;
  // 会心の通常分 (会心バフ・料理ボーナス・素の会心率)。未指定は0
  critBaseRate?: number;
  // 会心率の上限。未指定は通常戦闘と同じ CRIT_RATE_CAP (対戦・協力も65%)
  critCapRate?: number;
  // 状態異常が命中判定を通ってから付くか。未指定は true (通常・対戦・
  // 協力のデバフ役)。協力の攻撃役だけ状態異常が命中判定を通らないため
  // false を渡す (coop-battle.ts の coopApplyBossStatuses の呼び出し)
  statusHitGate?: boolean;
  // 協力戦闘ではおこり・にらみの付与判定が無いため表示から外す
  excludeAngerGlare?: boolean;
}

function getSkillProcEntries(
  skill: SkillDef | null | undefined,
  opts?: SkillProcOpts,
): SkillProcEntry[] {
  if (!skill) return [];
  const entries: SkillProcEntry[] = [];
  const mainPerTarget = opts && typeof opts.mainPerTarget === 'boolean'
    ? opts.mainPerTarget
    : (skill.role === 'debuff' && skill.target === 'all');
  const statusPerTarget = opts && typeof opts.statusPerTarget === 'boolean'
    ? opts.statusPerTarget
    : (skill.target === 'all' || !!skill.aoe);
  // 足止め・攻撃力ダウンは hitRate の1回の判定でまとめて決まる
  // 2026/12/11 追加(キャラ強さ調整): ぼうぎょ/すばやさダウンも同じ主効果の判定
  if (skill.bindTarget || typeof skill.atkDebuffMult === 'number' || typeof skill.defDebuffMult === 'number' || typeof skill.spdDebuffMult === 'number') {
    const rate = (typeof skill.hitRate === 'number') ? skill.hitRate : 1;
    // 2026/12/14 修正(技説明の短縮): 終盤ボス無効・ボスには半分の注記は
    // パネルから外した (敵HPバーの「デバフ無効」バッジとログで知らせる)
    entries.push({
      kind: 'main',
      label: rate >= 1 ? '必中' : `${skillProcPct(rate)}%`,
      pct: rate >= 1 ? null : skillProcPct(rate),
      perTarget: mainPerTarget,
    });
  }
  // ボス耐性 (こんらん・にらみは付与率が半分) はパネルに注記しない
  // (2026/12/14 技説明の短縮。あそびかたと効かなかったログで知らせる)
  const statusDefs: { kind: SkillProcEntry['kind']; word: string; rate?: number; bossHalf?: boolean }[] = [
    { kind: 'confuse', word: 'こんらん', rate: skill.confuseChance, bossHalf: true },
    { kind: 'anger', word: 'おこり', rate: skill.angerChance },
    { kind: 'glare', word: 'にらみ', rate: skill.glareChance, bossHalf: true },
    { kind: 'poison', word: 'どく', rate: skill.poisonChance },
    { kind: 'poison', word: 'やけど', rate: skill.burnChance },
  ];
  // 状態異常は命中判定 (hitRate) を通ってから付与抽選になるため、
  // 表示は実効確率 (hitRate × 付与確率) にする。hitRate が1 (必中) の
  // 技は従来どおり付与確率そのままになる。
  const statusHitRate = (opts && opts.statusHitGate === false)
    ? 1
    : ((typeof skill.hitRate === 'number') ? skill.hitRate : 1);
  statusDefs.forEach((def) => {
    if (opts && opts.excludeAngerGlare && (def.kind === 'anger' || def.kind === 'glare')) return;
    if (typeof def.rate === 'number' && def.rate > 0) {
      const effectiveRate = statusHitRate * def.rate;
      entries.push({
        kind: def.kind,
        label: `${def.word} ${skillProcPct(effectiveRate)}%`,
        pct: skillProcPct(effectiveRate),
        perTarget: statusPerTarget,
      });
    }
  });
  if (typeof skill.critChance === 'number' && skill.critChance > 0) {
    // 上乗せぶんだけではなく、通常分と合わせた合計と内訳を出す。
    // 合計は判定と同じ calcCritRateTotal (上限で切る) から作る。
    const baseRate = (opts && typeof opts.critBaseRate === 'number') ? opts.critBaseRate : 0;
    const capRate = (opts && typeof opts.critCapRate === 'number') ? opts.critCapRate : CRIT_RATE_CAP;
    const totalRate = calcCritRateTotal(baseRate, skill.critChance, capRate);
    const cappedNote = (baseRate + skill.critChance > capRate) ? '（上限）' : '';
    entries.push({
      kind: 'crit',
      label: `会心 ${skillProcPct(totalRate)}%${cappedNote}`,
      pct: skillProcPct(totalRate),
      perTarget: false,
    });
  }
  return entries;
}

function formatSkillProcEntry(entry: SkillProcEntry): string {
  if (entry.kind === 'main' && entry.pct === null) return `【${entry.label}】`;
  if (entry.perTarget) {
    // 主効果は【対象ごとに 85%】、状態異常などは効果名を先に【どく 対象ごとに 40%】
    if (entry.kind === 'main') return `【対象ごとに ${entry.label}】`;
    const sp = entry.label.lastIndexOf(' ');
    return `【${entry.label.slice(0, sp)} 対象ごとに ${entry.label.slice(sp + 1)}】`;
  }
  return `【${entry.label}】`;
}

function formatSkillProcLabel(
  skill: SkillDef | null | undefined,
  opts?: SkillProcOpts,
): string {
  return getSkillProcEntries(skill, opts).map(formatSkillProcEntry).join('');
}

/**
 * 仲間になったボスの必殺技の付与確率の一覧。必殺の追加効果は
 * SkillDef ではなく typeRef (ultimateEffect 等) で決まるため別に作る。
 * 判定は battle-commands.ts の仲間必殺と同じ定数・同じ分岐にそろえる。
 * 対戦 (PvP) の必殺には追加効果が無いため、対戦側では使わない。
 */
function getUltimateProcEntries(typeRef: Record<string, unknown> | null | undefined): SkillProcEntry[] {
  if (!typeRef) return [];
  const entries: SkillProcEntry[] = [];
  const effect = typeRef.ultimateEffect as string | undefined;
  const debuffEffects = ['debuff', 'defDown', 'spdDown', 'poison', 'burn', 'dispel'];
  if (effect && debuffEffects.includes(effect)) {
    entries.push({
      kind: 'main',
      label: `${skillProcPct(ULTIMATE_DEBUFF_CHANCE)}%`,
      pct: skillProcPct(ULTIMATE_DEBUFF_CHANCE),
      perTarget: true,
    });
  } else if (effect === 'bind') {
    entries.push({
      kind: 'bind',
      label: `拘束 ${skillProcPct(ULTIMATE_BIND_CHANCE)}%`,
      pct: skillProcPct(ULTIMATE_BIND_CHANCE),
      perTarget: false,
    });
  } else if (effect === 'sleep') {
    // 2026/12/11 追加(キャラ強さ調整): 味方必殺の専用値 (ally*) を優先する
    const rate = (typeof typeRef.allySleepChance === 'number') ? typeRef.allySleepChance
      : (typeof typeRef.sleepChance === 'number') ? typeRef.sleepChance : 0.28;
    entries.push({
      kind: 'sleep',
      label: `ねむり ${skillProcPct(rate)}%`,
      pct: skillProcPct(rate),
      perTarget: true,
    });
  } else if (effect === 'crit') {
    const rate = (typeof typeRef.allyCritChance === 'number') ? typeRef.allyCritChance
      : (typeof typeRef.critChance === 'number') ? typeRef.critChance : 0.28;
    // 必殺の会心は対象ごとにこの確率そのもので判定する (バフ・料理の
    // 上乗せは無い) ため、この%がそのまま合計になる
    entries.push({
      kind: 'crit',
      label: `会心 ${skillProcPct(rate)}%`,
      pct: skillProcPct(rate),
      perTarget: true,
    });
  }
  const confuseRate = (typeof typeRef.allyUltimateConfuseChance === 'number')
    ? typeRef.allyUltimateConfuseChance as number
    : typeRef.ultimateConfuseChance as number | undefined;
  if (typeof confuseRate === 'number' && confuseRate > 0) {
    entries.push({
      kind: 'confuse',
      label: `こんらん ${skillProcPct(confuseRate)}%`,
      pct: skillProcPct(confuseRate),
      perTarget: true,
    });
  }
  const angerRate = typeRef.ultimateAngerChance as number | undefined;
  if (typeof angerRate === 'number' && angerRate > 0) {
    entries.push({
      kind: 'anger',
      label: `おこり ${skillProcPct(angerRate)}%`,
      pct: skillProcPct(angerRate),
      perTarget: true,
    });
  }
  return entries;
}

function formatUltimateProcLabel(typeRef: Record<string, unknown> | null | undefined): string {
  return getUltimateProcEntries(typeRef).map(formatSkillProcEntry).join('');
}

/**
 * ぼうぎょコマンド (2026/07/24 追加)
 * 自分のターンにぼうぎょを選ぶと、そのラウンドの敵の攻撃で
 * 自分が狙われたときの被ダメージが軽減される
 */
const DEFEND_DAMAGE_REDUCTION = 0.5; // 被ダメージを50%に軽減

/**
 * ぼうぎょステータス (2026/12/17 追加: レベルアップ画面で防御だけ文章表示になっていた指摘への対応)。
 * 最大HPとこうげきから出す共通の表示値で、レベルアップ・ステータス・編成・勝利リザルトで同じ値を使う。
 * 実際の被ダメージ割合は別で、通常は100%、ぼうぎょコマンド時は DEFEND_DAMAGE_REDUCTION (50%)。
 * この値をダメージ計算へ新たに掛けることはしない (数値・判定は不変)。
 */
function getDefenseStat(fighter: { maxHp?: number; atk?: number } | null | undefined): number {
  const maxHp = (fighter && typeof fighter.maxHp === 'number' && Number.isFinite(fighter.maxHp)) ? fighter.maxHp : 0;
  const atk = (fighter && typeof fighter.atk === 'number' && Number.isFinite(fighter.atk)) ? fighter.atk : 0;
  return Math.round(maxHp * 0.2 + atk * 0.45);
}

/**
 * スタミナ制度 (2026/07/26 追加、2026/07/27 仕様変更)
 * ステージに出発するたびに1消費し、0だと出発できなくなる。
 * 1時間に1回復、最大3までためられる(いわゆるスタミナ/AP制)。
 * 島にいる間は自動では減らない。
 */
const MAX_STAMINA        = 3;
const STAMINA_COST_STAGE = 1;
const STAMINA_REGEN_MS   = 60 * 60 * 1000; // (2026/08/01: 胃袋システム導入により未使用化。定数自体は参考として残す)

/**
 * 鮮度システム (2026/08/01 追加, 仕様書「8_鮮度システム」「9_食材別鮮度表」より)
 * NOTE: js/freshness.js は既に実装済みだったが、この定数群が未定義だったため
 * (かつ index.html に <script src="js/freshness.js"> 自体が無かったため)、
 * 実際には一度も動いていなかった。今回まとめて配線した。
 */
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
// 2026/08/05 追加: ステージ7(焼肉の島)は溶岩グリルの熱で「真夏の暑さ」のような環境になっており、
// パーティの仲間の鮮度劣化が通常の1.6倍速く進む(freshness.jsのtickFreshnessで参照)
const STAGE7_HEAT_DECAY_MULT = 1.6;
// 2026/08/09 追加分のマージで復元: 冷蔵庫(ボックス)内でも完全停止ではなくスロー劣化させるための倍率。
// コード側(freshness.js/save.js/party.js)は既に参照していたが、この定数の定義がマージ元に
// 存在しなかった(未定義のため実質0倍=完全停止のまま動いてしまうバグ)。1/10のスロー劣化として定義。
const FRIDGE_DECAY_MULT = 0.1;
// 2026/12/18 追加(冷蔵庫仕様): 棚3段×4体=12体/ページ(2026/12/19 刷新で各段6体→4体、アイコン大型化)。
// 多くなったらページ送り(fridgePage)。旧セーブの各段5・6番目(slot 4/5)は fridge.ts が同じ段へ読み替える。
// 棚の鮮度減り倍率は FRIDGE_DECAY_MULT に掛ける(上1.2/中1.0/下0.7。未配置は中段扱い1.0)。
const FRIDGE_SHELF_CAP = 4;
const FRIDGE_SHELF_COUNT = 3;
const FRIDGE_SHELF_DECAY_MULTS: readonly number[] = [1.2, 1.0, 0.7]; // [上, 中, 下]
// ラッピング判定(1キャラ1回): 大成功15% / 成功55% / 失敗30%。
// 成功=HP・攻撃+5%・鮮度減り0.7倍、大成功=+10%・0.4倍(いずれもラップ中のみ)。
const WRAP_GREAT_RATE = 0.15;
const WRAP_SUCCESS_RATE = 0.55;
const WRAP_STAT_BONUS: Record<'success' | 'great', number> = { success: 0.05, great: 0.10 };
const WRAP_DECAY_MULT: Record<'success' | 'great', number> = { success: 0.7, great: 0.4 };
// 2026/10/21 追加: save.ts(ロード時のオフライン劣化)とstomach.ts(非常食)が typeof ガード付きで参照していたが、
// 定義が無く(FRIDGE_DECAY_MULTと同じ「マージで定義が抜けた」パターン)、上限が一度も効いていなかった。
// OFFLINE_DECAY_CAP_MS: アプリを閉じていた間の劣化の上限。30分にしてあるのは、ほとんどの仲間の
//   消費期限(useByMs)が35分以上なので、「閉じていただけで消費期限切れ(傷んだ状態)になる」事故を防げる長さだから。
//   (賞味期限切れまでは進むことがある。こちらは食べても安全)。長くしたいときはここだけ変える。
// EMERGENCY_FOOD_PRICE: 非常食の値段(コイン)。2026/12/09 変更: クールダウン制を廃止し、
// 300コイン払えばいつでももらえる形にした。同日さらに借金制へ変更: 常に全額を引く。
// コインが足りなければ所持金がマイナス(ツケ)になり、借金に上限は付けない
// (救済が詰まらない形を最優先する)。
const OFFLINE_DECAY_CAP_MS = 30 * MINUTE_MS;
const EMERGENCY_FOOD_PRICE = 300;
// ※ この倍率は「10分の1」という文言でも書いてある場所がある(index.htmlのあそびかたヘルプ、js/island-dex.tsの
//   ボックスのガイドの一言)。倍率を変えるときは、それらの文言も一緒に直すこと。
const FRESHNESS_STATUS = { FRESH: 'FRESH', EXPIRED: 'EXPIRED', SPOILED: 'SPOILED' } as const;
type FreshnessStatus = typeof FRESHNESS_STATUS[keyof typeof FRESHNESS_STATUS];

// 案の数値をそのまま採用 (8_鮮度システム item3/4「案: ATK-10% / ATK-25%」)
const FRESHNESS_EXPIRED_ATK_MULT = 0.9;
const FRESHNESS_SPOILED_ATK_MULT = 0.75;

// 9_食材別鮮度表 シートの「賞味期限の目安」「消費期限の目安」をそのままms換算
// 2026/08/03 修正: 実測すると全クリアまで約5日ペースなのに対し、賞味期限が
// 最短8時間〜最長7日と長すぎて、ほとんどの個体が腐る前にゲームが終わってしまう
// (=食中毒システムの出番がほぼ無い)という問題があったため、時間軸を圧縮した。
// 「現実の1日 ぶんの賞味期限 → ゲーム内では1時間」という統一倍率(24倍速)で
// 変換しており、食品ごとの相対的な足の速さ(=現実の比率)はそのまま保っている。
const FRESHNESS_TABLE: Record<string, FreshnessEntry> = {
  'チョコドロップ':         { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS }, // 元: 4日/10日
  // 2026/12/03 追加(dq): 板チョコ。チョコは日持ちするので賞味期限タイプ(チョコドロップと同じ)。
  '板チョコ':             { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS }, // 元: 4日/10日
  'バースデーケーキ王':       { deadlineType: 'use', bestBeforeMs: 20 * MINUTE_MS, useByMs: 50 * MINUTE_MS }, // 元: 8時間/20時間
  'ドーナツリング':       { deadlineType: 'use', bestBeforeMs: 40 * MINUTE_MS, useByMs: 90 * MINUTE_MS }, // 元: 16時間/36時間
  'いちごタルト姫':       { deadlineType: 'use', bestBeforeMs: 20 * MINUTE_MS, useByMs: 50 * MINUTE_MS }, // 元: 8時間/20時間
  '抹茶ロール':           { deadlineType: 'use', bestBeforeMs: 20 * MINUTE_MS, useByMs: 50 * MINUTE_MS }, // 元: 8時間/20時間
  '毒きのこ':           { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS }, // 元: 4日/10日
  '大福おばけ':           { deadlineType: 'use', bestBeforeMs: 40 * MINUTE_MS, useByMs: 90 * MINUTE_MS }, // 元: 16時間/36時間
  'たい焼き忍者':         { deadlineType: 'use', bestBeforeMs: 60 * MINUTE_MS, useByMs: 3 * HOUR_MS }, // 元: 1日/3日
  'はなみ団子三兄弟':   { deadlineType: 'use', bestBeforeMs: 40 * MINUTE_MS, useByMs: 90 * MINUTE_MS }, // 元: 16時間/36時間
  '羊羹将軍':             { deadlineType: 'best', bestBeforeMs: 7 * HOUR_MS,  useByMs: 21 * HOUR_MS }, // 元: 7日/21日
  // 2026/12/19 追加: ライブラリ素材ボス8体(旧ボスと同じ期限帯。ぷかぷかいかは生ものなので短め)
  'ジンジャーブレッド将軍': { deadlineType: 'best', bestBeforeMs: 7 * HOUR_MS,  useByMs: 21 * HOUR_MS },
  'ぷかぷかいか':             { deadlineType: 'use',  bestBeforeMs: 20 * MINUTE_MS, useByMs: 50 * MINUTE_MS },
  'クラーケン大王':       { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS },
  'ブリトーファイター':     { deadlineType: 'best', bestBeforeMs: 7 * HOUR_MS,  useByMs: 21 * HOUR_MS },
  'まるパンファイター':     { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS },
  'バーガーファイター':   { deadlineType: 'use',  bestBeforeMs: 1 * HOUR_MS,  useByMs: 3 * HOUR_MS },
  'パンプキンナイト':     { deadlineType: 'best', bestBeforeMs: 8 * HOUR_MS,  useByMs: 24 * HOUR_MS },
  'わたあめおばけ':       { deadlineType: 'best', bestBeforeMs: 8 * HOUR_MS,  useByMs: 24 * HOUR_MS },
  'いちごスライム':       { deadlineType: 'use', bestBeforeMs: 20 * MINUTE_MS, useByMs: 50 * MINUTE_MS }, // 元: 8時間/20時間
  'パイナップル鎧武者':   { deadlineType: 'use', bestBeforeMs: 60 * MINUTE_MS, useByMs: 3 * HOUR_MS }, // 元: 1日/3日
  'ぶどう妖精トリオ':     { deadlineType: 'use', bestBeforeMs: 40 * MINUTE_MS, useByMs: 90 * MINUTE_MS }, // 元: 16時間/36時間
  'ココナッツ大将軍':     { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS }, // 元: 4日/10日
  'カニマン':             { deadlineType: 'use', bestBeforeMs: 60 * MINUTE_MS, useByMs: 3 * HOUR_MS }, // 元: 1日/3日
  'ケガ二マン':           { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS }, // 元: 4日/10日
  // 水しぶきの分身・海の精霊(ステージ5)はそもそも捕獲不可のため未掲載(=鮮度対象外のまま)

  // ステージ6(魚介のしま) — 2026/08/05 追加(モデル追加時に登録し忘れていたぶんをまとめて追加)
  'さけにぎり坊や':         { deadlineType: 'use', bestBeforeMs: 20 * MINUTE_MS, useByMs: 50 * MINUTE_MS }, // 元: 8時間/20時間(生ものなので短め)
  'たこやき一舟ボンバー':       { deadlineType: 'use', bestBeforeMs: 40 * MINUTE_MS, useByMs: 90 * MINUTE_MS }, // 元: 16時間/36時間
  'まぐろ一太刀':           { deadlineType: 'use', bestBeforeMs: 20 * MINUTE_MS, useByMs: 50 * MINUTE_MS }, // 元: 8時間/20時間(生ものなので短め)
  'えびフライ兵士':         { deadlineType: 'use', bestBeforeMs: 40 * MINUTE_MS, useByMs: 90 * MINUTE_MS }, // 元: 16時間/36時間
  'いくらの大群':           { deadlineType: 'use', bestBeforeMs: 30 * MINUTE_MS, useByMs: 70 * MINUTE_MS }, // 元: 12時間/28時間
  'うに大王':               { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS },     // 元: 4日/10日(ボス格)
  'あおカニ大王':           { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS },     // 2026/12/09 追加(ボス格)

  // ステージ7(焼肉のしま) — 2026/08/05 追加。溶岩グリルの熱で劣化がSTAGE7_HEAT_DECAY_MULT倍
  // 加速する環境なので、表の数値自体は他ステージと足並みを揃えている(体感の速さは環境倍率で出す)
  'ハンバーグ小僧':         { deadlineType: 'use', bestBeforeMs: 40 * MINUTE_MS, useByMs: 90 * MINUTE_MS }, // 元: 16時間/36時間
  'ぎょうざ忍者':           { deadlineType: 'use', bestBeforeMs: 40 * MINUTE_MS, useByMs: 90 * MINUTE_MS }, // 元: 16時間/36時間
  'ニワトリ番長':           { deadlineType: 'use', bestBeforeMs: 30 * MINUTE_MS, useByMs: 70 * MINUTE_MS }, // 元: 12時間/28時間(揚げ物は少し足が早い)
  'うでぐるぐるソーセージ': { deadlineType: 'use', bestBeforeMs: 60 * MINUTE_MS, useByMs: 3 * HOUR_MS },     // 元: 1日/3日(加工肉なので長持ち)
  'しゃぶしゃぶゆらり':     { deadlineType: 'use', bestBeforeMs: 15 * MINUTE_MS, useByMs: 35 * MINUTE_MS },  // 元: 6時間/14時間(薄切り生肉、全モンスター中もっとも足が早い)
  '溶岩ステーキ王':         { deadlineType: 'best', bestBeforeMs: 7 * HOUR_MS,  useByMs: 21 * HOUR_MS },      // 元: 7日/21日(ボス格、厚切りでよく焼けているぶん長持ち)

  // ステージ8(パン屋さんの島)・9(カニロードの城)・11(おにぎりロード) — 2026/12/03 追加。
  // 捕獲できるのに表へ未登録だった9種(登録が無いと鮮度管理の対象外になってしまう)。
  // パンは あんぱん地蔵・プレッツェルの騎士と同じ賞味期限型、カニは カニマンと同じ消費期限型にそろえた
  'くるくるクロワッサン':   { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS }, // 元: 4日/10日
  'メロンパンぼうや':       { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS }, // 元: 4日/10日
  'くいしんぼうバゲット':   { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS }, // 元: 4日/10日
  '大あくびフランスパン将軍': { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS }, // 元: 4日/10日(ボス格)
  'カニ衛兵隊長・壱':       { deadlineType: 'use', bestBeforeMs: 60 * MINUTE_MS, useByMs: 3 * HOUR_MS }, // 元: 1日/3日
  'カニ衛兵隊長・弐':       { deadlineType: 'use', bestBeforeMs: 60 * MINUTE_MS, useByMs: 3 * HOUR_MS }, // 元: 1日/3日
  'カニ衛兵隊長・参':       { deadlineType: 'use', bestBeforeMs: 60 * MINUTE_MS, useByMs: 3 * HOUR_MS }, // 元: 1日/3日
  'カニロード':             { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS }, // 元: 4日/10日(ボス格)
  'おにぎりロード':         { deadlineType: 'use', bestBeforeMs: 60 * MINUTE_MS, useByMs: 3 * HOUR_MS }, // 元: 1日/3日

  // ステージ12(不気味な森) — 2026/08/16 追加。栗は乾燥に強く日持ちする食材なので、
  // ボス格の中でも特に長めの数値にしている
  'マロンライダー':         { deadlineType: 'best', bestBeforeMs: 8 * HOUR_MS,  useByMs: 24 * HOUR_MS },      // 元: 8日/24日(ボス格、栗は保存が利く)
  // ステージ13追加モンスター。捕獲後も通常の食料モンスターとして鮮度管理する。
  'あんぱん地蔵':           { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS },
  'プレッツェルの騎士':     { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS },
  'ダークモンブラン':         { deadlineType: 'best', bestBeforeMs: 8 * HOUR_MS,  useByMs: 24 * HOUR_MS },
  // 2026/11/20 追加: ステージ14〜16。冷たい物・汁物は短く、干し物(乾物)は長めにして「干す=日持ちする」を体感できるようにしている
  'いちごかき氷の精':       { deadlineType: 'use',  bestBeforeMs: 20 * MINUTE_MS, useByMs: 50 * MINUTE_MS },
  'ソフトクリームの精': { deadlineType: 'use',  bestBeforeMs: 20 * MINUTE_MS, useByMs: 50 * MINUTE_MS },
  'キーンとひめ':           { deadlineType: 'best', bestBeforeMs: 6 * HOUR_MS,  useByMs: 18 * HOUR_MS },
  '干し柿ゴーレム':         { deadlineType: 'best', bestBeforeMs: 8 * HOUR_MS,  useByMs: 24 * HOUR_MS },
  'するめん':               { deadlineType: 'best', bestBeforeMs: 8 * HOUR_MS,  useByMs: 24 * HOUR_MS },
  '高野豆腐将軍':           { deadlineType: 'best', bestBeforeMs: 8 * HOUR_MS,  useByMs: 24 * HOUR_MS },
  '杏仁豆腐の精':           { deadlineType: 'use',  bestBeforeMs: 40 * MINUTE_MS, useByMs: 90 * MINUTE_MS },
  '小籠包ボム':             { deadlineType: 'use',  bestBeforeMs: 40 * MINUTE_MS, useByMs: 90 * MINUTE_MS },
  '龍のひげ飴の精':         { deadlineType: 'best', bestBeforeMs: 8 * HOUR_MS,  useByMs: 24 * HOUR_MS },
  // 2026/11/20 追加: 菌王3段階(つかまえられないが念のため)と、いい菌の仲間。発酵食品は日持ちが長い
  'ベタベタ菌王':           { deadlineType: 'best', bestBeforeMs: 6 * HOUR_MS,  useByMs: 18 * HOUR_MS },
  'ぷくぷく菌王':           { deadlineType: 'best', bestBeforeMs: 6 * HOUR_MS,  useByMs: 18 * HOUR_MS },
  'のこりび菌王':           { deadlineType: 'best', bestBeforeMs: 6 * HOUR_MS,  useByMs: 18 * HOUR_MS },
  // 2026/12/04 追加(eb): 菌王の仮の姿と、ステージ17の腐った食べ物。腐った食べ物は傷みが非常に早い
  '寄生虫ビブリオ':         { deadlineType: 'best', bestBeforeMs: 6 * HOUR_MS,  useByMs: 18 * HOUR_MS },
  'くされおにぎり':         { deadlineType: 'use',  bestBeforeMs: 20 * MINUTE_MS, useByMs: 45 * MINUTE_MS },
  'くさりたまご':           { deadlineType: 'use',  bestBeforeMs: 20 * MINUTE_MS, useByMs: 45 * MINUTE_MS },
  '麹の精':                 { deadlineType: 'best', bestBeforeMs: 12 * HOUR_MS, useByMs: 36 * HOUR_MS },
  // 2026/11/21 追加: イベント難破船。カビたパン・みかん・ハムは傷みやすく、ブルーチーズ(発酵・熟成)は日持ちが長い
  'カビパン海賊':           { deadlineType: 'use',  bestBeforeMs: 30 * MINUTE_MS, useByMs: 70 * MINUTE_MS },
  'カビみかん砲手':         { deadlineType: 'use',  bestBeforeMs: 30 * MINUTE_MS, useByMs: 70 * MINUTE_MS },
  'カビハム見張り':         { deadlineType: 'use',  bestBeforeMs: 30 * MINUTE_MS, useByMs: 70 * MINUTE_MS },
  'カビカビ船長':           { deadlineType: 'best', bestBeforeMs: 6 * HOUR_MS,  useByMs: 18 * HOUR_MS },
  'カビもち甲板員':         { deadlineType: 'use',  bestBeforeMs: 30 * MINUTE_MS, useByMs: 70 * MINUTE_MS },
  'カビきのこ航海士':       { deadlineType: 'use',  bestBeforeMs: 30 * MINUTE_MS, useByMs: 70 * MINUTE_MS },
  'カビケーキ調理長':       { deadlineType: 'use',  bestBeforeMs: 30 * MINUTE_MS, useByMs: 70 * MINUTE_MS },
  'ブルーチーズの精':       { deadlineType: 'best', bestBeforeMs: 12 * HOUR_MS, useByMs: 36 * HOUR_MS },
  // 第2章「忘れられた倉庫」: 賞味期限(best)と消費期限(use)のちがいを、そのまま鮮度の設定にしている
  //  ・缶づめ・卵・保存食は「賞味期限」(おいしさの目安。日持ちする)  ・お弁当は「消費期限」(安全の期限。短い)
  '期限切れ缶づめ兵':       { deadlineType: 'best', bestBeforeMs: 24 * HOUR_MS, useByMs: 72 * HOUR_MS },
  '期限切れおべんとう兵':   { deadlineType: 'use',  bestBeforeMs: 20 * MINUTE_MS, useByMs: 45 * MINUTE_MS },
  '期限切れ卵兵':           { deadlineType: 'best', bestBeforeMs: 3 * HOUR_MS,  useByMs: 9 * HOUR_MS },
  'たな卸し大佐':           { deadlineType: 'best', bestBeforeMs: 8 * HOUR_MS,  useByMs: 24 * HOUR_MS },
  '梅干しの精':             { deadlineType: 'best', bestBeforeMs: 36 * HOUR_MS, useByMs: 96 * HOUR_MS },
  // 2026/12/04 追加: 第3章「市場」・第4章「宇宙ステーション」の専用敵。
  // 生クリームの菓子は消費期限(短い)、あめ・焼き菓子・冷凍ものは賞味期限(長い)でそろえた
  'シュークリームぼうず':   { deadlineType: 'use',  bestBeforeMs: 30 * MINUTE_MS, useByMs: 70 * MINUTE_MS },
  'キャンディツイスト':     { deadlineType: 'best', bestBeforeMs: 24 * HOUR_MS, useByMs: 72 * HOUR_MS },
  'ねむたげフランスパン元帥': { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS },
  'マカロンの精':           { deadlineType: 'best', bestBeforeMs: 12 * HOUR_MS, useByMs: 36 * HOUR_MS },
  '冷凍庫の番人':           { deadlineType: 'best', bestBeforeMs: 24 * HOUR_MS, useByMs: 72 * HOUR_MS },
  'シャーベットの精':       { deadlineType: 'best', bestBeforeMs: 12 * HOUR_MS, useByMs: 36 * HOUR_MS },
  // 2026/12/14 追加(仲間化): おこげ龍は飴なので日持ちする。ロックゴーレムは
  // 石のため鮮度表に入れない(腐らない。ムキムキマンと同じ扱い)。
  'おこげ龍':             { deadlineType: 'best', bestBeforeMs: 8 * HOUR_MS,  useByMs: 24 * HOUR_MS },
  // Mint素材4点の新種。ゆで卵は消費期限型(卵兵は賞味期限型だが、ゆで卵は傷みやすい)、
  // チーズケーキは生菓子で短め、クロワッサンはパンと同じ賞味期限型、アボカドは果物で短め。
  'ゆでたまご兄弟':       { deadlineType: 'use',  bestBeforeMs: 40 * MINUTE_MS, useByMs: 90 * MINUTE_MS },
  'チーズケーキの精':       { deadlineType: 'use',  bestBeforeMs: 20 * MINUTE_MS, useByMs: 50 * MINUTE_MS },
  'バタークロワッサンぼうや': { deadlineType: 'best', bestBeforeMs: 4 * HOUR_MS,  useByMs: 10 * HOUR_MS },
  'アボカドの精':           { deadlineType: 'use',  bestBeforeMs: 40 * MINUTE_MS, useByMs: 90 * MINUTE_MS },
  // GLB素材6点の新種。鏡餅は日持ちする賞味期限型、にぎり2体は生もの・玉子で短め。
  'かがみもちさま':         { deadlineType: 'best', bestBeforeMs: 12 * HOUR_MS, useByMs: 36 * HOUR_MS },
  'えびにぎり坊や':         { deadlineType: 'use',  bestBeforeMs: 20 * MINUTE_MS, useByMs: 50 * MINUTE_MS },
  'たまごにぎり坊や':       { deadlineType: 'use',  bestBeforeMs: 30 * MINUTE_MS, useByMs: 70 * MINUTE_MS },
  // Sketchfab素材の新種。アイス2体は溶けやすい消費期限型で短め、
  // どら焼き・カステラは焼き菓子で賞味期限型。
  'しゃりしゃりスイカバー':         { deadlineType: 'use',  bestBeforeMs: 15 * MINUTE_MS, useByMs: 40 * MINUTE_MS },
  '抹茶アイス侍':         { deadlineType: 'use',  bestBeforeMs: 15 * MINUTE_MS, useByMs: 40 * MINUTE_MS },
  'どら焼き職人':         { deadlineType: 'best', bestBeforeMs: 6 * HOUR_MS,  useByMs: 18 * HOUR_MS },
  'ふわふわカステラ':         { deadlineType: 'best', bestBeforeMs: 8 * HOUR_MS,  useByMs: 24 * HOUR_MS },
  // Sketchfab素材の新種。野菜・果物は消費期限型。
  'ぷちぷちとうもろこし':     { deadlineType: 'use',  bestBeforeMs: 40 * MINUTE_MS, useByMs: 90 * MINUTE_MS },
  'もりもりブロッコリー':     { deadlineType: 'use',  bestBeforeMs: 40 * MINUTE_MS, useByMs: 90 * MINUTE_MS },
  'ねこバナナ':               { deadlineType: 'use',  bestBeforeMs: 30 * MINUTE_MS, useByMs: 70 * MINUTE_MS },
  'にんじんナイト':           { deadlineType: 'use',  bestBeforeMs: 60 * MINUTE_MS, useByMs: 120 * MINUTE_MS },
};

/* ---------------------------------------------------------
   鮮度の「良い側」(2026/11/04 追加)
   これまでの鮮度は「悪くなったときの罰(食中毒など)」だけで、新鮮でいる理由が
   「食中毒を避けること」しか無かった。新鮮なうちに得をする仕組みを足す:
     ・戦闘: 新鮮なうちは こうげき+5%(もうすぐ期限になると消える / 賞味期限切れは-10%)
     ・食べる: 食べたときの永続強化・全員HP回復の強さが鮮度で変わる(新鮮=満額 / もうすぐ期限=85% / 賞味期限切れ=50%)
     ・食べ頃: 追熟する食材(RIPENING_TABLE。いまはココナッツ大将軍だけ)は、
       「まだ固い → 食べ頃(最高) → 熟しすぎ」と変わる。ほかは新鮮なときが最高。
       → 「待つか、今食べるか」を選ぶ理由になる。パイナップル・いちごは追熟しない(豆知識と同じ)
   数値は下の定数だけ書き換えれば調整できる。
--------------------------------------------------------- */
const FRESHNESS_FRESH_ATK_MULT = 1.05; // 新鮮なうちの戦闘ボーナス(こうげき)
const FRESHNESS_PEAK_ATK_MULT  = 1.15; // 食べ頃(追熟のピーク)の戦闘ボーナス
/** 食べたときの強さ(永続強化・全員HP回復)の倍率。段階 = freshness.ts の FreshnessPhase */
const FRESHNESS_EAT_MULT = {
  peak: 1.5,     // 食べ頃
  fresh: 1,      // 新鮮(満額)
  overripe: 1,   // 熟しすぎ(まだ満額。ただし傷みはじめる)
  unripe: 0.7,   // まだ固い
  aging: 0.85,   // もうすぐ期限(消費期限型。まだ安全だが新鮮ボーナスは終わり)
  stale: 0.5,    // 賞味期限切れ(賞味期限型。味が落ちた)
  spoiled: 0,    // 消費期限切れ(食中毒の抽選。強化も回復も無し)
} as const;
/** 追熟する食材。peakStartMs〜peakEndMs が「食べ頃」(鮮度の経過時間。賞味期限より前に収める) */
const RIPENING_TABLE: Record<string, { peakStartMs: number; peakEndMs: number }> = {
  'ココナッツ大将軍': { peakStartMs: 90 * MINUTE_MS, peakEndMs: 210 * MINUTE_MS }, // 賞味期限(4時間)の手前に食べ頃がある
};

/**
 * 胃袋システム (2026/08/01 追加, 仕様書「11_胃袋システム」より)
 * 既存のスタミナ制度(MAX_STAMINA/STAMINA_COST_STAGE)を「胃袋」と呼び替えて流用する。
 * 【確定】壁時計による自動回復(STAMINA_REGEN_MS)は廃止。回復手段は
 * 「ボックス(冷蔵庫)の子を食べる」か「桜餅の非常食」のみになる。
 */
const STOMACH_EAT_RESTORE      = 1; // ボックスの子を1体食べるごとに胃袋+1 (回復量は未決定パラメータ。たたき台として採用)

/**
 * 釣り→タケオ好感度システム (2026/08/02 追加、2026/08/03 復元)
 * 釣った魚をタケオに渡すたびに好感度が貯まり、しきい値に達すると恒久的な仲間になる。
 * タケオは食べ物モンスターではない(FRESHNESS_TABLEに未登録)ため、恒久メンバーになっても
 * 鮮度・食中毒システムの対象外のまま=「腐らない」がそのまま彼の個性として活きる。
 */
// タケオの正式加入はステージ12クリア時に一本化。魚渡しは好感度・会話イベント専用。
const TAKEO_RECRUIT_FISH_THRESHOLD = 5; // 旧セーブ/既存参照との互換用(加入判定には使用しない)
const EMERGENCY_FOOD_RESTORE   = 1; // 桜餅の非常食1個で胃袋+1 (最低限だけ回復、という仕様書の方針に合わせる)。値段は EMERGENCY_FOOD_PRICE(300コイン)

/**
 * 食中毒システム (2026/08/01 追加, 仕様書「12_食中毒システム(理不尽版)」より)
 * ボックスの子を食べた瞬間に安全/食中毒を内部で確定させるが、結果はプレイヤーに見せない。
 * 実際に効果が出るのは、次に胃袋を消費してステージへ出発したタイミング(=consumeStamina呼び出し)。
 * 発生確率・デバフの重さは仕様書では未設計のため、以下はたたき台として設定した具体値。
 * 「賞味期限切れ→軽い/確率低い/発動が遅い」「消費期限切れ→重い/確率高い/そのステージで即」の
 * 方向性(仕様書に明記)だけは厳密に守っている。
 *
 * 2026/08/02 修正: hpDamagePerTick(固定値)だと、レベルが上がってmaxHpが伸びるほど
 * 相対的にどんどん軽くなり、終盤には「理不尽さ」がほぼ消えてしまう問題があった。
 * hpDamagePercentPerTick(発動時点のmaxHpに対する割合)に変更し、序盤〜終盤まで
 * 一貫した脅威度を保つようにした(実際のダメージ量は activateFoodPoison() 側で算出)。
 */
// 2026/12/16 追加(ユーザー決定): 食中毒中は戦闘コマンドがランダムになり、
// 3ターン以内に勝てなければゲームオーバー。薬・島帰還・休むで治せる。
const FOOD_POISON_BATTLE_ROUNDS = 3;
const FOOD_POISON_CONFIG: { EXPIRED: FoodPoisonTierConfig; SPOILED: FoodPoisonTierConfig } = {
  // 2026/10/13 変更: 賞味期限切れ(EXPIRED)は「おいしさの期限切れ」で安全には問題ないため、食べても
  // 食中毒の抽選をしなくなった(rollFoodPoisonByStatusは消費期限切れ=SPOILEDだけ抽選する)。
  // このEXPIRED設定は、変更前のセーブに残っている「発動待ちのEXPIRED食中毒」を正しく発動させるためだけに残してある。
  EXPIRED: { // (旧)賞味期限切れ個体を食べた場合
    chance:        0.15,  // 発動確率 低め
    slowOnset:     true,  // 「発動が遅い」= 50%の確率でもう1回分、発動を先送りする
    hpDamagePercentPerTick: 0.05, // maxHpの5% × 3回 = 合計およそ15%
    tickCount:       3,
    tickIntervalMs:  4000,
    screenShake:     false,
    rewardMult:      0.8, // そのステージのコイン・経験値を20%減
    label: '賞味期限切れ',
  },
  SPOILED: { // 消費期限切れ個体を食べた場合
    chance:        0.45,  // 発動確率 高め
    slowOnset:     false, // 発動が早い(先送りしない=次の出発で即)
    hpDamagePercentPerTick: 0.10, // maxHpの10% × 5回 = 合計およそ50%
    tickCount:       5,
    tickIntervalMs:  3000,
    screenShake:     true, // 操作が乱れる演出(画面が揺れる)
    rewardMult:      0.5, // そのステージのコイン・経験値を50%減
    label: '消費期限切れ',
  },
};

/**
 * つかまえる回数制限 (2026/07/28 追加)
 * ステージに出発するたびにリセットされ、成功・失敗を問わず1回使うごとに1減る。
 * 0になると「つかまえる」コマンドはグレーアウトして選べなくなる。
 */
const MAX_CAPTURE_USES = 10;

/**
 * BGMファイルのパス設定 (2026/07/26 追加、2026/07/26 音源反映)
 * audio/ フォルダに実際の音源ファイルを配置済み。
 * ファイル名を変えたい場合はここのパスを差し替えるだけで全シーンに反映される。
 */
const BGM_PATHS: Record<string, string> = {
  // --- 現在使用中 ---
  title:      'audio/title.bin',         // タイトル画面
  island:     'audio/island.bin',        // 島マップ(ハブ)
  // 船移動の海域別BGM (2026/12/08 反映): PeriTune の楽曲。
  // ひだまり海とうみかぜ海は同じ曲、あらなみ海としんかい・封印海域も同じ曲。
  // 利用規約(https://peritune.com/about/)に沿い、音源そのものを配布しないよう
  // .bin 形式(XORエンコード)で同梱し、再生時に復号する(audio.ts の playEncodedBgm)。
  sailArea1:  'audio/sail_area1.bin',    // ひだまり海 (Emerald Hill / PeriTune)
  sailArea2:  'audio/sail_area1.bin',    // うみかぜ海 (ひだまり海と同じ曲)
  sailArea3:  'audio/sail_area3.bin',    // あらなみ海 (Frosylva / PeriTune)
  sailArea4:  'audio/sail_area4.bin',    // しんかい封印海域 (Dim2 / PeriTune。2026/12/13 Depthbornから差し替え)
  shop:       'audio/shop.bin',          // どうぐや
  box:        'audio/box.bin',           // パーティ(ボックス)/ずかん画面 (2026/12/06 ガチャ削除で改名)
  stage1:     'audio/stage1.bin',        // ステージ1 (ケーキのしま) 1F/2F探索中
  stage2:     'audio/forest_plain.bin',  // ステージ2 (わがしのしま) 1F/2F探索中
  stage3:     'audio/peaceful_beach.bin',// ステージ3 (フルーツパーラーのしま) 1F/2F探索中
  battle:     'audio/battle.bin',        // 通常戦闘 (ボス以外)
  boss1:      'audio/punipuni.bin',      // ステージ1ボス(バースデーケーキ王) (2026/12/16 音楽の卵「ぷにぷに警報」へ。序盤ボス)
  boss2:      'audio/tatami.bin',        // ステージ2ボス(ジンジャーブレッド将軍) (2026/12/16 音楽の卵「畳の上の死闘」へ。ステージ2ボスだけ。EXはboss10のまま)
  boss3:      'audio/punipuni.bin',      // ステージ3ボス(ココナッツ大将軍) (2026/12/16 音楽の卵「ぷにぷに警報」へ。序盤ボス)
  boss4:      'audio/boss_alt3.bin',     // ステージ4ボス(ケガ二マン)
  boss5:      'audio/sea.bin',           // ステージ5ボス(ぷかぷかいか) (2026/12/14 ボス曲の種類を増やすため海の曲へ)
  stage4:     'audio/sea.bin',           // ステージ4 (カニ軍団のしま) イカダ探索中
  stage5:     'audio/peaceful_stage.bin',// ステージ5 (海の精霊の修行の場) 探索中
  stage6:     'audio/upbeat_area.bin',   // ステージ6 (魚介のしま) 探索中 (2026/08/04 追加)
  boss6:      'audio/warning.bin',       // ステージ6ボス(クラーケン大王) (2026/12/16 音楽の卵「わーにんぐ！」へ。中盤ボス)
  stage7:     'audio/stage7.bin',        // ステージ7 (焼肉のしま) 探索中 (2026/12/09 PeriTune「Prairie3」へ差し替え。砂漠曲の流用を解消)
  boss7:      'audio/boss6.bin',         // ステージ7ボス(ブリトーファイター) (2026/12/16 余ったPeriTune「Raid_FolkMetal2」を割り当て。海中庭園の使い回しを解消)
  // 2026/09/03 追加: stage8/boss8/stage9/boss9が未登録で、getStageBgm()/getBossBgm()の
  // フォールバックによりステージ1(ケーキのしま)の曲が流用されてしまっていたバグを修正。
  stage8:     'audio/title.bin',          // ステージ8 (パン屋さんの島) 探索中(title.mp3と同一音源のため統合)
  boss8:      'audio/warning.bin',       // ステージ8ボス(まるパンファイター) (2026/12/16 音楽の卵「わーにんぐ！」へ。中盤ボス)
  stage9:     'audio/stage9.bin',        // ステージ9(カニロードの城)探索中 (2026/12/10 PeriTune「Limpid_Water」へ差し替え。戦闘曲Fight2の探索流用を解消。衛兵隊長3連戦+タケオ戦は戦闘側の緊張グループ曲のまま)
  boss9:      'audio/goshin.bin',        // ステージ9 本当のボス(カニロード) (2026/12/16 音楽の卵「護身」へ。中盤後半の少し重いボス)
  stageClear: 'audio/stage_clear.bin',   // ステージクリア時(1回だけ再生)
  shrine:     'audio/stage10.bin', // 学びの回廊: 神社用BGM (2026/12/09 stage10と合わせてPeriTune「Strategy4」へ)
  // 2026/10/21 追加: stage10が未登録で、戦闘後やパーティ画面を閉じた時にステージ1(ケーキのしま)の曲へフォールバックしていた。
  // 入口(maze-stage10.ts)で流しているshrineと同じ曲にそろえる。
  stage10:    'audio/stage10.bin', // ステージ10 (証の祭壇) 探索中 (2026/12/09 PeriTune「Strategy4」へ差し替え。ボス曲の探索流用を解消)
  boss10:     'audio/strong_enemy.bin',  // EXステージ(証の祭壇)の色違い強敵戦用 (2026/12/10 緊張グループ曲 Fight2 へ復帰)
  stage11:    'audio/haunted_house.bin', // ステージ11(？？？)探索中 (2026/08/12 追加。消えゆく灯りの不穏さに合わせ、今まで未使用だった曲を活用)
  boss11:     'audio/boss_alt2.bin',     // ステージ11ボス戦(バーガーファイター) (2026/12/16 余った坂田白「差引き零」を割り当て。Blood Curdlingの使い回しを解消)
  stage12:    'audio/forest_plain.bin',  // ステージ12(不気味な森)探索中 (2026/08/15 追加)
  boss12:     'audio/warning.bin',       // ステージ12ボス戦(マロンライダー) (2026/12/16 音楽の卵「わーにんぐ！」へ。中盤ボス)
  stage13:    'audio/autumn_forest.bin', // ステージ13(桜餅の記憶)探索中
  boss13:     'audio/goshin.bin',        // ステージ13ボス戦(ダークモンブラン) (2026/12/16 音楽の卵「護身」へ。中盤後半の少し重いボス。探索曲との使い回しも解消)
  // 2026/11/20 追加: ステージ14〜16。今まで予備だった曲(雪・砂漠の別バージョン・不思議な森)を活用。
  stage14:    'audio/snow_stage.bin',        // ステージ14(ひえひえの雪国)探索中
  boss14:     'audio/boss14.bin',          // ステージ14ボス(キーンとひめ) (2026/12/09 PeriTune「Gothic_Dark」へ差し替え。使い回し解消)
  stage15:    'audio/desert.bin',       // ステージ15(ほしがきの砂漠)探索中。2026/12/08 出どころ不明のdesert_lineから差し替え
  boss15:     'audio/boss15.bin',           // ステージ15ボス(パンプキンナイト) (2026/12/09 PeriTune「Raid2」へ差し替え。探索曲と同一だった問題を解消)
  stage16:    'audio/mysterious_forest.bin', // ステージ16(龍のひげ飴の谷)探索中
  boss16:     'audio/boss105.bin',       // ステージ16ボス(わたあめおばけ) (2026/12/16 余ったPeriTune「Raid_FolkMetal」を割り当て。海中庭園の使い回しを解消)
  // 2026/12/04 追加(eb): ステージ17(最終決戦の間)。既存曲の使い回し(新しいmp3は無い)。
  // のこりび菌王戦だけは BOSS_BGM_BY_TYPE_IDX で finalBattle が優先される。
  stage17:    'audio/haunted_house.bin',     // ステージ17(最終決戦の間)探索中
  boss17:     'audio/dragon_stage.bin',      // ステージ17ボス(菌王との最終戦。のこりび菌王は専用曲が優先)
  // 2026/12/10 追加(無限の島): 既存曲の流用(新規音源なし)。探索は階層テーマで
  // 歴代ステージの曲を巡回し、ボス戦はステージ17ボス曲を使う。
  stage18:    'audio/mysterious_forest.bin', // 無限の島(探索の既定。実際は階層テーマで巡回) (2026/12/16 Blood Curdlingの使い回しを分けるため不思議な森の曲へ)
  boss18:     'audio/strong_enemy.bin',      // 無限の島の中ボス・しんかいの主 (2026/12/14 緊張グループ曲へ)
  // 2026/12/08 差し替え: ラスボス専用曲を PeriTune「Epic Battle」へ変更(ユーザーの決定)。
  // 旧曲(自作・歌詞入り)は削除済み。.bin はエンコード済み音源(audio.ts で復号)。
  // のこりび菌王(最終形態・覚醒復活フェーズ含む)で BOSS_BGM_BY_TYPE_IDX 経由で引く。
  finalBattle: 'audio/final_battle.bin',     // ステージ17最終形態(のこりび菌王)の専用曲
  // 2026/11/21 追加: イベント難破船(ステージ番号101)。音源は余っていないので、雰囲気の合う既存曲を使い回す
  stage101:   'audio/haunted_house.bin',     // 難破船の探索中
  boss101:    'audio/stage_generic1.bin',    // カビカビ船長 (2026/12/16 余ったwatson「Orange」を割り当て。PsychoChemicalの使い回しを解消)
  // 第2章「忘れられた倉庫」(ステージ番号102)。こちらも既存曲の使い回し
  stage102:   'audio/stage_generic1.bin',    // 倉庫の探索中
  boss102:    'audio/boss1.bin',             // たな卸し大佐 (2026/12/16 watson「PsychoChemical」はここだけに)
  // 2026/12/04 追加: stage103/boss103が未登録で、ステージ1の曲へフォールバックしていた(8・9・10と同じ登録漏れ)。
  // 2026/12/04 変更(流用解消): ボスが専用の「ねむたげフランスパン元帥」になり、探索曲も
  // タイトル曲(title.mp3)から、どうぐやのテーマ(shop.mp3)へ差し替えた。
  // 「市場で買い物をする場所」らしさを音でも出すため。新規MP3は作らない。
  stage103:   'audio/shop.bin',              // おかし工房の市場の探索中(市場のテーマ)
  boss103:    'audio/boss103.bin',          // ねむたげフランスパン元帥 (2026/12/09 PeriTune「Flap2」へ差し替え。使い回し解消)
  stage104:   'audio/upbeat_area.bin',       // 星くず宇宙ステーション
  boss104:    'audio/boss104.bin',      // 冷凍庫の番人 (2026/12/09 PeriTune「Crisis」へ差し替え。通常戦闘曲の流用を解消)
  // 2026/12/08 追加(夜間監査): イベント105「魚のうらみ」が未登録でステージ1/ボス1曲へ
  // フォールバックしていたため、魚介・海の雰囲気に合う既存曲を割り当てる
  stage105:   'audio/stage105.bin',      // 魚のうらみ 探索中 (2026/12/09 PeriTune「Splash」へ差し替え)
  boss105:    'audio/goshin.bin',        // 魚のうらみ ボス戦 (2026/12/16 音楽の卵「護身」へ。中盤後半の少し重いボス)
  // 2026/08/17 追加: 各ステージの「村(入口の安全エリア)」共通BGM。
  // 以前は村エリアでもダンジョン探索用BGMをそのまま流用していて、
  // 「村なのに探索中と同じ緊張感の曲」で無機質に感じる、との指摘を受けて分離した。
  // 村エリアの共通BGM(island.mp3と同一音源のため、2026/11/30にplaza.mp3から統合)。
  village:    'audio/village.bin',       // 各ステージの村エリア(ダンジョン入口の安全地帯)共通BGM (2026/12/10 PeriTune「Village_Fete」へ差し替え。島の曲との使い回しを解消。島と広場は現行のまま)
  ending:     'audio/ending.bin',        // エンディング (2026/12/10 PeriTune「PV_Emotional」へ差し替え。タイトル曲の使い回しを解消)

  // 2026/12/16 追加(BGM8曲): 音楽の卵(takai)とPeriTune「Conjurer」。
  // いずれもループ版音源をmp3化し、.bin(XORエンコード)で同梱する。台帳は docs/music-credits.md。
  clown:      'audio/conjurer.bin',      // ピエロ戦闘(悪夢のポップコーンピエロ) (PeriTune「Conjurer」)
  battleStage1: 'audio/encount.bin',     // ステージ1の道中戦闘だけ (音楽の卵「えんかうんとっ」。探索曲はstage1のまま)
  battleLate: 'audio/shinrisen.bin',     // ステージ13〜15の道中敵だけ (音楽の卵「心理戦」。16・17はFight2のまま)
  fight:      'audio/fight.bin',         // 対戦・アリーナ・トレーナー戦 (音楽の卵「ファイッ」。協力には広げない)
  // 2026/12/17 追加(ユーザー依頼): おこげ龍は赤いゲートに入った時点から
  // どす黒い曲にし、戦闘中も同じ曲を続ける。既存曲 PeriTune「Gothic_Dark」
  // (台帳 docs/music-credits.md)を割り当て、新規音源は増やさない。
  // (watson「Blood Curdling」は既に3か所で使用中のため、使い回し上限を守ってこちらにした)
  dragonDark: 'audio/boss14.bin', // おこげ龍(赤いゲートの先〜戦闘) (PeriTune「Gothic_Dark」)
  // strongEnemy は緊張グループの通常戦闘曲 (BATTLE_BGM_TENSION_STAGES 側で使う)。
  strongEnemy:   'audio/strong_enemy.bin',    // 2026/12/10 PeriTune「Fight2」へ差し替え(緊張グループの通常戦闘曲。以前は battle.bin と同一ファイルで2グループ制が無効だった)
};

/**
 * ステージ番号から探索中BGMを取得する (2026/07/28 追加)
 * ステージが増えるたびに if/三項演算子を継ぎ足していたのをやめて、一箇所にまとめた。
 * @param {number} stageNo
 * @returns {string}
 */
function getStageBgm(stageNo: number): string {
  const path = BGM_PATHS[`stage${stageNo}`];
  if (!path) console.warn(`[BGM] stage${stageNo} が未登録のため stage1 の曲へフォールバックします`);
  return path ?? BGM_PATHS.stage1 ?? '';
}

/**
 * ステージ番号からボス戦BGMを取得する (2026/07/28 追加)
 * @param {number} stageNo
 * @returns {string}
 */
function getBossBgm(stageNo: number): string {
  const path = BGM_PATHS[`boss${stageNo}`];
  if (!path) console.warn(`[BGM] boss${stageNo} が未登録のため boss1 の曲へフォールバックします`);
  return path ?? BGM_PATHS.boss1 ?? '';
}

/**
 * 海域番号から船移動BGMを取得する (2026/12/08 追加)
 * @param {number} areaId 1〜4
 * @returns {string}
 */
function getSailBgm(areaId: number): string {
  return BGM_PATHS[`sailArea${areaId}`] ?? BGM_PATHS.island ?? '';
}

/**
 * ボスの種族番号ごとのBGM (2026/12/03 追加 dw)
 * 最終ボスだけ専用曲にするための表。ここに無い種族は今まで通りステージ番号の曲。
 * のこりび菌王(ENEMY_TYPES idx54)はステージ16の連戦の最後のボス(最終ボス)。
 * 当初は未使用だった stageGeneric1 を仮あてし、2026/12/04 に自作の専用曲へ、
 * 2026/12/08 に PeriTune「Epic Battle」へ差し替えた(この表の引き方は変えていない)。
 */
const BOSS_BGM_BY_TYPE_IDX: Record<number, string> = {
  54: BGM_PATHS.finalBattle ?? '',
  // 2026/12/17 追加(ユーザー依頼): おこげ龍(idx81)はステージ16通常ボスの
  // 曲(boss16)ではなく、赤いゲートに入った時点からのどす黒い曲を戦闘でも
  // そのまま続ける。アリーナ入場側(maze-stage14-16.ts)も同じ曲を引くため、
  // 戦闘開始時の playBgm は同曲判定で頭に戻らず連続する。
  81: BGM_PATHS.dragonDark ?? '',
};

/**
 * 戦闘用のボス戦BGMを取得する (2026/12/03 追加 dw)
 * enemyTypeIdx が BOSS_BGM_BY_TYPE_IDX にあればその曲、無ければ今までの getBossBgm(stageNo)。
 * @param {number} stageNo
 * @param {number} [enemyTypeIdx] 敵の種族番号(ENEMY_TYPES の添字。無ければステージ番号の曲)
 * @returns {string}
 */
function getBossBgmForBattle(stageNo: number, enemyTypeIdx?: number): string {
  if (typeof enemyTypeIdx === 'number' && BOSS_BGM_BY_TYPE_IDX[enemyTypeIdx]) {
    return BOSS_BGM_BY_TYPE_IDX[enemyTypeIdx]!;
  }
  return getBossBgm(stageNo);
}

/**
 * ステージごとの通常戦闘(雑魚戦)BGM (2026/12/05 追加)
 * 今まで通常戦闘は全ステージ共通で battle.mp3 だったため、ステージのテーマに合わせて
 * 割り当てる。使える戦闘向きの曲は battle.mp3 と strong_enemy.mp3(PeriTune「Fight2」)の2曲
 * (他は探索曲・ボス曲・専用演出曲)なので、割り当ては2グループ制にする:
 *   ・通常グループ(表に無いステージ): battle.mp3(従来通り)
 *   ・緊張グループ(下の表): strong_enemy.mp3(強敵戦の曲。boss6/boss10や
 *     ムキムキマン挑戦で「格上の戦い」の曲として使われてきた実績がある)
 * ボス戦BGM(getBossBgm / getBossBgmForBattle)とは別系統で、ボス曲の割り当ては変えない。
 * 対戦(PvP)は従来通り battle.mp3 固定(online-room.ts 側で直接引いている)。
 */
const BATTLE_BGM_BY_STAGE: Record<number, string> = {
  1:  BGM_PATHS.battleStage1 ?? '', // ケーキのしま: 道中戦闘だけ「えんかうんとっ」(2026/12/16。探索曲は今のまま)
  13: BGM_PATHS.battleLate ?? '', // 桜餅の記憶: 道中敵だけ「心理戦」(2026/12/16)
  14: BGM_PATHS.battleLate ?? '', // ひえひえの雪国: 道中敵だけ「心理戦」(2026/12/16)
  15: BGM_PATHS.battleLate ?? '', // ほしがきの砂漠: 道中敵だけ「心理戦」(2026/12/16。16・17はFight2を残す)
  7:  BGM_PATHS.strongEnemy ?? '', // 焼肉のしま: 灼熱と煙の危険な島(長居は禁物)
  9:  BGM_PATHS.strongEnemy ?? '', // カニロードの城: 衛兵との戦いが続く王城(探索曲も strong_enemy で統一感がある)
  10: BGM_PATHS.strongEnemy ?? '', // 試練の祭壇: 試練の場(EXボス曲 boss10 と同じ曲で揃える)
  11: BGM_PATHS.strongEnemy ?? '', // ？？？: 灯りだけが残る深い闇
  12: BGM_PATHS.strongEnemy ?? '', // 不気味な森: 視線を感じる湿った森
  16: BGM_PATHS.strongEnemy ?? '', // 龍のひげ飴の谷: 封印に近づく終盤の谷
  17: BGM_PATHS.strongEnemy ?? '', // 最終決戦の間: 菌王との決戦を控えた間
};

/**
 * 通常戦闘(雑魚戦)用のBGMを取得する (2026/12/05 追加)
 * BATTLE_BGM_BY_STAGE にあるステージはその曲、無ければ従来の battle.mp3。
 * @param {number} stageNo
 * @returns {string}
 */
function getBattleBgm(stageNo: number): string {
  return BATTLE_BGM_BY_STAGE[stageNo] ?? BGM_PATHS.battle ?? '';
}

/**
 * ボスの捕獲難易度 (2026/07/25 追加)
 * 以前はボスを一切つかまえられなかったバグを修正し、
 * 通常より低い成功率で捕獲を試せるようにする倍率
 */
const BOSS_CATCH_PENALTY = 0.4; // 2026/08/03 修正: 捕獲確率が高すぎるとの指摘により0.55→0.4に引き下げ

/**
 * セーブデータ (2026/07/24 追加)
 * SAVE_KEY: localStorageのキー。プレイヤーのデータを消さないために変更しない。
 * SAVE_VERSION: data.version フィールドで管理するスキーマバージョン。
 *   2026/12/10 変更(旧クライアントのバージョンずれ対策): 以前は「破壊的変更の
 *   ときだけ上げる」運用だったが、項目追加後も version 4 のままだったため、
 *   古いクライアントが新しいセーブを読み込んで保存・同期すると新項目が無言で
 *   消えることが実測で確定した。今後は項目の追加・削除・型変更のいずれでも SAVE_VERSION を上げる。
 *   あわせて save.ts の migrateSaveData() に v(前) → v(後) の変換(不足項目の
 *   補完)を追記すること。未来版ガード(isFutureSaveVersion)が
 *   古いクライアントの読み込み・上書きを止める前提になる。
 *
 * 2026/08/17: v1→v2。フィールドの追加のみで互換性は保つが、バージョン管理の
 * 土台(migrateSaveData関数)を導入するためバージョン番号を上げた。
 * 2026/12/06: v3→v4。おまつり・畑の削除に伴い、まつりの実りを換金する破壊的変更。
 * 2026/12/10: v4→v5。v4 以降に追加された項目(プレゼント付与済み記録・家具の
 * 効果・ボスラッシュ・無限の島・船移動・店の品揃え等)を古いクライアントの
 * 上書きから守るため版を上げ、不足項目の補完を移行に入れた。
 * 2026/12/11: v5→v6。みはらし台と朝の拾い物の撤去に伴い、みはらし台の
 * 所持・設置を取り除いてコインを返金する破壊的変更。
 * 2026/12/13: v6→v7。フィールド戦闘の試作の記録 fieldBattle を追加(不足項目の補完のみ)。
 * 2026/12/18: v7→v8。冷蔵庫の配置(段・マス・ページ)・期限印字・ラップ判定を個体へ追加。
 */
const SAVE_KEY     = 'capture_rpg_save_v1';
const SAVE_VERSION = 8;

/**
 * レア度別 装備ステータスボーナス (1個あたり)
 * 未決定事項: 具体的な数値は暫定値 — 実装後にバランス調整予定
 */
// 2026/12/09 変更(装備レア度の段階分け・星5は破格): 星5は希少さに見合う
// 破格の性能にするため、星4 (hp12/atk5) の約2.6倍 (hp32/atk13) へ引き上げた。
// 2026/12/14 変更(星5異次元強化): 「まだ弱い範疇」との要望で星4の5倍
// (hp60/atk25) へ。1式合計は HP+180/ATK+76 (星4一式 HP+36/ATK+16 の5倍/4.75倍)。
// シミュレーション (推奨Lv相当パーティ・代表ボス4体) で平均ターンは
// 星4一式5.0〜6.7 / 旧星5一式3.7〜5.0 / 新星5一式2.5〜3.2。
// 星4以下は不変。所持済みの星4以上は読み込み時に再計算して追随する
// (party.ts の refreshHighRarityEquipStats) ので、既存セーブの星5にも付く。
const EQUIP_STAT_BY_RARITY: Record<Rarity, { hp: number; atk: number }> = {
  1: { hp:  2, atk: 1 },
  2: { hp:  4, atk: 2 },
  3: { hp:  7, atk: 3 },
  4: { hp: 12, atk: 5 },
  5: { hp: 60, atk: 25 },
};

/**
 * 部位ごとの得意な能力 (2026/11/14 追加)
 * レア度ごとの基本値(EQUIP_STAT_BY_RARITY)に部位ごとの倍率をかけて、装備の数値を決める。
 *   あたま = こうげき型(攻撃力が高く、HPは低め) / からだ = たいりょく型(HPが高く、攻撃力は低め) / あし = バランス型(基本値のまま)
 * これまでは3部位とも同じ数値で、どの部位がどう違うのか分からなかった。合計の強さはほぼ同じにしてある。
 * ※すでに持っている装備・装備中の装備は、アイテムが自分の数値(hpBonus/atkBonus)を持っているので変わらない。新しく手に入る装備から。
 */
const EQUIP_PART_STAT_BIAS: Record<EquipPartKey, { hp: number; atk: number }> = {
  '頭': { hp: 0.7, atk: 1.3 },
  '服': { hp: 1.3, atk: 0.7 },
  '足': { hp: 1.0, atk: 1.0 },
};
const EQUIP_PART_TRAIT_LABELS: Record<EquipPartKey, string> = { '頭': 'こうげき型', '服': 'たいりょく型', '足': 'バランス型' };
function getEquipStat(part: EquipPartKey, rarity: Rarity): { hp: number; atk: number } {
  const base = EQUIP_STAT_BY_RARITY[rarity];
  const bias = EQUIP_PART_STAT_BIAS[part] || { hp: 1, atk: 1 };
  return { hp: Math.max(1, Math.round(base.hp * bias.hp)), atk: Math.max(1, Math.round(base.atk * bias.atk)) };
}
window.getEquipStat = getEquipStat;
window.EQUIP_PART_TRAIT_LABELS = EQUIP_PART_TRAIT_LABELS;

/**
 * レア度別 装備の売却価格(コイン) (2026/08/13 追加)
 * どうぐやの「売却する」タブで使用。宝箱で装備を集めて即売却を繰り返して
 * 稼ぐ抜け道にならないよう、買い戻しより明確に割安な水準にしている。
 */
const EQUIP_SELL_PRICE_BY_RARITY: Record<Rarity, number> = {
  1: 8,
  2: 15,
  3: 30,
  4: 60,
  // 2026/12/09 変更(星5は破格): 性能の引き上げに合わせて売却価格も上げる
  5: 500,
};

/* =========================================================
   レベルアップ / 経験値 (仕様書4-1,4-2,4-3)
   最大レベル100 / EXP計算式: 指数的成長カーブ
========================================================= */
const MAX_LEVEL = 100;

/**
 * 次のレベルアップに必要なEXP
 * @param {number} lv - 現在のレベル (1〜99)
 * @returns {number}
 */
/**
 * 次のレベルに必要な経験値 (2026/08/15 調整: 「1ステージにつき+5Lvくらいのペースにしたい」
 * という要望を受けて見直した。旧式(30×1.15^(lv-1))は序盤が急すぎて終盤が伸び悩む
 * カーブだった(シミュレーションではステージ1だけでLv10に到達、ステージ6〜9では
 * 1ステージあたり+2しか伸びなかった)。雑魚を全種1体+ボス1体を倒す想定で
 * ステージ1〜9を通しでシミュレーションし、Lv5・10・15…45に近づくよう
 * 係数を150×1.05^(lv-1)に調整済み(結果: 4,11,17,22,26,32,37,41,45と、
 * だいたい+5前後のペースになる)。「推奨Lv」はあくまで目安なので、この式も
 * 実際のプレイ感覚(雑魚を何体倒すか等)によって前後する点に注意。
 */
function calcNextExp(lv: number): number {
  return Math.floor(150 * Math.pow(1.05, lv - 1));
}

/* =========================================================
   後半ステージの雑魚経験値ボーナス (2026/12/05 追加: 後半ペーシング調整)
   必要経験値は全レベルを通して ×1.05/Lv (1ステージ=+5Lv で ×1.276) で伸びるが、
   雑魚の経験値は baseHp 連動 (round(baseHp×0.5)) で、後半の雑魚プールの baseHp は
   ステージ14〜16で +10/種ずつ (平均152.5→162.5→172.5、約+6.5%/ステージ) しか
   伸びない。そのため「推奨Lvで+5Lvに必要な戦闘数」が S14≈148 → S15≈177 →
   S16≈213 とステージごとに約1.2倍ずつ膨らみ、後半ほど作業感が強くなっていた
   (実測は test/test_lategame_pacing.js)。
   対策として、ステージ15〜17の「雑魚を倒した/捕まえたときの経験値」にだけ
   ステージごとに倍率を重ねる。2026/12/14 変更(敵プール組み替え): 15・16の
   プール平均baseHpが下がった(162.5→150.4 / 172.5→166.0)ため、倍率を
   ×1.09→×1.12 に上げ、必要戦闘数の伸びを S14≈152 → S15≈171 → S16≈177
   (約×1.10/ステージ、中盤までと同じレンジ)に保つ。
   ・敵のステータス (baseHp/atk) は変えないので、戦闘の手触りは不変。
   ・ボス (isBoss) には掛けない (ボスの経験値は従来どおり)。
   ・イベントステージ (101〜104) や試練 (99等) には掛からないよう対象を 15〜17 に限定。
========================================================= */
const LATE_STAGE_EXP_BONUS_FIRST_STAGE = 15;
const LATE_STAGE_EXP_BONUS_LAST_STAGE  = 17;
const LATE_STAGE_EXP_BONUS_PER_STAGE   = 1.12;
function lateStageExpMult(stageNo: number | null | undefined): number {
  if (typeof stageNo !== 'number' || !isFinite(stageNo)) return 1;
  if (stageNo < LATE_STAGE_EXP_BONUS_FIRST_STAGE || stageNo > LATE_STAGE_EXP_BONUS_LAST_STAGE) return 1;
  return Math.pow(LATE_STAGE_EXP_BONUS_PER_STAGE, stageNo - (LATE_STAGE_EXP_BONUS_FIRST_STAGE - 1));
}

/* =========================================================
   捕獲時の初期レベル (2026/08/15 仕様会議③で作り直し)
   旧仕様(2026/07/24)はレア度(★)に応じて初期レベルが決まる方式だった
   (CAPTURE_LEVEL_BASE=5+★×2、ボスはBASE_BOSS=15+★×3、ステージ1だけ例外的に
   BASE_STAGE1=1)が、これだとレア度の抽選運で初期レベルがブレてしまい、
   「ステージ1=基本Lv1、ステージ2以降は捕まえるたびに+5ずつ」という
   分かりやすい基準にしたい、という要望を受けて土台から作り直した。
   捕獲個体のレベルはもう★(レア度)を一切見ず、捕獲した"ステージ番号"だけで
   決まる(★はrollMonsterCaptureRarity()側で敵の強さに応じて決まる、完全に
   独立した指標になった)。
========================================================= */
// ステージ1捕獲時の基準レベル。ステージが1つ進むごとに+5(例: ステージ2捕獲→Lv6、ステージ3→Lv11…)
const CAPTURE_LEVEL_BASE_STAGE1  = 1;
const CAPTURE_LEVEL_PER_STAGE    = 5;
// ボス個体を捕獲/合成した場合は、同ステージの雑魚より一段強い状態で仲間になってほしいので
// 上記のステージ基準値に対して定数ボーナスを乗せる(仕様書に明記が無かったため2026/08/15追加分。
// 目安がずれていたら数値だけ調整すればOK)
const CAPTURE_LEVEL_BOSS_BONUS   = 11; // 2026/09/13 修正: 「もっと強く」との要望で8→11に引き上げ

/**
 * 捕獲したモンスターの初期レベルを、捕獲したステージ番号だけから算出する。
 * (2026/08/15仕様変更: レア度(rarity)はもうレベルに影響しない。引数は既存の
 * 呼び出し元との互換性のために残してあるだけで、中では使っていない)
 * @param {number} rarity  - 未使用(互換性のためだけに残置)
 * @param {boolean} isBoss - ボス個体を捕獲した場合はtrue
 * @param {number} [stageNo] - 捕獲時のステージ番号
 * @returns {number}
 */
/**
 * 番号が大きい特別ステージ(イベント)の「強さの目安」。値は、通常ステージの何番相当のレベルにするか。
 * 敵のレベルは「1 + 5 × (ステージ番号 − 1)」で決まるため、番号をそのまま使うと 101 で Lv500 になってしまう。
 * 101 = 難破船(本物の戦闘)。(2026/11/21 追加。99=実りのオアシスは2026/12/07に削除)
 */
const STAGE_LEVEL_ALIAS: Record<number, number> = { 101: 9, 102: 11, 103: 8, 104: 12, 105: 9, 106: 7 };
/** イベントなどのステージ名(STAGES に載っていない番号の表示用) */
const EVENT_STAGE_NAMES: Record<number, string> = { 101: 'カビた難破船', 102: '忘れられた倉庫', 103: 'おかし工房の市場', 104: '星くず宇宙ステーション', 105: '魚のうらみ', 106: '証拠で解く栄養村' };
/** 図鑑などで「出現:◯◯」と出す時の名前。番号が100以上は「イベント」 */
function formatStageLabel(stageNo: number): string {
  return stageNo >= 100 ? 'イベント' : `ステージ${stageNo}`;
}
function calcCaptureLevel(rarity: Rarity | null | undefined, isBoss: boolean, stageNo?: number): number {
  const stage = (typeof stageNo === 'number' && stageNo >= 1) ? (STAGE_LEVEL_ALIAS[stageNo] ?? stageNo) : 1;
  let level = CAPTURE_LEVEL_BASE_STAGE1 + CAPTURE_LEVEL_PER_STAGE * (stage - 1);
  if (isBoss) level += CAPTURE_LEVEL_BOSS_BONUS;
  return Math.min(MAX_LEVEL, Math.max(1, level));
}

/**
 * captureBaseHp(種族ごとの捕獲基準値)から、仲間になった直後のHP/ATKを算出する。
 * (2026/09/10 追加) 元々は捕獲(battle-commands.ts)と合成(island-fusion.ts)に
 * 別々に同じ内容の式が書かれていたが、2026/09/09の「捕獲時ステータス強化」
 * (HP×1.15・ATKの底上げ)が捕獲側にしか反映されず、合成側だけ旧式のまま
 * 据え置かれてしまっていた(同じcaptureBaseHp・同じレア度でも合成産のほうが
 * 弱くなってしまうバグ)。今後この手の式のズレが再発しないよう、算出ロジックを
 * ここ1箇所にまとめ、捕獲・合成の両方から呼び出す形にする。
 * 2026/09/11 追加: isBossを渡すと、仲間になったボスのステータスに追加ボーナスを乗せる。
 * 従来はcaptureLevel側にだけボス用の底上げ(CAPTURE_LEVEL_BOSS_BONUS、当初+8レベル→
 * 2026/09/13に+11レベルへ再調整)があり、
 * ステータス計算式(この関数)自体にはボス専用の補正が無かったため、同ステージの雑魚と
 * captureBaseHpの差・レベル差だけに頼った間接的な強さしか出せておらず、「特別感が薄い」
 * という指摘につながっていた。ここに直接ボーナス(HP/ATKともに、当初+20%→2026/09/13に+30%へ
 * 再調整)を追加することで、
 * 雑魚敵より明確に一段強い状態で仲間になるようにする。
 * @param {number} captureBaseHp - 種族ごとの捕獲基準HP
 * @param {boolean} [isBoss] - ボス個体の捕獲/合成の場合はtrue
 * @returns {{ maxHp: number, hp: number, atk: number }}
 */
function calcRecruitStats(captureBaseHp: number, isBoss: boolean = false): { maxHp: number; hp: number; atk: number } {
  const bossMult = isBoss ? 1.3 : 1; // 2026/09/13 修正: 「もっと強く」との要望で1.2→1.3に引き上げ
  // 2026/09/24 追加: 図鑑コンプリート報酬(dexHpBonus/dexAtkBonus)を新規なかまにも反映する
  const hpBonus = (typeof dexHpBonus === 'number') ? dexHpBonus : 0;
  const atkBonus = (typeof dexAtkBonus === 'number') ? dexAtkBonus : 0;
  // 2026/12/09 追加(家具の効果): 置いている家具のボーナスも新規なかまに反映する
  const deco = (typeof window !== 'undefined' && typeof (window as any).getDecorationBonusApplied === 'function') ? (window as any).getDecorationBonusApplied() : null;
  const maxHp = Math.round(captureBaseHp * 1.15 * bossMult) + hpBonus + (deco ? deco.hp : 0);
  return {
    maxHp,
    hp:  Math.round(maxHp * 0.8),
    atk: Math.round((5 + captureBaseHp / 9) * bossMult) + atkBonus + (deco ? deco.atk : 0),
  };
}

/* =========================================================
   ステージ定義 (仕様書6-3確定: 食べ物テーマ全10ステージ)
========================================================= */
const STAGES: StageDef[] = [
  { no:1,  name:'ケーキのしま',  letter:'ケ', unlocked:true,  desc:'あまい かおりがする、さいしょのステージ。ふわふわの クリームと いちごの かおりに つつまれた 小道を すすんで、たからばこを さがしてみよう。まずは 道を おぼえながら、のんびり たんけんの 練習だよ。' },
  { no:2,  name:'わがしのしま',  letter:'わ', unlocked:false, desc:'お茶の かおりが ただよう、日本庭園の しま。池にかかる橋を わたって、茶室を めぐろう。しっとりした あまさの おかしが、部屋ごとに かくれているかもしれない。' },
  { no:3,  name:'フルーツパーラーのしま', letter:'フ', unlocked:false, desc:'あまずっぱい かおりが ただよう、みなみの しま。色とりどりの フルーツが ならぶ 回廊では、分かれ道の さきに あたらしい 発見が 待っている。' },
  { no:4,  name:'カニ軍団のしま', letter:'カ', unlocked:false, desc:'綱橋を わたって すすむ、あらなみの しま。潮風の 通路では カニたちの 気配が 濃くなり、波の 音に まぎれて 強敵が 近づいてくる。海の 食材を 集めながら、砦の 奥を 目指そう。' },
  { no:5,  name:'海の精霊の修行の場', letter:'精', unlocked:false, desc:'ここで であう ものたちは、みな まぼろし。静かな 海に 精霊の 光が ゆれる 修行の場では、光を 目印に すすむほど 心が 澄んでいく。いつもと ちがう 栄養の つながりも 見つかるかも。' },
  { no:6,  name:'魚介のしま',  letter:'魚', unlocked:false, desc:'さかなの においが ただよう、みなとの しま。潮の 満ち引きで 道や たからばこが 変わるから、水の 高さを 見ながら すすもう。荷揚げ場の 奥では 魚介の ごちそうが 待っている。' },
  { no:7,  name:'焼肉のしま',  letter:'肉', unlocked:false, desc:'グリルの熱気と けむりが たちこめる、灼熱のしま。熱が たまりやすい 鉄板通りでは 長居は 禁物。おいしい 煙の むこうで、力強い 食材たちが 待ち構えている。' },
  { no:8,  name:'パン屋さんのしま',  letter:'麦', unlocked:false, desc:'こんがり焼きたての においが ただよう しま。パン屋の 路地には 焼き菓子と 香ばしい 気配が ただよっている。……奥では まるパンファイターが 拳を 構えて 待っている。' },
  { no:9,  name:'カニロードの城',  letter:'蟹', unlocked:false, desc:'深い海の底に そびえたつ、王の城。大広間を すすむほど 王の 気配が 近づき、衛兵たちの 目が 厳しくなる。ここでしか 出会えない 特別な 食材も あるかもしれない。' },
  { no:10, name:'試練の祭壇',      letter:'誓', unlocked:false, desc:'証を ささげて 強化ボスに いどもう。7つ たおすと ステージ11が ひらく。' },
  // 2026/08/10 追加: EXステージを7つクリアすると解放される最終エリア。
  // 2026/08/12 実装: 名前はクリアするまで伏せておきたいので、あえて「？？？」のままにしてある。
  { no:11, name:'？？？',       letter:'?', unlocked:false, desc:'あかりの とぼしい、ふかい ふかい場所。灯りを たよりに すすもう。暗闇の さきでは 残り時間に 気をつけて、物語の 答えに 少しずつ 近づいていく。' },
  // 2026/08/15 追加: おにぎりロード撃破後、タケオが島に帰還したことで開放される新章。
  // 「たしか、あの森で財布を落とした気がする……」という話から始まる、タケオの財布探しの旅。
  { no:12, name:'不気味な森',   letter:'森', unlocked:false, desc:'木々のすきまから、なにかの視線を感じる……タケオの財布は、この奥に？ 松明の 順番と 落とし穴に 気をつけて、胞子の 森道を すすもう。保存に 強い 食材が 旅の 助けになるかも。' },
  { no:13, name:'桜餅の記憶', letter:'桜', unlocked:false, desc:'桜餅が 封じていた、あまくて ほろ苦い ふるさとの島。夕暮れの 道では 食材に 宿る 記憶と 仲間の 過去が よみがえる。光る道を たどって すすむ 場面もあるよ。' },
  // 2026/11/20 追加: 最終章(ステージ14〜16)。食中毒予防の流れ(冷やす→干す→加熱)に重ねた構成。
  // 14=雪(キーンとひめ) / 15=砂漠(高野豆腐将軍) / 16=龍(龍のひげ飴の精 → 菌王)。
  { no:14, name:'ひえひえの雪国',     letter:'雪', unlocked:false, desc:'きんと ひえた 空気が はりつめる、こおりの国。氷の 回廊を すすむと、冷気の むこうに 宮殿が 見えてくる。……あたたかい ものが ほしくなる 寒さだよ。' },
  { no:15, name:'ほしがきの砂漠',     letter:'干', unlocked:false, desc:'からからに かわいた 風が ふく、ほしものの 砂漠。みずが とても たいせつな 干し柿砂丘では、乾いた 道を 大切に すすもう。干し柿の あまみが 疲れた 体に しみるはず。' },
  { no:16, name:'龍のひげ飴の谷',     letter:'龍', unlocked:false, desc:'あつい 熱気と きんいろの あめ細工が つづく、龍の谷。この おくに、さいごの ふういんが ある。熱の 奥に いる 最後の 強敵に 備えて、一本道を まっすぐ すすもう。' },
  // 2026/12/04 追加(eb): ステージ17「最終決戦の間」。ステージ16クリアで解放される最終ステージ。
  // 決戦ロード(一本道)の先で、菌王ビブリオ大王(形態変化する1体)との最終戦が待つ。
  { no:17, name:'最終決戦の間',     letter:'菌', unlocked:false, desc:'ふういんの おく、カビに おおわれた さいごの間。まっすぐな 決戦ロードの さきで、菌王との 決戦が まっている。ここまで 集めた 仲間と 食材の 力を、すべて ぶつけよう。' },
];

/**
 * ステージごとの「見た目」と迷路体験の設計台帳。
 * 実装を各 maze-stage*.ts に分けても、ここで各ステージの個性を一覧できるようにする。
 * propFamilies/signature は新ステージ追加時に色違いの再利用だけになっていないか検査する。
 */
interface StageVisualProfile {
  stageNo: number;
  signature: string;
  atmosphere: string;
  propFamilies: string[];
  mazeConcept: string;
}
const STAGE_VISUAL_PROFILES: StageVisualProfile[] = [
  { stageNo: 1,  signature: 'sugar-cake-village', atmosphere: '焼きたての甘い香り', propFamilies: ['ケーキ', 'キャンディ', '暖炉の灯り'], mazeConcept: '甘い香りを追う小部屋' },
  { stageNo: 2,  signature: 'wagashi-moon-garden', atmosphere: '月明かりと和菓子の庭', propFamilies: ['もち', '竹垣', '小さな社'], mazeConcept: '押した順に甘味の道が開く' },
  { stageNo: 3,  signature: 'fruit-parlor-color', atmosphere: '果汁がきらめく色彩の回廊', propFamilies: ['果実', 'グラス', '色ガラス'], mazeConcept: '色の違う道を選ぶ分かれ道' },
  { stageNo: 4,  signature: 'crab-tide-bastion', atmosphere: '潮騒と甲殻の砦', propFamilies: ['カニの堤防', '潮だまり', '錨'], mazeConcept: '潮の音を頼りに進む海辺の道' },
  { stageNo: 5,  signature: 'spirit-blue-sanctuary', atmosphere: '精霊の光が浮かぶ静かな海', propFamilies: ['水晶', '浮遊する光', '珊瑚'], mazeConcept: '光の目印をつなぐ静寂の迷路' },
  { stageNo: 6,  signature: 'seafood-harbor-depths', atmosphere: '港の喧騒と深い青', propFamilies: ['木箱', '漁網', '浮き輪'], mazeConcept: '満ち引きで開く水路と隠し浜' },
  { stageNo: 7,  signature: 'grill-lava-kitchen', atmosphere: '鉄板の熱気と煙', propFamilies: ['炭火', '鉄板', '換気煙突'], mazeConcept: '熱が上がる前に冷却地点を探す' },
  { stageNo: 8,  signature: 'bakery-sleeping-oven', atmosphere: '小麦粉と焼きたての香り', propFamilies: ['パン籠', '小麦袋', '大きな窯'], mazeConcept: '音を立てず眠る強敵を避ける' },
  { stageNo: 9,  signature: 'crab-king-undersea-castle', atmosphere: '深海の王城と赤い灯火', propFamilies: ['石柱', '王座の灯り', '甲殻の門'], mazeConcept: '四つの守りを越えて王へ近づく' },
  { stageNo: 10, signature: 'proof-torii-altar', atmosphere: '証をささげる静かな祭壇', propFamilies: ['鳥居', '証の額', '紫の灯'], mazeConcept: '戦いではなく、知識と証を選ぶ' },
  { stageNo: 11, signature: 'void-lantern-abyss', atmosphere: '灯りだけが残る深い闇', propFamilies: ['灯火', '黒い石', '光の器'], mazeConcept: '集めた灯りで闇の道を保つ' },
  { stageNo: 12, signature: 'eerie-forest-mushroom', atmosphere: '湿った森と青緑の胞子', propFamilies: ['大樹', '倒木', '光るキノコ'], mazeConcept: '松明と足場を見極める森の三層' },
  { stageNo: 13, signature: 'sweet-potato-memory', atmosphere: '夕焼け色の甘くほろ苦い記憶', propFamilies: ['焼き菓子', '記憶の灯', '紫の花'], mazeConcept: '見つけた記憶を追って進む隠れ道' },
  { stageNo: 14, signature: 'snow-shaved-ice-plain', atmosphere: '澄んだ冷気ときらめく氷', propFamilies: ['氷の結晶', '雪だまり', '青白い灯り'], mazeConcept: 'ひえた道を進み、こおりの宮殿へ向かう' },
  { stageNo: 15, signature: 'desert-dried-persimmon', atmosphere: '乾いた風と干された甘み', propFamilies: ['干し柿のれん', '砂丘の岩', 'だいだい色の灯り'], mazeConcept: 'からからの道をたどり、封印の門へ' },
  { stageNo: 16, signature: 'dragon-whisker-candy-valley', atmosphere: '熱気と金色のあめ細工', propFamilies: ['あめ細工の柱', '赤い灯り', '龍の岩'], mazeConcept: '熱をたよりに、龍の谷の最奥をめざす' },
  // 2026/12/04 追加(eb): ステージ17「最終決戦の間」。カビと胞子に覆われた封印の間。
  { stageNo: 17, signature: 'mold-sealed-final-chamber', atmosphere: 'カビと胞子が漂う、静まりかえった封印の間', propFamilies: ['光るキノコ', 'カビの柱', '封印の松明'], mazeConcept: '封印の松明が順に灯る決戦ロードを進み、菌王と対決する' },
];
function validateStageVisualProfiles(): string[] {
  const issues: string[] = [];
  const normalStageNos = STAGES.map(stage => stage.no);
  const profilesByStage = new Map(STAGE_VISUAL_PROFILES.map(profile => [profile.stageNo, profile]));
  const signatures = new Map<string, number>();
  for (const stageNo of normalStageNos) {
    const profile = profilesByStage.get(stageNo);
    if (!profile) { issues.push(`stage${stageNo}: ビジュアルテーマがない`); continue; }
    if (profile.propFamilies.length < 3) issues.push(`stage${stageNo}: オブジェクト系統が3種類未満`);
    if (!profile.mazeConcept.trim()) issues.push(`stage${stageNo}: 迷路コンセプトがない`);
    if (signatures.has(profile.signature)) issues.push(`stage${stageNo}: stage${signatures.get(profile.signature)}とビジュアル識別子が重複`);
    signatures.set(profile.signature, stageNo);
  }
  return issues;
}
const STAGE_VISUAL_PROFILE_ISSUES = validateStageVisualProfiles();
if (STAGE_VISUAL_PROFILE_ISSUES.length > 0) console.warn('[config] ステージビジュアル設定：', STAGE_VISUAL_PROFILE_ISSUES);
window.validateStageVisualProfiles = validateStageVisualProfiles;

/**
 * 推奨Lvの表示上書き (2026/12/07 通しプレイ検証の実測に基づく)。
 * 式の基準値は敵レベル・捕獲レベル(calcCaptureLevel)と共有のため変更せず、
 * 表示する推奨Lvだけを「普通に遊んで届く目安」に合わせる。敵の数値・経験値・
 * 解放条件・報酬には使われない表示専用の値。キーはメインのステージ番号で、
 * イベント(101〜104)は相当ステージの式のまま(実レベル帯と一致させる)。
 * 実測は料理未使用・序盤は連携未使用のドライバーのため、突破Lvから少し割り引いた。
 */
const STAGE_RECOMMENDED_LV_DISPLAY: Record<number, number> = {
  3: 15,  // 式11: 平均12.3でココナッツ大将軍に4回全滅、平均17で突破
  6: 28,  // 式26: 推奨どおりでもうに大王に4回全滅、平均31+復活薬で突破
  11: 58, // 式51: おにぎりロード(旧HP7150)に5回全滅し主人公62前後で撃破。2026/12/07に弱体化(HP6000・攻撃52)したため目安を58へ
  // 2026/12/10 追加: マロンライダーに第2形態(復活100%)が付いたため、式/下限の58から60へ。
  // シミュレーション(scripts/sim-boss-phase2.mjs)でLv60・準備あり・星3装備中心の勝率約6割。
  12: 65, // 2026/12/13 ボス攻撃力引き上げで60→63、2026/12/14 終盤ボス威力引き上げで63→65
  13: 66, // 同上。2026/12/14 終盤ボス威力引き上げ(bossAtk 1.60→2.00)に合わせ64→66
  // 2026/12/10 変更: 菌王の覚醒復活が50%→100%になったため87→90。
  // 旧87は「主人公90・5回目に勝利」の実測を少し割り引いた値だったが、復活100%では
  // シミュレーションでLv90・準備ありの勝率67%、Lv87では41%のため、表示を90に合わせる。
  17: 90, // 式81: 栄養連携と回復薬の在庫が前提、料理未使用で主人公90・5回目に勝利
};

/**
 * ステージ選択ポップアップ用: そのステージのモンスターのレベル目安を計算する
 * (2026/08/17 追加)。calcCaptureLevel/rollDisplayLevelForStageと同じ「ステージ基準値」の
 * 考え方をそのまま流用し、雑魚〜ボスのだいたいのレベル幅と、ポップアップに出す
 * 「推奨Lv」をまとめて返す。推奨LvはSTAGE_RECOMMENDED_LV_DISPLAYの上書きがあれば
 * それを優先する表示専用の目安で、minLv/maxLvは実際の敵レベル帯のまま。
 * @param {number} stageNo
 * @returns {{recommended:number, minLv:number, maxLv:number}}
 */
function getStageLevelInfo(stageNo: number): { recommended: number; minLv: number; maxLv: number } {
  const stage    = (typeof stageNo === 'number' && stageNo >= 1) ? (STAGE_LEVEL_ALIAS[stageNo] ?? stageNo) : 1; // 2026/11/21: イベントの番号(101・102)は通常ステージ相当に読み替える
  const base     = CAPTURE_LEVEL_BASE_STAGE1 + CAPTURE_LEVEL_PER_STAGE * (stage - 1);
  const bossBase = base + CAPTURE_LEVEL_BOSS_BONUS;
  const displayRecommended = (typeof stageNo === 'number') ? STAGE_RECOMMENDED_LV_DISPLAY[stageNo] : undefined;
  // 2026/12/09 修正: 推奨Lvが前のメインステージより下がらないようにする
  // (ステージ11の表示58に対しステージ12の式が56になり逆転していた)。
  // ステージ10(証の祭壇)は進行順に入らないので除く。
  let recommended = Math.max(1, displayRecommended ?? base);
  if (typeof stageNo === 'number' && stageNo >= 1 && stageNo <= 17 && stageNo !== 10) {
    for (let prev = 1; prev < stageNo; prev++) {
      if (prev === 10) continue;
      const prevBase = CAPTURE_LEVEL_BASE_STAGE1 + CAPTURE_LEVEL_PER_STAGE * (prev - 1);
      recommended = Math.max(recommended, STAGE_RECOMMENDED_LV_DISPLAY[prev] ?? prevBase);
    }
  }
  return {
    recommended,
    minLv:       Math.max(1, Math.round(base * 0.85)),
    maxLv:       Math.max(1, Math.round(bossBase * 1.15)),
  };
}

/**
 * ステージ11(？？？) — おにぎりロードの挑戦。「消えゆく灯り」探索ギミック用の定数群
 * (2026/08/12 追加、2026/08/15 タイマー制+スポットライト演出に作り替え)
 * 画面中央だけが見える(#stage11-vignette、CSSのradial-gradientで常時暗闇にする)
 * 状態で、制限時間内にボスの間までたどり着けないと島へ強制送還される。
 * マップ内の「あかりの捧げもの」を拾うと残り時間が回復する。
 */
const STAGE11_TIME_LIMIT_MS        = 3 * 60 * 1000; // 探索開始時の制限時間(3分)
const STAGE11_LIGHT_TIME_BONUS_MS  = 30 * 1000;      // 「あかりの捧げもの」を1つ拾うごとの回復時間(30秒)
const STAGE11_TIME_WARNING_AT_MS   = 30 * 1000;      // 残り時間がこの値を下回ったら警告トーストを出す
const STAGE11_LIGHT_OFFERINGS      = 6;              // マップに配置する「あかりの捧げもの」の数
// おにぎりロードの挑戦ボス用ステータス。大福おばけ(idx6)の土台を流用するが、baseHpが低い雑魚系のため
// spawnBoss()側の自動計算(baseHp×BOSS_HP_MULT)には頼らず、ここで直接、歴代最強の
// カニロード(340×7=2380)を上回る値を明示する。
// 2026/08/17修正: 全ボスHP-45%調整に合わせて13000→7150に比例縮小。
// 2026/12/03修正(dw): BOSS_HP_MULT は今は 7(旧コメントの15倍は古い)。マロンライダーも
// baseHp 540→420 になったため、7150 が最強格の序列はそのまま。
// 2026/12/07修正: 実機通しで「勝てない」との声を受け、HP7150→6000・攻撃58→52に弱体化。
// 歴代最強の序列(カニロード5100超え)は保つ。仲間化時の基準値(captureBaseHp)は不変。
const STAGE11_BOSS_HP  = 6000;
const STAGE11_BOSS_ATK = 52;

/**
 * ステージ12(不気味な森) — 迷路自動生成をやめた「手作りダンジョン」の第一弾
 * (2026/08/15 新規追加)。村→部屋1(松明パズル)→部屋2(崩れる床)→部屋3(分かれ道)
 * →部屋4(松明6本)→部屋5(崩れる床・幅広)→部屋6(4つの分かれ道)→ボスの間、と
 * 手で配置した部屋を一直線につなぐ構成にしている(generateMaze()は使わない)。
 * 2026/12/02 追加: 「すぐ攻略できてしまう」との指摘を受け、量を増やすため
 * 部屋4〜6を追加(既存の部屋の仕組みの使い回し。部屋1〜3のギミック自体は変更なし)。
 */
// 部屋1「松明の間」: この順番(東→南→西→北)で灯すと奥の扉が開く。間違えると
// 灯りが全て消え、ばけものが目を覚ます。部屋4「灯りの間・奥」: 松明6本で、
// 北→南西→東→西→南→北東の順に灯す(部屋1と同じ仕組み、順番と本数が違う)。
const STAGE12_TORCH_ORDER: Array<'E' | 'S' | 'W' | 'N'> = ['E', 'S', 'W', 'N'];
const STAGE12_TORCH_ORDER_ROOM4: Array<'E' | 'S' | 'W' | 'N' | 'NE' | 'SW'> = ['N', 'SW', 'E', 'W', 'S', 'NE'];
const STAGE12_TORCH_TRIGGER_DIST = 1.7;
// 部屋2「落ち葉の回廊」: 見た目ではほぼ分からない、床が崩れる罠マス。
// 踏むと部屋の入口まで戻される(2026/08/15 追加)。座標は手作業で配置。
// 2026/08/16 修正(たくあんたく報告: 「部屋1・2の回廊自体を長くしてほしい」):
// 部屋2の全長を6→10に伸ばしたのに合わせ、罠の数も5→8に増やして密度を保った。
const STAGE12_PITFALL_TRAPS: Array<{ x: number; z: number; r: number }> = [
  { x: -1.2, z: 6.0,  r: 0.85 },
  { x: 1.3,  z: 4.2,  r: 0.85 },
  { x: -1.3, z: 2.4,  r: 0.85 },
  { x: 0.9,  z: 0.6,  r: 0.85 },
  { x: -0.8, z: -1.2, r: 0.85 },
  { x: 1.2,  z: -3.0, r: 0.85 },
  { x: -1.1, z: -4.8, r: 0.85 },
  { x: 0.7,  z: -6.6, r: 0.85 },
];
// 部屋5「落ち葉の回廊・奥」: 部屋2より幅広(halfW 3.5)・長く(lenZ 12)した回廊の罠マス。
// 10個をジグザグに配置(部屋2と同じ仕組み、配置と数が違う)。
const STAGE12_PITFALL_TRAPS_ROOM5: Array<{ x: number; z: number; r: number }> = [
  { x: -2.2, z: 9.0,  r: 0.85 },
  { x: 2.3,  z: 7.2,  r: 0.85 },
  { x: 0.0,  z: 5.4,  r: 0.85 },
  { x: -2.4, z: 3.6,  r: 0.85 },
  { x: 2.2,  z: 1.8,  r: 0.85 },
  { x: -0.6, z: 0.0,  r: 0.85 },
  { x: 2.4,  z: -1.8, r: 0.85 },
  { x: -2.3, z: -3.6, r: 0.85 },
  { x: 0.4,  z: -5.4, r: 0.85 },
  { x: -1.8, z: -7.2, r: 0.85 },
];
// ボス: マロンライダー(idx41)。2026/08/16追加、models-stage12.js参照。
const STAGE12_BOSS_TYPE_IDX = 41;

/** ボスの敵データ互換用倍率。表示寸法は各シーンでモデル実寸から正規化する。 */
const BOSS_SCALE_MULT = 2.3;
/**
 * 探索中のボスは、モデルごとの元サイズを補正してこの高さにそろえる。
 * 2026/12/09 変更(ユーザー要望「フィールドのボスをもっと大きく」): 2.4 → 3.6。
 * 壁の高さ3.2より高く、主人公(素1.69×0.72≒1.22)の約3倍で、ひと目でボスと分かる大きさ。
 * 横幅は FIELD_BOSS_MAX_SPAN で抑える(1マス=4。ボスの間は開けた部屋なので収まる)。
 * 戦闘画面のボスの大きさ(battle-scene.ts の目標身長2.35等)は変えていない。
 */
const FIELD_BOSS_TARGET_HEIGHT = 3.6;
/** 探索中のボスの横幅の上限(高さより先にこちらで止まるモデルがある)。 */
const FIELD_BOSS_MAX_SPAN = 3.9;
/**
 * 探索中の守りボス(衛兵隊長・ミミック等の isGuardBoss)の目標身長と横幅上限。
 * ステージボスより少し小さく、通路(1マス=4)でも壁にめり込まない幅に収める。
 */
const FIELD_GUARD_TARGET_HEIGHT = 3.1;
const FIELD_GUARD_MAX_SPAN = 3.5;

/**
 * ボスのHP倍率 (spawnBossでbaseHpに掛ける値)。
 * 2026/08/11 修正: 「ボス戦がすぐ終わってしまう」との要望を受けて、
 * 従来値(2.8)からちょうど10倍の28に引き上げた。EXステージのボスも
 * spawnBoss()を土台にしているため、この値を変えるだけで通常ボス・EXボスの
 * 両方に一律で反映される。
 * 2026/08/17 修正: 上記28は逆に強すぎるとの指摘で45%カットの15に変更。
 * 2026/09/08 修正: 15でもまだ「勝てない」というフィードバックのため、さらに
 * 33%ほど引き下げて10に変更(ピークの28からは約64%減)。必殺技(全体大ダメージ
 * +全体デバフの複合技、平均4ターンに1回発生)と合わさると長期戦がかなり
 * つらくなるため、HP側を削って決着までのターン数を短くする方向で調整。
 * 2026/09/09 修正: 「そもそもボスのHPが高すぎる」との指摘で、さらに30%引き下げて
 * 7に変更(ピークの28からは約75%減)。合わせて全体攻撃の発動率も引き下げた
 * (performEnemyAction参照)ため、HPと全体攻撃頻度の両面で決着までの負荷を減らす。
 */
// 2026/12/08 調整: 敵HPアップに合わせ 7→7.7(おにぎりロードの固定HP6000は対象外)
const BOSS_HP_MULT = 7.7;
// 2026/12/09 追加(監視監査): ステージ4ボスの撃破ターンがS3比で約3倍に跳ねていた。
// S3は専用倍率5、S4から一般倍率7.7へ一気に上がる段差が原因のため、S4は6.5で橋渡しする。
const BOSS_HP_MULT_STAGE4 = 6.5;

/**
 * ステージ1のボスだけの専用HP倍率 (2026/08/12 追加)。
 * 「ステージ1のボスHPが高すぎる」との指摘を受けて追加。BOSS_HP_MULTは
 * ステージ2以降・EXステージのボスにも一律で使われる値なので、そちらを
 * 下げると他のボスまで簡単になってしまう。初めての戦闘であるステージ1
 * だけ、専用の低めの倍率(半分)を使うようにした。
 * (EXステージの「怒りのバースデーケーキ王」はステージ10側から挑む扱いになる
 *  ため、この専用倍率の対象外で従来通りBOSS_HP_MULTが使われる)
 * 2026/09/09 修正: BOSS_HP_MULT本体を10→7に下げたのに合わせ、比率(0.75倍)を
 * 保ったまま7.5→5.25に追随。
 * 2026/09/09 再修正: 「そもそも最初のケーキ王からクリアできない」という報告で、
 * ここをさらに5.25→4に引き下げ(baseHp70×4=280)。Lv1の主人公(HP40)・捕獲直後の
 * なかま(HP30〜42ほど)にとって、決着まで13ターン前後かかる長期戦そのものが
 * 事故率を上げていたため、まずは戦闘時間を短縮する方向で調整。
 * 2026/09/10 再修正: 「もっと下げてほしい」との要望を受け、4→3にさらに引き下げ
 * (baseHp70×3=210)。
 */
const BOSS_HP_MULT_STAGE1 = 3.3;

/**
 * ステージ2・3のボス専用HP倍率 (2026/09/10 追加)。
 * ステージ1だけでなく「ステージ2・3のボスHPも下げてほしい」との要望を受けて追加。
 * これまでステージ2以降は一律BOSS_HP_MULT(7)が使われていたが、序盤はまだ
 * 主人公・なかまのレベルが低い(captureLevelはステージ2到達時点でLv.6、
 * ステージ3到達時点でLv.11ほど)ため、ステージ1(3倍)→ステージ4以降(7倍)の
 * 間をなめらかにつなぐ形で、ステージ2は4.5倍・ステージ3は5倍とする。
 * (EXステージ版の羊羹将軍・ココナッツ大将軍はステージ10側から挑む扱いになる
 *  ため、この専用倍率の対象外で従来通りBOSS_HP_MULTが使われる)
 */
const BOSS_HP_MULT_STAGE2 = 5.0;
const BOSS_HP_MULT_STAGE3 = 5.5;

/**
 * ステージ1のボスだけの専用ATK倍率 (2026/09/09 追加)。
 * spawnBoss()は従来、HPだけステージ1を特別扱いしATKは他ボスと同じ1.6倍を
 * 一律で掛けていた。バースデーケーキ王の場合baseAtk11×1.6≒18となり、Lv1の
 * 主人公(HP40)やなかま(HP30〜42ほど)にとっては2発で瀕死〜戦闘不能になる
 * 威力だった。「最初のケーキ王からクリアできない」という報告を受け、
 * ステージ1のボスだけATK倍率を1.6→1.0(素の値のまま)に下げ、初めての
 * ボス戦での事故率を下げる。
 */
const BOSS_ATK_MULT_STAGE1 = 1.0;

/**
 * 金の宝箱(ボス撃破報酬)から手に入る、ステージ固有の「ものがたりアイテム」
 * (2026/07/27 追加)。今のところ収集のみで、使い道は今後のストーリー進行で実装予定。
 * ステージ番号 → { id, name, desc }
 */
/**
 * ステージ番号→ボスのENEMY_TYPESインデックス対応表 (2026/07/28 追加)
 * ステージが増えるたびに三項演算子を継ぎ足すのをやめて、一箇所にまとめた。
 */
const STAGE_BOSS_TYPE_IDX: Record<number, number> = { 1: 1, 2: 90, 3: 13, 4: 15, 5: 91, 6: 92, 7: 93, 8: 94, 9: 39, 12: 41, 13: 42, 14: 45, 15: 96, 16: 97, 17: 54, 101: 59, 102: 64, 103: 73, 104: 75, 105: 80 }; // 2026/12/19: ステージ2・5・6・7・8・15・16はライブラリ素材ボス(idx90〜97)へ置き換え。旧ボスは中ボスとして残る。11はバーガーファイター(idx95)を直接配置。105は2026/12/09に専用ボス「あおカニ大王」(idx80)へ差し替え

/**
 * EXステージ (2026/08/10 追加、2026/08/11 ステージ1・9ぶんを追加して全9つに)
 * ステージ10「証の祭壇」から挑める、ステージ1〜9のボスの色違い強化個体。
 * 証を1つささげると解放され(以後ずっと解放されたまま)、クリアすると金の宝箱がもらえる。
 * bossTypeIdx は ENEMY_TYPES 内のインデックス(STAGE_BOSS_TYPE_IDXと同じ値を再利用)。
 */
const EX_STAGES: ExStageDef[] = [
  { baseStage: 1, bossTypeIdx: 1,  name: '怒りのバースデーケーキ王' },
  { baseStage: 2, bossTypeIdx: 90, name: '怒りのジンジャーブレッド将軍' },
  { baseStage: 3, bossTypeIdx: 13, name: '怒りのココナッツ大将軍' },
  { baseStage: 4, bossTypeIdx: 15, name: '怒りのケガ二マン' },
  { baseStage: 5, bossTypeIdx: 91, name: '怒りのぷかぷかいか' }, // 2026/12/19: 海の精霊は出現停止。EXも本線ボスぷかぷかいかへ差し替え(種族記録・セーブ互換は残す),
  { baseStage: 6, bossTypeIdx: 92, name: '怒りのクラーケン大王' },
  { baseStage: 7, bossTypeIdx: 93, name: '怒りのブリトーファイター' },
  { baseStage: 8, bossTypeIdx: 94, name: '怒りのまるパンファイター' },
  { baseStage: 9, bossTypeIdx: 39, name: '怒りのカニロード' },
];
/**
 * EXステージごとの色違いテーマ (2026/08/11 追加)。
 * 以前は全EXボスが同じ紫〜赤の色違いで見分けがつきにくかったため、
 * ステージごとに異なる色味の[本体色, 発光色]ペアを割り当てる。
 * EX_STAGESと同じ並び順・同じ要素数で対応させること。
 */
const EX_STAGE_COLOR_THEMES: Array<[number, number]> = [
  [0x8a1f1f, 0xff5a3d], // 1: バースデーケーキ王 → 燃えるような赤
  [0x9b1fd6, 0xff2d6b], // 2: ジンジャーブレッド将軍 → 紫〜赤(元の色違い)
  [0x6a3a1a, 0xd88a4a], // 3: ココナッツ大将軍 → 茶色
  [0xb3540d, 0xffb03d], // 4: ケガ二マン → 濃いオレンジ
  [0x0d3fb3, 0x6bd0ff], // 5: ぷかぷかいか → 深い青
  [0x7a1f5a, 0xff6bd6], // 6: クラーケン大王 → マゼンタ
  [0xb3260d, 0xff8a3d], // 7: ブリトーファイター → 溶岩のような赤橙
  [0x8a7a1f, 0xffe66b], // 8: まるパンファイター → 濁った金
  [0x1a0d0d, 0xff1a1a], // 9: カニロード → 黒に近い赤黒
];
/**
 * ボスの戦闘中セリフ (2026/10/23 追加)。技を出すときに、ボスが画面上のふきだしでしゃべる。
 * キーはボス名(EXボスの「怒りの」は外して引く)。attack=通常こうげき / skill=属性のとくぎ / ultimate=全体の必殺技。
 * 無いボス・無い種類は 'default' の台詞を使う。台詞を足したいときはここに書くだけでよい。
 */
const BOSS_SPEECH_LINES: Record<string, { attack?: string[]; skill?: string[]; ultimate?: string[] }> = {
  default: {
    attack: ['くらえっ！', 'おまえの ちからを みせてみろ！', 'この いちげきを うけてみよ！'],
    skill: ['とっておきを みせてやる！', 'ほんきを だすぞ！'],
    ultimate: ['これが わしの ひっさつわざだ！！', 'まとめて ふきとべっ！！'],
  },
  'バースデーケーキ王': {
    attack: ['ふわふわの いちげきを くらえ！', 'わたしの あまさに ひれふせ！'],
    skill: ['ほんきの あまさを みせてやる！'],
    ultimate: ['ぜんぶ クリームに つつんでやる！！', 'この あまさに おぼれるがいい！！'],
  },
  '羊羹将軍': {
    attack: ['ずっしり おもい いちげきだ！', 'ようかんを なめるなよ！'],
    skill: ['ねっとり かたまって もらおう！'],
    ultimate: ['ぜんぐん とつげき！ ひとり のこらず かためてやる！！'],
  },
  'ココナッツ大将軍': {
    attack: ['みよ！ この かたい からを！', 'ずっしり おもい いちげきだ！'],
    skill: ['ゆれて すすむぞ！ どけどけ！'],
    ultimate: ['そらから ココナッツを おとすぞ！！'],
  },
  'ケガ二マン': {
    attack: ['チョキチョキ きりきざんでやる！', 'カニの ハサミは にがさんぞ！'],
    skill: ['ハサミの ほんきを みせてやる！'],
    ultimate: ['ぜんぶ まとめて チョキンだ！！'],
  },
  '海の精霊': {
    attack: ['しずかに しずんでおゆき……', 'うみの いかりを きくがいい……'],
    skill: ['しおの ながれに のまれなさい……'],
    ultimate: ['なみに のまれて きえなさい……！！'],
  },
  'うに大王': {
    attack: ['とげとげの おしおきだ！', 'わしの とげを あじわえ！'],
    skill: ['とげの いかりを うけるがいい！'],
    ultimate: ['おおしおの とげの あらしだ！！'],
  },
  '溶岩ステーキ王': {
    attack: ['ジュワッと こんがり やいてやる！', 'あつあつの いちげきだ！'],
    skill: ['もっと あぶって やろうか！'],
    ultimate: ['ぜんぶ ウェルダンに してくれる！！'],
  },
  '大あくびフランスパン将軍': {
    attack: ['ふあぁ…… ねむいが こうげきだ……', 'かたい パンの いちげきだ！'],
    skill: ['ふあぁ…… ねむりの あとで しとめる……'],
    ultimate: ['ねむる まえに…… ふきとばす！！'],
  },
  'カニロード': {
    attack: ['えいへいたちよ みておれ！', 'ロードの ハサミを うけよ！'],
    skill: ['おうの ちからを みせてやろう！'],
    ultimate: ['カニの おうの いかり、とくと みよ！！'],
  },
  'おにぎりロード': {
    attack: ['むすんで ひらいて かいほうだ！', 'にぎりしめた ちからを みせる！'],
    skill: ['ひかりの ちからを うけとれ！'],
    ultimate: ['おにぎりの あめを ふらせてやる！！'],
  },
  'マロンライダー': {
    attack: ['くりの ライドで ひきずってやる！', 'しっかり つかまってろよ！'],
    skill: ['もっと スピードを あげるぜ！'],
    ultimate: ['フルスロットルだ！ ついてこれるか！！'],
  },
  // 2026/12/02 置き換え: 旧「黒蜜の記憶喰らい」→「ダークモンブラン」。地雷系のライバル口調。
  'ダークモンブラン': {
    attack: ['あたしのクリームで とかしちゃうんだから……♪', 'あたしの方が甘いって わからせてあげる……'],
    skill: ['あたしの甘さに おぼれなさい……♪'],
    ultimate: ['あたしのダークな甘さで ぜんぶ いただいちゃう……！！'],
  },
  // 2026/11/20 追加: ステージ14〜16のボス
  'キーンとひめ': {
    attack: ['キーン！ あたまが いたく なるでしょ？', 'ひえひえに してあげる！'],
    skill: ['もっと つめたく なあれ……'],
    ultimate: ['キーーーン！！ ぜんぶ こおらせるわ！！'],
  },
  '高野豆腐将軍': {
    attack: ['ひからびるまで しぼってやる！', 'ぬくもりを すいとるのだ！'],
    skill: ['ほしかためて みせよう……'],
    ultimate: ['すべての うるおいを いただく！！'],
  },
  '龍のひげ飴の精': {
    attack: ['ひげで からめとってあげる', 'あまい あまい ひげだよ……'],
    skill: ['ねばねば とけないよ……'],
    ultimate: ['ひげあめの らせんで とじこめる……！！'],
  },
  // 2026/12/19 追加: ライブラリ素材ボス8体の戦闘中セリフ
  'ジンジャーブレッド将軍': {
    attack: ['焼きたての 一閃を うけよ！', 'しょうがの 香りで 目が覚めるぞ！'],
    skill: ['将軍の 重圧を 感じよ……'],
    ultimate: ['ジンジャー斬り！！ 会心を 狙う！！'],
  },
  'ぷかぷかいか': {
    attack: ['いかすみで 真っ黒だ！', '触手は 10本、逃げ場なし！'],
    skill: ['まねっこ いかすみ……'],
    ultimate: ['いかすみジェット！！ 前が 見えまい！！'],
  },
  'クラーケン大王': {
    attack: ['触手は 全員に届くぞ！', '逃げ場など ないわ！'],
    skill: ['触手の大波を みせよう……'],
    ultimate: ['触手クラッシュ！！ どくも おまけだ！！'],
  },
  'ブリトーファイター': {
    attack: ['サルサパンチ！ 辛いぞ！', 'トルティーヤの 拳だ！'],
    skill: ['もっと 辛く いくぞ……'],
    ultimate: ['サルサパンチ！！ 燃え上がれ！！'], // 2026/12/25修正(周AE): 必殺の表示名(moveName)と叫ぶ名前をそろえる。サルサグリルはとくぎ名
  },
  'まるパンファイター': {
    attack: ['焼きたてまるパン、熱いぞ！', 'ふっくらの 拳だ！'],
    // 2026/12/25修正(周AE): とくぎ「まるパン大爆発」はこんらん、必殺「まるパンパンチ」はねむけ。
    // セリフが逆の効果を言っていたため実判定に合わせる(数値・効果は不変)。
    skill: ['まるパン大爆発で こんらんしな！'],
    ultimate: ['まるパンパンチ！！ まとめて 眠れ！！'],
  },
  'バーガーファイター': {
    attack: ['バンズの 拳を うけよ！', '具材は 全部 そろっている！'],
    skill: ['大行進の 準備だ……'],
    ultimate: ['バーガーシャイニングバード！！ 降り注げ！！'],
  },
  'パンプキンナイト': {
    attack: ['かぼちゃの剣、参る！', '騎士の 誓いに かけて！'],
    skill: ['騎士号令を 聞け……'],
    ultimate: ['パンプキンソード！！ 力を すいとる！！'],
  },
  'わたあめおばけ': {
    attack: ['ふわふわ まとわりつくよ……', 'あまい あまい わたあめだよ……'],
    skill: ['とけないように ためるよ……'],
    ultimate: ['わたあめまとい！！ ふわふわに 飲み込まれよ！！'], // 2026/12/25修正(周AE横展開): 必殺の表示名(moveName)とそろえる。わたあめ大渦はとくぎ名
  },
  // 菌王「ビブリオ大王」3段階(2026/11/20)。仮の姿の寄生虫は 2026/12/04(eb) 追加
  '寄生虫ビブリオ': {
    attack: ['くろい しぶきを くらえ……', 'よりついて いたぶってやる……'],
    skill: ['すみついてやる……'],
    ultimate: ['きせいの どくを くらえ！！'],
  },
  'ベタベタ菌王': {
    attack: ['ベタベタ くっついて やる！', 'つけつけ つけつけ……'],
    skill: ['どこにでも ついてやる……'],
    ultimate: ['ぜんぶ ベタベタに してやるわ！！'],
  },
  'ぷくぷく菌王': {
    attack: ['ふえる ふえる ふえるぞ！', 'ぷくぷく ふくらむぞ！'],
    skill: ['あっというまに ふえてやる……'],
    ultimate: ['むげんに ふえて みせよう！！'],
  },
  'のこりび菌王': {
    attack: ['のこりびで やいてやる！', 'ぐぐぐ……まだ きえぬ！'],
    skill: ['ねつに よわいと おもうなよ……'],
    ultimate: ['おなかピーピーに してくれる！！'],
  },
  // イベント難破船のボス(2026/11/21)
  // 2026/12/04 変更(海賊ステージ作り替え): 必殺技が「カビの大砲」になったので台詞も合わせる。
  'カビカビ船長': {
    attack: ['ワシの 船に ようこそ！', 'カビ カビ カビ……！'],
    skill: ['じめじめ ぬるぬる……いい あんばいだ……'],
    ultimate: ['カビの大砲、放て！！', '大砲に カビ弾を こめたぞ！'],
  },
  // 第2章のボス(2026/11/21)
  'たな卸し大佐': {
    attack: ['期限を 見ろと いうのか！', 'スタンプを おしてやる！'],
    skill: ['たな卸しの じかんだ……'],
    ultimate: ['「期限切れ」の スタンプを くらえ！！'],
  },
  // 第3章のボス(2026/12/04 専用化で追加)
  'ねむたげフランスパン元帥': {
    attack: ['ふぁぁ…… ねむいが、元帥の いちげきだ……', 'こんがり 焼けた こぶしを くらえ……'],
    skill: ['ふぁぁ…… 香りで つつんでやる……'],
    ultimate: ['大あくびと いっしょに、焼きたての 香りを まき散らす！！'],
  },
  // 第4章のボス(2026/12/04 専用化で追加)
  '冷凍庫の番人': {
    attack: ['かちかちに 凍らせてやる！', '冷凍庫は わたしが 守る！'],
    skill: ['霜の こおりを くらえ！'],
    ultimate: ['絶対零度の 冷気を はき出す！！'],
  },
  // 2026/12/24: 未登録で汎用台詞になっていたボスへ専用台詞を追加
  '毒きのこ': {
    attack: ['どくの ほうしを くらえ！', 'さわると かぶれるぞ！'],
    skill: ['どくどく ふくらむ……'],
    ultimate: ['どくの ほうしを まき散らす！！'],
  },
  'カニ衛兵隊長・壱': {
    attack: ['衛兵隊長・壱、参る！', 'ロードさまの 門は 通さん！'],
    skill: ['隊長の ハサミを みよ！'],
    ultimate: ['衛兵隊の 一斉攻撃だ！！'],
  },
  'カニ衛兵隊長・弐': {
    attack: ['衛兵隊長・弐、参る！', '二番目の 門は ここだ！'],
    skill: ['弐の ハサミは 速いぞ！'],
    ultimate: ['衛兵隊の 一斉攻撃だ！！'],
  },
  'カニ衛兵隊長・参': {
    attack: ['衛兵隊長・参、参る！', '最後の 門を 守りきる！'],
    skill: ['参の ハサミで 仕留める！'],
    ultimate: ['衛兵隊の 一斉攻撃だ！！'],
  },
  'ムキムキマン': {
    attack: ['ムキムキパンチだ！', '筋肉は 裏切らない！'],
    skill: ['たんぱく質を もりあげる！'],
    ultimate: ['ムキムキフルパワーだ！！'],
  },
  'あおカニ大王': {
    attack: ['あおい ハサミを うけよ！', '大王の ちからを みせよう！'],
    skill: ['深海の ちからを ためる……'],
    ultimate: ['あおカニ大王の いかりだ！！'],
  },
  'おこげ龍': {
    attack: ['焦げた 爪を うけなさい', '飴の 香りに 包まれなさい'],
    skill: ['大渦の 気配が 近づく……'],
    ultimate: ['飴色の大渦を 落とす！！'],
  },
  'ロックゴーレム': {
    attack: ['……岩の こぶし', '……砕けよ'],
    skill: ['……岩盤が きしむ'],
    ultimate: ['……大地を ふみならす！！'],
  },
  'でかプリン': {
    attack: ['プルプル ふるえるぞ！', 'あまい たいあたりだ！'],
    skill: ['もっと プルプルする……'],
    ultimate: ['プルプル落下だ！！'],
  },
  'カビ寿司職人': {
    attack: ['カビ寿司を くらえ！', '職人の 腕を みせよう！'],
    skill: ['しもべたち、集まれ！'],
    ultimate: ['カビ寿司の 大盤振る舞いだ！！'],
  },
  'れいぞうこの魔神': {
    attack: ['冷気を くらえ！', '扉は 開けさせない！'],
    skill: ['霜が 濃くなっていく……'],
    ultimate: ['冷気の 吹き出しだ！！'],
  },
  'カビの皇帝': {
    attack: ['カビの 皇帝に ひれふせ！', '朕の カビを くらえ！'],
    skill: ['カビが 広がっていく……'],
    ultimate: ['カビの 大波だ！！'],
  },
  '海苔塩ポセイドン': {
    attack: ['海苔塩の うずを うけよ！', '深海の 王の ちからだ！'],
    skill: ['塩の ながれを ためる……'],
    ultimate: ['海苔塩うずしおだ！！'],
  },
};

/**
 * ミミック(宝箱に化けた敵)の設定 (2026/10/23 追加)。
 * 以前はステージ12に1体いるだけだった。ステージ3以降の「ふつうの宝箱」の約1/6を、箱の名前(id)から
 * 決まる形でミミックにする(同じ箱はいつ読み込んでも同じ結果・開けた箱は覚えている)。
 * 強さはそのステージ帯の雑魚から決める (2026/12/10 変更・実機指摘「ミミック弱すぎる」)。
 * 旧式(HP=60+12.5×ステージ、こうげき=8+2×ステージ、ステージ12で頭打ち)は、
 * ステージ5で HP122・こうげき18 と雑魚1体分しかなく、4人で集中すれば1ターンで倒れて脅威にならなかった。
 * 新式は「雑魚3体分のHPを1体に集めた脅威」: HP=帯の雑魚HP(出現倍率込み)中央値×3、
 * こうげき=帯の雑魚こうげき最大×1.6。ステージ5では HP342・こうげき27 になる。
 * 帯のデータが取れないときだけ旧式(ステージ17まで延長)に落とす。
 */
const MIMIC_FIRST_STAGE = 3;
const MIMIC_CHEST_ONE_IN = 6;
const MIMIC_HP_BAND_MULT = 3.0; // 帯の雑魚HP中央値に対する倍率(3体分を1体に集める)
const MIMIC_ATK_BAND_MULT = 1.6; // 帯の雑魚こうげき最大に対する倍率
function getMimicStatsForStage(stageNo: number | null | undefined): { hp: number; atk: number; rewardHp: number } {
  const s = (typeof stageNo === 'number' && stageNo >= 1) ? stageNo : 12;
  const pools: Record<number, number[]> | null = (typeof STAGE_MOB_TYPE_IDX !== 'undefined') ? STAGE_MOB_TYPE_IDX : null;
  const types: EnemyTypeLike[] | null = (typeof ENEMY_TYPES !== 'undefined') ? ENEMY_TYPES : null;
  const pool = pools ? pools[s] : null;
  if (pool && types) {
    const fieldHps: number[] = [];
    const rewardFieldHps: number[] = [];
    // 2026/12/16 追加(序盤のやわらかさ調整): 経験値・コインの基準は
    // やわらかくする前のHPで固定する(倍率が1未満の帯だけ1として計算)。
    const rewardHpScale = Math.max(1, (typeof getEnemyStageScale === 'function') ? getEnemyStageScale(s).hp : 1);
    let topAtk = 0;
    for (const idx of pool) {
      const t = types[idx];
      if (!t) continue;
      const baseHp = Number(t.baseHp);
      const atk = Number(t.atk);
      if (!Number.isFinite(baseHp) || !Number.isFinite(atk)) continue;
      fieldHps.push((typeof scaleEnemyHp === 'function') ? scaleEnemyHp(baseHp, s) : baseHp);
      rewardFieldHps.push(Math.max(1, Math.round(baseHp * ENEMY_HP_MULT * rewardHpScale)));
      if (atk > topAtk) topAtk = atk;
    }
    if (fieldHps.length > 0 && topAtk > 0) {
      const medianOf = (arr: number[]): number => {
        const sorted = [...arr].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        const hi = sorted[mid] ?? 0;
        const lo = sorted[mid - 1] ?? hi;
        return sorted.length % 2 === 1 ? hi : (lo + hi) / 2;
      };
      // 2026/12/12 追加(敵バランス調整): こうげきも帯の雑魚と同じ倍率で追随させる
      return {
        hp: Math.round(medianOf(fieldHps) * MIMIC_HP_BAND_MULT),
        atk: Math.round(topAtk * ((typeof getEnemyStageScale === 'function') ? getEnemyStageScale(s).atk : 1) * MIMIC_ATK_BAND_MULT),
        rewardHp: Math.round(medianOf(rewardFieldHps) * MIMIC_HP_BAND_MULT),
      };
    }
  }
  const v = Math.max(1, Math.min(17, s));
  const fallbackHp = Math.round(60 + 12.5 * v);
  return { hp: fallbackHp, atk: 8 + 2 * v, rewardHp: fallbackHp };
}

/**
 * 2026/12/14 追加(硬さ調整): 壁ミミック(板チョコ)はミミックと同じ式
 * (雑魚3体分のHP)だったが、ユーザー要望「板チョコの硬さを下げて」で
 * HPだけミミックの0.7倍にする(こうげきはミミックと同じまま)。
 * 中盤以降の雑魚HP引き上げ(ENEMY_STAGE_SCALE)で板チョコまで硬くなる
 * のを避ける意味もある。例: S6 564→458、S11 1215→937、S16 2484→1875
 * (いずれも調整前→調整後)。仲間時の強さ(captureBaseHp 70・atk 9)は
 * もともと低めで進化もしないため不変。経験値・コインの基準
 * (type.baseHp 60)も不変。
 */
const CHOCO_BAR_HP_RATIO = 0.7;
function getChocoBarStatsForStage(stageNo: number | null | undefined): { hp: number; atk: number } {
  const mimic = getMimicStatsForStage(stageNo);
  return { hp: Math.max(1, Math.round(mimic.hp * CHOCO_BAR_HP_RATIO)), atk: mimic.atk };
}

/**
 * 悪夢のポップコーンピエロ (2026/12/10 追加: ユーザー決定「かなり強い、見たことない敵」)
 * ピエロのルーレットのハズレでまれに現れる強敵。帯のボスより強い水準を狙い、
 * HP=そのステージのボスHP×2.2、こうげき=ボスこうげき×2.4 とする
 * (シミュレーションで適正パーティの勝率が低く、準備すれば勝てる水準に合わせた。
 * scripts/sim-nightmare-clown.mjs)。全体技「悪夢ジャグリング」を持つ。
 * 捕獲不可・図鑑には載らないため、図鑑の分母(71種)は変わらない。
 * 逃走は可能で、逃げれば追跡が再開する。ゲートまで逃げ切れば終わる。
 *
 * 2026/12/13 変更(ユーザー指示): 火力をかなり高く、HPをかなり低くした。
 * 短時間で倒せるが、攻撃を受けると危ない形。HP=ボスHP×0.6(従来×2.2の約1/4)、
 * こうげき=ボスこうげき×3.6(従来×2.4の1.5倍)。帯/ボス倍率への追随は維持する
 * (ボスHP・こうげきの出現時倍率を掛けたうえでこの倍率を掛ける)。
 * シミュレーション(scripts/sim-enemy-balance.cjs、中間編成・推奨Lv):
 * 調整前は11〜25ターンかかる耐久型だったのが、調整後は5〜7ターンで決着し、
 * 素朴な戦い方では戦闘不能が平均約1人出る。対処あり(回復アイテム等)では
 * 勝率98〜100%。逃走可能のため理不尽な詰みにはならない。
 * 経験値・コインの基準(rewardBaseHp)は従来のHP式(×2.2)で固定し、報酬は不変。
 * 捕獲不可のため味方側の定義は無く、仲間の強さにも影響しない。
 *
 * 2026/12/18 変更(ユーザー依頼): 大外れピエロの与えるダメージは約300にする。
 * 敵通常攻撃は atk×ENEMY_ATK_MULT(0.75)×0.8〜1.2 のため、atkを全ステージ
 * 400に固定すると平均300になる(全体技0.9倍は平均270)。HPは従来の
 * ステージ追随のままなので、序盤は300ダメージを受け切れず倒せず、
 * 終盤はHP・回復が育ってやっと倒せる水準になる。
 */
const NIGHTMARE_CLOWN_BOSS_HP_MULT = 0.6;
const NIGHTMARE_CLOWN_BOSS_ATK_MULT = 3.6;
const NIGHTMARE_CLOWN_REWARD_HP_MULT = 2.2; // 経験値・コイン基準は従来のHP式で固定(報酬不変)
const NIGHTMARE_CLOWN_CHANCE = 0.25; // 旧ルーレット抽選の名残。ダーツの的では大外れ7.5%(=ハズレ30%×25%)の面積で表す
const NIGHTMARE_CLOWN_ATK = 400; // 通常攻撃の平均ダメージ約300(400×0.75)
function getNightmareClownStatsForStage(stageNo: number | null | undefined): { hp: number; atk: number; rewardBaseHp: number } {
  const s = (typeof stageNo === 'number' && stageNo >= 1) ? stageNo : 12;
  const types: EnemyTypeLike[] | null = (typeof ENEMY_TYPES !== 'undefined') ? ENEMY_TYPES : null;
  const bossIdxMap: Record<number, number> | null = (typeof STAGE_BOSS_TYPE_IDX !== 'undefined') ? STAGE_BOSS_TYPE_IDX : null;
  const bossIdx = bossIdxMap ? bossIdxMap[s] : undefined;
  const boss = (types && typeof bossIdx === 'number') ? types[bossIdx] : null;
  if (boss) {
    const bossHp = Number(boss.baseHp);
    const bossAtk = Number(boss.atk);
    if (Number.isFinite(bossHp) && Number.isFinite(bossAtk)) {
      const bossHpMult = (typeof BOSS_HP_MULT === 'number') ? BOSS_HP_MULT : 7.7;
      // 2026/12/12 追加(敵バランス調整): 帯のボスと同じ倍率で追随させる(帯のボスより強い水準を維持)
      const stageScale = (typeof getEnemyStageScale === 'function') ? getEnemyStageScale(s) : { hp: 1, atk: 1, bossHp: 1, bossAtk: 1 };
      return {
        hp: Math.round(bossHp * bossHpMult * stageScale.bossHp * NIGHTMARE_CLOWN_BOSS_HP_MULT),
        atk: (typeof NIGHTMARE_CLOWN_ATK === 'number' ? NIGHTMARE_CLOWN_ATK : 400),
        // 2026/12/16 追加(序盤のやわらかさ調整): 報酬基準はやわらかくする前で固定
        rewardBaseHp: Math.round(bossHp * bossHpMult * Math.max(1, stageScale.bossHp) * NIGHTMARE_CLOWN_REWARD_HP_MULT),
      };
    }
  }
  // ボス台帳に無いステージ(10・11等)は帯の雑魚から代替計算する
  const pools: Record<number, number[]> | null = (typeof STAGE_MOB_TYPE_IDX !== 'undefined') ? STAGE_MOB_TYPE_IDX : null;
  const pool = pools ? pools[s] : null;
  if (pool && types) {
    const fieldHps: number[] = [];
    let topAtk = 0;
    for (const idx of pool) {
      const t = types[idx];
      if (!t) continue;
      const baseHp = Number(t.baseHp);
      const atk = Number(t.atk);
      if (!Number.isFinite(baseHp) || !Number.isFinite(atk)) continue;
      fieldHps.push((typeof scaleEnemyHp === 'function') ? scaleEnemyHp(baseHp, s) : baseHp);
      if (atk > topAtk) topAtk = atk;
    }
    if (fieldHps.length > 0 && topAtk > 0) {
      fieldHps.sort((a, b) => a - b);
      const mid = Math.floor(fieldHps.length / 2);
      const hi = fieldHps[mid] ?? 0;
      const lo = fieldHps[mid - 1] ?? hi;
      const median = fieldHps.length % 2 === 1 ? hi : (lo + hi) / 2;
      // 2026/12/13 変更: 本式(HP×0.6・こうげき×3.6)の形に合わせ、代替式も
      // 低HP・高火力へ寄せた。報酬基準だけ従来式(中央値×20)で固定する。
      return {
        hp: Math.round(median * 5.5),
        atk: (typeof NIGHTMARE_CLOWN_ATK === 'number' ? NIGHTMARE_CLOWN_ATK : 400),
        rewardBaseHp: Math.round(median * 20),
      };
    }
  }
  const v = Math.max(1, Math.min(17, s));
  return { hp: Math.round(300 + 200 * v), atk: (typeof NIGHTMARE_CLOWN_ATK === 'number' ? NIGHTMARE_CLOWN_ATK : 400), rewardBaseHp: Math.round(600 + 90 * v) };
}
window.getNightmareClownStatsForStage = getNightmareClownStatsForStage;
/**
 * あほなミミック(2026/12/03 追加・db)。普通のミミックのバリエーション。
 * 宝箱の id から決まる決定的な抽選で、ミミックのうち 1/3 があほなミミックになる
 * (ふつうの宝箱全体では 1/18)。開けると「あ、バレた！」と言って逃げ出す。
 * 捕まえて倒すとコイン 3 倍。逃げられると少しだけコインをばらまいて去る。
 * 捕獲不可・闇属性は普通のミミックと同じ。
 */
const SILLY_MIMIC_ONE_IN = 18;
const SILLY_MIMIC_ESCAPE_MS = 9000; // 出現してから自分で逃げ出すまでの時間
const SILLY_MIMIC_COIN_MULT = 3; // 倒したときのコイン倍率(rewardCoinMult)
const SILLY_MIMIC_HP_RATIO = 0.4; // HPは普通のミミックの40%
const SILLY_MIMIC_ATK_RATIO = 0.3; // こうげきは普通のミミックの30%
/** ミミック祭り (2026/12/03 追加・バグ修正の弾)。
 * 「ミミック祭りの間は宝箱のコイン2倍」というコメントと呼び出しだけが残っていて、
 * calcMimicFestivalCoins がどこにも定義されていなかったため、2倍は一度も動いていなかった。
 * 祭りの日は日付のハッシュで決まる(約7日に1日)。
 * その日は宝箱のコインと、あほなミミックが逃げるときにばらまくコインが2倍になる。 */
function mimicFestivalDayHash(dayKey: string): number {
  let seed = 0;
  const key = dayKey + ':mimic-festival';
  for (let i = 0; i < key.length; i++) seed = (seed * 31 + key.charCodeAt(i)) >>> 0;
  return seed;
}
/** きょうがミミック祭りの日かどうか(約7日に1日)。dayKey を渡すとその日の判定(テスト用)。 */
function isMimicFestivalDay(dayKey?: string): boolean {
  const key = dayKey
    || ((typeof (window as any).getGameDayKey === 'function') ? (window as any).getGameDayKey() : new Date().toISOString().slice(0, 10));
  return mimicFestivalDayHash(key) % 7 === 0;
}
/** ミミック祭りの間はコイン2倍。祭りでなければそのまま返す。 */
function calcMimicFestivalCoins(coins: number, dayKey?: string): number {
  return isMimicFestivalDay(dayKey) ? coins * 2 : coins;
}
window.calcMimicFestivalCoins = calcMimicFestivalCoins;
window.isMimicFestivalDay = isMimicFestivalDay;
/** あほなミミックが逃げるときにばらまくコイン(倍率適用前: ステージ3は45〜75、ステージ11は85〜115)。 */
function getSillyMimicEscapeCoins(stageNo: number | null | undefined, rand: () => number = Math.random): number {
  const s = Math.max(1, Math.min(12, (typeof stageNo === 'number' && stageNo >= 1) ? stageNo : 12));
  const base = 30 + 5 * s + Math.floor(rand() * 31);
  let coins = (typeof scaleCoinReward === 'function') ? scaleCoinReward(base) : base;
  coins = (typeof calcMimicFestivalCoins === 'function') ? calcMimicFestivalCoins(coins) : coins;
  return coins;
}
window.getSillyMimicEscapeCoins = getSillyMimicEscapeCoins;
/**
 * EXボスの色違いの強さ (2026/10/23 追加)。
 * 通常の色違い(金色個体など)は applyColorVariantToMesh の初期値 0.28 =元の色が約7割残る淡い色づけ。
 * EXボスは同じ淡さだと通常ボスとほとんど見分けがつかなかったため、元の色より新しい色が勝つ強さにする。
 */
const EX_COLOR_VARIANT_INTENSITY = 0.62;
/** EXステージ1つの解放に必要な証の数 */
const EX_STAGE_PROOF_COST = 1;
/** ステージ11の解放に必要なEXステージクリア数 (2026/08/11 修正: EXステージが9つに増えたため5→7に引き上げ) */
const EX_STAGES_NEEDED_FOR_STAGE11 = 7;

/**
 * 機能スイッチ (2026/11/19 追加)。
 * 遊びの要素が多くなりすぎたので、まず「消す」のではなく「隠す」ことで整理する。
 * データ(セーブ・ステージ定義・コード)は残るので、true に戻せばそのまま復活する。
 *   exStages    : EXステージ(証の祭壇・エクストラのタブ・証の表示)
 *   eventStages : イベント(カビた難破船・星くず宇宙ステーションなど101〜104)
 *   sailing     : 船移動(船で海を巡る層。OFFにすると発見ゲートも含めて全て従来フローに戻る)
 * EXを隠している間は、ステージ11(最終決戦)の解放条件を「EXを7つクリア」から
 * 「ステージ9クリア(=ステージ10が開いた時点)」に付け替える(reconcileFeatureFlagUnlocks)。
 * 2026/12/04: 試練ステージの導線・生成・クリア記録・報酬・セーブ互換を検証し、問題が
 * 無かったため exStages を true にして公開した。ステージ11が付け替えで解放済みの
 * 既存セーブは、解放状態がセーブに残るため公開後もそのまま開いている。
 */
const FEATURE_FLAGS = { exStages: true, eventStages: true, allEventStages: false, sailing: true };
window.FEATURE_FLAGS = FEATURE_FLAGS;

/**
 * ボスの第2形態(フォームチェンジ)設定 (2026/08/11 追加)。
 * ENEMY_TYPESのインデックス → 設定。とどめの一撃(HPが0以下になった瞬間)に
 * 一度だけ発動し、最大HPの reviveHpPct(既定50%)で復活する。攻撃力は atkMult 倍になる。
 * 見た目(色・大きさ)も変化する。EXステージのボスも同じbossTypeIdxを
 * 再利用しているため、対応するEXボスにも自動的に適用される。
 * 序盤〜終盤の複数ボスに実装。ボスごとに色・倍率・第2形態の必殺技名を変える。
 */
const BOSS_PHASE2_CONFIGS: Record<number, BossPhase2Config> = {
  // 2026/12/08 変更: 道中のボスの第2形態は廃止し、最終ボス(のこりび菌王)だけに残した。
  // 旧設定(羊羹将軍・ココナッツ大将軍・うに大王・カニロード・おにぎりロード・
  // マロンライダー・龍のひげ飴の精)はここから外したため発動しない。
  // 2026/12/24 追加(ユーザー決定): ココナッツ大将軍だけの名物ギミック。
  // 第1形態は現行最大HPの80%、HP0で一度だけ25%で復帰し総HP約105%。
  // 体は染めず、冠の実3個の目だけを濃い赤の斜め睨み目へ差し替える。
  // 本編ステージ3のみ。EX・ボスラッシュ・協力・PvP・アリーナでは出さない。
  13: { // ココナッツ大将軍(ステージ3ボス)
    colorHex: 0x8a5a2a,
    emissiveHex: 0xc20010,
    colorIntensity: 0,
    scaleMult: 1.12,
    atkMult: 1.1,
    phase1HpPct: 0.8,
    reviveHpPct: 0.25,
    mainStageOnly: 3,
    phase2BuildName: 'buildCoconutGeneralPhase2',
    displaySuffix: '（第2形態）',
    bannerText: 'ココナッツ大将軍 第2形態！',
    logText: '<b>ココナッツ大将軍の冠の実が、濃い赤の目で睨みつけた……！</b>',
    phase2MoveName: '怒りのココナッツ落とし',
    phase2UltimateDesc: '怒りの目をした大きなココナッツを落とす。すばやさを下げ、こんらんさせる',
    phase2Dialogue: ['ココナッツ大将軍「まだだ……！ 実は、落ちてからが本番だ！」', 'ココナッツ大将軍「みんな、ココナッツになれ！」'],
    phase2Line: 'まだだ……！ 実は、落ちてからが本番だ！',
  },
  54: { // のこりび菌王(最終ボス・菌王ビブリオ大王の第3形態)。2026/12/04 追加(eb): 最終形態の覚醒。
    colorHex: 0x1a0a08,
    emissiveHex: 0xff5a1a,
    colorIntensity: 0.5,
    scaleMult: 1.22,
    atkMult: 1.35,
    // 2026/12/10 変更(ユーザー決定): 復活HPは最大HPの100%(従来50%)。総耐久は11404→13367。
    // シミュレーション(scripts/sim-boss-phase2.mjs): Lv90・星4装備・料理+まんたんぐすり等の
    // 準備ありで勝率67%、Lv87では41%。推奨Lv表示は90へ上げて真実に合わせた。
    // 2026/12/24 変更(ステージ17を少しやさしく・ユーザー決定の推奨案):
    // 覚醒回復100%→70%。HP-10%・必殺2.0と合わせて中間編成sim勝率48.8%→72.4%。
    // ボスラッシュ20戦目の菌王も同じ覚醒として70%になる(波及を意図する)。
    // マロンライダー(idx41)の復活100%は変えない。
    reviveHpPct: 0.7,
    displaySuffix: '（完全体）',
    bannerText: 'のこりび菌王 完全体！',
    logText: '<b>のこりび菌王の体が真っ赤に燃え上がり、菌王ビブリオ大王の完全な姿があらわれた……！</b>',
    phase2MoveName: '業火のこりび・大噴火',
    phase2UltimateDesc: '完全体となった菌王が、体に残ったすべての熱を解き放つ、最後の大噴火',
    phase2Dialogue: ['のこりび菌王「ぐおおお……！ これが、われの完全な すがただ……！」', 'のこりび菌王「腐らせてやる……すべてを、腐らせてやる……！」'],
    phase2Line: 'まだだ……！ われは 腐りきってなど、いない……！',
  },
  // 2026/12/10 追加(ユーザー決定): マロンライダー(ステージ12ボス)に第2形態を追加。
  // 殻が割れて中の栗が見える「剥けた姿」。復活HP100%・攻撃×1.1。
  // シミュレーション: Lv60・星3装備中心・タケオ支援ありで勝率約6割、星3/星4半々で8割超。
  // ステージ12の本戦のみ(ボスラッシュ・EXでは出さない)。捕獲可否は従来どおり。
  41: { // マロンライダー(ステージ12ボス)
    colorHex: 0x8a5a1e,
    emissiveHex: 0xffb84d,
    colorIntensity: 0.35,
    scaleMult: 1.1,
    atkMult: 1.1,
    reviveHpPct: 1.0,
    mainStageOnly: 12,
    phase2BuildName: 'buildChestnutRiderBossPeeled',
    displaySuffix: '（剥けた姿）',
    bannerText: 'マロンライダー、殻が剥けた！',
    logText: '<b>マロンライダーの殻が ばりばりと割れ、黄金に輝く栗の姿が あらわれた……！</b>',
    phase2MoveName: 'むきぐり閃光ブレス',
    phase2UltimateDesc: '殻が剥けて黄金に輝く栗の光を、まばゆい吐息として放つ。光に目がくらみ、ねむけにおそわれることがある',
    phase2Dialogue: ['マロンライダー「いててて……！ 殻が剥けちまったじゃねえか！」', 'マロンライダー「だがな、剥けた栗は 固いんだぜ！ 財布は渡さねえ！」'],
    phase2Line: 'まだまだ！ 殻が剥けた栗は、ここからが本番だ！',
  },
  // 2026/12/13 追加(ユーザー指示): ロックゴーレム(ステージ12裏ボス)に第2形態。
  // 第1形態は反撃なし。第2形態は防御が上がり(受けるダメージ×0.75)、
  // 攻撃を受けると反撃を始める(party.ts の maybeEnemyCounterStanceAttack)。
  // 復活HP35%・攻撃×1.1(かばう対処で勝てる水準にシミュレーションで調整)。必殺は両形態とも味方全員に2000ダメージ。
  // ステージ12の本戦のみ。捕獲不可・図鑑の扱いは従来どおり。
  82: { // ロックゴーレム(ステージ12裏ボス)
    // 色味は第1形態と同じにする(再着色なし。2026/12/13 ユーザー指示)
    colorHex: 0x3a3f45,
    emissiveHex: 0xffd27a,
    colorIntensity: 0,
    scaleMult: 1.15,
    atkMult: 1.1,
    defMult: 0.75,
    reviveHpPct: 0.35,
    mainStageOnly: 12,
    displaySuffix: '（岩盤の構え）',
    bannerText: 'ロックゴーレム、岩盤の構え！',
    logText: '<b>砕けた岩が寄り集まり、ロックゴーレムはさらに固い岩盤の姿になった……！ ぼうぎょりょくが大きく上がった！</b>',
    phase2MoveName: '岩盤崩落',
    phase2UltimateDesc: '岩盤のからだから大地をふみならし、味方全員に2000ダメージ。ぼうぎょで半減、かばうで1人に集められる',
    phase2Dialogue: ['ロックゴーレム「……まだ、崩れぬ」', 'ロックゴーレム「岩は、砕けてからが固い」'],
    phase2Line: '……まだ、崩れぬ',
  },
  // 2026/12/13 追加(ユーザー指示): おこげ龍(ステージ16裏ボス)にも第2形態。
  // 復活HP50%・攻撃×1.15。必殺は両形態とも味方全員に2000ダメージ。
  // 色味は第1形態と同じ(再着色なし)。ステージ16の本戦のみ。
  // 捕獲不可・図鑑の扱いは従来どおり。覚醒(HP1/3以下)とは別に重なる。
  81: { // おこげ龍(ステージ16裏ボス)
    colorHex: 0xb03a2e,
    emissiveHex: 0xff7a4a,
    colorIntensity: 0,
    scaleMult: 1.12,
    atkMult: 1.15,
    reviveHpPct: 0.5,
    mainStageOnly: 16,
    displaySuffix: '（真・大渦）',
    bannerText: 'おこげ龍、真の姿！',
    logText: '<b>おこげ龍が空高く舞い上がり、飴色の大渦をまとって戻ってきた……！</b>',
    phase2MoveName: '真・飴の大渦・天落とし',
    phase2UltimateDesc: '真の姿となった大龍が飴色の大渦を落とし、味方全員に2000ダメージ。ぼうぎょで半減、かばうで1人に集められる',
    phase2Dialogue: ['おこげ龍「まだだ……飴は、溶けてからが本番よ」', 'おこげ龍「大渦に、のみこまれなさい」'],
    phase2Line: 'まだだ……飴は、溶けてからが本番よ',
  },
};

/**
 * ステージ番号→そのステージに出現する「雑魚」のENEMY_TYPESインデックス一覧 (2026/08/03 追加)
 * バトル中の増援(buildEncounterGroup)が全ステージ共通のENEMY_TYPESから完全ランダムに
 * 選ばれていたため、ステージ3で海の精霊やココナッツ大将軍(自分のステージのボス)が
 * 雑魚として紛れ込むバグがあった。増援も必ず「今いるステージの雑魚」から選ぶようにする。
 */
const STAGE_MOB_TYPE_IDX: Record<number, number[]> = {
  1: [0, 2, 3, 4, 5, 101], // 101=ふわふわカステラ(2026/12/19 Sketchfab新種、ケーキ)
  2: [6, 7, 8, 87, 99, 100], // 87=かがみもちさま、99=抹茶アイス侍・100=どら焼き職人(2026/12/19 Sketchfab新種、和菓子)
  3: [10, 11, 12, 86, 98, 102, 104], // 86=アボカドの精、98=しゃりしゃりスイカバー、102=ぷちぷちとうもろこし、104=ねこバナナ(レア枠)(2026/12/19 Sketchfab新種)
  // 2026/12/09 変更(監視監査): 1種だけだったため、カニマンと水しぶきの分身を加えた。
  // プール平均は HP81.3/攻撃15.3 で、S3帯(74前後)とS5帯(79.2)のあいだに収まる。
  4: [14, 11, 12],
  // 2026/12/07 変更(ステージ5の敵刷新): 旧プールは水しぶきの分身1種だけで単調だったため、
  // 海と精霊の修行の場に合う既存種族を加えた。先頭は目玉の水しぶきの分身(トレーナーの
  // パーティも先頭順に取る)。プール平均は HP79.2/攻撃14.7 で旧(80/15)とほぼ同じ帯。
  // フィールド出現の重み付けは maze-stage5.ts の STAGE5_ENEMY_POOL 側で付ける。
  5: [16, 12, 14, 18, 22, 10],
  6: [18, 19, 20, 21, 22, 88, 89], // 88=えびにぎり坊や・89=たまごにぎり坊や(2026/12/17 GLB新種、お寿司)
  7: [24, 25, 26, 27, 28],
  8: [30, 31, 32, 33, 34, 85], // 85=バタークロワッサンぼうや(2026/12/14 Mint新種、パン)
  // 2026/12/08 追加(監視監査): ステージ9(深海の城)・10もプール未登録で、増援の40%が
  // ステージ1の雑魚になっていた。直前の深海帯(ステージ8)の顔ぶれを登録する。
  // 2026/12/10 変更(ステージ9・10の敵割り当て修正): 9・10がステージ8のパン系のまま
  // だったため、各ステージのテーマに合う顔ぶれへ差し替えた。
  // ステージ9(カニロードの城): 城の衛兵(カニマン・えびフライ兵士)と、カニロードを
  // 操っていた寄生虫の手先であるカビの3種。プール中央値は HP130(×1.5で195)で
  // ステージ8帯と同水準、平均は HP116.2/攻撃19.6。カビ3種はこのステージでも
  // 出会えるようになるため、図鑑の出現ステージは9になる(ステージ17・101でも従来どおり。
  // カビ系は従来どおり捕獲不可で、捕獲経路には影響しない)。
  9: [14, 21, 56, 57, 58, 105], // 105=にんじんナイト(2026/12/19 Sketchfab新種、城の衛兵枠)
  // ステージ10(試練の祭壇): 試練ステージの顔ぶれから、祭壇の守り手らしい戦士系を
  // 集めた(まぐろ一太刀・えびフライ兵士・ぎょうざ忍者・ハンバーグ小僧・ニワトリ番長)。
  // プール中央値は HP112(×1.5で168)でステージ7帯と同水準、平均は HP113.6/攻撃20.4。
  10: [20, 21, 25, 24, 26],
  // 2026/12/05 追加(敵カーブ調整): ステージ11はプール未登録で、増援が共通フォールバック
  // [0,2,3,4,5](ステージ1の雑魚)から選ばれていた。道中の固定配置(maze-stage11.ts)と
  // 同じ顔ぶれを登録し、増援もこのステージの雑魚から選ばれるようにした。
  11: [12, 20, 21, 27, 33, 34],
  // 2026/08/15 追加: ステージ12(不気味な森)。専用モンスターは今後追加予定のため、
  // 森・闇属性で雰囲気の合う既存モンスターを再構成して流用している。
  // 2026/09/10 追記: idx=5(毒きのこ)は仮ボスからマロンライダーへ差し替えた後も
  // 意図的にここに残し、「不気味な森の隠れた強敵」として公式化(詳細はmodels-enemy-types.ts参照)。
  // 2026/12/05 変更(敵カーブ監査): 旧プール[0,4,5,6,12]はステージ1〜3の種族中心で、
  // 経験値効率がステージ8の4割まで落ち込む「谷」だったため、ステージ7〜8帯の既存種族へ
  // 差し替えた(毒きのこは隠れた強敵として残留)。1戦闘EXP 44.8→93.6。
  12: [5, 27, 33, 34, 103], // 103=もりもりブロッコリー(2026/12/19 Sketchfab新種、森の木枠)
  // 2026/12/14 変更(敵プール組み替え): ステージ13〜16の刷新テーマに合わせ、
  // 既存種族で組み替え・補強した(新種族は追加しない)。道中の出現プール
  // (maze-stage13.ts / maze-stage14-16.ts の mobNames)と一致させること。
  // プール平均(baseHp/atk): 13=125.2/21.0(旧129.5/21.5)、14=148.0/24.2(旧152.5/24.5)、
  // 15=150.4/24.4(旧162.5/26.0)、16=166.0/23.8(旧172.5/27.5)。平均HPは13→16で単調に上がる帯を保つ。
  // 13「焼きいもの香りの回廊」: 焼きもの・あんの屋台組(あんぱん地蔵・クロワッサン・
  // ハンバーグ・からあげ・ぎょうざ)。旧プールのメロンパン・バゲット・プレッツェルは
  // ステージ8〜10のプールに残るため入手経路は壊れない。
  13: [32, 30, 24, 26, 25],
  // 14「迷宮全体が冷蔵庫」: 冷たい甘味2種+冷蔵庫の残り物(缶づめ・カビみかん・おべんとう)。
  14: [43, 44, 61, 57, 62],
  // 15「干し場の迷宮」: 干し物2種+保存食(期限切れ卵・カビハム・プレッツェル)。
  15: [46, 47, 63, 58, 34],
  // 16「飴の線路のトロッコ」: 専用2種+飴(キャンディツイスト)+飴にまぶす餅粉(カビもち甲板員)。
  16: [49, 50, 72, 77],
  // 2026/12/04 追加(eb): ステージ17(最終決戦の間)。カビの仲間3種(101の難破船と同じ顔ぶれ)+腐った食べ物2種
  17: [56, 57, 58, 77, 78, 79, 69, 70],
  // 2026/12/10 追加(無限の島): ステージ番号18は無限の島(30階層)専用枠。
  // STAGES には載せず、増援プールだけ登録する(顔ぶれはステージ14〜17の雑魚で、
  // 図鑑の出現ステージ表示は元のステージのまま変わらない)。
  18: [43, 44, 46, 47, 49, 50, 56, 57, 58, 77, 78, 79],
  // 2026/11/21 追加: イベント第1章の難破船(ステージ番号101。STAGES には載せない特別枠)
  101: [56, 57, 58, 77, 78, 79],
  // 2026/12/08 追加: イベント「魚のうらみ」(105)。タケオに魚をあげると解放。敵は魚介の顔ぶれ
  105: [18, 19, 20, 21, 22, 88, 89],
  // 第2章「忘れられた倉庫」(ステージ番号102)
  102: [61, 62, 63, 83], // 83=ゆでたまご兄弟(2026/12/14 Mint新種、卵・乳製品)
  // 第3章「おかし工房の市場」(2026/12/04 専用化: 専用敵2種+市場の常連パン2種)
  103: [71, 72, 30, 31, 84], // 84=チーズケーキの精(2026/12/14 Mint新種、お菓子)
  // 第4章「星くず宇宙ステーション」(2026/12/04 専用化: 冷凍スイーツ2種。それまで海産物5種の流用だった)
  104: [43, 44],
};

/* =========================================================
   図鑑「推奨Lv」用: モンスターの「出現ステージ」逆引き表 (2026/08/17追加、仕様会議⑤)
   STAGE_MOB_TYPE_IDX/STAGE_BOSS_TYPE_IDXから自動的に逆引きしつつ、ランダム出現プールに
   含まれない(=通常の逆引きでは拾えない)モンスターだけ、下のMONSTER_HOME_STAGE_EXTRAで
   個別に補う。あくまで図鑑の目安表示用の値で、既存のスポーン処理には一切影響しない。
     ・カニ衛兵隊長・壱/弐/参(idx36-38): ステージ9で「待ち構え型」の固定配置のため、
       ランダム出現プール(STAGE_MOB_TYPE_IDX)には意図的に含まれていない
     ・おにぎりロード(idx40): ステージ11のボスはSTAGE_BOSS_TYPE_IDXを介さず
       spawnStage11Boss()内で直接ボス化しているため、こちらにも載っていない
========================================================= */
const MONSTER_HOME_STAGE_EXTRA: Record<number, number> = { 5: 12, 36: 9, 37: 9, 38: 9, 40: 11, 9: 2, 17: 5, 23: 6, 29: 7, 35: 8, 48: 15, 51: 16, 95: 11, 52: 17, 53: 17, 54: 17, 55: 17, 60: 101, 65: 102, 66: 3, 67: 2, 68: 17, 69: 17, 70: 17, 74: 103, 76: 104, 81: 16, 82: 12 }; // 5=毒きのこ(ステージ12の隠れた強敵。ステージ1プールにも居るため逆引きが先勝ちで1になっていた。図鑑表示だけ12へ)、81=おこげ龍(ステージ16裏ボス)、82=ロックゴーレム(裏ボス、ステージ12)、66=ムキムキマン(島の挑戦。強さはステージ3相当)
function getMonsterHomeStage(enemyTypeIdx: number): number | null {
  if (MONSTER_HOME_STAGE_EXTRA[enemyTypeIdx] != null) return MONSTER_HOME_STAGE_EXTRA[enemyTypeIdx];
  for (const stageNo of Object.keys(STAGE_MOB_TYPE_IDX)) {
    if ((STAGE_MOB_TYPE_IDX[Number(stageNo)] ?? []).includes(enemyTypeIdx)) return Number(stageNo);
  }
  for (const stageNo of Object.keys(STAGE_BOSS_TYPE_IDX)) {
    if (STAGE_BOSS_TYPE_IDX[Number(stageNo)] === enemyTypeIdx) return Number(stageNo);
  }
  return null; // 出現ステージが特定できないモンスター(進化後の姿など)は表示側でスキップする
}
/**
 * 図鑑に表示する「推奨Lv」。捕獲レベルの計算式(calcCaptureLevel)をそのまま流用し、
 * 「このステージでふつうに捕まえたら、だいたいこのくらいのLvになる」の目安を返す。
 * ボス個体(bodySlamフラグ持ち)は捕獲時と同じボーナスを乗せた値になる。
 */
function getRecommendedLevelForMonster(enemyTypeIdx: number): number | null {
  // 2026/12/16 修正(判断待ち対応): 裏ボス(81=おこげ龍/82=ロックゴーレム)は
  // ゲート警告・頭上表示と同じ推奨99にそろえる(捕獲Lv・数値は不変の表示上書き)。
  if (enemyTypeIdx === 81 || enemyTypeIdx === 82) return 99;
  const type = ENEMY_TYPES[enemyTypeIdx];
  if (!type) return null;
  const stage = getMonsterHomeStage(enemyTypeIdx);
  if (stage == null) return null;
  return calcCaptureLevel(null, !!type.bodySlam, stage);
}

const STORY_ITEMS: Record<number, { id: string; name: string; desc: string }> = {
  1: { id: 'holecake-fragment', name: 'バースデーケーキ王のかけら', desc: 'バースデーケーキ王が最後に見せた、あまい島の記憶のかけら。' },
  2: { id: 'youkan-seal',       name: 'ジンジャーブレッド将軍のしるし', desc: '焼きたての香りがする、ジンジャーブレッド将軍からの証。' },
  3: { id: 'melon-crest',       name: 'ココナッツ大将軍の紋章', desc: '南の海をわたってきた大将軍が背負っていた、硬い殻の紋章。' }, // idは旧セーブ互換のため据え置き
  4: { id: 'kegani-claw',       name: 'ケガ二マンのハサミのかけら', desc: '「カニロードさまに勝てるわけがない……」その言葉とともに残された、硬いハサミの欠片。' },
  5: { id: 'spirit-droplet',    name: 'ぷかぷかいかのすみつぼ', desc: '修行を終えたあなたに、ぷかぷかいかがそっと分けてくれたすみのつぼ。' },
  6: { id: 'uni-crown-spike',   name: 'クラーケン大王の触手の吸盤', desc: '「よくぞ この触手を くぐり抜けたな……」と唸った、クラーケン大王の吸盤。' },
  7: { id: 'lava-steak-fat',    name: 'ブリトーファイターのサルサ瓶', desc: '「この辛さの中、よく最後まで もつな……」と唸った、まだほんのり熱いサルサの瓶。' },
  8: { id: 'baguette-general-medal', name: 'まるパンファイターの勲章', desc: '焼きたての香りがする、まるパンファイターの勲章。' },
  9: { id: 'crab-lord-shell',   name: 'カニロードの甲羅のかけら', desc: '深海の王の甲羅から落ちた、深紅のかけら。' },
  11: { id: 'onigiri-lord-seaweed', name: 'バーガーファイターのチーズの切れ端', desc: 'バーガーの王がはさんでいた、とろけるチーズの切れ端。' },
  12: { id: 'marron-rider-burr', name: 'マロンライダーのいがのかけら', desc: '栗の騎士が落としていった、とげとげのいがのかけら。' },
  13: { id: 'dark-montblanc-cream', name: 'ダークモンブランのクリームのしずく', desc: 'ピンクの目をした闇の山の、甘くてほろ苦いクリームのしずく。' },
  14: { id: 'keento-hime-ice',   name: 'キーンとひめの氷の結晶', desc: '冷たい姫君のドレスからこぼれた、キーンと冷える氷の結晶。' },
  15: { id: 'koya-tofu-badge',   name: 'パンプキンナイトの紋章', desc: 'かぼちゃの騎士が背負っていた、橙色の紋章。' },
  16: { id: 'dragon-beard-candy', name: 'わたあめおばけの飴の糸', desc: 'ふわふわと細く伸びる、黄金の飴の糸。' },
  17: { id: 'kinou-ember',       name: 'のこりび菌王の残り火', desc: '最後まで燃え続けた菌王の、小さな残り火。冒険の終わりの証。' },
  // 2026/11/21 追加: イベント難破船(ステージ番号101)のボス報酬
  102: { id: 'colonel-expired-stamp', name: 'たな卸し大佐の期限切れスタンプ', desc: '「期限を見ずに、しまいこんだだけだった……」。倉庫の主が最後に手放した、赤い「期限切れ」のスタンプ。押す前に、まず期限を見よう。' },
  101: { id: 'moldy-captain-hat', name: 'カビカビ船長の三角帽', desc: '「ワシらも、食べてほしかっただけなのに……」。食べ残されて忘れられた食べ物たちの船長が、最後に残していった帽子。' },
  103: { id: 'baguette-marshal-star', name: 'ねむたげフランスパン元帥の星', desc: '眠たい元帥の帽子についていた、焼き色の星。' },
  104: { id: 'freezer-keeper-key', name: '冷凍庫の番人の鍵', desc: '冷凍庫の扉を守っていた番人の、霜のついた鍵。' },
  105: { id: 'uni-king-spike-grudge', name: 'あおカニ大王の王冠ヒレ（魚のうらみ）', desc: '魚たちのうらみを背負ったあおカニ大王の、金色に光る王冠ヒレ。' }, // idは旧セーブ互換のため据え置き
};

/* ---------------------------------------------------------
   モンスター図鑑 (2026/08/04 追加。17シート参照)
   discoveredMonsters: 戦闘で遭遇した名前(シルエット解放)
   caughtMonsters:     捕獲に成功した名前(全開放)
   seenEvolvedMonsters: 進化後の姿を見たことがある名前(詳細パネルのタブ表示用)
   caughtCounts:       名前 → これまでの累計捕獲数
--------------------------------------------------------- */
let discoveredMonsters: Set<string>  = new Set();
let caughtMonsters: Set<string>      = new Set();
let seenEvolvedMonsters: Set<string> = new Set();
let caughtCounts: Record<string, number> = {};

/* ---------------------------------------------------------
   図鑑「設定」の段階解放 (2026/12/06 追加。js/monster-lore.ts 参照)
   loreMaxLevels:       名前 → その種族で到達した最高レベル
                        (育てた個体を手放しても解放が閉じ直さないよう残す)
   loreBossDefeatCounts: 名前 → 通常プレイでボスとして倒した回数
                        (捕獲できない種族の「設定2=通算2回」の導出に使う。
                         旧 bossRushDefeatedCounts は読み込み時に折り込む)
--------------------------------------------------------- */
let loreMaxLevels: Record<string, number> = {};
let loreBossDefeatCounts: Record<string, number> = {};

/** そのモンスターを新しく「発見」扱いにする(戦闘で出会った時に呼ぶ) */
function markMonsterDiscovered(name: string | null | undefined): void {
  if (!name) return;
  discoveredMonsters.add(name);
}

/* ---------------------------------------------------------
   図鑑コンプリート報酬 (2026/09/24 追加)
   捕獲(caughtMonsters)した「種族数」のマイルストーンごとに永続バフを1回だけ付与する。
   全43種のうち無理のない間隔(10/20/30/40)で設定。
--------------------------------------------------------- */
interface DexMilestone {
  count: number;
  label: string;           // 達成時にトーストで見せる短い説明
  hpBonus?: number;        // なかま全員(TRAINER含む)の最大HPに永続加算
  atkBonus?: number;       // 同上・こうげき力
  speedBonusMult?: number; // 探索時の移動速度への追加倍率(複数達成時は積算)
  expBonusMult?: number;   // 戦闘で得られる経験値への倍率(複数達成時は積算)
  coinBonusMult?: number;  // 戦闘で得られるコインへの倍率(複数達成時は積算)
}
// 2026/12/09 並び替え(案A): 倍率系(けいけんち・コイン)は早いほど残りのプレイ全体に
// 効くため前倒しし、体感しやすい歩行速度を最初の報酬にした。数値自体は変えていない。
// 既存セーブは reconcileDexBonuses() が読み込み時に新しい並びへ換算する。
const DEX_MILESTONES: DexMilestone[] = [
  { count: 10, label: 'あるく速さが 上がった！',           speedBonusMult: 1.15 },
  { count: 20, label: '手に入る けいけんちが 1.2倍に！',    expBonusMult: 1.2 },
  { count: 30, label: 'みかた全員の 最大HP +50！',        hpBonus: 50 },
  { count: 40, label: '手に入る コインが 1.3倍に！',        coinBonusMult: 1.3 },
  { count: 50, label: 'みかた全員の こうげきりょく +8！',       atkBonus: 8 },
  { count: 60, label: 'みかた全員の 最大HP +80・こうげき +10！', hpBonus: 80, atkBonus: 10 },
];
window.DEX_MILESTONES = DEX_MILESTONES;

let dexClaimedMilestones: Set<number> = new Set();
let dexHpBonus: number = 0;
let dexAtkBonus: number = 0;
let dexSpeedBonusMult: number = 1;
let dexExpBonusMult: number = 1;
let dexCoinBonusMult: number = 1;
// 2026/12/08 追加(全図鑑達成報酬): つかまえられる種を全部集めた日(YYYY-MM-DD)。未達成は null。
// 最終報酬は強さではなく記念(黄金の図鑑台・お祝いシーン・称号)にする方針のため、
// ボーナス値ではなく達成日だけを永続化する。
let dexCompletedAt: string | null = null;

/** つかまえられる種の総数(uncatchable の菌王3形態・精霊の幻などを除く) */
function getDexCapturableTotal(): number {
  if (typeof ENEMY_TYPES === 'undefined') return 0;
  return ENEMY_TYPES.filter((t: any) => t && !t.uncatchable).length;
}
window.getDexCapturableTotal = getDexCapturableTotal;

/** つかまえた種のうち、つかまえられる種だけの数 */
function getDexCaughtCapturableCount(): number {
  if (typeof caughtMonsters === 'undefined' || typeof ENEMY_TYPES === 'undefined') return 0;
  const capturableNames = new Set(ENEMY_TYPES.filter((t: any) => t && !t.uncatchable).map((t: any) => t.name));
  let n = 0;
  caughtMonsters.forEach(name => { if (capturableNames.has(name)) n++; });
  return n;
}
window.getDexCaughtCapturableCount = getDexCaughtCapturableCount;

/** 全図鑑達成(つかまえられる種を全部集めた)かどうか */
function isDexComplete(): boolean {
  const total = getDexCapturableTotal();
  return total > 0 && getDexCaughtCapturableCount() >= total;
}
window.isDexComplete = isDexComplete;

/**
 * 捕獲種族数を確認し、未達成のマイルストーンがあれば報酬を付与する。
 * markMonsterCaught() 呼び出し後(捕獲成功時)に呼ぶ想定。
 */
function checkDexMilestones(): void {
  if (typeof caughtMonsters === 'undefined') return;
  // 2026/12/10 修正(再点検): 数える基準をつかまえられる種に統一する。
  // caughtMonsters.size には捕獲不可のムキムキマン(加入時に登録される)も入り、
  // マイルストーンが捕獲可能種1種分早く付いて表示(分母=捕獲可能種+味方)と食い違っていた。
  const count = getDexCaughtCapturableCount();
  for (const m of DEX_MILESTONES) {
    if (count < m.count || dexClaimedMilestones.has(m.count)) continue;
    dexClaimedMilestones.add(m.count);

    const allFighters: Fighter[] = [];
    if (typeof window.getAllFighters === 'function') allFighters.push(...window.getAllFighters());
    if (Array.isArray(window.box)) allFighters.push(...window.box);
    // 2026/12/10 修正(再点検): 保留中の捕獲個体(マイルストーン到達のきっかけになった個体を含む)にも適用する。
    // 保留中はパーティ/ボックスにいないため、含めないとその個体だけボーナスを受け取れなかった。
    if (typeof window.getPendingRecruitFighters === 'function') {
      for (const f of window.getPendingRecruitFighters()) {
        if (f && !allFighters.includes(f)) allFighters.push(f);
      }
    }

    if (typeof m.hpBonus === 'number') {
      dexHpBonus += m.hpBonus;
      allFighters.forEach(f => { f.maxHp += m.hpBonus!; if (f.hp > 0) f.hp += m.hpBonus!; });
    }
    if (typeof m.atkBonus === 'number') {
      dexAtkBonus += m.atkBonus;
      allFighters.forEach(f => { f.atk += m.atkBonus!; });
    }
    if (typeof m.speedBonusMult === 'number') dexSpeedBonusMult *= m.speedBonusMult;
    if (typeof m.expBonusMult === 'number') dexExpBonusMult *= m.expBonusMult;
    if (typeof m.coinBonusMult === 'number') dexCoinBonusMult *= m.coinBonusMult;

    if (typeof window.showToast === 'function') {
      window.showToast(`📖 ずかん ${m.count}種たっせい！ ${m.label}`);
    }
    if (typeof window.updatePartyPanel === 'function') window.updatePartyPanel();
    if (typeof window.updateAllyHpList === 'function') window.updateAllyHpList();
    if (typeof window.saveGame === 'function') window.saveGame(false);
  }
  checkDexCompletion();
}

/**
 * 2026/12/08 追加(全図鑑達成報酬): つかまえられる種を全部集めたら1回だけ記念報酬を渡す。
 * 報酬は強さではなく、黄金の図鑑台(島に飾れる家具・BGMジュークボックス付き)と
 * 島へ戻ったときのお祝いシーン、図鑑の金枠・称号「図鑑マスター」。
 * 旧セーブで既に集め切っていた場合も、次に判定が走った時点で追いついて渡す。
 */
function checkDexCompletion(): void {
  if (dexCompletedAt) return;
  if (!isDexComplete()) return;
  const now = new Date();
  const pad = (v: number) => String(v).padStart(2, '0');
  dexCompletedAt = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  if (typeof storyFlags !== 'undefined') storyFlags.dexCompleteCelebrationPending = true;
  if (typeof (window as any).grantDexCompleteFurniture === 'function') (window as any).grantDexCompleteFurniture();
  if (typeof window.showToast === 'function') {
    window.showToast('📖✨ ずかんコンプリート！ 黄金の図鑑台を手に入れた！ 島に飾ってみよう', { duration: 5000 });
  }
  if (typeof SFX !== 'undefined' && typeof SFX.victory === 'function') SFX.victory();
  if (typeof window.saveGame === 'function') window.saveGame(false);
}
/**
 * 2026/12/09 追加(マイルストーン並び替えの換算): ボーナス総量を「達成済みの
 * マイルストーン」から現行テーブルで再計算し、差分だけ仲間のステータスへ反映する。
 * 並び替え前のセーブでも、もらい損ね・二重取りが起きないようにするための換算で、
 * テーブルが変わっていなければ差分0で何も起きない。ロード時に一度呼ぶ。
 */
function reconcileDexBonuses(): void {
  let hp = 0, atk = 0, speed = 1, exp = 1, coin = 1;
  for (const m of DEX_MILESTONES) {
    if (!dexClaimedMilestones.has(m.count)) continue;
    if (typeof m.hpBonus === 'number') hp += m.hpBonus;
    if (typeof m.atkBonus === 'number') atk += m.atkBonus;
    if (typeof m.speedBonusMult === 'number') speed *= m.speedBonusMult;
    if (typeof m.expBonusMult === 'number') exp *= m.expBonusMult;
    if (typeof m.coinBonusMult === 'number') coin *= m.coinBonusMult;
  }
  const dHp = hp - dexHpBonus;
  const dAtk = atk - dexAtkBonus;
  const changed = dHp !== 0 || dAtk !== 0
    || speed !== dexSpeedBonusMult || exp !== dexExpBonusMult || coin !== dexCoinBonusMult;
  if (dHp !== 0 || dAtk !== 0) {
    const allFighters: Fighter[] = [];
    if (typeof window.getAllFighters === 'function') allFighters.push(...window.getAllFighters());
    if (Array.isArray(window.box)) allFighters.push(...window.box);
    allFighters.forEach(f => {
      if (dHp !== 0) {
        f.maxHp = Math.max(1, f.maxHp + dHp);
        if (f.hp > 0) f.hp = Math.min(f.maxHp, Math.max(1, f.hp + dHp));
      }
      if (dAtk !== 0) f.atk = Math.max(1, f.atk + dAtk);
    });
  }
  dexHpBonus = hp;
  dexAtkBonus = atk;
  dexSpeedBonusMult = speed;
  dexExpBonusMult = exp;
  dexCoinBonusMult = coin;
  // 2026/12/09 追加: 換算でボーナスが変わったときは黙って変えず一言知らせる
  // (並び替え前のセーブで一度だけ出る。テーブル不変時は差分0なので出ない)。
  if (changed && typeof window.showToast === 'function') {
    window.showToast('📖 ずかんのごほうびの順番が変わりました。ボーナスを新しい順番に合わせ直しました', { duration: 5000 });
  }
}
window.reconcileDexBonuses = reconcileDexBonuses;
window.checkDexCompletion = checkDexCompletion;
window.checkDexMilestones = checkDexMilestones;

/* ---------------------------------------------------------
   学びの回廊 (2026/08/04 追加。16シート参照)
   clearedCorridors: 知識の門パートを既にクリアしたステージ番号のSet。
--------------------------------------------------------- */
let clearedCorridors: Set<number> = new Set();

/**
 * そのモンスターを「捕獲済み」にする。
 * @returns {boolean} 今回が種族として初めての捕獲(=新規図鑑登録)ならtrue
 */
function markMonsterCaught(name: string | null | undefined): boolean {
  if (!name) return false;
  discoveredMonsters.add(name);
  const isFirstTime = !caughtMonsters.has(name);
  caughtMonsters.add(name);
  caughtCounts[name] = (caughtCounts[name] || 0) + 1;
  return isFirstTime;
}

/* ---------------------------------------------------------
   専用装備の図鑑記録 (2026/12/06 追加・宝箱と装備の見直し Phase 3)
   その種の専用装備を一度でも手に入れた種族名の集合。
   図鑑のモンスター詳細に「専用装備」の記録欄を出すために使う。
   個体を手放したり装備を外したりしても記録は残る (loreMaxLevels と同じ考え方)。
--------------------------------------------------------- */
let signatureEquipObtained: Set<string> = new Set();

/** その種の専用装備を初めて手に入れたら記録する。初めてなら true */
function markSignatureEquipObtained(speciesName: string | null | undefined): boolean {
  if (!speciesName) return false;
  const isFirstTime = !signatureEquipObtained.has(speciesName);
  signatureEquipObtained.add(speciesName);
  return isFirstTime;
}
window.markSignatureEquipObtained = markSignatureEquipObtained;

// ===== 栄養を学べる要素: 弱点の発見と「食べた食材」の記録(図鑑の栄養メモ用) =====
/** 連携攻撃で弱点をついたことがあるモンスター名の集合。図鑑に弱点の栄養を表示するために使う。 */
let discoveredWeaknesses: Set<string> = new Set();
/** 一度でも食べたことがあるモンスター名の集合。図鑑の栄養メモの段階解放に使う。 */
let eatenMonsters: Set<string> = new Set();

/** 弱点をついたことを記録する。今回が初めてなら true を返す(呼び出し側でセーブする目安に使う)。 */
function markWeaknessDiscovered(name: string | null | undefined): boolean {
  if (!name) return false;
  const isFirstTime = !discoveredWeaknesses.has(name);
  discoveredWeaknesses.add(name);
  return isFirstTime;
}

/** 弱点をついたことがあるかどうか。 */
function isWeaknessDiscovered(name: string | null | undefined): boolean {
  return !!name && discoveredWeaknesses.has(name);
}

/** 食べたことを記録する。今回が初めてなら true を返す。 */
function markMonsterEaten(name: string | null | undefined): boolean {
  if (!name) return false;
  const isFirstTime = !eatenMonsters.has(name);
  eatenMonsters.add(name);
  return isFirstTime;
}

/** 一度でも食べたことがあるかどうか。 */
function hasEatenMonster(name: string | null | undefined): boolean {
  return !!name && eatenMonsters.has(name);
}

window.markWeaknessDiscovered = markWeaknessDiscovered;
window.isWeaknessDiscovered = isWeaknessDiscovered;
window.markMonsterEaten = markMonsterEaten;
window.hasEatenMonster = hasEatenMonster;

/** 新ステージ追加時の設定漏れを起動時に検出する。特殊ステージ10/11は別導線なので除外。 */
function validateStageDefinitions(): string[] {
  const issues: string[] = [];
  for (const stage of STAGES) {
    if (stage.no === 10 || stage.no === 11) continue;
    // ステージ9は固定配置の待ち構え型で、増援用のランダム雑魚プールを持たない。
    const hasFixedEncounter = stage.no === 9 && Object.values(MONSTER_HOME_STAGE_EXTRA).includes(9);
    if (!STAGE_MOB_TYPE_IDX[stage.no]?.length && !hasFixedEncounter) issues.push(`stage${stage.no}: てき編成（STAGE_MOB_TYPE_IDX）がない`);
    if (STAGE_BOSS_TYPE_IDX[stage.no] == null) issues.push(`stage${stage.no}: ボス設定（STAGE_BOSS_TYPE_IDX）がない`);
    if (!BGM_PATHS[`stage${stage.no}`] && !BGM_PATHS.stage1) issues.push(`stage${stage.no}: BGMがない`);
  }
  return issues;
}
const STAGE_DEFINITION_ISSUES = validateStageDefinitions();
if (STAGE_DEFINITION_ISSUES.length > 0) console.warn('[config] ステージ設定漏れ：', STAGE_DEFINITION_ISSUES);
window.validateStageDefinitions = validateStageDefinitions;

/** ステージ追加・調整時に、推奨Lvが前の通常ステージより下がっていないか検出する。 */
function validateStageDifficultyCurve(): string[] {
  const issues: string[] = [];
  const normalStages = STAGES.filter(stage => stage.no !== 10).sort((a, b) => a.no - b.no);
  let previousRecommended = 0;
  for (const stage of normalStages) {
    const info = getStageLevelInfo(stage.no);
    if (info.recommended < previousRecommended) {
      issues.push(`stage${stage.no}: 推奨Lv(${info.recommended})が前ステージ（${previousRecommended}）より低い`);
    }
    if (info.minLv > info.recommended || info.recommended > info.maxLv) {
      issues.push(`stage${stage.no}: Lv範囲（${info.minLv}-${info.maxLv}）と推奨Lv(${info.recommended})が不整合`);
    }
    previousRecommended = info.recommended;
  }
  return issues;
}
const STAGE_DIFFICULTY_ISSUES = validateStageDifficultyCurve();
if (STAGE_DIFFICULTY_ISSUES.length > 0) console.warn('[config] ステージ難易度曲線：', STAGE_DIFFICULTY_ISSUES);
window.validateStageDifficultyCurve = validateStageDifficultyCurve;

// 2026/08/28 追加: 以下はconst宣言のためwindowに自動で乗らず、
// 他ファイルからwindow.X経由で読んでいた箇所が常にundefinedを掴んでいたバグの一括修正。
// (scene/hemi/sun/player/keys/SFX等と同根の問題。詳細はメモリの capture-rpg.md 参照)
window.STAGES = STAGES;
window.ELEMENT_NAMES = ELEMENT_NAMES;
window.ELEMENT_AFFINITY = ELEMENT_AFFINITY;
window.EXPLOSION_SELF_DAMAGE_PCT = EXPLOSION_SELF_DAMAGE_PCT;
window.calcExplosionSelfDamage = calcExplosionSelfDamage;
window.explosionSelfDamageAmount = explosionSelfDamageAmount;
window.enemyExplosionSelfDamagePct = enemyExplosionSelfDamagePct;
window.ELEMENT_SKILLS = ELEMENT_SKILLS;
window.ALLY_SKILL_PROFILES = ALLY_SKILL_PROFILES;
window.SKILL_MP_MAX = SKILL_MP_MAX;
window.SKILL_MP_PER_LEVEL = SKILL_MP_PER_LEVEL;
window.calcMaxMp = calcMaxMp;
window.skillMpCostMultForLevel = skillMpCostMultForLevel;
window.skillMpCostForLevel = skillMpCostForLevel;
window.withSkillMpCostForLevel = withSkillMpCostForLevel;
window.BGM_PATHS = BGM_PATHS;
window.BOSS_BGM_BY_TYPE_IDX = BOSS_BGM_BY_TYPE_IDX;
window.BATTLE_BGM_BY_STAGE = BATTLE_BGM_BY_STAGE;
window.getBossBgmForBattle = getBossBgmForBattle;
window.BOSS_HP_MULT = BOSS_HP_MULT;
window.BOSS_HP_MULT_STAGE1 = BOSS_HP_MULT_STAGE1;
window.BOSS_HP_MULT_STAGE2 = BOSS_HP_MULT_STAGE2;
window.BOSS_HP_MULT_STAGE3 = BOSS_HP_MULT_STAGE3;
window.BOSS_ATK_MULT_STAGE1 = BOSS_ATK_MULT_STAGE1;
window.BOSS_PHASE2_CONFIGS = BOSS_PHASE2_CONFIGS;
// loop12: 定義だけ残っていた displaySuffix をボスゲージ名へ配線する
function bossPhase2DisplaySuffix(e: any): string {
  if (!e || !e.isPhase2) return '';
  const cfg = BOSS_PHASE2_CONFIGS[e.enemyTypeIdx as number];
  return cfg && cfg.displaySuffix ? cfg.displaySuffix : '';
}
window.bossPhase2DisplaySuffix = bossPhase2DisplaySuffix;

window.ENEMY_LIGHT_REVIVE_PCT = ENEMY_LIGHT_REVIVE_PCT;
window.KIN_KING_FORM_TYPE_IDX = KIN_KING_FORM_TYPE_IDX;
window.KIN_KING_FORM_HP_MULT = KIN_KING_FORM_HP_MULT;
window.CAPTURE_LEVEL_BASE_STAGE1 = CAPTURE_LEVEL_BASE_STAGE1;
window.CAPTURE_LEVEL_PER_STAGE = CAPTURE_LEVEL_PER_STAGE;
window.CAPTURE_LEVEL_BOSS_BONUS = CAPTURE_LEVEL_BOSS_BONUS;
window.DIAMOND_SHOP_UNLOCK_STAGE = DIAMOND_SHOP_UNLOCK_STAGE;
window.FUSION_SHOP_UNLOCK_STAGE = FUSION_SHOP_UNLOCK_STAGE;
window.FUSION_COST_COINS = FUSION_COST_COINS;
window.MAZE_BRAID_CHANCE = MAZE_BRAID_CHANCE;
window.STAGE_BOSS_TYPE_IDX = STAGE_BOSS_TYPE_IDX;
window.STAGE_MOB_TYPE_IDX = STAGE_MOB_TYPE_IDX;
window.LATE_STAGE_EXP_BONUS_FIRST_STAGE = LATE_STAGE_EXP_BONUS_FIRST_STAGE;
window.LATE_STAGE_EXP_BONUS_LAST_STAGE = LATE_STAGE_EXP_BONUS_LAST_STAGE;
window.LATE_STAGE_EXP_BONUS_PER_STAGE = LATE_STAGE_EXP_BONUS_PER_STAGE;
(window as any).lateStageExpMult = lateStageExpMult;
window.STORY_ITEMS = STORY_ITEMS;
window.STAGE_LEVEL_ALIAS = STAGE_LEVEL_ALIAS;
window.STAGE_RECOMMENDED_LV_DISPLAY = STAGE_RECOMMENDED_LV_DISPLAY;
window.EVENT_STAGE_NAMES = EVENT_STAGE_NAMES;
window.formatStageLabel = formatStageLabel;

// 2026/08/28 追加(2周目の洗い出しで発見): typeof window.X === 'number' のような比較を
// 「書き込み」と誤判定していたため1周目で見逃していた分。MAZE_COLS/MAZE_ROWS/CELLは特に、
// 常にフォールバック値(15×15, セル4)が使われてしまい、意図した9×9より大幅に広い・
// 複雑な迷路が生成され続けていたバグの直接原因だった。
window.MAZE_COLS = MAZE_COLS;
window.MAZE_ROWS = MAZE_ROWS;
window.CELL = CELL;
window.WALL_THICKNESS = WALL_THICKNESS;
window.WALL_HEIGHT = WALL_HEIGHT;
window.MAX_PARTY = MAX_PARTY;
window.ENCOUNTER_GRACE_MS = ENCOUNTER_GRACE_MS;
window.MAX_LEVEL = MAX_LEVEL;
window.MAX_CAPTURE_USES = MAX_CAPTURE_USES;
(window as any).FRIDGE_SHELF_CAP = FRIDGE_SHELF_CAP;
(window as any).FRIDGE_SHELF_COUNT = FRIDGE_SHELF_COUNT;
(window as any).FRIDGE_SHELF_DECAY_MULTS = FRIDGE_SHELF_DECAY_MULTS;
(window as any).WRAP_GREAT_RATE = WRAP_GREAT_RATE;
(window as any).WRAP_SUCCESS_RATE = WRAP_SUCCESS_RATE;
(window as any).WRAP_STAT_BONUS = WRAP_STAT_BONUS;
(window as any).WRAP_DECAY_MULT = WRAP_DECAY_MULT;
window.SKILL_UNLOCK_LEVEL = SKILL_UNLOCK_LEVEL;
window.ELEMENT_ATK_STAB = ELEMENT_ATK_STAB;
window.SKILL_ATTACK_POWER_BONUS = SKILL_ATTACK_POWER_BONUS;
(window as any).ALL_ATTACKS_AOE_NORMAL_MULT = ALL_ATTACKS_AOE_NORMAL_MULT;
(window as any).ALL_ATTACKS_AOE_SKILL_MULT = ALL_ATTACKS_AOE_SKILL_MULT;
(window as any).ALL_ATTACKS_AOE_DESC = ALL_ATTACKS_AOE_DESC;
(window as any).isAllAttacksAoeType = isAllAttacksAoeType;
window.DEFEND_DAMAGE_REDUCTION = DEFEND_DAMAGE_REDUCTION;
window.getDefenseStat = getDefenseStat;
window.HEAL_SPOT_TRIGGER_DIST = HEAL_SPOT_TRIGGER_DIST;
window.HEAL_SPOT_RESET_DIST = HEAL_SPOT_RESET_DIST;
window.WIPE_PENALTY_COIN_RATIO = WIPE_PENALTY_COIN_RATIO;
(window as any).COIN_REWARD_MULT = COIN_REWARD_MULT;
(window as any).scaleCoinReward = scaleCoinReward;
(window as any).ENEMY_HP_MULT = ENEMY_HP_MULT;
(window as any).ENEMY_ATK_MULT = ENEMY_ATK_MULT;
(window as any).ALL_OUT_DAMAGE_MULT = ALL_OUT_DAMAGE_MULT;
(window as any).COOP_ALL_OUT_BASE_MULT = COOP_ALL_OUT_BASE_MULT;
(window as any).BOSS_ULTIMATE_DMG_MULT = BOSS_ULTIMATE_DMG_MULT;
(window as any).bossUltimateDmgMultForStage = bossUltimateDmgMultForStage;
(window as any).LATE_BOSS_DEBUFF_IMMUNE_STAGE = LATE_BOSS_DEBUFF_IMMUNE_STAGE;
(window as any).isDebuffImmuneBoss = isDebuffImmuneBoss;
(window as any).HIDDEN_BOSS_ULTIMATE_DAMAGE = HIDDEN_BOSS_ULTIMATE_DAMAGE;
(window as any).isHiddenBossUltimate = isHiddenBossUltimate;
(window as any).bossUltimateChargeChanceForStage = bossUltimateChargeChanceForStage;
(window as any).BOSS_WATER_HEAL_PCT = BOSS_WATER_HEAL_PCT;
(window as any).scaleEnemyHp = scaleEnemyHp;
(window as any).ENEMY_STAGE_SCALE = ENEMY_STAGE_SCALE;
(window as any).getEnemyStageScale = getEnemyStageScale;
(window as any).CHOCO_BAR_HP_RATIO = CHOCO_BAR_HP_RATIO;
(window as any).getChocoBarStatsForStage = getChocoBarStatsForStage;
(window as any).mergeBuffMultState = mergeBuffMultState;
(window as any).mergeSharedBuffMultState = mergeSharedBuffMultState;
(window as any).rollDebuffHit = rollDebuffHit;
(window as any).rollUltimateDebuff = rollUltimateDebuff;
(window as any).rollUltimateBind = rollUltimateBind;
(window as any).ULTIMATE_DEBUFF_CHANCE = ULTIMATE_DEBUFF_CHANCE;
(window as any).ULTIMATE_BIND_CHANCE = ULTIMATE_BIND_CHANCE;
(window as any).CRIT_RATE_CAP = CRIT_RATE_CAP;
(window as any).calcCritRateTotal = calcCritRateTotal;
(window as any).calcFleeChance = calcFleeChance;
(window as any).fleeChancePct = fleeChancePct;
(window as any).calcBattleFleeChance = calcBattleFleeChance;
(window as any).getSkillProcEntries = getSkillProcEntries;
(window as any).formatSkillProcLabel = formatSkillProcLabel;
(window as any).getUltimateProcEntries = getUltimateProcEntries;
(window as any).formatUltimateProcLabel = formatUltimateProcLabel;
window.DIAMOND_NUTRITION_EQUIP_PRICE = DIAMOND_NUTRITION_EQUIP_PRICE;
window.DIAMOND_CATCH_INSURANCE_PRICE = DIAMOND_CATCH_INSURANCE_PRICE;
window.DIAMOND_EXP_BOOST_PRICE = DIAMOND_EXP_BOOST_PRICE;
window.DIAMOND_SWEET_SCENT_PRICE = DIAMOND_SWEET_SCENT_PRICE;
window.EXP_BOOST_MULT = EXP_BOOST_MULT;
window.EXP_BOOST_BATTLES = EXP_BOOST_BATTLES;
window.SWEET_SCENT_CATCH_MULT = SWEET_SCENT_CATCH_MULT;
window.BOSS_SCALE_MULT = BOSS_SCALE_MULT;
window.FIELD_BOSS_TARGET_HEIGHT = FIELD_BOSS_TARGET_HEIGHT;
window.FIELD_BOSS_MAX_SPAN = FIELD_BOSS_MAX_SPAN;
window.FIELD_GUARD_TARGET_HEIGHT = FIELD_GUARD_TARGET_HEIGHT;
window.FIELD_GUARD_MAX_SPAN = FIELD_GUARD_MAX_SPAN;
window.BOSS_CATCH_PENALTY = BOSS_CATCH_PENALTY;
window.DISCOUNT_STICKER_CHANCE = DISCOUNT_STICKER_CHANCE;
window.DISCOUNT_STICKER_EXP_MULT = DISCOUNT_STICKER_EXP_MULT;
window.HALF_PRICE_STICKER_CHANCE = HALF_PRICE_STICKER_CHANCE;
window.HALF_PRICE_STICKER_EXP_MULT = HALF_PRICE_STICKER_EXP_MULT;
window.SILLY_MIMIC_ONE_IN = SILLY_MIMIC_ONE_IN;
window.SILLY_MIMIC_ESCAPE_MS = SILLY_MIMIC_ESCAPE_MS;
window.SILLY_MIMIC_COIN_MULT = SILLY_MIMIC_COIN_MULT;
window.SILLY_MIMIC_HP_RATIO = SILLY_MIMIC_HP_RATIO;
window.SILLY_MIMIC_ATK_RATIO = SILLY_MIMIC_ATK_RATIO;
