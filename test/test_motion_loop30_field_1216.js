// モーション点検ループ30(フィールド系統)の回帰テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(name, ok) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name); }
}
const gen = read('js/maze-generate.ts');
const s11 = read('js/maze-stage11.ts');
const sail = read('js/sailing.ts');
const weather = read('js/weather-time.ts');
const css = read('css/style.css');

// 1 悪夢ピエロ: 出現せり上がり・逃走/時間切れフェード・ビネット消え側
{
  check('1a ピエロ出現にせり上がり(速度・判定は不変)',
    gen.includes('beginEnemySpawnRise(nightmareChaseEnemy);')
    && gen.includes('chaseEvent: true,'));
  const fin = gen.slice(gen.indexOf('function finishNightmareChase'),
    gen.indexOf('function finishNightmareChase') + 1600);
  check('1b 逃走/時間切れは共通フェード、defeatは従来どおり',
    fin.includes("if (clearedBy !== 'defeat') {")
    && fin.includes('beginEnemyMeshFadeOut(nightmareChaseEnemy.mesh);')
    // 抽出環境向けの即時破棄フォールバック(ループ15の破棄漏れ対策)も残す
    && fin.includes('disposeStageGeometry(nightmareChaseEnemy.mesh);'));
  check('1c 追跡ビネット消え側はfilter遷移(ピエロ・亡霊とも)',
    gen.includes("el.style.filter = 'opacity(0)';")
    && s11.includes("el.style.filter = 'opacity(0)';")
    && css.includes('transition: filter .35s ease;')
    // 入りの脈動・包絡は従来どおり
    && css.includes('chase-vignette-pulse 1.1s ease-in-out infinite,'));
}

// 2 隠しマーカー: 共通フェードで消えて破棄される。光も同じ残り率で落ちる
{
  const rev = gen.slice(gen.indexOf('function revealStageSecret'),
    gen.indexOf('function revealStageSecret') + 2200);
  check('2a 隠しマーカーはフェード消し(中身の出現は即時)',
    rev.includes('beginEnemyMeshFadeOut(secret.mesh);')
    && !rev.includes('window.scene.remove(secret.mesh);'));
  check('2b フェードは光量も落とし、二重開始しない',
    gen.includes('lights: Array<{ light: any; intensity: number }>')
    && gen.includes('for (const l of f.lights) l.light.intensity = l.intensity * remain;')
    && gen.includes('if (enemyMeshFades.some((f) => f.mesh === mesh)) return;'));
  // 数値プローブ: 残り率 remain は両端で速度0、光も姿と同じ率
  const smooth = (p) => { const c = Math.max(0, Math.min(1, p)); return c * c * (3 - 2 * c); };
  const remain = (p) => 1 - smooth(p);
  check('2c 数値プローブ(remain 0/0.5/1 = 1/0.5/0)',
    remain(0) === 1 && remain(0.5) === 0.5 && remain(1) === 0);
}

// 3 出現土煙: 装飾リスト登録で場面切替でも残らない
{
  check('3 土煙を装飾リストへ登録し通常終了で外す',
    gen.includes('if (typeof stageDecorations !== \'undefined\') stageDecorations.push(puff);')
    && gen.includes('const di = stageDecorations.indexOf(d.mesh);'));
}

// 4 漂流物: 再出現の入り包絡と、入り途中の取得で大きさが跳ばない
{
  check('4a 再出現は入り包絡(時刻・位置・報酬は不変)',
    sail.includes('state.enter01 = 0;')
    && sail.includes('const enterScale = sailTreasureEnterScale01(state.enter01);')
    && sail.includes('state.respawnAt = performance.now() + SAIL_DRIFT_RESPAWN_SEC * 1000;'));
  check('4b 入り途中の取得は退場の途中から',
    sail.includes("state.exit01 = typeof state.enter01 === 'number' ? 1 - state.enter01 : 0;"));
  // 数値プローブ: enterScale(e) = exitScale(1-e) の恒等式で大きさが連続
  const exitScale = (t) => { const c = Math.max(0, Math.min(1, t)); return 1 - c * c * (3 - 2 * c); };
  const enterScale = (t) => 1 - exitScale(t);
  check('4c 数値プローブ(入り0.3で拾うと大きさ不変)',
    Math.abs(enterScale(0.3) - exitScale(0.7)) < 1e-9
    && enterScale(0) === 0 && enterScale(1) === 1);
}

// 5 雨: 開始・終了の濃さ包絡。屋内は即時、天気判定は即時のまま
{
  check('5a 雨の濃さ包絡(0.8秒・最大0.55は従来どおり)',
    weather.includes('const RAIN_FADE_SEC = 0.8;')
    && weather.includes('const RAIN_OPACITY = 0.55;')
    && weather.includes('function updateRainFade(dt: number): void {')
    && weather.includes('updateRainFade(dt);'));
  check('5b 屋内は即時消し(家の中で降って見えない)',
    weather.includes('if (indoor) fieldRainFade01 = 0;'));
  // 数値プローブ: 60fpsで0.8秒=48フレーム、途中で濃さは単調
  const step = (cur, target, dt) => {
    const d = Math.max(0, Math.min(dt, 0.1)) / 0.8;
    return target > cur ? Math.min(target, cur + d) : Math.max(target, cur - d);
  };
  let fade = 0;
  for (let i = 0; i < 48; i++) fade = step(fade, 1, 1 / 60);
  check('5c 数値プローブ(48フレームで満ち、非表示復帰の大きなdtでも0.1秒分だけ)',
    Math.abs(fade - 1) < 1e-9 && Math.abs(step(0, 1, 60) - 0.125) < 1e-9);
}

// 6 宝箱ショーケース: 差し替えラベルのテクスチャ・素材を破棄
{
  check('6 ラベル差し替えで破棄する',
    gen.includes('if (sc.labelSprite.material.map) sc.labelSprite.material.map.dispose();')
    && gen.includes('sc.labelSprite.material.dispose();'));
}

console.log(`\n結果: ${pass} passed / ${fail} failed`);
process.exit(fail ? 1 : 0);
