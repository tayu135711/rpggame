/* =========================================================
   models-trainer.js — プレイヤー(主人公)モデル + NPC(村人/タケオ/桜餅/イカ商人/シャッフルさん)モデル
   2026/08/11: models.js(4499行)から分割
========================================================= */


/* ---------------------------------------------------------
   主人公のすがた (2026/12/05 追加、2026/12/06 作り直し)
   形態は4つまでを想定したレジストリ(HERO_FORMS)で管理する。
   ・2026/12/06 の作り直し: 当初は「型+色ちがい」だったが、ユーザーの意図は
     「型ではなく、そのキャラそのものになれる」ことだったため、モンスターの
     3形態は色ちがいを廃止し、選ぶとその種族本人の姿そのまま
     (モンスターとして登場するときと同一の色・素材・形)になる。
     色表は各種族の正規の見た目1色だけを持ち、sanitizeHeroFormColor が
     構造的にその1色へ寄せる (旧セーブの色指定は読み込みで無効化される)。
   ・保存値(TRAINER.form / formColor)は sanitizeHeroForm で必ず有効値に直す。
     未実装の形態が保存されていても、生成入口 buildHeroModel が人間に
     落とすため、セーブは壊れない(巻き戻し可能な設計)。
   ・解放は「元ネタの種族を仲間にしているか」を party/box から動的に判定する。
     解放フラグ自体は保存しないので、既に仲間にしている既存プレイヤーも
     導入した時点で自動的に解放済みになる。
--------------------------------------------------------- */
type HeroFormId = 'human' | 'slime' | 'golem' | 'ghost';

interface HeroFormDef {
  id: HeroFormId;
  /** 選択UIに出す名前。モンスター形態はキャラ名そのもの (例: 「いちごスライム」) */
  label: string;
  /** 実装済みか。false の形態は選択肢に出さず、生成も人間に落とす */
  implemented: boolean;
  /** 解放条件の元ネタ種族名(ENEMY_TYPES の name)。null は最初から解放 */
  unlockTypeName: string | null;
}

const HERO_FORMS: HeroFormDef[] = [
  { id: 'human', label: '主人公',       implemented: true,  unlockTypeName: null },
  { id: 'slime', label: 'いちごスライム', implemented: true,  unlockTypeName: 'いちごスライム' },
  { id: 'golem', label: '干し柿ゴーレム', implemented: true,  unlockTypeName: '干し柿ゴーレム' },
  { id: 'ghost', label: '大福おばけ',    implemented: true,  unlockTypeName: '大福おばけ' },
];

/**
 * いちごスライム本人の色 (buildStrawberrySlime と同一)。
 * 色ちがいは廃止したので表はこの1色だけ。formColor は常に 0 に寄る。
 */
const HERO_SLIME_COLORS: { name: string; body: number; cheek: number }[] = [
  { name: 'いちご',   body: 0xff3f5f, cheek: 0xffb0c0 },
];

/** 干し柿ゴーレム本人の色 (buildDriedPersimmonGolem と同一)。cheek は柿霜(白い粉)の色 */
const HERO_GOLEM_COLORS: { name: string; body: number; cheek: number }[] = [
  { name: 'かき',     body: 0xb5651d, cheek: 0xf0ead8 },
];

/** 大福おばけ本人の色 (buildDaifukuGhost と同一) */
const HERO_GHOST_COLORS: { name: string; body: number; cheek: number }[] = [
  { name: 'しろもち', body: 0xede0c8, cheek: 0xffb0c0 },
];

function heroFormDef(form: unknown): HeroFormDef {
  const id = sanitizeHeroForm(form);
  return HERO_FORMS.find(f => f.id === id) || HERO_FORMS[0]!;
}

/** 保存値・不正値を必ず有効な形態に直す(旧セーブ・壊れた値は人間型) */
function sanitizeHeroForm(v: unknown): HeroFormId {
  return (typeof v === 'string' && HERO_FORMS.some(f => f.id === v)) ? (v as HeroFormId) : 'human';
}

/** その形態の正規の色の表(モンスター形態は本人の1色だけ。人間はスライムの表を返すが使われない) */
function heroFormColors(form: unknown): { name: string; body: number; cheek: number }[] {
  const id = sanitizeHeroForm(form);
  if (id === 'ghost') return HERO_GHOST_COLORS;
  if (id === 'golem') return HERO_GOLEM_COLORS;
  return HERO_SLIME_COLORS;
}

/**
 * 体の色の保存値を、その形態の色数の範囲内の整数に直す。
 * モンスター形態の色表は1色だけなので、どんな値が保存されていても
 * 本人の色(0)に寄る = 色ちがいの旧セーブも安全に本人の姿へ戻る。
 */
function sanitizeHeroFormColor(v: unknown, form?: unknown): number {
  const colors = heroFormColors(form);
  const n = (typeof v === 'number' && Number.isFinite(v)) ? Math.floor(v) : 0;
  return Math.max(0, Math.min(colors.length - 1, n));
}

/** 指定した種族(進化形を含む)を、パーティかボックスに仲間として持っているか */
function partyHasTypeName(typeName: string): boolean {
  if (typeof window === 'undefined') return false;
  const names = new Set<string>([typeName]);
  const types = (window as any).ENEMY_TYPES;
  if (Array.isArray(types)) {
    types.forEach((t: any) => { if (t && t.name === typeName && t.evolvedName) names.add(t.evolvedName); });
  }
  const lists: any[] = [];
  if (Array.isArray((window as any).party)) lists.push((window as any).party);
  if (Array.isArray((window as any).box)) lists.push((window as any).box);
  return lists.some(list => Array.isArray(list) && list.some((f: any) => {
    if (!f) return false;
    const n = (f.typeRef && f.typeRef.name) || f.typeName || '';
    return names.has(n);
  }));
}

/** その形態が解放済みか(元ネタの種族を仲間にしているか) */
function isHeroFormUnlocked(form: unknown): boolean {
  const def = heroFormDef(form);
  if (!def.unlockTypeName) return true;
  return partyHasTypeName(def.unlockTypeName);
}

/**
 * 形態の解放に気づいたら、1回だけトーストで知らせる(記録は storyFlags)。
 * 仲間が増えた直後(flushPendingRecruits)と、島メニューを開いたときに呼ばれる。
 */
function checkHeroFormUnlocks(): void {
  if (typeof window === 'undefined') return;
  const flags = (window as any).storyFlags;
  if (!flags || typeof flags !== 'object') return;
  HERO_FORMS.forEach(def => {
    if (!def.implemented || !def.unlockTypeName) return;
    const flagKey = 'seenHeroFormUnlock_' + def.id;
    if (flags[flagKey]) return;
    if (!isHeroFormUnlocked(def.id)) return;
    flags[flagKey] = true;
    if (typeof (window as any).showToast === 'function') {
      setTimeout(() => (window as any).showToast(`✨ ${def.label} が解放された！ 島メニューの「みため」から変えられるよ`), 700);
    }
    if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
  });
}

/**
 * 装備画面の「みため」欄に出す、形態ごとの見た目の説明。
 * 人間型は従来の getBlockyEquipLookLabel(服・足の絵の名前)に委譲する。
 * 2026/12/16 ユーザー決定: 装備の見た目反映は人間型の主人公だけになったため、
 * 他の姿では全部位「見た目はそのまま（こうかは ちゃんと つくよ）」と明記する
 * (黙って反映しないと「バグで装備が見えない」と思われてしまうため)。
 */
function getHeroFormEquipLookLabel(part: string, rarity: number, fighter: any): string {
  if (fighter && fighter.isTrainer) {
    const form = sanitizeHeroForm(fighter.form);
    if (form !== 'human') return '見た目は そのまま（こうかは ちゃんと つくよ）';
  }
  if (typeof window !== 'undefined' && typeof (window as any).getBlockyEquipLookLabel === 'function') {
    return (window as any).getBlockyEquipLookLabel(part, rarity) || '';
  }
  return '';
}

/** スライム型の釣り竿の持ち位置(体の右横) */
const SLIME_HERO_ROD_POS = { x: 0.52, y: 0.42, z: 0.3 };

/** ゴーレム型の釣り竿の持ち位置(右の岩の拳のあたり) */
const GOLEM_HERO_ROD_POS = { x: 0.6, y: 0.58, z: 0.28 };

/** おばけ型の釣り竿の持ち位置(右の小さな腕のあたり。浮遊ぶん少し高め) */
const GHOST_HERO_ROD_POS = { x: 0.55, y: 0.52, z: 0.3 };

/**
 * いちごスライム本人の姿の主人公モデル (2026/12/05 追加、2026/12/06 作り直し)
 * いちごスライム(buildStrawberrySlime)の造形言語(球体ボディ+つや+種つぶ+
 * ヘタ+目・口・ほっぺ)を主人公用に転用したもの。色は本人の色に固定で、
 * 色ちがいは無い(2026/12/06 の作り直し)。手足なし。
 * 部品契約: head/headGroup は体全体を包むグループ(食事・首かしげ等の演出互換)、
 * 目は暗色の球ペア(共通基盤のまばたき・表情が自動で付く条件)、
 * equipTintMaterials に体をタグ付けし、服の装備は体の色・つやの変化で表す。
 */
function buildSlimeHeroModel(opts?: { colorIndex?: number }): any {
  const colorIndex = sanitizeHeroFormColor(opts?.colorIndex, 'slime');
  const colorDef = HERO_SLIME_COLORS[colorIndex]!;
  const g = new THREE.Group();

  // 足元ソフトシャドウ (buildTrainerModel と同じ作法)
  const shadowMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 20),
    new THREE.MeshBasicMaterial({ color: 0x1a1520, transparent: true, opacity: 0.22, depthWrite: false })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.015, 0.02);
  g.add(shadowMesh);
  // 体と顔をまとめるグループ (歩行の上下動はこのグループごと動かす)
  const bodyGroup = new THREE.Group();
  g.add(bodyGroup);

  // 体 (ぷにっとした球体)
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorDef.body, flatShading: false, roughness: 0.38, metalness: 0.02 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.62, 24, 18), bodyMat);
  body.scale.set(1, 0.85, 1);
  body.position.y = 0.56;
  body.castShadow = true;
  bodyGroup.add(body);

  // つや
  const shine = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 })
  );
  shine.position.set(-0.24, 0.8, 0.44);
  bodyGroup.add(shine);

  // 種つぶ (主人公は再生成のたびに見た目が変わらないよう、固定の並びにする)
  const seedMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8 });
  const seedSpots: [number, number][] = [
    [0.4, 0.5], [1.5, 0.35], [2.6, 0.55], [3.7, 0.3], [4.8, 0.5], [5.9, 0.4],
    [0.9, 0.95], [2.1, 0.9], [3.3, 1.0], [4.4, 0.85], [5.5, 1.05], [1.8, 1.25],
  ];
  seedSpots.forEach(([theta, phi]) => {
    const seed = new THREE.Mesh(new THREE.SphereGeometry(0.03, 5, 5), seedMat);
    seed.position.set(
      Math.sin(phi) * Math.cos(theta) * 0.615,
      0.56 + Math.cos(phi) * 0.52,
      Math.sin(phi) * Math.sin(theta) * 0.615
    );
    (seed as any).userData.isFoodHeroAccessory = true; // 帽子のアンカー算出(頭頂)から除外する
    bodyGroup.add(seed);
  });

  // ヘタ (葉っぱ5枚+茎)。帽子のアンカー算出からは除外し、帽子は体のてっぺんに乗せる
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x4a9c4a, flatShading: false, roughness: 0.6 });
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.24, 4), leafMat);
    leaf.position.set(Math.cos(angle) * 0.14, 1.1, Math.sin(angle) * 0.14);
    leaf.rotation.x = 0.5 * Math.cos(angle + Math.PI / 2);
    leaf.rotation.z = 0.5 * Math.sin(angle + Math.PI / 2);
    leaf.castShadow = true;
    (leaf as any).userData.isFoodHeroAccessory = true;
    bodyGroup.add(leaf);
  }
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.12, 6), leafMat);
  stem.position.y = 1.14;
  (stem as any).userData.isFoodHeroAccessory = true;
  bodyGroup.add(stem);

  // 目 (暗色の球ペア: 共通基盤がまばたき・表情の対象として自動検出する)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  [-0.2, 0.2].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 10), eyeMat);
    eye.position.set(ex, 0.62, 0.55);
    bodyGroup.add(eye);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 6), hlMat);
    hl.position.set(ex + 0.02, 0.65, 0.6);
    bodyGroup.add(hl);
  });

  // 口
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.05, 0.013, 6, 10, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x9c1a30 })
  );
  mouth.position.set(0, 0.47, 0.61);
  mouth.rotation.x = Math.PI;
  bodyGroup.add(mouth);

  // ほっぺ
  const blush = new THREE.MeshBasicMaterial({ color: colorDef.cheek, transparent: true, opacity: 0.55 });
  [-0.37, 0.37].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.075, 12), blush);
    cheek.position.set(ex, 0.52, 0.49);
    cheek.rotation.y = ex < 0 ? -0.65 : 0.65;
    bodyGroup.add(cheek);
  });

  // 部品契約 (呼び出し側はこの userData で分岐・ガードしている)
  g.userData.head = body;
  g.userData.headGroup = bodyGroup;
  g.userData.heroForm = 'slime';
  g.userData.heroFormColorIndex = colorIndex;
  g.userData.slimeBody = body;
  g.userData.slimeBodyGroup = bodyGroup;
  g.userData.shadow = shadowMesh;
  g.userData.walkPhase = 0;
  g.userData.equipScarfFrac = 0.6; // マフラーは出さないが、将来用に首相当の高さを申告しておく
  g.userData.equipTintMaterials = { main: bodyMat }; // 服の装備レベルで体の色が変わる(装備ポリシーの代替表現)
  return g;
}

/**
 * 干し柿ゴーレム本人の姿の主人公モデル (2026/12/06 追加: Phase 2、同日作り直し)
 * 干し柿ゴーレム(buildDriedPersimmonGolem)の造形(低ポリ岩ボディ+柿霜+へた+
 * 吊るし紐)を主人公用に転用し、太い岩の腕2本(armL/armR)を持たせた。
 * 腕があるので、宝箱開け・釣り竿・戦闘の腕モーションなど armR/armL 前提の
 * 既存演出がそのまま生きる。脚はなし(歩行は専用の重い上下動で表す)。
 * 色は本人の色に固定で、色ちがいは無い。柿霜の粒は固定配置。
 * 部品契約: head/headGroup は体と顔をまとめるグループ、目は暗色の球ペア、
 * equipTintMaterials に体(main)と腕(alt)をタグ付けする。
 */
function buildGolemHeroModel(opts?: { colorIndex?: number }): any {
  const colorIndex = sanitizeHeroFormColor(opts?.colorIndex, 'golem');
  const colorDef = HERO_GOLEM_COLORS[colorIndex]!;
  const g = new THREE.Group();

  // 足元ソフトシャドウ (buildSlimeHeroModel と同じ作法)
  const shadowMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.52, 20),
    new THREE.MeshBasicMaterial({ color: 0x1a1520, transparent: true, opacity: 0.22, depthWrite: false })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.015, 0.02);
  g.add(shadowMesh);

  // 体・顔・腕をまとめるグループ (歩行の上下動はこのグループごと動かす)
  const bodyGroup = new THREE.Group();
  g.add(bodyGroup);

  // 体 (ゴツゴツした低ポリの岩。干し柿ゴーレムの二十面体を主人公サイズに)
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorDef.body, flatShading: true, roughness: 0.95, metalness: 0.02 });
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), bodyMat);
  body.scale.set(1, 1.35, 1);
  body.position.y = 0.72;
  body.rotation.y = 0.4;
  body.castShadow = true;
  bodyGroup.add(body);

  // 柿霜 (白い粉の結晶)。主人公は再生成のたびに見た目が変わらないよう固定の並びにする
  const frostMat = new THREE.MeshStandardMaterial({ color: colorDef.cheek, flatShading: true, roughness: 0.9 });
  const frostSpots: [number, number][] = [
    [0.3, 0.55], [1.2, 0.8], [2.2, 0.5], [3.1, 0.9], [4.0, 0.6], [5.1, 0.85], [5.9, 0.45],
    [0.8, 1.15], [1.9, 1.25], [2.8, 1.1], [3.9, 1.2], [4.7, 1.05], [5.6, 1.3], [0.1, 1.35],
  ];
  frostSpots.forEach(([theta, phi]) => {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.032, 5, 5), frostMat);
    dot.position.set(
      Math.sin(phi) * Math.cos(theta) * 0.5 * 1.03,
      0.72 + Math.cos(phi) * 0.675 * 1.03,
      Math.sin(phi) * Math.sin(theta) * 0.5 * 1.03
    );
    (dot as any).userData.isFoodHeroAccessory = true; // 帽子のアンカー算出(頭頂)から除外する
    bodyGroup.add(dot);
  });

  // へたの茎・4枚葉・吊るし紐 (干し柿のしるし)。帽子のアンカー算出からは除外し、
  // 帽子は岩のてっぺんに乗せる
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x5a3a20, flatShading: true, roughness: 0.9 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.24, 6), stemMat);
  stem.position.y = 1.47;
  stem.castShadow = true;
  (stem as any).userData.isFoodHeroAccessory = true;
  bodyGroup.add(stem);
  const calyxMat = new THREE.MeshStandardMaterial({ color: 0x6a4a28, flatShading: true, roughness: 0.9 });
  for (let i = 0; i < 4; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.05, 4), calyxMat);
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    leaf.position.set(Math.cos(angle) * 0.16, 1.38, Math.sin(angle) * 0.16);
    leaf.rotation.x = Math.PI / 2;
    leaf.rotation.z = angle;
    (leaf as any).userData.isFoodHeroAccessory = true;
    bodyGroup.add(leaf);
  }
  const stringMat = new THREE.MeshStandardMaterial({ color: 0xe8d8b0, roughness: 0.9 });
  const stringLoop = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.015, 6, 10), stringMat);
  stringLoop.position.y = 1.64;
  stringLoop.rotation.x = Math.PI / 2;
  (stringLoop as any).userData.isFoodHeroAccessory = true;
  bodyGroup.add(stringLoop);

  // 目 (暗色の球ペア: 共通基盤がまばたき・表情の対象として自動検出する)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a1a10 });
  [-0.16, 0.16].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), eyeMat);
    eye.position.set(ex, 0.9, 0.44);
    bodyGroup.add(eye);
  });

  // 口 (素朴な小さな笑口)
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.05, 0.013, 6, 10, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x4a2a12 })
  );
  mouth.position.set(0, 0.74, 0.45);
  mouth.rotation.x = Math.PI;
  bodyGroup.add(mouth);

  // 太い岩の腕 (肩を支点にするグループ。戦闘・宝箱などの手続きモーションが回す)
  const armMat = new THREE.MeshStandardMaterial({ color: colorDef.body, flatShading: true, roughness: 1, metalness: 0.02 });
  const makeArm = (side: number) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.5, 1.05, 0);
    const upper = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 0), armMat);
    upper.scale.set(1, 1.35, 1);
    upper.position.set(side * 0.05, -0.2, 0);
    upper.castShadow = true;
    arm.add(upper);
    const fist = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), armMat);
    fist.position.set(side * 0.07, -0.52, 0.02);
    fist.castShadow = true;
    arm.add(fist);
    arm.rotation.z = side * 0.1;
    bodyGroup.add(arm);
    return arm;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // 部品契約 (呼び出し側はこの userData で分岐・ガードしている)
  g.userData.head = body;
  g.userData.headGroup = bodyGroup;
  g.userData.armL = armL;
  g.userData.armR = armR;
  g.userData.heroForm = 'golem';
  g.userData.heroFormColorIndex = colorIndex;
  g.userData.golemBody = body;
  g.userData.golemBodyGroup = bodyGroup;
  g.userData.shadow = shadowMesh;
  g.userData.walkPhase = 0;
  g.userData.equipScarfFrac = 0.74; // マフラー(服メッシュ)の高さ: 肩のあたり
  g.userData.equipTintMaterials = { main: bodyMat, alt: armMat }; // 装備ティアで岩の色が変わる
  return g;
}

/** おばけ型の浮遊の高さ(足元の基準)。歩行分岐はこの高さを中心にふわりと上下する */
const GHOST_HERO_FLOAT_BASE = 0.14;

/**
 * 大福おばけ本人の姿の主人公モデル (2026/12/06 追加: Phase 3、同日作り直し)
 * 大福おばけ(buildDaifukuGhost)の造形(もち球体+つまみ+桜の葉+きなこ粉+
 * ほっぺ+内蔵の腕)を主人公用に転用したもの。色は本人の色に固定で、
 * 色ちがいは無い。
 * 脚なし・浮遊系。腕は元モデルと同じく userData.armL/armR に登録する
 * (ensureModelArmNodes が重ねて付けないための決まり)。
 * きなこ粉は再生成で見た目が変わらないよう固定配置にする。
 * 部品契約: head/headGroup は体を包むグループ、目は暗色の球ペア、
 * equipTintMaterials に体をタグ付けし、服の装備は体の色・つやの変化で表す。
 */
function buildGhostHeroModel(opts?: { colorIndex?: number }): any {
  const colorIndex = sanitizeHeroFormColor(opts?.colorIndex, 'ghost');
  const colorDef = HERO_GHOST_COLORS[colorIndex]!;
  const g = new THREE.Group();

  // 足元ソフトシャドウ (浮いていても影は地面に残す)
  const shadowMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.44, 20),
    new THREE.MeshBasicMaterial({ color: 0x1a1520, transparent: true, opacity: 0.2, depthWrite: false })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.015, 0.02);
  g.add(shadowMesh);

  // 体と顔をまとめるグループ (浮遊の上下動はこのグループごと動かす)
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = GHOST_HERO_FLOAT_BASE;
  g.add(bodyGroup);

  // 体 (もちの球体。大福おばけと同じく視認性のための縁取りつき)
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorDef.body, flatShading: true, roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.58, 14, 10), bodyMat);
  body.scale.set(1.05, 0.95, 1.05);
  body.position.y = 0.55;
  body.castShadow = true;
  bodyGroup.add(body);
  if (typeof addOutline === 'function') bodyGroup.add(addOutline(body));

  // てっぺんのつまみ (大福らしいひねり)。帽子のアンカー算出からは除外する
  const knot = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.16, 6), bodyMat);
  knot.position.set(0, 1.05, 0);
  (knot as any).userData.isFoodHeroAccessory = true;
  bodyGroup.add(knot);

  // きなこ粉 (固定の並びにする)
  const kinakoMat = new THREE.MeshStandardMaterial({ color: 0xe0c078, flatShading: true });
  const kinakoSpots: [number, number][] = [
    [-0.5, 0.5], [0.4, 0.7], [-0.2, 0.95], [0.7, 0.45], [-0.8, 0.8],
    [0.1, 0.6], [0.9, 1.0], [-0.6, 1.1], [0.3, 1.15], [-0.1, 0.4],
  ];
  kinakoSpots.forEach(([theta, phi]) => {
    const sx = Math.sin(phi) * Math.sin(theta);
    const sy = Math.cos(phi);
    const sz = Math.sin(phi) * Math.cos(theta);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.028, 5, 5), kinakoMat);
    dot.position.set(sx * 0.609, 0.55 + sy * 0.551, sz * 0.609);
    (dot as any).userData.isFoodHeroAccessory = true;
    bodyGroup.add(dot);
  });

  // 目 (暗色の球ペア: 共通基盤がまばたき・表情の対象として自動検出する)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a2a2a });
  [-0.15, 0.15].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eye.position.set(ex, 0.58, 0.6);
    bodyGroup.add(eye);
  });

  // 口
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.06, 0.016, 6, 10, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0xc8a878 })
  );
  mouth.position.set(0, 0.44, 0.6);
  mouth.rotation.z = Math.PI;
  bodyGroup.add(mouth);

  // 桜の葉 (大福のしるし)。帽子のアンカー算出からは除外する
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x4a8a3a, flatShading: true, roughness: 0.7 });
  const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.3, 4), leafMat);
  leaf.scale.set(1, 1, 0.35);
  leaf.position.set(0.17, 1.08, 0.03);
  leaf.rotation.z = -0.55;
  leaf.rotation.x = 0.15;
  leaf.castShadow = true;
  (leaf as any).userData.isFoodHeroAccessory = true;
  bodyGroup.add(leaf);

  // ほっぺ (色表の cheek を使う)
  const cheekMat = new THREE.MeshBasicMaterial({ color: colorDef.cheek, transparent: true, opacity: 0.6 });
  [-0.3, 0.3].forEach((cx, idx) => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.055, 10), cheekMat);
    cheek.position.set(cx, 0.5, 0.54);
    cheek.rotation.y = idx === 0 ? -0.55 : 0.55;
    bodyGroup.add(cheek);
  });

  // もちのしわ (下の方に1本)
  const fold = new THREE.Mesh(
    new THREE.TorusGeometry(0.56, 0.018, 6, 20),
    new THREE.MeshStandardMaterial({ color: 0xd8c8a8, flatShading: true, transparent: true, opacity: 0.55 })
  );
  fold.rotation.x = Math.PI / 2;
  fold.position.y = 0.32;
  bodyGroup.add(fold);

  // ゆらゆら揺れる小さな腕 (元モデルと同じ形。userData に登録する)
  const builtInArms: any[] = [];
  [-1, 1].forEach(side => {
    const arm = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), bodyMat);
    arm.scale.set(1, 1.2, 0.75);
    arm.position.set(side * 0.55, 0.42, 0.05);
    arm.rotation.z = side * -0.5;
    arm.castShadow = true;
    bodyGroup.add(arm);
    builtInArms.push(arm);
  });

  // 部品契約 (呼び出し側はこの userData で分岐・ガードしている)
  g.userData.head = body;
  g.userData.headGroup = bodyGroup;
  g.userData.armL = builtInArms[0];
  g.userData.armR = builtInArms[1];
  g.userData.heroForm = 'ghost';
  g.userData.heroFormColorIndex = colorIndex;
  g.userData.ghostBody = body;
  g.userData.ghostBodyGroup = bodyGroup;
  g.userData.ghostFloatBase = GHOST_HERO_FLOAT_BASE;
  g.userData.shadow = shadowMesh;
  g.userData.walkPhase = 0;
  g.userData.equipScarfFrac = 0.6; // マフラーは出さないが、スライム型と同様に申告しておく
  g.userData.equipTintMaterials = { main: bodyMat }; // 服の装備レベルで体の色が変わる(装備ポリシーの代替表現)
  return g;
}

