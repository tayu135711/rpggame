/* =========================================================
   【重要・非推奨 / 分割前アーカイブ】
   このファイル (models.js) は 2026/08/11 に分割された旧ファイルです。
   現在 index.html で読み込まれているのは以下の分割ファイル群です：
     - models-common.js      (共通ジオメトリ・素材)
     - models-trainer.js     (主人公・NPC・タケオ等)
     - models-scenery.js     (岩・木・宝箱・松明等の背景)
     - models-stage1.js 〜 models-stage12.js (各ステージのモンスター・ボス)
     - models-enemy-types.js (ENEMY_TYPES配列・進化定義)
   機能追加や修正は上記分割先ファイルを編集してください。
========================================================= */

/* ---------------------------------------------------------
   ユーティリティ: 岩・宝箱
--------------------------------------------------------- */

/** 装飾用の岩を生成して返す */
function makeRock(x, z) {
  const rock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.6 + Math.random() * 0.4, 0),
    new THREE.MeshStandardMaterial({ color: 0x8a8378, flatShading: true })
  );
  rock.position.set(x, 0.4, z);
  rock.castShadow = true;
  return rock;
}

/** 装飾用の木を生成して返す (2026/07/25 追加: ステージ2「森」テーマ用) */
function makeTree(x, z) {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3420, flatShading: true, roughness: 0.9 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.1, 7), trunkMat);
  trunk.position.y = 0.55;
  trunk.castShadow = true;
  g.add(trunk);

  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6b2f, flatShading: true, roughness: 0.85 });
  const leafColors = [0x2f6b2f, 0x387a38, 0x275c27];
  for (let i = 0; i < 3; i++) {
    const s = 0.55 - i * 0.1;
    const leaf = new THREE.Mesh(
      new THREE.ConeGeometry(0.55 - i * 0.12, 0.7, 8),
      new THREE.MeshStandardMaterial({ color: leafColors[i % leafColors.length], flatShading: true, roughness: 0.85 })
    );
    leaf.position.y = 1.15 + i * 0.45;
    leaf.castShadow = true;
    g.add(leaf);
  }

  g.position.set(x, 0, z);
  const scale = 0.9 + Math.random() * 0.4;
  g.scale.set(scale, scale, scale);
  g.rotation.y = Math.random() * Math.PI * 2;
  return g;
}

/** 装飾用のヤシの木を生成して返す (2026/07/28 追加: ステージ3「フルーツパーラーのしま」用) */
function makePalmTree(x, z) {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0xa88450, flatShading: true, roughness: 0.85 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.18, 1.7, 6), trunkMat);
  trunk.position.y = 0.85;
  trunk.rotation.z = 0.08;
  trunk.castShadow = true;
  g.add(trunk);

  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f8a4a, flatShading: true, roughness: 0.8, side: THREE.DoubleSide });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const leaf  = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.95, 4), leafMat);
    leaf.position.set(Math.cos(angle) * 0.15, 1.75, Math.sin(angle) * 0.15);
    leaf.rotation.x = Math.PI / 2 - 0.5;
    leaf.rotation.z = -angle;
    g.add(leaf);
  }

  // ココナッツの実
  const coconutMat = new THREE.MeshStandardMaterial({ color: 0x5a3c1e, flatShading: true });
  for (let i = 0; i < 3; i++) {
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), coconutMat);
    const angle = (i / 3) * Math.PI * 2;
    nut.position.set(Math.cos(angle) * 0.16, 1.6, Math.sin(angle) * 0.16);
    g.add(nut);
  }

  g.position.set(x, 0, z);
  const scale = 0.9 + Math.random() * 0.4;
  g.scale.set(scale, scale, scale);
  g.rotation.y = Math.random() * Math.PI * 2;
  return g;
}

/**
 * 海面に浮かぶ岩礁を生成して返す (2026/07/28 追加: ステージ4「カニ軍団のしま」用)
 * 当たり判定つきの障害物として obstacles 配列に登録して使うことを想定。
 */
function makeReefRock(x, z) {
  const g = new THREE.Group();
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x5a6a68, flatShading: true, roughness: 0.9 });
  const rockCount = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < rockCount; i++) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.35 + Math.random() * 0.35, 0), rockMat);
    rock.position.set((Math.random() - 0.5) * 0.6, 0.15 + Math.random() * 0.15, (Math.random() - 0.5) * 0.6);
    rock.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    rock.castShadow = true;
    g.add(rock);
  }
  // 海藻(緑のとげとげ)を少し生やす
  const seaweedMat = new THREE.MeshStandardMaterial({ color: 0x3f8a5a, flatShading: true });
  for (let i = 0; i < 3; i++) {
    const weed = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 4), seaweedMat);
    const angle = Math.random() * Math.PI * 2;
    weed.position.set(Math.cos(angle) * 0.4, 0.1, Math.sin(angle) * 0.4);
    weed.rotation.z = (Math.random() - 0.5) * 0.6;
    g.add(weed);
  }
  g.position.set(x, 0, z);
  return g;
}

/**
 * イカダの見た目モデルを生成して返す (2026/07/28 追加: ステージ4「カニ軍団のしま」用)
 * プレイヤー/パーティの足元に重ねて表示し、海の上を移動している見た目にする。
 */
function buildRaft() {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x9a6a3a, flatShading: true, roughness: 0.8 });
  for (let i = 0; i < 5; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.3, 8), woodMat);
    log.rotation.z = Math.PI / 2;
    log.position.set(0, 0.02, -0.5 + i * 0.25);
    log.castShadow = true;
    g.add(log);
  }
  // 縛っているロープ(前後2本)
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x6a4a28, flatShading: true });
  [-0.5, 0.5].forEach(zOff => {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.35, 6), ropeMat);
    rope.rotation.x = Math.PI / 2;
    rope.position.set(0, 0.09, zOff);
    g.add(rope);
  });
  return g;
}
function buildChest() {
  const g       = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2a, flatShading: true });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xd9a13c, flatShading: true });

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 0.92), woodMat);
  base.position.y = 0.4; base.castShadow = true;
  g.add(base);

  const band1 = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.12, 1.0), trimMat);
  band1.position.y = 0.4;
  g.add(band1);

  // ふた: 奥側(-z)のちょうつがいを軸に開閉できるよう、専用のヒンジグループでラップする
  // (2026/07/26 追加: 開封モーション用。g.userData.lidHingeを回転させると蓋が開く)
  const lidHinge = new THREE.Group();
  lidHinge.position.set(0, 0.8, -0.48);
  g.add(lidHinge);

  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.44, 0.96), woodMat);
  lid.position.set(0, 0.22, 0.48);
  lid.castShadow = true;
  lidHinge.add(lid);

  const band2 = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.12, 1.0), trimMat);
  band2.position.set(0, 0.22, 0.48);
  lidHinge.add(band2);

  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.12), trimMat);
  lock.position.set(0, -0.1, 0.98);
  lidHinge.add(lock);

  // 宝石飾り
  const gemMat = new THREE.MeshBasicMaterial({ color: 0x4adfff });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), gemMat);
  gem.position.set(0, -0.1, 1.0);
  lidHinge.add(gem);

  // 金色の角鉄 (本体側)
  [[-0.68, -0.45], [0.68, -0.45], [-0.68, 0.45], [0.68, 0.45]].forEach(([bx, bz]) => {
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.88, 0.14), trimMat);
    corner.position.set(bx, 0.44, bz);
    g.add(corner);
  });

  g.userData.lidHinge = lidHinge;

  return g;
}

/** 回復地点(いやしのいずみ)メッシュを生成して返す。中央の水晶+浮遊する光の粒で回復スポットとわかるようにする */
function buildHealSpring() {
  const g = new THREE.Group();

  const basinMat = new THREE.MeshStandardMaterial({ color: 0x9a8a6a, flatShading: true, roughness: 1 });
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.16, 12), basinMat);
  basin.position.y = 0.08;
  g.add(basin);

  const waterMat = new THREE.MeshStandardMaterial({ color: 0x6fe0d0, transparent: true, opacity: 0.85, roughness: 0.2 });
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 12), waterMat);
  water.position.y = 0.17;
  g.add(water);

  const crystalMat = new THREE.MeshBasicMaterial({ color: 0xb0fff0 });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), crystalMat);
  crystal.position.y = 0.5;
  g.add(crystal);

  const glowLight = new THREE.PointLight(0x7fffe0, 1.0, 4.5, 2);
  glowLight.position.y = 0.55;
  g.add(glowLight);

  // 周囲を漂う光の粒(回復スポットの目印。ふわふわアニメーションさせる)
  const motes = [];
  for (let i = 0; i < 5; i++) {
    const mote = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xe0fff8 })
    );
    const angle = (i / 5) * Math.PI * 2;
    mote.position.set(Math.cos(angle) * 0.55, 0.35 + Math.random() * 0.3, Math.sin(angle) * 0.55);
    g.add(mote);
    motes.push(mote);
  }

  g.userData.crystal = crystal;
  g.userData.motes    = motes;
  g.userData.light    = glowLight;
  g.userData.phase    = Math.random() * Math.PI * 2;

  return g;
}

/* ---------------------------------------------------------
   ヤシの木 (島マップ用)
--------------------------------------------------------- */
function buildPalmTree(x, z, scale) {
  const g      = new THREE.Group();
  const trunk  = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.14, 1.8, 6),
    new THREE.MeshStandardMaterial({ color: 0x9a7a4a })
  );
  trunk.position.y = 0.9;
  trunk.rotation.z = 0.12;
  g.add(trunk);

  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3fae4f, flatShading: true });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const leaf  = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.0, 4), leafMat);
    leaf.position.set(Math.cos(angle) * 0.32, 1.85, Math.sin(angle) * 0.32);
    leaf.rotation.x = Math.PI / 2.2;
    leaf.rotation.y = angle;
    g.add(leaf);
  }

  const coconut = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 6, 6),
    new THREE.MeshStandardMaterial({ color: 0x5a3a20 })
  );
  coconut.position.y = 1.72;
  g.add(coconut);

  g.position.set(x, 0, z);
  g.scale.set(scale, scale, scale);
  return g;
}

/* ---------------------------------------------------------
   トレーナー (プレイヤー・島プレイヤー共用)
--------------------------------------------------------- */
/**
 * 主人公(トレーナー)モデル。
 * (2026/07/28 修正: 「もっとかわいく」との要望を受けて、頭でっかちの
 *  ちび体型+大きなキラキラ目+ほっぺの赤みに全面リデザイン。
 *  帽子・ジャケット・リュックの色は変えず、シルエットの見分けは維持した)
 */

/**
 * 既存のグループ(player本体などpositionを保ちたいオブジェクト)の中身を、
 * 新しく組み立てたトレーナーモデルの見た目に丸ごと差し替える。
 * (2026/08/06 追加: 服の装備/解除でフィールド上の裸⇔着用を即時反映するため)
 * @param {THREE.Group} targetGroup 位置・回転・スケールを保ったまま中身だけ入れ替えたいグループ
 * @param {object} fighter TRAINERフィギュア(equipsを参照する)
 */
function rebuildTrainerVisual(targetGroup, fighter) {
  while (targetGroup.children.length) {
    const child = targetGroup.children.pop();
    targetGroup.remove(child);
    child.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
    });
  }
  const fresh = buildTrainerModel({ clothed: !!(fighter && fighter.equips && fighter.equips['服']) });
  if (typeof attachEquipmentVisuals === 'function' && fighter) attachEquipmentVisuals(fresh, fighter);
  while (fresh.children.length) {
    targetGroup.add(fresh.children[0]);
  }
  targetGroup.userData = fresh.userData;
}

/**
 * @param {{ clothed?: boolean }} [opts] clothed=false で「服(スキン)」未装備の裸(上半身裸)状態にする
 *        (2026/08/06 追加: プレイヤーは服スロットが空のときは裸で表示する)
 */
function buildTrainerModel(opts) {
  const clothed   = !opts || opts.clothed !== false;
  const g      = new THREE.Group();
  const skin      = new THREE.MeshStandardMaterial({ color: 0xffd9b0, flatShading: true, roughness: 0.75 });
  const jacket    = clothed ? new THREE.MeshStandardMaterial({ color: 0x2f6fd0, flatShading: true, roughness: 0.55 }) : skin;
  const jacketAlt = clothed ? new THREE.MeshStandardMaterial({ color: 0x1e4f9c, flatShading: true, roughness: 0.6 }) : skin; // 濃色の切り替え(袖口・裾)
  const cuffMat   = clothed ? new THREE.MeshStandardMaterial({ color: 0xfff6e0, flatShading: true, roughness: 0.5 }) : skin; // 袖口・襟の差し色
  const pants     = new THREE.MeshStandardMaterial({ color: 0x3a3a4a, flatShading: true, roughness: 0.7 });
  const shoeMat   = new THREE.MeshStandardMaterial({ color: 0xe8622c, flatShading: true, roughness: 0.5 });
  const soleMat   = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, flatShading: true, roughness: 0.9 });
  const capMat    = new THREE.MeshStandardMaterial({ color: 0xd03030, flatShading: true, roughness: 0.5 });
  const capBrimMat= new THREE.MeshStandardMaterial({ color: 0x9c1f1f, flatShading: true, roughness: 0.55 });
  const hairMat   = new THREE.MeshStandardMaterial({ color: 0x5a3a26, flatShading: true, roughness: 0.7 });
  const beltMat   = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, flatShading: true, roughness: 0.6 });
  const buckleMat = new THREE.MeshStandardMaterial({ color: 0xe0b23a, flatShading: true, metalness: 0.35, roughness: 0.35 });
  const blush     = new THREE.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.8 });

  // 短い脚 (ちび体型)
  const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 8), pants);
  legL.position.set(-0.15, 0.2, 0); legL.castShadow = true;
  g.add(legL);
  const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 8), pants);
  legR.position.set(0.15, 0.2, 0); legR.castShadow = true;
  g.add(legR);

  // 靴 (パンツと色を分けて足元にメリハりをつける)
  [legL, legR].forEach(leg => {
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.22), shoeMat);
    shoe.position.set(0, -0.18, 0.04); shoe.castShadow = true;
    leg.add(shoe);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.035, 0.23), soleMat);
    sole.position.set(0, -0.24, 0.04);
    leg.add(sole);
  });

  // 胴体 (頭でっかちにするため一回り小さく)
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.5, 10), clothed ? jacket : skin);
  torso.position.y = 0.62; torso.castShadow = true;
  g.add(torso);

  // ジャケットの付帯パーツ(ヨーク・裾バンド・ジッパー・襟)は「服」を
  // 装備しているときだけ足す。未装備なら上半身は裸のシルエットのままにする。
  // (2026/08/06 追加: 服スロットが空のときは裸で表示する)
  if (clothed) {
    // 肩まわりの切り替え(濃色ヨーク) — 背面から見たときに一番目立つ場所なので、
    // 単色の胴体にならないようここで色を割る (2026/08/06 追加: 背面がのっぺりする問題への対応)
    const yoke = new THREE.Mesh(new THREE.CylinderGeometry(0.375, 0.365, 0.08, 10), jacketAlt);
    yoke.position.y = 0.84; yoke.castShadow = true;
    g.add(yoke);

    // 裾の切り替え(濃色バンド)でジャケットに厚みを出す
    const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.425, 0.44, 0.09, 10), jacketAlt);
    hem.position.y = 0.4; hem.castShadow = true;
    g.add(hem);

    // ジッパー(中央の縦ライン)
    const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.42, 0.02), jacketAlt);
    zipper.position.set(0, 0.62, 0.395);
    g.add(zipper);

    // 襟 (前後どちらから見ても途切れて見えないよう全周リングにする)
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.032, 6, 16), cuffMat);
    collar.position.set(0, 0.87, 0);
    collar.rotation.x = Math.PI / 2;
    g.add(collar);
  }

  // ベルト (裸のときも下着代わりのウエストバンドとして残す。最低限の装いは維持する)
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.05, 10), beltMat);
  belt.position.y = 0.37;
  g.add(belt);
  if (clothed) {
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.03), buckleMat);
    buckle.position.set(0, 0.37, 0.43);
    g.add(buckle);
  }

  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.42, 8), clothed ? jacket : skin);
  armL.position.set(-0.42, 0.66, 0); armL.rotation.z = 0.18; armL.castShadow = true;
  g.add(armL);
  if (clothed) {
    const cuffL = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.022, 6, 10), cuffMat);
    cuffL.position.set(0, -0.19, 0); cuffL.rotation.x = Math.PI / 2;
    armL.add(cuffL);
  }
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), skin);
  handL.position.set(0, -0.24, 0); // 腕ローカル座標
  armL.add(handL);
  const thumbL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), skin);
  thumbL.position.set(0.09, 0.02, 0.05);
  handL.add(thumbL);

  const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.42, 8), clothed ? jacket : skin);
  armR.position.set(0.42, 0.66, 0); armR.rotation.z = -0.18; armR.castShadow = true;
  g.add(armR);
  if (clothed) {
    const cuffR = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.022, 6, 10), cuffMat);
    cuffR.position.set(0, -0.19, 0); cuffR.rotation.x = Math.PI / 2;
    armR.add(cuffR);
  }
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), skin);
  handR.position.set(0, -0.24, 0); // 腕ローカル座標
  armR.add(handR);
  const thumbR = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), skin);
  thumbR.position.set(-0.09, 0.02, 0.05);
  handR.add(thumbR);

  // リュック(ベルトとハイライトで立体感アップ)
  const pack = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.36, 0.2),
    new THREE.MeshStandardMaterial({ color: 0xffcd3c, flatShading: true, roughness: 0.55 })
  );
  pack.position.set(0, 0.64, -0.28); pack.castShadow = true;
  g.add(pack);
  const packPocket = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.14, 0.04),
    new THREE.MeshStandardMaterial({ color: 0xe0a83a, flatShading: true, roughness: 0.6 })
  );
  packPocket.position.set(0, 0.56, -0.39);
  g.add(packPocket);
  [-0.11, 0.11].forEach(sx => {
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 6), jacketAlt);
    strap.position.set(sx, 0.72, -0.06); strap.rotation.x = 0.35;
    g.add(strap);
  });

  // 頭 (主役。胴体よりひとまわり大きくして頭でっかちに)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.44, 16, 14), skin);
  head.position.y = 1.14; head.castShadow = true;
  g.add(head);

  // 後頭部〜サイドの髪 (2026/08/06 追加: バトルでは味方は背中向きで表示されるため、
  // 顔の正面だけ作り込んでも背面が肌色の丸のままで「のっぺり」して見えていた。
  // 顔の部分(正面フチ)だけ避けて、側面〜後頭部をまるごと髪でおおう)
  const hairShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.445, 16, 10, Math.PI / 2 + 0.85, Math.PI * 2 - 1.7, 0.82, 1.35),
    hairMat
  );
  hairShell.position.y = 1.14; hairShell.castShadow = true;
  g.add(hairShell);

  // 襟足の房(輪郭にギザギザを足して髪の毛らしさを出す)
  for (let i = -2; i <= 2; i++) {
    const ang = Math.PI / 2 + 1.0 + (i + 2) * ((Math.PI * 2 - 2.0) / 4);
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.09, 6), hairMat);
    tuft.position.set(Math.cos(ang) * 0.43, 0.87, Math.sin(ang) * 0.43);
    tuft.rotation.x = Math.PI;
    g.add(tuft);
  }

  // つむじの跳ねっ毛(帽子の後ろから覗く一本、後ろ姿のアクセントに)
  const ahoge = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.24, 6), hairMat);
  ahoge.position.set(0, 1.84, -0.1);
  ahoge.rotation.x = -0.4;
  g.add(ahoge);

  // 前髪(帽子の下からのぞかせて、頭の丸さだけで終わらせない)
  const bangMat = hairMat;
  for (let i = -2; i <= 2; i++) {
    const bang = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.09, 6), bangMat);
    bang.position.set(i * 0.075, 1.3 - Math.abs(i) * 0.02, 0.36 + Math.abs(i) * 0.008);
    bang.rotation.x = 0.5;
    bang.rotation.z = i * -0.08;
    g.add(bang);
  }

  // ほっぺの赤み
  [-0.29, 0.29].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.085, 12), blush);
    cheek.position.set(ex, 1.08, 0.355);
    cheek.rotation.y = ex < 0 ? -0.55 : 0.55;
    g.add(cheek);
  });

  // 目 (大きなキラキラ目+ハイライト2つ)
  const eyeMat       = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.16, 0.16].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), eyeMat);
    eye.position.set(ex, 1.12, 0.42);
    g.add(eye);
    const hl1 = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), highlightMat);
    hl1.position.set(ex + 0.024, 1.15, 0.48);
    g.add(hl1);
    const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), highlightMat);
    hl2.position.set(ex - 0.02, 1.09, 0.48);
    g.add(hl2);
  });

  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.05, 0.013, 6, 10, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x8a4a3a })
  );
  mouth.position.set(0, 1.0, 0.44);
  mouth.rotation.x = Math.PI;
  g.add(mouth);

  const capTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.4, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    capMat
  );
  capTop.position.y = 1.42; capTop.castShadow = true;
  g.add(capTop);

  // 帽子の切り替えパネル(単色の丸みだけでなく面の分割感を出す)
  const capPanel = new THREE.Mesh(
    new THREE.SphereGeometry(0.405, 10, 6, -0.5, 1.0, 0, Math.PI * 0.4),
    capBrimMat
  );
  capPanel.position.y = 1.42;
  g.add(capPanel);

  const capButton = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), capBrimMat);
  capButton.position.set(0, 1.72, 0);
  g.add(capButton);

  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 16), capBrimMat);
  brim.position.set(0, 1.44, 0.14); brim.castShadow = true;
  g.add(brim);

  // ウォークアニメ用に参照を保存
  g.userData.legL      = legL;
  g.userData.legR      = legR;
  g.userData.armL      = armL;
  g.userData.armR      = armR;
  g.userData.walkPhase = 0;

  return g;
}

/**
 * タケオさん (島の案内役NPC。2026/07/26 追加)
 * 将来ボスになる予定なので、釣り竿と細めの目でさりげなく伏線を仕込んでいる。
 */
/**
 * 村人NPC (2026/08/05 追加、試作)
 * buildTakeoNPC()と同じ作り方を踏襲した、心配顔の老人。
 * ステージ1(ケーキのしま)の入口付近に配置し、そのステージの背景ストーリーを語らせる。
 */
