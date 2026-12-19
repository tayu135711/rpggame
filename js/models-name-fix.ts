/* =========================================================
   models-name-fix.ts — 名前と見た目の不一致の大きな作り直し
   (2026/12/19 ユーザー依頼「合ってないのはできるだけ修正してほしい」)

   方針:
   ・種族は名前文字列ではなく ENEMY_TYPES の idx で引く
     (改名担当が並行しているため、名前依存コードを増やさない)。
   ・数値・報酬・解放条件・技・固定ドロップ・星5・推奨Lv・
     ボス捕獲ルールは一切変えない。見た目の飾り・色・大きさだけ。
   ・丸い球状キャラに手足は付けない。ボスの目は赤にしない。
   ・素材(GLB)モデルにも手組みモデルにも同じ飾りを後付けする。
     素材がまだ読み込めていない手組み姿にも付くので、
     どちらの姿でも名前の記号が読める。
   ・飾りは userData.nameFixProp を付け、輪郭線の自動追加
     (enhanceCharacterModel)を避けるため skipCharacterPolish も付ける。
   読み込み順: models-food-glb.ts の後(index.html / character-check.html)。
========================================================= */

interface NameFixBox { w: number; h: number; d: number; cx: number; baseY: number; frontZ: number; topY: number }

function nameFixMat(color: number, opts: { rough?: number; metal?: number; emissive?: number; opacity?: number } = {}): any {
  const m = new THREE.MeshStandardMaterial({
    color, flatShading: true, roughness: opts.rough ?? 0.55, metalness: opts.metal ?? 0.05,
  });
  if (opts.emissive != null) { m.emissive = new THREE.Color(opts.emissive); m.emissiveIntensity = 0.55; }
  if (opts.opacity != null) { m.transparent = true; m.opacity = opts.opacity; }
  return m;
}

/** モデルの外接箱(モデル座標)。モデル自体の scale を割り戻して子座標に合わせる */
function nameFixBox(model: any): NameFixBox {
  const box = new THREE.Box3().setFromObject(model);
  const sx = model.scale.x || 1, sy = model.scale.y || 1, sz = model.scale.z || 1;
  const px = model.position.x || 0, py = model.position.y || 0, pz = model.position.z || 0;
  const minX = (box.min.x - px) / sx, maxX = (box.max.x - px) / sx;
  const minY = (box.min.y - py) / sy, maxY = (box.max.y - py) / sy;
  const minZ = (box.min.z - pz) / sz, maxZ = (box.max.z - pz) / sz;
  return {
    w: Math.max(0.2, maxX - minX), h: Math.max(0.2, maxY - minY), d: Math.max(0.2, maxZ - minZ),
    cx: (minX + maxX) / 2, baseY: minY, frontZ: maxZ, topY: maxY,
  };
}

