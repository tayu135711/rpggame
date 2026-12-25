/* =========================================================
   models-stage14-16.ts — ステージ14(雪)+ステージ15(砂漠)+ステージ16(龍)専用モンスター
   2026/09/13 新規追加。

   ★このファイルの現在地(引き継ぎメモ)★
   ・各ステージの雑魚2体+ボス1体(計9体)の3Dモデルを実装する。
   ・ENEMY_TYPESへの登録は未実施。ステージ14〜16自体がまだSTAGESに無く、
     baseHp/atk/catchMod/ultimateEffect等の設定と一緒に追加する。
   ・tsconfig.json の include と src/main.ts の legacyScripts 配列には
     このファイルを追加済み(models-stage12.tsの直後、models-enemy-types.tsの直前)。
   ・opts.ally の使い分け(野生時は目が赤い/怖い、なかまになったら落ち着いた色)は
     既存の羊羹将軍(buildYokanGeneral)などのボス級モンスターの慣習に合わせている。
   ・Evolved版(buildXxxEvolved)は未実装。ENEMY_TYPES登録時に既存の
     「addAuraRingを足すだけ」パターンで追加する想定。
========================================================= */


/* ---------------------------------------------------------
   ステージ14専用モンスター (ゆきのしま/かき氷・アイスクリーム系)
   2026/09/13 追加。曲(雪ステージ.mp3, 143BPMと速いが音色は暗くくぐもった質感)の
   分析結果から「静かで綺麗な雪山」ではなく「速い・不穏・見通しが悪い」方向で
   世界観を作る方針(本人と合意済み)。
--------------------------------------------------------- */

/**
 * こおりいちごの精 (水属性想定)
 * かき氷のいちごシロップが人格化したような、半透明の赤いゼリー状の精霊。
 * 豆知識: かき氷のシロップは色・名前が違っても中身の香料はほぼ同じ(レモン風味+着色料の違いだけ)。
 */
function buildIceStrawberrySpirit(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();

  // 半透明の氷いちごゼリー本体(氷らしい透明感を出すためtransparent+opacity)
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xe8455f, flatShading: true, roughness: 0.25,
    transparent: true, opacity: 0.78,
  });
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.44, 1), bodyMat);
  body.scale.set(1, 1.15, 1);
  body.position.y = 0.48;
  body.castShadow = true;
  g.add(body);

  // 氷の欠片(本体から角度をつけて突き出す、氷感の演出)
  const iceMat = new THREE.MeshStandardMaterial({
    color: 0xcfefff, flatShading: true, roughness: 0.15, metalness: 0.05,
    transparent: true, opacity: 0.85,
  });
  const shardAngles = [
    [0.32, 0.7, 0.1, 0.5], [-0.34, 0.55, -0.15, -0.6], [0.05, 0.85, -0.3, 0.9],
  ];
  shardAngles.forEach(([dx, dy, dz, rot]) => {
    const shard = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.26, 5), iceMat);
    shard.position.set(dx!, dy!, dz!);
    shard.rotation.z = rot!;
    shard.castShadow = true;
    g.add(shard);
  });

  // てっぺんの本物のいちご(かき氷のトッピングらしさ)
  const berryMat = new THREE.MeshStandardMaterial({ color: 0xd6304a, flatShading: true, roughness: 0.5 });
  const berry = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.2, 8), berryMat);
  berry.position.y = 0.98;
  berry.rotation.x = Math.PI;
  berry.castShadow = true;
  g.add(berry);
  const calyxMat = new THREE.MeshStandardMaterial({ color: 0x3a7a34, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, 4), calyxMat);
    const angle = (i / 5) * Math.PI * 2;
    leaf.position.set(Math.cos(angle) * 0.06, 1.06, Math.sin(angle) * 0.06);
    leaf.rotation.x = Math.PI * 0.15;
    g.add(leaf);
  }

  // 目(opts.ally: 野生時は少し冷たい印象の水色、なかま後は柔らかい色)
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a2a2a : 0x1a3a5a });
  [-0.16, 0.16].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), eyeMat);
    eye.position.set(ex, 0.5, 0.4);
    g.add(eye);
  });

  // シロップのしずく(下にぽたりと垂れる演出)
  const dripMat = new THREE.MeshStandardMaterial({
    color: 0xd6304a, flatShading: true, transparent: true, opacity: 0.7,
  });
  const drip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 6), dripMat);
  drip.position.set(0.1, 0.02, 0.32);
  drip.rotation.x = Math.PI;
  g.add(drip);

  return g;
}

/**
 * ソフトクリーム・スライム (ステージ14雑魚/水属性想定)
 * 雪山で溶けかけたソフトクリームが、コーンを引きずって歩き出した姿。
 */
function buildSoftServeSlime(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();

  const coneMat = new THREE.MeshStandardMaterial({ color: 0xc98a4a, flatShading: true, roughness: 0.9 });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.62, 8), coneMat);
  cone.position.y = 0.34;
  cone.rotation.x = Math.PI;
  cone.castShadow = true;
  g.add(cone);

  const creamMat = new THREE.MeshStandardMaterial({
    color: 0xfff1d8, flatShading: true, roughness: 0.38, metalness: 0.02,
  });
  const scoops = [
    { x: 0, y: 0.68, z: 0, r: 0.32 },
    { x: -0.13, y: 0.89, z: 0.02, r: 0.25 },
    { x: 0.11, y: 1.05, z: -0.01, r: 0.19 },
  ];
  scoops.forEach(({ x, y, z, r }) => {
    const scoop = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), creamMat);
    scoop.position.set(x, y, z);
    scoop.castShadow = true;
    g.add(scoop);
  });
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.22, 8), creamMat);
  tip.position.set(0.11, 1.23, -0.01);
  g.add(tip);

  const syrupMat = new THREE.MeshStandardMaterial({ color: 0xe8455f, flatShading: true, roughness: 0.4 });
  const syrup = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), syrupMat);
  syrup.position.set(0.17, 1.19, 0.13);
  g.add(syrup);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a2a2a }); // 2026/12/20: 目は黒く(赤い目は気持ち悪い)
  [-0.105, 0.105].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), eyeMat);
    eye.position.set(ex, 0.72, 0.3); // 2026/12/03 修正(du): 下のスクープの表面の前に出す
    g.add(eye);
  });

  return g;
}

/**
 * キーンとひめ (ステージ14ボス/水属性想定)
 * かき氷の山がそのままドレスになった姫。「アイスクリーム頭痛」がモチーフ。
 * 豆知識: 通称アイスクリーム頭痛は、冷たい物で喉の奥が急冷され、それを察知した
 * 神経が脳への血流を勘違いして頭痛信号を出す現象(実際に脳が凍るわけではない)。
 */
