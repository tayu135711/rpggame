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

  const types = [
    ['チョコドロップ', 'dark'], ['ドーナツリング', 'fire'], ['まぐろ一太刀', 'water'], ['プリンスライム', 'light'],
    ['いちごおばけ', 'nature'], ['たこやき', 'fire'], ['ハンバーグ', 'dark'], ['メロンパン', 'light'],
  ];
  const owners = ['m1', 'm2', 'bot:b1', 'bot:b2'];
  const mkFighters = (count) => {
    const fighters = [];
    for (let i = 0; i < count; i++) {
      const owner = owners[Math.floor(i / 4) % owners.length];
      const [typeName, el] = types[i % types.length];
      const snap = cb._snapshot({
        name: typeName, typeRef: { name: typeName, element: el }, element: el,
        level: 30 + i, maxHp: 500 + i * 37, hp: Math.round((500 + i * 37) * (i % 5 === 3 ? 0.32 : 1)),
        atk: 60, maxMp: 40, mp: 12 + (i % 20), isTrainer: i % 4 === 0,
      }, owner);
      if (owner.startsWith('bot:')) { snap.isBot = true; snap.botName = owner === 'bot:b1' ? 'れんしゅう相手40' : 'れんしゅう相手60'; }
      fighters.push(snap);
    }
    return fighters;
  };
  const setup = (count, bossKey) => {
    const st = cb._initialState(bossKey, mkFighters(count));
    st.botOwners = owners.filter(o => o.startsWith('bot:'));
    st.botNames = { 'bot:b1': 'れんしゅう相手40', 'bot:b2': 'れんしゅう相手60' };
    st.turn = 3;
    if (bossKey === 'hard') { st.shield = 640; st.shieldMax = 1000; st.chargeTurns = 1; st.minions = [{ hp: 120, maxHp: 200, atk: 20 }, { hp: 40, maxHp: 200, atk: 20 }]; }
    cb._setupDisplay(st, 'm1', 'm1');
    const s = cb._session();
    s.displayNames = { m1: 'かけ', m2: 'ともだち', 'bot:b1': 'れんしゅう相手40', 'bot:b2': 'れんしゅう相手60' };
    s.submittedOwnersAll = new Set(['m2']);
    window.__coopBoss = s.bossEnemy;
    ev('battleState = { enemies: [window.__coopBoss], targetIdx: 0, isLockedOn: true, forkUsesRemaining: 0, faintedEnemies: [] }; window.battleState = battleState;');
    ev('coopShowBattleChrome();');
    cb._sync(s.state);
    ev('updateAllyHpList(); updateHpBar(); updateEnemyTargetRow();');
    return s;
  };

  // ---- 16体: グループ化 ----
  setup(16, 'hard');
  const cards16 = document.querySelectorAll('.ally-card');
  check('16体: カード16枚', cards16.length === 16, String(cards16.length));
  check('16体: グループ化される', document.querySelector('#ally-hp-list.ally-list-grouped') !== null);
  const groups = document.querySelectorAll('.ally-group');
  check('16体: 4グループ(自分+他1人+ボット2)', groups.length === 4, String(groups.length));
  check('16体: 先頭グループは自分', groups[0] && groups[0].classList.contains('ally-group-own'));
  check('16体: 自分の4枚は大きく(compactでない)', groups[0].querySelectorAll('.ally-card:not(.compact)').length === 4);
  check('16体: 他の12枚はcompact', document.querySelectorAll('.ally-card.compact').length === 12, String(document.querySelectorAll('.ally-card.compact').length));
  const heads = Array.from(document.querySelectorAll('.ally-group-head')).map(h => h.textContent);
  check('16体: グループ見出しにHP合計要約', heads.every(h => h.includes('HP ')), heads.join(' / '));
  check('16体: ボット印が残る', Array.from(cards16).some(c => c.textContent.includes('ボット')));
  check('16体: 全カードにHP/MP数値', Array.from(cards16).every(c => c.querySelector('.hp-num') && c.querySelector('.hp-num').textContent !== '' && c.querySelector('.ap-val') && c.querySelector('.ap-val').textContent !== ''));
  check('16体: data-fighter-indexが全カードにある', Array.from(cards16).every(c => c.dataset.fighterIndex !== undefined));
  const idxSet = new Set(Array.from(cards16).map(c => c.dataset.fighterIndex));
  check('16体: fighter-indexが重複しない', idxSet.size === 16);

  // ---- 上部の敵表示 ----
  const float16 = document.getElementById('enemy-hp-float');
  check('16体: ボスゲージが表示される(しもべありでも)', float16.style.display === 'block', float16.style.display);
  check('16体: ボス名が出る', document.getElementById('enemy-name').textContent.includes('れいぞうこ'), document.getElementById('enemy-name').textContent);
  const chips = document.querySelectorAll('.enemy-target-chip');
  check('16体: 敵チップはボス+しもべ2体', chips.length === 3, String(chips.length));
  check('16体: しもべチップにHP%と色分け', Array.from(chips).every(c => c.dataset.hpPct !== undefined) && document.querySelector('.coop-minion-chip .hpbar-inner.critical') !== null);
  const shieldChip = document.querySelector('.coop-shield-chip');
  check('16体: シールド残量/最大が出る', !!shieldChip && shieldChip.textContent.includes('640/1000'), shieldChip && shieldChip.textContent);
  const chargeChip = document.querySelector('.coop-charge-chip');
  check('16体: 大技の予告が出る', !!chargeChip && chargeChip.textContent.length > 0, chargeChip && chargeChip.textContent);
  check('16体: 敵情報の行とメンバー行が分かれる', !!document.querySelector('.coop-info-enemy') && !!document.querySelector('.coop-info-members'));
  const summary = document.querySelector('.coop-member-summary');
  check('16体: 選択済み要約が出る', !!summary && summary.textContent.includes('選択済み 1/4人'), summary && summary.textContent);
  const memberChips = document.querySelectorAll('.coop-member-status');
  check('16体: メンバーチップ4人分', memberChips.length === 4, String(memberChips.length));
  check('16体: 誰が選択済みか分かる', Array.from(memberChips).some(c => c.textContent.includes('ともだち') && c.textContent.includes('済')));

  // 行動再生中(commandSelect=false)でもボスゲージが消えない
  ev("document.getElementById('enemy-hp-float').dataset.commandSelect = 'false'; updateHpBar();");
  check('16体: 行動再生中もボスゲージが消えない', document.getElementById('enemy-hp-float').style.display === 'block');

  // ---- スタンプ開閉 ----
  const toggle = document.getElementById('coop-stamp-toggle');
  const stampBar = document.getElementById('coop-stamp-bar');
  check('スタンプ: トグルがある', !!toggle);
  check('スタンプ: 初期は閉じている', !!stampBar && stampBar.hidden === true && toggle.getAttribute('aria-expanded') === 'false');
  toggle.click();
  check('スタンプ: 開く', stampBar.hidden === false && toggle.getAttribute('aria-expanded') === 'true');
  const stampBtns = stampBar.querySelectorAll('.coop-stamp-btn');
  check('スタンプ: 8種ある', stampBtns.length === 8, String(stampBtns.length));
  stampBtns[0].click();
  check('スタンプ: 送信後に閉じる', stampBar.hidden === true && toggle.getAttribute('aria-expanded') === 'false');
  const cur = cb._currentStamp ? cb._currentStamp(cb._session()) : null;
  check('スタンプ: ボット反応用の控えが残る', cur === '回復たのむ', JSON.stringify(cur));

  // ---- 8体 ----
  setup(8, 'normal');
  check('8体: カード8枚・2グループ', document.querySelectorAll('.ally-card').length === 8 && document.querySelectorAll('.ally-group').length === 2,
    `${document.querySelectorAll('.ally-card').length}/${document.querySelectorAll('.ally-group').length}`);
  check('8体: ボスゲージ表示', document.getElementById('enemy-hp-float').style.display === 'block');

  // ---- 4体(協力1人) ----
  setup(4, 'easy');
  check('4体: カード4枚・グループ化なし', document.querySelectorAll('.ally-card').length === 4 && !document.querySelector('#ally-hp-list.ally-list-grouped'),
    `${document.querySelectorAll('.ally-card').length}`);
  check('4体: ボスゲージ表示', document.getElementById('enemy-hp-float').style.display === 'block');

  // ---- 通常戦闘(協力でない)ではグループ化しない ----
  window.coopBattleFighters = undefined;
  window.coopBattleActive = false;
  ev('battleState = null; window.battleState = null; updateAllyHpList();');
  check('通常: グループ化されない', !document.querySelector('#ally-hp-list.ally-list-grouped') && document.querySelectorAll('.ally-group').length === 0);

  // ---- CSSの固定(配置の約束) ----
  const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
  check('CSS: グループ化レイアウトがある', css.includes('#ally-hp-list.ally-list-grouped') && css.includes('.ally-group-compact .ally-group-cards'));
  check('CSS: スタンプトグルはリタイアの上(54px)', /\.coop-stamp-toggle\s*\{[^}]*bottom:\s*54px/.test(css));
  check('CSS: 協力中は総攻撃ボタンを出さない', css.includes('#battle-overlay.coop-battle-active #battle-actions .nutrition-allout-wrap'));
  check('CSS: 協力中は敵ゲージを情報バーの下へ', css.includes('#battle-stage-wrap.coop-battle-active #enemy-hp-float'));
  check('CSS: スマホ横持ちの協力レイアウトがある', css.includes('@media (orientation: landscape) and (max-height: 520px)') && css.includes('body .ally-card.compact {') && css.includes('body .ally-card.compact .ally-card-name {') && css.includes('body .ally-card .ally-card-name {'));

  // ---- 配置の式(2列)がカメラと一致する ----
  const sceneSrc = fs.readFileSync(path.join(root, 'js/battle-scene.ts'), 'utf8');
  const camSrc = fs.readFileSync(path.join(root, 'js/battle-camera.ts'), 'utf8');
  check('配置: 7体以上で2列', sceneSrc.includes('const twoRows = n >= 7;') && sceneSrc.includes('6.4 / rowCount'));
  check('配置: カメラの広がりも同じ式', camSrc.includes('6.4 / rowCount') && camSrc.includes('n >= 7'));
  check('配置: 人数が多いとき少し縮める', sceneSrc.includes('crowdScale'));

  console.log(`\n結果: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
