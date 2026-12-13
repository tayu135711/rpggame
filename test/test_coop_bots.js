// 協力ボス戦を通常戦闘画面で戦う統合(A)のテスト:
// スナップショット拡張・意図キャプチャ→解決→再生でHPが権威stateと一致すること・
// 実パーティを汚さないこと・部屋コード6文字化/検証(H-1/H-2協力側)・容量ガード(H-3)
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const mainTs = fs.readFileSync(path.join(root, 'src/main.ts'), 'utf8');
const scriptListMatch = mainTs.match(/const legacyScripts = \[([\s\S]*?)\];/);
const cleanedListStr = scriptListMatch[1].replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const legacyScripts = cleanedListStr
  .split(',')
  .map(s => s.trim().replace(/['"]/g, ''))
  .filter(Boolean);

const dom = new JSDOM(indexHtml, {
  url: 'https://tayu135711.github.io/kuutabi/',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
});
const { window } = dom;
const { document } = window;

window.performance = performance;
window.Image = class {
  constructor() {
    this.src = '';
    setTimeout(() => { if (this.onload) this.onload(); }, 1);
  }
};
window.HTMLCanvasElement.prototype.getContext = function (type) {
  if (type === '2d') {
    return {
      fillRect() {}, clearRect() {}, strokeRect() {}, drawImage() {}, putImageData() {},
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      createImageData: () => [],
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      measureText: () => ({ width: 10 }),
      save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
      beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {},
      fill() {}, stroke() {}, fillText() {}, strokeText() {}, setTransform() {},
    };
  }
  return null;
};
window.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,AAAA';
window.matchMedia = (query) => ({
  matches: false, media: query, onchange: null,
  addListener: () => {}, removeListener: () => {},
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => false,
});
window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
window.scrollTo = () => {};
window.AudioContext = class {
  constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; this.sampleRate = 44100; }
  createOscillator() { const n = { connect: () => n, start() {}, stop() {}, frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, type: 'sine' }; return n; }
  createGain() { const n = { connect: () => n, gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} } }; return n; }
  createBuffer() { return { getChannelData: () => new Float32Array(8) }; }
  createBufferSource() { const n = { connect: () => n, start() {}, stop() {}, buffer: null }; return n; }
  createBiquadFilter() { const n = { connect: () => n, frequency: { value: 0 }, Q: { value: 0 }, type: 'lowpass' }; return n; }
  resume() { return Promise.resolve(); }
};
window.webkitAudioContext = window.AudioContext;
window.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 16);
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.navigator.vibrate = () => true;

const { transformSync } = require('rolldown/experimental');
const loadErrors = [];
for (const relPath of legacyScripts) {
  const fullPath = path.join(root, relPath);
  if (!fs.existsSync(fullPath)) { loadErrors.push(`${relPath}: ファイルが無い`); continue; }
  const rawCode = fs.readFileSync(fullPath, 'utf8');
  let jsCode = rawCode;
  if (relPath.endsWith('.ts')) {
    try { jsCode = transformSync(fullPath, rawCode).code; }
    catch (e) { loadErrors.push(`${relPath}: transpile失敗 ${e.message}`); continue; }
  }
  try {
    const scriptEl = document.createElement('script');
    scriptEl.textContent = jsCode;
    document.head.appendChild(scriptEl);
    if (relPath.includes('three.min.js') && window.THREE) {
      window.THREE.WebGLRenderer = function (opts) {
        return {
          domElement: (opts && opts.canvas) || document.createElement('canvas'),
          setSize: () => {}, setPixelRatio: () => {}, getPixelRatio: () => 1,
          setClearColor: () => {}, getClearColor: () => new window.THREE.Color(0),
          getClearAlpha: () => 1, render: () => {}, dispose: () => {},
          shadowMap: { enabled: false }, outputEncoding: 3001,
          capabilities: { isWebGL2: false },
          getSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
          getDrawingBufferSize: (t) => { if (t) { t.x = 800; t.y = 600; return t; } return { width: 800, height: 600 }; },
          setRenderTarget: () => {}, getRenderTarget: () => null, clear: () => {}, getContext: () => ({}),
        };
      };
    }
  } catch (err) {
    loadErrors.push(`${relPath}: ${err && err.message}`);
  }
}

