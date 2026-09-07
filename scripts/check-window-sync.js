#!/usr/bin/env node
/**
 * check-window-sync.js
 * ---------------------------------------------------------------
 * 2026/09/01 追加。
 *
 * このプロジェクトはclassicスクリプト(index.htmlに直接<script>で読み込む方式)
 * 前提で、ファイルをまたいだ状態共有を「window.X = X」という手動エクスポートで
 * 行っている箇所が多数ある。もともとは var X = ... だったコードをTS移行の際に
 * let X = ... に変えたことで、以下のバグパターンが何度も発生した:
 *
 *   window.X = X;      // ファイル読み込み時に1回だけ実行(この時点の値を"コピー")
 *   function reset() {
 *     X = newValue;     // ローカル変数を再代入するだけ。window.X は更新されない
 *   }
 *
 * var 時代は X と window.X が同一の実体だったため自動で同期していたが、
 * let に変えると「値のコピーを1回渡しただけ」になり、以後ずっとズレたままになる。
 * (allyModels / battleState / dialogueOpen / fishingStartConfirmOpen などで
 *  実際に発生し、味方の攻撃モーション消失などの不具合を引き起こした)
 *
 * このスクリプトは、
 *   1. `let NAME = ...` で宣言され、
 *   2. どこかで `window.NAME = NAME;` の形でエクスポートされていて、
 *   3. NAMEへの素の再代入(NAME = ...)が、直後数行以内に `window.NAME = ` の
 *      再同期を伴わずに行われている
 * ケースを機械的に検出して警告する。100%の精度ではなく「怪しい箇所を洗い出す」
 * ためのツールなので、検出されたら手動で実害があるか確認すること
 * (window.NAMEを他ファイルから一度も読んでいないなら実害はない)。
 *
 * 使い方: node scripts/check-window-sync.js
 *         (npm run check:window-sync でも同じ)
 * ---------------------------------------------------------------
 */

const fs = require('fs');
const path = require('path');

const JS_DIR = path.join(__dirname, '..', 'js');

function readAllTsFiles() {
  return fs.readdirSync(JS_DIR)
    .filter(f => f.endsWith('.ts'))
    .map(f => path.join(JS_DIR, f));
}

function loadSources(files) {
  const srcs = {};
  for (const f of files) {
    srcs[f] = fs.readFileSync(f, 'utf8');
  }
  return srcs;
}

function findAllWindowExportedNames(srcs) {
  const names = new Set();
  for (const src of Object.values(srcs)) {
    const re = /window\.([A-Za-z0-9_]+)/g;
    let m;
    while ((m = re.exec(src))) names.add(m[1]);
  }
  return names;
}

function isFunctionDeclared(name, src) {
  return new RegExp(`\\bfunction\\s+${name}\\s*\\(`).test(src);
}

function findLetDeclaration(name, srcs) {
  for (const [file, src] of Object.entries(srcs)) {
    if (new RegExp(`\\blet\\s+${name}\\b`).test(src)) {
      return file;
    }
  }
  return null;
}

