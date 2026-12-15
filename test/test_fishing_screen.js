/**
 * test/test_fishing_screen.js — 釣り中の画面まわり (2026/12/03 追加)
 *
 * 実行方法: node test/test_fishing_screen.js
 *
 * ユーザー報告「釣りをしている時に画面が変になる気がする」を受けた調査で直した2件と、
 * 釣りの開始・終了で表示状態が元に戻ることの確認。
 *
 * 直した内容:
 *   (1) 迷路の釣りゲート(ステージ6/7): キャストの放物線アニメーション
 *       (animateFishingCastArc、550ms)が書くマーカーのYを、updateMazeFishingGate の
 *       上下動(bob)が毎フレーム描画直前に上書きしていたため、放物線の高さ(+0.9)が
 *       一度も画面に出ず、マーカーが水平に滑って見えていた。
 *       → キャスト中は mazeFishingCastUntil まで bob を書かないようにした。
 *   (2) 島の海の波紋7枚が1つのマテリアルを共有しており、updateIslandAtmosphere が
 *       個別に書く opacity が最後の1枚の値で全枚上書きされ、波紋が全部同じ明滅に
 *       なっていた。→ 波紋ごとに material.clone() するようにした。
 *
 * 確認すること:
 *   - 静的: (1)(2)の配線、開始・終了で釣り道具(竿/浮き/糸)とリングUIが元に戻る配線
 *   - 実走: updateMazeFishingGate がキャスト中にYを上書きしない / 終了後は上下動する
 *   - 実走: animateFishingCastArc が山なりの高さを書く(最高点が baseY+0.5 以上)
 *   - 実走: 島の波紋7枚のマテリアルが互いに独立している
 */
const fs = require('fs');
const path = require('path');
// updateIslandAtmosphere が呼ぶ同一ファイル内関数 updateIslandOcclusionFade の実物を
// 取り込むために使う(このテストの正規表現ベースの切り出しでは as キャスト等を含む
// 実物の本体を解釈できないため、共通ローダー経由で実関数を読み込む)。
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const mazeSrc = read('js/maze-generate.ts');
const islandFishingSrc = read('js/island-fishing.ts');
const islandSceneSrc = read('js/island-scene.ts');
const islandStageSrc = read('js/island-stage.ts');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { console.log(`  [PASS] ${label}`); passed++; }
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

// ---- 関数の切り出しと型の除去 (他のテストと同じ方式) ----
function extractFn(src, name) {
  const lines = src.split('\n');
  const startIdx = lines.findIndex(l => l.startsWith('function ' + name + '('));
  if (startIdx === -1) return null;
  let endIdx = startIdx + 1;
  while (endIdx < lines.length && lines[endIdx] !== '}') endIdx++;
  if (endIdx >= lines.length) return null;
  return lines.slice(startIdx, endIdx + 1).join('\n');
}
function stripTypes(code) {
  return code
    .replace(/ as any/g, '')
    .replace(/new Set<[^>]+>\(\)/g, 'new Set()')
    .replace(/: \(\) => void/g, '')
    .replace(/: any(?=[,)])/g, '')
    .replace(/: number(?=[,)])/g, '')
    .replace(/\): void \{/g, ') {');
}

// ================= 静的チェック =================
console.log('--- 静的チェック ---');

// (1) 迷路ゲートのキャスト競合対策
check('maze-generate.ts に mazeFishingCastUntil が宣言されている',
  /let mazeFishingCastUntil: number = 0;/.test(mazeSrc));
check('startMazeFishing がキャスト開始時に mazeFishingCastUntil = performance.now() + 550 をセットする',
  /mazeFishingCastUntil = performance\.now\(\) \+ 550;/.test(mazeSrc));
check('キャスト時刻のセットが animateFishingCastArc の呼び出しより前にある',
  (() => {
    const body = mazeSrc.split('function startMazeFishing')[1].split('\n}')[0];
    const setIdx = body.indexOf('mazeFishingCastUntil = performance.now() + 550;');
    const arcIdx = body.indexOf('window.animateFishingCastArc(');
    return setIdx !== -1 && arcIdx !== -1 && setIdx < arcIdx;
  })());
