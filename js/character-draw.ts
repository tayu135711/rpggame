/* =========================================================
   character-draw.ts — 「はじめての仲間」お絵かきイベント
   (2026/09/25 追加、同日 フェーズ2で本実装に差し替え)
   依存: config.ts(ELEMENT_COLORS/ELEMENT_NAMES/calcRecruitStats/SKILL_MP_MAX),
         party.ts(recruitDrawnAllyPermanently), story.ts(showDialogue),
         save.ts(deserializeMonsterのisDrawnAlly分岐)

   注意(2026/09/26): buildDrawnAllyModel()はここでは輪郭線(アウトライン)を一切
   付けていない。輪郭は battle-scene.ts の placeBattleModels() が、味方の
   typeRef.build()結果全員に enhanceCharacterModel() を一律で後付けする(接地影・
   質感統一もこの時にまとめて付く)ため、ここで addOutline() 等を個別に呼ぶと
   二重に輪郭が乗ってz-fightingの原因になる。フィールド追従・アイコン表示では
   enhanceCharacterModel()は呼ばれない(他の全モンスターと同じ挙動)ため、
   輪郭が付くのはバトル中の表示だけで正常。
   読み込み順: party.ts の後、island-scene.ts より前 (index.html 参照)

   ストーリー序盤、港でタケオに誘われて開く、プレイヤー自身の「はじめての仲間」を
   お絵かきで作るイベント用モジュール。呼び出し元は island-scene.ts。

   フェーズ2: キャンバスの実際の描画内容(色の分布・塗った範囲の形・線を引いた回数)を
   getImageData()で解析し、ステータス・属性・3Dモデルの見た目(体色・アクセント色・
   縦横比・大きさ・トゲの数)に反映する。解析結果(DrawnAllyVisual)はtypeRefと
   セーブデータの両方に保存し、リロード後も同じ見た目で再構成できるようにしている
   (save.tsのserializeMonster/deserializeMonster参照)。
========================================================= */

/** 解析結果から導いた、描いた仲間の見た目パラメータ。セーブデータにも保存する。 */
interface DrawnAllyVisual {
  primaryElement: ElementKey;       // 一番多く使われた色に対応する属性
  secondaryElement: ElementKey | null; // 2番目に多い色(一定量以上使われていれば)
  primaryColor: number;             // 体の色
  secondaryColor: number;           // ほっぺ・トゲのアクセント色
  aspect: number;                   // 描いた範囲の横/縦比(0.55〜1.8。大きいほど横長)
  coverage: number;                 // 描き込みの多さ(0.15〜1)
  spikeCount: number;               // ストローク(線を引いた回数)に応じたトゲの数(0〜6)
  // 2026/09/28 追加: 描いた絵そのものを3Dの仲間として表示するための素材。
  // imageDataUrlが無い(=旧セーブ)場合は、従来通りこの上のパラメータからブロブを組み立てる。
  imageDataUrl?: string; // 描いた範囲を切り抜いたPNG(透過)。3D化・アイコンの元データ
  iconUrl?: string;      // 一覧・カットイン用に、その絵を正方形に収めた完成済みアイコンPNG
}

interface AllyDrawState {
  drawing: boolean;
  lastX: number;
  lastY: number;
  drawnLength: number; // 描いた線の総距離(「まだ何も描けてない」判定用の軽い指標)
  strokeCount: number; // pointerdownの回数(=何回ペンを置いたか)
  selectedElement: ElementKey; // 現在選んでいるペンの色
  selectedBrush: AllyDrawBrushId;
}

type AllyDrawBrushId = 'marker' | 'pencil' | 'crayon' | 'spray' | 'stamp';
const ALLY_DRAW_BRUSH_NAMES: Record<AllyDrawBrushId, string> = {
  marker: 'マーカー', pencil: 'えんぴつ', crayon: 'クレヨン', spray: 'スプレー', stamp: 'スタンプ',
};
const ALLY_DRAW_BRUSHES: Record<AllyDrawBrushId, { width: number; alpha: number }> = {
  marker: { width: 9, alpha: 1 }, pencil: { width: 4, alpha: 0.78 }, crayon: { width: 17, alpha: 0.72 },
  spray: { width: 5, alpha: 0.55 }, stamp: { width: 18, alpha: 0.9 },
};

const ALLY_DRAW_MIN_LENGTH = 120;        // これ未満だと「まだ何も描けてない」扱いにする
const ALLY_DRAW_SAMPLE_STRIDE = 3;       // ピクセル解析の間引き幅(軽量化のため)
const ALLY_DRAW_COVERAGE_TARGET = 0.10;  // このくらいの塗り率で評価が最大になる基準値
const ALLY_DRAW_SECONDARY_MIN_SHARE = 0.18; // 2番目の色を「使った」と認める最低シェア

/**
 * 2026/09/25 追加: 島の「おえかき小屋」(島メニュー内)で追加の仲間を描けるようになる、
 * ストーリー進行の節目。最初の1体はタケオとの専用イベントで無料入手し、それとは別に、
 * ここに定義した各ステージをクリアするたびに、追加でもう1体描けるようになる。
 * 合計の上限は「最初の1体 + ここでの追加数(現状2つ)」。storyFlags自体は
 * Record<string, boolean>なので、個数カウンタではなく専用のbooleanフラグを
 * チャージごとに1つずつ用意する形にしている。
 */
interface AllyDrawExtraCharge {
  requiredStageNo: number;    // このステージ番号をクリアすると解放される
  usedFlag: string;           // storyFlagsのキー名(使用済みならtrue)
  pendingRevealFlag: string;  // storyFlagsのキー名(解放演出をまだ見せていなければtrue。2026/09/27 追加)
}
const ALLY_DRAW_EXTRA_CHARGES: AllyDrawExtraCharge[] = [
  { requiredStageNo: 5, usedFlag: 'drawnAllyExtra1Used', pendingRevealFlag: 'drawnAllyExtra1PendingReveal' },
  { requiredStageNo: 9, usedFlag: 'drawnAllyExtra2Used', pendingRevealFlag: 'drawnAllyExtra2PendingReveal' },
];
// battle-commands.tsのunlockNextStageAndSave()から、解放演出のタイミング判定に使う
// (どうぐや/ダイヤショップ/食材合成屋の解放通知と同じ場所・同じ書き方に揃えてある)。
window.ALLY_DRAW_EXTRA_CHARGES = ALLY_DRAW_EXTRA_CHARGES;

/**
 * ステータスの強さの目安を「これまでにクリアしたステージ数」から連続的に決めるための
 * 参照点。(stageNo, そのあたりの野生モンスターのcaptureBaseHp相場)のペアを、
 * models-enemy-types.tsの実際の値から目視で拾って並べてある:
 *   ステージ1: 32〜42(平均40くらい) / ステージ6: 92〜108(平均100くらい) /
 *   ステージ9: 215〜225(平均220くらい、いずれもミニボス級) / ステージ13(終盤): 実測最大540
 * これにより「おえかき小屋を早く使うか、後回しにして強くしてから使うか」を
 * プレイヤーが選べる(後回しにするほど、その時点の相場に応じて強くなる)。
 */
const ALLY_DRAW_STAGE_BASEHP_POINTS: [number, number][] = [
  [0, 40], [5, 100], [9, 220], [13, 480],
];

function getHighestClearedStageNo(): number {
  const stages: StageDef[] = (typeof STAGES !== 'undefined' && STAGES) ? STAGES : [];
  let highestUnlocked = 1;
  for (const s of stages) { if (s.unlocked && s.no > highestUnlocked) highestUnlocked = s.no; }
  return Math.max(0, highestUnlocked - 1); // ステージNが解放済み = ステージN-1をクリア済み
}

/** クリア済みステージ数から、その時点の相場のcaptureBaseHpを線形補間で求める */
function interpolateAllyDrawBaseHp(clearedStageNo: number): number {
  const pts = ALLY_DRAW_STAGE_BASEHP_POINTS;
  const first = pts[0]!;
  if (clearedStageNo <= first[0]) return first[1];
  for (let i = 0; i < pts.length - 1; i++) {
    const cur = pts[i]!, next = pts[i + 1]!;
    if (clearedStageNo <= next[0]) {
      const t = (clearedStageNo - cur[0]) / (next[0] - cur[0]);
      return Math.round(cur[1] + (next[1] - cur[1]) * t);
    }
  }
  return pts[pts.length - 1]![1];
}

/** 島の「おえかき小屋」が今使えるか(使えるなら該当チャージを、ロック中なら次の解放条件を返す) */
function getAllyDrawHutStatus(): { available: AllyDrawExtraCharge | null; nextLocked: AllyDrawExtraCharge | null } {
  const cleared = getHighestClearedStageNo();
  for (const charge of ALLY_DRAW_EXTRA_CHARGES) {
    const used = typeof storyFlags !== 'undefined' && !!storyFlags[charge.usedFlag];
    if (used) continue;
    if (cleared >= charge.requiredStageNo) return { available: charge, nextLocked: null };
    return { available: null, nextLocked: charge };
  }
  return { available: null, nextLocked: null }; // 全チャージ使用済み
}

const allyDrawState: AllyDrawState = {
  drawing: false, lastX: 0, lastY: 0, drawnLength: 0, strokeCount: 0, selectedElement: 'fire', selectedBrush: 'marker',
};
const allyDrawUndoStack: Array<{ image: ImageData; drawnLength: number; strokeCount: number }> = [];

/** イベント完了時に呼ぶコールバック。startCharacterDrawEvent()で毎回差し替える */
let allyDrawOnComplete: (() => void) | null = null;

/**
 * 2026/09/28 追加: 仲間をパーティへ加入させる「直前」に呼ぶコールバック。
 * recruitDrawnAllyPermanently()は内部でsaveGame()するため、使用済みフラグを
 * 完了コールバック(誕生演出2秒+タケオの会話の後)で立てていると、その間にリロード/
 * タブを閉じた場合に「仲間は加入済み・フラグは未使用」のセーブが残り、おえかき小屋で
 * もう1体描けてしまう。加入と同じセーブにフラグを乗せるために使う。
 */
let allyDrawOnRecruit: (() => void) | null = null;
/** 属性ごとの必殺技の仮名 */
const ALLY_DRAW_SKILL_NAMES: Record<ElementKey, string> = {
  fire:   'ラクガキファイア',
  water:  'ラクガキアクア',
  nature: 'ラクガキグロウ',
  dark:   'ラクガキシャドウ',
  light:  'ラクガキビーム',
};

/** 描いた形・塗り方から、同じ属性でも違う戦い方になる特技を組み立てる。 */
function buildDrawnAllySkill(
  primary: ElementKey,
  secondary: ElementKey | null,
  primaryShare: number,
  coverage: number,
  aspect: number,
  strokeCount: number,
): SkillDef {
  const effectElement = secondary || primary;
  if (secondary && coverage >= 0.55) {
    return {
      role: 'buff', name: 'カラフル・エール', atkBuffMult: 1.18, critBuffPct: 0.1,
      buffTurns: 2, target: 'all', mpCost: 10, effectElement,
      motion: 'buff', desc: 'いろんな色の力で、味方全員を2ターン応援する',
    };
  }
  if (aspect >= 1.3) {
    return {
      role: 'attack', name: 'ひろがるラクガキ', dmgMult: 1.05, aoe: true,
      mpCost: 10, effectElement, motion: 'smash', desc: '横に広い絵から、敵全体へ広がる攻撃',
    };
  }
  if (aspect <= 0.72 || primaryShare >= 0.7) {
    return {
      role: 'attack', name: 'するどいラクガキ', dmgMult: 1.35, critChance: 0.2,
      mpCost: 10, effectElement, motion: 'slash', desc: '細く鋭い絵で、敵1体に会心を狙う一撃',
    };
  }
  if (strokeCount >= 4) {
    return {
      role: 'attack', name: 'からみつきラクガキ', dmgMult: 1.05, bindTarget: true,
      mpCost: 9, effectElement, motion: 'jump', desc: 'たくさんの線で、敵1体の動きを止める',
    };
  }
  return {
    role: 'attack', name: ALLY_DRAW_SKILL_NAMES[primary] || 'らくがきアタック', dmgMult: 1.25,
    mpCost: 8, effectElement: primary, motion: 'smash', desc: '自分で描いた、じぶんだけの必殺技',
  };
}