function scanForUnsyncedReassignments(name, srcs) {
  const findings = [];
  for (const [file, src] of Object.entries(srcs)) {
    const lines = src.split('\n');

    // このファイル内で `name` への再代入が「関数の外(=モジュール読み込み時に1回だけ
    // 実行されるトップレベルコード)」で起きているか、ブレース深さを追いながら判定する。
    // fusionShopRenderer 等のように「トップレベルのif文の中で1回だけ初期化 →
    // その後(同じくトップレベルで)window.X = X を書く」パターンは、var時代の
    // 自動同期と実質同じ安全性があるため誤検知として除外したい。
    //
    // やり方: 「function ... { 」を見つけた行のdepthを関数の開始点として記録し、
    // depthがそこまで下がったら関数を抜けたとみなす、というスタックを1回だけなめて作る。
    let depth = 0;
    const funcStartDepths = [];
    const isInsideFunctionAt = new Array(lines.length).fill(false);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      isInsideFunctionAt[i] = funcStartDepths.length > 0;

      const opens = (line.match(/{/g) || []).length;
      const closes = (line.match(/}/g) || []).length;
      const isFuncOpenLine = /\bfunction\s*[A-Za-z0-9_]*\s*\([^)]*\)[^{]*\{/.test(line);

      if (isFuncOpenLine) {
        // この行で開いた分の { も含めた、関数本体の depth を記録する
        funcStartDepths.push(depth + opens);
      }
      depth += opens - closes;
      while (funcStartDepths.length > 0 && depth < funcStartDepths[funcStartDepths.length - 1]) {
        funcStartDepths.pop();
      }
    }

    // トップレベル(関数の外)にある `window.NAME =` 行の最後の行番号
    let lastTopLevelExportLine = -1;
    for (let i = 0; i < lines.length; i++) {
      if (isInsideFunctionAt[i]) continue;
      if (new RegExp(`^\\s*window\\.${name}\\b`).test(lines[i])) lastTopLevelExportLine = i;
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (new RegExp(`\\blet\\s+${name}\\b`).test(line)) continue; // 宣言行はスキップ
      if (new RegExp(`\\bconst\\s+${name}\\b`).test(line)) continue; // ローカルconstでの読み取りシャドーはスキップ
      if (new RegExp(`^\\s*window\\.${name}\\b`).test(line)) continue; // エクスポート行自体はスキップ
      const reassignRe = new RegExp(`(?<![.\\w])${name}\\s*=(?!=)`);
      if (!reassignRe.test(line)) continue;

      // ケースA: 同じ関数スコープの中(コメント等を挟んでいてもOK)のどこかで
      // window.NAME= の再同期が行われていれば安全とみなす。関数の外(トップレベル)の
      // 再代入の場合は、ファイル末尾までの範囲を対象にする。
      let scopeEnd = i;
      if (isInsideFunctionAt[i]) {
        while (scopeEnd + 1 < lines.length && isInsideFunctionAt[scopeEnd + 1]) scopeEnd++;
      } else {
        scopeEnd = lines.length - 1;
      }
      const scopeText = lines.slice(i, scopeEnd + 1).join('\n');
      if (new RegExp(`window\\.${name}\\s*=`).test(scopeText)) continue;

      // ケースB: 関数の外(トップレベル)での再代入で、かつそれより後ろに同じくトップレベルの
      // window.NAME= がある → モジュール読み込み時の1回限りの初期化として安全
      if (!isInsideFunctionAt[i] && lastTopLevelExportLine > i) continue;

      findings.push({ file: path.relative(path.join(__dirname, '..'), file), line: i + 1, text: line.trim() });
    }
  }
  return findings;
}

function isReadFromOtherFile(name, declFile, srcs) {
  for (const [file, src] of Object.entries(srcs)) {
    if (file === declFile) continue;
    if (new RegExp(`window\\.${name}\\b`).test(src)) return true;
  }
  return false;
}

function main() {
  const files = readAllTsFiles();
  const srcs = loadSources(files);
  const names = findAllWindowExportedNames(srcs);

  let realIssueCount = 0;
  let lowRiskCount = 0;

  const realIssues = [];
  const lowRiskIssues = [];

  for (const name of Array.from(names).sort()) {
    const declFile = findLetDeclaration(name, srcs);
    if (!declFile) continue; // const/varやfunctionはこのバグパターンの対象外
    if (isFunctionDeclared(name, srcs[declFile])) continue;

    const findings = scanForUnsyncedReassignments(name, srcs);
    if (findings.length === 0) continue;

    const crossFileRead = isReadFromOtherFile(name, declFile, srcs);
    const entry = { name, declFile: path.relative(path.join(__dirname, '..'), declFile), findings };

    if (crossFileRead) {
      realIssues.push(entry);
      realIssueCount += findings.length;
    } else {
      lowRiskIssues.push(entry);
      lowRiskCount += findings.length;
    }
  }

  console.log('====================================================');
  console.log(' window同期チェック (let宣言 + window.X=X の再同期漏れ検出)');
  console.log('====================================================\n');

  if (realIssues.length === 0 && lowRiskIssues.length === 0) {
    console.log('怪しい箇所は見つかりませんでした。');
    return;
  }

  if (realIssues.length > 0) {
    console.log(`[要確認] 他ファイルから window.X 経由で読まれている変数 (${realIssueCount}箇所):\n`);
    for (const { name, declFile, findings } of realIssues) {
      console.log(`  ● ${name}  (宣言: ${declFile})`);
      for (const f of findings) {
        console.log(`      ${f.file}:${f.line}   ${f.text}`);
      }
    }
    console.log('');
  }

  if (lowRiskIssues.length > 0) {
    console.log(`[参考] 同じ再同期漏れパターンだが、window.X を読む他ファイルが見つからない変数 (${lowRiskCount}箇所。実害なしの可能性が高い):\n`);
    for (const { name, declFile } of lowRiskIssues) {
      console.log(`  - ${name}  (宣言: ${declFile})`);
    }
    console.log('');
  }

  console.log('※ このスクリプトは「怪しい箇所の洗い出し」用です。誤検知もあり得るので、');
  console.log('  [要確認] に出た項目は実際に該当コードを読んで実害を判断してください。');

  if (realIssues.length > 0) {
    process.exitCode = 1;
  }
}

main();