function buildVillagerNPC() {
  const g = new THREE.Group();
  const skin  = new THREE.MeshStandardMaterial({ color: 0xd8b088, flatShading: true });
  const robe  = new THREE.MeshStandardMaterial({ color: 0x7a8f6a, flatShading: true }); // 落ち着いた緑の衣
  const trim  = new THREE.MeshStandardMaterial({ color: 0xe8d29a, flatShading: true });

  const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.42, 8), robe);
  legL.position.set(-0.15, 0.21, 0); legL.castShadow = true;
  g.add(legL);
  const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.42, 8), robe);
  legR.position.set(0.15, 0.21, 0); legR.castShadow = true;
  g.add(legR);

  // 少し前かがみの衣(裾広がりのローブ)
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.55, 0.75, 10), robe);
  torso.position.y = 0.82; torso.rotation.x = 0.08; torso.castShadow = true;
  g.add(torso);

  const trimBand = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.03, 6, 16), trim);
  trimBand.position.y = 1.15;
  trimBand.rotation.x = Math.PI / 2;
  g.add(trimBand);

  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.5, 8), skin);
  armL.position.set(-0.46, 0.85, 0.05); armL.rotation.z = 0.35; armL.castShadow = true;
  g.add(armL);
  const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.5, 8), skin);
  armR.position.set(0.46, 0.85, 0.05); armR.rotation.z = -0.35; armR.castShadow = true;
  g.add(armR);

  // 杖(不安げに支えにしている)
  const cane = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 6),
    new THREE.MeshStandardMaterial({ color: 0x6a4a2a, flatShading: true }));
  cane.position.set(0.55, 0.45, 0.15);
  g.add(cane);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12), skin);
  head.position.y = 1.42; head.castShadow = true;
  g.add(head);

  // ハの字眉(心配顔)
  const browMat = new THREE.MeshStandardMaterial({ color: 0xd8d8d8 }); // 白髪の眉
  [-0.13, 0.13].forEach((ex, i) => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.04), browMat);
    brow.position.set(ex, 1.52, 0.28);
    brow.rotation.z = i === 0 ? -0.3 : 0.3; // ハの字
    g.add(brow);
  });

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  [-0.12, 0.12].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), eyeMat);
    eye.position.set(ex, 1.44, 0.31);
    g.add(eye);
  });

  // 白いひげ
  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 8),
    new THREE.MeshStandardMaterial({ color: 0xf0f0f0, flatShading: true }));
  beard.position.set(0, 1.22, 0.2);
  beard.rotation.x = 0.3;
  g.add(beard);

  // への字口(心配顔)
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.05, 0.012, 6, 10, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x8a5a4a })
  );
  mouth.position.set(0, 1.33, 0.3);
  g.add(mouth);

  // 頭巾
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.37, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), robe);
  hood.position.y = 1.48;
  g.add(hood);

  g.userData.legL = legL;
  g.userData.legR = legR;
  return g;
}

function buildTakeoNPC() {
  const g = new THREE.Group();
  const skin  = new THREE.MeshStandardMaterial({ color: 0xc9895a, flatShading: true });
  const vest  = new THREE.MeshStandardMaterial({ color: 0xd9722c, flatShading: true });
  const pants = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, flatShading: true });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0xe8d29a, flatShading: true });

  const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.5, 8), pants);
  legL.position.set(-0.17, 0.25, 0); legL.castShadow = true;
  g.add(legL);
  const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.5, 8), pants);
  legR.position.set(0.17, 0.25, 0); legR.castShadow = true;
  g.add(legR);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.5, 0.7, 10), skin);
  torso.position.y = 0.88; torso.castShadow = true;
  g.add(torso);

  // はっぴ風のベスト
  const vestMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.52, 0.72, 10, 1, true, -Math.PI * 0.35, Math.PI * 1.7),
    vest
  );
  vestMesh.position.y = 0.88;
  g.add(vestMesh);

  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.58, 8), skin);
  armL.position.set(-0.52, 0.88, 0); armL.rotation.z = 0.2; armL.castShadow = true;
  g.add(armL);
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), skin);
  handL.position.set(0, -0.33, 0);
  armL.add(handL);

  const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.58, 8), skin);
  armR.position.set(0.52, 0.88, 0); armR.rotation.z = -0.2; armR.castShadow = true;
  g.add(armR);
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), skin);
  handR.position.set(0, -0.33, 0);
  armR.add(handR);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.37, 14, 12), skin);
  head.position.y = 1.5; head.castShadow = true;
  g.add(head);

  // 太い眉 (意志の強そうな表情)
  const browMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a });
  [-0.14, 0.14].forEach((ex, i) => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.04), browMat);
    brow.position.set(ex, 1.6, 0.32);
    brow.rotation.z = i === 0 ? 0.15 : -0.15;
    g.add(brow);
  });

  // 目 (少し細め = どこか含みのある表情。伏線)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  [-0.13, 0.13].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), eyeMat);
    eye.scale.set(1, 0.65, 1);
    eye.position.set(ex, 1.53, 0.34);
    g.add(eye);
  });

  // 口ひげ
  const mustache = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.045, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x3a2a1a })
  );
  mustache.position.set(0, 1.42, 0.35);
  g.add(mustache);

  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.06, 0.014, 6, 10, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x8a4a3a })
  );
  mouth.position.set(0, 1.37, 0.34);
  mouth.rotation.x = Math.PI;
  g.add(mouth);

  // 麦わら帽子
  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 16), hatMat);
  hatBrim.position.y = 1.78;
  g.add(hatBrim);
  const hatTop = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.28, 12), hatMat);
  hatTop.position.y = 1.94;
  g.add(hatTop);
  const hatBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.025, 6, 16),
    new THREE.MeshStandardMaterial({ color: 0x8a2020 })
  );
  hatBand.rotation.x = Math.PI / 2;
  hatBand.position.y = 1.82;
  g.add(hatBand);

  // 釣り竿 (さりげない伏線。後にボス化したときの武器モチーフにする想定)
  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.03, 1.6, 6),
    new THREE.MeshStandardMaterial({ color: 0x6a4a2a })
  );
  rod.position.set(-0.3, 1.3, -0.35);
  rod.rotation.set(-0.15, 0, 0.5);
  g.add(rod);
  const rodLine = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.008, 0.9, 4),
    new THREE.MeshBasicMaterial({ color: 0xd8d8d8 })
  );
  rodLine.position.set(-0.7, 0.9, -0.55);
  rodLine.rotation.z = 0.5;
  g.add(rodLine);

  // ウォークアニメ用に参照を保存 (今は待機のみだが、将来歩かせる場合にも使えるように)
  g.userData.legL      = legL;
  g.userData.legR      = legR;
  g.userData.armL      = armL;
  g.userData.armR      = armR;
  g.userData.walkPhase = 0;

  return g;
}

/**
 * スイートポテト (どうぐやの売り子NPC。2026/07/27 追加。今後の重要人物候補なので
 * 最上級にかわいいデザインにしている: 頭でっかちのちび体型・大きなキラキラ目・
 * 赤いほっぺ・リボン付き)
 * さつまいもモチーフ: 紫の丸っこい胴体+葉っぱの髪+前掛け。
 * どうぐや画面遷移でカウンターの奥に立たせて使う。
 */
function buildSweetPotatoNPC() {
  const g = new THREE.Group();
  const skin   = new THREE.MeshStandardMaterial({ color: 0x9a5cae, flatShading: true }); // さつまいもの皮 (少し明るめの紫)
  const belly  = new THREE.MeshStandardMaterial({ color: 0xffe3ae, flatShading: true }); // 中の黄色い部分(お腹)
  const blush  = new THREE.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.85 }); // ほっぺの赤み
  const leaf   = new THREE.MeshStandardMaterial({ color: 0x6fc95a, flatShading: true }); // 葉っぱ
  const apron  = new THREE.MeshStandardMaterial({ color: 0xfff6e6, flatShading: true });
  const ribbon = new THREE.MeshStandardMaterial({ color: 0xe8506a, flatShading: true });

  // 胴体 (ちび体型: 頭でっかちにするため小さめの丸い胴体にする)
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 12), skin);
  torso.scale.set(1, 0.92, 0.95);
  torso.position.y = 0.42; torso.castShadow = true;
  g.add(torso);

  // 前掛け (売り子らしさ)
  const apronMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.27, 0.4, 10, 1, true, -Math.PI * 0.4, Math.PI * 0.8),
    apron
  );
  apronMesh.position.set(0, 0.36, 0.03);
  g.add(apronMesh);

  // お腹の黄色いのぞき (さつまいもを切った断面のイメージ)
  const bellyPatch = new THREE.Mesh(new THREE.CircleGeometry(0.1, 12), belly);
  bellyPatch.position.set(0, 0.5, 0.29);
  g.add(bellyPatch);

  // 短い手足 (ちびキャラなのでごく短く)
  const legL = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), skin);
  legL.position.set(-0.15, 0.1, 0.04); g.add(legL);
  const legR = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), skin);
  legR.position.set(0.15, 0.1, 0.04); g.add(legR);

  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 8), skin);
  armL.position.set(-0.33, 0.46, 0); armL.rotation.z = 0.4; armL.castShadow = true;
  g.add(armL);
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), skin);
  handL.position.set(0, -0.17, 0);
  armL.add(handL);

  const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 8), skin);
  armR.position.set(0.33, 0.46, 0); armR.rotation.z = -0.4; armR.castShadow = true;
  g.add(armR);
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), skin);
  handR.position.set(0, -0.17, 0);
  armR.add(handR);

  // 頭 (ちび体型の主役。胴体よりひとまわり以上大きくして「頭でっかち」に)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 14), skin);
  head.position.y = 1.02; head.castShadow = true;
  g.add(head);

  // ほっぺの赤み (かわいさの決め手。半透明のピンクを頬に重ねる)
  [-0.3, 0.3].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.09, 12), blush);
    cheek.position.set(ex, 0.95, 0.375);
    cheek.rotation.y = ex < 0 ? -0.55 : 0.55;
    g.add(cheek);
  });

  // 目 (大きくまん丸のキラキラ目 + ハイライトで一番かわいいレベルに)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a1a2a });
  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.17, 0.17].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), eyeMat);
    eye.position.set(ex, 1.0, 0.4);
    g.add(eye);
    const hl1 = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), highlightMat);
    hl1.position.set(ex + 0.025, 1.03, 0.46);
    g.add(hl1);
    const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 6), highlightMat);
    hl2.position.set(ex - 0.02, 0.97, 0.46);
    g.add(hl2);
  });

  // 口 (小さくにっこり)
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.04, 0.011, 6, 10, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x8a4a3a })
  );
  mouth.position.set(0, 0.89, 0.42);
  mouth.rotation.x = Math.PI;
  g.add(mouth);

  // 葉っぱの髪 (頭のてっぺんから3枚。かわいく小さめに)
  [-0.16, 0, 0.16].forEach((ex, i) => {
    const leafMesh = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 6), leaf);
    leafMesh.position.set(ex, 1.36 + (i === 1 ? 0.03 : 0), 0.05);
    leafMesh.rotation.z = ex * -1.0;
    leafMesh.rotation.x = -0.2;
    g.add(leafMesh);
  });

  // リボン (葉っぱの根元。重要キャラらしいワンポイント)
  const ribbonCenter = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), ribbon);
  ribbonCenter.position.set(-0.22, 1.28, 0.16);
  g.add(ribbonCenter);
  [-1, 1].forEach(side => {
    const wing = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.1, 6), ribbon);
    wing.position.set(-0.22 + side * 0.08, 1.28, 0.16);
    wing.rotation.z = side * 1.0;
    g.add(wing);
  });

  g.userData.legL      = legL;
  g.userData.legR      = legR;
  g.userData.armL      = armL;
  g.userData.armR      = armR;
  g.userData.walkPhase = 0;

  return g;
}

/**
 * イカ商人 (2026/08/02 追加。ダイヤショップの売り子NPC)
 * buildSweetPotatoNPC()と同じ「ちび体型」の作り方を踏襲しつつ、イカらしい縦長の外套膜(マント)と
 * ヒレ・触腕で構成する。island.jsのupdateSquidMerchantIdle()がuserData.legL/legRを揺らして使う。
 */
function buildSquidMerchantNPC() {
  const g = new THREE.Group();
  const skin    = new THREE.MeshStandardMaterial({ color: 0xd87fd0, flatShading: true }); // 外套膜(桃紫)
  const skinDk  = new THREE.MeshStandardMaterial({ color: 0xb85fc0, flatShading: true }); // 触腕(少し濃いめ)
  const blush   = new THREE.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.85 });
  const bandana = new THREE.MeshStandardMaterial({ color: 0x3a6ab8, flatShading: true }); // 売り子らしいバンダナ
  const eyeMat       = new THREE.MeshBasicMaterial({ color: 0x2a1a2a });
  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  // 外套膜(イカの胴体+頭を兼ねる、縦長の卵型)
  const mantle = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 14), skin);
  mantle.scale.set(1, 1.25, 0.95);
  mantle.position.y = 0.95;
  mantle.castShadow = true;
  g.add(mantle);

  // 三角のヒレ(左右)
  [-1, 1].forEach(side => {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 4), skin);
    fin.position.set(side * 0.4, 1.15, 0);
    fin.rotation.z = side * 1.1;
    fin.rotation.y = Math.PI / 4;
    g.add(fin);
  });

  // バンダナ(売り子らしさのワンポイント)
  const bandanaMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.43, 0.43, 0.14, 14, 1, true, -Math.PI * 0.15, Math.PI * 1.3),
    bandana
  );
  bandanaMesh.position.set(0, 1.28, 0);
  g.add(bandanaMesh);

  // 目 (大きくまん丸のキラキラ目)
  [-0.16, 0.16].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), eyeMat);
    eye.position.set(ex, 1.0, 0.36);
    g.add(eye);
    const hl1 = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), highlightMat);
    hl1.position.set(ex + 0.03, 1.03, 0.44);
    g.add(hl1);
  });

  // ほっぺの赤み
  [-0.28, 0.28].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.08, 12), blush);
    cheek.position.set(ex, 0.9, 0.36);
    cheek.rotation.y = ex < 0 ? -0.5 : 0.5;
    g.add(cheek);
  });

  // 口 (小さくにっこり)
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.045, 0.012, 6, 10, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x6a3a5a })
  );
  mouth.position.set(0, 0.83, 0.4);
  mouth.rotation.x = Math.PI;
  g.add(mouth);

  // 触腕(8本のうち代表6本。正面2本(legL/legR)はアイドルアニメで揺らす用に少し太めに)
  const legL2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 0.5, 6), skinDk);
  legL2.position.set(-0.18, 0.35, 0.08);
  legL2.rotation.z = 0.15;
  g.add(legL2);
  const legR2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 0.5, 6), skinDk);
  legR2.position.set(0.18, 0.35, 0.08);
  legR2.rotation.z = -0.15;
  g.add(legR2);

  [[-0.3, 0.06], [0.3, 0.06], [-0.08, -0.15], [0.08, -0.15]].forEach(([x, z]) => {
    const tentacle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.02, 0.42, 6), skinDk);
    tentacle.position.set(x, 0.32, z);
    tentacle.rotation.z = x * 0.4;
    g.add(tentacle);
  });

  g.userData.legL = legL2;
  g.userData.legR = legR2;
  g.userData.isSquidMerchant = true;
  g.userData.walkPhase = 0;

  return g;
}

/**
 * 歩行アニメーション更新 (毎フレーム呼び出す)
 * @param {THREE.Group} group
 * @param {number} dt - デルタ秒
 * @param {boolean} moving - 移動中かどうか
 */
function updateWalkAnimation(group, dt, moving) {
  if (!group || !group.userData.legL) return;
  const u = group.userData;
  if (moving) {
    u.walkPhase += dt * 9;
    const swing = Math.sin(u.walkPhase) * 0.55;
    u.legL.rotation.x =  swing;
    u.legR.rotation.x = -swing;
    u.armL.rotation.x = -swing * 0.8;
    u.armR.rotation.x =  swing * 0.8;
  } else {
    u.legL.rotation.x *= 0.8;
    u.legR.rotation.x *= 0.8;
    u.armL.rotation.x *= 0.8;
    u.armR.rotation.x *= 0.8;
  }
}

/* ---------------------------------------------------------
   敵キャラクター (食べ物モチーフ)
--------------------------------------------------------- */

/** チョコおばけ */
function buildChocoGhost() {
  const g       = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x4a2c17, flatShading: true });
  const body    = new THREE.Mesh(new THREE.SphereGeometry(0.6, 14, 10), bodyMat);
  body.scale.set(1, 1.15, 1);
  body.position.y = 0.6; body.castShadow = true;
  g.add(body);

  const dripMat   = new THREE.MeshStandardMaterial({ color: 0x3a2010, flatShading: true });
  const dripCount = 6;
  for (let i = 0; i < dripCount; i++) {
    const angle = (i / dripCount) * Math.PI * 2;
    const drip  = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.28, 6), dripMat);
    drip.position.set(Math.cos(angle) * 0.52, 0.1, Math.sin(angle) * 0.52);
    drip.rotation.x = Math.PI; drip.castShadow = true;
    g.add(drip);
  }

  const eyeMat   = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
  const hlMat    = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.18, 0.18].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.CircleGeometry(0.11, 10), eyeMat);
    eye.position.set(ex, 0.66, 0.57);
    g.add(eye);
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.05, 10), pupilMat);
    pupil.position.set(ex, 0.64, 0.585);
    g.add(pupil);
    // 2026/07/28 追加: 瞳にキラッとしたハイライトを乗せてかわいさアップ
    const hl = new THREE.Mesh(new THREE.CircleGeometry(0.018, 8), hlMat);
    hl.position.set(ex + 0.025, 0.665, 0.588);
    g.add(hl);
  });

  // ほっぺの赤み (2026/07/28 追加)
  const blush = new THREE.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.55 });
  [-0.34, 0.34].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.09, 12), blush);
    cheek.position.set(ex, 0.55, 0.55);
    cheek.rotation.y = ex < 0 ? -0.55 : 0.55;
    g.add(cheek);
  });

  const cherry = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xc42840 })
  );
  cherry.position.set(0, 1.28, 0); cherry.castShadow = true;
  g.add(cherry);

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 0.14, 4),
    new THREE.MeshStandardMaterial({ color: 0x2f6b2f })
  );
  stem.position.set(0, 1.38, 0);
  g.add(stem);

  // 口 (にやりと笑うチョコおばけの表情, 2026/07/25 デザイン強化)
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.09, 0.025, 6, 10, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x1a1008 })
  );
  mouth.position.set(0, 0.5, 0.58);
  mouth.rotation.z = Math.PI;
  g.add(mouth);

  // ゆらゆら揺れる腕 (おばけらしい丸みのある小さな腕)
  const armMat = new THREE.MeshStandardMaterial({ color: 0x4a2c17, flatShading: true });
  [-1, 1].forEach(side => {
    const arm = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), armMat);
    arm.scale.set(1, 1.3, 0.8);
    arm.position.set(side * 0.62, 0.42, 0.1);
    arm.rotation.z = side * -0.5;
    arm.castShadow = true;
    g.add(arm);
  });

  // てかり (つやつやしたチョコらしいハイライト)
  const shine = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 })
  );
  shine.position.set(-0.25, 0.85, 0.48);
  g.add(shine);

  return g;
}

/** ホールケーキ王 */
function buildCakeKing() {
  const g     = new THREE.Group();
  const tier1 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.75, 0.8, 0.45, 14),
    new THREE.MeshStandardMaterial({ color: 0xf6dfc4, flatShading: true })
  );
  tier1.position.y = 0.225; tier1.castShadow = true;

  const tier2 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.6, 0.4, 14),
    new THREE.MeshStandardMaterial({ color: 0xf4c6d0, flatShading: true })
  );
  tier2.position.y = 0.65; tier2.castShadow = true;

  const tier3 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.42, 0.35, 14),
    new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true })
  );
  tier3.position.y = 1.02; tier3.castShadow = true;

  g.add(tier1, tier2, tier3);

  const crown = new THREE.Mesh(
    new THREE.TorusGeometry(0.3, 0.06, 8, 16),
    new THREE.MeshStandardMaterial({ color: 0xe0b83a, metalness: 0.3, roughness: 0.4 })
  );
  crown.rotation.x = Math.PI / 2;
  crown.position.y = 1.28; crown.castShadow = true;
  g.add(crown);

  const cherry = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xc42840 })
  );
  cherry.position.y = 1.44;
  g.add(cherry);

  for (let i = 0; i < 3; i++) {
    const angle  = (i / 3) * Math.PI * 2;
    const candle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.22, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff })
    );
    candle.position.set(Math.cos(angle) * 0.2, 1.2, Math.sin(angle) * 0.2);
    g.add(candle);

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.03, 0.08, 6),
      new THREE.MeshBasicMaterial({ color: 0xffb020 })
    );
    flame.position.set(Math.cos(angle) * 0.2, 1.35, Math.sin(angle) * 0.2);
    g.add(flame);
  }

  // 目 (2026/07/28 修正: 大きなキラキラ目+ハイライトに変更してかわいさアップ。
  // 「への字口」の威厳のある表情はそのまま残した)
  const eyeMat       = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.19, 0.19].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), eyeMat);
    eye.position.set(ex, 0.7, 0.62);
    g.add(eye);
    const hl1 = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), highlightMat);
    hl1.position.set(ex + 0.025, 0.73, 0.68);
    g.add(hl1);
    const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), highlightMat);
    hl2.position.set(ex - 0.02, 0.67, 0.68);
    g.add(hl2);
  });

  // ほっぺの赤み (2026/07/28 追加)
  const blush = new THREE.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.55 });
  [-0.36, 0.36].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.09, 12), blush);
    cheek.position.set(ex, 0.6, 0.58);
    cheek.rotation.y = ex < 0 ? -0.55 : 0.55;
    g.add(cheek);
  });

  // 口 (王らしい威厳のある「への字口」, 2026/07/25 デザイン強化)
  const mouth = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.03, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x7a3a2a })
  );
  mouth.position.set(0, 0.56, 0.6);
  g.add(mouth);

  // アイシングの垂れ (層と層の間からとろけるクリーム, 2026/07/25 追加)
  const icingMat = new THREE.MeshStandardMaterial({ color: 0xfff6e8, flatShading: true });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const drip  = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 6), icingMat);
    drip.position.set(Math.cos(angle) * 0.56, 0.4, Math.sin(angle) * 0.56);
    drip.rotation.x = Math.PI;
    g.add(drip);
  }

  return g;
}

