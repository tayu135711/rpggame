// B-1: escapeHtml の共通化 (2026/12/04)
//  ・共通 escapeHtml が読み込み順の早い runtime-lifecycle.ts にあり、全ファイルから使える
//  ・battle-ui.ts のローカル定義は廃止 (二重定義にしない)
//  ・自分で入力した文字列 (お絵かき相棒の名前) が innerHTML に入る箇所は表示側でエスケープ
//  ・セーブのインポート経由の名前、対戦相手から届く名前も、表示側でエスケープ or textContent
//  ・保存データ自体は書き換えない (直すのは表示側だけ)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

let passed = 0;
let failed = 0;
function check(name, condition) {
  if (condition) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}`); }
}

const lifecycleSrc = read('js/runtime-lifecycle.ts');
const mainSrc = read('src/main.ts');
const battleUiSrc = read('js/battle-ui.ts');
const battleCommandsSrc = read('js/battle-commands.ts');
const battleEffectsSrc = read('js/battle-effects.ts');
const battleCoopSrc = read('js/battle-coop.ts');
const onlineRoomSrc = read('js/online-room.ts');
const islandDexSrc = read('js/island-dex.ts');
const islandCompostSrc = read('js/island-compost.ts');
const islandLifeSrc = read('js/island-life.ts');
const fishingTournamentSrc = read('js/fishing-tournament.ts');
const freshnessSrc = read('js/freshness.ts');
const partySrc = read('js/party.ts');
const stomachSrc = read('js/stomach.ts');
const saveSrc = read('js/save.ts');

/* ---------- 1. 共通 escapeHtml の置き場所と読み込み順 ---------- */
console.log('\n[1] 共通 escapeHtml の置き場所');
check('runtime-lifecycle.ts に escapeHtml が定義されている', /^function escapeHtml\(/m.test(lifecycleSrc));
check('window.escapeHtml にも公開されている', /\(window as any\)\.escapeHtml = escapeHtml/.test(lifecycleSrc));
const order = [...mainSrc.matchAll(/'js\/([a-z0-9\-]+\.ts)'/g)].map(m => m[1]);
check('runtime-lifecycle.ts は battle-ui.ts より前に読み込まれる',
  order.indexOf('runtime-lifecycle.ts') !== -1 && order.indexOf('runtime-lifecycle.ts') < order.indexOf('battle-ui.ts'));
check('runtime-lifecycle.ts は island-dex.ts / online-room.ts より前に読み込まれる',
  order.indexOf('runtime-lifecycle.ts') < order.indexOf('island-dex.ts') && order.indexOf('runtime-lifecycle.ts') < order.indexOf('online-room.ts'));

/* ---------- 2. 二重定義の解消 ---------- */
console.log('\n[2] 二重定義の解消');
check('battle-ui.ts に escapeHtml の定義が残っていない', !/^function escapeHtml\(/m.test(battleUiSrc));
const allJs = fs.readdirSync(path.join(root, 'js')).filter(f => f.endsWith('.ts'));
const defFiles = allJs.filter(f => /^function escapeHtml\(/m.test(read(`js/${f}`)));
check('トップレベルの escapeHtml 定義は runtime-lifecycle.ts の1か所だけ', defFiles.length === 1 && defFiles[0] === 'runtime-lifecycle.ts');
check('online-room.ts の pvpEscapeHtml は廃止され、共通版を使う',
  !/function pvpEscapeHtml/.test(onlineRoomSrc) && /setBattleActionStatus\(escapeHtml\(message\)/.test(onlineRoomSrc));
check('island-compost.ts の escapeFieldName は廃止され、共通版を使う',
  !/function escapeFieldName/.test(islandCompostSrc) && islandCompostSrc.includes('escapeHtml(f.name)'));
check('fishing-tournament.ts のローカル escapeHtml は廃止された', !/const escapeHtml = \(v: string\)/.test(fishingTournamentSrc));
check('island-life.ts の escapeMealText は共通版に委譲する', /function escapeMealText\(v: string\): string \{ return escapeHtml\(v\); \}/.test(islandLifeSrc));

/* ---------- 3. escapeHtml の実動作 ---------- */
console.log('\n[3] escapeHtml の実動作');
const stripped = transformSync('runtime-lifecycle.ts', lifecycleSrc).code;
function extractFn(code, name) {
  const start = code.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`${name} not found`);
  let depth = 0;
  for (let i = code.indexOf('{', start); i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}') { depth--; if (depth === 0) return code.slice(start, i + 1); }
  }
  throw new Error('unbalanced');
}
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(`${extractFn(stripped, 'escapeHtml')}; this.escapeHtml = escapeHtml;`, ctx);
const escapeHtml = ctx.escapeHtml;
check('escapeHtml を取り出して実行できる', typeof escapeHtml === 'function');
const evil = '<img src=x onerror=alert(1)>';
const escapedEvil = escapeHtml(evil);
check('悪意のある名前がエスケープされる', escapedEvil === '&lt;img src=x onerror=alert(1)&gt;');
check('エスケープ後に生の < > が残らない', !/[<>]/.test(escapedEvil));
check('ダブルクォート・シングルクォートもエスケープされる', escapeHtml(`a"b'c`) === 'a&quot;b&#39;c');
check('& は &amp; になる (二重エスケープしない)', escapeHtml('A&B') === 'A&amp;B');
check('普通の日本語の名前はそのまま', escapeHtml('きなこだんご') === 'きなこだんご');
check('数値・null・undefined でも落ちない', escapeHtml(42) === '42' && escapeHtml(null) === 'null' && escapeHtml(undefined) === 'undefined');