/**
 * 主人公モデルの生成入口 (2026/12/05 追加: 形態分岐をここ1本に集約する)
 * 人間型と未実装の形態は、従来どおり「3Dモデル(Blocky) → 手続き人間」の順。
 * 既存の人間型の見た目は従来と完全に同じ引数で生成する。
 */
function buildHeroModel(fighter: any): any {
  const form = sanitizeHeroForm(fighter && fighter.form);
  if (heroFormDef(form).implemented) {
    const colorIndex = sanitizeHeroFormColor(fighter && fighter.formColor, form);
    if (form === 'slime') {
      const slime = buildSlimeHeroModel({ colorIndex });
      if (slime) return slime;
    } else if (form === 'golem') {
      const golem = buildGolemHeroModel({ colorIndex });
      if (golem) return golem;
    } else if (form === 'ghost') {
      const ghost = buildGhostHeroModel({ colorIndex });
      if (ghost) return ghost;
    }
  }
  const blocky = (typeof window !== 'undefined' && typeof (window as any).buildBlockyHeroModel === 'function')
    ? (window as any).buildBlockyHeroModel({ fighter }) : null;
  return blocky ?? buildTrainerModel({
    clothed: !!(fighter && fighter.equips && fighter.equips['服']),
    hatless: !!(fighter && fighter.equips && fighter.equips['頭']),
    bootless: !!(fighter && fighter.equips && fighter.equips['足']),
    appearance: fighter?.appearance,
    gender: fighter?.gender,
  });
}

if (typeof window !== 'undefined') {
  (window as any).buildHeroModel = buildHeroModel;
  (window as any).buildSlimeHeroModel = buildSlimeHeroModel;
  (window as any).buildGolemHeroModel = buildGolemHeroModel;
  (window as any).buildGhostHeroModel = buildGhostHeroModel;
  (window as any).sanitizeHeroForm = sanitizeHeroForm;
  (window as any).sanitizeHeroFormColor = sanitizeHeroFormColor;
  (window as any).heroFormDef = heroFormDef;
  (window as any).heroFormColors = heroFormColors;
  (window as any).HERO_FORMS = HERO_FORMS;
  (window as any).HERO_SLIME_COLORS = HERO_SLIME_COLORS;
  (window as any).HERO_GOLEM_COLORS = HERO_GOLEM_COLORS;
  (window as any).HERO_GHOST_COLORS = HERO_GHOST_COLORS;
  (window as any).isHeroFormUnlocked = isHeroFormUnlocked;
  (window as any).checkHeroFormUnlocks = checkHeroFormUnlocks;
  (window as any).getHeroFormEquipLookLabel = getHeroFormEquipLookLabel;
  (window as any).SLIME_HERO_ROD_POS = SLIME_HERO_ROD_POS;
  (window as any).GOLEM_HERO_ROD_POS = GOLEM_HERO_ROD_POS;
  (window as any).GHOST_HERO_ROD_POS = GHOST_HERO_ROD_POS;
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
function rebuildTrainerVisual(targetGroup: any, fighter: any) {
  // 2026/10/08 修正: 作り直す前に、元のモデルに適用されていた仕上げ(輪郭・アクセント光)の設定を控えておく。
  // 以前は作り直しで enhanceCharacterModel を呼んでいなかったため、服を着替えるたびに
  // 主人公だけ輪郭が消えて平らな見た目になっていた(最初の組み立ては「仕上げ → 装備」の順)。
  const polishOptions = targetGroup.userData && targetGroup.userData.polishOptions;

  // 2026/10/30 修正(本命の修正): モデル再構築で大きさが1倍に戻ってしまわないよう、基準の大きさと演出状態を引き継ぐ
  let savedBaseScale = targetGroup.userData?.baseScale
    ?? targetGroup.userData?.characterPresentation?.baseScale?.x
    ?? targetGroup.scale.x;
  // 基準スケールが未設定または1倍の場合は、シーンごとの定数から特定を試みる
  if ((!savedBaseScale || savedBaseScale === 1) && typeof window !== 'undefined') {
    if (typeof window.player !== 'undefined' && targetGroup === window.player) {
      savedBaseScale = window.PLAYER_FIELD_SCALE ?? 0.55;
    } else if (typeof window.islandPlayer !== 'undefined' && targetGroup === window.islandPlayer) {
      savedBaseScale = window.PLAYER_ISLAND_SCALE ?? 0.62;
    }
  }
  const prevPresentation = targetGroup.userData && targetGroup.userData.characterPresentation;

  // 釣り竿は主人公グループの外部機能が参照する専用子オブジェクトなので、
  // 主人公モデルの再構築(装備変更・ロード時など)でも親子関係とマテリアルを維持する。
  const preservedChildren = targetGroup.children.filter((child: any) =>
    child.userData && child.userData.isFishingRod === true
  );
  [...targetGroup.children].forEach((child: any) => {
    if (preservedChildren.includes(child)) return;
    targetGroup.remove(child);
    child.traverse((o: any) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: any) => m.dispose());
    });
  });
  // 2026/11/12 追加: 3Dモデル(models-blocky-hero.ts)が使えるときは、主人公をそれで作り直す。無ければ従来のモデル
  // 2026/12/05 変更: 生成は buildHeroModel(形態の生成入口)に一本化した。
  // スライム型などの新形態もここを通る。人間型の生成結果は従来と変わらない。
  const fresh = buildHeroModel(fighter);
  const blockyFresh = (fresh && fresh.userData && fresh.userData.isBlockyHero) ? fresh : null;

  // 2026/11/18 修正: fresh は等倍(1.0)の状態で enhance と attachEquipmentVisuals を行う。
  // ここで fresh.scale を savedBaseScale に変えてしまうと、attachEquipmentVisuals 内部で頭の位置(findEquipHeadAnchor)や
  // 帽子の大きさが二重に縮小され、targetGroup(既に savedBaseScale)に移された時に体内に埋もれてしまうバグを防止。
  if (polishOptions && typeof enhanceCharacterModel === 'function') enhanceCharacterModel(fresh, polishOptions);
  if (typeof attachEquipmentVisuals === 'function' && fighter) attachEquipmentVisuals(fresh, fighter);
  while (fresh.children.length) {
    targetGroup.add(fresh.children[0]);
  }
  const mergedUserData = Object.assign({}, targetGroup.userData, fresh.userData);
  // 作り直す前の種類のモデルにしか無い項目(消えた部品を指したままになる)を落とす。
  // 2026/12/05 変更: 形態が増えたため、落とす候補は全形態のキーの和集合にした
  // (fresh 側に在るキーは残るので、人間型同士の作り直しでは従来と同じ結果になる)。
  // 部品キー(head/arm/leg)も、スライム型のように部品が無い形態へ切り替えたときに
  // 古い参照が残らないよう候補に含める。
  const staleKeys = [
    'blinkEyes', 'openEyes', 'headGroup', 'head', 'armL', 'armR', 'legL', 'legR', 'mouth', 'setBlink', 'shadow', 'walkPhase',
    'blockyMixer', 'blockyActions', 'blockyCurrent', 'blockyLastMs', 'isBlockyHero', 'cineUseHeadNode', 'equipScarfFrac', 'torso', 'blockyParts', 'blockySkin',
    'heroForm', 'heroFormColorIndex', 'slimeBody', 'slimeBodyGroup', 'foodPoisonSufferUntil',
    'golemBody', 'golemBodyGroup', 'ghostBody', 'ghostBodyGroup', 'ghostFloatBase', 'blockyMixerPaused', 'fieldHealMotionUntil', 'fieldHealMotionToken', 'chestOpenAnim', 'dashExhaustionUntil',
  ];
  staleKeys.forEach((k) => { if (!(k in fresh.userData)) delete mergedUserData[k]; });
  targetGroup.userData = mergedUserData;
  // 釣り竿(外部機能が参照する専用の子)は、モデルごとに右手の位置が違うので、つなぎ直す
  const rodChild = targetGroup.children.find((c: any) => c.userData && c.userData.isFishingRod);
  if (rodChild) {
    if (!rodChild.userData.defaultRodPos) rodChild.userData.defaultRodPos = rodChild.position.clone();
    if (blockyFresh && window.BLOCKY_HERO_ROD_POS) rodChild.position.set(window.BLOCKY_HERO_ROD_POS.x, window.BLOCKY_HERO_ROD_POS.y, window.BLOCKY_HERO_ROD_POS.z);
    else if (fresh && fresh.userData && fresh.userData.heroForm === 'slime') rodChild.position.set(SLIME_HERO_ROD_POS.x, SLIME_HERO_ROD_POS.y, SLIME_HERO_ROD_POS.z);
    else if (fresh && fresh.userData && fresh.userData.heroForm === 'golem') rodChild.position.set(GOLEM_HERO_ROD_POS.x, GOLEM_HERO_ROD_POS.y, GOLEM_HERO_ROD_POS.z);
    else if (fresh && fresh.userData && fresh.userData.heroForm === 'ghost') rodChild.position.set(GHOST_HERO_ROD_POS.x, GHOST_HERO_ROD_POS.y, GHOST_HERO_ROD_POS.z);
    else rodChild.position.copy(rodChild.userData.defaultRodPos);
  }
  // 見た目(絵)の差し替えは、部品を移す前の fresh に対して始まっているため、部品を受け取った targetGroup にもう一度かける
  if (blockyFresh && typeof window.applyBlockyParts === 'function') window.applyBlockyParts(targetGroup, fresh.userData.blockyParts || {});

  if (savedBaseScale && Number.isFinite(savedBaseScale) && savedBaseScale > 0) {
    targetGroup.userData.baseScale = savedBaseScale;
    if (targetGroup.userData.characterPresentation) {
      if (!targetGroup.userData.characterPresentation.baseScale) {
        targetGroup.userData.characterPresentation.baseScale = new THREE.Vector3();
      }
      targetGroup.userData.characterPresentation.baseScale.set(savedBaseScale, savedBaseScale, savedBaseScale);
      if (prevPresentation && typeof prevPresentation.phase === 'number') {
        targetGroup.userData.characterPresentation.phase = prevPresentation.phase;
      }
    }
    targetGroup.scale.set(savedBaseScale, savedBaseScale, savedBaseScale);
  }
  if (polishOptions) {
    targetGroup.userData.polishOptions = polishOptions;
  }
}

/* ---------------------------------------------------------
   トレーナーNPCの服・帽子の色バリエーション (2026/12/03 追加 df: 迷宮のトレーナー)
   blue が従来の主人公の見た目(青ジャケット＋赤キャップ)。指定なしなら従来通り。
--------------------------------------------------------- */
const TRAINER_PALETTES: Record<string, { jacket: number; jacketAlt: number; cap: number; capBrim: number }> = {
  blue:   { jacket: 0x2f6fd0, jacketAlt: 0x1e4f9c, cap: 0xd03030, capBrim: 0x9c1f1f },
  red:    { jacket: 0xd03030, jacketAlt: 0x9c1f1f, cap: 0x2f6fd0, capBrim: 0x1e4f9c },
  green:  { jacket: 0x2e8b57, jacketAlt: 0x1e6b41, cap: 0xffcd3c, capBrim: 0xe0a83a },
  purple: { jacket: 0x7c4fae, jacketAlt: 0x5a3585, cap: 0xffcd3c, capBrim: 0xe0a83a },
};
// ブラウザ以外(window が無い環境)から読み込んでも落ちないようガードする。
// このファイルは test_appearance_chooser.js が vm で直接評価する。
if (typeof window !== 'undefined') (window as any).TRAINER_PALETTES = TRAINER_PALETTES;

/**
 * @param {{ clothed?: boolean, hatless?: boolean, bootless?: boolean, appearance?: 'short'|'cap'|'ribbon', gender?: 'boy'|'girl', palette?: { jacket: number, jacketAlt: number, cap: number, capBrim: number } }} [opts] 主人公の初期外見
 *        gender='girl' で、ボブヘア・長めのもみあげ・スカート・まつげ強めの女の子の見た目になる
 *        (2026/10/19 追加。省略時は従来どおりの男の子=NPCなどの呼び出し元の見た目は変わらない)
 *        (2026/08/06 追加: プレイヤーは服スロットが空のときは裸で表示する)
 *        hatless=true で、本体標準の帽子を省略する(2026/09/03 追加: 頭スロットに
 *        装備品がある場合、attachEquipmentVisualsが被せる帽子と二重に見えるバグの対策)
 *        bootless=true で、本体標準の靴を省略する(2026/09/03 追加: 足スロットの
 *        装備品と同様に二重表示になるバグの対策)
 *        palette で服・帽子の色を変える(2026/12/03 追加 df: 迷宮のトレーナーの見分け用。省略時は従来の青＋赤)
 */
function buildTrainerModel(opts?: { clothed?: boolean; hatless?: boolean; bootless?: boolean; appearance?: 'short' | 'cap' | 'ribbon'; gender?: 'boy' | 'girl'; palette?: { jacket: number; jacketAlt: number; cap: number; capBrim: number } }) {
  const clothed   = !opts || opts.clothed !== false;
  // Keep the historic cap look for generic/NPC callers. The protagonist
  // explicitly passes TRAINER.appearance, so only the protagonist's new-game
  // choice changes the default visual.
  const appearance = opts?.appearance || 'cap';
  const girl = opts?.gender === 'girl';
  const pal = opts?.palette || null;
  const g         = new THREE.Group();

  // 主人公専用のプレミアム・マテリアル (滑らかシェーディング + 上品な質感)
  const skin      = new THREE.MeshStandardMaterial({ color: 0xffd9b0, flatShading: false, roughness: 0.65, metalness: 0.02 });
  const jacket    = clothed ? new THREE.MeshStandardMaterial({ color: pal ? pal.jacket : 0x2f6fd0, flatShading: false, roughness: 0.6,  metalness: 0.02 }) : skin;
  const jacketAlt = clothed ? new THREE.MeshStandardMaterial({ color: pal ? pal.jacketAlt : 0x1e4f9c, flatShading: false, roughness: 0.65 }) : skin; // 濃色の切り替え(ヨーク・裾)
  const cuffMat   = clothed ? new THREE.MeshStandardMaterial({ color: 0xfff6e0, flatShading: false, roughness: 0.6 }) : skin;  // 袖口・襟の差し色
  const pants     = new THREE.MeshStandardMaterial({ color: 0x3a3a4a, flatShading: false, roughness: 0.75 });
  const shoeMat   = new THREE.MeshStandardMaterial({ color: 0xe8622c, flatShading: false, roughness: 0.55 });
  const soleMat   = new THREE.MeshStandardMaterial({ color: 0x222222, flatShading: false, roughness: 0.9 });
  const capMat    = new THREE.MeshStandardMaterial({ color: pal ? pal.cap : 0xd03030, flatShading: false, roughness: 0.55 });
  const capBrimMat= new THREE.MeshStandardMaterial({ color: pal ? pal.capBrim : 0x9c1f1f, flatShading: false, roughness: 0.6 });
  const hairColors = { short: 0x5a3a26, cap: 0x5a3a26, ribbon: 0x3b274a };
  const hairMat   = new THREE.MeshStandardMaterial({ color: hairColors[appearance], flatShading: false, roughness: 0.65 });
  const beltMat   = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, flatShading: false, roughness: 0.7 });
  const buckleMat = new THREE.MeshStandardMaterial({ color: 0xe0b23a, flatShading: false, metalness: 0.4, roughness: 0.35 });
  const blush     = new THREE.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.8 });
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x1a1520, transparent: true, opacity: 0.22, depthWrite: false });

  // 1. 足元ソフトシャドウ
  const shadowMesh = new THREE.Mesh(new THREE.CircleGeometry(0.35, 20), shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.015, 0.02);
  g.add(shadowMesh);

  // 2. 短い脚 (ちび体型)
  const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.3, 14), pants);
  legL.position.set(-0.15, 0.2, 0); legL.castShadow = true;
  g.add(legL);
  const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.3, 14), pants);
  legR.position.set(0.15, 0.2, 0); legR.castShadow = true;
  g.add(legR);

  // 靴 (標準スニーカー)
  if (!opts?.bootless) {
    [legL, legR].forEach(leg => {
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.22), shoeMat);
      shoe.position.set(0, -0.18, 0.04); shoe.castShadow = true;
      leg.add(shoe);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.035, 0.23), soleMat);
      sole.position.set(0, -0.24, 0.04);
      leg.add(sole);
    });
  }

  // 3. 胴体
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.5, 16), clothed ? jacket : skin);
  torso.position.y = 0.62; torso.castShadow = true;
  g.add(torso);

  if (clothed) {
    // 肩まわりの切り替え(濃色ヨーク)
    const yoke = new THREE.Mesh(new THREE.CylinderGeometry(0.375, 0.365, 0.08, 16), jacketAlt);
    yoke.position.y = 0.84; yoke.castShadow = true;
    g.add(yoke);

    // 裾の切り替え(濃色バンド)
    const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.425, 0.44, 0.09, 16), jacketAlt);
    hem.position.y = 0.4; hem.castShadow = true;
    g.add(hem);

    // ジッパー
    const zipper = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.42, 0.02), jacketAlt);
    zipper.position.set(0, 0.62, 0.395);
    g.add(zipper);

    // 襟
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.032, 8, 20), cuffMat);
    collar.position.set(0, 0.87, 0);
    collar.rotation.x = Math.PI / 2;
    g.add(collar);
  }

  // ベルト
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.05, 16), beltMat);
  belt.position.y = 0.37;
  g.add(belt);
  if (clothed) {
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.05, 0.03), buckleMat);
    buckle.position.set(0, 0.37, 0.43);
    g.add(buckle);
  }

  // 女の子: ズボンの上にスカートをかぶせる(脚はスカートの下から見える)。裾に白い縁取りを付ける
  if (girl) {
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0x34396b, flatShading: false, roughness: 0.7 });
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.6, 0.24, 24), skirtMat);
    skirt.position.y = 0.27; skirt.castShadow = true;
    g.add(skirt);
    const hemMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, flatShading: false, roughness: 0.6 });
    const skirtHem = new THREE.Mesh(new THREE.TorusGeometry(0.595, 0.02, 6, 28), hemMat);
    skirtHem.position.y = 0.155; skirtHem.rotation.x = Math.PI / 2;
    g.add(skirtHem);
  }

  // 4. 腕と手
  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.42, 12), clothed ? jacket : skin);
  armL.position.set(-0.42, 0.66, 0); armL.rotation.z = 0.18; armL.castShadow = true;
  g.add(armL);
  if (clothed) {
    const cuffL = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.022, 6, 12), cuffMat);
    cuffL.position.set(0, -0.19, 0); cuffL.rotation.x = Math.PI / 2;
    armL.add(cuffL);
  }
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), skin);
  handL.position.set(0, -0.24, 0);
  armL.add(handL);
  const thumbL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), skin);
  thumbL.position.set(0.09, 0.02, 0.05);
  handL.add(thumbL);

  const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.42, 12), clothed ? jacket : skin);
  armR.position.set(0.42, 0.66, 0); armR.rotation.z = -0.18; armR.castShadow = true;
  g.add(armR);
  if (clothed) {
    const cuffR = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.022, 6, 12), cuffMat);
    cuffR.position.set(0, -0.19, 0); cuffR.rotation.x = Math.PI / 2;
    armR.add(cuffR);
  }
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), skin);
  handR.position.set(0, -0.24, 0);
  armR.add(handR);
  const thumbR = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), skin);
  thumbR.position.set(-0.09, 0.02, 0.05);
  handR.add(thumbR);

  // 5. リュック
  const pack = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.36, 0.2),
    new THREE.MeshStandardMaterial({ color: 0xffcd3c, flatShading: false, roughness: 0.6 })
  );
  pack.position.set(0, 0.64, -0.46); pack.castShadow = true; // 2026/12/03 修正(du): 胴体の背面(z=-0.388)の後ろに出す
  g.add(pack);
  const packPocket = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.14, 0.04),
    new THREE.MeshStandardMaterial({ color: 0xe0a83a, flatShading: false, roughness: 0.65 })
  );
  packPocket.position.set(0, 0.56, -0.58); // 2026/12/03 修正(du): リュックの背面(z=-0.56)に載せる
  g.add(packPocket);
  [-0.11, 0.11].forEach(sx => {
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 8), jacketAlt);
    strap.position.set(sx, 0.72, 0.39); strap.rotation.x = -0.15; // 2026/12/03 修正(du): 胴体の前面(z=0.378)に載せる(肩ひも)
    g.add(strap);
  });

  // 6. 頭部グループ (首元 y=0.85 を起点にして、首かしげ・頷きアニメに対応)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.85, 0);
  g.add(headGroup);

  // 頭本体 (滑らかな球体)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.44, 24, 20), skin);
  head.position.y = 0.29; head.castShadow = true;
  headGroup.add(head);

  // 後頭部〜サイドのふんわり髪
  const hairShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.448, 24, 16, Math.PI / 2 + 0.6, Math.PI * 2 - 1.2, 0.65, 1.45),
    hairMat
  );
  hairShell.position.y = 0.29; hairShell.castShadow = true;
  headGroup.add(hairShell);

  // 2026/10/08 追加: 頭に装備(ぼうし等)を付けて標準の帽子を省いた時は、帽子に隠れていた頭頂部が
  // 地肌の丸(白っぽいハゲた丸)のまま見えてしまい、小さなぼうしがその上にちょこんと載って変だった。
  // 髪のドームで頭頂〜おでこの上までを覆う(標準の帽子を被っている時は帽子が隠すので不要)。
  // 半径は後頭部の髪(0.448)よりわずかに大きくして、重なり部分のちらつきを避ける。
  if (opts?.hatless) {
    const hairTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.4485, 24, 14, 0, Math.PI * 2, 0, 1.05),
      hairMat
    );
    hairTop.position.y = 0.29; hairTop.castShadow = true;
    headGroup.add(hairTop);
  }
  // 2026/10/19 修正: キャップ以外の見た目(ショート/リボン)も、頭頂部に髪が無く肌色が丸見えだった
  // (見た目選択に3Dプレビューを付けて発覚)。キャップをかぶる時は帽子が隠すので不要。
  if (!opts?.hatless && appearance !== 'cap') {
    // 前髪の生え際(約1.27rad)の手前まで広げる。1.05radだと前髪との間に肌が見え、強い光で白く飛ぶ
    const hairCrown = new THREE.Mesh(
      new THREE.SphereGeometry(0.4485, 24, 14, 0, Math.PI * 2, 0, 1.22),
      hairMat
    );
    hairCrown.position.y = 0.29; hairCrown.castShadow = true;
    headGroup.add(hairCrown);
  }

  // サイドの髪房 (左右の自然なもみあげ・サイドヘア)
  // 女の子は、あご先まで届く長めの髪房にして、毛先を内側へ少し巻く(ボブ)
  [-0.38, 0.38].forEach(sx => {
    const sideHair = new THREE.Mesh(new THREE.SphereGeometry(girl ? 0.15 : 0.12, 12, 12), hairMat);
    sideHair.scale.set(girl ? 0.75 : 0.6, girl ? 2.3 : 1.4, girl ? 1.0 : 0.8);
    sideHair.position.set(sx, girl ? 0.08 : 0.22, girl ? 0.08 : 0.12);
    sideHair.rotation.z = (sx < 0 ? 1 : -1) * (girl ? 0.08 : 0.15);
    headGroup.add(sideHair);
    if (girl) {
      const curl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), hairMat);
      curl.scale.set(1.0, 0.7, 0.9);
      curl.position.set(sx * 0.86, -0.09, 0.02);
      headGroup.add(curl);
    }
  });

  // 襟足のふんわり丸み髪 (トゲトゲを廃止し、自然なボリューム感に)
  [-0.2, 0, 0.2].forEach((sx, i) => {
    const napeHair = new THREE.Mesh(new THREE.SphereGeometry(girl ? 0.17 : 0.14, 12, 12), hairMat);
    napeHair.scale.set(1.1, girl ? 1.25 : 0.8, 0.9);
    napeHair.position.set(sx, girl ? 0.02 : 0.08, -0.36 + Math.abs(sx) * 0.05);
    headGroup.add(napeHair);
  });

  // 初期外見をすっきり見せるため、アホ毛はショート/リボンだけにする。
  if (appearance !== 'cap') {
    const ahoge = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.16, 8), hairMat);
    ahoge.position.set(0, 0.70, -0.05);
    ahoge.rotation.x = -0.35;
    headGroup.add(ahoge);
  }

  // 前髪 (額に沿ったやわらかな毛束)
  for (let i = -2; i <= 2; i++) {
    const bang = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), hairMat);
    bang.scale.set(0.7, 1.2, 0.45);
    bang.position.set(i * 0.072, 0.44 - Math.abs(i) * 0.02, 0.38 + (2 - Math.abs(i)) * 0.015);
    bang.rotation.x = 0.25;
    bang.rotation.z = i * -0.08;
    headGroup.add(bang);
  }

  // ほっぺのふんわりチーク (顔の側面に綺麗に密着)
  [-0.25, 0.25].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.072, 16), blush);
    cheek.position.set(ex, 0.21, 0.36);
    cheek.rotation.y = ex < 0 ? -0.6 : 0.6;
    headGroup.add(cheek);
  });

  // 目パーツ (通常キラキラ目 + まばたき/にっこり笑顔目)
  const openEyesGroup = new THREE.Group();
  const blinkEyesGroup = new THREE.Group();
  blinkEyesGroup.visible = false;
  headGroup.add(openEyesGroup);
  headGroup.add(blinkEyesGroup);

  const eyeWhiteMat  = new THREE.MeshBasicMaterial({ color: 0xdce5ed }); // ブルーム発光防止
  const irisMat      = new THREE.MeshBasicMaterial({ color: 0x3b82f6 }); // 澄んだ鮮やかなブルー
  const eyeMat       = new THREE.MeshBasicMaterial({ color: 0x182033 }); // アイライン・瞳孔
  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 }); // ツヤ
  const blinkEyeMat  = new THREE.MeshBasicMaterial({ color: 0x221a22 });

  // 左右の目 (顔の球面に沿わせて配置し、横顔でも絶対に空中に飛び出さないようにする)
  [-0.135, 0.135].forEach(ex => {
    const eyeSocket = new THREE.Group();
    // 頭の球面の法線にぴったり合わせる
    const rotY = ex < 0 ? -0.32 : 0.32;
    eyeSocket.position.set(ex, 0.27, 0.416);
    eyeSocket.rotation.y = rotY;

    // 白目
    const eyeWhite = new THREE.Mesh(new THREE.CircleGeometry(0.062, 16), eyeWhiteMat);
    eyeWhite.scale.set(1.0, 1.15, 1.0);
    eyeSocket.add(eyeWhite);

    // 上まつげ・アイライン
    const lash = new THREE.Mesh(new THREE.TorusGeometry(0.060, girl ? 0.017 : 0.011, 6, 12, Math.PI * 0.75), eyeMat);
    lash.position.set(0, 0.015, 0.001);
    lash.rotation.z = Math.PI * 0.125;
    eyeSocket.add(lash);
    if (girl) {
      // 目じりのまつげのはね
      const flick = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.004), eyeMat);
      flick.position.set(ex < 0 ? -0.062 : 0.062, 0.03, 0.002);
      flick.rotation.z = ex < 0 ? 0.55 : -0.55;
      eyeSocket.add(flick);
    }

    // 虹彩 (青い瞳)
    const iris = new THREE.Mesh(new THREE.CircleGeometry(0.046, 16), irisMat);
    iris.position.set(ex < 0 ? 0.006 : -0.006, -0.004, 0.001);
    eyeSocket.add(iris);

    // 瞳孔 (濃色コア)
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.030, 14), eyeMat);
    pupil.position.set(ex < 0 ? 0.006 : -0.006, -0.002, 0.002);
    eyeSocket.add(pupil);

    // キラキラハイライト
    const hl1 = new THREE.Mesh(new THREE.CircleGeometry(0.015, 10), highlightMat);
    hl1.position.set(ex < 0 ? 0.020 : 0.008, 0.018, 0.003);
    eyeSocket.add(hl1);

    const hl2 = new THREE.Mesh(new THREE.CircleGeometry(0.008, 8), highlightMat);
    hl2.position.set(ex < 0 ? -0.008 : -0.020, -0.016, 0.003);
    eyeSocket.add(hl2);

    openEyesGroup.add(eyeSocket);

    // まばたき・にっこり目
    const blinkSocket = new THREE.Group();
    blinkSocket.position.set(ex, 0.26, 0.416);
    blinkSocket.rotation.y = rotY;
    const blinkArc = new THREE.Mesh(
      new THREE.TorusGeometry(0.054, 0.012, 6, 12, Math.PI * 0.75),
      blinkEyeMat
    );
    blinkArc.rotation.z = Math.PI * 1.125;
    blinkSocket.add(blinkArc);
    blinkEyesGroup.add(blinkSocket);

    // まゆげ
    const brow = new THREE.Mesh(
      new THREE.TorusGeometry(0.052, 0.008, 6, 10, Math.PI * 0.5),
      blinkEyeMat
    );
    brow.position.set(ex, 0.375, 0.415);
    brow.rotation.y = rotY;
    brow.rotation.z = Math.PI * 1.25;
    headGroup.add(brow);
  });

  // 口 (ちいさなにっこりマウス)
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0x9a483c });
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.042, 0.010, 6, 12, Math.PI * 0.6),
    mouthMat
  );
  mouth.position.set(0, 0.165, 0.422);
  mouth.rotation.x = Math.PI * 0.95;
  mouth.rotation.z = Math.PI;
  headGroup.add(mouth);

  // 標準の帽子 (スポーティなキャップ)。装備品との二重表示も避ける。
  if (!opts?.hatless && appearance === 'cap') {
    // クラウン (頭頂ドーム)
    const capTop = new THREE.Mesh(
      new THREE.SphereGeometry(0.448, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.48),
      capMat
    );
    capTop.position.y = 0.32; capTop.castShadow = true;
    headGroup.add(capTop);

    // トップボタン
    const capButton = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), capBrimMat);
    capButton.position.set(0, 0.77, 0);
    headGroup.add(capButton);

    // 前方にせり出すバイザー(つば)
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.032, 0.22), capBrimMat);
    brim.position.set(0, 0.48, 0.36);
    brim.rotation.x = 0.26;
    brim.castShadow = true;
    headGroup.add(brim);
  }

  // リボン外見は帽子の代わりに、左右の耳元へ小さなリボンを置く。
  if (!opts?.hatless && appearance === 'ribbon') {
    const ribbonMat = new THREE.MeshStandardMaterial({ color: 0xd94b86, roughness: 0.55 });
    [-1, 1].forEach(side => {
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), ribbonMat);
      knot.position.set(side * 0.37, 0.53, 0.07);
      headGroup.add(knot);
      const bow = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), ribbonMat);
      bow.scale.set(1.15, 0.58, 0.42);
      bow.position.set(side * 0.43, 0.57, 0.08);
      bow.rotation.z = side * 0.2;
      headGroup.add(bow);
    });
  }

  // ウォークアニメ・表情用に参照を保存
  g.userData.headGroup = headGroup;
  g.userData.head      = head;
  // 2026/12/19 追加(名前と見た目): シャッフル(混ぜる)の記号として、
  // 前掛けに回転矢印2つを付ける
  [-1, 1].forEach((side) => {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 6, 16, Math.PI * 1.25),
      new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true }));
    arc.position.set(0, 0.34, 0.31);
    arc.rotation.z = side > 0 ? 0.5 : 0.5 + Math.PI;
    g.add(arc);
    const head2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true }));
    const a = side > 0 ? 0.5 + Math.PI * 1.25 : 0.5 + Math.PI * 2.25;
    head2.position.set(Math.cos(a) * 0.11, 0.34 + Math.sin(a) * 0.11, 0.31);
    head2.rotation.z = a - Math.PI / 2 + Math.PI;
    g.add(head2);
  });

  g.userData.legL      = legL;
  g.userData.legR      = legR;
  g.userData.armL      = armL;
  g.userData.armR      = armR;
  g.userData.openEyes  = openEyesGroup;
  g.userData.blinkEyes = blinkEyesGroup;
  g.userData.shadow    = shadowMesh;
  g.userData.walkPhase = 0;

  g.userData.setBlink = (blink: boolean) => {
    openEyesGroup.visible  = !blink;
    blinkEyesGroup.visible = blink;
  };

  // 装備レベルによる色変え用
  if (clothed) {
    g.userData.equipTintMaterials = { main: jacket, alt: jacketAlt, trim: cuffMat };
  }

  return g;
}