function buildIceHeadachePrincess(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();

  // かき氷の山ドレス(白→薄水色→ピンクの3段、既存のカップケーキのフロスティング
  // 積み上げパターンをドレスのシルエットに応用)
  const moundColors = [0xffffff, 0xd8f0ff, 0xffd8e8];
  let y = 0.05;
  const moundRadii = [0.62, 0.46, 0.3];
  moundRadii.forEach((r, i) => {
    const moundMat = new THREE.MeshStandardMaterial({
      color: moundColors[i], flatShading: true, roughness: 0.55,
    });
    const mound = new THREE.Mesh(new THREE.ConeGeometry(r, r * 1.3, 10), moundMat);
    mound.position.y = y + (r * 1.3) / 2;
    mound.castShadow = true;
    g.add(mound);
    if (i === 0) g.add(addOutline(mound, 0xb8d8e8, 1.05)); // 白すぎて溶け込むので縁取り
    y += r * 1.05;
  });

  // いちごシロップのしずく(ドレスの表面を薄く覆う半透明の層)
  const syrupMat = new THREE.MeshStandardMaterial({
    color: 0xd6304a, flatShading: true, transparent: true, opacity: 0.35, roughness: 0.4,
  });
  const syrup = new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.85, 10), syrupMat); // 2026/12/03 修正(du): 1段目の山(頂点y=0.856)を覆う大きさに
  syrup.position.y = 0.431;
  g.add(syrup);

  // 上半身
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xffe8d8, flatShading: true, roughness: 0.7 });
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), skinMat);
  torso.position.y = y + 0.15;
  torso.castShadow = true;
  g.add(torso);
  const headY = y + 0.5;
  // 2026/12/13 修正: 頭・ほっぺ・目・王冠を headGroup にまとめる。別々の部品だと
  // 戦闘モーションで頭だけが振れて目や王冠が取り残され、ずれて見えていた。
  const headGroup = new THREE.Group();
  headGroup.position.y = headY;
  g.add(headGroup);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  // ほっぺ(冷たさで少し赤らんでいる)
  const cheekMat = new THREE.MeshStandardMaterial({ color: 0xff9ab0, flatShading: true });
  [-0.13, 0.13].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), cheekMat);
    cheek.position.set(ex, -0.03, 0.18);
    headGroup.add(cheek);
  });

  // 目(opts.ally: 野生時は鋭い氷色、なかま後は落ち着いた色)
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x3a2a2a : 0x2a8ac0 });
  [-0.09, 0.09].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), eyeMat);
    eye.position.set(ex, 0, 0.2);
    headGroup.add(eye);
  });

  // 氷の王冠(小さな氷柱を環状に並べる)
  const crownMat = new THREE.MeshStandardMaterial({
    color: 0xaee0ff, flatShading: true, roughness: 0.2, metalness: 0.1,
  });
  for (let i = 0; i < 7; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 5), crownMat);
    const angle = (i / 7) * Math.PI * 2;
    spike.position.set(Math.cos(angle) * 0.18, 0.24, Math.sin(angle) * 0.18);
    spike.castShadow = true;
    headGroup.add(spike);
  }
  (g as any).userData.headGroup = headGroup;
  (g as any).userData.head = head;

  // マント代わりの氷柱(肩から垂れ下がる、崩れる演出の土台として後で使える)
  [-0.3, 0.3].forEach(ex => {
    const icicle = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.4, 6), crownMat);
    icicle.position.set(ex, y - 0.05, -0.15);
    icicle.rotation.x = Math.PI;
    icicle.castShadow = true;
    g.add(icicle);
  });

  return g;
}


/* ---------------------------------------------------------
   ステージ15専用モンスター (さばくのしま/乾物系)
   2026/09/13 追加。曲(砂漠.wav)の音色の明るさ・ノイズ感が全曲中最大という
   分析結果から、ギラつく日差し・砂嵐のジリジリした緊張感を意識した配色にした。
--------------------------------------------------------- */

/**
 * 干し柿ゴーレム (属性未定/暫定nature)
 * 表面に白い粉(柿霜)を吹いた干し柿がゴツゴツ固まった岩石タイプ。
 * buildRockClusterPropの「ごろっとした塊」の質感を、生き物として組み直した。
 * 豆知識: 表面の白い粉は「柿霜」と呼ばれる糖分の結晶で、カビではなく甘さの証。
 */
/** 静的な装飾メッシュを同じマテリアル同士で結合して描画回数を減らす (2026/12/07 軽量化)。
 *  目など個別に動く部品は parts に入れないこと。結合できなければそのまま追加する。 */
function mergeModelDecorations(g: any, parts: any[]): void {
  if (typeof mergeStaticPropMeshes !== 'function' || parts.length < 2) {
    parts.forEach((p) => g.add(p));
    return;
  }
  const tmp = new THREE.Group();
  parts.forEach((p) => tmp.add(p));
  mergeStaticPropMeshes(tmp);
  [...tmp.children].forEach((c) => g.add(c));
}

function buildDriedPersimmonGolem(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();

  // 干し柿本体(縦長の卵型、低ポリのIcosahedronで干し柿らしいゴツゴツ感を出す)
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xb5651d, flatShading: true, roughness: 1 });
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), bodyMat);
  body.scale.set(0.95, 1.35, 0.95);
  body.position.y = 0.58;
  body.rotation.y = 0.4;
  body.castShadow = true;
  g.add(body);

  // 柿霜(白い粉の結晶、daifukuおばけのきなこ粉パターンを流用)
  // 2026/12/07 軽量化: 単位球を拡大して使い回し、14個を1メッシュに結合する (見た目不変)
  const shisoMat = new THREE.MeshStandardMaterial({ color: 0xf0ead8, flatShading: true, roughness: 0.9 });
  const shisoGeo = new THREE.SphereGeometry(1, 5, 5);
  const shisoDots: any[] = [];
  for (let i = 0; i < 14; i++) {
    const angle = Math.random() * Math.PI * 2;
    const h = 0.25 + Math.random() * 0.6;
    const radius = 0.3 + Math.random() * 0.1;
    const dot = new THREE.Mesh(shisoGeo, shisoMat);
    const dotRadius = 0.025 + Math.random() * 0.02;
    dot.scale.set(dotRadius, dotRadius, dotRadius);
    dot.position.set(Math.cos(angle) * radius, h, Math.sin(angle) * radius * 0.8);
    shisoDots.push(dot);
  }
  mergeModelDecorations(g, shisoDots);

  // へたの茎(ねじれた枝)
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x5a3a20, flatShading: true, roughness: 0.9 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.22, 6), stemMat);
  stem.position.y = 1.12;
  stem.castShadow = true;
  g.add(stem);

  // へたの4枚葉(柿のヘタらしい十字配置)
  // 2026/12/07 軽量化: 同じジオメトリを使い回し、4枚を1メッシュに結合する (見た目不変)
  const calyxMat = new THREE.MeshStandardMaterial({ color: 0x6a4a28, flatShading: true, roughness: 0.9 });
  const calyxGeo = new THREE.ConeGeometry(0.14, 0.05, 4);
  const leaves: any[] = [];
  for (let i = 0; i < 4; i++) {
    const leaf = new THREE.Mesh(calyxGeo, calyxMat);
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    leaf.position.set(Math.cos(angle) * 0.14, 0.98, Math.sin(angle) * 0.14);
    leaf.rotation.x = Math.PI / 2;
    leaf.rotation.z = angle;
    leaves.push(leaf);
  }
  mergeModelDecorations(g, leaves);

  // 吊るし紐(干し柿らしく茎の上に輪を作る)
  const stringMat = new THREE.MeshStandardMaterial({ color: 0xe8d8b0, roughness: 0.9 });
  const stringLoop = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 6, 10), stringMat);
  stringLoop.position.y = 1.28;
  stringLoop.rotation.x = Math.PI / 2;
  g.add(stringLoop);

  // 目・口(素朴な表情)
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a1a10 : 0x1a0a05 });
  [-0.13, 0.13].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), eyeMat);
    eye.position.set(ex, 0.62, 0.35); // 2026/12/03 修正(du): 20面体の面の中心に合わせる
    g.add(eye);
  });

  return g;
}

/**
 * するめん (ステージ15雑魚/火属性想定)
 * 炙られて丸まったするめ。裂けた足を広げ、砂嵐の中を泳ぐように進む。
 */