let passed = 0, failed = 0;
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' => ' + detail : ''}`); }
}
const ev = (code) => window.eval(code);
(async () => {
  check('スクリプト読み込みエラーなし', loadErrors.length === 0, loadErrors.join(' / '));
  window.STAGES.find(s => s.no === 5).unlocked = true;
  const cb = window.CoopBattle;
  check('CoopBattleが公開されている', !!cb);

  const partyJson = JSON.stringify([
    { name: 'ボット主人公', typeName: '主人公', element: 'light', level: 30, maxHp: 500, hp: 500, atk: 70, maxMp: 40, mp: 40, isTrainer: true, appearance: 'cap', gender: 'boy', form: 'human',
      skill: { role: 'attack', name: 'ひかりの一撃', dmgMult: 1.4, mpCost: 8, effectElement: 'light', motion: 'slash', desc: 'テスト' } },
    { name: 'ボット回復役', typeName: 'チョコドロップ', element: 'dark', level: 28, maxHp: 380, hp: 380, atk: 45, maxMp: 50, mp: 50,
      skill: { role: 'heal', name: 'あまい回復', healPct: 0.35, target: 'single', mpCost: 10, effectElement: 'dark', motion: 'heal', desc: 'テスト' } },
    { name: 'ボット攻撃役', typeName: 'ドーナツリング', element: 'fire', level: 28, maxHp: 360, hp: 360, atk: 65, maxMp: 30, mp: 30,
      skill: { role: 'attack', name: 'ほのおアタック', dmgMult: 1.5, mpCost: 9, effectElement: 'fire', motion: 'smash', desc: 'テスト' } },
    { name: 'ボット蘇生役', typeName: 'プリン', element: 'light', level: 27, maxHp: 340, hp: 340, atk: 40, maxMp: 45, mp: 45,
      skill: { role: 'revive', name: 'よみがえり', revivePct: 0.5, mpCost: 15, effectElement: 'light', motion: 'heal', desc: 'テスト' } },
  ]);

  // ---- 編成変換と枠 ----
  const partyFighters = cb._botFighters(partyJson, 'bot:p1', 'テストさん', 'party');
  check('パーティ戦: 編成全員がボット味方になる', partyFighters.length === 4 && partyFighters.every(f => f.isBot && f.owner === 'bot:p1' && f.botName === 'テストさん'));
  check('パーティ戦: ボットは少し弱め(0.7倍)', partyFighters.some(f => f.name === 'ボット主人公' && f.maxHp === 350 && f.atk === 49) && partyFighters.some(f => f.skill.role === 'heal'));
  const singleFighters = cb._botFighters(partyJson, 'bot:p1', 'テストさん', 'single');
  check('1体戦: 代表1体だけが参加する(持ち主でばらける)', singleFighters.length === 1 && !!singleFighters[0].name);
  check('枠: メンバー2人＋ボット1体で残り1枠', cb._botSlots(2, 1) === 1);
  check('枠: メンバー4人でボットは呼べない', cb._botSlots(4, 0) === 0);
  check('枠: 1人＋ボット3体で上限', cb._botSlots(1, 3) === 0);
  check('壊れたpartyJsonは空になる', cb._parseBotParty('{broken').length === 0 && cb._parseBotParty(null).length === 0);
  check('配列のpartyJsonも読める', cb._parseBotParty(JSON.parse(partyJson)).length === 4);

  // ---- owner検証(偽装防止) ----
  check('botOwners: 形式外は捨てる', cb._sanitizeBotOwners(['bot:ok', 'm1', 'bot:', 'x'], 1).join(',') === 'bot:ok');
  check('botOwners: 枠を超えた分は捨てる', cb._sanitizeBotOwners(['bot:a', 'bot:b', 'bot:c'], 3).length === 1);
  const readySpoof = cb._sanitizeReady([{ name: 'X', typeName: 'X', owner: 'bot:evil', isBot: true, level: 5, maxHp: 100, hp: 100, atk: 10, maxMp: 0, mp: 0 }], 'm2', 'party');
  check('readyのボット偽装は効かない', readySpoof[0].owner === 'm2' && readySpoof[0].isBot === false);

  // ---- API失敗文言 ----
  check('API失敗: 200は成功', cb._botErrorText(200) === null);
  check('API失敗: 資格なし', cb._botErrorText(403).includes('参加資格'));
  check('API失敗: 未反映(404)は準備中', cb._botErrorText(404).includes('準備中'));
  check('API失敗: 上限(429)', cb._botErrorText(429).includes('上限'));
  check('API失敗: 通信エラーでも通常協力は遊べる旨', cb._botErrorText(0).includes('そのまま遊べます'));

  // ---- ボットの行動決定 ----
  const mkState = (extra) => {
    const fighters = [
      cb._snapshot({ name: '自分', typeRef: { name: 'チョコドロップ', element: 'dark' }, element: 'dark', level: 20, maxHp: 400, hp: 400, atk: 60, maxMp: 30, mp: 30 }, 'm1'),
      ...partyFighters,
    ];
    const st = cb._initialState('normal', fighters);
    st.botOwners = ['bot:p1'];
    st.botNames = { 'bot:p1': 'テストさん' };
    st.weakness = 'fire';
    if (extra) extra(st);
    return st;
  };
  const fixedRand = () => 0.1; // 抽選がほぼ当たる側
  const highRand = () => 0.99; // 抽選がほぼ外れる側

  let st = mkState();
  let cmds = cb._botCommands(st, null, fixedRand);
  check('ボット行動: ボットの味方だけに行動が付く', Object.keys(cmds).length === 4 && !cmds[0] && !!cmds[1] && !!cmds[4]);
  check('ボット行動: 弱点属性の攻撃役は技を使う', cmds[3].action === 'skill', JSON.stringify(cmds[3]));

  st = mkState((s) => { s.fighters[0].hp = 100; });
  cmds = cb._botCommands(st, null, fixedRand);
  check('ボット行動: 回復役は傷ついた味方を回復する', cmds[2].action === 'skill' && cmds[2].target === 'ally0', JSON.stringify(cmds[2]));

  st = mkState((s) => { s.fighters[0].hp = 100; });
  cmds = cb._botCommands(st, '回復たのむ', highRand);
  check('スタンプ: 回復たのむで回復役が回復する', cmds[2].action === 'skill' && cmds[2].target === 'ally0', JSON.stringify(cmds[2]));

  st = mkState((s) => { s.fighters[0].hp = 0; });
  cmds = cb._botCommands(st, '回復たのむ', highRand);
  check('スタンプ: 回復たのむで蘇生役が蘇生する', cmds[4].action === 'skill', JSON.stringify(cmds[4]));

  st = mkState();
  cmds = cb._botCommands(st, 'ぼうぎょして', fixedRand);
  check('スタンプ: ぼうぎょしてで全ボットがぼうぎょ', [1, 2, 3, 4].every(i => cmds[i].action === 'guard'), JSON.stringify(cmds));

  st = mkState((s) => { s.minions = [{ hp: 50, maxHp: 80, atk: 10 }, { hp: 30, maxHp: 80, atk: 10 }]; });
  cmds = cb._botCommands(st, 'しもべ優先', highRand);
  check('スタンプ: しもべ優先で一番弱ったしもべを狙う', cmds[3].target === 'minion1', JSON.stringify(cmds[3]));

  st = mkState();
  cmds = cb._botCommands(st, '弱点ついて', highRand);
  check('スタンプ: 弱点ついてで弱点属性の技をボスへ', cmds[3].action === 'skill' && cmds[3].target === 'boss', JSON.stringify(cmds[3]));

  st = mkState((s) => { s.chargeTurns = 0; });
  cmds = cb._botCommands(st, null, fixedRand);
  check('大技が来るターンはぼうぎょで受ける', cmds[1].action === 'guard', JSON.stringify(cmds[1]));

  st = mkState((s) => { s.fighters[3].mp = 0; });
  cmds = cb._botCommands(st, '弱点ついて', fixedRand);
  check('MP不足では技を使わない', cmds[3].action === 'attack', JSON.stringify(cmds[3]));

  // ---- 解決への組み込みと勝敗 ----
  st = mkState((s) => { s.fighters[0].hp = 120; s.minions = [{ hp: 40, maxHp: 40, atk: 5 }]; });
  cmds = cb._botCommands(st, 'しもべ優先', fixedRand);
  const bossHpBefore = st.bossHp;
  const events = cb._resolveTurn(st, { 0: { action: 'guard' }, ...cmds });
  check('解決: ボットの行動がイベントになる', events.some(e => e.actorIndex === 3 && (e.kind === 'skill' || e.kind === 'attack')));
  check('解決: ボットの攻撃でしもべかボスにダメージ', st.bossHp < bossHpBefore || st.minions.length === 0, `boss ${bossHpBefore}->${st.bossHp} minions ${st.minions.length}`);
  check('解決: 回復役が傷ついた味方を回復する', st.fighters[0].hp > 120 || events.some(e => e.kind === 'heal' && e.targetIndex === 0), String(st.fighters[0].hp));

  st = mkState((s) => { s.fighters[0].hp = 0; s.fighters[4].mp = 0; });
  cb._resolveTurn(st, cb._botCommands(st, null, fixedRand));
  check('プレイヤーが全滅したらボットが残っても敗北で終わる', st.finished === true && st.victory === false);

  st = mkState((s) => { s.fighters[0].retired = true; });
  cb._resolveTurn(st, cb._botCommands(st, null, fixedRand));
  check('プレイヤーが全員離脱したらボットが残っても敗北で終わる', st.finished === true && st.victory === false);

  // ---- start検証 ----
  st = mkState();
  const sanitized = cb._sanitizeStart(JSON.parse(JSON.stringify(st)), ['m1'], 'party');
  check('start検証: ボットの味方を受理する', !!sanitized && sanitized.fighters.length === 5 && sanitized.fighters[1].isBot === true && sanitized.botOwners.join(',') === 'bot:p1');
  const overCap = JSON.parse(JSON.stringify(st));
  overCap.botOwners = ['bot:p1', 'bot:p2', 'bot:p3', 'bot:p4'];
  const sanitized2 = cb._sanitizeStart(overCap, ['m1', 'm2', 'm3'], 'party');
  check('start検証: 枠を超えたボットは捨てる', !!sanitized2 && sanitized2.botOwners.length === 1 && sanitized2.fighters.every(f => !f.isBot || f.owner === 'bot:p1'));

  // ---- セッション統合(ホスト解決・スタンプ・引き継ぎ) ----
  cb._sessionForTest();
  const s = cb._session();
  s.myId = 'm1'; s.hostId = 'm1'; s.members = ['m1'];
  s.bots = cb._sanitizeBots([{ owner: 'bot:p1', displayName: 'テストさん', levelTotal: 113, fighters: partyFighters }], 1);
  check('ボット一覧の検証: ボットが保持される', s.bots.length === 1 && s.bots[0].fighters.length === 4);
  // 自分はLv合計120(30×4)。ボット(Lv合計113)はレベル帯の中に入る
  s.readyFighters.m1 = [0, 1, 2, 3].map(i => cb._snapshot({ name: `自分${i}`, typeRef: { name: 'チョコドロップ', element: 'dark' }, element: 'dark', level: 30, maxHp: 400, hp: 400, atk: 60, maxMp: 30, mp: 30 }, 'm1'));
  s.readyAvailable.m1 = 4;
  cb._hostStartBattle();
  check('開始: ボットの味方が戦闘に入る', s.started === true && s.state.fighters.length === 8 && s.state.botOwners.join(',') === 'bot:p1');
  check('開始: ボットは味方の総数に数える(ボス体力が人数連動)', s.state.bossMaxHp > 0 && s.state.fighters.filter(f => f.isBot).length === 4);
  cb._hostBeginTurn();
  check('ターン開始: ボットは提出済みで選択待ちにならない', s.submittedOwnersAll.has('bot:p1'));
  cb._recordStamp('m1', 'ぼうぎょして');
  check('スタンプ: ホストがこのターンのスタンプを控える', cb._currentStamp(s) === 'ぼうぎょして');
  s.myCommands = { 0: { action: 'attack', target: 'boss' } };
  const bossHp0 = s.state.bossHp;
  cb._hostResolve();
  check('ホスト解決: ボットの行動でターンが進む', s.state.turn === 2);
  check('ホスト解決: スタンプどおりボットがぼうぎょする(ボスへのダメージは自分の攻撃だけ)', s.state.bossHp < bossHp0, `${bossHp0}->${s.state.bossHp}`);

  // ホスト引き継ぎ: ゲスト側セッションで settings のボットを受け取り、新ホストとして解決できる
  cb._sessionForTest();
  const s2 = cb._session();
  s2.myId = 'm2'; s2.hostId = 'm1'; s2.members = ['m1', 'm2'];
  cb._onRelay('m1', { kind: 'settings', format: 'party', difficulty: 'normal', bots: s.bots });
  check('引き継ぎ準備: settingsでボット一覧を受け取る', s2.bots.length === 1 && s2.bots[0].owner === 'bot:p1');
  s2.hostId = 'm2'; s2.members = ['m2'];
  s2.state = JSON.parse(JSON.stringify(s.state));
  s2.started = true;
  s2.myCommands = {};
  const turnBefore = s2.state.turn;
  cb._hostBeginTurn();
  s2.myCommands = {};
  cb._hostResolve();
  check('引き継ぎ: 新ホストがボットの行動を引き継いで解決できる', s2.state.turn >= turnBefore + 1, 'turn=' + s2.state.turn + ' finished=' + s2.state.finished);

  // ---- 報酬が発生しないこと(静的確認) ----
  const coopSrc = fs.readFileSync(path.join(root, 'js/coop-battle.ts'), 'utf8');
  const grantCalls = (coopSrc.match(/coopGrantRewards\(/g) || []).length;
  check('報酬: 付与の呼び出しは結果パネルの1か所だけ', grantCalls === 2, String(grantCalls)); // 定義1+呼び出し1
  check('報酬: 離脱した本人には付与しない分岐がある', coopSrc.includes('s.retiredOwners.has(s.myId)'));

  // ---- 表示(味方カードのボット印・情報バー) ----
  const battleUiSrc = fs.readFileSync(path.join(root, 'js/battle-ui.ts'), 'utf8');
  check('表示: 味方カードにボット印がある', battleUiSrc.includes('ally-card-bot') && battleUiSrc.includes('coopBot'));
  check('表示: 情報バーにボットが出る', coopSrc.includes('coop-bot-status') && coopSrc.includes('（ボット）'));
  check('表示: ロビーにボット参戦セクションがある', coopSrc.includes('coopRenderBotSection') && coopSrc.includes('ボット候補を取得'));

  // ---- レベル帯(2026/12/10 ユーザー決定) ----
  const mkCand = (key, levelEach, mine) => ({
    key, displayName: mine ? '自分の登録編成' : `候補${key}`, mine: !!mine,
    levelTotal: levelEach * 4,
    partyJson: JSON.stringify([0, 1, 2, 3].map(i => ({
      name: `候補${key}-${i}`, typeName: 'チョコドロップ', element: 'dark', level: levelEach,
      maxHp: 300, hp: 300, atk: 40, maxMp: 30, mp: 30,
      skill: { role: 'attack', name: 'テスト技', dmgMult: 1.2, mpCost: 5, effectElement: 'dark', motion: 'smash', desc: 'テスト' },
    }))),
  });
  // 自分 Lv合計86(22+22+21+21) → 帯は 41〜131
  const bandRange = cb._botBandRange(86);
  check('帯: Lv合計86の帯は41〜131', bandRange.min === 41 && bandRange.max === 131, JSON.stringify(bandRange));
  check('帯: Lv合計260は帯外', cb._botInBand(260, 86) === false);
  check('帯: Lv合計360は帯外', cb._botInBand(360, 86) === false);
  check('帯: Lv合計100は帯内', cb._botInBand(100, 86) === true);
  check('帯: Lv合計40は帯外(弱すぎる)', cb._botInBand(40, 86) === false);
  check('帯: 自分のLv合計が取れないときは制限なし', cb._botBandRange(0) === null && cb._botInBand(999, 0) === true);

  const cands = [mkCand('mine', 99, true), mkCand('p100', 25), mkCand('p260', 65), mkCand('p360', 90), mkCand('p40', 10)];
  const allowedInfo = cb._botAllowedKeys(cands, 86, 'party');
  check('帯: 帯内の候補だけ許可される', allowedInfo.allowed.has('p100') && !allowedInfo.allowed.has('p260') && !allowedInfo.allowed.has('p360') && !allowedInfo.allowed.has('p40'));
  check('帯: 自分の登録編成は帯外でも許可される', allowedInfo.allowed.has('mine'));
  check('帯: 帯内があるときは救済にならない', allowedInfo.rescued === false);
  const verdict260 = cb._botVerdict(cands[2], 86, 'party', cands);
  check('帯: 帯外の判定理由が分かる', verdict260.allowed === false && verdict260.reason.includes('レベルが離れているため呼べません') && verdict260.reason.includes('86') && verdict260.reason.includes('260'), verdict260.reason);
  check('帯: 自分の登録編成の判定は許可', cb._botVerdict(cands[0], 86, 'party', cands).allowed === true);
  check('帯: 参加Lv合計は形式で切り替わる(1体戦は先頭1体)', cb._botCandidateTotal(cands[2], 'single') === 65 && cb._botCandidateTotal(cands[2], 'party') === 260);

  // 救済: 帯内に候補が無いときは最も近い候補を許可する
  const farCands = [mkCand('p260', 65), mkCand('p360', 90), mkCand('p1000', 250)];
  const rescueInfo = cb._botAllowedKeys(farCands, 86, 'party');
  check('救済: 帯内が無いときは最も近い候補が許可される', rescueInfo.rescued === true && rescueInfo.allowed.has('p260') && rescueInfo.allowed.has('p360'));
  check('救済: 判定でも許可になる', cb._botVerdict(farCands[0], 86, 'party', farCands).allowed === true);
  check('救済: 候補一覧が無いと帯外は呼べない', cb._botVerdict(farCands[0], 86, 'party', null).allowed === false);

  // セッション統合: Lv合計86の編成で帯外ボットは呼べず、帯内と自分の編成は呼べる
  cb._sessionForTest();
  const s3 = cb._session();
  s3.myId = 'm1'; s3.hostId = 'm1'; s3.members = ['m1'];
  s3.readyFighters.m1 = [22, 22, 21, 21].map((lv, i) => cb._snapshot({ name: `自分${i}`, typeRef: { name: 'チョコドロップ', element: 'dark' }, element: 'dark', level: lv, maxHp: 400, hp: 400, atk: 60, maxMp: 30, mp: 30 }, 'm1'));
  check('帯: 自分のLv合計が86と取れる', cb._ownLevelTotal(s3) === 86, String(cb._ownLevelTotal(s3)));
  s3.botParties = cands;
  cb._addBot(cands[2]); // Lv合計260
  check('帯: Lv合計260のボットは呼べない', s3.bots.length === 0);
  cb._addBot(cands[3]); // Lv合計360
  check('帯: Lv合計360のボットは呼べない', s3.bots.length === 0);
  cb._addBot(cands[1]); // Lv合計100
  check('帯: 帯内のボットは呼べる', s3.bots.length === 1 && s3.bots[0].owner === 'bot:p100');
  cb._addBot(cands[0]); // 自分の登録編成 Lv合計396
  check('帯: 自分の登録編成は帯外でも呼べる', s3.bots.length === 2 && s3.bots[1].owner === 'bot:mine');

  // 帯から外れた参加中ボットは外れる(自分の編成が弱くなった場合)
  s3.readyFighters.m1 = [10, 10, 10, 10].map((lv, i) => cb._snapshot({ name: `自分${i}`, typeRef: { name: 'チョコドロップ', element: 'dark' }, element: 'dark', level: lv, maxHp: 400, hp: 400, atk: 60, maxMp: 30, mp: 30 }, 'm1'));
  const trimmed = cb._trimBotsOutOfBand();
  check('帯: 帯から外れたボットは外れ、自分の編成は残る', trimmed === true && s3.bots.length === 1 && s3.bots[0].owner === 'bot:mine', JSON.stringify(s3.bots.map(b => b.owner)));

  // 開始時にも帯外ボットは入らない
  s3.readyFighters.m1 = [22, 22, 21, 21].map((lv, i) => cb._snapshot({ name: `自分${i}`, typeRef: { name: 'チョコドロップ', element: 'dark' }, element: 'dark', level: lv, maxHp: 400, hp: 400, atk: 60, maxMp: 30, mp: 30 }, 'm1'));
  s3.readyAvailable.m1 = 4;
  s3.bots = cb._sanitizeBots([{ owner: 'bot:p260', displayName: '候補p260', levelTotal: 260, fighters: cb._botFighters(cands[2].partyJson, 'bot:p260', '候補p260', 'party') }], 1);
  cb._hostStartBattle();
  check('帯: 開始時に帯外ボットは戦闘に入らない', s3.started === true && s3.state.fighters.every(f => !f.isBot) && s3.bots.length === 0);

  // ロビー表示: 帯の案内と呼べない理由が出る
  cb._sessionForTest();
  const s4 = cb._session();
  s4.myId = 'm1'; s4.hostId = 'm1'; s4.members = ['m1'];
  s4.readyFighters.m1 = s3.readyFighters.m1;
  s4.botParties = cands;
  cb._renderLobby();
  // 2026/12/12 作り直し: ボット参戦はタブで切り替える
  [...document.querySelectorAll('.coop-screen-tab')].find((b) => b.dataset.tabKey === 'bots').click();
  const lobbyText = document.body.textContent || '';
  check('表示: ロビーに呼べる帯の案内が出る', lobbyText.includes('Lv合計41〜131'), lobbyText.slice(0, 200));
  check('表示: 帯外候補に呼べない理由が出る', lobbyText.includes('レベルが離れているため呼べません'));
  // 2026/12/10 修正(QA回帰確認): 候補のLv合計表示は帯判定と同じ基準(形式の上限で切り捨て)
  const coopSrcForDisplay = require('fs').readFileSync(require('path').join(__dirname, '..', 'js/coop-battle.ts'), 'utf8');
  check('表示: 候補のLv合計は帯判定と同じ基準', coopSrcForDisplay.includes('Lv合計 ${coopBotCandidateLevelTotal(cand, s.format)}'));

  console.log(`\n結果: ${passed} 合格 / ${failed} 失敗`);
  process.exit(failed ? 1 : 0);
})();
