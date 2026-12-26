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
  drawnLength: number; // 描いた線の総距離(「まだ何も描けてない」判定用の軽い指標)。けしゴムでは増えない
  strokeCount: number; // ペンを置いた回数(バケツ含む。けしゴムは数えない)
  selectedColor: AllyDrawColorId; // 現在選んでいる色(属性色の濃淡、またはかざり色)
  selectedBrush: AllyDrawBrushId;
  selectedSize: AllyDrawSizeId; // 筆の太さ段階
  canvasScale: number; // 内部解像度の倍率(devicePixelRatio対応。1〜2)
  bucketEnclosedSamples: number; // バケツで塗った閉じた範囲のサンプル数(予算インクの計算用)
  bucketEdgeSamples: number;     // バケツで塗ったキャンバス端に接する範囲のサンプル数
}

type AllyDrawBrushId = 'marker' | 'pencil' | 'crayon' | 'spray' | 'stamp' | 'eraser' | 'bucket';
const ALLY_DRAW_BRUSH_NAMES: Record<AllyDrawBrushId, string> = {
  marker: 'マーカー', pencil: 'えんぴつ', crayon: 'クレヨン', spray: 'スプレー', stamp: 'スタンプ',
  eraser: 'けしゴム', bucket: 'バケツ',
};
const ALLY_DRAW_BRUSHES: Record<AllyDrawBrushId, { width: number; alpha: number }> = {
  marker: { width: 9, alpha: 1 }, pencil: { width: 4, alpha: 0.78 }, crayon: { width: 17, alpha: 0.72 },
  spray: { width: 5, alpha: 0.55 }, stamp: { width: 18, alpha: 0.9 },
  eraser: { width: 16, alpha: 1 }, bucket: { width: 0, alpha: 1 }, // バケツは線を引かないので幅は使わない
};

/** 筆の太さ3段階(2026/12/09 追加)。筆ごとの基準幅にこの倍率をかける */
type AllyDrawSizeId = 'thin' | 'normal' | 'thick';
const ALLY_DRAW_SIZE_FACTORS: Record<AllyDrawSizeId, number> = { thin: 0.6, normal: 1, thick: 1.7 };
const ALLY_DRAW_SIZE_NAMES: Record<AllyDrawSizeId, string> = { thin: 'ほそい', normal: 'ふつう', thick: 'ふとい' };

const ALLY_DRAW_MIN_LENGTH = 120;        // これ未満だと「まだ何も描けてない」扱いにする
const ALLY_DRAW_MIN_INK_SAMPLES = 40;    // 完成時にこれ未満のインクしか無いと「なにか書こう！」で止める(消し切った場合の空完成防止)
const ALLY_DRAW_SAMPLE_STRIDE = 3;       // ピクセル解析の間引き幅(軽量化のため。内部解像度の倍率に応じて伸ばす)
const ALLY_DRAW_COVERAGE_TARGET = 0.10;  // このくらいの塗り率で評価が最大になる基準値
const ALLY_DRAW_SECONDARY_MIN_SHARE = 0.18; // 2番目の色を「使った」と認める最低シェア
const ALLY_DRAW_BUCKET_TOLERANCE = 42;   // バケツの色距離の許容差(アンチエイリアスの縁を跨ぐが、近い別色は跨がない値)

// =========================================================
// 2026/12/09 追加: 描画ツールの拡充。色は属性色の濃淡15色とかざり色5色の
// 合計20色。属性判定は「一番近いパレット色へ寄せ、その色の属性で数える」
// パレット所属方式にする(かざり色は属性に数えない)。
// =========================================================

/** 属性色の濃淡 */
type AllyDrawShadeId = 'light' | 'normal' | 'dark';

/** かざり色(属性に数えない中立色)。目の黒・頬のピンク・茶色い食べ物などを描くための色 */
type AllyDrawNeutralId = 'black' | 'white' | 'brown' | 'pink' | 'gray';

type AllyDrawColorId = string; // 'fire-light' のような属性色、または 'neutral-black' のようなかざり色

interface AllyDrawPaletteColor {
  id: AllyDrawColorId;
  element: ElementKey | null; // かざり色は null
  hex: string;
  label: string; // 選択ラベル用の表示名(例「炎（うすい）」「くろ」)
  r: number; g: number; b: number;
}

/** 16進数カラーを '#rrggbb' 形式の文字列にする */
function numToHexStr(n: number): string {
  return '#' + (n & 0xffffff).toString(16).padStart(6, '0');
}

/**
 * 20色のパレットを作る。属性色は基準色(ELEMENT_COLORS)を shadeColorHex で
 * 明暗させた3段階、かざり色は固定5色。並びは濃淡の行(うすい→ふつう→こい)
 * ×属性の列で、最後にかざり色の行が来る(UIのグリッドの並びと揃える)。
 */
function buildAllyDrawPalette(
  baseColors: Record<ElementKey, string>,
  elementNames: Record<ElementKey, string>,
): AllyDrawPaletteColor[] {
  const elements: ElementKey[] = ['fire', 'water', 'nature', 'dark', 'light'];
  // 濃淡は shadeColorHex の ±0.22(各チャンネル±56)で作る
  const shades: Array<{ id: AllyDrawShadeId; name: string; amount: number }> = [
    { id: 'light', name: 'うすい', amount: 0.22 },
    { id: 'normal', name: 'ふつう', amount: 0 },
    { id: 'dark', name: 'こい', amount: -0.22 },
  ];
  const palette: AllyDrawPaletteColor[] = [];
  for (const shade of shades) {
    for (const el of elements) {
      const base = hexStrToNum(baseColors[el] || '#cccccc');
      const hex = numToHexStr(shadeColorHex(base, shade.amount));
      const n = hexStrToNum(hex);
      palette.push({
        id: `${el}-${shade.id}`, element: el, hex,
        label: `${elementNames[el] || el}（${shade.name}）`,
        r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255,
      });
    }
  }
  const neutrals: Array<{ id: AllyDrawNeutralId; hex: string; name: string }> = [
    { id: 'black', hex: '#2b2540', name: 'くろ' },
    { id: 'white', hex: '#ffffff', name: 'しろ' },
    { id: 'brown', hex: '#8a5a2b', name: 'ちゃいろ' },
    { id: 'pink', hex: '#f28bb4', name: 'ピンク' },
    { id: 'gray', hex: '#8d8d99', name: 'はいいろ' },
  ];
  for (const entry of neutrals) {
    const n = hexStrToNum(entry.hex);
    palette.push({
      id: `neutral-${entry.id}`, element: null, hex: entry.hex, label: entry.name,
      r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255,
    });
  }
  return palette;
}

/** ELEMENT_COLORS が無い環境(テスト等)でも描けるようにする保険の基準色(config.ts と同じ値) */
const ALLY_DRAW_FALLBACK_BASE_COLORS: Record<ElementKey, string> = {
  fire: '#c8361a', water: '#1460b0', nature: '#246e2e', dark: '#5a24a0', light: '#b07800',
};

/** ELEMENT_NAMES が無い環境でも表示できるようにする保険の属性名(config.ts と同じ値) */
const ALLY_DRAW_FALLBACK_ELEMENT_NAMES: Record<ElementKey, string> = {
  fire: '炎', water: '水', nature: '自然', dark: '闇', light: '光',
};

/** 現在のパレット(基準色が変わることはないので一度だけ作る) */
let allyDrawPaletteCache: AllyDrawPaletteColor[] | null = null;
function getAllyDrawPalette(): AllyDrawPaletteColor[] {
  if (!allyDrawPaletteCache) {
    allyDrawPaletteCache = buildAllyDrawPalette(
      (typeof ELEMENT_COLORS !== 'undefined') ? ELEMENT_COLORS : ALLY_DRAW_FALLBACK_BASE_COLORS,
      (typeof ELEMENT_NAMES !== 'undefined') ? ELEMENT_NAMES : ALLY_DRAW_FALLBACK_ELEMENT_NAMES);
  }
  return allyDrawPaletteCache;
}

/** 色IDからパレット色を引く(知らないIDは炎のふつう色に落とす) */
function findAllyDrawPaletteColor(id: AllyDrawColorId): AllyDrawPaletteColor {
  const palette = getAllyDrawPalette();
  return palette.find((c) => c.id === id) || palette.find((c) => c.id === 'fire-normal') || palette[0]!;
}

/** ピクセルの色を一番近いパレット色へ寄せる(パレット所属方式の判定) */
function classifyAllyDrawPalettePixel(r: number, g: number, b: number, palette: AllyDrawPaletteColor[]): AllyDrawPaletteColor {
  let best = palette[0]!;
  let bestDist = Infinity;
  for (const p of palette) {
    const dr = r - p.r, dg = g - p.g, db = b - p.b;
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) { bestDist = dist; best = p; }
  }
  return best;
}

/**
 * 強さの予算に効くインク量。バケツで塗った範囲は、輪郭を描く手間がある
 * 閉じた範囲は50%、1クリックで全面を塗れる端に接する範囲は5%だけ数える。
 * 色シェア(属性判定)と形は全インクで数えるので、ここでは予算だけを割る。
 */
function computeDrawnAllyBudgetInk(totalInk: number, bucketEnclosedSamples: number, bucketEdgeSamples: number): number {
  return Math.max(0, totalInk - bucketEnclosedSamples * 0.5 - bucketEdgeSamples * 0.95);
}

