// モデル修正の弾(du)のテスト: 監査で見つかったモデルの不具合50件(大6・中19・小25)
// +二重目7件+改名の取り残し。数値で検証する(目のzが体の表面の外にあるか、
// トーラスのRが体の半径より大きいか、など)。本物のTHREEでモデルを組み立てる。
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
function approx(a, b, tol) { return Math.abs(a - b) <= (tol === undefined ? 0.02 : tol); }

// ---------- vm の用意(本物の THREE でモデルを組み立てる) ----------
const ctx = vm.createContext({ console, performance, setTimeout, Math });
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
vm.runInContext(fs.readFileSync(path.join(root, 'js/vendor/three.min.js'), 'utf8'), ctx);
function loadFile(f) {
  const code = transformSync(path.join(root, f), fs.readFileSync(path.join(root, f), 'utf8'));
  if (code.errors.length) throw new Error(code.errors.map((e) => e.message).join('\n'));
  vm.runInContext(code.code, ctx, { filename: f });
}
[
  'js/models-common.ts', 'js/models-stage1.ts', 'js/models-stage2-3.ts', 'js/models-stage4-5.ts',
  'js/models-stage6.ts', 'js/models-stage7.ts', 'js/models-stage8.ts', 'js/models-stage9.ts',
  'js/models-stage11.ts', 'js/models-stage12.ts', 'js/models-stage14-16.ts',
  'js/models-event-wreck.ts', 'js/models-trainer.ts',
  'js/models-stage4-5-sculpt.ts', 'js/models-stage6-8-sculpt.ts', 'js/models-stage9-16-sculpt.ts',
].forEach(loadFile);

// ---------- 判定ヘルパー ----------
function meshes(g) { const a = []; g.traverse((o) => { if (o.isMesh) a.push(o); }); return a; }
// 位置が (x,y,z) に近いメッシュ(許容 tol)
function near(list, x, y, z, tol) {
  tol = tol === undefined ? 0.03 : tol;
  return list.filter((o) => Math.abs(o.position.x - x) < tol && Math.abs(o.position.y - y) < tol && Math.abs(o.position.z - z) < tol);
}
function geoParam(o, key) { return o.geometry && o.geometry.parameters ? o.geometry.parameters[key] : undefined; }
function isWhite(o) { return o.material && o.material.color && o.material.color.getHex && o.material.color.getHex() === 0xffffff; }
// コメントを除く(コメント中の古い名前に引っかからないため)
function stripComments(s) { return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, ''); }
// ソース中のテーブルを切り出す(開始マーカー〜終了マーカー)
function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }
function sliceTable(src, startSig, endSig) {
  const s = src.indexOf(startSig);
  if (s < 0) return null;
  const e = src.indexOf(endSig, s + startSig.length);
  if (e < 0) return null;
  return src.slice(s, e + endSig.length);
}

// =========================================================
// 25) 改名の取り残し(コード側のキー)
// =========================================================
console.log('--- 25) 改名の取り残し ---');
{
  const cfg = read('js/config.ts');
  const evo = sliceTable(cfg, 'const EVOLUTION_ALLOWED_NAMES = new Set([', ']);');
  check('EVOLUTION_ALLOWED_NAMES が抜き出せる', !!evo);
  if (evo) {
    check('進化許可に チョコドロップ がある', evo.includes("'チョコドロップ'"));
    check('進化許可に古い チョコおばけ が無い', !evo.includes('チョコおばけ'));
  }
  const skills = sliceTable(cfg, 'const ALLY_SKILL_PROFILES: Record<string, SkillDef> = {', '\n};');
  check('ALLY_SKILL_PROFILES が抜き出せる', !!skills);
  if (skills) {
    check('仲間の技に チョコドロップ がある', skills.includes("'チョコドロップ':"));
    check('仲間の技に古い チョコおばけ が無い', !stripComments(skills).includes('チョコおばけ'));
  }
  const evoSkills = sliceTable(cfg, 'const EVOLVED_SKILL_PROFILES: Record<string, SkillDef> = {', '\n};');
  check('EVOLVED_SKILL_PROFILES が抜き出せる', !!evoSkills);
  if (evoSkills) {
    check('進化後の技に ビターチョコドロップ がある', evoSkills.includes("'ビターチョコドロップ':"));
    check('進化後の技に古い ビターチョコおばけ が無い', !stripComments(evoSkills).includes('ビターチョコおばけ'));
  }
  const fresh = sliceTable(cfg, 'const FRESHNESS_TABLE: Record<string, FreshnessEntry> = {', '\n};');
  check('FRESHNESS_TABLE が抜き出せる', !!fresh);
  if (fresh) {
    check('鮮度表に チョコドロップ がある', fresh.includes("'チョコドロップ':"));
    check('鮮度表に バースデーケーキ王 がある', fresh.includes("'バースデーケーキ王':"));
    check('鮮度表に古い チョコおばけ が無い', !stripComments(fresh).includes('チョコおばけ'));
    check('鮮度表に古い ホールケーキ王 が無い', !stripComments(fresh).includes('ホールケーキ王'));
  }
  const speech = sliceTable(cfg, 'const BOSS_SPEECH_LINES: Record<string,', '\n};');
  check('BOSS_SPEECH_LINES が抜き出せる', !!speech);
  if (speech) {
    check('ボスセリフに バースデーケーキ王 がある', speech.includes("'バースデーケーキ王':"));
    check('ボスセリフに古い ホールケーキ王 が無い', !speech.includes('ホールケーキ王'));
  }
  const ex = sliceTable(cfg, 'const EX_STAGES: ExStageDef[] = [', '\n];');
  check('EX_STAGES が抜き出せる', !!ex);
  if (ex) {
    check('EXボスに 怒りのバースデーケーキ王 がある', ex.includes("'怒りのバースデーケーキ王'"));
    check('EXボスに古い 怒りのホールケーキ王 が無い', !ex.includes('怒りのホールケーキ王'));
    // EXボスのセリフ引きが当たること(怒りの を外した名前が BOSS_SPEECH_LINES にある)
    if (speech) {
      check('怒りのバースデーケーキ王 のセリフ引きが当たる',
        speech.includes("'バースデーケーキ王':"));
    }
  }
  const stomach = read('js/stomach.ts');
  const assigned = sliceTable(stomach, 'const assigned: Record<string, Nutrient> = {', '\n  };');
  check('栄養の個別割り当てが抜き出せる', !!assigned);
  if (assigned) {
    check('栄養の割り当てに チョコドロップ=脂質 がある', /'チョコドロップ': 'fat'/.test(assigned));
    check('栄養の割り当てに バースデーケーキ王=脂質 がある', /'バースデーケーキ王': 'fat'/.test(assigned));
    check('栄養の割り当てに古い チョコおばけ が無い', !stripComments(assigned).includes('チョコおばけ'));
    check('栄養の割り当てに古い ホールケーキ王 が無い', !stripComments(assigned).includes('ホールケーキ王'));
  }
  const fx = read('js/battle-effects.ts');
  const idle = sliceTable(fx, 'const BOSS_IDLE_STYLES: Record<string, string> = {', '\n};');
  check('BOSS_IDLE_STYLES が抜き出せる', !!idle);
  if (idle) {
    check('ボスの待機モーションに バースデーケーキ王 がある', idle.includes("'バースデーケーキ王':"));
    check('ボスの待機モーションに古い ホールケーキ王 が無い', !idle.includes('ホールケーキ王'));
  }
  const dex = read('js/island-dex.ts');
  const gap = sliceTable(dex, 'const DEX_GAP_CATCHPHRASES: Record<string, string> = {', '\n};');
  check('DEX_GAP_CATCHPHRASES が抜き出せる', !!gap);
  if (gap) {
    check('図鑑のセリフに バースデーケーキ王 がある', gap.includes("'バースデーケーキ王':"));
    check('図鑑のセリフに古い ホールケーキ王 が無い', !gap.includes('ホールケーキ王'));
  }
}

// =========================================================
// 1) おにぎりロード(ベース)
// =========================================================
console.log('--- 1) おにぎりロード ---');
{
  const g = ctx.buildOnigiriLord();
  const ms = meshes(g);
  // 武器と腕の登録(攻撃モーションで槌と腕が振れる)
  check('槌が武器として登録されている', !!g.userData.weaponMesh && g.userData.weaponKind === 'hammer');
  check('両腕が肩軸で登録されている', !!g.userData.armL && !!g.userData.armR);
  check('槌は左腕の握りにある', !!g.userData.weaponMesh && g.userData.weaponMesh.parent === g.userData.armL);
  // 体は3面の三角柱で、60°回して平らな面を正面に
  const body = ms.filter((o) => o.geometry.type === 'CylinderGeometry' && approx(geoParam(o, 'height'), 1.65) && approx(o.position.y, 1.05));
  check('おにぎりロードの体がある', body.length === 1);
  if (body.length === 1) check('体が60°回っている(平らな面が正面)', approx(body[0].rotation.y, Math.PI / 3, 0.01));
  const nori = ms.filter((o) => o.geometry.type === 'CylinderGeometry' && approx(geoParam(o, 'height'), 0.6) && approx(o.position.y, 0.5));
  check('海苔の帯がある', nori.length === 1);
  if (nori.length === 1) check('海苔の帯も60°回っている', approx(nori[0].rotation.y, Math.PI / 3, 0.01));
  // 正面の面は z=0.5*r(y)。r(y)=1.0+(y-0.225)/1.65*0.12
  const faceZ = (y) => 0.5 * (1.0 + (y - 0.225) / 1.65 * 0.12);
  // 目(球 r=0.1を横に伸ばした鋭い目): 前面が面より外にある
  let eyesOk = true, eyesFound = 0;
  ms.forEach((o) => {
    if (o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.1) && approx(o.position.y, 1.4) && approx(Math.abs(o.position.x), 0.25) && approx(o.scale.x, 1.45)) {
      eyesFound++;
      if (!(o.position.z + 0.1 * 0.55 > faceZ(1.4) + 0.02)) eyesOk = false;
    }
  });
  check('おにぎりロードの目が2つある', eyesFound === 2);
  check('おにぎりロードの目が正面の面の外にある', eyesOk);
  // 虹彩(球 r=0.032): 目の前面に出ている
  const irises = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.032) && approx(o.position.y, 1.4) && approx(o.position.z, 0.63));
  check('おにぎりロードの虹彩が2つある', irises.length === 2);
  // ハイライト(球 r=0.014): 虹彩の外に出ている
  const hls = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.014, 0.005) && approx(o.position.y, 1.412) && approx(o.position.z, 0.655));
  check('おにぎりロードのハイライトが2つある', hls.length === 2);
  // 口・牙・ひげ・留め金
  const mouth = near(ms, 0, 1.12, 0.565);
  check('口が正面の面の外にある', mouth.length === 1 && mouth[0].position.z + 0.03 > faceZ(1.12));
  const fangs = ms.filter((o) => o.geometry.type === 'ConeGeometry' && approx(o.position.y, 1.05) && approx(o.position.z, 0.59));
  check('牙が4つあり、正面の面の外にある', fangs.length === 4);
  const beard = ms.filter((o) => o.geometry.type === 'ConeGeometry' && o.position.y > 0.65 && o.position.y < 0.85 && approx(o.position.z, 0.5));
  check('ひげが5本あり、正面の面の外にある', beard.length === 5);
  const buckle = near(ms, 0, 0.55, 0.62);
  check('帯の留め金が海苔の帯の正面の外にある', buckle.length === 1 && buckle[0].position.z + 0.05 > 0.59);
  // 金のハチマキ: 三角の帯(R=1.15、3面、z回転π/6)
  const band = ms.filter((o) => o.geometry.type === 'TorusGeometry' && approx(o.position.y, 1.72));
  check('金のハチマキがある', band.length === 1);
  if (band.length === 1) {
    check('ハチマキのRが体の半径(1.109)より大きい', geoParam(band[0], 'radius') > 1.109);
    check('ハチマキが三角(3面)', geoParam(band[0], 'tubularSegments') === 3);
    check('ハチマキの頂点が体の頂点にそろう(z回転π/6)', approx(band[0].rotation.z, Math.PI / 6, 0.01));
  }
  // 米粒10個: 正面の面の左右の端に2列
  const grains = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.045, 0.005));
  check('米粒が10個ある', grains.length === 10);
  let grainsOk = grains.length === 10;
  grains.forEach((o) => {
    if (!(o.position.z > faceZ(o.position.y) && approx(Math.abs(o.position.x), 0.55))) grainsOk = false;
  });
  check('米粒が全部、正面の面の外にある', grainsOk);
  // 眉・胸
  const brows = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(o.position.y, 1.58) && approx(o.position.z, 0.57));
  check('眉が2つあり、正面の面の外にある', brows.length === 2);
  check('眉は内側が下がる角度(吊り眉)', brows.every((o) => (o.position.x > 0 ? o.rotation.z > 0.3 : o.rotation.z < -0.3)));
  const pecs = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.position.y, 0.98) && approx(geoParam(o, 'radius'), 0.22));
  check('胸の丸みが2つあり、顔より下にある', pecs.length === 2 && pecs.every((o) => approx(o.position.z, 0.46)));
}