/**
 * タケオさん (島の案内役NPC。2026/07/26 追加)
 * 将来ボスになる予定なので、釣り竿と細めの目でさりげなく伏線を仕込んでいる。
 */
// 村人NPC(buildVillagerNPC)は 2026/11/04 に js/models-villagers.ts へ移設(人ごとに見た目を変えるため)。

/**
 * @param {{ hatless?: boolean; muscular?: boolean }} [opts]
 *        hatless は旧呼び出し互換のため受け取るだけで、麦わら帽子は省略しない
 *        (2026/12/13 変更: タケオは装備しても見た目に反映しないため)
 *        muscular=true でムキムキ版にする (2026/12/03 追加: ログインボーナスの
 *        ポートレート用。腕・胴体を太くし、はっぴを白いタンクトップ風に変える)
 */
function buildTakeoNPC(opts?: { hatless?: boolean; muscular?: boolean }) {
  const g = new THREE.Group();
  const muscular = !!opts?.muscular;

  // タケオ専用のプレミアム・マテリアル (滑らかシェーディング + 頼れる漁師の質感)
  const skin        = new THREE.MeshStandardMaterial({ color: 0xc9895a, flatShading: false, roughness: 0.6,  metalness: 0.02 }); // 日焼けした健康的な肌
  const vest        = new THREE.MeshStandardMaterial({ color: muscular ? 0xfffcf5 : 0xd9722c, flatShading: false, roughness: 0.7,  metalness: 0.0 });  // はっぴオレンジ(ムキムキ版は白いタンクトップ)
  const vestCollar  = new THREE.MeshStandardMaterial({ color: 0xfffcf5, flatShading: false, roughness: 0.7 });                   // はっぴの白襟
  const beltMat     = new THREE.MeshStandardMaterial({ color: 0x2b221a, flatShading: false, roughness: 0.75 });                  // 腰の黒帯
  const pants       = new THREE.MeshStandardMaterial({ color: 0x3d3228, flatShading: false, roughness: 0.8 });                   // 丈夫なズボン
  const hatMat      = new THREE.MeshStandardMaterial({ color: 0xe8d29a, flatShading: false, roughness: 0.7,  metalness: 0.0 });  // 麦わら帽子
  const hatBandMat  = new THREE.MeshStandardMaterial({ color: 0x9e2a2b, flatShading: false, roughness: 0.5,  metalness: 0.05 }); // 帽子の濃赤リボン
  const browMat     = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, flatShading: false, roughness: 0.8 });                   // 太眉・髭
  const rodMat      = new THREE.MeshStandardMaterial({ color: 0x5c3d20, flatShading: false, roughness: 0.4,  metalness: 0.05 }); // 愛用の釣り竿
  const reelMat     = new THREE.MeshStandardMaterial({ color: 0xc8b080, flatShading: false, roughness: 0.35, metalness: 0.35 }); // リール金具
  const shadowMat   = new THREE.MeshBasicMaterial({ color: 0x1a1210, transparent: true, opacity: 0.22, depthWrite: false });      // 足元ソフトシャドウ

  // 1. 足元ソフトシャドウ
  const shadowMesh = new THREE.Mesh(new THREE.CircleGeometry(0.38, 20), shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.015, 0.02);
  g.add(shadowMesh);

  // 2. 下半身 (ズボン・足)
  const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.5, 14), pants);
  legL.position.set(-0.17, 0.25, 0); legL.castShadow = true;
  g.add(legL);
  const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.5, 14), pants);
  legR.position.set(0.17, 0.25, 0); legR.castShadow = true;
  g.add(legR);

  // 3. 胴体 & はっぴ (ムキムキ版は一回り太くする)
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(muscular ? 0.60 : 0.44, muscular ? 0.64 : 0.48, 0.7, 16), skin);
  torso.position.y = 0.88; torso.castShadow = true;
  g.add(torso);

  // はっぴ風のベスト (ムキムキ版は白いタンクトップ風)
  const vestMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(muscular ? 0.62 : 0.46, muscular ? 0.66 : 0.50, 0.72, 16, 1, true, -Math.PI * 0.35, Math.PI * 1.7),
    vest
  );
  vestMesh.position.y = 0.88;
  g.add(vestMesh);

  // はっぴの白い襟ライン
  const collarL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.65, 0.04), vestCollar);
  collarL.position.set(-0.24, 0.90, 0.38);
  collarL.rotation.z = -0.15;
  g.add(collarL);

  const collarR = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.65, 0.04), vestCollar);
  collarR.position.set(0.24, 0.90, 0.38);
  collarR.rotation.z = 0.15;
  g.add(collarR);

  // 腰の黒帯 (力強い締め感)
  const belt = new THREE.Mesh(new THREE.TorusGeometry(muscular ? 0.64 : 0.48, 0.025, 8, 20), beltMat);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.62;
  g.add(belt);

  // ムキムキ版の肩 (盛り上がった肩の筋肉)
  if (muscular) {
    [-0.62, 0.62].forEach(ex => {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), skin);
      shoulder.position.set(ex, 1.12, 0);
      shoulder.castShadow = true;
      g.add(shoulder);
    });
  }

  // 4. 腕と手 (ムキムキ版は太くする)
  const armL = new THREE.Mesh(new THREE.CylinderGeometry(muscular ? 0.19 : 0.115, muscular ? 0.18 : 0.11, muscular ? 0.62 : 0.58, 12), skin);
  armL.position.set(muscular ? -0.68 : -0.52, 0.88, 0); armL.rotation.z = 0.2; armL.castShadow = true;
  g.add(armL);
  const handL = new THREE.Mesh(new THREE.SphereGeometry(muscular ? 0.16 : 0.12, 12, 10), skin);
  handL.position.set(0, -0.33, 0);
  armL.add(handL);

  const armR = new THREE.Mesh(new THREE.CylinderGeometry(muscular ? 0.19 : 0.115, muscular ? 0.18 : 0.11, muscular ? 0.62 : 0.58, 12), skin);
  armR.position.set(muscular ? 0.68 : 0.52, 0.88, 0); armR.rotation.z = -0.2; armR.castShadow = true;
  g.add(armR);
  const handR = new THREE.Mesh(new THREE.SphereGeometry(muscular ? 0.16 : 0.12, 12, 10), skin);
  handR.position.set(0, -0.33, 0);
  armR.add(handR);

  // 5. 頭部グループ (首元 y=1.2 を起点にして頷き・首かしげ対応)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.2, 0);
  g.add(headGroup);

  // 頭本体
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.37, 20, 16), skin);
  head.position.y = 0.3; head.castShadow = true;
  headGroup.add(head);

  // 太い眉 (意志の強そうなベテランの表情)
  [-0.14, 0.14].forEach((ex, i) => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.038, 0.05), browMat);
    brow.position.set(ex, 0.40, 0.32);
    brow.rotation.z = i === 0 ? 0.14 : -0.14;
    headGroup.add(brow);
  });

  // 目パーツ (通常キリッとした細目 + まばたき/にっこり笑顔目)
  const openEyesGroup = new THREE.Group();
  const blinkEyesGroup = new THREE.Group();
  blinkEyesGroup.visible = false;
  headGroup.add(openEyesGroup);
  headGroup.add(blinkEyesGroup);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x221a1a });
  const blinkEyeMat = new THREE.MeshBasicMaterial({ color: 0x221a1a });

  [-0.13, 0.13].forEach(ex => {
    // 通常の細めキリッとした目
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), eyeMat);
    eye.scale.set(1, 0.65, 1);
    eye.position.set(ex, 0.33, 0.34);
    openEyesGroup.add(eye);

    // まばたき・笑顔の目 (穏やかな弧)
    const blinkArc = new THREE.Mesh(
      new THREE.TorusGeometry(0.038, 0.009, 6, 10, Math.PI),
      blinkEyeMat
    );
    blinkArc.position.set(ex, 0.325, 0.355);
    blinkArc.rotation.z = Math.PI; // 上向きアーチ
    blinkEyesGroup.add(blinkArc);
  });

  // 口ひげ (貫禄のある髭)
  const mustache = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.048, 0.06),
    browMat
  );
  mustache.position.set(0, 0.22, 0.35);
  headGroup.add(mustache);

  // 口 (豪快なにっこり)
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.055, 0.013, 8, 12, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x8a4a3a })
  );
  mouth.position.set(0, 0.17, 0.34);
  mouth.rotation.x = Math.PI;
  headGroup.add(mouth);

  // 麦わら帽子 (タケオのもともとの姿。hatless指定でも残し、装備の帽子も重ねない)
  {
    const signatureHat = new THREE.Group();
    signatureHat.userData.isSignatureHeadwear = true;
    headGroup.add(signatureHat);
    // つば (24分割で美しく滑らかに)
    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.045, 24), hatMat);
    hatBrim.position.y = 0.58;
    signatureHat.add(hatBrim);

    // 頭頂部 (少し丸みを帯びた円筒)
    const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.24, 20), hatMat);
    hatTop.position.y = 0.72;
    signatureHat.add(hatTop);

    // 濃赤のリボンバンド
    const hatBand = new THREE.Mesh(
      new THREE.TorusGeometry(0.33, 0.024, 8, 24),
      hatBandMat
    );
    hatBand.rotation.x = Math.PI / 2;
    hatBand.position.y = 0.61;
    signatureHat.add(hatBand);
    for (const o of signatureHat.children) o.userData.isSignatureHeadwear = true; signatureHat.userData.isSignatureHeadwear = true;
  }

  // 6. 愛用の釣り竿 (リール金具付きで本格的に)
  const rodGroup = new THREE.Group();
  rodGroup.position.set(-0.3, 1.3, -0.35);
  rodGroup.rotation.set(-0.15, 0, 0.5);
  g.add(rodGroup);

  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.032, 1.65, 12), rodMat);
  rodGroup.add(rod);

  // リール (糸巻き金具)
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 12), reelMat);
  reel.position.set(0.05, -0.25, 0.02);
  reel.rotation.z = Math.PI / 2;
  rodGroup.add(reel);

  // 竿先の目印(戦闘の大物一本釣りで、糸の始点を竿先に合わせる)
  const rodTip = new THREE.Group();
  rodTip.position.set(0, 0.86, 0);
  rodGroup.add(rodTip);

  // 釣り糸
  const rodLine = new THREE.Mesh(
    new THREE.CylinderGeometry(0.007, 0.007, 0.95, 6),
    new THREE.MeshBasicMaterial({ color: 0xe8e8e8 })
  );
  rodLine.position.set(-0.4, -0.4, -0.2);
  rodGroup.add(rodLine);

  // userDataへの参照保存
  g.userData.headGroup = headGroup;
  g.userData.head      = head;
  // 2026/12/19 追加(名前と見た目): シャッフル(混ぜる)の記号として、
  // 前掛けに回転矢印2つを付ける
  [-1, 1].forEach((side) => {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 6, 16, Math.PI * 1.25),
      new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true }));
    arc.position.set(0, 0.34, 0.31);
    arc.rotation.z = side > 0 ? 0.5 : 0.5 + Math.PI;
    g.add(arc);
    const head2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true }));
    const a = side > 0 ? 0.5 + Math.PI * 1.25 : 0.5 + Math.PI * 2.25;
    head2.position.set(Math.cos(a) * 0.11, 0.34 + Math.sin(a) * 0.11, 0.31);
    head2.rotation.z = a - Math.PI / 2 + Math.PI;
    g.add(head2);
  });

  g.userData.legL      = legL;
  g.userData.legR      = legR;
  g.userData.armL      = armL;
  g.userData.armR      = armR;
  g.userData.openEyes  = openEyesGroup;
  g.userData.blinkEyes = blinkEyesGroup;
  g.userData.shadow    = shadowMesh;
  g.userData.walkPhase = 0;
  // 竿はタケオの武器パーツとして登録し、戦闘モーションで振れるようにする
  g.userData.fishingRod = rodGroup;
  g.userData.fishingRodTip = rodTip;
  g.userData.weaponMesh = rodGroup;
  g.userData.weaponKind = 'fishingRod';
  g.userData.isMuscularTakeo = muscular; // 2026/12/03 追加: ムキムキ版の目印(ログインボーナスのポートレート用)
  // 2026/12/13 追加: タケオは装備しても見た目に反映しない。
  // 麦わら帽子と釣り竿を含むもともとの姿のままにする(数値と効果は不変)。
  g.userData.equipmentVisualsDisabled = true;
  // 釣り竿は頭アンカーの推定から外す(回転した竿の箱が頭より高く・横にずれるため)
  for (const o of rodGroup.children) o.userData.equipAnchorIgnore = true; rodGroup.userData.equipAnchorIgnore = true;

  // まばたきヘルパー
  g.userData.setBlink = (blink: boolean) => {
    openEyesGroup.visible  = !blink;
    blinkEyesGroup.visible = blink;
  };

  return g;
}

/**
 * ムキムキマン (船の整備士NPC。2026/12/03 追加)
 * 見た目はユーザーが送った画像の赤肌色版: 赤い筋肉質の肌、口ひげ、白いタンクトップ、
 * 赤い前掛け・ポーチ。画像そのものは使わず、buildTakeoNPC と同じ組み立て方で
 * コードの3Dモデルとして再現する。目は黒にすること(ボスの目は赤にしない、という決まり)。
 * 帽子はかぶらず、右手には整備士のレンチを持つ。
 */
