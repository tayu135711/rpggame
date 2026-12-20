/**
 * test/test_name_model_smallfix_1219.js — 名前と見た目の小修正 2026/12/19
 * js/models-name-fix.ts が種族 idx で build/evolvedBuild を包み、
 * 記号パーツ(nameFixProp)と色調整を足すことを確認する。
 * 数値・名前・セーブ形式には触らない。改名と競合しないよう名前で引かない。
 * 実行方法: node test/test_name_model_smallfix_1219.js
 */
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
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

console.log('== 名前と見た目の小修正 ==');

/* ---------- 読み込み順 ---------- */
{
  const srcMain = read('src/main.ts');
  const indexHtml = read('index.html');
  const charCheck = read('character-check.html');
  const sw = read('sw.js');
  check('src/main.ts: food-glb の後に name-fix', srcMain.indexOf('models-name-fix.ts') > srcMain.indexOf('models-food-glb.ts'));
  check('index.html: food-glb の後に name-fix', indexHtml.indexOf('models-name-fix.ts') > indexHtml.indexOf('models-food-glb.ts'));
  check('character-check.html: food-glb の後に name-fix', charCheck.indexOf('models-name-fix') > charCheck.indexOf('models-food-glb'));
  check('sw.js: プリキャッシュに入っている', sw.includes("'./js/models-name-fix.js'"));
}

/* ---------- vm で装飾レイヤーを実行 ---------- */
const ctx = vm.createContext({ console, performance, setTimeout, Math });
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), ctx);

function loadCode(code, filename) {
  const out = transformSync(path.join(root, filename), code);
  if (out.errors.length) throw new Error(out.errors.map((e) => e.message).join('\n'));
  vm.runInContext(out.code, ctx, { filename });
}

// 種族 idx に対応するダミー生成関数(丸い体+黒い目+ピンクの目)
vm.runInContext(`
  function dummyBuild(bodyColor) {
    return function () {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10),
        new THREE.MeshStandardMaterial({ color: bodyColor }));
      body.position.y = 0.55;
      g.add(body);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0x1a1a22 }));
      eye.position.set(-0.16, 0.66, 0.46);
      g.add(eye);
      const pinkEye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xff5c8a }));
      pinkEye.position.set(0.16, 0.66, 0.46);
      g.add(pinkEye);
      return g;
    };
  }
  window.ENEMY_TYPES = [];
  for (let i = 0; i < 102; i++) {
    window.ENEMY_TYPES.push({ name: 'dummy' + i, build: dummyBuild(0xcf8a2a), evolvedBuild: dummyBuild(0xcf8a2a) });
  }
`, ctx);

loadCode(read('js/models-name-fix.ts'), 'js/models-name-fix.ts');

function propsOf(model) {
  const kinds = [];
  model.traverse((o) => { if (o.userData && o.userData.nameFixProp) kinds.push(o.userData.nameFixProp); });
  return kinds;
}
function bodyColorOf(model) {
  let c = null;
  model.traverse((o) => {
    if (!c && o.isMesh && o.geometry && o.geometry.type === 'SphereGeometry' && o.geometry.parameters.radius === 0.5) {
      c = o.material.color;
    }
  });
  return c;
}

// 対象 idx は通常・進化の両方で例外なく生成でき、記号が付く
{
  const idxs = Object.keys(ctx.NAME_FIX_BY_IDX).map(Number);
  check('対象種族が40種以上ある', idxs.length >= 40, `count=${idxs.length}`);
  let bad = [];
  idxs.forEach((idx) => {
    [false, true].forEach((ev) => {
      try {
        const m = ev ? ctx.ENEMY_TYPES[idx].evolvedBuild() : ctx.ENEMY_TYPES[idx].build();
        if (!m || !m.isObject3D) bad.push(`${idx}/${ev}: modelなし`);
      } catch (e) { bad.push(`${idx}/${ev}: ${e.message}`); }
    });
  });
  check('対象全種族が通常・進化とも生成できる', bad.length === 0, bad.join(' / '));
}

