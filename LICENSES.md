
# 素材ライセンス台帳

外部素材・自作素材の出どころ・ライセンス・確認日を記録する台帳の入口。
クレジット画面（スタッフロール `js/ending.ts`、あそびかた `index.html`）・
README・公開用README（`public/README.md`）の表記と食い違わせないこと。
素材を追加・変更するときは、ここに1行（または1節）追記する。
出どころが分からない素材は使わない。分からない入手元URLは推測して書かない。

曲ごとの詳細は `docs/music-credits.md`、効果音ごとの詳細は
`docs/se-credits.md` にある。全体点検の記録は
`docs/2026-12-13-license-audit.md`（点検時点の記録）。

## 自作素材

### 料理画像13枚

- 作者：きなこ（作成して割り当てた自作。2026-12-13ユーザー確認）
- 素材：`images/dishes/*.webp` 13枚
- ライセンス：自作（外部素材ではない）
- 入手元：自作のためなし
- 確認日：2026-12-13
- クレジット表記：不要

### アプリアイコン

- 作者：きなこ（作成して割り当てた自作。2026-12-13ユーザー確認）
- 素材：`icons/` と `public/icons/` のアイコン一式
- ライセンス：自作（外部素材ではない）
- 入手元：自作のためなし
- 確認日：2026-12-13
- クレジット表記：不要

### タケオの声

- 作者：制作者本人（本人録音）
- 素材：`audio/voice/takeo/` 178件
- ライセンス：本人録音（外部素材ではない）
- 入手元：自作のためなし
- 確認日：2026-12-13（全体点検で件数確認）
- クレジット表記：公開用READMEに「タケオの声: 制作者本人」

## 3Dモデル

### Food_Monsters（3Dキャラクターモデル）

- 作者：Quaternius
- 素材：Ultimate Platformer Pack 同梱 Food_Monsters（7体）
- ライセンス：CC0 1.0 Universal（Public Domain Dedication）
- 入手元URL：https://quaternius.itch.io/ultimate-platformer-pack
- 確認日：2026-12-13（同梱 License.txt で確認。写しは
  `images/models/food-monsters/License-Quaternius.txt`）。
  2026-12-25に公式FAQ・ライセンスページと配布ページを再確認。
  公式FAQでは各キットがCC0かQAL v1.0のどちらかとされているが、
  本パックは同梱License.txtと配布ページの両方でCC0の根拠がある
- 改変：大きさの調整など（modified）。形は変えていない。
  ニワトリ番長（chicken-blob）は鼠色だった体を唐揚げ色へ塗り替えた
  （2026-12-17）
- クレジット表記：3D models by Quaternius (CC0)

### Mint 食品モデル4点（3Dキャラクターモデル）

- 作者：Mint
- 素材：Hard Boiled Egg Half（期限切れ卵兵・ゆでたまご兄弟）、
  Cheesecake Slice（バースデーケーキ王・チーズケーキの精）、
  Butter Croissant（くるくるクロワッサン・バタークロワッサンぼうや）、
  Avocado Half（アボカドの精。旧マスクメロン将軍にも使っていたが2026-12-24にココナッツへ置き換え）。
  配置は `images/models/mint/`（2026-12-14に新種4体を追加。
  素材自体は同じ4点で、新種は飾りで差別化）
- ライセンス：CC0 1.0 Universal（Public Domain Dedication）
- 入手元URL：https://mint.gg/free-3d-models/category/food
- 確認日：2026-12-13（Mintの食品カテゴリページで、4点の掲載と
  「Every model in this library is dedicated to the public domain
  under CC0 1.0 Universal」の表記を確認）
- 改変：目・口・頬の追加、王冠の追加、大きさと縦横比の調整、
  テクスチャの1024pxへの縮小（modified）
- クレジット表記：3D models by Mint (CC0)

### Stone Golem（3Dキャラクターモデル）

