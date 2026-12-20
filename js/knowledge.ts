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
  // 2026/12/09 追加: クイズの答えは現実の食べ物・食材・栄養・保存の言葉だけを使う。
  // target は図鑑・捕獲セリフの照合キー(ゲームのキャラ名のことがある)なので、
  // クイズの正解表示と選択肢には必ずこちらを使う。ゲームのキャラ名は出題しない。
  quizAnswer?: string;
  // 2026/12/09 追加: 正解と同じ仲間の、現実にある食べ物などから選んだ間違い選択肢3つ。
  quizDistractors?: string[];
  // 2026/12/16 追加(要望): 学びの回廊のクイズのヒント。答えを直接言わない短いヒントで、
  // ヒントボタンを押したときだけ表示する。クイズ全問に用意する。
  quizHint?: string;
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
  /** ヒントボタンを押したときに見せる、答えを直接言わない短いヒント(2026/12/16 追加) */
  hint: string;
}

const KNOWLEDGE_BANK: KnowledgeEntry[] = [
  {
    id: 'choco-bloom',
    category: 'モンスター別',
    target: 'チョコドロップ',
    title: 'チョコが白くなるのはカビじゃない',
    content: 'チョコレートが白っぽくなるのはカビじゃなく、油や糖が浮いてきた「ブルーム」だよ。食べても平気だけど、味は少し落ちるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ', // 2026/12/03 追加(co): quizQuestion があり答え漏れなしを確認済みのため出題プールに入れる
    quizQuestion: '表面が白っぽくなっても、カビではないお菓子があるよ。温度の変化で油や糖が浮き出ただけのお菓子はどれでしょう？',
    quizAnswer: 'チョコレート',
    quizDistractors: ['ビスケット', 'キャラメル', 'マシュマロ'],
    quizHint: 'カカオから作るお菓子だよ。口の中でとろけるよ。',
  },
  {
    id: 'cake-cream-weakness',
    category: 'モンスター別',
    target: 'バースデーケーキ王',
    title: '生クリームは傷みやすい',
    content: '丸ごとのケーキは豪華に見えるけど、生クリームはとても傷みやすいよ。水分と油分が多いからだよ。',
    usageIdeas: ['ずかん説明'],
    format: 'クイズ',
    quizQuestion: '水分と油分が多くて、とても傷みやすいケーキの材料があるよ。冷蔵庫に入れても長持ちしないのはどれでしょう？',
    quizAnswer: '生クリーム',
    quizDistractors: ['小麦粉', '砂糖', 'バター'],
    quizHint: '泡立ててケーキに塗る白いクリームだよ。',
  },
  {
    id: 'grape-bloom',
    category: 'モンスター別',
    target: 'ぶどう妖精トリオ',
    title: 'ぶどうの白い粉は新鮮なしるし',
    content: '表面の白い粉は汚れじゃなく、ぶどう自身が出す天然の粉だよ。付いている方が新鮮なしるし。',
    usageIdeas: ['捕獲時のセリフ'],
    format: 'クイズ', // 2026/12/03 追加(co): quizQuestion があり答え漏れなしを確認済みのため出題プールに入れる
    quizQuestion: '実の表面につく白い粉が、新鮮なしるしになる果物があるよ。その白い粉は自分で出す天然の粉だよ。どの果物でしょう？',
    quizAnswer: 'ぶどう',
    quizDistractors: ['すいか', '柿', 'みかん'],
    quizHint: '小さな実が房になって集まっている果物だよ。',
  },
  {
    id: 'strawberry-no-ripening',
    category: 'モンスター別',
    target: 'いちごタルト姫',
    title: 'いちごは、とった時が一番おいしい',
    content: 'いちごは、収穫した瞬間が一番おいしいよ。とったあとに甘くなる「追熟」をしないから、新鮮なうちに使おう。',
    usageIdeas: ['ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'strawberry-slime-no-ripening',
    category: 'モンスター別',
    target: 'いちごスライム',
    title: 'いちごは、とったあと甘くならない',
    content: 'いちごは、とったあとに甘くなる「追熟」をしないよ。へたが緑で張りがあるものが新鮮だから、買ったら早めに食べよう。',
    usageIdeas: ['ずかん説明'],
    format: 'クイズ', // 2026/12/03 追加(co): quizQuestion があり答え漏れなしを確認済みのため出題プールに入れる
    quizQuestion: '収穫したあとに甘くなる「追熟」をしない果物があるよ。色づいた日にこまめに収穫する必要がある果物はどれでしょう？',
    quizAnswer: 'いちご',
    quizDistractors: ['メロン', 'バナナ', '桃'],
    quizHint: '赤くて、表面につぶつぶがある果物だよ。',
  },
  {
    id: 'melon-ripening',
    category: 'モンスター別',
    target: 'マスクメロン将軍',
    title: 'メロンは丸ごとが長持ち',
    content: 'メロンは皮が天然のバリアで、見た目より長持ちするよ。おしりが少し柔らかくなったら、追熟の食べ頃だよ。',
    usageIdeas: ['ずかん説明'],
    format: 'クイズ', // 2026/12/03 追加(co): quizQuestion があり答え漏れなしを確認済みのため出題プールに入れる
    quizQuestion: '皮が天然のバリアになって、見た目より長持ちする果物があるよ。収穫したあとも「追熟」で甘くなる果物はどれでしょう？',
    quizAnswer: 'メロン',
    quizDistractors: ['いちご', 'パイナップル', 'ぶどう'],
    quizHint: '網目の皮が特徴の高級な果物だよ。',
  },
  {
    id: 'pineapple-ripening',
    category: 'モンスター別',
    target: 'パイナップル鎧武者',
    title: 'パイナップルは、とったあと甘くならない',
    content: 'パイナップルは、収穫したあとは甘くならないよ。甘い香りがして葉が抜けやすいものが、食べ頃のしるしだよ。',
    usageIdeas: ['ずかん説明'],
    format: 'クイズ', // 2026/12/03 追加(co): quizQuestion があり答え漏れなしを確認済みのため出題プールに入れる
    quizQuestion: 'とった時の甘さが一番の果物があるよ。収穫したあとは甘くならない果物はどれでしょう？',
    quizAnswer: 'パイナップル',
    quizDistractors: ['メロン', 'バナナ', '桃'],
    quizHint: '南国の果物で、葉っぱの冠がついているよ。',
  },
  {
    id: 'dango-starch-aging',
    category: 'モンスター別',
    target: 'はなみ団子三兄弟',
    title: '団子が固くなる理由',
    content: 'はなみ団子はピンク・白・緑の三色団子だよ。固くなるのは腐敗じゃなく、餅のデンプンが古くなるからだよ。',
    usageIdeas: ['ずかん説明'],
    format: 'クイズ', // 2026/12/03 追加(co): quizQuestion があり答え漏れなしを確認済みのため出題プールに入れる
    quizQuestion: 'ピンク・白・緑の三色で、串に刺さった和菓子はどれでしょう？',
    quizAnswer: 'はなみ団子',
    quizDistractors: ['みたらし団子', '大福', '羊羹'],
    quizHint: '桜の季節によく見かける三色だよ。',
  },
  {
    id: 'dango-starch-aging-2',
    category: 'モンスター別',
    target: '大福おばけ',
    title: '大福が固くなる理由',
    content: '大福は、餅の水分があんこに移って乾きやすいよ。固くなるのは腐敗じゃなく、餅のデンプンが古くなるからだよ。',
    usageIdeas: ['ずかん説明'],
    format: 'クイズ', // 2026/12/03 追加(co): quizQuestion があり答え漏れなしを確認済みのため出題プールに入れる
    quizQuestion: '中の餅の水分があんこに移る和菓子があるよ。時間がたつほど餅が乾いて固くなる和菓子はどれでしょう？',
    quizAnswer: '大福',
    quizDistractors: ['みたらし団子', '羊羹', 'カステラ'],
    quizHint: '餅の中にあんこが入っている和菓子だよ。',
  },
  {
    id: 'donut-oxidation',
    category: 'モンスター別',
    target: 'ドーナツリング',
    title: '油が古くなるとまずくなる',
    content: '揚げ菓子がまずくなるのは、腐るより先に、揚げ油が空気で古くなるからだよ。',
    usageIdeas: ['ずかん説明'],
    format: 'クイズ',
    quizQuestion: '揚げ菓子がまずくなるのは、腐るより先に何が空気で古くなるからでしょう？',
    quizAnswer: '揚げ油',
    quizDistractors: ['小麦粉', '砂糖', '卵'],
    quizHint: '揚げるときに使う油だよ。',
  },
  {
    id: 'yokan-survival',
    category: 'モンスター別',
    target: '羊羹将軍',
    title: '羊羹は登山の非常食',
    content: '羊羹は、登山の非常食に使われるくらい長持ちするよ。地味だけど、生き延びる力は最強クラス。',
    usageIdeas: ['ずかん説明'],
    format: 'クイズ', // 2026/12/03 追加(co): quizQuestion があり答え漏れなしを確認済みのため出題プールに入れる
    quizQuestion: '登山の非常食に使われる和菓子があるよ。地味だけど長持ちする和菓子はどれでしょう？',
    quizAnswer: '羊羹',
    quizDistractors: ['大福', 'みたらし団子', 'カステラ'],
    quizHint: '四角くて、切り分けて食べる和菓子だよ。',
  },
  {
    id: 'matcha-pairing',
    category: 'モンスター別',
    target: '抹茶ロール',
    title: '抹茶は長持ち、クリームは傷みやすい',
    content: '抹茶の粉だけなら長持ちするよ。でも生クリームと合わさると、傷みやすくなるよ。',
    usageIdeas: ['ずかん説明'],
    format: 'ずかん・セリフのみ',
  },
  {
    id: 'blue-fish-histamine',
    category: '個別食材',
    target: '青魚（アジ・サバなど）',
    title: '青魚の毒は焼いても消えない',
    content: '青魚を常温に置くと、ヒスタミンという、食中毒の原因になる物質が増えるよ。加熱しても壊れないから、「焼けば安全」とは限らないよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '常温に置くとヒスタミンが増える魚のなかまがあるよ。加熱しても毒は壊れないので、焼けば安全とは限らないのはどれでしょう？',
    quizAnswer: '青魚',
    quizDistractors: ['白身魚', '川魚', '貝類'],
    quizHint: 'アジやサバのような、背の青い魚のなかまだよ。',
  },
  {
    id: 'vibrio-seafood',
    category: '個別食材',
    target: '腸炎ビブリオ',
    title: '夏の魚介に多い食中毒の菌',
    content: '腸炎ビブリオは海水にすむ菌で、夏の生の魚介が原因になりやすいよ。真水や冷たさに弱いから、魚はすぐ冷やして洗おう。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '海水にすむ食中毒の菌がいるよ。夏の生の魚介で原因になりやすく、真水や冷たさに弱い菌はどれでしょう？',
    quizAnswer: '腸炎ビブリオ',
    quizDistractors: ['黄色ブドウ球菌', '大腸菌', 'サルモネラ菌'],
    quizHint: '海の水にいて、生の魚や貝についている菌だよ。',
  },
  {
    id: 'fridge-slowdown',
    category: '冷蔵庫',
    target: '冷蔵庫全般',
    title: '冷蔵庫は菌を殺さない',
    content: '冷蔵庫は菌を殺しているわけじゃないよ。増える速さを遅くしているだけだから、「入れれば安心」は半分だけ正解。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '0〜10℃ほどで冷やす家電があるよ。菌を殺さず、増える速さを遅くしているのはどの家電でしょう？',
    quizAnswer: '冷蔵庫',
    quizDistractors: ['冷凍庫', 'ワインセラー', '冷水機'],
    quizHint: '台所にある、食べ物を冷やす大きな箱だよ。',
  },
  {
    id: 'freezer-burn',
    category: '冷蔵庫',
    target: '冷凍庫',
    title: '冷凍焼けは腐るのとはちがう',
    content: '冷凍庫はマイナス18度以下で、菌はほぼ動かなくなるよ。でも乾いたり油が古くなったりして、味が落ちる「冷凍焼け」は起こるよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: 'マイナス18度以下で菌の動きがほぼ止まる場所があるよ。でも乾燥や酸化による「焼け」は防げない場所はどこでしょう？',
    quizAnswer: '冷凍庫',
    quizDistractors: ['野菜室', '冷蔵庫のドアの棚', '冷蔵室'],
    quizHint: 'アイスを入れておく、一番冷たい場所だよ。',
  },
  {
    id: 'door-pocket',
    category: '冷蔵庫',
    target: '冷蔵庫のドアの棚',
    title: '冷蔵庫のドアの棚は温度が不安定',
    content: '開けるたび外の空気が入るから、冷蔵庫のドアの棚は温度が安定しないよ。卵を入れがちだけど、実は向いていないよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '開けるたび外の空気が入る場所があるよ。温度が安定せず、卵を入れるのに向いていない場所はどこでしょう？',
    quizAnswer: '冷蔵庫のドアの棚',
    quizDistractors: ['野菜室', '冷凍庫', 'チルド室'],
    quizHint: '扉の内側にある、調味料を入れる棚だよ。',
  },
  {
    id: 'vegetable-drawer',
    category: '冷蔵庫',
    target: '野菜室',
    title: '野菜室は湿気が多め',
    content: '野菜室は、乾くのが苦手な野菜のために湿気を多めにしているよ。葉野菜は湿らせた紙に包むと、さらに長持ちするよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '乾くのが苦手な野菜のための収納があるよ。他の場所より湿気を多めにしている冷蔵庫の収納はどこでしょう？',
    quizAnswer: '野菜室',
    quizDistractors: ['冷蔵庫のドアの棚', '冷凍庫', 'チルド室'],
    quizHint: '引き出し式で、葉野菜を入れる場所だよ。',
  },
  {
    id: 'banana-tomato-potato',
    category: '冷蔵庫',
    target: 'バナナ・トマト・じゃがいも',
    title: '冷やしすぎが苦手な食材',
    content: 'バナナ・トマト・じゃがいもは、冷やしすぎると傷むよ。バナナの皮が黒くなったり、じゃがいもが甘くなりすぎたりするよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '原産地の気候に合わせて、冷やしすぎると傷む食材があるよ。冷やしすぎが苦手な食材の組み合わせはどれでしょう？',
    quizAnswer: 'バナナ・トマト・じゃがいも',
    quizDistractors: ['りんご・なし・ぶどう', 'にんじん・だいこん・キャベツ', 'とうもろこし・えだまめ・グリーンピース'],
    quizHint: '南国出身の果物と、赤い野菜と、土の中のいもだよ。',
  },
  {
    id: 'expiration-safety',
    category: '期限の仕組み',
    target: '消費期限/賞味期限',
    title: '安全の期限とおいしさの期限',
    content: '消費期限は安全に食べられる期限、賞味期限はおいしく食べられる期限だよ。',
    usageIdeas: ['どうぐや店員のセリフ', '説明UI'],
    format: 'クイズ',
    quizQuestion: '期限表示には、意味の違うものがあるよ。「安全に食べられる期限」を表す表示はどれでしょう？',
    quizAnswer: '消費期限',
    quizDistractors: ['賞味期限', '製造年月日', '保存方法'],
    quizHint: 'おべんとうなど、傷みやすい食品についている表示だよ。',
  },
  {
    id: 'expiration-unsealed',
    category: '期限の仕組み',
    target: '消費期限/賞味期限',
    title: '期限は未開封が前提',
    content: 'どちらの期限も、未開封で正しく保存していることが前提だよ。開けたら、期限に関係なく早めに食べよう。',
    usageIdeas: ['どうぐや店員のセリフ'],
    format: 'クイズ',
    quizQuestion: '食品の期限表示には、前提の保存状態があるよ。どんな状態で保存していることが前提でしょう？',
    quizAnswer: '未開封で正しく保存している',
    quizDistractors: ['冷蔵庫に入れている', '開封して冷蔵している', '常温で置いている'],
    quizHint: '袋や容器を開けていない状態のことだよ。',
  },
  {
    id: 'best-before-margin',
    category: '期限の仕組み',
    target: '賞味期限',
    title: '賞味期限は短めに決まる',
    content: '賞味期限は「おいしく食べられる期限」で、検査結果より短めに決められるよ。過ぎても、すぐ食べられなくなるわけじゃないよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: 'メーカーの検査結果より短めに決められる表示があるよ。「おいしく食べられる期限」を表す表示はどれでしょう？',
    quizAnswer: '賞味期限',
    quizDistractors: ['消費期限', '製造年月日', '保存方法'],
    quizHint: 'お菓子など、長持ちする食品についている表示だよ。',
  },
  {
    id: 'salt-pickling',
    category: '保存技術',
    target: '塩漬け',
    title: '塩で水分を抜いて長持ち',
    content: '梅干しや塩鮭が長持ちするのは、塩が水分を外に出すからだよ。水分が減ると、菌が生きられなくなるよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '梅干しや鮭の漬物が長持ちするのは、何が水分を外に出すからでしょう？',
    quizAnswer: '塩',
    quizDistractors: ['砂糖', '酢', '油'],
    quizHint: 'しょっぱい調味料だよ。',
  },
  {
    id: 'vinegar-pickling',
    category: '保存技術',
    target: '酢漬け',
    title: '酢の酸っぱさで菌を防ぐ',
    content: 'ピクルスや南蛮漬けは、酢の酸っぱさで菌が生きにくくなっているよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: 'ピクルスや南蛮漬けで菌が生きにくくなるのは、何の酸っぱさのおかげでしょう？',
    quizAnswer: '酢',
    quizDistractors: ['塩', '砂糖', '油'],
    quizHint: 'すっぱい調味料だよ。',
  },
  {
    id: 'drying',
    category: '保存技術',
    target: '乾燥',
    title: '水分を抜いて長持ち',
    content: '干し柿やドライフルーツは、水分を抜いて長持ちさせているよ。どの保存法も、水分を減らすのがポイントだよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '干し柿やドライフルーツが長持ちするのは、何を抜いているからでしょう？',
    quizAnswer: '水分',
    quizDistractors: ['糖分', '油分', '塩分'],
    quizHint: '食べ物の中の水のことだよ。',
  },
  {
    id: 'fermentation-same-process',
    category: '発酵と腐敗',
    target: '発酵体システム全体',
    title: '発酵と腐敗は同じしくみ',
    content: '発酵も腐敗も、小さな生き物が食べ物を分解しているのは同じことだよ。人に都合がいいものを発酵、悪いものを腐敗と呼ぶよ。',
    usageIdeas: ['発酵体の説明テキストの根拠'],
    format: 'クイズ',
    quizQuestion: '微生物が食べ物を分解するしくみは、腐敗と同じだよ。人に都合のよい結果のときに呼ばれる現象はどれでしょう？',
    quizAnswer: '発酵',
    quizDistractors: ['腐敗', '乾燥', '冷凍'],
    quizHint: '味噌やヨーグルトを作る働きだよ。',
  },
  {
    id: 'food-loss-scale',
    category: '食品ロス',
    target: '日本の食品ロス',
    title: '日本の食品ロスの規模',
    content: '日本の食品ロスは年間約461万トン（令和6年度の公式推計）だよ。一人あたり毎日、おにぎり1個分のご飯を捨てている計算だよ。',
    usageIdeas: ['卒制プレゼン', 'エンディング等の一言'],
    format: 'ずかん・セリフのみ',
  },
  {
    id: 'food-loss-third-rule',
    category: '食品ロス',
    target: '3分の1ルール',
    title: '3分の1ルール',
    content: '3分の1ルールは、製造日から賞味期限までを3つに分ける決まりだよ。最初の区切りを過ぎたら店に入れず、次の区切りで店頭から下げるよ。',
    usageIdeas: ['どうぐや店員のセリフ'],
    format: 'クイズ',
    quizQuestion: '製造日から賞味期限までを3つに分ける決まりがあるよ。最初の区切りを過ぎたら店に入れない商慣習はどれでしょう？',
    quizAnswer: '3分の1ルール',
    quizDistractors: ['先入れ先出し', '食品ロス', 'まとめ買い'],
    quizHint: 'お店に入れる時期を決める商慣習だよ。',
  },
  {
    id: 'honey-never-rots',
    category: '個別食材',
    target: 'はちみつ',
    title: 'はちみつはほぼ腐らない',
    content: 'はちみつは水分が少なくて少し酸っぱいから、菌が増えられないよ。古代エジプトのお墓から見つかったものが、今でも食べられる話もあるよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '古代エジプトのお墓から見つかった食品の話があるよ。水分が少なく菌が増えにくい食品はどれでしょう？',
    quizAnswer: 'はちみつ',
    quizDistractors: ['ジャム', 'メープルシロップ', '黒糖'],
    quizHint: 'ミツバチが集める、甘い液体だよ。',
  },
  {
    id: 'salt-sugar-never-rots',
    category: '個別食材',
    target: '塩・砂糖',
    title: '塩と砂糖は期限がほぼない',
    content: '塩と砂糖は水分がほとんどないから、菌が増えられないよ。だから、賞味期限がほぼないんだよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '水分がほとんどないため、菌が増えられない調味料があるよ。賞味期限がほぼない調味料の組み合わせはどれでしょう？',
    quizAnswer: '塩・砂糖',
    quizDistractors: ['しょうゆ・みそ', '酢・ソース', '小麦粉・片栗粉'],
    quizHint: 'しょっぱい調味料と、甘い調味料の組み合わせだよ。',
  },
  {
    id: 'rice-deteriorates',
    category: '個別食材',
    target: 'お米',
    title: 'お米は精米した時から古くなる',
    content: 'お米は精米した瞬間から、空気で古くなり始めるよ。精米後2週間〜1か月が、おいしさのピークとされるよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: 'ある加工を終えた瞬間から酸化が始まる主食があるよ。その後2週間〜1か月がおいしさのピークなのはどれでしょう？',
    quizAnswer: 'お米',
    quizDistractors: ['パン', 'うどん', 'そば'],
    quizHint: '炊いてごはんにする主食だよ。',
  },
  {
    id: 'egg-expiration',
    category: '個別食材',
    target: '卵',
    title: '卵の期限は生食の安全基準',
    content: '卵の賞味期限は「生で安全に食べられる期限」だよ。加熱すれば過ぎても食べられることが多く、生で食べる文化は日本でよく見られるよ。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '賞味期限が「生で安全に食べられる期限」の食材があるよ。生で食べる文化が日本でよく見られる、その食材はどれでしょう？',
    quizAnswer: '卵',
    quizDistractors: ['牛乳', '鶏肉', '納豆'],
    quizHint: 'ニワトリが産む、殻に包まれた食材だよ。',
  },
  {
    id: 'nutrition-iron-deficiency-anemia',
    category: '栄養のまめ知識',
    target: '鉄欠乏性貧血',
    title: '鉄は血の材料のひとつ',
    content: '鉄は血をつくる材料のひとつだよ。不足が続くと貧血になることがあるけど、ゲームの「ミネラル」は鉄だけじゃないよ。',
    usageIdeas: ['ロード画面tips', '学習の回廊'],
    format: 'クイズ',
    quizQuestion: '血の赤い色のもとをつくる材料のひとつだよ。不足が続くと貧血になることがある栄養素はどれでしょう？',
    quizAnswer: '鉄',
    quizDistractors: ['カルシウム', 'ビタミンC', '食物繊維'],
    quizHint: 'レバーやほうれん草に多い栄養素だよ。',
  },
  {
    id: 'nutrition-vitamin-c-scurvy',
    category: '栄養のまめ知識',
    target: '壊血病',
    title: 'ビタミンC不足で起こる病気',
    content: 'ビタミンCが長く足りないと、壊血病になることがあるよ。歯ぐきが腫れるけど、ゲームの「ビタミン」はビタミンCだけじゃないよ。',
    usageIdeas: ['ロード画面tips', '学習の回廊'],
    format: 'クイズ',
    quizQuestion: '長く不足すると壊血病になることがあるビタミンがあるよ。歯ぐきが腫れたり傷が治りにくくなったりするのは、どのビタミンでしょう？',
    quizAnswer: 'ビタミンC',
    quizDistractors: ['ビタミンA', 'ビタミンD', 'ビタミンB12'],
    quizHint: 'レモンやみかんに多いビタミンだよ。',
  },
  {
    id: 'nutrition-vitamin-d-rickets',
    category: '栄養のまめ知識',
    target: 'ビタミンD欠乏性くる病',
    title: '骨にはビタミンDも関わる',
    content: 'ビタミンDは、カルシウムの吸収を助けるよ。不足が続くと子どもの骨が曲がるけど、ゲームの栄養だけで病気は決められないよ。',
    usageIdeas: ['ロード画面tips', '学習の回廊'],
    format: 'クイズ',
    quizQuestion: 'カルシウムの吸収を助けて骨を丈夫にする栄養素があるよ。不足すると子どもの骨が曲がるくる病になるのはどれでしょう？',
    quizAnswer: 'ビタミンD',
    quizDistractors: ['ビタミンC', '鉄', 'たんぱく質'],
    quizHint: '日光を浴びると体で作られるビタミンだよ。',
  },
  // ── 以下、追加54エントリ ──────────────────────────────────────────
  // お菓子・和菓子・その他
  {
    id: 'mushroom-mori-no-nushi',
    category: 'モンスター別',
    target: '毒きのこ',
    title: 'キノコのうま味のもと！',
    content: 'キノコのうま味はグアニル酸という成分で、干すとさらに増えるよ。干ししいたけは水でゆっくり戻すと、だしがしっかり出るよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: 'キノコのうま味のもとで、干すとさらに増える成分はどれでしょう？',
    quizAnswer: 'グアニル酸',
    quizDistractors: ['クエン酸', '乳酸', '酢酸'],
    quizHint: '干ししいたけのだしに多い成分だよ。',
  },
  {
    id: 'taiyaki-ninja',
    category: 'モンスター別',
    target: 'たい焼き忍者',
    title: 'あんこは小豆の栄養たっぷり！',
    content: '小豆はたんぱく質や食物繊維、鉄分が多い食材だよ。冷めたたい焼きは、トースターで温め直すとパリッと復活するよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: 'たんぱく質や食物繊維、鉄分が多い、あんこのもとの豆はどれでしょう？',
    quizAnswer: '小豆',
    quizDistractors: ['クリーム', 'ジャム', 'チョコレート'],
    quizHint: 'たい焼きやどら焼きに入っているよ。',
  },
  {
    id: 'kani-man',
    category: 'モンスター別',
    target: 'カニマン',
    title: 'カニは低カロリー高たんぱく！',
    content: 'カニは脂肪が少なく、高たんぱくで低カロリーな食材だよ。ゆでると赤くなるのは、アスタキサンチンという赤い色のもとが熱で変わるからだよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '脂肪が少なく高たんぱくで、ゆでると赤くなる海の生き物はどれでしょう？',
    quizAnswer: 'カニ',
    quizDistractors: ['タコ', 'イカ', 'エビ'],
    quizHint: '横歩きをする生き物だよ。',
  },
  {
    id: 'kegani-man',
    category: 'モンスター別',
    target: 'ケガ二マン',
    title: '毛ガニは身がぎっしり！',
    content: '毛ガニは身が締まって甘みが強く、みそが濃いのが特徴だよ。旬は春で、蒸すとうま味が逃げにくいよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '身が締まって甘みが強く、みそが濃いカニはどれでしょう？',
    quizAnswer: '毛ガニ',
    quizDistractors: ['ズワイガニ', 'タラバガニ', 'ワタリガニ'],
    quizHint: '旬は春で、蒸すとうま味が逃げにくいよ',
  },
  {
    id: 'water-spray-bunsin',
    category: 'モンスター別',
    target: '水しぶきの分身',
    title: '水は体の約60%を占める！',
    content: '人間の体のおよそ60%は水だよ。汗をかいた日は、少しずつ何度も水分をとるのが大切だよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '人間の体のおよそ60%を占めているものはどれでしょう？',
    quizAnswer: '水',
    quizDistractors: ['脂肪', '骨', '筋肉'],
    quizHint: '汗や涙にも含まれているよ。',
  },
  {
    id: 'ocean-spirit',
    category: 'モンスター別',
    target: '海の精霊',
    title: '塩分と水分はセットで大事！',
    content: '汗をかくと、塩分も一緒に失われるよ。水だけ飲みすぎると体の塩分が薄まるから、スポーツのあとは塩分もとろう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  // 海鮮系
  {
    id: 'sake-nigiri-boya',
    category: 'モンスター別',
    target: 'さけにぎり坊や',
    title: '鮭のピンク色のもと！',
    content: '鮭の赤みはアスタキサンチンという赤い色のもとで、体を守る働きがあるよ。切り身は冷蔵で2〜3日、長く置くなら冷凍にしよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '鮭の赤みのもとで、体を守る働きがある成分はどれでしょう？',
    quizAnswer: 'アスタキサンチン',
    quizDistractors: ['リコピン', 'カロテン', 'ミオグロビン'],
    quizHint: 'エビやカニを赤くする成分と同じだよ。',
  },
  {
    id: 'takoyaki-bomber',
    category: 'モンスター別',
    target: 'たこやき一舟ボンバー',
    title: 'タコは低カロリーで高たんぱく！',
    content: 'タコは脂質がほとんどなく、高たんぱく低カロリーな食材だよ。冷めたたこ焼きは、フライパンで焼き直すとカリッと復活するよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '脂質がほとんどなく高たんぱくな、足が8本の海の生き物はどれでしょう？',
    quizAnswer: 'タコ',
    quizDistractors: ['イカ', 'カニ', 'エビ'],
    quizHint: 'たこ焼きに入っているよ。',
  },
  {
    id: 'maguro-hitokiri',
    category: 'モンスター別',
    target: 'まぐろ一太刀',
    title: 'マグロの赤い色のもと！',
    content: 'マグロの赤い色は、ミオグロビンという色素の色だよ。空気に触れると茶色くなるけど腐ったわけじゃなく、食べる直前に切るとおいしいよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: 'マグロの赤い色のもとで、空気に触れると茶色くなる色素はどれでしょう？',
    quizAnswer: 'ミオグロビン',
    quizDistractors: ['アスタキサンチン', 'リコピン', 'カロテン'],
    quizHint: '肉の赤い色のもとでもあるよ。',
  },
  {
    id: 'ebi-fry-heishi',
    category: 'モンスター別',
    target: 'えびフライ兵士',
    title: 'エビは加熱すると赤くなる！',
    content: 'エビは生きているとき青灰色で、加熱すると赤い色のもとが出て赤くなるよ。鮮度が落ちると頭から黒くなるから、黒ずみのないものを選んで早めに使い切ろう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '生きているとき青灰色で、加熱すると赤くなる海の生き物はどれでしょう？',
    quizAnswer: 'エビ',
    quizDistractors: ['タコ', 'イカ', 'カニ'],
    quizHint: '曲がった体と長いひげがあるよ。',
  },
  {
    id: 'ikura-taigun',
    category: 'モンスター別',
    target: 'いくらの大群',
    title: 'いくらはさけの卵！',
    content: 'いくらは鮭の卵で、DHAやEPAなど体にいい脂肪が豊富だよ。醤油漬けは冷蔵で3〜5日、長く置くなら冷凍して、解凍は冷蔵庫でゆっくりしよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '鮭の卵で、DHAやEPAが豊富な食べ物はどれでしょう？',
    quizAnswer: 'いくら',
    quizDistractors: ['たらこ', '数の子', 'とびこ'],
    quizHint: 'オレンジ色の丸い粒だよ。',
  },
  {
    id: 'uni-daio',
    category: 'モンスター別',
    target: 'うに大王',
    title: 'ウニは栄養豊富な海のめぐみ！',
    content: 'ウニにはビタミンA・B12・葉酸・亜鉛など、たくさんの栄養が含まれているよ。生ウニは鮮度が命で、常温では数時間で味が落ちるから、買ったらすぐ冷蔵しよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: 'ビタミンAや亜鉛が豊富で、とげのある殻の中身を食べる海の生き物はどれでしょう？',
    quizAnswer: 'ウニ',
    quizDistractors: ['アワビ', 'ホタテ', 'サザエ'],
    quizHint: 'オレンジ色のとろっとした身だよ。',
  },
  {
    id: 'gyoro-daio',
    category: 'モンスター別',
    target: 'あおカニ大王',
    title: '魚のDHA・EPAで頭も体も元気に！',
    content: '青魚に多いDHA・EPAは、脳や血液の健康を助ける栄養だよ。魚は傷みやすいから、買ったらすぐ冷蔵して、残さず早めに食べよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '青魚に多い、脳や血液の健康を助ける栄養はどれでしょう？',
    quizAnswer: 'DHA・EPA',
    quizDistractors: ['ビタミンC', 'カルシウム', '食物繊維'],
    quizHint: '魚の油に含まれる栄養だよ',
  },
  // 肉料理系
  {
    id: 'hamburg-kozo',
    category: 'モンスター別',
    target: 'ハンバーグ小僧',
    title: 'ひき肉は傷みやすいから注意！',
    content: 'ひき肉は菌が増えやすいので、かたまり肉より傷みやすいよ。買った日か翌日に使い切るか、すぐ冷凍して、焼くときは中まで火を通そう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: 'かたまり肉より傷みやすく、買った日か翌日に使い切るのがよい肉はどれでしょう？',
    quizAnswer: 'ひき肉',
    quizDistractors: ['ステーキ肉', '鶏もも肉', '豚バラ肉'],
    quizHint: '細かく刻んだ肉だよ。',
  },
  {
    id: 'gyoza-ninja',
    category: 'モンスター別',
    target: 'ぎょうざ忍者',
    title: '餃子は作り置きできる便利食！',
    content: '包んだ餃子は、くっつかないように冷凍すれば1か月保存できるよ。ニラやにんにくは、疲れをとるビタミンB1の吸収を助けるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '包んで冷凍すれば1か月保存できる、ニラやにんにく入りの料理はどれでしょう？',
    quizAnswer: '餃子',
    quizDistractors: ['シュウマイ', '春巻き', 'ワンタン'],
    quizHint: '皮で具を包んで焼く料理だよ。',
  },
  {
    id: 'karaage-bancho',
    category: 'モンスター別',
    target: 'ニワトリ番長',
    title: '揚げた油は古くなるのが大てき！',
    content: '唐揚げがまずくなるのは、肉が腐るより先に衣の油が古くなるからだよ。揚げたてが一番で、保存は冷蔵で翌日中、温め直しはオーブントースターでね。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'sausage-udeguruguru',
    category: 'モンスター別',
    target: 'うでぐるぐるソーセージ',
    title: 'ソーセージは加工で長持ち！',
    content: 'ソーセージは塩漬けや乾燥、煙でいぶす燻製などの加工で、生の肉より長持ちするよ。開封後はラップで包んで冷蔵し、3〜4日で食べ切ろう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '塩漬けや乾燥、煙でいぶす加工で生の肉より長持ちする食べ物はどれでしょう？',
    quizAnswer: 'ソーセージ',
    quizDistractors: ['ハンバーグ', 'ミートボール', 'ベーコン'],
    quizHint: '細長い形の加工肉だよ。',
  },
  {
    id: 'shabu-yurari',
    category: 'モンスター別',
    target: 'しゃぶしゃぶゆらり',
    title: 'しゃぶしゃぶは薄切りだからこそ！',
    content: 'しゃぶしゃぶは、薄切り肉を短時間で火を通す料理だよ。湯は沸騰させず80〜85℃に保つと、肉がかたくならずうま味も逃げにくいよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '薄切り肉を短時間で火を通す料理はどれでしょう？',
    quizAnswer: 'しゃぶしゃぶ',
    quizDistractors: ['すき焼き', '牛丼', '焼き肉'],
    quizHint: '湯は沸騰させず80〜85℃に保つよ',
  },
  {
    id: 'steak-magma-oh',
    category: 'モンスター別',
    target: '溶岩ステーキ王',
    title: '焼き加減でうま味が変わる！',
    content: 'ステーキは焼く前に常温に戻すと、中までまんべんなく火が入りやすいよ。焼いたあと少し休ませると、切ったときに肉汁が逃げにくいよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  // パン・洋菓子系
  {
    id: 'croissant-kurukuru',
    category: 'モンスター別',
    target: 'くるくるクロワッサン',
    title: 'バター層が命のパン！',
    content: 'クロワッサンはバター生地を何層にも折り重ねて作るから、傷みやすいよ。その日〜翌日に食べるのが基本で、保存はラップで包んで冷凍しよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: 'バター生地を何層にも折り重ねて作る、三日月形のパン はどれでしょう？',
    quizAnswer: 'クロワッサン',
    quizDistractors: ['バゲット', '食パン', 'メロンパン'],
    quizHint: 'サクサクした層が特徴だよ。',
  },
  {
    id: 'melon-pan-boya',
    category: 'モンスター別',
    target: 'メロンパンぼうや',
    title: 'クッキー生地がサクサクの秘密！',
    content: 'メロンパンのサクサクした外皮は、クッキー生地でできているよ。時間がたつと湿気で柔らかくなるから、食べる前にトースターで温めると復活するよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: 'サクサクした外皮がクッキー生地でできている、格子模様のパン はどれでしょう？',
    quizAnswer: 'メロンパン',
    quizDistractors: ['あんぱん', 'クリームパン', 'カレーパン'],
    quizHint: 'メロンのような模様があるよ。',
  },
  {
    id: 'anpan-jizo',
    category: 'モンスター別',
    target: 'あんぱん地蔵',
    title: 'あんこは砂糖で長持ち！',
    content: 'あんこは砂糖がたくさん入っているおかげで、菌が増えにくいよ。でもパン生地は傷みやすいから、あんぱんは2〜3日以内に食べよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '砂糖がたくさん入っていて、菌が増えにくい甘い具はどれでしょう？',
    quizAnswer: 'あんこ',
    quizDistractors: ['カスタード', '生クリーム', 'チョコレート'],
    quizHint: '小豆から作る甘い具だよ',
  },
  {
    id: 'baguette-kuishimbo',
    category: 'モンスター別',
    target: 'くいしんぼうバゲット',
    title: 'バゲットはすぐ固くなる！',
    content: 'バゲットは小麦・塩・水・酵母だけのシンプルな材料だから、翌日には固くなりやすいよ。固くなったら、卵液に浸して焼くフレンチトーストがおすすめだよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '小麦・塩・水・酵母だけで作り、翌日には固くなりやすいパンはどれでしょう？',
    quizAnswer: 'バゲット',
    quizDistractors: ['食パン', 'クロワッサン', 'メロンパン'],
    quizHint: 'フランスの細長いパンだよ',
  },
  {
    id: 'pretzel-kishi',
    category: 'モンスター別',
    target: 'プレッツェルの騎士',
    title: '焼く前のひと手間が秘密！',
    content: '焼く前に表面をアルカリ液という液で処理するから、濃い茶色とモチモチ感が生まれるよ。ドイツの伝統的なパンで、塩をたっぷりかけるのが本場流だよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'french-bread-shogun',
    category: 'モンスター別',
    target: '大あくびフランスパン将軍',
    title: 'フランスパンは固くなるのが速い！',
    content: '油が入らないシンプルな材料だから、すぐ固くなりやすいよ。当日〜翌日中が食べごろで、長持ちさせるならスライスして冷凍しよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  // カニ系ボス
  {
    id: 'kani-miso-captain1',
    category: 'モンスター別',
    target: 'カニ衛兵隊長・壱',
    title: 'カニみそは脳みそじゃない！',
    content: 'カニみそは脳みそじゃなく、肝臓とすい臓が合わさったような臓器だよ。うま味と栄養が詰まっているけど、生の内臓は傷みやすいから必ず加熱しよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: 'カニの甲羅の中にある。脳みそではない臓器はどれでしょう？',
    quizAnswer: 'カニみそ',
    quizDistractors: ['カニの卵', 'カニの身', 'カニの殻'],
    quizHint: '濃厚なうま味がある部分だよ。',
  },
  {
    id: 'kani-shell-captain2',
    category: 'モンスター別',
    target: 'カニ衛兵隊長・弐',
    title: 'カニの殻は食物繊維の仲間！',
    content: 'カニの殻は、キチン質という食物繊維の一種でできているよ。腸の働きを助けて、殻ごと出汁をとると濃いうまみスープになるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'kani-region-captain3',
    category: 'モンスター別',
    target: 'カニ衛兵隊長・参',
    title: 'カニは産地と旬が大切！',
    content: 'ズワイガニの旬は冬、タラバガニは春と秋で、産地で名前もちがうよ。旬以外は冷凍品が多いから、解凍は冷蔵庫でゆっくりしよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'taraba-kani-lord',
    category: 'モンスター別',
    target: 'カニロード',
    title: 'タラバガニはヤドカリの仲間！',
    content: 'タラバガニはカニじゃなく、ヤドカリに近い仲間だよ。あしは8本に見えて実は10本で、生のものは鮮度が落ちやすいから早めに加熱しよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: 'カニではなくヤドカリに近い仲間で、脚が10本ある大きな生き物はどれでしょう？',
    quizAnswer: 'タラバガニ',
    quizDistractors: ['ズワイガニ', '毛ガニ', 'ワタリガニ'],
    quizHint: '名前はカニだけど仲間が違うよ。',
  },
  // ボス系
  {
    id: 'onigiri-lord',
    category: 'モンスター別',
    target: 'おにぎりロード',
    title: 'おにぎりは素手で握らないで！',
    content: 'おにぎりを素手で握ると、手の菌がつくことがあるよ。ラップや手袋を使うと食中毒予防になり、海苔は食べる直前に巻くとパリッとするよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '素手で握ると手の菌がつくことがある食べ物はどれでしょう？',
    quizAnswer: 'おにぎり',
    quizDistractors: ['サンドイッチ', 'おにぎらず', '海苔巻き'],
    quizHint: 'ラップや手袋を使うと食中毒予防になるよ',
  },
  {
    id: 'maron-rider',
    category: 'モンスター別',
    target: 'マロンライダー',
    title: '栗は冷蔵庫で甘くなる！',
    content: '栗は冷蔵（0〜3℃）で2〜4週間置くと、デンプンが糖に変わって甘みが増すよ。旬は9〜11月で、食物繊維やビタミンCも摂れるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '冷蔵庫で2〜4週間置くと、デンプンが糖に変わって甘みが増す秋の実はどれでしょう？',
    quizAnswer: '栗',
    quizDistractors: ['柿', 'りんご', '梨'],
    quizHint: 'とげのある殻に包まれているよ。',
  },
  {
    id: 'kuromitsu-memory',
    category: 'モンスター別',
    target: 'ダークモンブラン',
    title: 'モンブランは山の名前！',
    content: 'モンブランは山の名前で、栗のクリームを山に見立てたケーキだよ。栗にはビタミンCが多く、加熱しても壊れにくいんだ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '栗のクリームを山に見立てたケーキで、名前が山の名前から来ているものはどれでしょう？',
    quizAnswer: 'モンブラン',
    quizDistractors: ['ショートケーキ', 'チーズケーキ', 'ティラミス'],
    quizHint: '白い山という意味の名前だよ。',
  },
  // イベントステージ敵（冷凍・期限切れ系）
  {
    id: 'kakigori-sei',
    category: 'モンスター別',
    target: 'いちごかき氷の精',
    title: 'かき氷の氷は清潔に！',
    content: 'かき氷の氷は、清潔な水から作ることが大切だよ。いちごシロップは開封後冷蔵で1か月以内が目安で、清潔なスプーンで使おう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'softcream-slime',
    category: 'モンスター別',
    target: 'ソフトクリームの精',
    title: 'ソフトクリームは溶けたら注意！',
    content: 'ソフトクリームは空気を入れて冷やした乳製品で、マイナス5〜7度で出されるよ。常温に置くと菌が増えやすいから、溶けたら食べないようにしよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '空気を入れて冷やし、マイナス5〜7度で出される乳製品はどれでしょう？',
    quizAnswer: 'ソフトクリーム',
    quizDistractors: ['アイスクリーム', 'シャーベット', 'かき氷'],
    quizHint: '常温に置くと菌が増えやすいよ',
  },
  {
    id: 'hoshigaki-golem',
    category: 'モンスター別',
    target: '干し柿ゴーレム',
    title: '干し柿の白い粉は糖分のしるし！',
    content: '干し柿の白い粉はカビじゃなく、柿の糖分が固まったものだよ。よく乾燥できた証拠で、保存は冷暗所か冷蔵、開封後はラップに包もう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '表面の白い粉がカビではなく、糖分が固まったものだという干した果物はどれでしょう？',
    quizAnswer: '干し柿',
    quizDistractors: ['干しぶどう', '干し芋', 'ドライマンゴー'],
    quizHint: '柿を干して作るよ。',
  },
  {
    id: 'surume-n',
    category: 'モンスター別',
    target: 'するめん',
    title: 'するめはイカを干した長持ち食品！',
    content: 'するめはイカを丸ごと干したもので、水分を抜くことで長持ちするよ。たんぱく質や、疲れに効くタウリンが豊富で、開封後は密閉容器で保存しよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: 'イカを丸ごと干して水分を抜いた、たんぱく質やタウリンが豊富な食べ物はどれでしょう？',
    quizAnswer: 'するめ',
    quizDistractors: ['さきいか', '塩辛', 'イカの燻製'],
    quizHint: '噛むほど味が出る干物だよ。',
  },
  {
    id: 'annin-tofu-sei',
    category: 'モンスター別',
    target: '杏仁豆腐の精',
    title: '杏仁豆腐の香りのもと！',
    content: '杏仁豆腐は寒天やゼラチンで固めた冷菓で、香りは杏の種の仁から来ているよ。今はアーモンドの香りで代用されることが多く、冷蔵で2〜3日以内に食べよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'shaomai-bomb',
    category: 'モンスター別',
    target: '小籠包ボム',
    title: '小籠包のスープの秘密！',
    content: '小籠包の中のスープは、豚肉と豚皮を煮詰めて冷やし固めた肉だしだよ。加熱すると溶けてジュワッと広がり、蒸したてが一番おいしいよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '中のスープが、豚皮を煮詰めて冷やし固めた肉だしの点心はどれでしょう？',
    quizAnswer: '小籠包',
    quizDistractors: ['餃子', '焼売', '春巻き'],
    quizHint: '加熱すると溶けてジュワッと広がるよ',
  },
  {
    id: 'ryunohige-ame-sei',
    category: 'モンスター別',
    target: '龍のひげ飴の精',
    title: '砂糖を引き伸ばした繊細な菓子！',
    content: '龍のひげ飴は、砂糖を何千本もの細い糸に引き伸ばして作る中国の伝統菓子だよ。空気中の湿気を吸うとすぐ溶けてしまうから、乾燥した場所で保存しよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'koji-sei',
    category: 'モンスター別',
    target: '麹の精',
    title: '麹は発酵食品の土台！',
    content: '麹は、カビの一種を米・麦・大豆に生やしたものだよ。味噌・醤油・日本酒・みりんは、ほとんど麹で作られているよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '味噌や醤油を作る。カビの一種を米などに生やしたものはどれでしょう？',
    quizAnswer: '麹',
    quizDistractors: ['酵母', '乳酸菌', '納豆菌'],
    quizHint: '「こうじ」と読むよ。',
  },
  {
    id: 'kabi-pan-pirate',
    category: 'モンスター別',
    target: 'カビパン海賊',
    title: 'パンのカビは表面だけじゃない！',
    content: 'パンにカビが少しでも生えたら、取っても中まで広がっていることが多いよ。カビの毒は加熱しても消えないから、見つけたら袋ごと捨てよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '少しでも生えたら、取っても中まで広がっていることが多いものはどれでしょう？',
    quizAnswer: 'カビ',
    quizDistractors: ['ほこり', '砂糖', '塩'],
    quizHint: '毒は加熱しても消えないよ',
  },
  {
    id: 'kabi-mikan-hoshi',
    category: 'モンスター別',
    target: 'カビみかん砲手',
    title: 'みかん1個のカビが広がる！',
    content: 'みかんのカビは目に見えない粒で広がり、1個が腐るとほかのみかんにもうつりやすいよ。箱でもらったらすぐ広げて、傷があるものから先に食べよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '1個が腐ると、ほかのものにもうつりやすい果物はどれでしょう？',
    quizAnswer: 'みかん',
    quizDistractors: ['りんご', 'バナナ', 'ぶどう'],
    quizHint: '箱でもらったらすぐ確認しよう',
  },
  {
    id: 'kabi-ham-watch',
    category: 'モンスター別',
    target: 'カビハム見張り',
    title: 'ハムのカビは切り口から！',
    content: 'ハムは塩漬けと加熱で長持ちするけど、切り口など塩分の薄い部分にカビが生えやすいよ。開封後は切り口をラップで密封して冷蔵し、白い点々に迷ったら食べないでね。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'kabi-mochi-deckhand',
    category: 'モンスター別',
    target: 'カビもち甲板員',
    title: '餅のカビは削ってもダメ！',
    content: '餅にカビが生えたら、表面を削っても中まで広がっていることが多いよ。餅を長持ちさせるなら冷凍が一番で、水に浸けて保存するのは避けよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'kabi-kinoko-navigator',
    category: 'モンスター別',
    target: 'カビきのこ航海士',
    title: 'きのこは湿気が大てき！',
    content: 'きのこは湿気で傷みやすいよ。紙で包んで冷蔵し、ぬめりや酸っぱい臭いは傷んだサインだよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '湿気で傷みやすく、紙で包んで冷蔵する食材はどれでしょう？',
    quizAnswer: 'きのこ',
    quizDistractors: ['じゃがいも', '玉ねぎ', 'にんじん'],
    quizHint: 'ぬめりや酸っぱい臭いは傷んだサインだよ',
  },
  {
    id: 'kabi-cake-chef',
    category: 'モンスター別',
    target: 'カビケーキ調理長',
    title: '生ケーキの期限は短い！',
    content: '生ケーキの消費期限は当日〜翌日と短いよ。冷蔵でもカビは増えるから、早めに食べてね。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '消費期限が当日〜翌日と短いケーキはどれでしょう？',
    quizAnswer: '生ケーキ',
    quizDistractors: ['焼き菓子', 'クッキー', 'カステラ'],
    quizHint: '冷蔵でもカビは増えるよ',
  },
  {
    id: 'kabi-captain',
    category: 'モンスター別',
    target: 'カビカビ船長',
    title: 'カビの毒は加熱でも消えない！',
    content: 'カビの毒は100℃以上でも消えにくく、「焼けば大丈夫」は大まちがいだよ。カビが生えたら迷わず捨てて、容器も洗って清潔にしよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '100℃以上でも消えにくい。「焼けば大丈夫」が大まちがいになるものはどれでしょう？',
    quizAnswer: 'カビの毒',
    quizDistractors: ['食中毒の菌', 'ウイルス', '寄生虫'],
    quizHint: 'カビが出す毒のことだよ。',
  },
  {
    id: 'blue-cheese-sei',
    category: 'モンスター別',
    target: 'ブルーチーズの精',
    title: 'ブルーチーズのカビは安全な青カビ！',
    content: 'ブルーチーズの青いすじは、食品用に選ばれた安全な青カビだよ。強い風味が特徴で、カビアレルギーの人は注意して、開封後は冷蔵で早めに食べよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '青いすじが食品用に選ばれた安全な青カビでできているチーズはどれでしょう？',
    quizAnswer: 'ブルーチーズ',
    quizDistractors: ['カマンベール', 'モッツァレラ', 'チェダー'],
    quizHint: '強い風味が特徴だよ。',
  },
  {
    id: 'kankoku-canned-soldier',
    category: 'モンスター別',
    target: '期限切れ缶づめ兵',
    title: '缶詰の期限はおいしさの目安！',
    content: '缶詰の賞味期限は未開封・常温保存が前提で、外気や菌を入れないから腐りにくいよ。膨らんでいたり錆びていたら食べないで、開封後は別容器に移して冷蔵しよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'bento-expired-soldier',
    category: 'モンスター別',
    target: '期限切れおべんとう兵',
    title: 'おべんとうは4時間以内に食べよう！',
    content: 'おべんとうは作ってから4時間以内に食べるのが、食中毒予防の目安だよ。夏場は保冷剤を使い、肉や卵は中まで加熱して、冷ましてから蓋をしよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '作ってから4時間以内に食べるのが食中毒予防の目安になるものはどれでしょう？',
    quizAnswer: 'おべんとう',
    quizDistractors: ['おにぎり', 'サンドイッチ', 'お寿司'],
    quizHint: '箱に詰めた食事だよ。',
  },
  {
    id: 'egg-expired-soldier',
    category: 'モンスター別',
    target: '期限切れ卵兵',
    title: '卵の期限は生食の安全期限！',
    content: '卵の賞味期限は「生で安全に食べられる期限」だよ。期限が過ぎた卵は加熱すれば使える場合が多いけど、変なにおいがしたら捨てよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'tanadashi-colonel',
    category: 'モンスター別',
    target: 'たな卸し大佐',
    title: '食品は先入れ先出しが鉄則！',
    content: '先に買ったものを手前・上に置き、新しいものを奥・下に置く「先入れ先出し」を守ろう。冷蔵庫でも同じルールを守ると、期限切れを防いで食品ロスを減らせるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '先に買ったものを手前に置く、食品保存の鉄則はどれでしょう？',
    quizAnswer: '先入れ先出し',
    quizDistractors: ['後入れ先出し', '先入れ後出し', 'まとめ買い'],
    quizHint: '冷蔵庫でも同じルールだよ',
  },
  {
    id: 'umeboshi-sei',
    category: 'モンスター別',
    target: '梅干しの精',
    title: '梅干しは塩分で何年も保つ！',
    content: '昔ながらの塩分18〜20%の梅干しは、塩の力で常温で数年間保存できるよ。酸っぱさのもとのクエン酸が疲労回復を助けるけど、減塩梅干しは早めに食べよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '塩分18〜20%で常温で数年間保存できる、酸っぱい漬物はどれでしょう？',
    quizAnswer: '梅干し',
    quizDistractors: ['らっきょう', '福神漬け', 'たくあん'],
    quizHint: '梅を塩漬けして干したものだよ。',
  },
  // 未分類ボス
  {
    id: 'keen-to-hime',
    category: 'モンスター別',
    target: 'キーンとひめ',
    title: 'アイスで頭が痛くなる理由！',
    content: 'アイスで頭が痛くなるのは、冷たさに体がびっくりして血の流れを増やすからだよ。ゆっくり食べると起こりにくいよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '冷たいものを急いで食べると頭が痛くなる現象の原因になる食べ物はどれでしょう？',
    quizAnswer: 'アイス',
    quizDistractors: ['かき氷', '冷麺', 'ゼリー'],
    quizHint: 'ゆっくり食べると起こりにくいよ。',
  },
  {
    id: 'koya-tofu-shogun',
    category: 'モンスター別',
    target: '高野豆腐将軍',
    title: '高野豆腐は長持ちする保存食！',
    content: '高野豆腐は豆腐を凍らせて干した保存食で、たんぱく質・カルシウム・鉄分が豊富だよ。だしをよく吸うから煮物に最適で、常温で数か月保存できるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '豆腐を凍らせて干した、たんぱく質やカルシウムが豊富な保存食はどれでしょう？',
    quizAnswer: '高野豆腐',
    quizDistractors: ['油揚げ', '厚揚げ', 'がんもどき'],
    quizHint: 'だしをよく吸うスポンジみたいな豆腐だよ。',
  },
  {
    id: 'staphylococcus-king',
    category: 'モンスター別',
    target: 'ベタベタ菌王',
    title: '黄色ブドウ球菌は手にいる菌！',
    content: '黄色ブドウ球菌は健康な人の手にいる菌で、素手で触ると食品にうつるよ。菌が出す毒は加熱しても消えないから、調理前の手洗いが大切だよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '健康な人の手にいる菌で、素手で触ると食品にうつるものはどれでしょう？',
    quizAnswer: '黄色ブドウ球菌',
    quizDistractors: ['大腸菌', 'サルモネラ菌', 'カンピロバクター'],
    quizHint: '毒は加熱しても消えないよ。',
  },
  {
    id: 'ecoli-king',
    category: 'モンスター別',
    target: 'ぷくぷく菌王',
    title: '大腸菌はほとんど無害！',
    content: '大腸菌のほとんどは無害だけど、O157などの種類は少量でも食中毒を起こすよ。75℃以上で1分以上加熱すれば防げるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: 'ほとんどは無害だけど、O157などの種類は少量でも食中毒を起こす菌はどれでしょう？',
    quizAnswer: '大腸菌',
    quizDistractors: ['黄色ブドウ球菌', 'サルモネラ菌', '腸炎ビブリオ'],
    quizHint: '75℃以上で1分以上加熱すれば防げるよ。',
  },
  {
    id: 'campylobacter-king',
    category: 'モンスター別',
    target: 'のこりび菌王',
    title: '鶏肉の生焼けに注意！',
    content: '鶏の腸にいる食中毒の菌で、鶏肉の生焼けや生食が原因になりやすいよ。75℃以上で1分以上しっかり火を通せば防げるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    // どうぐやで買える素材「星くずメロン」の豆知識。
    // 栄養のまめ知識(getNutritionKnowledgeEntries)にも混ざる。
    id: 'nutrition-stardust-melon',
    category: '栄養のまめ知識',
    target: '星くずメロン',
    title: 'メロンは水分とカリウムが豊富',
    content: 'メロンは水分がとても多く、ミネラルのカリウムが豊富だよ。余分な塩分を外へ出す手助けをして、甘さのもとの糖分はエネルギーのもとになるよ。',
    usageIdeas: ['ずかん説明', 'ロード画面tips', '学習の回廊'],
    format: 'ずかん・セリフのみ',
  },
  // 2026/12/10 追加(ユーザーの実機指摘): 豆知識が「まだ研究中」表示だった11種を補った。全種監査で未作成はこの11種。
  {
    id: 'choco-bar-grooves',
    category: 'モンスター別',
    target: '板チョコ',
    title: '板チョコの溝は割りやすさのため',
    content: '板チョコの溝は、パキッと割りやすくするための工夫だよ。チョコはカカオの油が固まったもので、口の温度でとろけるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'mukimuki-protein',
    category: 'モンスター別',
    target: 'ムキムキマン',
    title: '筋肉のもとはたんぱく質',
    content: '筋肉はたんぱく質でできているよ。肉・魚・卵・大豆に多く含まれ、運動後の回復を助けるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'vibrio-seawater',
    category: 'モンスター別',
    target: '寄生虫ビブリオ',
    title: 'ビブリオは海の水にいる菌',
    content: '腸炎ビブリオは海の水にいる細菌で、生の魚や貝で食中毒を起こすよ。真水や熱に弱いので、よく洗って加熱すると防げるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'onigiri-spoilage',
    category: 'モンスター別',
    target: 'くされおにぎり',
    title: 'ごはんは夏に傷みやすい',
    content: '炊いたごはんは、夏の暑さで菌が増えて傷みやすいよ。おにぎりは早めに食べて、保冷剤で冷やすと安心だよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'egg-freshness',
    category: 'モンスター別',
    target: 'くさりたまご',
    title: '卵の賞味期限は「生で食べられる期限」',
    content: '卵の賞味期限は、生で食べられる目安の期限だよ。期限を過ぎても、しっかり加熱すれば食べられることが多いよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'choux-steam',
    category: 'モンスター別',
    target: 'シュークリームぼうず',
    title: 'シュー生地は蒸気でふくらむ',
    content: 'シュークリームの皮は、バターと卵の水分がオーブンの中で蒸気になってふくらむよ。中に入れるカスタードクリームは牛乳と卵で作るから、傷みやすくて冷蔵保存が基本だよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'candy-sugar',
    category: 'モンスター別',
    target: 'キャンディツイスト',
    title: 'あめは砂糖を煮詰めたお菓子',
    content: 'あめは砂糖を高温で煮詰めて固めたお菓子だよ。食べたあとに口をすすぐと、虫歯の予防になるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'baguette-simple',
    category: 'モンスター別',
    target: 'ねむたげフランスパン元帥',
    title: 'フランスパンは材料4つだけ',
    content: 'フランスパンの材料は小麦粉・水・塩・酵母の4つだけだよ。皮がパリッとするのは、焼くときの蒸気のおかげだよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'macaron-almond',
    category: 'モンスター別',
    target: 'マカロンの精',
    title: 'マカロンはアーモンド粉のお菓子',
    content: 'マカロンはアーモンド粉とメレンゲで作るお菓子だよ。下のふちの「ピエ」と呼ばれる足が、上手に焼けた印だよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'freezer-minus18',
    category: 'モンスター別',
    target: '冷凍庫の番人',
    title: '冷凍庫はマイナス18度が目安',
    content: '冷凍庫はマイナス18度以下で、菌の増え方が止まるよ。解凍は冷蔵庫でゆっくり戻すと安心だよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '冷凍庫で菌の増え方が止まる温度の目安はどれでしょう？',
    quizAnswer: 'マイナス18度',
    quizDistractors: ['0度', 'マイナス5度', '5度'],
    quizHint: '家庭の冷凍庫の設定温度だよ。',
  },
  {
    id: 'sorbet-no-fat',
    category: 'モンスター別',
    target: 'シャーベットの精',
    title: 'シャーベットは乳脂肪なしの氷菓',
    content: 'シャーベットは果汁を凍らせた氷菓だよ。乳脂肪分がほとんどなく、さっぱりしているよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  // 2026/12/14 追加(仲間化): 裏ボス2体とMint新種4体の豆知識
  {
    id: 'dragon-candy-protein',
    category: 'モンスター別',
    target: 'おこげ龍',
    title: '肉・魚介はたんぱく質の宝庫',
    content: '肉や魚介には、からだをつくるたんぱく質がたっぷり入っているよ。ただしビタミンは少なめなので、野菜と一緒に食べるとバランスが良くなるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'golem-mineral',
    category: 'モンスター別',
    target: 'ロックゴーレム',
    title: 'ミネラルは骨や血の材料',
    content: 'カルシウムや鉄などのミネラルは、骨や歯、血をつくる材料だよ。岩は酸に弱く、長い年月で少しずつ溶けていくよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'boiled-egg-nutrition',
    category: 'モンスター別',
    target: 'ゆでたまご兄弟',
    title: '卵は栄養のバランスが良い',
    content: '卵はたんぱく質をはじめ、ビタミンやミネラルも含む栄養のバランスが良い食材だよ。ゆで卵は傷みやすいので、早めに食べてね。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'cheesecake-fermentation',
    category: 'モンスター別',
    target: 'チーズケーキの精',
    title: 'チーズは発酵で日持ちが良くなる',
    content: 'チーズは牛乳を乳酸菌で発酵させて作るよ。発酵のおかげで、牛乳より日持ちが良くなり、うまみも増えるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'croissant-layers',
    category: 'モンスター別',
    target: 'バタークロワッサンぼうや',
    title: 'クロワッサンの層はバターの仕事',
    content: 'クロワッサンのサクサクした層は、生地とバターを何十回も折りたたんで作るよ。焼くとバターの水分が蒸気になって層を押し上げるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'avocado-forest-butter',
    category: 'モンスター別',
    target: 'アボカドの精',
    title: 'アボカドは「森のバター」',
    content: 'アボカドは脂質が多く「森のバター」と呼ばれるよ。ビタミンも豊富で、食べ頃は皮の色が濃くなって少し柔らかくなった頃だよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '脂質が多く「森のバター」と呼ばれる、皮が濃い緑色の果物はどれでしょう？',
    quizAnswer: 'アボカド',
    quizDistractors: ['キウイ', 'マンゴー', 'パパイヤ'],
    quizHint: '食べ頃は少し柔らかくなった頃だよ。',
  },
  {
    id: 'kagami-mochi-new-year',
    category: 'モンスター別',
    target: 'かがみもちさま',
    title: '鏡餅はお正月の飾り',
    content: '鏡餅はお正月に飾る丸いお餅で、上の橙は代々栄える願いが込められているよ。固くなった餅は割って、雑煮や焼き餅にして食べるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'ebi-nigiri-protein',
    category: 'モンスター別',
    target: 'えびにぎり坊や',
    title: 'えびはたんぱく質が豊富',
    content: 'えびは高たんぱくで低脂質な食材だよ。赤い色はアスタキサンチンという成分で、加熱すると鮮やかに出てくるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'tamago-nigiri-egg',
    category: 'モンスター別',
    target: 'たまごにぎり坊や',
    title: '玉子焼きは卵の栄養そのまま',
    content: 'お寿司の玉子は、卵に砂糖や出汁を混ぜて焼いた玉子焼きだよ。卵はたんぱく質やビタミンが豊富で、栄養のバランスが良い食材だよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'suikabar-watermelon-water',
    category: 'モンスター別',
    target: 'しゃりしゃりスイカバー',
    title: 'すいかは水分たっぷり',
    content: 'すいかは約9割が水分で、夏の水分補給にぴったりだよ。赤い色はリコピンという成分で、トマトにも入っているよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'matcha-ice-tea',
    category: 'モンスター別',
    target: '抹茶アイス侍',
    title: '抹茶は茶葉まるごと',
    content: '抹茶はお茶の葉をまるごと挽いた粉だよ。茶葉の栄養をそのまま摂れるのが、お茶を淹れるのと違うところだよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'dorayaki-azuki',
    category: 'モンスター別',
    target: 'どら焼き職人',
    title: '小豆は食物繊維が豊富',
    content: 'どら焼きのあんこは小豆から作るよ。小豆は食物繊維やたんぱく質が豊富で、お腹の調子を整える助けになるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'castella-zarame',
    category: 'モンスター別',
    target: 'ふわふわカステラ',
    title: 'カステラの底のざらめ',
    content: 'カステラの底についたざらめ糖のじゃりっとした食感が人気だよ。卵をたっぷり使うので、ふんわりしっとり焼き上がるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'corn-popcorn',
    category: 'モンスター別',
    target: 'ぷちぷちとうもろこし',
    title: 'とうもろこしは粒がはじける',
    content: 'ポップコーンは粒の中の水分が蒸気になってはじけるんだよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'broccoli-vitamin',
    category: 'モンスター別',
    target: 'もりもりブロッコリー',
    title: 'ブロッコリーはビタミン豊富',
    content: 'ブロッコリーはビタミンCが豊富な野菜だよ。茎も栄養があるので食べられるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'banana-ripen',
    category: 'モンスター別',
    target: 'ねこバナナ',
    title: 'バナナは置くと甘くなる',
    content: 'バナナは収穫したあとも熟していく果物だよ。皮に茶色い斑点が出るころが食べ頃だよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  {
    id: 'carrot-carotene',
    category: 'モンスター別',
    target: 'にんじんナイト',
    title: 'にんじんのオレンジ色のわけ',
    content: 'にんじんの色はカロテンという成分だよ。油と一緒に食べると吸収されやすいよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'キャラ',
  },
  // 2026/12/19 追加: モーション付きライブラリ素材8体の本線ボスの豆知識
  // クイズの答え・選択肢は現実の食べ物だけを使い、ゲームのキャラ名は出さない。
  {
    id: 'gingerbread-spice',
    category: 'モンスター別',
    target: 'ジンジャーブレッド将軍',
    title: 'ジンジャーブレッドはスパイスのクッキー',
    content: 'ジンジャーブレッドは、しょうがやシナモンを入れて焼くクッキーだよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: 'クリスマスに人型に作られることが多い、スパイスのクッキーはどれでしょう？',
    quizAnswer: 'ジンジャーブレッド',
    quizDistractors: ['ショートブレッド', 'ビスコッティ', 'マドレーヌ'],
    quizHint: 'お菓子の家の壁や屋根にも使われる、固めのクッキーだよ。',
  },
  {
    id: 'squid-freshness',
    category: 'モンスター別',
    target: 'ぷかぷかいか',
    title: 'いかは鮮度が命',
    content: 'いかは高たんぱくで低脂質だよ。鮮度が落ちやすいので新鮮なものを選ぼう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '腕が10本あり、体が透明なうちが新鮮なしるしの海の生き物はどれでしょう？',
    quizAnswer: 'いか',
    quizDistractors: ['たこ', 'えび', 'かに'],
    quizHint: '筒のような胴体で、水を噴射して泳ぐよ。',
  },
  {
    id: 'giant-squid-deep-sea',
    category: 'モンスター別',
    target: 'クラーケン大王',
    title: 'クラーケンのモデルは巨大イカとも',
    content: '伝説の巨大海獣クラーケンは、ダイオウイカがモデルとも言われるよ。目はとても大きいよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '深海に住み、動物の中でも最大級の大きな目を持つことで知られる生き物はどれでしょう？',
    quizAnswer: 'ダイオウイカ',
    quizDistractors: ['するめいか', 'ほたるいか', 'あおりいか'],
    quizHint: '10本の腕を持つ、深海の大きな仲間だよ。',
  },
  {
    id: 'taco-tortilla',
    category: 'モンスター別',
    target: 'ブリトーファイター',
    title: 'ブリトーはトルティーヤで包む',
    content: 'ブリトーは薄い生地で肉や野菜を巻いて包むメキシコの料理だよ。温かいうちがおいしいよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '薄い生地で具を巻いて包む、筒のような形のメキシコの料理はどれでしょう？',
    quizAnswer: 'ブリトー',
    quizDistractors: ['タコス', 'ナチョス', 'ケサディーヤ'],
    quizHint: '生地の名前はトルティーヤだよ。',
  },
  {
    id: 'arepa-corn',
    category: 'モンスター別',
    target: 'まるパンファイター',
    title: 'まるパンは焼きたてがおいしい',
    content: 'まるパンは丸く焼いたパンだよ。焼きたては外が香ばしく中がふんわりで、冷めると少しずつ固くなるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '丸く焼いて、中に具を挟んで食べることもあるパンはどれでしょう？',
    quizAnswer: 'まるパン',
    quizDistractors: ['食パン', 'クロワッサン', 'バゲット'],
    quizHint: '名前のとおり、丸い形だよ。',
  },
  {
    id: 'burger-balance',
    category: 'モンスター別',
    target: 'バーガーファイター',
    title: 'ハンバーガーは野菜と一緒に',
    content: 'ハンバーガーのパティはたんぱく質が豊富だよ。レタスやトマトなどの野菜と一緒に食べると、ビタミンも取れてバランスが良くなるよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: 'ひき肉を焼いたパティを、野菜と一緒に丸いパンで挟んだ料理はどれでしょう？',
    quizAnswer: 'ハンバーガー',
    quizDistractors: ['サンドイッチ', 'ホットドッグ', 'ピザ'],
    quizHint: 'チーズを載せたものは、名前の頭にチーズがつくよ。',
  },
  {
    id: 'pumpkin-storage',
    category: 'モンスター別',
    target: 'パンプキンナイト',
    title: 'かぼちゃは丸ごとが長持ち',
    content: 'かぼちゃは丸ごとなら長持ちするよ。切ったら冷蔵して早めに食べよう。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '丸ごとなら長持ちし、切ったら冷蔵するオレンジ色の野菜はどれでしょう？',
    quizAnswer: 'かぼちゃ',
    quizDistractors: ['さつまいも', 'にんじん', 'とうもろこし'],
    quizHint: 'ハロウィンで顔を彫って飾る野菜だよ。',
  },
  {
    id: 'cotton-candy-humidity',
    category: 'モンスター別',
    target: 'わたあめおばけ',
    title: 'わたあめは湿気に弱い',
    content: 'わたあめは、溶かした砂糖を細い糸のようにして空気を含ませたお菓子だよ。空気がたっぷりで軽いけど、湿気を吸うとしぼんでしまうよ。',
    usageIdeas: ['捕獲時のセリフ', 'ずかん説明'],
    format: 'クイズ',
    quizQuestion: '溶かした砂糖を糸のようにした、雲みたいなお祭りのお菓子はどれでしょう？',
    quizAnswer: 'わたあめ',
    quizDistractors: ['キャラメル', 'マシュマロ', 'あめ玉'],
    quizHint: '割り箸に巻きつけて、大きくふくらませて売られているよ。',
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
  const preferred = entries.find((entry) => entry.usageIdeas.includes(mode === 'capture' ? '捕獲時のセリフ' : 'ずかん説明')) || entries[0]!;
  return `豆知識： ${preferred.title}。${preferred.content}`;
}

function getLoadingTip(): KnowledgeEntry | null {
  return pickKnowledgeEntry({ usage: 'ロード画面tips' });
}

/* ---------------------------------------------------------
   2026/12/07 追加(ロード画面の見直し): 状況に合った豆知識の選択。
   ロード画面のテキストが状況に合っていないという実機フィードバックを受け、
   遷移の文脈(戦闘・海・料理・ステージ入場など)と、その場にいる種族に
   合う豆知識を優先して選ぶ。合うものが無ければ一般のロード画面tipsへ倒す。
   種族別(モンスター別)の豆知識は平易化済みなので、ロード画面でも読める。
--------------------------------------------------------- */
interface LoadingTipContext {
  kind?: string;
  species?: string[];
}

function pickRandomKnowledgeEntry(entries: KnowledgeEntry[]): KnowledgeEntry | null {
  if (!entries.length) return null;
  return entries[Math.floor(Math.random() * entries.length)] ?? null;
}

function getLoadingTipForContext(context: LoadingTipContext = {}): KnowledgeEntry | null {
  const tips = getKnowledgeEntries({ usage: 'ロード画面tips' });
  const pools: KnowledgeEntry[][] = [];

  // 1. その場の種族(戦闘相手・ステージの顔ぶれ)の豆知識
  const species = (context.species ?? []).filter((name) => typeof name === 'string' && name.length > 0);
  if (species.length) {
    pools.push(KNOWLEDGE_BANK.filter((entry) => entry.category === 'モンスター別' && species.includes(entry.target)));
  }

  // 2. 場面の種類に合う豆知識
  switch (context.kind) {
    case 'sea':
      // 海の移動・到着: 魚や魚介の豆知識
      pools.push(tips.filter((entry) => entry.target.includes('魚') || entry.id === 'vibrio-seafood'));
      pools.push(tips.filter((entry) => entry.category === '個別食材'));
      break;
    case 'cooking':
      // 料理の準備: 保存・冷蔵庫・期限の豆知識
      pools.push(tips.filter((entry) => entry.category === '保存技術' || entry.category === '冷蔵庫' || entry.category === '期限の仕組み'));
      break;
    case 'battle':
      // 戦闘: 栄養の豆知識(弱点の栄養素を思い出す助けになる)
      pools.push(tips.filter((entry) => entry.category === '栄養のまめ知識'));
      break;
    case 'stage':
    case 'stairs':
      // ステージ入場・階移動: 栄養と食材の豆知識
      pools.push(tips.filter((entry) => entry.category === '栄養のまめ知識' || entry.category === '個別食材'));
      break;
    default:
      break;
  }

  // 3. 一般のロード画面tips
  pools.push(tips);

  for (const pool of pools) {
    const picked = pickRandomKnowledgeEntry(pool);
    if (picked) return picked;
  }
  return null;
}

/**
 * 豆知識の門(そうびガチャのクイズゲート)用に、ランダムな4択クイズを1問作る。
 * (2026/12/09 変更) 問題文そのものが「？」で終わる問いかけで、答えと選択肢は
 * 現実の食べ物・食材・栄養・保存の言葉だけを使う(ゲームのキャラ名は出さない)。
 */
function getRandomQuizQuestion(excludeTitles: Set<string> | null = null): QuizQuestion | null {
  // 2026/12/09 変更: クイズは「現実の食べ物・栄養・保存」を直接聞く「？」形式だけを出す。
  // 問題文(quizQuestion)と現実の答え(quizAnswer)がそろった項目だけを出題プールにし、
  // target(ゲームのキャラ名のことがある)は選択肢にも正解にも使わない。
  // 間違い選択肢は、正解と同じ仲間の現実の食べ物などから選んだ quizDistractors を使う。
  // 2026/12/16 追加(要望): ヒント(quizHint)がある項目だけを出題プールにする。
  // ヒントの無い問題が出ないようにするための保証で、出題条件そのものは変えない。
  const pool = KNOWLEDGE_BANK.filter(e =>
    e.format === 'クイズ' && e.quizQuestion && e.quizQuestion.endsWith('？') &&
    e.quizAnswer && e.quizDistractors && e.quizDistractors.length >= 3 && e.quizHint);
  const filteredPool = excludeTitles && excludeTitles.size > 0
    ? pool.filter(e => !excludeTitles.has(e.title))
    : pool;
  if (filteredPool.length < 1) return null;

  const correct = filteredPool[Math.floor(Math.random() * filteredPool.length)]!;
  const distractors = [...new Set(correct.quizDistractors!.filter(d => d && d !== correct.quizAnswer))].slice(0, 3);
  if (distractors.length < 3) return null; // 候補が足りない場合はクイズなし(呼び出し側でフォールバック)

  const options = [correct.quizAnswer!, ...distractors];
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j]!, options[i]!];
  }

  return {
    question: correct.quizQuestion!,
    correctAnswer: correct.quizAnswer!,
    correctTitle: correct.title,
    correctContent: correct.content,
    options,
    hint: correct.quizHint!,
  };
}

window.KNOWLEDGE_BANK = KNOWLEDGE_BANK;
window.getKnowledgeEntries = getKnowledgeEntries;
window.pickKnowledgeEntry = pickKnowledgeEntry;
window.getMonsterKnowledgeEntries = getMonsterKnowledgeEntries;
window.getNutritionKnowledgeEntries = getNutritionKnowledgeEntries;
window.getMonsterKnowledgeLine = getMonsterKnowledgeLine;
window.getLoadingTip = getLoadingTip;
window.getLoadingTipForContext = getLoadingTipForContext;
window.getRandomQuizQuestion = getRandomQuizQuestion;
