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
    target: 'チョコおばけ',
    title: 'ブルーム現象',
    content: 'チョコ表面が白っぽくなるのは、カビではなく温度変化で脂肪や糖が浮き出た現象。食べても問題ない。',
    usageIdeas: ['捕獲時のセリフ', '図鑑説明'],
    format: 'わざ名',
    quizQuestion: '表面が白っぽくなるのは、カビではなく温度変化で脂肪や糖が浮き出た現象。食べても問題ない。',
  },
  {
    id: 'cake-cream-weakness',
    category: 'モンスター別',
    target: 'ホールケーキ王',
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
    format: 'わざ名',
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
    format: '図鑑・セリフのみ',
    quizQuestion: '追熟しない果物の代表格。だから農家さんは色づいたその日その日にこまめに収穫する必要がある。',
  },
  {
    id: 'melon-ripening',
    category: 'モンスター別',
    target: 'マスクメロン将軍',
    title: '丸ごとは長持ち＋追熟',
    content: '皮が天然のバリアになるので、見た目より長持ち。メロンは収穫後も追熟して甘くなる。',
    usageIdeas: ['図鑑説明'],
    format: '図鑑・セリフのみ',
    quizQuestion: '皮が天然のバリアになるので、見た目より長持ち。収穫後も追熟して甘くなるタイプの果物。',
  },
  {
    id: 'pineapple-ripening',
    category: 'モンスター別',
    target: 'パイナップル鎧武者',
    title: '丸ごとは長持ち＋収穫後は追熟しない',
    content: '皮が天然のバリアになるので、見た目より長持ち。ただしパイナップルはメロンと違って収穫後は追熟しない(甘くならない)ので、切る前が食べ頃の見極めどき。',
    usageIdeas: ['図鑑説明'],
    format: '図鑑・セリフのみ',
    quizQuestion: '皮が天然のバリアになるので、見た目より長持ち。ただし収穫後は追熟しない(甘くならない)ので、切る前が食べ頃の見極めどき。',
  },
  {
    id: 'dango-starch-aging',
    category: 'モンスター別',
    target: 'みたらし団子三兄弟',
    title: 'デンプンの老化',
    content: '串団子は焼き目がついた分だけ乾燥が早く、当日中に食べきるのが基本。硬くなるのは腐敗ではなく、デンプンの老化という別の劣化現象。',
    usageIdeas: ['図鑑説明'],
    format: 'わざ名',
    quizQuestion: '焼き目がついた分だけ乾燥が早く、当日中に食べきるのが基本。硬くなるのは腐敗ではなく、デンプンの老化という別の劣化現象。',
  },
  {
    id: 'dango-starch-aging-2',
    category: 'モンスター別',
    target: '大福おばけ',
    title: 'デンプンの老化',
    content: '大福はあんこの水分がお餅側へじわじわ移るため、時間がたつほど餅が乾いて硬くなる。これも腐敗ではなく、デンプンの老化という劣化現象。',
    usageIdeas: ['図鑑説明'],
    format: 'わざ名',
    quizQuestion: '包んだあんこの水分が皮側へじわじわ移るため、時間がたつほど皮が乾いて硬くなる。これも腐敗ではなく、デンプンの老化という劣化現象。',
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
    format: '図鑑・セリフのみ',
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
    quizQuestion: '常温に置くとヒスタミンが増える魚のなかま。ヒスタミンは加熱しても壊れないので、「焼けば安全」とは限らない。足が早いので釣ったらすぐ冷やしたい。',
  },
  {
    id: 'vibrio-seafood',
    category: '個別食材',
    target: '腸炎ビブリオ',
    title: '夏の魚介の食中毒の定番',
    content: '海水にすむ菌で、夏の生の魚介が原因になりやすい。増える速さがとても速いが、真水や低温には弱いので、魚は釣ったらすぐ冷やして洗うのがコツ。',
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
    title: '冷凍焼けは劣化であり腐敗ではない',
    content: '-18℃以下だと微生物はほぼ活動停止し、理論上腐らないが、乾燥・酸化による「冷凍焼け」は起こる。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '-18℃以下という庫内でいちばん低い温度帯。微生物の活動はほぼ止まり理論上は腐らないが、乾燥や酸化による劣化(いわゆる「焼け」)までは防げない場所。',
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
    content: '野菜は乾燥に弱いため、野菜室は冷蔵室とわざと湿度条件を変えている。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '乾燥に弱い食材のため、他の場所とわざと湿度条件を変えている庫内の収納スペース。',
  },
  {
    id: 'banana-tomato-potato',
    category: '冷蔵庫',
    target: 'バナナ・トマト・じゃがいも',
    title: '冷やしすぎ厳禁な食材',
    content: '熱帯・亜熱帯原産の食材は低温障害を起こす。バナナの皮が黒くなるのはこれが原因。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '熱帯・亜熱帯原産の食材は冷やしすぎると低温障害を起こす。皮が黒く変色する食材もこのグループ。',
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
    quizQuestion: 'どちらも未開封・正しい保存方法を守っていることが前提の数字で、開封後は関係なく早めに食べる必要がある、その2種類の期限表示。',
  },
  {
    id: 'best-before-margin',
    category: '期限の仕組み',
    target: '賞味期限',
    title: '安全マージン込みの数字',
    content: '賞味期限はメーカーの検査結果に、さらに安全係数をかけて短めに表示されていることが多い。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: 'メーカーの検査結果に、さらに安全係数をかけて短めに表示されていることが多い数字。',
  },
  {
    id: 'salt-pickling',
    category: '保存技術',
    target: '塩漬け',
    title: '浸透圧で水分を奪う',
    content: '梅干し・塩鮭・塩辛が長期保存できるのも同じ理屈。浸透圧で食材の水分が外に出て菌が生きられなくなる。',
    usageIdeas: ['ロード画面tips'],
    format: 'わざ名',
  },
  {
    id: 'vinegar-pickling',
    category: '保存技術',
    target: '酢漬け',
    title: 'pHを下げて菌を防ぐ',
    content: 'ピクルスや南蛮漬けは酢の強い酸性でpHを下げ、多くの腐敗菌が生きられない環境にしている。',
    usageIdeas: ['ロード画面tips'],
    format: 'わざ名',
  },
  {
    id: 'drying',
    category: '保存技術',
    target: '乾燥',
    title: '水分を物理的に抜く',
    content: '干し柿やドライフルーツは水分そのものを抜く方式。どの保存法も「水分活性を下げる」という共通ゴールに向かう。',
    usageIdeas: ['ロード画面tips'],
    format: 'わざ名',
  },
  {
    id: 'fermentation-same-process',
    category: '発酵と腐敗',
    target: '発酵体システム全体',
    title: '発酵と腐敗は同じ現象',
    content: '科学的には発酵も腐敗も微生物が食材を分解しているだけの同じプロセス。人間に都合が良い結果を発酵、悪い結果を腐敗と呼び分けている。',
    usageIdeas: ['発酵体の説明テキストの根拠'],
    format: 'クイズ',
    quizQuestion: '科学的には全く同じ、微生物が食材を分解しているだけのプロセス。人間にとって都合が良いか悪いかで呼び方が変わる、良い面と悪い面をあわせ持つ現象のしくみ全体。',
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
    content: '製造日〜賞味期限を3等分し、最初の3分の1を過ぎると入荷させない、次の3分の1で撤去、という日本独自の厳しい商慣習。',
    usageIdeas: ['どうぐや店員のセリフ'],
    format: 'クイズ',
    quizQuestion: '製造日から期限までをある基準で区切り、最初の区切りを過ぎたら入荷させず、次の区切りで店頭から撤去するという、日本独自の厳しい商慣習。',
  },
  {
    id: 'honey-never-rots',
    category: '個別食材',
    target: 'はちみつ',
    title: 'ほぼ腐らない食品の代表',
    content: '水分が少なく弱い酸性のため微生物が繁殖できない。古代エジプトの墓から見つかったはちみつが今でも食べられる逸話もある。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '水分が少なく弱い酸性のため微生物が繁殖できない、ほぼ腐らない食品の代表。古代エジプトの墓から見つかったものが今でも食べられる逸話もある。',
  },
  {
    id: 'salt-sugar-never-rots',
    category: '個別食材',
    target: '塩・砂糖',
    title: '理論上、賞味期限がない',
    content: '水分活性が低すぎて微生物が繁殖できないため。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
    quizQuestion: '水分活性が低すぎて微生物が繁殖できないため、理論上は賞味期限が存在しないとされる調味料のなかま。',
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
    content: '鉄は赤血球のヘモグロビンなどをつくる材料のひとつ。不足が続くと、鉄欠乏性貧血につながることがある。ただし、ゲーム内の「ミネラル」は鉄だけを表すものではなく、これは学習用の代表例。',
    usageIdeas: ['ロード画面tips', '学習の回廊'],
    format: 'クイズ',
    quizQuestion: '赤血球のヘモグロビンなどをつくる材料のひとつ。不足が続くと、ある貧血につながることがある栄養素は？',
  },
  {
    id: 'nutrition-vitamin-c-scurvy',
    category: '栄養のまめ知識',
    target: '壊血病',
    title: 'ビタミンC不足で起こる病気',
    content: 'ビタミンCの重い不足が長く続くと、壊血病につながることがある。歯ぐきの腫れや出血、傷の治りにくさなどが知られている。ゲーム内の「ビタミン」はビタミンCだけを表すものではなく、これは学習用の代表例。',
    usageIdeas: ['ロード画面tips', '学習の回廊'],
    format: 'クイズ',
    quizQuestion: '重い不足が長く続くと、歯ぐきの腫れや出血、傷の治りにくさにつながることがあるビタミンは？',
  },
  {
    id: 'nutrition-vitamin-d-rickets',
    category: '栄養のまめ知識',
    target: 'ビタミンD欠乏性くる病',
    title: '骨にはカルシウムだけでなくビタミンDも関わる',
    content: 'ビタミンDはカルシウムやリンの吸収と骨の石灰化に関わる。不足が続くと、小児ではビタミンD欠乏性くる病、成人では骨軟化症につながることがある。ゲーム内の「ミネラル」や「ビタミン」だけで病気を診断する仕組みではない。',
    usageIdeas: ['ロード画面tips', '学習の回廊'],
    format: 'クイズ',
    quizQuestion: 'カルシウムやリンの吸収と骨の石灰化に関わり、不足が続くと小児のくる病につながることがある栄養素は？',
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