/** ドーナツリング */
function buildDonutRing() {
  const g     = new THREE.Group();
  const donut = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.28, 10, 20),
    new THREE.MeshStandardMaterial({ color: 0xe8a0c0, flatShading: true })
  );
  donut.rotation.x = Math.PI / 2;
  donut.position.y = 0.5; donut.castShadow = true;
  g.add(donut);

  const sprinkleColors = [0xffe45e, 0x5ed6ff, 0x7bd67a, 0xff6f91, 0xffffff];
  for (let i = 0; i < 14; i++) {
    const angle  = Math.random() * Math.PI * 2;
    const radius = 0.3 + Math.random() * 0.5;
    const spr    = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.12, 5),
      new THREE.MeshStandardMaterial({ color: sprinkleColors[i % sprinkleColors.length] })
    );
    spr.position.set(
      Math.cos(angle) * radius,
      0.68 + Math.random() * 0.08,
      Math.sin(angle) * radius
    );
    spr.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    g.add(spr);
  }

  // 目 (2026/07/28 修正: 大きなキラキラ目+ハイライトに変更)
  const eyeMat       = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.16, 0.16].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), eyeMat);
    eye.position.set(ex, 0.52, 0.79);
    g.add(eye);
    const hl1 = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), highlightMat);
    hl1.position.set(ex + 0.02, 0.55, 0.85);
    g.add(hl1);
    const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), highlightMat);
    hl2.position.set(ex - 0.018, 0.49, 0.85);
    g.add(hl2);
  });

  // ほっぺの赤み (2026/07/28 追加)
  const blush = new THREE.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.55 });
  [-0.32, 0.32].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.08, 12), blush);
    cheek.position.set(ex, 0.42, 0.72);
    cheek.rotation.y = ex < 0 ? -0.55 : 0.55;
    g.add(cheek);
  });

  // 口 (ぱくっと開けた元気な口, 2026/07/25 デザイン強化)
  const mouth = new THREE.Mesh(
    new THREE.CircleGeometry(0.07, 12),
    new THREE.MeshStandardMaterial({ color: 0x7a2030 })
  );
  mouth.position.set(0, 0.35, 0.77);
  g.add(mouth);

  // 焼き目のグラデーション風の焦げ目 (ドーナツらしい質感の強化)
  const glazeSpotMat = new THREE.MeshStandardMaterial({ color: 0xb8557a, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = 0.35 + Math.random() * 0.35;
    const spot = new THREE.Mesh(new THREE.CircleGeometry(0.05 + Math.random() * 0.03, 8), glazeSpotMat);
    spot.position.set(Math.cos(angle) * radius, 0.72 + Math.random() * 0.06, Math.sin(angle) * radius);
    spot.lookAt(spot.position.x * 2, 3, spot.position.z * 2);
    g.add(spot);
  }

  return g;
}

/** いちごタルト姫 */
/**
 * いちごタルト姫
 * (2026/07/28 修正: 「もっとかわいく」との要望を受けて、目を大きなキラキラ目+
 *  ハイライトに変更し、ほっぺの赤みを追加。クラウンベリーは変えず、
 *  お姫様らしいシルエットは維持した)
 */
function buildTartPrincess() {
  const g     = new THREE.Group();
  const crust = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 0.7, 0.22, 14),
    new THREE.MeshStandardMaterial({ color: 0xd9a066, flatShading: true })
  );
  crust.position.y = 0.11; crust.castShadow = true;
  g.add(crust);

  const cream = new THREE.Mesh(
    new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xfff6e8, flatShading: true })
  );
  cream.position.y = 0.22; cream.castShadow = true;
  g.add(cream);

  const berryMat = new THREE.MeshStandardMaterial({ color: 0xd6304a, flatShading: true });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const berry = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 8), berryMat);
    berry.position.set(Math.cos(angle) * 0.28, 0.55, Math.sin(angle) * 0.28);
    berry.rotation.x = Math.PI; berry.castShadow = true;
    g.add(berry);
  }

  const crownBerry = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 8), berryMat);
  crownBerry.position.y = 0.72;
  crownBerry.rotation.x = Math.PI;
  g.add(crownBerry);

  // ほっぺの赤み (2026/07/28 追加)
  const blush = new THREE.MeshBasicMaterial({ color: 0xff8aa0, transparent: true, opacity: 0.8 });
  [-0.34, 0.34].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.075, 12), blush);
    cheek.position.set(ex, 0.28, 0.62);
    cheek.rotation.y = ex < 0 ? -0.55 : 0.55;
    g.add(cheek);
  });

  // 目 (2026/07/28 修正: 大きなキラキラ目+ハイライト2つに変更)
  const eyeMat       = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.17, 0.17].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), eyeMat);
    eye.position.set(ex, 0.33, 0.68);
    g.add(eye);
    const hl1 = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 6), highlightMat);
    hl1.position.set(ex + 0.022, 0.36, 0.735);
    g.add(hl1);
    const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 6), highlightMat);
    hl2.position.set(ex - 0.018, 0.30, 0.735);
    g.add(hl2);
  });

  // 口 (お姫様らしい小さな笑顔, 2026/07/25 デザイン強化)
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.055, 0.018, 6, 10, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xa8384a })
  );
  mouth.position.set(0, 0.24, 0.68);
  mouth.rotation.z = Math.PI;
  g.add(mouth);

  // クリームのツヤ (瑞々しさを出すハイライト)
  const shine = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 })
  );
  shine.position.set(-0.18, 0.42, 0.32);
  g.add(shine);

  return g;
}

/* ---------------------------------------------------------
   ENEMY_TYPES — 全敵キャラクターのマスタデータ
   (build関数を参照するため models.js 末尾に定義)
--------------------------------------------------------- */
/** 抹茶ロール (自然属性) */
function buildMatchaRoll() {
  const g = new THREE.Group();
  const rollMat = new THREE.MeshStandardMaterial({ color: 0x4a7c3f, flatShading: true });
  const roll = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 0.6, 0.4, 16),
    rollMat
  );
  roll.rotation.x = Math.PI / 2;
  roll.position.y = 0.6;
  roll.castShadow = true;
  g.add(roll);

  const creamMat = new THREE.MeshStandardMaterial({ color: 0xfffcf0, flatShading: true });
  const innerRoll = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.48, 0.41, 16),
    creamMat
  );
  innerRoll.rotation.x = Math.PI / 2;
  innerRoll.position.y = 0.6;
  g.add(innerRoll);

  const spiralMat = new THREE.MeshStandardMaterial({ color: 0x4a7c3f, flatShading: true });
  const spiral = new THREE.Mesh(
    new THREE.BoxGeometry(0.15, 0.15, 0.43),
    spiralMat
  );
  spiral.position.set(0.1, 0.6, 0);
  g.add(spiral);

  // 目 (2026/07/28 修正: 大きなキラキラ目+ハイライトに変更)
  const eyeMat       = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.16, 0.16].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 10), eyeMat);
    eye.position.set(ex, 0.61, 0.24);
    g.add(eye);
    const hl1 = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), highlightMat);
    hl1.position.set(ex + 0.02, 0.64, 0.29);
    g.add(hl1);
    const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), highlightMat);
    hl2.position.set(ex - 0.016, 0.58, 0.29);
    g.add(hl2);
  });

  // 口 (2026/07/28 追加: 今まで無かったのでにっこり口を追加)
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.045, 0.012, 6, 10, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x2f5a28 })
  );
  mouth.position.set(0, 0.5, 0.27);
  mouth.rotation.x = Math.PI;
  g.add(mouth);

  // ほっぺの赤み (2026/07/28 追加)
  const blush = new THREE.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.55 });
  [-0.32, 0.32].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.075, 12), blush);
    cheek.position.set(ex, 0.55, 0.2);
    cheek.rotation.y = ex < 0 ? -0.6 : 0.6;
    g.add(cheek);
  });

  return g;
}

/* ---------------------------------------------------------
   進化後モデル (Lv.30到達で見た目が強化される)
--------------------------------------------------------- */
/** 進化演出共通パーツ: 足元に属性カラーの光る輪をつける */
/**
 * 装備の見た目反映: 頭(帽子)・服(マフラー) (2026/08/04 追加、7シートNo.10)
 * 全モンスターモデルに個別で「頭アンカー」を追加するのは大工事になるため、
 * 代わりに「モデル全体のバウンディングボックスの上端」を頭の位置とみなす汎用方式にした。
 * どの低ポリちびキャラも頭部が体の比率の大部分を占めるため、この近似で十分に見栄えする。
 */

/** レア度が高いほど付与するきらめきパーティクル(小さな八面体を数個ちりばめる) */
function addSparkles(g, count, color, radius, yBase) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + i * 0.7;
    const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.018 + (i % 2) * 0.008), mat);
    s.position.set(Math.cos(ang) * radius, yBase + Math.sin(i * 1.7) * 0.04, Math.sin(ang) * radius);
    g.add(s);
  }
}

/** 星1〜5の帽子メッシュを生成 */
function createHatMesh(rarity) {
  const g = new THREE.Group();
  switch (rarity) {
    case 1: { // 麦わら帽子
      const brimMat = new THREE.MeshStandardMaterial({ color: 0xe8cf7a, flatShading: true, roughness: 0.8 });
      const brimUnder = new THREE.MeshStandardMaterial({ color: 0xc9a854, flatShading: true, roughness: 0.85 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.025, 16), brimMat);
      g.add(brim);
      const brimEdge = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.012, 6, 16), brimUnder);
      brimEdge.rotation.x = Math.PI / 2;
      g.add(brimEdge);
      const crown = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.13, 12), brimMat);
      crown.position.y = 0.075;
      g.add(crown);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.015, 6, 16),
        new THREE.MeshStandardMaterial({ color: 0xc8362a, flatShading: true, roughness: 0.6 }));
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.025;
      g.add(band);
      break;
    }
    case 2: { // ニット帽
      const knitMat = new THREE.MeshStandardMaterial({ color: 0x4a7c9e, flatShading: true, roughness: 0.85 });
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), knitMat);
      g.add(cap);
      // 編み目の畝(横方向のリブ2本)で単色球のノッペリ感を消す
      [0.03, 0.08].forEach(ry => {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.148 - ry * 0.4, 0.012, 6, 16),
          new THREE.MeshStandardMaterial({ color: 0x3a6280, flatShading: true, roughness: 0.85 }));
        rib.rotation.x = Math.PI / 2; rib.position.y = ry;
        g.add(rib);
      });
      const brimBand = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.02, 6, 16),
        new THREE.MeshStandardMaterial({ color: 0xfffaf0, flatShading: true, roughness: 0.8 }));
      brimBand.rotation.x = Math.PI / 2; brimBand.position.y = -0.01;
      g.add(brimBand);
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0xfffaf0, flatShading: true, roughness: 0.9 }));
      pom.position.y = 0.14;
      g.add(pom);
      break;
    }
    case 3: { // リボン付き帽子
      const hatMat = new THREE.MeshStandardMaterial({ color: 0xfbecc8, flatShading: true, roughness: 0.55 });
      const hatShade = new THREE.MeshStandardMaterial({ color: 0xe8d2a0, flatShading: true, roughness: 0.6 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.2, 0.018, 16), hatMat);
      g.add(brim);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.1, 12), hatMat);
      crown.position.y = 0.06;
      g.add(crown);
      const crownTop = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.012, 12), hatShade);
      crownTop.position.y = 0.11;
      g.add(crownTop);
      const ribbonMat = new THREE.MeshStandardMaterial({ color: 0x6b3a5c, flatShading: true, roughness: 0.45 });
      [-0.08, 0.08].forEach(sx => {
        const wing = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.08, 6), ribbonMat);
        wing.position.set(sx, 0.03, 0.14);
        wing.rotation.z = sx > 0 ? -1.0 : 1.0;
        g.add(wing);
      });
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), ribbonMat);
      knot.position.set(0, 0.03, 0.14);
      g.add(knot);
      const knotHl = new THREE.Mesh(new THREE.SphereGeometry(0.01, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xffffff }));
      knotHl.position.set(0.012, 0.038, 0.155);
      g.add(knotHl);
      break;
    }
    case 4: { // 羽根飾りの帽子
      const hatMat = new THREE.MeshStandardMaterial({ color: 0x3a2e6b, flatShading: true, roughness: 0.4 });
      const hatMatLight = new THREE.MeshStandardMaterial({ color: 0x5646a0, flatShading: true, roughness: 0.45 });
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hatMat);
      g.add(crown);
      const crownBand = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.018, 6, 16), hatMatLight);
      crownBand.rotation.x = Math.PI / 2; crownBand.position.y = 0.05;
      g.add(crownBand);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.21, 0.02, 16), hatMat);
      brim.position.y = -0.01;
      g.add(brim);
      const featherMat = new THREE.MeshStandardMaterial({ color: 0xe0a83a, flatShading: true, roughness: 0.5 });
      const featherMat2 = new THREE.MeshStandardMaterial({ color: 0xf0d090, flatShading: true, roughness: 0.5 });
      const feather = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.22, 6), featherMat);
      feather.position.set(0.1, 0.16, 0);
      feather.rotation.z = -0.5;
      g.add(feather);
      const feather2 = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.13, 6), featherMat2);
      feather2.position.set(0.13, 0.09, 0.02);
      feather2.rotation.z = -0.75;
      g.add(feather2);
      const gemMat = new THREE.MeshStandardMaterial({ color: 0x2fb0d8, flatShading: true, metalness: 0.25, roughness: 0.3 });
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.03), gemMat);
      gem.position.set(0, 0.02, 0.19);
      g.add(gem);
      addSparkles(g, 3, 0xc8b0ff, 0.19, 0.05);
      break;
    }
    default: { // 王冠 (星5)
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xe0b23a, flatShading: true, metalness: 0.4, roughness: 0.3 });
      const goldMatLight = new THREE.MeshStandardMaterial({ color: 0xf5d878, flatShading: true, metalness: 0.4, roughness: 0.3 });
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.09, 12), goldMat);
      g.add(band);
      const bandTrim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.012, 6, 16), goldMatLight);
      bandTrim.rotation.x = Math.PI / 2; bandTrim.position.y = 0.05;
      g.add(bandTrim);
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, 6), i % 2 === 0 ? goldMat : goldMatLight);
        spike.position.set(Math.cos(ang) * 0.14, 0.09, Math.sin(ang) * 0.14);
        g.add(spike);
        // 尖端の小さな飾り玉
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), gemMatForCrown());
        tip.position.set(Math.cos(ang) * 0.14, 0.14, Math.sin(ang) * 0.14);
        g.add(tip);
      }
      const gemMat = new THREE.MeshStandardMaterial({ color: 0xc8362a, flatShading: true, metalness: 0.25, roughness: 0.25 });
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.038), gemMat);
      gem.position.set(0, 0.03, 0.165);
      g.add(gem);
      addSparkles(g, 5, 0xfff2b8, 0.2, 0.08);
      break;
    }
  }
  return g;
}

function gemMatForCrown() {
  return new THREE.MeshStandardMaterial({ color: 0x5fd0e8, flatShading: true, metalness: 0.2, roughness: 0.3 });
}

/** 星1〜5のマフラーメッシュを生成 (「服」スロットの見た目) */
function createScarfMesh(rarity) {
  const g = new THREE.Group();
  switch (rarity) {
    case 1: { // 布切れ
      const mat = new THREE.MeshStandardMaterial({ color: 0xd8c8a0, flatShading: true, roughness: 0.85 });
      const matShade = new THREE.MeshStandardMaterial({ color: 0xc0aa80, flatShading: true, roughness: 0.9 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.025, 6, 16), mat);
      g.add(ring);
      // ほつれた端切れを1枚垂らして「巻いてる感」を出す
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.015), matShade);
      flap.position.set(0.04, -0.11, 0.12); flap.rotation.z = 0.2;
      g.add(flap);
      break;
    }
    case 2: { // リボン結び
      const mat = new THREE.MeshStandardMaterial({ color: 0xc8362a, flatShading: true, roughness: 0.55 });
      const matDark = new THREE.MeshStandardMaterial({ color: 0x9c1f1f, flatShading: true, roughness: 0.6 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.02, 6, 16), mat);
      g.add(ring);
      [-0.06, 0.06].forEach(sx => {
        const wing = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.07, 6), mat);
        wing.position.set(sx, 0, 0.15);
        wing.rotation.z = sx > 0 ? -1.1 : 1.1;
        g.add(wing);
      });
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), matDark);
      knot.position.set(0, 0, 0.15);
      g.add(knot);
      break;
    }
    case 3: { // 毛糸マフラー
      const mat = new THREE.MeshStandardMaterial({ color: 0x4a7c3f, flatShading: true, roughness: 0.85 });
      const stripeMat = new THREE.MeshStandardMaterial({ color: 0xe8d29a, flatShading: true, roughness: 0.85 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 8, 16), mat);
      g.add(ring);
      // 編み目のボーダー柄
      [-0.09, 0.09].forEach(sy => {
        const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.012, 6, 16), stripeMat);
        stripe.position.y = sy;
        g.add(stripe);
      });
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.02), mat);
      tail.position.set(0, -0.12, 0.15);
      g.add(tail);
      const fringe = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.03, 0.022), stripeMat);
      fringe.position.set(0, -0.2, 0.15);
      g.add(fringe);
      break;
    }
    case 4: { // 毛皮マフラー
      const mat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, flatShading: true, roughness: 0.75 });
      const matShade = new THREE.MeshStandardMaterial({ color: 0xe8dcc8, flatShading: true, roughness: 0.8 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.05, 8, 16), mat);
      g.add(ring);
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), i % 2 === 0 ? mat : matShade);
        tuft.position.set(Math.cos(ang) * 0.17, Math.sin(ang) * 0.17 * 0.3, 0);
        g.add(tuft);
      }
      const clasp = new THREE.Mesh(new THREE.OctahedronGeometry(0.03),
        new THREE.MeshStandardMaterial({ color: 0xe0b23a, flatShading: true, metalness: 0.3, roughness: 0.4 }));
      clasp.position.set(0, -0.15, 0.11);
      g.add(clasp);
      break;
    }
    default: { // 宝石つきマフラー (星5)
      const mat = new THREE.MeshStandardMaterial({ color: 0x6b3a5c, flatShading: true, roughness: 0.45 });
      const matLight = new THREE.MeshStandardMaterial({ color: 0x8a5678, flatShading: true, roughness: 0.5 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 8, 16), mat);
      g.add(ring);
      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.008, 6, 16),
        new THREE.MeshStandardMaterial({ color: 0xe0b23a, flatShading: true, metalness: 0.35, roughness: 0.3 }));
      trim.position.y = 0.028;
      g.add(trim);
      const gemMat = new THREE.MeshStandardMaterial({ color: 0x2fb0d8, flatShading: true, metalness: 0.25, roughness: 0.25 });
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.045), gemMat);
      gem.position.set(0, -0.14, 0.1);
      g.add(gem);
      const gemSmall1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.02), matLight);
      gemSmall1.position.set(-0.09, -0.11, 0.11);
      g.add(gemSmall1);
      const gemSmall2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.02), matLight);
      gemSmall2.position.set(0.09, -0.11, 0.11);
      g.add(gemSmall2);
      addSparkles(g, 4, 0xc8f0ff, 0.17, -0.02);
      break;
    }
  }
  return g;
}

/**
 * fighterの装備(頭・服)をmodelに反映する。モデルのバウンディングボックス上端を頭位置とみなす。
 * party.js / battle-scene.js から、モデル生成直後に呼ぶ想定。
 * @param {THREE.Object3D} model
 * @param {object} fighter - equips.頭 / equips.服 を参照する
 */
function attachEquipmentVisuals(model, fighter) {
  if (!fighter || !fighter.equips) return;
  const headItem  = fighter.equips['頭'];
  const scarfItem = fighter.equips['服'];
  if (!headItem && !scarfItem) return;

  const box = new THREE.Box3().setFromObject(model);
  const topY    = box.max.y;
  const centerX = (box.min.x + box.max.x) / 2;
  const centerZ = (box.min.z + box.max.z) / 2;
  const headHeight = box.max.y - box.min.y;

  // 帽子/マフラーはトレーナー(身長約1.85)基準で作ってあるため、
  // モンスターなど体格が違うモデルに着けても違和感が出ないようスケールを合わせる。
  const REF_HEIGHT = 1.85;
  const fitScale = THREE.MathUtils.clamp(headHeight / REF_HEIGHT, 0.45, 1.6);

  if (headItem) {
    const hat = createHatMesh(headItem.rarity);
    hat.scale.setScalar(fitScale);
    hat.position.set(centerX, topY - headHeight * 0.06, centerZ);
    model.add(hat);
  }
  if (scarfItem) {
    const scarf = createScarfMesh(scarfItem.rarity);
    scarf.scale.setScalar(fitScale);
    scarf.position.set(centerX, box.min.y + headHeight * 0.78, centerZ);
    model.add(scarf);
  }
}

function addAuraRing(g, color, y, radius) {
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(radius, 0.04, 8, 24),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = y;
  g.add(ring);
  return ring;
}

/**
 * 白っぽいキャラ用の縁取り(アウトライン) (2026/08/03 追加)
 * 大福おばけが背景に溶け込んで見えづらいという指摘への対応。
 * 対象メッシュを少しだけ拡大した「裏面だけ表示する」ダークな複製を重ねることで、
 * トゥーンアウトライン風に輪郭を強調する。色を暗くしすぎず視認性だけ上げたい場合に使う。
 * 白系キャラを今後追加する際(例: ホールケーキ王)も同様の手法で視認性を確保すること。
 */
function addOutline(mesh, color = 0x3a2e1a, scale = 1.06) {
  const outlineMat = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  const outline = new THREE.Mesh(mesh.geometry, outlineMat);
  outline.scale.copy(mesh.scale).multiplyScalar(scale);
  outline.position.copy(mesh.position);
  outline.rotation.copy(mesh.rotation);
  return outline;
}

/** チョコおばけ 進化形態: チョコキング (闇) */
function buildChocoGhostEvolved() {
  const g = buildChocoGhost();
  g.scale.set(1.25, 1.25, 1.25);

  const hornMat = new THREE.MeshStandardMaterial({ color: 0x1a0d08, flatShading: true });
  [-0.22, 0.22].forEach(hx => {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.32, 6), hornMat);
    horn.position.set(hx, 1.25, 0);
    horn.rotation.z = hx > 0 ? -0.3 : 0.3;
    horn.castShadow = true;
    g.add(horn);
  });

  addAuraRing(g, 0x5a24a0, 0.02, 0.85);
  return g;
}