class NameFixPainter {
  model: any; b: NameFixBox;
  constructor(model: any) { this.model = model; this.b = nameFixBox(model); }
  /** 正規化座標: x=-0.5..0.5(幅), y=0..1(高さ), z=前面からの奥行き(0=前面) */
  pos(x: number, y: number, z: number): [number, number, number] {
    return [this.b.cx + x * this.b.w, this.b.baseY + y * this.b.h, this.b.frontZ + z];
  }
  add(mesh: any, x: number, y: number, z: number, prop: string): any {
    mesh.position.set(...this.pos(x, y, z));
    mesh.castShadow = true;
    mesh.userData.skipCharacterPolish = true;
    mesh.userData.nameFixProp = prop;
    this.model.add(mesh);
    return mesh;
  }
  ball(r: number, color: number, x: number, y: number, z: number, prop: string, scale?: [number, number, number]): any {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), nameFixMat(color));
    if (scale) m.scale.set(...scale);
    return this.add(m, x, y, z, prop);
  }
  box(w: number, h: number, d: number, color: number, x: number, y: number, z: number, prop: string, rotZ = 0): any {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), nameFixMat(color));
    m.rotation.z = rotZ;
    return this.add(m, x, y, z, prop);
  }
  cone(r: number, h: number, color: number, x: number, y: number, z: number, prop: string, rotZ = 0, rotX = 0): any {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 10), nameFixMat(color));
    m.rotation.z = rotZ; m.rotation.x = rotX;
    return this.add(m, x, y, z, prop);
  }
  cyl(r1: number, r2: number, h: number, color: number, x: number, y: number, z: number, prop: string, rotZ = 0, rotX = 0): any {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, 12), nameFixMat(color));
    m.rotation.z = rotZ; m.rotation.x = rotX;
    return this.add(m, x, y, z, prop);
  }
  torus(r: number, tube: number, color: number, x: number, y: number, z: number, prop: string, arc = Math.PI * 2, rotZ = 0): any {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 28, arc), nameFixMat(color));
    m.rotation.z = rotZ;
    return this.add(m, x, y, z, prop);
  }
  /** 正面の顔(目+口)。既存の顔が埋もれているキャラ用 */
  face(y: number, z: number, eyeColor = 0x2a1c14, mouthColor = 0x7a3b2e, spread = 0.16): void {
    const s = Math.min(this.b.w, this.b.h);
    [-1, 1].forEach((side) => {
      this.ball(s * 0.055, eyeColor, side * spread, y, z, 'faceEye', [0.85, 1.15, 0.45]);
      this.ball(s * 0.018, 0xffffff, side * spread + 0.02, y + 0.03, z + 0.03, 'faceHighlight', [1, 1, 0.4]);
    });
    this.torus(s * 0.07, s * 0.014, mouthColor, 0, y - 0.13, z, 'faceMouth', Math.PI, Math.PI);
  }
  /** 将軍・元帥・大将の記号: 軍帽+肩章+勲章 */
  generalGear(capColor: number, y = 1.0, stars = 1): void {
    const s = Math.min(this.b.w, this.b.h);
    const cap = this.cyl(s * 0.20, s * 0.23, s * 0.13, capColor, 0, y + 0.02, -this.b.d * 0.28, 'generalCap');
    cap.scale.z = 0.85;
    this.box(s * 0.42, s * 0.035, s * 0.16, 0x2a2a33, 0, y - 0.045, -this.b.d * 0.28 + s * 0.14, 'generalCapBrim');
    for (let i = 0; i < stars; i++) {
      this.ball(s * 0.032, 0xffd75e, (i - (stars - 1) / 2) * 0.09, y + 0.03, -this.b.d * 0.28 + s * 0.2, 'generalStar', [1, 1, 0.4]);
    }
    [-1, 1].forEach((side) => {
      const ep = this.box(s * 0.2, s * 0.045, s * 0.14, 0xf2c14e, side * 0.42, y - 0.16, -this.b.d * 0.3, 'epaulette', side * -0.18);
      ep.material = nameFixMat(0xf2c14e, { metal: 0.5, rough: 0.35 });
      for (let i = 0; i < 3; i++) {
        this.cyl(s * 0.012, s * 0.012, s * 0.09, 0xf2c14e, side * (0.42 + (i - 1) * 0.045), y - 0.23, -this.b.d * 0.3, 'epauletteFringe');
      }
    });
    const medal = this.cyl(s * 0.055, s * 0.055, s * 0.025, 0xffd75e, 0.17, y - 0.34, 0.02, 'medal', 0, Math.PI / 2);
    medal.material = nameFixMat(0xffd75e, { metal: 0.6, rough: 0.3 });
    this.box(s * 0.05, s * 0.1, s * 0.02, 0xc23b4e, 0.17, y - 0.25, 0.01, 'medalRibbon');
  }
  /** 王冠(大きめ) */
  crown(y = 1.02, r = 0.24): void {
    const s = Math.min(this.b.w, this.b.h);
    const gold = nameFixMat(0xf2c14e, { metal: 0.55, rough: 0.32 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(s * r, s * r * 1.05, s * 0.13, 18, 1, true), gold);
    this.add(band, 0, y, -this.b.d * 0.3, 'crownBand');
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(s * 0.05, s * 0.17, 8), gold);
      spike.position.set(
        this.b.cx + Math.sin(a) * s * r,
        this.b.baseY + (y + 0.09) * this.b.h,
        this.b.frontZ - this.b.d * 0.3 + Math.cos(a) * s * r,
      );
      spike.castShadow = true;
      spike.userData.skipCharacterPolish = true;
      spike.userData.nameFixProp = 'crownSpike';
      this.model.add(spike);
    }
    this.ball(s * 0.045, 0xe84a5f, 0, y, -this.b.d * 0.3 + s * r, 'crownGem', [1, 1.25, 0.5]);
  }
  /** カニの爪(左右)+脚+目玉。器・舟に見える体へ輪郭を出す */
  crabParts(clawColor: number, legColor: number): void {
    const s = Math.min(this.b.w, this.b.h);
    [-1, 1].forEach((side) => {
      // 腕の付け根から前に出す大きな爪(上下2枚)
      this.cyl(s * 0.05, s * 0.07, s * 0.34, legColor, side * 0.44, 0.42, -this.b.d * 0.18, 'crabArm', side * 1.05);
      const claw = this.ball(s * 0.17, clawColor, side * 0.56, 0.46, -this.b.d * 0.05, 'crabClaw', [1.05, 0.9, 0.75]);
      claw.rotation.z = side * -0.35;
      const pincer = this.cone(s * 0.09, s * 0.24, clawColor, side * 0.62, 0.62, -this.b.d * 0.05, 'crabPincer', side * -0.7);
      pincer.scale.z = 0.6;
      const pincer2 = this.cone(s * 0.07, s * 0.19, clawColor, side * 0.5, 0.63, -this.b.d * 0.05, 'crabPincer', side * 0.45);
      pincer2.scale.z = 0.6;
      // 脚3本(横へ張り出す)
      for (let i = 0; i < 3; i++) {
        this.cyl(s * 0.028, s * 0.02, s * 0.4, legColor, side * 0.52, 0.3 - i * 0.1, -this.b.d * (0.25 + i * 0.16), 'crabLeg', side * (0.85 + i * 0.18));
      }
      // 目玉(柄つき)
      this.cyl(s * 0.02, s * 0.02, s * 0.16, legColor, side * 0.13, 0.86, -this.b.d * 0.12, 'crabEyeStalk', side * -0.2);
      this.ball(s * 0.055, 0xffffff, side * 0.15, 0.95, -this.b.d * 0.1, 'crabEye', [1, 1, 0.7]);
      this.ball(s * 0.03, 0x241a20, side * 0.15, 0.95, -this.b.d * 0.1 + s * 0.035, 'crabPupil', [1, 1, 0.5]);
    });
  }
  /** 水しぶきの飛沫(しずく) */
  droplets(color: number, count = 7, yBase = 0.75): void {
    const s = Math.min(this.b.w, this.b.h);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.4;
      const drop = this.cone(s * 0.05, s * 0.16, color, Math.cos(a) * 0.42, yBase + Math.sin(a) * 0.16, -this.b.d * 0.35, 'droplet', -Math.cos(a) * 0.7);
      drop.material = nameFixMat(color, { opacity: 0.9, rough: 0.25 });
      this.ball(s * 0.045, color, Math.cos(a) * 0.42, yBase + Math.sin(a) * 0.16 - 0.07, -this.b.d * 0.35, 'dropletBall');
    }
  }
}

