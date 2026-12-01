const PVP_VERSION = 1;
const PVP_TIMEOUT_MS = 60_000;
const PVP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

let pvpSocket: WebSocket | null = null;
let pvpTimeout: number | null = null;
let pvpLocalNonce = 0;
let pvpRemoteNonce: number | null = null;
let pvpLocalName = '';
let pvpRemoteName = '';
let pvpLocalTeam: PvpTeam | null = null;
let pvpRemoteTeam: PvpTeam | null = null;
let pvpBattleState: PvpBattleState | null = null;
let pvpLocalActions: PvpAction[] | null = null;
let pvpRemoteActions: PvpAction[] | null = null;
let pvpParent = false;
let pvpFinished = false;

const pvpOverlay = document.getElementById('pvp-room-overlay') as HTMLDivElement | null;
const pvpSetup = document.getElementById('pvp-room-setup') as HTMLDivElement | null;
const pvpBattle = document.getElementById('pvp-battle-panel') as HTMLDivElement | null;
const pvpCodeInput = document.getElementById('pvp-room-code') as HTMLInputElement | null;
const pvpStatus = document.getElementById('pvp-room-status') as HTMLParagraphElement | null;
const pvpTeamView = document.getElementById('pvp-team-view') as HTMLDivElement | null;
const pvpActionsView = document.getElementById('pvp-actions') as HTMLDivElement | null;
const pvpSubmitButton = document.getElementById('pvp-submit-actions') as HTMLButtonElement | null;
const pvpReturnButton = document.getElementById('pvp-return') as HTMLButtonElement | null;
const pvpLog = document.getElementById('pvp-battle-log') as HTMLOListElement | null;

function pvpSetStatus(message: string): void {
  if (pvpStatus) pvpStatus.textContent = message;
}

function pvpReset(): void {
  if (pvpTimeout !== null) window.clearTimeout(pvpTimeout);
  pvpTimeout = null;
  pvpRemoteNonce = null;
  pvpRemoteName = '';
  pvpLocalTeam = null;
  pvpRemoteTeam = null;
  pvpBattleState = null;
  pvpLocalActions = null;
  pvpRemoteActions = null;
  pvpParent = false;
  pvpFinished = false;
  if (pvpLog) pvpLog.replaceChildren();
  if (pvpBattle) pvpBattle.hidden = true;
  if (pvpSetup) pvpSetup.hidden = false;
  if (pvpSubmitButton) pvpSubmitButton.disabled = false;
  if (pvpReturnButton) pvpReturnButton.hidden = true;
}

function pvpArmTimeout(message: string, onTimeout: () => void): void {
  if (pvpTimeout !== null) window.clearTimeout(pvpTimeout);
  pvpTimeout = window.setTimeout(() => {
    pvpTimeout = null;
    if (!pvpFinished) onTimeout();
  }, PVP_TIMEOUT_MS);
  pvpSetStatus(message);
}

function pvpRandomNonce(): number {
  const value = new Uint32Array(1);
  crypto.getRandomValues(value);
  return value[0]!;
}

function pvpGenerateRoomCode(): string {
  const random = new Uint8Array(4);
  crypto.getRandomValues(random);
  return Array.from(random, (value) => PVP_CODE_ALPHABET[value % PVP_CODE_ALPHABET.length]).join('');
}

function pvpWebSocketUrl(code: string): string {
  const configuredBase = window.PVP_WS_BASE_URL;
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const base = typeof configuredBase === 'string' && configuredBase.trim()
    ? configuredBase.trim().replace(/\/+$/, '')
    : `${protocol}//${location.host}`;
  const url = new URL('/ws/room', base);
  if (url.protocol === 'https:') url.protocol = 'wss:';
  else if (url.protocol === 'http:') url.protocol = 'ws:';
  if (url.protocol !== 'ws:' && url.protocol !== 'wss:') {
    throw new Error('VITE_PVP_WS_BASE_URL は http(s):// または ws(s):// のURLを指定してください。');
  }
  url.searchParams.set('code', code);
  return url.toString();
}