function buildSurumen(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();

  const squidMat = new THREE.MeshStandardMaterial({ color: 0xc98243, flatShading: true, roughness: 0.92 });
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 0), squidMat);
  body.scale.set(0.78, 1.15, 0.32);
  body.position.y = 0.76;
  body.rotation.z = -0.14;
  body.castShadow = true;
  g.add(body);

  // 2026/12/07 軽量化: 静的な装飾 (ヒレ・足・吸盤) は同じマテリアル同士で
  // 結合して描画回数を減らす (見た目不変。目はまばたき対象のため結合しない)
  const finMat = new THREE.MeshStandardMaterial({ color: 0xe0a05c, flatShading: true, roughness: 0.9 });
  const finGeo = new THREE.ConeGeometry(0.2, 0.38, 4);
  const fins: any[] = [];
  [-1, 1].forEach(side => {
    const fin = new THREE.Mesh(finGeo, finMat);
    fin.position.set(side * 0.29, 0.92, -0.02);
    fin.rotation.z = side * -0.9;
    fin.rotation.x = Math.PI / 2;
    fins.push(fin);
  });
  mergeModelDecorations(g, fins);

  const legMat = new THREE.MeshStandardMaterial({ color: 0xa85d34, flatShading: true, roughness: 0.95 });
  const suckerGeo = new THREE.SphereGeometry(0.028, 6, 5);
  const suckerMat = new THREE.MeshBasicMaterial({ color: 0xf0c080 });
  const legs: any[] = [];
  const suckers: any[] = [];
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? -1 : 1;
    const row = i % 3;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.012, 0.48 - row * 0.04, 5), legMat);
    leg.position.set(side * (0.12 + row * 0.06), 0.27, 0.12 - row * 0.09);
    leg.rotation.z = side * (0.5 + row * 0.16);
    leg.rotation.x = -0.2;
    leg.castShadow = true;
    legs.push(leg);

    const sucker = new THREE.Mesh(suckerGeo, suckerMat);
    sucker.position.set(leg.position.x + side * 0.1, 0.1, leg.position.z + 0.08);
    suckers.push(sucker);
  }
  mergeModelDecorations(g, legs);
  mergeModelDecorations(g, suckers);

  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a2015 : 0x6a140a });
  [-0.105, 0.105].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), eyeMat);
    eye.position.set(ex, 0.8, 0.11); // 2026/12/03 修正(du): 体の前面(z=0.122)の前に出す
    g.add(eye);
  });

  return g;
}

/**
 * こうやどうふ将軍 (属性未定/暫定nature、ボス/miniboss想定)
 * 高野豆腐(凍み豆腐)をミイラのように包帯で巻いた武将。水を吸うと膨らむ特徴を
 * 腰の水筒(ひょうたん)で示唆している。既存の羊羹将軍と同系統の「箱型ボディ+兜」
 * 構成に合わせて作成。
 * 豆知識: 高野豆腐は豆腐を凍結・乾燥させたもので、水で戻すと元の何倍にも膨らむ。
 */
function buildKoyaTofuGeneral(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();

  // 高野豆腐の本体(淡い黄褐色の箱型、表面はスポンジ状の小さな穴が特徴)
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe0c898, flatShading: true, roughness: 0.95 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.1, 0.7), bodyMat);
  body.position.y = 0.65;
  body.castShadow = true;
  g.add(body);

  // スポンジ状の気泡(高野豆腐特有の小さな穴を暗い点で表現)
  const poreMat = new THREE.MeshBasicMaterial({ color: 0x8a6a3a });
  for (let i = 0; i < 16; i++) {
    const pore = new THREE.Mesh(new THREE.SphereGeometry(0.02, 5, 5), poreMat);
    pore.position.set(
      (Math.random() - 0.5) * 0.9,
      0.15 + Math.random() * 1.0,
      0.36
    );
    g.add(pore);
  }

  // 包帯(ミイラ風、体に斜めに巻きつく帯)
  const bandageMat = new THREE.MeshStandardMaterial({ color: 0xf0e8d8, flatShading: true, roughness: 0.85 });
  const bandageAngles = [-0.5, 0, 0.5];
  bandageAngles.forEach(rot => {
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 0.75), bandageMat);
    band.position.y = 0.65 + rot * 0.3;
    band.rotation.z = rot * 0.35;
    band.castShadow = true;
    g.add(band);
  });

  // 兜(羊羹将軍と同系統、色を乾いた素材感に変更)
  const kabutoMat = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, flatShading: true, roughness: 0.7 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), kabutoMat);
  dome.position.y = 1.28;
  dome.castShadow = true;
  g.add(dome);

  const goldMat = new THREE.MeshStandardMaterial({ color: 0xc8a838, metalness: 0.3, roughness: 0.5, flatShading: true });
  const crescent = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.045, 6, 12, Math.PI), goldMat);
  crescent.position.set(0, 1.55, 0.05);
  crescent.rotation.x = Math.PI / 2;
  g.add(crescent);

  // 目(2026/12/16 委任判断: 敵ボスは金色、なかま後は落ち着いた色)
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x3a2a10 : 0xffc94d });
  eyeMat.userData = { preserveBossEyeColor: !opts.ally };
  [-0.16, 0.16].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), eyeMat);
    eye.position.set(ex, 0.98, 0.37);
    g.add(eye);
  });

  // 腰の水筒(ひょうたん型、「水を吸うと膨らむ」特徴の伏線プロップ)
  const gourdMat = new THREE.MeshStandardMaterial({ color: 0x3a7ab0, flatShading: true, roughness: 0.4 });
  const gourdLower = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), gourdMat);
  gourdLower.position.set(0.44, 0.33, 0.28); // 2026/12/03 修正(du): 包帯の下に出す
  g.add(gourdLower);
  const gourdUpper = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), gourdMat);
  gourdUpper.position.set(0.44, 0.48, 0.28);
  g.add(gourdUpper);

  // 背中の軍旗(乾いた色調)
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 1.0, 6),
    new THREE.MeshStandardMaterial({ color: 0x5a4028 })
  );
  pole.position.set(0, 1.3, -0.4);
  g.add(pole);
  const flag = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.4, 0.02),
    new THREE.MeshStandardMaterial({ color: 0xb5651d, flatShading: true })
  );
  flag.position.set(0.16, 1.55, -0.4);
  g.add(flag);

  return g;
}

/**
 * 杏仁どうふスプライト (ステージ16雑魚/水属性想定)
 * 杏仁豆腐のひと切れにクコの実とミントを飾った、ぷるぷるした精霊。
 */
function buildAlmondTofuSprite(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();

  const tofuMat = new THREE.MeshStandardMaterial({
    // 2026/12/17 微調整(夜間点検): 体色を白寄りにし、透けで灰色に沈まないようにする
    color: 0xffffff, flatShading: true, roughness: 0.24,
    transparent: true, opacity: 0.95,
  });
  const tofu = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.68, 0.7), tofuMat);
  tofu.position.y = 0.48;
  tofu.castShadow = true;
  g.add(tofu);

  const almondMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, flatShading: true, roughness: 0.5 });
  const almond = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), almondMat);
  almond.scale.set(1.2, 0.45, 0.72);
  almond.position.set(-0.12, 0.86, 0.08);
  g.add(almond);

  const gojiMat = new THREE.MeshStandardMaterial({ color: 0xd6304a, flatShading: true, roughness: 0.55 });
  const goji = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), gojiMat);
  goji.scale.set(0.8, 1.25, 0.8);
  goji.position.set(0.12, 0.86, 0.08);
  g.add(goji);

  const mintMat = new THREE.MeshStandardMaterial({ color: 0x4a9c4a, flatShading: true, roughness: 0.65 });
  const mint = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 4), mintMat);
  mint.position.set(0.2, 0.94, -0.02);
  mint.rotation.z = -0.8;
  g.add(mint);

  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a2a2a : 0x5a1830 });
  // 2026/12/17 微調整(夜間点検): 目間隔を少し狭める
  [-0.12, 0.12].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), eyeMat);
    eye.position.set(ex, 0.5, 0.36);
    g.add(eye);
  });

  return g;
}


/* ---------------------------------------------------------
   ステージ16専用モンスター (りゅうのしま/中華料理系)
   2026/09/13 追加。曲(龍ステージ.mp3)はテンポが4曲中最も遅いが音圧(エネルギー量)は
   最大という分析結果から、「速さより重さ・スケール」で押す方向性にした。
--------------------------------------------------------- */

/**
 * 小籠包バクダン (火属性想定)
 * 熱々のスープを皮の中に溜め込んだ小籠包。破裂すると熱湯攻撃を仕掛けてくる。
 * 豆知識: 小籠包の皮の中身は常温でゼリー状に固まった「煮こごり」で、蒸すことで
 * 再び熱いスープに戻る。
 */
