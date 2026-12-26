/* =========================================================
   village-town.ts — 各ステージの「村」刷新 (2026/10/01 追加)

   経緯: これまでの村は「13x13の四角い部屋に村人1人とゲートがあるだけ」で、
   通り抜けるだけの場所だった。そこで、村を「寄り道する理由のある場所」に作り替えた。
     ・広場+大通りのある大きな村(14x14の半径)に、建物を4軒並べる
     ・どうぐや / ぶきや: 家の中に入って買い物ができる(装備は村ごとに品揃えが違い、1点ずつの買い切り)
     ・民家2軒: 中に入れて、宝箱とNPCがいる(うち1つは金の宝箱)
     ・ぶきやの裏に隠し宝箱、掲示板・子どもNPCがヒントをくれる

   しくみ(事故を減らすための方針):
     ・家の中は「村の外れの別の場所(x=70〜)に作った小部屋へプレイヤーを移動させる」方式。
       ステージの作り直しをしないので、村の配置やBGMは変わらず、読み込みも走らない。
     ・宝箱は既存のspawnChest()をそのまま使う(開封済みはopenedChestIdsに保存され、リロードしても復活しない)。
     ・店の「売り切れ」も同じopenedChestIdsに記録する(セーブ項目を増やさない)。
       ID形式: vshop:<ステージ番号>:<商品キー>
     ・村人との会話は既存のspawnVillagerNPC()を使う。
   登録先: src/main.tsのlegacyScripts / sw.jsのプリキャッシュ / tsconfig.jsonのinclude
========================================================= */

interface VillageTheme {
  name: string;
  wall: number;
  roof: number;
  accent: number;
  leaf: number;
  rarity: number; // ぶきやの基本レア度(1〜5)
}

const VILLAGE_THEMES: Record<number, VillageTheme> = {
  1:  { name: 'ケーキむら',     wall: 0xf7c8dc, roof: 0x7a4326, accent: 0xfff0d6, leaf: 0x6fbf6a, rarity: 2 },
  2:  { name: 'わがしのさと',   wall: 0xe9dcbc, roof: 0x3f5d3a, accent: 0xc8473c, leaf: 0x4f8f4a, rarity: 2 },
  3:  { name: 'フルーツむら',   wall: 0xfff0a8, roof: 0xe8643c, accent: 0x5fbf4a, leaf: 0x7fcf4a, rarity: 3 },
  5:  { name: 'せいれいのさと', wall: 0xcfe3f0, roof: 0x4f7fb0, accent: 0x7fe0e8, leaf: 0x6fb8c8, rarity: 3 },
  6:  { name: 'りょうしむら',   wall: 0xd8c6a0, roof: 0x34607f, accent: 0xff8a6a, leaf: 0x4f8f6a, rarity: 4 },
  7:  { name: 'やきにくのさと', wall: 0xb8573e, roof: 0x34241e, accent: 0xff9a3c, leaf: 0x6a5a3a, rarity: 4 },
  8:  { name: 'パンやむら',     wall: 0xe8b46c, roof: 0x7a4a26, accent: 0xfff0d0, leaf: 0x7a9a3a, rarity: 4 },
  12: { name: 'ふるびたむら',   wall: 0x6f5f73, roof: 0x2c3a30, accent: 0xb48cff, leaf: 0x2f4a3a, rarity: 5 },
  13: { name: 'きおくのむら',   wall: 0xcdb8b0, roof: 0x6a3a4a, accent: 0xffc2d0, leaf: 0x7a5a6a, rarity: 5 },
};
const VILLAGE_THEME_DEFAULT: VillageTheme = { name: 'むら', wall: 0xd8c8b0, roof: 0x6a4a3a, accent: 0xffd447, leaf: 0x4f8f4a, rarity: 2 };

/** ぶきやの売値(レア度別)。ガチャ(300コイン/星3以上確定)と比べて、安すぎず高すぎない水準 */
const VILLAGE_EQUIP_PRICE: Record<number, number> = { 1: 50, 2: 90, 3: 180, 4: 350, 5: 700 };

/* ---------------------------------------------------------
   どのステージに村を作るか (2026/10/01 変更: 全ステージ→特別なステージだけ)
   ここに番号を足せば、そのステージにも村ができる(外観はVILLAGE_THEMES、セリフはVILLAGE_STORYで指定)。
   村のないステージは、従来の小さな入口(村人1人+ゲート)のまま。
--------------------------------------------------------- */
const VILLAGE_TOWN_STAGES: number[] = [1, 5, 6, 12, 13];
function isVillageTownStage(stageNo: number): boolean { return VILLAGE_TOWN_STAGES.includes(stageNo); }
window.isVillageTownStage = isVillageTownStage;

/* ---------------------------------------------------------
   村の形・配置 (2026/12/02 追加: 村の刷新)
   形: square=今まで通りの四角い広場 / round=丸い広場(円形の壁と柵) / L=L字の配置(北の列+西の列に建物が並ぶ。壁は四角のまま)
   配置: 5つの村のステージごとに、建物の位置・大きさ・屋根の形を変える。
   守ること: どうぐやは西、ぶきやは東(かんばんの文面「西のどうぐや、東のぶきや」と一致させる)。
   ステージ1はチュートリアルのため、今まで通りの配置のまま(どうぐや=西の建物、おばあさんの家=南西の家)。
   建物の位置は、北のゲートへの道(x∈[-2.5,2.5]、z∈[-14,-8])・大通り(x∈[-1.6,1.6])・
   プレイヤーの開始位置(0,12)・中央の広場(中心から5.2)をふさがない。
--------------------------------------------------------- */
type VillageRoof = 'cone' | 'gable' | 'dome' | 'flat';
type VillageShape = 'square' | 'round' | 'L';
const VILLAGE_SHAPES: Record<number, VillageShape> = {
  1: 'square', 5: 'round', 6: 'L', 12: 'square', 13: 'round',
};
function villageShapeFor(stageNo: number): VillageShape { return VILLAGE_SHAPES[stageNo] ?? 'square'; }
window.villageShapeFor = villageShapeFor;

interface VillageBuildingDef {
  kind: string; x: number; z: number; w: number; d: number; h: number; roof: VillageRoof; shop: boolean;
}
interface VillageLayout {
  buildings: VillageBuildingDef[];
  child: [number, number]; board: [number, number]; barrel: [number, number]; hiddenChest: [number, number];
}
const VILLAGE_LAYOUTS: Record<number, VillageLayout> = {
  1: {
    buildings: [
      { kind: 'item',   x: -8.5, z: -4.0, w: 5.6, d: 4.4, h: 3.0, roof: 'gable', shop: true },
      { kind: 'arms',   x:  8.5, z: -4.0, w: 5.6, d: 4.4, h: 3.0, roof: 'gable', shop: true },
      { kind: 'houseA', x: -8.5, z:  6.5, w: 4.4, d: 3.6, h: 2.6, roof: 'dome',  shop: false },
      { kind: 'houseB', x:  8.5, z:  6.5, w: 4.4, d: 3.6, h: 2.6, roof: 'dome',  shop: false },
    ],
    child: [5.6, 4.6], board: [-2.9, -7.4], barrel: [-10.0, -8.2], hiddenChest: [-10.6, -8.9],
  },
  5: {
    buildings: [
      { kind: 'item',   x: -9.0, z: -2.0, w: 5.6, d: 4.4, h: 3.0, roof: 'gable', shop: true },
      { kind: 'arms',   x:  9.0, z: -2.0, w: 5.6, d: 4.4, h: 3.0, roof: 'gable', shop: true },
      { kind: 'houseA', x: -5.5, z:  8.0, w: 4.4, d: 3.6, h: 2.6, roof: 'dome',  shop: false },
      { kind: 'houseB', x:  5.5, z:  8.0, w: 4.4, d: 3.6, h: 2.6, roof: 'dome',  shop: false },
    ],
    child: [0, 9.0], board: [-3.5, -8.5], barrel: [-11.5, -5.5], hiddenChest: [-11.0, -6.8],
  },
  6: {
    buildings: [
      { kind: 'item',   x: -8.0, z: -8.5, w: 5.6, d: 4.4, h: 3.0, roof: 'gable', shop: true },
      { kind: 'arms',   x:  8.0, z: -8.5, w: 5.6, d: 4.4, h: 3.0, roof: 'gable', shop: true },
      { kind: 'houseA', x: -10.5, z: -0.5, w: 4.4, d: 3.6, h: 2.6, roof: 'gable', shop: false },
      { kind: 'houseB', x: -10.5, z:  5.0, w: 4.4, d: 3.6, h: 2.6, roof: 'gable', shop: false },
      { kind: 'houseC', x: -10.5, z: 10.0, w: 4.0, d: 3.4, h: 2.6, roof: 'flat',  shop: false },
    ],
    child: [5.0, 6.0], board: [-3.0, -10.5], barrel: [-9.5, -11.8], hiddenChest: [-10.8, -12.3],
  },
  12: {
    buildings: [
      { kind: 'item',   x: -9.0, z: -6.0, w: 5.6, d: 4.4, h: 3.0, roof: 'flat', shop: true },
      { kind: 'arms',   x:  9.0, z: -6.0, w: 5.6, d: 4.4, h: 3.0, roof: 'flat', shop: true },
      { kind: 'houseA', x: -9.0, z:  7.0, w: 4.4, d: 3.6, h: 2.6, roof: 'flat', shop: false },
      { kind: 'houseB', x:  9.0, z:  7.0, w: 4.4, d: 3.6, h: 2.6, roof: 'flat', shop: false },
    ],
    child: [4.5, 5.0], board: [-3.0, -8.5], barrel: [-12.2, -8.8], hiddenChest: [-12.8, -10.0],
  },
  13: {
    buildings: [
      { kind: 'item',   x: -9.0, z: -3.0, w: 5.6, d: 4.4, h: 3.0, roof: 'gable', shop: true },
      { kind: 'arms',   x:  9.0, z: -3.0, w: 5.6, d: 4.4, h: 3.0, roof: 'gable', shop: true },
      { kind: 'houseA', x: -6.0, z:  7.5, w: 4.4, d: 3.6, h: 2.6, roof: 'dome',  shop: false },
      { kind: 'houseB', x:  6.0, z:  7.5, w: 4.4, d: 3.6, h: 2.6, roof: 'dome',  shop: false },
      { kind: 'houseC', x: 10.8, z:  2.3, w: 4.0, d: 3.4, h: 2.6, roof: 'dome',  shop: false },
    ],
    child: [0, 9.0], board: [-3.5, -8.5], barrel: [-11.5, -6.8], hiddenChest: [-11.0, -7.8],
  },
};
function villageLayoutFor(stageNo: number): VillageLayout { return VILLAGE_LAYOUTS[stageNo] ?? VILLAGE_LAYOUTS[1]!; }
window.villageLayoutFor = villageLayoutFor;
/** 3軒目の民家(houseC)の看板。ステージごとに名前が違う */
function vtHouseCSign(stageNo: number): string {
  if (stageNo === 6) return 'あみやど';
  if (stageNo === 13) return 'おもいでの家';
  return 'みんなの家';
}

const HARVEST_FESTIVAL_START_KEY = 'harvest-festival:started';
const HARVEST_FESTIVAL_COMPLETE_KEY = 'harvest-festival:complete';
const HARVEST_FESTIVAL_STOPS: Record<number, { item: string; colors: number[] }> = {
  1: { item: 'いちご', colors: [0xff4f77, 0xffd447, 0x6fbf6a] },
  5: { item: '精霊のしずく', colors: [0x68d8f2, 0x9b8cff, 0xb9f4e8] },
  6: { item: '海の幸', colors: [0xff9866, 0x67cce8, 0xffd447] },
};

/** そのステージのボスを倒したことがあるか。
 *  unlockNextStageAndSave()が書く記録(stage-cleared:N)を見る。この記録を足す前のセーブでも
 *  動くよう、「次のステージが解放済み」も合格にする(ステージ13のように次が無い場合は記録だけが頼り) */
function vtIsCleared(stageNo: number): boolean {
  if (openedChestIds.has(`stage-cleared:${stageNo}`)) return true;
  const stages: any[] = window.STAGES || [];
  const next = stages.find(st => st.no === stageNo + 1);
  return !!(next && next.unlocked);
}

/** 2026/12/26追加(周DG): 今の冒険でそのステージが解放済みか。
 * セーブ置き換え後も村の場面は残るため、組み立て時の解放状態で
 * 報酬系の対象(収穫祭の材料かご)を使わせないための判定。 */
function vtStageUnlockedNow(stageNo: number): boolean {
  if (stageNo <= 1) return true;
  const stages: any[] = window.STAGES || [];
  const stage = stages.find(st => st.no === stageNo);
  return !!(stage && stage.unlocked);
}

/* ---------------------------------------------------------
   村のセリフ (2026/10/01 本番の文面に差し替え。書き換えるときは、この表だけを編集すればよい)
   granny=家の中の住人 / child=広場にいる子ども / board=かんばんの最後の1行 / keeper=店主のあいさつ
   〜Clear は、そのステージのボスを倒したあとに入り直したときのセリフ
   signA/signB=2軒の民家の看板(5文字以内)
   各ステージ既存のストーリー(story.ts)と矛盾しないよう、ボス名・設定はそちらに合わせてある
--------------------------------------------------------- */
interface VillageStory {
  grannyName: string; childName: string; signA: string; signB: string;
  granny: string[]; grannyClear: string[];
  child: string[]; childClear: string[];
  board: string; boardClear: string;
  keeper: { item: string; arms: string; itemClear: string; armsClear: string };
}
const VILLAGE_HINT_BACK = 'そういえば、どうぐやの裏の木かげに、誰かが隠した箱があるらしいよ。';
const VILLAGE_HINT_HOUSE = 'この家の宝箱かい？ ああ、開けていいよ。年寄りには もう重くてねえ。';
const VILLAGE_CHILD_ARMS = 'ぶきやの装備は 1つずつしかないんだって！ 早い者勝ちだよ！';
// 2026/12/11 追加(ユーザー提案): ボス捕獲のルールを村の子供NPCのセリフで知らせる
const VILLAGE_CHILD_BOSS_CAPTURE = 'ボスはね、はじめての戦いでは 弁当につめられないんだって。1回 たおしてから もういちど 戦うと、つかまえられるように なるんだよ！ でも菌王みたいに、つめられない相手も いるんだって。';
const VILLAGE_CHILD_BOSS_CAPTURE_CLEAR = 'ボスを たおしたんだね！ もういちど 戦えば、今度は 弁当につめられるよ！';
// 2026/12/20 追加(終盤編成門番の明示): S12以降はボス捕獲+回復役が事実上必須(sim実測)。
// 終盤の村(12・13)の子供だけが一言添える。門前警告と対で「編成を見直す」行動へつなげる。
const VILLAGE_CHILD_LATE_PARTY = '終盤のボスは強いよ。再戦で捕まえたボスの仲間と、回復とくぎの子を連れていくと安心だよ！';
// 2026/12/18 追加(冷蔵庫仕様): 期限探し・カビ感染・ラッピング・棚の冷え方を子供NPCが教える
const VILLAGE_CHILD_FRIDGE_EXPIRY = '冷蔵庫の食べ物、うしろを見た？ 期限って、回さないと見えないんだよ。';
const VILLAGE_CHILD_FRIDGE_MOLD = 'カビた子は、隣の子にうつしちゃうから、はなして置くかラップしてね。';
const VILLAGE_CHILD_FRIDGE_WRAP = 'ラップ、うまくいくと長持ちするんだって。でも1回だけの勝負なんだよ。';
const VILLAGE_CHILD_FRIDGE_SHELF = '下の段が一番冷えるから、大事な子は下に入れるといいよ。';
const VILLAGE_CHILD_FRIDGE_LINES = [VILLAGE_CHILD_FRIDGE_EXPIRY, VILLAGE_CHILD_FRIDGE_MOLD, VILLAGE_CHILD_FRIDGE_WRAP, VILLAGE_CHILD_FRIDGE_SHELF];
const VILLAGE_CHILD_SECRET = 'ぼくの家の奥に、金色の宝箱があるんだ。みんなには 内緒だよ！';
const VILLAGE_BOARD_HINT = 'ボスを倒すと、この村に いいことがあるとか……？';
const VILLAGE_BOARD_THANKS = 'ボスを倒してくれて ありがとう！ 広場の宝箱は、村からの お礼です。';