// =========================================================
// 2026/12/09 追加: お絵かきAI一本化。「AIにおまかせ」(AIデザイン生成)を廃止し、
// 通常の「できた！」の中でAIが絵を評価して、能力の配分と技の型を寄せる。
// 強さの合計予算(coverage→effectiveBaseHp→calcRecruitStats)は従来どおり
// ルール計算のままで、AIは配分と方向性だけを決める。
// =========================================================

type DrawnAllyStatFocus = 'attack' | 'defense' | 'speed' | 'hp' | 'balanced';
type DrawnAllySkillEffect = 'attack' | 'heal' | 'buff' | 'debuff' | 'guard';

/** AIが返した能力の寄せ先を検証する(知らない値は null = AI無し扱い) */
function normalizeDrawnAllyStatFocus(raw: unknown): DrawnAllyStatFocus | null {
  return (raw === 'attack' || raw === 'defense' || raw === 'speed' || raw === 'hp' || raw === 'balanced') ? raw : null;
}

/** AIが返した技の方向性を検証する(知らない値は null = AI無し扱い) */
function normalizeDrawnAllySkillEffect(raw: unknown): DrawnAllySkillEffect | null {
  return (raw === 'attack' || raw === 'heal' || raw === 'buff' || raw === 'debuff' || raw === 'guard') ? raw : null;
}

/**
 * 属性の決定。色判定を主とし、AI属性が「実際に使った色」(主・副のどちらか)と
 * 一致するときだけ主属性に採用する。使っていない色の属性は採用しない
 * (赤で描いたのに水属性になる、を防ぐ)。副属性は主属性と異なる使用色。
 */
function pickDrawnAllyElement(
  dom: { primary: ElementKey; secondary: ElementKey | null },
  aiElement: ElementKey | null,
): { primary: ElementKey; secondary: ElementKey | null } {
  const primary = (aiElement && (aiElement === dom.primary || aiElement === dom.secondary)) ? aiElement : dom.primary;
  const secondary = (dom.secondary && dom.secondary !== primary)
    ? dom.secondary
    : (dom.primary !== primary ? dom.primary : null);
  return { primary, secondary };
}

/**
 * 基礎ステータスへAI評価の寄せを適用する。合計の強さはほぼ変えず配分だけ寄せる
 * (攻撃×HPの積で見て±7%以内)。speed は spd=14 を付け、battle-scene.ts の
 * getSpeed がお絵かき味方の spd を標準10への上乗せとして読む(+4)。
 */
function applyDrawnAllyStatFocus(
  base: { atk: number; maxHp: number },
  focus: DrawnAllyStatFocus | null,
): { atk: number; maxHp: number; spd?: number } {
  const round = (v: number) => Math.max(1, Math.round(v));
  // 2026/12/09 修正: 寄せの倍率は逆数の組にして、強さの合計(攻撃×HP)が丸め誤差を
  // 除いて変わらないようにした。すばやさ寄せだけは速さの対価として合計を4%下げる。
  switch (focus) {
    case 'attack':  return { atk: round(base.atk * 1.12), maxHp: round(base.maxHp / 1.12) };
    case 'hp':      return { atk: round(base.atk / 1.12), maxHp: round(base.maxHp * 1.12) };
    case 'speed':   return { atk: round(base.atk * 1.02), maxHp: round(base.maxHp * (0.96 / 1.02)), spd: 14 };
    case 'defense': return { atk: round(base.atk / 1.10), maxHp: round(base.maxHp * 1.10) };
    default:        return { atk: base.atk, maxHp: base.maxHp };
  }
}

/** 誕生リビールの「伸びた能力」表示文(balanced・AI無しは出さない) */
const DRAWN_ALLY_STAT_FOCUS_LABELS: Record<DrawnAllyStatFocus, string> = {
  attack: 'こうげきが伸びた！',
  hp: 'HPが伸びた！',
  speed: 'すばやさが伸びた！',
  defense: 'まもりが伸びた！',
  balanced: '',
};

/**
 * AIの技の方向性(skillEffect)で技の型を選ぶ。AIが無い場合は従来の形ベース判定
 * (buildDrawnAllySkill)のまま。数値は既存スキルの相場に合わせる
 * (全体回復 healPct 0.30〜0.32、全体防御 defBuffMult 0.65〜0.78、
 *  攻撃低下 atkDebuffMult 0.6〜0.85。config.ts の基本とくぎ・キャラ別とくぎ参照)。
 */
function buildDrawnAllySkillByEffect(
  effect: DrawnAllySkillEffect | null,
  primary: ElementKey,
  secondary: ElementKey | null,
  primaryShare: number,
  coverage: number,
  aspect: number,
  strokeCount: number,
): SkillDef {
  const effectElement = secondary || primary;
  switch (effect) {
    case 'heal':
      return {
        role: 'heal', name: 'ラクガキヒール', healPct: 0.30, target: 'all',
        mpCost: 10, effectElement, motion: 'heal', desc: '描いた絵の力で、味方全員のHPを回復する',
      };
    case 'buff':
      return {
        role: 'buff', name: 'カラフル・エール', atkBuffMult: 1.18, critBuffPct: 0.1,
        buffTurns: 2, target: 'all', mpCost: 10, effectElement,
        motion: 'buff', desc: 'いろんな色の力で、味方全員を2ターン応援する',
      };
    case 'debuff':
      if (strokeCount >= 4) {
        return {
          role: 'debuff', name: 'からみつきラクガキ', bindTarget: true, hitRate: 1,
          target: 'single', mpCost: 9, effectElement, motion: 'debuff',
          desc: 'たくさんの線で、敵1体の動きを止める',
        };
      }
      return {
        role: 'debuff', name: 'にじみラクガキ', atkDebuffMult: 0.75, debuffTurns: 2, hitRate: 0.9,
        target: 'single', mpCost: 9, effectElement, motion: 'debuff',
        desc: 'にじんだ絵の力で、敵1体のこうげき力を2ターン下げる',
      };
    case 'guard':
      return {
        role: 'buff', name: 'ラクガキガード', defBuffMult: 0.75, buffTurns: 2, target: 'all',
        mpCost: 10, effectElement, motion: 'buff', desc: '描いた絵の力で、味方全員が受けるダメージを2ターンへらす',
      };
    case 'attack': {
      // 従来の形ベース攻撃型(応援分岐は使わない)
      if (aspect >= 1.3) {
        return {
          role: 'attack', name: 'ひろがるラクガキ', dmgMult: 1.05, aoe: true,
          mpCost: 10, effectElement, motion: 'smash', desc: '横に広い絵から、敵全体へ広がる攻撃',
        };
      }
      if (aspect <= 0.72 || primaryShare >= 0.7) {
        return {
          role: 'attack', name: 'するどいラクガキ', dmgMult: 1.35, critChance: 0.2,
          mpCost: 10, effectElement, motion: 'slash', desc: '細く鋭い絵で、敵1体に会心を狙う一撃',
        };
      }
      if (strokeCount >= 4) {
        return {
          role: 'attack', name: 'からみつきラクガキ', dmgMult: 1.05, bindTarget: true,
          mpCost: 9, effectElement, motion: 'jump', desc: 'たくさんの線で、敵1体の動きを止める',
        };
      }
      return {
        role: 'attack', name: ALLY_DRAW_SKILL_NAMES[primary] || 'らくがきアタック', dmgMult: 1.25,
        mpCost: 8, effectElement: primary, motion: 'smash', desc: '自分で描いた、じぶんだけの必殺技',
      };
    }
    default:
      return buildDrawnAllySkill(primary, secondary, primaryShare, coverage, aspect, strokeCount);
  }
}

/** AIが使えないときの評価文。解析結果から作る(誕生リビールの表示が欠けないように) */
/**
 * 白紙判定(2026/12/09 追加): インクが検出されず、ペンを置いた形跡も無いときだけ白紙とする。
 * 小さな点だけ描いた場合は strokeCount が残るので白紙扱いしない。
 */
function isDrawnCanvasBlank(totalInk: number, strokeCount: number): boolean {
  return totalInk <= 0 && strokeCount <= 0;
}

function buildDrawnAllyFallbackEvaluation(coverage: number, aspect: number, strokeCount: number): string {
  if (coverage >= 0.8) return 'しっかり描き込まれた絵だね';
  if (aspect >= 1.3) return 'のびのび横に広がる絵だね';
  if (aspect <= 0.72) return 'するどく立った絵だね';
  if (strokeCount >= 5) return '線がいっぱいの元気な絵だね';
  if (coverage <= 0.3) return 'シンプルで分かりやすい絵だね';
  return 'じぶんらしい絵だね';
}

/** 名前を空欄で確定した場合のデフォルト名(判定された主属性ごと) */
const ALLY_DRAW_DEFAULT_NAMES: Record<ElementKey, string> = {
  fire:   'めらめらくん',
  water:  'ぷにあくあ',
  nature: 'はっぱもん',
  dark:   'やみやみず',
  light:  'ぴかっと',
};