/** 選択中の色・筆・太さの表示文(例「色：炎（うすい）　筆：マーカー　太さ：ふつう」) */
function formatAllyDrawSelectionLabel(): string {
  const color = findAllyDrawPaletteColor(allyDrawState.selectedColor);
  return `色：${color.label} 筆：${ALLY_DRAW_BRUSH_NAMES[allyDrawState.selectedBrush]} 太さ：${ALLY_DRAW_SIZE_NAMES[allyDrawState.selectedSize]}`;
}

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
  // 2026/12/10 追加(実機指摘「お絵かき小屋を開くと戻れない」対応の安全網):
  // 導入は戻るなしで必ず描く形だが、先に仲間を捕まえてパーティが埋まる等で導入が
  // 発火しなかった場合でも、小屋からはじめての仲間を描けるようにしておく。
  // 完了フラグ drawnFirstAlly が立つのは描いて加入したときだけ(onRecruit 経由)
  if (typeof storyFlags === 'undefined' || !storyFlags.drawnFirstAlly) {
    return { available: { requiredStageNo: 0, usedFlag: 'drawnFirstAlly', pendingRevealFlag: 'drawnFirstAllyPendingReveal' }, nextLocked: null };
  }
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
  drawing: false, lastX: 0, lastY: 0, drawnLength: 0, strokeCount: 0,
  selectedColor: 'fire-normal', selectedBrush: 'marker', selectedSize: 'normal',
  canvasScale: 1, bucketEnclosedSamples: 0, bucketEdgeSamples: 0,
};

/** undo/redo のスナップショット。バケツの所有サンプルも一緒に巻き戻す */
interface AllyDrawSnapshot {
  image: ImageData;
  drawnLength: number;
  strokeCount: number;
  bucketSampleClasses: Uint8Array; // 解析サンプル格子ごとのバケツ所有(0=なし/1=閉範囲/2=端接)
}
const allyDrawUndoStack: AllyDrawSnapshot[] = [];
const allyDrawRedoStack: AllyDrawSnapshot[] = [];
/** 解析サンプル格子ごとのバケツ所有。setupAllyDrawCanvas でキャンバスサイズに合わせて作り直す */
let allyDrawBucketSampleClasses = new Uint8Array(0);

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

/**
 * 2026/12/10 追加(実機指摘「お絵かき小屋を開くと戻れない」): 描かずに閉じたときのコールバック。
 * 閉じる場合は加入も使用済みフラグも進めず、onComplete の代わりにこちらを呼ぶ
 * (未指定なら onComplete を呼ぶ。小屋側の onComplete はセーブとラベル更新だけなので安全)。
 */
let allyDrawOnCancel: (() => void) | null = null;

/**
 * 2026/12/25修正(周AY): このイベントで加入が確定したか。誕生リビール表示中は
 * 完成処理のPromiseが解決して「できた！」のロックが外れるため、リビールや
 * 会話の途中で例外・再タップがあっても2体目を作らないための印。
 * startCharacterDrawEvent()で毎回戻す。
 */
let allyDrawRecruitedThisEvent = false;
/**
 * 2026/12/26追加(周CV): セーブ置き換えでお絵かきを畳んだ世代。AI生成の
 * 遅延応答・誕生リビールのタイマー・紹介会話の完了が、置き換え後の
 * 冒険へ加入・使用済みフラグ・完了処理を持ち込まないよう照合する。
 */