/** ホールケーキ王 進化形態: ホールケーキ神皇 (光) */
function buildCakeKingEvolved() {
  const g = buildCakeKing();
  g.scale.set(1.2, 1.25, 1.2);

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.04, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xfff3b0 })
  );
  halo.position.y = 1.75;
  g.add(halo);

  addAuraRing(g, 0xb07800, 0.02, 0.95);
  return g;
}

/** ドーナツリング 進化形態: ドーナツフレア (炎) */
function buildDonutRingEvolved() {
  const g = buildDonutRing();
  g.scale.set(1.2, 1.2, 1.2);

  const flameMat = new THREE.MeshBasicMaterial({ color: 0xff7a30 });
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 6), flameMat);
    flame.position.set(Math.cos(angle) * 0.55, 0.5 + Math.sin(i) * 0.05, Math.sin(angle) * 0.55);
    flame.rotation.x = Math.PI;
    g.add(flame);
  }

  addAuraRing(g, 0xc8361a, 0.02, 0.85);
  return g;
}

/** いちごタルト姫 進化形態: いちごタルト女王 (水) */
function buildTartPrincessEvolved() {
  const g = buildTartPrincess();
  g.scale.set(1.2, 1.2, 1.2);

  const tiaraMat = new THREE.MeshStandardMaterial({ color: 0x9fd6ff, metalness: 0.4, roughness: 0.3 });
  const tiara = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 8, 16, Math.PI), tiaraMat);
  tiara.rotation.x = Math.PI / 2;
  tiara.position.y = 0.78;
  g.add(tiara);

  addAuraRing(g, 0x1460b0, 0.02, 0.8);
  return g;
}

/** 抹茶ロール 進化形態: 抹茶ロール大樹 (自然) */
function buildMatchaRollEvolved() {
  const g = buildMatchaRoll();
  g.scale.set(1.15, 1.3, 1.15);

  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f9142, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.28, 5), leafMat);
    leaf.position.set(Math.cos(angle) * 0.25, 0.95, Math.sin(angle) * 0.25);
    leaf.rotation.x = Math.PI;
    g.add(leaf);
  }

  addAuraRing(g, 0x246e2e, 0.02, 0.8);
  return g;
}

/** もりのぬし (自然属性) — 画像のようなずっしり丸い体に赤いキノコが生えているモンスター */
function buildMushroomBoss() {
  const g = new THREE.Group();

  // ボディ — ずっしりした丸い角张り
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd4c8a8, flatShading: true, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.75, 14, 10), bodyMat);
  body.scale.set(1.15, 1.05, 1.1);
  body.position.y = 0.72;
  body.castShadow = true;
  g.add(body);

  // 腐葉層 — 下半を少し木色に
  const baseMat = new THREE.MeshStandardMaterial({ color: 0xa89878, flatShading: true, roughness: 1 });
  const baseBody = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.55, 0.5, 12), baseMat);
  baseBody.position.y = 0.25;
  baseBody.castShadow = true;
  g.add(baseBody);

  // なまこ髪 (ボディ横幅に旀) — 大型キノコを何本か繋りまとめたような形
  const capMat    = new THREE.MeshStandardMaterial({ color: 0xc23030, flatShading: true, roughness: 0.7 });
  const capSpotMat = new THREE.MeshBasicMaterial({ color: 0xfff5e0 });

  // メインキノコ (真正面上)
  const mainCap = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 8, 0, Math.PI*2, 0, Math.PI*0.6), capMat);
  mainCap.position.set(0, 1.42, 0);
  mainCap.castShadow = true;
  g.add(mainCap);

  const mainStem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.28, 8), bodyMat);
  mainStem.position.set(0, 1.2, 0);
  g.add(mainStem);

  // 山の点
  for (let si = 0; si < 4; si++) {
    const sAngle = (si / 4) * Math.PI * 2 + 0.3;
    const r      = 0.28 + (si % 2) * 0.08;
    const sx = Math.cos(sAngle) * r;
    const sz = Math.sin(sAngle) * r;
    const spot = new THREE.Mesh(new THREE.CircleGeometry(0.06 + Math.random()*0.04, 8), capSpotMat);
    spot.position.set(sx, 1.68 + Math.random()*0.08, sz);
    spot.lookAt(sx * 3, 3.5, sz * 3);
    g.add(spot);
  }

  // サイドキノコ (左)
  const sideCapL = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 7, 0, Math.PI*2, 0, Math.PI*0.6), capMat);
  sideCapL.position.set(-0.5, 1.18, 0.1);
  sideCapL.rotation.z = -0.3;
  sideCapL.castShadow = true;
  g.add(sideCapL);
  const sideStemL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.18, 6), bodyMat);
  sideStemL.position.set(-0.46, 1.06, 0.1);
  sideStemL.rotation.z = -0.3;
  g.add(sideStemL);

  // サイドキノコ (右)
  const sideCapR = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 7, 0, Math.PI*2, 0, Math.PI*0.6), capMat);
  sideCapR.position.set(0.52, 1.22, 0.05);
  sideCapR.rotation.z = 0.35;
  sideCapR.castShadow = true;
  g.add(sideCapR);
  const sideStemR = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.15, 6), bodyMat);
  sideStemR.position.set(0.48, 1.1, 0.05);
  sideStemR.rotation.z = 0.35;
  g.add(sideStemR);

  // 小さなキノコ (左耂部)
  const tinyCap1 = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6, 0, Math.PI*2, 0, Math.PI*0.55), capMat);
  tinyCap1.position.set(-0.62, 0.75, 0.35);
  g.add(tinyCap1);
  const tinyCap2 = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6, 0, Math.PI*2, 0, Math.PI*0.55), capMat);
  tinyCap2.position.set(0.60, 0.72, 0.32);
  g.add(tinyCap2);

  // 目 (強面の赤い目)
  const eyeMat    = new THREE.MeshStandardMaterial({ color: 0x8a1010, flatShading: true });
  const eyeGlowMat = new THREE.MeshBasicMaterial({ color: 0xff4040 });
  [-0.22, 0.22].forEach((ex, idx) => {
    // 外側の目
    const eyeOuter = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), eyeMat);
    eyeOuter.position.set(ex, 0.84, 0.7);
    eyeOuter.scale.set(1, 0.6, 0.7);
    g.add(eyeOuter);
    // 光る瞳子
    const eyeGlow = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 7), eyeGlowMat);
    eyeGlow.position.set(ex, 0.84, 0.74);
    g.add(eyeGlow);
    // 山屡たまゆ
    const browMat = new THREE.MeshStandardMaterial({ color: 0x4a2020, flatShading: true });
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.06), browMat);
    brow.position.set(ex, 0.94, 0.7);
    brow.rotation.z = idx === 0 ? 0.3 : -0.3;
    g.add(brow);
  });

  // 小さなバビ (脂肪たっぷり感)
  const blobMat = new THREE.MeshStandardMaterial({ color: 0xccc0a0, flatShading: true, roughness: 0.9 });
  [[-0.58, 0.5, 0.5, 0.15], [0.55, 0.48, 0.55, 0.13], [-0.2, 0.28, 0.68, 0.11], [0.22, 0.3, 0.66, 0.10]].forEach(([bx, by, bz, br]) => {
    const blob = new THREE.Mesh(new THREE.SphereGeometry(br, 8, 6), blobMat);
    blob.position.set(bx, by, bz);
    g.add(blob);
  });

  // 自然属性の「かび」演出用オーラリング
  addAuraRing(g, 0x246e2e, 0.04, 0.9);

  return g;
}

/** もりのぬし 進化 (大樹キノコ王) */
function buildMushroomBossEvolved() {
  const g = buildMushroomBoss();
  g.scale.set(1.2, 1.2, 1.2);

  // 追加の巨大キノコ
  const capMat = new THREE.MeshStandardMaterial({ color: 0xa01818, flatShading: true });
  const megaCap = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8, 0, Math.PI*2, 0, Math.PI*0.55), capMat);
  megaCap.position.set(0.15, 1.85, 0);
  megaCap.rotation.z = 0.2;
  g.add(megaCap);

  // 木の根のようなもの
  const rootMat = new THREE.MeshStandardMaterial({ color: 0x6a4a28, flatShading: true });
  [-0.4, 0.4].forEach(rx => {
    const root = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.35, 0.1), rootMat);
    root.position.set(rx, -0.05, 0.3);
    root.rotation.z = rx > 0 ? 0.4 : -0.4;
    g.add(root);
  });

  addAuraRing(g, 0x1a5e22, 0.04, 1.1);
  return g;
}

/* =========================================================
   しま広場 用シーナリー (2026/07/25 追加)
   ガチャ/パーティ機能の建物・噴水・街灯・ベンチなど、
   参考画像のような「広場に建物が並ぶ」構図を再現するためのモデル群
========================================================= */

/** 看板 (canvasテクスチャで文字を描画したプレート) */
function buildSignboard(text, plateColor = '#fff8ec') {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = plateColor;
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#2b1810';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 88);
  ctx.fillStyle = '#3a2a1a';
  // 2026/08/05 修正: 文字数が多い看板(例:「ダイヤショップ」)がはみ出していたため、
  // 横幅(240px程度)に収まるようフォントサイズを自動的に縮小する
  let fontSize = 44;
  ctx.font = `bold ${fontSize}px "M PLUS Rounded 1c", sans-serif`;
  while (ctx.measureText(text).width > 236 && fontSize > 20) {
    fontSize -= 2;
    ctx.font = `bold ${fontSize}px "M PLUS Rounded 1c", sans-serif`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 50);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.43),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true })
  );
  return mesh;
}

/** 広場中央の噴水 */
function buildIslandFountain() {
  const g = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe8d9b8, flatShading: true, roughness: 1 });
  const trimMat  = new THREE.MeshStandardMaterial({ color: 0xc9a568, flatShading: true, roughness: 0.9 });
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x6fc8e0, transparent: true, opacity: 0.88, roughness: 0.15 });

  const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.85, 0.35, 20), stoneMat);
  baseRing.position.y = 0.17;
  baseRing.castShadow = true;
  g.add(baseRing);

  const water1 = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.12, 20), waterMat);
  water1.position.y = 0.38;
  g.add(water1);

  const midPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.55, 12), trimMat);
  midPillar.position.y = 0.7;
  g.add(midPillar);

  const midRing = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.9, 0.22, 16), stoneMat);
  midRing.position.y = 1.05;
  g.add(midRing);

  const water2 = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.08, 16), waterMat);
  water2.position.y = 1.17;
  g.add(water2);

  const topPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.5, 10), trimMat);
  topPillar.position.y = 1.42;
  g.add(topPillar);

  const spout = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), new THREE.MeshBasicMaterial({ color: 0xdff5ff }));
  spout.position.y = 1.7;
  g.add(spout);

  // 水しぶき粒子(装飾)
  const dropMat = new THREE.MeshBasicMaterial({ color: 0xeafcff, transparent: true, opacity: 0.85 });
  for (let i = 0; i < 6; i++) {
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.035, 5, 5), dropMat);
    const a = (i / 6) * Math.PI * 2;
    drop.position.set(Math.cos(a) * 0.25, 1.55 + Math.random() * 0.1, Math.sin(a) * 0.25);
    g.add(drop);
  }

  return g;
}

/** ガチャの建物 (青い屋根、ダイヤの看板) */
function buildShopBuilding() {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x3f6fb0, flatShading: true, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x2a4f85, flatShading: true, roughness: 0.9 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf0d89a, flatShading: true });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x2b3a52, flatShading: true });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.7, 2.0), wallMat);
  body.position.y = 0.85;
  body.castShadow = true;
  g.add(body);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.05, 1.15, 4), roofMat);
  roof.position.y = 2.25;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  g.add(roof);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.95, 0.08), doorMat);
  door.position.set(0, 0.48, 1.02);
  g.add(door);

  const awning = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.5), trimMat);
  awning.position.set(0, 1.05, 1.15);
  awning.rotation.x = -0.15;
  g.add(awning);

  const diamondMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
  const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), diamondMat);
  diamond.position.set(0, 1.35, 1.05);
  g.add(diamond);

  const sign = buildSignboard('ガチャ', '#eaf3ff');
  sign.position.set(0, 1.85, 1.02);
  g.add(sign);

  return g;
}

/**
 * ダイヤショップの建物 (2026/08/05 追加)
 * buildShopBuilding()と同じ構造を踏襲しつつ、紫・銀を基調にした「プレミアム感」のある配色にして
 * ガチャの建物(青)・どうぐや(buildHouseBuilding)と見分けがつくようにした。
 * イカ商人のテーマカラー(桃紫)とも合わせている。
 */
function buildDiamondShopBuilding() {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x6b3a8c, flatShading: true, roughness: 0.85 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x3a2560, flatShading: true, roughness: 0.85 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xd8c8f0, flatShading: true });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x2a1840, flatShading: true });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.7, 2.0), wallMat);
  body.position.y = 0.85;
  body.castShadow = true;
  g.add(body);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.05, 1.15, 4), roofMat);
  roof.position.y = 2.25;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  g.add(roof);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.95, 0.08), doorMat);
  door.position.set(0, 0.48, 1.02);
  g.add(door);

  const awning = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.5), trimMat);
  awning.position.set(0, 1.05, 1.15);
  awning.rotation.x = -0.15;
  g.add(awning);

  // ガチャ建物より一回り大きい宝石飾り(プレミアム感を強調)
  const diamondMat = new THREE.MeshStandardMaterial({ color: 0x7fd8f0, flatShading: true, metalness: 0.2, roughness: 0.25 });
  const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), diamondMat);
  diamond.position.set(0, 1.4, 1.05);
  g.add(diamond);
  // 小さい飾りダイヤを左右にも
  [-0.55, 0.55].forEach(sx => {
    const small = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), diamondMat);
    small.position.set(sx, 1.1, 1.05);
    g.add(small);
  });

  const sign = buildSignboard('ダイヤショップ', '#f3e8ff');
  sign.position.set(0, 1.85, 1.02);
  g.add(sign);

  return g;
}

/**
 * 港 (桟橋+船)。2026/07/30 追加。
 * ここに近づいて話しかけると、ステージ選択画面(専用フルスクリーン)に移動する。
 */
function buildPortDock() {
  const g = new THREE.Group();
  const woodMat  = new THREE.MeshStandardMaterial({ color: 0x9a6a3a, flatShading: true, roughness: 0.85 });
  const postMat  = new THREE.MeshStandardMaterial({ color: 0x6a4a28, flatShading: true, roughness: 0.9 });
  const hullMat  = new THREE.MeshStandardMaterial({ color: 0xc85a3a, flatShading: true, roughness: 0.8 });
  const deckMat  = new THREE.MeshStandardMaterial({ color: 0xe8c99a, flatShading: true, roughness: 0.85 });
  const mastMat  = new THREE.MeshStandardMaterial({ color: 0x7a5230, flatShading: true, roughness: 0.9 });
  const sailMat  = new THREE.MeshStandardMaterial({ color: 0xfffaf0, flatShading: true, roughness: 0.95, side: THREE.DoubleSide });
  const flagMat  = new THREE.MeshStandardMaterial({ color: 0xc8362a, flatShading: true, side: THREE.DoubleSide });

  // 桟橋 (板を並べて水上に伸ばす)
  const pier = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.42), woodMat);
    plank.position.set(0, 0.02, -0.9 - i * 0.42);
    plank.castShadow = true;
    pier.add(plank);
  }
  // 支柱
  [[-0.6, -1.1], [0.6, -1.1], [-0.6, -3.0], [0.6, -3.0]].forEach(([x, z]) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.6, 6), postMat);
    post.position.set(x, -0.28, z);
    pier.add(post);
  });
  g.add(pier);

  // 船本体 (桟橋の先に浮かぶ)
  // 2026/08/11 修正: 桟橋の中央に船が置かれていて出港サインと重なって見えていたため、
  // 桟橋の左側(-x方向)へ寄せて設置した。
  const boat = new THREE.Group();
  boat.position.set(-0.45, 0, -3.7);
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 0.55, 6, 1, false), hullMat);
  hull.scale.set(1, 1, 1.9);
  hull.rotation.z = Math.PI / 2;
  hull.position.y = 0.05;
  hull.castShadow = true;
  boat.add(hull);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 1.9), deckMat);
  deck.position.y = 0.34;
  boat.add(deck);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.7, 6), mastMat);
  mast.position.set(0, 1.2, 0.1);
  boat.add(mast);

  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0.7);
  sailShape.lineTo(0, -0.7);
  sailShape.lineTo(0.62, -0.5);
  sailShape.closePath();
  const sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape), sailMat);
  sail.position.set(0.03, 1.55, 0.1);
  sail.rotation.y = Math.PI / 2;
  boat.add(sail);

  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.18), flagMat);
  flag.position.set(0, 2.15, 0.1);
  boat.add(flag);

  boat.userData.bobPhase = Math.random() * Math.PI * 2;
  g.userData.boat = boat;
  g.add(boat);

  const sign = buildSignboard('しゅっぱつ', '#eaf6ff');
  sign.position.set(0, 1.05, -0.6);
  sign.rotation.x = -0.25;
  g.add(sign);

  return g;
}

/** パーティ編成の建物 (赤い屋根、丸窓) */
function buildHouseBuilding() {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd6714a, flatShading: true, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x9c3a2e, flatShading: true, roughness: 0.9 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf0d89a, flatShading: true });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x5a3320, flatShading: true });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.7, 2.0), wallMat);
  body.position.y = 0.85;
  body.castShadow = true;
  g.add(body);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.05, 1.15, 4), roofMat);
  roof.position.y = 2.25;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  g.add(roof);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.95, 0.08), doorMat);
  door.position.set(0, 0.48, 1.02);
  g.add(door);

  [-0.75, 0.75].forEach(x => {
    const windowPane = new THREE.Mesh(new THREE.CircleGeometry(0.24, 16), trimMat);
    windowPane.position.set(x, 1.1, 1.01);
    g.add(windowPane);
  });

  const sign = buildSignboard('どうぐや', '#fff1ea');
  sign.position.set(0, 1.85, 1.02);
  g.add(sign);

  return g;
}

/** 街灯 */
function buildLamppost() {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3226, flatShading: true });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.8, 8), poleMat);
  pole.position.y = 0.9;
  g.add(pole);

  const armMat = new THREE.MeshStandardMaterial({ color: 0x3a3226, flatShading: true });
  const arm = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), armMat);
  arm.position.y = 1.82;
  g.add(arm);

  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), new THREE.MeshBasicMaterial({ color: 0xfff2c0 }));
  glow.position.y = 1.82;
  g.add(glow);

  const light = new THREE.PointLight(0xfff0c0, 0.5, 3.5, 2);
  light.position.y = 1.82;
  g.add(light);

  return g;
}

/** ベンチ */
/**
 * 釣り桟橋 (2026/08/05 追加)。
 * これまで釣り場は砂浜の上にマーカーが1つ浮いているだけだったのを、
 * 「しっかり釣れる場所」として、水面へ張り出す木製の桟橋+柵+木箱に作り替えた。
 * ローカル座標で+Z方向へlengthぶん伸びる形で作り、呼び出し側でposition/rotation.yを設定して使う。
 */
function buildFishingDock(length = 3.6) {
  const g = new THREE.Group();
  const woodMat  = new THREE.MeshStandardMaterial({ color: 0x9c6a3e, flatShading: true, roughness: 0.9 });
  const darkMat  = new THREE.MeshStandardMaterial({ color: 0x6b4426, flatShading: true, roughness: 0.9 });
  const postMat  = new THREE.MeshStandardMaterial({ color: 0x5a3a20, flatShading: true, roughness: 0.9 });

  // 板張りの通路 (何枚かの板をすこしずつ色違いで並べて、木の板感を出す)
  const plankCount = Math.max(4, Math.round(length / 0.42));
  for (let i = 0; i < plankCount; i++) {
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.1, 0.4),
      i % 2 === 0 ? woodMat : darkMat
    );
    plank.position.set(0, 0.02, 0.25 + i * 0.42);
    plank.castShadow = true;
    plank.receiveShadow = true;
    g.add(plank);
  }

  // 支柱 (水中に立つ杭)
  for (let i = 0; i < plankCount; i += 2) {
    [-0.5, 0.5].forEach(sx => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.55, 6), postMat);
      post.position.set(sx, -0.25, 0.25 + i * 0.42);
      g.add(post);
    });
  }

  // 手すり (両側、桟橋の途中から先だけ)
  [-0.52, 0.52].forEach(sx => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, length * 0.7), woodMat);
    rail.position.set(sx, 0.42, length * 0.5 + length * 0.1);
    g.add(rail);
    for (let i = 0; i < 4; i++) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.05), woodMat);
      post.position.set(sx, 0.22, length * 0.25 + i * (length * 0.5 / 3));
      g.add(post);
    }
  });

  // 先端の木箱 (釣った魚を入れるイメージ)
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.3), darkMat);
  crate.position.set(0.35, 0.15, length - 0.35);
  crate.rotation.y = 0.3;
  crate.castShadow = true;
  g.add(crate);
  const crateBandMat = new THREE.MeshStandardMaterial({ color: 0x3a2a18, flatShading: true });
  [-0.08, 0.08].forEach(oy => {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.03, 0.31), crateBandMat);
    band.position.set(0.35, 0.06 + oy + 0.1, length - 0.35);
    band.rotation.y = 0.3;
    g.add(band);
  });

  // 先端のランタン(棒+灯り)
  const lanternPole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6), postMat);
  lanternPole.position.set(-0.4, 0.35, length - 0.3);
  g.add(lanternPole);
  const lanternGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xffd88a, emissive: 0xffb84a, emissiveIntensity: 0.6, flatShading: true })
  );
  lanternGlow.position.set(-0.4, 0.68, length - 0.3);
  g.add(lanternGlow);

  // ロープでまとめた小さな網(装飾)
  const netMat = new THREE.MeshStandardMaterial({ color: 0xd8c8a0, flatShading: true, wireframe: true });
  const net = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), netMat);
  net.position.set(0.42, 0.5, length * 0.4);
  g.add(net);

  return g;
}

function buildBench() {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x9c6a3e, flatShading: true });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.35), woodMat);
  seat.position.y = 0.35;
  g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.35, 0.06), woodMat);
  back.position.set(0, 0.55, -0.15);
  g.add(back);
  [-0.35, 0.35].forEach(x => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.35, 0.3), woodMat);
    leg.position.set(x, 0.17, 0);
    g.add(leg);
  });
  return g;
}