const VILLAGE_STORY: Record<number, VillageStory> = {
  1: {
    grannyName: 'ケーキ屋のおばあさん', childName: 'ケーキ屋の子', signA: 'ケーキ屋', signB: 'こどもの家',
    granny: [
      'おや、見ない顔だね。ようこそ、ケーキの村へ。ゆっくりしていっておくれ。',
      '甘いものは傷みやすいのが玉にきずでね。弁当につめた子も、ほうっておくと だんだん鮮度が落ちてしまうんだよ。',
      'そんなときは「ボックス」に預けるといい。冷蔵庫みたいなもので、預けているあいだは 傷みがゆっくりになるのさ。',
      '島に戻ったら、メニューの「パーティ」から 実際に預けてごらん。やり方は 画面でも 案内が出るよ。',
      VILLAGE_HINT_BACK,
      'そこの宝箱も、開けてごらん。旅のお守りになるはずさ。',
    ],
    grannyClear: [
      'バースデーケーキ王を倒してくれたんだってね！ 村じゅう、甘い香りが戻って大騒ぎだよ。',
      'お礼に、広場へ宝箱を置いておいたよ。遠慮なく持っておいき。',
      'ぶきやの親父さんも、「とっておき」の装備を並べたそうだよ。見ていっておくれ。',
    ],
    child: [
      VILLAGE_CHILD_ARMS,
      VILLAGE_CHILD_SECRET,
      VILLAGE_CHILD_BOSS_CAPTURE,
      ...VILLAGE_CHILD_FRIDGE_LINES,
      'ダンジョンのどこかに「学びの回廊」の鳥居があるんだって。くぐってクイズに挑戦すると、コインがもらえるらしいよ！',
    ],
    childClear: [
      '甘い匂いが 戻ってきた！ 旅の人、ありがとう！',
      'ぶきやに「とっておき」が 並んでるよ。見にいってみて！',
      VILLAGE_CHILD_BOSS_CAPTURE_CLEAR,
      ...VILLAGE_CHILD_FRIDGE_LINES,
    ],
    board: VILLAGE_BOARD_HINT, boardClear: VILLAGE_BOARD_THANKS,
    keeper: {
      item: 'いらっしゃい！ ケーキのしまの旅は 甘くないぞ。くすりは 多めに 持っていきな。',
      arms: 'うちの装備は 1点ものだ。早い者勝ちだぜ。',
      itemClear: 'バースデーケーキ王を倒したんだってな！ ひいきにしてくれよ、英雄さん。',
      armsClear: '「とっておき」を 奥から出してきたぞ。英雄さんに ぴったりだ。',
    },
  },
  5: {
    grannyName: 'まぼろしのおばば', childName: 'せいれいの子', signA: 'おばばの家', signB: 'こどもの家',
    granny: [
      '……おや。あんたの顔、どこかで見たような……いや、気のせいかね。',
      'ここは海の精霊が見せる、まぼろしの里さ。わしらも、本当はここにはいないのかもしれないよ。',
      'それでも、あんたを迎えるのは 楽しいものだねえ。……ずいぶん長いこと、誰かを 待っていた気がするよ。',
      VILLAGE_HINT_BACK,
      VILLAGE_HINT_HOUSE,
    ],
    grannyClear: [
      '試練を終えたんだね。……不思議だね、あんたを見送るのは 初めてじゃない気がするよ。',
      '広場の宝箱は、精霊たちからの贈り物さ。受け取っておくれ。',
      'きっと、いつか思い出す時が来るよ。焦らなくていいさ。',
    ],
    child: [
      'ここのみんなは 海の精霊の幻なんだって。でも、さわると あったかいでしょ？',
      VILLAGE_CHILD_ARMS,
      VILLAGE_CHILD_SECRET,
      VILLAGE_CHILD_BOSS_CAPTURE,
      ...VILLAGE_CHILD_FRIDGE_LINES,
    ],
    childClear: ['遠くで、大きなケーキや ようかんの人たちが 手を振ってたよ。……なんでだろう。', VILLAGE_CHILD_BOSS_CAPTURE_CLEAR, ...VILLAGE_CHILD_FRIDGE_LINES],
    board: 'ここで出会うものは みな幻。でも、手に入る力は 本物です。',
    boardClear: '修行完了！ 広場の宝箱は、精霊たちからの贈り物です。',
    keeper: {
      item: 'いらっしゃい。幻の店でも、くすりの効き目は 本物だよ。',
      arms: '精霊が鍛えた装備さ。幻に見えて、持てばちゃんと重いよ。',
      itemClear: 'また会ったね。……なんだか、ずっと昔から 知っている気がするよ。',
      armsClear: '試練を越えた あんたに、「とっておき」を 出そうかね。',
    },
  },
  6: {
    grannyName: '網元のじいさん', childName: '漁師の子', signA: 'あみもと', signB: 'りょうしの家',
    granny: [
      'おう、旅の人か。いい潮の日に 来たな。ここは魚介のしま、うまいものには 事欠かんぞ。',
      'ただな、魚は 傷みやすい。獲れたての新鮮なうちに 食うのが一番だ。傷んだもんを食うと、腹をこわして 力が出なくなっちまう。',
      '潮の満ち引きもあるから、足元には 気をつけな。つりざおは 忘れんようにな。',
      VILLAGE_HINT_BACK,
      VILLAGE_HINT_HOUSE,
    ],
    grannyClear: [
      'クラーケン大王を 倒したって！？ こりゃあ 大漁だ！ 村じゅう お祭りさわぎだよ。',
      '広場の宝箱は、村の みんなからの お礼だ。持っていきな。',
      'あの大王から 海の幸を分けてもらうとは、大したもんだ。……この先の島も、味が薄まってるって噂だ。気をつけてな。',
    ],
    child: [
      'ぼく、いつか 釣りの名人に なるんだ！ 港のおかみさんに 教わってるんだよ。',
      VILLAGE_CHILD_ARMS,
      VILLAGE_CHILD_SECRET,
      VILLAGE_CHILD_BOSS_CAPTURE,
      ...VILLAGE_CHILD_FRIDGE_LINES,
    ],
    childClear: ['クラーケン大王の 海の幸、すっごく おいしかった！ ありがとう！', VILLAGE_CHILD_BOSS_CAPTURE_CLEAR, ...VILLAGE_CHILD_FRIDGE_LINES],
    board: 'この先は 魚介のしま。つりざおを お忘れなく！', boardClear: VILLAGE_BOARD_THANKS,
    keeper: {
      item: 'へい、らっしゃい！ 海の男は くすりを けちらねえもんだ。',
      arms: '潮風に 鍛えられた装備だ。1点ずつしかねえから、早いもん勝ちだぜ。',
      itemClear: 'クラーケン大王を倒すたぁ、大したもんだ！ ごひいきに！',
      armsClear: '「とっておき」を 出すぜ。大王を倒した腕に ふさわしい品だ。',
    },
  },
  12: {
    grannyName: '森のおばあさん', childName: 'おびえた子', signA: 'ふるい家', signB: 'こどもの家',
    granny: [
      '……こんな森の奥まで、よく来たねえ。ここは見ての通り、不気味な森さ。',
      'ついさっきも、財布を探してるとかいう 若い男が 通っていったよ。「このへんで落とした気がする」ってね。',
      '頭を押さえて、何かに 引っぱられてるような様子だった。……無事だと いいんだがね。',
      VILLAGE_HINT_BACK,
      VILLAGE_HINT_HOUSE,
    ],
    grannyClear: [
      '森の奥の いやな気配が 消えたよ……。あんたたちが やってくれたんだね。',
      '広場の宝箱は、この村の かたみ分けさ。持っておいき。',
      'そうそう、あの財布の兄さん、見つかったのかい？ ……そうかい、そりゃあ よかった。',
    ],
    child: [
      '夜になると、森の奥で 灯りが ゆらゆら動くんだ……。こわいよ……。',
      VILLAGE_CHILD_ARMS,
      VILLAGE_CHILD_SECRET,
      VILLAGE_CHILD_BOSS_CAPTURE,
      VILLAGE_CHILD_LATE_PARTY,
      ...VILLAGE_CHILD_FRIDGE_LINES,
    ],
    childClear: ['森が また 静かに なったよ。もう こわくない！ ありがとう！', VILLAGE_CHILD_BOSS_CAPTURE_CLEAR, VILLAGE_CHILD_LATE_PARTY, ...VILLAGE_CHILD_FRIDGE_LINES],
    board: '不気味な森。……視線を 感じても、立ち止まらないこと。', boardClear: VILLAGE_BOARD_THANKS,
    keeper: {
      item: '……いらっしゃい。こんな森で 店を開けてる物好きは、うちくらいさ。',
      arms: '古い装備ばかりだが、腕は確かだよ。',
      itemClear: '森が 明るくなったよ。……ゆっくり 見ていきな。',
      armsClear: '「とっておき」を 出そうか。……あんたたちなら、使いこなせるだろう。',
    },
  },
  13: {
    grannyName: 'なつかしいおばあさん', childName: 'ふしぎな子', signA: 'なつかしい家', signB: 'こどもの家',
    granny: [
      '……おや、お客さんかい。……その後ろの子、どこかで……いや、気のせいだね。',
      'ここの景色はね、誰かの記憶でできているのさ。かたちは あいまいでも、ぬくもりは 本物だよ。',
      '近ごろ、村の みんなの思い出が 少しずつ 薄れていってねえ。祭壇に、黒い影が 居座っているらしいんだよ。',
      VILLAGE_HINT_BACK,
      VILLAGE_HINT_HOUSE,
    ],
    grannyClear: [
      '祭壇の影が 消えたよ……。思い出が ひとつずつ、あたたかく 戻ってくるのが わかる。',
      'あの子に 伝えておくれ。ちゃんと 見ていたよ、ってね。',
      '広場の宝箱は、この村からの 贈り物だよ。',
    ],
    child: [
      'ここの人たちは、みんな 誰かの思い出から できてるんだって。',
      VILLAGE_CHILD_ARMS,
      VILLAGE_CHILD_SECRET,
      VILLAGE_CHILD_BOSS_CAPTURE,
      VILLAGE_CHILD_LATE_PARTY,
      ...VILLAGE_CHILD_FRIDGE_LINES,
    ],
    childClear: ['胸のあたりが ぽかぽかするんだ。ありがとう。', VILLAGE_CHILD_BOSS_CAPTURE_CLEAR, VILLAGE_CHILD_LATE_PARTY, ...VILLAGE_CHILD_FRIDGE_LINES],
    board: '記憶の祭壇は 北のゲートの先。……忘れたくないものを、思い浮かべて。',
    boardClear: '記憶は 消えなかった。広場の宝箱は、この村からの 贈り物です。',
    keeper: {
      item: 'いらっしゃい……なんだか 懐かしい気がするね。くすりなら たっぷりあるよ。',
      arms: '思い出のこもった 装備さ。ひとつずつ 大事にしておくれ。',
      itemClear: 'また来てくれたね。……あたたかい 夕焼けだ。',
      armsClear: '「とっておき」だよ。……大切に 使っておくれ。',
    },
  },
};
const VILLAGE_STORY_DEFAULT: VillageStory = {
  grannyName: 'おばあさん', childName: 'こども', signA: 'おばあの家', signB: 'こどもの家',
  granny: ['おや、いらっしゃい。ゆっくりしておいき。', VILLAGE_HINT_BACK, VILLAGE_HINT_HOUSE],
  grannyClear: ['ありがとう。広場の宝箱は、村からの お礼だよ。'],
  child: [VILLAGE_CHILD_ARMS, VILLAGE_CHILD_SECRET, VILLAGE_CHILD_BOSS_CAPTURE, ...VILLAGE_CHILD_FRIDGE_LINES],
  childClear: ['ありがとう、旅の人！', VILLAGE_CHILD_BOSS_CAPTURE_CLEAR, ...VILLAGE_CHILD_FRIDGE_LINES],
  board: VILLAGE_BOARD_HINT, boardClear: VILLAGE_BOARD_THANKS,
  keeper: {
    item: 'いらっしゃい！ なにに するかね？', arms: 'うちの装備は 1つずつしか ないよ。',
    itemClear: 'いつも ごひいきに！', armsClear: '「とっておき」を 並べたよ。',
  },
};
function vtStory(stageNo: number): VillageStory { return VILLAGE_STORY[stageNo] ?? VILLAGE_STORY_DEFAULT; }
/** 村の住人の名前か(story.tsの顔アイコン判定から呼ばれる。セリフ表の名前を書き換えても自動で追従する) */
function isVillageTownSpeaker(name: string): boolean {
  return [...Object.values(VILLAGE_STORY), VILLAGE_STORY_DEFAULT].some(v => v.grannyName === name || v.childName === name);
}
window.isVillageTownSpeaker = isVillageTownSpeaker;
// 2026/12/06 変更(タケオのボイス): voices を渡すと各行に台本IDが付く(タケオの行だけ渡す)
function vtTalk(name: string, texts: string[], voices?: string[]): { name: string; text: string; voice?: string }[] {
  return texts.map((text, i) => (voices && voices[i] ? { name, text, voice: voices[i] } : { name, text }));
}

// ===== 栄養の豆知識 (2026/12/03 追加) =====
// 掲示板は読むたびに1つずつ順番に、村人(おばあさん・子ども)は村ごとに決まった1つを、
// 既存のヒントや会話のあとに足す。既存の文面は変えない。
const VILLAGE_NUTRITION_TIPS: string[] = [
  'たんぱく質は、筋肉や血など からだをつくる材料。肉・魚・卵・大豆に多いよ。',
  '炭水化物は、からだを動かすエネルギー源。ごはんやパンを抜きすぎると、力が出にくくなるよ。',
  '脂質は、エネルギーをためる働きがある。大事な栄養だけど、とりすぎには気をつけよう。',
  'ビタミンは、からだの調子を整える手伝いをするよ。不足すると肌や歯ぐきが悪くなるよ。',
  'ミネラルは、骨や血をつくる材料。鉄は血の材料のひとつだよ。',
  'いろいろな食べ物を組み合わせる「バランスのよい食事」が基本だよ。かたよらないようにしよう。',
  '食べ物を保存するときは、冷蔵庫で冷やすのが基本。ただし冷やすだけでは菌は死なないよ。',
  '料理の前と食事の前には、手を洗おう。食中毒の予防の第一歩だよ。',
];

let vtBoardTipIndex = 0;
/** 掲示板用: 読むたびに次の豆知識を返す(順番にひと回りする)。 */
function vtNextBoardTip(): string {
  const tip = VILLAGE_NUTRITION_TIPS[vtBoardTipIndex % VILLAGE_NUTRITION_TIPS.length]!;
  vtBoardTipIndex += 1;
  return `【栄養の豆知識】${tip}`;
}

/** 村人用: 村(ステージ番号)ごとに決まった豆知識を返す。話しかけるたびに変わらない。 */
function vtVillagerTip(stageNo: number, who: 'granny' | 'child'): string {
  const offset = who === 'granny' ? 0 : 3;
  const tip = VILLAGE_NUTRITION_TIPS[(stageNo + offset) % VILLAGE_NUTRITION_TIPS.length]!;
  return `そうそう、${tip}`;
}

// ===== 掲示板の栄養クイズ (2026/12/03 追加 co) =====
// 8件の豆知識それぞれの「正解」。VILLAGE_NUTRITION_TIPS / QUIZ_QUESTIONS と同じ順番。
// 1〜5件目は栄養の種類そのもの。6〜8件目は特定の栄養の話ではないので、話の主題を正解にする
// (「バランスのよい食事」「冷蔵庫での保存」「手洗い」)。選択肢はこの8件の正解の中からのみ組む。
const VILLAGE_NUTRITION_QUIZ_ANSWERS: string[] = [
  'たんぱく質',
  '炭水化物',
  '脂質',
  'ビタミン',
  'ミネラル',
  'バランスのよい食事',
  '冷蔵庫での保存',
  '手洗い',
];

// 2026/12/09 追加: 掲示板クイズの問題文。豆知識の本文(説明文)をそのまま出すのではなく、
// 現実の栄養・食べ物を直接聞く「？」形式にする。VILLAGE_NUTRITION_TIPS / ANSWERS と同じ順番。
// 2026/12/09 追加(難しさ点検): 選択肢は通常ほかの問題の正解から抽選するが、
// 「バランスのよい食事」の問題だけは文の形で消去できてしまうため、
// 食事の形をした間違い選択肢を専用に用意する。添字は QUESTIONS と同じ順番。
const VILLAGE_NUTRITION_QUIZ_DISTRACTORS: Record<number, string[]> = {
  5: ['主食だけの食事', '好きなものだけの食事'],
};

const VILLAGE_NUTRITION_QUIZ_QUESTIONS: string[] = [
  '筋肉や血など、からだをつくる材料になる栄養があるよ。肉・魚・卵・大豆に多い栄養はどれでしょう？',
  'からだを動かすエネルギー源になる栄養があるよ。ごはんやパンに多く含まれる栄養はどれでしょう？',
  'エネルギーをためる働きがある栄養があるよ。大事だけれど、とりすぎに気をつけたい栄養はどれでしょう？',
  'からだの調子を整える手伝いをする栄養があるよ。不足すると肌や歯ぐきの調子が悪くなる栄養はどれでしょう？',
  '骨や血をつくる材料になる栄養があるよ。鉄もそのなかまである栄養はどれでしょう？',
  '食事は、1つの栄養にかたよらないことが基本だよ。いろいろな食べ物を組み合わせる食事はどれでしょう？',
  '食べ物の菌は、冷やすだけでは死なないよ。増える速さを遅くして保存する基本の方法はどれでしょう？',
  '食中毒予防の第一歩になる行いがあるよ。料理の前と食事の前に行うのはどれでしょう？',
];

/** 掲示板の栄養クイズを開く。現実の栄養・食べ物を直接聞く問題文を3択で選ぶ。
 * 回廊のクイズモーダル(shrine-quiz-modal)の見せ方を流用する(タイトル・問いかけ行・選択肢・答え合わせ)。
 * 正解・不正解どちらでも豆知識の本文を出して学べる。報酬や数値は無い。
 * 村人の会話(vtVillagerTip)は今まで通り文章のまま。おまつりの掲示板(ステージ1・未クリア時)も文章のまま。 */
