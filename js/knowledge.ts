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
  },
  {
    id: 'cake-cream-weakness',
    category: 'モンスター別',
    target: 'ホールケーキ王',
    title: '生クリームは一番の弱点',
    content: '丸ごとケーキは豪華に見えるが、生クリームは水分と乳脂肪が多く、実は一番足が早い食材。強そうなボスが一番デリケート。',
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
  },
  {
    id: 'strawberry-no-ripening',
    category: 'モンスター別',
    target: 'いちごタルト姫',
    title: 'いちごは追熟しない',
    content: '収穫した瞬間が一番おいしい状態で、そこから劣化する一方。だから足が早い。',
    usageIdeas: ['図鑑説明'],
    format: '図鑑・セリフのみ',
  },
  {
    id: 'strawberry-slime-no-ripening',
    category: 'モンスター別',
    target: 'いちごスライム',
    title: 'いちごは追熟しない',
    content: '収穫した瞬間が一番おいしい状態で、そこから劣化する一方。だから足が早い。',
    usageIdeas: ['図鑑説明'],
    format: '図鑑・セリフのみ',
  },
  {
    id: 'melon-ripening',
    category: 'モンスター別',
    target: 'マスクメロン将軍',
    title: '丸ごとは長持ち＋追熟',
    content: '皮が天然のバリアになるので、見た目より長持ち。メロンは収穫後も追熟して甘くなる。',
    usageIdeas: ['図鑑説明'],
    format: '図鑑・セリフのみ',
  },
  {
    id: 'pineapple-ripening',
    category: 'モンスター別',
    target: 'パイナップル鎧武者',
    title: '丸ごとは長持ち＋追熟',
    content: '皮が天然のバリアになるので、見た目より長持ち。メロンは収穫後も追熟して甘くなる。',
    usageIdeas: ['図鑑説明'],
    format: '図鑑・セリフのみ',
  },
  {
    id: 'dango-starch-aging',
    category: 'モンスター別',
    target: 'みたらし団子三兄弟',
    title: 'デンプンの老化',
    content: '餅・団子が硬くなるのは腐敗ではなく、デンプンの老化という別の劣化現象。',
    usageIdeas: ['図鑑説明'],
    format: 'わざ名',
  },
  {
    id: 'dango-starch-aging-2',
    category: 'モンスター別',
    target: '大福おばけ',
    title: 'デンプンの老化',
    content: '餅・団子が硬くなるのは腐敗ではなく、デンプンの老化という別の劣化現象。',
    usageIdeas: ['図鑑説明'],
    format: 'わざ名',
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
  },
  {
    id: 'matcha-pairing',
    category: 'モンスター別',
    target: '抹茶ロール',
    title: '素材と組み合わせの落差',
    content: '抹茶の粉自体は保存が効くが、生クリームと合わさった瞬間に足が早くなる。',
    usageIdeas: ['図鑑説明'],
    format: '図鑑・セリフのみ',
  },
  {
    id: 'fridge-slowdown',
    category: '冷蔵庫',
    target: '冷蔵庫全般',
    title: '冷蔵は殺菌でなく減速',
    content: '冷蔵庫は菌を殺しているのではなく、増える速度を遅らせているだけ。「入れれば安心」は半分だけ正解。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
  },
  {
    id: 'freezer-burn',
    category: '冷蔵庫',
    target: '冷凍庫',
    title: '冷凍焼けは劣化であり腐敗ではない',
    content: '-18℃以下だと微生物はほぼ活動停止し、理論上腐らないが、乾燥・酸化による「冷凍焼け」は起こる。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
  },
  {
    id: 'door-pocket',
    category: '冷蔵庫',
    target: 'ドアポケット',
    title: '庫内で一番不安定な場所',
    content: '開閉のたび外気が入るため、ドアポケットは温度が不安定。卵を入れがちだが実は向いていない。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
  },
  {
    id: 'vegetable-drawer',
    category: '冷蔵庫',
    target: '野菜室',
    title: 'あえて高湿度に設計',
    content: '野菜は乾燥に弱いため、野菜室は冷蔵室とわざと湿度条件を変えている。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
  },
  {
    id: 'banana-tomato-potato',
    category: '冷蔵庫',
    target: 'バナナ・トマト・じゃがいも',
    title: '冷やしすぎ厳禁な食材',
    content: '熱帯・亜熱帯原産の食材は低温障害を起こす。バナナの皮が黒くなるのはこれが原因。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
  },
  {
    id: 'expiration-safety',
    category: '期限の仕組み',
    target: '消費期限/賞味期限',
    title: '安全の期限とおいしさの期限',
    content: '消費期限は安全に食べられる期限で、賞味期限はおいしく食べられる期限。',
    usageIdeas: ['どうぐや店員のセリフ', '説明UI'],
    format: 'クイズ',
  },
  {
    id: 'expiration-unsealed',
    category: '期限の仕組み',
    target: '消費期限/賞味期限',
    title: '未開封が前提',
    content: 'どちらの期限も未開封・正しい保存方法が前提。開封したら期限に関わらず早めに食べる必要がある。',
    usageIdeas: ['どうぐや店員のセリフ'],
    format: 'クイズ',
  },
  {
    id: 'best-before-margin',
    category: '期限の仕組み',
    target: '賞味期限',
    title: '安全マージン込みの数字',
    content: '賞味期限はメーカーの検査結果に、さらに安全係数をかけて短めに表示されていることが多い。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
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
  },
  {
    id: 'food-loss-scale',
    category: '食品ロス',
    target: '日本の食品ロス',
    title: '日本の食品ロスの規模',
    content: '日本の食品ロスは年間約470万トン前後。国民一人当たり毎日お茶碗一杯分のご飯を捨てている計算とされる。',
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
  },
  {
    id: 'honey-never-rots',
    category: '個別食材',
    target: 'はちみつ',
    title: 'ほぼ腐らない食品の代表',
    content: '水分が少なく強い酸性のため微生物が繁殖できない。古代エジプトの墓から見つかったはちみつが今でも食べられる逸話もある。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
  },
  {
    id: 'salt-sugar-never-rots',
    category: '個別食材',
    target: '塩・砂糖',
    title: '理論上、賞味期限がない',
    content: '水分活性が低すぎて微生物が繁殖できないため。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
  },
  {
    id: 'rice-deteriorates',
    category: '個別食材',
    target: 'お米',
    title: '精米後から劣化する生鮮食品',
    content: '精米した瞬間から酸化が始まり、精米後2週間〜1ヶ月がおいしさのピークとされる。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
  },
  {
    id: 'egg-expiration',
    category: '個別食材',
    target: '卵',
    title: '期限は生食の安全基準',
    content: '賞味期限は「生で安全に食べられる期限」。加熱すればそれを過ぎても食べられることが多く、生食文化自体が日本特有。',
    usageIdeas: ['ロード画面tips'],
    format: 'クイズ',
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
  return entries[Math.floor(Math.random() * entries.length)];
}