// =========================================================
// 2) おにぎりロード(スカルプト)
// =========================================================
console.log('--- 2) おにぎりロードのスカルプト ---');
{
  const g = ctx.buildOnigiriLord();
  const ms = meshes(g);
  // 海苔の球(スケール 0.31,0.2,0.055)が正面に出ている
  const noriBall = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.scale.x, 0.31) && approx(o.position.y, 0.42));
  check('スカルプトの海苔がある', noriBall.length === 1);
  if (noriBall.length === 1) check('海苔が正面の面の外にある', approx(noriBall[0].position.z, 0.53) && noriBall[0].position.z + 0.055 * 1 > 0.51);
  // 米粒18個(小さい球)が正面に出ている
  const sGrains = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.scale.x, 0.012) && approx(o.position.z, 0.53));
  check('スカルプトの米粒が18個あり、正面の面の外にある', sGrains.length === 18);
  // 梅(スケール 0.1,0.08,0.09)は帯の宝玉として正面に
  const ume = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.scale.x, 0.1) && approx(o.position.y, 0.6));
  check('梅がある', ume.length === 1);
  if (ume.length === 1) check('梅が正面の面の外にある(帯の宝玉)', approx(ume[0].position.x, 0.52) && ume[0].position.z + 0.09 > 0.51);
  // 三角の帯(R=1.25、3面、z回転π/6)
  const ring = ms.filter((o) => o.geometry.type === 'TorusGeometry' && approx(geoParam(o, 'radius'), 1.25, 0.01) && approx(o.position.y, 0.48));
  check('スカルプトの帯がある', ring.length === 1);
  if (ring.length === 1) {
    check('帯のRが海苔の帯の半径(1.177)より大きい', geoParam(ring[0], 'radius') > 1.177);
    check('帯が三角(3面)', geoParam(ring[0], 'tubularSegments') === 3);
    check('帯の頂点が海苔の帯の頂点にそろう(z回転π/6)', approx(ring[0].rotation.z, Math.PI / 6, 0.01));
  }
  // 黒い留め具(スケール 0.035)が帯の正面に出ている
  const darkEye = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.scale.x, 0.035) && approx(o.position.y, 0.6));
  check('スカルプトの黒い留め具がある', darkEye.length === 1);
  if (darkEye.length === 1) check('黒い留め具が正面の面の外にある', approx(darkEye[0].position.x, -0.52) && darkEye[0].position.z + 0.018 > 0.52);
  // 進化形: 三角の帯と宝珠、トゲは無い
  const evo = ctx.buildOnigiriLordEvolved();
  const ems = meshes(evo);
  const eRing = ems.filter((o) => o.geometry.type === 'TorusGeometry' && approx(o.position.y, 0.6));
  check('進化形の帯がある', eRing.length === 1);
  if (eRing.length === 1) {
    check('進化形の帯のRが海苔の帯の半径(1.167)より大きい', geoParam(eRing[0], 'radius') > 1.167);
    check('進化形の帯が三角(3面)', geoParam(eRing[0], 'tubularSegments') === 3);
  }
  const eOrb = ems.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.scale.x, 0.09) && approx(o.position.y, 0.62));
  check('進化形の宝珠がある', eOrb.length === 1);
  if (eOrb.length === 1) check('進化形の宝珠が正面の面の外にある', approx(eOrb[0].position.x, 0.58) && eOrb[0].position.z + 0.09 > 0.54);
  const eSpikes = ems.filter((o) => o.geometry.type === 'ConeGeometry' && approx(o.position.y, 1.08, 0.03) && Math.abs(o.position.z) < 0.05);
  check('進化形のトゲは無い(顔に重なるため外した)', eSpikes.length === 0);
}

// =========================================================
// 3) ギョーザ忍者
// =========================================================
console.log('--- 3) ギョーザ忍者 ---');
{
  const g = ctx.buildGyozaNinja();
  const ms = meshes(g);
  // 目(丸い目): 管の前面(z=0.53)の前に出す
  const eyes = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.042, 0.005) && approx(o.position.y, 0.44) && approx(Math.abs(o.position.x), 0.12));
  check('ギョーザの目が2つある', eyes.length === 2);
  check('ギョーザの目が管の前面の外にある', eyes.length === 2 && eyes.every((o) => o.position.z > 0.53));
  // ハチマキ: 管の前面に出て、幅0.36
  const band = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(o.position.y, 0.5));
  check('ギョーザのハチマキがある', band.length === 1);
  if (band.length === 1) {
    check('ハチマキが管の前面の外にある', band[0].position.z - 0.04 > 0.45);
    check('ハチマキの幅が0.36', approx(geoParam(band[0], 'width'), 0.36));
  }
  // ヒダ6個: 球(r=0.07)、リングの頂上(y=0.58)に沿う
  const pleats = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.07, 0.005) && approx(o.position.y, 0.58));
  check('ギョーザのヒダが6個ある', pleats.length === 6);
  let pleatsOk = pleats.length === 6;
  pleats.forEach((o) => {
    const r = Math.sqrt(o.position.x * o.position.x + o.position.z * o.position.z);
    if (!approx(r, 0.34, 0.02)) pleatsOk = false;
  });
  check('ヒダがリングの頂上に沿っている(半径0.34)', pleatsOk);
  // スカルプトのハチマキ・目は無い(42・50)
  const sBand = near(ms, 0, 0.75, 0.03, 0.05);
  check('スカルプトのハチマキは無い', sBand.length === 0);
  const sEyes = ms.filter((o) => isWhite(o) && approx(o.position.y, 0.57) && approx(Math.abs(o.position.x), 0.1));
  check('スカルプトの目は無い(二重目)', sEyes.length === 0);
}

// =========================================================
// 4) 龍鬚糖の化身 / 39) ピーナッツの詰め物とスカルプト
// =========================================================
console.log('--- 4) 龍鬚糖の化身 ---');
{
  const g = ctx.buildDragonBeardCandySpirit();
  const ms = meshes(g);
  // 目: 頭の前面(z=1.127)の前に出す
  const eyes = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.position.y, 0.34) && o.position.z > 1.0);
  check('龍鬚糖の目が2つある', eyes.length === 2);
  check('龍鬚糖の目が頭の前面の外にある', eyes.length === 2 && eyes.every((o) => o.position.z + 0.05 > 1.127));
  // 詰め物: 胴体の管の中心に置く
  const filling = near(ms, -0.11, 0.62, 0.08);
  check('ピーナッツの詰め物が胴体の管の中にある', filling.length === 1);
  // スカルプトのリング: 胴体の管に巻く(R=0.2、管の中心付近)
  const ring = ms.filter((o) => o.geometry.type === 'TorusGeometry' && approx(geoParam(o, 'radius'), 0.2));
  check('スカルプトのリングがある', ring.length === 1);
  if (ring.length === 1) check('リングが胴体の管の位置にある', approx(ring[0].position.x, 0.12) && approx(ring[0].position.y, 0.84) && approx(ring[0].position.z, -0.5));
  // スカルプトのオーブ5個: 頭の前面(y=0.42)に載る
  const orbs = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 1) && approx(o.position.y, 0.42) && o.position.z > 0.9);
  check('スカルプトのオーブが5個ある', orbs.length === 5);
  let orbsOk = orbs.length === 5;
  orbs.forEach((o) => {
    const surf = 0.85 + 0.312 * Math.sqrt(Math.max(0, 0.654 - (o.position.x / 0.24) * (o.position.x / 0.24)));
    if (!approx(o.position.z, surf + 0.005, 0.01)) orbsOk = false;
  });
  check('スカルプトのオーブが頭の前面に載っている', orbsOk);
}

