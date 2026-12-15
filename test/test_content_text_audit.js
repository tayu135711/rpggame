// 2026/12/11 追加(文章点検): プレイヤー向け文章の誤字・表記ゆれ修正の再発防止。
// 統一形(コイン/たんぱく質/ケガ二マン/たな卸し/ずかん/れいぞうこ 等)を固定する。
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
let failures = 0;
function check(name, cond, detail) {
  if (!cond) { failures++; console.error(`FAIL: ${name}${detail ? ' — ' + detail : ''}`); }
  else console.log(`ok: ${name}`);
}

const jsFiles = fs.readdirSync(path.join(root, 'js')).filter(f => f.endsWith('.ts'));
const sources = {};
for (const f of jsFiles) sources[f] = fs.readFileSync(path.join(root, 'js', f), 'utf8');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const allJs = Object.values(sources).join('\n');

// コメントを除いた行だけを見る(プレイヤー向け文字列の検査)
// 行末コメントは、文字列リテラル(' " `、テンプレートの ${} 内のコードを含む)と
// 正規表現リテラルの内側でない // 以降だけを落とす。引用符より後ろにある
// 行末コメント(例: foo('x'); // 閉じた…)を残すと、コメント中の語を
// プレイヤー向け文字列と誤検出するため。
function stripLineComment(line) {
  // スタック: { quote } は文字列内、{ brace } はコード内
  // (brace はテンプレート埋め込み ${} の深さ。0 になったらテンプレートへ戻る)
  const stack = [{ brace: -1 }];
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const top = stack[stack.length - 1];
    if (top.quote) {
      if (ch === '\\') { i++; continue; }
      if (top.quote === '`' && ch === '$' && line[i + 1] === '{') {
        stack.push({ brace: 1 });
        i++;
        continue;
      }
      if (ch === top.quote) stack.pop();
      continue;
    }
    if (ch === '/' && line[i + 1] === '/') return line.slice(0, i);
    if (ch === "'" || ch === '"' || ch === '`') { stack.push({ quote: ch }); continue; }
    if (ch === '{' && top.brace >= 0) top.brace++;
    else if (ch === '}' && top.brace >= 0 && --top.brace === 0) stack.pop();
    else if (ch === '/') {
      // 正規表現リテラル(/['"]/ 等)の中の引用符で文字列状態に入らないよう読み飛ばす。
      // 直前の非空白文字が値の終わりなら割り算とみなす
      const prev = line.slice(0, i).trimEnd().slice(-1);
      if (prev === '' || '(=:[,!&|?;{+-*%<>^~'.includes(prev) || /(?:return|typeof|case)$/.test(line.slice(0, i).trimEnd())) {
        let inClass = false;
        for (i++; i < line.length; i++) {
          if (line[i] === '\\') i++;
          else if (line[i] === '[') inClass = true;
          else if (line[i] === ']') inClass = false;
          else if (line[i] === '/' && !inClass) break;
        }
      }
    }
  }
  return line;
}
function codeLines(src) {
  const noBlock = src.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  for (const line of noBlock.split('\n')) {
    const t = line.trim();
    if (t.startsWith('//') || t.startsWith('*')) continue;
    out.push(stripLineComment(line));
  }
  return out;
}
const allCode = jsFiles.flatMap(f => codeLines(sources[f])).join('\n');

// §1 誤字・名称ミス
check('混線セリフが2行に分かれている', allJs.includes("おまえも こしあん派だよな！") && allJs.includes("いーや、つぶあんだ！"));
check('海の精霊の試練', allJs.includes('海の精霊の試練を受ける') && !allJs.includes('海の精霊という試練'));
check('タケオに取りついて', allJs.includes('タケオに取りついて') && !allJs.includes('タケオを取りついて'));
check('高野豆腐将軍の仲間', allJs.includes('高野豆腐将軍の仲間を傷ませた') && !allJs.includes('干し柿の将軍'));
check('増えることだけ', allJs.includes('止まるのは「増えること」だけ'));
check('MPのくすり(ポーション表記なし)', !allCode.includes('MPのポーション'));
check('選択肢ラベルと発話の主語一致', allJs.includes("label: 'タケオが魚を集めすぎました。ごめんなさい'"));
check('栄養の余韻の説明が実態どおり', allJs.includes('栄養の余韻：最初の1回は栄養が減らない'));
check('紋章共鳴トーストの空白', allJs.includes('三つの紋章が共鳴した！ 入口に隠し宝箱が現れた'));

// §2 旧仕様
check('出航港の説明', indexHtml.includes('船は、選んでいるステージの港から出航します'));
check('胃袋の説明', indexHtml.includes('胃袋が空でステージに入れないとき'));
check('傷んだ仲間の説明', indexHtml.includes('プレゼントで期限を戻せば元に戻ることがあります'));
check('ステージ4は綱橋', allJs.includes('綱橋を わたって すすむ') && !allCode.includes('いかだで すすむ') && !allCode.includes('イカダで進む'));
check('ステージ13は光る道', allJs.includes('光る道を たどって すすむ') && !allCode.includes('見つからないように すすむ'));
check('紋章ヒントは決定操作で出し分け', sources['maze-stage9.ts'].includes('${interactPressLabel()} 調べる') && !sources['maze-stage9.ts'].includes('Zで調べる'));
check('部屋コードは6文字', indexHtml.includes('6文字のコードを入力') && indexHtml.includes('6文字の英数字です') && allJs.includes('部屋コード（6文字）'));

