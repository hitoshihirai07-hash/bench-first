const {test}=require('node:test');
const assert=require('node:assert/strict');
const G=require('../public/engine.js');

function verify(s,preview){
  assert.equal(preview.defense,G.fieldDefense(s.teams.home));
  assert.equal(preview.error,G.matchupProbabilities(s,'normal').error);
  assert.deepEqual(preview.steal,G.stealInfo(s));
  assert.deepEqual(preview.mismatches,G.defensePreview(s).mismatches);
}

test('defensive subs and swaps preview the real defense without modifying the game',()=>{
  for(const opponent of Object.keys(G.opponentTypes)){
    const s=G.createGame('ace',54,{opponent});
    G.prepareTurn(s);
    const original=structuredClone(s);
    for(let index=0;index<9;index++){
      for(const p of s.teams.home.bench){
        const preview=G.defensePreview(s,{index,playerId:p.id});
        const next=structuredClone(s);
        assert(G.replacePlayer(next,index,p.id,'defense'));
        verify(next,preview);
      }
      for(let other=index+1;other<9;other++){
        if(index===4||other===4)continue;
        const preview=G.defensePreview(s,{index,other});
        const next=structuredClone(s);
        assert(G.swapPositions(next,index,other));
        verify(next,preview);
        assert.equal(next.teams.home.fieldPositions[index],G.positions[other]);
        assert.equal(next.teams.home.fieldPositions[other],G.positions[index]);
        for(const key of ['lineup','order','bench','removed','pitchers'])assert.deepEqual(next.teams.home[key],original.teams.home[key]);
        for(const key of ['plays','rng','bases','score','outs','defense'])assert.deepEqual(next[key],original[key]);
        assert.match(next.log.at(-1).text,/守備位置変更/);
      }
    }
    assert.deepEqual(s,original);
  }
});

test('swap excludes DH, invalid and duplicate slots, offense and finished games',()=>{
  for(const [i,j] of [[4,2],[7,4],[0,0],[-1,0],[9,2],[1.1,3],[0,'2'],[0,undefined]]){
    const s=G.createGame('ace',2),before=structuredClone(s);
    assert.equal(G.swapPositions(s,i,j),false);
    assert.equal(G.defensePreview(s,{index:i,other:j}),null);
    assert.deepEqual(s,before);
  }
  for(const s of [G.createGame('chase'),{...G.createGame('ace'),done:true}]){
    assert.equal(G.swapPositions(s,0,2),false);
    assert.equal(G.defensePreview(s),null);
  }
});

test('legacy saves, replacements and later pinch hits use the live positions',()=>{
  const s=G.createGame('ace',123);
  delete s.teams.home.fieldPositions;
  const moved=structuredClone(s);
  assert(G.swapPositions(moved,2,6));
  assert(G.replacePlayer(moved,6,'h9','defense'));
  assert.match(moved.log.at(-1).text,/守備適性外/);
  assert(G.replacePlayer(s,2,'h9','defense'));
  assert.deepEqual(G.defensePreview(s).mismatches,[2]);
  assert(G.swapPositions(s,2,6));
  assert.deepEqual(G.defensePreview(s).mismatches,[]);
  const saved=JSON.parse(JSON.stringify(s));
  assert.equal(G.positionAt(saved.teams.home,2),'左');
  assert.equal(G.positionAt(saved.teams.home,6),'右');
  saved.half='home';
  saved.teams.home.order=6;
  assert(G.replacePlayer(saved,6,'h11','pinch'));
  assert.doesNotMatch(saved.log.at(-1).text,/適性外/);
  assert.equal(G.positionAt(saved.teams.home,6),'右');
  saved.half='away';
  assert(G.replacePlayer(saved,7,'h10','defense'));
  assert.equal(saved.teams.home.bench.length,0);
  assert(G.swapPositions(saved,2,6));
  assert.deepEqual(G.defensePreview(saved).mismatches,[2]);
  assert.deepEqual(G.positions,['中','二','右','一','指','三','左','捕','遊']);
});