// =========================================================
// 5) カニロード / 15) カニロードのスカルプト
// =========================================================
console.log('--- 5) カニロード ---');
{
  const g = ctx.buildCrabLord();
  const ms = meshes(g);
  // 目: 甲羅の前面(z=0.79)の前に出す
  const eyes = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.09) && approx(o.position.y, 1.05));
  check('カニロードの目が2つある', eyes.length === 2);
  check('カニロードの目が甲羅の前面の外にある', eyes.length === 2 && eyes.every((o) => o.position.z + 0.09 > 0.79));
  // ハイライト: 目の球の外に出ている
  const hls = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.028) && approx(o.position.y, 1.09));
  check('カニロードのハイライトが2つある', hls.length === 2);
  let hlOk = hls.length === 2;
  hls.forEach((o) => {
    const ex = o.position.x < 0 ? -0.22 : 0.22;
    const d = Math.sqrt(Math.pow(o.position.x - ex, 2) + Math.pow(o.position.y - 1.05, 2) + Math.pow(o.position.z - 0.8, 2));
    if (!(d + 0.028 > 0.09)) hlOk = false;
  });
  check('ハイライトが目の球の外に出ている', hlOk);
  // 腹板4枚: 甲羅の下の前面に出す
  const plateZ = [0.51, 0.61, 0.68, 0.735];
  // bar() は BoxGeometry(1,1,1)+scale なので、大きさは scale で見る
  const plates = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(o.position.x, 0) && o.position.y >= 0.33 && o.position.y <= 0.63 && approx(o.scale.y, 0.055, 0.005) && approx(o.scale.z, 0.035, 0.005));
  check('腹板が4枚ある', plates.length === 4);
  let platesOk = plates.length === 4;
  plates.forEach((o, i) => { if (!approx(o.position.z, plateZ[i], 0.01)) platesOk = false; });
  check('腹板が甲羅の下の前面に出ている', platesOk);
  // フェイスガードと宝石
  const guard = near(ms, 0, 0.98, 0.81, 0.01); // 宝石(z=0.84)を拾わないよう許容を絞る
  check('フェイスガードが甲羅の前面の外にある', guard.length === 1);
  const gem = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.scale.x, 0.075) && approx(o.position.y, 0.98));
  check('宝石がある', gem.length === 1);
  if (gem.length === 1) check('宝石がフェイスガードの前に出ている', approx(gem[0].position.z, 0.84));
}

// =========================================================
// 6) ミミック / おバカミミック
// =========================================================
console.log('--- 6) ミミック ---');
{
  const g = ctx.buildStage12Mimic();
  const ms = meshes(g);
  const eyes = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.position.y, 1.02) && approx(o.position.z, 0.48));
  check('ミミックの目が2つあり、フタの前面に出ている', eyes.length === 2);
  // スカルプト: フタのバーがフタの上面に、金具・歯・宝珠がフタの前面に
  const lidBar = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(o.scale.x, 0.94, 0.01) && approx(o.scale.y, 0.08, 0.005) && approx(o.position.y, 1.25));
  check('フタのバーがフタの上面にある', lidBar.length === 1);
  const guards = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(Math.abs(o.position.x), 0.43) && approx(o.position.y, 0.55));
  check('真鍮の金具が2つあり、フタの前面に出ている', guards.length === 2 && guards.every((o) => approx(o.position.z, 0.47)));
  const teeth = ms.filter((o) => o.geometry.type === 'ConeGeometry' && approx(o.position.y, 0.73));
  check('歯が7本あり、フタの前面に出ている', teeth.length === 7 && teeth.every((o) => approx(o.position.z, 0.48)));
  const orb = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.scale.x, 0.1) && approx(o.position.y, 0.55));
  check('宝珠がある', orb.length === 1);
  if (orb.length === 1) check('宝珠がフタの前面に出ている', approx(orb[0].position.z, 0.47));

  const s = ctx.buildSillyMimic();
  const sms = meshes(s);
  check('おバカミミックの左目がフタの前面に出ている', near(sms, -0.28, 1.04, 0.48).length === 1);
  check('おバカミミックの右目がフタの前面に出ている', near(sms, 0.28, 0.98, 0.48).length === 1);
  check('おバカミミックの汗マークがフタの前面に出ている', near(sms, 0.62, 1.12, 0.48).length === 1);
}

// =========================================================
// 7) カニ衛兵隊長 / 16) カニ衛兵のスカルプト
// =========================================================
console.log('--- 7) カニ衛兵隊長 ---');
{
  ['buildCrabGuardOne', 'buildCrabGuardTwo', 'buildCrabGuardThree'].forEach((name, gi) => {
    const g = ctx[name]();
    const ms = meshes(g);
    const eyes = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.position.y, 0.72) && approx(o.position.z, 0.45));
    check(`衛兵${gi + 1}の目が2つあり、甲羅の前面の外にある`, eyes.length === 2);
    const ring = ms.filter((o) => o.geometry.type === 'TorusGeometry' && o.position.y > 0.6 && o.position.y < 0.75);
    check(`衛兵${gi + 1}のリングのRが甲羅の半径(0.498)より大きい`, ring.length === 1 && geoParam(ring[0], 'radius') > 0.498);
  });
  // 衛兵1: バーと横の箱
  const g1 = ctx.buildCrabGuardOne();
  const m1 = meshes(g1);
  const bars1 = m1.filter((o) => o.geometry.type === 'BoxGeometry' && approx(o.position.y, 0.88) && approx(o.scale.x, 0.055, 0.005) && approx(o.scale.y, 0.22, 0.005));
  check('衛兵1の縦バーが3本ある', bars1.length === 3);
  let bars1Ok = bars1.length === 3;
  bars1.forEach((o) => {
    const want = approx(o.position.x, 0) ? 0.465 : 0.41;
    if (!approx(o.position.z, want, 0.01)) bars1Ok = false;
  });
  check('衛兵1の縦バーが甲羅の表面に載っている', bars1Ok);
  check('衛兵1の横の箱が甲羅の側面に出ている', near(m1, 0.55, 0.62, -0.02).length === 1);
  // 衛兵2: オーブと背面のバー
  const g2 = ctx.buildCrabGuardTwo();
  const m2 = meshes(g2);
  const orbs2 = m2.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 1) && approx(o.position.y, 0.93));
  check('衛兵2のオーブが3つある', orbs2.length === 3);
  let orbs2Ok = orbs2.length === 3;
  orbs2.forEach((o) => {
    const want = approx(o.position.x, 0) ? 0.44 : 0.37;
    if (!approx(o.position.z, want, 0.01)) orbs2Ok = false;
  });
  check('衛兵2のオーブが甲羅の表面に載っている', orbs2Ok);
  check('衛兵2の背面のバーが甲羅の後ろに出ている', near(m2, 0, 0.34, -0.38).length === 1);
}

// =========================================================
// 8) キノコボス
// =========================================================
console.log('--- 8) キノコボス ---');
{
  const g = ctx.buildMushroomBoss();
  const ms = meshes(g);
  // 目: 体の表面(z=0.788)の前に出す
  const eyeOuter = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.position.y, 0.84) && approx(o.position.z, 0.73));
  check('キノコボスの目の外側が2つあり、体の表面の外にある', eyeOuter.length === 2);
  const glow = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.position.y, 0.84) && approx(o.position.z, 0.77));
  check('キノコボスの目の光が2つある', glow.length === 2);
  const brows = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(o.position.y, 0.94) && approx(o.position.z, 0.77));
  check('キノコボスの眉が2つある', brows.length === 2);
  // 小さいキノコ2個: 体の表面に載る
  check('小さいキノコ1が体の表面に載っている', near(ms, -0.62, 0.75, 0.57).length === 1);
  check('小さいキノコ2が体の表面に載っている', near(ms, 0.6, 0.72, 0.58).length === 1);
  // カサの斑点4個: y=1.7、半径0.47
  const spots = ms.filter((o) => o.geometry.type === 'CircleGeometry' && approx(o.position.y, 1.7));
  check('カサの斑点が4個あり、y=1.7にある', spots.length === 4);
  let spotsOk = spots.length === 4;
  spots.forEach((o) => {
    const r = Math.sqrt(o.position.x * o.position.x + o.position.z * o.position.z);
    if (!approx(r, 0.47, 0.01)) spotsOk = false;
  });
  check('カサの斑点がカサの表面に載っている(半径0.47)', spotsOk);
}

// =========================================================
// 9) あんパン地蔵
// =========================================================
console.log('--- 9) あんパン地蔵 ---');
{
  const g = ctx.buildAnpanJizo();
  const ms = meshes(g);
  // 2026/12/17 夜間点検: 目は薄箱で法衣の帯(y=0.35)に隠れて見えなかったため、
  // 大きくして帯より上(y=0.47)へ移した
  const eyes = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(o.position.y, 0.47) && approx(o.position.z, 0.355));
  check('あんパン地蔵の目が2つあり、法衣の帯より上にある', eyes.length === 2);
  check('あんパン地蔵の目が薄箱でない(幅0.1・高さ0.032)',
    eyes.length === 2 && eyes.every((o) => approx(geoParam(o, 'width'), 0.1) && approx(geoParam(o, 'height'), 0.032)));
  // 法衣: 水平の前半分の帯(R=0.42)
  const robe = ms.filter((o) => o.geometry.type === 'TorusGeometry' && approx(o.position.y, 0.35));
  check('法衣の帯がある', robe.length === 1);
  if (robe.length === 1) {
    check('法衣の帯のRが体の半径(0.4)より大きい', geoParam(robe[0], 'radius') > 0.4);
    check('法衣の帯が水平(前半分)', approx(robe[0].rotation.x, Math.PI / 2, 0.01));
  }
  // 数珠7個: 体の表面に載る
  const beads = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 1) && approx(o.scale.x, 0.025) && o.position.y > 0.2 && o.position.y < 0.45);
  check('数珠が7個ある', beads.length === 7);
  let beadsOk = beads.length === 7;
  beads.forEach((o) => {
    const surf = Math.sqrt(Math.max(0, 0.4 * 0.4 * (1 - Math.pow((o.position.y - 0.34) / 0.34, 2)) - o.position.x * o.position.x));
    if (!approx(o.position.z, surf + 0.01, 0.01)) beadsOk = false;
  });
  check('数珠が体の表面に載っている', beadsOk);
  // 紐: 体の表面に載る(管のzが0.3〜0.33)
  const tubes = ms.filter((o) => o.geometry.type === 'TubeGeometry');
  let cordOk = false;
  tubes.forEach((o) => {
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox;
    if (bb.max.z > 0.3 && bb.max.z < 0.4 && bb.min.z > 0.2) cordOk = true;
  });
  check('紐が体の表面に載っている', cordOk);
}

// =========================================================
// 10) 小籠包ボム / 37) スカルプト
// =========================================================
console.log('--- 10) 小籠包ボム ---');
{
  const g = ctx.buildXiaolongbaoBomb();
  const ms = meshes(g);
  const seam = ms.filter((o) => o.geometry.type === 'TorusGeometry' && approx(o.position.y, 0.5));
  check('縫い目のトーラスがある', seam.length === 1);
  if (seam.length === 1) check('縫い目のRが体の半径(0.455)より大きい', geoParam(seam[0], 'radius') > 0.455);
  // ヒダ10個: 先端が体の表面の外にある(半径0.11)
  const pleats = ms.filter((o) => o.geometry.type === 'ConeGeometry' && approx(o.position.y, 0.78));
  check('ヒダが10個ある', pleats.length === 10);
  let pleatsOk = pleats.length === 10;
  pleats.forEach((o) => {
    const r = Math.sqrt(o.position.x * o.position.x + o.position.z * o.position.z);
    if (!approx(r, 0.11, 0.01)) pleatsOk = false;
  });
  check('ヒダの先端が体の表面の外にある', pleatsOk);
  // スカルプトのリング(R=0.47)とオーブ4個
  const ring = ms.filter((o) => o.geometry.type === 'TorusGeometry' && approx(o.position.y, 0.38));
  check('スカルプトのリングがある', ring.length === 1);
  if (ring.length === 1) check('スカルプトのリングのRが体の半径(0.455)より大きい', geoParam(ring[0], 'radius') > 0.455);
  const orbs = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 1) && approx(o.scale.x, 0.015) && approx(o.position.y, 0.56));
  check('スカルプトのオーブが4個ある', orbs.length === 4);
  let orbsOk = orbs.length === 4;
  orbs.forEach((o) => {
    const surf = Math.sqrt(Math.max(0, 0.44 * 0.44 - o.position.x * o.position.x));
    if (!approx(o.position.z, surf + 0.005, 0.01)) orbsOk = false;
  });
  check('スカルプトのオーブが球面に載っている', orbsOk);
}

