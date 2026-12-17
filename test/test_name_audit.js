/**
 * test/test_name_audit.js — 名前なし全件点検 (2026/12/13 新設)
 *
 * プレイヤーに見える名前を持つ定義すべてについて、空欄・空白のみ・
 * プレースホルダ（名前なし/未定 等）・英語キーそのまま表示・コレクション内の
 * 重複がないことを機械的に固定する。
 *
 * 意図的な伏せ表示は対象外として明示する:
 *  - ステージ11の名前「？？？」（クリアまで伏せる仕様、config.ts のコメント参照）
 *  - 図鑑の未捕獲・未発見港・タケオ自己紹介前の「？？？」
 *  - ナレーション行の話者名 ''（名前を出さない地の文）
 *
 * あわせて、表示側フォールバックで英語キー/IDをそのまま出さないことを固定する
 * （名前が取れない経路では日本語の総称を出す）。
 * 実行方法: node test/test_name_audit.js
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

/* ---------- 定義ブロックの切り出し ---------- */
function block(file, constName) {
  const src = read('js/' + file);
  const i = src.indexOf('const ' + constName);
  if (i < 0) return null;
  const eq = src.indexOf('=', i);
  let j = eq + 1;
  while (j < src.length && /\s/.test(src[j])) j++;
  const open = src[j], close = open === '[' ? ']' : '}';
  let depth = 0, inS = null, esc = false;
  for (let k = j; k < src.length; k++) {
    const c = src[k];
    if (inS) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === inS) inS = null; continue; }
    if (c === "'" || c === '"' || c === '`') { inS = c; continue; }
    if (c === '/' && src[k + 1] === '/') { const e = src.indexOf('\n', k); k = e < 0 ? src.length : e; continue; }
    if (c === '/' && src[k + 1] === '*') { const e = src.indexOf('*/', k); k = e < 0 ? src.length : e + 1; continue; }
    if (c === open) depth++;
    else if (c === close) { depth--; if (depth === 0) return src.slice(j, k + 1); }
  }
  return null;
}
function fieldValues(file, constName, field) {
  const b = block(file, constName);
  if (!b) return null;
  const clean = b.replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  const re = new RegExp('\\b' + field + "\\s*:\\s*'([^']*)'", 'g');
  return [...clean.matchAll(re)].map((m) => m[1]);
}
function topKeys(file, constName) {
  const b = block(file, constName);
  if (!b) return null;
  const keys = [];
  let depth = 0;
  for (const line of b.split('\n')) {
    const t = line.trim();
    if (depth === 1) {
      const m = /^'([^']+)'\s*:/.exec(t) || /^([A-Za-z_][\w]*)\s*:/.exec(t);
      if (m) keys.push(m[1]);
    }
    for (const c of line) {
      if (c === '{' || c === '[') depth++;
      else if (c === '}' || c === ']') depth--;
    }
  }
  return keys;
}

const PLACEHOLDER = /^(名前なし|なまえなし|未定|名称未設定|名前未設定|？？？|\?\?\?|-|—)$/;
function auditCollection(label, file, constName, field, opts = {}) {
  const names = fieldValues(file, constName, field);
  check(`${label}: 定義ブロックが読める`, Array.isArray(names) && names.length > 0,
    `${file} ${constName} から名前を抽出できない`);
  if (!names) return [];
  const allow = new Set(opts.allow || []);
  const bad = names.filter((n) => !allow.has(n) && (!n.trim() || PLACEHOLDER.test(n.trim())));
  check(`${label}: 空欄・プレースホルダなし (${names.length}件)`, bad.length === 0, JSON.stringify(bad));
  const ascii = names.filter((n) => /^[A-Za-z0-9 _-]+$/.test(n) && n.trim());
  check(`${label}: 英語キーのままの名前なし`, ascii.length === 0, JSON.stringify(ascii));
  if (!opts.allowDup) {
    const dup = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
    check(`${label}: コレクション内の重複なし`, dup.length === 0, JSON.stringify(dup));
  }
  return names;
}