function vtOpenBoardNutritionQuiz(): void {
  const idx = vtBoardTipIndex % VILLAGE_NUTRITION_TIPS.length;
  const tip = VILLAGE_NUTRITION_TIPS[idx]!;
  const answer = VILLAGE_NUTRITION_QUIZ_ANSWERS[idx]!;
  const modal = document.getElementById('shrine-quiz-modal');
  const titleEl = document.getElementById('shrine-quiz-title');
  const qEl = document.getElementById('shrine-quiz-question');
  const optsEl = document.getElementById('shrine-quiz-options');
  const resultEl = document.getElementById('shrine-quiz-result');
  const nextBtn = document.getElementById('btn-shrine-quiz-next') as HTMLButtonElement | null;
  const gateNoEl = document.getElementById('shrine-quiz-gate-no');
  if (!modal || !titleEl || !qEl || !optsEl || !resultEl || !nextBtn) return;
  vtBoardTipIndex += 1; // クイズを出した分だけ進める(読むたびに次の豆知識になる)
  if (typeof dialogueOpen !== 'undefined') dialogueOpen = true;
  window.dialogueOpen = true;
  if (gateNoEl) gateNoEl.innerHTML = ''; // 回廊の鳥居ドットは掲示板クイズでは出さない
  // 2026/12/16 追加(要望): ヒントボタンは学びの回廊のクイズ用。掲示板クイズでは出さない
  const triviaEl = document.getElementById('shrine-quiz-trivia');
  if (triviaEl) triviaEl.style.display = 'none';
  const hintBtnEl = document.getElementById('btn-shrine-quiz-hint');
  const hintTextEl = document.getElementById('shrine-quiz-hint');
  if (hintBtnEl) hintBtnEl.style.display = 'none';
  if (hintTextEl) hintTextEl.style.display = 'none';
  titleEl.textContent = '栄養クイズ';
  qEl.style.display = ''; // 周S: 回廊クイズが消した問題文表示を戻す
  if (typeof updateVillagerHint === 'function') updateVillagerHint(false);
  qEl.innerHTML = `<span class="quiz-question-text">${escapeHtml(VILLAGE_NUTRITION_QUIZ_QUESTIONS[idx]!)}</span>`;
  resultEl.style.display = 'none';
  nextBtn.style.display = 'none';
  nextBtn.textContent = 'とじる';
  const dedicated = VILLAGE_NUTRITION_QUIZ_DISTRACTORS[idx];
  let wrongs: string[];
  if (dedicated && dedicated.length >= 2) {
    wrongs = [dedicated[0]!, dedicated[1]!];
  } else {
    const others = VILLAGE_NUTRITION_QUIZ_ANSWERS.filter((_a, i) => i !== idx);
    for (let i = others.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [others[i], others[j]] = [others[j]!, others[i]!];
    }
    wrongs = [others[0]!, others[1]!];
  }
  const options = [answer, wrongs[0]!, wrongs[1]!];
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j]!, options[i]!];
  }
  optsEl.style.display = 'grid';
  optsEl.innerHTML = options.map((opt, i) =>
    `<button class="btn quiz-option-btn" data-idx="${i}">${escapeHtml(opt)}</button>`
  ).join('');
  modal.style.display = 'flex';
  // 2026/12/25修正(周AP): 答え合わせは1回だけ(結果表示が後勝ちで替わらない)
  let boardQuizAnswered = false;
  optsEl.querySelectorAll('button[data-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (boardQuizAnswered) return;
      // 2026/12/26修正(周CP): 閉じた後の残留選択肢で答え合わせしない
      if (modal.style.display !== 'flex') return;
      boardQuizAnswered = true;
      const chosen = options[Number((btn as HTMLElement).dataset.idx)];
      optsEl.style.display = 'none';
      resultEl.style.display = 'block';
      nextBtn.style.display = 'inline-block';
      const tipHtml = (typeof quizContentHtml === 'function') ? quizContentHtml(tip) : '';
      if (chosen === answer) {
        resultEl.innerHTML = `せいかい！<br><span style="color:var(--green); font-size:12px;">${escapeHtml(answer)}</span>${tipHtml}`;
        if (typeof SFX !== 'undefined' && typeof SFX.levelUp === 'function') SFX.levelUp();
      } else {
        resultEl.innerHTML = `ざんねん……正解は「${escapeHtml(answer)}」<br><span style="color:#aaa; font-size:var(--fs-xs);">${escapeHtml(answer)}</span>${tipHtml}`;
        if (typeof SFX !== 'undefined' && typeof SFX.captureFail === 'function') SFX.captureFail();
      }
    }, { once: true });
  });
  nextBtn.onclick = () => {
    modal.style.display = 'none';
    if (typeof dialogueOpen !== 'undefined') dialogueOpen = false;
    document.body.classList.remove('dialogue-active');
    window.dialogueOpen = false;
  };
}
window.vtOpenBoardNutritionQuiz = vtOpenBoardNutritionQuiz;

interface VillageTarget { x: number; z: number; r: number; label: string; onUse: () => void; }
interface VillageWare { key: string; name: string; desc: string; price: number; once: boolean; locked?: boolean; give: () => void; }

let vtActive = false;
let vtStageNo = 0;
let vtTargets: VillageTarget[] = [];
let vtBusy = false;
let vtZWasDown = false;
let vtSuppressUntil = 0;
let vtLastUpdateAt = 0;
let vtShopOpen = false;
let vtShopKind: 'item' | 'arms' = 'item';
let vtShopTheme: VillageTheme = VILLAGE_THEME_DEFAULT;
// 2026/12/26追加(周CR): 開店した時点の冒険(storyFlagsの実体)。店・購入確認を
// 開いたままセーブ競合控え復元・ファイル読み込みで冒険が置き換わったら、
// 置き換え前の品揃え・価格で置き換え後の冒険の購入/ツケを成立させない
// (loadGameはstoryFlagsの実体を差し替えるため同一性で照合できる。周CPと同系統)。
let vtShopOpenedStoryFlags: object | null = null;
// 2026/12/26追加(周CR): 置き換え後の冒険では未解放の村に残っていたら、
// 場面を作り直すまで店を開き直せないようにする(解放条件そのものは不変)。
let vtShopBlockedAfterSaveRestore = false;
/**
 * 収穫祭かごの取得包絡(2026/12/16 追加・モーション点検ループ15)。
 * 以前は取得瞬間に basket.visible=false で二値消失していた。短時間
 * 持ち上げながら縮めてから消す(取得条件・報酬・セーブは不変)。
 * 素材は vtMat の共有キャッシュのため不透明度は触らない。
 */
const VT_BASKET_EXIT_SEC = 0.35;
let vtBasketExits: Array<{ basket: any; t: number; baseY: number }> = [];
let vtBasketExitLastEnvSec: number | null = null;
/** かご退場の1フレーム分の進み(秒)。環境時計の差分だけを数える。 */
function vtBasketExitStepDt(lastEnvSec: number | null, envSec: number): number {
  if (lastEnvSec === null || !Number.isFinite(envSec)) return 0;
  return Math.max(0, Math.min(0.1, envSec - lastEnvSec));
}
function vtTickBasketExits(): void {
  // 2026/12/16 修正(モーション点検ループ34): 実時間の差分で進めていたため、
  // 取得直後に会話・メニュー・戦闘・縦持ちで止まると、復帰フレームで
  // 上限0.1秒分(退場0.35秒の約3割)が一気に進んでかごが跳んでいた。
  // フィールド環境時計(停止中は進まない)基準にする。退場の長さ・
  // 取得条件・報酬は不変。環境時計が無い抽出環境では実時間に落ちる。
  const envSec = (typeof (window as any).fieldEnvTimeSec === 'function')
    ? (window as any).fieldEnvTimeSec() : performance.now() / 1000;
  const dt = vtBasketExitStepDt(vtBasketExitLastEnvSec, envSec);
  vtBasketExitLastEnvSec = envSec;
  if (vtBasketExits.length === 0) return;
  vtBasketExits = vtBasketExits.filter(exit => {
    exit.t += dt / VT_BASKET_EXIT_SEC;
    const c = Math.max(0, Math.min(1, exit.t));
    const e = c * c * (3 - 2 * c);
    const scale = Math.max(0.001, 1 - e);
    exit.basket.scale.set(scale, scale, scale);
    exit.basket.position.y = exit.baseY + e * 0.6;
    if (c >= 1) {
      exit.basket.visible = false;
      return false;
    }
    return true;
  });
}

/* ---------------------------------------------------------
   小さな部品(箱・床・壁)
--------------------------------------------------------- */
/** 同じ色のマテリアルは使い回す(村を出るときにvtResetMaterials()で空にする) */
const vtMatCache: Record<string, any> = {};
function vtMat(color: number, emissive: number = 0): any {
  const key = `${color}:${emissive}`;
  const hit = vtMatCache[key];
  if (hit) return hit;
  const m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9 });
  // 村の発光面がブルームの閾値を行き来して、カメラ移動時に白くちらつくのを防ぐ。
  if (emissive) { m.emissive.setHex(emissive); m.emissiveIntensity = 0.55; }
  vtMatCache[key] = m;
  return m;
}
function vtResetMaterials(): void { for (const k in vtMatCache) delete vtMatCache[k]; }

/* 同じ形を大量に並べる部品(InstancedMesh)。何個並べても1回の描画で済むので、スマホでも重くならない。
   (2026/10/02 追加: 木・柵の杭・街灯・花・丘・地面のまだらを1個ずつ作っていたら、村1つで描画が約400回増えていた) */
interface VtInst { x: number; y: number; z: number; ry?: number; sx?: number; sy?: number; sz?: number; }
function vtInstanced(geo: any, color: number, items: VtInst[], basic: boolean = false, mat?: any): void {
  if (!items.length) return;
  const mesh = new THREE.InstancedMesh(geo, mat ?? (basic ? new THREE.MeshBasicMaterial({ color }) : vtMat(color)), items.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const pos = new THREE.Vector3(), sc = new THREE.Vector3();
  items.forEach((it, i) => {
    e.set(0, it.ry ?? 0, 0);
    q.setFromEuler(e);
    pos.set(it.x, it.y, it.z);
    sc.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
    m.compose(pos, q, sc);
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false; // 個々の位置ではなく原点で画面外と判定されて、全部消えてしまうのを防ぐ
  vtAdd(mesh);
}

function vtBox(parent: any, w: number, h: number, d: number, x: number, y: number, z: number, color: number, emissive: number = 0): any {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), vtMat(color, emissive));
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
function vtAdd(obj: any): void {
  if (window.scene) window.scene.add(obj);
  stageDecorations.push(obj);
}
function vtCollider(x: number, z: number, w: number, d: number): void {
  mazeWallColliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
}
function vtPlane(w: number, d: number, x: number, z: number, color: number, y: number = 0.03): void {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), vtMat(color));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  m.receiveShadow = true;
  vtAdd(m);
}
function vtWall(x: number, z: number, w: number, d: number, h: number, color: number): void {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), vtMat(color));
  m.position.set(x, h / 2, z);
  if (window.scene) window.scene.add(m);
  mazeWallMeshes.push(m);
  vtCollider(x, z, w, d);
}
/** 木をまとめて立てる。solid=trueなら当たり判定あり。sは大きさの倍率 */
function vtTreeBatch(list: { x: number; z: number; s?: number }[], leaf: number, solid: boolean): void {
  const base = list.map(t => ({ x: t.x, z: t.z, ry: Math.random() * Math.PI * 2, sx: t.s ?? 1, sy: t.s ?? 1, sz: t.s ?? 1 }));
  const at = (h: number): VtInst[] => base.map(t => ({ ...t, y: h * t.sy }));
  vtInstanced(new THREE.CylinderGeometry(0.18, 0.26, 1.2, 7), 0x6a4a2e, at(0.6));
  vtInstanced(new THREE.ConeGeometry(1.0, 1.5, 7), leaf, at(1.5));
  vtInstanced(new THREE.ConeGeometry(0.75, 1.3, 7), leaf, at(2.3));
  if (solid) list.forEach(t => obstacles.push({ x: t.x, z: t.z, r: 0.6 * (t.s ?? 1) }));
}
function vtLanterns(list: { x: number; z: number }[]): void {
  vtInstanced(new THREE.BoxGeometry(0.12, 1.7, 0.12), 0x3a3226, list.map(p => ({ x: p.x, y: 0.85, z: p.z })));
  vtInstanced(new THREE.SphereGeometry(0.2, 10, 10), 0xfff2c0, list.map(p => ({ x: p.x, y: 1.8, z: p.z })), true);
  list.forEach(p => obstacles.push({ x: p.x, z: p.z, r: 0.25 }));
}
function vtFlowerBeds(list: { x: number; z: number }[], accent: number): void {
  vtInstanced(new THREE.BoxGeometry(1.1, 0.2, 0.7), 0x5a3e28, list.map(p => ({ x: p.x, y: 0.1, z: p.z })));
  const bloom = new THREE.SphereGeometry(0.16, 8, 8);
  [[-0.35, 0xff6f91], [0, 0xffd447], [0.35, accent]].forEach(([dx, c]) => vtInstanced(bloom, c!, list.map(p => ({ x: p.x + dx!, y: 0.36, z: p.z }))));
  // 花だんの木の枠は固いので、通り抜けられないようにする(大通りや家の入口はふさがない大きさ)
  list.forEach(p => obstacles.push({ x: p.x, z: p.z, r: 0.55 }));
}
function vtBarrel(x: number, z: number): void {
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.8, 10), vtMat(0x7a5232));
  b.position.set(x, 0.4, z);
  vtAdd(b);
  obstacles.push({ x, z, r: 0.45 });
}

/* ---------------------------------------------------------
   外観: 建物 (2026/12/02 変更: 屋根の形を4種類に増やす)
   cone=今まで通りの四角すい屋根 / gable=三角屋根(三角柱) / dome=丸屋根(半球) / flat=平屋根(へりつき)
   建物の種類とステージのテーマごとに、配置の表(VILLAGE_LAYOUTS)で屋根を選ぶ。
--------------------------------------------------------- */
function vtBuilding(x: number, z: number, w: number, d: number, h: number, th: VillageTheme, sign: string, shop: boolean, roof: VillageRoof = 'cone'): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  vtBox(g, w + 0.2, 0.35, d + 0.2, 0, 0.175, 0, 0x7a7068);
  vtBox(g, w, h, d, 0, h / 2, 0, th.wall);
  const big = Math.max(w, d);
  if (roof === 'gable') {
    // 三角屋根: 三角形を建物の幅いっぱいに押し出した三角柱。棟は幅方向に走る
    const tri = new THREE.Shape();
    tri.moveTo(-d / 2 - 0.3, 0); tri.lineTo(d / 2 + 0.3, 0); tri.lineTo(0, 1.5); tri.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(tri, { depth: w + 0.3, bevelEnabled: false });
    gableGeo.translate(0, 0, -(w + 0.3) / 2);
    const gable = new THREE.Mesh(gableGeo, vtMat(th.roof));
    gable.position.y = h;
    g.add(gable);
  } else if (roof === 'dome') {
    // 丸屋根: 半球を建物の footprint に合わせてつぶす
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), vtMat(th.roof));
    dome.scale.set(w / 2 + 0.3, 1.5, d / 2 + 0.3);
    dome.position.y = h;
    g.add(dome);
  } else if (roof === 'flat') {
    // 平屋根: 薄い天板+へり(パラペット)。古びた村の、くずれた屋根の感じ
    vtBox(g, w + 0.3, 0.25, d + 0.3, 0, h + 0.12, 0, th.roof);
    vtBox(g, w + 0.3, 0.4, 0.12, 0, h + 0.4, d / 2 + 0.1, th.roof);
    vtBox(g, w + 0.3, 0.4, 0.12, 0, h + 0.4, -d / 2 - 0.1, th.roof);
    vtBox(g, 0.12, 0.4, d + 0.3, w / 2 + 0.1, h + 0.4, 0, th.roof);
    vtBox(g, 0.12, 0.4, d + 0.3, -w / 2 - 0.1, h + 0.4, 0, th.roof);
  } else {
    const roofGeo = new THREE.ConeGeometry(big * 0.78, 1.6, 4);
    roofGeo.rotateY(Math.PI / 4);
    const cone = new THREE.Mesh(roofGeo, vtMat(th.roof));
    cone.scale.set(w / big, 1, d / big);
    cone.position.y = h + 0.8;
    g.add(cone);
  }
  // 煙突。平屋根は天板が低いので、少し低めにつける
  vtBox(g, 0.5, 1.2, 0.5, w * 0.3, roof === 'flat' ? h + 0.7 : h + 0.9, -d * 0.2, 0x6a5a50);
  vtBox(g, 0.95, 1.55, 0.12, 0, 0.8, d / 2 + 0.03, 0x4a2e1c);
  // 入口の敷きマットは、小道(0.045)の上にかかる位置にあるため、同じ高さだと面が競合してチカチカする。少し浮かせて避ける
  vtBox(g, 1.5, 0.04, 0.9, 0, 0.055, d / 2 + 0.55, th.accent, th.accent);
  [-1, 1].forEach(s => vtBox(g, 0.7, 0.6, 0.06, s * w * 0.3, h * 0.62, d / 2 + 0.03, 0xffe9a0, 0xffd070));
  if (shop) {
    const aw = vtBox(g, w * 0.72, 0.12, 1.0, 0, 2.05, d / 2 + 0.5, th.accent);
    aw.rotation.x = 0.25;
  }
  const board = (typeof buildSignboard === 'function') ? buildSignboard(sign, '#fff1ea') : null;
  if (board) {
    board.position.set(0, h - 0.6, d / 2 + 0.1);
    board.scale.set(1.8, 1.8, 1.8);
    g.add(board);
  }
  vtAdd(g);
  vtCollider(x, z, w, d);
}

/* ---------------------------------------------------------
   背景(空・地面・柵・遠景) (2026/10/01 追加)
   ダンジョンの暗い壁と濃い霧のままだと、広くしても「閉じた部屋」に見える。
   そこで村では、空の色・うすい霧・草の地面・木の柵・遠くの丘と木立ちに切り替える。
   明るさは島・フィールドと同じ水準(hemi 0.7 / sun 0.55)に抑えて、白飛び(まぶしさ)を避ける。
   空・霧・光は村を出るときに元へ戻す(次のステージの雰囲気を汚さないため)。
--------------------------------------------------------- */
interface VillageLook { sky: number; ground: number; near: number; far: number; hemi: number; sun: number; }
const VILLAGE_LOOK: Record<number, VillageLook> = {
  1:  { sky: 0xe8a8c6, ground: 0x8acb8a, near: 30, far: 80, hemi: 0.7,  sun: 0.55 }, // ケーキ: ピンクの空・ミント色の草
  2:  { sky: 0xa8d8a0, ground: 0x7fb870, near: 30, far: 80, hemi: 0.7,  sun: 0.55 },
  3:  { sky: 0x8fd8e0, ground: 0xd8c88a, near: 30, far: 80, hemi: 0.72, sun: 0.55 },
  5:  { sky: 0x9fd4e8, ground: 0x6db38f, near: 28, far: 78, hemi: 0.7,  sun: 0.5  }, // 精霊: 青緑のやわらかい空。地面は草として読める深さの青緑(淡すぎると雪や氷に見えるため 2026/12/10 実機指摘で調整)
  6:  { sky: 0x7cc0ec, ground: 0xc8b88c, near: 30, far: 80, hemi: 0.72, sun: 0.55 }, // 漁村: 海の青い空・砂の地面
  7:  { sky: 0xe8a070, ground: 0x9a7a58, near: 26, far: 74, hemi: 0.68, sun: 0.55 },
  8:  { sky: 0xf0c890, ground: 0xb8a060, near: 28, far: 78, hemi: 0.7,  sun: 0.55 },
  12: { sky: 0x3a3558, ground: 0x3a5038, near: 16, far: 58, hemi: 0.7,  sun: 0.42 }, // ふるびた村: 夕やみ(暗すぎて建物や道が見えないことが無いよう、光は他の村に近づけてある)
  13: { sky: 0xe8a0b0, ground: 0xc09a94, near: 24, far: 72, hemi: 0.7,  sun: 0.5  }, // 記憶の村: 夕やけ色
};
const VILLAGE_LOOK_DEFAULT: VillageLook = { sky: 0x8fd0e8, ground: 0x7fbf6a, near: 30, far: 80, hemi: 0.7, sun: 0.55 };
/** 家の中: 外が見えても明るい空にならないよう、暗い茶色の背景に切り替える */
const VILLAGE_INDOOR_LOOK = { sky: 0x1a1410, near: 16, far: 40, hemi: 0.85, sun: 0.45 }; // 点光源は使わず、環境光で明るさを出す(点光源は画面全体の描画を重くするため)