// =========================================================
// 11) たい焼き忍者 / 12) タルト姫 / 13) 水の精霊・海の精霊
// =========================================================
console.log('--- 11) たい焼き忍者 ---');
{
  const g = ctx.buildTaiyakiNinja();
  const ms = meshes(g);
  // 目: 楕円体の表面に載る(x=0.19→z=0.488、x=0.45→z=0.404)
  const eyes = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.048) && approx(o.position.y, 0.55));
  check('たい焼き忍者の目が2つある', eyes.length === 2);
  let eyesOk = eyes.length === 2;
  eyes.forEach((o) => {
    const surf = 0.495 * Math.sqrt(Math.max(0, 1 - Math.pow(o.position.x / 0.7425, 2)));
    if (!approx(o.position.z, surf + 0.01, 0.01)) eyesOk = false;
  });
  check('たい焼き忍者の目が楕円体の表面に載っている', eyesOk);
  // 口・ハチマキ
  check('たい焼き忍者の口が体の表面の外にある', near(ms, 0.34, 0.43, 0.43).length === 1);
  const band = near(ms, 0.32, 0.66, 0.405);
  check('たい焼き忍者のハチマキが体の表面の外にある', band.length === 1);
  if (band.length === 1) check('ハチマキが楕円体の傾きに沿っている', approx(band[0].rotation.y, 0.35, 0.01));
  const evo = ctx.buildTaiyakiNinjaEvolved();
  const ems = meshes(evo);
  check('進化形の金のプレートが体の表面の外にある', near(ems, 0.32, 0.66, 0.46).length === 1);
}
console.log('--- 12) タルト姫 ---');
{
  const g = ctx.buildTartPrincess();
  const ms = meshes(g);
  // 目: クリームの表面の前に出す
  const eyes = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.075) && approx(o.position.y, 0.33));
  check('タルト姫の目が2つある', eyes.length === 2);
  check('タルト姫の目がクリームの表面の外にある', eyes.length === 2 && eyes.every((o) => o.position.z + 0.075 > 0.44));
  // ハイライト: 目の球の外に出ている
  const hl1 = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.026, 0.005));
  check('タルト姫のハイライト1が目の球の外に出ている', hl1.length === 2 && hl1.every((o) => approx(o.position.z, 0.49)));
  const hl2 = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.013, 0.005));
  check('タルト姫のハイライト2が目の球の外に出ている', hl2.length === 2 && hl2.every((o) => approx(o.position.z, 0.5)));
  // 口・ほっぺ・輝き
  check('タルト姫の口がクリームの表面の外にある', near(ms, 0, 0.24, 0.5).length === 1);
  const cheeks = ms.filter((o) => o.geometry.type === 'CircleGeometry' && approx(o.position.y, 0.28));
  check('タルト姫のほっぺが2つあり、クリームの表面の外にある', cheeks.length === 2 && cheeks.every((o) => approx(o.position.z, 0.37)));
  check('タルト姫の輝きがクリームの表面の外にある', near(ms, -0.18, 0.42, 0.34).length === 1);
}
console.log('--- 13) 水の精霊・海の精霊 ---');
{
  const w = ctx.buildWaterEcho();
  const wm = meshes(w);
  const wEyes = wm.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.position.y, 0.72) && o.position.z > 0.05 && o.position.z < 0.25);
  check('水の精霊の目が2つあり、円錐の表面の外にある', wEyes.length === 2 && wEyes.every((o) => approx(o.position.z, 0.13)));
  const s = ctx.buildSeaSpirit();
  const sm = meshes(s);
  const sEyes = sm.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.position.y, 1.15) && o.position.z > 0.1 && o.position.z < 0.25);
  check('海の精霊の目が2つあり、円錐の表面の外にある', sEyes.length === 2 && sEyes.every((o) => approx(o.position.z, 0.17)));
}

// =========================================================
// 14) ブルーチーズの精
// =========================================================
console.log('--- 14) ブルーチーズの精 ---');
{
  const g = ctx.buildBlueCheeseSprite();
  const ms = meshes(g);
  const wedge = ms.filter((o) => o.geometry.type === 'CylinderGeometry' && approx(geoParam(o, 'radiusTop'), 0.5, 0.005) && approx(geoParam(o, 'height'), 0.5, 0.01));
  check('ブルーチーズのくさびがある', wedge.length === 1);
  if (wedge.length === 1) check('くさびが60°回っている(平らな面が正面)', approx(wedge[0].rotation.y, Math.PI / 3, 0.01));
  const eyes = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.05, 0.005) && approx(o.position.y, 0.56, 0.01));
  check('ブルーチーズの目が2つあり、正面にそろっている', eyes.length === 2 && eyes.every((o) => approx(o.position.z, 0.25)));
  const cheeks = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.055, 0.005) && approx(o.position.y, 0.46, 0.01));
  check('ブルーチーズのほっぺが2つあり、正面にそろっている', cheeks.length === 2 && cheeks.every((o) => approx(o.position.z, 0.25)));
  check('ブルーチーズの笑顔が正面にある', near(ms, 0, 0.46, 0.25).length === 1);
  // 静脈はスケール(1.5,0.7,0.6)の球で、z=0.25に5個
  const veins2 = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.scale.x, 1.5, 0.01) && approx(o.position.z, 0.25));
  check('ブルーチーズの静脈が5個あり、正面にそろっている', veins2.length === 5);
  const holes = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.scale.z, 0.5, 0.01) && approx(o.scale.y, 1, 0.01) && approx(o.position.z, 0.24));
  check('ブルーチーズの穴が2個あり、正面にそろっている', holes.length === 2);
}