/* ---------- 4. 洗い出した箇所がエスケープを通している ---------- */
console.log('\n[4] 表示側エスケープの配線');
check('戦闘ログ logAction が actor/target をエスケープする',
  battleUiSrc.includes('${escapeHtml(actor)}') && battleUiSrc.includes('${escapeHtml(target)}'));
check('戦闘ログ logDamage / logHeal が target をエスケープする',
  (battleUiSrc.match(/escapeHtml\(target\)/g) || []).length >= 2);
check('battle-commands.ts の log() の仲間名がエスケープされている',
  battleCommandsSrc.includes('${escapeHtml(fighter.name)}') && battleCommandsSrc.includes('${escapeHtml(f.name)}'));
check('こんらん攻撃の被害者名もエスケープされている',
  battleCommandsSrc.includes("victim === f ? '自分' : escapeHtml(victim.name)"));
check('battle-ui.ts の状態異常ログの仲間名がエスケープされている',
  battleUiSrc.includes('${escapeHtml(f.name)} は こんらんしている！'));
check('battle-effects.ts の回復コールアウトがエスケープする',
  battleEffectsSrc.includes('${escapeHtml(title)}') && battleEffectsSrc.includes('${escapeHtml(detail)}'));
check('battle-coop.ts の連携ログの仲間名がエスケープされている', battleCoopSrc.includes('${escapeHtml(row.fighter.name)}'));
check('showToast の仲間名 (freshness.ts) がエスケープされている',
  freshnessSrc.includes('${escapeHtml(fighter.name)}の かびが とれた') && freshnessSrc.includes('${escapeHtml(fighter.name)}は かびてしまった'));
check('showToast の仲間名 (island-dex.ts) がエスケープされている',
  islandDexSrc.includes('${escapeHtml(f.name)} を ボックスへ') && islandDexSrc.includes('${escapeHtml(f.name)} を パーティに'));
check('showToast の仲間名 (party.ts) がエスケープされている',
  partySrc.includes('${escapeHtml(fighter.name)} は レベル') && partySrc.includes('${escapeHtml(fighter.name)} の すがたが'));
check('showToast の食べる仲間名 (stomach.ts) がエスケープされている', stomachSrc.includes('${escapeHtml(fighterName)}を食べた'));

