// Optional browser check: npm install --no-save playwright; npx playwright install chromium
// Run: node tests/ui-smoke.mjs. No build or server dependency is needed.
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const root=fileURLToPath(new URL('../public/',import.meta.url));
const server=createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost'),path=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1));if(path.includes('..'))throw Error();const content=await readFile(join(root,path));const ext=path.split('.').at(-1);res.setHeader('Content-Type',({html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css',svg:'image/svg+xml',png:'image/png',woff2:'font/woff2'})[ext]||'application/octet-stream');res.end(content);}catch{res.statusCode=404;res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,...(process.env.BENCH_CHROMIUM_EXECUTABLE?{executablePath:process.env.BENCH_CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote']}: {})});
let flows=0;const errors=[];
async function page(date){const context=await browser.newContext({viewport:{width:1365,height:900}});const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});if(date)await p.clock.setFixedTime(new Date(date));await p.goto(url);return p;}
const snapshot=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('bench-first-game-v1')));
async function start(p,key){await p.locator('#choose-scenario').click();await p.locator('[data-scenario="'+key+'"]').click();assert.equal(await p.locator('#game-view').isVisible(),true);assert.equal(await p.locator('#play-banner').isVisible(),false);await p.locator('#animation-speed').selectOption('none');}
try{
  // Verify fielding changes against a fresh local game on desktop and mobile.
  for(const width of [1365,320,390]){
    const defense=await page(),small=width<=720;
    const click=selector=>defense.locator(selector).click();
    const choose=(id,value)=>defense.locator('#'+id).selectOption(value);
    const capture=async name=>{
      if(process.env.BENCH_QA_DIR)await defense.screenshot({path:join(process.env.BENCH_QA_DIR,name+'-'+width+'.png'),fullPage:!small});
    };
    await defense.setViewportSize({width,height:small?667:900});
    await start(defense,'ace');
    const original=await snapshot(defense);
    await click(small?'#mobile-bench':'#tab-bench');
    await choose('bench-mode','defense');
    await choose('bench-target','6');
    assert.match(await defense.locator('.bench-count').innerText(),/残り3人/);
    assert.match(await defense.locator('.fielding-summary').innerText(),/74\.4/);
    assert.match(await defense.locator('.runner-estimate').last().innerText(),/85（＋19）.*76\.8/);
    assert(await defense.locator('#panel').evaluate(el=>el.scrollWidth<=el.clientWidth));
    await capture('fielders');
    await click('[data-sub="h11"]');
    assert.deepEqual(await defense.locator('.fielding-table td').allTextContents(),
      ['66','85','＋19','74.4','76.8','＋2.4','1.99%','1.84%','−0.15pt']);
    assert.equal(await defense.locator('.fielding-table .delta-up').count(),3);
    await click('#cancel');
    await choose('bench-target','7');
    await click('[data-sub="h10"]');
    assert.deepEqual((await defense.locator('.fielding-table td').allTextContents()).slice(-6),
      ['53.5%','59.6%','＋6.1pt','46.5%','40.4%','−6.1pt']);
    assert(await defense.locator('#dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
    const button=await defense.locator('#confirm').boundingBox();
    assert(button.y>=0&&button.y+button.height<=defense.viewportSize().height);
    assert.equal(await defense.locator('#dialog').evaluate(el=>el.scrollTop),0);
    await capture('catcher');
    if(small)await click('.fielding-abilities summary');
    assert(await defense.locator('.fielding-abilities table').isVisible());
    await click('#cancel');
    assert.deepEqual(await snapshot(defense),original);
    await choose('bench-mode','swap');
    assert.equal(await defense.locator('#bench-target option').count(),8);
    await choose('swap-partner','3');
    assert.match(await defense.locator('#swap-preview').innerText(),/適性外/);
    assert.match(await defense.locator('#swap-preview').innerText(),/盗塁阻止/);
    assert.equal(await defense.locator('#swap-partner option[value="4"]').count(),0);
    await choose('bench-target','2');
    await choose('swap-partner','6');
    assert.deepEqual(await snapshot(defense),original);
    await click('#apply-swap');
    const changed=await snapshot(defense);
    assert.equal(changed.teams.home.fieldPositions[2],'左');
    assert.equal(changed.teams.home.fieldPositions[6],'右');
    assert.equal(changed.plays,original.plays);
    await choose('bench-mode','defense');
    await choose('bench-target','6');
    assert.match(await defense.locator('#bench-target option:checked').innerText(),/相沢.*右/);
    await click('[data-sub="h11"]');
    assert.match(await defense.locator('.fielding-table').innerText(),/右翼守備力/);
    await click('#confirm');
    assert.equal((await snapshot(defense)).teams.home.bench.length,2);
    await defense.reload();await click('#resume-game');
    assert.equal((await snapshot(defense)).teams.home.fieldPositions[6],'右');
    assert.equal((await snapshot(defense)).teams.home.lineup[6].id,'h11');
    await defense.context().close();flows++;
  }
  for(const mode of ['pinch','runner']){
    const alert=await page();
    await alert.setViewportSize({width:360,height:667});
    await alert.evaluate(mode=>{
      const G=BenchGame,s=G.createGame('chase',mode==='runner'?13:10);
      s.outs=2;
      if(mode==='pinch'){
        s.bases=[null,null,null];s.teams.home.order=2;
      }
      G.prepareTurn(s);
      G.replacePlayer(s,mode==='runner'?6:2,mode==='runner'?'h11':'h9',mode);
      if(mode==='runner'){
        G.replacePlayer(s,6,'h9','runner');
        G.replacePlayer(s,6,'h10','runner');
      }
      localStorage.setItem('bench-first-game-v1',JSON.stringify(s));
    },mode);
    await alert.reload();await alert.locator('#resume-game').click();
    await alert.locator('#animation-speed').selectOption('none');
    await alert.locator('#mobile-tactics').click();
    if(mode==='pinch')await alert.locator('[data-action="power"]').click();
    await alert.locator('#advance').click();
    await alert.locator('#keep-defense').waitFor({timeout:5000});
    if(process.env.BENCH_QA_DIR)await alert.screenshot({path:join(process.env.BENCH_QA_DIR,'alert-'+mode+'.png')});
    if(mode==='pinch'){
      await alert.locator('#fix-swap').click();
      assert.equal(await alert.locator('#bench-target').inputValue(),'2');
      await alert.locator('#swap-partner').selectOption('6');
      assert.match(await alert.locator('.swap-players').innerText(),/右翼 15 → 左翼 32/);
      assert(await alert.locator('#panel').evaluate(el=>el.scrollWidth<=el.clientWidth));
      if(process.env.BENCH_QA_DIR)await alert.screenshot({path:join(process.env.BENCH_QA_DIR,'swap.png')});
      await alert.locator('#apply-swap').click();
      assert.equal((await snapshot(alert)).teams.home.fieldPositions[2],'左');
    }else{
      assert(await alert.locator('#fix-defense').isDisabled());
      await alert.locator('#keep-defense').click();
    }
    await alert.reload();await alert.locator('#resume-game').click();
    assert.equal(await alert.locator('#dialog').isVisible(),false);
    await alert.context().close();flows++;
  }
  const p=await page();assert.match(await p.title(),/ベンチからの一手/);assert(await p.locator('#start-screen').isVisible());assert.equal(await p.locator('#game-view').isVisible(),false);assert.equal(await p.locator('#scoreboard').textContent(),'');assert.equal(await snapshot(p),null);
  assert.match(await p.locator('#start-screen .start-content').innerText(),/場面を選ぶ.*采配を決める.*結果を見る/);
  assert.doesNotMatch(await p.locator('footer').innerText(),/試作版/);
  await p.locator('#choose-scenario').click();assert.equal(await p.locator('.scenario .difficulty').count(),9);assert.equal(await p.locator('.scenario').first().getAttribute('data-scenario'),'advance');assert.match(await p.locator('.scenario').first().innerText(),/初めての方におすすめ/);await p.locator('#close-dialog').click();assert.equal(await p.locator('#game-view').isVisible(),false);flows++;
  for(const key of ['chase','tie','lead','advance','ace','last','miracle','protect','squeeze']){
    const p=await page();await start(p,key);const initial=await snapshot(p);assert.equal(initial.scenario,key);assert(await p.locator('#matchup').isVisible());
    if(key==='chase'){
      await p.locator('#tab-bench').click();
      const candidate=p.locator('[data-sub="h10"]');
      await candidate.click();
      const preview=p.getByRole('table',{name:/この打席の目安/});
      assert.match(await preview.innerText(),/白石/);
      const expected=await p.evaluate(s=>{
        const G=BenchGame,home=s.teams.home;
        const actions=['contact','power'];
        const odds=action=>{
          const p=G.matchupProbabilities(s,action);
          return '安打 '+((p.single+p.double+p.triple+p.hr)*100).toFixed(1)+'%\n本塁打 '+(p.hr*100).toFixed(1)+'%';
        };
        const current=actions.map(odds);
        if(!G.replacePlayer(s,home.order,'h10'))throw Error('代打交代に失敗');
        return actions.flatMap((action,i)=>[current[i],odds(action)]);
      },initial);
      assert.deepEqual(await preview.locator('td').allInnerTexts(),expected);
      await p.locator('#cancel').click();assert.deepEqual(await snapshot(p),initial);
      await candidate.click();await p.locator('#confirm').click();assert.match(await p.locator('#matchup').innerText(),/白石/);await p.locator('#tab-tactics').click();
    }
    if(key==='ace'){
      await p.locator('[data-action="strikeout"]').click();
      await p.locator('#tab-bench').click();
      assert.match(await p.locator('.relief-count').innerText(),/残り3人/);
      await p.locator('[data-pitcher="2"]').click();
      const plan=p.locator('#pitcher-plan'),odds=p.locator('#pitcher-odds');
      assert.equal(await plan.inputValue(),'strikeout');
      assert.match(await p.locator('.pitcher-batter').innerText(),/黒瀬 剛（右打ち）/);
      for(const action of ['normal','strikeout','contact','low']){
        await plan.selectOption(action);
        const expected=await p.evaluate(({initial,action})=>{
          const G=BenchGame;
          const metrics=()=>{
            const v=G.matchupProbabilities(initial,action);
            return [v.single+v.double+v.triple+v.hr,v.k,v.bb].map(n=>(n*100).toFixed(1)+'%');
          };
          const before=metrics();
          G.changePitcher(initial,'home',2);
          const after=metrics();
          return before.flatMap((v,i)=>[v,after[i]]);
        },{initial,action});
        assert.deepEqual((await odds.locator('td').allTextContents()).map(t=>t.replace(/^[↑↓→] /,'')),expected);
      }
      await plan.selectOption('normal');
      if(process.env.BENCH_QA_DIR)await p.screenshot({path:join(process.env.BENCH_QA_DIR,'relief-desktop.png')});
      await p.locator('#cancel').click();
      assert.deepEqual(await snapshot(p),initial);
      await p.locator('#tab-tactics').click();
      assert.equal(await p.locator('[data-action="strikeout"]').getAttribute('aria-pressed'),'true');
      await p.locator('[data-action="intentional"]').click();
      await p.locator('#tab-bench').click();
      await p.locator('[data-pitcher="2"]').click();
      assert.equal(await plan.inputValue(),'normal');
      await p.locator('#confirm').click();
      assert.match(await p.locator('#matchup').innerText(),/速水/);
      assert.match(await p.locator('.relief-count').innerText(),/残り2人/);
      assert(await p.locator('[data-pitcher="0"]').isDisabled());
      await p.locator('#tab-tactics').click();
      await p.locator('[data-action="normal"]').click();
    }
    if(key==='last')assert(await p.locator('#cpu-changes').isVisible());
    if(key==='squeeze'){assert(await p.locator('[data-action="squeeze"]').isEnabled());await p.locator('[data-action="squeeze"]').click();}
    for(let n=0;n<100;n++){
      const before=await snapshot(p);if(before.done)break;
      const ids=await p.locator('#matchup [data-player]').evaluateAll(els=>els.map(e=>e.dataset.player));
      await p.locator('#advance').click();await p.waitForFunction(()=>!document.querySelector('#advance')||!document.querySelector('#advance').disabled);
      const after=await snapshot(p);assert.equal(after.lastPlay.batter.id,ids[0]);assert.equal(after.lastPlay.pitcher.id,ids[1]);
    }
    const done=await snapshot(p);assert(done.done,key+' did not finish');assert.match(await p.locator('#dialog-content').innerText(),/あなたの采配を振り返る/);
    if(key==='chase'){
      await p.locator('#result-png').click();await p.locator('#result-image').waitFor();assert.equal(await p.locator('#result-image').evaluate(el=>el.naturalWidth),1200);await p.locator('#image-back').click();
    }
    await p.locator('#result-record').click();assert.match(await p.locator('#panel').innerText(),/イニング別スコア/);
    await p.reload();assert.equal(await p.locator('#game-view').isVisible(),false);await p.locator('#resume-game').click();assert.deepEqual((await snapshot(p)).score,done.score);flows++;
  }
  const exhausted=await page();await start(exhausted,'protect');
  await exhausted.locator('#tab-bench').click();
  for(const index of [1,2,3]){
    await exhausted.locator('[data-pitcher="'+index+'"]').click();
    await exhausted.locator('#confirm').click();
  }
  assert.match(await exhausted.locator('.relief-count').innerText(),/登板可能な控え投手はいません/);
  assert.equal(await exhausted.locator('[data-pitcher]:enabled').count(),0);flows++;
  const saved=await page();await start(saved,'tie');await saved.locator('#advance').click();await saved.waitForFunction(()=>!document.querySelector('#advance').disabled);assert.equal(await saved.locator('#play-banner').isVisible(),true);const before=await snapshot(saved);await saved.locator('#restart').click();await saved.locator('[data-scenario="last"]').click();assert.match(await saved.locator('.daily-card').innerText(),/難易度/);await saved.locator('#close-dialog').click();assert.deepEqual(await snapshot(saved),before);await saved.reload();assert.equal(await saved.locator('#game-view').isVisible(),false);await saved.locator('#resume-game').click();assert.deepEqual(await snapshot(saved),before);assert.equal(await saved.locator('#play-banner').isVisible(),true);flows++;
  const link=await page();await link.goto(url+'/?scenario=ace');assert.equal(await link.locator('#game-view').isVisible(),false);assert.match(await link.locator('#dialog-content').innerText(),/難易度/);await link.locator('#entry-start').click();assert.equal((await snapshot(link)).scenario,'ace');flows++;
  const daily=await page();await daily.goto(url+'/?daily=2026-09-16&rules=02');await daily.locator('#entry-start').click();assert.equal((await snapshot(daily)).daily.date,'2026-09-16');flows++;
  const today=await page('2026-10-02T03:00:00Z');await today.goto(url+'/?daily=2026-10-02&rules=02');await today.locator('#entry-start').click();await today.locator('#animation-speed').selectOption('none');
  assert.equal((await snapshot(today)).daily.balanceRevision,'05');assert.match(await today.locator('#matchup').innerText(),/黒瀬/);
  const starterPreview=await today.locator('[data-action="normal"] .chance-preview').innerText();
  await today.locator('#tab-bench').click();await today.locator('[data-pitcher="1"]').click();await today.locator('#confirm').click();await today.locator('#tab-tactics').click();
  assert.notEqual(await today.locator('[data-action="normal"] .chance-preview').innerText(),starterPreview);
  for(let n=0;n<150;n++){
    const s=await snapshot(today);if(s.done)break;
    await today.locator('[data-action="'+(s.half==='home'?'contact':'normal')+'"]').click();
    await today.locator('#advance').click();await today.waitForFunction(()=>!document.querySelector('#advance')||!document.querySelector('#advance').disabled);
  }
  assert.equal((await snapshot(today)).result,'win');assert.match(await today.locator('#dialog-content').innerText(),/サンライズ、勝利/);await today.locator('#close-dialog').click();await today.locator('#daily').click();assert.match(await today.locator('#dialog-content').innerText(),/保存中の完了記録：1回/);flows++;
  const old=await page();await old.evaluate(()=>{const s=BenchGame.createDailyGame('2026-10-02');delete s.balanceRevision;delete s.daily.balanceRevision;localStorage.setItem('bench-first-game-v1',JSON.stringify(s));localStorage.setItem('bench-first-history-v1',JSON.stringify([{id:'old-record',result:'loss',home:2,away:3,daily:s.daily}]));});
  await old.reload();assert(await old.locator('#saved-version-note').isVisible());assert.equal(await old.locator('#game-view').isVisible(),false);await old.locator('#resume-game').click();assert.match(await old.locator('#challenge-label').innerText(),/以前の保存位置/);await old.locator('#daily').click();assert.match(await old.locator('#dialog-content').innerText(),/保存中の完了記録：0回/);await old.locator('#close-dialog').click();
  await old.goto(url+'/?daily=2026-10-02&rules=02');await old.locator('#entry-start').click();assert.equal((await snapshot(old)).balanceRevision,'05');assert.doesNotMatch(await old.locator('#challenge-label').innerText(),/以前の保存位置/);flows++;
  const invalid=await page();await invalid.goto(url+'/?scenario=unknown');assert.match(await invalid.locator('#dialog-content').innerText(),/見つかりません/);await invalid.locator('#entry-close').click();assert.equal(await invalid.locator('.scenario').count(),9);assert.equal(await invalid.locator('#game-view').isVisible(),false);flows++;
  for(const width of [1365,320,390]){
    const runner=await page();
    await runner.setViewportSize({width,height:width>720?900:667});
    await start(runner,'chase');
    const before=await snapshot(runner);
    await runner.locator(width>720?'#tab-bench':'#mobile-bench').click();
    await runner.locator('#bench-mode').selectOption('runner');
    assert.match(await runner.locator('#bench-target option:checked').innerText(),/一塁.*相沢/);
    assert.match(await runner.locator('.runner-summary').innerText(),/二盗成功目安 58%/);
    assert.deepEqual(await runner.locator('.runner-estimate').allTextContents(),[
      '二盗成功目安 40%（−18pt）','二盗成功目安 45%（−13pt）','二盗成功目安 71%（＋13pt）'
    ]);
    assert(await runner.locator('#panel').evaluate(el=>el.scrollWidth<=el.clientWidth));
    if(process.env.BENCH_QA_DIR)await runner.screenshot({path:join(process.env.BENCH_QA_DIR,'bench-'+width+'.png'),fullPage:true});
    const kazama=runner.locator('[data-sub="h11"]');
    await kazama.click();
    assert.deepEqual(await runner.locator('.runner-odds td').allTextContents(),['58%','71%','＋13pt','67','98','＋31']);
    assert(await runner.locator('#dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
    const submit=await runner.locator('#confirm').boundingBox();
    assert(submit.y>=0&&submit.y+submit.height<=runner.viewportSize().height);
    const defenseRow=await runner.locator('#dialog .comparison:last-of-type tr').last().boundingBox();
    assert(defenseRow.y+defenseRow.height<=submit.y);
    if(process.env.BENCH_QA_DIR)await runner.screenshot({path:join(process.env.BENCH_QA_DIR,'runner-'+width+'.png')});
    await runner.locator('#cancel').click();
    assert.deepEqual(await snapshot(runner),before);
    await kazama.click();
    await runner.locator('#confirm').click();
    const after=await snapshot(runner);
    assert.equal(after.plays,before.plays);
    assert.equal(after.bases[0].id,'h11');
    await runner.locator(width>720?'#tab-tactics':'#mobile-tactics').click();
    assert.match(await runner.locator('[data-action="steal"]').innerText(),/風間の二盗成功目安 71%/);
    await runner.context().close();
    flows++;
  }
  const multiple=await page();
  await start(multiple,'last');
  await multiple.locator('#tab-bench').click();
  await multiple.locator('#bench-mode').selectOption('runner');
  await multiple.locator('#bench-target').selectOption('5');
  assert.match(await multiple.locator('.runner-summary').innerText(),/三盗成功目安/);
  await multiple.locator('[data-sub="h11"]').click();
  assert.match(await multiple.locator('.runner-odds').innerText(),/三盗成功目安/);
  await multiple.locator('#cancel').click();
  await multiple.locator('#bench-target').selectOption('6');
  assert.equal(await multiple.locator('.runner-estimate').count(),0);
  await multiple.locator('[data-sub="h10"]').click();
  assert.match(await multiple.locator('#dialog').innerText(),/守備適性外のため、守備力が下がります/);
  assert.match(await multiple.locator('#dialog').innerText(),/この走者は盗塁できません/);
  assert.equal(await multiple.locator('.runner-odds').count(),0);
  await multiple.locator('#confirm').click();
  assert.equal((await snapshot(multiple)).bases[0].id,'h10');
  await multiple.context().close();
  flows++;
  const mobile=await page();await mobile.setViewportSize({width:390,height:844});assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(process.env.BENCH_QA_DIR)await mobile.screenshot({path:join(process.env.BENCH_QA_DIR,'start-mobile.png'),fullPage:true});
  await start(mobile,'ace');assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await mobile.setViewportSize({width:390,height:667});
  const mobileBefore=await snapshot(mobile),dock=await mobile.locator('#mobile-tactics').boundingBox();assert(dock.y+dock.height<=667);
  await mobile.locator('#mobile-tactics').click();assert(await mobile.locator('#command-dialog').isVisible());
  await mobile.locator('[data-defense="in"]').click();await mobile.locator('[data-action="low"]').click();await mobile.locator('#close-command').click();
  assert.deepEqual(await snapshot(mobile),mobileBefore);
  await mobile.locator('#mobile-tactics').click();
  await mobile.locator('[data-defense="in"]').click();
  await mobile.locator('[data-action="low"]').click();
  await mobile.locator('#tab-bench').click();
  await mobile.locator('[data-pitcher="2"]').click();
  assert.equal(await mobile.locator('#pitcher-plan').inputValue(),'low');
  assert.match(await mobile.locator('.pitcher-controls').innerText(),/前進守備/);
  assert.match(await mobile.locator('#pitcher-odds').innerText(),/18.6%/);
  await mobile.locator('#pitcher-plan').selectOption('normal');
  assert.match(await mobile.locator('#pitcher-odds').innerText(),/19.6%/);
  if(process.env.BENCH_QA_DIR)await mobile.screenshot({path:join(process.env.BENCH_QA_DIR,'relief-mobile.png')});
  await mobile.locator('.pitcher-abilities summary').click();
  for(const width of [320,390]){
    await mobile.setViewportSize({width,height:667});
    assert(await mobile.locator('.pitcher-body').evaluate(el=>el.scrollWidth<=el.clientWidth));
    const confirm=await mobile.locator('#confirm').boundingBox();
    assert(confirm.y>=0&&confirm.y+confirm.height<=667);
  }
  await mobile.locator('#cancel').click();
  await mobile.locator('#tab-tactics').click();
  assert.equal(await mobile.locator('[data-action="low"]').getAttribute('aria-pressed'),'true');
  assert.equal(await mobile.locator('[data-defense="in"]').getAttribute('aria-pressed'),'true');
  await mobile.locator('#close-command').click();
  assert.deepEqual(await snapshot(mobile),mobileBefore);
  await mobile.locator('#mobile-bench').click();await mobile.locator('[data-pitcher="2"]').click();await mobile.locator('#cancel').click();assert(await mobile.locator('#command-dialog').isVisible());
  await mobile.locator('[data-pitcher="2"]').click();await mobile.locator('#confirm').click();assert.equal(await mobile.locator('#command-dialog').isVisible(),false);assert.equal((await snapshot(mobile)).plays,mobileBefore.plays);assert.match(await mobile.locator('#matchup').innerText(),/速水/);
  await mobile.locator('#mobile-tactics').click();await mobile.locator('#advance').click();await mobile.waitForFunction(()=>!document.querySelector('#mobile-tactics').disabled);assert.equal(await mobile.locator('#command-dialog').isVisible(),false);assert.equal((await snapshot(mobile)).plays,mobileBefore.plays+1);
  await mobile.setViewportSize({width:1365,height:900});await mobile.locator('#panel').waitFor({state:'visible'});await mobile.setViewportSize({width:390,height:667});await mobile.locator('#panel').waitFor({state:'hidden'});
  for(let n=0;n<100&&!(await snapshot(mobile)).done;n++){await mobile.locator('#mobile-tactics').click();await mobile.locator('#advance').click();await mobile.waitForFunction(()=>!document.querySelector('#mobile-tactics').disabled);}
  assert((await snapshot(mobile)).done);await mobile.locator('#result-record').click();assert(await mobile.locator('#command-dialog').isVisible());assert.match(await mobile.locator('#panel').innerText(),/あなたの采配を振り返る/);
  await mobile.reload();await mobile.locator('#resume-game').click();assert(await mobile.locator('#command-dialog').isVisible());assert.match(await mobile.locator('#panel').innerText(),/イニング別スコア/);
  if(process.env.BENCH_QA_DIR)await mobile.screenshot({path:join(process.env.BENCH_QA_DIR,'game-mobile.png'),fullPage:true});flows++;
  if(process.env.BENCH_QA_DIR){const desktop=await page();await desktop.screenshot({path:join(process.env.BENCH_QA_DIR,'start-desktop.png'),fullPage:true});}
  assert.deepEqual(errors,[]);console.log('Browser smoke: '+flows+' flows passed; no page or console errors. Desktop 1365×900 / mobile 390×844.');
}finally{await browser.close();server.close();}
