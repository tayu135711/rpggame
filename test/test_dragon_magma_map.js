/*
  龍のマグママップ (2026/12/16 追加) の回帰テスト
  ユーザー指示「ドラゴンのいるマップを赤いマグマにしてほしい」。
  - 赤いゲートの先(裏ボス龍のアリーナ)だけ黒い岩場＋赤いマグマにする
  - 龍の戦闘背景だけ専用テーマ(916)にする。ステージ16通常エリア
    (飴の線路・トロッコ)と通常戦闘(16)は変えない
  - 点光源は増やさず発光素材だけで表現する
  - 歩行判定・出現条件・数値・宝箱ID・セーブ形式・クレジットは変えない
  実行方法: node test/test_dragon_magma_map.js
*/
const fs = require('fs');
const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

const maze = read('js/maze-stage14-16.ts');
const scene = read('js/battle-scene.ts');

function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}
function parseTheme(stageNo) {
  const tableStart = scene.indexOf('const STAGE_SKY_THEMES');
  const m = scene.slice(tableStart).match(new RegExp(`\\n\\s*${stageNo}:\\s*\\{([^}]*)\\}`));
  if (!m) return null;
  const body = m[1];
  const get = (key) => {
    const mm = body.match(new RegExp(`${key}:\\s*('([^']*)'|[\\d.]+)`));
    return mm ? (mm[2] !== undefined ? mm[2] : Number(mm[1])) : undefined;
  };
  return {
    skyTop: get('skyTop'), skyHorizon: get('skyHorizon'),
    groundInner: get('groundInner'), groundOuter: get('groundOuter'),
    hemiSky: get('hemiSky'), hemiIntensity: get('hemiIntensity'),
    sunColor: get('sunColor'), sunIntensity: get('sunIntensity'),
    fogNear: get('fogNear') ?? 6, fogFar: get('fogFar') ?? 14,
  };
}

console.log('\n[dragon magma] フィールド(赤いゲートの先)');
check('マグマ装飾ビルダーがある', maze.includes('function buildDragonMagmaArenaDecor()'));
check('床は黒い岩盤＋マグマのひび割れテクスチャ', maze.includes('function buildDragonMagmaFloorTexture()')
  && maze.includes("strokeCracks('#e64e0a'") && maze.includes("floor.name = 'dragon-magma-floor'"));
check('マグマだまり・壁の流れ・岩の柱・火の粉がある',
  maze.includes("'dragon-magma-pool'") && maze.includes("'dragon-magma-fall'")
  && maze.includes("'dragon-magma-rock-spire'") && maze.includes("'dragon-magma-embers'"));
check('装飾は龍アリーナ(dragon指定)のときだけ置く',
  maze.includes("const isDragonMagma = no === 16 && !!opts?.dragon;")
  && /if \(isDragonMagma\) \{\s*\n\s*const magmaDecor = buildDragonMagmaArenaDecor\(\);/.test(maze));
check('龍アリーナでは飴細工のKenney小物を置かない',
  maze.includes('if (!isDragonMagma) spawnEventKenneyEnvironment(no, 6, 6);'));
check('輪の飾りは発光きのこではなく黒い岩(配置は従来どおり半径6.5)',
  maze.includes('buildRockClusterProp(DRAGON_MAGMA_ARENA.rock)')
  && maze.includes('crystal.position.set(Math.cos(a) * 6.5, 0, Math.sin(a) * 6.5);'));
check('マグマ装飾に当たり判定を付けない(歩行判定は不変)',
  maze.includes("d.name !== 'dragon-magma-arena'"));
check('点光源を増やしていない(装飾ビルダー内にPointLightが無い)', (() => {
  const start = maze.indexOf('function buildDragonMagmaArenaDecor()');
  const end = maze.indexOf('function setupLateStageBossArena', start);
  return start >= 0 && end > start && !maze.slice(start, end).includes('PointLight');
})());
check('松明の点光源は従来どおり2本に1本', maze.includes('i % 2 === 0); // 点光源は2本に1本(龍でも増やさない)'));
check('ステージ16通常テーマ(飴の線路側)は変えていない',
  maze.includes('wall: 0x7a2a22, floor: 0x3a1a14, bossWall: 0x4a1a16, bossFloor: 0x24100c,'));
check('龍の出現条件・宝箱ID・クレジットに触れていない',
  maze.includes("kind: 'dragon',") && maze.includes('setupLateStageBossArena(16, { dragon: true })'));

console.log('\n[dragon magma] 戦闘背景(916)');
check('龍戦だけ専用背景916へ切り替える',
  scene.includes('const isDragonMagmaBattle = (window as any).dragonBossActive === true && currentStageNo === 16;')
  && scene.includes('isDragonMagmaBattle ? 916'));
check('マグマ戦闘背景ビルダーがある', scene.includes('function buildDragonMagmaBattleBackdrop()')
  && scene.includes('if (currentStage === 916) battleBgGroup.add(buildDragonMagmaBattleBackdrop());'));
check('戦闘背景にも点光源を足していない', (() => {
  const start = scene.indexOf('function buildDragonMagmaBattleBackdrop()');
  const end = scene.indexOf('function updateBattleBackground()', start);
  return start >= 0 && end > start && !scene.slice(start, end).includes('PointLight');
})());
check('地面テクスチャにマグマのひび割れを描く', scene.includes('if (stageNo === 916) {')
  && scene.includes("strokeCracks('#ffb02e', 0.8);"));
check('中景は岩壁と燃える結晶で、龍の背後中央を塞がない配置',
  scene.includes("916: ['rockWall', 'crystal', 'rockWall']")
  && scene.includes('if (stageNo === 16 || stageNo === 916) {'));
check('ステージ16通常戦闘テーマは変えていない',
  scene.includes("16: { skyTop: '#c96a3e', skyHorizon: '#7a3420'"));

const t = parseTheme(916);
check('916テーマが読める', !!t);
if (t) {
  const eff = t.hemiIntensity * luminance(t.hemiSky) + t.sunIntensity * luminance(t.sunColor);
  check(`実効光量が0.85以上で味方が沈まない(${eff.toFixed(2)})`, eff >= 0.85);
  check(`地平線が龍の黒い体をシルエットで読める明るさ(輝度${luminance(t.skyHorizon).toFixed(2)})`,
    luminance(t.skyHorizon) >= 0.25);
  check(`空は煙る赤茶で真っ赤ではない(輝度${luminance(t.skyTop).toFixed(2)})`,
    luminance(t.skyTop) >= 0.08 && luminance(t.skyTop) <= 0.3);
  const fogAt10 = Math.min(1, Math.max(0, (10 - t.fogNear) / (t.fogFar - t.fogNear)));
  check(`龍までの距離10で霧がほぼ効かない(係数${fogAt10.toFixed(2)})`, fogAt10 <= 0.1);
  check('地面は黒い岩盤寄り(外周が内側より暗い)',
    luminance(t.groundOuter) < luminance(t.groundInner));
}

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
