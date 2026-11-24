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
const VILLAGE_CHILD_SECRET = 'ぼくの家の奥に、金色の宝箱があるんだ。みんなには 内緒だよ！';
const VILLAGE_BOARD_HINT = 'ボスを倒すと、この村に いいことがあるとか……？';
const VILLAGE_BOARD_THANKS = 'ボスを倒してくれて ありがとう！ 広場の宝箱は、村からの お礼です。';

const VILLAGE_STORY: Record<number, VillageStory> = {
  1: {
    grannyName: 'ケーキ屋のおばあさん', childName: 'ケーキ屋の子', signA: 'ケーキ屋', signB: 'こどもの家',
    granny: [
      'おや、見ない顔だね。ようこそ、ケーキの村へ。ゆっくりしていっておくれ。',
      '甘いものは傷みやすいのが玉にきずでね。つかまえた子も、ほうっておくと だんだん鮮度が落ちてしまうんだよ。',
      'そんなときは「ボックス」に預けるといい。冷蔵庫みたいなもので、預けているあいだは 傷みがゆっくりになるのさ。',
      '島に戻ったら、メニューの「パーティ」から 実際に預けてごらん。やり方は 画面でも 案内が出るよ。',
      VILLAGE_HINT_BACK,
      'そこの宝箱も、開けてごらん。旅のお守りになるはずさ。',
    ],
    grannyClear: [
      'ホールケーキ王を倒してくれたんだってね！ 村じゅう、甘い香りが戻って大騒ぎだよ。',
      'お礼に、広場へ宝箱を置いておいたよ。遠慮なく持っておいき。',
      'ぶきやの親父さんも、「とっておき」の装備を並べたそうだよ。見ていっておくれ。',
    ],
    child: [
      VILLAGE_CHILD_ARMS,
      VILLAGE_CHILD_SECRET,
      'ダンジョンのどこかに「学びの回廊」の鳥居があるんだって。くぐってクイズに挑戦すると、ガチャが回せるようになるらしいよ！',
    ],
    childClear: [
      '甘い匂いが 戻ってきた！ 旅の人、ありがとう！',
      'ぶきやに「とっておき」が 並んでるよ。見にいってみて！',
    ],
    board: VILLAGE_BOARD_HINT, boardClear: VILLAGE_BOARD_THANKS,
    keeper: {
      item: 'いらっしゃい！ ケーキのしまの旅は 甘くないぞ。くすりは 多めに 持っていきな。',
      arms: 'うちの装備は 1点ものだ。早い者勝ちだぜ。',
      itemClear: 'ホールケーキ王を倒したんだってな！ ひいきにしてくれよ、英雄さん。',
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
    ],
    childClear: ['遠くで、大きなケーキや ようかんの人たちが 手を振ってたよ。……なんでだろう。'],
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
      'うに大王を 倒したって！？ こりゃあ 大漁だ！ 村じゅう お祭りさわぎだよ。',
      '広場の宝箱は、村の みんなからの お礼だ。持っていきな。',
      'あの大王から 海の幸を分けてもらうとは、大したもんだ。……この先の島も、味が薄まってるって噂だ。気をつけてな。',
    ],
    child: [
      'ぼく、いつか 釣りの名人に なるんだ！ 港のおかみさんに 教わってるんだよ。',
      VILLAGE_CHILD_ARMS,
      VILLAGE_CHILD_SECRET,
    ],
    childClear: ['うに大王の 海の幸、すっごく おいしかった！ ありがとう！'],
    board: 'この先は 魚介のしま。つりざおを お忘れなく！', boardClear: VILLAGE_BOARD_THANKS,
    keeper: {
      item: 'へい、らっしゃい！ 海の男は くすりを けちらねえもんだ。',
      arms: '潮風に 鍛えられた装備だ。1点ずつしかねえから、早いもん勝ちだぜ。',
      itemClear: 'うに大王を倒すたぁ、大したもんだ！ ごひいきに！',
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
    ],
    childClear: ['森が また 静かに なったよ。もう こわくない！ ありがとう！'],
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
    ],
    childClear: ['胸のあたりが ぽかぽかするんだ。ありがとう。'],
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
  child: [VILLAGE_CHILD_ARMS, VILLAGE_CHILD_SECRET],
  childClear: ['ありがとう、旅の人！'],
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
function vtTalk(name: string, texts: string[]): { name: string; text: string }[] { return texts.map(text => ({ name, text })); }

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
  if (emissive) { m.emissive.setHex(emissive); m.emissiveIntensity = 0.9; }
  vtMatCache[key] = m;
  return m;
}
function vtResetMaterials(): void { for (const k in vtMatCache) delete vtMatCache[k]; }