/** 材質の色を寄せる(素材モデルの明るさ・色味の補正)。個体ごとに複製済みの材質だけ触る */
function nameFixTint(model: any, fn: (c: any, mat: any) => void): void {
  model.traverse((o: any) => {
    if (!o || !o.isMesh || !o.material || (o.userData && o.userData.nameFixProp)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m: any) => { if (m && m.color) fn(m.color, m); });
  });
}

function decorateNameFixModel(idx: number, evolved: boolean, model: any): any {
  if (!model || typeof THREE === 'undefined') return model;
  try {
    const p = new NameFixPainter(model);
    const s = Math.min(p.b.w, p.b.h);
    switch (idx) {
      case 1: // バースデーケーキ王: ろうそく3本+大きな王冠
        p.crown(1.06, 0.27);
        [-0.3, 0, 0.3].forEach((x, i) => {
          p.cyl(s * 0.035, s * 0.035, s * 0.3, [0xff8fb0, 0x7fd0ff, 0xffd75e][i]!, x, 1.08, -p.b.d * 0.18, 'candle');
          const flame = p.cone(s * 0.04, s * 0.13, 0xffa02e, x, 1.28, -p.b.d * 0.18, 'candleFlame');
          flame.material = nameFixMat(0xffa02e, { emissive: 0xff8a1e });
        });
        break;
      case 9: // 羊羹将軍: 切り口の艶面+将軍の記号
        p.box(p.b.w * 0.62, p.b.h * 0.34, 0.03, 0x7a3040, 0, 0.38, 0.015, 'yokanCutFace');
        p.box(p.b.w * 0.62, p.b.h * 0.05, 0.035, 0xa85a68, 0, 0.52, 0.02, 'yokanGloss');
        p.face(0.66, 0.03);
        p.generalGear(0x3a2438, 1.0, evolved ? 2 : 1);
        break;
      case 13: // マスクメロン将軍: 網目の前に顔+将軍の記号
        p.face(0.58, 0.04);
        p.generalGear(0x3f6b2e, 1.02, evolved ? 2 : 1);
        break;
      case 15: // ケガ二マン: 包帯を正面へ大きく
        p.box(p.b.w * 0.72, p.b.h * 0.16, 0.04, 0xf6f0e2, 0, 0.52, 0.03, 'bandage', 0.22);
        p.box(p.b.w * 0.72, p.b.h * 0.16, 0.04, 0xefe4d0, 0, 0.52, 0.045, 'bandage', -0.22);
        p.box(s * 0.16, s * 0.16, 0.05, 0xffffff, 0.18, 0.52, 0.06, 'bandagePad');
        p.box(s * 0.1, s * 0.035, 0.055, 0xe84a5f, 0.18, 0.52, 0.07, 'bandageCross');
        p.box(s * 0.035, s * 0.1, 0.055, 0xe84a5f, 0.18, 0.52, 0.07, 'bandageCross');
        break;
      case 16: // 水しぶきの分身: 飛沫+顔
        p.face(0.55, 0.03, 0x14425e, 0x1a6a8a);
        p.droplets(0x7fd8f2, 8, 0.72);
        p.torus(s * 0.42, s * 0.035, 0xbfeefc, 0, 0.1, -p.b.d * 0.4, 'splashRing').rotation.x = Math.PI / 2;
        break;
      case 17: // 海の精霊: 顔+波の冠+しぶき
        p.face(0.62, 0.03, 0x0e3a52, 0x146a8a);
        [-0.28, 0, 0.28].forEach((x, i) => {
          p.torus(s * (0.13 + (i === 1 ? 0.05 : 0)), s * 0.045, 0xeaf9ff, x, 1.0, -p.b.d * 0.3, 'waveCrest', Math.PI * 1.15, 0.2);
        });
        p.droplets(0x9fe4f7, 7, 0.6);
        p.torus(s * 0.46, s * 0.04, 0x3fb6d8, 0, 0.08, -p.b.d * 0.4, 'waveBase').rotation.x = Math.PI / 2;
        break;
      case 27: // うでぐるぐるソーセージ: 連結した輪を正面へ
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          const seg = p.ball(s * 0.13, i % 2 ? 0xc44a38 : 0xd65a44, Math.cos(a) * 0.3, 0.48 + Math.sin(a) * 0.3, 0.05, 'sausageLink', [1.25, 0.85, 0.7]);
          seg.rotation.z = a + Math.PI / 2;
        }
        p.face(0.48, 0.14);
        break;
      case 29: // 溶岩ステーキ王: 焼き目+溶岩のひび+大きな王冠
        [-0.24, 0, 0.24].forEach((x) => {
          p.box(s * 0.07, p.b.h * 0.5, 0.03, 0x4a2415, x, 0.45, 0.025, 'grillMark', 0.5);
        });
        [[-0.3, 0.28], [0.05, 0.2], [0.32, 0.34]].forEach(([x, y]) => {
          const crack = p.box(s * 0.2, s * 0.035, 0.035, 0xff6a1e, x!, y!, 0.04, 'lavaCrack', 0.4);
          crack.material = nameFixMat(0xff6a1e, { emissive: 0xff4a00 });
        });
        p.crown(1.04, 0.26);
        break;
      case 30: // くるくるクロワッサン: 渦巻きを正面へ+少し大きく
        model.scale.multiplyScalar(1.1);
        p.torus(s * 0.24, s * 0.055, 0x8a4a16, 0, 0.5, 0.16, 'croissantSwirl', Math.PI * 1.7, 0.6);
        p.torus(s * 0.13, s * 0.05, 0xa85f22, 0, 0.5, 0.2, 'croissantSwirl', Math.PI * 1.7, 2.2);
        p.ball(s * 0.06, 0xe0a850, 0, 0.5, 0.24, 'croissantSwirlCore', [1, 1, 0.6]);
        break;
      case 33: // くいしんぼうバゲット: 切り込み+大きな口
        [-0.32, -0.11, 0.11, 0.32].forEach((x) => {
          p.box(s * 0.05, p.b.h * 0.42, 0.03, 0xf6e3bc, x, 0.72, 0.03, 'baguetteSlash', 0.55);
        });
        const mouth = p.ball(s * 0.17, 0x6a2418, 0.18, 0.34, 0.05, 'bigMouth', [1.15, 0.95, 0.45]);
        mouth.material = nameFixMat(0x6a2418, { rough: 0.8 });
        p.ball(s * 0.09, 0xe87a8a, 0.18, 0.28, 0.1, 'tongue', [1.2, 0.55, 0.4]);
        [-0.07, 0.07].forEach((dx) => {
          p.cone(s * 0.035, s * 0.09, 0xffffff, 0.18 + dx, 0.44, 0.1, 'fang', Math.PI);
        });
        break;
      case 35: // 大あくびフランスパン将軍 / 目覚めの進化形
      case 73: { // ねむたげフランスパン元帥
        const awake = idx === 35 && evolved;
        p.face(0.55, 0.04);
        if (!awake) {
          // 眠い目(閉じた弧)+あくびの丸い口+Zzz
          [-1, 1].forEach((side) => {
            p.torus(s * 0.06, s * 0.016, 0x2a1c14, side * 0.16, 0.57, 0.09, 'sleepyEye', Math.PI, 0);
          });
          p.ball(s * 0.09, 0x6a3428, 0, 0.36, 0.06, 'yawnMouth', [0.9, 1.15, 0.45]);
          [[0.34, 0.92, 0.07], [0.44, 1.06, 0.1], [0.56, 1.22, 0.13]].forEach(([x, y, r]) => {
            p.box(s * r!, s * 0.03, 0.02, 0x4a8ac8, x!, y!, 0.18, 'zzz');
            p.box(s * r!, s * 0.03, 0.02, 0x4a8ac8, x!, y! - 0.07, 0.18, 'zzz');
            p.box(s * r! * 1.15, s * 0.028, 0.02, 0x4a8ac8, x!, y! - 0.035, 0.18, 'zzz', -0.7);
          });
        } else {
          const sun = p.ball(s * 0.09, 0xffd75e, 0.42, 1.05, 0, 'awakeSun');
          sun.material = nameFixMat(0xffd75e, { emissive: 0xffb02e });
        }
        p.generalGear(idx === 73 ? 0x24304a : 0x4a3220, 1.02, idx === 73 ? 3 : 1);
        break;
      }
      case 36: case 37: case 38: { // カニ衛兵隊長・壱/弐/参
        const colors = [0x8a5adf, 0x3a7bd8, 0x3fae5a];
        const claw = [0xb08ae8, 0x6ab0f0, 0x6fd88a][idx - 36]!;
        p.crabParts(claw, colors[idx - 36]!);
        p.generalGear(colors[idx - 36]!, 1.06, 1);
        break;
      }
      case 39: // カニロード: 大きな爪+王冠
        p.crabParts(0xe84a6a, 0x8a2440);
        p.crown(1.1, 0.24);
        break;
      case 40: { // おにぎりロード: 三角の輪郭+海苔+王冠
        const tri = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.52, s * 0.52, s * 0.22, 3), nameFixMat(0xfdf8ec, { rough: 0.85 }));
        tri.rotation.x = Math.PI / 2;
        tri.rotation.z = Math.PI;
        p.add(tri, 0, 0.52, 0.02, 'onigiriTriangle');
        p.box(s * 0.34, p.b.h * 0.34, 0.04, 0x22301e, 0, 0.3, 0.16, 'onigiriNori');
        p.face(0.66, 0.18);
        p.crown(1.08, 0.22);
        break;
      }
      case 48: // 高野豆腐将軍: 豆腐の面+顔+将軍の記号
        p.box(p.b.w * 0.66, p.b.h * 0.5, 0.03, 0xe8cf9a, 0, 0.45, 0.02, 'tofuFace');
        [[-0.2, 0.62], [0.16, 0.34], [-0.08, 0.26]].forEach(([x, y]) => {
          p.ball(s * 0.035, 0xc9a86a, x!, y!, 0.05, 'tofuPore', [1, 1, 0.4]);
        });
        p.face(0.55, 0.06);
        p.generalGear(0x6a5230, 1.02, 1);
        break;
      case 51: { // 龍のひげ飴の精: 飴色へ寄せ、細い束のひげと顔、貫禄の大きさ
        nameFixTint(model, (c: any) => {
          // 白い綿の塊に見える色を、飴色(琥珀)へ寄せる
          if (c.r > 0.85 && c.g > 0.8 && c.b > 0.7) c.setHex(0xf0c070);
          else if (c.r > 0.7 && c.g > 0.65 && c.b > 0.55) c.setHex(0xe8a84e);
        });
        model.scale.multiplyScalar(1.28);
        // 龍のひげ状の細い束(左右へ何本も垂れる)
        [-1, 1].forEach((side) => {
          for (let i = 0; i < 5; i++) {
            const strand = p.cyl(s * 0.012, s * 0.02, s * (0.55 + i * 0.07), 0xf6d492,
              side * (0.14 + i * 0.05), 0.42 - i * 0.03, 0.1, 'beardCandyStrand', side * (0.35 + i * 0.13));
            strand.material = nameFixMat(0xf6d492, { rough: 0.3 });
          }
          p.cone(s * 0.05, s * 0.3, 0xd88a2e, side * 0.2, 0.92, -p.b.d * 0.2, 'dragonHorn', side * -0.35);
        });
        p.face(0.66, 0.12, 0x6a3a10, 0x8a4a1e, 0.15);
        break;
      }
      case 68: { // 寄生虫ビブリオ: コンマ型の体+鞭毛
        const comma = p.torus(s * 0.3, s * 0.13, 0x4a3a6a, -0.08, 0.55, 0.06, 'vibrioComma', Math.PI * 1.45, 2.4);
        comma.material = nameFixMat(0x4a3a6a, { rough: 0.4 });
        p.ball(s * 0.16, 0x5a4a7a, 0.2, 0.38, 0.08, 'vibrioHead', [1, 1, 0.7]);
        p.ball(s * 0.07, 0xffffff, 0.2, 0.42, 0.16, 'vibrioEye', [1, 1, 0.5]);
        p.ball(s * 0.038, 0x1c1428, 0.2, 0.42, 0.21, 'vibrioPupil', [1, 1, 0.5]);
        for (let i = 0; i < 3; i++) {
          p.torus(s * (0.16 + i * 0.07), s * 0.018, 0x8a7ab8, 0.42 + i * 0.1, 0.3 - i * 0.06, 0, 'flagellum', Math.PI * 0.9, 0.8 + i * 0.5);
        }
        break;
      }
      case 75: { // 冷凍庫の番人: 扉・取っ手・霜
        p.box(p.b.w * 0.84, p.b.h * 0.88, 0.04, 0x9fc8de, 0, 0.5, 0.02, 'freezerDoorFrame');
        p.box(p.b.w * 0.74, p.b.h * 0.78, 0.04, 0xd8ecf6, 0, 0.5, 0.045, 'freezerDoor');
        p.box(p.b.w * 0.78, p.b.h * 0.04, 0.05, 0x9fc4d8, 0, 0.68, 0.05, 'freezerDoorLine');
        p.cyl(s * 0.025, s * 0.025, p.b.h * 0.34, 0x6a8aa0, 0.32, 0.5, 0.09, 'freezerHandle');
        p.face(0.8, 0.08, 0x1c3a4a, 0x2a6a8a, 0.15);
        [[-0.28, 0.3], [0.05, 0.22], [0.26, 0.36], [-0.12, 0.42]].forEach(([x, y]) => {
          for (let i = 0; i < 3; i++) {
            p.box(s * 0.13, s * 0.02, 0.02, 0xffffff, x!, y!, 0.08, 'frostCrystal', i * Math.PI / 3);
          }
        });
        p.droplets(0xbfe8f7, 5, 0.95);
        break;
      }
      case 84: // チーズケーキの精: 淡いチーズ色+ミントの葉+小さめ(ケーキ王と分ける)
        nameFixTint(model, (c: any) => { c.r = Math.min(1, c.r * 1.08); c.g = Math.min(1, c.g * 1.05); c.b *= 0.82; });
        model.scale.multiplyScalar(0.92);
        [-1, 1].forEach((side) => {
          const leaf = p.ball(s * 0.11, 0x3f9a4a, side * 0.12, 1.08, -p.b.d * 0.2, 'mintLeaf', [1.5, 0.45, 0.8]);
          leaf.rotation.z = side * 0.55;
        });
        [[-0.24, 0.4], [0.2, 0.3], [0.02, 0.58]].forEach(([x, y]) => {
          p.ball(s * 0.045, 0xe8c87a, x!, y!, 0.04, 'cheeseHole', [1, 1, 0.35]);
        });
        break;
      case 85: // バタークロワッサンぼうや: 小さく+バターを大きく(くるくると分ける)
        model.scale.multiplyScalar(0.84);
        const butter = p.box(s * 0.4, s * 0.2, s * 0.34, 0xffe28a, 0, 1.1, -p.b.d * 0.12, 'butterBlock', 0.18);
        butter.material = nameFixMat(0xffe28a, { rough: 0.35 });
        p.box(s * 0.42, s * 0.06, s * 0.36, 0xfff3bc, 0, 0.99, -p.b.d * 0.12, 'butterMelt', 0.18);
        break;
      case 87: { // かがみもちさま: 黄色い背景板を消し、餅を立体に見せる
        nameFixTint(model, (_c: any, mat: any) => {
          if (mat.name === 'mat12') { mat.transparent = true; mat.opacity = 0; mat.depthWrite = false; }
        });
        // 三方の前に大きな餅の台座を足して立体感を出す
        p.cyl(s * 0.42, s * 0.46, s * 0.16, 0xfffaf0, 0, 0.1, -p.b.d * 0.25, 'mochiBase');
        p.ball(s * 0.3, 0xfff6e8, 0, 0.3, -p.b.d * 0.25, 'mochiLower', [1.25, 0.62, 1]);
        p.ball(s * 0.22, 0xfffaf0, 0, 0.5, -p.b.d * 0.25, 'mochiUpper', [1.2, 0.65, 0.95]);
        p.ball(s * 0.11, 0xf28c28, 0, 0.72, -p.b.d * 0.25, 'mochiOrange');
        p.ball(s * 0.05, 0x3f8f3a, 0.05, 0.83, -p.b.d * 0.25, 'mochiLeaf', [1.4, 0.5, 0.8]);
        p.face(0.42, 0.1);
        break;
      }
      case 90: { // ジンジャーブレッド将軍: 明るく+アイシング+ボタン+将軍の記号
        nameFixTint(model, (c: any) => { c.setRGB(1.9, 1.55, 1.2); }); // テクスチャ色の倍率を上げて暗いシルエットを明るく
        p.face(0.8, 0.05, 0xffffff, 0xffffff, 0.13);
        [0.62, 0.5, 0.38].forEach((y, i) => {
          p.ball(s * 0.045, [0xe84a5f, 0x3fae5a, 0x3a7bd8][i]!, 0, y, 0.06, 'icingButton', [1, 1, 0.5]);
        });
        [-1, 1].forEach((side) => {
          for (let i = 0; i < 4; i++) {
            p.ball(s * 0.028, 0xffffff, side * (0.3 + i * 0.055), 0.62 - i * 0.045, 0.04, 'icingDots', [1, 1, 0.5]);
            p.ball(s * 0.028, 0xffffff, side * (0.14 + i * 0.02), 0.24 - i * 0.05, 0.04, 'icingDots', [1, 1, 0.5]);
          }
        });
        p.generalGear(0x7a3a1e, 1.04, evolved ? 2 : 1);
        break;
      }
      case 91: { // いか大将: 大将の帽子・鎧・勲章+貫禄の大きさ
        model.scale.multiplyScalar(1.18);
        p.generalGear(0x2a3a6a, 1.06, 2);
        const armor = p.box(p.b.w * 0.52, p.b.h * 0.3, 0.05, 0x3a4a7a, 0, 0.42, 0.04, 'squidArmor');
        armor.material = nameFixMat(0x3a4a7a, { metal: 0.35, rough: 0.4 });
        p.box(p.b.w * 0.52, p.b.h * 0.05, 0.06, 0xf2c14e, 0, 0.56, 0.05, 'squidArmorTrim');
        p.ball(s * 0.06, 0xffd75e, 0, 0.42, 0.09, 'squidMedal', [1, 1, 0.45]);
        break;
      }
      default:
        break;
    }
    model.userData.nameFixIdx = idx;
  } catch (_e) {
    // 飾り付けに失敗しても元のモデルで続ける(戦闘を止めない)
  }
  return model;
}

