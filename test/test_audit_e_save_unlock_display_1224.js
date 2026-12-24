// test_audit_e_save_unlock_display_1224.js — 規律全体チェック周E(2026/12/24)
// セーブ復元・未解放漏れ・表示一致:
// 1) 図鑑: 発見済み未捕獲セルのalt実名漏れ / 桜餅加入前のalt実名漏れ
// 2) 図鑑: 絞り込み選択肢と未発見セルの出現ステージが未解放分まで出ていた
// 3) 未解放イベントカード・詳細の実名と目的文の漏れ
// 4) 海図: 未解放・未発見の港マーカーが位置と総数を漏らし行き先にもできた
// 5) 捕獲説明(あそびかた・実習・子供NPC)に常時捕獲不可の例外が無かった
// 6) セーブ復元直後の追従仲間の向きが主人公と真逆だった
// 7) ため発動失敗時に「ためが残る」案内が無かった
// 数値・判定・報酬・解放条件・セーブ形式は変えない。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0, failed = 0;
function check(name, ok, detail) {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
}

const dex = read('js/island-dex.ts');
check('図鑑セルaltは未捕獲なら？？？', dex.includes("alt=\"${isCaught ? type.name : '？？？'}\""));
check('図鑑セルaltに無条件の実名が残っていない', !dex.includes('alt="${type.name}"'));
check('桜餅altは加入前？？？', dex.includes("alt=\"${sweetPotatoJoined ? '桜餅' : '？？？'}\""));
check('図鑑絞り込みは解放済みステージだけ', dex.includes('.filter((stage: any) => dexStageUnlocked(stage as number))'));
check('未発見セルの出現ステージは解放済みのときだけ', dex.includes('__dexStageUnlocked(homeStage)'));
check('捕獲実習に常時捕獲不可の例外', dex.includes('菌王のように、つめられない相手もいる'));

const stage = read('js/island-stage.ts');
check('未解放イベントカードは？？？と解放条件だけ',
  stage.includes('<div class="stage-item-text">？？？</div><small>🔒 ${getEventStageUnlockHint(event.no)}</small>'));
check('未解放イベント詳細名は？？？',
  stage.includes("setText('stage-detail-name', unlocked ?"));

const sailing = read('js/sailing.ts');
check('海図は未解放・未発見の港マーカーを出さない',
  sailing.includes('if (!visited.has(port.stageNo) && !stageUnlocked(port.stageNo)) return;'));

const help = read('index.html');
check('あそびかた捕獲文に常時捕獲不可の例外', help.includes('菌王のように弁当につめられない相手もいます'));

const village = read('js/village-town.ts');
check('子供NPC捕獲セリフに常時捕獲不可の例外', village.includes('菌王みたいに、つめられない相手も いるんだって'));

const party = read('js/party.ts');
check('追従仲間の生成直後の向きを主人公にそろえる', party.includes('m.rotation.y = angle;'));

const battle = read('js/battle-commands.ts');
check('ため発動失敗ログに残る案内', battle.includes('ためは のこっている！'));
check('ため案内はため中の技のときだけ', battle.includes('skill.chargeMult && fighter.chargingSkill === skill'));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
