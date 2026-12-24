// test_audit_o_endstate_1224.js — リリース前チェック周O(2026/12/24)
// 迷宮ギミック/ステージ進行/イベント終了後の状態復帰:
//  ・ステージ12の松明・石板・落とし穴・沼地・人魂が別ステージで反応しない
//  ・ピエロおにごっこ/亡霊追跡が場面遷移後に残らない(不可視追跡・遅延トースト・赤い縁)
//  ・ステージ11の暗転・タイマーバッジ・悪夢の幕が場面片付けで消える
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const maze = fs.readFileSync(path.join(root, 'js/maze-generate.ts'), 'utf8');
const main = fs.readFileSync(path.join(root, 'js/main.ts'), 'utf8');
const stage11 = fs.readFileSync(path.join(root, 'js/maze-stage11.ts'), 'utf8');
const stage12 = fs.readFileSync(path.join(root, 'js/maze-stage12.ts'), 'utf8');
const stage5 = fs.readFileSync(path.join(root, 'js/maze-stage5.ts'), 'utf8');
const stage13 = fs.readFileSync(path.join(root, 'js/maze-stage13.ts'), 'utf8');
let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`); }
}

// ステージ12: 探索中だけに絞るガード
check('ステージ12の場面ガードがある',
  stage12.includes('function stage12FieldActive(): boolean')
  && stage12.includes('currentStageNo === 12')
  && stage12.includes("currentMapMode === 'stage'"));
check('部屋1の松明はステージ12探索中だけ反応する',
  stage12.includes("if (!stage12FieldActive() || stage12ActiveRoom !== 'room1'"));
check('部屋4の松明・石板はステージ12探索中だけ反応する',
  stage12.includes("if (!stage12FieldActive() || stage12ActiveRoom !== 'room4'"));
check('落とし穴は別場面で落下を続けず高さを戻す',
  stage12.includes('if (!stage12FieldActive()) {\n    if (stage12PitfallFall) {')
  && stage12.includes('player.position.y = 0;'));
check('部屋5の落とし穴も同じガードを通る',
  stage12.includes("if (!stage12FieldActive()) { updateStage12Pitfall(dt); return; }"));
check('沼地の減速・泡アニメはステージ12探索中だけ',
  stage12.includes('if (!stage12FieldActive() || !stage12BogZones.length) return 1;')
  && stage12.includes('if (!stage12FieldActive()) return; // 別場面で破棄済みの沼地を書き続けない'));
check('人魂はステージ12でだけ漂う',
  main.includes("typeof currentStageNo !== 'undefined' && currentStageNo === 12"));
// 場面片付けで参照を捨てる(部屋セットアップはこの後に置き直す)
check('場面片付けでステージ12の松明・人魂・沼地の参照を捨てる',
  maze.includes("if (typeof stage12Torches !== 'undefined') stage12Torches = [];")
  && maze.includes("if (typeof stage12Room4Torches !== 'undefined') stage12Room4Torches = [];")
  && maze.includes("if (typeof stage12Wisps !== 'undefined') stage12Wisps = [];")
  && maze.includes("if (typeof stage12BogZones !== 'undefined') stage12BogZones = [];"));
// 部屋の進行状態そのものは片付けで消さない(順番判定・解いた記録は不変)
check('松明の順番判定は従来どおり',
  stage12.includes('function stage12CheckTorchOrder(')
  && !maze.includes('stage12ActiveRoom = null'));

// ステージ11: 暗転・タイマーは片付けで消え、入場は片付けの後に表示する
check('場面片付けでステージ11の暗転・タイマーを消す',
  maze.includes("document.getElementById('stage11-vignette')")
  && maze.includes("document.getElementById('stage11-timer-badge')"));
{
  const setup = stage11.slice(stage11.indexOf('function setupStage11()'),
    stage11.indexOf('/** あかりの捧げもの'));
  check('ステージ11入場は片付けの後に暗転・タイマーを表示する',
    setup.indexOf('clearStageObjects();') >= 0
    && setup.indexOf('clearStageObjects();') < setup.indexOf("vignetteEl.style.display = 'block'"));
}
check('亡霊追跡は場面遷移で静かに終わる',
  stage11.includes('function resetStage11ChaseAfterSceneChange(): void')
  && stage11.includes('if (stage11ChaseActive || stage11ChaseArmed) resetStage11ChaseAfterSceneChange();')
  && stage11.includes('!enemies.includes(stage11ChaseEnemy)'));
check('亡霊の報酬・捕獲時の振り出しは不変',
  stage11.includes('const STAGE11_CHASE_REWARD_COINS = 500;')
  && stage11.includes('function onStage11GhostCaught(): void'));

// ピエロおにごっこ: 開始ステージを控え、別ステージ・場面作り直しで残さない
check('ピエロ追跡は開始ステージを控える',
  maze.includes('let clownTagStartStageNo: number | null = null;')
  && maze.includes('clownTagStartStageNo = (typeof currentStageNo === \'number\') ? currentStageNo : null;'));
check('ピエロ追跡は別ステージで時間切れ扱いにせず終わる',
  maze.includes('function resetNightmareChaseAfterSceneChange(escaped: boolean): void')
  && maze.includes('currentStageNo !== clownTagStartStageNo')
  && maze.includes('resetNightmareChaseAfterSceneChange(floorIdx !== clownTagStartFloorIdx);'));
check('次の階への逃げ切り・撃破・時間上限は不変',
  maze.includes("if (floorIdx !== clownTagStartFloorIdx) { finishNightmareChase('escape'); return; }")
  && maze.includes("if (!nightmareChaseEnemy.alive) { finishNightmareChase('defeat'); return; }")
  && maze.includes('const NIGHTMARE_CHASE_TIME_LIMIT = 75;')
  && maze.includes('const CLOWN_TAG_TIME_LIMIT = 45;'));
check('悪夢登場の幕と停止旗は場面片付けで解除する',
  maze.includes("(window as any).nightmareStagingActive = false;")
  && maze.includes("nightmareCurtainEl.classList.remove('open')"));
check('追跡の赤い縁は場面片付けで消える',
  maze.includes("chaseVignetteEl.style.filter = 'opacity(0)';"));

check('ステージ5の霧目標は別ステージへ持ち越さない',
  stage5.includes('currentStageNo !== 5')
  && stage5.includes('spiritFogFarTarget = null;'));
check('ステージ13の扉板アニメは別ステージで止まる',
  stage13.includes('currentStageNo !== 13')
  && stage13.includes('stage13MemoryDoorPanelAnim = null;'));

console.log(`\n結果: PASS ${passed} / FAIL ${failed}`);
process.exit(failed ? 1 : 0);