/* ---------------------------------------------------------
   ステージ2専用モンスター (わがしのしま) — 2026/07/25 追加
   これまでステージ1のチョコおばけ/抹茶ロールを使い回していたのを、
   和菓子テーマの専用モンスターに一新する。
--------------------------------------------------------- */

/** 大福おばけ (闇属性) */
function buildDaifukuGhost() {
  const g = new THREE.Group();
  // 2026/08/03 修正: 元の色(0xfaf3e6)が白すぎて背景に溶け込み見えづらかったため、
  // 大福らしい白さは残しつつ少しだけ影を落として視認性を上げる
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xede0c8, flatShading: true, roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.58, 14, 10), bodyMat);
  body.scale.set(1.05, 0.95, 1.05);
  body.position.y = 0.55;
  body.castShadow = true;
  g.add(body);
  // 視認性確保のための縁取り(アウトライン)
  g.add(addOutline(body));

  // てっぺんのつまみ (大福らしいひねり)
  const knot = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.16, 6), bodyMat);
  knot.position.set(0, 1.05, 0);
  g.add(knot);

  // きなこ粉 (小さな点々)
  const kinakoMat = new THREE.MeshStandardMaterial({ color: 0xe0c078, flatShading: true });
  for (let i = 0; i < 10; i++) {
    const angle  = Math.random() * Math.PI * 2;
    const radius = Math.random() * 0.45;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.02 + Math.random() * 0.015, 5, 5), kinakoMat);
    dot.position.set(Math.cos(angle) * radius, 0.6 + Math.random() * 0.4, Math.sin(angle) * radius * 0.6 + 0.4);
    g.add(dot);
  }

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  [-0.15, 0.15].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eye.position.set(ex, 0.58, 0.52);
    g.add(eye);
  });

  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.06, 0.016, 6, 10, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xc8a878 })
  );
  mouth.position.set(0, 0.44, 0.54);
  mouth.rotation.z = Math.PI;
  g.add(mouth);

  // ゆらゆら揺れる腕
  [-1, 1].forEach(side => {
    const arm = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), bodyMat);
    arm.scale.set(1, 1.2, 0.75);
    arm.position.set(side * 0.55, 0.42, 0.05);
    arm.rotation.z = side * -0.5;
    arm.castShadow = true;
    g.add(arm);
  });

  return g;
}

function buildDaifukuGhostEvolved() {
  const g = buildDaifukuGhost();
  addAuraRing(g, 0x8a3fe0, 0.02, 0.75);
  // 黒蜜のつや (進化で贅沢な見た目に)
  const syrup = new THREE.Mesh(
    new THREE.SphereGeometry(0.6, 12, 8),
    new THREE.MeshStandardMaterial({ color: 0x2a1810, flatShading: true, transparent: true, opacity: 0.55 })
  );
  syrup.scale.set(1.08, 0.5, 1.08);
  syrup.position.y = 0.85;
  g.add(syrup);
  return g;
}

/** たい焼き忍者 (炎属性) */
function buildTaiyakiNinja() {
  const g = new THREE.Group();
  const batterMat = new THREE.MeshStandardMaterial({ color: 0xc98a3e, flatShading: true, roughness: 0.7 });

  // 魚型のボディ
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), batterMat);
  body.scale.set(1.35, 0.85, 0.9);
  body.position.y = 0.55;
  body.castShadow = true;
  g.add(body);

  // しっぽ (尾びれ)
  const finMat = new THREE.MeshStandardMaterial({ color: 0xa8702e, flatShading: true });
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.4, 4), finMat);
  tail.rotation.z = Math.PI / 2;
  tail.position.set(-0.8, 0.55, 0);
  tail.scale.set(1, 1, 0.35);
  tail.castShadow = true;
  g.add(tail);

  // 背びれ
  const finTop = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.22, 4), finMat);
  finTop.position.set(0.05, 0.95, 0);
  finTop.rotation.x = Math.PI;
  finTop.scale.set(1, 1, 0.3);
  g.add(finTop);

  // 焼き目の縁
  const edge = new THREE.Mesh(
    new THREE.TorusGeometry(0.5, 0.05, 6, 20),
    new THREE.MeshStandardMaterial({ color: 0x7a4a20, flatShading: true })
  );
  edge.position.set(0.05, 0.55, 0);
  edge.scale.set(1.3, 0.85, 1);
  g.add(edge);

  // 忍者の鉢巻
  const band = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.08, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x1a1a1a, flatShading: true })
  );
  band.position.set(0.32, 0.66, 0.6);
  g.add(band);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a1a0a });
  [-0.13, 0.13].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eye.position.set(ex + 0.32, 0.55, 0.66);
    g.add(eye);
  });

  return g;
}

function buildTaiyakiNinjaEvolved() {
  const g = buildTaiyakiNinja();
  addAuraRing(g, 0xff5522, 0.02, 0.85);
  // 二尾化(特上の証)
  const tail2 = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.3, 4),
    new THREE.MeshStandardMaterial({ color: 0xa8702e, flatShading: true })
  );
  tail2.rotation.z = Math.PI / 2;
  tail2.position.set(-0.85, 0.7, 0.18);
  tail2.scale.set(1, 1, 0.35);
  g.add(tail2);
  return g;
}

/** みたらし団子三兄弟 (自然属性) */
function buildMitarashiDangoTrio() {
  const g = new THREE.Group();
  const dangoMat = new THREE.MeshStandardMaterial({ color: 0xf0e0c0, flatShading: true });
  const glazeMat = new THREE.MeshStandardMaterial({ color: 0x8a5a28, flatShading: true, transparent: true, opacity: 0.5 });
  const eyeMat   = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });

  [0.32, 0.72, 1.12].forEach(y => {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), dangoMat);
    ball.position.y = y;
    ball.castShadow = true;
    g.add(ball);

    const glaze = new THREE.Mesh(new THREE.SphereGeometry(0.335, 12, 10), glazeMat);
    glaze.position.y = y;
    g.add(glaze);

    [-0.1, 0.1].forEach(ex => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), eyeMat);
      eye.position.set(ex, y + 0.02, 0.3);
      g.add(eye);
    });
    const mouth = new THREE.Mesh(
      new THREE.TorusGeometry(0.035, 0.01, 5, 8, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x6a3a18 })
    );
    mouth.position.set(0, y - 0.08, 0.31);
    mouth.rotation.z = Math.PI;
    g.add(mouth);
  });

  // 竹串
  const skewer = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6),
    new THREE.MeshStandardMaterial({ color: 0xc8a878, flatShading: true })
  );
  skewer.position.y = 0.7;
  g.add(skewer);

  return g;
}

function buildMitarashiDangoTrioEvolved() {
  const g = buildMitarashiDangoTrio();
  addAuraRing(g, 0x4fae4f, 0.02, 0.6);
  const sesameMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
  [0.32, 0.72, 1.12].forEach(y => {
    for (let i = 0; i < 4; i++) {
      const angle  = Math.random() * Math.PI * 2;
      const sesame = new THREE.Mesh(new THREE.SphereGeometry(0.018, 4, 4), sesameMat);
      sesame.position.set(Math.cos(angle) * 0.28, y + (Math.random() - 0.5) * 0.2, Math.sin(angle) * 0.28);
      g.add(sesame);
    }
  });
  return g;
}

/** 羊羹将軍 (ステージ2ボス。闇属性) */
function buildYokanGeneral(opts = {}) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x4a1a20, flatShading: true, roughness: 0.4 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.1, 0.7), bodyMat);
  body.position.y = 0.65;
  body.castShadow = true;
  g.add(body);

  // つや (羊羹らしい照り)
  const shine = new THREE.Mesh(
    new THREE.BoxGeometry(1.01, 1.11, 0.02),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16 })
  );
  shine.position.set(0, 0.65, 0.36);
  g.add(shine);

  // 兜
  const kabutoMat = new THREE.MeshStandardMaterial({ color: 0x3a2a18, flatShading: true, metalness: 0.3, roughness: 0.5 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), kabutoMat);
  dome.position.y = 1.28;
  dome.castShadow = true;
  g.add(dome);

  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4a838, metalness: 0.4, roughness: 0.4, flatShading: true });
  const crescent = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.045, 6, 12, Math.PI), goldMat);
  crescent.position.set(0, 1.55, 0.05);
  crescent.rotation.x = Math.PI / 2;
  g.add(crescent);

  // 眉
  const browMat = new THREE.MeshStandardMaterial({ color: 0x1a0a08 });
  [-0.16, 0.16].forEach((ex, idx) => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.05), browMat);
    brow.position.set(ex, 1.08, 0.37);
    brow.rotation.z = idx === 0 ? 0.3 : -0.3;
    g.add(brow);
  });

  // 2026/08/04 修正: 敵として出会う時は赤くこわい目、なかまになった後は赤い目のままだと
  // 怖がられてしまうという指摘があったため、味方表示のとき(opts.ally)は落ち着いた色にする
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a1a10 : 0xff3020 });
  [-0.16, 0.16].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), eyeMat);
    eye.position.set(ex, 0.98, 0.37);
    g.add(eye);
  });

  // 背中の軍旗
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 1.0, 6),
    new THREE.MeshStandardMaterial({ color: 0x5a4028 })
  );
  pole.position.set(0, 1.3, -0.4);
  g.add(pole);
  const flag = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.4, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x8a2020, flatShading: true })
  );
  flag.position.set(0.16, 1.55, -0.4);
  g.add(flag);

  return g;
}

function buildYokanGeneralEvolved(opts = {}) {
  const g = buildYokanGeneral(opts);
  addAuraRing(g, 0x8a3fe0, 0.02, 1.0);
  const shoulder = new THREE.Mesh(
    new THREE.BoxGeometry(0.25, 0.12, 0.4),
    new THREE.MeshStandardMaterial({ color: 0xd4a838, metalness: 0.4, roughness: 0.4, flatShading: true })
  );
  shoulder.position.set(0, 1.05, 0);
  g.add(shoulder);
  return g;
}

/* ---------------------------------------------------------
   ステージ3(フルーツパーラーのしま)専用モンスター (2026/07/28 追加)
--------------------------------------------------------- */

/** いちごスライム (水属性) */
function buildStrawberrySlime() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xff3f5f, flatShading: true });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 12), bodyMat);
  body.scale.set(1, 0.85, 1);
  body.position.y = 0.42;
  body.castShadow = true;
  g.add(body);

  // つや
  const shine = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 })
  );
  shine.position.set(-0.2, 0.62, 0.32);
  g.add(shine);

  // 種つぶ
  const seedMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
  for (let i = 0; i < 10; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi   = Math.random() * Math.PI * 0.6 + 0.15;
    const seed  = new THREE.Mesh(new THREE.SphereGeometry(0.028, 5, 5), seedMat);
    seed.position.set(
      Math.sin(phi) * Math.cos(theta) * 0.49,
      0.42 + Math.cos(phi) * 0.41,
      Math.sin(phi) * Math.sin(theta) * 0.49
    );
    g.add(seed);
  }

  // ヘタ (葉っぱ5枚)
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x4a9c4a, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const leaf  = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 4), leafMat);
    leaf.position.set(Math.cos(angle) * 0.13, 0.85, Math.sin(angle) * 0.13);
    leaf.rotation.x = 0.5 * Math.cos(angle + Math.PI / 2);
    leaf.rotation.z = 0.5 * Math.sin(angle + Math.PI / 2);
    g.add(leaf);
  }

  // 目・ハイライト
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  const hlMat  = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.16, 0.16].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 10), eyeMat);
    eye.position.set(ex, 0.46, 0.44);
    g.add(eye);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), hlMat);
    hl.position.set(ex + 0.02, 0.49, 0.48);
    g.add(hl);
  });

  // 口
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.04, 0.011, 6, 10, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x9c1a30 })
  );
  mouth.position.set(0, 0.34, 0.47);
  mouth.rotation.x = Math.PI;
  g.add(mouth);

  // ほっぺ
  const blush = new THREE.MeshBasicMaterial({ color: 0xffb0c0, transparent: true, opacity: 0.55 });
  [-0.34, 0.34].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.07, 12), blush);
    cheek.position.set(ex, 0.4, 0.4);
    cheek.rotation.y = ex < 0 ? -0.7 : 0.7;
    g.add(cheek);
  });

  return g;
}

function buildStrawberrySlimeEvolved() {
  const g = buildStrawberrySlime();
  addAuraRing(g, 0x3fa8ff, 0.02, 0.55);
  // つぶつぶがきらめく大粒の種を追加
  const bigSeedMat = new THREE.MeshBasicMaterial({ color: 0xfff2a0 });
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2;
    const seed  = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), bigSeedMat);
    seed.position.set(Math.cos(angle) * 0.5, 0.5, Math.sin(angle) * 0.5);
    g.add(seed);
  }
  return g;
}

/** パイナップル鎧武者 (火属性) */
function buildPineappleWarrior() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd9a52c, flatShading: true, roughness: 0.5 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.95, 12), bodyMat);
  body.position.y = 0.68;
  body.castShadow = true;
  g.add(body);

  // 鎧の菱形模様 (斜めの帯を2方向に交差させる)
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xb9821c, flatShading: true, roughness: 0.5 });
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      [0.5, -0.5].forEach(dir => {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.32, 0.05), plateMat);
        const r = 0.41;
        strip.position.set(Math.cos(angle) * r, 0.35 + row * 0.3, Math.sin(angle) * r);
        strip.rotation.y = -angle;
        strip.rotation.z = dir * 0.9;
        g.add(strip);
      });
    }
  }

  // 葉の冠 (トゲトゲの葉っぱが上に広がる)
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3f8a3f, flatShading: true });
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2;
    const leaf  = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.5, 4), leafMat);
    const outward = i % 2 === 0 ? 0.55 : 0.3;
    leaf.position.set(Math.cos(angle) * outward * 0.3, 1.28, Math.sin(angle) * outward * 0.3);
    leaf.rotation.x = Math.cos(angle) * outward;
    leaf.rotation.z = Math.sin(angle) * outward;
    g.add(leaf);
  }

  // 脚
  const legMat = new THREE.MeshStandardMaterial({ color: 0x8a5a1c, flatShading: true });
  [-0.16, 0.16].forEach(ex => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.24, 8), legMat);
    leg.position.set(ex, 0.12, 0);
    g.add(leg);
  });

  // りりしい眉+目
  const browMat = new THREE.MeshStandardMaterial({ color: 0x3a2408 });
  [-0.14, 0.14].forEach((ex, idx) => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.04, 0.04), browMat);
    brow.position.set(ex, 0.86, 0.36);
    brow.rotation.z = idx === 0 ? 0.35 : -0.35;
    g.add(brow);
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a1a08 });
  [-0.14, 0.14].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), eyeMat);
    eye.position.set(ex, 0.78, 0.37);
    g.add(eye);
  });

  // 葉の剣 (右手側に構える)
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x3f8a3f, flatShading: true });
  const blade = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.65, 4), bladeMat);
  blade.position.set(0.46, 0.55, 0.1);
  blade.rotation.z = -0.7;
  g.add(blade);

  return g;
}

function buildPineappleWarriorEvolved() {
  const g = buildPineappleWarrior();
  addAuraRing(g, 0xff5522, 0.02, 0.55);
  const shoulder = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.1, 0.5),
    new THREE.MeshStandardMaterial({ color: 0xffd24a, metalness: 0.3, roughness: 0.4, flatShading: true })
  );
  shoulder.position.y = 1.02;
  g.add(shoulder);
  return g;
}

/** ぶどう妖精トリオ (闇属性) */
function buildGrapeFairyTrio() {
  const g = new THREE.Group();
  const berryMat = new THREE.MeshStandardMaterial({ color: 0x7c4fae, flatShading: true });
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 });
  const eyeMat   = new THREE.MeshBasicMaterial({ color: 0x1a1a2a });
  const wingMat  = new THREE.MeshStandardMaterial({ color: 0xd8c8f0, flatShading: true, transparent: true, opacity: 0.75 });

  const positions = [
    { x: -0.3, z: 0.15, y: 0.42, s: 1.0 },
    { x: 0.3,  z: 0.15, y: 0.42, s: 1.0 },
    { x: 0,    z: -0.2, y: 0.68, s: 0.85 },
  ];
  positions.forEach(p => {
    const berry = new THREE.Mesh(new THREE.SphereGeometry(0.26 * p.s, 12, 10), berryMat);
    berry.position.set(p.x, p.y, p.z);
    berry.castShadow = true;
    g.add(berry);

    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.06 * p.s, 6, 6), shineMat);
    shine.position.set(p.x - 0.1 * p.s, p.y + 0.1 * p.s, p.z + 0.2 * p.s);
    g.add(shine);

    [-0.09, 0.09].forEach(ex => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035 * p.s, 6, 6), eyeMat);
      eye.position.set(p.x + ex * p.s, p.y, p.z + 0.24 * p.s);
      g.add(eye);
    });

    // 羽
    [-1, 1].forEach(dir => {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.09 * p.s, 0.22 * p.s, 3), wingMat);
      wing.position.set(p.x + dir * 0.24 * p.s, p.y + 0.08 * p.s, p.z);
      wing.rotation.z = dir * 1.1;
      wing.rotation.x = 0.3;
      g.add(wing);
    });
  });

  // つるとリーフ (3粒をつなぐ)
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x4a7c3f, flatShading: true });
  const vine = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.025, 6, 12, Math.PI * 1.3), vineMat);
  vine.position.set(0, 0.78, -0.05);
  vine.rotation.x = Math.PI / 2.2;
  g.add(vine);
  const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 4), vineMat);
  leaf.position.set(0, 0.95, -0.15);
  leaf.rotation.x = -0.6;
  g.add(leaf);

  return g;
}

function buildGrapeFairyTrioEvolved() {
  const g = buildGrapeFairyTrio();
  addAuraRing(g, 0x8a3fe0, 0.02, 0.6);
  const sparkleMat = new THREE.MeshBasicMaterial({ color: 0xffe9ff });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const sparkle = new THREE.Mesh(new THREE.OctahedronGeometry(0.03), sparkleMat);
    sparkle.position.set(Math.cos(angle) * 0.5, 0.55 + Math.random() * 0.3, Math.sin(angle) * 0.5);
    g.add(sparkle);
  }
  return g;
}

/** マスクメロン将軍 (ステージ3ボス。自然属性) */
function buildMelonGeneral(opts = {}) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x8fbf5a, flatShading: true, roughness: 0.5 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.65, 16, 14), bodyMat);
  body.position.y = 0.85;
  body.castShadow = true;
  g.add(body);

  // 網目模様 (トーラスを何本も交差させる)
  const netMat = new THREE.MeshStandardMaterial({ color: 0xe8f0c8, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.02, 6, 20), netMat);
    ring.position.y = 0.85;
    ring.rotation.x = Math.PI / 2;
    ring.rotation.z = (i / 5) * Math.PI;
    g.add(ring);
  }
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5 - i * 0.15, 0.02, 6, 20), netMat);
    ring.position.y = 0.35 + i * 0.5;
    g.add(ring);
  }

  // へた(将軍の兜がわり)
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x6a4a28, flatShading: true });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.3, 8), stemMat);
  stem.position.y = 1.55;
  g.add(stem);
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4a838, metalness: 0.4, roughness: 0.4, flatShading: true });
  const crown = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 6, 14, Math.PI), goldMat);
  crown.position.set(0, 1.42, 0.02);
  crown.rotation.x = Math.PI / 2;
  g.add(crown);

  // 肩あて
  [-0.6, 0.6].forEach(ex => {
    const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.15, 0.3), goldMat);
    shoulder.position.set(ex, 1.05, 0);
    g.add(shoulder);
  });

  // 眉+目 (いかつい表情)
  const browMat = new THREE.MeshStandardMaterial({ color: 0x2a3a18 });
  [-0.2, 0.2].forEach((ex, idx) => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.06), browMat);
    brow.position.set(ex, 1.05, 0.58);
    brow.rotation.z = idx === 0 ? 0.35 : -0.35;
    g.add(brow);
  });
  // 2026/08/04 修正: なかまになった後も赤い目のままだと怖い印象になるため、
  // 味方表示のとき(opts.ally)は落ち着いた色にする
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a3a18 : 0xff5020 });
  [-0.2, 0.2].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), eyeMat);
    eye.position.set(ex, 0.92, 0.6);
    g.add(eye);
  });
  const mouth = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.05, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x2a3a18 })
  );
  mouth.position.set(0, 0.72, 0.62);
  g.add(mouth);

  // 脚
  [-0.28, 0.28].forEach(ex => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.3, 8), stemMat);
    leg.position.set(ex, 0.15, 0);
    g.add(leg);
  });

  return g;
}

function buildMelonGeneralEvolved(opts = {}) {
  const g = buildMelonGeneral(opts);
  addAuraRing(g, 0x4fae4f, 0.02, 1.0);
  const cape = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.9, 0.04),
    new THREE.MeshStandardMaterial({ color: 0x3f6a2f, flatShading: true, side: THREE.DoubleSide })
  );
  cape.position.set(0, 0.85, -0.6);
  g.add(cape);
  return g;
}

/* ---------------------------------------------------------
   ステージ4(カニ軍団のしま)専用モンスター (2026/07/28 追加)
--------------------------------------------------------- */

/** カニマン (水属性・雑魚専用。ステージ4は雑魚をこの1種に絞る方針) */
function buildCrabMan() {
  const g = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xd94a2a, flatShading: true, roughness: 0.55 });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), shellMat);
  shell.rotation.x = Math.PI;
  shell.position.y = 0.62;
  shell.castShadow = true;
  g.add(shell);

  // おなか(下側の淡い色)
  const bellyMat = new THREE.MeshStandardMaterial({ color: 0xf0c8a0, flatShading: true });
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), bellyMat);
  belly.position.y = 0.42;
  g.add(belly);

  // 脚 (左右3本ずつ、横に張り出す)
  const legMat = new THREE.MeshStandardMaterial({ color: 0xb93a1e, flatShading: true });
  for (let i = 0; i < 3; i++) {
    [-1, 1].forEach(side => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.4, 5), legMat);
      const z = -0.15 + i * 0.16;
      leg.position.set(side * 0.42, 0.28, z);
      leg.rotation.z = side * 1.0;
      leg.rotation.x = 0.3;
      g.add(leg);
    });
  }

  // 大きなハサミ (左右)
  const clawMat = new THREE.MeshStandardMaterial({ color: 0xe85838, flatShading: true });
  [-1, 1].forEach(side => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.3, 8), clawMat);
    arm.position.set(side * 0.56, 0.55, 0.28);
    arm.rotation.z = side * 0.6;
    g.add(arm);

    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), clawMat);
    palm.position.set(side * 0.72, 0.42, 0.44);
    g.add(palm);

    for (let p = 0; p < 2; p++) {
      const pincer = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 5), clawMat);
      pincer.position.set(side * 0.72 + (p === 0 ? side * 0.05 : side * -0.02), 0.42 + (p === 0 ? 0.09 : -0.09), 0.6);
      pincer.rotation.x = Math.PI / 2 + (p === 0 ? -0.25 : 0.25);
      g.add(pincer);
    }
  });

  // 目 (にょきっと伸びた目玉)
  const eyeStalkMat = new THREE.MeshStandardMaterial({ color: 0xd94a2a, flatShading: true });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a1a10 });
  [-0.13, 0.13].forEach(ex => {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.22, 6), eyeStalkMat);
    stalk.position.set(ex, 0.94, 0.32);
    stalk.rotation.x = -0.35;
    g.add(stalk);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    eye.position.set(ex, 1.03, 0.42);
    g.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), eyeMat);
    pupil.position.set(ex, 1.03, 0.46);
    g.add(pupil);
  });

  // 口の泡
  const bubble = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 })
  );
  bubble.position.set(0, 0.5, 0.5);
  g.add(bubble);

  return g;
}

