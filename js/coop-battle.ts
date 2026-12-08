/* =========================================================
   coop-battle.ts — 協力ボスバトル（フェーズ5）
   部屋コードで2〜4人。ホストがターンを解決し、全員へ結果を配る。
   1人挑戦（パーティ戦）も同じエンジンで動く。
========================================================= */

// ---- ボス定義 ----

interface CoopBossDef {
  key: string;
  name: string;
  element: string;
  hpPerCombatant: number;
  atk: number;
  speed: number;
  gimmicks: string[]; // charge | summon | weakness | shield | focus | phase2
  coins: number;
  miniName: string;
  build: () => any;
}

function coopMat(color: number, roughness = 0.55): any {
  return new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });
}

function coopAddEyes(g: any, y: number, spread: number, z: number, angry = false): void {
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a });
  [-spread, spread].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), eyeMat);
    eye.position.set(ex, y, z);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), pupilMat);
    pupil.position.set(ex, y + (angry ? -0.02 : 0.01), z + 0.06);
    g.add(eye, pupil);
    if (angry) {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.03), pupilMat);
      brow.position.set(ex, y + 0.13, z + 0.05);
      brow.rotation.z = ex < 0 ? -0.5 : 0.5;
      g.add(brow);
    }
  });
}

function buildCoopPudding(): any {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.0, 0.9, 18), coopMat(0xf7d774, 0.35));
  body.position.y = 0.45; body.castShadow = true;
  const caramel = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.8, 0.18, 18), coopMat(0xb96a25, 0.25));
  caramel.position.y = 0.95; caramel.castShadow = true;
  const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), coopMat(0xd6304a, 0.2));
  cherry.position.y = 1.18; cherry.castShadow = true;
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.35, 0.08, 20), coopMat(0xf2f2f2, 0.3));
  plate.position.y = 0.04;
  g.add(body, caramel, cherry, plate);
  coopAddEyes(g, 0.55, 0.3, 0.82, true);
  return g;
}

function buildCoopSushiChef(): any {
  const g = new THREE.Group();
  const rice = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 0.9), coopMat(0xf8f4e8, 0.6));
  rice.position.y = 0.4; rice.castShadow = true;
  const nori = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.25, 0.94), coopMat(0x1e2a22, 0.5));
  nori.position.y = 0.62;
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.5, 12), coopMat(0xffffff, 0.4));
  hat.position.y = 1.1; hat.castShadow = true;
  const hatTop = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8), coopMat(0xffffff, 0.4));
  hatTop.position.y = 1.38; hatTop.scale.y = 0.6;
  g.add(rice, nori, hat, hatTop);
  const moldMat = coopMat(0x4a7c3f, 0.8);
  [[-0.35, 0.55, 0.46], [0.3, 0.3, 0.46], [0.05, 0.75, 0.46], [-0.5, 0.2, 0.2]].forEach(([x, y, z]) => {
    const spot = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), moldMat);
    spot.position.set(x, y, z);
    spot.scale.z = 0.4;
    g.add(spot);
  });
  coopAddEyes(g, 0.42, 0.22, 0.46, true);
  return g;
}

function buildCoopFridgeGod(): any {
  const g = new THREE.Group();
  const bodyMat = coopMat(0xdfe9ee, 0.3);
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.9, 0.9), bodyMat);
  body.position.y = 0.95; body.castShadow = true;
  const doorLine = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.05, 0.92), coopMat(0x9fb4c0, 0.4));
  doorLine.position.y = 1.35;
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.08), coopMat(0x7d94a6, 0.35));
  handle.position.set(0.48, 1.1, 0.5);
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x7fe3ff });
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.03), glowMat);
  mouth.position.set(0, 0.55, 0.47);
  g.add(body, doorLine, handle, mouth);
  [-0.25, 0.25].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), glowMat);
    eye.position.set(ex, 1.6, 0.46);
    g.add(eye);
  });
  [-0.75, 0.75].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.8, 0.18), bodyMat);
    arm.position.set(ax, 1.0, 0);
    arm.rotation.z = ax < 0 ? 0.35 : -0.35;
    arm.castShadow = true;
    g.add(arm);
  });
  return g;
}

function buildCoopMoldEmperor(): any {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.95, 16, 12), coopMat(0x3d5a34, 0.7));
  body.position.y = 0.85; body.scale.y = 1.1; body.castShadow = true;
  const cape = new THREE.Mesh(new THREE.ConeGeometry(1.15, 1.5, 12, 1, true), coopMat(0x5a2a4a, 0.6));
  cape.position.set(0, 0.75, -0.35);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffd700, metalness: 0.8, roughness: 0.25, flatShading: true });
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.25, 8), crownMat);
  crown.position.y = 1.95; crown.castShadow = true;
  g.add(body, cape, crown);
  for (let i = 0; i < 5; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 5), crownMat);
    const angle = (i / 5) * Math.PI * 2;
    spike.position.set(Math.cos(angle) * 0.36, 2.2, Math.sin(angle) * 0.36);
    g.add(spike);
  }
  const moldMat = coopMat(0x7fae5a, 0.85);
  [[-0.5, 1.2, 0.7], [0.45, 0.6, 0.8], [0.1, 1.55, 0.65]].forEach(([x, y, z]) => {
    const spot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), moldMat);
    spot.position.set(x, y, z);
    spot.scale.z = 0.4;
    g.add(spot);
  });
  coopAddEyes(g, 1.15, 0.32, 0.85, true);
  return g;
}

const COOP_BOSSES: CoopBossDef[] = [
  { key: 'easy', name: 'でかプリン', element: 'light', hpPerCombatant: 800, atk: 50, speed: 16, gimmicks: ['charge'], coins: 300, miniName: 'ちびプリン', build: buildCoopPudding },
  { key: 'normal', name: 'カビ寿司職人', element: 'dark', hpPerCombatant: 1200, atk: 70, speed: 18, gimmicks: ['summon', 'weakness'], coins: 600, miniName: 'カビ寿司', build: buildCoopSushiChef },
  { key: 'hard', name: 'れいぞうこの魔神', element: 'water', hpPerCombatant: 1600, atk: 90, speed: 17, gimmicks: ['shield', 'weakness', 'charge'], coins: 1000, miniName: 'れいぞうこミニ', build: buildCoopFridgeGod },
  { key: 'strongest', name: 'カビの皇帝', element: 'dark', hpPerCombatant: 2200, atk: 115, speed: 19, gimmicks: ['charge', 'summon', 'weakness', 'focus', 'phase2'], coins: 2000, miniName: 'カビの王子', build: buildCoopMoldEmperor },
];

const COOP_MINI_TYPES: Record<string, any> = {
  'ちびプリン': { name: 'ちびプリン', element: 'light', color: 0xf7d774, captureBaseHp: 90,
    skillProfile: { role: 'heal', name: 'プリンぷるぷる', healPct: 0.35, target: 'single', targetKind: 'alive', mpCost: 8, effectElement: 'light', motion: 'heal', desc: '選んだ みかた1人を 回復する' },
    build: () => { const g = buildCoopPudding(); g.scale.set(0.55, 0.55, 0.55); return g; } },
  'カビ寿司': { name: 'カビ寿司', element: 'dark', color: 0x4a7c3f, captureBaseHp: 110,
    skillProfile: { role: 'debuff', name: 'カビまみれ', atkDebuffMult: 0.7, debuffTurns: 2, hitRate: 0.9, target: 'single', mpCost: 8, effectElement: 'dark', motion: 'debuff', desc: '敵1体の こうげき力を 下げる' },
    build: () => { const g = buildCoopSushiChef(); g.scale.set(0.55, 0.55, 0.55); return g; } },
  'れいぞうこミニ': { name: 'れいぞうこミニ', element: 'water', color: 0xdfe9ee, captureBaseHp: 130,
    skillProfile: { role: 'buff', name: 'ひえひえバリア', defBuffMult: 0.65, buffTurns: 3, target: 'all', mpCost: 10, effectElement: 'water', motion: 'buff', desc: 'みかた全員を 3ターン守る' },
    build: () => { const g = buildCoopFridgeGod(); g.scale.set(0.5, 0.5, 0.5); return g; } },
  'カビの王子': { name: 'カビの王子', element: 'dark', color: 0x3d5a34, captureBaseHp: 160,
    skillProfile: { role: 'attack', name: 'カビの王剣', dmgMult: 1.45, critChance: 0.2, mpCost: 11, effectElement: 'dark', motion: 'slash', desc: '敵1体に 会心を狙う一撃' },
    build: () => { const g = buildCoopMoldEmperor(); g.scale.set(0.5, 0.5, 0.5); return g; } },
};

(window as any).getCoopMiniType = (name: string) => COOP_MINI_TYPES[name] || null;

// ---- 戦闘状態とターン解決（ホストが実行） ----