function pvpBuildLocalTeam(): PvpTeam {
  if (typeof getPlayerFighters !== 'function' || typeof getFreshnessEffects !== 'function') {
    throw new Error('パーティ情報を読み込めませんでした。ゲームを再読み込みしてください。');
  }
  const fighters = getPlayerFighters();
  if (fighters.length === 0) throw new Error('対戦できるキャラクターがいません。');

  const pvpFighters: PvpFighter[] = fighters.map((fighter) => {
    const skill = typeof getFighterSkillInfo === 'function' ? getFighterSkillInfo(fighter) : null;
    const skillUnlocked = fighter.level >= (window.SKILL_UNLOCK_LEVEL || 1);
    const pvpSkills: PvpSkill[] = skill && skill.role === 'attack' && skillUnlocked
      ? [{
          id: skill.name,
          name: skill.name,
          element: skill.effectElement || fighter.element || 'nature',
          dmgMult: typeof skill.dmgMult === 'number' ? skill.dmgMult : 1,
          critChance: typeof skill.critChance === 'number' ? skill.critChance : 0,
          mpCost: skill.mpCost || 0,
        }]
      : [];

    return {
      name: fighter.name,
      element: fighter.element || 'nature',
      hp: Math.max(0, Math.min(fighter.maxHp, fighter.hp)),
      maxHp: fighter.maxHp,
      mp: Math.max(0, fighter.mp),
      maxMp: fighter.maxMp,
      atk: fighter.atk * getFreshnessEffects(fighter).atkMult,
      spd: typeof fighter.spd === 'number' ? fighter.spd : 10,
      critChance: 0,
      skills: pvpSkills,
    };
  });
  if (!pvpFighters.some((fighter) => fighter.hp > 0)) {
    throw new Error('HPが残っているキャラクターがいないため、対戦できません。');
  }

  return { name: pvpLocalName, fighters: pvpFighters };
}

function pvpIsRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pvpReadRemoteTeam(value: unknown): PvpTeam {
  if (!pvpIsRecord(value) || typeof value.name !== 'string' || value.name.length > 40
      || !Array.isArray(value.fighters) || value.fighters.length < 1 || value.fighters.length > 8) {
    throw new Error('相手のパーティ情報が正しくありません。');
  }

  const fighters = value.fighters.map((entry): PvpFighter => {
    if (!pvpIsRecord(entry) || typeof entry.name !== 'string' || entry.name.length > 40
        || !Number.isFinite(entry.hp) || !Number.isFinite(entry.maxHp) || !Number.isFinite(entry.atk)
        || !Number.isFinite(entry.mp) || !Number.isFinite(entry.maxMp) || !Number.isFinite(entry.spd)
        || !Number.isFinite(entry.critChance) || !Array.isArray(entry.skills)
        || Number(entry.maxHp) <= 0 || Number(entry.hp) < 0 || Number(entry.hp) > Number(entry.maxHp)
        || Number(entry.maxMp) < 0 || Number(entry.mp) < 0 || Number(entry.mp) > Number(entry.maxMp)
        || Number(entry.atk) < 0 || Number(entry.spd) < 0
        || Number(entry.critChance) < 0 || Number(entry.critChance) > 1
        || (typeof entry.element === 'string' && !['fire', 'water', 'nature', 'dark', 'light'].includes(entry.element))) {
      throw new Error('相手のキャラクター情報が正しくありません。');
    }
    const skills = entry.skills.map((rawSkill): PvpSkill => {
      if (!pvpIsRecord(rawSkill) || typeof rawSkill.id !== 'string' || typeof rawSkill.name !== 'string'
          || typeof rawSkill.element !== 'string' || !Number.isFinite(rawSkill.dmgMult)
          || !Number.isFinite(rawSkill.critChance) || !Number.isFinite(rawSkill.mpCost)
          || !['fire', 'water', 'nature', 'dark', 'light'].includes(rawSkill.element)
          || Number(rawSkill.dmgMult) < 0 || Number(rawSkill.critChance) < 0
          || Number(rawSkill.critChance) > 1 || Number(rawSkill.mpCost) < 0) {
        throw new Error('相手の技情報が正しくありません。');
      }
      return {
        id: rawSkill.id,
        name: rawSkill.name,
        element: rawSkill.element as ElementKey,
        dmgMult: Number(rawSkill.dmgMult),
        critChance: Number(rawSkill.critChance),
        mpCost: Number(rawSkill.mpCost),
      };
    });
    return {
      name: entry.name,
      element: typeof entry.element === 'string' ? entry.element as ElementKey : 'nature',
      hp: Number(entry.hp),
      maxHp: Number(entry.maxHp),
      mp: Number(entry.mp),
      maxMp: Number(entry.maxMp),
      atk: Number(entry.atk),
      spd: Number(entry.spd),
      critChance: Number(entry.critChance),
      skills,
    };
  });
  if (!fighters.some((fighter) => fighter.hp > 0)) {
    throw new Error('相手のパーティにHPが残っているキャラクターがいません。');
  }
  return { name: value.name, fighters };
}

