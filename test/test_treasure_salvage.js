/*
  お宝引き上げミニゲーム (2026/12/09 追加・ユーザー発案) の回帰テスト
  - ロープのテンション管理: 押して巻くと上がって張りが増え、離すと張りが下がって少し沈む
  - 波は予告つきで来て張りが跳ねる。張りが上限に達したらロープ切断=失敗
  - 失敗してもお宝は消えず、3回失敗で補助(上限緩和・波の跳ね半分)
  - 難しさは海域(報酬段階)で段階付け。ノーミス成功で報酬コインの25%ボーナス
  - 成功時のみ既存の回収処理(sailCollectTreasure)を呼ぶ。取得フラグとセーブ互換は不変
  実行方法: node test/test_treasure_salvage.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const sailing = fs.readFileSync(path.join(root, 'js/sailing.ts'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

/* ---- シミュレーション部分を取り出して実行する ---- */
function extractSim() {
  const start = sailing.indexOf('const SAIL_SALVAGE_DIFFICULTY');
  const end = sailing.indexOf('let sailSalvageOpen');
  if (start < 0 || end < 0) return '';
  let code = sailing.slice(start, end);
  code = code
    .replace(/interface SailSalvageState \{[\s\S]*?\n\}/, '')
    .replace(/: Record<number, SailSalvageDifficulty>/, '')
    .replace(/\(areaId: number\): SailSalvageDifficulty/, '(areaId)')
    .replace(/\(state: SailSalvageState\): number/, '(state)')
    .replace(/\(def: SailTreasureDef, fails: number, rand: \(\) => number\): SailSalvageState/, '(def, fails, rand)')
    .replace(/\(state: SailSalvageState, dt: number, holding: boolean, rand: \(\) => number\): 'wave' \| null/, '(state, dt, holding, rand)')
    .replace(/\(def: SailTreasureDef, fails: number\): number/, '(def, fails)')
    .replace(/SAIL_SALVAGE_DIFFICULTY\[1\]!/, 'SAIL_SALVAGE_DIFFICULTY[1]')
    .replace(/let event: 'wave' \| null/, 'let event');
  return code;
}
const simCode = extractSim();
check('シミュレーション部分を取り出せる', simCode.length > 0);
const ctx = {};
vm.createContext(ctx);
vm.runInContext(simCode + `
  this.SAIL_SALVAGE_DIFFICULTY = SAIL_SALVAGE_DIFFICULTY;
  this.sailSalvageDifficultyFor = sailSalvageDifficultyFor;
  this.sailSalvageLimit = sailSalvageLimit;
  this.sailSalvageNewState = sailSalvageNewState;
  this.sailSalvageStep = sailSalvageStep;
  this.sailSalvagePerfectBonusRaw = sailSalvagePerfectBonusRaw;
`, ctx);
const { SAIL_SALVAGE_DIFFICULTY, sailSalvageDifficultyFor, sailSalvageLimit, sailSalvageNewState, sailSalvageStep, sailSalvagePerfectBonusRaw } = ctx;
const randMid = () => 0.5;
const defOf = areaId => ({ id: 't' + areaId, areaId, coins: [0, 800, 1500, 2500, 4000][areaId] });

console.log('\n[難しさの段階付け]');
check('海域1〜4すべてに難しさ定義がある', [1, 2, 3, 4].every(a => !!SAIL_SALVAGE_DIFFICULTY[a]));
check('深さは海域が深いほど増える (110→300)',
  SAIL_SALVAGE_DIFFICULTY[1].depth === 110 && SAIL_SALVAGE_DIFFICULTY[4].depth === 300
  && SAIL_SALVAGE_DIFFICULTY[1].depth < SAIL_SALVAGE_DIFFICULTY[2].depth
  && SAIL_SALVAGE_DIFFICULTY[2].depth < SAIL_SALVAGE_DIFFICULTY[3].depth);
check('張りの上がり方は海域が深いほどきつい',
  SAIL_SALVAGE_DIFFICULTY[1].tensionRate < SAIL_SALVAGE_DIFFICULTY[4].tensionRate);
check('波の間隔は海域が深いほど短い',
  SAIL_SALVAGE_DIFFICULTY[1].waveMin > SAIL_SALVAGE_DIFFICULTY[4].waveMin);
