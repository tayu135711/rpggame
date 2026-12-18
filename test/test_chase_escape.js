/*
  追跡イベント「おにぎりの亡霊」(2026/12/08 追加) の回帰テスト
  - mazeFindPath(BFS) が壁を避けた最短経路を返すこと
  - ステージ11への配線(出現・制限時間の停止・ゴール判定・報酬)
  - 追跡AIがBFS経路で動き、戦闘直後の猶予中は止まること
  - 2026/12/11 仕様変更(ユーザー決定): 捕まると戦闘ではなく振り出しへ戻され、
    亡霊は消える。振り出しから離れると再出現する。ピエロ・ステージ7の
    寄せた敵の追跡は従来どおり(捕まると戦闘)。
  実行方法: node test/test_chase_escape.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const mazeGenerate = read('js/maze-generate.ts');
const stage11 = read('js/maze-stage11.ts');
const stage7 = read('js/maze-stage7.ts');
const main = read('js/main.ts');
const indexHtml = read('index.html');
const css = read('css/style.css');

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' :: ' + detail : ''}`); }
}

console.log('== 追跡イベント「おにぎりの亡霊」 ==');

// mazeFindPath を実コードから取り出して動かす
const fnMatch = mazeGenerate.match(/function mazeFindPath[\s\S]*?\n}\nwindow\.mazeFindPath/);
check('経路探索: mazeFindPath が定義されている', !!fnMatch);
let mazeFindPath = null;
if (fnMatch) {
  const { transformSync } = require('rolldown/experimental');
  const fnText = fnMatch[0].replace(/\nwindow\.mazeFindPath$/, '');
  const js = transformSync('maze-find-path.ts', fnText).code;
  mazeFindPath = eval(`(${js.replace('function mazeFindPath', 'function')})`);
}
if (mazeFindPath) {
  // 3x3: 中央の壁で迂回が要る迷路
  const cell = (walls) => ({ visited: true, walls: Object.assign({ N: true, S: true, E: true, W: true }, walls) });
  const grid = [
    [cell({ S: false }), cell({ S: false }), cell({ S: false })],
    [cell({ N: false, S: false }), cell({ N: false, E: false, S: false }), cell({ N: false, W: false, S: false })],
    [cell({ N: false, E: false }), cell({ N: false, W: false, E: false }), cell({ N: false, W: false })],
  ];
  const p1 = mazeFindPath(grid, 0, 0, 0, 2);
  check('経路探索: 壁を避けて迂回する', p1.length === 6 && p1[p1.length - 1].r === 0 && p1[p1.length - 1].c === 2, JSON.stringify(p1));
  const p2 = mazeFindPath(grid, 2, 2, 2, 2);
  check('経路探索: 同じマスは空経路', p2.length === 0);
  const walled = [[cell({}), cell({})]];
  const p3 = mazeFindPath(walled, 0, 0, 0, 1);
  check('経路探索: 届かない場合は空経路', p3.length === 0);
  const p4 = mazeFindPath(null, 0, 0, 1, 1);
  check('経路探索: グリッドなしは空経路', p4.length === 0);
}

check('配線: ステージ11開始時に追跡が仕掛けられる', stage11.includes('armStage11Chase();'));
check('配線: 完了済みなら追跡は出ない', stage11.includes('stage11ChaseArmed = !stage11ChaseCleared();'));
check('配線: 追跡中は制限時間を止める', stage11.includes('if (stage11ChaseActive) return;'));
check('配線: ゴールはボスの間のゲート', stage11.includes('gateDist < 3.4'));
check('配線: 報酬は初回のみ500コイン', stage11.includes('STAGE11_CHASE_REWARD_COINS = 500') && stage11.includes('chaseEscape11Cleared'));
// 2026/12/11 仕様変更: 「捕まると単体戦闘になる」から「捕まると振り出しへ戻される」へ
check('配線: 亡霊だけに振り出し戻りの印が付く', stage11.includes('ghostReturnOnCatch: true'));
check('配線: エンカウント判定が亡霊だけ振り出し戻りへ分岐する', main.includes('e.ghostReturnOnCatch') && main.includes('onStage11GhostCaught'));
check('配線: 捕まるとプレイヤーと仲間が振り出しへ戻る', stage11.includes('player.position.set(stage11EntranceX, 0, stage11EntranceZ)') && stage11.includes('fieldPartyModels.forEach'));
check('配線: 捕まると亡霊が消える', stage11.includes('enemies.splice(idx, 1)') && stage11.includes('stage11ChaseCaughtOnce = true'));
check('配線: 再出現は振り出しから離れたときだけ(捕まった後)', stage11.includes('distFromEntrance > 10 || (!stage11ChaseCaughtOnce && stage11ChaseElapsed > 25)'));
check('配線: 完了はゲート到達だけ(撃破経路なし)', !stage11.includes("finishStage11Chase('defeat')") && stage11.includes('finishStage11Chase();'));
check('配線: 捕まったことが分かる表示', stage11.includes('ふりだしに戻された'));
check('非波及: ピエロは従来どおり捕まると戦闘(逃げられる)', mazeGenerate.includes("isNightmareClown: kind === 'nightmare'") && mazeGenerate.includes('fleeableEvent: true') && !mazeGenerate.includes('ghostReturnOnCatch'));
check('非波及: ステージ7の寄せた敵は従来どおり', stage7.includes('stage7Lured') && !stage7.includes('ghostReturnOnCatch'));
// 2026/12/18 変更: ピエロおにごっこだけプレイヤー基本速度。亡霊等は従来の4.35
check('非波及: ピエロ以外は追跡速度が従来どおり', main.includes('e.clownTag') && main.includes('? PLAYER_SPEED') && main.includes("chaseEventSpeed === 'number') ? e.chaseEventSpeed : 4.35"));
check('配線: 追跡AIがBFS経路で動く', main.includes('e.chaseEvent') && main.includes('mazeFindPath(grid, from.r, from.c, to.r, to.c)'));
check('配線: 戦闘直後の猶予中は追跡が止まる', main.includes('performance.now() > encounterGraceUntil'));
check('配線: 追跡の更新が毎フレーム呼ばれる', main.includes('updateStage11Chase(dt)'));
check('演出: 追跡中は画面端が脈打つ', indexHtml.includes('id="chase-vignette"') && css.includes('chase-vignette-pulse'));

console.log(failed === 0 ? '全チェック合格' : `${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