interface CoopFighterState {
  owner: string;
  name: string;
  typeName: string;
  element: string;
  level: number;
  hp: number;
  maxHp: number;
  atk: number;
  mp: number;
  maxMp: number;
  speed: number;
  skill: any;
  guarding?: boolean;
  atkBuffMult?: number;
  atkBuffTurns?: number;
  defBuffMult?: number;
  defBuffTurns?: number;
  tauntTurns?: number;
  bound?: boolean;
  // 2026/12/08 追加(協力戦闘統合): 他クライアントで3Dモデルを再現するための見た目情報。
  // 旧スナップショットには無いので全て任意項目(無ければ既定値で再現する)。
  isTrainer?: boolean;
  appearance?: string;
  gender?: string;
  form?: string;
  formColor?: number;
  skin?: string;
  evolved?: boolean;
  spd?: number;
  drawn?: {
    primaryElement: string;
    secondaryElement?: string | null;
    primaryColor: number;
    secondaryColor: number;
    aspect: number;
    coverage: number;
    spikeCount: number;
    imageDataUrl?: string;
    iconUrl?: string;
  } | null;
}

interface CoopBattleState {
  bossKey: string;
  bossName: string;
  bossHp: number;
  bossMaxHp: number;
  bossAtk: number;
  bossSpeed: number;
  shield: number;
  shieldMax: number;
  weakness: string;
  weaknessTurnsLeft: number;
  chargeTurns: number; // >0: ため中（0で大技発動）
  phase2: boolean;
  focusIdx: number;
  minions: Array<{ hp: number; maxHp: number; atk: number }>;
  fighters: CoopFighterState[];
  turn: number;
  finished: boolean;
  victory: boolean;
}

const COOP_ELEMENTS = ['fire', 'water', 'nature', 'dark', 'light'];
const COOP_ELEMENT_NAMES: Record<string, string> = { fire: '火', water: '水', nature: '自然', dark: '闇', light: '光' };

function coopBossDef(key: string): CoopBossDef {
  return COOP_BOSSES.find((b) => b.key === key) || COOP_BOSSES[0]!;
}

function coopInitialState(bossKey: string, fighters: CoopFighterState[]): CoopBattleState {
  const def = coopBossDef(bossKey);
  const combatants = Math.max(1, fighters.length);
  const maxHp = def.hpPerCombatant * combatants;
  const hasShield = def.gimmicks.includes('shield');
  return {
    bossKey,
    bossName: def.name,
    bossHp: maxHp,
    bossMaxHp: maxHp,
    bossAtk: def.atk,
    bossSpeed: def.speed,
    shield: hasShield ? Math.round(maxHp * 0.3) : 0,
    shieldMax: hasShield ? Math.round(maxHp * 0.3) : 0,
    weakness: COOP_ELEMENTS[Math.floor(Math.random() * COOP_ELEMENTS.length)]!,
    weaknessTurnsLeft: 3,
    chargeTurns: -1,
    phase2: false,
    focusIdx: -1,
    minions: [],
    fighters: fighters.map((f) => ({ ...f, hp: f.maxHp, mp: f.maxMp })),
    turn: 1,
    finished: false,
    victory: false,
  };
}

function coopTelegraph(state: CoopBattleState): string {
  const def = coopBossDef(state.bossKey);
  const parts: string[] = [];
  if (state.chargeTurns === 0) parts.push('大技が来る！ ぼうぎょで受け止めよう');
  else if (state.chargeTurns > 0) parts.push('力をためている…');
  if (def.gimmicks.includes('weakness')) parts.push(`弱点：${COOP_ELEMENT_NAMES[state.weakness] || state.weakness}（あと${state.weaknessTurnsLeft}ターン）`);
  if (state.shield > 0) parts.push(`シールド ${state.shield}（弱点属性で割ろう）`);
  if (state.minions.length > 0) parts.push('しもべがいる間、ボスは回復する');
  if (state.focusIdx >= 0 && state.fighters[state.focusIdx]) parts.push(`${state.fighters[state.focusIdx]!.name} を狙っている`);
  if (state.phase2) parts.push('怒りで攻撃力が上がっている');
  return parts.join(' ／ ');
}

interface CoopEvent {
  kind: 'attack' | 'skill' | 'guard' | 'heal' | 'buff' | 'debuff' | 'boss' | 'minion' | 'info' | 'down' | 'revive';
  actor: string;
  target?: string;
  amount?: number;
  text: string;
  // 2026/12/08 追加(協力戦闘統合): 通常戦闘の演出で再生するための情報。
  // 解決ロジックは従来どおりで、ここは「誰が・誰に・何をしたか」の控えだけを足す。
  actorIndex?: number; // 行動した味方の番号(boss/minion のときは未設定)
  actorKind?: 'fighter' | 'boss' | 'minion';
  actorRef?: string; // 'fighter0' | 'boss' | 'minion0'
  targetRef?: string; // 'boss' | 'minion0' | 'ally0'
  targetIndex?: number; // 対象の味方番号(ally対象のとき)
  skillName?: string;
  element?: string;
  crit?: boolean;
  weak?: boolean; // 弱点属性ヒット
  shieldHit?: boolean; // シールドに当たった(本体HPは減っていない)
  shieldAfter?: number; // 適用後のシールド残量
  targetDown?: boolean; // この一撃で対象(しもべ)が倒れた
  motion?: string;
  summon?: boolean;
  minion?: { hp: number; maxHp: number; atk: number };
  chargeStart?: boolean;
  bigAttack?: boolean;
  phase2?: boolean;
  weakness?: string; // 弱点が変わったときの新しい弱点属性
}

function coopDamageToBoss(state: CoopBattleState, rawDamage: number, element: string, events: CoopEvent[], actorName: string, actorIndex?: number, crit?: boolean): void {
  const def = coopBossDef(state.bossKey);
  let dmg = rawDamage;
  const isWeak = def.gimmicks.includes('weakness') && element === state.weakness;
  if (isWeak) dmg = Math.round(dmg * 1.5);
  const base = {
    actorIndex, actorKind: 'fighter' as const, actorRef: `fighter${actorIndex ?? 0}`,
    targetRef: 'boss', element, crit: !!crit, weak: isWeak,
  };
  if (state.shield > 0) {
    const shieldDmg = isWeak ? dmg : Math.max(1, Math.round(dmg * 0.25));
    state.shield = Math.max(0, state.shield - shieldDmg);
    events.push({ kind: 'attack', actor: actorName, target: state.bossName, amount: shieldDmg, ...base, shieldHit: true, shieldAfter: state.shield, text: `${actorName} の攻撃！ シールドに ${shieldDmg} ダメージ${isWeak ? '（弱点！）' : ''}${state.shield <= 0 ? ' シールドが割れた！' : ''}` });
    return;
  }
  state.bossHp = Math.max(0, state.bossHp - dmg);
  events.push({ kind: 'attack', actor: actorName, target: state.bossName, amount: dmg, ...base, text: `${actorName} の攻撃！ ${state.bossName} に ${dmg} ダメージ${isWeak ? '（弱点！）' : ''}` });
}

function coopDamageToFighter(state: CoopBattleState, idx: number, rawDamage: number, events: CoopEvent[], sourceName: string, sourceRef = 'boss'): void {
  const f = state.fighters[idx];
  if (!f || f.hp <= 0) return;
  let dmg = rawDamage;
  if (f.guarding) dmg = Math.round(dmg * 0.5);
  if (f.defBuffTurns && f.defBuffTurns > 0 && f.defBuffMult) dmg = Math.round(dmg * f.defBuffMult);
  dmg = Math.max(1, dmg);
  f.hp = Math.max(0, f.hp - dmg);
  const actorKind = sourceRef.startsWith('minion') ? 'minion' as const : 'boss' as const;
  events.push({ kind: 'boss', actor: sourceName, target: f.name, amount: dmg, actorKind, actorRef: sourceRef, targetRef: `ally${idx}`, targetIndex: idx, element: coopBossDef(state.bossKey).element, text: `${sourceName} の攻撃！ ${f.name} に ${dmg} ダメージ` });
  if (f.hp <= 0) events.push({ kind: 'down', actor: sourceName, target: f.name, actorKind, actorRef: sourceRef, targetRef: `ally${idx}`, targetIndex: idx, text: `${f.name} は たおれた…` });
}