function buildCrabManEvolved() {
  const g = buildCrabMan();
  addAuraRing(g, 0x2f8ac0, 0.02, 0.55);
  const shineMat = new THREE.MeshBasicMaterial({ color: 0xffe8a0, transparent: true, opacity: 0.7 });
  const shine = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), shineMat);
  shine.position.set(-0.15, 0.85, 0.35);
  g.add(shine);
  return g;
}

/** ケガ二マン (水属性・ステージ4ボス。「毛ガニ」をもじった、より大きく毛深いカニ) */
function buildKeganiMan() {
  const g = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x8a4a2a, flatShading: true, roughness: 0.7 });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.78, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), shellMat);
  shell.rotation.x = Math.PI;
  shell.position.y = 0.92;
  shell.castShadow = true;
  g.add(shell);

  // 甲羅の毛(細いトゲトゲを無数に生やして「毛ガニ」感を出す)
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x5a2c14, flatShading: true });
  for (let i = 0; i < 40; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi   = Math.random() * Math.PI * 0.55;
    const hair  = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.13, 4), hairMat);
    const px = Math.sin(phi) * Math.cos(theta) * 0.78;
    const pz = Math.sin(phi) * Math.sin(theta) * 0.78;
    const py = 0.92 + Math.cos(phi) * 0.78;
    hair.position.set(px, py, pz);
    hair.lookAt(px * 2, py + 0.9, pz * 2);
    hair.rotateX(Math.PI / 2);
    g.add(hair);
  }

  // おなか
  const bellyMat = new THREE.MeshStandardMaterial({ color: 0xd8a878, flatShading: true });
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.66, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), bellyMat);
  belly.position.y = 0.62;
  g.add(belly);

  // 脚 (左右4本ずつ、太くたくましい)
  const legMat = new THREE.MeshStandardMaterial({ color: 0x6a3218, flatShading: true });
  for (let i = 0; i < 4; i++) {
    [-1, 1].forEach(side => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.55, 6), legMat);
      const z = -0.28 + i * 0.19;
      leg.position.set(side * 0.62, 0.35, z);
      leg.rotation.z = side * 1.0;
      leg.rotation.x = 0.3;
      g.add(leg);
    });
  }

  // 巨大なハサミ (左右。武者風に構える)
  const clawMat = new THREE.MeshStandardMaterial({ color: 0xb9542e, flatShading: true, roughness: 0.5 });
  [-1, 1].forEach(side => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.5, 8), clawMat);
    arm.position.set(side * 0.88, 0.85, 0.4);
    arm.rotation.z = side * 0.7;
    g.add(arm);

    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), clawMat);
    palm.position.set(side * 1.14, 0.62, 0.68);
    g.add(palm);

    for (let p = 0; p < 2; p++) {
      const pincer = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.4, 5), clawMat);
      pincer.position.set(side * 1.14 + (p === 0 ? side * 0.08 : side * -0.03), 0.62 + (p === 0 ? 0.16 : -0.16), 0.98);
      pincer.rotation.x = Math.PI / 2 + (p === 0 ? -0.3 : 0.3);
      g.add(pincer);
    }
  });

  // 目 (赤く光る、いかつい目)
  const eyeStalkMat = new THREE.MeshStandardMaterial({ color: 0x8a4a2a, flatShading: true });
  [-0.2, 0.2].forEach(ex => {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.32, 6), eyeStalkMat);
    stalk.position.set(ex, 1.42, 0.46);
    stalk.rotation.x = -0.35;
    g.add(stalk);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3020 }));
    eye.position.set(ex, 1.56, 0.6);
    g.add(eye);
  });

  return g;
}

function buildKeganiManEvolved() {
  const g = buildKeganiMan();
  addAuraRing(g, 0x2f8ac0, 0.02, 1.1);
  const crown = new THREE.Mesh(
    new THREE.TorusGeometry(0.35, 0.05, 6, 14, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xd4a838, metalness: 0.4, roughness: 0.4, flatShading: true })
  );
  crown.position.set(0, 1.6, 0.05);
  crown.rotation.x = Math.PI / 2;
  g.add(crown);
  return g;
}

/* ---------------------------------------------------------
   ステージ5(海の精霊の修行の場)専用モンスター (2026/07/28 追加)
   どちらも精霊が生み出した幻/分身なので、つかまえることはできない(uncatchable)。
--------------------------------------------------------- */

/** 水しぶきの分身 (水属性・雑魚専用。半透明の水でできた修行相手) */
function buildWaterEcho() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x6fd0e8, transparent: true, opacity: 0.62, flatShading: true, roughness: 0.2,
  });
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.1, 10), bodyMat);
  body.position.y = 0.6;
  body.castShadow = true;
  g.add(body);

  // 水面のような波打つ縁を裾に
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x9fe6f5, transparent: true, opacity: 0.5, flatShading: true });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), rimMat);
    drop.position.set(Math.cos(angle) * 0.38, 0.12, Math.sin(angle) * 0.38);
    g.add(drop);
  }

  // 顔(ぼんやり光る目だけ)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
  [-0.1, 0.1].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), eyeMat);
    eye.position.set(ex, 0.72, 0.32);
    g.add(eye);
  });

  return g;
}

function buildWaterEchoEvolved() {
  const g = buildWaterEcho();
  addAuraRing(g, 0xffffff, 0.02, 0.5);
  return g;
}

/** 海の精霊 (水属性・ステージ5ボス。修行をつける精霊そのもの) */
function buildSeaSpirit() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x2ea8c8, transparent: true, opacity: 0.72, flatShading: true, roughness: 0.15,
  });
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.7, 12), bodyMat);
  body.position.y = 0.95;
  body.castShadow = true;
  g.add(body);

  // まとう水のリング(3枚、高さを変えて浮かせる)
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x9fe6f5, transparent: true, opacity: 0.55, flatShading: true });
  [0.5, 0.95, 1.4].forEach((y, i) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5 - i * 0.08, 0.035, 6, 20), ringMat);
    ring.position.y = y;
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
  });

  // 髪のように伸びる水の筋
  const streamMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const stream = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.5, 4), streamMat);
    stream.position.set(Math.cos(angle) * 0.15, 1.75, Math.sin(angle) * 0.15);
    stream.rotation.x = -0.5;
    g.add(stream);
  }

  // 顔(光る目、静かな表情)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.13, 0.13].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), eyeMat);
    eye.position.set(ex, 1.15, 0.42);
    g.add(eye);
  });

  return g;
}

function buildSeaSpiritEvolved() {
  const g = buildSeaSpirit();
  addAuraRing(g, 0xffffff, 0.02, 1.0);
  return g;
}

/* ===========================================================
   ステージ6(魚介のしま)専用モンスター (2026/08/04 追加)
   雑魚5種+ボス1種。テーマは「お寿司・海の幸」。
=========================================================== */

/** さけにぎり坊や (水属性) */
function buildSakeNigiriKid() {
  const g = new THREE.Group();
  // しゃり(ごはん)
  const riceMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, flatShading: true, roughness: 0.9 });
  const rice = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.4), riceMat);
  rice.position.y = 0.3;
  rice.castShadow = true;
  g.add(rice);
  // 米つぶ感(小さい球を散らす)
  const grainMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true });
  for (let i = 0; i < 8; i++) {
    const grain = new THREE.Mesh(new THREE.SphereGeometry(0.035, 5, 5), grainMat);
    grain.position.set((Math.random() - 0.5) * 0.5, 0.14 + Math.random() * 0.3, (Math.random() - 0.5) * 0.32);
    g.add(grain);
  }
  // サーモン(切り身)
  const salmonMat = new THREE.MeshStandardMaterial({ color: 0xff8f6a, flatShading: true, roughness: 0.6 });
  const salmon = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.22, 0.42), salmonMat);
  salmon.position.y = 0.55;
  salmon.castShadow = true;
  g.add(salmon);
  // 脂のすじ
  const fatMat = new THREE.MeshBasicMaterial({ color: 0xffe0d0 });
  for (let i = 0; i < 3; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.03), fatMat);
    stripe.position.set(0, 0.6, -0.14 + i * 0.13);
    stripe.rotation.y = 0.3;
    g.add(stripe);
  }
  // のり(帯)
  const noriMat = new THREE.MeshStandardMaterial({ color: 0x1a2a1a, flatShading: true });
  const nori = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.14, 0.46), noriMat);
  nori.position.y = 0.42;
  g.add(nori);
  // 目
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
  [-0.15, 0.15].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eye.position.set(ex, 0.58, 0.22);
    g.add(eye);
  });
  // ほっぺ
  const blush = new THREE.MeshBasicMaterial({ color: 0xff9090, transparent: true, opacity: 0.6 });
  [-0.26, 0.26].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.05, 10), blush);
    cheek.position.set(ex, 0.52, 0.21);
    cheek.rotation.y = ex < 0 ? -0.6 : 0.6;
    g.add(cheek);
  });
  return g;
}
function buildSakeNigiriKidEvolved() {
  const g = buildSakeNigiriKid();
  addAuraRing(g, 0x3fa8ff, 0.02, 0.45);
  const crown = new THREE.Mesh(
    new THREE.ConeGeometry(0.08, 0.14, 5),
    new THREE.MeshStandardMaterial({ color: 0xffcf5a, flatShading: true })
  );
  crown.position.set(0, 0.74, 0);
  g.add(crown);
  return g;
}

/** たこやきボンバー (火属性) */
function buildTakoyakiBomber() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xc98a3e, flatShading: true, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), bodyMat);
  body.position.y = 0.42;
  body.castShadow = true;
  g.add(body);
  // ソースのつや
  const sauceMat = new THREE.MeshStandardMaterial({ color: 0x5a2a10, flatShading: true, roughness: 0.3 });
  const sauceCap = new THREE.Mesh(new THREE.SphereGeometry(0.43, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2.2), sauceMat);
  sauceCap.position.y = 0.5;
  g.add(sauceCap);
  // マヨのジグザグ
  const mayoMat = new THREE.MeshBasicMaterial({ color: 0xfff2d8 });
  for (let i = 0; i < 4; i++) {
    const drip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.28), mayoMat);
    drip.position.set(-0.24 + i * 0.16, 0.68, 0);
    drip.rotation.y = Math.PI / 2;
    g.add(drip);
  }
  // かつおぶし(ゆらゆら揺れる小片)
  const flakeMat = new THREE.MeshStandardMaterial({ color: 0xe8c890, flatShading: true, side: THREE.DoubleSide });
  const flakes = [];
  for (let i = 0; i < 5; i++) {
    const flake = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.14), flakeMat);
    const angle = (i / 5) * Math.PI * 2;
    flake.position.set(Math.cos(angle) * 0.12, 0.78, Math.sin(angle) * 0.12);
    flake.rotation.x = -0.3;
    flakes.push(flake);
    g.add(flake);
  }
  g.userData.flakes = flakes;
  // 導火線(ボンバーらしさ)
  const fuseMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, flatShading: true });
  const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 6), fuseMat);
  fuse.position.set(0, 0.88, 0);
  g.add(fuse);
  const spark = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffd040 })
  );
  spark.position.set(0, 0.97, 0);
  g.add(spark);
  // 目
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a1008 });
  [-0.13, 0.13].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), eyeMat);
    eye.position.set(ex, 0.44, 0.38);
    g.add(eye);
  });
  return g;
}
function buildTakoyakiBomberEvolved() {
  const g = buildTakoyakiBomber();
  addAuraRing(g, 0xff8020, 0.02, 0.5);
  return g;
}

/** まぐろ一太刀 (闇属性) */
function buildMaguroIttachi() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd6304a, flatShading: true, roughness: 0.55 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.68, 0.34), bodyMat);
  body.position.y = 0.5;
  body.castShadow = true;
  g.add(body);
  // 大トロの霜降り模様
  const fatMat = new THREE.MeshBasicMaterial({ color: 0xffb0b8 });
  for (let i = 0; i < 5; i++) {
    const marble = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.02, 0.02), fatMat);
    marble.position.set(0, 0.28 + i * 0.11, 0.175);
    marble.rotation.z = (Math.random() - 0.5) * 0.5;
    g.add(marble);
  }
  // はちまき
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xf0f0f0, flatShading: true });
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.1, 0.36), bandMat);
  band.position.y = 0.86;
  g.add(band);
  const bandDot = new THREE.Mesh(
    new THREE.CircleGeometry(0.05, 10),
    new THREE.MeshBasicMaterial({ color: 0xc8362a })
  );
  bandDot.position.set(0, 0.86, 0.185);
  g.add(bandDot);
  // 刀(一太刀の名の通り、小さな刃を構える)
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xd8e0e8, flatShading: true, metalness: 0.3, roughness: 0.3 });
  const blade = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.55, 4), bladeMat);
  blade.position.set(0.42, 0.55, 0.1);
  blade.rotation.z = -0.9;
  g.add(blade);
  const hilt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 0.16, 6),
    new THREE.MeshStandardMaterial({ color: 0x3a2418, flatShading: true })
  );
  hilt.position.set(0.24, 0.32, 0.1);
  hilt.rotation.z = -0.9;
  g.add(hilt);
  // 目(鋭い三角)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.14, 0.14].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.03, 3), eyeMat);
    eye.position.set(ex, 0.62, 0.175);
    eye.rotation.x = Math.PI / 2;
    eye.rotation.z = ex < 0 ? 0.4 : -0.4;
    g.add(eye);
  });
  return g;
}
function buildMaguroIttachiEvolved() {
  const g = buildMaguroIttachi();
  addAuraRing(g, 0x8a3fe0, 0.02, 0.6);
  return g;
}

/** えびフライ兵士 (火属性) */
function buildEbiFrySoldier() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe8b860, flatShading: true, roughness: 0.85 });
  // えびの丸まった体をトーラスの一部で表現
  const body = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.19, 10, 16, Math.PI * 1.3), bodyMat);
  body.rotation.x = Math.PI / 2;
  body.rotation.z = 0.3;
  body.position.y = 0.5;
  body.castShadow = true;
  g.add(body);
  // 衣のツブツブ
  const crumbMat = new THREE.MeshStandardMaterial({ color: 0xf0d090, flatShading: true });
  for (let i = 0; i < 10; i++) {
    const crumb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 5, 5), crumbMat);
    const t = Math.random() * Math.PI * 1.3;
    crumb.position.set(
      Math.cos(t) * 0.34,
      0.5 + Math.sin(t) * 0.34,
      (Math.random() - 0.5) * 0.3
    );
    g.add(crumb);
  }
  // しっぽ(尾びれ)
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xd8443a, flatShading: true });
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.2, 4), tailMat);
  tail.position.set(0.36, 0.18, 0);
  tail.rotation.z = 1.6;
  g.add(tail);
  // 兵士のかぶと
  const helmMat = new THREE.MeshStandardMaterial({ color: 0x8a8a90, flatShading: true, metalness: 0.4, roughness: 0.4 });
  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8, 0, Math.PI * 2, 0, Math.PI / 1.8), helmMat);
  helm.position.set(-0.3, 0.78, 0);
  g.add(helm);
  const spike = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.14, 5), helmMat);
  spike.position.set(-0.3, 0.95, 0);
  g.add(spike);
  // 目
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a1008 });
  [-0.05, 0.05].forEach(ez => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), eyeMat);
    eye.position.set(-0.3, 0.68, ez + 0.1);
    g.add(eye);
  });
  return g;
}
function buildEbiFrySoldierEvolved() {
  const g = buildEbiFrySoldier();
  addAuraRing(g, 0xff8020, 0.02, 0.5);
  return g;
}

/** いくらの大群 (自然属性、複数の粒が群れているタイプ) */
function buildIkuraSwarm() {
  const g = new THREE.Group();
  const eggMat = new THREE.MeshStandardMaterial({ color: 0xff7a2a, flatShading: true, roughness: 0.25, transparent: true, opacity: 0.92 });
  const positions = [
    [0, 0.32, 0, 0.22], [-0.26, 0.42, 0.1, 0.16], [0.26, 0.4, -0.08, 0.17],
    [-0.15, 0.6, -0.15, 0.14], [0.18, 0.62, 0.12, 0.15], [0, 0.78, 0, 0.12],
  ];
  positions.forEach(([x, y, z, r]) => {
    const egg = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 10), eggMat);
    egg.position.set(x, y, z);
    egg.castShadow = true;
    g.add(egg);
    // ハイライト(つや)
    const hl = new THREE.Mesh(
      new THREE.SphereGeometry(r * 0.28, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffe0b0, transparent: true, opacity: 0.8 })
    );
    hl.position.set(x - r * 0.35, y + r * 0.35, z + r * 0.6);
    g.add(hl);
  });
  // リーダー格の一番大きな粒に顔をつける
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x6a2a10 });
  [-0.07, 0.07].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), eyeMat);
    eye.position.set(ex, 0.35, 0.2);
    g.add(eye);
  });
  return g;
}
function buildIkuraSwarmEvolved() {
  const g = buildIkuraSwarm();
  addAuraRing(g, 0x4a9c4a, 0.02, 0.55);
  return g;
}

/** うに大王 (ステージ6ボス。水属性) */
function buildUniKing(opts = {}) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x241830, flatShading: true, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 14), bodyMat);
  body.position.y = 0.72;
  body.castShadow = true;
  g.add(body);
  // とげ(スパイク)を全方位に生やす
  const spikeMat = new THREE.MeshStandardMaterial({ color: 0x120a18, flatShading: true });
  for (let i = 0; i < 26; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi   = Math.acos(2 * Math.random() - 1);
    const len   = 0.28 + Math.random() * 0.18;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.045, len, 5), spikeMat);
    const dir = new THREE.Vector3(
      Math.sin(phi) * Math.cos(theta),
      Math.cos(phi),
      Math.sin(phi) * Math.sin(theta)
    );
    spike.position.copy(dir.clone().multiplyScalar(0.6));
    spike.position.y += 0.72;
    spike.lookAt(dir.clone().multiplyScalar(2).add(new THREE.Vector3(0, 0.72, 0)));
    spike.rotateX(Math.PI / 2);
    g.add(spike);
  }
  // 王冠のとげ(頭頂に大きめ5本)
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffcf3a, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const cSpike = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 5), crownMat);
    cSpike.position.set(Math.cos(angle) * 0.18, 1.28, Math.sin(angle) * 0.18);
    g.add(cSpike);
  }
  // 目 (2026/08/04: なかまになった後は落ち着いた色にする)
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a1a3a : 0xff2050 });
  [-0.2, 0.2].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), eyeMat);
    eye.position.set(ex, 0.78, 0.56);
    g.add(eye);
    const hl = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    hl.position.set(ex + 0.025, 0.81, 0.6);
    g.add(hl);
  });
  // 口
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.09, 0.02, 6, 12, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x5a1030 })
  );
  mouth.position.set(0, 0.58, 0.58);
  mouth.rotation.x = Math.PI;
  g.add(mouth);
  return g;
}
function buildUniKingEvolved(opts = {}) {
  const g = buildUniKing(opts);
  addAuraRing(g, 0xff2050, 0.02, 1.1);
  return g;
}

/* ===========================================================
   ステージ7(焼肉の島)専用モンスター (2026/08/05 追加)
   雑魚5種+ボス1種。テーマは「お肉・焼肉」。溶岩グリルの演出で、
   これまでのパステル系のステージから一転、焦げ茶・赤・黒主体の
   引き締まった配色にしている。
=========================================================== */

/** ハンバーグ小僧 (火属性) */
function buildHambaguKid() {
  const g = new THREE.Group();
  const pattyMat = new THREE.MeshStandardMaterial({ color: 0x4a2a18, flatShading: true, roughness: 0.7 });
  const patty = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 10), pattyMat);
  patty.scale.set(1, 0.6, 1);
  patty.position.y = 0.32;
  patty.castShadow = true;
  g.add(patty);
  // グリル網目模様
  const grillMat = new THREE.MeshBasicMaterial({ color: 0x2a1610 });
  for (let i = -1; i <= 1; i++) {
    const line1 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.02, 0.03), grillMat);
    line1.position.set(0, 0.5, i * 0.18);
    line1.rotation.y = 0.5;
    g.add(line1);
    const line2 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.02, 0.03), grillMat);
    line2.position.set(0, 0.5, i * 0.18);
    line2.rotation.y = -0.5;
    g.add(line2);
  }
  // デミグラスソース(照りの水たまり)
  const sauceMat = new THREE.MeshStandardMaterial({ color: 0x3a1a10, flatShading: true, roughness: 0.15 });
  const sauce = new THREE.Mesh(new THREE.CircleGeometry(0.46, 16), sauceMat);
  sauce.rotation.x = -Math.PI / 2;
  sauce.position.y = 0.03;
  g.add(sauce);
  // 湯気
  const steamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 });
  for (let i = 0; i < 3; i++) {
    const steam = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), steamMat);
    steam.position.set((i - 1) * 0.15, 0.68 + i * 0.05, 0);
    g.add(steam);
  }
  // 目・ほっぺ
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a0a05 });
  [-0.14, 0.14].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eye.position.set(ex, 0.44, 0.32);
    g.add(eye);
  });
  const blush = new THREE.MeshBasicMaterial({ color: 0xff8060, transparent: true, opacity: 0.55 });
  [-0.24, 0.24].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.045, 10), blush);
    cheek.position.set(ex, 0.38, 0.3);
    cheek.rotation.y = ex < 0 ? -0.6 : 0.6;
    g.add(cheek);
  });
  return g;
}
function buildHambaguKidEvolved() {
  const g = buildHambaguKid();
  addAuraRing(g, 0xff6a2a, 0.02, 0.5);
  return g;
}