/* 同じ形を大量に並べる部品(InstancedMesh)。何個並べても1回の描画で済むので、スマホでも重くならない。
   (2026/10/02 追加: 木・柵の杭・街灯・花・丘・地面のまだらを1個ずつ作っていたら、村1つで描画が約400回増えていた) */
interface VtInst { x: number; y: number; z: number; ry?: number; sx?: number; sy?: number; sz?: number; }
function vtInstanced(geo: any, color: number, items: VtInst[], basic: boolean = false): void {
  if (!items.length) return;
  const mat = basic ? new THREE.MeshBasicMaterial({ color }) : vtMat(color);
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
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
}
function vtBarrel(x: number, z: number): void {
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.8, 10), vtMat(0x7a5232));
  b.position.set(x, 0.4, z);
  vtAdd(b);
  obstacles.push({ x, z, r: 0.45 });
}

/* ---------------------------------------------------------
   外観: 建物
--------------------------------------------------------- */
function vtBuilding(x: number, z: number, w: number, d: number, h: number, th: VillageTheme, sign: string, shop: boolean): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  vtBox(g, w + 0.2, 0.35, d + 0.2, 0, 0.175, 0, 0x7a7068);
  vtBox(g, w, h, d, 0, h / 2, 0, th.wall);
  const big = Math.max(w, d);
  const roofGeo = new THREE.ConeGeometry(big * 0.78, 1.6, 4);
  roofGeo.rotateY(Math.PI / 4);
  const roof = new THREE.Mesh(roofGeo, vtMat(th.roof));
  roof.scale.set(w / big, 1, d / big);
  roof.position.y = h + 0.8;
  g.add(roof);
  vtBox(g, 0.5, 1.2, 0.5, w * 0.3, h + 0.9, -d * 0.2, 0x6a5a50);
  vtBox(g, 0.95, 1.55, 0.12, 0, 0.8, d / 2 + 0.03, 0x4a2e1c);
  vtBox(g, 1.5, 0.04, 0.9, 0, 0.03, d / 2 + 0.55, th.accent, th.accent);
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
  5:  { sky: 0x9fd4e8, ground: 0x86bfb8, near: 28, far: 78, hemi: 0.7,  sun: 0.5  }, // 精霊: 青緑のやわらかい空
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
  const scene = window.scene;
  if (!saved || !scene) return;
  if (scene.background && typeof scene.background.setHex === 'function') scene.background.setHex(saved.bg);
  if (scene.fog) { scene.fog.color.setHex(saved.fog); scene.fog.near = saved.near; scene.fog.far = saved.far; }
  if (window.hemi) window.hemi.intensity = saved.hemi;
  if (window.sun) window.sun.intensity = saved.sun;
}
function vtSetIndoor(indoor: boolean): void {
  if (!vtLook) return;
  vtApplyAtmo(indoor ? VILLAGE_INDOOR_LOOK : vtLook);
}

function vtShade(hex: number, k: number): number {
  const ch = (v: number): number => Math.max(0, Math.min(255, Math.round(v * k)));
  return (ch((hex >> 16) & 255) << 16) | (ch((hex >> 8) & 255) << 8) | ch(hex & 255);
}

