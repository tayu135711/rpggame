/* =========================================================
   models-name-fix.ts — 名前と見た目の小修正レイヤー 2026/12/19

   全キャラ点検(2026-12-19-name-model-mismatch-audit.md)で見つかった
   「名前の形容・肩書き・食べ物の記号が見た目に出ていない」ものへ、
   小さな手組みパーツ追加と材質色調整で記号を足す。

   方針:
   ・ENEMY_TYPES の build / evolvedBuild を種族 idx で包む(名前文字列に
     依存しないので、並行中の改名と競合しない)。
   ・2026/12/21 ユーザー指示「ライブラリはそのまま」により、GLB素材
     モデルには記号・色寄せ・装飾を後付けしない。手組みモデルと
     読み込み前フォールバック姿にだけ従来の記号を付ける。
   ・数値・報酬・解放条件・技・捕獲ルール・セーブ形式は一切変えない。
   ・丸い球状キャラに手足は付けない(羽・盾・剣・帽子等の記号のみ)。
   ・ダークモンブランの目(ピンク 0xff5c8a)は色調整の対象から外す。
     ボスの目を赤くするような変更もしない(黒い目は色調整を外す)。
   ・装飾パーツには userData.nameFixProp と skipCharacterPolish を付け、
     輪郭・影の自動後付け(enhanceCharacterModel)の対象から外す。
   読み込み順: models-food-glb.ts(GLB差し替え)の後。
========================================================= */

interface NameFixBox {
  cx: number; cy: number; cz: number;
  w: number; h: number; d: number;
  front: number; top: number; bottom: number; left: number; right: number;
}

/** 足元オーラ輪を除いた外接箱を、モデル直下のローカル座標で返す */
function nameFixBox(g: any): NameFixBox {
  const fallback: NameFixBox = {
    cx: 0, cy: 0.7, cz: 0, w: 1.1, h: 1.4, d: 0.8,
    front: 0.4, top: 1.4, bottom: 0, left: -0.55, right: 0.55,
  };
  try {
    if (!g || typeof THREE === 'undefined') return fallback;
    // 2026/12/19 サイズ感点検: 素材ボスは実測寸法を優先する。bind pose 箱基準だと
    // ジンジャーブレッド将軍のアイシング・ボタンが体の後ろ(z=-2.6〜-5.1)へ浮いていた。
    const measured = g.userData && g.userData.measuredSize;
    if (measured) {
      return {
        cx: measured.centerX || 0, cy: measured.bottom + measured.height / 2, cz: 0,
        w: measured.width, h: measured.height, d: measured.depth,
        front: measured.depth / 2, top: measured.bottom + measured.height,
        bottom: measured.bottom, left: (measured.centerX || 0) - measured.width / 2, right: (measured.centerX || 0) + measured.width / 2,
      };
    }
    g.updateMatrixWorld(true);
    const box = new THREE.Box3();
    let found = false;
    g.traverse((o: any) => {
      if (!o || !o.isMesh || !o.geometry) return;
      if (o.userData && (o.userData.isFootAuraRing || o.userData.nameFixProp)) return;
      if (o.name === 'foot-aura-ring') return;
      const b = new THREE.Box3().setFromObject(o);
      if (!Number.isFinite(b.min.x + b.max.x + b.min.y + b.max.y)) return;
      // 骨変形前の巨大な bind pose 箱(クラーケン等)は信用しない
      if (b.max.x - b.min.x > 6 || b.max.y - b.min.y > 6 || b.max.z - b.min.z > 6) return;
      box.union(b);
      found = true;
    });
    if (!found || box.isEmpty()) return fallback;
    const sx = Math.abs(g.scale.x) > 0.01 ? g.scale.x : 1;
    const sy = Math.abs(g.scale.y) > 0.01 ? g.scale.y : 1;
    const sz = Math.abs(g.scale.z) > 0.01 ? g.scale.z : 1;
    const min = { x: box.min.x / sx, y: box.min.y / sy, z: box.min.z / sz };
    const max = { x: box.max.x / sx, y: box.max.y / sy, z: box.max.z / sz };
    const w = max.x - min.x, h = max.y - min.y, d = max.z - min.z;
    if (!(w > 0.05 && h > 0.05 && d > 0.01) || w > 4 || h > 4) return fallback;
    return {
      cx: (min.x + max.x) / 2, cy: (min.y + max.y) / 2, cz: (min.z + max.z) / 2,
      w, h, d, front: max.z, top: max.y, bottom: min.y, left: min.x, right: max.x,
    };
  } catch (_e) {
    return fallback;
  }
}

function nameFixMat(color: number, opts: any = {}): any {
  return new THREE.MeshStandardMaterial({
    color, flatShading: true, roughness: opts.roughness != null ? opts.roughness : 0.65,
    metalness: opts.metalness || 0,
    transparent: !!opts.transparent, opacity: opts.opacity != null ? opts.opacity : 1,
    emissive: opts.emissive || 0x000000,
    emissiveIntensity: opts.emissiveIntensity || 0,
  });
}

function nameFixAdd(g: any, kind: string, mesh: any, x: number, y: number, z: number,
  scale?: [number, number, number], rot?: [number, number, number]): any {
  mesh.position.set(x, y, z);
  if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
  if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.userData.nameFixProp = kind;
  mesh.userData.skipCharacterPolish = true;
  g.add(mesh);
  return mesh;
}
const nfSphere = (g: any, kind: string, r: number, color: number, x: number, y: number, z: number,
  scale?: [number, number, number], opts?: any) =>
  nameFixAdd(g, kind, new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), nameFixMat(color, opts)), x, y, z, scale);
const nfBox = (g: any, kind: string, w: number, h: number, d: number, color: number, x: number, y: number, z: number,
  rot?: [number, number, number], opts?: any) =>
  nameFixAdd(g, kind, new THREE.Mesh(new THREE.BoxGeometry(w, h, d), nameFixMat(color, opts)), x, y, z, undefined, rot);
const nfCone = (g: any, kind: string, r: number, h: number, color: number, x: number, y: number, z: number,
  rot?: [number, number, number], scale?: [number, number, number], opts?: any) =>
  nameFixAdd(g, kind, new THREE.Mesh(new THREE.ConeGeometry(r, h, 10), nameFixMat(color, opts)), x, y, z, scale, rot);
const nfCyl = (g: any, kind: string, rt: number, rb: number, h: number, color: number, x: number, y: number, z: number,
  rot?: [number, number, number], scale?: [number, number, number], opts?: any) =>
  nameFixAdd(g, kind, new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 14), nameFixMat(color, opts)), x, y, z, scale, rot);
const nfTorus = (g: any, kind: string, r: number, tube: number, color: number, x: number, y: number, z: number,
  rot?: [number, number, number], scale?: [number, number, number], opts?: any, arc?: number) =>
  nameFixAdd(g, kind, new THREE.Mesh(new THREE.TorusGeometry(r, tube, 8, 24, arc), nameFixMat(color, opts)), x, y, z, scale, rot);