check('波の跳ねは海域が深いほど大きい',
  SAIL_SALVAGE_DIFFICULTY[1].spikeMax < SAIL_SALVAGE_DIFFICULTY[4].spikeMax);
check('2026/12/12 難易度引き上げ: 張り・跳ね・波頻度が旧水準よりきつい',
  SAIL_SALVAGE_DIFFICULTY[1].tensionRate >= 10 && SAIL_SALVAGE_DIFFICULTY[4].tensionRate >= 15
  && SAIL_SALVAGE_DIFFICULTY[4].spikeMax >= 27 && SAIL_SALVAGE_DIFFICULTY[4].waveMax <= 4.4);
check('未知の海域は海域1の難しさに寄せる', sailSalvageDifficultyFor(99) === SAIL_SALVAGE_DIFFICULTY[1]);

console.log('\n[巻く・緩める]');
{
  const st = sailSalvageNewState(defOf(1), 0, randMid);
  st.waveTimer = 999;
  sailSalvageStep(st, 1, true, randMid);
  check('押して巻くと宝箱が上がり張りが増える', st.progress > 0 && st.tension > 0, `progress=${st.progress} tension=${st.tension}`);
  const p1 = st.progress, t1 = st.tension;
  sailSalvageStep(st, 1, false, randMid);
  check('離すと張りが下がって宝箱が少し沈む', st.tension < t1 && st.progress < p1, `progress=${st.progress} tension=${st.tension}`);
  check('張りと深さは0未満にならない', st.tension >= 0 && st.progress >= 0);
}

console.log('\n[波とロープ切断]');
{
  const st = sailSalvageNewState(defOf(1), 0, randMid);
  st.waveTimer = 0.5;
  const ev0 = sailSalvageStep(st, 0.1, false, randMid);
  check('波の0.7秒前から予告が出る', st.waveWarning === true && ev0 === null);
  st.waveTimer = 0.05;
  const before = st.tension;
  const ev = sailSalvageStep(st, 0.1, false, randMid);
  check('波が当たると張りが跳ねてイベントを返す', ev === 'wave' && st.tension > before, `before=${before} after=${st.tension}`);
  check('波のあとは次の波までの間隔が戻る', st.waveTimer >= st.diff.waveMin && st.waveTimer <= st.diff.waveMax);
}
{
  const st = sailSalvageNewState(defOf(4), 0, randMid);
  st.waveTimer = 999;
  st.tension = 99;
  sailSalvageStep(st, 1, true, randMid);
  check('張りが上限に達したらロープ切断で失敗し、失敗数が増える', st.status === 'failed' && st.fails === 1);
  const st2 = sailSalvageNewState(defOf(4), st.fails, randMid);
  check('失敗後の再挑戦は深さ0から始まる(お宝は消えない前提)', st2.progress === 0 && st2.status === 'playing');
}

console.log('\n[補助]');
{
  const st = sailSalvageNewState(defOf(4), 3, randMid);
  check('3回失敗で張りの上限が120へ緩む', sailSalvageLimit(st) === 120);
  st.waveTimer = 0.01;
  st.tension = 0;
  sailSalvageStep(st, 0.1, false, randMid);
  const spikeWithAssist = st.tension;
  const stNo = sailSalvageNewState(defOf(4), 0, randMid);
  stNo.waveTimer = 0.01;
  sailSalvageStep(stNo, 0.1, false, randMid);
  check('補助中は波の跳ねが半分になる', Math.abs(spikeWithAssist * 2 - stNo.tension) < 0.001, `assist=${spikeWithAssist} normal=${stNo.tension}`);
  const stEdge = sailSalvageNewState(defOf(4), 2, randMid);
  check('2回失敗までは補助が出ない', sailSalvageLimit(stEdge) === 100);
}

