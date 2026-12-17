// 2026/12/09 追加(戦闘リタイア): リタイアボタン・確認・各戦闘種別の終了経路、
// 協力の離脱とホスト引き継ぎ、PvPのリタイア決着、戦闘メニューのテキスト削除を確かめる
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
  const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
  const tick = () => new Promise((r) => setTimeout(r, 30));

  // ---- DOM: リタイアボタンの配置と文言 ----
  // 2026/12/10 変更(配置): コマンド欄の「にげる」の隣だと誤ってタップしそうという指摘を受け、
  // リタイアはコマンド欄の外(下部バーの左上)へ独立配置した。コマンドボタンと隣接しないこと、
  // 下部バーの子であること(対戦画面へバーごと移す仕組みでそのまま使えること)を固定する
  const actions = document.getElementById('battle-actions');
  const bottomBar = document.getElementById('battle-bottom-bar');
  const retireCmd = document.getElementById('btn-battle-retire-cmd');
  const runBtn = document.getElementById('btn-run');
  check('リタイアボタンが下部バーにある', !!retireCmd && bottomBar.contains(retireCmd));
  check('リタイアはコマンド欄の外にある(コマンドボタンと隣接しない)', !!retireCmd && !actions.contains(retireCmd));
  check('リタイアは「にげる」の隣にない', !!retireCmd && retireCmd.previousElementSibling !== runBtn && retireCmd.nextElementSibling !== runBtn);
  check('リタイアボタンの文言が「リタイア」', retireCmd.textContent.trim() === 'リタイア');
  check('リタイアボタンに結果が分かる title がある', /報酬なし/.test(retireCmd.getAttribute('title') || ''));

  // ---- DOM: 戦闘メニューのテキスト削除 ----
  const panel = document.getElementById('battle-menu-panel');
  const panelText = panel.textContent;
  check('戦闘メニューから長い説明4セクションが消えている',
    !panelText.includes('たたかいかた') && !panelText.includes('コマンドの意味')
    && !panelText.includes('属性と食べ物') && !panelText.includes('弁当につめる・にげる'));
  check('戦闘メニューにリタイアボタンが残っている',
    document.getElementById('btn-battle-retire').textContent.trim() === 'リタイア');
  check('戦闘メニューでリタイアと島にもどるの違いが分かる',
    panelText.includes('リタイア') && panelText.includes('島にもどる') && panelText.includes('探索中'));
  check('探索メニューの帰還は「島にもどる」のまま',
    document.getElementById('btn-retire').textContent.trim() === '島にもどる');

  // ---- DOM: あそびかたへ説明が移っている ----
  const helpText = document.getElementById('help-modal').textContent;
  check('あそびかたに属性と食べ物の説明がある', helpText.includes('属性と食べ物') && helpText.includes('弱点ヒット'));
  check('あそびかたにリタイアの説明がある',
    helpText.includes('リタイア') && helpText.includes('報酬はもらえません') && helpText.includes('トレーナー戦のリタイアは敗北扱い'));
  check('あそびかたに協力リタイアの説明がある', helpText.includes('リタイアした人だけが離脱'));

  // ---- CSS ----
  check('リタイアボタンに専用の色とアイコンがある',
    /\.retire-btn\s*\{\s*--cmd-bg:/.test(css) && css.includes('.icon-retire::before'));
  check('もどるボタンは全幅でない(ドックの高さを固定するため)',
    !/#battle-actions #btn-cmd-back \{\s*grid-column: 1 \/ -1;/.test(css));
  // 2026/12/10 追加(配置): リタイアは下部バーの左上に絶対配置され、コマンド欄(右下)と
  // 左右で分かれること。左配置・上方向のオフセット・アイコンの描画が移設先でも効くことを固定する
  check('リタイアは下部バー左上に独立配置されている',
    /#battle-bottom-bar #btn-battle-retire-cmd \{[^}]*position: absolute;[^}]*left: max\(12px, env\(safe-area-inset-left\)\);[^}]*bottom: calc\(100% \+ 6px\);/.test(css));
  check('リタイアのアイコンが移設先でも描かれる',
    css.includes('#battle-bottom-bar #btn-battle-retire-cmd .icon-retire::before')
    && css.includes('#battle-bottom-bar #btn-battle-retire-cmd .icon-retire::after'));
  check('小さい画面でもリタイアの左上配置が保たれる',
    /#battle-bottom-bar #btn-battle-retire-cmd \{ left: max\(8px, env\(safe-area-inset-left\)\); bottom: calc\(100% \+ 4px\);/.test(css));

  // ---- 逃走不可の戦闘でもリタイアが選べる ----
  ev(`
    battleState = { enemies: [{ hp: 100, maxHp: 100, isBoss: true, type: { name: 'ボス' } }], targetIdx: 0, forkUsesRemaining: 0, faintedEnemies: [] };
    window.battleState = battleState;
  `);
  check('ボス戦では逃走不可判定が立つ', ev('battleFleeBlocked()') === true);
  ev('setActionButtons(true)');
  check('逃走不可でもリタイアは押せる', retireCmd.disabled === false);
  check('逃走不可では「にげる」が押せない', runBtn.disabled === true);
  ev('setActionButtons(false)');
  check('コマンド選択中でなければリタイアは押せない(通常戦闘)', retireCmd.disabled === true);

  // ---- 通常戦闘のリタイア: 報酬なし・ペナルティなし・島へ戻る ----
  // 2026/12/17 追加: リタイア時はゲームオーバー表示を出す。テストでは
  // 演出の待ち(3600ms)を即時実行に差し替えて後処理まで確認する
  ev(`window.portraitHeldTimeout = (fn) => { fn(); return 0; };`);
  const calls = [];
  ev(`
    window.__retireCalls = [];
    endBattle = () => { window.__retireCalls.push('endBattle'); };
    window.openIslandOverlay = () => { window.__retireCalls.push('island'); };
    window.showToast = () => {};
    coins = 1000;
    battleState = { enemies: [{ hp: 50, maxHp: 50, type: { name: 'ザコ' } }], targetIdx: 0, forkUsesRemaining: 0, faintedEnemies: [] };
    window.battleState = battleState;
    battleRetireInProgress = false;
  `);
  ev(`executeBattleRetire('normal')`);
  check('通常戦闘リタイアで戦闘が終わり島へ戻る',
    ev(`window.__retireCalls.join(',')`) === 'endBattle,island');
  check('通常戦闘リタイアでコインが減らない(全滅ペナルティなし)', ev('coins') === 1000);
  check('通常戦闘リタイアでゲームオーバー表示の説明文がリタイアになる',
    document.querySelector('.game-over-desc').textContent === 'リタイアした……');
  check('ゲームオーバー表示は演出後に閉じる',
    !document.getElementById('game-over-overlay').classList.contains('show'));

  // ---- リタイアでは戦闘中の捕獲も報酬にならない ----
  ev(`
    pendingRecruits.push({ fighter: { name: 'テスト個体' }, type: { name: 'テスト種' } });
    window.__retireCalls = [];
    battleState = { enemies: [{ hp: 50, maxHp: 50, type: { name: 'ザコ' } }], targetIdx: 0, forkUsesRemaining: 0, faintedEnemies: [] };
    window.battleState = battleState;
    battleRetireInProgress = false;
  `);
  ev(`executeBattleRetire('normal')`);
  check('リタイアで保留中の捕獲個体が捨てられる', ev('pendingRecruits.length') === 0);

  // ---- トレーナー戦のリタイア: 敗北扱いで再挑戦できる ----
  ev(`
    window.__retireCalls = [];
    battleState = { enemies: [{ hp: 50, maxHp: 50, isTrainerBattle: true, trainerKey: 'trainerTestKey', type: { name: 'トレーナー' } }], targetIdx: 0, forkUsesRemaining: 0, faintedEnemies: [] };
    window.battleState = battleState;
    battleRetireInProgress = false;
    if (typeof storyFlags !== 'undefined') delete storyFlags.trainerTestKey;
  `);
  ev(`executeBattleRetire('trainer')`);
  check('トレーナー戦リタイアで戦闘が終わる', ev(`window.__retireCalls.includes('endBattle')`) === true);
  check('トレーナー戦リタイアでは勝利フラグが立たない(再挑戦できる)',
    ev(`typeof storyFlags === 'undefined' || !storyFlags.trainerTestKey`) === true);
  check('トレーナー戦リタイアでコインが減らない', ev('coins') === 1000);

  // ---- アリーナのリタイア: 敗北記録の経路へ回る ----
  ev(`
    window.__arenaDefeat = 0;
    window.onArenaBattleDefeat = () => { window.__arenaDefeat++; };
    battleState = { enemies: [{ hp: 50, maxHp: 50, isArenaBattle: true, type: { name: '相手' } }], targetIdx: 0, forkUsesRemaining: 0, faintedEnemies: [] };
    window.battleState = battleState;
    battleRetireInProgress = false;
  `);
  ev(`executeBattleRetire('arena')`);
  check('アリーナのリタイアは敗北記録の経路へ回る', ev('window.__arenaDefeat') === 1);

  // ---- 確認ダイアログ: 種別ごとの文言 ----
  ev(`
    window.__confirmOpts = null;
    battleState = { enemies: [{ hp: 50, maxHp: 50, isBoss: true, type: { name: 'ボス' } }], targetIdx: 0, forkUsesRemaining: 0, faintedEnemies: [] };
    window.battleState = battleState;
    battleRetireInProgress = false;
  `);
  ev('requestBattleRetire()');
  const confirmMsg = document.getElementById('generic-confirm-message').textContent;
  check('確認ダイアログに報酬なしの文言が出る', confirmMsg.includes('報酬は もらえません'));
  check('確認ダイアログにゲームオーバー表示の文言が出る', confirmMsg.includes('ゲームオーバーになって'));
  check('確認ダイアログの「はい」がリタイアする', document.getElementById('btn-generic-confirm-yes').textContent === 'リタイアする');
  ev('closeConfirmDialog()');

  // ---- 協力: 離脱した味方は行動順・対象・回復から外れる ----
  const cb = window.CoopBattle;
  const mkFighters = () => [
    cb._snapshot({ name: 'A', typeRef: { name: 'チョコドロップ', element: 'dark' }, element: 'dark', level: 20, maxHp: 400, hp: 400, atk: 60, maxMp: 30, mp: 30 }, 'm1'),
    cb._snapshot({ name: 'B', typeRef: { name: 'ドーナツリング', element: 'fire' }, element: 'fire', level: 20, maxHp: 350, hp: 350, atk: 40, maxMp: 30, mp: 30 }, 'm2'),
  ];
  const st = cb._initialState('easy', mkFighters());
  st.fighters[0].retired = true;
  st.fighters[0].hp = 100;
  st.fighters[1].skill = { role: 'heal', name: '回復', healPct: 0.5, target: 'all', mpCost: 0, effectElement: 'light', motion: 'heal' };
  const events = cb._resolveTurn(st, { 0: { action: 'attack' }, 1: { action: 'skill', target: 'ally0' } });
  check('協力: 離脱した味方は行動しない', !events.some((e) => e.actorIndex === 0 && (e.kind === 'attack' || e.kind === 'skill')));
  check('協力: 離脱した味方は回復対象にならない', st.fighters[0].hp === 100);
  check('協力: 離脱した味方はボスの攻撃対象にならない', st.fighters[0].hp === 100 && !events.some((e) => e.targetIndex === 0 && e.kind === 'boss'));

  const stAll = cb._initialState('easy', mkFighters());
  stAll.fighters.forEach((f) => { f.retired = true; });
  cb._resolveTurn(stAll, {});
  check('協力: 全員離脱で報酬なしの敗北として終わる', stAll.finished === true && stAll.victory === false);

  // ---- 協力: ホストが離脱を確定し、全員へ知らせる ----
  const hostState = cb._initialState('easy', mkFighters());
  cb._setupDisplay(hostState, 'm1', 'm1');
  const hs = cb._session();
  const sent = [];
  hs.ws = { readyState: window.WebSocket.OPEN, send: (d) => sent.push(JSON.parse(d)), close() {} };
  ev(`battleState = { enemies: [window.CoopBattle._session().bossEnemy], targetIdx: 0, forkUsesRemaining: 0, faintedEnemies: [] }; window.battleState = battleState;`);
  cb._onRelay('m2', { kind: 'retire' });
  check('協力: ゲストのリタイアをホストが確定する', hostState.fighters[1].retired === true && hs.retiredOwners.has('m2'));
  check('協力: 離脱確定が retire_notice で全員へ知らされる', sent.some((m) => m.kind === 'retire_notice' && m.owner === 'm2'));
  check('協力: 離脱した人の提出待ちが解ける', hs.submittedOwners.has('m2'));
  check('協力: 情報バーの状態が「離脱」になる', ev(`coopMemberStatusText('m2')`) === '離脱');
  cb._onRelay('m9', { kind: 'retire' });
  check('協力: メンバー外のリタイアは無視される', !hs.retiredOwners.has('m9'));
  cb._hostMarkRetired('m1');
  check('協力: 全員離脱で戦闘が終わる', hostState.finished === true && hostState.victory === false);
  check('協力: 全員離脱が finished 付きで知らされる', sent.some((m) => m.kind === 'retire_notice' && m.finished === true));

  // ---- 協力: ゲストはホストの離脱確定だけを受け付ける ----
  const guestState = cb._initialState('easy', mkFighters());
  cb._setupDisplay(guestState, 'm2', 'm1');
  const gs = cb._session();
  cb._onRelay('m2', { kind: 'retire_notice', owner: 'm1' });
  check('協力: ゲスト発の離脱確定は捨てられる', !gs.retiredOwners.has('m1'));
  cb._onRelay('m1', { kind: 'retire_notice', owner: 'm1' });
  check('協力: ホスト発の離脱確定が適用される', gs.retiredOwners.has('m1') && guestState.fighters[0].retired === true);

  // ---- PvP: リタイアは敗北として決着する ----
  check('PvP: 対戦中でなければ isPvpBattleActive は false', ev('window.isPvpBattleActive()') === false);
  ev(`
    window.__pvpSent = [];
    pvpSocket = { readyState: 1, send: (d) => window.__pvpSent.push(JSON.parse(d)), close() {} };
    pvpBattleState = { round: 1, parent: { fighters: [] }, child: { fighters: [] } };
    pvpFinished = false;
    pvpParent = true;
  `);
  check('PvP: 対戦中は isPvpBattleActive が true', ev('window.isPvpBattleActive()') === true);
  ev('window.pvpRetireBattle()');
  check('PvP: リタイアが相手へ送られる', ev(`window.__pvpSent.some((m) => m.t === 'retire')`) === true);
  check('PvP: リタイアした側は敗北で決着する', ev('pvpFinished') === true);
  check('PvP: リタイアした側にゲームオーバー表示の説明文が出る',
    document.querySelector('.game-over-desc').textContent === 'リタイアした……');
  ev(`
    pvpBattleState = { round: 1, parent: { fighters: [] }, child: { fighters: [] } };
    pvpFinished = false;
    pvpHandleMessage(JSON.stringify({ t: 'retire' }));
  `);
  check('PvP: 相手のリタイアでこちらが勝ちとして決着する', ev('pvpFinished') === true);

  // ---- リタイア進行中フラグのリセット(PvP・協力の開始経路用) ----
  ev(`
    battleRetireInProgress = true;
    window.resetBattleRetireState();
    pvpBattleState = { round: 1, parent: { fighters: [] }, child: { fighters: [] } };
    pvpFinished = false;
    requestBattleRetire();
  `);
  check('リセット後は次の戦闘でもリタイア確認が出る',
    document.getElementById('generic-confirm-message').textContent.includes('あなたの負けとして 決着します'));
  ev('closeConfirmDialog()');

  // ---- ボスラッシュ中のリタイア(島帰還で挑戦が中断として締まる) ----
  const islandStageSrc = fs.readFileSync(path.join(root, 'js/island-stage.ts'), 'utf8');
  const bossRushSrc = fs.readFileSync(path.join(root, 'js/boss-rush.ts'), 'utf8');
  const battleUiSrc = fs.readFileSync(path.join(root, 'js/battle-ui.ts'), 'utf8');
  check('ボスラッシュ: 島へ戻る経路で挑戦の中断が締まる',
    islandStageSrc.includes('onBossRushRunInterrupted') && bossRushSrc.includes("finishBossRushRun('interrupt')"));
  check('ボスラッシュ: リタイアは通常経路で島へ戻る(中断の締めが効く)',
    battleUiSrc.includes("log('リタイアした… 島へ戻る')") && battleUiSrc.includes('openIslandOverlay'));
  check('ボスラッシュ: 逃走不可だがリタイアは別扱い',
    battleUiSrc.includes('en.isBossRush') && battleUiSrc.includes('btnBattleRetireCmd.disabled = battleRetireInProgress'));

  // ---- 2026/12/17 追加: 全リタイア経路でゲームオーバー表示 ----
  const coopSrc = fs.readFileSync(path.join(root, 'js/coop-battle.ts'), 'utf8');
  const dexSrc = fs.readFileSync(path.join(root, 'js/island-dex.ts'), 'utf8');
  const roomSrc = fs.readFileSync(path.join(root, 'js/online-room.ts'), 'utf8');
  check('協力リタイアは本人にだけゲームオーバー表示を出す(離脱通知は即時)',
    coopSrc.includes('showRetireGameOver') && coopSrc.includes("coopSend({ kind: 'retire' })"));
  check('探索リタイアでもゲームオーバー表示を出す',
    dexSrc.includes('showRetireGameOver') && dexSrc.includes('たんさくを あきらめて'));
  check('PvPリタイアは通知・決着が即時で表示は自分の画面だけ',
    roomSrc.includes("pvpSend({ t: 'retire' })") && roomSrc.includes('showRetireGameOver'));
  check('アリーナリタイアは表示のあと敗北記録へ回る',
    battleUiSrc.includes("showRetireGameOver('リタイアした……', () => {")
    && battleUiSrc.includes('onArenaBattleDefeat'));
  check('リタイア表示は全滅時と同じ3600ms・ゆれ設定連動',
    battleUiSrc.includes('function showRetireGameOver')
    && battleUiSrc.includes("gameOverEl.style.setProperty('--game-over-shake', String(shakeScale))")
    && battleUiSrc.includes('}, 3600);'));
  check('あそびかたにリタイアのゲームオーバー表示が書かれている',
    helpText.includes('リタイアするとゲームオーバー表示が出て島に戻ります'));

  console.log(`\n結果: ${passed} passed / ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
