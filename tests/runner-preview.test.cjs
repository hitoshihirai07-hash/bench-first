const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../public/engine.js');

test('pinch runner previews match actual substitutions without changing the game', () => {
  for (const scenario of ['chase', 'advance', 'last']) {
    for (const opponent of Object.keys(G.opponentTypes)) {
      for (const hand of ['右', '左']) {
        const s = G.createGame(scenario, 123, {opponent});
        G.prepareTurn(s);
        G.currentPitcher(s).hand = hand;
        const before = structuredClone(s);
        const {runner} = G.stealInfo(s);
        const index = s.teams.home.lineup.findIndex(p => p.id === runner.id);
        for (const candidate of s.teams.home.bench) {
          const preview = G.stealInfo(s, runner, candidate);
          const after = structuredClone(s);
          assert(G.replacePlayer(after, index, candidate.id, 'runner'));
          assert.deepEqual(preview, G.stealInfo(after));
        }
        assert.deepEqual(s, before);
      }
    }
  }
});

test('only the runner with an open destination gets steal odds for each base layout', () => {
  const s = G.createGame('chase', 123);
  const [first, second, third] = s.teams.home.lineup;
  const candidate = s.teams.home.bench[2];
  // Bit 0 = first occupied, bit 1 = second, bit 2 = third.
  for (const [mask, eligible] of [null, first, second, second, null, first, null, null].entries()) {
    s.bases = [first, second, third].map((p, i) => mask & (1 << i) ? p : null);
    assert.equal(G.stealInfo(s)?.runner ?? null, eligible);
    for (const player of s.bases.filter(Boolean)) {
      const info = G.stealInfo(s, {...player}, candidate);
      if (player !== eligible) assert.equal(info, null);
      else assert.equal(info.base, s.bases.indexOf(player));
    }
  }
});