function hexStrToNum(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

/**
 * 名前の入力値から、表示を壊しうるHTML特殊文字だけを取り除く。(2026/09/25 追加)
 * fighter.nameは他ファイル(island-dex.ts等)の各所でエスケープ無しにinnerHTMLへ
 * そのまま差し込まれている(既存コードの前提: 種族名は固定文字列なので今まで問題に
 * ならなかった)。このイベントで初めて、プレイヤーが自由入力した文字列がfighter.name
 * になるため、ここで先に無害化しておく。
 */
function sanitizeAllyName(raw: string): string {
  // 2026/09/26 修正: 元は正規表現(/[<>&"']/g)で除去していたが、文字クラス内に
  // ダブルクォートを含む書き方は、素朴な字句解析(test/actual_logic_loader.js。
  // 文字列/コメントは判定するが正規表現リテラルは判定しない)を混乱させ、
  // 「文字列の開始」と誤認されて関数抽出に失敗する原因になっていた。
  // 同じ結果を、クォート文字を跨がないsplit/joinの繰り返しで実現する。
  const unsafeChars = ['<', '>', '&', '"', "'"];
  let result = raw;
  for (const ch of unsafeChars) result = result.split(ch).join('');
  return result;
}

/** 16進数カラーを指定量だけ明るく(正)/暗く(負)する。amtは-1〜1程度を想定 */
function shadeColorHex(hex: number, amt: number): number {
  const r = Math.max(0, Math.min(255, ((hex >> 16) & 255) + Math.round(255 * amt)));
  const g = Math.max(0, Math.min(255, ((hex >> 8) & 255) + Math.round(255 * amt)));
  const b = Math.max(0, Math.min(255, (hex & 255) + Math.round(255 * amt)));
  return (r << 16) | (g << 8) | b;
}

/** キャンバスに描かれたピクセルを間引いてサンプリングし、色ごとの塗り数と描画範囲を集計する */
function analyzeAllyCanvas(canvas: HTMLCanvasElement): {
  totalInk: number; counts: Record<ElementKey, number>;
  minX: number; maxX: number; minY: number; maxY: number; sampleArea: number;
} {
  const counts: Record<ElementKey, number> = { fire: 0, water: 0, nature: 0, dark: 0, light: 0 };
  const empty = { totalInk: 0, counts, minX: 0, maxX: 0, minY: 0, maxY: 0, sampleArea: 1 };
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof ELEMENT_COLORS === 'undefined') return empty;

  const elements: ElementKey[] = ['fire', 'water', 'nature', 'dark', 'light'];
  const palette = elements.map((el) => {
    const n = hexStrToNum(ELEMENT_COLORS[el]);
    return { el, r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  });

  const { width, height } = canvas;
  const img = ctx.getImageData(0, 0, width, height).data;
  let totalInk = 0;
  let minX = width, maxX = 0, minY = height, maxY = 0;
  let sampled = 0;

  for (let y = 0; y < height; y += ALLY_DRAW_SAMPLE_STRIDE) {
    for (let x = 0; x < width; x += ALLY_DRAW_SAMPLE_STRIDE) {
      sampled++;
      const i = (y * width + x) * 4;
      const a = img[i + 3] ?? 0;
      if (a < 40) continue; // 透明=未着色部分はスキップ
      totalInk++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      const r = img[i] ?? 0, g = img[i + 1] ?? 0, b = img[i + 2] ?? 0;
      let best = palette[0]!;
      let bestDist = Infinity;
      for (const p of palette) {
        const dr = r - p.r, dg = g - p.g, db = b - p.b;
        const dist = dr * dr + dg * dg + db * db;
        if (dist < bestDist) { bestDist = dist; best = p; }
      }
      counts[best.el] += 1;
    }
  }
  return { totalInk, counts, minX, maxX, minY, maxY, sampleArea: Math.max(1, sampled) };
}

/** 色ごとの集計から、主属性・副属性(あれば)とそれぞれのシェアを決める */
function pickDominantElements(counts: Record<ElementKey, number>, total: number): {
  primary: ElementKey; secondary: ElementKey | null; primaryShare: number;
} {
  const order: ElementKey[] = ['fire', 'water', 'nature', 'dark', 'light'];
  const entries = order.map((el) => ({ el, n: counts[el] })).sort((a, b) => b.n - a.n);
  const first = entries[0]!;
  const second = entries[1];
  const primaryShare = total > 0 ? first.n / total : 0;
  const secondaryShare = (second && total > 0) ? second.n / total : 0;
  return {
    primary: first.n > 0 ? first.el : 'fire',
    secondary: (second && secondaryShare >= ALLY_DRAW_SECONDARY_MIN_SHARE) ? second.el : null,
    primaryShare,
  };
}

/* ---------------------------------------------------------
   描いた絵をそのまま3Dの仲間にする (2026/09/28 追加)
   drawing-battle(ラクガキ王国)の「絵 → ぷっくり立体」方式を移植したもの。
   それまでは描いた絵の「色の分布・縦横比」だけを読み取って、属性ごとの決まった
   形(しずく/炎/葉っぱ…)を作っていたため、何を描いても同じような見た目になっていた。
   今回からは描いた絵そのものを切り抜いてテクスチャにし、風船のようにふくらませた
   板ポリゴンに貼る。流れ:
     1. 描いた範囲で切り抜く(cropDrawnAllyCanvas)
     2. 閉じた線の内側を紙色で埋める(drawnAllyFillHoles)…中が透けないように
     3. 暗い縁取りをつける(drawnAllyMakeSticker)…暗い背景でも輪郭が読める
     4. 輪郭からの距離でふくらみ(高さ)を決めた格子メッシュを作る(drawnAllyBuildPuffData)
   絵(PNG dataURL)と正方形アイコン(PNG dataURL)はセーブデータに保存し、リロード後も
   描いた絵のまま復元する。絵を持たない旧セーブの仲間は従来の見た目(ブロブ)のまま。
--------------------------------------------------------- */

/** 閉じた線の内側を埋める紙色。キャンバスの紙色(#fffaf0)そのままだと3Dで白飛びして
 *  まぶしいため、少し落ち着いた色にしてある(強すぎ/弱すぎなら実機を見てここで調整)。 */
const DRAWN_ALLY_PAPER_RGB: [number, number, number] = [232, 221, 196];
const DRAWN_ALLY_INK_COLOR = '#2b2540';   // 縁取りの色(戦闘のキャラ輪郭 0x272447 に合わせた濃紺)
const DRAWN_ALLY_OUTLINE_PX = 3;          // 縁取りの太さ(px、保存する絵の解像度での値)
const DRAWN_ALLY_IMG_MAX = 192;           // 保存する絵の長辺(px)。セーブ容量を抑えるための上限
const DRAWN_ALLY_ICON_SIZE = 128;         // 一覧用アイコンの一辺(px)。既存の3Dアイコン(128px)と同じ
const DRAWN_ALLY_BODY_SIZE = 1.15;        // 3D空間での絵の長辺(他のモンスターの体高が概ね1前後)
const DRAWN_ALLY_PUFF = 0.95;             // ふくらみの強さ

interface DrawnAllySticker { cv: HTMLCanvasElement; pad: number; w: number; h: number; }

interface DrawnAllyPuffData {
  cw: number; ch: number;   // テクスチャ(縁取り余白込み)のサイズ(px)
  nvG: number;              // 片面の頂点数(表と裏で同じ数)
  px: Float32Array; py: Float32Array; hgt: Float32Array; // 格子頂点のテクスチャ座標(px)とふくらみ(px)
  idx: Uint16Array;         // 表面の三角形 + 裏面の三角形
}

interface DrawnAllyArt {
  tex: HTMLCanvasElement;   // 貼り付けるテクスチャ(穴埋め+縁取り済み)
  w: number; h: number;     // 絵そのもののサイズ(縁取りの余白を除く、px)
  pad: number;              // 縁取りの余白(px)
  puff: DrawnAllyPuffData;
}

/** dataURL → 準備済みの絵。同じ絵から何度もモデルを作る(戦闘のたび・アイコン等)ための使い回し */
const drawnAllyArtCache = new Map<string, DrawnAllyArt>();
/** 読み込み中の絵 → 読み込み完了時に呼ぶコールバック */
const drawnAllyArtWaiting = new Map<string, Array<(art: DrawnAllyArt) => void>>();

/** セーブデータ(localStorage)から読んだ文字列を<img>に渡す前の安全確認。PNGのdataURLだけ通す */
function isSafeDrawnAllyDataUrl(s: unknown): s is string {
  return typeof s === 'string' && s.length < 400000 && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(s);
}

/** 箱型のぼかし(膨張/収縮)。線のすきまをふさぐ/ふくらませた分を元に戻すのに使う */
function drawnAllyBoxDilate(m: Uint8Array, w: number, h: number, R: number, outside: number): Uint8Array {
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  const pre = new Int32Array(Math.max(w, h) + 1);
  for (let y = 0; y < h; y++) {
    pre[0] = 0;
    for (let x = 0; x < w; x++) pre[x + 1] = pre[x]! + m[y * w + x]!;
    for (let x = 0; x < w; x++) {
      const lo = x - R, hi = x + R;
      if (outside && (lo < 0 || hi >= w)) { tmp[y * w + x] = 1; continue; }
      const a = Math.max(lo, 0), b = Math.min(hi, w - 1);
      tmp[y * w + x] = (pre[b + 1]! - pre[a]!) > 0 ? 1 : 0;
    }
  }
  for (let x = 0; x < w; x++) {
    pre[0] = 0;
    for (let y = 0; y < h; y++) pre[y + 1] = pre[y]! + tmp[y * w + x]!;
    for (let y = 0; y < h; y++) {
      const lo = y - R, hi = y + R;
      if (outside && (lo < 0 || hi >= h)) { out[y * w + x] = 1; continue; }
      const a = Math.max(lo, 0), b = Math.min(hi, h - 1);
      out[y * w + x] = (pre[b + 1]! - pre[a]!) > 0 ? 1 : 0;
    }
  }
  return out;
}

/**
 * 線画の「閉じた輪の内側」を紙色で埋める。線だけの絵だと、立体にした時に中が透けて
 * 向こう側の背景が見えてしまうため。小さなすきま(3px)は線がつながっているものとして扱い、
 * 外側から届かない領域だけを内側とみなす(=途中で切れている線の絵は埋まらず、線のまま残る)。
 */
function drawnAllyFillHoles(src: HTMLCanvasElement): HTMLCanvasElement {
  const w = src.width, h = src.height;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (!g) return src;
  g.drawImage(src, 0, 0);
  let id: ImageData;
  try { id = g.getImageData(0, 0, w, h); } catch { return c; }
  const d = id.data, n = w * h, R = 3;
  const m0 = new Uint8Array(n);
  for (let i = 0; i < n; i++) m0[i] = (d[i * 4 + 3] ?? 0) >= 100 ? 1 : 0;
  const m1 = drawnAllyBoxDilate(m0, w, h, R, 0);            // すきまをふさぐ
  const reach = new Uint8Array(n), stk = new Int32Array(n);
  let sp = 0;
  const push = (i: number): void => { if (!reach[i] && !m1[i]) { reach[i] = 1; stk[sp++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (sp > 0) {
    const i = stk[--sp]!, x = i % w, y = (i / w) | 0;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w);
    if (y < h - 1) push(i + w);
  }
  const notInside = new Uint8Array(n);
  for (let i = 0; i < n; i++) notInside[i] = reach[i] ? 1 : 0;   // 外からたどりつけた=外側
  const shrunk = drawnAllyBoxDilate(notInside, w, h, R, 1);       // ふくらませた分を元に戻す
  const [pr, pg, pb] = DRAWN_ALLY_PAPER_RGB;
  for (let i = 0; i < n; i++) {
    if (shrunk[i]) continue;
    const a = d[i * 4 + 3] ?? 0;
    if (a >= 255) continue;
    const t = a / 255, j = i * 4;
    d[j]     = (d[j] ?? 0)     * t + pr * (1 - t);
    d[j + 1] = (d[j + 1] ?? 0) * t + pg * (1 - t);
    d[j + 2] = (d[j + 2] ?? 0) * t + pb * (1 - t);
    d[j + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  return c;
}

/** 絵のまわりに縁取り(ステッカー風)をつける。縁取りの分だけ四方に余白(pad)が増える */
function drawnAllyMakeSticker(src: HTMLCanvasElement, radius: number, color: string): DrawnAllySticker {
  const w = src.width, h = src.height, pad = radius + 2;
  const out = document.createElement('canvas');
  out.width = w + pad * 2; out.height = h + pad * 2;
  const oc = out.getContext('2d');
  const sil = document.createElement('canvas');
  sil.width = w; sil.height = h;
  const sc = sil.getContext('2d');
  if (!oc || !sc) return { cv: src, pad: 0, w, h };
  sc.drawImage(src, 0, 0);
  sc.globalCompositeOperation = 'source-in';   // 絵の形だけを縁取りの色で塗りつぶしたシルエット
  sc.fillStyle = color;
  sc.fillRect(0, 0, w, h);
  for (let i = 0; i < 16; i++) {                // シルエットを16方向にずらして重ねる=縁取り
    const a = (i / 16) * Math.PI * 2;
    oc.drawImage(sil, pad + Math.cos(a) * radius, pad + Math.sin(a) * radius);
  }
  oc.drawImage(src, pad, pad);
  return { cv: out, pad, w, h };
}

/** 輪郭(透明部分)までの距離(px)。内側ほど大きい=ふくらみの高さの元になる */
function drawnAllyDistField(mask: Uint8Array, w: number, h: number): Float32Array {
  const INF = 1e9, d = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = mask[i] ? INF : 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!d[i]) continue;
      let v = d[i]!;
      if (x > 0) v = Math.min(v, d[i - 1]! + 3);
      if (y > 0) {
        v = Math.min(v, d[i - w]! + 3);
        if (x > 0) v = Math.min(v, d[i - w - 1]! + 4);
        if (x < w - 1) v = Math.min(v, d[i - w + 1]! + 4);
      }
      d[i] = v;
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (!d[i]) continue;
      let v = d[i]!;
      if (x < w - 1) v = Math.min(v, d[i + 1]! + 3);
      if (y < h - 1) {
        v = Math.min(v, d[i + w]! + 3);
        if (x < w - 1) v = Math.min(v, d[i + w + 1]! + 4);
        if (x > 0) v = Math.min(v, d[i + w - 1]! + 4);
      }
      d[i] = v;
    }
  }
  for (let i = 0; i < w * h; i++) d[i] = d[i]! >= INF / 2 ? 0 : d[i]! / 3;
  return d;
}

/** 距離場をなめらかにする(ふくらみのカクつきを抑える)。箱型ぼかし */
function drawnAllyBlurField(f: Float32Array, w: number, h: number, r: number): void {
  const tmp = new Float32Array(w * h), pre = new Float32Array(Math.max(w, h) + 1);
  for (let y = 0; y < h; y++) {
    pre[0] = 0;
    for (let x = 0; x < w; x++) pre[x + 1] = pre[x]! + f[y * w + x]!;
    for (let x = 0; x < w; x++) {
      const a = Math.max(0, x - r), b = Math.min(w - 1, x + r);
      tmp[y * w + x] = (pre[b + 1]! - pre[a]!) / (b - a + 1);
    }
  }
  for (let x = 0; x < w; x++) {
    pre[0] = 0;
    for (let y = 0; y < h; y++) pre[y + 1] = pre[y]! + tmp[y * w + x]!;
    for (let y = 0; y < h; y++) {
      const a = Math.max(0, y - r), b = Math.min(h - 1, y + r);
      f[y * w + x] = (pre[b + 1]! - pre[a]!) / (b - a + 1);
    }
  }
}

/** ステッカー化した絵から、ふくらませた格子メッシュの元データ(頂点位置・高さ・三角形)を作る */
function drawnAllyBuildPuffData(st: DrawnAllySticker): DrawnAllyPuffData {
  const cv = st.cv, cw = cv.width, ch = cv.height, n = cw * ch;
  const mask = new Uint8Array(n);
  try {
    const d = cv.getContext('2d')!.getImageData(0, 0, cw, ch).data;
    for (let i = 0; i < n; i++) mask[i] = (d[i * 4 + 3] ?? 0) >= 110 ? 1 : 0;
  } catch { mask.fill(1); }   // 画素を読めない環境でも、板状に表示だけはできるようにする
  const dist = drawnAllyDistField(mask, cw, ch);
  drawnAllyBlurField(dist, cw, ch, 2);
  const R = Math.max(8, Math.min(34, Math.min(st.w, st.h) * 0.3)); // ふちのまるみ(px)
  // 積分画像: 格子のマスに絵の画素が1つでもあるか(=メッシュを張るか)を素早く調べる
  const iw = cw + 1, ii = new Int32Array(iw * (ch + 1));
  for (let y = 0; y < ch; y++) {
    let row = 0;
    for (let x = 0; x < cw; x++) { row += mask[y * cw + x]!; ii[(y + 1) * iw + x + 1] = ii[y * iw + x + 1]! + row; }
  }
  const cell = Math.max(4, Math.ceil(Math.max(cw, ch) / 44));
  const GX = Math.ceil(cw / cell), GY = Math.ceil(ch / cell), nvG = (GX + 1) * (GY + 1);
  const px = new Float32Array(nvG), py = new Float32Array(nvG), hgt = new Float32Array(nvG);
  for (let j = 0; j <= GY; j++) {
    for (let i = 0; i <= GX; i++) {
      const k = j * (GX + 1) + i, x = Math.min(cw, i * cell), y = Math.min(ch, j * cell);
      px[k] = x; py[k] = y;
      const dd = dist[Math.min(ch - 1, y) * cw + Math.min(cw - 1, x)]!, t = Math.min(1, dd / R);
      hgt[k] = R * Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));   // 円弧状のふくらみ
    }
  }
  const front: number[] = [];
  for (let j = 0; j < GY; j++) {
    for (let i = 0; i < GX; i++) {
      const x0 = i * cell, x1 = Math.min(cw, x0 + cell), y0 = j * cell, y1 = Math.min(ch, y0 + cell);
      const cnt = ii[y1 * iw + x1]! - ii[y0 * iw + x1]! - ii[y1 * iw + x0]! + ii[y0 * iw + x0]!;
      if (!cnt) continue;
      const a = j * (GX + 1) + i, b = a + 1, c = a + GX + 1, d = c + 1;
      front.push(a, c, b, b, c, d);
    }
  }
  const L = front.length, idx = new Uint16Array(L * 2);
  for (let k = 0; k < L; k += 3) {
    idx[k] = front[k]!; idx[k + 1] = front[k + 1]!; idx[k + 2] = front[k + 2]!;
    // 裏面: 同じ格子を向きを反転して、頂点番号をnvGずらして張る
    idx[L + k] = front[k]! + nvG; idx[L + k + 1] = front[k + 2]! + nvG; idx[L + k + 2] = front[k + 1]! + nvG;
  }
  return { cw, ch, nvG, px, py, hgt, idx };
}