function buildXiaolongbaoBomb(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();

  // ふっくらした皮の本体
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf0e0c8, flatShading: true, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.46, 14, 10), skinMat);
  body.scale.set(1, 0.9, 1);
  body.position.y = 0.44;
  body.castShadow = true;
  g.add(body);

  // ひだ(小籠包特有の放射状のひだをてっぺんに並べる)
  const pleatMat = new THREE.MeshStandardMaterial({ color: 0xe8d0a8, flatShading: true, roughness: 0.7 });
  const pleatCount = 10;
  for (let i = 0; i < pleatCount; i++) {
    const pleat = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.12, 4), pleatMat);
    const angle = (i / pleatCount) * Math.PI * 2;
    pleat.position.set(Math.cos(angle) * 0.11, 0.78, Math.sin(angle) * 0.11); // 2026/12/03 修正(du): ヒダの先端を体の表面の外に出す
    pleat.rotation.z = Math.cos(angle) * 0.35;
    pleat.rotation.x = Math.sin(angle) * 0.35;
    g.add(pleat);
  }
  // 中央のねじり結び目
  const knot = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 6), pleatMat);
  knot.position.y = 0.88;
  g.add(knot);

  // 縫い目にうっすら光る熱の警告ライン(危険色)
  const seamMat = new THREE.MeshBasicMaterial({ color: 0xff6a3a, transparent: true, opacity: 0.55 });
  const seam = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.012, 6, 20), seamMat); // 2026/12/03 修正(du): 体の半径(0.455)より大きく
  seam.position.y = 0.5;
  seam.rotation.x = Math.PI / 2;
  g.add(seam);

  // 湯気(半透明の細い曲線シルエットを重ねて表現)
  const steamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 });
  [-0.1, 0.1].forEach((ex, idx) => {
    const steam = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 6, 10, Math.PI * 1.3), steamMat);
    steam.position.set(ex, 1.0 + idx * 0.06, 0);
    steam.rotation.z = idx === 0 ? 0.4 : -0.4;
    g.add(steam);
  });

  // 目(opts.ally: 野生時は少し熱そうな赤み、なかま後は落ち着いた色)
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a2015 : 0x5a1005 });
  [-0.14, 0.14].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eye.position.set(ex, 0.55, 0.4); // 2026/12/20: 顔を上げる
    g.add(eye);
  });

  return g;
}

/**
 * 龍鬚糖の化身 (ステージ16ボス/属性未定、captureRarityTier: 'miniboss'想定)
 * 中華の伝統菓子「龍鬚糖(ドラゴンズビアードキャンディ)」がモチーフ。麦芽糖を
 * 何千本もの極細の糸状に伸ばして作る飴で、その糸が龍のひげのように見えることから
 * 名付けられた実在のお菓子。糸状の質感をそのまま「白い糸を無数に纏った龍」の
 * ビジュアルに直結させた、このステージの目玉モンスター。
 * 豆知識: 職人が飴を伸ばして畳んでを繰り返し、最終的に1万本以上の糸状にする
 * 手作業のお菓子。糸の細さが職人の技術の証。
 */
function buildDragonBeardCandySpirit(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();

  // 胴体(龍らしい曲線シルエットをCatmullRomCurve3+TubeGeometryで作る。
  // このプロジェクトで初めてTubeGeometryを使う箇所。既存の箱/球の組み合わせだけでは
  // 「うねる龍」の曲線は表現しづらいための新規手法)
  const bodyCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.3, 0.6),
    new THREE.Vector3(0.25, 0.5, 0.25),
    new THREE.Vector3(-0.2, 0.65, -0.1),
    new THREE.Vector3(0.15, 0.8, -0.45),
    new THREE.Vector3(-0.05, 1.0, -0.75),
  ]);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xfffaf0, flatShading: false, roughness: 0.35, metalness: 0.05,
  });
  const bodyTube = new THREE.Mesh(new THREE.TubeGeometry(bodyCurve, 32, 0.16, 8, false), bodyMat);
  bodyTube.castShadow = true;
  g.add(bodyTube);
  g.add(addOutline(bodyTube, 0xd8c8a8, 1.06)); // 白いので視認性確保の縁取り

  // 無数の糸(龍鬚糖らしい極細の飴の糸を、胴体に沿って放射状に何本も生やす)
  const threadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, transparent: true, opacity: 0.85 });
  const threadPoints = bodyCurve.getPoints(24);
  threadPoints.forEach((pt: any, i: number) => {
    if (i % 2 !== 0) return; // 密度を間引いて負荷を抑える
    for (let j = 0; j < 3; j++) {
      const angle = (j / 3) * Math.PI * 2 + i * 0.4;
      const len = 0.1 + Math.random() * 0.12;
      const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.008, len, 4), threadMat);
      thread.position.set(
        pt.x + Math.cos(angle) * 0.17,
        pt.y + Math.sin(angle) * 0.17 * 0.6,
        pt.z
      );
      thread.rotation.z = angle + Math.PI / 2;
      g.add(thread);
    }
  });

  // 頭部(胴体の先端に配置)
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, flatShading: true, roughness: 0.35 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), headMat);
  head.scale.set(1, 0.85, 1.3);
  head.position.set(0, 0.3, 0.85);
  head.castShadow = true;
  g.add(head);
  g.add(addOutline(head, 0xd8c8a8, 1.06));

  // 角(細い円錐、飴細工らしいカーブ感を出すため2段に分けて傾ける)
  const hornMat = new THREE.MeshStandardMaterial({ color: 0xe8c878, flatShading: true, roughness: 0.4 });
  [-0.1, 0.1].forEach(ex => {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.22, 6), hornMat);
    horn.position.set(ex, 0.52, 0.78);
    horn.rotation.x = -0.4;
    horn.rotation.z = ex > 0 ? 0.2 : -0.2;
    g.add(horn);
  });

  // ひげ(頭部から伸びる長い飴の糸、龍鬚糖=「龍のひげ飴」という名前の由来を直接表現)
  [-0.15, 0.15].forEach(ex => {
    const whisker = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.015, 0.5, 5), threadMat);
    whisker.position.set(ex, 0.25, 1.05);
    whisker.rotation.x = Math.PI / 2.3;
    whisker.rotation.z = ex > 0 ? -0.3 : 0.3;
    g.add(whisker);
  });

  // 目(opts.ally: 野生時は鋭い金色、なかま後は落ち着いた色)
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x3a2a10 : 0xd4a838 });
  [-0.1, 0.1].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), eyeMat);
    eye.position.set(ex, 0.34, 1.13); // 2026/12/03 修正(du): 頭の前面(z=1.127)の前に出す
    g.add(eye);
  });

  // 中の落花生の粉フィリング(実物の龍鬚糖は落花生粉を中に包んで作る。半透明の胴体の
  // 中心に見え隠れさせることで、実在のお菓子構造をさりげなく再現する豆知識演出)
  const fillingMat = new THREE.MeshStandardMaterial({ color: 0xc89858, flatShading: true, roughness: 0.9 });
  const filling = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), fillingMat);
  filling.position.set(-0.11, 0.62, 0.08); // 2026/12/03 修正(du): 胴体の管の中心(曲線上の点)に置く
  g.add(filling);

  // ボスとしての存在感を出すため全体を1.4倍に調整
  g.scale.setScalar(1.4);

  return g;
}


/* ---------------------------------------------------------
   ステージ16 最終ボス: 菌王「ビブリオ大王」(3段階) + いい菌の仲間「麹の精」
   2026/11/20 追加。
   ・菌王は1つの作りを色と飾りだけ変えた3段階(①ベタベタ ②ぷくぷく ③のこりび)。
     ステージ9の衛兵隊長と同じ「同じ体つきの色違い」で、新しいモデルの数を増やさない。
   ・モデル: 腸炎ビブリオ(海水の塩気を好み、増えるのがとても速い・真水と加熱に弱い菌)
     をモチーフに、ブツブツのコロニー・長い鞭毛(しっぽ)・王冠をつけた。
   ・麹の精: 米麹(白いふわふわのカビ)の精。同じ「菌」でも発酵で味噌・醤油・甘酒を作る「いい菌」。
--------------------------------------------------------- */
interface KinKingLook {
  body: number; bump: number; eye: number; crown: number;
  emissive: number; emissiveIntensity: number; scale: number;
  drips: boolean; bubbles: boolean; flames: boolean;
}

