/*
  トップレベル宣言の重複チェック (2026/12/04 追加・段階4 C-2 ①)

  背景: このゲームは約93本のクラシックスクリプトを src/main.ts の legacyScripts の
  順番で読み込む。全部が同じグローバルスコープを共有するため、別ファイルに同名の
  const/let/class があると読み込み自体が落ち (過去に EVENT_STAGE_NAMES の重複で発生)、
  var/function の重複は黙って後勝ちで上書きされる。
  このテストは legacyScripts の全ファイルを oxc パーサ (rolldown/experimental の
  parseSync) で実際に構文解析し、トップレベルの実行時宣言 (const/let/var/function/
  class/enum/namespace) に同名の重複が無いことを見張る。
  型だけの宣言 (interface/type) は実行時に消えるので対象外。関数の中の同名変数や
  オブジェクトのプロパティも、トップレベルだけを見るので誤検出しない。
*/
const fs = require('fs');
const path = require('path');
const { parseSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

/** 分割代入パターンから束縛名を全部集める */
function bindingNames(id, out) {
  if (!id) return;
  if (id.type === 'Identifier') { out.push(id.name); return; }
  if (id.type === 'ObjectPattern') {
    for (const p of id.properties) {
      if (p.type === 'Property') bindingNames(p.value, out);
      else if (p.type === 'RestElement') bindingNames(p.argument, out);
    }
    return;
  }
  if (id.type === 'ArrayPattern') {
    for (const el of id.elements) {
      if (!el) continue;
      bindingNames(el.type === 'RestElement' ? el.argument : el, out);
    }
    return;
  }
  if (id.type === 'AssignmentPattern') bindingNames(id.left, out);
}

console.log('\n[トップレベル宣言の重複チェック]');
const mainSrc = read('src/main.ts');
const legacyMatch = mainSrc.match(/const legacyScripts = \[([\s\S]*?)\];/);
check('src/main.ts から legacyScripts を取り出せる', !!legacyMatch);
const scripts = legacyMatch
  ? [...legacyMatch[1].matchAll(/'([^']+)'/g)].map((x) => x[1])
  : [];
check('読み込み対象が112ファイルある (走査が空振りしていない。2026/12/06 おまつり撤廃で97→96、12/07 釣り大会撤廃で96→95、12/08 クラウドセーブ追加で95→96、12/08 オンライン追加で96→98、12/09 ボスラッシュ20連戦追加で98→99、12/10 無限の島追加で99→100、12/11 獲得台帳追加で100→101、12/13 フィールド戦闘追加で101→102、12/13 Food_Monsters追加で102→103、12/13 龍GLB追加で103→104、12/13 ロックチョコゴーレム追加で104→105、12/13 Mint素材追加で105→106、12/16 海神ベヒモス追加で106→107、12/17 GLB素材追加で107→108、12/18 島の草追加で108→109、12/18 冷蔵庫追加で109→110、12/19 名前と見た目の小修正追加で110→111、大きな作り直し追加で111→112)', scripts.length === 112, String(scripts.length));

const seen = new Map(); // 名前 -> [{file, kind}]
const parseFailures = [];
let totalDeclarations = 0;
for (const rel of scripts) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) { parseFailures.push(`${rel} (ファイルが無い)`); continue; }
  let res;
  try {
    res = parseSync(rel, fs.readFileSync(file, 'utf8'));
  } catch (err) {
    parseFailures.push(`${rel} (パース例外: ${err && err.message})`);
    continue;
  }
  if (res.errors && res.errors.length > 0) {
    parseFailures.push(`${rel} (パースエラー ${res.errors.length} 件)`);
    continue;
  }
  for (const stmt of res.program.body) {
    let st = stmt;
    // export 付き宣言もトップレベル宣言として扱う
    if ((st.type === 'ExportNamedDeclaration' || st.type === 'ExportDefaultDeclaration') && st.declaration) {
      st = st.declaration;
    }
    const names = [];
    let kind = null;
    if (st.type === 'VariableDeclaration') {
      kind = st.kind; // const / let / var
      for (const d of st.declarations) bindingNames(d.id, names);
    } else if (st.type === 'FunctionDeclaration' && st.id) {
      kind = 'function'; names.push(st.id.name);
    } else if (st.type === 'ClassDeclaration' && st.id) {
      kind = 'class'; names.push(st.id.name);
    } else if (st.type === 'TSEnumDeclaration' && st.id) {
      kind = 'enum'; names.push(st.id.name); // enum は実行時にもオブジェクトが残る
    } else if (st.type === 'TSModuleDeclaration' && st.body && st.id && st.id.name) {
      kind = 'namespace'; names.push(st.id.name); // 中身のある namespace は実行時にも残る
    } else if (st.type === 'TSImportEqualsDeclaration' && st.id) {
      kind = 'import-equals'; names.push(st.id.name);
    } else {
      continue; // 式文・型だけの宣言 (interface/type/本体なし namespace) は対象外
    }
    totalDeclarations += names.length;
    for (const n of names) {
      if (!seen.has(n)) seen.set(n, []);
      seen.get(n).push({ file: rel, kind });
    }
  }
}
check('全ファイルが構文解析できる', parseFailures.length === 0, parseFailures.join(' / '));
check('トップレベル宣言を十分に拾えている (走査が空振りしていない)', totalDeclarations > 1000, String(totalDeclarations));

const duplicates = [...seen.entries()].filter(([, list]) => list.length > 1);
check(
  '同名のトップレベル宣言が重なっていない (同一ファイル内・ファイル間とも)',
  duplicates.length === 0,
  duplicates.map(([n, list]) => `${n}: ${list.map((x) => `${x.file} (${x.kind})`).join(' | ')}`).join('\n         '),
);

// 代表的な名前が、想定どおり1回だけ宣言されていること (走査の健全性チェック)
for (const probe of ['actuallyStartBattle', 'ENEMY_TYPES', 'resetFighterBattleStatus', 'resetEnemyBattleStatus']) {
  const list = seen.get(probe) || [];
  check(`「${probe}」は1回だけ宣言されている`, list.length === 1, JSON.stringify(list));
}

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