function buildMukimukiManNPC() {
  const g = new THREE.Group();

  const skin       = new THREE.MeshStandardMaterial({ color: 0xc0392b, flatShading: false, roughness: 0.6, metalness: 0.02 }); // 赤い筋肉質の肌
  const tank       = new THREE.MeshStandardMaterial({ color: 0xfffcf5, flatShading: false, roughness: 0.7, metalness: 0.0 });  // 白いタンクトップ
  const apronMat   = new THREE.MeshStandardMaterial({ color: 0xd43d2a, flatShading: false, roughness: 0.7, metalness: 0.0 });  // 赤い前掛け
  const pouchMat   = new THREE.MeshStandardMaterial({ color: 0xa93226, flatShading: false, roughness: 0.7, metalness: 0.0 });  // 前掛けのポーチ(少し濃い赤)
  const beltMat    = new THREE.MeshStandardMaterial({ color: 0x2b221a, flatShading: false, roughness: 0.75 });                  // 腰の黒帯
  const pants      = new THREE.MeshStandardMaterial({ color: 0x3d3228, flatShading: false, roughness: 0.8 });                   // 丈夫なズボン
  const darkMat    = new THREE.MeshStandardMaterial({ color: 0x2a1a12, flatShading: false, roughness: 0.8 });                   // 太眉・口ひげ
  const wrenchMat  = new THREE.MeshStandardMaterial({ color: 0xc8c8d0, flatShading: false, roughness: 0.3, metalness: 0.6 });   // レンチの金属
  const shadowMat  = new THREE.MeshBasicMaterial({ color: 0x1a1210, transparent: true, opacity: 0.22, depthWrite: false });      // 足元ソフトシャドウ

  // 1. 足元ソフトシャドウ
  const shadowMesh = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.015, 0.02);
  g.add(shadowMesh);

  // 2. 下半身 (ズボン・足)
  const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.15, 0.5, 14), pants);
  legL.position.set(-0.19, 0.25, 0); legL.castShadow = true;
  g.add(legL);
  const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.15, 0.5, 14), pants);
  legR.position.set(0.19, 0.25, 0); legR.castShadow = true;
  g.add(legR);

  // 3. 胴体 & 白いタンクトップ
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.60, 0.64, 0.75, 16), tank);
  torso.position.y = 0.88; torso.castShadow = true;
  g.add(torso);

  // 赤い前掛け (胴体前面)
  const apron = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.06), apronMat);
  apron.position.set(0, 0.85, 0.60);
  g.add(apron);

  // 前掛けのポーチ (ボタン2つ付き)
  const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.20, 0.10), pouchMat);
  pouch.position.set(0, 0.62, 0.64);
  g.add(pouch);
  [-0.08, 0.08].forEach(ex => {
    const button = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), darkMat);
    button.position.set(ex, 0.62, 0.70);
    g.add(button);
  });

  // 腰の黒帯
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.025, 8, 20), beltMat);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.60;
  g.add(belt);

  // 盛り上がった肩の筋肉
  [-0.66, 0.66].forEach(ex => {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.20, 12, 10), skin);
    shoulder.position.set(ex, 1.14, 0);
    shoulder.castShadow = true;
    g.add(shoulder);
  });

  // 2026/12/19 名前と見た目の小修正: 「ムキムキ」が伝わるよう胸・腕の
  // 筋肉の盛り上がりを足す(名前は変えない)。大胸筋はタンクトップの上から
  // 張り出す形、上腕二頭筋と前腕は腕の外側へ大きく盛る。
  [-0.27, 0.27].forEach(ex => {
    const pec = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 10), tank);
    pec.scale.set(1.05, 0.78, 0.62);
    pec.position.set(ex, 1.13, 0.48);
    pec.castShadow = true;
    pec.userData.nameFixProp = 'mukimukiPec';
    g.add(pec);
  });
  // 首から肩へかけての僧帽筋
  const trap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.52, 0.3, 12), skin);
  trap.scale.set(1.25, 1, 0.8);
  trap.position.set(0, 1.3, -0.04);
  trap.castShadow = true;
  trap.userData.nameFixProp = 'mukimukiTrap';
  g.add(trap);
  [-1, 1].forEach(side => {
    const biceps = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10), skin);
    biceps.scale.set(0.95, 1.3, 0.95);
    biceps.position.set(side * 0.8, 1.0, 0.06);
    biceps.rotation.z = side * -0.18;
    biceps.castShadow = true;
    biceps.userData.nameFixProp = 'mukimukiBiceps';
    g.add(biceps);
    const forearm = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), skin);
    forearm.scale.set(0.9, 1.25, 0.9);
    forearm.position.set(side * 0.86, 0.68, 0.08);
    forearm.castShadow = true;
    forearm.userData.nameFixProp = 'mukimukiForearm';
    g.add(forearm);
  });

  // 4. 腕と手 (太い筋肉質の腕)
  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.18, 0.62, 12), skin);
  armL.position.set(-0.72, 0.88, 0); armL.rotation.z = 0.2; armL.castShadow = true;
  g.add(armL);
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), skin);
  handL.position.set(0, -0.33, 0);
  armL.add(handL);

  const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.18, 0.62, 12), skin);
  armR.position.set(0.72, 0.88, 0); armR.rotation.z = -0.2; armR.castShadow = true;
  g.add(armR);
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), skin);
  handR.position.set(0, -0.33, 0);
  armR.add(handR);

  // 整備士のレンチ (右手に持たせる)
  const wrenchGroup = new THREE.Group();
  wrenchGroup.position.set(0, -0.33, 0.06);
  wrenchGroup.rotation.x = 0.4;
  armR.add(wrenchGroup);
  const wrenchHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 10), wrenchMat);
  wrenchGroup.add(wrenchHandle);
  const wrenchJawL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.04), wrenchMat);
  wrenchJawL.position.set(-0.055, 0.26, 0);
  wrenchGroup.add(wrenchJawL);
  const wrenchJawR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.04), wrenchMat);
  wrenchJawR.position.set(0.055, 0.26, 0);
  wrenchGroup.add(wrenchJawR);

  // 5. 頭部グループ (首元 y=1.2 を起点にして頷き・首かしげ対応)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.2, 0);
  g.add(headGroup);

  // 頭本体
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.37, 20, 16), skin);
  head.position.y = 0.3; head.castShadow = true;
  headGroup.add(head);

  // 太い眉
  [-0.14, 0.14].forEach((ex, i) => {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.038, 0.05), darkMat);
    brow.position.set(ex, 0.40, 0.32);
    brow.rotation.z = i === 0 ? 0.14 : -0.14;
    headGroup.add(brow);
  });

  // 目パーツ (通常の目 + まばたき/にっこり笑顔目。目は黒にすること)
  const openEyesGroup = new THREE.Group();
  const blinkEyesGroup = new THREE.Group();
  blinkEyesGroup.visible = false;
  headGroup.add(openEyesGroup);
  headGroup.add(blinkEyesGroup);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x221a1a });
  const blinkEyeMat = new THREE.MeshBasicMaterial({ color: 0x221a1a });

  [-0.13, 0.13].forEach(ex => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), eyeMat);
    eye.scale.set(1, 0.65, 1);
    eye.position.set(ex, 0.33, 0.34);
    openEyesGroup.add(eye);

    const blinkArc = new THREE.Mesh(
      new THREE.TorusGeometry(0.038, 0.009, 6, 10, Math.PI),
      blinkEyeMat
    );
    blinkArc.position.set(ex, 0.325, 0.355);
    blinkArc.rotation.z = Math.PI; // 上向きアーチ
    blinkEyesGroup.add(blinkArc);
  });

  // 口ひげ (横に長い立派な髭)
  const mustache = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.05, 0.06),
    darkMat
  );
  mustache.position.set(0, 0.22, 0.35);
  headGroup.add(mustache);

  // 口 (豪快なにっこり)
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.055, 0.013, 8, 12, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x8a4a3a })
  );
  mouth.position.set(0, 0.17, 0.34);
  mouth.rotation.x = Math.PI;
  headGroup.add(mouth);

  // userDataへの参照保存 (タケオと同じ形で、待機アニメ・会話の顔アイコンで使い回せる)
  g.userData.headGroup = headGroup;
  g.userData.head      = head;
  // 2026/12/19 追加(名前と見た目): シャッフル(混ぜる)の記号として、
  // 前掛けに回転矢印2つを付ける
  [-1, 1].forEach((side) => {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 6, 16, Math.PI * 1.25),
      new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true }));
    arc.position.set(0, 0.34, 0.31);
    arc.rotation.z = side > 0 ? 0.5 : 0.5 + Math.PI;
    g.add(arc);
    const head2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true }));
    const a = side > 0 ? 0.5 + Math.PI * 1.25 : 0.5 + Math.PI * 2.25;
    head2.position.set(Math.cos(a) * 0.11, 0.34 + Math.sin(a) * 0.11, 0.31);
    head2.rotation.z = a - Math.PI / 2 + Math.PI;
    g.add(head2);
  });

  g.userData.legL      = legL;
  g.userData.legR      = legR;
  g.userData.armL      = armL;
  g.userData.armR      = armR;
  g.userData.openEyes  = openEyesGroup;
  g.userData.blinkEyes = blinkEyesGroup;
  g.userData.shadow    = shadowMesh;
  g.userData.walkPhase = 0;
  g.userData.isMukimukiMan = true;

  // まばたきヘルパー
  g.userData.setBlink = (blink: boolean) => {
    openEyesGroup.visible  = !blink;
    blinkEyesGroup.visible = blink;
  };

  return g;
}


/* ==========================================================
   桜餅の見た目品質の設定値 (2026/12/13 製品レベル引き上げ)
   調整はここだけ触ればよい。色は既存パレット(桜色/葉緑/巾着茶/濃紫の線)に合わせる。
========================================================== */
const SAKURAMOCHI_QUALITY = {
  palette: {
    // 淡く落ち着いた桜色。彩度と自己発光を落とし、顔と輪郭で読ませる
    skin: 0xe58fa8, skinEmissive: 0xcf7d97, flesh: 0xffd97a, blush: 0xf08ca8,
    sakuraLeaf: 0x47734f, sakuraVein: 0x2f5638,
    // 塩漬けの桜の花: 生花より少し沈んだ、塩で締まった桃色
    saltedPetal: 0xc65f87, saltedPetalEdge: 0xa94e70, saltedCore: 0xf2d492,
    saltedCalyx: 0x7a7a52,
    pouchCloth: 0x8a5a3b, pouchClothLight: 0x9c6a44, pouchCord: 0xd9b380,
    embroidery: 0xffc2d4, embroideryCore: 0xffe08a, outline: 0x5f2f4b,
    eyeDark: 0x2a1a2a, mouth: 0x8a4a3a, highlight: 0xffffff,
  },
  // 餅の種類は道明寺(関西風)。丸い体を葉で包む今の姿は、薄い皮で巻く
  // 長命寺(関東風)より、粒感のある餅米を丸めた道明寺に近い。
  // 質感は色の斑点ではなく、細かい凹凸(バンプ)と粉っぽいマットさで出す。
  // 顔より目立たせず、胸の前に丸いパーツも置かない
  mochi: {
    kind: 'domyoji', roughness: 0.97, emissiveIntensity: 0.01,
    grainRepeat: [9, 6], grainBumpScale: 1.1, grainCount: 3400,
    grainAlpha: 0.3,
  },
  // 光源は左上前方に1つだけ置く。影は右後ろへ伸び、光沢とリムライトも
  // この同じ方向を参照する (第2弾1: 右ほおの白楕円を第2のほっぺにしない)
  light: { direction: [-0.55, 0.8, 0.35] },
  shadow: { color: 0x2a1a2e, opacity: 0.5, radiusX: 0.72, radiusZ: 0.5, x: 0, y: 0.015, z: 0, stretch: 1.12, offset: 0.17 },
  iris: { top: 0x5b2a6e, mid: 0xa03a7a, bottom: 0xff7fab, pupil: 0x2a1a2a, radius: 0.072 },
  // 戦闘距離の顔補正: 近距離(referenceDistance以下)は不変、遠いほど目と
  // ハイライトをやや大きくし、虹彩の色を濃くする (第2弾2)
  faceDistance: {
    referenceDistance: 3.9, fullDistance: 6.2,
    maxEyeScale: 1.28, maxHighlightScale: 1.6,
    nearIrisTint: [1, 1, 1], farIrisTint: [1.22, 0.78, 1.12],
    nearHighlightOpacity: 0.94, farHighlightOpacity: 1,
  },
  outline: {
    // 淡い桜色を明るい背景でも読ませるため、色は戻さず輪郭を太く濃くする
    outerWidth: 0.017, innerWidth: 0.012, faceWidth: 0.007, bodyDistanceBoost: 1.35,
    // 腕とスカートは戦闘距離で境目が弱くなるため、近距離はそのままに
    // 距離補正だけ強める (第4弾3。スカート輪郭も補正対象に含める)
    armWidth: 0.018, armDistanceBoost: 1.5, skirtDistanceBoost: 1.65,
    referenceDistance: 3.9, minDistanceFactor: 0.75, maxDistanceFactor: 2.6,
    distanceExponent: 1.5, minFarFactor: 1.55,
  },
  // リムライトは彩度でなく明るさで作る: 地色より明るい白寄りの淡ピンク、幅は狭く (第3弾3)
  rim: { color: 0xffe6f0, intensity: 0.16, power: 4.6, scale: 1.012, directionalFloor: 0.05 },
  specular: { color: 0xffffff, opacity: 0.13, width: 0.09, height: 0.024, depth: 0.02 },
  bodyGradient: {
    top: [1.02, 1.0, 1.01], mid: [0.99, 0.95, 0.98], bottom: [0.92, 0.83, 0.89],
  },
  // 接触影は地色より少し暗い桜色で薄く細く、葉の縁より体側だけに乗せる (第3弾4)
  contactShadow: { color: 0xcf8fa9, opacity: 0.16, height: 0.045, lift: 0.014, startOffset: 0.006 },
  // 体の下半分の情報量 (第4弾4。斑点は使わない): スカート上端から体への
  // ごく薄い光の回り込み帯と、正面中央のわずかな縦の陰。顔より目立たせない
  bodyDetail: {
    skirtLight: { color: 0xffe0ec, opacity: 0.2, height: 0.13, lift: 0.016, startOffset: 0.035 },
    centerShade: { strength: 0.09, width: 0.2, topY: 0.82, bottomY: 0.34 },
  },
  closedEye: { tube: 0.016, lashLength: 0.055 },
  // 目のハイライト (仕上げ調整1): 大は目の幅の約1/4で左上に完全に収め、
  // 小は反対側の下に小さく置く。左右で同じ形・大きさ・位置にそろえる
  eyeHighlight: {
    largeRadius: 0.026, largeOffset: [-0.032, 0.032, 0.051],
    smallRadius: 0.011, smallOffset: [0.03, -0.048, 0.053],
  },
  // 表情差分 (仕上げ調整2): buildSweetPotatoNPC({ expression: 'joy' }) か
  // userData.setExpression('joy') で切り替える。既定は通常(ω)。
  // 2026/12/14 追加: 照れ(shy)と困り笑い(troubled)を足して7種にした。
  // 場面側は userData.setExpressionFor(name, holdMs?) で名前指定でき、
  // 一定時間後に通常へ戻る (戻り時間は autoReturnMs が既定)
  expression: {
    default: 'normal',
    names: ['normal', 'joy', 'angry', 'sad', 'surprised', 'shy', 'troubled'],
    autoReturnMs: 2600,
    mouthTube: 0.013, browTube: 0.016, browY: 0.35,
    joyMouth: { radius: 0.052, scale: [1.3, 1.0, 0.35], inner: 0x7a2e3f, tongue: 0xff8fab },
    // 悲と怒の差 (仕上げ調整2回目1): 眉の傾きは正負逆で絶対値22度、
    // 引きでも見分けられるよう眉を太く長くする
    browAngleDeg: 22, browHalfWidth: 0.075,
    // 採点91点: 悲が怒り寄りに見えたため、悲だけ眉を長く急にして
    // 内側を上げ、潤みを大きく濃くし、目をわずかに伏せる
    sad: { browAngleDeg: 32, browHalfWidth: 0.09, browYOffset: 0.028,
      mouthRadius: 0.03, mouthYOffset: -0.032, blushOpacity: 0.3, eyeScaleY: 0.96,
      tearColor: 0xffe9f3, tearRadius: 0.038, tearOpacity: 0.95,
      tearOffset: [0.008, -0.062, 0.052] },
    angry: { browYOffset: -0.014, mouthHalfWidth: 0.045, mouthHeight: 0.03,
      eyeScaleY: 0.92, lashScale: 1.45, lashTilt: 0.78 },
    surprised: { eyeScale: 1.07 },
    // 照れ: 褒められたとき。視線を斜め下へそらし、頬を赤く大きくし、
    // 眉は悲より浅いゆるいハの字、口は小さな波線で上がり気味にする。
    // 悲(潤んだ目・急なハの字眉・下がり口)と見分けられる形
    shy: { browAngleDeg: 10, browHalfWidth: 0.07, browYOffset: 0.012,
      eyeScaleY: 0.94, irisOffset: [-0.014, -0.02],
      blushOpacity: 1, blushColor: 0xff6f9c, cheekScale: 1.2,
      mouthHalfWidth: 0.04, mouthWave: 0.012 },
    // 困り笑い: 記憶の話を笑ってごまかすとき。細めた弓形の目に
    // わずかな潤み、眉は悲と同じ向きで角度は中間、口は片端だけ上がる
    // 左右非対称の笑い。喜(大きな開口)・悲(下がり口)と見分けられる形。
    // 汗のしずくは sweatDrop でON/OFFできる
    troubled: { browAngleDeg: 20, browHalfWidth: 0.08, browYOffset: 0.018,
      eyeArcScaleY: 0.52, eyeArcYOffset: -0.012, tearOpacity: 0.55, tearScale: 0.8,
      blushOpacity: 0.65, mouthHalfWidth: 0.046, mouthRise: 0.02,
      sweatDrop: true, sweatColor: 0x9fd8ff, sweatPosition: [0.37, 0.4, 0.16],
      sweatRadius: 0.032 },
    normalBlushOpacity: 0.9,
  },
  // 葉スカートの縁 (仕上げ調整3): 凹凸は細かい周期で振幅を小さくし、
  // アップでも粗く見えないなめらかな波にする
  skirtEdge: { teeth: 84, amplitude: 0.0032, segments: 840 },
  // 葉脈 (採点91点): スカートが広がるとき葉脈も一緒に広げないと、
  // スカート表面に埋まって消える。太さと浮かせ量も設定値にする
  leafVein: { centerRadius: 0.011, branchRadius: 0.0065,
    centerLift: 0.012, branchLift: 0.01 },
  // 頭の飾りは塩漬けの桜の花だけにする。芽(双葉・茎・蕾)とリボンは外す。
  // 花びら5枚を少し縮れた形にし、戦闘距離でも読めるよう輪郭の距離補正を強める。
  // 必殺バフや攻撃では、花が少し開く(広がる)動きで蕾の開花の役割を引き継ぐ
  flower: {
    position: [-0.22, 0.55, 0.16], rotation: [-0.18, -0.22, 0.14],
    petalRadius: 0.085, petalScale: [0.68, 1.18, 0.24], petalDistance: 0.075,
    petalCup: 0.34, coreRadius: 0.03, stamenCount: 7,
    calyxRadius: 0.045, outlineWidth: 0.021, distanceBoost: 2.1,
    openScale: 1.18,
  },
  // 腕 A案本実装 (第3弾5): 1部品、体と同じ色。付け根は体の側面の中ほど。
  // 第4弾1: 先はふっくら丸く、外へ反らず体の側面に沿って斜め下へ垂らす。
  // 肘で少しだけ内側へ曲げ、根元にはごく薄い境界の影を入れ、
  // 左右の角度はわずかにずらして完全対称にしない
  arm: {
    length: 0.29, rootRadius: 0.07, rootX: 0.425, rootY: 0.8, z: 0.1,
    tiltLeft: 0.26, tiltRight: 0.31, elbowBend: 0.045, tipCapRatio: 0.28,
    rootShadow: { color: 0xc98aa0, opacity: 0.28, radius: 0.09 },
    idleSwing: 0.07,
  },
  // 顔の傾け (実機指摘「動くと目が体の中に食い込む」):
  // 顔パーツだけの headGroup は体のすぼまり(pivotY)を軸に回るため、
  // 後ろへ傾ける(rotation.x が負)と目・口・頬・眉が体の表面より
  // 後ろへ下がって沈む。傾けるときは目の中心の奥行きが静止時と
  // 同じになるよう headGroup 自体を前後へ補正する。
  // eyeY/eyeZ は headGroup 座標での目の中心
  headTilt: { pivotY: 0.74, eyeY: 0.2, eyeZ: 0.345 },
};

/**
 * 桜餅 (どうぐやの売り子NPC。2026/12/13 スイートポテトから改名)
 * 「ふたば デザイン案」の顔・丸いかわいさはそのままに、モチーフを桜餅へ:
 * 体は低めで下がふっくらした道明寺(関西風)の形、淡く落ち着いた桜色で、
 * 下のほうを大きな桜の葉1枚で斜めにふんわり包む(葉の高さは体の3分の1まで)。
 * 頭の飾りは塩漬けの桜の花だけ。腕は根元が太く先が丸い涙型を体の側面に付け、茶色の布の巾着
 * (口を紐で結び、小さな桜の刺しゅうつき)は肩ひもなしで腰の横に直接付ける。首と胸の白い帯の
 * ような光は出さず、目やハイライトは横から見ても顔から飛び出さない。
 * 輪郭線は落ち着いた紫で全部のパーツにそろえ、体の下側も頭と同じ濃さにする。
 * 装飾は葉と塩漬けの花だけ。装備してもこの姿のまま。
 */