function coopResolveTurn(state: CoopBattleState, commands: Record<number, { action: string; target?: string }>): CoopEvent[] {
  const def = coopBossDef(state.bossKey);
  const events: CoopEvent[] = [];
  const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

  // 行動順: すばやさ順（味方とボスとしもべ）
  type Actor = { kind: 'fighter' | 'boss' | 'minion'; idx: number; speed: number };
  const actors: Actor[] = [];
  state.fighters.forEach((f, i) => { if (f.hp > 0) actors.push({ kind: 'fighter', idx: i, speed: f.speed }); });
  actors.push({ kind: 'boss', idx: -1, speed: state.bossSpeed });
  state.minions.forEach((m, i) => { if (m.hp > 0) actors.push({ kind: 'minion', idx: i, speed: 14 }); });
  actors.sort((a, b) => b.speed - a.speed);

  for (const actor of actors) {
    if (state.bossHp <= 0) break;
    if (actor.kind === 'fighter') {
      const f = state.fighters[actor.idx]!;
      if (f.hp <= 0) continue;
      const cmd = commands[actor.idx] || { action: 'guard' };
      f.guarding = cmd.action === 'guard';
      if (f.bound) {
        f.bound = false;
        events.push({ kind: 'info', actor: f.name, actorIndex: actor.idx, actorKind: 'fighter', actorRef: `fighter${actor.idx}`, text: `${f.name} は うごけない！` });
        continue;
      }
      const atkMult = (f.atkBuffTurns && f.atkBuffTurns > 0 && f.atkBuffMult) ? f.atkBuffMult : 1;
      if (cmd.action === 'guard') {
        events.push({ kind: 'guard', actor: f.name, actorIndex: actor.idx, actorKind: 'fighter', actorRef: `fighter${actor.idx}`, text: `${f.name} は ぼうぎょしている` });
      } else if (cmd.action === 'skill' && f.skill && f.mp >= (f.skill.mpCost || 0)) {
        f.mp -= f.skill.mpCost || 0;
        coopApplySkill(state, actor.idx, cmd.target, events, rand);
      } else {
        // 通常攻撃
        const targetMinion = cmd.target && cmd.target.startsWith('minion')
          ? Number(cmd.target.slice('minion'.length)) : -1;
        const dmg = Math.max(1, Math.round(f.atk * atkMult * rand(0.9, 1.2)));
        if (targetMinion >= 0 && state.minions[targetMinion] && state.minions[targetMinion]!.hp > 0) {
          state.minions[targetMinion]!.hp = Math.max(0, state.minions[targetMinion]!.hp - dmg);
          events.push({ kind: 'attack', actor: f.name, target: 'しもべ', amount: dmg, actorIndex: actor.idx, actorKind: 'fighter', actorRef: `fighter${actor.idx}`, targetRef: `minion${targetMinion}`, element: f.element, targetDown: state.minions[targetMinion]!.hp <= 0, text: `${f.name} の攻撃！ しもべに ${dmg} ダメージ${state.minions[targetMinion]!.hp <= 0 ? ' しもべを倒した！' : ''}` });
        } else {
          coopDamageToBoss(state, dmg, f.element, events, f.name, actor.idx);
        }
      }
    } else if (actor.kind === 'boss') {
      coopBossAction(state, events, rand);
    } else {
      const m = state.minions[actor.idx]!;
      if (m.hp <= 0) continue;
      const alive = state.fighters.map((f, i) => ({ f, i })).filter(({ f }) => f.hp > 0);
      if (!alive.length) continue;
      const taunt = alive.find(({ f }) => (f.tauntTurns || 0) > 0);
      const target = taunt || alive[Math.floor(Math.random() * alive.length)]!;
      coopDamageToFighter(state, target.i, Math.round(m.atk * rand(0.85, 1.15)), events, 'しもべ', `minion${actor.idx}`);
    }
  }

  // ターン終了処理
  state.minions = state.minions.filter((m) => m.hp > 0);
  if (state.bossHp > 0) {
    if (def.gimmicks.includes('summon') && state.minions.length > 0) {
      const heal = Math.round(state.bossMaxHp * 0.03);
      state.bossHp = Math.min(state.bossMaxHp, state.bossHp + heal);
      events.push({ kind: 'heal', actor: state.bossName, amount: heal, actorKind: 'boss', actorRef: 'boss', targetRef: 'boss', text: `しもべの力で ${state.bossName} が ${heal} 回復した` });
    }
    if (state.shield > 0 && def.key === 'hard') {
      const heal = Math.round(state.bossMaxHp * 0.02);
      state.bossHp = Math.min(state.bossMaxHp, state.bossHp + heal);
      events.push({ kind: 'heal', actor: state.bossName, amount: heal, actorKind: 'boss', actorRef: 'boss', targetRef: 'boss', text: `冷気で ${state.bossName} が ${heal} 回復した` });
    }
    if (def.gimmicks.includes('weakness')) {
      state.weaknessTurnsLeft -= 1;
      if (state.weaknessTurnsLeft <= 0) {
        const others = COOP_ELEMENTS.filter((e) => e !== state.weakness);
        state.weakness = others[Math.floor(Math.random() * others.length)]!;
        state.weaknessTurnsLeft = 3;
        events.push({ kind: 'info', actor: state.bossName, actorKind: 'boss', actorRef: 'boss', weakness: state.weakness, text: `${state.bossName} の弱点が ${COOP_ELEMENT_NAMES[state.weakness]} に変わった！` });
      }
    }
    if (def.gimmicks.includes('phase2') && !state.phase2 && state.bossHp <= state.bossMaxHp * 0.5) {
      state.phase2 = true;
      state.bossAtk = Math.round(state.bossAtk * 1.3);
      state.shield = Math.round(state.bossMaxHp * 0.2);
      state.shieldMax = state.shield;
      events.push({ kind: 'info', actor: state.bossName, actorKind: 'boss', actorRef: 'boss', phase2: true, shieldAfter: state.shield, text: `${state.bossName} が怒りで力を増した！ シールドが現れた！` });
    }
    if (def.gimmicks.includes('focus')) {
      const alive = state.fighters.map((f, i) => ({ f, i })).filter(({ f }) => f.hp > 0);
      if (alive.length) {
        state.focusIdx = alive.reduce((min, cur) => (cur.f.hp < min.f.hp ? cur : min), alive[0]!).i;
      }
    }
  }
  state.fighters.forEach((f) => {
    f.guarding = false;
    if (f.atkBuffTurns && f.atkBuffTurns > 0) f.atkBuffTurns -= 1;
    if (f.defBuffTurns && f.defBuffTurns > 0) f.defBuffTurns -= 1;
    if (f.tauntTurns && f.tauntTurns > 0) f.tauntTurns -= 1;
  });
  state.turn += 1;
  if (state.bossHp <= 0) {
    state.finished = true;
    state.victory = true;
  } else if (!state.fighters.some((f) => f.hp > 0)) {
    state.finished = true;
    state.victory = false;
  }
  return events;
}

