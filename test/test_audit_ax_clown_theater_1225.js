// test_audit_ax_clown_theater_1225.js — リリース前チェック周AX(2026/12/25)
// ピエロタイム・夜の劇場・おにごっこの状態遷移:
//  ・ダーツを投げた後(throw/result)はEsc・やめる・一括クローズで結果を捨てられない
//    (結果を見てから取り消して再挑戦できる抜け道を塞ぐ。投げる前のキャンセルは従来どおり)
//  ・会話明けのおにごっこ開始は場面世代を確認し、場面が変わっていたら別場面で始めない
//  ・通常ハズレの土台敵が無いとき、追跡状態(kind/制限時間/開始階)を汚さない
//  ・赤い縁はピエロとステージ11亡霊で共有のため、片方が終わっても
//    もう片方が追跡中なら消さない
//  ・劇場ピエロは近づいた主人公へ向き、追跡ピエロは出現時から主人公を向き、
//    猶予中(出現直後・逃走直後)も向きだけは追い続ける(背中向け待機にしない)
// 数値・割合・時間上限・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const maze = fs.readFileSync(path.join(root, 'js/maze-generate.ts'), 'utf8');
const main = fs.readFileSync(path.join(root, 'js/main.ts'), 'utf8');
const stage11 = fs.readFileSync(path.join(root, 'js/maze-stage11.ts'), 'utf8');
let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`); }
}

// 投擲後のキャンセルで結果を捨てられない
{
  const finish = maze.slice(maze.indexOf('function finishClownTheater'),
    maze.indexOf('function startClownDartCharge'));
  check('投げた後(throw/result)のキャンセルは結果を捨てない',
    finish.includes("if (!result && state.phase !== 'aim') return;"));
  check('投げる前のキャンセルは従来どおりイベント未消費',
    finish.includes('elder.completed = false;')
    && finish.includes('elder.promptAnswered = true;'));
}

// 会話明け開始の世代ガード(通常ハズレ・悪夢の両方)
check('通常ハズレの会話明け開始は場面世代を確認する',
  maze.includes('const tagGeneration =')
  && (maze.match(/clownTagGenerationChanged\(tagGeneration\)/g) || []).length >= 2);
check('場面が変わっていたらおにごっこを始めず逃げ切りとして知らせる',
  maze.includes('function clownTagGenerationChanged(')
  && maze.includes('逃げ切った！ ピエロは幕の向こうへ消えた……'));
{
  const spawn = maze.slice(maze.indexOf('function spawnClownTagChaser'),
    maze.indexOf('function finishNightmareChase'));
  check('追跡開始は探索中(stage)だけに絞る',
    spawn.includes("currentMapMode !== 'stage'"));
}

// 土台敵が無いときに追跡状態を汚さない(状態代入は土台確定の後)
{
  const spawn = maze.slice(maze.indexOf('function spawnClownTagChaser'),
    maze.indexOf('function finishNightmareChase'));
  const baseGuard = spawn.indexOf('if (!baseEnemy) return;');
  const kindAssign = spawn.indexOf('clownTagKind = kind;');
  check('通常ハズレの土台が無いとき追跡状態を代入しない',
    baseGuard >= 0 && kindAssign > baseGuard);
}

// 赤い縁の共有(ピエロ×亡霊)
check('ピエロ追跡終了時に亡霊追跡中なら赤い縁を消さない',
  maze.includes('stage11ChaseState')
  && maze.includes('if (!on && typeof (window as any).stage11ChaseState === \'function\''));
check('亡霊追跡終了時にピエロ追跡中なら赤い縁を消さない',
  stage11.includes('nightmareClownChaseState')
  && stage11.includes('if (!on && typeof (window as any).nightmareClownChaseState === \'function\''));

// 向き・待機復帰
check('劇場ピエロは近づいた主人公へ滑らかに向く',
  maze.includes('周AX') && maze.includes('elder.mesh.rotation.y +='));
check('追跡ピエロは出現時に主人公を向く',
  maze.includes('mesh.rotation.y = Math.atan2(player.position.x - x, player.position.z - z);'));
check('追跡イベントは猶予中も主人公への向きだけ追い続ける',
  main.includes('周AX') && main.includes('猶予中も向きだけ'));

// 数値・割合・時間上限は不変
check('的の割合40/30/22.5/7.5は不変',
  maze.includes("span: 0.40") && maze.includes("span: 0.30")
  && maze.includes("span: 0.225") && maze.includes("span: 0.075"));
check('おにごっこ時間上限45秒/75秒は不変',
  maze.includes('const CLOWN_TAG_TIME_LIMIT = 45;')
  && maze.includes('const NIGHTMARE_CHASE_TIME_LIMIT = 75;'));
check('次の階への逃げ切り・撃破・時間切れの判定は不変',
  maze.includes("if (floorIdx !== clownTagStartFloorIdx) { finishNightmareChase('escape'); return; }")
  && maze.includes("if (!nightmareChaseEnemy.alive) { finishNightmareChase('defeat'); return; }")
  && maze.includes("finishNightmareChase('timeout')"));

console.log(`\n結果: PASS ${passed} / FAIL ${failed}`);
process.exit(failed ? 1 : 0);
