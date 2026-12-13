# BGMクレジット台帳

くうたびで使っているBGMの出どころ一覧。2026-12-08作成。

**ルール: 新しい曲を追加・差し替えるときは、必ずこの台帳に1行追記し、
スタッフロール（`js/ending.ts` の `ENDING_BGM_CREDITS`）・README・
あそびかた画面の表記と食い違わないようにする。出どころが分からない曲は使わない。**

音源ファイルは公開リポジトリでそのまま配布しないため、全曲
`audio/*.bin`（エンコード済み）で同梱し、再生時に復号している。
タケオのボイス（`audio/voice/takeo/`）は制作者本人の録音のためこの台帳の対象外。

## 配布元と規約の確認状況

| 配布元 | URL | 規約確認 | 主な条件 |
|---|---|---|---|
| MusMus（フリーBGM・音楽素材MusMus） | https://musmus.main.jp | 2026-12-08 確認済み | 商用利用可。クレジット表記が必須。音源そのものの2次配布禁止。AI学習・AIによる改変禁止 |
| 創作堂さくら紅葉 | https://yukizakura.net/ | 2026-12-08 確認済み | 無料音源は配布元名・URLの表記が必須。音源単体の再配布・販売禁止。AI学習禁止 |
| PeriTune | https://peritune.com/ | 2026-12-08 確認済み（https://peritune.com/about/） | 商用利用・加工可。クレジット任意。音源単体の配布・販売とContent ID登録は禁止。有償の場合は音源を取り出せない処置が必要 |

## 曲一覧

| ファイル | 曲名 | 作曲者 | 配布元 | 使用箇所（BGM_PATHSキー） |
|---|---|---|---|---|
| battle.bin | reflectable | watson | MusMus | battle、stage9、boss10、strongEnemy（通常戦闘・一部ボス） |
| boss1.bin | PsychoChemical | watson | MusMus | boss1、boss102 |
| box.bin | （タグなし） | watson | MusMus | box（パーティボックス） |
| dragon_stage.bin | 海中庭園 | watson | MusMus | boss7、boss11、boss16、boss17、dragonStage |
| forest_plain.bin | 導の森 | watson | MusMus | stage2、stage12、forestPlain |
| haunted_house.bin | Blood Curdling | watson | MusMus | stage11、stage17、stage101 |
| island.bin | 夕餉の街並み | watson | MusMus | island、village、plaza |
| peaceful_beach.bin | ともしび | watson | MusMus | stage3 |
| peaceful_stage.bin | （タグなし） | watson | MusMus | stage5 |
| sea.bin | 潮騒アーベント | watson | MusMus | stage4 |
| shop.bin | （タグなし） | watson | MusMus | shop、stage103 |
| snow_stage.bin | ゆきうさぎ | watson | MusMus | stage14、snowStage |
| stage1.bin | 草原の民 | watson | MusMus | stage1 |
| stage_clear.bin | （タグなし） | watson | MusMus | stageClear |
| stage_generic1.bin | Orange | watson | MusMus | stage102、stageGeneric1 |
| title.bin | 平和のハンモック | watson | MusMus | title、stage8、superPeaceful |
| upbeat_area.bin | 隠密ファンク | watson | MusMus | stage6、stage104 |
| autumn_forest.bin | new city wark | 彼方サーバー | 創作堂さくら紅葉 | stage13、autumnForest |
| boss_alt2.bin | 差引き零 | 坂田白 | 創作堂さくら紅葉 | boss3、boss5、boss8、boss13 |
| boss_alt3.bin | Konkurrence | 彼方サーバー | 創作堂さくら紅葉 | boss2、boss4、boss9、boss101 |
| desert.bin | Quality | 彼方サーバー | 創作堂さくら紅葉 | stage15、desert、desertLine |
| mysterious_forest.bin | ゼロからの始まり | 彼方サーバー | 創作堂さくら紅葉 | boss12、stage16、mysteriousForest |
| sail_area1.bin | Emerald Hill | PeriTune | PeriTune | sailArea1、sailArea2（ひだまり海・うみかぜ海） |
| sail_area3.bin | Frosylva | PeriTune | PeriTune | sailArea3（あらなみ海） |
| sail_area4.bin | Dim2 | PeriTune | PeriTune | sailArea4（しんかい封印海域。2026-12-13 Depthbornから差し替え） |
| final_battle.bin | Epic Battle | PeriTune | PeriTune | finalBattle（のこりび菌王） |
| stage105.bin | Splash | PeriTune | PeriTune | stage105（イベント105「魚のうらみ」探索中） |
| boss105.bin | Raid_FolkMetal | PeriTune | PeriTune | boss105（イベント105「魚のうらみ」ボス戦） |
| boss6.bin | Raid_FolkMetal2 | PeriTune | PeriTune | boss6（ステージ6ボス うに大王） |
| stage7.bin | Prairie3 | PeriTune | PeriTune | stage7（焼肉のしま探索中） |
| stage10.bin | Strategy4 | PeriTune | PeriTune | stage10・shrine（証の祭壇探索中・学びの回廊） |
| boss14.bin | Gothic_Dark | PeriTune | PeriTune | boss14（ステージ14ボス キーンとひめ） |
| boss15.bin | Raid2 | PeriTune | PeriTune | boss15（ステージ15ボス 高野豆腐将軍） |
| boss103.bin | Flap2 | PeriTune | PeriTune | boss103（イベント103ボス ねむたげフランスパン元帥） |
| boss104.bin | Crisis | PeriTune | PeriTune | boss104（イベント104ボス 冷凍庫の番人） |
| strong_enemy.bin | Fight2 | PeriTune | PeriTune | strongEnemy（緊張グループの通常戦闘曲。ステージ7・9・10・11・12・16・17の雑魚戦、boss10） |
| ending.bin | PV_Emotional | PeriTune | PeriTune | ending（エンディング。2026-12-10 タイトル曲の使い回しから差し替え） |
| village.bin | Village_Fete | PeriTune | PeriTune | village（各ステージの村エリア。2026-12-10 島の曲「夕餉の街並み」から分離） |
| stage9.bin | Limpid_Water | PeriTune | PeriTune | stage9（ステージ9探索中。2026-12-10 戦闘曲Fight2の探索流用から差し替え） |

曲名「（タグなし）」の4曲（box、peaceful_stage、shop、stage_clear）は、
ファイルのタグ（アルバム=MusMus、アーティスト=watson）で配布元を確認済み。
曲名だけがファイルに記録されていない。

## 削除済みの曲（参考）

2026-12-08に削除した曲。出どころ不明のため使用をやめたものを含む。

| 旧ファイル | 理由 |
|---|---|
| boss2_wagashi.mp3 | 出どころ不明 → boss_alt3 へ置き換え |
| desert_line.mp3 | 出どころ不明 → desert へ置き換え |
| mid_boss.mp3 | 出どころ不明 → boss_alt2 へ置き換え |
| strong_enemy.mp3 | 出どころ不明 → battle へ置き換え |
| chest_mimic.mp3 | 出どころ不明・未使用 |
| stage_generic2.mp3 | MusMus「wood note」・未使用 |
| final_battle.mp3（旧） | 自作曲（Suno使用）→ PeriTune「Epic Battle」へ置き換え |