// =========================================================
// 17) トレーナー / 29) 桜餅
// =========================================================
console.log('--- 17) トレーナー ---');
{
  const g = ctx.buildTrainerModel();
  const ms = meshes(g);
  check('リュックが胴体の背面の後ろにある', near(ms, 0, 0.64, -0.46).length === 1);
  check('リュックのポケットがリュックの背面にある', near(ms, 0, 0.56, -0.58).length === 1);
  const straps = ms.filter((o) => o.geometry.type === 'CylinderGeometry' && approx(geoParam(o, 'radiusTop'), 0.025, 0.005) && approx(o.position.y, 0.72) && approx(Math.abs(o.position.x), 0.11));
  check('肩ひもが2本あり、胴体の前面にある', straps.length === 2 && straps.every((o) => approx(o.position.z, 0.39) && approx(o.rotation.x, -0.15, 0.01)));
  const sp = ctx.buildSweetPotatoNPC();
  const spm = meshes(sp);
  // 桜餅の現行デザイン (2026/12/14): 頭と胴はひと続き、芽とリボンは外して
  // 頭の飾りは塩漬けの花だけ、淡く落ち着いた桜色、道明寺の粒感、表情7種
  const spColor = (o, hex) => o.material && o.material.color && o.material.color.getHex && o.material.color.getHex() === hex;
  check('桜餅にバター(箱)がない', !spm.some((o) => o.geometry.type === 'BoxGeometry'));
  check('桜餅に湯気がない', !spm.some((o) => o.material && o.material.transparent && o.material.opacity === 0.55));
  check('桜餅の体は淡く落ち着いた桜色で道明寺の粒感バンプとマットな質感', spm.some((o) => spColor(o, 0xe58fa8) && o.material.roughness >= 0.95
    && o.material.emissive && o.material.emissive.getHex() === 0xcf7d97 && o.material.emissiveIntensity <= 0.01
    && o.material.bumpScale > 0));
  check('桜餅にリムライトとスペキュラと体グラデーションがある',
    spm.some((o) => o.userData && o.userData.isSakuramochiRim)
    && spm.filter((o) => o.userData && o.userData.isSakuramochiSpecular).length === 1
    && spm.filter((o) => o.userData && o.userData.isSakuramochiSpecular).every((o) => o.position.x < 0 && o.position.y > 1.1)
    && !!(sp.userData.head.geometry.attributes.color));
  check('桜餅の体は頭と胴がひと続きの回転体で、顔の独立回転用headGroupを公開しない',
    sp.userData.head.geometry.type === 'LatheGeometry' && !sp.userData.headGroup
    && sp.userData.sakuramochiParts.headGroup.position.y >= 0.7);
  check('桜餅の目は離れて低めに大きく、まつ毛がある', spm.filter((o) => spColor(o, 0x2a1a2a) && approx(Math.abs(o.position.x), 0.19, 0.01) && approx(o.position.y, 0.2, 0.01) && o.geometry.parameters && o.geometry.parameters.radius >= 0.09).length >= 2
    && spm.filter((o) => spColor(o, 0x2a1a2a) && o.geometry.type === 'ConeGeometry').length >= 2
    && spm.filter((o) => o.userData && o.userData.isSakuramochiBlinkLash).length === 2);
  check('桜餅の口はω形(2つの弧)', sp.userData.mouth && sp.userData.mouth.children.length === 2);
  check('桜餅のほっぺは目の下外側で頭に埋まる楕円', spm.filter((o) => spColor(o, 0xf08ca8) && o.geometry.type === 'SphereGeometry' && approx(Math.abs(o.position.x), 0.27, 0.01) && o.position.y < 0.15 && o.position.z < 0.3).length === 2);
  check('桜餅の輪郭線は落ち着いた紫でそろう', spm.filter((o) => o.userData && o.userData.characterOutline).length >= 12
    && spm.filter((o) => o.userData && o.userData.characterOutline).every((o) => spColor(o, 0x5f2f4b)));
  check('桜餅の輪郭線の太さは設定値にそろう(内側・外周・腕・花)', (() => {
    const widths = [...new Set(spm.filter((o) => o.userData && o.userData.outlineWidth).map((o) => o.userData.outlineWidth))].sort((a, b) => a - b);
    return widths.length === 4 && approx(widths[0], 0.012, 0.0001) && approx(widths[1], 0.017, 0.0001)
      && approx(widths[2], 0.018, 0.0001) && approx(widths[3], 0.021, 0.0001)
      && typeof sp.userData.updateOutlineForDistance === 'function';
  })());
  check('桜餅の腕はA案(涙型1部品・体と同じ色)で体の側面の中ほどに付く', (() => {
    const arms = spm.filter((o) => o.userData && o.userData.isSakuramochiArm);
    return arms.length === 2 && arms.every((o) => spColor(o, 0xe58fa8) && o.geometry.type === 'LatheGeometry')
      && sp.userData.armL.position.x < 0 && sp.userData.armR.position.x > 0
      && sp.userData.armL.position.y > 0.7 && sp.userData.armR.position.y > 0.7
      && !spm.some((o) => spColor(o, 0xf56a9b));
  })());
  check('桜餅の右腕は巾着より上にあり干渉しない', sp.userData.armR.position.y > sp.userData.pochette.position.y + 0.35
    && sp.userData.armR.position.z < sp.userData.pochette.position.z);
  check('桜餅の巾着は茶色の布で口を紐で結び桜の刺しゅうがあり、肩ひもはない',
    spm.some((o) => spColor(o, 0x8a5a3b) && o.geometry.type === 'LatheGeometry' && o.scale.z <= 0.65)
    && spm.some((o) => spColor(o, 0xd9b380) && o.geometry.type === 'TorusGeometry')
    && spm.filter((o) => spColor(o, 0xffc2d4) && o.geometry.type === 'SphereGeometry').length === 5
    && !spm.some((o) => spColor(o, 0xfff1cf) || spColor(o, 0xffc93c))
    && !spm.some((o) => spColor(o, 0xf75c7c) && o.geometry.type === 'TubeGeometry'));
  check('桜餅の頭の飾りは塩漬けの桜の花だけで芽とリボンがない', (() => {
    const petals = spm.filter((o) => o.userData && o.userData.isSakuramochiSaltedPetal);
    return petals.length === 5
      && sp.userData.flowerGroup && sp.userData.flowerPetals.length === 5
      && sp.userData.flowerCore
      && !sp.userData.sproutGroup && !sp.userData.ribbonGroup && !sp.userData.budGroup
      && !spm.some((o) => spColor(o, 0x7ede6a))
      && !spm.some((o) => o.userData && (o.userData.isSakuramochiRibbonLoop
        || o.userData.isSakuramochiRibbonTail || o.userData.isSakuramochiRibbonKnot));
  })());
  check('桜餅の花は少し中央寄りで顔にかからない', (() => {
    const f = sp.userData.flowerGroup.position;
    return f.x > -0.26 && f.x < -0.15 && f.y >= 0.53 && f.z <= 0.18;
  })());
  check('桜餅の下側は大きな桜の葉1枚で斜めに包まれている', spm.filter((o) => spColor(o, 0x47734f) && o.geometry.type === 'BufferGeometry').length === 1);
  check('桜餅の葉に中央と斜めの葉脈がある', spm.filter((o) => spColor(o, 0x2f5638) && o.geometry.type === 'TubeGeometry').length >= 36);
  // 2026/12/14 本線の顔めり込み修正で目を体表面へ0.01引き出したため上限を0.39へ。
  // 横から飛び出して見えない範囲であることは維持する
  check('桜餅の目は横から見ても顔から飛び出さない', spm.filter((o) => spColor(o, 0x2a1a2a) && o.geometry.parameters && o.geometry.parameters.radius >= 0.09)
    .every((o) => o.position.z + o.geometry.parameters.radius * o.scale.z <= 0.39));
  check('桜餅の塩漬けの花は沈んだ桃色で雄しべと萼があり開く余地を持つ', (() => {
    const petals = spm.filter((o) => o.userData && o.userData.isSakuramochiSaltedPetal);
    return petals.length === 5
      && petals.every((o) => spColor(o, 0xc65f87) || spColor(o, 0xa94e70))
      && spm.filter((o) => o.userData && o.userData.isSakuramochiFlowerStamen).length === 7
      && spm.some((o) => o.userData && o.userData.isSakuramochiFlowerCalyx)
      && sp.userData.flowerPetals.every((pivot) => typeof pivot.userData.baseRotationX === 'number');
  })());
  check('桜餅に円すい腕がない', !spm.some((o) => o.userData && o.userData.isSakuramochiArm && o.geometry.type === 'ConeGeometry'));
  check('桜餅のリムライトは白寄りの淡ピンクで幅が狭い', (() => {
    const rim = spm.find((o) => o.userData && o.userData.isSakuramochiRim);
    return rim && rim.material.uniforms.rimColor.value.getHex() === 0xffe6f0
      && rim.material.uniforms.rimIntensity.value <= 0.2
      && rim.material.uniforms.rimPower.value >= 4.2;
  })());
  check('桜餅の虹彩はピンク〜紫グラデーションで左右対称', (() => {
    const irises = spm.filter((o) => o.userData && o.userData.isSakuramochiIris);
    if (irises.length !== 2) return false;
    const [a, b] = irises;
    return a.material.vertexColors && approx(a.position.x, -b.position.x, 0.001)
      && approx(a.position.y, b.position.y, 0.001) && approx(a.scale.y, b.scale.y, 0.001)
      && a.geometry.attributes.color && a.geometry.attributes.color.count > 100;
  })());
  check('桜餅のハイライトは2点×2で同じ向き', spm.filter((o) => spColor(o, 0xffffff) && o.geometry.type === 'SphereGeometry' && o.position.z > 0.38).length === 4);
  check('桜餅の大ハイライトは小さく左上で目の内側に収まり左右対称', (() => {
    const large = spm.filter((o) => o.userData && o.userData.isSakuramochiHighlight === 'large');
    const small = spm.filter((o) => o.userData && o.userData.isSakuramochiHighlight === 'small');
    if (large.length !== 2 || small.length !== 2) return false;
    // 目の幅0.196の1/4〜1/3、中心からのずれ+半径が目の楕円の内側
    const inside = (o, ex) => {
      const dx = (Math.abs(o.position.x - ex) + o.geometry.parameters.radius) / 0.098;
      const dy = (Math.abs(o.position.y - 0.2) + o.geometry.parameters.radius) / (0.098 * 1.2);
      return dx * dx + dy * dy < 1.35;
    };
    return large.every((o) => o.geometry.parameters.radius * 2 >= 0.196 / 4.2
        && o.geometry.parameters.radius * 2 <= 0.196 / 3
        && o.position.y > 0.2)
      && approx(large[0].position.x + 0.19, large[1].position.x - 0.19, 0.0001)
      && large[0].position.x + 0.19 < 0 && large[1].position.x - 0.19 < 0
      && approx(large[0].position.y, large[1].position.y, 0.0001)
      && large[0].geometry === large[1].geometry
      && small.every((o) => o.position.y < 0.2 && o.geometry.parameters.radius < large[0].geometry.parameters.radius)
      && inside(large[0], -0.19) && inside(large[1], 0.19);
  })());
  check('桜餅の表情は7種をsetExpressionで切り替えられ、まばたきと競合しない', (() => {
    if (typeof sp.userData.setExpression !== 'function') return false;
    const mouths = {};
    sp.traverse((o) => { if (o.userData && o.userData.isSakuramochiMouth) mouths[o.userData.isSakuramochiMouth] = o; });
    if (Object.keys(mouths).length !== 7) return false;
    const ok = ['normal', 'joy', 'angry', 'sad', 'surprised', 'shy', 'troubled'].every((name) => {
      sp.userData.setExpression(name);
      return sp.userData.expression === name && mouths[name].visible
        && Object.keys(mouths).every((k) => k === name || !mouths[k].visible);
    });
    sp.userData.setExpression('joy');
    sp.userData.setBlink(true);
    const blinkOk = sp.userData.blinkEyes.visible && !sp.userData.openEyes.visible;
    sp.userData.setBlink(false);
    const joyOk = !sp.userData.openEyes.visible && !sp.userData.blinkEyes.visible;
    sp.userData.setExpression('normal');
    return ok && blinkOk && joyOk && sp.userData.openEyes.visible
      && ctx.buildSweetPotatoNPC({ expression: 'sad' }).userData.expression === 'sad';
  })());
  check('桜餅の照れは虹彩が斜め下へそろい、頬が赤く大きく、眉は浅いハの字', (() => {
    const iris = spm.filter((o) => o.userData && o.userData.isSakuramochiIris);
    sp.userData.setExpression('normal');
    const base = iris.map((o) => [o.position.x, o.position.y]);
    sp.userData.setExpression('shy');
    const shifted = iris.every((o, i) => o.position.x < base[i][0] - 0.005
      && o.position.y < base[i][1] - 0.01);
    const brows = spm.filter((o) => o.userData && o.userData.isSakuramochiBrow === 'shy');
    const browOk = brows.length === 2 && brows.every((o) => o.userData.browSlopeSign === -1
      && o.userData.browAngleDeg >= 8 && o.userData.browAngleDeg <= 12);
    const cheeks = spm.filter((o) => o.material && o.material.transparent
      && Math.abs(o.position.y - 0.06) < 0.01 && Math.abs(Math.abs(o.position.x) - 0.27) < 0.01);
    const cheekOk = cheeks.length === 2 && cheeks.every((o) => o.scale.x > 1.4
      && o.material.opacity >= 0.95);
    sp.userData.setExpression('normal');
    const restored = cheeks.every((o) => Math.abs(o.scale.x - 1.25) < 0.01);
    return shifted && browOk && cheekOk && restored;
  })());
  check('桜餅の困り笑いは弓形の目と中間のハの字眉、汗のしずく、弱い潤み', (() => {
    sp.userData.setExpression('troubled');
    const eyesOk = sp.userData.troubledEyes.visible && !sp.userData.openEyes.visible
      && !sp.userData.blinkEyes.visible;
    sp.userData.setBlink(true);
    const blinkOk = sp.userData.blinkEyes.visible && !sp.userData.troubledEyes.visible;
    sp.userData.setBlink(false);
    const brows = spm.filter((o) => o.userData && o.userData.isSakuramochiBrow === 'troubled');
    const sadBrows = spm.filter((o) => o.userData && o.userData.isSakuramochiBrow === 'sad');
    const shyBrows = spm.filter((o) => o.userData && o.userData.isSakuramochiBrow === 'shy');
    const browOk = brows.length === 2 && brows.every((o) => o.userData.browSlopeSign === -1
      && o.userData.browAngleDeg > shyBrows[0].userData.browAngleDeg
      && o.userData.browAngleDeg < sadBrows[0].userData.browAngleDeg);
    const tears = spm.filter((o) => o.userData && o.userData.isSakuramochiTearReflection);
    const tearOk = tears.length === 2 && tears.every((o) => o.visible
      && o.material.opacity < 0.95);
    const sweatOk = !!(sp.userData.sweatDrop && sp.userData.sweatDrop.visible);
    sp.userData.setExpression('joy');
    const sweatHidden = !sp.userData.sweatDrop.visible;
    sp.userData.setExpression('normal');
    return eyesOk && blinkOk && browOk && tearOk && sweatOk && sweatHidden;
  })());
  check('桜餅の表情はsetExpressionForで保持され、手動切り替えで保持が解ける', (() => {
    if (typeof sp.userData.setExpressionFor !== 'function') return false;
    sp.userData.setExpressionFor('shy', 60000);
    const held = sp.userData.expression === 'shy'
      && sp.userData.sakuramochiExpressionHoldUntil > 0;
    sp.userData.setExpression('normal');
    return held && sp.userData.sakuramochiExpressionHoldUntil === 0;
  })());
  check('桜餅の足は黄色い', [sp.userData.legL, sp.userData.legR].every((l) => spColor(l, 0xffd97a)));
  check('桜餅の足元の影がある', spm.some((o) => o.material && o.material.transparent && o.material.opacity >= 0.35));
  check('桜餅の接地影はぼかし楕円で足元幅の約1.2倍、右後ろへずれる', !!(sp.userData.shadow && sp.userData.shadow.userData.isGroundShadow
    && approx(sp.userData.shadow.scale.x * 2, 1.44 * 1.12, 0.03) && sp.userData.shadow.scale.y < sp.userData.shadow.scale.x
    && sp.userData.shadow.position.x > 0.1 && sp.userData.shadow.position.z < 0));
  check('桜餅の光源を反転すると影・光沢・リムライトが一緒に反転する', (() => {
    const flipped = ctx.buildSweetPotatoNPC({ lightDirection: [0.55, 0.8, 0.35] });
    const fm = meshes(flipped);
    const spec = fm.find((o) => o.userData && o.userData.isSakuramochiSpecular);
    const rim = fm.find((o) => o.userData && o.userData.isSakuramochiRim);
    const baseSpec = spm.find((o) => o.userData && o.userData.isSakuramochiSpecular);
    const baseRim = spm.find((o) => o.userData && o.userData.isSakuramochiRim);
    return sp.userData.shadow.position.x > 0 && flipped.userData.shadow.position.x < 0
      && baseSpec.position.x < 0 && spec.position.x > 0
      && baseRim.material.uniforms.lightDirection.value.x < 0
      && rim.material.uniforms.lightDirection.value.x > 0;
  })());
  {
    const beforeScale = sp.userData.shadow.scale.x;
    const beforeOpacity = sp.userData.shadow.material.opacity;
    sp.userData.setGroundShadowLift(0.3);
    check('桜餅の接地影は浮くと小さく薄くなり地面に残る', sp.userData.shadow.scale.x < beforeScale
      && sp.userData.shadow.material.opacity < beforeOpacity && sp.userData.shadow.position.y < 0);
    sp.userData.setGroundShadowLift(0);
  }
  check('桜餅の接触影は薄い桜色で細くスカート境目の体側にある', (() => {
    const contact = spm.find((o) => o.userData && o.userData.isSakuramochiContactShadow);
    if (!contact) return false;
    const pos = contact.geometry.attributes.position;
    // 同じ角度の列(361点おき)での帯の高さを見る。縁の高さ自体は角度で変わる
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < pos.count; i += pos.count / 9) { minY = Math.min(minY, pos.getY(i)); maxY = Math.max(maxY, pos.getY(i)); }
    return contact.material.uniforms.bandColor.value.getHex() === 0xcf8fa9
      && contact.material.uniforms.bandOpacity.value <= 0.16
      && (maxY - minY) < 0.12;
  })());
  check('桜餅の顔は戦闘距離で目とハイライトが大きくなり、近距離で戻る', (() => {
    const iris = spm.find((o) => o.userData && o.userData.isSakuramochiIris);
    const hl = spm.find((o) => spColor(o, 0xffffff) && o.geometry.type === 'SphereGeometry' && o.position.z > 0.38);
    const irisBase = iris.scale.x, hlBase = hl.scale.x;
    sp.userData.updatePresentationForDistance(6.2);
    const farOk = iris.scale.x > irisBase * 1.1 && hl.scale.x > hlBase * 1.3
      && iris.material.color.r > 1 && iris.material.color.g < 1;
    sp.userData.updatePresentationForDistance(3.9);
    return farOk && approx(iris.scale.x, irisBase, 0.001) && approx(hl.scale.x, hlBase, 0.001);
  })());
  check('桜餅の腕は先が丸く垂れ下がり、左右非対称で根元に境界の影がある', (() => {
    const arms = spm.filter((o) => o.userData && o.userData.isSakuramochiArm);
    const rootShadows = spm.filter((o) => o.userData && o.userData.isSakuramochiArmRootShadow);
    // 先端付近の半径が最大半径に近く、とがっていないこと
    const tipFull = arms.every((o) => {
      const pos = o.geometry.attributes.position;
      let maxR = 0, tipR = 0;
      for (let i = 0; i < pos.count; i++) {
        const r = Math.hypot(pos.getX(i), pos.getZ(i));
        if (r > maxR) maxR = r;
        if (pos.getY(i) < -0.1 && r > tipR) tipR = r;
      }
      return tipR > maxR * 0.8;
    });
    return arms.length === 2 && tipFull && rootShadows.length === 2
      && Math.abs(sp.userData.armL.rotation.z) < 0.45
      && Math.abs(sp.userData.armR.rotation.z) < 0.45
      && Math.abs(Math.abs(sp.userData.armL.rotation.z) - Math.abs(sp.userData.armR.rotation.z)) > 0.03;
  })());
  check('桜餅のスカート上端に光の回り込み帯と正面中央の縦陰がある', (() => {
    const light = spm.find((o) => o.userData && o.userData.isSakuramochiSkirtLight);
    if (!light) return false;
    const pos = sp.userData.head.geometry.attributes.position;
    const col = sp.userData.head.geometry.attributes.color;
    let centerSum = 0, centerN = 0, sideSum = 0, sideN = 0;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y < 0.45 || y > 0.65) continue;
      if (Math.abs(pos.getX(i)) < 0.05 && pos.getZ(i) > 0.4) { centerSum += col.getX(i); centerN++; }
      if (pos.getX(i) > 0.45 && Math.abs(pos.getZ(i)) < 0.1) { sideSum += col.getX(i); sideN++; }
    }
    return centerN > 0 && sideN > 0 && (centerSum / centerN) < (sideSum / sideN);
  })());
  check('桜餅の輪郭距離補正は腕・スカート・花まで含み近距離で戻る', (() => {
    const entries = sp.userData.qualityOutlines || [];
    const skirt = entries.find((o) => o.kind === 'skirt');
    const flowerEntry = entries.find((o) => approx(o.width, 0.021, 0.0001));
    const armEntry = entries.find((o) => approx(o.width, 0.018, 0.0001));
    if (!skirt || !flowerEntry || !armEntry) return false;
    sp.userData.updatePresentationForDistance(3.9);
    const near = [skirt.mesh.scale.x, flowerEntry.mesh.scale.x, armEntry.mesh.scale.x];
    sp.userData.updatePresentationForDistance(6.2);
    const farOk = skirt.mesh.scale.x > near[0]
      && flowerEntry.mesh.scale.x > near[1] && armEntry.mesh.scale.x > near[2]
      && (flowerEntry.mesh.scale.x - 1) > (armEntry.mesh.scale.x - 1);
    sp.userData.updatePresentationForDistance(3.9);
    return farOk && approx(skirt.mesh.scale.x, near[0], 0.0001)
      && approx(flowerEntry.mesh.scale.x, near[1], 0.0001);
  })());
  check('桜餅の悲と怒は眉の傾きが逆で悲がより急、目と頬でも差が付く', (() => {
    const brows = spm.filter((o) => o.userData && o.userData.isSakuramochiBrow);
    const sadBrows = brows.filter((o) => o.userData.isSakuramochiBrow === 'sad');
    const angryBrows = brows.filter((o) => o.userData.isSakuramochiBrow === 'angry');
    if (sadBrows.length !== 2 || angryBrows.length !== 2) return false;
    const angleOk = angryBrows.every((o) =>
      o.userData.browAngleDeg >= 18 && o.userData.browAngleDeg <= 25)
      && sadBrows.every((o) => o.userData.browAngleDeg >= 28);
    const signOk = sadBrows.every((o) => o.userData.browSlopeSign === -1)
      && angryBrows.every((o) => o.userData.browSlopeSign === 1);
    const iris = spm.find((o) => o.userData && o.userData.isSakuramochiIris);
    const tears = spm.filter((o) => o.userData && o.userData.isSakuramochiTearReflection);
    const cheeks = spm.filter((o) => o.userData && o.userData.isSakuramochiCheek);
    const lashes = spm.filter((o) => o.userData && o.userData.isSakuramochiLash);
    sp.userData.setExpression('normal');
    sp.userData.updatePresentationForDistance(3.9);
    const normalIrisY = iris.scale.y, normalLash = lashes[0].scale.x;
    const normalBlush = cheeks[0].material.opacity;
    sp.userData.setExpression('angry');
    const angryOk = iris.scale.y < normalIrisY * 0.95 && iris.scale.y > normalIrisY * 0.88
      && lashes.every((o) => o.scale.x > normalLash * 1.3)
      && tears.every((o) => !o.visible);
    sp.userData.setExpression('sad');
    const sadOk = tears.length === 2 && tears.every((o) => o.visible)
      && cheeks[0].material.opacity < normalBlush
      && iris.scale.y < normalIrisY && iris.scale.y > normalIrisY * 0.93;
    sp.userData.setExpression('surprised');
    const surprisedOk = iris.scale.y > normalIrisY * 1.04;
    sp.userData.setExpression('normal');
    return angleOk && signOk && angryOk && sadOk && surprisedOk
      && cheeks[0].material.opacity === normalBlush;
  })());
  check('桜餅の塩漬けの花の萼は丸く頭へ自然につながる', (() => {
    const calyx = spm.filter((o) => o.userData && o.userData.isSakuramochiFlowerCalyx);
    return calyx.length === 1 && calyx[0].geometry.type === 'SphereGeometry'
      && spColor(calyx[0], 0x7a7a52)
      && !calyx[0].children.some((c) => c.userData && c.userData.characterOutline);
  })());
  check('桜餅の輪郭は遠くで最小値を下回らず近距離は変わらない', (() => {
    const entries = sp.userData.qualityOutlines || [];
    const bodyEntry = entries.find((o) => approx(o.width, 0.017, 0.0001) && !o.kind);
    if (!bodyEntry) return false;
    sp.userData.updatePresentationForDistance(3.9);
    const nearScale = bodyEntry.mesh.scale.x;
    sp.userData.updatePresentationForDistance(4.6);
    const midFactor = (bodyEntry.mesh.scale.x - 1) / (nearScale - 1);
    sp.userData.updatePresentationForDistance(5.27);
    const battleFactor = (bodyEntry.mesh.scale.x - 1) / (nearScale - 1);
    sp.userData.updatePresentationForDistance(3.9);
    return midFactor >= 1.14 && battleFactor >= 1.3
      && approx(bodyEntry.mesh.scale.x, nearScale, 0.0001);
  })());
  check('桜餅の葉脈はグループ化されスカートと一緒に広げられる', (() => {
    const veins = spm.filter((o) => o.userData && o.userData.isSakuramochiLeafVein);
    return !!(sp.userData.leafVeinGroup
      && sp.userData.sakuramochiParts
      && sp.userData.sakuramochiParts.skirtVeins === sp.userData.leafVeinGroup
      && veins.length >= 30
      && veins.every((o) => o.parent === sp.userData.leafVeinGroup));
  })());
  check('桜餅のuserData参照がそろっている', !!(sp.userData.sakuramochiParts.headGroup && !sp.userData.headGroup && sp.userData.legL && sp.userData.legR && typeof sp.userData.setBlink === 'function'));
  check('桜餅の巾着は1.3倍で腰の横に付いている', !!(sp.userData.pochette
    && approx(sp.userData.pochette.scale.x, 1.3, 0.001)
    && sp.userData.pochette.position.x > 0.4 && sp.userData.pochette.position.y > 0.25));
  check('桜餅の塩漬けの花は付け根を軸に揺らせる', !!(sp.userData.flowerGroup
    && sp.userData.flowerGroup.children.length >= 5
    && sp.userData.sakuramochiParts.flowerGroup === sp.userData.flowerGroup));
}

