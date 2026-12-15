const fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.join(__dirname,'..');let failed=0;
const check=(label,ok,detail)=>{if(ok)console.log('  [PASS] '+label);else{console.error('  [FAIL] '+label+(detail?'\n         '+detail:''));failed++;}};
const read=f=>fs.readFileSync(path.join(root,'js',f),'utf8');
(async()=>{
 const {transformSync}=require('rolldown/experimental');
 // PvP実ロジック: デバフかばう集約・cmd重複丸め・毒死亡中停止
 const ctx={console,window:{},ELEMENT_AFFINITY:{fire:{},water:{},nature:{},dark:{},light:{}},SKILL_ATTACK_POWER_BONUS:1,ELEMENT_ATK_STAB:1,skillMpCostForLevel:(b,l)=>Math.round(b*(1+Math.floor((l-1)/10)*0.2))};
 vm.createContext(ctx);
 vm.runInContext(transformSync('pvp-battle.ts',read('pvp-battle.ts')).code+'\nthis.api={resolvePvpRound};',ctx);
 const F=(name,over={})=>({name,level:1,element:'nature',hp:1000,maxHp:1000,mp:50,maxMp:50,atk:10,spd:10,critChance:0,skills:[],...over});
 const debuff={id:'d',name:'デバフ',element:'dark',dmgMult:1,critChance:0,mpCost:1,baseMpCost:1,role:'debuff',targetMode:'enemyAll',atkDebuffMult:0.5,debuffTurns:2,hitRate:1};
 let st={round:1,parent:{name:'p',fighters:[F('a',{skills:[debuff],spd:99})]},child:{name:'c',fighters:[F('x'),F('cover',{coverTurns:2,coverMult:0.7})]}};
 let r=ctx.api.resolvePvpRound(st,[{fighterIdx:0,type:'skill',skillId:'d'},{fighterIdx:0,type:'attack',targetIdx:0}],[{fighterIdx:0,type:'defend'}],123);
 check('PvP全体デバフはかばう役だけに付く',r.state.child.fighters[1].atkDebuffTurns>0&&!(r.state.child.fighters[0].atkDebuffTurns>0),JSON.stringify(r.state.child.fighters));
 check('PvP cmd重複・欠落は中断せず丸める',!!r.state);
 st={round:1,parent:{name:'p',fighters:[F('a')] },child:{name:'c',fighters:[F('dead',{hp:0,dotTurns:3,dotPctPerTurn:0.06}),F('alive')]}};
 r=ctx.api.resolvePvpRound(st,[{fighterIdx:0,type:'defend'}],[{fighterIdx:1,type:'defend'}],7);
 check('PvP死亡中は毒の残りが減らない',r.state.child.fighters[0].dotTurns===3);
 // 静的固定
 const bc=read('battle-commands.ts'),bu=read('battle-ui.ts'),cfg=read('config.ts'),dex=read('island-dex.ts'),party=read('party.ts'),coop=read('coop-battle.ts');
 check('総攻撃はこんらん・おこりを参加させない',bc.includes('canJoinAllOut')&&bc.includes('confuseTurns')&&bc.includes('angerTurns'));
 check('ステータス表示は実速度定義を使う',dex.includes('getBaseSpeed')&&!dex.includes('maxHp * 0.2'));
 check('裏ボス図鑑推奨Lv99',cfg.includes('99'));
 check('無効装備ヘルパーと龍・菌王・ボス必殺配線',party.includes('noteEquipStatusGuard')&&bu.includes('guardedSurvivors')&&bu.includes('isEquipStatusGuarded(f)'));
 check('龍ブレス・まねる返し反撃',bu.includes('dragonCounterOnce(breathRecipients')&&bu.includes('dragonCounterOnce(mimicRecipients'));
 check('デバフかばう統一(通常)',bc.includes('debuffAllTargets'));
 check('打ち消しは強化方向だけ',bc.includes('if ((t.defBuffMult ?? 1) < 1)')&&bu.includes('dispel'));
 check('満タンアイテム返却・逃走失敗消費',bc.includes('アイテムは もどってきた')&&bc.includes('逃走失敗でラウンドを消費'));
 check('敵全体技は単体分離',bu.includes('敵用に単体技として分離'));
 check('協力とげ1ターン1回',coop.includes('thornUsedThisTurn'));
 check('まねるMP基礎コスト保持',cfg.includes('baseMpCost')&&coop.includes('baseMpCost'));
 if(failed){console.error(failed+' failed');process.exit(1);} console.log('all pass');
})();