- 作者：vinish.dev（Vinish.Dev）
- 素材：Stone Golem（裏ボス「ロックゴーレム」、`images/models/stone-golem/`）
- ライセンス：CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）
- 入手元URL：https://vinish.dev/free-3d-models/
- 確認日：2026-12-13（GLB埋め込みの copyright / extras で確認：
  `"Stone Golem" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0`）
- 改変：大きさ・色などの改変あり（明るさ・発光の調整を含む）
- クレジット表記："Stone Golem" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0

### The Drowned Behemoth（3Dキャラクターモデル）

- 作者：Polyfork
- 素材：The Drowned Behemoth（海の生物ボス「海苔塩ポセイドン」、
  `images/models/drowned-behemoth/`）
- ライセンス：CC BY 4.0（https://creativecommons.org/licenses/by/4.0/。
  メッシュファイルは CC BY 4.0 でも配布されており、クレジット必須として扱う）
- 入手元URL：https://polyfork.dev/asset/the-drowned-behemoth-base
- 確認日：2026-12-16（公式ページで、商用可・メッシュファイルは CC BY 4.0、
  22骨・Idle/Walk/Run の3クリップを確認）
- 改変：大きさなどの改変あり（表示倍率の調整。素材自体の形状・色は不変）
- クレジット表記："The Drowned Behemoth" by Polyfork (https://polyfork.dev/asset/the-drowned-behemoth-base), CC BY 4.0. 大きさなどの改変あり

### Kenney 3Dモデル7キット

- 作者：Kenney（www.kenney.nl）
- 素材：Blocky Characters、Food Kit、Building Kit、Nature Kit、
  Space Station Kit、Mini Characters 2.0（女性4体・男性2体。
  女性・おばあさん・子ども・一般の男性村人の置き換え）、
  Cube Pets 2.0（猫・犬。島のベンチ脇への配置）
  （`images/models/` 配下。内訳は `images/models/LICENSE-kenney.txt`）
- ライセンス：CC0 1.0 Universal
- 入手元URL：https://www.kenney.nl/ （Mini Characters:
  https://kenney.nl/assets/mini-characters ／ Cube Pets:
  https://kenney.nl/assets/cube-pets）
- 確認日：2026-12-13（全体点検で同梱ライセンス文を確認）。
  Mini Characters / Cube Pets は 2026-12-16 に公式配布アーカイブの
  同梱 License.txt で CC0 を確認（写しは
  `images/models/kenney-mini/License-Kenney-MiniCharacters.txt` と
  `images/models/kenney-cube-pets/License-Kenney-CubePets.txt`）
- 改変：Mini Characters / Cube Pets は使わないクリップと TANGENT
  属性を除いて軽量化し、大きさを調整（modified）。形・残した
  クリップ（待機・歩行・うなずき／食べる・踊る）は素材のまま。
  猫（animal-cat）は鼠色だった毛を茶トラ色へ塗り替えた
  （`Textures/colormap-cat.png`、2026-12-17）
- クレジット表記：Blocky Characters by Kenney (www.kenney.nl)、
  CC0 1.0 Universal（CC0のため任意だが方針で表記）。
  Mini Characters / Cube Pets by Kenney (www.kenney.nl)、
  CC0 1.0 Universal（使わない動きなどを除いて改変、modified）

### 龍GLB（ステージ16裏ボス）

- 作者：bocdagla
- 素材："Low Poly Dragon"（`images/models/dragon/`）
- ライセンス：CC BY（バージョンは表記しない）
- 入手元URL：https://bocdagla.itch.io/low-poly-dragon
- 確認日：2026-12-13
- 改変：大きさ・色などの改変あり
- クレジット表記："Low Poly Dragon" by bocdagla
  (https://bocdagla.itch.io/low-poly-dragon), CC BY. 大きさ・色などの改変あり

### 持ち込みGLB素材6点（3Dキャラクターモデル、2026-12-17追加）

- 鏡餅：作者 sugamo、素材 "kagami-mochi"（かがみもちさま、
  `images/models/food-glb/kagami-mochi.glb`）。
  ライセンス CC BY 3.0（https://creativecommons.org/licenses/by/3.0/）。
  入手元URL https://poly.pizza/m/34UzqvW-77k 。確認日 2026-12-17
  （ユーザーが素材とクレジット文を持参）。
  改変：頂点クラスタリングによる軽量化（約4.6MB→約0.57MB）、
  目・口・頬の追加、大きさ・向きの調整（modified）。
  クレジット表記："kagami-mochi" by sugamo (https://poly.pizza/m/34UzqvW-77k), CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/), modified（改変あり）
- たこ焼き：作者 sugamo、素材 "Takoyaki"（たこやき一舟ボンバー、
  `images/models/food-glb/takoyaki.glb`）。
  ライセンス CC BY 3.0（https://creativecommons.org/licenses/by/3.0/）。
  入手元URL https://poly.pizza/m/dKZ84zp5T6O 。確認日 2026-12-17
  （ユーザーが素材とクレジット文を持参）。
  改変：頂点クラスタリングによる軽量化（約1.9MB→約0.19MB）、
  目・口・頬の追加、大きさ・向きの調整（modified）。
  クレジット表記："Takoyaki" by sugamo (https://poly.pizza/m/dKZ84zp5T6O), CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/), modified（改変あり）
- ヤシの木：作者 Polyfork、素材 "Palm Tree"（ココナッツ大将軍、
  `images/models/boss-library/palm-tree.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://polyfork.dev/asset/palm-tree-a307da 。確認日 2026-12-24
  （素材ページとGLB内メタデータで作者・CC BY 4.0表記を確認）。
  改変：原型の幹・葉はそのまま使い、大きな実3個と目を追加し、
  大きさ・位置を調整（modified）。第2形態では実の目だけを差し替える。
  クレジット表記："Palm Tree" by Polyfork (https://polyfork.dev/asset/palm-tree-a307da), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（実・目の追加、大きさ調整などの改変）
- えびにぎり・にぎり・パン：作者 Quaternius
  （えびにぎり坊や・さけにぎり坊や・カビパン海賊、
  `images/models/food-glb/ebi-nigiri.glb` ほか）。
  ライセンス：ユーザーの申告では CC0（2026-12-17に素材と一緒に
  申告を受けた）。2026-12-25に公式FAQ・ライセンスページを確認した。
  公式FAQでは各キットがCC0かQAL v1.0のどちらかで、ライセンスは
  キットページと同梱License.txtにある。本群は入手元キットと
  同梱License.txt未確認のため、CC0ともQALとも確定できず、
  ライセンスは不明として扱う。公開クレジットは根拠が確定するまで
  変更せず、入手元の確認はkaniへ戻す判断待ちとする。
  入手元URL：ユーザーが持参したファイル
  （Ebi_Nigiri / Sushi_Nigiri / Bread、個別URLは未確認のため推測しない）。
  確認日 2026-12-17。
  改変：目・口・頬・飾りの追加、大きさ・向き・色味の調整（modified）。
  クレジット表記：3D models by Quaternius (CC0), modified
- 玉子にぎり：作者 Kenney（たまごにぎり坊や、
  `images/models/food-glb/sushi-egg.glb`）。
  ライセンス CC0 1.0 Universal。
  入手元URL：ユーザーが持参したファイル（Sushi_Egg、Kenney Food Kit系。
  個別URLは未確認のため推測しない）。確認日 2026-12-17。
  改変：目・口・頬の追加、大きさ・向きの調整（modified）。
  クレジット表記：Sushi Egg by Kenney (www.kenney.nl), CC0 1.0 Universal, modified

### Sketchfab CC BY 4.0 素材6点（3Dキャラクターモデル、2026-12-19追加）

- スイカバー：作者 LanaGre、素材 "watermelin"（しゃりしゃりスイカバー、
  `images/models/food-glb/watermelin.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/watermelin-dc6f7a47fdf84d18a88cdcad728a8cf2 。
  確認日 2026-12-19（Sketchfab公開API・ページでCC Attributionを確認）。
  改変：テクスチャ縮小による軽量化（約41KB→約19KB）、大きさ・向きの調整（modified）。
  素材自体に顔があるため顔は足していない。
  クレジット表記："watermelin" by LanaGre (https://sketchfab.com/3d-models/watermelin-dc6f7a47fdf84d18a88cdcad728a8cf2), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- 抹茶アイス：作者 DogOnAKeyboard、素材 "Kawaiicecream"（抹茶アイス侍、
  `images/models/food-glb/matcha-ice.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/kawaiicecream-98d60aa30b484fdd80db7f3d097ffde4 。
  確認日 2026-12-19（Sketchfab公開API・ページでCC Attributionを確認）。
  改変：テクスチャ縮小による軽量化（約398KB→約40KB）、大きさ・向きの調整（modified）。
  素材自体に顔があるため顔は足していない。
  クレジット表記："Kawaiicecream" by DogOnAKeyboard (https://sketchfab.com/3d-models/kawaiicecream-98d60aa30b484fdd80db7f3d097ffde4), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- たい焼き：作者 patrakeevasveta、素材 "Taiyaki"（たい焼き忍者・特上たい焼き忍者の見た目、
  `images/models/food-glb/taiyaki.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/taiyaki-a8ca187f40504b9084b9052c569e5122 。
  確認日 2026-12-19（Sketchfab公開APIでCC Attributionを確認）。
  改変：テクスチャ縮小による軽量化（約26.9MB→約0.25MB）、大きさ・向きの調整（modified）。
  目・模様は素材のまま使い、顔は足していない。
  クレジット表記："Taiyaki" by patrakeevasveta (https://sketchfab.com/3d-models/taiyaki-a8ca187f40504b9084b9052c569e5122), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- 団子：作者 Voyage、素材 "Dango"（はなみ団子三兄弟・三色はなみ団子三兄弟の見た目、
  `images/models/food-glb/dango.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/dango-34e0cb9038da4e1b86fdd40fdd6ff111 。
  確認日 2026-12-19（Sketchfab公開APIでCC Attributionを確認）。
  改変：3玉それぞれへの目・口の追加、大きさ・向きの調整（modified）。
  クレジット表記："Dango" by Voyage (https://sketchfab.com/3d-models/dango-34e0cb9038da4e1b86fdd40fdd6ff111), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- どら焼き：作者 BuuMya、素材 "dorayaki"（どら焼き職人、
  `images/models/food-glb/dorayaki.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/dorayaki-926b53a3423d4dc4834c2196fe6c9e79 。
  確認日 2026-12-19（Sketchfab公開APIでCC Attributionを確認）。
  改変：テクスチャ縮小による軽量化（約4.2MB→約0.75MB）、
  目・口・頬の追加、大きさ・向きの調整（modified）。
  クレジット表記："dorayaki" by BuuMya (https://sketchfab.com/3d-models/dorayaki-926b53a3423d4dc4834c2196fe6c9e79), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- カステラ：作者 ditovirnantio、素材 "Castella Cake (Low Poly)"（ふわふわカステラ、
  `images/models/food-glb/castella.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/castella-cake-low-poly-5a739414f7014608a9f432f8749dd3f3 。
  確認日 2026-12-19（Sketchfab公開APIでCC Attributionを確認）。
  改変：テクスチャ縮小による軽量化（約481KB→約109KB）、
  目・口・頬の追加、大きさ・向きの調整（modified）。
  クレジット表記："Castella Cake (Low Poly)" by ditovirnantio (https://sketchfab.com/3d-models/castella-cake-low-poly-5a739414f7014608a9f432f8749dd3f3), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
### Sketchfab CC BY 4.0 素材5点（3Dキャラクターモデル、2026-12-19追加）

- とうもろこし：作者 Skill Artist、素材 "Cartoon Corn Character – 3D Model"（ぷちぷちとうもろこし、
  `images/models/food-glb/corn.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/cartoon-corn-character-3d-model-67a0109f3dbb437392395e95cf723eb3 。
  確認日 2026-12-19（取得素材と候補資料でCC Attributionを確認）。
  改変：テクスチャ縮小による軽量化（約23MB→約0.54MB）、目・口・頬の追加、
  大きさ・向きの調整（modified）。
  クレジット表記："Cartoon Corn Character – 3D Model" by Skill Artist (https://sketchfab.com/3d-models/cartoon-corn-character-3d-model-67a0109f3dbb437392395e95cf723eb3), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- ブロッコリー：作者 FeatheredSnek、素材 "Cool Broccoli"（もりもりブロッコリー、
  `images/models/food-glb/broccoli.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/cool-broccoli-5744520600de4934b44cc3e5005da2c1 。
  確認日 2026-12-19（素材ファイル内のライセンス表記で確認）。
  改変：テクスチャ縮小・法線/UV/スキン重みの量子化による軽量化（約2.0MB→約1.3MB）、
  大きさ・向きの調整（modified）。顔は素材のまま。
  クレジット表記："Cool Broccoli" by FeatheredSnek (https://sketchfab.com/3d-models/cool-broccoli-5744520600de4934b44cc3e5005da2c1), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- 猫バナナ：作者 SOBOL、素材 "Cute Cat in Cute Banana"（ねこバナナ、
  `images/models/food-glb/cat-banana.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/cute-cat-in-cute-banana-fb3eee24c9fc422ea256b95d5148931f 。
  確認日 2026-12-19（素材ファイル内のライセンス表記で確認）。
  改変：テクスチャ縮小・法線/UV/スキン重みの量子化による軽量化（約1.9MB→約0.73MB）、
  大きさ・向きの調整（modified）。顔は素材のまま。
  クレジット表記："Cute Cat in Cute Banana" by SOBOL (https://sketchfab.com/3d-models/cute-cat-in-cute-banana-fb3eee24c9fc422ea256b95d5148931f), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- にんじんナイト：作者 jamethy、素材 "Carrot Crusader"（にんじんナイト、
  `images/models/food-glb/carrot-knight.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/carrot-crusader-4555b3b5554f4149b4420ab9e25e76b3 。
  確認日 2026-12-19（素材ファイル内のライセンス表記で確認）。
  改変：テクスチャ縮小・法線/UV/スキン重みの量子化による軽量化（約2.3MB→約0.42MB）、
  鎧の明るさ・大きさ・向きの調整（modified）。
  クレジット表記："Carrot Crusader" by jamethy (https://sketchfab.com/3d-models/carrot-crusader-4555b3b5554f4149b4420ab9e25e76b3), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）
- ニワトリ：作者 KeitoToto、素材 "ChickenAndEgg"（ニワトリ番長・骨付きニワトリ番長の見た目、
  `images/models/food-glb/chicken-egg.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/chickenandegg-3e40ef02e3eb4e4faf41671a37190a63 。
  確認日 2026-12-19（素材ファイル内のライセンス表記で確認）。
  改変：大きさ・向きの調整（modified）。顔は素材のまま。
  クレジット表記："ChickenAndEgg" by KeitoToto (https://sketchfab.com/3d-models/chickenandegg-3e40ef02e3eb4e4faf41671a37190a63), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（改変あり）

### モーション付きボス素材（3Dキャラクターモデル、2026-12-19追加、2026-12-21にカニロード追加）

- カニロード：作者 dercruz926、素材 "Animated Crab"（ステージ9ボス「カニロード」／進化形「真紅のカニロード」、EX「怒りのカニロード」、
  `images/models/boss-library/animated-crab.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/animated-crab-bbfe14b8698d4cdf901f90536b7d4e1e 。確認日 2026-12-21。
  改変：大きさなどの改変（modified）。記号・色寄せは足さず素材の姿のまま使う。
  クレジット表記："Animated Crab" by dercruz926 (https://sketchfab.com/3d-models/animated-crab-bbfe14b8698d4cdf901f90536b7d4e1e), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変）

- ジンジャーブレッド将軍：作者 aimee、素材 "Gingerbread Man"（ステージ2ボス「ジンジャーブレッド将軍」、
  `images/models/boss-library/gingerbread-man.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/gingerbread-man-57eadda418fa452bb70b33104d22f612 。確認日 2026-12-19。
  改変：大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除・頭部位置修正（modified）。
  クレジット表記："Gingerbread Man" by aimee (https://sketchfab.com/3d-models/gingerbread-man-57eadda418fa452bb70b33104d22f612), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除・頭部位置修正）
- ぷかぷかいか：作者 carlin.chu、素材 "squid"（ステージ5ボス「ぷかぷかいか」、
  `images/models/boss-library/squid.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/squid-410650f804a04f37820dfde80647ca41 。確認日 2026-12-19。
  改変：大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除（modified）。
  クレジット表記："squid" by carlin.chu (https://sketchfab.com/3d-models/squid-410650f804a04f37820dfde80647ca41), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）
- クラーケン大王：作者 Fabian van Dorst、素材 "The Kraken"（ステージ6ボス「クラーケン大王」、
  `images/models/boss-library/kraken.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/the-kraken-55d900af1bfa460fb0f9304ab9fc594b 。確認日 2026-12-19。
  改変：大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除（modified）。
  クレジット表記："The Kraken" by Fabian van Dorst (https://sketchfab.com/3d-models/the-kraken-55d900af1bfa460fb0f9304ab9fc594b), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）
- ブリトーファイター：作者 Lucluc lucia、素材 "Taco Fighter"（ステージ7ボス「ブリトーファイター」、
  `images/models/boss-library/taco-fighter.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/taco-fighter-628464f23f1a408eb31892ded57a32a4 。確認日 2026-12-19。
  改変：大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除・FBXからGLBへ変換（modified）。
  クレジット表記："Taco Fighter" by Lucluc lucia (https://sketchfab.com/3d-models/taco-fighter-628464f23f1a408eb31892ded57a32a4), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除・FBXからGLBへ変換）
- まるパンファイター：作者 Lucluc lucia、素材 "Arepa V4 Fighter"（ステージ8ボス「まるパンファイター」、
  `images/models/boss-library/arepa-fighter.glb`）。
  原デザインは ColorBot に基づく。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/arepa-v4-fighter-f522c62aa37b4d00895c3991e5bb073b 。確認日 2026-12-19。
  改変：大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除（modified）。
  クレジット表記："Arepa V4 Fighter" by Lucluc lucia (https://sketchfab.com/3d-models/arepa-v4-fighter-f522c62aa37b4d00895c3991e5bb073b), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）
- バーガーファイター：作者 Lucluc lucia、素材 "Hamburguer Fighter"（ステージ11ボス「バーガーファイター」、
  `images/models/boss-library/hamburguer-fighter.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/hamburguer-fighter-ed0f5e257fda45b0ac1d6fc6a1d12b4b 。確認日 2026-12-19。
  改変：大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除（modified）。
  クレジット表記："Hamburguer Fighter" by Lucluc lucia (https://sketchfab.com/3d-models/hamburguer-fighter-ed0f5e257fda45b0ac1d6fc6a1d12b4b), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）
- パンプキンナイト：作者 Skeletal_raven_arts、素材 "Pumpkin Knight"（ステージ15ボス「パンプキンナイト」、
  `images/models/boss-library/pumpkin-knight.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/none-103d6bd48c4f4255a7e4fd960ac0b296 。確認日 2026-12-19。
  改変：大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除（modified）。
  クレジット表記："Pumpkin Knight" by Skeletal_raven_arts (https://sketchfab.com/3d-models/none-103d6bd48c4f4255a7e4fd960ac0b296), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）
- わたあめおばけ：作者 Arsyuta777、素材 "Cute Ghost - Animated (Idle, Wave, Scared)"（ステージ16ボス「わたあめおばけ」、
  `images/models/boss-library/cute-ghost.glb`）。
  ライセンス CC BY 4.0（https://creativecommons.org/licenses/by/4.0/）。
  入手元URL https://sketchfab.com/3d-models/cute-ghost-animated-idle-wave-scared-e50bb17a19d849c590bac5d66779a6c9 。確認日 2026-12-19。
  改変：大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除（modified）。
  クレジット表記："Cute Ghost - Animated (Idle, Wave, Scared)" by Arsyuta777 (https://sketchfab.com/3d-models/cute-ghost-animated-idle-wave-scared-e50bb17a19d849c590bac5d66779a6c9), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), modified（大きさなどの改変、軽量化・テクスチャ縮小・不要アニメ削除）

## 音楽・効果音

### BGM（MusMus・創作堂さくら紅葉・PeriTune・音楽の卵）

- 作者・配布元：MusMus（watson、17曲）、創作堂さくら紅葉
  （彼方サーバー・坂田白、5曲）、PeriTune（18曲）、
  音楽の卵（takai、7曲）
- ライセンス：各配布元の規約（MusMusと創作堂さくら紅葉は
  クレジット表記必須、PeriTuneと音楽の卵は任意だが方針で表記）
- 入手元URL：https://musmus.main.jp ／ https://yukizakura.net/ ／
  https://peritune.com/ ／ https://ontama-m.com/
- 確認日：2026-12-08（規約確認。音楽の卵は2026-12-16確認。
  曲一覧と条件の詳細は `docs/music-credits.md`）
- クレジット表記：BGM: MusMus（https://musmus.main.jp）／
  BGM: 創作堂さくら紅葉（https://yukizakura.net/）（彼方サーバー・坂田白）／
  BGM: PeriTune（https://peritune.com/）／
  BGM: 音楽の卵（https://ontama-m.com/）（takai）

### 効果音ラボ（効果音・声素材）

- 作者：効果音ラボ
- ライセンス：配布元規約（商用無料、クレジット表記不要、改変可、
  改変音源の配布禁止）
- 入手元URL：https://soundeffect-lab.info/
- 確認日：2026-12-08（公式FAQで確認。詳細は `docs/se-credits.md`）
- クレジット表記：効果音・声素材：効果音ラボ（https://soundeffect-lab.info/）

### Kenney 効果音

- 作者：Kenney Vleugels（Kenney.nl）
- 素材：UI SFX Set、Interface Sounds 1.0、RPG Audio
- ライセンス：CC0（クレジット表記は任意）
- 入手元URL：https://www.kenney.nl/
- 確認日：2026-12-08（各パック同梱 License.txt で確認。
  詳細は `docs/se-credits.md`）
- クレジット表記：効果音：Kenney（https://www.kenney.nl/）

## フォント・ライブラリ

### フォント2種

- 作者：各フォントの作者（Google Fonts経由で読み込み、同梱はしていない）
- 素材：M PLUS Rounded 1c、Mochiy Pop One
- ライセンス：SIL Open Font License 1.1
- 入手元URL：https://fonts.googleapis.com （`index.html` で読み込み）
- 確認日：2026-12-13（全体点検で確認）
- クレジット表記：不要

### Three.js

- 作者：Three.js Authors
- 素材：Three.js r128 と付属モジュール（`js/vendor/` に同梱）
- ライセンス：MIT（ライセンス文は `js/vendor/LICENSE-three.txt` に保持）
- 入手元URL：https://github.com/mrdoob/three.js/tree/r128
- 確認日：2026-12-13（全体点検でライセンス文ファイルを確認）
- クレジット表記：Three.js は MIT ライセンスです

### 整備士モデル

- 整備士モデル: "Low poly Worker - Rigged" by AquaMea（https://aquamea.itch.io/low-poly-worker）。作者の説明は「Free to use. No credits needed.」。正式なライセンス名は未確認。入手日 2026/12/16。動き・目の追加・大きさなどを改変（modified）。