/** ぎょうざ忍者 (火属性) */
function buildGyozaNinja() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf0d8a8, flatShading: true, roughness: 0.7 });
  // 半月型(トーラスの半分)で餃子の形を表現
  const body = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.22, 10, 16, Math.PI), bodyMat);
  body.rotation.x = Math.PI / 2;
  body.position.y = 0.38;
  body.castShadow = true;
  g.add(body);
  // ひだ(ひだひだの縁)
  const pleatMat = new THREE.MeshStandardMaterial({ color: 0xe0c090, flatShading: true });
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const angle = t * Math.PI;
    const pleat = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), pleatMat);
    pleat.position.set(Math.cos(angle) * 0.34, 0.38 + Math.sin(angle) * 0.34, 0.14);
    g.add(pleat);
  }
  // 焼き目のついた底
  const searMat = new THREE.MeshStandardMaterial({ color: 0x3a2210, flatShading: true, roughness: 0.5 });
  const sear = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.3), searMat);
  sear.position.y = 0.13;
  g.add(sear);
  // 忍者はちまき
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x2a1a1a, flatShading: true });
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.08), bandMat);
  band.position.set(0, 0.52, 0.2);
  g.add(band);
  // 目(鋭い忍者の目)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.12, 0.12].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.02, 3), eyeMat);
    eye.position.set(ex, 0.44, 0.24);
    eye.rotation.x = Math.PI / 2;
    g.add(eye);
  });
  return g;
}
function buildGyozaNinjaEvolved() {
  const g = buildGyozaNinja();
  addAuraRing(g, 0xff6a2a, 0.02, 0.5);
  return g;
}

/** からあげ番長 (火属性) */
function buildKaraageBoss() {
  const g = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: 0x8a5a28, flatShading: true, roughness: 0.95 });
  // ゴツゴツの衣を、複数の球を寄せ集めて表現
  const bumps = [
    [0, 0.4, 0, 0.32], [-0.22, 0.5, 0.14, 0.16], [0.22, 0.5, -0.1, 0.17],
    [-0.14, 0.6, -0.14, 0.15], [0.16, 0.62, 0.1, 0.14], [0, 0.24, 0.2, 0.15],
  ];
  bumps.forEach(([x, y, z, r]) => {
    const bump = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 8), coatMat);
    bump.position.set(x, y, z);
    bump.castShadow = true;
    g.add(bump);
  });
  // 学ラン風の襟(番長らしさ)
  const collarMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, flatShading: true });
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.12), collarMat);
  collar.position.set(0, 0.72, 0.2);
  collar.rotation.x = -0.3;
  g.add(collar);
  // 目(にらみつける、番長らしい吊り目)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a0a00 });
  [-0.13, 0.13].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.03, 3), eyeMat);
    eye.position.set(ex, 0.46, 0.28);
    eye.rotation.x = Math.PI / 2;
    eye.rotation.z = ex < 0 ? -0.3 : 0.3;
    g.add(eye);
  });
  return g;
}
function buildKaraageBossEvolved() {
  const g = buildKaraageBoss();
  addAuraRing(g, 0xff6a2a, 0.02, 0.55);
  return g;
}

/** うでぐるぐるソーセージ (火属性) */
function buildSausageCoil() {
  const g = new THREE.Group();
  const meatMat = new THREE.MeshStandardMaterial({ color: 0xc84a3a, flatShading: true, roughness: 0.6 });
  // らせん状に小さな筒を並べてソーセージのとぐろを表現
  const segCount = 14;
  for (let i = 0; i < segCount; i++) {
    const t = i / segCount;
    const angle = t * Math.PI * 2.4;
    const radius = 0.32 - t * 0.14;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 6), meatMat);
    seg.position.set(Math.cos(angle) * radius, 0.16 + t * 0.5, Math.sin(angle) * radius);
    seg.rotation.z = angle + Math.PI / 2;
    seg.rotation.x = 0.3;
    seg.castShadow = true;
    g.add(seg);
  }
  // 焼き目
  const grillMat = new THREE.MeshBasicMaterial({ color: 0x3a1208 });
  for (let i = 0; i < 6; i++) {
    const t = i / 6;
    const angle = t * Math.PI * 2.4;
    const radius = 0.32 - t * 0.14;
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.03), grillMat);
    mark.position.set(Math.cos(angle) * radius, 0.16 + t * 0.5 + 0.09, Math.sin(angle) * radius);
    mark.rotation.y = angle;
    g.add(mark);
  }
  // 目(渦の先端にちょこんと)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a0805 });
  [-0.06, 0.06].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), eyeMat);
    eye.position.set(ex, 0.72, 0.14);
    g.add(eye);
  });
  return g;
}
function buildSausageCoilEvolved() {
  const g = buildSausageCoil();
  addAuraRing(g, 0xff6a2a, 0.02, 0.5);
  return g;
}

/** しゃぶしゃぶゆらり (水属性・箸休め枠) */
function buildShabuShabuYurari() {
  const g = new THREE.Group();
  const meatMat = new THREE.MeshStandardMaterial({
    color: 0xffb0b8, flatShading: true, roughness: 0.4, transparent: true, opacity: 0.75, side: THREE.DoubleSide,
  });
  // 薄切り肉を、少しずつ波打つ平面を重ねて表現(ゆらゆら揺れる幽霊のようなシルエット)
  const sheets = [];
  for (let i = 0; i < 4; i++) {
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.55, 6, 8), meatMat);
    sheet.position.set((i - 1.5) * 0.16, 0.4, 0);
    sheet.userData.baseX = sheet.position.x;
    sheets.push(sheet);
    g.add(sheet);
  }
  g.userData.shabuSheets = sheets;
  // 霜降りの模様
  const fatMat = new THREE.MeshBasicMaterial({ color: 0xffe0e0, transparent: true, opacity: 0.7 });
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      const marble = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.015), fatMat);
      marble.position.set((i - 1.5) * 0.16, 0.2 + j * 0.16, 0.001);
      marble.rotation.z = (Math.random() - 0.5) * 0.6;
      g.add(marble);
    }
  }
  // 目(うっすら、幽霊っぽく)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x6a3030, transparent: true, opacity: 0.8 });
  [-0.05, 0.05].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), eyeMat);
    eye.position.set(ex, 0.58, 0.02);
    g.add(eye);
  });
  return g;
}
function buildShabuShabuYurariEvolved() {
  const g = buildShabuShabuYurari();
  addAuraRing(g, 0x3fa8ff, 0.02, 0.5);
  return g;
}

/** 溶岩ステーキ王 (ステージ7ボス。火属性) */
function buildLavaSteakKing(opts = {}) {
  const g = new THREE.Group();
  const meatMat = new THREE.MeshStandardMaterial({ color: 0x5a2818, flatShading: true, roughness: 0.75 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 0.9), meatMat);
  body.position.y = 0.55;
  body.castShadow = true;
  g.add(body);
  // 分厚い脂身の縁
  const fatMat = new THREE.MeshStandardMaterial({ color: 0xe0c8a0, flatShading: true, roughness: 0.4 });
  const fatRim = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.1, 0.96), fatMat);
  fatRim.position.y = 0.32;
  g.add(fatRim);
  // グリルの焦げ目(格子)
  const grillMat = new THREE.MeshBasicMaterial({ color: 0x1a0a05 });
  for (let i = -2; i <= 2; i++) {
    const line1 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 1.0), grillMat);
    line1.position.set(i * 0.2, 0.81, 0);
    g.add(line1);
  }
  for (let i = -1; i <= 1; i++) {
    const line2 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.02, 0.04), grillMat);
    line2.position.set(0, 0.81, i * 0.3);
    g.add(line2);
  }
  // 溶岩のひび割れ(発光)
  const lavaMat = new THREE.MeshStandardMaterial({
    color: 0xff5a1a, emissive: 0xff3a0a, emissiveIntensity: 0.9, flatShading: true,
  });
  for (let i = 0; i < 6; i++) {
    const crack = new THREE.Mesh(new THREE.BoxGeometry(0.05 + Math.random() * 0.1, 0.03, 0.25 + Math.random() * 0.3), lavaMat);
    crack.position.set((Math.random() - 0.5) * 0.9, 0.815, (Math.random() - 0.5) * 0.7);
    crack.rotation.y = Math.random() * Math.PI;
    g.add(crack);
  }
  // シェフ帽(王冠がわり)
  const hatMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, flatShading: true });
  const hatBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.18, 10), hatMat);
  hatBase.position.y = 1.0;
  g.add(hatBase);
  const hatPuff = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), hatMat);
  hatPuff.position.y = 1.2;
  hatPuff.scale.y = 0.85;
  g.add(hatPuff);
  // 湯気
  const steamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 });
  for (let i = 0; i < 4; i++) {
    const steam = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), steamMat);
    steam.position.set((i - 1.5) * 0.25, 0.95, (Math.random() - 0.5) * 0.5);
    g.add(steam);
  }
  // 目 (2026/08/04パターン踏襲: なかまになったら落ち着いた色にする)
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x3a1a10 : 0xffe030 });
  [-0.28, 0.28].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), eyeMat);
    eye.position.set(ex, 0.62, 0.46);
    g.add(eye);
    const hl = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    hl.position.set(ex + 0.025, 0.65, 0.5);
    g.add(hl);
  });
  return g;
}
function buildLavaSteakKingEvolved(opts = {}) {
  const g = buildLavaSteakKing(opts);
  addAuraRing(g, 0xff5a1a, 0.02, 1.15);
  return g;
}

/* ===========================================================
   ステージ8(パン屋さんの島)専用モンスター (2026/08/06 追加)
   雑魚5種+ボス1種。テーマは「パン」。きつね色〜黄金色主体の、
   これまでにない柔らかい配色でシリーズにアクセントをつける。
=========================================================== */

/** くるくるクロワッサン (火属性) */
function buildCroissantSwirl() {
  const g = new THREE.Group();
  const doughMat = new THREE.MeshStandardMaterial({ color: 0xe0a850, flatShading: true, roughness: 0.75 });
  // 三日月型(トーラスの一部)を少しひねって重ね、層になったクロワッサンを表現
  const layers = [0, 0.08, 0.16];
  layers.forEach((yOff, i) => {
    const layer = new THREE.Mesh(new THREE.TorusGeometry(0.3 - i * 0.03, 0.13 - i * 0.01, 8, 14, Math.PI * 1.5), doughMat);
    layer.rotation.x = Math.PI / 2;
    layer.rotation.z = i * 0.4;
    layer.position.y = 0.32 + yOff;
    layer.castShadow = true;
    g.add(layer);
  });
  // 焼き色の筋(層の切れ目)
  const lineMat = new THREE.MeshStandardMaterial({ color: 0x8a5220, flatShading: true, roughness: 0.5 });
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const angle = t * Math.PI * 1.5;
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.16), lineMat);
    line.position.set(Math.cos(angle) * 0.3, 0.5, Math.sin(angle) * 0.3);
    line.rotation.y = angle;
    g.add(line);
  }
  // 目・ほっぺ
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x3a2010 });
  [-0.1, 0.14].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), eyeMat);
    eye.position.set(ex, 0.42, 0.28);
    g.add(eye);
  });
  const blush = new THREE.MeshBasicMaterial({ color: 0xff9070, transparent: true, opacity: 0.5 });
  const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.045, 10), blush);
  cheek.position.set(0.02, 0.36, 0.29);
  g.add(cheek);
  return g;
}
function buildCroissantSwirlEvolved() {
  const g = buildCroissantSwirl();
  addAuraRing(g, 0xff8a2a, 0.02, 0.5);
  return g;
}

/** メロンパンぼうや (光属性) */
function buildMelonPanBoy() {
  const g = new THREE.Group();
  const doughMat = new THREE.MeshStandardMaterial({ color: 0xf0d888, flatShading: true, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 12), doughMat);
  body.position.y = 0.38;
  body.castShadow = true;
  g.add(body);
  // クッキー生地の網目模様
  const gridMat = new THREE.MeshStandardMaterial({ color: 0xc89a50, flatShading: true, roughness: 0.6 });
  for (let i = -2; i <= 2; i++) {
    const line1 = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.012, 4, 12, Math.PI * 0.7), gridMat);
    line1.rotation.set(Math.PI / 2, 0, i * 0.35);
    line1.position.y = 0.38;
    g.add(line1);
  }
  // 目・ほっぺ(かわいい坊やの顔)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x3a2a10 });
  [-0.13, 0.13].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eye.position.set(ex, 0.42, 0.32);
    g.add(eye);
  });
  const blush = new THREE.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.6 });
  [-0.22, 0.22].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.05, 10), blush);
    cheek.position.set(ex, 0.35, 0.3);
    cheek.rotation.y = ex < 0 ? -0.6 : 0.6;
    g.add(cheek);
  });
  return g;
}
function buildMelonPanBoyEvolved() {
  const g = buildMelonPanBoy();
  addAuraRing(g, 0xffe060, 0.02, 0.45);
  return g;
}

/** あんぱん地蔵 (闇属性) */
function buildAnpanJizo() {
  const g = new THREE.Group();
  const doughMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2e, flatShading: true, roughness: 0.75 });
  // どっしり構えた丸型(お地蔵さんの座り姿をイメージし、少し縦につぶれた球)
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 12), doughMat);
  body.scale.set(1, 0.85, 1);
  body.position.y = 0.34;
  body.castShadow = true;
  g.add(body);
  // へそのごま(黒ごま)
  const sesameMat = new THREE.MeshBasicMaterial({ color: 0x1a1208 });
  const sesame = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), sesameMat);
  sesame.position.set(0, 0.58, 0.32);
  g.add(sesame);
  // 手を合わせているような小さな前脚(地蔵らしい静かな佇まい)
  const armMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2e, flatShading: true, roughness: 0.75 });
  const arms = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), armMat);
  arms.position.set(0, 0.22, 0.3);
  g.add(arms);
  // 目(伏し目がちで穏やかな表情)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a0e05 });
  [-0.13, 0.13].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.02), eyeMat);
    eye.position.set(ex, 0.4, 0.35);
    g.add(eye);
  });
  return g;
}
function buildAnpanJizoEvolved() {
  const g = buildAnpanJizo();
  addAuraRing(g, 0x8a3fe0, 0.02, 0.5);
  return g;
}

/** くいしんぼうバゲット (自然属性) */
function buildGluttonBaguette() {
  const g = new THREE.Group();
  const doughMat = new THREE.MeshStandardMaterial({ color: 0xd8a858, flatShading: true, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.85, 10), doughMat);
  body.rotation.z = Math.PI / 2;
  body.position.y = 0.4;
  body.castShadow = true;
  g.add(body);
  // 丸めた先端
  [-0.42, 0.42].forEach(x => {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), doughMat);
    cap.position.set(x, 0.4, 0);
    g.add(cap);
  });
  // クープ(斜めの切れ込み)
  const cutMat = new THREE.MeshStandardMaterial({ color: 0x6a3a18, flatShading: true, roughness: 0.5 });
  for (let i = -1; i <= 1; i++) {
    const cut = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.2), cutMat);
    cut.position.set(i * 0.24, 0.52, 0);
    cut.rotation.y = 0.5;
    cut.rotation.x = -0.2;
    g.add(cut);
  }
  // 大きく開けた口(食いしんぼう感)
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0x4a1a10 });
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), mouthMat);
  mouth.scale.set(1, 0.8, 0.6);
  mouth.position.set(0.35, 0.32, 0.1);
  g.add(mouth);
  // 目(ぎらぎら食い意地の張った目)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1a0e05 });
  [0.28, 0.42].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), eyeMat);
    eye.position.set(ex, 0.5, 0.1);
    g.add(eye);
  });
  return g;
}
function buildGluttonBaguetteEvolved() {
  const g = buildGluttonBaguette();
  addAuraRing(g, 0x4a9c4a, 0.02, 0.55);
  return g;
}

/** プレッツェルの騎士 (水属性) */
function buildPretzelKnight() {
  const g = new THREE.Group();
  const doughMat = new THREE.MeshStandardMaterial({ color: 0x8a5228, flatShading: true, roughness: 0.7 });
  // プレッツェルの結び目を、2つの輪が交差する形で表現(鎧の胴体として使う)
  const loopL = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.075, 8, 14), doughMat);
  loopL.position.set(-0.13, 0.42, 0);
  loopL.rotation.y = 0.5;
  loopL.castShadow = true;
  g.add(loopL);
  const loopR = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.075, 8, 14), doughMat);
  loopR.position.set(0.13, 0.42, 0);
  loopR.rotation.y = -0.5;
  loopR.castShadow = true;
  g.add(loopR);
  // 交差部分の結び目
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), doughMat);
  knot.position.set(0, 0.6, 0.05);
  g.add(knot);
  // 岩塩の粒(鎧の装飾のように散らす)
  const saltMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f0, flatShading: true, roughness: 0.3 });
  for (let i = 0; i < 10; i++) {
    const salt = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 0.025), saltMat);
    const angle = Math.random() * Math.PI * 2;
    const r = 0.15 + Math.random() * 0.15;
    salt.position.set(Math.cos(angle) * r, 0.35 + Math.random() * 0.3, Math.sin(angle) * r * 0.6 + 0.1);
    salt.rotation.set(Math.random(), Math.random(), Math.random());
    g.add(salt);
  }
  // 目(結び目の上、騎士らしく凛々しい)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.06, 0.06].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.02, 3), eyeMat);
    eye.position.set(ex, 0.62, 0.15);
    eye.rotation.x = Math.PI / 2;
    g.add(eye);
  });
  return g;
}
function buildPretzelKnightEvolved() {
  const g = buildPretzelKnight();
  addAuraRing(g, 0x3fa8ff, 0.02, 0.55);
  return g;
}

/** 大あくびフランスパン将軍 (ステージ8ボス。火属性) */
function buildYawningBaguetteGeneral(opts = {}) {
  const g = new THREE.Group();
  const doughMat = new THREE.MeshStandardMaterial({ color: 0xc8944a, flatShading: true, roughness: 0.78 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.5, 12), doughMat);
  body.rotation.z = Math.PI / 2;
  body.position.y = 0.65;
  body.castShadow = true;
  g.add(body);
  [-0.75, 0.75].forEach(x => {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), doughMat);
    cap.position.set(x, 0.65, 0);
    g.add(cap);
  });
  // 編み込みのクープ模様
  const cutMat = new THREE.MeshStandardMaterial({ color: 0x7a4a20, flatShading: true, roughness: 0.5 });
  for (let i = -3; i <= 3; i++) {
    const cut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.4), cutMat);
    cut.position.set(i * 0.18, 0.94, 0);
    cut.rotation.y = 0.5;
    cut.rotation.x = -0.15;
    g.add(cut);
  }
  // 肩章(将軍の格。クープ模様の房飾りをイメージ)
  const epauletMat = new THREE.MeshStandardMaterial({ color: 0xffd85a, flatShading: true, roughness: 0.4 });
  [-0.7, 0.7].forEach(x => {
    const epaulet = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), epauletMat);
    epaulet.position.set(x, 0.94, 0);
    g.add(epaulet);
  });
  // 大あくびの口(名前の通り、大きく開いた口)
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0x3a1408 });
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), mouthMat);
  mouth.scale.set(1, 1.3, 0.7);
  mouth.position.set(0.6, 0.55, 0.25);
  g.add(mouth);
  const tongueMat = new THREE.MeshStandardMaterial({ color: 0xd85a6a, flatShading: true });
  const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), tongueMat);
  tongue.scale.set(1, 0.5, 0.8);
  tongue.position.set(0.6, 0.42, 0.3);
  g.add(tongue);
  // 湯気
  const steamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 });
  for (let i = 0; i < 3; i++) {
    const steam = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), steamMat);
    steam.position.set(0.55 + i * 0.05, 0.85 + i * 0.08, 0.2);
    g.add(steam);
  }
  // 目 (2026/08/04パターン踏襲: なかまになったら落ち着いた色にする。あくび中でうっすら閉じ気味)
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x5a3a18 : 0xffe030 });
  [0.35, 0.5].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.02), eyeMat);
    eye.position.set(ex, 0.85, 0.28);
    g.add(eye);
  });
  return g;
}
function buildYawningBaguetteGeneralEvolved(opts = {}) {
  const g = buildYawningBaguetteGeneral(opts);
  addAuraRing(g, 0xffa030, 0.02, 1.2);
  return g;
}


/* ===========================================================
   ステージ9(カニロードの城)専用モンスター (2026/08/06 追加)
   食べ物テーマから離れ、城・玉座の重々しい雰囲気に合わせて
   甲冑をまとった衛兵風のデザインにしている。ゲート連続の
   ボスラッシュ構成(カニ衛兵隊長×3→タケオ→カニロード)。
=========================================================== */

/** カニ衛兵隊長・壱 (闇属性、盾のような大きなハサミを構える) */
function buildCrabGuardOne() {
  const g = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x3a2848, flatShading: true, roughness: 0.6 });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), shellMat);
  shell.rotation.x = Math.PI;
  shell.position.y = 0.68;
  shell.castShadow = true;
  g.add(shell);
  // 甲冑の縁取り
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x8a6a2a, flatShading: true, metalness: 0.3, roughness: 0.4 });
  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.035, 6, 16), trimMat);
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 0.42;
  g.add(trim);
  // 盾のようなハサミ(左)
  const shieldClawMat = new THREE.MeshStandardMaterial({ color: 0x5a3868, flatShading: true, roughness: 0.5 });
  const shieldClaw = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.1, 8, 1, false, 0, Math.PI * 1.4), shieldClawMat);
  shieldClaw.rotation.x = Math.PI / 2;
  shieldClaw.position.set(-0.55, 0.55, 0.15);
  shieldClaw.rotation.z = 0.3;
  g.add(shieldClaw);
  // 槍のようなハサミ(右)
  const spearClaw = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.55, 6), shieldClawMat);
  spearClaw.position.set(0.5, 0.6, 0.25);
  spearClaw.rotation.z = -0.6;
  g.add(spearClaw);
  // 脚
  const legMat = new THREE.MeshStandardMaterial({ color: 0x2a1c38, flatShading: true });
  for (let i = 0; i < 4; i++) {
    const side = i < 2 ? -1 : 1;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.4, 5), legMat);
    leg.position.set(side * 0.4, 0.28, (i % 2 === 0 ? -0.15 : 0.15));
    leg.rotation.z = side * 0.6;
    g.add(leg);
  }
  // 目(闇属性らしく、赤く鋭い)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3040 });
  [-0.12, 0.12].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), eyeMat);
    eye.position.set(ex, 0.72, 0.42);
    g.add(eye);
  });
  return g;
}
function buildCrabGuardOneEvolved() {
  const g = buildCrabGuardOne();
  addAuraRing(g, 0x8a3fe0, 0.02, 0.5);
  return g;
}