/** 外周(柵・木立ち・丘)を、四角い村の外側へ並べる位置を返す。distは村の端からの距離 */
function vtOuterPos(i: number, n: number, half: number, dist: number): { x: number; z: number } {
  const a = (i / n) * Math.PI * 2 + Math.random() * 0.2;
  const cx = Math.cos(a), cz = Math.sin(a);
  const k = (half + dist) / Math.max(Math.abs(cx), Math.abs(cz));
  return { x: cx * k, z: cz * k };
}

function vtBuildBackdrop(look: VillageLook, th: VillageTheme, half: number): void {
  // 地面: 迷路の石の床を隠して、草(や砂)の地面に差し替える。色のまだらで平らな面の単調さを消す
  if (typeof mazeFloorMesh !== 'undefined' && mazeFloorMesh) mazeFloorMesh.visible = false;
  // 迷路床(0.01)や元の地形と同じ高さに置くと、村の端や道の下で
  // Zファイティングが起きるため、村の下地は少しだけ上げる。
  vtPlane(120, 120, 0, 0, look.ground, 0.02);
  const flat = new THREE.CircleGeometry(1, 10);
  flat.rotateX(-Math.PI / 2);
  const lite: VtInst[] = [], dark: VtInst[] = [];
  for (let i = 0; i < 28; i++) {
    const r = 0.8 + Math.random() * 1.4;
    (i % 2 ? dark : lite).push({ x: (Math.random() * 2 - 1) * (half - 1.5), y: 0.034, z: (Math.random() * 2 - 1) * (half - 1.5), sx: r, sz: r });
  }
  vtInstanced(flat, vtShade(look.ground, 1.07), lite);
  vtInstanced(flat, vtShade(look.ground, 0.88), dark);

  // 外周の壁は見えなくして(当たり判定はそのまま)、木の柵に置き換える
  mazeWallMeshes.forEach(m => {
    if (Math.abs(Math.abs(m.position.x) - half) < 0.6 || Math.abs(Math.abs(m.position.z) - half) < 0.6) m.visible = false;
  });
  const wood = th.rarity >= 5 ? 0x5a4a3a : 0x8a6a46;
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

  // 遠景: 柵の外の木立ちと、その向こうのなだらかな丘(カメラに映るのはプレイヤーが端に寄ったときだけ)
  const woods: { x: number; z: number; s: number }[] = [];
  for (let i = 0; i < 30; i++) {
    const p = vtOuterPos(i, 30, half, 2 + Math.random() * 7);
    woods.push({ x: p.x, z: p.z, s: 0.8 + Math.random() * 0.7 });
  }
  vtTreeBatch(woods, th.leaf, false);
  const hills: VtInst[] = [];
  for (let i = 0; i < 12; i++) {
    const p = vtOuterPos(i, 12, half, 13 + Math.random() * 6);
    const rad = 6 + Math.random() * 4;
    hills.push({ x: p.x, y: -rad * 0.1, z: p.z, sx: rad * 1.3, sy: rad * 0.45, sz: rad });
  }
  vtInstanced(new THREE.SphereGeometry(1, 10, 7), vtShade(look.ground, 0.85), hills);
}

/* ---------------------------------------------------------
   外観: 地面・飾り・隠し宝箱
--------------------------------------------------------- */
function vtBuildGround(th: VillageTheme, half: number): void {
  const road = 0xb59a78;
  vtPlane(2.8, half * 2 - 2, 0, 0, road, 0.045);           // 大通り(南北)
  vtPlane(half * 2 - 4, 2.2, 0, -1.0, road, 0.045);        // 小道(東西・店の前)
  vtPlane(half * 2 - 4, 2.0, 0, 9.2, road, 0.045);         // 小道(東西・民家の前)
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(4.6, 32), vtMat(0xcdb894));
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(0, 0.07, 0);
  vtAdd(plaza);
  const ring = new THREE.Mesh(new THREE.RingGeometry(4.6, 5.0, 32), vtMat(0x8d7a60));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.075, 0);
  vtAdd(ring);

  const lamps: { x: number; z: number }[] = [], beds: { x: number; z: number }[] = [];
  [11, 7.2, -5.6, -9.6].forEach(z => { lamps.push({ x: -1.9, z }, { x: 1.9, z }); });
  [10.4, 3.8, -6.4, -10.0].forEach(z => { beds.push({ x: -2.5, z }, { x: 2.5, z }); });
  vtLanterns(lamps);
  vtFlowerBeds(beds, th.accent);
  vtTreeBatch([[-12, -12], [12, -12], [-12, 11.6], [12, 11.6], [12.2, 1.2], [-12.2, 1.2], [-12.6, -8.6], [-8.6, -10.2], [12, -8.4]]
    .map(([x, z]) => ({ x: x!, z: z! })), th.leaf, true);
}

