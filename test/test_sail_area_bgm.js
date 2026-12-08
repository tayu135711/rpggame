/*
  船移動の海域別BGM (2026/12/08 受け入れ準備) の回帰テスト
  - 海域1〜4の曲の受け口 (BGM_PATHS.sailArea1〜4 と getSailBgm)
  - 出航・海域ゲート通過・ファストトラベル・海戦からの帰還で海域の曲へ切り替わる配線
  - 曲が届くまでは島の曲で代用され、無音にならないこと
  実行方法: node test/test_sail_area_bgm.js
*/
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const config = read('js/config.ts');
const sailing = read('js/sailing.ts');

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? ' :: ' + detail : ''}`); }
}

console.log('== 船移動の海域別BGM ==');

for (let areaId = 1; areaId <= 4; areaId++) {
  check(`受け口: sailArea${areaId} が BGM_PATHS にある`,
    new RegExp(`sailArea${areaId}:\\s*'audio/[^']+\\.(mp3|bin)'`).test(config));
}
check('割り当て: ひだまり海とうみかぜ海は同じ曲',
  (config.match(/sailArea[12]:\s*'audio\/sail_area1\.bin'/g) || []).length === 2);
check('割り当て: あらなみ海としんかい封印海域は同じ曲',
  (config.match(/sailArea[34]:\s*'audio\/sail_area3\.bin'/g) || []).length === 2);
check('同梱形式: 音源そのものではなく .bin で同梱されている',
  fs.existsSync(path.join(root, 'audio/sail_area1.bin')) && fs.existsSync(path.join(root, 'audio/sail_area3.bin')));
check('同梱形式: .bin は mp3 の素の形ではない(先頭がID3/フレーム同期でない)', (() => {
  const head = fs.readFileSync(path.join(root, 'audio/sail_area1.bin')).subarray(0, 3);
  return head.toString('latin1') !== 'ID3' && !(head[0] === 0xff && (head[1] & 0xe0) === 0xe0);
})());
const audio = read('js/audio.ts');
check('配線: .bin は復号して再生される',
  audio.includes('playEncodedBgm') && audio.includes('resolveEncodedBgm') && audio.includes("src.endsWith('.bin')"));
check('配線: 復号失敗時は島の曲で代用する', audio.includes('BGM_PATHS.island'));
check('配線: 島の曲自体の復号失敗では再試行しない(無限ループ防止)', audio.includes('path !== BGM_PATHS.island'));
const ending = read('js/ending.ts');
check('クレジット: スタッフロールに PeriTune が載る', ending.includes("'BGM: PeriTune（https://peritune.com/）'"));
check('受け口: getSailBgm が海域番号で引ける',
  config.includes('function getSailBgm(areaId: number)') && config.includes('BGM_PATHS[`sailArea${areaId}`]'));
check('受け口: 未知の海域は島の曲へフォールバックする',
  config.includes('?? BGM_PATHS.island'));
check('配線: sailPlayAreaBgm が現在の海域の曲を流す',
  sailing.includes('function sailPlayAreaBgm()') && sailing.includes('playBgm(getSailBgm(sailCurrentAreaId))'));
check('配線: 出航時に海域の曲を流す',
  /sailingActive = true;\s*\n\s*sailPlayAreaBgm\(\);/.test(sailing));
check('配線: 海域ゲート通過時に曲を切り替える',
  /sailCurrentAreaId = gate\.toAreaId;\s*\n\s*sailPlayAreaBgm\(\);/.test(sailing));
check('配線: ファストトラベル到着時に曲を切り替える',
  /sailCurrentAreaId = port\.areaId;\s*\n\s*sailPlayAreaBgm\(\);/.test(sailing));
check('配線: 海戦から航行へ戻るとき海域の曲に戻る',
  !sailing.includes('playBgm(BGM_PATHS.island)') && (sailing.match(/sailPlayAreaBgm\(\)/g) || []).length >= 4);

console.log(failed === 0 ? '全チェック合格' : `${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