/** 決定的な疑似乱数(撮影・テストで毎回同じ配置にする) */
function nameFixRand(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** 斑点・粒を正面の表面へ散らす */
function nameFixSpots(g: any, b: NameFixBox, kind: string, color: number, count: number, r: number,
  seed: number, yLo = 0.15, yHi = 0.9, opts?: any): void {
  const rand = nameFixRand(seed);
  for (let i = 0; i < count; i++) {
    const x = b.cx + (rand() * 2 - 1) * b.w * 0.36;
    const y = b.bottom + b.h * (yLo + rand() * (yHi - yLo));
    nfSphere(g, kind, r * (0.7 + rand() * 0.7), color, x, y, b.front - r * 0.4, [1.15, 0.85, 0.4], opts);
  }
}

/**
 * 材質色の調整。mul は RGB 倍率、lerpTo/lerpAmt は色への寄せ。
 * 黒い目・ピンクの目・小さな飾り(ハイライト・頬・スプリンクル)は外す。
 */
function nameFixTint(g: any, mul: [number, number, number],
  opts: { lerpTo?: number; lerpAmt?: number; emissive?: number; emissiveIntensity?: number; metalness?: number; maxColor?: number } = {}): void {
  const target = opts.lerpTo != null ? new THREE.Color(opts.lerpTo) : null;
  g.traverse((o: any) => {
    if (!o || !o.isMesh || !o.material) return;
    if (o.userData && (o.userData.isFootAuraRing || o.userData.nameFixProp)) return;
    if (o.name === 'foot-aura-ring') return;
    // 小さなパーツ(目・ハイライト・頬)は色を変えない
    try {
      if (o.geometry && o.geometry.boundingSphere === null) o.geometry.computeBoundingSphere();
      const bs = o.geometry && o.geometry.boundingSphere;
      const sc = Math.max(Math.abs(o.scale.x), Math.abs(o.scale.y), Math.abs(o.scale.z));
      if (bs && bs.radius * sc < 0.055) return;
    } catch (_e) { /* 判定できなければ色調整する */ }
    o.material = Array.isArray(o.material) ? o.material.map((m: any) => m.clone()) : o.material.clone();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m: any) => {
      if (!m.color) return;
      // 2026/12/20 夜点検: 保護印の目(金色の目等)と白目は染めない
      if (m.userData && m.userData.preserveBossEyeColor) return;
      if (m.color.r > 0.92 && m.color.g > 0.92 && m.color.b > 0.92) return;
      const c = m.color;
      const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
      const sat = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
      if (lum < 0.16 && sat < 0.09) return; // 黒い目・輪郭はそのまま(赤くしない)
      // ダークモンブランのピンクの目(0xff5c8a)は絶対に変えない
      if (c.r > 0.75 && c.g > 0.2 && c.g < 0.55 && c.b > 0.35 && c.b < 0.7 && c.r > c.b + 0.25) return;
      c.setRGB(c.r * mul[0], c.g * mul[1], c.b * mul[2]);
      if (target && opts.lerpAmt) c.lerp(target, opts.lerpAmt);
      // 1を超えると getHex 等で色が化けるため上限で止める。
      // ただしテクスチャ素材で材質色が白基準のものは、倍率を掛けても
      // 上限1で止まって明るくならない(ジンジャーブレッド将軍が戦闘で
      // 暗く埋もれていた原因)。その場合だけ maxColor で上限を緩める。
      const cap = opts.maxColor != null ? opts.maxColor : 1;
      c.setRGB(Math.min(cap, c.r), Math.min(cap, c.g), Math.min(cap, c.b));
      if (opts.emissive && m.emissive) {
        m.emissive = new THREE.Color(opts.emissive);
        m.emissiveIntensity = opts.emissiveIntensity || 0.25;
      }
      if (opts.metalness != null && typeof m.metalness === 'number') m.metalness = Math.max(m.metalness, opts.metalness);
    });
  });
}

/* ---------- 共通の記号 ---------- */

/** 黄金系: 金色へ寄せて金冠と星のきらめき */
function nameFixGold(g: any, b: NameFixBox, crown = true): void {
  // 2026/12/20: 全身が金色一色になって気持ち悪いという指摘を受け、
  // 金は装飾(王冠)中心にし、体の色寄せは弱める。浮く星の三角は外す。
  nameFixTint(g, [1.22, 1.08, 0.72], { lerpTo: 0xf2c14e, lerpAmt: 0.16, metalness: 0.3, emissive: 0x664d08, emissiveIntensity: 0.18 });
  if (crown) nameFixCrown(g, b, 'goldCrown', 0xf7c948);
}

function nameFixCrown(g: any, b: NameFixBox, kind: string, color: number, scale = 1, yOff = 0, xOff = 0): void {
  const r = Math.min(b.w, b.h) * 0.15 * scale;
  const y = b.top - r * 0.55 + yOff; // 2026/12/20: 浮かせず頭に密着させる(骨非追従のため深めに沈める)
  // 頭の中心が外接箱の中心とずれる素材(クラーケン)は xOff で頭頂中央へ寄せる
  const cx = b.cx + xOff;
  nfCyl(g, kind, r, r * 1.08, r * 0.62, color, cx, y, b.cz, undefined, undefined, { metalness: 0.55, roughness: 0.3 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    nfCone(g, kind, r * 0.28, r * 0.65, color,
      cx + Math.cos(a) * r * 0.82, y + r * 0.45, b.cz + Math.sin(a) * r * 0.82,
      undefined, undefined, { metalness: 0.55, roughness: 0.3 });
  }
  nfSphere(g, kind, r * 0.3, 0xe83a5a, cx, y + r * 0.1, b.cz + r * 1.02, [1, 1, 0.5], { roughness: 0.25 });
}

/** 深海系: 暗い深海色へ寄せて泡と発光の粒。
 *  2026/12/19 明るさ調整: 暗すぎて体が沈む指摘を受け、倍率と発光を上げた
 *  (深海の青寄りは維持。平均輝度は実測で確認)。 */
function nameFixDeepSea(g: any, b: NameFixBox): void {
  // 2026/12/20: 暗すぎて顔が消えるため明るくし、泡・発光粒は最小限に
  nameFixTint(g, [0.72, 0.88, 1.18], { lerpTo: 0x1a4a7e, lerpAmt: 0.28, emissive: 0x1a4a7e, emissiveIntensity: 0.38 });
  const rand = nameFixRand(31);
  for (let i = 0; i < 3; i++) {
    const x = b.cx + (rand() * 2 - 1) * b.w * 0.55;
    const y = b.bottom + b.h * (0.2 + rand() * 0.95);
    nfSphere(g, 'deepBubble', 0.028 + rand() * 0.03, 0xbfe6ff, x, y, b.front + 0.04, undefined,
      { transparent: true, opacity: 0.55, roughness: 0.15, emissive: 0x2a6ab0, emissiveIntensity: 0.7 });
  }
  // 深海の発光粒(チョウチンアンコウの光のような青白い点)
  nameFixSpots(g, b, 'deepGlow', 0x9fe8ff, 3, 0.024, 41, 0.2, 0.85,
    { emissive: 0x4ac8ff, emissiveIntensity: 1.2, roughness: 0.2 });
}

/** 炎: 周囲に炎の舌 */
function nameFixFlames(g: any, b: NameFixBox, count = 7): void {
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const x = b.left + b.w * (0.06 + t * 0.88);
    const y = b.bottom + b.h * (0.48 + Math.sin(t * Math.PI) * 0.38);
    // 2026/12/20: 浮遊する三角に見えないよう小さく体に寄せる
    nfCone(g, 'flame', 0.055, 0.2, 0xff7a26, x, y, b.cz - b.d * 0.3, [0, 0, (t - 0.5) * -0.5], undefined,
      { emissive: 0xff5a00, emissiveIntensity: 0.7, roughness: 0.4 });
    nfCone(g, 'flameCore', 0.03, 0.13, 0xffd23c, x, y - 0.02, b.cz - b.d * 0.22, [0, 0, (t - 0.5) * -0.5], undefined,
      { emissive: 0xffb020, emissiveIntensity: 0.8, roughness: 0.4 });
  }
}