// =========================================================
// 18) ハンバーグ小僧のグリル線 / 41) スカルプトの笑顔と焼き目
// =========================================================
console.log('--- 18) ハンバーグ小僧 ---');
{
  const g = ctx.buildHambaguKid();
  const ms = meshes(g);
  // グリル線: 短いダッシュ6本(2方向×3列)、ドームの上面に沿う
  const dashes = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(geoParam(o, 'width'), 0.2) && approx(o.position.z, 0.2));
  check('グリル線のダッシュが6本ある', dashes.length === 6);
  let dashesOk = dashes.length === 6;
  dashes.forEach((o) => {
    const dy = 0.32 + 0.24 * Math.sqrt(Math.max(0, 1 - Math.pow(o.position.x / 0.4, 2) - Math.pow(0.2 / 0.4, 2)));
    if (!approx(o.position.y, dy + 0.005, 0.01)) dashesOk = false;
  });
  check('グリル線のダッシュがドームの上面に沿っている', dashesOk);
  // スカルプトの笑顔の管: パティの前面(z=0.4/0.44)に出ている
  const smile = ms.filter((o) => o.geometry.type === 'TubeGeometry');
  let smileOk = false;
  smile.forEach((o) => {
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox;
    if (bb.max.z > 0.44 && bb.max.z < 0.48 && bb.min.z > 0.38) smileOk = true;
  });
  check('スカルプトの笑顔がパティの前面に出ている', smileOk);
  // スカルプトの焼き目のバー: 4本、z=0.33、短い(高さ0.12、目の下)
  const charBars = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(geoParam(o, 'height'), 0.12) && approx(o.position.z, 0.33) && approx(o.position.y, 0.37));
  check('スカルプトの焼き目のバーが4本あり、パティの前面に出ている', charBars.length === 4);
  // スカルプトの目は無い(54)
  const sEyes = ms.filter((o) => isWhite(o) && approx(o.position.y, 0.55) && approx(Math.abs(o.position.x), 0.13));
  check('スカルプトの目は無い(二重目)', sEyes.length === 0);
}