function pvpSend(message: object): void {
  if (!pvpSocket || pvpSocket.readyState !== WebSocket.OPEN) {
    throw new Error('通信が切れました。もう一度部屋に入り直してください。');
  }
  pvpSocket.send(JSON.stringify(message));
}

function pvpSendHello(): void {
  pvpLocalNonce = pvpRandomNonce();
  pvpSend({ t: 'hello', v: PVP_VERSION, nonce: pvpLocalNonce, name: pvpLocalName });
}

function pvpSendParty(): void {
  if (!pvpLocalTeam) pvpLocalTeam = pvpBuildLocalTeam();
  pvpSend({ t: 'party', fighters: pvpLocalTeam.fighters });
}

function pvpStartBattle(): void {
  if (!pvpLocalTeam || !pvpRemoteTeam || pvpRemoteNonce === null || pvpBattleState) return;
  pvpParent = pvpLocalNonce > pvpRemoteNonce;
  pvpBattleState = {
    parent: pvpParent ? pvpLocalTeam : pvpRemoteTeam,
    child: pvpParent ? pvpRemoteTeam : pvpLocalTeam,
    round: 1,
  };
  if (pvpSetup) pvpSetup.hidden = true;
  if (pvpBattle) pvpBattle.hidden = false;
  pvpSetStatus(`${pvpRemoteName} と対戦中 — 1ターン目`);
  pvpRenderBattle();
}

function pvpAppendLog(message: string): void {
  if (!pvpLog) return;
  const item = document.createElement('li');
  item.textContent = message;
  pvpLog.appendChild(item);
  pvpLog.scrollTop = pvpLog.scrollHeight;
}

function pvpRenderTeam(team: PvpTeam, heading: string): HTMLElement {
  const section = document.createElement('section');
  section.className = 'pvp-team';
  const title = document.createElement('h3');
  title.textContent = `${heading} — ${team.name}`;
  section.appendChild(title);

  team.fighters.forEach((fighter) => {
    const card = document.createElement('div');
    card.className = `pvp-fighter${fighter.hp <= 0 ? ' is-fainted' : ''}`;
    const name = document.createElement('strong');
    name.textContent = `${fighter.name} (${fighter.element})`;
    const hp = document.createElement('span');
    hp.textContent = `HP ${fighter.hp}/${fighter.maxHp}`;
    const meter = document.createElement('progress');
    meter.max = Math.max(1, fighter.maxHp);
    meter.value = Math.max(0, fighter.hp);
    meter.setAttribute('aria-label', `${fighter.name} HP`);
    const mp = document.createElement('span');
    mp.textContent = `MP ${fighter.mp}/${fighter.maxMp}`;
    card.append(name, hp, meter, mp);
    if (fighter.hp <= 0) {
      const fainted = document.createElement('span');
      fainted.className = 'pvp-fainted-label';
      fainted.textContent = 'たおれた';
      card.appendChild(fainted);
    }
    section.appendChild(card);
  });
  return section;
}

function pvpRenderBattle(): void {
  if (!pvpBattleState || !pvpTeamView) return;
  const ownSide: PvpSide = pvpParent ? 'parent' : 'child';
  const ownTeam = ownSide === 'parent' ? pvpBattleState.parent : pvpBattleState.child;
  const otherTeam = ownSide === 'parent' ? pvpBattleState.child : pvpBattleState.parent;
  pvpTeamView.replaceChildren(
    pvpRenderTeam(ownTeam, 'あなた'),
    pvpRenderTeam(otherTeam, 'あいて'),
  );
  pvpRenderActions(ownTeam, otherTeam);
}