function coopApplySkill(state: CoopBattleState, fighterIdx: number, target: string | undefined, events: CoopEvent[], rand: (lo: number, hi: number) => number): void {
  const f = state.fighters[fighterIdx]!;
  const skill = f.skill;
  const atkMult = (f.atkBuffTurns && f.atkBuffTurns > 0 && f.atkBuffMult) ? f.atkBuffMult : 1;
  const element = skill.effectElement || f.element;
  const actorBase = { actorIndex: fighterIdx, actorKind: 'fighter' as const, actorRef: `fighter${fighterIdx}`, skillName: skill.name, element, motion: skill.motion };
  events.push({ kind: 'skill', actor: f.name, ...actorBase, text: `${f.name} の ${skill.name}！` });
  switch (skill.role) {
    case 'attack': {
      const base = Math.round(f.atk * atkMult * (skill.dmgMult || 1.2) * rand(0.9, 1.2));
      const crit = !!(skill.critChance && Math.random() < skill.critChance);
      const dmg = crit ? Math.round(base * 1.5) : base;
      if (skill.aoe) {
        coopDamageToBoss(state, dmg, element, events, f.name, fighterIdx, crit);
        state.minions.forEach((m, mi) => {
          if (m.hp > 0) {
            m.hp = Math.max(0, m.hp - dmg);
            events.push({ kind: 'attack', actor: f.name, target: 'しもべ', amount: dmg, ...actorBase, targetRef: `minion${mi}`, crit, targetDown: m.hp <= 0, text: `しもべにも ${dmg} ダメージ` });
          }
        });
      } else if (target && target.startsWith('minion')) {
        const mi = Number(target.slice('minion'.length));
        if (state.minions[mi] && state.minions[mi]!.hp > 0) {
          state.minions[mi]!.hp = Math.max(0, state.minions[mi]!.hp - dmg);
          events.push({ kind: 'attack', actor: f.name, target: 'しもべ', amount: dmg, ...actorBase, targetRef: `minion${mi}`, crit, targetDown: state.minions[mi]!.hp <= 0, text: `しもべに ${dmg} ダメージ${crit ? ' 会心！' : ''}` });
        } else {
          coopDamageToBoss(state, dmg, element, events, f.name, fighterIdx, crit);
        }
      } else {
        coopDamageToBoss(state, dmg, element, events, f.name, fighterIdx, crit);
      }
      if (skill.bindTarget) {
        // ボスの次の行動を止める（chargeTurnsを1遅らせる形で表現）
        if (state.chargeTurns >= 0) state.chargeTurns += 1;
        events.push({ kind: 'debuff', actor: f.name, ...actorBase, targetRef: 'boss', text: `${state.bossName} の動きが鈍った` });
      }
      break;
    }
    case 'heal': {
      const pct = skill.healPct || 0.3;
      const targets = skill.target === 'single'
        ? [state.fighters[Number((target || 'ally0').slice(4))] || f]
        : state.fighters.filter((x) => x.hp > 0);
      targets.forEach((t) => {
        if (t.hp <= 0) return;
        const amount = Math.round(t.maxHp * pct);
        t.hp = Math.min(t.maxHp, t.hp + amount);
        const ti = state.fighters.indexOf(t);
        events.push({ kind: 'heal', actor: f.name, target: t.name, amount, ...actorBase, targetRef: `ally${ti}`, targetIndex: ti, text: `${t.name} のHPが ${amount} 回復した` });
      });
      break;
    }
    case 'revive': {
      const pct = skill.revivePct || 0.5;
      const fallen = state.fighters.filter((x) => x.hp <= 0);
      const targets = skill.reviveAll ? fallen : fallen.slice(0, 1);
      if (!targets.length) {
        events.push({ kind: 'info', actor: f.name, ...actorBase, text: 'しかし誰も倒れていなかった' });
        break;
      }
      targets.forEach((t) => {
        t.hp = Math.max(1, Math.round(t.maxHp * pct));
        const ti = state.fighters.indexOf(t);
        events.push({ kind: 'revive', actor: f.name, target: t.name, amount: t.hp, ...actorBase, targetRef: `ally${ti}`, targetIndex: ti, text: `${t.name} が復活した！` });
      });
      break;
    }
    case 'buff': {
      const targets = skill.target === 'single'
        ? [state.fighters[Number((target || 'ally0').slice(4))] || f]
        : state.fighters.filter((x) => x.hp > 0);
      targets.forEach((t) => {
        if (skill.atkBuffMult) { t.atkBuffMult = skill.atkBuffMult; t.atkBuffTurns = skill.buffTurns || 3; }
        if (skill.defBuffMult) { t.defBuffMult = skill.defBuffMult; t.defBuffTurns = skill.buffTurns || 3; }
      });
      const singleIdx = skill.target === 'single' ? state.fighters.indexOf(targets[0]!) : undefined;
      events.push({ kind: 'buff', actor: f.name, ...actorBase, targetIndex: singleIdx, targetRef: singleIdx !== undefined ? `ally${singleIdx}` : undefined, text: `味方の力が上がった！` });
      break;
    }
    case 'debuff': {
      if (skill.atkDebuffMult) {
        state.bossAtk = Math.max(1, Math.round(state.bossAtk * skill.atkDebuffMult));
        events.push({ kind: 'debuff', actor: f.name, ...actorBase, targetRef: 'boss', text: `${state.bossName} の攻撃力が下がった！` });
      }
      if (skill.bindTarget) {
        if (state.chargeTurns >= 0) state.chargeTurns += 1;
        events.push({ kind: 'debuff', actor: f.name, ...actorBase, targetRef: 'boss', text: `${state.bossName} の動きが鈍った` });
      }
      break;
    }
    case 'taunt': {
      f.tauntTurns = skill.tauntTurns || 3;
      if (skill.selfDefBuffMult) { f.defBuffMult = skill.selfDefBuffMult; f.defBuffTurns = skill.tauntTurns || 3; }
      events.push({ kind: 'buff', actor: f.name, ...actorBase, targetRef: `ally${fighterIdx}`, targetIndex: fighterIdx, text: `${f.name} が敵の攻撃を引き受ける！` });
      break;
    }
    default:
      coopDamageToBoss(state, Math.round(f.atk * atkMult * rand(0.9, 1.2)), element, events, f.name, fighterIdx);
  }
}

function coopBossAction(state: CoopBattleState, events: CoopEvent[], rand: (lo: number, hi: number) => number): void {
  const def = coopBossDef(state.bossKey);
  const alive = state.fighters.map((f, i) => ({ f, i })).filter(({ f }) => f.hp > 0);
  if (!alive.length) return;
  // ため→大技
  if (def.gimmicks.includes('charge')) {
    if (state.chargeTurns === 0) {
      state.chargeTurns = -1;
      events.push({ kind: 'boss', actor: state.bossName, actorKind: 'boss', actorRef: 'boss', bigAttack: true, skillName: '大技', element: def.element, text: `${state.bossName} の大技！` });
      alive.forEach(({ i }) => coopDamageToFighter(state, i, Math.round(state.bossAtk * 2.0 * rand(0.85, 1.15)), events, state.bossName));
      return;
    }
    if (state.chargeTurns < 0 && state.turn % 3 === 2) {
      state.chargeTurns = 1;
      events.push({ kind: 'info', actor: state.bossName, actorKind: 'boss', actorRef: 'boss', chargeStart: true, element: def.element, text: `${state.bossName} が力をためている…` });
      return;
    }
    if (state.chargeTurns > 0) state.chargeTurns -= 1;
  }
  // しもべ召喚
  if (def.gimmicks.includes('summon') && state.minions.length < 2 && state.turn % 4 === 1 && state.turn > 1) {
    const minionHp = Math.round(state.bossMaxHp * 0.08);
    const minion = { hp: minionHp, maxHp: minionHp, atk: Math.round(state.bossAtk * 0.4) };
    state.minions.push(minion);
    events.push({ kind: 'info', actor: state.bossName, actorKind: 'boss', actorRef: 'boss', summon: true, minion: { ...minion }, element: def.element, text: `${state.bossName} がしもべを呼んだ！` });
    return;
  }
  // 通常攻撃（指名 or ランダム or 挑発）
  const taunt = alive.find(({ f }) => (f.tauntTurns || 0) > 0);
  let target = taunt;
  if (!target && def.gimmicks.includes('focus') && state.focusIdx >= 0 && state.fighters[state.focusIdx]!.hp > 0) {
    target = { f: state.fighters[state.focusIdx]!, i: state.focusIdx };
  }
  if (!target) target = alive[Math.floor(Math.random() * alive.length)]!;
  coopDamageToFighter(state, target.i, Math.round(state.bossAtk * rand(0.85, 1.15)), events, state.bossName);
}

// ---- スナップショット ----

function coopResolveSkill(f: any): any {
  // 2026/12/08 変更(協力戦闘統合): 通常戦闘のとくぎパネルと同じ解決
  // (getFighterSkillInfo)を最優先にする。協力戦闘画面でも同じ技が見え、
  // ホスト解決と表示が食い違わないため。無い環境では従来の解決に落とす。
  let skill: any = null;
  if (typeof (window as any).getFighterSkillInfo === 'function') {
    try { skill = (window as any).getFighterSkillInfo(f); } catch (err) { skill = null; }
  }
  if (!skill) {
    const typeName = (f.typeRef && f.typeRef.name) || f.typeName || f.name;
    const profiles = (window as any).ALLY_SKILL_PROFILES || {};
    const elementSkills = (window as any).ELEMENT_SKILLS || {};
    skill = (f.typeRef && f.typeRef.skillProfile) || profiles[typeName] || elementSkills[f.element] || elementSkills.fire;
  }
  if (!skill) return null;
  return coopSkillSnapshot(skill);
}

/** 技の完全情報スナップショット(協力・アリーナ共通)。解決と再生の両方で使う項目を全部持つ */
function coopSkillSnapshot(skill: any): any {
  if (!skill) return null;
  return {
    name: skill.name, role: skill.role, dmgMult: skill.dmgMult, healPct: skill.healPct,
    mpCost: skill.mpCost || 0, aoe: !!skill.aoe, target: skill.target, targetKind: skill.targetKind,
    effectElement: skill.effectElement,
    atkBuffMult: skill.atkBuffMult, defBuffMult: skill.defBuffMult, selfDefBuffMult: skill.selfDefBuffMult,
    buffTurns: skill.buffTurns, revivePct: skill.revivePct, reviveAll: !!skill.reviveAll,
    bindTarget: !!skill.bindTarget, atkDebuffMult: skill.atkDebuffMult, debuffTurns: skill.debuffTurns,
    critChance: skill.critChance, critBuffPct: skill.critBuffPct,
    tauntTurns: skill.tauntTurns, hitRate: skill.hitRate, motion: skill.motion, desc: skill.desc,
  };
}

/**
 * 協力・アリーナ共通のFighterスナップショット(2026/12/08 追加)。
 * 数値だけでなく、他クライアントで3Dモデル・技を再現できる見た目情報まで持つ。
 * 旧形式の読み取りは coopNormalizeSnapshot が吸収する。
 */