let vtLook: VillageLook | null = null;
let vtSavedAtmo: { bg: number; fog: number; near: number; far: number; hemi: number; sun: number } | null = null;

function vtApplyAtmo(a: { sky: number; near: number; far: number; hemi: number; sun: number }): void {
  const scene = window.scene;
  if (scene && scene.background && typeof scene.background.setHex === 'function') scene.background.setHex(a.sky);
  if (scene && scene.fog) { scene.fog.color.setHex(a.sky); scene.fog.near = a.near; scene.fog.far = a.far; }
  if (window.hemi) window.hemi.intensity = a.hemi;
  if (window.sun) window.sun.intensity = a.sun;
}
/** 村に入る直前の空・霧・光を控えておく(setupStageVillageがそのステージの雰囲気を設定した直後の値) */
function vtSaveAtmo(): void {
  const scene = window.scene;
  if (vtSavedAtmo || !scene || !scene.fog || !scene.background) return;
  vtSavedAtmo = {
    bg: scene.background.getHex(), fog: scene.fog.color.getHex(), near: scene.fog.near, far: scene.fog.far,
    hemi: window.hemi ? window.hemi.intensity : 0.7, sun: window.sun ? window.sun.intensity : 0.55,
  };
}
function vtRestoreAtmo(): void {
  const saved = vtSavedAtmo;
  vtSavedAtmo = null;
  vtLook = null;
  (window as any).vtIndoor = false;
  const scene = window.scene;
  if (!saved || !scene) return;
  if (scene.background && typeof scene.background.setHex === 'function') scene.background.setHex(saved.bg);
  if (scene.fog) { scene.fog.color.setHex(saved.fog); scene.fog.near = saved.near; scene.fog.far = saved.far; }
  if (window.hemi) window.hemi.intensity = saved.hemi;
  if (window.sun) window.sun.intensity = saved.sun;
}
function vtSetIndoor(indoor: boolean): void {
  if (!vtLook) return;
  // 2026/12/03 追加(第3周QA・R3-1): 家の中かどうかを記録する。applyFieldAtmosphere()
  // (weather-time.ts、毎秒)が時間帯・天気の雰囲気をシーンへ適用する際、家の中の暗い
  // 背景を上書きしてしまわないよう、こちらを見て適用を止める。外へ出る・村を出るときは
  // false に戻る(vtGo の出入り・vtRestoreAtmo・buildVillageTown)。
  (window as any).vtIndoor = indoor;
  vtApplyAtmo(indoor ? VILLAGE_INDOOR_LOOK : vtLook);
}

function vtShade(hex: number, k: number): number {
  const ch = (v: number): number => Math.max(0, Math.min(255, Math.round(v * k)));
  return (ch((hex >> 16) & 255) << 16) | (ch((hex >> 8) & 255) << 8) | ch(hex & 255);
}

/** 外周(柵・木立ち・丘)を、村の外側へ並べる位置を返す。distは村の端からの距離。
 *  roundのときは円の半径で、square/Lのときは四角の辺への投影で決める */
function vtOuterPos(i: number, n: number, half: number, dist: number, shape: VillageShape = 'square'): { x: number; z: number } {
  const a = (i / n) * Math.PI * 2 + Math.random() * 0.2;
  const cx = Math.cos(a), cz = Math.sin(a);
  if (shape === 'round') return { x: cx * (half + dist), z: cz * (half + dist) };
  const k = (half + dist) / Math.max(Math.abs(cx), Math.abs(cz));
  return { x: cx * k, z: cz * k };
}

/** 丸い村の柵。円に沿って杭と横板を並べる。北のゲートの前だけ切る(四角い村と同じ) */
function vtRoundFence(half: number, wood: number): void {
  const fence = new THREE.Group();
  const N = 36;
  const posts: VtInst[] = [];
  const r = half - 0.2;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const a2 = ((i + 1) / N) * Math.PI * 2;
    const x2 = Math.cos(a2) * r, z2 = Math.sin(a2) * r;
    const gapHere = Math.abs(x) < 2.2 && z < -(half - 3);
    const gapNext = Math.abs(x2) < 2.2 && z2 < -(half - 3);
    if (!gapHere) posts.push({ x, y: 0.5, z });
    if (gapHere || gapNext) continue; // ゲートの前は横板も切る
    const midX = (x + x2) / 2, midZ = (z + z2) / 2;
    const len = Math.hypot(x2 - x, z2 - z);
    const ang = Math.atan2(z2 - z, x2 - x);
    [0.45, 0.85].forEach(y => {
      const rail = vtBox(fence, len, 0.1, 0.08, midX, y, midZ, wood);
      rail.rotation.y = -ang;
    });
  }
  vtAdd(fence);
  vtInstanced(new THREE.BoxGeometry(0.16, 1.0, 0.16), 0x6a4a2e, posts);
}

/** 地面の見た目(まだら・道・広場)を1枚のテクスチャに描く。
 *  2026/12/10 変更(実機指摘): 円の面を並べるまだらは、境目が多角形の
 *  平らな面として読めて不自然だった。境目のない柔らかい濃淡と、
 *  縁をぼかした道・広場をキャンバスに描き、1枚の面に貼る形へ変える。
 *  下地(0.02)の上に重ねるため polygonOffset で競合を防ぐ。 */
function vtHexCss(hex: number, alpha: number): string {
  return `rgba(${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255},${alpha})`;
}
function vtGroundTexture(ground: number, half: number, shape: VillageShape): any {
  const S = 1024, E = 46, sc = S / E;
  const canvas = document.createElement('canvas');
  canvas.width = S; canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const px = (x: number) => (x + E / 2) * sc;
  const pz = (z: number) => (z + E / 2) * sc;
  ctx.fillStyle = vtHexCss(ground, 1);
  ctx.fillRect(0, 0, S, S);
  // 柔らかいまだら: 中心から薄れる円形グラデーションを重ねる(境目が出ない)
  for (let i = 0; typeof ctx.createRadialGradient === 'function' && i < 120; i++) {
    const x = (Math.random() * 2 - 1) * (half + 3);
    const z = (Math.random() * 2 - 1) * (half + 3);
    const r = (0.9 + Math.random() * 2.6) * sc;
    const lite = i % 2 === 0;
    const col = vtShade(ground, lite ? 1.05 + Math.random() * 0.05 : 0.9 + Math.random() * 0.05);
    const g = ctx.createRadialGradient(px(x), pz(z), 0, px(x), pz(z), r);
    g.addColorStop(0, vtHexCss(col, 0.17));
    g.addColorStop(1, vtHexCss(col, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px(x), pz(z), r, 0, Math.PI * 2);
    ctx.fill();
  }
  // 細かい粒で草地の質感を足す
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(Math.random() * S, Math.random() * S, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  // 道: 縁を何層にも分けて薄く広げ、硬い境目を作らない
  const road = 0xb59a78;
  const softRect = (x0: number, z0: number, x1: number, z1: number) => {
    for (let k = 6; k >= 0; k--) {
      const e = k * 0.1;
      ctx.fillStyle = vtHexCss(road, k === 0 ? 1 : 0.15);
      ctx.fillRect(px(x0 - e), pz(z0 - e), (x1 - x0 + e * 2) * sc, (z1 - z0 + e * 2) * sc);
    }
    // 道の粒(踏み固めた土の質感)
    ctx.save();
    ctx.beginPath();
    ctx.rect(px(x0), pz(z0), (x1 - x0) * sc, (z1 - z0) * sc);
    ctx.clip();
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
      ctx.fillRect(px(x0 + Math.random() * (x1 - x0)), pz(z0 + Math.random() * (z1 - z0)), 1.5, 1.5);
    }
    ctx.restore();
  };
  softRect(-1.4, -(half - 1), 1.4, half - 1);            // 大通り(南北)
  softRect(-(half - 2), -2.1, half - 2, 0.1);            // 小道(東西・店の前)
  softRect(-(half - 2), 8.2, half - 2, 10.2);            // 小道(東西・民家の前)
  // 広場: 円の縁をグラデーションで薄れさせ、輪は柔らかく描く
  const plazaR = shape === 'round' ? 5.2 : 4.6;
  if (typeof ctx.createRadialGradient === 'function') {
    const pg = ctx.createRadialGradient(px(0), pz(0), 0, px(0), pz(0), (plazaR + 1.0) * sc);
    pg.addColorStop(0, vtHexCss(0xcdb894, 1));
    pg.addColorStop(plazaR / (plazaR + 1.0), vtHexCss(0xcdb894, 1));
    pg.addColorStop(1, vtHexCss(0xcdb894, 0));
    ctx.fillStyle = pg;
  } else {
    ctx.fillStyle = vtHexCss(0xcdb894, 1);
  }
  ctx.beginPath();
  ctx.arc(px(0), pz(0), (plazaR + 1.0) * sc, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(px(0), pz(0), plazaR * sc, 0, Math.PI * 2);
  ctx.clip();
  for (let i = 0; i < 320; i++) {
    const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * plazaR;
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(px(Math.cos(a) * rr), pz(Math.sin(a) * rr), 1.5, 1.5);
  }
  ctx.restore();
  ctx.strokeStyle = vtHexCss(0x8d7a60, 0.45);
  ctx.lineWidth = 0.3 * sc;
  ctx.shadowColor = vtHexCss(0x8d7a60, 0.45);
  ctx.shadowBlur = 0.35 * sc;
  ctx.beginPath();
  ctx.arc(px(0), pz(0), (plazaR + 0.15) * sc, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  // テクスチャの縁を薄れさせ、下地の色へなじませる(継ぎ目を出さない)
  ctx.globalCompositeOperation = 'destination-out';
  const feather = 2 * sc;
  const edges: Array<[number, number, number, number]> = [
    [0, 0, feather, 0], [S, 0, S - feather, 0], [0, 0, 0, feather], [0, S, 0, S - feather],
  ];
  edges.forEach(([x0, y0, x1, y1]) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) || S, Math.abs(y1 - y0) || S);
  });
  ctx.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
function vtBuildGroundOverlay(ground: number, half: number, shape: VillageShape): void {
  const tex = vtGroundTexture(ground, half, shape);
  if (!tex) return;
  const m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.95 });
  m.polygonOffset = true;
  m.polygonOffsetFactor = -1;
  m.polygonOffsetUnits = -1;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(46, 46), m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, 0.03, 0);
  mesh.receiveShadow = true;
  vtAdd(mesh);
}

function vtBuildBackdrop(look: VillageLook, th: VillageTheme, half: number, shape: VillageShape = 'square'): void {
  // 地面: 迷路の石の床を隠して、草(や砂)の地面に差し替える。色のまだらで平らな面の単調さを消す
  if (typeof mazeFloorMesh !== 'undefined' && mazeFloorMesh) mazeFloorMesh.visible = false;
  // 迷路床(0.01)や元の地形と同じ高さに置くと、村の端や道の下で
  // Zファイティングが起きるため、村の下地は少しだけ上げる。
  vtPlane(120, 120, 0, 0, look.ground, 0.02);
  // まだら・道・広場は vtBuildGround のテクスチャ面で描く(境目のない柔らかい濃淡)

  // 外周の壁は見えなくして(当たり判定はそのまま)、木の柵に置き換える。
  // 村の境界にある壁だけを隠す(家の中の壁は村の外れ(x=70〜)にあり、ここではまだ作られていないので、範囲で区別する)
  mazeWallMeshes.forEach(m => {
    if (Math.abs(m.position.x) <= half + 1 && Math.abs(m.position.z) <= half + 1) m.visible = false;
  });
  const wood = th.rarity >= 5 ? 0x5a4a3a : 0x8a6a46;
  if (shape === 'round') {
    vtRoundFence(half, wood);
  } else {
  const fence = new THREE.Group();
  const posts: VtInst[] = [];
  for (let side = 0; side < 4; side++) {
    const alongX = side < 2;                          // 0=北 1=南 2=西 3=東
    const line = (side % 2 === 0 ? -1 : 1) * (half - 0.2);
    for (let t = -half + 1; t <= half - 1 + 0.01; t += 2) {
      if (side === 0 && Math.abs(t) < 2.2) continue;  // 北の中央はゲートの前なので柵を切る
      posts.push({ x: alongX ? t : line, y: 0.5, z: alongX ? line : t });
    }
    const ranges: number[][] = side === 0 ? [[-half, -2.2], [2.2, half]] : [[-half, half]];
    ranges.forEach(([a, b]) => {
      const len = b! - a!, mid = (a! + b!) / 2;
      [0.45, 0.85].forEach(y => {
        if (alongX) vtBox(fence, len, 0.1, 0.08, mid, y, line, wood);
        else vtBox(fence, 0.08, 0.1, len, line, y, mid, wood);
      });
    });
  }
  vtAdd(fence);
  vtInstanced(new THREE.BoxGeometry(0.16, 1.0, 0.16), 0x6a4a2e, posts);
  }

  // 遠景: 柵の外の木立ちと、その向こうのなだらかな丘(カメラに映るのはプレイヤーが端に寄ったときだけ)
  const woods: { x: number; z: number; s: number }[] = [];
  for (let i = 0; i < 30; i++) {
    const p = vtOuterPos(i, 30, half, 2 + Math.random() * 7, shape);
    woods.push({ x: p.x, z: p.z, s: 0.8 + Math.random() * 0.7 });
  }
  vtTreeBatch(woods, th.leaf, false);
  const hills: VtInst[] = [];
  for (let i = 0; i < 12; i++) {
    const p = vtOuterPos(i, 12, half, 13 + Math.random() * 6, shape);
    const rad = 6 + Math.random() * 4;
    hills.push({ x: p.x, y: -rad * 0.1, z: p.z, sx: rad * 1.3, sy: rad * 0.45, sz: rad });
  }
  vtInstanced(new THREE.SphereGeometry(1, 16, 10), vtShade(look.ground, 0.78), hills);
}

/* ---------------------------------------------------------
   外観: 地面・飾り・隠し宝箱
   shape: roundのときは広場を大きくする。Lのときは東側に港の水たまりと荷箱を置く(漁村の船着き場)。
   rects: 建物の四角(当たり判定つき)。木が建物と重ならないよう、近い木は立てない。
--------------------------------------------------------- */
function vtRectDist(x: number, z: number, r: { x: number; z: number; w: number; d: number }): number {
  const dx = Math.max(Math.abs(x - r.x) - r.w / 2, 0);
  const dz = Math.max(Math.abs(z - r.z) - r.d / 2, 0);
  return Math.hypot(dx, dz);
}
function vtBuildGround(th: VillageTheme, half: number, shape: VillageShape = 'square', rects: { x: number; z: number; w: number; d: number }[] = []): void {
  // まだら・道・広場は1枚のテクスチャ面で描く(縁をぼかして草地へなじませる)
  vtBuildGroundOverlay(vtLook ? vtLook.ground : VILLAGE_LOOK_DEFAULT.ground, half, shape);

  const lamps: { x: number; z: number }[] = [], beds: { x: number; z: number }[] = [];
  [11, 7.2, -5.6, -9.6].forEach(z => { lamps.push({ x: -1.9, z }, { x: 1.9, z }); });
  [10.4, 3.8, -6.4, -10.0].forEach(z => { beds.push({ x: -2.5, z }, { x: 2.5, z }); });
  vtLanterns(lamps);
  vtFlowerBeds(beds, th.accent);
  // 木は建物と重ならない位置だけに立てる(配置を変えた村で、木が建物の中に生えないようにする)
  // 2026/12/12 修正: 柵際の木(±12,∓12等)と柵の間の通行幅が0.25しかなく、柵角の
  // くぼみに入ると出られないポケットになっていた(実プレイ検証で確定)。
  // 木は柵から通行幅0.9以上を確保できる位置まで内側へ寄せる
  // (木の当たり半径0.6+プレイヤー0.5+壁判定0.4+余裕0.9 → |座標| <= half-2.65)。
  const treeLim = half - 2.65;
  const treeSpots = [[-12, -12], [12, -12], [-12, 11.6], [12, 11.6], [12.2, 1.2], [-12.2, 1.2], [-12.6, -8.6], [-8.6, -10.2], [12, -8.4]]
    .map(([x, z]) => ({
      x: Math.max(-treeLim, Math.min(treeLim, x!)),
      z: Math.max(-treeLim, Math.min(treeLim, z!)),
    }))
    .filter(p => rects.every(r => vtRectDist(p.x, p.z, r) >= 1.0))
    // 建物との間にも細い隙間(通行幅0以上0.9未満)を作らないよう、建物から離す。
    // 離しきれない木は立てない(隙間先のくぼみポケット防止)。
    .map(p => {
      for (const r of rects) {
        const passage = vtRectDist(p.x, p.z, r) - (0.6 + 0.5) - 0.4;
        if (passage >= 0 && passage < 0.9) {
          const cx = Math.max(r.x - r.w / 2, Math.min(p.x, r.x + r.w / 2));
          const cz = Math.max(r.z - r.d / 2, Math.min(p.z, r.z + r.d / 2));
          let dx = p.x - cx, dz = p.z - cz;
          const len = Math.hypot(dx, dz) || 1;
          dx /= len; dz /= len;
          const push = 0.95 - passage;
          p = {
            x: Math.max(-treeLim, Math.min(treeLim, p.x + dx * push)),
            z: Math.max(-treeLim, Math.min(treeLim, p.z + dz * push)),
          };
        }
      }
      return p;
    })
    .filter(p => rects.every(r => {
      const passage = vtRectDist(p.x, p.z, r) - (0.6 + 0.5) - 0.4;
      return passage < 0 || passage >= 0.9;
    }));
  vtTreeBatch(treeSpots, th.leaf, true);

  // L字の村(漁村)の船着き場: 東側に水たまりと荷箱を置く。水たまりは歩けない(当たり判定つき)
  if (shape === 'L') {
    // 水たまりの2枚の面と、下を通る小道(0.045)は、高さが近いと面が競合してチカチカするため、間隔を広げて重ねる
    // 2026/12/12 修正: 水たまり(11,-3)と北の建物の間の通行幅が0.01しかなく
    // 細い隙間になっていたため、水たまりを南へ1.0移して通行幅を確保した
    vtPlane(4, 4.5, 11.0, -2.0, 0x4a90c8, 0.065);
    vtPlane(3.2, 3.7, 11.0, -2.0, 0x6ab0e0, 0.08);
    obstacles.push({ x: 11.0, z: -2.0, r: 2.4 });
    vtBarrel(8.3, -0.5);
    vtBarrel(10.2, -4.8); // ぶきやの入口の前(ドアマットの上)には置かない
  }
}