/* ---------- キャラ・技 ---------- */
const species = auditCollection('キャラ種', 'models-enemy-types.ts', 'ENEMY_TYPES', 'name');
auditCollection('キャラ進化名', 'models-enemy-types.ts', 'ENEMY_TYPES', 'evolvedName');
auditCollection('敵技', 'models-enemy-types.ts', 'ENEMY_TYPES', 'moveName');
auditCollection('必殺技名(専用)', 'models-enemy-types.ts', 'ENEMY_TYPES', 'ultimateName');
auditCollection('属性技', 'config.ts', 'ELEMENT_SKILLS', 'name');
const allySkills = auditCollection('味方技', 'config.ts', 'ALLY_SKILL_PROFILES', 'name');
const evolvedSkills = auditCollection('進化技', 'config.ts', 'EVOLVED_SKILL_PROFILES', 'name');
{
  const all = [...allySkills, ...evolvedSkills];
  const dup = [...new Set(all.filter((n, i) => all.indexOf(n) !== i))];
  check('味方技+進化技: 重複なし', dup.length === 0, JSON.stringify(dup));
  // 技プロファイルのキーは実在する種族名（または進化名）を指すこと
  const evolved = fieldValues('models-enemy-types.ts', 'ENEMY_TYPES', 'evolvedName') || [];
  const known = new Set([...species, ...evolved]);
  for (const cn of ['ALLY_SKILL_PROFILES', 'EVOLVED_SKILL_PROFILES']) {
    const keys = topKeys('config.ts', cn) || [];
    const unknown = keys.filter((k) => !known.has(k));
    check(`${cn}: キーが実在する種族名`, unknown.length === 0, JSON.stringify(unknown));
  }
}
auditCollection('協力ボス', 'coop-battle.ts', 'COOP_BOSSES', 'name');
auditCollection('協力ボス小型版', 'coop-battle.ts', 'COOP_BOSSES', 'miniName');
auditCollection('主人公形態', 'models-trainer.ts', 'HERO_FORMS', 'label');