function buildSharedFighterSnapshot(f: any, owner: string): CoopFighterState {
  const typeName = (f.typeRef && f.typeRef.name) || f.typeName || f.name;
  const speed = 20 + Math.min(15, Math.floor((f.level || 1) / 6));
  const visual = (f.isDrawnAlly && f.typeRef && f.typeRef.drawnVisual) ? f.typeRef.drawnVisual : null;
  return {
    owner,
    name: f.name,
    typeName,
    element: f.element || (f.typeRef && f.typeRef.element) || 'fire',
    level: f.level || 1,
    hp: Math.max(1, Math.round(f.maxHp || f.hp || 1)),
    maxHp: Math.max(1, Math.round(f.maxHp || f.hp || 1)),
    atk: Math.max(1, Math.round(f.atk || 5)),
    mp: Math.max(0, Math.round(f.maxMp || 0)),
    maxMp: Math.max(0, Math.round(f.maxMp || 0)),
    speed,
    spd: speed,
    skill: coopResolveSkill(f),
    isTrainer: !!f.isTrainer,
    appearance: f.appearance,
    gender: f.gender,
    form: f.form,
    formColor: (typeof f.formColor === 'number') ? f.formColor : undefined,
    skin: f.skin,
    evolved: !!f.evolved,
    drawn: visual ? {
      primaryElement: visual.primaryElement || f.element || 'fire',
      secondaryElement: visual.secondaryElement ?? null,
      primaryColor: (typeof visual.primaryColor === 'number') ? visual.primaryColor : 0xcccccc,
      secondaryColor: (typeof visual.secondaryColor === 'number') ? visual.secondaryColor : 0x888888,
      aspect: (typeof visual.aspect === 'number') ? visual.aspect : 1,
      coverage: (typeof visual.coverage === 'number') ? visual.coverage : 0.5,
      spikeCount: (typeof visual.spikeCount === 'number') ? visual.spikeCount : 2,
      imageDataUrl: (typeof visual.imageDataUrl === 'string') ? visual.imageDataUrl : undefined,
      iconUrl: (typeof visual.iconUrl === 'string') ? visual.iconUrl : undefined,
    } : null,
  };
}

function coopFighterSnapshot(f: any, owner: string): CoopFighterState {
  return buildSharedFighterSnapshot(f, owner);
}

/**
 * 受信したスナップショットを正規化する(2026/12/08 追加)。
 * 旧クライアントの形式(見た目情報なし)でも落ちず、既定値で再現できる形にする。
 */
function coopNormalizeSnapshot(raw: any, owner: string): CoopFighterState {
  const r = (raw && typeof raw === 'object') ? raw : {};
  const level = Math.max(1, Math.floor(Number(r.level) || 1));
  const maxHp = Math.max(1, Math.round(Number(r.maxHp) || Number(r.hp) || 1));
  const maxMp = Math.max(0, Math.round(Number(r.maxMp) || 0));
  const speed = (typeof r.speed === 'number' && Number.isFinite(r.speed))
    ? r.speed : 20 + Math.min(15, Math.floor(level / 6));
  const drawnRaw = (r.drawn && typeof r.drawn === 'object') ? r.drawn : null;
  return {
    owner: String(r.owner || owner || ''),
    name: String(r.name || r.typeName || 'なかま'),
    typeName: String(r.typeName || r.name || ''),
    element: String(r.element || 'fire'),
    level,
    hp: maxHp,
    maxHp,
    atk: Math.max(1, Math.round(Number(r.atk) || 5)),
    mp: maxMp,
    maxMp,
    speed,
    spd: (typeof r.spd === 'number' && Number.isFinite(r.spd)) ? r.spd : speed,
    skill: r.skill ? coopSkillSnapshot(r.skill) : null,
    isTrainer: !!r.isTrainer,
    appearance: (typeof r.appearance === 'string') ? r.appearance : undefined,
    gender: (typeof r.gender === 'string') ? r.gender : undefined,
    form: (typeof r.form === 'string') ? r.form : undefined,
    formColor: (typeof r.formColor === 'number') ? r.formColor : undefined,
    skin: (typeof r.skin === 'string') ? r.skin : undefined,
    evolved: !!r.evolved,
    drawn: drawnRaw ? {
      primaryElement: String(drawnRaw.primaryElement || r.element || 'fire'),
      secondaryElement: (typeof drawnRaw.secondaryElement === 'string') ? drawnRaw.secondaryElement : null,
      primaryColor: (typeof drawnRaw.primaryColor === 'number') ? drawnRaw.primaryColor : 0xcccccc,
      secondaryColor: (typeof drawnRaw.secondaryColor === 'number') ? drawnRaw.secondaryColor : 0x888888,
      aspect: (typeof drawnRaw.aspect === 'number') ? drawnRaw.aspect : 1,
      coverage: (typeof drawnRaw.coverage === 'number') ? drawnRaw.coverage : 0.5,
      spikeCount: (typeof drawnRaw.spikeCount === 'number') ? drawnRaw.spikeCount : 2,
      imageDataUrl: (typeof drawnRaw.imageDataUrl === 'string') ? drawnRaw.imageDataUrl : undefined,
      iconUrl: (typeof drawnRaw.iconUrl === 'string') ? drawnRaw.iconUrl : undefined,
    } : null,
  };
}

(window as any).buildSharedFighterSnapshot = buildSharedFighterSnapshot;
(window as any).coopNormalizeSnapshot = coopNormalizeSnapshot;

// ---- 部屋・ロビー・戦闘UI ----

interface CoopSession {
  ws: WebSocket | null;
  code: string;
  myId: string;
  hostId: string;
  members: string[];
  format: 'single' | 'party';
  difficulty: string;
  readyFighters: Record<string, CoopFighterState[]>;
  displayNames: Record<string, string>;
  state: CoopBattleState | null;
  myCommands: Record<number, { action: string; target?: string }>;
  collectedCommands: Record<number, { action: string; target?: string }>;
  submittedOwners: Set<string>;
  timer: number | null;
  deadline: number;
  solo: boolean;
  started: boolean;
}

let coopSession: CoopSession | null = null;
let coopEl: HTMLElement | null = null;

const COOP_STAMPS = ['回復たのむ', '弱点ついて', 'ぼうぎょして', 'しもべ優先', '任せて', 'ありがとう', 'ごめん', 'がんばろう'];

function coopWsUrl(code: string): string {
  const cs = (window as any).CloudSave;
  const base = cs ? cs.apiBase() : 'https://kuutabi-backend.onrender.com';
  return `${base.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:')}/ws/room?code=${encodeURIComponent(code)}&mode=coop`;
}

function coopSend(data: any): void {
  if (coopSession && coopSession.ws && coopSession.ws.readyState === WebSocket.OPEN) {
    coopSession.ws.send(JSON.stringify(data));
  }
}

function coopIsHost(): boolean {
  return !!coopSession && (coopSession.solo || coopSession.myId === coopSession.hostId);
}

function coopOpenLobby(): void {
  const cs = (window as any).CloudSave;
  if (!cs || !cs.isReady()) { showToast('クラウドセーブを始めると協力ボスが使えます'); return; }
  coopRenderLobby();
}

function coopEnsureEl(): HTMLElement {
  if (coopEl) return coopEl;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.id = 'coop-modal';
  overlay.style.display = 'flex';
  const box = document.createElement('div');
  box.className = 'modal-box tag-panel';
  box.style.cssText = 'max-width:820px;width:94%;max-height:90vh;overflow-y:auto;';
  const body = document.createElement('div');
  body.id = 'coop-body';
  box.append(body);
  overlay.append(box);
  document.body.append(overlay);
  coopEl = overlay;
  return overlay;
}

function coopClose(): void {
  if (coopSession && coopSession.ws) {
    try { coopSession.ws.close(); } catch (err) { /* noop */ }
  }
  if (coopSession && coopSession.timer !== null) window.clearInterval(coopSession.timer);
  coopSession = null;
  if (coopEl) coopEl.style.display = 'none';
}

function coopBtn(label: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn';
  btn.textContent = label;
  btn.style.cssText = 'margin:4px 6px 4px 0;';
  btn.addEventListener('click', onClick);
  return btn;
}

function coopP(text: string): HTMLElement {
  const p = document.createElement('p');
  p.textContent = text;
  p.style.cssText = 'font-size:13px;margin:4px 0;line-height:1.6;';
  return p;
}