/* ---------------------------------------------------------
   家の中(村の外れに作った小部屋)
--------------------------------------------------------- */
function vtKeeper(x: number, z: number): void {
  // 2026/11/04 変更: 店主は老人ではなく「てんしゅ」の見た目(村ごとに男女・色が変わる)
  const keeperName = `てんしゅ${vtStageNo}`;
  const m = (typeof window.buildVillagerNPC === 'function') ? window.buildVillagerNPC({ name: keeperName }) : new THREE.Group();
  m.position.set(x, 0, z);
  vtAdd(m);
  if (typeof (window as any).registerAssetPendingModel === 'function') {
    (window as any).registerAssetPendingModel(m, () => {
      const fresh = (window as any).buildVillagerNPC({ name: keeperName });
      if (fresh) { fresh.position.set(0, 0, 0); fresh.rotation.set(0, 0, 0); }
      return fresh;
    });
  }
  // 店主だけ完全静止にならないよう、村人の待機更新へ登録する(会話は店側が担当)
  const pending: any[] = (window as any).vtPendingKeepers || [];
  pending.push({ mesh: m, dialogueLines: null, cooldownUntil: 0, idleOnly: true });
  (window as any).vtPendingKeepers = pending;
}

function vtInterior(kind: string, idx: number, th: VillageTheme, outX: number, outZ: number): { inX: number; inZ: number } {
  const cx = 70 + idx * 24, cz = 0, W = 10, D = 8;
  // 床の色はテーマの壁色から作る(どの村の家の中も、同じ茶色の床にならないようにする)
  vtPlane(W, D, cx, cz, vtShade(th.wall, 0.55), 0.045);
  // じゅうたんは床(0.045)と高さが近いと面が競合してチカチカするため、間隔を広げる
  vtPlane(4.4, 2.8, cx, cz + 0.8, th.roof, 0.075);
  vtWall(cx, cz - D / 2 - 0.2, W + 0.8, 0.4, 2.8, th.wall);
  vtWall(cx - W / 2 - 0.2, cz, 0.4, D + 0.8, 2.8, th.wall);
  vtWall(cx + W / 2 + 0.2, cz, 0.4, D + 0.8, 2.8, th.wall);
  vtWall(cx, cz + D / 2 + 0.2, W + 0.8, 0.4, 0.7, 0x6a4a30); // 手前の壁は低くして、カメラから部屋の中が見えるようにする

  const exitG = new THREE.Group();
  vtBox(exitG, 2.0, 0.04, 1.2, cx, 0.05, cz + 3.2, th.accent, th.accent);
  vtAdd(exitG);
  vtTargets.push({ x: cx, z: cz + 3.2, r: 1.5, label: 'そとへ でる', onUse: () => vtGo(outX, outZ, 0) });

  const furn = (w: number, h: number, d: number, x: number, z: number, color: number): void => {
    const g = new THREE.Group();
    vtBox(g, w, h, d, x, h / 2, z, color);
    vtAdd(g);
    vtCollider(x, z, w, d);
  };

  if (kind === 'item' || kind === 'arms') {
    furn(5.0, 1.0, 0.9, cx, cz - 1.0, 0x6a4a30);            // カウンター
    vtKeeper(cx, cz - 2.1);
    const shelf = new THREE.Group();
    if (kind === 'item') {
      [-3.4, 3.4].forEach(sx => {
        furn(2.2, 2.0, 0.7, cx + sx, cz - 3.4, 0x5a3e28);
        [0xe85a5a, 0x5a8ae8, 0x5ac86a, 0xf0d040].forEach((c, i) => {
          const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.34, 8), vtMat(c, c));
          // 以前は棚の前面と同じ位置に置かれていて、瓶が棚に半分めり込んでいた。棚の上に並べる
          bottle.position.set(cx + sx - 0.75 + i * 0.5, 2.17, cz - 3.4);
          shelf.add(bottle);
        });
      });
    } else {
      const metal = th.rarity >= 5 ? 0xb98cff : th.rarity >= 4 ? 0xe0b840 : 0xaab4bd;
      [-3.2, 0, 3.2].forEach(sx => {                         // よろいスタンド
        furn(0.9, 0.2, 0.9, cx + sx, cz - 3.0, 0x5a3e28);
        // よろいは台座の上に置く(以前は台座から浮いていた)。頭はよろいの上にのせる
        vtBox(shelf, 0.7, 0.9, 0.4, cx + sx, 0.65, cz - 3.0, metal);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), vtMat(metal));
        head.position.set(cx + sx, 1.38, cz - 3.0);
        shelf.add(head);
      });
    }
    vtAdd(shelf);
    vtBarrel(cx - 4.2, cz + 2.6);
    vtBarrel(cx + 4.2, cz + 2.6);
    const shopKind: 'item' | 'arms' = kind === 'arms' ? 'arms' : 'item';
    vtTargets.push({
      x: cx, z: cz - 1.0, r: 2.3,
      label: shopKind === 'item' ? 'どうぐを みる' : 'そうびを みる',
      onUse: () => vtOpenShop(shopKind, th),
    });
  } else {
    furn(2.2, 0.6, 1.6, cx - 3.6, cz - 2.8, 0xd9d0c0);     // ベッド
    furn(2.0, 0.8, 1.2, cx + 0.2, cz + 0.2, 0x7a5232);     // テーブル
    furn(2.2, 2.0, 0.7, cx + 3.4, cz - 3.4, 0x5a3e28);     // 本だな
    const plant = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.1, 7), vtMat(th.leaf));
    plant.position.set(cx - 4.2, 0.55, cz + 2.4);
    vtAdd(plant);
    vtCollider(cx - 4.2, cz + 2.4, 0.7, 0.7); // 観葉植物は通り抜けられないようにする
    if (kind === 'houseA') {
      spawnChest(cx + 3.7, cz - 1.4, false, `village-${vtStageNo}-house-a`);
      const st = vtStory(vtStageNo);
      const stageNoAtBuild = vtStageNo;
      // 2026/12/26修正(周DG): セリフは組み立て時のクリア状態で固定せず、
      // 話しかけた時点で判定する。セーブ置き換え後も村の場面は残るため、
      // 固定すると置き換え前の冒険のクリア後セリフ(お礼の宝箱・とっておき
      // 案内)が未クリアの冒険へ漏れていた(逆も同じ)。
      spawnVillagerNPC(cx - 1.2, cz - 2.4, () => vtTalk(st.grannyName, [...(vtIsCleared(stageNoAtBuild) ? st.grannyClear : st.granny), vtVillagerTip(stageNoAtBuild, 'granny')]), st.grannyName);
      // 暖炉(おばあさんの家)。火は光る(発光つき)
      furn(1.4, 1.3, 0.6, cx - 4.3, cz - 1.0, 0x5a3e28);
      vtCollider(cx - 4.3, cz - 0.85, 1.4, 0.95); // 火が暖炉の前面より前に出ている分、当たっても炎に重ならないよう判定を前に広げる
      const fire = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.2), vtMat(0xff8a3c, 0xff8a3c));
      fire.position.set(cx - 4.3, 0.4, cz - 0.65);
      vtAdd(fire);
    } else if (kind === 'houseC') {
      // 3軒目の民家(みんなの家)。ふつうの宝箱と村の人がいる。金の宝箱ではない
      spawnChest(cx + 3.7, cz - 1.4, false, `village-${vtStageNo}-house-c`);
      spawnVillagerNPC(cx - 1.2, cz - 2.4, vtTalk('村の人', [
        'ここは みんなの 休憩所だよ。ゆっくりしてってね。',
        '村の ちがうところも 見てまわってみて。',
      ]));
      furn(1.8, 1.0, 0.9, cx + 3.2, cz + 2.2, 0x7a5232);   // 荷箱
      furn(0.7, 1.4, 0.9, cx + 4.4, cz + 0.2, 0x5a3e28);   // 壺置きの棚
      [0xff6f91, 0x6fd0ff, 0xffd447].forEach((c, i) => {
        const jar = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), vtMat(c, c));
        jar.position.set(cx + 4.4, 1.62, cz - 0.1 + i * 0.3);
        vtAdd(jar);
      });
    } else {
      // 2026/12/06 変更(宝箱見直し Phase 2): 民家Bの宝箱は金→ふつうに格下げ。
      // どの村にも無条件で金が眠っている状態をやめ、村で金が出るのはクリア後の
      // お礼の宝箱だけにした。IDは不変なので、開封済みのセーブに影響はない。
      // 2026/12/13 変更: 宝箱に当たり判定が付いたため、西の壁との間に
      // 入り込んで出られない隙間ができない位置へ東へ寄せた(IDは不変)
      spawnChest(cx - 3.0, cz - 0.8, false, `village-${vtStageNo}-house-b`);
      furn(1.8, 1.6, 0.7, cx - 0.5, cz - 3.4, 0x5a3e28);     // たんす
      // おもちゃ箱(こどもの家)。色とりどりの玉が入っている
      furn(1.0, 0.5, 0.7, cx + 3.0, cz + 2.0, 0x8a6a3a);
      [0xff6f91, 0xffd447, 0x6fd0ff].forEach((c, i) => {
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), vtMat(c, c));
        ball.position.set(cx + 2.8 + i * 0.25, 0.62, cz + 2.0);
        vtAdd(ball);
      });
    }
  }

  // 家の中の飾り(2026/12/02 追加: 内装の種類を増やす)。壁の絵と、建物の種類ごとの飾り。
  // 壁の絵はぶきやには付けない(同じ場所に武器かけがあるため)
  if (kind !== 'arms') {
    const decor = new THREE.Group();
    vtBox(decor, 1.1, 0.9, 0.08, cx, 1.7, cz - 3.75, 0x5a3e28);       // 額縁
    vtBox(decor, 0.9, 0.7, 0.1, cx, 1.7, cz - 3.72, th.accent, th.accent); // 絵(テーマのアクセント色)
    vtAdd(decor);
  }
  if (kind === 'item') {
    // くすり屋: カウンターに布をかけ、横の壁にくすりの棚を足す(瓶は棚の上に置く)
    vtPlane(5.0, 0.95, cx, cz - 1.0, th.accent, 1.06);
    furn(0.7, 2.0, 2.2, cx + 4.2, cz - 1.0, 0x5a3e28);
    [0xe85a5a, 0x5a8ae8, 0x5ac86a].forEach((c, i) => {
      const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.34, 8), vtMat(c, c));
      bottle.position.set(cx + 4.2, 2.17, cz - 1.6 + i * 0.6);
      vtAdd(bottle);
    });
  } else if (kind === 'arms') {
    // ぶきや: 背後の壁に武器かけ(交差した剣)と丸い盾を飾る
    const metal = th.rarity >= 5 ? 0xb98cff : th.rarity >= 4 ? 0xe0b840 : 0xaab4bd;
    const rack = new THREE.Group();
    [-0.5, 0.5].forEach(a => {
      // 刃の中心が壁の内面と同じ位置にあり、奥半分が壁にめり込んでいたため、少し手前に出す
      const blade = vtBox(rack, 0.12, 1.6, 0.06, cx, 1.6, cz - 3.81, metal);
      blade.rotation.z = a;
    });
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 12), vtMat(metal));
    shield.rotation.x = Math.PI / 2;
    shield.position.set(cx, 1.6, cz - 3.8);
    rack.add(shield);
    vtAdd(rack);
  }
  return { inX: cx, inZ: cz + 1.6 };
}
/* ---------------------------------------------------------
   出入りの演出(暗転→移動→明転)
--------------------------------------------------------- */
function vtOverlayEl(): HTMLElement {
  let el = document.getElementById('village-fade');
  if (!el) {
    el = document.createElement('div');
    el.id = 'village-fade';
    el.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .22s;z-index:250;';
    document.body.appendChild(el);
  }
  return el;
}
/** その場所に立てるか(壁・丸型障害物に当たっていないか)。村の外周の壁も
 * mazeWallColliders に入っているので、柵の外や壁の中を避けられる。 */
function vtSpotFree(x: number, z: number): boolean {
  if (typeof collidesWithWalls === 'function' && collidesWithWalls(x, z, 0.4)) return false;
  if (typeof checkCollision === 'function' && checkCollision(x, z, 0.5)) return false;
  return true;
}

/**
 * 家の出入りで主人公と仲間を置く場所を決める (2026/12/09 修正)。
 * 以前は退出先をそのまま使い、仲間を南へ並べていたため、丸い村では退出先が
 * 外周の壁ブロックの中に入り、家を出た直後に一歩も動けなくなった(実機報告)。
 * 主人公は、壁に当たる場合は村の中心へ少しずつ寄せて立てる場所を探す。
 * 仲間は主人公の後ろ(向いている向きの反対。家を出たときは家の側、入ったときは
 * 出口の側)に並べ、立てる場所だけを使う。
 */
function vtSafeSpots(x: number, z: number, rotY: number, count: number): { x: number; z: number }[] {
  const spots: { x: number; z: number }[] = [];
  let px = x, pz = z;
  if (!vtSpotFree(px, pz)) {
    const candidates: { x: number; z: number }[] = [];
    const len = Math.hypot(x, z);
    if (len > 0.01 && Math.abs(x) <= 20) {
      // 村の外では中心へ寄せる(家の中 x=70〜 では中心方向が意味を持たないので使わない)
      for (let s = 0.4; s <= 3.2; s += 0.4) candidates.push({ x: x - (x / len) * s, z: z - (z / len) * s });
    }
    for (const r of [0.6, 1.2, 1.8]) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        candidates.push({ x: x + Math.cos(a) * r, z: z + Math.sin(a) * r });
      }
    }
    const hit = candidates.find(c => vtSpotFree(c.x, c.z));
    if (hit) { px = hit.x; pz = hit.z; }
  }
  spots.push({ x: px, z: pz });
  const fx = Math.sin(rotY), fz = Math.cos(rotY); // 向いている向き
  const bx = -fx, bz = -fz;                       // 後ろ
  const sx = fz, sz = -fx;                        // 横
  const placed: { x: number; z: number }[] = [{ x: px, z: pz }];
  for (let i = 0; i < count; i++) {
    let chosen: { x: number; z: number } | null = null;
    outer:
    for (const row of [1.0, 2.0, 3.0]) {
      for (const side of [-0.9, 0.9, 0, -1.8, 1.8]) {
        const cx = px + bx * row + sx * side;
        const cz = pz + bz * row + sz * side;
        if (!vtSpotFree(cx, cz)) continue;
        if (placed.some(p => Math.hypot(p.x - cx, p.z - cz) < 0.7)) continue;
        chosen = { x: cx, z: cz };
        break outer;
      }
    }
    if (!chosen) chosen = { x: px + bx * 1.0, z: pz + bz * 1.0 };
    spots.push(chosen);
    placed.push(chosen);
  }
  return spots;
}
(window as any).vtSafeSpots = vtSafeSpots;

function vtGo(x: number, z: number, rotY: number): void {
  if (vtBusy) return;
  vtBusy = true;
  vtHideHint();
  const gen = window.mazeSceneGeneration;
  // 2026/12/26修正(周DG): 暗転中にセーブ置き換えで冒険が替わったら、
  // 置き換え後の冒険で家の出入り移動を成立させない
  // (loadGameはstoryFlagsの実体を差し替えるため同一性で照合できる)。
  const goStoryFlags = (typeof storyFlags !== 'undefined') ? storyFlags : null;
  const ov = vtOverlayEl();
  ov.style.opacity = '1';
  // 2026/12/16 修正(モーション点検ループ17): 暗転240msが実時間だったため、
  // 入口を押した直後に縦持ちにすると暗転・移動・明転が全部ゲート裏で終わり、
  // 横に戻すと家の中に立っていた。保留タイマーで待ちを消費しない(240ms不変)。
  const go = () => {
    if (window.mazeSceneGeneration === gen
      && (typeof storyFlags === 'undefined' || storyFlags === goStoryFlags)) {
      const p = window.player;
      const followers: any[] = window.fieldPartyModels || [];
      const spots = vtSafeSpots(x, z, rotY, followers.length);
      if (p) { p.position.set(spots[0]!.x, 0, spots[0]!.z); p.rotation.y = rotY; }
      vtSetIndoor(x > 50); // 家の中(x=70〜)に入ったら暗い背景、外へ出たら村の空へ
      // 暗転中に位置だけでなく向きも主人公とそろえる(前の向きのまま現れていた)
      followers.forEach((m, i) => {
        m.position.set(spots[i + 1]!.x, 0, spots[i + 1]!.z);
        m.rotation.y = rotY;
      });
    }
    ov.style.opacity = '0';
    vtBusy = false;
    vtSuppressUntil = performance.now() + 500;
  };
  if (typeof (window as any).scheduleHeldTimeout === 'function') (window as any).scheduleHeldTimeout(go, 240);
  else setTimeout(go, 240);
}