console.log('\n[成功とボーナス]');
{
  const st = sailSalvageNewState(defOf(1), 0, randMid);
  st.waveTimer = 999;
  st.progress = st.diff.depth - 1;
  sailSalvageStep(st, 1, true, randMid);
  check('深さまで巻き上げたら成功になる', st.status === 'success' && st.progress === st.diff.depth);
  check('ノーミス成功のボーナスは報酬コインの25% (800→200)', sailSalvagePerfectBonusRaw(defOf(1), 0) === 200);
  check('しんかい海域のボーナスは4000→1000', sailSalvagePerfectBonusRaw(defOf(4), 0) === 1000);
  check('失敗があればボーナスは付かない', sailSalvagePerfectBonusRaw(defOf(1), 1) === 0);
  // 上手な操作(張りが70を超えたら離す)で全海域クリアできること
  for (const area of [1, 2, 3, 4]) {
    const s = sailSalvageNewState(defOf(area), 0, randMid);
    let t = 0;
    while (s.status === 'playing' && t < 180) {
      const holding = s.tension < 70 && !s.waveWarning;
      sailSalvageStep(s, 0.05, holding, randMid);
      t += 0.05;
    }
    check(`海域${area}は張りを見て緩めればクリアできる (${t.toFixed(0)}秒)`, s.status === 'success', `status=${s.status} t=${t.toFixed(1)}`);
  }
  // ずっと押しっぱなしでは切れること(難しさの担保)
  const sHold = sailSalvageNewState(defOf(4), 0, randMid);
  let t2 = 0;
  while (sHold.status === 'playing' && t2 < 180) { sailSalvageStep(sHold, 0.05, true, randMid); t2 += 0.05; }
  check('しんかい海域は押しっぱなしではロープが切れる', sHold.status === 'failed');
}

console.log('\n[配線]');
check('お宝の確認で「引き上げる」を選ぶとミニゲームが始まる',
  /sailStartSalvage\(tDef\.id\)/.test(sailing));
check('成功時のみ既存の回収処理を呼ぶ',
  /sailCollectTreasure\(st\.def\.id, bonus\)/.test(sailing));
check('失敗時は回収処理を呼ばず再挑戦を出す',
  /sail-salvage-retry/.test(sailing) && /ロープが切れた/.test(sailing));
check('ミニゲーム中は操船入力と他の確認を止める',
  /if \(sailSalvageOpen\) return true;/.test(sailing)
  && /if \(sailSalvageOpen\) \{ sailUpdatePromptButton\(null\); return; \}/.test(sailing));
check('長押し(ポインタ)とスペースの両方で巻ける',
  /pointerdown/.test(sailing) && /e\.key === ' '/.test(sailing));
check('やめるで閉じられ、お宝は残る(回収しない)',
  /sailSalvageClose\(false\)/.test(sailing));
check('失敗回数はお宝ごとに覚え、開き直してもリセットされない',
  /sailSalvageFailsByTreasure\[sailSalvageState\.def\.id\] = sailSalvageState\.fails/.test(sailing)
  && /sailSalvageNewState\(def, sailSalvageFailsByTreasure\[def\.id\] \|\| 0/.test(sailing));
check('完璧ボーナスは回収処理の文言に出る',
  /完璧な引き上げボーナス/.test(sailing));
check('取得フラグと報酬の本体は従来どおり',
  /flags\['treasure_' \+ id\] = true;/.test(sailing) && /def\.coins \+ Math\.max\(0, bonusRawCoins\)/.test(sailing));
check('オーバーレイのCSSがある(横持ちの高さ調整つき)',
  /#sail-salvage-overlay/.test(css) && /\.sail-salvage-hold/.test(css) && /@media \(max-height: 520px\)/.test(css));
check('海の断面シーンで状態が見える(船・ロープ・宝箱・波・切断)',
  /sail-salvage-scene/.test(sailing) && /sail-salvage-rope-broken/.test(sailing)
  && /sail-salvage-wave-shape/.test(sailing) && /sail-salvage-winch/.test(sailing)
  && /\.sail-salvage-scene/.test(css) && /sail-salvage-tension-needle/.test(css));
check('張りゲージは安全・注意・危険の地色と針で分かる',
  /sail-salvage-tension-bar/.test(css) && /c-green-300/.test(css) && /c-red-500/.test(css));
check('巻いている間はボタンの表示が変わる',
  /巻いてる… 離すと緩む/.test(sailing));
check('package.json のテストチェーンに登録されている',
  (pkg.scripts.test || '').includes('test_treasure_salvage.js'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