function getMonsterKnowledgeEntries(monsterName: string): KnowledgeEntry[] {
  if (!monsterName) return [];
  return getKnowledgeEntries({ target: monsterName });
}

function getMonsterKnowledgeLine(monsterName: string, mode: 'capture' | 'dex' = 'capture'): string | null {
  const entries = getMonsterKnowledgeEntries(monsterName);
  if (!entries.length) return null;
  const preferred = entries.find((entry) => entry.usageIdeas.includes(mode === 'capture' ? '捕獲時のセリフ' : '図鑑説明')) || entries[0];
  if (!preferred) return null;
  return `豆知識: ${preferred.title}。${preferred.content}`;
}

function getLoadingTip(): KnowledgeEntry | null {
  return pickKnowledgeEntry({ usage: 'ロード画面tips' });
}

/**
 * 「モンスター別」以外の食の安全カテゴリ(期限の仕組み/発酵と腐敗/保存技術/冷蔵庫/食品ロス)の
 * 知識だけを集めたプール。学びの回廊の奇数番目の門(1,3番目)で使う。(2026/08/04 追加。16シートNo.4)
 */
function getFoodSafetyKnowledgeEntries(): KnowledgeEntry[] {
  return KNOWLEDGE_BANK.filter(entry => entry.category !== 'モンスター別');
}

/**
 * 豆知識の門(そうびガチャのクイズゲート)用に、ランダムな4択クイズを1問作る。
 * (2026/08/03 追加) 「この説明は何についての話？」形式:
 * 既存の豆知識バンクのcontentを問題文として見せ、targetを4択で当ててもらう。
 * 新しいクイズ専用データを別途用意しなくても、既存の豆知識バンクだけで成立する。
 */
function getRandomQuizQuestion(excludeTitles: Set<string> | null = null): QuizQuestion | null {
  const pool = KNOWLEDGE_BANK.filter(e => e.target && e.content);
  const filteredPool = excludeTitles && excludeTitles.size > 0
    ? pool.filter(e => !excludeTitles.has(e.title))
    : pool;
  if (filteredPool.length < 4) return null;

  const correct = filteredPool[Math.floor(Math.random() * filteredPool.length)];
  const otherTargets = [...new Set(filteredPool.filter(e => e.target !== correct.target).map(e => e.target))];
  // シャッフルして先頭3つをまちがい選択肢にする
  for (let i = otherTargets.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [otherTargets[i], otherTargets[j]] = [otherTargets[j], otherTargets[i]];
  }
  const distractors = otherTargets.slice(0, 3);
  if (distractors.length < 3) return null; // 候補が足りない場合はクイズなし(呼び出し側でフォールバック)

  const options = [correct.target, ...distractors];
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }

  return {
    question: correct.content,
    correctAnswer: correct.target,
    correctTitle: correct.title,
    options,
  };
}

(window as any).KNOWLEDGE_BANK = KNOWLEDGE_BANK;
(window as any).getKnowledgeEntries = getKnowledgeEntries;
(window as any).pickKnowledgeEntry = pickKnowledgeEntry;
(window as any).getMonsterKnowledgeEntries = getMonsterKnowledgeEntries;
(window as any).getMonsterKnowledgeLine = getMonsterKnowledgeLine;
(window as any).getLoadingTip = getLoadingTip;
(window as any).getFoodSafetyKnowledgeEntries = getFoodSafetyKnowledgeEntries;
(window as any).getRandomQuizQuestion = getRandomQuizQuestion;
