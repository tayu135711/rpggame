/**
 * test/test_coop_target_flow.js — 協力の対象の流れ先 (2026/12/11 監視係判断B)
 * 変更前: しもべを対象に選んだ攻撃は、実行時にしもべが倒れていたらボスへ流れた。
 * 変更後: 通常戦闘と同じく「次の生存敵へ流れる」。狙ったしもべが倒れていたら
 *   残っているしもべ(番号順に後ろ→先頭へ回り込む)へ流れ、しもべが全滅して
 *   いたらボスへ流れる。ボス対象は不変。味方対象(回復・蘇生・バフ)は流れない。
 * ホスト解決(coopResolveTurn / coopApplySkill)の実関数を動かして固定する。
 * 再生表示はホストのイベント targetRef を使うため、解決結果がそのまま正になる。
 * 実行方法: node test/test_coop_target_flow.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const coopSrc = fs.readFileSync(path.join(root, 'js', 'coop-battle.ts'), 'utf8');
const indexSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

let failed = 0;
function check(label, ok, detail) {
  if (ok) console.log(`  [PASS] ${label}`);
  else { console.error(`  [FAIL] ${label}${detail ? '\n         ' + detail : ''}`); failed++; }
}

(async () => {
  const { transformSync } = require('rolldown/experimental');
  const ctx = {
    THREE: { MeshStandardMaterial: class {}, MeshBasicMaterial: class {}, Mesh: class {}, SphereGeometry: class {} },
    console, window: {}, document: { getElementById: () => null, querySelectorAll: () => [] },
  };
  vm.createContext(ctx);
  vm.runInContext(`${transformSync('coop-battle.ts', coopSrc).code}\nthis.api = { coopInitialState, coopResolveTurn, coopResolveMinionTarget: typeof coopResolveMinionTarget === 'function' ? coopResolveMinionTarget : undefined };`, ctx);
  const api = ctx.api;

  const cf = (name, skill, over = {}) => ({
    name, element: 'nature', hp: 1000, maxHp: 1000, mp: 30, maxMp: 30, atk: 50, speed: 99, skill, ...over,
  });
  const atkSkill = { name: 'テスト単体技', role: 'attack', dmgMult: 1.5, mpCost: 5, effectElement: 'nature' };
  const healSkill = { name: 'ドーナツヒール', role: 'heal', target: 'single', healPct: 0.3, mpCost: 9 };

  function setup(fighters, minions) {
    const st = api.coopInitialState('normal', fighters);
    st.minions = minions.map((hp) => ({ hp, maxHp: 500, atk: 1 }));
    st.turn = 1; // 召喚ターン(turn%4===2)を避ける
    return st;
  }
  const atkEvents = (evs) => evs.filter((e) => e.kind === 'attack' && e.actorKind === 'fighter');

  // ---------- coopResolveMinionTarget 単体 ----------
  console.log('--- 対象解決の単体 ---');
  check('coopResolveMinionTarget がある', typeof api.coopResolveMinionTarget === 'function');
  const resolveMinion = typeof api.coopResolveMinionTarget === 'function'
    ? api.coopResolveMinionTarget : () => -999;
  {
    const st = setup([cf('a', null)], [0, 300, 200]);
    check('対象しもべが倒れていたら次の生存しもべへ', resolveMinion(st, 0) === 1);
    check('対象しもべが生きていればそのまま', resolveMinion(st, 1) === 1);
    check('後ろが全滅なら先頭へ回り込む', resolveMinion(st, 2) === 2);
    const st2 = setup([cf('a', null)], [200, 0, 0]);
    check('対象より後ろが全滅なら先頭の生存しもべへ回り込む', resolveMinion(st2, 1) === 0);
    const st3 = setup([cf('a', null)], [0, 0]);
    check('しもべ全滅なら -1(ボス)', resolveMinion(st3, 0) === -1);
    check('ボス対象(-1)は -1 のまま', resolveMinion(st, -1) === -1);
  }

  // ---------- 通常攻撃の流れ先 ----------
  console.log('--- 通常攻撃 ---');
  {
    const st = setup([cf('a', null)], [0, 300]);
    const bossBefore = st.bossHp;
    const evs = api.coopResolveTurn(st, { 0: { action: 'attack', target: 'minion0' } });
    const ev = atkEvents(evs)[0];
    check('しもべ0が倒れていたら通常攻撃はしもべ1へ流れる', ev && ev.targetRef === 'minion1',
      `events=${evs.map((e) => `${e.kind}:${e.targetRef}`).join(' | ')}`);
    check('流れ先のしもべ1がダメージを受ける', st.minions.some((m) => m.hp < 300) && st.bossHp === bossBefore,
      `minions=${JSON.stringify(st.minions)} bossHp=${st.bossHp}/${bossBefore}`);
  }
  {
    const st = setup([cf('a', null)], [0, 0]);
    const bossBefore = st.bossHp;
    const evs = api.coopResolveTurn(st, { 0: { action: 'attack', target: 'minion0' } });
    const ev = atkEvents(evs)[0];
    check('しもべ全滅なら通常攻撃はボスへ流れる', ev && ev.targetRef === 'boss' && st.bossHp < bossBefore,
      `events=${evs.map((e) => `${e.kind}:${e.targetRef}`).join(' | ')}`);
  }
  {
    const st = setup([cf('a', null)], [300, 300]);
    const evs = api.coopResolveTurn(st, { 0: { action: 'attack', target: 'minion1' } });
    const ev = atkEvents(evs)[0];
    check('対象しもべが生きていればそのしもべを攻撃する', ev && ev.targetRef === 'minion1',
      `events=${evs.map((e) => `${e.kind}:${e.targetRef}`).join(' | ')}`);
  }
  {
    const st = setup([cf('a', null)], [300]);
    const bossBefore = st.bossHp;
    const evs = api.coopResolveTurn(st, { 0: { action: 'attack', target: 'boss' } });
    const ev = atkEvents(evs)[0];
    check('ボス対象はボスのまま(しもべへ流れない)', ev && ev.targetRef === 'boss' && st.bossHp < bossBefore,
      `events=${evs.map((e) => `${e.kind}:${e.targetRef}`).join(' | ')}`);
  }
  {
    // 先に行動した味方が対象しもべを倒した場合、後続の味方の攻撃も次のしもべへ流れる
    const st = setup([cf('first', null, { speed: 99, atk: 9999 }), cf('second', null, { speed: 98 })], [100, 300]);
    const evs = api.coopResolveTurn(st, {
      0: { action: 'attack', target: 'minion0' },
      1: { action: 'attack', target: 'minion0' },
    });
    const evs2 = atkEvents(evs);
    check('同ターンで対象が倒れたら後続の攻撃は次のしもべへ流れる',
      evs2.length >= 2 && evs2[0].targetRef === 'minion0' && evs2[1].targetRef === 'minion1',
      `events=${evs.map((e) => `${e.kind}:${e.targetRef}`).join(' | ')}`);
  }

  // ---------- とくぎ(単体攻撃)の流れ先 ----------
  console.log('--- とくぎ ---');
  {
    const st = setup([cf('a', atkSkill)], [0, 300]);
    const bossBefore = st.bossHp;
    const evs = api.coopResolveTurn(st, { 0: { action: 'skill', target: 'minion0' } });
    const ev = atkEvents(evs)[0];
    check('しもべ0が倒れていたら単体とくぎはしもべ1へ流れる', ev && ev.targetRef === 'minion1' && st.bossHp === bossBefore,
      `events=${evs.map((e) => `${e.kind}:${e.targetRef}`).join(' | ')}`);
  }
  {
    const st = setup([cf('a', atkSkill)], [0, 0]);
    const bossBefore = st.bossHp;
    const evs = api.coopResolveTurn(st, { 0: { action: 'skill', target: 'minion1' } });
    const ev = atkEvents(evs)[0];
    check('しもべ全滅なら単体とくぎはボスへ流れる', ev && ev.targetRef === 'boss' && st.bossHp < bossBefore,
      `events=${evs.map((e) => `${e.kind}:${e.targetRef}`).join(' | ')}`);
  }

  // ---------- 味方対象は流れない(現行維持) ----------
  console.log('--- 味方対象 ---');
  {
    const st = setup([cf('healer', healSkill), cf('down', null), cf('hurt', null)], [300]);
    st.fighters[0].mp = 20; // coopInitialState が満タンへ戻すため後から設定する
    st.fighters[1].hp = 0;
    st.fighters[2].hp = 400;
    const evs = api.coopResolveTurn(st, { 0: { action: 'skill', target: 'ally1' } });
    // MPは消費されずターン終了回復(+6)だけが乗る。味方2への回復イベントも無い
    check('回復対象が倒れていたら他の味方へ流れない(MP消費なし・回復なし)',
      st.fighters[0].mp === 26 && !evs.some((e) => e.kind === 'heal' && e.targetRef === 'ally2'),
      `mp=${st.fighters[0].mp} events=${evs.map((e) => `${e.kind}:${e.targetRef}`).join(' | ')}`);
  }

  // ---------- 配線の静的固定 ----------
  console.log('--- 配線 ---');
  check('通常攻撃が coopResolveMinionTarget を通る', coopSrc.includes('const targetMinion = coopResolveMinionTarget(state, pickedMinion)'));
  check('とくぎ攻撃が coopResolveMinionTarget を通る', coopSrc.includes('const mi = coopResolveMinionTarget(state, Number(effectiveTarget.slice'));
  check('旧来の「しもべが倒れていたらボスへ」の分岐が残っていない',
    !/if \(targetMinion >= 0 && state\.minions\[targetMinion\]/.test(coopSrc)
    && !/if \(state\.minions\[mi\] && state\.minions\[mi\]!\.hp > 0\)/.test(coopSrc));
  check('あそびかたに新しい流れ先の規則がある',
    indexSrc.includes('狙ったしもべが先に倒れていたら、攻撃は残っているしもべへ向かいます'));

  console.log(failed ? `\n${failed}件 失敗` : '\n全て合格');
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