/** 将軍の記号: 金の肩章+勲章。big は大将軍用の前立てと羽飾り */
function nameFixGeneral(g: any, b: NameFixBox, big: boolean, shoulderFy = 0.72): void {
  const sy = b.bottom + b.h * shoulderFy;
  [-1, 1].forEach((side) => {
    nfCyl(g, 'generalEpaulette', 0.09, 0.11, 0.05, 0xf2c14e,
      b.cx + side * b.w * 0.46, sy, b.cz + b.d * 0.28, [0, 0, side * 0.25], undefined,
      { metalness: 0.55, roughness: 0.3 });
  });
  // 胸の勲章
  nfCyl(g, 'generalMedal', 0.06, 0.06, 0.035, 0xf7c948, b.cx, b.bottom + b.h * 0.52, b.front + 0.02,
    [Math.PI / 2, 0, 0], undefined, { metalness: 0.6, roughness: 0.25 });
  nfSphere(g, 'generalMedal', 0.028, 0xc22a3a, b.cx, b.bottom + b.h * 0.52, b.front + 0.05, [1, 1, 0.5]);
  // 2026/12/20: 大将軍の金の三日月フック+赤い棘(羽飾り)は気持ち悪い
  // という指摘で除去。肩章+勲章だけでも将軍は伝わる。big は互換のため残す。
  void big;
}

/** 目覚め: 太陽の光+ぱっちり目+鉢巻 */
function nameFixAwake(g: any, b: NameFixBox): void {
  // 2026/12/20: 赤い横棒(鉢巻)+黄色い三角(光線)は除去。
  // ぱっちり開いた目(白目+黒目)だけ残す。
  [-1, 1].forEach((side) => {
    const ex = b.cx + side * b.w * 0.17;
    const ey = b.bottom + b.h * 0.62;
    nfSphere(g, 'awakeEye', 0.065, 0xffffff, ex, ey, b.front + 0.01, [1, 1.15, 0.45], { roughness: 0.25 });
    nfSphere(g, 'awakeEye', 0.032, 0x1a1a22, ex, ey, b.front + 0.045, [1, 1.15, 0.5], { roughness: 0.25 });
  });
}

/** 湯気: 白いもくもく */
function nameFixSteam(g: any, b: NameFixBox): void {
  [[-0.28, 0], [0, 0.16], [0.28, 0.02]].forEach(([fx, fy]) => {
    for (let i = 0; i < 3; i++) {
      nfSphere(g, 'steam', 0.065 + i * 0.018, 0xffffff,
        b.cx + fx * b.w + Math.sin(i * 1.6) * 0.05,
        b.top + 0.08 + fy + i * 0.12, b.cz,
        [1, 0.8, 0.8], { transparent: true, opacity: 0.72 - i * 0.16, roughness: 1 });
    }
  });
}

