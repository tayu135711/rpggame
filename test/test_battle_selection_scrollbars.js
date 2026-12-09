// 戦闘の対象選択・アイテム選択・とくぎパネルにスクロールバーが出ないことの固定テスト。
// 実機指摘: 対象選択で味方4人目が切れてスクロールしないと見えなかった。
const fs = require('fs');
const path = require('path');
const repoRoot = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(repoRoot, 'css/style.css'), 'utf8');

let passed = 0, failed = 0;
function check(name, ok) {
  if (ok) { passed++; console.log(`ok - ${name}`); }
  else { failed++; console.log(`FAIL - ${name}`); }
}
function block(selector) {
  const re = new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}');
  const m = css.match(re);
  return m ? m[1] : '';
}

const itemPanel = block('#item-panel');
check('アイテムパネルは画面ほぼ全高まで使える', /max-height:\s*calc\(100dvh - 24px\)/.test(itemPanel));
check('アイテムパネルは下端基準で上端が切れない', /bottom:\s*8px/.test(itemPanel));

const itemList = block('#item-panel-list');
check('アイテム一覧はスクロールしない', !/overflow-y:\s*auto/.test(itemList) && /overflow:\s*visible/.test(itemList));
check('アイテム一覧は2列グリッド', /grid-template-columns:\s*repeat\(2,/.test(itemList));
check('対象選択のもどるは全幅', /#item-panel-list > #btn-item-target-back/.test(css) && /#item-panel-list > #btn-skill-target-back/.test(css));

const skillScroll = block('#skill-panel-scroll');
// 統合方針: とくぎパネルは PR #108 の確保方式(バーの場所を常に確保+横スクロール無効)を維持
check('とくぎパネルは確保方式(ちらつき解消)', /scrollbar-gutter:\s*stable/.test(skillScroll) && /overflow-x:\s*hidden/.test(skillScroll));
check('とくぎ選択ボタンは枠込み幅', /\.skill-choice-btn \{[^}]*box-sizing:\s*border-box/.test(css));
const skillPanel = block('#skill-panel');
check('とくぎパネルも画面ほぼ全高まで使える', /max-height:\s*calc\(100dvh - 24px\)/.test(skillPanel));

// 幾何の目安: 高さ390pxの横持ちで、アイテム最大8品目(2列=4行)が収まること
function num(re, text, fallback) { const m = text.match(re); return m ? parseFloat(m[1]) : fallback; }
const shortBlock = css.match(/@media \(max-height: 500px\) \{([\s\S]*?)\n\}/);
check('低い画面向けの詰めがある', !!shortBlock);
const shortCss = shortBlock ? shortBlock[1] : '';
const rowH = num(/\.item-row \{ min-height: (\d+)px/, shortCss, 52);
const gap = num(/#item-panel-list \{ gap: (\d+)px/, shortCss, 8);
const titleH = 16 + 7 + 7 + 1; // 文字16px + margin/padding/border
const listH = rowH * 4 + gap * 3; // 8品目 = 4行
const panelH = 10 + titleH + listH + 8 + 36 + 9; // padding上下 + とじる + margin
check(`高さ390pxでアイテム8品目が収まる(概算${panelH}px <= 366px)`, panelH <= 390 - 24);

const targetH = num(/\.item-target-row \{ min-height: (\d+)px/, shortCss, 56);
const targetPanelH = 10 + titleH + (targetH * 2 + gap) + 8 + 36 + 8 + 36 + 9; // 4人=2行 + もどる + とじる
check(`高さ390pxで対象4人が収まる(概算${targetPanelH}px <= 366px)`, targetPanelH <= 390 - 24);

// 文字サイズ下限12pxを割っていない
check('対象HP表示は12px以上', num(/\.item-target-hp \{[^}]*font-size: (\d+)px/, css, 0) >= 12);
check('アイテム説明は12px以上', num(/\.item-row-copy small \{[^}]*font-size: (\d+)px/, css, 0) >= 12);

// 横展開: 探索中のもちもの一覧もバーは見せない
check('もちもの一覧のバーは非表示', /#inventory-list \{[^}]*scrollbar-width: none/.test(css) && /#inventory-list::-webkit-scrollbar \{ display: none/.test(css));

console.log(`\ntest_battle_selection_scrollbars: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