function coopRenderLobby(): void {
  const overlay = coopEnsureEl();
  overlay.style.display = 'flex';
  const body = document.getElementById('coop-body')!;
  body.textContent = '';
  const h = document.createElement('h2');
  h.textContent = '協力ボスバトル';
  body.append(h);

  if (!coopSession) {
    body.append(coopP('部屋を作るか、部屋コードで参加してください。1人でも挑戦できます。'));
    const codeInput = document.createElement('input');
    codeInput.type = 'text';
    codeInput.placeholder = '部屋コード（4文字）';
    codeInput.maxLength = 8;
    codeInput.style.cssText = 'font-size:16px;padding:8px;text-transform:uppercase;';
    body.append(coopBtn('部屋を作る', () => coopCreateRoom()));
    body.append(codeInput);
    body.append(coopBtn('参加する', () => {
      const code = codeInput.value.trim().toUpperCase();
      if (code.length < 4) { showToast('部屋コードを入力してください'); return; }
      coopJoinRoom(code);
    }));
    body.append(coopBtn('1人で挑戦', () => coopStartSolo()));
    body.append(coopBtn('とじる', () => coopClose()));
    return;
  }

  const s = coopSession;
  body.append(coopP(`部屋コード：${s.code}（${s.members.length}/4人） あなたは ${s.myId}${coopIsHost() ? '（ホスト）' : ''}`));
  body.append(coopP(`メンバー：${s.members.map((m) => `${s.displayNames[m] || m}${s.readyFighters[m] ? ' ✓' : ''}`).join('、')}`));

  if (coopIsHost()) {
    const formatRow = document.createElement('div');
    formatRow.append(coopP('形式（ホストが選択）'));
    formatRow.append(coopBtn(s.format === 'single' ? '● 1体戦' : '1体戦', () => { s.format = 'single'; coopBroadcastSettings(); coopRenderLobby(); }));
    formatRow.append(coopBtn(s.format === 'party' ? '● パーティ戦' : 'パーティ戦', () => { s.format = 'party'; coopBroadcastSettings(); coopRenderLobby(); }));
    body.append(formatRow);
    const diffRow = document.createElement('div');
    diffRow.append(coopP('難易度（ホストが選択）'));
    for (const def of COOP_BOSSES) {
      const locked = def.key === 'strongest' && !coopHardCleared();
      diffRow.append(coopBtn(`${s.difficulty === def.key ? '● ' : ''}${def.name}${locked ? '（むずかしいクリアで解放）' : ''}`, () => {
        if (locked) { showToast('むずかしいをクリアすると解放されます'); return; }
        s.difficulty = def.key;
        coopBroadcastSettings();
        coopRenderLobby();
      }));
    }
    body.append(diffRow);
  } else {
    body.append(coopP(`形式：${s.format === 'single' ? '1体戦' : 'パーティ戦'} ／ ボス：${coopBossDef(s.difficulty).name}`));
  }

  // 参加キャラの選択
  const pickRow = document.createElement('div');
  pickRow.append(coopP(s.format === 'single' ? '参加するキャラを1体選んでください' : 'パーティ全員で参加します'));
  if (s.format === 'single') {
    coopMyFighters().forEach((f) => {
      pickRow.append(coopBtn(`${f.name}（Lv${f.level}）`, () => coopSetReady([f])));
    });
  } else {
    pickRow.append(coopBtn('準備OK', () => coopSetReady(coopMyFighters())));
  }
  body.append(pickRow);

  if (coopIsHost()) {
    const allReady = s.members.every((m) => s.readyFighters[m]);
    const startBtn = coopBtn(allReady ? '戦闘開始！' : '全員の準備待ち…', () => { if (allReady) coopHostStartBattle(); });
    startBtn.disabled = !allReady;
    body.append(startBtn);
  }
  body.append(coopBtn('部屋を出る', () => coopClose()));
}

function coopHardCleared(): boolean {
  const flags: any = (window as any).storyFlags || {};
  return !!flags.coopClear_hard;
}

function coopMyFighters(): any[] {
  const fighters = typeof (window as any).getPlayerFighters === 'function' ? (window as any).getPlayerFighters() : [];
  return fighters.filter((f: any) => f && (f.hp > 0 || f.maxHp > 0));
}

function coopSetReady(fighters: any[]): void {
  if (!coopSession) return;
  const snapshots = fighters.map((f) => coopFighterSnapshot(f, coopSession!.myId));
  coopSession.readyFighters[coopSession.myId] = snapshots;
  coopSend({ kind: 'ready', fighters: snapshots, displayName: coopMyDisplayName() });
  coopRenderLobby();
}

function coopMyDisplayName(): string {
  const trainer: any = (window as any).TRAINER;
  return (trainer && trainer.name) || 'プレイヤー';
}

function coopBroadcastSettings(): void {
  if (!coopSession) return;
  coopSend({ kind: 'settings', format: coopSession.format, difficulty: coopSession.difficulty });
}

function coopCreateRoom(): void {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  coopJoinRoom(code);
}

function coopJoinRoom(code: string): void {
  const session: CoopSession = {
    ws: null, code, myId: '', hostId: '', members: [],
    format: 'party', difficulty: 'easy',
    readyFighters: {}, displayNames: {},
    state: null, myCommands: {}, collectedCommands: {}, submittedOwners: new Set(),
    timer: null, deadline: 0, solo: false, started: false,
  };
  coopSession = session;
  const ws = new WebSocket(coopWsUrl(code));
  session.ws = ws;
  ws.addEventListener('message', (event) => coopOnMessage(event.data));
  ws.addEventListener('close', () => {
    if (coopSession === session && !session.started) {
      showToast('部屋への接続が切れました');
    }
  });
  ws.addEventListener('error', () => showToast('接続に失敗しました'));
  coopRenderLobby();
}

function coopStartSolo(): void {
  const session: CoopSession = {
    ws: null, code: 'SOLO', myId: 'm1', hostId: 'm1', members: ['m1'],
    format: 'party', difficulty: 'easy',
    readyFighters: {}, displayNames: { m1: coopMyDisplayName() },
    state: null, myCommands: {}, collectedCommands: {}, submittedOwners: new Set(),
    timer: null, deadline: 0, solo: true, started: false,
  };
  coopSession = session;
  session.readyFighters.m1 = coopMyFighters().map((f) => coopFighterSnapshot(f, 'm1'));
  coopRenderLobby();
}

function coopOnMessage(raw: string): void {
  if (!coopSession) return;
  let msg: any;
  try { msg = JSON.parse(raw); } catch (err) { return; }
  const s = coopSession;
  if (msg.type === 'joined') {
    s.myId = msg.you;
    s.hostId = msg.host;
    s.members = msg.members || [];
    s.displayNames[s.myId] = coopMyDisplayName();
    coopSend({ kind: 'hello', displayName: coopMyDisplayName() });
    if (coopIsHost()) coopBroadcastSettings();
    coopRenderLobby();
    return;
  }
  if (msg.type === 'member_joined') {
    s.members = msg.members || s.members;
    if (coopIsHost()) coopBroadcastSettings();
    coopRenderLobby();
    return;
  }
  if (msg.type === 'member_left') {
    s.members = msg.members || s.members;
    s.hostId = msg.host || s.hostId;
    delete s.readyFighters[msg.member];
    if (msg.hostChanged && coopIsHost() && s.started && s.state && !s.state.finished) {
      showToast('ホストを引き継ぎました');
      coopHostBeginTurn();
    } else if (s.started && coopIsHost()) {
      // 抜けた人のキャラはぼうぎょ扱いで続行する
      s.submittedOwners.add(msg.member);
      coopHostMaybeResolve();
    } else if (!s.started) {
      coopRenderLobby();
    }
    return;
  }
  if (msg.type === 'relay') {
    coopOnRelay(msg.from, msg.data);
  }
}

function coopOnRelay(from: string, data: any): void {
  if (!coopSession || !data || typeof data !== 'object') return;
  const s = coopSession;
  switch (data.kind) {
    case 'hello':
      s.displayNames[from] = String(data.displayName || from);
      if (coopIsHost()) coopBroadcastSettings();
      if (!s.started) coopRenderLobby();
      break;
    case 'settings':
      if (!coopIsHost()) {
        s.format = data.format === 'single' ? 'single' : 'party';
        s.difficulty = String(data.difficulty || 'easy');
        if (!s.started) coopRenderLobby();
      }
      break;
    case 'ready':
      s.readyFighters[from] = Array.isArray(data.fighters) ? data.fighters : [];
      if (data.displayName) s.displayNames[from] = String(data.displayName);
      if (!s.started) coopRenderLobby();
      break;
    case 'start':
      s.started = true;
      s.state = data.state;
      coopRenderBattle();
      break;
    case 'turn_start':
      s.state = data.state;
      s.myCommands = {};
      coopRenderBattle();
      coopStartTimer();
      break;
    case 'commands':
      if (coopIsHost() && s.state && data.turn === s.state.turn) {
        for (const action of data.actions || []) {
          s.collectedCommands[action.fighter] = { action: action.action, target: action.target };
        }
        s.submittedOwners.add(from);
        coopHostMaybeResolve();
      }
      break;
    case 'turn_result':
      s.state = data.state;
      coopPlayEvents(data.events || []);
      break;
    case 'stamp':
      coopShowStamp(from, String(data.stamp || ''));
      break;
  }
}

