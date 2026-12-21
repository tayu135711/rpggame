/* =========================================================
   models-name-fix-big.ts — 名前と見た目の不一致の大きな作り直し
   (2026/12/19 ユーザー依頼「合ってないのはできるだけ修正してほしい」)

   方針:
   ・種族は名前文字列ではなく ENEMY_TYPES の idx で引く
     (改名担当が並行しているため、名前依存コードを増やさない)。
   ・数値・報酬・解放条件・技・固定ドロップ・星5・推奨Lv・
     ボス捕獲ルールは一切変えない。見た目の飾り・色・大きさだけ。
   ・丸い球状キャラに手足は付けない。ボスの目は赤にしない。
   ・2026/12/21 ユーザー指示「ライブラリはそのまま」により、素材(GLB)
     モデルには飾り・色寄せ・重ね造形を後付けしない。素材がまだ
     読み込めていない手組み姿にだけ従来の飾りを付ける。
   ・飾りは userData.nameFixProp を付け、輪郭線の自動追加
     (enhanceCharacterModel)を避けるため skipCharacterPolish も付ける。
   読み込み順: models-food-glb.ts の後(index.html / character-check.html)。
========================================================= */

interface BigFixBox { w: number; h: number; d: number; cx: number; baseY: number; frontZ: number; topY: number }

function bigFixMat(color: number, opts: { rough?: number; metal?: number; emissive?: number; opacity?: number } = {}): any {
  const m = new THREE.MeshStandardMaterial({
    color, flatShading: true, roughness: opts.rough ?? 0.55, metalness: opts.metal ?? 0.05,
  });
  if (opts.emissive != null) { m.emissive = new THREE.Color(opts.emissive); m.emissiveIntensity = 0.55; }
  if (opts.opacity != null) { m.transparent = true; m.opacity = opts.opacity; }
  return m;
}

/** モデルの外接箱(モデル座標)。2026/12/20 夜点検: 足元オーラ輪・小修正記号を
 * 含む全体箱だと進化形で顔・王冠が前方へ浮いた。小側 nameFixBox
 * (オーラ・記号除外+実測寸法優先)にそろえる。 */