/** 苺(大きめ): 赤い実+緑のへた */
function nameFixStrawberry(g: any, kind: string, x: number, y: number, z: number, s: number): void {
  nfCone(g, kind, 0.17 * s, 0.36 * s, 0xe61c3c, x, y, z, [Math.PI, 0, 0], undefined, { roughness: 0.35 });
  nfSphere(g, kind, 0.165 * s, 0xf03050, x, y + 0.13 * s, z, [1, 0.75, 1], { roughness: 0.35 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    nfCone(g, kind, 0.05 * s, 0.16 * s, 0x2f9a3a,
      x + Math.cos(a) * 0.1 * s, y + 0.26 * s, z + Math.sin(a) * 0.1 * s, [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9]);
  }
  const rand = nameFixRand(9);
  for (let i = 0; i < 7; i++) {
    nfSphere(g, kind, 0.018 * s, 0xffe8b0,
      x + (rand() * 2 - 1) * 0.11 * s, y + (rand() * 0.3 - 0.12) * s, z + 0.14 * s, [1, 1.4, 0.5]);
  }
}

/* ---------- 種族ごとの小修正(idx で引く) ---------- */

type NameFixFn = (g: any, b: NameFixBox, evolved: boolean) => void;

const NAME_FIX_BY_IDX: Record<number, NameFixFn> = {
  // チョコドロップ: しずくの尖り。ビターは濃く
  0: (g, b, ev) => {
    if (ev) nameFixTint(g, [0.55, 0.46, 0.42], { lerpTo: 0x2a1408, lerpAmt: 0.3 });
    nfCone(g, 'chocoDropTip', 0.09, 0.22, ev ? 0x2a1408 : 0x4a2c17,
      b.cx + b.w * 0.18, b.top + 0.08, b.cz, [0, 0, -0.25], undefined, { roughness: 0.35 });
  },
  // ドーナツリング: 正面から輪(穴)が読める立ちドーナツ+アツアツは湯気
  2: (g, b, ev) => {
    const r = Math.max(b.w, b.h) * 0.23;
    const y = b.top + r * 0.72;
    nfTorus(g, 'donutRingFront', r, r * 0.42, ev ? 0xf28a5a : 0xe8a0c0, b.cx, y, b.cz, undefined, undefined, { roughness: 0.5 });
    nfTorus(g, 'donutRingFront', r * 0.98, r * 0.2, 0xfff0f6, b.cx, y + r * 0.16, b.cz + r * 0.18, undefined, undefined, { roughness: 0.45 });
    const cols = [0xffe45e, 0x5ed6ff, 0x7bd67a, 0xff6f91];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      nfBox(g, 'donutSprinkle', 0.09, 0.03, 0.03, cols[i % 4],
        b.cx + Math.cos(a) * r, y + Math.sin(a) * r, b.cz + r * 0.42, [0, 0, a + 0.6]);
    }
    if (ev) nameFixSteam(g, { ...b, top: y + r * 1.1 });
  },
  // いちごタルト姫: 大きな苺と姫のティアラ。ダブルは苺2つ
  3: (g, b, ev) => {
    if (ev) {
      nameFixStrawberry(g, 'tartBerry', b.cx - b.w * 0.24, b.top - 0.06, b.cz, 0.7);
      nameFixStrawberry(g, 'tartBerry', b.cx + b.w * 0.24, b.top - 0.06, b.cz, 0.7);
    } else {
      nameFixStrawberry(g, 'tartBerry', b.cx, b.top - 0.04, b.cz, 0.8);
    }
    nfTorus(g, 'tartTiara', Math.min(b.w, b.h) * 0.16, 0.024, 0xf7c948,
      b.cx, b.top - b.h * 0.2, b.front - b.d * 0.08, [0.25, 0, 0], undefined,
      { metalness: 0.6, roughness: 0.25 }, Math.PI);
    nfSphere(g, 'tartTiara', 0.05, 0xff5c8a, b.cx, b.top - b.h * 0.02, b.front - b.d * 0.06, [1, 1.3, 0.6]);
  },
  // 抹茶ロール: 渦を強く。特濃は濃い緑
  // 2026/12/21: 実機確認で前の見た目がよいとのことで、PR #698 で細く淡くした
  // リングと特濃の色寄せを、抹茶ロールだけ以前の太い渦・濃い緑へ戻す。
  4: (g, b, ev) => {
    if (ev) nameFixTint(g, [0.5, 0.78, 0.5], { lerpTo: 0x1e4a22, lerpAmt: 0.35 });
    const z = b.front - b.d * 0.22;
    const cy = b.bottom + b.h * 0.52;
    [[0.36, ev ? 0x1e4a22 : 0x2f5a28], [0.27, 0xfff6e0], [0.18, ev ? 0x1e4a22 : 0x3a6e32], [0.09, 0xfff6e0]]
      .forEach(([fr, col]) => {
        nfTorus(g, 'matchaSwirl', Math.min(b.w, b.h) * (fr as number), 0.038, col as number, b.cx, cy, z);
      });
  },
  // 7 たい焼き忍者: 赤V帯・金の輪・星は2026/12/20に除去(素材の顔をそのまま出す)
  // 羊羹将軍 / 大将軍羊羹
  9: (g, b, ev) => { if (ev) nameFixTint(g, [1.08, 0.97, 1.0]); }, // 将軍の記号は big 側だけ(2026/12/20 二重付け解消)
  // いちごスライム: 完熟は濃い赤
  10: (g, b, ev) => {
    if (!ev) return;
    nameFixTint(g, [1.08, 0.68, 0.72], { lerpTo: 0xc03048, lerpAmt: 0.18, emissive: 0x550010, emissiveIntensity: 0.15 });
    nameFixSpots(g, b, 'ripeSeed', 0xffe8b0, 4, 0.018, 13, 0.25, 0.8);
  },
  // パイナップル鎧武者: 黄金武者は金色
  11: (g, b, ev) => { if (ev) nameFixGold(g, b); },
  // ぶどう妖精トリオ / マスカット: 羽と杖
  12: (g, b, ev) => {
    // 2026/12/20: 翼を小さくし、槍のような星の杖は外す
    [-1, 1].forEach((side) => {
      for (let i = 0; i < 2; i++) {
        nfSphere(g, 'grapeWing', 0.13 - i * 0.03, ev ? 0xd8f4c8 : 0xe6dcff,
          b.cx + side * (b.w * 0.48 + i * 0.06),
          b.bottom + b.h * (0.76 - i * 0.14), b.cz - b.d * 0.32,
          [1.4, 0.55, 0.22], { transparent: true, opacity: 0.85, roughness: 0.3, emissive: ev ? 0x3a6e2a : 0x4a2a7a, emissiveIntensity: 0.25 });
      }
    });
  },
  // マスクメロン将軍 / 大将軍
  // 13 マスクメロン将軍: 将軍の記号は big 側だけ(2026/12/20 二重付け解消)
  // カニマン: ビッグクローは大きな爪
  14: (g, b, ev) => {
    if (!ev) return;
    [-1, 1].forEach((side) => {
      nfSphere(g, 'bigClaw', 0.24, 0xd94a2a, b.cx + side * b.w * 0.58, b.bottom + b.h * 0.62, b.cz + b.d * 0.1, [1, 1.25, 0.8]);
      nfCone(g, 'bigClaw', 0.13, 0.34, 0xe85a35, b.cx + side * b.w * 0.66, b.bottom + b.h * 0.85, b.cz + b.d * 0.1,
        [0, 0, side * -0.5]);
    });
  },
  // ケガ二マン: 包帯を正面へ。大将軍は将軍の記号
  15: (g, b, ev) => {
    const y = b.bottom + b.h * 0.55;
    // 2026/12/20: X包帯・赤十字は除去(顔を隠さない)。大将軍は肩章+勲章だけ。
    void y;
    if (ev) nameFixGeneral(g, b, false);
  },
  // 海の精霊: 深海の精霊は深海色
  17: (g, b, ev) => { if (ev) nameFixDeepSea(g, b); },
  // たこやきボンバー: 特製は金の帯と星の串
  19: (g, b, ev) => {
    if (!ev) return;
    // 2026/12/20: 円錐・棒(串+星)は外し、細い金の帯だけ残す
    nfBox(g, 'takoyakiTokusei', b.w * 0.8, 0.07, 0.04, 0xf2c14e, b.cx, b.bottom + b.h * 0.3, b.front + 0.01,
      undefined, { metalness: 0.55, roughness: 0.3 });
  },
  // まぐろ一太刀: 本まぐろは霜降り
  20: (g, b, ev) => {
    if (!ev) return;
    // 2026/12/20: 顔を横切る斜線(霜降り)と浮玉は外し、色だけ少し深く
    nameFixTint(g, [1.04, 0.82, 0.86], { lerpTo: 0x9a1830, lerpAmt: 0.14 });
  },
  // えびフライ兵士: 尾を大きく
  21: (g, b, ev) => {
    const s = ev ? 1.0 : 0.8; // 2026/12/20: 下フィンを小さく密着
    for (let i = -1; i <= 1; i++) {
      nfCone(g, 'ebiTail', 0.1 * s, 0.34 * s, 0xe85a35,
        b.right + 0.1 * s, b.bottom + b.h * 0.55 + i * 0.14 * s, b.cz,
        [0, 0, -Math.PI / 2 + i * 0.55], [1, 1, 0.45]);
    }
    nfSphere(g, 'ebiTail', 0.12 * s, 0xf2784a, b.right - 0.02, b.bottom + b.h * 0.55, b.cz, [1, 1, 0.7]);
  },
  // うに大王: 深海は深海色+王冠
  23: (g, b, ev) => { if (ev) { nameFixDeepSea(g, b); nameFixCrown(g, b, 'uniCrown', 0xf7c948, 0.65); } },
  // ハンバーグ小僧: チーズインはチーズのとろけ
  24: (g, b, ev) => {
    if (!ev) return;
    nfBox(g, 'cheeseIn', b.w * 0.78, 0.09, 0.06, 0xffc93c, b.cx, b.bottom + b.h * 0.56, b.front - b.d * 0.12,
      [0.15, 0, 0.03], { roughness: 0.4, emissive: 0x664d08, emissiveIntensity: 0.3 });
    const rand = nameFixRand(24);
    for (let i = 0; i < 4; i++) {
      const x = b.cx + (rand() * 2 - 1) * b.w * 0.34;
      const len = 0.08 + rand() * 0.09; // 2026/12/20: 垂れを短く
      nfCone(g, 'cheeseIn', 0.055, len, 0xffd23c, x, b.bottom + b.h * 0.56 - len / 2, b.front + 0.01,
        [Math.PI, 0, 0], undefined, { roughness: 0.4 });
    }
    // 上に溶けたチーズの山
    nfSphere(g, 'cheeseIn', Math.min(b.w, b.h) * 0.22, 0xffc93c, b.cx, b.bottom + b.h * 0.6, b.cz, [1.2, 0.35, 1.05], { roughness: 0.4 });
  },
  // ぎょうざ忍者: ひだを強く
  25: (g, b, ev) => {
    const n = 7;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const x = b.left + b.w * (0.1 + t * 0.8);
      const y = b.bottom + b.h * (ev ? 0.62 : 0.92) - Math.abs(t - 0.5) * b.h * 0.3;
      nfSphere(g, 'gyozaPleat', 0.06, i % 2 ? 0xf7e3bc : 0xe8c890, x, y, b.cz + b.d * 0.12, [0.75, 1.15, 0.9],
        { roughness: 0.55 });
    }
  },
  // 26 ニワトリ番長: 浮く骨は2026/12/20に除去
  // 溶岩ステーキ王: 灼熱は炎と溶岩のひび
  29: (g, b, ev) => {
    if (!ev) return;
    nameFixTint(g, [1.18, 0.82, 0.72], { lerpTo: 0x8a2408, lerpAmt: 0.18, emissive: 0x661a00, emissiveIntensity: 0.3 });
    nameFixFlames(g, b, 5);
    for (let i = 0; i < 2; i++) {
      nfBox(g, 'lavaCrack', b.w * (0.24 + i * 0.08), 0.028, 0.03, 0xff8a26,
        b.cx + (i - 1.5) * b.w * 0.14, b.bottom + b.h * (0.3 + i * 0.14), b.front + 0.01, [0, 0, i % 2 ? 0.5 : -0.4],
        { emissive: 0xff5a00, emissiveIntensity: 1.2 });
    }
  },
  // メロンパンぼうや: 格子模様
  31: (g, b) => {
    const z = b.front - b.d * 0.38;
    // 2026/12/20: 放射棒・X棒に見えないよう薄い線の格子だけにする
    for (let i = -1; i <= 1; i++) {
      const len = b.h * (0.55 - Math.abs(i) * 0.1);
      nfBox(g, 'melonpanLattice', 0.018, len, 0.02, 0xd8b078, b.cx + i * b.w * 0.16, b.cy + b.h * 0.04, z, [0, 0, 0.6]);
      nfBox(g, 'melonpanLattice', 0.018, len, 0.02, 0xd8b078, b.cx + i * b.w * 0.16, b.cy + b.h * 0.04, z, [0, 0, -0.6]);
    }
  },
  // あんぱん地蔵: 胡麻と光背
  32: (g, b, ev) => {
    // 2026/12/20: 光輪と白玉は外し、胡麻だけ少し
    void ev;
    nameFixSpots(g, b, 'anpanSesame', 0xfff2d8, 5, 0.02, 32, 0.6, 0.95);
  },
  // プレッツェルの騎士: 盾と剣。岩塩は塩粒
  34: (g, b, ev) => {
    // 盾(左前)
    const sx = b.left - 0.05, sy = b.bottom + b.h * 0.48;
    nfCyl(g, 'pretzelShield', 0.19, 0.19, 0.06, ev ? 0xf2c14e : 0x8a9ab0, sx, sy, b.front - 0.08,
      [Math.PI / 2, 0, 0], [0.85, 1, 1.15], { metalness: 0.6, roughness: 0.3 });
    nfSphere(g, 'pretzelShield', 0.07, ev ? 0xffffff : 0xc22a3a, sx, sy, b.front - 0.02, [1, 1, 0.45],
      { metalness: 0.4, roughness: 0.3 });
    nfBox(g, 'pretzelShield', 0.05, 0.28, 0.03, 0xf7f2e8, sx, sy, b.front - 0.01);
    nfBox(g, 'pretzelShield', 0.24, 0.05, 0.03, 0xf7f2e8, sx, sy + 0.06, b.front - 0.01);
    // 剣(右前)
    const kx = b.right + 0.12;
    nfBox(g, 'pretzelSword', 0.07, 0.42, 0.03, 0xd8e2ee, kx, b.bottom + b.h * 0.72, b.front - 0.1,
      [0, 0, -0.28], { metalness: 0.75, roughness: 0.22 });
    nfCone(g, 'pretzelSword', 0.05, 0.14, 0xd8e2ee, kx + 0.07, b.bottom + b.h * 0.72 + 0.28, b.front - 0.1,
      [0, 0, -0.28], [1, 1, 0.4], { metalness: 0.75, roughness: 0.22 });
    nfBox(g, 'pretzelSword', 0.2, 0.05, 0.05, 0xf2c14e, kx - 0.06, b.bottom + b.h * 0.72 - 0.22, b.front - 0.1,
      [0, 0, -0.28], { metalness: 0.6, roughness: 0.3 });
    nfCyl(g, 'pretzelSword', 0.035, 0.035, 0.16, 0x6b3a1f, kx - 0.1, b.bottom + b.h * 0.72 - 0.32, b.front - 0.1, [0, 0, -0.28]);
    if (ev) {
      // 岩塩の粒(白い結晶)
      const rand = nameFixRand(34);
      for (let i = 0; i < 7; i++) {
        const x = b.cx + (rand() * 2 - 1) * b.w * 0.4;
        const y = b.bottom + b.h * (0.2 + rand() * 0.7);
        nameFixAdd(g, 'pretzelSalt',
          new THREE.Mesh(new THREE.OctahedronGeometry(0.04 + rand() * 0.03), nameFixMat(0xffffff, { roughness: 0.25 })),
          x, y, b.front + 0.01, undefined, [rand() * 3, rand() * 3, 0]);
      }
    }
  },
  // 大あくびフランスパン将軍: 目覚めは目覚めた表情
  35: (g, b, ev) => { if (ev) nameFixAwake(g, b); },
  // カニ衛兵隊長: 精鋭は金の山形と星
  36: (g, b, ev) => { if (ev) nameFixElite(g, b); },
  37: (g, b, ev) => { if (ev) nameFixElite(g, b); },
  38: (g, b, ev) => { if (ev) nameFixElite(g, b); },
  // カニロード: 真紅は赤く
  39: (g, b, ev) => {
    if (!ev) return;
    nameFixTint(g, [1.28, 0.72, 0.76], { lerpTo: 0xc21030, lerpAmt: 0.2, emissive: 0x550010, emissiveIntensity: 0.18 }); // 2026/12/20: 赤は一部だけ強く
  },
  // おにぎりロード: 黄金は金色
  40: (g, b, ev) => { if (ev) nameFixGold(g, b, false); }, // 本体の金兜と王冠二重にしない(夜点検)
  // マロンライダー: 黄金は金色
  41: (g, b, ev) => { if (ev) nameFixGold(g, b); },
  // ダークモンブラン: 真夜中はより暗く+星と月(目はピンクのまま)
  42: (g, b, ev) => {
    if (!ev) return;
    // 2026/12/19 明るさ調整: 真夜中らしさは残しつつ体が沈まない明るさへ
    // 2026/12/20: 月・白三角(星)は除去し、顔が見える明るさへ
    nameFixTint(g, [0.8, 0.82, 1.02], { lerpTo: 0x241e42, lerpAmt: 0.2, emissive: 0x1c1838, emissiveIntensity: 0.4 });
  },
  // いちごかき氷の精: 器と氷の山とシロップ
  43: (g, b) => {
    // 器(下部を包むガラスの器)
    nfCyl(g, 'kakigoriBowl', b.w * 0.52, b.w * 0.3, b.h * 0.34, 0x9fd8f2,
      b.cx, b.bottom + b.h * 0.17, b.cz, undefined, undefined,
      { transparent: true, opacity: 0.75, roughness: 0.2 });
    nfTorus(g, 'kakigoriBowl', b.w * 0.52, 0.04, 0xe8f6ff, b.cx, b.bottom + b.h * 0.34, b.cz,
      [Math.PI / 2, 0, 0], undefined, { roughness: 0.25 });
    nfCyl(g, 'kakigoriBowl', b.w * 0.3, b.w * 0.34, 0.07, 0x6ab8dd, b.cx, b.bottom + 0.035, b.cz);
    // 氷の山(白い削り氷の盛り)
    nfSphere(g, 'kakigoriIce', b.w * 0.42, 0xffffff, b.cx, b.top - b.h * 0.1, b.cz, [1, 0.72, 1], { roughness: 0.9 });
    nfSphere(g, 'kakigoriIce', b.w * 0.3, 0xfff6fa, b.cx, b.top + b.h * 0.08, b.cz, [1, 0.8, 1], { roughness: 0.9 });
    // いちごシロップの垂れ
    nfSphere(g, 'kakigoriSyrup', b.w * 0.32, 0xf03060, b.cx, b.top + b.h * 0.1, b.cz, [1, 0.5, 1], { roughness: 0.35 });
    const rand = nameFixRand(43);
    for (let i = 0; i < 4; i++) {
      const a = (i / 6) * Math.PI * 2 + rand() * 0.4;
      const len = 0.1 + rand() * 0.1;
      nfCone(g, 'kakigoriSyrup', 0.06, len, 0xf03060,
        b.cx + Math.cos(a) * b.w * 0.36, b.top - len / 2, b.cz + Math.sin(a) * b.w * 0.36,
        [Math.PI, 0, 0], undefined, { roughness: 0.35 });
    }
    nameFixStrawberry(g, 'kakigoriBerry', b.cx + b.w * 0.2, b.top + b.h * 0.16, b.cz, 0.55);
    // 2026/12/20: 浮くスプーンは除去
  },
  // ソフトクリーム(改名担当が「精」にする): 溶けかけ表現だけ任意で追加
  44: (g, b) => {
    const rand = nameFixRand(44);
    for (let i = 0; i < 3; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.5;
      const len = 0.09 + rand() * 0.08;
      nfCone(g, 'softMelt', 0.055, len, 0xfff6e8,
        b.cx + Math.cos(a) * b.w * 0.34, b.bottom + b.h * 0.62 - len / 2, b.cz + Math.sin(a) * b.w * 0.34,
        [Math.PI, 0, 0], undefined, { roughness: 0.45 });
    }
    // 2026/12/20: 足元の輪(溶けた円盤)は除去
  },
  // 干し柿ゴーレム: しわと白い粉
  46: (g, b) => {
    // 2026/12/20: 螺旋リングと白玉は除去し、粉は少しだけ
    nameFixSpots(g, b, 'hoshigakiPowder', 0xfff6e8, 4, 0.028, 46, 0.3, 0.85, { roughness: 1 });
  },
  // するめん: 平たく乾いた色
  47: (g, b) => {
    g.scale.z *= 0.75;
    g.scale.x *= 1.05;
    nameFixTint(g, [1.03, 0.92, 0.8], { lerpTo: 0xc8a878, lerpAmt: 0.2 });
    // 2026/12/20: 目の上の帯(縞)は除去
  },
  // 高野豆腐将軍: 将軍の記号
  // 48 高野豆腐将軍: 将軍の記号は big 側だけ(2026/12/20 二重付け解消)
  // 杏仁豆腐の精: 器と杏仁の粒
  49: (g, b) => {
    nfCyl(g, 'anninBowl', b.w * 0.52, b.w * 0.34, b.h * 0.26, 0x7ab8d8,
      b.cx, b.bottom + b.h * 0.13, b.cz, undefined, undefined, { roughness: 0.35 });
    nfTorus(g, 'anninBowl', b.w * 0.52, 0.035, 0xe8f6ff, b.cx, b.bottom + b.h * 0.26, b.cz, [Math.PI / 2, 0, 0]);
    nfCyl(g, 'anninBowl', b.w * 0.32, b.w * 0.36, 0.07, 0x5a98bc, b.cx, b.bottom + 0.035, b.cz);
    // 杏仁の粒(上の面に)
    const rand = nameFixRand(49);
    for (let i = 0; i < 3; i++) {
      nfSphere(g, 'anninGrain', 0.06, 0xf2e0c0,
        b.cx + (rand() * 2 - 1) * b.w * 0.3, b.top + 0.02, b.cz + (rand() * 2 - 1) * b.d * 0.25,
        [1.5, 0.55, 0.9], { roughness: 0.5 });
    }
    // クコの実
    nfSphere(g, 'anninGrain', 0.06, 0xe83a3a, b.cx, b.top + 0.06, b.cz, [1, 1.35, 1], { roughness: 0.35 });
  },
  // 小籠包ボム: 導火線と火花
  50: (g, b) => {
    // ひだの寄せ目
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      nfSphere(g, 'xiaolongbaoPleat', 0.07, 0xf7e8cc,
        b.cx + Math.cos(a) * b.w * 0.16, b.top - 0.03, b.cz + Math.sin(a) * b.w * 0.16, [1, 0.8, 1]);
    }
    // 導火線(曲がった紐)
    const pts: Array<[number, number, number]> = [
      [b.cx, b.top + 0.02, b.cz],
      [b.cx + 0.08, b.top + 0.18, b.cz],
      [b.cx + 0.2, b.top + 0.3, b.cz],
      [b.cx + 0.34, b.top + 0.34, b.cz],
    ];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1, z1] = pts[i], [x2, y2, z2] = pts[i + 1];
      const len = Math.hypot(x2 - x1, y2 - y1);
      nfCyl(g, 'xiaolongbaoFuse', 0.028, 0.028, len, 0x8a6a3a,
        (x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2, [0, 0, Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2]);
    }
    // 火花
    const [fx, fy, fz] = pts[pts.length - 1];
    nfSphere(g, 'xiaolongbaoSpark', 0.05, 0xffd23c, fx + 0.05, fy + 0.04, fz, undefined,
      { emissive: 0xffa500, emissiveIntensity: 1.4, roughness: 0.3 });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      nfCone(g, 'xiaolongbaoSpark', 0.022, 0.1, 0xff8a26,
        fx + 0.05 + Math.cos(a) * 0.11, fy + 0.04 + Math.sin(a) * 0.11, fz, [0, 0, a - Math.PI / 2], undefined,
        { emissive: 0xff5a00, emissiveIntensity: 1.2 });
    }
  },
  // 麹の精: 米粒の集まり
  55: (g, b) => {
    const rand = nameFixRand(55);
    for (let i = 0; i < 26; i++) {
      const a = rand() * Math.PI * 2;
      const yy = 0.2 + rand() * 0.72;
      const rr = b.w * 0.42 * Math.sin(Math.PI * Math.min(1, yy + 0.15));
      nfSphere(g, 'kojiGrain', 0.055, i % 3 ? 0xfffaf0 : 0xf2e8cc,
        b.cx + Math.cos(a) * rr, b.bottom + b.h * yy, b.cz + Math.sin(a) * rr * 0.85,
        [1.7, 0.75, 0.9], { roughness: 0.85 });
    }
  },
  // 56 カビパン海賊: 眼帯の二重付けは2026/12/20に除去
  // カビみかん砲手: 大砲を大きく正面へ
  57: (g, b) => {
    // 2026/12/20: 本体に砲があるため二重の砲と小みかんは外す。
    nameFixSpots(g, b, 'mikanMold', 0x5f8f4a, 3, 0.035, 57, 0.55, 0.9);
  },
  // カビハム見張り: ハム断面と見張り帽
  58: (g, b) => {
    // 2026/12/20: ハム断面の輪の二重付けは除去
    nameFixSpots(g, b, 'hamMold', 0x6a9a52, 3, 0.035, 58, 0.65, 0.92);
    // 見張りの帽子
    nfCyl(g, 'hamLookoutCap', b.w * 0.26, b.w * 0.3, 0.13, 0x2a4a7a, b.cx, b.top - 0.03, b.cz);
    nfBox(g, 'hamLookoutCap', b.w * 0.55, 0.04, 0.24, 0x1e3a62, b.cx, b.top - 0.05, b.cz + b.d * 0.32);
  },
  // 期限切れ缶づめ兵: 期限表示
  61: (g, b) => {
    const cy = b.bottom + b.h * 0.34;
    nfBox(g, 'expiryLabel', b.w * 0.55, b.h * 0.24, 0.04, 0xfff6e0, b.cx - b.w * 0.08, cy, b.front + 0.01);
    // 日付の行(数字の代わりのバー)
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < 4; i++) {
        nfBox(g, 'expiryLabel', b.w * 0.11, 0.045, 0.03, 0x3a3a44,
          b.cx - b.w * 0.28 + i * b.w * 0.13, cy + b.h * (0.05 - r * 0.09), b.front + 0.045);
      }
    }
    // 禁止マーク
    // 2026/12/20: 禁止マークは小さく隅へ(顔を戻す)
    nfTorus(g, 'expiryMark', Math.min(b.w, b.h) * 0.11, 0.028, 0xe83a3a,
      b.cx + b.w * 0.32, cy + b.h * 0.02, b.front + 0.05);
    nfBox(g, 'expiryMark', Math.min(b.w, b.h) * 0.2, 0.04, 0.03, 0xe83a3a,
      b.cx + b.w * 0.32, cy + b.h * 0.02, b.front + 0.05, [0, 0, -0.78]);
  },
  // 梅干しの精: しわと塩の白さ
  65: (g, b) => {
    nameFixTint(g, [1.02, 0.8, 0.8], { lerpTo: 0x9a1a2a, lerpAmt: 0.16 });
    // 2026/12/20: 輪は1本のしわ程度にし、白玉(塩)は減らす
    nfTorus(g, 'umeboshiWrinkle', b.w * 0.3, 0.02, 0x7a1220,
      b.cx, b.bottom + b.h * 0.42, b.front - b.d * 0.16, [0.3, 0, 0.1], [1, 0.5, 0.6]);
    nameFixSpots(g, b, 'umeboshiSalt', 0xffffff, 5, 0.022, 65, 0.25, 0.9, { roughness: 0.9 });
  },
  // 板チョコ: 割れ目(ブロックの溝)
  67: (g, b) => {
    // 2026/12/20: ブロックの盛り上がりは顔を消すため外し、細い溝だけ残す
    const z = b.front - 0.06;
    nfBox(g, 'chocoGroove', 0.03, b.h * 0.9, 0.04, 0x2e180a, b.cx, b.cy, z);
    [-0.17, 0.17].forEach((fy) => {
      nfBox(g, 'chocoGroove', b.w * 0.9, 0.03, 0.04, 0x2e180a, b.cx, b.cy + fy * b.h, z);
    });
  },
  // 69 くされおにぎり: 三角の被せ物・海苔・カビ玉の二重付けは2026/12/20に除去
  // キャンディツイスト: 両端のねじれ
  72: (g, b) => {
    [[b.top + 0.04, 1], [b.bottom + 0.03, -1]].forEach(([y, dir]) => {
      nfCone(g, 'candyTwist', 0.19, 0.36, 0xfff0f2, b.cx, y as number, b.cz,
        [(dir as number) > 0 ? 0 : Math.PI, 0, 0], [1.25, 1, 0.4]);
      for (let i = 0; i < 3; i++) {
        nfTorus(g, 'candyTwist', 0.12 - i * 0.03, 0.024, 0xe8483f,
          b.cx, (y as number) + (dir as number) * (i - 1) * 0.11, b.cz, [Math.PI / 2, 0, 0], [1.25, 0.45, 1]);
      }
    });
  },
  // カビきのこ航海士: 航海士帽とカビ色斑点
  78: (g, b) => {
    nfCyl(g, 'navigatorCap', b.w * 0.28, b.w * 0.33, 0.16, 0xf7f2e8, b.cx, b.top + 0.01, b.cz);
    nfCyl(g, 'navigatorCap', b.w * 0.38, b.w * 0.4, 0.09, 0x1e3a62, b.cx, b.top - 0.03, b.cz);
    nfBox(g, 'navigatorCap', b.w * 0.6, 0.045, 0.26, 0x1e3a62, b.cx, b.top - 0.07, b.cz + b.d * 0.34);
    nfSphere(g, 'navigatorCap', 0.055, 0xf2c14e, b.cx, b.top + 0.05, b.front - b.d * 0.12, [1, 1, 0.5],
      { metalness: 0.55, roughness: 0.3 });
    nameFixSpots(g, b, 'navigatorMold', 0x4a8a6a, 3, 0.035, 78, 0.3, 0.75);
    nameFixSpots(g, b, 'navigatorMold', 0x2e6a5a, 2, 0.032, 79, 0.25, 0.7);
  },
  // カビケーキ調理長: カビ斑点とコック帽
  79: (g, b) => {
    nameFixSpots(g, b, 'cakeChefMold', 0x5f9a4a, 5, 0.04, 80, 0.25, 0.7);
    nameFixSpots(g, b, 'cakeChefMold', 0x3a6e3a, 3, 0.032, 81, 0.2, 0.65);
    nfCyl(g, 'chefHat', b.w * 0.26, b.w * 0.3, 0.2, 0xffffff, b.cx, b.top + 0.06, b.cz, undefined, undefined, { roughness: 0.85 });
    [[0, 0.34, 0], [-0.16, 0.26, 0], [0.16, 0.26, 0], [0, 0.27, 0.14], [0, 0.27, -0.14]].forEach(([dx, dy, dz]) => {
      nfSphere(g, 'chefHat', 0.13, 0xffffff, b.cx + dx * 0.8, b.top + dy * 0.8, b.cz + dz * 0.8, [1, 0.85, 1], { roughness: 0.9 });
    });
    nfTorus(g, 'chefHat', b.w * 0.33, 0.04, 0xe83a3a, b.cx, b.top + 0.0, b.cz, [Math.PI / 2, 0, 0]);
  },
  // ジンジャーブレッド将軍: アイシングと将軍の記号。大将軍は前立て
  90: (g, b, ev) => {
    // 暗いシルエットを明るくして顔・模様を読めるように。材質色が白基準の
    // テクスチャ素材のため上限1だと倍率が効かず暗いままだった(2026/12/20)。
    // maxColor で上限を緩め、複製時の明るさ補正(models-food-monsters.ts)と
    // 合わせて実効約1.95/1.65/1.38倍にする。
    nameFixTint(g, [1.9, 1.62, 1.38], { emissive: 0x6e3d16, emissiveIntensity: 0.85, maxColor: 2.4 });
    // アイシングの縁取り(頭と胴の輪郭)
    // 2026/12/19 サイズ感点検: 実測寸法基準になり飾りが体に付くようになったため、
    // 頭の輪郭に合う大きさへ縮小(従来は体の後ろに浮いて見えていなかった)
    nfTorus(g, 'gingerIcing', b.w * 0.23, 0.045, 0xfff6e8, b.cx, b.bottom + b.h * 0.82, b.front - b.d * 0.35,
      undefined, [0.9, 1.05, 0.6], { roughness: 0.5 });
    // ボタン
    [0.62, 0.5, 0.38].forEach((fy, i) => {
      nfSphere(g, 'gingerIcing', 0.09, [0xe83a3a, 0x3a9a5a, 0xf2c14e][i], b.cx, b.bottom + b.h * fy, b.front + 0.02,
        [1, 1, 0.55], { roughness: 0.35 });
    });
    // にっこり口のアイシング
    nfTorus(g, 'gingerIcing', 0.09, 0.028, 0xfff6e8, b.cx, b.bottom + b.h * 0.76, b.front + 0.01,
      [0, 0, Math.PI], undefined, { roughness: 0.5 }, Math.PI);
    nfBox(g, 'gingerIcing', b.w * 0.5, 0.1, 0.05, 0xfff6e8, b.cx, b.bottom + b.h * 0.3, b.front + 0.01);
    nameFixSpots(g, b, 'gingerIcing', 0xfff6e8, 4, 0.028, 90, 0.35, 0.85);
    // 軍帽は実測寸法基準のこちらだけ(big側と二重にしない。2026/12/20)
    if (!ev) {
      nfCyl(g, 'generalCap', b.w * 0.18, b.w * 0.21, b.h * 0.08, 0x7a3a1e,
        b.cx, b.top - b.h * 0.03, b.cz - b.d * 0.05, [0.1, 0, 0.06]);
      nfBox(g, 'generalCapBrim', b.w * 0.38, 0.03, b.d * 0.2, 0x2a2a33,
        b.cx, b.top - b.h * 0.08, b.cz + b.d * 0.18, [0.12, 0, 0]);
    }
    nameFixGeneral(g, b, false, 0.55); // 大将軍でも前立てなし(2026/12/20) // 肩は頭の下(胴の上端)
  },
  // いか大将: 大将の帽子。深海は深海色
  91: (g, b, ev) => {
    if (ev) {
      nameFixDeepSea(g, b);
      // 2026/12/20: 本体側(models-food-monsters.ts)の明るさ補正が
      // 進化形にも乗るため、深海形が明るくなりすぎないよう少し戻す
      nameFixTint(g, [0.88, 0.92, 1.0]);
    }
    // 2026/12/19: 深海形の帽子が暗く沈んでいたため明るくした
    // 2026/12/20: 通常形の帽子も戦闘で暗く沈むためもう一段明るくした
    nfCyl(g, 'squidCap', b.w * 0.34, b.w * 0.42, 0.2, ev ? 0x2a5a96 : 0x35609c, b.cx, b.top - b.h * 0.06, b.cz,
      [0.12, 0, 0.08]);
    nfBox(g, 'squidCap', b.w * 0.62, 0.045, 0.26, ev ? 0x35609c : 0x2a4f82, b.cx, b.top - b.h * 0.15, b.cz + b.d * 0.34, [0.15, 0, 0]);
    nfSphere(g, 'squidCap', 0.06, 0xf2c14e, b.cx, b.top - b.h * 0.05, b.front - b.d * 0.1, [1, 1, 0.5],
      { metalness: 0.55, roughness: 0.3 });
    // 顔が後ろ姿に見えたため、既存の目の高さに頬と口を足して正面と読めるようにする
    [-1, 1].forEach((sgn) => {
      nfSphere(g, 'squidCheek', 0.06, 0xf28aa8, b.cx + sgn * b.w * 0.21,
        b.bottom + b.h * 0.3, b.front - b.d * 0.16, [1.15, 0.75, 0.4], { roughness: 0.6 });
    });
    nfTorus(g, 'squidMouth', 0.07, 0.022, 0x7a3a4a, b.cx, b.bottom + b.h * 0.3,
      b.front - b.d * 0.02, [0, 0, Math.PI], undefined, { roughness: 0.5 }, Math.PI);
  },
  // クラーケン大王: 深海形は深海色。王冠記号は付けない(下記)
  92: (g, b, ev) => {
    if (ev) {
      nameFixDeepSea(g, b);
      // 2026/12/19: 赤い体に深海色を重ねると黒く沈むため、深海形だけ
      // 明るさを持ち上げる(青寄りは維持。実測で暗い画素率を確認)
      // 2026/12/20: 本体側の明るさ補正を上げた分、深海形は少し戻す
      nameFixTint(g, [1.35, 1.28, 1.55], { emissive: 0x1a3a6e, emissiveIntensity: 0.55 }); // 2026/12/20: 深海でも顔が見える明るさへ
    }
    // 2026/12/20 監視係判断: 王冠は骨非追従の静的配置では頭頂中央に
    // 密着して読めず(触手で外接箱中心が頭からずれ、左寄り・浮き・
    // 頭に埋没して帯に見える)、記号最小限・読めない記号は残さない
    // 方針で外した。「大王」は名前・水盤・触手の圧で読ませる。
    // 装備「ウニの王冠」(固定ドロップ)は別物で変更なし。
  },
  // タコス/ブリトーファイター: 炎は炎
  93: (g, b, ev) => {
    if (!ev) return;
    nameFixTint(g, [1.15, 0.9, 0.75], { emissive: 0x662200, emissiveIntensity: 0.28 });
    nameFixFlames(g, b, 5);
  },
  // アレパ/まるパンファイター: 目覚めは目覚めた表情
  94: (g, b, ev) => { if (ev) nameFixAwake(g, b); },
  // バーガーファイター: 黄金は金色
  95: (g, b, ev) => { if (ev) nameFixGold(g, b); },
  // パンプキンナイト: 黄金は金色
  96: (g, b, ev) => { if (ev) nameFixGold(g, b, false); },
  // わたあめおばけ: 淡いピンクと棒。虹色は虹
  97: (g, b, ev) => {
    if (!ev) {
      nameFixTint(g, [1.0, 0.78, 0.88], { lerpTo: 0xf8b8d0, lerpAmt: 0.35 });
    } else {
      const cols = [0xe83a3a, 0xf28a26, 0xf7d23c, 0x4ac85a, 0x3a9ad8, 0x8a5ad8];
      cols.forEach((col, i) => {
        // 2026/12/20: 虹が頭上へ大きく突出していたため、体の幅内に収まる
        // 小さめ・細め・発光弱めにする(記号最小限・色は抑える)
        nfTorus(g, 'rainbowArc', Math.max(b.w, b.h) * (0.34 - i * 0.036), 0.022, col,
          b.cx, b.bottom + b.h * 0.58, b.cz - b.d * 0.35, undefined, undefined,
          { emissive: col, emissiveIntensity: 0.18, roughness: 0.6 }, Math.PI);
      });
      const rand = nameFixRand(97);
      cols.slice(0, 3).forEach((col) => {
        nfSphere(g, 'rainbowFluff', 0.07, col,
          b.cx + (rand() * 2 - 1) * b.w * 0.34, b.bottom + b.h * (0.62 + rand() * 0.24), b.front - b.d * 0.1,
          [1, 0.85, 0.7], { transparent: true, opacity: 0.9, roughness: 0.9 });
      });
    }
    // わたあめの棒(斜めに添える)
    // 2026/12/20: 棒は体を貫通させず、中心下に短く添える
    // 2026/12/20: 棒の下端が地面(bottom)より下へ刺さっていたため短くする
    nfCyl(g, 'cottonStick', 0.03, 0.04, b.h * 0.38, 0xf2e0c0,
      b.cx + b.w * 0.12, b.bottom + b.h * 0.24, b.cz - b.d * 0.2, [0, 0, 0.12]);
    // ふわふわの綿
    // 2026/12/19: 中心ずれ修正で体が中心に戻ると、綿が体の中に埋まって
    // 見えなくなったため、顔を避けて頭の周り・体の脇に置く
    const rand = nameFixRand(98);
    // 2026/12/20: 綿が頭上(top)を超えて切れていたため、体の内側へ収める
    const fluffSpots: Array<[number, number]> = [
      [-0.38, 0.88], [0.38, 0.9], [-0.44, 0.64], [0.44, 0.62], [-0.2, 0.94], [0.22, 0.95],
    ];
    fluffSpots.forEach(([fx, fy]) => {
      nfSphere(g, 'cottonFluff', 0.1 + rand() * 0.05, ev ? 0xfff0f6 : 0xfbd3e4,
        b.cx + fx * b.w, b.bottom + fy * b.h, b.front - b.d * 0.3,
        [1, 0.85, 0.85], { transparent: true, opacity: 0.92, roughness: 1 });
    });
  },
};

