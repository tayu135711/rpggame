// QAスイープ第3周 R3-2: 未カバー領域の深掘り (2026/12/03)
//  1) SFX の呼び出しと定義の突合(直接呼び出し・文字列ディスパッチ・(SFX as any)経由すべて)
//  2) モデル未スキャン3ファイルの数値チェック(models-blocky-hero / models-villagers / maze-stage10)
//     ※ js/models-stage10.ts は存在しない(ステージ10の造形は js/maze-stage10.ts にある)ため、そちらを対象とする
//  3) PvP (online-room.ts): 部屋コード・接続・切断・再接続の処理
//  4) ログインボーナス・日付ロジックの端境(JST統一・7日目・時計ロールバック=S8は修正なし・挙動をピン留め)
//  5) 島の発見・図鑑の端境(発見カウント・図鑑ボーナス・マイルストーン・冷蔵庫)
// 実行方法: node test/test_qa_sweep_round3_deepdive.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');

let passed = 0, failed = 0;
function check(label, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${label}`); }
  else { failed++; console.log(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); }
}
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }
function approx(a, b, tol) { return Math.abs(a - b) <= (tol === undefined ? 0.02 : tol); }

// =========================================================
// 1) SFX の呼び出しと定義の突合
// =========================================================
console.log('--- 1) SFX の呼び出しと定義の突合 ---');
{
  const audioSrc = read('js/audio.ts');
  const start = audioSrc.indexOf('const SFX');
  const end = audioSrc.indexOf('\n};', start);
  const defs = new Set([...audioSrc.slice(start, end).matchAll(/^  ([A-Za-z_][A-Za-z0-9_]*)\s*\(/gm)].map((m) => m[1]));
  check('SFX の定義が読める(60件以上)', defs.size >= 60, `defs=${defs.size}`);
  check('whisper() / heartbeat() の定義は無い(dvで削除済み)', !defs.has('whisper') && !defs.has('heartbeat'));

  const called = new Map(); // name -> 呼び出し元の例
  const note = (name, where) => { if (!called.has(name)) called.set(name, where); };
  const jsFiles = fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.ts'));
  for (const file of jsFiles) {
    const src = read(`js/${file}`);
    for (const m of src.matchAll(/(?:SFX|window\.SFX)\.([A-Za-z_][A-Za-z0-9_]*)/g)) note(m[1], `${file} 直接`);
    for (const m of src.matchAll(/\(SFX as any\)\.([A-Za-z_][A-Za-z0-9_]*)/g)) note(m[1], `${file} (SFX as any)`);
    for (const m of src.matchAll(/\(window\.SFX as [^)]*\)\.([A-Za-z_][A-Za-z0-9_]*)/g)) note(m[1], `${file} (window.SFX as ...)`);
    for (const m of src.matchAll(/playFishSfx\('([A-Za-z_][A-Za-z0-9_]*)'/g)) note(m[1], `${file} playFishSfx`);
    // battle-effects.ts の sfx('name') / battle-coop.ts の coopSfx('name') / coopElementSfx('name')
    for (const m of src.matchAll(/(?:^|[^A-Za-z])sfx\('([A-Za-z_][A-Za-z0-9_]*)'/gm)) note(m[1], `${file} sfx('...')`);
    for (const m of src.matchAll(/coopSfx\('([A-Za-z_][A-Za-z0-9_]*)'/g)) note(m[1], `${file} coopSfx`);
    for (const m of src.matchAll(/coopElementSfx\('([A-Za-z_][A-Za-z0-9_]*)'/g)) note(m[1], `${file} coopElementSfx`);
  }
  const undefinedCalled = [...called.keys()].filter((n) => !defs.has(n));
  check('未定義の SFX を呼んでいる箇所が無い', undefinedCalled.length === 0,
    undefinedCalled.map((n) => `${n} (${called.get(n)})`).join(', '));
  check('whisper / heartbeat の呼び出しがどこにも残っていない',
    !jsFiles.some((f) => /SFX\.(whisper|heartbeat)|['"](whisper|heartbeat)['"]/.test(read(`js/${f}`))));
  const neverCalled = [...defs].filter((n) => !called.has(n));
  check('定義済みの SFX はすべてどこかから呼ばれている(死んだ定義なし)', neverCalled.length === 0,
    `never called: ${neverCalled.join(', ')}`);
  // R3-2 で直した1件の回帰ピン: 図鑑ビューアの happy は sweetPotatoHappy を呼ぶ
  check('図鑑ビューアの happy が sweetHappy(未定義)ではなく sweetPotatoHappy を呼ぶ',
    read('js/island-dex.ts').includes('(SFX as any).sweetPotatoHappy()')
    && !/\(SFX as any\)\.sweetHappy\b/.test(read('js/island-dex.ts')));
}

// =========================================================
// vm + 本物の THREE の用意(モデル数値チェック用)
// =========================================================
function makeThreeCtx(extra = {}) {
  const ctx = vm.createContext({ console, performance, setTimeout, clearTimeout, Math, ...extra });
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  vm.runInContext(read('js/vendor/three.min.js'), ctx);
  return ctx;
}
function loadTs(ctx, rel) {
  const code = transformSync(path.join(root, rel), read(rel));
  if (code.errors.length) throw new Error(code.errors.map((e) => e.message).join('\n'));
  vm.runInContext(code.code, ctx, { filename: rel });
}
// メッシュの前面(z最大)を、回転を考慮して求める(ボディ座標系)
function meshFrontZ(ctx, o) {
  o.geometry.computeBoundingBox();
  const bb = o.geometry.boundingBox;
  let front = -Infinity;
  for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) {
    const v = new ctx.THREE.Vector3(x, y, z).applyEuler(o.rotation).add(o.position);
    if (v.z > front) front = v.z;
  }
  return front;
}

// =========================================================
// 2a) 村人モデル(models-villagers.ts)の数値チェック
// =========================================================
console.log('--- 2a) 村人モデル(models-villagers.ts)の数値チェック ---');
{
  const ctx = makeThreeCtx();
  ctx.VILLAGER_HEIGHT_BY_KIND = { man: 1.69, woman: 1.6, elder: 1.55, granny: 1.5, child: 1.1 };
  loadTs(ctx, 'js/models-villagers.ts');
  const DIMS = {
    elder: { legH: 0.42, torsoH: 0.75, top: 0.38, bot: 0.55, headR: 0.34, lean: 0.08 },
    granny: { legH: 0.38, torsoH: 0.68, top: 0.36, bot: 0.56, headR: 0.33, lean: 0.14 },
    man: { legH: 0.50, torsoH: 0.80, top: 0.36, bot: 0.46, headR: 0.32, lean: 0.00 },
    woman: { legH: 0.46, torsoH: 0.80, top: 0.30, bot: 0.52, headR: 0.32, lean: 0.00 },
    child: { legH: 0.30, torsoH: 0.50, top: 0.28, bot: 0.36, headR: 0.40, lean: 0.00 },
  };
  const headSurf = (hr, x, y, headY) => {
    const v = hr * hr - x * x - (y - headY) * (y - headY);
    return v <= 0 ? 0 : Math.sqrt(v);
  };
  const cases = [
    ['村の老人', 'elder'], ['パン屋のおじいさん', 'elder'], ['港のおかみさん', 'woman'],
    ['南国のおばあ', 'granny'], ['わがし屋の女将', 'woman'], ['炭焼き職人', 'man'],
    ['テストの子', 'child'], ['テストの男', 'man'],
  ];
  for (const [name, kind] of cases) {
    const m = ctx.buildVillagerNPC({ name });
    const d = DIMS[kind];
    const hr = d.headR, headY = d.legH + d.torsoH + hr * 0.7, fs = hr / 0.34;
    const body = m.children[0];
    const meshes = [];
    body.children.forEach((o) => { if (o.isMesh) meshes.push(o); });
    // 目: 球の前面が頭の表面より外
    const eyes = meshes.filter((o) => o.geometry.type === 'SphereGeometry'
      && Math.abs(o.position.y - (headY + 0.02 * fs)) < 0.01 && Math.abs(Math.abs(o.position.x) - 0.12 * fs) < 0.01);
    check(`${name}(${kind}): 目が頭の表面から出ている`, eyes.length === 2
      && eyes.every((o) => meshFrontZ(ctx, o) > headSurf(hr, o.position.x, o.position.y, headY)),
      `eyes=${eyes.length}`);
    // 眉: 箱の前面が頭の表面より外(子どもの眉が埋まっていた R3-2 修正の回帰ピン)
    const brows = meshes.filter((o) => o.geometry.type === 'BoxGeometry'
      && Math.abs(o.position.y - (headY + 0.10 * fs)) < 0.01 && Math.abs(Math.abs(o.position.x) - 0.13 * fs) < 0.01);
    check(`${name}(${kind}): 眉が頭の表面から出ている`, brows.length === 2
      && brows.every((o) => meshFrontZ(ctx, o) > headSurf(hr, o.position.x, o.position.y, headY)),
      `brows=${brows.length} front=${brows.map((o) => meshFrontZ(ctx, o).toFixed(3)).join(',')} surf=${headSurf(hr, 0.13 * fs, headY + 0.10 * fs, headY).toFixed(3)}`);
    // 口: トーラスの管の前面が、輪のすべての点で頭の表面より外(全部埋まっていた R3-2 修正の回帰ピン)
    // (頭飾りのトーラス(頭巾の帯・腰の帯)とは、輪の半径 0.05*fs と高さで区別する)
    const mouths = meshes.filter((o) => o.geometry.type === 'TorusGeometry'
      && Math.abs(o.position.x) < 0.01
      && Math.abs(o.geometry.parameters.radius - 0.05 * fs) < 0.005
      && (Math.abs(o.position.y - (headY - 0.09 * fs)) < 0.01 || Math.abs(o.position.y - (headY - 0.06 * fs)) < 0.01));
    check(`${name}(${kind}): 口(トーラス)が頭の表面から出ている`, mouths.length === 1 && (() => {
      const o = mouths[0];
      const p = o.geometry.parameters;
      const R = p.radius, tube = p.tube;
      const worried = ctx.resolveVillagerLook(name).worried;
      // worried=への字(上半分) / それ以外=にっこり(下半分、rotation.z=π)
      const thetas = [];
      for (let i = 0; i <= 8; i++) thetas.push((worried ? i / 8 : 1 + i / 8) * Math.PI);
      return thetas.every((th) => {
        const x = R * Math.cos(th), y = o.position.y + R * Math.sin(th);
        return (o.position.z + tube) > headSurf(hr, x, y, headY);
      });
    })(), `mouth front=${mouths.length ? (mouths[0].position.z + mouths[0].geometry.parameters.tube).toFixed(3) : '-'}`);
    // 口ひげ(ある場合のみ): 前面が頭の表面より外
    const look = ctx.resolveVillagerLook(name);
    if (look.beard === 'mustache') {
      const mo = meshes.filter((o) => o.geometry.type === 'BoxGeometry'
        && Math.abs(o.position.y - (headY - 0.045 * fs)) < 0.01 && o.position.z > hr * 0.9);
      check(`${name}: 口ひげが頭の表面から出ている`, mo.length === 2
        && mo.every((o) => meshFrontZ(ctx, o) > headSurf(hr, o.position.x, o.position.y, headY)));
    }
    // 前掛け(ある場合のみ): 上・中・下の3点で前面が胴(円すい)の表面より外(下半分が埋まっていた R3-2 修正の回帰ピン)
    // 胴は lean だけ前に傾いているので、表面の z は回転を考慮して求める
    if (look.apron != null) {
      const ap = meshes.find((o) => o.geometry.type === 'BoxGeometry'
        && Math.abs(o.position.y - (d.legH + d.torsoH * 0.42)) < 0.01 && o.position.z > 0.2);
      const torsoY = d.legH + d.torsoH / 2;
      const midR2 = (d.top + d.bot) / 2;
      const slope = (d.bot - d.top) / d.torsoH;
      const lean = d.lean;
      const torsoSurfZAt = (y) => {
        // 胴の前面の線(局所 dy での半径 r=midR-slope*dy)を lean 回転させたときの、体座標 y での表面 z
        const dy = (y - torsoY + midR2 * Math.sin(lean)) / (Math.cos(lean) + slope * Math.sin(lean));
        const r = midR2 - slope * dy;
        return dy * Math.sin(lean) + r * Math.cos(lean);
      };
      const rotX = ap.rotation.x;
      const halfH = ap.geometry.parameters.height / 2;
      const frontAt = (y) => ap.position.z + ap.geometry.parameters.depth / 2 + Math.sin(rotX) * (y - ap.position.y);
      const ys = [ap.position.y - halfH, ap.position.y, ap.position.y + halfH];
      check(`${name}: 前掛けが胴の表面から出ている(上・中・下)`, !!ap
        && ys.every((y) => frontAt(y) > torsoSurfZAt(y)),
        ys.map((y) => `y=${y.toFixed(2)} front=${frontAt(y).toFixed(3)} surf=${torsoSurfZAt(y).toFixed(3)}`).join(' / '));
    }
    // 花(南国のおばあのみ): 3枚の花びらすべて前面が頭の表面より外(中心の金色 r=0.035 とは半径で区別)
    if (look.hat === 'flower') {
      const petals = meshes.filter((o) => o.geometry.type === 'SphereGeometry'
        && Math.abs(o.geometry.parameters.radius - 0.07) < 0.005
        && Math.abs(o.position.x - hr * 0.78) < 0.12 && o.position.y > headY && o.position.z > 0.1);
      check(`${name}: 花びら3枚すべて頭の表面から出ている`, petals.length === 3
        && petals.every((o) => meshFrontZ(ctx, o) > headSurf(hr, o.position.x, o.position.y, headY)),
        `petals=${petals.length} fronts=${petals.map((o) => meshFrontZ(ctx, o).toFixed(3)).join(',')}`);
    }
  }
}

// =========================================================
// 2b) ブロック主人公の小物(models-blocky-hero.ts)の数値チェック
// =========================================================
console.log('--- 2b) ブロック主人公の小物(models-blocky-hero.ts)の数値チェック ---');
{
  const ctx = makeThreeCtx({
    document: {
      getElementById: () => null,
      addEventListener: () => {},
      createElement: () => ({ getContext: () => null }),
    },
  });
  ctx.addEventListener = () => {};
  loadTs(ctx, 'js/models-blocky-hero.ts');
  // 胴・頭の部品を模したメッシュ(実寸の boundingBox を持つ)で小物を組み立てる
  vm.runInContext(`
    const __torso = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.9, 0.6), new THREE.MeshStandardMaterial({ color: 0xffffff }));
    __torso.geometry.computeBoundingBox();
    const __head = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 8), new THREE.MeshStandardMaterial({ color: 0xffffff }));
    __head.geometry.computeBoundingBox();
    const __model = { userData: { torso: __torso, head: __head } };
    this.__model = __model;
    addFoodHeroAccessories(__model);
    this.__acc = __model.userData.foodHeroAccessories;
    this.__torso = __torso; this.__head = __head;
  `, ctx);
  const acc = ctx.__acc;
  check('小物が作られる(エプロン・ポーチ・コック帽)', !!acc && !!acc.apron && !!acc.satchel && !!acc.cap);
  if (acc) {
    // 胴: x -0.4..0.4, y 0.3..1.2, z -0.3..0.3 (frontZ=0.3)
    const torsoFront = 0.3;
    let apronFront = -Infinity, satchelFront = -Infinity;
    acc.apron.traverse((o) => { if (o.isMesh) { const f = meshFrontZ(ctx, o); if (f > apronFront) apronFront = f; } });
    acc.satchel.traverse((o) => { if (o.isMesh) { const f = meshFrontZ(ctx, o); if (f > satchelFront) satchelFront = f; } });
    check('エプロンが胴の前面より外にある', apronFront > torsoFront, `apronFront=${apronFront.toFixed(3)} torsoFront=${torsoFront}`);
    check('腰ポーチが胴の前面より外にある', satchelFront > torsoFront, `satchelFront=${satchelFront.toFixed(3)}`);
    // コック帽の帯は頭より一回り広い(頭幅8 → 帯幅 8*1.07)
    let capW = 0;
    acc.cap.traverse((o) => { if (o.isMesh && o.geometry.type === 'BoxGeometry') capW = Math.max(capW, o.geometry.parameters.width); });
    check('コック帽の帯が頭より広い(埋まらない)', capW > 8, `capW=${capW.toFixed(2)}`);
    check('小物の二重化ガード(2回呼んでも同じもの)', (() => {
      vm.runInContext('addFoodHeroAccessories(__model)', ctx);
      return ctx.__model.userData.foodHeroAccessories === acc;
    })());
  }
}

// =========================================================
// 2c) ステージ10の鳥居(maze-stage10.ts)の数値チェック
// =========================================================
console.log('--- 2c) ステージ10の鳥居(maze-stage10.ts)の数値チェック ---');
{
  const src = read('js/maze-stage10.ts');
  // 額(名札 z=0.2)は笠木(高さ0.26・z厚0.36 → 前面0.18)より前にある
  check('鳥居の額が笠木の前面より前にある', /plaque\.position\.set\(0, 4\.3, 0\.2\)/.test(src)
    && /new THREE\.BoxGeometry\(3\.2, 0\.26, 0\.36\)/.test(src));
  // 南京錠のツル(トーラス R=0.15・管0.045、中心y=本体上端)は本体の幅(±0.25)の内側でつながる
  check('南京錠のツルが本体とつながる位置にある', /shackle\.position\.y = 0\.2/.test(src)
    && /new THREE\.TorusGeometry\(0\.15, 0\.045, 8, 16, Math\.PI\)/.test(src)
    && /new THREE\.BoxGeometry\(0\.5, 0\.4, 0\.2\)/.test(src));
  // 台座の輪は地面に接する(高さ0.1・中心y=0.05 → 0〜0.1)
  check('台座の輪が地面に接する', /new THREE\.CylinderGeometry\(1\.0, 1\.05, 0\.1, 28\)/.test(src)
    && /ring\.position\.y = 0\.05/.test(src));
  // 鳥居の中のボスは台座の上(足元が0.1)に置かれる
  check('鳥居の中のボスが台座の上に置かれる', /mesh\.position\.y = 0\.1 - box\.min\.y/.test(src));
  // 額を支える柱が笠木の上端(3.63)から額の下端(3.8)まで届く
  check('額を支える柱が笠木と額をつないでいる', /post\.position\.set\(x, 3\.74, 0\.02\)/.test(src)
    && /new THREE\.BoxGeometry\(0\.12, 0\.22, 0\.12\)/.test(src));
}

// =========================================================
// 3) PvP (online-room.ts)
// =========================================================
console.log('--- 3) PvP (online-room.ts) ---');
{
  const src = read('js/online-room.ts');
  // 再接続の無限ループが無い: close/error ハンドラから pvpConnect を呼ばない、再接続用の interval が無い
  const closeAt = src.indexOf(`addEventListener('close'`);
  const closeBody = closeAt < 0 ? '' : src.slice(closeAt, src.indexOf('});', closeAt));
  check('切断ハンドラから再接続しない(無限ループなし)', closeAt >= 0 && !closeBody.includes('pvpConnect')
    && !/setInterval\([^)]*pvpConnect/.test(src));
  check('切断時にソケットを null に戻す(再入室できる)', /if \(pvpSocket === socket\) pvpSocket = null;/.test(src));
  check('終了時にソケットを閉じる', /if \(pvpSocket && pvpSocket\.readyState < WebSocket\.CLOSING\) pvpSocket\.close\(\);/.test(src));
  check('二重入室は状態メッセージを出す(R3-2 修正)', /if \(pvpSocket\) \{ pvpSetStatus\('すでに部屋に入っています。'\); return; \}/.test(src));
  check('ノンスが同じときは hello を送り直す(無限ではなく新しいノンスで1回ずつ)', /if \(pvpRemoteNonce === pvpLocalNonce\) \{\s*pvpSendHello\(\);/.test(src));
  check('60秒タイムアウトは単発(再アームは明示的な場面だけ)', (src.match(/pvpArmTimeout\(/g) || []).length >= 5
    && !/setInterval\(pvpArmTimeout/.test(src));

  // vm で pvpConnect を動かし、二重入室のメッセージを確認する
  const timers = [];
  const el = () => ({
    style: {}, hidden: false, textContent: '', value: '', disabled: false, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, getAttribute() { return null; },
    focus() {}, appendChild() {}, replaceChildren() {}, querySelectorAll() { return []; },
    parentNode: null, children: [],
  });
  const els = new Map();
  class FakeSocket {
    constructor(url) { this.url = url; this.readyState = 0; }
    addEventListener() {}
    send() {}
    close() { this.readyState = 3; }
  }
  FakeSocket.OPEN = 1; FakeSocket.CLOSING = 2; FakeSocket.CLOSED = 3;
  const ctx = vm.createContext({
    console, performance, Math, URL,
    document: {
      getElementById: (id) => { if (!els.has(id)) els.set(id, el()); return els.get(id); },
      createElement: () => el(),
      createComment: () => ({ parentNode: null, remove() {} }),
      addEventListener: () => {},
    },
    location: { protocol: 'https:', host: 'example.invalid' },
    WebSocket: FakeSocket,
    fetch: () => Promise.resolve({}),
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    requestAnimationFrame: () => {},
  });
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  ctx.crypto = { getRandomValues: (arr) => { for (let i = 0; i < arr.length; i++) arr[i] = (i * 37 + 11) % 256; return arr; } };
  ctx.getPlayerFighters = () => ([{
    name: 'テスト', element: 'fire', hp: 50, maxHp: 100, mp: 10, maxMp: 20,
    atk: 10, spd: 10, level: 5, skills: [],
  }]);
  ctx.getFreshnessEffects = () => ({ atkMult: 1 });
  ctx.TRAINER = { name: 'テスト' };
  // online-room.ts は pvp-battle.ts の pvpBuildModelDescriptor を使う(読み込み順の依存)。先に読む。
  ctx.ELEMENT_AFFINITY = { fire: {}, water: {}, nature: {}, light: {}, dark: {} };
  ctx.ELEMENT_ATK_STAB = 1.25;
  ctx.DEFEND_DAMAGE_REDUCTION = 0.5;
  loadTs(ctx, 'js/pvp-battle.ts');
  loadTs(ctx, 'js/online-room.ts');
  vm.runInContext(`pvpConnect('ABC234')`, ctx);
  const statusEl = els.get('pvp-room-status');
  check('PvP: 1回目の接続でソケットができる', vm.runInContext('!!pvpSocket', ctx));
  vm.runInContext(`pvpConnect('EFG234')`, ctx);
  check('PvP: 接続中の二重入室は「すでに部屋に入っています。」と出す',
    statusEl.textContent === 'すでに部屋に入っています。', `status=${JSON.stringify(statusEl.textContent)}`);
  check('PvP: 二重入室でソケットは作り直されない', vm.runInContext('pvpSocket.url', ctx).includes('code=ABC234'));
}

// =========================================================
// 4) ログインボーナス・日付ロジックの端境
// =========================================================
console.log('--- 4) ログインボーナス・日付ロジックの端境 ---');
{
  const src = read('js/login-bonus.ts');
  check('日付は Intl + Asia/Tokyo で統一されている', /timeZone: 'Asia\/Tokyo'/.test(src)
    && /new Intl\.DateTimeFormat\('sv-SE'/.test(src));
  check('日またぎ: 受け取り日より今日が進んでいれば開く(単調ガード)', /if \(isLoginBonusClaimedForToday\(\)\) return;/.test(src) && /getLoginBonusDate\(\) <= loginBonusLastDate/.test(src));
  check('「あとで」で閉じた日はその日はもう出さない', /loginBonusDismissedDate = getLoginBonusDate\(\);/.test(src)
    && /if \(loginBonusDismissedDate === getLoginBonusDate\(\)\) return;/.test(src));
  // 2026/12/04 周期制: 「それ以上出ない」ではなく、周期の上限を超えた受け取りを止めるガード。
  check('周期の上限を超えては受け取れない', /loginBonusClaimedDays >= LOGIN_BONUS_REWARDS\.length\) return;/.test(src));
  check('7日目の紹介は島にいるときだけ出す(島離れガード)', /if \(typeof islandOverlayOpen !== 'undefined' && !islandOverlayOpen\) return;/.test(src));
  check('受け取りボタンは受け取り後に無効化される(二重受け取り防止)', /claimButton\.disabled = true; claimButton\.textContent = 'うけとった！';/.test(src));

  // vm で7日分の流れを動かす(日付は FakeDate で進める)
  const timers = [];
  const els = new Map();
  const mkEl = (id) => ({
    id, style: { display: 'none' }, hidden: false, textContent: '', innerHTML: '',
    value: '', disabled: false, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    _listeners: {},
    addEventListener(t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); },
    click() { (this._listeners.click || []).forEach((fn) => fn()); },
  });
  const ctx = vm.createContext({
    console, performance, Math,
    document: {
      getElementById: (id) => { if (!els.has(id)) els.set(id, mkEl(id)); return els.get(id); },
      createElement: () => mkEl('x'),
      addEventListener: () => {},
    },
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout: () => {},
  });
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  let fakeNow = Date.UTC(2026, 11, 1, 0, 0, 0); // 2026-12-01 09:00 JST
  class FakeDate extends Date {
    constructor(...a) { super(...(a.length ? a : [FakeDate.now()])); }
    static now() { return fakeNow; }
  }
  ctx.Date = FakeDate;
  ctx.diamonds = 10; ctx.coins = 0; ctx.stamina = 5; ctx.MAX_STAMINA = 10;
  ctx.saveGame = () => {};
  ctx.updateCurrencyUI = () => {}; ctx.updateStaminaUI = () => {};
  // 2026/12/04 変更(段階1・案3): ログインボーナスは島のチュートリアル完了後に出る仕様になった。
  // このシナリオは「毎日受け取るプレイヤー」=チュートリアル完了後の状態で検証する。
  // (ガード自体の検証は test_first_five_minutes.js が担当)
  ctx.storyFlags = { seenTakeoIslandTutorial: true };
  ctx.STORY = { loginBonusDay7Intro: [{ name: 'タケオ', text: 'オアシスへ行こう！' }] };
  let introCalls = 0;
  ctx.showDialogueOnce = (flag) => {
    // 本物と同じく、フラグが立っていたらもう流さない
    if (ctx.storyFlags[flag]) return;
    introCalls++; ctx.storyFlags[flag] = true;
  };
  ctx.islandOverlayOpen = true; ctx.dialogueOpen = false;
  ctx.isIslandMenuOpen = () => false;
  ctx.setShopNpcPortrait = () => {};
  // 対象の要素を先に作っておく(モーダル等は openLoginBonus の中で getElementById される)
  ['login-bonus-modal', 'login-bonus-cards', 'login-bonus-result', 'btn-login-bonus-claim',
   'btn-login-bonus-close', 'login-bonus-takeo-img', 'login-bonus-takeo-line'].forEach((id) => {
    if (!els.has(id)) els.set(id, mkEl(id));
  });
  loadTs(ctx, 'js/login-bonus.ts');
  const day = (n) => { fakeNow = Date.UTC(2026, 11, n, 0, 0, 0); }; // JST 09:00
  const modal = els.get('login-bonus-modal');
  const claimBtn = els.get('btn-login-bonus-claim');
  const jstDate = () => vm.runInContext('getLoginBonusDate()', ctx);

  check('JSTの日付になる(UTC 12/03 15:00 = JST 12/04 00:00 → 12-04)', (() => {
    fakeNow = Date.UTC(2026, 11, 3, 15, 0, 0);
    return jstDate() === '2026-12-04';
  })(), `got=${jstDate()}`);

  // 7日分の受け取り
  let ok7 = true;
  const diamondsBefore = ctx.diamonds;
  for (let n = 1; n <= 7; n++) {
    day(n);
    vm.runInContext('checkLoginBonus()', ctx);
    if (modal.style.display !== 'flex') { ok7 = false; break; }
    claimBtn.click();
    if (claimBtn.disabled !== true) { ok7 = false; break; }
  }
  check('7日連続で受け取れる(1日1回・ボタン無効化つき)', ok7
    && vm.runInContext('loginBonusClaimedDays', ctx) === 7);
  // 2026/12/04 周期制: 1周期の合計は ダイヤ10・コイン450(旧: ダイヤ9・コイン400+スタミナ)。
  check('7日分の報酬が入る(ダイヤ10・コイン450)', ctx.diamonds === diamondsBefore + 10 && ctx.coins === 450, `diamonds=${ctx.diamonds} coins=${ctx.coins}`);
  // 7日目の受け取りタイマー(1200ms)を進める: モーダルが閉じて紹介会話が流れる
  const fireTimers = () => { const q = timers.splice(0); q.forEach((fn) => fn()); };
  fireTimers();
  // 2026/12/04 周期制: 旧仕様は「もう開かない」だったが、作り替えで
  // 「翌日には次の周期が開く」に変わった(受け取り済みの日の再表示は従来どおり無い)。
  check('7日目を受け取っても、翌日には次の周期が開く', (() => {
    day(8);
    vm.runInContext('checkLoginBonus()', ctx);
    return modal.style.display === 'flex'
      && vm.runInContext('loginBonusClaimedDays', ctx) === 0
      && vm.runInContext('loginBonusCyclesCompleted', ctx) === 1;
  })());
  // 7日目の紹介会話が流れる(1200ms後)
  check('7日目の紹介会話が流れる(1200ms後)',
    introCalls === 1 && ctx.storyFlags.seenLoginBonusDay7Intro === true, `introCalls=${introCalls}`);
  // 追いかけ紹介は一度だけ(フラグが立っているので2回目は出ない)
  check('追いかけ紹介は一度だけ', (() => {
    introCalls = 0;
    vm.runInContext('checkLoginBonusDay7Intro()', ctx);
    fireTimers();
    return introCalls === 0;
  })());

  // 「あとで」で閉じた日はもう出ない・翌日は出る
  check('「あとで」で閉じた日はもう出ない・翌日は出る', (() => {
    vm.runInContext('loginBonusClaimedDays = 2; loginBonusLastDate = ""; loginBonusDismissedDate = "";', ctx);
    day(10);
    vm.runInContext('checkLoginBonus()', ctx);
    if (modal.style.display !== 'flex') return false;
    els.get('btn-login-bonus-close').click();
    vm.runInContext('checkLoginBonus()', ctx);
    if (modal.style.display === 'flex') return false;
    day(11);
    vm.runInContext('checkLoginBonus()', ctx);
    return modal.style.display === 'flex';
  })());
  // S8(時計ロールバック): 2026/12/09 監視監査で単調ガードを入れた。
  // 受け取り日が未来(時計を戻した状態)では「今日は受け取り済み」として開かず、
  // 日付の往復で無限に受け取ることはできない。
  check('[S8・対策済み] 時計を戻しても受け取り日が未来ならモーダルは開かない', (() => {
    vm.runInContext('loginBonusClaimedDays = 3; loginBonusLastDate = "2026-12-11"; loginBonusDismissedDate = "";', ctx);
    day(8); // 時計を 12/11 → 12/08 に戻した状態
    modal.style.display = 'none';
    vm.runInContext('checkLoginBonus()', ctx);
    return modal.style.display !== 'flex';
  })());
}

// =========================================================
// 5) 島の発見・図鑑の端境
// =========================================================
console.log('--- 5) 島の発見・図鑑の端境 ---');
{
  const dexSrc = read('js/island-dex.ts');
  const discSrc = read('js/island-discovery.ts');
  const saveSrc = read('js/save.ts');
  const cfgSrc = read('js/config.ts');
  // 発見のカウント: 3か所の定義があり、朝の拾い物と見晴らし台の案内は撤去済み(2026/12/11)
  check('島の発見ポイントは3か所', (discSrc.match(/id: '(shoreSalt|hillBerry|eveningMoonfish)'/g) || []).length === 3);
  check('朝の拾い物と見晴らし台の案内は撤去されている', !discSrc.includes("id: 'morningHerb'")
    && !discSrc.includes('function openLookoutSurvey') && discSrc.includes('function spawnIslandShopBeam'));
  check('夜の時間帯判定は JST 統一(getGameJstHour)', /window\.getGameJstHour/.test(discSrc)
    && /hour >= 18 \|\| hour < 5/.test(discSrc));
  check('発見ポイントは島の歩ける範囲の内側だけ表示される', /getCurrentIslandRadius\(\) - ISLAND_DISCOVERY_EDGE_MARGIN/.test(discSrc));
  // 図鑑ボーナス・マイルストーン: B7b の型ずれの回帰ピン
  check('図鑑マイルストーンは数値の Set で復元される(B7b 回帰ピン)',
    /dexClaimedMilestones = numberSet\(data\.dexClaimedMilestones\)/.test(saveSrc));
  check('図鑑マイルストーンの判定は Set.has(数値)で一貫している',
    /dexClaimedMilestones\.has\(m\.count\)/.test(cfgSrc) && /dexClaimedMilestones\.add\(m\.count\)/.test(cfgSrc));
  check('捕獲数の復元は数値だけを拾う(B7b 回帰ピン)', /sanitizedCounts/.test(saveSrc)
    && /caughtCounts = sanitizedCounts;/.test(saveSrc));
  check('図鑑ボーナス(HP/攻撃)は新規なかまにも反映される', /dexHpBonus/.test(cfgSrc) && /calcRecruitStats/.test(cfgSrc));
  check('図鑑ボーナスの倍率はセーブ・復元される', /dexSpeedBonusMult/.test(saveSrc) && /dexExpBonusMult/.test(saveSrc) && /dexCoinBonusMult/.test(saveSrc));
  // 冷蔵庫: 破棄→作り直しの経路が揃っている
  // 2026/12/16 追随(loop13): リサイズ再構築で選択リングのフェード値が跳ばないよう、
  // 破棄前に prevRingOpacity へ控える1行が入った。破棄自体は作り直しの前に残っている。
  // 2026/12/16 追随(loop15): リサイズ再構築で仮想時計を戻す restoreVirtualSec 引数が
  // 増えた。破棄→作り直しの順序自体は不変なので、引数の新形にだけ合わせる。
  // 2026/12/16 追随(loop22): 向き(prevRotationY)も破棄前に控える行が増え、
  // 関数冒頭から破棄までの距離が伸びた。順序の意味は不変なので窓だけ広げる。
  check('冷蔵庫シーンは作り直す前に破棄する', /function initBoxFridgeScene\(canvas: HTMLCanvasElement(?:, restoreVirtualSec\?: number)?\): void \{[\s\S]{0,600}?disposeBoxFridgeScene\(\);/.test(dexSrc)
    && dexSrc.indexOf('prevRingOpacity') < dexSrc.indexOf('disposeBoxFridgeScene();', dexSrc.indexOf('function initBoxFridgeScene')));
  check('冷蔵庫の破棄で forceContextLoss する(コンテキスト解放)', /boxFridgeRenderer\.forceContextLoss\(\)/.test(dexSrc));
  check('冷蔵庫は8体まで表示し、残りは文言で案内する', /box\.slice\(0, 8\)/.test(dexSrc) && /ほか \$\{box\.length - 8\}体/.test(dexSrc));
  check('冷蔵庫の表示は空のボックスでも落ちない(showFighters が空でも描画する)', /const showFighters = box\.slice\(0, 8\);/.test(dexSrc));
}

// =========================================================
console.log(`\nR3-2 deepdive: ${passed} passed, ${failed} failed`);
if (failed) { console.error('FAILED'); process.exit(1); }
