/*
  BGM8曲割り当てテスト (2026/12/16)
   ・Conjurer→ピエロ戦闘、ぷにぷに警報→序盤ボス(1・3)、畳の上の死闘→羊羹将軍だけ、
     わーにんぐ！→中盤ボス(6・8・12)、護身→中盤後半(9・13・105)、
     えんかうんとっ→ステージ1道中だけ、心理戦→13〜15道中だけ(16・17はFight2)、
     ファイッ→対戦・アリーナ・トレーナー戦(協力には広げない)
   ・余った既存曲の再割り当てと、使い回しの大きい曲の分割
   ・台帳・スタッフロール・README・あそびかたの音楽の卵表記、ゲイン・ループ点
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { transformSync } = require('rolldown/experimental');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  [PASS] ${name}`); }
  else { failed++; console.log(`  [FAIL] ${name}${detail ? '\n         ' + detail : ''}`); }
}
const strip = (code, name = 'x.ts') => transformSync(path.join(root, name), code).code;
function sliceConst(src, name) {
  const s = src.indexOf(`const ${name}`);
  if (s < 0) throw new Error('定数が見つからない: ' + name);
  return src.slice(s, src.indexOf('};', s) + 2);
}
function sliceFn(src, name) {
  const s = src.indexOf(`function ${name}`);
  if (s < 0) throw new Error('関数が見つからない: ' + name);
  return src.slice(s, src.indexOf('\n}\n', s) + 3);
}

const config = read('js/config.ts');
const audio = read('js/audio.ts');
const code = strip([
  sliceConst(config, 'BGM_PATHS'),
  sliceFn(config, 'getStageBgm'),
  sliceFn(config, 'getBossBgm'),
  sliceConst(config, 'BATTLE_BGM_BY_STAGE'),
  sliceFn(config, 'getBattleBgm'),
  'globalThis.__api = { BGM_PATHS, getStageBgm, getBossBgm, getBattleBgm };',
].join('\n'), 'js/config.ts');
const sandbox = { console: { warn() {}, log() {} } };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const { BGM_PATHS, getStageBgm, getBossBgm, getBattleBgm } = sandbox.__api;

console.log('\n[8曲の割り当て]');
check('ピエロ戦闘は Conjurer', BGM_PATHS.clown === 'audio/conjurer.bin');
check('序盤ボス1・3はぷにぷに警報', getBossBgm(1) === 'audio/punipuni.bin' && getBossBgm(3) === 'audio/punipuni.bin');
check('羊羹将軍だけ畳の上の死闘', getBossBgm(2) === 'audio/tatami.bin');
check('EX(怒りの羊羹将軍含む)は畳に広げない', getBossBgm(10) === 'audio/strong_enemy.bin');
check('中盤ボス6・8・12はわーにんぐ！', [6, 8, 12].every((n) => getBossBgm(n) === 'audio/warning.bin'));
check('中盤後半9・13・105は護身', [9, 13, 105].every((n) => getBossBgm(n) === 'audio/goshin.bin'));
check('ステージ1道中だけえんかうんとっ', getBattleBgm(1) === 'audio/encount.bin');
check('ステージ1探索曲は今のまま', getStageBgm(1) === 'audio/stage1.bin');
check('ステージ2道中は従来の battle', getBattleBgm(2) === 'audio/battle.bin');
check('13〜15道中だけ心理戦', [13, 14, 15].every((n) => getBattleBgm(n) === 'audio/shinrisen.bin'));
check('16・17道中は Fight2 を残す', [16, 17].every((n) => getBattleBgm(n) === 'audio/strong_enemy.bin'));
check('ファイッのキーがある', BGM_PATHS.fight === 'audio/fight.bin');

console.log('\n[場面配線]');
const battleUi = read('js/battle-ui.ts');
check('アリーナ・トレーナー戦はファイッ', battleUi.includes('isArenaBattle || (enemy as any).isTrainerBattle')
  && battleUi.includes('window.BGM_PATHS.fight'));
check('ピエロ戦闘は Conjurer', battleUi.includes('isNightmareClown') && battleUi.includes('window.BGM_PATHS.clown'));
check('協力分岐は従来どおり coopBgmKey(ファイッを広げない)',
  battleUi.includes('coopBgmKey') && !/isCoopBattle[\s\S]{0,200}BGM_PATHS\.fight/.test(battleUi));
const room = read('js/online-room.ts');
check('対戦はファイッ', room.includes('BGM_PATHS.fight'));

console.log('\n[余った既存曲の再割り当て・使い回し分割]');
check('Raid_FolkMetal2 はステージ7ボスへ', getBossBgm(7) === 'audio/boss6.bin');
check('Raid_FolkMetal はステージ16ボスへ', getBossBgm(16) === 'audio/boss105.bin');
check('海中庭園はステージ17ボスだけ', Object.values(BGM_PATHS).filter((p) => p === 'audio/dragon_stage.bin').length === 1);
check('差引き零はステージ11ボスへ', getBossBgm(11) === 'audio/boss_alt2.bin');
check('Blood Curdling は3か所まで', Object.values(BGM_PATHS).filter((p) => p === 'audio/haunted_house.bin').length === 3);
check('Orange はイベント101ボスへ', getBossBgm(101) === 'audio/stage_generic1.bin');
check('PsychoChemical はイベント102ボスだけ',
  Object.values(BGM_PATHS).filter((p) => p === 'audio/boss1.bin').length === 1 && getBossBgm(102) === 'audio/boss1.bin');
check('Konkurrence はステージ4ボスだけ',
  Object.values(BGM_PATHS).filter((p) => p === 'audio/boss_alt3.bin').length === 1 && getBossBgm(4) === 'audio/boss_alt3.bin');
check('無限の島の既定探索は不思議な森の曲', getStageBgm(18) === 'audio/mysterious_forest.bin');
const usage = {};
Object.values(BGM_PATHS).forEach((p) => { usage[p] = (usage[p] || 0) + 1; });
check('同じ曲の使用は最大3か所まで', Math.max(...Object.values(usage)) <= 3,
  JSON.stringify(Object.entries(usage).filter(([, n]) => n > 3)));

console.log('\n[音源・ゲイン・ループ・表記]');
for (const f of ['conjurer', 'punipuni', 'tatami', 'warning', 'goshin', 'encount', 'shinrisen', 'fight']) {
  check(`${f}.bin の実ファイルがある`, fs.existsSync(path.join(root, `audio/${f}.bin`)));
  check(`BGM_TRACK_GAIN に ${f}.bin`, audio.includes(`'${f}.bin':`));
}
check('fight.bin のループ点(頭の無音0.109秒)', audio.includes("'fight.bin': { start: 0.109, end: 63.551 }"));
const ledger = read('docs/music-credits.md');
for (const name of ['Conjurer', 'ぷにぷに警報', '畳の上の死闘', 'わーにんぐ！', '護身', 'えんかうんとっ', '心理戦', 'ファイッ', '音楽の卵（takai）']) {
  check(`台帳に ${name}`, ledger.includes(name));
}
for (const p of ['js/ending.ts', 'README.md', 'public/README.md', 'index.html']) {
  check(`${p} に音楽の卵の表記`, read(p).includes('音楽の卵（https://ontama-m.com/）（takai）'));
}
const deco = read('js/island-decoration.ts');
check('ジュークボックスに道中・ピエロ・対戦の曲', deco.includes('ステージ1道中戦闘')
  && deco.includes('ステージ13〜15道中戦闘') && deco.includes('ピエロ戦闘')
  && deco.includes('対戦・アリーナ・トレーナー戦'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