/** 精鋭カニ衛兵: 金の山形・星の勲章・羽飾り */
function nameFixElite(g: any, b: NameFixBox): void {
  // 2026/12/20: 金X格子(山形)・星・赤い棘は除去。精鋭は色の艶だけ。
  void b;
  nameFixTint(g, [1.12, 1.06, 0.95], { metalness: 0.25 });
}

/**
 * ENEMY_TYPES の生成関数を包んで、返ってきたモデルへ小修正を足す。
 * idx で引くため改名の影響を受けない。二重に包まない。
 */
function installNameFixModels(): void {
  const types: any[] = (typeof ENEMY_TYPES !== 'undefined' && Array.isArray(ENEMY_TYPES)) ? ENEMY_TYPES : [];
  types.forEach((t: any, idx: number) => {
    const fix = NAME_FIX_BY_IDX[idx];
    if (!fix || !t) return;
    const wrap = (key: 'build' | 'evolvedBuild', evolved: boolean) => {
      const original = t[key];
      if (typeof original !== 'function' || original.__nameFix) return;
      const wrapped = function (this: any, ...args: any[]) {
        const model = original.apply(this, args);
        try {
          const library = typeof isLibraryModel === 'function' && isLibraryModel(model);
          if (model && model.isObject3D && !library) fix(model, nameFixBox(model), evolved);
        } catch (_e) { /* 装飾に失敗しても元のモデルで続ける */ }
        return model;
      };
      (wrapped as any).__nameFix = idx;
      t[key] = wrapped;
    };
    wrap('build', false);
    wrap('evolvedBuild', true);
  });
}

(window as any).NAME_FIX_BY_IDX = NAME_FIX_BY_IDX;
(window as any).installNameFixModels = installNameFixModels;
(window as any).nameFixBox = nameFixBox;
installNameFixModels();