function pvpRenderActions(ownTeam: PvpTeam, otherTeam: PvpTeam): void {
  if (!pvpActionsView || !pvpSubmitButton) return;
  pvpActionsView.replaceChildren();
  pvpSubmitButton.hidden = Boolean(pvpLocalActions);
  if (pvpLocalActions) {
    pvpSubmitButton.disabled = true;
    pvpSetStatus(`あいての選択をまっています… (${Math.ceil(PVP_TIMEOUT_MS / 1000)}秒)`);
    return;
  }
  pvpSubmitButton.disabled = false;

  ownTeam.fighters.forEach((fighter, fighterIdx) => {
    if (fighter.hp <= 0) return;
    const row = document.createElement('label');
    row.className = 'pvp-action-row';
    const name = document.createElement('span');
    name.textContent = fighter.name;
    const action = document.createElement('select');
    action.dataset.fighterIdx = String(fighterIdx);
    action.setAttribute('aria-label', `${fighter.name}の行動`);
    const attack = document.createElement('option');
    attack.value = 'attack';
    attack.textContent = 'こうげき';
    action.appendChild(attack);
    const skill = fighter.skills[0];
    if (skill) {
      const skillOption = document.createElement('option');
      skillOption.value = 'skill';
      skillOption.textContent = `${skill.name} (MP ${skill.mpCost})`;
      skillOption.disabled = fighter.mp < skill.mpCost;
      action.appendChild(skillOption);
    }
    const defend = document.createElement('option');
    defend.value = 'defend';
    defend.textContent = 'ぼうぎょ';
    action.appendChild(defend);

    const target = document.createElement('select');
    target.dataset.targetFor = String(fighterIdx);
    target.setAttribute('aria-label', `${fighter.name} のターゲット`);
    otherTeam.fighters.forEach((opponent, targetIdx) => {
      if (opponent.hp <= 0) return;
      const option = document.createElement('option');
      option.value = String(targetIdx);
      option.textContent = `${opponent.name} (HP ${opponent.hp})`;
      target.appendChild(option);
    });
    target.disabled = target.options.length === 0;
    action.addEventListener('change', () => {
      target.disabled = action.value === 'defend' || target.options.length === 0;
    });
    row.append(name, action, target);
    pvpActionsView.appendChild(row);
  });
}

function pvpCollectActions(): PvpAction[] {
  if (!pvpBattleState) throw new Error('対戦状態がありません。');
  const ownTeam = pvpParent ? pvpBattleState.parent : pvpBattleState.child;
  const controls = pvpActionsView?.querySelectorAll<HTMLSelectElement>('select[data-fighter-idx]') || [];
  return Array.from(controls, (control) => {
    const fighterIdx = Number(control.dataset.fighterIdx);
    if (control.value === 'defend') return { fighterIdx, type: 'defend' as const };
    const target = pvpActionsView?.querySelector<HTMLSelectElement>(`select[data-target-for="${fighterIdx}"]`);
    if (!target || target.disabled || target.value === '') {
      throw new Error(`${ownTeam.fighters[fighterIdx]!.name} のターゲットを選んでください。`);
    }
    if (control.value === 'skill') {
      const skill = ownTeam.fighters[fighterIdx]!.skills[0];
      if (!skill || ownTeam.fighters[fighterIdx]!.mp < skill.mpCost) {
        throw new Error('とくぎに必要なMPが足りません。');
      }
      return { fighterIdx, type: 'skill' as const, targetIdx: Number(target.value), skillId: skill.id };
    }
    return { fighterIdx, type: 'attack' as const, targetIdx: Number(target.value) };
  });
}

function pvpResolveIfReady(): void {
  if (!pvpBattleState || !pvpLocalActions || !pvpRemoteActions || pvpFinished) return;
  if (pvpTimeout !== null) window.clearTimeout(pvpTimeout);
  pvpTimeout = null;
  try {
    const parentActions = pvpParent ? pvpLocalActions : pvpRemoteActions;
    const childActions = pvpParent ? pvpRemoteActions : pvpLocalActions;
    const roundSeed = pvpRoundSeed(pvpLocalNonce, pvpRemoteNonce!, pvpBattleState.round);
    const result = resolvePvpRound(pvpBattleState, parentActions, childActions, roundSeed);
    pvpBattleState = result.state;
    result.events.forEach((event) => {
      const team = event.side === 'parent' ? pvpBattleState!.parent : pvpBattleState!.child;
      const fighter = team.fighters[event.fighterIdx];
      if (event.type === 'defend' && fighter) {
        pvpAppendLog(`${fighter.name} は ぼうぎょの構え！`);
      } else if (event.type === 'damage' && fighter) {
        const targetTeam = event.side === 'parent' ? pvpBattleState!.child : pvpBattleState!.parent;
        const target = targetTeam.fighters[event.targetIdx!]!;
        const weakness = event.affinity! > 1 ? ' 効果ばつぐん！' : event.affinity! < 1 ? ' いまひとつ…' : '';
        const critical = event.critical ? ' 会心！' : '';
        pvpAppendLog(`${fighter.name} の ${event.moveName}！ ${target.name} に ${event.damage} ダメージ。${critical}${weakness}`);
      } else if (event.type === 'faint' && fighter) {
        pvpAppendLog(`${fighter.name} は たおれた！`);
      }
    });

    pvpLocalActions = null;
    pvpRemoteActions = null;
    pvpRenderBattle();
    if (pvpBattleState.winner) {
      const localWinner = (pvpBattleState.winner === 'parent') === pvpParent;
      pvpFinish(localWinner ? '勝利！' : '敗北…');
      return;
    }
    pvpSetStatus(`${pvpBattleState.round}ターン目 — 行動をえらんでください`);
  } catch (error) {
    pvpAbort(error instanceof Error ? error.message : '対戦を続けられません。');
  }
}