/* ---------- ステージ・場所 ---------- */
// ステージ11「？？？」はクリアまで伏せる意図的な表示（1件だけ許可）
auditCollection('ステージ', 'config.ts', 'STAGES', 'name', { allow: ['？？？'] });
{
  const stageNames = fieldValues('config.ts', 'STAGES', 'name') || [];
  check('ステージ: 「？？？」はステージ11の1件だけ',
    stageNames.filter((n) => n === '？？？').length === 1);
  const eventNames = block('config.ts', 'EVENT_STAGE_NAMES') || '';
  const ev = [...eventNames.matchAll(/:\s*'([^']*)'/g)].map((m) => m[1]);
  check('イベントステージ: 名前あり・重複なし (6件)',
    ev.length === 6 && ev.every((n) => n.trim() && !PLACEHOLDER.test(n)) && new Set(ev).size === ev.length,
    JSON.stringify(ev));
}
auditCollection('EXステージ', 'config.ts', 'EX_STAGES', 'name');
// 港の「？？？」は未発見を伏せるステージ11港の1件だけ許可
auditCollection('港', 'sailing.ts', 'SAIL_PORTS', 'name', { allow: ['？？？'] });
auditCollection('海域', 'sailing.ts', 'SAIL_AREAS', 'name');
auditCollection('村', 'village-town.ts', 'VILLAGE_THEMES', 'name');
{
  // 村のあるステージすべてに村名（テーマ）があること（既定「むら」に落ちない）
  const townStages = (block('village-town.ts', 'VILLAGE_TOWN_STAGES') || '')
    .match(/\d+/g)?.map(Number) || [];
  const themes = read('js/village-town.ts');
  const themeBlock = block('village-town.ts', 'VILLAGE_THEMES') || '';
  const themed = [...themeBlock.matchAll(/^\s*(\d+):\s*\{/gm)].map((m) => Number(m[1]));
  const missing = townStages.filter((s) => !themed.includes(s));
  check('村: 村のあるステージすべてに村名がある', missing.length === 0 && themes.length > 0,
    'missing=' + JSON.stringify(missing));
}
{
  // 無限島ボス: displayName が無い階は種族名で表示されるため、typeIdx が実在すること
  const b = block('infinite-island.ts', 'INFINITE_BOSSES') || '';
  const idxs = [...b.matchAll(/typeIdx:\s*(\d+)/g)].map((m) => Number(m[1]));
  check('無限島ボス: 全階の種族が実在する',
    idxs.length === 3 && idxs.every((i) => i >= 0 && i < species.length), JSON.stringify(idxs));
  const dn = fieldValues('infinite-island.ts', 'INFINITE_BOSSES', 'displayName') || [];
  check('無限島ボス: 専用表示名は空でない', dn.every((n) => n.trim() && !PLACEHOLDER.test(n)));
}

/* ---------- アイテム・装備・家具 ---------- */
auditCollection('ストーリー品(証)', 'config.ts', 'STORY_ITEMS', 'name');
auditCollection('特技変更装備', 'config.ts', 'SKILL_CHANGE_EQUIP_DEFS', 'name');
auditCollection('効果装備', 'config.ts', 'EFFECT_EQUIP_DEFS', 'name');
auditCollection('署名装備', 'config.ts', 'SIGNATURE_EQUIP_DEFS', 'name');
{
  // 汎用装備名（部位×レア度）と接頭辞がすべて埋まっていること
  const disp = block('config.ts', 'EQUIP_PART_DISPLAY_NAMES') || '';
  const dispNames = [...disp.matchAll(/:\s*'([^']*)'/g)].map((m) => m[1])
    .filter((n) => !['頭', '服', '足'].includes(n));
  check('汎用装備名: 部位3×レア度5=15件すべて名前あり',
    dispNames.length === 15 && dispNames.every((n) => n.trim()), JSON.stringify(dispNames));
  const prefixes = block('island-shop.ts', 'EQUIP_PREFIXES') || '';
  const prefs = [...prefixes.matchAll(/'([^']*)'/g)].map((m) => m[1]);
  check('装備接頭辞: 15件すべて空でない', prefs.length === 15 && prefs.every((n) => n.trim()),
    JSON.stringify(prefs));
}
auditCollection('家具', 'island-decoration.ts', 'DECORATION_ITEM_DEFS', 'label');
auditCollection('船パーツ', 'ship-parts.ts', 'SHIP_PART_DEFS', 'name');
auditCollection('回復薬', 'battle-commands.ts', 'POTION_TIERS', 'name');
auditCollection('復活薬', 'battle-commands.ts', 'REVIVE_TIERS', 'name');
auditCollection('素材店の品', 'island-shop.ts', 'MATERIAL_SHOP_ITEMS', 'name');
auditCollection('プレゼント育成', 'freshness.ts', 'PRESENT_DEFS', 'name');
{
  // プレゼント配布アイテム: 配布可能キーすべてに表示名があること
  const keysBlock = block('online-hub.ts', 'ONLINE_PRESENT_ITEM_KEYS') || '';
  const keys = [...keysBlock.matchAll(/'([^']*)'/g)].map((m) => m[1]);
  const nameKeys = [...(block('online-hub.ts', 'ONLINE_PRESENT_ITEM_NAMES') || '')
    .matchAll(/(?:^|[{,]\s*)([A-Za-z_][\w]*)\s*:/gm)].map((m) => m[1]);
  const missing = keys.filter((k) => !nameKeys.includes(k));
  check('プレゼント品: 配布キーすべてに表示名がある', keys.length > 0 && missing.length === 0,
    'missing=' + JSON.stringify(missing));
  const nameVals = [...(block('online-hub.ts', 'ONLINE_PRESENT_ITEM_NAMES') || '')
    .matchAll(/:\s*'([^']*)'/g)].map((m) => m[1]);
  check('プレゼント品: 表示名が空でない', nameVals.every((n) => n.trim() && !PLACEHOLDER.test(n)));
}

/* ---------- 魚・料理・その他 ---------- */
auditCollection('魚', 'island-fishing.ts', 'FISH_SPECIES', 'name');
auditCollection('つりざお', 'island-fishing.ts', 'FISHING_ROD_TIERS', 'name');
auditCollection('料理', 'island-life.ts', 'MEAL_RECIPES', 'name');
auditCollection('レシピ解放', 'island-life.ts', 'RECIPE_UNLOCKS', 'name');
{
  const combo = [...(block('island-life.ts', 'COMBO_MEAL_NAMES') || '')
    .matchAll(/:\s*'([^']*)'/g)].map((m) => m[1]);
  check('組み合わせ料理名: 空でない', combo.length > 0 && combo.every((n) => n.trim()));
  const shipNames = [...(block('sailing.ts', 'SAIL_ENEMY_SHIP_NAMES') || '')
    .matchAll(/'([^']*)'/g)].map((m) => m[1]);
  const bigShip = [...(block('sailing.ts', 'SAIL_BIG_SHIP_NAMES') || '')
    .matchAll(/:\s*'([^']*)'/g)].map((m) => m[1]);
  check('敵船名: 空でない', shipNames.length > 0 && shipNames.every((n) => n.trim())
    && bigShip.every((n) => n.trim()));
  const loginLabels = fieldValues('login-bonus.ts', 'LOGIN_BONUS_REWARDS', 'label') || [];
  check('ログインボーナス: ラベルが空でない',
    loginLabels.length === 7 && loginLabels.every((n) => n.trim()), JSON.stringify(loginLabels));
}

/* ---------- NPC ---------- */
{
  // 迷宮トレーナー: 定義キーごとに名前があること（会話行の話者名と混ざるため
  // 「{ name: 'X', gender:」の形だけを数える）
  const src = read('js/maze-generate.ts');
  const b = block('maze-generate.ts', 'MAZE_TRAINER_DEFS') || '';
  const trainerNames = [...b.matchAll(/\{\s*name:\s*'([^']*)',\s*gender:/g)].map((m) => m[1]);
  const dup = [...new Set(trainerNames.filter((n, i) => trainerNames.indexOf(n) !== i))];
  check('迷宮トレーナー: 全員に名前があり重複なし',
    trainerNames.length > 0 && trainerNames.every((n) => n.trim()) && dup.length === 0 && src.length > 0,
    JSON.stringify({ count: trainerNames.length, dup }));
}

/* ---------- 旧名の残り ---------- */
{
  const jsFiles = fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.ts'));
  const offenders = [];
  for (const f of jsFiles) {
    if (f === 'save.ts') continue; // セーブ移行表（旧名→新名）は正規の残り方
    const src = read('js/' + f).replace(/\/\*[\s\S]*?\*\//g, '');
    src.split('\n').forEach((line, i) => {
      if (line.trim().startsWith('//')) return;
      if (line.includes('もりのぬし') || line.includes('大樹のぬし')) offenders.push(`${f}:${i + 1}`);
    });
  }
  check('旧名「もりのぬし/大樹のぬし」が移行表以外に残っていない',
    offenders.length === 0, offenders.join(', '));
  check('新名「毒きのこ/毒きのこ大王」が種族定義にある',
    species.includes('毒きのこ'));
}

/* ---------- 表示フォールバックで英語キー/IDを出さない ---------- */
{
  const targets = [
    ['coop-battle.ts', /found\.label \|\| found\.name \|\| key/, '協力家具名'],
    ['coop-battle.ts', /item\.name \|\| key/, '協力★5装備名'],
    ['online-hub.ts', /ONLINE_PRESENT_ITEM_NAMES\[entry\.id\] \|\| entry\.id/, 'プレゼント品名'],
    ['online-hub.ts', /claim\.label \|\| claim\.itemId/, 'アリーナ節目品名'],
    ['stage-run-loot.ts', /def\.label\) \|\| key/, 'クリア画面の家具名'],
    ['stage-run-loot.ts', /def\.name\) \|\| key/, 'クリア画面の船パーツ名'],
    ['stage-run-loot.ts', /def\.name\) \|\| id/, 'クリア画面の証名'],
  ];
  for (const [file, re, label] of targets) {
    check(`フォールバック: ${label}は英語キー/IDをそのまま出さない`,
      !re.test(read('js/' + file)), `${file} に ${re} が残っている`);
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