/* ---------------------------------------------------------
   家の中(村の外れに作った小部屋)
--------------------------------------------------------- */
function vtKeeper(x: number, z: number): void {
  // 2026/11/04 変更: 店主は老人ではなく「てんしゅ」の見た目(村ごとに男女・色が変わる)
  const m = (typeof window.buildVillagerNPC === 'function') ? window.buildVillagerNPC({ name: `てんしゅ${vtStageNo}` }) : new THREE.Group();
  m.position.set(x, 0, z);
  vtAdd(m);
}

function vtInterior(kind: string, idx: number, th: VillageTheme, outX: number, outZ: number): { inX: number; inZ: number } {
  const cx = 70 + idx * 24, cz = 0, W = 10, D = 8;
  vtPlane(W, D, cx, cz, 0x9a6b3f, 0.045);
  vtPlane(4.4, 2.8, cx, cz + 0.8, th.roof, 0.06);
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
          bottle.position.set(cx + sx - 0.75 + i * 0.5, 1.5, cz - 3.05);
          shelf.add(bottle);
        });
      });
    } else {
      const metal = th.rarity >= 5 ? 0xb98cff : th.rarity >= 4 ? 0xe0b840 : 0xaab4bd;
      [-3.2, 0, 3.2].forEach(sx => {                         // よろいスタンド
        furn(0.9, 0.2, 0.9, cx + sx, cz - 3.0, 0x5a3e28);
        vtBox(shelf, 0.7, 0.9, 0.4, cx + sx, 1.0, cz - 3.0, metal);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), vtMat(metal));
        head.position.set(cx + sx, 1.7, cz - 3.0);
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
    if (kind === 'houseA') {
      spawnChest(cx + 3.7, cz - 1.4, false, `village-${vtStageNo}-house-a`);
      const st = vtStory(vtStageNo);
      spawnVillagerNPC(cx - 1.2, cz - 2.4, vtTalk(st.grannyName, vtIsCleared(vtStageNo) ? st.grannyClear : st.granny));
    } else {
      spawnChest(cx - 3.9, cz - 0.8, true, `village-${vtStageNo}-house-b`);
      furn(1.8, 1.6, 0.7, cx - 0.5, cz - 3.4, 0x5a3e28);     // たんす
    }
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
function vtGo(x: number, z: number, rotY: number): void {
  if (vtBusy) return;
  vtBusy = true;
  vtHideHint();
  const gen = window.mazeSceneGeneration;
  const ov = vtOverlayEl();
  ov.style.opacity = '1';
  setTimeout(() => {
    if (window.mazeSceneGeneration === gen) {
      const p = window.player;
      if (p) { p.position.set(x, 0, z); p.rotation.y = rotY; }
      vtSetIndoor(x > 50); // 家の中(x=70〜)に入ったら暗い背景、外へ出たら村の空へ
      const followers: any[] = window.fieldPartyModels || [];
      followers.forEach((m, i) => m.position.set(x + (i % 2 ? 0.9 : -0.9), 0, z + 1.0 * (Math.floor(i / 2) + 1)));
    }
    ov.style.opacity = '0';
    vtBusy = false;
    vtSuppressUntil = performance.now() + 500;
  }, 240);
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
    el.style.cssText = 'position:fixed;left:50%;bottom:24%;transform:translateX(-50%);padding:10px 20px;border-radius:999px;'
      + 'background:rgba(30,20,40,.9);color:#fff;font-size:15px;font-weight:700;border:2px solid #ffd447;z-index:40;'
      + 'display:none;cursor:pointer;touch-action:manipulation;user-select:none;';
    const use = (e: Event) => { e.preventDefault(); vtUseNearest(); };
    el.addEventListener('click', use);
    el.addEventListener('touchstart', use, { passive: false });
    document.body.appendChild(el);
  }
  return el;
}
function vtHideHint(): void {
  const el = document.getElementById('village-town-hint');
  if (el) el.style.display = 'none';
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
  if (!vtActive || currentMapMode !== 'stage') { vtHideHint(); return; }
  vtTutorialTick();
  const now = performance.now();
  // 会話やメニューで探索ループが止まっていた直後は、閉じた時のキー入力で誤爆しないよう少し待つ
  if (now - vtLastUpdateAt > 120) vtSuppressUntil = Math.max(vtSuppressUntil, now + 350);
  vtLastUpdateAt = now;
  const keys = window.keys || {};
  const down = !!(keys['z'] || keys['enter'] || keys[' ']);
  const pressed = down && !vtZWasDown;
  vtZWasDown = down;
  // 会話や確認ダイアログが開いている間は反応しない。探索の更新は会話中も毎フレーム回るため、
  // これが無いと「かんばんの会話をZで送った瞬間に、同じZでまた かんばんを読み始める」ことになる
  if (window.dialogueOpen || (typeof confirmDialogOpen !== 'undefined' && confirmDialogOpen)) {
    vtHideHint();
    vtSuppressUntil = now + 300;
    return;
  }
  if (vtBusy || vtShopOpen) { vtHideHint(); return; }
  const t = vtNearest();
  if (!t) { vtHideHint(); return; }
  const el = vtHintEl();
  el.textContent = `${vtKeyLabel()}：${t.label}`;
  el.style.display = 'block';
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
  const r = Math.min(5, Math.max(1, th.rarity)) as Rarity;
  const rUp = Math.min(5, r + 1) as Rarity;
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
        : `${'★'.repeat(def.rarity)}  ${def.part}  HP+${sample.hpBonus}  攻撃力+${sample.atkBonus}`,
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
    el.style.cssText = 'position:fixed;inset:0;background:rgba(10,6,16,.72);display:none;align-items:center;justify-content:center;z-index:300;';
    el.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target === el) vtCloseShop();
      const btn = target.closest('button[data-vt]') as HTMLElement | null;
      if (!btn) return;
      if (btn.dataset.vt === 'close') vtCloseShop();
      else vtBuy(btn.dataset.vt ?? '');
    });
    document.addEventListener('keydown', (e) => { if (vtShopOpen && e.key === 'Escape') vtCloseShop(); });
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