// =========================================================
// 19) 大あくびフランスパン将軍 / 20) くいしんぼうバゲット
// =========================================================
console.log('--- 19) 大あくびフランスパン将軍 ---');
{
  const g = ctx.buildYawningBaguetteGeneral();
  const ms = meshes(g);
  // クープ7本: 短く(0.16)、上面に載る
  const cuts = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(geoParam(o, 'depth'), 0.16) && approx(o.position.y, 0.95));
  check('クープが7本あり、短くなっている', cuts.length === 7);
  check('クープが体の上面に載っている', cuts.length === 7 && cuts.every((o) => approx(o.position.z, 0.03)));
  // 金の板2枚: 体の前面に載る
  const plates = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(geoParam(o, 'width'), 0.12) && approx(geoParam(o, 'height'), 0.2));
  check('金の板が2枚ある', plates.length === 2);
  check('金の板が体の前面に載っている', plates.length === 2 && plates.every((o) => approx(Math.abs(o.position.x), 0.42) && approx(o.position.y, 0.75) && approx(o.position.z, 0.28)));
  // スカルプトの目は無い(56)
  check('スカルプトの目は無い(二重目)', near(ms, -0.18, 0.82, 0.27).length === 0 && near(ms, 0.18, 0.82, 0.27).length === 0);
}
console.log('--- 20) くいしんぼうバゲット ---');
{
  const g = ctx.buildGluttonBaguette();
  const ms = meshes(g);
  const cuts = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(geoParam(o, 'depth'), 0.12) && approx(o.position.y, 0.53));
  check('クープが3本あり、短くなっている', cuts.length === 3);
  check('クープが体の上面に載っている', cuts.length === 3 && cuts.every((o) => approx(o.position.z, 0.02)));
  // スカルプトのクラスト: バゲットの前面に載る
  const crust = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(geoParam(o, 'width'), 0.08) && approx(geoParam(o, 'depth'), 0.06));
  check('スカルプトのクラストが5個ある', crust.length === 5);
  check('クラストがバゲットの前面に載っている', crust.length === 5 && crust.every((o) => approx(o.position.y, 0.44) && approx(o.position.z, 0.11)));
}

// =========================================================
// 21) 溶岩ステーキ王
// =========================================================
console.log('--- 21) 溶岩ステーキ王 ---');
{
  const g = ctx.buildLavaSteakKing();
  const ms = meshes(g);
  // シェフハット: 体の上面(0.8)に載る
  const hatBase = ms.filter((o) => o.geometry.type === 'CylinderGeometry' && approx(geoParam(o, 'radiusTop'), 0.22, 0.005) && approx(o.position.y, 0.88));
  check('シェフハットの土台が体の上面に載っている', hatBase.length === 1);
  const puff = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.24, 0.005) && approx(o.position.y, 1.08));
  check('シェフハットの膨らみが土台に載っている', puff.length === 1);
  // 前面の縞: 体の前面(z=0.45)の前に出す
  const stripes = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(geoParam(o, 'width'), 0.025) && approx(o.position.y, 0.54));
  check('前面の縞が5本あり、体の前面の外にある', stripes.length === 5 && stripes.every((o) => approx(o.position.z, 0.46)));
  // ハットの飾り: ハットの前面に載る
  const goldBoxes = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(geoParam(o, 'width'), 0.11) && approx(o.position.y, 1.0));
  check('ハットの飾りが3個ある', goldBoxes.length === 3);
  let goldOk = goldBoxes.length === 3;
  goldBoxes.forEach((o) => {
    const wantZ = approx(o.position.x, 0) ? 0.27 : 0.2;
    if (!approx(o.position.z, wantZ, 0.01)) goldOk = false;
  });
  check('ハットの飾りがハットの前面に載っている', goldOk);
}

// =========================================================
// 22) するめん / 23) 氷頭痛姫 / 24) いちごスライム
// =========================================================
console.log('--- 22) するめん ---');
{
  const g = ctx.buildSurumen();
  const ms = meshes(g);
  const eyes = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.position.y, 0.8) && approx(o.position.z, 0.11));
  check('するめんの目が2つあり、体の前面の外にある', eyes.length === 2);
}
console.log('--- 23) 氷頭痛姫 ---');
{
  const g = ctx.buildIceHeadachePrincess();
  const ms = meshes(g);
  // シロップの層: 1段目の山を覆う大きさ
  const syrup = ms.filter((o) => o.geometry.type === 'ConeGeometry' && approx(o.position.y, 0.431));
  check('シロップの層がある', syrup.length === 1);
  if (syrup.length === 1) {
    check('シロップの層が1段目の山を覆う大きさ', approx(geoParam(syrup[0], 'radius'), 0.7) && approx(geoParam(syrup[0], 'height'), 0.85));
  }
  // 胸の宝石: 胴体に載る
  const gem = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.scale.x, 0.09) && approx(o.position.y, 1.6));
  check('胸の宝石が胴体に載っている', gem.length === 1 && approx(gem[0].position.z, 0.27));
}
console.log('--- 24) いちごスライム ---');
{
  const g = ctx.buildStrawberrySlime();
  const ms = meshes(g);
  // 種つぶはランダム配置のため、口（トーラス）だけを数える
  check('いちごスライムの口が体の表面の外にある', near(ms.filter((o) => o.geometry.type === 'TorusGeometry'), 0, 0.34, 0.5).length === 1);
}

// =========================================================
// 26) カビ船長 / 27) カビハム / 28) カビみかん / 30) マロンライダー
// =========================================================
console.log('--- 26) カビ船長 ---');
{
  const g = ctx.buildMoldyCaptain();
  const ms = meshes(g);
  // 金のボタン3個: コートの表面に載る(z=0.95-by*0.33/0.9)
  const btns = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.06) && approx(o.position.x, 0));
  check('カビ船長の金のボタンが3個ある', btns.length === 3);
  let btnsOk = btns.length === 3;
  btns.forEach((o) => {
    const want = 0.95 - o.position.y * (0.33 / 0.9);
    if (!approx(o.position.z, want, 0.01)) btnsOk = false;
  });
  check('金のボタンがコートの表面に載っている', btnsOk);
}
console.log('--- 27) カビハム ---');
{
  const g = ctx.buildMoldyHamLookout();
  const ms = meshes(g);
  const stripes = ms.filter((o) => o.geometry.type === 'CylinderGeometry' && approx(geoParam(o, 'height'), 0.05));
  check('カビハムの縞が2本ある', stripes.length === 2);
  check('縞の半径が体の半径より大きい', stripes.length === 2 && stripes.every((o) => geoParam(o, 'radiusTop') > 0.44 && geoParam(o, 'radiusBottom') > 0.43));
}
console.log('--- 28) カビみかん ---');
{
  const g = ctx.buildMoldyMandarinGunner();
  const ms = meshes(g);
  const brows = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(o.position.y, 0.78) && approx(Math.abs(o.position.x), 0.18));
  check('カビみかんの眉毛が2つある', brows.length === 2);
  check('眉毛が果実の表面に載っている', brows.length === 2 && brows.every((o) => approx(o.position.z, 0.41) && approx(geoParam(o, 'width'), 0.14)));
}
console.log('--- 30) マロンライダー ---');
{
  const g = ctx.buildChestnutRiderBoss();
  const ms = meshes(g);
  const hls = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.018) && approx(o.position.y, 1.0));
  check('マロンライダーのハイライトが2つある', hls.length === 2);
  check('ハイライトが目の球の外に出ている', hls.length === 2 && hls.every((o) => approx(o.position.z, 0.725)));
}

// =========================================================
// 32) ソフトクリームスライム / 33) 抹茶ロール / 34) 干し柿ゴーレム
// =========================================================
console.log('--- 32) ソフトクリームスライム ---');
{
  const g = ctx.buildSoftServeSlime();
  const ms = meshes(g);
  const eyes = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.position.y, 0.72) && approx(o.position.z, 0.3));
  check('ソフトクリームスライムの目が2つあり、スクープの表面の外にある', eyes.length === 2);
}
console.log('--- 33) 抹茶ロール ---');
{
  const g = ctx.buildMatchaRoll();
  const ms = meshes(g);
  check('抹茶ロールの口がロールの端面の前に出ている', near(ms, 0, 0.5, 0.21).length === 1);
}
console.log('--- 34) 干し柿ゴーレム ---');
{
  const g = ctx.buildDriedPersimmonGolem();
  const ms = meshes(g);
  const eyes = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.position.y, 0.62) && approx(o.position.z, 0.35));
  check('干し柿ゴーレムの目が2つあり、20面体の面に載っている', eyes.length === 2);
}