let allyDrawEventGeneration = 0;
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
      role: 'buff', name: 'カラフル・エール', atkBuffMult: 1.18, critBuffPct: 0.06,
      buffTurns: 2, target: 'all', mpCost: 10, effectElement,
      motion: 'buff', desc: 'いろんな色の力で、味方全員のこうげきりょくと会心率を2ターン上げる', // 2026/12/25修正(周AL): atkBuff+critBuffなのに「応援する」だけだった
    };
  }
  if (aspect >= 1.3) {
    return {
      role: 'attack', name: 'ひろがるラクガキ', dmgMult: 1.05, aoe: true,
      mpCost: 10, effectElement, motion: 'smash', desc: '横に広い絵から、てき全体へ広がる攻撃',
    };
  }
  if (aspect <= 0.72 || primaryShare >= 0.7) {
    return {
      role: 'attack', name: 'するどいラクガキ', dmgMult: 1.35, critChance: 0.14,
      mpCost: 10, effectElement, motion: 'slash', desc: '細く鋭い絵で、てき1体に会心を狙う一撃',
    };
  }
  if (strokeCount >= 4) {
    return {
      role: 'attack', name: 'からみつきラクガキ', dmgMult: 1.05, bindTarget: true, hitRate: 0.85,
      mpCost: 9, effectElement, motion: 'jump', desc: 'たくさんの線で、てき1体の動きを止める',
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
 * 2026/12/09 追加: かざり色だけで描かれた絵(属性インクが0)は、色判定では
 * 属性が決まらないため、AI属性があればそれを採用する(AIが無い場合は
 * 解析側のフォールバック属性=平均距離が最小の属性が dom.primary に入る)。
 */
function pickDrawnAllyElement(
  dom: { primary: ElementKey; secondary: ElementKey | null; elementInk?: number },
  aiElement: ElementKey | null,
): { primary: ElementKey; secondary: ElementKey | null } {
  if (dom.elementInk === 0 && aiElement) return { primary: aiElement, secondary: null };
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
        role: 'buff', name: 'カラフル・エール', atkBuffMult: 1.18, critBuffPct: 0.06,
        buffTurns: 2, target: 'all', mpCost: 10, effectElement,
        motion: 'buff', desc: 'いろんな色の力で、味方全員のこうげきりょくと会心率を2ターン上げる', // 2026/12/25修正(周AL): atkBuff+critBuffなのに「応援する」だけだった
      };
    case 'debuff':
      if (strokeCount >= 4) {
        return {
          role: 'debuff', name: 'からみつきラクガキ', bindTarget: true, hitRate: 0.85,
          target: 'single', mpCost: 9, effectElement, motion: 'debuff',
          desc: 'たくさんの線で、てき1体の動きを止める',
        };
      }
      return {
        role: 'debuff', name: 'にじみラクガキ', atkDebuffMult: 0.75, debuffTurns: 2, hitRate: 0.85,
        target: 'single', mpCost: 9, effectElement, motion: 'debuff',
        desc: 'にじんだ絵の力で、てき1体のこうげきりょくを2ターン下げる',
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
          mpCost: 10, effectElement, motion: 'smash', desc: '横に広い絵から、てき全体へ広がる攻撃',
        };
      }
      if (aspect <= 0.72 || primaryShare >= 0.7) {
        return {
          role: 'attack', name: 'するどいラクガキ', dmgMult: 1.35, critChance: 0.14,
          mpCost: 10, effectElement, motion: 'slash', desc: '細く鋭い絵で、てき1体に会心を狙う一撃',
        };
      }
      if (strokeCount >= 4) {
        return {
          role: 'attack', name: 'からみつきラクガキ', dmgMult: 1.05, bindTarget: true, hitRate: 0.85,
          mpCost: 9, effectElement, motion: 'jump', desc: 'たくさんの線で、てき1体の動きを止める',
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

/**
 * 本物のタケオ/桜餅と表示上ごっちゃになる予約名か。
 * 2026/12/26修正(周DV): 手入力だけでなく、AIが付けた名前にも同じ判定を
 * 使う。以前は手入力だけ弾いていたため、名前を空欄にしてAIに任せると
 * 「タケオ」というお絵かき味方が生まれ得た(旧名スイートポテトも同じ)。
 */
function isReservedDrawnAllyName(name: string): boolean {
  return name === 'タケオ' || name === '桜餅' || name === 'スイートポテト';
}

/** 16進数カラーを指定量だけ明るく(正)/暗く(負)する。amtは-1〜1程度を想定 */
function shadeColorHex(hex: number, amt: number): number {
  const r = Math.max(0, Math.min(255, ((hex >> 16) & 255) + Math.round(255 * amt)));
  const g = Math.max(0, Math.min(255, ((hex >> 8) & 255) + Math.round(255 * amt)));
  const b = Math.max(0, Math.min(255, (hex & 255) + Math.round(255 * amt)));
  return (r << 16) | (g << 8) | b;
}

/** 解析のサンプル間引き幅。内部解像度が上がってもサンプル数が変わらないよう倍率に応じて伸ばす */
function getAllyDrawSampleStride(canvas: HTMLCanvasElement): number {
  const datasetScale = Number((canvas as any).dataset?.drawScale);
  const stateScale = (typeof allyDrawState !== 'undefined') ? allyDrawState.canvasScale : 1;
  const scale = (datasetScale > 0 ? datasetScale : stateScale) || 1;
  return Math.max(1, Math.round(ALLY_DRAW_SAMPLE_STRIDE * scale));
}

/** バケツ所有サンプルの数え上げ(閉範囲/端接)。格子が合わない場合は0にする */
function countAllyDrawBucketSamples(width: number, height: number, stride: number): { enclosed: number; edge: number } {
  if (typeof allyDrawBucketSampleClasses === 'undefined') return { enclosed: 0, edge: 0 };
  const gridW = Math.ceil(width / stride), gridH = Math.ceil(height / stride);
  if (allyDrawBucketSampleClasses.length !== gridW * gridH) return { enclosed: 0, edge: 0 };
  let enclosed = 0, edge = 0;
  for (let i = 0; i < allyDrawBucketSampleClasses.length; i++) {
    if (allyDrawBucketSampleClasses[i] === 1) enclosed++;
    else if (allyDrawBucketSampleClasses[i] === 2) edge++;
  }
  return { enclosed, edge };
}

/**
 * キャンバスに描かれたピクセルを間引いてサンプリングし、色ごとの塗り数と描画範囲を集計する。
 * 2026/12/09 変更: 属性判定はパレット所属方式(20色のうち一番近い色の属性で数える。
 * かざり色は属性に数えない)。塗り量・形・描画範囲はかざり色を含む全インクで数え、
 * 属性シェアは属性インクの中で計算する。属性インクが0の絵のために、全インクの
 * 平均距離が最小の属性を fallbackElement として併せて返す。
 */
function analyzeAllyCanvas(canvas: HTMLCanvasElement): {
  totalInk: number; counts: Record<ElementKey, number>;
  elementInk: number; neutralInk: number; fallbackElement: ElementKey;
  minX: number; maxX: number; minY: number; maxY: number; sampleArea: number;
  stride: number; bucketEnclosedSamples: number; bucketEdgeSamples: number; budgetInk: number;
} {
  const counts: Record<ElementKey, number> = { fire: 0, water: 0, nature: 0, dark: 0, light: 0 };
  const empty = {
    totalInk: 0, counts, elementInk: 0, neutralInk: 0, fallbackElement: 'fire' as ElementKey,
    minX: 0, maxX: 0, minY: 0, maxY: 0, sampleArea: 1, stride: ALLY_DRAW_SAMPLE_STRIDE,
    bucketEnclosedSamples: 0, bucketEdgeSamples: 0, budgetInk: 0,
  };
  const ctx = canvas.getContext('2d');
  if (!ctx) return empty;

  const elements: ElementKey[] = ['fire', 'water', 'nature', 'dark', 'light'];
  const palette = getAllyDrawPalette();
  // フォールバック属性の判定用に、属性ごとの基準色(ふつう色)への距離も集める
  const baseColors = elements.map((el) => palette.find((c) => c.id === `${el}-normal`) || palette[0]!);
  const distSums: Record<ElementKey, number> = { fire: 0, water: 0, nature: 0, dark: 0, light: 0 };

  const { width, height } = canvas;
  const stride = getAllyDrawSampleStride(canvas);
  const img = ctx.getImageData(0, 0, width, height).data;
  let totalInk = 0;
  let elementInk = 0;
  let neutralInk = 0;
  let minX = width, maxX = 0, minY = height, maxY = 0;
  let sampled = 0;

  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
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
      const nearest = classifyAllyDrawPalettePixel(r, g, b, palette);
      if (nearest.element) { counts[nearest.element] += 1; elementInk++; }
      else neutralInk++;
      for (let k = 0; k < elements.length; k++) {
        const bc = baseColors[k]!;
        const dr = r - bc.r, dg = g - bc.g, db = b - bc.b;
        distSums[elements[k]!] += Math.sqrt(dr * dr + dg * dg + db * db);
      }
    }
  }
  let fallbackElement: ElementKey = 'fire';
  if (totalInk > 0) {
    let bestAvg = Infinity;
    for (const el of elements) {
      const avg = distSums[el] / totalInk;
      if (avg < bestAvg) { bestAvg = avg; fallbackElement = el; }
    }
  }
  const bucket = countAllyDrawBucketSamples(width, height, stride);
  if (typeof allyDrawState !== 'undefined') {
    allyDrawState.bucketEnclosedSamples = bucket.enclosed;
    allyDrawState.bucketEdgeSamples = bucket.edge;
  }
  return {
    totalInk, counts, elementInk, neutralInk, fallbackElement,
    minX, maxX, minY, maxY, sampleArea: Math.max(1, sampled), stride,
    bucketEnclosedSamples: bucket.enclosed, bucketEdgeSamples: bucket.edge,
    budgetInk: computeDrawnAllyBudgetInk(totalInk, bucket.enclosed, bucket.edge),
  };
}

/**
 * 色ごとの集計から、主属性・副属性(あれば)とそれぞれのシェアを決める。
 * シェアは属性インク(elementInk)の中で計算する(かざり色は分母に入れない)。
 * 属性インクが0の場合は fallbackPrimary(平均距離が最小の属性)を主属性にする。
 */
function pickDominantElements(
  counts: Record<ElementKey, number>,
  elementInk: number,
  fallbackPrimary: ElementKey = 'fire',
): {
  primary: ElementKey; secondary: ElementKey | null; primaryShare: number; elementInk: number;
} {
  const order: ElementKey[] = ['fire', 'water', 'nature', 'dark', 'light'];
  const entries = order.map((el) => ({ el, n: counts[el] })).sort((a, b) => b.n - a.n);
  const first = entries[0]!;
  const second = entries[1];
  const primaryShare = elementInk > 0 ? first.n / elementInk : 0;
  const secondaryShare = (second && elementInk > 0) ? second.n / elementInk : 0;
  return {
    primary: first.n > 0 ? first.el : fallbackPrimary,
    secondary: (second && secondaryShare >= ALLY_DRAW_SECONDARY_MIN_SHARE) ? second.el : null,
    primaryShare,
    elementInk,
  };
}

/**
 * バケツの塗りつぶし。クリック点の色(透明含む)と色距離が近い範囲を4方向に広げて塗る。
 * 色距離は生のRGBと透明度込みの見た目の両方で見て、アンチエイリアスの縁は跨ぐが
 * 線の芯(不透明に近い部分)は跨がない。塗り色は不透明で塗る。
 * 塗った範囲がキャンバス端に接するかも返す(予算インクの効きを分けるため)。
 */
function floodFillAllyDrawPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  fill: { r: number; g: number; b: number },
  tolerance: number,
): { filled: Uint8Array; pixelCount: number; touchesEdge: boolean; changed: boolean } {
  const filled = new Uint8Array(width * height);
  const sx = Math.max(0, Math.min(width - 1, Math.floor(startX)));
  const sy = Math.max(0, Math.min(height - 1, Math.floor(startY)));
  const si = (sy * width + sx) * 4;
  const tr = data[si] ?? 0, tg = data[si + 1] ?? 0, tb = data[si + 2] ?? 0, ta = data[si + 3] ?? 0;
  // すでに塗り色そのものなら何もしない(undoやストローク数を増やさない)
  if (tr === fill.r && tg === fill.g && tb === fill.b && ta === 255) {
    return { filled, pixelCount: 0, touchesEdge: false, changed: false };
  }
  const tol2 = tolerance * tolerance;
  // 色の近さは2通りで見る: 生のRGBが近い(同じ色で濃さだけ違う重なりを跨ぐ)、
  // または透明度込みの見た目(プリマルチプライ)が近い(透明と薄い縁を跨ぐ)。
  const tpr = tr * ta / 255, tpg = tg * ta / 255, tpb = tb * ta / 255;
  const matches = (idx: number): boolean => {
    const i = idx * 4;
    const r = data[i] ?? 0, g = data[i + 1] ?? 0, b = data[i + 2] ?? 0, a = data[i + 3] ?? 0;
    const dr = r - tr, dg = g - tg, db = b - tb;
    if (dr * dr + dg * dg + db * db <= tol2) return true;
    const dpr = r * a / 255 - tpr, dpg = g * a / 255 - tpg, dpb = b * a / 255 - tpb;
    const da = (a - ta) * 0.35;
    return dpr * dpr + dpg * dpg + dpb * dpb + da * da <= tol2;
  };
  let pixelCount = 0;
  let touchesEdge = false;
  const stack: number[] = [sy * width + sx];
  filled[sy * width + sx] = 1;
  while (stack.length > 0) {
    const idx = stack.pop()!;
    pixelCount++;
    const x = idx % width, y = Math.floor(idx / width);
    if (x === 0 || y === 0 || x === width - 1 || y === height - 1) touchesEdge = true;
    if (x > 0 && !filled[idx - 1] && matches(idx - 1)) { filled[idx - 1] = 1; stack.push(idx - 1); }
    if (x < width - 1 && !filled[idx + 1] && matches(idx + 1)) { filled[idx + 1] = 1; stack.push(idx + 1); }
    if (y > 0 && !filled[idx - width] && matches(idx - width)) { filled[idx - width] = 1; stack.push(idx - width); }
    if (y < height - 1 && !filled[idx + width] && matches(idx + width)) { filled[idx + width] = 1; stack.push(idx + width); }
  }
  for (let idx = 0; idx < filled.length; idx++) {
    if (!filled[idx]) continue;
    const i = idx * 4;
    data[i] = fill.r; data[i + 1] = fill.g; data[i + 2] = fill.b; data[i + 3] = 255;
  }
  return { filled, pixelCount, touchesEdge, changed: pixelCount > 0 };
}

/** バケツで塗った範囲を解析サンプル格子の所有として記録する(予算インクの割引対象) */
function markAllyDrawBucketSamples(filled: Uint8Array, width: number, height: number, stride: number, touchesEdge: boolean): void {
  const gridW = Math.ceil(width / stride), gridH = Math.ceil(height / stride);
  if (allyDrawBucketSampleClasses.length !== gridW * gridH) {
    allyDrawBucketSampleClasses = new Uint8Array(gridW * gridH);
  }
  const cls = touchesEdge ? 2 : 1;
  for (let gy = 0; gy < gridH; gy++) {
    for (let gx = 0; gx < gridW; gx++) {
      const x = gx * stride, y = gy * stride;
      if (x < width && y < height && filled[y * width + x]) {
        allyDrawBucketSampleClasses[gy * gridW + gx] = cls;
      }
    }
  }
}