/** idx で引いて生成関数を包む。名前文字列には依存しない */
function installNameFixModels(): void {
  const types: any[] = (typeof ENEMY_TYPES !== 'undefined' && Array.isArray(ENEMY_TYPES)) ? ENEMY_TYPES : [];
  const targets = [1, 9, 13, 15, 16, 17, 27, 29, 30, 33, 35, 36, 37, 38, 39, 40, 48, 51, 68, 73, 75, 84, 85, 87, 90, 91];
  targets.forEach((idx) => {
    const t = types[idx];
    if (!t) return;
    if (typeof t.build === 'function' && !t.build.__nameFix) {
      const original = t.build;
      const wrapped = function (this: any, ...args: any[]) {
        return decorateNameFixModel(idx, false, original.apply(this, args));
      };
      (wrapped as any).__nameFix = idx;
      t.build = wrapped;
    }
    if (typeof t.evolvedBuild === 'function' && !t.evolvedBuild.__nameFix) {
      const original = t.evolvedBuild;
      const wrapped = function (this: any, ...args: any[]) {
        return decorateNameFixModel(idx, true, original.apply(this, args));
      };
      (wrapped as any).__nameFix = idx;
      t.evolvedBuild = wrapped;
    }
  });
}

(window as any).decorateNameFixModel = decorateNameFixModel;
(window as any).installNameFixModels = installNameFixModels;
installNameFixModels();