/** 切り抜いた絵(透明背景のキャンバス)から、3D化に必要な素材一式を作る */
function prepareDrawnAllyArt(cropped: HTMLCanvasElement): DrawnAllyArt {
  const filled = drawnAllyFillHoles(cropped);
  const st = drawnAllyMakeSticker(filled, DRAWN_ALLY_OUTLINE_PX, DRAWN_ALLY_INK_COLOR);
  return { tex: st.cv, w: st.w, h: st.h, pad: st.pad, puff: drawnAllyBuildPuffData(st) };
}

/** 準備済みの絵があれば即座に返す(無ければnull)。モデル生成は同期処理なので、これで見分ける */
function getDrawnAllyArt(dataUrl: string): DrawnAllyArt | null {
  return drawnAllyArtCache.get(dataUrl) ?? null;
}

/**
 * dataURLから絵を読み込んで準備する(画像のデコードは非同期)。準備できたらonReadyを呼ぶ。
 * 同じ絵の読み込み中に再度呼ばれた場合は、二重に読み込まずコールバックだけ足す。
 */
function requestDrawnAllyArt(dataUrl: string, onReady?: (art: DrawnAllyArt) => void): void {
  const cached = drawnAllyArtCache.get(dataUrl);
  if (cached) { if (onReady) onReady(cached); return; }
  const waiting = drawnAllyArtWaiting.get(dataUrl);
  if (waiting) { if (onReady) waiting.push(onReady); return; }
  drawnAllyArtWaiting.set(dataUrl, onReady ? [onReady] : []);
  const img = new Image();
  img.onload = () => {
    const callbacks = drawnAllyArtWaiting.get(dataUrl) ?? [];
    drawnAllyArtWaiting.delete(dataUrl);
    try {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d');
      if (!g || c.width < 1 || c.height < 1) return;
      g.drawImage(img, 0, 0);
      const art = prepareDrawnAllyArt(c);
      drawnAllyArtCache.set(dataUrl, art);
      callbacks.forEach((cb) => cb(art));
    } catch (e) {
      console.warn('[character-draw] 描いた絵の3D化に失敗(従来の見た目のまま表示します):', e);
    }
  };
  img.onerror = () => { drawnAllyArtWaiting.delete(dataUrl); };
  img.src = dataUrl;
}

/** ロード直後に呼ぶ。実際にモデルが必要になる(戦闘・島の追従)より前に絵を準備しておく */
function preloadDrawnAllyArt(visual: { imageDataUrl?: string } | null | undefined): void {
  const url = visual?.imageDataUrl;
  if (isSafeDrawnAllyDataUrl(url)) requestDrawnAllyArt(url);
}

/** 描いた範囲だけを切り抜き、長辺をDRAWN_ALLY_IMG_MAX以下に縮めたキャンバスを返す */
function cropDrawnAllyCanvas(
  canvas: HTMLCanvasElement,
  bounds: { minX: number; maxX: number; minY: number; maxY: number }
): HTMLCanvasElement | null {
  const margin = 8; // 解析は間引き(3px刻み)なので、線の端が欠けないよう余裕をもたせる
  const sx = Math.max(0, bounds.minX - margin), sy = Math.max(0, bounds.minY - margin);
  const ex = Math.min(canvas.width, bounds.maxX + margin), ey = Math.min(canvas.height, bounds.maxY + margin);
  const bw = ex - sx, bh = ey - sy;
  if (bw < 4 || bh < 4) return null;
  const scale = Math.min(1, DRAWN_ALLY_IMG_MAX / Math.max(bw, bh));
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(bw * scale));
  out.height = Math.max(1, Math.round(bh * scale));
  const g = out.getContext('2d');
  if (!g) return null;
  g.drawImage(canvas, sx, sy, bw, bh, 0, 0, out.width, out.height);
  return out;
}

/** 一覧・カットイン用の正方形アイコン(透明背景のPNG)。3Dモデルの撮影ではなく描いた絵そのものを使う */
function buildDrawnAllyIconUrl(art: DrawnAllyArt): string {
  const S = DRAWN_ALLY_ICON_SIZE, margin = 8;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  if (!g) return '';
  const k = Math.min((S - margin * 2) / art.tex.width, (S - margin * 2) / art.tex.height);
  const dw = art.tex.width * k, dh = art.tex.height * k;
  g.imageSmoothingQuality = 'high';
  g.drawImage(art.tex, (S - dw) / 2, (S - dh) / 2, dw, dh);
  return c.toDataURL('image/png');
}

/**
 * ふくらませた絵のメッシュを作る。表面は手前へ、裏面は奥へふくらむ(裏は少し控えめ)。
 * 足元(絵の下端)がy=0、横は中央がx=0。呼ばれるたびに新しいジオメトリ/マテリアル/
 * テクスチャを作る(battle-scene.tsのdisposeModelがmap込みで破棄するため、使い回さない)。
 * 常にカメラの方を向く(Y軸まわりだけ)ようにしてある。戦闘の味方は敵の方(=カメラと反対)を
 * 向いて配置されるため、そのままだと自分の絵ではなく裏側が見えてしまう。
 */