/**
 * 筆・けしゴムで上書きされた範囲のバケツ所有を外す(上書き分は通常のインクとして数える)。
 * 座標は表示px(描画座標)、半径も表示pxで受け取り、内部解像度へ換算して判定する。
 */
function clearAllyDrawBucketSamplesAlongSegment(
  canvas: HTMLCanvasElement,
  x1: number, y1: number, x2: number, y2: number,
  radiusCss: number,
): void {
  const stride = getAllyDrawSampleStride(canvas);
  const gridW = Math.ceil(canvas.width / stride), gridH = Math.ceil(canvas.height / stride);
  if (allyDrawBucketSampleClasses.length !== gridW * gridH) return;
  const scale = allyDrawState.canvasScale || 1;
  const ax = x1 * scale, ay = y1 * scale, bx = x2 * scale, by = y2 * scale;
  const radius = Math.max(1, radiusCss * scale);
  const minGx = Math.max(0, Math.floor((Math.min(ax, bx) - radius) / stride));
  const maxGx = Math.min(gridW - 1, Math.floor((Math.max(ax, bx) + radius) / stride));
  const minGy = Math.max(0, Math.floor((Math.min(ay, by) - radius) / stride));
  const maxGy = Math.min(gridH - 1, Math.floor((Math.max(ay, by) + radius) / stride));
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  for (let gy = minGy; gy <= maxGy; gy++) {
    for (let gx = minGx; gx <= maxGx; gx++) {
      const px = gx * stride, py = gy * stride;
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
      const cx = ax + dx * t, cy = ay + dy * t;
      if (Math.hypot(px - cx, py - cy) <= radius) {
        allyDrawBucketSampleClasses[gy * gridW + gx] = 0;
      }
    }
  }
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
      console.warn('[character-draw] 描いた絵の3D化に失敗（従来の見た目のまま表示します）:', e);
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
  // 解析は間引き(表示3px刻み)なので、線の端が欠けないよう余裕をもたせる(内部解像度の倍率に合わせる)
  const margin = Math.round(8 * (allyDrawState.canvasScale || 1));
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
  g.imageSmoothingQuality = 'high'; // 高解像度キャンバスから縮めるので、線が潰れないよう高品質に縮小する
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
  // 2026/12/15 夜間点検: ステッカー余白まで寸法に入り、帽子・ブーツ・影・
  // オーラが絵本体からずれていた。箱は絵本体の矩形(下端0)にする。
  if (geo.boundingBox) {
    geo.boundingBox.min.set(-art.w * sc / 2, 0, geo.boundingBox.min.z);
    geo.boundingBox.max.set(art.w * sc / 2, art.h * sc, geo.boundingBox.max.z);
  }
  geo.computeBoundingSphere();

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
  const parentYawQ = new THREE.Quaternion(), worldQ = new THREE.Quaternion();
  const wp = new THREE.Vector3(), ws = new THREE.Vector3(), cp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const fwd = new THREE.Vector3();
  mesh.onBeforeRender = (_renderer: any, _scene: any, camera: any) => {
    const parent = mesh.parent;
    if (!parent) return;
    parent.matrixWorld.decompose(wp, pq, ws);
    cp.setFromMatrixPosition(camera.matrixWorld);
    yawQ.setFromAxisAngle(up, Math.atan2(cp.x - wp.x, cp.z - wp.z));
    // 2026/12/15 夜間点検: 親の回転を全部打ち消すと、歩行の傾き・被弾の
    // のけぞり・支援の回転で絵だけ直立し、装備・手足と分離して見えた。
    // 親の yaw だけをカメラ向きへ置換し、pitch/roll は残す。
    fwd.set(0, 0, 1).applyQuaternion(pq);
    parentYawQ.setFromAxisAngle(up, Math.atan2(fwd.x, fwd.z));
    worldQ.copy(yawQ).multiply(parentYawQ.invert()).multiply(pq);
    q.copy(pq).invert().multiply(worldQ);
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
  // 2026/12/16 修正(モーション点検ループ41): material.dispose() は
  // テクスチャを解放しない。同系統の破棄漏れを再発させないよう形状・
  // 素材・テクスチャを集めてから破棄する(ブロブの共有素材など同一
  // モデル内の共有は二重破棄しない)
  const geometries = new Set<any>();
  const materials = new Set<any>();
  const textures = new Set<any>();
  o.traverse((n: any) => {
    if (n.geometry) geometries.add(n.geometry);
    if (!n.material) return;
    (Array.isArray(n.material) ? n.material : [n.material]).forEach((m: any) => {
      if (!m) return;
      materials.add(m);
      Object.values(m).forEach((value: any) => {
        if (value && value.isTexture) textures.add(value);
      });
    });
  });
  geometries.forEach((geometry: any) => geometry.dispose?.());
  textures.forEach((texture: any) => texture.dispose?.());
  materials.forEach((material: any) => material.dispose?.());
}

/**
 * 描いた仲間の3Dモデルを作る。描いた絵が準備できていればそれをふくらませて使い、
 * 絵を持たない旧セーブの仲間、またはロード直後でまだ絵のデコードが終わっていない間は
 * 従来のブロブの見た目にする(後者は準備ができ次第、同じGroupの中身を絵に差し替える)。
 * Math.random()は使わない(見た目が呼ぶたびに変わらないように)。
 */
function buildDrawnAllyModel(visual: DrawnAllyVisual): any {
  const g = new THREE.Group();
  // 2026/12/15 夜間点検: 名前だけで手足・武器を後付けされ、戦闘・図鑑だけ
  // 見た目が変わっていた。描いた味方は既存パーツだけ使う印を付ける。
  g.userData.isDrawnAllyModel = true;
  const url = visual.imageDataUrl;
  if (!isSafeDrawnAllyDataUrl(url)) {
    const blob = buildDrawnAllyBlobModel(visual);
    g.add(blob);
    g.userData.armL = blob.userData.armL; g.userData.armR = blob.userData.armR;
    g.userData.legL = blob.userData.legL; g.userData.legR = blob.userData.legR;
    return g;
  }
  const art = getDrawnAllyArt(url);
  if (art) { attachDrawnAllyArt(g, art); return g; }
  const fallback = buildDrawnAllyBlobModel(visual);
  g.add(fallback);
  g.userData.armL = fallback.userData.armL; g.userData.armR = fallback.userData.armR;
  g.userData.legL = fallback.userData.legL; g.userData.legR = fallback.userData.legR;
  requestDrawnAllyArt(url, (ready) => {
    // 差し替え済み・破棄済みのGroupへ後から付けない(テクスチャ漏れ防止)
    if (fallback.parent !== g || g.userData.drawnArtAttached) return;
    g.remove(fallback); disposeDrawnAllyObject(fallback);
    // ブロブ基準で付いた手足登録・顔パーツ参照は絵では使えないので外す
    delete g.userData.armL; delete g.userData.armR;
    delete g.userData.legL; delete g.userData.legR;
    delete g.userData.faceParts; delete g.userData.motionParts;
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
  // 既存の手足球は肩・股のピボットに包んで登録する(歩行・待機で振れるように。
  // 登録が無いと戦闘で別セットが後付けされ二重になっていた)
  const limbPivots: any[] = [];
  [[-0.4, 0.16], [0.4, 0.16]].forEach(([x, y]) => {
    const pivot = new THREE.Group();
    pivot.position.set(x! * aspect * sizeMult, (y! + 0.14) * sizeMult, 0);
    const arm = new THREE.Mesh(new THREE.SphereGeometry(0.14 * sizeMult, 8, 8), limbMat);
    arm.position.set(0, -0.14 * sizeMult, 0);
    pivot.add(arm); g.add(pivot); limbPivots.push(pivot);
  });
  [[-0.2, 0.05], [0.2, 0.05]].forEach(([x, y]) => {
    const pivot = new THREE.Group();
    pivot.position.set(x! * aspect * sizeMult, (y! + 0.15) * sizeMult, 0);
    const leg = new THREE.Mesh(new THREE.SphereGeometry(0.15 * sizeMult, 8, 8), limbMat);
    leg.position.set(0, -0.15 * sizeMult, 0);
    pivot.add(leg); g.add(pivot); limbPivots.push(pivot);
  });
  g.userData.armL = limbPivots[0]; g.userData.armR = limbPivots[1];
  g.userData.legL = limbPivots[2]; g.userData.legR = limbPivots[3];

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
  // ボタンは「ラベル+説明」の2段構造。名前はラベルに残し、状態は説明文で伝える
  // (2026/12/10 UI点検: 長い状態文をラベルに入れると折り返して読みにくかった)
  const labelEl = btn.querySelector<HTMLElement>('.menu-btn-label');
  const descEl = btn.querySelector<HTMLElement>('.menu-btn-desc');
  const setLabel = (text: string) => {
    if (labelEl) labelEl.textContent = text; else btn.textContent = text;
  };
  const setDesc = (text: string) => {
    if (descEl) descEl.textContent = text;
  };
  const status = getAllyDrawHutStatus();
  setLabel('おえかき小屋');
  if (status.available) {
    setDesc('仲間を描いて増やす');
    btn.classList.remove('locked');
  } else if (status.nextLocked) {
    setDesc(`ステージ${status.nextLocked.requiredStageNo}クリアで解放`);
    btn.classList.add('locked');
  } else {
    setDesc('思いつく子は描ききった');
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
  // 縦持ち中はCSS演出が一時停止するので、クラス外しも保留タイマーで待つ
  // (通常タイマーだとゲート裏で1700msが尽き、横復帰時に演出が途中で消えた)
  const scheduleRevealHeld = (window as any).scheduleHeldTimeout;
  if (typeof scheduleRevealHeld === 'function') scheduleRevealHeld(() => btn.classList.remove('reveal'), 1700);
  else setTimeout(() => btn.classList.remove('reveal'), 1700);
}
window.playAllyDrawHutRevealIfPending = playAllyDrawHutRevealIfPending;

/**
 * ally-draw-canvasの内部解像度を表示サイズ×倍率(devicePixelRatio、上限2)に合わせ直し、
 * 描画コンテキストを返す。描画座標は表示pxのまま使えるよう、変換行列に倍率を掛けておく。
 */
function setupAllyDrawCanvas(): CanvasRenderingContext2D | null {
  const canvas = document.getElementById('ally-draw-canvas') as HTMLCanvasElement | null;
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // 先にモーダルを表示してからサイズを測る(display:noneのまま測ると0x0になる)
  const rect = canvas.getBoundingClientRect();
  const cssWidth = Math.max(1, rect.width);
  const cssHeight = Math.max(1, rect.height);
  const scale = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
  allyDrawState.canvasScale = scale;
  canvas.width = Math.max(1, Math.round(cssWidth * scale));
  canvas.height = Math.max(1, Math.round(cssHeight * scale));
  if (canvas.dataset) canvas.dataset.drawScale = String(scale);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, cssWidth, cssHeight);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // バケツ所有サンプルの格子も新しいサイズで作り直す
  const stride = getAllyDrawSampleStride(canvas);
  allyDrawBucketSampleClasses = new Uint8Array(Math.ceil(canvas.width / stride) * Math.ceil(canvas.height / stride));
  allyDrawState.bucketEnclosedSamples = 0;
  allyDrawState.bucketEdgeSamples = 0;
  applyAllyDrawBrush(ctx);
  return ctx;
}

/** 選択中の筆・色・太さを描画コンテキストへ反映する(けしゴムは destination-out で消す) */
function applyAllyDrawBrush(ctx: CanvasRenderingContext2D): void {
  const brush = ALLY_DRAW_BRUSHES[allyDrawState.selectedBrush];
  const factor = ALLY_DRAW_SIZE_FACTORS[allyDrawState.selectedSize];
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1, brush.width * factor);
  ctx.globalAlpha = brush.alpha;
  ctx.globalCompositeOperation = allyDrawState.selectedBrush === 'eraser' ? 'destination-out' : 'source-over';
  ctx.strokeStyle = findAllyDrawPaletteColor(allyDrawState.selectedColor).hex;
  ctx.shadowBlur = allyDrawState.selectedBrush === 'crayon' ? 1.5 : 0;
  ctx.shadowColor = ctx.strokeStyle;
}

/** 筆・けしゴムの跡が届く半径(表示px)。バケツ所有サンプルの解除範囲にも使う */
function getAllyDrawMarkRadius(): number {
  const factor = ALLY_DRAW_SIZE_FACTORS[allyDrawState.selectedSize];
  if (allyDrawState.selectedBrush === 'stamp') return 11 * factor;
  if (allyDrawState.selectedBrush === 'spray') return 12 * factor;
  return (ALLY_DRAW_BRUSHES[allyDrawState.selectedBrush].width * factor) / 2;
}

function drawAllyBrushMark(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  const brush = allyDrawState.selectedBrush;
  const factor = ALLY_DRAW_SIZE_FACTORS[allyDrawState.selectedSize];
  if (brush === 'stamp') {
    ctx.save();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 4;
      const r = (i % 2 === 0 ? 11 : 5) * factor;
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
      const a = (i * 2.399) % (Math.PI * 2), r = ((i % 4) * 3.2 + 1) * factor;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, 1.4 * factor, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore(); applyAllyDrawBrush(ctx); return;
  }
  if (brush === 'eraser') {
    // クリックだけでも消えるよう、線に加えて丸い跡も消す
    ctx.lineTo(x, y); ctx.stroke();
    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.beginPath(); ctx.arc(x, y, Math.max(1, ctx.lineWidth / 2), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    applyAllyDrawBrush(ctx);
    ctx.beginPath(); ctx.moveTo(x, y);
    return;
  }
  ctx.lineTo(x, y); ctx.stroke();
}

/** キャンバス全体を消す(変換行列を一時的に外して確実に全消しする) */
function clearAllyDrawCanvas(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
  applyAllyDrawBrush(ctx);
}

/** 現在のキャンバス状態のスナップショットを取る(取れない環境では null) */
function takeAllyDrawSnapshot(canvas: HTMLCanvasElement): AllyDrawSnapshot | null {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width <= 0 || canvas.height <= 0 || typeof ctx.getImageData !== 'function') return null;
  try {
    return {
      image: ctx.getImageData(0, 0, canvas.width, canvas.height),
      drawnLength: allyDrawState.drawnLength,
      strokeCount: allyDrawState.strokeCount,
      bucketSampleClasses: allyDrawBucketSampleClasses.slice(),
    };
  } catch (e) {
    return null; // canvasが利用できない環境では戻る機能だけ無効
  }
}

/** undo/redo ボタンの有効・無効をスタックの状態に合わせる */
function updateAllyDrawUndoButtons(): void {
  const undo = document.getElementById('btn-ally-draw-undo') as HTMLButtonElement | null;
  if (undo) undo.disabled = allyDrawUndoStack.length === 0;
  const redo = document.getElementById('btn-ally-draw-redo') as HTMLButtonElement | null;
  if (redo) redo.disabled = allyDrawRedoStack.length === 0;
}

/** スナップショットの保持上限。内部解像度が高いときはメモリを圧迫しないよう少なめにする */
function getAllyDrawSnapshotLimit(canvas: HTMLCanvasElement): number {
  return canvas.width * canvas.height > 600000 ? 8 : 20;
}

/** 操作の直前の状態を undo スタックへ積む(新しい操作が始まるので redo は破棄する) */
function saveAllyDrawUndoPoint(canvas: HTMLCanvasElement): void {
  const snapshot = takeAllyDrawSnapshot(canvas);
  if (snapshot) {
    allyDrawUndoStack.push(snapshot);
    while (allyDrawUndoStack.length > getAllyDrawSnapshotLimit(canvas)) allyDrawUndoStack.shift();
  }
  allyDrawRedoStack.length = 0;
  updateAllyDrawUndoButtons();
}

/** スナップショットをキャンバスと状態へ戻す */
function restoreAllyDrawSnapshot(canvas: HTMLCanvasElement, snapshot: AllyDrawSnapshot): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.putImageData(snapshot.image, 0, 0);
  allyDrawState.drawnLength = snapshot.drawnLength;
  allyDrawState.strokeCount = snapshot.strokeCount;
  allyDrawBucketSampleClasses = snapshot.bucketSampleClasses.slice();
  updateAllyDrawUndoButtons();
  refreshAllyDrawHintAfterStroke();
}

function undoAllyDraw(): void {
  const canvas = document.getElementById('ally-draw-canvas') as HTMLCanvasElement | null;
  const snapshot = allyDrawUndoStack.pop();
  if (!canvas || !snapshot) return;
  const current = takeAllyDrawSnapshot(canvas);
  if (current) {
    allyDrawRedoStack.push(current);
    while (allyDrawRedoStack.length > getAllyDrawSnapshotLimit(canvas)) allyDrawRedoStack.shift();
  }
  restoreAllyDrawSnapshot(canvas, snapshot);
}

function redoAllyDraw(): void {
  const canvas = document.getElementById('ally-draw-canvas') as HTMLCanvasElement | null;
  const snapshot = allyDrawRedoStack.pop();
  if (!canvas || !snapshot) return;
  const current = takeAllyDrawSnapshot(canvas);
  if (current) {
    allyDrawUndoStack.push(current);
    while (allyDrawUndoStack.length > getAllyDrawSnapshotLimit(canvas)) allyDrawUndoStack.shift();
  }
  restoreAllyDrawSnapshot(canvas, snapshot);
}

/**
 * バケツでクリック点を塗る。塗れた場合だけ undo ポイントを取り、ストローク数を1増やす。
 * 座標は表示pxで受け取り、内部解像度のピクセルへ換算する。
 */
function applyAllyDrawBucket(canvas: HTMLCanvasElement, cssX: number, cssY: number): boolean {
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof ctx.getImageData !== 'function') return false;
  const scale = allyDrawState.canvasScale || 1;
  const color = findAllyDrawPaletteColor(allyDrawState.selectedColor);
  let image: ImageData;
  try {
    image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  } catch (e) {
    return false;
  }
  const result = floodFillAllyDrawPixels(
    image.data, canvas.width, canvas.height,
    cssX * scale, cssY * scale,
    { r: color.r, g: color.g, b: color.b },
    ALLY_DRAW_BUCKET_TOLERANCE,
  );
  if (!result.changed) return false;
  saveAllyDrawUndoPoint(canvas); // 塗る前の状態へ戻れるようにする
  ctx.putImageData(image, 0, 0);
  markAllyDrawBucketSamples(result.filled, canvas.width, canvas.height, getAllyDrawSampleStride(canvas), result.touchesEdge);
  allyDrawState.strokeCount += 1; // 線を引く行為として数える(トゲ数・束縛判定に効く)
  return true;
}

