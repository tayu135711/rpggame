/*
  わな・ギミックの注意書きを短い一言にしたことの自動検証 (2026/12/16 追加)

  ユーザー要望「わなとか注意書きが下に出るけど一言でいいと思う。
  こういうわなです。みたいな。そこに感情はいらない」への対応。
  近づいたとき・当たったときの注意書きが、事実だけの短い一言で、
  感嘆・励まし・冗談を含まないことを固定する。
  ダメージ量・判定・報酬・セーブ形式は対象外 (不変)。

  実行方法: node test/test_trap_warning_short.js
*/
const fs = require('fs');
const path = require('path');
const { loadActualFunction } = require('./actual_logic_loader');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}

// 感情表現・長い言い回しの目印。注意書きに入っていてはいけない
const EMOTIONAL = /！|……|だよ|しよう|みよう|気をつけて|がんば|すごい|やった/;

const trapNearHintText = loadActualFunction('js/maze-generate.ts', 'trapNearHintText').invoke;
const jellyNearHintText = loadActualFunction('js/maze-generate.ts', 'jellyNearHintText').invoke;
const stage14ZoneToastText = loadActualFunction('js/maze-stage14-16.ts', 'stage14ZoneToastText').invoke;
const stage15SwitchToastText = loadActualFunction('js/maze-stage14-16.ts', 'stage15SwitchToastText').invoke;
const stage16ZoneToastText = loadActualFunction('js/maze-stage14-16.ts', 'stage16ZoneToastText').invoke;

console.log('わな4種の近接注意書き:');
{
  const expected = {
    thorn: 'くりのいが。当たるとダメージを受けて吹き飛ぶ',
    press: 'もちつきの杵。影が濃い場所に落ち、当たると吹き飛ぶ',
    honey: 'はちみつの床。乗ると移動が遅くなる',
    soda: '炭酸の吹き出し口。泡の間は近づくと吹き飛ぶ',
  };
  for (const [kind, text] of Object.entries(expected)) {
    check(`${kind}: 一言の文面`, trapNearHintText(kind) === text, trapNearHintText(kind));
    check(`${kind}: 感情表現なし・短い`, !EMOTIONAL.test(trapNearHintText(kind)) && trapNearHintText(kind).length <= 30);
  }
}

console.log('滑る床・温度帯・日よけの注意書き:');
{
  check('ゼリー', jellyNearHintText('jelly') === 'ゼリーの床。乗ると滑る');
  check('濡れた床', jellyNearHintText('wet') === '濡れた床。乗ると滑る');
  check('凍った床', jellyNearHintText('ice') === '凍った床。乗ると滑る。雪の岸で止まる');
  check('冷凍棚', stage14ZoneToastText('freezer') === '冷凍棚。鮮度がほぼ進まない');
  check('冷蔵棚', stage14ZoneToastText('fridge') === '冷蔵棚。鮮度の進みが遅い');
  check('野菜室', stage14ZoneToastText('veg') === '野菜室。鮮度は通常どおり進む');
  check('日よけ開', stage15SwitchToastText(true) === '日よけを開けた。干し足場が浮いた');
  check('日よけ閉', stage15SwitchToastText(false) === '日よけを閉めた。足場が沈む');
  check('日陰', stage16ZoneToastText('shade') === '日陰。トロッコが速くなる');
  check('日向', stage16ZoneToastText('sun') === '日向。トロッコが遅くなる');
  const all = [
    jellyNearHintText('jelly'), jellyNearHintText('wet'), jellyNearHintText('ice'),
    stage14ZoneToastText('freezer'), stage14ZoneToastText('fridge'), stage14ZoneToastText('veg'),
    stage15SwitchToastText(true), stage15SwitchToastText(false),
    stage16ZoneToastText('shade'), stage16ZoneToastText('sun'),
  ];
  check('全部: 感情表現なし', all.every((t) => !EMOTIONAL.test(t)), all.join(' / '));
}