function coopHostStartBattle(): void {
  const s = coopSession;
  if (!s) return;
  const fighters: CoopFighterState[] = [];
  for (const member of s.members) {
    const list = s.readyFighters[member] || [];
    for (const f of list) fighters.push({ ...f, owner: member });
  }
  if (!fighters.length) { showToast('参加キャラがいません'); return; }
  s.state = coopInitialState(s.difficulty, fighters);
  s.started = true;
  coopSend({ kind: 'start', state: s.state });
  coopRenderBattle();
  coopHostBeginTurn();
}

function coopHostBeginTurn(): void {
  const s = coopSession;
  if (!s || !s.state || s.state.finished) return;
  s.collectedCommands = {};
  s.submittedOwners = new Set();
  s.myCommands = {};
  coopSend({ kind: 'turn_start', state: s.state });
  coopRenderBattle();
  coopStartTimer();
  coopHostMaybeResolve();
}

function coopHostMaybeResolve(): void {
  const s = coopSession;
  if (!s || !s.state || !coopIsHost()) return;
  const aliveOwners = new Set(s.state.fighters.filter((f) => f.hp > 0).map((f) => f.owner));
  const allSubmitted = Array.from(aliveOwners).every((owner) => owner === s.myId
    ? coopMyCommandsComplete()
    : s.submittedOwners.has(owner));
  if (allSubmitted) coopHostResolve();
}

function coopMyCommandsComplete(): boolean {
  const s = coopSession;
  if (!s || !s.state) return false;
  return s.state.fighters.every((f, i) => f.owner !== s.myId || f.hp <= 0 || !!s.myCommands[i]);
}

function coopHostResolve(): void {
  const s = coopSession;
  if (!s || !s.state) return;
  if (s.timer !== null) { window.clearInterval(s.timer); s.timer = null; }
  const commands: Record<number, { action: string; target?: string }> = { ...s.collectedCommands, ...s.myCommands };
  const events = coopResolveTurn(s.state, commands);
  coopSend({ kind: 'turn_result', events, state: s.state });
  coopPlayEvents(events);
}

function coopStartTimer(): void {
  const s = coopSession;
  if (!s) return;
  if (s.timer !== null) window.clearInterval(s.timer);
  s.deadline = Date.now() + 60000;
  s.timer = window.setInterval(() => {
    const el = document.getElementById('coop-timer');
    const left = Math.max(0, Math.ceil((s.deadline - Date.now()) / 1000));
    if (el) el.textContent = `コマンド受付中… 残り ${left} 秒`;
    if (left <= 0) {
      if (s.timer !== null) window.clearInterval(s.timer);
      s.timer = null;
      if (coopIsHost()) coopHostResolve();
    }
  }, 500);
}

// ---- 戦闘UI ----

function coopHpBar(hp: number, maxHp: number): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'background:#333;border-radius:6px;height:12px;overflow:hidden;margin:3px 0;';
  const fill = document.createElement('div');
  const pct = maxHp > 0 ? Math.max(0, Math.min(100, (hp / maxHp) * 100)) : 0;
  fill.style.cssText = `height:100%;width:${pct}%;background:${pct > 50 ? '#4caf50' : pct > 25 ? '#ffb300' : '#e53935'};transition:width .4s;`;
  wrap.append(fill);
  return wrap;
}

function coopRenderBattle(): void {
  const s = coopSession;
  if (!s || !s.state) return;
  const overlay = coopEnsureEl();
  overlay.style.display = 'flex';
  const body = document.getElementById('coop-body')!;
  body.textContent = '';
  const state = s.state;
  const def = coopBossDef(state.bossKey);

  const bossBox = document.createElement('div');
  bossBox.style.cssText = 'text-align:center;';
  const bossName = document.createElement('h2');
  bossName.textContent = state.bossName;
  bossBox.append(bossName);
  // ボスの3Dモデルを描画する（描画できない環境では名前だけ）
  const bossCanvas = document.createElement('canvas');
  bossCanvas.width = 220; bossCanvas.height = 170;
  bossCanvas.style.cssText = 'display:block;margin:0 auto;';
  bossBox.append(bossCanvas);
  coopRenderBossModel(bossCanvas, def);
  bossBox.append(coopHpBar(state.bossHp, state.bossMaxHp));
  bossBox.append(coopP(`HP ${state.bossHp} / ${state.bossMaxHp}`));
  if (state.shield > 0) bossBox.append(coopP(`シールド ${state.shield} / ${state.shieldMax}`));
  if (state.minions.length) {
    bossBox.append(coopP(`しもべ：${state.minions.map((m, i) => `${i + 1}体目 HP${m.hp}`).join('、')}`));
  }
  const telegraph = coopTelegraph(state);
  if (telegraph) {
    const t = coopP(`予告：${telegraph}`);
    t.style.cssText += 'color:#e65100;font-weight:bold;';
    bossBox.append(t);
  }
  body.append(bossBox);

  const timer = document.createElement('div');
  timer.id = 'coop-timer';
  timer.style.cssText = 'text-align:center;font-size:13px;color:#666;';
  body.append(timer);

  // 味方カード
  const cards = document.createElement('div');
  cards.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:10px 0;';
  state.fighters.forEach((f, i) => {
    const card = document.createElement('div');
    card.id = `coop-fighter-${i}`;
    const mine = f.owner === s.myId;
    card.style.cssText = `border:2px solid ${mine ? '#2b6cb0' : '#999'};border-radius:10px;padding:8px;width:150px;text-align:center;${f.hp <= 0 ? 'opacity:.45;' : ''}`;
    const icon = document.createElement('div');
    icon.style.cssText = 'font-size:13px;font-weight:bold;';
    icon.textContent = f.name;
    card.append(icon);
    card.append(coopP(`${s.displayNames[f.owner] || f.owner}${mine ? '（自分）' : ''} Lv${f.level}`));
    card.append(coopHpBar(f.hp, f.maxHp));
    card.append(coopP(`HP ${f.hp}/${f.maxHp} MP ${f.mp}/${f.maxMp}`));
    const status = document.createElement('div');
    status.id = `coop-fighter-status-${i}`;
    status.style.cssText = 'font-size:12px;color:#2b6cb0;min-height:16px;';
    card.append(status);
    cards.append(card);
  });
  body.append(cards);

  // コマンド
  const cmdBox = document.createElement('div');
  cmdBox.id = 'coop-commands';
  body.append(cmdBox);
  coopRenderCommands(cmdBox);

  // スタンプ
  const stampRow = document.createElement('div');
  stampRow.style.cssText = 'margin-top:10px;';
  for (const stamp of COOP_STAMPS) {
    stampRow.append(coopBtn(stamp, () => {
      coopShowStamp(s.myId, stamp);
      coopSend({ kind: 'stamp', stamp });
    }));
  }
  body.append(stampRow);

  const stampLog = document.createElement('div');
  stampLog.id = 'coop-stamp-log';
  stampLog.style.cssText = 'min-height:20px;font-size:13px;color:#555;';
  body.append(stampLog);

  const logEl = document.createElement('div');
  logEl.id = 'coop-log';
  logEl.style.cssText = 'margin-top:8px;font-size:13px;line-height:1.7;max-height:180px;overflow-y:auto;';
  body.append(logEl);

  body.append(coopBtn('戦闘をやめる', () => coopClose()));
}

const coopBossImageCache: Record<string, string> = {};

function coopRenderBossModel(canvas: HTMLCanvasElement, def: CoopBossDef): void {
  const cached = coopBossImageCache[def.key];
  if (cached) {
    const img = new Image();
    img.onload = () => {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.drawImage(img, 0, 0);
    };
    img.src = cached;
    return;
  }
  try {
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    renderer.setSize(220, 170, false);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 220 / 170, 0.1, 50);
    camera.position.set(0, 1.4, 4.2);
    camera.lookAt(0, 0.8, 0);
    scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const dir = new THREE.DirectionalLight(0xffffff, 1.2);
    dir.position.set(2, 4, 3);
    scene.add(dir);
    const model = def.build();
    scene.add(model);
    renderer.render(scene, camera);
    coopBossImageCache[def.key] = canvas.toDataURL('image/png');
    renderer.dispose();
  } catch (err) { /* 描画できない環境では名前表示のみ */ }
}