function posFromAllyDrawEvent(canvas: HTMLCanvasElement, ev: PointerEvent): { x: number; y: number } {
  const r = canvas.getBoundingClientRect();
  // 描画座標は表示px(変換行列が内部解像度への換算を持つ)。描画中に表示サイズが
  // 変わる(端末回転・ウィンドウリサイズ)と線が指からずれるため、setup時点の
  // 表示サイズ(canvas.width / 倍率)との比率で補正する。
  const scale = allyDrawState.canvasScale || 1;
  const setupCssWidth = canvas.width / scale;
  const setupCssHeight = canvas.height / scale;
  const sx = r.width > 0 ? setupCssWidth / r.width : 1;
  const sy = r.height > 0 ? setupCssHeight / r.height : 1;
  return { x: (ev.clientX - r.left) * sx, y: (ev.clientY - r.top) * sy };
}

/** 選択中の色・筆・太さのラベルとボタンの選択状態を現在の状態に合わせる */
function updateAllyDrawSelectionUI(): void {
  document.querySelectorAll('.ally-draw-swatch').forEach((btn) => {
    btn.classList.toggle('selected', (btn as HTMLElement).dataset.color === allyDrawState.selectedColor);
  });
  document.querySelectorAll('.ally-draw-brush').forEach((btn) => {
    btn.classList.toggle('selected', (btn as HTMLElement).dataset.brush === allyDrawState.selectedBrush);
  });
  document.querySelectorAll('.ally-draw-size').forEach((btn) => {
    btn.classList.toggle('selected', (btn as HTMLElement).dataset.size === allyDrawState.selectedSize);
  });
  const labelEl = document.getElementById('ally-draw-element-label');
  if (labelEl) labelEl.textContent = formatAllyDrawSelectionLabel();
}