// §3 一人称
check('クイズ選択肢に一人称なし', !allJs.includes('ぼくたちが元気な期限') && allJs.includes('期限切れでも元気な期限'));

// §4 表記ゆれの統一形
check('ケガ二マン(漢字の二)', !allCode.includes('ケガニマン') && allJs.includes('ケガ二マンへの へんじ'));
check('たな卸し統一', !allCode.includes('棚卸しラッシュ') && !allCode.includes('棚卸しベル') && allJs.includes('たな卸しラッシュ'));
check('通貨はコイン(G表記なし)', !/\}G(?![A-Za-z])/.test(allCode) && !/\dG(?![A-Za-z])/.test(allCode));
check('か月統一', !allCode.includes('ヶ月'));
check('半角数字(3割引き/4時間)', !allCode.includes('３割引き') && !allCode.includes('四時間') && allJs.includes('3割引き'));
check('マイナス18度', !allCode.includes('−18℃') && allJs.includes('マイナス18度'));
check('しんかした統一', !allCode.includes('に進化した！') && allJs.includes('にしんかした！'));
check('こうげきりょく統一', !allCode.includes('こうげき力') && !allCode.includes('ぼうぎょ力'));
check('みかた全員統一', !allCode.includes('なかま全員'));
check('からみつかれて統一', !allCode.includes('絡めとられた') && allJs.includes('からみつかれて 動けない'));
check('ふっかつ統一', !allCode.includes('復活！') && allJs.includes('ふっかつ！'));
check('しょうり/はいぼく統一', !allCode.includes('勝利！') && !allCode.includes('敗北…') && allJs.includes('しょうり！'));
check('助数詞は匹', !/\dひき|\dぴき|\}ひき|\}ぴき/.test(allCode));
check('かい表記', !/\d+階(?!層)/.test(allCode));
check('とじる統一', !allCode.includes('閉じる') && !allCode.includes('閉じた'));
check('おいし統一', !allCode.includes('美味し'));
check('日本庭園/パン屋さんのしま', allJs.includes('日本庭園の しま') && allJs.includes("name:'パン屋さんのしま'"));
check('装備部位の表示ラベル', allJs.includes("newEquip.part === '頭' ? 'あたま'") && allJs.includes('あたま・からだ・あしの 3つを'));

// たんぱく質: 録音済みタケオ行(voice: takeo_*)以外にタンパク質が残っていないこと
{
  const bad = [];
  for (const f of jsFiles) {
    const lines = sources[f].replace(/\/\*[\s\S]*?\*\//g, '').split('\n');
    lines.forEach((line, i) => {
      if (!line.includes('タンパク質')) return;
      const t = line.trim();
      if (t.startsWith('//') || t.startsWith('*')) return;
      const quoted = line.match(/['"`]([^'"`]*)['"`]/g) || [];
      if (!quoted.some(q => q.includes('タンパク質'))) return; // コメント内の言及は対象外
      const ctx = [lines[i - 1] || '', line, lines[i + 1] || ''].join('\n');
      if (/takeo_\d+/.test(ctx)) return; // 録音済みタケオ行は文言を変えない
      bad.push(`${f}:${i + 1}`);
    });
  }
  check('たんぱく質統一(タケオ録音行を除く)', bad.length === 0, bad.join(', '));
  check('タケオ録音行のタンパク質は保持', sources['story.ts'].includes("voice: 'takeo_092', text: '甘いものは タンパク質が不足しがちだ"));
}

// ずかん: 固有名(黄金の図鑑台/図鑑マスター/図鑑台)以外の図鑑が文字列に残っていないこと
{
  const bad = [];
  for (const f of jsFiles) {
    for (const line of codeLines(sources[f])) {
      if (!line.includes('図鑑')) continue;
      const stripped = line.replace(/黄金の図鑑台|図鑑マスター|図鑑台/g, '');
      if (stripped.includes('図鑑') && /['"`]/.test(line) && /図鑑/.test(stripped.split(/['"`]/).join(''))) {
        // 文字列リテラル内かどうかを粗く判定: 引用符の内側に図鑑が残る行だけ拾う
        const m = line.match(/['"`]([^'"`]*図鑑[^'"`]*)['"`]/g);
        if (m && m.some(s => s.replace(/黄金の図鑑台|図鑑マスター|図鑑台/g, '').includes('図鑑'))) bad.push(`${f}: ${line.trim().slice(0, 60)}`);
      }
    }
  }
  check('ずかん統一(固有名を除く)', bad.length === 0, bad.slice(0, 3).join(' / '));
}

// §6 事実修正
check('タラバガニの脚は8本に見えて10本', allJs.includes('あしは8本に見えて実は10本'));
check('船長はカビカビ船長', allJs.includes('船長はカビカビ船長だぜ？') && !allCode.includes('船長はカビの皇帝'));
check('大福の水分移動の向き', allJs.includes('餅の水分があんこに移って'));
check('ヒスタミンの説明', allJs.includes('食中毒の原因になる物質'));
check('食中毒確率の表示', sources['island-life.ts'].includes('食中毒確率-${Math.round(calc.poisonResist * 100)}%') && !sources['island-life.ts'].includes('食中毒耐性+'));
check('野いちご報酬の説明', allJs.includes("'野いちごを3こ手に入れた！'") && !allCode.includes('家具の素材として野いちご'));

if (failures > 0) { console.error(`\n${failures}件の失敗`); process.exit(1); }
console.log('\n文章点検テスト: 全て合格');
