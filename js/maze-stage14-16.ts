/* =========================================================
   maze-stage14-16.ts — ステージ14〜16(最終章): 雪・砂漠・龍
   2026/11/20 新規追加

   ステージ13(maze-stage13.ts)と同じ「村 → 迷路 → ボスの間」の流れを、
   3つのステージで共有する。新しい仕組みは足さず、色・敵・文言だけをテーマ表で切りかえる。
     14 ひえひえの雪国     … 冷やす(菌は増えにくいが、死なない)  ボス: キーンとひめ
     15 ほしがきの砂漠     … 干す  (水がないと菌は増えない)      ボス: 高野豆腐将軍
     16 龍のひげ飴の谷     … 加熱  (菌をやっつける)              ボス: 龍のひげ飴の精
     17 最終決戦の間       … 菌王ビブリオ大王との最終決戦        ボス: 菌王(3形態変化)
   ステージごとの関数(setupStage14 など)は、一番下で window に公開している。

   2026/11/21 追加: イベント第1章の難破船(ステージ番号101)と、第2章の倉庫(102)も、同じ型で作っている。
  102 忘れられた倉庫(期限切れの食べ物) … 難破船を1回クリアすると、島の左奥に入口が開く。ボスはたな卸し大佐。
  103 おかし工房の市場 … 倉庫の先に開く、食材と工房をテーマにしたボーナス迷路。
     101 難破船(カビた海賊船)  … 島(event-stage.ts)から入り、迷路 → ボス(カビカビ船長)。村は無い。
     ステージ番号101は STAGES には載せない特別枠(強さの目安は config.ts の STAGE_LEVEL_ALIAS)。
========================================================= */

interface LateStageTheme {
  no: number;
  /** 村・迷路・ボスの間で使う乱数の種(毎回同じ地形にするため) */
  villageSeed: number;
  floorSeed: number;
  bossSeed: number;
  bossName: string;
  mobNames: string[];
  /** 空気感(霧・背景・明るさ) */
  fog: number; fogNear: number; fogFar: number; bg: number; hemi: number; sun: number;
  /** 光の色(省略時は白系の既定)。氷のステージは冷たい色にする */
  hemiSky?: number; hemiGround?: number; sunColor?: number;
  villageWall: number; villageFloor: number;
  wall: number; floor: number; bossWall: number; bossFloor: number;
  /** 飾りの色(光る結晶・岩・街灯) */
  glow: number; rock: number;
  introGuide: string; floorGuide: string; bossGuide: string;
  gateLabel: string; gateDesc: string; mapLabel: string; secretMessage: string;
  roomCount: number;
}

const LATE_STAGE_THEMES: Record<number, LateStageTheme> = {
  14: {
    no: 14, villageSeed: 1400100, floorSeed: 1400200, bossSeed: 1400300,
    bossName: 'キーンとひめ',
    mobNames: ['いちごかき氷の精', 'ソフトクリームの精', '期限切れ缶づめ兵', 'カビみかん砲手', '期限切れおべんとう兵'],
    fog: 0xbcd6ea, fogNear: 9, fogFar: 32, bg: 0x9ec0dc, hemi: 0.95, sun: 0.55,
    hemiSky: 0xe8f4ff, hemiGround: 0x8fb2cc, sunColor: 0xf2f8ff,
    villageWall: 0x9fc2d8, villageFloor: 0xdbe9f3,
    wall: 0xcfe6f5, floor: 0xe8f2fa, bossWall: 0x86a9c6, bossFloor: 0xc8dcec,
    glow: 0x9fe3ff, rock: 0xb8c9d6,
    introGuide: 'ひえひえの雪国：奥の門を目指そう',
    floorGuide: 'こおりの回廊：冷蔵庫の棚を進んで宮殿へ。凍った床は雪の岸で止まれるよ',
    bossGuide: 'こおりの宮殿：キーンとひめに 立ちむかおう',
    gateLabel: 'こおりの宮殿へ すすみますか？',
    gateDesc: '「冷やしておけば安心」と 食べ物を ねむらせていた ひめの いる場所だ',
    mapLabel: 'ステージ14 （こおりの回廊）',
    secretMessage: 'こおりの中に ねむっていた 箱をみつけた！',
    roomCount: 1,
  },
  15: {
    no: 15, villageSeed: 1500100, floorSeed: 1500200, bossSeed: 1500300,
    bossName: 'パンプキンナイト',
    mobNames: ['干し柿ゴーレム', 'するめん', '期限切れ卵兵', 'カビハム見張り', 'プレッツェルの騎士'],
    fog: 0xe6c48a, fogNear: 9, fogFar: 32, bg: 0xd9b072, hemi: 0.95, sun: 0.7,
    villageWall: 0xc79a5a, villageFloor: 0xe3c58e,
    wall: 0xc79a5a, floor: 0xe3c58e, bossWall: 0xa87a3e, bossFloor: 0xcfa96a,
    glow: 0xffc36a, rock: 0xa8793f,
    introGuide: 'ほしがきの砂漠：奥の門を目指そう',
    floorGuide: '干し場の迷宮：日よけを開けて干し足場を浮かせよう。砂の薄い場所には箱が埋まっているよ',
    bossGuide: '封印の門：パンプキンナイトに 立ちむかおう',
    gateLabel: '封印の門へ すすみますか？',
    gateDesc: '「干せば増えない」と 菌王の ふういんを 守る 騎士の いる場所だ',
    mapLabel: 'ステージ15 （干し場の迷宮）',
    secretMessage: '砂に うまっていた 干物の箱を みつけた！',
    roomCount: 1,
  },
  16: {
    no: 16, villageSeed: 1600100, floorSeed: 1600200, bossSeed: 1600300,
    bossName: 'わたあめおばけ',
    mobNames: ['杏仁豆腐の精', '小籠包ボム', 'キャンディツイスト', 'カビもち甲板員'],
    // 2026/12/05 底上げ: 床色が暗く実効の暗さが最暗級だったため、谷の色味はそのままに
    // 光だけ引き上げた(hemi 0.72→0.8 / sun 0.4→0.44、合計 1.12→1.24)。
    fog: 0x3a1c1c, fogNear: 7, fogFar: 27, bg: 0x24100f, hemi: 0.8, sun: 0.44,
    villageWall: 0x6a2a22, villageFloor: 0x3a1a14,
    wall: 0x7a2a22, floor: 0x3a1a14, bossWall: 0x4a1a16, bossFloor: 0x24100c,
    glow: 0xff6a4a, rock: 0x5a2a22,
    introGuide: '龍のひげ飴の谷：奥の門を目指そう',
    floorGuide: '飴の線路の谷：移動はトロッコだけ。ホームで乗って、↑で加速・↓でブレーキ、分岐は←→で進路を選ぶよ。日陰は速く、日向はゆっくり',
    bossGuide: '龍の谷の最奥：わたあめおばけに 立ちむかおう',
    gateLabel: '龍の谷の最奥へ すすみますか？',
    gateDesc: 'さいごの ふういんを 守る わたあめおばけが いる場所だ',
    mapLabel: 'ステージ16 （あめ細工の回廊）',
    secretMessage: 'あめ細工の かげに かくれていた 箱を みつけた！',
    roomCount: 1,
  },
  // 2026/12/04 追加(eb): ステージ17「最終決戦の間」。ステージ16クリアで解放される最終ステージ。
  // ボスは菌王ビブリオ大王。仮の姿(寄生虫ビブリオ)で出現し、戦闘の中で形態変化する。
  17: {
    no: 17, villageSeed: 1700100, floorSeed: 1700200, bossSeed: 1700300,
    bossName: '寄生虫ビブリオ',
    mobNames: ['カビパン海賊', 'カビみかん砲手', 'カビハム見張り', 'カビもち甲板員', 'カビきのこ航海士', 'カビケーキ調理長', 'くされおにぎり', 'くさりたまご'],
    // 2026/12/05 底上げ: 最終ステージの重さは残しつつ、床の読みやすさのため光だけ
    // 少し引き上げた(hemi 0.7→0.76 / sun 0.38→0.4、合計 1.08→1.16)。松明の明かりが主役の構造は不変。
    fog: 0x14231a, fogNear: 7, fogFar: 26, bg: 0x0a140d, hemi: 0.76, sun: 0.4,
    villageWall: 0x2e4a34, villageFloor: 0x1d2f24,
    wall: 0x2e4a34, floor: 0x1d2f24, bossWall: 0x1d3325, bossFloor: 0x121f16,
    glow: 0x7fe07a, rock: 0x3a4a3a,
    introGuide: '最終決戦の間：発酵の参道へ進もう',
    floorGuide: '発酵の参道：封印の松明を灯すと、腐敗が発酵に変わっていく。まっすぐ決戦の間へ',
    bossGuide: '最終決戦：菌王ビブリオ大王に 立ちむかおう',
    gateLabel: '決戦の間へ すすみますか？',
    gateDesc: '封印の奥で、菌王ビブリオ大王が 目覚めようとしている場所だ',
    mapLabel: 'ステージ17 （発酵の参道）',
    secretMessage: 'カビの かげに かくれていた 箱を みつけた！',
    roomCount: 1,
  },
  101: {
    no: 101, villageSeed: 0, floorSeed: 1010200, bossSeed: 1010300,
    bossName: 'カビカビ船長',
    mobNames: ['カビパン海賊', 'カビみかん砲手', 'カビハム見張り', 'カビもち甲板員', 'カビきのこ航海士', 'カビケーキ調理長'],
    fog: 0x1d3a33, fogNear: 7, fogFar: 26, bg: 0x10241f, hemi: 0.75, sun: 0.4,
    villageWall: 0x5a4a2e, villageFloor: 0x3a2f1e,
    wall: 0x6b5a3a, floor: 0x3d3222, bossWall: 0x4a3a24, bossFloor: 0x2a2418,
    glow: 0x6fe0b8, rock: 0x4a5a42,
    introGuide: '難破船：船長室を目指そう',
    floorGuide: '難破船：甲板の海賊を 3体 倒すと 船室の扉が開く。大波のときは マストの陰が安全',
    bossGuide: '船長室：カビカビ船長に立ちむかおう',
    gateLabel: '船長室へ すすみますか？',
    gateDesc: '食べ残されて 忘れられた 食べ物たちの 船長が いる場所だ',
    mapLabel: 'イベント （難破船の船内）',
    secretMessage: '船底に かくれていた 箱を みつけた！',
    roomCount: 1,
  },
  // 2026/12/08 追加: イベント「魚のうらみ」(105)。タケオに魚を50ぴきあげると解放 (2026/12/09 に10ぴきから変更)
  105: {
    no: 105, villageSeed: 0, floorSeed: 1050200, bossSeed: 1050300,
    bossName: 'あおカニ大王', // 2026/12/09: うに大王の流用から魚モチーフの専用ボスへ差し替え
    mobNames: ['さけにぎり坊や', 'たこやき一舟ボンバー', 'まぐろ一太刀', 'えびフライ兵士', 'いくらの大群'],
    fog: 0x1e4a5e, fogNear: 8, fogFar: 28, bg: 0x12303e, hemi: 0.85, sun: 0.5,
    villageWall: 0x3f7f9e, villageFloor: 0x1e4a5e,
    wall: 0x3f7f9e, floor: 0x2a6a86, bossWall: 0x2c637c, bossFloor: 0x1e4a5e,
    glow: 0x9fd8e8, rock: 0x37686c,
    introGuide: '魚のうらみ：あおカニ大王を鎮めよう',
    floorGuide: 'うらみの海溝：魚たちを越えて奥へ',
    bossGuide: '海溝の最奥：あおカニ大王に立ちむかおう',
    gateLabel: '海溝の最奥へ すすみますか？',
    gateDesc: 'うらみを持った魚たちの王、あおカニ大王が いる場所だ',
    mapLabel: 'イベント （魚のうらみ）',
    secretMessage: '海藻の かげに かくれていた 箱を みつけた！',
    roomCount: 1,
  },
  102: {
    no: 102, villageSeed: 0, floorSeed: 1020200, bossSeed: 1020300,
    bossName: 'たな卸し大佐',
    mobNames: ['期限切れ缶づめ兵', '期限切れおべんとう兵', '期限切れ卵兵', 'ゆでたまご兄弟'], // 2026/12/14: Mint新種
    fog: 0x2a2f36, fogNear: 8, fogFar: 28, bg: 0x1a1e24, hemi: 0.8, sun: 0.45,
    villageWall: 0x5a6470, villageFloor: 0x2e3238,
    wall: 0x7a8490, floor: 0x3a4048, bossWall: 0x5a6470, bossFloor: 0x2a2e34,
    glow: 0xffc86a, rock: 0x9a6f42,
    introGuide: '忘れられた倉庫：入口のベルで3分の仕分け開始。終わったら奥の事務室へ',
    floorGuide: '倉庫：入口のベルを鳴らそう。3分間、荷物に近づいて調べ、新鮮はOKスタンプ・緑テープは仕分け箱へ',
    bossGuide: '倉庫の事務室：たな卸し大佐に立ちむかおう',
    gateLabel: '事務室へ すすみますか？',
    gateDesc: '期限を見ずに しまいこんだ 倉庫の主が いる場所だ',
    mapLabel: 'イベント （忘れられた倉庫）',
    secretMessage: '棚のうらに かくれていた 箱を みつけた！',
    roomCount: 1,
  },
  103: {
    no: 103, villageSeed: 0, floorSeed: 1030200, bossSeed: 1030300,
    // 2026/12/04 専用化: ステージ8の将軍の流用をやめ、専用ボス「ねむたげフランスパン元帥」に。
    // 雑魚も専用2種(シュークリームぼうず・キャンディツイスト)を中心に、市場の常連パン2種を混ぜる。
    bossName: 'ねむたげフランスパン元帥',
    mobNames: ['シュークリームぼうず', 'キャンディツイスト', 'くるくるクロワッサン', 'メロンパンぼうや', 'チーズケーキの精'], // 2026/12/14: Mint新種
    fog: 0xf1d6a8, fogNear: 8, fogFar: 30, bg: 0xd79a61, hemi: 0.95, sun: 0.65,
    villageWall: 0xc47a42, villageFloor: 0xf1d09b,
    wall: 0xb8693d, floor: 0xf0c47a, bossWall: 0x8f4d31, bossFloor: 0xe3a15e,
    glow: 0xffe09b, rock: 0x98704c,
    introGuide: 'おかし工房の市場：屋台で客をさばこう',
    floorGuide: 'お菓子工房：屋台ラッシュで客をさばいてから、大窯の元帥へ',
    bossGuide: '工房の大窯：ねむたげフランスパン元帥に挑もう',
    gateLabel: '工房の大窯へ すすみますか？',
    gateDesc: '焼きたての香りを守る フランスパン元帥が いる場所だ',
    mapLabel: 'イベント （おかし工房の市場）',
    secretMessage: '市場の棚の奥に かくれていた おかし箱をみつけた！',
    roomCount: 1,
  },
  104: {
    no: 104, villageSeed: 0, floorSeed: 1040200, bossSeed: 1040300,
    // 2026/12/04 専用化: ステージ6のうに大王の流用をやめ、専用ボス「冷凍庫の番人」に。
    // 雑魚も冷凍スイーツ2種にそろえた(カニマン・ケガ二マンはステージ4の所属に戻る)。
    bossName: '冷凍庫の番人',
    mobNames: ['いちごかき氷の精', 'ソフトクリームの精'],
    fog: 0x182b48, fogNear: 8, fogFar: 30, bg: 0x081426, hemi: 0.82, sun: 0.5,
    villageWall: 0x345274, villageFloor: 0x15243a,
    wall: 0x31506b, floor: 0x182b42, bossWall: 0x203a5b, bossFloor: 0x0d1b31,
    glow: 0x63d9ff, rock: 0x476582,
    introGuide: '星くず宇宙ステーション：中央管制室を目指そう',
    floorGuide: '宇宙ステーション：渦に乗って星くずカプセルを集めると、管制室が開く',
    bossGuide: '中央管制室：冷凍庫の番人に立ちむかおう',
    gateLabel: '中央管制室へ すすみますか？',
    gateDesc: 'ステーションの冷凍庫を守る 番人がいる場所だ',
    mapLabel: 'イベント （星くず宇宙ステーション）',
    secretMessage: '管制室の端末のうらに ひみつの星くず箱をみつけた！',
    roomCount: 2,
  },
};


/* ---------------------------------------------------------
   2026/12/13 追加(ステージ14刷新・主役ギミック):
   「迷宮全体が冷蔵庫」。迷宮全体が大きな冷蔵庫で、入口側から
   野菜室(ぬるい)→冷蔵棚→冷凍棚(強い冷気)と温度帯が分かれる。
   - 温度帯で仲間の鮮度の進みが変わる(野菜室=通常 / 冷蔵棚=
     冷蔵庫と同じ遅さ / 冷凍棚=その半分)。「冷やしておけば安心」
     というひめの主張を探索のルールとして体験させる。
   - 冷蔵棚・冷凍棚のまっすぐな通路は凍った床で、乗ると滑って
     雪の岸(雪だまりのセル)で止まる。滑り判定はゼリーの床
     (maze-generate.ts の addJellyRect kind='ice')を土台にする。
     落下・ダメージなし。壁にぶつかれば止まる(詰みなし)。
   - かき氷の山を調べると削れて、下から通常宝箱が出る
     (従来の隠し箱を、総数を増やさず見える形へ寄せた)。
   - 隠しは霜の模様の壁(既存の隠し部屋)。冷気の粒子が壁へ
     吸い込まれる流れを手がかり1段階目として補強する。
   粒子は THREE.Points 1つ・点光源なし(重さ対策)。
--------------------------------------------------------- */
type Stage14Zone = 'veggie' | 'fridge' | 'freezer';

/** 入口からの距離帯(0〜1)から温度帯を決める (純粋関数) */
function stage14ZoneForBand(band: number): Stage14Zone {
  if (band < 0.34) return 'veggie';
  if (band < 0.72) return 'fridge';
  return 'freezer';
}

/** 温度帯ごとの鮮度の進み(倍率) (純粋関数)。
 *  冷蔵棚はボックス(冷蔵庫)の FRIDGE_DECAY_MULT=0.1 と同じ、
 *  冷凍棚はその半分。野菜室は通常どおり(罰は付けない)。 */
function stage14ZoneFreshnessMult(zone: Stage14Zone): number {
  if (zone === 'freezer') return 0.05;
  if (zone === 'fridge') return 0.1;
  return 1;
}

/** 温度帯に入ったときの案内文 (純粋関数) */
function stage14ZoneToastText(zone: Stage14Zone): string {
  if (zone === 'freezer') return '冷凍棚。鮮度がほぼ進まない';
  if (zone === 'fridge') return '冷蔵棚。鮮度の進みが遅い';
  return '野菜室。鮮度は通常どおり進む';
}

/** 温度帯の名前 (純粋関数) */
function stage14ZoneLabel(zone: Stage14Zone): string {
  if (zone === 'freezer') return '冷凍棚';
  if (zone === 'fridge') return '冷蔵棚';
  return '野菜室';
}

interface Stage14IceRun {
  cells: Array<{ r: number; c: number }>;
  iceCells: Array<{ r: number; c: number }>;
  dir: 'E' | 'S';
}

/**
 * 凍った床を敷く通路を選ぶ (純粋関数)。
 * まっすぐ3セル以上つながる通路のうち、冷蔵棚・冷凍棚(距離帯0.3以上)に
 * あり、配置物(blockedKeys)と重ならないものを、長い順に重なりなく選ぶ。
 * 両端のセルは雪の岸(滑り止め)として凍らせない。
 */
function stage14SelectIceRuns(
  grid: Array<Array<{ walls: { N: boolean; S: boolean; E: boolean; W: boolean } }>>,
  cols: number, rows: number,
  dist: number[][], bossDist: number,
  blockedKeys: string[],
): Stage14IceRun[] {
  const blocked = new Set(blockedKeys);
  const candidates: Stage14IceRun[] = [];
  const bandOf = (r: number, c: number) => (bossDist > 0 && dist[r] && dist[r]![c]! >= 0)
    ? dist[r]![c]! / bossDist : -1;
  const consider = (cells: Array<{ r: number; c: number }>, dir: 'E' | 'S') => {
    if (cells.length < 3) return;
    for (const p of cells) {
      if (blocked.has(`${p.r},${p.c}`)) return;
      const band = bandOf(p.r, p.c);
      if (band < 0.3 || band > 0.98) return;
    }
    candidates.push({ cells, iceCells: cells.slice(1, -1), dir });
  };
  // 横方向のまっすぐな通路
  for (let r = 0; r < rows; r++) {
    let run: Array<{ r: number; c: number }> = [{ r, c: 0 }];
    for (let c = 0; c < cols; c++) {
      const open = c + 1 < cols && grid[r] && grid[r]![c] && !grid[r]![c]!.walls.E;
      if (open) run.push({ r, c: c + 1 });
      else { consider(run, 'E'); run = [{ r, c: c + 1 }]; }
    }
  }
  // 縦方向のまっすぐな通路
  for (let c = 0; c < cols; c++) {
    let run: Array<{ r: number; c: number }> = [{ r: 0, c }];
    for (let r = 0; r < rows; r++) {
      const open = r + 1 < rows && grid[r] && grid[r]![c] && !grid[r]![c]!.walls.S;
      if (open) run.push({ r: r + 1, c });
      else { consider(run, 'S'); run = [{ r: r + 1, c }]; }
    }
  }
  candidates.sort((a, b) =>
    b.cells.length - a.cells.length
    || a.cells[0]!.r - b.cells[0]!.r
    || a.cells[0]!.c - b.cells[0]!.c
    || (a.dir < b.dir ? -1 : 1));
  const usedCells = new Set<string>();
  const selected: Stage14IceRun[] = [];
  let iceTotal = 0;
  for (const cand of candidates) {
    if (selected.length >= 8 || iceTotal + cand.iceCells.length > 24) continue;
    if (cand.cells.some(p => usedCells.has(`${p.r},${p.c}`))) continue;
    cand.cells.forEach(p => usedCells.add(`${p.r},${p.c}`));
    iceTotal += cand.iceCells.length;
    selected.push(cand);
  }
  return selected;
}

let stage14Dist: number[][] | null = null;
let stage14BossDist = 0;
let stage14Cols = 0;
let stage14Rows = 0;
let stage14CurrentZone: Stage14Zone | null = null;
let stage14IceCellKeys: string[] = [];
let stage14KakigoriCell: { r: number; c: number } | null = null;
let stage14MistPoints: any = null;
let stage14MistParticles: Array<{
  ax: number; az: number; bx: number; bz: number;
  phase: number; speed: number; y: number;
}> = [];
let stage14MistTime = 0;
// 2026/12/18 追加(絞る案5): 温度帯トーストは帯ごとに初回だけ。
// 場面(迷宮)を出入りしても繰り返さず、ページを開き直すとまた初回になる。
// セーブ形式は変えない(場面をまたぐメモリ上の既読だけ)。
const stage14ZoneToastShown = new Set<Stage14Zone>();
// 温度帯の霜の段階付け(見た目だけ)。帯ごとの霜パッチ数を確認用に持つ。
let stage14FrostCounts: Record<Stage14Zone, number> = { veggie: 0, fridge: 0, freezer: 0 };

/** かき氷の山の見た目(削ると宝箱が出る)。点光源は付けない */
function buildStage14KakigoriMound(x: number, z: number): any {
  const group = new THREE.Group();
  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.85, 0.55, 0.4, 14),
    new THREE.MeshStandardMaterial({ color: 0x7fb6d9, flatShading: true, roughness: 0.5 })
  );
  bowl.position.y = 0.2;
  bowl.castShadow = true;
  group.add(bowl);
  const ice = new THREE.Mesh(
    new THREE.ConeGeometry(0.95, 1.15, 14),
    new THREE.MeshStandardMaterial({
      color: 0xf4fbff, flatShading: true, roughness: 0.35,
      emissive: 0xbfe6f7, emissiveIntensity: 0.18,
    })
  );
  ice.position.y = 0.95;
  ice.castShadow = true;
  group.add(ice);
  const syrup = new THREE.Mesh(
    new THREE.ConeGeometry(0.55, 0.62, 14),
    new THREE.MeshStandardMaterial({
      color: 0xff8fb3, flatShading: true, roughness: 0.4,
      emissive: 0xff5c8a, emissiveIntensity: 0.25,
    })
  );
  syrup.position.y = 1.22;
  group.add(syrup);
  const sparkle = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.13, 0),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 })
  );
  sparkle.position.y = 1.95;
  group.add(sparkle);
  group.position.set(x, 0, z);
  group.userData.sparkle = sparkle;
  // 2026/12/14 修正(ステージ14見直し): 共通の上下動は基準0.72で上書きするため、
  // 山のてっぺんのきらめきが山の中に埋まっていた。基準の高さを渡す。
  group.userData.sparkleBaseY = 1.95;
  group.userData.marker = syrup;
  group.userData.bobTime = Math.random() * Math.PI * 2;
  return group;
}

/** 粒子周期の端の濃さ(0..1)。端で床下へ沈めて巻き戻しのポップを消す(共有マテリアル対策) */
function particleEdgeFade(t: number): number {
  const edge = Math.min(1, Math.min(t, 1 - t) / 0.14);
  return edge * edge * (3 - 2 * edge);
}

/** 冷気の霧の粒子(温度帯の冷たさと、霜の壁への吸い込みを見せる) */
function buildStage14Mist(
  segments: Array<{ ax: number; az: number; bx: number; bz: number; color: number; count: number }>,
): void {
  stage14MistParticles = [];
  stage14MistPoints = null;
  const positions: number[] = [];
  const colors: number[] = [];
  const col = new THREE.Color();
  for (const seg of segments) {
    col.setHex(seg.color);
    for (let i = 0; i < seg.count; i++) {
      const jitter = () => (Math.random() - 0.5) * 1.6;
      stage14MistParticles.push({
        ax: seg.ax + jitter(), az: seg.az + jitter(),
        bx: seg.bx + jitter(), bz: seg.bz + jitter(),
        phase: Math.random(), speed: 0.05 + Math.random() * 0.05,
        y: 0.35 + Math.random() * 0.7,
      });
      positions.push(seg.ax, 0.6, seg.az);
      colors.push(col.r, col.g, col.b);
    }
  }
  if (!stage14MistParticles.length) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.7, vertexColors: true, transparent: true, opacity: 0.4,
    depthWrite: false, sizeAttenuation: true,
  });
  stage14MistPoints = new THREE.Points(geo, mat);
  stage14MistPoints.frustumCulled = false;
  scene.add(stage14MistPoints);
  stageDecorations.push(stage14MistPoints);
}

/**
 * 温度帯を霜の量で見せる(2026/12/18 絞る案5。見た目だけ・点光源なし)。
 * 野菜室=霜なしで暖色の床色、冷蔵棚=隅に薄い霜、冷凍棚=床まで白く凍る。
 * セルごとに InstancedMesh 3つで敷く。配置の乱数は消費しない
 * (セル座標からの決定的なずらしだけ)ので、敵・宝箱等の配置は不変。
 */
function buildStage14FrostZones(
  cols: number, rows: number, dist: number[][], bossDist: number,
): void {
  stage14FrostCounts = { veggie: 0, fridge: 0, freezer: 0 };
  if (!(bossDist > 0)) return;
  const cellsByZone: Record<Stage14Zone, Array<{ r: number; c: number }>> = {
    veggie: [], fridge: [], freezer: [],
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const d = dist[r] ? dist[r]![c]! : -1;
      if (d < 0) continue;
      cellsByZone[stage14ZoneForBand(d / bossDist)].push({ r, c });
    }
  }
  const styles: Array<{
    zone: Stage14Zone; color: number; opacity: number; size: number; y: number;
  }> = [
    { zone: 'veggie', color: 0xffc98a, opacity: 0.10, size: 4.6, y: 0.02 },
    { zone: 'fridge', color: 0xdff4ff, opacity: 0.30, size: 2.1, y: 0.03 },
    { zone: 'freezer', color: 0xf4fbff, opacity: 0.52, size: 4.4, y: 0.035 },
  ];
  const m4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  for (const style of styles) {
    const cells = cellsByZone[style.zone];
    stage14FrostCounts[style.zone] = cells.length;
    if (!cells.length) continue;
    const mat = new THREE.MeshBasicMaterial({
      color: style.color, transparent: true, opacity: style.opacity, depthWrite: false,
    });
    const patches = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.03, 1), mat, cells.length);
    patches.name = `stage14-frost-${style.zone}`;
    cells.forEach((p, i) => {
      // 冷蔵棚だけ隅へ寄せて「薄い霜」、他はセル全体に敷く
      const corner = style.zone === 'fridge' ? 1.25 : 0;
      const signX = ((p.r * 7 + p.c * 13) % 2 === 0) ? 1 : -1;
      const signZ = ((p.r * 11 + p.c * 5) % 2 === 0) ? 1 : -1;
      m4.compose(
        new THREE.Vector3(
          cellToWorldX(p.c) + signX * corner, style.y, cellToWorldZ(p.r) + signZ * corner),
        quat, new THREE.Vector3(style.size, 1, style.size));
      patches.setMatrixAt(i, m4);
    });
    patches.instanceMatrix.needsUpdate = true;
    scene.add(patches);
    stageDecorations.push(patches);
  }
}

/** 冷気の霧を流し、温度帯の変化を鮮度と案内に反映する(main.ts から毎フレーム) */
function updateStage14Fridge(dt: number, visualDt: number = dt): void {
  if (typeof currentStageNo !== 'undefined' && currentStageNo !== 14) return;
  if (typeof currentMapMode !== 'undefined' && currentMapMode !== 'stage') return;
  // 2026/12/14 修正(ステージ14見直し): 村も currentMapMode='stage' のため、
  // 迷宮を出て村へ入り直すと前回の温度帯(冷凍棚×0.05等)が村でも効き、
  // 温度帯のトーストまで出ていた。温度帯は迷宮内だけに効かせる。
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) {
    stage14CurrentZone = null;
    (window as any).__stage14FreshnessMult = stage14ZoneFreshnessMult('veggie');
    return;
  }
  // 2026/12/16 軽量化: 戦闘・会話・メニュー中(visualDt=0)は霧の時刻が
  // 進まないため、同じ座標の書き直しとGPU再アップロードだけが毎フレーム
  // 走っていた。見た目が凍結している間は霧の更新ごと止める(鮮度判定は
  // 下で従来どおり進める)。
  if (visualDt > 0 && stage14MistPoints && stage14MistParticles.length) {
    stage14MistTime += Math.max(0, visualDt); // 霧は見た目だけ。鮮度判定は dt 側で分岐外のまま
    const pos = stage14MistPoints.geometry.attributes.position;
    for (let i = 0; i < stage14MistParticles.length; i++) {
      const p = stage14MistParticles[i]!;
      const t = (stage14MistTime * p.speed + p.phase) % 1;
      pos.setXYZ(i,
        p.ax + (p.bx - p.ax) * t,
        p.y + Math.sin(stage14MistTime * 1.2 + p.phase * 6.28) * 0.1 - (1 - particleEdgeFade(t)) * 1.1,
        p.az + (p.bz - p.az) * t);
    }
    pos.needsUpdate = true;
  }
  const playerRef = (window as any).player;
  if (!playerRef || !stage14Dist || stage14BossDist <= 0) return;
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 5;
  const c = Math.round(playerRef.position.x / cellConst + (stage14Cols - 1) / 2);
  const r = Math.round(playerRef.position.z / cellConst + (stage14Rows - 1) / 2);
  if (r < 0 || r >= stage14Rows || c < 0 || c >= stage14Cols) return;
  const d = stage14Dist[r] ? stage14Dist[r]![c]! : -1;
  if (d < 0) return;
  const zone = stage14ZoneForBand(d / stage14BossDist);
  (window as any).__stage14FreshnessMult = stage14ZoneFreshnessMult(zone);
  if (zone !== stage14CurrentZone) {
    const first = stage14CurrentZone === null;
    // 場面分岐外で呼ばれるため、会話・メニュー・戦闘中(visualDt=0)は
    // 鮮度倍率だけ更新し、温度帯の案内は探索へ戻ってから出す
    if (first || visualDt > 0) {
      stage14CurrentZone = zone;
      // 帯ごとに初回だけ案内する(霜の量で帯が読めるため、繰り返しは止める)
      if (!first && !stage14ZoneToastShown.has(zone)
        && typeof window.showToast === 'function') {
        stage14ZoneToastShown.add(zone);
        window.showToast(stage14ZoneToastText(zone));
      }
    }
  }
}
if (typeof window !== 'undefined') (window as any).updateStage14Fridge = updateStage14Fridge;
// 実ブラウザ確認用(表示・数値には影響しない)
if (typeof window !== 'undefined') {
  (window as any).getStage14Debug = () => ({
    zone: stage14CurrentZone,
    freshnessMult: (window as any).__stage14FreshnessMult ?? null,
    iceCells: [...stage14IceCellKeys],
    frostCounts: { ...stage14FrostCounts },
    zoneToastShown: [...stage14ZoneToastShown],
    kakigoriCell: stage14KakigoriCell,
    mistParticles: stage14MistParticles.length,
    bossDist: stage14BossDist,
    cellBand: (() => {
      const pl = (window as any).player;
      if (!pl || !stage14Dist || stage14BossDist <= 0) return null;
      const cellConst = typeof window.CELL === 'number' ? window.CELL : 5;
      const c = Math.round(pl.position.x / cellConst + (stage14Cols - 1) / 2);
      const r = Math.round(pl.position.z / cellConst + (stage14Rows - 1) / 2);
      const d = stage14Dist[r] && stage14Dist[r][c];
      return typeof d === 'number' ? { r, c, d, band: d / stage14BossDist } : null;
    })(),
    chestIds: (typeof chests !== 'undefined' && Array.isArray(chests))
      ? chests.map((ch: any) => ch && ch.id) : [],
  });
}

/* ---------------------------------------------------------
   2026/12/13 追加(ステージ15刷新・主役ギミック):
   「干し場の迷宮」。迷宮全体が干し場で、干し柿・干物の棚が並ぶ。
   - 日陰の湿った砂の区間は足が沈んで歩きにくい(速度0.45倍)。
     区間の入口の日よけ(日光スイッチ)を開けると日光が当たって
     干し足場が浮き上がり、ふつうに渡れる。閉めれば日陰に戻る。
     湿ったままでも渡れるので詰みはない(干す・戻すの切り替え)。
   - 砂に埋まった宝箱は、風で砂が薄くなっている場所(淡い砂の色だけ。
     2026/12/18 絞る案6で砂粒子の流れは隠し壁専用にした)を調べると
     掘れる(従来の隠し箱を、総数を増やさず見える形へ寄せた)。
   - 隠しは干し棚の影が落ちる壁(既存の隠し部屋)。砂粒子が壁へ
     吸い込まれる流れと、壁際の干し棚を手がかり1段階目にする。
   粒子は THREE.Points 1つ・点光源なし(重さ対策)。
--------------------------------------------------------- */
interface Stage15WetRun {
  cells: Array<{ r: number; c: number }>;
  wetCells: Array<{ r: number; c: number }>;
  dir: 'E' | 'S';
}

/**
 * 湿った砂の区間を選ぶ (純粋関数)。
 * まっすぐ4セル以上つながる通路のうち、配置物(blockedKeys)と
 * 重ならないものを、入口に近い順(学ぶ順)に重なりなく選ぶ。
 * 両端のセルは乾いた岸として湿らせない。
 */
function stage15SelectWetRuns(
  grid: Array<Array<{ walls: { N: boolean; S: boolean; E: boolean; W: boolean } }>>,
  cols: number, rows: number,
  dist: number[][], bossDist: number,
  blockedKeys: string[],
): Stage15WetRun[] {
  const blocked = new Set(blockedKeys);
  const candidates: Array<Stage15WetRun & { band: number }> = [];
  const bandOf = (r: number, c: number) => (bossDist > 0 && dist[r] && dist[r]![c]! >= 0)
    ? dist[r]![c]! / bossDist : -1;
  const consider = (cells: Array<{ r: number; c: number }>, dir: 'E' | 'S') => {
    if (cells.length < 4) return;
    // 長い直線は4〜6セルの部分区間も候補にする(配置物で区間が
    // まるごと潰れて1本も敷けなくなるのを避けるため)
    for (let start = 0; start + 4 <= cells.length; start++) {
      for (let len = 4; len <= Math.min(6, cells.length - start); len++) {
        const sub = cells.slice(start, start + len);
        let minBand = 1;
        let ok = true;
        for (const p of sub) {
          if (blocked.has(`${p.r},${p.c}`)) { ok = false; break; }
          const band = bandOf(p.r, p.c);
          if (band < 0.12 || band > 0.96) { ok = false; break; }
          if (band < minBand) minBand = band;
        }
        if (ok) candidates.push({ cells: sub, wetCells: sub.slice(1, -1), dir, band: minBand });
      }
    }
  };
  for (let r = 0; r < rows; r++) {
    let run: Array<{ r: number; c: number }> = [{ r, c: 0 }];
    for (let c = 0; c < cols; c++) {
      const open = c + 1 < cols && grid[r] && grid[r]![c] && !grid[r]![c]!.walls.E;
      if (open) run.push({ r, c: c + 1 });
      else { consider(run, 'E'); run = [{ r, c: c + 1 }]; }
    }
  }
  for (let c = 0; c < cols; c++) {
    let run: Array<{ r: number; c: number }> = [{ r: 0, c }];
    for (let r = 0; r < rows; r++) {
      const open = r + 1 < rows && grid[r] && grid[r]![c] && !grid[r]![c]!.walls.S;
      if (open) run.push({ r: r + 1, c });
      else { consider(run, 'S'); run = [{ r: r + 1, c }]; }
    }
  }
  candidates.sort((a, b) =>
    a.band - b.band
    || b.cells.length - a.cells.length
    || a.cells[0]!.r - b.cells[0]!.r
    || a.cells[0]!.c - b.cells[0]!.c
    || (a.dir < b.dir ? -1 : 1));
  const usedCells = new Set<string>();
  const selected: Stage15WetRun[] = [];
  let wetTotal = 0;
  for (const cand of candidates) {
    if (selected.length >= 4 || wetTotal + cand.wetCells.length > 16) continue;
    if (cand.cells.some(p => usedCells.has(`${p.r},${p.c}`))) continue;
    cand.cells.forEach(p => usedCells.add(`${p.r},${p.c}`));
    wetTotal += cand.wetCells.length;
    selected.push({ cells: cand.cells, wetCells: cand.wetCells, dir: cand.dir });
  }
  return selected;
}

/** 湿った砂の上での移動速度倍率 (純粋関数)。干し上がれば通常どおり */
function stage15WetSpeedMult(dried: boolean): number {
  return dried ? 1 : 0.45;
}

/** 日よけを開け閉めしたときの案内文 (純粋関数) */
function stage15SwitchToastText(dried: boolean): string {
  return dried
    ? '日よけを開けた。干し足場が浮いた'
    : '日よけを閉めた。足場が沈む';
}

interface Stage15WetRect {
  minX: number; maxX: number; minZ: number; maxZ: number; dried: boolean;
}

/** 座標に対する移動速度倍率 (純粋関数) */
function stage15MoveSpeedMultAt(rects: Stage15WetRect[], x: number, z: number): number {
  for (const rect of rects) {
    if (x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ) {
      return stage15WetSpeedMult(rect.dried);
    }
  }
  return 1;
}

interface Stage15RunState {
  cells: Array<{ r: number; c: number }>;
  wetCells: Array<{ r: number; c: number }>;
  dir: 'E' | 'S';
  dried: boolean;
  rect: Stage15WetRect;
  platform: any;
  awningCloth: any;
  awningClothMesh: any;
  wetMesh: any;
  shadowMesh: any;
  beam: any;
  switchX: number;
  switchZ: number;
}
let stage15RunStates: Stage15RunState[] = [];
let stage15ChestCell: { r: number; c: number } | null = null;
let stage15SandPoints: any = null;
let stage15SandParticles: Array<{
  ax: number; az: number; bx: number; bz: number;
  phase: number; speed: number; y: number;
}> = [];
let stage15SandTime = 0;
let stage15WetHintShown = false;
// 2026/12/18 追加(絞る案3): 日よけ開閉トーストは開く・閉める各初回だけ。
// 場面を出入りしても繰り返さず、ページを開き直すとまた初回になる。
// セーブ形式は変えない(メモリ上の既読だけ)。
const stage15SwitchToastShown = new Set<string>();
// 2026/12/16 軽量化: 湿砂の目標色は毎フレーム新規生成せず使い回す
// (Color.lerp は相手を書き換えないため共有してよい)
let stage15WetColorDried: any = null;
let stage15WetColorWet: any = null;

/** 干し棚の飾り(干し柿のれんと干物)。点光源は付けない */
function buildStage15DryingRackProp(): any {
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a6238, flatShading: true, roughness: 0.9 });
  for (const sx of [-0.95, 0.95]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.1, 6), wood);
    pole.position.set(sx, 1.05, 0);
    pole.castShadow = true;
    group.add(pole);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), wood);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = 2.02;
  bar.castShadow = true;
  group.add(bar);
  const persimmon = new THREE.MeshStandardMaterial({
    color: 0xe07b2a, flatShading: true, roughness: 0.55,
    emissive: 0x9a4a12, emissiveIntensity: 0.18,
  });
  for (const sx of [-0.62, 0, 0.62]) {
    for (let i = 0; i < 3; i++) {
      const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.17, 7, 5), persimmon);
      fruit.scale.y = 0.85;
      fruit.position.set(sx, 1.78 - i * 0.42, 0);
      fruit.castShadow = true;
      group.add(fruit);
    }
  }
  const surume = new THREE.MeshStandardMaterial({ color: 0xc9a06a, flatShading: true, roughness: 0.8 });
  for (const sx of [-0.31, 0.31]) {
    const fish = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.72, 0.05), surume);
    fish.position.set(sx, 1.55, 0.02);
    fish.castShadow = true;
    group.add(fish);
  }
  return group;
}

/** 干し足場(すのこの筏)。日光で浮き、日陰で沈む */
function buildStage15WetPlatform(length: number): any {
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xa8793f, flatShading: true, roughness: 0.85 });
  const slatCount = Math.max(3, Math.round(length / 0.85));
  for (let i = 0; i < slatCount; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.12, 3.4), wood);
    slat.position.set(-length / 2 + (i + 0.5) * (length / slatCount), 0, 0);
    slat.castShadow = true;
    slat.receiveShadow = true;
    group.add(slat);
  }
  const persimmon = new THREE.MeshStandardMaterial({
    color: 0xe07b2a, flatShading: true, roughness: 0.55,
    emissive: 0x9a4a12, emissiveIntensity: 0.15,
  });
  for (let i = 0; i < Math.max(2, Math.round(length / 2.2)); i++) {
    const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.2, 7, 5), persimmon);
    fruit.scale.y = 0.8;
    fruit.position.set(-length / 2 + (i + 0.5) * (length / Math.max(2, Math.round(length / 2.2))),
      0.2, (i % 2 === 0 ? -1.25 : 1.25));
    fruit.castShadow = true;
    group.add(fruit);
  }
  return group;
}

/** 日よけ(日光スイッチ)。布の開閉で日陰と日向を切り替える */
function buildStage15Awning(): any {
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a6238, flatShading: true, roughness: 0.9 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.4, 6), wood);
  pole.position.y = 1.2;
  pole.castShadow = true;
  group.add(pole);
  const clothPivot = new THREE.Group();
  clothPivot.position.y = 2.35;
  const cloth = new THREE.Mesh(
    new THREE.BoxGeometry(2.0, 0.06, 1.5),
    new THREE.MeshStandardMaterial({ color: 0xd96a4a, flatShading: true, roughness: 0.8, side: THREE.DoubleSide })
  );
  cloth.position.x = 1.0;
  cloth.castShadow = true;
  clothPivot.add(cloth);
  clothPivot.rotation.z = 0.5; // 閉めた状態(日陰)
  group.add(clothPivot);
  const lever = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 6),
    new THREE.MeshStandardMaterial({
      color: 0xffc36a, flatShading: true, roughness: 0.4,
      emissive: 0xff9a2a, emissiveIntensity: 0.45,
    })
  );
  lever.position.y = 1.15;
  group.add(lever);
  group.userData.clothPivot = clothPivot;
  group.userData.clothMesh = cloth;
  group.userData.lever = lever;
  return group;
}

/** 砂の薄い場所(埋まった宝箱の目印)。淡い砂と小さな盛り上がり */
function buildStage15SandMound(x: number, z: number): any {
  const group = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(1.5, 1.7, 0.1, 16),
    new THREE.MeshStandardMaterial({ color: 0xf2ddae, flatShading: true, roughness: 1 })
  );
  disc.position.y = 0.05;
  disc.receiveShadow = true;
  group.add(disc);
  const mound = new THREE.Mesh(
    new THREE.SphereGeometry(0.85, 10, 7),
    new THREE.MeshStandardMaterial({ color: 0xeed9a8, flatShading: true, roughness: 1 })
  );
  mound.scale.y = 0.42;
  mound.position.y = 0.08;
  mound.castShadow = true;
  group.add(mound);
  const sparkle = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.12, 0),
    new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.9 })
  );
  sparkle.position.y = 0.72;
  group.add(sparkle);
  group.position.set(x, 0, z);
  group.userData.sparkle = sparkle;
  group.userData.marker = mound;
  group.userData.bobTime = Math.random() * Math.PI * 2;
  return group;
}

/** 砂粒子の流れ(隠し壁への吸い込み専用。埋まった宝箱は淡い砂の色だけ) */
function buildStage15SandWind(
  segments: Array<{ ax: number; az: number; bx: number; bz: number; color: number; count: number }>,
): void {
  stage15SandParticles = [];
  stage15SandPoints = null;
  const positions: number[] = [];
  const colors: number[] = [];
  const col = new THREE.Color();
  for (const seg of segments) {
    col.setHex(seg.color);
    for (let i = 0; i < seg.count; i++) {
      const jitter = () => (Math.random() - 0.5) * 1.6;
      stage15SandParticles.push({
        ax: seg.ax + jitter(), az: seg.az + jitter(),
        bx: seg.bx + jitter(), bz: seg.bz + jitter(),
        phase: Math.random(), speed: 0.08 + Math.random() * 0.07,
        y: 0.25 + Math.random() * 0.6,
      });
      positions.push(seg.ax, 0.4, seg.az);
      colors.push(col.r, col.g, col.b);
    }
  }
  if (!stage15SandParticles.length) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.45, vertexColors: true, transparent: true, opacity: 0.55,
    depthWrite: false, sizeAttenuation: true,
  });
  stage15SandPoints = new THREE.Points(geo, mat);
  stage15SandPoints.frustumCulled = false;
  scene.add(stage15SandPoints);
  stageDecorations.push(stage15SandPoints);
}

/** 干し足場の上面高さ。足場の外・沈んでいる間は0(主人公・仲間がすのこへ沈まない) */
function stage15PlatformHeightAt(x: number, z: number): number {
  // 2026/12/25 修正(周U・ギミック持ち越し): 足場の状態は場面切替で捨てられる
  // ようにしたが、判定側でもステージ15の迷宮内だけに絞る。絞らないと村や
  // 別ステージで座標が重なった場所だけ主人公・仲間が浮いていた。
  if (typeof currentStageNo !== 'undefined' && currentStageNo !== 15) return 0;
  if (typeof currentMapMode !== 'undefined' && currentMapMode !== 'stage') return 0;
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return 0;
  let best = 0;
  for (const state of stage15RunStates) {
    const r = state.rect;
    if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
    if (!state.platform) continue;
    // 2026/12/16 修正(モーション点検ループ13): 湿っている間の傾き
    // (rotation.z)を接地高さが無視し、上がった側で足が沈み、下がった
    // 側で浮いていた。中心からの距離ぶんの傾きを上面高さへ足す。
    // 浮沈速度・速度倍率は不変。縦向き(dir S)は回転で長手が z 方向に
    // なるため、中心からの z 距離を符号反転して長手座標にする。
    const tilt = state.platform.rotation.z || 0;
    const along = state.dir === 'E'
      ? x - state.platform.position.x
      : -(z - state.platform.position.z);
    const top = state.platform.position.y + 0.06 * Math.cos(tilt) + Math.sin(tilt) * along;
    if (top > best) best = top;
  }
  return best;
}
(window as any).stage15PlatformHeightAt = stage15PlatformHeightAt;

/** 日よけの開け閉め。干し上がりと日陰戻しを切り替える */
function toggleStage15Awning(state: Stage15RunState): void {
  state.dried = !state.dried;
  state.rect.dried = state.dried;
  // 湿った砂の色・影・布の畳みはここで瞬時に切り替えず、updateStage15DryYard が
  // 足場の浮沈と同じブレンドで寄せる(速度倍率の判定は即時切り替えのまま)。
  // 開閉トーストは開く・閉める各初回だけ(影と布の姿で状態が読めるため)。
  const toastKey = state.dried ? 'open' : 'close';
  if (!stage15SwitchToastShown.has(toastKey)
    && typeof window.showToast === 'function') {
    stage15SwitchToastShown.add(toastKey);
    window.showToast(stage15SwitchToastText(state.dried));
  }
}

/** 砂粒子を流し、干し足場の浮沈と日よけの開閉を進める(main.ts から毎フレーム) */
function updateStage15DryYard(dt: number, visualDt: number = dt): void {
  if (typeof currentStageNo !== 'undefined' && currentStageNo !== 15) return;
  if (typeof currentMapMode !== 'undefined' && currentMapMode !== 'stage') return;
  // 2026/12/25 修正(周U・ギミック持ち越し): 村も currentMapMode='stage' のため、
  // 村で湿った砂の案内が出たり、破棄済みの足場・砂粒子を書き続けていた。
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return;
  // 2026/12/16 軽量化: この関数は見た目(砂・足場・布・光柱・湿砂)と
  // visualDt>0 のときだけの案内しか持たない。戦闘・会話・メニュー中
  // (visualDt=0)は同じ座標の書き直し・GPU再アップロード・色の新規生成
  // だけが毎フレーム走っていたため、丸ごと止める。
  if (!(visualDt > 0)) return;
  if (stage15SandPoints && stage15SandParticles.length) {
    stage15SandTime += Math.max(0, visualDt); // 砂は見た目だけ凍結対象
    const pos = stage15SandPoints.geometry.attributes.position;
    for (let i = 0; i < stage15SandParticles.length; i++) {
      const p = stage15SandParticles[i]!;
      const t = (stage15SandTime * p.speed + p.phase) % 1;
      pos.setXYZ(i,
        p.ax + (p.bx - p.ax) * t,
        p.y + Math.sin(stage15SandTime * 1.6 + p.phase * 6.28) * 0.08 - (1 - particleEdgeFade(t)) * 0.9,
        p.az + (p.bz - p.az) * t);
    }
    pos.needsUpdate = true;
  }
  const blend = 1 - Math.exp(-2.2 * Math.max(0, visualDt)); // 足場・布・光柱・湿砂の寄せも見た目だけ凍結
  for (const state of stage15RunStates) {
    if (state.platform) {
      const targetY = state.dried ? 0.16 : -0.24;
      state.platform.position.y += (targetY - state.platform.position.y) * blend;
      const targetTilt = state.dried ? 0 : 0.045;
      state.platform.rotation.z += (targetTilt - state.platform.rotation.z) * blend;
    }
    if (state.awningCloth) {
      const targetRot = state.dried ? -0.85 : 0.5;
      state.awningCloth.rotation.z += (targetRot - state.awningCloth.rotation.z) * blend;
    }
    // 開けたら布が畳まれる姿(横に縮む)。遠くからでも開閉が分かる
    if (state.awningClothMesh) {
      const targetClothScale = state.dried ? 0.32 : 1;
      const cs = state.awningClothMesh.scale.x
        + (targetClothScale - state.awningClothMesh.scale.x) * blend;
      state.awningClothMesh.scale.x = cs;
    }
    // 閉じている間は区間全体に日よけの影色の床。開けると影が晴れる
    if (state.shadowMesh) {
      const targetShadowOpacity = state.dried ? 0 : 0.36;
      state.shadowMesh.material.opacity
        += (targetShadowOpacity - state.shadowMesh.material.opacity) * blend;
    }
    if (state.beam) {
      const targetOpacity = state.dried ? 0.16 : 0;
      state.beam.material.opacity += (targetOpacity - state.beam.material.opacity) * blend;
    }
    if (state.wetMesh) {
      if (!stage15WetColorDried) {
        stage15WetColorDried = new THREE.Color(0xe8d0a0);
        stage15WetColorWet = new THREE.Color(0x7a6248);
      }
      state.wetMesh.material.color.lerp(state.dried ? stage15WetColorDried : stage15WetColorWet, blend);
      const targetWetOpacity = state.dried ? 0.35 : 0.85;
      state.wetMesh.material.opacity += (targetWetOpacity - state.wetMesh.material.opacity) * blend;
    }
  }
  // 場面分岐外で呼ばれるため、会話・メニュー・戦闘中(visualDt=0)は案内を出さない
  if (!stage15WetHintShown && visualDt > 0) {
    const playerRef = (window as any).player;
    if (playerRef && stage15MoveSpeedMultAt(
      stage15RunStates.map(s => s.rect), playerRef.position.x, playerRef.position.z) < 1) {
      stage15WetHintShown = true;
      if (typeof window.showToast === 'function') {
        window.showToast('湿った砂。移動が遅くなる');
      }
    }
  }
}
if (typeof window !== 'undefined') (window as any).updateStage15DryYard = updateStage15DryYard;
if (typeof window !== 'undefined') {
  (window as any).getStage15MoveSpeedMult = (x: number, z: number) => (
    (typeof currentStageNo === 'undefined' || currentStageNo === 15)
    && (typeof currentMapMode === 'undefined' || currentMapMode === 'stage')
    // 2026/12/25 修正(周U): 村では湿った砂の減速を効かせない(座標が重なると
    // 村の中だけ遅くなっていた。ステージ14温度帯の村除外と同系統)。
    && !(typeof isCurrentVillage !== 'undefined' && isCurrentVillage)
  ) ? stage15MoveSpeedMultAt(stage15RunStates.map(s => s.rect), x, z) : 1;
}
// 実ブラウザ確認用(表示・数値には影響しない)
if (typeof window !== 'undefined') {
  (window as any).getStage15Debug = () => ({
    wetRuns: stage15RunStates.map(s => ({
      cells: s.cells.map(p => `${p.r},${p.c}`),
      wetCells: s.wetCells.map(p => `${p.r},${p.c}`),
      dir: s.dir,
      dried: s.dried,
      switchX: s.switchX,
      switchZ: s.switchZ,
      platformY: s.platform ? s.platform.position.y : null,
      shadowOpacity: s.shadowMesh ? s.shadowMesh.material.opacity : null,
      clothScaleX: s.awningClothMesh ? s.awningClothMesh.scale.x : null,
    })),
    switchToastShown: [...stage15SwitchToastShown],
    chestCell: stage15ChestCell,
    sandParticles: stage15SandParticles.length,
    chestIds: (typeof chests !== 'undefined' && Array.isArray(chests))
      ? chests.map((ch: any) => ch && ch.id) : [],
  });
}

/* ---------------------------------------------------------
   2026/12/13 追加(ステージ16刷新・主役ギミック):
   「飴の線路のトロッコ」。谷全体が龍のひげ飴の細工場で、飴の糸を
   撚って作った線路が迷宮全体に張り巡らされる。トロッコは水飴と
   きな粉を運ぶ飴細工の荷車。
   - 2026/12/14 変更(実機指摘「移動はトロッコだけ」「広さを上げて
     たくさん操作できるように」): 線路は入口→途中停留所→門前の本線と、
     最大3本の支線(各支線の先に停留所)。迷宮内の移動はトロッコだけにし、
     徒歩はホーム周辺(プラットフォーム)だけに限る。敵・トレーナー・
     仲良し2人組・回復・宝箱・隠し入口はホームから届く場所へ寄せる。
     線路のセルには敵・わな・飾りを置かない(乗車中の事故防止)。
   - 乗車はホームで調べる操作。操作は加速(↑長押し)・ブレーキ
     (↓/Shift/B、長押しで途中停車→↑再発車/↓逆走)・分岐の進路選択
     (←→)・停車中の降車(Z)と発車(↑=奥へ / ↓=入口へ戻る)。
     終点では必ず止まる。経路は角を丸めた曲線で、速度・向き・
     カメラの引きはなめらかに変える(かくかく対策)。
   - 温度帯: 日向の線路は飴が柔らかくたわんで遅く(6.0)、日陰の線路は
     固くて速い(9.5)。ブレーキで3まで落とせる(温度で性質が変わる
     食べ物の性質を全域の速度ルールにする)。
   - 通常宝箱は枝の停留所の飴の糸の山の下(従来の隠し箱を総数を
     増やさず見える形へ寄せた)。隠しは支線の線路が壁へ吸い込まれる
     場所(既存の隠し部屋。糸の粒子の流れを手がかり1段階目にする)。
   粒子は THREE.Points・点光源なし(重さ対策)。
--------------------------------------------------------- */
type Stage16Zone = 'sunny' | 'shade';

/** 入口からの距離帯(0〜1)から温度帯を決める (純粋関数)。
 *  日向(柔らかい飴)と日陰(固い飴)が交互に現れる。 */
function stage16TrolleyZoneForBand(band: number): Stage16Zone {
  const idx = Math.floor(Math.max(0, Math.min(0.999, band)) / 0.24);
  return idx % 2 === 0 ? 'sunny' : 'shade';
}

/** トロッコの目標速度 (純粋関数)。ブレーキで3、日向6.0、日陰9.5 */
function stage16TrolleyTargetSpeed(zone: Stage16Zone, braking: boolean): number {
  if (braking) return 3;
  return zone === 'shade' ? 9.5 : 6.0;
}

/** 温度帯が変わったときの案内文 (純粋関数) */
function stage16ZoneToastText(zone: Stage16Zone): string {
  return zone === 'shade'
    ? '日陰。トロッコが速くなる'
    : '日向。トロッコが遅くなる';
}

interface Stage16RouteCell { r: number; c: number }
interface Stage16BranchRoute {
  junctionIndex: number;              // 分岐の mainPath 上の位置
  path: Stage16RouteCell[];           // 分岐→停留所(分岐セルを含む)
}
interface Stage16Route {
  mainPath: Stage16RouteCell[];       // 入口→ボスセル
  gateIndex: number;                  // 門前ホームの mainPath 上の位置
  junctionIndex: number;              // 主支線の分岐の位置(-1=支線なし)
  branchPath: Stage16RouteCell[];     // 主支線(分岐セルを含む。宝箱の停留所)
  branches: Stage16BranchRoute[];     // 全支線(主支線が先頭。最大3本)
  stopIndices: number[];              // 本線の途中停留所の mainPath 上の位置
  dist: number[][];
  goalDist: number;
}

/**
 * トロッコの経路を選ぶ (純粋関数)。
 * 本線は入口→ボスの最短路(まっすぐを優先して曲がりを減らす)。
 * 支線は本線から外れた行き止まり(配置物と重ならない・帯0.25〜0.85)
 * への最短の枝で、分岐は帯0.15〜0.75・門前ホームまで2セル以上残す。
 * 支線が見つからなければ本線だけ(分岐なし)になる。
 */
function stage16BuildTrolleyRoute(
  grid: Array<Array<{ walls: { N: boolean; S: boolean; E: boolean; W: boolean } }>>,
  cols: number, rows: number,
  bossCell: Stage16RouteCell,
  blockedKeys: string[],
): Stage16Route {
  const blocked = new Set(blockedKeys);
  const inBounds = (r: number, c: number) => r >= 0 && r < rows && c >= 0 && c < cols;
  const neighbors = (r: number, c: number): Stage16RouteCell[] => {
    const cell = grid[r] && grid[r]![c];
    if (!cell) return [];
    const out: Stage16RouteCell[] = [];
    if (!cell.walls.N && inBounds(r - 1, c)) out.push({ r: r - 1, c });
    if (!cell.walls.S && inBounds(r + 1, c)) out.push({ r: r + 1, c });
    if (!cell.walls.E && inBounds(r, c + 1)) out.push({ r, c: c + 1 });
    if (!cell.walls.W && inBounds(r, c - 1)) out.push({ r, c: c - 1 });
    return out;
  };
  // 入口からのBFS距離
  const dist: number[][] = Array.from({ length: rows }, () => new Array(cols).fill(-1));
  const queue: Stage16RouteCell[] = [{ r: 0, c: 0 }];
  dist[0]![0] = 0;
  while (queue.length) {
    const cur = queue.shift()!;
    for (const nb of neighbors(cur.r, cur.c)) {
      if (dist[nb.r]![nb.c] === -1) {
        dist[nb.r]![nb.c] = dist[cur.r]![cur.c]! + 1;
        queue.push(nb);
      }
    }
  }
  const goalDist = dist[bossCell.r]![bossCell.c]!;
  // 本線: ボスから入口へ、距離が1つ小さい隣へ戻る(まっすぐ優先)
  const mainPath: Stage16RouteCell[] = [bossCell];
  let prevDir: string | null = null;
  let cur: Stage16RouteCell = bossCell;
  while (!(cur.r === 0 && cur.c === 0)) {
    const cands = neighbors(cur.r, cur.c)
      .filter(p => dist[p.r]![p.c] === dist[cur.r]![cur.c]! - 1);
    if (!cands.length) break;
    const dirOf = (p: Stage16RouteCell) => `${Math.sign(p.r - cur.r)},${Math.sign(p.c - cur.c)}`;
    const straight = prevDir ? cands.find(p => dirOf(p) === prevDir) : undefined;
    const next = straight || cands[0]!;
    prevDir = dirOf(next);
    mainPath.unshift(next);
    cur = next;
  }
  const gateIndex = Math.max(1, mainPath.length - 3);
  const mainKeys = new Set(mainPath.map(p => `${p.r},${p.c}`));
  // 本線からのBFS(支線の親を復元するため)
  const offDist: number[][] = Array.from({ length: rows }, () => new Array(cols).fill(-1));
  const offParent = new Map<string, string>();
  const offQueue: Stage16RouteCell[] = [];
  for (const p of mainPath) { offDist[p.r]![p.c] = 0; offQueue.push(p); }
  while (offQueue.length) {
    const cell = offQueue.shift()!;
    for (const nb of neighbors(cell.r, cell.c)) {
      if (offDist[nb.r]![nb.c] === -1) {
        offDist[nb.r]![nb.c] = offDist[cell.r]![cell.c]! + 1;
        offParent.set(`${nb.r},${nb.c}`, `${cell.r},${cell.c}`);
        offQueue.push(nb);
      }
    }
  }
  const bandOf = (r: number, c: number) => (goalDist > 0 && dist[r]![c]! >= 0)
    ? dist[r]![c]! / goalDist : -1;
  const isDeadEnd = (r: number, c: number) => {
    const cell = grid[r] && grid[r]![c];
    if (!cell) return false;
    return (['N', 'S', 'E', 'W'] as const).filter(d => cell.walls[d]).length >= 3;
  };
  // 2026/12/14 変更(広さ拡大): 支線は最大3本まで選ぶ。候補を行き止まり
  // すべてから集め、主支線(宝箱)は従来条件で最良のもの、追加支線は
  // 分岐同士が4セル以上離れ、支線同士のセルが重ならないものを足す。
  interface BranchCand {
    cell: Stage16RouteCell; junction: Stage16RouteCell; jIndex: number;
    path: Stage16RouteCell[]; score: number; primaryOk: boolean;
  }
  const cands: BranchCand[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const key = `${r},${c}`;
      if (mainKeys.has(key) || blocked.has(key)) continue;
      const off = offDist[r]![c]!;
      if (off < 2 || off > 7) continue;
      // 主支線は行き止まり、追加支線は行き止まりでなくても停留所にできる
      const deadEnd = isDeadEnd(r, c);
      const band = bandOf(r, c);
      if (band < 0.08 || band > 0.95) continue;
      let k: string | undefined = key;
      let junction: Stage16RouteCell | null = null;
      let pathOk = true;
      const rev: Stage16RouteCell[] = [];
      while (k) {
        const [pr, pc] = k.split(',').map(Number);
        rev.unshift({ r: pr!, c: pc! });
        if (mainKeys.has(k)) { junction = { r: pr!, c: pc! }; break; }
        if (blocked.has(k) && k !== key) { pathOk = false; break; }
        k = offParent.get(k);
      }
      if (!pathOk || !junction) continue;
      const jIndex = mainPath.findIndex(p => p.r === junction!.r && p.c === junction!.c);
      const jBand = bandOf(junction.r, junction.c);
      if (jIndex < 2 || gateIndex - jIndex < 2) continue;
      if (jBand < 0.05 || jBand > 0.9) continue;
      const primaryOk = deadEnd && off <= 6 && band >= 0.25 && band <= 0.85
        && jBand >= 0.15 && jBand <= 0.75;
      // 長い枝・行き止まり・帯0.55に近いものを優先(決定的)
      const score = off * 10 + (deadEnd ? 6 : 0) - Math.abs(band - 0.55) * 4 - r * 0.001 - c * 0.0001;
      cands.push({ cell: { r, c }, junction, jIndex, path: rev, score, primaryOk });
    }
  }
  cands.sort((a, b) => b.score - a.score);
  const branches: Stage16BranchRoute[] = [];
  const usedBranchKeys = new Set<string>();
  const tryAdd = (cand: BranchCand): boolean => {
    if (branches.some(b => Math.abs(b.junctionIndex - cand.jIndex) < 3)) return false;
    // 分岐セル(本線上)以外のセルが既存支線と重なったら採らない
    for (let i = 1; i < cand.path.length; i++) {
      if (usedBranchKeys.has(`${cand.path[i]!.r},${cand.path[i]!.c}`)) return false;
    }
    branches.push({ junctionIndex: cand.jIndex, path: cand.path });
    for (let i = 1; i < cand.path.length; i++) {
      usedBranchKeys.add(`${cand.path[i]!.r},${cand.path[i]!.c}`);
    }
    return true;
  };
  const primary = cands.find(cd => cd.primaryOk) || cands[0];
  if (primary) tryAdd(primary);
  for (const cand of cands) {
    if (branches.length >= 3) break;
    if (cand === primary) continue;
    tryAdd(cand);
  }
  // 主支線を先頭に保ったまま、残りは分岐の位置順に並べる
  const rest = branches.slice(1).sort((a, b) => a.junctionIndex - b.junctionIndex);
  const orderedBranches = branches.length ? [branches[0]!, ...rest] : [];
  const junctionIndex = orderedBranches.length ? orderedBranches[0]!.junctionIndex : -1;
  const branchPath = orderedBranches.length ? orderedBranches[0]!.path : [];
  // 本線の途中停留所: 門前までの1/3・2/3付近。分岐・入口・門前とは
  // 2セル以上離す(停車と分岐選択が重ならないように)。
  const stopIndices: number[] = [];
  for (const frac of [1 / 3, 2 / 3]) {
    const want = Math.round(gateIndex * frac);
    for (const candIdx of [want, want - 1, want + 1, want - 2, want + 2]) {
      if (candIdx < 3 || gateIndex - candIdx < 3) continue;
      if (orderedBranches.some(b => Math.abs(b.junctionIndex - candIdx) < 3)) continue;
      if (stopIndices.some(i => Math.abs(i - candIdx) < 4)) continue;
      stopIndices.push(candIdx);
      break;
    }
  }
  stopIndices.sort((a, b) => a - b);
  return { mainPath, gateIndex, junctionIndex, branchPath, branches: orderedBranches, stopIndices, dist, goalDist };
}

/* ---------------------------------------------------------
   2026/12/14 変更(実機指摘): 歩いて渡る糸の近道は廃止した。
   「移動はトロッコだけ」に合わせ、支線と本線を結ぶ歩行路は作らず、
   その分だけ支線と停留所を増やしてトロッコで回れる範囲を広げた。
   以下は滑らかさ・歩行範囲の純粋関数。
--------------------------------------------------------- */
interface Stage16SmoothPoint { x: number; z: number; band: number }

/**
 * 線路の中心線を角丸めする (純粋関数・Chaikin法)。
 * セル中心を結ぶ折れ線のままでは、角で向きが90度いきなり変わって
 * かくかくする。角を繰り返し切り落として曲線にすると、向きが少しずつ
 * 変わる。切り落とした区間は角のセルの内側に収まるので、壁へは
 * 食い込まない。両端(ホーム)はそのまま残す。
 */
function stage16SmoothPathPoints(points: Stage16SmoothPoint[], iterations: number = 2): Stage16SmoothPoint[] {
  if (points.length < 3) return points.map(p => ({ ...p }));
  let cur = points.map(p => ({ ...p }));
  for (let it = 0; it < iterations; it++) {
    const next: Stage16SmoothPoint[] = [cur[0]!];
    for (let i = 0; i < cur.length - 1; i++) {
      const a = cur[i]!, b = cur[i + 1]!;
      next.push({
        x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25,
        band: a.band * 0.75 + b.band * 0.25,
      });
      next.push({
        x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75,
        band: a.band * 0.25 + b.band * 0.75,
      });
    }
    next.push(cur[cur.length - 1]!);
    cur = next;
  }
  return cur;
}

/** 角度を目標へなめらかに寄せる (純粋関数)。rate は1秒あたりの寄せ具合 */
function stage16SmoothAngle(current: number, target: number, dt: number, rate: number = 6): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-rate * Math.max(0, dt)));
}

/**
 * 速度を目標へなめらかに寄せる (純粋関数)。
 * 加速はゆっくり、ブレーキはしっかり効く。温度帯の上限(日向6.0・
 * 日陰9.5)とブレーキ目標3は従来どおりで、寄せ方だけを滑らかにする。
 */
function stage16SmoothSpeed(
  speed: number, target: number, dt: number,
  opts: { braking?: boolean; throttle?: boolean } = {},
): number {
  const rate = target < speed
    ? (opts.braking ? 2.8 : 1.1)
    : (opts.throttle ? 1.5 : 0.85);
  const next = speed + (target - speed) * (1 - Math.exp(-rate * Math.max(0, dt)));
  // 目標を大きく行き過ぎない(上限・ブレーキ目標の維持)
  return target >= speed ? Math.min(target, next) : Math.max(target, next);
}

/**
 * カーブでの速度上限 (純粋関数)。
 * 2026/12/14 修正(カクカク再指摘): 以前は「先の向きとの内積が
 * 0.85未満で5.6、0.55未満で4.4」と段階で切り替わっていたため、
 * カーブの入り口で目標速度が跳ね、速度が波打って見えた。
 * 曲がり角度に対して連続に下げる形にする(直線では上限9.5のまま、
 * きついカーブでは4.4まで。温度帯の上限自体は変えない)。
 */
function stage16CurveSpeedLimit(dot: number): number {
  const theta = Math.acos(Math.max(-1, Math.min(1, dot)));
  return Math.max(4.4, 9.5 - 6.5 * Math.min(1, theta / 1.1));
}

/**
 * 分岐を曲がるときの速度上限 (純粋関数)。
 * 分岐では辺が切り替わり、進行方向がその場で変わる。曲がる角度が
 * 大きいほど、分岐に近づくにつれてなめらかに落とす(直進なら上限の
 * まま)。remain は分岐までの残り距離。
 */
function stage16JunctionSpeedLimit(turnAngle: number, remain: number): number {
  const angle = Math.abs(turnAngle);
  if (angle < 0.05) return 9.5;
  const limit = Math.max(4.2, 9.5 - 6.0 * Math.sin(Math.min(Math.PI, angle) / 2));
  const approach = Math.max(0, Math.min(1, (12 - remain) / 8));
  return 9.5 + (limit - 9.5) * approach;
}

/**
 * 分岐通過時の表示位置の混ぜ具合 (純粋関数)。
 * 分岐では線路の向きがその場で変わるため、そのままでは進行方向が
 * 瞬時に跳ねる。分岐を過ぎてから少しの間、入ってきた向きへ進んだ
 * 位置と新しい線路上の位置をなめらかに混ぜて、曲がりを丸める。
 * traveled は分岐を過ぎてからの走行距離。
 */
function stage16TurnBlendFactor(traveled: number): number {
  const t = Math.max(0, Math.min(1, traveled / 2.4));
  return t * t * (3 - 2 * t);
}

/**
 * 角丸めした中心線を等間隔に取り直して、さらに平滑化する (純粋関数)。
 * 2026/12/14 追加(カクカク再指摘): Chaikin法だけでは頂点の間隔が
 * ばらつき、角や分岐の近くで曲がりが短い区間に集中して、進行方向が
 * 段状に変わっていた。等間隔に取り直して前後の点と混ぜると、曲がりが
 * 長い区間に分散する。両端はそのまま残す。
 */
function stage16ResampleSmoothPoints(
  points: Stage16SmoothPoint[], spacing: number = 0.25, passes: number = 8,
): Stage16SmoothPoint[] {
  if (points.length < 3) return points.map(p => ({ ...p }));
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    cum.push(cum[i - 1]! + Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.z - points[i - 1]!.z));
  }
  const total = cum[cum.length - 1]!;
  if (total < spacing * 2) return points.map(p => ({ ...p }));
  const n = Math.max(2, Math.round(total / spacing));
  let pts: Stage16SmoothPoint[] = [];
  for (let k = 0; k <= n; k++) {
    const d = total * k / n;
    let i = 0;
    while (i < cum.length - 2 && cum[i + 1]! < d) i++;
    const seg = Math.max(0.0001, cum[i + 1]! - cum[i]!);
    const t = (d - cum[i]!) / seg;
    pts.push({
      x: points[i]!.x + (points[i + 1]!.x - points[i]!.x) * t,
      z: points[i]!.z + (points[i + 1]!.z - points[i]!.z) * t,
      band: points[i]!.band + (points[i + 1]!.band - points[i]!.band) * t,
    });
  }
  for (let pass = 0; pass < passes; pass++) {
    const next = pts.map(p => ({ ...p }));
    for (let i = 1; i < pts.length - 1; i++) {
      next[i]!.x = pts[i]!.x * 0.5 + (pts[i - 1]!.x + pts[i + 1]!.x) * 0.25;
      next[i]!.z = pts[i]!.z * 0.5 + (pts[i - 1]!.z + pts[i + 1]!.z) * 0.25;
    }
    pts = next;
  }
  return pts;
}

interface Stage16WalkZone { x: number; z: number; r: number }

/**
 * 徒歩で立てる場所か (純粋関数)。
 * 移動はトロッコだけにし、徒歩はホーム周辺のプラットフォーム内だけ。
 * いま範囲の外にいる場合(旧セーブ・ワープ着地など)は、戻れるよう
 * 移動を止めない(詰み防止)。範囲へ入ったあとは外へ出られない。
 */
function stage16WalkAllowed(
  zones: Stage16WalkZone[], x: number, z: number, fromX?: number, fromZ?: number,
): boolean {
  if (!zones.length) return true;
  const inside = (px: number, pz: number) => zones.some(zn => Math.hypot(px - zn.x, pz - zn.z) <= zn.r);
  if (inside(x, z)) return true;
  if (typeof fromX === 'number' && typeof fromZ === 'number' && !inside(fromX, fromZ)) return true;
  return false;
}

/**
 * 徒歩範囲の中だけで、壁を越えずに歩いて届くセル (純粋関数)。
 * 2026/12/14 修正(最後の全点検): 徒歩範囲の円が重なっていても、壁で
 * 隔てられていれば歩いては届かない。回復の泉・隠し入口・夜の宝箱が
 * 「範囲内なのに到達できない」場所に置かれていたため、配置の候補は
 * この到達可能性で絞る。セル中心が範囲内にあるセル同士を、壁の無い
 * 辺でつないでBFSする(開始セルは範囲外でも起点として含める)。
 */
function stage16WalkReachableCells(
  grid: Array<Array<{ walls: { N: boolean; S: boolean; E: boolean; W: boolean } }>>,
  cols: number, rows: number,
  starts: Stage16RouteCell[], zones: Stage16WalkZone[], cellConst: number = 5,
): Set<string> {
  const centerX = (c: number) => (c - (cols - 1) / 2) * cellConst;
  const centerZ = (r: number) => (r - (rows - 1) / 2) * cellConst;
  const inside = (r: number, c: number) => zones.some(
    zn => Math.hypot(centerX(c) - zn.x, centerZ(r) - zn.z) <= zn.r);
  const seen = new Set<string>();
  const queue: Stage16RouteCell[] = [];
  for (const st of starts) {
    const key = `${st.r},${st.c}`;
    if (!seen.has(key)) { seen.add(key); queue.push(st); }
  }
  while (queue.length) {
    const cur = queue.shift()!;
    const cell = grid[cur.r] && grid[cur.r]![cur.c];
    if (!cell || !cell.walls) continue;
    const next: Array<{ r: number; c: number; open: boolean }> = [
      { r: cur.r - 1, c: cur.c, open: !cell.walls.N },
      { r: cur.r + 1, c: cur.c, open: !cell.walls.S },
      { r: cur.r, c: cur.c + 1, open: !cell.walls.E },
      { r: cur.r, c: cur.c - 1, open: !cell.walls.W },
    ];
    for (const nb of next) {
      if (!nb.open || nb.r < 0 || nb.r >= rows || nb.c < 0 || nb.c >= cols) continue;
      const key = `${nb.r},${nb.c}`;
      if (seen.has(key) || !inside(nb.r, nb.c)) continue;
      seen.add(key);
      queue.push({ r: nb.r, c: nb.c });
    }
  }
  return seen;
}

/**
 * ステージ16で、ホームから歩いて届くセル全部 (純粋関数)。
 * 夜の宝箱の配置(maze-generate.ts)が、到達できない宝箱を置かない
 * ようにするために window 経由で参照する。経路は決定的なので、
 * 配置側で作り直しても実際の線路と一致する。
 */
function stage16WalkReachableKeysForGrid(
  grid: Array<Array<{ walls: { N: boolean; S: boolean; E: boolean; W: boolean } }>>,
  cols: number, rows: number, bossCell: Stage16RouteCell, cellConst: number = 5,
  includeRouteCells: boolean = false,
): Set<string> {
  const route = stage16BuildTrolleyRoute(grid, cols, rows, bossCell, [`${bossCell.r},${bossCell.c}`]);
  const stations: Stage16RouteCell[] = [
    route.mainPath[0]!,
    ...route.stopIndices.map(i => route.mainPath[i]!),
    route.mainPath[route.gateIndex]!,
    ...route.branches.map(b => b.path[b.path.length - 1]!),
  ];
  const centerX = (c: number) => (c - (cols - 1) / 2) * cellConst;
  const centerZ = (r: number) => (r - (rows - 1) / 2) * cellConst;
  const zones: Stage16WalkZone[] = stations.map(st => ({ x: centerX(st.c), z: centerZ(st.r), r: 8 }));
  zones.push({ x: centerX(bossCell.c), z: centerZ(bossCell.r), r: 7 });
  const reachable = stage16WalkReachableCells(grid, cols, rows, stations, zones, cellConst);
  // 線路・ホームのセル自体は配置先にしない(枝の停留所で飴の糸の山や
  // トロッコと重なってしまうため)。隠し入口だけは線路沿いの外周セルも
  // 入口になりうるため、includeRouteCells で含められるようにする。
  if (!includeRouteCells) {
    for (const p of route.mainPath) reachable.delete(`${p.r},${p.c}`);
    for (const b of route.branches) for (const p of b.path) reachable.delete(`${p.r},${p.c}`);
  }
  return reachable;
}
if (typeof window !== 'undefined') {
  (window as any).stage16WalkReachableKeysForGrid = stage16WalkReachableKeysForGrid;
}

/**
 * 回復の泉の置き場 (純粋関数)。
 * 2026/12/14 修正(最後の全点検): 従来はボスの門から幾何学的に近い
 * 空きセルを選んでいたため、ステージ15では門から24セル先、ステージ16
 * では徒歩範囲の外側に隔てられて歩いて届かない場所に置かれていた。
 * 15は門からの経路距離が一番近いセル、16は門前ホームから徒歩範囲の
 * 中だけで届くセルの中から門に近いセルを選ぶ。候補が無ければ null
 * (呼び出し側が従来の選び方へ戻す)。数値・報酬・IDは変えない。
 */
function lateStageHealCell(
  grid: Array<Array<{ walls: { N: boolean; S: boolean; E: boolean; W: boolean } }>>,
  cols: number, rows: number, bossCell: Stage16RouteCell,
  blockedKeys: Set<string>, gateCell: Stage16RouteCell | null, cellConst: number = 5,
): Stage16RouteCell | null {
  const free = (r: number, c: number) => {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return false;
    if (r === bossCell.r && c === bossCell.c) return false;
    if (blockedKeys.has(`${r},${c}`)) return false;
    const cell = grid[r] && grid[r]![c];
    return !!cell && !!cell.walls
      && (!cell.walls.N || !cell.walls.S || !cell.walls.E || !cell.walls.W);
  };
  // ボスの門からの経路距離
  const dist: number[][] = Array.from({ length: rows }, () => new Array(cols).fill(-1));
  const queue: Stage16RouteCell[] = [bossCell];
  dist[bossCell.r]![bossCell.c] = 0;
  while (queue.length) {
    const cur = queue.shift()!;
    const cell = grid[cur.r] && grid[cur.r]![cur.c];
    if (!cell || !cell.walls) continue;
    const next: Array<{ r: number; c: number; open: boolean }> = [
      { r: cur.r - 1, c: cur.c, open: !cell.walls.N },
      { r: cur.r + 1, c: cur.c, open: !cell.walls.S },
      { r: cur.r, c: cur.c + 1, open: !cell.walls.E },
      { r: cur.r, c: cur.c - 1, open: !cell.walls.W },
    ];
    for (const nb of next) {
      if (!nb.open || nb.r < 0 || nb.r >= rows || nb.c < 0 || nb.c >= cols) continue;
      if (dist[nb.r]![nb.c] !== -1) continue;
      dist[nb.r]![nb.c] = dist[cur.r]![cur.c]! + 1;
      queue.push({ r: nb.r, c: nb.c });
    }
  }
  let candidates: Stage16RouteCell[] = [];
  if (gateCell) {
    const centerX = (c: number) => (c - (cols - 1) / 2) * cellConst;
    const centerZ = (r: number) => (r - (rows - 1) / 2) * cellConst;
    const reachable = stage16WalkReachableCells(grid, cols, rows, [gateCell], [
      { x: centerX(gateCell.c), z: centerZ(gateCell.r), r: 8 },
      { x: centerX(bossCell.c), z: centerZ(bossCell.r), r: 7 },
    ], cellConst);
    candidates = [...reachable]
      .map(key => { const [r, c] = key.split(',').map(Number); return { r: r!, c: c! }; })
      .filter(p => free(p.r, p.c)
        && !(p.r === gateCell.r && p.c === gateCell.c)
        && Math.max(Math.abs(p.r - bossCell.r), Math.abs(p.c - bossCell.c)) <= 3);
  } else {
    for (let r = bossCell.r - 2; r <= bossCell.r + 2; r++) {
      for (let c = bossCell.c - 2; c <= bossCell.c + 2; c++) {
        if (free(r, c)) candidates.push({ r, c });
      }
    }
  }
  candidates = candidates.filter(p => dist[p.r]![p.c]! > 0);
  if (!candidates.length) return null;
  candidates.sort((a, b) => (dist[a.r]![a.c]! - dist[b.r]![b.c]!)
    || (Math.max(Math.abs(a.r - bossCell.r), Math.abs(a.c - bossCell.c))
      - Math.max(Math.abs(b.r - bossCell.r), Math.abs(b.c - bossCell.c)))
    || (a.r - b.r) || (a.c - b.c));
  return candidates[0]!;
}

interface Stage16Node {
  id: string; // entrance / stop1 / stop2 / gate / branch / branch2 / branch3 / junction / junction2 / junction3
  kind: 'station' | 'junction';
  r: number; c: number; x: number; z: number;
  label: string;
  depth: number; // 入口からの進み具合(発車方向の判定用)
  alightX: number; alightZ: number;
}
interface Stage16Edge {
  id: string;
  a: string; b: string; // ノードID(a→bが「奥へ」方向)
  kind: 'main' | 'branch';
  cells: Stage16RouteCell[];
  points: Array<{ x: number; z: number; band: number }>; // 角丸め済みの中心線
  cum: number[];
  length: number;
}
interface Stage16Cart {
  mesh: any;
  wheels: any[];
  threads: any;
  nodeId: string | null; // 停車中のホーム(走行中はnull)
}
let stage16Nodes: Stage16Node[] = [];
let stage16Edges: Stage16Edge[] = [];
let stage16Carts: Stage16Cart[] = [];
let stage16ChestCell: Stage16RouteCell | null = null;
let stage16RouteCells: Stage16RouteCell[] = [];
// 2026/12/14 追加(移動はトロッコだけ): 徒歩で立てるホーム周辺の範囲。
// 場面切替で必ず解く。main.ts の移動判定が window 経由で参照する。
let stage16WalkZones: Stage16WalkZone[] = [];
let stage16WalkHintAt = 0;
let stage16Ride: {
  cart: Stage16Cart;
  edge: Stage16Edge;
  dir: 1 | -1;
  s: number;
  speed: number;
  state: 'stopped' | 'moving';
  atNode: string; // 停車中のホーム(途中停車では直近の到達予定ノード)
  midStop: boolean; // ブレーキ長押しによる途中停車
  brakeHold: number; // ブレーキ長押しの継続時間
  heading: number; // なめらかに寄せた表示上の向き
  lean: number; // カーブでの傾き(なめらかに寄せる)
  distAcc: number; // 走行距離(上下の揺れ・継ぎ目音用)
  choice: string | null; // 分岐で選んだ行き先ノードID
  junctionWarned: boolean;
  zone: Stage16Zone | null;
  jointAcc: number;
  prevKeys: Record<string, boolean>;
  // 2026/12/14 追加(カクカク再指摘): 分岐を過ぎた直後の丸め用。
  // 入ってきた辺と向きを覚え、仲間は前の辺の上を追い、表示位置は
  // 入ってきた向きと新しい線路を混ぜる(進行方向の瞬時の跳ね防止)。
  prevEdge: Stage16Edge | null;
  prevDir: 1 | -1;
  turnFromX: number; // 分岐ノードの位置
  turnFromZ: number;
  turnDirX: number; // 入ってきた向き(単位ベクトル)
  turnDirZ: number;
} | null = null;
let stage16TrolleyLastUpdateMs = 0;
let stage16SignArrows: Array<{ mesh: any; mat: any; toNode: string; junctionId: string }> = [];
let stage16WindPoints: any = null;
let stage16WindParticles: Array<{ ox: number; oy: number; oz: number; phase: number }> = [];
let stage16ThreadPoints: any = null;
let stage16ThreadParticles: Array<{
  ax: number; az: number; bx: number; bz: number;
  phase: number; speed: number; y: number;
}> = [];
let stage16ParticleTime = 0;

/** 線路の上の位置を距離sから求める(向きは前後の点から取る) */
function stage16PointAt(edge: Stage16Edge, s: number): { x: number; z: number; band: number; dx: number; dz: number } {
  const posAt = (ss: number) => {
    const clamped = Math.max(0, Math.min(edge.length, ss));
    let i = 0;
    while (i < edge.cum.length - 2 && edge.cum[i + 1]! < clamped) i++;
    const segLen = Math.max(0.0001, edge.cum[i + 1]! - edge.cum[i]!);
    const t = (clamped - edge.cum[i]!) / segLen;
    const p0 = edge.points[i]!, p1 = edge.points[i + 1]!;
    return {
      x: p0.x + (p1.x - p0.x) * t,
      z: p0.z + (p1.z - p0.z) * t,
      band: p0.band + (p1.band - p0.band) * t,
    };
  };
  const here = posAt(s);
  // 2026/12/14 修正(カクカク再指摘): 向きをその区間の直線の向きにすると、
  // 頂点を過ぎるたびに向きが段状に跳ねる。前後1.1ずつの点から向きを
  // 取ると、向きが少しずつ変わる(位置そのものは線路上のまま)。
  const back = posAt(s - 1.1);
  const fwd = posAt(s + 1.1);
  let dx = fwd.x - back.x, dz = fwd.z - back.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.0001) { dx = 0; dz = 1; } else { dx /= len; dz /= len; }
  return { ...here, dx, dz };
}

/** ノードから出る辺の一覧(行き先ノードIDつき) */
function stage16ExitsFrom(nodeId: string, excludeEdgeId?: string): Array<{ edge: Stage16Edge; dir: 1 | -1; toNode: string }> {
  const out: Array<{ edge: Stage16Edge; dir: 1 | -1; toNode: string }> = [];
  for (const edge of stage16Edges) {
    if (excludeEdgeId && edge.id === excludeEdgeId) continue;
    if (edge.a === nodeId) out.push({ edge, dir: 1, toNode: edge.b });
    else if (edge.b === nodeId) out.push({ edge, dir: -1, toNode: edge.a });
  }
  return out;
}

/** 分岐の既定の進路 (純粋関数)。選ばなくても詰まらない既定にする。
 *  本線を奥へ進んでいる時は本線の続き(深い方)、入口へ戻っている時と
 *  支線から来た時は入口側の本線(浅い方)を既定にする。 */
function stage16DefaultJunctionChoice(
  options: Array<{ toNode: string; kind?: string; depth?: number }> | string[],
  incoming?: { kind?: string; forward?: boolean },
): string | null {
  const opts = options.map(o => (typeof o === 'string' ? { toNode: o } : o));
  const mains = opts.filter(o => o.kind === 'main');
  if (mains.length) {
    const wantDeep = incoming ? (incoming.kind === 'main' && !!incoming.forward) : true;
    const sorted = [...mains].sort((a, b) => (a.depth ?? 0) - (b.depth ?? 0));
    const pick = wantDeep
      ? [...sorted].reverse().find(o => o.toNode !== 'entrance') || sorted[sorted.length - 1]
      : sorted[0];
    if (pick) return pick.toNode;
  }
  if (opts.some(o => o.toNode === 'gate')) return 'gate';
  if (opts.some(o => o.toNode === 'entrance')) return 'entrance';
  return opts[0]?.toNode ?? null;
}

/** 分岐の看板アイコン名 (純粋関数) */
function stage16NodeIconLabel(nodeId: string): string {
  if (nodeId === 'gate') return '門';
  if (nodeId === 'branch') return '宝箱';
  if (nodeId === 'entrance') return '村';
  if (nodeId.startsWith('branch')) return '枝の停留所';
  if (nodeId.startsWith('stop')) return '停留所';
  return nodeId;
}

/** 飴の糸が垂れる飾り(細工場の作業場)。点光源は付けない */
function buildStage16CandyRackProp(): any {
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x6a3a2a, flatShading: true, roughness: 0.9 });
  for (const sx of [-0.95, 0.95]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.1, 6), wood);
    pole.position.set(sx, 1.05, 0);
    pole.castShadow = true;
    group.add(pole);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), wood);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = 2.02;
  bar.castShadow = true;
  group.add(bar);
  const threadMat = new THREE.MeshStandardMaterial({
    color: 0xfff3e0, flatShading: true, roughness: 0.35,
    emissive: 0xffd9a8, emissiveIntensity: 0.22,
  });
  const pinkMat = new THREE.MeshStandardMaterial({
    color: 0xffb8c8, flatShading: true, roughness: 0.4,
    emissive: 0xff8aa8, emissiveIntensity: 0.18,
  });
  for (let i = 0; i < 7; i++) {
    const len = 0.9 + (i % 3) * 0.35;
    const thread = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.02, len, 5),
      i % 2 === 0 ? threadMat : pinkMat);
    thread.position.set(-0.84 + i * 0.28, 2.02 - len / 2, 0);
    group.add(thread);
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.09, 7, 5), i % 2 === 0 ? pinkMat : threadMat);
    drop.position.set(-0.84 + i * 0.28, 2.02 - len, 0);
    group.add(drop);
  }
  return group;
}

/** 飴の糸の山(通常宝箱の目印)。調べると糸がほどけて宝箱が出る */
function buildStage16CandyMound(x: number, z: number): any {
  const group = new THREE.Group();
  const mound = new THREE.Mesh(
    new THREE.SphereGeometry(1.05, 12, 8),
    new THREE.MeshStandardMaterial({
      color: 0xfff3e0, flatShading: true, roughness: 0.4,
      emissive: 0xffd9a8, emissiveIntensity: 0.15,
    }));
  mound.scale.y = 0.55;
  mound.position.y = 0.1;
  mound.castShadow = true;
  group.add(mound);
  const pinkMat = new THREE.MeshStandardMaterial({
    color: 0xffb8c8, flatShading: true, roughness: 0.4,
    emissive: 0xff8aa8, emissiveIntensity: 0.2,
  });
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    const strand = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.07, 6, 18), pinkMat);
    strand.rotation.x = Math.PI / 2 + (i % 2 ? 0.35 : -0.2);
    strand.rotation.z = a;
    strand.position.y = 0.32 + i * 0.05;
    group.add(strand);
  }
  const sparkle = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.13, 0),
    new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.9 }));
  sparkle.position.y = 0.95;
  group.add(sparkle);
  group.position.set(x, 0, z);
  group.userData.sparkle = sparkle;
  // 2026/12/16 修正(ステージ13〜17点検): 共通の上下動の基準0.72で
  // 上書きされ、きらめきが山に沈んでいた。基準の高さを渡す。
  group.userData.sparkleBaseY = 0.95;
  return group;
}

/** トロッコ(水飴ときな粉を運ぶ飴細工の荷車) */
function buildStage16Cart(): Stage16Cart {
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a34, flatShading: true, roughness: 0.85 });
  const candy = new THREE.MeshStandardMaterial({
    color: 0xf2c14e, flatShading: true, roughness: 0.3,
    emissive: 0xb87a1a, emissiveIntensity: 0.18,
  });
  const bed = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 2.6), wood);
  bed.position.y = 0.55;
  bed.castShadow = true;
  group.add(bed);
  for (const sx of [-0.8, 0.8]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 2.6), candy);
    side.position.set(sx, 0.95, 0);
    side.castShadow = true;
    group.add(side);
  }
  for (const sz of [-1.23, 1.23]) {
    const end = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.62, 0.14), candy);
    end.position.set(0, 0.95, sz);
    end.castShadow = true;
    group.add(end);
  }
  // 荷物: 水飴の壺ときな粉の袋(後ろ寄りに置き、乗る場所を空ける)
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.62, 10),
    new THREE.MeshStandardMaterial({ color: 0xd96a4a, flatShading: true, roughness: 0.5 }));
  pot.position.set(-0.38, 0.97, -0.85);
  pot.castShadow = true;
  group.add(pot);
  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.4, 9, 7),
    new THREE.MeshStandardMaterial({ color: 0xe8d8a8, flatShading: true, roughness: 0.95 }));
  sack.scale.y = 0.8;
  sack.position.set(0.4, 0.92, -0.85);
  sack.castShadow = true;
  group.add(sack);
  // 飴の糸のなびき(速度で揺れる)
  const threads = new THREE.Group();
  const threadMat = new THREE.MeshStandardMaterial({
    color: 0xfff3e0, flatShading: true, roughness: 0.35,
    emissive: 0xffd9a8, emissiveIntensity: 0.25,
  });
  for (let i = 0; i < 5; i++) {
    const strand = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.015, 1.1, 5), threadMat);
    strand.position.set(-0.6 + i * 0.3, 0.35, -0.55);
    strand.rotation.x = 0.9;
    threads.add(strand);
  }
  threads.position.set(0, 1.25, -1.25);
  group.add(threads);
  const wheels: any[] = [];
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x4a3428, flatShading: true, roughness: 0.7 });
  for (const sx of [-0.72, 0.72]) {
    for (const sz of [-0.95, 0.95]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.16, 12), wheelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(sx, 0.34, sz);
      wheel.castShadow = true;
      group.add(wheel);
      wheels.push(wheel);
    }
  }
  return { mesh: group, wheels, threads, nodeId: null };
}

/** ホーム(板張りの台と看板)。判定は付けない */
function buildStage16Station(label: string): any {
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a34, flatShading: true, roughness: 0.9 });
  const deck = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.24, 3.4), wood);
  deck.position.y = 0.12;
  deck.receiveShadow = true;
  group.add(deck);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.6, 6), wood);
  pole.position.set(0, 1.3, -1.5);
  pole.castShadow = true;
  group.add(pole);
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.62, 0.1),
    new THREE.MeshStandardMaterial({
      color: label === 'gate' ? 0xc23a2e : label.startsWith('branch') ? 0xd9a62e : 0x5a8a4a,
      flatShading: true, roughness: 0.6,
      emissive: label === 'gate' ? 0x7a1a12 : label.startsWith('branch') ? 0x8a6410 : 0x2e4a22,
      emissiveIntensity: 0.5,
    }));
  board.position.set(0, 2.35, -1.5);
  group.add(board);
  return group;
}

/** 分岐の看板。行き先ごとの矢印板(選んだ矢印が光る) */
function buildStage16JunctionSign(
  junction: Stage16Node,
  exits: Array<{ toNode: string; dx: number; dz: number }>,
): void {
  const wood = new THREE.MeshStandardMaterial({ color: 0x6a3a2a, flatShading: true, roughness: 0.9 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 2.8, 6), wood);
  pole.position.set(junction.x + 1.9, 1.4, junction.z + 1.9);
  pole.castShadow = true;
  scene.add(pole);
  stageDecorations.push(pole);
  exits.forEach((exit, i) => {
    const mat = new THREE.MeshStandardMaterial({
      color: exit.toNode === 'gate' ? 0xc23a2e : exit.toNode.startsWith('branch') ? 0xd9a62e : 0x5a8a4a,
      flatShading: true, roughness: 0.55,
      emissive: 0xffe9a8, emissiveIntensity: 0.05,
    });
    const arrow = new THREE.Group();
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 0.1), mat);
    arrow.add(board);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.62, 4), mat);
    tip.rotation.z = -Math.PI / 2;
    tip.position.x = 1.05;
    arrow.add(tip);
    // アイコン: 門=鳥居の柱2本 / 宝箱=金色の箱 / 村=屋根
    const iconMat = new THREE.MeshStandardMaterial({
      color: 0xfff3e0, flatShading: true, roughness: 0.5,
      emissive: 0xffd9a8, emissiveIntensity: 0.3,
    });
    if (exit.toNode === 'gate') {
      for (const sx of [-0.45, 0.45]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.14), iconMat);
        pillar.position.set(sx - 0.1, 0.62, 0);
        arrow.add(pillar);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.14, 0.16), iconMat);
      lintel.position.set(-0.1, 1.0, 0);
      arrow.add(lintel);
    } else if (exit.toNode.startsWith('branch')) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.48, 0.5), iconMat);
      box.position.set(-0.1, 0.58, 0);
      arrow.add(box);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.16, 0.54), iconMat);
      lid.position.set(-0.1, 0.9, 0);
      arrow.add(lid);
    } else {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.5, 4), iconMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.set(-0.1, 0.82, 0);
      arrow.add(roof);
      const house = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.5, 0.6), iconMat);
      house.position.set(-0.1, 0.42, 0);
      arrow.add(house);
    }
    arrow.position.set(junction.x + 1.9, 2.5 - i * 0.85, junction.z + 1.9);
    arrow.rotation.y = Math.atan2(-exit.dz, exit.dx);
    scene.add(arrow);
    stageDecorations.push(arrow);
    stage16SignArrows.push({ mesh: arrow, mat, toNode: exit.toNode, junctionId: junction.id });
  });
}

/** 飴の線路を敷く(2026/12/18 絞る案4で色と形を寄せた)。
 *  日向=飴が柔らかく垂れて艶のある琥珀色(幅広・低く潰れる)、
 *  日陰=固くまっすぐで白っぽい(細く・高さがある)。
 *  速度が変わる理由が線路の見た目で読める。数値(日向6.0/日陰9.5)は不変。
 *  2026/12/14 変更: 角丸めした中心線に沿って敷き、レール・温度帯の帯・
 *  枕木はすべて InstancedMesh で描く(曲線でも描画回数を増やさない)。 */
function buildStage16Rails(edge: Stage16Edge): void {
  const sunnyColor = new THREE.Color(0xe8912d);
  const shadeColor = new THREE.Color(0xf2e8dc);
  const segs: Array<{ x: number; z: number; len: number; angle: number; zone: Stage16Zone }> = [];
  for (let i = 0; i < edge.points.length - 1; i++) {
    const p0 = edge.points[i]!, p1 = edge.points[i + 1]!;
    const len = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    if (len < 0.01) continue;
    segs.push({
      x: (p0.x + p1.x) / 2, z: (p0.z + p1.z) / 2, len,
      angle: Math.atan2(p1.x - p0.x, p1.z - p0.z),
      zone: stage16TrolleyZoneForBand((p0.band + p1.band) / 2),
    });
  }
  if (!segs.length) return;
  const m4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const compose = (x: number, y: number, z: number, angle: number, sx: number, sy: number, sz: number) => {
    euler.set(0, angle, 0);
    quat.setFromEuler(euler);
    m4.compose(new THREE.Vector3(x, y, z), quat, new THREE.Vector3(sx, sy, sz));
    return m4;
  };
  // レール2本(温度帯で色分け)
  const railMat = new THREE.MeshStandardMaterial({
    // 低い roughness で日向の飴の艶を出す。日陰の白っぽさが橙に寄らないよう
    // 発光は弱めにする(点光源は増やさない)。
    color: 0xffffff, flatShading: true, roughness: 0.18,
    emissive: 0x8a5a1a, emissiveIntensity: 0.12,
  });
  const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.14, 1), railMat, segs.length * 2);
  rails.name = 'stage16-candy-rails';
  segs.forEach((seg, i) => {
    const sunny = seg.zone === 'sunny';
    const col = sunny ? sunnyColor : shadeColor;
    // 日向は垂れて幅広く低く、日陰は固く細く高く(形でも温度帯が読める)
    const railScaleX = sunny ? 1.9 : 0.85;
    const railScaleY = sunny ? 0.55 : 1.25;
    const railY = sunny ? 0.07 : 0.15;
    [-0.72, 0.72].forEach((side, k) => {
      rails.setMatrixAt(i * 2 + k, compose(
        seg.x + Math.cos(seg.angle) * side, railY, seg.z - Math.sin(seg.angle) * side,
        seg.angle, railScaleX, railScaleY, seg.len + 0.18));
      rails.setColorAt(i * 2 + k, col);
    });
  });
  if (rails.instanceColor) rails.instanceColor.needsUpdate = true;
  rails.receiveShadow = true;
  scene.add(rails);
  stageDecorations.push(rails);
  // 温度帯の見た目: 日向は光の帯、日陰は影の帯を床に敷く
  for (const zone of ['sunny', 'shade'] as Stage16Zone[]) {
    const zoneSegs = segs.filter(seg => seg.zone === zone);
    if (!zoneSegs.length) continue;
    const patchMat = new THREE.MeshBasicMaterial({
      color: zone === 'shade' ? 0x1a0d08 : 0xffe9a8,
      transparent: true, opacity: zone === 'shade' ? 0.3 : 0.14, depthWrite: false,
    });
    const patches = new THREE.InstancedMesh(new THREE.BoxGeometry(3.4, 0.03, 1), patchMat, zoneSegs.length);
    zoneSegs.forEach((seg, i) => {
      patches.setMatrixAt(i, compose(seg.x, 0.02, seg.z, seg.angle, 1, 1, seg.len + 0.1));
    });
    scene.add(patches);
    stageDecorations.push(patches);
  }
  // 枕木は中心線に沿って一定間隔で
  const tiePositions: Array<{ x: number; z: number; angle: number }> = [];
  for (let d = 0.6; d < edge.length; d += 1.25) {
    const p = stage16PointAt(edge, d);
    tiePositions.push({ x: p.x, z: p.z, angle: Math.atan2(p.dx, p.dz) });
  }
  if (tiePositions.length) {
    const tieMat = new THREE.MeshStandardMaterial({ color: 0x5a3a26, flatShading: true, roughness: 0.95 });
    const ties = new THREE.InstancedMesh(new THREE.BoxGeometry(2.0, 0.09, 0.42), tieMat, tiePositions.length);
    tiePositions.forEach((tie, i) => {
      ties.setMatrixAt(i, compose(tie.x, 0.045, tie.z, tie.angle, 1, 1, 1));
    });
    ties.receiveShadow = true;
    scene.add(ties);
    stageDecorations.push(ties);
  }
}

/** 風の粒子(速度の見え方)。トロッコの周りを流れる */
function buildStage16Wind(): void {
  stage16WindParticles = [];
  const positions: number[] = [];
  for (let i = 0; i < 42; i++) {
    stage16WindParticles.push({
      ox: (Math.random() - 0.5) * 3.4,
      oy: 0.5 + Math.random() * 1.8,
      oz: (Math.random() - 0.5) * 6,
      phase: Math.random(),
    });
    positions.push(0, -10, 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xfff3e0, size: 0.32, transparent: true, opacity: 0,
    depthWrite: false, sizeAttenuation: true,
  });
  stage16WindPoints = new THREE.Points(geo, mat);
  stage16WindPoints.frustumCulled = false;
  scene.add(stage16WindPoints);
  stageDecorations.push(stage16WindPoints);
}

/** 飴の糸の粒子の流れ(隠し壁への吸い込みを見せる) */
function buildStage16ThreadFlow(
  segments: Array<{ ax: number; az: number; bx: number; bz: number; color: number; count: number }>,
): void {
  stage16ThreadParticles = [];
  stage16ThreadPoints = null;
  const positions: number[] = [];
  const colors: number[] = [];
  const col = new THREE.Color();
  for (const seg of segments) {
    col.setHex(seg.color);
    for (let i = 0; i < seg.count; i++) {
      const jitter = () => (Math.random() - 0.5) * 1.4;
      stage16ThreadParticles.push({
        ax: seg.ax + jitter(), az: seg.az + jitter(),
        bx: seg.bx + jitter(), bz: seg.bz + jitter(),
        phase: Math.random(), speed: 0.07 + Math.random() * 0.06,
        y: 0.4 + Math.random() * 1.1,
      });
      positions.push(seg.ax, 0.6, seg.az);
      colors.push(col.r, col.g, col.b);
    }
  }
  if (!stage16ThreadParticles.length) return;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.4, vertexColors: true, transparent: true, opacity: 0.6,
    depthWrite: false, sizeAttenuation: true,
  });
  stage16ThreadPoints = new THREE.Points(geo, mat);
  stage16ThreadPoints.frustumCulled = false;
  scene.add(stage16ThreadPoints);
  stageDecorations.push(stage16ThreadPoints);
}

/**
 * ステージ16のトロッコ一式を配置する。
 * 経路のセルは配置台帳で塞いであるため、敵・わな・飾りとは重ならない。
 */
function stage16SetupTrolley(
  grid: any[][], cols: number, rows: number,
  route: Stage16Route,
  hiddenRoom: any,
  extraWalkPoints: Array<{ x: number; z: number; r: number }> = [],
): void {
  stage16Nodes = [];
  stage16Edges = [];
  stage16Carts = [];
  stage16SignArrows = [];
  stage16Ride = null;
  stage16WalkZones = [];
  (window as any).stage16TrolleyRiding = false;
  const cellConst = typeof window.CELL === 'number' ? window.CELL : 5;
  const bandOf = (p: Stage16RouteCell) => route.goalDist > 0
    ? Math.max(0, route.dist[p.r]![p.c]!) / route.goalDist : 0;
  const makeNode = (
    id: string, kind: 'station' | 'junction',
    cell: Stage16RouteCell, label: string, depth: number,
  ): Stage16Node => {
    const x = cellToWorldX(cell.c), z = cellToWorldZ(cell.r);
    // 降車位置: 壁の無い側へ1.7ずらす(ホームの脇)
    const g = grid[cell.r] && grid[cell.r]![cell.c];
    let ax = x + 1.7, az = z;
    if (g && g.walls) {
      if (!g.walls.E) { ax = x + 1.7; az = z; }
      else if (!g.walls.W) { ax = x - 1.7; az = z; }
      else if (!g.walls.S) { ax = x; az = z + 1.7; }
      else if (!g.walls.N) { ax = x; az = z - 1.7; }
    }
    const node: Stage16Node = { id, kind, r: cell.r, c: cell.c, x, z, label, depth, alightX: ax, alightZ: az };
    stage16Nodes.push(node);
    return node;
  };
  // 本線上のノード(入口・途中停留所・分岐・門前)を位置順に並べる
  interface MainNodeSpec { id: string; kind: 'station' | 'junction'; index: number; label: string }
  const mainSpecs: MainNodeSpec[] = [
    { id: 'entrance', kind: 'station', index: 0, label: '入口ホーム' },
    { id: 'gate', kind: 'station', index: route.gateIndex, label: '門前ホーム' },
  ];
  route.stopIndices.forEach((idx, i) => {
    mainSpecs.push({ id: `stop${i + 1}`, kind: 'station', index: idx, label: `途中停留所${i + 1}` });
  });
  route.branches.forEach((branch, i) => {
    mainSpecs.push({
      id: i === 0 ? 'junction' : `junction${i + 1}`, kind: 'junction',
      index: branch.junctionIndex, label: '分岐',
    });
  });
  mainSpecs.sort((a, b) => a.index - b.index);
  const mainNodes = mainSpecs.map(spec => makeNode(
    spec.id, spec.kind, route.mainPath[spec.index]!, spec.label, spec.index));
  const branchNodes = route.branches.map((branch, i) => makeNode(
    i === 0 ? 'branch' : `branch${i + 1}`, 'station',
    branch.path[branch.path.length - 1]!,
    i === 0 ? '枝の停留所' : `枝の停留所${i + 1}`,
    branch.junctionIndex + branch.path.length - 1));
  const makeEdgeFromPoints = (
    id: string, a: string, b: string, kind: 'main' | 'branch',
    cells: Stage16RouteCell[], points: Stage16SmoothPoint[],
  ): Stage16Edge => {
    const cum = [0];
    for (let i = 1; i < points.length; i++) {
      cum.push(cum[i - 1]! + Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.z - points[i - 1]!.z));
    }
    const edge: Stage16Edge = { id, a, b, kind, cells, points, cum, length: cum[cum.length - 1]! };
    stage16Edges.push(edge);
    return edge;
  };
  // 2026/12/14 修正(カクカク再指摘): 辺ごとに平滑化すると、分岐や
  // 停留所のセルで曲がりが短い区間に集中し、通過の瞬間に進行方向が
  // 跳ねていた(実測で速度ベクトルが1フレームに最大7.5跳ね)。
  // 本線全体を一度に平滑化してからノード位置で辺に分けると、曲がりが
  // ノードの前後に分散する。支線は分岐の手前の本線セルを足して
  // 平滑化し、分岐セルの位置から先だけを使う。
  const smoothCurve = (rawPoints: Stage16SmoothPoint[]) =>
    stage16ResampleSmoothPoints(stage16SmoothPathPoints(rawPoints, 4), 0.25, 8);
  const curveCum = (curve: Stage16SmoothPoint[]) => {
    const cum = [0];
    for (let i = 1; i < curve.length; i++) {
      cum.push(cum[i - 1]! + Math.hypot(curve[i]!.x - curve[i - 1]!.x, curve[i]!.z - curve[i - 1]!.z));
    }
    return cum;
  };
  const projectOnCurve = (
    curve: Stage16SmoothPoint[], cum: number[], pt: { x: number; z: number },
  ): number => {
    let best = 0, bestD = Number.POSITIVE_INFINITY;
    for (let i = 0; i < curve.length - 1; i++) {
      const a = curve[i]!, b = curve[i + 1]!;
      const vx = b.x - a.x, vz = b.z - a.z;
      const len2 = vx * vx + vz * vz || 0.000001;
      const t = Math.max(0, Math.min(1, ((pt.x - a.x) * vx + (pt.z - a.z) * vz) / len2));
      const d = Math.hypot(pt.x - (a.x + vx * t), pt.z - (a.z + vz * t));
      if (d < bestD) { bestD = d; best = cum[i]! + Math.sqrt(len2) * t; }
    }
    return best;
  };
  const sliceCurve = (
    curve: Stage16SmoothPoint[], cum: number[], s0: number, s1: number,
  ): Stage16SmoothPoint[] => {
    const at = (ss: number): Stage16SmoothPoint => {
      const clamped = Math.max(0, Math.min(cum[cum.length - 1]!, ss));
      let i = 0;
      while (i < cum.length - 2 && cum[i + 1]! < clamped) i++;
      const seg = Math.max(0.0001, cum[i + 1]! - cum[i]!);
      const t = (clamped - cum[i]!) / seg;
      return {
        x: curve[i]!.x + (curve[i + 1]!.x - curve[i]!.x) * t,
        z: curve[i]!.z + (curve[i + 1]!.z - curve[i]!.z) * t,
        band: curve[i]!.band + (curve[i + 1]!.band - curve[i]!.band) * t,
      };
    };
    const pts: Stage16SmoothPoint[] = [at(s0)];
    for (let i = 0; i < curve.length; i++) {
      if (cum[i]! > s0 + 0.01 && cum[i]! < s1 - 0.01) pts.push({ ...curve[i]! });
    }
    pts.push(at(s1));
    return pts;
  };
  const rawMain = route.mainPath.map(p => ({
    x: cellToWorldX(p.c), z: cellToWorldZ(p.r), band: bandOf(p),
  }));
  const mainCurve = smoothCurve(rawMain);
  const mainCum = curveCum(mainCurve);
  const nodeArc = mainSpecs.map(spec => projectOnCurve(mainCurve, mainCum, rawMain[spec.index]!));
  for (let i = 0; i < mainSpecs.length - 1; i++) {
    const a = mainSpecs[i]!, b = mainSpecs[i + 1]!;
    makeEdgeFromPoints(`main-${a.id}-${b.id}`, a.id, b.id, 'main',
      route.mainPath.slice(a.index, b.index + 1),
      sliceCurve(mainCurve, mainCum, nodeArc[i]!, nodeArc[i + 1]!));
  }
  route.branches.forEach((branch, i) => {
    const junctionId = i === 0 ? 'junction' : `junction${i + 1}`;
    const branchId = i === 0 ? 'branch' : `branch${i + 1}`;
    const ghost = route.mainPath.slice(Math.max(0, branch.junctionIndex - 2), branch.junctionIndex);
    const raw = [...ghost, ...branch.path].map(p => ({
      x: cellToWorldX(p.c), z: cellToWorldZ(p.r), band: bandOf(p),
    }));
    const curve = smoothCurve(raw);
    const cum = curveCum(curve);
    const startArc = projectOnCurve(curve, cum, raw[ghost.length]!);
    makeEdgeFromPoints(i === 0 ? 'branch' : `branch${i + 1}`, junctionId, branchId, 'branch',
      branch.path, sliceCurve(curve, cum, startArc, cum[cum.length - 1]!));
  });
  for (const edge of stage16Edges) buildStage16Rails(edge);
  // ホームとトロッコ(各ホームに1台)。徒歩範囲はホーム周辺だけ
  for (const node of stage16Nodes) {
    if (node.kind !== 'station') continue;
    stage16WalkZones.push({ x: node.x, z: node.z, r: 8 });
    const station = buildStage16Station(node.id);
    // ホームは降車位置の側に寄せて置く
    station.position.set(
      node.x + Math.sign(node.alightX - node.x) * 1.9, 0,
      node.z + Math.sign(node.alightZ - node.z) * 1.9);
    station.rotation.y = Math.atan2(node.x - station.position.x, node.z - station.position.z);
    scene.add(station);
    stageDecorations.push(station);
    const cart = buildStage16Cart();
    cart.nodeId = node.id;
    // 停車位置は線路の端(平滑化した曲線の上)。セル中心に置くと、
    // 乗車した瞬間に曲線の上へ少し跳ぶ。
    const exit = stage16ExitsFrom(node.id)[0];
    if (exit) {
      const p = stage16PointAt(exit.edge, exit.dir === 1 ? 0 : exit.edge.length);
      cart.mesh.position.set(p.x, 0, p.z);
      cart.mesh.rotation.y = Math.atan2(p.dx * exit.dir, p.dz * exit.dir);
    } else {
      cart.mesh.position.set(node.x, 0, node.z);
    }
    scene.add(cart.mesh);
    stageDecorations.push(cart.mesh);
    stage16Carts.push(cart);
    registerLateStageInteractable({
      x: node.x, z: node.z, radius: 2.6,
      hint: `${node.label}だ。Zで トロッコに乗れるよ（↑奥へ ↓入口へ戻る）`,
      onUse: () => stage16BoardTrolley(node.id),
    });
  }
  // ボスの門・回復・宝箱・隠し入口・敵など、ホームから歩いて届く範囲を足す
  for (const pt of extraWalkPoints) stage16WalkZones.push({ x: pt.x, z: pt.z, r: pt.r });
  if (hiddenRoom) {
    stage16WalkZones.push({ x: hiddenRoom.wallX, z: hiddenRoom.wallZ, r: 7 });
    stage16WalkZones.push({ x: hiddenRoom.roomX, z: hiddenRoom.roomZ, r: 6.5 });
  }
  // 分岐の看板(行き先アイコンと矢印)。分岐ごとに立てる
  for (const node of stage16Nodes) {
    if (node.kind !== 'junction') continue;
    const exits = stage16ExitsFrom(node.id).map(ex => {
      const p = stage16PointAt(ex.edge, ex.dir === 1 ? 0 : ex.edge.length);
      return { toNode: ex.toNode, dx: p.dx * ex.dir, dz: p.dz * ex.dir };
    });
    buildStage16JunctionSign(node, exits);
  }
  buildStage16Wind();
  // 隠し: 支線の線路が壁へ吸い込まれる流れ(手がかり1段階目)
  const segments: Array<{ ax: number; az: number; bx: number; bz: number; color: number; count: number }> = [];
  if (hiddenRoom && !hiddenRoom.broken) {
    const dv = hiddenRoomDirVector(hiddenRoom.dir);
    // 壁へ向かう短い支線の線路(見た目だけ。乗ることはできない)
    const spur = new THREE.Group();
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xf7d9a8, flatShading: true, roughness: 0.25,
      emissive: 0xd9a62e, emissiveIntensity: 0.28,
    });
    for (const side of [-0.72, 0.72]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, cellConst * 0.9), railMat);
      rail.position.set(
        hiddenRoom.wallX - dv.dx * cellConst * 0.45 + dv.dz * side, 0.12,
        hiddenRoom.wallZ - dv.dz * cellConst * 0.45 + dv.dx * side);
      rail.rotation.y = Math.atan2(dv.dx, dv.dz);
      spur.add(rail);
    }
    scene.add(spur);
    stageDecorations.push(spur);
    // 壁際の飴の糸の棚(影が落ちる)
    const rack = buildStage16CandyRackProp();
    rack.position.set(
      hiddenRoom.wallX - dv.dx * 1.1 + dv.dz * 1.8, 0,
      hiddenRoom.wallZ - dv.dz * 1.1 + dv.dx * 1.8);
    rack.rotation.y = Math.atan2(dv.dx, dv.dz);
    scene.add(rack);
    stageDecorations.push(rack);
    segments.push({
      ax: hiddenRoom.wallX - dv.dx * cellConst * 0.85, az: hiddenRoom.wallZ - dv.dz * cellConst * 0.85,
      bx: hiddenRoom.wallX, bz: hiddenRoom.wallZ,
      color: 0xffffff, count: 12,
    });
  }
  buildStage16ThreadFlow(segments);
}

function stage16NodeById(id: string): Stage16Node | null {
  return stage16Nodes.find(n => n.id === id) || null;
}

function stage16Toast(text: string): void {
  if (typeof window.showToast === 'function') window.showToast(text);
}

// 2026/12/18 追加(絞る案4): 操作トーストは種類ごとに初回だけ。
// 場面を出入りしても繰り返さず、ページを開き直すとまた初回になる。
// セーブ形式は変えない(メモリ上の既読だけ)。到着・出発先・進路選択など
// 状態の知らせは毎回出し、操作の説明部分だけを初回に絞る。
const stage16ToastShownKeys = new Set<string>();
function stage16ToastOnce(key: string, text: string): void {
  if (stage16ToastShownKeys.has(key)) return;
  stage16ToastShownKeys.add(key);
  stage16Toast(text);
}
/** 操作説明の付け足し。初回だけ返し、2回目以降は空文字 */
function stage16GuideSuffix(key: string, suffix: string): string {
  if (stage16ToastShownKeys.has(key)) return '';
  stage16ToastShownKeys.add(key);
  return suffix;
}

/** トロッコに乗る。ホームに台が無ければ、余っている台を戻す */
function stage16BoardTrolley(nodeId: string): void {
  if (stage16Ride) return;
  if (typeof currentStageNo !== 'undefined' && currentStageNo !== 16) return;
  if (typeof currentMapMode !== 'undefined' && currentMapMode !== 'stage') return;
  // 停留所の飴の糸の山・宝箱を調べようとしている場合は乗車しない
  // (Z操作の競合で、宝箱を開けるつもりが乗車になるのを防ぐ)
  const playerRef0 = (window as any).player;
  if (playerRef0) {
    const px = playerRef0.position.x, pz = playerRef0.position.z;
    if (typeof stageSecrets !== 'undefined' && Array.isArray(stageSecrets)
      && stageSecrets.some((s: any) => s && !s.resolved && s.id === 'stage16-candy-mound'
        && Math.hypot(px - s.x, pz - s.z) < 2.2)) return;
    if (typeof chests !== 'undefined' && Array.isArray(chests)
      && chests.some((ch: any) => ch && !ch.opened && ch.mesh && ch.mesh.position
        && typeof ch.id === 'string' && ch.id.startsWith('stage16-secret-')
        && Math.hypot(px - ch.mesh.position.x, pz - ch.mesh.position.z) < 1.8)) return;
  }
  let cart = stage16Carts.find(c => c.nodeId === nodeId);
  if (!cart) {
    // 徒歩で戻ってきたホームに台が無い場合: 他のホームの余り台を戻す
    cart = stage16Carts.find(c => c.nodeId !== null);
    if (!cart) return;
    const node = stage16NodeById(nodeId);
    if (!node) return;
    cart.nodeId = nodeId;
    cart.mesh.position.set(node.x, 0, node.z);
    stage16Toast('トロッコがホームに戻った');
  }
  const exits = stage16ExitsFrom(nodeId);
  if (!exits.length) return;
  const exit = exits[0]!;
  const startPoint = stage16PointAt(exit.edge, exit.dir === 1 ? 0 : exit.edge.length);
  stage16Ride = {
    cart,
    edge: exit.edge,
    dir: exit.dir,
    s: exit.dir === 1 ? 0 : exit.edge.length,
    speed: 0,
    state: 'stopped',
    atNode: nodeId,
    midStop: false,
    brakeHold: 0,
    heading: Math.atan2(startPoint.dx * exit.dir, startPoint.dz * exit.dir),
    lean: 0,
    distAcc: 0,
    choice: null,
    junctionWarned: false,
    zone: null,
    jointAcc: 0,
    prevKeys: { ...(((window as any).keys || {}) as Record<string, boolean>) },
    prevEdge: null,
    prevDir: exit.dir,
    turnFromX: startPoint.x,
    turnFromZ: startPoint.z,
    turnDirX: startPoint.dx * exit.dir,
    turnDirZ: startPoint.dz * exit.dir,
  };
  cart.nodeId = null;
  (window as any).stage16TrolleyRiding = true;
  const node = stage16NodeById(nodeId);
  stage16Toast(`${node ? node.label : 'ホーム'}に停車中${stage16GuideSuffix('board', '。↑奥・↓入口・Z降車（走行中 ↑加速・↓ブレーキ）')}`);
  stage16SyncRidePosition(0);
}

/** トロッコから降りる(停車中のみ) */
function stage16AlightTrolley(): void {
  if (!stage16Ride || stage16Ride.state !== 'stopped') return;
  if (stage16Ride.midStop) {
    stage16ToastOnce('midstop-alight', '線路の途中。↑で進む、↓で戻る');
    return;
  }
  const node = stage16NodeById(stage16Ride.atNode);
  stage16Ride.cart.nodeId = stage16Ride.atNode;
  stage16Ride = null;
  (window as any).stage16TrolleyRiding = false;
  const playerRef = (window as any).player;
  if (playerRef && node) {
    playerRef.position.set(node.alightX, 0, node.alightZ);
  }
  if (typeof fieldPartyModels !== 'undefined' && Array.isArray(fieldPartyModels) && node) {
    fieldPartyModels.forEach((m: any, i: number) => {
      if (m && m.position) m.position.set(node.alightX + (i - 1) * 0.7, 0, node.alightZ + 1.1 + i * 0.4);
    });
  }
  stage16Toast('トロッコから降りた');
}

/** 停車中の発車。forward=奥へ(門・枝の先)、back=入口へ戻る。
 *  途中停車では ↑=同じ向きへ再発車、↓=逆向きへ戻る。 */
function stage16DepartTrolley(forward: boolean): void {
  if (!stage16Ride || stage16Ride.state !== 'stopped') return;
  const ride = stage16Ride;
  if (ride.midStop) {
    if (!forward) ride.dir = (ride.dir * -1) as 1 | -1;
    ride.midStop = false;
    ride.brakeHold = 0;
    ride.state = 'moving';
    ride.choice = null;
    ride.junctionWarned = false;
    ride.zone = null;
    ride.prevEdge = null;
    const destId = ride.dir === 1 ? ride.edge.b : ride.edge.a;
    const dest = stage16NodeById(destId);
    stage16Toast(`再出発。${dest ? dest.label : ''}へ${stage16GuideSuffix('restart', '（↑加速・↓ブレーキ）')}`);
    return;
  }
  const atNode = ride.atNode;
  const here = stage16NodeById(atNode);
  const exits = stage16ExitsFrom(atNode);
  // 奥へ = いまより深いノードへ / 戻る = いまより浅いノードへ。
  // 枝の停留所からは分岐へ戻るのが「戻る」、分岐の先へは行けない。
  const withDepth = exits.map(ex => ({
    ex, depth: stage16NodeById(ex.toNode)?.depth ?? 0,
  }));
  const hereDepth = here ? here.depth : 0;
  const picked = forward
    ? withDepth.filter(w => w.depth > hereDepth).sort((a, b) => b.depth - a.depth)[0]
    : withDepth.filter(w => w.depth < hereDepth).sort((a, b) => a.depth - b.depth)[0];
  if (!picked) {
    stage16ToastOnce(forward ? 'terminus' : 'entrance-end', forward ? '終点。↓で戻る' : '入口。↑で進む');
    return;
  }
  const exit = picked.ex;
  ride.edge = exit.edge;
  ride.dir = exit.dir;
  ride.s = exit.dir === 1 ? 0 : exit.edge.length;
  ride.state = 'moving';
  ride.choice = null;
  ride.junctionWarned = false;
  ride.zone = null;
  ride.prevEdge = null;
  const dest = stage16NodeById(exit.toNode);
  stage16Toast(`出発。${dest ? dest.label : ''}へ${stage16GuideSuffix('depart', '（↑加速・↓ブレーキ・分岐は←→）')}`);
}

/** 乗車中の見た目を線路上の位置へ合わせる。
 *  向きは接線へなめらかに寄せ、カーブでは少し傾け、走行距離に
 *  合わせて小さく上下する(角での向きの急変・固定高さのかくかく対策)。 */
function stage16SyncRidePosition(dt: number): void {
  if (!stage16Ride) return;
  const ride = stage16Ride;
  const p = stage16PointAt(ride.edge, ride.s);
  const headingX = p.dx * ride.dir, headingZ = p.dz * ride.dir;
  let targetAngle = Math.atan2(headingX, headingZ);
  // 2026/12/14 追加(カクカク再指摘): 分岐を過ぎた直後は、入ってきた
  // 向きへ進んだ位置と新しい線路上の位置を混ぜて曲がりを丸める。
  // そのままでは分岐で進行方向が瞬時に変わり、実測で速度ベクトルが
  // 1フレームに最大7.5跳ねていた。混ぜ終われば線路上の位置に戻る。
  // 向きの目標も同じ混ぜ具合で移す(分岐で向きが跳ねないように)。
  let dispX = p.x, dispZ = p.z;
  if (ride.prevEdge) {
    const traveled = ride.dir === 1 ? ride.s : ride.edge.length - ride.s;
    const blend = stage16TurnBlendFactor(traveled);
    if (blend < 1) {
      const extX = ride.turnFromX + ride.turnDirX * traveled;
      const extZ = ride.turnFromZ + ride.turnDirZ * traveled;
      dispX = extX + (p.x - extX) * blend;
      dispZ = extZ + (p.z - extZ) * blend;
      const fromAngle = Math.atan2(ride.turnDirX, ride.turnDirZ);
      let diff = targetAngle - fromAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      targetAngle = fromAngle + diff * blend;
    }
  }
  const prevHeading = ride.heading;
  ride.heading = dt > 0
    ? stage16SmoothAngle(ride.heading, targetAngle, dt, 5)
    : targetAngle;
  const angle = ride.heading;
  // カーブの傾き: 向きの変わり具合×速度で決め、なめらかに寄せる
  let headingDelta = ride.heading - prevHeading;
  while (headingDelta > Math.PI) headingDelta -= Math.PI * 2;
  while (headingDelta < -Math.PI) headingDelta += Math.PI * 2;
  const turnRate = dt > 0 ? headingDelta / dt : 0;
  const leanTarget = Math.max(-0.16, Math.min(0.16, -turnRate * ride.speed * 0.012));
  ride.lean += (leanTarget - ride.lean) * (dt > 0 ? 1 - Math.exp(-6 * dt) : 1);
  const bob = Math.sin(ride.distAcc * 2.1) * 0.035 * Math.min(1, ride.speed / 6);
  ride.cart.mesh.position.set(dispX, bob, dispZ);
  ride.cart.mesh.rotation.y = angle;
  ride.cart.mesh.rotation.z = ride.lean;
  const wheelSpin = ride.speed * dt / 0.34;
  for (const wheel of ride.cart.wheels) wheel.rotation.x += wheelSpin;
  if (ride.cart.threads) {
    ride.cart.threads.rotation.x = Math.min(0.7, ride.speed * 0.06)
      + Math.sin(stage16ParticleTime * 3.2) * 0.04 * Math.min(1, ride.speed / 6);
  }
  const playerRef = (window as any).player;
  if (playerRef) {
    playerRef.position.set(dispX, 0.66 + bob, dispZ);
    playerRef.rotation.y = angle;
  }
  if (typeof fieldPartyModels !== 'undefined' && Array.isArray(fieldPartyModels)) {
    fieldPartyModels.forEach((m: any, i: number) => {
      if (!m || !m.position) return;
      const behindDist = 0.95 + i * 0.75;
      const traveled = ride.dir === 1 ? ride.s : ride.edge.length - ride.s;
      let behind: { x: number; z: number; dx: number; dz: number };
      let behindDir = ride.dir;
      if (ride.prevEdge && traveled < behindDist) {
        // 分岐を過ぎた直後: 仲間はまだ前の辺の上を追う。
        // 以前は新しい辺の始点に全員が固まってから広がっていた。
        const backOnPrev = behindDist - traveled;
        const prevS = ride.prevDir === 1
          ? ride.prevEdge.length - backOnPrev : backOnPrev;
        behind = stage16PointAt(ride.prevEdge, prevS);
        behindDir = ride.prevDir;
      } else {
        behind = stage16PointAt(ride.edge, ride.s - ride.dir * behindDist);
      }
      // 仲間は自分の位置の接線を向く(カーブで全員が同じ向きにならない)
      const behindAngle = Math.atan2(behind.dx * behindDir, behind.dz * behindDir);
      const behindBob = Math.sin((ride.distAcc - 0.95 - i * 0.75) * 2.1) * 0.035
        * Math.min(1, ride.speed / 6);
      m.position.set(behind.x, 0.66 + behindBob, behind.z);
      m.rotation.y = dt > 0 && typeof m.userData?.stage16Heading === 'number'
        ? stage16SmoothAngle(m.userData.stage16Heading, behindAngle, dt, 5)
        : behindAngle;
      if (m.userData) m.userData.stage16Heading = m.rotation.y;
    });
  }
  // 風の粒子: 速度に応じて後ろへ流れる
  if (stage16WindPoints) {
    const pos = stage16WindPoints.geometry.attributes.position;
    const flow = Math.min(1, ride.speed / 9.5);
    stage16WindPoints.material.opacity = flow * 0.55;
    // 風の向きは線路の接線ではなく、なめらかに寄せた表示上の向きに
    // 合わせる(分岐や角で粒子の流れが跳ねないように)
    const windX = Math.sin(angle), windZ = Math.cos(angle);
    for (let i = 0; i < stage16WindParticles.length; i++) {
      const w = stage16WindParticles[i]!;
      if (typeof (w as any)._windPhase !== 'number') (w as any)._windPhase = w.phase;
      (w as any)._windPhase = ((w as any)._windPhase + Math.max(0, dt) * (0.4 + flow * 1.6)) % 1; // 速度変更で跳ばない
      const t = (w as any)._windPhase;
      const along = 3 - t * 7;
      const sideX = Math.cos(angle), sideZ = -Math.sin(angle);
      pos.setXYZ(i,
        dispX + windX * along + sideX * w.ox,
        // 2026/12/16 修正(モーション点検ループ19): 風粒子だけ周期の端で
        // 沈み込みが無く、巻き戻しで前後へ二値で跳んでいた。他の粒子と
        // 同じく端で床下へ沈める(流れの速さ・個数・濃さは不変)。
        w.oy - (1 - particleEdgeFade(t)) * 2.4,
        dispZ + windZ * along + sideZ * w.ox);
    }
    pos.needsUpdate = true;
  }
}

/** 分岐へ近づいたときの進路候補と、←→の割り当て */
function stage16JunctionOptions(junctionId?: string): Array<{ edge: Stage16Edge; dir: 1 | -1; toNode: string; dx: number; dz: number }> {
  if (!stage16Ride) return [];
  const destId = junctionId
    || (stage16Ride.dir === 1 ? stage16Ride.edge.b : stage16Ride.edge.a);
  return stage16ExitsFrom(destId, stage16Ride.edge.id).map(ex => {
    const p = stage16PointAt(ex.edge, ex.dir === 1 ? 0 : ex.edge.length);
    return { ...ex, dx: p.dx * ex.dir, dz: p.dz * ex.dir };
  });
}

function stage16UpdateSignGlow(dt: number = 0): void {
  const chosen = stage16Ride ? stage16Ride.choice : null;
  const destId = stage16Ride
    ? (stage16Ride.dir === 1 ? stage16Ride.edge.b : stage16Ride.edge.a) : null;
  // 2026/12/16 修正(モーション点検ループ14): 進路選択の発光が二値で跳んで
  // いた。選択の判定は即時のまま、発光だけ約0.3秒で寄せる。
  const step = 1 - Math.exp(-10 * Math.max(0, dt));
  for (const arrow of stage16SignArrows) {
    const target = chosen && arrow.junctionId === destId && arrow.toNode === chosen
      ? 0.95 : 0.12;
    arrow.mat.emissiveIntensity += (target - arrow.mat.emissiveIntensity) * step;
    if (Math.abs(target - arrow.mat.emissiveIntensity) < 0.01) {
      arrow.mat.emissiveIntensity = target;
    }
  }
}

/** トロッコの更新(main.ts のフィールド分岐から毎フレーム)。
 *  1フレームを最大1/60秒刻みに分けて進める(低FPSでも角・速度の
 *  変化が階段状にならないように)。 */
function updateStage16Trolley(dt: number): void {
  if (typeof currentStageNo !== 'undefined' && currentStageNo !== 16) {
    if (stage16Ride) { stage16Ride = null; (window as any).stage16TrolleyRiding = false; }
    return;
  }
  if (typeof currentMapMode !== 'undefined' && currentMapMode !== 'stage') {
    if (stage16Ride) { stage16Ride = null; (window as any).stage16TrolleyRiding = false; }
    return;
  }
  // 2026/12/25 修正(周BN): 村も currentMapMode='stage' のため、迷宮を
  // 出て村へ入り直すと旧線路の乗車・粒子が村でも進んでいた。
  // トロッコは迷宮内だけに効かせる(徒歩範囲の村除外と同系統)。
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) {
    if (stage16Ride) { stage16Ride = null; (window as any).stage16TrolleyRiding = false; }
    return;
  }
  // 会話・メニュー・戦闘で止まっていた間のキー操作を、復帰フレームで
  // 発車・降車・進路選択の押下として拾わない(長押しの加減速は従来どおり)
  {
    const nowMs = performance.now();
    if (stage16Ride && stage16TrolleyLastUpdateMs > 0
      && nowMs - stage16TrolleyLastUpdateMs > FIELD_INTERACT_RESUME_GAP_MS) {
      stage16Ride.prevKeys = { ...(((window as any).keys || {}) as Record<string, boolean>) };
    }
    stage16TrolleyLastUpdateMs = nowMs;
  }
  const steps = Math.max(1, Math.min(6, Math.ceil(dt / (1 / 60))));
  const subDt = dt / steps;
  for (let i = 0; i < steps; i++) stage16UpdateTrolleyStep(subDt);
}

function stage16UpdateTrolleyStep(dt: number): void {
  stage16ParticleTime += dt;
  // 飴の糸の粒子の流れ(隠し壁への吸い込み)
  if (stage16ThreadPoints && stage16ThreadParticles.length) {
    const pos = stage16ThreadPoints.geometry.attributes.position;
    for (let i = 0; i < stage16ThreadParticles.length; i++) {
      const p = stage16ThreadParticles[i]!;
      const t = (stage16ParticleTime * p.speed + p.phase) % 1;
      pos.setXYZ(i,
        p.ax + (p.bx - p.ax) * t,
        p.y + Math.sin(stage16ParticleTime * 1.8 + p.phase * 6.28) * 0.08 - (1 - particleEdgeFade(t)) * 1.4,
        p.az + (p.bz - p.az) * t);
    }
    pos.needsUpdate = true;
  }
  if (!stage16Ride) {
    if (stage16WindPoints) stage16WindPoints.material.opacity = 0;
    stage16UpdateSignGlow(dt);
    return;
  }
  const ride = stage16Ride;
  const keys = ((window as any).keys || {}) as Record<string, boolean>;
  const pressed = (names: string[]) => names.some(n => keys[n] && !ride.prevKeys[n]);
  const held = (names: string[]) => names.some(n => keys[n]);
  if (ride.state === 'stopped') {
    if (pressed(['z', 'enter', ' '])) stage16AlightTrolley();
    else if (pressed(['w', 'arrowup'])) stage16DepartTrolley(true);
    else if (pressed(['s', 'arrowdown'])) stage16DepartTrolley(false);
    ride.prevKeys = { ...keys };
    stage16UpdateSignGlow(dt);
    if (stage16Ride) stage16SyncRidePosition(dt);
    return;
  }
  // 走行中: 分岐の進路選択(←→)。画面の左右に近い行き先を選ぶ
  const destNode = ride.dir === 1 ? ride.edge.b : ride.edge.a;
  const destInfo = stage16NodeById(destNode);
  const remain = ride.dir === 1 ? ride.edge.length - ride.s : ride.s;
  if (destInfo && destInfo.kind === 'junction') {
    const options = stage16JunctionOptions(destNode);
    if (!ride.choice) {
      ride.choice = stage16DefaultJunctionChoice(
        options.map(o => ({
          toNode: o.toNode, kind: o.edge.kind,
          depth: stage16NodeById(o.toNode)?.depth ?? 0,
        })),
        { kind: ride.edge.kind, forward: ride.dir === 1 });
      stage16UpdateSignGlow();
    }
    if (remain < 14 && !ride.junctionWarned) {
      ride.junctionWarned = true;
      const labels = options.map(o => stage16NodeIconLabel(o.toNode)).join(' / ');
      stage16ToastOnce('junction', `分岐。←→で進路を選ぶ（${labels}）`);
    }
    if (pressed(['a', 'arrowleft']) || pressed(['d', 'arrowright'])) {
      const wantLeft = pressed(['a', 'arrowleft']);
      const sorted = [...options].sort((x, y) => x.dx - y.dx || x.dz - y.dz);
      const pick = wantLeft ? sorted[0] : sorted[sorted.length - 1];
      if (pick && pick.toNode !== ride.choice) {
        ride.choice = pick.toNode;
        stage16UpdateSignGlow();
        stage16Toast(`進路は「${stage16NodeIconLabel(pick.toNode)}」へ`);
        if (typeof SFX !== 'undefined' && typeof SFX.select === 'function') SFX.select();
      }
    }
  }
  // 速度: 温度帯とブレーキ・加速。目標へなめらかに寄せる
  const here = stage16PointAt(ride.edge, ride.s);
  const zone = stage16TrolleyZoneForBand(here.band);
  if (ride.zone && ride.zone !== zone && ride.speed > 1) {
    stage16ToastOnce(`zone-${zone}`, stage16ZoneToastText(zone));
  }
  ride.zone = zone;
  const braking = held(['s', 'arrowdown', 'shift', 'b']);
  const throttle = held(['w', 'arrowup']);
  let target = stage16TrolleyTargetSpeed(zone, braking);
  // カーブの手前では少し落とす(上限は変えず、曲がりでの急な向き変化を
  // 和らげる)。2026/12/14 修正: 段階切り替えをやめ、曲がり角度に対して
  // 連続に下げる(目標速度の跳ねで速度が波打つのを防ぐ)。
  const ahead = stage16PointAt(ride.edge, ride.s + ride.dir * 3.2);
  const curveDot = here.dx * ahead.dx + here.dz * ahead.dz;
  target = Math.min(target, stage16CurveSpeedLimit(curveDot));
  // 分岐を曲がる場合は、分岐に近づくにつれてなめらかに落とす。
  // 以前は分岐の手前で減速せず、曲がる瞬間に進行方向だけが跳ねていた。
  if (destInfo && destInfo.kind === 'junction' && ride.choice) {
    const chosen = stage16JunctionOptions(destNode).find(o => o.toNode === ride.choice);
    if (chosen) {
      const inX = here.dx * ride.dir, inZ = here.dz * ride.dir;
      const dot = Math.max(-1, Math.min(1, inX * chosen.dx + inZ * chosen.dz));
      target = Math.min(target, stage16JunctionSpeedLimit(Math.acos(dot), remain));
    }
  }
  // ホームへ近づいたら、残り距離に合わせてなめらかに落として停まる。
  // 2026/12/14 修正: 下限0.9のまま到着で速度0に切り替わると最後に
  // ガクッと止まるため、下限を下げて到着直前まで落とし切る。
  const approachingStation = destInfo && destInfo.kind === 'station';
  if (approachingStation) {
    target = Math.min(target, Math.max(0.45, remain * 0.65));
  }
  // ブレーキ長押しで途中停車できる(たくさん操作できるように)。
  // 2026/12/14 修正: 以前は速度3前後からその場で0に切り替わっていた。
  // 長押しが続いたら目標を0にして、なめらかに停まり切ってから停車扱い。
  if (braking && ride.speed <= 3.4 && !approachingStation) {
    ride.brakeHold += dt;
    if (ride.brakeHold >= 0.2) target = 0;
  } else {
    ride.brakeHold = 0;
  }
  ride.speed = stage16SmoothSpeed(ride.speed, target, dt, { braking, throttle });
  if (braking && ride.brakeHold >= 0.2 && ride.speed <= 0.25 && !approachingStation) {
    ride.state = 'stopped';
    ride.midStop = true;
    ride.atNode = destNode;
    ride.speed = 0;
    ride.brakeHold = 0;
    ride.prevKeys = { ...keys };
    stage16ToastOnce('midstop', '線路の途中で停車。↑で進む、↓で戻る');
    stage16SyncRidePosition(dt);
    return;
  }
  const step = ride.speed * dt;
  ride.s += ride.dir * step;
  ride.distAcc += step;
  // 線路の継ぎ目音(速度に連動)
  ride.jointAcc += step;
  if (ride.jointAcc >= 2.5) {
    ride.jointAcc = 0;
    if (typeof SFX !== 'undefined' && typeof SFX.captureTick === 'function') SFX.captureTick();
  }
  // ノード到着
  if (ride.s <= 0 || ride.s >= ride.edge.length) {
    const arrivedNode = ride.s <= 0 ? ride.edge.a : ride.edge.b;
    ride.s = Math.max(0, Math.min(ride.edge.length, ride.s));
    const arrivedInfo = stage16NodeById(arrivedNode);
    if (arrivedInfo && arrivedInfo.kind === 'junction') {
      const options = stage16JunctionOptions(arrivedNode);
      const next = options.find(o => o.toNode === ride.choice) || options[0];
      if (next) {
        // 入ってきた辺と向きを覚える(表示の丸め・仲間の追従用)。
        // 向きは前後の点から取る接線ではなく、端の区間の実際の向きを
        // 使う(接線だと分岐手前の曲がりを含んで、混ぜ始めに跳ねる)。
        const inPoint = stage16PointAt(ride.edge, ride.s);
        const pts = ride.edge.points;
        const endA = ride.dir === 1 ? pts[pts.length - 2]! : pts[1]!;
        const endB = ride.dir === 1 ? pts[pts.length - 1]! : pts[0]!;
        const segLen = Math.hypot(endB.x - endA.x, endB.z - endA.z) || 1;
        ride.prevEdge = ride.edge;
        ride.prevDir = ride.dir;
        ride.turnFromX = inPoint.x;
        ride.turnFromZ = inPoint.z;
        ride.turnDirX = (endB.x - endA.x) / segLen;
        ride.turnDirZ = (endB.z - endA.z) / segLen;
        ride.edge = next.edge;
        ride.dir = next.dir;
        ride.s = next.dir === 1 ? 0 : next.edge.length;
        ride.choice = null;
        ride.junctionWarned = false;
        stage16UpdateSignGlow();
        const dest = stage16NodeById(next.toNode);
        stage16Toast(`分岐を通過。${dest ? dest.label : ''}へ`);
      }
    } else {
      ride.state = 'stopped';
      ride.atNode = arrivedNode;
      ride.midStop = false;
      ride.speed = 0;
      ride.prevEdge = null;
      const node = stage16NodeById(arrivedNode);
      stage16Toast(`${node ? node.label : 'ホーム'}に到着${stage16GuideSuffix('arrival', '。↑奥・↓入口・Z降車')}`);
      if (typeof SFX !== 'undefined' && typeof SFX.select === 'function') SFX.select();
    }
  }
  ride.prevKeys = { ...keys };
  stage16UpdateSignGlow(dt);
  stage16SyncRidePosition(dt);
}
if (typeof window !== 'undefined') (window as any).updateStage16Trolley = updateStage16Trolley;
// 2026/12/14 追加(移動はトロッコだけ): 徒歩で立てる範囲の判定(main.ts の移動が参照)。
// ステージ16の迷宮内・非乗車中だけ効き、ホーム周辺の外へは歩いて出られない。
if (typeof window !== 'undefined') {
  (window as any).isStage16WalkAllowed = (x: number, z: number, fromX?: number, fromZ?: number) => {
    if (typeof currentStageNo !== 'undefined' && currentStageNo !== 16) return true;
    if (typeof currentMapMode !== 'undefined' && currentMapMode !== 'stage') return true;
    if ((window as any).stage16TrolleyRiding) return true;
    if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return true;
    const allowed = stage16WalkAllowed(stage16WalkZones, x, z, fromX, fromZ);
    if (!allowed && performance.now() - stage16WalkHintAt > 4000) {
      stage16WalkHintAt = performance.now();
      stage16ToastOnce('walk-hint', 'ここから先はトロッコ。ホームでZを押して乗る');
    }
    return allowed;
  };
}
// 実ブラウザ確認用(表示・数値には影響しない)
if (typeof window !== 'undefined') {
  (window as any).getStage16Debug = () => ({
    nodes: stage16Nodes.map(n => ({ id: n.id, kind: n.kind, r: n.r, c: n.c, x: n.x, z: n.z, label: n.label })),
    edges: stage16Edges.map(e => ({ id: e.id, a: e.a, b: e.b, kind: e.kind, length: e.length, cells: e.cells.length, points: e.points.length })),
    carts: stage16Carts.map(c => ({ nodeId: c.nodeId, x: c.mesh.position.x, z: c.mesh.position.z })),
    walkZones: stage16WalkZones.map(zn => ({ x: zn.x, z: zn.z, r: zn.r })),
    ride: stage16Ride ? {
      state: stage16Ride.state, atNode: stage16Ride.atNode, midStop: stage16Ride.midStop,
      edgeId: stage16Ride.edge.id, dir: stage16Ride.dir,
      s: stage16Ride.s, speed: stage16Ride.speed, choice: stage16Ride.choice,
      zone: stage16Ride.zone, heading: stage16Ride.heading,
    } : null,
    chestCell: stage16ChestCell,
    junctionOptions: (() => {
      if (!stage16Ride) return [];
      const destId = stage16Ride.dir === 1 ? stage16Ride.edge.b : stage16Ride.edge.a;
      const dest = stage16NodeById(destId);
      return dest && dest.kind === 'junction'
        ? stage16JunctionOptions(destId).map(o => ({ toNode: o.toNode, dx: o.dx, dz: o.dz }))
        : [];
    })(),
    threadParticles: stage16ThreadParticles.length,
    toastShownKeys: [...stage16ToastShownKeys],
    chestIds: (typeof chests !== 'undefined' && Array.isArray(chests))
      ? chests.map((ch: any) => ch && ch.id) : [],
  });
  (window as any).stage16BoardTrolley = stage16BoardTrolley;
  (window as any).stage16WalkReachableCells = stage16WalkReachableCells;
}

/* ---------------------------------------------------------
   イベント102/103 Kenney景観
   既存の迷路セル・壁コリジョン・敵配置は変更せず、床と外周の装飾だけを
   イベント専用GLBで重ねる。読み込みに失敗しても従来の床へ戻れる構成にする。
--------------------------------------------------------- */
// 2026/12/18 修正(GLB読み込み失敗点検): 生成時の例外でファイル全体を落とさない。
// 作れなければ装飾なし(従来の床・壁)で続ける。
const eventKenneyLoader: any = (() => {
  try {
    return (typeof THREE !== 'undefined' && (THREE as any).GLTFLoader)
      ? new (THREE as any).GLTFLoader()
      : null;
  } catch (_e) { return null; }
})();
const eventKenneyCache: Record<string, Promise<any | null>> = {};

/**
 * 2026/11/25 修正: サイズの決め方を選べるようにした(以前は「高さ」だけ)。
 *   'height' … 高さを target にそろえる(床・壁など、高さが意味を持つもの)
 *   'max'    … 一番長い辺を target にそろえる(パン・パイのような薄いものが巨大化しない)
 *   'native' … 元のサイズのまま(target は無視)。ほかのモデルとの大きさの比を保ちたいとき
 * いずれも縦横同じ倍率(一様スケール)。
 */
type EventKenneyFit = 'height' | 'max' | 'native';

interface LateStageDriftZone {
  x: number;
  z: number;
  dx?: number;
  dz?: number;
  /** 2026/12/04 追加(海賊ステージ作り替え): 101の安全地帯の半径(この内側は大波で流されない) */
  r?: number;
  /** 2026/12/04 追加(102棚卸しベルト): ベルトレーンの半長(流れ方向)と半幅(流れと直角方向)。
      halfLen があるゾーンは「円」ではなく「帯」として判定する */
  halfLen?: number;
  halfWid?: number;
}

let lateStageMechanicNo = 0;
let lateStageMechanicElapsedMs = 0;
let lateStageDriftZones: LateStageDriftZone[] = [];
let lateStageMechanicMarkers: any[] = [];
let lateStageMechanicMaterials: any[] = [];
let lateStageMechanicWasWarning = false;
let lateStageMechanicWasActive = false;
let lateStageMechanicWasInside = false;

/** 2026/12/04 追加(海賊ステージ作り替え): 難破船101の甲板の北端(z)。これより南が甲板で、大波に流される範囲 */
const SHIP101_DECK_Z = 12.5;

function calculateLateStageEventDrift(
  stageNo: number,
  x: number,
  z: number,
  elapsedMs: number,
  zones: LateStageDriftZone[],
): { dx: number; dz: number } {
  if (stageNo === 101) {
    // 2026/12/04 変更(海賊ステージ作り替え): 大波は「甲板だけ・入口(南)へ押し流す」に作り替えた。
    // ・甲板(z >= 12.5 = SHIP101_DECK_Z)以外(船室・宝物庫)では流されない。
    // ・安全地帯(マストや台の陰。zones が中心と半径 r を持つ)の内側では流されない。
    // ・流れは常に南(入口方向)。歩き(4.8)より弱いが、まともに受けると甲板の奥へは進めない強さ。
    // ※ 12.5 は SHIP101_DECK_Z と同じ値。テストがこの関数だけを抜き出して実行するため、
    //   定数を参照せず直に書いている(値を変えるときは両方を直すこと)。
    const phase = elapsedMs % 24000;
    if (phase >= 14000 && phase < 19000) {
      if (z < 12.5) return { dx: 0, dz: 0 };
      for (const zone of zones) {
        if (Math.hypot(x - zone.x, z - zone.z) <= (zone.r || 2.6)) return { dx: 0, dz: 0 };
      }
      return { dx: 0, dz: 3.0 };
    }
  } else if (stageNo === 102) {
    for (const zone of zones) {
      if (typeof zone.halfLen === 'number') {
        // 2026/12/04 変更(102棚卸しベルト): ベルトは通路に沿った「帯」。
        // 流れに乗ると歩行(4.8)の半分ほどの速さで運ばれ、逆らうとその分だけ遅くなる。
        const along = (x - zone.x) * (zone.dx || 0) + (z - zone.z) * (zone.dz || 0);
        const across = Math.abs((x - zone.x) * (-(zone.dz || 0)) + (z - zone.z) * (zone.dx || 0));
        if (Math.abs(along) <= zone.halfLen && across <= (zone.halfWid || 1.7)) {
          return { dx: (zone.dx || 0) * 2.4, dz: (zone.dz || 0) * 2.4 };
        }
      } else if (Math.hypot(x - zone.x, z - zone.z) <= 1.9) {
        // 帯を作れなかった場合の予備(従来の円形ゾーン)
        return { dx: (zone.dx || 0) * 1.2, dz: (zone.dz || 0) * 1.2 };
      }
    }
  } else if (stageNo === 103) {
    const phase = elapsedMs % 14000;
    if (phase >= 7200 && phase < 9800) {
      for (const zone of zones) {
        const dx = x - zone.x;
        const dz = z - zone.z;
        const distance = Math.hypot(dx, dz);
        if (distance > 0.1 && distance <= 2.8) {
          return { dx: (dx / distance) * 1.35, dz: (dz / distance) * 1.35 };
        }
      }
    }
  } else if (stageNo === 104) {
    for (const zone of zones) {
      const dx = x - zone.x;
      const dz = z - zone.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 0.1 && distance <= 3.2) {
        return { dx: (-dz / distance) * 0.85, dz: (dx / distance) * 0.85 };
      }
    }
  }
  return { dx: 0, dz: 0 };
}

function createLateStageMechanicMarker(x: number, z: number, color: number, arrowAngle?: number): any {
  const marker = new THREE.Group();
  const ringMaterial = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.72 });
  lateStageMechanicMaterials.push(ringMaterial);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1.35, 0.08, 6, 24),
    ringMaterial,
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.055;
  marker.add(ring);
  if (typeof arrowAngle === 'number') {
    const arrowMaterial = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.86 });
    lateStageMechanicMaterials.push(arrowMaterial);
    [-0.75, 0, 0.75].forEach((offset) => {
      const arrow = new THREE.Mesh(
        new THREE.ConeGeometry(0.32, 0.62, 3),
        arrowMaterial,
      );
      arrow.rotation.x = Math.PI / 2;
      arrow.rotation.y = arrowAngle;
      arrow.position.set(Math.sin(arrowAngle) * offset, 0.09, Math.cos(arrowAngle) * offset);
      marker.add(arrow);
    });
  }
  marker.position.set(x, 0, z);
  marker.userData.ring = ring;
  scene.add(marker);
  stageDecorations.push(marker);
  return marker;
}

function disposeLateStageEventMechanic(): void {
  lateStageMechanicMaterials.forEach((material) => material.dispose());
  lateStageMechanicMaterials = [];
  lateStageMechanicMarkers = [];
  lateStageDriftZones = [];
  lateStageMechanicNo = 0;
  lateStageMechanicElapsedMs = 0;
  lateStageMechanicWasWarning = false;
  lateStageMechanicWasActive = false;
  lateStageMechanicWasInside = false;
  clearWarehouse102Belts();
  clearMarket103Rush();
  clearStation104Capsules();
  clearLateStageInteractables();
}

function configureLateStageEventMechanic(
  stageNo: number,
  grid: any[][],
  cols: number,
  rows: number,
  reserved: Set<string>,
): void {
  lateStageMechanicNo = stageNo;
  lateStageMechanicElapsedMs = 0;
  lateStageDriftZones = [];
  lateStageMechanicMarkers = [];
  lateStageMechanicWasWarning = false;
  lateStageMechanicWasActive = false;
  lateStageMechanicWasInside = false;
  if (stageNo < 101 || stageNo > 104) return;

  if (stageNo === 102) {
    // 2026/12/04 変更(102棚卸しベルト): 円形ゾーン2つをやめ、通路に沿ったベルトレーン+荷物にする
    setupWarehouse102Belts(grid, cols, rows, reserved);
  } else if (stageNo === 104) {
    // 2026/12/06 変更(曜日イベント Phase 4): 重力の渦は2つ→最大4つに増やし、
    // 星くずカプセル集めの舞台を厚くした(setupStarCapsule が渦の上にカプセルを置く)。
    const candidates: { r: number; c: number; x: number; z: number }[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (reserved.has(`${r},${c}`)) continue;
        const cell = grid[r]?.[c];
        if (!cell) continue;
        const openings = [cell.walls.N, cell.walls.S, cell.walls.E, cell.walls.W].filter((wall: boolean) => !wall).length;
        if (openings < 1) continue;
        candidates.push({ r, c, x: cellToWorldX(c), z: cellToWorldZ(r) });
      }
    }
    candidates.sort((a, b) => {
      const da = Math.hypot(a.c - (cols - 1) / 2, a.r - (rows - 1) / 2);
      const db = Math.hypot(b.c - (cols - 1) / 2, b.r - (rows - 1) / 2);
      return db - da;
    });
    const selected: typeof candidates = [];
    while (candidates.length && selected.length < 4) {
      const candidate = candidates.shift()!;
      if (selected.every((other) => Math.hypot(candidate.x - other.x, candidate.z - other.z) >= CELL * 2)) {
        selected.push(candidate);
        reserved.add(`${candidate.r},${candidate.c}`);
      }
    }
    lateStageDriftZones = selected.map((cell) => {
      lateStageMechanicMarkers.push(createLateStageMechanicMarker(cell.x, cell.z, 0x7deaff));
      return { x: cell.x, z: cell.z };
    });
  } else if (stageNo === 103) {
    // 2026/12/06 変更(曜日イベント Phase 4): 熱風の噴出口は廃止した(「移動の邪魔」が
    // 主役になるのをやめ、屋台ラッシュを主役にするため)。ドリフトゾーンは置かない。
    // calculateLateStageEventDrift の103の計算自体は残してある(単体テストの対象)。
  } else if (stageNo === 101) {
    // 2026/12/04 変更(海賊ステージ作り替え): 安全地帯は甲板のマスト2本と荷物台の陰。
    // 輪のマーカーを置いて「ここなら流されない」を見えるようにする。
    // 座標は setupStage101Ship の配置と一致させること。
    const safeZones: LateStageDriftZone[] = [
      { x: -10, z: 19, r: 2.8 },
      { x: 10, z: 19, r: 2.8 },
      { x: 12.5, z: 27.5, r: 2.8 },
    ];
    lateStageDriftZones = safeZones;
    safeZones.forEach((zone) => {
      lateStageMechanicMarkers.push(createLateStageMechanicMarker(zone.x, zone.z, 0x5be0b8));
    });
  }
}

function updateLateStageEventMechanic(dt: number): void {
  updateStage17SealingTorches(dt);
  if (currentMapMode !== 'stage' || currentStageNo !== lateStageMechanicNo || !lateStageMechanicNo) return;
  lateStageMechanicElapsedMs += Math.max(0, dt) * 1000;
  const playerRef = (window as any).player;
  const inside = !!playerRef && lateStageDriftZones.some((zone) => Math.hypot(playerRef.position.x - zone.x, playerRef.position.z - zone.z) <= 3.2);
  // 2026/12/06 変更(曜日イベント Phase 4): 103の熱風は廃止したので、噴出の予告・
  // 噴出トーストは「ゾーンが置かれているとき」だけ出す(現行の103ではゾーン無し)。
  if ((lateStageMechanicNo === 101 || lateStageMechanicNo === 103)
    && (lateStageMechanicNo !== 103 || lateStageDriftZones.length > 0)) {
    const period = lateStageMechanicNo === 101 ? 24000 : 14000;
    const phase = lateStageMechanicElapsedMs % period;
    const warning = lateStageMechanicNo === 101 ? phase >= 11000 && phase < 14000 : phase >= 4600 && phase < 7200;
    const active = lateStageMechanicNo === 101 ? phase >= 14000 && phase < 19000 : phase >= 7200 && phase < 9800;
    if (warning && !lateStageMechanicWasWarning) {
      if (typeof window.showToast === 'function') window.showToast(lateStageMechanicNo === 101 ? '波が来る' : '熱風が来る');
    }
    if (active && !lateStageMechanicWasActive) {
      if (typeof window.showToast === 'function') window.showToast(lateStageMechanicNo === 101 ? '大波。入口へ押し流される' : '熱風が噴き出した');
    }
    // 2026/12/04 追加(海賊ステージ作り替え): 波が引いたら、甲板に樽が流れ着く。
    if (lateStageMechanicNo === 101 && lateStageMechanicWasActive && !active) {
      onShip101WaveFinished();
    }
    lateStageMechanicWasWarning = warning;
    lateStageMechanicWasActive = active;
  } else if (lateStageMechanicNo === 104 && inside && !lateStageMechanicWasInside) {
    if (typeof window.showToast === 'function') window.showToast('重力の渦。円を描くように引かれる');
  }
  lateStageMechanicWasInside = inside;
  lateStageMechanicMarkers.forEach((marker, index) => {
    const ring = marker.userData.ring;
    if (!ring) return;
    const pulse = 0.5 + 0.5 * Math.sin(lateStageMechanicElapsedMs / 650 + index);
    ring.material.opacity = 0.4 + pulse * 0.45;
    ring.scale.setScalar(0.88 + pulse * 0.16);
  });
  // 2026/12/04 追加(海賊ステージ作り替え): 難破船101の専用更新(扉・大砲・日誌・宝箱・流れ着いた樽)。
  if (lateStageMechanicNo === 101) updateShip101(dt);
  // 2026/12/04 追加(102棚卸しベルト): 荷物の移動と矢印の流れ。調べる判定より先に位置を同期する。
  if (lateStageMechanicNo === 102) updateWarehouse102Belts(dt);
  // 2026/12/06 追加(曜日イベント Phase 4): 市場103の屋台ラッシュと、
  // ステーション104のカプセル集めの時計を進める。
  if (lateStageMechanicNo === 103) { updateMarket103Rush(dt); updateMarketStallVendorIdle(); }
  if (lateStageMechanicNo === 104) updateStation104Capsules(dt);
  updateLateStageInteractables(dt);
}

(window as any).updateLateStageEventMechanic = updateLateStageEventMechanic;
(window as any).disposeLateStageEventMechanic = disposeLateStageEventMechanic;
(window as any).getLateStageEventDrift = () => {
  const playerRef = (window as any).player;
  if (!playerRef || currentMapMode !== 'stage' || currentStageNo !== lateStageMechanicNo) return { dx: 0, dz: 0 };
  return calculateLateStageEventDrift(
    lateStageMechanicNo,
    playerRef.position.x,
    playerRef.position.z,
    lateStageMechanicElapsedMs,
    lateStageDriftZones,
  );
};

/* ---------------------------------------------------------
   2026/12/04 追加: 103/104の専用インタラクト(市場の屋台・星くずカプセル)
   隠し要素(stageSecrets)と同じ流儀: 近づくとヒントのトースト、Z/Enterで調べる。
   ・103 屋台: 市場の非戦闘要素。どうぐの買い物+豆知識クイズの値引き交渉ができる。
     価格は島のどうぐやと同じ定数(POTION_PRICE等)を使い、交渉成功でそのフロアの間だけ半額。
   ・104 星くずカプセル: 重力の渦(半径3.2)の上に浮かぶ補給カプセル。渦の範囲内に
     いる間だけ調べられる=「渦に乗って高台(空中)の宝箱に届く」ギミック。1フロア1回。

   2026/12/06 変更(曜日イベント Phase 4): 103は「屋台ラッシュ」(客の栄養の注文に
   応える時間制プレイ)が主役になり、屋台はその入口を兼ねる(買い物はラッシュ後に開く)。
   104は「カプセル集め」が主役になり、カプセルは複数(渦の数+α)・制限時間つき・
   規定数集めると管制室が開く形に作り替えた。どちらの詳細も各セクションの頭に書く。
--------------------------------------------------------- */
interface LateStageInteractable {
  x: number; z: number; radius: number;
  hint: string;
  onUse: () => void;
  done?: boolean;
  mesh?: any;
  baseY?: number;
  // 回収時の退場演出(0..1)。完了で除去+破棄する
  exitT?: number;
  exitBaseScale?: number;
  // 回収した瞬間の浮遊のずれ(baseYからの差)。退場の入りでYが跳ばないよう保持する
  exitBobY?: number;
}
/**
 * イベント調べ物の退場包絡 (2026/12/16 追加・モーション点検ループ32)。
 * 104カプセル・101樽は大きさ10%、102荷物は仕分け15%・出荷65%のまま
 * 除去され、終端で二値に消えていた。両端で速度0の滑らかな進みで
 * 大きさをほぼ0まで寄せる(退場の長さ・終端位置・報酬は不変)。
 */
function lateStageExitEase01(p: number): number {
  const c = Math.max(0, Math.min(1, p));
  return c * c * (3 - 2 * c);
}
/**
 * 104カプセル退場の高さ (2026/12/16 修正・モーション点検ループ49)。
 * 浮遊の上下動(±0.15)の途中で回収すると、退場が baseY から始まるため
 * 高さが最大0.15跳んでいた。回収時のずれを包絡で畳みながら浮き上がる
 * (退場0.4秒・終端 baseY+0.7・報酬は不変)。
 */
function lateStageCapsuleExitY(baseY: number, bobY: number, p: number): number {
  const e = lateStageExitEase01(p);
  return baseY + bobY * (1 - e) + e * 0.7;
}
/** カプセル退場の回転速度(rad/秒)。待機0.7から二値で6へ跳んでいたのを寄せる */
function lateStageCapsuleExitSpinRate(p: number): number {
  return 0.7 + 5.3 * lateStageExitEase01(p);
}
let lateStageInteractables: LateStageInteractable[] = [];
let lateStageInteractCooldownUntil = 0;
let lateStageInteractHintUntil = 0;

function registerLateStageInteractable(it: LateStageInteractable): void {
  lateStageInteractables.push(it);
}
function clearLateStageInteractables(): void {
  lateStageInteractables = [];
}

function updateLateStageInteractables(dt: number): void {
  if (!lateStageInteractables.length) return;
  // 2026/12/13 追加(ステージ15刷新): 日よけスイッチは迷路内だけ。
  // ボスの間などへ移ったあとに同じ座標で反応しないようにする。
  if (typeof currentMapMode !== 'undefined' && currentMapMode !== 'stage') return;
  // 浮遊アニメーション(カプセル)。環境時計基準にして、会話・メニュー・
  // 戦闘から復帰した瞬間に位相が跳ばないようにする(実時間だと跳んでいた)。
  const envSec = (typeof (window as any).fieldEnvTimeSec === 'function')
    ? (window as any).fieldEnvTimeSec() : 0;
  for (const it of lateStageInteractables) {
    if (!it.mesh || typeof it.baseY !== 'number') continue;
    // 2026/12/16 修正(モーション点検ループ13・横展開): カプセル回収時の
    // 二値消失+破棄漏れを、浮き上がって縮む短い退場+破棄に変える。
    if (typeof it.exitT === 'number') {
      it.exitT = Math.min(1, it.exitT + Math.max(0, dt || 0) / 0.4);
      const baseScale = typeof it.exitBaseScale === 'number' ? it.exitBaseScale : 1;
      const exitEase = lateStageExitEase01(it.exitT);
      const sc = baseScale * Math.max(0.001, 1 - exitEase);
      if (it.mesh.scale) it.mesh.scale.set(sc, sc, sc);
      it.mesh.position.y = lateStageCapsuleExitY(it.baseY,
        typeof it.exitBobY === 'number' ? it.exitBobY : 0, it.exitT);
      it.mesh.rotation.y += dt * lateStageCapsuleExitSpinRate(it.exitT);
      if (it.exitT >= 1) {
        if (it.mesh.parent) it.mesh.parent.remove(it.mesh);
        if (typeof disposeStageGeometry === 'function') disposeStageGeometry(it.mesh);
        stageDecorations = stageDecorations.filter((d: any) => d !== it.mesh);
        it.mesh = null;
      }
      continue;
    }
    if (it.done) continue;
    it.mesh.position.y = it.baseY + Math.sin(envSec / 0.7 + it.x) * 0.15;
    it.mesh.rotation.y += dt * 0.7;
    const core = it.mesh.userData && it.mesh.userData.core;
    if (core) core.rotation.y -= dt * 2.4;
  }
  if (typeof window.dialogueOpen !== 'undefined' && window.dialogueOpen) return;
  if (typeof window.confirmDialogOpen !== 'undefined' && window.confirmDialogOpen) return;
  if ((window as any).battleState) return;
  if (marketStallOpen) return;
  const playerRef = (window as any).player;
  if (!playerRef) return;
  const keys = (window as any).keys || {};
  for (const it of lateStageInteractables) {
    if (it.done) continue;
    const dist = Math.hypot(playerRef.position.x - it.x, playerRef.position.z - it.z);
    if (dist > it.radius) continue;
    if ((keys['z'] || keys['enter']) && performance.now() > lateStageInteractCooldownUntil) {
      lateStageInteractCooldownUntil = performance.now() + 900;
      // 2026/12/14 修正(ステージ15見直し): 操作直後の案内(日よけの開閉
      // トースト等)が、近くのヒント再表示にすぐ上書きされて読めなく
      // ならないよう、ヒントの再表示を少し遅らせる。
      lateStageInteractHintUntil = performance.now() + 2600;
      it.onUse();
      return;
    }
    if (performance.now() > lateStageInteractHintUntil) {
      lateStageInteractHintUntil = performance.now() + 2200;
      if (typeof window.showToast === 'function') window.showToast(it.hint);
    }
  }
}

/** 103: 市場の屋台を、開始セルの近く(チェビシェフ距離が一番小さい空きセル)に置く */
function setupMarketStall(grid: any[][], cols: number, rows: number, used: Set<string>): void {
  marketStallDiscount = false;
  marketStallHaggleUsed = false;
  marketStallQuiz = null;
  marketStallOpenedStoryFlags = null;
  let cell: { r: number; c: number } | null = null;
  for (let d = 1; d < Math.max(cols, rows) && !cell; d++) {
    for (let r = 0; r < rows && !cell; r++) {
      for (let c = 0; c < cols && !cell; c++) {
        if (Math.max(Math.abs(r), Math.abs(c)) !== d) continue;
        if (used.has(`${r},${c}`)) continue;
        cell = { r, c };
      }
    }
  }
  if (!cell) return;
  used.add(`${cell.r},${cell.c}`);
  const x = cellToWorldX(cell.c), z = cellToWorldZ(cell.r);
  const stall = buildMarketStallProp();
  stall.position.set(x, 0, z);
  scene.add(stall);
  stageDecorations.push(stall);
  // 店主は屋台の奥に立つマカロンの精(クリア後に仲間になる精と同族)
  const vendor = buildMacaronSprite();
  vendor.position.set(x, 0, z - 0.55);
  scene.add(vendor);
  stageDecorations.push(vendor);
  // 2026/12/16 修正(モーション点検ループ13): 店主が完全静止していたため
  // 参照を保持し、環境時計基準の上下動・呼吸を付ける(手足は付けない。
  // 操作半径・当たり判定は不変)。
  marketStallVendor = vendor;
  marketStallVendorBaseY = vendor.position.y;
  marketStallVendorBaseScale = vendor.scale ? vendor.scale.x : 1;
  // 2026/12/14 修正(最後の全点検): 屋台と店主を通り抜けられないようにする。
  // カウンター(幅1.5)は左右2つの円で、店主は小さな円で塞ぐ。操作半径1.9は
  // その外から届くため、屋台ラッシュ/買い物の開始は妨げない。
  obstacles.push({ x: x - 0.45, z, r: 0.45 });
  obstacles.push({ x: x + 0.45, z, r: 0.45 });
  obstacles.push({ x, z: z - 0.55, r: 0.35 });
  // 2026/12/06 変更(曜日イベント Phase 4): 屋台はまず「屋台ラッシュ」の入口になり、
  // ラッシュが終わったあとは従来どおり買い物の屋台として開く。
  const stallInteract: LateStageInteractable = {
    x, z, radius: 1.9,
    hint: `${interactPressLabel()} 屋台で 屋台ラッシュをはじめる`,
    onUse: () => {
      if (market103Rush.state === 'done') openMarketStallIntro();
      else openMarket103RushIntro();
    },
  };
  marketStallInteract = stallInteract;
  registerLateStageInteractable(stallInteract);
  refreshMarket103RushGuide(true);
}

/* ---------------------------------------------------------
   104「星くず宇宙ステーション」のカプセル集め (2026/12/06 変更・曜日イベント Phase 4)
   日曜だけ開く週の締め枠。「集める」を主役に、旧来の「渦の上のカプセル1個」を
   時間制の収集プレイに作り替えた(設計案 event-stages-v2-proposal 2.5)。
   ・重力の渦は最大4つ(configureLateStageEventMechanic)。カプセルは渦の上に
     1つずつ+最初の2つの渦にもう1つずつ(合計は渦の数+2、最大6個)。
   ・入口の管制コンソールで計測開始(制限時間240秒)。渦に乗りながらカプセルを
     規定数(最大5つ)集めると、中央管制室(ボス)の扉が開く(station104GateBlocked)。
   ・時間切れでも集めたカプセルは残り、コンソールで何度でも再計測できる(詰まない)。
     ベストタイムの記録は「最初の計測で規定数に届いたとき」だけ付ける。
   ・カプセルの中身は小さく抑えた(コイン80。3つ目で きずぐすり、規定数到達で
     MPのくすり)。状態はフロア内だけに持ち、セーブに入れるのはベストタイムだけ。
--------------------------------------------------------- */
const STATION104_CAPSULE_TIME = 240;      // カプセル集めの制限時間(秒)
const STATION104_CAPSULE_GOAL_MAX = 5;    // 集める規定数の上限(カプセル総数が少ない地形では総数に合わせる)
const STATION104_CAPSULE_COINS = 80;      // カプセル1つのコイン

interface Station104Capsule {
  x: number; z: number;
  taken: boolean;
  interact: LateStageInteractable | null;
}
type Station104State = 'idle' | 'running' | 'done';
interface Station104Run {
  state: Station104State;
  timeLeft: number;
  elapsed: number;      // 計測開始からの経過(記録用。ポーズ中は進まない)
  collected: number;
  total: number;
  goal: number;
  attempts: number;     // このフロアで計測を始めた回数(ベストタイムは初回だけ)
  lastGuideSecond: number;
}
function freshStation104Run(): Station104Run {
  return { state: 'idle', timeLeft: 0, elapsed: 0, collected: 0, total: 0, goal: 0, attempts: 0, lastGuideSecond: -1 };
}
let station104Capsules: Station104Capsule[] = [];
let station104Run: Station104Run = freshStation104Run();
let station104ConsoleInteract: LateStageInteractable | null = null;

function clearStation104Capsules(): void {
  station104Capsules = [];
  station104Run = freshStation104Run();
  station104ConsoleInteract = null;
}

function station104Sfx(name: string): void {
  const sfx = (window as any).SFX;
  if (sfx && typeof sfx[name] === 'function') sfx[name]();
}

/** 104: 渦の上に星くずカプセルを並べ、入口に管制コンソールを置く */
function setupStarCapsule(): void {
  clearStation104Capsules();
  const zones = lateStageDriftZones;
  if (!zones.length) {
    // 渦を置けない地形ではカプセル集めを行わず、管制室へ直行できるようにする(予備)
    station104Run.state = 'done';
    refreshStation104Guide(true);
    return;
  }
  const spots: { x: number; z: number }[] = [];
  zones.forEach((zone) => spots.push({ x: zone.x, z: zone.z }));
  zones.slice(0, 2).forEach((zone) => spots.push({ x: zone.x + 1.6, z: zone.z + 1.1 }));
  station104Run.total = spots.length;
  station104Run.goal = Math.min(STATION104_CAPSULE_GOAL_MAX, spots.length);
  for (const spot of spots) {
    const capsuleMesh = buildStarCapsuleProp();
    capsuleMesh.position.set(spot.x, 1.7, spot.z);
    scene.add(capsuleMesh);
    stageDecorations.push(capsuleMesh);
    const cap: Station104Capsule = { x: spot.x, z: spot.z, taken: false, interact: null };
    const it: LateStageInteractable = {
      x: spot.x, z: spot.z, radius: 3.2,
      hint: `${interactPressLabel()} カプセルを あける`,
      mesh: capsuleMesh, baseY: 1.7,
      onUse: () => collectStation104Capsule(cap),
    };
    cap.interact = it;
    station104Capsules.push(cap);
    registerLateStageInteractable(it);
  }
  // 管制コンソールを入口のそばに置く(計測はここから始める。102の開始ベルと同じ流儀)
  const startWX = cellToWorldX(0), startWZ = cellToWorldZ(0);
  const consoleMesh = buildStation104ConsoleMesh();
  consoleMesh.position.set(startWX + 1.7, 0, startWZ + 1.9);
  scene.add(consoleMesh);
  stageDecorations.push(consoleMesh);
  const consoleInteract: LateStageInteractable = {
    x: startWX + 1.7, z: startWZ + 1.9, radius: 2.2,
    hint: `${interactPressLabel()} コンソールで カプセル集め開始`,
    onUse: () => startStation104Run(),
  };
  station104ConsoleInteract = consoleInteract;
  registerLateStageInteractable(consoleInteract);
  refreshStation104Guide(true);
}

/** 管制コンソールの見た目(台+光る画面) */
function buildStation104ConsoleMesh(): any {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 1.05, 0.55),
    new THREE.MeshStandardMaterial({ color: 0x2c4a6e, flatShading: true, roughness: 0.6, metalness: 0.3 }),
  );
  body.position.y = 0.52;
  body.castShadow = true;
  g.add(body);
  const screen = new THREE.Mesh(
    new THREE.BoxGeometry(0.66, 0.44, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x63d9ff }),
  );
  screen.position.set(0, 0.78, 0.3);
  screen.rotation.x = -0.35;
  g.add(screen);
  const lamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffe066 }),
  );
  lamp.position.set(0.3, 1.14, 0);
  g.add(lamp);
  return g;
}

/** ガイド表示: 計測中は残り時間と収集数、完了後は管制室への案内 */
function refreshStation104Guide(force: boolean): void {
  const run = station104Run;
  if (run.state === 'running') {
    const sec = Math.max(0, Math.ceil(run.timeLeft));
    if (!force && sec === run.lastGuideSecond) return;
    run.lastGuideSecond = sec;
    const mm = Math.floor(sec / 60);
    const ss = String(sec % 60).padStart(2, '0');
    setLateStageGuide(`カプセル集め！ のこり ${mm}:${ss} ／ 集めた ${run.collected}/${run.goal}つ（渦に乗って あけよう）`);
  } else if (run.state === 'done') {
    setLateStageGuide('宇宙ステーション：管制室が開いた！ 冷凍庫の番人が待っている');
  } else {
    setLateStageGuide('宇宙ステーション：入口のコンソールで カプセル集めをはじめよう');
  }
}

/** コンソールを調べたとき: ルールを1行だけ伝えて計測開始 */
function startStation104Run(): void {
  if (station104Run.state !== 'idle') return;
  const begin = () => {
    // 2026/12/26修正(周CM): 会話中に場面が片付けられていたら次の場面で計測を
    // 始めない(103の周BGガードの横展開。currentStageNoは島帰還後も残るため、
    // 片付けで0に戻る lateStageMechanicNo で判定する)。
    if (typeof lateStageMechanicNo !== 'undefined' && lateStageMechanicNo !== 104) return;
    if (station104Run.state !== 'idle') return;
    station104Run.state = 'running';
    station104Run.attempts++;
    station104Run.timeLeft = STATION104_CAPSULE_TIME;
    station104Run.elapsed = 0;
    station104Run.lastGuideSecond = -1;
    if (station104ConsoleInteract) station104ConsoleInteract.done = true;
    refreshStation104Guide(true);
    station104Sfx('goldChest');
  };
  if (typeof window.showDialogue === 'function') {
    window.showDialogue([
      { name: '管制コンソール', text: 'ピピッ！ 星くずカプセルの回収をはじめます' },
      { name: '管制コンソール', text: `重力の渦に乗って、カプセルを ${station104Run.goal}つ 集めてください。制限時間は ${Math.floor(STATION104_CAPSULE_TIME / 60)}分です` },
    ], begin);
  } else {
    begin();
  }
}

/** カプセルを開ける。計測中だけ数え、規定数で管制室が開く */
function collectStation104Capsule(cap: Station104Capsule): void {
  if (cap.taken) return;
  const run = station104Run;
  if (run.state !== 'running') {
    if (typeof window.showToast === 'function') {
      window.showToast('カプセルは計測中だけ開けられる。入口のコンソールで はじめよう');
    }
    return;
  }
  cap.taken = true;
  if (cap.interact) {
    cap.interact.done = true;
    // 即時除去せず退場演出へ回す(updateLateStageInteractables が破棄まで行う)
    cap.interact.exitT = 0;
    cap.interact.exitBaseScale = cap.interact.mesh && cap.interact.mesh.scale
      ? cap.interact.mesh.scale.x : 1;
    if (typeof cap.interact.baseY !== 'number' && cap.interact.mesh) {
      cap.interact.baseY = cap.interact.mesh.position.y;
    }
    // ループ49: 浮遊のずれを控え、退場の入りで高さが跳ばないようにする
    cap.interact.exitBobY = (cap.interact.mesh && typeof cap.interact.baseY === 'number')
      ? cap.interact.mesh.position.y - cap.interact.baseY : 0;
  }
  run.collected++;
  coins += STATION104_CAPSULE_COINS;
  if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(STATION104_CAPSULE_COINS);
  let extra = '';
  if (run.collected === 3 && typeof consumables !== 'undefined') {
    consumables.potion++;
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem('consumable:potion', 'きずぐすり', 1, '🧪');
    extra = ' / きずぐすり+1';
  }
  if (run.collected >= run.goal && typeof consumables !== 'undefined') {
    consumables.mpPotion++;
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem('consumable:mpPotion', 'MPのくすり', 1, '🧪');
    extra += ' / MPのくすり+1';
  }
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
  station104Sfx('coin');
  if (typeof window.showToast === 'function') {
    window.showToast(`星くずカプセルを開けた！ コイン+${STATION104_CAPSULE_COINS}${extra}（${run.collected}/${run.goal}つ）`);
  }
  if (typeof saveGame === 'function') saveGame(false);
  refreshStation104Guide(true);
  if (run.collected >= run.goal) finishStation104Run();
}

/** カプセル集めの時計が止まる場面(会話・確認・戦闘の間) */
function station104Paused(): boolean {
  if (typeof (window as any).dialogueOpen !== 'undefined' && (window as any).dialogueOpen) return true;
  if (typeof (window as any).confirmDialogOpen !== 'undefined' && (window as any).confirmDialogOpen) return true;
  if ((window as any).battleState) return true;
  return false;
}

function updateStation104Capsules(dt: number): void {
  const run = station104Run;
  if (run.state !== 'running' || station104Paused()) return;
  run.timeLeft -= dt;
  run.elapsed += dt;
  refreshStation104Guide(false);
  if (run.timeLeft <= 0) expireStation104Run();
}

/** 時間切れ: 集めたカプセルは残し、コンソールで再計測できる(詰まないための受け皿) */
function expireStation104Run(): void {
  const run = station104Run;
  if (run.state !== 'running') return;
  run.state = 'idle';
  run.timeLeft = 0;
  if (station104ConsoleInteract) station104ConsoleInteract.done = false;
  refreshStation104Guide(true);
  const lines = [
    { name: '管制コンソール', text: `時間切れ！ 集めた ${run.collected}つは そのまま残っているよ` },
    { name: '管制コンソール', text: 'コンソールでもう一度はかれるから、あせらず集めよう' },
  ];
  if (typeof window.showDialogue === 'function') {
    window.showDialogue(lines);
  } else if (typeof window.showToast === 'function') {
    window.showToast(lines[0]!.text);
  }
}

/** 規定数に届いた: 記録(初回の計測だけ)を残し、管制室の扉を開く */
function finishStation104Run(): void {
  const run = station104Run;
  if (run.state !== 'running') return;
  run.state = 'done';
  run.timeLeft = 0;
  station104Sfx('goldChest');
  const seconds = Math.max(1, Math.round(run.elapsed));
  const mm = Math.floor(seconds / 60);
  const ss = String(seconds % 60).padStart(2, '0');
  let bestLine = '';
  if (run.attempts === 1 && typeof (window as any).recordStationCapsuleResult === 'function') {
    const rec = (window as any).recordStationCapsuleResult(seconds);
    if (rec.isNewBest) bestLine = `ベストタイム更新！（${mm}:${ss}）`;
    else if (rec.best > 0) {
      const bm = Math.floor(rec.best / 60);
      const bs = String(rec.best % 60).padStart(2, '0');
      bestLine = `ベストタイムは ${bm}:${bs}`;
    }
  }
  refreshStation104Guide(true);
  const lines: { name: string; text: string }[] = [
    { name: '管制コンソール', text: `回収完了！ カプセル ${run.goal}つを ${mm}:${ss} で集めきった` },
  ];
  if (bestLine) lines.push({ name: '管制コンソール', text: bestLine });
  lines.push({ name: '管制コンソール', text: '中央管制室の扉が開きました。冷凍庫の番人が待っています' });
  if (typeof window.showDialogue === 'function') {
    window.showDialogue(lines);
  } else if (typeof window.showToast === 'function') {
    window.showToast(lines[0]!.text);
  }
  if (typeof saveGame === 'function') saveGame(false);
}

/**
 * 104: カプセル集めが終わるまで、中央管制室(ボス)の扉は開かない(main.ts の
 * ゲート判定から呼ばれる。102の warehouse102GateBlocked と同じ扱い)。
 */
function station104GateBlocked(): boolean {
  if (currentStageNo !== 104 || currentMapMode !== 'stage') return false;
  if (station104Run.state === 'done') return false;
  if (typeof window.showDialogue === 'function') {
    window.showDialogue(station104Run.state === 'running'
      ? [
        '管制室の扉には「カプセル回収中は ロックされます」と表示されている。',
        { name: 'あなた', text: `計測の途中だ。カプセルを あと${Math.max(0, station104Run.goal - station104Run.collected)}つ 集めよう！` },
      ]
      : [
        '管制室の扉には「カプセル回収中は ロックされます」と表示されている。',
        { name: 'あなた', text: '先に カプセル集めを 終わらせよう。入口のコンソールで 計測が始まるよ。' },
      ]);
  }
  return true;
}
(window as any).station104GateBlocked = station104GateBlocked;

/* ---------------------------------------------------------
   102「忘れられた倉庫」の棚卸しベルト → 棚卸しラッシュ
   2026/12/04 追加: ベルトを「乗ると少し運ばれるだけ」から「流れてくる在庫を全部
   処理する」目標型ギミックに作り替えた(荷物5個を調べる棚卸し)。
   2026/12/06 変更(曜日イベント Phase 2「棚卸しラッシュ」): 火・金・日の倉庫デーの
   中身として、時間制の仕分けラッシュに作り替えた(設計案 event-stages-v2-proposal 2.3)。
   ・ベルトは迷路の通路に沿った直線レーン(最大2本、入口寄り)。流れは入口側→奥向きで、
     乗ると歩行の半分ほどの速さで運ばれる。
   ・入口の開始ベルを鳴らすと制限時間180秒のラッシュ開始。荷物が流れ続け、
     近づいて調べると「OKスタンプ／仕分け箱へ」の2択で仕分ける。新鮮な荷物は
     スタンプ、期限切れ(緑がかったテープとラベルが目印)は仕分け箱が正解。
   ・間違えると中から倉庫の専用敵が飛び出す。レーンの先に荷物がたまりすぎると
     一番下流の荷物がそのまま出荷され、期限切れだと減点になる。
   ・連続正解でコンボボーナス。終了時にスコアでランク(S/A/B/C)を付け、参加ボーナス
     (コイン300+まんたんぐすり)+ランクボーナスを払い、ベストスコアをセーブに残す。
   ・ラッシュが終わるまで事務室(ボス)の扉は開かない(warehouse102GateBlocked)。
   ラッシュの状態はフロア内だけに持ち、セーブに入れるのはベストスコアだけ。
--------------------------------------------------------- */
const WAREHOUSE102_BELT_SPEED = 2.4; // ベルトの流れの速さ(プレイヤーの歩行は4.8)
const WAREHOUSE102_RUSH_DURATION = 180;        // ラッシュの制限時間(秒)
const WAREHOUSE102_RUSH_SPAWN_INTERVAL = 3.8;   // 荷物が出てくる間隔(秒)
const WAREHOUSE102_RUSH_SPOILED_RATE = 0.28;    // 流れてくる荷物のうち期限切れの割合
const WAREHOUSE102_RUSH_QUEUE_MAX = 6;          // 1レーンにためられる荷物の上限(超えると一番下流が出荷される)
const WAREHOUSE102_SCORE_FRESH = 100;           // 新鮮な荷物の正解
const WAREHOUSE102_SCORE_SPOILED = 150;         // 期限切れの正解(見分けが要る分だけ高い)
const WAREHOUSE102_SCORE_PASS_PENALTY = 100;    // 期限切れを通したときの減点
const WAREHOUSE102_COMBO_BONUS_EVERY = 5;       // 連続正解がこの倍数に達するたび
const WAREHOUSE102_COMBO_BONUS = 100;           // コンボボーナス

type Warehouse102CargoKind = 'fresh' | 'spoiled';

interface Warehouse102Belt {
  cx: number; cz: number;           // レーン中心(ワールド)
  dx: number; dz: number;           // 流れの向き(単位ベクトル)
  ux: number; uz: number;           // 上流端のセル中心(ワールド)
  halfLen: number;                  // 帯の半長(ドリフト判定用)
  travel: number;                   // 荷物が流れる距離(上流端→下流端のセル中心間)
  chevrons: { mesh: any; offset: number }[];
}
interface Warehouse102Cargo {
  mesh: any;
  belt: Warehouse102Belt;
  dist: number;                     // 上流端からの距離
  kind: Warehouse102CargoKind;
  opened: boolean;
  interact: LateStageInteractable | null;
  appearT: number;                  // 出現のせり上がり(0..1、見た目だけ)
  exitT: number;                    // 仕分け/出荷の退場(0..1、-1=退場していない)
  exitKind: 'sort' | 'ship' | null;
}
type Warehouse102RushState = 'idle' | 'running' | 'done';
interface Warehouse102Rush {
  state: Warehouse102RushState;
  timeLeft: number;
  score: number;
  combo: number;
  correct: number;
  judged: number;        // 判定した数(正解+間違い+期限切れの通過)
  spoiledPassed: number; // たまりすぎで出荷されてしまった期限切れの数
  spawnTimer: number;
  nextBelt: number;
  lastGuideSecond: number;
  announcedMinute: boolean;    // のこり1分の案内を出したか(フロア内だけ)
  announcedHalfMinute: boolean; // のこり30秒の案内を出したか(フロア内だけ)
}
function freshWarehouse102Rush(): Warehouse102Rush {
  return {
    state: 'idle', timeLeft: 0, score: 0, combo: 0,
    correct: 0, judged: 0, spoiledPassed: 0,
    spawnTimer: 0, nextBelt: 0, lastGuideSecond: -1,
    announcedMinute: false, announcedHalfMinute: false,
  };
}
let warehouse102Belts: Warehouse102Belt[] = [];
let warehouse102CargoList: Warehouse102Cargo[] = [];
let warehouse102Rush: Warehouse102Rush = freshWarehouse102Rush();
let warehouse102SortChoiceOpen = false;
let warehouse102BellInteract: LateStageInteractable | null = null;

function clearWarehouse102Belts(): void {
  // 2026/12/25修正(周BC): 仕分け2択を開いたまま場面が片付けられたら、
  // モーダルと会話ロックも一緒に閉じる(103屋台の clearMarket103Rush と同じ)。
  // 残すと次の場面でも入力が止まったままになる。
  if (warehouse102SortChoiceOpen) {
    const modal = document.getElementById('shrine-quiz-modal');
    if (modal) modal.style.display = 'none';
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    (window as any).dialogueOpen = false;
  }
  warehouse102Belts = [];
  (window as any).warehouse102BeltCellKeys = new Set<string>();
  warehouse102CargoList = [];
  warehouse102Rush = freshWarehouse102Rush();
  warehouse102SortChoiceOpen = false;
  warehouse102BellInteract = null;
}

function warehouse102Sfx(name: string): void {
  const sfx = (window as any).SFX;
  if (sfx && typeof sfx[name] === 'function') sfx[name]();
}

/** ラッシュで流れてくる荷物の種類を決める(期限切れは目印つきで見分けられる) */
function warehouse102RushCargoKind(): Warehouse102CargoKind {
  return Math.random() < WAREHOUSE102_RUSH_SPOILED_RATE ? 'spoiled' : 'fresh';
}

interface Warehouse102BeltRun { horizontal: boolean; cells: { r: number; c: number }[] }

/**
 * ベルトにできる「まっすぐな通路」を探す。横・縦それぞれ、壁が開いてつながる
 * 2セル以上の区間を集め、長い順(同点なら入口から遠い順)に最大2本を選ぶ。
 * 2本目は1本目とセルが重ならないものにする。
 */
function findWarehouse102BeltRuns(
  grid: any[][],
  cols: number,
  rows: number,
  reserved: Set<string> = new Set(),
): Warehouse102BeltRun[] {
  const rawSegments: Warehouse102BeltRun[] = [];
  for (let r = 0; r < rows; r++) {
    let start = 0;
    for (let c = 0; c < cols; c++) {
      const open = c < cols - 1 && !!(grid[r]?.[c]?.walls) && grid[r][c].walls.E === false;
      if (!open) {
        if (c - start + 1 >= 2) {
          rawSegments.push({ horizontal: true, cells: Array.from({ length: c - start + 1 }, (_, i) => ({ r, c: start + i })) });
        }
        start = c + 1;
      }
    }
  }
  for (let c = 0; c < cols; c++) {
    let start = 0;
    for (let r = 0; r < rows; r++) {
      const open = r < rows - 1 && !!(grid[r]?.[c]?.walls) && grid[r][c].walls.S === false;
      if (!open) {
        if (r - start + 1 >= 2) {
          rawSegments.push({ horizontal: false, cells: Array.from({ length: r - start + 1 }, (_, i) => ({ r: start + i, c })) });
        }
        start = r + 1;
      }
    }
  }
  // 2026/12/14 修正(最後の全点検): 敵・仲良し・トレーナー・入口・ボス門の
  // 予約セルを通るベルトは、そのセルで区切る。ベルトの見た目とドリフト帯が
  // 敵の足元に重なる状態を避け、残った2セル以上の区間だけを候補にする。
  const segments: Warehouse102BeltRun[] = [];
  for (const run of rawSegments) {
    let cells: { r: number; c: number }[] = [];
    const flush = () => {
      if (cells.length >= 2) segments.push({ horizontal: run.horizontal, cells });
      cells = [];
    };
    for (const cell of run.cells) {
      if (reserved.has(`${cell.r},${cell.c}`)) flush();
      else cells.push(cell);
    }
    flush();
  }
  // 2026/12/06 変更(曜日イベント Phase 2・棚卸しラッシュ): ラッシュの会場は入口寄りに
  // 寄せる。長さが最優先なのは従来どおりだが、同程度なら入口に近いレーンを選ぶ
  // (以前は入口から遠い順で、ベルトが迷路の奥に散らばっていた)。
  const score = (run: Warehouse102BeltRun) => {
    const mid = run.cells[Math.floor(run.cells.length / 2)]!;
    return run.cells.length * 100 - Math.hypot(mid.c, mid.r) * 2;
  };
  segments.sort((a, b) => score(b) - score(a));
  const picked: Warehouse102BeltRun[] = [];
  const usedCells = new Set<string>();
  for (const run of segments) {
    if (picked.length >= 2) break;
    if (run.cells.some((cell) => usedCells.has(`${cell.r},${cell.c}`))) continue;
    picked.push(run);
    run.cells.forEach((cell) => usedCells.add(`${cell.r},${cell.c}`));
  }
  return picked;
}

/** 102ベルトの上面高さ(帯0.08・両脇レール0.13)。共通接地へ統合する */
const WAREHOUSE102_BELT_TOP_Y = 0.08;
const WAREHOUSE102_BELT_RAIL_TOP_Y = 0.13;
function warehouse102BeltHeightAt(x: number, z: number): number {
  let best = 0;
  for (const belt of warehouse102Belts) {
    const relX = x - belt.cx;
    const relZ = z - belt.cz;
    const along = relX * belt.dx + relZ * belt.dz;
    const across = -relX * belt.dz + relZ * belt.dx;
    if (Math.abs(along) > belt.halfLen) continue;
    if (Math.abs(across) <= 1.1) best = Math.max(best, WAREHOUSE102_BELT_TOP_Y);
    else if (Math.abs(Math.abs(across) - 1.16) <= 0.09) best = Math.max(best, WAREHOUSE102_BELT_RAIL_TOP_Y);
  }
  return best;
}
if (typeof window !== 'undefined') (window as any).warehouse102BeltHeightAt = warehouse102BeltHeightAt;

/** 102ベルト矢印の端での大きさ(端で0.2、0.7内側で1) (純粋関数) */
function warehouse102ChevronEdgeScale(offset: number, halfLen: number): number {
  const edgeDist = (halfLen - 0.7) - Math.abs(offset);
  const k = Math.max(0, Math.min(1, edgeDist / 0.7));
  const eased = k * k * (3 - 2 * k);
  // 2026/12/16 修正(モーション点検ループ45): 従来は端で大きさ0.2が
  // 残り、巻き戻しの瞬間に小さな矢印が二値で跳んでいた。中間
  // (edgeDist0.35で0.6)と内側の等倍は従来どおりで、端だけ0へ寄せる
  // (ベルト速度・矢印間隔・荷物の流れは不変)。
  return 1.4 * eased - 0.4 * eased * eased;
}
if (typeof window !== 'undefined') (window as any).warehouse102ChevronEdgeScale = warehouse102ChevronEdgeScale;

function buildWarehouse102BeltVisual(belt: Warehouse102Belt): void {
  const group = new THREE.Group();
  const length = belt.halfLen * 2;
  const rubber = new THREE.MeshStandardMaterial({ color: 0x33373d, flatShading: true, roughness: 0.9 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x707880, flatShading: true, metalness: 0.35, roughness: 0.5 });
  const strip = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.07, length), rubber);
  strip.position.y = 0.045;
  group.add(strip);
  [-1.16, 1.16].forEach((side) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.13, length), railMat);
    rail.position.set(side, 0.065, 0);
    group.add(rail);
  });
  // 下流端のストッパー(荷物はここにたまる)
  const stopper = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.5, 0.25),
    new THREE.MeshStandardMaterial({ color: 0xb8563f, flatShading: true, roughness: 0.7 }),
  );
  stopper.position.set(0, 0.25, belt.travel / 2 + 0.35);
  group.add(stopper);
  // 流れを示す矢印(ベルトと一緒に流れる)
  // 2026/12/16 修正(モーション点検ループ14): 矢印間隔2.4が周回範囲を
  // 割り切らず、端で巻き戻るたび間隔が崩れてポップしていた。本数を
  // 範囲から決めて間隔を割り切り、端では大きさを落として出し入れする。
  // ベルト速度・荷物の流れは不変。矢印マテリアルは共有なので濃さは触らない。
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0xffb13b, transparent: true, opacity: 0.9 });
  const chevronRange = belt.halfLen * 2 - 1.4;
  const chevronCount = Math.max(1, Math.round(chevronRange / 2.4));
  const chevronStep = chevronRange / chevronCount;
  for (let i = 0; i < chevronCount; i++) {
    const offset = -belt.halfLen + 0.7 + i * chevronStep;
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.55, 3), arrowMat);
    arrow.rotation.x = Math.PI / 2;
    arrow.position.set(0, 0.1, offset);
    const edgeScale = warehouse102ChevronEdgeScale(offset, belt.halfLen);
    arrow.scale.set(edgeScale, edgeScale, edgeScale);
    group.add(arrow);
    belt.chevrons.push({ mesh: arrow, offset });
  }
  group.position.set(belt.cx, 0, belt.cz);
  group.rotation.y = Math.atan2(belt.dx, belt.dz);
  scene.add(group);
  stageDecorations.push(group);
}

function buildWarehouse102CargoMesh(spoiled: boolean): any {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.68, 0.95),
    new THREE.MeshStandardMaterial({ color: spoiled ? 0x93a04b : 0xa97a44, flatShading: true, roughness: 0.85 }),
  );
  body.castShadow = true;
  g.add(body);
  const tape = new THREE.Mesh(
    new THREE.BoxGeometry(0.99, 0.08, 0.3),
    new THREE.MeshStandardMaterial({ color: spoiled ? 0x7fae56 : 0xd8c49a, flatShading: true, roughness: 0.7 }),
  );
  tape.position.y = 0.36;
  g.add(tape);
  // ラベル。期限切れの荷物は緑がかっている(よく見れば分かる目印)
  const label = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.03, 0.32),
    new THREE.MeshStandardMaterial({ color: spoiled ? 0xb9d97a : 0xf3ead2, flatShading: true, roughness: 0.6 }),
  );
  label.position.set(0.18, 0.36, 0.22);
  g.add(label);
  g.rotation.y = (Math.random() - 0.5) * 0.5;
  return g;
}

/** 102荷物・出現敵のせり上がり大きさ。どちらも沈み込みが浅く
 *  荷物はscale0.55・敵はscale0.35で二値出現していたため、最初の
 *  1/4だけ包絡を掛ける(t>=0.25・終端1・出現長・判定は不変) */
function warehouse102AppearScale01(t: number, fromScale: number): number {
  const c = Math.max(0, Math.min(1, t));
  const e = 1 - Math.pow(1 - c, 3);
  const k = Math.min(1, c / 0.25);
  return Math.max(0.001,
    (fromScale + (1 - fromScale) * e) * (k * k * (3 - 2 * k)));
}

function positionWarehouse102Cargo(cargo: Warehouse102Cargo): void {
  const belt = cargo.belt;
  const appear = Math.max(0, Math.min(1, cargo.appearT));
  const appearE = 1 - Math.pow(1 - appear, 3);
  let y = 0.43 - (1 - appearE) * 0.5;
  let sc = warehouse102AppearScale01(appear, 0.55); // loop53
  if (cargo.exitT >= 0) {
    const exit = Math.max(0, Math.min(1, cargo.exitT));
    const exitEase = lateStageExitEase01(exit);
    if (cargo.exitKind === 'sort') {
      y += exitEase * 0.55; // 仕分け箱へ持ち上げられる感じ
    } else {
      y -= exitEase * 0.35; // 出荷口へ流れて沈む
    }
    sc *= Math.max(0.001, 1 - exitEase);
  }
  cargo.mesh.position.set(belt.ux + belt.dx * cargo.dist, y, belt.uz + belt.dz * cargo.dist);
  if (cargo.mesh.scale) cargo.mesh.scale.set(sc, sc, sc);
  if (cargo.interact) {
    cargo.interact.x = cargo.mesh.position.x;
    cargo.interact.z = cargo.mesh.position.z;
  }
}

function spawnWarehouse102Cargo(belt: Warehouse102Belt, kind: Warehouse102CargoKind, dist: number): void {
  const mesh = buildWarehouse102CargoMesh(kind === 'spoiled');
  const cargo: Warehouse102Cargo = {
    mesh, belt, kind, opened: false, interact: null,
    dist: Math.min(dist, Math.max(0.4, belt.travel - 1.2)),
    appearT: 0, exitT: -1, exitKind: null,
  };
  scene.add(mesh);
  stageDecorations.push(mesh);
  const it: LateStageInteractable = {
    x: 0, z: 0, radius: 2.0,
    hint: `${interactPressLabel()} 荷物を 仕分ける`,
    onUse: () => openWarehouse102SortChoice(cargo),
  };
  cargo.interact = it;
  positionWarehouse102Cargo(cargo);
  warehouse102CargoList.push(cargo);
  registerLateStageInteractable(it);
}

/** ガイド表示: ラッシュ中は残り時間とスコア、終了後は事務室への案内 */
function refreshWarehouse102RushGuide(force: boolean): void {
  const rush = warehouse102Rush;
  if (rush.state === 'running') {
    const sec = Math.max(0, Math.ceil(rush.timeLeft));
    if (!force && sec === rush.lastGuideSecond) return;
    rush.lastGuideSecond = sec;
    const mm = Math.floor(sec / 60);
    const ss = String(sec % 60).padStart(2, '0');
    setLateStageGuide(`たな卸しラッシュ！ のこり ${mm}:${ss} ／ 荷物に近づいて調べよう ／ スコア ${rush.score}（${rush.combo}れんぞく中）`);
  } else if (rush.state === 'done') {
    setLateStageGuide('倉庫：棚卸し完了！ 奥の事務室で たな卸し大佐が待っている');
  }
}

/**
 * 荷物の仕分け2択。クイズモーダル(#shrine-quiz-modal)を流用し、新しいDOMは作らない
 * (仲良し2人組のペア返事と同じ流儀)。開いている間は dialogueOpen を立てて、
 * フィールドの入力とラッシュの時計を止める。
 * 目印は荷物の見た目(緑がかったテープとラベル)で、モーダル文にも様子を書く
 * (色だけに頼らないため)。
 */
function openWarehouse102SortChoice(cargo: Warehouse102Cargo): void {
  if (cargo.opened || warehouse102Rush.state !== 'running') return;
  const modal = document.getElementById('shrine-quiz-modal');
  const titleEl = document.getElementById('shrine-quiz-title');
  const qEl = document.getElementById('shrine-quiz-question');
  const optsEl = document.getElementById('shrine-quiz-options');
  const resultEl = document.getElementById('shrine-quiz-result');
  const nextBtn = document.getElementById('btn-shrine-quiz-next');
  const gateNoEl = document.getElementById('shrine-quiz-gate-no');
  if (!modal || !titleEl || !qEl || !optsEl) return;
  warehouse102SortChoiceOpen = true;
  if (typeof dialogueOpen !== 'undefined') dialogueOpen = true;
  (window as any).dialogueOpen = true;
  if (gateNoEl) gateNoEl.innerHTML = '';
  // 2026/12/16 追加(要望): ヒントボタンは豆知識クイズ用。荷物の仕分けでは出さない
  const triviaEl = document.getElementById('shrine-quiz-trivia');
  if (triviaEl) triviaEl.style.display = 'none';
  const hintBtnEl = document.getElementById('btn-shrine-quiz-hint');
  const hintTextEl = document.getElementById('shrine-quiz-hint');
  if (hintBtnEl) hintBtnEl.style.display = 'none';
  if (hintTextEl) hintTextEl.style.display = 'none';
  titleEl.textContent = '荷物を 仕分ける';
  qEl.style.display = ''; // 周S: 回廊クイズが消した問題文表示を戻す
  if (typeof updateVillagerHint === 'function') updateVillagerHint(false);
  qEl.textContent = cargo.kind === 'spoiled'
    ? '段ボール箱。テープとラベルが 緑がかっていて、カビくさいにおいがする…… どう仕分ける？'
    : '段ボール箱。テープもラベルも きれいで、においも ふつうだ。どう仕分ける？';
  if (resultEl) resultEl.style.display = 'none';
  if (nextBtn) nextBtn.style.display = 'none';
  optsEl.style.display = 'grid';
  const escape = (typeof escapeHtml === 'function')
    ? escapeHtml
    : (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const labels = ['OKスタンプ（新鮮として通す）', '仕分け箱へ（期限切れとしてはずす）'];
  optsEl.innerHTML = labels.map((label, i) =>
    `<button class="btn quiz-option-btn" data-idx="${i}">${escape(label)}</button>`
  ).join('');
  modal.style.display = 'flex';
  optsEl.querySelectorAll('button[data-idx]').forEach((btn: any) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      modal.style.display = 'none';
      warehouse102SortChoiceOpen = false;
      if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
      (window as any).dialogueOpen = false;
      try { resolveWarehouse102Sort(cargo, idx === 0 ? 'stamp' : 'box'); } catch (_) { /* 仕分けが止まらないよう握りつぶす */ }
    }, { once: true });
  });
}

/** 仕分けの判定。正解はスコア+コンボ、間違えると専用敵が飛び出す */
function resolveWarehouse102Sort(cargo: Warehouse102Cargo, action: 'stamp' | 'box'): void {
  if (cargo.opened) return;
  cargo.opened = true;
  if (cargo.interact) cargo.interact.done = true;
  const pos = cargo.mesh && cargo.mesh.position
    ? { x: cargo.mesh.position.x, z: cargo.mesh.position.z }
    : { x: 0, z: 0 };
  cargo.exitT = 0;
  cargo.exitKind = 'sort';
  const rush = warehouse102Rush;
  const isCorrect = (cargo.kind === 'spoiled') === (action === 'box');
  rush.judged++;
  if (isCorrect) {
    rush.correct++;
    rush.combo++;
    const gained = cargo.kind === 'spoiled' ? WAREHOUSE102_SCORE_SPOILED : WAREHOUSE102_SCORE_FRESH;
    rush.score += gained;
    warehouse102Sfx('pickup');
    let msg = `⭕ 正解！ +${gained}（${rush.combo}れんぞく）`;
    if (rush.combo % WAREHOUSE102_COMBO_BONUS_EVERY === 0) {
      rush.score += WAREHOUSE102_COMBO_BONUS;
      msg = `⭕ ${rush.combo}れんぞく正解！ ボーナス込み +${gained + WAREHOUSE102_COMBO_BONUS}`;
    }
    if (typeof window.showToast === 'function') window.showToast(msg);
  } else {
    rush.combo = 0;
    warehouse102Sfx('chocoRumble');
    if (typeof window.showToast === 'function') {
      window.showToast(cargo.kind === 'spoiled'
        ? `❌ 期限切れを通してしまった！ -${WAREHOUSE102_SCORE_PASS_PENALTY}、てきも出た！`
        : '❌ 新鮮なのに仕分け箱へ……！ 中からてきが出た！');
    }
    if (cargo.kind === 'spoiled') {
      rush.score = Math.max(0, rush.score - WAREHOUSE102_SCORE_PASS_PENALTY);
    }
    const pool = lateStageEnemyIndices(lateStageTheme(102).mobNames);
    if (pool.length && typeof spawnEnemy === 'function') {
      const before = (typeof enemies !== 'undefined') ? enemies.length : 0;
      spawnEnemy(pos.x, pos.z, pool);
      const spawned = (typeof enemies !== 'undefined' && enemies.length > before) ? enemies[enemies.length - 1] : null;
      if (spawned && spawned.mesh) {
        spawned.mesh.userData._warehouse102RiseT = 0;
        spawned.mesh.userData._warehouse102BaseScale = typeof spawned.mesh.userData.baseScale === 'number' ? spawned.mesh.userData.baseScale : (spawned.mesh.scale && typeof spawned.mesh.scale.x === 'number' ? spawned.mesh.scale.x : 1);
        const sc = spawned.mesh.userData._warehouse102BaseScale
          * warehouse102AppearScale01(0, 0.35); // loop53: 出現直後はほぼ0
        spawned.mesh.scale.set(sc, sc, sc);
      }
    }
  }
  refreshWarehouse102RushGuide(true);
}

/** たまりすぎで一番下流の荷物がそのまま出荷される。期限切れだと減点 */
function shipOutWarehouse102Cargo(cargo: Warehouse102Cargo): void {
  if (cargo.opened) return;
  cargo.opened = true;
  if (cargo.interact) cargo.interact.done = true;
  cargo.exitT = 0;
  cargo.exitKind = 'ship';
  const rush = warehouse102Rush;
  rush.combo = 0;
  if (cargo.kind === 'spoiled') {
    rush.judged++;
    rush.spoiledPassed++;
    rush.score = Math.max(0, rush.score - WAREHOUSE102_SCORE_PASS_PENALTY);
    warehouse102Sfx('chocoRumble');
    if (typeof window.showToast === 'function') {
      window.showToast(`期限切れが そのまま出荷された！ -${WAREHOUSE102_SCORE_PASS_PENALTY}`);
    }
  }
}

/** 開始ベルの見た目(台+金のベル)。入口のそばに置く */
function buildWarehouse102BellMesh(): any {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, flatShading: true, roughness: 0.85 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc83d, flatShading: true, metalness: 0.55, roughness: 0.35 });
  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.0, 0.5), wood);
  stand.position.y = 0.5;
  stand.castShadow = true;
  g.add(stand);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.46, 0.52, 10), gold);
  bell.position.y = 1.28;
  bell.castShadow = true;
  g.add(bell);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), gold);
  knob.position.y = 1.6;
  g.add(knob);
  return g;
}

/** 開始ベルを鳴らしたとき: やること・時間・失敗・終了後を短く伝えてラッシュ開始 */
function startWarehouse102Rush(): void {
  if (warehouse102Rush.state !== 'idle') return;
  const begin = () => {
    // 2026/12/26修正(周CM): 会話中に場面が片付けられていたら次の場面で
    // ラッシュを始めない(104と同じ判定)。
    if (typeof lateStageMechanicNo !== 'undefined' && lateStageMechanicNo !== 102) return;
    if (warehouse102Rush.state !== 'idle') return;
    warehouse102Rush.state = 'running';
    warehouse102Rush.timeLeft = WAREHOUSE102_RUSH_DURATION;
    warehouse102Rush.spawnTimer = WAREHOUSE102_RUSH_SPAWN_INTERVAL; // 最初の1個は下で直接出す
    warehouse102Rush.lastGuideSecond = -1;
    if (warehouse102BellInteract) warehouse102BellInteract.done = true;
    spawnWarehouse102RushCargo();
    refreshWarehouse102RushGuide(true);
    if (typeof window.showToast === 'function') {
      window.showToast('荷物に近づいて調べよう！ 新鮮はOKスタンプ、緑テープは仕分け箱へ');
    }
    warehouse102Sfx('goldChest');
  };
  if (typeof window.showDialogue === 'function') {
    window.showDialogue([
      { name: 'たな卸しベル', text: 'チーン！ たな卸しラッシュ、スタート！ 制限時間は3分だよ。' },
      { name: 'たな卸しベル', text: '流れてくる荷物に近づいて調べよう。新鮮なら OKスタンプ、緑テープの期限切れは 仕分け箱へ。' },
      { name: 'たな卸しベル', text: '間違えるとてきが出る。荷物がたまりすぎると そのまま出荷されて、期限切れだと減点だよ。' },
      { name: 'たな卸しベル', text: '時間切れで終了。スコアでランクとボーナスが決まって、事務室の扉が開くよ！' },
    ], begin);
  } else {
    begin();
  }
}

/** ラッシュ中の荷物の出現。レーンが満杯なら、一番下流の荷物を出荷してから空ける */
function spawnWarehouse102RushCargo(): void {
  if (!warehouse102Belts.length) return;
  const n = warehouse102Belts.length;
  const unprocessedOn = (b: Warehouse102Belt) => warehouse102CargoList.filter(c => !c.opened && c.belt === b).length;
  let beltIdx = warehouse102Rush.nextBelt % n;
  if (unprocessedOn(warehouse102Belts[beltIdx]!) >= WAREHOUSE102_RUSH_QUEUE_MAX) {
    const other = (beltIdx + 1) % n;
    if (n > 1 && unprocessedOn(warehouse102Belts[other]!) < WAREHOUSE102_RUSH_QUEUE_MAX) {
      beltIdx = other;
    } else {
      const front = warehouse102CargoList
        .filter(c => !c.opened && c.belt === warehouse102Belts[beltIdx])
        .sort((a, b) => b.dist - a.dist)[0];
      if (front) shipOutWarehouse102Cargo(front);
    }
  }
  warehouse102Rush.nextBelt = beltIdx + 1;
  spawnWarehouse102Cargo(warehouse102Belts[beltIdx]!, warehouse102RushCargoKind(), 0.7);
}

/** ラッシュの時計が止まる場面(会話・確認・戦闘・仕分けの2択を開いている間) */
function warehouse102RushPaused(): boolean {
  if (warehouse102SortChoiceOpen) return true;
  if (typeof (window as any).dialogueOpen !== 'undefined' && (window as any).dialogueOpen) return true;
  if (typeof (window as any).confirmDialogOpen !== 'undefined' && (window as any).confirmDialogOpen) return true;
  if ((window as any).battleState) return true;
  return false;
}

function updateWarehouse102Rush(dt: number): void {
  const rush = warehouse102Rush;
  if (rush.state !== 'running' || warehouse102RushPaused()) return;
  rush.timeLeft -= dt;
  // 途中の案内: のこり1分と30秒で一度ずつ、次にやることを知らせる
  if (!rush.announcedMinute && rush.timeLeft <= 60 && rush.timeLeft > 0) {
    rush.announcedMinute = true;
    if (typeof window.showToast === 'function') window.showToast('のこり1分！ 荷物を仕分け続けよう');
  }
  if (!rush.announcedHalfMinute && rush.timeLeft <= 30 && rush.timeLeft > 0) {
    rush.announcedHalfMinute = true;
    if (typeof window.showToast === 'function') window.showToast('のこり30秒！ たまった荷物から仕分けよう');
  }
  rush.spawnTimer -= dt;
  if (rush.spawnTimer <= 0) {
    rush.spawnTimer = WAREHOUSE102_RUSH_SPAWN_INTERVAL;
    spawnWarehouse102RushCargo();
  }
  refreshWarehouse102RushGuide(false);
  if (rush.timeLeft <= 0) finishWarehouse102Rush();
}

/** スコアからランクを決める(S/A/B/C) */
function computeWarehouse102Rank(score: number): 'S' | 'A' | 'B' | 'C' {
  if (score >= 3200) return 'S';
  if (score >= 2400) return 'A';
  if (score >= 1500) return 'B';
  return 'C';
}

/** ラッシュ終了: 残った荷物を片づけ、結果と報酬を出し、事務室の扉を開く */
function finishWarehouse102Rush(): void {
  const rush = warehouse102Rush;
  if (rush.state !== 'running') return;
  rush.state = 'done';
  rush.timeLeft = 0;
  for (const cargo of warehouse102CargoList) {
    if (cargo.opened) continue;
    cargo.opened = true;
    if (cargo.interact) cargo.interact.done = true;
    cargo.exitT = 0;
    cargo.exitKind = 'ship';
  }
  const accuracy = rush.judged > 0 ? Math.round((rush.correct / rush.judged) * 100) : 100;
  const rank = computeWarehouse102Rank(rush.score);
  const rankCoins = ({ S: 300, A: 150, B: 50, C: 0 } as const)[rank];
  // 参加ボーナスは旧「棚卸し完了ボーナス」と同じ(コイン300+まんたんぐすり)。
  // ランクボーナスはフロア入場ごとに上限のある小額だけ(101のランク報酬と同じ流儀)。
  coins += 300 + rankCoins;
  if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(300 + rankCoins);
  if (typeof consumables !== 'undefined' && consumables) {
    (consumables as any).potionMax = ((consumables as any).potionMax || 0) + 1;
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem('consumable:potionMax', 'まんたんぐすり', 1, '🧪');
  }
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
  warehouse102Sfx('goldChest');
  let bestLine = '';
  if (typeof (window as any).recordWarehouseRushResult === 'function') {
    const rec = (window as any).recordWarehouseRushResult(rush.score);
    if (rec.isNewBest && rush.score > 0) bestLine = `ベストスコア更新！（${rec.best}点）`;
    else if (rec.best > 0) bestLine = `ベストスコアは ${rec.best}点`;
  }
  refreshWarehouse102RushGuide(true);
  const lines: { name: string; text: string }[] = [
    { name: '棚卸しメモ', text: `ラッシュ終了！ ${rush.judged}こ判定して ${rush.correct}こ正解（正確さ ${accuracy}%）／ スコア ${rush.score}点` },
    { name: '棚卸しメモ', text: `ランク【${rank}】！ 参加ボーナス： コイン 300まい / まんたんぐすり 1こ ＋ ランクボーナス ${rankCoins}コイン` },
  ];
  if (bestLine) lines.push({ name: '棚卸しメモ', text: bestLine });
  lines.push({ name: '棚卸しメモ', text: '事務室の扉が開いた！ 奥で たな卸し大佐が待っている' });
  if (typeof window.showDialogue === 'function') {
    window.showDialogue(lines);
  } else if (typeof window.showToast === 'function') {
    window.showToast(lines[1]!.text);
  }
  if (typeof saveGame === 'function') saveGame(false);
}

/**
 * 102: 棚卸しラッシュが終わるまで、事務室(ボス)の扉は開かない(main.ts の
 * ゲート判定から呼ばれる。村の villageGateBlocked と同じ扱い)。
 */
function warehouse102GateBlocked(): boolean {
  if (currentStageNo !== 102 || currentMapMode !== 'stage') return false;
  if (warehouse102Rush.state === 'done') return false;
  if (typeof window.showDialogue === 'function') {
    window.showDialogue(warehouse102Rush.state === 'running'
      ? [
        '事務室の扉には「棚卸し中は 立ち入り禁止」の札が かかっている。',
        { name: 'あなた', text: 'ラッシュの途中だ。のこり時間までに、ベルトの荷物に近づいて仕分けよう！' },
      ]
      : [
        '事務室の扉には「棚卸し中は 立ち入り禁止」の札が かかっている。',
        { name: 'あなた', text: '先に たな卸しラッシュを終わらせよう。入口のベルを鳴らすと、3分の仕分けが始まるよ。' },
      ]);
  }
  return true;
}
(window as any).warehouse102GateBlocked = warehouse102GateBlocked;

function setupWarehouse102Belts(grid: any[][], cols: number, rows: number, reserved: Set<string>): void {
  clearWarehouse102Belts();
  const runs = findWarehouse102BeltRuns(grid, cols, rows, reserved);
  if (!runs.length) {
    // 帯にできる通路が無い地形では、ラッシュは行わず事務室へ直行できるようにする(予備)
    warehouse102Rush.state = 'done';
    refreshWarehouse102RushGuide(true);
    return;
  }
  const startWX = cellToWorldX(0), startWZ = cellToWorldZ(0);
  const beltCellKeys = new Set<string>();
  runs.forEach((run) => {
    const first = run.cells[0]!;
    const last = run.cells[run.cells.length - 1]!;
    const a = { x: cellToWorldX(first.c), z: cellToWorldZ(first.r) };
    const b = { x: cellToWorldX(last.c), z: cellToWorldZ(last.r) };
    // 流れは入口に近い端→遠い端(奥へ進むほど運ばれる)
    const aIsUp = Math.hypot(a.x - startWX, a.z - startWZ) <= Math.hypot(b.x - startWX, b.z - startWZ);
    const up = aIsUp ? a : b;
    const down = aIsUp ? b : a;
    const span = Math.hypot(down.x - up.x, down.z - up.z);
    if (span <= 0) return;
    const belt: Warehouse102Belt = {
      cx: (up.x + down.x) / 2, cz: (up.z + down.z) / 2,
      dx: (down.x - up.x) / span, dz: (down.z - up.z) / span,
      ux: up.x, uz: up.z,
      halfLen: span / 2 + CELL * 0.45,
      travel: span,
      chevrons: [],
    };
    warehouse102Belts.push(belt);
    lateStageDriftZones.push({ x: belt.cx, z: belt.cz, dx: belt.dx, dz: belt.dz, halfLen: belt.halfLen, halfWid: 1.7 });
    run.cells.forEach((cell) => {
      reserved.add(`${cell.r},${cell.c}`);
      beltCellKeys.add(`${cell.r},${cell.c}`);
    });
    buildWarehouse102BeltVisual(belt);
  });
  // 隠し部屋はこの後に置かれるため、入口セルがベルトと重ならないよう共有する。
  (window as any).warehouse102BeltCellKeys = beltCellKeys;
  // 開始ベルを入口のそばに置く(ラッシュはここから始める)
  const bell = buildWarehouse102BellMesh();
  bell.position.set(startWX + 1.7, 0, startWZ + 1.9);
  scene.add(bell);
  stageDecorations.push(bell);
  const bellInteract: LateStageInteractable = {
    x: startWX + 1.7, z: startWZ + 1.9, radius: 2.2,
    hint: `${interactPressLabel()} ベルを鳴らして たな卸しラッシュ開始`,
    onUse: () => startWarehouse102Rush(),
  };
  warehouse102BellInteract = bellInteract;
  registerLateStageInteractable(bellInteract);
}

function updateWarehouse102Belts(dt: number): void {
  // 出現・退場・敵のせり上がりは見た目だけなので、会話中も進めて二値消失を避ける。
  // 荷物の流れ・スコア・時計は下の一時停止判定どおり止める。
  for (let i = warehouse102CargoList.length - 1; i >= 0; i--) {
    const cargo = warehouse102CargoList[i]!;
    if (cargo.appearT < 1) cargo.appearT = Math.min(1, cargo.appearT + Math.max(0, dt) / 0.45);
    if (cargo.exitT >= 0) {
      cargo.exitT = Math.min(1, cargo.exitT + Math.max(0, dt) / (cargo.exitKind === 'ship' ? 0.7 : 0.45));
      if (cargo.exitKind === 'ship') cargo.dist += WAREHOUSE102_BELT_SPEED * 1.8 * Math.max(0, dt);
      positionWarehouse102Cargo(cargo);
      if (cargo.exitT >= 1) {
        if (cargo.mesh && cargo.mesh.parent) cargo.mesh.parent.remove(cargo.mesh);
        // 2026/12/16 修正(モーション点検ループ13・横展開): 退場した荷物の
        // 形状・素材を破棄する(除去だけでは漏れていた)。
        if (cargo.mesh && typeof disposeStageGeometry === 'function') disposeStageGeometry(cargo.mesh);
        if (cargo.mesh) stageDecorations = stageDecorations.filter((d: any) => d !== cargo.mesh);
        warehouse102CargoList.splice(i, 1);
      }
    } else if (cargo.appearT < 1) {
      positionWarehouse102Cargo(cargo);
    }
  }
  if (typeof enemies !== 'undefined' && Array.isArray(enemies)) {
    for (const e of enemies) {
      const ud = e && e.mesh && e.mesh.userData;
      if (!ud || typeof ud._warehouse102RiseT !== 'number' || ud._warehouse102RiseT >= 1) continue;
      ud._warehouse102RiseT = Math.min(1, ud._warehouse102RiseT + Math.max(0, dt) / 0.55);
      const t = ud._warehouse102RiseT;
      const base = typeof ud._warehouse102BaseScale === 'number' ? ud._warehouse102BaseScale : 1;
      const sc = base * warehouse102AppearScale01(t, 0.35); // loop53
      e.mesh.scale.set(sc, sc, sc);
      e.mesh.userData.baseScale = sc; // 共通表示の毎フレーム復元に消されないように(完了でbaseへ戻る)
    }
  }
  // 会話・戦闘・仕分けの2択を開いている間は、荷物の流れも時計も止める。
  // 2026/12/15 修正(夜間点検): 矢印だけ先に進んで荷物とずれていたため、
  // 矢印の更新も一時停止判定の後へ移す。
  if (warehouse102RushPaused()) return;
  for (const belt of warehouse102Belts) {
    const range = belt.halfLen * 2 - 1.4;
    for (const ch of belt.chevrons) {
      ch.offset += WAREHOUSE102_BELT_SPEED * dt;
      if (ch.offset > belt.halfLen - 0.7) ch.offset -= range;
      ch.mesh.position.z = ch.offset;
      const edgeScale = warehouse102ChevronEdgeScale(ch.offset, belt.halfLen);
      ch.mesh.scale.set(edgeScale, edgeScale, edgeScale);
    }
  }
  // 荷物はベルトの速さで流れ、下流端で止まって後続が後ろに詰まる
  const byBelt = new Map<Warehouse102Belt, Warehouse102Cargo[]>();
  for (const cargo of warehouse102CargoList) {
    if (cargo.opened) continue;
    const arr = byBelt.get(cargo.belt) || [];
    arr.push(cargo);
    byBelt.set(cargo.belt, arr);
  }
  byBelt.forEach((list) => {
    list.sort((a, b) => b.dist - a.dist);
    let limit = list[0] ? list[0].belt.travel - 0.7 : 0;
    for (const cargo of list) {
      if (cargo.dist < limit) {
        cargo.dist = Math.min(cargo.dist + WAREHOUSE102_BELT_SPEED * dt, limit);
      }
      positionWarehouse102Cargo(cargo);
      limit = cargo.dist - 1.3;
    }
  });
  updateWarehouse102Rush(dt);
}

/* ---------------------------------------------------------
   市場の屋台モーダル(2026/12/04 追加)
   「コードで作るモーダル」の流儀。
   値引き交渉: 豆知識クイズ(getRandomQuizQuestion)に正解すると、そのフロアの間だけ半額。
   交渉は1フロア1回まで(開き直しでの稼ぎ直しを防ぐ)。
--------------------------------------------------------- */
let marketStallOpen = false;
let marketStallDiscount = false;
let marketStallHaggleUsed = false;
let marketStallQuiz: { quiz: any; answered: boolean; correct: boolean } | null = null;
// 2026/12/26追加(周CR): 開店した時点の冒険(storyFlagsの実体)。屋台・値引き
// 交渉を開いたままセーブが置き換わったら、置き換え前の値引き価格で
// 置き換え後の冒険の購入/ツケを成立させない(周CP・村の店と同系統)。
let marketStallOpenedStoryFlags: object | null = null;

const MARKET_STALL_ITEMS: Array<{ id: string; name: string; desc: string; basePrice: () => number; grant: () => string }> = [
  { id: 'potion', name: 'きずぐすり', desc: 'HPを回復する 旅の基本どうぐ', basePrice: () => POTION_PRICE,
    grant: () => { if (typeof consumables !== 'undefined') consumables.potion++; if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem('consumable:potion', 'きずぐすり', 1, '🧪'); return 'きずぐすりを 買った！'; } },
  { id: 'mpPotion', name: 'MPのくすり', desc: 'MPを回復する。とくぎを たくさん使いたい時に', basePrice: () => MP_POTION_PRICE,
    grant: () => { if (typeof consumables !== 'undefined') consumables.mpPotion++; if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem('consumable:mpPotion', 'MPのくすり', 1, '🧪'); return 'MPのくすりを 買った！'; } },
  { id: 'revive', name: 'ふっかつのくすり', desc: '倒れた仲間を ふっかつさせる お守り', basePrice: () => REVIVE_PRICE,
    grant: () => { if (typeof consumables !== 'undefined') consumables.revive++; if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem('consumable:revive', 'ふっかつのくすり', 1, '🧪'); return 'ふっかつのくすりを 買った！'; } },
  { id: 'bait', name: 'えさ ×5', desc: '釣りに使う えさ 5こセット', basePrice: () => BAIT_REFILL_PRICE,
    grant: () => { baitCount += BAIT_REFILL_AMOUNT; (window as any).baitCount = baitCount; if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem('bait', '魚のえさ', BAIT_REFILL_AMOUNT, '🪱'); return `えさを ${BAIT_REFILL_AMOUNT}こ 手に入れた！`; } },
];

function marketStallPrice(base: number): number {
  return marketStallDiscount ? Math.max(1, Math.ceil(base / 2)) : base;
}

function openMarketStallIntro(): void {
  // 2026/12/26修正(周CR): 声かけ時点の冒険を覚え、会話中にセーブが
  // 置き換わっていたら置き換え後の冒険で開店しない
  const offeredStoryFlags = (typeof storyFlags !== 'undefined') ? storyFlags : null;
  if (typeof window.showDialogue === 'function') {
    window.showDialogue([
      { name: '屋台のマカロンの精', text: 'いらっしゃい！ おかし工房の市場の屋台だよ' },
      { name: '屋台のマカロンの精', text: '旅のどうぐを売っているよ。豆知識クイズで値引き交渉もできるから、やってみてね' },
    ], () => {
      // 2026/12/25修正(周BG): 会話中に場面が切り替わっていたら次の場面で開店しない
      // 2026/12/26修正(周CM): currentStageNoは島帰還後も103のまま残るため、
      // 片付けで0に戻る lateStageMechanicNo でも判定する。
      if (typeof currentStageNo !== 'undefined' && currentStageNo !== 103) return;
      if (typeof lateStageMechanicNo !== 'undefined' && lateStageMechanicNo !== 103) return;
      if (offeredStoryFlags && (typeof storyFlags === 'undefined' || storyFlags !== offeredStoryFlags)) return;
      openMarketStallModal();
    });
  } else {
    openMarketStallModal();
  }
}

function ensureMarketStallModal(): HTMLElement {
  let modal = document.getElementById('market-stall-modal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'market-stall-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', '市場の屋台');
  // 2026/12/16 修正(モーション点検ループ43): 村の店(loop28)と同じく
  // 暗幕と屋台を不透明度の遷移で出し入れする。開閉判定・価格・
  // ラッシュの時刻と報酬は従来どおり即時確定する。
  modal.style.cssText = 'display:none; position:fixed; inset:0; z-index:60; align-items:center; justify-content:center; background:rgba(20,10,4,0.55); box-sizing:border-box; opacity:0; transition:opacity .18s ease; padding:max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));';
  modal.innerHTML = '<div id="market-stall-box" style="max-width:520px; width:min(520px, calc(100vw - 24px)); max-height:min(86dvh, calc(100dvh - 24px)); overflow-y:auto; overscroll-behavior:contain; box-sizing:border-box; background:var(--panel-bg, #fff8ee); border-radius:14px; padding:18px; box-shadow:0 10px 30px rgba(0,0,0,0.35);"></div>';
  modal.addEventListener('click', (e) => { if (e.target === modal) closeMarketStallModal(); });
  document.body.appendChild(modal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal && marketStallOpen) closeMarketStallModal();
  });
  return modal;
}

function stallEscapeHtml(s: string): string {
  return typeof (window as any).escapeHtml === 'function' ? (window as any).escapeHtml(s) : String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

function renderMarketStallModal(): void {
  const boxEl = document.getElementById('market-stall-box');
  if (!boxEl) return;
  const rows = MARKET_STALL_ITEMS.map(item => {
    const price = marketStallPrice(item.basePrice());
    // 2026/12/20修正: きずぐすり単品のツケは島・村のどうぐやと同じ上限で屋台でも使える
    // (借金中だけ屋台で買えない店差をなくす。値引き時は実売価で借金下限を判定)
    const creditRoom = (item.id === 'potion' && coins < price
      && typeof (window as any).potionCreditRoom === 'function')
      ? (window as any).potionCreditRoom((typeof consumables !== 'undefined' ? consumables.potion : 0), price) : 0;
    // 2026/12/24修正(周B): 購入後にツケ上限へ達したら残り表示を消さず上限と伝え、
    // 消耗品の所持上限99こ(島のどうぐや表示)も屋台でそろえる
    const creditExhausted = item.id === 'potion' && coins < price && creditRoom <= 0;
    const stockNow = (item.id !== 'bait' && typeof consumables !== 'undefined')
      ? (consumables as unknown as Record<string, number>)[item.id] : undefined;
    // 2026/12/24修正(周Q): えさ5こセットも購入上限99こにそろえる(島のどうぐやと同じ)
    const baitAtCap = item.id === 'bait' && typeof baitCount === 'number'
      && baitCount + BAIT_REFILL_AMOUNT > 99;
    const atCap = baitAtCap || (typeof stockNow === 'number' && stockNow >= 99);
    const ok = !atCap && (coins >= price || creditRoom > 0);
    return `<div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:8px 0; border-bottom:1px solid rgba(0,0,0,0.08);">
      <div><div style="font-weight:700;">${item.name}</div>
      <div style="font-size:0.85em; opacity:0.75;">${item.desc}${creditRoom > 0 ? `（ツケあと${creditRoom}こ）` : atCap ? '（99こまで）' : creditExhausted ? '（ツケ上限）' : ''}</div></div>
      <button type="button" class="btn" ${ok ? '' : 'disabled'} onclick="buyMarketStallItem('${item.id}')">${atCap ? (baitAtCap ? `上限99こまで（あと${Math.max(0, 99 - baitCount)}こ）` : '99こ持っているよ') : `${price} コイン${creditRoom > 0 ? '（ツケ）' : creditExhausted ? '（ツケ上限）' : ''}`}</button>
    </div>`;
  }).join('');
  let haggle = '';
  if (marketStallDiscount) {
    haggle = '<p style="color:#2e7d32; font-weight:700;">値引き交渉せいこう！ このフロアの間は 全品 半額だよ</p>';
  } else if (!marketStallHaggleUsed) {
    haggle = '<button type="button" class="btn" onclick="startMarketStallHaggle()">値引き交渉に挑戦（豆知識クイズ・1フロア1回）</button>';
  } else if (marketStallQuiz && !marketStallQuiz.answered) {
    const q = marketStallQuiz.quiz;
    haggle = `<div><p style="font-weight:700;">${stallEscapeHtml(q.question)}</p>` +
      q.options.map((opt: string) => `<button type="button" class="btn" style="display:block; width:100%; margin:4px 0;" onclick="answerMarketStallQuiz(this)">${stallEscapeHtml(opt)}</button>`).join('') + '</div>';
  } else {
    haggle = '<p style="opacity:0.75;">値引き交渉は このフロアでは おしまい。また来てね</p>';
  }
  if (marketStallQuiz && marketStallQuiz.answered) {
    const q = marketStallQuiz.quiz;
    haggle += marketStallQuiz.correct
      ? `<p style="color:#2e7d32; font-weight:700;">せいかい！「${stallEscapeHtml(q.correctTitle)}」</p>`
      : `<p>ざんねん……正解は「${stallEscapeHtml(q.correctAnswer)}」だったよ</p>`;
    if (typeof (window as any).quizContentHtml === 'function') haggle += (window as any).quizContentHtml(q.correctContent);
  }
  boxEl.innerHTML =
    '<h2 style="margin:0 0 6px;">市場の屋台</h2>' +
    `<p style="margin:0 0 8px;">店主： マカロンの精 / てもち： ${coins} コイン</p>` +
    haggle +
    `<div>${rows}</div>` +
    '<button type="button" class="btn" style="margin-top:12px;" onclick="closeMarketStallModal()">とじる</button>';
}

function marketStallReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function showMarketStallModal(modal: HTMLElement): void {
  const wasHidden = modal.style.display === 'none' || modal.style.display === '';
  modal.style.display = 'flex';
  modal.style.pointerEvents = 'auto';
  if (wasHidden && !marketStallReducedMotion()) {
    modal.style.opacity = '0';
    // 1フレーム置いて遷移を始める。閉じ直されていたら出さない。
    requestAnimationFrame(() => { if (marketStallOpen) modal.style.opacity = '1'; });
  } else {
    modal.style.opacity = '1';
  }
}

function hideMarketStallModal(modal: HTMLElement | null): void {
  if (!modal || modal.style.display === 'none') return;
  modal.style.opacity = '0';
  modal.style.pointerEvents = 'none';
  if (marketStallReducedMotion()) {
    modal.style.display = 'none';
    return;
  }
  // 消える側もフェードし、遷移後に畳む(開き直されたら畳まない)。
  // 畳む待ちは縦持ち・タブ非表示では消費しない。
  const fold = () => { if (!marketStallOpen) modal.style.display = 'none'; };
  const schedule = (window as any).scheduleHeldTimeout as
    ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
  if (typeof schedule === 'function') schedule(fold, 180);
  else setTimeout(fold, 180);
}

function openMarketStallModal(): void {
  const modal = ensureMarketStallModal();
  marketStallOpen = true;
  marketStallOpenedStoryFlags = (typeof storyFlags !== 'undefined') ? storyFlags : null;
  renderMarketStallModal();
  showMarketStallModal(modal);
}

function closeMarketStallModal(): void {
  const modal = document.getElementById('market-stall-modal');
  marketStallOpen = false;
  hideMarketStallModal(modal);
  // 2026/12/06 追加(曜日イベント Phase 4): 屋台ラッシュの途中で閉じたら、
  // 報酬なしで中断する(状態が「開いたまま走り続ける」ことのないように)。
  if (market103Rush.state === 'running') abortMarket103Rush();
}
(window as any).closeMarketStallModal = closeMarketStallModal;

function buyMarketStallItem(id: string): void {
  // 2026/12/25修正(周BG): 屋台が開いている間だけ購入を成立させる。
  // 閉店フェード中のキーボード焦点・場面遷移後の残留ボタンから買えない
  // (周AI/AZと同系統。価格・99こ上限・ツケ上限は不変)。
  if (!marketStallOpen) return;
  // 2026/12/26修正(周CR): 開店後にセーブが置き換わっていたら、置き換え前の
  // 値引き価格で置き換え後の冒険の購入/ツケを成立させず、屋台を畳む
  if (typeof marketStallOpenedStoryFlags !== 'undefined' && marketStallOpenedStoryFlags
    && typeof storyFlags !== 'undefined' && storyFlags !== marketStallOpenedStoryFlags) {
    closeMarketStallModal();
    return;
  }
  const item = MARKET_STALL_ITEMS.find(i => i.id === id);
  if (!item) return;
  const price = marketStallPrice(item.basePrice());
  const onCredit = coins < price;
  const canCredit = item.id === 'potion' && onCredit
    && typeof (window as any).potionCreditRoom === 'function'
    && (window as any).potionCreditRoom((typeof consumables !== 'undefined' ? consumables.potion : 0), price) > 0;
  // 2026/12/25修正(周AI): 99こ所持とツケ上限が重なったら、ボタン表示と
  // 同じく所持上限を理由にする(課金前に止める順序だけそろえる)
  const stockBuy = (item.id !== 'bait' && typeof consumables !== 'undefined')
    ? (consumables as unknown as Record<string, number>)[item.id] : undefined;
  if (item.id === 'bait' && typeof baitCount === 'number' && baitCount + BAIT_REFILL_AMOUNT > 99) {
    if (typeof window.showToast === 'function') window.showToast('えさは上限まで持っているよ！');
    renderMarketStallModal();
    return;
  }
  if (typeof stockBuy === 'number' && stockBuy >= 99) {
    if (typeof window.showToast === 'function') window.showToast('もう99こ持っているよ！');
    renderMarketStallModal();
    return;
  }
  if (onCredit && !canCredit) {
    if (typeof window.showToast === 'function') window.showToast(item.id === 'potion' ? 'ツケの上限に 達しているよ！' : 'コインが たりないよ！');
    return;
  }
  coins -= price;
  const message = item.grant() + (canCredit ? '（ツケ）' : '');
  if (typeof SFX !== 'undefined' && typeof SFX.coin === 'function') SFX.coin();
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
  if (typeof window.showToast === 'function') window.showToast(message);
  if (typeof saveGame === 'function') saveGame(false);
  renderMarketStallModal();
}
(window as any).buyMarketStallItem = buyMarketStallItem;

function startMarketStallHaggle(): void {
  if (!marketStallOpen) return; // 周BG: 閉店後の残留ボタンで1フロア1回を消費しない
  // 2026/12/26修正(周CR): 開店後にセーブが置き換わっていたら交渉を始めない
  if (typeof marketStallOpenedStoryFlags !== 'undefined' && marketStallOpenedStoryFlags
    && typeof storyFlags !== 'undefined' && storyFlags !== marketStallOpenedStoryFlags) {
    closeMarketStallModal();
    return;
  }
  if (marketStallHaggleUsed || marketStallDiscount) return;
  const quiz = typeof getRandomQuizQuestion === 'function' ? getRandomQuizQuestion() : null;
  if (!quiz) return;
  marketStallHaggleUsed = true;
  marketStallQuiz = { quiz, answered: false, correct: false };
  renderMarketStallModal();
}
(window as any).startMarketStallHaggle = startMarketStallHaggle;

function answerMarketStallQuiz(btn: HTMLElement): void {
  if (!marketStallOpen) return; // 周BG: 閉店後に残った選択肢で値引きを成立させない
  // 2026/12/26修正(周CR): 出題後にセーブが置き換わっていたら値引きを成立させない
  if (typeof marketStallOpenedStoryFlags !== 'undefined' && marketStallOpenedStoryFlags
    && typeof storyFlags !== 'undefined' && storyFlags !== marketStallOpenedStoryFlags) {
    closeMarketStallModal();
    return;
  }
  if (!marketStallQuiz || marketStallQuiz.answered) return;
  const chosen = btn.textContent || '';
  marketStallQuiz.answered = true;
  marketStallQuiz.correct = chosen === marketStallQuiz.quiz.correctAnswer;
  if (marketStallQuiz.correct) {
    marketStallDiscount = true;
    if (typeof SFX !== 'undefined' && typeof SFX.levelUp === 'function') SFX.levelUp();
  } else if (typeof SFX !== 'undefined' && typeof SFX.captureFail === 'function') {
    SFX.captureFail();
  }
  if (typeof saveGame === 'function') saveGame(false);
  renderMarketStallModal();
}
(window as any).answerMarketStallQuiz = answerMarketStallQuiz;

/* ---------------------------------------------------------
   市場デー「屋台ラッシュ」(2026/12/06 追加・曜日イベント Phase 4)
   設計案 event-stages-v2-proposal 2.4。水・土・日の市場デーの中身として、
   103 の屋台を「客の注文に応える時間制プレイ」に作り替えた。
   ・屋台で開始。制限時間180秒の間、客が次々に来る。注文は栄養のお題
     (「タンパク質がほしい！」など)で、並んだ3品から合うものを選んで渡す。
     品物の栄養は stomach.ts の割り当て(getNutrientOfMonsterName)と一致させる
     (学習の反復になる。テストでも照合する)。
   ・正解が続くとコンボで売上が伸びる。間違えるとコンボが切れる。
   ・途中で1回だけ、豆知識クイズの値引き交渉(既存の getRandomQuizQuestion)を
     挟む。正解すると「客足アップ」(応対の間隔が短くなり、売上が2割増し)。
   ・熱風ギミックは廃止した(configureLateStageEventMechanic で 103 にゾーンを
     置かない)。ラッシュが終わるまで大窯(ボス)の扉は開かない
     (market103GateBlocked)。終わったあとの屋台は、従来どおり買い物ができる。
   ・報酬は参加ボーナス(コイン300)+ランクボーナスのみ(売上の額そのものは
     払わない。無限稼ぎにならない形は 102 の棚卸しラッシュと同じ)。
     状態はフロア内だけに持ち、セーブに入れるのはベスト売上だけ。
--------------------------------------------------------- */
const MARKET103_RUSH_DURATION = 180;          // ラッシュの制限時間(秒)
const MARKET103_SALE_BASE = 80;               // 1回の正解の売上
const MARKET103_COMBO_BONUS_PER = 8;          // コンボ1つぶんの売上ボーナス
const MARKET103_COMBO_BONUS_CAP = 10;         // コンボボーナスが伸びる上限
const MARKET103_HAGGLE_AFTER = 6;             // 何人さばいたら値引き交渉の客が来るか
const MARKET103_FEEDBACK_SEC = 0.85;          // 応対の結果を見せる間隔(秒)
const MARKET103_FEEDBACK_SEC_BOOST = 0.5;     // 客足アップ中の間隔

type Market103Nutrient = 'protein' | 'carb' | 'fat' | 'vitamin' | 'mineral';
interface Market103MenuItem { name: string; source: string; nutrient: Market103Nutrient }
/** 屋台の品ぞろえ。source は stomach.ts の主な栄養の割り当て名(実行時に照合する) */
const MARKET103_MENU: Market103MenuItem[] = [
  { name: 'さけにぎり', source: 'さけにぎり坊や', nutrient: 'protein' },
  { name: 'からあげ', source: 'ニワトリ番長', nutrient: 'protein' },
  { name: 'ハンバーグ', source: 'ハンバーグ小僧', nutrient: 'protein' },
  { name: 'するめん', source: 'するめん', nutrient: 'protein' },
  { name: 'クロワッサン', source: 'くるくるクロワッサン', nutrient: 'carb' },
  { name: 'メロンパン', source: 'メロンパンぼうや', nutrient: 'carb' },
  { name: 'あんぱん', source: 'あんぱん地蔵', nutrient: 'carb' },
  { name: 'キャンディ', source: 'キャンディツイスト', nutrient: 'carb' },
  { name: 'チョコ', source: 'チョコドロップ', nutrient: 'fat' },
  { name: 'ドーナツ', source: 'ドーナツリング', nutrient: 'fat' },
  { name: 'シュークリーム', source: 'シュークリームぼうず', nutrient: 'fat' },
  { name: 'ソフトクリーム', source: 'ソフトクリームの精', nutrient: 'fat' },
  { name: '梅干し', source: '梅干しの精', nutrient: 'vitamin' },
  { name: '干し柿', source: '干し柿ゴーレム', nutrient: 'vitamin' },
  { name: 'ぶどう', source: 'ぶどう妖精トリオ', nutrient: 'vitamin' },
  { name: 'えびフライ', source: 'えびフライ兵士', nutrient: 'mineral' },
  { name: 'いくら', source: 'いくらの大群', nutrient: 'mineral' },
  { name: 'うに', source: 'うに大王', nutrient: 'mineral' },
];
const MARKET103_NUTRIENT_ORDER: Market103Nutrient[] = ['protein', 'carb', 'fat', 'vitamin', 'mineral'];
const MARKET103_REQUEST_LINES: Record<Market103Nutrient, string> = {
  protein: 'たんぱく質が ほしい！ 力がつくものを ちょうだい',
  carb: '炭水化物が ほしい！ おなかに たまるものが いいな',
  fat: '脂質が ほしい！ こってり甘いもの、ある？',
  vitamin: 'ビタミンが ほしい！ さっぱりしたものを ちょうだい',
  mineral: 'ミネラルが ほしい！ 海の幸が 食べたいな',
};
const MARKET103_CUSTOMER_LABELS = ['旅のひと', '村のこども', 'くいしんぼう', '行商人', 'お散歩中の精', '船のり', 'お菓子好きの村人'];

/** 品物の栄養を stomach.ts の割り当てで引く(無ければ品ぞろえ表の値を使う) */
function market103ItemNutrient(item: Market103MenuItem): Market103Nutrient {
  const fn = (window as any).getNutrientOfMonsterName;
  const n = typeof fn === 'function' ? fn(item.source) : null;
  return (n as Market103Nutrient) || item.nutrient;
}

interface Market103Customer {
  label: string;
  nutrient: Market103Nutrient;
  items: Market103MenuItem[];
}
type Market103RushState = 'idle' | 'running' | 'done';
interface Market103Rush {
  state: Market103RushState;
  timeLeft: number;
  sales: number;
  combo: number;
  bestCombo: number;
  served: number;       // 応対した客の数(値引き交渉の客も含む)
  correct: number;
  phase: 'choice' | 'feedback';
  phaseTimer: number;
  current: Market103Customer | null;
  quiz: any | null;     // 出題中の豆知識クイズ(値引き交渉の客)
  haggleUsed: boolean;
  crowdBoost: boolean;  // 値引き交渉に成功して客足が増えている
  feedback: string;
  lastGuideSecond: number;
  lastRenderSecond: number;
}
function freshMarket103Rush(): Market103Rush {
  return {
    state: 'idle', timeLeft: 0, sales: 0, combo: 0, bestCombo: 0,
    served: 0, correct: 0, phase: 'choice', phaseTimer: 0,
    current: null, quiz: null, haggleUsed: false, crowdBoost: false,
    feedback: '', lastGuideSecond: -1, lastRenderSecond: -1,
  };
}
let market103Rush: Market103Rush = freshMarket103Rush();
let marketStallInteract: LateStageInteractable | null = null;
let marketStallVendor: any = null;
let marketStallVendorBaseY = 0;
let marketStallVendorBaseScale = 1;

/** 屋台店主(マカロンの精)の待機上下動・呼吸。環境時計基準で位相が跳ばない */
function updateMarketStallVendorIdle(): void {
  const vendor = marketStallVendor;
  if (!vendor) return;
  const envSec = (typeof (window as any).fieldEnvTimeSec === 'function')
    ? (window as any).fieldEnvTimeSec() : 0;
  const bob = Math.sin(envSec * 2.2);
  vendor.position.y = marketStallVendorBaseY + bob * 0.06;
  if (vendor.scale) {
    const breathe = 1 + Math.sin(envSec * 2.2 + 0.6) * 0.03;
    vendor.scale.set(
      marketStallVendorBaseScale / Math.sqrt(breathe),
      marketStallVendorBaseScale * breathe,
      marketStallVendorBaseScale / Math.sqrt(breathe),
    );
  }
}

function clearMarket103Rush(): void {
  // 2026/12/25修正(周BG): ラッシュ中だけでなく買い物中(state=done)・
  // 交渉クイズ中でも場面片付けで屋台を畳む。以前は買い物モーダルと
  // 割引・クイズが次の場面に残り、そのまま購入・値引きが成立していた。
  if (market103Rush.state === 'running' || marketStallOpen) {
    const modal = document.getElementById('market-stall-modal');
    // 場面の片付けでは即時に畳む。次回開くときに一瞬見えないよう
    // 不透明度と入力受付も閉じた姿勢へ戻す。
    if (modal) {
      modal.style.display = 'none';
      modal.style.opacity = '0';
      modal.style.pointerEvents = 'none';
    }
    marketStallOpen = false;
    if (market103Rush.state === 'running') market103SetDialogueOpen(false);
  }
  marketStallDiscount = false;
  marketStallHaggleUsed = false;
  marketStallQuiz = null;
  marketStallOpenedStoryFlags = null;
  market103Rush = freshMarket103Rush();
  marketStallInteract = null;
  marketStallVendor = null;
}

/**
 * 2026/12/26修正(周CR): セーブ競合控え復元・ファイル読み込みで冒険が
 * 置き換わったら、置き換え前の屋台(値引き・交渉クイズ・ラッシュ完了)を
 * 畳む。屋台を開いたまま復元すると、置き換え前の値引き価格で置き換え後の
 * 冒険の購入/ツケが成立し、ラッシュ完了の持ち越しで買い物と大窯の門まで
 * 開いていた。ラッシュ中は通常の閉店経路で報酬なし中断になる。
 * 価格・値引き率・ツケ上限・購入上限・解放条件・セーブ形式は変えない。
 */
function resetMarketStallForSaveRestore(): void {
  if (!marketStallOpen && !marketStallDiscount && !marketStallHaggleUsed
    && !marketStallQuiz && market103Rush.state === 'idle') return;
  if (marketStallOpen) closeMarketStallModal();
  marketStallDiscount = false;
  marketStallHaggleUsed = false;
  marketStallQuiz = null;
  marketStallOpenedStoryFlags = null;
  market103Rush = freshMarket103Rush();
  refreshMarket103RushGuide(true);
  if (typeof lateStageMechanicNo !== 'undefined' && lateStageMechanicNo === 103
    && typeof setLateStageGuide === 'function') {
    setLateStageGuide(lateStageTheme(103).floorGuide);
  }
}
(window as any).resetMarketStallForSaveRestore = resetMarketStallForSaveRestore;

function market103SetDialogueOpen(open: boolean): void {
  if (typeof dialogueOpen !== 'undefined') dialogueOpen = open;
  (window as any).dialogueOpen = open;
}

function market103Sfx(name: string): void {
  const sfx = (window as any).SFX;
  if (sfx && typeof sfx[name] === 'function') sfx[name]();
}

/** ガイド表示と屋台のヒントを、ラッシュの状態に合わせて更新する */
function refreshMarket103RushGuide(force: boolean): void {
  const rush = market103Rush;
  if (marketStallInteract) {
    marketStallInteract.hint = rush.state === 'done'
      ? `${interactPressLabel()} 屋台で かいもの`
      : `${interactPressLabel()} 屋台で 屋台ラッシュをはじめる`;
  }
  if (rush.state === 'running') {
    const sec = Math.max(0, Math.ceil(rush.timeLeft));
    if (!force && sec === rush.lastGuideSecond) return;
    rush.lastGuideSecond = sec;
    const mm = Math.floor(sec / 60);
    const ss = String(sec % 60).padStart(2, '0');
    setLateStageGuide(`屋台ラッシュ！ のこり ${mm}:${ss} ／ 売上 ${rush.sales}コイン（${rush.combo}れんぞく中）`);
  } else if (rush.state === 'done') {
    setLateStageGuide('市場：屋台ラッシュ完了！ 大窯で 元帥が待っている');
  }
}

/** 屋台を調べたとき(ラッシュ前): ルールを2行だけ伝えてラッシュ開始 */
function openMarket103RushIntro(): void {
  if (market103Rush.state !== 'idle') return;
  // 2026/12/26修正(周DR): 声かけ時点の冒険を覚え、会話中にセーブが
  // 置き換わっていたら置き換え後の冒険でラッシュを始めない
  // (買い物屋台の声かけ周CRと統一。報酬・解放条件は不変)。
  const offeredStoryFlags = (typeof storyFlags !== 'undefined') ? storyFlags : null;
  // 2026/12/25修正(周BG): 会話中に場面が切り替わっていたら次の場面で始めない
  const begin = () => {
    if (typeof currentStageNo !== 'undefined' && currentStageNo !== 103) return;
    // 2026/12/26修正(周CM): 島帰還後もcurrentStageNoは103のままのため、
    // 片付けで0に戻る lateStageMechanicNo でも判定する。
    if (typeof lateStageMechanicNo !== 'undefined' && lateStageMechanicNo !== 103) return;
    if (offeredStoryFlags && (typeof storyFlags === 'undefined' || storyFlags !== offeredStoryFlags)) return;
    beginMarket103Rush();
  };
  if (typeof window.showDialogue === 'function') {
    window.showDialogue([
      { name: '屋台のマカロンの精', text: '今日は市場デー！ 「屋台ラッシュ」の時間だよ' },
      { name: '屋台のマカロンの精', text: '客の注文（栄養）に合う品を渡そう。正解が続くとコンボで売上が伸びる。3分のあいだに、できるだけ売ってみて！' },
    ], begin);
  } else {
    begin();
  }
}

function beginMarket103Rush(): void {
  if (market103Rush.state !== 'idle') return;
  market103Rush.state = 'running';
  market103Rush.timeLeft = MARKET103_RUSH_DURATION;
  market103Rush.lastGuideSecond = -1;
  market103Rush.lastRenderSecond = -1;
  const modal = ensureMarketStallModal();
  marketStallOpen = true;
  marketStallOpenedStoryFlags = (typeof storyFlags !== 'undefined') ? storyFlags : null;
  showMarketStallModal(modal);
  market103SetDialogueOpen(true); // ラッシュ中はフィールドの入力・接触を止める(102の2択と同じ流儀)
  nextMarket103Customer();
  renderMarket103Rush();
  refreshMarket103RushGuide(true);
  market103Sfx('goldChest');
}

/** つぎの客を決める。規定数さばいたら、1回だけ値引き交渉の客が来る */
function nextMarket103Customer(): void {
  const rush = market103Rush;
  rush.phase = 'choice';
  rush.phaseTimer = 0;
  if (!rush.haggleUsed && rush.served >= MARKET103_HAGGLE_AFTER) {
    const quiz = typeof getRandomQuizQuestion === 'function' ? getRandomQuizQuestion() : null;
    if (quiz) {
      rush.quiz = quiz;
      rush.current = null;
      return;
    }
    rush.haggleUsed = true; // クイズが引けない環境では交渉自体を諦める(通常の客に進む)
  }
  rush.quiz = null;
  const nutrient = MARKET103_NUTRIENT_ORDER[Math.floor(Math.random() * MARKET103_NUTRIENT_ORDER.length)]!;
  const rightPool = MARKET103_MENU.filter((item) => market103ItemNutrient(item) === nutrient);
  const wrongPool = MARKET103_MENU.filter((item) => market103ItemNutrient(item) !== nutrient);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)]!;
  const items: Market103MenuItem[] = [pick(rightPool)];
  const wrongNutrients = new Set<Market103Nutrient>();
  while (items.length < 3 && wrongPool.length) {
    const candidate = pick(wrongPool);
    const n = market103ItemNutrient(candidate);
    if (items.includes(candidate) || wrongNutrients.has(n)) continue;
    wrongNutrients.add(n);
    items.push(candidate);
  }
  // 並びを入れ替える(正解の位置が固定にならないように)
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  rush.current = {
    label: pick(MARKET103_CUSTOMER_LABELS),
    nutrient,
    items,
  };
}

/** ラッシュ中の屋台モーダルの中身(客の注文・品物のボタン・結果表示) */
function renderMarket103Rush(): void {
  const boxEl = document.getElementById('market-stall-box');
  if (!boxEl) return;
  const rush = market103Rush;
  const sec = Math.max(0, Math.ceil(rush.timeLeft));
  rush.lastRenderSecond = sec;
  const mm = Math.floor(sec / 60);
  const ss = String(sec % 60).padStart(2, '0');
  let body = '';
  if (rush.quiz) {
    const q = rush.quiz;
    body = `<p style="font-weight:700;">🧾 値引き交渉のお客さん！ クイズに正解すると 客足が増えるよ</p>` +
      `<p style="font-weight:700;">${stallEscapeHtml(q.question)}</p>` +
      q.options.map((opt: string, i: number) =>
        `<button type="button" class="btn" style="display:block; width:100%; margin:4px 0;" onclick="answerMarket103RushQuiz(${i})">${stallEscapeHtml(opt)}</button>`).join('');
  } else if (rush.phase === 'feedback') {
    body = `<p style="font-weight:700; font-size:1.1em;">${stallEscapeHtml(rush.feedback)}</p>` +
      '<p style="opacity:0.75;">つぎのお客さんが 来るよ……</p>';
  } else if (rush.current) {
    const c = rush.current;
    body = `<p style="font-weight:700;">🧑 ${stallEscapeHtml(c.label)} の注文</p>` +
      `<p style="font-size:1.1em;">「${stallEscapeHtml(MARKET103_REQUEST_LINES[c.nutrient])}」</p>` +
      c.items.map((item, i) =>
        `<button type="button" class="btn" style="display:block; width:100%; margin:4px 0;" onclick="serveMarket103Item(${i})">${stallEscapeHtml(item.name)} を渡す</button>`).join('');
  }
  boxEl.innerHTML =
    '<h2 style="margin:0 0 6px;">屋台ラッシュ</h2>' +
    `<p style="margin:0 0 8px;">のこり ${mm}:${ss} / 売上 ${rush.sales}コイン / ${rush.combo}れんぞく中${rush.crowdBoost ? '　/　客足アップ中！' : ''}</p>` +
    body +
    '<button type="button" class="btn" style="margin-top:12px;" onclick="closeMarketStallModal()">やめる（報酬なし）</button>';
}

/** 品物を渡す。正解は売上+コンボ、間違えるとコンボが切れる */
function serveMarket103Item(idx: number): void {
  const rush = market103Rush;
  // 周BG: モーダルを閉じている間は時計が止まるため、残留ボタンで売上だけ進めない
  if (!marketStallOpen) return;
  // 2026/12/26修正(周DR): 開始後にセーブが置き換わっていたら、置き換え前の
  // ラッシュの売上・応対を置き換え後の冒険で進めず、屋台を畳む
  // (買い物・値引き交渉周CRと統一)。
  if (typeof marketStallOpenedStoryFlags !== 'undefined' && marketStallOpenedStoryFlags
    && typeof storyFlags !== 'undefined' && storyFlags !== marketStallOpenedStoryFlags) {
    closeMarketStallModal();
    return;
  }
  if (rush.state !== 'running' || rush.phase !== 'choice' || rush.quiz || !rush.current) return;
  const item = rush.current.items[idx];
  if (!item) return;
  const actual = market103ItemNutrient(item);
  rush.served++;
  if (actual === rush.current.nutrient) {
    rush.correct++;
    const gained = Math.round(
      (MARKET103_SALE_BASE + Math.min(rush.combo, MARKET103_COMBO_BONUS_CAP) * MARKET103_COMBO_BONUS_PER)
      * (rush.crowdBoost ? 1.2 : 1),
    );
    rush.sales += gained;
    rush.combo++;
    rush.bestCombo = Math.max(rush.bestCombo, rush.combo);
    rush.feedback = `⭕ ${item.name}を渡した！ +${gained}コイン（${rush.combo}れんぞく）`;
    market103Sfx('pickup');
  } else {
    rush.combo = 0;
    const names = (typeof NUTRIENT_NAMES !== 'undefined') ? NUTRIENT_NAMES : null;
    rush.feedback = `❌ ${item.name}は ${names ? names[actual] : actual} の品だった……。お客さんは帰ってしまった`;
    market103Sfx('captureFail');
  }
  rush.phase = 'feedback';
  rush.phaseTimer = rush.crowdBoost ? MARKET103_FEEDBACK_SEC_BOOST : MARKET103_FEEDBACK_SEC;
  renderMarket103Rush();
  refreshMarket103RushGuide(true);
}
(window as any).serveMarket103Item = serveMarket103Item;

/** 値引き交渉のクイズに答える。正解で客足アップ(間隔短縮+売上2割増し) */
function answerMarket103RushQuiz(idx: number): void {
  const rush = market103Rush;
  if (!marketStallOpen) return; // 周BG: 閉じた後の残留選択肢で客足アップを成立させない
  // 2026/12/26修正(周DR): 出題後にセーブが置き換わっていたら客足アップを成立させない
  if (typeof marketStallOpenedStoryFlags !== 'undefined' && marketStallOpenedStoryFlags
    && typeof storyFlags !== 'undefined' && storyFlags !== marketStallOpenedStoryFlags) {
    closeMarketStallModal();
    return;
  }
  if (rush.state !== 'running' || !rush.quiz) return;
  const q = rush.quiz;
  const chosen = q.options[idx];
  rush.haggleUsed = true;
  rush.quiz = null;
  rush.served++;
  if (chosen === q.correctAnswer) {
    rush.crowdBoost = true;
    rush.feedback = `⭕ せいかい！「${q.correctTitle}」値引き交渉せいこうで、客足が増えた！`;
    market103Sfx('levelUp');
  } else {
    rush.feedback = `❌ ざんねん……正解は「${q.correctAnswer}」だったよ`;
    market103Sfx('captureFail');
  }
  rush.phase = 'feedback';
  rush.phaseTimer = 1.1; // クイズの答えは少し長めに見せる
  renderMarket103Rush();
  refreshMarket103RushGuide(true);
}
(window as any).answerMarket103RushQuiz = answerMarket103RushQuiz;

/** ラッシュの時計が止まる場面(戦闘・確認ダイアログ・モーダルを閉じている間) */
function market103RushPaused(): boolean {
  if ((window as any).battleState) return true;
  if (typeof (window as any).confirmDialogOpen !== 'undefined' && (window as any).confirmDialogOpen) return true;
  const modal = document.getElementById('market-stall-modal');
  if (!modal || modal.style.display !== 'flex') return true;
  return false;
}

/**
 * 屋台ラッシュの時計だけを進める入口 (2026/12/16 モーション点検ループ11)。
 * 屋台モーダル表示中はフィールド時間を止めるが、ラッシュの制限時間は
 * モーダル中も進める設計のため、main.ts の操作停止分岐からこれだけ呼ぶ。
 * 戦闘・確認ダイアログ・モーダルを閉じている間は market103RushPaused が止める。
 */
function updateMarket103RushClock(dt: number): void {
  if (lateStageMechanicNo === 103) updateMarket103Rush(dt);
}
(window as any).updateMarket103RushClock = updateMarket103RushClock;

function updateMarket103Rush(dt: number): void {
  const rush = market103Rush;
  if (rush.state !== 'running' || market103RushPaused()) return;
  rush.timeLeft -= dt;
  if (rush.phase === 'feedback') {
    rush.phaseTimer -= dt;
    if (rush.phaseTimer <= 0) {
      nextMarket103Customer();
      renderMarket103Rush();
    }
  }
  // モーダルの残り時間表示は、秒が変わったときだけ描き直す
  if (Math.max(0, Math.ceil(rush.timeLeft)) !== rush.lastRenderSecond && rush.phase === 'choice') {
    renderMarket103Rush();
  }
  refreshMarket103RushGuide(false);
  if (rush.timeLeft <= 0) finishMarket103Rush();
}

/** 売上からランクを決める(S/A/B/C) */
function computeMarket103Rank(sales: number): 'S' | 'A' | 'B' | 'C' {
  if (sales >= 5000) return 'S';
  if (sales >= 3800) return 'A';
  if (sales >= 2500) return 'B';
  return 'C';
}
(window as any).computeMarket103Rank = computeMarket103Rank;

/** ラッシュ終了: 結果と報酬を出し、大窯の扉を開く */
function finishMarket103Rush(): void {
  const rush = market103Rush;
  if (rush.state !== 'running') return;
  rush.state = 'done';
  rush.timeLeft = 0;
  rush.current = null;
  rush.quiz = null;
  closeMarketStallModal(); // state は done なので中断扱いにはならない
  market103SetDialogueOpen(false); // 結果の会話は showDialogue 側が改めて管理する
  const rank = computeMarket103Rank(rush.sales);
  const rankCoins = ({ S: 300, A: 150, B: 50, C: 0 } as const)[rank];
  // 参加ボーナス+ランクボーナスのみ払う(売上そのものは払わない。102と同じ流儀)
  coins += 300 + rankCoins;
  if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(300 + rankCoins);
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
  market103Sfx('goldChest');
  let bestLine = '';
  if (typeof (window as any).recordMarketRushResult === 'function') {
    const rec = (window as any).recordMarketRushResult(rush.sales);
    if (rec.isNewBest && rush.sales > 0) bestLine = `ベスト売上更新！（${rec.best}コイン）`;
    else if (rec.best > 0) bestLine = `ベスト売上は ${rec.best}コイン`;
  }
  refreshMarket103RushGuide(true);
  const lines: { name: string; text: string }[] = [
    { name: '屋台のマカロンの精', text: `閉店！ ${rush.served}人に 応対して ${rush.correct}人 正解 ／ 売上 ${rush.sales}コイン（最高 ${rush.bestCombo}れんぞく）` },
    { name: '屋台のマカロンの精', text: `ランク【${rank}】！ 参加ボーナス： コイン 300まい ＋ ランクボーナス ${rankCoins}コイン` },
  ];
  if (bestLine) lines.push({ name: '屋台のマカロンの精', text: bestLine });
  lines.push({ name: '屋台のマカロンの精', text: '大窯の扉が開いた！ 奥で 元帥が待っているよ' });
  if (typeof window.showDialogue === 'function') {
    window.showDialogue(lines);
  } else if (typeof window.showToast === 'function') {
    window.showToast(lines[1]!.text);
  }
  if (typeof saveGame === 'function') saveGame(false);
}

/** ラッシュを途中でやめる(報酬なし)。屋台はまた挑戦できる */
function abortMarket103Rush(): void {
  const rush = market103Rush;
  if (rush.state !== 'running') return;
  rush.state = 'idle';
  rush.timeLeft = 0;
  rush.current = null;
  rush.quiz = null;
  market103SetDialogueOpen(false);
  refreshMarket103RushGuide(true);
  setLateStageGuide(lateStageTheme(103).floorGuide);
  if (typeof window.showToast === 'function') window.showToast('屋台ラッシュを やめた');
}

/**
 * 103: 屋台ラッシュが終わるまで、大窯(ボス)の扉は開かない(main.ts の
 * ゲート判定から呼ばれる。102の warehouse102GateBlocked と同じ扱い)。
 */
function market103GateBlocked(): boolean {
  if (currentStageNo !== 103 || currentMapMode !== 'stage') return false;
  if (market103Rush.state === 'done') return false;
  if (typeof window.showDialogue === 'function') {
    window.showDialogue(market103Rush.state === 'running'
      ? [
        '大窯の扉には「屋台ラッシュ中は 立ち入り禁止」の札が かかっている。',
        { name: 'あなた', text: 'ラッシュの途中だ。屋台で 客をさばききろう！' },
      ]
      : [
        '大窯の扉には「屋台ラッシュ中は 立ち入り禁止」の札が かかっている。',
        { name: 'あなた', text: '先に 屋台ラッシュを 終わらせよう。市場の屋台で 始まるよ。' },
      ]);
  }
  return true;
}
(window as any).market103GateBlocked = market103GateBlocked;


/* ---------------------------------------------------------
   飾り・小物の当たり判定 (2026/11/25 追加)
   以前は岩・キノコ・Kenney小物のどれも当たり判定が無く、すり抜けられた。
   見た目の大きさ(バウンディングボックス)から丸い当たり判定を作り、maze-generate.ts の addSafePropObstacles で
   「通路をふさがない・どこにも行けなくならない」ことを確かめてから足す(足せない飾りは見た目だけ)。
--------------------------------------------------------- */
/** これより低い飾り(パン・パイ・線路など)は、歩いて越える扱いで当たり判定をつけない */
const PROP_OBSTACLE_MIN_HEIGHT = 0.45;
/** 見た目の大きさに対する当たり判定の大きさ(少し小さめにして、角に引っかかりにくくする) */
const PROP_OBSTACLE_SHRINK = 0.8;
/** 1つの飾りの当たり判定の半径の上限(巨大な飾りで通路をふさがない) */
const PROP_OBSTACLE_MAX_RADIUS = 1.0;
/** どんな飾りを置いても行けなくならないようにしたい地点。ステージを作るたびに作り直す(先頭は出発点) */
let eventPropKeyPoints: { x: number; z: number }[] = [];

/** 飾り1つ分の丸い当たり判定の候補。細長いものは、長い向きに丸を並べる(最大3つ) */
function propObstacleCandidates(obj: any): { x: number; z: number; r: number }[] {
  if (!obj || typeof THREE === 'undefined') return [];
  obj.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(obj);
  if (box.isEmpty()) return [];
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  if (size.y < PROP_OBSTACLE_MIN_HEIGHT) return [];
  const wx = size.x * PROP_OBSTACLE_SHRINK, wz = size.z * PROP_OBSTACLE_SHRINK;
  const r = Math.min(PROP_OBSTACLE_MAX_RADIUS, Math.max(0.25, Math.min(wx, wz) / 2));
  const longAlongX = wx >= wz;
  const longLen = Math.max(wx, wz);
  const count = Math.min(3, Math.max(1, Math.round(longLen / (r * 2))));
  const out: { x: number; z: number; r: number }[] = [];
  for (let k = 0; k < count; k++) {
    const t = count === 1 ? 0 : (k / (count - 1) - 0.5) * Math.max(0, longLen - r * 2);
    out.push({ x: center.x + (longAlongX ? t : 0), z: center.z + (longAlongX ? 0 : t), r });
  }
  return out;
}

/** 飾りの一覧に、安全確認つきで当たり判定を足す */
function addPropObstaclesFor(objects: any[]): void {
  if (typeof addSafePropObstacles !== 'function') return;
  const candidates: { x: number; z: number; r: number }[] = [];
  objects.forEach((obj) => propObstacleCandidates(obj).forEach((c) => candidates.push(c)));
  if (candidates.length) addSafePropObstacles(candidates, eventPropKeyPoints);
}

function loadEventKenneyModel(stageNo: number, file: string, target: number, fit: EventKenneyFit = 'height'): Promise<any | null> {
  const key = `${stageNo}/${file}|${fit}:${target}`;
  if (eventKenneyCache[key]) return eventKenneyCache[key];
  // 同期的に失敗してもキャッシュへ入れる前に消してしまわないよう、
  // 先に約束をキャッシュへ入れてから読み込みを始める。
  let resolveLoad: (value: any | null) => void = () => {};
  const loadPromise = new Promise<any | null>((resolve) => { resolveLoad = resolve; });
  eventKenneyCache[key] = loadPromise;
  {
    const resolve = resolveLoad;
    if (!eventKenneyLoader) { delete eventKenneyCache[key]; resolve(null); return loadPromise; }
    const url = `images/models/events/${stageNo}/${file}`;
    const fail = (err: any, label = '読み込み失敗') => {
      // 失敗を黙って握りつぶさず原因をコンソールへ。失敗した結果は覚えず、次の入場でやり直せるようにする
      console.warn(`[event-kenney] ${label}： ${url}`, err);
      delete eventKenneyCache[key];
      resolve(null);
    };
    try {
    eventKenneyLoader.load(url, (result: any) => {
      // 2026/12/18 修正(GLB読み込み失敗点検): 読み込み後の処理に失敗しても
      // (成功後の整形・scene の無い壊れた成功応答)、未処理の例外で固まらず
      // 約束を固めず、従来の床・装飾なしで続けて次回やり直せるようにする。
      try {
      const root = result?.scene || result?.scenes?.[0];
      if (!root) { fail(new Error('scene missing'), '読み込み後の処理に失敗'); return; }
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      let fitScale = 1;
      if (fit === 'height' && size.y > 0.001 && target > 0) fitScale = target / size.y;
      else if (fit === 'max' && target > 0) {
        const longest = Math.max(size.x, size.y, size.z);
        if (longest > 0.001) fitScale = target / longest;
      }
      root.scale.setScalar(fitScale);
      // 中心(x,z)と足元(y)をそろえる補正は root の中に閉じ込め、外側の pivot は置く側が自由に動かせるようにする
      // (以前は補正が root.position に入っていて、配置時の position.set() で消えていた)
      root.position.x -= center.x * fitScale;
      root.position.z -= center.z * fitScale;
      root.position.y -= box.min.y * fitScale;
      root.traverse((child: any) => {
        if (!child.isMesh) return;
        child.castShadow = true;
        child.receiveShadow = true;
        if (!child.material) return;
        child.material = Array.isArray(child.material)
          ? child.material.map((mat: any) => mat.clone ? mat.clone() : mat)
          : (child.material.clone ? child.material.clone() : child.material);
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        materials.forEach((mat: any) => {
          if (mat && typeof mat.metalness === 'number') mat.metalness = Math.min(mat.metalness, 0.08);
          if (mat && typeof mat.roughness === 'number') mat.roughness = Math.max(mat.roughness, 0.72);
        });
      });
      const pivot = new THREE.Group();
      pivot.name = `kenney-event-${stageNo}-${file}`;
      pivot.add(root);
      resolve(pivot);
      } catch (err) { fail(err, '読み込み後の処理に失敗'); }
    }, undefined, (err: any) => { fail(err); });
    } catch (err) { fail(err, '読み込み開始に失敗'); }
  }
  return loadPromise;
}

function cloneEventKenneyModel(source: any): any {
  const clone = source.clone(true);
  clone.traverse((child: any) => {
    if (!child.isMesh || !child.material) return;
    child.material = Array.isArray(child.material)
      ? child.material.map((mat: any) => mat.clone ? mat.clone() : mat)
      : (child.material.clone ? child.material.clone() : child.material);
  });
  return clone;
}

function fitEventKenneyFootprint(model: any, width: number, depth: number): void {
  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  if (size.x > 0.001) model.scale.x *= width / size.x;
  if (size.z > 0.001) model.scale.z *= depth / size.z;
}

function addEventKenneyProp(parent: any, stageNo: number, file: string, target: number, x: number, z: number, scale = 1, rotation = 0, fit: EventKenneyFit = 'max'): void {
  loadEventKenneyModel(stageNo, file, target, fit).then((source) => {
    if (!source || !parent.parent) return;
    const model = cloneEventKenneyModel(source);
    model.position.set(x, 0, z);
    model.rotation.y = rotation;
    model.scale.multiplyScalar(scale);
    parent.add(model);
    addPropObstaclesFor([model]); // 読み込みは非同期。置いたあとで、通路をふさがない場合だけ当たり判定をつける
  }).catch(() => { /* 装飾なしで続ける */ });
}

function addEventKenneyMazeWall(parent: any, x: number, z: number, horizontal: boolean): void {
  loadEventKenneyModel(102, 'wall-low.glb', 0, 'native').then((source) => {
    if (!source || !parent) return;
    const model = cloneEventKenneyModel(source);
    // wall-low は元が 厚み0.1 × 高さ1.2 × 長さ2.0(長手がローカルZ)。
    // 縦横を別々の倍率で伸ばすと形がゆがむので、長さが1マス(CELL)になる一様スケールだけで合わせる。
    // 既存の当たり判定は変えず、Kenney外観だけを重ねる。
    model.scale.setScalar(CELL / 2);
    model.rotation.y = horizontal ? Math.PI / 2 : 0;
    model.position.set(x, 0, z);
    parent.add(model);
  }).catch(() => { /* 従来の壁のまま続ける */ });
}

function spawnEventKenneyMazeWalls(parent: any, grid: any[][], cols: number, rows: number): void {
  if (!grid || cols <= 0 || rows <= 0) return;
  // 2026/12/05 追加(描画削減): グリッドの内壁は隣り合う2セルから同じ辺が
  // 2回出てくるため、同じ位置・同じ向きのKenney壁モデルを2重に重ねていた。
  // 辺ごとに1つだけにする(見た目は同一モデルの重なりが消えるだけ)。
  const seenEdges = new Set<string>();
  const addOnce = (x: number, z: number, horizontal: boolean) => {
    const key = `${Math.round(x * 100) / 100}|${Math.round(z * 100) / 100}|${horizontal ? 1 : 0}`;
    if (seenEdges.has(key)) return;
    seenEdges.add(key);
    addEventKenneyMazeWall(parent, x, z, horizontal);
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = grid[r]?.[c];
      if (!cell) continue;
      const x = cellToWorldX(c), z = cellToWorldZ(r);
      if (cell.walls.N) addOnce(x, z - CELL / 2, true);
      if (cell.walls.S) addOnce(x, z + CELL / 2, true);
      if (cell.walls.W) addOnce(x - CELL / 2, z, false);
      if (cell.walls.E) addOnce(x + CELL / 2, z, false);
    }
  }
}

function buildEventWarehouseRack(): any {
  const rack = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ color: 0x30363b, roughness: 0.82, metalness: 0.35 });
  const shelf = new THREE.MeshStandardMaterial({ color: 0x72787a, roughness: 0.78, metalness: 0.2 });
  const crateColors = [0x9b7042, 0x735338, 0xb18a52];
  const addBox = (w: number, h: number, d: number, material: any, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    rack.add(mesh);
    return mesh;
  };
  [-1.05, 0, 1.05].forEach((x) => addBox(0.12, 3.8, 0.12, frame, x, 1.9, 0));
  [0.55, 1.65, 2.75].forEach((y) => addBox(2.2, 0.12, 0.68, shelf, 0, y, 0));
  crateColors.forEach((color, i) => {
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true });
    const x = i === 1 ? 0.45 : -0.5;
    const y = i === 2 ? 2.15 : 1.05;
    addBox(0.72, 0.72, 0.56, material, x, y, 0);
    const label = addBox(0.28, 0.2, 0.025, new THREE.MeshBasicMaterial({ color: 0xd64b3f }), x, y + 0.08, 0.3);
    label.name = 'warehouse-expired-label';
  });
  return rack;
}

function spawnEventWarehouseRacks(parent: any, cols: number, rows: number): void {
  const extentX = cols * CELL * 0.5;
  const extentZ = rows * CELL * 0.5;
  const placements = [
    { x: -extentX * 0.35, z: -extentZ - 1.3, rotation: 0 },
    { x: extentX * 0.35, z: -extentZ - 1.3, rotation: 0 },
    { x: -extentX * 0.35, z: extentZ + 1.3, rotation: Math.PI },
    { x: extentX * 0.35, z: extentZ + 1.3, rotation: Math.PI },
    { x: -extentX - 1.3, z: 0, rotation: Math.PI / 2 },
    { x: extentX + 1.3, z: 0, rotation: -Math.PI / 2 },
  ];
  placements.forEach(({ x, z, rotation }) => {
    const rack = buildEventWarehouseRack();
    rack.position.set(x, 0, z);
    rack.rotation.y = rotation;
    parent.add(rack);
  });
}

function spawnEventKenneyEnvironment(stageNo: number, cols: number, rows: number): any {
  if (stageNo !== 102 && stageNo !== 103 && stageNo !== 104) return null;
  const group = new THREE.Group();
  group.name = `kenney-event-${stageNo}-environment`;
  group.position.y = 0.025;
  scene.add(group);
  stageDecorations.push(group);

  const floorFile = 'floor.glb';
  loadEventKenneyModel(stageNo, floorFile, 0.12).then((source) => {
    if (!source || !group.parent) return;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tile = cloneEventKenneyModel(source);
        fitEventKenneyFootprint(tile, CELL * 1.02, CELL * 1.02);
        tile.position.set(cellToWorldX(c), -0.105, cellToWorldZ(r)); // 上面を足元より+0.02に(group自体が+0.025)
        group.add(tile);
      }
    }
  }).catch(() => { /* 従来の床のまま続ける */ });

  if (stageNo === 102) {
    spawnEventWarehouseRacks(group, cols, rows);
  } else if (stageNo === 103) {
    addEventKenneyProp(group, 103, 'cake.glb', 2.4, -5.4, -5.2, 1.0, 0.2);
    addEventKenneyProp(group, 103, 'pie.glb', 1.8, 5.2, -4.8, 1.0, -0.3);
    addEventKenneyProp(group, 103, 'bread.glb', 1.6, -5.0, 5.0, 1.0, 0.6);
    addEventKenneyProp(group, 103, 'apple.glb', 1.2, 5.0, 4.8, 1.0, 0);
    addEventKenneyProp(group, 103, 'tree_oak.glb', 3.0, -cols * CELL * 0.5 - 1.5, -rows * CELL * 0.5 - 1.5, 0.8, 0.2);
    addEventKenneyProp(group, 103, 'tree_oak.glb', 3.0, cols * CELL * 0.5 + 1.5, rows * CELL * 0.5 + 1.5, 0.8, -0.4);
    addEventKenneyProp(group, 103, 'rock_largeA.glb', 1.0, -cols * CELL * 0.5 - 0.8, rows * CELL * 0.5, 0.8, 0);
  } else {
    for (let i = -2; i <= 2; i++) {
      addEventKenneyProp(group, 104, 'wall-window.glb', 2.1, i * 3.2, -rows * CELL * 0.5 - 0.7, 0.9, 0);
      addEventKenneyProp(group, 104, 'pipe.glb', 0.7, i * 3.2, rows * CELL * 0.5 + 0.8, 1.1, Math.PI / 2);
    }
    addEventKenneyProp(group, 104, 'computer-system.glb', 1.2, -5.4, -5.0, 1.0, 0.2);
    addEventKenneyProp(group, 104, 'table-display-planet.glb', 1.5, 5.0, -4.8, 0.9, -0.3);
    addEventKenneyProp(group, 104, 'door-double-closed.glb', 2.4, 0, rows * CELL * 0.5 + 1.0, 1.0, Math.PI);
  }
  return group;
}

/* ---------------------------------------------------------
   ステージ17の最終戦: 菌王ビブリオ大王(1体の3形態変化)
   2026/12/04 変更(eb): 旧ステージ16連戦(龍のひげ飴の精 → 菌王3段階)は廃止した。
   ・ステージ16のボスは龍のひげ飴の精だけ(倒せばそのままクリア)。
   ・ステージ17のボスは寄生虫ビブリオ(仮の姿)で出現し、1回の戦闘の中で
     ベタベタ菌王(第1形態)→ぷくぷく菌王(第2形態)→のこりび菌王(第3形態)へ変化する
     (形態変化は battle-effects.ts の maybeTransformKinKingForm、HP配分は config.ts)。
   ・のこりび菌王(第3形態+覚醒)を倒した時だけ、battle-commands.ts の
     runBossVictorySequence から runStage17Finale が呼ばれる。
--------------------------------------------------------- */

/** ステージ17の菌王(仮の姿)のHPを、4形態ぶんの配分の仮の姿ぶんに絞る */
function scaleKinKingForm1Hp(): void {
  const forms = (typeof window !== 'undefined' && Array.isArray((window as any).KIN_KING_FORM_TYPE_IDX))
    ? (window as any).KIN_KING_FORM_TYPE_IDX as number[] : [68];
  const firstIdx = forms[0];
  const mult = (typeof window !== 'undefined' && (window as any).KIN_KING_FORM_HP_MULT)
    ? (window as any).KIN_KING_FORM_HP_MULT[firstIdx] : undefined;
  if (typeof mult !== 'number' || typeof firstIdx !== 'number') return;
  const boss = enemies.find((e: any) => e && e.isBoss && e.enemyTypeIdx === firstIdx);
  if (!boss) return;
  const formHp = Math.max(1, Math.round(boss.maxHp * mult));
  boss.hp = formHp;
  boss.maxHp = formHp;
  if (boss.type) boss.type = Object.assign({}, boss.type, { baseHp: formHp });
}

/* ---------------------------------------------------------
   ステージ17「決戦ロード」(2026/12/04 追加(eb)、kani決定で迷路から変更)
   迷路ではなく、入口から決戦の間まで真っすぐ進む一本道の参道。
   ・歩くと封印の松明が入口側から順番に灯る(近づいた順ではなく、必ず順番に)。
   ・道の両側はカビの海。道の両脇には歴代ボスの石像が並ぶ(思い出ロード)。
   ・途中で腐った食べ物(とカビの仲間)と戦い、決戦の間の手前に回復スポットがある。
--------------------------------------------------------- */
const STAGE17_ROAD_HALF_WIDTH = 4.5;  // 道の半分の幅(壁はこの外側)
const STAGE17_ROAD_HALF_LENGTH = 35;  // 道の半分の長さ(入口 z=+33、門 z=-33)
let stage17SealingTorches: { group: any; z: number; lit: boolean }[] = [];
let stage17TorchToastStage = 0; // 0=未表示 1=最初の点火を表示済み 2=全点火を表示済み

/* ---------------------------------------------------------
   ステージ17刷新「発酵の参道」(2026/12/13 追加)
   決戦ロード(一本道)の性格は維持し、封印の松明が灯るたびに
   参道全体が「腐敗から発酵へ」変わる全域演出を主役にする。
   ・胞子・泡の粒子(THREE.Points 1つ、点光源なし)が収まり、
     カビの海・霧・背景・光の色が緑の腐敗色から暖かい発酵色へ移る。
   ・歴代ボスの石像は調べると回想会話(3択)が出る。全部読むと限定会話。
   ・隠し1か所: 石像の台座の陰のひび割れ壁の奥に金の宝箱(★4上限)。
   ・通常宝箱1つを道脇に置く。判定・順番・敵・数値は現行のまま。
--------------------------------------------------------- */
/** 隠し部屋の入口がある東の壁の位置(石像の台座の陰) */
const STAGE17_HIDDEN_Z = -9.6; // 石像(z=-7.75)の台座の陰。石像の調べ判定と重ならない位置
/** 通常宝箱の位置(西の道脇、石像と石像のあいだ) */
const STAGE17_CHEST_POS = { x: -3.7, z: -0.5 };
const STAGE17_CHEST_ID = 'stage17-road-chest';
const STAGE17_HIDDEN_ID = 'hidden-17-road';

/** 松明の点火数から発酵の進み具合(0〜1)を出す(純粋関数) */
function stage17FermentationProgress(lit: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.max(0, Math.min(1, lit / total));
}

/** 2色を混ぜる(純粋関数) */
function stage17LerpColor(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return (r << 16) | (g << 8) | bl;
}

/**
 * 発酵の進み具合に応じた場の色(純粋関数)。
 * 0=腐敗(緑のカビ色)、1=発酵(麹・味噌のような暖かい色)。
 */
function stage17FermentationPalette(progress: number): {
  sea: number; fog: number; bg: number; spore: number;
  hemi: number; sun: number; sporeOpacity: number;
} {
  const k = Math.max(0, Math.min(1, progress));
  return {
    sea: stage17LerpColor(0x1d3325, 0x4a3a1e, k),
    fog: stage17LerpColor(0x14231a, 0x2a2114, k),
    bg: stage17LerpColor(0x0a140d, 0x171008, k),
    spore: stage17LerpColor(0x7fe07a, 0xffd98a, k),
    hemi: 0.76 + 0.16 * k,
    sun: 0.4 + 0.14 * k,
    sporeOpacity: 0.85 - 0.4 * k,
  };
}

/** 石像の回想会話(石像ごとに真面目／普通／面白の3択。数値・解放条件は変えない) */
function stage17StatueDialogue(bossName: string, statueIndex: number): any[] {
  // 並び順は bossStages [1,2,3,4,5,6,7,8,9,11,12,13,14,15,16] と同じ
  // (ステージ10は証の祭壇でボスなし。2026/12/24: ステージ11バーガーファイターの石像が抜けていたため追加)。
  // 各石像の回想に合わせた選択肢と専用の反応。主人公の一人称は入れない。
  const recollections: { memory: string; choices: [string, string, string][] }[] = [
    { memory: '初めてのボス戦。ろうそくの火と甘い匂いの中で、震えながら立っていた。', choices: [
      ['あの日が始まりだった', 'あの日が始まりだった。あの戦いがなければ、ここまで来られなかった。', 'うん。最初の勇気が、今も続いてるね。'],
      ['ケーキ、甘かったな', 'あのケーキ、甘かったな。戦いのあと、おなかが鳴ったのを覚えてる。', 'ふふ、緊張がほどけた証拠だね。'],
      ['ろうそく、消えてない？', '石像のろうそく、消えてない？　……石だから燃えないか。', 'もう、願いごとする気まんまんじゃない。'] ] },
    { memory: 'ジンジャーの香りと、将軍のまっすぐな号令。正面からぶつかるしかなかった。', choices: [
      ['正面から向き合えた', '逃げずに正面から向き合えた。それが今の自信になってる。', 'その真っ直ぐさ、将軍にも届いてたと思うよ。'],
      ['ジンジャーは効いたな', 'ジンジャーの一撃、ぴりっと効いたな。あれは本当に効いた。', '生姜は見た目よりずっと刺激的だからね。'],
      ['ミルクがほしい', 'ジンジャーブレッドを見てたら、ミルクがほしくなってきた。', '帰ったら温かいミルクを用意しようね。'] ] },
    { memory: 'ヤシの木の将軍と、大きな実の黒丸の目。倒れたはずの実が、濃い赤の睨み目で起き上がった。', choices: [
      ['起き上がりに勝てた', '倒したと思ったあとの起き上がりに勝てた。油断しない強さが身についた。', '最後まで目を離さなかったからだね。'],
      ['ココナッツ、甘かった', '戦いの最中も、ココナッツの甘い匂いがしてたな。', 'ふふ、おなかと戦いと両方だったね。'],
      ['実を数えちゃった', '大きな実、つい数えちゃった。目が合って、ちょっと怖かったけど。', '数える余裕があったなら大したものだよ。'] ] },
    { memory: '傷を抱えながらも立ち続けた姿。痛みを知る相手との戦いだった。', choices: [
      ['痛みを知る強さだった', '傷を抱えても立つ強さを見た。忘れちゃいけない戦いだ。', 'うん。相手の痛みも含めて、思い出だね。'],
      ['あの爪、鋭かったな', 'あの爪、鋭かったな。近づくのが怖かった。', 'よく踏み込めたね。えらいよ。'],
      ['包帯、巻いてあげたい', '石像にも包帯を巻いてあげたくなっちゃうな。', '優しいね。きっと気持ちは届いてるよ。'] ] },
    { memory: '海の静けさと深さ。波の音の中で、自分の小ささを知った。', choices: [
      ['海の深さを知った', '海の深さと、自分の小ささを知った。でも、進む理由は増えた。', '小さくても、進み続けるのが強さだね。'],
      ['波の音が懐かしい', '波の音が懐かしいな。あの静けさは今も覚えてる。', '島に戻ったら、海辺で休もうね。'],
      ['泳げるようになった？', 'あの海を思い出すと、泳げるようになった気がする。', '気がするだけじゃ溺れちゃうよ。練習しようね。'] ] },
    { memory: '深海から現れた大王の触手。つかまれれば逃げられないのに、目をそらせなかった。', choices: [
      ['触手に負けなかった', '触手だらけでも、目をそらさなかった。それが誇りだ。', 'うん。深海の圧を恐れずに進めたね。'],
      ['潮の匂いがしたな', 'あの潮の匂い、今でも思い出せるな。', '海の底そのものだったね。'],
      ['触手、数えてみたい', '石像の触手、全部数えてみたいな。', '数える前に絡まっちゃうよ。'] ] },
    { memory: '巻かれたトルティーヤと、まっすぐな拳。拳で語る戦いだった。', choices: [
      ['拳に耐え抜いた', 'あの拳に耐え抜いたから、今の戦いも怖くない。', '巻き加減も、根性も、ちょうどよかったね。'],
      ['サルサの匂いがした', '戦いながらサルサの匂いがして、困ったな。', 'おなかが鳴るのも無理ないよ。'],
      ['辛さ控えめでお願い', '次に会ったら、辛さ控えめでお願いしたいな。', '注文する余裕があるなら大丈夫だね。'] ] },
    { memory: '丸いパンと、重い左拳。焼きたての香りの中で拳と向き合う一戦だった。', choices: [
      ['重い拳に勝てた', 'あの重い拳に勝てたのは、仲間がいたからだ。', 'みんなで支え合った戦いだったね。'],
      ['焼きたての匂いだった', '焼きたてパンの匂い、あれは反則級だったな。', '朝のパン屋さんみたいだったね。'],
      ['丸さが移りそう', '石像を見てたら、こっちまで丸くなりそうだ。', '帰ったらゆっくり休もうね。'] ] },
    { memory: '城を守る王の重み。王冠の裏にある責任を見た戦いだった。', choices: [
      ['守る者の重みを知った', '守る者の重みを知った。力だけじゃ足りないんだ。', 'うん。その気づきが、今の優しさになってるね。'],
      ['城は立派だったな', 'あの城、立派だったな。門をくぐるとき緊張した。', '王の間までの道も、忘れられないね。'],
      ['爪で握手したい', 'あの大きな爪で、握手してみたいな。', '手がすっぽり収まっちゃいそうだね。'] ] },
    { memory: '重ねたバンズと、まっすぐな拳。見た目の大きさに負けない、拳で語る戦いだった。', choices: [
      ['拳の重さに勝てた', 'あの拳の重さに勝てたのは、仲間と支え合えたからだ。', '重ねた具材みたいに、みんなの力が重なったね。'],
      ['チーズの匂いがした', '戦いながら、とろけるチーズの匂いがして困ったな。', 'おなかが鳴るのも無理ないよ。'],
      ['具材を数えたい', '石像の具材、全部数えてみたいな。何段重ねなんだろう。', '数える前に、おなかが鳴っちゃうよ。'] ] },
    { memory: '栗の香りと駆け抜ける速さ。追いつくのに必死だった。', choices: [
      ['追い続けて届いた', '追い続けて、やっと届いた。あきらめなくてよかった。', 'その粘り強さが、今の力だね。'],
      ['栗の香りがしたな', '駆け抜けるたび、栗の甘い香りがしたな。', '秋の風みたいだったね。'],
      ['乗りこなしてみたい', 'あの速さ、一度乗りこなしてみたいな。', '振り落とされないよう、つかまっててね。'] ] },
    { memory: '暗い甘さと、まっすぐな瞳。闇の中でも目をそらせなかった。', choices: [
      ['闇から目をそらさなかった', '暗い甘さの中でも、目をそらさなかった。それでよかったんだ。', 'うん。まっすぐ見たから、届いたんだと思う。'],
      ['モンブラン、濃厚だった', 'モンブランの濃厚さは、忘れられないな。', '栗の味がぎゅっと詰まってたね。'],
      ['糸をほどいてみたい', 'あの細い糸、一本ずつほどいてみたいな。', '気が遠くなりそう。でも、楽しそうだね。'] ] },
    { memory: '冷たい空気と澄んだ声。凍える中で、心だけは温かかった。', choices: [
      ['心は凍らなかった', '凍える中でも、心は凍らなかった。仲間の温かさがあった。', 'うん。その温かさが、今も続いてるね。'],
      ['澄んだ声だったな', 'あの澄んだ声、氷みたいに綺麗だったな。', '冷蔵庫の静けさに響いてたね。'],
      ['かき氷にしたい', '見てたら、かき氷が食べたくなってきた。', '帰ったら一緒に作ろうね。'] ] },
    { memory: 'かぼちゃの兜と、騎士の剣。守る者の誇りを教えてくれた。', choices: [
      ['誇りを学んだ', '騎士の誇りは、守るために剣を取ること。待つ強さも学んだ。', 'うん。急がない強さも大事だね。'],
      ['かぼちゃの匂いがした', '戦いのあと、甘いかぼちゃのいい匂いがしたな。', 'ほっとする香りだったね。'],
      ['兜をかぶってみたい', '石像の兜、一度かぶってみたいな。', '重くて首が回らなくなっちゃうよ。でも、気持ちは分かるな。'] ] },
    { memory: 'ふわりと漂うわたあめの体。最後の門の前で、甘さと不思議さに試された。', choices: [
      ['不思議に敬意を持てた', 'あのふわりとした姿に、敬意を持って戦えた。', 'うん。相手を認める戦いだったね。'],
      ['わたあめ、綺麗だった', 'わたあめが光って、綺麗だったな。', 'お祭りの夜みたいだったね。'],
      ['雲に乗りたい', 'あの体に乗ったら、雲みたいに漂えそうだな。', '甘い雲の旅になっちゃうね。'] ] },
  ];
  const tones = ['serious', 'normal', 'funny'];
  const entry = recollections[Math.abs(statueIndex) % recollections.length]!;
  return [
    `石像の台座に「${bossName}」と刻まれていた。${entry.memory}`,
    {
      choiceTitle: '石像への へんじ',
      choicePrompt: 'なんて返事する？',
      choice: entry.choices.map((c, i) => ({
        label: c[0],
        tone: tones[i],
        lines: [
          { name: 'あなた', text: c[1] },
          { name: '桜餅', text: c[2] },
        ],
      })),
    },
  ];
}

/** 石像を全部読んだか(純粋関数) */
function stage17StatuesAllRead(readCount: number, total: number): boolean {
  return total > 0 && readCount >= total;
}

interface Stage17FermentState {
  points: any | null;
  basePositions: Float32Array | null;
  seaMats: any[];
  shown: number;
  halfToastShown: boolean;
  statueTotal: number;
}
let stage17Ferment: Stage17FermentState = {
  points: null, basePositions: null, seaMats: [], shown: 0,
  halfToastShown: false, statueTotal: 0,
};
let stage17HiddenRoom: any = null;
// 2026/12/26追加(周DJ): セーブ置き換えの世代。石像会話の終了処理
// (onReveal)が置き換え後の冒険へ既読を書かないための印(畳み入口で進める)。
let stage17StatueSaveEpoch = 0;

function resetStage17Fermentation(): void {
  stage17Ferment = {
    points: null, basePositions: null, seaMats: [], shown: 0,
    halfToastShown: false, statueTotal: 0,
  };
  stage17HiddenRoom = null;
}

/** 発酵の色を場へ反映する(霧・背景・光・カビの海・胞子) */
function applyStage17Fermentation(progress: number): void {
  const pal = stage17FermentationPalette(progress);
  stage17Ferment.shown = Math.max(0, Math.min(1, progress));
  for (const mat of stage17Ferment.seaMats) {
    if (mat && mat.color) mat.color.setHex(pal.sea);
  }
  const sceneRef = (typeof window !== 'undefined') ? (window as any).scene : null;
  if (sceneRef && sceneRef.fog && sceneRef.fog.color) sceneRef.fog.color.setHex(pal.fog);
  if (sceneRef && sceneRef.background && sceneRef.background.setHex) sceneRef.background.setHex(pal.bg);
  const hemiRef = (typeof window !== 'undefined') ? (window as any).hemi : null;
  const sunRef = (typeof window !== 'undefined') ? (window as any).sun : null;
  if (hemiRef) hemiRef.intensity = pal.hemi;
  if (sunRef) sunRef.intensity = pal.sun;
  const pts = stage17Ferment.points;
  if (pts && pts.material) {
    pts.material.color.setHex(pal.spore);
    pts.material.opacity = pal.sporeOpacity;
  }
}

/**
 * 胞子・泡の粒子を作る(THREE.Points 1つ、点光源なし)。
 * 道の両側のカビの海と道の上に漂い、隠し壁の台座へ集まる流れも含める
 * (手がかり1段階目: 遠くで胞子の粒子が台座に集まる)。
 */
function buildStage17SporePoints(halfW: number, halfL: number): void {
  const positions: number[] = [];
  // 参道全体に漂う胞子
  for (let i = 0; i < 380; i++) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const overRoad = Math.random() < 0.35;
    const x = overRoad ? (Math.random() * 2 - 1) * halfW
      : side * (halfW + 0.5 + Math.random() * 11);
    positions.push(x, 0.2 + Math.random() * 2.8, (Math.random() * 2 - 1) * halfL);
  }
  // 隠し壁の台座へ吸い込まれる流れ
  for (let i = 0; i < 48; i++) {
    const t = i / 48;
    positions.push(
      2.2 + t * (halfW + 0.25 - 2.2) + (Math.random() - 0.5) * 0.5,
      0.3 + Math.random() * 1.4,
      STAGE17_HIDDEN_Z + (Math.random() - 0.5) * (2.4 - t * 1.8),
    );
  }
  const geo = new THREE.BufferGeometry();
  const arr = new Float32Array(positions);
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const pal = stage17FermentationPalette(0);
  const mat = new THREE.PointsMaterial({
    color: pal.spore, size: 0.18, transparent: true, opacity: pal.sporeOpacity,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  if (window.scene) window.scene.add(points);
  stageDecorations.push(points);
  stage17Ferment.points = points;
  stage17Ferment.basePositions = new Float32Array(arr);
}

/** 石像の回想会話を調べられる形で置く(小さな光の目印、点光源なし) */
function spawnStage17StatueSecret(x: number, z: number, bossName: string, statueIndex: number, flagIndex: number = statueIndex): void {
  // flagIndex: 既読フラグの番号。2026/12/24にステージ11の石像を途中に
  // 足したため、既存石像のフラグ番号は従来のまま保ち、新規は末尾の番号を使う
  // (読んだ回想が未読に戻ったり、別の石像の既読になったりしないように)。
  const group = new THREE.Group();
  // 2026/12/14 修正(実機指摘「祭壇が光らない」): 目印が小さすぎて
  // 通常のカメラ距離では見えなかったため、大きくして輪と淡い膜を足す
  // (点光源は増やさない)。
  const sparkle = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.21, 0),
    new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.95 }),
  );
  sparkle.position.y = 0.85;
  group.add(sparkle);
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 14, 10),
    new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.18, depthWrite: false }),
  );
  halo.position.y = 0.85;
  group.add(halo);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.045, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.85 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.14;
  group.add(ring);
  // 台座の灯り(2026/12/18 絞る案2): 未読は消えたまま、読んだ石像だけ
  // 暖色に灯る。残り数が参道を見渡せば分かる。点光源は付けない。
  // 石像は調べ位置より外側(道の反対側)にあるため、そちらへ寄せて置く。
  const lampSide = x < 0 ? -1 : 1;
  const lampPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.06, 0.5, 6),
    new THREE.MeshStandardMaterial({ color: 0x5a4a3a, flatShading: true, roughness: 0.9 }),
  );
  lampPost.position.set(lampSide * 0.42, 0.25, 0);
  group.add(lampPost);
  const pedestalLamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 10, 8),
    new THREE.MeshStandardMaterial({
      color: 0x4a4038, flatShading: true, roughness: 0.6,
      emissive: 0x140f0a, emissiveIntensity: 0.2,
    }),
  );
  pedestalLamp.name = 'stage17-pedestal-lamp';
  pedestalLamp.position.set(lampSide * 0.42, 0.58, 0);
  group.add(pedestalLamp);
  group.userData.pedestalLamp = pedestalLamp;
  const lightPedestalLamp = () => {
    pedestalLamp.material.color.setHex(0xffc36a);
    pedestalLamp.material.emissive.setHex(0xff9a2a);
    pedestalLamp.material.emissiveIntensity = 0.95;
  };
  group.position.set(x, 0, z);
  group.userData.sparkle = sparkle;
  // 2026/12/16 修正(ステージ13〜17点検): 共通の上下動の基準0.72で
  // 上書きされ、きらめきが後光(0.85)の中心からずれていた。
  group.userData.sparkleBaseY = 0.85;
  group.userData.bobTime = statueIndex * 0.7;
  if (window.scene) window.scene.add(group);
  stageDecorations.push(group);
  const flag = `stage17StatueRead${flagIndex + 1}`;
  // 2026/12/26修正(周DJ): 配置時点の世代を控える。会話の途中で
  // セーブが置き換わったら onReveal で既読を書かない(下記)。
  const statueSaveEpochAtSpawn = stage17StatueSaveEpoch;
  // 既読の石像は入場時から台座の灯りが暖色(既存フラグを読むだけ)
  const flagsAtSpawn = (typeof window !== 'undefined') ? (window as any).storyFlags : null;
  if (flagsAtSpawn && flagsAtSpawn[flag]) lightPedestalLamp();
  stageSecrets.push({
    x, z, mesh: group, resolved: false, kind: 'dialogue',
    id: `stage17-statue-${flagIndex + 1}`,
    lines: stage17StatueDialogue(bossName, statueIndex),
    onReveal: () => {
      // 2026/12/26修正(周DJ): 石像会話の選択肢には onChoose が無いため
      // 会話畳み(周CW)を素通りし、会話の途中でセーブが置き換わると
      // 終了処理が置き換え後の冒険へ既読フラグを書いて保存し、
      // 件数トーストや全読み限定会話まで成立していた。世代が
      // 変わっていたら何も書かない(置き換え後の冒険では石像を
      // 読み直せば通常どおり記録される)。
      if (stage17StatueSaveEpoch !== statueSaveEpochAtSpawn) return;
      const flags = (typeof window !== 'undefined') ? (window as any).storyFlags : null;
      if (!flags) return;
      // 2026/12/25修正(周BE): 全読み限定会話の途中で再読み込み・中断すると、
      // 読了フラグだけ先に保存され、既読石像の読み直しが早期returnして
      // 限定会話が永久に失われていた。既読でも全読み判定だけは毎回行い、
      // 見終わっていない限定会話は読み直しで再表示する(件数トーストは
      // 新規読了のときだけ。周AFの「既読なら件数を出す」はこの形で満たす)。
      const alreadyRead = !!flags[flag];
      if (!alreadyRead) {
        flags[flag] = true;
        lightPedestalLamp(); // 読んだ石像の台座の灯りを暖色にする
        if (typeof saveGame === 'function') saveGame(false);
      }
      let read = 0;
      for (let i = 0; i < stage17Ferment.statueTotal; i++) {
        if (flags[`stage17StatueRead${i + 1}`]) read++;
      }
      if (stage17StatuesAllRead(read, stage17Ferment.statueTotal)
        && !flags.stage17StatueAllRead
        && typeof showDialogueOnce === 'function'
        && typeof STORY !== 'undefined' && (STORY as any).stage17StatueAllRead) {
        showDialogueOnce('stage17StatueAllRead', (STORY as any).stage17StatueAllRead);
      } else if (!alreadyRead && typeof window.showToast === 'function') {
        window.showToast(`石像の回想を 読んだ（${read}/${stage17Ferment.statueTotal}）`);
      }
    },
  } as any);
}

/**
 * 2026/12/26修正(周DJ): セーブ置き換えで冒険が置き換わったら、
 * 石像会話の世代を進める。場面オブジェクト自体は迷宮探索の畳み
 * (周DH)が片付けるが、表示中の回想会話は残るため、終了処理の
 * 既読書き込みだけを世代で止める。全既読の扱い・会話内容・
 * 解放条件・セーブ形式は変えない。
 */
// 周DJ: 石像の畳み入口
function resetStage17StatueStateForSaveRestore(): void {
  stage17StatueSaveEpoch++;
}
(window as any).resetStage17StatueStateForSaveRestore = resetStage17StatueStateForSaveRestore;

/** e2e・確認用の状態公開 */
function getStage17Debug(): any {
  const lit = stage17SealingTorches.filter((t) => t.lit).length;
  const flags = (typeof window !== 'undefined') ? (window as any).storyFlags : null;
  let statueRead = 0;
  for (let i = 0; i < stage17Ferment.statueTotal; i++) {
    if (flags && flags[`stage17StatueRead${i + 1}`]) statueRead++;
  }
  const nextTorchIndex = stage17SealingTorches.findIndex((t) => !t.lit);
  const statueLampLit = (typeof stageSecrets !== 'undefined' && Array.isArray(stageSecrets))
    ? stageSecrets.filter((s: any) => s && typeof s.id === 'string'
      && s.id.startsWith('stage17-statue-') && s.mesh && s.mesh.userData
      && s.mesh.userData.pedestalLamp
      && s.mesh.userData.pedestalLamp.material.emissiveIntensity > 0.5).length
    : 0;
  return {
    litTorches: lit,
    totalTorches: stage17SealingTorches.length,
    nextTorchIndex,
    torchEmberScales: stage17SealingTorches.map((t) =>
      t.group && t.group.userData && t.group.userData.ember
        ? t.group.userData.ember.scale.x : null),
    statueLampLit,
    progress: stage17FermentationProgress(lit, stage17SealingTorches.length),
    shownProgress: stage17Ferment.shown,
    sporeParticles: stage17Ferment.basePositions ? stage17Ferment.basePositions.length / 3 : 0,
    statueRead,
    statueTotal: stage17Ferment.statueTotal,
    chestIds: (typeof chests !== 'undefined' && Array.isArray(chests))
      ? chests.map((ch: any) => ch && ch.id) : [],
    hiddenBroken: !!(stage17HiddenRoom && stage17HiddenRoom.broken),
    hiddenPos: { x: STAGE17_ROAD_HALF_WIDTH + 0.25, z: STAGE17_HIDDEN_Z },
  };
}
(window as any).getStage17Debug = getStage17Debug;

/**
 * 封印の松明が灯る距離(純粋関数)。
 * 松明は道の両脇 x=±3.8 にあるため、判定半径がそれ以下だと
 * 道の真ん中をまっすぐ歩いても1本も灯らず、発酵の演出が始まらない
 * (2026/12/14 ステージ17見直しで発見: 旧半径3.6 < 3.8)。
 * 真ん中を歩けば対の両方が灯り、次の対(8先)は先回りして灯らない半径にする。
 */
function stage17TorchInLightRange(dx: number, dz: number): boolean {
  return Math.hypot(dx, dz) < 4.2;
}

/** 封印の松明を1本置く。最初は消えていて、updateStage17SealingTorches が順番に灯す */
function spawnStage17SealingTorch(x: number, z: number): void {
  const torch = buildTorch();
  // 2026/12/14 修正(ステージ17見直し): 封印の松明だけ当たり判定が無く、
  // 柱を通り抜けられていた。候補登録(scheduleSafeStagePropObstacles)では
  // 石像や壁との細い隙間を作る候補として全て弾かれ、実ブラウザ確認でも
  // 付かなかったため、柱の半径ぶんを直接登録する。松明は道の両脇
  // x=±3.8・半径0.25で、真ん中の通路は十分に残る(到達BFSで確認済み)。
  if (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) {
    obstacles.push({ x, z, r: 0.25 });
  }
  if (torch.userData.flameOuter) torch.userData.flameOuter.visible = false;
  if (torch.userData.flameInner) torch.userData.flameInner.visible = false;
  if (torch.userData.light) torch.userData.light.intensity = 0;
  // 2026/12/14 修正(実機指摘「祭壇が光らない」): 未点火の松明が真っ暗な
  // 棒にしか見えなかったため、小さな残り火を見せて場所が分かるようにする。
  // 2026/12/18 絞る案2: 残り火が強く燻るのは次に灯る一本だけにし、
  // 他の未点火は弱く沈める(updateStage17SealingTorches が毎フレーム寄せる)。
  const ember = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xff8a30, transparent: true, opacity: 0.35 }),
  );
  ember.scale.setScalar(0.55);
  ember.position.y = 1.22;
  torch.add(ember);
  torch.userData.ember = ember;
  torch.position.set(x, 0, z);
  if (window.scene) window.scene.add(torch);
  stageDecorations.push(torch);
  stage17SealingTorches.push({ group: torch, z, lit: false });
}

/** 封印の松明に火をつける */
function lightStage17SealingTorch(entry: { group: any; z: number; lit: boolean }): void {
  entry.lit = true;
  const u = entry.group.userData;
  // 点火判定は即時確定。見た目だけ短いフェードで育てる(炎・光・残り火)。
  u.flameFade01 = 0;
  if (u.flameOuter) { u.flameOuter.visible = true; u.flameOuter.scale.setScalar(0.01); }
  if (u.flameInner) { u.flameInner.visible = true; u.flameInner.scale.setScalar(0.01); }
  if (u.light) u.light.intensity = 0;
  if (typeof window.showToast === 'function') {
    if (stage17TorchToastStage === 0) {
      stage17TorchToastStage = 1;
      window.showToast('封印の松明に 火が灯った！');
    } else if (stage17TorchToastStage === 1 && stage17SealingTorches.every((t) => t.lit)) {
      stage17TorchToastStage = 2;
      window.showToast('すべての封印の松明が 灯った……！ 決戦の間は もうすぐだ');
    } else if (!stage17Ferment.halfToastShown
      && stage17FermentationProgress(
        stage17SealingTorches.filter((t) => t.lit).length,
        stage17SealingTorches.length) >= 0.5) {
      stage17Ferment.halfToastShown = true;
      window.showToast('腐敗のにおいが、発酵の香りに変わってきた……');
    }
  }
}

/**
 * 封印の松明の更新(毎フレーム、main.ts の updateLateStageEventMechanic 経由)。
 * 入口側から順番にしか灯らない(手前の松明が未点火なら、その先は近づいても灯らない)。
 */
function updateStage17SealingTorches(dt: number = 1 / 60): void {
  if (!stage17SealingTorches.length) return;
  if (currentStageNo !== 17 || currentMapMode !== 'stage') return;
  // 2026/12/25 修正(周BN): 村も currentMapMode='stage' のため、決戦
  // ロードを出て村へ入り直すと見えない松明が村で点火し、発酵演出が
  // 村の霧・色を引いていた。松明は決戦ロード内だけに効かせる。
  if (typeof isCurrentVillage !== 'undefined' && isCurrentVillage) return;
  const p = (window as any).player;
  if (!p || !p.position) return;
  // 環境時計基準(会話・メニュー・戦闘復帰時に炎の位相が跳ばない)
  const t0 = (typeof (window as any).fieldEnvTimeSec === 'function')
    ? (window as any).fieldEnvTimeSec() : performance.now() / 1000;
  // 次に灯る一本(未点火の先頭)。この一本だけ残り火を弱く燻らせる
  const nextTorch = stage17SealingTorches.find((t) => !t.lit) || null;
  for (const entry of stage17SealingTorches) {
    if (entry.lit) {
      // 灯った松明は炎をゆらがせる(spawnTorch の一覧には入れていないので、ここで面倒を見る)
      const u = entry.group.userData;
      const flick = Math.sin(t0 * 9 + (u.phase || 0)) * 0.5 + Math.sin(t0 * 17 + (u.phase || 0)) * 0.3;
      // 点火フェード(約0.45秒)。既に灯っていた松明は1から始める。
      if (typeof u.flameFade01 !== 'number') u.flameFade01 = 1;
      u.flameFade01 = Math.min(1, u.flameFade01 + Math.max(0, dt) / 0.45);
      // loop40: 線形だと炎・光量・残り火の両端で速度が跳ぶため包絡を
      // 掛ける(0.45秒・終端・点火判定は不変)
      const fadeRaw = u.flameFade01;
      const fade = fadeRaw * fadeRaw * (3 - 2 * fadeRaw);
      if (u.ember) {
        u.ember.visible = fadeRaw < 1;
        // 燻っていた残り火(約1.5倍)から炎へ育つ形で縮める
        if (fade < 1) u.ember.scale.setScalar(Math.max(0.01, (1 - fade) * 1.5));
      }
      // 夜間ブーストはちらつきへ掛ける(weather-time 側の上書きと競合しない)
      const nightBoost = (typeof (window as any).nightLightBoostFactor === 'function')
        ? (window as any).nightLightBoostFactor() : 1;
      if (u.light) u.light.intensity = (1.25 + flick * 0.25) * nightBoost * fade;
      // 点火時に大きくした炎(1.3倍)をゆらぎの基準にする。
      // 基準が1だと、大きくした炎が次のフレームで元の大きさに戻ってしまう
      // (2026/12/14 ステージ17見直しで発見)。
      if (u.flameOuter) { const s = 1.3 * fade * (1 + flick * 0.12); u.flameOuter.scale.set(s, 1.3 * fade * (1 + flick * 0.18), s); }
      if (u.flameInner) { const s = 1.3 * fade * (1 + flick * 0.12); u.flameInner.scale.set(s, 1.3 * fade * (1 + flick * 0.18), s); }
      continue;
    }
    // 未点火: 次の一本だけ残り火を弱く燻らせ(脈動)、他は弱く沈める。
    // 点光源は増やさない(発光素材の大きさと不透明度だけ)。
    const ember = entry.group.userData.ember;
    if (ember) {
      ember.visible = true;
      if (entry === nextTorch) {
        const pulse = 0.5 + 0.5 * Math.sin(t0 * 3.2);
        ember.scale.setScalar(1.25 + pulse * 0.55);
        ember.material.opacity = 0.65 + pulse * 0.3;
      } else {
        ember.scale.setScalar(0.55);
        ember.material.opacity = 0.32;
      }
    }
    // 点火判定は次の一本だけ(順番を飛ばさない。判定距離は従来どおり)
    if (entry === nextTorch) {
      const dx = p.position.x - entry.group.position.x;
      const dz = p.position.z - entry.z;
      if (stage17TorchInLightRange(dx, dz)) lightStage17SealingTorch(entry);
    }
  }
  // 発酵の全域演出: 点火数に応じて場の色をなめらかに移し、胞子を漂わせる
  const litCount = stage17SealingTorches.filter((t) => t.lit).length;
  const target = stage17FermentationProgress(litCount, stage17SealingTorches.length);
  // 2026/12/15 修正(夜間点検): フレームレート依存をやめる。
  // 60fps(dt=1/60)で従来の係数0.04と一致する rate を使う。
  const fermentRate = -Math.log(1 - 0.04) * 60;
  const shown = stage17Ferment.shown
    + (target - stage17Ferment.shown) * (1 - Math.exp(-fermentRate * Math.max(0, dt)));
  if (Math.abs(shown - stage17Ferment.shown) > 0.0005 || Math.abs(target - shown) > 0.001) {
    applyStage17Fermentation(Math.abs(target - shown) <= 0.001 ? target : shown);
  }
  const pts = stage17Ferment.points;
  const base = stage17Ferment.basePositions;
  if (pts && base && pts.geometry && pts.geometry.attributes.position) {
    const attr = pts.geometry.attributes.position;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] = base[i]! + Math.sin(t0 * 0.6 + i) * 0.25;
      arr[i + 1] = base[i + 1]! + Math.sin(t0 * 0.9 + i * 0.7) * 0.3;
      arr[i + 2] = base[i + 2]!;
    }
    attr.needsUpdate = true;
  }
}
(window as any).updateStage17SealingTorches = updateStage17SealingTorches;

/**
 * 石像用に、グループ内のメッシュを結合する(2026/12/05 性能対策)。
 * 歴代ボスの石像は1体で数十メッシュあり、15体合計で600超のメッシュが
 * ステージ17のドローコールの大半を占めていた(実測: 石像だけで
 * 55,343三角形/634メッシュ、シーン全体の三角形の約73%)。
 * 石像は動かない静的プロップで、全メッシュが同じ石材質に置き換わって
 * いるため、「マテリアル＋影フラグ＋属性セット」が同じメッシュ同士を
 * 1つのジオメトリに焼き込んで結合できる。各メッシュの変換はグループ
 * 基準でジオメトリ側へ焼き込むので、頂点・三角形・材質・配置は一切
 * 変わらず、見た目は完全に同じ。減るのはドローコールとジオメトリ数だけ。
 * mergeStaticPropMeshes(models-scenery.ts)と同じ考え方だが、あちらは
 * グループ直下だけが対象で、ボスモデルは入れ子が深いため、こちらは
 * グループ全体を走査する。石像はアニメーション対象ではないので、
 * 入れ子を潰しても問題ない。
 * 元ジオメトリは dispose しない(ボスの作りによっては他のモデルと
 * ジオメトリを共有している可能性があり、誤って消すと実物のボス側が
 * 壊れる。結合後のジオメトリが実体になり、元は参照が切れて回収される)。
 */
function mergeStage17StatueMeshes(root: any): void {
  if (!root || typeof root.traverse !== 'function') return;
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  interface StatuePart { baked: any; original: any; }
  interface StatueBucket { mat: any; castShadow: boolean; receiveShadow: boolean; renderOrder: number; parts: StatuePart[]; }
  const buckets = new Map<string, StatueBucket>();
  const meshes: any[] = [];
  root.traverse((child: any) => { if (child && child.isMesh) meshes.push(child); });
  meshes.forEach((child: any) => {
    // loop7: SkinnedMeshは骨変形が焼き込めないため結合から外す(石材質のまま残す)
    if (child.isSkinnedMesh) return;
    if (Array.isArray(child.material) || !child.geometry) return;
    const geo = child.geometry;
    const attrKey = Object.keys(geo.attributes).sort().join(',');
    const key = [child.material.uuid, child.castShadow ? 1 : 0, child.receiveShadow ? 1 : 0, child.renderOrder, attrKey].join('|');
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { mat: child.material, castShadow: !!child.castShadow, receiveShadow: !!child.receiveShadow, renderOrder: child.renderOrder, parts: [] };
      buckets.set(key, bucket);
    }
    const rel = new THREE.Matrix4().multiplyMatrices(invRoot, child.matrixWorld);
    const baked = geo.index ? geo.toNonIndexed() : geo.clone();
    baked.applyMatrix4(rel);
    bucket.parts.push({ baked, original: child });
  });
  buckets.forEach((bucket) => {
    if (bucket.parts.length < 2) {
      bucket.parts.forEach((p) => p.baked.dispose());
      return;
    }
    const attrNames = Object.keys(bucket.parts[0].baked.attributes);
    let totalVerts = 0;
    bucket.parts.forEach((p) => { totalVerts += p.baked.attributes.position.count; });
    const merged = new THREE.BufferGeometry();
    attrNames.forEach((name) => {
      const first = bucket.parts[0].baked.attributes[name];
      const itemSize = first.itemSize;
      const arr = new (first.array.constructor as any)(totalVerts * itemSize);
      let offset = 0;
      bucket.parts.forEach((p) => {
        const attr = p.baked.attributes[name];
        arr.set(attr.array, offset);
        offset += attr.array.length;
      });
      merged.setAttribute(name, new THREE.BufferAttribute(arr, itemSize));
    });
    const mesh = new THREE.Mesh(merged, bucket.mat);
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    mesh.renderOrder = bucket.renderOrder;
    root.add(mesh);
    bucket.parts.forEach((p) => {
      if (p.original.parent) p.original.parent.remove(p.original);
      p.baked.dispose();
    });
  });
}

/** 歴代ボスの石像を1体置く(既存のボスモデルを石の材質に変えたもの) */
function buildStage17BossStatue(typeIdx: number, x: number, z: number, registerToScene: boolean = true): any {
  const group = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8d9291, roughness: 0.95, flatShading: true });
  // loop7: SkinnedMesh用に skinning を有効にした石材質(通常材質だと bind pose で固まる)
  const stoneSkinMat = new THREE.MeshStandardMaterial({ color: 0x8d9291, roughness: 0.95, flatShading: true, skinning: true });
  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 2.2), stoneMat);
  pedestal.position.y = 0.45;
  group.add(pedestal);
  try {
    const type = ENEMY_TYPES[typeIdx];
    if (type && typeof type.build === 'function') {
      const model = type.build();
      // loop7: 結合前に素材クリップを少し進め、構えた姿で石像にする
      if (model.userData && model.userData.foodMixer && typeof model.userData.foodMixer.update === 'function') {
        model.userData.foodMixer.update(0.6);
      }
      // loop18: 影・輪郭・非表示部品を石像にしない(石の円盤・膨らみ防止)
      const statueRemove: any[] = [];
      model.traverse((child: any) => {
        if (!child || !child.isMesh) return;
        let excluded = false;
        for (let cur = child; cur; cur = cur.parent) {
          const u = cur.userData || {};
          if (cur.visible === false || u.isGroundShadow || u.characterOutline || u.isFootAuraRing
            || cur.name === 'character-contact-shadow' || cur.name === 'drawn-ally-shadow'
            || cur.name === 'foot-aura-ring' || cur.name === 'ground-shadow') { excluded = true; break; }
          if (cur === model) break;
        }
        if (excluded) statueRemove.push(child);
      });
      statueRemove.forEach((child: any) => { if (child.parent) child.parent.remove(child); });
      model.traverse((child: any) => {
        if (child && child.isMesh) {
          child.material = child.isSkinnedMesh ? stoneSkinMat : stoneMat;
          child.castShadow = false;
        }
      });
      // loop7: 台座2.2角に収まる倍率で置く。実測寸法(measuredSize)を優先し、
      // 無ければ本体の箱で測る。接地と中心ずれは倍率・回転を織り込んで相殺する。
      const measuredStatue = model.userData && model.userData.measuredSize;
      let statueW = 0, statueH = 0, statueD = 0, statueBottom = 0, statueCenterX = 0, statueCenterZ = 0;
      if (measuredStatue && measuredStatue.width > 0.001 && measuredStatue.height > 0.001 && measuredStatue.depth > 0.001) {
        statueW = measuredStatue.width;
        statueH = measuredStatue.height;
        statueD = measuredStatue.depth;
        statueBottom = typeof measuredStatue.bottom === 'number' ? measuredStatue.bottom : 0;
        statueCenterX = typeof measuredStatue.centerX === 'number' ? measuredStatue.centerX : 0;
        statueCenterZ = typeof measuredStatue.centerZ === 'number' ? measuredStatue.centerZ : 0;
      } else {
        const statueBox = new THREE.Box3().setFromObject(model);
        statueW = statueBox.max.x - statueBox.min.x;
        statueH = statueBox.max.y - statueBox.min.y;
        statueD = statueBox.max.z - statueBox.min.z;
        statueBottom = statueBox.min.y;
        statueCenterX = (statueBox.min.x + statueBox.max.x) / 2;
        statueCenterZ = (statueBox.min.z + statueBox.max.z) / 2;
      }
      const statueScale = (statueW > 0.001 && statueH > 0.001 && statueD > 0.001)
        ? Math.min(0.7, 2.05 / Math.max(statueW, statueD), 1.5 / statueH)
        : 0.7;
      const statueRotY = x < 0 ? Math.PI / 2 : -Math.PI / 2; // 道の中央を向く
      model.rotation.y = statueRotY;
      model.scale.setScalar(statueScale);
      model.position.set(
        -(statueCenterX * Math.cos(statueRotY) + statueCenterZ * Math.sin(statueRotY)) * statueScale,
        0.9 - statueBottom * statueScale,
        -(-statueCenterX * Math.sin(statueRotY) + statueCenterZ * Math.cos(statueRotY)) * statueScale,
      );
      group.add(model);
      // 歴代ボスには素材キャラ(バースデーケーキ王・ココナッツ大将軍)がいる。
      // 読み込み前の手組み姿を結合して固定しないよう、素材到着後に作り直す。
      if (model.userData && model.userData.assetFallbackPending) {
        group.userData.assetFallbackPending = model.userData.assetFallbackPending;
        if (registerToScene && typeof (window as any).registerAssetPendingModel === 'function') {
          (window as any).registerAssetPendingModel(group, () => {
            const fresh = buildStage17BossStatue(typeIdx, x, 0, false); // loop8: 素材到着の作り直しでも元の左右を渡し、道を向く向きを保つ(x=0だと左側が反転していた)
            if (fresh) { fresh.position.set(0, 0, 0); fresh.rotation.set(0, 0, 0); }
            return fresh;
          });
        }
      }
      // 台座も含め、石像全体のメッシュを結合してドローコールを削る(見た目不変)
      mergeStage17StatueMeshes(group);
    }
  } catch (err) {
    console.warn('[stage17] 石像の生成に失敗：', err);
  }
  group.position.set(x, 0, z);
  if (registerToScene) {
    if (window.scene) window.scene.add(group);
    stageDecorations.push(group);
  }
  return group;
}

/** ステージ17のフロア本体: 決戦ロード(一本道)を作る */
function setupStage17Road(): void {
  const t = lateStageTheme(17);
  currentStageNo = 17;
  currentMapMode = 'stage';
  setLateStageGuide(t.floorGuide);
  if (typeof playBgm === 'function') playBgm(getStageBgm(17));

  withSeededRandom(t.floorSeed, () => {
    clearStageObjects();
    stage17SealingTorches = [];
    stage17TorchToastStage = 0;
    resetStage17Fermentation();
    applyStageMazeSize(17);
    setupMazeFloor();
    setLateStageAtmosphere(17);
    wallMat.color.setHex(t.wall);
    mazeFloorMat.color.setHex(t.floor);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';

    const halfW = STAGE17_ROAD_HALF_WIDTH;
    const halfL = STAGE17_ROAD_HALF_LENGTH;
    const roadLen = halfL * 2 + 5;
    // 道の両側と両端の壁(端の壁の向こうには出られない)
    addWallSegment(-halfW - 0.25, 0, WALL_THICKNESS, roadLen);
    // 東の壁は隠し部屋の入口(石像の台座の陰)で3つに分ける。
    // 真ん中の4の区間をひび割れ壁に置き換える(spawnHiddenRoomCustom)。
    const hiddenZ = STAGE17_HIDDEN_Z;
    const wallEnd = roadLen / 2;
    addWallSegment(halfW + 0.25, (wallEnd + hiddenZ + 2) / 2,
      WALL_THICKNESS, wallEnd - (hiddenZ + 2));
    addWallSegment(halfW + 0.25, hiddenZ, WALL_THICKNESS, 4);
    addWallSegment(halfW + 0.25, ((hiddenZ - 2) - wallEnd) / 2,
      WALL_THICKNESS, (hiddenZ - 2) + wallEnd);
    addWallSegment(0, halfL + 2.5, halfW * 2 + 1, WALL_THICKNESS);
    addWallSegment(0, -halfL - 2.5, halfW * 2 + 1, WALL_THICKNESS);

    // 両側のカビの海(歩けない。見た目だけの面+光るキノコ)
    const seaMat = new THREE.MeshStandardMaterial({ color: t.bossWall, roughness: 1, flatShading: true });
    stage17Ferment.seaMats.push(seaMat); // 発酵の進みで色が移る
    [-1, 1].forEach((side) => {
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(27, roadLen + 6), seaMat);
      sea.rotation.x = -Math.PI / 2;
      sea.position.set(side * (halfW + 13.5), 0.02, 0);
      sea.receiveShadow = true;
      if (window.scene) window.scene.add(sea);
      stageDecorations.push(sea);
    });
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const cluster = buildGlowMushroomClusterProp(t.glow, undefined, { withLight: false }); // 2026/12/13: 決戦ロードの16群れは点光源なし
      cluster.position.set(side * (halfW + 2.5 + Math.random() * 11), 0, -halfL + Math.random() * halfL * 2);
      cluster.scale.setScalar(1.3 + Math.random() * 0.9);
      if (window.scene) window.scene.add(cluster);
      stageDecorations.push(cluster);
    }

    // 入口→門の順に、封印の松明を両脇へ対で置く
    for (let i = 0; i < 8; i++) {
      const z = 28 - i * 8;
      spawnStage17SealingTorch(-halfW + 0.7, z);
      spawnStage17SealingTorch(halfW - 0.7, z);
    }

    // 歴代ボスの石像を両脇に交互に並べる(ステージ1〜16のボス。思い出ロード)
    const statueGroups: any[] = [];
    // ステージ10は証の祭壇(ボスなし)。ステージ11はバーガーファイター(idx95)を
    // 直接配置する作りのため STAGE_BOSS_TYPE_IDX に無く、石像だけ抜けていた
    // (2026/12/24 点検)。共通表へ足すと他モードの判定に波及するため、ここでだけ補う。
    const bossStages = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16];
    stage17Ferment.statueTotal = bossStages.length;
    bossStages.forEach((stageNo, i) => {
      const idx = stageNo === 11 ? 95
        : (typeof STAGE_BOSS_TYPE_IDX !== 'undefined') ? STAGE_BOSS_TYPE_IDX[stageNo] : undefined;
      if (typeof idx !== 'number') return;
      const side = i % 2 === 0 ? -1 : 1;
      const statueZ = 26 - i * 3.75;
      statueGroups.push(buildStage17BossStatue(idx, side * (halfW - 1.2), statueZ));
      // 石像の回想会話(調べると3択。読まなくても進行に影響なし)
      const bossName = (ENEMY_TYPES[idx] && ENEMY_TYPES[idx].name) || '歴代ボス';
      // 既読フラグは従来番号を維持(ステージ11は新規15番、12以降は従来どおり)
      const flagIndex = stageNo === 11 ? bossStages.length - 1 : (stageNo > 11 ? i - 1 : i);
      spawnStage17StatueSecret(side * (halfW - 2.2), statueZ, bossName, i, flagIndex);
    });

    // 通常宝箱1つ(西の道脇)。現行の参道には宝箱が無かったため新設し、
    // 隠しの金箱と合わせて宝箱は通常1＋隠し1にする(報告に明記)。
    if (!(typeof openedChestIds !== 'undefined' && openedChestIds.has(STAGE17_CHEST_ID))) {
      spawnChest(STAGE17_CHEST_POS.x, STAGE17_CHEST_POS.z, false, STAGE17_CHEST_ID);
    }

    // 隠し1か所: 石像の台座の陰のひび割れ壁の奥に金の宝箱(★4上限)。
    // 手がかりは3段階(胞子が台座に集まる→近づくと音とひび→Zで壊す)。
    // 奥の小部屋は既存の壁で囲む(奥と両脇を先に建てる)。
    addWallSegment(halfW + 4.5, hiddenZ, WALL_THICKNESS, 4.5);
    addWallSegment(halfW + 2.375, hiddenZ - 2, 4.75, WALL_THICKNESS);
    addWallSegment(halfW + 2.375, hiddenZ + 2, 4.75, WALL_THICKNESS);
    const alcoveFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(4.75, 4.5),
      new THREE.MeshStandardMaterial({ color: t.floor, roughness: 1, flatShading: true }),
    );
    alcoveFloor.rotation.x = -Math.PI / 2;
    alcoveFloor.position.set(halfW + 2.375, 0.03, hiddenZ);
    alcoveFloor.receiveShadow = true;
    if (window.scene) window.scene.add(alcoveFloor);
    stageDecorations.push(alcoveFloor);
    if (typeof spawnHiddenRoomCustom === 'function') {
      stage17HiddenRoom = spawnHiddenRoomCustom({
        id: STAGE17_HIDDEN_ID, stageNo: 17, floorIdx: 0,
        kind: 'chest', condition: 'direct',
        wallX: halfW + 0.25, wallZ: hiddenZ, axis: 'z', dir: 'E',
        roomX: halfW + 2.5, roomZ: hiddenZ,
        existingWall: { cx: halfW + 0.25, cz: hiddenZ, length: 4 },
      });
    }

    // 胞子・泡の粒子(発酵の全域演出。点光源なし)
    buildStage17SporePoints(halfW, halfL);
    applyStage17Fermentation(0);

    // プレイヤーは入口(南)から、門(-z方向)を向いて始める
    player.position.set(0, 0, halfL - 2);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => m.position.set(0, 0, halfL - 2 + 1.3 * (i + 1)));

    // 道の途中の敵: 腐った食べ物を中心に(カビの仲間も混ざる)
    const pool = lateStageEnemyIndices(t.mobNames);
    const rottenOnigiri = ENEMY_TYPES.findIndex((e: any) => e.name === 'くされおにぎり');
    const rottenEgg = ENEMY_TYPES.findIndex((e: any) => e.name === 'くさりたまご');
    if (rottenOnigiri >= 0) spawnEnemy(0, 17, [rottenOnigiri]);
    if (rottenEgg >= 0) spawnEnemy(0, 1, [rottenEgg]);
    if (pool.length) spawnEnemy(0, -15, pool);

    // 決戦の間の手前に回復スポット、その先に門
    spawnHealSpot(0, -27);
    spawnBossGate(0, -33, {
      label: t.gateLabel,
      desc: t.gateDesc,
      nextAction: () => setupLateStageBossArena(17),
    });

    // 当たり判定をつけても行けなくならない地点: 道の中央の線と、回復・門
    eventPropKeyPoints = [
      { x: 0, z: halfL - 2 }, { x: 0, z: 20 }, { x: 0, z: 10 }, { x: 0, z: 0 },
      { x: 0, z: -10 }, { x: 0, z: -20 }, { x: 0, z: -27 }, { x: 0, z: -33 },
      { x: STAGE17_CHEST_POS.x + 1.4, z: STAGE17_CHEST_POS.z },
      { x: halfW - 1.6, z: hiddenZ },
    ];
    addPropObstaclesFor(statueGroups); // 石像(台座)
  });

  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && (STORY as any).stage17FloorIntro) {
    scopedStoryTimeout(() => showDialogueOnce('stage17FloorIntro', (STORY as any).stage17FloorIntro), 400);
  }
}

/** 最終決戦に勝ったあと: 会話 → 麹の精が仲間になる → エンディング予約 → (続けて)通常のクリア処理 */
function runStage17Finale(next: () => void) {
  const done = () => {
    grantKojiSprite();
    if (typeof window.queueEnding === 'function') window.queueEnding(); // 島へ戻る時にエンディングを流す(初回のみ)
    next();
  };
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && (STORY as any).stage16FinalVictory) {
    showDialogueOnce('stage16FinalVictory', (STORY as any).stage16FinalVictory, done);
  } else {
    done();
  }
}

/**
 * 仲間にする(捕獲と同じ作り方。戦闘が終わるときにパーティ/ボックスへ入る)。
 * joinedMarker は「もう仲間にした」記録(openedChestIds に入るのでセーブされる)。二重に仲間にならない。
 */
function grantRecruitByName(typeName: string, joinedMarker: string, rarity: number = 4) {
  if (typeof openedChestIds === 'undefined' || openedChestIds.has(joinedMarker)) return;
  const type = ENEMY_TYPES.find((e: any) => e.name === typeName);
  if (!type) return;
  const baseHp = (typeof type.captureBaseHp === 'number') ? type.captureBaseHp : (type.baseHp as number);
  const level = (typeof window.calcCaptureLevel === 'function') ? window.calcCaptureLevel(rarity as any, false, currentStageNo ?? 16) : 1;
  const mpMax = (typeof window.calcMaxMp === 'function') ? window.calcMaxMp(level) : 30;
  const stats = (typeof window.calcRecruitStats === 'function')
    ? window.calcRecruitStats(baseHp, false)
    : { maxHp: Math.round(baseHp * 1.15), hp: Math.round(baseHp * 1.15 * 0.8), atk: Math.round(5 + baseHp / 9) };
  const fighter: any = {
    name: type.name, color: type.color, hp: stats.hp, maxHp: stats.maxHp, atk: stats.atk,
    typeRef: type, element: type.element, level, exp: 0, rarity,
    mp: mpMax, maxMp: mpMax, equips: { 頭: null, 服: null, 足: null },
  };
  if (typeof window.initFreshness === 'function') window.initFreshness(fighter);
  pendingRecruits.push({ fighter, type } as any);
  openedChestIds.add(joinedMarker);
  if (typeof window.markMonsterCaught === 'function') {
    const first = window.markMonsterCaught(type.name);
    if (first && typeof pendingDexNewRegistrations !== 'undefined') pendingDexNewRegistrations.push(type);
    // 2026/12/08 追加(全図鑑達成報酬): ストーリー加入でも図鑑の判定をその場で走らせる
    if (first && typeof window.checkDexMilestones === 'function') window.checkDexMilestones();
  }
  if (typeof window.showToast === 'function') window.showToast(`${type.name}が なかまに なった！`);
  // 2026/12/25修正(周BC): 加入保留(pendingRecruits)と加入記録(joinedMarker)を
  // 同じセーブに必ず一緒に書く。103/104は報酬付与(保存済み)→加入→フィナーレ
  // 会話の順で、会話中に再読み込みするとクリア回数・初回報酬だけが残り、
  // 「精」は保存されずに消えていた(再クリアで取り戻せるが2回目扱いになる)。
  // 101/102/麹の精も、加入後の倒れる演出中に再読み込みすると同じ形だった。
  if (typeof window.saveGame === 'function') window.saveGame(false);
}

/** 麹の精を仲間にする(ステージ16のクリア報酬) */
function grantKojiSprite() {
  grantRecruitByName('麹の精', 'stage16-koji-joined');
}

/** 倉庫(イベント第2章)の最後: 会話 → 報酬(コイン・実り)と梅干しの精 → (続けて)通常のクリア処理 */
function runEventWarehouseFinale(next: () => void) {
  // 2026/12/26修正(周CM): 完了コールバックが二度呼ばれても報酬・クリア回数を二重付与しない
  let finaleDone = false;
  const done = () => {
    if (finaleDone) return;
    finaleDone = true;
    let messages: string[] = [];
    if (typeof window.grantEventWarehouseClearRewards === 'function') messages = window.grantEventWarehouseClearRewards().messages;
    grantRecruitByName('梅干しの精', 'event-warehouse-ume-joined');
    if (typeof window.showToast === 'function') messages.forEach(m => window.showToast(m));
    next();
  };
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && (STORY as any).stage102FinalVictory) {
    showDialogueOnce('stage102FinalVictory', (STORY as any).stage102FinalVictory, done);
  } else {
    done();
  }
}

/** 難破船(イベント)の最後: 会話 → 報酬(コイン・実り)とブルーチーズの精 → (続けて)通常のクリア処理 */
function runEventWreckFinale(next: () => void) {
  // 2026/12/26修正(周CM): 完了コールバックが二度呼ばれても報酬・ランク報酬・クリア回数を二重付与しない
  let finaleDone = false;
  const done = () => {
    if (finaleDone) return;
    finaleDone = true;
    let messages: string[] = [];
    let firstClear = false;
    if (typeof window.grantEventWreckClearRewards === 'function') {
      const rewardResult = window.grantEventWreckClearRewards();
      messages = rewardResult.messages;
      firstClear = !!rewardResult.firstClear;
    }
    // 2026/12/04 追加(海賊ステージ作り替え): 周回の出来(撃破数・被ダメージ)でランク報酬を足す。
    // また、初回クリアで「船長の宝箱」を開けずに来た場合は、ここで中身を保証する
    // (宝物庫で開けた場合は二重に渡さない)。どちらも今回の航行を数えている時だけ。
    messages = [...messages, ...grantShip101RankRewards(firstClear)];
    grantRecruitByName('ブルーチーズの精', 'event-wreck-cheese-joined');
    if (typeof window.showToast === 'function') messages.forEach(m => window.showToast(m));
    ship101Run.active = false;
    next();
  };
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && (STORY as any).stage101FinalVictory) {
    showDialogueOnce('stage101FinalVictory', (STORY as any).stage101FinalVictory, done);
  } else {
    done();
  }
}

/**
 * 「魚のうらみ」(105) の最後: 会話 → 報酬(コイン・実り) → 通常のクリア処理
 */
function runEventFishGrudgeFinale(next: () => void) {
  // 2026/12/26修正(周CM): 完了コールバックが二度呼ばれても報酬・クリア回数を二重付与しない
  let finaleDone = false;
  const done = () => {
    if (finaleDone) return;
    finaleDone = true;
    let messages: string[] = [];
    if (typeof (window as any).grantEventFishGrudgeClearRewards === 'function') {
      messages = (window as any).grantEventFishGrudgeClearRewards().messages;
    }
    if (typeof window.showToast === 'function') messages.forEach(m => window.showToast(m));
    next();
  };
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && (STORY as any).stage105FinalVictory) {
    showDialogueOnce('stage105FinalVictory', (STORY as any).stage105FinalVictory, done);
  } else {
    done();
  }
}
window.runEventFishGrudgeFinale = runEventFishGrudgeFinale;

function lateStageTheme(no: number): LateStageTheme {
  return LATE_STAGE_THEMES[no] ?? LATE_STAGE_THEMES[14]!;
}

function setLateStageGuide(text: string) {
  const el = document.getElementById('stage-guide-hint');
  if (!el) return;
  el.textContent = text;
  el.style.display = 'block';
}

function setLateStageAtmosphere(no: number) {
  const t = lateStageTheme(no);
  scene.fog.color.setHex(t.fog);
  scene.fog.near = t.fogNear;
  scene.fog.far = t.fogFar;
  scene.background.setHex(t.bg);
  hemi.intensity = t.hemi;
  sun.intensity = t.sun;
  // 2026/12/13 追加(実機指摘): 光の色もテーマに合わせる。指定が無いステージは
  // 既定へ戻し、前のステージの色が残らないようにする。
  if (hemi.color) hemi.color.setHex(t.hemiSky ?? 0xffffff);
  if (hemi.groundColor) hemi.groundColor.setHex(t.hemiGround ?? 0x556b2f);
  if (sun.color) sun.color.setHex(t.sunColor ?? 0xfff6e0);
}

function lateStageEnemyIndices(names: string[]) {
  return names.map((name: string) => ENEMY_TYPES.findIndex((e: any) => e.name === name)).filter((i: number) => i >= 0);
}

function decorateLateStageVillage(no: number) {
  const t = lateStageTheme(no);
  // 村の広場に、ステージの色をした街灯・倒木・光る結晶を置く(ステージ13の村と同じ配置)。
  [[-3.8, -1.8], [3.8, -1.6], [-4.4, 2.3], [4.3, 2.1]].forEach(([x, z], i) => {
    const lamp = buildLamppost();
    lamp.position.set(x, 0, z);
    lamp.scale.setScalar(0.85 + (i % 2) * 0.08);
    scene.add(lamp);
    stageDecorations.push(lamp);
  });
  // 2026/12/13 修正(実機指摘): ステージ14の村は倒木・発光きのこではなく
  // 雪だまりと氷の結晶にする(街灯の暖かい光は雪国の村の明かりとして残す)。
  const log = no === 14 ? buildSnowMoundProp() : buildFallenLogProp(t.rock, t.glow);
  log.position.set(-2.4, 0, -2.6);
  log.rotation.y = Math.PI * 0.5;
  scene.add(log);
  stageDecorations.push(log);
  const crystal = no === 14 ? buildIceCrystalClusterProp(t.glow) : buildGlowMushroomClusterProp(t.glow);
  crystal.position.set(2.5, 0, -2.4);
  scene.add(crystal);
  stageDecorations.push(crystal);
}

function setupLateStage(no: number) {
  const t = lateStageTheme(no);
  // 2026/12/13追加(裏ボス龍): ステージ16突入時に龍GLBを先読みする。
  // 戦闘中に手組みモデルから差し替えないため、ボス戦開始前に間に合わせる。
  if (no === 16 && typeof (window as any).preloadDragonGlb === 'function') (window as any).preloadDragonGlb();
  captureUsesLeft = MAX_CAPTURE_USES;
  setRaftVisual(false);
  setLateStageGuide(t.introGuide);
  setupStageVillage(no, {
    atmosphereFn: () => setLateStageAtmosphere(no),
    wallColor: t.villageWall,
    floorColor: t.villageFloor,
    bgm: BGM_PATHS.village,
    seed: t.villageSeed,
    decorateFn: () => decorateLateStageVillage(no),
    enterDungeon: () => setupLateStageFloor1(no),
  });
  const introKey = `stage${no}Intro`;
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && (STORY as any)[introKey]) {
    showDialogueOnce(introKey, (STORY as any)[introKey]);
  }
}

/* =========================================================
   2026/12/04 追加(海賊ステージ作り替え): ステージ101「カビた難破船」の手作り3エリア構成。
   甲板(大砲と大波の主戦場)→ 船室(甲板の海賊を3体倒すと扉が開く)→ 宝物庫(宝の山の前に船長)。
   ランダム迷路だった頃の setupLateStageFloor1(101) を置き換える。座標系は従来の
   7列×13行(CELL=5)の床のまま: 甲板 z 12.5〜32.5 / 船室 z -7.5〜12.5 / 宝物庫 z -32.5〜-7.5。
   セーブ互換: 解放・クリア回数・章カウンタは eventGardenProgress 側で従来どおり。
   周回の出来(撃破数・被ダメージ)は ship101Run にだけ持ち、セーブには入れない。
--------------------------------------------------------- */
const SHIP101_TREASURE_Z = -7.5;   // 船室と宝物庫の仕切りの z
const SHIP101_DECK_KILLS_TO_OPEN = 3;

interface Ship101RunState {
  active: boolean;
  defeats: number;
  damageTaken: number;
  battleStartHp: Map<any, number>;
  chestOpened: boolean;
}
let ship101Run: Ship101RunState = { active: false, defeats: 0, damageTaken: 0, battleStartHp: new Map(), chestOpened: false };

interface Ship101TrackedEnemy { ref: any; area: 'deck' | 'cabin'; counted: boolean }
let ship101Tracked: Ship101TrackedEnemy[] = [];
let ship101DoorHandle: MazeRemovableWallHandle | null = null;
let ship101DoorMesh: any = null;
let ship101DoorOpen = false;
let ship101BarricadeHandle: MazeRemovableWallHandle | null = null;
let ship101BarricadeMeshes: any[] = [];
let ship101TreasureToastShown = false;
let ship101InteractCooldownUntil = 0;
let ship101HintUntil = 0;

interface Ship101Interactable {
  x: number; z: number; radius: number; hint: string;
  active: () => boolean;
  action: () => void;
}
let ship101Interactables: Ship101Interactable[] = [];

interface Ship101Washup { mesh: any; x: number; z: number; taken: boolean; appearT: number; exitT?: number; exitBaseScale?: number; exitBaseY?: number; exitBaseRotZ?: number }

/** 流れ着いた樽の浮き上がり傾き。sin(πt) は両端で角速度が最大
 *  (0.94rad/秒)へ跳んでいたため、両端1/4だけ包絡を掛ける
 *  (0.6秒・頂点0.18・両端0・拾う判定/報酬は不変) */
function ship101WashupTiltRad(appearT: number): number {
  const t = Math.max(0, Math.min(1, appearT));
  const inK = Math.min(1, t / 0.25);
  const outK = Math.min(1, (1 - t) / 0.25);
  const edge = (inK * inK * (3 - 2 * inK)) * (outK * outK * (3 - 2 * outK));
  return Math.sin(t * Math.PI) * 0.18 * edge;
}
let ship101Washups: Ship101Washup[] = [];

/** 実り(野いちご・木の実)を堆肥の保存状態へ足す(event-stage.ts の報酬と同じ経路) */
function addShip101Fruit(berries: number, nuts: number): void {
  if (typeof window.getCompostSaveState !== 'function' || typeof window.restoreCompostSaveState !== 'function') return;
  const state = window.getCompostSaveState();
  state.berries += berries;
  state.nuts += nuts;
  window.restoreCompostSaveState(state);
  // 2026/12/11 追加(獲得台帳): 101の実りも入場中の獲得として記録する
  if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') {
    (window as any).recordStageRunItem('berries', '野いちご', berries, '🍓');
    (window as any).recordStageRunItem('harvest:nuts', '木の実', nuts, '🌰');
  }
}

/** 101の小物を除去して形状・素材まで破棄する(2026/12/16 ループ13) */
function disposeShip101Object(mesh: any): void {
  if (!mesh) return;
  if (window.scene) window.scene.remove(mesh);
  if (mesh.parent) mesh.parent.remove(mesh);
  stageDecorations = stageDecorations.filter((d: any) => d !== mesh);
  if (typeof disposeStageGeometry === 'function') disposeStageGeometry(mesh);
}

function ship101Toast(text: string): void {
  if (typeof window.showToast === 'function') window.showToast(text);
}

function ship101Sfx(name: string): void {
  const sfx = (window as any).SFX;
  if (sfx && typeof sfx[name] === 'function') sfx[name]();
}

/* ---------- 小物 ---------- */
function buildShip101Mast(x: number, z: number): any {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, flatShading: true, roughness: 0.85 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 7.6, 8), wood);
  pole.position.y = 3.8;
  pole.castShadow = true;
  g.add(pole);
  const cross = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 0.18), wood);
  cross.position.y = 5.6;
  g.add(cross);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x2f8f6f, flatShading: true, roughness: 0.8 }));
  flag.position.set(0.62, 6.9, 0);
  g.add(flag);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.0, 0.5, 8), wood);
  base.position.y = 0.25;
  g.add(base);
  g.position.set(x, 0, z);
  if (window.scene) window.scene.add(g);
  stageDecorations.push(g);
  return g;
}

function buildShip101Cannon(x: number, z: number, rotY: number): any {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x54382a, flatShading: true, roughness: 0.85 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x3a3a44, flatShading: true, metalness: 0.55, roughness: 0.45 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 1.0), wood);
  base.position.y = 0.35;
  g.add(base);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 1.25, 10), iron);
  barrel.rotation.x = Math.PI / 2 - 0.12;
  barrel.position.set(0, 0.78, -0.15);
  g.add(barrel);
  [-1, 1].forEach((side) => {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.09, 10), wood);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 0.72, 0.3, 0.25);
    g.add(wheel);
  });
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  if (window.scene) window.scene.add(g);
  stageDecorations.push(g);
  return g;
}

function buildShip101Barrel(x: number, z: number, scale = 1): any {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, flatShading: true, roughness: 0.85 });
  const band = new THREE.MeshStandardMaterial({ color: 0xc9a227, flatShading: true, metalness: 0.4, roughness: 0.4 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.95, 10), wood);
  body.position.y = 0.48;
  body.castShadow = true;
  g.add(body);
  [0.22, 0.74].forEach((y) => {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.07, 10), band);
    ring.position.y = y;
    g.add(ring);
  });
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  if (window.scene) window.scene.add(g);
  stageDecorations.push(g);
  return g;
}

function buildShip101Crates(x: number, z: number): any {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x9a7443, flatShading: true, roughness: 0.9 });
  const crate1 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 1.5), wood);
  crate1.position.y = 0.5;
  crate1.castShadow = true;
  g.add(crate1);
  const crate2 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 1.1), wood);
  crate2.position.set(0.15, 1.4, 0.1);
  crate2.rotation.y = 0.4;
  g.add(crate2);
  const crate3 = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), wood);
  crate3.position.set(-1.15, 0.35, 0.55);
  g.add(crate3);
  g.position.set(x, 0, z);
  if (window.scene) window.scene.add(g);
  stageDecorations.push(g);
  return g;
}

function buildShip101TreasurePile(x: number, z: number): any {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9a13c, flatShading: true, metalness: 0.55, roughness: 0.35 });
  const mound = new THREE.Mesh(new THREE.ConeGeometry(2.3, 1.5, 12), gold);
  mound.position.y = 0.75;
  g.add(mound);
  for (let i = 0; i < 7; i++) {
    const coin = new THREE.Mesh(new THREE.SphereGeometry(0.22 + (i % 3) * 0.07, 8, 6), gold);
    const a = i * 2.4;
    coin.position.set(Math.cos(a) * (1.2 + (i % 2) * 0.5), 0.35 + (i % 3) * 0.35, Math.sin(a) * (1.2 + (i % 2) * 0.5));
    g.add(coin);
  }
  const gemColors = [0xff5a6f, 0x5be0b8, 0x7dc4ff];
  gemColors.forEach((color, i) => {
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), new THREE.MeshBasicMaterial({ color }));
    gem.position.set((i - 1) * 0.85, 1.55 + (i % 2) * 0.2, 0.3 - (i % 2) * 0.5);
    g.add(gem);
  });
  g.position.set(x, 0, z);
  if (window.scene) window.scene.add(g);
  stageDecorations.push(g);
  return g;
}

function buildShip101Door(x: number, z: number): any {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x54382a, flatShading: true, roughness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a2718, flatShading: true, roughness: 0.9 });
  const panel = new THREE.Mesh(new THREE.BoxGeometry(2.9, 3.1, 0.24), wood);
  panel.position.y = 1.55;
  g.add(panel);
  [0.8, 1.6, 2.4].forEach((y) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.16, 0.3), dark);
    beam.position.y = y;
    g.add(beam);
  });
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xd9b84a, flatShading: true, metalness: 0.6, roughness: 0.35 }));
  knob.position.set(1.15, 1.5, 0.2);
  g.add(knob);
  g.position.set(x, 0, z);
  if (window.scene) window.scene.add(g);
  stageDecorations.push(g);
  return g;
}

function ship101Plaque(lines: { text: string; size: number; color: string }[], x: number, y: number, z: number, rotY = 0): void {
  if (typeof (window as any).buildAltarPlaque !== 'function') return;
  const plaque = (window as any).buildAltarPlaque(lines, '#3a2c1c', '#d9b84a', 2.2, 0.62);
  plaque.position.set(x, y, z);
  plaque.rotation.y = rotY;
  if (window.scene) window.scene.add(plaque);
  stageDecorations.push(plaque);
}

/* ---------- セットアップ ---------- */
function setupStage101Ship(): void {
  const t = lateStageTheme(101);
  currentStageNo = 101;
  currentMapMode = 'stage';
  setLateStageGuide(t.floorGuide);
  if (typeof playBgm === 'function') playBgm(getStageBgm(101));

  withSeededRandom(t.floorSeed, () => {
    clearStageObjects();
    applyStageMazeSize(101);
    setupMazeFloor();
    setLateStageAtmosphere(101);
    wallMat.color.setHex(t.wall);
    mazeFloorMat.color.setHex(t.floor);
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';

    // 周回トラッキングと船内ギミックの状態を、入るたびに最初からにする(セーブには入れない)。
    ship101Run = { active: true, defeats: 0, damageTaken: 0, battleStartHp: new Map(), chestOpened: false };
    ship101Tracked = [];
    ship101Interactables = [];
    ship101Washups = [];
    ship101DoorOpen = false;
    ship101BarricadeMeshes = [];
    ship101TreasureToastShown = false;

    // 船体(外周の壁)。床は 7×13 セル = x ±17.5 / z ±32.5。
    addWallSegment(0, -32.5, 35.5, WALL_THICKNESS);
    addWallSegment(0, 32.5, 35.5, WALL_THICKNESS);
    addWallSegment(-17.5, 0, WALL_THICKNESS, 65.5);
    addWallSegment(17.5, 0, WALL_THICKNESS, 65.5);
    // 甲板⇔船室の仕切り(z=12.5)。中央の扉(幅3)だけ開閉する。
    addWallSegment(-9.5, SHIP101_DECK_Z, 16, WALL_THICKNESS);
    addWallSegment(9.5, SHIP101_DECK_Z, 16, WALL_THICKNESS);
    ship101DoorHandle = addRemovableWallSegment(0, SHIP101_DECK_Z, 3, WALL_THICKNESS);
    ship101DoorMesh = buildShip101Door(0, SHIP101_DECK_Z);
    ship101Plaque([{ text: '船室', size: 30, color: '#ffe9b0' }], 0, 3.6, SHIP101_DECK_Z + 0.4);
    // 船室⇔宝物庫の仕切り(z=-7.5)。中央は開いたアーチ(幅4.5)。
    addWallSegment(-9.75, SHIP101_TREASURE_Z, 15.5, WALL_THICKNESS);
    addWallSegment(9.75, SHIP101_TREASURE_Z, 15.5, WALL_THICKNESS);
    // 貨物室(甲板の南西)。北の壁と東の壁で囲み、東の出入口を樽のバリケードで塞ぐ。
    addWallSegment(-14.25, 23.5, 6.5, WALL_THICKNESS);
    addWallSegment(-11, 26.25, WALL_THICKNESS, 5.5);
    addWallSegment(-11, 31.75, WALL_THICKNESS, 1.5);
    ship101BarricadeHandle = addRemovableWallSegment(-11, 30, WALL_THICKNESS, 2);
    ship101BarricadeMeshes = [buildShip101Barrel(-11, 29.4), buildShip101Barrel(-11, 30.6), buildShip101Barrel(-11, 30, 0.9)];
    ship101BarricadeMeshes[2]!.position.y = 0.95;

    // 甲板の小物: マスト2本(大波の安全地帯)、荷物台(安全地帯)、大砲2門、樽と木箱。
    const mastW = buildShip101Mast(-10, 19);
    const mastE = buildShip101Mast(10, 19);
    const platform = buildShip101Crates(12.5, 27.5);
    buildShip101Crates(-15.5, 14.5);
    buildShip101Barrel(15.5, 22.5);
    buildShip101Barrel(-15.8, 29.5);
    const cannonA = buildShip101Cannon(-4, 28, -Math.PI / 2);   // バリケード狙い(西向き)
    const cannonB = buildShip101Cannon(5, 27, Math.PI);          // 甲板の敵狙い(北向き)
    // 船室の小物: 机(船長の日誌)と棚代わりの木箱。
    const desk = buildShip101Crates(13, 6);
    desk.scale.setScalar(0.8);
    ship101Plaque([{ text: '船長の日誌', size: 26, color: '#ffe9b0' }], 13, 2.2, 6);
    buildShip101Barrel(-13, 9);
    buildShip101Barrel(14.5, -4);
    // 宝物庫: 宝の山と、その前に立つ船長。金の延べ棒っぽい木箱も脇に。
    const pile = buildShip101TreasurePile(0, -27);
    const captainIdx = ENEMY_TYPES.findIndex((e: any) => e.name === 'カビカビ船長');
    let captainFigure: any = null;
    if (captainIdx >= 0 && typeof ENEMY_TYPES[captainIdx]!.build === 'function') {
      captainFigure = ENEMY_TYPES[captainIdx]!.build();
      captainFigure.scale.setScalar(1.55);
      captainFigure.position.set(0, 0, -20.5);
      captainFigure.rotation.y = Math.PI; // 入ってくるプレイヤーの方を向く
      if (window.scene) window.scene.add(captainFigure);
      stageDecorations.push(captainFigure);
    }
    ship101Plaque([{ text: 'カビカビ船長', size: 30, color: '#ffd7d7' }], 0, 4.6, -20.5);
    const glowProps: any[] = [];
    [[-14, -29], [14, -29], [-15, -12], [15, -12]].forEach(([gx, gz]) => {
      const cluster = buildGlowMushroomClusterProp(t.glow);
      cluster.position.set(gx, 0, gz);
      if (window.scene) window.scene.add(cluster);
      stageDecorations.push(cluster);
      glowProps.push(cluster);
    });

    // プレイヤーは甲板の南(入口)から。
    player.position.set(0, 0, 29);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => m.position.set((i - 1) * 0.7, 0, Math.min(29 + 1.3 * (i + 1), 31.4)));

    // 敵の配置(エリアごとに役割を分ける)。単一種のプールは天候の置き換えを受けない。
    const idxByName = (name: string) => ENEMY_TYPES.findIndex((e: any) => e.name === name);
    const pirate = idxByName('カビパン海賊');
    const gunner = idxByName('カビみかん砲手');
    const lookout = idxByName('カビハム見張り');
    const deckhand = idxByName('カビもち甲板員');
    const navigator = idxByName('カビきのこ航海士');
    const chef = idxByName('カビケーキ調理長');
    const spawnTracked = (idx: number, x: number, z: number, area: 'deck' | 'cabin') => {
      if (idx < 0) return;
      const before = enemies.length;
      spawnEnemy(x, z, [idx]);
      if (enemies.length > before) ship101Tracked.push({ ref: enemies[enemies.length - 1], area, counted: false });
    };
    // 甲板: 見張り・甲板員・砲手・航海士・海賊 (2026/12/08: 船員3種を追加して顔ぶれを増やした)
    spawnTracked(lookout, 8, 26, 'deck');
    spawnTracked(deckhand, -6, 17.5, 'deck');
    spawnTracked(gunner, 12, 15.5, 'deck');
    spawnTracked(navigator, -13, 15, 'deck');
    spawnTracked(pirate, 2, 21, 'deck');
    // 船室: 海賊・調理長・見張り
    spawnTracked(pirate, -8, 4, 'cabin');
    spawnTracked(chef, 8, 8, 'cabin');
    spawnTracked(lookout, 0, -3, 'cabin');

    spawnHealSpot(0, 2);
    // 2026/12/11 追加(実機報告の横展開): 船の作り替えで仲良し2人組(カビパン海賊＋
    // カビみかん砲手)の配置が抜けていたため、船室の西側に置く。
    if (typeof spawnFriendlyPairAt === 'function') spawnFriendlyPairAt(101, 0, -14, 2);
    // 宝物庫の手前(船長の前)が対決の入口。既存のボスゲート→アリーナの流れを使う。
    spawnBossGate(0, -23, {
      label: 'カビカビ船長に 立ち向かいますか？',
      desc: '宝の山を守る船長が、こちらを にらんでいる',
      nextAction: () => setupLateStageBossArena(101),
    });
    // 宝箱: 貨物室(通常箱・固定ID)と船室(通常箱・固定ID)。
    if (typeof spawnChest === 'function') {
      spawnChest(-14.5, 28, false, 'stage101-cargo-chest');
      spawnChest(-13, -4, false, 'stage101-cabin-chest');
    }

    configureLateStageEventMechanic(101, [], 7, 13, new Set<string>());

    // 当たり判定をつけても行けなくならない地点: 出発点・扉・回復・宝箱・日誌・対決の入口。
    eventPropKeyPoints = [
      { x: 0, z: 29 }, { x: 0, z: 20 }, { x: 0, z: SHIP101_DECK_Z },
      { x: 0, z: 2 }, { x: 0, z: -3 }, { x: 13, z: 6 },
      { x: -14.5, z: 28 }, { x: -13, z: -4 }, { x: 7, z: -24 }, { x: 0, z: -23 }, { x: 0, z: -15 },
    ];
    addPropObstaclesFor([mastW, mastE, platform, cannonA, cannonB, pile, ...glowProps]);
    if (captainFigure) addPropObstaclesFor([captainFigure]);

    registerShip101Interactables();
  });

  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && (STORY as any).stage101FloorIntro) {
    scopedStoryTimeout(() => showDialogueOnce('stage101FloorIntro', (STORY as any).stage101FloorIntro), 400);
  }
}

/* ---------- 101専用の調べもの・仕掛け ---------- */
function buildShip101CaptainChest(x: number, z: number): any {
  const mesh = (typeof window.buildChest === 'function') ? window.buildChest() : new THREE.Group();
  // 金の宝箱の見た目(spawnChest の金箱と同じ色づけ)
  mesh.traverse((child: any) => {
    if (!child.material?.color) return;
    child.material.color.setHex(child.material.color.getHex() === 0xd9a13c ? 0xffd447 : 0xb87818);
    child.material.emissive?.setHex(0x4a2600);
    if (child.material.emissiveIntensity !== undefined) child.material.emissiveIntensity = 0.35;
  });
  mesh.position.set(x, 0, z);
  if (window.scene) window.scene.add(mesh);
  stageDecorations.push(mesh);
  // 2026/12/13 追加: 宝箱の見た目なので当たり判定も付ける(開けても残るため外さない)
  if (typeof (window as any).addChestObstacle === 'function') (window as any).addChestObstacle(x, z);
  return mesh;
}

function registerShip101Interactables(): void {
  // 船室の扉(閉じている間だけ)。あと何体倒せば開くかを教える。
  ship101Interactables.push({
    x: 0, z: SHIP101_DECK_Z, radius: 2.4, hint: `${interactKeyLabel()} で 扉をしらべる`,
    active: () => !ship101DoorOpen,
    action: () => {
      const left = Math.max(0, SHIP101_DECK_KILLS_TO_OPEN - countShip101DeckDefeats());
      ship101Toast(left > 0
        ? `船室の扉は かたく閉ざされている。甲板の海賊を あと${left}体 倒すと 開きそうだ`
        : '船室の扉が 開いている');
    },
  });
  // 大砲A: 貨物室のバリケードを壊す(1回だけ)。
  ship101Interactables.push({
    x: -4, z: 28, radius: 2.3, hint: `${interactKeyLabel()} で 大砲を撃つ`,
    active: () => !!ship101BarricadeHandle,
    action: () => {
      ship101Sfx('hitBig');
      if (typeof (window as any).triggerFieldRumble === 'function') (window as any).triggerFieldRumble(900);
      if (ship101BarricadeHandle) {
        // 2026/12/16 修正(モーション点検ループ14): 樽が壁の沈下に追従せず
        // 二値で消えていた。followersで一緒に沈め、破棄は沈み切ってから。
        // 当たり判定は従来どおり即時に外れる。
        removeRemovableWallSegment(ship101BarricadeHandle, { followers: ship101BarricadeMeshes });
        ship101BarricadeHandle = null;
      } else {
        ship101BarricadeMeshes.forEach((m) => disposeShip101Object(m));
      }
      ship101BarricadeMeshes = [];
      ship101Toast('大砲が 火を吹いた！ 貨物室のバリケードが 吹き飛んだ！');
    },
  });
  // 大砲B: 甲板の敵を1体、遠くから倒す(1回だけ)。倒した分は扉の条件にも数える。
  let cannonBUsed = false;
  ship101Interactables.push({
    x: 5, z: 27, radius: 2.3, hint: `${interactKeyLabel()} で 大砲を撃つ`,
    active: () => !cannonBUsed,
    action: () => {
      const target = ship101Tracked
        .filter((tr) => tr.area === 'deck' && tr.ref && tr.ref.alive)
        .sort((a, b) => Math.hypot(a.ref.mesh.position.x - 5, a.ref.mesh.position.z - 27)
          - Math.hypot(b.ref.mesh.position.x - 5, b.ref.mesh.position.z - 27))[0];
      if (!target) { ship101Toast('ねらえるてきが 甲板にいない'); return; }
      cannonBUsed = true;
      ship101Sfx('hitBig');
      if (typeof (window as any).triggerFieldRumble === 'function') (window as any).triggerFieldRumble(900);
      target.ref.alive = false;
      if (target.ref.mesh) {
        // 2026/12/16 修正(モーション点検ループ21): 撃破判定・扉カウントは
        // 従来どおり即時だが、姿だけ二値で消えていた。共通フェードで
        // 消し、破棄はフェード側(場面切替時は片付け側)が行う。
        if (typeof (window as any).beginEnemyMeshFadeOut === 'function') {
          (window as any).beginEnemyMeshFadeOut(target.ref.mesh);
        } else if (window.scene) {
          window.scene.remove(target.ref.mesh);
          if (typeof window.disposeModel === 'function') window.disposeModel(target.ref.mesh);
        }
      }
      ship101Toast(`大砲が ${target.ref.type?.name || '海賊'} を 吹き飛ばした！`);
    },
  });
  // 船長の日誌(船室の机)。何度でも読める。
  ship101Interactables.push({
    x: 13, z: 6, radius: 2.3, hint: `${interactKeyLabel()} で 日誌を読む`,
    active: () => true,
    action: () => {
      if (typeof window.showDialogue !== 'function') return;
      window.showDialogue([
        '船長の日誌が、開いたまま残されている。',
        { name: '船長の日誌', text: '「……ワシらは、食べてもらえる日を 待っていただけなのに。冷蔵庫の奥、棚の奥、弁当箱の ふたの裏……。忘れられた場所で、カビだけが 育っていった」' },
        { name: '船長の日誌', text: '「カビは 見える所だけじゃない。根っこは 奥まで 入りこんでいる。だから、カビが見えた食べ物は、もったいなくても 食べちゃいけない。それが ワシらからの 警告だ」' },
        { name: 'あなた', text: '（傷む前に食べきる。とっておくなら、冷やす・干す・ぴっちり包む。……日誌の最後に、そう書き足しておこう）' },
      ]);
    },
  });
  // 船長の宝箱(宝物庫の金の宝箱)。今回の航行で1回だけ開けられる。
  const chestMesh = buildShip101CaptainChest(7, -24);
  ship101Interactables.push({
    x: 7, z: -24, radius: 2.3, hint: `${interactKeyLabel()} で 船長の宝箱を開ける`,
    active: () => !ship101Run.chestOpened,
    action: () => openShip101CaptainChest(chestMesh),
  });
}

/** 船長の宝箱を開ける。初回の航行は固定の中身(レア消費アイテム+実り大量)、周回は抽選。 */
function openShip101CaptainChest(mesh: any): void {
  if (ship101Run.chestOpened) return;
  ship101Run.chestOpened = true;
  ship101Sfx('goldChest');
  // 2026/12/15 修正(夜間点検): 全体を瞬時に回すのではなく、通常の宝箱と同じ
  // 蓋アニメ(lidHinge)で開け、開けた状態を保持する。
  if (mesh) {
    if (typeof triggerChestOpenAnimation === 'function') {
      triggerChestOpenAnimation({ mesh });
    } else if (mesh.userData && mesh.userData.lidHinge) {
      mesh.userData.lidHinge.rotation.x = -2.05;
    }
  }
  const firstRun = !(typeof eventGardenProgress !== 'undefined' && eventGardenProgress && (eventGardenProgress as any).wreckClears > 0);
  if (firstRun) {
    if (typeof consumables !== 'undefined' && consumables) (consumables as any).potionMax = ((consumables as any).potionMax || 0) + 1;
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem('consumable:potionMax', 'まんたんぐすり', 1, '🧪');
    addShip101Fruit(8, 6);
    ship101Toast('船長の宝箱を開けた！ まんたんぐすり×1 / 野いちご+8 / 木の実+6');
  } else {
    const roll = Math.random();
    if (roll < 0.4) {
      addShip101Fruit(5, 4);
      ship101Toast('船長の宝箱を開けた！ 実りの山だった！ 野いちご+5 / 木の実+4');
    } else if (roll < 0.75) {
      const coins = 700;
      if (typeof window.coins === 'number') window.coins += coins;
      if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(coins);
      if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
      ship101Toast(`船長の宝箱を開けた！ 金貨の山だった！ +${coins}コイン`);
    } else {
      if (typeof consumables !== 'undefined' && consumables) (consumables as any).potionMax = ((consumables as any).potionMax || 0) + 1;
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem('consumable:potionMax', 'まんたんぐすり', 1, '🧪');
      addShip101Fruit(2, 0);
      ship101Toast('船長の宝箱を開けた！ まんたんぐすり×1 / 野いちご+2');
    }
  }
  if (typeof window.saveGame === 'function') window.saveGame(false);
}

/** 甲板で倒した(捕獲した・大砲で倒した)敵の数 */
function countShip101DeckDefeats(): number {
  return ship101Tracked.filter((tr) => tr.area === 'deck' && tr.counted).length;
}

function openShip101CabinDoor(): void {
  ship101DoorOpen = true;
  if (ship101DoorHandle) {
    // 2026/12/16 修正(モーション点検ループ14): 船室扉も壁沈下へ追従させる
    removeRemovableWallSegment(ship101DoorHandle, { followers: ship101DoorMesh ? [ship101DoorMesh] : [] });
    ship101DoorHandle = null;
  } else if (ship101DoorMesh) {
    disposeShip101Object(ship101DoorMesh);
  }
  ship101DoorMesh = null;
  ship101Sfx('warp');
  setLateStageGuide('難破船：船室が開いた！ 奥の宝物庫で 船長が待っている');
  ship101Toast('船室の扉が開いた！ 奥へ進もう');
}

/** 大波が引いたあと: 甲板に実りや小コイン入りの樽が流れ着く(同時に最大4つ) */
function onShip101WaveFinished(): void {
  if (!ship101Run.active || currentMapMode !== 'stage') return;
  // 退場演出の途中で次の波が来ても、取り除く樽は破棄まで済ませる
  for (const w of ship101Washups) if (w.taken) disposeShip101Object(w.mesh);
  ship101Washups = ship101Washups.filter((w) => !w.taken);
  for (let i = 0; i < 2 && ship101Washups.length < 4; i++) {
    const x = -13 + Math.random() * 26;
    const z = 20 + Math.random() * 10;
    const mesh = buildShip101Barrel(x, z, 0.9);
    // 2026/12/16 修正(モーション点検ループ13): 樽が二値出現していたため、
    // 波に運ばれて浮き上がる形で連続化する(報酬・条件は不変)。
    mesh.position.y = -0.85;
    ship101Washups.push({ mesh, x, z, taken: false, appearT: 0 });
  }
  if (ship101Washups.length) ship101Toast('波が 樽を運んできた！ 近づくと 中身が手に入る');
}

/** 101の毎フレーム更新(updateLateStageEventMechanic から呼ばれる) */
function updateShip101(dt: number): void {
  if (!ship101Run.active || currentStageNo !== 101 || currentMapMode !== 'stage') return;

  // 敵の撃破を数える(戦闘で倒した・捕獲した・大砲で倒した、すべて alive=false で分かる)。
  for (const tr of ship101Tracked) {
    if (tr.counted || !tr.ref || tr.ref.alive) continue;
    tr.counted = true;
    ship101Run.defeats++;
    if (tr.area === 'deck' && !ship101DoorOpen) {
      const n = countShip101DeckDefeats();
      if (n >= SHIP101_DECK_KILLS_TO_OPEN) openShip101CabinDoor();
      else ship101Toast(`甲板の海賊を倒した！ 船室の扉まで あと${SHIP101_DECK_KILLS_TO_OPEN - n}体`);
    }
  }

  const playerRef = (window as any).player;
  if (!playerRef) return;
  const px = playerRef.position.x;
  const pz = playerRef.position.z;

  // 宝物庫に入ったときの案内(1回だけ)
  if (!ship101TreasureToastShown && pz < SHIP101_TREASURE_Z) {
    ship101TreasureToastShown = true;
    ship101Toast('宝物庫だ！ 宝の山の前に、船長が立っている……');
  }

  // 流れ着いた樽: 浮き上がり演出を進め、近づくと自動で拾う
  for (const w of ship101Washups) {
    if (w.taken) {
      // 報酬は即時のまま、樽だけ浮き上がって縮んで消す(二値消失の解消)
      if (typeof w.exitT === 'number' && w.exitT < 1) {
        w.exitT = Math.min(1, w.exitT + Math.max(0, dt || 0) / 0.4);
        const baseScale = typeof w.exitBaseScale === 'number' ? w.exitBaseScale : 0.9;
        const exitEase = lateStageExitEase01(w.exitT);
        const sc = baseScale * Math.max(0.001, 1 - exitEase);
        w.mesh.scale.set(sc, sc, sc);
        w.mesh.position.y = (w.exitBaseY || 0) + exitEase * 0.55;
        // loop51フィールド: 浮き上がり途中(傾き最大0.18)で拾うと、退場の
        // 傾きが0から始まって姿勢が跳んでいた。拾った瞬間の傾きから
        // 終端0.35へ寄せる(浮き上がり完了後に拾えば従来どおり0→0.35。
        // 退場長0.4秒・終端・報酬は不変)
        const baseRotZ = typeof w.exitBaseRotZ === 'number' ? w.exitBaseRotZ : 0;
        w.mesh.rotation.z = baseRotZ + (0.35 - baseRotZ) * exitEase;
        if (w.exitT >= 1) disposeShip101Object(w.mesh);
      }
      continue;
    }
    if (w.appearT < 1) {
      w.appearT = Math.min(1, w.appearT + Math.max(0, dt || 0) / 0.6);
      const k = 1 - Math.pow(1 - w.appearT, 3);
      w.mesh.position.y = -0.85 + k * 0.85;
      w.mesh.rotation.z = ship101WashupTiltRad(w.appearT); // loop52: 両端の角速度跳びを消す
      if (w.appearT >= 1) { w.mesh.position.y = 0; w.mesh.rotation.z = 0; }
    }
    if (Math.hypot(px - w.x, pz - w.z) < 1.5) {
      w.taken = true;
      w.exitT = 0;
      w.exitBaseScale = w.mesh.scale ? w.mesh.scale.x : 0.9;
      w.exitBaseY = w.mesh.position.y;
      w.exitBaseRotZ = w.mesh.rotation ? w.mesh.rotation.z : 0;
      ship101Sfx('pickup');
      if (Math.random() < 0.6) {
        const berries = 1 + Math.floor(Math.random() * 2);
        addShip101Fruit(berries, 0);
        ship101Toast(`流れ着いた樽を開けた！ 野いちご+${berries}`);
      } else {
        const coins = 40 + Math.floor(Math.random() * 51);
        if (typeof window.coins === 'number') window.coins += coins;
      if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(coins);
        if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
        ship101Toast(`流れ着いた樽を開けた！ +${coins}コイン`);
      }
      if (typeof window.saveGame === 'function') window.saveGame(false);
    }
  }

  // 調べもの(Z / Enter / Space)。会話・確認・戦闘の最中は反応しない(隠し要素と同じ決まり)。
  if ((window as any).dialogueOpen || (window as any).confirmDialogOpen || (window as any).battleState) return;
  const keys = (window as any).keys || {};
  for (const item of ship101Interactables) {
    if (!item.active()) continue;
    if (Math.hypot(px - item.x, pz - item.z) > item.radius) continue;
    if ((keys['z'] || keys['enter'] || keys[' ']) && performance.now() > ship101InteractCooldownUntil) {
      ship101InteractCooldownUntil = performance.now() + 900;
      item.action();
      return;
    }
    if (performance.now() > ship101HintUntil) {
      ship101HintUntil = performance.now() + 2200;
      ship101Toast(item.hint);
    }
  }
}

/* ---------- 周回ランク(撃破数・被ダメージ) ---------- */
function ship101TrackBattleStart(): void {
  if (!ship101Run.active || currentStageNo !== 101) return;
  ship101Run.battleStartHp.clear();
  const fighters = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
  fighters.forEach((f: any) => ship101Run.battleStartHp.set(f, f.hp));
}
function ship101TrackBattleEnd(): void {
  if (!ship101Run.active || currentStageNo !== 101) return;
  if (ship101Run.battleStartHp.size === 0) return;
  const fighters = (typeof window.getAllFighters === 'function') ? window.getAllFighters() : [];
  fighters.forEach((f: any) => {
    const start = ship101Run.battleStartHp.get(f);
    if (typeof start === 'number') ship101Run.damageTaken += Math.max(0, start - Math.max(0, f.hp));
  });
  ship101Run.battleStartHp.clear();
}
(window as any).ship101TrackBattleStart = ship101TrackBattleStart;
(window as any).ship101TrackBattleEnd = ship101TrackBattleEnd;

/** ランクの判定(純粋関数。テストからも確認できるよう window に出す) */
function computeShip101Rank(defeats: number, damageTaken: number): 'S' | 'A' | 'B' {
  if (defeats >= 8 && damageTaken <= 400) return 'S';
  if (defeats >= 5 && damageTaken <= 900) return 'A';
  return 'B';
}
(window as any).computeShip101Rank = computeShip101Rank;

/**
 * クリア時のランク報酬と、初回の「船長の宝箱」の保証(runEventWreckFinale から呼ばれる)。
 * 今回の航行を数えていないとき(テスト等)は何もしない。戻り値は表示メッセージ。
 */
function grantShip101RankRewards(firstClear: boolean): string[] {
  if (!ship101Run.active) return [];
  const messages: string[] = [];
  // 初回: 宝物庫で宝箱を開けずに船長を倒した場合は、ここで中身を渡す(金の宝箱の演出つき)。
  if (firstClear && !ship101Run.chestOpened) {
    ship101Run.chestOpened = true;
    ship101Sfx('goldChest');
    if (typeof consumables !== 'undefined' && consumables) (consumables as any).potionMax = ((consumables as any).potionMax || 0) + 1;
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem('consumable:potionMax', 'まんたんぐすり', 1, '🧪');
    addShip101Fruit(8, 6);
    messages.push('船長の宝箱を開けた！ まんたんぐすり×1 / 野いちご+8 / 木の実+6');
  }
  const rank = computeShip101Rank(ship101Run.defeats, ship101Run.damageTaken);
  const table = {
    S: { coins: 800, berries: 4, nuts: 3 },
    A: { coins: 400, berries: 2, nuts: 2 },
    B: { coins: 150, berries: 1, nuts: 1 },
  } as const;
  const reward = table[rank];
  if (typeof window.coins === 'number') window.coins += reward.coins;
  if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(reward.coins);
  addShip101Fruit(reward.berries, reward.nuts);
  if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  if (typeof window.saveGame === 'function') window.saveGame(false);
  messages.push(`難破船ランク【${rank}】！ +${reward.coins}コイン / 野いちご+${reward.berries} / 木の実+${reward.nuts}（撃破${ship101Run.defeats}体・被ダメージ${ship101Run.damageTaken}）`);
  return messages;
}

function setupLateStageFloor1(no: number) {
  // 2026/12/04 変更(eb): ステージ17は迷路ではなく決戦ロード(一本道)。専用の作り方へ分岐する。
  if (no === 17) { setupStage17Road(); return; }
  // イベントステージ(101〜104)は村のセットアップを通らないため、ここで捕獲回数を回復する。
  // (他ステージは村セットアップ側で回復している。回復しないと前のステージで使い切ったまま
  //  イベント限定の敵が捕獲できなくなっていた)
  if (no >= 101) {
    captureUsesLeft = MAX_CAPTURE_USES;
  }
  clearLateStageInteractables();
  // 2026/12/13 追加(ステージ16刷新): トロッコの乗車状態は場面切替で必ず解く
  stage16Ride = null;
  (window as any).stage16TrolleyRiding = false;
  // 2026/12/14 追加(移動はトロッコだけ): 徒歩範囲も場面切替で必ず解く
  stage16WalkZones = [];
  // 2026/12/04 変更(海賊ステージ作り替え): 101はランダム迷路をやめ、甲板→船室→宝物庫の
  // 手作り3エリア構成にした(setupStage101Ship)。102〜104は従来どおり迷路生成。
  if (no === 101) { setupStage101Ship(); return; }
  const t = lateStageTheme(no);
  currentStageNo = no;
  currentMapMode = 'stage';
  setLateStageGuide(t.floorGuide);
  if (typeof playBgm === 'function') playBgm(getStageBgm(no));

  withSeededRandom(t.floorSeed, () => {
    clearStageObjects();
    const stageMazeSize = applyStageMazeSize(no);
    setupMazeFloor();
    setLateStageAtmosphere(no);
    wallMat.color.setHex(t.wall);
    mazeFloorMat.color.setHex(t.floor);

    const cols = typeof window.MAZE_COLS === 'number' ? window.MAZE_COLS : MAZE_COLS;
    const rows = typeof window.MAZE_ROWS === 'number' ? window.MAZE_ROWS : MAZE_ROWS;
    const eventKenneyEnvironment = spawnEventKenneyEnvironment(no, cols, rows);

    const grid = generateMaze(cols, rows, { roomCount: stageMazeSize.roomCount ?? t.roomCount });
    braidMaze(grid, cols, rows);
    if (no === 102) spawnEventKenneyMazeWalls(eventKenneyEnvironment, grid, cols, rows);
    const bossCell = findFarthestCell(grid, cols, rows);
    resetExploration(grid, t.mapLabel, 0, 0, [bossCell]);
    // 2026/12/13 追加(ステージ14刷新): 配置台帳を開始し、敵・宝箱・かき氷の山・
    // 凍った床・飾り・隠し部屋の入口が重ならないようにする(ステージ13と同じ形)。
    // ステージ14は TRAP_STAGES の対象のため、台帳開始でわなも置かれる
    // (見える・避けられる既存仕様。ダメージは最大HP5%・HP1で止まる)。
    // 2026/12/13 追加(ステージ15刷新): ステージ15も同じ台帳で配置する
    // (15も TRAP_STAGES の対象のため、わなが置かれるようになる)。
    // 2026/12/13 追加(ステージ16刷新): トロッコの経路を先に決め、線路の
    // セルを台帳で塞いで敵・わな・飾り・松明が線路上に置かれないようにする
    // (16も TRAP_STAGES の対象のため、わなが置かれるようになる)。
    const stage16Route = no === 16
      ? stage16BuildTrolleyRoute(grid, cols, rows, bossCell, [`${bossCell.r},${bossCell.c}`])
      : null;
    if (stage16Route) {
      stage16RouteCells = [
        ...stage16Route.mainPath.slice(0, stage16Route.gateIndex + 1),
        ...stage16Route.branches.flatMap(b => b.path),
      ];
      stage16ChestCell = stage16Route.branchPath.length >= 2
        ? stage16Route.branchPath[stage16Route.branchPath.length - 1]!
        : null;
    }
    const ledgerLate = (no === 14 || no === 15)
      ? beginMazePlacement(grid, cols, rows, bossCell)
      : no === 16
        ? beginMazePlacement(grid, cols, rows, bossCell,
          new Set(stage16RouteCells.map(p => `${p.r},${p.c}`)))
        : null;
    if (no === 15 && ledgerLate) {
      stage15RunStates = [];
      stage15ChestCell = null;
      stage15SandParticles = [];
      stage15SandPoints = null;
      stage15WetHintShown = false;
    }
    // 2026/12/14 追加(移動はトロッコだけ): ホームのセル一覧と、
    // 隠し入口の優先セル(ホームから歩いて届く外周セル)を先に決める。
    // 敵・NPCはホーム周辺へ寄せ、隠し入口の候補は他の配置で塞がない。
    const stage16StationCells: Stage16RouteCell[] = stage16Route ? [
      stage16Route.mainPath[0]!,
      ...stage16Route.stopIndices.map(i => stage16Route.mainPath[i]!),
      stage16Route.mainPath[stage16Route.gateIndex]!,
      ...stage16Route.branches.map(b => b.path[b.path.length - 1]!),
    ] : [];
    const stage16HiddenPreferredKeys: string[] = [];
    if (no === 16 && stage16Route) {
      const routeKeySet = new Set(stage16RouteCells.map(p => `${p.r},${p.c}`));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (!(r === 0 || r === rows - 1 || c === 0 || c === cols - 1)) continue;
          if (routeKeySet.has(`${r},${c}`)) continue;
          if (Math.max(Math.abs(r - 0), Math.abs(c - 0)) < 2) continue;
          if (Math.max(Math.abs(r - bossCell.r), Math.abs(c - bossCell.c)) < 2) continue;
          const nearStation = stage16StationCells.some(
            st => Math.max(Math.abs(st.r - r), Math.abs(st.c - c)) <= 2);
          if (!nearStation) continue;
          // 2026/12/14 修正(最後の全点検): ホームからチェビシェフ距離2以内
          // でも、壁で隔てられていれば徒歩範囲の中だけでは届かない
          // (実測: 入口セル(4,10)は最寄りホームから経路48セル先で、
          // 隠し部屋へ歩いて行けなかった)。ホームの徒歩範囲と隠し壁の
          // 範囲(r7)の中だけで到達できるセルだけを優先候補にする。
          const cellConst16 = typeof window.CELL === 'number' ? window.CELL : 5;
          const wallZones: Stage16WalkZone[] = stage16StationCells.map(st => ({
            x: cellToWorldX(st.c), z: cellToWorldZ(st.r), r: 8,
          }));
          if (r === 0) wallZones.push({ x: cellToWorldX(c), z: cellToWorldZ(r) - cellConst16 / 2, r: 7 });
          if (r === rows - 1) wallZones.push({ x: cellToWorldX(c), z: cellToWorldZ(r) + cellConst16 / 2, r: 7 });
          if (c === 0) wallZones.push({ x: cellToWorldX(c) - cellConst16 / 2, z: cellToWorldZ(r), r: 7 });
          if (c === cols - 1) wallZones.push({ x: cellToWorldX(c) + cellConst16 / 2, z: cellToWorldZ(r), r: 7 });
          const reachable = stage16WalkReachableCells(
            grid, cols, rows, stage16StationCells, wallZones, cellConst16);
          if (reachable.has(`${r},${c}`)) stage16HiddenPreferredKeys.push(`${r},${c}`);
        }
      }
      (window as any).stage16HiddenPreferredKeys = stage16HiddenPreferredKeys;
    }
    if (no === 14 && ledgerLate) {
      stage14Dist = ledgerLate.dist;
      stage14BossDist = ledgerLate.goalDist;
      stage14Cols = cols;
      stage14Rows = rows;
      stage14CurrentZone = null;
      stage14IceCellKeys = [];
      stage14KakigoriCell = null;
      stage14MistParticles = [];
      stage14MistPoints = null;
      (window as any).__stage14FreshnessMult = stage14ZoneFreshnessMult('veggie');
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = grid[r]![c]!;
        const x = cellToWorldX(c), z = cellToWorldZ(r);
        if (cell.walls.N) addWallSegment(x, z - CELL / 2, CELL, WALL_THICKNESS);
        if (cell.walls.S) addWallSegment(x, z + CELL / 2, CELL, WALL_THICKNESS);
        if (cell.walls.E) addWallSegment(x + CELL / 2, z, WALL_THICKNESS, CELL);
        if (cell.walls.W) addWallSegment(x - CELL / 2, z, WALL_THICKNESS, CELL);
      }
    }

    const startX = cellToWorldX(0), startZ = cellToWorldZ(0);
    player.position.set(startX, 0, startZ);
    player.rotation.y = 0;
    // 2026/12/04 修正(全面点検): 開始セルは北端の行で、北へ並べると2体目以降が壁の外に出ていた。壁の内側で止め、横にずらして重なりも避ける(ステージ12の前例と同じ考え方)。
    fieldPartyModels.forEach((m, i) => m.position.set(startX + (i - 1) * 0.7, 0, Math.max(startZ - 1.3 * (i + 1), startZ - 1.1)));

    const pool = lateStageEnemyIndices(t.mobNames);
    const used = new Set([`0,0`, `${bossCell.r},${bossCell.c}`]);
    // 2026/12/13 追加(ステージ16刷新): 線路のセルには仲良し・トレーナー・回復も置かない
    if (no === 16) for (const p of stage16RouteCells) used.add(`${p.r},${p.c}`);
    // 2026/12/14 修正(最後の全点検): 15・16の回復の泉の置き場は、敵や
    // NPCに候補セルを先に取られないよう、配置の最初に確保する。
    // 幾何学的な近さではなく経路・徒歩範囲で実際に届く場所を選ぶ。
    let healCellReserved: Stage16RouteCell | null = null;
    if (no === 15 || no === 16) {
      const healBlocked = new Set<string>(used);
      if (ledgerLate) {
        for (const cl of ledgerLate.claimsList()) healBlocked.add(`${cl.r},${cl.c}`);
      }
      healCellReserved = lateStageHealCell(grid, cols, rows, bossCell, healBlocked,
        no === 16 && stage16Route ? stage16Route.mainPath[stage16Route.gateIndex]! : null,
        typeof window.CELL === 'number' ? window.CELL : 5);
      if (healCellReserved) {
        used.add(`${healCellReserved.r},${healCellReserved.c}`);
        if (ledgerLate) ledgerLate.claim(healCellReserved.r, healCellReserved.c, 'heal');
      }
    }
    // 2026/12/14 追加(移動はトロッコだけ): ステージ16では敵・仲良し・
    // トレーナーをホーム周辺(徒歩範囲内)に置き、トロッコで回って
    // 会える形にする。総数・敵プール・報酬は従来どおり。
    const stage16ExtraWalkPoints: Array<{ x: number; z: number; r: number }> = [];
    const stage16NearStationCells = (maxChebyshev: number): Stage16RouteCell[] => {
      const out: Stage16RouteCell[] = [];
      const seen = new Set<string>();
      for (const st of stage16StationCells) {
        if (st.r === 0 && st.c === 0) continue; // 入口ホームには置かない
        for (let r = st.r - maxChebyshev; r <= st.r + maxChebyshev; r++) {
          for (let c = st.c - maxChebyshev; c <= st.c + maxChebyshev; c++) {
            const key = `${r},${c}`;
            if (seen.has(key) || used.has(key)) continue;
            if (r < 0 || r >= rows || c < 0 || c >= cols) continue;
            if (stage16HiddenPreferredKeys.includes(key)) continue;
            const cell = grid[r] && grid[r]![c];
            if (!cell || !cell.walls) continue;
            if (cell.walls.N && cell.walls.S && cell.walls.E && cell.walls.W) continue;
            if (ledgerLate && ledgerLate.isClaimed(r, c)) continue;
            seen.add(key);
            out.push({ r, c });
          }
        }
      }
      // ホームごとに散らすため、入口からの距離順に並べて等間隔に取る
      out.sort((a, b) => (ledgerLate ? ledgerLate.dist[a.r]![a.c]! - ledgerLate.dist[b.r]![b.c]! : 0));
      return out;
    };
    const stage16PickNearStation = (owner: string): Stage16RouteCell | null => {
      for (const radius of [1, 2]) {
        const cands = stage16NearStationCells(radius);
        if (!cands.length) continue;
        const spot = cands[Math.floor(cands.length / 2)]!;
        used.add(`${spot.r},${spot.c}`);
        if (ledgerLate) ledgerLate.claim(spot.r, spot.c, owner);
        return spot;
      }
      return null;
    };
    if (no === 16 && ledgerLate && stage16Route) {
      let spawned16 = 0;
      for (let guard = 0; spawned16 < 8 && pool.length && guard < 40; guard++) {
        const spot = stage16PickNearStation('enemy');
        if (!spot) break;
        spawnEnemy(cellToWorldX(spot.c), cellToWorldZ(spot.r), pool);
        spawned16++;
      }
      // ホーム周辺で足りなければ従来の台帳配置で補う(総数8体を維持。
      // その場合も徒歩範囲にそのセルを足して到達できるようにする)
      while (spawned16 < 8 && pool.length) {
        const spot = ledgerLate.pick('enemy', { minDistFromStart: 3, minSeparation: 2 });
        if (!spot) break;
        used.add(`${spot.r},${spot.c}`);
        stage16ExtraWalkPoints.push({ x: cellToWorldX(spot.c), z: cellToWorldZ(spot.r), r: 6 });
        spawnEnemy(cellToWorldX(spot.c), cellToWorldZ(spot.r), pool);
        spawned16++;
      }
      const duoSpot = stage16PickNearStation('dialogue');
      if (duoSpot && typeof spawnFriendlyPairAt === 'function') {
        spawnFriendlyPairAt(no, 0, cellToWorldX(duoSpot.c), cellToWorldZ(duoSpot.r));
      }
      const trainerSpot = stage16PickNearStation('trainer');
      if (trainerSpot && typeof spawnTrainerAt === 'function') {
        spawnTrainerAt(no, 1, cellToWorldX(trainerSpot.c), cellToWorldZ(trainerSpot.r));
      }
    } else if (ledgerLate) {
      // 敵8体(総数は現行維持)。台帳から確保して宝箱・凍った床等と重ねない。
      for (let spawned = 0; spawned < 8 && pool.length; spawned++) {
        const spot = ledgerLate.pick('enemy', { minDistFromStart: 3, minSeparation: 2 });
        if (!spot) break;
        used.add(`${spot.r},${spot.c}`);
        spawnEnemy(cellToWorldX(spot.c), cellToWorldZ(spot.r), pool);
      }
    } else {
      let spawned = 0, guard = 0;
      while (spawned < 8 && guard++ < 500) {
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        const key = `${r},${c}`;
        if (used.has(key) || !pool.length) continue;
        used.add(key);
        spawnEnemy(cellToWorldX(c), cellToWorldZ(r), pool);
        spawned++;
      }
    }

    if (no !== 16) {
      // 2026/12/03 追加(de): 仲良し2人組を行き止まりに置く(14・15・101・102・104)
      if (typeof spawnStageMonsterDialogues === 'function') {
        spawnStageMonsterDialogues(no, grid, cols, rows, used);
      }
      // 2026/12/03 追加(df): 迷宮のトレーナーNPC(1人)
      if (typeof spawnStageTrainers === 'function') {
        spawnStageTrainers(no, 1, grid, cols, rows, used);
      }
    }

    configureLateStageEventMechanic(no, grid, cols, rows, used);

    // 2026/12/04 追加: 103は市場の屋台(買い物+値引き交渉)、104は渦の上の星くずカプセル
    if (no === 103) setupMarketStall(grid, cols, rows, used);
    if (no === 104) setupStarCapsule();

    spawnBossGate(cellToWorldX(bossCell.c), cellToWorldZ(bossCell.r), {
      label: t.gateLabel,
      desc: t.gateDesc,
      nextAction: () => setupLateStageBossArena(no),
    });

    // 2026/12/14 修正(最後の全点検): 15・16の回復の泉は配置の最初に
    // 確保したセル(healCellReserved)へ置く。候補が無かった場合だけ
    // 従来の選び方へ戻す。
    const healCell = healCellReserved ?? findNearbyFreeCell(bossCell.r, bossCell.c, used);
    if (healCell) {
      used.add(`${healCell.r},${healCell.c}`);
      if (ledgerLate) ledgerLate.claim(healCell.r, healCell.c, 'heal');
      spawnHealSpot(cellToWorldX(healCell.c), cellToWorldZ(healCell.r));
    }
    if (no === 16) {
      // 門前ホームからボスの門・回復の泉へ歩いて届く範囲
      stage16ExtraWalkPoints.push({ x: cellToWorldX(bossCell.c), z: cellToWorldZ(bossCell.r), r: 7 });
      if (healCell) {
        stage16ExtraWalkPoints.push({ x: cellToWorldX(healCell.c), z: cellToWorldZ(healCell.r), r: 6 });
      }
    }

    // 寄り道の隠し箱を1つ(ボス直行の最短ルートには置かない)
    let secretPos: { x: number; z: number } | null = null;
    if (ledgerLate) {
      // 2026/12/13 変更(ステージ14刷新): 隠し箱はかき氷の山の下の通常宝箱へ寄せた。
      // 2026/12/13 変更(ステージ15刷新): 隠し箱は砂の薄い場所に埋まった通常宝箱へ寄せた。
      // 2026/12/13 変更(ステージ16刷新): 隠し箱は枝の停留所の飴の糸の山の下の
      // 通常宝箱へ寄せた(支線が無い地形では台帳で選ぶ)。
      // 宝箱の総数は現行維持(この1つ＋隠し部屋の金箱が隠し報酬)。
      // IDは従来の stage<no>-secret-<r>-<c> 形式のまま。配置セルが従来と変わるため、
      // 開封済みセーブでは一度だけ復活しうる。
      const chestCell = (no === 16 && stage16ChestCell)
        ? stage16ChestCell
        : ledgerLate.pick('chest', {
          bandMin: 0.25, bandMax: 0.9, minOffPath: 1, preferDeadEnd: true, minSeparation: 2,
        });
      if (chestCell) {
        used.add(`${chestCell.r},${chestCell.c}`);
        if (no === 14) stage14KakigoriCell = chestCell;
        if (no === 15) stage15ChestCell = chestCell;
        if (no === 16) stage16ChestCell = chestCell;
        let cx = cellToWorldX(chestCell.c), cz = cellToWorldZ(chestCell.r);
        // 2026/12/13 追加(ステージ16刷新): 停留所の宝箱は線路・トロッコと
        // 重ならないよう、支線の進行方向と直角に寄せて置く
        if (no === 16 && stage16Route && stage16Route.branchPath.length >= 2
          && chestCell === stage16ChestCell) {
          const prev = stage16Route.branchPath[stage16Route.branchPath.length - 2]!;
          const dx = Math.sign(chestCell.c - prev.c), dz = Math.sign(chestCell.r - prev.r);
          cx += dz * 1.55;
          cz += dx * 1.55;
        }
        secretPos = { x: cx, z: cz };
        const chestId = `stage${no}-secret-${chestCell.r}-${chestCell.c}`;
        if (!(typeof openedChestIds !== 'undefined' && openedChestIds.has(chestId))) {
          const mound = no === 16 ? buildStage16CandyMound(cx, cz)
            : no === 15 ? buildStage15SandMound(cx, cz) : buildStage14KakigoriMound(cx, cz);
          scene.add(mound);
          stageDecorations.push(mound);
          stageSecrets.push({
            x: cx, z: cz, mesh: mound, resolved: false, kind: 'dialogue',
            id: no === 16 ? 'stage16-candy-mound'
              : no === 15 ? 'stage15-buried-chest' : 'stage14-kakigori-mound',
            lines: no === 16 ? [
              '飴の糸が ふんわり積もった山だ。甘い香りがする。',
              '糸を ほどいてみよう。',
            ] : no === 15 ? [
              '砂が 薄くなっている場所だ。風で さらさらと 流れている。',
              '掘ってみよう。',
            ] : [
              '大きな かき氷の山だ。冷蔵庫の冷気で カチカチに凍っている。',
              '山を けずってみよう。',
            ],
            onReveal: (secret: any) => {
              secret.resolved = true;
              if (secret.mesh) {
                // 2026/12/16 修正(モーション点検ループ21): 山が二値で消えて
                // 宝箱へ切り替わっていた。掘り出す見た目として共通フェードで
                // 消し、宝箱の出現・報酬は従来どおり即時。破棄はフェード側。
                if (typeof (window as any).beginEnemyMeshFadeOut === 'function') {
                  (window as any).beginEnemyMeshFadeOut(secret.mesh);
                } else if (scene) {
                  scene.remove(secret.mesh);
                  if (typeof disposeStageGeometry === 'function') disposeStageGeometry(secret.mesh);
                  stageDecorations = stageDecorations.filter((d: any) => d !== secret.mesh);
                }
              }
              spawnChest(cx, cz, false, chestId, false, true); // 途中出現はせり上がり(ループ22)
              if (typeof window.showToast === 'function') window.showToast(t.secretMessage);
            },
          } as any);
        }
      }
    } else {
      let secretGuard = 0;
      while (secretGuard++ < 500) {
        const r = Math.floor(Math.random() * rows);
        const c = Math.floor(Math.random() * cols);
        const key = `${r},${c}`;
        if (used.has(key) || (r === 0 && c === 0) || (r === bossCell.r && c === bossCell.c)) continue;
        used.add(key);
        secretPos = { x: cellToWorldX(c), z: cellToWorldZ(r) };
        placeHiddenStageSecret(cellToWorldX(c), cellToWorldZ(r), {
          kind: 'chest',
          id: `stage${no}-secret-${r}-${c}`,
          message: t.secretMessage,
        });
        break;
      }
    }

    // 2026/12/13 追加(ステージ14刷新): 隠し部屋を先に置き、霜の壁への
    // 冷気の流れ(手がかり1段階目)と凍った床の配置に使う。
    // 2026/12/13 追加(ステージ15刷新): ステージ15も先に置き、干し棚の影と
    // 砂粒子の流れ(手がかり1段階目)と湿った砂の区間の配置に使う。
    // 他ステージは従来どおり最後に置く(乱数の消費順を変えない)。
    const hiddenRoomLate = (ledgerLate && typeof spawnHiddenRoomForGridStage === 'function')
      ? spawnHiddenRoomForGridStage(no, 0) : null;
    if (ledgerLate && no === 14) {
      // 凍った床: 冷蔵棚・冷凍棚のまっすぐな通路に敷き、両端は雪の岸にする。
      const blockedKeys = [...used, ...ledgerLate.claimsList().map(cl => `${cl.r},${cl.c}`)];
      const iceRuns = stage14SelectIceRuns(grid, cols, rows, ledgerLate.dist, ledgerLate.goalDist, blockedKeys);
      const mistSegments: Array<{ ax: number; az: number; bx: number; bz: number; color: number; count: number }> = [];
      for (const run of iceRuns) {
        for (const p of run.cells) ledgerLate.claim(p.r, p.c, 'decor');
        const first = run.iceCells[0]!, last = run.iceCells[run.iceCells.length - 1]!;
        const cx = (cellToWorldX(first.c) + cellToWorldX(last.c)) / 2;
        const cz = (cellToWorldZ(first.r) + cellToWorldZ(last.r)) / 2;
        const w = run.dir === 'E' ? run.iceCells.length * CELL : CELL * 0.92;
        const d = run.dir === 'S' ? run.iceCells.length * CELL : CELL * 0.92;
        addJellyRect(cx, cz, w, d, 'ice');
        run.iceCells.forEach(p => stage14IceCellKeys.push(`${p.r},${p.c}`));
        // 雪の岸(滑り止め)。判定は付けない(通れる雪だまり)。
        for (const end of [run.cells[0]!, run.cells[run.cells.length - 1]!]) {
          const mound = buildSnowMoundProp();
          mound.scale.setScalar(1.6);
          mound.position.set(cellToWorldX(end.c), 0, cellToWorldZ(end.r));
          scene.add(mound);
          stageDecorations.push(mound);
        }
        const a = run.cells[0]!, b = run.cells[run.cells.length - 1]!;
        mistSegments.push({
          ax: cellToWorldX(a.c), az: cellToWorldZ(a.r),
          bx: cellToWorldX(b.c), bz: cellToWorldZ(b.r),
          color: 0xdff4ff, count: 6,
        });
      }
      if (hiddenRoomLate && !hiddenRoomLate.broken) {
        // 入口セルの中心から、霜の模様の壁へ冷気が吸い込まれる
        const dv = hiddenRoomDirVector(hiddenRoomLate.dir);
        mistSegments.push({
          ax: hiddenRoomLate.wallX - dv.dx * CELL * 0.75, az: hiddenRoomLate.wallZ - dv.dz * CELL * 0.75,
          bx: hiddenRoomLate.wallX, bz: hiddenRoomLate.wallZ,
          color: 0xffffff, count: 10,
        });
      }
      buildStage14Mist(mistSegments);
      // 温度帯の霜の段階付け(野菜室=暖色/冷蔵棚=隅の薄霜/冷凍棚=床まで白)
      buildStage14FrostZones(cols, rows, ledgerLate.dist, ledgerLate.goalDist);
    }
    if (ledgerLate && no === 15) {
      // 湿った砂の区間: 日陰で沈んだ干し足場と、入口の日よけ(日光スイッチ)。
      const blockedKeys = [...used, ...ledgerLate.claimsList().map(cl => `${cl.r},${cl.c}`)];
      const wetRuns = stage15SelectWetRuns(grid, cols, rows, ledgerLate.dist, ledgerLate.goalDist, blockedKeys);
      const sandSegments: Array<{ ax: number; az: number; bx: number; bz: number; color: number; count: number }> = [];
      for (const run of wetRuns) {
        for (const p of run.cells) ledgerLate.claim(p.r, p.c, 'decor');
        const first = run.wetCells[0]!, last = run.wetCells[run.wetCells.length - 1]!;
        const cx = (cellToWorldX(first.c) + cellToWorldX(last.c)) / 2;
        const cz = (cellToWorldZ(first.r) + cellToWorldZ(last.r)) / 2;
        const w = run.dir === 'E' ? run.wetCells.length * CELL : CELL * 0.92;
        const d = run.dir === 'S' ? run.wetCells.length * CELL : CELL * 0.92;
        const wetMesh = new THREE.Mesh(
          new THREE.BoxGeometry(w, 0.07, d),
          new THREE.MeshStandardMaterial({
            color: 0x7a6248, transparent: true, opacity: 0.85, roughness: 0.35,
          })
        );
        wetMesh.position.set(cx, 0.035, cz);
        wetMesh.receiveShadow = true;
        scene.add(wetMesh);
        stageDecorations.push(wetMesh);
        // 日よけの影(2026/12/18 絞る案3): 閉じている間は区間全体に
        // 影色の床が落ち、開けると晴れる。少しずらして影らしく見せる。
        const shadowMesh = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.7, 0.03, d + 0.7),
          new THREE.MeshBasicMaterial({
            color: 0x2e3448, transparent: true, opacity: 0.36, depthWrite: false,
          })
        );
        shadowMesh.name = 'stage15-awning-shadow';
        shadowMesh.position.set(cx + 0.45, 0.085, cz + 0.45);
        scene.add(shadowMesh);
        stageDecorations.push(shadowMesh);
        const platformLength = (run.dir === 'E' ? w : d) * 0.98;
        const platform = buildStage15WetPlatform(platformLength);
        if (run.dir === 'S') platform.rotation.y = Math.PI / 2;
        platform.position.set(cx, -0.24, cz);
        scene.add(platform);
        stageDecorations.push(platform);
        const beam = new THREE.Mesh(
          new THREE.BoxGeometry(w * 0.96, 3.2, d * 0.96),
          new THREE.MeshBasicMaterial({
            color: 0xffe9a8, transparent: true, opacity: 0, depthWrite: false,
          })
        );
        beam.position.set(cx, 1.7, cz);
        scene.add(beam);
        stageDecorations.push(beam);
        // 日よけは入口に近い側の岸に置く(学ぶ順に開けられるように)
        const endA = run.cells[0]!, endB = run.cells[run.cells.length - 1]!;
        const distA = ledgerLate.dist[endA.r]![endA.c]!;
        const distB = ledgerLate.dist[endB.r]![endB.c]!;
        const switchCell = distA <= distB ? endA : endB;
        const switchX = cellToWorldX(switchCell.c) + (run.dir === 'S' ? 1.7 : 0);
        const switchZ = cellToWorldZ(switchCell.r) + (run.dir === 'E' ? 1.7 : 0);
        const awning = buildStage15Awning();
        awning.position.set(switchX, 0, switchZ);
        awning.rotation.y = run.dir === 'E' ? Math.PI : Math.PI / 2;
        scene.add(awning);
        stageDecorations.push(awning);
        const state: Stage15RunState = {
          cells: run.cells, wetCells: run.wetCells, dir: run.dir, dried: false,
          rect: { minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, dried: false },
          platform, awningCloth: awning.userData.clothPivot,
          awningClothMesh: awning.userData.clothMesh, wetMesh, shadowMesh, beam,
          switchX, switchZ,
        };
        stage15RunStates.push(state);
        registerLateStageInteractable({
          x: switchX, z: switchZ, radius: 1.9,
          hint: '日よけの ひもだ。Zで 開け閉めできるよ',
          onUse: () => toggleStage15Awning(state),
        });
        // 2026/12/18 絞る案6: 砂粒子の流れは隠し壁専用に一本化する。
        // 湿った区間は影と足場、埋まった宝箱は淡い砂の色だけで示す。
      }
      if (hiddenRoomLate && !hiddenRoomLate.broken) {
        // 干し棚の影が落ちる壁: 壁際に干し棚を置き、砂粒子が壁へ吸い込まれる
        const dv = hiddenRoomDirVector(hiddenRoomLate.dir);
        const rack = buildStage15DryingRackProp();
        rack.position.set(
          hiddenRoomLate.wallX - dv.dx * 1.1 + dv.dz * 1.8, 0,
          hiddenRoomLate.wallZ - dv.dz * 1.1 + dv.dx * 1.8);
        rack.rotation.y = Math.atan2(dv.dx, dv.dz);
        scene.add(rack);
        stageDecorations.push(rack);
        sandSegments.push({
          ax: hiddenRoomLate.wallX - dv.dx * CELL * 0.75, az: hiddenRoomLate.wallZ - dv.dz * CELL * 0.75,
          bx: hiddenRoomLate.wallX, bz: hiddenRoomLate.wallZ,
          color: 0xffffff, count: 10,
        });
      }
      buildStage15SandWind(sandSegments);
    }
    if (ledgerLate && no === 16 && stage16Route) {
      // 飴の線路のトロッコ一式(線路・ホーム・分岐の看板・隠しの支線)
      stage16SetupTrolley(grid, cols, rows, stage16Route, hiddenRoomLate, stage16ExtraWalkPoints);
    }

    // 当たり判定をつけても「行けなくならない」地点: 出発点・仲間・ボス・回復・隠し箱・敵
    const keyPoints: { x: number; z: number }[] = [{ x: startX, z: startZ }];
    fieldPartyModels.forEach((_m, i) => keyPoints.push({ x: startX + (i - 1) * 0.7, z: Math.max(startZ - 1.3 * (i + 1), startZ - 1.1) }));
    keyPoints.push({ x: cellToWorldX(bossCell.c), z: cellToWorldZ(bossCell.r) });
    if (healCell) keyPoints.push({ x: cellToWorldX(healCell.c), z: cellToWorldZ(healCell.r) });
    if (secretPos) keyPoints.push(secretPos);
    enemies.forEach((e: any) => { const p = e && e.mesh && e.mesh.position; if (p) keyPoints.push({ x: p.x, z: p.z }); });
    eventPropKeyPoints = keyPoints; // 非同期で読み込まれる Kenney 小物もこれを使う

    const decoStart = stageDecorations.length;
    // 2026/12/13 修正(実機指摘): ステージ14は発光きのこ・岩ではなく氷の結晶と
    // 雪だまりを散らす。配置の仕組み・密度・当たり判定の扱いは従来どおりで、
    // 結晶は点光源を持たない分だけ描画負荷も下がる。
    scatterMazeDecorations(grid, cols, rows,
      no === 14
        ? () => Math.random() < 0.6 ? buildIceCrystalClusterProp(t.glow) : buildSnowMoundProp()
        // 2026/12/13 追加(ステージ15刷新): 干し場らしく干し棚を散らす(点光源なし)
        : no === 15
          ? () => Math.random() < 0.7 ? buildStage15DryingRackProp() : buildRockClusterProp(t.rock)
          // 2026/12/13 追加(ステージ16刷新): 細工場らしく飴の糸の棚を散らす(点光源なし)
          : no === 16
            ? () => Math.random() < 0.7 ? buildStage16CandyRackProp() : buildRockClusterProp(t.rock)
            // 2026/12/13: 散布キノコは点光源なし(傘の自己発光のみ)。数が多く重さの主因だった
            : () => Math.random() < 0.6 ? buildGlowMushroomClusterProp(t.glow, undefined, { withLight: false }) : buildRockClusterProp(t.rock),
      {
        density: 0.25,
        excludeCells: no === 16
          ? [{ r: 0, c: 0 }, bossCell, ...stage16RouteCells]
          : [{ r: 0, c: 0 }, bossCell],
      });
    addPropObstaclesFor(stageDecorations.slice(decoStart)); // 岩・キノコ(14は結晶・雪だまり、15は干し棚・岩)
    for (let i = 0; i < 12; i++) {
      // こおりの回廊の松明は青白い炎にして、暖色の光で氷らしさを消さない
      if (ledgerLate) {
        // 松明12本(総数は現行維持)。台帳で確保して配置物と重ねない。
        // ステージ15は明るい砂漠のため点光源は3本に1本(重さ対策)。
        const spot = ledgerLate.pick('decor', { minDistFromStart: 1 });
        if (!spot) break;
        spawnTorch(cellToWorldX(spot.c) + decorJitterAxis(grid, spot.r, spot.c, 'x', 1.0, 0.2),
          cellToWorldZ(spot.r) + decorJitterAxis(grid, spot.r, spot.c, 'z', 1.0, 0.2),
          no === 14 ? 0x9fe3ff : undefined, no === 14 ? true : i % 3 === 0);
        continue;
      }
      const r = Math.floor(Math.random() * rows);
      const c = Math.floor(Math.random() * cols);
      spawnTorch(cellToWorldX(c) + decorJitterAxis(grid, r, c, 'x', 1.0, 0.2), cellToWorldZ(r) + decorJitterAxis(grid, r, c, 'z', 1.0, 0.2),
        no === 14 ? 0x9fe3ff : undefined, i % 3 === 0); // 点光源は3本に1本(重さ対策)
    }

    // 2026/12/03 追加(dm): 隠し部屋（ひび割れた壁の後ろの小さな部屋）。
    // 103は市場で迷路ではないため、spawnHiddenRoomForGridStage 側で対象外になる。
    // ステージ14・15・16は刷新で先に置いたため、ここでは置かない。
    if (no !== 14 && no !== 15 && no !== 16 && typeof spawnHiddenRoomForGridStage === 'function') spawnHiddenRoomForGridStage(no, 0);
  });

  const floorKey = `stage${no}FloorIntro`;
  if (typeof showDialogueOnce === 'function' && typeof STORY !== 'undefined' && (STORY as any)[floorKey]) {
    scopedStoryTimeout(() => showDialogueOnce(floorKey, (STORY as any)[floorKey]), 400);
  }
}

/* ---------------------------------------------------------
   2026/12/16 追加(龍のマグマ): 赤いゲートの先(裏ボス龍のアリーナ)だけを
   黒い岩場＋赤く光るマグマの場所にする。ステージ16通常エリア
   (飴の線路・トロッコ)と通常ボスの間は従来どおり変えない。
   表現は発光素材(emissive / MeshBasicMaterial)だけを使い、
   点光源は増やさない(重さ対策)。装飾は見た目だけで、
   歩行判定・出現条件・宝箱・セーブには一切触れない。
--------------------------------------------------------- */
const DRAGON_MAGMA_ARENA = {
  fog: 0x3d140c, fogNear: 10, fogFar: 30, bg: 0x2a0f0a,
  hemi: 1.0, hemiSky: 0xffd2ae, hemiGround: 0x662a16,
  sun: 0.55, sunColor: 0xffb37a,
  wallTint: 0x7d6a60, floorTint: 0x554640,
  rock: 0x33261f, rockDark: 0x241a15,
  magmaDeep: 0x9c2406, magma: 0xf05a0c, magmaCore: 0xffa02a,
};

/** 黒い岩盤に赤いマグマのひび割れが走る床テクスチャ(龍アリーナ専用) */
function buildDragonMagmaFloorTexture(): any {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#201511';
  ctx.fillRect(0, 0, 512, 512);
  // 岩盤のムラ(黒〜茶灰)。龍の黒い体が沈まないよう真っ黒にはしない
  for (let i = 0; i < 260; i++) {
    const tones = ['#150d09', '#2a1a12', '#332219', '#241711'];
    ctx.fillStyle = tones[Math.floor(Math.random() * tones.length)]!;
    ctx.globalAlpha = 0.16 + Math.random() * 0.22;
    ctx.beginPath();
    ctx.ellipse(Math.random() * 512, Math.random() * 512,
      12 + Math.random() * 46, 8 + Math.random() * 30, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // マグマのひび割れ: 折れ線を太い赤→橙→黄色の芯の順に重ねて光らせる
  const cracks: { x: number; y: number }[][] = [];
  for (let i = 0; i < 17; i++) {
    let x = Math.random() * 512, y = Math.random() * 512;
    let ang = Math.random() * Math.PI * 2;
    const pts = [{ x, y }];
    const segs = 4 + Math.floor(Math.random() * 5);
    for (let s = 0; s < segs; s++) {
      ang += (Math.random() - 0.5) * 1.1;
      x += Math.cos(ang) * (26 + Math.random() * 44);
      y += Math.sin(ang) * (26 + Math.random() * 44);
      pts.push({ x, y });
    }
    cracks.push(pts);
  }
  const strokeCracks = (style: string, width: number) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    cracks.forEach((pts) => {
      ctx.beginPath();
      pts.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
      ctx.stroke();
    });
  };
  strokeCracks('rgba(156,36,6,0.6)', 3);
  strokeCracks('#e64e0a', 1.5);
  strokeCracks('#ffb02e', 0.7);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/** 壁を伝うマグマの流れ(縦グラデーションの発光面) */
function buildDragonMagmaFallTexture(): any {
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#ffb02e');
  grad.addColorStop(0.45, '#ff6a12');
  grad.addColorStop(1, '#c22e08');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);
  // 流れの筋(明暗の縦縞)
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,210,58,0.5)' : 'rgba(140,24,4,0.45)';
    ctx.fillRect(Math.random() * 64, 0, 2 + Math.random() * 5, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * 龍アリーナのマグマ装飾一式。床の岩盤・マグマだまり・壁の流れ・
 * 黒い岩の柱・火の粉を1グループにまとめる(当たり判定は付けない)。
 * 中央の動線(入口z=7→回復z=4→龍z=-5→宝箱z=-8)は塞がない配置にする。
 */
function buildDragonMagmaArenaDecor(): any {
  const group = new THREE.Group();
  group.name = 'dragon-magma-arena';
  const C = DRAGON_MAGMA_ARENA;

  // 床: 黒い岩盤＋マグマのひび割れ(emissiveMapでひびだけ強く光る)
  const floorTex = buildDragonMagmaFloorTexture();
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(23.6, 23.6),
    new THREE.MeshStandardMaterial({
      map: floorTex || undefined, roughness: 1,
      emissive: 0xffffff, emissiveMap: floorTex || undefined, emissiveIntensity: 0.22,
    })
  );
  floor.name = 'dragon-magma-floor';
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.02;
  floor.receiveShadow = true;
  group.add(floor);

  // マグマだまり: 外周寄りに置き、中央の動線と龍・宝箱の場所は空ける
  const poolMats = [C.magmaDeep, C.magma, C.magmaCore].map((hex) =>
    new THREE.MeshBasicMaterial({ color: hex }));
  const rimMat = new THREE.MeshStandardMaterial({ color: C.rockDark, roughness: 1, flatShading: true });
  const pools: [number, number, number][] = [
    [-8.6, -8.8, 2.2], [8.8, -8.4, 1.9], [-9.4, 2.4, 1.7],
    [9.5, 3.2, 1.5], [-8.8, 9.0, 1.8], [8.6, 9.2, 2.0],
    [-6.8, -3.6, 1.15], [7.0, -3.2, 1.05],
  ];
  pools.forEach(([x, z, r], idx) => {
    const rim = new THREE.Mesh(new THREE.RingGeometry(r * 0.92, r * 1.18, 24), rimMat);
    rim.rotation.x = -Math.PI / 2;
    rim.position.set(x, 0.032, z);
    rim.scale.set(1, 0.68 + (idx % 3) * 0.09, 1);
    group.add(rim);
    [1, 0.58, 0.24].forEach((s, layer) => {
      const pool = new THREE.Mesh(new THREE.CircleGeometry(r * s, 24), poolMats[layer]);
      pool.name = layer === 0 ? 'dragon-magma-pool' : 'dragon-magma-pool-core';
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(x + layer * (idx % 2 === 0 ? 0.3 : -0.24), 0.04 + layer * 0.008,
        z + layer * (idx % 3 === 0 ? 0.18 : -0.14));
      pool.scale.set(1 - layer * 0.12, (0.68 + (idx % 3) * 0.09) * (1 + layer * 0.1), 1);
      group.add(pool);
    });
    void idx;
  });

  // 壁のマグマの流れ: 奥の壁は龍の真後ろ(中央)を空けて左右に置き、
  // 黒と赤の龍が背景の赤に同化しないようにする。側壁にも入れて奥行きを出す。
  const fallTex = buildDragonMagmaFallTexture();
  const fallMat = new THREE.MeshBasicMaterial({
    map: fallTex || undefined, color: fallTex ? 0xffffff : C.magma,
    transparent: true, opacity: 0.96,
  });
  const falls: { x: number; z: number; rotY: number; w: number }[] = [
    { x: -8.6, z: -11.55, rotY: 0, w: 0.85 }, { x: -5.4, z: -11.55, rotY: 0, w: 0.55 },
    { x: 5.4, z: -11.55, rotY: 0, w: 0.55 }, { x: 8.6, z: -11.55, rotY: 0, w: 0.85 },
    { x: -11.55, z: -6.2, rotY: Math.PI / 2, w: 0.7 }, { x: -11.55, z: 1.5, rotY: Math.PI / 2, w: 0.5 },
    { x: 11.55, z: -6.2, rotY: -Math.PI / 2, w: 0.7 }, { x: 11.55, z: 1.5, rotY: -Math.PI / 2, w: 0.5 },
  ];
  falls.forEach((f) => {
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(f.w, 3.6), fallMat);
    fall.name = 'dragon-magma-fall';
    fall.position.set(f.x, 1.8, f.z);
    fall.rotation.y = f.rotY;
    group.add(fall);
  });

  // 黒い岩の柱: 外周に立てて岩場の奥行きを出す(中央は空ける)
  const rockMat = new THREE.MeshStandardMaterial({ color: C.rock, roughness: 1, flatShading: true });
  const rockDarkMat = new THREE.MeshStandardMaterial({ color: C.rockDark, roughness: 1, flatShading: true });
  const shardMat = new THREE.MeshStandardMaterial({
    color: C.magmaDeep, emissive: C.magma, emissiveIntensity: 1.15, roughness: 0.5, flatShading: true,
  });
  const spires: [number, number, number][] = [
    [-10.4, -10.2, 3.6], [-7.2, -10.6, 2.6], [7.2, -10.6, 2.8], [10.4, -10.2, 3.4],
    [-10.6, -4.5, 2.9], [10.6, -4.5, 3.1], [-10.6, 5.5, 2.5], [10.6, 5.5, 2.7],
    [-10.2, 10.3, 3.2], [10.2, 10.3, 3.0], [-4.6, -10.8, 2.0], [4.6, -10.8, 2.1],
  ];
  spires.forEach(([x, z, h], i) => {
    const spire = new THREE.Mesh(
      new THREE.ConeGeometry(0.75 + (i % 3) * 0.18, h, 6),
      i % 2 === 0 ? rockMat : rockDarkMat);
    spire.name = 'dragon-magma-rock-spire';
    spire.position.set(x, h / 2 - 0.05, z);
    spire.rotation.set((Math.random() - 0.5) * 0.14, Math.random() * Math.PI, (Math.random() - 0.5) * 0.14);
    spire.castShadow = false;
    spire.receiveShadow = false;
    group.add(spire);
    if (i % 2 === 0) {
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), shardMat);
      shard.name = 'dragon-magma-shard';
      shard.position.set(x * 0.93, 0.28, z * 0.93);
      shard.scale.y = 1.7;
      group.add(shard);
    }
  });

  // 火の粉: 点光源なしのPoints1つだけ(静止でも熱気が読める程度に薄く)
  const emberCount = 110;
  const emberPos = new Float32Array(emberCount * 3);
  for (let i = 0; i < emberCount; i++) {
    emberPos[i * 3] = (Math.random() - 0.5) * 20;
    emberPos[i * 3 + 1] = 0.3 + Math.random() * 3.0;
    emberPos[i * 3 + 2] = (Math.random() - 0.5) * 20;
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const embers = new THREE.Points(emberGeo, new THREE.PointsMaterial({
    color: 0xffa03a, size: 0.09, transparent: true, opacity: 0.75, depthWrite: false,
  }));
  embers.name = 'dragon-magma-embers';
  group.add(embers);

  group.userData.magmaPools = pools.length;
  group.userData.magmaFalls = falls.length;
  group.userData.rockSpires = spires.length;
  return group;
}
(window as any).buildDragonMagmaArenaDecor = buildDragonMagmaArenaDecor;
(window as any).DRAGON_MAGMA_ARENA = DRAGON_MAGMA_ARENA;

function setupLateStageBossArena(no: number, opts?: { dragon?: boolean }) {
  const t = lateStageTheme(no);
  currentStageNo = no;
  currentMapMode = 'bossArena';
  // 2026/12/13追加(裏ボス龍): ステージ16のボスの間に入ったら龍GLBを先読みする
  if (no === 16 && typeof (window as any).preloadDragonGlb === 'function') (window as any).preloadDragonGlb();
  // 2026/12/17 変更(ユーザー依頼): 赤いゲートの先(おこげ龍)は入った時点で
  // どす黒い専用曲へ切り替える。戦闘開始時も getBossBgmForBattle(16, 81) で
  // 同じ曲を引くため、曲は頭に戻らずそのまま続く。通常ボスの間は従来どおり。
  if (typeof playBgm === 'function') {
    playBgm(opts?.dragon && typeof (window as any).getBossBgmForBattle === 'function'
      ? (window as any).getBossBgmForBattle(no, 81)
      : getBossBgm(no));
  }
  withSeededRandom(t.bossSeed, () => {
    clearStageObjects();
    stage17SealingTorches = []; // 決戦ロードの松明の状態は、ボスの間では使わない
    resetStage17Fermentation(); // 発酵の演出も決戦の間には持ち込まない
    applyStageMazeSize(no);
    setupMazeFloor();
    setLateStageAtmosphere(no);
    scene.fog.far = 26; // 2026/12/10: 夜に主人公が霧率5割超になるため20→26(ボスの間も見通しを確保)
    wallMat.color.setHex(t.bossWall);
    mazeFloorMat.color.setHex(t.bossFloor);
    // 2026/12/16 追加(龍のマグマ): 赤いゲートの先だけ黒い岩場＋赤いマグマにする。
    // 霧は龍までの距離で効かせすぎず、光は暖色に寄せて味方も沈まない明るさにする。
    const isDragonMagma = no === 16 && !!opts?.dragon;
    if (isDragonMagma) {
      const C = DRAGON_MAGMA_ARENA;
      scene.fog.color.setHex(C.fog);
      scene.fog.near = C.fogNear;
      scene.fog.far = C.fogFar;
      scene.background.setHex(C.bg);
      hemi.intensity = C.hemi;
      if (hemi.color) hemi.color.setHex(C.hemiSky);
      if (hemi.groundColor) hemi.groundColor.setHex(C.hemiGround);
      sun.intensity = C.sun;
      if (sun.color) sun.color.setHex(C.sunColor);
      wallMat.color.setHex(C.wallTint);
      mazeFloorMat.color.setHex(C.floorTint);
    }
    if (minimapWrapEl) minimapWrapEl.style.display = 'none';
    const half = 12;
    // 龍アリーナでは飴細工のKenney小物を置かず、マグマ装飾に替える
    if (!isDragonMagma) spawnEventKenneyEnvironment(no, 6, 6);
    addWallSegment(0, -half, half * 2, WALL_THICKNESS);
    addWallSegment(0, half, half * 2, WALL_THICKNESS);
    addWallSegment(-half, 0, WALL_THICKNESS, half * 2);
    addWallSegment(half, 0, WALL_THICKNESS, half * 2);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      spawnTorch(Math.cos(a) * 8.5, Math.sin(a) * 8.5,
        no === 14 ? 0x9fe3ff : isDragonMagma ? 0xff7a2a : undefined, i % 2 === 0); // 点光源は2本に1本(龍でも増やさない)
      // 龍アリーナの輪は発光きのこではなく黒い岩にする(配置と当たり判定の扱いは従来どおり)
      const crystal = no === 14 ? buildIceCrystalClusterProp(t.glow)
        : isDragonMagma ? buildRockClusterProp(DRAGON_MAGMA_ARENA.rock)
        : buildGlowMushroomClusterProp(t.glow, undefined, { withLight: false }); // 輪のキノコは点光源なし(松明8本が残る)
      crystal.position.set(Math.cos(a) * 6.5, 0, Math.sin(a) * 6.5);
      scene.add(crystal);
      stageDecorations.push(crystal);
    }
    if (isDragonMagma) {
      const magmaDecor = buildDragonMagmaArenaDecor();
      scene.add(magmaDecor);
      stageDecorations.push(magmaDecor);
      // 壁生成時のテーマ再適用で壁・床の色が白へ戻るため、ここで付け直す
      wallMat.color.setHex(DRAGON_MAGMA_ARENA.wallTint);
      mazeFloorMat.color.setHex(DRAGON_MAGMA_ARENA.floorTint);
    }
    // 2026/12/04 追加(eb): ステージ17の間は、カビの胞子が漂う最終決戦らしく、
    // 外周にもう1重、大きめの光るキノコ(胞子の柱)を立てる。
    if (no === 17) {
      for (let i = 0; i < 8; i++) {
        const a = (i + 0.5) / 8 * Math.PI * 2;
        const cluster = buildGlowMushroomClusterProp(t.glow, undefined, { withLight: false }); // 2026/12/13: 外周のキノコも点光源なし
        cluster.position.set(Math.cos(a) * 9.8, 0, Math.sin(a) * 9.8);
        cluster.scale.setScalar(1.5);
        scene.add(cluster);
        stageDecorations.push(cluster);
      }
    }
    player.position.set(0, 0, 7);
    player.rotation.y = Math.PI;
    fieldPartyModels.forEach((m, i) => m.position.set(0, 0, 7 + 1.3 * (i + 1)));
    spawnHealSpot(0, 4);
    // 当たり判定をつけても行けなくならない地点: 出発点・仲間・回復・ボス
    eventPropKeyPoints = [{ x: 0, z: 7 }, ...fieldPartyModels.map((_m, i) => ({ x: 0, z: 7 + 1.3 * (i + 1) })), { x: 0, z: 4 }, { x: 0, z: -5 }];
    // マグマ装飾(床・だまり・壁の流れ)は見た目だけなので当たり判定を付けない
    addPropObstaclesFor(stageDecorations.filter((d) => d && d.name !== `kenney-event-${no}-environment` && d.name !== 'dragon-magma-arena')); // 水晶(キノコ)。Kenney 小物は読み込み後に別途
    // 2026/12/13追加(裏ボス龍): dragon指定時はおこげ龍を置く。
    // 旧ボス龍のひげ飴の精は中ボスとして脇に残る(通常ボスはわたあめおばけ)。
    const bossName = opts?.dragon ? ((window as any).DRAGON_TYPE_NAME || 'おこげ龍') : t.bossName;
    const bossIdx = ENEMY_TYPES.findIndex((e: any) => e.name === bossName);
    spawnBoss(0, -5, bossIdx >= 0 ? bossIdx : (STAGE_BOSS_TYPE_IDX[no] ?? 0));
    (window as any).dragonBossActive = !!opts?.dragon;
    // 2026/12/19: 旧ボスは中ボスとしてボスの間の脇に残す(龍の間には置かない)。
    if (!opts?.dragon && typeof (window as any).spawnOldBossMidboss === 'function') {
      (window as any).spawnOldBossMidboss(no, -6.5, -0.5);
    }
    // 2026/12/04 追加(eb): ステージ17の菌王は仮の姿のHP配分にする(1回の戦闘で4形態と戦うため)。
    if (no === 17) scaleKinKingForm1Hp();
    setLateStageGuide(opts?.dragon
      ? '赤いゲートの先：マグマの岩場で おこげ龍に 立ちむかおう（推奨レベル99。この先は強敵が待っています）'
      : t.bossGuide);
  });
}

/**
 * 2026/12/13追加(裏ボス龍): ステージ16のボスを倒して金の宝箱を開けたあと、
 * 宝箱の奥(0,-10.5)に赤いゲートを出す。任意の強敵で進行必須ではない。
 * ゲートには推奨レベル99を赤く表示し、確認ダイアログでも警告する。
 * ゲートに近づくと確認ダイアログが出て、はいで龍のアリーナへ進む。
 * いいえの場合はその場に残り、メニューの「島にもどる」で帰れる。
 */
function spawnDragonGate(): void {
  if (typeof bossGate !== 'undefined' && bossGate && bossGate.kind === 'dragon') return; // 二重出現防止
  if (typeof (window as any).preloadDragonGlb === 'function') (window as any).preloadDragonGlb();
  spawnBossGate(0, -10.5, {
    kind: 'dragon',
    appear: true, // 2026/12/13追加: ゴーレムのゲートと同じゴゴゴ出現演出(出現条件は従来どおり)
    label: '赤いゲートの先へ すすみますか？',
    desc: 'この先は強敵が待っています。おこげ龍を たおすまで もどれません',
    warning: '推奨レベル99',
    nextAction: () => {
      (window as any).dragonGatePending = false;
      setupLateStageBossArena(16, { dragon: true });
    },
  });
  if (typeof window.storyFlags !== 'undefined') window.storyFlags.dragonGateSeen = true;
  if (typeof window.showToast === 'function') {
    window.showToast('ゴゴゴ…！ 奥に 赤いゲートが 現れた！ 推奨レベル99の強敵が待っています', { duration: 5000 });
  }
  setLateStageGuide('赤いゲートが現れた！ 推奨レベル99の強敵が待っています（帰るときはメニューの「島にもどる」）');
}
(window as any).spawnDragonGate = spawnDragonGate;

// island-stage.ts が window['setupStage'+no] で、maze-generate.ts の reloadCurrentStage が
// window['setupStage'+no+'Floor1'] で関数を動的に探すため、ステージごとに公開する(ステージ13と同じ)。
window.runStage17Finale = runStage17Finale;
window.grantKojiSprite = grantKojiSprite;
window.grantRecruitByName = grantRecruitByName;
window.runEventWreckFinale = runEventWreckFinale;
window.runEventWarehouseFinale = runEventWarehouseFinale;
[14, 15, 16, 17].forEach((no) => {
  window['setupStage' + no] = () => setupLateStage(no);
  window['setupStage' + no + 'Floor1'] = () => setupLateStageFloor1(no);
});
// イベント難破船(ステージ番号101)は村が無く、島(event-stage.ts)の入口から迷路へ入る。
window.setupStage101Floor1 = () => setupLateStageFloor1(101);
window.setupStage102Floor1 = () => setupLateStageFloor1(102); // 第2章「忘れられた倉庫」
window.setupStage103Floor1 = () => setupLateStageFloor1(103); // 第3章「おかし工房の市場」
window.setupStage104Floor1 = () => setupLateStageFloor1(104); // 第4章「星くず宇宙ステーション」
window.setupStage105Floor1 = () => setupLateStageFloor1(105); // 「魚のうらみ」(タケオに魚をあげると解放)