function vtRenderShop(msg: string = ''): void {
  const el = vtShopEl();
  const title = vtShopKind === 'item' ? 'どうぐや' : 'ぶきや';
  const rows = vtWares(vtShopKind, vtShopTheme).map(w => {
    const sold = w.once && openedChestIds.has(`vshop:${vtStageNo}:${w.key}`);
    const can = !sold && !w.locked && coins >= w.price;
    const btnStyle = 'border:0;border-radius:8px;padding:8px 12px;font-weight:700;background:#ffd447;color:#2a1f33;min-width:92px;'
      + (can ? 'cursor:pointer;' : 'opacity:.4;cursor:default;');
    return `<div style="display:flex;align-items:center;gap:8px;padding:9px 4px;border-bottom:1px solid rgba(255,255,255,.14);">`
      + `<div style="flex:1;"><div style="font-weight:700;">${w.name}</div><div style="font-size:12px;opacity:.8;">${w.desc}</div></div>`
      + `<button data-vt="${w.key}" style="${btnStyle}"${can ? '' : ' disabled'}>${sold ? 'うりきれ' : w.locked ? 'ロックちゅう' : `${w.price} コイン`}</button></div>`;
  }).join('');
  el.innerHTML = `<div style="background:#2a1f33;border:3px solid #ffd447;border-radius:14px;width:min(92vw,460px);max-height:82vh;overflow:auto;padding:14px;color:#fff;">`
    + `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;"><div style="font-size:18px;font-weight:800;">${title}</div>`
    + `<div style="font-weight:700;">コイン ${coins}</div></div>`
    + `<div style="font-size:13px;min-height:20px;margin-bottom:4px;opacity:.9;">${msg || vtKeeperGreeting()}</div>`
    + rows
    + `<div style="text-align:right;margin-top:10px;"><button data-vt="close" style="border:0;border-radius:8px;padding:8px 16px;font-weight:700;background:#6b5a7a;color:#fff;cursor:pointer;">とじる</button></div></div>`;
}

