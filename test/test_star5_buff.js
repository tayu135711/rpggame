/*
  星5装備の異次元強化 (2026/12/14) の回帰テスト
  ・ステータスは星4の5倍 (hp60/atk25、1式 HP+180/ATK+76)、星4以下は不変
  ・固有効果: 弱点+70% / 回復15%+MP6 / 反撃40%・100% / 部位発動35%
    名前つき: 復活60% / のこりび20%+MP10 / 全体攻撃+40%・4ターン
  ・効果品・特技変更品の星5も同水準へ。表示文は定義値から作り実効果と一致
  ・入手率・プール・入手経路は不変 (再戦5%等)。既存セーブの星5は
    refreshHighRarityEquipStats で新ステータスへ追随する (取り上げない)
  シミュレーション根拠 (推奨Lv相当パーティ4人・代表ボス4体・各4000回):
    平均ターン 星4一式 5.0〜6.7 / 旧星5一式 3.7〜5.0 / 新星5一式 2.5〜3.2
  実行方法: node test/test_star5_buff.js
*/
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const config = read('js/config.ts');
const party = read('js/party.ts');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// ステータス表
check('星5ステータス hp60/atk25 (星4の5倍)', /5: \{ hp: 60, atk: 25 \}/.test(config));
check('星4以下は不変 (12/5・7/3・4/2・2/1)',
  /4: \{ hp: 12, atk: 5 \}/.test(config) && /3: \{ hp:  7, atk: 3 \}/.test(config)
  && /2: \{ hp:  4, atk: 2 \}/.test(config) && /1: \{ hp:  2, atk: 1 \}/.test(config));
// 部位バイアス込み1式: 頭(42/33)+服(78/18)+足(60/25) = HP180/ATK76
{
  const bias = { '頭': [0.7, 1.3], '服': [1.3, 0.7], '足': [1.0, 1.0] };
  let hp = 0, atk = 0;
  for (const k in bias) {
    hp += Math.max(1, Math.round(60 * bias[k][0]));
    atk += Math.max(1, Math.round(25 * bias[k][1]));
  }
  check('星5一式は HP+180/ATK+76 (星4一式 HP+36/ATK+16 の5倍/4.75倍)', hp === 180 && atk === 76, `${hp}/${atk}`);
}

// 固有効果
check('部位発動 (追撃・半減・先制) は35%', config.includes('const STAR5_PART_PROC_CHANCE = 0.35;'));
check('頭=弱点+70% / 服=HP15%+MP6 / 足=反撃40%・100%',
  config.includes("'頭': { effectId: 'weaknessUpStrong', weaknessMult: 1.70 }")
  && config.includes("'服': { effectId: 'regenStrong', regenPct: 0.15, mpRegen: 6 }")
  && config.includes("'足': { effectId: 'statusGuardCounter', counterChance: 0.4, counterMult: 1.0 }"));
check('名前つき: 復活60% / のこりび20%+MP10 / 全体攻撃+40%・4ターン',
  config.includes("'再生のマント': [{ effectId: 'reviveOnce', revivePct: 0.6 }]")
  && config.includes("'のこりびのマント': [{ effectId: 'regenStrong', regenPct: 0.20, mpRegen: 10 }]")
  && (config.match(/partyStartBuff', buffMult: 1\.4, buffTurns: 4/g) || []).length === 2);
check('反撃つき名前つき品も40%・100%に統一',
  (config.match(/statusGuardCounter', counterChance: 0\.4, counterMult: 1\.0/g) || []).length === 5);

// 効果品・特技変更品
check('効果品: 栄養素3個 / 回復15%+MP8 / 攻撃低下65%・50%減 / しんかいのくつ2倍 / ゲートマント18%+MP6',
  config.includes('nutrientCount: 3') && config.includes('regenPct: 0.15, mpRegen: 8')
  && config.includes('debuffChance: 0.65, debuffMult: 0.50')
  && config.includes('buffMult: 2.0, buffTurns: 5')
  && config.includes('regenPct: 0.18, mpRegen: 6'));
check('特技変更: かぜきり2.2倍 / さかなダンス2.1倍・こんらん40% / ほくほく回復60%・攻撃+60%',
  config.includes("name: 'かぜきり', dmgMult: 2.2")
  && config.includes("name: 'さかなダンス', dmgMult: 2.1")
  && config.includes('confuseChance: 0.40')
  && config.includes('healPct: 0.60, atkBuffMult: 1.60, critBuffPct: 0.20'));

// 表示の真実: 表示文は定義値から作る
check('表示文は定義値から作る (弱点・復活・全体バフ・反撃・効果品)',
  config.includes('Math.round(((eff.weaknessMult || 1) - 1) * 100)')
  && config.includes('Math.round((eff.revivePct || 0) * 100)')
  && config.includes('Math.round(((eff.buffMult || 1) - 1) * 100)')
  && config.includes('function effectEquipDefLabel')
  && config.includes('labels.push(effectEquipDefLabel(def))'));
check('固定の効果文も新数値と一致',
  config.includes("nutrientBoost: '戦闘開始時、ランダムで栄養素が3つ増える'")
  && config.includes("regen: 'ラウンド終了時、最大HPの15%とMP8を回復する'")
  && config.includes("gateRegen: 'ラウンド終了時、最大HPの18%とMP6を回復する'")
  && config.includes("atkDownOnHit: 'こうげき時65%で、てきのこうげきりょくを3ターン50%下げる'"));

// 回復合算上限
check('回復の合算上限は HP25%/MP12 (単品の表示値がそのまま効く)',
  party.includes('regenPct = Math.min(0.25, regenPct);')
  && party.includes('mpRegen = Math.min(12, mpRegen);'));

// 入手は不変・既存セーブ追随
check('入手率は不変 (ボス再戦5%)', /const BOSS_REMATCH_STAR5_CHANCE = 0\.05;/.test(config));
check('既存セーブの星5は読み込み時に新ステータスへ追随する',
  party.includes('function refreshHighRarityEquipStats')
  && read('js/save.ts').includes('window.refreshHighRarityEquipStats()'));
check('売却価格は性能に合わせて500', /5: 500,/.test(config));

console.log(`\n星5異次元強化テスト: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