/* ---------- 5. 対戦相手・インポート経由の名前 ---------- */
console.log('\n[5] 対戦・インポート経由');
check('対戦のステータス表示は textContent (pvpSetStatus)', /function pvpSetStatus\(message: string\): void \{\s*if \(pvpStatus\) pvpStatus\.textContent = message;/.test(onlineRoomSrc));
check('対戦ログは textContent で追加される (pvpAppendLog)', /item\.textContent = message;/.test(onlineRoomSrc));
check('相手の名前 (pvpRemoteName) を innerHTML に入れる箇所が無い',
  !/innerHTML[^;]*pvpRemoteName/.test(onlineRoomSrc) && !/innerHTML[^;]*pvpRemoteName/.test(read('js/pvp-battle.ts')));
check('save.ts に innerHTML が無い (インポートした名前を直接 HTML 表示しない)', !/innerHTML/.test(saveSrc));
// 相手から届いた名前が戦闘帯に出る経路 (pvpActionStatus → setBattleActionStatus) を再現
const pvpLine = escapeHtml(`${evil} と対戦中`);
check('相手の名前が戦闘帯 (innerHTML) に出る経路でもエスケープ済みになる', !/[<>]/.test(pvpLine) && pvpLine.includes('&lt;img'));
// インポート経由の仲間名がトーストに出る経路を再現
const toastHtml = `${escapeHtml(evil)} を パーティに いれました！`;
check('インポート経由の仲間名がトースト (innerHTML) に出てもエスケープ済みになる', !/<img/.test(toastHtml) && toastHtml.includes('&lt;img'));

/* ---------- 6. 普通の名前が元のまま表示される (2026/12/04 追加確認) ---------- */
console.log('\n[6] 普通の名前の表示 (エスケープされても見た目は元のまま)');
const battleUiStripped = transformSync('battle-ui.ts', battleUiSrc).code;
const ctx2 = { window: {} };
vm.createContext(ctx2);
vm.runInContext(`${extractFn(battleUiStripped, 'stripBattleLogTags')}; this.stripBattleLogTags = stripBattleLogTags;`, ctx2);
const stripBattleLogTags = ctx2.stripBattleLogTags;
check('stripBattleLogTags (中央表示用の復号) を取り出して実行できる', typeof stripBattleLogTags === 'function');
check('A&B は A&amp;B にエスケープされて入る', escapeHtml('A&B') === 'A&amp;B');
check("Rock'n は Rock&#39;n にエスケープされて入る", escapeHtml("Rock'n") === 'Rock&#39;n');
check('たい焼き忍者はエスケープで変化しない', escapeHtml('たい焼き忍者') === 'たい焼き忍者');
for (const name of ['A&B', 'たい焼き忍者', "Rock'n"]) {
  // 戦闘ログ経由: 呼び出し側がエスケープして log() に渡し、innerHTML に入る
  const logHtml = `<span style="color:var(--gold); font-weight:bold;">${escapeHtml(name)} は レベル 5 にあがった！</span>`;
  const escName = escapeHtml(name);
  check(`戦闘ログ: 「${name}」はエスケープ済みの形で innerHTML に入る`,
    logHtml.includes(escName) && (escName === name || !logHtml.includes(name)));
  // 中央表示経由: stripBattleLogTags で復号されて textContent に入るので、元の名前と一致する
  check(`中央表示: 「${name}」は復号すると元のまま`, stripBattleLogTags(logHtml) === `${name} は レベル 5 にあがった！`);
  // トースト経由: エスケープ済みで innerHTML に入り、ブラウザ表示 (復号) では元のまま見える
  const toastHtml = `${escapeHtml(name)} を パーティに いれました！`;
  check(`トースト: 「${name}」は復号すると元のまま見える`, stripBattleLogTags(toastHtml) === `${name} を パーティに いれました！`);
}
// 復号が5種すべてをカバーすること (' と " の両方を含む名前で往復させる)
const quoteName = `Rock'n "Star"`;
check('クォートを含む名前が中央表示の復号で元に戻る',
  stripBattleLogTags(`<b>${escapeHtml(quoteName)}</b> は たおれた！`) === `${quoteName} は たおれた！`);
// 二重エスケープが起きないこと (復号→再エスケープで元のエスケープ形に戻る)
check('復号→再エスケープで元の形に戻る (二重エスケープなし)',
  escapeHtml(stripBattleLogTags(`<b>${escapeHtml('A&B')}</b>`)) === escapeHtml('A&B'));

/* ---------- 7. 追加確認で直した箇所の配線 (2026/12/04) ---------- */
console.log('\n[7] 追加確認で直した箇所');
check('「○○の番です」の状態表示が名前をエスケープする', battleUiSrc.includes('${escapeHtml(f.name)}の番です'));
check('party.ts のレベルアップの戦闘ログが名前をエスケープする',
  partySrc.includes('${escapeHtml(fighter.name)} は レベル ${fighter.level} にあがった！</span>'));
check('party.ts の進化の戦闘ログが名前をエスケープする',
  partySrc.includes('${escapeHtml(fighter.name)} に しんかした！</span>'));

console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