function pvpFinish(message: string): void {
  if (pvpFinished) return;
  pvpFinished = true;
  if (pvpTimeout !== null) window.clearTimeout(pvpTimeout);
  pvpTimeout = null;
  pvpSetStatus(message);
  if (pvpSubmitButton) pvpSubmitButton.hidden = true;
  if (pvpReturnButton) pvpReturnButton.hidden = false;
  if (pvpSocket && pvpSocket.readyState < WebSocket.CLOSING) pvpSocket.close();
}

function pvpAbort(message: string): void {
  pvpFinish(message);
}

function pvpHandleMessage(data: string): void {
  if (data === 'start') {
    pvpSendHello();
    pvpArmTimeout('相手の情報を待っています…', () => pvpAbort('相手の応答がありません。対戦を中止しました。'));
    return;
  }
  if (data === 'left') {
    if (pvpBattleState) pvpFinish('相手が退出しました。あなたの勝ちです！');
    else pvpAbort('相手が退出しました。部屋に入り直してください。');
    return;
  }

  let message: unknown;
  try {
    message = JSON.parse(data);
  } catch {
    throw new Error('相手から読み取れないメッセージが届きました。');
  }
  if (!pvpIsRecord(message) || typeof message.t !== 'string') {
    throw new Error('相手のメッセージ形式が正しくありません。');
  }

  if (message.t === 'hello') {
    if (message.v !== PVP_VERSION) {
      pvpAbort('相手の対戦バージョンが違います。');
      return;
    }
    if (!Number.isInteger(message.nonce) || Number(message.nonce) < 0 || Number(message.nonce) > 0xffffffff
        || typeof message.name !== 'string' || message.name.length > 40) {
      throw new Error('相手の接続情報が正しくありません。');
    }
    pvpRemoteNonce = Number(message.nonce);
    pvpRemoteName = message.name || 'あいて';
    if (pvpRemoteNonce === pvpLocalNonce) {
      pvpSendHello();
      pvpArmTimeout('接続を調整しています…', () => pvpAbort('接続が確立できませんでした。'));
      return;
    }
    pvpSendParty();
    pvpArmTimeout('パーティ情報を交換しています…', () => pvpAbort('相手のパーティ情報が届きません。'));
    return;
  }
  if (message.t === 'party') {
    if (pvpRemoteNonce === null || pvpLocalTeam === null) {
      throw new Error('相手のパーティ情報を受け取る順番が正しくありません。');
    }
    pvpRemoteTeam = pvpReadRemoteTeam({ name: pvpRemoteName, fighters: message.fighters });
    pvpStartBattle();
    return;
  }
  if (message.t === 'cmd') {
    if (!pvpBattleState || pvpRemoteActions || message.round !== pvpBattleState.round
        || !Array.isArray(message.actions)) {
      throw new Error('相手のターン情報が正しくありません。');
    }
    pvpRemoteActions = message.actions as PvpAction[];
      pvpArmTimeout('相手の選択を受け取りました。行動を決めてください…', () => pvpFinish('時間切れです。相手の勝ちです。'));
    pvpResolveIfReady();
    return;
  }
  throw new Error('相手から未対応のメッセージが届きました。');
}

