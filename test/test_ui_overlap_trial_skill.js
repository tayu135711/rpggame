// test_ui_overlap_trial_skill.js — UI重なり2件の回帰テスト (2026/12/07 実機報告)
// 1. ステージ選択で「試練ステージに いどむ」ボタンがステージ説明文に重なっていた。
//    画面下部への絶対配置 (bottom:140px) が原因。アクションバー内へ移して固定する。
// 2. 戦闘のとくぎパネルで下部ボタン列がパネル下端で切れ、ターン表示にも重なっていた。
//    画面下端からの固定距離 (bottom:128px) とパネル全体スクロールが原因。
//    下部バーの上端基準 + リスト/説明だけのスクロールで固定する。
// 2026/12/09 更新: 対象選択・アイテム選択のスクロールバー撤去に合わせ、パネルは
//    下部バーの下端基準 (bottom:8px) で画面ほぼ全高まで使える形にし、一覧は
//    スクロールさせず2列グリッドで収める。ボタン列が常に見え、上端が画面外へ
//    出ないという当初の意図は維持する。
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const html = read('index.html');
const css = read('css/style.css');
const battleCommands = read('js/battle-commands.ts');
const onlineRoom = read('js/online-room.ts');

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) { pass++; console.log('PASS: ' + name); }
  else { fail++; console.log('FAIL: ' + name + (detail ? ' — ' + detail : '')); }
}

function cssRule(selector) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp('(^|\\n)' + esc + ' \\{([^}]*)\\}'));
  // コメント内の旧表記 (bottom:128px 等) に反応しないよう除いてから返す
  return m ? m[2].replace(/\/\*[\s\S]*?\*\//g, '') : '';
}