// 代表的な記号
{
  const cases = [
    [67, false, 'chocoGroove', '板チョコの溝'],
    [7, false, 'taiyakiHachimaki', 'たい焼き忍者の鉢巻'],
    [7, true, 'taiyakiStar', '特上たい焼き忍者の星'],
    [43, false, 'kakigoriBowl', 'いちごかき氷の器'],
    [43, false, 'kakigoriSyrup', 'いちごかき氷のシロップ'],
    [65, false, 'umeboshiSalt', '梅干しの塩'],
    [50, false, 'xiaolongbaoFuse', '小籠包ボムの導火線'],
    [56, false, 'pirateEyepatch', 'カビパン海賊の眼帯'],
    [2, false, 'donutRingFront', 'ドーナツの輪'],
    [2, true, 'steam', 'アツアツの湯気'],
    [4, false, 'matchaSwirl', '抹茶ロールの渦'],
    [31, false, 'melonpanLattice', 'メロンパンの格子'],
    [32, false, 'anpanHalo', 'あんぱん地蔵の光背'],
    [24, true, 'cheeseIn', 'チーズインのとろけ'],
    [26, true, 'chickenBone', '骨付きニワトリの骨'],
    [34, false, 'pretzelShield', 'プレッツェル騎士の盾'],
    [34, false, 'pretzelSword', 'プレッツェル騎士の剣'],
    [34, true, 'pretzelSalt', '岩塩の塩粒'],
    [25, false, 'gyozaPleat', 'ぎょうざのひだ'],
    [21, false, 'ebiTail', 'えびフライの尾'],
    [12, false, 'grapeWing', 'ぶどう妖精の羽'],
    [12, true, 'grapeWing', 'マスカット妖精の羽'],
    [3, false, 'tartBerry', 'いちごタルト姫の苺'],
    [3, true, 'tartTiara', 'ダブルいちごタルト姫のティアラ'],
    [61, false, 'expiryLabel', '期限切れ缶づめ兵の期限表示'],
    [46, false, 'hoshigakiPowder', '干し柿の白い粉'],
    [79, false, 'chefHat', 'カビケーキ調理長のコック帽'],
    [57, false, 'mikanCannon', 'カビみかん砲手の大砲'],
    [58, false, 'hamSection', 'カビハム見張りのハム断面'],
    [78, false, 'navigatorCap', 'カビきのこ航海士の帽子'],
    [49, false, 'anninBowl', '杏仁豆腐の器'],
    [55, false, 'kojiGrain', '麹の米粒'],
    [72, false, 'candyTwist', 'キャンディのねじれ'],
    [69, false, 'onigiriTriangle', 'くされおにぎりの三角'],
    [0, false, 'chocoDropTip', 'チョコドロップのしずく'],
    [41, true, 'goldCrown', '黄金マロンライダーの金冠'],
    [93, true, 'flame', '炎のブリトーファイターの炎'],
    [97, false, 'cottonStick', 'わたあめの棒'],
    [97, true, 'rainbowArc', '虹色わたあめの虹'],
    [42, true, 'midnightMoon', '真夜中の月'],
    [35, true, 'awakeEye', '目覚めのフランスパンの目'],
    [94, true, 'awakeEye', '目覚めのまるパンの目'],
    [36, true, 'eliteChevron', '精鋭カニ衛兵の山形'],
    [90, false, 'generalCap', 'ジンジャーブレッド将軍の軍帽(実測基準・二重飾り防止で小修正側)'],
    [90, false, 'generalEpaulette', 'ジンジャーブレッド将軍の肩章'],
    [90, false, 'gingerIcing', 'ジンジャーブレッド将軍のアイシング'],
    [90, true, 'generalCrest', '大将軍ジンジャーブレッドの前立て'],
    [9, true, 'generalCrest', '大将軍羊羹の前立て'],
    [13, true, 'generalCrest', '大将軍マスクメロンの前立て'],
    [15, true, 'generalCrest', '大将軍ケガ二マンの前立て'],
  ];
  cases.forEach(([idx, ev, kind, label]) => {
    const m = ev ? ctx.ENEMY_TYPES[idx].evolvedBuild() : ctx.ENEMY_TYPES[idx].build();
    check(label, propsOf(m).includes(kind), `props=${propsOf(m).join(',')}`);
  });
}