function buildDrawnAllyPuffyMesh(art: DrawnAllyArt): any {
  const pd = art.puff, nvG = pd.nvG, nv = nvG * 2;
  const sc = DRAWN_ALLY_BODY_SIZE / Math.max(art.w, art.h);
  const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  for (let k = 0; k < nvG; k++) {
    const x = pd.px[k]!, y = pd.py[k]!, hh = pd.hgt[k]! * sc * DRAWN_ALLY_PUFF;
    const X = (x - pd.cw / 2) * sc, Y = (pd.ch - y) * sc - art.pad * sc;
    const u = x / pd.cw, v = 1 - y / pd.ch, f = k * 3, b = (nvG + k) * 3;
    pos[f] = X; pos[f + 1] = Y; pos[f + 2] = hh;
    pos[b] = X; pos[b + 1] = Y; pos[b + 2] = -hh * 0.85;
    uv[k * 2] = u; uv[k * 2 + 1] = v;
    uv[(nvG + k) * 2] = u; uv[(nvG + k) * 2 + 1] = v;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(pd.idx, 1));
  geo.computeVertexNormals();
  geo.computeBoundingBox();

  const map = new THREE.CanvasTexture(art.tex);
  map.encoding = THREE.sRGBEncoding;  // 描いた色をそのまま出すため。指定しないと白っぽく(まぶしく)見える
  map.minFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  const mat = new THREE.MeshStandardMaterial({
    map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.85, metalness: 0,
    // 暗いステージでも絵が沈みすぎないよう、絵自身の色をほんの少しだけ自己発光させる
    emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.16,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;                 // 向きを毎フレーム変えるので、視錐台の判定に任せない
  mesh.userData.skipCharacterPolish = true;   // enhanceCharacterModel()の自動輪郭/影を付けさせない(縁取りはテクスチャに焼き込み済み)
  mesh.name = 'drawn-ally-puffy';

  const q = new THREE.Quaternion(), pq = new THREE.Quaternion(), yawQ = new THREE.Quaternion();
  const wp = new THREE.Vector3(), ws = new THREE.Vector3(), cp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  mesh.onBeforeRender = (_renderer: any, _scene: any, camera: any) => {
    const parent = mesh.parent;
    if (!parent) return;
    parent.matrixWorld.decompose(wp, pq, ws);
    cp.setFromMatrixPosition(camera.matrixWorld);
    yawQ.setFromAxisAngle(up, Math.atan2(cp.x - wp.x, cp.z - wp.z));
    // 親(モデル全体)の向きを打ち消して、世界座標でカメラの方を向くようにする
    q.copy(pq).invert().multiply(yawQ);
    mesh.quaternion.copy(q);
    mesh.updateMatrix();
    mesh.matrixWorld.multiplyMatrices(parent.matrixWorld, mesh.matrix);
  };
  return mesh;
}

/** モデル(Group)に、ふくらませた絵と足元の丸影を取り付ける */
function attachDrawnAllyArt(g: any, art: DrawnAllyArt): void {
  g.add(buildDrawnAllyPuffyMesh(art));
  // 足元の丸影。enhanceCharacterModel()は userData.shadow か contactShadow があれば
  // 自前の接地影を足さないので、二重に影が乗ることはない。
  if (!g.userData.shadow && !g.userData.contactShadow) {
    // 影は「大きい方の辺=DRAWN_ALLY_BODY_SIZE」を半径の基準にし、下のscale.set()で
    // 縦横比ぶんだけ潰して楕円にする(自己レビューで見つけた無意味な式を整理 2026/09/29)
    const r = DRAWN_ALLY_BODY_SIZE * 0.5;
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(r, 24),
      new THREE.MeshBasicMaterial({ color: 0x16101a, transparent: true, opacity: 0.2, depthWrite: false })
    );
    shadow.name = 'drawn-ally-shadow';
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.012;
    shadow.scale.set(art.w >= art.h ? 1 : art.w / art.h, art.w >= art.h ? art.h / art.w : 1, 1);
    shadow.renderOrder = -2;
    g.add(shadow);
    g.userData.shadow = shadow;
  }
  g.userData.drawnArtAttached = true;
}

/** 使い捨てモデル(ブロブ)の中身を破棄する */
function disposeDrawnAllyObject(o: any): void {
  o.traverse((n: any) => {
    if (n.geometry) n.geometry.dispose();
    if (n.material) (Array.isArray(n.material) ? n.material : [n.material]).forEach((m: any) => m.dispose());
  });
}

/**
 * 描いた仲間の3Dモデルを作る。描いた絵が準備できていればそれをふくらませて使い、
 * 絵を持たない旧セーブの仲間、またはロード直後でまだ絵のデコードが終わっていない間は
 * 従来のブロブの見た目にする(後者は準備ができ次第、同じGroupの中身を絵に差し替える)。
 * Math.random()は使わない(見た目が呼ぶたびに変わらないように)。
 */
function buildDrawnAllyModel(visual: DrawnAllyVisual): any {
  const g = new THREE.Group();
  const url = visual.imageDataUrl;
  if (!isSafeDrawnAllyDataUrl(url)) {
    g.add(buildDrawnAllyBlobModel(visual));
    return g;
  }
  const art = getDrawnAllyArt(url);
  if (art) { attachDrawnAllyArt(g, art); return g; }
  const fallback = buildDrawnAllyBlobModel(visual);
  g.add(fallback);
  requestDrawnAllyArt(url, (ready) => {
    if (fallback.parent === g) { g.remove(fallback); disposeDrawnAllyObject(fallback); }
    attachDrawnAllyArt(g, ready);
  });
  return g;
}

/**
 * 選んだ色・描いた範囲・線を引いた回数から、「ぷっくり」した仮の3Dモデルを作る。
 * 体色(primaryColor)・アクセント色(secondaryColor)・縦横比(aspect)・大きさ(coverage)・
 * トゲの数(spikeCount)は全てDrawnAllyVisualから決定的に計算しており、Math.random()は
 * 使わない(セーブ/ロードや再描画のたびに見た目が変わらないようにするため)。
 */
function buildDrawnAllyBlobModel(visual: DrawnAllyVisual): any {
  const g = new THREE.Group();
  const sizeMult = 0.86 + 0.3 * visual.coverage;
  const aspect = visual.aspect;

  // 2026/09/26 追加: 体の形を属性ごとに変える。バトルエフェクト(battle-effects.ts)の
  // 属性別パーティクル形状(炎=円すい/水=球/しぜん=箱/やみ=八面体)と同じ形の言語を
  // 使うことで、既存の見た目のルールと揃えてある。ひかりだけは対になる形が無かったので、
  // やみ(八面体=8面)と対になる、より単純でとがった四面体(4面)を新しく割り当てた。
  const bodyMat = new THREE.MeshStandardMaterial({ color: visual.primaryColor, flatShading: true });
  let eyeY: number, cheekY: number;

  if (visual.primaryElement === 'fire') {
    // ほのお: 丸い胴体の上に炎の穂先(円すい)
    const base = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), bodyMat);
    base.position.set(0, 0.36 * sizeMult, 0);
    base.scale.set(aspect * sizeMult, 0.8 * sizeMult, sizeMult);
    base.castShadow = true;
    g.add(base);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.33, 0.46, 8), bodyMat);
    flame.position.set(0, 0.78 * sizeMult, 0);
    flame.scale.set(aspect, sizeMult, sizeMult);
    g.add(flame);
    eyeY = 0.48 * sizeMult; cheekY = 0.3 * sizeMult;
  } else if (visual.primaryElement === 'water') {
    // みず: しずく型(縦に伸びた球+先端の小さな円すい)
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), bodyMat);
    drop.position.set(0, 0.5 * sizeMult, 0);
    drop.scale.set(aspect * sizeMult, 1.15 * sizeMult, sizeMult);
    drop.castShadow = true;
    g.add(drop);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.2, 8), bodyMat);
    tip.position.set(0, 0.96 * sizeMult, 0);
    tip.scale.set(aspect, sizeMult, sizeMult);
    g.add(tip);
    eyeY = 0.52 * sizeMult; cheekY = 0.34 * sizeMult;
  } else if (visual.primaryElement === 'nature') {
    // しぜん: 丸い胴体+葉っぱ(箱を潰した形)が3枚
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.48, 12, 10), bodyMat);
    body.position.set(0, 0.46 * sizeMult, 0);
    body.scale.set(aspect * sizeMult, 0.92 * sizeMult, sizeMult);
    body.castShadow = true;
    g.add(body);
    const leafMat = new THREE.MeshStandardMaterial({ color: visual.secondaryColor, flatShading: true });
    for (let i = 0; i < 3; i++) {
      const angle = (i / 3) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 0.04), leafMat);
      leaf.position.set(Math.cos(angle) * 0.34 * aspect * sizeMult, 0.78 * sizeMult, Math.sin(angle) * 0.26 * sizeMult);
      leaf.rotation.z = Math.cos(angle) * 0.7;
      leaf.rotation.y = angle;
      g.add(leaf);
    }
    eyeY = 0.48 * sizeMult; cheekY = 0.3 * sizeMult;
  } else if (visual.primaryElement === 'dark') {
    // やみ: 角ばった八面体ボディ
    const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), bodyMat);
    body.position.set(0, 0.5 * sizeMult, 0);
    body.scale.set(aspect * sizeMult, 0.95 * sizeMult, sizeMult);
    body.castShadow = true;
    g.add(body);
    eyeY = 0.52 * sizeMult; cheekY = 0.34 * sizeMult;
  } else {
    // ひかり: とがった四面体ボディ(やみの八面体と対になる、より単純でシャープな形)
    const body = new THREE.Mesh(new THREE.TetrahedronGeometry(0.52, 0), bodyMat);
    body.position.set(0, 0.48 * sizeMult, 0);
    body.scale.set(aspect * sizeMult, 1.1 * sizeMult, sizeMult);
    body.castShadow = true;
    g.add(body);
    eyeY = 0.5 * sizeMult; cheekY = 0.32 * sizeMult;
  }

  // ほっぺ(アクセントカラー = 混色があればその色、無ければ主色を少し暗くした色)
  const cheekMat = new THREE.MeshBasicMaterial({ color: visual.secondaryColor });
  [-0.28, 0.28].forEach((cx) => {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.3 * sizeMult, 8, 8), cheekMat);
    cheek.position.set(cx * aspect * sizeMult, cheekY, 0.32 * sizeMult);
    cheek.scale.set(0.9, 0.9, 0.6);
    g.add(cheek);
  });

  // 目
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.17, 0.17].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08 * sizeMult, 10, 10), eyeMat);
    eye.position.set(ex * aspect * sizeMult, eyeY, 0.46 * sizeMult);
    g.add(eye);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.026 * sizeMult, 6, 6), highlightMat);
    hl.position.set((ex + 0.02) * aspect * sizeMult, eyeY + 0.03 * sizeMult, 0.5 * sizeMult);
    g.add(hl);
  });

  // 手足(小さな丸い突起。形は属性を問わず共通にして、シルエットの違いが体だけに出るようにしている)
  const limbMat = new THREE.MeshStandardMaterial({ color: visual.primaryColor, flatShading: true });
  [[-0.4, 0.16], [0.4, 0.16]].forEach(([x, y]) => {
    const arm = new THREE.Mesh(new THREE.SphereGeometry(0.14 * sizeMult, 8, 8), limbMat);
    arm.position.set(x! * aspect * sizeMult, y! * sizeMult, 0);
    g.add(arm);
  });
  [[-0.2, 0.05], [0.2, 0.05]].forEach(([x, y]) => {
    const leg = new THREE.Mesh(new THREE.SphereGeometry(0.15 * sizeMult, 8, 8), limbMat);
    leg.position.set(x! * aspect * sizeMult, y! * sizeMult, 0);
    g.add(leg);
  });

  // トゲ/突起(描いたストローク数に応じて0〜6個、アクセントカラー。均等配置で決定的)
  const spikeMat = new THREE.MeshStandardMaterial({ color: visual.secondaryColor, flatShading: true });
  for (let i = 0; i < visual.spikeCount; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.09 * sizeMult, 0.22 * sizeMult, 6), spikeMat);
    const r = 0.46 * sizeMult;
    spike.position.set(Math.cos(angle) * r * aspect, eyeY + Math.sin(angle) * 0.18 * sizeMult, Math.sin(angle) * 0.12 * sizeMult);
    spike.rotation.z = -angle;
    g.add(spike);
  }

  return g;
}

/**
 * 島メニューの「おえかき小屋」ボタンの表示を、今の状態(使える/ロック中/使い切り)に
 * 合わせて更新する。(2026/09/25 追加)
 * デコモードボタン(ラベルにON/OFFを出す)・パーティ画面のそうびボタン(対象外の時は
 * 別表示に差し替える)と同じく、実際に押してトーストが出るまで分からない、という
 * 状態をなくすための表示更新。
 */
function updateAllyDrawHutButtonLabel(): void {
  const btn = document.getElementById('btn-open-ally-draw-hut');
  if (!btn) return;
  // ボタンは「ラベル+説明」の2段構造なので、状態表示はラベルだけを差し替える
  const labelEl = btn.querySelector<HTMLElement>('.menu-btn-label');
  const setLabel = (text: string) => {
    if (labelEl) labelEl.textContent = text; else btn.textContent = text;
  };
  const status = getAllyDrawHutStatus();
  if (status.available) {
    setLabel('おえかき小屋');
    btn.classList.remove('locked');
  } else if (status.nextLocked) {
    setLabel(`おえかき小屋(ステージ${status.nextLocked.requiredStageNo}クリアで解放)`);
    btn.classList.add('locked');
  } else {
    setLabel('おえかき小屋(つかいきった)');
    btn.classList.add('locked');
  }
}
window.updateAllyDrawHutButtonLabel = updateAllyDrawHutButtonLabel;

/**
 * 「おえかき小屋」が新しく解放された直後、実際に島メニューを開いた瞬間に流す
 * 一度きりの解放演出。(2026/09/27 追加)
 * トースト単体だと「気づいたら解放されてた」になりがちなので、実際にボタンが
 * 目に入るタイミングでキラッと光ってバウンドさせ、その場で気づけるようにしている。
 * pendingRevealFlag(storyFlags)が立っているチャージがあれば演出を再生し、
 * 見せ終わったらフラグを消費する。
 */