function bigFixBox(model: any): BigFixBox {
  if (typeof nameFixBox === 'function') {
    const b = nameFixBox(model);
    return { w: b.w, h: b.h, d: b.d, cx: b.cx, baseY: b.bottom, frontZ: b.front, topY: b.top };
  }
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

class BigFixPainter {
  model: any; b: BigFixBox;
  constructor(model: any) { this.model = model; this.b = bigFixBox(model); }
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
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), bigFixMat(color));
    if (scale) m.scale.set(...scale);
    return this.add(m, x, y, z, prop);
  }
  box(w: number, h: number, d: number, color: number, x: number, y: number, z: number, prop: string, rotZ = 0): any {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bigFixMat(color));
    m.rotation.z = rotZ;
    return this.add(m, x, y, z, prop);
  }
  cone(r: number, h: number, color: number, x: number, y: number, z: number, prop: string, rotZ = 0, rotX = 0): any {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 10), bigFixMat(color));
    m.rotation.z = rotZ; m.rotation.x = rotX;
    return this.add(m, x, y, z, prop);
  }
  cyl(r1: number, r2: number, h: number, color: number, x: number, y: number, z: number, prop: string, rotZ = 0, rotX = 0): any {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, 12), bigFixMat(color));
    m.rotation.z = rotZ; m.rotation.x = rotX;
    return this.add(m, x, y, z, prop);
  }
  torus(r: number, tube: number, color: number, x: number, y: number, z: number, prop: string, arc = Math.PI * 2, rotZ = 0): any {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 28, arc), bigFixMat(color));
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
  /** 将軍・元帥・大将の記号: 軍帽だけ。
   * 2026/12/21 全キャラ点検: 肩章の棒が体の横に浮き、勲章のリボンが
   * 顔の横の札に見えて気持ち悪いため外した。軍帽も小さく頭へ深く沈める
   * (マスクメロン将軍の帽子が浮いて見えた指摘への対応)。 */
  generalGear(capColor: number, y = 1.0, stars = 1): void {
    const s = Math.min(this.b.w, this.b.h);
    const cap = this.cyl(s * 0.14, s * 0.17, s * 0.1, capColor, 0, y - 0.045, -this.b.d * 0.28, 'generalCap');
    cap.scale.z = 0.85;
    this.box(s * 0.3, s * 0.028, s * 0.12, 0x2a2a33, 0, y - 0.1, -this.b.d * 0.28 + s * 0.12, 'generalCapBrim');
    for (let i = 0; i < stars; i++) {
      this.ball(s * 0.028, 0xffd75e, (i - (stars - 1) / 2) * 0.08, y - 0.04, -this.b.d * 0.28 + s * 0.165, 'generalStar', [1, 1, 0.4]);
    }
  }
  /** 王冠(大きめ) */
  crown(y = 1.0, r = 0.18): void {
    const s = Math.min(this.b.w, this.b.h);
    const gold = bigFixMat(0xf2c14e, { metal: 0.55, rough: 0.32 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(s * r, s * r * 1.05, s * 0.1, 18, 1, true), gold);
    this.add(band, 0, y, -this.b.d * 0.3, 'crownBand');
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(s * 0.04, s * 0.12, 8), gold);
      spike.position.set(
        this.b.cx + Math.sin(a) * s * r,
        this.b.baseY + (y + 0.06) * this.b.h,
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
      const claw = this.ball(s * 0.14, clawColor, side * 0.56, 0.46, -this.b.d * 0.05, 'crabClaw', [1.05, 0.9, 0.75]);
      claw.rotation.z = side * -0.35;
      const pincer = this.cone(s * 0.07, s * 0.19, clawColor, side * 0.62, 0.62, -this.b.d * 0.05, 'crabPincer', side * -0.7);
      pincer.scale.z = 0.6;
      const pincer2 = this.cone(s * 0.055, s * 0.15, clawColor, side * 0.5, 0.63, -this.b.d * 0.05, 'crabPincer', side * 0.45);
      pincer2.scale.z = 0.6;
      // 脚3本(横へ張り出す)
      for (let i = 0; i < 3; i++) {
        this.cyl(s * 0.024, s * 0.017, s * 0.32, legColor, side * 0.52, 0.3 - i * 0.1, -this.b.d * (0.25 + i * 0.16), 'crabLeg', side * (0.85 + i * 0.18));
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
      const drop = this.cone(s * 0.04, s * 0.12, color, Math.cos(a) * 0.42, yBase + Math.sin(a) * 0.16, -this.b.d * 0.35, 'droplet', -Math.cos(a) * 0.7);
      drop.material = bigFixMat(color, { opacity: 0.9, rough: 0.25 });
      this.ball(s * 0.036, color, Math.cos(a) * 0.42, yBase + Math.sin(a) * 0.16 - 0.07, -this.b.d * 0.35, 'dropletBall');
    }
  }
}

/** 材質の色を寄せる(素材モデルの明るさ・色味の補正)。個体ごとに複製済みの材質だけ触る */
function bigFixTint(model: any, fn: (c: any, mat: any) => void): void {
  model.traverse((o: any) => {
    if (!o || !o.isMesh || !o.material || (o.userData && o.userData.nameFixProp)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m: any) => { if (m && m.color) fn(m.color, m); });
  });
}