function updateAllyDrawHint(): void {
  const hintEl = document.getElementById('ally-draw-hint');
  if (!hintEl) return;
  hintEl.textContent = (allyDrawState.drawnLength < ALLY_DRAW_MIN_LENGTH)
    ? '色を選んで、キャンバスに描いてみよう（いろんな色を使ってもいいよ）'
    : 'いい感じ！「できた！」を押して完成させよう';
}

/**
 * ストロークが終わったタイミングで、実際に残っているインクを見てヒントを合わせる。
 * けしゴムで消し切ったのに「いい感じ！」のままにならないようにする
 * (描画中は軽い drawnLength 判定のままにして、解析は区切りでだけ行う)。
 */
function refreshAllyDrawHintAfterStroke(): void {
  const canvas = document.getElementById('ally-draw-canvas') as HTMLCanvasElement | null;
  const hintEl = document.getElementById('ally-draw-hint');
  if (!canvas || !hintEl) { updateAllyDrawHint(); return; }
  if (allyDrawState.drawnLength >= ALLY_DRAW_MIN_LENGTH && analyzeAllyCanvas(canvas).totalInk < ALLY_DRAW_MIN_INK_SAMPLES) {
    hintEl.textContent = 'なにか書こう！もう少し描いてみよう';
    return;
  }
  updateAllyDrawHint();
}

/**
 * お絵かきイベントを開始する(island-scene.tsから呼ばれる)。
 * @param onComplete - 仲間がパーティに加入し、モーダルが閉じたあとに呼ばれる
 * @param onCancel - 描かずに閉じたときに呼ばれる(未指定なら onComplete を呼ぶ)
 * @param allowClose - 描かずに閉じられるか。導入(はじめての仲間)は戻るなしの現行どおり false
 *                     (2026/12/10 ユーザー決定)。通常の小屋は true
 */
function startCharacterDrawEvent(onComplete: () => void, onRecruit?: () => void, onCancel?: () => void, allowClose: boolean = true): void {
  const modal = document.getElementById('ally-draw-modal');
  if (!modal) { onComplete(); return; } // モーダルが無い環境では機能自体をスキップする
  // 2026/12/25修正(周AY): 表示中(AI評価待ち・誕生リビール含む)に再開始すると
  // 完了/加入コールバックが差し替わり、前の絵の加入が別のチャージを消費し得た
  if (modal.classList.contains('show')) return;
  allyDrawEventGeneration += 1; // 前のイベントの遅延処理を新しいイベントへ持ち込まない
  allyDrawRecruitedThisEvent = false;

  allyDrawState.drawing = false;
  allyDrawState.drawnLength = 0;
  allyDrawState.strokeCount = 0;
  allyDrawState.selectedColor = 'fire-normal';
  allyDrawState.selectedBrush = 'marker';
  allyDrawState.selectedSize = 'normal';
  allyDrawState.bucketEnclosedSamples = 0;
  allyDrawState.bucketEdgeSamples = 0;
  allyDrawUndoStack.length = 0;
  allyDrawRedoStack.length = 0;
  allyDrawOnComplete = onComplete;
  allyDrawOnRecruit = onRecruit || null;
  allyDrawOnCancel = onCancel || null;
  const closeBtn = document.getElementById('btn-ally-draw-close');
  if (closeBtn) closeBtn.style.display = allowClose ? '' : 'none';

  const nameInput = document.getElementById('ally-draw-name-input') as HTMLInputElement | null;
  if (nameInput) nameInput.value = '';

  updateAllyDrawSelectionUI();
  updateAllyDrawUndoButtons();

  // 2026/09/27 追加: 前回の誕生リビール演出が万一残ったまま(タブを閉じた等の異常終了)でも
  // 必ずお絵かきフォームから始められるよう、開始時に毎回リセットしておく。
  const formEl = document.getElementById('ally-draw-form');
  const revealEl = document.getElementById('ally-draw-reveal');
  if (formEl) formEl.style.display = '';
  if (revealEl) revealEl.classList.remove('show');

  modal.classList.add('show');
  const ctx = setupAllyDrawCanvas();
  updateAllyDrawHint();
  // 描画できない環境では「描かずに閉じた」扱いにし、完了フラグを進めない
  if (!ctx) closeAllyDrawEvent();
}
window.startCharacterDrawEvent = startCharacterDrawEvent;

/**
 * 描かずに閉じる(2026/12/10 追加)。加入も使用済みフラグも進めない。
 * 導入(はじめての仲間)では閉じるボタン自体を出さないため、ここには来ない。
 */
function closeAllyDrawEvent(): void {
  // 2026/12/25修正(周AY): AI評価待ち・加入確定後(リビール/会話中)は閉じない。
  // 閉じると onCancel/onComplete とリビール側の完了が二重に走り得た
  const doneBtn = document.getElementById('btn-ally-draw-done') as HTMLElement | null;
  if (doneBtn && doneBtn.dataset.finishing === '1') return;
  if (allyDrawRecruitedThisEvent) return;
  const modal = document.getElementById('ally-draw-modal');
  if (modal) modal.classList.remove('show');
  const formEl = document.getElementById('ally-draw-form');
  const revealEl = document.getElementById('ally-draw-reveal');
  if (formEl) formEl.style.display = '';
  if (revealEl) revealEl.classList.remove('show');
  allyDrawState.drawing = false;
  const cancel = allyDrawOnCancel;
  const complete = allyDrawOnComplete;
  allyDrawOnCancel = null;
  allyDrawOnComplete = null;
  allyDrawOnRecruit = null;
  if (cancel) cancel();
  else if (complete) complete();
}
window.closeAllyDrawEvent = closeAllyDrawEvent;

/**
 * 2026/12/26修正(周CV): セーブ競合控え復元・ファイル読み込みで冒険が
 * 置き換わったら、置き換え前のお絵かきを畳む。描いている途中・AI生成
 * 待ち中・誕生リビール中に設定から復元すると、置き換え前の絵で
 * 置き換え後の冒険へ味方が加入し、その冒険の使用済みフラグまで
 * 消費されていた。コールバックは呼ばずに捨て、世代を進めて遅延応答・
 * リビール確定・紹介会話の完了も無効化する。加入済みの仲間・上限・
 * 解放条件・セーブ形式は変えない(置き換え後の冒険で描き直せる)。
 */