function pvpConnect(code: string): void {
  if (pvpSocket) return;
  pvpReset();
  try {
    pvpLocalName = typeof TRAINER !== 'undefined' && TRAINER.name ? TRAINER.name : 'プレイヤー';
    pvpLocalTeam = pvpBuildLocalTeam();
  } catch (error) {
    pvpSetStatus(error instanceof Error ? error.message : 'パーティを読み込めませんでした。');
    return;
  }

  let socket: WebSocket;
  try {
    socket = new WebSocket(pvpWebSocketUrl(code));
  } catch {
    pvpSetStatus('接続先URLを確認してください。');
    return;
  }
  pvpSocket = socket;
  pvpArmTimeout('サーバーに接続しています…', () => pvpAbort('接続がタイムアウトしました。'));

  socket.addEventListener('open', () => {
    pvpArmTimeout('相手が入室するのを待っています…', () => pvpAbort('相手が見つかりませんでした。'));
  });
  socket.addEventListener('message', (event) => {
    try {
      pvpHandleMessage(String(event.data));
    } catch (error) {
      pvpAbort(error instanceof Error ? error.message : '通信内容を確認できませんでした。');
    }
  });
  socket.addEventListener('error', () => {
    pvpSetStatus('接続エラーです。接続先とネットワークを確認してください。');
  });
  socket.addEventListener('close', (event) => {
    if (pvpTimeout !== null) window.clearTimeout(pvpTimeout);
    pvpTimeout = null;
    if (pvpSocket === socket) pvpSocket = null;
    else return;
    if (pvpFinished) return;
    if (event.code === 1007) pvpSetStatus('部屋コードが正しくありません。');
    else if (event.code === 1008) pvpSetStatus('その部屋は満員です。');
    else pvpSetStatus('通信が切れました。部屋に入り直してください。');
  });
}

function pvpJoinFromInput(): void {
  const code = pvpCodeInput?.value.trim().toUpperCase() || '';
  if (!/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/.test(code)) {
    pvpSetStatus('部屋コードは英大文字と数字の4文字で入力してください。');
    return;
  }
  if (pvpCodeInput) pvpCodeInput.value = code;
  pvpConnect(code);
}

function pvpOpen(): void {
  if (!pvpOverlay) return;
  pvpReset();
  pvpSetStatus('部屋を作るか、友だちのコードを入力してください。');
  pvpOverlay.hidden = false;
  pvpCodeInput?.focus();
  pvpWarmBackend();
}

function pvpWarmBackend(): void {
  try {
    const url = new URL(pvpWebSocketUrl(''));
    url.pathname = '/health';
    url.search = '';
    url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
    void fetch(url.toString(), { mode: 'no-cors' }).then(() => {
      if (!pvpSocket) pvpSetStatus('サーバーに接続しました。部屋を作るか、コードを入力してください。');
    }).catch(() => {
      if (!pvpSocket) pvpSetStatus('サーバーの起動を確認できませんでした。接続時に再試行します。');
    });
  } catch (error) {
    pvpSetStatus(error instanceof Error ? error.message : '接続先を確認してください。');
  }
}

function pvpClose(): void {
  if (pvpSocket && pvpSocket.readyState < WebSocket.CLOSING) pvpSocket.close();
  if (pvpTimeout !== null) window.clearTimeout(pvpTimeout);
  pvpTimeout = null;
  if (pvpOverlay) pvpOverlay.hidden = true;
  pvpSocket = null;
}

function initOnlineRoom(): void {
  document.getElementById('btn-open-pvp')?.addEventListener('click', pvpOpen);
  document.getElementById('pvp-create-room')?.addEventListener('click', () => {
    const code = pvpGenerateRoomCode();
    if (pvpCodeInput) pvpCodeInput.value = code;
    pvpSetStatus(`部屋コード ${code} を友だちに伝えてください。接続しています…`);
    pvpConnect(code);
  });
  document.getElementById('pvp-join-room')?.addEventListener('click', pvpJoinFromInput);
  document.getElementById('pvp-close')?.addEventListener('click', pvpClose);
  pvpCodeInput?.addEventListener('input', () => {
    pvpCodeInput.value = pvpCodeInput.value.toUpperCase().replace(/[^ABCDEFGHJKLMNPQRSTUVWXYZ23456789]/g, '').slice(0, 4);
  });
  pvpSubmitButton?.addEventListener('click', () => {
    if (!pvpBattleState || pvpLocalActions || pvpFinished) return;
    try {
      pvpLocalActions = pvpCollectActions();
      const round = pvpBattleState.round;
      pvpSend({ t: 'cmd', round, actions: pvpLocalActions });
      pvpRenderActions(
        pvpParent ? pvpBattleState.parent : pvpBattleState.child,
        pvpParent ? pvpBattleState.child : pvpBattleState.parent,
      );
      pvpArmTimeout('相手の選択をまっています…', () => pvpFinish('相手が応答しませんでした。あなたの勝ちです！'));
      pvpResolveIfReady();
    } catch (error) {
      pvpLocalActions = null;
      pvpSetStatus(error instanceof Error ? error.message : '行動を送信できませんでした。');
    }
  });
  pvpReturnButton?.addEventListener('click', pvpClose);
}

initOnlineRoom();