function buildKinKingBase(look: KinKingLook, opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: look.body, flatShading: true, roughness: 0.45,
    emissive: look.emissive, emissiveIntensity: look.emissiveIntensity,
  });
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 1), bodyMat);
  body.scale.set(1.05, 0.92, 1.0);
  body.position.y = 0.72;
  body.castShadow = true;
  g.add(body);

  // 菌のコロニーのブツブツ
  const bumpMat = new THREE.MeshStandardMaterial({ color: look.bump, flatShading: true, roughness: 0.5 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.3;
    const lift = ((i % 3) - 1) * 0.2;
    const bump = new THREE.Mesh(new THREE.SphereGeometry(0.09 + (i % 2) * 0.03, 8, 6), bumpMat);
    bump.position.set(Math.cos(a) * 0.57, 0.72 + lift, Math.sin(a) * 0.57);
    g.add(bump);
  }

  // 怒った目(白目+瞳)とまゆ
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a2a2a : look.eye });
  pupilMat.userData = { preserveBossEyeColor: !opts.ally }; // 菌王の目色をEX/第2形態の色変えで赤へ寄せない
  const browMat = new THREE.MeshStandardMaterial({ color: 0x1c1018, flatShading: true });
  [-1, 1].forEach(side => {
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), whiteMat);
    white.position.set(side * 0.22, 0.86, 0.5);
    g.add(white);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), pupilMat);
    pupil.position.set(side * 0.22, 0.85, 0.61);
    g.add(pupil);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.05), browMat);
    brow.position.set(side * 0.22, 1.01, 0.52);
    brow.rotation.z = -side * 0.5;
    g.add(brow);
  });

  // 大きな口と牙
  const mouthMat = new THREE.MeshStandardMaterial({ color: 0x2a0d18, flatShading: true });
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 6), mouthMat);
  mouth.scale.set(1.5, 0.55, 0.55);
  mouth.position.set(0, 0.58, 0.54);
  g.add(mouth);
  const toothMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, flatShading: true });
  [-0.13, -0.045, 0.045, 0.13].forEach(tx => {
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 6), toothMat);
    tooth.position.set(tx, 0.62, 0.62);
    tooth.rotation.x = Math.PI;
    g.add(tooth);
  });

  // 王冠
  const crownMat = new THREE.MeshStandardMaterial({
    color: look.crown, flatShading: true, roughness: 0.3, metalness: 0.4,
  });
  const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.3, 0.1, 10), crownMat);
  crownBase.position.y = 1.32;
  g.add(crownBase);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 6), crownMat);
    spike.position.set(Math.cos(a) * 0.22, 1.47, Math.sin(a) * 0.22);
    g.add(spike);
  }

  // 鞭毛(しっぽ): ビブリオ菌の特徴。うしろへ波うつ小さな玉の列
  const tailMat = new THREE.MeshStandardMaterial({ color: look.bump, flatShading: true, roughness: 0.5 });
  for (let k = 0; k < 7; k++) {
    const seg = new THREE.Mesh(new THREE.SphereGeometry(0.1 - k * 0.01, 8, 6), tailMat);
    seg.position.set(Math.sin(k * 0.9) * 0.2, 0.5 - k * 0.03, -0.55 - k * 0.14);
    g.add(seg);
  }

  // ①ベタベタ: 体の下へ垂れるどろどろ
  if (look.drips) {
    const dripMat = new THREE.MeshStandardMaterial({ color: look.body, flatShading: true, roughness: 0.3 });
    [[-0.35, 0.34, 0.18], [0.1, 0.3, 0.42], [0.38, 0.36, -0.05], [-0.1, 0.32, -0.4], [0.28, 0.3, 0.3]].forEach(([x, y, z], i) => {
      const h = 0.22 + (i % 3) * 0.08;
      const drip = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.07, h, 6), dripMat);
      drip.position.set(x!, y! - h / 2 + 0.18, z!);
      g.add(drip);
    });
  }
  // ②ぷくぷく: ふくらむ泡
  if (look.bubbles) {
    const bubbleMat = new THREE.MeshStandardMaterial({
      color: 0xbff6f0, flatShading: true, roughness: 0.15, transparent: true, opacity: 0.45,
    });
    [[-0.62, 1.0, 0.2, 0.17], [0.66, 0.9, 0.1, 0.2], [-0.5, 0.35, 0.45, 0.14], [0.55, 0.4, -0.3, 0.16], [0.05, 1.5, -0.3, 0.13], [-0.3, 0.2, -0.55, 0.12]].forEach(([x, y, z, r]) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(r!, 10, 8), bubbleMat);
      b.position.set(x!, y!, z!);
      g.add(b);
    });
  }
  // ③のこりび: 王冠の炎と、体を走る光るひび
  if (look.flames) {
    const flameMat = new THREE.MeshStandardMaterial({
      color: 0xff9a2a, flatShading: true, emissive: 0xff5a10, emissiveIntensity: 0.9,
    });
    // 2026/12/04 追加: のこりび菌王の待機・技モーション(炎のゆらめき・明滅)から
    // 炎と光る素材を触れるよう、参照を userData に残す(battle-effects.ts の
    // updateEmberKingFx が毎フレーム大きさと emissiveIntensity を揺らす)。
    // base は作ったときの emissiveIntensity で、揺らぎはこの値への倍率で掛ける。
    const emberFlames: any[] = [];
    [[-0.18, 1.7, 0.0, 0.16], [0, 1.78, 0.0, 0.22], [0.18, 1.7, 0.0, 0.16], [0.0, 1.66, 0.18, 0.14]].forEach(([x, y, z, h]) => {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.07, h! * 1.6, 6), flameMat);
      f.position.set(x!, y!, z!);
      g.add(f);
      emberFlames.push(f);
    });
    const crackMat = new THREE.MeshStandardMaterial({
      color: 0xffc04a, emissive: 0xff7a1a, emissiveIntensity: 1.0, flatShading: true,
    });
    [[-0.3, 0.45, 0.47, 0.5], [0.34, 0.95, 0.46, -0.6], [-0.1, 0.3, 0.41, 0.2]].forEach(([x, y, z, rz]) => { // 2026/12/03 修正(du): ひびを体の表面に載せる
      const crack = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.03), crackMat); // 2026/12/03 修正(du): 短くして端の浮きを減らす
      crack.position.set(x!, y!, z!);
      crack.rotation.z = rz!;
      g.add(crack);
    });
    g.userData.emberFlames = emberFlames;
    g.userData.emberGlowMats = [
      { mat: flameMat, base: 0.9 },
      { mat: crackMat, base: 1.0 },
      { mat: bodyMat, base: look.emissiveIntensity },
    ];
  }

  g.scale.setScalar(look.scale);
  return g;
}

/** ①ベタベタ菌王: 闇属性。紫黒いどろどろ。「つけない」(まず付着させない)の段階 */
function buildKinKingSticky(opts: { ally?: boolean } = {}) {
  return buildKinKingBase({
    body: 0x5a2f6e, bump: 0x8a5aa0, eye: 0xffc94d, crown: 0xc9a23a, // 敵ボスの目は金色(2026/12/16委任判断)
    emissive: 0x2a0a3a, emissiveIntensity: 0.15, scale: 1.0,
    drips: true, bubbles: false, flames: false,
  }, opts);
}
/** ②ぷくぷく菌王: 水属性。青緑のふくらむ体。「増やさない」(菌が増える)の段階 */
function buildKinKingPuffy(opts: { ally?: boolean } = {}) {
  return buildKinKingBase({
    body: 0x2f8f86, bump: 0x6fd0c4, eye: 0xffe14a, crown: 0xd9b84a,
    emissive: 0x0a3a38, emissiveIntensity: 0.18, scale: 1.12,
    drips: false, bubbles: true, flames: false,
  }, opts);
}
/** ③のこりび菌王: 炎属性。熱でひびわれ、のこりびをまとう。「やっつける」(加熱)の段階 */
function buildKinKingEmber(opts: { ally?: boolean } = {}) {
  return buildKinKingBase({
    body: 0x8a2a1c, bump: 0xd0562a, eye: 0xfff0a0, crown: 0xffc04a,
    emissive: 0x4a0f06, emissiveIntensity: 0.5, scale: 1.2,
    drips: false, bubbles: false, flames: true,
  }, opts);
}