function vtOpenShop(kind: 'item' | 'arms', th: VillageTheme): void {
  vtShopKind = kind;
  vtShopTheme = th;
  vtShopOpen = true;
  vtHideHint();
  let welcome = '';
  if (kind === 'item' && vtTutorialPending() && !openedChestIds.has(VT_TUT_SHOP)) {
    openedChestIds.add(VT_TUT_SHOP);                        // チュートリアルの1つ目: どうぐやを開いた
    consumables.potion += 3;
    welcome = 'はじめての お客さんには サービスだ！ きずぐすりを 3つ、もっていきな。';
    if (typeof saveGame === 'function') saveGame(false);
    vtTutorialRefresh();
  }
  vtRenderShop(welcome);
  vtShopEl().style.display = 'flex';
  if (typeof SFX !== 'undefined' && typeof SFX.menu === 'function') SFX.menu();
}
function vtCloseShop(): void {
  vtShopOpen = false;
  const el = document.getElementById('village-shop-modal');
  if (el) el.style.display = 'none';
  vtSuppressUntil = performance.now() + 400;
}
function vtBuy(key: string): void {
  const w = vtWares(vtShopKind, vtShopTheme).find(x => x.key === key);
  if (!w) return;
  const flag = `vshop:${vtStageNo}:${w.key}`;
  if (w.locked || (w.once && openedChestIds.has(flag))) return;
  if (coins < w.price) { vtRenderShop('コインが たりないみたいだね……'); return; }
  coins -= w.price;
  w.give();
  if (w.once) openedChestIds.add(flag);
  if (typeof updateCurrencyUI === 'function') updateCurrencyUI();
  if (typeof saveGame === 'function') saveGame(false);
  if (typeof SFX !== 'undefined' && typeof SFX.chest === 'function') SFX.chest();
  vtRenderShop(vtShopKind === 'arms' ? `まいど！「${w.name}」は もちものから そうびできるよ。` : `まいど！ ${w.name}を てにいれた！`);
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
  return `村を見てまわろう　どうぐや ${shop ? '✔' : '□'}　たからばこ ${chest ? '✔' : '□'}`;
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
  if (!shop) todo.push('どうぐやで 買いものの練習(西の建物だ)');
  if (!chest) todo.push('おばあさんの家の 宝箱を あけてみる(南西の家だ)');
  if (typeof showDialogue === 'function') {
    showDialogue(vtTalk('タケオ', [
      'おっと、ゲートの前に まず 村で準備だ。ダンジョンは 何が あるか 分からないからな。',
      `やることは あと ${todo.length}つ。${todo.join('。それと、')}。`,
      '建物の入口に近づくと出る「Z」の表示を押せば(スマホはタップ)、中に入れるぜ。',
    ]));
  }
  return true;
}
window.villageGateBlocked = villageGateBlocked;
window.getVillageTutorialGuide = vtTutorialGuideText;

