/*
  戦闘まわりのタイマー・画面の持ち越しに関する回帰テスト (2026/11/26 追加)

  見つかった問題と、このテストで守るもの:
   ・battle-commands.ts のステージ16の勝利処理に `}), 900);` が二重にあり、構文エラーで読み込めなかった
   ・ゲームオーバー画面を閉じる処理が style.opacity='0' を書き込み、次のゲームオーバーが画面に出なくなる
   ・戦闘がほかの経路で終わると、ゲームオーバー画面が出たまま残り、次の戦闘の開始時に一瞬見える
   ・リザルト・逃走後の戦闘終了・ボスの吹き出しの消去が、戦闘スコープ外の生 setTimeout だった
   ・島を出るとき、店紹介の待ちタイマーが残る
   ・第2形態が、いまの戦闘に属さない敵で誤発動しうる
*/
const fs = require('fs');
const path = require('path');
const { transformSync } = require('rolldown/experimental');
const { loadActualFunction } = require('./actual_logic_loader');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
function fnSource(src, name) {
  const s = src.indexOf(`function ${name}`);
  if (s < 0) return '';
  const next = src.indexOf('\n}\n', s);
  return src.slice(s, next + 3);
}

console.log('\n[js/*.ts がすべて構文エラー無く読み込める]');
{
  const bad = [];
  for (const f of fs.readdirSync(path.join(root, 'js')).filter(f => f.endsWith('.ts'))) {
    const r = transformSync(path.join(root, 'js', f), read(`js/${f}`));
    if (r.errors && r.errors.length) bad.push(f);
  }
  check('構文エラーのファイルが無い', bad.length === 0, bad.join(', '));
}