// 進化形の色: 黄金・深海・真紅・特濃・ビター・完熟・真夜中が通常と違う
{
  const goldIdx = [41, 40, 95, 96, 11];
  goldIdx.forEach((idx) => {
    const n = bodyColorOf(ctx.ENEMY_TYPES[idx].build());
    const e = bodyColorOf(ctx.ENEMY_TYPES[idx].evolvedBuild());
    check(`黄金系 idx${idx}: 進化形が金色寄り`, e.r > n.r && e.g > n.g && e.r > e.g && e.g > e.b * 2, `normal=${n.getHexString()} evolved=${e.getHexString()}`);
  });
  const deepIdx = [17, 23, 91, 92];
  deepIdx.forEach((idx) => {
    const n = bodyColorOf(ctx.ENEMY_TYPES[idx].build());
    const e = bodyColorOf(ctx.ENEMY_TYPES[idx].evolvedBuild());
    check(`深海系 idx${idx}: 進化形が暗い青寄り`, e.r < n.r * 0.8 && e.b >= e.r, `normal=${n.getHexString()} evolved=${e.getHexString()}`);
  });
  const crimson = bodyColorOf(ctx.ENEMY_TYPES[39].evolvedBuild());
  check('真紅のカニロード: 赤が強い', crimson.r > crimson.g * 1.8 && crimson.r > crimson.b * 1.5, crimson.getHexString());
  const tokuno = bodyColorOf(ctx.ENEMY_TYPES[4].evolvedBuild());
  const matcha = bodyColorOf(ctx.ENEMY_TYPES[4].build());
  check('特濃抹茶ロール: 通常より濃い', tokuno.r < matcha.r && tokuno.g < matcha.g, `${matcha.getHexString()} -> ${tokuno.getHexString()}`);
  const bitter = bodyColorOf(ctx.ENEMY_TYPES[0].evolvedBuild());
  const choco = bodyColorOf(ctx.ENEMY_TYPES[0].build());
  check('ビターチョコドロップ: 通常より濃い', bitter.r < choco.r, `${choco.getHexString()} -> ${bitter.getHexString()}`);
  const ripe = bodyColorOf(ctx.ENEMY_TYPES[10].evolvedBuild());
  check('完熟いちごスライム: 赤が強い', ripe.r > ripe.g * 1.8, ripe.getHexString());
}

// ダークモンブランのピンクの目は真夜中でも 0xff5c8a のまま、黒い目も赤くならない
{
  const m = ctx.ENEMY_TYPES[42].evolvedBuild();
  let pink = null, black = null;
  m.traverse((o) => {
    if (!o.isMesh || !o.material || !o.material.color) return;
    const hex = o.material.color.getHex();
    if (hex === 0xff5c8a) pink = o;
    if (hex === 0x1a1a22) black = o;
  });
  check('真夜中のダークモンブラン: ピンクの目(0xff5c8a)が残る', !!pink);
  check('真夜中のダークモンブラン: 黒い目が赤くならない', !!black);
  const body = bodyColorOf(m);
  const normal = bodyColorOf(ctx.ENEMY_TYPES[42].build());
  check('真夜中のダークモンブラン: 体は通常より暗い', body.r < normal.r && body.g < normal.g,
    `${normal.getHexString()} -> ${body.getHexString()}`);
}

// 二重インストールで装飾が重ならない
{
  ctx.installNameFixModels();
  const m = ctx.ENEMY_TYPES[67].build();
  const grooves = propsOf(m).filter((k) => k === 'chocoGroove').length;
  check('二重インストールでも溝が重ならない', grooves === 3, `grooves=${grooves}`);
}

// ムキムキマンの筋肉(生成関数側)
{
  const trainer = read('js/models-trainer.ts');
  check('ムキムキマン: 大胸筋', trainer.includes("'mukimukiPec'"));
  check('ムキムキマン: 上腕二頭筋', trainer.includes("'mukimukiBiceps'"));
  check('ムキムキマン: 前腕', trainer.includes("'mukimukiForearm'"));
}

// 名前文字列で引いていない(改名と競合しない)
{
  const src = read('js/models-name-fix.ts');
  check('名前で引いていない(idx で引く)', !src.includes('t.name') && src.includes('NAME_FIX_BY_IDX[idx]'));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