function resetDrawAllyStateForSaveRestore(): void {
  allyDrawEventGeneration += 1;
  allyDrawRecruitedThisEvent = false;
  allyDrawState.drawing = false;
  allyDrawOnComplete = null;
  allyDrawOnRecruit = null;
  allyDrawOnCancel = null;
  // 2026/12/26修正(周DV): AI待ち中の編集ロックもここで解く。以前は
  // 完成処理の finally でしか解けず、置き換え後に描き直そうとしても
  // 前のAI応答が返るまで(再試行込みで最大1分ほど)キャンバス・名前・
  // とじる・できた！が全部止まったままだった。前の絵の履歴と名前も
  // 置き換え後の冒険へ残さない。finally 側は世代照合で、新しい
  // お絵かきのロックを後から外さないようにしてある。
  allyDrawState.drawnLength = 0;
  allyDrawState.strokeCount = 0;
  if (typeof allyDrawUndoStack !== 'undefined') allyDrawUndoStack.length = 0;
  if (typeof allyDrawRedoStack !== 'undefined') allyDrawRedoStack.length = 0;
  const doneBtn = document.getElementById('btn-ally-draw-done') as HTMLButtonElement | null;
  if (doneBtn) {
    doneBtn.dataset.finishing = '';
    doneBtn.disabled = false;
    doneBtn.textContent = 'できた！';
  }
  const nameInput = document.getElementById('ally-draw-name-input') as HTMLInputElement | null;
  if (nameInput) { nameInput.disabled = false; nameInput.value = ''; }
  for (const id of ['btn-ally-draw-clear', 'btn-ally-draw-close']) {
    const el = document.getElementById(id) as HTMLButtonElement | null;
    if (el) el.disabled = false;
  }
  for (const id of ['btn-ally-draw-undo', 'btn-ally-draw-redo']) {
    const el = document.getElementById(id) as HTMLButtonElement | null;
    if (el) el.disabled = true; // 履歴を捨てたので無効が正しい状態
  }
  if (typeof closeConfirmDialog === 'function') {
    closeConfirmDialog('ally-draw-clear-confirm');
    closeConfirmDialog('ally-draw-close-confirm');
  }
  const modal = document.getElementById('ally-draw-modal');
  if (modal) modal.classList.remove('show');
  const formEl = document.getElementById('ally-draw-form');
  const revealEl = document.getElementById('ally-draw-reveal');
  if (formEl) formEl.style.display = '';
  if (revealEl) revealEl.classList.remove('show');
}
window.resetDrawAllyStateForSaveRestore = resetDrawAllyStateForSaveRestore;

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
  aiLimitReached?: boolean; // 1日5回の上限だったか(お休み中と表示を分ける)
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
      ? revealInfo.features.join('・')
      : (revealInfo && revealInfo.aiLimitReached
          ? '今日のAI評価は上限（1日5回）だったので、絵の色と形から決めたよ'
          : (revealInfo && !revealInfo.aiUsed ? 'AI評価はお休み中だったので、絵の色と形から決めたよ' : ''));
  }
  if (growthEl) growthEl.textContent = revealInfo ? revealInfo.growthLabel : '';
  if (personalityEl) {
    personalityEl.textContent = fighter.drawnPersonality || '';
  }
  const glowHex = (element && typeof ELEMENT_COLORS !== 'undefined') ? ELEMENT_COLORS[element] : '#ffe066';
  revealEl.style.setProperty('--ally-draw-glow-color', glowHex);
  burstEl.style.setProperty('--ally-draw-burst-color', glowHex);

  if (typeof SFX !== 'undefined' && SFX.fanfare) SFX.fanfare();
  void burstEl.offsetWidth; // 強制リフローでCSSアニメを確実に頭から再生させる
  burstEl.classList.add('show');

  // 縦持ち・タブ非表示中は待ちを消費しない(250ms・表示時間は不変)。
  // 以前は通常のsetTimeoutで、ゲート裏で誕生リビールが終わっていた。
  const scheduleDrawHeldTimeout = (fn: () => void, waitMs: number) => {
    const schedule = (window as any).scheduleHeldTimeout;
    if (typeof schedule === 'function') return schedule(fn, waitMs);
    const id = setTimeout(fn, waitMs);
    return { cancel: () => clearTimeout(id) };
  };
  const revealGeneration = allyDrawEventGeneration;
  const iconTimer = scheduleDrawHeldTimeout(() => {
    // 2026/12/26修正(周CV): 置き換え後に遅れて鳴らさない・表示しない
    if (revealGeneration !== allyDrawEventGeneration) return;
    iconEl.classList.add('show');
    if (typeof SFX !== 'undefined' && SFX.captureSuccess) SFX.captureSuccess();
  }, 250);

  // 2026/12/10 UI点検: 評価文の長さに応じて読める時間を伸ばし、タップでも進めるようにした。
  // 最短は従来どおり3600ms。長文でも7000msで自動で進む。
  const revealTextLength = [evalEl, featuresEl, growthEl, personalityEl, skillEl]
    .reduce((sum, el) => sum + (el && el.textContent ? el.textContent.length : 0), 0);
  const revealDurationMs = Math.max(3600, Math.min(7000, 3600 + revealTextLength * 18));
  let revealFinished = false;
  let finishTimer: { cancel: () => void } | null = null;
  const finishReveal = () => {
    if (revealFinished) return;
    revealFinished = true;
    // 2026/12/26修正(周CV): 表示中にセーブが置き換わっていたら、共有の
    // リビール要素には触らず(新しい冒険で描き直している最中かもしれない)、
    // 自分のリスナーとタイマーだけ片付けて完了処理を持ち込まない
    if (revealGeneration !== allyDrawEventGeneration) {
      iconTimer.cancel();
      if (finishTimer) finishTimer.cancel();
      revealEl.removeEventListener('click', finishReveal);
      return;
    }
    // 早期タップで閉じた後にアイコン表示タイマーが残り、閉じた画面の裏で
    // 捕獲成功音だけが鳴っていた。終了時に両タイマーを取り消す(250ms・表示時間は不変)
    iconTimer.cancel();
    if (finishTimer) finishTimer.cancel();
    revealEl.removeEventListener('click', finishReveal);
    revealEl.classList.remove('show');
    if (formEl) formEl.style.display = ''; // 次にこのイベントを開いた時のために戻す
    onDone();
  };
  revealEl.addEventListener('click', finishReveal);
  finishTimer = scheduleDrawHeldTimeout(finishReveal, revealDurationMs);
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