console.log('\n[ゲームオーバー画面の閉じ方]');
{
  const makeEl = () => {
    const classes = new Set(['show']);
    const el = {
      offsetWidth: 0,
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
      style: {
        removeProperty(name) { delete this[name.replace(/-([a-z])/g, (_, c) => c.toUpperCase())]; },
      },
      classes,
    };
    return el;
  };
  const el = makeEl();
  // 以前の不具合で、インラインの opacity が残ってしまった状態から始める
  el.style.opacity = '0';
  el.style.pointerEvents = 'none';
  const doc = { getElementById: (id) => (id === 'game-over-overlay' ? el : null) };
  const hide = loadActualFunction('js/battle-ui.ts', 'hideGameOverOverlay', { document: doc });
  hide.invoke();
  check('.show が外れる', !el.classes.has('show'));
  check('インラインの opacity / pointer-events を残さない(次のゲームオーバーが .show で表示できる)', !('opacity' in el.style) && !('pointerEvents' in el.style));
  check('即時に消した場合、transition の上書きを残さない', !('transition' in el.style));
  const el2 = makeEl();
  const hide2 = loadActualFunction('js/battle-ui.ts', 'hideGameOverOverlay', { document: { getElementById: () => el2 } });
  hide2.invoke(false);
  check('フェード指定(false)でも .show だけが外れ、インラインの指定は書き込まれない', !el2.classes.has('show') && !('opacity' in el2.style) && !('transition' in el2.style));
  const ui = read('js/battle-ui.ts');
  check('hideGameOverOverlay は opacity を直接書き込まない', !/style\.opacity\s*=/.test(fnSource(ui, 'hideGameOverOverlay')));
  const end = fnSource(ui, 'endBattle');
  check('endBattle が、待機中のゲームオーバー演出も片付ける', /gameOverReturnTimeout !== null[\s\S]{0,200}hideGameOverOverlay\(\)/.test(end));
  check('endBattle の冒頭付近で hideBossSpeech を呼ぶ(既存テストとの整合)', /function endBattle\(\): void \{[\s\S]{0,200}window\.hideBossSpeech\(\)/.test(ui));
}

console.log('\n[戦闘スコープ外の生タイマーが残っていない]');
{
  const cmd = read('js/battle-commands.ts');
  check('勝利後のリザルト(showPostBattlePopups)を生 setTimeout で予約していない', !/\bsetTimeout\(\s*\(\)\s*=>\s*showPostBattlePopups/.test(cmd));
  const flee = cmd.slice(cmd.indexOf('const fledEnemy = e;'), cmd.indexOf('const fledEnemy = e;') + 200);
  check('逃走成功後の戦闘終了が戦闘スコープのタイマー', /battleScopedTimeout\(/.test(flee) && !/\bsetTimeout\(/.test(flee));
  check('ステージクリアバナーを消すタイマーが戦闘スコープ', /battleScopedTimeout\(\(\) => el\.classList\.remove\('show'\), 2700\)/.test(cmd));
  check('通知トースト・ステージ解放の反映は、戦闘が先に終わっても実行されるよう生タイマーのまま',
    /setTimeout\(\(\) => \{\s*\/\/ 2026\/09\/11 修正\(バグ\): どうぐや/.test(cmd) && /setTimeout\(\(\) => \{ if \(typeof window\.showToast === 'function'\) window\.showToast\(knowledgeLine\)/.test(cmd));
  const scene = read('js/battle-scene.ts');
  check('ボスの吹き出しを消すタイマーが戦闘スコープ', /bossSpeechTimer = scopedTimeout\(hideBossSpeech, holdMs\)/.test(scene));
  const ui = read('js/battle-ui.ts');
  check('勝利ポーズ後の遷移(onDone)が戦闘スコープ', /setBattleTimeout\(onDone, 200\)/.test(ui));
  check('戦闘の開始時に、前のステージクリアバナーを消す', /actuallyStartBattle[\s\S]{0,6000}getElementById\('stage-clear-banner'\)\?\.classList\.remove\('show'\)/.test(ui));
}

console.log('\n[島を出るとき、店紹介の待ちタイマーを止める]');
{
  const island = read('js/island-stage.ts');
  const close = fnSource(island, 'closeIslandOverlay');
  check('closeIslandOverlay が shopRevealWatchId を clearTimeout して null に戻す',
    /shopRevealWatchId !== null[\s\S]{0,120}clearTimeout\(shopRevealWatchId\)[\s\S]{0,60}shopRevealWatchId = null/.test(close));
}

console.log('\n[第2形態は、いまの戦闘に属する敵だけで発動する]');
{
  const make = (battleState) => {
    const win = {
      battleState,
      BOSS_PHASE2_CONFIGS: { 3: { atkMult: 1.5, colorHex: 0xff0000, emissiveHex: 0x330000, scaleMult: 1.2 } },
      log: () => {},
    };
    return { win, fn: loadActualFunction('js/battle-effects.ts', 'maybeTriggerBossPhase2', { window: win, setTimeout: () => 0 }) };
  };
  const boss = () => ({ isBoss: true, hp: 0, maxHp: 100, alive: true, enemyTypeIdx: 3, type: { name: 'テストボス', atk: 10 } });

  let b = boss(); let t = make({ enemies: [b] });
  t.fn.invoke(b);
  check('いまの戦闘の敵なら発動する(HP復帰・isPhase2)', b.isPhase2 === true && b.hp > 0 && b.type.atk === 15);

  b = boss(); const stale = boss(); t = make({ enemies: [stale] });
  t.fn.invoke(b);
  check('前の戦闘の敵(いまの battleState に居ない)では発動しない', !b.isPhase2 && b.hp === 0);

  b = boss(); t = make(null);
  t.fn.invoke(b);
  check('戦闘が無い(battleState が null)ときは発動しない', !b.isPhase2 && b.hp === 0);

  b = boss(); b.alive = false; t = make({ enemies: [b] });
  t.fn.invoke(b);
  check('すでに戦闘から取り除かれた敵(alive=false)では発動しない', !b.isPhase2 && b.hp === 0);

  b = boss(); b.isPhase2 = true; t = make({ enemies: [b] });
  t.fn.invoke(b);
  check('第2形態は一度だけ(2回目は何もしない)', b.hp === 0);
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