function playAllyDrawHutRevealIfPending(): void {
  const btn = document.getElementById('btn-open-ally-draw-hut');
  if (!btn || typeof storyFlags === 'undefined') return;

  const pending = ALLY_DRAW_EXTRA_CHARGES.filter(c => !!storyFlags[c.pendingRevealFlag]);
  if (pending.length === 0) return;

  pending.forEach(c => { storyFlags[c.pendingRevealFlag] = false; });
  if (typeof saveGame === 'function') saveGame(false);

  // 既に再生中(.reveal)なら一旦外してから付け直し、アニメーションを最初から再生させる
  btn.classList.remove('reveal');
  void (btn as HTMLElement).offsetWidth; // reflowを挟んでCSSアニメーションを確実に再始動させる
  btn.classList.add('reveal');
  if (typeof showToast === 'function') showToast('おえかき小屋が キラッと光った……！');
  setTimeout(() => btn.classList.remove('reveal'), 1700);
}
window.playAllyDrawHutRevealIfPending = playAllyDrawHutRevealIfPending;

/** ally-draw-canvasの実ピクセルサイズをCSS表示サイズに合わせ直し、描画コンテキストを返す */
function setupAllyDrawCanvas(): CanvasRenderingContext2D | null {
  const canvas = document.getElementById('ally-draw-canvas') as HTMLCanvasElement | null;
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // 先にモーダルを表示してからサイズを測る(display:noneのまま測ると0x0になる)
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(rect.width));
  canvas.height = Math.max(1, Math.round(rect.height));
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  applyAllyDrawBrush(ctx);
  return ctx;
}

function applyAllyDrawBrush(ctx: CanvasRenderingContext2D): void {
  const brush = ALLY_DRAW_BRUSHES[allyDrawState.selectedBrush];
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = brush.width; ctx.globalAlpha = brush.alpha;
  ctx.strokeStyle = (typeof ELEMENT_COLORS !== 'undefined') ? ELEMENT_COLORS[allyDrawState.selectedElement] : '#c8361a';
  ctx.shadowBlur = allyDrawState.selectedBrush === 'crayon' ? 1.5 : 0;
  ctx.shadowColor = ctx.strokeStyle;
}

function drawAllyBrushMark(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  const brush = allyDrawState.selectedBrush;
  if (brush === 'stamp') {
    ctx.save();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 4;
      const r = i % 2 === 0 ? 11 : 5;
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill(); ctx.restore();
    applyAllyDrawBrush(ctx);
    return;
  }
  if (brush === 'spray') {
    ctx.save(); ctx.fillStyle = ctx.strokeStyle; ctx.globalAlpha = 0.45;
    for (let i = 0; i < 9; i++) {
      const a = (i * 2.399) % (Math.PI * 2), r = (i % 4) * 3.2 + 1;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, 1.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore(); applyAllyDrawBrush(ctx); return;
  }
  ctx.lineTo(x, y); ctx.stroke();
}

function saveAllyDrawUndoPoint(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width <= 0 || canvas.height <= 0 || typeof ctx.getImageData !== 'function') return;
  try {
    allyDrawUndoStack.push({ image: ctx.getImageData(0, 0, canvas.width, canvas.height), drawnLength: allyDrawState.drawnLength, strokeCount: allyDrawState.strokeCount - 1 });
    if (allyDrawUndoStack.length > 20) allyDrawUndoStack.shift();
  } catch (e) { /* canvasが利用できない環境では戻る機能だけ無効 */ }
  const undo = document.getElementById('btn-ally-draw-undo') as HTMLButtonElement | null;
  if (undo) undo.disabled = allyDrawUndoStack.length === 0;
}

function undoAllyDraw(): void {
  const canvas = document.getElementById('ally-draw-canvas') as HTMLCanvasElement | null;
  const ctx = canvas?.getContext('2d');
  const snapshot = allyDrawUndoStack.pop();
  if (!canvas || !ctx || !snapshot) return;
  ctx.putImageData(snapshot.image, 0, 0);
  allyDrawState.drawnLength = snapshot.drawnLength;
  allyDrawState.strokeCount = snapshot.strokeCount;
  const undo = document.getElementById('btn-ally-draw-undo') as HTMLButtonElement | null;
  if (undo) undo.disabled = allyDrawUndoStack.length === 0;
  updateAllyDrawHint();
}

function posFromAllyDrawEvent(canvas: HTMLCanvasElement, ev: PointerEvent): { x: number; y: number } {
  const r = canvas.getBoundingClientRect();
  // 2026/09/28 修正: 内部解像度(canvas.width)はsetupAllyDrawCanvas()時点のCSSサイズで固定されるため、
  // 描画中に表示サイズが変わる(端末回転・ウィンドウリサイズ)と線が指からずれる。比率で補正する。
  const sx = r.width  > 0 ? canvas.width  / r.width  : 1;
  const sy = r.height > 0 ? canvas.height / r.height : 1;
  return { x: (ev.clientX - r.left) * sx, y: (ev.clientY - r.top) * sy };
}

function updateAllyDrawHint(): void {
  const hintEl = document.getElementById('ally-draw-hint');
  if (!hintEl) return;
  hintEl.textContent = (allyDrawState.drawnLength < ALLY_DRAW_MIN_LENGTH)
    ? '色を選んで、キャンバスに描いてみよう(いろんな色を使ってもいいよ)'
    : 'いい感じ！「できた！」を押して完成させよう';
}

/**
 * お絵かきイベントを開始する(island-scene.tsから呼ばれる)。
 * @param onComplete - 仲間がパーティに加入し、モーダルが閉じたあとに呼ばれる
 */
function startCharacterDrawEvent(onComplete: () => void, onRecruit?: () => void): void {
  const modal = document.getElementById('ally-draw-modal');
  if (!modal) { onComplete(); return; } // モーダルが無い環境では機能自体をスキップする

  allyDrawState.drawing = false;
  allyDrawState.drawnLength = 0;
  allyDrawState.strokeCount = 0;
  allyDrawState.selectedElement = 'fire';
  allyDrawState.selectedBrush = 'marker';
  allyDrawUndoStack.length = 0;
  allyDrawOnComplete = onComplete;
  allyDrawOnRecruit = onRecruit || null;

  const nameInput = document.getElementById('ally-draw-name-input') as HTMLInputElement | null;
  if (nameInput) nameInput.value = '';

  document.querySelectorAll('.ally-draw-swatch').forEach((btn) => {
    btn.classList.toggle('selected', (btn as HTMLElement).dataset.element === 'fire');
  });
  const labelEl = document.getElementById('ally-draw-element-label');
  if (labelEl && typeof ELEMENT_NAMES !== 'undefined') labelEl.textContent = `いまのペンの色：${ELEMENT_NAMES.fire}`;

  // 2026/09/27 追加: 前回の誕生リビール演出が万一残ったまま(タブを閉じた等の異常終了)でも
  // 必ずお絵かきフォームから始められるよう、開始時に毎回リセットしておく。
  const formEl = document.getElementById('ally-draw-form');
  const revealEl = document.getElementById('ally-draw-reveal');
  if (formEl) formEl.style.display = '';
  if (revealEl) revealEl.classList.remove('show');

  modal.classList.add('show');
  const ctx = setupAllyDrawCanvas();
  updateAllyDrawHint();
  if (!ctx) { modal.classList.remove('show'); onComplete(); }
}
window.startCharacterDrawEvent = startCharacterDrawEvent;

/**
 * 「できた！」確定時: キャンバスを解析してステータス・属性・見た目を決定し、
 * Fighterを組み立ててパーティに加入させる。
 */
/**
 * 「できた！」で仲間が確定した直後、正式加入の前に一度だけ見せる誕生リビール。
 * (2026/09/27 追加) 合成(#fusion-reveal-modal)のバースト→結果ポップと同じ見せ方
 * (skill-burst-flash/fusion-result-popキーフレームを共有)に揃えてある。
 * お絵かきフォーム部分(#ally-draw-form)を隠してリビール部分(#ally-draw-reveal)を
 * 表示し、一定時間後に元に戻してonDoneを呼ぶ。要素が見つからない場合は演出を
 * スキップして即座にonDoneを呼ぶ(旧セーブ/古いDOM構成でも壊れないための保険)。
 */
/** 誕生リビールで見せるAI評価の表示内容(2026/12/09 追加) */
interface DrawnAllyRevealInfo {
  evaluation: string;   // 評価の一言(AI無し時は解析結果から作った定型文)
  features: string[];   // 絵の特徴(最大3つ。AI無し時は空)
  growthLabel: string;  // 伸びた能力の表示(例「こうげきが伸びた！」。balanced・AI無しは空)
  aiUsed: boolean;      // AI評価が使えたか(使えないときはその旨を一言出す)
}

function playAllyDrawBirthReveal(fighter: Fighter, onDone: () => void, revealInfo?: DrawnAllyRevealInfo): void {
  const formEl    = document.getElementById('ally-draw-form');
  const revealEl  = document.getElementById('ally-draw-reveal');
  const burstEl   = document.getElementById('ally-draw-reveal-burst');
  const iconEl    = document.getElementById('ally-draw-reveal-icon') as HTMLImageElement | null;
  const nameEl    = document.getElementById('ally-draw-reveal-name');
  const elementEl = document.getElementById('ally-draw-reveal-element');
  const skillEl = document.getElementById('ally-draw-reveal-skill');
  const evalEl = document.getElementById('ally-draw-reveal-eval');
  const featuresEl = document.getElementById('ally-draw-reveal-features');
  const growthEl = document.getElementById('ally-draw-reveal-growth');
  const personalityEl = document.getElementById('ally-draw-reveal-personality');
  if (!revealEl || !burstEl || !iconEl) { onDone(); return; }

  if (formEl) formEl.style.display = 'none';
  // 毎回頭から再生させるため、いったんshowクラスを外してからリフローを挟む
  burstEl.classList.remove('show');
  iconEl.classList.remove('show');
  revealEl.classList.add('show');

  iconEl.src = (typeof getFighterIconUrl === 'function') ? (getFighterIconUrl(fighter) || '') : '';
  if (nameEl) nameEl.textContent = fighter.name;
  const element = fighter.element as ElementKey | undefined;
  if (elementEl) {
    elementEl.textContent = (element && typeof ELEMENT_NAMES !== 'undefined')
      ? `属性：${ELEMENT_NAMES[element]}` : '';
  }
  if (skillEl) {
    const skill = fighter.typeRef && fighter.typeRef.skillProfile;
    skillEl.textContent = skill && skill.name
      ? `とくぎ「${skill.name}」${skill.desc ? ' ' + skill.desc : ''}` : '';
  }
  // 2026/12/09 追加: AI評価(評価の一言・特徴・伸びた能力・性格)を見せる。
  // AI由来の文字列はすべて textContent で入れる(innerHTML に入れない)。
  if (evalEl) evalEl.textContent = revealInfo && revealInfo.evaluation ? `「${revealInfo.evaluation}」` : '';
  if (featuresEl) {
    // 2026/12/09 追加: AI評価が使えなかったときは、ルール方式で決めた旨を一言出す。
    featuresEl.textContent = (revealInfo && revealInfo.features.length > 0)
      ? `とくちょう：${revealInfo.features.join('・')}`
      : (revealInfo && !revealInfo.aiUsed ? 'AI評価はお休み中だったので、絵の色と形から決めたよ' : '');
  }
  if (growthEl) growthEl.textContent = revealInfo ? revealInfo.growthLabel : '';
  if (personalityEl) {
    personalityEl.textContent = fighter.drawnPersonality ? `性格：${fighter.drawnPersonality}` : '';
  }
  const glowHex = (element && typeof ELEMENT_COLORS !== 'undefined') ? ELEMENT_COLORS[element] : '#ffe066';
  revealEl.style.setProperty('--ally-draw-glow-color', glowHex);
  burstEl.style.setProperty('--ally-draw-burst-color', glowHex);

  if (typeof SFX !== 'undefined' && SFX.fanfare) SFX.fanfare();
  void burstEl.offsetWidth; // 強制リフローでCSSアニメを確実に頭から再生させる
  burstEl.classList.add('show');

  setTimeout(() => {
    iconEl.classList.add('show');
    if (typeof SFX !== 'undefined' && SFX.captureSuccess) SFX.captureSuccess();
  }, 250);

  setTimeout(() => {
    revealEl.classList.remove('show');
    if (formEl) formEl.style.display = ''; // 次にこのイベントを開いた時のために戻す
    onDone();
  }, 3600); // 2026/12/09 変更: AI評価の表示が増えたため、読める長さに延長(2800→3600)
}