// =========================================================
// 35) 杏仁豆腐 / 36) 氷いちご / 38) 高野豆腐
// =========================================================
console.log('--- 35) 杏仁豆腐 ---');
{
  const g = ctx.buildAlmondTofuSprite();
  const ms = meshes(g);
  // 飾り6個: 豆腐の箱(0.82x0.68x0.7)の面に載る
  const orbs = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 1) && approx(o.scale.x, 0.035) && approx(o.position.y, 0.4));
  check('杏仁豆腐の飾りが6個ある', orbs.length === 6);
  let orbsOk = orbs.length === 6;
  orbs.forEach((o) => {
    const k = Math.max(Math.abs(o.position.x) / 0.41, Math.abs(o.position.z) / 0.35);
    if (!(k > 1.0 && k < 1.06)) orbsOk = false;
  });
  check('飾りが豆腐の箱の面に載っている', orbsOk);
  // 丸いリングは無い(四角い箱に巻けない)
  const ring = ms.filter((o) => o.geometry.type === 'TorusGeometry' && approx(o.position.y, 0.4));
  check('四角い箱に巻けないリングは無い', ring.length === 0);
  // 笑顔の管: 前面(z=0.35)の前に出ている
  const smile = ms.filter((o) => o.geometry.type === 'TubeGeometry');
  let smileOk = false;
  smile.forEach((o) => {
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox;
    if (bb.min.z > 0.34 && bb.max.z < 0.39) smileOk = true;
  });
  check('笑顔の管が豆腐の前面の外にある', smileOk);
}
console.log('--- 36) 氷いちご ---');
{
  const g = ctx.buildIceStrawberrySpirit();
  const ms = meshes(g);
  const orbs = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 1) && approx(o.scale.x, 0.018));
  check('氷いちごの粒が13個ある', orbs.length === 13);
  let orbsOk = orbs.length === 13;
  orbs.forEach((o) => {
    const cross = 0.44 * Math.sqrt(Math.max(0, 1 - Math.pow((o.position.y - 0.48) / 0.506, 2)));
    const surf = Math.sqrt(Math.max(0, cross * cross - o.position.x * o.position.x));
    if (!approx(o.position.z, surf + 0.005, 0.01)) orbsOk = false;
  });
  check('氷いちごの粒が20面体の表面に載っている', orbsOk);
}
console.log('--- 38) 高野豆腐 ---');
{
  const g = ctx.buildKoyaTofuGeneral();
  const ms = meshes(g);
  check('高野豆腐のひょうたんの下が包帯の下に出ている', near(ms, 0.44, 0.33, 0.28).length === 1);
  check('高野豆腐のひょうたんの上が包帯の下に出ている', near(ms, 0.44, 0.48, 0.28).length === 1);
}

// =========================================================
// 40) ニワトリ番長 / 43) ソーセージ / 44) しゃぶしゃぶ / 45) クロワッサン
// =========================================================
console.log('--- 40) ニワトリ番長 ---');
{
  const g = ctx.buildKaraageBoss();
  const ms = meshes(g);
  const collar = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(geoParam(o, 'width'), 0.32, 0.005) && approx(geoParam(o, 'height'), 0.08, 0.005) && approx(o.position.y, 0.72));
  check('ニワトリ番長の襟が本体に載っている', collar.length === 1);
  const topBumps = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.position.y, 0.78) && approx(o.scale.x, 0.07, 0.005));
  check('スカルプトの衣の盛り上がりが3個あり、本体の上面に載っている', topBumps.length === 3);
  const sEyes = ms.filter((o) => isWhite(o) && approx(o.position.y, 0.54) && approx(Math.abs(o.position.x), 0.14));
  check('スカルプトの目は無い(二重目)', sEyes.length === 0);
}
console.log('--- 43) ソーセージ ---');
{
  const g = ctx.buildSausageCoil();
  const ms = meshes(g);
  const sEyes = ms.filter((o) => isWhite(o) && approx(o.position.y, 0.63) && approx(Math.abs(o.position.x), 0.1));
  check('スカルプトの目は無い(二重目)', sEyes.length === 0);
  // ベースの目は残っている(渦の先端、y=0.72)
  const baseEyes = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.05, 0.005) && approx(o.position.y, 0.72) && approx(o.position.z, 0.14));
  check('ベースの目が残っている', baseEyes.length === 2);
}
console.log('--- 44) しゃぶしゃぶ ---');
{
  const g = ctx.buildShabuShabuYurari();
  const ms = meshes(g);
  // 横の管はシートの面に沿う(z=0.02付近)。浮いていた旧座標(z=0.08〜0.12)は無い
  const tubes = ms.filter((o) => o.geometry.type === 'TubeGeometry');
  let tubesOk = tubes.length > 0;
  tubes.forEach((o) => {
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox;
    if (bb.max.z > 0.06) tubesOk = false;
  });
  check('しゃぶしゃぶの管が浮いていない', tubesOk);
}
console.log('--- 45) クロワッサン ---');
{
  const g = ctx.buildCroissantSwirl();
  const ms = meshes(g);
  const eyes = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.position.y, 0.42) && approx(o.position.z, 0.4));
  check('クロワッサンの目が2つあり、層の管の前面の外にある', eyes.length === 2);
  check('クロワッサンのほっぺが層の管の前面の外にある', near(ms, 0.02, 0.36, 0.43).length === 1);
}

// =========================================================
// 46) メロンパン / 47) 海の精霊の貝殻 / 48) 菌王 / 49) ウニ大王
// =========================================================
console.log('--- 46) メロンパン ---');
{
  const g = ctx.buildMelonPanBoy();
  const ms = meshes(g);
  // メッシュの輪: 体の半径(0.36)より大きい
  const rings = ms.filter((o) => o.geometry.type === 'TorusGeometry' && approx(o.position.y, 0.39, 0.01) && approx(o.position.z, 0.03, 0.01) && approx(geoParam(o, 'radius'), 0.365, 0.005));
  check('メロンパンのメッシュの輪が5本ある', rings.length === 5);
  check('メッシュの輪のRが体の半径より大きい', rings.length === 5 && rings.every((o) => geoParam(o, 'radius') > 0.36));
  // 砂糖つぶ5個: 体の表面に載る
  const dots = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 1) && approx(o.scale.x, 0.018) && approx(o.position.y, 0.66));
  check('砂糖つぶが5個ある', dots.length === 5);
  let dotsOk = dots.length === 5;
  dots.forEach((o) => {
    const surf = Math.sqrt(Math.max(0, 0.226 * 0.226 - o.position.x * o.position.x));
    if (!approx(o.position.z, surf + 0.005, 0.01)) dotsOk = false;
  });
  check('砂糖つぶが体の表面に載っている', dotsOk);
  // スカルプトの目は無い(57)
  const sEyes = ms.filter((o) => isWhite(o) && approx(o.position.y, 0.42) && approx(Math.abs(o.position.x), 0.13));
  check('スカルプトの目は無い(二重目)', sEyes.length === 0);
  // ベースの目が残っている
  const baseEyes = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(geoParam(o, 'radius'), 0.05) && approx(o.position.y, 0.42));
  check('ベースの目が残っている', baseEyes.length === 2);
}
console.log('--- 47) 海の精霊の貝殻 ---');
{
  const g = ctx.buildSeaSpirit();
  const ms = meshes(g);
  const shell = ms.filter((o) => o.geometry.type === 'SphereGeometry' && approx(o.scale.x, 0.82) && approx(o.position.y, 0.72));
  check('貝殻がある', shell.length === 1);
  if (shell.length === 1) check('貝殻が円錐の表面の外にはっきり出ている', approx(shell[0].position.z, 0.36) && shell[0].position.z + 0.2 * 0.25 > 0.349 + 0.05);
}
console.log('--- 48) 菌王 ---');
{
  const look = { body: 0xffffff, bump: 0xffffff, eye: 0x2a2a2a, crown: 0xffffff, emissive: 0x000000, emissiveIntensity: 0, scale: 1, drips: false, bubbles: false, flames: true }; // ひびは flames(のこりび)のときだけ付く
  const g = ctx.buildKinKingBase(look);
  const ms = meshes(g);
  // 光るひび3本: 短く(0.16)、体の表面に載る
  const cracks = ms.filter((o) => o.geometry.type === 'BoxGeometry' && approx(geoParam(o, 'width'), 0.16));
  check('光るひびが3本あり、短くなっている', cracks.length === 3);
  const crackZ = [0.47, 0.46, 0.41];
  let cracksOk = cracks.length === 3;
  cracks.forEach((o) => {
    if (!crackZ.some((z) => approx(o.position.z, z, 0.01))) cracksOk = false;
  });
  check('光るひびが体の表面に載っている', cracksOk);
}
console.log('--- 49) ウニ大王 ---');
{
  const g = ctx.buildUniKing();
  const ms = meshes(g);
  const mouth = ms.filter((o) => o.geometry.type === 'TorusGeometry' && approx(o.position.y, 0.58));
  check('ウニ大王の口がある', mouth.length === 1);
  if (mouth.length === 1) check('ウニ大王の口が体の表面の外に出ている', approx(mouth[0].position.z, 0.61) && mouth[0].position.z + 0.02 > 0.6);
}

// =========================================================
// 51)〜53) 二重目(鮭・まぐろ・えび)
// =========================================================
console.log('--- 51)〜53) 二重目(鮭・まぐろ・えび) ---');
{
  const sake = ctx.buildSakeNigiriKid();
  const sakeM = meshes(sake);
  const sakeEyes = sakeM.filter((o) => isWhite(o) && approx(o.position.y, 0.48) && approx(Math.abs(o.position.x), 0.13));
  check('鮭にぎり坊やのスカルプトの目は無い(二重目)', sakeEyes.length === 0);
  const maguro = ctx.buildMaguroIttachi();
  const maguroM = meshes(maguro);
  const maguroEyes = maguroM.filter((o) => isWhite(o) && approx(o.position.y, 0.66) && approx(Math.abs(o.position.x), 0.13));
  check('まぐろ一太刀のスカルプトの目は無い(二重目)', maguroEyes.length === 0);
  const ebi = ctx.buildEbiFrySoldier();
  const ebiM = meshes(ebi);
  const ebiEyes = ebiM.filter((o) => isWhite(o) && approx(o.position.y, 0.68) && (approx(o.position.x, -0.35) || approx(o.position.x, -0.24)));
  check('えびフライ兵士のスカルプトの目は無い(二重目)', ebiEyes.length === 0);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