// ---------- 1. 試練ステージへの近道ボタン ----------
console.log('\n[trial-button] 説明文に重ならない配置');
{
  const footerStart = html.indexOf('id="stage-preview-footer"');
  const footerEnd = html.indexOf('id="btn-stage-select-exit"', footerStart);
  check('アクションバー (#stage-preview-footer) がある', footerStart >= 0 && footerEnd > footerStart);
  const footerInner = footerStart >= 0 && footerEnd > footerStart ? html.slice(footerStart, footerEnd) : '';
  check('試練ボタンはアクションバーから外れている(2026/12/16)', !footerInner.includes('id="btn-open-ex-stage-select"'));
  check('出発ボタンも同じアクションバー内にある', footerInner.includes('id="btn-depart"'));
  check('試練ボタンは画面直下の浮動配置に戻っていない',
    html.indexOf('id="btn-open-ex-stage-select"') < html.indexOf('id="btn-stage-select-exit"'));
}
{
  const rule = cssRule('#stage-preview-footer #btn-open-ex-stage-select');
  check('試練ボタンの配置ルールがある', rule.length > 0);
  check('試練ボタンは絶対配置でない', !/position:\s*absolute/.test(rule), rule);
  check('試練ボタンに画面下端基準の bottom が無い', !/bottom:/.test(rule), rule);
  check('試練ボタンはアクションバー左端に寄る (margin-right:auto)', /margin-right:\s*auto/.test(rule));
  check('試練ボタンのタップ領域は44px以上', /min-height:\s*44px/.test(rule));
  check('スマホ向け上書きにも bottom 指定が残っていない',
    !/#btn-open-ex-stage-select \{[^}]*bottom:/.test(css));
  const footerRule = cssRule('#stage-preview-footer');
  check('アクションバーは狭い幅で折り返す', /flex-wrap:\s*wrap/.test(footerRule));
}
{
  // 高さが足りない画面でフッターが画面外へ押し出されないこと。
  // 2026/12/12 変更(実機指摘): 詳細ペイン自体を縦スクロールにし、出発バーを
  // 下部固定にした(PCの高さ720px級でも出発ボタンが見える形)。
  const paneRule = cssRule('#stage-detail-pane');
  const footerRule2 = cssRule('#stage-preview-footer');
  check('詳細ペインは縦スクロールし、出発バーは下部固定 (フッターが画面外へ出ない)',
    /overflow-y:\s*auto/.test(paneRule) && /overflow-x:\s*hidden/.test(paneRule)
    && /position:\s*sticky/.test(footerRule2) && /bottom:\s*0/.test(footerRule2), paneRule);
  const bodyRule = cssRule('#stage-preview-body');
  check('本文だけがスクロールする', /overflow-y:\s*auto/.test(bodyRule) && /min-height:\s*calc\(1\.65em \* 3/.test(bodyRule), bodyRule);
  check('スマホ横持ちではペイン内スクロールでも出発バーが固定される',
    /@media \(orientation: landscape\) and \(max-height: 520px\)[\s\S]*?#stage-detail-pane \{ overflow-y: auto;/.test(css)
    && /#stage-preview-footer \{[^}]*position:\s*sticky;[^}]*bottom:\s*0;/.test(css));
  const heroRule = cssRule('#stage-preview-hero');
  check('プレビューは高さ不足時に縮む', /flex:\s*1 1 230px/.test(heroRule) && /min-height:/.test(heroRule), heroRule);
  const enemiesRule = cssRule('#stage-preview-enemies');
  const enemyListRule = cssRule('#stage-preview-enemy-list');
  check('出現敵の枠は高さを保ちチップが横スクロールする',
    /flex:\s*0 0 auto/.test(enemiesRule) && /flex-wrap:\s*nowrap/.test(enemyListRule) && /overflow-x:\s*auto/.test(enemyListRule), enemiesRule + enemyListRule);
}

// ---------- 2. とくぎ/アイテムパネル ----------
console.log('\n[skill-panel] ボタン列が切れず、ターン表示に重ならない配置');
{
  const barIdx = html.indexOf('id="battle-bottom-bar"');
  const allyIdx = html.indexOf('id="ally-hp-list"');
  const itemIdx = html.indexOf('id="item-panel"');
  const skillIdx = html.indexOf('id="skill-panel"');
  const menuIdx = html.indexOf('id="battle-menu-backdrop"');
  check('パネル類が下部バー内にある (味方カードの後・戦闘メニューの前)',
    barIdx >= 0 && allyIdx > barIdx && itemIdx > allyIdx && skillIdx > itemIdx && menuIdx > skillIdx,
    JSON.stringify({ barIdx, allyIdx, itemIdx, skillIdx, menuIdx }));
  const scrollIdx = html.indexOf('id="skill-panel-scroll"');
  const listIdx = html.indexOf('id="skill-panel-list"');
  const bodyIdx = html.indexOf('id="skill-panel-body"');
  const buttonsIdx = html.indexOf('id="skill-panel-buttons"');
  check('リスト+説明はスクロール枠の中、ボタン列はその外にある',
    scrollIdx > skillIdx && listIdx > scrollIdx && bodyIdx > listIdx && buttonsIdx > bodyIdx,
    JSON.stringify({ scrollIdx, listIdx, bodyIdx, buttonsIdx }));
}
{
  const barRule = cssRule('#battle-bottom-bar');
  check('下部バーが配置の基準 (position:relative) になっている', /position:\s*relative/.test(barRule));
  const skillRule = cssRule('#skill-panel');
  check('とくぎパネルは下部バーの下端基準 (bottom:8px)', /bottom:\s*8px/.test(skillRule), skillRule);
  check('とくぎパネルに画面下端基準の固定距離が残っていない', !/bottom:\s*128px/.test(skillRule));
  check('とくぎパネルは縦flexでボタン列を固定する', /flex-direction:\s*column/.test(skillRule));
  check('とくぎパネルの高さは画面内に収まる上限を持つ', /max-height:[^;]*100dvh/.test(skillRule));
  // 高さ360px級の画面で上端が画面外へ出ないよう、高さの下限を持たない
  check('とくぎパネルの高さに下限が無い (短い画面で上端が切れない)',
    !/max-height:[^;]*max\(\s*\d+px/.test(skillRule), skillRule);
  const scrollRule = cssRule('#skill-panel-scroll');
  check('スクロール枠はリスト+説明だけを流す', /overflow-y:\s*auto/.test(scrollRule) && /min-height:\s*0/.test(scrollRule));
  const buttonsRule = cssRule('#skill-panel-buttons');
  check('ボタン列は縮まず常に見える', /flex:\s*0 0 auto/.test(buttonsRule));
  const itemRule = cssRule('#item-panel');
  check('アイテムパネルも下部バーの下端基準', /bottom:\s*8px/.test(itemRule) && /flex-direction:\s*column/.test(itemRule));
  check('アイテムパネルの高さにも下限が無い', !/max-height:[^;]*max\(\s*\d+px/.test(itemRule), itemRule);
  const itemListRule = cssRule('#item-panel-list');
  check('アイテム一覧はスクロールさせず2列グリッドで収める',
    /overflow:\s*visible/.test(itemListRule) && /grid-template-columns:\s*repeat\(2/.test(itemListRule) && /min-height:\s*0/.test(itemListRule));
}
{
  check('通常戦闘のパネル表示は flex で開く',
    !/skillPanel\.style\.display = 'block'/.test(battleCommands)
    && !/skillPanel\.style\.display === 'block'/.test(battleCommands)
    && /skillPanel\.style\.display = 'flex'/.test(battleCommands));
  check('アイテムパネルも flex で開く',
    !/itemPanel\.style\.display = 'block'/.test(battleCommands)
    && !/itemPanel\.style\.display === 'block'/.test(battleCommands)
    && /itemPanel\.style\.display = 'flex'/.test(battleCommands));
  check('対戦のパネル表示も flex で開く',
    /pvpSkillPanel\.style\.display = 'flex'/.test(onlineRoom)
    && !/pvpSkillPanel\.style\.display = 'block'/.test(onlineRoom));
  check('対戦でパネルを下部バーから引き剥がさない (バーと一緒に移動する)',
    !onlineRoom.includes('skill-panel-home') && !/appendChild\(pvpSkillPanel\)/.test(onlineRoom));
}

console.log(`\n結果: PASS ${pass} / FAIL ${fail}`);
process.exit(fail > 0 ? 1 : 0);
