/*
  期限モーションの回帰テスト (2026/12/16 追加)
  - 賞味期限切れ(賞味期限型EXPIRED)を食べたときは少し元気が落ちる反応
  - 消費期限切れ/傷んでいる(SPOILED)を食べたときはおそるおそる+不安の反応
    (食中毒に当たったかどうかは見せない仕様のため、結果によらず毎回同じ)
  - 食中毒の発動・ティックでは主人公がおなかを抱えて震える
  - 数値・判定・報酬・セーブ形式・演出長(3200ms)は不変
  実行方法: node test/test_expiry_eat_motion_1216.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8').replace(/\r\n/g, '\n');
const stomach = read('js/stomach.ts');
const island = read('js/island-stage.ts');
const trainer = read('js/models-trainer.ts');
const main = read('js/main.ts');
const css = read('css/style.css');
const pkg = JSON.parse(read('package.json'));

// --- 配線: 食べる瞬間の期限モーション ---
check('仲間: SPOILEDはspoiled、賞味期限型EXPIREDだけstale、消費期限型EXPIREDは通常',
  stomach.includes("expiry: isSuspicious ? 'spoiled'")
  && stomach.includes("(isStale && freshnessDeadlineType === 'best') ? 'stale' : undefined"));
check('魚: SPOILEDだけspoiled(EXPIREDはもうすぐ期限の警告段階で通常)',
  stomach.includes("expiry: status === FRESHNESS_STATUS.SPOILED ? 'spoiled' : undefined"));
check('みんなで食べる演出では期限モーションを使わない',
  stomach.includes('const expiry = together ? undefined : options?.expiry;'));
check('島の食べるモーションへvariantを渡す',
  stomach.includes("window.playIslandPlayerEatingAnimation(expiry || 'fresh')"));
check('spoiledの文面は不安、staleは味が落ちても大丈夫、感謝は残る',
  stomach.includes('……なんだか へんな においが する……')
  && stomach.includes('おそるおそる、ひと口……')
  && stomach.includes('……だいじょうぶ、かな。')
  && stomach.includes('……味は落ちてるけど、まだ大丈夫。'));
check('食事カードに期限クラスが付く',
  stomach.includes("overlay.className = expiry ? `show expiry-${expiry}` : 'show';")
  && css.includes('#meal-eat-animation.expiry-stale')
  && css.includes('#meal-eat-animation.expiry-spoiled'));

// --- 島モーション本体 ---
check('演出長3200msは不変', island.includes('const duration = 3200;'));
check('満足の跳ね上がりはfreshだけ(stale/spoiledはうなだれる)',
  island.includes("const celebrate = (satisfied && variant === 'fresh')")
  && island.includes('const headDroop = stale ? 0.2 * endEnv : spoiled ? 0.34 * endEnv'));
check('spoiledは口元でためらい、冷や汗が出る',
  island.includes('lift = Math.max(0, lift - 0.22 * Math.sin(Math.PI * smooth((elapsed - 620) / 430)))')
  && island.includes("if (variant === 'spoiled' && typeof THREE !== 'undefined')")
  && island.includes('animation.sweatDrops'));
check('spoiledの食べ終わりは両手をおなかへ寄せる',
  island.includes('targetY = targetY * (1 - endEnv) + (mouthY - 0.52) * endEnv;'));
check('復元で冷や汗を破棄する(残留なし)',
  island.includes('for (const drop of animation.sweatDrops || [])'));

// --- 食中毒の発動・ティック ---
check('発動とティックで苦しみモーションを呼ぶ',
  (stomach.match(/window\.triggerFoodPoisonSufferMotion\(/g) || []).length === 2
  && stomach.includes('window.triggerFoodPoisonSufferMotion(1600);')
  && stomach.includes('window.triggerFoodPoisonSufferMotion(1100);'));
check('ティックでバッジが脈打つ(reduced-motionでは止まる)',
  stomach.includes("poisonBadgeEl.classList.add('poison-pulse');")
  && css.includes('#food-poison-badge.poison-pulse')
  && css.includes('#food-poison-badge.poison-pulse { animation: none; }'));
check('食中毒の画面揺れが「画面のゆれ」設定に連動する',
  stomach.includes('const shakeScale = (typeof window.getScreenShakeScale')
  && stomach.includes('const t = 0.35 * shakeScale;'));
check('縦持ち・タブ非表示の間は苦しみモーションの期限も繰り延べる',
  main.includes('u.foodPoisonSufferUntil += frozenMs;'));

// --- 苦しみモーションの包絡(実コード抽出) ---
const a = trainer.indexOf('function updateSufferPhase');
const b = trainer.indexOf('function triggerFoodPoisonSufferMotion');
check('models-trainerからupdateSufferPhaseを取り出せる', a >= 0 && b > a);
if (a >= 0 && b > a) {
  const code = transformSync('suffer.ts', trainer.slice(a, b)).code;
  function make(reduced) {
    let now = 100000;
    const ctx = {
      performance: { now: () => now },
      matchMedia: () => ({ matches: reduced }),
    };
    vm.createContext(ctx);
    vm.runInContext(code + '\nthis.update = updateSufferPhase;', ctx);
    return { update: ctx.update, advance: (ms) => { now += ms; }, now: () => now };
  }
  // 開始は0から入り、途中で1、終わり際は0へ戻る(跳ばない)
  {
    const m = make(false);
    const u = { foodPoisonSufferUntil: m.now() + 1600 };
    const first = m.update(u, 1 / 60);
    check('苦しみ開始フレームの包絡は小さい(跳ばない)', first.envelope < 0.2, `envelope=${first.envelope}`);
    let peak = 0;
    for (let i = 0; i < 60; i++) { m.advance(1000 / 60); peak = Math.max(peak, m.update(u, 1 / 60).envelope); }
    check('苦しみの途中で包絡が1に届く', peak > 0.99, `peak=${peak}`);
    m.advance(1600);
    const after = m.update(u, 1 / 60);
    check('期限を過ぎたら包絡0(残留なし)', after.envelope === 0);
  }
  // reduced-motionでは振幅スケールが下がる
  {
    const m = make(true);
    const u = { foodPoisonSufferUntil: m.now() + 1100 };
    const r = m.update(u, 1 / 60);
    check('reduced-motionでは振幅スケール0.3', r.scale === 0.3, `scale=${r.scale}`);
    const m2 = make(false);
    const u2 = { foodPoisonSufferUntil: m2.now() + 1100 };
    check('通常時は振幅スケール1', m2.update(u2, 1 / 60).scale === 1);
  }
}
check('全形態(スライム/ゴーレム/おばけ/ブロック型/人間型)に苦しみが配線されている',
  (trainer.match(/updateSufferPhase\(/g) || []).length >= 6);
check('テストがチェーンに登録されている',
  (pkg.scripts.test || '').includes('test/test_expiry_eat_motion_1216.js'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
