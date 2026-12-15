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

使用箇所は2026-12-14夜間点検で `js/config.ts` の `BGM_PATHS` から再生成した。

| ファイル | 曲名 | 作曲者 | 配布元 | 使用箇所（BGM_PATHSキー） |
|---|---|---|---|---|
| battle.bin | reflectable | watson | MusMus | battle |
| boss1.bin | PsychoChemical | watson | MusMus | boss1、boss101、boss102 |
| box.bin | （タグなし） | watson | MusMus | box |
| dragon_stage.bin | 海中庭園 | watson | MusMus | boss7、boss16、boss17 |
| forest_plain.bin | 導の森 | watson | MusMus | stage2、stage12 |
| haunted_house.bin | Blood Curdling | watson | MusMus | stage11、boss11、stage17、stage18、stage101 |
| island.bin | 夕餉の街並み | watson | MusMus | island |
| peaceful_beach.bin | ともしび | watson | MusMus | stage3 |
| peaceful_stage.bin | （タグなし） | watson | MusMus | stage5 |
| sea.bin | 潮騒アーベント | watson | MusMus | boss5、stage4 |
| shop.bin | （タグなし） | watson | MusMus | shop、stage103 |
| snow_stage.bin | ゆきうさぎ | watson | MusMus | stage14 |
| stage1.bin | 草原の民 | watson | MusMus | stage1 |
| stage_clear.bin | （タグなし） | watson | MusMus | stageClear |
| stage_generic1.bin | Orange | watson | MusMus | boss8、stage102 |
| title.bin | 平和のハンモック | watson | MusMus | title、stage8 |
| upbeat_area.bin | 隠密ファンク | watson | MusMus | stage6、stage104 |
| autumn_forest.bin | new city wark | 彼方サーバー | 創作堂さくら紅葉 | stage13、boss13 |
| boss_alt2.bin | 差引き零 | 坂田白 | 創作堂さくら紅葉 | boss3 |
| boss_alt3.bin | Konkurrence | 彼方サーバー | 創作堂さくら紅葉 | boss2、boss4、boss9 |
| desert.bin | Quality | 彼方サーバー | 創作堂さくら紅葉 | stage15 |
| mysterious_forest.bin | ゼロからの始まり | 彼方サーバー | 創作堂さくら紅葉 | boss12、stage16 |
| sail_area1.bin | Emerald Hill | PeriTune | PeriTune | sailArea1、sailArea2 |
| sail_area3.bin | Frosylva | PeriTune | PeriTune | sailArea3 |
| sail_area4.bin | Dim2 | PeriTune | PeriTune | sailArea4 |
| final_battle.bin | Epic Battle | PeriTune | PeriTune | finalBattle |
| stage105.bin | Splash | PeriTune | PeriTune | stage105 |
| boss105.bin | Raid_FolkMetal | PeriTune | PeriTune | boss105 |
| boss6.bin | Raid_FolkMetal2 | PeriTune | PeriTune | boss6 |
| stage7.bin | Prairie3 | PeriTune | PeriTune | stage7 |
| stage10.bin | Strategy4 | PeriTune | PeriTune | shrine、stage10 |
| boss14.bin | Gothic_Dark | PeriTune | PeriTune | boss14 |
| boss15.bin | Raid2 | PeriTune | PeriTune | boss15 |
| boss103.bin | Flap2 | PeriTune | PeriTune | boss103 |
| boss104.bin | Crisis | PeriTune | PeriTune | boss104 |
| strong_enemy.bin | Fight2 | PeriTune | PeriTune | boss10、boss18、strongEnemy |
| ending.bin | PV_Emotional | PeriTune | PeriTune | ending |
| village.bin | Village_Fete | PeriTune | PeriTune | village |
| stage9.bin | Limpid_Water | PeriTune | PeriTune | stage9 |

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