function coopRenderCommands(cmdBox: HTMLElement): void {
  const s = coopSession;
  if (!s || !s.state) return;
  cmdBox.textContent = '';
  const state = s.state;
  const myAlive = state.fighters.map((f, i) => ({ f, i })).filter(({ f }) => f.owner === s.myId && f.hp > 0);
  const next = myAlive.find(({ i }) => !s.myCommands[i]);
  if (!next) {
    cmdBox.append(coopP('コマンド送信済み。全員の選択を待っています…'));
    if (coopIsHost()) coopHostMaybeResolve();
    return;
  }
  const { f, i } = next;
  cmdBox.append(coopP(`${f.name} のコマンドを選んでください`));
  const targetSelect = document.createElement('select');
  targetSelect.style.cssText = 'font-size:14px;padding:6px;margin:4px 0;';
  const bossOpt = document.createElement('option');
  bossOpt.value = 'boss';
  bossOpt.textContent = state.bossName;
  targetSelect.append(bossOpt);
  state.minions.forEach((m, mi) => {
    const opt = document.createElement('option');
    opt.value = `minion${mi}`;
    opt.textContent = `しもべ${mi + 1}（HP${m.hp}）`;
    targetSelect.append(opt);
  });
  state.fighters.forEach((ally, ai) => {
    const opt = document.createElement('option');
    opt.value = `ally${ai}`;
    opt.textContent = `${ally.name}（HP${ally.hp}）`;
    targetSelect.append(opt);
  });
  cmdBox.append(coopP('対象：'), targetSelect);
  const choose = (action: string) => {
    s.myCommands[i] = { action, target: targetSelect.value };
    const statusEl = document.getElementById(`coop-fighter-status-${i}`);
    if (statusEl) statusEl.textContent = '選択済み';
    if (coopMyCommandsComplete()) {
      if (!s.solo) {
        coopSend({ kind: 'commands', turn: state.turn, actions: Object.entries(s.myCommands).map(([fighter, cmd]) => ({ fighter: Number(fighter), action: cmd.action, target: cmd.target })) });
      }
      if (coopIsHost()) coopHostMaybeResolve();
    }
    coopRenderCommands(cmdBox);
  };
  cmdBox.append(coopBtn('こうげき', () => choose('attack')));
  if (f.skill) {
    const skillBtn = coopBtn(`${f.skill.name}（MP${f.skill.mpCost}）`, () => choose('skill'));
    skillBtn.disabled = f.mp < (f.skill.mpCost || 0);
    cmdBox.append(skillBtn);
  }
  cmdBox.append(coopBtn('ぼうぎょ', () => choose('guard')));
}

function coopShowStamp(from: string, stamp: string): void {
  const el = document.getElementById('coop-stamp-log');
  if (!el || !coopSession) return;
  el.textContent = `${coopSession.displayNames[from] || from}：${stamp}`;
}

function coopPlayEvents(events: CoopEvent[]): void {
  const s = coopSession;
  if (!s || !s.state) return;
  const logEl = document.getElementById('coop-log');
  let delay = 0;
  for (const ev of events) {
    window.setTimeout(() => {
      if (logEl) {
        const line = document.createElement('div');
        line.textContent = ev.text;
        logEl.append(line);
        logEl.scrollTop = logEl.scrollHeight;
      }
      if (typeof (window as any).SFX !== 'undefined') {
        const sfx = (window as any).SFX;
        if (ev.kind === 'attack' && typeof sfx.hitBig === 'function') sfx.hitBig();
        if (ev.kind === 'heal' && typeof sfx.heal === 'function') sfx.heal();
        if (ev.kind === 'boss' && typeof sfx.hitBig === 'function') sfx.hitBig();
        if (ev.kind === 'down' && typeof sfx.down === 'function') sfx.down();
      }
      if (ev.target) {
        const idx = s.state!.fighters.findIndex((f) => f.name === ev.target);
        const card = document.getElementById(`coop-fighter-${idx}`);
        if (card) {
          card.style.transform = 'translateX(4px)';
          window.setTimeout(() => { card.style.transform = ''; }, 180);
        }
      }
    }, delay);
    delay += 550;
  }
  window.setTimeout(() => {
    if (!coopSession || !coopSession.state) return;
    if (coopSession.state.finished) {
      coopFinishBattle();
    } else {
      coopRenderBattle();
      if (coopIsHost()) coopHostBeginTurn();
    }
  }, delay + 300);
}

function coopFinishBattle(): void {
  const s = coopSession;
  if (!s || !s.state) return;
  if (s.timer !== null) { window.clearInterval(s.timer); s.timer = null; }
  const body = document.getElementById('coop-body');
  if (!body) return;
  body.textContent = '';
  const h = document.createElement('h2');
  h.textContent = s.state.victory ? '勝利！' : '敗北…';
  body.append(h);
  if (s.state.victory) {
    const rewards = coopGrantRewards(s.state.bossKey);
    rewards.forEach((line) => body.append(coopP(line)));
  } else {
    body.append(coopP('ギミックへの対処を相談して、もう一度挑戦しよう。'));
  }
  body.append(coopBtn('ロビーへ戻る', () => {
    s.started = false;
    s.state = null;
    s.readyFighters = {};
    if (s.solo) coopStartSolo();
    else coopRenderLobby();
  }));
  body.append(coopBtn('とじる', () => coopClose()));
  if (typeof (window as any).saveGame === 'function') (window as any).saveGame(false);
}

function coopGrantRewards(bossKey: string): string[] {
  const def = coopBossDef(bossKey);
  const lines: string[] = [];
  const flags: any = (window as any).storyFlags || ((window as any).storyFlags = {});
  const firstClear = !flags[`coopClear_${bossKey}`];
  flags[`coopClear_${bossKey}`] = true;

  if (typeof (window as any).coins === 'number') {
    (window as any).coins += def.coins;
    lines.push(`コイン ${def.coins} を手に入れた！`);
  }
  // 装備抽選
  const equipChance = firstClear
    ? (bossKey === 'easy' ? 0 : bossKey === 'normal' ? 0.5 : 1)
    : 0.3;
  if (Math.random() < equipChance) {
    const equipName = coopGrantStar5Equip();
    if (equipName) lines.push(`★5装備「${equipName}」を手に入れた！`);
  }
  if (firstClear && bossKey === 'easy') {
    lines.push('家具の素材として野いちごを3こ手に入れた！');
    if (typeof (window as any).addCompostBerries === 'function') (window as any).addCompostBerries(3);
  }
  if (firstClear) {
    if (coopRecruitMini(def.miniName)) {
      lines.push(`限定キャラ「${def.miniName}」が仲間になった！`);
    }
    if (bossKey === 'strongest') {
      lines.push('専用の証「カビの皇帝討伐の証」を手に入れた！');
      flags.coopEmperorProof = true;
    }
  }
  if (typeof (window as any).updateCurrencyUI === 'function') (window as any).updateCurrencyUI();
  return lines;
}

function coopGrantStar5Equip(): string | null {
  const keys = ['manpukuHat', 'moistNecklace', 'stickyApron'];
  const key = keys[Math.floor(Math.random() * keys.length)]!;
  const create = (window as any).createEffectEquipItem;
  if (typeof create !== 'function') return null;
  try {
    const item = create(key);
    if (!item) return null;
    if (Array.isArray((window as any).playerEquipInventory)) (window as any).playerEquipInventory.push(item);
    return item.name || key;
  } catch (err) {
    return null;
  }
}

function coopRecruitMini(miniName: string): boolean {
  const type = COOP_MINI_TYPES[miniName];
  if (!type) return false;
  const partyNow: any[] = (window as any).party || [];
  const boxNow: any[] = (window as any).box || [];
  if (partyNow.some((f) => f.name === miniName) || boxNow.some((f) => f.name === miniName)) return false;
  const stats = (typeof (window as any).calcRecruitStats === 'function')
    ? (window as any).calcRecruitStats(type.captureBaseHp, true)
    : { maxHp: type.captureBaseHp, hp: type.captureBaseHp, atk: 20 };
  const level = Math.max(1, Math.round((partyNow.reduce((sum, f) => sum + (f.level || 1), 0) / Math.max(1, partyNow.length)) || 1));
  const mpMax = (typeof (window as any).calcMaxMp === 'function') ? (window as any).calcMaxMp(level) : 30;
  const fighter: any = {
    name: miniName,
    isTrainer: false,
    color: type.color,
    element: type.element,
    typeRef: type,
    typeName: miniName,
    level,
    exp: 0,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    atk: stats.atk,
    rarity: 4,
    equips: { 頭: null, 服: null, 足: null },
    mp: mpMax,
    maxMp: mpMax,
  };
  if (typeof (window as any).initFreshness === 'function') (window as any).initFreshness(fighter);
  if (typeof (window as any).recruitDrawnAllyPermanently === 'function') {
    (window as any).recruitDrawnAllyPermanently(fighter);
    return true;
  }
  return false;
}

(window as any).CoopBattle = {
  openLobby: coopOpenLobby,
  // テスト用
  _initialState: coopInitialState,
  _resolveTurn: coopResolveTurn,
  _telegraph: coopTelegraph,
  _snapshot: coopFighterSnapshot,
  _bosses: COOP_BOSSES,
};