// AI説明の属性(英語)をゲームの属性へ対応づける。合わないものは null(ルール判定を使う)
function mapDrawnAllyAiElement(aiElement: unknown): ElementKey | null {
  switch (aiElement) {
    case 'fire': return 'fire';
    case 'water': return 'water';
    case 'grass': return 'nature';
    case 'light': return 'light';
    case 'dark': return 'dark';
    default: return null;
  }
}

// 2026/12/08 追加(フェーズ5): お絵かき味方のAI説明。絵を見て名前・技名・性格を考える。
// 2026/12/09 変更: AI評価として、特徴・能力の寄せ先・技の方向性・評価の一言も受け取る。
// 強さの合計は従来どおりルール計算。失敗・未設定・上限時はルール方式のまま進む。
// AI説明用に絵を小さくする(送信サイズを抑える。見た目用の絵はそのまま)
function buildDrawnAllyAiImageDataUrl(cropped: HTMLCanvasElement): string | null {
  try {
    const maxSide = 256;
    const scale = Math.min(1, maxSide / Math.max(cropped.width, cropped.height));
    if (scale >= 1) return cropped.toDataURL('image/png');
    const small = document.createElement('canvas');
    small.width = Math.max(1, Math.round(cropped.width * scale));
    small.height = Math.max(1, Math.round(cropped.height * scale));
    const sctx = small.getContext('2d');
    if (!sctx) return null;
    sctx.drawImage(cropped, 0, 0, small.width, small.height);
    return small.toDataURL('image/png');
  } catch (err) {
    return null;
  }
}

// 2026/12/09 修正: 本番実測で describe の応答は 3.0〜5.5 秒かかり、接続が
// 途中で切れることもあった。従来の6秒タイムアウト・再試行なしでは
// ルール方式へ落ちやすく、技名が変わらないように見えた。
// タイムアウトを20秒に延ばし、通信エラー/タイムアウト/502/504 のときだけ
// 最大2回まで再試行する(429=上限・503=AI停止中は再試行しても無駄なので即戻る)。
const DRAWN_ALLY_AI_TIMEOUT_MS = 20000;
const DRAWN_ALLY_AI_MAX_ATTEMPTS = 3;

async function fetchDrawnAllyAiDescription(imageDataUrl: string): Promise<any | null> {
  const cs = (window as any).CloudSave;
  if (!cs || !cs.isReady()) return null;
  const base64 = imageDataUrl.split(',')[1] || '';
  if (!base64 || base64.length > 400000) return null;
  for (let attempt = 0; attempt < DRAWN_ALLY_AI_MAX_ATTEMPTS; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 800));
    try {
      const request = cs.api('POST', '/api/v1/drawn-ally/describe', { imageBase64: base64 }, cs.deviceId());
      const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), DRAWN_ALLY_AI_TIMEOUT_MS));
      const result: any = await Promise.race([request, timeout]);
      if (result && result.status === 200) return result.body;
      // 再試行してよいのは、一時的な通信・中継エラーだけ
      const retryable = !result || result.status === 502 || result.status === 504;
      if (!retryable) return null;
    } catch (err) {
      // fetch 自体の失敗(接続切断など)は再試行する
    }
  }
  return null;
}

// 2026/12/09 追加: 「AIにおまかせ」(AIデザイン生成)は廃止した。AIの判断は
// 通常の「できた！」(finishCharacterDraw)の中で評価として組み込む。
// バックエンドの design API は互換のため残置し、クライアントは呼ばない。

async function finishCharacterDraw(): Promise<void> {
  const modal = document.getElementById('ally-draw-modal');
  const canvas = document.getElementById('ally-draw-canvas') as HTMLCanvasElement | null;
  const nameInput = document.getElementById('ally-draw-name-input') as HTMLInputElement | null;
  if (!canvas) return;

  const analysis = analyzeAllyCanvas(canvas);

  // 2026/12/09 追加: 白紙のまま完成させようとしたら、味方は作らず描画画面に留まる
  // (AIも呼ばない)。何か描いてから完成してもらう。
  if (isDrawnCanvasBlank(analysis.totalInk, allyDrawState.strokeCount)) {
    if (typeof showToast === 'function') showToast('なにか書こう！');
    return;
  }

  const dom = pickDominantElements(analysis.counts, analysis.totalInk);

  // 塗り率(サンプル数に対するインク比率) → coverage(0.15〜1)
  const coverage = Math.max(0.15, Math.min(1, (analysis.totalInk / analysis.sampleArea) / ALLY_DRAW_COVERAGE_TARGET));
  // 描いた範囲(バウンディングボックス)の縦横比 → aspect(0.55〜1.8)
  const bboxW = Math.max(1, analysis.maxX - analysis.minX);
  const bboxH = Math.max(1, analysis.maxY - analysis.minY);
  const aspect = Math.max(0.55, Math.min(1.8, bboxW / bboxH));
  // ペンを置いた回数(ストローク数) → トゲの数(0〜6)
  const spikeCount = Math.max(0, Math.min(6, allyDrawState.strokeCount - 1));

  const rawName = sanitizeAllyName(nameInput ? nameInput.value.trim() : '');

  // 2026/09/25 修正: 固定(ステージ1相当)だったのを、これまでにクリアしたステージ数に
  // 応じて連続的に強くなるよう変更(おえかき小屋で追加の仲間を描けるようになったため、
  // 終盤に描いても戦力になるようにする必要があった)。塗った面積(coverage)は、その
  // 時点の相場の70%〜115%の幅として引き続き効かせている。
  const clearedStageNo = (typeof getHighestClearedStageNo === 'function') ? getHighestClearedStageNo() : 0;
  const stageMidBaseHp = (typeof interpolateAllyDrawBaseHp === 'function') ? interpolateAllyDrawBaseHp(clearedStageNo) : 40;
  const effectiveBaseHp = Math.round(stageMidBaseHp * (0.7 + 0.45 * coverage));
  const baseStats = (typeof calcRecruitStats === 'function')
    ? calcRecruitStats(effectiveBaseHp, false)
    : { maxHp: effectiveBaseHp, hp: effectiveBaseHp, atk: 6 };
  // 2026/12/09 変更: 能力の配分は下のAI評価(statFocus)で寄せる。AIが無い場合は
  // 従来ルール(一色に絞って描いた→攻撃型、色を混ぜた→HP型)をそのまま使う。


  // 2026/09/28 追加: 描いた範囲を切り抜いて、そのまま3Dの見た目にする素材を作る。
  // ここでキャンバス(生の描画データ)から直接作れるので、dataURL化→<img>再デコードという
  // 非同期の往復を待たずに済む(誕生演出の初回表示から、描いた絵そのものが出せる)。
  // 何らかの理由で切り抜けなかった場合(cropped===null)はimageDataUrl/iconUrlを付けず、
  // 従来通りbuildDrawnAllyBlobModel()のブロブ表示にフォールバックする。
  let drawnImageDataUrl: string | undefined;
  let drawnIconUrl: string | undefined;
  const cropped = cropDrawnAllyCanvas(canvas, analysis);
  if (cropped) {
    try {
      const art = prepareDrawnAllyArt(cropped);
      drawnImageDataUrl = cropped.toDataURL('image/png');
      drawnIconUrl = buildDrawnAllyIconUrl(art);
      drawnAllyArtCache.set(drawnImageDataUrl, art);
    } catch (e) {
      console.warn('[character-draw] 描いた絵の3D化に失敗(従来の見た目で作成します):', e);
    }
  }

  // AI評価（絵の確定時に1回だけ呼ぶ。失敗・上限時はルール方式のまま進む）
  // 2026/12/09 変更: 属性は色判定を主とし、AI属性が使った色の範囲内のときだけ採用する。
  // 能力の配分(statFocus)と技の型(skillEffect)はAI評価で寄せ、強さの合計予算は変えない。
  let ai: any = null;
  const aiImageDataUrl = cropped ? buildDrawnAllyAiImageDataUrl(cropped) : null;
  if (aiImageDataUrl) {
    if (typeof showToast === 'function') showToast('絵を見て考え中…');
    ai = await fetchDrawnAllyAiDescription(aiImageDataUrl);
  }
  const aiElement = ai ? mapDrawnAllyAiElement(ai.element) : null;
  const picked = pickDrawnAllyElement(dom, aiElement);
  const primary: ElementKey = picked.primary;
  const secondary: ElementKey | null = picked.secondary;
  const statFocus = ai ? normalizeDrawnAllyStatFocus(ai.statFocus) : null;
  const skillEffect = ai ? normalizeDrawnAllySkillEffect(ai.skillEffect) : null;

  // 能力配分: AI評価があれば寄せを適用し、無ければ従来ルール(一色→攻撃型/混色→HP型)
  let atk = baseStats.atk;
  let maxHp = baseStats.maxHp;
  let drawnSpd: number | undefined;
  if (statFocus) {
    const focused = applyDrawnAllyStatFocus({ atk, maxHp }, statFocus);
    atk = focused.atk;
    maxHp = focused.maxHp;
    drawnSpd = focused.spd;
  } else if (dom.primaryShare >= 0.7) {
    atk = Math.round(atk * 1.08);   // 一色に絞って描いた → とがった攻撃型
  } else if (dom.secondary) {
    maxHp = Math.round(maxHp * 1.06); // 色を混ぜて描いた → 手広いバランス(HP)型
  }
  const primaryColorHex = (typeof ELEMENT_COLORS !== 'undefined')
    ? hexStrToNum(ELEMENT_COLORS[primary]) : 0xcccccc;
  const secondaryColorHex = secondary
    ? ((typeof ELEMENT_COLORS !== 'undefined') ? hexStrToNum(ELEMENT_COLORS[secondary]) : 0x888888)
    : shadeColorHex(primaryColorHex, -0.22);

  const visual: DrawnAllyVisual = {
    primaryElement: primary,
    secondaryElement: secondary,
    primaryColor: primaryColorHex,
    secondaryColor: secondaryColorHex,
    aspect,
    coverage,
    spikeCount,
    imageDataUrl: drawnImageDataUrl,
    iconUrl: drawnIconUrl,
  };

  // 2026/10/08 変更: 最大MPはレベルで伸びる設計。レベルは下のcalcCaptureLevelと同じ値を使う
  const drawnLevel = (typeof calcCaptureLevel === 'function') ? calcCaptureLevel(null, false, clearedStageNo + 1) : 1;
  const mpMax = (typeof calcMaxMp === 'function') ? calcMaxMp(drawnLevel) : ((typeof SKILL_MP_MAX !== 'undefined') ? SKILL_MP_MAX : 30);
  // 2026/12/09 変更: 技の型はAIの方向性(skillEffect)で選ぶ。AIが無い場合は従来の形ベース判定。
  const drawnSkill = buildDrawnAllySkillByEffect(skillEffect, primary, secondary, dom.primaryShare, coverage, aspect, allyDrawState.strokeCount);

  let finalName = rawName ? rawName.slice(0, 10) : (ALLY_DRAW_DEFAULT_NAMES[primary] || 'じぶんの相棒');
  let aiPersonality = '';
  if (ai) {
    if (!rawName && typeof ai.name === 'string' && ai.name.trim()) {
      finalName = sanitizeAllyName(ai.name.trim()).slice(0, 10) || finalName;
    }
    // 技名はAIのものを採用してよいが、説明文は型の説明を使う(表示と実効果を一致させるため)。
    // 技名も名前と同じく表示を壊す文字を取り除いてから使う。
    if (typeof ai.skillName === 'string' && ai.skillName.trim()) {
      drawnSkill.name = sanitizeAllyName(ai.skillName.trim()).slice(0, 24) || drawnSkill.name;
    }
    if (typeof ai.personality === 'string') aiPersonality = ai.personality.trim().slice(0, 60);
  }

  // 誕生リビールで見せる評価。AIが無い場合は解析結果から作った定型文で表示が欠けないようにする。
  const aiEvaluation = (ai && typeof ai.evaluation === 'string') ? ai.evaluation.trim().slice(0, 80) : '';
  const evaluation = aiEvaluation || buildDrawnAllyFallbackEvaluation(coverage, aspect, allyDrawState.strokeCount);
  const features = (ai && Array.isArray(ai.features))
    ? ai.features.filter((f: unknown) => typeof f === 'string' && f.trim()).slice(0, 3).map((f: string) => f.trim().slice(0, 12))
    : [];
  const growthLabel = statFocus ? DRAWN_ALLY_STAT_FOCUS_LABELS[statFocus] : '';

  const fighter: Fighter = {
    name: finalName,
    isTrainer: false,
    isDrawnAlly: true,
    color: primaryColorHex,
    element: primary,
    typeRef: {
      name: finalName,
      color: primaryColorHex,
      element: primary,
      build: () => buildDrawnAllyModel(visual),
      drawnVisual: visual,
      skillProfile: drawnSkill,
    },
    // 2026/09/25 修正: 固定Lv1だったのを、captureBaseHpと同じ基準(クリア済みステージ数)
    // からcalcCaptureLevel()で算出するよう変更。ステータスだけ強くてレベル表示が
    // Lv1のまま、という見た目の矛盾を防ぐため。
    level: drawnLevel,
    exp: 0,
    hp: maxHp,
    maxHp,
    atk,
    // 2026/12/09 追加: AI評価のすばやさ寄せ(spd)と性格。性格はセーブにも保存する(save.ts参照)
    ...(drawnSpd ? { spd: drawnSpd } : {}),
    ...(aiPersonality ? { drawnPersonality: aiPersonality } : {}),
    rarity: 2,
    equips: { 頭: null, 服: null, 足: null },
    mp: mpMax,
    maxMp: mpMax,
  };

  // 2026/09/28 追加: 使用済みフラグは加入(=saveGame)より先に立てる(allyDrawOnRecruit参照)
  const onRecruit = allyDrawOnRecruit;
  allyDrawOnRecruit = null;
  if (onRecruit) onRecruit();
  if (typeof recruitDrawnAllyPermanently === 'function') recruitDrawnAllyPermanently(fighter);

  const complete = allyDrawOnComplete;
  allyDrawOnComplete = null;
  playAllyDrawBirthReveal(fighter, () => {
    if (modal) modal.classList.remove('show');
    const outroLines = [
      { name: 'タケオ', voice: 'takeo_019', text: `おお、「${finalName}」か。いいじゃねぇか、お前らしい一体だ。` },
      ...(fighter.drawnPersonality ? [{ name: 'タケオ', text: `性格は「${fighter.drawnPersonality}」って感じだな。` }] : []),
      { name: 'タケオ', voice: 'takeo_020', text: 'これでもう一人ぼっちじゃないぞ。しっかり連れて、冒険してこいよ。' },
    ];
    if (typeof showDialogue === 'function') {
      showDialogue(outroLines, () => { if (complete) complete(); });
    } else if (complete) {
      complete();
    }
  }, { evaluation, features, growthLabel, aiUsed: !!ai });
}

