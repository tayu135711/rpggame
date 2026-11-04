// 村人NPCの見た目(2026/11/04): 名前つき村人が全員ちがう見た目で、背の高さが主人公と釣り合い、同じ名前なら必ず同じ見た目になるか。
const fs = require('fs'), path = require('path'), vm = require('vm');
const { transformSync } = require('rolldown/experimental'); // 既存のactual_logic_loader.jsと同じ型除去ツール
const root = path.join(__dirname, '..');
const ctx = { console, performance, setTimeout, Math, document: { createElement: () => ({ getContext: () => null, style: {} }), getElementById: () => null } };
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
const run = (f, s) => vm.runInContext(s, ctx, { filename: f });
run('three', fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'));
for (const f of ['config', 'models-common', 'models-trainer', 'models-villagers']) {
  const file = path.join(root, `js/${f}.ts`);
  const out = transformSync(file, fs.readFileSync(file, 'utf8'));
  if (out.errors.length) throw new Error(out.errors.map(e => e.message).join('\n'));
  run(f, out.code);
}
let passed = 0, failed = 0;
function check(name, ok) { console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${name}`); ok ? passed++ : failed++; }
const V = (code) => run('t', code);

console.log('=== 村人NPCの見た目 ===');
const NAMED = ['村の老人', 'パン屋のおじいさん', '先代の修行者', '南国のおばあ', '年老いた漁師', '港のおかみさん', '炭焼き職人', 'わがし屋の女将'];
const sig = (n) => V(`(function(){const l=resolveVillagerLook(${JSON.stringify(n)});return [l.kind,l.skin,l.robe,l.hat,l.hatColor,l.beard,l.prop,l.hair].join('|')})()`);
const sigs = NAMED.map(sig);
check('ステージの名前つき村人8人は、見た目の設定が全員ちがう', new Set(sigs).size === NAMED.length);
check('体つき(老人・おばあ・男・女)が複数種類ある', new Set(NAMED.map(n => V(`resolveVillagerLook(${JSON.stringify(n)}).kind`))).size >= 4);
check('名前なしの従来呼び出しは「村の老人」と同じ(互換)', sig('') === sig('村の老人'));
check('村の住人(おばあさん/子)は体つきが言葉で決まる', V(`resolveVillagerLook('ケーキ屋のおばあさん').kind`) === 'granny' && V(`resolveVillagerLook('漁師の子').kind`) === 'child' && V(`resolveVillagerLook('網元のじいさん').kind`) === 'elder');
check('同じ名前なら何度作っても同じ見た目(ハッシュで決まる)', sig('森のおばあさん') === sig('森のおばあさん'));
check('ちがう村のおばあさん同士は、色などが変わる', sig('ケーキ屋のおばあさん') !== sig('森のおばあさん') || sig('ケーキ屋のおばあさん') !== sig('なつかしいおばあさん'));
const heights = V(`(function(){const H=g=>{const b=new THREE.Box3().setFromObject(g);return b.max.y-Math.min(0,b.min.y)};const o={};['村の老人','南国のおばあ','炭焼き職人','港のおかみさん','漁師の子'].forEach(n=>o[n]=H(buildVillagerNPC({name:n})));o.player=1.69*PLAYER_FIELD_SCALE;return JSON.stringify(o)})()`);
const h = JSON.parse(heights);
check('大人の村人は主人公より少し大きい(1.0〜1.3倍)', ['村の老人', '炭焼き職人', '港のおかみさん'].every(n => h[n] / h.player >= 1.0 && h[n] / h.player <= 1.3));
check('子どもは主人公より小さい', h['漁師の子'] < h.player);
check('おばあさんは大人より小さめ', h['南国のおばあ'] < h['炭焼き職人']);
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
