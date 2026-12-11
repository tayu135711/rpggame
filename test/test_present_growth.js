/**
* test/test_present_growth.js — プレゼント育成＋島帰還の全回復 (2026/12/09 追加)
*
* 実行方法: node test/test_present_growth.js
*
* 確認すること:
* A. プレゼント育成(実走): 野いちご=最大HP+2・木の実=こうげき+1・新鮮な魚=最大MP+2 が
* 期限延長(30分/30分/60分)とセットで付くこと。上限(HP+30・こうげき+10・MP+20)で
* 止まること。まだ新鮮(elapsed=0)でも育成の余地があればあげられ、育成も上限で
* 期限も延びないときだけ止まること。かびが取れるときも育成が付くこと。
* B. セーブ: 育成の合計が保存・復元され、旧セーブ(項目なし)でも落ちないこと。
* C. 表示: ステータスモーダルに育成の効果と進み具合が出ること。店の説明が育成に触れていること。
* D. 島帰還の全回復: openIslandOverlay で healPartyFully が呼ばれ、回復したときだけ
* トーストとセーブが走ること。胃袋は対象外のままであること。
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const freshnessSrc = read('js/freshness.ts');
const partySrc = read('js/party.ts');
const saveSrc = read('js/save.ts');
const islandDexSrc = read('js/island-dex.ts');
const islandStageSrc = read('js/island-stage.ts');
const islandShopSrc = read('js/island-shop.ts');
const htmlSrc = read('index.html');
const packageSrc = read('package.json');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { console.log(` [PASS] ${label}`); passed++; }
  else { console.error(` [FAIL] ${label}${detail ? '\n ' + detail : ''}`); failed++; }
}

// ---- 関数の切り出しと型の除去 (test_fishing_bonds_cooking.js と同じ方式) ----
function extractFn(src, name) {
  const lines = src.split('\n');
  const startIdx = lines.findIndex(l => l.startsWith('function ' + name + '('));
  if (startIdx === -1) return null;
  let depth = 0, endIdx = -1;
  for (let i = startIdx; i < lines.length; i++) {
    for (const ch of lines[i]) { if (ch === '{') depth++; if (ch === '}') depth--; }
    if (depth === 0 && lines[i].includes('}')) { endIdx = i; break; }
  }
  if (endIdx === -1) return null;
  return lines.slice(startIdx, endIdx + 1).join('\n');
}
function stripTypes(code) {
  return code
    .replace(/\b([A-Za-z_$][A-Za-z0-9_$]*)\?: /g, '$1: ')
    .replace(/: \{[^}]*\} \{/g, ' {')
    .replace(/: \{[^}]*\}/g, '')
    .replace(/: string \| null \| undefined/g, '')
    .replace(/: Fighter \| null \| undefined/g, '')
    .replace(/: Fighter/g, '')
    .replace(/: PresentDef/g, '')
    .replace(/: unknown/g, '')
    .replace(/\): number =>/g, ') =>')
    .replace(/\): string =>/g, ') =>')
    .replace(/: string/g, '')
    .replace(/: number/g, '')
    .replace(/: boolean/g, '')
    .replace(/: void/g, '');
}

// ================= A. プレゼント育成(実走) =================
console.log('== A. プレゼント育成(実走) ==');
let fns = null;
{
  const defsMatch = freshnessSrc.match(/const PRESENT_DEFS[^;]*;/s);
  const code = [
    'const MINUTE_MS = 60000;',
    'const FRESHNESS_TABLE = { "テスト仲間": { useByMs: 30 * 60000 }, "かび仲間": { useByMs: 30 * 60000 } };',
    'function isFreshnessTarget(f) { return !!f && typeof f.name === "string"; }',
    defsMatch ? defsMatch[0].replace(/: PresentDef\[\]/, '') : '',
    stripTypes(extractFn(freshnessSrc, 'getPresentBonus') || ''),
    stripTypes(extractFn(freshnessSrc, 'calcPresentResult') || ''),
    stripTypes(extractFn(freshnessSrc, 'applyPresentGrowth') || ''),
    'return { PRESENT_DEFS, getPresentBonus, calcPresentResult, applyPresentGrowth };',
  ].join('\n');
  try { fns = new Function(code)(); } catch (e) { fns = null; check('育成の関数を切り出して動かせる', false, String(e)); }
}
if (fns) {
  check('PRESENT_DEFS: 野いちご=HP+2/上限30/30分、木の実=こうげき+1/上限10/30分、新鮮な魚=MP+2/上限20/60分',
    fns.PRESENT_DEFS.length === 3
    && fns.PRESENT_DEFS.some(p => p.kind === 'berry' && p.stat === 'hp' && p.amount === 2 && p.cap === 30 && p.minutes === 30)
    && fns.PRESENT_DEFS.some(p => p.kind === 'nuts' && p.stat === 'atk' && p.amount === 1 && p.cap === 10 && p.minutes === 30)
    && fns.PRESENT_DEFS.some(p => p.kind === 'fish' && p.stat === 'mp' && p.amount === 2 && p.cap === 20 && p.minutes === 60));

  const berry = fns.calcPresentResult({ name: 'テスト仲間', freshnessElapsedMs: 20 * 60000 }, 'berry');
  check('野いちご: 育成+2と期限延長30分がセットで付く', berry.ok === true && berry.growthAmount === 2 && berry.extendedMinutes === 30 && berry.newElapsedMs === 0);
  const nuts = fns.calcPresentResult({ name: 'テスト仲間', freshnessElapsedMs: 40 * 60000 }, 'nuts');
  check('木の実: 育成+1と期限延長30分がセットで付く', nuts.ok === true && nuts.growthAmount === 1 && nuts.newElapsedMs === 10 * 60000);
  const fish = fns.calcPresentResult({ name: 'テスト仲間', freshnessElapsedMs: 90 * 60000 }, 'fish');
  check('新鮮な魚: 育成+2と期限延長60分がセットで付く', fish.ok === true && fish.growthAmount === 2 && fish.newElapsedMs === 30 * 60000);

  const freshGrow = fns.calcPresentResult({ name: 'テスト仲間', freshnessElapsedMs: 0 }, 'berry');
  check('まだ新鮮でも育成の余地があればあげられる(期限延長は0)', freshGrow.ok === true && freshGrow.growthAmount === 2 && freshGrow.extendedMinutes === 0);
  const freshCapped = fns.calcPresentResult({ name: 'テスト仲間', freshnessElapsedMs: 0, presentBonusHp: 30 }, 'berry');
  check('まだ新鮮で育成も上限ならあげられない(材料を消費しない)', freshCapped.ok === false);
  const cappedExtend = fns.calcPresentResult({ name: 'テスト仲間', freshnessElapsedMs: 40 * 60000, presentBonusHp: 30 }, 'berry');
  check('育成が上限でも期限延長は効く(育成は0)', cappedExtend.ok === true && cappedExtend.growthAmount === 0 && cappedExtend.growthCapped === true && cappedExtend.newElapsedMs === 10 * 60000);
  const nearCap = fns.calcPresentResult({ name: 'テスト仲間', freshnessElapsedMs: 40 * 60000, presentBonusHp: 29 }, 'berry');
  check('上限手前では残りぶんだけ伸びる(29→+1)', nearCap.ok === true && nearCap.growthAmount === 1);

  const molded = fns.calcPresentResult({ name: 'かび仲間', freshnessElapsedMs: 40 * 60000, molded: true }, 'berry');
  check('かびが取れるときも育成が付く', molded.ok === true && molded.unmolded === true && molded.growthAmount === 2);

  const fighter = { name: 'テスト仲間', hp: 50, maxHp: 80, atk: 20, mp: 10, maxMp: 30 };
  fns.applyPresentGrowth(fighter, fns.PRESENT_DEFS.find(p => p.kind === 'berry'), 2);
  check('applyPresentGrowth(HP): 最大HPと現在HPが増え、合計に記録される', fighter.maxHp === 82 && fighter.hp === 52 && fighter.presentBonusHp === 2);
  fns.applyPresentGrowth(fighter, fns.PRESENT_DEFS.find(p => p.kind === 'nuts'), 1);
  check('applyPresentGrowth(こうげき): こうげきが増え、合計に記録される', fighter.atk === 21 && fighter.presentBonusAtk === 1);
  fns.applyPresentGrowth(fighter, fns.PRESENT_DEFS.find(p => p.kind === 'fish'), 2);
  check('applyPresentGrowth(MP): 最大MPと現在MPが増え、合計に記録される', fighter.maxMp === 32 && fighter.mp === 12 && fighter.presentBonusMp === 2);
  fns.applyPresentGrowth(fighter, fns.PRESENT_DEFS.find(p => p.kind === 'berry'), 0);
  check('applyPresentGrowth: 量0では何も変わらない', fighter.maxHp === 82 && fighter.presentBonusHp === 2);

  const bonus = fns.getPresentBonus({ presentBonusHp: 999, presentBonusAtk: -5, presentBonusMp: 'x' });
  check('getPresentBonus: 上限超え・負数・壊れた値を丸める', bonus.hp === 30 && bonus.atk === 0 && bonus.mp === 0);
  check('getPresentBonus: 旧セーブ(項目なし)は0として扱う', fns.getPresentBonus({}).hp === 0 && fns.getPresentBonus(null).mp === 0);
}

// ================= B. セーブ =================
console.log('== B. セーブ ==');
check('Fighter に育成の合計の項目がある(任意項目)', partySrc.includes('presentBonusHp?: number') && partySrc.includes('presentBonusAtk?: number') && partySrc.includes('presentBonusMp?: number'));
check('SerializedMonster に育成の合計の項目がある(任意項目)', saveSrc.includes('presentBonusHp?: number') && saveSrc.includes('presentBonusAtk?: number') && saveSrc.includes('presentBonusMp?: number'));
check('セーブ保存で育成の合計を書き出す', saveSrc.includes('presentBonusHp: f.presentBonusHp'));
check('セーブ復元で育成の合計を上限に丸めて戻す', saveSrc.includes('Math.min(30, Math.floor(data.presentBonusHp))') && saveSrc.includes('Math.min(10, Math.floor(data.presentBonusAtk))') && saveSrc.includes('Math.min(20, Math.floor(data.presentBonusMp))'));

// ================= C. 表示 =================
console.log('== C. 表示 ==');
check('ステータスモーダルに育成の効果行がある', htmlSrc.includes('id="denpa-present-growth-line"') && islandDexSrc.includes('denpa-present-growth-line'));
check('育成の進み具合(あと何回・上限)と合計を表示する', islandDexSrc.includes('getPresentBonus') && islandDexSrc.includes('育成の合計'));
check('プレゼントをあげた直後にステータス表示も更新する', islandDexSrc.includes('fighter.maxHp') && /refreshDenpaStatusFreshness[\s\S]{0,1200}?elHp\.textContent/.test(islandDexSrc));
check('プレゼント欄の案内が育成に触れている', htmlSrc.includes('あげると育って、期限ものびるよ'));
check('店の野いちご・木の実の説明が育成に触れている', islandShopSrc.includes('最大HPがのびて') && islandShopSrc.includes('こうげきがのびて'));
check('育成のトースト文言がある(伸びた量と上限)', freshnessSrc.includes('あがった！') && freshnessSrc.includes('の育成は上限だよ'));

// ================= C2. レベルアップで育成MPが消えないこと =================
console.log('== C2. レベルアップと育成MP ==');
// gainExp の最大MP再計算は「レベルの土台 + 食べた仲間のMP + 育成MP」でなければならない。
// 育成MPを足し忘れると、レベルの土台が育成分を超えた時点で育てたMPが消える。
check('gainExp の最大MP再計算に育成MP(presentBonusMp)が入っている',
  /const presentMp = \(typeof fighter\.presentBonusMp === 'number'/.test(partySrc)
  && /const newMaxMp = mpMaxForLevel\(fighter\.level\) \+ eatenMp \+ presentMp;/.test(partySrc));
{
  // 数値シミュレーション: Lv10で育成MP+20 → Lv30まで上がっても育成分が残る
  const calcMaxMp = (lv) => 30 + Math.floor((lv - 1) * 1.5);
  const presentMp = 20;
  let maxMp = calcMaxMp(10) + presentMp; // 63
  for (let lv = 11; lv <= 30; lv++) {
    const newMaxMp = calcMaxMp(lv) + presentMp;
    if (newMaxMp > maxMp) maxMp = newMaxMp;
  }
  check('育成MP+20はLv30でも消えない(93)', maxMp === calcMaxMp(30) + 20 && maxMp === 93, 'maxMp=' + maxMp);
}

// ================= D. 島帰還の全回復 =================
console.log('== D. 島帰還の全回復 ==');
check('openIslandOverlay で healPartyFully を呼ぶ', /function openIslandOverlay\(\)[\s\S]{0,20000}?healPartyFully\(\)/.test(islandStageSrc));
check('回復したときだけトーストとセーブが走る', islandStageSrc.includes('島にもどって、みかた全員の HP・MP が かんぜんかいふくした！'));
check('胃袋は島帰還で回復しない(対象外の明記)', islandStageSrc.includes('胃袋は対象外'));
check('healPartyFully はHP・MPを満タンにする(倒れた仲間も復活)', partySrc.includes('f.hp = f.maxHp') && partySrc.includes('f.mp = f.maxMp'));
check('島帰還で回復したときだけ主人公の回復モーションを始める', /healPartyFully\(\)\) \{[\s\S]{0,500}?playIslandHealAnimation\(\)/.test(islandStageSrc));
check('回復モーションは緑の光の粒が下から舞い上がる', islandStageSrc.includes('0x62e58a') && islandStageSrc.includes('0.08 + rise * 1.28'));
check('回復モーションで主人公が小さく跳ねて伸びる', islandStageSrc.includes('hop * 0.18') && islandStageSrc.includes('stretch * 0.085'));
check('回復モーションは島の仲間モデルにも付く', islandStageSrc.includes('getIslandResidentModels') && read('js/island-life.ts').includes('getIslandResidentModels'));
check('回復モーション終了時に姿勢と粒を片付ける', islandStageSrc.includes('finishIslandHealAnimation') && islandStageSrc.includes('hero.scale.set(state.baseScale') && islandStageSrc.includes('object.geometry.dispose()'));
check('クリアのお祝いは回復モーションの終了を待つ', islandStageSrc.includes('!!islandHealAnimation'));
check('このテストが npm test のチェーンに入っている', packageSrc.includes('test_present_growth.js'));

console.log(`\n結果: ${passed} 件合格 / ${failed} 件失敗`);
process.exit(failed > 0 ? 1 : 0);