check('updateMazeFishingGate の上下動(bob)がキャスト中は書かれない条件になっている',
  /if \(mazeFishingGate\.marker && performance\.now\(\) >= mazeFishingCastUntil\) \{[\s\S]{0,200}mazeFishingGate\.marker\.position\.y = 1\.4/.test(mazeSrc)); // ループ11: 上下動の位相が環境時計化し間に1行入った
check('clearStageObjects で mazeFishingCastUntil が 0 に戻る',
  /mazeFishingState = 'idle';\s*\n\s*mazeFishingCastUntil = 0;/.test(mazeSrc));

// (2) 島の波紋マテリアル
check('島の波紋は material.clone() で個別マテリアルを持つ',
  /new THREE\.Mesh\(islandRippleGeometry, islandRippleMaterial\.clone\(\)\)/.test(islandSceneSrc));

// 釣りの開始・終了で表示状態が元に戻る配線
check('cancelFishing が 竿/浮き/糸 を全部隠す',
  /fishingBobber\.visible = false;/.test(islandFishingSrc)
  && /fishingLine\.visible = false;/.test(islandFishingSrc)
  && /fishingRod\.visible = false;/.test(islandFishingSrc));
check('cancelFishing が bite中のリングUIを閉じて disposeFishingRing する',
  /if \(fishingState === 'bite'\) \{[\s\S]*?disposeFishingRing\(\);/.test(islandFishingSrc.split('function cancelFishing(): void {')[1].split('\n}')[0]));
// 2026/12/16 追随(ループ14): 竿は終了瞬間に二値で消さず収納包絡で
// 下げてから消す意図した変更のため、固定を包絡側の表示制御へ合わせる。
// 包絡が尽きれば fishingRod.visible = false で終了後に残らない。
check('updateFishingIdle が竿の表示を収納包絡で制御する(終了後に残らない)',
  /if \(fishingRodEnv > 0\) \{[\s\S]*?fishingRod\.visible = true;[\s\S]*?\} else \{\s*fishingRod\.visible = false;/.test(islandFishingSrc));
check('島を閉じる処理(closeIslandOverlay)が cancelFishing を呼ぶ',
  /if \(typeof cancelFishing === 'function'\) cancelFishing\(\);/.test(islandStageSrc));

// ================= 実走チェック =================
async function main() {
  console.log('--- 実走チェック: updateMazeFishingGate の上下動ガード ---');
  const gateFnSrc = extractFn(mazeSrc, 'updateMazeFishingGate');
  check('updateMazeFishingGate を切り出せる', !!gateFnSrc);
  if (gateFnSrc) {
    const runGate = new Function('window', 'marker', 'castUntil', `
      let mazeFishingGate = { marker, resolved: false };
      let mazeFishingCastUntil = castUntil;
      let mazeFishingState = 'waiting';
      let mazeFishingHintUntil = 0;
      let mazeFishingInteractKeyWasDown = false;
      let mazeFishingCooldownUntil = 0;
      ${stripTypes(gateFnSrc)}
      updateMazeFishingGate();
      return marker.position.y;
    `);
    // 会話中(dialogueOpen=true)にすると、上下動の直後で早期returnする経路だけを検証できる
    const windowStub = { dialogueOpen: true, battleState: null };
    // キャスト中: 放物線側が書いたY(センチネル2.3)が上書きされないこと
    const yDuringCast = runGate(windowStub, { position: { x: 0, y: 2.3, z: 0 } }, performance.now() + 100000);
    check('キャスト中は上下動がマーカーのYを上書きしない', yDuringCast === 2.3, `y=${yDuringCast}`);
    // キャスト終了後: 上下動(1.4±0.08)が書かれること
    const yAfterCast = runGate(windowStub, { position: { x: 0, y: 2.3, z: 0 } }, 0);
    check('キャスト終了後は上下動(1.4±0.08)に戻る', Math.abs(yAfterCast - 1.4) <= 0.081, `y=${yAfterCast}`);
  }

  console.log('--- 実走チェック: animateFishingCastArc の放物線 ---');
  const schedSrc = extractFn(islandFishingSrc, 'scheduleFishingAnimation');
  const arcSrc = extractFn(islandFishingSrc, 'animateFishingCastArc');
  check('scheduleFishingAnimation / animateFishingCastArc を切り出せる', !!schedSrc && !!arcSrc);
  if (schedSrc && arcSrc) {
    const rafQueue = [];
    const rafStub = (cb) => { rafQueue.push(cb); return rafQueue.length; };
    // 実時間で回すと、負荷でフレーム間隔が伸びたときに放物線の頂点付近を
    // 1フレームもサンプリングせずに過ぎてしまう。時刻を合成して決定的に回す。
    let fakeNow = 0;
    const fakePerformance = { now: () => fakeNow };
    const makeArc = new Function('requestAnimationFrame', 'performance', `
      const fishingAnimFrames = new Set();
      let fishingAnimGeneration = 0;
      ${stripTypes(schedSrc)}
      ${stripTypes(arcSrc)}
      return animateFishingCastArc;
    `);
    const animateFishingCastArc = makeArc(rafStub, fakePerformance);
    const marker = {
      position: {
        x: 0, y: 1.4, z: 0,
        set(x, y, z) { this.x = x; this.y = y; this.z = z; },
      },
    };
    const baseY = 1.4;
    animateFishingCastArc(marker, 0, 0, 10, 0, 160);
    let maxY = marker.position.y;
    for (let step = 0; step < 1000 && rafQueue.length; step++) {
      fakeNow += 8;
      const cb = rafQueue.shift();
      cb();
      if (marker.position.y > maxY) maxY = marker.position.y;
    }
    check('放物線の最高点が baseY+0.5 以上になる(山なりが書かれている)', maxY > baseY + 0.5, `maxY=${maxY}`);
    check('着水後は目標位置(baseY)に正確に戻る',
      marker.position.x === 10 && marker.position.y === baseY && marker.position.z === 0,
      `pos=(${marker.position.x}, ${marker.position.y}, ${marker.position.z})`);
  }

  console.log('--- 実走チェック: 島の波紋マテリアルの独立性 ---');
  const sceneLines = islandSceneSrc.split('\n');
  const rippleStart = sceneLines.findIndex(l => l.startsWith('const islandOceanRipples'));
  let rippleEnd = rippleStart;
  while (rippleEnd < sceneLines.length && sceneLines[rippleEnd] !== '}') rippleEnd++;
  const rippleBlock = sceneLines.slice(rippleStart, rippleEnd + 1).join('\n')
    .replace(/const islandOceanRipples: Array<\{[^}]*\}> = \[\];/, 'const islandOceanRipples = [];');
  const atmosSrc = extractFn(islandSceneSrc, 'updateIslandAtmosphere');
  check('波紋の生成ブロックと updateIslandAtmosphere を切り出せる', rippleStart !== -1 && !!atmosSrc);
  if (rippleStart !== -1 && atmosSrc) {
    class FakeMaterial {
      constructor(opts) { Object.assign(this, opts); }
      clone() { return new FakeMaterial({ ...this }); }
    }
    class FakeMesh {
      constructor(geometry, material) {
        this.geometry = geometry; this.material = material;
        this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
        this.rotation = { x: 0, y: 0, z: 0 };
        this.scale = { _s: 1, setScalar(s) { this._s = s; } };
        this.renderOrder = 0;
      }
    }
    const THREE = {
      RingGeometry: class {},
      MeshBasicMaterial: FakeMaterial,
      Mesh: FakeMesh,
      DoubleSide: 2,
    };
    // updateIslandAtmosphere は同一ファイル内の updateIslandOcclusionFade(dt) を呼ぶ。
    // 実ゲームでは同一スクリプト内の関数宣言として常に存在するが、このハーネスは
    // 関数を個別に切り出して実行するため、そのままだと呼び先が未定義になる。
    // そこで実物を共通ローダーで読み込んで実行スコープへ渡す。ローダー側の
    // コンテキストには islandPlayer が無いため、実物は自身の先頭ガード
    // (typeof islandPlayer === 'undefined')で即座に戻り、波紋の挙動には影響しない。
    // 遮蔽フェード自体の検証は test_island_occlusion_fade.js が担う。
    const realOcclusionFade = loadActualFunction('js/island-scene.ts', 'updateIslandOcclusionFade').invoke;
    const runRipples = new Function('THREE', 'islandScene', 'updateIslandOcclusionFade', `
      ${rippleBlock}
      let islandAtmosphereTime = 0;
      ${stripTypes(atmosSrc)}
      updateIslandAtmosphere(0.016);
      return islandOceanRipples;
    `);
    const ripples = runRipples(THREE, { add() {} }, realOcclusionFade);
    check('波紋が7枚作られる', ripples.length === 7, `count=${ripples.length}`);
    const mats = ripples.map(r => r.mesh.material);
    check('波紋7枚のマテリアルが全て別オブジェクト', new Set(mats).size === 7);
    mats[0].opacity = 0.5;
    check('1枚の opacity を変えても他の波紋に伝わらない', mats.slice(1).every(m => m.opacity !== 0.5));
  }

  console.log(`\n=== 結果: ${passed} passed, ${failed} failed ===`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(err => { console.error(err); process.exit(1); });