/* ---------------------------------------------------------
   ヒント表示(近づくと「Z:○○」が出る。タップでも使える)
--------------------------------------------------------- */
/** 操作の表示名。タッチ操作の端末にはZキーが無いので「タップ」にする */
function vtKeyLabel(): string {
  try { return (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ? 'タップ' : 'Z'; } catch (e) { return 'Z'; }
}

function vtHintEl(): HTMLElement {
  let el = document.getElementById('village-town-hint');
  if (!el) {
    el = document.createElement('div');
    el.id = 'village-town-hint';
    // 2026/12/16 修正(モーション点検ループ23): 近づく/離れるたびに
    // display切替で二値出現・消失していた。不透明度の遷移で出し入れし、
    // 隠れている間はタップも受けない(判定・文言は従来どおり)。
    el.style.cssText = 'position:fixed;left:50%;bottom:24%;transform:translateX(-50%);padding:10px 20px;border-radius:999px;'
      + 'background:rgba(30,20,40,.9);color:#fff;font-size:15px;font-weight:700;border:2px solid #ffd447;z-index:40;'
      + 'display:block;opacity:0;pointer-events:none;transition:opacity .18s ease;cursor:pointer;touch-action:manipulation;user-select:none;';
    const use = (e: Event) => { e.preventDefault(); vtUseNearest(); };
    el.addEventListener('click', use);
    el.addEventListener('touchstart', use, { passive: false });
    document.body.appendChild(el);
  }
  return el;
}
function vtHideHint(): void {
  const el = document.getElementById('village-town-hint');
  if (el) { el.style.opacity = '0'; el.style.pointerEvents = 'none'; }
}
function vtNearest(): VillageTarget | null {
  const p = window.player;
  if (!p) return null;
  let best: VillageTarget | null = null;
  let bestD = 1e9;
  for (const t of vtTargets) {
    const d = Math.hypot(p.position.x - t.x, p.position.z - t.z);
    if (d < t.r && d < bestD) { best = t; bestD = d; }
  }
  return best;
}
function vtUseNearest(): void {
  if (!vtActive || vtBusy || vtShopOpen || dialogueOpen || confirmDialogOpen) return;
  const t = vtNearest();
  if (t) t.onUse();
}

/** 毎フレーム呼ぶ(main.tsの探索ループから)。近くの対象を探してヒントを出し、Z/Enter/Spaceで使う */
function updateVillageTown(): void {
  vtTickBasketExits();
  if (!vtActive || currentMapMode !== 'stage') { vtHideHint(); return; }
  // 周S: 操作停止分岐からも呼ばれるようになったため、メニュー/確認/店の
  // 裏では実習会話を始めない(会話中だけは宝箱会話の終了検知のため進める)。
  const practiceBlocked = (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen)
    || (typeof isFieldMenuOpen === 'function' && isFieldMenuOpen())
    || (typeof stageSelectOpen !== 'undefined' && stageSelectOpen)
    || vtBusy || vtShopOpen;
  if (!practiceBlocked) {
    vtTutorialTick();
    vtFishPracticeTick();
  }
  const now = performance.now();
  const keys = window.keys || {};
  const down = !!(keys['z'] || keys['enter'] || keys[' ']);
  // 会話やメニューで探索ループが止まっていた直後は、閉じた時のキー入力で誤爆しないよう少し待つ。
  // 2026/12/09 夜間点検: キーを押していないのに間隔が空いただけ(処理落ち)では抑制を張り直さない。
  // 張り直すと、低フレームレートが続く間ずっとZが効かなくなる
  if (now - vtLastUpdateAt > 120 && down) vtSuppressUntil = Math.max(vtSuppressUntil, now + 350);
  vtLastUpdateAt = now;
  const pressed = down && !vtZWasDown;
  vtZWasDown = down;
  // 会話や確認ダイアログが開いている間は反応しない。探索の更新は会話中も毎フレーム回るため、
  // これが無いと「かんばんの会話をZで送った瞬間に、同じZでまた かんばんを読み始める」ことになる
  if (window.dialogueOpen || (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen)
    || (typeof isFieldMenuOpen === 'function' && isFieldMenuOpen())
    || (typeof stageSelectOpen !== 'undefined' && stageSelectOpen)
    || (typeof fishingStartConfirmOpen !== 'undefined' && fishingStartConfirmOpen)
    || (typeof window.battleState !== 'undefined' && window.battleState)) {
    // 周S: 操作停止分岐からも呼ばれ、キー同期とヒント消しだけ進める
    // (村の店モーダル自体も isFieldMenuOpen に入るため店中もここで止まる)。
    vtHideHint();
    vtSuppressUntil = now + 300;
    return;
  }
  if (vtBusy || vtShopOpen) { vtHideHint(); return; }
  const t = vtNearest();
  if (!t) { vtHideHint(); return; }
  const el = vtHintEl();
  el.textContent = `${vtKeyLabel()}：${t.label}`;
  el.style.opacity = '1';
  el.style.pointerEvents = 'auto';
  if (pressed && now >= vtSuppressUntil) t.onUse();
}

/* ---------------------------------------------------------
   お店(購入画面)
--------------------------------------------------------- */
function vtMakeEquip(rarity: Rarity, part: EquipPartKey, prefixIdx: number): any {
  const prefixes = EQUIP_PREFIXES[rarity];
  const prefix = prefixes[prefixIdx % prefixes.length]!;
  const bonus = getEquipStat(part, rarity); // 部位ごとの得意な能力(config.ts)
  return {
    id: performance.now() + Math.random(),
    name: `${prefix}${getEquipPartDisplayName(part, rarity) || EQUIP_PART_NAMES[part]}`,
    part, rarity,
    hpBonus: bonus.hp, atkBonus: bonus.atk,
    equippedTo: null,
  };
}

function vtWares(kind: 'item' | 'arms', th: VillageTheme): VillageWare[] {
  if (kind === 'item') {
    return [
      { key: 'potion', name: 'きずぐすり', desc: 'HPを かいふくする', price: POTION_PRICE, once: false, give: () => { consumables.potion++; } },
      { key: 'potion5', name: 'きずぐすり ×5セット', desc: 'まとめ買いで ちょっとおとく', price: POTION_PRICE * 4, once: false, give: () => { consumables.potion += 5; } },
      { key: 'mp', name: 'MPのくすり', desc: 'MPを かいふくする', price: MP_POTION_PRICE, once: false, give: () => { consumables.mpPotion++; } },
      { key: 'revive', name: 'ふっかつのくすり', desc: 'たおれた なかまを おこす', price: REVIVE_PRICE, once: false, give: () => { consumables.revive++; } },
      // 先の村ほど強い薬が並ぶ。上位の薬は「その薬のunlockStage以下のステージの村」で売る(値段・回復量は島のどうぐやと共通)
      ...POTION_TIERS.filter(t => t.price > 0 && t.unlockStage <= vtStageNo).map(t => ({
        key: t.key, name: t.name, price: t.price, once: false,
        desc: t.full ? 'HPを ぜんぶ かいふくする' : `HPを ${t.heal} かいふくする`,
        give: () => { consumables[t.key]++; },
      })),
      ...REVIVE_TIERS.filter(t => t.price > 0 && t.unlockStage <= vtStageNo).map(t => ({
        key: t.key, name: t.name, price: t.price, once: false,
        desc: `たおれた なかまが HP${Math.round(t.pct * 100)}%で ふっかつ`,
        give: () => { consumables[t.key]++; },
      })),
    ];
  }
  // 2026/12/06 変更(宝箱レア度・装備拡充): 星5装備は店に置かない
  // (入手はボス再戦宝箱・金の宝箱・試練報酬箱)。村のぶきやは星4までにする
  // (テーマが星5の村も星4に丸める)。
  // 2026/12/09 変更(装備レア度の段階分け): 村のテーマだけでなくステージ帯でも
  // 上限を決める (ステージ1〜4=★2まで / 5〜9=★3まで / 10以降=★4まで)。
  const stageCap = (vtStageNo >= 10 ? 4 : vtStageNo >= 5 ? 3 : 2) as Rarity;
  const r = Math.min(stageCap, Math.max(1, th.rarity)) as Rarity;
  const rUp = Math.min(stageCap, r + 1) as Rarity;
  const defs: { key: string; rarity: Rarity; part: EquipPartKey; pi: number; tag: string }[] = [
    { key: 'head', rarity: r, part: '頭', pi: 0, tag: '' },
    { key: 'body', rarity: r, part: '服', pi: 1, tag: '' },
    { key: 'feet', rarity: r, part: '足', pi: 2, tag: '' },
    { key: 'best', rarity: rUp, part: '服', pi: 2, tag: 'とっておき：' },
  ];
  const cleared = vtIsCleared(vtStageNo);
  return defs.map(def => {
    const sample = vtMakeEquip(def.rarity, def.part, def.pi);
    const locked = def.key === 'best' && !cleared; // とっておきは、このステージのボスを倒したあとに並ぶ
    return {
      key: def.key,
      name: `${def.tag}${sample.name}`,
      desc: locked
        ? 'この むらの ボスを たおすと ならぶよ'
        : `${'★'.repeat(def.rarity)}  ${def.part === '頭' ? 'あたま' : def.part === '服' ? 'からだ' : 'あし'}  HP+${sample.hpBonus}  こうげきりょく+${sample.atkBonus}`,
      price: VILLAGE_EQUIP_PRICE[def.rarity] ?? 100,
      once: true,
      locked,
      give: () => { playerEquipInventory.push(vtMakeEquip(def.rarity, def.part, def.pi)); },
    };
  });
}

function vtShopEl(): HTMLElement {
  let el = document.getElementById('village-shop-modal');
  if (!el) {
    el = document.createElement('div');
    el.id = 'village-shop-modal';
    // 2026/12/11 修正(実機動画: 購入確認が店の後ろに隠れる): 重なり順は共通の表に合わせる。
    // 以前は z-index:300 で、確認ダイアログ(--z-confirm:70)より手前に店が来て、
    // 確認が開いても見えず「いま 確認中だよ」だけが出ていた。店はモーダル層(+5)に置く。
    // 2026/12/16 修正(モーション点検ループ28): display切替で暗幕と
    // 店が二値出現・消失していた。不透明度の遷移で出し入れする
    // (開閉判定・品揃え・価格は従来どおり即時)。
    el.style.cssText = 'position:fixed;inset:0;background:rgba(10,6,16,.72);display:none;align-items:center;justify-content:center;z-index:calc(var(--z-modal) + 5);opacity:0;transition:opacity .18s ease;';
    el.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target === el) vtCloseShop();
      const btn = target.closest('button[data-vt]') as HTMLElement | null;
      if (!btn) return;
      if (btn.dataset.vt === 'close') vtCloseShop();
      else vtBuy(btn.dataset.vt ?? '');
    });
    // 確認ダイアログが開いている間の Escape は、確認側のキャンセルに任せて店は閉じない
    document.addEventListener('keydown', (e) => { if (vtShopOpen && e.key === 'Escape' && !(window as any).confirmDialogOpen) vtCloseShop(); });
    document.body.appendChild(el);
  }
  return el;
}

/** 店主のあいさつ(村ごとに違う。ボスを倒したあとは変わる) */
function vtKeeperGreeting(): string {
  const k = vtStory(vtStageNo).keeper;
  const cleared = vtIsCleared(vtStageNo);
  return vtShopKind === 'item' ? (cleared ? k.itemClear : k.item) : (cleared ? k.armsClear : k.arms);
}

// 2026/12/24追加(周B): 消耗品の所持上限99こは島のどうぐやの表示どおり全店共通。
// 村・屋台だけ上限を超えて買えて表示と食い違っていたため、現在数と増加数を返す。
function vtWareStock(w: VillageWare): { current: number; gain: number } | null {
  if (vtShopKind !== 'item') return null;
  if (w.key === 'potion') return { current: consumables.potion, gain: 1 };
  if (w.key === 'potion5') return { current: consumables.potion, gain: 5 };
  if (w.key === 'mp') return { current: consumables.mpPotion, gain: 1 };
  const cur = (consumables as unknown as Record<string, number>)[w.key];
  return typeof cur === 'number' ? { current: cur, gain: 1 } : null;
}

function vtRenderShop(msg: string = ''): void {
  const el = vtShopEl();
  const title = vtShopKind === 'item' ? 'どうぐや' : 'ぶきや';
  const rows = vtWares(vtShopKind, vtShopTheme).map(w => {
    const sold = w.once && openedChestIds.has(`vshop:${vtStageNo}:${w.key}`);
    // 2026/12/20 追加(借金悪循環の解消): きずぐすり単品だけ上限つきツケで買える
    // (島のどうぐやと共通の上限。5こセット・上位薬・蘇生は対象外)
    const creditRoom = (w.key === 'potion' && coins < w.price
      && typeof (window as any).potionCreditRoom === 'function')
      ? (window as any).potionCreditRoom(consumables.potion) : 0;
    const stock = vtWareStock(w);
    const atCap = !!stock && stock.current + stock.gain > 99;
    // 購入後にツケ上限へ達したら、残り表示が消えるだけにせず上限だと伝える(島のどうぐやと統一)
    const creditExhausted = w.key === 'potion' && coins < w.price && creditRoom <= 0;
    const can = !sold && !w.locked && !atCap && (coins >= w.price || creditRoom > 0);
    const btnStyle = 'border:0;border-radius:8px;padding:10px 12px;font-weight:700;background:#ffd447;color:#2a1f33;min-width:92px;min-height:44px;'
      + (can ? 'cursor:pointer;' : 'opacity:.4;cursor:default;');
    // 2026/12/25修正(周AI): 99こ所持とツケ上限が重なったら、ボタンの
    // 「上限99こまで」と理由をそろえる(説明だけツケ上限と言わない)
    const desc = creditRoom > 0 ? `${w.desc}（ツケあと${creditRoom}こ）`
      : atCap ? `${w.desc}（99こまで）`
      : creditExhausted ? `${w.desc}（ツケ上限）` : w.desc;
    return `<div style="display:flex;align-items:center;gap:8px;padding:9px 4px;border-bottom:1px solid rgba(255,255,255,.14);">`
      + `<div style="flex:1;"><div style="font-weight:700;">${w.name}</div><div style="font-size:12px;opacity:.8;">${desc}</div></div>`
      + `<button data-vt="${w.key}" style="${btnStyle}"${can ? '' : ' disabled'}>${sold ? 'うりきれ' : w.locked ? 'ロックちゅう' : atCap ? `上限99こまで（あと${Math.max(0, 99 - (stock ? stock.current : 99))}こ）` : creditRoom > 0 ? `${w.price} コイン（ツケ）` : creditExhausted ? `${w.price} コイン（ツケ上限）` : coins < w.price ? `${w.price} コイン（コイン不足）` : `${w.price} コイン`}</button></div>`;
  }).join('');
  el.innerHTML = `<div class="vt-shop-box" style="background:#2a1f33;border:3px solid #ffd447;border-radius:14px;max-height:82vh;overflow:auto;color:#fff;">`
    + `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;"><div style="font-size:18px;font-weight:800;">${title}</div>`
    + `<div style="font-weight:700;">コイン ${coins}</div></div>`
    + `<div style="font-size:13px;min-height:20px;margin-bottom:4px;opacity:.9;">${msg || vtKeeperGreeting()}</div>`
    + `<div class="vt-shop-rows">${rows}</div>`
    + `<div style="text-align:right;margin-top:10px;"><button data-vt="close" style="border:0;border-radius:8px;padding:10px 16px;min-height:44px;font-weight:700;background:#6b5a7a;color:#fff;cursor:pointer;">とじる</button></div></div>`;
}