/**
 * 寄生虫ビブリオ (2026/12/04 追加・eb)
 * 菌王ビブリオ大王の「仮の姿」。タケオに取りついた黒いしぶきと、カニロードを
 * 操っていた寄生虫の正体。黒紫の節のある体に、病んだ緑の斑点と大きな一つ目。
 * 目は赤にしない(薄黄の目+黒い瞳)。
 */
function buildParasiteVibrio(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2e2438, flatShading: true, roughness: 0.55 });
  const spotMat = new THREE.MeshStandardMaterial({ color: 0x5a8a3a, flatShading: true, roughness: 0.7 });
  // 節のある体: 頭から尾へ細くなる玉の列(S字にうねらせる)
  const SEGMENTS = 9;
  for (let i = 0; i < SEGMENTS; i++) {
    const t = i / (SEGMENTS - 1);
    const r = 0.34 * (1 - t * 0.55);
    const seg = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), bodyMat);
    seg.position.set(Math.sin(t * 2.4) * 0.28, 0.34 - t * 0.1, 0.42 - t * 1.15);
    seg.castShadow = true;
    g.add(seg);
    if (i % 2 === 0) {
      const spot = new THREE.Mesh(new THREE.SphereGeometry(r * 0.38, 6, 5), spotMat);
      spot.position.set(seg.position.x + r * 0.55, seg.position.y + r * 0.55, seg.position.z + r * 0.4);
      g.add(spot);
    }
  }
  // 大きな一つ目(薄黄+黒い瞳)
  const eyeWhite = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xfff6c8, flatShading: true, roughness: 0.3 }));
  eyeWhite.position.set(0, 0.52, 0.62);
  g.add(eyeWhite);
  const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0x14100c, flatShading: true }));
  pupil.position.set(0, 0.52, 0.77);
  g.add(pupil);
  // 触角2本
  const feelerMat = new THREE.MeshStandardMaterial({ color: 0x1d1826, flatShading: true });
  [-1, 1].forEach(side => {
    const feeler = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.035, 0.42, 5), feelerMat);
    feeler.position.set(side * 0.16, 0.72, 0.5);
    feeler.rotation.z = side * -0.5;
    feeler.rotation.x = -0.4;
    g.add(feeler);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), spotMat);
    tip.position.set(side * 0.27, 0.9, 0.42);
    g.add(tip);
  });
  // 小さな牙
  const fangMat = new THREE.MeshStandardMaterial({ color: 0xe8e4d0, flatShading: true });
  [-0.09, 0.09].forEach(x => {
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.11, 5), fangMat);
    fang.position.set(x, 0.22, 0.66);
    fang.rotation.x = Math.PI;
    g.add(fang);
  });
  // 足元の黒いしぶき(取りつくときの姿)
  const splashMat = new THREE.MeshStandardMaterial({ color: 0x17121f, flatShading: true, roughness: 0.4 });
  [[0, 0.03, 0.45, 0.3], [0.4, 0.025, 0.1, 0.18], [-0.38, 0.025, 0.15, 0.15], [0.15, 0.02, -0.4, 0.13]].forEach(([x, y, z, r]) => {
    const drop = new THREE.Mesh(new THREE.SphereGeometry(r!, 8, 6), splashMat);
    drop.scale.y = 0.35;
    drop.position.set(x!, y!, z!);
    g.add(drop);
  });
  return g;
}

/**
 * くされおにぎり (2026/12/04 追加・eb)
 * ステージ17の腐った食べ物。カビに覆われて緑がかったおにぎり。海苔はへたり、
 * 目つきもぐったりしている。目は黒。
 */
function buildRottenOnigiri(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const riceMat = new THREE.MeshStandardMaterial({ color: 0xaebfa0, flatShading: true, roughness: 0.95 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.62, 3, 1), riceMat);
  body.position.y = 0.42;
  body.rotation.y = Math.PI;
  body.castShadow = true;
  g.add(body);
  // へたった海苔
  const noriMat = new THREE.MeshStandardMaterial({ color: 0x22301e, flatShading: true, roughness: 0.9 });
  const nori = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.05), noriMat);
  nori.position.set(0.03, 0.3, 0.36);
  nori.rotation.z = 0.18;
  g.add(nori);
  // カビの斑点
  const moldMat = new THREE.MeshStandardMaterial({ color: 0x4a7a2e, flatShading: true, roughness: 0.8 });
  const moldMat2 = new THREE.MeshStandardMaterial({ color: 0x77994a, flatShading: true, roughness: 0.8 });
  // 斑点は顔のまわりを避けて置く。2026/12/20: カビ玉は3個程度に減らした
  [[-0.28, 0.72, 0.2, 0.055], [0.28, 0.42, 0.22, 0.045], [0.02, 0.8, 0.16, 0.05]].forEach(([x, y, z, r], i) => {
    const spot = new THREE.Mesh(new THREE.SphereGeometry(r!, 7, 6), i % 2 ? moldMat2 : moldMat);
    spot.position.set(x!, y!, z!);
    g.add(spot);
  });
  // ぐったりした目(黒)と口(2026/12/17 修正・夜間点検: 海苔とカビ斑点に
  // 埋もれて読めなかったため、目を大きくして海苔より上のご飯の面へ移し、
  // 口も海苔の上端より上へ出す。体の向きは変えない)
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, flatShading: true });
  [-1, 1].forEach(side => {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.04, 0.03), eyeMat);
    eye.position.set(side * 0.13, 0.6, 0.4);
    eye.rotation.z = side * 0.3; // 眉をそろえる
    g.add(eye);
  });
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 5), eyeMat);
  mouth.scale.set(1.4, 0.55, 0.4);
  mouth.position.set(0, 0.5, 0.42);
  g.add(mouth);
  return g;
}

/**
 * くさりたまご (2026/12/04 追加・eb)
 * ステージ17の腐った食べ物。ひびの入った卵から、どろどろが漏れている。
 * 目は黒(ぐるぐるではなく、とろんと垂れた半目)。
 */
function buildRottenEgg(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xd3c98f, flatShading: true, roughness: 0.85 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), shellMat);
  body.scale.set(1, 1.22, 1);
  body.position.y = 0.52;
  body.castShadow = true;
  g.add(body);
  // ひび(暗い細い箱を3つ、表面に沿わせる)
  const crackMat = new THREE.MeshStandardMaterial({ color: 0x4a4230, flatShading: true });
  [[0.05, 0.82, 0.36, 0.5], [-0.08, 0.72, 0.38, -0.6], [0.12, 0.62, 0.36, 0.9]].forEach(([x, y, z, rz]) => {
    const crack = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.028, 0.03), crackMat);
    crack.position.set(x!, y!, z!);
    crack.rotation.z = rz!;
    g.add(crack);
  });
  // カビの斑点
  const moldMat = new THREE.MeshStandardMaterial({ color: 0x4a7a2e, flatShading: true, roughness: 0.8 });
  [[-0.3, 0.45, 0.28, 0.1], [0.28, 0.3, 0.3, 0.08], [-0.12, 0.95, 0.3, 0.07]].forEach(([x, y, z, r]) => {
    const spot = new THREE.Mesh(new THREE.SphereGeometry(r!, 7, 6), moldMat);
    spot.position.set(x!, y!, z!);
    g.add(spot);
  });
  // 漏れ出たどろどろ(足元のたまり+垂れ)
  const gooMat = new THREE.MeshStandardMaterial({ color: 0x6a8a3a, flatShading: true, roughness: 0.35 });
  const puddle = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.56, 0.06, 12), gooMat);
  puddle.position.y = 0.03;
  g.add(puddle);
  const drip = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, 0.3, 6), gooMat);
  drip.position.set(0.3, 0.28, 0.3);
  g.add(drip);
  // とろんとした半目(黒)と小さな口
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, flatShading: true });
  [-1, 1].forEach(side => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 7, 6), eyeMat);
    eye.scale.set(1, 0.55, 0.5);
    eye.position.set(side * 0.15, 0.55, 0.4);
    g.add(eye);
  });
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.045, 7, 5), eyeMat);
  mouth.scale.set(1.2, 0.5, 0.4);
  mouth.position.set(0, 0.4, 0.42);
  g.add(mouth);
  return g;
}