async function fetchDrawnAllyAiDescription(
  imageDataUrl: string
): Promise<{ body: any; limited: boolean } | null> {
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
      if (result && result.status === 200) {
        // 形が違う応答はAI無しとしてルール方式へ(表示だけAI使用扱いにしない)
        return (result.body && typeof result.body === 'object' && !Array.isArray(result.body))
          ? { body: result.body, limited: false } : null;
      }
      // 2026/12/25修正(周AY): 上限(429)は「お休み中」と分けて表示するため伝える
      if (result && result.status === 429) return { body: null, limited: true };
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
  if (allyDrawRecruitedThisEvent) return; // 加入確定後の再実行で2体目を作らない
  const finishGeneration = allyDrawEventGeneration;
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

  const dom = pickDominantElements(analysis.counts, analysis.elementInk, analysis.fallbackElement);

  // 塗り率(サンプル数に対する予算インクの比率) → coverage(0.15〜1)。
  // バケツで塗った範囲は予算インクの中で割り引かれている(閉範囲50%・端接5%)。
  const coverage = Math.max(0.15, Math.min(1, (analysis.budgetInk / analysis.sampleArea) / ALLY_DRAW_COVERAGE_TARGET));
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
      console.warn('[character-draw] 描いた絵の3D化に失敗（従来の見た目で作成します）:', e);
    }
  }

  // AI評価（絵の確定時に1回だけ呼ぶ。失敗・上限時はルール方式のまま進む）
  // 2026/12/09 変更: 属性は色判定を主とし、AI属性が使った色の範囲内のときだけ採用する。
  // 能力の配分(statFocus)と技の型(skillEffect)はAI評価で寄せ、強さの合計予算は変えない。
  let ai: any = null;
  let aiLimitReached = false;
  const aiImageDataUrl = cropped ? buildDrawnAllyAiImageDataUrl(cropped) : null;
  if (aiImageDataUrl) {
    if (typeof showToast === 'function') showToast('絵を見て考え中……');
    const aiResult = await fetchDrawnAllyAiDescription(aiImageDataUrl);
    // 2026/12/26修正(周CV): AI待ち中にセーブが置き換わっていたら、遅延
    // 応答で置き換え後の冒険へ加入・使用済みフラグ消費・表示を起こさない
    if (finishGeneration !== allyDrawEventGeneration) return;
    ai = aiResult ? aiResult.body : null;
    aiLimitReached = !!(aiResult && aiResult.limited);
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
      // 2026/12/26修正(周DV): AI名にも手入力と同じ予約名ガードを効かせる。
      // 予約名だったら既定名のままにする(加入・強さ・上限は不変)。
      const aiName = sanitizeAllyName(ai.name.trim()).slice(0, 10);
      if (aiName && !isReservedDrawnAllyName(aiName)) finalName = aiName;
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
  allyDrawRecruitedThisEvent = true;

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
      // 2026/12/26修正(周CV): 紹介会話中に置き換わったら完了処理を持ち込まない
      showDialogue(outroLines, () => {
        if (finishGeneration !== allyDrawEventGeneration) return;
        if (complete) complete();
      });
    } else if (complete) {
      complete();
    }
  }, { evaluation, features, growthLabel, aiUsed: !!ai, aiLimitReached });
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

  // 2026/12/25修正(周AY): AI評価待ちの間は絵・名前・道具を変えられないようにする。
  // 解析と切り抜きは「できた！」時点の絵で確定しているため、待ち時間に描き足し・
  // 消去・改名できると、見えている絵と加入する仲間が食い違っていた。
  const isAllyDrawFinishing = () => (doneBtn as any).dataset.finishing === '1';

  canvas.addEventListener('pointerdown', (ev) => {
    if (isAllyDrawFinishing()) return;
    const p = posFromAllyDrawEvent(canvas, ev);
    allyDrawState.lastX = p.x; allyDrawState.lastY = p.y;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (allyDrawState.selectedBrush === 'bucket') {
      // バケツはクリックで塗るだけ(ドラッグでは塗り続けない)
      applyAllyDrawBucket(canvas, p.x, p.y);
      refreshAllyDrawHintAfterStroke();
      return;
    }
    allyDrawState.drawing = true;
    saveAllyDrawUndoPoint(canvas);
    // けしゴムはストローク数に数えない(トゲ数・束縛判定に効かせない)
    if (allyDrawState.selectedBrush !== 'eraser') allyDrawState.strokeCount += 1;
    applyAllyDrawBrush(ctx);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    // クリックだけでも点が打てるよう、置いた瞬間に跡を付ける(丸いペン先で点になる)
    drawAllyBrushMark(ctx, p.x, p.y);
    clearAllyDrawBucketSamplesAlongSegment(canvas, p.x, p.y, p.x, p.y, getAllyDrawMarkRadius());
  });
  canvas.addEventListener('pointermove', (ev) => {
    if (isAllyDrawFinishing() || !allyDrawState.drawing) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const p = posFromAllyDrawEvent(canvas, ev);
    drawAllyBrushMark(ctx, p.x, p.y);
    clearAllyDrawBucketSamplesAlongSegment(canvas, allyDrawState.lastX, allyDrawState.lastY, p.x, p.y, getAllyDrawMarkRadius());
    // けしゴムでは描いた長さを増やさない
    if (allyDrawState.selectedBrush !== 'eraser') {
      allyDrawState.drawnLength += Math.hypot(p.x - allyDrawState.lastX, p.y - allyDrawState.lastY);
    }
    allyDrawState.lastX = p.x; allyDrawState.lastY = p.y;
    updateAllyDrawHint();
  });
  window.addEventListener('pointerup', () => {
    if (allyDrawState.drawing) refreshAllyDrawHintAfterStroke();
    allyDrawState.drawing = false;
  });
  // 2026/09/28 追加: タッチがOS側に奪われた場合(通知/ジェスチャ)はpointerupが来ないため、
  // drawingがtrueのまま残って勝手に線が伸びる。キャンセルでも描画を止める。
  window.addEventListener('pointercancel', () => {
    if (allyDrawState.drawing) refreshAllyDrawHintAfterStroke();
    allyDrawState.drawing = false;
  });

  document.querySelectorAll('.ally-draw-swatch').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (isAllyDrawFinishing()) return;
      const colorId = (btn as HTMLElement).dataset.color;
      if (!colorId) return;
      allyDrawState.selectedColor = colorId;
      const ctx = canvas.getContext('2d');
      if (ctx) applyAllyDrawBrush(ctx);
      updateAllyDrawSelectionUI();
    });
  });

  document.querySelectorAll('.ally-draw-brush').forEach((btn) => {
    btn.addEventListener('click', () => {
      // 2026/12/26修正(周CV): AI待ち中の編集ロックは筆・太さにも効かせる
      // (色だけ止まっていて、待ち時間に選択表示だけ変えられていた)
      if (isAllyDrawFinishing()) return;
      const brush = (btn as HTMLElement).dataset.brush as AllyDrawBrushId | undefined;
      if (!brush || !ALLY_DRAW_BRUSHES[brush]) return;
      allyDrawState.selectedBrush = brush;
      const ctx = canvas.getContext('2d');
      if (ctx) applyAllyDrawBrush(ctx);
      updateAllyDrawSelectionUI();
    });
  });

  document.querySelectorAll('.ally-draw-size').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (isAllyDrawFinishing()) return;
      const size = (btn as HTMLElement).dataset.size as AllyDrawSizeId | undefined;
      if (!size || !ALLY_DRAW_SIZE_FACTORS[size]) return;
      allyDrawState.selectedSize = size;
      const ctx = canvas.getContext('2d');
      if (ctx) applyAllyDrawBrush(ctx);
      updateAllyDrawSelectionUI();
    });
  });

  clearBtn.addEventListener('click', () => {
    if (isAllyDrawFinishing()) return;
    const doClear = () => {
      // 2026/12/10 誤タップ点検: 消す前の状態を「1手もどす」に残し、誤タップでも戻せるようにする
      saveAllyDrawUndoPoint(canvas);
      const ctx = canvas.getContext('2d');
      if (ctx) clearAllyDrawCanvas(ctx, canvas);
      allyDrawState.drawnLength = 0;
      allyDrawState.strokeCount = 0;
      allyDrawState.bucketEnclosedSamples = 0;
      allyDrawState.bucketEdgeSamples = 0;
      allyDrawBucketSampleClasses = new Uint8Array(allyDrawBucketSampleClasses.length);
      updateAllyDrawUndoButtons();
      updateAllyDrawHint();
    };
    // 2026/12/10 誤タップ点検: 描いたものがあるときは確認を挟む(「できた！」の隣で誤タップしやすい)。
    // 白紙のときと確認UIが無い環境では即実行する。
    if (allyDrawState.drawnLength <= 0 || typeof (window as any).openConfirmDialog !== 'function') { doClear(); return; }
    (window as any).openConfirmDialog({
      id: 'ally-draw-clear-confirm',
      message: '描いたものを 全部消して やりなおしますか？\n（消したあとも「1手もどす」で戻せます）',
      yesLabel: 'やりなおす',
      noLabel: 'やめる',
      initialFocus: 'no',
      keyboardFollowsFocus: true,
      onYes: doClear,
    });
  });

  document.getElementById('btn-ally-draw-undo')?.addEventListener('click', () => {
    if (!isAllyDrawFinishing()) undoAllyDraw();
  });
  document.getElementById('btn-ally-draw-redo')?.addEventListener('click', () => {
    if (!isAllyDrawFinishing()) redoAllyDraw();
  });

  // 2026/12/10 追加(実機指摘「開くと戻れない」): 描かずに戻れる「とじる」。
  // 描きかけがあるときは確認を挟み、完成処理中(AI評価待ち)は閉じられないようにする
  document.getElementById('btn-ally-draw-close')?.addEventListener('click', () => {
    if ((doneBtn as any).dataset.finishing === '1') return;
    if (allyDrawState.drawnLength <= 0 || typeof (window as any).openConfirmDialog !== 'function') { closeAllyDrawEvent(); return; }
    (window as any).openConfirmDialog({
      id: 'ally-draw-close-confirm',
      message: '描いたものは保存されません。\nとじて、島にもどりますか？',
      yesLabel: 'とじる',
      noLabel: '描きつづける',
      initialFocus: 'no',
      keyboardFollowsFocus: true,
      onYes: closeAllyDrawEvent,
    });
  });

  doneBtn.addEventListener('click', () => {
    if (allyDrawState.drawnLength < ALLY_DRAW_MIN_LENGTH) {
      if (typeof showToast === 'function') showToast('なにか書こう！');
      return;
    }
    // けしゴムで消し切った場合など、実際に残っているインクが極端に少ないときは完成させない
    if (analyzeAllyCanvas(canvas).totalInk < ALLY_DRAW_MIN_INK_SAMPLES) {
      if (typeof showToast === 'function') showToast('なにか書こう！');
      return;
    }
    // 2026/09/25 追加: 「タケオ」「桜餅」という名前だと、本物のタケオ/
    // 桜餅と表示上ごっちゃになって紛らわしいので、予約名として弾く
    // (セーブ/ロード自体はisDrawnAllyフラグで区別されるため誤動作はしないが、
    //  同じ名前が2体並ぶのはプレイヤーが混乱するのでUI側でも防いでおく)。
    // finishCharacterDraw()を呼ばず、モーダルは開いたまま名前を直せるようにする。
    const nameInput = document.getElementById('ally-draw-name-input') as HTMLInputElement | null;
    const rawName = sanitizeAllyName(nameInput ? nameInput.value.trim() : '');
    if (isReservedDrawnAllyName(rawName)) { // 旧名も保存キーと紛れるため予約名のまま
      if (typeof showToast === 'function') showToast('その名前は タケオたちと かぶっちゃうから、べつの名前にしてね');
      return;
    }
    if ((doneBtn as any).dataset.finishing === '1') return;
    if (allyDrawRecruitedThisEvent) {
      if (typeof showToast === 'function') showToast('もう仲間になっているよ');
      return;
    }
    (doneBtn as any).dataset.finishing = '1';
    // 2026/12/09 追加: AI評価の待ち時間(数秒〜十数秒)が無反応に見えないよう、
    // 完了ボタンの文字を「みてるよ」表示に変えておく
    // 2026/12/10 UI点検: 押せない見た目もそろえる(disabled)
    const doneBtnLabel = doneBtn.textContent;
    doneBtn.textContent = 'AIが絵をみてるよ……';
    (doneBtn as HTMLButtonElement).disabled = true;
    // 待ち時間は名前・消去・とじる・undo/redoも止める(上のisAllyDrawFinishingと二重に)
    const lockEls = ['ally-draw-name-input', 'btn-ally-draw-clear', 'btn-ally-draw-close',
      'btn-ally-draw-undo', 'btn-ally-draw-redo']
      .map((id) => document.getElementById(id) as HTMLButtonElement | HTMLInputElement | null)
      .filter((el): el is HTMLButtonElement | HTMLInputElement => !!el);
    lockEls.forEach((el) => { el.disabled = true; });
    allyDrawState.drawing = false;
    const finishingGeneration = allyDrawEventGeneration;
    void finishCharacterDraw().finally(() => {
      // 2026/12/26修正(周DV): AI待ち中にセーブが置き換わっていたら、
      // ロックは畳み処理(resetDrawAllyStateForSaveRestore)で解けている。
      // ここで無条件に解くと、置き換え後に始めた新しいお絵かきの
      // AI待ちロックまで途中で外れ、待ち時間に絵・名前を変えたり
      // 閉じたりできて加入する仲間と食い違っていた。
      if (finishingGeneration !== allyDrawEventGeneration) return;
      (doneBtn as any).dataset.finishing = '';
      (doneBtn as HTMLButtonElement).disabled = false;
      doneBtn.textContent = doneBtnLabel;
      lockEls.forEach((el) => { el.disabled = false; });
      updateAllyDrawUndoButtons(); // undo/redoは履歴の有無に合わせて戻す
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
        showToast(`もっと冒険を進めると、また描けるようになるよ（ステージ${status.nextLocked.requiredStageNo}クリアで解放）`);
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