function vtOpenShop(kind: 'item' | 'arms', th: VillageTheme): void {
  // 2026/12/26修正(周CR): セーブ置き換え後に未解放の村へ残っていたら開店しない
  if (typeof vtShopBlockedAfterSaveRestore !== 'undefined' && vtShopBlockedAfterSaveRestore) {
    if (typeof showToast === 'function') showToast('セーブが替わったため、いまは お店を開けないよ');
    return;
  }
  vtShopKind = kind;
  vtShopTheme = th;
  vtShopOpen = true;
  vtShopOpenedStoryFlags = (typeof storyFlags !== 'undefined') ? storyFlags : null;
  vtHideHint();
  let welcome = '';
  if (kind === 'item' && vtTutorialPending() && !openedChestIds.has(VT_TUT_SHOP)) {
    openedChestIds.add(VT_TUT_SHOP);                        // チュートリアルの1つ目: どうぐやを開いた
    consumables.potion += 3;
    if (typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') (window as any).recordStageRunItem('consumable:potion', 'きずぐすり', 3, '🧪');
    welcome = 'はじめての お客さんには サービスだ！ きずぐすりを 3つ、もっていきな。';
    if (typeof saveGame === 'function') saveGame(false);
    vtTutorialRefresh();
  }
  vtRenderShop(welcome);
  const shopEl = vtShopEl();
  const wasHidden = shopEl.style.display === 'none';
  shopEl.style.display = 'flex';
  // 2026/12/25修正(周BG): 閉店フェードで止めた入力受付を開店で戻す
  shopEl.style.pointerEvents = 'auto';
  if (wasHidden) {
    shopEl.style.opacity = '0';
    // 1フレーム置いてから可視化し、遷移を始める(閉じ直されていたら出さない)
    requestAnimationFrame(() => { if (vtShopOpen) shopEl.style.opacity = '1'; });
  } else {
    shopEl.style.opacity = '1';
  }
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
}
function vtCloseShop(): void {
  // 購入確認が開いたまま店を閉じると、確認だけが画面に残ってしまう。
  // 店を閉じるときは村の購入確認をキャンセルしてから閉じる(購入は成立しない)。
  if (typeof (window as any).closeConfirmDialog === 'function') (window as any).closeConfirmDialog('village-buy-confirm');
  vtShopOpen = false;
  const el = document.getElementById('village-shop-modal');
  if (el && el.style.display !== 'none') {
    // 消える側もフェードし、遷移後に畳む(開き直されたら畳まない)。
    // 畳む待ちも縦持ち・タブ非表示では消費しない。
    // 2026/12/25修正(周BG): フェード中(180ms)は見えなくてもボタンが
    // 押せて閉店後に購入が成立していた。屋台と同じく入力を受けない。
    el.style.opacity = '0';
    el.style.pointerEvents = 'none';
    const fold = () => { if (!vtShopOpen) el.style.display = 'none'; };
    const schedule = (window as any).scheduleHeldTimeout as
      ((fn: () => void, waitMs: number) => { cancel: () => void }) | undefined;
    if (typeof schedule === 'function') schedule(fold, 180);
    else setTimeout(fold, 180);
  }
  vtSuppressUntil = performance.now() + 400;
}
// 2026/12/25修正(周BG): 場面遷移の共通掃除(closeAllVisibleOverlays)から
// 自身の閉じ経路を通せるよう公開する(屋台の closeMarketStallModal と同じ)
window.vtCloseShop = vtCloseShop;

/**
 * 2026/12/26修正(周CR): セーブ競合控え復元・ファイル読み込みで冒険が
 * 置き換わったら、置き換え前の村の店(品揃え・購入確認)を畳む。店を開いた
 * まま復元すると、置き換え後の冒険では未解放の村の品揃え・価格のまま
 * 購入/ツケが成立していた。置き換え後の冒険で未解放の村に残っている
 * 場合は、場面を作り直すまで開き直しも止める。価格・ツケ上限・購入上限・
 * 解放条件・セーブ形式は変えない。
 */
function resetVillageShopForSaveRestore(): void {
  const modal = document.getElementById('village-shop-modal');
  if (vtShopOpen || (modal && modal.style.display === 'flex')) vtCloseShop();
  vtShopOpenedStoryFlags = null;
  if (vtActive && vtStageNo > 1) {
    const stages: any[] = (typeof window !== 'undefined' && Array.isArray(window.STAGES)) ? window.STAGES : [];
    const stage = stages.find((s: any) => s && s.no === vtStageNo);
    if (stage && !stage.unlocked) vtShopBlockedAfterSaveRestore = true;
  }
}
window.resetVillageShopForSaveRestore = resetVillageShopForSaveRestore;
function vtBuy(key: string): void {
  // 2026/12/25修正(周BG): 店が開いている間だけ購入を成立させる。
  // 閉店フェード中・場面遷移後の残留ボタン/キーボード焦点から買えない
  // (周AI/AZの島の店・ダイヤショップと同系統。価格・上限・ツケは不変)。
  if (!vtShopOpen) return;
  // 2026/12/26修正(周CR): 開店後にセーブが置き換わっていたら、置き換え前の
  // 品揃え・価格で置き換え後の冒険の購入/ツケを成立させず、店を畳む
  if ((typeof vtShopBlockedAfterSaveRestore !== 'undefined' && vtShopBlockedAfterSaveRestore)
    || (typeof vtShopOpenedStoryFlags !== 'undefined' && vtShopOpenedStoryFlags
      && typeof storyFlags !== 'undefined' && storyFlags !== vtShopOpenedStoryFlags)) {
    vtCloseShop();
    return;
  }
  const w = vtWares(vtShopKind, vtShopTheme).find(x => x.key === key);
  if (!w) return;
  const flag = `vshop:${vtStageNo}:${w.key}`;
  if (w.locked || (w.once && openedChestIds.has(flag))) return;
  // きずぐすり単品だけ上限つきツケ可(島のどうぐやと共通)。他商品は従来どおり
  const canCredit = () => w.key === 'potion' && coins < w.price
    && typeof (window as any).potionCreditRoom === 'function'
    && (window as any).potionCreditRoom(consumables.potion) > 0;
  const stockNow = vtWareStock(w);
  // 2026/12/25修正(周AI): 5こセットは96こでも買えないが「もう99こ」は嘘になる。
  // ボタン表示と同じく上限までの残り個数で伝える(価格・判定は不変)。
  if (stockNow && stockNow.current + stockNow.gain > 99) { vtRenderShop(`上限99こまで（あと${Math.max(0, 99 - stockNow.current)}こ）だよ！`); return; }
  if (coins < w.price && !canCredit()) {
    vtRenderShop(w.key === 'potion' ? 'ツケの上限に 達しているよ！' : 'コインが たりないみたいだね……');
    return;
  }
  const doVtBuy = () => {
    // 2026/12/25修正(周BG): 確認中に閉店・場面遷移していたら買わない
    if (!vtShopOpen) return;
    // 2026/12/26修正(周CR): 確認中にセーブが置き換わっていたら買わない
    if ((typeof vtShopBlockedAfterSaveRestore !== 'undefined' && vtShopBlockedAfterSaveRestore)
      || (typeof vtShopOpenedStoryFlags !== 'undefined' && vtShopOpenedStoryFlags
        && typeof storyFlags !== 'undefined' && storyFlags !== vtShopOpenedStoryFlags)) {
      vtCloseShop();
      return;
    }
    // 確認中に条件が変わっていたら買わない(再チェック)
    const stockRecheck = vtWareStock(w);
    if (w.locked || (w.once && openedChestIds.has(flag)) || (coins < w.price && !canCredit())
      || (stockRecheck && stockRecheck.current + stockRecheck.gain > 99)) return;
    const onCredit = coins < w.price;
    coins -= w.price;
    w.give();
    // 2026/12/11 追加(獲得台帳): 村で買ったどうぐも入場中の獲得に入れる (装備は実状態の差分で出る)
    if (vtShopKind === 'item' && typeof window !== 'undefined' && typeof (window as any).recordStageRunItem === 'function') {
      const count = w.key === 'potion5' ? 5 : 1;
      const label = w.key === 'potion5' ? 'きずぐすり' : w.name;
      (window as any).recordStageRunItem(`consumable:${w.key === 'potion5' ? 'potion' : w.key}`, label, count, '🧪');
    }
    if (w.once) openedChestIds.add(flag);
    if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
    if (typeof saveGame === 'function') saveGame(false);
    if (typeof SFX !== 'undefined' && typeof SFX.chest === 'function') SFX.chest();
    vtRenderShop(vtShopKind === 'arms' ? `まいど！「${w.name}」は もちものから そうびできるよ。` : onCredit ? `ツケにしておくよ。${w.name}を てにいれた！` : `まいど！ ${w.name}を てにいれた！`);
  };
  // 2026/12/10 誤タップ点検: 一度だけの高い品(装備★4以上・とっておき)は確認を挟む。
  // 消耗品の即買いは従来どおり。確認UIが無い環境では即購入する。
  if (!(w.once && w.price >= 300) || typeof (window as any).openConfirmDialog !== 'function') { doVtBuy(); return; }
  const opened = (window as any).openConfirmDialog({
    id: 'village-buy-confirm',
    message: `${w.name}を ${w.price}コインで買いますか？\n（所持金 ${coins}コイン → ${coins - w.price}コイン）`,
    yesLabel: '買う',
    noLabel: 'やめる',
    initialFocus: 'no',
    keyboardFollowsFocus: true,
    onYes: doVtBuy,
  });
  if (!opened && typeof showToast === 'function') showToast('いま 確認中だよ');
}

/* ---------------------------------------------------------
   チュートリアル(ステージ1の村・初回のみ) (2026/10/01 追加)
   村の使い方を体で覚えてもらうため、最初の1回だけ「やること」を終えるまで北のゲートを閉じる。
     1) どうぐやを開く(はじめてのお客さんサービスで、きずぐすり3個がもらえる)
     2) おばあさんの家の宝箱を開ける
   ・ステージ1をすでに終えているセーブでは制限しない(vtIsCleared)
   ・終えたら tutorial:village1:done を記録する(セーブされる)。以後は村に入り直しても制限しない
   ・不要なら VILLAGE_TUTORIAL_LOCK を false にすれば、制限なしの従来どおりになる
--------------------------------------------------------- */
const VILLAGE_TUTORIAL_LOCK = true;
const VT_TUT_SHOP = 'tutorial:village1:shop';
const VT_TUT_DONE = 'tutorial:village1:done';
const VT_TUT_CHEST = 'village-1-house-a';
const VT_GUIDE_DONE = 'ステージ1：まずは 奥のゲートへ';
let vtTutSig = '';

function vtTutorialPending(): boolean {
  return VILLAGE_TUTORIAL_LOCK && vtActive && vtStageNo === 1 && !openedChestIds.has(VT_TUT_DONE) && !vtIsCleared(1);
}
function vtTutorialGuideText(): string {
  if (!vtTutorialPending()) return VT_GUIDE_DONE;
  const shop = openedChestIds.has(VT_TUT_SHOP), chest = openedChestIds.has(VT_TUT_CHEST);
  return `村を見てまわろう どうぐや ${shop ? '✔' : '□'} たからばこ ${chest ? '✔' : '□'}`;
}
/** 進み具合の反映: 2つ終わっていれば完了を記録し、画面上の案内(目的地表示)を更新する */
function vtTutorialRefresh(): void {
  if (!vtTutorialPending()) return;
  if (openedChestIds.has(VT_TUT_SHOP) && openedChestIds.has(VT_TUT_CHEST)) {
    openedChestIds.add(VT_TUT_DONE);
    if (typeof saveGame === 'function') saveGame(false);
    if (typeof showToast === 'function') showToast('じゅんび かんりょう！ 北のゲートが ひらいた！');
  }
  if (typeof setStage1Guide === 'function') setStage1Guide(vtTutorialGuideText());
}
function vtTutorialTick(): void {
  const sig = `${vtTutorialPending()}|${openedChestIds.has(VT_TUT_SHOP)}|${openedChestIds.has(VT_TUT_CHEST)}`;
  if (sig === vtTutSig) return;
  vtTutSig = sig;
  vtTutorialRefresh();
}
/** ゲートに近づいた時にmain.tsから呼ばれる。閉じている間はタケオが理由を話し、trueを返す */
function villageGateBlocked(): boolean {
  if (!vtTutorialPending()) return false;
  const shop = openedChestIds.has(VT_TUT_SHOP), chest = openedChestIds.has(VT_TUT_CHEST);
  if (shop && chest) { vtTutorialRefresh(); return false; }
  const todo: string[] = [];
  if (!shop) todo.push('どうぐやで 買いものの練習（西の建物だ）');
  if (!chest) todo.push('おばあさんの家の 宝箱を あけてみる（南西の家だ）');
  if (typeof showDialogue === 'function') {
    showDialogue(vtTalk('タケオ', [
      'おっと、ゲートの前に まず 村で準備だ。ダンジョンは 何が あるか 分からないからな。',
      `やることは あと ${todo.length}つ。${todo.join('。それと、')}。`,
      '建物の入口に近づくと出る「Z」の表示を押せば（スマホはタップ）、中に入れるぜ。',
    ], ['takeo_083', 'takeo_084', 'takeo_085']));
  }
  return true;
}
window.villageGateBlocked = villageGateBlocked;
window.getVillageTutorialGuide = vtTutorialGuideText;

/* ---------------------------------------------------------
   2026/12/04 追加(段階1・案1): おばあさんの家の宝箱を開けたあとの「食べてみよう」実習。
   ・宝箱(village-1-house-a)が「この村の滞在中に」開いたときだけ始まる。
     既存セーブ(開封済み)では、村に入った時点のスナップショットで判定するので、
     魚の再配布も実習の割り込みも起きない。
   ・渡す魚はタンパク質のアジ(FISH_NUTRIENT で protein)。「食べるまで新鮮に固定」
     して渡すので、時間がたっても傷まず、食中毒にもならない。
   ・食べる処理は満腹ガードを通らない実習専用経路(eatFishForTutorial)を使う。
   ・村チュートリアルの完了条件(どうぐや+宝箱)は変えない。実習はその外側の追加。
--------------------------------------------------------- */
const VT_TUT_FISH_NAME = 'アジ';
type VtFishPracticeState = 'idle' | 'waiting' | 'sawDialogue' | 'done';
let vtFishPracticeState: VtFishPracticeState = 'done';
let vtFishChestWasOpened = true;
let vtFishPracticeWaitStart = 0;
// 宝箱会話待ちの仮想経過(2026/12/16 追加・モーション点検ループ16)。
// vtFishPracticeTick のフレーム間隔積算でだけ進む(縦持ち中は0・
// タブ復帰は100msまで)。以前は performance.now() の実時間で4000msを
// 数えていたため、縦持ち・タブ非表示の間に待ちが消費され、戻った
// 瞬間に実習会話が割り込んでいた。待ち時間4000ms自体は不変。
let vtFishPracticeWaitMs = 0;
let vtFishPracticeLastAt = 0;

/** 毎フレーム updateVillageTown から呼ぶ。宝箱の会話が閉じるのを待って実習を始める */
function vtFishPracticeTick(): void {
  if (!vtActive || vtStageNo !== 1) return;
  if (vtFishPracticeState === 'idle') {
    if (vtFishChestWasOpened) { vtFishPracticeState = 'done'; return; }
    if (openedChestIds.has(VT_TUT_CHEST)) {
      vtFishPracticeState = 'waiting';
      vtFishPracticeWaitStart = performance.now();
      if (typeof vtFishPracticeWaitMs === 'number') vtFishPracticeWaitMs = 0;
      if (typeof vtFishPracticeLastAt === 'number') vtFishPracticeLastAt = performance.now();
    }
    return;
  }
  if (vtFishPracticeState === 'waiting') {
    if (typeof dialogueOpen !== 'undefined' && dialogueOpen) { vtFishPracticeState = 'sawDialogue'; return; }
    // 宝箱の会話が出てこないまま一定時間たったら、そのまま実習へ(取りこぼし防止)
    if (typeof vtFishPracticeWaitMs === 'number' && typeof vtFishPracticeLastAt === 'number') {
      const nowAt = performance.now();
      vtFishPracticeWaitMs += (window as any).isPortraitOrientationBlocked?.()
        ? 0 : Math.min(100, Math.max(0, nowAt - vtFishPracticeLastAt));
      vtFishPracticeLastAt = nowAt;
      if (vtFishPracticeWaitMs > 4000) vtStartFishPractice();
    } else if (performance.now() - vtFishPracticeWaitStart > 4000) vtStartFishPractice();
    return;
  }
  if (vtFishPracticeState === 'sawDialogue') {
    if (!(typeof dialogueOpen !== 'undefined' && dialogueOpen)) vtStartFishPractice();
  }
}

/** 実習本体: 魚を渡す → 会話 → 実際に食べる → 胃袋に入ったことを見せる */
function vtStartFishPractice(): void {
  vtFishPracticeState = 'done'; // 多重起動防止
  const flags = (window as any).storyFlags;
  if (flags && flags.tutorialFishPracticeDone) return;
  if (typeof (window as any).grantPinnedFreshFish !== 'function') return;
  (window as any).grantPinnedFreshFish(VT_TUT_FISH_NAME);
  if (typeof showDialogue !== 'function') return;
  // 2026/12/26修正(周DB): 会話中にセーブ置き換え・はじめからで冒険が
  // 替わったら、置き換え後の冒険で魚を食べさせたり済みフラグを付けたり
  // しない(loadGame は storyFlags の実体を差し替えるため同一性で照合)。
  const practiceStoryFlags = flags;
  showDialogue([
    // 2026/12/26修正(周CE): 話者名が家の中の住人「ケーキ屋のおばあさん」と
    // 食い違い、顔アイコンが名前ごとの生成で別人の顔になり、話者モデル
    // 登録(トークアニメ)も名前で引けず届かなかった。住人の名前へそろえる。
    { name: 'ケーキ屋のおばあさん', text: 'おや、その宝箱には わしが釣ってきた アジが 入っておったじゃろ。いい魚じゃ、食べてみなされ。' },
    { name: 'タケオ', voice: 'takeo_086', text: '魚は タンパク質が豊富なんだ。甘いお菓子の敵は タンパク質が不足しがちだから、弱点に刺さるぞ。' },
  ], () => {
    if ((window as any).storyFlags !== practiceStoryFlags) return;
    if (typeof (window as any).eatFishForTutorial === 'function') (window as any).eatFishForTutorial(VT_TUT_FISH_NAME);
    const f2 = (window as any).storyFlags;
    if (f2) {
      f2.tutorialFishPracticeDone = true;
      if (typeof saveGame === 'function') saveGame(false);
    }
    if (typeof showDialogue === 'function') {
      showDialogue(vtTalk('タケオ', [
        'よし、胃袋に タンパク質が入ったな。戦闘で「特殊必殺技」を押せば、弱点ヒットが見られるはずだ。',
      ], ['takeo_087']));
    }
  });
}

/**
 * 2026/12/26追加(周DB): セーブ置き換え(競合控え復元・ファイル読み込み・
 * はじめから)で、置き換え前の魚実習の待ち状態を捨てる。残すと
 * 置き換え後の冒険の宝箱開封記録を見て実習が誤発火し、魚の配布・
 * 済みフラグが付いていた。村へ入り直すとき buildVillageTown が
 * その冒険の状態で初期化し直す。
 */
function resetVillageFishPracticeForSaveRestore(): void {
  vtFishPracticeState = 'done';
  vtFishPracticeWaitMs = 0;
}
(window as any).resetVillageFishPracticeForSaveRestore = resetVillageFishPracticeForSaveRestore;

/* ---------------------------------------------------------
   村の組み立て(setupStageVillage()から呼ばれる)
--------------------------------------------------------- */
function buildVillageTown(stageNo: number, half: number): void {
  const th = VILLAGE_THEMES[stageNo] ?? VILLAGE_THEME_DEFAULT;
  vtActive = true;
  vtStageNo = stageNo;
  // 2026/12/26修正(周CR): 場面を作り直したらセーブ置き換え時の開店止めを解く
  vtShopBlockedAfterSaveRestore = false;
  vtShopOpenedStoryFlags = null;
  vtTargets = [];
  vtBasketExits = [];
  vtBusy = false;
  vtTutSig = '';
  // 2026/12/04 追加(段階1・案1): 魚の実習の初期状態。村に入った時点で宝箱が
  // 既に開いている場合(既存セーブ等)は「開封済み」として扱い、実習は出さない。
  // 実習が始まるのは、この滞在中に宝箱が未開封→開封へ変わったときだけ。
  vtFishChestWasOpened = openedChestIds.has(VT_TUT_CHEST);
  vtFishPracticeState = (stageNo === 1 && !vtFishChestWasOpened && !vtIsCleared(1)
    && !((window as any).storyFlags && (window as any).storyFlags.tutorialFishPracticeDone)) ? 'idle' : 'done';
  const st = vtStory(stageNo);
  const look = VILLAGE_LOOK[stageNo] ?? VILLAGE_LOOK_DEFAULT;
  const shape = villageShapeFor(stageNo);
  const layout = villageLayoutFor(stageNo);
  vtLook = look;
  (window as any).vtIndoor = false; // 村の組み立て直後は屋外。家の中の記録はここで消す。
  vtSaveAtmo();
  vtApplyAtmo(look);
  vtBuildBackdrop(look, th, half, shape);
  vtBuildGround(th, half, shape, layout.buildings.map(b => ({ x: b.x, z: b.z, w: b.w, d: b.d })));

  // 建物の看板: 店は固定、民家はセリフの表から。3軒目の民家はステージごとの名前
  const signFor = (kind: string): string => {
    if (kind === 'item') return 'どうぐや';
    if (kind === 'arms') return 'ぶきや';
    if (kind === 'houseA') return st.signA;
    if (kind === 'houseB') return st.signB;
    return vtHouseCSign(stageNo);
  };
  layout.buildings.forEach((def, i) => {
    vtBuilding(def.x, def.z, def.w, def.d, def.h, th, signFor(def.kind), def.shop, def.roof);
    const doorZ = def.z + def.d / 2 + 0.9;
    const room = vtInterior(def.kind, i, th, def.x, doorZ + 1.6);
    vtTargets.push({ x: def.x, z: doorZ, r: 1.5, label: `${signFor(def.kind)}に はいる`, onUse: () => vtGo(room.inX, room.inZ, Math.PI) });
  });

  // 隠し宝箱(ぶきやではなく、どうぐやの裏の木かげ)。おばあさんがヒントをくれる
  vtBarrel(layout.barrel[0], layout.barrel[1]);
  spawnChest(layout.hiddenChest[0], layout.hiddenChest[1], false, `village-${stageNo}-back`);

  // 子どもNPC(ヒント)と掲示板。セリフはVILLAGE_STORYの表から、クリア後は変わる
  const cleared = vtIsCleared(stageNo);
  // 2026/12/26修正(周DG): 子供のセリフも話しかけた時点で判定する
  // (住民と同じ。クリア後の再戦捕獲案内・とっておき案内を未クリアの
  // 冒険へ漏らさない)。
  spawnVillagerNPC(layout.child[0], layout.child[1], () => vtTalk(st.childName, [...(vtIsCleared(stageNo) ? st.childClear : st.child), vtVillagerTip(stageNo, 'child')]), st.childName);
  const post = new THREE.Group();
  vtBox(post, 0.14, 1.6, 0.14, -0.7, 0.8, 0, 0x5a3e28);
  vtBox(post, 0.14, 1.6, 0.14, 0.7, 0.8, 0, 0x5a3e28);
  vtBox(post, 1.8, 1.0, 0.1, 0, 1.2, 0, 0xd9b36c);
  post.position.set(layout.board[0], 0, layout.board[1]);
  vtAdd(post);
  obstacles.push({ x: layout.board[0], z: layout.board[1], r: 0.9 });
  vtTargets.push({
    x: layout.board[0], z: layout.board[1] + 0.8, r: 1.6, label: 'かんばんを よむ',
    onUse: () => {
      vtHideHint();
      // 2026/12/26修正(周DG): かんばんも使用時点のクリア状態で読む
      // (組み立て時の cleared で固定すると、セーブ置き換え後の冒険で
      // お礼の宝箱案内や収穫祭開始が置き換え前の状態で成立していた)。
      if (stageNo === 1) {
        vtUseHarvestFestivalBoard(th, vtIsCleared(stageNo));
        return;
      }
      if (typeof showDialogue === 'function') {
        const boardStoryFlags = (typeof storyFlags !== 'undefined') ? storyFlags : null;
        showDialogue(vtTalk(`${th.name}の かんばん`, [
          '西の「どうぐや」では くすりを、東の「ぶきや」では そうびを うっているよ。',
          'どの家にも 入れるよ。たからばこが ねむっている家も あるとか……？',
          '村の ひろばから 北の ゲートを くぐると、ダンジョンだ。じゅんびは いいかい？',
          vtIsCleared(stageNo) ? st.boardClear : st.board,
        // 2026/12/03 変更(co): 豆知識は会話の行ではなく、会話のあとに栄養クイズとして出す。
        ]), () => {
          // 会話中にセーブが置き換わっていたら、置き換え後の冒険で
          // 栄養クイズを開かない(報酬は無いが、置き換え前の続きを出さない)
          if (typeof storyFlags !== 'undefined' && storyFlags !== boardStoryFlags) return;
          if (typeof vtOpenBoardNutritionQuiz === 'function') vtOpenBoardNutritionQuiz();
        });
      }
    },
  });

  // ボスを倒したあとに入り直すと、村が変わる: 広場にお礼の金の宝箱が現れ、通りに旗が飾られる
  // (ぶきやの「とっておき」もこのとき並ぶ。vtWares()を参照)
  if (cleared) {
    const spot = vtFreeSpot(1.4);
    spawnChest(spot[0]!, spot[1]!, true, `village-${stageNo}-thanks`);
    vtFestival(th);
  }
  if (openedChestIds.has(HARVEST_FESTIVAL_START_KEY) && HARVEST_FESTIVAL_STOPS[stageNo]) {
    vtAddHarvestBasket(stageNo, th);
  }
  if (openedChestIds.has(HARVEST_FESTIVAL_COMPLETE_KEY)) vtBuildHarvestFestivalDecor(th);

  if (typeof showToast === 'function') showToast(cleared ? 'むらが にぎやかに なっている！' : `${th.name}に ついた！`);
}

/** 広場まわりで、障害物・村人・元からある飾りから一番離れられる場所を探す(お礼の宝箱用)。
 *  ステージごとに元の飾りの位置や大きさが違い(ステージ6は大きな荷箱が広場に並ぶ)、固定の座標だと
 *  宝箱が木や荷箱と重なるため。十分空いている場所が複数あるときは、右手前(3, 2)に近いほうを選ぶ。 */
function vtFreeSpot(clear: number): [number, number] {
  const plane = (d: any): boolean => d.isInstancedMesh || (d.isMesh && Math.abs(d.rotation.x + Math.PI / 2) < 0.01);
  const gap = (x: number, z: number): number => {
    let m = 99;
    obstacles.forEach(o => { m = Math.min(m, Math.hypot(o.x - x, o.z - z) - o.r); });
    villagerNPCs.forEach(v => { m = Math.min(m, Math.hypot(v.mesh.position.x - x, v.mesh.position.z - z) - 0.4); });
    stageDecorations.forEach(d => { if (!plane(d)) m = Math.min(m, Math.hypot(d.position.x - x, d.position.z - z) - 0.4); });
    return m;
  };
  const onFlowerBed = (x: number, z: number): boolean => [-2.5, 2.5].some(bx => Math.hypot(x - bx, z - 3.8) < 1.0);
  let best: [number, number] = [3.2, 2.4], bestScore = -99;
  for (let x = -5; x <= 5; x += 0.5) {
    for (let z = -3.5; z <= 5; z += 0.5) {
      if (Math.abs(x) < 1.8 || onFlowerBed(x, z)) continue;  // 大通りと花壇は避ける
      const score = Math.min(gap(x, z), clear) - Math.hypot(x - 3, z - 2) * 0.01;
      if (score > bestScore) { bestScore = score; best = [x, z]; }
    }
  }
  return best;
}

function vtFestivalPickupKey(stageNo: number): string {
  return `harvest-festival:pickup:${stageNo}`;
}

function vtFestivalCollectedCount(): number {
  return Object.keys(HARVEST_FESTIVAL_STOPS)
    .filter(stageNo => openedChestIds.has(vtFestivalPickupKey(Number(stageNo))))
    .length;
}

function vtFestivalDialogue(name: string, lines: string[]): void {
  if (typeof showDialogue === 'function') showDialogue(vtTalk(name, lines));
}

function vtAddHarvestBasket(stageNo: number, th: VillageTheme): void {
  const stop = HARVEST_FESTIVAL_STOPS[stageNo];
  if (!stop || openedChestIds.has(vtFestivalPickupKey(stageNo))) return;
  const [x, z] = vtFreeSpot(0.7);
  const basket = new THREE.Group();
  basket.name = `harvest-festival-basket-${stageNo}`;
  // 本体下端は中心0.27-高さ半分0.24=0.03で地面(vtPlaneのy=0.03)に接する。
  // 以前は全体が0.07浮いていたため、本体・取っ手・果物をそろえて0.07下げた
  vtBox(basket, 1.0, 0.48, 0.72, 0, 0.27, 0, 0x9a6038);
  vtBox(basket, 1.04, 0.08, 0.08, 0, 0.28, 0.38, 0xd8ad68);
  vtBox(basket, 1.04, 0.08, 0.08, 0, 0.28, -0.38, 0xd8ad68);
  stop.colors.forEach((color, i) => {
    const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), vtMat(color, color));
    fruit.position.set((i - 1) * 0.3, 0.65, i === 1 ? 0 : 0.12);
    basket.add(fruit);
  });
  basket.position.set(x, 0, z);
  vtAdd(basket);
  const obstacle = { x, z, r: 0.55 };
  obstacles.push(obstacle);
  const basketTarget: VillageTarget = {
    x, z, r: 1.8, label: `${stop.item}を あつめる`,
    onUse: () => {
      const key = vtFestivalPickupKey(stageNo);
      if (openedChestIds.has(key)) return;
      // 2026/12/26修正(周DG): かごは置き換え前の冒険で置かれたまま残る。
      // 収穫祭を開始していない・その村が未解放の冒険では取得を成立させない
      // (開始キー・取得キー・保存が置き換え後の冒険へ漏れていた)。
      if (!openedChestIds.has(HARVEST_FESTIVAL_START_KEY) || !vtStageUnlockedNow(stageNo)) {
        if (typeof showToast === 'function') showToast('セーブが替わったため、いまは 集められないよ');
        return;
      }
      openedChestIds.add(key);
      // 二値消失にせず、持ち上げ+縮小の包絡で消す。案内対象も外す
      vtBasketExits.push({ basket, t: 0, baseY: basket.position.y });
      const targetIndex = vtTargets.indexOf(basketTarget);
      if (targetIndex >= 0) vtTargets.splice(targetIndex, 1);
      const obstacleIndex = obstacles.indexOf(obstacle);
      if (obstacleIndex >= 0) obstacles.splice(obstacleIndex, 1);
      const saved = typeof saveGame === 'function' ? saveGame(false) : false;
      if (!saved && typeof showToast === 'function') showToast('収穫祭の進みぐあいを セーブできませんでした……');
      const count = vtFestivalCollectedCount();
      if (typeof showToast === 'function') showToast(`${stop.item}を おまつりに届けた！ （${count}/${Object.keys(HARVEST_FESTIVAL_STOPS).length}）`);
    },
  };
  vtTargets.push(basketTarget);
}