/** カニ衛兵隊長・弐 (水属性、双子の槍ハサミ) */
function buildCrabGuardTwo() {
  const g = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5a, flatShading: true, roughness: 0.55 });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), shellMat);
  shell.rotation.x = Math.PI;
  shell.position.y = 0.68;
  shell.castShadow = true;
  g.add(shell);
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x8a6a2a, flatShading: true, metalness: 0.3, roughness: 0.4 });
  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.035, 6, 16), trimMat);
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 0.42;
  g.add(trim);
  // 双子の槍ハサミ
  const clawMat = new THREE.MeshStandardMaterial({ color: 0x2a5a88, flatShading: true, roughness: 0.5 });
  [-0.55, 0.55].forEach(x => {
    const spear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.6, 6), clawMat);
    spear.position.set(x, 0.62, 0.28);
    spear.rotation.z = x < 0 ? 0.5 : -0.5;
    g.add(spear);
  });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x142a44, flatShading: true });
  for (let i = 0; i < 4; i++) {
    const side = i < 2 ? -1 : 1;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.4, 5), legMat);
    leg.position.set(side * 0.4, 0.28, (i % 2 === 0 ? -0.15 : 0.15));
    leg.rotation.z = side * 0.6;
    g.add(leg);
  }
  // 目(水属性らしく、静かな青)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x50c8ff });
  [-0.12, 0.12].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), eyeMat);
    eye.position.set(ex, 0.72, 0.42);
    g.add(eye);
  });
  return g;
}
function buildCrabGuardTwoEvolved() {
  const g = buildCrabGuardTwo();
  addAuraRing(g, 0x3fa8ff, 0.02, 0.5);
  return g;
}

/** カニ衛兵隊長・参 (自然属性、背中に旗指物を掲げる伝令兼衛兵) */
function buildCrabGuardThree() {
  const g = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x1e4a2c, flatShading: true, roughness: 0.6 });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), shellMat);
  shell.rotation.x = Math.PI;
  shell.position.y = 0.68;
  shell.castShadow = true;
  g.add(shell);
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x8a6a2a, flatShading: true, metalness: 0.3, roughness: 0.4 });
  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.035, 6, 16), trimMat);
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 0.42;
  g.add(trim);
  // 旗指物(背中の柱+旗布)
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x4a3018, flatShading: true });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 6), poleMat);
  pole.position.set(0, 1.0, -0.2);
  g.add(pole);
  const flagMat = new THREE.MeshStandardMaterial({ color: 0x2a7a3a, flatShading: true, side: THREE.DoubleSide });
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.4), flagMat);
  flag.position.set(0.16, 1.12, -0.2);
  g.add(flag);
  // 通常のハサミ
  const clawMat = new THREE.MeshStandardMaterial({ color: 0x2a5a3a, flatShading: true, roughness: 0.5 });
  [-0.5, 0.5].forEach(x => {
    const claw = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), clawMat);
    claw.position.set(x, 0.55, 0.3);
    g.add(claw);
  });
  const legMat = new THREE.MeshStandardMaterial({ color: 0x143a20, flatShading: true });
  for (let i = 0; i < 4; i++) {
    const side = i < 2 ? -1 : 1;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.4, 5), legMat);
    leg.position.set(side * 0.4, 0.28, (i % 2 === 0 ? -0.15 : 0.15));
    leg.rotation.z = side * 0.6;
    g.add(leg);
  }
  // 目(自然属性らしく、穏やかな黄緑)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xa0e050 });
  [-0.12, 0.12].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), eyeMat);
    eye.position.set(ex, 0.72, 0.42);
    g.add(eye);
  });
  return g;
}
function buildCrabGuardThreeEvolved() {
  const g = buildCrabGuardThree();
  addAuraRing(g, 0x4a9c4a, 0.02, 0.5);
  return g;
}

/** カニロード (ステージ9ボス。闇属性。城の玉座に君臨する王) */
function buildCrabLord(opts = {}) {
  const g = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x4a1030, flatShading: true, roughness: 0.55 });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.82, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), shellMat);
  shell.rotation.x = Math.PI;
  shell.position.y = 0.98;
  shell.castShadow = true;
  g.add(shell);
  // 甲羅の金の縁取り(王らしい豪華さ)
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe0b23a, flatShading: true, metalness: 0.4, roughness: 0.3 });
  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.05, 8, 20), goldMat);
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 0.58;
  g.add(trim);
  // マント(背後に垂れる布)
  const capeMat = new THREE.MeshStandardMaterial({ color: 0x2a0a1a, flatShading: true, side: THREE.DoubleSide });
  const cape = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.1), capeMat);
  cape.position.set(0, 0.5, -0.5);
  cape.rotation.x = 0.25;
  g.add(cape);
  // 王冠
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xe0b23a, flatShading: true, metalness: 0.4, roughness: 0.3 });
  const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.16, 10), crownMat);
  crownBase.position.y = 1.5;
  g.add(crownBase);
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 5), crownMat);
    spike.position.set(Math.cos(angle) * 0.3, 1.68, Math.sin(angle) * 0.3);
    g.add(spike);
  }
  // 巨大な両ハサミ
  const clawMat = new THREE.MeshStandardMaterial({ color: 0x6a1838, flatShading: true, roughness: 0.5 });
  [-0.9, 0.9].forEach(x => {
    const claw = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), clawMat);
    claw.position.set(x, 0.85, 0.3);
    claw.scale.set(1.2, 0.8, 1);
    g.add(claw);
    const pincer = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.4, 6), clawMat);
    pincer.position.set(x * 1.15, 0.85, 0.65);
    pincer.rotation.x = Math.PI / 2;
    g.add(pincer);
  });
  // 脚(太く重厚に)
  const legMat = new THREE.MeshStandardMaterial({ color: 0x3a0c22, flatShading: true });
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? -1 : 1;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.6, 6), legMat);
    leg.position.set(side * 0.62, 0.35, (i % 3 - 1) * 0.28);
    leg.rotation.z = side * 0.55;
    leg.castShadow = true;
    g.add(leg);
  }
  // 目 (2026/08/04パターン踏襲: なかまになったら落ち着いた色にする)
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x4a1830 : 0xff2040 });
  [-0.2, 0.2].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), eyeMat);
    eye.position.set(ex, 1.05, 0.58);
    g.add(eye);
    const hl = new THREE.Mesh(
      new THREE.SphereGeometry(0.028, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    hl.position.set(ex + 0.028, 1.08, 0.62);
    g.add(hl);
  });
  return g;
}
function buildCrabLordEvolved(opts = {}) {
  const g = buildCrabLord(opts);
  addAuraRing(g, 0xff2040, 0.02, 1.3);
  return g;
}


const ENEMY_TYPES = [
  { name: 'チョコおばけ',   color: 0x4a2c17, build: buildChocoGhost,    baseHp: 32, atk: 5, catchMod: 1.3, element: 'dark',

    fleeResistance: 0.12, moveName: 'ダークボール',
    evolvedName: 'ビターチョコおばけ',    evolvedBuild: buildChocoGhostEvolved },
  { name: 'ホールケーキ王', color: 0xe0b83a, build: buildCakeKing,      baseHp: 70, atk: 11, catchMod: 0.6, element: 'light',
    fleeResistance: 0.82, moveName: 'ホーリークリーム',
    evolvedName: 'ホールケーキ大王',      evolvedBuild: buildCakeKingEvolved },
  { name: 'ドーナツリング', color: 0xe8a0c0, build: buildDonutRing,     baseHp: 36, atk: 6, catchMod: 1.2, element: 'fire',
    fleeResistance: 0.24, moveName: 'ブレイズドーナツ',
    evolvedName: 'アツアツドーナツリング', evolvedBuild: buildDonutRingEvolved },
  { name: 'いちごタルト姫', color: 0xd6304a, build: buildTartPrincess,  baseHp: 42, atk: 7, catchMod: 1.0, element: 'water',
    fleeResistance: 0.38, moveName: 'アクアベリー',
    evolvedName: 'ダブルいちごタルト姫',  evolvedBuild: buildTartPrincessEvolved },
  { name: '抹茶ロール',     color: 0x4a7c3f, build: buildMatchaRoll,    baseHp: 40, atk: 6, catchMod: 1.1, element: 'nature',
    fleeResistance: 0.5, moveName: 'リーフ抹茶',
    evolvedName: '特濃抹茶ロール',        evolvedBuild: buildMatchaRollEvolved },
  { name: 'もりのぬし',     color: 0x8a3a3a, build: buildMushroomBoss,  baseHp: 64, atk: 10, catchMod: 0.7, element: 'nature',
    fleeResistance: 0.9, bodySlam: true, moveName: 'アースクラッシュ',
    evolvedName: '大樹のぬし',            evolvedBuild: buildMushroomBossEvolved },
  // 2026/07/25 追加: ステージ2(わがしのしま)専用モンスター
  { name: '大福おばけ',     color: 0xfaf3e6, build: buildDaifukuGhost,        baseHp: 50, atk: 9, catchMod: 1.25, element: 'dark',
    fleeResistance: 0.15, moveName: 'もちパンチ',
    evolvedName: '黒蜜大福おばけ',        evolvedBuild: buildDaifukuGhostEvolved },
  { name: 'たい焼き忍者',   color: 0xc98a3e, build: buildTaiyakiNinja,        baseHp: 56, atk: 11, catchMod: 1.15, element: 'fire',
    fleeResistance: 0.2, moveName: 'あんこしゅりけん',
    evolvedName: '特上たい焼き忍者',      evolvedBuild: buildTaiyakiNinjaEvolved },
  { name: 'みたらし団子三兄弟', color: 0xf0e0c0, build: buildMitarashiDangoTrio, baseHp: 58, atk: 10, catchMod: 1.1, element: 'nature',
    fleeResistance: 0.3, moveName: 'だんごスピン',
    evolvedName: 'ごまみたらし団子三兄弟', evolvedBuild: buildMitarashiDangoTrioEvolved },
  { name: '羊羹将軍',       color: 0x4a1a20, build: buildYokanGeneral,        baseHp: 95, atk: 16, catchMod: 0.65, element: 'dark',
    fleeResistance: 0.88, bodySlam: true, moveName: '漆黒ようかんぎり',
    evolvedName: '大将軍羊羹',            evolvedBuild: buildYokanGeneralEvolved },
  // 2026/07/28 追加: ステージ3(フルーツパーラーのしま)専用モンスター
  { name: 'いちごスライム', color: 0xff3f5f, build: buildStrawberrySlime,     baseHp: 65, atk: 12, catchMod: 1.2, element: 'water',
    fleeResistance: 0.22, moveName: 'ベリーウェイブ',
    evolvedName: '完熟いちごスライム',    evolvedBuild: buildStrawberrySlimeEvolved },
  { name: 'パイナップル鎧武者', color: 0xd9a52c, build: buildPineappleWarrior, baseHp: 74, atk: 15, catchMod: 0.95, element: 'fire',
    fleeResistance: 0.35, moveName: 'とげとげスラッシュ',
    evolvedName: '黄金パイナップル武者', evolvedBuild: buildPineappleWarriorEvolved },
  { name: 'ぶどう妖精トリオ', color: 0x7c4fae, build: buildGrapeFairyTrio,    baseHp: 70, atk: 14, catchMod: 1.1, element: 'dark',
    fleeResistance: 0.4, moveName: 'パープルミスト',
    evolvedName: 'マスカット妖精トリオ', evolvedBuild: buildGrapeFairyTrioEvolved },
  { name: 'マスクメロン将軍', color: 0x8fbf5a, build: buildMelonGeneral,      baseHp: 115, atk: 19, catchMod: 0.6, element: 'nature',
    fleeResistance: 0.9, bodySlam: true, moveName: 'あみめディバイド',
    evolvedName: '大将軍マスクメロン',    evolvedBuild: buildMelonGeneralEvolved },
  // 2026/07/28 追加: ステージ4(カニ軍団のしま)専用モンスター。雑魚はカニマン1種に絞る方針
  { name: 'カニマン',   color: 0xd94a2a, build: buildCrabMan,   baseHp: 56, atk: 10, catchMod: 1.15, element: 'water',
    fleeResistance: 0.25, moveName: 'バブルカッター',
    evolvedName: 'ビッグクロー・カニマン', evolvedBuild: buildCrabManEvolved },
  { name: 'ケガ二マン', color: 0x8a4a2a, build: buildKeganiMan, baseHp: 880, atk: 16, catchMod: 0.55, element: 'water',
    fleeResistance: 0.92, bodySlam: true, moveName: 'ごうもうクラッシュ',
    evolvedName: '大将軍ケガ二マン',       evolvedBuild: buildKeganiManEvolved },
  // 2026/07/28 追加: ステージ5(海の精霊の修行の場)専用モンスター。精霊の幻なのでつかまえられない
  { name: '水しぶきの分身', color: 0x6fd0e8, build: buildWaterEcho, baseHp: 80, atk: 15, catchMod: 1.0, element: 'water',
    uncatchable: true, fleeResistance: 0.3, moveName: 'みずびたし',
    evolvedName: '波紋の分身',    evolvedBuild: buildWaterEchoEvolved },
  { name: '海の精霊',   color: 0x2ea8c8, build: buildSeaSpirit, baseHp: 140, atk: 23, catchMod: 0.5, element: 'water',
    uncatchable: true, fleeResistance: 0.95, moveName: 'しおのことわり',
    evolvedName: '深海の精霊',    evolvedBuild: buildSeaSpiritEvolved },
  // 2026/08/04 追加: ステージ6(魚介のしま)専用モンスター。テーマは「お寿司・海の幸」
  { name: 'さけにぎり坊や', color: 0xff8f6a, build: buildSakeNigiriKid,   baseHp: 92, atk: 17, catchMod: 1.2, element: 'water',
    fleeResistance: 0.28, moveName: 'あぶりサーモン',
    evolvedName: '大とろにぎり坊や',   evolvedBuild: buildSakeNigiriKidEvolved },
  { name: 'たこやきボンバー', color: 0xc98a3e, build: buildTakoyakiBomber, baseHp: 100, atk: 18, catchMod: 1.1, element: 'fire',
    fleeResistance: 0.3, moveName: 'アツアツばくはつ',
    evolvedName: '特製たこやきボンバー', evolvedBuild: buildTakoyakiBomberEvolved },
  { name: 'まぐろ一太刀',   color: 0xd6304a, build: buildMaguroIttachi,  baseHp: 108, atk: 20, catchMod: 0.9, element: 'dark',
    fleeResistance: 0.4, moveName: '大トロいっせん',
    evolvedName: '本まぐろ一太刀',     evolvedBuild: buildMaguroIttachiEvolved },
  { name: 'えびフライ兵士', color: 0xe8b860, build: buildEbiFrySoldier, baseHp: 104, atk: 19, catchMod: 1.0, element: 'fire',
    fleeResistance: 0.32, moveName: 'カラアゲタックル',
    evolvedName: 'ジャンボえびフライ兵士', evolvedBuild: buildEbiFrySoldierEvolved },
  { name: 'いくらの大群',   color: 0xff7a2a, build: buildIkuraSwarm,    baseHp: 96, atk: 16, catchMod: 1.15, element: 'nature',
    fleeResistance: 0.34, moveName: 'つぶつぶラッシュ',
    evolvedName: '金いくらの大群',     evolvedBuild: buildIkuraSwarmEvolved },
  { name: 'うに大王',   color: 0x241830, build: buildUniKing, baseHp: 210, atk: 27, catchMod: 0.5, element: 'water',
    fleeResistance: 0.9, bodySlam: true, moveName: 'とげとげインパクト',
    evolvedName: '深海のうに大王',     evolvedBuild: buildUniKingEvolved },
  // 2026/08/05 追加: ステージ7(焼肉の島)専用モンスター。テーマは「お肉・焼肉」
  { name: 'ハンバーグ小僧',       color: 0x4a2a18, build: buildHambaguKid,    baseHp: 118, atk: 21, catchMod: 1.1, element: 'fire',
    fleeResistance: 0.3, moveName: 'あつあつデミグラス',
    evolvedName: 'チーズインハンバーグ小僧', evolvedBuild: buildHambaguKidEvolved },
  { name: 'ぎょうざ忍者',         color: 0xf0d8a8, build: buildGyozaNinja,    baseHp: 112, atk: 20, catchMod: 1.05, element: 'fire',
    fleeResistance: 0.42, moveName: 'ぱりぱりしゅりけん',
    evolvedName: '一口サイズぎょうざ忍者',   evolvedBuild: buildGyozaNinjaEvolved },
  { name: 'からあげ番長',         color: 0x8a5a28, build: buildKaraageBoss,   baseHp: 126, atk: 22, catchMod: 0.95, element: 'fire',
    fleeResistance: 0.34, moveName: 'にんにくパンチ',
    evolvedName: '骨付きからあげ番長',       evolvedBuild: buildKaraageBossEvolved },
  { name: 'うでぐるぐるソーセージ', color: 0xc84a3a, build: buildSausageCoil,  baseHp: 108, atk: 19, catchMod: 1.1, element: 'fire',
    fleeResistance: 0.36, moveName: 'ぐるぐるロースト',
    evolvedName: 'とぐろジャンボソーセージ', evolvedBuild: buildSausageCoilEvolved },
  { name: 'しゃぶしゃぶゆらり',   color: 0xffb0b8, build: buildShabuShabuYurari, baseHp: 100, atk: 17, catchMod: 1.2, element: 'water',
    fleeResistance: 0.5, moveName: 'ゆらゆらポン酢',
    evolvedName: '極上しゃぶしゃぶゆらり',   evolvedBuild: buildShabuShabuYurariEvolved },
  { name: '溶岩ステーキ王', color: 0x5a2818, build: buildLavaSteakKing, baseHp: 250, atk: 30, catchMod: 0.45, element: 'fire',
    fleeResistance: 0.9, bodySlam: true, moveName: 'ようがんフレア',
    evolvedName: '灼熱の溶岩ステーキ王',     evolvedBuild: buildLavaSteakKingEvolved },
  // 2026/08/06 追加: ステージ8(パン屋さんの島)専用モンスター。テーマは「パン」
  { name: 'くるくるクロワッサン', color: 0xe0a850, build: buildCroissantSwirl, baseHp: 130, atk: 22, catchMod: 1.0, element: 'fire',
    fleeResistance: 0.32, moveName: 'バターしぶき',
    evolvedName: '発酵バターくるくるクロワッサン', evolvedBuild: buildCroissantSwirlEvolved },
  { name: 'メロンパンぼうや',     color: 0xf0d888, build: buildMelonPanBoy,   baseHp: 122, atk: 21, catchMod: 1.1, element: 'light',
    fleeResistance: 0.36, moveName: 'さくさくクラッシュ',
    evolvedName: 'ジャンボメロンパンぼうや',     evolvedBuild: buildMelonPanBoyEvolved },
  { name: 'あんぱん地蔵',         color: 0x8a5a2e, build: buildAnpanJizo,     baseHp: 140, atk: 20, catchMod: 0.9, element: 'dark',
    fleeResistance: 0.6, moveName: 'しずかなる怒り',
    evolvedName: '大あんぱん地蔵',               evolvedBuild: buildAnpanJizoEvolved },
  { name: 'くいしんぼうバゲット', color: 0xd8a858, build: buildGluttonBaguette, baseHp: 124, atk: 23, catchMod: 1.0, element: 'nature',
    fleeResistance: 0.34, moveName: 'ばくばくバイト',
    evolvedName: '大食いくいしんぼうバゲット',   evolvedBuild: buildGluttonBaguetteEvolved },
  { name: 'プレッツェルの騎士',   color: 0x8a5228, build: buildPretzelKnight, baseHp: 132, atk: 22, catchMod: 0.95, element: 'water',
    fleeResistance: 0.4, moveName: 'ソルティランス',
    evolvedName: '岩塩の聖騎士プレッツェル',     evolvedBuild: buildPretzelKnightEvolved },
  { name: '大あくびフランスパン将軍', color: 0xc8944a, build: buildYawningBaguetteGeneral, baseHp: 265, atk: 31, catchMod: 0.45, element: 'fire',
    fleeResistance: 0.9, bodySlam: true, moveName: 'だいばくはつあくび',
    evolvedName: '目覚めのフランスパン将軍',     evolvedBuild: buildYawningBaguetteGeneralEvolved },
  // 2026/08/06 追加: ステージ9(カニロードの城)専用モンスター。ゲート連続のボスラッシュ構成
  { name: 'カニ衛兵隊長・壱', color: 0x3a2848, build: buildCrabGuardOne, baseHp: 220, atk: 28, catchMod: 0.6, element: 'dark',
    fleeResistance: 0.7, moveName: 'シールドプレス',
    evolvedName: '精鋭カニ衛兵隊長・壱',   evolvedBuild: buildCrabGuardOneEvolved },
  { name: 'カニ衛兵隊長・弐', color: 0x1e3a5a, build: buildCrabGuardTwo, baseHp: 215, atk: 29, catchMod: 0.6, element: 'water',
    fleeResistance: 0.7, moveName: 'ダブルスピア',
    evolvedName: '精鋭カニ衛兵隊長・弐',   evolvedBuild: buildCrabGuardTwoEvolved },
  { name: 'カニ衛兵隊長・参', color: 0x1e4a2c, build: buildCrabGuardThree, baseHp: 225, atk: 27, catchMod: 0.6, element: 'nature',
    fleeResistance: 0.7, moveName: 'ぐんきしんげき',
    evolvedName: '精鋭カニ衛兵隊長・参',   evolvedBuild: buildCrabGuardThreeEvolved },
  { name: 'カニロード', color: 0x4a1030, build: buildCrabLord, baseHp: 340, atk: 34, catchMod: 0.35, element: 'dark',
    fleeResistance: 0.95, bodySlam: true, moveName: 'おうごんのハサミ',
    evolvedName: '真紅のカニロード',       evolvedBuild: buildCrabLordEvolved },
];
