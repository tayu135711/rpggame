/* =========================================================
   models-enemy-types.js — ENEMY_TYPES レジストリ(全モンスター定義テーブル)
   2026/08/11: models.js(4499行)から分割。上記の全build関数の定義完了後に
   読み込む必要があるため、models-*.js群の最後に配置すること
========================================================= */



const ENEMY_TYPES: EnemyTypeLike[] = [
  { name: 'チョコドロップ',   color: 0x4a2c17, build: buildChocoGhost,    baseHp: 32, captureBaseHp: 47, atk: 5, catchMod: 1.3, element: 'dark',

    fleeResistance: 0.12, moveName: 'ダークボール',
    evolvedName: 'ビターチョコドロップ',    evolvedBuild: buildChocoGhostEvolved },
  { name: 'バースデーケーキ王', color: 0xe0b83a, build: buildCakeKing,      baseHp: 70, captureBaseHp: 201, atk: 11, catchMod: 0.6, element: 'light',
    fleeResistance: 0.82, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'ホーリークリーム', ultimateMotion: 'scepter',
    ultimateEffect: 'selfBuff', selfAtkBuffMult: 1.35, selfBuffTurns: 2,
    ultimateDesc: '王の光をまとい、自身の こうげきりょくを 2ターン あげる',
    evolvedName: 'バースデーケーキ大王',      evolvedBuild: buildCakeKingEvolved },
  { name: 'ドーナツリング', color: 0xe8a0c0, build: buildDonutRing,     baseHp: 36, captureBaseHp: 50, atk: 6, catchMod: 1.2, element: 'fire',
    fleeResistance: 0.24, moveName: 'ブレイズドーナツ',
    evolvedName: 'アツアツドーナツリング', evolvedBuild: buildDonutRingEvolved },
  { name: 'いちごタルト姫', color: 0xd6304a, build: buildTartPrincess,  baseHp: 42, atk: 7, catchMod: 1.0, element: 'water',
    fleeResistance: 0.38, moveName: 'アクアベリー',
    evolvedName: 'ダブルいちごタルト姫',  evolvedBuild: buildTartPrincessEvolved },
  { name: '抹茶ロール',     color: 0x4a7c3f, build: buildMatchaRoll,    baseHp: 40, captureBaseHp: 60, atk: 6, catchMod: 1.1, element: 'nature',
    fleeResistance: 0.5, moveName: 'リーフ抹茶',
    evolvedName: '特濃抹茶ロール',        evolvedBuild: buildMatchaRollEvolved },
  // 2026/08/14 追加、2026/09/13 方針転換: 野生時は雑魚より強いボスらしいHP(baseHp)の
  // ままにしつつ、仲間にした時の基準値を captureBaseHp として別に持たせる仕組み。
  // (捕獲時のステータス計算は type.captureBaseHp があればそちらを優先する仕様)
  // 旧方針(2026/08/14〜)は「仲間にした後は同ステージの雑魚と同程度になるよう」低めに
  // 揃えていたが、「捕獲後のボスが雑魚より弱い」というフィードバックを受けて撤回。
  // 2026/09/13以降は、同ステージの雑魚敵(baseHpそのまま=captureBaseHp)の最大値より
  // はっきり(目安+35〜50%)強くなるよう、各ボスのcaptureBaseHpを引き上げた。
  // calcRecruitStats()側のボス専用ボーナス(+8レベル・HP/ATK+20%)はそのまま維持されるため、
  // 両方が重なって「雑魚とは一段違う」強さになる。
  // 2026/09/10 方針確定: 元はステージ12の仮ボスだったが、マロンライダーへの差し替え後も
  // STAGE_MOB_TYPE_IDX[12]の増援プールに残留させ「不気味な森の隠れた強敵」として公式化。
  // 松明パズルの誤点灯ペナルティで強制出現し、バトル中の増援にも低確率で紛れ込む。
  // captureRarityTier:'miniboss'・fleeResistance:0.9 はそのまま維持して重厚感を保つ。
  // 2026/09/11 修正: 必殺技の個性化を継続。毒きのこは「debuff」で他4体と被っていたため、
  // 森の主らしい「根っこで からめとる」bindに変更(未使用効果の1つを割り当て)。
  { name: '毒きのこ',     color: 0x8a3a3a, build: buildMushroomBoss,  baseHp: 64, captureBaseHp: 174, atk: 10, catchMod: 0.7, element: 'nature',
    fleeResistance: 0.9, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'アースクラッシュ', ultimateMotion: 'fist',
    ultimateEffect: 'bind',
    ultimateDesc: '木の根で1人をからめとり、うごけなくする',
    evolvedName: '毒きのこぐも',            evolvedBuild: buildMushroomBossEvolved },
  // 2026/07/25 追加: ステージ2(わがしのしま)専用モンスター
  { name: '大福おばけ',     color: 0xfaf3e6, build: buildDaifukuGhost,        baseHp: 50, atk: 9, catchMod: 1.25, element: 'dark',
    fleeResistance: 0.15, moveName: 'もちパンチ',
    evolvedName: '黒蜜大福おばけ',        evolvedBuild: buildDaifukuGhostEvolved },
  { name: 'たい焼き忍者',   color: 0xc98a3e, build: buildTaiyakiNinja,        baseHp: 56, atk: 11, catchMod: 1.15, element: 'fire',
    fleeResistance: 0.2, moveName: 'あんこしゅりけん',
    evolvedName: '特上たい焼き忍者',      evolvedBuild: buildTaiyakiNinjaEvolved },
  { name: 'はなみ団子三兄弟', color: 0xf0e0c0, build: buildMitarashiDangoTrio, baseHp: 58, atk: 10, catchMod: 1.1, element: 'nature',
    fleeResistance: 0.3, moveName: 'だんごスピン',
    evolvedName: '三色はなみ団子三兄弟', evolvedBuild: buildMitarashiDangoTrioEvolved },
  { name: '羊羹将軍',       color: 0x4a1a20, build: buildYokanGeneral,        baseHp: 95, captureBaseHp: 215, atk: 16, catchMod: 0.65, element: 'dark',
    fleeResistance: 0.88, bodySlam: true, captureRarityTier: 'miniboss', moveName: '漆黒ようかんぎり', ultimateMotion: 'sword',
    ultimateEffect: 'crit', critChance: 0.28, critMult: 1.35,
    allyCritChance: 0.25, allyCritMult: 1.6,
    ultimateDesc: '闇に とぎすまされた 一閃。ときおり てきに 会心の一撃を たたきこむ',
    allyUltimateDesc: '重い一閃。会心（1.6倍）',
    summonAllyIndices: [6, 8], // 大福おばけ・はなみ団子三兄弟(和菓子)
    summonMoveName: '和菓子を よぶ',
    evolvedName: '大将軍羊羹',            evolvedBuild: buildYokanGeneralEvolved },
  // 2026/07/28 追加: ステージ3(フルーツパーラーのしま)専用モンスター
  { name: 'いちごスライム', color: 0xff3f5f, build: buildStrawberrySlime,     baseHp: 65, atk: 12, catchMod: 1.2, element: 'water',
    fleeResistance: 0.22, moveName: 'ベリーウェイブ',
    evolvedName: '完熟いちごスライム',    evolvedBuild: buildStrawberrySlimeEvolved },
  { name: 'パイナップル鎧武者', color: 0xd9a52c, build: buildPineappleWarrior, baseHp: 74, atk: 15, catchMod: 0.95, element: 'fire',
    fleeResistance: 0.35, moveName: 'とげとげスラッシュ',
    evolvedName: '黄金パイナップル武者', evolvedBuild: buildPineappleWarriorEvolved },
  { name: 'ぶどう妖精トリオ', color: 0x7c4fae, build: buildGrapeFairyTrio,    baseHp: 70, atk: 14, catchMod: 1.1, element: 'dark',
    fleeResistance: 0.4, moveName: 'パープルミスト',
    canClone: true, cloneMoveName: 'ふえる！',
    evolvedName: 'マスカット妖精トリオ', evolvedBuild: buildGrapeFairyTrioEvolved },
  { name: 'ココナッツ大将軍', color: 0x9a5a2e, build: buildCoconutGeneral,      baseHp: 115, captureBaseHp: 254, atk: 19, catchMod: 0.6, element: 'nature',
    fleeResistance: 0.9, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'ころころ突進', ultimateMotion: 'coconutdrop',
    // 2026/09/08 修正: 個性化の一環で crit(他5体と重複)から spdDown に変更。
    // 2026/12/24: ココナッツ落下の衝撃で目がくらみ反応が遅れる演出に合わせた(数値は不変)
    ultimateEffect: 'spdDown', debuffSpdMult: 0.65, debuffTurns: 2,
    allyDebuffSpdMult: 0.55, allyDebuffTurns: 3,
    ultimateDesc: '大きなココナッツを落とす。すばやさを下げ、こんらんさせる',
    allyUltimateDesc: '大きなココナッツを落とす。すばやさを大きく下げ（3ターン）、こんらんさせる',
    summonAllyIndices: [12, 10], // ぶどう妖精トリオ・いちごスライム(くだもの)
    summonMoveName: 'くだものを よぶ',
    canClone: true, cloneMoveName: 'ココナッツの分身',
    ultimateConfuseChance: 0.28, ultimateConfuseTurns: 2,
    evolvedName: '大将軍ココナッツ',    evolvedBuild: buildCoconutGeneralEvolved },
  // 2026/07/28 追加: ステージ4(カニ軍団のしま)専用モンスター。雑魚はカニマン1種に絞る方針
  // 2026/12/05 調整(敵カーブ監査): 旧値(56/10)はステージ3の全種を全項目で下回る「V字の底」
  // だった。監査案(68/13)だと編成合計・1戦闘EXPがステージ3平均とほぼ同値までしか戻らないため、
  // ユーザー方針「ステージが進むごとに強くなる」に沿い72/14に引き上げた(出現HP94は
  // ステージ3の各種の帯85〜96の中、ステージ5の104未満。攻撃EV11.9も同帯内)。
  { name: 'カニマン',   color: 0xd94a2a, build: buildCrabMan,   baseHp: 72, atk: 14, catchMod: 1.15, element: 'water',
    fleeResistance: 0.25, moveName: 'バブルカッター',
    evolvedName: 'ビッグクロー・カニマン', evolvedBuild: buildCrabManEvolved },
  // 2026/08/12 修正: baseHp:880 は前後ステージ(115→140)から見て明らかな入力ミスだったため、
  // 自然に収まる130へ修正(880×旧BOSS_HP_MULT28=24,640という異常なHPになっていた)
  { name: 'ケガ二マン', color: 0x8a4a2a, build: buildKeganiMan, baseHp: 130, captureBaseHp: 268, atk: 19, catchMod: 0.55, element: 'water',
    fleeResistance: 0.92, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'ごうもうクラッシュ', ultimateMotion: 'pincer',
    // 2026/12/03 修正(dw): 必殺技のバリエーション。defDown から trueDamage(防御無視)に変更。
    // ごうもうのハサミで力づくで押しつぶす演出に合わせた。S4 の攻撃を 26→30 にする
    // 難易度曲線の調整で atk 16→19(出現時 16×1.6=26 → 19×1.6=30)。
    ultimateEffect: 'trueDamage',
    allyUltimateDmgMult: 1.3,
    ultimateDesc: 'ハサミでてき全員を押しつぶす。守りも貫く',
    allyUltimateDesc: '守りを貫くハサミでてき全員を押しつぶす（威力1.3倍）', // 2026/12/25修正(周AL): trueDamage(防御無視)が説明に無かった
    evolvedName: '大将軍ケガ二マン',       evolvedBuild: buildKeganiManEvolved },
  // 2026/07/28 追加: ステージ5(海の精霊の修行の場)専用モンスター。精霊の幻なのでつかまえられない
  { name: '水しぶきの分身', color: 0x6fd0e8, build: buildWaterEcho, baseHp: 80, atk: 15, catchMod: 1.0, element: 'water',
    uncatchable: true, fleeResistance: 0.3, moveName: 'みずびたし',
    canClone: true, cloneMoveName: 'しぶき分身',
    evolvedName: '波紋の分身',    evolvedBuild: buildWaterEchoEvolved },
  { name: '海の精霊',   color: 0x2ea8c8, build: buildSeaSpirit, baseHp: 140, captureBaseHp: 300, atk: 23, catchMod: 0.5, element: 'water',
    // 2026/12/19 出現停止: 定義・図鑑記録・セーブ互換は残すが、新規セーブでは
    // 発見できないため図鑑の発見分母と未発見セルから外す(発見済み旧セーブでは表示・分母に含める)
    dexRetired: true,
    uncatchable: true, fleeResistance: 0.95, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'しおのことわり', ultimateMotion: 'breath',
    // 2026/12/03 追加(dw): ステージ5のボスなのに必殺技が無かったため追加。海のしおが
    // てきの力を吸いとる debuff(こうげきダウン)。bodySlam が無いと必殺技の抽選に入らない。
    ultimateEffect: 'debuff', debuffAtkMult: 0.7, debuffTurns: 2,
    allyDebuffAtkMult: 0.5, allyDebuffTurns: 3,
    ultimateDesc: '海のしおで、こうげきりょくを下げる',
    allyUltimateDesc: '海のしおで、こうげきりょくを3ターン大きく下げる',
    evolvedName: '深海の精霊',    evolvedBuild: buildSeaSpiritEvolved },
  // 2026/08/04 追加: ステージ6(魚介のしま)専用モンスター。テーマは「お寿司・海の幸」
  { name: 'さけにぎり坊や', color: 0xff8f6a, build: buildSakeNigiriKid,   baseHp: 92, atk: 17, catchMod: 1.2, element: 'water',
    fleeResistance: 0.28, moveName: 'あぶりサーモン',
    evolvedName: 'ねぎとろ巻き坊や',   evolvedBuild: buildSakeNigiriKidEvolved },
  { name: 'たこやき一舟ボンバー', color: 0xc98a3e, build: buildTakoyakiBomber, baseHp: 100, atk: 18, catchMod: 1.1, element: 'fire',
    fleeResistance: 0.3, moveName: 'アツアツばくはつ',
    evolvedName: '特製たこやき一舟ボンバー', evolvedBuild: buildTakoyakiBomberEvolved },
  { name: 'まぐろ一太刀',   color: 0xd6304a, build: buildMaguroIttachi,  baseHp: 108, atk: 20, catchMod: 0.9, element: 'dark',
    fleeResistance: 0.4, moveName: '大トロいっせん',
    evolvedName: '本まぐろ一太刀',     evolvedBuild: buildMaguroIttachiEvolved },
  { name: 'えびフライ兵士', color: 0xe8b860, build: buildEbiFrySoldier, baseHp: 104, atk: 19, catchMod: 1.0, element: 'fire',
    fleeResistance: 0.32, moveName: 'カラアゲタックル',
    evolvedName: 'ジャンボえびフライ兵士', evolvedBuild: buildEbiFrySoldierEvolved },
  { name: 'いくらの大群',   color: 0xff7a2a, build: buildIkuraSwarm,    baseHp: 96, atk: 16, catchMod: 1.15, element: 'nature',
    fleeResistance: 0.34, moveName: 'つぶつぶラッシュ',
    evolvedName: '金いくらの大群',     evolvedBuild: buildIkuraSwarmEvolved },
  // 2026/08/15 修正: デバフのバリエーションを増やす一環で、とげが「つらぬく」演出に
  // 合わせて こうげきダウン→ぼうぎょダウン(defDown) に変更
  // 2026/12/03 修正(dw): 必殺技のバリエーション。defDown から poison(どく)に変更。
  // とげに どくが ぬってある演出に合わせた。
  { name: 'うに大王',   color: 0x241830, build: buildUniKing, baseHp: 210, captureBaseHp: 268, atk: 27, catchMod: 0.5, element: 'water',
    // 2026/12/10 追加(ユーザー提案): とげの反撃。攻撃を受けると攻撃者に相手の最大HPの2%のダメージ
    thornCounter: true,
    fleeResistance: 0.9, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'とげとげインパクト', ultimateMotion: 'spikes',
    ultimateEffect: 'poison', dotTurns: 3, dotPctPerTurn: 0.06, dotLabel: 'どく', spikeAttack: true,
    allyDotPctPerTurn: 0.08,
    ultimateDesc: 'とげで全体攻撃。どくにする',
    allyUltimateDesc: 'とげで全体攻撃。強いどく（毎ターン最大HP8%）',
    summonAllyIndices: [22, 14], // いくらの大群・カニマン(海の幸)
    summonMoveName: '海の幸を よぶ',
    evolvedName: '深海のうに大王',     evolvedBuild: buildUniKingEvolved },
  // 2026/08/05 追加: ステージ7(焼肉の島)専用モンスター。テーマは「お肉・焼肉」
  { name: 'ハンバーグ小僧',       color: 0x7a4526, build: buildHambaguKid,    baseHp: 118, atk: 21, catchMod: 1.1, element: 'fire',
    fleeResistance: 0.3, moveName: 'あつあつデミグラス',
    evolvedName: 'チーズインハンバーグ小僧', evolvedBuild: buildHambaguKidEvolved },
  { name: 'ぎょうざ忍者',         color: 0xf0d8a8, build: buildGyozaNinja,    baseHp: 112, atk: 20, catchMod: 1.05, element: 'fire',
    fleeResistance: 0.42, moveName: 'ぱりぱりしゅりけん',
    evolvedName: '一口サイズぎょうざ忍者',   evolvedBuild: buildGyozaNinjaEvolved },
  { name: 'ニワトリ番長',         color: 0xc98a3f, build: buildKaraageBoss,   baseHp: 126, atk: 22, catchMod: 0.95, element: 'fire',
    fleeResistance: 0.34, moveName: 'にんにくパンチ',
    evolvedName: '骨付きニワトリ番長',       evolvedBuild: buildKaraageBossEvolved },
  { name: 'うでぐるぐるソーセージ', color: 0xd65a44, build: buildSausageCoil,  baseHp: 108, atk: 19, catchMod: 1.1, element: 'fire',
    fleeResistance: 0.36, moveName: 'ぐるぐるロースト',
    evolvedName: 'とぐろジャンボソーセージ', evolvedBuild: buildSausageCoilEvolved },
  { name: 'しゃぶしゃぶゆらり',   color: 0xffb0b8, build: buildShabuShabuYurari, baseHp: 100, atk: 17, catchMod: 1.2, element: 'water',
    fleeResistance: 0.5, moveName: 'ゆらゆらポン酢',
    evolvedName: '極上しゃぶしゃぶゆらり',   evolvedBuild: buildShabuShabuYurariEvolved },
  { name: '溶岩ステーキ王', color: 0x7a3a22, build: buildLavaSteakKing, baseHp: 250, captureBaseHp: 294, atk: 30, catchMod: 0.45, element: 'fire',
    fleeResistance: 0.9, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'ようがんフレア', ultimateMotion: 'lavasword',
    // 2026/12/03 修正(dw): 必殺技のバリエーション。crit から burn(やけど)に変更。
    // 溶岩の剣で こがす演出に合わせた。ultimateAngerChance は確率標準Bで0.35。
    ultimateEffect: 'burn', dotTurns: 3, dotPctPerTurn: 0.06, dotLabel: 'やけど',
    ultimateDesc: '溶岩の剣で全体攻撃。やけどとおこりを付ける',
    summonAllyIndices: [19, 26], // たこやき一舟ボンバー・ニワトリ番長(あつあつ)
    summonMoveName: 'あつあつを よぶ',
    ultimateAngerChance: 0.35, ultimateAngerTurns: 2,
    evolvedName: '灼熱の溶岩ステーキ王',     evolvedBuild: buildLavaSteakKingEvolved },
  // 2026/08/06 追加: ステージ8(パン屋さんの島)専用モンスター。テーマは「パン」
  { name: 'くるくるクロワッサン', color: 0xe0a850, build: buildCroissantSwirl, baseHp: 130, atk: 22, catchMod: 1.0, element: 'fire',
    fleeResistance: 0.32, moveName: 'バターしぶき',
    evolvedName: '発酵バターくるくるクロワッサン', evolvedBuild: buildCroissantSwirlEvolved },
  { name: 'メロンパンぼうや',     color: 0xf0d888, build: buildMelonPanBoy,   baseHp: 122, atk: 21, catchMod: 1.1, element: 'light',
    fleeResistance: 0.36, moveName: 'さくさくクラッシュ',
    evolvedName: 'ジャンボメロンパンぼうや',     evolvedBuild: buildMelonPanBoyEvolved },
  { name: 'あんぱん地蔵',         color: 0x8a5a2e, build: buildAnpanJizo,     baseHp: 140, atk: 20, catchMod: 0.9, element: 'dark',
    fleeResistance: 0.6, moveName: 'しずかなる怒り',
    evolvedName: '大あんぱん地蔵',               evolvedBuild: buildAnpanJizoEvolved },
  { name: 'くいしんぼうバゲット', color: 0xd8a858, build: buildGluttonBaguette, baseHp: 124, atk: 23, catchMod: 1.0, element: 'nature',
    fleeResistance: 0.34, moveName: 'ばくばくバイト',
    evolvedName: '大食いくいしんぼうバゲット',   evolvedBuild: buildGluttonBaguetteEvolved },
  { name: 'プレッツェルの騎士',   color: 0x8a5228, build: buildPretzelKnight, baseHp: 132, atk: 22, catchMod: 0.95, element: 'water',
    fleeResistance: 0.4, moveName: 'ソルティランス',
    evolvedName: '岩塩の聖騎士プレッツェル',     evolvedBuild: buildPretzelKnightEvolved },
  // 2026/08/15 修正: 「大あくび」の名前どおり、あくびで眠気を誘う→すばやさダウン(spdDown)に変更
  // 2026/12/03 修正(dw): 必殺技のバリエーション。spdDown から sleep(ねむけ)に変更。
  // 「大あくび」の名前どおり、あくびで ねむけに おそわせる演出に合わせた。
  { name: '大あくびフランスパン将軍', color: 0xc8944a, build: buildYawningBaguetteGeneral, baseHp: 265, captureBaseHp: 315, atk: 31, catchMod: 0.45, element: 'fire',
    fleeResistance: 0.9, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'だいばくはつあくび', ultimateMotion: 'breadclub',
    ultimateEffect: 'sleep', sleepChance: 0.28,
    allySleepChance: 0.35,
    ultimateDesc: '眠気で全体攻撃。ねむけを付ける',
    allyUltimateDesc: '眠気で全体攻撃。ねむけを付ける',
    summonAllyIndices: [33, 34], // くいしんぼうバゲット・プレッツェルの騎士(パン)
    summonMoveName: 'パンを よぶ',
    evolvedName: '目覚めのフランスパン将軍',     evolvedBuild: buildYawningBaguetteGeneralEvolved },
  // 2026/08/06 追加: ステージ9(カニロードの城)専用モンスター。ゲート連続のボスラッシュ構成
  { name: 'カニ衛兵隊長・壱', color: 0x3a2848, build: buildCrabGuardOne, baseHp: 220, captureBaseHp: 288, atk: 28, catchMod: 0.6, element: 'dark', captureRarityTier: 'miniboss',
    fleeResistance: 0.7, bodySlam: true, moveName: 'シールドプレス', ultimateMotion: 'towershield',
    // 2026/09/11 修正: 「debuff」で他4体と被っていたため、盾持ちらしい「guardUp」(自身のぼうぎょ上昇)に変更。
    ultimateEffect: 'guardUp', selfDefBuffMult: 0.55, selfBuffTurns: 3,
    allyUltimatePartyDefMult: 0.85, allyUltimatePartyDefTurns: 2,
    ultimateDesc: '大盾を 深く構えなおし、じっと踏みしめる。ぼうぎょりょくが 大きく 上がる',
    allyUltimateDesc: '自分のぼうぎょが大きく上がり、みかた全員の守りも2ターン上がる',
    evolvedName: '精鋭カニ衛兵隊長・壱',   evolvedBuild: buildCrabGuardOneEvolved },
  { name: 'カニ衛兵隊長・弐', color: 0x1e3a5a, build: buildCrabGuardTwo, baseHp: 215, captureBaseHp: 288, atk: 29, catchMod: 0.6, element: 'water', captureRarityTier: 'miniboss',
    fleeResistance: 0.7, bodySlam: true, moveName: 'ダブルスピア', ultimateMotion: 'dualspear',
    ultimateEffect: 'defDown', debuffDefMult: 1.3, debuffTurns: 2,
    ultimateDesc: '二本の槍で全体攻撃。ぼうぎょりょくを下げる',
    evolvedName: '精鋭カニ衛兵隊長・弐',   evolvedBuild: buildCrabGuardTwoEvolved },
  { name: 'カニ衛兵隊長・参', color: 0x1e4a2c, build: buildCrabGuardThree, baseHp: 225, captureBaseHp: 281, atk: 27, catchMod: 0.6, element: 'nature', captureRarityTier: 'miniboss',
    fleeResistance: 0.7, bodySlam: true, moveName: 'ぐんきしんげき', ultimateMotion: 'naginata',
    // 2026/09/11 修正: 「debuff」で他4体と被っていたため、長物を振るう隊長らしい「doubleStrike」(二段追撃)に変更。
    ultimateEffect: 'doubleStrike',
    allyFollowUpMult: 0.55,
    ultimateDesc: '大薙刀を 二度、なぎ払う。かわしきれず たたみかけるように 追撃を うける',
    allyUltimateDesc: '大薙刀を 二度、なぎ払う。重い追撃（攻撃×0.55）で たたみかける',
    evolvedName: '精鋭カニ衛兵隊長・参',   evolvedBuild: buildCrabGuardThreeEvolved },
  { name: 'カニロード', color: 0x4a1030, build: buildCrabLord, baseHp: 340, captureBaseHp: 361, atk: 34, catchMod: 0.35, element: 'dark',
    fleeResistance: 0.95, bodySlam: true, captureRarityTier: 'apex', moveName: 'おうごんのハサミ', ultimateMotion: 'goldscissors',
    // 2026/09/08 修正: apex(ラスボス格)なので他のcritボスより一段強い倍率に個性化
    ultimateEffect: 'crit', critChance: 0.28, critMult: 1.5,
    allyCritChance: 0.35, allyCritMult: 1.4,
    ultimateDesc: '黄金の大バサミで てき 全員を 挟みこむ。急所を狙い 会心の一撃になることも',
    allyUltimateDesc: '大バサミで全体攻撃。会心（1.4倍）',
    // 2026/08/15追加(仕様会議⑧): 第2形態(真の姿)専用の必殺技。通常時の「おうごんのハサミ」とは
    // 別物として、専用の技名・演出文・セリフを持つ(performBossUltimate側でe.isPhase2を見て分岐)。
    phase2MoveName: 'まっ赤な十文字ばさみ',
    phase2UltimateDesc: '真の姿となったカニロードが、こうらの奥底から ありったけの力を こめて繰り出す、渾身の交差斬り',
    phase2Dialogue: [
      'カニロード「……もう、てかげんは なしだ。」',
      'カニロード「これでもくらえ！ 我が 最強技ッ！」',
    ],
    // 2026/08/15追加(仕様会議⑧): 「仲間を呼ぶ」技。戦闘中1回だけ、配下のカニ衛兵隊長のうち
    // 1体を呼び寄せて加勢させる(performEnemyAction側でenemyTypeIdx===39を見て分岐)。
    summonAllyIndices: [36, 37, 38], // カニ衛兵隊長・壱/弐/参
    summonMoveName: 'てかを よぶ',
    evolvedName: '真紅のカニロード',       evolvedBuild: buildCrabLordEvolved },
  // 2026/08/12 追加: ステージ11(？？？)専用。真の最終ボス。
  // baseHp/atkはここでは仮値(spawnStage11Boss側でSTAGE11_BOSS_HP/ATKに上書きされる)
  // 2026/08/15 修正: 必殺技を「おにぎりシャイニングバード」に強化。ちからをためて解放し、
  // 頭上から おにぎりの雨を降らせる特大ダメージ技。耐えたパーティは動揺したロードが
  // 1ターン動けなくなる(stunOnSurvive)。ultimateEffect:'onigiriRain'は performBossUltimate() 側で専用処理。
  { name: 'おにぎりロード', color: 0xfdf8ec, build: buildOnigiriLord, baseHp: 50, captureBaseHp: 321, atk: 10, catchMod: 0.3, element: 'dark',
    fleeResistance: 0.97, bodySlam: true, captureRarityTier: 'apex', moveName: 'おにぎりシャイニングバード', ultimateMotion: 'paddle',
    // 2026/12/03 修正(dw): 必殺技の倍率 1.35→1.7。全ボス一律 ×1.3 と合わせて 2.21 倍。
    ultimateEffect: 'onigiriRain', ultimateDmgMult: 1.7, stunOnSurvive: true,
    ultimateDesc: 'おにぎりを降らせて全体攻撃。耐えられると本人が1ターンうごけなくなる',
    // 2026/10/08 追加: 仲間になった後(味方のとくぎパネル)用の説明。「耐えられると動揺して動けなくなる」は
    // ボス本人が自分を行動不能にする仕様で、味方版(executeBossUltimateSkill)には入っていないため、説明から外す
    allyUltimateDesc: '武器を高々とかかげ、力を解放して 無数のおにぎりを 降らせる',
    summonAllyIndices: [18], // さけにぎり坊や(おにぎりの仲間)
    summonMoveName: 'おにぎりを よぶ',
    evolvedName: '黄金おにぎりロード',     evolvedBuild: buildOnigiriLordEvolved },

  // 2026/08/16 追加: ステージ12(不気味な森)専用ボス。「毒きのこ」(idx5)の仮配置から
  // 差し替え。タケオを蝕んでいた気配の正体(story.jsのstage12BossIntro/Victory参照)。
  // 参考動画(エンゼルライダーの「光のブレス」)の、しゃがんで溜めてから頭をもたげて
  // 全体攻撃を放つモーションを再現した(ultimateMotion:'breath')。
  // 2026/12/03 修正(dw): 難易度曲線の逆転を直すため baseHp 540→420、atk 40→36。
  // S12 が S13〜16 より強くなっていた。spawnBoss() の BOSS_HP_MULT(7倍)適用後で約2,940。
  // (旧コメント: baseHp=540 は旧倍率の適用後で約8,100となり、ステージ11の7,150を上回る
  //  最強格として設定していた。BOSS_HP_MULT は今は 7。)
  { name: 'マロンライダー', color: 0xcf8a2a, build: buildChestnutRiderBoss, baseHp: 420, captureBaseHp: 378, atk: 36, catchMod: 0.4, element: 'dark',
    fleeResistance: 0.95, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'いがいがスパーク', ultimateMotion: 'breath',
    // 2026/09/11 修正: 「debuff」で他4体と被っていたため、真の最終ボス格らしい強めのCC「sleep」に変更。
    ultimateEffect: 'sleep', sleepChance: 0.35,
    allySleepChance: 0.28, allyUltimateConfuseChance: 0.21,
    ultimateDesc: '閃光の吐息で全体攻撃。ねむけとおこりを付ける',
    allyUltimateDesc: '閃光の吐息で全体攻撃。ねむけ・こんらん・おこりを付ける',
    summonAllyIndices: [30, 31], // くるくるクロワッサン・メロンパンぼうや(パン)
    summonMoveName: 'パンを よぶ',
    ultimateAngerChance: 0.28, ultimateAngerTurns: 2,
    evolvedName: '黄金マロンライダー',     evolvedBuild: buildChestnutRiderBossEvolved },
  // 2026/12/02 置き換え: ステージ13。旧「黒蜜の記憶喰らい」は羊羹将軍と見た目が
  // 同じだったため削除し、桜餅の対抗馬「ダークモンブラン」にした。
  // 地雷系(黒×ピンク+フリル+リボン)の専用モデル buildDarkMontBlanc。
  // 2026/12/03 復元: 2026/12/02のモデルを kani の古いzip(cn)から復元。
  // 難易度曲線の決定(2026/12/03): S13 は baseHp 480・atk 39(旧 420/37)。
  // 仲間になったときの captureBaseHp も 0.9倍の既定に合わせて 378→432。
  { name: 'ダークモンブラン', color: 0x3a1f2e, build: buildDarkMontBlanc, baseHp: 480, captureBaseHp: 432, atk: 39, catchMod: 0.4, element: 'dark',
    fleeResistance: 0.95, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'ダーク・スワール', ultimateMotion: 'breath',
    // 2026/09/11 修正: 「debuff」で他4体と被っていたため、「甘さを吸いとる」名にぴったりの「lifesteal」に変更。
    ultimateEffect: 'lifesteal', lifestealPct: 0.55,
    ultimateDesc: 'クリームの渦で全体攻撃。力を吸いとる',
    evolvedName: '真夜中のダークモンブラン', evolvedBuild: buildDarkMontBlancEvolved },
  // 2026/11/20 追加: ステージ14〜16(最終章)。idx 43〜51。
  // ・通常の敵は専用の必殺技を持たない(既存の通常敵と同じ)。必殺技はボスだけ。
  // ・進化形(evolvedName/evolvedBuild)は用意していない。進化できない仲間として扱われる。
  // ・弱点: 通常の敵は属性ルール(炎=ミネラル/自然=たんぱく質/水=脂質/闇=炭水化物/光=ビタミン)、
  //   ボスは stomach.ts の ENEMY_SPECIFIC_WEAKNESS。
  // --- ステージ14 ひえひえの雪国(idx 43〜45) ---
  { name: 'いちごかき氷の精',     color: 0xf4a6c0, build: buildIceStrawberrySpirit, baseHp: 150, atk: 24, catchMod: 1.0,  element: 'water',
    fleeResistance: 0.25, moveName: 'シャリシャリふぶき' },
  { name: 'ソフトクリームの精', color: 0xfff1d6, build: buildSoftServeSlime,      baseHp: 155, atk: 25, catchMod: 1.05, element: 'water',
    fleeResistance: 0.25, moveName: 'とろとろタックル' },
  { name: 'キーンとひめ',         color: 0xbfe6ff, build: buildIceHeadachePrincess, baseHp: 500, captureBaseHp: 450, atk: 39, catchMod: 0.45, element: 'light',
    fleeResistance: 0.93, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'キーンとアイスずつう', ultimateMotion: 'scepter',
    // 2026/12/03 修正(dw): 必殺技のバリエーション。sleep から spdDown に変更。
    // 難易度曲線の調整で baseHp 450→500、atk 38→39。
    ultimateEffect: 'spdDown', debuffSpdMult: 0.65, debuffTurns: 2,
    ultimateDesc: '氷のかけらで全体攻撃。動きをにぶくする',
    summonAllyIndices: [43, 44], // いちごかき氷の精・ソフトクリームの精(ひえひえ)
    summonMoveName: 'ひえひえを よぶ' },
  // --- ステージ15 ほしがきの砂漠(idx 46〜48) ---
  { name: '干し柿ゴーレム',       color: 0xc9772b, build: buildDriedPersimmonGolem, baseHp: 160, atk: 26, catchMod: 1.0,  element: 'nature',
    fleeResistance: 0.3, moveName: 'ほしがきパンチ' },
  { name: 'するめん',             color: 0xe6c79a, build: buildSurumen,             baseHp: 165, atk: 26, catchMod: 1.05, element: 'water',
    fleeResistance: 0.3, moveName: 'するめんムチ' },
  { name: '高野豆腐将軍',         color: 0xd9b46a, build: buildKoyaTofuGeneral,     baseHp: 540, captureBaseHp: 486, atk: 40, catchMod: 0.45, element: 'light',
    fleeResistance: 0.94, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'しみこみぎり', ultimateMotion: 'sword',
    // 2026/12/03 修正(dw): 必殺技のバリエーション。lifesteal から debuff(こうげきダウン)に変更。
    // 難易度曲線の調整で baseHp 480→540、atk 39→40。
    ultimateEffect: 'debuff', debuffAtkMult: 0.7, debuffTurns: 2,
    ultimateDesc: 'てきの力をすいとり、こうげきりょくを下げる',
    summonAllyIndices: [49, 55], // 杏仁豆腐の精・麹の精(白い仲間)
    summonMoveName: '白い仲間を よぶ' },
  // --- ステージ16 龍のひげ飴の谷(idx 49〜51) ---
  { name: '杏仁豆腐の精',         color: 0xf7f1e1, build: buildAlmondTofuSprite,    baseHp: 170, atk: 27, catchMod: 1.0,  element: 'water',
    fleeResistance: 0.3, moveName: 'ぷるぷるアタック' },
  { name: '小籠包ボム',           color: 0xe9c48a, build: buildXiaolongbaoBomb,     baseHp: 175, atk: 28, catchMod: 1.0,  element: 'fire',
    fleeResistance: 0.3, moveName: 'あつあつスープばくだん' },
  { name: '龍のひげ飴の精',       color: 0xe8b04a, build: buildDragonBeardCandySpirit, baseHp: 580, captureBaseHp: 522, atk: 41, catchMod: 0.45, element: 'fire',
    fleeResistance: 0.95, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'ひげあめまとい', ultimateMotion: 'breath',
    // 2026/12/03 修正(dw): 必殺技のバリエーション。bind から doubleStrike(二段追撃)に変更。
    // 難易度曲線の調整で baseHp 520→580、atk 40→41。
    ultimateEffect: 'doubleStrike',
    allyUltimateConfuseChance: 0.21,
    ultimateDesc: 'あめのひげで二度なぎ払う',
    allyUltimateDesc: 'あめのひげで二度なぎ払う。こんらんさせる' },
  // --- 菌王「ビブリオ大王」3形態(idx 52〜54) + いい菌の仲間(idx 55) ---
  // 2026/12/04 変更(eb): ステージ17の最終戦で、1体の菌王が ①ベタベタ(第1形態)→
  // ②ぷくぷく(第2形態)→③のこりび(第3形態)と、1回の戦闘の中で形態変化する。
  // 菌王はつかまえられない(uncatchable)。倒したあと、麹の精(idx 55)が仲間になる。
  { name: 'ベタベタ菌王',         color: 0x5a2f6e, build: buildKinKingSticky, baseHp: 480, captureBaseHp: 432, atk: 41, catchMod: 0.3, element: 'dark',
    uncatchable: true, fleeResistance: 0.97, bodySlam: true, captureRarityTier: 'apex', moveName: 'ベタベタつけつけ', ultimateMotion: 'fist',
    // 2026/12/03 修正(dw): 必殺技のバリエーション。defDown から bind(からめとる)に変更。
    // ベタベタで くっつけて うごけなくする演出に合わせた。連戦の単調化のため atk 40→41。
    ultimateEffect: 'bind',
    ultimateDesc: '体をくっつけて1人をからめとり、うごけなくする' },
  { name: 'ぷくぷく菌王',         color: 0x2f8f86, build: buildKinKingPuffy,  baseHp: 540, captureBaseHp: 486, atk: 42, catchMod: 0.3, element: 'water',
    uncatchable: true, fleeResistance: 0.97, bodySlam: true, captureRarityTier: 'apex', moveName: 'ぷくぷくぞうしょく', ultimateMotion: 'fist',
    // 2026/12/03 修正(dw): 必殺技を selfBuff→guardUp に変更。ultimateConfuseChance は確率標準Bで0.35。
    ultimateEffect: 'guardUp', selfDefBuffMult: 0.55, selfBuffTurns: 3,
    ultimateDesc: 'からだをかたくしてぼうぎょが大きく上がる。こんらんさせる',
    summonAllyIndices: [56, 57, 58, 77, 78, 79, 69, 70], // カビの仲間+腐った食べ物(くされおにぎり・くさりたまご)
    summonMoveName: 'カビの仲間を よぶ',
    ultimateConfuseChance: 0.35, ultimateConfuseTurns: 2 },
  { name: 'のこりび菌王',         color: 0x8a2a1c, build: buildKinKingEmber,  baseHp: 600, captureBaseHp: 540, atk: 44, catchMod: 0.3, element: 'fire',
    uncatchable: true, fleeResistance: 0.97, bodySlam: true, captureRarityTier: 'apex', moveName: 'おなかピーピーのいっぱつ', ultimateMotion: 'breath',
    // 2026/12/03 修正(dw): 必殺技のバリエーション。spdDown から burn(やけど)に変更。
    // のこりびの 熱い息で こがす演出に合わせた。
    ultimateEffect: 'burn', dotTurns: 3, dotPctPerTurn: 0.06, dotLabel: 'やけど',
    ultimateDesc: '熱い息で全体攻撃。やけどさせる',
    summonAllyIndices: [56, 57, 58, 77, 78, 79, 69, 70], // カビの仲間+腐った食べ物(くされおにぎり・くさりたまご)
    summonMoveName: 'カビの仲間を よぶ',
    // 2026/12/04 追加(eb): 最終ボス専用の工夫。胞子で分身をふやす(既存の分身システム)。
    // 菌がふえる性質そのものが技になっている。分身は本体のHP30%・必殺技なし(既存ルール)。
    canClone: true, cloneMoveName: 'ぶんしんの胞子' },
  { name: '麹の精',               color: 0xfaf6e8, build: buildKojiSprite,    baseHp: 170, atk: 28, catchMod: 1.0,  element: 'nature',
    fleeResistance: 0.3, moveName: 'ふわふわはっこう' },
  // --- イベント第1章「カビた難破船」(idx 56〜60) ---
  // 2026/12/07: 実りのオアシス削除に伴い、カビ系(56〜59)は海の敵船へ移設し、
  // 弁当につめられない(uncatchable)ままにした。ブルーチーズの精(60)は
  // 難破船クリアで仲間になる「いいカビ」で、敵としては出ない。
  // テーマは「食べ残されて忘れられた食べ物」と、カビ。難易度の目安はステージ9前後(STAGE_LEVEL_ALIAS)。
  // 弱点は属性ルール(闇=炭水化物/光=ビタミン/自然=たんぱく質)で、食べ物の栄養と対応させてある。
  // ボスの弱点は stomach.ts の ENEMY_SPECIFIC_WEAKNESS(ミネラル=塩はカビを抑える)。
  // 進化形は用意していない。
  { name: 'カビパン海賊',         color: 0xd9a05b, build: buildMoldyBreadPirate,     baseHp: 130, atk: 21, catchMod: 1.1,  element: 'dark', uncatchable: true,
    fleeResistance: 0.25, moveName: 'カビカビカトラス' },
  { name: 'カビみかん砲手',       color: 0xf08a24, build: buildMoldyMandarinGunner,  baseHp: 135, atk: 22, catchMod: 1.1,  element: 'light', uncatchable: true,
    fleeResistance: 0.25, moveName: 'みかんほうだん',
    // 2026/12/04 変更(海賊ステージ作り替え): 砲手は「範囲攻撃役」。ザコ必殺技(全体攻撃)の
    // 発動率を専用に引き上げる(mobUltimateChance。通常のザコは0.03)。技名は moveName の
    // 「みかんほうだん」がそのまま全体攻撃の名前になる。数値(ダメージ式)は既存の全体攻撃と同一。
    mobUltimateChance: 0.22 },
  { name: 'カビハム見張り',       color: 0xe58a9a, build: buildMoldyHamLookout,      baseHp: 140, atk: 22, catchMod: 1.1,  element: 'nature', uncatchable: true,
    fleeResistance: 0.25, moveName: 'ぼうえんきょうごつん',
    // 2026/12/04 変更(海賊ステージ作り替え): 見張りは「素早い先制役」。行動順の計算
    // (buildEnemyActions)にだけ speedBonus を足し、船員の中で真っ先に動くようにする。
    // HP・攻撃などの基礎数値は変えていない。
    speedBonus: 14 },
  { name: 'カビカビ船長',         color: 0x2f5f55, build: buildMoldyCaptain,         baseHp: 360, captureBaseHp: 380, atk: 34, catchMod: 0.45, element: 'fire', uncatchable: true,
    fleeResistance: 0.95, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'ぬるぬるカビぎり', ultimateMotion: 'cannon',
    // 2026/12/04 変更(海賊ステージ作り替え): 必殺技を「カビの大砲」に改名(全体攻撃+1ターン予告は
    // 既存のボス必殺技の仕組み=ため→確定発動をそのまま使う)。名前は ultimateName を優先表示する
    // (battle-ui.ts / battle-commands.ts)。モーションは大砲(ULTIMATE_WEAPON_CONFIGS.cannon)。
    ultimateName: 'カビの大砲',
    // 2026/12/03 修正(dw): 必殺技のバリエーション。defDown から poison(どく)に変更。
    // 2026/12/04 変更(海賊ステージ作り替え): 大砲のカビ弾の煙、という形で poison は維持する
    // (ダメージ式・どくの数値は変更なし)。
    ultimateEffect: 'poison', dotTurns: 3, dotPctPerTurn: 0.06, dotLabel: 'どく',
    allyDotPctPerTurn: 0.05, allyDotTurns: 4, allyUltimateConfuseChance: 0.21,
    ultimateDesc: 'カビ大砲で全体攻撃。どくにする',
    allyUltimateDesc: 'カビ大砲で全体攻撃。長引くどく（4ターン）とこんらん',
    summonAllyIndices: [56, 57, 58, 77, 78, 79], // カビの船員たち
    summonMoveName: '船員を よぶ',
    // 2026/12/04 追加(海賊ステージ作り替え): HP半分で一度だけ、台詞つきの召喚ウェーブ
    // 「船員総動員」を出す(performCaptainSummonWave)。通常の召喚抽選とは別枠。
    summonWaveAtHalf: true },
  { name: 'ブルーチーズの精',     color: 0xf5d66b, build: buildBlueCheeseSprite,     baseHp: 175, atk: 28, catchMod: 1.0,  element: 'water',
    fleeResistance: 0.3, moveName: 'あおかびアタック' },
  // --- 第2章「忘れられた倉庫」(idx 61〜65) ---
  // テーマは「賞味期限と消費期限のちがい」。難易度の目安はステージ11前後(STAGE_LEVEL_ALIAS の 102)。
  // 弱点: 缶づめ=ミネラル(炎) / おべんとう=炭水化物(闇) / 卵=たんぱく質(自然)。ボスは stomach.ts でビタミン。進化形は無し。
  { name: '期限切れ缶づめ兵',     color: 0xb8c0c8, build: buildExpiredCanSoldier,    baseHp: 150, atk: 25, catchMod: 1.1,  element: 'fire',
    fleeResistance: 0.25, moveName: 'カンカンやりづき' },
  { name: '期限切れおべんとう兵', color: 0x7a2a22, build: buildExpiredBentoSoldier,  baseHp: 150, atk: 25, catchMod: 1.1,  element: 'dark',
    fleeResistance: 0.25, moveName: 'ぎゅうぎゅうタックル' },
  { name: '期限切れ卵兵',         color: 0xf3e2c4, build: buildExpiredEggGuard,      baseHp: 155, atk: 26, catchMod: 1.1,  element: 'nature',
    fleeResistance: 0.25, moveName: 'わりたてパンチ' },
  { name: 'たな卸し大佐',         color: 0xb98b5a, build: buildInventoryColonel,     baseHp: 400, captureBaseHp: 360, atk: 38, catchMod: 0.45, element: 'light',
    fleeResistance: 0.95, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'たな卸しチェック', ultimateMotion: 'fist',
    // 2026/12/03 修正(dw): 必殺技のバリエーション。spdDown から dispel(バフ打ち消し)に変更。
    // 「期限切れ」スタンプで 強化効果を はがす演出に合わせた。
    ultimateEffect: 'dispel',
    ultimateDesc: 'スタンプで全体攻撃。強化効果を打ち消す',
    summonAllyIndices: [61, 62, 63], // 期限切れ缶づめ兵・期限切れおべんとう兵・期限切れ卵兵
    summonMoveName: '期限切れ兵を よぶ' },
  { name: '梅干しの精',           color: 0xc2303a, build: buildUmeboshiSprite,       baseHp: 180, atk: 29, catchMod: 1.0,  element: 'fire',
    fleeResistance: 0.3, moveName: 'すっぱアタック' },
  // 2026/12/03 追加(da): ムキムキマンの仲間化ルート用。タンパク質の仲間10体を
  // 全員集めたら1対1のボス戦に挑戦でき、勝つと仲間になる(捕獲ではない)。
  // baseHp/atkは仮値で、挑戦開始時に TRAINER の強さに合わせて上書きする。
  // 仲間になった後はタケオと同じく「人」なので鮮度は付かない。
  { name: 'ムキムキマン', color: 0xc0392b, build: buildMukimukiManNPC, baseHp: 100, captureBaseHp: 290, atk: 20, catchMod: 0, element: 'fire', // 2026/12/11 変更(キャラ強さ調整): 仲間時の基礎値を最上位級へ(敵側 baseHp は不変)
    uncatchable: true, fleeResistance: 1, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'ムキムキパンチ', ultimateMotion: 'fist', // 2026/12/24: 拳キャラなのにフランスパンの棍棒が召喚されていたため拳へ(styleは同じsmashでタイミング不変)
    ultimateEffect: 'selfBuff', selfAtkBuffMult: 1.35, selfBuffTurns: 2,
    ultimateDesc: '筋肉を もりあげて こうげきりょくを 2ターン あげる',
    allyUltimateDesc: '筋肉を もりあげて こうげきりょくを 2ターン あげる' },
  // 2026/12/03 追加(dq): 壁から飛び出す板チョコ。迷宮のチョコの壁に擬態している。
  // ステージに合わせて spawnChocoBar が baseHp/atk を上書きする
  // (2026/12/14 硬さ調整: HPはミミック式の0.7倍、こうげきはミミックと同じ)。
  // 壁からしか出ないが、捕獲できる(図鑑に載る)。進化はしない。手足は付けない。
  // 注意: 捕獲できる全種族が食材合成の素材にもなるため、板チョコも対象に入る。
  // 合成の対象にはならない(STAGE_MOB_TYPE_IDX / STAGE_BOSS_TYPE_IDX のプールにいないため)。
  { name: '板チョコ', color: 0x6b3a1f, build: buildChocoBar, baseHp: 60, captureBaseHp: 70, atk: 9, catchMod: 1.0, element: 'dark',
    fleeResistance: 0.3, moveName: 'チョコパンチ' },
  // 2026/12/04 追加(eb): 菌王ビブリオ大王の「仮の姿」(idx 68)。ステージ17の最終戦で
  // 最初に戦う導入の形態。タケオに取りついた黒いしぶきと、カニロードを操っていた
  // 寄生虫の正体。菌の形態より弱め。捕獲不可。
  { name: '寄生虫ビブリオ', color: 0x2e2438, build: buildParasiteVibrio, baseHp: 380, captureBaseHp: 342, atk: 38, catchMod: 0.3, element: 'dark',
    uncatchable: true, fleeResistance: 0.97, bodySlam: false, captureRarityTier: 'apex', moveName: 'くろいしぶき', ultimateMotion: 'breath',
    // 必殺技は lifesteal(宿主から栄養を吸う寄生虫らしさ。dw の「1種類につき最大2体」を守るため poison にはしない)
    ultimateEffect: 'lifesteal', lifestealPct: 0.5,
    ultimateDesc: '全体攻撃。あたえたダメージの半分を回復' },
  // 2026/12/04 追加(eb): ステージ17の腐った食べ物2種(idx 69・70)。カビに覆われた最終決戦の間のザコ。
  // 腐った食べ物関係は捕獲できない(kani決定)。菌王(ぷくぷく/のこりび)の召喚候補にも入る。
  { name: 'くされおにぎり', color: 0xaebfa0, build: buildRottenOnigiri, baseHp: 300, captureBaseHp: 270, atk: 34, catchMod: 0.3, element: 'dark',
    uncatchable: true, fleeResistance: 0.5, bodySlam: true, moveName: 'カビまみれタックル' },
  { name: 'くさりたまご', color: 0xd3c98f, build: buildRottenEgg, baseHp: 330, captureBaseHp: 297, atk: 33, catchMod: 0.3, element: 'nature',
    uncatchable: true, fleeResistance: 0.5, bodySlam: false, moveName: 'どろどろスプラッシュ' },
  // --- 第3章「おかし工房の市場」(idx 71〜74) 2026/12/04 追加 ---
  // それまでステージ8のパン敵・将軍の流用だった103を専用の顔ぶれに差し替え。
  // 難易度の目安はステージ8相当(STAGE_LEVEL_ALIAS の 103 = 8)。通常敵はステージ8の
  // 雑魚(baseHp 122〜140 / atk 20〜23)、ボスは将軍(265/31)と同格〜わずかに上。
  // 弱点: 乳製品→たんぱく質 / パン→ミネラル(freshness.ts のカテゴリ表で決まる)。進化形は無し。
  { name: 'シュークリームぼうず', color: 0xd9a04e, build: buildChouxCreamKid,       baseHp: 128, captureBaseHp: 150, atk: 21, catchMod: 0.95, element: 'light',
    fleeResistance: 0.25, moveName: 'ホイップなげ' },
  { name: 'キャンディツイスト',   color: 0xe8483f, build: buildCandyTwist,         baseHp: 134, captureBaseHp: 121, atk: 22, catchMod: 0.9,  element: 'fire',
    fleeResistance: 0.25, moveName: 'ツイストドリル' },
  // 市場の元帥は将軍とは別人。必殺は将軍の sleep と差別化し、焼きたての香りで守りを
  // ふやけさせる defDown(同じ効果は衛兵隊長・弐のみで「最大2体」の範囲内)。
  // 2026/12/05 調整(捕獲率): catchMod 0.35→0.4。miniboss帯の下限(マロンライダー・
  // ダークモンブランの0.4)にそろえた(HP残10%・ボス補正込みの期待試行回数 9.7回→8.5回)。
  { name: 'ねむたげフランスパン元帥', color: 0xb57e33, build: buildSleepyBaguetteMarshal, baseHp: 280, captureBaseHp: 301, atk: 32, catchMod: 0.4, element: 'light',
    fleeResistance: 0.95, bodySlam: true, captureRarityTier: 'miniboss', moveName: '元帥クラストぎり', ultimateMotion: 'breath',
    ultimateEffect: 'defDown', debuffDefMult: 1.3, debuffTurns: 2,
    allyDebuffDefMult: 1.5, allyDebuffTurns: 3,
    ultimateDesc: '焼きたての香りで、ぼうぎょりょくを下げる',
    allyUltimateDesc: '焼きたての香りで、ぼうぎょりょくを大きく下げる（3ターン）',
    summonAllyIndices: [71, 72], // シュークリームぼうず・キャンディツイスト
    summonMoveName: '市場のみんなを よぶ' },
  { name: 'マカロンの精',         color: 0xf28bb4, build: buildMacaronSprite,      baseHp: 170, atk: 27, catchMod: 1.0,  element: 'light',
    fleeResistance: 0.3, moveName: 'マカロンアタック' },
  // --- 第4章「星くず宇宙ステーション」(idx 75・76) 2026/12/04 追加 ---
  // それまでボスがステージ6のうに大王(HP350)の流用だった104に専用ボスを新設。
  // 難易度の目安はステージ12相当(STAGE_LEVEL_ALIAS の 104 = 12)。ボスはステージ12の
  // マロンライダー(420/36)・ステージ14のキーンとひめ(500/39)の間の水準に置く。
  // 必殺は「絶対零度の冷気は守りを貫く」trueDamage(同じ効果はケガ二マンのみで範囲内)。
  // 2026/12/05 調整(捕獲率): catchMod 0.3→0.4。miniboss帯の下限(0.4)にそろえた
  // (HP残10%・ボス補正込みの期待試行回数 11.3回→8.5回)。捕獲回数上限10回/フロアの中で
  // 現実的に届くラインにするため。
  { name: '冷凍庫の番人',         color: 0xa8c8d8, build: buildFreezerGuardian,    baseHp: 460, captureBaseHp: 414, atk: 37, catchMod: 0.4,  element: 'water',
    fleeResistance: 0.95, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'フロストハンマー', ultimateMotion: 'breath',
    ultimateEffect: 'trueDamage', ultimateMult: 2.0,
    allyUltimateDmgMult: 1.55,
    ultimateDesc: '絶対零度の 冷気を はき出す。どんな 守りも 凍りついて 貫かれてしまう',
    allyUltimateDesc: '守りを貫く冷気で全体攻撃（威力1.55倍）', // 2026/12/25修正(周AL): trueDamage(防御無視)が味方版説明で落ちていた
    summonAllyIndices: [43, 44], // いちごかき氷の精・ソフトクリームの精
    summonMoveName: '冷凍食材を よびだす' },
  { name: 'シャーベットの精',     color: 0xbfe3ff, build: buildSherbetSprite,      baseHp: 185, atk: 30, catchMod: 1.0,  element: 'water',
    fleeResistance: 0.3, moveName: 'シャーベットキック' },
  // --- 海の敵船の船員 追加3種(idx 77〜79) 2026/12/08 ---
  // 船での敵は全員カビにする決定に合わせ、船員の顔ぶれを増やした。
  // 役割は属性のとくぎで分ける: 自然=守り(壁役) / 闇=こうげき力ダウン(弱体化役) / 水=回復(調理長)。
  // カビ系は弁当につめられない。難易度の目安は既存の海賊と同じステージ9前後。
  { name: 'カビもち甲板員',       color: 0xf6efe0, build: buildMoldyMochiDeckhand,    baseHp: 185, atk: 18, catchMod: 1.1,  element: 'nature', uncatchable: true,
    fleeResistance: 0.35, bodySlam: true, moveName: 'もちもちタックル' },
  { name: 'カビきのこ航海士',     color: 0xb5533c, build: buildMoldyMushroomNavigator, baseHp: 125, atk: 20, catchMod: 1.1,  element: 'dark', uncatchable: true,
    fleeResistance: 0.25, moveName: 'ほうしミスト',
    // 航海士は読みが速い。見張り(speedBonus 14)よりは控えめに先手を取りやすくする
    speedBonus: 8 },
  { name: 'カビケーキ調理長',     color: 0xf7d9e8, build: buildMoldyCakeChef,         baseHp: 145, atk: 19, catchMod: 1.1,  element: 'water', uncatchable: true,
    fleeResistance: 0.3, moveName: 'カビクリームまき' },
  // --- イベント105「魚のうらみ」専用ボス(idx 80) 2026/12/09 ---
  // 従来はステージ6のうに大王の流用だったのを、魚モチーフの新ボスに差し替え。
  // 強さはイベント105の水準(ステージ9相当): S8ボス265/29とS9ボス340/33のあいだ。
  // 必殺は「うらみの大波」で強化効果を洗い流す。魚のしもべも呼ぶ。
  { name: 'あおカニ大王',         color: 0x3f7f9e, build: buildGyoroKing,          baseHp: 300, captureBaseHp: 334, atk: 30, catchMod: 0.45, element: 'water',
    fleeResistance: 0.9, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'うらみの水しぶき', ultimateMotion: 'breath',
    ultimateEffect: 'dispel',
    allyUltimateSpdDownMult: 0.7, allyUltimateSpdDownTurns: 2,
    ultimateDesc: '大波で全体攻撃。強化効果を消す',
    allyUltimateDesc: '大波で全体攻撃。強化を消し、すばやさも下げる',
    summonAllyIndices: [18, 21, 22], // いくらの大群・魚系のしもべ
    summonMoveName: '魚たちを よびだす',
    evolvedName: '深海のあおカニ大王',   evolvedBuild: buildGyoroKingEvolved },
  // --- ステージ16 裏ボス「おこげ龍」(idx 81) 2026/12/13 ---
  // ステージ16のボス(龍のひげ飴の精)を倒して金の宝箱を開けると、奥に赤い
  // ゲートが現れ、その先で戦える任意の強敵。進行必須ではない。
  // 強さは過去最強: 実効HP = 740×7.7(BOSS_HP_MULT)×1.45(S16 bossHp)
  //   ≒ 8,262 (龍のひげ飴の精 580→約6,476 / のこりび菌王 600→約4,851 /
  //   おにぎりロード固定6,000 を上回る)。
  // 実効こうげき = 47×1.6×1.5(S16 bossAtk) ≒ 113 (ひげ飴 41→約98 /
  //   のこりび 44→約77)。倒すまでのターン数はひげ飴比で約1.3倍、
  //   1ターンの被ダメージは約1.15ばいという長期戦の設計。
  // 簡易シミュレーション(味方4体HP500・合計650/ターン・4ターンに1回
  //   全体180回復、必殺は全体1.3倍+やけど): ひげ飴 約11ターン/勝率100%に
  //   対し龍は約14ターン/勝率99.8%。過去最強だが、回復を回せば勝てる範囲。
  //   新しい理不尽ギミック(召喚・分身・形態変化)は付けない。
  // 2026/12/14 仲間化: 初回は捕獲不可・再戦で捕獲可(ボス捕獲ルール)。
  // 図鑑の分母に入る(65種→71種。龍・ゴーレム・Mint4種)。
  { name: 'おこげ龍',           color: 0xb03a2e, build: buildDragonKingModel, baseHp: 582, captureBaseHp: 666, atk: 47, catchMod: 0.3, element: 'fire',
    fleeResistance: 0.98, bodySlam: true, captureRarityTier: 'apex', moveName: 'うねる大龍の爪', ultimateName: '飴の大渦・天落とし', ultimateMotion: 'breath',
    ultimateEffect: 'burn', dotTurns: 3, dotPctPerTurn: 0.06, dotLabel: 'やけど',
    ultimateDesc: '3ターン目にためて味方全員に2000ダメージ＋やけど。かばうで1人に集めないと全滅級。攻撃とくぎをまねて返す',
    // 2026/12/14 追加(仲間化): 仲間時の必殺は全体2000ではなく味方側の水準
    // (全体攻撃+35%でやけど)。全体2000は裏ボス戦のギミック専用のまま。
    allyUltimateDesc: '大渦でてき全員をのみこむ。やけどさせる',
    speedBonus: 6 },
  // --- 裏ボス「ロックゴーレム」(idx 82) 2026/12/13 ---
  // ステージ12でマロンライダーを倒し金の宝箱を開けたあと、奥に現れる
  // 赤いゲートの先にいる任意の強敵。推奨レベル99(ゲートに赤く警告表示)。
  // 2026/12/14 仲間化: 初回は捕獲不可・再戦で捕獲可(ボス捕獲ルール)。
  // 食材カテゴリは既存の5分類に石が無いため、ミネラル(岩塩・鉱物)つながりで
  // パン枠(カビ毒・弱点ミネラル)ではなく乳製品枠(既定の弱体化・弱点たんぱく質)
  // にはせず、種類表には入れず弱点は個別指定(ミネラル)で決める(freshness.ts参照)。
  // 強さ: spawnBoss の倍率(HP×7.7×ステージ12 bossHp1.40 / 攻撃×1.6×bossAtk1.50)で
  // 実効HP約8,268・攻撃約113。裏ボス龍(実効HP8,262・攻撃113)と同格。
  // 必殺はため予告→全体攻撃+自身のぼうぎょ上昇(guardUp、既存機構の再利用)。
  { name: 'ロックゴーレム', color: 0x6b6f72, build: buildStoneGolemModel, baseHp: 603, captureBaseHp: 620, atk: 47, catchMod: 0.3, element: 'nature',
    fleeResistance: 1, bodySlam: true, captureRarityTier: 'apex', moveName: 'いわこぶし', ultimateMotion: 'fist',
    ultimateEffect: 'guardUp', selfDefBuffMult: 0.55, selfBuffTurns: 3,
    ultimateDesc: '3ターン目にためて味方全員に2000ダメージ。かばうで1人に集めないと全滅級。ぼうぎょも上がる',
    // 2026/12/14 追加(仲間化): 仲間時の必殺は全体2000ではなく味方側の水準
    // (全体攻撃+自身のぼうぎょ上昇)。全体2000は裏ボス戦のギミック専用のまま。
    allyUltimateDesc: '大地をふみならして全体攻撃。ぼうぎょも上がる' },
  // --- Mint素材4点の新種(idx 83〜86) 2026/12/14 ---
  // Mint無料GLB(CC0)に目・口・頬を付けたモンスター。既存キャラの見た目置換
  // (期限切れ卵兵・バースデーケーキ王・くるくるクロワッサン・ココナッツ大将軍)
  // とは飾り・色味で差別化する(models-mint-monsters.ts)。進化形は無し。
  // 出現: ゆでたまご=イベント102(倉庫)、チーズケーキ=イベント103(市場)、
  // バタークロワッサン=ステージ8(パン屋)、アボカド=ステージ3(フルーツ)。
  { name: 'ゆでたまご兄弟', color: 0xf7e8b8, build: buildMintEggBoy, baseHp: 160, atk: 27, catchMod: 1.0, element: 'light',
    fleeResistance: 0.3, moveName: 'ぷりぷりタックル' },
  { name: 'チーズケーキの精', color: 0xf2d492, build: buildMintCheesecakeSprite, baseHp: 142, atk: 23, catchMod: 0.95, element: 'light',
    fleeResistance: 0.3, moveName: 'とろけるチーズプレス' },
  { name: 'バタークロワッサンぼうや', color: 0xe0a850, build: buildMintCroissantBoy, baseHp: 130, atk: 23, catchMod: 0.95, element: 'fire',
    fleeResistance: 0.32, moveName: 'サクサクバタースピン' },
  { name: 'アボカドの精', color: 0x6fae4e, build: buildMintAvocadoSprite, baseHp: 80, atk: 16, catchMod: 1.05, element: 'nature',
    fleeResistance: 0.35, moveName: 'もりもりグリーンパンチ' },
  // --- GLB素材6点の新種(idx 87〜89) 2026/12/17 ---
  // ユーザー持ち込みGLBに目・口・頬を付けたモンスター(models-food-glb.ts)。
  // 数値は出現ステージの帯に合わせた(ステージ2: HP50〜58/攻撃9〜11、
  // ステージ6: HP92〜108/攻撃16〜20)。進化形は無し。
  // 出現: かがみもちさま=ステージ2(和菓子)、えび・たまごにぎり=ステージ6(お寿司)。
  { name: 'かがみもちさま', color: 0xfff3e0, build: buildKagamiMochiSama, baseHp: 58, atk: 11, catchMod: 1.1, element: 'light',
    fleeResistance: 0.3, moveName: 'もちもちプレス' },
  { name: 'えびにぎり坊や', color: 0xf2784a, build: buildEbiNigiriBoy, baseHp: 98, atk: 18, catchMod: 1.15, element: 'water',
    fleeResistance: 0.28, moveName: 'ぷりぷりえびダンス' },
  { name: 'たまごにぎり坊や', color: 0xffc93c, build: buildTamagoNigiriBoy, baseHp: 94, atk: 17, catchMod: 1.2, element: 'light',
    fleeResistance: 0.28, moveName: 'ふんわり玉子プレス' },
  // --- ライブラリ素材ボス8体(idx 90〜97) 2026/12/19 ---
  // モーション付きCC BY 4.0素材をステージ本線ボスへ置き、旧ボスは同じ
  // ステージの中ボス(ボスの間の脇の門番)へ回す。数値・必殺効果・召喚は
  // 置き換え先ステージの旧ボスの帯をそのまま引き継ぎ、難易度・報酬・
  // 解放条件を変えない。旧ボスの種族・図鑑・セーブ記録も消さない。
  { name: 'ジンジャーブレッド将軍', color: 0x7a4a22, build: buildGingerbreadGeneral, baseHp: 95, captureBaseHp: 215, atk: 16, catchMod: 0.65, element: 'dark',
    fleeResistance: 0.88, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'ジンジャー斬り', ultimateMotion: 'sword',
    ultimateEffect: 'crit', critChance: 0.28, critMult: 1.35,
    allyCritChance: 0.25, allyCritMult: 1.6,
    ultimateDesc: '焼きたての香りとともに 一閃。ときおり てきに 会心の一撃を たたきこむ',
    allyUltimateDesc: '重い一閃。会心（1.6倍）',
    summonAllyIndices: [6, 8],
    summonMoveName: '焼き菓子を よぶ',
    evolvedName: '大将軍ジンジャーブレッド', evolvedBuild: buildGingerbreadGeneral },
  { name: 'ぷかぷかいか', color: 0xf2c8d0, build: buildSquidBoss, baseHp: 140, captureBaseHp: 300, atk: 23, catchMod: 0.5, element: 'water',
    fleeResistance: 0.95, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'いかすみジェット', ultimateMotion: 'breath',
    ultimateEffect: 'debuff', debuffAtkMult: 0.7, debuffTurns: 2,
    allyDebuffAtkMult: 0.5, allyDebuffTurns: 3,
    ultimateDesc: 'いかすみで視界をうばい、こうげきりょくを下げる',
    allyUltimateDesc: 'いかすみで、こうげきりょくを3ターン大きく下げる',
    evolvedName: 'よるのぷかぷかいか', evolvedBuild: buildSquidBoss },
  { name: 'クラーケン大王', color: 0xc22a2a, build: buildKrakenKing, baseHp: 210, captureBaseHp: 268, atk: 27, catchMod: 0.5, element: 'water',
    // 2026/12/21(ユーザー決定): 通常攻撃・とくぎ・必殺のすべてが全体攻撃。
    // 進化形・EX・ボスラッシュも同じ種族定義を使うため同じ扱い。
    allAttacksAoe: true,
    thornCounter: true,
    fleeResistance: 0.9, bodySlam: true, captureRarityTier: 'miniboss', moveName: '触手クラッシュ', ultimateMotion: 'spikes',
    ultimateEffect: 'poison', dotTurns: 3, dotPctPerTurn: 0.06, dotLabel: 'どく', spikeAttack: true,
    allyDotPctPerTurn: 0.08,
    ultimateDesc: '触手で全体攻撃。どくにする',
    allyUltimateDesc: '触手で全体攻撃。強いどく（毎ターン最大HP8%）',
    summonAllyIndices: [22, 14],
    summonMoveName: '海の幸を よぶ',
    evolvedName: '深海のクラーケン大王', evolvedBuild: buildKrakenKing },
  { name: 'ブリトーファイター', color: 0xe8c86a, build: buildTacoFighter, baseHp: 250, captureBaseHp: 294, atk: 30, catchMod: 0.45, element: 'fire',
    fleeResistance: 0.9, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'サルサパンチ', ultimateMotion: 'salsafist',
    ultimateEffect: 'burn', dotTurns: 3, dotPctPerTurn: 0.06, dotLabel: 'やけど',
    ultimateDesc: '辛いサルサの拳で全体攻撃。やけどとおこりを付ける',
    summonAllyIndices: [19, 26],
    summonMoveName: 'あつあつを よぶ',
    ultimateAngerChance: 0.35, ultimateAngerTurns: 2,
    evolvedName: '炎のブリトーファイター', evolvedBuild: buildTacoFighter },
  { name: 'まるパンファイター', color: 0xf2d492, build: buildArepaFighter, baseHp: 265, captureBaseHp: 315, atk: 31, catchMod: 0.45, element: 'fire',
    fleeResistance: 0.9, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'まるパンパンチ', ultimateMotion: 'panfist',
    ultimateEffect: 'sleep', sleepChance: 0.28,
    allySleepChance: 0.35,
    ultimateDesc: '焼きたての香りで全体攻撃。ねむけを付ける',
    allyUltimateDesc: '焼きたての香りで全体攻撃。ねむけを付ける',
    summonAllyIndices: [33, 34],
    summonMoveName: 'パンを よぶ',
    evolvedName: '目覚めのまるパンファイター', evolvedBuild: buildArepaFighter },
  { name: 'バーガーファイター', color: 0xe0a85a, build: buildHamburguerFighter, baseHp: 50, captureBaseHp: 321, atk: 10, catchMod: 0.3, element: 'dark',
    fleeResistance: 0.97, bodySlam: true, captureRarityTier: 'apex', moveName: 'バーガーシャイニングバード', ultimateMotion: 'burgerfist',
    ultimateEffect: 'onigiriRain', ultimateDmgMult: 1.7, stunOnSurvive: true,
    ultimateDesc: 'バーガーを降らせて全体攻撃。耐えられると本人が1ターンうごけなくなる',
    allyUltimateDesc: '拳を高々とかかげ、力を解放して 無数のバーガーを 降らせる',
    summonAllyIndices: [18],
    summonMoveName: 'バーガーを よぶ',
    evolvedName: '黄金バーガーファイター', evolvedBuild: buildHamburguerFighter },
  { name: 'パンプキンナイト', color: 0xe87a1a, build: buildPumpkinKnight, baseHp: 540, captureBaseHp: 486, atk: 40, catchMod: 0.45, element: 'light',
    fleeResistance: 0.94, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'パンプキンソード', ultimateMotion: 'sword',
    ultimateEffect: 'debuff', debuffAtkMult: 0.7, debuffTurns: 2,
    ultimateDesc: 'かぼちゃの剣で てきの力をすいとり、こうげきりょくを下げる',
    summonAllyIndices: [49, 55],
    summonMoveName: '白い仲間を よぶ',
    evolvedName: '黄金パンプキンナイト', evolvedBuild: buildPumpkinKnight },
  { name: 'わたあめおばけ', color: 0xfffaf0, build: buildCottonCandyGhost, baseHp: 580, captureBaseHp: 522, atk: 41, catchMod: 0.45, element: 'fire',
    fleeResistance: 0.95, bodySlam: true, captureRarityTier: 'miniboss', moveName: 'わたあめまとい', ultimateMotion: 'breath',
    ultimateEffect: 'doubleStrike',
    allyUltimateConfuseChance: 0.21,
    ultimateDesc: 'わたあめの腕で二度なぎ払う',
    allyUltimateDesc: 'わたあめの腕で二度なぎ払う。こんらんさせる',
    evolvedName: '虹色わたあめおばけ', evolvedBuild: buildCottonCandyGhost },
  // --- Sketchfab CC BY 4.0 素材の新種(idx 98〜101) 2026/12/19 ---
  // スイカバー・抹茶アイス・どら焼き・カステラ(models-food-glb.ts)。
  // 全素材アニメーション無しのためボス枠には置かず、テーマの合うステージの
  // 通常枠に配置。数値は出現ステージの帯に合わせた
  // (ステージ1: HP32〜44/攻撃5〜8、ステージ2: HP50〜58/攻撃9〜11、
  //  ステージ3: HP65〜74/攻撃12〜15)。進化形は無し。
  // 出現: スイカバー=ステージ3(フルーツ)、抹茶アイス・どら焼き=ステージ2(和菓子)、
  // カステラ=ステージ1(ケーキ)。
  { name: 'しゃりしゃりスイカバー', color: 0xff5a6e, build: buildSuikabarSprite, baseHp: 68, atk: 13, catchMod: 1.15, element: 'water',
    fleeResistance: 0.25, moveName: 'しゃりしゃりスイカ割り' },
  { name: '抹茶アイス侍', color: 0x8fbf5a, build: buildMatchaIceSprite, baseHp: 56, atk: 11, catchMod: 1.1, element: 'nature',
    fleeResistance: 0.25, moveName: 'ほろにが抹茶プレス' },
  { name: 'どら焼き職人', color: 0xe8a34e, build: buildDorayakiBoy, baseHp: 58, atk: 10, catchMod: 1.1, element: 'fire',
    fleeResistance: 0.3, moveName: 'あんこプレス' },
  { name: 'ふわふわカステラ', color: 0xf2d492, build: buildCastellaBoy, baseHp: 44, atk: 8, catchMod: 1.15, element: 'light',
    fleeResistance: 0.2, moveName: 'ふわふわカステラプレス' },
  // --- Sketchfab CC BY 4.0 素材の新種(idx 102〜105) 2026/12/19 ---
  // とうもろこし(顔付け)・ブロッコリー・ねこバナナ(バナナのレア枠)・にんじんナイト。
  // ブロッコリー/ねこバナナ/にんじんナイトは内蔵モーション1本を活かし
  // models-food-monsters.ts、とうもろこしは models-food-glb.ts で差し替える。
  // 配置判断: とうもろこしとねこバナナはフルーツのステージ3(ねこバナナは
  // 捕まえにくいレア枠)、ブロッコリーは木のような姿で不気味な森のステージ12、
  // にんじんナイトは騎士姿でカニロードの城のステージ9衛兵枠。
  // 数値は出現ステージの帯に合わせた。進化形は無し。
  { name: 'ぷちぷちとうもろこし', color: 0xf7c948, build: buildCornBoy, baseHp: 70, atk: 13, catchMod: 1.1, element: 'nature',
    fleeResistance: 0.28, moveName: 'ぷちぷちバースト' },
  { name: 'もりもりブロッコリー', color: 0x3f9e4d, build: buildBroccoliBoy, baseHp: 132, atk: 21, catchMod: 1.0, element: 'nature',
    fleeResistance: 0.3, moveName: 'もりもりスワッグ' },
  { name: 'ねこバナナ', color: 0xf2b544, build: buildCatBanana, baseHp: 80, atk: 16, catchMod: 0.55, element: 'nature',
    fleeResistance: 0.55, moveName: 'ねこバナナダンス' },
  { name: 'にんじんナイト', color: 0xe87a2a, build: buildCarrotKnight, baseHp: 130, atk: 24, catchMod: 0.7, element: 'nature',
    fleeResistance: 0.5, moveName: 'にんじんランス' },
];

// 2026/08/28 追加: const宣言がwindowに自動で乗らないバグの一括修正(詳細はconfig.ts参照)
window.ENEMY_TYPES = ENEMY_TYPES;