function vtStartHarvestFestival(th: VillageTheme): void {
  if (openedChestIds.has(HARVEST_FESTIVAL_START_KEY)) return;
  // 2026/12/26修正(周DG): ステージ1未クリアの冒険では開始しない
  // (置き換え前の村のかんばんから開始キーが付いていた)。
  if (!vtIsCleared(1)) return;
  openedChestIds.add(HARVEST_FESTIVAL_START_KEY);
  const saved = typeof saveGame === 'function' ? saveGame(false) : false;
  if (!saved && typeof showToast === 'function') showToast('収穫祭の準備を セーブできませんでした……');
  vtAddHarvestBasket(1, th);
  vtFestivalDialogue('おまつり係', [
    '村のみんなで「島の収穫祭」をひらきたいんだ。手伝ってくれる？',
    'ケーキむらの いちご、精霊のさとの しずく、りょうしむらの 海の幸を集めてきてね。',
    '材料かごは、それぞれの村の広場にあるよ。村に入ったら探してみよう！',
    '3つそろったら、このかんばんに戻ってきてね。',
  ]);
}

function vtCompleteHarvestFestival(): void {
  // 2026/12/26修正(周DG): 開始していない冒険では完了報酬を出さない
  // (材料の取得記録だけあるセーブへ置き換えた場合に120コインが付いていた)。
  if (!openedChestIds.has(HARVEST_FESTIVAL_START_KEY)) return;
  if (openedChestIds.has(HARVEST_FESTIVAL_COMPLETE_KEY)) {
    vtFestivalDialogue('おまつり係', ['収穫祭は大成功！ 村のみんなも、また来てくれるのを待ってるよ。']);
    return;
  }
  const required = Object.keys(HARVEST_FESTIVAL_STOPS).length;
  const collected = vtFestivalCollectedCount();
  if (collected < required) {
    const missing = Object.entries(HARVEST_FESTIVAL_STOPS)
      .filter(([stageNo]) => !openedChestIds.has(vtFestivalPickupKey(Number(stageNo))))
      .map(([, stop]) => stop.item);
    vtFestivalDialogue('おまつり係', [
      `材料は ${collected}/${required}こ 集まったよ。あと ${missing.join('と')} が必要なんだ。`,
      'それぞれの村の広場を探してみてね！',
    ]);
    return;
  }
  openedChestIds.add(HARVEST_FESTIVAL_COMPLETE_KEY);
  coins += 120;
  if (typeof window !== 'undefined' && typeof (window as any).recordStageRunCoins === 'function') (window as any).recordStageRunCoins(120);
  const saved = typeof saveGame === 'function' ? saveGame(false) : false;
  if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  if (!saved && typeof showToast === 'function') showToast('収穫祭の報酬を セーブできませんでした……');
  const th = VILLAGE_THEMES[1] ?? VILLAGE_THEME_DEFAULT;
  vtBuildHarvestFestivalDecor(th);
  vtFestivalDialogue('おまつり係', [
    '材料がそろった！ 島の収穫祭、かいさいだー！',
    'お礼に 120コインを受け取ってね。広場にも おまつりの飾りをつけたよ！',
  ]);
}

function vtUseHarvestFestivalBoard(th: VillageTheme, cleared: boolean): void {
  // 2026/12/26修正(周DG): 渡された組み立て時の状態ではなく、今の冒険の
  // クリア状態で判定する(cleared引数は呼び出し側互換のため残す)。
  void cleared;
  if (!vtIsCleared(1)) {
    vtFestivalDialogue('かんばん', ['ステージ1をクリアしたら、収穫祭の準備が始まるみたい。', vtNextBoardTip()]);
    return;
  }
  if (!openedChestIds.has(HARVEST_FESTIVAL_START_KEY)) {
    vtStartHarvestFestival(th);
    return;
  }
  vtCompleteHarvestFestival();
}

function vtBuildHarvestFestivalDecor(th: VillageTheme): void {
  if (vtStageNo !== 1 || stageDecorations.some(obj => obj.name === 'harvest-festival-arch')) return;
  const arch = new THREE.Group();
  arch.name = 'harvest-festival-arch';
  vtBox(arch, 0.18, 2.8, 0.18, -2.6, 1.4, 0, 0x8c633e);
  vtBox(arch, 0.18, 2.8, 0.18, 2.6, 1.4, 0, 0x8c633e);
  vtBox(arch, 5.4, 0.18, 0.18, 0, 2.8, 0, 0x8c633e);
  [0xff6f91, 0xffd447, 0x6fd0ff, 0x8aff8a, th.accent].forEach((color, i) => {
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), vtMat(color, color));
    lantern.position.set(-1.6 + i * 0.8, 2.2, 0);
    arch.add(lantern);
  });
  arch.position.set(0, 0, 4.8);
  vtAdd(arch);
  // アーチの柱は通り抜けられないようにする(真ん中は今まで通り通れる)
  obstacles.push({ x: -2.6, z: 4.8, r: 0.28 });
  obstacles.push({ x: 2.6, z: 4.8, r: 0.28 });
}

/** クリア後の飾り: 街灯のあいだに旗のロープを渡す */
function vtFestival(th: VillageTheme): void {
  const cols = [0xff6f91, 0xffd447, 0x6fd0ff, 0x8aff8a, th.accent];
  [7.2, -5.6].forEach(z => {
    const g = new THREE.Group();
    vtBox(g, 3.8, 0.04, 0.04, 0, 2.2, 0, 0x5a3e28);
    for (let i = 0; i < 7; i++) vtBox(g, 0.3, 0.4, 0.04, -1.5 + i * 0.5, 2.0, 0, cols[i % cols.length]!);
    g.position.set(0, 0, z);
    vtAdd(g);
  });
}
window.buildVillageTown = buildVillageTown;
window.updateVillageTown = updateVillageTown;

/** ステージが切り替わる時(clearStageObjects)に呼ぶ。村の状態と画面部品を片付ける */
function resetVillageTown(): void {
  // 2026/12/25修正(周BG): 購入確認を開いたまま場面が切り替わると確認だけ
  // 残り、次の場面で装備購入が成立していた。閉店時と同じく取り消す。
  if (typeof (window as any).closeConfirmDialog === 'function') (window as any).closeConfirmDialog('village-buy-confirm');
  vtRestoreAtmo();
  vtResetMaterials();
  vtTutSig = '';
  vtActive = false;
  vtTargets = [];
  vtBasketExits = [];
  vtBusy = false;
  vtShopOpen = false;
  vtShopOpenedStoryFlags = null;
  vtShopBlockedAfterSaveRestore = false;
  // 2026/12/25 周BF: 待機更新へ未登録の店主が残ると、場面切替後に
  // 破棄済みメッシュが次の場面の村人一覧へ入り続けるため、ここで消す
  (window as any).vtPendingKeepers = [];
  vtHideHint();
  const shop = document.getElementById('village-shop-modal');
  if (shop) { shop.style.display = 'none'; shop.style.opacity = '0'; shop.style.pointerEvents = 'none'; }
  const fade = document.getElementById('village-fade');
  if (fade) fade.style.opacity = '0';
}
window.resetVillageTown = resetVillageTown;
