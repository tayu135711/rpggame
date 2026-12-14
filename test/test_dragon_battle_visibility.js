/*
  龍の戦闘が見えない問題の回帰テスト (2026/12/14 追加)
  実機指摘: ステージ16裏ボス「飴の大龍」の戦闘が岩などで見えず、
  背景が夕方で暗くて見えない。
  原因は3つ重なっていた:
   (1) ステージ16の中景が表に無く既定(岩・結晶・岩)に落ち、大きな龍の
       背後に暗い岩が並んでいた(14/15/17も同じく既定落ち)。
   (2) 岩の色が groundOuter そのままで、暗いステージではほぼ黒い塊だった。
   (3) ステージ16の空・地面・地平線が暗く、霧(6〜14)が龍までの距離で
       約4割効いて暗い霧色へ寄せていた。同系統の夕方・夜ステージ
       (12/13/17)も実効光量が低く敵が沈んでいた。
  数値・判定は変えず、背景と中景の見え方だけを直したことを固定する。
*/
const fs = require('fs');
const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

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
const effectiveLight = (t) => t.hemiIntensity * luminance(t.hemiSky) + t.sunIntensity * luminance(t.sunColor);
const fogFactorAt = (t, dist) => Math.min(1, Math.max(0, (dist - t.fogNear) / (t.fogFar - t.fogNear)));

console.log('\n[dragon visibility] 夕方・夜ステージの明るさ');
for (const stageNo of [12, 13, 16, 17]) {
  const t = parseTheme(stageNo);
  check(`ステージ${stageNo}のテーマが読める`, !!t);
  if (!t) continue;
  check(`ステージ${stageNo}の実効光量が0.85以上(${effectiveLight(t).toFixed(2)})`, effectiveLight(t) >= 0.85);
  check(`ステージ${stageNo}は敵までの距離10で霧がほぼ効かない(係数${fogFactorAt(t, 10).toFixed(2)})`, fogFactorAt(t, 10) <= 0.1);
  check(`ステージ${stageNo}の地面外周がほぼ黒でない(輝度${luminance(t.groundOuter).toFixed(2)})`, luminance(t.groundOuter) >= 0.15);
}
const t16 = parseTheme(16);
check('ステージ16の空が夕方のまま明るい(輝度0.4以上)', !!t16 && luminance(t16.skyTop) >= 0.4, t16 && luminance(t16.skyTop).toFixed(2));
check('ステージ16の地平線が暗く沈まない(輝度0.2以上)', !!t16 && luminance(t16.skyHorizon) >= 0.2, t16 && luminance(t16.skyHorizon).toFixed(2));

console.log('\n[dragon visibility] 中景(岩の遮蔽)');
const kindsStart = scene.indexOf('const BATTLE_ARENA_MIDGROUND_KINDS');
const kindsTable = scene.slice(kindsStart, scene.indexOf('};', kindsStart));
const kindsOf = (stageNo) => {
  const m = kindsTable.match(new RegExp(`\\n\\s*${stageNo}:\\s*\\[([^\\]]*)\\]`));
  return m ? [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]) : null;
};
for (const stageNo of [14, 15, 16, 17]) {
  const kinds = kindsOf(stageNo);
  check(`ステージ${stageNo}の中景が専用表にある(既定落ちしない)`, Array.isArray(kinds) && kinds.length >= 3);
}
const kinds16 = kindsOf(16) || [];
check('ステージ16の中景に岩(rockCluster/rockWall)が無い(龍の背後を塞がない)',
  kinds16.length > 0 && !kinds16.includes('rockCluster') && !kinds16.includes('rockWall'), kinds16.join(','));
check('岩の色は groundOuter と groundInner の中間で持ち上げる',
  /const rockColor = \(mixChannel\(16\) << 16\)/.test(scene) && scene.includes('const base = { rock: rockColor,'));
check('ステージ16/17に光の筋がある',
  /16: \{ count: 3, opacity: 0\.13, color: 0xffb36b \}/.test(scene)
  && /17: \{ count: 3, opacity: 0\.13, color: 0x9fe89a \}/.test(scene));

console.log(`\nTotal: ${passed + failed}, Passed: ${passed}, Failed: ${failed}`);
process.exit(failed ? 1 : 0);