function decorateBigFixModel(idx: number, evolved: boolean, model: any): any {
  if (!model || typeof THREE === 'undefined') return model;
  // 2026/12/21: ライブラリ素材姿はそのまま。手組み姿だけ飾る。
  if (typeof isLibraryModel === 'function' && isLibraryModel(model)) return model;
  try {
    const p = new BigFixPainter(model);
    const s = Math.min(p.b.w, p.b.h);
    switch (idx) {
      case 1: // バースデーケーキ王: 本体に王冠・ろうそく・さくらんぼがあるため
        // big側で重ねない(2026/12/20 夜点検: 二重付け・浮き解消)
        break;
      case 9: // 羊羹将軍: 切り口の艶面+将軍の記号
        // 2026/12/20: 体を覆う切り口の板は除去し、顔+将軍の記号だけ
        // 本体に金色の目・眉・口があるため顔は重ねない(夜点検)
        p.generalGear(0x3a2438, 1.0, evolved ? 2 : 1);
        break;
      case 13: // マスクメロン将軍: 網目の前に顔+将軍の記号
        // 本体に目・眉・口があるため顔は重ねない(夜点検)
        p.generalGear(0x3f6b2e, 1.02, evolved ? 2 : 1);
        break;
      case 15: // ケガ二マン: 包帯は small 側の細いものだけ(2026/12/20 二重付け解消)
        break;
      case 16: // 水しぶきの分身: 飛沫+顔
        // 本体に白い目があるため顔は重ねない(夜点検)
        // 2026/12/21: 周囲に浮くしずくの三角は外し、足元の水輪だけ残す
        p.torus(s * 0.42, s * 0.035, 0xbfeefc, 0, 0.1, -p.b.d * 0.4, 'splashRing').rotation.x = Math.PI / 2;
        break;
      case 17: // 海の精霊: 本体に白い目があるため顔は重ねない(夜点検)
        break;
      case 27: // うでぐるぐるソーセージ: 2026/12/21 連結輪+顔の二重付け(目が4つ)を外した
        break;
      case 29: // 溶岩ステーキ王: 本体にシェフ帽と焼き目があるため重ねない(夜点検)
        break;
      case 30: // くるくるクロワッサン: 2026/12/21 顔を覆う渦の輪は外し、大きさだけ残す
        model.scale.multiplyScalar(1.05);
        break;
      case 33: // くいしんぼうバゲット: 切り込み+大きな口
        [-0.32, -0.11, 0.11, 0.32].forEach((x) => {
          p.box(s * 0.045, p.b.h * 0.2, 0.03, 0xf6e3bc, x, 0.8, 0.03, 'baguetteSlash', 0.55); // 2026/12/21: 切り込みが頭上に浮かない長さへ
        });
        const mouth = p.ball(s * 0.1, 0x6a2418, 0.08, 0.34, 0.05, 'bigMouth', [1.15, 0.9, 0.45]);
        mouth.material = bigFixMat(0x6a2418, { rough: 0.8 });
        p.ball(s * 0.05, 0xe87a8a, 0.08, 0.3, 0.09, 'tongue', [1.2, 0.55, 0.4]);
        // 2026/12/20: 牙は除去
        break;
      case 35: // 大あくびフランスパン将軍 / 目覚めの進化形
      case 73: { // ねむたげフランスパン元帥
        // 2026/12/21: 眠い目・あくび口・Zzzの二重付けと浮く記号は外し、軍帽だけ残す
        void evolved;
        p.generalGear(idx === 73 ? 0x24304a : 0x4a3220, idx === 73 ? 0.9 : 1.02, idx === 73 ? 3 : 1); // 2026/12/21: 元帥の軍帽が浮かない高さへ
        break;
      }
      case 36: case 37: case 38: // カニ衛兵隊長: 本体に爪・脚・目があるため重ねない(夜点検)
      case 39: // カニロード: 本体に爪・脚・目・王冠があるため重ねない(夜点検)
        break;
      case 40: // おにぎりロード: 本体に梅干し・金兜、小側に黄金記号があるため
        // big王冠は重ねない(2026/12/20 夜点検: 王冠二重解消)
        break;
      case 48: // 高野豆腐将軍: 2026/12/21 豆腐の板は外す。顔は本体に無いため顔だけ残し、軍帽を付ける
        p.face(0.55, 0.06);
        p.generalGear(0x6a5230, 1.02, 1);
        break;
      case 51: { // 龍のひげ飴の精: 飴色へ寄せ、細い束のひげと顔、貫禄の大きさ
        bigFixTint(model, (c: any) => {
          // 白い綿の塊に見える色を、飴色(琥珀)へ寄せる
          if (c.r > 0.85 && c.g > 0.8 && c.b > 0.7) c.setHex(0xf0c070);
          else if (c.r > 0.7 && c.g > 0.65 && c.b > 0.55) c.setHex(0xe8a84e);
        });
        model.scale.multiplyScalar(1.12);
        // 龍のひげ状の細い束(左右へ何本も垂れる)
        [-1, 1].forEach((side) => {
          for (let i = 0; i < 3; i++) {
            const strand = p.cyl(s * 0.012, s * 0.018, s * (0.3 + i * 0.05), 0xf6d492,
              side * (0.14 + i * 0.05), 0.48 - i * 0.02, 0.1, 'beardCandyStrand', side * (0.3 + i * 0.12));
            strand.material = bigFixMat(0xf6d492, { rough: 0.3 });
          }
          // 2026/12/21: 頭の横に浮く角は外す(ひげの束で龍のひげ飴と読める)
        });
        p.face(0.66, 0.12, 0x6a3a10, 0x8a4a1e, 0.15);
        break;
      }
      case 68: // 寄生虫ビブリオ: 2026/12/21 本体を覆うコンマ型の二重付けは外した
        break;
      case 75: { // 冷凍庫の番人: 扉・取っ手・霜
        p.box(p.b.w * 0.84, p.b.h * 0.88, 0.04, 0x9fc8de, 0, 0.5, 0.02, 'freezerDoorFrame');
        p.box(p.b.w * 0.74, p.b.h * 0.78, 0.04, 0xd8ecf6, 0, 0.5, 0.045, 'freezerDoor');
        p.box(p.b.w * 0.78, p.b.h * 0.04, 0.05, 0x9fc4d8, 0, 0.68, 0.05, 'freezerDoorLine');
        p.cyl(s * 0.025, s * 0.025, p.b.h * 0.34, 0x6a8aa0, 0.32, 0.5, 0.09, 'freezerHandle');
        p.face(0.8, 0.08, 0x1c3a4a, 0x2a6a8a, 0.15);
        // 2026/12/21: 霜の結晶と浮くしずくは外し、扉と顔だけ残す
        break;
      }
      case 84: // チーズケーキの精: 淡いチーズ色+ミントの葉+小さめ(ケーキ王と分ける)
        bigFixTint(model, (c: any) => { c.r = Math.min(1, c.r * 1.08); c.g = Math.min(1, c.g * 1.05); c.b *= 0.82; });
        model.scale.multiplyScalar(0.92);
        // 2026/12/21: 耳に見えるミントの葉と穴の斑点は外す
        break;
      case 85: // バタークロワッサンぼうや: 2026/12/21 頭上に浮くバターの板は外し、大きさだけ残す
        model.scale.multiplyScalar(0.84);
        break;
      case 87: { // かがみもちさま: GLB素材そのまま(2026/12/21)。
        // 黄色い背景板だけ消し、餅の台座・橙・顔の後付け(二重の目)は付けない。
        bigFixTint(model, (_c: any, mat: any) => {
          if (mat.name === 'mat12') { mat.transparent = true; mat.opacity = 0; mat.depthWrite = false; }
        });
        break;
      }
      // idx90 ジンジャーブレッド将軍は対象外: 飾りは small 側だけ
      // (2026/12/20 二重付け・白い二重顔を解消)
      default:
        break;
    }
    model.userData.bigFixIdx = idx;
  } catch (_e) {
    // 飾り付けに失敗しても元のモデルで続ける(戦闘を止めない)
  }
  return model;
}

