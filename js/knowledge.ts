/* =========================================================
   knowledge.js — 豆知識バンク
   Excelの内容をもとに、図鑑・セリフ・ロード画面tips用の
   テキストをまとめたデータと、簡易取得ヘルパーを提供する。
========================================================= */

interface KnowledgeEntry {
  id: string;
  category: string;
  target: string;
  title: string;
  content: string;
  usageIdeas: string[];
  format: string;
  // 2026/08/28 追加: content内に答え(target名)がそのまま書かれている項目用の、
  // クイズ専用の言い換え文。学びの回廊のクイズだけこちらを使い、捕獲時セリフ・
  // 図鑑説明では引き続きcontentをそのまま使う(そちらは名前が出ていた方が自然なため)。
  quizQuestion?: string;
}

interface KnowledgeFilter {
  target?: string;
  category?: string;
  usage?: string;
  format?: string;
}

interface QuizQuestion {
  question: string;
  correctAnswer: string;
  correctTitle: string;
  /** 答え合わせのあとに見せる豆知識の本文(2026/10/14 追加。それまでは見出しだけで、学びの中身が伝わっていなかった) */
  correctContent: string;
  options: string[];
}

const KNOWLEDGE_BANK: KnowledgeEntry[] = [
  {
    id: 'choco-bloom',
    category: 'モンスター別',
    target: 'チョコドロップ',
    title: 'ブルーム現象',
    content: 'チョコ表面が白っぽくなるのは、カビではなく温度変化で脂肪や糖が浮き出た現象。食べても問題ない。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'クイズ', // 2026/12/03 追加(co): quizQuestion があり答え漏れなしを確認済みのため出題プールに入れる
    quizQuestion: '表面が白っぽくなるのは、カビではなく温度変化で脂肪や糖が浮き出た現象。食べても問題ない。',
  },
  {
    id: 'cake-cream-weakness',
    category: 'モンスター別',
    target: 'バースデーケーキ王',
    title: '生クリームは一番の弱点',
    content: '丸ごとケーキは豪華に見えるが、生クリームは水分と乳脂肪が多く、実は一番傷みやすい食材。強そうなボスが一番デリケート。',
    usageIdeas: ['図鑑説明'],
    format: '図鑑・セリフのみ',
  },
  {
    id: 'grape-bloom',
    category: 'モンスター別',
    target: 'ぶどう妖精トリオ',
    title: 'ぶどうの白い粉はブルーム',
    content: '表面の白い粉は汚れではなく、ぶどう自身が出す天然のワックス。むしろ付いている方が新鮮な証拠。',
    usageIdeas: ['捕獲時のセリフ'],
    format: 'クイズ', // 2026/12/03 追加(co): quizQuestion があり答え漏れなしを確認済みのため出題プールに入れる
    quizQuestion: '表面につく白い粉は汚れではなく、実自身が出す天然のワックス。むしろ付いている方が新鮮な証拠。',
  },
  {
    id: 'strawberry-no-ripening',
    category: 'モンスター別',
    target: 'いちごタルト姫',
    title: 'いちごは追熟しない',
    content: '収穫した瞬間が一番おいしい状態で、そこから劣化する一方。タルトに乗せる分だけ、新鮮なうちに仕上げるのが鉄則。',
    usageIdeas: ['図鑑説明'],
    format: '図鑑・セリフのみ',
  },
  {
    id: 'strawberry-slime-no-ripening',
    category: 'モンスター別',
    target: 'いちごスライム',
    title: 'いちごは追熟しない',
    content: 'いちごは追熟しない果物の代表格。だから農家さんは色づいたその日その日にこまめに収穫する必要がある。',
    usageIdeas: ['図鑑説明'],
    format: 'クイズ', // 2026/12/03 追加(co): quizQuestion があり答え漏れなしを確認済みのため出題プールに入れる
    quizQuestion: '追熟しない果物の代表格。だから農家さんは色づいたその日その日にこまめに収穫する必要がある。',
  },
  {
    id: 'melon-ripening',
    category: 'モンスター別',
    target: 'マスクメロン将軍',
    title: '丸ごとは長持ち＋追熟',
    content: '皮が天然のバリアになるので、見た目より長持ち。メロンは収穫後も追熟して甘くなる。',
    usageIdeas: ['図鑑説明'],
    format: 'クイズ', // 2026/12/03 追加(co): quizQuestion があり答え漏れなしを確認済みのため出題プールに入れる
    quizQuestion: '皮が天然のバリアになるので、見た目より長持ち。収穫後も追熟して甘くなるタイプの果物。',
  },
  {
    id: 'pineapple-ripening',
    category: 'モンスター別',
    target: 'パイナップル鎧武者',
    title: '丸ごとは長持ち＋収穫後は追熟しない',
    content: '皮が天然のバリアになるので、見た目より長持ち。ただしパイナップルはメロンと違って収穫後は追熟しない(甘くならない)ので、切る前が食べ頃の見極めどき。',
    usageIdeas: ['図鑑説明'],
    format: 'クイズ', // 2026/12/03 追加(co): quizQuestion があり答え漏れなしを確認済みのため出題プールに入れる
    quizQuestion: '皮が天然のバリアになるので、見た目より長持ち。ただし収穫後は追熟しない(甘くならない)ので、切る前が食べ頃の見極めどき。',
  },
  {
    id: 'dango-starch-aging',
    category: 'モンスター別',
    target: 'みたらし団子三兄弟',
    title: 'デンプンの老化',
    content: '串団子は焼き目がついた分だけ乾燥が早く、当日中に食べきるのが基本。硬くなるのは腐るせいではなく、デンプンが古くなるせいだよ。',
    usageIdeas: ['図鑑説明'],
    format: 'クイズ', // 2026/12/03 追加(co): quizQuestion があり答え漏れなしを確認済みのため出題プールに入れる
    quizQuestion: '焼き目がついた分だけ乾燥が早く、当日中に食べきるのが基本。硬くなるのは腐るせいではなく、デンプンが古くなるせいだよ。',
  },
  {
    id: 'dango-starch-aging-2',
    category: 'モンスター別',
    target: '大福おばけ',
    title: 'デンプンの老化',
    content: '大福はあんこの水分がお餅側へじわじわ移るため、時間がたつほど餅が乾いて硬くなる。これも腐るせいではなく、デンプンが古くなるせいだよ。',
    usageIdeas: ['図鑑説明'],
    format: 'クイズ', // 2026/12/03 追加(co): quizQuestion があり答え漏れなしを確認済みのため出題プールに入れる
    quizQuestion: '包んだあんこの水分が皮側へじわじわ移るため、時間がたつほど皮が乾いて硬くなる。これも腐るせいではなく、デンプンが古くなるせいだよ。',
  },
  {
    id: 'donut-oxidation',
    category: 'モンスター別',
    target: 'ドーナツリング',
    title: '酸化が正体',
    content: '揚げ菓子がまずくなるのは腐るというより、揚げ油が酸化するため。',
    usageIdeas: ['図鑑説明'],
    format: 'わざ名',
  },
  {
    id: 'yokan-survival',
    category: 'モンスター別',
    target: '羊羹将軍',
    title: '登山の非常食',
    content: '羊羹は実際に登山の非常食に使われるほど保存性が高い。地味だが最強の生存力。',
    usageIdeas: ['図鑑説明'],
    format: 'クイズ', // 2026/12/03 追加(co): quizQuestion があり答え漏れなしを確認済みのため出題プールに入れる
    quizQuestion: '実際に登山の非常食に使われるほど保存性が高い和菓子。地味だが最強の生存力。',
  },
  {
    id: 'matcha-pairing',
    category: 'モンスター別',
    target: '抹茶ロール',
    title: '素材と組み合わせの落差',
    content: '抹茶の粉自体は保存が効くが、生クリームと合わさった瞬間に傷みやすくなる。',
    usageIdeas: ['図鑑説明'],
    format: '図鑑・セリフのみ',
  },
  {
    id: 'blue-fish-histamine',
    category: '個別食材',
    target: '青魚(アジ・サバなど)',
    title: 'ヒスタミンは焼いても消えない',
    content: '常温に置いた青魚はヒスタミンが増える。ヒスタミンは加熱しても壊れないので、「焼けば安全」とは限らない。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '常温に置くとヒスタミンが増える魚のなかま。ヒスタミンは加熱しても壊れないので、「焼けば安全」とは限らないよ。',
  },
  {
    id: 'vibrio-seafood',
    category: '個別食材',
    target: '腸炎ビブリオ',
    title: '夏の魚介の食中毒の定番',
    content: '海水にすむ菌で、夏の生の魚介が原因になりやすいよ。増えるのがとても速いけど、真水や低温には弱いから、魚は釣ったらすぐ冷やして洗おう。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '海水にすむ食中毒の原因菌で、夏の生の魚介が原因になりやすい。増える速さがとても速いが、真水や低温には弱い。',
  },
  {
    id: 'fridge-slowdown',
    category: '冷蔵庫',
    target: '冷蔵庫全般',
    title: '冷蔵は殺菌でなく減速',
    content: '冷蔵庫は菌を殺しているのではなく、増える速度を遅らせているだけ。「入れれば安心」は半分だけ正解。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '菌を殺しているのではなく、増える速度を遅らせているだけ。「入れれば安心」は半分だけ正解。',
  },
  {
    id: 'freezer-burn',
    category: '冷蔵庫',
    target: '冷凍庫',
    title: '冷凍焼けは腐るのとはちがう',
    content: '-18℃以下では菌はほぼ動かなくなるよ。でも乾燥や酸化で味が落ちる「冷凍焼け」は起こるよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '-18℃以下で、菌の動きがほぼ止まる庫内。でも乾燥や酸化による味の落ち（いわゆる「焼け」）までは防げない場所。',
  },
  {
    id: 'door-pocket',
    category: '冷蔵庫',
    target: 'ドアポケット',
    title: '庫内で一番不安定な場所',
    content: '開閉のたび外気が入るため、ドアポケットは温度が不安定。卵を入れがちだが実は向いていない。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '開閉のたび外気が入るため、庫内で一番温度が不安定な場所。卵を入れがちだが実は向いていない。',
  },
  {
    id: 'vegetable-drawer',
    category: '冷蔵庫',
    target: '野菜室',
    title: 'あえて高湿度に設計',
    content: '野菜は乾燥に弱いから、野菜室は冷蔵室より湿気を多めにしているよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '乾燥に弱い食材のため、他の場所より湿気を多めにしている庫内の収納スペース。',
  },
  {
    id: 'banana-tomato-potato',
    category: '冷蔵庫',
    target: 'バナナ・トマト・じゃがいも',
    title: '冷やしすぎ厳禁な食材',
    content: '熱帯・亜熱帯の食材は冷やしすぎると傷むよ。バナナの皮が黒くなるのはこのせいだよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '熱帯・亜熱帯の食材は冷やしすぎると傷むよ。皮が黒く変色する食材もこのグループ。',
  },
  {
    id: 'expiration-safety',
    category: '期限の仕組み',
    target: '消費期限/賞味期限',
    title: '安全の期限とおいしさの期限',
    content: '消費期限は安全に食べられる期限で、賞味期限はおいしく食べられる期限。',
    usageIdeas: ['どうぐや店員のセリフ', '説明UI'],
    format: 'クイズ',
    quizQuestion: 'その食品を「安全に食べられるか」と「おいしく食べられるか」で、意味も呼び名も違う2種類の期限表示。',
  },
  {
    id: 'expiration-unsealed',
    category: '期限の仕組み',
    target: '消費期限/賞味期限',
    title: '未開封が前提',
    content: 'どちらの期限も未開封・正しい保存方法が前提。開封したら期限に関わらず早めに食べる必要がある。',
    usageIdeas: ['どうぐや店員のセリフ'],
    format: 'クイズ',
    quizQuestion: 'どちらも未開封・正しく保存していることが前提の数字。開封したら期限に関係なく早めに食べる必要がある、2種類の期限表示。',
  },
  {
    id: 'best-before-margin',
    category: '期限の仕組み',
    target: '賞味期限',
    title: '短めに決められた数字',
    content: '賞味期限は、メーカーの検査結果よりさらに短めに決められていることが多いよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: 'メーカーの検査結果より、さらに短めに決められていることが多い数字。',
  },
  {
    id: 'salt-pickling',
    category: '保存技術',
    target: '塩漬け',
    title: '塩で水分を抜いて長持ち',
    content: '梅干し・塩鮭・塩辛が長持ちするのは、塩が食材の水分を外に出して、菌が生きられなくなるからだよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'わざ名',
  },
  {
    id: 'vinegar-pickling',
    category: '保存技術',
    target: '酢漬け',
    title: '酢の酸っぱさで菌を防ぐ',
    content: 'ピクルスや南蛮漬けは、酢の酸っぱさで菌が生きにくくなっているよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'わざ名',
  },
  {
    id: 'drying',
    category: '保存技術',
    target: '乾燥',
    title: '水分を抜いて長持ち',
    content: '干し柿やドライフルーツは、水分を抜いて長持ちさせているよ。どの保存法も、水分を減らすのがポイントだよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'わざ名',
  },
  {
    id: 'fermentation-same-process',
    category: '発酵と腐敗',
    target: '発酵体システム全体',
    title: '発酵と腐敗は同じ現象',
    content: '発酵も腐敗も、微生物が食べ物を分解しているのは同じこと。人にとって都合がいいものを発酵、悪いものを腐敗と呼んでいるよ。',
    usageIdeas: ['発酵体の説明テキストの根拠'],
    format: 'クイズ',
    quizQuestion: '微生物が食べ物を分解しているのは同じこと。人にとって都合がいいか悪いかで呼び方が変わる、発酵と腐敗のしくみ。',
  },
  {
    id: 'food-loss-scale',
    category: '食品ロス',
    target: '日本の食品ロス',
    title: '日本の食品ロスの規模',
    content: '日本の食品ロスは年間約464万トン(令和5年度・最新の公式推計)。国民一人当たり毎日お茶碗一杯分のご飯を捨てている計算とされる。',
    usageIdeas: ['卒制プレゼン', 'エンディング等の一言'],
    format: '図鑑・セリフのみ',
  },
  {
    id: 'food-loss-third-rule',
    category: '食品ロス',
    target: '3分の1ルール',
    title: '3分の1ルール',
    content: '製造日から賞味期限までを3つに分け、最初の3分の1を過ぎたら入荷せず、次の3分の1で店頭から撤去する、日本独自の厳しい決まりだよ。',
    usageIdeas: ['どうぐや店員のセリフ'],
    format: 'クイズ',
    quizQuestion: '製造日から期限までを3つに分け、最初の区切りを過ぎたら入荷させず、次の区切りで店頭から撤去する、日本独自の厳しい決まり。',
  },
  {
    id: 'honey-never-rots',
    category: '個別食材',
    target: 'はちみつ',
    title: 'ほぼ腐らない食品の代表',
    content: '水分が少なく弱い酸性のため、菌が増えられないよ。古代エジプトの墓から見つかったはちみつが今でも食べられる話もあるよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '水分が少なく弱い酸性のため菌が増えられない、ほぼ腐らない食品の代表。古代エジプトの墓から見つかったものが今でも食べられる話もある。',
  },
  {
    id: 'salt-sugar-never-rots',
    category: '個別食材',
    target: '塩・砂糖',
    title: '賞味期限がほぼない',
    content: '水分がほとんどないので、菌が増えられないからだよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '水分がほとんどないので菌が増えられず、賞味期限がほぼないとされる調味料のなかま。',
  },
  {
    id: 'rice-deteriorates',
    category: '個別食材',
    target: 'お米',
    title: '精米後から劣化する生鮮食品',
    content: '精米した瞬間から酸化が始まり、精米後2週間〜1ヶ月がおいしさのピークとされる。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: 'ある工程を経た瞬間から酸化が始まり、そこから2週間〜1ヶ月がおいしさのピークとされる生鮮食品。',
  },
  {
    id: 'egg-expiration',
    category: '個別食材',
    target: '卵',
    title: '期限は生食の安全基準',
    content: '賞味期限は「生で安全に食べられる期限」。加熱すればそれを過ぎても食べられることが多く、生食文化自体が日本特有。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '賞味期限が「生で安全に食べられる期限」として設定されている、生食文化が特に発達した日本ならではの食材。',
  },
  {
    id: 'nutrition-iron-deficiency-anemia',
    category: '栄養のまめ知識',
    target: '鉄欠乏性貧血',
    title: '鉄は血液の材料のひとつ',
    content: '鉄は血をつくる材料のひとつ。不足が続くと鉄欠乏性貧血につながることがあるけど、ゲームの「ミネラル」は鉄だけじゃないよ。',
    usageIdeas: ['ロード画面tips', '学習の回廊'],
    format: 'クイズ',
    quizQuestion: '血をつくる材料のひとつ。不足が続くと起こることがある貧血の名前は？',
  },
  {
    id: 'nutrition-vitamin-c-scurvy',
    category: '栄養のまめ知識',
    target: '壊血病',
    title: 'ビタミンC不足で起こる病気',
    content: 'ビタミンCが長く足りないと、壊血病になることがあるよ。歯ぐきが腫れたり傷が治りにくくなるけど、ゲームの「ビタミン」はビタミンCだけじゃないよ。',
    usageIdeas: ['ロード画面tips', '学習の回廊'],
    format: 'クイズ',
    quizQuestion: '重い不足が長く続くと、歯ぐきの腫れや出血、傷の治りにくさが起こることがある病気の名前は？',
  },
  {
    id: 'nutrition-vitamin-d-rickets',
    category: '栄養のまめ知識',
    target: 'ビタミンD欠乏性くる病',
    title: '骨にはカルシウムだけでなくビタミンDも関わる',
    content: 'ビタミンDはカルシウムの吸収を助けるよ。不足が続くと、子どもではくる病、大人では骨軟化症になるけど、ゲームの栄養だけで病気は決められないよ。',
    usageIdeas: ['ロード画面tips', '学習の回廊'],
    format: 'クイズ',
    quizQuestion: 'カルシウムやリンの吸収を助けて、骨を丈夫にするよ。不足が続くと、子どもの骨が曲がってしまうことがある病気の名前は？',
  },
  // ── 以下、追加54エントリ ──────────────────────────────────────────
  // お菓子・和菓子・その他
  {
    id: 'mushroom-mori-no-nushi',
    category: 'モンスター別',
    target: 'もりのぬし',
    title: 'キノコのうま味はグアニル酸！',
    content: 'キノコのうま味はグアニル酸という成分で、乾燥させるとさらに増えるよ。干ししいたけは水でゆっくり戻すとだしがしっかり出て、料理がおいしくなるよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'taiyaki-ninja',
    category: 'モンスター別',
    target: 'たい焼き忍者',
    title: 'あんこは小豆の栄養たっぷり！',
    content: '小豆はたんぱく質や食物繊維、鉄分が豊富な健康食材。たい焼きは焼きたてが一番おいしく、冷めたらトースターで温め直すとパリッと復活する。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'kani-man',
    category: 'モンスター別',
    target: 'カニマン',
    title: 'カニは低カロリー高たんぱく！',
    content: 'カニは脂肪が少なく、高たんぱくで低カロリーな食材だよ。ゆでると赤くなるのは、アスタキサンチンという色素が変化するからだよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'kegani-man',
    category: 'モンスター別',
    target: 'ケガ二マン',
    title: '毛ガニは身がぎっしり！',
    content: '毛ガニは身が締まっていて甘みが強く、みそが濃いのが特徴だよ。旬は春（北海道産）で、蒸すとうま味が逃げにくいよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'water-spray-bunsin',
    category: 'モンスター別',
    target: '水しぶきの分身',
    title: '水は体の約60%を占める！',
    content: '人間の体のおよそ60%は水だよ。汗をかいたり暑い日は、少しずつ何度も水分をとるのが大切だよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'ocean-spirit',
    category: 'モンスター別',
    target: '海の精霊',
    title: '塩分と水分はセットで大事！',
    content: '汗をかくと塩分も一緒に失われるよ。水だけ飲みすぎると体の塩分が薄まってしまうから、スポーツのあとは塩分もとろう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  // 海鮮系
  {
    id: 'sake-nigiri-boya',
    category: 'モンスター別',
    target: 'さけにぎり坊や',
    title: '鮭のピンク色はアスタキサンチン！',
    content: '鮭の赤みはアスタキサンチンという色素で、体を守る働きがあるよ。切り身は冷蔵で2〜3日、長く置くなら冷凍にしよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'takoyaki-bomber',
    category: 'モンスター別',
    target: 'たこやきボンバー',
    title: 'タコは低カロリーで高たんぱく！',
    content: 'タコは脂質がほとんどなく、高たんぱく低カロリーな食材だよ。たこ焼きは作りたてが一番おいしく、冷めたらフライパンで焼き直すとカリッと復活するよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'maguro-hitokiri',
    category: 'モンスター別',
    target: 'まぐろ一太刀',
    title: 'マグロの赤い色はミオグロビン！',
    content: 'マグロの赤い色はミオグロビンという色素で、空気に触れると茶色くなるけど腐っているわけじゃないよ。さくのまま冷蔵して、食べる直前に切るとおいしさが保てるよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'ebi-fry-heishi',
    category: 'モンスター別',
    target: 'えびフライ兵士',
    title: 'エビはアスタキサンチンで赤くなる！',
    content: 'エビは生きているとき青灰色で、加熱するとアスタキサンチンという色素が出て赤くなるよ。鮮度が落ちると頭から黒くなるから、黒ずみのないものを選んで、冷蔵で早めに使い切ろう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'ikura-taigun',
    category: 'モンスター別',
    target: 'いくらの大群',
    title: 'いくらはさけの卵！DHAたっぷり！',
    content: 'いくらは鮭の卵で、DHAやEPAなど体にいい脂肪が豊富だよ。醤油漬けは冷蔵で3〜5日、長く置くなら冷凍して、解凍は冷蔵庫でゆっくりしよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'uni-daio',
    category: 'モンスター別',
    target: 'うに大王',
    title: 'ウニは栄養豊富な海のめぐみ！',
    content: 'ウニにはビタミンA・B12・葉酸・亜鉛など、たくさんの栄養が含まれているよ。生ウニは鮮度が命で、常温に置くと数時間で味が落ちるから、買ったらすぐ食べるか冷蔵しよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  // 肉料理系
  {
    id: 'hamburg-kozo',
    category: 'モンスター別',
    target: 'ハンバーグ小僧',
    title: 'ひき肉は傷みやすいから注意！',
    content: 'ひき肉は菌が増えやすいので、かたまり肉より傷みやすいよ。買った日か翌日には使い切るか、すぐ冷凍して、焼くときは中まで火を通そう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'gyoza-ninja',
    category: 'モンスター別',
    target: 'ぎょうざ忍者',
    title: '餃子は作り置きできる便利食！',
    content: '包んだ餃子は、くっつかないように冷凍すれば1か月保存できるよ。ニラ・にんにくは、疲れをとるビタミンB1の吸収を助ける働きがあるよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'karaage-bancho',
    category: 'モンスター別',
    target: 'からあげ番長',
    title: '揚げた油は酸化が大敵！',
    content: '唐揚げがおいしくなくなるのは、鶏肉が腐るより先に、衣の油が古くなるのが原因のひとつだよ。揚げたてが一番おいしく、保存するなら冷蔵で翌日中、温め直しはオーブントースターでね。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'sausage-udeguruguru',
    category: 'モンスター別',
    target: 'うでぐるぐるソーセージ',
    title: 'ソーセージは加工で長持ち！',
    content: 'ソーセージは塩漬け・乾燥・燻製などの加工でそのままの肉より保存性が高い。開封後は空気に触れないようラップで包んで冷蔵保存し、3〜4日で食べ切ろう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'shabu-yurari',
    category: 'モンスター別',
    target: 'しゃぶしゃぶゆらり',
    title: 'しゃぶしゃぶは薄切りだからこそ！',
    content: 'しゃぶしゃぶは薄切り肉を短時間で火を通す調理法。しゃぶしゃぶの湯は沸騰させず80〜85℃くらいに保つのがコツで、肉がかたくならずうま味も逃げにくい。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'steak-magma-oh',
    category: 'モンスター別',
    target: '溶岩ステーキ王',
    title: '焼き加減でうま味が変わる！',
    content: 'ステーキは焼く前に冷蔵庫から出して常温に戻すと、中までまんべんなく火が入りやすいよ。焼いたあと少し休ませると、切ったときに肉汁が逃げにくいよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  // パン・洋菓子系
  {
    id: 'croissant-kurukuru',
    category: 'モンスター別',
    target: 'くるくるクロワッサン',
    title: 'バター層が命のパン！',
    content: 'クロワッサンはバター生地を何層にも折り重ねて作るため、バターが多い分傷みやすい。購入したその日〜翌日に食べるのが基本で、保存するならラップで包んで冷凍しよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'melon-pan-boya',
    category: 'モンスター別',
    target: 'メロンパンぼうや',
    title: 'クッキー生地がサクサクの秘密！',
    content: 'メロンパンのサクサクした外皮はクッキー生地でできているよ。焼きたてが一番サクサクで、時間がたつと湿気を吸って柔らかくなるから、食べる前にオーブントースターで少し温めると復活するよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'anpan-jizo',
    category: 'モンスター別',
    target: 'あんぱん地蔵',
    title: 'あんこは砂糖で長持ち！',
    content: 'あんこは砂糖がたくさん入っているおかげで、菌が増えにくいよ。でもパン生地は傷みやすいから、あんぱんは買ってから2〜3日以内に食べよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'baguette-kuishimbo',
    category: 'モンスター別',
    target: 'くいしんぼうバゲット',
    title: 'バゲットはすぐ固くなる！',
    content: 'バゲットはシンプルな材料（小麦・塩・水・酵母のみ）なので、翌日には固くなりやすい。固くなったらフランストースト（卵液に浸して焼く）にするのがおすすめのリメイク方法。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'pretzel-kishi',
    category: 'モンスター別',
    target: 'プレッツェルの騎士',
    title: 'アルカリ液が独特の焼き色の秘密！',
    content: 'プレッツェルは、焼く前に表面をアルカリ液で処理するから、あの濃い茶色とモチモチ感が生まれるよ。ドイツの伝統的なパンで、塩をたっぷりかけるのが本場流だよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'french-bread-shogun',
    category: 'モンスター別',
    target: '大あくびフランスパン将軍',
    title: 'フランスパンは老化が速い！',
    content: 'フランスパンは油が入らないシンプルな配合だから、すぐ固くなりやすいよ。常温なら当日〜翌日中が食べごろで、長持ちさせるならスライスして冷凍し、凍ったままトーストしよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  // カニ系ボス
  {
    id: 'kani-miso-captain1',
    category: 'モンスター別',
    target: 'カニ衛兵隊長・壱',
    title: 'カニみそは肝膵臓のこと！',
    content: 'カニみそは脳みそではなく、肝臓とすい臓が合わさったような臓器で、うま味と栄養がぎゅっと詰まっているよ。生の内臓は傷みやすいから、必ず加熱してから食べよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'kani-shell-captain2',
    category: 'モンスター別',
    target: 'カニ衛兵隊長・弐',
    title: 'カニの甲殻はキチン質！',
    content: 'カニの殻はキチン質という食物繊維の一種でできていて、腸の働きを助けるよ。殻ごと出汁をとると濃いうまみスープになるよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'kani-region-captain3',
    category: 'モンスター別',
    target: 'カニ衛兵隊長・参',
    title: 'カニは産地と旬が大切！',
    content: 'ズワイガニの旬は冬（11〜3月）、タラバガニは春と秋が旬で、産地によってブランド名（越前ガニ・松葉ガニなど）がちがうよ。旬以外は冷凍品が多く、解凍は冷蔵庫でゆっくりしよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'taraba-kani-lord',
    category: 'モンスター別',
    target: 'カニロード',
    title: 'タラバガニは実はヤドカリの仲間！',
    content: 'タラバガニは実はカニではなくヤドカリに近い仲間で、あしが10本に見えて実は8本だよ。身が大きくプリプリで、生のものは鮮度が落ちやすいから早めに加熱しよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  // ボス系
  {
    id: 'onigiri-lord',
    category: 'モンスター別',
    target: 'おにぎりロード',
    title: 'おにぎりは素手で握らないで！',
    content: 'おにぎりを素手で握ると手の菌がつくことがあるから、ラップや使い捨て手袋を使うと食中毒予防になるよ。具を中に入れれば長持ちし、海苔は食べる直前に巻くとパリッとするよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'maron-rider',
    category: 'モンスター別',
    target: 'マロンライダー',
    title: '栗は冷蔵庫で甘くなる！',
    content: '栗は冷蔵（0〜3℃）で2〜4週間置くと、デンプンが糖に変わって甘みが増すよ。旬は9〜11月で、茹で栗や焼き栗にすれば食物繊維やビタミンCも摂れるよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'kuromitsu-memory',
    category: 'モンスター別',
    target: 'ダークモンブラン',
    title: 'モンブランは山の名前！',
    content: 'モンブランは山の名前で、栗のクリームを山に見立てたケーキだよ。栗にはビタミンCが多く、加熱しても壊れにくいんだ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  // イベントステージ敵（冷凍・期限切れ系）
  {
    id: 'kakigori-sei',
    category: 'モンスター別',
    target: 'いちごかき氷の精',
    title: '氷は衛生的に作ることが大切！',
    content: 'かき氷の氷は清潔な水から作ることが大切だよ。いちごシロップは開封後、冷蔵で1か月以内が目安で、糖分が多くて腐りにくいけど雑菌が入ると風味が変わるから、清潔なスプーンで使おう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'softcream-slime',
    category: 'モンスター別',
    target: 'ソフトクリームスライム',
    title: 'ソフトクリームはすぐ溶けるから注意！',
    content: 'ソフトクリームは乳製品に空気を入れながら冷やしたもので、−5〜−7℃で出されるよ。常温に置くと菌が増えやすいから、溶けたら食べないようにしよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'hoshigaki-golem',
    category: 'モンスター別',
    target: '干し柿ゴーレム',
    title: '干し柿の白い粉は糖分の結晶！',
    content: '干し柿の表面の白い粉は、カビではなく柿の糖分が固まったもので、むしろよく乾燥できた証拠だよ。冷暗所か冷蔵で保存して、開封後はラップに包んで乾燥を防ごう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'surume-n',
    category: 'モンスター別',
    target: 'するめん',
    title: 'するめはイカを乾燥させた長持ち食品！',
    content: 'するめはイカを丸ごと干した乾物で、水分を抜くことで長持ちするよ。たんぱく質・タウリンが豊富で、開封後は湿気を吸って柔らかくなりやすいから密閉容器で保存しよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'annin-tofu-sei',
    category: 'モンスター別',
    target: '杏仁豆腐の精',
    title: '杏仁豆腐の香りはアーモンド！',
    content: '杏仁豆腐のあの香りは杏（あんず）の種の仁（じん）から来ているが、現在はアーモンドエッセンスで代用されることが多い。寒天やゼラチンで固めた冷菓で、冷蔵で2〜3日以内に食べよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'shaomai-bomb',
    category: 'モンスター別',
    target: '小籠包ボム',
    title: '小籠包のスープは肉のゼラチン！',
    content: '小籠包の中のスープは、豚肉と豚皮を煮詰めて冷やし固めた肉だしで、加熱すると溶けてジュワッと広がるよ。蒸したてが一番おいしく、冷めたら蒸し直して、生の状態は冷蔵で当日中に使おう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'ryunohige-ame-sei',
    category: 'モンスター別',
    target: '龍のひげ飴の精',
    title: '龍のひげ飴は砂糖を引き伸ばした繊細な菓子！',
    content: '龍のひげ飴（竜の髭飴）は砂糖を何千本もの細い糸に引き伸ばして作る中国伝統のお菓子。空気中の湿気を吸うとすぐ溶けてしまうため、乾燥した環境での保存が必要。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'koji-sei',
    category: 'モンスター別',
    target: '麹の精',
    title: '麹は発酵食品の土台！',
    content: '麹はカビの一種を米・麦・大豆に生やしたものだよ。味噌・醤油・日本酒・みりんは、ほとんど麹で作られているよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'kabi-pan-pirate',
    category: 'モンスター別',
    target: 'カビパン海賊',
    title: 'パンのカビは表面だけじゃない！',
    content: 'パンにカビが少しでも生えたら、その部分だけ取ってもカビは中まで広がっていることが多いよ。カビの毒は加熱しても完全には消えないから、見つけたらすぐに袋ごと捨てよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'kabi-mikan-hoshi',
    category: 'モンスター別',
    target: 'カビみかん砲手',
    title: 'みかん1個のカビが箱全体に広がる！',
    content: 'みかんのカビは目に見えない粒で広がり、1個が腐るとほかのみかんにもうつりやすいよ。箱でもらったらすぐ広げて風通しのよい場所に置き、傷があるものから先に食べよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'kabi-ham-watch',
    category: 'モンスター別',
    target: 'カビハム見張り',
    title: 'ハムのカビは塩分が低い部分から！',
    content: 'ハムは塩漬けと加熱で長持ちするけど、切り口など塩分の薄い部分にカビが生えやすいよ。開封後は切り口をラップで密封して冷蔵して、白い斑点が塩の結晶のこともあるけど、判断に迷ったら食べないでね。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'kabi-captain',
    category: 'モンスター別',
    target: 'カビカビ船長',
    title: 'カビの毒は加熱でも消えない！',
    content: 'カビの毒は100℃以上で加熱しても消えにくいものが多く、「焼けば大丈夫」は大まちがいだよ。食品にカビが生えたら迷わず捨てて、容器も洗って清潔にしよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'blue-cheese-sei',
    category: 'モンスター別',
    target: 'ブルーチーズの精',
    title: 'ブルーチーズのカビは安全な青カビ！',
    content: 'ブルーチーズの青いすじはペニシリウムというカビで、食品用に選ばれた安全な種類だよ。強い風味が特徴で栄養豊富だけど、カビアレルギーの人は注意して、開封後は冷蔵で早めに食べよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'kankoku-canned-soldier',
    category: 'モンスター別',
    target: '期限切れ缶づめ兵',
    title: '缶詰の期限は「おいしさの目安」！',
    content: '缶詰の賞味期限は、未開封・常温保存が前提のおいしさの目安だよ。缶が外気や菌を入れないから期限を過ぎても腐りにくいけど、膨らんでいたり錆びていたら食べないで、開封後は別容器に移して冷蔵しよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'bento-expired-soldier',
    category: 'モンスター別',
    target: '期限切れおべんとう兵',
    title: 'お弁当は4時間以内に食べよう！',
    content: 'お弁当は作ってから4時間以内に食べるのが食中毒予防の目安で、夏場は保冷剤を使おう。ごはんや肉・卵は中まで十分に加熱して、完全に冷ましてから蓋をしよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'egg-expired-soldier',
    category: 'モンスター別',
    target: '期限切れ卵兵',
    title: '卵の期限は生食の安全期限！',
    content: '卵の賞味期限は「生で安全に食べられる期限」だよ。期限が過ぎた卵は加熱調理に使えば問題ない場合が多いけど、割ったときに変なにおいがしたら捨てて、冷蔵では尖った方を下にすると新鮮さが長持ちするよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'tanadashi-colonel',
    category: 'モンスター別',
    target: 'たな卸し大佐',
    title: '食品は先入れ先出しが鉄則！',
    content: '先に買ったものを手前・上に置き、新しいものを奥・下に置く「先入れ先出し」を守ろう。冷蔵庫でも同じルールを守ると、期限切れを防いで食品ロスをぐっと減らせるよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'umeboshi-sei',
    category: 'モンスター別',
    target: '梅干しの精',
    title: '梅干しは塩分で何年も保つ！',
    content: '昔ながらの塩分18〜20%の梅干しは、塩の力で水分が少なく、常温で数年間保存できるよ。クエン酸が疲労回復を助け、菌を防ぐ働きもあるけど、減塩梅干しは保存期間が短いから早めに食べよう。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  // 未分類ボス
  {
    id: 'keen-to-hime',
    category: 'モンスター別',
    target: 'キーンとひめ',
    title: 'アイスクリーム頭痛は冷たさの反応！',
    content: 'アイスを急いで食べると頭が痛くなるのは、冷たさに体がびっくりして血流を増やすからだよ。ゆっくり食べると起こりにくいよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'koya-tofu-shogun',
    category: 'モンスター別',
    target: '高野豆腐将軍',
    title: '高野豆腐は冷凍・乾燥した保存食！',
    content: '高野豆腐（凍り豆腐）は豆腐を凍らせて乾燥させた長期保存食で、たんぱく質・カルシウム・鉄分が豊富だよ。スポンジ状になった組織がだしをよく吸うから煮物に最適で、常温で数か月保存できるよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'staphylococcus-king',
    category: 'モンスター別',
    target: 'ベタベタ菌王',
    title: '黄色ブドウ球菌は手の常在菌！',
    content: '黄色ブドウ球菌は健康な人の手にいる菌で、素手で食品を触ると菌がうつって毒を出し、食中毒を起こすことがあるよ。毒は加熱しても消えないから、調理前の手洗いが大切だよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'ecoli-king',
    category: 'モンスター別',
    target: 'ぷくぷく菌王',
    title: '大腸菌は腸にいる菌のほとんどは無害！',
    content: '大腸菌のほとんどは無害だけど、O157などの種類は少量でも食中毒を起こすよ。75℃以上で1分以上加熱すれば防げるよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    id: 'campylobacter-king',
    category: 'モンスター別',
    target: 'のこりび菌王',
    title: 'カンピロバクターは鶏肉の生焼けに注意！',
    content: 'カンピロバクターは鶏の腸にいる食中毒の菌で、鶏肉の生焼けや生食が原因になりやすいよ。少量でも腹痛や下痢になることがあるから、75℃以上で1分以上しっかり火を通せば防げるよ。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'キャラ',
  },
  {
    // 2026/12/04 追加(イベント連動): 畑の限定作物「星くずメロン」の豆知識。
    // 収穫時に getMonsterKnowledgeLine('星くずメロン', 'dex') で表示され、
    // 栄養のまめ知識(getNutritionKnowledgeEntries)にも混ざる。
    id: 'nutrition-stardust-melon',
    category: '栄養のまめ知識',
    target: '星くずメロン',
    title: 'メロンは水分とカリウムが豊富',
    content: 'メロンは水分がとても多く、ミネラルのカリウムが豊富で、体の中の余分な塩分を外へ出す手助けをするよ。甘さのもとの糖分は炭水化物で、エネルギーのもとになる。',
    usageIdeas: ['図鑑説明', 'ロード画面tips', '学習の回廊'],
    format: '図鑑・セリフのみ',
  },
];

function getKnowledgeEntries(filters: KnowledgeFilter = {}): KnowledgeEntry[] {
  return KNOWLEDGE_BANK.filter((entry) => {
    if (filters.target && entry.target !== filters.target) return false;
    if (filters.category && entry.category !== filters.category) return false;
    if (filters.usage && !entry.usageIdeas.includes(filters.usage)) return false;
    if (filters.format && entry.format !== filters.format) return false;
    return true;
  });
}

function pickKnowledgeEntry(filters: KnowledgeFilter = {}): KnowledgeEntry | null {
  const entries = getKnowledgeEntries(filters);
  if (!entries.length) return null;
  return entries[Math.floor(Math.random() * entries.length)] ?? null;
}

function getMonsterKnowledgeEntries(monsterName: string): KnowledgeEntry[] {
  if (!monsterName) return [];
  return getKnowledgeEntries({ target: monsterName });
}

/** 栄養の小分類を扱う学習用エントリ。ゲーム内の5分類や診断処理とは分離する。 */
function getNutritionKnowledgeEntries(): KnowledgeEntry[] {
  return getKnowledgeEntries({ category: '栄養のまめ知識' });
}

function getMonsterKnowledgeLine(monsterName: string, mode: 'capture' | 'dex' = 'capture'): string | null {
  const entries = getMonsterKnowledgeEntries(monsterName);
  if (!entries.length) return null;
  const preferred = entries.find((entry) => entry.usageIdeas.includes(mode === 'capture' ? '捕獲時のセリフ' : '図鑑説明')) || entries[0]!;
  return `豆知識: ${preferred.title}。${preferred.content}`;
}

function getLoadingTip(): KnowledgeEntry | null {
  return pickKnowledgeEntry({ usage: 'ロード画面tips' });
}

/**
 * 豆知識の門(そうびガチャのクイズゲート)用に、ランダムな4択クイズを1問作る。
 * (2026/08/03 追加) 「この説明は何についての話？」形式:
 * 既存の豆知識バンクのcontentを問題文として見せ、targetを4択で当ててもらう。
 * 新しいクイズ専用データを別途用意しなくても、既存の豆知識バンクだけで成立する。
 */
function getRandomQuizQuestion(excludeTitles: Set<string> | null = null): QuizQuestion | null {
  // 2026/09/08 修正: format(用途の区別)を見ずにtarget/contentがあるだけで全項目を
  // クイズ対象にしていたため、「図鑑・セリフのみ」指定(答えを隠す配慮がされていない
  // 文章)の項目までクイズに出てしまい、選択肢の答えが問題文にそのまま書かれている
  // ケースがあった(例: food-loss-scale)。format === 'クイズ'の項目だけに絞る。
  const pool = KNOWLEDGE_BANK.filter(e => e.target && e.content && e.format === 'クイズ');
  const filteredPool = excludeTitles && excludeTitles.size > 0
    ? pool.filter(e => !excludeTitles.has(e.title))
    : pool;
  if (filteredPool.length < 4) return null;

  const correct = filteredPool[Math.floor(Math.random() * filteredPool.length)]!;
  const otherTargets = [...new Set(filteredPool.filter(e => e.target !== correct.target).map(e => e.target))];
  // シャッフルして先頭3つをまちがい選択肢にする
  for (let i = otherTargets.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [otherTargets[i], otherTargets[j]] = [otherTargets[j]!, otherTargets[i]!];
  }
  const distractors = otherTargets.slice(0, 3);
  if (distractors.length < 3) return null; // 候補が足りない場合はクイズなし(呼び出し側でフォールバック)

  const options = [correct.target, ...distractors];
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j]!, options[i]!];
  }

  return {
    question: correct.quizQuestion || correct.content,
    correctAnswer: correct.target,
    correctTitle: correct.title,
    correctContent: correct.content,
    options,
  };
}

window.KNOWLEDGE_BANK = KNOWLEDGE_BANK;
window.getKnowledgeEntries = getKnowledgeEntries;
window.pickKnowledgeEntry = pickKnowledgeEntry;
window.getMonsterKnowledgeEntries = getMonsterKnowledgeEntries;
window.getNutritionKnowledgeEntries = getNutritionKnowledgeEntries;
window.getMonsterKnowledgeLine = getMonsterKnowledgeLine;
window.getLoadingTip = getLoadingTip;
window.getRandomQuizQuestion = getRandomQuizQuestion;