/**
 * 麹の精 (いい菌の仲間 / 自然属性想定)
 * 米麹の白いふわふわをまとった、ちいさな精。同じ「菌」でも、発酵で味噌・醤油・甘酒を作ってくれる味方。
 * 豆知識: 麹は「ニホンコウジカビ」というカビの仲間。食べ物を傷ませる菌とは違い、
 * 食べ物のうまみを増やす。日本の発酵食品(味噌・醤油・みりん・日本酒)は、麹がなければ作れない。
 */
function buildKojiSprite(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();

  const furMat = new THREE.MeshStandardMaterial({ color: 0xfaf6e8, flatShading: true, roughness: 0.95 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10), furMat);
  body.position.y = 0.46;
  body.castShadow = true;
  g.add(body);
  // 白いふわふわの毛玉
  for (let i = 0; i < 16; i++) {
    const t = i / 16;
    const a = t * Math.PI * 2 * 3.0;
    const h = 0.12 + t * 0.7;
    const r = Math.sqrt(Math.max(0, 0.4 * 0.4 - (h - 0.46) * (h - 0.46))) * 1.0;
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.07 + (i % 3) * 0.015, 8, 6), furMat);
    tuft.position.set(Math.cos(a) * r, h, Math.sin(a) * r);
    g.add(tuft);
  }
  // 頭の上の稲穂(米)
  const riceMat = new THREE.MeshStandardMaterial({ color: 0xe8d28a, flatShading: true, roughness: 0.7 });
  [-0.1, 0, 0.1].forEach((rx, i) => {
    const grain = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), riceMat);
    grain.scale.set(0.8, 1.6, 0.8);
    grain.position.set(rx, 0.98 + (i === 1 ? 0.05 : 0), 0);
    grain.rotation.z = (i - 1) * -0.3;
    g.add(grain);
  });
  // ほっぺ・目・口
  const cheekMat = new THREE.MeshStandardMaterial({ color: 0xffc2c8, flatShading: true });
  [-0.2, 0.2].forEach(cx => {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), cheekMat);
    cheek.scale.set(1, 0.7, 0.5);
    cheek.position.set(cx, 0.4, 0.36);
    g.add(cheek);
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: opts.ally ? 0x2a2a2a : 0x3a2a1a });
  [-0.13, 0.13].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eye.position.set(ex, 0.52, 0.37);
    g.add(eye);
  });
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 12, Math.PI), eyeMat);
  smile.position.set(0, 0.42, 0.39);
  smile.rotation.z = Math.PI;
  g.add(smile);
  // 2026/12/09 変更: 丸い球状のキャラは手足なし(ユーザー指示)。稲穂の手を外した。

  return g;
}

/* ---------------------------------------------------------
   ダークモンブラン (ステージ13ボス。2026/12/02 作成、2026/12/03 復元)
   kaniが送ってくれた古いzip(cn)の models-stage14-16.ts から2関数だけ復元。
   現在のファイルは du の修正などで変わっているため、ファイルごと上書きせず追加のみ。
   地雷系のライバル(女の子): フリルのドレス、黒リボン、ハートの髪留め、
   頭の上にモンブランクリームの渦巻き、目はピンク 0xff5c8a(敵のときも赤くしない)。
   手足は内蔵しない。limbPolicyFor は both なので ensureModelArmNodes が付ける。
--------------------------------------------------------- */