console.log('各ステージの注意書き (ソース固定):');
{
  const cases = [
    ['js/maze-generate.ts', '杵が当たった。ダメージ'],
    ['js/maze-generate.ts', 'とげが当たった。ダメージ'],
    ['js/maze-generate.ts', 'プリンの床。乗ると跳ねる'],
    ['js/maze-generate.ts', 'チョコの川。流れに逆らえない'],
    ['js/maze-generate.ts', 'ひび割れた床。踏むと落ちる'],
    ['js/maze-generate.ts', '床が抜けた'],
    ['js/maze-generate.ts', '動くチョコの壁。タイミングを見て通る'],
    ['js/maze-generate.ts', '偽の出口。元の場所に戻された'],
    ['js/maze-stage7.ts', '鉄板。踏むと跳ねて、敵が寄ってくる'],
    ['js/maze-stage7.ts', 'ポップコーン。弾ける瞬間に乗ると跳ぶ'],
    ['js/maze-stage7.ts', '火柱。当たると吹き飛ぶ'],
    ['js/maze-stage7.ts', '冷蔵室。火柱は止まっている'],
    ['js/maze-stage14-16.ts', '湿った砂。移動が遅くなる'],
    ['js/maze-stage14-16.ts', '大波。入口へ押し流される'],
    ['js/maze-stage14-16.ts', '重力の渦。円を描くように引かれる'],
    ['js/maze-stage14-16.ts', 'ここから先はトロッコ。ホームでZを押して乗る'],
    ['js/maze-stage6.ts', '回転寿司ベルト。乗ると運ばれる。横に歩くと降りられる'],
    ['js/maze-stage6.ts', 'ベルトの向きが逆になる'],
    ['js/maze-stage4.ts', '綱橋。横風が吹く'],
    ['js/maze-stage4.ts', '横風。進みが遅くなる'],
    ['js/maze-stage12.ts', 'ぬかるみ。移動が遅くなる'],
    ['js/maze-stage2.ts', '弱い地面。乗ると落ちる'],
    ['js/maze-stage7.ts', '弱い地面。乗ると落ちる'],
    ['js/maze-stage8.ts', '発酵室。壁の膨らみは止まっている'],
    ['js/maze-stage11.ts', '亡霊が追ってくる。ゲートまで逃げる'],
  ];
  for (const [file, text] of cases) {
    check(`${file}: 「${text}」`, read(file).includes(text) && !EMOTIONAL.test(text));
  }
}

console.log('旧い長い注意書きが残っていない:');
{
  const oldPhrases = [
    'わなは 見た目で わかるよ',
    '避けて通ろう',
    '乗ると滑って止まれないよ',
    '流れが強くて 逆らえない！',
    'ゆかが ひび割れている……気をつけて',
    '通るタイミングを 見はからおう',
    '弾ける瞬間に 乗ってみよう',
    '止まっている間に 通ろう',
    'キンキンに冷えて',
    '足が沈んで歩きにくい。入口の日よけを開けて干そう',
    '飴の線路が固くて、トロッコが速くなる！',
    '甲板の低い場所から 入口へ押し流される！',
    'ベルトに乗ると運ばれるよ。降りたい場所で',
    '風よけの踊り場で横風をしのごう',
    '移動が おそくなった！',
    '乗ると落ちそうだ',
    'ゆっくり休めそうだ',
    'ボスの間のゲートまで にげて！',
  ];
  const files = [
    'js/maze-generate.ts', 'js/maze-stage2.ts', 'js/maze-stage4.ts',
    'js/maze-stage6.ts', 'js/maze-stage7.ts', 'js/maze-stage8.ts',
    'js/maze-stage11.ts', 'js/maze-stage12.ts', 'js/maze-stage14-16.ts',
  ];
  const srcs = files.map((f) => [f, read(f)]);
  for (const phrase of oldPhrases) {
    const found = srcs.filter(([, src]) => src.includes(phrase)).map(([f]) => f);
    check(`「${phrase}」なし`, found.length === 0, found.join(','));
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
