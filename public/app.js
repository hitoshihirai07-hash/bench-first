(function () {
  'use strict';
  const G=window.BenchGame,S=window.BenchSharing,T=window.BenchStats,R=window.BenchReplay,C=window.BenchCustom,$=id=>document.getElementById(id);
  const GAME_KEY='bench-first-game-v1',HISTORY_KEY='bench-first-history-v1',PREF_KEY='bench-first-prefs-v2';
  let game,tab='tactics',selected='contact',busy=false,benchMode='pinch',benchTarget=7,storageOK=true,toastTimer,lineupTeam='home';
  let animationSpeed='normal',imageURL=null,imageJob=0;
  let activeGame=false,hasSavedGame=false;
  let selectedOpponent='balanced',teamFeatureOpen=false;
  let lastBannerPlayKey=null;
  const mobileMedia=window.matchMedia('(max-width:720px)'),commandPanel=document.querySelector('.command-panel'),commandDialog=$('command-dialog');
  let commandDraft=null,pendingDefense=null;
  const icons={
    contact:'<path d="m6 20 11-13 3 3L8 22zM17 7l2-3 3 3-2 3M5 22l-2-2"/>',
    power:'<path d="m3 21 11-11 4 4L7 23zM14 10l4-7 5 5-5 6M4 6l2-3m1 5 3-1m9 12 2 2"/>',
    bunt:'<path d="m4 16 16-6 2 4-17 4z"/><circle cx="7" cy="6" r="2"/>',
    squeeze:'<path d="m4 16 16-6 2 4-17 4z"/><path d="M4 22l5-5m10 0 4 5"/>',
    steal:'<circle cx="15" cy="4" r="2"/><path d="m8 11 5-4 4 5 5 1m-9-6-2 9-6 5m6-5 6 2 1 5M3 9h4M1 13h5"/>',
    normal:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18"/>',
    strikeout:'<path d="M6 3v18M20 3 6 14m6-6 9 13"/>',
    low:'<path d="M4 4h16v16H4zM7 15h10m-5-8v8m-3-3 3 3 3-3"/>',
    intentional:'<path d="M4 7h18M7 4l-3 3 3 3M4 19h18m-3-3 3 3-3 3"/>'
  };
  function icon(key){return '<svg viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[key]||icons.normal)+'</svg>';}
  function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function read(key,fallback){try{const v=localStorage.getItem(key);return v?JSON.parse(v):fallback;}catch{storageOK=false;return fallback;}}
  function save(){try{localStorage.setItem(GAME_KEY,JSON.stringify(game));}catch{storageOK=false;}$('save-status').textContent=storageOK?'この端末に自動保存':'この環境では保存できません（プレーは可能）';}
  function loadGame(){const s=read(GAME_KEY,null);try{
    if(s&&[1,G.VERSION].includes(s.version)&&(G.scenarios[s.scenario]||(s.scenario==='custom'&&s.customSpec&&JSON.stringify(C.normalize(s.customSpec))===JSON.stringify(s.customSpec)))&&(s.opponent===undefined||Object.prototype.hasOwnProperty.call(G.opponentTypes,s.opponent))&&(!s.daily||G.opponentType(s)==='balanced')&&s.inning>=7&&s.inning<=9&&['home','away'].includes(s.half)&&s.outs>=0&&s.outs<3&&s.bases.length===3&&Array.isArray(s.log)&&Array.isArray(s.decisions)&&Number.isFinite(s.rng)&&['home','away'].every(k=>Number.isFinite(s.score[k])&&s.lines[k].length===9&&s.teams[k].lineup.length===9&&s.teams[k].pitchers[s.teams[k].pitcherIndex]&&Array.isArray(s.teams[k].bench))){G.currentBatter(s);G.currentPitcher(s);s.version=G.VERSION;s.opponent=G.opponentType(s);hasSavedGame=true;return s;}
    }catch{}return G.createGame();}
  function history(){const h=read(HISTORY_KEY,[]);return Array.isArray(h)?h.filter(x=>x&&['win','loss','draw'].includes(x.result)).slice(-100):[];}
  function remember(){const h=history();if(h.some(x=>x.id===game.id))return;h.push({id:game.id,result:game.result,home:game.score.home,away:game.score.away,scenario:game.scenario,customSpec:game.customSpec||null,opponent:G.opponentType(game),date:new Date().toISOString(),daily:game.daily||null,squeeze:game.stats.home.squeeze||{attempts:0,success:0,fail:0},balanceRevision:game.balanceRevision||null});try{localStorage.setItem(HISTORY_KEY,JSON.stringify(h.slice(-100)));}catch{storageOK=false;}}
  function statsData(){return T.summarize(history(),G.scenarios,G.BALANCE_REVISION);}
  function customStats(spec=null){const key=spec?JSON.stringify(spec):null;const rows=history().filter(x=>x.scenario==='custom'&&x.balanceRevision===G.BALANCE_REVISION&&(!key||JSON.stringify(x.customSpec)===key));return {win:rows.filter(x=>x.result==='win').length,loss:rows.filter(x=>x.result==='loss').length,draw:rows.filter(x=>x.result==='draw').length,total:rows.length};}
  function sceneName(key){return key==='custom'?'自由シナリオ':G.scenarios[key].name;}

  function sceneStats(data,key,opponent){const item=data.byScenario[key];return opponent==='all'?item.all:item.opponents[opponent]||item.all;}
  function showStats(focus='',preferred='all'){
    if(busy)return;
    const data=statsData(),start=['all',...Object.keys(G.opponentTypes)].includes(preferred)?preferred:'all';
    openDialog(dialogHead('シナリオ別戦績')+'<p class="dialog-text">この端末の直近100試合から集計しています。自由挑戦と共通のお題は別集計です。</p>'+
      '<label class="link-label" for="stats-opponent">相手CPU</label><select id="stats-opponent" class="link-select"><option value="all">全タイプ</option>'+
      Object.entries(G.opponentTypes).map(([key,o])=>'<option value="'+key+'">'+esc(o.name)+'</option>').join('')+'</select>'+
      '<p id="stats-summary" class="record-totals" aria-live="polite"></p><p class="record-caption">スクイズ：'+data.squeeze.success+'回成功／'+data.squeeze.attempts+'回選択（失敗'+data.squeeze.fail+'回）</p><div id="stats-list" class="stats-list" aria-live="polite"></div>'+
      '<p class="record-caption">今日の共通のお題（現行版）：'+T.display(data.daily)+'／'+data.daily.total+'試合</p>'+
      '<p class="record-caption">自由シナリオ（現行版）：'+T.display(customStats())+'／'+customStats().total+'試合</p>'+
      (data.previousRevision?'<p class="record-caption">以前のバランス版 '+data.previousRevision+'試合は、条件が異なるため集計から除外しています。</p>':'')+
      '<p class="record-caption">この端末内の記録です。別端末とは同期されず、ブラウザデータの削除で消えます。</p>'+
      '<div class="dialog-actions"><button id="stats-choose" class="primary">場面を選ぶ</button><button id="stats-close" class="small-button">閉じる</button></div>');
    $('stats-opponent').value=start;
    function renderStats(){
      const opponent=$('stats-opponent').value,totals={win:0,loss:0,draw:0,total:0};
      $('stats-list').innerHTML=Object.entries(G.scenarios).map(([key,sc])=>{
        const result=sceneStats(data,key,opponent);
        for(const field of ['win','loss','draw','total'])totals[field]+=result[field];
        return '<div class="stats-row'+(focus===key?' stats-focus':'')+'"><span><strong>'+esc(sc.name)+'</strong><small>難易度 '+sc.difficulty+'／5</small></span><span class="stats-numbers"><strong>'+T.display(result)+'</strong><small>'+result.total+'試合</small></span></div>';
      }).join('');
      $('stats-summary').textContent='自由挑戦：'+T.display(totals)+'（'+totals.total+'試合）';
    }
    $('stats-opponent').onchange=renderStats;
    $('stats-choose').onclick=showSetup;
    $('stats-close').onclick=()=>$('dialog').close();
    renderStats();
  }
  function baseText(){return game.bases.some(Boolean)?game.bases.map((p,i)=>p?['一','二','三'][i]:'').join('')+'塁':'走者なし';}
  function fatigueText(p){const f=G.fatigue(p);return f>=1?'疲労 大':f>=.8?'疲労 やや大':f>=.55?'疲労 中':'疲労 小';}
  function resultTitle(){return game.result==='win'?'采配が、勝利につながった。':game.result==='loss'?'次の一手で、取り返そう。':'最後まで、譲らない戦い。';}
  function renderScore(){
    $('scoreboard').innerHTML='<div class="team"><div class="team-symbol" aria-hidden="true">S</div><div><h2>サンライズ</h2><small>あなたのチーム · 後攻</small></div></div><div class="score-center"><div class="score-number" aria-label="サンライズ '+game.score.home+'点、ブルーウェーブ '+game.score.away+'点"><b>'+game.score.home+'</b><i>−</i><b>'+game.score.away+'</b></div><div class="score-detail"><div class="inning">'+(game.done?'試合終了':G.halfName(game))+'</div><div class="outs">'+(game.done?'9回終了':game.outs+'アウト '+[0,1].map(i=>'<span class="out-dot '+(i<game.outs?'on':'')+'"></span>').join(''))+'</div></div><div class="bases-mini" aria-hidden="true">'+game.bases.map(p=>'<span class="'+(p?'on':'')+'"></span>').join('')+'</div></div><div class="team away"><div><h2>ブルーウェーブ</h2><small>CPU · 先攻</small><button type="button" id="team-feature-toggle" class="team-feature-toggle" aria-controls="team-feature-panel" aria-expanded="'+teamFeatureOpen+'" aria-label="相手チーム '+esc(G.opponentInfo(game).name)+' の特徴を表示">'+esc(G.opponentInfo(game).name)+' <span aria-hidden="true">'+(teamFeatureOpen?'▲':'▼')+'</span></button></div><div class="team-symbol" aria-hidden="true">W</div></div>';

    renderTeamFeature();
  }
  function renderTeamFeature(){
    const score=$('scoreboard'),info=G.opponentInfo(game);
    let panel=$('team-feature-panel');
    if(!panel){
      panel=document.createElement('section');
      panel.id='team-feature-panel';
      panel.className='team-feature-panel';
      panel.setAttribute('aria-label','相手チームの特徴');
      score.insertAdjacentElement('afterend',panel);
    }
    panel.hidden=!teamFeatureOpen;
    panel.innerHTML='<strong>ブルーウェーブ · '+esc(info.name)+'</strong><dl>'+
      '<div><dt>強み</dt><dd>'+esc(info.strength)+'</dd></div>'+
      '<div><dt>弱み</dt><dd>'+esc(info.weakness)+'</dd></div>'+
      '<div><dt>戦い方のヒント</dt><dd>'+esc(info.tip)+'</dd></div></dl>';
    const toggle=$('team-feature-toggle');
    toggle.onclick=()=>{
      teamFeatureOpen=!teamFeatureOpen;
      panel.hidden=!teamFeatureOpen;
      toggle.setAttribute('aria-expanded',String(teamFeatureOpen));
      toggle.querySelector('[aria-hidden]').textContent=teamFeatureOpen?'▲':'▼';
    };
  }
  function playerButton(p,extra=''){return '<button class="player-link '+extra+'" data-player="'+p.id+'" aria-label="'+esc(p.name)+'の能力">'+esc(p.name)+'</button>';}
  function bindPlayerDetails(){document.querySelectorAll('[data-player]').forEach(el=>el.onclick=()=>{if(!busy)showPlayer(el.dataset.player);});}
  function findPlayer(id){for(const t of Object.values(game.teams)){const p=[...t.lineup,...t.bench,...t.removed,...t.pitchers].find(p=>p.id===id);if(p)return p;}return null;}
  function showPlayer(id){
    const p=findPlayer(id);if(!p)return;
    const pitching=p.stuff!==undefined;
    const rows=pitching?[['球威',p.stuff],['制球',p.control],['スタミナ目安',p.stamina+'球'],['現在の球数',p.pitches+'球'],['疲労',fatigueText(p)]]:[['ミート',p.contact],['長打',p.power],['走力',p.speed],['守備',p.defense],['選球眼',p.eye],['バント',p.bunt]];
    openDialog(dialogHead(p.name)+'<p class="dialog-text">'+p.hand+(pitching?'投げ':'打ち · 守備適性 '+p.pos.join('・'))+' / '+p.trait+'</p><table class="ability-table"><tbody>'+rows.map(([label,value])=>'<tr><th>'+label+'</th><td>'+value+'</td></tr>').join('')+'</tbody></table><p class="dialog-text">'+(pitching?'球威は三振や被安打、制球は四球に影響します。球数がスタミナ目安に近づくほど疲労が増え、打たれやすくなります。':'能力は100段階。選球眼が高いと四球を選びやすく、バント能力が高いと送りバントの成功率が上がります。守備適性外の位置では守備力が下がります。')+'</p>');
  }
  function pinchHitComparison(current,candidate){
    const cell=(action,batter)=>{
      const p=G.matchupProbabilities(game,action,batter);
      const hit=p.single+p.double+p.triple+p.hr;
      return '<td>安打 '+(hit*100).toFixed(1)+'%<br>本塁打 '+(p.hr*100).toFixed(1)+'%</td>';
    };
    const rows=[['contact','ミート重視'],['power','長打狙い']].map(([action,label])=>
      '<tr><th scope="row">'+label+'</th>'+cell(action,current)+cell(action,candidate)+'</tr>'
    ).join('');
    return '<table class="comparison"><caption>対 '+esc(G.currentPitcher(game).name)+' · この打席の目安</caption>'+
      '<thead><tr><th scope="col">作戦</th><th scope="col">現在の打者<br>'+esc(current.name)+'</th>'+
      '<th scope="col">代打候補<br>'+esc(candidate.name)+'</th></tr></thead><tbody>'+rows+'</tbody></table>'+
      '<p class="record-caption">安打の確率には本塁打を含みます。</p>';
  }
  const pitchingPlans=[
    ['normal','バランス','投手の持ち味で勝負する。','四球と長打のリスクを均衡。',true],
    ['strikeout','三振を狙う','走者を動かさずに抑える。','三振増。四球・球数も増。',true],
    ['contact','打たせて取る','四球を減らし、守備に託す。','安打のリスクは上がる。',true],
    ['low','低めで勝負','長打を抑えてゴロを狙う。','本塁打減。四球は増える。',true]
  ];
  function pitcherOdds(state,action,current,candidate){
    const batter=G.currentBatter(state);
    const odds=pitcher=>{
      const p=G.matchupProbabilities(state,action,batter,pitcher);
      return [p.single+p.double+p.triple+p.hr,p.k,p.bb].map(v=>(v*100).toFixed(1));
    };
    const before=odds(current),after=odds(candidate);
    return ['被安打','奪三振','四球'].map((label,i)=>{
      const diff=Number(after[i])-Number(before[i]);
      const favorable=i===1?diff>0:diff<0;
      const arrow=diff>0?'↑':diff<0?'↓':'→';
      const tone=diff===0?'':favorable?'odds-better':'odds-worse';
      return '<tr><th scope="row">'+label+'</th><td>'+before[i]+'%</td><td class="'+tone+'">'+
        '<span aria-hidden="true">'+arrow+'</span> '+after[i]+'%</td></tr>';
    }).join('');
  }
  function showPitcherComparison(index){
    const home=game.teams.home,current=G.currentPitcher(game),candidate=home.pitchers[index];
    if(game.done||game.half!=='away'||!candidate||home.usedPitchers.includes(index))return;
    // Keep the mobile command dialog underneath so cancel also preserves its draft.
    const state={...game,defense:pendingDefense||game.defense},batter=G.currentBatter(state);
    const context=G.halfName(state)+'　'+state.outs+'死'+baseText()+'　サンライズ '+state.score.home+' − '+state.score.away+' ブルーウェーブ';
    const heading=(label,p)=>'<th scope="col">'+label+'<br><strong>'+esc(p.name)+'</strong>（'+esc(p.hand)+'）</th>';
    const options=pitchingPlans.map(([key,name])=>'<option value="'+key+'">'+name+'</option>').join('');
    openDialog('<div class="pitcher-preview">'+dialogHead('投手を交代しますか？')+
      '<div class="pitcher-body"><p class="pitcher-context">'+context+'</p>'+
      '<div class="pitcher-batter"><strong>対 '+(G.batting(state).order+1)+'番 '+esc(batter.name)+'（'+esc(batter.hand)+'打ち）</strong>'+
      '<span>ミート '+batter.contact+' ／ 長打 '+batter.power+'</span></div>'+
      '<div class="pitcher-controls"><label>投球方針（試算用）<select id="pitcher-plan">'+options+'</select></label>'+
      '<span>守備位置　'+(state.defense==='in'?'前進守備':'定位置')+'</span></div>'+
      '<div aria-live="polite" aria-atomic="true"><table class="comparison pitcher-odds"><caption>この打席の対戦確率</caption>'+
      '<thead><tr><th scope="col">項目</th>'+heading('続投',current)+heading('交代候補',candidate)+'</tr></thead>'+
      '<tbody id="pitcher-odds"></tbody></table></div>'+
      '<p class="pitcher-note">通常の打撃を想定した目安です。被安打には本塁打を含みます。試算した方針は采配に反映されません。</p>'+
      '<details class="pitcher-abilities"'+(mobileMedia.matches?'':' open')+'><summary>投手能力の比較</summary>'+
      comparison(current,candidate,null,true)+'</details></div>'+
      '<div class="pitcher-footer"><p>'+esc(candidate.name)+'に交代すると、'+esc(current.name)+'は再登板できません。</p>'+
      '<div class="dialog-actions"><button id="cancel" class="small-button">戻る</button>'+
      '<button id="confirm" class="primary">交代する</button></div></div></div>');
    const plan=$('pitcher-plan');
    plan.value=pitchingPlans.some(([key])=>key===selected)?selected:'normal';
    const refresh=()=>{$('pitcher-odds').innerHTML=pitcherOdds(state,plan.value,current,candidate);};
    plan.onchange=refresh;
    refresh();
    $('cancel').onclick=()=>$('dialog').close();
    $('confirm').onclick=()=>{
      if(!G.changePitcher(game,'home',index))return;
      $('dialog').close();
      if(commandDialog.open)closeCommand();
      save();render();toast('投手を交代しました。采配を選んで進めましょう。');
    };
  }
  const stealLabel=info=>(info.base===0?'二':'三')+'盗成功目安';
  const stealPercent=info=>Math.round(info.chance*100);
  function changeText(delta,unit='',lowerBetter=false){
    if(delta===null)return '—';
    const effect=lowerBetter?-delta:delta;
    const style=effect>0?'delta-up':effect<0?'delta-down':'';
    const sign=delta>0?'＋':delta<0?'−':'±';
    return '<span class="'+style+'">'+sign+Math.abs(delta)+unit+'</span>';
  }
  function runnerOdds(info,candidate){
    const before=stealPercent(info);
    const after=stealPercent(G.stealInfo(game,info.runner,candidate));
    return {before,after,change:changeText(after-before,'pt')};
  }
  const cannotSteal='現在、この走者は盗塁できません。';
  function runnerComparison(info,candidate){
    if(!info)return '<p class="runner-summary">'+cannotSteal+'</p>';
    const {before,after,change}=runnerOdds(info,candidate);
    const current=info.runner;
    return '<table class="comparison runner-odds"><caption>対 '+esc(G.currentPitcher(game).name)+' · '+stealLabel(info)+'</caption>'+
      '<thead><tr><th scope="col">項目</th><th scope="col">現在の走者<br>'+esc(current.name)+'</th>'+
      '<th scope="col">代走候補<br>'+esc(candidate.name)+'</th><th scope="col">変化</th></tr></thead>'+
      '<tbody><tr><th scope="row">'+(info.base===0?'二盗':'三盗')+'</th><td>'+before+'%</td><td>'+after+'%</td><td>'+change+'</td></tr>'+
      '<tr><th scope="row">走力</th><td>'+current.speed+'</td><td>'+candidate.speed+'</td><td>'+changeText(candidate.speed-current.speed)+'</td></tr></tbody></table>'+
      '<p class="runner-note">成功目安は走力、投手の利き腕、捕手の守備力、狙う塁で変わります。代走を出した後に、盗塁するかを選べます。</p>';
  }
  function comparison(old,p,pos,pitching=false,speedShown=false){
    const rows=pitching?[['球威',old.stuff,p.stuff],['制球',old.control,p.control],['スタミナ目安（球）',old.stamina,p.stamina],['現在の球数',old.pitches,p.pitches],['疲労',fatigueText(old),fatigueText(p)]]:[
      ['ミート',old.contact,p.contact],['長打',old.power,p.power],...(speedShown?[]:[['走力',old.speed,p.speed]]),
      ['選球眼',old.eye,p.eye],['バント',old.bunt,p.bunt],['守備の基礎値',old.defense,p.defense],
      ['配置先（'+pos+'）の守備',G.effectiveDefense(old,pos)??'守備なし',G.effectiveDefense(p,pos)??'守備なし']
    ];
    return '<table class="comparison"><caption>交代前後の比較</caption><thead><tr><th>能力</th><th>'+esc(old.name)+'</th><th>'+esc(p.name)+'</th><th>変化</th></tr></thead><tbody>'+rows.map(([label,a,b])=>{
      const delta=typeof a==='number'&&typeof b==='number'?b-a:null;
      return '<tr><th>'+label+'</th><td>'+a+'</td><td>'+b+'</td><td>'+changeText(delta)+'</td></tr>';
    }).join('')+'</tbody></table>'+(pitching?'<p class="record-caption">数値の増減を表示しています。球数は少ないほど疲労に余裕があります。</p>':'');
  }
  function renderField(){
    const coords=[[84.5,52.4],[50,38.2],[15.4,52.4]];
    $('field-state').innerHTML='<div class="field-tag">'+(game.done?'試合終了':G.halfName(game)+' · '+game.outs+'アウト · '+baseText())+'</div>'+game.bases.map((p,i)=>'<div class="base-marker '+(p?'':'empty')+'" style="left:'+coords[i][0]+'%;top:'+coords[i][1]+'%" aria-label="'+['一','二','三'][i]+'塁 '+(p?esc(p.name):'走者なし')+'">'+(p?'●<span class="runner-name">'+esc(p.name.split(' ')[0])+'</span>':'')+'</div>').join('')+'<div class="mound-label '+(game.half==='away'?'home-pitcher':'')+'">'+esc(G.currentPitcher(game).name.split(' ')[0])+'</div>';
    const b=G.currentBatter(game),p=G.currentPitcher(game);
    $('matchup').innerHTML='<div class="player-card"><div class="player-role">打者 · '+(G.batting(game).order+1)+'番</div><div class="player-name">'+playerButton(b)+' <small>'+b.hand+'打ち</small></div><p class="player-trait">'+b.trait+'</p><div class="mini-stats">ミート <b>'+b.contact+'</b> 長打 <b>'+b.power+'</b> 走力 <b>'+b.speed+'</b></div></div><div class="vs">対</div><div class="player-card"><div class="player-role pitcher">投手 · '+p.hand+'投げ</div><div class="player-name">'+playerButton(p)+' <small>'+p.pitches+'球</small></div><p class="player-trait">'+p.trait+'</p><div class="mini-stats">球威 <b>'+p.stuff+'</b> 制球 <b>'+p.control+'</b> <span class="'+(G.fatigue(p)>=.8?'warning':'')+'">'+fatigueText(p)+'</span></div><div class="fatigue-bar '+(G.fatigue(p)>=.8?'high':'')+'"><span style="width:'+Math.min(100,p.pitches/p.stamina*100)+'%"></span></div></div>';
    const t=G.batting(game);
    $('upcoming').innerHTML=game.done?'<p class="record-caption">試合終了。「記録」から試合を振り返れます。</p>':'<div class="upcoming-title">次の3打者 <small>'+t.name+'</small></div><div class="upcoming-list">'+[1,2,3].map(n=>{const i=(t.order+n)%9,p=t.lineup[i];return '<div class="next-batter"><small>'+(i+1)+'番 · '+p.hand+'打</small>'+playerButton(p)+'<span>'+p.trait+'</span></div>';}).join('')+'</div>';
  }
  function renderLineup(){
    const t=game.teams[lineupTeam];
    $('panel').innerHTML='<div class="team-switch" aria-label="打順を表示する球団"><button data-team="home" aria-pressed="'+(lineupTeam==='home')+'">サンライズ</button><button data-team="away" aria-pressed="'+(lineupTeam==='away')+'">ブルーウェーブ</button></div><p class="record-caption">選手名を押すと詳細。'+(game.done?'最終打順を表示しています。':lineupTeam===game.half?'色付きの行が現在の打者です。':'色付きの行が次の攻撃の先頭打者です。')+'</p><div class="lineup-scroll"><table class="lineup-table"><thead><tr><th>番</th><th>選手・特徴</th><th>守</th><th>打</th><th>ミート</th><th>長打</th></tr></thead><tbody>'+t.lineup.map((p,i)=>'<tr class="'+(!game.done&&i===t.order?'current-batter':'')+'"><td>'+(i+1)+'</td><td>'+playerButton(p)+'<small>'+p.trait+'</small></td><td>'+G.positionAt(t,i)+(G.positionAt(t,i)!=='指'&&!p.pos.includes(G.positionAt(t,i))?'※':'')+'</td><td>'+p.hand+'</td><td>'+p.contact+'</td><td>'+p.power+'</td></tr>').join('')+'</tbody></table></div><p class="record-caption">※は守備適性外。交代するとこの打順にも反映されます。</p>';
    document.querySelectorAll('[data-team]').forEach(el=>el.onclick=()=>{lineupTeam=el.dataset.team;renderLineup();bindPlayerDetails();});
  }
  function renderTactics(){
    if(game.done){$('panel').innerHTML='<div class="results-inline"><h3>'+({win:'勝利',loss:'敗戦',draw:'引き分け'}[game.result])+'</h3><p>'+resultTitle()+'<br>試合の記録から、一手を振り返ろう。</p><button class="primary" id="view-result">結果と振り返りを見る</button><button class="small-button" id="new-game">別の試合へ</button></div>';$('view-result').onclick=showResult;$('new-game').onclick=showSetup;return;}
    const offense=game.half==='home',steal=G.stealInfo(game),defense=pendingDefense||game.defense;
    const opposingLineup=G.batting(game),current=G.currentBatter(game);
    const nextBatter=opposingLineup.lineup[(opposingLineup.order+1)%9];
    const choices=offense?[
      ['contact','ミート重視','つなぐ打撃で、出塁を狙う。','三振は減るが、本塁打も減る。',true],
      ['power','長打狙い','ひと振りで、試合を動かす。','本塁打増。三振も増える。',true],
      ['bunt','送りバント','アウトと引き換えに進める。',G.canBunt(game)?'成功目安 '+Math.round(G.buntChance(game)*100)+'% · バント能力 '+G.currentBatter(game).bunt:'2死・三塁走者ありでは不可。',G.canBunt(game)],
      ['squeeze','スクイズ','三塁走者を本塁へ。成功なら1点。',G.canSqueeze(game)?'成功目安 '+Math.round(G.squeezeChance(game)*100)+'% · バント能力 '+G.currentBatter(game).bunt+(G.opponentType(game)==='defense'?' · 守備型CPUは警戒':''):'三塁走者が必要。2死では選べません。',G.canSqueeze(game)],
      ['steal','盗塁','走力を生かして、次の塁へ。',steal?steal.runner.name.split(' ')[0]+'の'+stealLabel(steal)+' '+stealPercent(steal)+'%':'走者・空いている塁が必要。',!!steal]
    ]:[
      ...pitchingPlans.map(plan=>plan.slice()),
      ['intentional','申告敬遠','この打者と勝負せず、一塁を与える。',
       '現在：'+current.name+'（ミート '+current.contact+'／長打 '+current.power+'）'+
       ' → 次打者：'+nextBatter.name+'（ミート '+nextBatter.contact+'／長打 '+nextBatter.power+'）'+
       (game.bases.every(Boolean)?' · 満塁では押し出し1点。':
        !game.bases[0]&&game.bases[2]?' · 一・三塁となり併殺も狙える。':
        ' · 押し出される走者だけが進塁。'),true]
    ];
    if(offense&&!G.canSqueeze(game))choices.splice(3,1);
    if(!choices.some(c=>c[0]===selected&&c[4]))selected=offense?'contact':'normal';
    for(const c of choices){
      if(['bunt','squeeze','steal','intentional'].includes(c[0]))continue;
      const p=G.matchupProbabilities(pendingDefense?{...game,defense}:game,c[0]),hit=p.single+p.double+p.triple+p.hr,pct=v=>Math.round(v*100)+'%';
      c[3]+='<br><span class="chance-preview">'+(offense?'出塁目安 '+pct(hit+p.bb+p.error)+' · 本塁打 '+pct(p.hr):'被安打 '+pct(hit)+' · 三振 '+pct(p.k)+' · 四球 '+pct(p.bb))+'</span>';
    }
    $('panel').innerHTML='<div class="tactics">'+choices.map(c=>'<button class="tactic '+(selected===c[0]?'selected':'')+'" data-action="'+c[0]+'" aria-pressed="'+(selected===c[0])+'" '+(!c[4]?'disabled':'')+'><div class="tactic-top">'+icon(c[0])+'<h3>'+c[1]+'</h3></div><p>'+c[2]+'</p><p class="pro">'+c[3]+'</p></button>').join('')+'</div>'+(offense?'':'<div class="defense-select"><span>守備位置</span><button data-defense="normal" class="'+(defense==='normal'?'selected':'')+'" aria-pressed="'+(defense==='normal')+'">定位置</button><button data-defense="in" class="'+(defense==='in'?'selected':'')+'" aria-pressed="'+(defense==='in')+'">前進守備</button></div>')+'<p class="action-hint">'+(offense?(selected==='bunt'?'送りバントは2死・三塁走者ありでは選べません。失敗時は打者アウト。':selected==='squeeze'?'スクイズは三塁走者がいる0・1死限定。失敗時は本塁アウトや打者アウトの危険があります。':selected==='steal'?'盗塁は打席を消費しません。失敗するとアウトが増えます。':'「ベンチ」から代打・代走を選べます。交代後は再出場できません。'):(defense==='in'?'前進守備は内野ゴロでの生還を防ぎますが、安打が増えます。':'疲労が大きいほど打たれやすくなります。「ベンチ」で継投できます。'))+'</p><div class="primary-row"><button class="primary" id="advance" '+(busy?'disabled':'')+'>'+(busy?'プレー中…':'この作戦で進める')+'<span class="arrow" aria-hidden="true">→</span></button></div>';
    document.querySelectorAll('[data-action]').forEach(el=>el.onclick=()=>{selected=el.dataset.action;renderTactics();document.querySelector('[data-action="'+selected+'"]').focus({preventScroll:true});});
    document.querySelectorAll('[data-defense]').forEach(el=>el.onclick=()=>{if(busy)return;if(commandDialog.open){pendingDefense=el.dataset.defense;renderTactics();document.querySelector('[data-defense="'+pendingDefense+'"]').focus({preventScroll:true});}else{G.setDefense(game,el.dataset.defense);save();render();}});
    $('advance').onclick=advance;
  }
  const positionNames={捕:'捕手',一:'一塁',二:'二塁',三:'三塁',遊:'遊撃',左:'左翼',中:'中堅',右:'右翼',指:'指名打者'};
  function defenseRow(label,before,after,digits=0,unit='',lowerBetter=false){
    // 表示値同士の差を表示し、失策・被盗塁などは減少を緑にする。
    const a=before.toFixed(digits),b=after.toFixed(digits);
    const delta=Number((b-a).toFixed(digits));
    return '<tr><th scope="row">'+label+'</th><td>'+a+unit+'</td><td>'+b+unit+'</td><td>'+
      changeText(delta,unit==='%'?'pt':unit,lowerBetter)+'</td></tr>';
  }
  function defenseTable(before,after,rows,catcher,swapping=false){
    rows+=defenseRow('チーム守備力',before.defense,after.defense,1)+
      defenseRow('失策での出塁',before.error*100,after.error*100,2,'%',true);
    if(swapping)rows+=defenseRow('適性外',before.mismatches.length,after.mismatches.length,0,'人',true);
    let note='失策での出塁は通常の打撃を想定した目安です。';
    if(catcher){
      if(before.steal){
        const steal=before.steal,base=steal.base===0?'二盗':'三盗';
        rows+=defenseRow('相手の'+base,steal.chance*100,after.steal.chance*100,1,'%',true)+
          defenseRow('盗塁阻止',(1-steal.chance)*100,(1-after.steal.chance)*100,1,'%');
        note+=esc(steal.runner.name)+'が'+base+'を試みた場合の成功・阻止の目安です。';
      }else note+='現在、相手に盗塁できる走者はいません。';
    }
    return '<table class="comparison fielding-table"><caption>守備の比較</caption>'+
      '<thead><tr><th scope="col">項目</th><th scope="col">現在</th><th scope="col">変更後</th><th scope="col">変化</th></tr></thead>'+
      '<tbody>'+rows+'</tbody></table><p class="runner-note">'+note+'</p>';
  }
  function defenseComparison(index,candidate){
    const home=game.teams.home,pos=G.positionAt(home,index),old=home.lineup[index];
    const before=G.defensePreview(game),after=G.defensePreview(game,{index,playerId:candidate.id});
    const rows=defenseRow(positionNames[pos]+'守備力',G.effectiveDefense(old,pos),G.effectiveDefense(candidate,pos));
    return defenseTable(before,after,rows,pos==='捕')+
      '<details class="fielding-abilities"'+(mobileMedia.matches?'':' open')+'><summary>打撃・走力などの能力を比較</summary>'+comparison(old,candidate,pos)+'</details>';
  }
  function renderSwap(targets,targetOption){
    const home=game.teams.home,index=benchTarget,before=G.defensePreview(game);
    const partners=targets.filter(x=>x.i!==index);
    $('swap-partner').innerHTML='<option value="">選手を選択</option>'+partners.map(targetOption).join('');
    $('swap-partner').onchange=e=>{
      const panel=$('swap-preview');
      if(e.target.value===''){panel.innerHTML='';return;}
      const other=Number(e.target.value),after=G.defensePreview(game,{index,other});
      if(!after)return;
      const changes=[[index,other],[other,index]].map(([i,j])=>{
        const p=home.lineup[i],from=G.positionAt(home,i),to=G.positionAt(home,j);
        const a=G.effectiveDefense(p,from),b=G.effectiveDefense(p,to);
        return '<div><strong>'+esc(p.name)+'</strong><span>'+positionNames[from]+' '+a+' → '+positionNames[to]+' '+b+
          '（'+changeText(b-a)+'）</span>'+(after.mismatches.includes(i)?'<small class="warning">'+positionNames[to]+'は適性外</small>':'')+'</div>';
      }).join('');
      const catcher=[index,other].some(i=>G.positionAt(home,i)==='捕');
      panel.innerHTML='<div class="swap-players">'+changes+'</div>'+defenseTable(before,after,'',catcher,true)+
        '<button id="apply-swap" class="primary">守備位置を変更する</button>';
      if(mobileMedia.matches)$('apply-swap').scrollIntoView({block:'nearest'});
      $('apply-swap').onclick=()=>{
        if(!G.swapPositions(game,index,other))return;
        render();
        $('swap-preview').innerHTML='<p class="runner-summary">守備位置を変更しました。</p><div class="swap-players">'+changes+'</div>';
        $('swap-preview').scrollIntoView({block:'nearest'});
      };
    };
  }

  function checkFielding(){
    if(game.done||game.half!=='away'||game.outs!==0||game.fieldingChecked===game.inning)return false;
    const home=game.teams.home,{mismatches}=G.defensePreview(game);
    if(!mismatches.length)return false;
    game.fieldingChecked=game.inning;
    save();
    const players=mismatches.map(i=>{
      const p=home.lineup[i],pos=G.positionAt(home,i);
      return '<li><strong>'+esc(p.name)+'（'+positionNames[pos]+'）</strong>守備力 '+p.defense+' → '+G.effectiveDefense(p,pos)+
        '<br>適性位置　'+p.pos.map(x=>positionNames[x]).join('・')+'</li>';
    }).join('');
    openDialog(dialogHead('守備配置を確認しましょう')+'<p class="dialog-text">'+G.halfName(game)+' · 守備適性外の選手が'+mismatches.length+'人います。</p>'+
      '<ul class="fielding-alert">'+players+'</ul><p class="runner-note">控え野手　残り'+home.bench.length+'人</p>'+
      '<div class="fielding-actions"><button class="primary" id="fix-defense" '+(home.bench.length?'':'disabled')+'>守備交代</button>'+
      '<button class="small-button orange-outline" id="fix-swap">守備位置を変更</button>'+
      '<button class="small-button" id="keep-defense">このまま守る</button></div>');
    const choose=mode=>{
      $('dialog').close();
      benchMode=mode;
      benchTarget=mismatches[0];
      if(mobileMedia.matches)openCommand('bench');
      else{switchTab('bench');$('bench-target').focus();}
    };
    $('fix-defense').onclick=()=>choose('defense');
    $('fix-swap').onclick=()=>choose('swap');
    $('keep-defense').onclick=()=>$('dialog').close();
    return true;
  }

  function renderBench(){
    const home=game.teams.home,offense=game.half==='home';
    if(game.done){$('panel').innerHTML='<p class="empty-note">試合終了後は交代できません。「記録」で出場選手を確認できます。</p>';return;}
    const modes=offense?{pinch:'代打',runner:'代走'}:{pitcher:'投手交代',defense:'守備交代',swap:'守備位置変更'};
    if(!Object.hasOwn(modes,benchMode))benchMode=offense?'pinch':'pitcher';
    const isRunner=benchMode==='runner',swapping=benchMode==='swap',pitching=benchMode==='pitcher';
    const targets=home.lineup.map((p,i)=>({p,i,pos:G.positionAt(home,i)})).filter(({p,i,pos})=>{
      if(isRunner)return game.bases.some(r=>r?.id===p.id);
      if(swapping)return pos!=='指';
      return benchMode!=='pinch'||i===home.order;
    });
    if(!targets.some(x=>x.i===benchTarget))benchTarget=targets[0]?.i??-1;
    const current=home.lineup[benchTarget],pos=G.positionAt(home,benchTarget);
    const steal=isRunner&&current?G.stealInfo(game,current):null;
    const fielding=benchMode==='defense'&&pos!=='指';
    const targetOption=({p,i,pos})=>{
      const base=isRunner?['一塁','二塁','三塁'][game.bases.findIndex(r=>r?.id===p.id)]+' · ':'';
      const warning=pos!=='指'&&!p.pos.includes(pos)?' ※':'';
      return '<option value="'+i+'">'+base+(i+1)+'番 '+esc(p.name)+'（'+pos+'）'+warning+'</option>';
    };
    const modeOptions=Object.entries(modes).map(([key,name])=>'<option value="'+key+'">'+name+'</option>').join('');
    const targetControl=pitching?'<div class="action-hint">現在：'+home.pitchers[home.pitcherIndex].name+'<br>'+fatigueText(home.pitchers[home.pitcherIndex])+'</div>':
      '<label>'+(swapping?'変更する選手':'交代する選手')+'<select id="bench-target" '+(benchMode==='pinch'||!targets.length?'disabled':'')+'>'+
      (targets.map(targetOption).join('')||'<option>走者がいません</option>')+'</select></label>';
    const controls='<div class="bench-controls"><label>交代の種類<select id="bench-mode">'+modeOptions+'</select></label>'+targetControl+'</div>';
    let summary='',content='',hint='交代は取り消せません。守備適性のない位置では守備力が下がります。能力は100段階です。';
    if(pitching){
      const available=home.pitchers.filter((_,i)=>!home.usedPitchers.includes(i)).length;
      summary='<p class="relief-count">'+(available?'登板可能な控え投手　残り'+available+'人':'登板可能な控え投手はいません')+'</p>';
      content='<div class="bench-list">'+home.pitchers.map((p,i)=>'<div class="bench-player"><div><h3>'+playerButton(p)+' <small>'+p.hand+'投</small></h3><p>球威 '+p.stuff+' / 制球 '+p.control+' / 目安 '+p.stamina+'球<br>'+p.trait+'</p></div><button class="small-button orange-outline" data-pitcher="'+i+'" '+(home.usedPitchers.includes(i)?'disabled':'')+'>'+(i===home.pitcherIndex?'登板中':home.usedPitchers.includes(i)?'登板済':'比較して交代')+'</button></div>').join('')+'</div>';
    }else if(swapping){
      content='<label class="swap-label">入れ替える選手<select id="swap-partner"></select></label>'+
        '<p class="action-hint">打順は変わりません。控え野手を使わずに変更できます。※は守備適性外です。</p>'+
        '<div id="swap-preview" aria-live="polite"></div>';
      hint='';
    }else{
      if(isRunner&&current)summary='<p class="runner-summary">'+(steal?'現在の'+stealLabel(steal)+' '+stealPercent(steal)+'%':cannotSteal)+'</p>';
      if(fielding)summary='<div class="fielding-summary"><span>'+positionNames[pos]+'守備力 <b>'+G.effectiveDefense(current,pos)+'</b></span>'+
        '<span>チーム守備力 <b>'+G.fieldDefense(home).toFixed(1)+'</b></span></div>';
      if(benchMode==='defense'&&!fielding)summary='<p class="runner-note">指名打者の交代では守備力は変わりません。</p>';
      content=home.bench.length?'<div class="bench-list">'+home.bench.map(p=>{
        const mismatch=current&&pos!=='指'&&!p.pos.includes(pos);
        let odds='';
        if(steal){
          const {after,change}=runnerOdds(steal,p);
          odds='<p class="runner-estimate">'+stealLabel(steal)+' '+after+'%（'+change+'）</p>';
        }
        if(fielding){
          const value=G.effectiveDefense(p,pos),delta=value-G.effectiveDefense(current,pos);
          const preview=G.defensePreview(game,{index:benchTarget,playerId:p.id});
          odds='<p class="runner-estimate">'+positionNames[pos]+' '+value+'（'+changeText(delta)+'）<wbr>チーム '+preview.defense.toFixed(1)+'</p>';
        }
        return '<div class="bench-player"><div><h3>'+playerButton(p)+' <small>'+p.hand+'打</small></h3><p>ミート '+p.contact+' / 長打 '+p.power+' / 走力 '+p.speed+'<br>守備 '+p.defense+'（'+p.pos.join('・')+'） · '+p.trait+'</p>'+
          odds+(mismatch?'<p class="warning">'+pos+'は適性外：守備力が低下</p>':'')+'</div><button class="small-button orange-outline" data-sub="'+p.id+'" '+(!current?'disabled':'')+'>比較して交代</button></div>';
      }).join('')+'</div>':'<p class="empty-note">控え野手を使い切りました。</p>';
    }
    $('panel').innerHTML=controls+'<p class="bench-count">控え野手　残り'+home.bench.length+'人</p>'+summary+content+
      (hint?'<p class="action-hint">'+hint+'</p>':'')+'<div class="primary-row"><button class="primary" id="back-tactics">采配に戻る</button></div>';
    $('bench-mode').value=benchMode;
    $('bench-mode').onchange=e=>{
      benchMode=e.target.value;
      if(benchMode==='defense'||benchMode==='swap')benchTarget=G.defensePreview(game).mismatches[0]??benchTarget;
      renderBench();bindPlayerDetails();
    };
    if($('bench-target')){
      $('bench-target').value=String(benchTarget);
      $('bench-target').onchange=e=>{benchTarget=Number(e.target.value);renderBench();bindPlayerDetails();};
    }
    if(swapping)renderSwap(targets,targetOption);
    document.querySelectorAll('[data-sub]').forEach(el=>el.onclick=()=>{
      const candidate=home.bench.find(p=>p.id===el.dataset.sub);
      const preview=isRunner?runnerComparison(steal,candidate):benchMode==='pinch'?pinchHitComparison(current,candidate):'';
      const details=fielding?defenseComparison(benchTarget,candidate):preview+comparison(current,candidate,pos,false,!!steal);
      const warning=pos!=='指'&&!candidate.pos.includes(pos)?' '+pos+'は守備適性外のため、守備力が下がります。':'';
      const message=current.name+' → '+candidate.name+'。'+
        (fielding?candidate.name+'は'+(benchTarget+1)+'番・'+positionNames[pos]+'に入ります。':'');
      showConfirm(fielding?'守備交代を行いますか？':'選手を交代しますか？',message+'交代した選手は再出場できません。'+warning,()=>{
        if(!G.replacePlayer(game,benchTarget,candidate.id,benchMode))return;
        render();toast('交代しました。采配を選んで進めましょう。');
      },details);
    });
    document.querySelectorAll('[data-pitcher]').forEach(el=>{
      const index=Number(el.dataset.pitcher);
      if(!el.disabled)el.setAttribute('aria-label',home.pitchers[index].name+'と比較して交代');
      el.onclick=()=>showPitcherComparison(index);
    });
    $('back-tactics').onclick=()=>switchTab('tactics');
  }
  function scoreTable(){return '<table class="line-score"><caption class="record-caption">' + (game.customSpec?'イニング別スコア（開始前の各回配分は仮設定）':'イニング別スコア') + '</caption><thead><tr><th>球団</th>'+Array.from({length:9},(_,i)=>'<th>'+ (i+1)+'</th>').join('')+'<th>計</th></tr></thead><tbody>'+['away','home'].map(k=>'<tr><th>'+(k==='home'?'サンライズ':'ウェーブ')+'</th>'+game.lines[k].map(v=>'<td>'+(v===null?'−':v)+'</td>').join('')+'<td class="total">'+game.score[k]+'</td></tr>').join('')+'</tbody></table>';}
  function logHTML(items){return items.map(l=>'<div class="log-row '+l.kind+'"><small>'+l.half+'</small><span>'+esc(l.text)+'</span></div>').join('');}
  function reviewBases(bases){return bases.some(Boolean)?bases.map((p,i)=>p?['一','二','三'][i]+'塁 '+p.name:'').filter(Boolean).join('・'):'走者なし';}
  function reviewCardHTML(card){
    const b=card.before,r=card.result,gap=b.score.home-b.score.away;
    const score=gap===0?'同点':Math.abs(gap)+'点'+(gap>0?'リード':'ビハインド');
    const outcomes={single:'ヒット',double:'二塁打',triple:'三塁打',hr:'ホームラン',bb:'フォアボール',k:'三振',ground:'内野ゴロ',fly:'フライアウト',sac:'犠牲フライ',error:'エラーで出塁',dp:'併殺',bunt:'送りバント成功',buntOut:'送りバント失敗',squeeze:'スクイズ成功',squeezeHomeOut:'スクイズ失敗・本塁アウト',squeezeMiss:'スクイズ空振り・本塁アウト',squeezeFoul:'スクイズ失敗・スリーバント失敗',squeezeBuntOut:'スクイズ失敗・打者アウト',steal:'盗塁成功',caught:'盗塁失敗',intentional:'申告敬遠'};
    const next=r.finished?'試合終了':r.changedHalf?'攻守交代':r.outs+'死・'+reviewBases(r.bases);
    const result=(outcomes[r.outcome]||'プレー終了')+'／'+next+'。'+(r.runs>0?r.runs+'点が入りました。':'')+' サンライズ '+r.score.home+' − '+r.score.away+' ブルーウェーブ';
    return '<article class="review-card"><h4>'+esc(b.inning)+'回'+(b.half==='home'?'裏':'表')+' · '+esc(b.outs)+'死 · '+esc(score)+'</h4><dl><dt>状況</dt><dd>'+esc(reviewBases(b.bases))+'<br>'+esc(b.batter.name)+' 対 '+esc(b.pitcher.name)+'（'+esc(b.pitcher.pitches)+'球）</dd><dt>選択</dt><dd><ul>'+card.choices.map(c=>'<li>'+esc(c)+'</li>').join('')+'</ul></dd>'+(r.cpuAction?'<dt>相手の作戦</dt><dd>'+esc(r.cpuAction==='steal'?'盗塁':'送りバント')+'</dd>':'')+'<dt>直後</dt><dd>'+esc(result)+'</dd></dl>'+(card.cpuChanges.length?'<details class="review-cpu"><summary>選ぶ前の相手の交代</summary>'+card.cpuChanges.map(c=>'<p>'+esc(c)+'</p>').join('')+'</details>':'')+'</article>';
  }
  function reviewHTML(limit=3,expand=false){
    const items=game.review?.items||[],recent=items.slice(-limit).reverse();
    return '<section class="review-section" aria-label="采配の振り返り"><h3>あなたの采配を振り返る</h3><p class="record-caption">状況 → 選択 → 直後の結果。'+(items.length?'直近'+recent.length+'プレーを表示（全'+items.length+'件）。':'')+'結果だけで采配の良し悪しは決まりません。</p>'+(!game.review||game.review.legacy?'<p class="review-legacy">以前の保存には詳細記録がありません。更新後に選んだ采配から記録します。</p>':'')+'<div class="review-cards">'+(recent.length?recent.map(reviewCardHTML).join(''):'<p class="empty-note">プレーを進めると、選んだ采配と直後の結果がここに残ります。</p>')+'</div>'+(expand&&items.length>limit?'<details class="review-more"><summary>それ以前の'+(items.length-limit)+'プレーを見る</summary><div class="review-cards">'+items.slice(0,-limit).reverse().map(reviewCardHTML).join('')+'</div></details>':'')+'</section>';
  }
  function replayComparisonHTML() {
    if (!game.done || !game.replayPrevious) return '';
    const previous=game.replayPrevious,current=R.snapshot(game);
    if (!R.comparable(previous,current)) return '';
    const lines=R.rows(previous,current);
    const resultLabel=x=>({win:'勝利',loss:'敗戦',draw:'引き分け'}[x]||'記録なし');
    const playCell=p=>p?'<small>'+esc(p.situation)+'</small><p>'+esc(p.action)+'</p><small>結果：'+esc(p.outcome)+'</small>':'<span class="record-caption">この試行には対応する手がありません</span>';
    return '<section class="review-section" aria-label="同条件での采配比較">'+
      '<h3>前回と今回の采配比較</h3>'+
      '<p class="record-caption">同じ開始条件・抽選で再挑戦しました。選択が分岐するとその後の場面も変わります。以下は選んだ順番での比較で、同一局面の比較とは限りません。</p>'+
      '<div class="record-totals">前回：'+previous.home+' − '+previous.away+'（'+resultLabel(previous.result)+'） ／ 今回：'+current.home+' − '+current.away+'（'+resultLabel(current.result)+'）</div>'+
      (lines.length?'<details class="review-more"><summary>采配の違いを見る（'+lines.length+'手分）</summary><div class="record-scroll"><table class="comparison"><thead><tr><th>順</th><th>前回の采配</th><th>今回の采配</th></tr></thead><tbody>'+
      lines.map(line=>'<tr><th>'+line.index+'</th><td>'+playCell(line.previous)+'</td><td>'+playCell(line.current)+'</td></tr>').join('')+
      '</tbody></table></div></details>':'<p class="record-caption">比較できる采配の詳細記録がありません。</p>')+'</section>';
  }
  function renderRecord(){
    $('panel').innerHTML='<div class="record-scroll">'+scoreTable()+replayComparisonHTML()+reviewHTML(3,true)+'<p class="record-caption">操作開始後：サンライズ '+game.stats.home.h+'安打 / '+game.stats.home.bb+'四球 / '+game.stats.home.hr+'本塁打<br>スクイズ：'+(game.stats.home.squeeze?.success||0)+'回成功／'+(game.stats.home.squeeze?.attempts||0)+'回選択（失敗'+(game.stats.home.squeeze?.fail||0)+'回）</p><details><summary class="record-caption">現在のサンライズ打順・守備</summary>'+game.teams.home.lineup.map((p,i)=>'<div class="log-row"><small>'+(i+1)+'番</small><span>'+p.name+'（'+G.positionAt(game.teams.home,i)+'）'+(G.positionAt(game.teams.home,i)!=='指'&&!p.pos.includes(G.positionAt(game.teams.home,i))?' · 守備適性外':'')+'</span></div>').join('')+'</details>'+logHTML(game.log.slice().reverse())+'</div>';
  }
  function renderPlayBanner(){
    const el=$('play-banner');
    if(!el)return;
    const play=game?.lastPlay;
    if(!play||!game.plays){el.hidden=true;el.innerHTML='';lastBannerPlayKey=null;return;}
    const label=window.BenchMotion?.labels?.[play.outcome]||'プレー終了';
    const skipKinds=new Set(['decision','change','end','score','cpu']);
    let detail='';
    for(let i=game.log.length-1;i>=0;i--){
      const row=game.log[i];
      if(!skipKinds.has(row.kind)){detail=row.text;break;}
    }
    if(!detail)detail=(play.batter?.name||'')+'の打席が確定。';
    const goodHome=new Set(['single','double','triple','hr','bb','error','sac','bunt','squeeze','steal']);
    const goodAwayOut=new Set(['k','ground','fly','dp','buntOut','caught','squeezeHomeOut','squeezeMiss','squeezeFoul','squeezeBuntOut']);
    let tone='tone-warn';
    if(play.half==='home'){
      tone=(play.runs>0||goodHome.has(play.outcome))?'tone-good':'tone-warn';
    }else if(play.runs>0){
      tone='tone-danger';
    }else if(goodAwayOut.has(play.outcome)){
      tone='tone-good';
    }else if(play.outcome==='intentional'){
      tone='tone-warn';
    }else{
      tone='tone-danger';
    }
    const changedHalf=!game.done&&(play.half!==game.half||play.inning!==game.inning);
    const meta=game.done?'試合終了':changedHalf?'攻守交代':'';
    const key=game.id+':'+game.plays;
    const isNew=lastBannerPlayKey!==null&&lastBannerPlayKey!==key;
    lastBannerPlayKey=key;
    el.hidden=false;
    el.className='play-banner '+tone;
    el.innerHTML='<span class="play-banner-badge">'+esc(label)+'</span>'+
      (play.runs>0?'<span class="play-banner-runs">＋'+play.runs+'点</span>':'')+
      '<span class="play-banner-text">'+esc(detail)+'</span>'+
      (meta?'<span class="play-banner-meta">'+esc(meta)+'</span>':'');
    if(isNew){void el.offsetWidth;el.classList.add('pop');}
  }
  function render(){if(!activeGame)return;G.prepareTurn(game);renderScore();renderField();renderPlayBanner();$('command-title').innerHTML=game.done?'最後の一球まで、<br>あなたの采配。':game.half==='home'?'あなたの采配で、<br>流れを変える。':'この一球を、<br>誰に託す？';$('phase').textContent=game.done?'試合終了':(game.half==='home'?'攻撃中':'守備中')+' / '+game.outs+'死'+(baseText()==='走者なし'?'走者なし':baseText());$('phase').className='phase '+(game.half==='away'?'defend':'');
    const changes=game.done?[]:game.turnChanges||[];$('cpu-changes').hidden=!changes.length;$('cpu-changes').innerHTML=changes.length?'<strong>相手の交代を確認してから、采配を選びましょう。</strong>'+changes.map(l=>'<p>'+esc(l.text)+'</p>').join(''):'';
    document.querySelectorAll('[data-tab]').forEach(el=>{el.setAttribute('aria-selected',el.dataset.tab===tab);el.tabIndex=el.dataset.tab===tab?0:-1;});$('panel').setAttribute('aria-labelledby','tab-'+tab);
    if(tab==='tactics')renderTactics();else if(tab==='bench')renderBench();else if(tab==='lineup')renderLineup();else renderRecord();bindPlayerDetails();renderChallengeLabel();
    $('recent').innerHTML=logHTML(game.log.slice(-3).reverse());
    $('mobile-status').textContent=game.done?'試合終了':G.halfName(game)+' / '+game.outs+'死 '+baseText();
    $('mobile-tactics').textContent=game.done?'結果':'采配';$('mobile-bench').disabled=game.done||busy;
    $('command-context').textContent=$('mobile-status').textContent+' / サンライズ '+game.score.home+' − '+game.score.away+' ブルーウェーブ';
    $('command-dialog-title').textContent={tactics:'采配を選ぶ',bench:'選手を交代する',lineup:'打順を確認する',record:'試合を振り返る'}[tab];save();
  }
  function switchTab(value){if(busy)return;tab=value;render();}
  function closeCommand(commit=false){
    if(!commit&&commandDraft)selected=commandDraft.selected;
    commandDraft=null;pendingDefense=null;if(commandDialog.open)commandDialog.close();
  }
  function openCommand(value){
    if(busy||!activeGame)return;
    if(value==='tactics'&&game.done){showResult();return;}
    if(value==='bench'&&game.done)return;
    if(!commandDialog.open){commandDraft={selected};pendingDefense=game.defense;}
    switchTab(value);
    if(mobileMedia.matches){if(!commandDialog.open)commandDialog.showModal();$('tab-'+value).focus({preventScroll:true});}
  }
  function commandLayout(){
    closeCommand();$('command-home').hidden=mobileMedia.matches;
    (mobileMedia.matches?$('command-dialog-content'):$('command-home')).append(commandPanel);
    if(activeGame)render();
  }
  function openRecord(){if(mobileMedia.matches)openCommand('record');else switchTab('record');}
  async function advance(){
    if(busy||game.done)return;
    const action=selected,defense=pendingDefense;
    busy=true;const oldHalf=game.half;closeCommand(true);
    if(mobileMedia.matches)$('scoreboard').scrollIntoView({block:'start',behavior:'instant'});
    // Lock every game mutation while the old field state is animated.
    const controls=[...document.querySelectorAll('main button, #command-dialog button, .header button, #animation-speed')];
    controls.forEach(el=>el.disabled=true);$('advance').textContent='プレー中…';
    let result;
    try{
      if(game.half==='away'&&defense&&defense!==game.defense)G.setDefense(game,defense);
      result=G.step(game,action);if(!result.ok)return;
      save();
      if(game.done){
        remember();
        window.BenchAnalytics?.play('game_complete',game,{game_result:game.result});
      }
      await window.BenchMotion.run(result.play,animationSpeed,window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }catch(error){console.error(error);toast('演出を省略して、試合を続けます。');}
    finally{
      controls.forEach(el=>el.disabled=false);busy=false;
      if(action==='intentional'||oldHalf!==game.half)selected=game.half==='home'?'contact':'normal';
      render();
      if(game.done)showResult();
      else if(oldHalf===game.half||!checkFielding()){
        (mobileMedia.matches?$('mobile-tactics'):$('advance'))?.focus({preventScroll:true});
      }
    }
  }
  function openDialog(html,wide=false){clearImage();$('dialog').classList.toggle('dialog-wide',wide);$('dialog-content').innerHTML=html;if(!$('dialog').open)$('dialog').showModal();const close=$('close-dialog');if(close)close.onclick=()=>$('dialog').close();$('dialog').scrollTop=0;}
  function dialogHead(title){return '<div class="dialog-header"><h2 id="dialog-title">'+title+'</h2><button class="close-button" id="close-dialog" aria-label="閉じる">×</button></div>';}
  function showConfirm(title,text,fn,extra=''){
    openDialog(dialogHead(title)+'<p class="dialog-text">'+esc(text)+'</p>'+extra+'<div class="dialog-actions"><button id="cancel" class="small-button">戻る</button><button id="confirm" class="primary">交代する</button></div>');
    $('cancel').onclick=()=>$('dialog').close();
    $('confirm').onclick=()=>{
      $('dialog').close();
      if(commandDialog.open)closeCommand();
      fn();
    };
  }
  function renderChallengeLabel(){
    $('challenge-label').textContent=(game.daily?'共通のお題 '+game.daily.date+' · '+sceneName(game.scenario)+(game.balanceRevision!==G.BALANCE_REVISION?' · 以前の保存位置':''):'自由に挑戦 · '+sceneName(game.scenario))+' · 相手：'+G.opponentInfo(game).name;
    $('animation-speed').value=animationSpeed;
  }
  function difficultyHTML(sc){return '<span class="difficulty" aria-label="難易度5段階中'+sc.difficulty+'">難易度 '+'★'.repeat(sc.difficulty)+'☆'.repeat(5-sc.difficulty)+'</span>';}
  function opponentHTML(type){const info=G.opponentInfo(type);return '<section class="opponent-card" aria-label="対戦相手の特徴"><strong>対戦相手：ブルーウェーブ · '+esc(info.name)+'</strong><p><span>強み</span> '+esc(info.strength)+'</p><p><span>弱み</span> '+esc(info.weakness)+'</p><p><span>戦い方のヒント</span> '+esc(info.tip)+'</p></section>';}
  function opponentSelect(id,type){return '<label class="link-label" for="'+id+'">自由に挑戦する相手</label><select id="'+id+'" class="link-select">'+Object.entries(G.opponentTypes).map(([key,info])=>'<option value="'+key+'" '+(key===type?'selected':'')+'>'+esc(info.name)+'</option>').join('')+'</select>';}
  function activateGame(){activeGame=true;hasSavedGame=true;$('start-screen').hidden=true;$('game-view').hidden=false;render();}
  function showScenario(scenario){
    const sc=G.scenarios[scenario];
    openDialog(dialogHead('この場面から始める')+'<div class="daily-card"><h3>'+sc.name+'</h3>'+difficultyHTML(sc)+'<p>'+sc.text+'</p><p class="record-caption">'+sc.difficultyReason+'</p></div>'+opponentHTML(selectedOpponent)+'<p class="dialog-text">難易度は場面の目安。相手タイプによって手応えは変わります。試合の展開は、あなたの采配で決まります。'+(hasSavedGame&&!game.done?'開始すると進行中の試合を置き換えます。':'')+'</p><div class="dialog-actions"><button id="scene-back" class="small-button">場面を選び直す</button><button id="scene-start" class="primary">試合を開始する</button></div>');
    $('scene-back').onclick=showSetup;$('scene-start').onclick=()=>newGame(scenario);
  }
  function showDaily(){
    if(busy)return;const d=G.dailySpec(),sc=G.scenarios[d.scenario],past=history().filter(x=>x.daily?.code===d.code&&x.daily?.balanceRevision===d.balanceRevision&&x.balanceRevision===G.BALANCE_REVISION),first=past[0];
    openDialog(dialogHead('今日の共通のお題')+'<p class="challenge-date">'+d.date+' · お題 '+d.code+'</p><div class="daily-card"><h3>'+sc.name+'</h3>'+difficultyHTML(sc)+'<p>'+sc.text+'</p><strong>サンライズ '+sc.home+' − '+sc.away+' ブルーウェーブ</strong></div>'+opponentHTML('balanced')+'<div class="dialog-text"><p>日本時間の毎日0時にお題が切り替わります。同じ版・同じお題では、開始条件と抽選の並びが共通です。<strong>同じ采配なら同じ結果</strong>になり、選び方を変えて再挑戦できます。</p><p>この版のお題は、複数の采配で勝てることを確認して用意しています。作戦ごとの確率目安と、選手の能力・疲労を見て選びましょう。</p><p>保存中の完了記録：'+past.length+'回'+(first?' / 記録内の初回：'+({win:'勝利',loss:'敗戦',draw:'引き分け'}[first.result])+'（'+first.home+' − '+first.away+'）':' / 完了記録なし')+'（直近100試合内）</p><p>結果をコピーして比べられます。全員の戦績を集計するオンラインランキングはありません。</p>'+(hasSavedGame&&!game.done?'<p class="warning">開始すると進行中の試合は終了します。</p>':'')+'</div><button class="primary" id="start-daily">同じ条件で挑戦する</button>');
    $('start-daily').onclick=()=>newGame(d.scenario,d.date);
  }
  function showSetup(){
    if(busy)return;
    const sceneHistory=statsData(),inProgress=hasSavedGame&&!game.done;
    // 初回は難易度の低い、作戦を選びやすい場面を先頭に案内する。
    const recommended='advance';
    const sceneChoices=[[recommended,G.scenarios[recommended]],...Object.entries(G.scenarios).filter(([key])=>key!==recommended)];
    const opponentOptions=Object.entries(G.opponentTypes).map(([key,info])=>'<option value="'+key+'" '+(key===selectedOpponent?'selected':'')+'>'+esc(info.name)+'</option>').join('');
    openDialog(dialogHead('どの試合を指揮する？')+
      (inProgress?'<p class="setup-warning">進行中の試合があります。新しい場面を選ぶと確認のうえ置き換えます。</p>':'<p class="setup-lead">あなたは後攻のサンライズ。場面を選ぶとすぐ試合が始まります。</p>')+
      '<div class="setup-opponent-bar"><label class="setup-opponent-label" for="opponent-select">相手CPU</label><select id="opponent-select" class="link-select">'+opponentOptions+'</select></div>'+
      '<details class="setup-opponent-details"><summary><span>相手の特徴を見る（<span id="opponent-summary-name">'+esc(G.opponentInfo(selectedOpponent).name)+'</span>）</span></summary><div id="opponent-preview" aria-live="polite" aria-atomic="true">'+opponentHTML(selectedOpponent)+'</div></details>'+
      '<div class="scenario-list">'+sceneChoices.map(([k,s])=>'<button class="scenario'+(k===recommended?' scenario-recommended':'')+'" data-scenario="'+k+'"><span><strong>'+s.name+'</strong>'+(k===recommended?'<small class="scenario-first">初めての方におすすめ</small>':'')+'<small>'+s.text+'</small>'+difficultyHTML(s)+'<small class="scenario-record" data-scene-record="'+k+'">戦績：'+T.display(sceneStats(sceneHistory,k,selectedOpponent))+'</small></span><span class="num">'+s.home+' − '+s.away+'</span></button>').join('')+'</div>'+
      '<div class="setup-shortcuts"><button id="setup-daily" class="daily-button">今日の共通のお題</button><button id="setup-custom" class="small-button orange-outline">自由シナリオ</button><button id="setup-stats" class="small-button">シナリオ別戦績</button></div>'+
      '<p class="record-caption">左があなたのチーム。共通のお題はバランス型固定／自由挑戦は毎回展開が変わります。</p>',true);
    $('opponent-select').onchange=()=>{selectedOpponent=$('opponent-select').value;$('opponent-summary-name').textContent=G.opponentInfo(selectedOpponent).name;$('opponent-preview').innerHTML=opponentHTML(selectedOpponent);document.querySelectorAll('[data-scene-record]').forEach(el=>{el.textContent='戦績：'+T.display(sceneStats(sceneHistory,el.dataset.sceneRecord,selectedOpponent));});};
    document.querySelectorAll('[data-scenario]').forEach(el=>el.onclick=()=>{if(hasSavedGame&&!game.done)showScenario(el.dataset.scenario);else newGame(el.dataset.scenario);});
    $('setup-daily').onclick=showDaily;$('setup-custom').onclick=()=>showCustomEditor();$('setup-stats').onclick=()=>showStats('',selectedOpponent);
  }
  function showCustomEditor(initial=C.defaultSpec,name=''){
    if(busy)return;
    let spec;try{spec=C.normalize(initial);}catch{spec=C.normalize(C.defaultSpec);}
    const saved=C.saved();
    openDialog(dialogHead('自由シナリオを作る')+'<p class="dialog-text">試合の開始状況を決めて、9回終了まで采配します。保存はこの端末内です。'+(hasSavedGame&&!game.done?'新しく開始すると進行中の試合を置き換えます。':'')+'</p>'+C.formHTML(spec,name)+
      '<div class="custom-saved"><h3>保存した場面（'+saved.length+'/'+C.MAX_SAVED+'）</h3>'+
      (saved.length?saved.map(row=>'<div class="custom-saved-row"><div><strong>'+esc(row.name)+'</strong><small>'+esc(C.describe(row.spec))+'</small></div><button class="small-button" data-custom-open="'+esc(row.id)+'">編集・挑戦</button><button class="small-button" data-custom-delete="'+esc(row.id)+'">削除</button></div>').join(''):'<p class="record-caption">保存した場面はまだありません。</p>')+'</div>');
    const form=$('custom-form'),error=$('custom-error'),preview=$('custom-preview');
    const opponentPicker=form.elements.namedItem('opponent');
    opponentPicker.closest('.custom-grid').insertAdjacentHTML('afterend','<div id="custom-opponent-preview" aria-live="polite" aria-atomic="true">'+opponentHTML(spec.opponent)+'</div>');
    opponentPicker.addEventListener('change',()=>{$('custom-opponent-preview').innerHTML=opponentHTML(opponentPicker.value);});
    function current(){return C.formValue(form);}
    function validate(){try{const data=current();preview.textContent='開始：'+C.describe(data);error.textContent='';$('custom-start').disabled=false;$('custom-save').disabled=false;return data;}catch(e){error.textContent=e.message;preview.textContent='設定を確認してください。';$('custom-start').disabled=true;$('custom-save').disabled=true;return null;}}
    form.addEventListener('input',validate);form.addEventListener('change',validate);
    form.addEventListener('submit',e=>e.preventDefault());validate();
    $('custom-start').onclick=()=>{const data=validate();if(data)newGame('custom',null,data.opponent,null,data);};
    $('custom-save').onclick=()=>{const data=validate();if(!data)return;try{const row=C.store(form.elements.namedItem('name').value,data);showCustomEditor(data,row.name);}catch{error.textContent='保存できませんでした。端末の空き容量やブラウザの保存設定を確認してください。';}};
    document.querySelectorAll('[data-custom-open]').forEach(button=>button.onclick=()=>{const item=C.saved().find(x=>x.id===button.dataset.customOpen);if(item)showCustomEditor(item.spec,item.name);});
    document.querySelectorAll('[data-custom-delete]').forEach(button=>button.onclick=()=>{const item=C.saved().find(x=>x.id===button.dataset.customDelete);if(!item)return;if(!window.confirm('「'+item.name+'」を削除しますか？'))return;try{C.remove(item.id);showCustomEditor(current(),form.elements.namedItem('name').value);}catch{error.textContent='削除できませんでした。';}});
  }
  function newGame(scenario,dailyDate=null,opponent=selectedOpponent,retry=null,customSpec=null){
    clearEntry();
    const attempt=String(Date.now())+'-'+Math.floor(Math.random()*100000);
    const seed=retry&&Number.isSafeInteger(retry.seed)?retry.seed:Date.now()+Math.floor(Math.random()*100000);
    teamFeatureOpen=false;lastBannerPlayKey=null;
    game=dailyDate?G.createDailyGame(dailyDate,attempt):G.createGame(scenario,seed,{opponent,custom:customSpec});
    if (!dailyDate) game.replaySeed=seed;
    if (retry?.previous) {
      game.replayPrevious=retry.previous;
      // 同条件の試行でも戦績は別の試合として保存する。
      game.id+='-retry-'+attempt;
    }
    selectedOpponent=G.opponentType(game);
    const retryType=retry?.previous?'same_conditions':retry?.type;
    if(retryType)window.BenchAnalytics?.play('game_retry',game,{retry_type:retryType});
    window.BenchAnalytics?.play('game_start',game,{start_type:retryType?'retry':'new'});
    selected=game.half==='home'?'contact':'normal';tab='tactics';lineupTeam=game.half;benchMode=game.half==='home'?'pinch':'pitcher';benchTarget=game.teams.home.order;$('dialog').close();activateGame();window.scrollTo({top:0,behavior:'instant'});
  }
  function showHelp(){openDialog(dialogHead('監督の仕事は、選ぶこと。')+'<div class="dialog-text"><p><strong>あなたは後攻のサンライズ。選んだ場面から9回終了までを戦います。</strong>打撃・投球のタイミング操作はありません。</p><ol><li>スマホは画面下の「采配」から作戦を開き、PCは右側の「采配」で作戦を選び、<strong>この作戦で進める</strong>を押すと1打席が進みます。</li><li>3アウトで攻守交代。守備では投球方針を選びます。</li><li>スマホは画面下の「交代」、PCは「ベンチ」で代打・代走・継投・守備交代。交代は確認後に確定します。投手の「比較して交代」では、対戦打者への被安打・奪三振・四球の確率を投球方針ごとに試算できます。実際の方針は「采配」で選びます。</li><li>「守備交代」で守備力や失策の目安を比較できます。捕手を替えるときは、相手走者が盗塁できる場合に阻止の目安も表示します。「守備位置変更」では打順を変えずに、指名打者と投手を除く野手2人の守備位置を入れ替えられます。</li><li>「打順」で両チームの打順を確認。選手名を押すと全能力が開きます。</li><li>「記録」でスコアと采配を振り返れます。</li></ol><p><strong>能力は100段階。</strong>ミート・長打・走力・守備・選球眼・バント、投手の球威・制球・疲労・左右相性が結果に影響します。良い選択でも必ず成功するわけではありません。</p><p><strong>守備適性に注意。</strong>例えば控え捕手を代打に使うと、打力が上がっても捕手の守備力が下がります。投手の疲労は球数とスタミナで増加します。</p><p>現在は全試合DH制。送りバントは2死・三塁走者ありでは不可。スクイズは0・1死で三塁走者がいるときだけ選べます。失敗すると走者・打者がアウトになる場合があります。盗塁は二盗・三盗のみです。走塁・併殺は簡略化しています。実際の試合を予測するものではありません。</p><p>自由に挑戦では、場面を選ぶ前に相手をバランス型・長打型・守備継投型・機動力型から選べます。開始前に強み・弱み・戦い方のヒントを確認しましょう。保存・同じ場面への再挑戦は選んだ相手を引き継ぎます。</p><p>「今日の共通のお題」は相手をバランス型で統一し、日本時間の日付で切り替わります。同じ版・同じお題・同じ采配なら結果を再現できます。演出は標準／速い／なしから選べます。端末で動きを減らす設定をしている場合も演出を省略します。</p><p>「リンク」から今日・指定日・シナリオのリンクをコピーできます。試合終了後は結果のコピー・対応端末の共有・PNG画像の保存ができます。</p><p>進行と直近100試合の戦績をこの端末に保存します。ブラウザのデータ削除で消えます。公開URLとローカルファイルの保存は別です。</p></div><button class="primary" id="help-done">采配を始めよう</button>');$('help-done').onclick=()=>$('dialog').close();}
  function shareText(){return S.text(S.resultData(game,G));}
  async function copyText(value){
    try{await navigator.clipboard.writeText(value);toast('コピーしました。');}
    catch{let el=$('share-fallback');if(!el){$('dialog-content').insertAdjacentHTML('beforeend','<label class="record-caption" for="share-fallback">下の文章を選択してコピーしてください。</label><textarea id="share-fallback" class="share-text" readonly></textarea>');el=$('share-fallback');}el.value=value;el.focus();el.select();}
  }
  async function nativeShare(data,button){
    if(button)button.disabled=true;
    const status=await S.share(navigator,data);
    if(button)button.disabled=false;
    if(status==='fallback'){toast('共有メニューを開けませんでした。コピーをご利用ください。');let el=$('share-fallback');if(!el){$('dialog-content').insertAdjacentHTML('beforeend','<label class="record-caption" for="share-fallback">共有する文章</label><textarea id="share-fallback" class="share-text" readonly></textarea>');el=$('share-fallback');}el.value=S.text(data);}
  }
  function clearImage(){imageJob++;if(imageURL){URL.revokeObjectURL(imageURL);imageURL=null;}}
  async function showImage(){
    const snapshot=JSON.parse(JSON.stringify(game));
    openDialog(dialogHead('結果画像を保存')+'<div id="image-content" aria-live="polite"><p class="dialog-text">画像を作成しています…</p></div>');
    const job=imageJob;
    try{
      const output=await S.card(snapshot,G);if(job!==imageJob||!$('dialog').open)return;
      imageURL=URL.createObjectURL(output.blob);
      $('image-content').innerHTML='<img id="result-image" class="result-image" alt="'+esc(sceneName(snapshot.scenario))+'の結果。サンライズ '+snapshot.score.home+'対ブルーウェーブ '+snapshot.score.away+'、相手タイプ '+esc(G.opponentInfo(snapshot).name)+'"><a id="download-image" class="primary image-download">PNG画像を保存</a><p class="record-caption">保存が始まらない端末では、画像を長押しして保存できます。SNSには下の結果文・リンクも添えてください。</p><div class="image-actions"><button id="image-copy" class="small-button">結果文とリンクをコピー</button><button id="image-back" class="small-button">結果に戻る</button></div>';
      $('result-image').src=imageURL;$('download-image').href=imageURL;$('download-image').download=output.name;
      $('image-copy').onclick=()=>copyText(S.text(S.resultData(snapshot,G)));$('image-back').onclick=showResult;
    }catch{if(job!==imageJob||!$('dialog').open)return;$('image-content').innerHTML='<p class="dialog-text">画像を作成できませんでした。結果のコピーをご利用ください。</p><button id="image-back" class="primary">結果に戻る</button>';$('image-back').onclick=showResult;}
  }
  function showLinks(){
    if(busy)return;
    openDialog(dialogHead('お題へのリンク')+'<p class="dialog-text">記事やSNSから、遊んでほしい場面へ案内できます。</p><label class="link-label" for="link-kind">リンクの種類</label><select id="link-kind" class="link-select"><option value="today">今日のお題（開いた日のお題）</option><option value="daily">日付指定のお題</option><option value="scenario">シナリオ指定</option></select><div id="link-options"></div><p id="link-description" class="dialog-text"></p><label class="link-label" for="link-value">共有するリンク</label><textarea id="link-value" class="link-value" readonly></textarea><button id="copy-link" class="primary">リンクをコピー</button><p class="record-caption">リンク先では場面を確認してから開始できます。シナリオ指定は開始状況が共通で、抽選は毎回変わります。</p>');
    function update(){const kind=$('link-kind').value;try{let value=kind==='today'?null:kind==='daily'?$('link-date').value:$('link-scene').value;const opponent=kind==='scenario'?$('link-opponent').value:'balanced';if(kind==='daily'&&!/^20\d{2}-\d{2}-\d{2}$/.test(value))throw Error();if(kind==='daily')G.dailySpec(value);$('link-value').value=S.link(kind,value,opponent);$('copy-link').disabled=false;$('link-description').textContent=kind==='today'?'いつ開いても、その日の共通のお題です。':kind==='daily'?'後日開いても、指定した日と同じ条件で遊べます。':G.scenarios[value].text+' 相手：'+G.opponentInfo(opponent).name;}catch{$('link-value').value='';$('copy-link').disabled=true;$('link-description').textContent='有効な日付と場面を選んでください。';}}
    function options(){const kind=$('link-kind').value;$('link-options').innerHTML=kind==='daily'?'<label class="link-label" for="link-date">お題の日付（日本時間）</label><input id="link-date" class="link-select" type="date" min="2000-01-01" max="2099-12-31" value="'+(game.daily?.date||G.japanDate())+'">':kind==='scenario'?'<label class="link-label" for="link-scene">開始場面</label><select id="link-scene" class="link-select">'+Object.entries(G.scenarios).map(([key,sc])=>'<option value="'+key+'" '+(key===game.scenario?'selected':'')+'>'+sc.name+'</option>').join('')+'</select>'+opponentSelect('link-opponent',G.opponentType(game)):'';if($('link-date'))$('link-date').oninput=update;if($('link-scene'))$('link-scene').onchange=update;if($('link-opponent'))$('link-opponent').onchange=update;update();}
    $('link-kind').onchange=options;$('copy-link').onclick=()=>copyText($('link-value').value);options();
  }
  function clearEntry(){try{const u=new URL(location.href);['daily','scenario','rules','opponent'].forEach(k=>u.searchParams.delete(k));if(u.href!==location.href)window.history.replaceState(null,'',u.href);}catch{}}
  function showEntry(){
    const entry=S.parse(location.search,G);if(!entry)return;
    clearEntry();
    if(entry.error){openDialog(dialogHead('リンクを確認してください')+'<p class="dialog-text">'+esc(entry.error)+'</p><button id="entry-close" class="primary">場面を選ぶ</button>');$('entry-close').onclick=showSetup;return;}
    const d=entry.kind==='today'?G.dailySpec():entry.kind==='daily'?entry:null;
    const scenario=d?d.scenario:entry.scenario,sc=G.scenarios[scenario],opponent=d?'balanced':entry.opponent;
    openDialog(dialogHead(d?'共通のお題に挑戦':'この場面に挑戦')+(d?'<p class="challenge-date">'+d.date+' · お題 '+d.code+'</p>':'')+'<div class="daily-card"><h3>'+sc.name+'</h3>'+difficultyHTML(sc)+'<p>'+sc.text+'</p><strong>サンライズ '+sc.home+' − '+sc.away+' ブルーウェーブ</strong></div>'+opponentHTML(opponent)+'<p class="dialog-text">'+(d?'同じお題・同じ采配なら結果を再現できます。':'この場面から始めます。抽選は毎回変わります。')+'</p>'+(hasSavedGame&&!game.done?'<p class="dialog-text warning">開始すると進行中の試合を置き換えます。保存した試合は開始画面から再開できます。</p>':'')+'<div class="dialog-actions"><button id="entry-close" class="small-button">戻る</button><button id="entry-start" class="primary">挑戦する</button></div>');
    $('entry-close').onclick=()=>$('dialog').close();$('entry-start').onclick=()=>{const now=entry.kind==='today'?G.dailySpec():d;newGame(now?now.scenario:scenario,now?now.date:null,opponent);};
  }
  function retrySameConditions() {
    if (!game.done || game.balanceRevision!==G.BALANCE_REVISION) return;
    const seed=R.seed(game);
    if (!game.daily && seed===null) return;
    const previous=R.snapshot(game);
    newGame(game.scenario,game.daily?.date||null,G.opponentType(game),{seed,previous},game.customSpec||null);
  }
  function showResult(){
    if(!game.done)return;const h=history(),count=r=>h.filter(x=>x.result===r).length;
    const sceneHistory=statsData(),sceneResult=game.daily?sceneHistory.daily:game.scenario==='custom'?customStats(game.customSpec):sceneStats(sceneHistory,game.scenario,G.opponentType(game));
    const canRetrySame=game.balanceRevision===G.BALANCE_REVISION&&(!!game.daily||R.seed(game)!==null);
    openDialog(dialogHead({win:'サンライズ、勝利！',loss:'あと一歩、届かず。',draw:'9回終了、引き分け。'}[game.result])+(game.daily?'<p class="challenge-date">共通のお題 '+game.daily.code+'</p>':'')+'<div class="result-score">'+game.score.home+' − '+game.score.away+'<small>サンライズ 対 ブルーウェーブ · '+G.opponentInfo(game).name+'</small></div><p class="dialog-text">'+resultTitle()+'</p>'+replayComparisonHTML()+reviewHTML(3)+'<p class="record-caption">結果だけで采配の良し悪しは決まりません。選手の特徴や残り戦力も振り返ってみましょう。</p><div class="record-totals">この端末の戦績：'+count('win')+'勝 '+count('loss')+'敗 '+count('draw')+'分（直近'+h.length+'試合）</div><p class="record-caption">この場面の戦績（現行版）：'+T.display(sceneResult)+'／'+sceneResult.total+'試合</p><div class="result-buttons">'+(canRetrySame?'<button id="retry-same" class="primary">同条件で再挑戦</button>':'')+'<button id="replay" class="small-button">'+(game.daily?'このお題をもう一度':'新しい展開でもう一度')+'</button><button id="share" class="small-button">結果をコピー</button>'+(S.canNative(navigator,S.resultData(game,G))?'<button id="native-share" class="small-button">結果をシェア</button>':'')+'<button id="result-png" class="small-button">結果画像を保存</button><button id="result-record" class="small-button">試合記録を見る</button><button id="result-stats" class="small-button">シナリオ別戦績</button></div><p class="record-caption">'+(canRetrySame?'同条件で再挑戦では、開始状態と抽選の並びが同じです。同じ采配なら同じ結果を再現できます。':'以前のバランス版・一部の旧保存試合は同条件再挑戦に対応していません。')+'</p>');
    if(canRetrySame)$('retry-same').onclick=retrySameConditions;
    $('replay').onclick=()=>newGame(game.scenario,game.daily?.date||null,G.opponentType(game),{type:'replay'},game.customSpec||null);$('result-stats').onclick=()=>showStats(game.scenario,G.opponentType(game));$('result-record').onclick=()=>{$('dialog').close();openRecord();};$('share').onclick=()=>copyText(shareText());if($('native-share'))$('native-share').onclick=()=>nativeShare(S.resultData(game,G),$('native-share'));$('result-png').onclick=showImage;
  }
  function toast(text){clearTimeout(toastTimer);$('toast').textContent=text;$('toast').className='visible';toastTimer=setTimeout(()=>$('toast').className='',2600);}
  $('help').onclick=()=>{if(!busy)showHelp();};$('restart').onclick=showSetup;$('daily').onclick=showDaily;$('share-links').onclick=showLinks;$('dialog').addEventListener('close',()=>{if(!$('dialog').open)clearImage();});
  const prefs=read(PREF_KEY,{});animationSpeed=['normal','fast','none'].includes(prefs?.speed)?prefs.speed:'normal';
  $('animation-speed').onchange=e=>{animationSpeed=e.target.value;try{localStorage.setItem(PREF_KEY,JSON.stringify({speed:animationSpeed}));}catch{storageOK=false;}save();};
  document.querySelectorAll('[data-tab]').forEach(el=>{el.onclick=()=>switchTab(el.dataset.tab);el.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const tabs=['tactics','bench','lineup','record'];let i=tabs.indexOf(tab);i=e.key==='Home'?0:e.key==='End'?3:(i+(e.key==='ArrowRight'?1:3))%4;switchTab(tabs[i]);$('tab-'+tabs[i]).focus();};});
  game=loadGame();lineupTeam=game.half;selectedOpponent=G.opponentType(game);
  $('choose-scenario').onclick=showSetup;$('start-custom').onclick=()=>showCustomEditor();$('start-today').onclick=showDaily;$('start-stats').onclick=()=>showStats();$('game-stats').onclick=()=>showStats(game.scenario,G.opponentType(game));
  $('saved-version-note').hidden=!hasSavedGame||game.balanceRevision===G.BALANCE_REVISION;
  $('resume-game').hidden=!hasSavedGame;$('resume-game').textContent=game.done?'保存した試合の記録を見る':'続きから遊ぶ';
  $('resume-game').onclick=()=>{selected=game.half==='home'?'contact':'normal';activateGame();if(game.done){remember();openRecord();}else if(game.lastPlay?.half==='home')checkFielding();};
  document.querySelectorAll('[data-mobile-tab]').forEach(el=>el.onclick=()=>openCommand(el.dataset.mobileTab));
  $('close-command').onclick=()=>closeCommand();
  commandDialog.addEventListener('close',()=>{if(commandDraft)selected=commandDraft.selected;commandDraft=null;pendingDefense=null;if(activeGame&&!busy)render();});
  mobileMedia.addEventListener('change',commandLayout);
  commandLayout();showEntry();
})();