function buildDarkMontBlanc(opts: { ally?: boolean } = {}) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3a1f2e, flatShading: false, roughness: 0.55 }); // ダークプラムの体
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xffd9e8, flatShading: false, roughness: 0.6 }); // モンブランクリーム(淡ピンク)
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x241428, flatShading: true, roughness: 0.5 }); // 地雷系の黒
  const pinkMat = new THREE.MeshStandardMaterial({ color: 0xff5c8a, flatShading: false, roughness: 0.45 }); // 地雷系のピンク
  const chestnutMat = new THREE.MeshStandardMaterial({ color: 0x6a3a1a, flatShading: true, roughness: 0.3, metalness: 0.1 }); // てっぺんの栗(ツヤあり)
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x221122, transparent: true, opacity: 0.22, depthWrite: false });

  // 足元のソフトシャドウ
  const shadowMesh = new THREE.Mesh(new THREE.CircleGeometry(0.34, 20), shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.015, 0.02);
  shadowMesh.userData.skipCharacterPolish = true;
  shadowMesh.name = 'ground-shadow';
  shadowMesh.userData.isGroundShadow = true;
  shadowMesh.userData.skipCharacterPolish = true;
  g.add(shadowMesh);
  g.userData.shadow = shadowMesh; // 仕上げで接触影を重ねない

  // 体 (丸くてちびっこい。桜餅と鏡合わせのシルエット)
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 18), bodyMat);
  body.scale.set(1, 0.95, 0.92);
  body.position.y = 0.45;
  body.castShadow = true;
  g.add(body);

  // フリルの黒いドレス (すそにピンクのフリル)
  const dress = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.44, 0.28, 20, 1, true), blackMat);
  dress.position.y = 0.22;
  g.add(dress);
  const frill = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.03, 8, 24), pinkMat);
  frill.rotation.x = Math.PI / 2;
  frill.position.y = 0.10;
  g.add(frill);
  // 2026/12/02 可愛く: フリルを3段に。すその下に黒いフリル、ウエストにピンクのフリル、
  // 首元に前の半分だけのフリル(横のおだんごに端が隠れる)。
  const frillUnder = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.03, 8, 24), blackMat);
  frillUnder.rotation.x = Math.PI / 2;
  frillUnder.position.y = 0.05;
  g.add(frillUnder);
  const frillWaist = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.02, 8, 24), pinkMat);
  frillWaist.rotation.x = Math.PI / 2;
  frillWaist.position.y = 0.35;
  g.add(frillWaist);
  const frillCollar = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.025, 8, 24, Math.PI), pinkMat);
  frillCollar.rotation.x = Math.PI / 2;
  frillCollar.position.y = 0.68;
  g.add(frillCollar);

  // モンブランクリームの渦巻きヘア (3段にしぼる)
  const swirlSizes: Array<[number, number]> = [[0.34, 0.82], [0.27, 0.94], [0.19, 1.05]];
  swirlSizes.forEach(([r, y], i) => {
    const swirl = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r, 0.12, 20), creamMat);
    swirl.position.y = y;
    swirl.rotation.y = i * 0.6;
    swirl.castShadow = true;
    g.add(swirl);
  });
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.10, 20, 16), creamMat);
  tip.position.y = 1.14;
  g.add(tip);
  // 2026/12/02 可愛く: 渦巻きの根元にしぼったクリームの玉を5つ(前・斜め前・斜め後ろ)。
  // 横のおだんごの位置は空けてある。
  [[0.226, 0.226], [0, 0.32], [-0.226, 0.226], [-0.226, -0.226], [0.226, -0.226]].forEach(([dx, dz]) => {
    const dollop = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 10), creamMat);
    dollop.position.set(dx, 0.76, dz);
    g.add(dollop);
  });
  // てっぺんの栗 (ツヤを上げて、ハイライトを2つに)
  const chestnut = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 16), chestnutMat);
  chestnut.position.y = 1.24;
  g.add(chestnut);
  const chestnutHi = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  chestnutHi.position.set(-0.03, 1.29, 0.06);
  g.add(chestnutHi);
  const chestnutHi2 = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  chestnutHi2.position.set(0.035, 1.27, 0.055);
  g.add(chestnutHi2);

  // ハートの色 (髪留め・ドレス・リボンのハートで共通)
  const heartMat = new THREE.MeshStandardMaterial({ color: 0xff5c8a, flatShading: false, roughness: 0.4 });
  // クリームのおだんご (両サイドのツイン)
  [-0.40, 0.40].forEach(ex => {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 16), creamMat);
    bun.position.set(ex, 0.72, 0);
    bun.castShadow = true;
    g.add(bun);
    const miniBow = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.045, 0.03), blackMat);
    miniBow.position.set(ex, 0.86, 0.10);
    g.add(miniBow);
    // 2026/12/02 可愛く: おだんごのリボンに小さなピンクのハートを付ける。
    const bowHeartL = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), heartMat);
    bowHeartL.position.set(ex - 0.014, 0.868, 0.118);
    g.add(bowHeartL);
    const bowHeartR = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), heartMat);
    bowHeartR.position.set(ex + 0.014, 0.868, 0.118);
    g.add(bowHeartR);
    const bowHeartTip = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.035, 6), heartMat);
    bowHeartTip.position.set(ex, 0.852, 0.118);
    bowHeartTip.rotation.x = Math.PI;
    bowHeartTip.rotation.y = Math.PI / 4;
    g.add(bowHeartTip);
  });

  // ハートの髪留め (渦巻きの右前)
  [[0.20, 1.00], [0.28, 1.00]].forEach(([hx, hy]) => {
    const heartBall = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), heartMat);
    heartBall.position.set(hx, hy, 0.30);
    g.add(heartBall);
  });
  const heartTip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.08, 6), heartMat);
  heartTip.position.set(0.24, 0.94, 0.30);
  heartTip.rotation.x = Math.PI;
  heartTip.rotation.y = Math.PI / 4;
  g.add(heartTip);

  // 首元の黒リボン (桜餅のチェリーリボンの対抗馬)
  // 2026/12/02 可愛く: 結び目と羽を大きくして、下に垂れを2本足した。
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), blackMat);
  knot.position.set(0, 0.72, 0.36);
  g.add(knot);
  [-0.13, 0.13].forEach((ex, idx) => {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.10, 0.03), blackMat);
    wing.position.set(ex, 0.70, 0.36);
    wing.rotation.z = idx === 0 ? 0.5 : -0.5;
    g.add(wing);
  });
  [[-0.06, 0.35], [0.06, -0.35]].forEach(([tx, rz]) => {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.02), blackMat);
    tail.position.set(tx, 0.63, 0.37);
    tail.rotation.z = rz;
    g.add(tail);
  });
  const knotPink = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), pinkMat);
  knotPink.position.set(0, 0.72, 0.41);
  g.add(knotPink);

  // 顔: 大きなピンクの目 (敵のときも赤くしない) + 白いハイライト
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff5c8a }); // ピンクの目は変えない(2026/12/16委任判断でも対象外)
  eyeMat.userData = { preserveBossEyeColor: true };
  [-0.15, 0.15].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 12), eyeMat);
    eye.position.set(ex, 0.52, 0.38);
    g.add(eye);
    const hi = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    hi.position.set(ex - 0.02, 0.545, 0.435);
    g.add(hi);
  });
  // ほっぺ
  const blushMat = new THREE.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.85 });
  [-0.26, 0.26].forEach(ex => {
    const blush = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), blushMat);
    blush.scale.set(1, 0.7, 0.4);
    blush.position.set(ex, 0.42, 0.34);
    g.add(blush);
  });
  // すねた口 (への字)
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.02, 0.02), new THREE.MeshStandardMaterial({ color: 0x8a2a4a }));
  mouth.position.set(0, 0.40, 0.40);
  g.add(mouth);

  // 2026/12/02 高ポリ化: ドレスのピンクの真珠と後ろ頭の黒いリボン、
  // 反対側のハートの髪留め。ボスだけの細かい飾り。
  [-0.15, 0, 0.15].forEach(px => {
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), pinkMat);
    pearl.position.set(px, 0.18, 0.42);
    g.add(pearl);
  });
  // 2026/12/02 可愛く: 後ろ頭のリボンを結び目と羽のある形にした。
  const backKnot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), blackMat);
  backKnot.position.set(0, 0.88, -0.33);
  g.add(backKnot);
  [-0.08, 0.08].forEach((ex, idx) => {
    const backWing = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.07, 0.03), blackMat);
    backWing.position.set(ex, 0.88, -0.33);
    backWing.rotation.z = idx === 0 ? 0.4 : -0.4;
    g.add(backWing);
  });
  [[-0.20, 1.00], [-0.28, 1.00]].forEach(([hx, hy]) => {
    const heartBall = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), heartMat);
    heartBall.position.set(hx, hy, 0.30);
    g.add(heartBall);
  });
  // 2026/12/02 可愛く: 左のハートの髪留めにも先っぽを付けて、右と対称にした。
  const heartTipL = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.08, 6), heartMat);
  heartTipL.position.set(-0.24, 0.94, 0.30);
  heartTipL.rotation.x = Math.PI;
  heartTipL.rotation.y = Math.PI / 4;
  g.add(heartTipL);
  // 2026/12/02 可愛く: ドレスの前と後ろにハートの飾りを付けた。
  [[0.022, 0.285], [-0.022, 0.285]].forEach(([hx, hy]) => {
    const dressHeartBall = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), heartMat);
    dressHeartBall.position.set(hx, hy, 0.36);
    g.add(dressHeartBall);
  });
  const dressHeartTip = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.06, 6), heartMat);
  dressHeartTip.position.set(0, 0.245, 0.36);
  dressHeartTip.rotation.x = Math.PI;
  dressHeartTip.rotation.y = Math.PI / 4;
  g.add(dressHeartTip);
  [[0.022, 0.195], [-0.022, 0.195]].forEach(([hx, hy]) => {
    const dressHeartBackBall = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), heartMat);
    dressHeartBackBall.position.set(hx, hy, -0.40);
    g.add(dressHeartBackBall);
  });
  const dressHeartBackTip = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.06, 6), heartMat);
  dressHeartBackTip.position.set(0, 0.155, -0.40);
  dressHeartBackTip.rotation.x = Math.PI;
  dressHeartBackTip.rotation.y = Math.PI / 4;
  g.add(dressHeartBackTip);

  return g;
}

function buildDarkMontBlancEvolved(opts: { ally?: boolean } = {}) {
  const g = buildDarkMontBlanc(opts);
  addAuraRing(g, 0xff5c8a, 0.02, 1.0);
  // 進化のしるし: てっぺんの栗に小さなティアラの輪
  const tiara = new THREE.Mesh(
    new THREE.TorusGeometry(0.11, 0.025, 8, 24),
    new THREE.MeshStandardMaterial({ color: 0xff5c8a, metalness: 0.4, roughness: 0.35, flatShading: true })
  );
  tiara.position.set(0, 1.30, 0);
  tiara.rotation.x = 0.4;
  g.add(tiara);
  // 2026/12/02 可愛く: ティアラの輪に宝石を3つと、前の真ん中に小さなハートを付けた。
  const tiaraJewelMat = new THREE.MeshStandardMaterial({ color: 0xff8ab0, metalness: 0.3, roughness: 0.3, flatShading: false });
  [[0, 1.405, 0.045], [-0.09, 1.365, 0.025], [0.09, 1.365, 0.025]].forEach(([jx, jy, jz]) => {
    const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), tiaraJewelMat);
    jewel.position.set(jx, jy, jz);
    g.add(jewel);
  });
  const tiaraHeartMat = new THREE.MeshStandardMaterial({ color: 0xff5c8a, flatShading: false, roughness: 0.4 });
  [[-0.014, 1.362], [0.014, 1.362]].forEach(([hx, hy]) => {
    const tiaraHeartBall = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), tiaraHeartMat);
    tiaraHeartBall.position.set(hx, hy, 0.05);
    g.add(tiaraHeartBall);
  });
  const tiaraHeartTip = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.032, 6), tiaraHeartMat);
  tiaraHeartTip.position.set(0, 1.342, 0.05);
  tiaraHeartTip.rotation.x = Math.PI;
  tiaraHeartTip.rotation.y = Math.PI / 4;
  g.add(tiaraHeartTip);
  return g;
}