/* ---------------------------------------------------------
   イベント配線
   モーダル自体は常時DOMに存在する静的要素のため、リスナーはページ読み込み時に
   一度だけ登録すればよい(開くたびの再登録は不要)。
--------------------------------------------------------- */
(function wireAllyDrawUI() {
  const canvas   = document.getElementById('ally-draw-canvas') as HTMLCanvasElement | null;
  const clearBtn = document.getElementById('btn-ally-draw-clear');
  const doneBtn  = document.getElementById('btn-ally-draw-done');
  const modal    = document.getElementById('ally-draw-modal');
  if (!canvas || !clearBtn || !doneBtn || !modal) return;

  canvas.addEventListener('pointerdown', (ev) => {
    allyDrawState.drawing = true;
    allyDrawState.strokeCount += 1;
    const p = posFromAllyDrawEvent(canvas, ev);
    allyDrawState.lastX = p.x; allyDrawState.lastY = p.y;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    saveAllyDrawUndoPoint(canvas);
    applyAllyDrawBrush(ctx);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    if (allyDrawState.selectedBrush === 'stamp' || allyDrawState.selectedBrush === 'spray') drawAllyBrushMark(ctx, p.x, p.y);
  });
  canvas.addEventListener('pointermove', (ev) => {
    if (!allyDrawState.drawing) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const p = posFromAllyDrawEvent(canvas, ev);
    drawAllyBrushMark(ctx, p.x, p.y);
    allyDrawState.drawnLength += Math.hypot(p.x - allyDrawState.lastX, p.y - allyDrawState.lastY);
    allyDrawState.lastX = p.x; allyDrawState.lastY = p.y;
    updateAllyDrawHint();
  });
  window.addEventListener('pointerup', () => { allyDrawState.drawing = false; });
  // 2026/09/28 追加: タッチがOS側に奪われた場合(通知/ジェスチャ)はpointerupが来ないため、
  // drawingがtrueのまま残って勝手に線が伸びる。キャンセルでも描画を止める。
  window.addEventListener('pointercancel', () => { allyDrawState.drawing = false; });

  document.querySelectorAll('.ally-draw-swatch').forEach((btn) => {
    btn.addEventListener('click', () => {
      const el = (btn as HTMLElement).dataset.element as ElementKey | undefined;
      if (!el) return;
      allyDrawState.selectedElement = el;
      document.querySelectorAll('.ally-draw-swatch').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
      const ctx = canvas.getContext('2d');
      if (ctx) applyAllyDrawBrush(ctx);
      const labelEl = document.getElementById('ally-draw-element-label');
      if (labelEl && typeof ELEMENT_NAMES !== 'undefined') labelEl.textContent = `色：${ELEMENT_NAMES[el]}　筆：${ALLY_DRAW_BRUSH_NAMES[allyDrawState.selectedBrush]}`;
    });
  });

  document.querySelectorAll('.ally-draw-brush').forEach((btn) => {
    btn.addEventListener('click', () => {
      const brush = (btn as HTMLElement).dataset.brush as AllyDrawBrushId | undefined;
      if (!brush || !ALLY_DRAW_BRUSHES[brush]) return;
      allyDrawState.selectedBrush = brush;
      document.querySelectorAll('.ally-draw-brush').forEach((b) => b.classList.toggle('selected', b === btn));
      const ctx = canvas.getContext('2d');
      if (ctx) applyAllyDrawBrush(ctx);
      const labelEl = document.getElementById('ally-draw-element-label');
      if (labelEl && typeof ELEMENT_NAMES !== 'undefined') labelEl.textContent = `色：${ELEMENT_NAMES[allyDrawState.selectedElement]}　筆：${ALLY_DRAW_BRUSH_NAMES[brush]}`;
    });
  });

  clearBtn.addEventListener('click', () => {
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    allyDrawState.drawnLength = 0;
    allyDrawState.strokeCount = 0;
    allyDrawUndoStack.length = 0;
    const undo = document.getElementById('btn-ally-draw-undo') as HTMLButtonElement | null;
    if (undo) undo.disabled = true;
    updateAllyDrawHint();
  });

  document.getElementById('btn-ally-draw-undo')?.addEventListener('click', undoAllyDraw);

  doneBtn.addEventListener('click', () => {
    if (allyDrawState.drawnLength < ALLY_DRAW_MIN_LENGTH) {
      if (typeof showToast === 'function') showToast('なにか書こう！');
      return;
    }
    // 2026/09/25 追加: 「タケオ」「スイートポテト」という名前だと、本物のタケオ/
    // スイートポテトと表示上ごっちゃになって紛らわしいので、予約名として弾く
    // (セーブ/ロード自体はisDrawnAllyフラグで区別されるため誤動作はしないが、
    //  同じ名前が2体並ぶのはプレイヤーが混乱するのでUI側でも防いでおく)。
    // finishCharacterDraw()を呼ばず、モーダルは開いたまま名前を直せるようにする。
    const nameInput = document.getElementById('ally-draw-name-input') as HTMLInputElement | null;
    const rawName = sanitizeAllyName(nameInput ? nameInput.value.trim() : '');
    if (rawName === 'タケオ' || rawName === 'スイートポテト') {
      if (typeof showToast === 'function') showToast('その名前は タケオたちと かぶっちゃうから、べつの名前にしてね');
      return;
    }
    if ((doneBtn as any).dataset.finishing === '1') return;
    (doneBtn as any).dataset.finishing = '1';
    // 2026/12/09 追加: AI評価の待ち時間(数秒〜十数秒)が無反応に見えないよう、
    // 完了ボタンの文字を「みてるよ」表示に変えておく
    const doneBtnLabel = doneBtn.textContent;
    doneBtn.textContent = 'AIが絵をみてるよ…';
    void finishCharacterDraw().finally(() => {
      (doneBtn as any).dataset.finishing = '';
      doneBtn.textContent = doneBtnLabel;
    });
  });
})();

/* ---------------------------------------------------------
   「おえかき小屋」(島メニュー) (2026/09/25 追加)
   最初の1体はタケオとの専用イベントで無料入手。それとは別に、ストーリーの節目
   (ALLY_DRAW_EXTRA_CHARGES参照)をクリアするたびに、島メニューからいつでも
   追加の仲間を描けるようにする。
--------------------------------------------------------- */
document.getElementById('btn-open-ally-draw-hut')?.addEventListener('click', () => {
  const status = getAllyDrawHutStatus();
  if (!status.available) {
    if (status.nextLocked) {
      if (typeof showToast === 'function') {
        showToast(`もっと冒険を進めると、また描けるようになるよ(ステージ${status.nextLocked.requiredStageNo}クリアで解放)`);
      }
    } else if (typeof showToast === 'function') {
      showToast('もう、思いつく子は描ききっちゃったみたい。');
    }
    return;
  }
  const charge = status.available;
  // 島メニューのドロップダウンは、パネル内のボタンクリックで自動的に閉じる
  // (island-shop.tsの既存の汎用ハンドラ)ので、ここで個別に閉じる必要はない。
  startCharacterDrawEvent(() => {
    if (typeof saveGame === 'function') saveGame(false);
    updateAllyDrawHutButtonLabel(); // 使い切った/次のロック状態を即座にボタンへ反映
  }, () => {
    // 加入と同じセーブに「使用済み」を乗せる(2026/09/28 修正。途中リロードで二重に描ける穴を塞ぐ)
    if (typeof storyFlags !== 'undefined') storyFlags[charge.usedFlag] = true;
  });
});

// 2026/09/25 追加: メニューを開くたびに最新の状態(ステージ進行)を反映しておく。
// (ロード直後の初期反映はsave.tsのloadGame末尾から呼ばれるupdateAllyDrawHutButtonLabel()側で行う)
document.getElementById('btn-island-menu-toggle')?.addEventListener('click', () => {
  updateAllyDrawHutButtonLabel();
  playAllyDrawHutRevealIfPending(); // 2026/09/27 追加: 解放直後なら、ここでキラッと演出を見せる
});
updateAllyDrawHutButtonLabel(); // 新規ゲーム開始時点(セーブ未ロード)の初期表示
