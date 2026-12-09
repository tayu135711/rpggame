/*
  船まわり3件の修正 (2026/12/09) の回帰テスト
   1. 初回出航の案内: 船解放〜初回出航までステージ選択で「船で出航する」を
      指差し+強調で案内し、出航したら二度と出さない (セーブに記録)
   2. 帰港時のBGM: 島へ戻る終わり方では島の曲へ戻す (詳細は test_sail_area_bgm)
   3. 船ダッシュのゲージ: 航行中も陸と同じBゲージを船の右上へ投影する
  実行方法: node test/test_sailing_fixes.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const sailing = read('js/sailing.ts');
const islandStage = read('js/island-stage.ts');
const config = read('js/config.ts');
const css = read('css/style.css');

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' :: ' + detail : ''}`); }
}

console.log('== 初回出航の案内 ==');
check('案内: 出航済みフラグがセーブに保存される',
  sailing.includes('departedOnce: sailDepartedOnce'));
check('案内: 旧セーブは船でしか付けられない発見記録・停泊港から出航済みを推定する',
  sailing.includes('state.departedOnce === true')
  && sailing.includes('!sailPortVisitedByProgress(no)')
  && sailing.includes('Math.floor(state.shipDock) !== 0'));
check('案内: 出航した時点でフラグを立てて保存する',
  /sailDepartedOnce = true;[\s\S]{0,160}saveGame\(false\)/.test(sailing));
check('案内: 解放済み・未出航のときだけ指差しを出す',
  sailing.includes('isSailingUnlocked() && !sailDepartedOnce')
  && sailing.includes("tutorialTarget: '#btn-sail-depart'")
  && sailing.includes("tutorialMode: 'press'"));
check('案内: ボタン強調クラスとCSSがある',
  sailing.includes("classList.toggle('sail-depart-guide', show)")
  && css.includes('#btn-sail-depart.sail-depart-guide')
  && css.includes('@keyframes sail-depart-guide-pulse'));
check('案内: ステージ選択の表示後にも判定が走る (対象を測れるタイミング)',
  islandStage.includes('sailUpdateFirstDepartGuide'));
check('案内: ステージ選択を閉じたら指差しを消す',
  islandStage.includes('sailHideFirstDepartGuide'));
check('案内: 会話側の指差しを巻き込んで消さない',
  sailing.includes('const wasShown = sailFirstDepartGuideShown')
  && sailing.includes('if (wasShown && typeof (window as any).hideTakeoTutorialCursor'));

console.log('== 船ダッシュのゲージ ==');
check('ゲージ: 航行中に船へ投影する配線がある',
  sailing.includes('updateDashGaugeAnchor(boat, islandCamera, 3.2)'));
check('ゲージ: 航行終了時にゲージを島へ残さない',
  sailing.includes("dashBadge.dataset.dashing = 'false'"));
check('ゲージ: 投影の高さは対象ごとに変えられる (既定は陸の1.25)',
  config.includes('yOffset: number = 1.25') && config.includes('point.y += yOffset'));

// 投影の実挙動: yOffset が大きいほどゲージは上に出る / ダッシュ中でなければ隠れる
{
  const a = config.indexOf('window.updateDashGaugeAnchor');
  const b = config.indexOf('const PLAYER_FIELD_SCALE');
  if (a < 0 || b < 0) throw new Error('config.ts から updateDashGaugeAnchor を取り出せません');
  const code = transformSync('config-anchor.ts', config.slice(a, b)).code;
  function makeBadge(dashing) {
    const badge = { style: {}, dataset: { dashing: dashing ? 'true' : 'false' } };
    const ctx = {
      document: { getElementById: () => badge },
      window: { innerWidth: 1000, innerHeight: 600 },
      THREE: {
        Vector3: class {
          constructor() { this.x = 0; this.y = 0; this.z = 0; }
          project() { this.x = 0; this.y = 0.5; this.z = 0; return this; }
        },
      },
    };
    ctx.window.window = ctx.window;
    vm.createContext(ctx);
    vm.runInContext(code + '\nthis.anchor = window.updateDashGaugeAnchor;', ctx);
    const target = { getWorldPosition: (v) => { v.x = 0; v.y = 0; v.z = 0; return v; } };
    return { badge, anchor: ctx.anchor, target };
  }
  // project() が固定値を返すため、yOffset の効きは「投影前の y 加算」で見る:
  // 実投影では y が大きいほど画面上部 (top が小さい) に出る。ここでは
  // getWorldPosition の戻り y へ yOffset が足されることを直接確かめる。
  const seen = [];
  const badge = { style: {}, dataset: { dashing: 'true' } };
  const ctx = {
    document: { getElementById: () => badge },
    window: { innerWidth: 1000, innerHeight: 600 },
    THREE: {
      Vector3: class {
        constructor() { this.x = 0; this.y = 0; this.z = 0; }
        project() { seen.push(this.y); this.x = 0; this.y = 0; this.z = 0; return this; }
      },
    },
  };
  ctx.window.window = ctx.window;
  vm.createContext(ctx);
  vm.runInContext(code + '\nthis.anchor = window.updateDashGaugeAnchor;', ctx);
  const target = { getWorldPosition: (v) => { v.x = 0; v.y = 10; v.z = 0; return v; } };
  ctx.anchor(target, {}, 3.2);
  check('ゲージ: 船用の高さ (3.2) が投影点に足される', seen[0] === 13.2, `y=${seen[0]}`);
  check('ゲージ: ダッシュ中は船の右上 (中央より右・上) に出る',
    badge.style.display === 'grid' && parseFloat(badge.style.left) > 500 && parseFloat(badge.style.top) < 300,
    JSON.stringify(badge.style));
  const off = makeBadge(false);
  off.anchor(off.target, {}, 3.2);
  check('ゲージ: ダッシュしていないときは隠れる (陸と同じ挙動)', off.badge.style.display === 'none');
}

console.log(`\n結果: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