/* ---------------------------------------------------------
   村の組み立て(setupStageVillage()から呼ばれる)
--------------------------------------------------------- */
function buildVillageTown(stageNo: number, half: number): void {
  // Kenney建物ローダーが利用できる実行経路では、旧手組みの町を作らない。
  // 判定・NPC・チュートリアル状態はこの関数の外側で維持されるため、
  // ここは見た目のフォールバック選択だけを担当する。
  const kenneyTown = (window as any).spawnKenneyVillageTown;
  if (typeof kenneyTown === 'function') {
    kenneyTown(stageNo, half);
    return;
  }
  const th = VILLAGE_THEMES[stageNo] ?? VILLAGE_THEME_DEFAULT;
  vtActive = true;
  vtStageNo = stageNo;
  vtTargets = [];
  vtBusy = false;
  vtTutSig = '';
  const st = vtStory(stageNo);
  const look = VILLAGE_LOOK[stageNo] ?? VILLAGE_LOOK_DEFAULT;
  vtLook = look;
  vtSaveAtmo();
  vtApplyAtmo(look);
  vtBuildBackdrop(look, th, half);
  vtBuildGround(th, half);

  const defs = [
    { kind: 'item',   x: -8.5, z: -4.0, w: 5.6, d: 4.4, h: 3.0, sign: 'どうぐや',   shop: true },
    { kind: 'arms',   x:  8.5, z: -4.0, w: 5.6, d: 4.4, h: 3.0, sign: 'ぶきや',     shop: true },
    { kind: 'houseA', x: -8.5, z:  6.5, w: 4.4, d: 3.6, h: 2.6, sign: st.signA, shop: false },
    { kind: 'houseB', x:  8.5, z:  6.5, w: 4.4, d: 3.6, h: 2.6, sign: st.signB, shop: false },
  ];
  defs.forEach((def, i) => {
    vtBuilding(def.x, def.z, def.w, def.d, def.h, th, def.sign, def.shop);
    const doorZ = def.z + def.d / 2 + 0.9;
    const room = vtInterior(def.kind, i, th, def.x, doorZ + 1.6);
    vtTargets.push({ x: def.x, z: doorZ, r: 1.5, label: `${def.sign}に はいる`, onUse: () => vtGo(room.inX, room.inZ, Math.PI) });
  });

  // 隠し宝箱(ぶきやではなく、どうぐやの裏の木かげ)。おばあさんがヒントをくれる
  vtBarrel(-10.0, -8.2);
  spawnChest(-10.6, -8.9, false, `village-${stageNo}-back`);

  // 子どもNPC(ヒント)と掲示板。セリフはVILLAGE_STORYの表から、クリア後は変わる
  const cleared = vtIsCleared(stageNo);
  spawnVillagerNPC(5.6, 4.6, vtTalk(st.childName, cleared ? st.childClear : st.child));
  const post = new THREE.Group();
  vtBox(post, 0.14, 1.6, 0.14, -0.7, 0.8, 0, 0x5a3e28);
  vtBox(post, 0.14, 1.6, 0.14, 0.7, 0.8, 0, 0x5a3e28);
  vtBox(post, 1.8, 1.0, 0.1, 0, 1.2, 0, 0xd9b36c);
  post.position.set(-2.9, 0, -7.4);
  vtAdd(post);
  obstacles.push({ x: -2.9, z: -7.4, r: 0.9 });
  vtTargets.push({
    x: -2.9, z: -6.6, r: 1.6, label: 'かんばんを よむ',
    onUse: () => {
      vtHideHint();
      if (stageNo === 1) {
        vtUseHarvestFestivalBoard(th, cleared);
        return;
      }
      if (typeof showDialogue === 'function') {
        showDialogue(vtTalk(`${th.name}の かんばん`, [
          '西の「どうぐや」では くすりを、東の「ぶきや」では そうびを うっているよ。',
          'どの家にも 入れるよ。たからばこが ねむっている家も あるとか……？',
          '村の ひろばから 北の ゲートを くぐると、ダンジョンだ。じゅんびは いいかい？',
          cleared ? st.boardClear : st.board,
        ]));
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
  vtBox(basket, 1.0, 0.48, 0.72, 0, 0.34, 0, 0x9a6038);
  vtBox(basket, 1.04, 0.08, 0.08, 0, 0.35, 0.38, 0xd8ad68);
  vtBox(basket, 1.04, 0.08, 0.08, 0, 0.35, -0.38, 0xd8ad68);
  stop.colors.forEach((color, i) => {
    const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), vtMat(color, color));
    fruit.position.set((i - 1) * 0.3, 0.72, i === 1 ? 0 : 0.12);
    basket.add(fruit);
  });
  basket.position.set(x, 0, z);
  vtAdd(basket);
  const obstacle = { x, z, r: 0.55 };
  obstacles.push(obstacle);
  vtTargets.push({
    x, z, r: 1.8, label: `${stop.item}を あつめる`,
    onUse: () => {
      const key = vtFestivalPickupKey(stageNo);
      if (openedChestIds.has(key)) return;
      openedChestIds.add(key);
      basket.visible = false;
      const obstacleIndex = obstacles.indexOf(obstacle);
      if (obstacleIndex >= 0) obstacles.splice(obstacleIndex, 1);
      const saved = typeof saveGame === 'function' ? saveGame(false) : false;
      if (!saved && typeof showToast === 'function') showToast('収穫祭の進みぐあいを セーブできませんでした…');
      const count = vtFestivalCollectedCount();
      if (typeof showToast === 'function') showToast(`${stop.item}を おまつりに届けた！ (${count}/${Object.keys(HARVEST_FESTIVAL_STOPS).length})`);
    },
  });
}

function vtStartHarvestFestival(th: VillageTheme): void {
  if (openedChestIds.has(HARVEST_FESTIVAL_START_KEY)) return;
  openedChestIds.add(HARVEST_FESTIVAL_START_KEY);
  const saved = typeof saveGame === 'function' ? saveGame(false) : false;
  if (!saved && typeof showToast === 'function') showToast('収穫祭の準備を セーブできませんでした…');
  vtAddHarvestBasket(1, th);
  vtFestivalDialogue('おまつり係', [
    '村のみんなで「島の収穫祭」をひらきたいんだ。手伝ってくれる？',
    'ケーキむらの いちご、精霊のさとの しずく、りょうしむらの 海の幸を集めてきてね。',
    '材料かごは、それぞれの村の広場にあるよ。村に入ったら探してみよう！',
    '3つそろったら、このかんばんに戻ってきてね。',
  ]);
}

function vtCompleteHarvestFestival(): void {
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
  const saved = typeof saveGame === 'function' ? saveGame(false) : false;
  if (typeof window.updateCurrencyUI === 'function') window.updateCurrencyUI();
  if (!saved && typeof showToast === 'function') showToast('収穫祭の報酬を セーブできませんでした…');
  const th = VILLAGE_THEMES[1] ?? VILLAGE_THEME_DEFAULT;
  vtBuildHarvestFestivalDecor(th);
  vtFestivalDialogue('おまつり係', [
    '材料がそろった！ 島の収穫祭、かいさいだー！',
    'お礼に 120コインを受け取ってね。広場にも おまつりの飾りをつけたよ！',
  ]);
}

function vtUseHarvestFestivalBoard(th: VillageTheme, cleared: boolean): void {
  if (!cleared) {
    vtFestivalDialogue('かんばん', ['ステージ1をクリアしたら、収穫祭の準備が始まるみたい。']);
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
  vtRestoreAtmo();
  vtResetMaterials();
  vtTutSig = '';
  vtActive = false;
  vtTargets = [];
  vtBusy = false;
  vtShopOpen = false;
  vtHideHint();
  const shop = document.getElementById('village-shop-modal');
  if (shop) shop.style.display = 'none';
  const fade = document.getElementById('village-fade');
  if (fade) fade.style.opacity = '0';
}
window.resetVillageTown = resetVillageTown;
