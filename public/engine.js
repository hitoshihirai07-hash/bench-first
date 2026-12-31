/* ベンチからの一手 v0.2 — deterministic, DOM-independent game engine. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BenchGame = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const VERSION = 2;
  const BALANCE_REVISION = '05';
  const opponentTypes = {
    balanced:{name:'バランス型',strength:'打撃・守備・投手の偏りが少なく、状況に応じて戦う。',weakness:'突出した強みはないため、打者・投手の相性が重要。',tip:'選手の能力と試合状況を見て、強攻・代打・継投を使い分ける。'},
    power:{name:'長打型',strength:'主軸と代打に長打力があり、好機では強攻を選びやすい。',weakness:'守備範囲・走力・投手の制球が弱く、接戦の守りが課題。',tip:'走者をためて強攻で一発を狙う。終盤は長打力のある代打を積極的に使うが、先発を長めに起用する。'},
    defense:{name:'守備・継投型',strength:'捕手・二遊間の守備と、救援陣の球威・制球が強み。',weakness:'長打力が控えめで大量点には向かない。',tip:'接戦の終盤では守備固めや早めの継投を優先し、強攻は追う展開に絞る。'},
    mobility:{name:'機動力型',strength:'走力とバント能力を生かし、盗塁と小技で得点圏に走者を進める。',weakness:'長打力が控えめで、複数点を一度に取り返す展開には弱い。',tip:'接戦では走者とアウト数に注目。俊足の走者には盗塁を警戒し、送りバントも考えて守る。'}
  };
  function opponentType(value='balanced') {
    const key=typeof value==='string'?value:value?.opponent||'balanced';
    return Object.prototype.hasOwnProperty.call(opponentTypes,key)?key:'balanced';
  }
  function opponentInfo(value) {return opponentTypes[opponentType(value)];}
  const dailySeeds = new Map();
  const positions = ['中', '二', '右', '一', '指', '三', '左', '捕', '遊'];
  const scenarios = {
    chase: { name: '1点を追いかける', home: 2, away: 3, text: '7回裏、1死一塁。あと1点。誰に託す？' },
    tie: { name: '均衡を破る', home: 2, away: 2, text: '7回裏、1死一塁。同点から勝ち越しを狙う。' },
    lead: { name: '1点を守り抜く', home: 3, away: 2, text: '7回裏、1死一塁。追加点と、その後の継投を考えよう。' },
    advance: { name: 'あと1点を取りにいく', home: 2, away: 2, inning: 8, half: 'home', outs: 0, order: 1, bases: [null,0,null], text: '8回裏、同点、無死二塁。送るか、打たせるか。' },
    ace: { name: 'エースに託すか', home: 3, away: 2, inning: 8, half: 'away', outs: 1, order: 3, bases: [2,1,null], pitches: 105, text: '8回表、1点リード、1死一・二塁。疲れた先発を続投させるか。' },
    last: { name: '最後の切り札', home: 2, away: 3, inning: 9, half: 'home', outs: 2, order: 7, bases: [6,5,null], text: '9回裏、1点差、2死一・二塁。巧打か、一発か。' },
    miracle: { name: '奇跡の逆転へ', home: 2, away: 6, inning: 9, half: 'home', outs: 0, order: 3, bases: [2,1,0], text: '9回裏、4点差、無死満塁。つないで追うか、一発で追いつくか。' },
    protect: { name: '同点の9回を守る', home: 2, away: 2, inning: 9, half: 'away', outs: 1, order: 4, bases: [null,null,3], text: '9回表、同点、1死三塁。定位置か、前進守備か。1点を防ぐ一手を選ぶ。' },
    squeeze: { name: 'サヨナラの一手', home: 2, away: 2, inning: 9, half: 'home', outs: 1, order: 1, bases: [null,null,0], text: '9回裏、同点、1死三塁。スクイズか強攻か。勝負の一手を選ぶ。' }
  };
  const difficulty = {
    chase:[4,'1点差を追い、残りの攻撃で逆転を目指す。'],
    tie:[3,'同点から得点し、その後の守備も乗り切る。'],
    lead:[2,'1点のリードを生かして、追加点と継投を選べる。'],
    advance:[2,'無死二塁から、送りバントなど複数の選択肢がある。'],
    ace:[4,'終盤のピンチで、疲れた先発と救援の判断が必要。'],
    last:[5,'9回2死。アウトになると終了する最後の攻撃。'],
    miracle:[5,'満塁の好機だが、9回に4点差を追う必要がある。'],
    protect:[3,'同点の9回、三塁走者を迎え入れない守備と投球を考える。'],
    squeeze:[4,'スクイズか強攻か。成功すればサヨナラだが、失敗すると得点機を逃す。']
  };
  for(const [key,[rating,reason]] of Object.entries(difficulty))Object.assign(scenarios[key],{difficulty:rating,difficultyReason:reason});
  function batter(id, name, hand, pos, contact, power, speed, defense, eye, bunt, trait) {
    return { id, name, hand, pos, contact, power, speed, defense, eye, bunt, trait };
  }
  function pitcher(id, name, hand, stuff, control, stamina, pitches, trait) {
    return { id, name, hand, stuff, control, stamina, pitches, trait };
  }
  function makeTeam(home,opponent='balanced') {
    const p = home ? 'h' : 'a';
    const names = home ? ['朝倉 蓮','水野 悠','桐谷 隼人','大河 陸','橘 翔','片桐 誠','相沢 直樹','守屋 司','早瀬 湊','高峰 豪','白石 和真','風間 颯'] : ['青野 航','瀬戸 陽','浜田 亮','黒瀬 剛','成瀬 遼','川島 岳','沖田 純','深町 慎','小波 翼','岩城 仁','三浦 律','波多野 怜'];
    const stats = [
      ['左',['中','右'],70,43,89,75,64,61,'俊足の切り込み役'],
      ['左',['二','遊'],75,36,69,82,75,86,'つなぎと小技'],
      ['右',['右','左'],74,75,65,69,63,40,'走攻の主軸'],
      ['右',['一'],62,93,30,45,54,20,'三振もある大砲'],
      ['左',['指','一'],69,78,40,40,70,35,'長打と選球眼'],
      ['右',['三','一'],64,66,45,77,60,52,'堅実な三塁手'],
      ['左',['左','右'],73,47,67,66,78,64,'粘ってつなぐ'],
      ['右',['捕'],54,33,32,94,56,78,'守りで支える捕手'],
      ['左',['遊','二'],66,32,85,87,62,82,'機動力と守備'],
      ['右',['一','左'],52,98,24,32,45,18,'切り札の一発'],
      ['左',['捕','一'],82,51,35,58,80,56,'巧打の控え捕手'],
      ['右',['中','右','左'],57,30,98,85,55,73,'代走・守備の切り札']
    ];
    const all = stats.map((s,i) => batter(p+i,names[i],...s));
    const team = {
      name: home ? 'サンライズ' : 'ブルーウェーブ',
      lineup: all.slice(0,9), fieldPositions:positions.slice(), bench: all.slice(9), removed: [], order: home ? 7 : 2,
      pitchers: [
        pitcher(p+'p0',home?'朝比奈 樹':'河田 悠真','右',73,77,103,home?91:88,'先発・疲労に注意'),
        pitcher(p+'p1',home?'左京 涼':'汐見 怜','左',76,72,27,0,'左打者に強い'),
        pitcher(p+'p2',home?'速水 晃':'結城 圭','右',91,52,30,0,'奪三振型・四球に注意'),
        pitcher(p+'p3',home?'城戸 悠斗':'城山 徹','右',84,85,23,0,'守護神・短い回向き')
      ], pitcherIndex: 0, usedPitchers: [0]
    };
    if(!home&&opponent!=='balanced'){
      for(const [index,player] of all.entries()){
        // 能力の偏りと控え選手の役割を実戦に反映する。プレイヤーチームは変更しない。
        const changes=opponent==='power'?{power:10,contact:-2,defense:-10,speed:-6}:opponent==='defense'?{power:-9,contact:-3,defense:9,eye:3}:{power:-9,contact:3,speed:12,bunt:11};
        for(const [key,delta] of Object.entries(changes))player[key]=clamp(player[key]+delta,0,100);
        if(opponent==='power'&&[2,3,4,9].includes(index))player.power=clamp(player.power+6,0,100);
        if(opponent==='defense'&&[1,7,8,11].includes(index))player.defense=clamp(player.defense+4,0,100);
      }
      for(const [index,p] of team.pitchers.entries()){
        if(opponent==='power'){
          p.stuff=clamp(p.stuff-5,0,100);p.control=clamp(p.control-6,0,100);
          if(index===0)p.stamina+=12; // 先発を長めに使う代わりに救援の弱さを抱える
        }else if(opponent==='defense'&&index>0){
          p.stuff=clamp(p.stuff+6,0,100);p.control=clamp(p.control+8,0,100);
        }
      }
    }
    return team;
  }
  function random(s) { let x=s.rng>>>0; x^=x<<13; x^=x>>>17; x^=x<<5; s.rng=x>>>0; return s.rng/4294967296; }
  function clamp(x,min,max) { return Math.max(min,Math.min(max,x)); }
  function halfName(s) { return s.inning+'回'+(s.half==='home'?'裏':'表'); }
  function batting(s) { return s.teams[s.half]; }
  function fielding(s) { return s.teams[s.half==='home'?'away':'home']; }
  function currentBatter(s) { const t=batting(s);return t.lineup[t.order]; }
  function currentPitcher(s) { const t=fielding(s);return t.pitchers[t.pitcherIndex]; }
  function addLog(s,text,kind='play') { const l={half:halfName(s),text,kind};s.log.push(l);return l; }
  function createGame(scenario='chase',seed=Date.now(),options={}) {
    const opponent=options.opponent===undefined?'balanced':options.opponent;
    if(typeof opponent!=='string'||!Object.prototype.hasOwnProperty.call(opponentTypes,opponent))throw new Error('Invalid opponent');
    // 自由作成は既存の固定シナリオとは独立した開始状態にする。
    const custom=scenario==='custom'?options.custom:null;
    if(scenario==='custom'){
      if(!custom||![7,8,9].includes(custom.inning)||!['home','away'].includes(custom.half)||
        !Number.isInteger(custom.outs)||custom.outs<0||custom.outs>2||
        !Number.isInteger(custom.home)||!Number.isInteger(custom.away)||custom.home<0||custom.away<0||custom.home>20||custom.away>20||
        !Array.isArray(custom.bases)||custom.bases.length!==3||custom.bases.some(v=>typeof v!=='boolean')||
        !Number.isInteger(custom.order)||custom.order<0||custom.order>8||
        !Number.isInteger(custom.pitches)||custom.pitches<0||custom.pitches>150||
        custom.opponent!==opponent||(custom.inning===9&&custom.half==='home'&&custom.home>custom.away))throw new Error('Invalid custom scenario');
    }else if(!scenarios[scenario])scenario='chase';
    const sc=custom||scenarios[scenario];
    const s={ version:VERSION,balanceRevision:BALANCE_REVISION,opponent,id:String(seed)+'-'+scenario+(opponent==='balanced'?'':'-'+opponent),rng:(seed>>>0)||12345,scenario,inning:sc.inning||7,half:sc.half||'home',outs:sc.outs===undefined?1:sc.outs,
      score:{home:sc.home,away:sc.away}, lines:{home:[0,1,0,0,sc.home-1,0,0,null,null],away:[1,0,0,1,0,sc.away-2,0,null,null]},
      teams:{home:makeTeam(true),away:makeTeam(false,opponent)},bases:[null,null,null],log:[],decisions:[],done:false,result:null,plays:0,
      review:{version:1,legacy:false,items:[],pending:null},
      stats:{home:{h:0,bb:0,k:0,hr:0},away:{h:0,bb:0,k:0,hr:0}}, defense:'normal' };
    for(const side of ['home','away'])for(let i=6;i<9;i++)s.lines[side][i]=(i<s.inning-1||(i===s.inning-1&&(side==='away'||s.half==='home')))?0:null;
    const t=batting(s);if(sc.order!==undefined)t.order=sc.order;
    s.bases=custom?custom.bases.map((on,i)=>on?t.lineup[(custom.order+8-i)%9]:null):(sc.bases||[6,null,null]).map(i=>i===null?null:t.lineup[i]);
    if(custom){
      t.order=custom.order;
      // 過去の得点は仮配分するが、合計点と実施済みの回を一致させる。
      for(const side of ['home','away']){
        const lines=Array(9).fill(null),previous=s.inning-1;
        for(let i=0;i<previous;i++)lines[i]=0;
        for(let i=0;i<s.score[side];i++)lines[i%previous]++;
        if(side==='away'||s.half==='home')lines[s.inning-1]=0;
        s.lines[side]=lines;
      }
      currentPitcher(s).pitches=custom.pitches;
      s.customSpec={...custom,bases:[...custom.bases]};
    }else if(sc.pitches!==undefined)currentPitcher(s).pitches=sc.pitches;
    addLog(s,custom?'自分で作った試合状況から開始します。':sc.text,'start');
    addLog(s,currentBatter(s).name+'の打席から、あなたが指揮を執ります。','start');
    prepareTurn(s);
    return s;
  }
  function trialDaily(scenario,seed,profile) {
    const s=createGame(scenario,seed);let turns=0;
    while(!s.done&&turns++<180){
      if(s.half==='away'){
        const t=s.teams.home,p=currentPitcher(s);
        if(profile!==3&&fatigue(p)>=(profile===1?1: .95)){
          const rank=q=>profile===0?q.control+q.stuff*.2:profile===1?q.stuff+q.control*.1:q.stuff+q.control*.6;
          const options=t.pitchers.map((p,i)=>({p,i})).filter(x=>!t.usedPitchers.includes(x.i)).sort((a,b)=>rank(b.p)-rank(a.p));
          if(options.length)changePitcher(s,'home',options[0].i);
        }
      }else{
        const t=s.teams.home,b=currentBatter(s),pos=positionAt(t,t.order);
        const rank=q=>profile===0?q.contact+q.eye*.3:profile===1?q.power+q.contact*.3:q.contact+q.power*.5;
        const options=t.bench.filter(q=>s.inning===9||pos==='指'||q.pos.includes(pos)).sort((a,b)=>rank(b)-rank(a));
        if(profile!==3&&options.length&&rank(options[0])>rank(b)+15)replacePlayer(s,t.order,options[0].id);
      }
      const offense=s.half==='home';
      const action=offense?(profile!==0&&profile!==3&&currentBatter(s).power>=75?'power':'contact'):
        profile===3?'normal':profile===0?'contact':profile===1?'strikeout':s.bases[0]&&s.outs<2?'low':'normal';
      step(s,action);
    }
    return s.done&&s.result==='win'?JSON.stringify(s.decisions.filter(d=>!d.text.startsWith('相手の継投'))):null;
  }
  function playableDailySeed(scenario,baseSeed) {
    let best=baseSeed,bestWins=-1;
    for(let i=0;i<256;i++){
      const candidate=(baseSeed+Math.imul(i,0x9e3779b9))>>>0||12345;
      const plans=new Set();
      for(let profile=0;profile<3;profile++){const plan=trialDaily(scenario,candidate,profile);if(plan)plans.add(plan);}
      const wins=plans.size;
      if(wins>bestWins){best=candidate;bestWins=wins;}
      if(wins>=2&&!trialDaily(scenario,candidate,3))return {seed:candidate,verifiedPlans:wins};
    }
    return {seed:best,verifiedPlans:bestWins};
  }
  function japanDate(now=new Date()) {return new Date(now.getTime()+9*3600000).toISOString().slice(0,10);}
  function dailySpec(date=japanDate()) {
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)throw new Error('Invalid date');
    let seed=2166136261;for(const c of 'bench-first-daily-02:'+date){seed^=c.charCodeAt(0);seed=Math.imul(seed,16777619)>>>0;}
    const keys=['advance','ace','last','miracle','chase','tie','lead'];
    const day=Math.floor(Date.parse(date+'T00:00:00Z')/86400000);
    const scenario=keys[day%keys.length];
    if(date>='2026-10-02'){
      const key=date+':'+BALANCE_REVISION;
      if(!dailySeeds.has(key))dailySeeds.set(key,playableDailySeed(scenario,seed||12345));
      return {date,scenario,...dailySeeds.get(key),balanceRevision:BALANCE_REVISION,code:'02-'+date.replace(/-/g,'')};
    }
    return {date,scenario,seed:seed||12345,code:'02-'+date.replace(/-/g,'')};
  }
  function createDailyGame(date=japanDate(),attemptId=String(Date.now())) {
    const d=dailySpec(date),s=createGame(d.scenario,d.seed);s.daily=d;s.id='daily-'+d.code+'-'+attemptId;return s;
  }
  function buntChance(s) {return canBunt(s)?clamp(.40+currentBatter(s).bunt*.005-(currentPitcher(s).stuff-70)*.001,.4,.88):null;}
  function canSqueeze(s) {return !s.done&&s.half==='home'&&s.outs<2&&!!s.bases[2];}
  function squeezeChance(s) {if(!canSqueeze(s))return null;const b=currentBatter(s),r=s.bases[2],p=currentPitcher(s),def=fieldDefense(fielding(s));return clamp(.23+b.bunt*.004+r.speed*.0026-p.stuff*.00065-def*.0011-(opponentType(s)==='defense'?.055:0),.22,.83);}
  function effectiveDefense(p,pos) {return pos==='指'?null:Math.round(p.defense*(p.pos.includes(pos)?1:.48));}
  function positionAt(t,index) {return (t.fieldPositions||positions)[index];}
  function fieldDefense(t) {return t.lineup.reduce((sum,p,i)=>sum+(effectiveDefense(p,positionAt(t,i))||0),0)/8;}
  function fatigue(p) { return clamp(p.pitches/p.stamina,0,2); }
  function catcherArm(t) {const i=t.lineup.findIndex((_,i)=>positionAt(t,i)==='捕'),c=t.lineup[i];return c?c.defense*(c.pos.includes('捕')?1:.4):0;}
  function probabilities(s, attack='contact', defend='normal',b=currentBatter(s),p=currentPitcher(s)) {
    const f=Math.max(0,fatigue(p)-.85),same=b.hand===p.hand;
    let hit=.240+(b.contact-65)*.0040-(p.stuff-75)*.0024-(p.control-70)*.0008+f*.10+(same?-.016:.010);
    let hr=.027+(b.power-60)*.00075-(p.stuff-75)*.0005-(p.control-70)*.0002+f*.015;
    let k=.225+(p.stuff-75)*.0028-(b.contact-65)*.0022+(same?.016:0)-f*.045;
    let bb=.073+(b.eye-60)*.001-(p.control-70)*.0018+f*.07;
    hr=clamp(hr,.006,.085);
    if(attack==='contact'){hit+=.018;hr*=.65;k-=.040;}
    if(attack==='power'){hit-=.024;hr*=1.80;k+=.055;}
    if(defend==='strikeout'){k+=.085+(p.stuff-75)*.0005;bb+=.015+(80-p.control)*.0006;hit-=.030;}
    if(defend==='contact'){k-=.035;bb-=.025;hit+=.010+Math.max(0,75-p.control)*.0004;}
    if(defend==='low'){hr*=.60;hit-=.010;bb+=.008+Math.max(0,75-p.control)*.0003;}
    if(s.defense==='in'){hit+=.032;}
    const error=clamp(.026+(65-fieldDefense(fielding(s)))*.00065,.006,.065);
    hit=clamp(hit,.12,.39);hr=clamp(hr,.001,Math.min(.10,hit*.5));k=clamp(k,.09,.42);bb=clamp(bb,.025,.18);
    const inPlayHit=hit-hr;
    const triple=inPlayHit*clamp(.009+b.speed*.0003,.01,.04),double=inPlayHit*clamp(.17+(b.power-50)*.002,.12,.27),single=inPlayHit-double-triple;
    const ground=.53+(defend==='low'?.10:defend==='contact'?.05:0);
    const rem=1-(single+double+triple+hr+k+bb+error);
    return {single,double,triple,hr,k,bb,error,ground:rem*ground,fly:rem*(1-ground)};
  }
  function cpuAttackChoice(s) {
    const b=currentBatter(s),gap=s.score.away-s.score.home,type=opponentType(s);
    if(type==='power'){
      // 強打者は積極的に振り、走者を置いた好機や終盤のビハインドでは強攻の範囲を広げる。
      const chance=s.bases.some(Boolean),trailing=gap<0;
      return b.power>=(chance?57:65)||(s.inning>=8&&trailing&&b.power>=53)?'power':'contact';
    }
    if(type==='defense'){
      // 守備型は出塁を優先するが、終盤に複数点を追うときは長打を狙う。
      return s.inning>=8&&gap<=-2&&b.power>=74?'power':'contact';
    }
    return b.power>=75&&gap<=0?'power':'contact';
  }
  // CPU独自の攻撃作戦。プレイヤーの投球方針とは分離する。
  function cpuTacticChoice(s) {
    const usual=cpuAttackChoice(s);
    if(s.half!=='away'||opponentType(s)!=='mobility')return usual;
    const gap=s.score.away-s.score.home,b=currentBatter(s);
    if(gap < -1||gap>1)return usual;
    const steal=stealInfo(s);
    if(steal&&s.outs<2&&steal.runner.speed>=78&&b.power<82&&
      steal.chance>=(steal.base===1?.70:s.outs===1?.71:.68))return 'steal';
    const next=batting(s).lineup[(batting(s).order+1)%9];
    if(s.outs===0&&canBunt(s)&&b.bunt>=72&&b.power<=68&&b.contact<80&&
      next.contact>=65&&buntChance(s)>=.70&&
      (!!s.bases[0]!==!!s.bases[1]))return 'bunt';
    return usual;
  }
  function matchupProbabilities(s,action,batter,pitcher) {
    const offense=s.half==='home';
    const attack=offense?action:cpuAttackChoice(s);
    const defend=offense?(s.bases[0]&&s.outs<2?'low':'normal'):action;
    return probabilities(s,attack,defend,batter,pitcher);
  }
  function finish(s) {s.done=true;s.result=s.score.home>s.score.away?'win':s.score.home<s.score.away?'loss':'draw';addLog(s,s.result==='win'?'試合終了。サンライズの勝利！':s.result==='loss'?'試合終了。惜しくも敗戦。':'試合終了。9回を終えて引き分け。','end');}
  function scoreRun(s,runner) {if(s.inning===9&&s.half==='home'&&s.score.home>s.score.away)return false;s.score[s.half]++;s.lines[s.half][s.inning-1]=(s.lines[s.half][s.inning-1]||0)+1;if(s.lastPlay&&runner)s.lastPlay.scored.push(runner.id);return true;}
  function advanceHit(s,n,b) {const next=[null,null,null];const arm=fieldDefense(fielding(s)),depth=s.lastPlay.depth;for(let i=2;i>=0;i--)if(s.bases[i]){let dest=i+n;const runner=s.bases[i],twoOut=s.outs===2?.15:0;if(n===2&&i===0)dest=random(s)<clamp(.12+runner.speed*.006+twoOut+depth*.14-arm*.0015,.08,.92)?3:2;if(n===1&&i===1)dest=random(s)<clamp(.14+runner.speed*.005+twoOut+depth*.12-arm*.001,.1,.9)?3:2;if(n===1&&i===0&&next[2]===null&&random(s)<clamp(.04+runner.speed*.0025+twoOut*.4+depth*.1-arm*.0008,.03,.55))dest=2;if(dest>=3)scoreRun(s,s.bases[i]);else next[dest]=s.bases[i];}next[n-1]=b;s.bases=next;}
  function tagUp(s) {if(s.outs>=3)return;const depth=s.lastPlay.depth,arm=fieldDefense(fielding(s));if(depth<.35)return;for(let i=2;i>=0;i--){const r=s.bases[i];if(!r||(i<2&&s.bases[i+1]))continue;const chance=clamp((i===2?.16:i===1?-.13:-.5)+r.speed*.004+depth*.48-arm*.0015,.01,.92);if(random(s)>=chance)continue;s.bases[i]=null;if(i===2){scoreRun(s,r);s.lastPlay.outcome='sac';}else{s.bases[i+1]=r;addLog(s,r.name+'、タッチアップで'+(i===1?'三':'二')+'塁へ。','run');}}}
  function walk(s,b) { if(s.bases[0]){if(s.bases[1]){if(s.bases[2])scoreRun(s,s.bases[2]);s.bases[2]=s.bases[1];}s.bases[1]=s.bases[0];}s.bases[0]=b; }
  function endPlay(s,completedPA) {if(s.lastPlay){s.lastPlay.afterBases=s.bases.map(p=>p?{id:p.id,name:p.name}:null);s.lastPlay.outsAfter=s.outs;s.lastPlay.runs=s.score[s.half]-s.lastPlay.scoreBefore;}if(completedPA)batting(s).order=(batting(s).order+1)%9;s.plays++;if(s.inning===9&&s.half==='home'&&s.score.home>s.score.away){finish(s);return;}if(s.outs>=3){s.outs=0;s.bases=[null,null,null];if(s.half==='away'){if(s.inning===9&&s.score.home>s.score.away){s.lines.home[8]='×';finish(s);return;}s.half='home';}else{if(s.inning===9){finish(s);return;}s.inning++;s.half='away';}s.lines[s.half][s.inning-1]=0;s.defense='normal';addLog(s,halfName(s)+'へ。'+(s.half==='home'?'サンライズの攻撃です。':'サンライズの守備です。'),'change');}prepareTurn(s);}
  function stealInfo(s, target, candidate) {
    let base=-1;
    if(s.bases[1]&&!s.bases[2])base=1;
    else if(s.bases[0]&&!s.bases[1])base=0;
    // 代走の試算では、指定した走者が実際に盗塁できる場合だけ比較する。
    if(base<0||(target&&target.id!==s.bases[base].id))return null;
    const runner=candidate??s.bases[base],p=currentPitcher(s);
    const chance=clamp(.46+runner.speed*.0042-catcherArm(fielding(s))*.0017-(p.hand==='左'?.035:0)-(base===1?.055:0),.22,.9);
    return {base,runner,chance};
  }
  function canBunt(s) {return s.outs<2&&!s.bases[2]&&!!(s.bases[0]||s.bases[1]);}
  function recordDecision(s,text) {s.decisions.push({half:halfName(s),text});addLog(s,text,'decision');}
  function reviewSituation(s) {const b=currentBatter(s),p=currentPitcher(s);return {inning:s.inning,half:s.half,outs:s.outs,score:{...s.score},bases:s.bases.map(r=>r?{id:r.id,name:r.name}:null),batter:{id:b.id,name:b.name},pitcher:{id:p.id,name:p.name,pitches:p.pitches},defense:s.defense};}
  function queueReview(s,text) {if(!s.review)s.review={version:1,legacy:true,items:[],pending:null};if(!s.review.pending||s.review.pending.play!==s.plays){s.review.pending={play:s.plays,before:reviewSituation(s),choices:[],cpuChanges:(s.turnChanges||[]).map(l=>l.text)};}s.review.pending.choices.push(text);}
  function completeReview(s) {const card=s.review?.pending,p=s.lastPlay;if(!card||!p)return;card.result={outcome:p.outcome,outs:p.outsAfter,bases:p.afterBases.map(r=>r?{...r}:null),score:{...s.score},runs:p.runs,batter:{...p.batter},pitcher:{...p.pitcher},finished:s.done,changedHalf:s.inning!==card.before.inning||s.half!==card.before.half};if(p.cpuAction)card.result.cpuAction=p.cpuAction;s.review.items.push(card);s.review.pending=null;}
  function swappedPositions(t,index,other) {
    const valid=i=>Number.isInteger(i)&&i>=0&&i<9&&positionAt(t,i)!=='指';
    if(index===other||!valid(index)||!valid(other))return null;
    const next=(t.fieldPositions||positions).slice();
    [next[index],next[other]]=[next[other],next[index]];
    return next;
  }

  // 試算は編成だけを複製する。交代履歴・乱数・試合進行には触れない。
  function defensePreview(s,change=null) {
    if(s.done||s.half!=='away')return null;
    const t=s.teams.home;
    let home=t;
    if(change){
      const {index,other,playerId}=change;
      if(playerId!==undefined){
        const incoming=t.bench.find(p=>p.id===playerId);
        if(!incoming||!Number.isInteger(index)||!t.lineup[index])return null;
        const lineup=t.lineup.slice();
        lineup[index]=incoming;
        home={...t,lineup};
      }else{
        const fieldPositions=swappedPositions(t,index,other);
        if(!fieldPositions)return null;
        home={...t,fieldPositions};
      }
    }
    const state={...s,teams:{...s.teams,home}};
    const mismatches=[];
    home.lineup.forEach((p,i)=>{
      const pos=positionAt(home,i);
      if(pos!=='指'&&!p.pos.includes(pos))mismatches.push(i);
    });
    return {defense:fieldDefense(home),error:probabilities(state).error,steal:stealInfo(state),mismatches};
  }

  function swapPositions(s,index,other) {
    if(s.done||s.half!=='away')return false;
    const t=s.teams.home,next=swappedPositions(t,index,other);
    if(!next)return false;
    const changes=[index,other].map(i=>t.lineup[i].name+'（'+positionAt(t,i)+' → '+next[i]+'）'+
      (t.lineup[i].pos.includes(next[i])?'':'※適性外'));
    t.fieldPositions=next;
    recordDecision(s,'守備位置変更：'+changes.join('、')+'。');
    return true;
  }

  function replacePlayer(s,index,id,mode='pinch') {if(s.done)return false;const t=s.teams.home;if(!Number.isInteger(index)||index<0||index>8)return false;if(mode==='pinch'&&(s.half!=='home'||index!==t.order))return false;if(mode==='defense'&&s.half!=='away')return false;const bi=t.bench.findIndex(p=>p.id===id);if(bi<0)return false;const old=t.lineup[index],incoming=t.bench[bi];if(mode==='runner'&&(s.half!=='home'||!s.bases.some(p=>p&&p.id===old.id)))return false;if(mode==='pinch')queueReview(s,'代打：'+old.name+' → '+incoming.name);t.lineup[index]=incoming;t.bench.splice(bi,1);t.removed.push(old);s.bases=s.bases.map(p=>p&&p.id===old.id?incoming:p);const label=mode==='runner'?'代走':mode==='defense'?'守備交代':'代打';recordDecision(s,label+'：'+old.name+' → '+incoming.name+'。'+(positionAt(t,index)!=='指'&&!incoming.pos.includes(positionAt(t,index))?'守備適性外のため守備力が低下。':'交代した選手は再出場できません。'));return true;}
  function changePitcher(s,team,index) {if(s.done||!['home','away'].includes(team))return false;const t=s.teams[team];if(t.usedPitchers.includes(index)||!t.pitchers[index])return false;if(team==='home')queueReview(s,'継投：'+t.pitchers[t.pitcherIndex].name+' → '+t.pitchers[index].name);t.pitcherIndex=index;t.usedPitchers.push(index);recordDecision(s,(team==='home'?'継投':'相手の継投')+'：'+t.pitchers[index].name+'。'+t.pitchers[index].trait+'。');return true;}
  function defensivePlan(t,protect=false) {const dh=t.lineup.findIndex((_,i)=>positionAt(t,i)==='指');const players=t.lineup.filter((_,i)=>i!==dh).concat(t.bench),active=new Set(t.lineup.map(p=>p.id));const slots=positions.filter(pos=>pos!=='指').sort((a,b)=>players.filter(p=>p.pos.includes(a)).length-players.filter(p=>p.pos.includes(b)).length);const memo=new Map();function assign(i,mask){if(i===8)return {value:0,picks:[]};const key=i+':'+mask;if(memo.has(key))return memo.get(key);let best=null;for(let j=0;j<players.length;j++){const p=players[j];if((mask&(1<<j))||!p.pos.includes(slots[i]))continue;const rest=assign(i+1,mask|(1<<j));if(!rest)continue;const existing=t.lineup.findIndex(x=>x.id===p.id);const value=rest.value+p.defense+(active.has(p.id)?(protect?28:10000):0)+(existing>=0&&positionAt(t,existing)===slots[i]?3:0);if(!best||value>best.value)best={value,picks:[{p,pos:slots[i]},...rest.picks]};}memo.set(key,best);return best;}const plan=assign(0,0);if(plan)plan.dh=dh;return plan;}
  function cpuDefense(s) {const t=s.teams.away,type=opponentType(s),lead=s.score.away-s.score.home;const protect=type==='defense'?(s.inning>=7&&lead>0||s.inning>=8&&lead===0):type==='power'?(s.inning>=9&&lead>0):(s.inning>=8&&lead>0);const plan=defensivePlan(t,protect);if(!plan)return;const chosen=new Set(plan.picks.map(x=>x.p.id));chosen.add(t.lineup[plan.dh].id);const incoming=plan.picks.filter(x=>!t.lineup.some(p=>p.id===x.p.id)).map(x=>x.p);const next=t.lineup.slice();for(let i=0;i<9;i++)if(!chosen.has(next[i].id)){const old=next[i],p=incoming.shift();next[i]=p;t.removed.push(old);t.bench=t.bench.filter(b=>b.id!==p.id);addLog(s,'相手の守備交代：'+old.name+' → '+p.name+'。','decision');}const fieldPositions=next.map((p,i)=>i===plan.dh?'指':plan.picks.find(x=>x.p.id===p.id).pos);for(let i=0;i<9;i++)if(t.lineup[i].id===next[i].id&&positionAt(t,i)!==fieldPositions[i])addLog(s,'相手の守備変更：'+next[i].name+'、'+positionAt(t,i)+' → '+fieldPositions[i]+'。','decision');t.lineup=next;t.fieldPositions=fieldPositions;}
  function cpuBefore(s) {const t=s.teams.away,runners=s.bases.filter(Boolean).length,gap=s.score.away-s.score.home,type=opponentType(s);if(s.half==='home'){cpuDefense(s);const p=currentPitcher(s),b=currentBatter(s),f=fatigue(p);const leverage=s.inning>=8&&Math.abs(gap)<=2;const options=t.pitchers.map((p,i)=>({p,i})).filter(x=>!t.usedPitchers.includes(x.i));const rate=x=>x.p.stuff+(type==='defense'?x.p.control*.8:type==='power'?x.p.control*.35:x.p.control*.55)+(x.p.hand===b.hand?(type==='defense'?18:14):0)+(leverage&&runners&&s.outs<2?x.p.stuff*(type==='defense'?.16:.12):0)+(s.inning===9&&gap>0&&gap<=3&&x.i===3?30:0)-(s.inning<9&&x.i===3?20:0);options.sort((a,b)=>rate(b)-rate(a));const closer=s.inning===9&&gap>0&&gap<=3&&!t.usedPitchers.includes(3);const tired=type==='defense'?(f>=.94||(leverage&&f>=.86&&runners>0&&s.outs<2)):type==='power'?(f>=1.12||(leverage&&f>=1.03&&runners>0&&s.outs<2)):(f>=1.03||(leverage&&f>=.95&&runners>0&&s.outs<2));const matchupFloor=type==='defense'?.52:.7,matchupGap=type==='defense'?9:type==='power'?26:18;const matchup=leverage&&runners>=2&&f>=matchupFloor&&options.length&&rate(options[0])>rate({p,i:t.pitcherIndex})+matchupGap;if(options.length&&(closer||tired||matchup))changePitcher(s,'away',options[0].i);}else{const b=currentBatter(s),p=currentPitcher(s),pos=positionAt(t,t.order);const urgent=s.inning>=8&&gap<=0,opportunity=runners>0&&Math.abs(gap)<=2;
      const powerChance=type==='power'&&s.inning>=7&&gap<=0&&runners>0;
      if(!urgent&&!(s.inning>=7&&opportunity)&&!powerChance)return;const protectedStarter=type==='power'?b.power>=82:type==='defense'?(b.contact>=68||b.power>=78):(b.contact>=70||b.power>=75);if(protectedStarter)return;const needPower=-gap>runners+1||s.outs===2;const rate=x=>type==='power'?x.contact*.45+x.power*1.05+x.eye*.12+(x.hand!==p.hand?8:0):type==='defense'?x.contact*1.05+x.power*.2+x.eye*.35+(x.hand!==p.hand?10:0):x.contact*(needPower?.65:1)+x.power*(needPower?.85:.35)+x.eye*(runners>0?.3:.15)+(x.hand!==p.hand?10:0)+(s.outs===0&&runners===1?x.bunt*.12:0);const options=t.bench.filter(candidate=>{if(gap>0&&s.inning>=8&&pos!=='指'){const maxDrop=type==='defense'?5:type==='power'?22:15;if(effectiveDefense(candidate,pos)<effectiveDefense(b,pos)-maxDrop)return false;}const trial={...t,lineup:t.lineup.map((x,i)=>i===t.order?candidate:x),bench:t.bench.filter(x=>x.id!==candidate.id)};return !!defensivePlan(trial);}).sort((a,b)=>rate(b)-rate(a));const threshold=type==='power'?(urgent?3:powerChance?8:14):type==='defense'?(urgent?14:28):(urgent?9:20);if(options.length&&rate(options[0])>rate(b)+threshold){const incoming=options[0];t.bench=t.bench.filter(x=>x.id!==incoming.id);t.removed.push(b);t.lineup[t.order]=incoming;addLog(s,'相手の代打：'+b.name+' → '+incoming.name+'。'+(pos!=='指'&&!incoming.pos.includes(pos)?'次の守備で配置を調整します。':''),'decision');}}}
  function prepareTurn(s) {if(s.done)return [];const key=[s.plays,s.inning,s.half,batting(s).order].join(':');if(s.preparedTurn===key)return [];const start=s.log.length;cpuBefore(s);s.preparedTurn=key;s.turnChanges=s.log.slice(start).filter(l=>l.kind==='decision');return s.turnChanges;}
  // An intentional walk never consumes a pitch or a random draw.
  function intentionalWalk(s) {
    if (s.done || s.half !== 'away' || s.outs >= 3) return {ok:false};
    const start=s.log.length, batter=currentBatter(s), pitcher=currentPitcher(s);
    const next=batting(s).lineup[(batting(s).order+1)%9];
    const beforeScore=s.score.away;
    s.lastPlay={half:s.half,inning:s.inning,batter:{id:batter.id,name:batter.name},
      pitcher:{id:pitcher.id,name:pitcher.name},
      beforeBases:s.bases.map(p=>p?{id:p.id,name:p.name}:null),
      outsBefore:s.outs,scoreBefore:beforeScore,scored:[],outIds:[],
      outcome:'intentional',direction:0};
    queueReview(s,'申告敬遠：'+batter.name+'との勝負を避ける。次打者 '+next.name+' と勝負する。');
    recordDecision(s,'申告敬遠：'+batter.name+'を歩かせ、次打者との勝負を選択。');
    walk(s,batter);
    s.stats.away.bb++;
    addLog(s,batter.name+'を申告敬遠。投球せず、一塁へ。','walk');
    if(s.score.away>beforeScore){
      addLog(s,'押し出しで'+(s.score.away-beforeScore)+'点。サンライズ '+s.score.home+' − '+s.score.away+' ブルーウェーブ。','score');
    }
    endPlay(s,true);
    completeReview(s);
    return {ok:true,events:s.log.slice(start),runs:s.lastPlay.runs,play:s.lastPlay};
  }
  function step(s,action='contact') {if(s.done)return {ok:false};if(action==='intentional')return intentionalWalk(s);const offense=s.half==='home';const valid=offense?['contact','power','bunt','squeeze','steal']:['normal','strikeout','contact','low'];if(!valid.includes(action)||(action==='bunt'&&!canBunt(s))||(action==='squeeze'&&!canSqueeze(s))||(action==='steal'&&!stealInfo(s)))return {ok:false};const start=s.log.length,oldScore=s.score[s.half];let attack=offense?action:cpuTacticChoice(s);const defend=offense?(s.bases[0]&&s.outs<2?'low':'normal'):action;const p=currentPitcher(s),b=currentBatter(s),st=s.stats[s.half];const probs=matchupProbabilities(s,action);s.lastPlay={half:s.half,inning:s.inning,batter:{id:b.id,name:b.name},pitcher:{id:p.id,name:p.name},beforeBases:s.bases.map(p=>p?{id:p.id,name:p.name}:null),outsBefore:s.outs,scoreBefore:s.score[s.half],scored:[],outIds:[],outcome:'',direction:(s.plays%3)-1};if(!offense&&(attack==='steal'||attack==='bunt')){s.lastPlay.cpuAction=attack;addLog(s,'相手CPUが'+(attack==='steal'?'盗塁':'送りバント')+'を選択。','cpu');}const labels={contact:offense?'ミート重視':'打たせて取る',power:'長打狙い',bunt:'送りバント',squeeze:'スクイズ',steal:'盗塁',normal:'バランス',strikeout:'三振を狙う',low:'低めで勝負'};queueReview(s,labels[action]+'：'+(offense?b.name:p.name));s.decisions.push({half:halfName(s),text:labels[action]+'：'+(offense?b.name:p.name)});if(action==='squeeze'){
      const third=s.bases[2], first=s.bases[0], second=s.bases[1];
      if(!st.squeeze)st.squeeze={attempts:0,success:0,fail:0};
      st.squeeze.attempts++;
      p.pitches+=1+Math.floor(random(s)*2);
      const success=random(s)<squeezeChance(s);
      let completedPA=true;
      if(success){
        st.squeeze.success++;
        s.lastPlay.outcome='squeeze';
        s.lastPlay.outIds.push(b.id);
        s.outs++;
        s.bases=[null,first,second];
        scoreRun(s,third);
        addLog(s,b.name+'、スクイズ成功！'+third.name+'が生還。','squeeze');
        addLog(s,'1点が入りました。サンライズ '+s.score.home+' − '+s.score.away+' ブルーウェーブ。','score');
      }else{
        st.squeeze.fail++;
        const failure=random(s);
        if(failure<.35){
          s.lastPlay.outcome='squeezeHomeOut';
          s.lastPlay.outIds.push(third.id);
          s.outs++;
          s.bases=[b,first,second];
          addLog(s,third.name+'、スクイズで本塁を狙うもアウト。打者走者は一塁へ。','out');
        }else if(failure<.7){
          s.lastPlay.outcome='squeezeMiss';
          s.lastPlay.outIds.push(third.id);
          s.outs++;
          s.bases[2]=null;
          completedPA=false;
          addLog(s,b.name+'がスクイズを空振り。'+third.name+'が本塁でアウト。打席は続く。','out');
        }else if(failure<.85){
          s.lastPlay.outcome='squeezeFoul';
          s.lastPlay.outIds.push(b.id);
          s.outs++;
          addLog(s,b.name+'、2ストライクからスクイズがファウルとなり三振。走者は動けず。','out');
        }else{
          s.lastPlay.outcome='squeezeBuntOut';
          s.lastPlay.outIds.push(b.id);
          s.outs++;
          addLog(s,b.name+'、スクイズ失敗。打者アウト、三塁走者は残塁。','out');
        }
      }
      endPlay(s,completedPA);
      completeReview(s);
      return {ok:true,events:s.log.slice(start),runs:s.lastPlay.runs,play:s.lastPlay};
    }if(attack==='steal'){const info=stealInfo(s);p.pitches++;if(random(s)<info.chance){s.lastPlay.outcome='steal';s.bases[info.base+1]=info.runner;s.bases[info.base]=null;addLog(s,info.runner.name+'、'+(info.base===0?'二':'三')+'盗成功！','steal');}else{s.lastPlay.outcome='caught';s.lastPlay.outIds.push(info.runner.id);s.bases[info.base]=null;s.outs++;addLog(s,info.runner.name+'、盗塁失敗。アウト。','out');}endPlay(s,false);completeReview(s);return {ok:true,events:s.log.slice(start),play:s.lastPlay};}p.pitches+=3+Math.floor(random(s)*4)+(defend==='strikeout'?1:0);if(attack==='bunt'){const chance=buntChance(s);s.lastPlay.outIds.push(b.id);if(random(s)<chance){s.lastPlay.outcome='bunt';if(s.bases[1])s.bases[2]=s.bases[1];s.bases[1]=s.bases[0];s.bases[0]=null;s.outs++;addLog(s,b.name+'、送りバント成功。走者が進塁。','bunt');}else{s.lastPlay.outcome='buntOut';s.outs++;addLog(s,b.name+'、バント失敗。走者は進めず。','out');}}else{let roll=random(s),outcome='fly';for(const [key,v] of Object.entries(probs)){roll-=v;if(roll<0){outcome=key;break;}}s.lastPlay.outcome=outcome;if(['single','double','triple','error','fly'].includes(outcome))s.lastPlay.depth=clamp(random(s)*.85+b.power*.0015,0,1);const before=s.score[s.half];if(outcome==='bb'){walk(s,b);st.bb++;addLog(s,b.name+'、フォアボール。','walk');}else if(outcome==='hr'){const runs=1+s.bases.filter(Boolean).length;s.lastPlay.scored=s.bases.filter(Boolean).map(p=>p.id).concat(b.id);s.score[s.half]+=runs;s.lines[s.half][s.inning-1]+=runs;s.bases=[null,null,null];st.h++;st.hr++;addLog(s,b.name+'、'+(runs===1?'ソロ':runs===4?'満塁':runs+'ラン')+'ホームラン！','hr');}else if(['single','double','triple','error'].includes(outcome)){advanceHit(s,outcome==='double'?2:outcome==='triple'?3:1,b);if(outcome!=='error')st.h++;addLog(s,b.name+'、'+({single:'ヒット！',double:'二塁打！',triple:'三塁打！',error:'相手のエラーで出塁。'}[outcome]),outcome==='error'?'error':'hit');}else if(outcome==='k'){s.lastPlay.outIds.push(b.id);s.outs++;st.k++;addLog(s,b.name+'、空振り三振。','out');}else if(outcome==='ground'){const dpChance=clamp(.47-b.speed*.0025,.14,.43);if(s.bases[0]&&s.outs<2&&random(s)<dpChance){s.lastPlay.outcome='dp';s.lastPlay.outIds.push(s.bases[0].id,b.id);s.bases[0]=null;s.outs+=2;addLog(s,b.name+'、ゴロ併殺。ダブルプレー。','out');}else{const hadFirst=!!s.bases[0];s.outs++;s.lastPlay.outIds.push(b.id);if(s.outs<3&&s.bases[2]&&s.defense!=='in'&&!hadFirst&&random(s)<.55){scoreRun(s,s.bases[2]);s.bases[2]=null;addLog(s,b.name+'、内野ゴロの間に三塁走者が生還。','ground');}else addLog(s,b.name+'、内野ゴロ。走者は進めず。','out');}}else{s.outs++;s.lastPlay.outIds.push(b.id);tagUp(s);if(s.lastPlay.outcome==='sac')addLog(s,b.name+'、犠牲フライ！','sac');else addLog(s,b.name+'、フライアウト。','out');}if(s.score[s.half]>before)addLog(s,(s.score[s.half]-before)+'点が入りました。サンライズ '+s.score.home+' − '+s.score.away+' ブルーウェーブ。','score');}endPlay(s,true);completeReview(s);return {ok:true,events:s.log.slice(start),runs:s.lastPlay.runs,play:s.lastPlay};}
  function setDefense(s,value) {if(s.done||s.half!=='away'||!['normal','in'].includes(value))return false;s.defense=value;recordDecision(s,'守備位置：'+(value==='in'?'前進守備。内野ゴロでの本塁生還を防ぐ代わりに、安打が増えます。':'定位置に戻します。'));return true;}
  return { VERSION,BALANCE_REVISION,opponentTypes,opponentType,opponentInfo,positions,positionAt,scenarios,createGame,createDailyGame,dailySpec,japanDate,buntChance,effectiveDefense,prepareTurn,step,replacePlayer,defensePreview,swapPositions,changePitcher,setDefense,batting,fielding,currentBatter,currentPitcher,fieldDefense,fatigue,stealInfo,canBunt,canSqueeze,squeezeChance,halfName,probabilities,matchupProbabilities,cpuTacticChoice };
});