function buildSweetPotatoNPC(options?: { ally?: boolean; hatless?: boolean; lightDirection?: number[]; expression?: string }) {
  const Q = SAKURAMOCHI_QUALITY;
  // 光源は1つだけ。影・光沢・リムライトはすべてこの同じベクトルから計算する (第3弾1)
  const lightDirection = (options && Array.isArray(options.lightDirection) && options.lightDirection.length >= 3)
    ? options.lightDirection : Q.light.direction;
  const g = new THREE.Group();

  // 道明寺の粒感: 色の斑点ではなく、細かい凹凸のバンプで出す。
  // canvasが使えない環境(テスト等)では質感なしで進み、読み込みで落とさない
  const makeMochiGrainTexture = () => {
    try {
      if (typeof document === 'undefined' || !document.createElement) return null;
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = size;
      const ctx2d = canvas.getContext('2d');
      if (!ctx2d || typeof ctx2d.createRadialGradient !== 'function') return null;
      ctx2d.fillStyle = '#808080';
      ctx2d.fillRect(0, 0, size, size);
      let seed = 1234567;
      const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
      for (let i = 0; i < Q.mochi.grainCount; i++) {
        const x = rand() * size, y = rand() * size;
        const rx = 1.6 + rand() * 2.6, ry = 1.1 + rand() * 1.8;
        const light = rand() > 0.5;
        const grad = ctx2d.createRadialGradient(x, y, 0, x, y, rx);
        const a = Q.mochi.grainAlpha * (0.55 + rand() * 0.45);
        grad.addColorStop(0, light ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`);
        grad.addColorStop(1, 'rgba(128,128,128,0)');
        ctx2d.fillStyle = grad;
        ctx2d.save();
        ctx2d.translate(x, y); ctx2d.rotate(rand() * Math.PI); ctx2d.scale(1, ry / rx);
        ctx2d.beginPath(); ctx2d.arc(0, 0, rx, 0, Math.PI * 2); ctx2d.fill();
        ctx2d.restore();
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(Q.mochi.grainRepeat[0], Q.mochi.grainRepeat[1]);
      return tex;
    } catch (e) { return null; }
  };
  const mochiGrain = makeMochiGrainTexture();
  // 淡く落ち着いた桜色。ツヤを抑えて粉っぽいマットにし、白飛びを避ける
  const skin        = new THREE.MeshStandardMaterial({ color: Q.palette.skin, flatShading: false, roughness: Q.mochi.roughness, metalness: 0.0, emissive: Q.palette.skinEmissive, emissiveIntensity: Q.mochi.emissiveIntensity, vertexColors: true, ...(mochiGrain ? { bumpMap: mochiGrain, bumpScale: Q.mochi.grainBumpScale } : {}) });
  const flesh       = new THREE.MeshStandardMaterial({ color: Q.palette.flesh, flatShading: false, roughness: 0.95,  metalness: 0.0, emissive: 0xe8a83e, emissiveIntensity: 0.06 });
  const blush       = new THREE.MeshBasicMaterial({ color: Q.palette.blush, transparent: true, opacity: 0.9 });
  const pouchCloth  = new THREE.MeshStandardMaterial({ color: Q.palette.pouchCloth, flatShading: false, roughness: 1.0,  metalness: 0.0, emissive: 0x4a2c18, emissiveIntensity: 0.05 });
  const pouchClothLight = new THREE.MeshStandardMaterial({ color: Q.palette.pouchClothLight, flatShading: false, roughness: 1.0, metalness: 0.0, emissive: 0x54331c, emissiveIntensity: 0.05 });
  const pouchCord   = new THREE.MeshStandardMaterial({ color: Q.palette.pouchCord, flatShading: false, roughness: 0.95, metalness: 0.0 });
  const embroidery  = new THREE.MeshStandardMaterial({ color: Q.palette.embroidery, flatShading: false, roughness: 0.95,  metalness: 0.0, emissive: 0xe88cae, emissiveIntensity: 0.05 });
  const embroideryCore = new THREE.MeshStandardMaterial({ color: Q.palette.embroideryCore, flatShading: false, roughness: 0.95, metalness: 0.0 });
  const sakuraLeaf  = new THREE.MeshStandardMaterial({ color: Q.palette.sakuraLeaf, flatShading: false, roughness: 0.97, metalness: 0.0, emissive: 0x2f4f36, emissiveIntensity: 0.04, side: THREE.DoubleSide });
  const sakuraVein  = new THREE.MeshStandardMaterial({ color: Q.palette.sakuraVein, flatShading: false, roughness: 0.97, metalness: 0.0, emissive: 0x2c4a32, emissiveIntensity: 0.03 });
  // 塩漬けの花: 少し沈んだ桃色でマットに。縁だけ少し濃くして縮れ感を出す
  const saltedPetal = new THREE.MeshStandardMaterial({ color: Q.palette.saltedPetal, flatShading: false, roughness: 0.96, metalness: 0.0, emissive: 0xb45a76, emissiveIntensity: 0.05, side: THREE.DoubleSide });
  const saltedPetalEdge = new THREE.MeshStandardMaterial({ color: Q.palette.saltedPetalEdge, flatShading: false, roughness: 0.96, metalness: 0.0, emissive: 0x9c4a63, emissiveIntensity: 0.04, side: THREE.DoubleSide });
  const saltedCore  = new THREE.MeshStandardMaterial({ color: Q.palette.saltedCore, flatShading: false, roughness: 0.95, metalness: 0.0 });
  const saltedCalyx = new THREE.MeshStandardMaterial({ color: Q.palette.saltedCalyx, flatShading: false, roughness: 0.97, metalness: 0.0 });
  // 足元のぼかし接地影 (共通部品 createGroundShadow。足元幅の約1.2倍。
  // 上下動には userData.setGroundShadowLift で連動させる)
  const shadowMesh = (typeof createGroundShadow === 'function')
    ? createGroundShadow({ ...Q.shadow, lightDirection })
    : new THREE.Mesh(new THREE.CircleGeometry(Q.shadow.radiusX, 48),
        new THREE.MeshBasicMaterial({ color: Q.shadow.color, transparent: true, opacity: Q.shadow.opacity, depthWrite: false }));
  if (typeof createGroundShadow !== 'function') {
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.set(Q.shadow.x, Q.shadow.y, Q.shadow.z);
    shadowMesh.scale.set(1, Q.shadow.radiusZ / Q.shadow.radiusX, 1);
  }
  g.add(shadowMesh);

  // 輪郭線 (濃い紫。裏面だけ表示する少し大きい複製で、全部のパーツにそろえる。
  // 共通仕上げの自動輪郭と二重にならないよう目印を付ける)
  const outlineMat = new THREE.MeshBasicMaterial({ color: Q.palette.outline, side: THREE.BackSide, depthWrite: true, toneMapped: false });
  // 輪郭線の太さは「拡大率」ではなくワールド単位の目標幅でそろえる。
  // パーツ半径で割って拡大率へ直すので、小さいパーツでも大きいパーツでも
  // 画面上のピクセル幅がそろう。距離補正は updateOutlineForDistance で行う。
  const qualityOutlines: any[] = [];
  const addRoundOutline = (mesh: any, width = Q.outline.outerWidth, mat: any = outlineMat, opts?: any) => {
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    const partRadius = Math.max(0.02, (mesh.geometry.boundingSphere?.radius ?? 0.3)
      * Math.max(Math.abs(mesh.scale.x), Math.abs(mesh.scale.y), Math.abs(mesh.scale.z)));
    const scale = 1 + Math.min(0.35, width / partRadius);
    const outline = new THREE.Mesh(mesh.geometry, mat);
    outline.scale.set(scale, scale, scale);
    outline.userData.characterOutline = true;
    outline.userData.outlineWidth = width;
    outline.renderOrder = -1;
    mesh.userData.skipCharacterPolish = true;
    mesh.add(outline);
    qualityOutlines.push({ mesh: outline, baseScale: scale, width, distanceBoost: opts?.distanceBoost });
    return outline;
  };
  // カメラ距離が変わっても画面上の太さが大きく変わらないよう補正する。
  // 花・腕・スカートは戦闘距離で弱くなるため、近距離は変えずに
  // 遠いときだけ補正を強める (distanceBoost: 第4弾2・3)
  const updateOutlineForDistance = (distance: number) => {
    if (!distance || !Number.isFinite(distance)) return;
    const f = Math.max(Q.outline.minDistanceFactor,
      Math.min(Q.outline.maxDistanceFactor,
        Math.pow(distance / Q.outline.referenceDistance, Q.outline.distanceExponent)));
    // 遠くで輪郭が細くなりすぎない最小値 (仕上げ調整2回目4)。
    // 基準距離のすぐ先で急に太くならないよう、距離に応じてなめらかに効かせる
    const farFloor = distance > Q.outline.referenceDistance
      ? 1 + (Q.outline.minFarFactor - 1)
        * Math.min(1, (distance - Q.outline.referenceDistance) / 1.4)
      : 0;
    qualityOutlines.forEach((o: any) => {
      const ef = Math.max(farFloor, f > 1 ? 1 + (f - 1) * (o.distanceBoost || 1) : f);
      if (o.kind === 'skirt') {
        // スカート輪郭は膨らませた複製なので、幅の倍率を半径比へ直して広げる
        const s = (o.refRadius + o.width * ef) / (o.refRadius + o.width);
        o.mesh.scale.set(s, s, s);
        o.mesh.position.y = 0.2 * (1 - s);
        return;
      }
      const s = 1 + (o.baseScale - 1) * ef;
      o.mesh.scale.set(s, s, s);
    });
  };

  // 1. 体 (頭と胴をひと続きのなめらかな形に。上が大きな頭、真ん中で少しすぼまり、
  //    下は広く開く洋梨型。首の切れ目は作らない)
  // 首のすぼまりを浅くして、首と胸に白い帯のような光の輪を作らない
  const bodyCurve = new THREE.SplineCurve([
    [0.01, 0.05], [0.36, 0.05], [0.52, 0.08], [0.585, 0.15], [0.605, 0.26], [0.585, 0.38],
    [0.53, 0.5], [0.475, 0.6], [0.45, 0.68], [0.44, 0.78], [0.445, 0.9], [0.44, 1.0],
    [0.42, 1.09], [0.37, 1.17], [0.27, 1.24], [0.14, 1.27], [0.01, 1.28],
  ].map(([x, y]) => new THREE.Vector2(x, y)));
  const bodyProfile = bodyCurve.getPoints(72).map((p: any) => new THREE.Vector2(Math.max(0.001, p.x), p.y));
  const bodyGeo = new THREE.LatheGeometry(bodyProfile, 48);
  // 体グラデーション: 下半分の無地感を減らすため、下は少し濃く上は明るくする。
  // あわせて正面中央にほんのわずかな縦の陰を入れ、ふっくらした立体感を出す
  // (第4弾4。顔まわりより目立たせないよう下半分だけに弱く入れる)
  {
    const posAttr = bodyGeo.attributes.position;
    const colors: number[] = [];
    const cs = Q.bodyDetail.centerShade;
    for (let i = 0; i < posAttr.count; i++) {
      const y = posAttr.getY(i);
      const t = Math.max(0, Math.min(1, y / 1.28));
      const from = t < 0.5 ? Q.bodyGradient.bottom : Q.bodyGradient.mid;
      const to = t < 0.5 ? Q.bodyGradient.mid : Q.bodyGradient.top;
      const k = t < 0.5 ? t * 2 : (t - 0.5) * 2;
      const center = Math.exp(-Math.pow(posAttr.getX(i) / cs.width, 2));
      const front = Math.max(0, Math.min(1, posAttr.getZ(i) / 0.25));
      const windowY = Math.max(0, Math.min(1, (cs.topY - y) / 0.18))
        * Math.max(0, Math.min(1, (y - cs.bottomY) / 0.12));
      const shade = 1 - cs.strength * center * front * windowY;
      colors.push(
        (from[0]! + (to[0]! - from[0]!) * k) * shade,
        (from[1]! + (to[1]! - from[1]!) * k) * shade,
        (from[2]! + (to[2]! - from[2]!) * k) * shade,
      );
    }
    bodyGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  const body = new THREE.Mesh(bodyGeo, skin);
  body.scale.set(1, 1, 0.88);
  body.castShadow = true;
  addRoundOutline(body, Q.outline.outerWidth, outlineMat,
    { distanceBoost: Q.outline.bodyDistanceBoost });
  g.add(body);
  // リムライト: 輪郭の内側に明るい縁取り (フレネル)。立体感を出す
  const rimMesh = new THREE.Mesh(bodyGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      rimColor: { value: new THREE.Color(Q.rim.color) },
      rimIntensity: { value: Q.rim.intensity },
      rimPower: { value: Q.rim.power },
      lightDirection: { value: new THREE.Vector3(lightDirection[0], lightDirection[1], lightDirection[2]).normalize() },
      directionalFloor: { value: Q.rim.directionalFloor },
    },
    vertexShader: 'varying vec3 vNormal; varying vec3 vView; varying vec3 vLocalNormal; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vNormal = normalize(normalMatrix * normal); vView = normalize(-mv.xyz); vLocalNormal = normalize(normal); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 rimColor; uniform float rimIntensity; uniform float rimPower; uniform vec3 lightDirection; uniform float directionalFloor; varying vec3 vNormal; varying vec3 vView; varying vec3 vLocalNormal; void main(){ float f = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), rimPower); float facing = directionalFloor + (1.0 - directionalFloor) * max(dot(normalize(vLocalNormal), normalize(lightDirection)), 0.0); gl_FragColor = vec4(rimColor, f * rimIntensity * facing); }',
  }));
  rimMesh.scale.set(Q.rim.scale, Q.rim.scale, 0.88 * Q.rim.scale);
  rimMesh.renderOrder = 2;
  rimMesh.userData.skipCharacterPolish = true;
  rimMesh.userData.isSakuramochiRim = true;
  g.add(rimMesh);
  // 弱いスペキュラ: 光源(左上)側の頭の上にだけ、細長い三日月状に置く。
  // 右ほお周辺には置かない (第2弾1: 第2のほっぺに見える白楕円の除去)
  const specularMat = new THREE.MeshBasicMaterial({
    color: Q.specular.color, transparent: true, opacity: Q.specular.opacity, depthWrite: false,
  });
  const spec = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), specularMat);
  spec.scale.set(Q.specular.width, Q.specular.height, Q.specular.depth);
  spec.position.set(lightDirection[0]! * 0.4, 0.86 + lightDirection[1]! * 0.34, 0.3);
  spec.rotation.set(0.2, lightDirection[0]! < 0 ? -0.35 : 0.35, lightDirection[0]! < 0 ? -0.55 : 0.55);
  spec.renderOrder = 3;
  spec.userData.skipCharacterPolish = true;
  spec.userData.isSakuramochiSpecular = true;
  g.add(spec);

  // 1b. 桜の葉 (大きな葉1枚で下のほうを斜めにふんわり包む。高さは体の
  //     3分の1までで、ピンクの部分を広く見せる。中央と斜めの葉脈、細かい
  //     ギザギザのふち、落ち着いた緑は前の形から引き継ぐ。1枚で全周を
  //     つなぐので背中にすき間は出ない)
  const leafInterp = (prof: any[], v: number) => {
    for (let i = 1; i < prof.length; i++) {
      if (v <= prof[i][0]) {
        const t = (v - prof[i - 1][0]) / (prof[i][0] - prof[i - 1][0]);
        return prof[i - 1][1] + (prof[i][1] - prof[i - 1][1]) * t;
      }
    }
    return prof[prof.length - 1][1];
  };
  // th: 全周の角度(正面は PI/2)、v: 葉の縦位置(0=下、1=上のふち)
  // 上のふちは斜めに回り、正面では左が高く右が低くなる。最高でも y=0.40 で
  // 体の高さ1.28の3分の1(約0.43)より下に収める
  const sakuraLeafPoint = (th: number, v: number, inflate: number, outline: boolean) => {
    const topY = 0.345 - 0.075 * Math.cos(th) + 0.01 * Math.sin(th * 2);
    const tooth = Math.sin(th * Q.skirtEdge.teeth) * 0.5;
    let y = 0.015 + (topY - 0.015) * Math.pow(v, 0.92)
      + Math.pow(v, 16) * tooth * Q.skirtEdge.amplitude;
    // 体のふくらみに沿い、真ん中で少しふんわり外へ膨らむ
    let r = leafInterp([[0, 0.48], [0.25, 0.61], [0.55, 0.645], [0.85, 0.625], [1, 0.6]], v);
    r += inflate + 0.018 * Math.sin(Math.PI * v);
    if (outline) { r += Q.outline.outerWidth; y = 0.2 + (y - 0.2) * 1.06; }
    return new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r * 0.88);
  };
  const makeSakuraLeaf = (mat: any, outline: boolean) => {
    const uSeg = Q.skirtEdge.segments, vSeg = 26;
    const pos: number[] = [], idx: number[] = [];
    for (let j = 0; j <= vSeg; j++) {
      const v = j / vSeg;
      for (let i = 0; i <= uSeg; i++) {
        const th = (i / uSeg) * Math.PI * 2;
        const pt = sakuraLeafPoint(th, v, 0, outline);
        pos.push(pt.x, pt.y, pt.z);
      }
    }
    for (let j = 0; j < vSeg; j++) {
      for (let i = 0; i < uSeg; i++) {
        const a = j * (uSeg + 1) + i, b = a + 1, c = a + uSeg + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.userData.skipCharacterPolish = true;
    if (outline) { mesh.userData.characterOutline = true; mesh.renderOrder = -1; }
    return mesh;
  };
  const sakuraLeafOutline = makeSakuraLeaf(outlineMat, true);
  sakuraLeafOutline.userData.outlineWidth = Q.outline.outerWidth;
  g.add(sakuraLeafOutline);
  // スカート外周の輪郭も距離補正の対象に含める (第4弾3。以前は固定で
  // 戦闘距離で弱くなっていた)
  qualityOutlines.push({
    mesh: sakuraLeafOutline, kind: 'skirt', width: Q.outline.outerWidth,
    refRadius: 0.62, distanceBoost: Q.outline.skirtDistanceBoost, baseScale: 1,
  });
  const sakuraLeafMesh = makeSakuraLeaf(sakuraLeaf, false);
  sakuraLeafMesh.castShadow = true;
  g.add(sakuraLeafMesh);
  // スカートとの境目の帯: 葉の縁の接触影(下ほど濃く上へ消える)と、その上の
  // ごく薄い光の回り込み帯 (第2弾6・第4弾4。斑点は使わない)
  {
    const bodyRadiusAt = (y: number) => leafInterp(
      [[0.05, 0.36], [0.15, 0.585], [0.26, 0.605], [0.38, 0.585], [0.5, 0.53], [0.6, 0.475]], y);
    const makeSkirtBand = (cfg: any, flag: string) => {
      const uSeg = 720, pos: number[] = [], uv: number[] = [], idx: number[] = [];
      for (let j = 0; j <= 8; j++) {
        const v = j / 8;
        for (let i = 0; i <= uSeg; i++) {
          const th = (i / uSeg) * Math.PI * 2;
          const edge = sakuraLeafPoint(th, 1, 0, false);
          const y = edge.y + cfg.startOffset + v * cfg.height;
          const r = bodyRadiusAt(y) + cfg.lift;
          pos.push(Math.cos(th) * r, y, Math.sin(th) * r * 0.88);
          uv.push(i / uSeg, v);
        }
      }
      for (let j = 0; j < 8; j++) for (let i = 0; i < uSeg; i++) {
        const a = j * (uSeg + 1) + i, b = a + 1, c = a + uSeg + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
      const bandGeo = new THREE.BufferGeometry();
      bandGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      bandGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      bandGeo.setIndex(idx);
      bandGeo.computeVertexNormals();
      const band = new THREE.Mesh(bandGeo, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: {
          bandColor: { value: new THREE.Color(cfg.color) },
          bandOpacity: { value: cfg.opacity },
        },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 bandColor; uniform float bandOpacity; varying vec2 vUv; void main(){ float a = bandOpacity * pow(1.0 - vUv.y, 1.6); gl_FragColor = vec4(bandColor, a); }',
      }));
      band.renderOrder = 1;
      band.userData.skipCharacterPolish = true;
      band.userData[flag] = true;
      g.add(band);
      return band;
    };
    makeSkirtBand(Q.contactShadow, 'isSakuramochiContactShadow');
    makeSkirtBand(Q.bodyDetail.skirtLight, 'isSakuramochiSkirtLight');
  }
  // 葉脈 (正面・横・後ろとも、中央の1本から斜めに分かれる形にそろえる。
  // 横と後ろに短い斜め線だけを置くとひっかき傷に見えるため、どの向きでも
  // 中央の葉脈を起点にする)
  // 葉脈はグループにまとめ、スカートが広がるとき一緒に広げる。
  // 別々に置くと広がったスカート表面に埋まって消える (採点91点の最大減点)
  const leafVeinGroup = new THREE.Group();
  leafVeinGroup.userData.isSakuramochiLeafVeins = true;
  g.add(leafVeinGroup);
  const veinTube = (pts: any[], radius: number) => {
    const vein = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, radius, 6, false), sakuraVein);
    vein.userData.skipCharacterPolish = true;
    vein.userData.isSakuramochiLeafVein = true;
    leafVeinGroup.add(vein);
  };
  [Math.PI / 2, 0, -Math.PI / 2, Math.PI].forEach((centerTh: number) => {
    const centerPts: any[] = [];
    for (let i = 0; i <= 12; i++) {
      centerPts.push(sakuraLeafPoint(centerTh, 0.05 + 0.88 * (i / 12), Q.leafVein.centerLift, false));
    }
    veinTube(centerPts, Q.leafVein.centerRadius);
    [0.14, 0.32, 0.5, 0.66].forEach((v0: number) => {
      [-1, 1].forEach((side: number) => {
        const pts: any[] = [];
        for (let i = 0; i <= 8; i++) {
          const t = i / 8;
          pts.push(sakuraLeafPoint(centerTh + side * 0.52 * Math.pow(t, 0.9), v0 + 0.28 * t, Q.leafVein.branchLift, false));
        }
        veinTube(pts, Q.leafVein.branchRadius);
      });
    });
  });

  // 2. 巾着 (肩ひもは付けず、茶色の布の巾着を腰の横に直接付ける。
  //    体の丸みに沿う向きにし、背面を葉と体の表面へ少しめり込ませて固定する。
  //    口は紐で結び、前面に小さな桜の刺しゅうを付ける)
  const pochette = new THREE.Group();
  // 2026/12/13 変更: 巾着だけ1.3倍。大きくなる分だけ少し外へ出し、
  // 体と葉へのめり込みが深くなりすぎないようにする
  pochette.scale.set(1.3, 1.3, 1.3);
  pochette.position.set(0.478, 0.325, 0.358);
  pochette.rotation.y = 0.58;
  pochette.rotation.x = -0.08;
  pochette.rotation.z = -0.04;
  g.add(pochette);
  const pochetteFolds: any[] = [];
  const pochetteCordEnds: any[] = [];
  // 袋本体 (下がふっくらして口へすぼまる回転体を、体に沿うよう平たくする)
  const pouchProfile = [
    [0.001, -0.105], [0.055, -0.1], [0.095, -0.075], [0.112, -0.035],
    [0.11, 0.01], [0.09, 0.045], [0.058, 0.068], [0.046, 0.082],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const bag = new THREE.Mesh(new THREE.LatheGeometry(pouchProfile, 36), pouchCloth);
  bag.scale.set(1.05, 1, 0.58);
  bag.castShadow = true;
  addRoundOutline(bag, Q.outline.innerWidth);
  pochette.add(bag);
  // 口の寄せ布 (紐で絞った上の布が、小さなひだになって開く)
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const fold = new THREE.Mesh(new THREE.SphereGeometry(0.03, 18, 14), pouchClothLight);
    fold.scale.set(0.72, 1.45, 0.5);
    fold.position.set(Math.cos(a) * 0.04, 0.112, Math.sin(a) * 0.026);
    fold.rotation.z = -Math.cos(a) * 0.42;
    fold.rotation.x = Math.sin(a) * 0.42;
    addRoundOutline(fold, Q.outline.innerWidth);
    pochette.add(fold);
    pochetteFolds.push(fold);
  }
  // 口を結ぶ紐 (輪と結び目と、前面に垂れる2本の端)
  const cordRing = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.011, 12, 36), pouchCord);
  cordRing.rotation.x = Math.PI / 2;
  cordRing.scale.set(1.05, 0.62, 1);
  cordRing.position.set(0, 0.082, 0);
  pochette.add(cordRing);
  const cordKnot = new THREE.Mesh(new THREE.SphereGeometry(0.021, 18, 14), pouchCord);
  cordKnot.scale.set(1.15, 0.85, 0.8);
  cordKnot.position.set(0, 0.08, 0.04);
  pochette.add(cordKnot);
  [-1, 1].forEach((side: number) => {
    const cordPts = [
      new THREE.Vector3(side * 0.012, 0.078, 0.045),
      new THREE.Vector3(side * 0.04, 0.045, 0.058),
      new THREE.Vector3(side * 0.048, 0.008, 0.06),
    ];
    const cordEnd = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cordPts), 16, 0.0075, 8, false), pouchCord);
    pochette.add(cordEnd);
    pochetteCordEnds.push(cordEnd);
    const cordTip = new THREE.Mesh(new THREE.SphereGeometry(0.012, 14, 10), pouchCord);
    cordTip.position.set(side * 0.048, 0.004, 0.06);
    pochette.add(cordTip);
    pochetteCordEnds.push(cordTip);
  });
  // 小さな桜の刺しゅう (花びら5枚と中心を、袋の前面に少し浮かせて付ける)
  for (let i = 0; i < 5; i++) {
    const a = Math.PI / 2 + (i / 5) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.019, 18, 14), embroidery);
    petal.scale.set(0.78, 1.18, 0.3);
    petal.position.set(Math.cos(a) * 0.027, -0.028 + Math.sin(a) * 0.027, 0.06);
    petal.rotation.z = a - Math.PI / 2;
    pochette.add(petal);
  }
  const embroideryCenter = new THREE.Mesh(new THREE.SphereGeometry(0.011, 14, 10), embroideryCore);
  embroideryCenter.scale.set(1, 1, 0.45);
  embroideryCenter.position.set(0, -0.028, 0.066);
  pochette.add(embroideryCenter);

  // 3. 足 (黄色く平たい楕円。体の下に半分埋めて、すき間や破片を出さない)
  const makeLeg = (side: number) => {
    const leg = new THREE.Mesh(new THREE.SphereGeometry(0.09, 32, 22), flesh);
    leg.scale.set(1.3, 0.55, 1.15);
    leg.position.set(side * 0.18, 0.04, 0.36);
    addRoundOutline(leg, Q.outline.outerWidth);
    g.add(leg);
    return leg;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  // 3b. 腕 (A案本実装・第4弾1: 先はふっくら丸く、外へ反らず体の側面に沿って
  //     斜め下へ軽く垂らす1部品。体と同じ色で先に別の色は付けない。
  //     肘の位置で少しだけ内側へ曲げ、根元にはごく薄い境界の影を入れて
  //     体に埋まって境目が消えるのを避ける。左右の角度はわずかにずらす。
  //     回転軸は付け根に置くので揺らしても離れない。右腕は巾着より上)
  const armMat = new THREE.MeshStandardMaterial({ color: Q.palette.skin, flatShading: false, roughness: Q.mochi.roughness, metalness: 0.0, emissive: Q.palette.skinEmissive, emissiveIntensity: Q.mochi.emissiveIntensity, ...(mochiGrain ? { bumpMap: mochiGrain, bumpScale: Q.mochi.grainBumpScale } : {}) });
  const makeArm = (side: number) => {
    const tilt = side < 0 ? Q.arm.tiltLeft : Q.arm.tiltRight;
    // 根元の境界の影: 腕の後ろに薄い楕円を置き、腕に隠れた分だけ縁が残る
    const rootShadow = new THREE.Mesh(
      new THREE.SphereGeometry(Q.arm.rootShadow.radius, 24, 18),
      new THREE.MeshBasicMaterial({
        color: Q.arm.rootShadow.color, transparent: true,
        opacity: Q.arm.rootShadow.opacity, depthWrite: false,
      }));
    rootShadow.scale.set(0.5, 1.18, 0.95);
    rootShadow.position.set(side * (Q.arm.rootX - 0.02), Q.arm.rootY - 0.03, Q.arm.z - 0.01);
    rootShadow.rotation.z = side * tilt;
    rootShadow.renderOrder = 1;
    rootShadow.userData.skipCharacterPolish = true;
    rootShadow.userData.isSakuramochiArmRootShadow = true;
    g.add(rootShadow);
    const armGroup = new THREE.Group();
    armGroup.position.set(side * Q.arm.rootX, Q.arm.rootY, Q.arm.z);
    armGroup.rotation.z = side * tilt;
    armGroup.userData.baseRotationZ = side * tilt;
    armGroup.userData.armSide = side;
    // 先(t=0)は球に近い丸みでふっくらさせ、根元(t=1)へ向けて少し細める
    const pts: any[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24; // 0=先(下) 1=根元(上)
      const cap = Q.arm.tipCapRatio;
      const factor = t < cap
        ? Math.sqrt(Math.max(0, 1 - Math.pow((cap - t) / cap, 2)))
        : 1 - 0.16 * ((t - cap) / (1 - cap));
      pts.push(new THREE.Vector2(
        Math.max(0.001, Q.arm.rootRadius * factor),
        -Q.arm.length / 2 + Q.arm.length * t));
    }
    const armGeo = new THREE.LatheGeometry(pts, 28);
    // 肘から先を少しだけ内側(体側)へ曲げる
    {
      const posAttr = armGeo.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        const u = (posAttr.getY(i) + Q.arm.length / 2) / Q.arm.length; // 0=先 1=根元
        const b = Math.max(0, Math.min(1, (0.55 - u) / 0.55));
        const bend = b * b * (3 - 2 * b);
        posAttr.setX(i, posAttr.getX(i) - side * Q.arm.elbowBend * bend);
      }
      armGeo.computeVertexNormals();
    }
    const armMesh = new THREE.Mesh(armGeo, armMat);
    armMesh.scale.set(1, 1, 0.85);
    armMesh.position.y = -Q.arm.length / 2 + 0.04;
    armMesh.castShadow = true;
    armMesh.userData.isSakuramochiArm = true;
    addRoundOutline(armMesh, Q.outline.armWidth, outlineMat,
      { distanceBoost: Q.outline.armDistanceBoost });
    armGroup.add(armMesh);
    g.add(armGroup);
    return armGroup;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // 4. 頭部グループ (すぼまり y=0.74 を軸に、顔と装飾だけを少し傾けられる形。
  //    体そのものはひと続きなので、傾けても首の切れ目は出ない)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, Q.headTilt.pivotY, 0);
  g.add(headGroup);
  // 顔を傾ける唯一の入口。回転だけでなく、目の中心の奥行きが
  // 静止時とそろうよう前後の位置も一緒に補正する。
  // 直接 headGroup.rotation を書くと、後ろへ傾けたときに
  // 目・口・頬・眉が体の中へ食い込んで見えなくなる。
  const setSakuramochiHeadTilt = (rotationX: number, rotationZ: number) => {
    headGroup.rotation.x = rotationX;
    headGroup.rotation.z = rotationZ;
    const eyeY = Q.headTilt.eyeY;
    const eyeZ = Q.headTilt.eyeZ;
    headGroup.position.z = eyeZ - (eyeY * Math.sin(rotationX) + eyeZ * Math.cos(rotationX));
  };

  // ほっぺ (目の下外側。頭に埋まる楕円にして斜めでも輪郭からはみ出さない)
  const cheekMeshes: any[] = [];
  [-0.27, 0.27].forEach(cx => {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.075, 28, 20), blush);
    cheek.userData.isSakuramochiCheek = true;
    cheekMeshes.push(cheek);
    cheek.scale.set(1.25, 0.75, 0.4);
    cheek.position.set(cx, 0.06, 0.292);
    cheek.rotation.y = cx < 0 ? -0.42 : 0.42;
    cheek.rotation.x = 0.3;
    headGroup.add(cheek);
  });

  // 目 (離れて低めに大きく、まつ毛つき) + 閉じ目 (同じ位置・幅のにっこりアーチ)
  // 左右で同じジオメトリを共有し、形・大きさ・輪郭の太さがばらつかないようにする
  const openEyesGroup = new THREE.Group();
  const blinkEyesGroup = new THREE.Group();
  const happyEyesGroup = new THREE.Group();
  // 困り笑いの目: 喜の閉じ目より少し開いた、細めた弓形
  const troubledEyesGroup = new THREE.Group();
  blinkEyesGroup.visible = false;
  happyEyesGroup.visible = false;
  troubledEyesGroup.visible = false;
  headGroup.add(openEyesGroup);
  headGroup.add(blinkEyesGroup);
  headGroup.add(happyEyesGroup);
  headGroup.add(troubledEyesGroup);

  const eyeMat = new THREE.MeshBasicMaterial({ color: Q.palette.eyeDark });
  // 虹彩グラデーション (上が濃い紫、下が明るいピンク。頂点カラーで作る)
  const makeIrisGeometry = () => {
    const geo = new THREE.SphereGeometry(Q.iris.radius, 32, 24);
    const posAttr = geo.attributes.position;
    const colors: number[] = [];
    const top = new THREE.Color(Q.iris.top), mid = new THREE.Color(Q.iris.mid), bottom = new THREE.Color(Q.iris.bottom);
    for (let i = 0; i < posAttr.count; i++) {
      const t = Math.max(0, Math.min(1, posAttr.getY(i) / Q.iris.radius * 0.5 + 0.5)); // 0=下 1=上
      const c = t < 0.5 ? bottom.clone().lerp(mid, t * 2) : mid.clone().lerp(top, (t - 0.5) * 2);
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return geo;
  };
  const irisMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const highlightDistanceMat = new THREE.MeshBasicMaterial({
    color: Q.palette.highlight, transparent: true, opacity: Q.faceDistance.nearHighlightOpacity, toneMapped: false,
  });
  const faceDistanceParts: any[] = [];
  const registerFacePart = (mesh: any, center: any, kind: string, role = '') => {
    faceDistanceParts.push({
      mesh, center: center.clone(), kind, role,
      basePosition: mesh.position.clone(), baseScale: mesh.scale.clone(),
    });
  };
  // 表情ごとの目の変形 (怒=少し細める、驚=見開く、怒のまつ毛跳ね上げ)。
  // 距離補正で上書きされないよう、距離補正側でこの倍率を掛ける。
  // 照れは虹彩と瞳孔だけ斜め下へずらし、ハイライトは目の内側に残す
  let eyeExprScaleX = 1, eyeExprScaleY = 1, lashExprScale = 1;
  let irisExprOffsetX = 0, irisExprOffsetY = 0, tearExprScale = 1;
  let lastFaceDistance = Q.faceDistance.referenceDistance;
  let reapplyFaceDistance = (_distance: number) => {};
  const lashMeshes: any[] = [];
  const tearMeshes: any[] = [];
  const irisGeo = makeIrisGeometry();
  const eyeGeo = new THREE.SphereGeometry(0.098, 32, 24);
  const pupilGeo = new THREE.SphereGeometry(0.034, 20, 16);
  const hlLargeGeo = new THREE.SphereGeometry(Q.eyeHighlight.largeRadius, 20, 16);
  const hlSmallGeo = new THREE.SphereGeometry(Q.eyeHighlight.smallRadius, 16, 12);
  const lashGeo = new THREE.ConeGeometry(0.013, 0.1, 10);
  const blinkArcGeo = new THREE.TorusGeometry(0.07, Q.closedEye.tube, 10, 24, Math.PI);
  const blinkLashGeo = new THREE.ConeGeometry(0.009, Q.closedEye.lashLength, 10);

  [-0.19, 0.19].forEach(ex => {
    const side = ex < 0 ? -1 : 1;
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.scale.set(1, 1.2, 0.42);
    eye.position.set(ex, 0.2, 0.345);
    eye.rotation.y = side * 0.2;
    openEyesGroup.add(eye);
    // 虹彩と瞳孔 (左右とも同じ作りで、正面向きでは完全に対称)
    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.scale.set(1, 1.18, 0.32);
    iris.position.set(ex, 0.2, 0.368);
    iris.rotation.y = side * 0.2;
    iris.userData.isSakuramochiIris = true;
    openEyesGroup.add(iris);
    const pupil = new THREE.Mesh(pupilGeo, eyeMat);
    pupil.scale.set(1, 1.25, 0.3);
    pupil.position.set(ex, 0.2, 0.38);
    pupil.rotation.y = side * 0.2;
    openEyesGroup.add(pupil);
    // ハイライト2点 (仕上げ調整1): 大は左上に小さく目の内側へ完全に収め、
    // 小は反対側の下に置く。左右の目で位置・大きさ・形をそろえる
    const hl1 = new THREE.Mesh(hlLargeGeo, highlightDistanceMat);
    hl1.scale.set(1, 1, 0.35);
    hl1.position.set(ex + Q.eyeHighlight.largeOffset[0]!, 0.2 + Q.eyeHighlight.largeOffset[1]!, 0.345 + Q.eyeHighlight.largeOffset[2]!);
    hl1.userData.isSakuramochiHighlight = 'large';
    openEyesGroup.add(hl1);
    const hl2 = new THREE.Mesh(hlSmallGeo, highlightDistanceMat);
    hl2.scale.set(1, 1, 0.35);
    hl2.position.set(ex + Q.eyeHighlight.smallOffset[0]!, 0.2 + Q.eyeHighlight.smallOffset[1]!, 0.345 + Q.eyeHighlight.smallOffset[2]!);
    hl2.userData.isSakuramochiHighlight = 'small';
    openEyesGroup.add(hl2);
    // 悲の潤み: 虹彩の下側の明るい反射 (悲のときだけ出す)
    const tear = new THREE.Mesh(
      new THREE.SphereGeometry(Q.expression.sad.tearRadius, 20, 14),
      new THREE.MeshBasicMaterial({
        color: Q.expression.sad.tearColor, transparent: true, opacity: Q.expression.sad.tearOpacity, toneMapped: false,
      }));
    tear.scale.set(1.4, 0.45, 0.3);
    tear.position.set(ex + Q.expression.sad.tearOffset[0]!,
      0.2 + Q.expression.sad.tearOffset[1]!, 0.345 + Q.expression.sad.tearOffset[2]!);
    tear.visible = false;
    tear.userData.isSakuramochiTearReflection = true;
    // 悲(開き目)と困り笑い(弓形の目)の両方で出すため、目のグループの外に置く
    headGroup.add(tear);
    tearMeshes.push(tear);
    // まつ毛 (目の外上から斜め上へ1本。怒では跳ね上げを強める)
    const lash = new THREE.Mesh(lashGeo, eyeMat);
    lash.position.set(ex + side * 0.105, 0.315, 0.31);
    lash.rotation.z = side * -1.05;
    lash.rotation.y = side * 0.35;
    lash.userData.isSakuramochiLash = true;
    lash.userData.lashSide = side;
    openEyesGroup.add(lash);
    lashMeshes.push(lash);
    const eyeCenter = new THREE.Vector3(ex, 0.2, 0.345);
    registerFacePart(eye, eyeCenter, 'eyeBall');
    registerFacePart(iris, eyeCenter, 'eyeBall', 'iris');
    registerFacePart(pupil, eyeCenter, 'eyeBall', 'iris');
    registerFacePart(hl1, eyeCenter, 'highlight');
    registerFacePart(hl2, eyeCenter, 'highlight');
    registerFacePart(tear, eyeCenter, 'highlight', 'tear');
    registerFacePart(lash, eyeCenter, 'lash');

    const blinkArc = new THREE.Mesh(blinkArcGeo, eyeMat);
    blinkArc.position.set(ex, 0.185, 0.368);
    blinkArc.rotation.z = Math.PI;
    blinkArc.rotation.y = side * 0.2;
    blinkEyesGroup.add(blinkArc);
    // 閉じ目にも開き目のまつ毛の流れに合わせた小さな跳ねを足す (第2弾5)
    const blinkLash = new THREE.Mesh(blinkLashGeo, eyeMat);
    blinkLash.position.set(ex + side * 0.082, 0.205, 0.353);
    blinkLash.rotation.z = side * -1.05;
    blinkLash.rotation.y = side * 0.35;
    blinkLash.userData.isSakuramochiBlinkLash = true;
    blinkEyesGroup.add(blinkLash);
    const blinkCenter = new THREE.Vector3(ex, 0.2, 0.345);
    registerFacePart(blinkArc, blinkCenter, 'eye');
    registerFacePart(blinkLash, blinkCenter, 'eye');
    // 喜びの目 (にっこりアーチ。まばたき中は閉じ目が優先する)
    const happyArc = new THREE.Mesh(blinkArcGeo, eyeMat);
    happyArc.position.set(ex, 0.185, 0.368);
    happyArc.rotation.y = side * 0.2;
    happyArc.userData.isSakuramochiHappyEye = true;
    happyEyesGroup.add(happyArc);
    const happyLash = new THREE.Mesh(blinkLashGeo, eyeMat);
    happyLash.position.set(ex + side * 0.082, 0.235, 0.353);
    happyLash.rotation.z = side * -1.05;
    happyLash.rotation.y = side * 0.35;
    happyEyesGroup.add(happyLash);
    registerFacePart(happyArc, blinkCenter, 'eye');
    registerFacePart(happyLash, blinkCenter, 'eye');
    // 困り笑いの目: 喜のにっこりアーチを平たく潰し、少し下げて、
    // 下に虹彩の下端がわずかに見える「少し開いた」形にする
    const troubledArc = new THREE.Mesh(blinkArcGeo, eyeMat);
    troubledArc.scale.set(1, Q.expression.troubled.eyeArcScaleY, 1);
    troubledArc.position.set(ex, 0.185 + Q.expression.troubled.eyeArcYOffset, 0.368);
    troubledArc.rotation.y = side * 0.2;
    troubledArc.userData.isSakuramochiTroubledEye = true;
    troubledEyesGroup.add(troubledArc);
    const troubledIris = new THREE.Mesh(irisGeo, irisMat);
    troubledIris.scale.set(0.82, 0.3, 0.3);
    troubledIris.position.set(ex, 0.162, 0.365);
    troubledIris.rotation.y = side * 0.2;
    troubledIris.userData.isSakuramochiTroubledIris = true;
    troubledEyesGroup.add(troubledIris);
    const troubledLash = new THREE.Mesh(blinkLashGeo, eyeMat);
    troubledLash.position.set(ex + side * 0.082, 0.2, 0.353);
    troubledLash.rotation.z = side * -1.25;
    troubledLash.rotation.y = side * 0.35;
    troubledEyesGroup.add(troubledLash);
    registerFacePart(troubledArc, blinkCenter, 'eye');
    registerFacePart(troubledIris, blinkCenter, 'eye');
    registerFacePart(troubledLash, blinkCenter, 'eye');
  });

  // 口と眉の表情差分 (仕上げ調整2): 通常(ω)・喜(開口)・怒(への字)・
  // 悲(下がり口)・驚(小さな丸口)。切り替えは setExpression(name)
  const mouthMat = new THREE.MeshBasicMaterial({ color: Q.palette.mouth });
  const mouthRoot = new THREE.Group();
  mouthRoot.position.set(0, 0.1, 0.398);
  mouthRoot.rotation.x = 0.15;
  headGroup.add(mouthRoot);
  const tubeFrom = (pts: number[][], radius: number, mat: any) => new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(pts.map((pt) => new THREE.Vector3(pt[0]!, pt[1]!, pt[2] || 0))),
      24, radius, 8, false), mat);
  const mouthGroups: any = {};
  {
    const normal = new THREE.Group();
    [-0.043, 0.043].forEach(mx => {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.014, 10, 24, Math.PI), mouthMat);
      arc.position.set(mx, 0, 0);
      arc.rotation.z = Math.PI;
      normal.add(arc);
    });
    mouthGroups.normal = normal;
    const joy = new THREE.Group();
    const joyCfg = Q.expression.joyMouth;
    const open = new THREE.Mesh(new THREE.SphereGeometry(joyCfg.radius, 28, 20),
      new THREE.MeshBasicMaterial({ color: joyCfg.inner }));
    open.scale.set(joyCfg.scale[0], joyCfg.scale[1], joyCfg.scale[2]);
    open.position.set(0, -0.012, 0.004);
    joy.add(open);
    const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.028, 20, 14),
      new THREE.MeshBasicMaterial({ color: joyCfg.tongue }));
    tongue.scale.set(1.15, 0.55, 0.3);
    tongue.position.set(0, -0.032, 0.016);
    joy.add(tongue);
    mouthGroups.joy = joy;
    const angry = new THREE.Group();
    const am = Q.expression.angry;
    angry.add(tubeFrom([[-am.mouthHalfWidth, -0.01], [-0.018, am.mouthHeight * 0.55],
      [0, am.mouthHeight], [0.018, am.mouthHeight * 0.55], [am.mouthHalfWidth, -0.01]],
      Q.expression.mouthTube, mouthMat));
    mouthGroups.angry = angry;
    const sad = new THREE.Group();
    const sadArc = new THREE.Mesh(
      new THREE.TorusGeometry(Q.expression.sad.mouthRadius, Q.expression.mouthTube, 10, 24, Math.PI), mouthMat);
    sadArc.position.set(0, Q.expression.sad.mouthYOffset, 0);
    sad.add(sadArc);
    mouthGroups.sad = sad;
    const surprised = new THREE.Group();
    const oRing = new THREE.Mesh(new THREE.TorusGeometry(0.026, Q.expression.mouthTube, 10, 24), mouthMat);
    surprised.add(oRing);
    const oInner = new THREE.Mesh(new THREE.SphereGeometry(0.024, 20, 14),
      new THREE.MeshBasicMaterial({ color: joyCfg.inner }));
    oInner.scale.set(1, 1, 0.3);
    surprised.add(oInner);
    mouthGroups.surprised = surprised;
    // 照れ: 小さな波線(〜)。両端が少し上がって、悲の下がり口と分ける
    const shy = new THREE.Group();
    const shyCfg = Q.expression.shy;
    const shyPts: number[][] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      shyPts.push([-shyCfg.mouthHalfWidth + shyCfg.mouthHalfWidth * 2 * t,
        Math.sin(t * Math.PI * 2) * shyCfg.mouthWave + Math.abs(t - 0.5) * 0.014]);
    }
    shy.add(tubeFrom(shyPts, Q.expression.mouthTube, mouthMat));
    mouthGroups.shy = shy;
    // 困り笑い: 片端だけ上がる左右非対称の小さな笑い
    const troubled = new THREE.Group();
    const trCfg = Q.expression.troubled;
    troubled.add(tubeFrom([
      [-trCfg.mouthHalfWidth, -0.01], [-0.02, -0.004], [0.012, 0.002],
      [trCfg.mouthHalfWidth * 0.82, trCfg.mouthRise * 0.55],
      [trCfg.mouthHalfWidth, trCfg.mouthRise],
    ], Q.expression.mouthTube, mouthMat));
    mouthGroups.troubled = troubled;
  }
  // 困り笑いの汗のしずく (任意。設定値でON/OFFできる)
  let sweatDrop: any = null;
  if (Q.expression.troubled.sweatDrop) {
    const sweatProfile: any[] = [];
    [[0.001, -0.05], [0.026, -0.038], [0.034, -0.012], [0.026, 0.02], [0.01, 0.048], [0.001, 0.062]]
      .forEach(([x, y]) => sweatProfile.push(new THREE.Vector2(
        x! * (Q.expression.troubled.sweatRadius / 0.032),
        y! * (Q.expression.troubled.sweatRadius / 0.032))));
    sweatDrop = new THREE.Mesh(new THREE.LatheGeometry(sweatProfile, 20),
      new THREE.MeshBasicMaterial({
        color: Q.expression.troubled.sweatColor, transparent: true, opacity: 0.9, toneMapped: false,
      }));
    sweatDrop.position.set(Q.expression.troubled.sweatPosition[0]!,
      Q.expression.troubled.sweatPosition[1]!, Q.expression.troubled.sweatPosition[2]!);
    sweatDrop.rotation.z = -0.25;
    sweatDrop.visible = false;
    sweatDrop.userData.isSakuramochiSweatDrop = true;
    sweatDrop.userData.skipCharacterPolish = true;
    headGroup.add(sweatDrop);
  }
  Object.keys(mouthGroups).forEach((name: string) => {
    mouthGroups[name].visible = name === Q.expression.default;
    mouthGroups[name].userData.isSakuramochiMouth = name;
    mouthRoot.add(mouthGroups[name]);
  });
  const mouth = mouthGroups.normal;
  // 眉 (通常は出さず、感情ごとに形を変える)
  const browGroups: any = {};
  Q.expression.names.forEach((name: string) => {
    const browGroup = new THREE.Group();
    [-0.19, 0.19].forEach(ex => {
      const side = ex < 0 ? -1 : 1;
      let pts: number[][] = [];
      let browYOffset = 0;
      // 悲と怒は眉の傾きの正負を逆にし、絶対値を設定値の角度にそろえる。
      // 照れは悲より浅いゆるいハの字、困り笑いは悲と同じ向きで中間の角度
      const browCfg: any = name === 'sad' ? Q.expression.sad
        : name === 'shy' ? Q.expression.shy
        : name === 'troubled' ? Q.expression.troubled : null;
      const browHalfWidth = browCfg ? browCfg.browHalfWidth : Q.expression.browHalfWidth;
      const browAngleDeg = browCfg ? browCfg.browAngleDeg : Q.expression.browAngleDeg;
      const browDy = browHalfWidth * Math.tan(browAngleDeg * Math.PI / 180);
      if (name === 'joy') pts = [[-0.055, 0], [-0.02, 0.022], [0.02, 0.022], [0.055, 0]];
      if (name === 'angry') {
        pts = [[side * -browHalfWidth, -browDy], [0, 0],
          [side * browHalfWidth, browDy]];
        browYOffset = Q.expression.angry.browYOffset;
      }
      if (browCfg) {
        pts = [[side * -browHalfWidth, browDy], [0, 0],
          [side * browHalfWidth, -browDy]];
        browYOffset = browCfg.browYOffset;
      }
      if (name === 'surprised') pts = [[-0.055, 0.012], [0, 0.034], [0.055, 0.012]];
      if (!pts.length) return;
      const brow = tubeFrom(pts.map((pt) => [ex + pt[0]!,
        Q.expression.browY + browYOffset + pt[1]!, 0.355]),
        Q.expression.browTube, eyeMat);
      brow.userData.isSakuramochiBrow = name;
      // 内側から外側へ向かう傾き (怒は正、悲・照れ・困り笑いは負)。テストと確認用
      brow.userData.browSlopeSign = name === 'angry' ? 1 : browCfg ? -1 : 0;
      brow.userData.browAngleDeg = (name === 'angry' || browCfg)
        ? browAngleDeg : 0;
      browGroup.add(brow);
    });
    browGroup.visible = false;
    browGroups[name] = browGroup;
    headGroup.add(browGroup);
  });
  let blinkState = false;
  let expressionState = Q.expression.default;
  let expressionReturnTimer: any = null;
  const applyFaceState = () => {
    openEyesGroup.visible = !blinkState
      && expressionState !== 'joy' && expressionState !== 'troubled';
    blinkEyesGroup.visible = blinkState;
    happyEyesGroup.visible = !blinkState && expressionState === 'joy';
    troubledEyesGroup.visible = !blinkState && expressionState === 'troubled';
    if (sweatDrop) sweatDrop.visible = expressionState === 'troubled';
    Object.keys(mouthGroups).forEach((name: string) => {
      mouthGroups[name].visible = name === expressionState;
    });
    Object.keys(browGroups).forEach((name: string) => {
      browGroups[name].visible = name === expressionState;
    });
    // 悲と怒の差: 怒は目を少し細めてまつ毛を跳ね上げ、悲は潤みを出して
    // 頬の赤みを弱める。驚は目を見開く (ハイライトが収まる範囲)。
    // 照れは目をやや伏せて虹彩を斜め下へそらし、頬を赤く大きくする。
    // 困り笑いは弓形の目にわずかな潤みを足す
    eyeExprScaleX = expressionState === 'surprised' ? Q.expression.surprised.eyeScale : 1;
    eyeExprScaleY = expressionState === 'angry' ? Q.expression.angry.eyeScaleY
      : expressionState === 'sad' ? Q.expression.sad.eyeScaleY
      : expressionState === 'shy' ? Q.expression.shy.eyeScaleY
      : expressionState === 'surprised' ? Q.expression.surprised.eyeScale : 1;
    irisExprOffsetX = expressionState === 'shy' ? Q.expression.shy.irisOffset[0]! : 0;
    irisExprOffsetY = expressionState === 'shy' ? Q.expression.shy.irisOffset[1]! : 0;
    tearExprScale = expressionState === 'troubled' ? Q.expression.troubled.tearScale : 1;
    lashExprScale = expressionState === 'angry' ? Q.expression.angry.lashScale : 1;
    lashMeshes.forEach((lash: any) => {
      const side = lash.userData.lashSide;
      lash.rotation.z = side * -(expressionState === 'angry'
        ? Q.expression.angry.lashTilt : 1.05);
    });
    tearMeshes.forEach((tear: any) => {
      tear.visible = !blinkState && (expressionState === 'sad' || expressionState === 'troubled');
      if (tear.material) {
        tear.material.opacity = expressionState === 'troubled'
          ? Q.expression.troubled.tearOpacity : Q.expression.sad.tearOpacity;
      }
    });
    blush.opacity = expressionState === 'sad' ? Q.expression.sad.blushOpacity
      : expressionState === 'shy' ? Q.expression.shy.blushOpacity
      : expressionState === 'troubled' ? Q.expression.troubled.blushOpacity
      : Q.expression.normalBlushOpacity;
    blush.color.setHex(expressionState === 'shy'
      ? Q.expression.shy.blushColor : Q.palette.blush);
    cheekMeshes.forEach((cheek: any) => {
      const s = expressionState === 'shy' ? Q.expression.shy.cheekScale : 1;
      cheek.scale.set(1.25 * s, 0.75 * s, 0.4);
    });
    reapplyFaceDistance(lastFaceDistance);
    g.userData.expression = expressionState;
  };
  const clearExpressionReturn = () => {
    if (expressionReturnTimer !== null && typeof clearTimeout === 'function') {
      clearTimeout(expressionReturnTimer);
    }
    expressionReturnTimer = null;
    g.userData.sakuramochiExpressionHoldUntil = 0;
  };
  const setExpression = (name: string) => {
    clearExpressionReturn();
    expressionState = Q.expression.names.includes(name) ? name : Q.expression.default;
    applyFaceState();
    return expressionState;
  };
  // 場面側の入口: 名前で指定し、一定時間後に通常へ戻す。
  // 待機ループや共通の感情処理が上書きしないよう、保持期限も残す
  const setExpressionFor = (name: string, holdMs?: number) => {
    const applied = setExpression(name);
    const hold = (typeof holdMs === 'number' && holdMs > 0)
      ? holdMs : Q.expression.autoReturnMs;
    if (applied !== Q.expression.default && typeof setTimeout === 'function') {
      g.userData.sakuramochiExpressionHoldUntil =
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) + hold;
      const fireReturn = () => {
        // 保持期限が延ばされていたら、残り時間だけ待ち直す(ちらつき防止)
        const remain = (g.userData.sakuramochiExpressionHoldUntil || 0)
          - (typeof performance !== 'undefined' ? performance.now() : Date.now());
        if (remain > 30) { expressionReturnTimer = setTimeout(fireReturn, remain); return; }
        expressionReturnTimer = null;
        g.userData.sakuramochiExpressionHoldUntil = 0;
        expressionState = Q.expression.default;
        applyFaceState();
      };
      expressionReturnTimer = setTimeout(fireReturn, hold);
    }
    return applied;
  };

  // 装飾は葉と塩漬けの花だけ。装備してもこの姿のままにする
  const signatureHead = new THREE.Group();
  signatureHead.userData.isSignatureHeadwear = true;
  headGroup.add(signatureHead);

  // 塩漬けの桜の花 (頭の左上だが少し中央寄りに付け、重心を整える。芽とリボンは外した)。
  // 花びら5枚は少し縮れて内側へ丸まり、中心に雄しべの粒を置く。
  // 待機では体に少し遅れて揺れ、必殺バフや攻撃では少し開く動きで
  // 蕾の開花の役割を引き継ぐ (花びらが外へ広がり、花全体が少し大きくなる)
  const flowerGroup = new THREE.Group();
  flowerGroup.position.set(Q.flower.position[0]!, Q.flower.position[1]!, Q.flower.position[2]!);
  flowerGroup.rotation.set(Q.flower.rotation[0]!, Q.flower.rotation[1]!, Q.flower.rotation[2]!);
  flowerGroup.userData.isSakuramochiSaltedFlower = true;
  signatureHead.add(flowerGroup);
  const flowerPetals: any[] = [];
  for (let i = 0; i < 5; i++) {
    const a = Math.PI / 2 + (i / 5) * Math.PI * 2;
    const petalPivot = new THREE.Group();
    petalPivot.rotation.z = a - Math.PI / 2;
    petalPivot.userData.isSakuramochiFlowerPetalPivot = true;
    petalPivot.userData.baseRotationX = -Q.flower.petalCup;
    petalPivot.rotation.x = -Q.flower.petalCup;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(Q.flower.petalRadius, 28, 20),
      i % 2 === 0 ? saltedPetal : saltedPetalEdge);
    petal.scale.set(Q.flower.petalScale[0], Q.flower.petalScale[1], Q.flower.petalScale[2]);
    petal.position.set(0, Q.flower.petalDistance, 0);
    petal.rotation.y = (i % 2 === 0 ? 1 : -1) * 0.16;
    petal.rotation.z = (i % 2 === 0 ? -1 : 1) * 0.07;
    petal.userData.isSakuramochiSaltedPetal = true;
    petal.castShadow = true;
    addRoundOutline(petal, Q.flower.outlineWidth, outlineMat,
      { distanceBoost: Q.flower.distanceBoost });
    petalPivot.add(petal);
    flowerGroup.add(petalPivot);
    flowerPetals.push(petalPivot);
  }
  const flowerCore = new THREE.Mesh(new THREE.SphereGeometry(Q.flower.coreRadius, 20, 14), saltedCore);
  flowerCore.scale.set(1, 1, 0.55);
  flowerCore.position.set(0, 0, 0.028);
  flowerCore.userData.isSakuramochiFlowerCore = true;
  flowerGroup.add(flowerCore);
  for (let i = 0; i < Q.flower.stamenCount; i++) {
    const a = (i / Q.flower.stamenCount) * Math.PI * 2;
    const stamen = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), saltedCore);
    stamen.position.set(Math.cos(a) * 0.032, Math.sin(a) * 0.032, 0.042);
    stamen.userData.isSakuramochiFlowerStamen = true;
    stamen.userData.skipCharacterPolish = true;
    flowerGroup.add(stamen);
  }
  const flowerCalyx = new THREE.Mesh(new THREE.SphereGeometry(Q.flower.calyxRadius, 20, 14), saltedCalyx);
  flowerCalyx.scale.set(1, 1, 0.5);
  flowerCalyx.position.set(0, 0, -0.035);
  flowerCalyx.userData.isSakuramochiFlowerCalyx = true;
  flowerCalyx.userData.skipCharacterPolish = true;
  flowerGroup.add(flowerCalyx);
  const flowerStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.09, 10), saltedCalyx);
  flowerStem.position.set(0.02, -0.055, -0.05);
  flowerStem.rotation.z = 0.5;
  flowerStem.rotation.x = 0.4;
  flowerStem.userData.skipCharacterPolish = true;
  flowerGroup.add(flowerStem);

  // 戦闘距離での顔補正: 遠いほど目をやや大きく、ハイライトを強く、
  // 虹彩を濃くする。近距離では倍率1で見た目を変えない (第2弾2)
  const updateFaceForDistance = (distance: number) => {
    if (!distance || !Number.isFinite(distance)) return;
    lastFaceDistance = distance;
    const F = Q.faceDistance;
    const t = Math.max(0, Math.min(1,
      (distance - F.referenceDistance) / Math.max(0.001, F.fullDistance - F.referenceDistance)));
    const eyeScale = 1 + (F.maxEyeScale - 1) * t;
    const highlightScale = eyeScale * (1 + (F.maxHighlightScale - 1) * t);
    faceDistanceParts.forEach((part: any) => {
      const f = part.kind === 'highlight' ? highlightScale
        : part.kind === 'lash' ? eyeScale * lashExprScale : eyeScale;
      const offset = part.basePosition.clone().sub(part.center).multiplyScalar(eyeScale);
      // 怒で目を細めたとき、ハイライトだけ虹彩の上に残らないよう
      // 表情の目の潰れにも追従させる (採点91点)
      if (part.kind === 'highlight') { offset.x *= eyeExprScaleX; offset.y *= eyeExprScaleY; }
      // 照れ: 虹彩と瞳孔だけ斜め下へそらす。ハイライトは動かさず
      // 目の内側に収めたままにする
      if (part.role === 'iris') {
        offset.x += irisExprOffsetX * eyeScale;
        offset.y += irisExprOffsetY * eyeScale;
      }
      part.mesh.position.copy(part.center).add(offset);
      part.mesh.scale.copy(part.baseScale).multiplyScalar(
        part.role === 'tear' ? f * tearExprScale : f);
      if (part.kind === 'eyeBall') {
        part.mesh.scale.x *= eyeExprScaleX;
        part.mesh.scale.y *= eyeExprScaleY;
      }
    });
    irisMat.color.setRGB(
      F.nearIrisTint[0]! + (F.farIrisTint[0]! - F.nearIrisTint[0]!) * t,
      F.nearIrisTint[1]! + (F.farIrisTint[1]! - F.nearIrisTint[1]!) * t,
      F.nearIrisTint[2]! + (F.farIrisTint[2]! - F.nearIrisTint[2]!) * t,
    );
    highlightDistanceMat.opacity = F.nearHighlightOpacity
      + (F.farHighlightOpacity - F.nearHighlightOpacity) * t;
  };
  const updatePresentationForDistance = (distance: number) => {
    updateOutlineForDistance(distance);
    updateFaceForDistance(distance);
  };
  reapplyFaceDistance = updateFaceForDistance;

  // userDataへの参照セット (外部からアニメーション・表情制御可能)
  // 2026/12/13 追加: 桜餅専用モーションが体・葉・塩漬けの花・巾着を
  // 基準姿勢から動かせるよう、印とパーツ参照をまとめて渡す。
  // 基準変換はモーション側が初回に控えるので、ここでは参照だけを持つ。
  g.userData.isSakuramochi = true;
  g.userData.sakuramochiParts = {
    body, skirt: sakuraLeafMesh, skirtOutline: sakuraLeafOutline, skirtVeins: leafVeinGroup,
    pochette, headGroup, flowerGroup, armL, armR, legL, legR,
  };
  // 2026/12/14 修正: 一体型のため顔だけの headGroup を公開すると汎用モーションの
  // 独立回転で目・口が胴体に沈んで消える。専用モーションは sakuramochiParts 経由で使う
  g.userData.setSakuramochiHeadTilt = setSakuramochiHeadTilt;
  g.userData.flowerGroup = flowerGroup;
  g.userData.flowerPetals = flowerPetals;
  g.userData.flowerCore = flowerCore;
  g.userData.skirtMesh = sakuraLeafMesh;
  g.userData.leafVeinGroup = leafVeinGroup;
  g.userData.pochette  = pochette;
  g.userData.pochetteParts = { bag, folds: pochetteFolds, cordRing, cordKnot, cordEnds: pochetteCordEnds };
  g.userData.sakuraLeafMesh = sakuraLeafMesh;
  g.userData.sakuraLeafOutline = sakuraLeafOutline;
  g.userData.armL      = armL;
  g.userData.armR      = armR;
  g.userData.lightDirection = lightDirection.slice();
  g.userData.head      = body;
  g.userData.legL      = legL;
  g.userData.legR      = legR;
  g.userData.openEyes  = openEyesGroup;
  g.userData.blinkEyes = blinkEyesGroup;
  g.userData.mouth     = mouth;
  g.userData.mouthRoot = mouthRoot;
  g.userData.setExpression = setExpression;
  g.userData.setExpressionFor = setExpressionFor;
  g.userData.clearSakuramochiExpressionReturn = clearExpressionReturn;
  g.userData.expression = expressionState;
  g.userData.sakuramochiExpressionHoldUntil = 0;
  g.userData.troubledEyes = troubledEyesGroup;
  g.userData.sweatDrop = sweatDrop;
  g.userData.shadow    = shadowMesh;
  g.userData.contactShadow = shadowMesh;
  g.userData.updateOutlineForDistance = updateOutlineForDistance;
  g.userData.updateFaceForDistance = updateFaceForDistance;
  g.userData.updatePresentationForDistance = updatePresentationForDistance;
  g.userData.qualityOutlines = qualityOutlines;
  g.userData.setGroundShadowLift = (lift: number, spread = 1) => {
    if (shadowMesh.userData.setLift) shadowMesh.userData.setLift(lift, spread);
  };
  g.userData.walkPhase = 0;
  // 歩行で遅れて揺れる部品(葉スカート・巾着・塩漬けの花)。
  // 葉は本体・輪郭・葉脈を一緒に揺らさないと葉脈が表面から外れる。
  // 花は signatureHead ではなく flowerGroup 自体を登録する
  // (両方登録すると二重に揺れる)
  g.userData.followLagParts = [sakuraLeafMesh, sakuraLeafOutline, leafVeinGroup, pochette, flowerGroup];
  signatureHead.traverse((o: any) => { o.userData.isSignatureHeadwear = true; });
  // 2026/12/13 追加: 桜餅は装備しても見た目に反映しない。
  // 葉と塩漬けの花を含むもともとの姿のままにする(数値と効果は不変)。
  g.userData.equipmentVisualsDisabled = true;

  // まばたきヘルパー
  g.userData.setBlink = (blink: boolean) => {
    blinkState = !!blink;
    applyFaceState();
  };
  if (options && options.expression) setExpression(options.expression);

  return g;
}

/**
 * イカ商人 (2026/08/02 追加。ダイヤショップの売り子NPC)
 * 2026/08/16 全面リデザイン: 「見た目をもっと奇抜に」の要望を受けて、ネオンカラー2トーン+
 * 蛍光斑点+虹色バンダナ+モノクル+金歯+くるんとしたアンテナ触腕を追加した、
 * 押しの強い露天商らしい派手な見た目に変更。
 * buildSweetPotatoNPC()と同じ「ちび体型」の作り方を踏襲しつつ、イカらしい縦長の外套膜(マント)と
 * ヒレ・触腕で構成する。island.jsのupdateSquidMerchantIdle()がuserData.legL/legRを揺らして使う。
 */
function buildSquidMerchantNPC() {
  const g = new THREE.Group();
  const skin    = new THREE.MeshStandardMaterial({ color: 0xff2fb0, flatShading: true, emissive: 0xff2fb0, emissiveIntensity: 0.12 }); // 外套膜(ネオンピンク)
  const skinDk  = new THREE.MeshStandardMaterial({ color: 0x9a1a80, flatShading: true }); // 触腕(濃いめ)
  const bellyMat = new THREE.MeshStandardMaterial({ color: 0x2ff0e0, flatShading: true, emissive: 0x2ff0e0, emissiveIntensity: 0.12 }); // 腹側(ネオンシアン)
  const spotMat  = new THREE.MeshStandardMaterial({ color: 0xfff23a, flatShading: true, emissive: 0xfff23a, emissiveIntensity: 0.3 }); // 蛍光斑点
  const blush   = new THREE.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.85 });
  const bandanaColors = [0xff4040, 0xffa640, 0xfff240, 0x40ff8a]; // バンダナ(虹色の重ね縞)
  const goldMat  = new THREE.MeshStandardMaterial({ color: 0xffd23a, flatShading: true, metalness: 0.4, roughness: 0.3 });
  const eyeMat       = new THREE.MeshBasicMaterial({ color: 0x2a1a2a });
  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  // 外套膜(イカの胴体+頭を兼ねる、縦長の卵型)
  const mantle = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 14), skin);
  mantle.scale.set(1, 1.25, 0.95);
  mantle.position.y = 0.95;
  mantle.castShadow = true;
  g.add(mantle);

  // 腹側パッチ(ネオンシアンの差し色。奇抜さの土台)
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), bellyMat);
  belly.scale.set(0.75, 1.0, 0.4);
  belly.position.set(0, 0.85, 0.28);
  g.add(belly);

  // 蛍光斑点(発光ドットをランダム風に散らす)
  [[0.22, 1.15, 0.28], [-0.25, 1.05, 0.3], [0.05, 1.28, 0.22], [-0.1, 0.75, 0.34], [0.3, 0.85, 0.2]].forEach(([x, y, z]) => {
    const spot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), spotMat);
    spot.position.set(x, y, z);
    g.add(spot);
  });

  // 三角のヒレ(左右、片方をやや大きく非対称に)
  [-1, 1].forEach(side => {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(side === 1 ? 0.19 : 0.16, 0.34, 4), skin);
    fin.position.set(side * 0.4, 1.15, 0);
    fin.rotation.z = side * 1.1;
    fin.rotation.y = Math.PI / 4;
    g.add(fin);
  });

  // バンダナ(虹色の重ね縞。奇抜さの主役)
  bandanaColors.forEach((hex, i) => {
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.435, 0.435, 0.045, 14, 1, true, -Math.PI * 0.15, Math.PI * 1.3),
      new THREE.MeshStandardMaterial({ color: hex, flatShading: true })
    );
    band.position.set(0, 1.36 - i * 0.05, 0);
    g.add(band);
  });

  // モノクル(片目だけ、金の輪+チェーン)
  const monocleRing = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.014, 8, 16), goldMat);
  monocleRing.position.set(0.16, 1.0, 0.4);
  g.add(monocleRing);
  const monocleChain = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 4), goldMat);
  monocleChain.position.set(0.28, 0.9, 0.36);
  monocleChain.rotation.z = 0.9;
  g.add(monocleChain);

  // 目 (非対称: モノクル側は小さめ、反対はぱっちり大きく)
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), eyeMat);
  eyeL.position.set(-0.17, 1.0, 0.37);
  g.add(eyeL);
  const hlL = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 6), highlightMat);
  hlL.position.set(-0.14, 1.03, 0.45);
  g.add(hlL);
  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), eyeMat);
  eyeR.position.set(0.16, 1.0, 0.39);
  g.add(eyeR);
  const hlR = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), highlightMat);
  hlR.position.set(0.18, 1.02, 0.45);
  g.add(hlR);

  // ほっぺの赤み
  [-0.28, 0.28].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.08, 12), blush);
    cheek.position.set(ex, 0.9, 0.36);
    cheek.rotation.y = ex < 0 ? -0.5 : 0.5;
    g.add(cheek);
  });

  // 口 (ニヤッと大きく、端に金歯を1本)
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.07, 0.014, 6, 10, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x6a3a5a })
  );
  mouth.position.set(0, 0.82, 0.4);
  mouth.rotation.x = Math.PI;
  mouth.rotation.z = 0.15;
  g.add(mouth);
  const goldTooth = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.03, 0.02), goldMat);
  goldTooth.position.set(0.05, 0.79, 0.44);
  g.add(goldTooth);

  // おしゃれアンテナ触腕(頭上でくるんと丸まった、奇抜さのアクセント)
  const antenna = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.02, 8, 12, Math.PI * 1.5), goldMat);
  antenna.position.set(0.1, 1.45, -0.05);
  antenna.rotation.set(0.3, 0.4, 0.5);
  g.add(antenna);

  // 触腕(8本のうち代表6本。正面2本(legL/legR)はアイドルアニメで揺らす用に少し太めに)
  const legL2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 0.5, 6), skinDk);
  legL2.position.set(-0.18, 0.35, 0.08);
  legL2.rotation.z = 0.15;
  g.add(legL2);
  const legR2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 0.5, 6), skinDk);
  legR2.position.set(0.18, 0.35, 0.08);
  legR2.rotation.z = -0.15;
  g.add(legR2);

  // 残りの触腕はネオンカラーを交互にして、さらに奇抜さを強調
  const tentacleColors = [skinDk, bellyMat, skinDk, spotMat];
  [[-0.3, 0.06], [0.3, 0.06], [-0.08, -0.15], [0.08, -0.15]].forEach(([x, z], i) => {
    const tentacle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.02, 0.42, 6), tentacleColors[i]!);
    tentacle.position.set(x!, 0.32, z!);
    tentacle.rotation.z = x! * 0.4;
    g.add(tentacle);
  });

  // 2026/12/19 追加(名前と見た目): 商人の商品記号。ダイヤの袋と値札を前に出す
  const gemBag = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0x7a4a2a, flatShading: true }));
  gemBag.scale.set(1, 0.85, 0.8);
  gemBag.position.set(-0.42, 0.32, 0.3);
  g.add(gemBag);
  [[-0.48, 0.46, 0x7fd0ff], [-0.36, 0.5, 0xff8fb0], [-0.42, 0.56, 0xbfeefc]].forEach(([x, y, hex]) => {
    const gem = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.13, 0.09),
      new THREE.MeshStandardMaterial({ color: hex as number, flatShading: true, metalness: 0.3, roughness: 0.25, emissive: hex as number, emissiveIntensity: 0.25 }));
    gem.position.set(x as number, y as number, 0.34);
    gem.rotation.z = Math.PI / 4;
    g.add(gem);
  });
  const priceTag = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.13, 0.02),
    new THREE.MeshStandardMaterial({ color: 0xfff6e0, flatShading: true }));
  priceTag.position.set(0.42, 0.52, 0.32);
  priceTag.rotation.z = -0.18;
  g.add(priceTag);
  const tagGem = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.085, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x3fb6d8, flatShading: true, emissive: 0x3fb6d8, emissiveIntensity: 0.3 }));
  tagGem.position.set(0.42, 0.52, 0.36);
  tagGem.rotation.z = Math.PI / 4;
  g.add(tagGem);

  g.userData.legL = legL2;
  g.userData.legR = legR2;
  g.userData.isSquidMerchant = true;
  g.userData.walkPhase = 0;

  return g;
}

/**
 * シャッフルさん (2026/08/13 追加。食材合成屋の売り子NPC)
 * 2026/08/16 全面リデザイン: 「見た目をもっと奇抜に」の要望を受けて、鍋の胴をキャンディ縞に、
 * 前掛けを水玉模様に、コック帽を傾けて虹色ポンポンを乗せ、片目ウインクの愛嬌を追加した。
 * buildSweetPotatoNPC()/buildSquidMerchantNPC()と同じ「ちび体型」の作り方を踏襲しつつ、
 * 胴体をずんどう鍋(合成釜)に見立てた円柱にし、大きな木べらを右手に持たせている。
 * 鍋のふちに浮かせた5色の小球は「食材を合成中」のイメージ演出。
 * island.jsのupdateFusionMerchantIdle()がuserData.armR/potLidを揺らして使う。
 */
function buildFusionMerchantNPC() {
  const g = new THREE.Group();
  const potA    = new THREE.MeshStandardMaterial({ color: 0xff5fa8, flatShading: true, metalness: 0.2, roughness: 0.5 }); // 鍋の胴(縞: ピンク)
  const potB    = new THREE.MeshStandardMaterial({ color: 0xfff4e0, flatShading: true, metalness: 0.1, roughness: 0.6 }); // 鍋の胴(縞: 白)
  const potRim  = new THREE.MeshStandardMaterial({ color: 0x8a94a0, flatShading: true }); // 鍋のふち(少し濃いめ)
  const skin    = new THREE.MeshStandardMaterial({ color: 0xf5c98a, flatShading: true }); // 顔・腕(生成り色)
  const blush   = new THREE.MeshBasicMaterial({ color: 0xff9ab0, transparent: true, opacity: 0.85 });
  const apron   = new THREE.MeshStandardMaterial({ color: 0x2ad2c9, flatShading: true }); // 前掛け(奇抜なターコイズ)
  const dotMat  = new THREE.MeshStandardMaterial({ color: 0xfff23a, flatShading: true }); // 前掛けの水玉(ネオンイエロー)
  const spoon   = new THREE.MeshStandardMaterial({ color: 0xc9924e, flatShading: true }); // 木べら
  const eyeMat       = new THREE.MeshBasicMaterial({ color: 0x2a1a2a });
  const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  // 胴体 (ずんどう鍋。薄い輪切りを重ねてキャンディ縞にする)
  const torsoGroup = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.305 - i * 0.001, 0.315 - i * 0.001, 0.08, 14),
      i % 2 === 0 ? potA : potB
    );
    seg.position.y = 0.14 + i * 0.08;
    seg.castShadow = true;
    torsoGroup.add(seg);
  }
  g.add(torsoGroup);

  // 鍋のふち(上部の帯)
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 8, 16), potRim);
  rim.position.y = 0.57; rim.rotation.x = Math.PI / 2;
  g.add(rim);

  // 前掛け(水玉模様。奇抜さのアクセント)
  const apronMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.29, 0.4, 10, 1, true, -Math.PI * 0.4, Math.PI * 0.8),
    apron
  );
  apronMesh.position.set(0, 0.32, 0.04);
  g.add(apronMesh);
  [[-0.16, 0.42, 0.24], [0.14, 0.36, 0.25], [0.0, 0.22, 0.27], [-0.1, 0.14, 0.25]].forEach(([x, y, z]) => {
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.035, 10), dotMat);
    dot.position.set(x!, y!, z!);
    g.add(dot);
  });

  // 合成中の食材イメージ(鍋のふちに浮かせた5色の発光する小球。奇抜さを出すため数を増やした)
  [[0.4, 0xff6f6f], [1.6, 0xffd35a], [2.8, 0x7fd0ff], [4.0, 0xa66fff], [5.2, 0x6fff9a]].forEach(([angle, hex]) => {
    const bit = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 8, 8),
      new THREE.MeshStandardMaterial({ color: hex!, flatShading: true, emissive: hex!, emissiveIntensity: 0.25 })
    );
    bit.position.set(Math.cos(angle!) * 0.32, 0.6, Math.sin(angle!) * 0.32);
    g.add(bit);
  });

  // 短い手足
  const legL = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), skin);
  legL.position.set(-0.14, 0.06, 0.04); g.add(legL);
  const legR = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), skin);
  legR.position.set(0.14, 0.06, 0.04); g.add(legR);

  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.28, 8), skin);
  armL.position.set(-0.33, 0.4, 0); armL.rotation.z = 0.35; armL.castShadow = true;
  g.add(armL);
  const handL = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), skin);
  handL.position.set(0, -0.16, 0);
  armL.add(handL);

  // 右手に木べら(合成屋らしい持ち物)
  const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.28, 8), skin);
  armR.position.set(0.33, 0.4, 0); armR.rotation.z = -0.5; armR.castShadow = true;
  g.add(armR);
  const handR = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), skin);
  handR.position.set(0, -0.16, 0);
  armR.add(handR);
  const spoonHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.32, 6), spoon);
  spoonHandle.position.set(0, -0.32, 0.02);
  spoonHandle.rotation.x = -0.25;
  armR.add(spoonHandle);
  const spoonHead = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), spoon);
  spoonHead.scale.set(1, 0.55, 0.7);
  spoonHead.position.set(0, -0.47, 0.09);
  armR.add(spoonHead);

  // 頭 (ちび体型の主役)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.44, 16, 14), skin);
  head.position.y = 0.94; head.castShadow = true;
  g.add(head);

  // コック帽風のふた(奇抜に傾けて、虹色ポンポンを乗せる)
  const lid = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), potRim);
  lid.position.set(0.03, 1.27, 0);
  lid.rotation.z = 0.28; // 傾いた帽子
  g.add(lid);
  const pompomColors = [0xff5fa8, 0xfff23a, 0x2ad2c9, 0xa66fff];
  const pompoms: any[] = [];
  pompomColors.forEach((hex, i) => {
    const angle = (i / pompomColors.length) * Math.PI * 2;
    const pom = new THREE.Mesh(
      new THREE.SphereGeometry(0.05, 8, 8),
      new THREE.MeshStandardMaterial({ color: hex, flatShading: true })
    );
    pom.position.set(0.03 + Math.cos(angle) * 0.09, 1.48, Math.sin(angle) * 0.09);
    g.add(pom);
    pompoms.push(pom);
  });

  // ほっぺの赤み
  [-0.28, 0.28].forEach(ex => {
    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.085, 12), blush);
    cheek.position.set(ex, 0.87, 0.36);
    cheek.rotation.y = ex < 0 ? -0.55 : 0.55;
    g.add(cheek);
  });

  // 目 (片方はぱっちり、もう片方はウインクで愛嬌をプラス)
  const eyeOpen = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), eyeMat);
  eyeOpen.position.set(-0.16, 0.92, 0.38);
  g.add(eyeOpen);
  const hlOpen = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), highlightMat);
  hlOpen.position.set(-0.136, 0.95, 0.44);
  g.add(hlOpen);
  const eyeWink = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 6, 10, Math.PI), eyeMat);
  eyeWink.position.set(0.16, 0.9, 0.4);
  eyeWink.rotation.z = Math.PI;
  g.add(eyeWink);

  // 口 (元気ににっこり)
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.045, 0.011, 6, 10, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0x8a4a3a })
  );
  mouth.position.set(0, 0.81, 0.4);
  mouth.rotation.x = Math.PI;
  g.add(mouth);

  // 2026/12/19 追加(名前と見た目): シャッフル(混ぜる)の記号として、
  // 前掛けに回転矢印2つを付ける
  [-1, 1].forEach((side) => {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 6, 16, Math.PI * 1.25),
      new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true }));
    arc.position.set(0, 0.34, 0.31);
    arc.rotation.z = side > 0 ? 0.5 : 0.5 + Math.PI;
    g.add(arc);
    const head2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true }));
    const a = side > 0 ? 0.5 + Math.PI * 1.25 : 0.5 + Math.PI * 2.25;
    head2.position.set(Math.cos(a) * 0.11, 0.34 + Math.sin(a) * 0.11, 0.31);
    head2.rotation.z = a - Math.PI / 2 + Math.PI;
    g.add(head2);
  });

  g.userData.legL      = legL;
  g.userData.legR      = legR;
  g.userData.armL      = armL;
  g.userData.armR      = armR;
  g.userData.potLid    = lid;
  g.userData.potPompoms = pompoms; // ふたと一緒に上下させる(隙間が周期的に変わっていた)
  g.userData.isFusionMerchant = true;
  g.userData.walkPhase = 0;

  return g;
}

/**
 * 歩行アニメーション更新 (毎フレーム呼び出す)
 * @param {THREE.Group} group
 * @param {number} dt - デルタ秒
 * @param {boolean} moving - 移動中かどうか
 */
/** 息切れの位相と包絡。実時間位相だと息切れ開始瞬間に傾き・呼吸が跳ぶため、
 * dt積算位相を持ち、開始/終了の0.18秒で包絡を掛ける(振幅・速さは不変)。 */
function updateExhaustionPhase(u: any, dt: number, exhausted: boolean): { phase: number; envelope: number } {
  if (!exhausted) { u._exhaustionWas = false; return { phase: u.exhaustionPhase || 0, envelope: 0 }; }
  if (!u._exhaustionWas) { u.exhaustionPhase = 0; u._exhaustionWas = true; }
  u.exhaustionPhase = (u.exhaustionPhase || 0) + Math.max(0, dt);
  const remaining = Math.max(0, (u.dashExhaustionUntil - performance.now()) / 1000);
  const raw = Math.max(0, Math.min(1, u.exhaustionPhase / 0.18, remaining / 0.18));
  return { phase: u.exhaustionPhase, envelope: raw * raw * (3 - 2 * raw) };
}

/**
 * 食中毒で苦しむモーション(2026/12/16 追加・期限モーション)。
 * 発動の瞬間とティックごとに、主人公がおなかを抱えて震える。
 * 息切れ(dashExhaustion)より強く・速い震えで、数値・判定・移動速度は変えない。
 * 位相はdt積算、入り0.12秒・抜け0.25秒の包絡で開始/終了に跳ばない。
 * reduced-motionでは振幅を0.3倍に抑える(姿勢のうなだれ自体は残す)。
 */
function updateSufferPhase(u: any, dt: number): { phase: number; envelope: number; scale: number } {
  const suffering = typeof u.foodPoisonSufferUntil === 'number'
    && u.foodPoisonSufferUntil > performance.now();
  const scale = (typeof matchMedia !== 'undefined'
    && matchMedia('(prefers-reduced-motion: reduce)').matches) ? 0.3 : 1;
  if (!suffering) { u._sufferWas = false; return { phase: u.sufferPhase || 0, envelope: 0, scale }; }
  if (!u._sufferWas) { u.sufferPhase = 0; u._sufferWas = true; }
  u.sufferPhase = (u.sufferPhase || 0) + Math.max(0, dt);
  const remaining = Math.max(0, (u.foodPoisonSufferUntil - performance.now()) / 1000);
  const raw = Math.max(0, Math.min(1, u.sufferPhase / 0.12, remaining / 0.25));
  return { phase: u.sufferPhase, envelope: raw * raw * (3 - 2 * raw), scale };
}

function triggerFoodPoisonSufferMotion(durationMs: number = 1200): void {
  const target = (window as any).player;
  if (!target?.userData) return;
  target.userData.foodPoisonSufferUntil = performance.now() + Math.max(0, durationMs);
}
if (typeof window !== 'undefined') (window as any).triggerFoodPoisonSufferMotion = triggerFoodPoisonSufferMotion;

/**
 * スライム型の歩行 (2026/12/05 追加): 手足が無いので、体全体の上下動+
 * スカッシュ(ぷにぷに)で歩きを表す。上下動は顔も含めた bodyGroup ごと、
 * スカッシュは体メッシュだけに掛ける(共通基盤の呼吸は group.scale 側を
 * 触るため、子メッシュへの変形とは競合しない)。
 */
/**
 * 歩行位相の進み量 (2026/12/17 修正・ダッシュのかくかく対策)。
 * スライム/ゴーレム/おばけ型は位相が実時間(dt)基準で、ダッシュで
 * 移動だけ1.45倍になっても足運び・弾みが通常速度のままだったため、
 * 滑って見えた。実変位(_walkDisp)基準にし、通常速度4.8m/sでは
 * 従来の dt*rate と一致させる。変位が取れない場面は従来どおり。
 */
function heroWalkPhaseStep(u: any, dt: number, ratePerSec: number): number {
  const disp = typeof u._walkDisp === 'number' ? u._walkDisp : 0;
  if (disp > 0) return disp * ratePerSec / 4.8;
  return Math.max(0, dt) * ratePerSec;
}

function updateSlimeHeroWalk(group: any, dt: number, moving: boolean) {
  const u = group.userData;
  const body = u.slimeBody;
  const bodyGroup = u.slimeBodyGroup;
  if (!body || !bodyGroup) return;
  const BASE_SCALE_Y = 0.85;
  const exhausted = u.dashExhaustionUntil > performance.now();
  const exh = updateExhaustionPhase(u, dt, exhausted);
  if (moving) {
    u.walkPhase = (u.walkPhase || 0) + heroWalkPhaseStep(u, dt, 10);
    const bounce = Math.abs(Math.sin(u.walkPhase));
    const squashAmt = 0.12 + 0.05 * exh.envelope; // 息切れで0.17へ(二値切替にしない)
    body.scale.y = BASE_SCALE_Y * (1 - bounce * squashAmt);
    body.scale.x = 1 + bounce * squashAmt * 0.7;
    body.scale.z = 1 + bounce * squashAmt * 0.7;
    bodyGroup.position.y = bounce * 0.07;
  } else {
    const k = Math.min(1, dt * 10);
    body.scale.y += (BASE_SCALE_Y - body.scale.y) * k;
    body.scale.x += (1 - body.scale.x) * k;
    body.scale.z += (1 - body.scale.z) * k;
    bodyGroup.position.y += (0 - bodyGroup.position.y) * k;
  }
  if (exhausted) {
    group.rotation.z = Math.sin(exh.phase * 9) * 0.025 * exh.envelope;
  } else {
    group.rotation.z *= Math.exp(-9.7 * Math.max(0, dt)); // 息切れ終了後に傾きを残さない
  }
  const suffer = updateSufferPhase(u, dt);
  if (suffer.envelope > 0) {
    // 手足が無いので、潰れて沈み、細かく震えることで苦しさを表す
    group.rotation.z = Math.sin(suffer.phase * 17) * 0.05 * suffer.envelope * suffer.scale;
    body.scale.y *= (1 - 0.1 * suffer.envelope);
    bodyGroup.position.y -= 0.03 * suffer.envelope;
  }
}

/**
 * ゴーレム型の歩行 (2026/12/06 追加: Phase 2): 脚が無いので、重い上下動
 * (踏みしめるたびに体が沈む)+わずかな前傾と、太い腕のゆっくりした振りで
 * 重さを表す。腕は肩支点のグループなので rotation.x で振れる。
 */
function updateGolemHeroWalk(group: any, dt: number, moving: boolean) {
  const u = group.userData;
  const bodyGroup = u.golemBodyGroup;
  if (!bodyGroup) return;
  const exhausted = u.dashExhaustionUntil > performance.now();
  const exh = updateExhaustionPhase(u, dt, exhausted);
  const k = Math.min(1, dt * 8);
  if (moving) {
    u.walkPhase = (u.walkPhase || 0) + heroWalkPhaseStep(u, dt, 6.2); // スライム(10)より遅く、重く
    const stomp = Math.abs(Math.sin(u.walkPhase));
    bodyGroup.position.y = -stomp * 0.04;
    bodyGroup.rotation.x = 0.055 + stomp * 0.015; // わずかな前傾
    if (u.armL) u.armL.rotation.x = Math.sin(u.walkPhase) * 0.3;
    if (u.armR) u.armR.rotation.x = -Math.sin(u.walkPhase) * 0.3;
  } else {
    bodyGroup.position.y += (0 - bodyGroup.position.y) * k;
    bodyGroup.rotation.x += (0 - bodyGroup.rotation.x) * k;
    if (u.armL) u.armL.rotation.x += (0 - u.armL.rotation.x) * k;
    if (u.armR) u.armR.rotation.x += (0 - u.armR.rotation.x) * k;
  }
  if (exhausted) {
    group.rotation.z = Math.sin(exh.phase * 9) * 0.02 * exh.envelope;
    if (u.armL) u.armL.rotation.x = u.armL.rotation.x * (1 - exh.envelope) + 0.28 * exh.envelope;
    if (u.armR) u.armR.rotation.x = u.armR.rotation.x * (1 - exh.envelope) + 0.28 * exh.envelope;
  } else {
    group.rotation.z *= Math.exp(-9.7 * Math.max(0, dt));
  }
  const suffer = updateSufferPhase(u, dt);
  if (suffer.envelope > 0) {
    group.rotation.z = Math.sin(suffer.phase * 15) * 0.04 * suffer.envelope * suffer.scale;
    bodyGroup.rotation.x += 0.16 * suffer.envelope;
    if (u.armL) u.armL.rotation.x = u.armL.rotation.x * (1 - suffer.envelope) + 0.55 * suffer.envelope;
    if (u.armR) u.armR.rotation.x = u.armR.rotation.x * (1 - suffer.envelope) + 0.55 * suffer.envelope;
  }
}

/**
 * おばけ型の歩行 (2026/12/06 追加: Phase 3): 脚が無く浮いているので、
 * 常時ふわりと浮き沈みし、移動中は上下動が少し大きくなって体がわずかに
 * 傾く。腕は元モデルの「ゆらゆら揺れる腕」の作法で、rotation.z を
 * 基準角度(∓0.5)のまわりに小さく揺らす。
 */
function updateGhostHeroWalk(group: any, dt: number, moving: boolean) {
  const u = group.userData;
  const bodyGroup = u.ghostBodyGroup;
  if (!bodyGroup) return;
  const base = typeof u.ghostFloatBase === 'number' ? u.ghostFloatBase : 0.14;
  // 浮遊位相はdt積算で持つ。実時間位相だと更新が止まって再開した瞬間や
  // モデル作り直しの直後に浮き沈み・腕の揺れが跳んでいた(振幅・速さは不変)。
  u.ghostFloatPhase = (u.ghostFloatPhase || 0) + Math.max(0, dt) * 1.6;
  const t = u.ghostFloatPhase;
  const floatY = Math.sin(t * 1.7) * 0.04;
  if (moving) {
    u.walkPhase = (u.walkPhase || 0) + heroWalkPhaseStep(u, dt, 7);
    bodyGroup.position.y = base + floatY + Math.abs(Math.sin(u.walkPhase)) * 0.035;
    bodyGroup.rotation.z = Math.sin(u.walkPhase * 0.5) * 0.035;
  } else {
    bodyGroup.position.y = base + floatY;
    bodyGroup.rotation.z = Math.sin(t * 1.3) * 0.02;
  }
  const sway = Math.sin(t * 2.2) * 0.13;
  if (u.armL) u.armL.rotation.z = 0.5 + sway;
  if (u.armR) u.armR.rotation.z = -0.5 + sway;
  const exhausted = u.dashExhaustionUntil > performance.now();
  const exh = updateExhaustionPhase(u, dt, exhausted);
  if (exhausted) {
    // 疲れると少し沈む。開始/終了で跳ばないよう通常の浮遊位置から包絡で寄せる
    const exhaustedY = base - 0.05 + Math.sin(t * 1.7) * 0.02;
    bodyGroup.position.y = bodyGroup.position.y * (1 - exh.envelope) + exhaustedY * exh.envelope;
  }
  const suffer = updateSufferPhase(u, dt);
  if (suffer.envelope > 0) {
    // 浮遊が落ちて、細かく震える
    bodyGroup.position.y -= 0.1 * suffer.envelope;
    bodyGroup.rotation.z += Math.sin(suffer.phase * 16) * 0.05 * suffer.envelope * suffer.scale;
  }
}

function updateWalkAnimation(group: any, dt: number, moving: boolean) {
  if (group?.userData?.fieldHealMotionUntil > performance.now()) return;
  // 実変位で歩行を決める。壁押しで止まっているのに足だけ動く、速度が変わる
  // 場所で足運びが合わない、を防ぐ。ワープ級の跳びは上限で切る
  if (group && group.position) {
    const gu = group.userData || (group.userData = {});
    const lastX = typeof gu._walkLastX === 'number' ? gu._walkLastX : group.position.x;
    const lastZ = typeof gu._walkLastZ === 'number' ? gu._walkLastZ : group.position.z;
    gu._walkDisp = Math.min(0.5, Math.hypot(group.position.x - lastX, group.position.z - lastZ));
    gu._walkLastX = group.position.x;
    gu._walkLastZ = group.position.z;
    if (moving && gu._walkDisp < 0.0008) moving = false;
  }
  // 2026/12/05 追加: スライム型は手足が無いので、専用の上下動+スカッシュで歩く
  if (group && group.userData && group.userData.heroForm === 'slime') {
    updateSlimeHeroWalk(group, dt, moving);
    return;
  }
  // 2026/12/06 追加: ゴーレム型は重い上下動+腕の振り、おばけ型は浮遊の上下動で歩く
  if (group && group.userData && group.userData.heroForm === 'golem') {
    updateGolemHeroWalk(group, dt, moving);
    return;
  }
  if (group && group.userData && group.userData.heroForm === 'ghost') {
    updateGhostHeroWalk(group, dt, moving);
    return;
  }
  // 2026/11/12 追加: 3Dモデルの主人公は、歩く/待機の動きを切り替えるだけ(手足は動きのデータが動かす)
  if (group && group.userData && group.userData.isBlockyHero) {
    if (typeof window.playBlockyHeroClip === 'function') window.playBlockyHeroClip(group, moving ? 'walk' : 'idle', { loop: true });
    // 2026/12/17 修正(ダッシュのかくかく対策): 歩行クリップの再生速度が
    // 常に1倍で、ダッシュ(1.45倍)では足が地面を滑って見えた。実速度に
    // 合わせて再生速度をなめらかに寄せる(通常速度4.8m/sで1倍、待機は1倍)。
    {
      const bu = group.userData;
      const disp = typeof bu._walkDisp === 'number' ? bu._walkDisp : 0;
      const actualSpeed = (moving && dt > 0) ? disp / dt : 0;
      const targetScale = moving ? Math.max(0.75, Math.min(1.55, actualSpeed / 4.8)) : 1;
      const prevScale = typeof bu._walkClipScale === 'number' ? bu._walkClipScale : 1;
      const nextScale = prevScale + (targetScale - prevScale) * (1 - Math.exp(-10 * Math.max(0, dt)));
      bu._walkClipScale = nextScale;
      if (bu.blockyCurrent) bu.blockyCurrent.timeScale = nextScale;
    }
    // 2026/12/15 夜間点検: 島(0.66)・フィールド(0.72)の縮小スケールでも
    // 息切れ中に y だけ1へ伸びて縦長になっていた。基準スケールを保つ。
    const baseScaleY = (typeof group.userData.baseScale === 'number' && group.userData.baseScale > 0)
      ? group.userData.baseScale : (group.scale.x || 1);
    const blockyExhausted = group.userData.dashExhaustionUntil > performance.now();
    const blockyExh = updateExhaustionPhase(group.userData, dt, blockyExhausted);
    if (blockyExhausted) {
      const t = blockyExh.phase * 12; // 旧 performance.now()*0.012 と同じ速さ
      group.rotation.z = Math.sin(t) * 0.035 * blockyExh.envelope;
      group.scale.y = baseScaleY * (1 + Math.sin(t * 1.35) * 0.025 * blockyExh.envelope);
    } else {
      group.rotation.z *= Math.exp(-9.7 * Math.max(0, dt)); // 60fpsで従来の0.85倍と一致
      group.scale.y = baseScaleY;
    }
    const suffer = updateSufferPhase(group.userData, dt);
    if (suffer.envelope > 0) {
      // 前かがみに潰れて震える(歩行クリップ自体は止めない)
      group.rotation.z = Math.sin(suffer.phase * 17) * 0.055 * suffer.envelope * suffer.scale;
      group.rotation.x = 0.13 * suffer.envelope;
      group.scale.y = baseScaleY * (1 - 0.07 * suffer.envelope);
    } else {
      group.rotation.x *= Math.exp(-9.7 * Math.max(0, dt)); // 苦しみ終了後に前傾を残さない
    }
    return;
  }
  if (!group || !group.userData.legL) return;
  const u = group.userData;
  const exhausted = u.dashExhaustionUntil > performance.now();
  if (moving) {
    u.walkPhase += (typeof u._walkDisp === 'number' && u._walkDisp > 0 ? u._walkDisp * 1.875 : dt * 9); // 通常速度4.8で従来のdt*9と一致
    const swing = Math.sin(u.walkPhase) * 0.55;
    u.legL.rotation.x =  swing;
    u.legR.rotation.x = -swing;
    u.armL.rotation.x = -swing * 0.8;
    u.armR.rotation.x =  swing * 0.8;
  } else {
    // 2026/12/15 夜間点検: 停止時の手足の戻りが毎フレーム定数倍で
    // フレームレート依存だった。60fpsで従来の0.8倍と一致する指数減衰にする。
    const decay = Math.exp(-13.4 * Math.max(0, dt));
    u.legL.rotation.x *= decay;
    u.legR.rotation.x *= decay;
    u.armL.rotation.x *= decay;
    u.armR.rotation.x *= decay;
  }
  const exh = updateExhaustionPhase(u, dt, exhausted);
  if (exhausted) {
    const breath = Math.sin(exh.phase * 12) * 0.18; // 旧 performance.now()*0.012 と同じ速さ
    u.armL.rotation.x = u.armL.rotation.x * (1 - exh.envelope) + (-0.15 + breath) * exh.envelope;
    u.armR.rotation.x = u.armR.rotation.x * (1 - exh.envelope) + (-0.15 - breath) * exh.envelope;
    if (u.headGroup) u.headGroup.rotation.x = u.headGroup.rotation.x * (1 - exh.envelope) + (0.12 + Math.abs(breath) * 0.18) * exh.envelope;
    group.rotation.z = Math.sin(exh.phase * 9) * 0.025 * exh.envelope;
  } else {
    if (u.headGroup) u.headGroup.rotation.x *= Math.exp(-13.4 * Math.max(0, dt)); // 息切れ終了後に頭の下向き傾きを残さない(60fpsで従来の0.8倍)
    group.rotation.z *= Math.exp(-9.7 * Math.max(0, dt));
  }
  const suffer = updateSufferPhase(u, dt);
  if (suffer.envelope > 0) {
    // 両手をおなかへ寄せ、頭を下げて震える
    const tremble = Math.sin(suffer.phase * 17) * 0.04 * suffer.envelope * suffer.scale;
    u.armL.rotation.x = u.armL.rotation.x * (1 - suffer.envelope) + (-0.62 + tremble) * suffer.envelope;
    u.armR.rotation.x = u.armR.rotation.x * (1 - suffer.envelope) + (-0.62 - tremble) * suffer.envelope;
    if (u.headGroup) u.headGroup.rotation.x = u.headGroup.rotation.x * (1 - suffer.envelope) + 0.38 * suffer.envelope;
    group.rotation.z = Math.sin(suffer.phase * 15) * 0.05 * suffer.envelope * suffer.scale;
  }
}

function triggerDashExhaustion(group?: any): void {
  const target = group || (window as any).player || (window as any).islandPlayer;
  if (!target?.userData) return;
  target.userData.dashExhaustionUntil = performance.now() + 1400;
}
if (typeof window !== 'undefined') window.triggerDashExhaustion = triggerDashExhaustion;

/** 宝箱操作用: 右手を伸ばす短い演出。金箱/証箱ではカメラを向いて大きくジャンプして喜ぶ。 */
function playChestOpenAnimation(chest: any, special: boolean): void {
  const player = (window as any).player;
  if (!player?.userData) return;
  if (!special && !player.userData.armR) return;
  // 2026/11/12 追加: 3Dモデルの主人公は、手を伸ばす動き(interact-right)も流す
  if (player.userData.isBlockyHero && typeof window.playBlockyHeroClip === 'function') window.playBlockyHeroClip(player, 'interact-right');
  const u = player.userData;
  if (u.chestOpenAnim?.rewardMesh?.parent) u.chestOpenAnim.rewardMesh.parent.remove(u.chestOpenAnim.rewardMesh);
  const currentY = player.rotation.y || 0;
  const targetY = special
    ? currentY + Math.PI
    : Math.atan2(chest.mesh.position.x - player.position.x, chest.mesh.position.z - player.position.z);
  // お宝は宝箱の上に浮かぶショーケース側で見せるため、手元には二重に出さない
  const rewardMesh: any = null;
  u.chestOpenAnim = {
    start: performance.now(), duration: special ? 1850 : 720,
    special, baseY: currentY, targetY,
    baseArmX: u.armR ? u.armR.rotation.x : 0,
    baseArmZ: u.armR ? u.armR.rotation.z : 0,
    rewardMesh,
    // 2026/12/06 追加: 金の宝箱・ボス報酬箱では「喜びモーション」にする。
    // ためてから1回大きくジャンプし、頂点で両腕を上げる (電波人間の動画が手本)。
    // 実際の動きは models-common.ts の chestOpenAnim 更新側で付ける。
    joy: special,
    basePosY: player.position.y,
    baseArmLX: u.armL ? u.armL.rotation.x : 0,
    baseArmLZ: u.armL ? u.armL.rotation.z : 0,
    baseLegLX: u.legL ? u.legL.rotation.x : 0,
    baseLegRX: u.legR ? u.legR.rotation.x : 0,
    baseHeadX: u.headGroup ? u.headGroup.rotation.x : 0,
    // 3Dモデルの主人公は、動きのデータが腕を上書きしないよう一時停止する (勝利ポーズと同じ作法)
    prevBlockyMixerPaused: u.blockyMixerPaused,
  };
  if (special) {
    if (u.isBlockyHero) u.blockyMixerPaused = true;
    if (typeof window.setCharacterEmotion === 'function') window.setCharacterEmotion(player, 'happy', 1900);
  }
}
if (typeof window !== 'undefined') window.playChestOpenAnimation = playChestOpenAnimation;

/** 報酬名は宝箱の上に浮かぶお宝のラベルへ出す (手元には二重に出さない)。 */
function setChestRewardShowcase(icon: string, name: string): void {
  if (!name) return;
  if (typeof (window as any).attachChestShowcaseLabel === 'function') {
    (window as any).attachChestShowcaseLabel(icon, name);
  }
}
if (typeof window !== 'undefined') window.setChestRewardShowcase = setChestRewardShowcase;
