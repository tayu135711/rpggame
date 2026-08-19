const fs = require('fs');
const path = require('path');
const vm = require('vm');

/**
 * Transitional phase-0 loader.
 *
 * The legacy game is still a set of classic scripts, so it cannot be imported
 * as an ES module yet. This extracts and evaluates the requested function from
 * the real source file. Once the function is exported from a .ts module, tests
 * should replace this helper with a normal import.
 */
function extractFunction(source, functionName) {
  const start = source.search(new RegExp(`(?:async\\s+)?function\\s+${functionName}\\s*\\(`));
  if (start < 0) throw new Error(`Function not found: ${functionName}`);

  const bodyStart = source.indexOf('{', start);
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
  const source = fs.readFileSync(filename, 'utf8');
  const context = { ...globals };
  vm.createContext(context);
  const functionSource = extractFunction(source, functionName);
  vm.runInContext(`${functionSource}\nthis.__actualFunction = ${functionName};`, context, { filename });
  return { invoke: (...args) => context.__actualFunction(...args), context };
}

module.exports = { loadActualFunction };
