const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

/**
 * Transitional phase-0 loader.
 *
 * The legacy game is still a set of classic scripts, so it cannot be imported
 * as an ES module yet. This extracts and evaluates the requested function from
 * the real source file. Once the function is exported from a .ts module, tests
 * should replace this helper with a normal import.
 *
 * 2026/08/24 フェーズ2追記: config.ts等に実際のTypeScript構文(型注釈/interface等)を
 * 書き始めたことで、抽出した関数ソースをそのまま vm.runInContext に渡すと
 * SyntaxError になるようになった(vmはプレーンJSしか理解できない)。
 * vite.config.ts の copyLegacyAssets と同じ考え方で、rolldownのtransformSync()を
 * 使って型注釈を剥がしてから実行するようにしている。
 */
function stripTypesIfTs(filename, source) {
  if (!filename.endsWith('.ts')) return source;
  const result = transformSync(filename, source);
  if (result.errors.length > 0) {
    const message = result.errors.map((e) => e.message ?? String(e)).join('\n');
    throw new Error(`[actual_logic_loader] ${filename} の型除去に失敗しました:\n${message}`);
  }
  return result.code;
}

function extractFunction(source, functionName) {
  const start = source.search(new RegExp(`(?:async\\s+)?function\\s+${functionName}\\s*\\(`));
  if (start < 0) throw new Error(`Function not found: ${functionName}`);

  // 引数リストの '(' から ')' を抜けて本体の '{' を見つける
  const paramStart = source.indexOf('(', start);
  let paramDepth = 0;
  let paramEnd = -1;
  let inQuote = null;
  let isEscaped = false;

  for (let i = paramStart; i < source.length; i++) {
    const ch = source[i];
    if (inQuote) {
      if (isEscaped) { isEscaped = false; continue; }
      if (ch === '\\') { isEscaped = true; continue; }
      if (ch === inQuote) inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { inQuote = ch; continue; }
    if (ch === '(') paramDepth++;
    if (ch === ')') {
      paramDepth--;
      if (paramDepth === 0) {
        paramEnd = i;
        break;
      }
    }
  }

  const bodyStart = source.indexOf('{', paramEnd >= 0 ? paramEnd : start);
  let depth = 0;
  let quote = null;
  let escaped = false;
  let lineComment = false;
  let blockComment = false;

  for (let i = bodyStart; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];

    if (lineComment) {
      if (ch === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (ch === '*' && next === '/') { blockComment = false; i += 1; }
      continue;
    }
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && next === '/') { lineComment = true; i += 1; continue; }
    if (ch === '/' && next === '*') { blockComment = true; i += 1; continue; }
    if (ch === '\"' || ch === "'" || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth += 1;
    if (ch === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`Unclosed function: ${functionName}`);
}

function loadActualFunction(relativeFile, functionName, globals = {}) {
  const filename = path.join(__dirname, '..', relativeFile);
  const rawSource = fs.readFileSync(filename, 'utf8');
  const source = stripTypesIfTs(filename, rawSource);
  const context = { ...globals };
  vm.createContext(context);
  const functionSource = extractFunction(source, functionName);
  vm.runInContext(`${functionSource}\nthis.__actualFunction = ${functionName};`, context, { filename });
  return { invoke: (...args) => context.__actualFunction(...args), context };
}

module.exports = { loadActualFunction };
