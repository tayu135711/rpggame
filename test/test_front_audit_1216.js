// 2026/12/16 点検: フロント監査候補1〜4の回帰テスト
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const coop = fs.readFileSync(path.join(root, 'js/coop-battle.ts'), 'utf8');
const save = fs.readFileSync(path.join(root, 'js/save.ts'), 'utf8');
const cloud = fs.readFileSync(path.join(root, 'js/cloud-save.ts'), 'utf8');
const hub = fs.readFileSync(path.join(root, 'js/online-hub.ts'), 'utf8');
let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log('ok - ' + name); }
  else { failed++; console.log('NG - ' + name); }
}
const authority = coop.slice(coop.indexOf('function coopSanitizeAuthorityState'), coop.indexOf('function coopSanitizeEvents'));
const events = coop.slice(coop.indexOf('function coopSanitizeEvents'), coop.indexOf('function coopSanitizeStartState'));

// 候補1: turn系stateの検証残り
check('botOwnersを権威state検証で丸める', authority.includes('coopSanitizeBotOwners'));
check('botNamesを権威state検証で丸める', /state\.botNames\s*=/.test(authority));
check('bossAngerTurnsを丸める', authority.includes('state.bossAngerTurns = turns'));
check('bossGlareTurnsを丸める', authority.includes('state.bossGlareTurns = turns'));
check('lastAllySkillを検証する', /state\.lastAllySkill\s*=/.test(authority));
check('lastEnemySkillを検証する', /state\.lastEnemySkill\s*=/.test(authority));
check('fightersのdrawnを検証する', /out\.drawn\s*=/.test(authority));
check('minionsのanger/glareを残して丸める',
  authority.includes('angerTurns: turns(src.angerTurns)') && authority.includes('glareTurns: turns(src.glareTurns)'));

// 候補2: イベント検証残り
check('buffStatesを検証する', events.includes('out.buffStates'));
check('mpRestoreTargetsを検証する', events.includes('out.mpRestoreTargets'));
check('statusTurnsを丸める', events.includes('out.statusTurns'));
check('statusMultを丸める', events.includes('out.statusMult'));
check('statusを既知一覧で検証する', /COOP_EVENT_STATUSES|statuses\.includes/.test(events));
check('mpCost/desperateIntensityを丸める',
  events.includes('out.mpCost') && events.includes('out.desperateIntensity'));

// 候補3: お知らせ描画異常系
check('お知らせitemsのnull等を除外する', hub.includes('onlineAnnouncementItems'));
check('未読判定もnull混入で落ちない', (hub.match(/onlineAnnouncementItems/g) || []).length >= 3);
check('画像data URLの改行・空白を吸収する', /replace\(\/\\s\+\/g/.test(hub));
check('画像は再描画でもキャッシュを使う', hub.includes('onlineAnnouncementImageCache'));

// 候補4: BOM残り経路
check('loadGameでBOMを正規化する', /function loadGame[\s\S]{0,400}stripSaveBom\(raw\)/.test(save));
check('クラウド/引き継ぎ文字列のBOMを正規化する', cloud.includes('stripCloudBom') || cloud.includes('\\uFEFF'));

console.log(`\n結果: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