/** idx で引いて生成関数を包む。名前文字列には依存しない */
function installBigFixModels(): void {
  const types: any[] = (typeof ENEMY_TYPES !== 'undefined' && Array.isArray(ENEMY_TYPES)) ? ENEMY_TYPES : [];
  const targets = [1, 9, 13, 15, 16, 17, 27, 29, 30, 33, 35, 36, 37, 38, 39, 40, 48, 51, 68, 73, 75, 84, 85, 87];
  targets.forEach((idx) => {
    const t = types[idx];
    if (!t) return;
    if (typeof t.build === 'function' && !t.build.__bigFix) {
      const original = t.build;
      const wrapped = function (this: any, ...args: any[]) {
        return decorateBigFixModel(idx, false, original.apply(this, args));
      };
      (wrapped as any).__bigFix = idx;
      t.build = wrapped;
    }
    if (typeof t.evolvedBuild === 'function' && !t.evolvedBuild.__bigFix) {
      const original = t.evolvedBuild;
      const wrapped = function (this: any, ...args: any[]) {
        return decorateBigFixModel(idx, true, original.apply(this, args));
      };
      (wrapped as any).__bigFix = idx;
      t.evolvedBuild = wrapped;
    }
  });
}

(window as any).decorateBigFixModel = decorateBigFixModel;
(window as any).installBigFixModels = installBigFixModels;
installBigFixModels();
