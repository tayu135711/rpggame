/**
 * test/test_buff_debuff_badges.js — バフ・デバフの見分け (2026/12/11)
 *
 * 監視係経由の指示: バフとデバフの見分けをはっきりさせる。
 * - 色(青=バフ / 赤=デバフ)に加え、形でも区別できる(バフ=丸いバッジ、デバフ=角のあるバッジ)
 * - 「あと○」の残りターン表示は維持する
 * - どの能力が上がっている/下がっているかが一目で分かる(能力名+▲/▼)
 * - 数値・判定は変えず表示のみ
 *
 * 実行方法: node test/test_buff_debuff_badges.js
 * getStatusBadgesHtml を抜き出して動かし、CSS は文字列で確かめる。
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const uiSrc = fs.readFileSync(path.join(root, 'js', 'battle-ui.ts'), 'utf8').replace(/\r\n/g, '\n');
const cssSrc = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ---------- 関数の抜き出し(行ベース) ----------
function extractFunction(text, signature) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.includes(signature));
  if (start < 0) return null;
  let end = start;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i] === '}') { end = i; break; }
  }
  return lines.slice(start, end + 1).join('\n');
}

const fnSrc = extractFunction(uiSrc, 'function getStatusBadgesHtml(');
check('getStatusBadgesHtml が見つかる', !!fnSrc);
const shortSrc = (() => {
  const start = uiSrc.indexOf('const STATUS_BADGE_SHORT_LABELS');
  const end = uiSrc.indexOf('};', start);
  return uiSrc.slice(start, end + 2).replace(': Record<string, string>', '');
})();
const fnCode = (fnSrc || '')
  .replace('function getStatusBadgesHtml(entity: Fighter | BattleEnemy | null | undefined, compact?: boolean, shortLabels?: boolean): string {',
    'function getStatusBadgesHtml(entity, compact, shortLabels) {')
  .replace('const e: any = entity;', 'const e = entity;')
  .replace("const badges: { label: string; description: string; turns: number | null; kind: 'buff' | 'debuff' | 'neutral'; dir?: 'up' | 'down'; icon: string }[] = [];",
    'const badges = [];');

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
const getStatusBadgesHtml = new Function('escapeHtml', shortSrc + '\n' + fnCode + '\nreturn getStatusBadgesHtml;')(escapeHtml);

// ---------- バフ: 青・丸・▲ ----------
{
  const html = getStatusBadgesHtml({
    atkBuffTurns: 2, atkBuffMult: 1.3,
    defBuffTurns: 3, defBuffMult: 0.7,
    spdBuffTurns: 2, spdBuffMult: 1.3,
    critBuffTurns: 2, critBuffPct: 0.18,
    defending: true, tauntTurns: 2,
  });
  check('バフ5件+中立(挑発)1件が出る', (html.match(/status-badge-buff/g) || []).length === 5 && (html.match(/status-badge-neutral/g) || []).length === 1, html);
  check('バフは青(--blue)・中立は白(--white)', (html.match(/--badge-color:var\(--blue\)/g) || []).length === 5 && html.includes('--badge-color:var(--white)'), html);
  check('バフに赤は混ざらない', !html.includes('--badge-color:var(--red)'), html);
  check('能力アップ4件に ▲ が付く', (html.match(/status-badge-dir" aria-hidden="true">▲/g) || []).length === 4, html);
  check('能力名と残りターンが出る(こうげきりょく↑・あと2)', html.includes('こうげきりょく↑') && html.includes('あと2'), html);
  check('ぼうぎょりょく↑・あと3', html.includes('ぼうぎょりょく↑') && html.includes('あと3'), html);
  check('data-kind="buff" が付く', html.includes('data-kind="buff"'), html);
}

// ---------- デバフ: 赤・角・▼ ----------
{
  const html = getStatusBadgesHtml({
    atkDebuffTurns: 2, atkDebuffMult: 0.6,
    defBuffTurns: 2, defBuffMult: 1.3,
    spdBuffTurns: 2, spdBuffMult: 0.7,
    dotTurns: 2, dotLabel: 'どく', dotPct: 0.06,
    confuseTurns: 1, angerTurns: 2, stunTurns: 1, bound: true,
  });
  check('デバフ8件が出る', (html.match(/status-badge-debuff/g) || []).length === 8, html);
  check('デバフは赤(--red)', (html.match(/--badge-color:var\(--red\)/g) || []).length === 8, html);
  check('デバフに青は混ざらない', !html.includes('--badge-color:var(--blue)'), html);
  check('能力ダウン3件に ▼ が付く', (html.match(/status-badge-dir" aria-hidden="true">▼/g) || []).length === 3, html);
  check('こうげきりょく↓・ぼうぎょりょく↓・SPD↓ が出る',
    html.includes('こうげきりょく↓') && html.includes('ぼうぎょりょく↓') && html.includes('SPD↓'), html);
  check('状態異常(どく・こんらん・きぜつ)もデバフ側に出る',
    html.includes('どく') && html.includes('こんらん') && html.includes('きぜつ'), html);
  check('data-kind="debuff" が付く', html.includes('data-kind="debuff"'), html);
}

// ---------- 混在・compact・短ラベル ----------
{
  const mixed = getStatusBadgesHtml({ atkBuffTurns: 1, atkDebuffTurns: 1 });
  check('混在時はバフとデバフが両方出る', mixed.includes('status-badge-buff') && mixed.includes('status-badge-debuff'), mixed);
  const compact = getStatusBadgesHtml({ atkBuffTurns: 2 }, true);
  check('compact では残りターン札を出さない(title のみ)', !compact.includes('status-badge-turns') && compact.includes('のこり2ターン'), compact);
  const short = getStatusBadgesHtml({ atkBuffTurns: 2, atkDebuffTurns: 2 }, false, true);
  check('短ラベル(攻)でも ▲/▼ が付く', short.includes('▲') && short.includes('▼') && !short.includes('攻↑'), short);
  check('状態が無ければ空文字', getStatusBadgesHtml({}) === '' && getStatusBadgesHtml(null) === '');
}

// ---------- CSS: 形の区別 ----------
function cssRule(selector) {
  const re = new RegExp('^' + selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 'm');
  const m = cssSrc.match(re);
  return m ? m[1] : '';
}
check('CSS: バフは丸い札(border-radius:999px)', cssRule('.status-badge-buff').includes('border-radius: 999px'), cssRule('.status-badge-buff'));
const debuffCss = cssRule('.status-badge-debuff');
check('CSS: デバフは角のある札(border-radius:3px)', debuffCss.includes('border-radius: 3px'), debuffCss);
check('CSS: デバフの枠は太い(2px)', debuffCss.includes('border-width: 2px'), debuffCss);
check('CSS: 向き記号(▲/▼)の見た目がある', cssSrc.includes('.status-badge-dir {'));
check('CSS: デバフの残りターン札も角型', cssSrc.includes('.status-badge-debuff .status-badge-turns { border-radius: 3px; }'));
check('CSS: 残りターン札の横長・折り返しなしは維持', cssRule('.status-badge-turns').includes('white-space: nowrap'));

// ---------- 配線: 味方カード・敵ゲージ・敵チップの共通経路 ----------
check('敵ゲージのバッジは共通関数で描く', uiSrc.includes("enemyStatusEl.innerHTML = getStatusBadgesHtml(gaugeEnemy);"));
check('敵チップのバッジは共通関数で描く(compact)', uiSrc.includes('getStatusBadgesHtml(e, true)'));
check('味方カードのバッジは共通関数で描く', uiSrc.includes('getStatusBadgesHtml(f, false, shortBadgeLabels)'));

console.log(failed === 0 ? '\n結果: 全て合格' : `\n結果: ${failed}件 不合格`);
process.exit(failed === 0 ? 0 : 1);
